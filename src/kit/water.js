// Water: flowing rivers and creeks, lakes, and waterfalls (falls.js). Built in
// code so it moves (a Meshy model would be frozen).
import * as THREE from 'three';

export const waterTime = { value: 0 };
export const waterMeshes = [];   // every river, creek and lake surface

// One small repeating noise picture made at start-up, used by all water:
// red/green = slope of the ripples, blue = their height, alpha = foam. A
// picture (not a formula in the shader) stays smooth far away and is cheap.
let noiseTex = null;
export function waterNoise() {
  if (noiseTex) return noiseTex;
  const N = 256, hash = (x, y, s) => { const v = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };
  const layer = (x, y, per, s) => {
    const X = (x / N) * per, Y = (y / N) * per, i = Math.floor(X), j = Math.floor(Y);
    let f = X - i, g = Y - j; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g);
    const h = (a, b) => hash((a + per) % per, (b + per) % per, s);
    return (h(i, j) * (1 - f) + h(i + 1, j) * f) * (1 - g) + (h(i, j + 1) * (1 - f) + h(i + 1, j + 1) * f) * g;
  };
  const H = new Float32Array(N * N), data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    H[y * N + x] = layer(x, y, 6, 1) * 0.42 + layer(x, y, 13, 2) * 0.3 + layer(x, y, 29, 3) * 0.18 + layer(x, y, 61, 4) * 0.1;
  }
  const at = (x, y) => H[((y + N) % N) * N + ((x + N) % N)];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const k = (y * N + x) * 4;
    data[k] = 127.5 + THREE.MathUtils.clamp((at(x + 1, y) - at(x - 1, y)) * 9, -1, 1) * 127.5;
    data[k + 1] = 127.5 + THREE.MathUtils.clamp((at(x, y + 1) - at(x, y - 1)) * 9, -1, 1) * 127.5;
    data[k + 2] = THREE.MathUtils.clamp((at(x, y) - 0.2) / 0.6, 0, 1) * 255;
    // Foam: thin webs between bubbles of clear water.
    const w = 1 - Math.abs(layer(x, y, 11, 7) * 0.65 + layer(x, y, 23, 8) * 0.35 - 0.5) * 5;
    data[k + 3] = THREE.MathUtils.clamp(w * 0.75 + layer(x, y, 47, 9) * 0.45 - 0.1, 0, 1) * 255;
  }
  noiseTex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  noiseTex.wrapS = noiseTex.wrapT = THREE.RepeatWrapping;
  noiseTex.minFilter = THREE.LinearMipmapLinearFilter;
  noiseTex.magFilter = THREE.LinearFilter;
  noiseTex.generateMipmaps = true;
  noiseTex.anisotropy = 4;
  noiseTex.needsUpdate = true;
  return noiseTex;
}

// Flow map: the ripples are carried along the current for a moment, then
// faded into a fresh copy, over and over. (Simply adding time × current
// stretched them more every minute until the river looked like static.)
export const FLOW_GLSL = `
  uniform float uTime; uniform sampler2D uNoise;
  vec4 flowTex(vec2 p, vec2 flow, float scale) {
    float t = uTime * 0.42 + texture2D(uNoise, p * 0.013).b * 0.6;
    float a = fract(t), b = fract(t + 0.5);
    vec4 A = texture2D(uNoise, (p - flow * (a - 0.5) * 2.4) * scale + floor(t) * vec2(0.37, 0.61));
    vec4 B = texture2D(uNoise, (p - flow * (b - 0.5) * 2.4) * scale + floor(t + 0.5) * vec2(0.37, 0.61) + 0.5);
    return mix(A, B, abs(1.0 - 2.0 * a));
  }`;

// The mirror picture of the banks (reflect.js; computers and High graphics).
export const mirror = { map: { value: null }, matrix: { value: new THREE.Matrix4() }, on: { value: 0 }, level: { value: 0 } };

