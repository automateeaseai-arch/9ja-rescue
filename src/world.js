// Northern savanna arrival area.
// Boulders, huts and houses are Meshy models copied many times (one draw call
// per model). Trees, bushes, grass, the road, sky and dust are built in code so
// they can move with the wind at no generation cost.
import * as THREE from 'three';
import { addTreeShape } from './kit/crowns.js';
import { terrainMaterial } from './kit/terrain.js';
import { addSavanna } from './savanna.js';
import RAPIER from '@dimforge/rapier3d-compat';
import { DOORWAYS, cutDoorway, interiorGeometry, interiorMaterial, addRoomColliders } from './kit/doors.js';
import { loadGlb } from './player.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clusterSimplify } from './kit/chunks.js';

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
export const FALLS = { z: -112, drop: 6 };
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

// Gradient sky dome with a warm golden-hour glow around the sun.
export function buildSky(scene, sunDir, colors = {}) {
  const geo = new THREE.SphereGeometry(380, 32, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uSun: { value: sunDir.clone().normalize() },
      uTop: { value: new THREE.Color(colors.top ?? '#3f8ee0') },
      uHorizon: { value: new THREE.Color(colors.horizon ?? '#f5e1bc') },
      uGlow: { value: new THREE.Color(colors.glow ?? '#ffd27a') },
      uTime: wind.time,
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      uniform vec3 uSun, uTop, uHorizon, uGlow; uniform float uTime; varying vec3 vDir;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
      void main(){
        float h = clamp(vDir.y, 0.0, 1.0);
        vec3 col = mix(uHorizon, uTop, pow(h, 0.55));
        float s = max(dot(vDir, uSun), 0.0);
        col += uGlow * (pow(s, 8.0) * 0.6 + pow(s, 200.0) * 2.0);
        // Soft drifting clouds.
        vec2 uv = vDir.xz / max(vDir.y, 0.08) * 1.4 + vec2(uTime * 0.008, 0.0);
        float c = noise(uv) * 0.6 + noise(uv * 2.3) * 0.3 + noise(uv * 5.1) * 0.1;
        c = smoothstep(0.55, 0.85, c) * smoothstep(0.03, 0.25, vDir.y);
        col = mix(col, mix(vec3(1.0, 0.93, 0.82), uGlow, 0.25 + 0.5 * pow(s, 4.0)), c * 0.8);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const sky = new THREE.Mesh(geo, mat);
  sky.frustumCulled = false;
  scene.add(sky);
  return sky;
}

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
    const patch = (Math.sin(x * 0.3) * Math.cos(z * 0.27) + 1) * 0.5;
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
  const mesh = new THREE.Mesh(geo, terrainMaterial());
  mesh.receiveShadow = true;
  scene.add(mesh);

  const vertices = new Float32Array(pos.array);
  const indices = new Uint32Array(geo.index.array);
  addFixedCollider(physics, RAPIER.ColliderDesc.trimesh(vertices, indices), { x: 0, y: 0, z: 0 });
}

// A rectangular mud-brick house with a real doorway you can walk through —
// a stand-in for the "searchable building" in the first mission.
function buildHouse(scene, physics, cx, cz) {
  const y = groundHeight(cx, cz);
  const mat = new THREE.MeshStandardMaterial({ color: '#b0683f', roughness: 0.95 });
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

// A ragged clump of small acacia leaves on a transparent background.
function leafTexture(rand, hue) {
  return canvasTexture(256, (g, n) => {
    for (let i = 0; i < 900; i++) {
      const a = rand() * Math.PI * 2;
      const r = Math.pow(rand(), 0.6) * n * 0.46;
      const x = n / 2 + Math.cos(a) * r;
      const y = n / 2 + Math.sin(a) * r * 0.8;
      const l = 30 + rand() * 24 - (r / n) * 8;
      g.fillStyle = `hsl(${hue + rand() * 18}, ${38 + rand() * 20}%, ${l}%)`;
      g.beginPath();
      g.ellipse(x, y, 3 + rand() * 4, 1.5 + rand() * 2, rand() * Math.PI, 0, Math.PI * 2);
      g.fill();
    }
    // A few twigs showing through.
    g.strokeStyle = 'rgba(70,50,35,0.8)';
    for (let i = 0; i < 10; i++) {
      g.lineWidth = 1 + rand();
      g.beginPath();
      g.moveTo(n / 2, n / 2);
      g.lineTo(n / 2 + (rand() - 0.5) * n * 0.8, n / 2 + (rand() - 0.5) * n * 0.6);
      g.stroke();
    }
  });
}

// A tuft of thin, curved dry grass blades.
function grassTexture(rand) {
  return canvasTexture(256, (g, n) => {
    for (let i = 0; i < 70; i++) {
      const x0 = n * (0.25 + rand() * 0.5);
      const h = n * (0.5 + rand() * 0.48);
      const lean = (rand() - 0.5) * n * 0.5;
      const w = 2 + rand() * 3;
      const grad = g.createLinearGradient(0, n, 0, n - h);
      const hue = rand() < 0.45 ? 68 + rand() * 24 : 34 + rand() * 14; // green and straw mixed
      grad.addColorStop(0, `hsl(${hue}, 40%, 28%)`);
      grad.addColorStop(0.6, `hsl(${hue}, 55%, ${48 + rand() * 12}%)`);
      grad.addColorStop(1, `hsl(${hue + 6}, 60%, ${68 + rand() * 12}%)`);
      g.fillStyle = grad;
      g.beginPath();
      g.moveTo(x0 - w, n);
      g.quadraticCurveTo(x0 + lean * 0.3, n - h * 0.6, x0 + lean, n - h);
      g.quadraticCurveTo(x0 + lean * 0.3 + w * 0.5, n - h * 0.6, x0 + w, n);
      g.fill();
    }
  });
}

function cardMaterial(map, strength, stiffness, base) {
  return addWind(new THREE.MeshStandardMaterial({
    map, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 1,
  }), strength, stiffness, base);
}

// Trunk with three forking branches, merged into one geometry for instancing.
function acaciaTrunkGeometry() {
  const parts = [];
  const trunk = new THREE.CylinderGeometry(0.14, 0.3, 1, 7);
  trunk.translate(0, 0.5, 0);
  parts.push(trunk);
  for (let i = 0; i < 3; i++) {
    const b = new THREE.CylinderGeometry(0.05, 0.12, 0.6, 5);
    b.translate(0, 0.3, 0);
    b.rotateZ(0.7);
    b.rotateY((i / 3) * Math.PI * 2);
    b.translate(0, 0.85, 0);
    parts.push(b);
  }
  return mergeGeometries(parts.map((g) => g.toNonIndexed()));
}

// Acacias: forked trunk plus a flat, layered umbrella of leaf cards.
function buildTrees(scene, physics, rand, spots) {
  const bark = new THREE.MeshStandardMaterial({ color: '#5a463a', roughness: 1 });
  const leaf = cardMaterial(leafTexture(rand, 62), 0.06, 1, 1);

  const card = new THREE.PlaneGeometry(1, 1);
  card.rotateX(-Math.PI / 2); // lie flat, like the acacia's umbrella

  const CARDS = 22;
  const trunks = new THREE.InstancedMesh(acaciaTrunkGeometry(), bark, spots.length);
  const canopy = new THREE.InstancedMesh(card, leaf, spots.length * CARDS);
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
    trunks.setMatrixAt(i, m);
    for (let c = 0; c < CARDS; c++) {
      const a = rand() * 6.28;
      const r = Math.sqrt(rand()) * w * 0.75;
      const layer = rand();
      m.compose(
        // Sits on the branch tips (about 1.3 × trunk height); cards tilt so the
        // canopy has depth from the side as well as from below.
        v.set(x + Math.cos(a) * r, y + h * 1.22 + layer * 1.3 - (r / w) * 0.6, z + Math.sin(a) * r),
        q.setFromEuler(e.set((rand() - 0.5) * 1.3, rand() * 6.28, (rand() - 0.5) * 1.3)),
        sc.setScalar(w * (0.6 + rand() * 0.45))
      );
      canopy.setMatrixAt(k, m);
      const t = 0.85 + rand() * 0.3;
      canopy.setColorAt(k, color.setRGB(t, t, t * 0.9));
      k++;
    }
    addFixedCollider(physics, RAPIER.ColliderDesc.cylinder(2, big ? 0.5 : 0.3), { x, y: y + 2, z });
    addTreeShape(physics, x, z, y + h * 1.22 - 0.7, y + h * 1.22 + 1.4, w * 0.95);
    addTreeShape(physics, x, z, y, y + h * 1.22 - 0.7, big ? 0.6 : 0.4);
  });
  trunks.castShadow = canopy.castShadow = true;
  trunks.receiveShadow = canopy.receiveShadow = true;
  scene.add(trunks, canopy);
}

