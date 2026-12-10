// Oak trees (owner's Sketchfab "Mighty Oak Trees", prepared by
// tools/oak-prep.mjs into public/models/env/Oak.glb: three trees, each with a
// near and a far copy). Owner, 10 Dec: scatter them round the world so it
// never looks the same twice, with leaves in different stages of fading and
// withering, and some dropping off in the breeze.
//
// - Every mission scatters them afresh from its seed (`scatter`): small groves
//   of 1–4 trees in open ground, never on roads, trails, water, steep slopes,
//   in buildings or rocks, or near the captive site, DSS or the arrival. The
//   same mission (Continue) gets the same trees.
// - Each copy has its own size, turn, lean and "season": a shader shades
//   every leaf card from fresh green through yellow to brown by the tree's
//   season and the card's own random seed; the most withered cards are gone.
// - Leaves sway in the wind; leaves fall from nearby trees, drifting and
//   spinning on the breeze, and lie on the ground a while before fading.
// - Trunks are solid (a cylinder collider) and crowns catch parachutes.
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { loadGlb } from './player.js';
import { wind, onRoad, makeRandom, canvasTexture } from './world.js';
import { addTreeShape, removeTreeShape, treeAt } from './kit/crowns.js';
import { PLAY_AREA, SAVANNA_RECT, VALLEY_RECT, inRect } from './land.js';

const MAX = 48;                 // copies at most
const IDS = ['A', 'B', 'C'];

// Plain float copy of a loaded mesh with its node transform baked in
// (compressed models keep positions as scaled integers; getComponent unpacks them).
function bake(mesh) {
  const geo = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(mesh.geometry.attributes)) {
    const f = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) {
      for (let k = 0; k < a.itemSize; k++) {
        f[i * a.itemSize + k] = a.getComponent(i, k);   // already unpacked for normalised data
      }
    }
    geo.setAttribute(name === '_seed' ? 'leafSeed' : name, new THREE.BufferAttribute(f, a.itemSize));
  }
  if (mesh.geometry.index) geo.setIndex(mesh.geometry.index.clone());
  mesh.updateWorldMatrix(true, false);
  geo.applyMatrix4(mesh.matrixWorld);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

// Leaves: season colours, missing withered cards, wind sway.
function leafMaterial(base) {
  const m = base.clone();
  m.alphaTest = 0.45;
  m.transparent = false;
  m.side = THREE.DoubleSide;
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = wind.time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        uniform float uTime;
        attribute float leafSeed;
        attribute float aSeason;
        varying float vSeed;
        varying float vSeason;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vSeed = leafSeed;
        vSeason = aSeason;
        vec2 anchor = instanceMatrix[3].xz;
        float h = max(transformed.y, 0.0);
        float gust = sin(uTime * 0.55 + anchor.x * 0.04) * 0.5 + 0.75;
        float sway = sin(uTime * 1.3 + anchor.x * 0.3 + anchor.y * 0.2) * 0.012 * h * gust;
        float flutter = sin(uTime * 4.2 + leafSeed * 40.0 + h) * 0.05 * gust;
        transformed.x += sway + flutter;
        transformed.z += sway * 0.6 + flutter * 0.7;
        transformed.y += sin(uTime * 3.1 + leafSeed * 25.0) * 0.03 * gust;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying float vSeed;
        varying float vSeason;`)
      .replace('#include <alphatest_fragment>', `
        // The tree's season and the card's own age: 0 fresh green, 0.5 yellow, 1 brown.
        float age = clamp(vSeason * 1.25 - 0.2 + (vSeed - 0.5) * 0.8, 0.0, 1.0);
        // The most withered cards have dropped off.
        if (vSeed > 1.0 - vSeason * 0.3) discard;
        float lum = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
        vec3 yellow = vec3(lum) * vec3(1.9, 1.45, 0.45);
        vec3 brown = vec3(lum) * vec3(1.35, 0.8, 0.42);
        vec3 col = age < 0.5 ? mix(diffuseColor.rgb, yellow, age * 2.0) : mix(yellow, brown, (age - 0.5) * 2.0);
        diffuseColor.rgb = col * (0.88 + fract(vSeed * 7.13) * 0.3);
        #include <alphatest_fragment>`);
  };
  m.customProgramCacheKey = () => 'oak-leaves';
  return m;
}