// Shared water shader on top of MeshStandardMaterial: ripples and foam that
// travel with the current, sky (or real) reflections at low angles, clear
// shallow edges, white water where it is shallow and fast.
export function waterMaterial({ shallow = '#7fa59a', deep = '#2e5a57', sky = '#cfdde3', opacity = 0.9, flowSpeed = 1.0, ripple = 1.0, foam: foamAmt = 1.0 } = {}) {
  const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.09, metalness: 0.0, transparent: true, depthWrite: false });
  const rgb = (c) => `vec3(${new THREE.Color(c).toArray().map((v) => v.toFixed(3)).join(',')})`;
  mat.customProgramCacheKey = () => `water${shallow}${deep}${sky}${opacity}|${flowSpeed}|${ripple}|${foamAmt}`;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uTime: waterTime, uNoise: { value: waterNoise() }, uMirror: mirror.map, uMirrorM: mirror.matrix, uMirrorOn: mirror.on, uMirrorY: mirror.level });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aFlow;\nattribute float aShallow;\nvarying vec2 vFlow; varying float vShallow; varying vec3 vWW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFlow = aFlow; vShallow = aShallow; vWW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec2 vFlow; varying float vShallow; varying vec3 vWW;
        uniform sampler2D uMirror; uniform mat4 uMirrorM; uniform float uMirrorOn, uMirrorY;
        ${FLOW_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 wp = vWW.xz, fl = vFlow * ${flowSpeed.toFixed(2)};
        vec4 r1 = flowTex(wp, fl, 0.11), r2 = flowTex(wp + 13.7, fl * 1.25, 0.37);
        float w = r1.b * 0.6 + r2.b * 0.4;
        vec3 viewDirW = normalize(cameraPosition - vWW);
        float wDist = length(cameraPosition - vWW);
        // Ripples calm down with distance instead of glittering.
        vec2 slope = ((r1.rg - 0.5) * 0.75 + (r2.rg - 0.5) * 0.6) * ${(0.95 * ripple).toFixed(2)} * (1.0 - 0.75 * smoothstep(12.0, 90.0, wDist));
        vec3 wn = normalize(vec3(-slope.x, 1.0, -slope.y));
        float fres = 0.02 + 0.98 * pow(1.0 - clamp(dot(viewDirW, wn), 0.0, 1.0), 5.0);
        vec3 col = mix(${rgb(deep)}, ${rgb(shallow)}, clamp(vShallow * 0.75 + (w - 0.4) * 0.55, 0.0, 1.0));
        col = mix(col, ${rgb(sky)}, clamp(fres, 0.0, 1.0) * 0.5);
        float speed = length(vFlow);
        // White water over shallow fast stretches, a thin line along the
        // banks, and flecks riding the current everywhere.
        float rough = vShallow * smoothstep(0.6, 1.8, speed);
        float web = r2.a * 0.65 + r1.a * 0.5;
        float foam = smoothstep(1.0 - rough * 0.95, 1.18 - rough * 0.8, web + w * 0.22);
        foam += smoothstep(0.8, 1.02, web) * smoothstep(0.35, 1.2, speed) * 0.5;
        foam += smoothstep(0.55, 0.95, vShallow) * smoothstep(0.35, 0.8, web) * 0.35 * smoothstep(0.1, 0.5, speed);
        foam = clamp(foam * ${foamAmt.toFixed(2)}, 0.0, 1.0);
        col = mix(col, vec3(0.86, 0.9, 0.89), foam * 0.9);
        diffuseColor.rgb = col;
        diffuseColor.a = clamp(mix(${opacity.toFixed(2)}, 0.42, vShallow * 0.75) + foam * 0.5 + fres * 0.3, 0.0, 1.0);
        diffuseColor.a *= 1.0 - smoothstep(0.93, 1.0, vShallow) * 0.8;   // melts into the bank`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor + 0.22 * smoothstep(10.0, 80.0, wDist), 0.9, foam);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz);`)
      .replace('#include <opaque_fragment>', `
        if (uMirrorOn > 0.0) {
          vec4 mp = uMirrorM * vec4(vWW.x, uMirrorY, vWW.z, 1.0);
          vec3 seen = texture2D(uMirror, mp.xy / mp.w + wn.xz * 0.07).rgb;
          float near = 1.0 - smoothstep(1.2, 2.6, abs(vWW.y - uMirrorY));
          outgoingLight = mix(outgoingLight, seen, clamp(fres * 0.85 + 0.12, 0.0, 0.9) * (1.0 - foam) * near * uMirrorOn);
        }
        #include <opaque_fragment>`);
  };
  mat.userData.water = true;
  return mat;
}

