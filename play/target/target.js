// Bellkeeper. The pose is in metres, +Y upright, with +Z toward the fighter.
// Contact centres are local to each named glTF pivot. No loaders or global clock.
const CONTACTS = [
  ['Head',  'head',  [ 0.000, 0.206, 0.026], 0.142],
  ['Head',  'head',  [ 0.000, 0.100, 0.059], 0.121],
  ['Head',  'head',  [-0.117, 0.170, 0.011], 0.067],
  ['Head',  'head',  [ 0.117, 0.170, 0.011], 0.067],
  ['Torso', 'torso', [ 0.000, 0.851, 0.026], 0.176],
  ['Torso', 'torso', [ 0.000, 0.714, 0.029], 0.171],
  ['Torso', 'torso', [-0.179, 0.856, 0.021], 0.109],
  ['Torso', 'torso', [ 0.179, 0.856, 0.021], 0.109],
  ['Torso', 'torso', [ 0.000, 0.555, 0.015], 0.148],
  ['Torso', 'torso', [ 0.000, 0.450, 0.011], 0.118]
];

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const angle = a => Math.atan2(Math.sin(a), Math.cos(a));
const limit = (x, cap) => cap * Math.tanh(x / cap);

// Exact underdamped oscillator for a velocity impulse. Each frame steps the
// analytic response. Its phase and decay are independent of the display rate.
function spring(omega, damping) {
  let x = 0, v = 0;
  const drag = damping * omega;
  const damped = Math.sqrt(omega * omega - drag * drag);
  const peakTime = Math.atan2(damped, drag) / damped;
  const velocityPerUnit = omega * Math.exp(drag * peakTime);
  return {
    push(magnitude) { v += velocityPerUnit * magnitude; },
    clear() { x = v = 0; },
    tick(dt) {
      if (!x && !v) return 0;
      const fade = Math.exp(-drag * dt);
      const c = Math.cos(damped * dt);
      const s = Math.sin(damped * dt) / damped;
      const next = fade * ((c + drag * s) * x + s * v);
      v = fade * ((c - drag * s) * v - omega * omega * s * x);
      x = next;
      if (Math.abs(x) < 1e-7 && Math.abs(v) < 1e-6) x = v = 0;
      return x;
    }
  };
}

// The four strips of a tie share a moving spine. Rotate successive segments
// about the previous centre, preserving their lengths as the cloth lifts.
// Only these 440 vertices and normals change. The knot stays fixed to the helm.
function ribbonMotion(THREE, head) {
  const ties = head.userData.streamers;
  const source = head.geometry?.attributes;
  if (!ties?.length || !source?.position || !source.normal) return null;
  const pos = source.position, norm = source.normal;
  if (pos.isInterleavedBufferAttribute || norm.isInterleavedBufferAttribute) return null;
  const first = ties[0].first;
  const last = Math.max(...ties.map(t => t.first + t.stride * t.rows * t.layers));
  if (first < 0 || last > pos.count) return null;

  // A second target cloned from the loaded model may turn and recoil separately.
  head.geometry = head.geometry.clone();
  const {position, normal} = head.geometry.attributes;
  position.setUsage(THREE.DynamicDrawUsage);
  normal.setUsage(THREE.DynamicDrawUsage);
  const L = spring(15.2, .28), H = spring(16.3, .29);
  const rest = new THREE.Vector3(), live = new THREE.Vector3(), previous = new THREE.Vector3();
  const v = new THREE.Vector3(), rotation = new THREE.Matrix3();
  let time = 0;
  function upload(attribute) {
    attribute.clearUpdateRanges();
    attribute.addUpdateRange(first * 3, (last - first) * 3);
    attribute.needsUpdate = true;
  }
  return {
    hit(side, lift) { L.push(side); H.push(lift); },
    clear() { time = 0; L.clear(); H.clear(); },
    step(dt, yaw, speed) {
      time += dt;
      const wind = 1 - Math.exp(-time * 9);
      const side = limit(L.tick(dt) - speed * .074, .57);
      const lift = limit(H.tick(dt), .56);
      const breeze = .066 * Math.cos(yaw) + .06 * Math.sin(time * 3.05);

      for (let index = 0; index < ties.length; index++) {
        const {first, stride, rows, layers} = ties[index];
        const middle = first + (stride >> 1);
        previous.fromBufferAttribute(pos, middle);
        live.copy(previous);
        for (let i = 1; i < rows; i++) {
          const u = (i - 1) / (rows - 2);
          const flex = u * (2 - u);
          const phase = 7.05 * time - 3.86 * u + index * 1.7;
          const pitch = flex * (lift + wind * (.127 * Math.sin(phase) + .069 * Math.cos(phase * 1.76)));
          const bend = flex * (side + wind * (breeze + .122 * Math.cos(phase * .76)));
          const x = Math.cos(pitch), a = Math.sin(pitch), y = Math.cos(bend), b = Math.sin(bend);
          rotation.set(y, b*a, b*x, 0, x, -a, -b, y*a, y*x);
          rest.fromBufferAttribute(pos, middle + i * stride);
          live.add(v.subVectors(rest, previous).applyMatrix3(rotation));
          previous.copy(rest);
          for (let layer = 0; layer < layers; layer++) {
            const start = first + stride * (i + layer * rows);
            for (let k = start; k < start + stride; k++) {
              v.fromBufferAttribute(pos, k).sub(rest).applyMatrix3(rotation).add(live);
              position.setXYZ(k, v.x, v.y, v.z);
              v.fromBufferAttribute(norm, k).applyMatrix3(rotation);
              normal.setXYZ(k, v.x, v.y, v.z);
            }
          }
        }
      }
      upload(position);
      upload(normal);
    }
  };
}

