// mg1.js - MINIGAME 1 "ZAP THE ARMY" (MINIGAMES.md Part B M1, STORY5.md): fight the military and turn them ALL into
// platypie. Level 16's base (the shared "fort16" world, its "combat" soldiers and "tanks16" tanks) on a late golden
// afternoon; the platypus arrives at the torn fence gap glowing cyan with the transform kit (src/minigames/kit-transform.js):
// ZAP (F / left mouse / Fire) and a one-tap BURST (R / Scream). Every soldier, officer and tank that is turned pops into a
// platypus (bloodless: a swirl, pink fluff, a squeak) and joins a conga line behind you.
//
// Flow (each zone is a checkpoint; turned ones stay turned on a respawn; the next zone spawns when you walk in):
//   intro (Wizard Wobble + one soldier turned to SHOW the goal) -> gate (8 soldiers) -> motorpool (6 soldiers + 2 tanks,
//   6 zaps each) -> barracks (6 sleepy soldiers in pyjamas: free zaps) -> yard (8 soldiers + 3 officers [2 zaps: the cap
//   flies off] + BIG BERTHA [10 zaps]) -> hq (2 soldiers + 1 officer at the door, then THE GENERAL upstairs, 5 zaps,
//   running round his desk) -> flag (the HQ flag becomes a platypus flag, everyone cheers) -> "THE WHOLE ARMY IS PLATYPIE."
// 30 soldiers + 4 officers + 3 tanks + 1 general = 38. Board: time (the run clock; respawns do not stop it).
//
// Everything this minigame changes on the SHARED worlds (fort16 / combat / tanks16, also used by Level 16) is undone in
// exit(): night level, alarm, searchlights, doors, sleepers, the HQ / barracks door bars, combat tuning, tanks, colliders.
// House style: STEPS + skipTo, hardStop() at the top of every beat starter, gen guards (createGen) on every timer.
import { createCombat } from "../combat.js";
import { createFort16 } from "../fort16.js";
import { createTanks16 } from "../tanks16.js";
import { createSound16 } from "../sound16.js";
import { createTransformKit } from "./kit-transform.js";
import { createHints, createGen, forTouch } from "./mgkit.js";
import { createMg1Sound } from "./mg1-sound.js";

export const meta = { n: 1, title: "ZAP THE ARMY", kicker: "MINIGAME 1", board: "time" };

const STEPS = ["intro", "gate", "motorpool", "barracks", "yard", "bertha", "hq", "general", "flag", "done"];
const ZONES = ["gate", "motorpool", "barracks", "yard", "hq"];
const TOTAL = 38;
const PI = Math.PI;
const CAM_DIST = 6.0, CAM_PITCH = 0.44;   // a little higher and farther than Level 16: the soldiers ahead stay in view
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// ---- the army, zone by zone: [kind, x, z, options]. kinds: soldier, officer, pyjama, tank, bertha, general
const ARMY = {
  gate: [
    ["soldier", -13, 8.5, { post: true, yaw: PI, demo: true }],
    ["soldier", -24, 7, { route: "fenceA" }], ["soldier", 2, 5, { route: "fenceB" }], ["soldier", -28, 17, { route: "fenceC" }],
    ["soldier", 7, 12, { route: "fenceD" }], ["soldier", 15, 9, { post: true, yaw: -PI / 2 }],
    ["soldier", -31.5, 7.4, { post: true, yaw: 0.6 }], ["soldier", 31.5, 7.4, { post: true, yaw: -0.6 }],
  ],
  motorpool: [
    ["tank", -16, 30, { i: 0, yaw: 0.8 }], ["tank", 6, 44, { i: 1, yaw: -1.2 }],
    ["soldier", -18, 24, { route: "motorA" }], ["soldier", 0, 40, { route: "motorB" }], ["soldier", -14, 48, { route: "motorC" }],
    ["soldier", -2, 32, { route: "patrolMotor" }], ["soldier", 10, 28, { post: true, yaw: PI }], ["soldier", -23, 35, { post: true, yaw: PI / 2 }],
  ],
  barracks: [
    ["pyjama", -8, 60.5], ["pyjama", -9.6, 58], ["pyjama", -6.4, 55.5], ["pyjama", -8, 53], ["pyjama", -9.6, 50.5], ["pyjama", -6.4, 48],
  ],
  yard: [
    ["soldier", -30, 68], ["soldier", -30, 75], ["soldier", -27, 81], ["soldier", -25, 87], ["soldier", 26, 64.5], ["soldier", 24, 80], ["soldier", 27, 86], ["soldier", 21, 90],
    ["officer", -12, 80], ["officer", 12, 72], ["officer", -1, 91],
    ["bertha", 29, 71, { i: 2, yaw: -PI / 2 }],
  ],
  hq: [
    ["soldier", 1.6, 83.2], ["soldier", 6.6, 83.4], ["officer", 4, 82.4],
    ["general", 9.7, 86.9],
  ],
};
// where each zone starts (the checkpoint), and where you walk in (the trigger + marker for the zone before it)
const CP = {
  gate: { x: -14, z: 5.2, yaw: 0, label: "The fence" },
  motorpool: { x: -8, z: 21.5, yaw: 0, label: "The motor pool" },
  barracks: { x: -8, z: 37.6, yaw: 0, label: "The barracks" },
  yard: { x: -8, z: 69.5, yaw: 0, label: "The yard" },
  hq: { x: 3, z: 79, yaw: 0, label: "Headquarters" },
};
const GO = {
  motorpool: { x: -8, z: 23, r: 0, text: "Run to the motor pool!", say: "The motor pool. Tanks take SIX zaps. Or BURST them!" },
  barracks: { x: -8, z: 39.8, r: 5.5, text: "Go to the barracks door!", say: "Shh... the barracks. They're all still in their pyjamas!" },
  yard: { x: -8, z: 62.2, r: 0, text: "Through the far door, to the yard!", say: "The yard! And that's BIG BERTHA. Ten zaps for her." },
};
const DESK = [[9.7, 86.9], [13.7, 86.9], [13.7, 90.4], [9.7, 90.4]];
const TINT = { soldier: 0x6f6a3c, officer: 0x5d5a34, pyjama: 0x8a7a5a, tank: 0x667040, bertha: 0x5f6b3a, general: 0x6b4a30 };
const HP = { soldier: 1, pyjama: 1, officer: 2, tank: 6, bertha: 10, general: 5 };
const SIZE = { soldier: 1.4, pyjama: 1.4, officer: 1.4, tank: 4.5, bertha: 5.2, general: 1.6 };

