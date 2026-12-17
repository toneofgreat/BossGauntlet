// src/games/doom/scripts/boss.js — EVEREST BONES, the skeleton at the top of Mount
// Everest. Our own character: a lazy, pun-happy comedian skeleton in a puffy orange
// parka over a blue hoodie, fur-trimmed hood up, fluffy snow boots.
//
// The fight is DODGE-BASED. He has STAMINA, not hit points: every attack you outlast
// tires him by SURVIVE_DMG, and a snowball you knock back into his face (E / the ↩️
// button, when it is close) by REFLECT_DMG. Three phases; you have HEARTS hearts, and
// losing them all sends you back to the arena's edge to retry the CURRENT phase.
//
// Attacks — every one telegraphs for at least BOSS.TELEGRAPH_MIN before it can hurt:
//   bonewall   a wall of bones sweeps the arena: find the gap, or jump the low one
//   bonerain   bones drop onto red rings around you
//   snowballs  a barrage thrown at you — dodge, or reflect them back
//   blasters   skull blasters appear, lock on, charge, and fire a beam down a line
//   slam       gravity slam: you are pinned (heavy, no jumping) while bone spikes erupt
//   combo      a wall AND a barrage at once (phase 3)

import { BOSS } from "./config.js";

const TAU = Math.PI * 2;

const LINES = Object.freeze({
  intro: [
    "heya. you climbed all of everest just to see me? snow way.",
    "i'm everest bones. i'd shake your hand but i'm a little... chilled to the bone.",
    "ok. let's make this quick. i've got a nap scheduled. on this mountain.",
  ],
  phase2: ["huh. you're still here. guess i have to try now. ugh, that's a lot of work for a skeleton."],
  phase3: ["alright kid. it's a beautiful day up here. birds are freezing, avalanches are rolling...", "...on days like these, climbers like you... should be sledding down."],
  hurt: ["heh. ice try.", "you're a real cool customer.", "that one was snow joke.", "don't go breaking the ice."],
  reflect: ["ow. my funny bone.", "rude. i was gonna catch that.", "hey, that's MY snowball."],
  win: ["ok, ok. you win. i'm too tired to keep going.", "go claim your prize. i'm gonna take a nap. on a mountain. this one."],
});

