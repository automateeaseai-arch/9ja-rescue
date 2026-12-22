// Heightfield terrain built from any height function: a grid mesh with
// per-vertex colour and wetness, optional holes (e.g. cave mouths), a
// matching physics trimesh and an exact height lookup.
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { addFixedCollider } from '../world.js';
import { splitMesh } from './chunks.js';
import { groundArray, groundMix, TRIPLANAR } from './photo.js';

// Ground shader: photographed soil, grass, red earth, forest litter and rock,
// blended by what each spot is painted as, sampled at two sizes so the repeat
// can't be seen, projected sideways on steep walls, with small bumps close up
// and shinier wet mud where `aWet` is high.
export function terrainMaterial() {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uGround = { value: groundArray() };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aWet; attribute vec4 aMix;\nvarying float vWet; varying vec4 vMix; varying vec3 vGround; varying vec3 vGN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWet = aWet; vMix = aMix; vGN = normal;\nvGround = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying float vWet; varying vec4 vMix; varying vec3 vGround; varying vec3 vGN;
        ${TRIPLANAR}
        float th(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float tn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(th(i), th(i + vec2(1, 0)), f.x), mix(th(i + vec2(0, 1)), th(i + vec2(1, 1)), f.x), f.y); }
        vec2 gA, gB, dAx, dAy, dBx, dBy; float gK;
        vec3 lay(float l) {
          return mix(textureGrad(uGround, vec3(gA, l), dAx, dAy).rgb, textureGrad(uGround, vec3(gB, l), dBx, dBy).rgb, gK);
        }
        float gLum;`)
      .replace('#include <color_fragment>', `
        vec2 gp = vGround.xz;
        vec3 paint = vColor;
        float big = tn(gp * 0.045) * 0.6 + tn(gp * 0.17 + 5.0) * 0.4;
        gA = gp * 0.31; gB = mat2(0.80, 0.60, -0.60, 0.80) * gp * 0.117 + 0.37;
        dAx = dFdx(gA); dAy = dFdy(gA); dBx = dFdx(gB); dBy = dFdy(gB);
        gK = smoothstep(0.32, 0.68, tn(gp * 0.23 + 11.0)) * 0.7 + 0.15;
        // Ragged borders between kinds of ground, not smooth fades.
        vec4 w = vMix;
        float edge = (tn(gp * 0.9) - 0.5) * 0.7 + (tn(gp * 3.7) - 0.5) * 0.45;
        vec4 k = clamp(w + edge * w * (1.0 - w) * 3.4, 0.0, 1.0);
        float base = max(0.0, 1.0 - dot(k, vec4(1.0)));
        float sum = base + dot(k, vec4(1.0));
        base /= sum; k /= sum;
        vec3 tex = vec3(0.0), mean = vec3(0.0);
        if (base > 0.01) { tex += lay(0.0) * base; mean += vec3(0.434, 0.288, 0.165) * base; }
        if (k.x > 0.01) { tex += lay(1.0) * k.x; mean += vec3(0.27, 0.22, 0.084) * k.x; }
        if (k.y > 0.01) { tex += lay(2.0) * k.y; mean += vec3(0.392, 0.138, 0.069) * k.y; }
        if (k.z > 0.01) { tex += lay(3.0) * k.z; mean += vec3(0.042, 0.031, 0.018) * k.z; }
        if (k.w > 0.01) { tex += lay(4.0) * k.w; mean += vec3(0.392, 0.342, 0.287) * k.w; }
        // Steep walls: seen from the side, red earth or rock.
        float steep = smoothstep(0.86, 0.62, vGN.y);
        if (steep > 0.01) {
          vec3 side = triRock(vGround * 0.22, normalize(vGN), k.w > 0.45 ? 4.0 : 2.0);
          if (k.w > 0.45) side *= vec3(1.16, 0.93, 0.72);   // sandstone, like the cliffs
          side *= 0.74 + 0.4 * tn(vec2(gp.x + gp.y, vGround.y * 5.0) * 0.6);
          tex = mix(tex, side, steep); mean = mix(mean, k.w > 0.45 ? vec3(0.392, 0.342, 0.287) : vec3(0.392, 0.16, 0.09), steep);
        }
        gLum = dot(tex, vec3(0.3, 0.6, 0.1));
        // The area's own painted tone shows through, plus broad light and dark patches.
        tex *= mix(vec3(1.0), clamp(paint / max(mean, 0.02), 0.45, 1.7), 0.34);
        tex *= 0.78 + 0.44 * big;
        tex *= 1.0 - vWet * 0.45 * (0.6 + 0.4 * tn(gp * 0.8));
        diffuseColor.rgb = tex;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(1.0, 0.38, smoothstep(0.35, 1.0, vWet) * (0.6 + 0.4 * tn(gp * 0.6)));`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        float near = 1.0 - smoothstep(9.0, 26.0, length(vViewPosition));
        if (near > 0.01) normal = bumpFrom(normal, sqrt(gLum), -vViewPosition, 0.032 * near);`);
  };
  return mat;
}