// A small oak leaf for the falling leaves.
function leafTexture() {
  return canvasTexture(64, (g, s) => {
    g.clearRect(0, 0, s, s);
    g.fillStyle = '#fff';
    g.beginPath();
    g.moveTo(s * 0.5, s * 0.04);
    for (let i = 0; i <= 8; i++) {   // wavy oak edge down the right, back up the left
      const t = i / 8, y = s * (0.08 + t * 0.78), w = s * (0.12 + Math.sin(t * Math.PI) * 0.26) * (i % 2 ? 0.75 : 1);
      g.lineTo(s * 0.5 + w, y);
    }
    g.lineTo(s * 0.52, s * 0.98);
    for (let i = 8; i >= 0; i--) {
      const t = i / 8, y = s * (0.08 + t * 0.78), w = s * (0.12 + Math.sin(t * Math.PI) * 0.26) * (i % 2 ? 0.75 : 1);
      g.lineTo(s * 0.5 - w, y);
    }
    g.closePath();
    g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.35)';
    g.lineWidth = 2;
    g.beginPath(); g.moveTo(s * 0.5, s * 0.08); g.lineTo(s * 0.51, s * 0.95); g.stroke();
  });
}

// opts: scene, physics, groundAt(x, z), waterAt(x, z), roadXAt(z),
//       valley: { origin, trailDist(lx, lz, max), compoundRect(lx, lz, m) }, phone
export function createOaks({ scene, physics, groundAt, waterAt, roadXAt, valley, phone = false }) {
  const variants = [];
  const trees = [];   // { v, x, y, z, yaw, s, season, collider, shapes }
  const LOD = phone ? 38 : 60, FAR = phone ? 230 : 330;
  const leafTex = leafTexture();

  // Trunk colliders, made once and moved by each scatter.
  const colliders = [];
  for (let i = 0; i < MAX; i++) {
    const body = physics.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -500 - i * 3, 0));
    colliders.push(physics.createCollider(RAPIER.ColliderDesc.cylinder(2, 0.45), body));
  }

  const ready = loadGlb('models/env/Oak.glb').then((gltf) => {
    const meshes = {};
    gltf.scene.traverse((o) => { if (o.isMesh) meshes[o.name] = o; });
    let leafBase = null, barkBase = null;
    for (const id of IDS) {
      const v = { id };
      for (const part of ['bark', 'leaves']) {
        for (const lod of ['', '_lo']) {
          const src = meshes[`Oak_${id}_${part}${lod}`];
          const geo = bake(src);
          let mat;
          if (part === 'bark') {
            barkBase = barkBase ?? (() => { const b = src.material.clone(); b.color.multiplyScalar(0.95); return b; })();
            mat = barkBase;
          } else {
            geo.setAttribute('aSeason', new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1));
            leafBase = leafBase ?? leafMaterial(src.material);
            mat = leafBase;
          }
          const mesh = new THREE.InstancedMesh(geo, mat, MAX);
          mesh.count = 0;
          mesh.frustumCulled = false;
          mesh.castShadow = !lod && !phone;
          mesh.receiveShadow = !lod;
          scene.add(mesh);
          v[part + (lod ? 'Lo' : 'Hi')] = mesh;
        }
      }
      // Crown and trunk sizes for the air drop and the falling leaves.
      const lb = v.leavesHi.geometry.boundingBox;
      v.crown = { cx: (lb.min.x + lb.max.x) / 2, cz: (lb.min.z + lb.max.z) / 2, r: Math.max(lb.max.x - lb.min.x, lb.max.z - lb.min.z) * 0.42, y0: Math.max(2.5, lb.min.y + 2), y1: lb.max.y, box: lb.clone() };
      variants.push(v);
    }
    return true;
  });

  // ------------------------------------------------------------ placement
  const ball = new RAPIER.Ball(3);
  const QF = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
  function solidNear(x, y, z, r) {
    ball.radius = r;
    let hit = false;
    physics.intersectionsWithShape({ x, y, z }, { x: 0, y: 0, z: 0, w: 1 }, ball, () => { hit = true; return false; }, QF);
    return hit;
  }
  function fits(x, z, avoid) {
    if (!inRect(x, z, PLAY_AREA, 25)) return false;
    for (const [ax, az, ar] of avoid) if ((x - ax) ** 2 + (z - az) ** 2 < ar * ar) return false;
    for (const [dx, dz] of [[0, 0], [4, 0], [-4, 0], [0, 4], [0, -4]]) if (waterAt(x + dx, z + dz)) return false;
    if (inRect(x, z, SAVANNA_RECT) && onRoad(x, z, 5)) return false;
    if (!inRect(x, z, SAVANNA_RECT) && !inRect(x, z, VALLEY_RECT) && Math.abs(x - roadXAt(z)) < 12) return false;
    if (inRect(x, z, VALLEY_RECT)) {
      const lx = x - valley.origin.x, lz = z - valley.origin.z;
      if (valley.trailDist(lx, lz, 10) < 7 || valley.compoundRect(lx, lz, 12)) return false;
    }
    const g = groundAt(x, z);
    if (Math.abs(groundAt(x + 2.5, z) - groundAt(x - 2.5, z)) > 2 || Math.abs(groundAt(x, z + 2.5) - groundAt(x, z - 2.5)) > 2) return false;
    // Room for the trunk and the crown: no building, wall, rock or other trunk.
    if (solidNear(x, g + 3.6, z, 3) || solidNear(x, g + 9, z, 5.5)) return false;
    if (treeAt(x, g + 8, z, 3)) return false;
    return true;
  }

  // avoid: [[x, z, radius]] (captive site, DSS, the arrival...)
  function scatter(seed, avoid = []) {
    if (!variants.length) return;
    for (const t of trees) for (const sh of t.shapes) removeTreeShape(sh);
    trees.length = 0;
    // Park last mission's trunks, and bring the physics search index up to
    // date (it only refreshes on a physics step) before checking for room.
    colliders.forEach((c, i) => c.parent().setTranslation({ x: 0, y: -500 - i * 3, z: 0 }, true));
    physics.propagateModifiedBodyPositionsToColliders();
    physics.updateSceneQueries();
    const rand = makeRandom((seed % 2147483646) + 1);
    const want = phone ? 30 : MAX;
    // Groves of 1–4 trees round random centres, more in the greener south.
    for (let tries = 0; tries < 400 && trees.length < want; tries++) {
      const x0 = THREE.MathUtils.lerp(PLAY_AREA.x0 + 25, PLAY_AREA.x1 - 25, rand());
      const z0 = THREE.MathUtils.lerp(PLAY_AREA.z0 + 25, PLAY_AREA.z1 - 25, rand());
      const n = 1 + Math.floor(rand() * rand() * 4.5);
      for (let k = 0; k < n && trees.length < want; k++) {
        const a = rand() * Math.PI * 2, r = k ? 9 + rand() * 8 : 0;
        const x = x0 + Math.cos(a) * r, z = z0 + Math.sin(a) * r;
        if (trees.some((t) => (t.x - x) ** 2 + (t.z - z) ** 2 < 100)) continue;
        if (!fits(x, z, avoid)) continue;
        const v = variants[Math.floor(rand() * variants.length)];
        // Mostly green, some turning, a few well into autumn.
        const season = Math.min(1, rand() ** 1.6 * 1.05);
        trees.push({ v, x, z, y: groundAt(x, z) - 0.15, yaw: rand() * Math.PI * 2, s: 0.82 + rand() * 0.42,
          lean: [(rand() - 0.5) * 0.07, (rand() - 0.5) * 0.07], season, shapes: [] });
      }
    }
    // Trunks, crowns for the air drop, unused colliders parked far below.
    const e = new THREE.Euler(), q = new THREE.Quaternion();
    trees.forEach((t, i) => {
      t.m = new THREE.Matrix4().compose(new THREE.Vector3(t.x, t.y, t.z), q.setFromEuler(e.set(t.lean[0], t.yaw, t.lean[1], 'YXZ')), new THREE.Vector3(t.s, t.s, t.s));
      const c = colliders[i];
      c.setRadius?.(0.42 * t.s);
      c.parent().setTranslation({ x: t.x, y: t.y + 2, z: t.z }, true);
      const cr = t.v.crown, cx = Math.cos(t.yaw), sx = Math.sin(t.yaw);
      const wx = t.x + (cr.cx * cx + cr.cz * sx) * t.s, wz = t.z + (-cr.cx * sx + cr.cz * cx) * t.s;
      t.crownAt = [wx, wz];
      t.shapes.push(addTreeShape(null, wx, wz, t.y + cr.y0 * t.s, t.y + cr.y1 * t.s, cr.r * t.s));
      t.shapes.push(addTreeShape(null, t.x, t.z, t.y, t.y + cr.y0 * t.s, 0.6 * t.s));
    });
    for (let i = trees.length; i < MAX; i++) colliders[i].parent().setTranslation({ x: 0, y: -500 - i * 3, z: 0 }, true);
    lodTimer = 0;
  }

  // ------------------------------------------------------------ drawing
  let lodTimer = 0;
  function refresh(cam) {
    const fill = { };
    for (const v of variants) fill[v.id] = { hi: 0, lo: 0 };
    for (const t of trees) {
      const d = Math.hypot(t.x - cam.x, t.z - cam.z);
      if (d > FAR) continue;
      const near = d < LOD;
      const f = fill[t.v.id], i = near ? f.hi++ : f.lo++;
      for (const part of ['bark', 'leaves']) {
        const mesh = t.v[part + (near ? 'Hi' : 'Lo')];
        mesh.setMatrixAt(i, t.m);
        if (part === 'leaves') mesh.geometry.attributes.aSeason.setX(i, t.season);
      }
    }
    for (const v of variants) {
      for (const [key, n] of [['Hi', fill[v.id].hi], ['Lo', fill[v.id].lo]]) {
        for (const part of ['bark', 'leaves']) {
          const mesh = v[part + key];
          mesh.count = n;
          mesh.instanceMatrix.needsUpdate = true;
          if (part === 'leaves') mesh.geometry.attributes.aSeason.needsUpdate = true;
        }
      }
    }
  }

  // ------------------------------------------------------------ falling leaves
  const FALL = phone ? 40 : 90;
  const fallGeo = new THREE.PlaneGeometry(0.16, 0.2);
  const fallMat = new THREE.MeshLambertMaterial({ map: leafTex, alphaTest: 0.5, side: THREE.DoubleSide });
  const falling = new THREE.InstancedMesh(fallGeo, fallMat, FALL);
  falling.frustumCulled = false;
  falling.count = FALL;
  scene.add(falling);
  const leafCols = ['#c9a233', '#d08a2c', '#a8622a', '#8a5a2c', '#b5b04a', '#7d8a3a'].map((c) => new THREE.Color(c));
  const parts = [];
  const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < FALL; i++) { parts.push({ life: -1 }); falling.setMatrixAt(i, hidden); falling.setColorAt(i, leafCols[0]); }
  const pm = new THREE.Matrix4(), pq = new THREE.Quaternion(), pe = new THREE.Euler(), pv = new THREE.Vector3(), ps = new THREE.Vector3();
  let spawnAcc = 0;
  function spawn(t) {
    const p = parts.find((o) => o.life < 0);
    if (!p) return;
    const b = t.v.crown.box, s = t.s;
    // A point in the lower part of the crown (local), turned and scaled like the tree.
    const lx = THREE.MathUtils.lerp(b.min.x, b.max.x, Math.random()) * 0.8, lz = THREE.MathUtils.lerp(b.min.z, b.max.z, Math.random()) * 0.8;
    const ly = THREE.MathUtils.lerp(b.min.y + 2, b.max.y * 0.8, Math.random());
    const c = Math.cos(t.yaw), sn = Math.sin(t.yaw);
    Object.assign(p, {
      x: t.x + (lx * c + lz * sn) * s, y: t.y + ly * s, z: t.z + (-lx * sn + lz * c) * s,
      vy: -(0.55 + Math.random() * 0.5), phase: Math.random() * 6.28, spin: (Math.random() - 0.5) * 6, rot: Math.random() * 6.28,
      life: 0, ground: -1,
    });
    falling.setColorAt(parts.indexOf(p), leafCols[Math.min(leafCols.length - 1, Math.floor((1 - t.season * 0.8) * Math.random() * leafCols.length))]);
    falling.instanceColor.needsUpdate = true;
  }
  function updateLeaves(dt, cam) {
    // Nearby trees shed leaves now and then, the withered ones more.
    const near = trees.filter((t) => Math.hypot(t.crownAt[0] - cam.x, t.crownAt[1] - cam.z) < 45);
    spawnAcc += dt * near.reduce((a, t) => a + 0.25 + t.season * 1.6, 0);
    while (spawnAcc >= 1) { spawnAcc -= 1; spawn(near[Math.floor(Math.random() * near.length)]); }
    const time = wind.time.value;
    const gust = Math.sin(time * 0.55) * 0.5 + 0.75;
    parts.forEach((p, i) => {
      if (p.life < 0) return;
      p.life += dt;
      if (p.ground < 0) {
        // Drift on the breeze, swinging side to side as it falls.
        p.x += (0.6 * gust + Math.sin(time * 1.7 + p.phase) * 0.5) * dt;
        p.z += (0.25 * gust + Math.cos(time * 1.3 + p.phase) * 0.4) * dt;
        p.y += p.vy * dt * (0.8 + Math.sin(time * 2.5 + p.phase) * 0.35);
        p.rot += p.spin * dt;
        const g = groundAt(p.x, p.z);
        if (p.y <= g + 0.03) { p.y = g + 0.03; p.ground = 0; }
      } else {
        p.ground += dt;
      }
      // Lies on the ground a few seconds, then shrinks away; gives up after 25 s.
      const fade = p.ground < 0 ? 1 : 1 - Math.max(0, p.ground - 4) / 2;
      if (fade <= 0 || p.life > 25) { p.life = -1; falling.setMatrixAt(i, hidden); return; }
      pe.set(p.ground < 0 ? Math.sin(p.rot) * 1.1 : -Math.PI / 2, p.rot, p.ground < 0 ? Math.cos(p.rot * 0.7) * 0.8 : 0);
      pm.compose(pv.set(p.x, p.y, p.z), pq.setFromEuler(pe), ps.setScalar(fade));
      falling.setMatrixAt(i, pm);
    });
    falling.instanceMatrix.needsUpdate = true;
  }

  return {
    ready,
    scatter,
    get trees() { return trees; },
    get leavesFalling() { return parts.filter((p) => p.life >= 0).length; },
    update(dt, cam) {
      if (!variants.length) return;
      if ((lodTimer -= dt) <= 0) { lodTimer = 0.25; refresh(cam); }
      if (trees.length) updateLeaves(dt, cam);
    },
  };
}
