// a2forest-beast.js - THE BRAMBLE BOAR, the big one of "ALONE IN THE FOREST" (AREA2.md Part C level 18, beat 5).
//   createBeast(ctx, world, foes, snd) -> beast   (shared key "a2beast")
// A huge old boar wearing a mantle of living brambles, amber eyes, tusks like branches. Three phases, 6 hits each (2 per opening),
// and it can only be hurt while it is OPEN:
//   phase 1  paws the ground (a red lane) and CHARGES; it crashes into the rocks / the trees / skids at the fire:
//            stuck for a few seconds -> hit it.
//   phase 2  + STOMP: it rears, a circle under it, then a ring of thorns rolls outward (JUMP the ring). After each stomp
//            your bird friend dives at its eyes (emit "birdDive"): it shakes its head, blinded -> hit it.
//   phase 3  faster charges + it calls thornlings; it REARS to roar (emit "rear"): SCREAM back in time and it topples
//            onto its side -> hit it. If you don't, the roar shoves you.
// Defeat (bloodless): it shakes, the brambles fall off, and an ordinary, frightened boar runs off into the dark.
// Hits while it is closed only scratch on the thorns ("clank"). No per-frame allocations.

import { clamp, lerp, TAU, angDiff, lumpify, createMerger, mat4, mulberry } from "./kit3.js";

const PI = Math.PI;
export const BEAST_HITS = 6;   // hits per phase: 2 per opening (then it shakes it off), so 3 openings per phase

