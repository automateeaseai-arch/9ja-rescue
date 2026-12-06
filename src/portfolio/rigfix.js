// Separates arms from the body on characters modelled with their hands
// touching the hips (captives, hostiles: arm and body are one joined mesh).
// Without it, lifting an arm drags sheets of shirt and trousers along.
// Runs once per loaded model: the model is posed through a few big motions
// on the CPU, and every triangle that tears open (an edge stretching to
// several times its length) is the "webbing" between hand and body: it is
// dropped from the mesh.
import * as THREE from 'three';

const ARM = /Arm|Hand/; // LeftArm, LeftForeArm, LeftHand (and right)

const b64 = (a) => { let s = ''; const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s, T) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new T(u.buffer); };

function skinnedMeshes(root) {
  const meshes = [];
  root.traverse((m) => { if (m.isSkinnedMesh) meshes.push(m); });
  return meshes;
}

// Applies a saved result (public/portfolio/rigfix/<id>.json, made by
// tools/portfolio-rigfix.mjs) to a freshly loaded model.
export function applyPatch(root, patch) {
  skinnedMeshes(root).forEach((m, k) => {
    const p = patch.meshes[k], g = m.geometry;
    if (!p || g.userData.armsSeparated) return;
    g.userData.armsSeparated = true;
    const sw = g.attributes.skinWeight, v = unb64(p.v, Uint32Array), w = unb64(p.w, Uint8Array);
    for (let j = 0; j < v.length; j++) for (let q = 0; q < 4; q++) sw.setComponent(v[j], q, w[j * 4 + q] / 255);
    sw.needsUpdate = true;
    const drop = new Set(unb64(p.d, Uint32Array)), idx = g.index;
    if (!drop.size || !idx) return;
    const keep = [];
    for (let t = 0; t < idx.count / 3; t++) if (!drop.has(t)) keep.push(idx.getX(t * 3), idx.getX(t * 3 + 1), idx.getX(t * 3 + 2));
    g.setIndex(keep);
  });
}