// A ribbon of water following a Path. `levelAt(s)` and `halfWidthAt(pt)` set
// the surface; `groundAt` lets shallow water foam over the rocks.
export function buildRiverStrip(scene, path, { levelAt, halfWidthAt, groundAt, material, across = 6, skip }) {
  const pos = [], flow = [], shallow = [], idx = [];
  const pts = path.pts;
  let rows = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (skip?.(p.x, p.z)) continue;
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz) || 1;
    const tx = dx / len, tz = dz / len;
    const hw = halfWidthAt(p) + 1.2;
    const y = levelAt(path.cum[i], p);
    for (let k = 0; k <= across; k++) {
      const u = k / across - 0.5;
      const x = p.x - tz * u * 2 * hw, z = p.z + tx * u * 2 * hw;
      pos.push(x, y, z);
      // Fastest mid-stream; speeds up where the bed is shallow (rapids).
      const depth = groundAt ? y - groundAt(x, z) : 1;
      const sh = THREE.MathUtils.clamp(1 - depth / 0.9, 0, 1);
      const sp = (1 - Math.abs(u) * 1.6) * (1 + sh * 1.5);
      flow.push(tx * sp, tz * sp);
      shallow.push(sh);
    }
    if (rows > 0) {
      const r0 = (rows - 1) * (across + 1), r1 = rows * (across + 1);
      for (let k = 0; k < across; k++) idx.push(r0 + k, r0 + k + 1, r1 + k, r0 + k + 1, r1 + k + 1, r1 + k);
    }
    rows++;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 2));
  geo.setAttribute('aShallow', new THREE.Float32BufferAttribute(shallow, 1));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  // Make sure normals point up whatever the winding.
  const nrm = geo.attributes.normal;
  let flip = false;
  for (let i = 0; i < nrm.count; i++) if (nrm.getY(i) < 0) { flip = true; break; }
  if (flip) {
    for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
    geo.setIndex(idx);
    geo.computeVertexNormals();
  }
  const mesh = new THREE.Mesh(geo, material);
  mesh.receiveShadow = true;
  mesh.renderOrder = 1;
  waterMeshes.push(mesh);
  scene.add(mesh);
  return mesh;
}

// Still water over an ellipse or disc (lake, pool).
export function buildPond(scene, { x, z, rx, rz = rx, level, groundAt, material, rings = 18, segs = 48, scale = 1.25 }) {
  const pos = [], flow = [], shallow = [], idx = [];
  for (let r = 0; r <= rings; r++) {
    for (let s = 0; s < segs; s++) {
      const t = (r / rings) * scale, a = (s / segs) * Math.PI * 2;
      const px = x + Math.cos(a) * rx * t, pz = z + Math.sin(a) * rz * t;
      pos.push(px, level, pz);
      const depth = groundAt ? level - groundAt(px, pz) : 1;
      shallow.push(THREE.MathUtils.clamp(1 - depth / 0.8, 0, 1) * 0.8);
      flow.push(0.08, 0.04);
    }
  }
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < segs; s++) {
      const a = r * segs + s, b = r * segs + ((s + 1) % segs), c = (r + 1) * segs + s, d = (r + 1) * segs + ((s + 1) % segs);
      idx.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 2));
  geo.setAttribute('aShallow', new THREE.Float32BufferAttribute(shallow, 1));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  if (geo.attributes.normal.getY(0) < 0) {
    for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
    geo.setIndex(idx);
    geo.computeVertexNormals();
  }
  const mesh = new THREE.Mesh(geo, material);
  mesh.receiveShadow = true;
  mesh.renderOrder = 1;
  waterMeshes.push(mesh);
  scene.add(mesh);
  return mesh;
}