export function createBeast(ctx, world, foes, snd) {
  const THREE = ctx.THREE, player = ctx.player;
  function vfx(name, a, b, c, d, e, f) { const o = ctx.fx, fn = o && o[name]; return typeof fn === "function" ? fn.call(o, a, b, c, d, e, f) : undefined; }
  function A(name, a, b) { const o = ctx.audio, f = o && o[name]; return typeof f === "function" ? f.call(o, a, b) : undefined; }
  function S(name, a, b) { const f = snd && snd[name]; return typeof f === "function" ? f.call(snd, a, b) : undefined; }
  const cA = new THREE.Color(), cB = new THREE.Color();
  const grad = (a, b, y0, y1) => (x, y) => cA.set(a).lerp(cB.set(b), clamp((y - y0) / (y1 - y0), 0, 1)).getHex();
  const R = mulberry(0xbea57);
  const rr = (a, b) => a + (b - a) * R();

  // ------------------------------------------------------------------------------------------ the model (unit boar, scaled)
  const SCALE = 2.3;
  const root = new THREE.Group(); root.name = "a2beast";
  const tilt = new THREE.Group(); root.add(tilt);           // rear / pitch / roll pivot at the hips
  tilt.position.set(0, 0, -0.45);
  const lam = new THREE.MeshLambertMaterial({ vertexColors: true });
  const bodyGeo = (() => {
    const mg = createMerger(THREE, []);
    mg.add(lumpify(THREE, new THREE.SphereGeometry(1, 22, 14), 0.06, 2.2, 9), mat4(THREE, 0, 0.66, 0.4, 0, 0, 0, 0.46, 0.5, 0.86), grad(0x2a1c12, 0x4a3222, 0.3, 1.1));
    mg.add(lumpify(THREE, new THREE.SphereGeometry(1, 16, 10), 0.08, 3, 3), mat4(THREE, 0, 0.9, 0.85, 0, 0, 0, 0.38, 0.36, 0.42), grad(0x2a1c12, 0x3a2618, 0.6, 1.2));
    mg.add(new THREE.CylinderGeometry(0.02, 0.035, 0.3, 4), mat4(THREE, 0, 0.75, -0.42, -0.9, 0, 0), 0x22160e);
    return mg.build();
  })();
  const body = new THREE.Mesh(bodyGeo, lam); body.position.set(0, 0, 0.45); body.castShadow = true; tilt.add(body);
  // the bramble mantle (falls off at the end)
  const mantleGeo = (() => {
    const mg = createMerger(THREE, []);
    const Rm = mulberry(5);
    for (let k = 0; k < 9; k++) {
      const pts = [], z0 = -0.35 + k * 0.13;
      for (let i = 0; i <= 8; i++) { const t = i / 8, a = (t - 0.5) * 2.6; pts.push(new THREE.Vector3(Math.sin(a) * 0.52, 0.66 + Math.cos(a) * 0.52 + Math.sin(t * 9 + k) * 0.03, z0 + Math.sin(t * 7 + k * 1.7) * 0.08)); }
      mg.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 14, 0.035 + (k % 3) * 0.008, 5, false), null, 0x3a2a18);
    }
    for (let i = 0; i < 70; i++) {
      const a = (Rm() - 0.5) * 2.4, z = -0.4 + Rm() * 1.2, r = 0.55;
      const x = Math.sin(a) * r, y = 0.66 + Math.cos(a) * r;
      if (i % 3) mg.add(new THREE.ConeGeometry(0.03, 0.18, 4), mat4(THREE, x, y, z, Math.cos(a) * 0.4, 0, -a), (px, py) => (py > y + 0.04 ? 0xe04a2e : 0x5a2a1a));
      else mg.add(lumpify(THREE, new THREE.IcosahedronGeometry(0.08, 0), 0.3, 6, i), mat4(THREE, x, y, z, 0, a, 0, 1.4, 0.6, 1), Rm() < 0.3 ? 0xb83a6a : 0x3e6a26);
    }
    return mg.build();
  })();
  const mantle = new THREE.Mesh(mantleGeo, lam); mantle.castShadow = true; mantle.position.set(0, 0, 0.45); tilt.add(mantle);
  const neck = new THREE.Group(); neck.position.set(0, 0.86, 1.62); tilt.add(neck);
  const headGeo = (() => {
    const mg = createMerger(THREE, []);
    mg.add(lumpify(THREE, new THREE.SphereGeometry(1, 16, 12), 0.05, 3, 4), mat4(THREE, 0, -0.08, 0.22, 0.4, 0, 0, 0.3, 0.32, 0.46), grad(0x2a1c12, 0x4a3424, -0.3, 0.2));
    mg.add(new THREE.CylinderGeometry(0.13, 0.15, 0.14, 14), mat4(THREE, 0, -0.26, 0.64, PI / 2 + 0.35, 0, 0), 0x7a5a52);
    for (const s of [-1, 1]) {
      mg.add(new THREE.SphereGeometry(0.03, 6, 4), mat4(THREE, s * 0.045, -0.29, 0.71), 0x140c0a);
      // tusks like branches
      const pts = [new THREE.Vector3(s * 0.14, -0.27, 0.52), new THREE.Vector3(s * 0.26, -0.18, 0.62), new THREE.Vector3(s * 0.3, 0.02, 0.6)];
      mg.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 6, 0.035, 5, false), null, 0xefe4cc);
      mg.add(new THREE.ConeGeometry(0.04, 0.1, 5), mat4(THREE, s * 0.3, 0.06, 0.6), 0xefe4cc);
      mg.add(new THREE.ConeGeometry(0.09, 0.24, 5), mat4(THREE, s * 0.19, 0.22, 0.05, -0.4, 0, s * 0.5), 0x2a1c12);
    }
    // a crown of thorns between the ears
    for (let i = 0; i < 7; i++) mg.add(new THREE.ConeGeometry(0.025, 0.16, 4), mat4(THREE, (i - 3) * 0.05, 0.2 + Math.abs(i - 3) * -0.01, 0.02, -0.4, 0, (i - 3) * 0.2), 0xc8402a);
    return mg.build();
  })();
  const head = new THREE.Mesh(headGeo, lam); head.castShadow = true; neck.add(head);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffa020, toneMapped: false, fog: false, transparent: true });
  const eyeGeo = new THREE.SphereGeometry(0.055, 10, 8);
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat), eyeR = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.position.set(0.17, -0.02, 0.42); eyeR.position.set(-0.17, -0.02, 0.42);
  head.add(eyeL, eyeR);
  // the glow round each eye: additive, no depth write, stronger the darker it gets (so it reads at night)
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xffa020, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false });
  const glowGeo = new THREE.SphereGeometry(0.095, 10, 8);
  for (const e of [eyeL, eyeR]) { const g = new THREE.Mesh(glowGeo, glowMat); g.renderOrder = 2; e.add(g); }
  const legGeo = new THREE.CylinderGeometry(0.1, 0.075, 0.62, 8, 1).translate(0, -0.31, 0);
  {
    const p = legGeo.attributes.position, c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { const k = p.getY(i) < -0.55 ? 0.12 : 0.24; c[i * 3] = k * 1.2; c[i * 3 + 1] = k * 0.85; c[i * 3 + 2] = k * 0.6; }
    legGeo.setAttribute("color", new THREE.BufferAttribute(c, 3));
  }
  const legs = [];
  const LEGP = [[0.27, 0.6, 1.3], [-0.27, 0.6, 1.3], [0.27, 0.6, 0.35], [-0.27, 0.6, 0.35]];
  for (let i = 0; i < 4; i++) {
    const l = new THREE.Mesh(legGeo, lam); l.castShadow = true;
    l.position.set(LEGP[i][0], LEGP[i][1], LEGP[i][2] - 0.45 + 0.45);
    legs.push(l); tilt.add(l);
  }
  // (legs live in the tilt group with the body offset: body.position.z = 0.45 relative to the hips pivot at -0.45)
  for (const l of legs) l.position.z += 0.0;
  root.scale.setScalar(SCALE);
  root.visible = false;
  // the fallen mantle (a copy dropped on the ground at the end)
  const shed = new THREE.Mesh(mantleGeo, lam); shed.visible = false; shed.castShadow = true;
  const group = new THREE.Group(); group.name = "a2beastGroup";
  group.add(root, shed);

  // ------------------------------------------------------------------------------------------ state
  const arena = { x: 0, z: 0, r: 11 };
  const obstacles = [];   // { x, z, r } the fire, the hut: it skids to a stop there
  const col = { x: 0, z: 0, r: 1.5, on: false };
  const B = {
    group, root, arena, obstacles, col,
    x: 0, z: 0, y: 0, yaw: 0, phase: 0, hits: 0, st: "off", t: 0, on: false,
    onEvent: null,
    stats() { return { st: B.st, phase: B.phase, hits: B.hits, open: B.open }; },
    get open() { return B.st === "stuck" || B.st === "blind" || B.st === "down"; },
    get total() { return B.phase * BEAST_HITS + B.hits; },
    place, start, stop, update, strike, scream, blind, reset, defeat,
    headPos(out) { head.getWorldPosition(out); return out; },
  };
  const v = new THREE.Vector3();
  let dz = -1, lane = 0, rearScreamed = false, ringR = -1, ringHit = false, cyc = 0, walkPh = 0, rearK = 0, headK = 0, rollK = 0, pitchK = 0, flash = 0, fleeT = 0, defeated = false;
  function emit(t, a) { if (B.onEvent) B.onEvent(t, a); }
  function gy(x, z) { return world.heightAt(x, z); }
  let winHits = 0;   // hits landed in this opening: two, then it shakes it off (so each phase needs two openings)
  function setSt(s) { B.st = s; B.t = 0; winHits = 0; }
  function cancel() { if (dz >= 0) { vfx("dangerCancel", dz); dz = -1; } }
  function place(x, z, yaw) { B.x = x; B.z = z; B.yaw = yaw || 0; B.y = gy(x, z); draw(0); }
  function reset() {
    if (lam.transparent) { lam.opacity = 1; lam.transparent = false; lam.depthWrite = true; lam.needsUpdate = true; }
    cancel(); B.on = false; root.visible = false; shed.visible = false; mantle.visible = true; col.on = false;
    B.phase = 0; B.hits = 0; setSt("off"); ringR = -1; defeated = false;
    rearK = headK = rollK = pitchK = 0; root.scale.setScalar(SCALE);
    eyeMat.color.setHex(0xffa020);
  }
  function start(phase) {
    cancel();
    B.on = true; root.visible = true; mantle.visible = true; shed.visible = false; col.on = true; defeated = false;
    B.phase = phase | 0; B.hits = 0; ringR = -1; cyc = 0;
    eyeMat.color.setHex(B.phase >= 2 ? 0xff3a10 : 0xffa020);
    setSt("stalk");
  }
  function stop() { cancel(); setSt("idle"); ringR = -1; }
  function pd() { return Math.hypot(player.x - B.x, player.z - B.z); }
  function faceP() { return Math.atan2(player.x - B.x, player.z - B.z); }
  function turn(yaw, rate, dt) { B.yaw += clamp(angDiff(yaw, B.yaw), -rate * dt, rate * dt); }
  function hurtP(knock, amount) {
    const h = ctx.health; if (!h || !h.on) return false;
    const ok = h.damage(amount || 1, { x: B.x, z: B.z, kind: "melee", knock: knock || 6 });
    if (ok) emit("hurt");
    return ok;
  }
  function keepIn(m) {
    const dx = B.x - arena.x, dz2 = B.z - arena.z, d = Math.hypot(dx, dz2);
    if (d > arena.r - m) { B.x = arena.x + (dx / d) * (arena.r - m); B.z = arena.z + (dz2 / d) * (arena.r - m); }
  }
  // ------------------------------------------------------------------------------------------ the fight
  function next() {
    cyc++;
    if (B.phase >= 2) {
      // phase 3: rear (scream back!) -> charge -> stomp -> rear ...
      const k = cyc % 3;
      if (k === 1) { setSt("rear"); rearScreamed = false; emit("rear"); S("beastGrowl"); dz = vfx("dangerZone", { shape: "circle", x: B.x, z: B.z, r: 4.2, seconds: 1.9, colorHex: 0xff6020 }); return; }
      if (k === 0) { startStomp(); return; }
      setSt("stalk"); return;
    }
    if (B.phase === 1 && cyc % 2 === 0) { startStomp(); return; }
    setSt("stalk");
  }
  function startPaw() {
    setSt("paw");
    B.yaw = faceP();
    const fx = Math.sin(B.yaw), fz = Math.cos(B.yaw);
    let len = 3;
    for (; len < 30; len += 0.5) if (Math.hypot(B.x + fx * len - arena.x, B.z + fz * len - arena.z) > arena.r - 1.2) break;
    lane = len;
    dz = vfx("dangerZone", { shape: "line", x: B.x, z: B.z, yaw: B.yaw, len, width: 2.4, seconds: B.phase >= 2 ? 1.0 : 1.3, colorHex: 0xff3020 });
    S("boarPaw"); S("beastGrowl");
  }
  function startStomp() {
    setSt("stomp");
    dz = vfx("dangerZone", { shape: "circle", x: B.x, z: B.z, r: 3.2, seconds: 1.1, colorHex: 0xff4020 });
    S("beastGrowl");
  }
  function blind() {
    if (!B.on || defeated) return;
    cancel(); setSt("blind"); S("beastSqueal"); emit("open", "blind");
  }
  function crash(why) {
    cancel(); setSt("stuck");
    vfx("slam", B.x + Math.sin(B.yaw) * 2.6, B.z + Math.cos(B.yaw) * 2.6, 3, 0xd8c8a0);
    S("boarCrash"); ctx.cinema.shake(0.08, 0.5);
    emit("open", why || "stuck");
  }
  function updateFight(dt) {
    const t = (B.t += dt), d = pd(), fast = B.phase >= 2 ? 1.25 : 1;
    switch (B.st) {
      case "stalk": {
        const want = 7.5, a = Math.atan2(B.x - player.x, B.z - player.z) + dt * 0.3;
        const tx = player.x + Math.sin(a) * want, tz = player.z + Math.cos(a) * want, dx = tx - B.x, dz2 = tz - B.z, dd = Math.hypot(dx, dz2);
        if (dd > 0.3) { const k = Math.min(1, (2.4 * fast * dt) / dd); B.x += dx * k; B.z += dz2 * k; walkPh += dt * 7; }
        turn(faceP(), 2.2, dt);
        keepIn(1.6);
        if (t > (B.phase >= 2 ? 1.7 : 2.4)) startPaw();
        break;
      }
      case "paw": {
        if (t >= (B.phase >= 2 ? 1.0 : 1.3)) { dz = -1; setSt("charge"); S("boarCharge"); A("bossCharge"); }
        break;
      }
      case "charge": {
        const sp = 12 * fast;
        B.x += Math.sin(B.yaw) * sp * dt; B.z += Math.cos(B.yaw) * sp * dt;
        walkPh += dt * 22;
        if ((t % 0.1) < dt) vfx("footDust", B.x, B.y, B.z, 1, 0x7a6448);
        if (d < 1.9) hurtP(8);
        const fx = B.x + Math.sin(B.yaw) * 1.6, fz = B.z + Math.cos(B.yaw) * 1.6;
        let hit = Math.hypot(fx - arena.x, fz - arena.z) > arena.r - 0.6;
        const cl = world.colliders;
        for (let i = 0; i < cl.length && !hit; i++) if (Math.hypot(fx - cl[i].x, fz - cl[i].z) < cl[i].r + 0.4) hit = true;
        let skid = false;
        for (let i = 0; i < obstacles.length && !hit; i++) if (Math.hypot(fx - obstacles[i].x, fz - obstacles[i].z) < obstacles[i].r + 0.6) { hit = true; skid = true; }
        if (hit) crash(skid ? "fire" : "stuck");
        else if (t > 3) { setSt("stalk"); }
        break;
      }
      case "stuck": case "blind": case "down": {
        const dur = B.st === "stuck" ? 3.4 : B.st === "blind" ? 3.0 : 3.6;
        if ((t % 0.45) < dt) vfx("sparkle", v.set(B.x, B.y + 2.6, B.z), 0xfff2a0, 4);
        if (t > dur) { emit("close"); next(); }
        break;
      }
      case "stomp": {
        if (t >= 1.1 && t - dt < 1.1) {
          dz = -1;
          A("bossSlam"); S("thornBurst"); ctx.cinema.shake(0.12, 0.6);
          vfx("slam", B.x, B.z, 3.4, 0xc06040);
          vfx("shockRing", B.x, B.z, 7, 11, 0xe05030, B.y + 0.05);
          if (d < 3.2) hurtP(7);
          ringR = 3.2; ringHit = false;
        }
        if (t > 1.8) {
          if (B.phase === 1) { setSt("wait"); emit("birdDive"); }
          else next();
        }
        break;
      }
      case "wait": {   // the bird is on its way: the level calls blind()
        turn(faceP(), 1.5, dt);
        if (t > 3.5) blind();
        break;
      }
      case "rear": {
        if (t > 1.9) {
          cancel();
          if (rearScreamed) { setSt("down"); emit("open", "down"); S("beastSqueal"); A("bodyFall"); }
          else {
            S("beastRoar"); ctx.cinema.shake(0.1, 0.8);
            vfx("shockRing", B.x, B.z, 9, 8, 0xffa060, B.y + 0.05);
            if (d < 4.2) hurtP(9);
            // it calls the thorns
            for (let i = 0; i < 2; i++) { const a = rr(0, TAU), r = rr(2.5, 5); const x = player.x + Math.sin(a) * r, z = player.z + Math.cos(a) * r; if (Math.hypot(x - arena.x, z - arena.z) < arena.r - 1.5) foes.spawn("thornling", x, z); }
            next();
          }
        }
        break;
      }
    }
    // the thorn ring rolling outward (jump over it)
    if (ringR >= 0) {
      ringR += dt * 7;
      if (!ringHit && Math.abs(d - ringR) < 0.45 && player.y - world.heightAt(player.x, player.z) < 0.3) { ringHit = true; hurtP(4); }
      if (ringR > 11) ringR = -1;
    }
    keepIn(1.2);
  }
  // the player's sting / slap: "hit" (counted), "clank" (closed: thorns), or null (out of reach)
  function strike(kind, px, pz, yaw) {
    if (!B.on || defeated || B.st === "idle" || B.st === "off" || B.st === "flee") return null;
    const dx = B.x - px, dz2 = B.z - pz, d = Math.hypot(dx, dz2);
    if (d > (kind === "slap" ? 3.4 : 3.1)) return null;
    if (Math.abs(angDiff(Math.atan2(dx, dz2), yaw)) > 1.4 && d > 1.8) return null;
    if (!B.open) { S("thornScratch"); vfx("hitBurst", v.set(px + dx * 0.5, B.y + 1, pz + dz2 * 0.5), 0xff8060); emit("clank"); return "clank"; }
    B.hits++; flash = 0.15;
    vfx("hitBurst", v.set(B.x, B.y + 1.3, B.z), 0xfff2c0);
    vfx("leaves", B.x, B.y + 1.6, B.z, 6, 0x4e6a2c);
    S("beastHurt");
    emit("hit", B.hits);
    if (B.hits >= BEAST_HITS) { cancel(); ringR = -1; setSt("idle"); emit("phaseDone", B.phase); }
    else if (++winHits >= 2) { S("beastGrowl"); ctx.cinema.shake(0.05, 0.4); emit("close"); next(); }
    return "hit";
  }
  function scream(x, z, power) {
    if (!B.on || defeated) return false;
    const d = Math.hypot(B.x - x, B.z - z);
    if (d > 9 + 3 * (power || 1)) return false;
    if (B.st === "rear") { rearScreamed = true; emit("screamed"); return true; }
    return false;
  }
  function defeat() {
    cancel(); ringR = -1; defeated = true; setSt("shake");
  }
  function updateDefeat(dt) {
    const t = (B.t += dt);
    if (B.st === "shake") {
      rollK = Math.sin(t * 30) * 0.12 * Math.max(0, 1 - t / 2.2);
      if (t > 1.6 && mantle.visible) {
        mantle.visible = false;
        shed.visible = true;
        mantle.getWorldPosition(v);
        shed.position.set(v.x, gy(v.x, v.z) - 0.55 * SCALE, v.z); shed.rotation.set(0, B.yaw, 0.2); shed.scale.setScalar(SCALE);
        vfx("leaves", B.x, B.y + 1.6, B.z, 30, 0x4e6a2c); vfx("dust", B.x, B.y, B.z, 1);
        S("thornBurst"); eyeMat.color.setHex(0x5a4a3a);
      }
      if (t > 2.4) { setSt("flee"); fleeT = 0; B.yaw = Math.atan2(B.x - arena.x, B.z - arena.z) + 0.3; S("beastSqueal"); emit("fleeing"); }
    } else if (B.st === "flee") {
      fleeT += dt;
      // shrinks a little (it was never that big under all those thorns) and runs off into the dark
      const s = SCALE * lerp(1, 0.62, Math.min(1, fleeT / 0.8));
      root.scale.setScalar(s);
      B.x += Math.sin(B.yaw) * 7 * dt; B.z += Math.cos(B.yaw) * 7 * dt;
      walkPh += dt * 22;
      if (fleeT > 3.2) { root.visible = false; col.on = false; setSt("gone"); emit("gone"); }
    }
  }

  // ------------------------------------------------------------------------------------------ pose
  function draw(dt) {
    B.y = gy(B.x, B.z);
    const st = B.st, t = B.t;
    const rearTo = st === "rear" ? Math.min(1, t / 0.7) * 0.75 : st === "stomp" ? (t < 0.9 ? Math.min(1, t / 0.6) * 0.6 : Math.max(0, 0.6 - (t - 0.9) * 6)) : 0;
    rearK += (rearTo - rearK) * Math.min(1, dt * 10);
    const headTo = st === "paw" || st === "charge" ? -0.35 : st === "blind" ? Math.sin(t * 14) * 0.5 : st === "stuck" ? 0.2 + Math.sin(t * 3) * 0.15 : st === "rear" ? 0.5 : 0;
    headK += (headTo - headK) * Math.min(1, dt * 8);
    const rollTo = st === "down" ? 1.25 : st === "stuck" ? Math.sin(t * 2) * 0.06 : 0;
    rollK += (rollTo - rollK) * Math.min(1, dt * 6);
    const pitchTo = st === "paw" ? 0.08 : st === "charge" ? 0.1 : 0;
    pitchK += (pitchTo - pitchK) * Math.min(1, dt * 8);
    root.position.set(B.x, B.y, B.z);
    root.rotation.set(0, B.yaw, 0);
    tilt.rotation.set(-rearK + pitchK, 0, rollK + (st === "shake" ? Math.sin(t * 30) * 0.1 : 0));
    tilt.position.y = rollK * 0.25;
    neck.rotation.set(-headK, st === "blind" ? Math.sin(t * 9) * 0.5 : 0, 0);
    const moving = st === "stalk" || st === "charge" || st === "flee";
    for (let i = 0; i < 4; i++) {
      const front = i < 2, sw = moving ? Math.sin(walkPh + (i === 0 || i === 3 ? 0 : PI)) * (st === "charge" || st === "flee" ? 0.8 : 0.45)
        : st === "paw" && i === 0 ? Math.sin(t * 14) * 0.7 : st === "down" ? 0.6 + Math.sin(t * 6 + i) * 0.2 : front && rearK > 0.2 ? -0.8 * rearK + Math.sin(t * 8 + i) * 0.2 : 0;
      legs[i].rotation.set(sw, 0, 0);
    }
    if (flash > 0) { flash -= dt; lam.emissive.setRGB(0.5, 0.4, 0.3); } else lam.emissive.setRGB(0, 0, 0);
    col.x = B.x; col.z = B.z; col.r = st === "down" ? 1.9 : 1.6;
  }
  function update(dt) {
    if (!B.on) return;
    if (defeated) updateDefeat(dt);
    else if (B.st !== "idle" && B.st !== "off" && !foes.frozen) updateFight(dt);
    draw(dt);
    // eye glow: follows the eye colour, brighter at night (world.day 1 -> 0) and pulsing a little
    glowMat.color.copy(eyeMat.color);
    glowMat.opacity = defeated ? 0.15 : 0.3 + 0.55 * (1 - Math.min(1, world.day || 0)) + Math.sin(B.t * 5) * 0.06;
    // never a wall between the camera and the player: fade the boar while it sits on that line, nearer the camera
    const c = ctx.camera.position, sx = player.x - c.x, sz = player.z - c.z, L2 = sx * sx + sz * sz || 1;
    // test three points along the body: the rump, the middle and the head (the head sits ~3.7 m ahead of the root)
    let block = false;
    if (root.visible) {
      const fx = Math.sin(B.yaw), fz = Math.cos(B.yaw);
      for (let k = -1; k <= 3 && !block; k += 2) {
        const qx = B.x + fx * k * 1.2, qz = B.z + fz * k * 1.2;
        const u = ((qx - c.x) * sx + (qz - c.z) * sz) / L2;
        const off = Math.hypot(c.x + sx * u - qx, c.z + sz * u - qz);
        if (u > -0.25 && u < 0.97 && off < 1.9) block = true;
      }
    }
    const want = block ? 0.28 : 1;
    if (Math.abs(lam.opacity - want) > 0.005) {
      lam.opacity += (want - lam.opacity) * Math.min(1, dt * 8);
      if (Math.abs(lam.opacity - want) < 0.01) lam.opacity = want;
      const tr = lam.opacity < 0.995;
      if (lam.transparent !== tr) { lam.transparent = tr; lam.depthWrite = !tr; lam.needsUpdate = true; }
    }
    eyeMat.opacity = lam.opacity; glowMat.opacity *= lam.opacity * lam.opacity;   // the eyes fade with the body
  }
  reset();
  return B;
}
