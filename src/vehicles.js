// Drivable pickup truck and motorbike (Meshy models from the owner's pictures).
//
// Walk up to one and press V (phone: Drive) to get in or on; press again to
// get out. The left stick or W/S is throttle and brake/reverse, A/D or the
// stick's sideways push steers, Shift is a boost. Driving is arcade-style:
// each vehicle's box collider is moved by a character controller, so it
// climbs gentle slopes, slides along walls and rocks and won't drive into
// deep water. The body tilts with the ground; the bike leans into turns.
// The truck hides its driver in the cab; the rider sits on the bike.
// Driving into a guard at speed knocks them down.
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { loadGlb } from './player.js';
import { sound } from './sound.js';

const TYPES = {
  truck: {
    url: 'models/vehicles/Pickup_Truck.glb', scale: 2.8, maxSpeed: 16, boost: 21, reverse: 5, accel: 6, brake: 12,
    turn: 0.75, wheelBase: 3.2, camDist: 8, camHeight: 2.4, seat: null, solidWidth: 0.95,
  },
  bike: {
    // Owner, 10 Dec: "too fast, keep bumping into things": top speed 19 → 11 m/s
    // (about 40 km/h; boost 25 → 14), smoother pick-up, steering that turns at a
    // steady rate (gentler at speed) and an assist that brakes before obstacles.
    url: 'models/vehicles/Motorbike.glb', scale: 1.15, maxSpeed: 11, boost: 14, reverse: 3, accel: 4.5, brake: 12,
    turn: 1.1, wheelBase: 1.45, camDist: 5, camHeight: 1.9, seat: { back: 0.1, up: 0.45 }, solidWidth: 0.45,
    maxTurn: 1.5, steerCurve: 1.6, assist: true,
  },
};
const ENTER_RANGE = 3.2;
const HIT_SPEED = 5;       // m/s; faster than this, a guard in the way is knocked down

