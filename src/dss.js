// DSS extraction point beside the river, modelled on the reference art:
// a dark SUV and a grey van (Meshy) parked under a big shade tree, a tarp
// canopy with a table and olive equipment cases, and a rocky river with rapids.
//
// The mission runs the handover (game plan v2.2): captives walk to the van's
// open rear doors and climb in (`rearDoor`), then `depart` drives the van
// north to its endpoint and reports when it gets there. `reset` parks it again.
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { loadGlb } from './player.js';
import {
  DSS, FALLS, groundHeight, riverX, riverLevel, RIVER_HALF_WIDTH, makeRandom, addFixedCollider,
  bakeModel, placeCopies, rockCollider, makeGranite,
} from './world.js';
import { tarpMaterial, cloth } from './camp.js';
import { waterMaterial, buildRiverStrip } from './kit/water.js';


const W = (x, y, z) => new THREE.Vector3(DSS.x + x, groundHeight(DSS.x + x, DSS.z + z) + y, DSS.z + z);

// Flowing water: a strip following the river, with moving ripples and
// white water where it runs fast over rocks.
function buildRiver(scene) {
  const material = waterMaterial({ shallow: '#8fae9f', deep: '#2c5f5e', sky: '#c9d8de', opacity: 0.88, flowSpeed: 1.5 });
  const strip = (z0, z1) => {
    const pts = [], cum = [0];
    for (let z = z0; z < z1 + 1.5; z += 2) { const q = Math.min(z, z1); pts.push({ x: riverX(q), z: q }); if (pts.length > 1) cum.push(cum[cum.length - 1] + 2); if (q === z1) break; }
    buildRiverStrip(scene, { pts, cum }, { levelAt: (s, p) => riverLevel(p.z), halfWidthAt: () => RIVER_HALF_WIDTH + 0.6, groundAt: groundHeight, material, across: 8 });
  };
  strip(-160, FALLS.lip - 0.9);
  strip(FALLS.lip + 0.2, 160);
}

// Olive equipment cases with lids and latches (code-built, instanced).
function addCases(scene, physics, spots) {
  const body = new THREE.BoxGeometry(1, 1, 1);
  const mesh = new THREE.InstancedMesh(body, new THREE.MeshStandardMaterial({ color: '#4a5634', roughness: 0.7 }), spots.length * 2);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  spots.forEach(([x, z, lift, rot, w, h, d], i) => {
    const y = groundHeight(x, z) + lift;
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rot);
    m.compose(new THREE.Vector3(x, y + h / 2, z), q, new THREE.Vector3(w, h, d));
    mesh.setMatrixAt(i * 2, m);
    // Slightly wider lid band.
    m.compose(new THREE.Vector3(x, y + h - 0.04, z), q, new THREE.Vector3(w + 0.03, 0.08, d + 0.03));
    mesh.setMatrixAt(i * 2 + 1, m);
    if (lift === 0) addFixedCollider(physics, RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2), { x, y: y + h / 2, z }, q);
  });
  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);
}

