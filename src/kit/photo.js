// Photographic surfaces and plants (Meshy pictures, public/tex, prepared by
// tools/tex-prep.py), shared by every area: one download each, reused.
import * as THREE from 'three';

const cache = new Map();
const loader = new THREE.TextureLoader();
let aniso = 4;
export const pending = [];   // downloads the mission start waits for (never fails)

export function photo(name, { repeat = false } = {}) {
  if (cache.has(name)) return cache.get(name);
  let done;
  pending.push(new Promise((r) => { done = r; }));
  const url = `tex/${name}.webp`;
  const get = (tries) => loader.load(url, (t) => { tex.image = t.image; tex.needsUpdate = true; done(); }, undefined,
    () => { if (tries > 0) setTimeout(() => get(tries - 1), 2500); else done(); });
  // A plain grey-green dot until the picture arrives, so nothing flashes white.
  const tex = new THREE.Texture();
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = aniso;
  if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  cache.set(name, tex);
  get(2);
  return tex;
}

// The five ground pictures in one array texture (a single texture slot):
// 0 soil, 1 grass, 2 laterite, 3 forest litter, 4 rock.
export const LAYERS = ['g_soil', 'g_grass', 'g_laterite', 'g_litter', 'g_rock'];
let ground = null;
export function groundArray(size = 1024) {
  if (ground) return ground;
  const n = LAYERS.length;
  const data = new Uint8Array(size * size * 4 * n);
  // Average colours, used only for a picture that can't be downloaded.
  const avg = [[176, 146, 113], [142, 129, 82], [168, 104, 74], [58, 49, 37], [168, 158, 146]];
  ground = new THREE.DataArrayTexture(data, size, size, n);
  ground.format = THREE.RGBAFormat;
  ground.colorSpace = THREE.SRGBColorSpace;
  ground.wrapS = ground.wrapT = THREE.RepeatWrapping;
  ground.minFilter = THREE.LinearMipmapLinearFilter;
  ground.magFilter = THREE.LinearFilter;
  ground.generateMipmaps = true;
  ground.anisotropy = aniso;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d', { willReadFrequently: true });
  let left = n;
  LAYERS.forEach((name, l) => {
    let done;
    pending.push(new Promise((r) => { done = r; }));
    const get = (tries) => {
      const im = new Image();
      im.onload = () => {
        g.drawImage(im, 0, 0, size, size);
        data.set(g.getImageData(0, 0, size, size).data, l * size * size * 4);
        if (--left === 0) ground.needsUpdate = true;
        done();
      };
      im.onerror = () => { if (tries > 0) setTimeout(() => get(tries - 1), 2500); else { const [r, g2, b] = avg[l]; new Uint32Array(data.buffer, l * size * size * 4, size * size).fill((255 << 24 | b << 16 | g2 << 8 | r) >>> 0); if (--left === 0) ground.needsUpdate = true; done(); } };
      im.src = `tex/${name}.webp`;
    };
    get(2);
  });
  return ground;
}

// Which ground pictures a spot shows, read from the colour its area painted
// it (red earth → laterite, green → grass, grey → rock, dark → litter; the
// rest is dry soil). Returns weights for layers 1-4.
export function groundMix(r, g, b) {
  const s = (v) => Math.pow(Math.max(0, v), 1 / 2.2);   // painted colours are linear
  const R = s(r), G = s(g), B = s(b), L = (R + G + B) / 3 || 1e-3;
  const step = (v, a, c) => { const t = Math.min(1, Math.max(0, (v - a) / (c - a))); return t * t * (3 - 2 * t); };
  const sat = (Math.max(R, G, B) - Math.min(R, G, B)) / Math.max(R, G, B, 1e-3);
  const red = step((R - G) / L, 0.27, 0.46);
  const green = step((G - R) / L, -0.26, 0.02) * step(sat, 0.18, 0.32);
  const grey = step(0.24 - sat, 0, 0.1) * (1 - red);
  const dark = step(0.42 - L, 0, 0.1) * (1 - red) * (1 - grey);
  let w = [green * (1 - dark), red, dark, grey];
  const sum = w[0] + w[1] + w[2] + w[3];
  if (sum > 1) w = w.map((v) => v / sum);
  return w;
}