export function createBoss(ctx, gfx, arena, hooks) {
  const THREE = gfx.THREE;
  const parts = ctx.engine.parts;
  const ids = [];
  const own = [];
  const add = (obj) => { ids.push(parts.addCustom(obj)); return obj; };
  const rnd = gfx.rng(9001);
  const C = arena.center;           // [x, top, z]
  const R = arena.r;
  const home = [C[0] + arena.back[0] * (R - 7), C[1], C[2] + arena.back[2] * (R - 7)];

  const S = {
    state: "idle",        // idle | intro | fight | phase | won
    stamina: BOSS.STAMINA,
    phase: 0,
    hearts: BOSS.HEARTS,
    iframes: 0,
    attack: null,         // { kind, t, ... }
    gap: 0,
    t: 0,
    lineT: 0,
    lines: [],
    reflected: 0,
    survived: 0,
    hits: 0,
    attacks: 0,
    pinned: 0,
  };

  // ---- the model ------------------------------------------------------------------------
  const body = new THREE.Group();
  const bone = gfx.lambert("bone", null, { color: "#f4f1e6" });
  const parka = gfx.lambert("parka", null, { color: "#ff6a1f", emissive: "#2a0d00" });
  const hoodie = gfx.lambert("hoodie", null, { color: "#3a6fd8" });
  const fur = gfx.lambert("fur", null, { color: "#e9e4da" });
  const black = gfx.lambert("shorts", null, { color: "#1b1b22" });
  const m = (geo, mat, s, p, r, parent = body) => { const o = new THREE.Mesh(geo, mat); o.scale.set(...s); o.position.set(...p); if (r) o.rotation.set(...r); parent.add(o); return o; };
  // legs + boots
  m(gfx.GEO.cyl, bone, [0.18, 1.6, 0.18], [0, 1.3, 0.45]);
  m(gfx.GEO.cyl, bone, [0.18, 1.6, 0.18], [0, 1.3, -0.45]);
  m(gfx.GEO.box, fur, [1.1, 0.7, 0.8], [0.15, 0.35, 0.45]);
  m(gfx.GEO.box, fur, [1.1, 0.7, 0.8], [0.15, 0.35, -0.45]);
  m(gfx.GEO.box, black, [1.0, 0.8, 1.5], [0, 2.4, 0]);
  // torso: the hoodie, and the open parka over it
  m(gfx.GEO.cyl, hoodie, [0.9, 2.2, 0.9], [0, 3.9, 0]);
  m(gfx.GEO.cyl, parka, [1.15, 2.4, 1.2], [-0.12, 3.9, 0]);
  m(gfx.GEO.box, hoodie, [0.3, 2.2, 0.9], [1.0, 3.9, 0]);
  for (let k = 0; k < 3; k++) m(gfx.GEO.cyl, parka, [1.22, 0.12, 1.27], [-0.12, 3.1 + k * 0.75, 0]); // quilting
  // arms (sleeves) and bony hands
  const armL = new THREE.Group(); armL.position.set(0, 4.8, 1.3); body.add(armL);
  const armR = new THREE.Group(); armR.position.set(0, 4.8, -1.3); body.add(armR);
  m(gfx.GEO.cyl, parka, [0.38, 1.9, 0.38], [0, -0.9, 0], null, armL);
  m(gfx.GEO.cyl, parka, [0.38, 1.9, 0.38], [0, -0.9, 0], null, armR);
  m(gfx.GEO.sphere, bone, [0.32, 0.32, 0.32], [0, -2.0, 0], null, armL);
  m(gfx.GEO.sphere, bone, [0.32, 0.32, 0.32], [0, -2.0, 0], null, armR);
  // head: skull, painted face, hood with fur trim
  const head = new THREE.Group(); head.position.set(0, 6.4, 0); body.add(head);
  m(gfx.GEO.sphere, bone, [1.3, 1.2, 1.25], [0, 0, 0], null, head);
  const face = makeFace(THREE);
  own.push(face);
  face.mesh.position.set(1.08, -0.05, 0);
  face.mesh.rotation.y = Math.PI / 2;
  head.add(face.mesh);
  m(gfx.GEO.sphere, parka, [1.45, 1.45, 1.5], [-0.35, 0.15, 0], null, head);
  const trimGeo = new THREE.TorusGeometry(1.3, 0.32, 8, 20);
  own.push(trimGeo);
  const trim = new THREE.Mesh(trimGeo, fur); trim.rotation.y = Math.PI / 2; trim.position.set(0.55, 0.05, 0); head.add(trim);
  // the eye glow (a sprite-ish sphere that lights up when he means it)
  const eyeMat = new THREE.MeshBasicMaterial({ color: "#59e1ff", transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  own.push(eyeMat);
  const eye = m(gfx.GEO.sphere, eyeMat, [0.32, 0.32, 0.32], [1.15, 0.18, 0.42], null, head);
  body.position.set(home[0], home[1], home[2]);
  body.scale.set(1.5, 1.5, 1.5);
  add(body);

  // ---- pools ------------------------------------------------------------------------------
  const BONES = 130;
  const boneGeo = new THREE.CylinderGeometry(0.28, 0.28, 1, 6);
  own.push(boneGeo);
  const boneMesh = gfx.instanced(boneGeo, bone, BONES, false);
  const knobMesh = gfx.instanced(gfx.GEO.sphere, bone, BONES * 2, false);
  add(boneMesh); add(knobMesh);
  let boneUsed = 0;
  function poseBone(i, x, y0, z, len, tilt = 0, yaw = 0) {
    const cx = x + Math.sin(tilt) * Math.cos(yaw) * len / 2;
    const cz = z + Math.sin(tilt) * Math.sin(yaw) * len / 2;
    const cy = y0 + Math.cos(tilt) * len / 2;
    gfx.setInst(boneMesh, i, cx, cy, cz, 1, len, 1, 0, -yaw, -tilt);
    const hx = Math.sin(tilt) * Math.cos(yaw) * len / 2, hy = Math.cos(tilt) * len / 2, hz = Math.sin(tilt) * Math.sin(yaw) * len / 2;
    gfx.setInst(knobMesh, i * 2, cx + hx, cy + hy, cz + hz, 0.42, 0.42, 0.42);
    gfx.setInst(knobMesh, i * 2 + 1, cx - hx, cy - hy, cz - hz, 0.42, 0.42, 0.42);
  }
  function hideBones() {
    for (let i = 0; i < BONES; i++) { gfx.hideInst(boneMesh, i); gfx.hideInst(knobMesh, i * 2); gfx.hideInst(knobMesh, i * 2 + 1); }
    boneUsed = 0;
  }
  hideBones();

  const RINGS = 26;
  const ringGeo = new THREE.TorusGeometry(1, 0.1, 6, 28);
  ringGeo.rotateX(Math.PI / 2);
  own.push(ringGeo);
  const ringMesh = gfx.instanced(ringGeo, gfx.basic("boss-ring", { color: "#ff3355", transparent: true, opacity: 0.9, depthWrite: false }), RINGS, false);
  add(ringMesh);

  const BALLS = 16;
  const ballMesh = gfx.instanced(gfx.GEO.sphere, gfx.lambert("bossball", gfx.TEX.snow, { emissive: "#223344" }), BALLS, false);
  add(ballMesh);
  const balls = [];

  const BLASTERS = 4;
  const blasters = [];
  for (let k = 0; k < BLASTERS; k++) {
    const g = new THREE.Group();
    const sk = new THREE.Mesh(gfx.GEO.sphere, bone); sk.scale.set(1.5, 1.2, 1.3); g.add(sk);
    const snout = new THREE.Mesh(gfx.GEO.box, bone); snout.scale.set(1.6, 0.7, 1.4); snout.position.set(1.4, -0.35, 0); g.add(snout);
    const jaw = new THREE.Mesh(gfx.GEO.box, bone); jaw.scale.set(1.5, 0.35, 1.2); jaw.position.set(1.3, -0.95, 0); g.add(jaw);
    const em = new THREE.MeshBasicMaterial({ color: "#7fe8ff", transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false });
    own.push(em);
    const e1 = new THREE.Mesh(gfx.GEO.sphere, em); e1.scale.set(0.3, 0.3, 0.3); e1.position.set(1.0, 0.25, 0.45); g.add(e1);
    const e2 = new THREE.Mesh(gfx.GEO.sphere, em); e2.scale.set(0.3, 0.3, 0.3); e2.position.set(1.0, 0.25, -0.45); g.add(e2);
    const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 14, 1, true);
    beamGeo.rotateZ(Math.PI / 2);
    beamGeo.translate(0.5, 0, 0);
    const beamMat = new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    own.push(beamGeo, beamMat);
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(1.8, -0.4, 0);
    g.add(beam);
    g.visible = false;
    add(g);
    blasters.push({ g, jaw, em, beam, beamMat, on: false, t: 0, pos: [0, 0, 0], dir: [1, 0, 0] });
  }

  const sparks = gfx.particles(260, "#bff4ff", 0.8, { additive: true });
  add(sparks.object);
  own.push(sparks);

  // ---- helpers -------------------------------------------------------------------------
  function say(key) {
    const list = LINES[key];
    if (!list) return;
    const txt = key === "hurt" || key === "reflect" ? [list[Math.floor(rnd() * list.length)]] : list;
    if (hooks.say) hooks.say(txt);
  }

  function hurtPlayer(what) {
    if (S.iframes > 0 || S.state !== "fight") return;
    S.hearts -= 1;
    S.hits++;
    S.iframes = BOSS.IFRAMES;
    ctx.engine.camera.shake(0.6, 0.3);
    ctx.engine.audio.playSfx("oof");
    if (S.hearts <= 0) {
      if (hooks.dead) hooks.dead(what);
    } else if (S.hits % 3 === 1) say("hurt");
    if (hooks.hud) hooks.hud();
  }

  function phaseOf(stamina) {
    let k = 0;
    BOSS.PHASES.forEach((ph, i) => { if (stamina <= ph.at) k = i; });
    return k;
  }

  function startAttack(p) {
    const ph = BOSS.PHASES[S.phase];
    const kind = ph.attacks[Math.floor(rnd() * ph.attacks.length)];
    const fast = 1 + S.phase * 0.25;
    S.attacks++;
    eyeMat.opacity = 0.9;
    const a = { kind, t: 0, fast, done: false, items: [] };
    if (kind === "bonewall" || kind === "combo") {
      const ang = rnd() * TAU;
      const low = rnd() < 0.35;
      a.wall = {
        dir: [Math.cos(ang), 0, Math.sin(ang)], perp: [-Math.sin(ang), 0, Math.cos(ang)],
        gapAt: (rnd() - 0.5) * (R * 1.2), gapW: 5 - S.phase * 0.5, low, speed: 13 * fast,
        // a second wall from the other side in the later phases
        second: S.phase >= 1 && rnd() < 0.5,
      };
    }
    if (kind === "bonerain") {
      a.drops = [];
      for (let w = 0; w < 2 + S.phase; w++) {
        for (let k = 0; k < 7; k++) {
          const ang = rnd() * TAU, r = k === 0 ? 0 : 2 + rnd() * 9;
          a.drops.push({ at: w * 1.1, x: p[0] + Math.cos(ang) * r, z: p[2] + Math.sin(ang) * r, done: false });
        }
      }
    }
    if (kind === "snowballs" || kind === "combo") { a.balls = 8 + S.phase * 3; a.thrown = 0; a.next = 1.0; }
    if (kind === "blasters") {
      a.list = [];
      const count = 2 + S.phase;
      for (let k = 0; k < Math.min(BLASTERS, count); k++) {
        const ang = rnd() * TAU;
        const pos = [p[0] + Math.cos(ang) * 16, C[1] + 3 + rnd() * 4, p[2] + Math.sin(ang) * 16];
        a.list.push({ k, pos, delay: k * 0.45 });
      }
    }
    if (kind === "slam") { a.spikes = []; }
    S.attack = a;
  }

  function endAttack() {
    hideBones();
    for (let i = 0; i < RINGS; i++) gfx.hideInst(ringMesh, i);
    for (const b of blasters) { b.on = false; b.g.visible = false; b.beamMat.opacity = 0; }
    if (S.pinned > 0) unpin();
    eyeMat.opacity = 0;
    S.attack = null;
  }

  function pin() {
    S.pinned = 1;
    ctx.engine.physics.setGravity(196.2 * 3.2);
    ctx.player.setJumpPower(0);
    ctx.player.fling([0, -40, 0], 0);
  }
  function unpin() {
    S.pinned = 0;
    ctx.engine.physics.setGravity(196.2);
    ctx.player.setJumpPower(50);
  }

  // ---- per-attack ticks ----------------------------------------------------------------
  // returns true when the attack is over
  function tickAttack(dt, p, a) {
    a.t += dt;
    let rings = 0;
    boneUsed = 0;
    let over = true;

    if (a.wall) {
      const w = a.wall;
      const RISE = BOSS.TELEGRAPH_MIN + 0.2;
      for (const side of w.second ? [1, -1] : [1]) {
        const travel = a.t < RISE ? 0 : (a.t - RISE) * w.speed;
        const d0 = -side * (R + 2);
        const d = d0 + side * travel;
        if (Math.abs(d) <= R + 3) over = false;
        const rise = Math.min(1, a.t / RISE);
        const h = (w.low ? 2.3 : 9) * rise;
        const gapAt = side === 1 ? w.gapAt : -w.gapAt;
        for (let s = -R; s <= R; s += 1.35) {
          if (!w.low && Math.abs(s - gapAt) < w.gapW / 2) continue;
          if (boneUsed >= BONES) break;
          const x = C[0] + w.dir[0] * d + w.perp[0] * s;
          const z = C[2] + w.dir[2] * d + w.perp[2] * s;
          poseBone(boneUsed++, x, C[1] - 0.2, z, Math.max(0.05, h));
        }
        if (a.t >= RISE) {
          const rel = [p[0] - C[0], p[2] - C[2]];
          const along = rel[0] * w.dir[0] + rel[1] * w.dir[2];
          const lat = rel[0] * w.perp[0] + rel[1] * w.perp[2];
          const feet = p[1] - C[1];
          if (Math.abs(along - d) < 1.3) {
            const inGap = !w.low && Math.abs(lat - gapAt) < w.gapW / 2 - 0.6;
            const over2 = w.low && feet > 2.4;
            if (!inGap && !over2) hurtPlayer("a wall of bones");
          }
        }
      }
    }

    if (a.drops) {
      for (const dr of a.drops) {
        const tt = a.t - dr.at;
        if (tt < 0) { over = false; continue; }
        const T = BOSS.TELEGRAPH_MIN + 0.15;
        if (tt < T) {
          over = false;
          if (rings < RINGS) gfx.setInst(ringMesh, rings++, dr.x, C[1] + 0.12, dr.z, 1.6, 1, 1.6);
          const y = C[1] + 30 * (1 - tt / T);
          if (boneUsed < BONES) poseBone(boneUsed++, dr.x, y, dr.z, 3.2, 0.25, dr.x);
        } else if (!dr.done) {
          dr.done = true;
          for (let k = 0; k < 8; k++) sparks.spawn(dr.x, C[1] + 0.5, dr.z, (rnd() - 0.5) * 12, 6 + rnd() * 6, (rnd() - 0.5) * 12, 0.6);
          if (Math.hypot(p[0] - dr.x, p[2] - dr.z) < 1.9 && p[1] - C[1] < 4) hurtPlayer("falling bones");
        } else if (tt < T + 0.5) {
          over = false;
          if (boneUsed < BONES) poseBone(boneUsed++, dr.x, C[1], dr.z, 3.2, 0.25, dr.x);
        }
      }
    }

    if (a.balls !== undefined) {
      a.next -= dt;
      // the windup: arm up, the first ball glowing in his hand (>= TELEGRAPH_MIN)
      armL.rotation.z = a.thrown < a.balls ? -2.2 : 0;
      if (a.thrown < a.balls) {
        over = false;
        if (a.next <= 0) {
          a.next = 0.42 / a.fast;
          a.thrown++;
          const from = [body.position.x, C[1] + 8, body.position.z];
          const tgt = [p[0] + (rnd() - 0.5) * 2, p[1] + 2.5, p[2] + (rnd() - 0.5) * 2];
          const d = Math.hypot(tgt[0] - from[0], tgt[1] - from[1], tgt[2] - from[2]) || 1;
          const sp = 26 * a.fast;
          balls.push({ p: from, v: [(tgt[0] - from[0]) / d * sp, (tgt[1] - from[1]) / d * sp, (tgt[2] - from[2]) / d * sp], back: false, life: 4 });
        }
      }
      if (balls.length) over = false;
    }

    if (a.list) {
      for (const bl of a.list) {
        const b = blasters[bl.k];
        const tt = a.t - bl.delay;
        if (tt < 0) { over = false; continue; }
        const CHARGE = 1.0, FIRE = 0.6;
        if (tt < CHARGE + FIRE + 0.3) over = false;
        if (!b.on && tt < CHARGE) {
          b.on = true;
          b.pos = bl.pos;
          const d = [p[0] - bl.pos[0], p[1] + 2.5 - bl.pos[1], p[2] - bl.pos[2]];
          const l = Math.hypot(d[0], d[1], d[2]) || 1;
          b.dir = [d[0] / l, d[1] / l, d[2] / l];
        }
        b.g.visible = tt < CHARGE + FIRE + 0.3;
        b.g.position.set(b.pos[0], b.pos[1], b.pos[2]);
        b.g.rotation.set(0, -Math.atan2(b.dir[2], b.dir[0]), Math.asin(Math.max(-1, Math.min(1, b.dir[1]))));
        if (tt < CHARGE) {
          b.em.opacity = 0.2 + 0.8 * (tt / CHARGE);
          b.jaw.position.y = -0.95 - 0.5 * (tt / CHARGE);
          b.beamMat.opacity = 0.08 + 0.1 * Math.sin(tt * 40);   // the aim line
          b.beam.scale.set(70, 0.08, 0.08);
        } else if (tt < CHARGE + FIRE) {
          b.beamMat.opacity = 0.85;
          const w = 1.7 + Math.sin(tt * 50) * 0.2;
          b.beam.scale.set(70, w, w);
          // distance from the player's centre to the beam line
          const q = [p[0] - b.pos[0], p[1] + 2.5 - b.pos[1], p[2] - b.pos[2]];
          const along = q[0] * b.dir[0] + q[1] * b.dir[1] + q[2] * b.dir[2];
          if (along > 0) {
            const px = q[0] - b.dir[0] * along, py = q[1] - b.dir[1] * along, pz = q[2] - b.dir[2] * along;
            if (Math.hypot(px, py, pz) < 2.2) hurtPlayer("a skull blaster");
          }
          if (tt - dt < CHARGE) ctx.engine.camera.shake(0.4, 0.4);
        } else {
          b.beamMat.opacity = Math.max(0, b.beamMat.opacity - dt * 3);
          b.em.opacity = 0.2;
        }
      }
    }

    if (a.spikes) {
      const T = BOSS.TELEGRAPH_MIN;
      // telegraph: his hand goes up and the air goes blue; then the slam
      if (a.t < T) { armR.rotation.z = -2.6; over = false; }
      else if (!a.slammed) {
        a.slammed = true;
        armR.rotation.z = 0;
        pin();
        ctx.engine.camera.shake(0.9, 0.5);
        // rows of spikes, each telegraphed by a ring for TELEGRAPH_MIN
        const n = 10 + S.phase * 4;
        for (let k = 0; k < n; k++) {
          const ang = rnd() * TAU, r = rnd() * (R - 3);
          a.spikes.push({ x: C[0] + Math.cos(ang) * r, z: C[2] + Math.sin(ang) * r, at: T + 0.25 + (k % 3) * 0.5, done: false });
        }
        a.spikes.push({ x: p[0], z: p[2], at: T + 0.3, done: false });
      }
      for (const sp of a.spikes) {
        const tt = a.t - sp.at;
        if (tt < BOSS.TELEGRAPH_MIN) {
          over = false;
          if (tt > -0.3 && rings < RINGS) gfx.setInst(ringMesh, rings++, sp.x, C[1] + 0.12, sp.z, 1.5, 1, 1.5);
        } else if (tt < BOSS.TELEGRAPH_MIN + 0.7) {
          over = false;
          const h = Math.min(1, (tt - BOSS.TELEGRAPH_MIN) * 8) * 4;
          if (boneUsed < BONES) poseBone(boneUsed++, sp.x, C[1] - 0.5, sp.z, h + 0.5);
          if (h > 1.5 && Math.hypot(p[0] - sp.x, p[2] - sp.z) < 1.6 && p[1] - C[1] < h) hurtPlayer("bone spikes");
        }
      }
      if (a.slammed && a.t > T + 2.4 && S.pinned) unpin();
    }

    for (let i = rings; i < RINGS; i++) gfx.hideInst(ringMesh, i);
    for (let i = boneUsed; i < BONES; i++) { gfx.hideInst(boneMesh, i); gfx.hideInst(knobMesh, i * 2); gfx.hideInst(knobMesh, i * 2 + 1); }
    boneMesh.instanceMatrix.needsUpdate = true;
    knobMesh.instanceMatrix.needsUpdate = true;
    ringMesh.instanceMatrix.needsUpdate = true;
    return over && a.t > 1.2;
  }

  function tickBalls(dt, p) {
    for (let i = balls.length - 1; i >= 0; i--) {
      const b = balls[i];
      b.life -= dt;
      b.p[0] += b.v[0] * dt; b.p[1] += b.v[1] * dt; b.p[2] += b.v[2] * dt;
      if (!b.back) {
        if (Math.hypot(p[0] - b.p[0], p[1] + 2.5 - b.p[1], p[2] - b.p[2]) < 1.7) { hurtPlayer("a snowball"); balls.splice(i, 1); continue; }
      } else {
        const hb = [body.position.x, C[1] + 9, body.position.z];
        if (Math.hypot(hb[0] - b.p[0], hb[1] - b.p[1], hb[2] - b.p[2]) < 3.4) {
          S.stamina = Math.max(0, S.stamina - BOSS.REFLECT_DMG);
          S.reflected++;
          for (let k = 0; k < 14; k++) sparks.spawn(b.p[0], b.p[1], b.p[2], (rnd() - 0.5) * 14, (rnd() - 0.2) * 12, (rnd() - 0.5) * 14, 0.7);
          if (S.reflected % 2 === 1) say("reflect");
          balls.splice(i, 1);
          if (hooks.hud) hooks.hud();
          continue;
        }
      }
      if (b.life <= 0 || b.p[1] < C[1] - 3) balls.splice(i, 1);
    }
    for (let i = 0; i < BALLS; i++) {
      const b = balls[i];
      if (b) gfx.setInst(ballMesh, i, b.p[0], b.p[1], b.p[2], 0.75, 0.75, 0.75);
      else gfx.hideInst(ballMesh, i);
    }
    ballMesh.instanceMatrix.needsUpdate = true;
  }

  // E / the reflect button: send back every snowball inside REFLECT_R
  function reflect(p) {
    let n = 0;
    for (const b of balls) {
      if (b.back) continue;
      if (Math.hypot(p[0] - b.p[0], p[1] + 2.5 - b.p[1], p[2] - b.p[2]) > BOSS.REFLECT_R) continue;
      const hb = [body.position.x, C[1] + 9, body.position.z];
      const d = Math.hypot(hb[0] - b.p[0], hb[1] - b.p[1], hb[2] - b.p[2]) || 1;
      b.v = [(hb[0] - b.p[0]) / d * 45, (hb[1] - b.p[1]) / d * 45, (hb[2] - b.p[2]) / d * 45];
      b.back = true;
      b.life = 3;
      n++;
    }
    if (n) ctx.engine.audio.playSfx("pop");
    return n;
  }

  function resetPhase() {
    endAttack();
    balls.length = 0;
    S.hearts = BOSS.HEARTS;
    S.iframes = 0;
    S.stamina = BOSS.PHASES[S.phase].at;
    S.gap = 1.5;
  }

  return {
    state: () => ({ state: S.state, stamina: S.stamina, max: BOSS.STAMINA, phase: S.phase + 1, phaseName: BOSS.PHASES[S.phase].name, hearts: S.hearts,
      attack: S.attack ? S.attack.kind : null, attacks: S.attacks, survived: S.survived, reflected: S.reflected, hits: S.hits, pinned: !!S.pinned,
      balls: balls.length, pos: [body.position.x, body.position.y, body.position.z] }),
    active: () => S.state === "intro" || S.state === "fight" || S.state === "phase",
    won: () => S.state === "won",
    reflect,
    begin() {
      if (S.state !== "idle") return;
      S.state = "intro";
      S.t = 0;
      say("intro");
      if (hooks.music) hooks.music(true);
      if (hooks.hud) hooks.hud();
    },
    // the player lost every heart: back to the start of this phase
    playerDied() {
      if (S.state === "won") return;
      resetPhase();
      S.state = "idle";
      if (hooks.music) hooks.music(false);
    },
    // leave the level mid-fight
    reset() {
      resetPhase();
      S.phase = 0; S.stamina = BOSS.STAMINA; S.state = "idle";
    },
    forceWin() {
      if (S.state === "won") return;
      endAttack();
      balls.length = 0;
      S.stamina = 0;
      S.state = "won";
      say("win");
      if (hooks.won) hooks.won();
    },
    update(dt, t, p) {
      // idle bob + lazy sway
      body.position.y = home[1] + 1.2 + Math.sin(t * 1.6) * 0.35;
      const look = Math.atan2(p[2] - body.position.z, p[0] - body.position.x);
      body.rotation.y = -look;
      head.rotation.z = Math.sin(t * 0.9) * 0.08;
      sparks.update(dt, 10, 1);
      if (S.iframes > 0) S.iframes = Math.max(0, S.iframes - dt);
      tickBalls(dt, p);
      if (S.state === "idle" || S.state === "won") { if (S.state === "won") body.rotation.x = Math.min(1.2, body.rotation.x + dt * 0.4); return; }
      S.t += dt;
      if (S.state === "intro") {
        if (S.t > 4.5) { S.state = "fight"; S.gap = 1.0; if (hooks.hud) hooks.hud(); }
        return;
      }
      if (S.state === "phase") {
        if (S.t > 3.2) { S.state = "fight"; S.gap = 0.8; }
        return;
      }
      // fight
      if (S.attack) {
        if (tickAttack(dt, p, S.attack)) {
          endAttack();
          S.survived++;
          S.stamina = Math.max(0, S.stamina - BOSS.SURVIVE_DMG);
          S.gap = Math.max(0.5, 1.4 - S.phase * 0.35);
          if (hooks.hud) hooks.hud();
        }
      } else {
        S.gap -= dt;
        if (S.gap <= 0) startAttack(p);
      }
      if (S.stamina <= 0) {
        endAttack();
        balls.length = 0;
        S.state = "won";
        say("win");
        if (hooks.won) hooks.won();
        return;
      }
      const ph = phaseOf(S.stamina);
      if (ph !== S.phase) {
        endAttack();
        balls.length = 0;
        S.phase = ph;
        S.state = "phase";
        S.t = 0;
        S.hearts = BOSS.HEARTS;
        say(ph === 1 ? "phase2" : "phase3");
        if (hooks.hud) hooks.hud();
      }
    },
    destroy() {
      if (S.pinned) unpin();
      for (const id of ids) { try { parts.remove(id); } catch { /* gone */ } }
      ids.length = 0;
      for (const o of own) { try { o.dispose(); } catch { /* fine */ } }
      for (const mm of [boneMesh, knobMesh, ringMesh, ballMesh]) { try { mm.dispose(); } catch { /* fine */ } }
    },
  };
}

// His face, painted: deep sockets, little white pupils, the big lazy grin.
function makeFace(THREE) {
  const c = document.createElement("canvas");
  c.width = 256; c.height = 192;
  const g = c.getContext("2d");
  g.clearRect(0, 0, 256, 192);
  g.fillStyle = "#111";
  g.beginPath(); g.ellipse(80, 70, 30, 34, 0, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.ellipse(176, 70, 30, 34, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#fff";
  g.beginPath(); g.arc(80, 72, 8, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.arc(176, 72, 8, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#111";
  g.beginPath(); g.moveTo(128, 100); g.lineTo(118, 122); g.lineTo(138, 122); g.closePath(); g.fill();
  g.strokeStyle = "#111";
  g.lineWidth = 6;
  g.beginPath(); g.moveTo(44, 140); g.quadraticCurveTo(128, 186, 212, 140); g.stroke();
  g.lineWidth = 3;
  for (let x = 66; x <= 190; x += 18) { g.beginPath(); g.moveTo(x, 146 + Math.abs(x - 128) * -0.1); g.lineTo(x, 166 - Math.abs(x - 128) * 0.15); g.stroke(); }
  const tex = new THREE.CanvasTexture(c);
  if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true });
  const geo = new THREE.PlaneGeometry(2.2, 1.65);
  const mesh = new THREE.Mesh(geo, mat);
  return { mesh, dispose() { tex.dispose(); mat.dispose(); geo.dispose(); } };
}