export function createLevel(ctx) {
  const { THREE, player, platypus, cam, ui, cinema } = ctx;
  const audio = ctx.audio, music = ctx.music, ab = ctx.abilities, health = ctx.health, checkpoint = ctx.checkpoint;
  function A(name, a, b, c, d) { const f = audio && audio[name]; if (typeof f !== "function") return undefined; try { return f.call(audio, a, b, c, d); } catch (e) { return undefined; } }
  function FX(name, a, b, c, d, e, g) { const f = ctx.fx && ctx.fx[name]; if (typeof f !== "function") return undefined; try { return f.call(ctx.fx, a, b, c, d, e, g); } catch (err) { return undefined; } }
  function M(name, a, b) { const f = music && music[name]; if (typeof f !== "function") return undefined; try { return f.call(music, a, b); } catch (e) { return undefined; } }
  function S(name, a, b) { const f = snd && snd[name]; if (typeof f !== "function") return undefined; try { return f.call(snd, a, b); } catch (e) { return undefined; } }
  function F(v) { const a = ctx.camera.aspect || 1.78; if (a >= 1.3) return v; return Math.min(80, (2 * Math.atan((Math.tan((v * PI) / 360) * 1.3) / a) * 180) / PI); }
  const ft = (s) => forTouch(s, ctx.touch);
  const panOf = (x, z) => (ctx.bearing ? clamp(Math.sin(ctx.bearing(x, z)), -1, 1) : 0);
  const dist2 = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);

  let fort = null, combat = null, tanks = null, s16 = null, snd = null, tk = null, P = null;
  const root = new THREE.Group(); root.name = "mg1";
  const hints = createHints(ui, ctx), G = createGen(ctx);
  let step = "boot", zone = -1, zoneDone = false, goTo = null, alarmOn = false, musState = "", musT = 0, glowT = 0, shoutT = 0;
  let goal = null, goalAt = null, demo = null, general = null, berthaT = null, finaleDone = false, flagIsPlaty = false;
  let saved = null, addedCols = [], startedAt = 0;
  const zoneTargets = [[], [], [], [], []];
  const shrinkTanks = [];
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), genAnchor = new THREE.Vector3();

  // =====================================================================================================
  // props: the HQ flag (army star -> platypus) and the caps (officers' caps fly off; the general keeps a tiny one)
  // =====================================================================================================
  const uFlagT = { value: 0 };
  let flag = null, flagMatArmy = null, flagMatPlaty = null, caps = null;
  const capFly = [];           // { i, x, y, z, vx, vy, vz, rx, rs, t }
  function flagTexture(platy) {
    const cv = document.createElement("canvas"); cv.width = 256; cv.height = 160;
    const g = cv.getContext("2d");
    if (!platy) {
      g.fillStyle = "#56603a"; g.fillRect(0, 0, 256, 160);
      g.fillStyle = "#3f4729"; for (let i = 0; i < 4; i++) g.fillRect(0, i * 40 + 30, 256, 6);
      g.fillStyle = "#f2efe6"; g.beginPath();
      for (let i = 0; i < 10; i++) { const r = i % 2 ? 22 : 54, a = -PI / 2 + (i * PI) / 5; g.lineTo(128 + Math.cos(a) * r, 82 + Math.sin(a) * r); }
      g.closePath(); g.fill();
    } else {
      g.fillStyle = "#ffe7b8"; g.fillRect(0, 0, 256, 160);
      g.fillStyle = "#ff8fc8"; g.fillRect(0, 0, 256, 18); g.fillRect(0, 142, 256, 18);
      // a happy platypus: tail, body, bill, eye, feet
      g.fillStyle = "#5a3d28"; g.beginPath(); g.ellipse(70, 92, 40, 20, -0.15, 0, PI * 2); g.fill();
      g.fillStyle = "#7a5436"; g.beginPath(); g.ellipse(128, 84, 58, 34, 0, 0, PI * 2); g.fill();
      g.fillStyle = "#c9a77a"; g.beginPath(); g.ellipse(132, 100, 40, 14, 0, 0, PI * 2); g.fill();
      g.fillStyle = "#2c2a2e"; g.beginPath(); g.ellipse(202, 80, 32, 13, 0.08, 0, PI * 2); g.fill();
      g.fillStyle = "#111"; g.beginPath(); g.arc(166, 70, 5, 0, PI * 2); g.fill();
      g.fillStyle = "#fff"; g.beginPath(); g.arc(167.5, 68.5, 1.8, 0, PI * 2); g.fill();
      g.fillStyle = "#5a3d28"; g.fillRect(100, 110, 14, 12); g.fillRect(146, 110, 14, 12);
      g.fillStyle = "#3a2418"; g.font = "bold 22px sans-serif"; g.textAlign = "center"; g.fillText("PLATYPIE!", 128, 38);
    }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return t;
  }
  function buildProps() {
    const geo = new THREE.PlaneGeometry(2.4, 1.5, 12, 4).translate(1.2, 0, 0);
    const mk = (platy) => {
      const m = new THREE.MeshStandardMaterial({ map: flagTexture(platy), side: THREE.DoubleSide, roughness: 0.85 });
      m.onBeforeCompile = (sh) => {
        sh.uniforms.uFlagT = uFlagT;
        sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform float uFlagT;")
          .replace("#include <begin_vertex>", "#include <begin_vertex>\nfloat fk = position.x / 2.4;\ntransformed.z += sin(position.x * 2.6 - uFlagT * 5.0) * 0.16 * fk;\ntransformed.y -= fk * fk * 0.12;");
      };
      m.customProgramCacheKey = () => "mg1flag";
      return m;
    };
    flagMatArmy = mk(false); flagMatPlaty = mk(true);
    flag = new THREE.Mesh(geo, flagMatArmy);
    flag.position.set(-2, 8.1, 76); flag.rotation.y = PI; flag.castShadow = true; flag.name = "mg1Flag";
    root.add(flag);
    // the cap: a crown + a brim + a gold badge, one InstancedMesh (6: four flying, the general's, spare)
    const crown = new THREE.CylinderGeometry(0.15, 0.13, 0.12, 12).translate(0, 0.06, 0);
    const top = new THREE.CylinderGeometry(0.2, 0.15, 0.05, 12).translate(0, 0.14, 0.01);
    const brim = new THREE.CylinderGeometry(0.13, 0.13, 0.02, 10, 1, false, -PI / 2, PI).scale(1, 1, 0.9).translate(0, 0.01, 0.08);
    const parts = [crown, top, brim];
    const cols = [0x3a4130, 0x3a4130, 0x1c1c18];
    const merged = new THREE.BufferGeometry();
    const pos = [], col = [], idx = [];
    let base = 0;
    const c = new THREE.Color();
    parts.forEach((p, k) => {
      const gi = p.index ? p : p.toNonIndexed();
      const pa = gi.attributes.position;
      c.set(cols[k]);
      for (let i = 0; i < pa.count; i++) { pos.push(pa.getX(i), pa.getY(i), pa.getZ(i)); col.push(c.r, c.g, c.b); }
      if (gi.index) for (let i = 0; i < gi.index.count; i++) idx.push(gi.index.getX(i) + base);
      base += pa.count;
    });
    merged.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    merged.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    merged.setIndex(idx);
    merged.computeVertexNormals();
    caps = new THREE.InstancedMesh(merged, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), 6);
    caps.name = "mg1Caps"; caps.frustumCulled = false; caps.castShadow = true;
    caps.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < 6; i++) caps.setMatrixAt(i, ZERO);
    caps.count = 6;
    root.add(caps);
  }
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  const capM = new THREE.Matrix4(), capQ = new THREE.Quaternion(), capE = new THREE.Euler(), capP = new THREE.Vector3(), capS = new THREE.Vector3();
  function setFlag(platy) { flagIsPlaty = !!platy; if (flag) flag.material = platy ? flagMatPlaty : flagMatArmy; }
  function throwCap(t) {
    let slot = -1;
    for (let i = 0; i < 4; i++) if (!capFly.some((c) => c.i === i)) { slot = i; break; }
    if (slot < 0) return;
    const a = Math.random() * PI * 2;
    capFly.push({ i: slot, x: t.x, y: t.y + 1.75, z: t.z, vx: Math.sin(a) * 1.5, vy: 5.5, vz: Math.cos(a) * 1.5, rx: 0, rs: 9 + Math.random() * 6, t: 0 });
    S("capPop", panOf(t.x, t.z));
    v1.set(t.x, t.y + 1.8, t.z); FX("sparkle", v1, 0xfff2a8, 8);
    ui.call("CAP OFF!", "one more zap", "good");
  }
  function updateCaps(dt) {
    let dirty = false;
    for (let k = capFly.length - 1; k >= 0; k--) {
      const c = capFly[k];
      c.t += dt; c.vy -= 12 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt; c.rx += c.rs * dt;
      const gy = fort ? fort.heightAt(c.x, c.z) : 0;
      if (c.y < gy + 0.05) { c.y = gy + 0.05; c.vy = 0; c.vx *= 0.8; c.vz *= 0.8; c.rs *= 0.8; }
      const s = c.t > 2.2 ? Math.max(0, 1 - (c.t - 2.2) / 0.4) : 1;
      if (s <= 0) { caps.setMatrixAt(c.i, ZERO); capFly.splice(k, 1); dirty = true; continue; }
      capE.set(c.rx, c.rx * 0.3, 0); capQ.setFromEuler(capE);
      capM.compose(capP.set(c.x, c.y, c.z), capQ, capS.set(s, s, s));
      caps.setMatrixAt(c.i, capM); dirty = true;
    }
    // the general's tiny peaked cap, on his platypus head
    const pie = general && general.turned ? general.pie : null;
    if (pie && pie.age >= 0) {
      const s = pie.size, sy = Math.sin(pie.yaw), cy = Math.cos(pie.yaw);
      capE.set(-0.25, pie.yaw, 0); capQ.setFromEuler(capE);
      capM.compose(capP.set(pie.x + sy * 0.25 * s, pie.y + pie.hop + 0.19 * s, pie.z + cy * 0.25 * s), capQ, capS.setScalar(0.62 * s));
      caps.setMatrixAt(4, capM); dirty = true;
    }
    if (dirty) caps.instanceMatrix.needsUpdate = true;
  }

  // =====================================================================================================
  // build / world
  // =====================================================================================================
  function build() {
    s16 = ctx.shared("sound16", () => createSound16(ctx));
    combat = ctx.shared("combat", () => createCombat(ctx));
    fort = ctx.shared("fort16", () => createFort16(ctx));
    tanks = ctx.shared("tanks16", () => createTanks16(ctx, fort));
    snd = ctx.shared("mg1sound", () => createMg1Sound(ctx));
    P = fort.P;
    tk = createTransformKit(ctx, { crowdMax: 48, total: TOTAL, label: "turned", army: "Platypie", spectacle: 1.2,
      zap: { rate: 4, range: 18, assist: 0.35, color: 0x8ff7ff, label: "Zap" }, burst: { radius: 6, cooldown: 7, power: 3, label: "BURST" } });
    tk.setWorld(fort);
    tk.onTurn = onTurned;
    tk.onZap = onZapped;
    tk.onBurst = (n) => { hints.progressed(); if (n >= 3) ui.call("BURST x" + n + "!", "", "good"); if (!alarmOn) raiseAlarm(); };
    tk.onAllTurned = () => { const g = G.gen; G.after(1.0, () => { if (g === G.gen) startFinale(); }); };
    buildProps();
    if (ctx.debug) ctx.debug.mg1 = { fort, combat, tanks, tk, snd, root, get zone() { return zone; }, get general() { return general; }, setup: (n) => skipTo(n) };
  }

  // Everything back to nothing, behind black. Every beat starter begins here.
  function hardStop() {
    G.bump();
    cinema.reset();
    cinema.fade("black", 0);
    cinema.tint(null);
    ctx.clearTimers();
    ctx.setTimeScale(1, 0);
    ui.clearSpeech();
    ui.showHud(false);
    ui.setObjective(null); hints.clear();
    ui.setAction(null);
    ui.boss.hide(); ui.setPing(null); ui.setTricks(null);
    ctx.setSpeaker(null);
    clearGoal();
    if (tk) { tk.guide(false); tk.disable(); }
    A("siren", false, "base"); A("stopAmbience");
    ab.cancel();
    ab.potion.disable(); ab.scream.disable(); ab.shoot.disable();
    ab.scream.onStart = ab.scream.onCharge = ab.scream.onRelease = ab.scream.onFizzle = ab.scream.onCancel = null;
    ab.shoot.onFire = null; ab.shoot.onEmpty = null;
    ab.targets = null;
    ab.buttons({});
    health.disable(); health.shield = false; health.onHurt = null; health.onDeath = null;
    checkpoint.clear();
    if (ctx.gear) ctx.gear.clear();
    platypus.reset();
    platypus.group.visible = true;
    player.scripted = false; player.hidden = false; player.enabled = false; player.carrying = false;
    player.maxSpeed = 3.4; player.lock = 0; player.face = null; player.canJump = true; player.canDive = true;
    player.kx = player.kz = 0; player.invuln = 0;
    player.stop();
    cam.wantDist = CAM_DIST; cam.pitch = CAM_PITCH;
    goTo = null;
  }
  function setGoal(x, y, z, hex) {
    goalAt = goalAt || { x: 0, y: 0, z: 0 }; goalAt.x = x; goalAt.y = y; goalAt.z = z;
    if (goal && goal.set) { goal.set(x, y, z); return; }
    goal = FX("beacon", x, y, z, hex === undefined ? 0xffe08a : hex) || null;
  }
  function clearGoal() { if (goal && goal.remove) goal.remove(); goal = null; goalAt = null; }
  function line(text, secs, who) { cinema.caption(text, secs || 3, { who: who === undefined ? "Wizard Wobble" : who }); }

  function toFort() {
    if (!fort.group.parent || ctx.world !== fort) {
      fort.group.add(combat.group, tanks.group, root, tk.group);
      combat.setWorld(fort);
      ctx.setWorld(fort);
      FX("setGround", fort.heightAt, null);
    } else {
      for (const o of [combat.group, tanks.group, root, tk.group]) if (o.parent !== fort.group) fort.group.add(o);
    }
  }
  // the base as THIS minigame wants it (a fresh run from zone 0, or a skipTo setup)
  function baseState() {
    fort.reset();
    fort.setNight(0.15, 0);
    fort.alarm(false);
    for (const L of fort.searchlights) { L.on = false; L.track(null); }
    if (fort.l16Bar) fort.l16Bar.on = false;
    if (fort.l16Hq) fort.l16Hq.on = false;
    combat.reset(); combat.onEvent = onCombat; combat.frozen = false;
    combat.maxShooters = 2; combat.bulletDamage = 1; combat.damageScale = 1; combat.viewScale = 1; combat.aimScale = 1; combat.seenRate = 1; combat.bodyTTL = 12;
    tanks.reset(); tanks.onEvent = null;
    shrinkTanks.length = 0;
    tk.reset();
    for (const z of zoneTargets) z.length = 0;
    capFly.length = 0; for (let i = 0; i < 6; i++) caps.setMatrixAt(i, ZERO); caps.instanceMatrix.needsUpdate = true;
    setFlag(false);
    zone = -1; zoneDone = false; alarmOn = false; demo = null; general = null; berthaT = null; finaleDone = false;
  }

  // =====================================================================================================
  // the army: spawning a zone and its targets
  // =====================================================================================================
  function sp(kind, x, z, o) { try { return combat.spawn(kind, x, z, o); } catch (e) { return null; } }
  const R = (n) => (n ? fort.routes[n] : null);
  function addTarget(zi, kind, x, z, o, live) {
    o = o || {};
    const base = { kind, zone: zi, hp: HP[kind], size: SIZE[kind], tint: TINT[kind], paint: kind === "general" ? 0xffd24a : kind === "officer" ? 0xd8c070 : null,
      aimY: kind === "tank" || kind === "bertha" ? 1.6 : kind === "pyjama" ? 0.9 : 1.1, r: kind === "tank" || kind === "bertha" ? 1.8 : 0.5 };
    let t;
    if (!live) {
      // a zone that is already done (a skipTo setup): just its platypie, where the army stood
      if (kind === "bertha") { x = 20; z = 72; } // out of her shed (not on its roof)
      t = tk.addTarget(Object.assign(base, { x, z, y: kind === "general" ? fort.heightAt(12, 89) : undefined }));
      tk.turn(t, { quiet: true });
      if (kind === "general") general = t;
      zoneTargets[zi].push(t);
      return t;
    }
    let ref = null;
    if (kind === "tank" || kind === "bertha") {
      const heavy = kind === "bertha";
      ref = tanks.spawn(o.i, x, z, { yaw: o.yaw || 0, mode: heavy ? "hunt" : "guard", route: heavy ? R("bertha") : null, heavy });
    } else if (kind === "pyjama") {
      ref = sp("soldier", x, z, { yaw: PI, passive: true, hp: 999, squad: 30 + zi });
      // they stumble down the aisle to the south door; the card table blocks the middle of the aisle (z 51.5..52.9), so
      // first round it on one side (they used to walk into it and stay there for good), then on to the door
      if (ref) { ref.mg1Pj = 1; ref.goto(x < -8 || (x === -8 && z > 55) ? -9.9 : -6.1, Math.min(z, 50.2), false); }
    } else if (kind === "general") {
      ref = sp("officer", x, z, { yaw: PI / 2, passive: true, hp: 999, squad: 40 });
      if (ref) { ref.mg1General = true; ref.deskI = 1; ref.goto(DESK[1][0], DESK[1][1], true); }
    } else {
      const ok = { yaw: o.yaw === undefined ? (x < 0 ? PI / 2 : -PI / 2) : o.yaw, hp: 999, squad: 10 + zi, alert: zi >= 3 || alarmOn, post: !!o.post };
      if (o.route) { ok.route = R(o.route); ok.loop = true; }
      ref = sp(kind === "officer" ? "officer" : "soldier", x, z, ok);
    }
    if (!ref) return null;
    t = tk.addTarget(Object.assign(base, { ref, onHit: onHit }));
    t.data = { tank: kind === "tank" || kind === "bertha" ? ref : null };
    if (o.demo) demo = t;
    if (kind === "general") general = t;
    if (kind === "bertha") berthaT = t;
    zoneTargets[zi].push(t);
    return t;
  }
  let quietSetup = false;
  function quietTurn(t) { quietSetup = true; try { tk.turn(t, { quiet: true }); } finally { quietSetup = false; } }
  function spawnZone(zi, live) {
    const list = ARMY[ZONES[zi]];
    quietSetup = !live;
    try { for (const a of list) addTarget(zi, a[0], a[1], a[2], a[3], live); } finally { quietSetup = false; }
    if (live && ZONES[zi] === "barracks") { for (const s of fort.sleepers) fort.wake(s.i); }
  }
  function zoneLeft(zi) { let n = 0; for (const t of zoneTargets[zi]) if (!t.turned) n++; return n; }

  // =====================================================================================================
  // hits and turns
  // =====================================================================================================
  function onHit(t, left, how) {
    hints.progressed();
    const k = t.kind;
    if (k === "officer" && left > 0 && !t.data.capOff) { t.data.capOff = true; throwCap(t); }
    if (k === "tank" || k === "bertha") {
      const tank = t.data.tank;
      if (tank) tank.dip = 0.6;
      v1.set(t.x, t.y + 1.3 * (k === "bertha" ? 1.25 : 1), t.z);
      FX("sparkle", v1, 0xff7ad0, 10); FX("hitBurst", v1, 0xffa8e8);
      A("armorClank", 0.35);
      if (k === "bertha") ui.boss.set(left / t.maxHp);
      else if (left > 0) ui.call("TANK " + (t.maxHp - left) + " / " + t.maxHp, "keep zapping!", "good");
    }
    if (k === "general") {
      ui.boss.set(left / t.maxHp);
      if (left > 0) { shoutT = 0; line(left === 4 ? "Not my medals!" : left === 3 ? "NOT MY MEDALS!" : left === 2 ? "I am a GENERAL!" : "Noooo! My medals!", 1.8, "The General"); }
    }
  }
  function onTurned(t) {
    if (quietSetup) return;
    hints.progressed();
    const k = t.kind;
    if (k === "tank" || k === "bertha") {
      const tank = t.data && t.data.tank;
      if (tank) {
        if (tank.engine) { try { tank.engine.stop(); } catch (e) { /* gone */ } tank.engine = null; }
        try { tanks.kill(tank, true); } catch (e) { /* gone */ }
        tank.smokeT = 1e9;
        shrinkTanks.push({ tank, t: 0, s0: tank.scale });
      }
      S("tankBwomp", panOf(t.x, t.z));
      cinema.shake(0.03, 0.5);
      ui.call(k === "bertha" ? "BIG BERTHA IS A PLATYPUS!" : "TANK -> PLATYPUS!", "", "good");
      if (k === "bertha") ui.boss.hide();
    } else {
      S("squeak", panOf(t.x, t.z));
    }
    if (k === "general") { ui.boss.hide(); line("...quack?", 1.6, "The General"); }
    if (t === demo) return;
    refreshObjective();
  }
  function onZapped(t) {
    if (!alarmOn && t && step !== "intro") raiseAlarm();
  }
  function raiseAlarm() {
    if (alarmOn) return;
    alarmOn = true;
    fort.alarm(true);
    A("siren", true, "base");
    for (const e of combat.enemies) if (e.alive && !e.passive && e.alert) e.alert(player.x, player.z);
    mus("combat", 0.55);
  }
  function onCombat(type, e) {
    if (type === "arrived" && e && e.mg1Pj === 1 && e.alive) {
      e.mg1Pj = 2;
      e.goto(-8 + (Math.random() - 0.5) * 3.2, 36.4 + Math.random() * 2.2, false);
    } else if (type === "arrived" && e && e.mg1General && e.alive) {
      e.deskI = (e.deskI + 1) % 4;
      const D = DESK[e.deskI];
      e.goto(D[0], D[1], true);
    } else if (type === "spotted" && !alarmOn && step !== "intro") raiseAlarm();
  }

  // =====================================================================================================
  // the beats
  // =====================================================================================================
  function start() {
    const g = G.gen;
    cinema.titleCard({ kicker: "MINIGAME 1", title: meta.title }, () => { if (g === G.gen) startIntro(); });
  }
  function setupRun(zi) {
    hardStop();
    toFort();
    baseState();
    for (let i = 0; i < zi; i++) spawnZone(i, false);
    if (zi >= 3) fort.farDoor.open(true);
    if (zi >= 1) { alarmOn = false; }
  }
  function startIntro() {
    setupRun(0);
    step = "intro";
    spawnZone(0, true);
    zone = 0;
    combat.frozen = true;
    player.teleport(CP.gate.x, CP.gate.z, CP.gate.yaw);
    tk.showMeter(true);
    ui.showHud(true);
    const g = G.gen, D = demo;
    cinema.play([
      { fade: "clear", dur: 0.8 },
      { shot: { pos: [-18.5, 2.6, -3.6], look: [-13, 1.3, 8], fov: F(48), to: { pos: [-16.6, 2.1, -1.4] }, dur: 5, ease: "inOut" }, hold: false },
      { caption: "They kept chasing platypuses. Let's give them a taste of it.", who: "Wizard Wobble", dur: 3.2 },
      { call: () => {
        if (!D || D.turned) return;
        platypus.fire && platypus.fire();
        v1.set(player.x, player.y + 0.35, player.z + 0.4); v2.set(D.x, D.y + 1.1, D.z);
        FX("tracer", v1, v2, 140, 0x8ff7ff); FX("sparkle", v2, 0x8ff7ff, 8); A("zapFire"); A("zapHit");
        tk.zap(D, 9);
      } },
      { wait: 1.5 },
      { caption: "ZAP! A platypus. Now turn EVERYONE into a platypus!", who: "Wizard Wobble", dur: 2.8 },
      { shot: { pos: [-12, 8.5, 2.5], look: [2, 0, 40], fov: F(56), to: { pos: [-9, 10.5, 5.5] }, dur: 3, ease: "inOut" }, hold: false },
      { caption: "38 soldiers and tanks. Zap them ALL.", narr: true, dur: 2.6 },
    ], { skippable: true, onDone: () => { if (g === G.gen) { if (D && !D.turned) tk.turn(D, { quiet: true }); startZone(0, true, true); } } });
  }
  // a zone begins: its army is there (spawned on entry), its checkpoint is set, the weapons are on
  function faceNearest(zi) {
    let best = null, bd = 1e9;
    for (const t of zoneTargets[zi]) { if (t.turned || t.targetable === false) continue; const d = dist2(t.x, t.z, player.x, player.z); if (d < bd) { bd = d; best = t; } }
    if (best && bd > 0.5) player.teleport(player.x, player.z, Math.atan2(best.x - player.x, best.z - player.z));
  }
  function startZone(zi, alreadySpawned, faceIt) {
    const name = ZONES[zi];
    if (!alreadySpawned) spawnZone(zi, true);
    zone = zi; zoneDone = false; goTo = null;
    step = name === "yard" && berthaT && !berthaT.turned ? "yard" : name;
    combat.frozen = false;
    clearGoal();
    kit();
    const C = CP[name];
    checkpoint.set("z" + zi, { x: C.x, z: C.z, yaw: C.yaw, label: C.label, silent: zi === 0, restore });
    tk.guide(true, { filter: (t) => t.zone === zi || (t.zone < zi && !t.turned) });
    if (faceIt) faceNearest(zi);
    if (name === "yard" && berthaT && !berthaT.turned) { ui.boss.show("BIG BERTHA", 1); ui.boss.set(berthaT.hp / berthaT.maxHp); }
    mus(name === "yard" ? "boss" : "combat", name === "barracks" ? 0.35 : 0.6);
    if (name === "yard" || name === "hq") raiseAlarm();
    refreshObjective();
    setZoneHints(name);
    try { ctx.saveSpot && ctx.saveSpot(name); } catch (e) { /* minigames: no spot */ }
    ui.showHud(true);
    player.enabled = true;
    cinema.fade("clear", 0.6);
  }
  function kit() {
    health.enable({ max: 6, hearts: true, regen: 0.25, regenDelay: 5, label: "Health" });
    ab.buttons({ fireLabel: "Zap", screamLabel: "Burst" });
    tk.enable();
    applyAssist();
  }
  function applyAssist() {
    const t = checkpoint.tries || 0;
    combat.aimScale = t >= 3 ? 1.2 : 1;
    tanks.assist = t >= 3 ? 1 : 0;
    combat.damageScale = t >= 6 ? 0.6 : 1;
  }
  function restore() { applyAssist(); if (berthaT && !berthaT.turned && zone === 3) ui.boss.show("BIG BERTHA", 1); return true; }
  function setZoneHints(name) {
    const T = !!ctx.touch;
    const H = {
      gate: [T ? "Follow the glowing marker to the next soldier. Hold the red ZAP button!" : "Follow the glowing marker to the next soldier. Hold F (or click on him) to ZAP!",
        T ? "Tap the purple BURST button: it turns everyone close to you at once!" : "Press R for a BURST: it turns everyone close to you at once!"],
      motorpool: ["A tank takes 6 zaps. Keep zapping! Step out of the red circle when it aims.", T ? "Stand close and tap BURST: a BURST is 3 zaps at once." : "Stand close and press R: a BURST is 3 zaps at once."],
      barracks: ["The sleepy soldiers are coming out of the barracks. Zap them!", "Some are still inside: walk in through the barracks door and zap them."],
      yard: ["Zap the soldiers, then BIG BERTHA (the big tank). Red circle = move!", "Officers lose their cap first: zap them twice."],
      hq: ["Up the stairs inside HQ, then into the office. THE GENERAL is there!", "Follow the marker: in the door, up the stairs, along the corridor."],
    };
    const h = H[name];
    if (h) hints.set(h[0], h[1]);
  }
  function refreshObjective() {
    if (step === "boot" || step === "done" || step === "flag" || step === "intro") return;
    const n = tk.turned, name = ZONES[zone];
    let text;
    if (goTo) text = goTo.text;
    else if (name === "gate") text = "Zap every soldier into a platypus!";
    else if (name === "motorpool") text = "Zap the soldiers and the TANKS!";
    else if (name === "barracks") text = "Zap the sleepy soldiers at the door!";
    else if (name === "yard") text = berthaT && !berthaT.turned ? "Zap the yard and BIG BERTHA!" : "Zap everyone in the yard!";
    else if (name === "hq") text = general && !general.turned && zoneLeft(4) <= 1 ? "Upstairs! Turn THE GENERAL!" : "Zap the HQ guards!";
    else text = "Zap every soldier and tank into a platypus!";
    const keys = ctx.touch ? "Hold ZAP · tap BURST" : "F / click: ZAP · R: BURST";
    hints.objective(text + n, text + " (" + n + " / " + TOTAL + ")", keys);
  }
  // the zone is clear: on to the next one (walk in to spawn it), or straight on in the yard -> HQ
  function zoneClear() {
    zoneDone = true;
    ui.objectiveDone();
    A("objective");
    const next = ZONES[zone + 1];
    if (!next) return;               // the last zone: onAllTurned takes it from here
    ui.call(ZONES[zone].toUpperCase() + " CLEAR!", "", "good");
    if (next === "hq") { const g = G.gen; G.after(1.2, () => { if (g === G.gen && step !== "done") startZone(4); }); return; }
    if (next === "yard") { fort.farDoor.open(true); A("armorClank", 0.3); }
    const T = GO[next];
    goTo = { x: T.x, z: T.z, r: T.r, next: zone + 1, text: T.text };
    tk.guide(false);
    setGoal(T.x, 1.4, T.z);
    hints.set("Follow the glowing marker.", "Walk to the glowing marker. The next soldiers are there.");
    refreshObjective();
    if (T.say) line(T.say, 3.2);
  }
  function updateGoTo() {
    if (!goTo) return;
    const name = ZONES[goTo.next];
    const inside = name === "motorpool" ? player.z > 20.5 : name === "yard" ? player.z > 63.6 : dist2(player.x, player.z, goTo.x, goTo.z) < goTo.r;
    if (!inside) {
      if (ctx.bearing && goalAt) { v1.set(goalAt.x, goalAt.y, goalAt.z); const pr = ctx.project(v1, prj, 0); if (!pr.visible) ui.setPing(ctx.bearing(goalAt.x, goalAt.z), 1); else ui.setPing(null); }
      return;
    }
    ui.setPing(null);
    const zi = goTo.next;
    goTo = null;
    hints.progressed();
    startZone(zi);
  }
  const prj = { x: 0, y: 0, visible: false };

  // =====================================================================================================
  // the finale: the flag, the cheering, the end card
  // =====================================================================================================
  function startFinale() {
    if (step === "flag" || step === "done" || step === "boot") return;
    G.bump();
    step = "flag";
    player.enabled = false;
    tk.disable(); tk.guide(false);
    ui.boss.hide(); ui.setObjective(null); hints.clear(); ui.setPing(null); clearGoal();
    A("siren", false, "base");
    fort.alarm(false);
    M("stop", 1.5);
    const g = G.gen;
    const FX0 = -2, FZ0 = 76;
    cinema.play([
      { fade: "black", dur: 0.5 },
      { call: () => {
        combat.frozen = true;
        tk.platypie.mode("cheer");
        tk.platypie.gather(FX0, FZ0, 3.4);
        player.teleport(1.5, 70.5, -0.35);
        platypus.reset();
      } },
      { shot: { pos: [7.5, 4.0, 63.8], look: [-2, 4.0, 76], fov: F(58), to: { pos: [6.2, 3.4, 65.6], look: [-2, 4.4, 76] }, dur: 7, ease: "inOut" }, hold: false },
      { fade: "clear", dur: 0.6 },
      { wait: 0.6 },
      { call: () => {
        setFlag(true);
        S("flagUp");
        v1.set(-3.2, 8.1, 76); FX("confetti", v1, null, 60); FX("sparkle", v1, 0xffd0f0, 16);
        cinema.shake(0.012, 0.4);
      } },
      { wait: 1.0 },
      { call: () => { tk.platypie.cheer(6); A("tribeCheer", 1); if (platypus.cheer) platypus.cheer(); v1.set(FX0, 1, FZ0); FX("confetti", v1, null, 80); } },
      { caption: "Look at them. So happy. So... platypus.", who: "Wizard Wobble", dur: 3.2 },
      { wait: 0.6 },
    ], { skippable: true, onDone: () => { if (g === G.gen) finishFinale(); } });
  }
  function finishFinale() {
    if (finaleDone) return;
    finaleDone = true;
    setFlag(true);
    win();
  }

  // =====================================================================================================
  // per frame
  // =====================================================================================================
  function mus(state, intensity) {
    if (musState !== state) { musState = state; M("play", state, { at: "bar", intensity }); }
    else if (intensity !== undefined) M("setIntensity", intensity, 1.2);
  }
  function musicTick(dt) {
    musT -= dt;
    if (musT > 0) return;
    musT = 0.6;
    if (zone === 3 && berthaT && berthaT.turned && musState === "boss") mus("combat", 0.8);
    if (zone === 4 && general && !general.turned && zoneLeft(4) <= 1 && musState !== "boss") mus("boss", 0.8);
    if (musState === "combat") M("setIntensity", clamp(0.4 + combat.alive * 0.06, 0.4, 1), 1.2);
  }
  function updateTanks(dt) {
    for (let i = shrinkTanks.length - 1; i >= 0; i--) {
      const s = shrinkTanks[i], t = s.tank;
      s.t += dt / 0.3;
      if (s.t >= 1) {
        t.scale = 0.0001; t.used = false; t.col[0].on = t.col[1].on = false;
        shrinkTanks.splice(i, 1);
        continue;
      }
      t.scale = s.s0 * (1 - s.t);
      t.smokeT = 1e9;
    }
  }
  function updateGeneral(dt) {
    if (!general || general.turned || !general.ref) return;
    const e = general.ref;
    // you can only zap him from his own floor
    general.targetable = Math.abs(player.y - e.y) < 1.5;
    genAnchor.set(e.x, e.y + 2.1, e.z);
    if (zone === 4 && player.y > 1.6 && fort.inHQ(player.x, player.z)) {
      if (!ui.boss.on) { ui.boss.show("THE GENERAL", 1); ui.boss.set(general.hp / general.maxHp); }
      shoutT -= dt;
      if (shoutT <= 0) { shoutT = 5; line("Not my medals! NOT MY MEDALS!", 2, "The General"); }
    }
  }
  // the pyjamas: once past the card table (or bumping into each other for a while) they head on for the door
  function updatePyjamas(dt) {
    for (const t of zoneTargets[2]) {
      const e = t.ref;
      if (!e || !e.alive || e.mg1Pj !== 1) continue;
      e.mg1PjT = (e.mg1PjT || 0) + dt;
      if (e.z < 51.2 || e.mg1PjT > 6) { e.mg1Pj = 2; e.goto(-8 + (Math.random() - 0.5) * 3.2, 36.4 + Math.random() * 2.2, false); }
    }
  }
  function updatePlay(dt) {
    if (zone < 0) return;
    if (zone === 2) updatePyjamas(dt);
    // the zone is clear
    if (!zoneDone && zoneLeft(zone) === 0) zoneClear();
    updateGoTo();
    // the cyan glow around the zapping platypus
    glowT -= dt;
    if (glowT <= 0) { glowT = 0.32; v1.set(player.x + (Math.random() - 0.5) * 0.5, player.y + 0.25 + Math.random() * 0.3, player.z + (Math.random() - 0.5) * 0.5); FX("sparkle", v1, 0x8ff7ff, 2); }
    musicTick(dt);
  }
  function update(dt, time) {
    if (step === "boot" || step === "done") return;
    hints.tick(dt);
    uFlagT.value += dt;
    combat.update(dt, time);
    tanks.update(dt);
    updateTanks(dt);
    updateGeneral(dt);
    tk.update(dt, time);
    updateCaps(dt);
    if (!cinema.playing && !checkpoint.respawning && player.enabled && step !== "flag") updatePlay(dt);
    if (audio && audio.setEar) audio.setEar(player.x, player.z, cam.yaw);
  }
  function onAction(name) { void name; return false; }

  // =====================================================================================================
  // level interface
  // =====================================================================================================
  function enter() {
    const camWas = { wantDist: cam.wantDist, pitch: cam.pitch };
    hardStop();
    saved = {
      combat: { maxShooters: combat.maxShooters, bulletDamage: combat.bulletDamage, aimScale: combat.aimScale, damageScale: combat.damageScale, viewScale: combat.viewScale, seenRate: combat.seenRate, bodyTTL: combat.bodyTTL, onEvent: combat.onEvent, frozen: combat.frozen },
      tanksAssist: tanks.assist, tanksEvent: tanks.onEvent,
      bar: fort.l16Bar ? fort.l16Bar.on : null, hq: fort.l16Hq ? fort.l16Hq.on : null,
      cam: camWas,
      grass: null,
    };
    // Level 16's tall stealth grass hid the little platypus (and a child's idea of where it is): not here. Back in exit().
    const grass = fort.group.getObjectByName("fortGrass");
    if (grass) { saved.grass = grass.visible; grass.visible = false; }
    // the tanks are solid (level 16 adds the same circles once; never twice)
    addedCols = [];
    for (const c of tanks.colliders) if (fort.colliders.indexOf(c) < 0) { fort.colliders.push(c); addedCols.push(c); }
    toFort();
    baseState();
    try { ctx.renderer.compile(ctx.scene, ctx.camera); } catch (e) { /* compiled on first sight instead */ }
    step = "intro";
    startedAt = 0;
  }
  function exit() {
    hardStop();
    step = "boot";
    try { tk.reset(); } catch (e) { /* fine */ }
    try { combat.reset(); } catch (e) { /* fine */ }
    try { tanks.reset(); } catch (e) { /* fine */ }
    shrinkTanks.length = 0; capFly.length = 0;
    if (saved) {
      const c = saved.combat;
      combat.maxShooters = c.maxShooters; combat.bulletDamage = c.bulletDamage; combat.aimScale = c.aimScale; combat.damageScale = c.damageScale;
      combat.viewScale = c.viewScale; combat.seenRate = c.seenRate; combat.bodyTTL = c.bodyTTL; combat.onEvent = c.onEvent; combat.frozen = c.frozen;
      tanks.assist = saved.tanksAssist; tanks.onEvent = saved.tanksEvent;
      if (fort.l16Bar && saved.bar !== null) fort.l16Bar.on = saved.bar;
      if (fort.l16Hq && saved.hq !== null) fort.l16Hq.on = saved.hq;
      cam.wantDist = saved.cam.wantDist; cam.pitch = saved.cam.pitch;
      const grass = fort.group.getObjectByName("fortGrass");
      if (grass && saved.grass !== null) grass.visible = saved.grass;
    } else { combat.onEvent = null; combat.frozen = false; tanks.onEvent = null; }
    for (const c of addedCols) { const i = fort.colliders.indexOf(c); if (i >= 0) fort.colliders.splice(i, 1); }
    addedCols = [];
    try { fort.reset(); } catch (e) { /* nothing to undo */ }
    setFlag(false);
    for (const o of [combat.group, tanks.group, root, tk.group]) if (o.parent) o.parent.remove(o);
    A("stopAll");
    if (ctx.world === fort) ctx.setWorld(null);
    FX("setGround", null, null);
    hints.clear();
    musState = "";
  }
  function win() {
    if (step === "done" || step === "boot") return;
    hardStop();
    step = "done";
    M("stop", 2.5);
    setFlag(true);
    cinema.endCard("THE WHOLE ARMY IS PLATYPIE.", { hold: 3, sub: "MINIGAME 1 COMPLETE" }, () => ctx.complete());
  }
  function skipTo(name) {
    if (step === "boot" || STEPS.indexOf(name) < 0) return false;
    switch (name) {
      case "intro": startIntro(); break;
      case "gate": setupRun(0); spawnZone(0, true); player.teleport(CP.gate.x, CP.gate.z, 0); startZone(0, true, true); break;
      case "motorpool": setupRun(1); player.teleport(CP.motorpool.x, CP.motorpool.z, 0); startZone(1); break;
      case "barracks": setupRun(2); player.teleport(CP.barracks.x, CP.barracks.z, 0); startZone(2); break;
      case "yard": case "bertha": {
        setupRun(3); player.teleport(CP.yard.x, CP.yard.z, 0); startZone(3);
        if (name === "bertha") { for (const t of zoneTargets[3]) if (t !== berthaT) quietTurn(t); if (berthaT && berthaT.ref) { player.teleport(16, 72, PI / 2); } refreshObjective(); }
        break;
      }
      case "hq": case "general": {
        setupRun(4); player.teleport(CP.hq.x, CP.hq.z, 0); startZone(4);
        if (name === "general") { for (const t of zoneTargets[4]) if (t !== general) quietTurn(t); player.teleport(11, fort.P.hq.officeDoor.z, PI); refreshObjective(); }
        break;
      }
      case "flag": setupRun(5); zone = 4; step = "hq"; startFinale(); break;
      default: win();
    }
    return true;
  }
  return {
    build, enter, start, update, exit, onAction, skipTo, win, STEPS,
    state() {
      const T = tk ? tk.targets : [];
      const alive = [];
      for (const t of T) if (t.alive) alive.push({ x: Math.round(t.x * 10) / 10, y: Math.round(t.y * 10) / 10, z: Math.round(t.z * 10) / 10, kind: t.kind, zone: t.zone, hp: t.hp, targetable: t.targetable !== false });
      const ks = tk ? tk.state() : null;
      return {
        step, zone, zoneName: ZONES[zone] || "", turned: ks ? ks.turned : 0, total: TOTAL, following: ks ? ks.following : 0, burstReady: ks ? ks.burstReady : false,
        alive, left: zone >= 0 ? zoneLeft(zone) : 0, goTo: goTo ? { x: goTo.x, z: goTo.z, next: ZONES[goTo.next] } : null, goal: goalAt ? { x: goalAt.x, z: goalAt.z } : null,
        hp: health.on ? Math.round(health.hp * 10) / 10 : 0, tries: checkpoint.tries || 0, deaths: checkpoint.deaths || 0, cp: checkpoint.id,
        alarm: alarmOn, flag: flagIsPlaty ? "platypus" : "army", enemies: combat ? combat.alive : 0, tanks: tanks ? tanks.alive : 0,
        objective: hints.key || "", general: general ? { turned: general.turned, hp: general.hp, x: general.x, y: general.y, z: general.z } : null,
      };
    },
  };
}