// GLSL: rock picture projected from three sides, for rocks of any shape.
export const TRIPLANAR = `
  uniform highp sampler2DArray uGround;
  vec3 triRock(vec3 p, vec3 n, float layer) {
    vec3 w = pow(abs(n), vec3(5.0)); w /= w.x + w.y + w.z;
    vec3 c = vec3(0.0);
    if (w.x > 0.02) c += texture(uGround, vec3(p.zy, layer), 0.6).rgb * w.x;
    if (w.y > 0.02) c += texture(uGround, vec3(p.xz, layer), 0.6).rgb * w.y;
    if (w.z > 0.02) c += texture(uGround, vec3(p.xy, layer), 0.6).rgb * w.z;
    return c;
  }
  // Bumps from the picture's own light and dark, so stone looks rough.
  vec3 bumpFrom(vec3 n, float h, vec3 vp, float k) {
    vec3 sx = dFdx(vp), sy = dFdy(vp);
    vec3 r1 = cross(sy, n), r2 = cross(n, sx);
    float det = dot(sx, r1);
    vec3 grad = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
    // Limited, so close-up stone looks rough, not grainy.
    vec3 g = k * grad / max(abs(det), 1e-7);
    return normalize(n - g / (1.0 + length(g) * 2.2));
  }`;

export function setAnisotropy(n) { aniso = n; for (const t of cache.values()) t.anisotropy = n; if (ground) ground.anisotropy = n; }

// Leaves, grass and other plants on flat cards: lit like a soft rounded mass
// (not like a sheet of cardboard), darker towards the roots, glowing when the
// sun is behind them, with clean edges near and far. Call after addWind.
export function plantLook(material, { ao = 0.5, canopy = false } = {}) {
  const wind = material.onBeforeCompile, windKey = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader, r) => {
    wind?.call(material, shader, r);
    shader.uniforms.uSunW = { value: PLANT_SUN };
    shader.vertexShader = shader.vertexShader.replace('#include <defaultnormal_vertex>', `#include <defaultnormal_vertex>
      ${canopy ? 'transformedNormal = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz * 0.9 + transformedNormal * 0.5 );'
        : 'transformedNormal = normalize( ( viewMatrix * vec4( position.x * 0.5, 1.0, position.z * 0.5, 0.0 ) ).xyz );'}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uSunW;')
      .replace('#include <alphatest_fragment>', `
        #ifdef USE_MAP
          vec2 texel = vMapUv * vec2( textureSize( map, 0 ) );
          vec2 tx = dFdx( texel ), ty = dFdy( texel );
          // Thin leaves fade out in the smaller mip levels: win them back.
          float far = max( 0.0, 0.5 * log2( max( dot( tx, tx ), dot( ty, ty ) ) ) );
          diffuseColor.a *= 1.0 + far * 0.28;
          ${ao ? `diffuseColor.rgb *= mix( ${(1 - ao).toFixed(2)}, 1.08, smoothstep( 0.0, 0.75, vMapUv.y ) );` : ''}
        #endif
        #include <alphatest_fragment>
        #ifdef USE_MAP
          // Far crowns stay solid instead of letting the bright sky through.
          diffuseColor.a = mix( diffuseColor.a, 1.0, clamp( far * 0.6, 0.0, 1.0 ) );
        #endif`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize( vNormal );')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float through = pow( max( dot( normalize( - vViewPosition ), ( viewMatrix * vec4( uSunW, 0.0 ) ).xyz ), 0.0 ), 4.0 );
        totalEmissiveRadiance += diffuseColor.rgb * vec3( 1.0, 0.95, 0.55 ) * through * 0.32;`);
  };
  material.alphaToCoverage = true;
  material.customProgramCacheKey = () => `plant${ao}${canopy}${windKey()}`;
  return material;
}
const PLANT_SUN = new THREE.Vector3(-60, 48, -70).normalize();
