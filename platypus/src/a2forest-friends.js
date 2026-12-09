// a2forest-friends.js - the forest friends of "ALONE IN THE FOREST" (AREA2.md Part C level 18, beat 3) and their traps.
//   createForestFriends(ctx, world) -> friends   (shared key "a2friends")
//   - PEBBLE the otter: pinned under a fallen log by the stream (Tail Slap the log 3 times, it rolls off).
//   - SKY the bluebird: caught in a thorn cage held by 3 vines (Sting each glowing knot).
//   - the BABY platypus: lost, crying in a hollow stump at night (Comfort it).
//   - MOSS the shy platypus: watches from the ferns at the camp (bring berries).
// Helped friends follow you along your trail (a breadcrumb chain, so they walk where you walked); the bird flutters by
// your shoulder. Modes: "trapped" | "idle" | "follow" | "goto" | "sit" | "cheer" | "hide" | "sleep" | "perch".
// The two platypuses are one createPlatypusCrowd draw call. No per-frame allocations.

import { createPlatypusCrowd } from "./platypus.js";
import { clamp, lerp, TAU, angDiff, lumpify, createMerger, mat4, mulberry } from "./kit3.js";

const PI = Math.PI;

export function createForestFriends(ctx, world) {
  const THREE = ctx.THREE, player = ctx.player;
  const group = new THREE.Group(); group.name = "a2friends";
  const cA = new THREE.Color(), cB = new THREE.Color();
  const lam = new THREE.MeshLambertMaterial({ vertexColors: true });
  function vfx(name, a, b, c, d, e, f) { const o = ctx.fx, fn = o && o[name]; return typeof fn === "function" ? fn.call(o, a, b, c, d, e, f) : undefined; }
  const gy = (x, z) => { const h = world.heightAt(x, z), w = world.waterAt(x, z) - 0.1; return h > w ? h : w; };

  // ------------------------------------------------------------------------------------------ the otter
  const otterGeo = (() => {
    const mg = createMerger(THREE, []);
    const fur = (x, y) => cA.set(0x4a2e1c).lerp(cB.set(0x6a4630), clamp(y * 3, 0, 1)).getHex();
    mg.add(new THREE.CapsuleGeometry(0.13, 0.42, 6, 12).rotateX(PI / 2), mat4(THREE, 0, 0.17, 0), fur);
    mg.add(new THREE.SphereGeometry(1, 12, 8), mat4(THREE, 0, 0.13, 0.12, 0, 0, 0, 0.1, 0.07, 0.2), 0xd8c0a0);       // pale chest
    mg.add(new THREE.SphereGeometry(1, 14, 10), mat4(THREE, 0, 0.27, 0.36, 0, 0, 0, 0.11, 0.1, 0.12), fur);          // head
    mg.add(new THREE.SphereGeometry(1, 12, 8), mat4(THREE, 0, 0.24, 0.45, 0, 0, 0, 0.075, 0.06, 0.06), 0xd8c0a0);    // muzzle
    mg.add(new THREE.SphereGeometry(0.022, 8, 6), mat4(THREE, 0, 0.27, 0.51), 0x140c08);                              // nose
    for (const s of [-1, 1]) {
      mg.add(new THREE.SphereGeometry(0.018, 8, 6), mat4(THREE, s * 0.05, 0.31, 0.45), 0x0a0605);                    // eyes
      mg.add(new THREE.SphereGeometry(0.028, 8, 6), mat4(THREE, s * 0.085, 0.355, 0.33, 0, 0, 0, 1, 1, 0.6), 0x3a2418); // ears
      for (const k of [-1, 1]) mg.add(new THREE.CylinderGeometry(0.003, 0.003, 0.12, 3), mat4(THREE, s * 0.1, 0.24 + k * 0.01, 0.46, 0, 0, s * (PI / 2 - 0.15 * k)), 0xf0e8dc);
      mg.add(new THREE.CylinderGeometry(0.035, 0.03, 0.12, 6), mat4(THREE, s * 0.09, 0.06, 0.18), 0x3a2418);      // front legs
      mg.add(new THREE.CylinderGeometry(0.04, 0.035, 0.12, 6), mat4(THREE, s * 0.09, 0.06, -0.18), 0x3a2418);     // back legs
    }
    return mg.build();
  })();
  const otterTailGeo = new THREE.ConeGeometry(0.07, 0.42, 8).rotateX(-PI / 2).translate(0, 0, -0.21);
  { const p = otterTailGeo.attributes.position, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { c[i * 3] = 0.28; c[i * 3 + 1] = 0.17; c[i * 3 + 2] = 0.1; } otterTailGeo.setAttribute("color", new THREE.BufferAttribute(c, 3)); }
  const otterG = new THREE.Group(); otterG.name = "otter";
  const otterBody = new THREE.Mesh(otterGeo, lam); otterBody.castShadow = true;
  const otterTail = new THREE.Mesh(otterTailGeo, lam); otterTail.position.set(0, 0.14, -0.3); otterTail.castShadow = true;
  otterBody.add(otterTail);
  otterG.add(otterBody);
  otterG.scale.setScalar(1.25);

  // ------------------------------------------------------------------------------------------ the bluebird
  const birdGeo = (() => {
    const mg = createMerger(THREE, []);
    mg.add(new THREE.SphereGeometry(1, 12, 10), mat4(THREE, 0, 0, 0, 0, 0, 0, 0.07, 0.065, 0.1), (x, y, z) => (y < -0.005 && z > -0.03 ? 0xf08a3a : 0x3a6ad8));
    mg.add(new THREE.SphereGeometry(1, 10, 8), mat4(THREE, 0, 0.05, 0.08, 0, 0, 0, 0.05, 0.05, 0.05), 0x3a6ad8);
    mg.add(new THREE.ConeGeometry(0.014, 0.05, 5).rotateX(PI / 2), mat4(THREE, 0, 0.045, 0.14), 0xf0c040);
    for (const s of [-1, 1]) mg.add(new THREE.SphereGeometry(0.009, 6, 4), mat4(THREE, s * 0.03, 0.06, 0.115), 0x080808);
    mg.add(new THREE.ConeGeometry(0.04, 0.1, 4).rotateX(-PI / 2), mat4(THREE, 0, 0.01, -0.12, 0, 0, 0, 1, 0.3, 1), 0x2a4ab0);
    return mg.build();
  })();
  const wingShape = new THREE.Shape(); wingShape.moveTo(0, 0.04); wingShape.quadraticCurveTo(0.12, 0.05, 0.17, -0.02); wingShape.quadraticCurveTo(0.08, -0.06, 0, -0.04);
  const wingGeo = new THREE.ShapeGeometry(wingShape, 4).rotateX(-PI / 2);
  { const p = wingGeo.attributes.position, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { c[i * 3] = 0.16; c[i * 3 + 1] = 0.3; c[i * 3 + 2] = 0.75; } wingGeo.setAttribute("color", new THREE.BufferAttribute(c, 3)); }
  const lamD = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const birdG = new THREE.Group(); birdG.name = "bluebird";
  const birdBody = new THREE.Mesh(birdGeo, lam);
  const wingL = new THREE.Mesh(wingGeo, lamD), wingR = new THREE.Mesh(wingGeo, lamD);
  wingL.position.set(0.05, 0.02, 0.01); wingR.position.set(-0.05, 0.02, 0.01); wingR.rotation.y = PI;
  birdG.add(birdBody, wingL, wingR);
  birdG.scale.setScalar(2.2);

  // ------------------------------------------------------------------------------------------ the two platypuses
  const pups = createPlatypusCrowd(THREE, 2, { castShadow: true });
  pups.group.name = "a2pups";

  // ------------------------------------------------------------------------------------------ the traps
  const logGeo = (() => {
    const mg = createMerger(THREE, []);
    mg.add(lumpify(THREE, new THREE.CylinderGeometry(0.32, 0.36, 2.6, 12, 4).rotateZ(PI / 2), 0.04, 3, 2), null, (x, y) => (y > 0.18 ? 0x5a7a30 : 0x4a3626));
    for (const s of [-1, 1]) mg.add(new THREE.CircleGeometry(0.33, 12).rotateY(s * PI / 2), mat4(THREE, s * 1.3, 0, 0), 0xa88a62);
    mg.add(new THREE.CylinderGeometry(0.05, 0.08, 0.5, 5), mat4(THREE, 0.5, 0.3, 0.1, 0.4, 0, -0.6), 0x4a3626);
    return mg.build();
  })();
  const log = new THREE.Mesh(logGeo, lam); log.castShadow = true; log.name = "otterLog";
  const cageGeo = (() => {
    const mg = createMerger(THREE, []);
    const Rc = mulberry(8);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * TAU, pts = [];
      for (let i = 0; i <= 6; i++) { const t = i / 6, r = 0.75 * Math.sin(PI * 0.5 * (1 - t) + 0.2) + 0.05; pts.push(new THREE.Vector3(Math.sin(a + t * 1.2) * r, t * 1.2, Math.cos(a + t * 1.2) * r)); }
      mg.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 10, 0.035, 5, false), null, 0x3a2a1a);
    }
    for (let i = 0; i < 40; i++) {
      const a = Rc() * TAU, t = Rc(), r = 0.75 * Math.sin(PI * 0.5 * (1 - t) + 0.2) + 0.05;
      mg.add(new THREE.ConeGeometry(0.02, 0.12, 4), mat4(THREE, Math.sin(a) * r, t * 1.2, Math.cos(a) * r, 0, a, PI / 2), 0xc8402a);
      if (i % 3 === 0) mg.add(new THREE.IcosahedronGeometry(0.06, 0), mat4(THREE, Math.sin(a) * r, t * 1.2, Math.cos(a) * r, 0, 0, 0, 1.4, 0.5, 1), 0x3e6a26);
    }
    return mg.build();
  })();
  const cage = new THREE.Mesh(cageGeo, lam); cage.castShadow = true; cage.name = "birdCage";
  const knotGeo = lumpify(THREE, new THREE.IcosahedronGeometry(0.13, 1), 0.3, 8, 4);
  const knotMat = new THREE.MeshLambertMaterial({ color: 0xff6a3a, emissive: 0x7a1a08 });
  const knots = new THREE.InstancedMesh(knotGeo, knotMat, 3); knots.name = "cageKnots";
  const stumpGeo = (() => {
    const mg = createMerger(THREE, []);
    const outer = new THREE.CylinderGeometry(0.62, 0.8, 1.1, 14, 3, true); lumpify(THREE, outer, 0.04, 3, 6);
    mg.add(outer, mat4(THREE, 0, 0.55, 0), (x, y) => (y > 0.85 ? 0x4e6a2a : 0x3e2e20));
    const inner = new THREE.CylinderGeometry(0.48, 0.5, 1.1, 14, 1, true).scale(-1, 1, 1);
    mg.add(inner, mat4(THREE, 0, 0.55, 0), 0x1e140c);
    mg.add(new THREE.RingGeometry(0.48, 0.62, 14).rotateX(-PI / 2), mat4(THREE, 0, 1.1, 0), 0x8a6a48);
    for (let k = 0; k < 5; k++) { const a = k * 1.25; mg.add(new THREE.ConeGeometry(0.16, 0.6, 5), mat4(THREE, Math.sin(a) * 0.75, 0.15, Math.cos(a) * 0.75, Math.cos(a) * 1.2, 0, -Math.sin(a) * 1.2), 0x3e2e20); }
    return mg.build();
  })();
  const stump = new THREE.Mesh(stumpGeo, lam); stump.castShadow = true; stump.name = "babyStump";
  group.add(otterG, birdG, pups.group, log, cage, knots, stump);

  // ------------------------------------------------------------------------------------------ places
  const P = world.P;
  const LOG = { x: world.streamX(P.otter.z) - 2.6, z: P.otter.z + 0.6, yaw: 0.4 };
  const CAGE = { x: P.bird.x - 1.8, z: P.bird.z + 1.0 };
  const STUMP = { x: P.baby.x + 2.2, z: P.baby.z + 0.8 };
  const KNOTS = [0, 1, 2].map((i) => { const a = i * 2.1 + 0.5; return { x: CAGE.x + Math.sin(a) * 0.62, y: 0.0, z: CAGE.z + Math.cos(a) * 0.62, a, cut: false }; });

  // ------------------------------------------------------------------------------------------ actors
  function actor(name, kind) { return { name, kind, x: 0, y: 0, z: 0, yaw: 0, mode: "idle", t: 0, tx: 0, tz: 0, ty: 0, joined: false, visible: false, slot: 0, emoteT: 0, emote: "", spd: 0, ph: Math.random() * 10 }; }
  const otter = actor("otter", "otter"), bird = actor("bird", "bird"), baby = actor("baby", "pup"), shy = actor("shy", "pup");
  baby.pup = 0; shy.pup = 1;
  const PUPS = [baby, shy];
  const all = [otter, bird, baby, shy];
  const F = {
    group, otter, bird, baby, shy, all, LOG, CAGE, STUMP, KNOTS,
    log: { hits: 0, k: 0, roll: 0, gone: false },
    cageK: 1, stumpOn: false,
    update, reset, place, setMode, followers, trapState,
    // the bird dives at a point (the beast's eyes), then comes back
    dive(x, y, z, then) { bird.mode = "dive"; bird.tx = x; bird.ty = y; bird.tz = z; bird.t = 0; diveThen = then || null; },
    emote(a, what) { a.emote = what; a.emoteT = 1.2; },
  };
  let diveThen = null;
  function place(a, x, z, yaw) { a.x = x; a.z = z; a.y = gy(x, z); a.yaw = yaw || 0; a.visible = true; }
  function setMode(a, mode, o) {
    a.mode = mode; a.t = 0;
    if (o) { if (o.x !== undefined) { a.tx = o.x; a.tz = o.z; } if (o.yaw !== undefined) a.fyaw = o.yaw; if (o.y !== undefined) a.ty = o.y; }
    if (mode === "follow") a.joined = true;
  }
  function trapState() { return { log: F.log.hits, cut: KNOTS.filter((k) => k.cut).length, cage: F.cageK }; }
  function followers() { let n = 0; for (const a of all) if (a.joined) n++; return n; }

  // ------------------------------------------------------------------------------------------ the breadcrumb trail
  const TR = 256, trX = new Float32Array(TR), trZ = new Float32Array(TR);
  let trHead = 0, trN = 0;
  function trailPush(x, z) { trHead = (trHead + 1) % TR; trX[trHead] = x; trZ[trHead] = z; if (trN < TR) trN++; }
  function trailReset() { trN = 0; trailPush(player.x, player.z); }
  const tp = { x: 0, z: 0 };
  // the point `dist` metres back along the trail
  function trailAt(dist, out) {
    let acc = 0, i = trHead, px = player.x, pz = player.z;
    for (let k = 0; k < trN; k++) {
      const x = trX[i], z = trZ[i], d = Math.hypot(x - px, z - pz);
      if (acc + d >= dist) { const f = (dist - acc) / (d || 1); out.x = px + (x - px) * f; out.z = pz + (z - pz) * f; return out; }
      acc += d; px = x; pz = z; i = (i - 1 + TR) % TR;
    }
    out.x = px; out.z = pz; return out;
  }
  function reset() {
    for (const a of all) { a.mode = "idle"; a.joined = false; a.visible = false; a.emoteT = 0; }
    F.log.hits = 0; F.log.k = 0; F.log.roll = 0; F.log.gone = false;
    for (const k of KNOTS) k.cut = false;
    F.cageK = 1; F.stumpOn = true; diveThen = null;
    trailReset();
    pose();
  }

  // ------------------------------------------------------------------------------------------ per frame
  const v = new THREE.Vector3(), tm = new THREE.Matrix4(), tq = new THREE.Quaternion(), ts = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  function moveTo(a, tx, tz, speed, stop, dt) {
    const dx = tx - a.x, dz = tz - a.z, d = Math.hypot(dx, dz);
    if (d <= stop) { a.spd = 0; return true; }
    const sp = Math.min(speed, d * 3);
    a.x += (dx / d) * sp * dt; a.z += (dz / d) * sp * dt; a.spd = sp;
    a.yaw += clamp(angDiff(Math.atan2(dx, dz), a.yaw), -8 * dt, 8 * dt);
    return false;
  }
  function update(dt, time) {
    // the trail
    const hx = trX[trHead], hz = trZ[trHead];
    if (trN === 0 || Math.hypot(player.x - hx, player.z - hz) > 0.3) trailPush(player.x, player.z);
    let slot = 0;
    for (const a of all) {
      a.t += dt; a.ph += dt;
      if (a.emoteT > 0) a.emoteT -= dt;
      if (!a.visible) continue;
      if (a.kind === "bird") { updateBird(a, dt); continue; }
      switch (a.mode) {
        case "follow": {
          slot++;
          trailAt(0.9 + slot * 0.95, tp);
          { const sd = (slot % 2 ? 1 : -1) * 0.95, yw = player.yaw; tp.x += Math.cos(yw) * sd; tp.z -= Math.sin(yw) * sd; }   // off to one side: out of the camera line
          const far = Math.hypot(tp.x - a.x, tp.z - a.z);
          if (far > 14) { a.x = tp.x; a.z = tp.z; }   // left behind (a teleport): catch up at once
          moveTo(a, tp.x, tp.z, Math.max(1.2, player.speed * 1.08 + (far > 2 ? 1.5 : 0)), 0.15, dt);
          break;
        }
        case "goto": if (moveTo(a, a.tx, a.tz, 2.4, 0.1, dt) && a.fyaw !== undefined) a.yaw += angDiff(a.fyaw, a.yaw) * Math.min(1, dt * 5); break;
        case "trapped": case "hide": case "sleep": case "sit": case "idle": case "cheer": a.spd = 0; if (a.fyaw !== undefined && a.mode !== "trapped") a.yaw += angDiff(a.fyaw, a.yaw) * Math.min(1, dt * 4); break;
      }
      if (a.mode !== "trapped" && a.mode !== "hide") world.confine(a, 0.2);
      a.y = gy(a.x, a.z);
    }
    pose(time || 0);
  }
  function updateBird(a, dt) {
    const g = gy(player.x, player.z);
    switch (a.mode) {
      case "trapped": a.y = gy(a.x, a.z) + 0.25 + Math.abs(Math.sin(a.t * 9)) * 0.05 * (Math.sin(a.t * 0.7) > 0.3 ? 1 : 0); a.spd = Math.sin(a.t * 0.7) > 0.3 ? 1 : 0; break;
      case "follow": {
        const side = player.yaw + 1.3, tx = player.x + Math.sin(side) * 0.9 + Math.sin(a.t * 0.9) * 0.4, tz = player.z + Math.cos(side) * 0.9 + Math.cos(a.t * 0.7) * 0.4, ty = g + 1.3 + Math.sin(a.t * 1.6) * 0.2;
        const dx = tx - a.x, dz = tz - a.z, d = Math.hypot(dx, dz);
        if (d > 20) { a.x = tx; a.z = tz; a.y = ty; }
        const k = Math.min(1, dt * 2.5);
        a.x += dx * k; a.z += dz * k; a.y += (ty - a.y) * k;
        a.yaw += angDiff(d > 0.2 ? Math.atan2(dx, dz) : player.yaw, a.yaw) * Math.min(1, dt * 4);
        a.spd = 1; a.joined = true;
        break;
      }
      case "perch": { const k = Math.min(1, dt * 3); a.x += (a.tx - a.x) * k; a.z += (a.tz - a.z) * k; a.y += (a.ty - a.y) * k; a.spd = Math.hypot(a.tx - a.x, a.tz - a.z) > 0.1 ? 1 : 0; if (a.fyaw !== undefined) a.yaw += angDiff(a.fyaw, a.yaw) * Math.min(1, dt * 4); break; }
      case "dive": {
        const dx = a.tx - a.x, dy = a.ty - a.y, dz = a.tz - a.z, d = Math.hypot(dx, dy, dz);
        const sp = 9 * dt;
        if (d > sp) { a.x += (dx / d) * sp; a.y += (dy / d) * sp; a.z += (dz / d) * sp; a.yaw = Math.atan2(dx, dz); }
        a.spd = 1;
        if (d <= sp || a.t > 2.5) {
          vfx("sparkle", v.set(a.tx, a.ty, a.tz), 0x9ac8ff, 10);
          const f = diveThen; diveThen = null;
          a.mode = "follow"; a.t = 0;
          if (f) f();
        }
        break;
      }
      case "cheer": a.y = (a.ty || g + 1.2) + Math.abs(Math.sin(a.t * 6)) * 0.3; a.spd = 1; break;
      default: a.spd = 0;
    }
  }
  function pose(time) {
    const t = time || 0;
    // otter: waddle-bob, tail swish
    otterG.visible = otter.visible;
    if (otter.visible) {
      const mv = otter.spd > 0.1, w = otter.ph * (mv ? 12 : 2);
      otterG.position.set(otter.x, otter.y + (mv ? Math.abs(Math.sin(w)) * 0.04 : 0), otter.z);
      otterG.rotation.set(otter.mode === "sit" ? -0.6 : 0, otter.yaw, mv ? Math.sin(w) * 0.08 : otter.mode === "trapped" ? Math.sin(otter.t * 7) * 0.05 : 0);
      otterTail.rotation.set(otter.mode === "sit" ? 0.5 : 0, Math.sin(w * 0.5) * (mv ? 0.5 : 0.25), 0);
      if (otter.emoteT > 0) otterG.position.y += Math.abs(Math.sin(otter.emoteT * 9)) * 0.25;
      if (otter.mode === "cheer") otterG.position.y += Math.abs(Math.sin(otter.t * 8)) * 0.22;
    }
    birdG.visible = bird.visible;
    if (bird.visible) {
      birdG.position.set(bird.x, bird.y, bird.z);
      birdG.rotation.set(0, bird.yaw, 0);
      const flap = bird.spd > 0 ? Math.sin(bird.ph * 28) * 0.9 : 0.15;
      wingL.rotation.z = flap; wingR.rotation.z = -flap;
    }
    // the pups
    for (const a of PUPS) {
      if (!a.visible) { pups.hide(a.pup); continue; }
      const sc = a === baby ? 0.55 : 0.92;
      pups.set(a.pup, a.x, a.y, a.z, a.yaw, sc, a === baby ? 0x8a6a4e : 0x6e5440);
      const an = a.spd > 1.8 ? "run" : a.spd > 0.15 ? "walk" : a.mode === "sit" ? "sit" : a.mode === "sleep" ? "sleep" : a.mode === "cheer" || a.emoteT > 0 ? "cheer" : a.mode === "hide" ? "down" : "idle";
      pups.anim(a.pup, an);
      pups.fade(a.pup, a.mode === "hide" && a === shy ? 0.55 : 1);
    }
    pups.update(0.016, t); pups.commit();
    // the log
    log.visible = !F.log.gone || F.log.roll < 3;
    if (log.visible) {
      const k = F.log.roll;
      const off = Math.max(0, k - 2) * 1.1;
      log.position.set(LOG.x + Math.cos(LOG.yaw) * 0 + Math.sin(LOG.yaw + PI / 2) * 0 + off * Math.sin(LOG.yaw - PI / 2), gy(LOG.x, LOG.z) + 0.3, LOG.z + off * Math.cos(LOG.yaw - PI / 2));
      log.rotation.set(-k * 0.8, LOG.yaw, 0, "YXZ");
    }
    // the cage
    cage.visible = F.cageK > 0.01;
    if (cage.visible) { cage.position.set(CAGE.x, gy(CAGE.x, CAGE.z) - (1 - F.cageK) * 1.2, CAGE.z); cage.scale.set(1, F.cageK, 1); }
    let kn = 0;
    for (const k of KNOTS) {
      if (k.cut || F.cageK < 1) continue;
      const pulse = 1 + Math.sin(t * 5 + k.a) * 0.12;
      tm.compose(v.set(k.x, gy(k.x, k.z) + 0.45, k.z), tq.setFromAxisAngle(UP, k.a), ts.set(pulse, pulse, pulse));
      knots.setMatrixAt(kn++, tm);
    }
    knots.count = kn; knots.visible = kn > 0; knots.instanceMatrix.needsUpdate = true;
    stump.visible = F.stumpOn;
    if (stump.visible) stump.position.set(STUMP.x, gy(STUMP.x, STUMP.z) - 0.05, STUMP.z);
  }
  F.trailReset = trailReset;
  reset();
  return F;
}
