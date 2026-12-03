// level17.js - LEVEL 17, "YOURSELF" (LEVELS4.md Part C, STORY4.md). THE END.
//   wake      night, the camp: Pip asleep with her bear. A violet glow from the grove; the portal open and SILENT. Step in.
//   meet      the arena of yourself (mirror17.js): someone walks out of the swirl. Your size, your walk. The moon: SCARS.
//   fight1-3  the SCARRED self (selfboss.js): MIRROR -> ECHO (the flood) -> SCARS. No checkpoints, hearts 8, no respawn.
//             lose -> "lost1" -> collapse.   win -> wait.
//   wait      it kneels and blows away as violet dust. Quiet. The sky heals. "..." (sit with E)
//   self2     the CLEAN self walks out of the light. It cannot be beaten (rewinds twice, THE LAST SCREAM) -> "won1"
//   collapse  TIME AND SPACE COLLAPSE (collapse17.js)
//   pip       out of the white: the eye-blink of level 2, morning in the zoo, Pip peering at you. Be with Pip.
//   end       the camera rises into a white sky. THE END.
// Structure follows level13.js: every beat starter begins from hardStop(); later() is guarded by gen; win() is idempotent
// and the final cutscene's onSkip and onDone lead to the same single function (A10).
import { createJungle } from "../jungle.js";
import { createFriend } from "../friend.js";
import { createZoo } from "../zoo.js";
import { createGrove, createHouse } from "./level13.js";
import { createMirror17 } from "../mirror17.js";
import { createSelfBoss } from "../selfboss.js";
import { createCollapse17 } from "../collapse17.js";
import { createSound17 } from "../sound17.js";
import { createMerger, lumpify } from "../kit3.js";

export const meta = { n: 17, title: "YOURSELF" };

const PI = Math.PI;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const STEPS = ["intro", "wake", "meet", "fight1", "fight2", "fight3", "wait", "self2", "collapse", "pip", "end", "done"];
const CD = { sting: 0.45, slap: 0.75, pulse: 1.4 };
const PHASE_SUB = [
  "It copies you: hit it from the side, or right after it attacks",
  "It repeats what you do: watch the shadow",
  "Hit the real one: the one with the glowing violet eye",
];
const PHASE_NAME = ["MIRROR", "ECHO", "SCARS"];
const CRACKS = [0.3, 0.55, 0.95];
const WAIT_LEN = 25;
const tiltEnv = (t) => (t <= 0 ? 0 : t < 0.45 ? Math.sin((t / 0.45) * PI * 0.5) : t < 2.0 ? 1 : t < 2.5 ? Math.cos(((t - 2.0) / 0.5) * PI * 0.5) : 0);
const GROVE_NIGHT = { background: 0x181830, fog: [0x181830, 18, 70], hemi: [0x8a86c8, 0x1c1a2c, 0.62], sun: [0xb8b0ff, 0.55], sunDir: [-0.3, 0.6, 0.7], far: 200, dark: true };

