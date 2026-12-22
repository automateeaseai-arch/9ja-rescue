// Mirror reflection: the banks, trees and sky seen in the nearest water. The
// view is drawn a second time from below the surface at half size, so it runs
// only on computers and on phones set to High graphics, and only near water.
import * as THREE from 'three';
import { mirror } from './water.js';

export function createReflection({ renderer, scene, camera, waterAt, hide }) {
  const rt = new THREE.WebGLRenderTarget(640, 360, { type: THREE.HalfFloatType, generateMipmaps: false });
  const cam = new THREE.PerspectiveCamera(), dir = new THREE.Vector3(), tgt = new THREE.Vector3(), q = new THREE.Vector4(), clip = new THREE.Vector4(), plane = new THREE.Plane();
  const bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  mirror.map.value = rt.texture;
  // The closest water ahead of or around the player (rings of probes).
  let level = null, wait = 0;
  function look(p) {
    let best = null;
    for (const r of [0, 6, 13, 22, 34]) {
      for (let a = 0; a < 8; a++) {
        const w = waterAt(p.x + Math.cos(a * 0.785) * r, p.z + Math.sin(a * 0.785) * r);
        if (w && w.level < camera.position.y - 0.1) { best = w.level; break; }
      }
      if (best != null) break;
    }
    return best;
  }
  return {
    rt,
    render(on, dt, p) {
      if ((wait -= dt) <= 0) { wait = 0.25; level = on ? look(p) : null; }
      mirror.on.value = THREE.MathUtils.damp(mirror.on.value, level == null ? 0 : 1, 5, dt || 1);
      if (level == null) return;
      mirror.level.value = level;
      const y = level;
      cam.position.copy(camera.position); cam.position.y = 2 * y - camera.position.y;
      camera.getWorldDirection(dir); tgt.copy(camera.position).add(dir); tgt.y = 2 * y - tgt.y;
      cam.up.set(0, 1, 0).applyQuaternion(camera.quaternion); cam.up.y *= -1;
      cam.lookAt(tgt);
      cam.projectionMatrix.copy(camera.projectionMatrix);
      cam.updateMatrixWorld();
      mirror.matrix.value.copy(bias).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
      // Everything below the surface is cut away by tilting the near plane.
      plane.set(new THREE.Vector3(0, 1, 0), -y + 0.05).applyMatrix4(cam.matrixWorldInverse);
      clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
      const P = cam.projectionMatrix.elements;
      q.set((Math.sign(clip.x) + P[8]) / P[0], (Math.sign(clip.y) + P[9]) / P[5], -1, (1 + P[10]) / P[14]);
      clip.multiplyScalar(2 / clip.dot(q));
      P[2] = clip.x; P[6] = clip.y; P[10] = clip.z + 1; P[14] = clip.w;
      cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
      const back = [];
      for (const o of hide()) if (o.visible) { o.visible = false; back.push(o); }
      const auto = renderer.shadowMap.autoUpdate, was = mirror.on.value;
      renderer.shadowMap.autoUpdate = false; mirror.on.value = 0;
      renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, cam); renderer.setRenderTarget(null);
      renderer.shadowMap.autoUpdate = auto; mirror.on.value = was;
      for (const o of back) o.visible = true;
    },
  };
}
