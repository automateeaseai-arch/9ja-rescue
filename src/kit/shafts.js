// Sunbeams slanting through the rainforest canopy, catching the haze: soft
// strips lined up with the sun that always turn to face the viewer. One
// drawing, no extra light, faded out up close.
import * as THREE from 'three';
import { SUN_DIR } from '../look.js';
import { waterTime } from './water.js';

export function sunShafts(scene, spots, groundAt, rand) {
  const geo = new THREE.InstancedBufferGeometry(), plane = new THREE.PlaneGeometry(1, 1);
  geo.index = plane.index; geo.setAttribute('position', plane.attributes.position); geo.setAttribute('uv', plane.attributes.uv);
  const at = new Float32Array(spots.length * 3), size = new Float32Array(spots.length * 3);
  spots.forEach(([x, z], i) => { at.set([x, groundAt(x, z) - 0.3, z], i * 3); size.set([1.2 + rand() * 2.2, 13 + rand() * 5, rand()], i * 3); });
  geo.setAttribute('aAt', new THREE.InstancedBufferAttribute(at, 3));
  geo.setAttribute('aSize', new THREE.InstancedBufferAttribute(size, 3));
  const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { uSun: { value: SUN_DIR.clone() }, uTime: waterTime },
    vertexShader: `attribute vec3 aAt, aSize; uniform vec3 uSun; uniform float uTime; varying vec2 vU; varying float vA;
      void main(){
        vec3 base = (modelMatrix * vec4(aAt, 1.0)).xyz, mid = base + uSun * aSize.y * 0.5;
        vec3 side = normalize(cross(uSun, cameraPosition - mid));
        vec3 p = base + uSun * uv.y * aSize.y + side * position.x * aSize.x * (1.0 - uv.y * 0.35);
        float d = distance(cameraPosition.xz, base.xz);
        vA = smoothstep(4.0, 11.0, d) * (1.0 - smoothstep(45.0, 75.0, d)) * (0.7 + 0.3 * sin(uTime * 0.4 + aSize.z * 6.28));
        vU = uv;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        if (vA < 0.01) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: `varying vec2 vU; varying float vA;
      void main(){
        float x = abs(vU.x - 0.5) * 2.0;
        float a = pow(max(0.0, 1.0 - x), 1.5) * smoothstep(0.0, 0.12, vU.y) * (1.0 - smoothstep(0.55, 1.0, vU.y));
        gl_FragColor = vec4(vec3(1.0, 0.88, 0.62) * a * vA * 0.17, 1.0);
      }`,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 11;          // over the sky, which is drawn at 10
  scene.add(mesh);
  return mesh;
}