export async function buildDss(scene, physics) {
  const rand = makeRandom(57);
  buildRiver(scene);

  // Tarp canopy over the equipment, as in the reference.
  const tan = tarpMaterial('#a8935c', rand);
  const poles = new THREE.MeshStandardMaterial({ color: '#5b5040', roughness: 0.8, metalness: 0.3 });
  for (const [x, z] of [[4, 6], [10, 6], [4, 11], [10, 11]]) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.6, 6), poles);
    p.position.copy(W(x, 1.3, z));
    p.castShadow = true;
    scene.add(p);
  }
  cloth(scene, tan, W(3.6, 2.75, 5.6), W(10.4, 2.75, 5.6), W(3.6, 2.45, 11.4), W(10.4, 2.45, 11.4), 0.2);

  addCases(scene, physics, [
    [5.2, 9.5, 0, 0.05, 1.0, 0.6, 0.6], [6.4, 9.6, 0, -0.05, 1.0, 0.6, 0.6], [5.8, 9.5, 0.6, 0.1, 0.8, 0.45, 0.5],
    [3.4, 8.2, 0, 0.3, 0.9, 0.55, 0.55], [9.6, 9.8, 0, 0.1, 0.7, 0.9, 0.6],
  ].map(([x, z, ...r]) => [DSS.x + x, DSS.z + z, ...r]));

  const [suv, van, table, boulder] = (await Promise.all([
    loadGlb('models/env/Vehicle_SUV_Dark.glb'),
    loadGlb('models/env/Vehicle_Van_Grey.glb'),
    loadGlb('models/env/Table_Wooden.glb'),
    loadGlb('models/env/Boulder_Granite.glb'),
  ])).map(bakeModel);

  // Folding table under the canopy (the camp's Meshy table, reused).
  placeCopies(scene, table, [[DSS.x + 7.8, DSS.z + 8.4, 0, 1.0]], rockCollider(physics, table.box));

  // River rocks: copies of the granite boulder, solid, some breaking the surface.
  makeGranite(boulder);
  const rocks = [];
  for (let i = 0; i < 70; i++) {
    const z = DSS.z - 70 + rand() * 140;
    const x = riverX(z) + (rand() - 0.5) * (RIVER_HALF_WIDTH * 2 + 4);
    rocks.push([x, z, rand() * 6.28, 0.4 + rand() * 1.1, 0.3, (rand() - 0.5) * 0.4]);
  }
  placeCopies(scene, boulder, rocks, rockCollider(physics, boulder.box));

  // Vehicles face north (-z); their rear doors open towards the arriving player.
  // The Meshy models' fronts point along local -x, so turn them -90°.
  const FACE_NORTH = -Math.PI / 2;
  placeCopies(scene, suv, [[DSS.x - 1, DSS.z + 3, FACE_NORTH, 2.55, 0.02]], rockCollider(physics, suv.box));

  const vanScale = 3.0;
  const vanMesh = new THREE.Mesh(van.geo, van.mat);
  vanMesh.scale.setScalar(vanScale);
  vanMesh.castShadow = vanMesh.receiveShadow = true;
  scene.add(vanMesh);
  const parked = W(4.5, -0.05, 2);
  const vanLength = (van.box.max.x - van.box.min.x) * vanScale;
  const vanHalf = new THREE.Vector3(
    (van.box.max.z - van.box.min.z) * vanScale * 0.38,
    (van.box.max.y - van.box.min.y) * vanScale * 0.5,
    vanLength * 0.5
  );
  const vanBody = physics.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
  physics.createCollider(RAPIER.ColliderDesc.cuboid(vanHalf.x, vanHalf.y, vanHalf.z), vanBody);

  const van3 = { pos: parked.clone(), speed: 0, state: 'parked', timer: 0, aboard: 0 };
  const placeVan = () => {
    vanMesh.position.copy(van3.pos);
    vanMesh.rotation.y = FACE_NORTH;
    vanBody.setNextKinematicTranslation({ x: van3.pos.x, y: van3.pos.y + vanHalf.y, z: van3.pos.z });
  };
  placeVan();

  // Point just behind the van's open rear doors.
  const rearDoor = () => new THREE.Vector3(van3.pos.x, 0, van3.pos.z + vanLength / 2 + 0.6);

  const DEPART_TIME = 9;   // seconds from pulling away to the departure endpoint
  let onGone = null;

  return {
    get pos() { return parked; },
    rearDoor,
    // Drives off north; `done` runs at the departure endpoint.
    depart(done) { if (van3.state === 'parked') { van3.state = 'leaving'; van3.timer = 0; onGone = done; } },
    reset() {
      van3.pos.copy(parked);
      van3.speed = 0;
      van3.timer = 0;
      van3.state = 'parked';
      vanMesh.visible = true;
      onGone = null;
      placeVan();
    },
    get state() { return van3.state; },
    update(dt) {
      if (van3.state !== 'leaving') return;
      van3.speed = Math.min(14, van3.speed + 3 * dt);
      van3.pos.z -= van3.speed * dt;
      van3.pos.y = groundHeight(van3.pos.x, van3.pos.z) - 0.05;
      van3.timer += dt;
      if (van3.timer > DEPART_TIME) {
        vanMesh.visible = false;
        van3.state = 'away';
        const f = onGone; onGone = null;
        f?.();
      }
      placeVan();
    },
  };
}