export function createLevel(ctx) {
  const { THREE, player, platypus, cam, ui, cinema, fx } = ctx;
  const audio = ctx.audio, music = ctx.music, ab = ctx.abilities;
  function A(name, a, b, c, d) { const f = audio && audio[name]; return typeof f === "function" ? f.call(audio, a, b, c, d) : undefined; }
  function FX(name, a, b, c, d, e, g) { const f = fx[name]; return typeof f === "function" ? f.call(fx, a, b, c, d, e, g) : undefined; }
  function M(name, a, b) { const f = music && music[name]; return typeof f === "function" ? f.call(music, a, b) : undefined; }
  function S(name, a, b) { const f = snd && snd[name]; return typeof f === "function" ? f.call(snd, a, b) : undefined; }
  function F(v) { const a = ctx.camera.aspect || 1.78; if (a >= 1.3) return v; return Math.min(80, (2 * Math.atan((Math.tan((v * PI) / 360) * 1.3) / a) * 180) / PI); }

  let jungle = null, friend = null, grove = null, house = null, zoo = null, mirror = null, selves = null, collapse = null, snd = null;
  let J = null, G = null, MP = null, teddy = null;
  let step = "boot", gen = 0, place = "";
  let path = null; // "lost1" | "won1": decided by how the fights end
  const v1 = new THREE.Vector3();
  const eyePos = new THREE.Vector3();
  const cd = { sting: 0, slap: 0, pulse: 0 };
  const beds = [];
  const myCols = [];
  let goal = null, actName = null, objKey = "";
  let hints = null, hintT = 0, hintLv = 0;
  let boss = null;               // the self in the current fight
  let flowersOut = [false, false, false], told = Object.create(null);
  let waitT = 0, waitStage = 0, sitting = false, breathT = 0;
  let slowT = 0, deathT = -1, scarK = 0, scarTo = 0;
  let clashShown = false, outside = false, clashGot = -1, armedOn = false;
  let tiltT = -1, headP = null, headB = null; // the meet: it tilts its head when you tilt yours
  const dist2 = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);
  const nearP = (p, r) => dist2(player.x, player.z, p.x, p.z) <= r;
  const later = (s, fn) => { const g = gen; ctx.after(s, () => { if (g === gen) fn(); }); };
  const keyHint = (keys, touch) => (ctx.touch ? touch : keys);

  function setGoal(x, y, z, hex) { if (goal && goal.set) { goal.set(x, y, z); return; } goal = FX("beacon", x, y, z, hex === undefined ? 0xb080ff : hex) || null; }
  function clearGoal() { if (goal && goal.remove) goal.remove(); goal = null; }
  function setAct(label, key) { if (label !== actName) { actName = label; ui.setAction(label, key); } }
  const KEYS_RE = / ?\((?:E|Space|R|Q|J|K|L|hold R)\)/g;
  const forTouch = (s) => (ctx.touch && typeof s === "string" ? s.replace(KEYS_RE, "").replace(/\bSpace\b/g, "Jump") : s);
  function objective(key, text, keys) { if (key !== objKey) { objKey = key; ui.setObjective(text, forTouch(keys || "")); } }
  function setHints(a, b) { a = forTouch(a); b = forTouch(b); hints = a ? [a, b || a] : null; hintT = 0; hintLv = 0; }
  function progressed() { hintT = 0; hintLv = 0; }
  function tickHints(dt) {
    if (!hints || !player.enabled || cinema.playing) return;
    hintT += dt;
    if (hintLv === 0 && hintT > 20) { hintLv = 1; ui.hint(hints[0], 4.5); }
    else if (hintLv === 1 && hintT > 45) { hintLv = 2; ui.hint(hints[1], 6); hintT = 20; hintLv = 1; }
  }
  function bed(h) { if (h && typeof h.stop === "function") beds.push(h); return h; }
  function stopBeds() { for (let i = 0; i < beds.length; i++) { try { beds[i].stop(); } catch (_) { /* gone */ } } beds.length = 0; }
  function walkSpeed(k) { player.maxSpeed = 3 * (ctx.gear.speed || 1) * (k || 1); }
  function gy(x, z) { const w = ctx.world; if (!w) return 0; const h = w.heightAt(x, z), wa = w.waterAt ? w.waterAt(x, z) - 0.1 : -1e9; return h > wa ? h : wa; }
  function clearCols() { for (const c of myCols) { const i = ctx.colliders.indexOf(c); if (i >= 0) ctx.colliders.splice(i, 1); } myCols.length = 0; }
  function addCol(x, z, r) { const c = { x, z, r, on: true }; myCols.push(c); ctx.colliders.push(c); return c; }

  // ---- Pip's bear (a small merged prop, 1 draw call)
  function buildTeddy() {
    const mg = createMerger(THREE, []);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
    const put = (geo, x, y, z, sx, sy, sz, col, rx) => { q.setFromEuler(e.set(rx || 0, 0, 0)); m.compose(p.set(x, y, z), q, s.set(sx, sy, sz)); mg.add(geo, m, col); };
    const ball = lumpify(THREE, new THREE.SphereGeometry(1, 9, 7), 0.04, 3, 4); // ~1.3k tris for the whole bear
    const BR = 0x9a6a3e, LT = 0xd8b088;
    put(ball, 0, 0.09, 0, 0.075, 0.09, 0.065, BR);            // body
    put(ball, 0, 0.09, 0.045, 0.05, 0.06, 0.03, LT);          // tummy
    put(ball, 0, 0.2, 0.005, 0.06, 0.055, 0.055, BR);         // head
    put(ball, 0, 0.19, 0.05, 0.026, 0.02, 0.022, LT);         // snout
    put(ball, 0, 0.198, 0.07, 0.009, 0.007, 0.006, 0x2a1a12); // nose
    for (const sx of [-1, 1]) {
      put(ball, sx * 0.042, 0.245, 0, 0.02, 0.02, 0.012, BR); // ears
      put(ball, sx * 0.02, 0.212, 0.048, 0.006, 0.006, 0.004, 0x1a1210); // eyes
      put(ball, sx * 0.07, 0.11, 0.02, 0.022, 0.045, 0.022, BR, 0.4); // arms
      put(ball, sx * 0.04, 0.025, 0.035, 0.026, 0.026, 0.04, BR); // legs
    }
    const mesh = new THREE.Mesh(mg.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
    mesh.name = "pipBear"; mesh.castShadow = true;
    return mesh;
  }

  function build() {
    jungle = ctx.shared("jungle", () => createJungle(ctx));
    friend = ctx.shared("friend", () => createFriend(ctx));
    grove = ctx.shared("farlands", () => createGrove(ctx));
    house = ctx.shared("house", () => createHouse(ctx, jungle));
    zoo = ctx.shared("zoo", () => createZoo(ctx));
    mirror = ctx.shared("mirror17", () => createMirror17(ctx));
    selves = ctx.shared("selfboss", () => createSelfBoss(ctx, mirror));
    snd = createSound17(ctx);
    collapse = ctx.shared("collapse17", () => createCollapse17(ctx, snd));
    collapse.setSound(snd); selves.setSound(snd);
    if (selves.group.parent !== mirror.group) mirror.group.add(selves.group);
    J = jungle.P; G = grove.P; MP = mirror.P;
    teddy = buildTeddy();
    selves.scarred.onEvent = onBossEvent; selves.clean.onEvent = onBossEvent;
    selves.scarred.onAttack = onBossAttack; selves.clean.onAttack = onBossAttack;
    if (ctx.debug) ctx.debug.level17 = { jungle, grove, house, zoo, friend, mirror, boss: selves, collapse, sound: snd, teddy, get path() { return path; }, get current() { return boss; } };
  }

  // (budget, D1) at night in the camp and in the arena the bills and feet (yours and Pip's) cast no shadow of their own:
  // the fur's shadow covers them (as the selves'). 8k tris less per platypus in the shadow pass. Restored by hardStop.
  const leaKeep = [];
  function arenaShadows(on) {
    const ms = [platypus.meshes && platypus.meshes[1], friend && friend.body && friend.body.meshes && friend.body.meshes[1]];
    for (let i = 0; i < 2; i++) {
      const m = ms[i]; if (!m) continue;
      if (leaKeep[i] === undefined) leaKeep[i] = m.castShadow;
      m.castShadow = on ? false : leaKeep[i];
    }
  }
  function hardStop() {
    gen++;
    arenaShadows(false);
    cinema.reset();
    cinema.fade("black", 0);
    cinema.tint(null);
    ctx.clearTimers();
    ctx.setTimeScale(1, 0);
    ui.clearSpeech();
    ui.showHud(false);
    ui.setObjective(null); objKey = "";
    ui.setAction(null); actName = null;
    ui.boss.hide();
    ui.setQuests(null);
    ui.setPing(null);
    ui.setCharge(null);
    ctx.setSpeaker(null);
    clearGoal(); setHints(null); stopBeds(); clearCols();
    A("jungleAmbience", false); A("zooAmbience", false); A("screamCharge", 0);
    if (ctx.vehicle && ctx.vehicle.active) ctx.vehicle.exit();
    ab.cancel();
    ab.potion.disable(); ab.scream.disable(); ab.shoot.disable();
    ab.scream.onStart = ab.scream.onCharge = ab.scream.onRelease = ab.scream.onFizzle = ab.scream.onCancel = null;
    ab.targets = null;
    ab.buttons({});
    ctx.health.disable(); ctx.health.shield = false; ctx.health.onHurt = null; ctx.health.onDeath = null;
    ctx.checkpoint.clear();
    ctx.gear.clear(); // no gear from earlier levels: in the arena you are just you, and the zoo ending is the very first day
    friend.attachTo(null); friend.reset(); friend.onEvent = null; friend.lookAt(null);
    selves.reset(); boss = null;
    collapse.reset();
    if (teddy.parent) teddy.parent.remove(teddy);
    platypus.reset();
    if (platypus.setCarry) platypus.setCarry(false);
    player.scripted = false; player.hidden = false; player.enabled = false; player.carrying = false;
    player.maxSpeed = 3; player.lock = 0; player.face = null; player.canJump = player.canDive = true;
    player.kx = player.kz = 0; player.invuln = 0;
    player.stop();
    cam.wantDist = 3.7; cam.pitch = 0.42;
    cd.sting = cd.slap = cd.pulse = 0;
    flowersOut = [false, false, false]; told = Object.create(null);
    waitT = 0; waitStage = 0; sitting = false; breathT = 0; slowT = 0; deathT = -1; clashShown = false; outside = false;
    clashGot = -1; armedOn = false; tiltT = -1;
    ui.setCooldown("sting", 0); ui.setCooldown("slap", 0);
  }

  // ---- worlds
  function leaveWorld(w) { if (w && ctx.world === w) ctx.setWorld(null); }
  function groundWater(w) { return (x, z) => { const h = w.waterAt(x, z); return h > -1e6 ? h : null; }; }
  function toJungle() {
    leaveWorld(jungle);
    jungle.reset();
    jungle.group.add(friend.group, house.group, teddy);
    house.skipToStage(6); house.group.visible = true; house.interior(true);
    if (house.piles && house.piles.parent) house.piles.parent.remove(house.piles);
    friend.setWorld(jungle);
    jungle.setTime("night", 0);
    arenaShadows(true);
    ctx.setWorld(jungle);
    FX("setGround", jungle.heightAt, groundWater(jungle));
    if (jungle.setZone) jungle.setZone("camp", true);
    place = "jungle";
    const S = house.SITE;
    for (let k = 1; k < 7; k++) { const a = (k / 7) * PI * 2; addCol(S.x + Math.sin(a) * house.WALL_R, S.z + Math.cos(a) * house.WALL_R, 0.85); }
  }
  function toGrove() {
    leaveWorld(grove);
    grove.reset();
    grove.group.add(friend.group);
    friend.setWorld(grove);
    friend.visible = false;
    grove.setLight("dusk", 0);
    ctx.setWorld(grove);
    grove.setLight("dusk", 0);
    ctx.setEnv(GROVE_NIGHT, 0);
    FX("setGround", grove.heightAt, null);
    if (grove.puzzle && grove.puzzle.solveAll) grove.puzzle.solveAll();
    if (grove.allLines) grove.allLines(1);
    if (grove.centre) grove.centre(0.8);
    if (grove.letters) grove.letters(1);
    grove.portal.set(1);
    cinema.tint("night", 0.4);
    place = "grove";
  }
  function toMirror() {
    leaveWorld(mirror);
    mirror.reset();
    if (selves.group.parent !== mirror.group) mirror.group.add(selves.group);
    ctx.setWorld(mirror);
    arenaShadows(true);
    mirror.setScene("night", 0);
    // the fx floor stops 2.5 m down: leaves and shards that fly off the island land under it and fade (never fall for minutes)
    FX("setGround", (x, z) => { const h = mirror.heightAt(x, z); return h > -2.5 ? h : -2.5; }, groundWater(mirror));
    place = "mirror";
  }
  function toZoo() {
    leaveWorld(zoo);
    zoo.reset();
    zoo.group.add(friend.group);
    friend.setWorld(zoo);
    friend.visible = true;
    ctx.setWorld(zoo);
    zoo.setTime("morning", 0);
    FX("setGround", zoo.heightAt, groundWater(zoo));
    A("zooAmbience", true, "day");
    place = "zoo";
  }
  function fightKit() {
    // no fight suit: you meet yourself as you are (the selves wear none either). Its old 25 % armour lives on in the
    // selves' own damage (selfboss dmgMul 0.75 / 1.125), and the arena stays inside its D1 triangle budget
    walkSpeed(1.1);
    ab.buttons({ sting: true, slap: true, zap: true });
    ctx.health.enable({ max: 8, hearts: true, regen: 0, respawn: false, label: "Health" });
    ctx.checkpoint.clear();
    ctx.health.onDeath = () => { onDied(); return true; };
    ab.scream.enable({ chargeTime: 0.8, minCharge: 0.2, cooldown: 2.2, tap: true }); // owner: every scream fires on one tap
    ab.scream.onStart = () => { if (platypus.screamCharge) platypus.screamCharge(0.02); };
    ab.scream.onCharge = (f) => { if (platypus.screamCharge) platypus.screamCharge(f); A("screamCharge", f); };
    ab.scream.onCancel = ab.scream.onFizzle = () => { if (platypus.screamCharge) platypus.screamCharge(0); A("screamCharge", 0); };
    ab.scream.onRelease = onScream;
    cam.wantDist = 4.6; cam.pitch = 0.5;
  }

  // =====================================================================================================
  // 0-1. intro + wake: the camp at night, the silent portal
  // =====================================================================================================
  function start() {
    ctx.saveSpot(null);
    const g = gen;
    cinema.titleCard({ kicker: "LEVEL 17", title: meta.title }, () => { if (g !== gen || step !== "intro") return; recap(); });
  }
  // the camp's moss beds by the burrows (under the stars: the house floor would hide a sleeper)
  function bedSpots() {
    const b = J.bed, yaw = b.yaw || 2.4, rx = Math.cos(yaw), rz = -Math.sin(yaw);
    return { pip: { x: b.x, z: b.z, yaw }, you: { x: b.x + rx * 0.9, z: b.z + rz * 0.9, yaw } };
  }
  function pipSleeps() {
    const B = bedSpots().pip;
    friend.visible = true;
    friend.place(B.x, B.z, B.yaw);
    friend.do("sleep", { at: { x: B.x, z: B.z, yaw: B.yaw } });
    const s = Math.sin(B.yaw - 1.3), c = Math.cos(B.yaw - 1.3);
    teddy.position.set(B.x + s * 0.3, gy(B.x, B.z) + 0.01, B.z + c * 0.3);
    teddy.rotation.set(0, B.yaw + 0.4, -0.45);
    jungle.group.add(teddy);
  }
  function recap() {
    toJungle();
    step = "intro";
    pipSleeps();
    const BS = bedSpots(), B = BS.you, P1 = BS.pip;
    player.teleport(B.x, B.z, B.yaw);
    platypus.sleep(true);
    M("play", "lullaby", { at: "now", intensity: 0.2 });
    const y = gy(P1.x, P1.z), g = gen;
    const fx0 = Math.sin(P1.yaw), fz0 = Math.cos(P1.yaw);
    const cx = P1.x + fx0 * 1.6 - fz0 * 0.5, cz = P1.z + fz0 * 1.6 + fx0 * 0.5;
    cinema.play([
      { fade: "clear", dur: 1.6 },
      { shot: { pos: [cx, y + 0.8, cz], look: [P1.x, y + 0.12, P1.z], fov: F(42), to: { pos: [cx - 0.25, y + 0.6, cz - 0.4] }, dur: 9, ease: "inOut" }, hold: false },
      { caption: "Pip sleeps with her bear.", dur: 2.8, narr: true },
      { caption: "The Far Lands remember you.", dur: 2.8, narr: true },
      { call: () => { S2("silentPortal"); } },
      { caption: "Someone came back with you.", dur: 3, narr: true },
      { fade: "black", dur: 1 },
    ], { skippable: true, release: null, onDone: () => { if (g === gen) startWake(); } });
  }
  function S2(name) { const h = S(name); bed(h); return h; }
  function startWake() {
    hardStop();
    toJungle();
    step = "wake";
    ctx.saveSpot("wake");
    pipSleeps();
    const out = bedSpots().you;
    const yaw0 = Math.atan2(J.campGate.x - out.x, J.campGate.z - out.z);
    player.teleport(out.x, out.z, yaw0);
    cam.yaw = yaw0;
    house.interior(false); outside = true;
    walkSpeed();
    M("play", "lullaby", { at: "now", intensity: 0.15 });
    A("cricketNight", 0.5);
    S2("silentPortal");
    cinema.fade("clear", 1.4);
    if (platypus.wakeStretch) platypus.wakeStretch();
    player.enabled = true;
    ui.showHud(true);
    objective("wake", "Go to the portal", "a violet glow, past the camp gate");
    setGoal(J.campGate.x, gy(J.campGate.x, J.campGate.z) + 0.2, J.campGate.z);
    setHints("Follow the violet light, past the camp fire.", "The light is at the camp gate. Walk there.");
    later(1.6, () => cinema.caption("A violet glow, out past the camp. No sound at all.", 3, { narr: true }));
  }
  function updateWake() {
    if (cinema.playing) return;
    const out = !nearP(house.SITE, house.WALL_R + 0.3);
    if (out !== outside) { outside = out; house.interior(!out); }
    if (player.enabled && nearP(J.campGate, 2.4)) toGroveWalk();
  }
  function toGroveWalk() {
    player.enabled = false;
    const g = gen;
    cinema.fade("black", 0.8, () => {
      if (g !== gen) return;
      stopBeds(); clearCols();
      toGrove();
      S2("silentPortal");
      const s = G.backStart;
      player.teleport(s.x, s.z, 0);
      cam.yaw = 0;
      step = "wake";
      place = "grove";
      setGoal(G.portal.x, gy(G.portal.x, G.portal.z) + 0.3, G.portal.z);
      setHints("Walk up the path to the glowing portal rock.", "Stand right in front of the swirl and press Space.");
      player.enabled = true;
      cinema.fade("clear", 1.0);
      later(1.2, () => cinema.caption("The portal is open. It makes no sound at all.", 3, { narr: true }));
    });
  }
  function updateGroveWake() {
    if (cinema.playing) return;
    setAct(nearP(G.portal, 2.8) ? "Step in" : null, "Space");
  }
  function stepIn() {
    setAct(null); clearGoal(); ui.objectiveDone();
    player.enabled = false;
    const g = gen;
    player.walkTo(G.portal.x, G.portal.z + 0.6, { speed: 0.5, face: 0 });
    cinema.play([
      { until: () => !player.walking, max: 2.5 },
      { call: () => { A("portalOpen"); FX("sparkle", v1.set(G.portal.x, 1.2, G.portal.z), 0xc8a0ff, 20); } },
      { fade: "white", dur: 1.1 },
    ], { skippable: true, release: null, onDone: () => { if (g === gen) startMeet(); } });
  }

  // =====================================================================================================
  // 2. meet: someone walks out of the swirl
  // =====================================================================================================
  function mirrorBase(scene) {
    toMirror();
    mirror.setScene(scene || "night", 0);
    fightKit();
  }
  function startMeet() {
    hardStop();
    mirrorBase("night");
    step = "meet";
    cinema.fade("white", 0);
    player.teleport(MP.spawn.x, MP.spawn.z, 0);
    cam.yaw = 0;
    const b = selves.scarred;
    selves.setScars(0); scarK = scarTo = 0;
    b.reset(0); b.show(true); b.place(MP.portal.x, MP.portal.z, PI); b.intro();
    mirror.setMoon(0, 0); mirror.setCracks(0.15);
    M("play", "self", { at: "now", intensity: 0.15 }); M("setPhase", 0);
    S2("voidHum");
    const c = MP.camIntro, f = MP.camFace, g = gen;
    cinema.play([
      { fade: "clear", dur: 1.6 },
      { shot: { pos: [c.pos.x, c.pos.y, c.pos.z], look: [c.look.x, c.look.y, c.look.z], fov: F(48), to: { pos: [c.pos.x + 2, c.pos.y - 0.6, c.pos.z + 3] }, dur: 9, ease: "inOut" }, hold: false },
      { caption: "The cushions. Like the very first day.", dur: 2.6, narr: true },
      { call: () => { b.walkTo(MP.meet.x, MP.meet.z, 1.3); FX("sparkle", v1.set(MP.portal.x, 1.2, MP.portal.z), 0xc8a0ff, 16); } },
      { caption: "Someone walks out of the light.", dur: 2.6, narr: true },
      { caption: "Your size. Your walk.", dur: 2.4, narr: true },
      { shot: { pos: [0.4, 0.9, 1.6], look: b.group, lookY: 0.2, fov: F(40), dur: 5 }, hold: false },
      { call: () => { b.body.lookAt && b.body.lookAt(platypus.group.position); tiltT = 0; } },
      { caption: "It tilts its head when you tilt yours.", dur: 2.6, narr: true },
      { call: () => { mirror.setMoon(1, 2.5); scarTo = 1; S("skyCrack"); } },
      { caption: "The moon comes out.", dur: 2.4, narr: true },
      { shot: { pos: [f.pos.x, f.pos.y, f.pos.z], look: b.group, lookY: 0.22, fov: F(34), to: { pos: [f.pos.x - 0.5, f.pos.y + 0.1, f.pos.z + 0.6] }, dur: 5 }, hold: false },
      { caption: "Scars. A notched bill. A torn tail. One eye glowing violet.", dur: 3.4, narr: true },
      { caption: "[It's... me.]", dur: 2.2, who: "You" },
      { call: () => { ui.banner("YOURSELF", "", 2.6); M("stinger", "danger"); } },
      { wait: 1.2 },
      { call: () => { b.body.screamCharge(1); S("bristle", 1.1, 0); } },
      { wait: 1.1 },
      { call: () => { b.body.screamCharge(0); b.body.scream(1); S("selfScream", 1, 0); FX("screamWave", b.x, b.y + 0.3, b.z, 1); cinema.shake(0.05, 0.8); } },
      { wait: 1.2 },
    ], {
      skippable: true, release: 0.8,
      onSkip: () => { mirror.setMoon(1, 0); scarK = scarTo = 1; selves.setScars(1); tiltT = -1; },
      onDone: () => { tiltT = -1; if (g === gen) beginFight(0, true); },
    });
  }

  // =====================================================================================================
  // 3. the scarred self: MIRROR -> ECHO -> SCARS
  // =====================================================================================================
  function startFight(ph) {
    hardStop();
    mirrorBase("fight");
    player.teleport(MP.spawn.x, MP.spawn.z, 0);
    cam.yaw = 0;
    cinema.fade("clear", 0.6);
    beginFight(ph, false);
  }
  function beginFight(ph, fromMeet) {
    const b = selves.scarred;
    boss = b;
    step = "fight" + (ph + 1);
    path = null;
    mirror.setScene("fight", fromMeet ? 1.5 : 0);
    mirror.setMoon(1, 0); scarK = scarTo = 1; selves.setScars(1);
    mirror.setCracks(CRACKS[ph], fromMeet ? 1.5 : 0);
    mirror.setFlood(ph >= 1 ? 1 : 0, 0);
    if (!fromMeet) { b.reset(ph); b.show(true); b.place(MP.meet.x, MP.meet.z, PI); }
    b.start(ph);
    b.show(true);
    ui.boss.show("YOU?", 3); ui.boss.phase(ph); ui.boss.set(b.total);
    M("play", "self", { at: fromMeet ? "bar" : "now", intensity: 0.7 + 0.1 * ph }); M("setPhase", ph);
    stopBeds();
    player.enabled = true;
    ui.showHud(true);
    phaseUi(ph);
    for (let i = 0; i < ph; i++) flowersOut[i] = true;
  }
  function fightKeys() { return keyHint("Sting (J) · Slap (L) · Scream (R) · Jump (Space)", "Sting · Slap · Scream · Jump"); }
  function phaseUi(ph) {
    objKey = "";
    objective("f" + ph, "Beat yourself", PHASE_SUB[ph]);
    if (ph === 0) setHints(keyHint("Hit it from the side, or right after it attacks. Stings into its face get blocked!", "Hit it from the side, or right after it attacks!"), keyHint("Scream (R) when it is close, then tap R again and again to win the clash!", "Scream when it is close, then tap Scream again and again!"));
    if (ph === 1) setHints("Watch the shadow: it shows the move it will copy. Then dodge it.", keyHint("When the water sparks blue, jump or get out! In the water, Electro Pulse (K) hits it hard.", "When the water sparks blue, jump or get out! In the water, Zap hits it hard."));
    if (ph === 2) setHints("Hit the real one: the one with the glowing violet eye.", keyHint("A Scream (R) shatters the see-through ones. Jump over the rings!", "A Scream shatters the see-through ones. Jump over the rings!"));
    // (on a short touch screen the toast sits right over your own platypus just as the boss attacks: there the
    // objective bar already carries the same line)
    if (!(ctx.touch && (window.innerHeight || 720) < 520)) later(0.6, () => ui.hint(forTouch(["MIRROR: it copies you. Hit it from the side!", "ECHO: it repeats what you do. Watch its shadow!", "SCARS: hit the one with the glowing violet eye!"][ph]), 3.5));
    void fightKeys;
  }
  function onBossEvent(type, data) {
    const b = boss;
    if (!b) return;
    if (b === selves.scarred) {
      if (type === "phase") {
        const ph = data;
        step = "fight" + (ph + 1);
        ui.boss.phase(ph);
        M("setPhase", ph);
        mirror.setCracks(CRACKS[ph], 1.2); S("skyCrack");
        cinema.shake(0.04, 0.8);
        ui.banner(PHASE_NAME[ph], "", 1.8);
        if (ph === 1) { mirror.setFlood(1, 2.2); A("waterfall", 0.4); later(2.4, () => A("waterfall", 0)); }
        phaseUi(ph);
        progressed();
      } else if (type === "parry") {
        if (!told.parry) { told.parry = true; ui.hint("Blocked! It copies you. Hit it from the side or after it attacks.", 3); }
      } else if (type === "clash") {
        if (!clashShown) { clashShown = true; ui.hint(keyHint("SCREAM CLASH! Tap R again and again!", "SCREAM CLASH! Tap Scream again and again!"), 2.5); }
      } else if (type === "clashWin") {
        progressed(); cinema.shake(0.05, 0.6); ui.setCharge(null);
      } else if (type === "clashLose") {
        ui.setCharge(null);
      } else if (type === "down") {
        step = "fight3";
        ui.boss.set(0); ui.boss.hide();
        ui.objectiveDone();
        setHints(null); clearGoal(); ui.setPing(null); ui.setCharge(null);
        M("stop", 3);
        player.enabled = false; player.stop();
        mirror.setFlood(0, 3);
        later(0.6, () => cinema.caption("It kneels. It cracks, like glass, along its scars.", 3.2, { narr: true }));
      } else if (type === "gone") {
        later(1.0, () => beginWait(false));
      }
    } else {
      if (type === "rewind") {
        world().shimmer();
        cinema.shake(0.02, 0.8);
        if (data === 1) later(1.6, () => cinema.caption("[It... turned back time.]", 2.6, { who: "You" }));
        if (data === 2) later(1.6, () => cinema.caption("[Again?!]", 2, { who: "You" }));
      } else if (type === "lastParry") {
        ctx.setTimeScale(0.15, 0); slowT = 0.6;
        cinema.shake(0.03, 0.4);
      } else if (type === "lastScreamTell") {
        player.enabled = false; player.stop();
        later(0.2, () => cinema.caption("It looks at you.", 1.6, { narr: true }));
      } else if (type === "lastScream") {
        lastScream();
      }
    }
  }
  function world() { return mirror; }
  // the meet: you tilt your head, and a beat later it tilts its own the same way (on top of both rigs' own pose: the
  // level runs after the player's and the boss's skeletons were posed this frame)
  function boneOf(body) { const sk = body && body.skeleton; if (!sk) return null; for (const b of sk.bones) if (b.name === "head") return b; return null; }
  function headTilt(raw) {
    tiltT += raw;
    if (!headP) headP = boneOf(platypus);
    if (!headB) headB = boneOf(selves.scarred.body);
    if (headP) headP.rotation.z += 0.32 * tiltEnv(tiltT);
    if (headB) headB.rotation.z -= 0.32 * tiltEnv(tiltT - 0.45); // its own head the mirror way: it faces you
    if (tiltT > 3.2) tiltT = -1;
  }
  function onBossAttack(name) {
    if (name === "scream" && !told.scream) { told.scream = true; ui.hint(keyHint("It's going to SCREAM: jump (Space) over the ring, or scream back (R)!", "It's going to SCREAM: jump over the ring, or scream back!"), 3); }
    if (name === "pulse" && !told.pulse) { told.pulse = true; ui.hint("The water sparks! Jump, or get out of the water!", 3); }
    if (name === "spin" && !told.spin) { told.spin = true; ui.hint("Red circle: its tail spins. Jump or step back!", 2.6); }
    if (name.startsWith("echo-") && !told.echo) { told.echo = true; ui.hint("The shadow shows what it will copy next!", 2.6); }
  }
  function curBoss() { return boss && boss.active ? boss : null; }
  function attack(kind) {
    if (!player.enabled || platypus.acting || cd[kind] > 0) return true;
    const b = curBoss();
    const t = (kind === "slap" ? platypus.slapHitTime : platypus.stingHitTime) || 0.25;
    const near = b ? b.nearest(player.x, player.z, 3.4) : null;
    if (near) { player.yaw = Math.atan2(near.x - player.x, near.z - player.z); player.face = player.yaw; }
    if (kind === "slap") platypus.tailSlap(); else { platypus.sting(); A("sting"); }
    cd[kind] = CD[kind];
    player.lock = Math.max(player.lock, t + 0.12);
    if (b) b.noteAction(kind);
    later(t, () => {
      player.face = null;
      const bb = curBoss();
      if (!bb) { if (kind === "slap") A("tailSlap"); return; }
      const fx0 = player.x + Math.sin(player.yaw) * (kind === "slap" ? 0 : 0.45), fz0 = player.z + Math.cos(player.yaw) * (kind === "slap" ? 0 : 0.45);
      const r = bb.strike(kind, fx0, fz0, kind === "slap" ? 1.85 : 1.3);
      const hit = r !== "miss" && r !== "parry";
      if (kind === "slap") A(hit ? "tailSlapHit" : "tailSlap");
      if (hit) { progressed(); cinema.shake(0.015, 0.15); }
    });
    return true;
  }
  function pulse() {
    if (!player.enabled || platypus.acting || cd.pulse > 0) return true;
    if (!player.inWater) { if (!told.dry) { told.dry = true; ui.hint(keyHint("Electro Pulse (K) only works in the water.", "Zap only works in the water."), 2.2); } return true; }
    const b = curBoss();
    cd.pulse = CD.pulse;
    if (platypus.zap) platypus.zap();
    A("zapCharge");
    player.lock = Math.max(player.lock, 0.5);
    later(platypus.zapFireTime || 0.42, () => {
      A("zapFire");
      FX("shockRing", player.x, player.z, 10, 4.5, 0x60b0ff);
      mirror.zapFlash();
      const bb = curBoss();
      if (bb && b === bb && dist2(bb.x, bb.z, player.x, player.z) < 4.5 && mirror.inRing(bb.x, bb.z) && mirror.flood > 0.5) { if (bb.hit("pulse") !== "miss") progressed(); }
    });
    return true;
  }
  function onScream(p) {
    if (platypus.screamCharge) platypus.screamCharge(0);
    A("screamCharge", 0);
    const b = curBoss();
    if (b && b.clash.active) {
      b.clashTap();
      ab.scream.cooldownLeft = 0;
      if (platypus.scream) platypus.scream(0.6, true);
      FX("screamWave", player.x, player.y + 0.3, player.z, 0.4);
      A("scream", 0.5, true);
      return;
    }
    const dur = (platypus.scream ? platypus.scream(p, true) : 0) || 0.8;
    player.lock = Math.max(player.lock, Math.min(dur, 0.9));
    if (b) b.noteAction("scream");
    later(platypus.screamTime || 0.12, () => {
      A("scream", p, true);
      FX("screamWave", player.x, player.y + 0.3, player.z, p);
      cinema.shake(0.03 + 0.04 * p, 0.6);
      const bb = curBoss();
      if (!bb) return;
      const r = bb.scream(player.x, player.z);
      if (r === "clash") ab.scream.cooldownLeft = 0;
      else if (r !== "miss") progressed();
    });
  }
  function takeFlowers() {
    const fl = mirror.heartFlowers;
    for (let i = 0; i < fl.length; i++) {
      const f = fl[i];
      if (f.live && !f.taken && dist2(player.x, player.z, f.x, f.z) < 0.95) {
        if (f.take()) { ctx.health.heal(2); FX("hearts", v1.set(f.x, gy(f.x, f.z) + 0.4, f.z), 5); S("bloom"); ui.hint("+2 hearts!", 1.4); }
      }
    }
  }
  function updateFight(dt) {
    const b = boss;
    if (!b) return;
    if (cd.sting > 0) { cd.sting = Math.max(0, cd.sting - dt); ui.setCooldown("sting", cd.sting / CD.sting); }
    if (cd.slap > 0) { cd.slap = Math.max(0, cd.slap - dt); ui.setCooldown("slap", cd.slap / CD.slap); }
    if (cd.pulse > 0) cd.pulse = Math.max(0, cd.pulse - dt);
    if (b.active) {
      ui.boss.set(b.total);
      // the heart flowers: two per phase of fight 1, at 45 % of that phase
      if (b === selves.scarred && b.hp < 0.45 && !flowersOut[b.phase]) {
        flowersOut[b.phase] = true;
        mirror.heartFlowers[b.phase * 2].grow(); mirror.heartFlowers[b.phase * 2 + 1].grow();
        ui.hint("Heart flowers grew! Walk into one to heal.", 3);
      }
      // the clash: the big ring fills with each tap
      // (the label is rebuilt only when the count changes and setArmed runs only on a change: no per-frame strings)
      if (b.clash.active) {
        ab.scream.cooldownLeft = 0;
        if (b.clash.got !== clashGot) { clashGot = b.clash.got; ui.setCharge(clashGot / b.clash.need, (ctx.touch ? "SCREAM! Tap Scream! " : "SCREAM! Tap R! ") + clashGot + "/" + b.clash.need, 1); }
        if (!armedOn) { armedOn = true; ui.setArmed("scream", true); }
      } else if (clashGot >= 0 || armedOn) {
        clashGot = -1; ui.setCharge(null);
        if (armedOn) { armedOn = false; ui.setArmed("scream", false); }
      }
      const be = ctx.bearing(b.x, b.z);
      if (Math.abs(be) > 1.1 && dist2(b.x, b.z, player.x, player.z) < 14) ui.setPing(be, 0.45, "danger"); else ui.setPing(null);
    }
    takeFlowers();
  }
  function onDied() {
    if (deathT >= 0) return;
    path = step === "self2" ? "won1" : "lost1";
    deathT = 1.6;
    player.enabled = false;
    ui.boss.hide(); ui.setCharge(null); ui.setPing(null); clearGoal(); setHints(null);
    ui.setObjective(null); objKey = "";
    if (boss) boss.stop();
    M("duck", 0.7, 0.8);
  }
  function lastScream() {
    const b = boss;
    S("lastScream");
    FX("screamWave", b.x, b.y + 0.3, b.z, 1);
    FX("shockRing", b.x, b.z, 26, 34, 0xffffff);
    cinema.shake(0.09, 1.2);
    cinema.fade("white", 0.35, () => { cinema.fade("clear", 0.9); });
    // the engine refuses a kill during a cutscene or a respawn: then the level falls on its own (never a soft-lock)
    later(0.45, () => { if (!ctx.health.kill({ x: b.x, z: b.z, kind: "blast" })) onDied(); });
  }

  // =====================================================================================================
  // 4. wait a bit
  // =====================================================================================================
  function startWait() {
    hardStop();
    mirrorBase("after");
    player.teleport(MP.centre.x, MP.centre.z - 3, 0);
    cam.yaw = 0;
    ctx.health.set(5);
    cinema.fade("clear", 1);
    beginWait(true);
  }
  function beginWait(hooked) {
    step = "wait";
    ctx.saveSpot("wait"); // fight 1 is won: a crash or reload from here on never sends you back to the camp
    boss = null;
    selves.scarred.show(false);
    ui.boss.hide(); ui.setCharge(null); ui.setPing(null);
    mirror.setScene("after", hooked ? 0 : 4);
    mirror.setFlood(0, hooked ? 0 : 3);
    for (const f of mirror.heartFlowers) if (f.live) f.take();
    M("stop", 2);
    S2("wind", 0.12);
    A("heartDrop");
    waitT = 0; waitStage = 0; breathT = 2;
    player.enabled = true;
    ui.showHud(true);
    ui.setObjective(null); objKey = "";
    setHints(null);
  }
  function updateWait(dt) {
    if (cinema.playing) return;
    waitT += dt;
    breathT -= dt;
    if (breathT <= 0) { breathT = 4.5; S("breath"); }
    if (waitStage === 0 && waitT > 8) {
      waitStage = 1; objective("wait", "…", ""); mirror.setScene("clear", 14);
      setGoal(MP.portal.x, gy(MP.portal.x, MP.portal.z) + 0.3, MP.portal.z, 0xfff0d0); // the warm light: where it goes on
      setHints("Take a breath. Sit for a while (E), or walk to the portal.", "Walk to the glowing portal rock.");
    }
    if (waitStage === 1 && waitT > 16) { waitStage = 2; ctx.health.heal(8); A("heartDrop"); }
    setAct(sitting ? "Stand up" : "Sit", "E");
    if (sitting) {
      const inp = ctx.input;
      if (inp && Math.abs(inp.x || 0) + Math.abs(inp.y || 0) > 0.3) stand();
    }
    if (waitT > WAIT_LEN || (waitT > 4 && nearP(MP.portal, 2.6))) beginSelf2(true);
  }
  function sit() { sitting = true; platypus.pose("sit"); player.enabled = false; player.stop(); }
  function stand() { sitting = false; platypus.pose(null); player.enabled = true; }

  // =====================================================================================================
  // 5. the clean self (it cannot be beaten)
  // =====================================================================================================
  function startSelf2() {
    hardStop();
    mirrorBase("clear");
    player.teleport(MP.centre.x, MP.centre.z - 3, 0);
    cam.yaw = 0;
    cinema.fade("clear", 0.6);
    beginSelf2(false);
  }
  function beginSelf2(story) {
    if (sitting) stand();
    step = "self2";
    clearGoal();
    ctx.saveSpot("self2");
    setAct(null); setHints(null);
    ui.setObjective(null); objKey = "";
    mirror.setScene("clear", story ? 2 : 0);
    mirror.portalWarm(1);
    ctx.health.set(8);
    const b = selves.clean;
    selves.scarred.show(false);
    b.reset(0); b.show(true); b.place(MP.portal.x, MP.portal.z, PI); b.intro();
    boss = b;
    player.enabled = false; player.stop();
    const f = MP.camFace, g = gen;
    const go = () => { if (g !== gen) return; fight2(); };
    cinema.play([
      { call: () => { S("stepFar", 0.2); } }, { wait: 0.7 },
      { call: () => { S("stepFar", 0.4); player.face = 0; } }, { wait: 0.7 },
      { call: () => { S("stepFar", 0.6); b.walkTo(MP.meet.x, MP.meet.z, 1.2); } },
      { shot: { pos: [MP.camWide.pos.x * 0.6, 2.4, MP.camWide.pos.z * 0.5], look: b.group, lookY: 0.3, fov: F(44), dur: 5 }, hold: false },
      { caption: "Footsteps. Someone else walks out of the light.", dur: 3, narr: true },
      { shot: { pos: [f.pos.x, f.pos.y, f.pos.z], look: b.group, lookY: 0.22, fov: F(36), dur: 6 }, hold: false },
      { caption: "No scars. Bright eyes. A clock turning under it.", dur: 3.2, narr: true },
      { call: () => { S("clockChime"); } },
      { caption: "It looks at you kindly...", dur: 2.4, narr: true },
      { call: () => { if (b.body.playBow) b.body.playBow(); } },
      { caption: "...and takes a fighting stance.", dur: 2.4, narr: true },
    ], {
      skippable: true, release: 0.8,
      onSkip: () => { b.place(MP.meet.x, MP.meet.z, PI); b.walk = null; },
      onDone: go,
    });
  }
  function fight2() {
    const b = selves.clean;
    boss = b;
    step = "self2";
    player.face = null;
    if (Math.abs(b.x - MP.meet.x) + Math.abs(b.z - MP.meet.z) > 2) b.place(MP.meet.x, MP.meet.z, PI);
    b.start(0);
    ui.boss.show("YOU", 1); ui.boss.set(1);
    M("play", "self2", { at: "now", intensity: 0.7 });
    player.enabled = true;
    ui.showHud(true);
    objKey = "";
    objective("self2", "Beat yourself… again", keyHint("Sting (J) · Slap (L) · Scream (R) · Jump (Space)", "Sting · Slap · Scream · Jump"));
    setHints("It is fast. Wait for it to attack, then hit back!", "Keep going! Hit it after its attacks.");
  }

  // =====================================================================================================
  // 6. time and space collapse
  // =====================================================================================================
  function beginCollapse(p, fromHook) {
    const keep = !fromHook;
    const bk = boss && boss.self && boss.self.visible ? { b: boss, x: boss.x, z: boss.z, yaw: boss.yaw } : null;
    const px = player.x, pz = player.z, pyaw = player.yaw;
    hardStop();
    if (!keep || place !== "mirror") { mirrorBase(p === "won1" ? "clear" : "fight"); }
    else { fightKit(); }
    ctx.health.disable();
    path = p;
    step = "collapse";
    ctx.saveSpot(p === "won1" ? "collapse_won1" : "collapse"); // the ending is decided: a reload keeps it
    mirror.setMoon(p === "won1" ? 0 : 1, 0);
    mirror.setCracks(p === "won1" ? 0.4 : 0.9, 0);
    player.teleport(keep ? px : MP.centre.x, keep ? pz : MP.centre.z - 2, keep ? pyaw : 0);
    if (platypus.collapse) platypus.collapse();
    const who = bk ? bk.b : p === "won1" ? selves.clean : selves.scarred;
    who.reset(0); who.show(true);
    if (bk) who.place(bk.x, bk.z, bk.yaw); else who.place(player.x + 2.5, player.z + 2.5, PI);
    who.intro();
    if (keep) cinema.fade("clear", 0); else cinema.fade("clear", 0.5);
    const g = gen, y = player.y;
    cinema.play([
      { shot: { pos: [player.x + 3.4, y + 1.8, player.z - 3.4], look: [player.x, y + 0.4, player.z], fov: F(46), to: { pos: [player.x + 6, y + 4.5, player.z - 6] }, dur: 9, ease: "inOut" }, hold: false },
      { call: () => { collapse.play(mirror, null); } },
      { wait: 1.0 },
      { caption: "Time and space collapse.", dur: 2.6, narr: true, hold: false },
      { until: () => !collapse.playing, max: 12 },
    ], {
      skippable: true, release: null,
      onSkip: () => { collapse.stop(); },
      onDone: () => { if (g === gen) startPip(); },
    });
  }

  // =====================================================================================================
  // 7. pip: the zoo, morning, the first day again
  // =====================================================================================================
  function decideEnding() {
    if (!path) path = "lost1";
    if (!ctx.ending) ctx.setEnding(path, path === "lost1" ? { board: false } : undefined); // won1 -> the "Level 17" board (18), lost1 -> no board
  }
  function placeAsleep() {
    const N = zoo.P.nest, s = Math.sin(N.yaw), c = Math.cos(N.yaw);
    player.teleport(N.x, N.z, N.yaw);
    platypus.sleep(true);
    const fxp = N.x + s * 1.25, fzp = N.z + c * 1.25;
    eyePos.set(N.x + s * 0.42, ctx.floorAt(N.x, N.z) + 0.2, N.z + c * 0.42);
    friend.do("idle");
    const fyaw = Math.atan2(N.x - fxp, N.z - fzp) - 0.6;
    friend.place(fxp, fzp, fyaw);
    friend.do("goto", { x: fxp, z: fzp, yaw: fyaw });
    friend.lookAt(eyePos);
  }
  function startPip() {
    hardStop();
    toZoo();
    step = "pip";
    decideEnding();
    ctx.markWon(); // the win is saved the moment the ending is decided (A10: a crash here can no longer lose it)
    placeAsleep();
    player.hidden = true;
    cinema.fade("white", 0);
    cinema.eye.shut("day");
    A("eyeOpen");
    M("stop", 0);
    const g = gen;
    cinema.play([
      { shot: { pos: eyePos, look: friend.group, lookY: 0.16, fov: 58, dur: 0 } },
      { fade: "clear", dur: 1.4 },
      { call: () => { later(2.6, () => friend.emote("curious")); later(4.8, () => { friend.emote("chirp"); A("friendChirp", "happy", 0, 1); }); M("motif", "pip"); } },
      { eye: "open", duration: 6.5, blinks: 3, tint: "day" },
      { caption: "Morning. The zoo. And Pip, peering at you...", dur: 3, narr: true },
      { caption: "...exactly like on the very first day.", dur: 2.8, narr: true },
    ], { skippable: true, release: 0.6, onSkip: () => { cinema.eye.clear && cinema.eye.clear(); }, onDone: () => { if (g === gen) beginPip(); } });
  }
  function beginPip() {
    step = "pip";
    player.hidden = false;
    platypus.sleep(false); platypus.pose(null);
    friend.lookAt(null);
    // just out of the burrow's mouth, Pip two steps ahead on the sand and turned to you; the camera stands out on the open
    // sand looking back at you both (straight behind you it would sit inside the burrow mound's rocks)
    const N = zoo.P.nest, s = Math.sin(N.yaw), c = Math.cos(N.yaw);
    const px = N.x + s * 2.5 + c * 1.5, pz = N.z + c * 2.5 - s * 1.5;
    player.teleport(N.x + s * 1.5, N.z + c * 1.5, Math.atan2(px - (N.x + s * 1.5), pz - (N.z + c * 1.5)));
    cam.yaw = N.yaw + PI + 0.35; cam.pitch = 0.36; cam.wantDist = 4.4; // from the open sand, looking back at the burrow (zoo camNest)
    friend.place(px, pz, Math.atan2(player.x - px, player.z - pz));
    friend.do("goto", { x: px, z: pz, yaw: Math.atan2(player.x - px, player.z - pz) });
    friend.lookAt(platypus.group);
    later(1.2, () => { friend.lookAt(null); friend.emote("bow"); A("friendChirp", "happy", 0, 1); });
    M("play", "chill", { at: "bar", intensity: 0.15 });
    walkSpeed();
    player.enabled = true;
    ui.showHud(true);
    objective("pip", "Be with Pip", "walk to her · Nuzzle (E)");
    setHints("Walk to Pip: she is right there, waiting for you.", "Stand next to Pip and press E.");
    cinema.fade("clear", 0.4);
  }
  function updatePip() {
    if (cinema.playing) return;
    const near = dist2(player.x, player.z, friend.x, friend.z) < 1.6;
    setGoal(friend.x, gy(friend.x, friend.z) + 0.4, friend.z, 0xffd080);
    setAct(near ? "Nuzzle" : null, "E");
  }
  function pipScene() {
    setAct(null); clearGoal(); ui.objectiveDone(); setHints(null);
    player.enabled = false; player.stop();
    const Z = zoo.P, g = gen;
    const loop = [{ x: Z.sandbank.x + 1.2, z: Z.sandbank.z - 1.6 }, { x: Z.sunRock.x + 2.2, z: Z.sunRock.z - 0.8 }, { x: Z.sunRock.x + 0.8, z: Z.sunRock.z + 1.6 }];
    const rock = Z.sunRock;
    let li = 0;
    cinema.play([
      { call: () => { friend.do("nuzzle"); if (platypus.nuzzle) platypus.nuzzle(); A("nuzzle"); } },
      { shot: { pos: [player.x + 1.8, gy(player.x, player.z) + 1.1, player.z - 1.6], look: platypus.group, lookY: 0.2, fov: F(44), dur: 4 }, hold: false },
      { wait: 2.2 },
      { call: () => { FX("hearts", v1.set(friend.x, gy(friend.x, friend.z) + 0.5, friend.z), 4); friend.emote("bow"); A("friendChirp", "happy", 0, 1); } },
      { caption: "Pip play-bows. Tag! You're it!", dur: 2, narr: true },
      { shot: { pos: [Z.poolCenter.x + 7, 3.6, Z.poolCenter.z - 7], look: [Z.sandbank.x, 0.3, Z.sandbank.z - 1], fov: F(50), dur: 8 }, hold: false },
      { call: () => { li = 0; friend.do("goto", { x: loop[0].x, z: loop[0].z, run: true }); later(0.5, () => player.walkTo(loop[0].x, loop[0].z, { speed: 1 })); } },
      { until: () => dist2(friend.x, friend.z, loop[0].x, loop[0].z) < 0.6, max: 3 },
      { call: () => { li = 1; friend.do("goto", { x: loop[1].x, z: loop[1].z, run: true }); player.walkTo(loop[1].x, loop[1].z, { speed: 1 }); A("friendChirp", "laugh", 0, 1); } },
      { until: () => dist2(friend.x, friend.z, loop[1].x, loop[1].z) < 0.6, max: 3 },
      { call: () => { li = 2; friend.do("goto", { x: loop[2].x, z: loop[2].z, run: true }); player.walkTo(loop[2].x, loop[2].z, { speed: 1 }); } },
      { until: () => dist2(friend.x, friend.z, loop[2].x, loop[2].z) < 0.6, max: 3 },
      { call: () => { friend.emote("laugh"); A("friendChirp", "happy", 0, 1); } },
      { caption: "Once round the pool, both of you laughing.", dur: 2.4, narr: true },
      { call: () => {
        friend.do("sleep", { at: { x: rock.x - 0.45, z: rock.z, yaw: 0.3 } });
        player.walkTo(rock.x + 0.45, rock.z, { speed: 0.5, face: 0.3 });
      } },
      { until: () => !player.walking, max: 3.5 },
      { call: () => { platypus.sleep(true); M("play", "chill", { at: "bar", intensity: 0.1 }); } },
      { shot: { pos: [rock.x + 1.6, gy(rock.x, rock.z) + 1.4, rock.z - 1.8], look: [rock.x, gy(rock.x, rock.z) + 0.2, rock.z], fov: F(42), dur: 5 }, hold: false },
      { caption: "Then you lie side by side in the sun.", dur: 3.2, narr: true },
      { wait: 1 },
    ], { skippable: true, release: null, onDone: () => { if (g === gen) beginEnd(); } });
    void li;
  }

  // =====================================================================================================
  // 8. THE END
  // =====================================================================================================
  function startEnd() {
    hardStop();
    toZoo();
    decideEnding();
    ctx.markWon();
    const rock = zoo.P.sunRock;
    player.teleport(rock.x + 0.45, rock.z, 0.3);
    platypus.sleep(true);
    friend.place(rock.x - 0.45, rock.z, 0.3);
    friend.do("sleep", { at: { x: rock.x - 0.45, z: rock.z, yaw: 0.3 } });
    cinema.fade("clear", 0.6);
    beginEnd();
  }
  function beginEnd() {
    step = "end";
    player.enabled = false;
    ui.showHud(false);
    const rock = zoo.P.sunRock, y = gy(rock.x, rock.z), g = gen;
    cinema.play([
      { shot: { pos: [rock.x + 1.4, y + 1.6, rock.z - 1.6], look: [rock.x, y + 0.2, rock.z], fov: F(44), to: { pos: [rock.x + 2.2, y + 20, rock.z - 2.4], look: [rock.x, y, rock.z] }, dur: 11, ease: "inOut" }, hold: false },
      { wait: 6 },
      { call: () => { S("theEnd"); M("stop", 4); } },
      { fade: "white", dur: 2.6 },
      { wait: 0.6 },
    ], { skippable: true, release: null, onDone: theEnd });
    function theEnd() { if (g === gen) win(); }
  }

  // =====================================================================================================
  // level interface
  // =====================================================================================================
  function enter() {
    hardStop();
    step = "intro";
    path = null;
    toJungle();
  }
  function update(dt, time) {
    if (step === "boot" || step === "done") return;
    tickHints(dt);
    const raw = ctx.time && ctx.time.rawDt !== undefined ? ctx.time.rawDt : dt;
    collapse.update(raw);
    if (slowT > 0) { slowT -= raw; if (slowT <= 0) ctx.setTimeScale(1, 0.3); }
    if (deathT >= 0) {
      deathT -= raw;
      if (deathT < 0) { const p = path; beginCollapse(p, false); return; }
    }
    if (scarK !== scarTo) { scarK += clamp(scarTo - scarK, -dt / 2, dt / 2); selves.setScars(scarK); }
    if (place === "jungle") {
      friend.update(dt, time); house.update(dt);
      if (step === "wake") updateWake();
      return;
    }
    if (place === "grove") {
      friend.update(dt, time);
      if (step === "wake") updateGroveWake();
      return;
    }
    if (place === "mirror") {
      selves.scarred.update(dt); selves.clean.update(dt);
      if (tiltT >= 0) headTilt(raw);
      switch (step) {
        case "fight1": case "fight2": case "fight3": case "self2": updateFight(dt); break;
        case "wait": updateWait(dt); break;
      }
      if (audio && audio.setEar) audio.setEar(player.x, player.z, cam.yaw);
      return;
    }
    if (place === "zoo") {
      friend.update(dt, time);
      if (step === "pip") updatePip();
    }
  }
  function onAction(name) {
    if (cinema.playing) return false;
    const fighting = place === "mirror" && boss && boss.active && (step.startsWith("fight") || step === "self2");
    if (fighting) {
      if (name === "primary") return attack("sting");
      if (name === "tailSlap") return attack("slap");
      if (name === "secondary") return pulse();
      if (name === "jump") { boss.noteAction("jump"); return false; }
    }
    if (step === "wake" && place === "grove" && actName === "Step in" && (name === "jump" || name === "interact")) { stepIn(); return true; }
    if (name !== "interact") return false;
    if (step === "wait" && place === "mirror") { if (sitting) stand(); else sit(); return true; }
    if (step === "pip" && actName === "Nuzzle") { pipScene(); return true; }
    return false;
  }
  function exit() {
    hardStop();
    cinema.tint(null);
    A("stopAll");
    friend.reset(); friend.visible = true;
    for (const o of [house.group, teddy, collapse.group]) if (o && o.parent) o.parent.remove(o);
    house.interior(false);
    mirror.reset(); jungle.reset(); grove.reset(); zoo.reset();
    leaveWorld(mirror); leaveWorld(grove); leaveWorld(zoo); leaveWorld(jungle);
    FX("setGround", null, null);
    place = ""; step = "boot";
  }
  function win() {
    if (step === "done" || step === "boot") return;
    hardStop();
    step = "done";
    decideEnding();
    cinema.endCard("THE END", { hold: 4, sub: "" }, () => ctx.complete());
  }
  function skipTo(name) {
    if (step === "boot") return false;
    if (name === "collapse:won1" || name === "collapse_won1") { beginCollapse("won1", true); return true; }
    if (STEPS.indexOf(name) < 0) return false;
    switch (name) {
      case "intro": hardStop(); step = "intro"; toJungle(); start(); break;
      case "wake": startWake(); break;
      case "meet": startMeet(); break;
      case "fight1": startFight(0); break;
      case "fight2": startFight(1); break;
      case "fight3": startFight(2); break;
      case "wait": startWait(); break;
      case "self2": startSelf2(); break;
      case "collapse": beginCollapse("lost1", true); break;
      case "pip": if (!path) path = "lost1"; startPip(); break;
      case "end": if (!path) path = "lost1"; startEnd(); break;
      default: win();
    }
    return true;
  }
  return {
    build, enter, start, update, exit, onAction, skipTo, win, STEPS,
    state() {
      const b = boss;
      return {
        step, place, path: path || "", ending: ctx.ending || "", action: actName || "", objective: objKey,
        hp: ctx.health.on ? Math.round(ctx.health.hp * 10) / 10 : 0, dead: !!ctx.health.dead,
        boss: b ? { kind: b.kind, phase: b.phase, hp: Math.round(b.hp * 1000) / 1000, mode: b.mode, active: b.active, rewinds: b.rewinds, clash: b.clash.active, fightT: Math.round(b.fightT * 10) / 10, defeated: b.defeated } : null,
        flood: mirror ? Math.round(mirror.flood * 100) / 100 : 0, scene: mirror ? mirror.scene : "", waitT: Math.round(waitT * 10) / 10, sitting,
        collapse: collapse ? collapse.playing : false, flowers: mirror ? mirror.heartFlowers.filter((f) => f.live).length : 0,
      };
    },
  };
}
