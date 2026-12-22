// Northern savanna arrival area.
// Boulders, huts and houses are Meshy models copied many times (one draw call
// per model). Trees, bushes, grass, the road, sky and dust are built in code so
// they can move with the wind at no generation cost.
import * as THREE from 'three';
import { addTreeShape } from './kit/crowns.js';
import { terrainMaterial, mixAttribute } from './kit/terrain.js';
import { photo, plantLook, groundArray, TRIPLANAR } from './kit/photo.js';
import { fbm2 } from './kit/util.js';
import { weathered } from './kit/materials.js';
import { buildSky, SUN_DIR } from './look.js';
import { addSavanna } from './savanna.js';
import RAPIER from '@dimforge/rapier3d-compat';
import { DOORWAYS, cutDoorway, interiorGeometry, interiorMaterial, addRoomColliders } from './kit/doors.js';
import { loadGlb } from './player.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clusterSimplify, addInstanced, splitMesh } from './kit/chunks.js';

export const WORLD_SIZE = 320;
export const wind = { time: { value: 0 } };

// Seeded random so the layout is the same every time the page loads.
export function makeRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// The dirt road winds in from the south to the village centre.
export function roadX(z) {
  return Math.sin(z * 0.045) * 7;
}

// The captive camp: a cleared compound north-east of the village, reached by
// a dirt track from the village edge.
export const CAMP = { x: 50, z: -62, r: 17 };
const TRACK_FROM = { x: 12, z: -14 };

function distToTrack(x, z) {
  const ax = CAMP.x - TRACK_FROM.x, az = CAMP.z - TRACK_FROM.z;
  const t = THREE.MathUtils.clamp(((x - TRACK_FROM.x) * ax + (z - TRACK_FROM.z) * az) / (ax * ax + az * az), 0, 1);
  return Math.hypot(x - (TRACK_FROM.x + ax * t), z - (TRACK_FROM.z + az * t));
}

// DSS extraction point, west of the village beside a river, reached by a
// second track from the village edge.
export const DSS = { x: -55, z: 38, r: 13 };
const DSS_TRACK_FROM = { x: -12, z: 4 };

function distToSegment(x, z, a, b) {
  const ax = b.x - a.x, az = b.z - a.z;
  const t = THREE.MathUtils.clamp(((x - a.x) * ax + (z - a.z) * az) / (ax * ax + az * az), 0, 1);
  return Math.hypot(x - (a.x + ax * t), z - (a.z + az * t));
}
const distToDssTrack = (x, z) => distToSegment(x, z, DSS_TRACK_FROM, DSS);

// The river runs roughly north–south just west of the DSS point.
export function riverX(z) {
  return -80 + Math.sin(z * 0.035) * 8 + Math.sin(z * 0.09) * 2;
}
export const RIVER_HALF_WIDTH = 4.5;

function rollingHills(x, z) {
  return Math.sin(x * 0.045) * Math.cos(z * 0.04) * 3.2 +
    Math.sin(x * 0.11 + 1.3) * Math.sin(z * 0.09 + 0.7) * 0.9;
}

// A dry erosion gully winding in from the east edge (owner, 14 Oct: "not
// just flat land"): 3.8 m deep, a 4 m sandy bed and 35° red-earth walls.
export const GULLY = [[175, -56], [150, -46], [128, -33], [110, -22], [92, -30], [76, -20], [60, -6]];
const GULLY_LEN = GULLY.slice(1).reduce((a, p, i) => a + Math.hypot(p[0] - GULLY[i][0], p[1] - GULLY[i][1]), 0);
export function gullyNear(x, z) {
  let best = { d: 1e9, u: 0, i: 0 }, run = 0;
  for (let i = 1; i < GULLY.length; i++) {
    const [ax, az] = GULLY[i - 1], [bx, bz] = GULLY[i];
    const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
    const t = THREE.MathUtils.clamp(((x - ax) * dx + (z - az) * dz) / (len * len), 0, 1);
    const d = Math.hypot(x - ax - dx * t, z - az - dz * t);
    if (d < best.d) best = { d, u: (run + t * len) / GULLY_LEN, i: i - 1 };
    run += len;
  }
  return best;
}
export function gullyDepth(x, z) {
  if (x < 45 || z < -80 || z > 20) return 0;
  const g = gullyNear(x, z);
  const wob = 1 + 0.25 * Math.sin(g.u * 37) + 0.12 * Math.sin(g.u * 91);
  const ends = 1 - THREE.MathUtils.smoothstep(g.u, 0.8, 1);
  return 3.8 * ends * (1 - THREE.MathUtils.smoothstep(g.d, 2.2 * wob, 7.6 * wob));
}