/**
 * Use the GLTF scene or its Target root. update(dt, radians) takes seconds and
 * a desired local +Y heading. hit(...) takes two world-space THREE.Vector3s
 * and an impulse in [0,1]. The incoming direction points into the target.
 * For collision, transform each zone.center with zone.node.localToWorld().
 */
export function setupTarget(THREE, model) {
  const root = model.getObjectByName('Target') || model;
  const torso = root.getObjectByName('Torso');
  const head = root.getObjectByName('Head');
  const base = root.getObjectByName('Base');
  if (!base || !torso || !head || head.parent !== torso) {
    throw new Error('Bellkeeper requires the Target.glb Base, Torso and Head pivots.');
  }
  const streamers = ribbonMotion(THREE, head);
  const zones = CONTACTS.map(([name, tag, center, radius]) => ({
    node: name === 'Head' ? head : torso, tag, center: center.slice(), radius
  }));
  const up = new THREE.Vector3(0, 1, 0);
  const axis = new THREE.Vector3();
  const p = new THREE.Vector3();
  const pos = new THREE.Vector3();
  const local = new THREE.Vector3();
  const d = new THREE.Vector3();
  const inv = new THREE.Quaternion();
  const turn = new THREE.Quaternion();
  const qWorld = new THREE.Quaternion();
  const torsoRest = torso.position.clone();
  const headRest = head.position.clone();
  const bodyX = spring(18.4, .315), bodyZ = spring(18.4, .315);
  const twist = spring(22.1, .331), drop = spring(24, .45);
  const chinX = spring(29.4, .315), chinZ = spring(29.4, .315);
  const jaw = spring(33.1, .351), neck = spring(32, .44);
  const all = [bodyX, bodyZ, twist, drop, chinX, chinZ, jaw, neck];
  let facing = 0, yawSpeed = 0, started = false;

  function tilt(out, x, z, cap) {
    const len = Math.hypot(x, z);
    if (len < 1e-9) return out.identity();
    return out.setFromAxisAngle(axis.set(z / len, 0, -x / len), limit(len, cap));
  }

  function update(dt, radians) {
    dt = Number.isFinite(dt) ? clamp(dt, 0, 2) : 0;
    if (Number.isFinite(radians)) {
      if (!started) { facing = radians; started = true; }
      // Critically damped turntable, with a physical top speed. The cast foot
      // stays in the same place even as the fighter circles behind the guard.
      const steps = Math.max(1, Math.ceil(dt * 90));
      const h = dt / steps;
      const gain = 12.2;
      const fade = Math.exp(-gain * h);
      for (let i = 0; i < steps; i++) {
        const dist = angle(radians - facing);
        const closing = gain * dist - yawSpeed;
        const next = dist - fade * (dist + closing * h);
        yawSpeed = clamp(fade * (yawSpeed + gain * closing * h), -4.65, 4.65);
        facing = angle(facing + clamp(next, -4.65 * h, 4.65 * h));
      }
    }
    const yaw = facing + limit(twist.tick(dt), .38);
    tilt(torso.quaternion, bodyX.tick(dt), bodyZ.tick(dt), .225);
    torso.quaternion.multiply(turn.setFromAxisAngle(up, yaw));
    torso.position.copy(torsoRest);
    torso.position.y += limit(drop.tick(dt), .014);
    // Convert the independently sprung head motion into the current heading
    // so a glancing hit continues to travel along the incoming world vector.
    const wx = chinX.tick(dt), wz = chinZ.tick(dt);
    const c = Math.cos(yaw), s = Math.sin(yaw);
    tilt(head.quaternion, wx * c - wz * s, wx * s + wz * c, .391);
    head.quaternion.multiply(turn.setFromAxisAngle(up, limit(jaw.tick(dt), .51)));
    head.position.copy(headRest);
    head.position.y += limit(neck.tick(dt), .010);
    streamers?.step(dt, yaw, yawSpeed);
    root.updateWorldMatrix(true, true);
  }

  function hit(locationWorld, directionWorld, power = 1) {
    const strength = clamp(Number.isFinite(power) ? power : 0, 0, 1);
    if (!strength) return;
    root.updateWorldMatrix(true, true);
    root.getWorldQuaternion(qWorld);
    inv.copy(qWorld).invert();
    d.copy(directionWorld).applyQuaternion(inv);
    if (d.lengthSq() < 1e-10) d.set(-Math.sin(facing), 0, -Math.cos(facing));
    d.normalize();
    local.copy(locationWorld);
    root.worldToLocal(local);
    let best = Infinity, which = null;
    for (const zone of zones) {
      p.fromArray(zone.center).applyMatrix4(zone.node.matrixWorld);
      root.worldToLocal(p);
      const gap = p.distanceTo(local) - zone.radius;
      if (gap < best) { which = zone; best = gap; }
    }
    const high = which.tag === 'head';
    pos.set(0, high ? .151 : .781, high ? .030 : .017);
    which.node.localToWorld(pos);
    root.worldToLocal(pos);
    const lateral = clamp(((local.z - pos.z) * d.x - (local.x - pos.x) * d.z) / (high ? .144 : .191), -1, 1);
    const leverage = clamp((local.y - .39) / .80, .42, 1.43);
    const energy = strength * (.76 + .24 * strength);
    const shove = energy * leverage * (high ? .072 : .148);
    const rearX = -Math.sin(facing), rearZ = -Math.cos(facing);
    const dx = d.x + rearX * Math.abs(d.y) * .43;
    const dz = d.z + rearZ * Math.abs(d.y) * .43;
    bodyX.push(dx * shove);
    bodyZ.push(dz * shove);
    twist.push(lateral * energy * (high ? .127 : .258));
    drop.push(energy * (.010 * d.y - .006));
    const snap = energy * (high ? .328 : -.121);
    chinX.push(dx * snap);
    chinZ.push(dz * snap);
    jaw.push(lateral * energy * (high ? .413 : -.119));
    neck.push(energy * (high ? .012 * d.y - .006 : .004));
    const cloth = energy * (high ? 1 : .38);
    const across = -rearZ * d.x + rearX * d.z;
    const into = rearX * d.x + rearZ * d.z;
    streamers?.hit(cloth * (.48 * across - .27 * lateral), cloth * (.50 * into - .29 * d.y));
    return which.tag;
  }

  function reset(radians = 0) {
    for (const s of all) s.clear();
    streamers?.clear();
    facing = angle(radians);
    started = true;
    yawSpeed = 0;
    update(0, facing);
  }
  return {update, hit, zones, reset};
}