// Bushes: a few upright leaf cards crossed at random angles.
function buildBushes(scene, rand) {
  const count = 260;
  const CARDS = 4;
  const card = new THREE.PlaneGeometry(1.6, 1.3);
  card.translate(0, 0.6, 0);
  const mat = cardMaterial(leafTexture(rand, 70), 0.08, 1.2, 0);
  const mesh = new THREE.InstancedMesh(card, mat, count * CARDS);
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
      mesh.setMatrixAt(k, m);
      mesh.setColorAt(k, color.setRGB(tint, tint, tint * 0.85));
      k++;
    }
  }
  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);
}

// Tall dry grass: three crossed textured cards per tuft, swaying in the wind.
function buildGrass(scene, rand) {
  const count = 6500;
  const blade = new THREE.PlaneGeometry(1.1, 0.9, 1, 3);
  blade.translate(0, 0.45, 0);
  const geo = mergeGeometries([0, 1, 2].map((k) => blade.clone().rotateY((k * Math.PI) / 3)));
  const mat = cardMaterial(grassTexture(rand), 0.2, 2.0, 0);
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const sc = new THREE.Vector3();
  const color = new THREE.Color();
  for (let i = 0; i < count; i++) {
    let x, z;
    // Concentrated within 90 m of the village, where it is seen up close;
    // beyond that the haze and the ground colour carry the look.
    do {
      const a = rand() * Math.PI * 2;
      const d = 18 + Math.pow(rand(), 0.8) * 72;
      x = Math.cos(a) * d;
      z = Math.sin(a) * d;
    } while (onRoad(x, z));
    q.setFromEuler(e.set((rand() - 0.5) * 0.2, rand() * 6.28, (rand() - 0.5) * 0.2));
    const k = 0.7 + rand() * 0.8;
    m.compose(new THREE.Vector3(x, groundHeight(x, z), z), q, sc.set(k, k * (0.8 + rand() * 0.5), k));
    mesh.setMatrixAt(i, m);
    const t = 0.8 + rand() * 0.35;
    mesh.setColorAt(i, color.setRGB(t, t * 0.97, t * 0.9));
  }
  mesh.receiveShadow = true;
  scene.add(mesh);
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
      .replace('#include <common>', '#include <common>\nvarying vec3 vRockPos;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 rp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          rp = instanceMatrix * rp;
        #endif
        vRockPos = (modelMatrix * rp).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vRockPos;
        float h3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
        float n3(vec3 p) {
          vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z);
        }
        float fbm(vec3 p) { return n3(p) * 0.55 + n3(p * 2.1) * 0.3 + n3(p * 4.3) * 0.15; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 rp = vRockPos;
        float crack = 1.0 - smoothstep(0.0, 0.012, abs(fbm(rp * 0.45) - 0.5));
        float fine = 1.0 - smoothstep(0.0, 0.01, abs(n3(rp * 3.1) - 0.5));
        float lichen = smoothstep(0.66, 0.7, fbm(rp * 4.5 + 7.0));
        float pale = smoothstep(0.7, 0.74, fbm(rp * 6.0 + 21.0));
        vec3 col = diffuseColor.rgb * (0.88 + 0.24 * n3(rp * 9.0));
        col = mix(col, vec3(0.85, 0.58, 0.22), lichen * 0.55);
        col = mix(col, vec3(0.8, 0.8, 0.66), pale * 0.45);
        col = mix(col, col * 0.45, max(crack * 0.8, fine * 0.35));
        diffuseColor.rgb = col;`);
  };
  return model;
}

export function placeCopies(scene, model, items, makeCollider) {
  const mesh = new THREE.InstancedMesh(model.geo, model.mat, items.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const color = new THREE.Color();
  items.forEach(([x, z, rot, scale, sink = 0, tilt = 0], i) => {
    // `scale` is a number, or [sx, sy, sz] for squashed or stretched copies.
    const sv = Array.isArray(scale) ? new THREE.Vector3(...scale) : new THREE.Vector3(scale, scale, scale);
    const y = groundHeight(x, z) - sink * sv.y;
    q.setFromEuler(e.set(tilt, rot, tilt * 0.5));
    m.compose(new THREE.Vector3(x, y, z), q, sv);
    mesh.setMatrixAt(i, m);
    // Slight tint so repeated copies don't look identical.
    const t = 0.88 + ((i * 37) % 13) / 13 * 0.24;
    mesh.setColorAt(i, color.setRGB(t * 1.08, t * (0.8 + ((i * 11) % 7) / 100), t * 0.66));
    makeCollider?.(x, y, z, rot, Array.isArray(scale) ? sv : scale, q);
  });
  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);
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
  const lightBoulder = { ...boulder, geo: clusterSimplify(boulder.geo, 12) };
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
  const sunDir = new THREE.Vector3(-60, 48, -70);
  const sky = buildSky(scene, sunDir);
  scene.fog = new THREE.Fog('#f3dcb2', 110, 320);

  const hemi = new THREE.HemisphereLight('#fff3e0', '#a8744a', 1.6);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff0d2', 3.4);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(phone ? 1024 : 2048);
  const sc = sun.shadow.camera;
  sc.left = sc.bottom = -45;
  sc.right = sc.top = 45;
  sc.far = 250;
  sun.shadow.bias = -0.0005;
  sun.userData.offset = sunDir.clone().normalize().multiplyScalar(90);
  scene.add(sun, sun.target);

  buildGround(scene, physics);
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
  buildGrass(near, rand);
  const updateDust = buildDust(scene, rand);

  let updateSavanna = () => {};
  // The skyline hills sit on the open country, so they wait for it (main calls landBuilt).
  let landBuilt;
  const landReady = new Promise((r) => { landBuilt = r; });
  const ready = Promise.all([
    addMeshyPieces(near, physics, rand),
    addSavanna(scene, physics, landReady).then((f) => { updateSavanna = f; }),
  ]).catch((err) => console.error(err));
  const hideBeyond = phone ? 110 : 200; // metres outside the savanna's edge

  return {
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