// The aMix attribute (which ground pictures show) from painted colours.
export function mixAttribute(col) {
  const n = col.length / 3, out = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) out.set(groundMix(col[i * 3], col[i * 3 + 1], col[i * 3 + 2]), i * 4);
  return new THREE.BufferAttribute(out, 4);
}

// Square grid of `size` centred on the origin, or any rectangle via
// `bounds` {minX, maxX, minZ, maxZ}. `step` is the vertex spacing.
// `colorAt(x, z, h, slope)` returns [r, g, b, wet]. `holeAt(x, z, hMax)`
// removes a triangle (given its centre and highest corner).
export function buildTerrain(scene, physics, { size, step, bounds, heightAt, colorAt, holeAt, lift = 0 }) {
  const b = bounds ?? { minX: -size / 2, maxX: size / 2, minZ: -size / 2, maxZ: size / 2 };
  const nx = Math.round((b.maxX - b.minX) / step) + 1, nz = Math.round((b.maxZ - b.minZ) / step) + 1;
  const heights = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) heights[j * nx + i] = heightAt(b.minX + i * step, b.minZ + j * step) + lift;
  }
  const H = (i, j) => heights[THREE.MathUtils.clamp(j, 0, nz - 1) * nx + THREE.MathUtils.clamp(i, 0, nx - 1)];

  const pos = new Float32Array(nx * nz * 3);
  const col = new Float32Array(nx * nz * 3);
  const wet = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      const x = b.minX + i * step, z = b.minZ + j * step, h = heights[k];
      pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z;
      const sx = (H(i + 1, j) - H(i - 1, j)) / (2 * step);
      const sz = (H(i, j + 1) - H(i, j - 1)) / (2 * step);
      const [r, g, bl, w] = colorAt(x, z, h, Math.hypot(sx, sz));
      col[k * 3] = r; col[k * 3 + 1] = g; col[k * 3 + 2] = bl;
      wet[k] = w;
    }
  }
  // Same triangulation as THREE.PlaneGeometry, so groundAt below is exact.
  const idx = [];
  for (let j = 0; j < nz - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, bb = (j + 1) * nx + i, c = (j + 1) * nx + i + 1, d = j * nx + i + 1;
      const x = b.minX + (i + 0.5) * step, z = b.minZ + (j + 0.5) * step;
      // Hole test per triangle, given its highest corner.
      const hi1 = Math.max(heights[a], heights[bb], heights[d]), hi2 = Math.max(heights[bb], heights[c], heights[d]);
      if (holeAt?.(x - step * 0.17, z - step * 0.17, hi1) !== true) idx.push(a, bb, d);
      if (holeAt?.(x + step * 0.17, z + step * 0.17, hi2) !== true) idx.push(bb, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aWet', new THREE.BufferAttribute(wet, 1));
  geo.setAttribute('aMix', mixAttribute(col));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, terrainMaterial());
  mesh.receiveShadow = true;
  scene.add(splitMesh(mesh));
  addFixedCollider(physics, RAPIER.ColliderDesc.trimesh(pos, new Uint32Array(idx)), { x: 0, y: 0, z: 0 });

  function groundAt(x, z) {
    const fx = (x - b.minX) / step, fz = (z - b.minZ) / step;
    const i = THREE.MathUtils.clamp(Math.floor(fx), 0, nx - 2), j = THREE.MathUtils.clamp(Math.floor(fz), 0, nz - 2);
    const u = fx - i, v = fz - j;
    const ha = H(i, j), hb = H(i, j + 1), hc = H(i + 1, j + 1), hd = H(i + 1, j);
    return u + v <= 1 ? ha + (hd - ha) * u + (hb - ha) * v : hc + (hb - hc) * (1 - u) + (hd - hc) * (1 - v);
  }
  const mixA = geo.attributes.aMix.array;
  const mixAt = (x, z) => {
    const i = Math.round(THREE.MathUtils.clamp((x - b.minX) / step, 0, nx - 1)), j = Math.round(THREE.MathUtils.clamp((z - b.minZ) / step, 0, nz - 1));
    const k = (j * nx + i) * 4;
    return [mixA[k], mixA[k + 1], mixA[k + 2], mixA[k + 3]];
  };
  return { mesh, groundAt, mixAt, heights, step, bounds: b };
}
