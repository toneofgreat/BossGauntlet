// src/platform/studio/toolbox/runtime/player.js — everything the toolbox does to the LOCAL
// player's own character, and how other players' toolbox looks are drawn on this screen:
//
//   boosts  — bought walk speed / jump power / size (permanent ones are saved)
//   car     — driving: the body is swapped for the car model and the character controller
//             does the moving at the car's top speed, so a car stops at walls and climbs
//             ramps exactly like the player does. Parked cars are solid parts.
//   held    — the Item Giver's things, in the avatar's hand
//   morph   — the four animals, each with its own speed, jump, turn rate and move
//   attacks — a hit is a ROOM MESSAGE in our published state ({ hit: { id, target, k } }).
//             Our client never changes anybody else's health: the target's own client
//             applies it, and only if THIS place's toolbox settings allow that kind of
//             hit and the attacker really is that animal / holding a sword / driving, close
//             enough to reach (ARCHITECTURE §9 — presence, not authority).
//
// Size is visual plus a jump/camera change: the engine's character capsule has one fixed
// size, so a giant still fits through a normal door. That is a real limitation.

import { ANIMALS, buildAnimal } from "../models/animals.js";
import { buildCar, buildItem, CAR_LOOKS, CAR_SIZE } from "../models/vehicles.js";

const HP_MAX = 100;
const REGEN_DELAY_S = 4;
const REGEN_PER_S = 6;
const HIT_KIND = {
  scratch: { setting: "catScratch", dmg: 22, needs: (s) => s.m && s.m.s === "cat", reach: ANIMALS.cat.reach, verb: "scratched" },
  bite: { setting: "dogBite", dmg: 34, needs: (s) => s.m && s.m.s === "dog", reach: ANIMALS.dog.reach, verb: "bit" },
  chomp: { setting: "gatorChomp", dmg: HP_MAX, needs: (s) => s.m && s.m.s === "alligator", reach: ANIMALS.alligator.reach, verb: "chomped" },
  sword: { setting: "swordHurts", dmg: 25, needs: (s) => s.h === "sword", reach: 6.5, verb: "hit" },
  car: { setting: "carsKnock", dmg: 30, needs: (s) => !!s.c, reach: 7, verb: "ran into" },
};
const ATTACK_S = { cat: 0.45, dog: 0.5, parrot: 0.6, alligator: 0.7 };
const ATTACK_COOL = { cat: 0.6, dog: 0.8, parrot: 1.2, alligator: 2.5 };
const ATTACK_KIND = { cat: "scratch", dog: "bite", alligator: "chomp" };
const ATTACK_LABEL = { cat: "Scratch", dog: "Bite", alligator: "Chomp", parrot: "Mimic" };
const ATTACK_POWER = { cat: 1, dog: 1, alligator: 3 };
const GATOR_TURN = 1.7; // rad/s: an alligator's body swings round slowly
const FLAPS = 6;

const wrap = (a) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};

