// Waterfalls: a rock face carved in code (displaced: bulges, ledges and
// cracks), water that leaves the lip, speeds up and breaks apart as it falls,
// boiling foam where it lands, flying drops and drifting mist. All movement
// runs on the graphics chip, so it costs the game's own logic nothing.
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { addFixedCollider } from '../world.js';
import { rockSurface } from './materials.js';
import { waterNoise, waterTime, FLOW_GLSL } from './water.js';

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const hash = (x, y) => { const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return v - Math.floor(v); };
const noise = (x, y) => {
  const i = Math.floor(x), j = Math.floor(y); let f = x - i, g = y - j; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g);
  return lerp(lerp(hash(i, j), hash(i + 1, j), f), lerp(hash(i, j + 1), hash(i + 1, j + 1), f), g);
};
const fbm = (x, y) => noise(x, y) * 0.55 + noise(x * 2.1 + 3, y * 2.1) * 0.3 + noise(x * 4.3, y * 4.3 + 7) * 0.15;
const n1 = new THREE.Vector3(), n2 = new THREE.Vector3();
const ridge = (n, k) => Math.pow(1 - Math.abs(2 * n - 1), k);

// How far the rock sticks out at `u` metres along the face and height `y`,
// and how deep in a crack that spot is (0..1, for shading).
function carve(u, y) {
  // Uneven layers, each jutting out by its own amount in blocks.
  const yy = y + fbm(u * 0.16, 3) * 2.2, L = yy / 1.25, li = Math.floor(L), lf = L - li;
  const bx = u / (2.2 + hash(li, 5) * 2.4) + hash(li, 9) * 7, bi = Math.floor(bx), bf = bx - bi;
  const block = hash(bi, li) * 1.15 + (1 - lf) * 0.3;
  const seam = Math.max(Math.pow(1 - Math.min(lf, 1 - lf) * 2, 5), Math.pow(1 - Math.min(bf, 1 - bf) * 2, 7) * 0.9);
  const crack = ridge(fbm(u * 0.42 + 9, y * 0.09), 16);
  const depth = clamp(Math.max(seam * 0.8, crack), 0, 1);
  return { out: fbm(u * 0.17, y * 0.2 + 5) * 1.9 + block + fbm(u * 1.6, y * 1.6) * 0.4 - depth * 0.6, depth };
}