// Works the fix out from scratch (slow: about 1.5 s a character on a
// computer). Returns the patch that applyPatch() takes.
export function separateArms(root, clips) {
  const meshes = skinnedMeshes(root);
  const patch = { meshes: meshes.map(() => null) };
  if (meshes.some((m) => m.geometry.userData.armsSeparated)) return patch;
  // fast CPU skinning: bind-space positions once, then bone matrices per pose
  const pre = meshes.map((m) => {
    const g = m.geometry, pos = g.attributes.position, n = pos.count, B = new Float32Array(n * 3);
    const v = new THREE.Vector3();
    for (let i = 0; i < n; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(m.bindMatrix); B[i * 3] = v.x; B[i * 3 + 1] = v.y; B[i * 3 + 2] = v.z; }
    const si = g.attributes.skinIndex, sw = g.attributes.skinWeight, I = new Uint16Array(n * 4), W = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) { I[i * 4 + k] = si.getComponent(i, k); W[i * 4 + k] = sw.getComponent(i, k); }
    return { B, I, W, n };
  });
  const sample = (m, k) => {
    m.skeleton.update();
    const M = m.skeleton.boneMatrices, { B, I, W, n } = pre[k], P = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const x = B[i * 3], y = B[i * 3 + 1], z = B[i * 3 + 2]; let ox = 0, oy = 0, oz = 0;
      for (let q = 0; q < 4; q++) {
        const w = W[i * 4 + q]; if (!w) continue;
        const o = I[i * 4 + q] * 16;
        ox += w * (M[o] * x + M[o + 4] * y + M[o + 8] * z + M[o + 12]);
        oy += w * (M[o + 1] * x + M[o + 5] * y + M[o + 9] * z + M[o + 13]);
        oz += w * (M[o + 2] * x + M[o + 6] * y + M[o + 10] * z + M[o + 14]);
      }
      P[i * 3] = ox; P[i * 3 + 1] = oy; P[i * 3 + 2] = oz;
    }
    return P;
  };
  const len = (P, i, j) => Math.hypot(P[i * 3] - P[j * 3], P[i * 3 + 1] - P[j * 3 + 1], P[i * 3 + 2] - P[j * 3 + 2]);
  // rest = the modelled pose (bind space), scaled to world size by the
  // median edge ratio of the first posed sample
  const rest = pre.map((p) => p.B);
  const scale = meshes.map(() => 0);
  const height = meshes.map((m, k) => {
    const P = rest[k]; let lo = Infinity, hi = -Infinity;
    for (let i = 1; i < P.length; i += 3) { lo = Math.min(lo, P[i]); hi = Math.max(hi, P[i]); }
    return hi - lo;
  });
  const mixer = new THREE.AnimationMixer(root);
  const detect = () => {
    const torn = meshes.map((m) => new Uint8Array(m.geometry.index ? m.geometry.index.count / 3 : 0));
    for (const clip of clips) {
      const action = mixer.clipAction(clip); action.play();
      for (const f of [0.15, 0.35, 0.55, 0.75, 0.95]) {
        action.time = f * clip.duration; mixer.update(0); root.updateMatrixWorld(true);
        meshes.forEach((m, k) => {
          const idx = m.geometry.index; if (!idx) return;
          const P = sample(m, k), R = rest[k], T = torn[k];
          if (!scale[k]) {
            const r = [];
            for (let t = 0; t < idx.count; t += 3 * 37) { const d = len(R, idx.getX(t), idx.getX(t + 1)); if (d > 0) r.push(len(P, idx.getX(t), idx.getX(t + 1)) / d); }
            r.sort((x, y) => x - y); scale[k] = r[r.length >> 1] || 1;
          }
          const sc = scale[k], gap = height[k] * sc * 0.03;
          for (let t = 0; t < idx.count; t += 3) {
            if (T[t / 3]) continue;
            for (let e = 0; e < 3; e++) {
              const i = idx.getX(t + e), j = idx.getX(t + (e + 1) % 3);
              const r = len(R, i, j) * sc, p = len(P, i, j);
              if (p > r * 2.5 && p - r > gap) { T[t / 3] = 1; break; }
            }
          }
        });
      }
      action.stop(); mixer.uncacheAction(clip);
    }
    return torn;
  };
  // Points of a torn triangle belong either to the arm or to the body:
  // whichever holds most of their weight takes all of it.
  const names = meshes.map((m) => m.skeleton.bones.map((bn) => ARM.test(bn.name)));
  let torn;
  for (let pass = 0; pass < 3; pass++) {
    torn = detect();
    let moved = 0;
    meshes.forEach((m, k) => {
      const idx = m.geometry.index; if (!idx) return;
      const { I, W } = pre[k], isArm = names[k], seen = new Uint8Array(pre[k].n);
      for (let t = 0; t < idx.count; t += 3) {
        if (!torn[k][t / 3]) continue;
        for (let e = 0; e < 3; e++) {
          const i = idx.getX(t + e); if (seen[i]) continue; seen[i] = 1;
          let arm = 0, all = 0;
          for (let q = 0; q < 4; q++) { const w = W[i * 4 + q]; all += w; if (isArm[I[i * 4 + q]]) arm += w; }
          if (arm <= 0 || arm >= all) continue;
          const keepArm = arm > all * 0.5; let sum = 0;
          for (let q = 0; q < 4; q++) { if (isArm[I[i * 4 + q]] !== keepArm) W[i * 4 + q] = 0; sum += W[i * 4 + q]; }
          for (let q = 0; q < 4; q++) W[i * 4 + q] /= sum;
          moved++;
        }
      }
    });
    if (!moved) break;
    if (pass === 2) torn = detect();
  }
  meshes.forEach((m, k) => {
    const sw = m.geometry.attributes.skinWeight, W = pre[k].W;
    const cv = [], cw = [];
    for (let i = 0; i < pre[k].n; i++) {
      let diff = false;
      for (let q = 0; q < 4; q++) if (Math.abs(sw.getComponent(i, q) - W[i * 4 + q]) > 1e-3) diff = true;
      if (!diff) continue;
      cv.push(i);
      for (let q = 0; q < 4; q++) { sw.setComponent(i, q, W[i * 4 + q]); cw.push(Math.round(W[i * 4 + q] * 255)); }
    }
    sw.needsUpdate = true;
    patch.meshes[k] = { v: b64(new Uint32Array(cv)), w: b64(new Uint8Array(cw)), d: '' };
  });
  let dropped = 0;
  meshes.forEach((m, k) => {
    const g = m.geometry; g.userData.armsSeparated = true;
    const idx = g.index; if (!idx) return;
    const T = torn[k], tris = idx.count / 3;
    if (!T.some((x) => x)) return;
    const gone = [];
    // pieces left loose by the cut (bits of hand or rifle stuck to the hip):
    // join points at the same place (texture seams), find connected parts
    // among the kept triangles, drop small parts that touched a cut
    const R = rest[k], key = new Map(), id = new Int32Array(pre[k].n);
    const unit = height[k] / 2000;
    for (let i = 0; i < pre[k].n; i++) {
      const kk = `${Math.round(R[i * 3] / unit)},${Math.round(R[i * 3 + 1] / unit)},${Math.round(R[i * 3 + 2] / unit)}`;
      if (!key.has(kk)) key.set(kk, key.size);
      id[i] = key.get(kk);
    }
    const parent = new Int32Array(key.size).map((_, i) => i);
    const find = (x) => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
    const cut = new Uint8Array(key.size);
    for (let t = 0; t < tris; t++) {
      const a = id[idx.getX(t * 3)], b = id[idx.getX(t * 3 + 1)], c = id[idx.getX(t * 3 + 2)];
      if (T[t]) { cut[a] = cut[b] = cut[c] = 1; continue; }
      parent[find(a)] = find(b); parent[find(b)] = find(c);
    }
    const size = new Map(), touched = new Set();
    for (let t = 0; t < tris; t++) {
      if (T[t]) continue;
      const a = id[idx.getX(t * 3)], r = find(a);
      size.set(r, (size.get(r) || 0) + 1);
    }
    for (let v = 0; v < key.size; v++) if (cut[v]) touched.add(find(v));
    const keep = [];
    for (let t = 0; t < tris; t++) {
      if (T[t]) { dropped++; gone.push(t); continue; }
      const r = find(id[idx.getX(t * 3)]);
      if (touched.has(r) && size.get(r) < tris * 0.02) { dropped++; gone.push(t); continue; }
      keep.push(idx.getX(t * 3), idx.getX(t * 3 + 1), idx.getX(t * 3 + 2));
    }
    g.setIndex(keep);
    patch.meshes[k].d = b64(new Uint32Array(gone));
  });
  patch.dropped = dropped;
  return patch;
}
