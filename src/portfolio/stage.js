// A small 3D stage for the portfolio: lights, a glowing floor with a soft
// shadow, orbit controls, model framing, view modes (textured, clay,
// wireframe, x-ray rig) and the motion library on rigged characters.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { MOTIONS } from './catalog.js';
import { separateArms, applyPatch } from './rigfix.js';

const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
const cache = new Map();
export const MODEL_ROOT = 'models/';

export function loadGlb(path) {
  if (!cache.has(path)) {
    cache.set(path, new Promise((ok, fail) => loader.load(MODEL_ROOT + path, ok, undefined, (e) => { cache.delete(path); fail(e); })));
  }
  return cache.get(path);
}

// ---- motion library -------------------------------------------------------
function hipsHeight(root) {
  let h = 1;
  root.traverse((o) => { if (o.name === 'Hips') h = o.position.y; });
  return h;
}
let sharedClips = null;
export function loadMotions() {
  if (!sharedClips) {
    const files = [...new Set(MOTIONS.filter((m) => m.file).map((m) => m.file))];
    sharedClips = Promise.all(files.map((f) => loadGlb('anims/' + f))).then((list) => {
      const byFile = Object.fromEntries(files.map((f, i) => [f, list[i]]));
      const out = {};
      for (const m of MOTIONS) {
        if (!m.file) continue;
        const g = byFile[m.file];
        const clip = g.animations.find((c) => c.name.includes(m.clip));
        if (clip) out[m.key] = { clip, hipsY: hipsHeight(g.scene) };
      }
      return out;
    });
  }
  return sharedClips;
}
// Same as the game's retarget(): rotations carry over, hip height is scaled.
function retarget(src, hipsY, target, motion = 'inplace') {
  const scale = hipsHeight(target) / hipsY;
  const tracks = [];
  for (const t of src.tracks) {
    if (t.name.endsWith('.quaternion')) tracks.push(t.clone());
    else if (t.name === 'Hips.position') {
      const c = t.clone(); const v = c.values; const tm = c.times; const n = v.length / 3;
      const x0 = v[0], z0 = v[2], rise = v[v.length - 2] - v[1];
      for (let i = 0; i < v.length; i += 3) {
        const k = i / 3;
        if (motion === 'keep') { v[i] = (v[i] - x0) * scale; v[i + 2] = (v[i + 2] - z0) * scale; } else { v[i] = 0; v[i + 2] = 0; }
        if (motion === 'loopUp') v[i + 1] -= rise * (tm[k] - tm[0]) / (tm[n - 1] - tm[0] || 1);
        v[i + 1] *= scale;
      }
      tracks.push(c);
    }
  }
  return new THREE.AnimationClip(src.name, src.duration, tracks);
}
// A character's own Walk/Run keep the hips in place too.
function inPlace(clip) {
  const c = clip.clone();
  for (const t of c.tracks) {
    if (t.name.endsWith('.position') && t.name.startsWith('Hips')) {
      for (let i = 0; i < t.values.length; i += 3) { t.values[i] = 0; t.values[i + 2] = 0; }
    }
  }
  return c;
}

// ---- stage ---------------------------------------------------------------
const CLAY = new THREE.MeshStandardMaterial({ color: 0xd9cbb0, roughness: 0.62, metalness: 0.0, side: THREE.DoubleSide });
const WIRE = new THREE.MeshBasicMaterial({ color: 0xf2c443, wireframe: true, transparent: true, opacity: 0.55 });
const GHOST = new THREE.MeshStandardMaterial({ color: 0x9fd6b0, roughness: 0.4, transparent: true, opacity: 0.16, depthWrite: false });

function floorMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(0xf2c443) } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `
      varying vec2 vUv; uniform float uTime; uniform vec3 uColor;
      void main(){
        vec2 p = vUv - .5; float r = length(p) * 2.;
        float glow = smoothstep(1., 0., r) * .22;
        float ring = smoothstep(.012, 0., abs(r - .62 - .02 * sin(uTime * 1.3))) * .55;
        float ring2 = smoothstep(.006, 0., abs(r - .82)) * .25;
        float a = atan(p.y, p.x);
        float ticks = step(.985, fract(a / 6.2831853 * 72.)) * smoothstep(.006, 0., abs(r - .9)) * .4;
        float sweep = pow(max(0., cos(a - uTime * .6)), 24.) * smoothstep(.95, .6, r) * smoothstep(.1, .5, r) * .12;
        gl_FragColor = vec4(uColor, (glow + ring + ring2 + ticks + sweep) * smoothstep(1., .9, r));
      }`,
  });
}

// big motions used to find where arm and body tear apart (rigfix.js)
const TEAR_TEST = ['bar', 'rope', 'punch', 'throw', 'swim', 'climb', 'slash', 'kick', 'shoot', 'walk', 'run', 'jump', 'tread', 'knock', 'fall', 'ride', 'sit', 'crouchWalk', 'crouchIdle', 'idle'];