// The river drops off a rock step north of the village: a waterfall.
export const FALLS = { z: -112, drop: 6, lip: -108.8 };   // lip: where the water leaves the rock
function fallsStep(x, z) {
  if (z > -90) return 0;
  const across = 1 - THREE.MathUtils.smoothstep(Math.abs(x - riverX(z)), 26, 60);
  const wide = 1 - across;
  const step = 1 - THREE.MathUtils.smoothstep(z, FALLS.z - 2.5 - wide * 26, FALLS.z + 1.5 + wide * 12);
  return FALLS.drop * step * (0.35 + 0.65 * across);
}

// Higher, broken hills towards the north, east and west edges.
function edgeHills(x, z) {
  const e = THREE.MathUtils.smoothstep(Math.max(Math.abs(x), -z), 100, 175) * (1 - THREE.MathUtils.smoothstep(z, 40, 110));
  if (e <= 0) return 0;
  return e * (6 + 4 * Math.sin(x * 0.043 + 1.1) * Math.cos(z * 0.037) + 2 * Math.sin(x * 0.12 - z * 0.09));
}

// Rolling ground, flat where the village and the camp sit.
export function groundHeight(x, z) {
  const village = THREE.MathUtils.smoothstep(Math.hypot(x, z), 22, 50);
  const camp = THREE.MathUtils.smoothstep(Math.hypot(x - CAMP.x, z - CAMP.z), CAMP.r, CAMP.r + 22);
  const dss = THREE.MathUtils.smoothstep(Math.hypot(x - DSS.x, z - DSS.z), DSS.r, DSS.r + 15);
  // The river bed is carved 1.6 m into the ground with sloping banks.
  const river = 1 - THREE.MathUtils.smoothstep(Math.abs(x - riverX(z)), RIVER_HALF_WIDTH - 1, RIVER_HALF_WIDTH + 3);
  const flat = Math.min(village, camp, dss);
  return (rollingHills(x, z) + edgeHills(x, z)) * flat + fallsStep(x, z) - gullyDepth(x, z) - river * 1.6;
}

// Height of the river's water surface at a given z.
export function riverLevel(z) {
  // Level above and below the falls, with a clean drop between.
  if (z > FALLS.z - 5 && z < FALLS.z + 6) z = z < FALLS.lip ? FALLS.z - 5 : FALLS.z + 6;
  return groundHeight(riverX(z), z) + 0.9;
}

// True where vegetation and rocks must not be placed: the road, the camp
// track and the camp compound.
export function onRoad(x, z, margin = 0) {
  return (z > 4 && Math.abs(x - roadX(z)) < 2.6 + margin) ||
    distToTrack(x, z) < 2.2 + margin ||
    distToDssTrack(x, z) < 2.2 + margin ||
    Math.hypot(x - DSS.x, z - DSS.z) < DSS.r + margin ||
    Math.abs(x - riverX(z)) < RIVER_HALF_WIDTH + 1 + margin ||
    Math.hypot(x - CAMP.x, z - CAMP.z) < CAMP.r + margin ||
    gullyDepth(x, z) > 1.2 ||
    (Math.abs(z - FALLS.z) < 6 + margin && Math.abs(x - riverX(z)) < 28);
}

