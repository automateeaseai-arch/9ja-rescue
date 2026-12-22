// The picture's overall look, shared by everything on screen and costing no
// extra drawing pass: film-like colour (natural reds and greens instead of
// neon), haze that glows towards the sun, a real sky and light from the sky.
import * as THREE from 'three';

export const SUN_DIR = new THREE.Vector3(-60, 48, -70).normalize();
const sunU = { value: SUN_DIR.clone() }, glowU = { value: new THREE.Color('#ffd9a0') };

let installed = false;
export function installLook(renderer) {
  renderer.toneMapping = THREE.CustomToneMapping;
  renderer.toneMappingExposure = 1.0;
  if (installed) return;
  installed = true;
  const C = THREE.ShaderChunk;
  C.tonemapping_pars_fragment = C.tonemapping_pars_fragment.replace(
    'vec3 CustomToneMapping( vec3 color ) { return color; }',
    `vec3 CustomToneMapping( vec3 color ) {
      vec3 c = AgXToneMapping( color * 1.32 );
      // A little contrast and colour back after the film curve.
      c = pow( c, vec3( 1.22 ) ) * 1.12;
      float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
      return clamp( mix( vec3( l ), c, 1.28 ), 0.0, 1.0 );
    }`);
  // Haze: thicker near the ground, warm towards the sun, blue away from it.
  C.fog_pars_vertex = `#ifdef USE_FOG
    varying float vFogDepth; varying vec3 vFogRay;
  #endif`;
  C.fog_vertex = `#ifdef USE_FOG
    vFogDepth = - mvPosition.z;
    vFogRay = mvPosition.xyz * mat3( viewMatrix );
  #endif`;
  const v = (c) => `vec3(${c.x.toFixed(4)}, ${c.y.toFixed(4)}, ${c.z.toFixed(4)})`;
  C.fog_pars_fragment = `#ifdef USE_FOG
    uniform vec3 fogColor; varying float vFogDepth; varying vec3 vFogRay;
    uniform float fogNear; uniform float fogFar;
    #ifdef FOG_EXP2
      uniform float fogDensity;
    #endif
  #endif`;
  C.fog_fragment = `#ifdef USE_FOG
    float fogD = length( vFogRay );
    vec3 fogDir = vFogRay / max( fogD, 0.001 );
    float fogT = clamp( fogD / fogFar, 0.0, 1.0 );
    // Soft from close by, complete at the far limit.
    float fogFactor = mix( 1.0 - exp( - fogT * fogT * 2.6 ), 1.0, smoothstep( 0.82, 1.0, fogT ) );
    float fogSun = pow( max( dot( fogDir, ${v(SUN_DIR)} ), 0.0 ), 6.0 );
    vec3 fogC = fogColor * mix( vec3( 0.86, 0.95, 1.06 ), vec3( 1.25, 1.06, 0.8 ), fogSun * 0.8 + 0.2 );
    gl_FragColor.rgb = mix( gl_FragColor.rgb, fogC, fogFactor );
  #endif`;
}

// Sky: clear blue overhead, warm haze at the horizon, a round sun with a soft
// glow, and drifting clouds lit from the sun's side.
export function buildSky(scene, time) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      uSun: sunU, uGlow: glowU, uTime: time,
      uTop: { value: new THREE.Color('#2f74c4') }, uHorizon: { value: new THREE.Color('#dfe3dc') },
      uOct: { value: 5 },
    },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform vec3 uSun, uTop, uHorizon, uGlow; uniform float uTime; uniform int uOct; varying vec3 vDir;
      float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*f*(f*(f*6.0-15.0)+10.0);
        return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
      float fbm(vec2 p){ float a = 0.5, s = 0.0; mat2 r = mat2(0.8, 0.6, -0.6, 0.8);
        for (int i = 0; i < 6; i++) { if (i >= uOct) break; s += a * noise(p); p = r * p * 2.03 + 7.1; a *= 0.5; } return s; }
      void main(){
        vec3 d = normalize(vDir);
        float h = max(d.y, 0.0);
        float s = max(dot(d, uSun), 0.0);
        vec3 col = mix(uHorizon, uTop, 1.0 - pow(1.0 - h, 3.2));
        col = mix(col, uTop * 0.62, smoothstep(0.45, 1.0, h) * 0.55);
        // Warm towards the sun, strongest near the horizon.
        col += uGlow * (pow(s, 5.0) * 0.22 * (1.0 - h * 0.6) + pow(s, 48.0) * 0.4 + pow(s, 700.0) * 1.6);
        // Fair-weather clouds.
        if (d.y > 0.015) {
          vec2 uv = d.xz / (d.y + 0.16) * 1.15 + vec2(uTime * 0.0035, uTime * 0.001);
          float n = fbm(uv * 1.3);
          float cover = smoothstep(0.5, 0.74, n);
          float lit = clamp((n - fbm(uv * 1.3 + uSun.xz * 0.16)) * 3.2 + 0.62, 0.0, 1.0);
          vec3 cc = mix(vec3(0.60, 0.65, 0.74), vec3(1.18, 1.13, 1.04), lit) + uGlow * pow(s, 6.0) * 0.5;
          col = mix(col, cc, cover * 0.9 * smoothstep(0.02, 0.2, d.y));
          col += uGlow * smoothstep(0.99965, 0.99985, s) * 14.0 * (1.0 - cover * 0.85);
        }
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(380, 32, 20), mat);
  sky.frustumCulled = false;
  sky.renderOrder = 10;             // drawn last: only where nothing covers it
  scene.add(sky);
  return sky;
}

// Light arriving from the whole sky and bouncing off the ground, so shaded
// sides have shape instead of a flat tint. Made once at start-up.
export function skyLight(renderer, scene, sky) {
  const s = new THREE.Scene();
  // A softer, less blue sky than the visible one, so shade isn't navy.
  const dome = new THREE.Mesh(sky.geometry, sky.material.clone());
  dome.material.uniforms.uTop.value.set('#8fb0d2');
  dome.material.uniforms.uSun.value = SUN_DIR.clone();
  dome.position.set(0, 0, 0);
  dome.scale.setScalar(0.2);
  s.add(dome);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(80, 32), new THREE.MeshBasicMaterial({ color: '#8a6f4c', fog: false }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -4;
  s.add(ground);
  const gen = new THREE.PMREMGenerator(renderer);
  const rt = gen.fromScene(s, 0.04, 0.1, 200);
  gen.dispose();
  scene.environment = rt.texture;
  scene.environmentIntensity = 0.62;
}