export class Stage {
  constructor(canvas, { transparent = false, controls = true, autoRotate = true, dpr = 2 } = {}) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: transparent });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, dpr));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.55;
    this.camera = new THREE.PerspectiveCamera(32, 1, 0.05, 2000);
    this.camera.position.set(2.6, 1.6, 4.2);

    const hemi = new THREE.HemisphereLight(0xfff3d6, 0x183324, 0.9);
    const key = new THREE.DirectionalLight(0xffe2b0, 2.4);
    key.position.set(3, 6, 4); key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
    const rim = new THREE.DirectionalLight(0x7fe3a8, 1.6); rim.position.set(-4, 3, -5);
    const rim2 = new THREE.DirectionalLight(0xf2c443, 1.1); rim2.position.set(5, 2, -4);
    this.key = key;
    this.scene.add(hemi, key, key.target, rim, rim2);

    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), floorMaterial());
    this.floor.rotation.x = -Math.PI / 2; this.floor.renderOrder = -1;
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShadowMaterial({ opacity: 0.38 }));
    this.shadow.rotation.x = -Math.PI / 2; this.shadow.receiveShadow = true; this.shadow.position.y = 0.002;
    this.scene.add(this.floor, this.shadow);

    if (controls) {
      this.controls = new OrbitControls(this.camera, canvas);
      this.controls.enableDamping = true; this.controls.dampingFactor = 0.08;
      this.controls.autoRotate = autoRotate; this.controls.autoRotateSpeed = 1.1;
      this.controls.enablePan = false;
      this.controls.addEventListener('start', () => { this.controls.autoRotate = false; clearTimeout(this._resume); });
      this.controls.addEventListener('end', () => { this._resume = setTimeout(() => { this.controls.autoRotate = this.spin; }, 4000); });
    }
    this.spin = autoRotate;
    this.clock = new THREE.Clock();
    this.mode = 'textured';
    this.fitPad = 1.08;
    this.speed = 1;
    this.running = false;
    this.onFrame = null;
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
  }

  resize() {
    const w = this.canvas.clientWidth || 1, h = this.canvas.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }

  // Shows a model, framed. Resolves once it is on screen.
  async show(asset, { motion = 'idle' } = {}) {
    const token = (this._token = {});
    const gltf = await loadGlb(asset.file);
    if (token !== this._token) return null;
    this.clear();
    const root = asset.rigged ? cloneSkinned(gltf.scene) : gltf.scene.clone(true);
    const originals = new Map();
    root.traverse((o) => {
      if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; originals.set(o, o.material); }
    });
    this.model = root; this.asset = asset; this.originals = originals;
    this.scene.add(root);
    // stand it on the floor, centred
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    const c = box.getCenter(new THREE.Vector3());
    root.position.x -= c.x; root.position.z -= c.z; root.position.y -= box.min.y;
    root.updateMatrixWorld(true);
    box.setFromObject(root);
    const size = box.getSize(new THREE.Vector3());
    this.size = size;
    const radius = Math.max(size.x, size.z) * 0.5;
    const span = Math.max(radius * 2.6, size.y * 1.6, 1.4);
    this.floor.scale.setScalar(span); this.shadow.scale.setScalar(span * 1.6);
    const sh = this.key.shadow.camera; const e = Math.max(size.x, size.y, size.z) * 0.9;
    sh.left = -e; sh.right = e; sh.top = e; sh.bottom = -e; sh.near = 0.1; sh.far = e * 8; sh.updateProjectionMatrix();
    this.key.position.set(e * 1.2, e * 2.6, e * 1.6);
    this.mixer = null; this.actions = {}; this.current = null; this.skeleton = null;
    if (asset.rigged) {
      this.mixer = new THREE.AnimationMixer(root);
      this.own = gltf.animations;
      this.skeleton = new THREE.SkeletonHelper(root);
      this.skeleton.visible = false;
      this.skeleton.material.depthTest = false; this.skeleton.material.transparent = true;
      this.skeleton.material.linewidth = 2;
      this.skeleton.renderOrder = 10;
      this.scene.add(this.skeleton);
      this.joints = this.makeJoints(root);
      if (!gltf.scene.userData.armsSeparated) {
        gltf.scene.userData.armsSeparated = true;
        const t0 = performance.now();
        let patch = null;
        if (!this.computeRigfix) {
          try { const r = await fetch(`portfolio/rigfix/${asset.id}.json`); if (r.ok) patch = await r.json(); } catch { /* worked out below */ }
        }
        if (patch) applyPatch(root, patch);
        else {
          const clips = [];
          for (const k of TEAR_TEST) { const a = await this.clipFor(k); if (a) clips.push(a.getClip()); }
          patch = separateArms(root, clips);
          this.lastPatch = patch;
        }
        if (token !== this._token) return null;
        // what shows through a gap left where hand and hip were joined is the
        // inside of the clothes, not the background
        root.traverse((o) => { if (o.isSkinnedMesh) for (const mt of [].concat(o.material)) mt.side = THREE.DoubleSide; });
        if (window.__rigfix) window.__rigfix.push([asset.id, Math.round(performance.now() - t0)]);
      }
      await this.play(motion, 0);
      // the motions keep the hips over the origin: centre the posed body again
      this.mixer.update(0);
      root.updateMatrixWorld(true);
      let hips = null; root.traverse((o) => { if (!hips && o.isBone && o.name === 'Hips') hips = o; });
      if (hips) {
        const p = hips.getWorldPosition(new THREE.Vector3());
        root.position.x -= p.x; root.position.z -= p.z;
      }
    }
    this.frame(size, asset.rigged);
    this.setMode(this.mode);
    return root;
  }

  makeJoints(root) {
    const bones = []; root.traverse((o) => { if (o.isBone) bones.push(o); });
    const geo = new THREE.SphereGeometry(0.018, 10, 8);
    const mat = new THREE.MeshBasicMaterial({ color: 0xf2c443, depthTest: false, transparent: true });
    const mesh = new THREE.InstancedMesh(geo, mat, bones.length);
    mesh.renderOrder = 11; mesh.visible = false; mesh.frustumCulled = false;
    this.scene.add(mesh);
    return { mesh, bones };
  }

  frame(size, rigged) {
    // fit the bounding sphere (seen from any side while orbiting)
    const fov = THREE.MathUtils.degToRad(this.camera.fov);
    const hfov = 2 * Math.atan(Math.tan(fov / 2) * Math.min(1, this.camera.aspect));
    const r = rigged ? size.y * 0.62 : 0.5 * Math.hypot(size.x, size.y, size.z);
    const dist = Math.max(r, 0.12) / Math.sin(hfov / 2) * this.fitPad;
    const target = new THREE.Vector3(0, size.y * 0.5, 0);
    const dir = new THREE.Vector3(0.55, rigged ? 0.12 : 0.32, 0.83).normalize();
    this.camera.position.copy(target).addScaledVector(dir, dist);
    this.camera.near = Math.max(0.01, dist / 100); this.camera.far = dist * 40; this.camera.updateProjectionMatrix();
    this.camera.lookAt(target);
    if (this.controls) {
      this.controls.target.copy(target);
      this.controls.minDistance = dist * 0.35; this.controls.maxDistance = dist * 2.5;
      this.controls.update();
    }
  }

  clear() {
    if (this.model) this.scene.remove(this.model);
    if (this.skeleton) this.scene.remove(this.skeleton);
    if (this.joints) this.scene.remove(this.joints.mesh);
    this.model = null; this.mixer = null; this.skeleton = null; this.joints = null;
  }

  async clipFor(key) {
    if (this.actions[key]) return this.actions[key];
    const m = MOTIONS.find((x) => x.key === key);
    let clip;
    if (m.own) {
      const own = this.own.find((c) => c.name.toLowerCase().includes(m.own.toLowerCase()));
      if (own) clip = inPlace(own);
    } else {
      const lib = await loadMotions();
      const s = lib[key];
      if (s) clip = retarget(s.clip, s.hipsY, this.model, m.motion);
    }
    if (!clip) return null;
    const action = this.mixer.clipAction(clip);
    this.actions[key] = action;
    return action;
  }

  async play(key, fade = 0.3) {
    if (!this.mixer) return;
    const model = this.model;
    const next = await this.clipFor(key);
    if (!next || model !== this.model) return;
    next.reset(); next.enabled = true; next.setEffectiveWeight(1);
    next.setLoop(THREE.LoopRepeat, Infinity);
    if (this.current && this.current !== next && fade) next.crossFadeFrom(this.current, fade, false);
    else if (this.current && this.current !== next) this.current.stop();
    next.play();
    this.current = next; this.currentKey = key;
    this.paused = false;
  }

  setMode(mode) {
    this.mode = mode;
    if (!this.model) return;
    for (const [mesh, orig] of this.originals) {
      mesh.material = mode === 'clay' ? CLAY : mode === 'wire' ? WIRE : mode === 'rig' ? GHOST : orig;
      mesh.castShadow = mode !== 'rig' && mode !== 'wire';
    }
    if (this.skeleton) this.skeleton.visible = mode === 'rig';
    if (this.joints) this.joints.mesh.visible = mode === 'rig';
  }

  progress() {
    if (!this.current) return 0;
    const d = this.current.getClip().duration || 1;
    return (this.current.time % d) / d;
  }
  seek(f) {
    if (!this.current) return;
    this.current.time = f * this.current.getClip().duration;
    this.mixer.update(0);
  }

  start() {
    if (this.running) return;
    this.running = true; this.clock.getDelta();
    const tick = () => {
      if (!this.running) return;
      this._raf = requestAnimationFrame(tick);
      this.renderOnce(this.clock.getDelta());
    };
    tick();
  }
  stop() { this.running = false; cancelAnimationFrame(this._raf); }

  renderOnce(dt = 0) {
    dt = Math.min(dt, 0.05);
    this.floor.material.uniforms.uTime.value += dt;
    if (this.mixer && !this.paused) this.mixer.update(dt * this.speed);
    if (this.joints?.mesh.visible) {
      const m = new THREE.Matrix4(); const p = new THREE.Vector3();
      this.joints.bones.forEach((b, i) => { b.getWorldPosition(p); m.makeTranslation(p.x, p.y, p.z); this.joints.mesh.setMatrixAt(i, m); });
      this.joints.mesh.instanceMatrix.needsUpdate = true;
    }
    this.controls?.update();
    this.onFrame?.(dt);
    this.renderer.render(this.scene, this.camera);
  }

  stats() {
    let tris = 0, bones = 0; const tex = new Set();
    this.model?.traverse((o) => {
      if (o.isMesh) {
        const g = o.geometry; tris += (g.index ? g.index.count : g.attributes.position.count) / 3;
        const mat = this.originals.get(o);
        for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap']) if (mat?.[k]?.image) tex.add(mat[k].image.width);
      }
      if (o.isBone) bones++;
    });
    return { tris: Math.round(tris), bones, texture: Math.max(0, ...tex) };
  }
}