export function createPlayer(deps) {
  const { ctx, THREE, scene, settings, host, hud, labels, props, sfx, toast, saveSoon, perks } = deps;
  const player = ctx.player;
  const rig = player.avatar;
  const net = ctx.services.net;
  const baseWalk = player.getWalkSpeed();
  const baseJump = player.getJumpPower();
  const baseGravity = ctx.engine.physics.getGravity ? ctx.engine.physics.getGravity() : 196.2;

  let hp = HP_MAX;
  let sinceHurt = 99;
  let mode = "human"; // human | car | morph
  let car = null;     // { visual, cfg, collider, parked: bool }
  let held = null;    // { type, visual, lit, full, swing }
  let morph = null;   // { species, visual, yaw, attackT, cool, flaps, mimic }
  const timed = {};   // kind -> { value, left }
  let hitSeq = 0;
  let actSeq = 0;
  let hit = null;
  let say = null;
  let sayLabel = null;
  let sayLeft = 0;
  let applied = "";
  let lastPos = null;
  let lastYaw = 0;
  let jumpWas = false;
  let carCool = 0;
  const lastChat = new Map(); // peer id -> last thing they said
  const seenHit = new Map();  // peer id -> last hit id handled
  const remote = new Map();   // peer id -> decor drawn on their rig
  const bodyOf = (root) => root && root.getObjectByName("OofRigBody");
  const anchorOf = (root) => root && root.getObjectByName("GearAnchor");
  const offChat = net && typeof net.on === "function"
    ? net.on("chat", (m) => { if (m && typeof m.id === "string" && typeof m.text === "string") lastChat.set(m.id, m.text.slice(0, 80)); })
    : null;

  const anyHarm = ["catScratch", "dogBite", "gatorChomp", "swordHurts", "carsKnock"].some((k) => settings[k]);

  function myId() {
    const s = net && typeof net.self === "function" ? net.self() : null;
    return s && s.id ? s.id : null;
  }

  function roster() {
    return net && typeof net.roster === "function" ? net.roster() || [] : [];
  }

  function feet() {
    return player.position();
  }

  function forward() {
    const y = rig.rotation.y;
    return [Math.sin(y), 0, Math.cos(y)];
  }

  function setBodyVisible(root, on) {
    const b = bodyOf(root);
    if (b) b.visible = on;
  }

  // ---- stats: speed, jump, size -------------------------------------------------------
  function perkValue(kind) {
    if (timed[kind]) return timed[kind].value;
    return perks[kind] || null;
  }

  function size() {
    return perkValue("size") || 1;
  }

  function applyStats() {
    const sz = size();
    let walk = perkValue("speed") || baseWalk;
    let jump = perkValue("jump") || baseJump;
    if (mode === "car") { walk = car.cfg.topSpeed; jump = 24; }
    else if (mode === "morph") {
      const a = ANIMALS[morph.species];
      walk = Math.min(100, a.walk * (perkValue("speed") ? perkValue("speed") / 16 : 1));
      jump = perkValue("jump") ? Math.max(a.jump, perkValue("jump")) : a.jump;
      if (morph.species === "alligator") {
        // fast in a straight line, slow while its body is still swinging round
        walk *= Math.max(0.2, Math.cos(Math.min(Math.PI / 2, Math.abs(morph.turnLag || 0))));
      }
    }
    jump *= 0.7 + 0.3 * sz;
    const key = walk.toFixed(1) + "/" + jump.toFixed(1) + "/" + sz;
    if (key === applied) return;
    const sizeChanged = !applied || applied.split("/")[2] !== String(sz);
    applied = key;
    player.setWalkSpeed(walk);
    player.setJumpPower(jump);
    rig.scale.setScalar(sz);
    if (sizeChanged) ctx.engine.camera.setDistance(14 * Math.max(0.6, sz));
  }

  // buyBoost(kind, amount, lasts) — the pad already took the money
  function boost(kind, amount, lasts) {
    if (lasts > 0) timed[kind] = { value: amount, left: lasts };
    else { perks[kind] = amount; delete timed[kind]; saveSoon(); }
    sfx(kind === "size" ? "warp" : "lift", { volume: 0.8 });
  }

  // ---- car ---------------------------------------------------------------------------
  function parkedCollider(pos, yawRad) {
    const id = "tb-car-" + (++hitSeq);
    ctx.engine.parts.create({ id, shape: "box", size: CAR_SIZE.slice(), position: [pos[0], pos[1] + CAR_SIZE[1] / 2, pos[2]],
      rotation: [0, (yawRad * 180) / Math.PI, 0], color: "#000000", material: "plastic", transparency: 1,
      anchored: true, canCollide: true, behaviors: [] });
    return id;
  }

  function removeCar() {
    if (!car) return;
    if (mode === "car") leaveCar(true);
    if (car.collider) { try { ctx.engine.parts.remove(car.collider); } catch { /* gone */ } }
    if (car.visual.root.parent) car.visual.root.parent.remove(car.visual.root);
    car.visual.dispose();
    car = null;
  }

  function spawnCar(cfg, pos, yawDeg) {
    removeCar();
    const look = CAR_LOOKS.find((c) => c.id === cfg.look) || CAR_LOOKS[0];
    const visual = buildCar(THREE, look.id, cfg.color);
    const yaw = (yawDeg * Math.PI) / 180;
    visual.root.position.set(pos[0], pos[1], pos[2]);
    visual.root.rotation.y = yaw;
    scene.add(visual.root);
    car = { visual, cfg: { ...cfg, look: look.id }, collider: parkedCollider(pos, yaw), pos: pos.slice(), yaw };
    sfx("teleport", { volume: 0.7 });
    toast("🚗 Your " + look.label + " is ready — walk up to it and press E to drive");
  }

  function enterCar() {
    if (!car || mode === "car") return;
    if (mode === "morph") unmorph();
    putAway();
    try { ctx.engine.parts.remove(car.collider); } catch { /* gone */ }
    car.collider = null;
    scene.remove(car.visual.root);
    car.visual.root.position.set(0, 0, 0);
    car.visual.root.rotation.set(0, 0, 0);
    rig.add(car.visual.root);
    setBodyVisible(rig, false);
    player.teleport([car.pos[0], car.pos[1] + 0.2, car.pos[2]], (car.yaw * 180) / Math.PI);
    mode = "car";
    sfx("whoosh", { volume: 0.8, detune: -700 });
  }

  function leaveCar(silent) {
    if (mode !== "car") return;
    const p = feet();
    const yaw = rig.rotation.y;
    rig.remove(car.visual.root);
    car.visual.root.position.set(p[0], p[1], p[2]);
    car.visual.root.rotation.set(0, yaw, 0);
    scene.add(car.visual.root);
    car.pos = p.slice();
    car.yaw = yaw;
    car.collider = parkedCollider(p, yaw);
    setBodyVisible(rig, true);
    mode = "human";
    // step out of the driver's door, beside the car
    const side = [Math.cos(yaw), 0, -Math.sin(yaw)];
    player.teleport([p[0] + side[0] * 3.6, p[1] + 0.2, p[2] + side[2] * 3.6], (yaw * 180) / Math.PI);
    if (!silent) sfx("click");
  }

  // ---- held items ----------------------------------------------------------------------
  function give(type, at) {
    if (type === "crate") {
      props.spawn("crate", [at[0], at[1] + 3, at[2]]);
      sfx("land", { volume: 0.6 });
      return;
    }
    if (mode === "car") leaveCar();
    if (mode === "morph") unmorph();
    putAway();
    const visual = buildItem(THREE, type);
    const anchor = anchorOf(rig);
    if (anchor) anchor.add(visual.root); else rig.add(visual.root);
    held = { type, visual, lit: true, full: true, swing: -1 };
    sfx("pop", { volume: 0.6 });
  }

  function putAway() {
    if (!held) return;
    if (held.visual.root.parent) held.visual.root.parent.remove(held.visual.root);
    held.visual.dispose();
    held = null;
    ctx.engine.physics.setGravity(baseGravity);
  }

  function handPos() {
    const a = held ? held.visual.root : anchorOf(rig);
    const v = new THREE.Vector3();
    if (a) a.getWorldPosition(v); else { const f = feet(); v.set(f[0], f[1] + 3, f[2]); }
    return [v.x, v.y, v.z];
  }

  function useHeld() {
    if (!held) return;
    const f = forward();
    const hpos = handPos();
    act("use");
    if (held.type === "ball") {
      const v = player.velocity();
      props.spawn("ball", [hpos[0] + f[0] * 1.5, hpos[1] + 0.5, hpos[2] + f[2] * 1.5], [f[0] * 34 + v[0], 16, f[2] * 34 + v[2]]);
      sfx("whoosh", { volume: 0.7 });
      putAway();
    } else if (held.type === "balloon") {
      const p = feet();
      props.spawn("balloon", [p[0], p[1] + 7, p[2]], [0, 3, 0]);
      sfx("whoosh", { volume: 0.4, detune: 900 });
      putAway();
    } else if (held.type === "torch") {
      held.swing = 0;
      if (held.lit) props.torchAt([hpos[0] + f[0] * 1.2, hpos[1], hpos[2] + f[2] * 1.2], 1.6);
      sfx("whoosh", { volume: 0.5 });
    } else if (held.type === "bucket") {
      if (!held.full) { toast("🪣 Empty — stand in water to refill, or get a new one"); sfx("denied"); return; }
      held.full = false;
      held.swing = 0;
      const n = props.splash([hpos[0], hpos[1], hpos[2]], f, 6);
      if (n) toast("💦 Put out " + n + (n === 1 ? " fire" : " fires") + "!");
    } else if (held.type === "sword") {
      held.swing = 0;
      sfx("whoosh", { volume: 0.8, detune: 300 });
      const p = feet();
      props.swordHit([p[0], p[1] + 2.5, p[2]], f, 6, 2);
      if (settings.swordHurts) strike("sword", 6.5);
    }
  }

  // ---- morphs --------------------------------------------------------------------------
  function becomeAnimal(species) {
    if (mode === "morph" && morph.species === species) { unmorph(); return; }
    if (mode === "car") leaveCar();
    if (mode === "morph") unmorph(true);
    putAway();
    const visual = buildAnimal(THREE, species);
    rig.add(visual.root);
    setBodyVisible(rig, false);
    morph = { species, visual, yaw: rig.rotation.y, turnLag: 0, attackT: -1, cool: 0, flaps: FLAPS, mimic: null, talk: 0 };
    mode = "morph";
    sfx(species === "parrot" ? "quack" : "warp", { volume: 0.8, detune: species === "parrot" ? 700 : 0 });
    toast(ANIMALS[species].icon + " You're a " + ANIMALS[species].label.toLowerCase() + "! Press X (or 'Be me again') to change back");
  }

  function endMimic() {
    if (!morph || !morph.mimic) return;
    const m = morph.mimic;
    if (m.rig.root.parent) m.rig.root.parent.remove(m.rig.root);
    if (typeof m.rig.dispose === "function") m.rig.dispose();
    morph.visual.root.position.set(0, 0, 0);
    morph.visual.root.scale.setScalar(1);
    morph.mimic = null;
  }

  function unmorph(silent) {
    if (mode !== "morph") return;
    endMimic();
    rig.remove(morph.visual.root);
    morph.visual.dispose();
    morph = null;
    mode = "human";
    setBodyVisible(rig, true);
    ctx.engine.physics.setGravity(baseGravity);
    if (!silent) sfx("warp", { volume: 0.6, detune: -300 });
  }

  function nearestPeer(reach, needFront) {
    const me = feet();
    const f = forward();
    let best = null;
    let bestD = reach;
    for (const p of roster()) {
      if (!p || !p.pos) continue;
      const dx = p.pos[0] - me[0];
      const dz = p.pos[2] - me[2];
      const d = Math.hypot(dx, dz);
      if (d > bestD || Math.abs(p.pos[1] - me[1]) > 6) continue;
      if (needFront && d > 1 && (dx * f[0] + dz * f[2]) / d < 0.3) continue;
      best = p;
      bestD = d;
    }
    return best;
  }

  // strike(kind, reach) — announce a hit on the nearest player in front of us. Whether it
  // lands is the target's own client's decision (applyHits below, on THEIR screen).
  function strike(kind, reach) {
    const target = nearestPeer(reach, true);
    if (!target) return false;
    hit = { id: ++hitSeq, target: target.id, k: kind };
    return true;
  }

  function act(kind) {
    actSeq += 1;
    return { n: actSeq, k: kind };
  }
  let lastAct = null;

  function attack() {
    if (mode !== "morph" || morph.cool > 0) return;
    const s = morph.species;
    if (s === "parrot") {
      if (!settings.parrotMimic) return;
      mimic();
      return;
    }
    const kind = ATTACK_KIND[s];
    if (!settings[HIT_KIND[kind].setting]) return;
    morph.attackT = 0;
    morph.cool = ATTACK_COOL[s];
    lastAct = act(kind);
    sfx(s === "cat" ? "whoosh" : "pop", { volume: 0.9, detune: s === "cat" ? 900 : s === "dog" ? -300 : -1400 });
    if (s === "alligator") ctx.engine.camera.shake(0.4, 0.25);
    const p = feet();
    props.swordHit([p[0], p[1] + 1.2, p[2]], forward(), ANIMALS[s].reach - 1.5, ATTACK_POWER[s]);
    strike(kind, ANIMALS[s].reach);
  }

  function mimic() {
    if (morph.mimic) { endMimic(); sfx("quack", { volume: 0.6, detune: 300 }); return; }
    const target = nearestPeer(ANIMALS.parrot.reach, false);
    if (!target) { toast("🦜 Nobody close enough to copy"); sfx("denied"); return; }
    morph.cool = ATTACK_COOL.parrot;
    morph.attackT = 0;
    const r = ctx.services.avatar.createRig(target.avatar || null);
    const root = r && (r.root || r.group || r.object3D || r);
    if (!root || !root.isObject3D) return;
    rig.add(root);
    morph.mimic = { id: target.id, name: target.name || "someone", rig: r.root ? r : { root, dispose: r.dispose }, avatar: target.avatar || null };
    // the parrot hops up onto the copy's shoulder
    morph.visual.root.position.set(1.1, 4.4, -0.2);
    morph.visual.root.scale.setScalar(0.5);
    const line = lastChat.get(target.id);
    if (line) speak(line);
    sfx("quack", { volume: 0.8, detune: 900 });
    lastAct = act("mimic");
    toast("🦜 You look just like " + morph.mimic.name + (line ? " — and you said it too!" : ""));
  }

  function speak(text) {
    say = { n: (say ? say.n : 0) + 1, t: text };
    sayLeft = 5;
    if (!sayLabel) sayLabel = labels.create([0, 7.4, 0], "", { parent: rig, bubble: true, scale: 1 });
    sayLabel.set(text);
    if (morph) morph.talk = 1.6;
  }

  // ---- incoming hits (we are the target) ----------------------------------------------
  function applyHits(dt) {
    sinceHurt += dt;
    if (sinceHurt > REGEN_DELAY_S && hp < HP_MAX) hp = Math.min(HP_MAX, hp + REGEN_PER_S * dt);
    const me = myId();
    const pos = feet();
    for (const p of roster()) {
      const st = p && p.state && p.state.tb;
      const h = st && st.hit;
      if (!h || typeof h.id !== "number") continue;
      const seen = seenHit.get(p.id);
      if (seen === undefined) { seenHit.set(p.id, h.id); continue; } // old news from before we arrived
      if (h.id <= seen) continue;
      seenHit.set(p.id, h.id);
      if (!me || h.target !== me) continue;
      const kind = HIT_KIND[h.k];
      // The checks that make this honest: this place allows it, they really are what can
      // do it, and they are close enough to have reached us.
      if (!kind || !settings[kind.setting] || !kind.needs(st) || !p.pos) continue;
      if (Math.hypot(p.pos[0] - pos[0], p.pos[2] - pos[2]) > kind.reach + 3) continue;
      hp -= kind.dmg;
      sinceHurt = 0;
      hud.hurt();
      sfx("oof", { volume: 1 });
      const dx = pos[0] - p.pos[0];
      const dz = pos[2] - p.pos[2];
      const d = Math.hypot(dx, dz) || 1;
      const push = h.k === "car" ? 46 : h.k === "chomp" ? 30 : 18;
      if (host && host.launch) host.launch([(dx / d) * push, h.k === "car" ? 30 : 14, (dz / d) * push]);
      toast((p.name || "Someone") + " " + kind.verb + " you!");
      if (hp <= 0) {
        hp = HP_MAX;
        player.kill("toolbox");
      }
    }
  }

  // ---- other players' looks, drawn on their rigs here ------------------------------------
  function remoteRoot(id) {
    for (const c of scene.children) if (c.userData && c.userData.peerId === id) return c;
    return null;
  }

  function clearDecor(d) {
    for (const k of ["car", "animal", "item"]) {
      if (d[k]) { if (d[k].root.parent) d[k].root.parent.remove(d[k].root); d[k].dispose(); d[k] = null; }
    }
    if (d.mimic) {
      if (d.mimic.root.parent) d.mimic.root.parent.remove(d.mimic.root);
      if (typeof d.mimic.dispose === "function") d.mimic.dispose();
      d.mimic = null;
    }
    if (d.bubble) { d.bubble.dispose(); d.bubble = null; }
    if (d.root) { setBodyVisible(d.root, true); d.root.scale.setScalar(1); }
  }

  function drawRemotes(dt) {
    const live = new Set();
    const peers = roster();
    for (const p of peers) {
      const st = p && p.state && p.state.tb;
      if (!st) continue;
      const root = remoteRoot(p.id);
      if (!root) continue;
      live.add(p.id);
      let d = remote.get(p.id);
      if (!d || d.root !== root) {
        if (d) clearDecor(d);
        d = { root, sig: "", car: null, animal: null, item: null, mimic: null, bubble: null, last: root.position.clone(), act: 0, attackT: -1, sayN: 0, sayLeft: 0 };
        remote.set(p.id, d);
      }
      const showMimic = settings.parrotMimic && st.m && st.m.mi ? st.m.mi : "";
      const sig = JSON.stringify([st.c || 0, st.m ? st.m.s : 0, st.h || 0, showMimic]);
      if (sig !== d.sig) {
        const keepBubble = d.bubble;
        d.bubble = null;
        clearDecor(d);
        d.bubble = keepBubble;
        d.sig = sig;
        if (st.c) {
          d.car = buildCar(THREE, st.c.l, st.c.p || null);
          root.add(d.car.root);
        } else if (st.m && ANIMALS[st.m.s]) {
          d.animal = buildAnimal(THREE, st.m.s);
          root.add(d.animal.root);
          if (showMimic) {
            const who = showMimic === myId() ? { avatar: ctx.services.avatar.getState() } : peers.find((q) => q.id === showMimic);
            const r = ctx.services.avatar.createRig(who ? who.avatar || null : null);
            const mroot = r && (r.root || r);
            if (mroot && mroot.isObject3D) {
              root.add(mroot);
              d.mimic = { root: mroot, dispose: r.dispose };
              d.animal.root.position.set(1.1, 4.4, -0.2);
              d.animal.root.scale.setScalar(0.5);
            }
          }
        } else if (st.h) {
          d.item = buildItem(THREE, st.h);
          const a = anchorOf(root);
          (a || root).add(d.item.root);
        }
        setBodyVisible(root, !(st.c || (st.m && ANIMALS[st.m.s])));
      }
      const sz = Number.isFinite(st.s) ? Math.max(0.5, Math.min(3, st.s)) : 1;
      root.scale.setScalar(sz);
      const moved = Math.hypot(root.position.x - d.last.x, root.position.z - d.last.z) / Math.max(dt, 1e-3);
      d.last.copy(root.position);
      if (st.a && st.a.n !== d.act) {
        if (d.act !== 0) d.attackT = 0;
        d.act = st.a.n;
      }
      if (d.attackT >= 0) {
        d.attackT += dt / (st.m ? ATTACK_S[st.m.s] || 0.5 : 0.4);
        if (d.attackT > 1) d.attackT = -1;
      }
      if (d.car) d.car.animate({ speed: moved, steer: 0 }, dt);
      if (d.animal) d.animal.animate({ speed: moved, air: false, attack: d.attackT, talk: 0, flap: 0 }, dt);
      if (d.item) d.item.animate(dt, { lit: st.lit !== false, full: st.full !== false });
      if (st.say && st.say.n !== d.sayN && typeof st.say.t === "string") {
        d.sayN = st.say.n;
        if (settings.parrotMimic) {
          if (!d.bubble) d.bubble = labels.create([0, 7.4, 0], "", { parent: root, bubble: true });
          d.bubble.set(st.say.t.slice(0, 80));
          d.sayLeft = 5;
        }
      }
      if (d.bubble) {
        d.sayLeft -= dt;
        if (d.sayLeft <= 0) { d.bubble.dispose(); d.bubble = null; }
      }
    }
    for (const [id, d] of remote) {
      if (!live.has(id)) { clearDecor(d); remote.delete(id); }
    }
  }

  // ---- per step ---------------------------------------------------------------------------
  function update(dt) {
    for (const k of Object.keys(timed)) {
      timed[k].left -= dt;
      if (timed[k].left <= 0) { delete timed[k]; sfx("ui_close", { volume: 0.5 }); toast("Your " + k + " boost wore off"); }
    }
    const pos = feet();
    const vel = player.velocity();
    const hs = Math.hypot(vel[0], vel[2]);
    const grounded = ctx.engine.physics.isGrounded();
    const yaw = rig.rotation.y;
    const yawRate = wrap(yaw - lastYaw) / Math.max(dt, 1e-3);
    lastYaw = yaw;

    if (mode === "car") {
      car.visual.animate({ speed: hs, steer: Math.max(-1, Math.min(1, yawRate / 3)) }, dt);
      carCool = Math.max(0, carCool - dt);
      if (settings.carsKnock && hs > 20 && carCool === 0 && strike("car", 4.2)) carCool = 1.5;
    }
    if (mode === "morph") {
      const m = morph;
      m.cool = Math.max(0, m.cool - dt);
      if (m.species === "alligator") {
        // the model lags the controller's facing; applyStats slows us while it catches up
        const diff = wrap(yaw - m.yaw);
        const step = Math.sign(diff) * Math.min(Math.abs(diff), GATOR_TURN * dt);
        m.yaw = wrap(m.yaw + step);
        m.turnLag = wrap(yaw - m.yaw);
        m.visual.root.rotation.y = -m.turnLag;
      }
      let flap = 0;
      if (m.species === "parrot") {
        const jumpHeld = ctx.engine.input.isJumpHeld();
        if (grounded) m.flaps = FLAPS;
        else if (jumpHeld && !jumpWas && m.flaps > 0 && host && host.launch) {
          m.flaps -= 1;
          host.launch([vel[0], 30, vel[2]]);
          sfx("whoosh", { volume: 0.35, detune: 1100 });
        }
        jumpWas = jumpHeld;
        // a glide: hold jump and the fall is slowed by the spread wings
        ctx.engine.physics.setGravity(!grounded && jumpHeld ? baseGravity * 0.3 : baseGravity);
        flap = !grounded ? (jumpHeld ? 1 : 0.4) : 0;
      }
      if (m.attackT >= 0) {
        m.attackT += dt / ATTACK_S[m.species];
        if (m.attackT > 1) m.attackT = -1;
      }
      m.talk = Math.max(0, m.talk - dt);
      m.visual.animate({ speed: hs, air: !grounded, attack: m.attackT, talk: m.talk > 0 ? 1 : 0, flap }, dt);
      if (m.mimic) {
        const mr = m.mimic.rig;
        if (typeof mr.setAnimState === "function") mr.setAnimState(!grounded ? "jump" : hs > 0.5 ? "walk" : "idle");
        if (typeof mr.update === "function") mr.update(dt);
      }
    }
    if (held) {
      if (held.swing >= 0) {
        held.swing += dt / 0.35;
        held.visual.root.rotation.x = held.swing < 1 ? -Math.sin(held.swing * Math.PI) * 1.6 : 0;
        if (held.swing >= 1) held.swing = -1;
      }
      if (held.type === "balloon") {
        // a big party balloon takes some of your weight
        ctx.engine.physics.setGravity(grounded ? baseGravity : baseGravity * 0.45);
        if (props.heat(handPos()) < 2.5) { putAway(); sfx("pop"); toast("💥 Your balloon popped!"); }
      }
      if (held && held.type === "torch" && !held.lit && props.heat(handPos()) < 2.5) { held.lit = true; sfx("whoosh", { volume: 0.5 }); }
      if (held && held.type === "bucket" && !held.full) {
        const under = ctx.engine.physics.raycast([pos[0], pos[1] + 0.5, pos[2]], [0, -1, 0], 3);
        if (under && deps.isWater(under.partId)) { held.full = true; sfx("whoosh", { volume: 0.5, detune: 500 }); toast("🪣 Filled up!"); }
      }
      if (held) held.visual.animate(dt, { lit: held.lit, full: held.full });
    }
    if (sayLabel) {
      sayLeft -= dt;
      if (sayLeft <= 0) { sayLabel.dispose(); sayLabel = null; }
    }
    applyStats();
    applyHits(dt);
    drawRemotes(dt);
    hud.setHp(anyHarm ? hp : null, HP_MAX);

    // offers: our own parked car
    let offer = null;
    if (car && mode !== "car" && Math.hypot(car.pos[0] - pos[0], car.pos[2] - pos[2]) < 6) {
      offer = { key: "drive", label: "Drive the car", fn: enterCar };
    }
    lastPos = pos;
    return offer;
  }

  // the action buttons for what we are right now; ids go back through onAction
  function actions() {
    if (mode === "car") return [{ id: "honk", label: "Honk", key: "F" }, { id: "out", label: "Get out", key: "X" }];
    if (mode === "morph") {
      const s = morph.species;
      const list = [];
      const allowed = s === "parrot" ? settings.parrotMimic : settings[HIT_KIND[ATTACK_KIND[s]].setting];
      if (allowed) list.push({ id: "attack", label: s === "parrot" && morph.mimic ? "Stop mimicking" : ATTACK_LABEL[s], key: "F" });
      list.push({ id: "unmorph", label: "Be me again", key: "X" });
      return list;
    }
    if (held) {
      const use = { ball: "Throw", balloon: "Let go", torch: "Wave torch", bucket: "Splash", sword: "Swing" }[held.type] || "Use";
      return [{ id: "use", label: use, key: "F" }, { id: "away", label: "Put away", key: "X" }];
    }
    return [];
  }

  function onAction(id) {
    if (id === "honk" && mode === "car") { sfx("quack", { volume: 1, detune: -1200 }); lastAct = act("honk"); }
    else if (id === "out") leaveCar();
    else if (id === "attack") attack();
    else if (id === "unmorph") unmorph();
    else if (id === "use") useHeld();
    else if (id === "away") putAway();
  }

  function primary() {
    if (mode === "car") onAction("honk");
    else if (mode === "morph") attack();
    else if (held) useHeld();
  }

  function secondary() {
    if (mode === "car") leaveCar();
    else if (mode === "morph") unmorph();
    else if (held) putAway();
  }

  // published: the compact public blob other clients draw us from (ARCHITECTURE §9: a
  // look and a claim, never a grant)
  function published() {
    const out = {};
    if (mode === "car") out.c = { l: car.cfg.look, p: car.cfg.color || null };
    if (mode === "morph") out.m = morph.mimic ? { s: morph.species, mi: morph.mimic.id } : { s: morph.species };
    if (held) { out.h = held.type; if (held.type === "torch" && !held.lit) out.lit = false; if (held.type === "bucket" && !held.full) out.full = false; }
    if (size() !== 1) out.s = size();
    if (hit) out.hit = hit;
    if (lastAct) out.a = lastAct;
    if (say) out.say = say;
    return out;
  }

  function state() {
    return {
      mode, hp, size: size(), held: held ? held.type : null, species: morph ? morph.species : null,
      car: car ? { driving: mode === "car", pos: (mode === "car" ? feet() : car.pos).slice(), look: car.cfg.look } : null,
      mimic: morph && morph.mimic ? morph.mimic.id : null, walk: player.getWalkSpeed(), jump: player.getJumpPower(),
      timed: Object.fromEntries(Object.entries(timed).map(([k, v]) => [k, v.value])),
    };
  }

  function actors() {
    const pos = feet();
    const vel = player.velocity();
    return {
      player: mode === "car" ? null : { pos, vel, moving: Math.hypot(vel[0], vel[2]) > 1 },
      car: mode === "car" ? { pos, vel } : null,
      torch: held && held.type === "torch" ? { pos: handPos(), lit: held.lit } : null,
    };
  }

  function dispose() {
    if (offChat) offChat();
    for (const d of remote.values()) clearDecor(d);
    remote.clear();
    if (mode === "morph") unmorph(true);
    removeCar();
    putAway();
    if (sayLabel) { sayLabel.dispose(); sayLabel = null; }
    setBodyVisible(rig, true);
    rig.scale.setScalar(1);
    player.setWalkSpeed(baseWalk);
    player.setJumpPower(baseJump);
    ctx.engine.physics.setGravity(baseGravity);
  }

  return {
    boost, spawnCar, enterCar, give, becomeAnimal, update, actions, onAction, primary, secondary,
    published, state, actors, dispose, speak,
    debugHit: (targetId, kind) => { hit = { id: ++hitSeq, target: targetId, k: kind }; },
  };
}
