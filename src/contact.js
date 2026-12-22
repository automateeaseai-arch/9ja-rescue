// Soft dark patch where feet meet the ground (cheap ambient occlusion): one
// drawing for everybody, fading as they jump, none in water.
import * as THREE from 'three';

export function createContactShadows(scene, max = 28) {
  const geo = new THREE.PlaneGeometry(1.25, 1.25).rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    vertexShader: 'varying vec2 vU; varying float vK; void main(){ vU = uv - 0.5; vK = instanceMatrix[1].y; vec4 p = instanceMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * modelViewMatrix * p; }',
    fragmentShader: 'varying vec2 vU; varying float vK; void main(){ float r = length(vU) * 2.0; gl_FragColor = vec4(0.05, 0.035, 0.02, 0.5 * vK * pow(max(0.0, 1.0 - r), 1.4)); }',
  });
  const mesh = new THREE.InstancedMesh(geo, mat, max);
  mesh.frustumCulled = false; mesh.renderOrder = 0.5; mesh.count = 0;
  scene.add(mesh);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), n = new THREE.Vector3(), p = new THREE.Vector3(), s = new THREE.Vector3();
  return {
    mesh,
    // feet: [Vector3]; groundAt(x, z, y): what they stand on; slopeAt(x, z): the land; wet(x, z): water or null
    update(feet, groundAt, slopeAt, wet) {
      let i = 0;
      for (const f of feet) {
        if (i >= max) break;
        const y = groundAt(f.x, f.z, f.y), gap = f.y - y, w = wet(f.x, f.z);
        if (gap > 1.2 || gap < -0.5 || (w && w.level > y)) continue;
        n.set(slopeAt(f.x - 0.3, f.z) - slopeAt(f.x + 0.3, f.z), 0.6, slopeAt(f.x, f.z - 0.3) - slopeAt(f.x, f.z + 0.3)).normalize();
        if (n.y < 0.5 || Math.abs(slopeAt(f.x, f.z) - y) > 0.3) n.copy(up);   // on a deck or rock
        m.compose(p.set(f.x, y + 0.03, f.z), q.setFromUnitVectors(up, n), s.set(1, Math.max(0.05, 1 - Math.max(0, gap) / 1.2), 1));
        mesh.setMatrixAt(i++, m);
      }
      mesh.count = i;
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