// Bends vertices sideways over time, more strongly the higher they are.
// `stiffness` sets how much of the sway the lower part of the mesh receives.
export function addWind(material, strength, stiffness = 1.5, base = 0) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = wind.time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec2 anchor = instanceMatrix[3].xz;
        #else
          vec2 anchor = modelMatrix[3].xz;
        #endif
        float bend = ${base.toFixed(2)} + pow(max(transformed.y, 0.0), ${stiffness.toFixed(2)});
        float gust = sin(uTime * 0.6 + anchor.x * 0.05) * 0.5 + 0.7;
        float sway = sin(uTime * 1.7 + anchor.x * 0.35 + anchor.y * 0.27)
                   + 0.35 * sin(uTime * 4.1 + transformed.x * 3.0 + anchor.y);
        transformed.x += sway * bend * ${strength.toFixed(3)} * gust;
        transformed.z += sway * bend * ${(strength * 0.5).toFixed(3)} * gust;`
      );
  };
  material.customProgramCacheKey = () => `wind${strength}|${stiffness}|${base}`;
  return material;
}

export function addFixedCollider(physics, desc, position, rotation) {
  const body = physics.createRigidBody(
    RAPIER.RigidBodyDesc.fixed()
      .setTranslation(position.x, position.y, position.z)
      .setRotation(rotation ?? { x: 0, y: 0, z: 0, w: 1 })
  );
  return physics.createCollider(desc, body);
}

// Colliders people can see through (stick fences, lattice walls): they stop
// bodies but not a guard's eyes (hostiles.js line of sight).
export const seeThrough = new Set();

function buildGround(scene, physics) {
  const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, 200, 200);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = [], wet = [];
  const laterite = new THREE.Color('#a8502c');
  const sand = new THREE.Color('#c9a275');
  const rockGrey = new THREE.Color('#7d7064');
  for (let i = 0; i < pos.count; i++) pos.setY(i, groundHeight(pos.getX(i), pos.getZ(i)));
  geo.computeVertexNormals();
  const nrm = geo.attributes.normal;
  const dry = new THREE.Color('#c4a560');
  const grass = new THREE.Color('#7e8a3a');
  const dirt = new THREE.Color('#cf7c43');
  const lush = new THREE.Color('#7f9a3e');
  const gravel = new THREE.Color('#8a7a68');
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const patch = THREE.MathUtils.smoothstep(fbm2(x * 0.045 + 3, z * 0.045), 0.3, 0.68);
    c.copy(dry).lerp(grass, 0.25 + patch * 0.6);
    // Packed red earth around the village and along the road.
    c.lerp(dirt, 1 - THREE.MathUtils.smoothstep(Math.hypot(x, z), 8, 26));
    if (z > 4) c.lerp(dirt, 1 - THREE.MathUtils.smoothstep(Math.abs(x - roadX(z)), 1.6, 3.4));
    c.lerp(dirt, 1 - THREE.MathUtils.smoothstep(distToTrack(x, z), 1.2, 2.8));
    c.lerp(dirt, 1 - THREE.MathUtils.smoothstep(distToDssTrack(x, z), 1.2, 2.8));
    c.lerp(dirt, 1 - THREE.MathUtils.smoothstep(Math.hypot(x - DSS.x, z - DSS.z), DSS.r - 5, DSS.r + 2));
    // Greener, damper ground along the river; grey gravel in the bed.
    const rd = Math.abs(x - riverX(z));
    c.lerp(lush, 1 - THREE.MathUtils.smoothstep(rd, RIVER_HALF_WIDTH + 1, RIVER_HALF_WIDTH + 9));
    c.lerp(gravel, 1 - THREE.MathUtils.smoothstep(rd, RIVER_HALF_WIDTH - 1, RIVER_HALF_WIDTH + 1));
    c.lerp(dirt, 1 - THREE.MathUtils.smoothstep(Math.hypot(x - CAMP.x, z - CAMP.z), CAMP.r - 4, CAMP.r + 3));
    // Steep ground shows bare earth: red laterite gully walls, grey rock at the falls.
    const slope = 1 - nrm.getY(i);
    const g = gullyDepth(x, z);
    c.lerp(laterite, THREE.MathUtils.smoothstep(slope, 0.06, 0.2) * (g > 0.3 ? 0.95 : 0.6));
    if (g > 2.8) c.lerp(sand, THREE.MathUtils.smoothstep(g, 2.8, 3.6) * 0.8);
    if (Math.abs(z - FALLS.z) < 8) c.lerp(rockGrey, THREE.MathUtils.smoothstep(slope, 0.15, 0.4));
    colors.push(c.r, c.g, c.b);
    wet.push(Math.max(1 - THREE.MathUtils.smoothstep(rd, RIVER_HALF_WIDTH, RIVER_HALF_WIDTH + 5), g > 3 ? 0.25 : 0));
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('aWet', new THREE.Float32BufferAttribute(wet, 1));
  geo.setAttribute('aMix', mixAttribute(colors));
  const mesh = new THREE.Mesh(geo, terrainMaterial());
  mesh.receiveShadow = true;
  scene.add(splitMesh(mesh));

  const vertices = new Float32Array(pos.array);
  const indices = new Uint32Array(geo.index.array);
  addFixedCollider(physics, RAPIER.ColliderDesc.trimesh(vertices, indices), { x: 0, y: 0, z: 0 });
  // What the ground shows at a spot (for the grass field).
  const mixA = geo.attributes.aMix.array, cellW = WORLD_SIZE / 200;
  return (x, z) => {
    const i = Math.round(THREE.MathUtils.clamp((x + WORLD_SIZE / 2) / cellW, 0, 200)), j = Math.round(THREE.MathUtils.clamp((z + WORLD_SIZE / 2) / cellW, 0, 200));
    const k = (j * 201 + i) * 4;
    return [mixA[k], mixA[k + 1], mixA[k + 2], mixA[k + 3]];
  };
}

// A rectangular mud-brick house with a real doorway you can walk through —
// a stand-in for the "searchable building" in the first mission.
function buildHouse(scene, physics, cx, cz) {
  const y = groundHeight(cx, cz);
  const mat = weathered(new THREE.MeshStandardMaterial({ color: '#a8794f', roughness: 0.95 }), { grime: 0.45, moss: 0.05, streaks: 0.5, earth: 0.4 });
  const W = 10, D = 7, H = 3.2, T = 0.4, DOOR = 1.6;
  const walls = [
    // [width, depth, x, z]
    [W, T, 0, -D / 2],                                   // back
    [T, D, -W / 2, 0],                                   // left
    [T, D, W / 2, 0],                                    // right
    [(W - DOOR) / 2, T, -(W + DOOR) / 4, D / 2],         // front-left of door
    [(W - DOOR) / 2, T, (W + DOOR) / 4, D / 2],          // front-right of door
    [T, D / 2, 0, -D / 4],                               // inner partition
  ];
  for (const [w, d, x, z] of walls) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, H, d), mat);
    m.position.set(cx + x, y + H / 2, cz + z);
    m.castShadow = m.receiveShadow = true;
    scene.add(m);
    addFixedCollider(physics, RAPIER.ColliderDesc.cuboid(w / 2, H / 2, d / 2), m.position);
  }
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(DOOR, 0.6, T), mat);
  lintel.position.set(cx, y + H - 0.3, cz + D / 2);
  scene.add(lintel);
  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(W + 1, 0.15, D + 1),
    new THREE.MeshStandardMaterial({ color: '#8a6a4f', metalness: 0.4, roughness: 0.7 })
  );
  roof.position.set(cx, y + H + 0.1, cz);
  roof.rotation.x = 0.05;
  roof.castShadow = true;
  scene.add(roof);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshStandardMaterial({ color: '#6b4a33' }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(cx, y + 0.02, cz);
  floor.receiveShadow = true;
  scene.add(floor);
}

// ---- Textures painted at start-up (no downloads, no credits) ----

export function canvasTexture(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function cardMaterial(map, strength, stiffness, base, canopy = false) {
  return plantLook(addWind(new THREE.MeshStandardMaterial({
    map, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 1, envMapIntensity: 0.8,
  }), strength, stiffness, base), { ao: canopy ? 0 : 0.45, canopy });
}

// An acacia's wood, grown as a fractal: the trunk forks into limbs, each limb
// into smaller branches, those into twigs, all bending out and up to the flat
// crown (unit height, tips at about 1.25). `far` = without the twigs.
export function acaciaTrunkGeometry(far = false) {
  const parts = [];
  const limb = (from, to, r0, r1, sides) => {
    const d = new THREE.Vector3().subVectors(to, from), len = d.length();
    const g = new THREE.CylinderGeometry(r1, r0, len, sides, 1, true);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (r0 > 0.12 ? 2 : 1), uv.getY(i) * len * 1.6);
    g.translate(0, len / 2, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    g.translate(from.x, from.y, from.z);
    parts.push(g);
  };
  const V = (x, y, z) => new THREE.Vector3(x, y, z), rand = makeRandom(5);
  limb(V(0, -0.06, 0), V(0.02, 0.1, 0), 0.4, 0.24, far ? 6 : 9);
  limb(V(0.02, 0.09, 0), V(0.1, 0.42, 0.04), 0.245, 0.2, far ? 5 : 9);
  limb(V(0.1, 0.41, 0.04), V(0.04, 0.72, 0.0), 0.205, 0.15, far ? 5 : 8);
  // One branch: a stretch in its own direction, then two or three smaller
  // ones of the same shape, turned to either side.
  const grow = (p, a, rise, len, r, depth) => {
    const kink = (rand() - 0.5) * 0.35, q = V(p.x + Math.cos(a + kink) * len, Math.min(1.27, p.y + rise), p.z + Math.sin(a + kink) * len);
    limb(p, q, r, r * 0.66, far ? 3 : depth > 1 ? 6 : depth ? 5 : 3);
    if (depth === (far ? 1 : 0)) return;
    const n = depth > 1 ? 2 + (rand() < 0.4) : 2;
    for (let i = 0; i < n; i++) grow(q, a + (i - (n - 1) / 2) * (0.95 - depth * 0.12) + (rand() - 0.5) * 0.3, rise * (0.5 + rand() * 0.25), len * (0.68 + rand() * 0.18), r * 0.64, depth - 1);
  };
  for (let i = 0; i < 4; i++) grow(V(0.05, 0.58 + (i % 3) * 0.06, 0.01), i * 1.62 + 0.4, 0.3, 0.42 + (i % 2) * 0.12, 0.115, 2);
  return mergeGeometries(parts);
}
let barkMat = null;
export const acaciaBark = () => (barkMat ??= new THREE.MeshStandardMaterial({ map: photo('b_acacia', { repeat: true }), color: '#e9ddd0', roughness: 1 }));

// Acacias: forked trunk plus a flat, layered umbrella of leaf cards.
function buildTrees(scene, physics, rand, spots) {
  const bark = acaciaBark();
  const leaf = cardMaterial(photo('f_acacia'), 0.05, 1, 1, true);

  const card = new THREE.PlaneGeometry(1, 1);
  card.rotateX(-Math.PI / 2); // lie flat, like the acacia's umbrella

  const CARDS = 22;
  const trunks = [], canopy = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();
  const sc = new THREE.Vector3();
  const color = new THREE.Color();
  let k = 0;
  spots.forEach(([x, z, big], i) => {
    const y = groundHeight(x, z);
    const h = big ? 5 : 2.8 + rand() * 1.8; // trunk; branches reach ~1.3 × this
    const w = (big ? 1.8 : 1) * (2.2 + rand() * 1.4); // canopy radius
    const lean = (rand() - 0.5) * 0.2;
    q.setFromEuler(e.set(lean, rand() * 6.28, lean));
    m.compose(v.set(x, y, z), q, sc.set(big ? 1.8 : 1, h, big ? 1.8 : 1));
    trunks.push({ m: m.clone() });
    for (let c = 0; c < CARDS; c++) {
      const a = rand() * 6.28;
      const r = Math.sqrt(rand()) * w * 0.75;
      const layer = rand();
      m.compose(
        // Sits on the branch tips (about 1.3 × trunk height); cards tilt so the
        // canopy has depth from the side as well as from below.
        v.set(x + Math.cos(a) * r, y + h * 1.22 + layer * 1.3 - (r / w) * 0.6, z + Math.sin(a) * r),
        q.setFromEuler(e.set((rand() - 0.5) * 0.9, rand() * 6.28, (rand() - 0.5) * 0.9)),
        sc.setScalar(w * (0.75 + rand() * 0.5))
      );
      const t = 0.85 + rand() * 0.3;
      canopy.push({ m: m.clone(), c: new THREE.Color().setRGB(t, t, t * 0.9) });
    }
    addFixedCollider(physics, RAPIER.ColliderDesc.cylinder(2, big ? 0.5 : 0.3), { x, y: y + 2, z });
    addTreeShape(physics, x, z, y + h * 1.22 - 0.7, y + h * 1.22 + 1.4, w * 0.95);
    addTreeShape(physics, x, z, y, y + h * 1.22 - 0.7, big ? 0.6 : 0.4);
  });
  addInstanced(scene, acaciaTrunkGeometry(), bark, trunks, { maxDist: 420, lo: acaciaTrunkGeometry(true), loDist: 45 });
  addInstanced(scene, card, leaf, canopy, { maxDist: 420 });
}

// Bushes: a few upright leaf cards crossed at random angles.
function buildBushes(scene, rand) {
  const count = 260;
  const CARDS = 3;
  const card = new THREE.PlaneGeometry(1.9, 1.3);
  card.translate(0, 0.6, 0);
  const mat = cardMaterial(photo('f_shrub'), 0.05, 1.2, 0);
  const list = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const sc = new THREE.Vector3();
  const color = new THREE.Color();
  let k = 0;
  for (let i = 0; i < count; i++) {
    let x, z;
    do {
      x = (rand() - 0.5) * WORLD_SIZE * 0.85;
      z = (rand() - 0.5) * WORLD_SIZE * 0.85;
    } while (Math.hypot(x, z) < 24 || onRoad(x, z, 1.5));
    const size = 0.7 + rand() * 1.1;
    const y = groundHeight(x, z) - 0.1;
    const yaw = rand() * 6.28;
    const tint = 0.8 + rand() * 0.35;
    for (let c = 0; c < CARDS; c++) {
      q.setFromEuler(e.set((rand() - 0.5) * 0.3, yaw + (c / CARDS) * Math.PI, 0));
      m.compose(new THREE.Vector3(x, y, z), q, sc.set(size, size * (0.8 + rand() * 0.4), size));
      list.push({ m: m.clone(), c: new THREE.Color().setRGB(tint, tint, tint * 0.85) });
    }
  }
  addInstanced(scene, card, mat, list, { maxDist: 220 });
}

// Specks of dust drifting across the road in the low sun.
function buildDust(scene, rand) {
  const count = 400;
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (rand() - 0.5) * 60;
    pos[i * 3 + 1] = rand() * 4;
    pos[i * 3 + 2] = (rand() - 0.5) * 60;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const dust = new THREE.Points(geo, new THREE.PointsMaterial({
    color: '#ffe0a8', size: 0.06, transparent: true, opacity: 0.55, depthWrite: false,
  }));
  // Round, soft specks (points are square by default).
  dust.material.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.a *= smoothstep(0.5, 0.1, length(gl_PointCoord - 0.5));'); };
  dust.frustumCulled = false;
  scene.add(dust);
  return (dt, center) => {
    const a = geo.attributes.position.array;
    for (let i = 0; i < count; i++) {
      a[i * 3] += dt * (0.8 + (i % 7) * 0.1);
      a[i * 3 + 1] += Math.sin(wind.time.value * 0.7 + i) * dt * 0.1;
      a[i * 3 + 2] += dt * 0.3;
      // Keep the dust in a 60 m box around the player.
      for (const [axis, half] of [[0, 30], [2, 30]]) {
        const c = axis === 0 ? center.x : center.z;
        if (a[i * 3 + axis] - c > half) a[i * 3 + axis] -= half * 2;
        if (a[i * 3 + axis] - c < -half) a[i * 3 + axis] += half * 2;
      }
    }
    geo.attributes.position.needsUpdate = true;
  };
}

// Bakes a loaded GLB into a single geometry + material for instancing.
export function bakeModel(gltf) {
  gltf.scene.updateMatrixWorld(true);
  let mesh;
  gltf.scene.traverse((o) => { if (o.isMesh && !mesh) mesh = o; });
  // Compressed models store positions as small integers; expand them to
  // floats before baking in the node transform, or the values overflow.
  const geo = mesh.geometry.clone();
  for (const [name, a] of Object.entries(geo.attributes)) {
    if (a.array instanceof Float32Array) continue;
    const f = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) f[i * a.itemSize + k] = a.getComponent(i, k);
    geo.setAttribute(name, new THREE.BufferAttribute(f, a.itemSize));
  }
  geo.applyMatrix4(mesh.matrixWorld);
  geo.computeBoundingBox();
  return { geo, mat: mesh.material, box: geo.boundingBox };
}

// Places copies of one Meshy model. `items` are [x, z, rotation, scale, sink].
// Box collider fitted to a copied rock. `s` is a number or a Vector3.
export function rockCollider(physics, box) {
  return (x, y, z, rot, s, q) => {
    const sv = typeof s === 'number' ? new THREE.Vector3(s, s, s) : s;
    const hx = (box.max.x - box.min.x) * sv.x * 0.5;
    const hy = (box.max.y - box.min.y) * sv.y * 0.5;
    const hz = (box.max.z - box.min.z) * sv.z * 0.5;
    addFixedCollider(physics, RAPIER.ColliderDesc.cuboid(hx, hy, hz), { x, y: y + hy, z }, q);
  };
}

// Weathered granite: dark crack lines and patches of orange, yellow and pale
// green lichen, painted procedurally in world space so every copy differs.
export function makeGranite(model) {
  model.mat = model.mat.clone();
  model.mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRockPos; varying vec3 vRockN;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 rp = vec4(transformed, 1.0);
        vRockN = objectNormal;
        #ifdef USE_INSTANCING
          rp = instanceMatrix * rp;
          vRockN = mat3(instanceMatrix) * vRockN;
        #endif
        vRockPos = (modelMatrix * rp).xyz;`);
    shader.uniforms.uGround = { value: groundArray() };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vRockPos; varying vec3 vRockN;
        ${TRIPLANAR}
        float h3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
        float n3(vec3 p) {
          vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z);
        }
        float rockH;`)
      .replace('#include <color_fragment>', `
        vec3 rn = normalize(vRockN);
        vec3 fine = triRock(vRockPos * 0.42, rn, 4.0), broad = triRock(vRockPos * 0.09 + 3.1, rn, 4.0);
        rockH = dot(fine, vec3(0.33));
        vec3 col = fine * (broad / vec3(0.392, 0.342, 0.287)) * vec3(0.86, 0.80, 0.72);
        // Rain streaks down the sides, sun-bleached tops, earth at the foot.
        float streak = n3(vec3(vRockPos.xz * 0.8, vRockPos.y * 0.1)) * 0.6 + n3(vRockPos * 0.5 + 4.0) * 0.4;
        col *= mix(1.0, 0.76 + 0.32 * smoothstep(0.25, 0.7, streak), 1.0 - smoothstep(0.35, 0.8, rn.y));
        col *= 0.86 + 0.26 * smoothstep(0.1, 0.9, rn.y);
        col = mix(col, col * vec3(1.12, 0.86, 0.62), smoothstep(0.45, 0.75, n3(vRockPos * 0.35 + 9.0)) * 0.6);
        diffuseColor.rgb = col;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = bumpFrom(normal, sqrt(rockH), -vViewPosition, 0.09 * (1.0 - smoothstep(14.0, 45.0, length(vViewPosition))));`);
  };
  return model;
}

export function placeCopies(scene, model, items, makeCollider) {
  const copies = [];
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  items.forEach(([x, z, rot, scale, sink = 0, tilt = 0], i) => {
    // `scale` is a number, or [sx, sy, sz] for squashed or stretched copies.
    const sv = Array.isArray(scale) ? new THREE.Vector3(...scale) : new THREE.Vector3(scale, scale, scale);
    const y = groundHeight(x, z) - sink * sv.y;
    q.setFromEuler(e.set(tilt, rot, tilt * 0.5));
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, sv);
    // Slight tint so repeated copies don't look identical.
    const t = 0.88 + ((i * 37) % 13) / 13 * 0.24;
    copies.push({ m, c: new THREE.Color().setRGB(t, t * (0.95 + ((i * 11) % 7) / 140), t * 0.92) });
    makeCollider?.(x, y, z, rot, Array.isArray(scale) ? sv : scale, q);
  });
  // In map squares, lighter copies far away (kit/chunks.js).
  addInstanced(scene, model.geo, model.mat, copies, { maxDist: 420, lo: model.lo, loDist: 60 });
}

async function addMeshyPieces(scene, physics, rand) {
  const [boulder, house, hut] = (await Promise.all([
    loadGlb('models/env/Boulder_Granite.glb'),
    loadGlb('models/env/House_MudBrick_TinRoof.glb'),
    loadGlb('models/env/Hut_Thatched_Round.glb'),
  ])).map(bakeModel);

  // Scattered boulders and small clusters across the savanna.
  const rocks = [];
  for (let i = 0; i < 70; i++) {
    const a = rand() * 6.28;
    const d = 26 + rand() * 110;
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (onRoad(x, z, 2)) continue;
    const n = rand() < 0.4 ? 2 + Math.floor(rand() * 3) : 1;
    for (let k = 0; k < n; k++) {
      rocks.push([x + (rand() - 0.5) * 4, z + (rand() - 0.5) * 4, rand() * 6.28, 0.6 + rand() * 1.6, 0.15 + rand() * 0.2, (rand() - 0.5) * 0.4]);
    }
  }
  // Roadside rocks like the foreground of the arrival picture.
  for (let z = 14; z < 120; z += 7 + rand() * 6) {
    const side = rand() < 0.5 ? -1 : 1;
    rocks.push([roadX(z) + side * (4 + rand() * 3), z, rand() * 6.28, 0.7 + rand() * 0.9, 0.2, (rand() - 0.5) * 0.3]);
  }
  makeGranite(boulder);
  // Rocks and kopje hills are seen mostly from a distance: a lighter mesh
  // keeps phones smooth (the roadside rocks below keep full detail).
  const lightBoulder = { ...boulder, geo: clusterSimplify(boulder.geo, 12), lo: clusterSimplify(boulder.geo, 5) };
  boulder.lo = lightBoulder.geo;
  const nearRocks = rocks.filter(([x, z]) => Math.abs(x - roadX(z)) < 12 && z > 10);
  placeCopies(scene, boulder, nearRocks, rockCollider(physics, boulder.box));
  placeCopies(scene, lightBoulder, rocks.filter((r) => !nearRocks.includes(r)), rockCollider(physics, boulder.box));

  // Granite kopjes like the reference art: a skirt of wide, squashed boulders,
  // stacked pillars above it and rounded blocks balanced on top. All solid.
  const hills = [];
  for (const [cx, cz] of [[-95, -60], [70, -105], [120, 20], [-120, 55], [30, 140], [-40, -130]]) {
    for (let k = 0; k < 9; k++) { // base skirt
      const a = (k / 9) * 6.28 + rand() * 0.5, r = 10 + rand() * 8;
      const w = 5 + rand() * 4;
      hills.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r, rand() * 6.28, [w, w * (0.45 + rand() * 0.3), w * (0.8 + rand() * 0.4)], 0.2, (rand() - 0.5) * 0.3]);
    }
    let top = 0;
    for (let k = 0; k < 5; k++) { // core pillars, each sitting on the last
      const a = rand() * 6.28, r = rand() * 5;
      const w = 6 - k * 0.7 + rand() * 2;
      const hgt = w * (0.9 + rand() * 0.6);
      hills.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r, rand() * 6.28, [w, hgt, w * (0.8 + rand() * 0.3)], -top / hgt, (rand() - 0.5) * 0.25]);
      top += (boulder.box.max.y - boulder.box.min.y) * hgt * 0.62;
    }
    for (let k = 0; k < 3; k++) { // balanced rocks on the summit
      const a = rand() * 6.28, r = 1 + rand() * 3;
      const w = 2.2 + rand() * 1.5;
      hills.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r, rand() * 6.28, [w, w * 1.3, w], -top / (w * 1.3), (rand() - 0.5) * 0.4]);
    }
  }
  placeCopies(scene, lightBoulder, hills, rockCollider(physics, boulder.box));

  // Village: thatched huts in a ring and tin-roof houses around the enterable house.
  const hutSpots = [[-14, -6, 0.6], [-9, -15, 0.2], [2, -17, 0], [13, -12, -0.5], [16, 2, -1.4], [-16, 6, 1.9], [9, 14, 3.4], [-22, -12, 1], [21, -6, 2]];
  const hutScale = 2.6;
  house.mat = weathered(house.mat, { grime: 0.45, moss: 0.05, streaks: 0.5, earth: 0.62 });
  hut.mat = weathered(hut.mat, { grime: 0.4, moss: 0.05, streaks: 0.3, earth: 0.42 });
  // Every hut and house can be entered through its door (kit/doors.js).
  const enter = (model, spec) => {
    model.mat = cutDoorway(model.mat, spec);
    const inside = { geo: interiorGeometry(spec), mat: interiorMaterial() };
    const walls = (x, y, z, rot, s, q) => addRoomColliders(physics, spec, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q ?? new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rot, 0)), new THREE.Vector3(s, s, s)));
    return { inside, walls };
  };
  const hutDoor = enter(hut, DOORWAYS.Hut_Thatched_Round), houseDoor = enter(house, DOORWAYS.House_MudBrick_TinRoof);
  const hutItems = hutSpots.map(([x, z, r]) => [x, z, r, hutScale]);
  placeCopies(scene, hut, hutItems, hutDoor.walls);
  placeCopies(scene, hutDoor.inside, hutItems);
  const houseSpots = [[-24, 2, 1.3], [24, 10, -1.8], [-6, -28, 0.1], [12, -26, -0.3], [28, -18, -1.2]];
  const houseScale = 3.6;
  const houseItems = houseSpots.map(([x, z, r]) => [x, z, r, houseScale]);
  placeCopies(scene, house, houseItems, houseDoor.walls);
  placeCopies(scene, houseDoor.inside, houseItems);
}

export function buildWorld(scene, physics, { phone = false } = {}) {
  const rand = makeRandom(9);

  // Late-afternoon sun, high enough for bright, clear light like the reference art.
  const sunDir = SUN_DIR;
  const sky = buildSky(scene, wind.time);
  scene.fog = new THREE.Fog('#f3dcb2', 110, 320);

  const hemi = new THREE.HemisphereLight('#f4efe2', '#8f6a45', 0.7);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff0d2', 3.4);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(phone ? 1024 : 2048);
  const sc = sun.shadow.camera;
  const reach = phone ? 34 : 45;
  sc.left = sc.bottom = -reach;
  sc.right = sc.top = reach;
  sc.far = 250;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.05;   // no flicker of a body's shadow on itself
  sun.userData.offset = sunDir.clone().normalize().multiplyScalar(90);
  scene.add(sun, sun.target);

  const mixAt = buildGround(scene, physics);
  // Everything else lives in a group that is hidden when the player is far
  // away (in the river valley), so it costs nothing there.
  const near = new THREE.Group();
  scene.add(near);
  buildHouse(near, physics, 0, -4);

  const treeSpots = [];
  for (let i = 0; i < 90; i++) {
    const a = rand() * 6.28;
    const d = 22 + rand() * 120;
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (!onRoad(x, z, 2.5)) treeSpots.push([x, z]);
  }
  // A big shade tree beside the road at the arrival point.
  treeSpots.push([roadX(40) - 8, 40, true]);
  treeSpots.push([DSS.x + 12, DSS.z + 16, true]); // shade tree over the DSS canopy
  buildTrees(near, physics, rand, treeSpots);
  buildBushes(near, rand);
  const updateDust = buildDust(scene, rand);

  let updateSavanna = () => {};
  // The skyline hills sit on the open country, so they wait for it (main calls landBuilt).
  let landBuilt;
  const landReady = new Promise((r) => { landBuilt = r; });
  const ready = Promise.all([
    addMeshyPieces(near, physics, rand),
    addSavanna(scene, physics, landReady, phone).then((f) => { updateSavanna = f; }),
  ]).catch((err) => console.error(err));
  const hideBeyond = phone ? 110 : 200; // metres outside the savanna's edge

  return {
    mixAt,
    sun,
    hemi,
    sky,
    ready,
    landBuilt: (heightAt) => landBuilt(heightAt),
    update(dt, playerPos) {
      wind.time.value += dt;
      sky.position.copy(playerPos);
      updateDust(dt, playerPos);
      updateSavanna(dt, playerPos);
      const out = Math.hypot(Math.max(0, Math.abs(playerPos.x) - WORLD_SIZE / 2), Math.max(0, Math.abs(playerPos.z) - WORLD_SIZE / 2));
      near.visible = out < hideBeyond;
    },
  };
}