// opts: scene, physics, player, hostiles, heightAt, waterAt, spots { truck: [x, z, heading], bike: [...] }
// heading: direction the front faces, as an angle where 0 = +z (south) and π = -z (north).
export function createVehicles({ scene, physics, player, hostiles, heightAt, waterAt, spots }) {
  const list = [];
  const controller = physics.createCharacterController(0.05);
  controller.enableAutostep(0.35, 0.3, false);
  controller.enableSnapToGround(0.6);
  controller.setMaxSlopeClimbAngle(THREE.MathUtils.degToRad(38));
  controller.setMinSlopeSlideAngle(THREE.MathUtils.degToRad(45));

  for (const [kind, spot] of Object.entries(spots)) {
    const T = TYPES[kind];
    loadGlb(T.url).then((gltf) => {
      const model = gltf.scene;
      model.scale.setScalar(T.scale);
      model.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
      const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
      // Box collider: length along the heading, width across.
      const half = { len: size.x / 2, w: (size.z / 2) * T.solidWidth, h: size.y / 2 };
      const [x, z, heading] = spot;
      const y = heightAt(x, z) + half.h + 0.08;
      const body = physics.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, y, z));
      const collider = physics.createCollider(RAPIER.ColliderDesc.cuboid(half.w, half.h * 0.9, half.len), body);
      const v = {
        kind, T, model, body, collider, half, heading, speed: 0, vy: 0, steer: 0, lean: 0,
        pitch: 0, roll: 0, pos: new THREE.Vector3(x, y, z), hits: 0,
      };
      place(v);
      scene.add(model);
      list.push(v);
      if (kind in staged) stage(kind, staged[kind]);
    }).catch((err) => console.error(err));
  }

  const q = new THREE.Quaternion(), qy = new THREE.Quaternion(), e = new THREE.Euler();
  const Y = new THREE.Vector3(0, 1, 0);
  // Model and collider follow the vehicle's position, heading and tilt.
  function place(v) {
    const { model, half } = v;
    e.set(v.pitch, v.heading, v.roll, 'YXZ');
    q.setFromEuler(e);
    v.body.setNextKinematicRotation(q);
    // The model's front is along its local -X: turn it to face the heading.
    model.quaternion.copy(q).multiply(qy.setFromAxisAngle(Y, Math.PI / 2));
    model.position.copy(v.pos).addScaledVector(Y.clone().applyQuaternion(q), -half.h - 0.04);
  }

  // Owned vehicles are parked near the mission's arrival; others are put away.
  const staged = {};
  function stage(kind, spot) {
    staged[kind] = spot;
    const v = list.find((o) => o.kind === kind);
    if (!v) return;
    if (st.driving === v) exit(v);
    v.away = !spot;
    v.model.visible = !!spot;
    v.collider.setEnabled(!!spot);
    if (!spot) return;
    const [x, z, heading] = spot;
    v.heading = heading;
    v.speed = v.vy = v.pitch = v.roll = 0;
    v.pos.set(x, heightAt(x, z) + v.half.h + 0.08, z);
    v.body.setTranslation(v.pos, true);
    place(v);
  }

  const st = { driving: null, near: null };
  const fwd = new THREE.Vector3();

  function groundAt(x, z, y) {
    return heightAt(x, z, y + 1.5);
  }

  function drive(v, dt, s) {
    const T = v.T;
    let throttle = THREE.MathUtils.clamp(s.moveY, -1, 1);
    let steerIn = THREE.MathUtils.clamp(s.moveX, -1, 1);
    if (T.steerCurve) {
      // Pushing the stick to the side to steer keeps the throttle on (it used to
      // ease off), and small pushes steer gently.
      const mag = Math.min(1, Math.hypot(s.moveX, s.moveY));
      if (s.moveY > -0.25 && mag > 0.3) throttle = mag;
      steerIn = Math.sign(steerIn) * Math.abs(steerIn) ** T.steerCurve;
    }
    const top = s.run ? T.boost : T.maxSpeed;
    // Throttle forward, brake then reverse backwards, coast to a stop otherwise.
    if (throttle > 0.05) v.speed = v.speed < 0 ? Math.min(0, v.speed + T.brake * dt) : Math.min(top * throttle, v.speed + T.accel * dt);
    else if (throttle < -0.05) v.speed = v.speed > 0 ? Math.max(0, v.speed - T.brake * dt) : Math.max(-T.reverse, v.speed - T.accel * 0.6 * dt);
    else v.speed -= Math.sign(v.speed) * Math.min(Math.abs(v.speed), 3 * dt);
    if (v.speed > top) v.speed = Math.max(top, v.speed - T.brake * dt);
    v.steer = THREE.MathUtils.damp(v.steer, steerIn, T.maxTurn ? 4 : 6, dt);
    let turnRate;
    if (T.maxTurn) {
      // A steady turning rate once moving, a little gentler at top speed.
      const moving = THREE.MathUtils.clamp(Math.abs(v.speed) / 2.5, 0, 1);
      const fast = THREE.MathUtils.clamp(Math.abs(v.speed) / T.boost, 0, 1);
      turnRate = Math.sign(v.speed) * moving * (1 - 0.35 * fast) * T.maxTurn * v.steer;
    } else {
      // Turning rate grows with speed (like real steering geometry), capped.
      turnRate = THREE.MathUtils.clamp((v.speed / T.wheelBase) * v.steer * T.turn, -1.6, 1.6);
    }
    v.heading -= turnRate * dt;
    fwd.set(Math.sin(v.heading), 0, Math.cos(v.heading));
    if (T.assist && v.speed > 2) avoid(v, dt);
  }

  // Obstacle assist: three rays ahead (centre and both sides) at the body's
  // height; a wall, rock, tree or building inside the stopping distance slows
  // the bike so it eases up to it instead of crashing. Slopes don't count.
  const aRay = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
  function avoid(v, dt) {
    const T = v.T;
    const stop = (v.speed * v.speed) / (2 * T.brake);
    const reach = v.half.len + 1.2 + stop * 1.3;
    const sx = Math.cos(v.heading), sz = -Math.sin(v.heading);
    let near = Infinity;
    for (const side of [0, 0.45, -0.45]) {
      aRay.origin = { x: v.pos.x + sx * side, y: v.pos.y + 0.1, z: v.pos.z + sz * side };
      aRay.dir = { x: fwd.x, y: 0, z: fwd.z };
      const hit = physics.castRayAndGetNormal(aRay, reach, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS | RAPIER.QueryFilterFlags.EXCLUDE_KINEMATIC, undefined, v.collider);
      if (hit && hit.normal.y < 0.6) near = Math.min(near, hit.timeOfImpact);
    }
    if (near === Infinity) return;
    const room = Math.max(0, near - v.half.len - 0.6);
    const safe = Math.max(1.5, Math.sqrt(2 * T.brake * 0.8 * room));
    if (v.speed > safe) v.speed = Math.max(safe, v.speed - T.brake * 1.5 * dt);
  }

  function move(v, dt) {
    const p = v.body.translation();
    let dx = fwd.x * v.speed * dt, dz = fwd.z * v.speed * dt;
    // Deep water ahead: stop at the edge.
    const nose = v.half.len * Math.sign(v.speed || 1);
    const w = waterAt?.(p.x + fwd.x * nose + dx, p.z + fwd.z * nose + dz);
    if (w && w.level - w.ground > 0.9) { v.speed = 0; dx = dz = 0; }
    // Guards in the way go down if hit at speed.
    if (Math.abs(v.speed) > HIT_SPEED) {
      for (const u of hostiles.units) {
        if (u.state === 'down') continue;
        const ux = u.model.position.x - p.x, uz = u.model.position.z - p.z;
        const along = ux * fwd.x + uz * fwd.z, side = Math.abs(ux * fwd.z - uz * fwd.x);
        if (Math.abs(along) < v.half.len + 0.8 && side < v.half.w + 0.5 && along * v.speed > 0) {
          hostiles.knockOut(u, v.pos, player.position);
          v.hits++;
        }
      }
    }
    v.vy = Math.max(-25, v.vy - 18 * dt);
    controller.computeColliderMovement(v.collider, { x: dx, y: v.vy * dt, z: dz }, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS);
    const m = controller.computedMovement();
    if (controller.computedGrounded()) v.vy = -1;
    // Blocked by something solid: lose most of the speed.
    const want = Math.hypot(dx, dz), got = Math.hypot(m.x, m.z);
    if (want > 0.02 && got < want * 0.4) {
      if (Math.abs(v.speed) > 6 && v === st.driving && (v.bumpT ?? 0) <= 0) {
        sound.play('impact', { volume: Math.min(1, Math.abs(v.speed) / 16) });
        v.bumpT = 0.6;
      }
      v.speed *= 0.5;
    }
    v.pos.set(p.x + m.x, p.y + m.y, p.z + m.z);
    // Safety net: never sink through the ground.
    const g = groundAt(v.pos.x, v.pos.z, v.pos.y - v.half.h);
    if (v.pos.y - v.half.h < g - 1) { v.pos.y = g + v.half.h + 0.1; v.vy = 0; }
    v.body.setNextKinematicTranslation(v.pos);
  }

  // Tilt to the ground under the wheels; the bike also leans into turns.
  function tilt(v, dt) {
    const L = v.half.len * 0.8, W = Math.max(0.3, v.half.w * 0.8), y = v.pos.y - v.half.h;
    const sx = Math.cos(v.heading), sz = -Math.sin(v.heading);
    const f = groundAt(v.pos.x + fwd.x * L, v.pos.z + fwd.z * L, y);
    const b = groundAt(v.pos.x - fwd.x * L, v.pos.z - fwd.z * L, y);
    const l = groundAt(v.pos.x + sx * W, v.pos.z + sz * W, y);
    const r = groundAt(v.pos.x - sx * W, v.pos.z - sz * W, y);
    v.pitch = THREE.MathUtils.damp(v.pitch, -Math.atan2(f - b, 2 * L), 8, dt);
    let roll = Math.atan2(l - r, 2 * W);
    if (v.kind === 'bike') {
      v.lean = THREE.MathUtils.damp(v.lean, -v.steer * THREE.MathUtils.clamp(Math.abs(v.speed) / 12, 0, 1) * 0.45, 5, dt);
      roll = v.speed === 0 && st.driving !== v ? 0.12 : v.lean; // on its stand when parked
    }
    v.roll = THREE.MathUtils.damp(v.roll, roll, 8, dt);
  }

  const seat = new THREE.Vector3(), rq = new THREE.Quaternion();
  function seatPlayer(v) {
    const S = v.T.seat;
    if (!S) {
      seat.copy(v.pos);
      seat.y -= v.half.h;
      player.ride({ pos: seat, heading: v.heading, show: false });
      return;
    }
    e.set(v.pitch, v.heading, v.roll, 'YXZ');
    q.setFromEuler(e);
    seat.set(0, -v.half.h + S.up, -S.back).applyQuaternion(q).add(v.pos);
    player.ride({ pos: seat, heading: v.heading, show: true, quat: rq.copy(q) });
  }

  function exit(v) {
    // Step out on the left, else the right, else behind.
    const sx = Math.cos(v.heading), sz = -Math.sin(v.heading);
    const tries = [[sx, sz], [-sx, -sz], [-fwd.x, -fwd.z]];
    const d0 = Math.max(v.half.w, 0.5) + 0.9;
    for (const [ax, az] of tries) {
      const dd = ax === -fwd.x ? v.half.len + 1 : d0;
      const x = v.pos.x + ax * dd, z = v.pos.z + az * dd;
      const g = heightAt(x, z, v.pos.y);
      if (Math.abs(g - (v.pos.y - v.half.h)) < 1.5) { player.leaveRide(x, g, z); st.driving = null; return; }
    }
    player.leaveRide(v.pos.x + sx * d0, v.pos.y + 1, v.pos.z + sz * d0);
    st.driving = null;
  }

  return {
    // Runs in the fixed physics step, before the player.
    update(dt, input) {
      const want = input.consumeDrive?.();
      const pp = player.position;
      st.near = null;
      if (!st.driving && !player.state.disabled && player.state.mode === 'ground') {
        let best = ENTER_RANGE;
        for (const v of list) {
          if (v.away) continue;
          const d = Math.hypot(pp.x - v.pos.x, pp.z - v.pos.z) - v.half.len * 0.5;
          if (d < best) { best = d; st.near = v; }
        }
      }
      if (want) {
        if (st.driving) exit(st.driving);
        else if (st.near) { st.driving = st.near; st.driving.vy = 0; }
      }
      if (st.driving && player.state.disabled) exit(st.driving);
      for (const v of list) {
        if (v.away) continue;
        if (v === st.driving) drive(v, dt, input.state);
        else v.speed -= Math.sign(v.speed) * Math.min(Math.abs(v.speed), 8 * dt);
        fwd.set(Math.sin(v.heading), 0, Math.cos(v.heading));
        if (v === st.driving || Math.abs(v.speed) > 0.01 || v.vy < -1.5) move(v, dt);
        tilt(v, dt);
        place(v);
      }
      if (st.driving) seatPlayer(st.driving);
      // Engine: idles low, rises in pitch and volume with speed and throttle.
      for (const v of list) {
        v.bumpT = (v.bumpT ?? 0) - dt;
        if (v === st.driving) {
          v.engine ??= sound.loop(v.kind);
          const f = Math.min(1, Math.abs(v.speed) / v.T.maxSpeed);
          const th = Math.abs(input.state.moveY ?? 0) > 0.1 ? 1 : 0;
          v.engine.set(0.28 + f * 0.3 + th * 0.08, (v.kind === 'bike' ? 0.8 : 0.6) + f * 1.3 + th * 0.12);
        } else if (v.engine) { v.engine.stop(); v.engine = null; }
      }
    },
    stage,
    leave() { if (st.driving) exit(st.driving); },
    get driving() { return st.driving; },
    get near() { return st.near; },
    list,
  };
}
