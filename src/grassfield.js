// Grass that is always thick around the player and costs the same anywhere:
// a fixed set of tufts is kept in 6 m squares near the camera and moved as the
// player travels. What grows where follows the ground (none on roads, rock,
// water, floors or under buildings; dry gold in the savanna, green in the
// valley). Tufts sway, shrink away at the edge of the field (no popping) and
// bend aside as the player walks through.
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { addWind } from './world.js';
import { photo, plantLook } from './kit/photo.js';

const CELL = 6;
const hash = (a, b, c) => { const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return s - Math.floor(s); };

// opts: scene, physics, phone, groundAt(x,z), mixAt(x,z) → [grass, earth, litter, rock], waterAt, greenAt(x,z) 0..1
export function createGrassField({ scene, physics, phone, groundAt, mixAt, waterAt, greenAt }) {
  const R = phone ? 30 : 46, PER = phone ? 64 : 84;
  const n = Math.ceil(R / CELL), slots = [];
  const cells = new Map();
  const uPlayer = { value: new THREE.Vector3(0, -99, 0) }, uR = { value: R };
  const SLOTS = (2 * n + 1) ** 2;
  const card = new THREE.PlaneGeometry(1.15, 0.85, 1, 2);
  card.translate(0, 0.42, 0);
  const geo = mergeGeometries([0, 1].map((k) => card.clone().rotateY(k * Math.PI / 2 + 0.3)));
  const make = () => {
    const mat = plantLook(addWind(new THREE.MeshStandardMaterial({ map: photo('f_grassdry'), alphaTest: 0.42, side: THREE.DoubleSide, roughness: 1, envMapIntensity: 0.7 }), 0.17, 2.0), { ao: 0.6 });
    const prev = mat.onBeforeCompile;
    mat.onBeforeCompile = (sh, r) => {
      prev.call(mat, sh, r);
      sh.uniforms.uPlayer = uPlayer; sh.uniforms.uFieldR = uR; sh.uniforms.uGreen = { value: photo('f_grassgreen') };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uPlayer; uniform float uFieldR; attribute float aGreen; varying float vGreen;')
        .replace('#include <project_vertex>', `
          vGreen = aGreen;
          vec4 gw = instanceMatrix * vec4( transformed, 1.0 );
          vec3 root = instanceMatrix[3].xyz;
          float fade = 1.0 - smoothstep( uFieldR * 0.62, uFieldR * 0.98, distance( root.xz, cameraPosition.xz ) );
          gw.xyz = root + ( gw.xyz - root ) * fade;
          vec2 away = gw.xz - uPlayer.xz;
          float push = ( 1.0 - smoothstep( 0.15, 0.95, length( away ) ) ) * step( abs( root.y - uPlayer.y ), 1.2 ) * max( position.y, 0.0 );
          gw.xz += normalize( away + 0.001 ) * push * 0.75;
          gw.y -= push * 0.45;
          vec4 mvPosition = modelViewMatrix * gw;
          gl_Position = projectionMatrix * mvPosition;`);
      // Dry or green tuft: each picks its own picture, all in one drawing.
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D uGreen; varying float vGreen;')
        .replace('#include <map_fragment>', `
          vec2 gdx = dFdx( vMapUv ), gdy = dFdy( vMapUv );
          vec4 sampledDiffuseColor = vGreen > 0.5 ? textureGrad( uGreen, vMapUv, gdx, gdy ) : textureGrad( map, vMapUv, gdx, gdy );
          diffuseColor *= sampledDiffuseColor;`);
    };
    mat.customProgramCacheKey = () => 'field';
    const mesh = new THREE.InstancedMesh(geo, mat, SLOTS * PER);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceMatrix.array.fill(0);
    mesh.setColorAt(0, new THREE.Color(1, 1, 1));
    mesh.instanceColor.array.fill(1);
    const kind = new THREE.InstancedBufferAttribute(new Float32Array(SLOTS * PER), 1);
    geo.setAttribute('aGreen', kind);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  };
  const mesh = make(), kind = geo.attributes.aGreen;
  for (let i = SLOTS - 1; i >= 0; i--) slots.push(i);

  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3();
  const ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  function fill(cx, cz, slot) {
    for (let i = 0; i < PER; i++) {
      const at = slot * PER + i;
      const x = (cx + hash(cx, cz, i)) * CELL, z = (cz + hash(cz, cx, i + 50)) * CELL;
      const a = hash(cx, i, cz), b = hash(i, cz, cx);
      const mix = mixAt(x, z);
      // Clumps and clearings.
      const clump = 0.5 + 0.5 * Math.sin(x * 0.21 + Math.sin(z * 0.13) * 2) * Math.sin(z * 0.19 + 1.7);
      const g = greenAt(x, z);
      let want = (0.42 + mix[0] * 0.6) * (1 - mix[1] * 1.25) * (1 - mix[2] * 0.8) * (1 - mix[3] * 1.3) * (0.45 + clump * 0.75);
      let on = b < want;
      let y = 0;
      if (on) {
        y = groundAt(x, z);
        const w = waterAt(x, z);
        if (w && w.level > y - 0.1) on = false;
        else {
          // Not on or under anything solid (rocks, houses, decks).
          ray.origin = { x, y: y + 7, z };
          const h = physics.castRay(ray, 6.6, true, RAPIER.QueryFilterFlags.EXCLUDE_KINEMATIC);
          if (h) on = false;
        }
      }
      const isGreen = hash(x, z, 3) < g;
      if (!on) { mesh.instanceMatrix.array.fill(0, at * 16, at * 16 + 16); continue; }
      const s = (0.38 + a * a * 0.85) * (0.7 + clump * 0.45);
      m.compose(p.set(x, y - 0.04, z), q.setFromEuler(e.set((a - 0.5) * 0.25, a * 6.28, (b - 0.5) * 0.25)), sc.set(s, s * (0.75 + hash(i, a, 9) * 0.6), s));
      m.toArray(mesh.instanceMatrix.array, at * 16);
      const t = 0.8 + hash(a, b, 1) * 0.4, warm = hash(b, a, 2) * 0.16;
      mesh.instanceColor.array.set(isGreen ? [t * 1.12, t * 0.92, t * 0.74] : [t * (1.22 + warm), t * 1.12, t * (0.82 - warm)], at * 3);
      kind.array[at] = isGreen ? 1 : 0;
    }
    for (const [attr, n] of [[mesh.instanceMatrix, 16], [mesh.instanceColor, 3], [kind, 1]]) {
      attr.addUpdateRange(slot * PER * n, PER * n);
      attr.needsUpdate = true;
    }
  }
  let lastKey = '', todo = [];
  return {
    clear() { for (const s of cells.values()) slots.push(s); cells.clear(); lastKey = ''; todo = []; },
    mesh,
    set visible(v) { mesh.visible = v; },
    update(cam, player) {
      uPlayer.value.copy(player);
      const cx = Math.floor(cam.x / CELL), cz = Math.floor(cam.z / CELL);
      const key = cx + ',' + cz;
      if (key !== lastKey) {
        lastKey = key;
        todo = [];
        for (const [k, s] of cells) {
          const [x, z] = k.split(',').map(Number);
          if (Math.abs(x - cx) > n || Math.abs(z - cz) > n) { cells.delete(k); slots.push(s); }
        }
        for (let dx = -n; dx <= n; dx++) for (let dz = -n; dz <= n; dz++) {
          if (Math.hypot(dx, dz) > n + 0.5 || cells.has((cx + dx) + ',' + (cz + dz))) continue;
          todo.push([cx + dx, cz + dz, dx * dx + dz * dz]);
        }
        todo.sort((a, b) => a[2] - b[2]);
      }
      // A few squares a frame, nearest first (all at once after a jump across the map).
      let budget = todo.length > SLOTS * 0.45 ? 60 : 2;
      while (todo.length && budget-- > 0 && slots.length) {
        const [x, z] = todo.shift(), s = slots.pop();
        cells.set(x + ',' + z, s);
        fill(x, z, s);
      }
    },
  };
}