// A cliff across the river, facing +z. In metres:
//  cx centre · half half-width · front(u) z of the face · top(u), base(u)
//  heights · back z where its top runs into the hill · backY(u) ·
//  channel { u, w, y } the notch the river pours through.
export function buildCliff(scene, physics, { cx, half, front, top, base, back, backY, channel, step = 0.4, tone = [0.82, 0.76, 0.68], moss = 0.8 }) {
  const cols = Math.round((half * 2) / step) + 1;
  let hMax = 0;
  for (let i = 0; i < cols; i++) hMax = Math.max(hMax, top(-half + i * step) - base(-half + i * step));
  const rows = Math.ceil(hMax / step) + 1, over = 5;
  const total = rows + over, pos = [], col = [], idx = [];
  const rock = new THREE.Color();
  for (let i = 0; i < cols; i++) {
    const u = -half + i * step, du = Math.abs(u - channel.u);
    const inCh = 1 - smoothstep(du, channel.w * 0.92, channel.w * 1.25 + 0.6);
    const ends = 1 - smoothstep(Math.abs(u), half - 3, half);   // sinks into the hill at both ends
    const yB = base(u), yT = lerp(top(u) + (fbm(u * 0.5, 2) - 0.3) * 1.3 * ends, channel.y, inCh);
    let lastZ = 0;
    for (let r = 0; r < total; r++) {
      if (r < rows) {
        const v = r / (rows - 1), y = lerp(yB, yT, v);
        const c = carve(u, y);
        // Rounded brow, broad foot; behind the water the face is set back.
        let out = c.out * lerp(1, 0.45, inCh) + (1 - v) * 1.1 - smoothstep(v, 0.86, 1) * 0.5;
        out = lerp(out, 0.35 + c.out * 0.35, inCh * smoothstep(v, 0.75, 0.97));
        lastZ = front(u) + out * lerp(0.25, 1, ends) - (1 - ends) * 1.5;
        pos.push(cx + u, y, lastZ);
        const wet = 1 - smoothstep(du, channel.w * 0.9, channel.w + 2.2);
        const s = (1 - c.depth * 0.78) * lerp(1, 0.55, wet) * (0.86 + 0.28 * noise(u * 0.3, Math.floor((y + fbm(u * 0.16, 3) * 2.2) / 1.25))) * lerp(0.72, 1, smoothstep(v, 0, 0.22));
        rock.setRGB(s, s * lerp(1, 1.02, wet), s * lerp(1, 1.04, wet));
      } else {
        const k = (r - rows + 1) / over;
        const z = lerp(lastZ, back, k * k);
        const y = lerp(yT, backY(u), smoothstep(k, 0.35, 1)) + (inCh > 0.5 ? 0 : (fbm(u * 0.6, z * 0.6) - 0.4) * 0.7 * (1 - k));
        pos.push(cx + u, y - (r === total - 1 ? 0.7 : 0), z);
        const s = lerp(0.95, 0.5, inCh);
        rock.setRGB(s, s, s);
      }
      col.push(rock.r, rock.g, rock.b);
      if (i > 0 && r > 0) { const a = (i - 1) * total + r - 1, b = i * total + r - 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  // Hard edges between the blocks: each face keeps mostly its own direction.
  const flat = geo.toNonIndexed(), soft = flat.attributes.normal.clone();
  flat.computeVertexNormals();
  for (let i = 0; i < soft.count; i++) {
    n1.fromBufferAttribute(flat.attributes.normal, i).lerp(n2.fromBufferAttribute(soft, i), 0.45).normalize();
    flat.attributes.normal.setXYZ(i, n1.x, n1.y, n1.z);
  }
  const mesh = new THREE.Mesh(flat, rockSurface(new THREE.MeshStandardMaterial({ color: '#b9ab98', vertexColors: true, roughness: 0.93 }), { tone, moss, lichen: 0.35, cracks: 0.7 }));
  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);
  addFixedCollider(physics, RAPIER.ColliderDesc.trimesh(new Float32Array(pos), new Uint32Array(idx)), { x: 0, y: 0, z: 0 });
  return mesh;
}

const G = 9.81;
// The falling water. lip: Vector3 at the middle of the edge; pool: height of
// the water below; chutes: [{ u, w, v0, cover, lag }] separate streams (metres
// from the middle, width, speed over the lip, how solid, how far in front).
export function buildFalls(scene, { lip, pool, chutes, runIn = 2.2, phone = false }) {
  const drop = lip.y - pool, T = Math.sqrt((2 * drop) / G);
  const pos = [], uv = [], edge = [], idx = [];
  const rows = phone ? 16 : 22;
  for (const c of chutes) {
    const cols = Math.max(4, Math.round(c.w / (phone ? 0.4 : 0.28))), at = pos.length / 3, v0 = c.v0 ?? 1.7;
    const t0 = -runIn / v0;
    for (let r = 0; r <= rows; r++) {
      // Time since the water left the lip: negative = still running up to it.
      const k = r / rows, t = k < 0.16 ? lerp(t0, 0, k / 0.16) : lerp(0, T * 1.03, (k - 0.16) / 0.84);
      for (let i = 0; i <= cols; i++) {
        const s = i / cols - 0.5, tt = Math.max(0, t);
        // Streams narrow a little, then fray outwards; ropes of water bulge.
        const wide = 1 - 0.16 * smoothstep(tt / T, 0, 0.35) + 0.42 * smoothstep(tt / T, 0.4, 1);
        const rope = (fbm((c.u + s * c.w) * 1.5, c.u * 7) - 0.45) * 1.1 * smoothstep(tt / T, 0, 0.5);
        pos.push(lip.x + c.u + s * c.w * wide, lip.y - 0.5 * G * tt * tt + (t < 0 ? 0.03 : 0), lip.z + v0 * t + rope + (c.lag ?? 0) * Math.min(1, tt * 3));
        uv.push(c.u + s * c.w + c.u * 3.1, t);
        edge.push(Math.abs(s) * 2, c.cover ?? 0.6);
        if (r > 0 && i > 0) { const a = at + (r - 1) * (cols + 1) + i - 1, b = a + cols + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('aEdge', new THREE.Float32BufferAttribute(edge, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const uT = { value: T };
  const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 0.45, envMapIntensity: 1.2 });
  mat.customProgramCacheKey = () => 'falls';
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uTime: waterTime, uNoise: { value: waterNoise() }, uFall: uT });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aEdge; uniform float uTime; varying vec2 vF; varying vec2 vE;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vF = uv; vE = aEdge;
        float loose = max(uv.y, 0.0);
        transformed.z += (sin(uv.x * 2.3 + (uv.y - uTime) * 7.0) + sin(uv.x * 5.1 - (uv.y - uTime) * 11.0) * 0.5) * 0.09 * loose;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uTime, uFall; uniform sampler2D uNoise; varying vec2 vF; varying vec2 vE;
        // Travelling with the falling water: streaks stretch as it speeds up.
        float curtain(vec2 o) {
          vec2 q = vec2(vF.x, vF.y - uTime) + o;
          return texture2D(uNoise, vec2(q.x * 0.21, q.y * 0.34)).b * 0.5 + texture2D(uNoise, vec2(q.x * 0.47 + 0.3, q.y * 0.55 + 0.1)).b * 0.32 + texture2D(uNoise, vec2(q.x * 1.05, q.y * 0.9 + 0.7)).a * 0.26;
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float f = clamp(vF.y / uFall, 0.0, 1.0);
        float d = curtain(vec2(0.0)), lit = d - curtain(vec2(0.09, -0.05));
        float solid = vE.y + 0.32 * (1.0 - smoothstep(0.0, 0.3, f)) - 0.2 * f;
        solid -= smoothstep(0.45, 1.0, vE.x) * 0.55;            // ragged sides
        float a = smoothstep(0.62, 0.9, d + solid * 0.62);
        float white = smoothstep(0.32, 0.72, d + f * 0.3);
        vec3 col = mix(vec3(0.33, 0.47, 0.47), vec3(0.93, 0.96, 0.96), white * (0.45 + 0.55 * smoothstep(-0.02, 0.25, f)));
        col *= clamp(0.93 + lit * 2.6, 0.6, 1.25);
        diffuseColor.rgb = col;
        float up = smoothstep(-1.2, -0.5, vF.y);                 // fades in from the river above
        diffuseColor.a = a * up * mix(0.72, 0.96, white) * (1.0 - smoothstep(0.93, 1.0, f) * 0.35);`);
  };
  const sheet = new THREE.Mesh(geo, mat);
  sheet.renderOrder = 3;
  scene.add(sheet);

  // Boiling foam where it lands, pushed outwards on the pool.
  const w = Math.max(...chutes.map((c) => Math.abs(c.u) + c.w / 2)), reach = clamp(drop * 0.75, 2.5, 5.5);
  const zHit = lip.z + 1.7 * T;
  const foam = new THREE.Mesh(new THREE.PlaneGeometry(w * 2 + 5, reach * 2 + 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false,
    uniforms: { uTime: waterTime, uNoise: { value: waterNoise() }, uHalf: { value: new THREE.Vector2(w, reach) } },
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vP; uniform vec2 uHalf; ${FLOW_GLSL}
      void main(){
        vec2 q = vec2(max(abs(vP.x) - uHalf.x * 0.8, 0.0) * sign(vP.x), vP.y);   // distance from the line of impact
        float r = length(q);
        vec4 n = flowTex(vP, q / (r + 0.35) * 1.7, 0.31), m = flowTex(vP + 5.0, q / (r + 0.35) * 2.2, 0.83);
        float d = n.a * 0.6 + m.a * 0.45 + n.b * 0.25;
        float k = 1.0 - smoothstep(0.2, uHalf.y, r);
        float a = smoothstep(1.02 - k * 1.05, 1.3 - k * 0.95, d + k * 0.12) * smoothstep(0.0, 0.25, k);
        gl_FragColor = vec4(mix(vec3(0.62, 0.72, 0.72), vec3(1.0), smoothstep(0.4, 0.95, d)) * 0.95, a * 0.92);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  foam.position.set(lip.x, pool + 0.05, zHit);
  foam.renderOrder = 2;
  scene.add(foam);

  // Drops thrown up by the impact, and mist drifting away. Every particle's
  // path is worked out in the shader from its own number and the time.
  const nDrop = phone ? 90 : 200, nMist = phone ? 26 : 44, n = nDrop + nMist;
  const seed = new Float32Array(n * 4), start = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const c = chutes[i % chutes.length];
    start.set([lip.x + c.u + (hash(i, 1) - 0.5) * c.w * 1.3, pool, lip.z + (c.v0 ?? 1.7) * T + (c.lag ?? 0) + (hash(i, 2) - 0.5) * 0.7], i * 3);
    seed.set([hash(i, 3), hash(i, 4), hash(i, 5), i < nDrop ? 0 : 1], i * 4);
  }
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(start, 3));
  pg.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
  pg.boundingSphere = new THREE.Sphere(new THREE.Vector3(lip.x, pool + 2, zHit), w + drop + 4);
  const uPx = { value: 500 };
  const spray = new THREE.Points(pg, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false, uniforms: { uTime: waterTime, uPx, uDrop: { value: drop } },
    vertexShader: `attribute vec4 aSeed; uniform float uTime, uPx, uDrop; varying float vA; varying float vM;
      void main(){
        float mist = aSeed.w, power = clamp(uDrop / 6.0, 0.7, 1.5);
        float life = mix(0.55 + aSeed.x * 0.45, 4.0 + aSeed.x * 3.0, mist);
        float t = fract(uTime / life + aSeed.y) * life, k = t / life;
        float ang = (aSeed.z - 0.5) * 3.0 + 1.5708;
        vec3 p = position;
        vec3 v = vec3(cos(ang) * (0.8 + aSeed.x * 1.8), (1.6 + aSeed.y * 2.8), sin(ang) * (0.7 + aSeed.x * 1.6)) * power;
        vec3 drops = p + v * t - vec3(0.0, 4.905 * t * t, 0.0);
        vec3 fog = p + vec3(cos(ang) * 1.3 * k + sin(uTime * 0.3 + aSeed.x * 6.0) * 0.4, 0.3 + (0.6 + aSeed.x) * uDrop * 0.36 * k, 0.5 + sin(ang) * 3.4 * k);
        vec4 mv = modelViewMatrix * vec4(mix(drops, fog, mist), 1.0);
        gl_Position = projectionMatrix * mv;
        float size = mix(0.05 + aSeed.x * 0.07, 1.5 + 2.6 * k + aSeed.x, mist);
        gl_PointSize = min(size * uPx / -mv.z, 420.0);
        vA = mix((1.0 - k) * 0.85, sin(k * 3.1416) * 0.26, mist) * smoothstep(1.0, 4.0, -mv.z);
        vM = mist;
      }`,
    fragmentShader: `varying float vA; varying float vM;
      void main(){
        float r = length(gl_PointCoord - 0.5) * 2.0;
        float a = mix(1.0 - smoothstep(0.5, 1.0, r), pow(max(0.0, 1.0 - r * r), 2.0), vM);
        gl_FragColor = vec4(vec3(0.95, 0.98, 1.0), a * vA);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  spray.renderOrder = 4;
  spray.onBeforeRender = (r, _s, cam) => { uPx.value = r.domElement.height * 0.5 * cam.projectionMatrix.elements[5]; };
  scene.add(spray);
  return { sheet, foam, spray };
}
