// level20.js - AREA 2 · LEVEL 3, "THE RED PORTAL" (STORY7.md, AREA2.md Part C). The cliffhanger of Area 2.
//   setoff    dawn in the village at the mountain's foot: the tribe sees you off; far above the clouds a red glow.
//   the climb eight sections up the highest mountain (a2peak.js), thirteen checkpoint flags:
//             trail -> ledges -> bridge (holes) -> rockfall (shadows) -> windy (bridge, gusts) -> clouds -> ice -> ridge
//   summit    the RED portal in its ring of standing stones. Step in.
//   the vision (a2vision.js), five short sequences chained by onDone, each skippable once the level is beaten (A10):
//     vision   time passes over the village: seasons flicker, days and nights, huts go up, the tribe grows and grows
//     watch    the ORIGINAL platypus walks out of the trees. You can only look around and wait.
//     collapse he screams and time breaks (the level 17 collapse: shards of sky, the clock ring, colour draining)
//     delete   the new platypus walks through frozen time and deletes him (static, pixels, gone). Everything comes back.
//     home     out of a red portal at home at dusk. The tribe cheers. Nobody knows. Close on his eye: a red flicker.
//   end card "NOBODY KNOWS WHAT HE DID…" / "UNTIL LEVEL 4".
// Structure as level 17: every beat starter begins from hardStop() (or partStop() inside the vision chain), later() is
// guarded by gen, win() is idempotent and the last sequence's onDone (which always runs, skipped or not) calls it.
import { createPeak } from "../a2peak.js";
import { createVision } from "../a2vision.js";
import { createSound20 } from "../a2sound20.js";
import { createTribe } from "../tribe.js";
import { wearHero } from "../a2hero.js";

export const meta = { n: 20, title: "THE RED PORTAL", kicker: "AREA 2 · LEVEL 3" };

const PI = Math.PI;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const CLIMB = ["trail", "ledges", "bridge", "rockfall", "windy", "clouds", "ice", "ridge"];
const PARTS = ["vision", "watch", "collapse", "delete", "home"];
const STEPS = ["intro", "setoff"].concat(CLIMB, ["summit"], PARTS, ["done"]);
const LAPSE_LEN = 17;
const WAIT_LEN = 13;

const ENV = {
  dawn: { background: 0x5a6aa8, fog: [0xe8b49a, 70, 900], hemi: [0xffd8c8, 0x4a4250, 1.0], sun: [0xffb070, 1.7], sunDir: [-0.55, 0.22, -0.8], far: 1700 },
  morning: { background: 0x4a7ac8, fog: [0xc8d8ea, 90, 1100], hemi: [0xe8f2ff, 0x5a6250, 1.15], sun: [0xfff0d8, 2.0], sunDir: [-0.45, 0.5, -0.7], far: 1700 },
  cloud: { background: 0x9aaac4, fog: [0xe2e6ec, 5, 46], hemi: [0xf4f6fa, 0xa0a6b0, 1.35], sun: [0xffffff, 0.9], sunDir: [-0.2, 0.8, -0.5], far: 1700 },
  high: { background: 0x2a56a8, fog: [0xb8d0ee, 140, 1500], hemi: [0xdce8ff, 0x6a7890, 1.1], sun: [0xfff4e0, 2.3], sunDir: [0.25, 0.6, -0.75], far: 1700 },
  dusk: { background: 0x3a3a78, fog: [0xe0947a, 130, 1500], hemi: [0xffc4b0, 0x4a3a58, 0.95], sun: [0xff9a60, 1.8], sunDir: [0.55, 0.2, -0.8], far: 1700 },
  vision: { background: 0x5a86c8, fog: [0xd8d2c8, 60, 700], hemi: [0xf0f0ff, 0x5a5a48, 1.15], sun: [0xfff0d8, 2.0], sunDir: [-0.3, 0.75, -0.5], far: 1600 },
  eerie: { background: 0x4a4a6e, fog: [0xb4aab8, 40, 560], hemi: [0xd8d0e8, 0x4a4650, 0.95], sun: [0xffe0c8, 1.15], sunDir: [0.4, 0.35, -0.6], far: 1600 },
  home: { background: 0x34305e, fog: [0xd88870, 50, 800], hemi: [0xffb898, 0x40304a, 0.95], sun: [0xff8a50, 1.45], sunDir: [0.65, 0.16, -0.75], far: 1700 },
};
const SEC_HINTS = [
  ["Follow the stone path up the mountain to the next flag.", "Walk up the path. The glowing marker shows the next flag."],
  ["Jump (Space) from ledge to ledge.", "Run, and jump (Space) right at the edge of each ledge."],
  ["Some planks are missing: jump (Space) over the holes!", "Walk along the bridge and jump over each hole."],
  ["A dark shadow means a rock is coming down there!", "Wait for a rock to land, then run past its shadow."],
  ["When the wind howls, stand still and let the gust pass.", "Jump the holes between the gusts, not during them."],
  ["Inside the clouds: follow the glowing marker.", "Take your time: jump (Space) from ledge to ledge."],
  ["Ice is slippery: you slide! Walk slowly near the edge.", "The wind pushes you to the edge: walk against it."],
  ["The ridge is narrow: mind the wind and the rock shadows.", "Nearly there! The summit is just above you."],
];
const SEC_CAPTION = ["", "Cliff ledges. Jump!", "A rope bridge... with holes in it.", "Rockfall! Watch the shadows.", "The windy bridge.", "Into the clouds.", "Ice. Careful, it's slippery.", "The summit ridge."];

export function createLevel(ctx) {
  const { THREE, player, platypus, cam, ui, cinema, fx } = ctx;
  const audio = ctx.audio, music = ctx.music, ab = ctx.abilities;
  function A(name, a, b, c, d) { const f = audio && audio[name]; return typeof f === "function" ? f.call(audio, a, b, c, d) : undefined; }
  function FX(name, a, b, c, d, e, g) { const f = fx && fx[name]; return typeof f === "function" ? f.call(fx, a, b, c, d, e, g) : undefined; }
  function M(name, a, b) { const f = music && music[name]; return typeof f === "function" ? f.call(music, a, b) : undefined; }
  function S(name, a, b) { const f = snd && snd[name]; return typeof f === "function" ? f.call(snd, a, b) : undefined; }
  function F(v) { const a = ctx.camera.aspect || 1.78; if (a >= 1.3) return v; return Math.min(80, (2 * Math.atan((Math.tan((v * PI) / 360) * 1.3) / a) * 180) / PI); }
  // cutscenes: skippable once the level has been beaten (Part C); the first time through they are watched
  const seen = () => ctx.progress.isBeaten(meta.n);

  let peak = null, tribe = null, vis = null, snd = null, P = null, EL = null, CP = null, SEC = null;
  let step = "boot", gen = 0, undoHero = null;
  let cpIdx = -1, falling = false, deaths = 0, falls = 0, rockHits = 0, airY0 = 0, wasGrounded = true;
  let envKey = "", goal = null, goalKey = "", objKey = "", actName = null;
  let hints = null, hintT = 0, hintLv = 0, told = Object.create(null);
  let parts = [], lapseT = 0, lapseOn = false, lapseYear = -1, waitT = -1, waitStage = 0, flareT = -1, tribeFrozen = false, musicT = 0;
  const beds = [];
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
  const later = (s, fn) => { const g = gen; ctx.after(s, () => { if (g === gen) fn(); }); };
  const KEYS_RE = / ?\((?:E|Space)\)/g;
  const forTouch = (s) => (ctx.touch && typeof s === "string" ? s.replace(KEYS_RE, "").replace(/\bSpace\b/g, "Jump") : s);
  function objective(key, text, keys) { if (key !== objKey) { objKey = key; ui.setObjective(text, forTouch(keys || "")); } }
  function setGoal(key, x, y, z, hex) {
    if (key === goalKey && goal) return;
    goalKey = key;
    if (goal && goal.set) { goal.remove(); goal = null; }
    goal = FX("beacon", x, y, z, hex === undefined ? 0xffe08a : hex) || null;
  }
  function clearGoal() { if (goal && goal.remove) goal.remove(); goal = null; goalKey = ""; }
  function setAct(label, key) { if (label !== actName) { actName = label; ui.setAction(label, key); } }
  function setHints(a, b) { a = forTouch(a); b = forTouch(b); hints = a ? [a, b || a] : null; hintT = 0; hintLv = 0; }
  function tickHints(dt) {
    if (!hints || !player.enabled || cinema.playing) return;
    const moving = player.speed > 0.3;
    hintT += moving ? dt * 0.35 : dt;
    if (hintLv === 0 && hintT > 20) { hintLv = 1; ui.hint(hints[0], 4.5); }
    else if (hintLv === 1 && hintT > 45) { ui.hint(hints[1], 6); hintT = 20; }
  }
  function bed(h) { if (h && typeof h.stop === "function") beds.push(h); return h; }
  function stopBeds() { for (let i = 0; i < beds.length; i++) { try { beds[i].stop(); } catch (_) { /* gone */ } } beds.length = 0; }
  function setEnvKey(k, secs) { if (k === envKey) return; envKey = k; ctx.setEnv(ENV[k], secs || 0); }

  // =====================================================================================================
  // build / shared pieces
  // =====================================================================================================
  function build() {
    peak = ctx.shared("a2peak", () => createPeak(ctx));
    tribe = ctx.shared("tribe", () => createTribe(ctx));
    vis = ctx.shared("a2vision", () => createVision(ctx, peak, tribe));
    snd = ctx.shared("a2sound20", () => createSound20(ctx));
    P = peak.P; EL = peak.EL; CP = peak.CP; SEC = peak.SEC;
    if (vis.group.parent !== peak.group) peak.group.add(vis.group);
    peak.onFall = onFall;
    peak.onRock = onRock;
    peak.onRockFall = onRockFall;
    peak.onWind = onWind;
    peak.onIceStep = (s, pan) => S("iceStep", s, pan);
    if (ctx.debug) ctx.debug.level20 = { peak, tribe, vis, snd, get cp() { return cpIdx; }, get parts() { return parts; } };
  }
  function toPeak() {
    if (ctx.world !== peak) ctx.setWorld(peak);
    if (tribe.group.parent !== peak.group) peak.group.add(tribe.group);
    if (vis.group.parent !== peak.group) peak.group.add(vis.group);
    tribe.setWorld(peak);
    FX("setGround", peak.heightAt, null);
  }
  // the village as it is today (before the vision / after it): 14 of the tribe, 6 huts, early summer
  function villageNow(mood) {
    tribe.reset();
    tribe.village.populate(P.spots.slice(0, 14));
    tribe.village.fire = { x: P.village.x, z: P.village.z };
    tribe.village.setMood(mood || "calm", 0);
    peak.setHuts(6, true); peak.setSeason(-1); peak.hutColliders(true);
  }
  // the village grown (the end of the time-lapse): everyone, every hut
  function villageBig() {
    tribe.reset();
    tribe.village.populate(P.spots);
    tribe.village.fire = { x: P.village.x, z: P.village.z };
    tribe.village.setMood("calm", 0);
    peak.setHuts(20, true); peak.hutColliders(true);
  }
  function freezeWorld(on) { tribeFrozen = !!on; peak.freeze = !!on; peak.fire.uK.value = on ? 0.55 : 1; }

  // =====================================================================================================
  // stop everything (every beat starts from here)
  // =====================================================================================================
  function partStop() {
    gen++;
    ctx.clearTimers();
    ui.clearSpeech(); ui.setAction(null); actName = null;
    ui.setObjective(null); objKey = "";
    clearGoal(); setHints(null);
    lapseOn = false; waitT = -1; flareT = -1; waitCine = false;
  }
  function hardStop() {
    partStop();
    cinema.reset();
    cinema.fade("black", 0);
    cinema.tint(null);
    ctx.setTimeScale(1, 0);
    ui.showHud(false);
    ui.setQuests(null);
    ctx.setSpeaker(null);
    stopBeds();
    A("wind", 0); A("tribeChatter", 0); A("screamCharge", 0);
    FX("windStreaks", false);
    ab.cancel();
    ab.buttons({});
    ctx.health.disable(); ctx.health.shield = false; ctx.health.onHurt = null; ctx.health.onDeath = null;
    ctx.checkpoint.clear();
    if (ctx.gear && ctx.gear.clear) ctx.gear.clear();
    platypus.reset();
    if (platypus.setCarry) platypus.setCarry(false);
    player.scripted = false; player.hidden = false; player.enabled = false; player.carrying = false;
    player.maxSpeed = 3; player.lock = 0; player.face = null; player.canJump = player.canDive = true;
    player.jumpV = 6; player.gravity = 17; player.kDampAir = 7;
    player.kx = player.kz = 0; player.invuln = 0;
    player.stop();
    cam.wantDist = 3.7; cam.pitch = 0.42;
    if (peak) {
      peak.rocksOn = false; peak.windOn = false; peak.camHold(false); peak.camFix = true; peak.killY = -50;
      peak.portal.flare(0); peak.snowK = 1;
      freezeWorld(false);
    }
    if (vis) vis.reset();
    falling = false; tribeFrozen = false;
  }

  // =====================================================================================================
  // 0-1. intro + setoff: dawn in the village
  // =====================================================================================================
  function start() {
    ctx.saveSpot(null);
    const g = gen;
    cinema.titleCard({ kicker: meta.kicker, title: meta.title }, () => { if (g === gen && step === "intro") startSetoff(); });
  }
  function heroSpot() { return { x: P.village.x, z: P.village.z + 7.5, yaw: 0 }; }
  function climbKit() {
    ctx.health.enable({ max: 3, hearts: true, regen: 0.25, regenDelay: 5, invuln: 1.2, label: "Health" });
    ctx.health.onDeath = () => { ctx.checkpoint.respawn({ slow: falling ? 0 : 0.25, fade: 0.2, text: falling ? "Fell! Try again" : "Ouch! Try again" }); return true; };
    player.maxSpeed = 3.6; player.jumpV = 6.8; player.gravity = 17; player.kDampAir = 3;
    cam.wantDist = 5.0; cam.pitch = 0.42;
    ab.buttons({ jump: true });
  }
  function startSetoff() {
    hardStop();
    toPeak();
    peak.reset();
    step = "setoff";
    ctx.saveSpot("setoff");
    setEnvKey("dawn", 0); envKey = "dawn";
    villageNow("cheer");
    peak.portal.beam(0.9);
    const H = heroSpot();
    player.teleport(H.x, H.z, H.yaw);
    tribe.village.lookAt(platypus.group);
    A("tribeChatter", 0.35);
    A("morningBirds", 0.4);
    M("play", "tribe", { at: "now", intensity: 0.2 });
    const g = gen, V = P.village, top = P.ysum;
    cinema.play([
      { fade: "clear", dur: 1.2 },
      { shot: { pos: [H.x + 2.2, 1.0, H.z + 2.6], look: platypus.group, lookY: 0.25, fov: F(44), to: { pos: [H.x + 3.2, 1.6, H.z + 1.2] }, dur: 6, ease: "inOut" }, hold: false },
      { caption: "Dawn. The whole tribe came to see you off.", dur: 3.2, narr: true },
      { call: () => { tribe.village.wave(player.x, player.z); A("tribeCheer", 0.6); } },
      { wait: 1.6 },
      { shot: { pos: [V.x - 3, 1.6, V.z + 2], look: [0, top * 0.35, 0], fov: F(52), to: { pos: [V.x - 2, 2.4, V.z + 5], look: [0, top + 4, 0], fov: F(40) }, dur: 8, ease: "inOut" }, hold: false },
      { caption: "Far away stands the highest mountain of all...", dur: 3.4, narr: true },
      { caption: "...and at its top, above the clouds, something glows RED.", dur: 3.8, narr: true },
      { wait: 0.6 },
    ], { skippable: seen(), onDone: () => { if (g === gen) beginSetoff(); } });
  }
  function beginSetoff() {
    step = "setoff";
    tribe.village.lookAt(platypus.group);
    climbKit();
    const H = heroSpot();
    ctx.checkpoint.set("setoff", { x: H.x, z: H.z, yaw: H.yaw, silent: true, restore: restoreCp });
    cam.yaw = 0;
    player.enabled = true;
    ui.showHud(true);
    objective("setoff", "Walk to the mountain", "follow the trail north");
    setGoal("start", P.start.x, P.start.y, P.start.z);
    setHints("Follow the dirt trail out of the village to the mountain.", "The glowing marker is at the foot of the mountain. Walk there.");
    M("play", "wind", { at: "bar", intensity: 0.2 });
  }

  // =====================================================================================================
  // 2. the climb
  // =====================================================================================================
  function startClimb(i) {
    hardStop();
    toPeak();
    peak.reset();
    villageNow("calm");
    climbKit();
    const cp = CP[i];
    for (let k = 0; k <= i; k++) peak.setFlag(k, true);
    player.teleport(cp.x, cp.z, cp.yaw);
    cam.yaw = cp.yaw;
    peak.camRefY = cp.y;
    envKey = ""; setEnvKey(envFor(cp.y), 0);
    cpIdx = -1;
    reachCp(i, true);
    peak.portal.beam(0.9);
    M("play", "wind", { at: "now", intensity: musicI(cp.y) });
    player.enabled = true;
    ui.showHud(true);
    cinema.fade("clear", 0.5);
  }
  function musicI(y) { return clamp(0.2 + 0.75 * (y / P.ysum), 0.2, 0.95); }
  function envFor(y) {
    const cy = P.cloudY;
    if (step === "setoff" && y < 1) return "dawn";
    if (y < cy - 7) return "morning";
    if (y < cy + 5) return "cloud";
    if (y < P.ysum - 24) return "high";
    return "dusk";
  }
  function reachCp(i, silent) {
    const fresh = i !== cpIdx;
    const prevSec = cpIdx >= 0 ? CP[cpIdx].s : -1;
    cpIdx = i;
    const cp = CP[i], s = cp.s;
    peak.setFlag(i, true);
    peak.setSection(s);
    peak.rocksOn = true; peak.windOn = true;
    step = CLIMB[s];
    ctx.saveSpot("cp" + i);
    ctx.checkpoint.set("cp" + i, { x: cp.x, z: cp.z, yaw: cp.yaw, label: "Checkpoint " + (i + 1) + "/" + CP.length, silent: !!silent, restore: restoreCp });
    peak.killY = cp.y - 9;
    peak.assist = 0;
    if (fresh && !silent) {
      if (s !== prevSec && SEC_CAPTION[s]) later(0.6, () => cinema.caption(SEC_CAPTION[s], 2.6, { narr: true }));
      M("setIntensity", musicI(cp.y), 2);
      A("tribeChatter", 0);
    }
    setHints(SEC_HINTS[s][0], SEC_HINTS[s][1]);
    climbObjective();
  }
  function climbObjective() {
    if (cpIdx < 0) return;
    const s = CP[cpIdx].s, sec = SEC[s];
    if (cpIdx + 1 < CP.length) {
      const n = CP[cpIdx + 1];
      objective("cp" + cpIdx, "Climb to the next flag", "Space jump · flag " + (cpIdx + 2) + "/" + CP.length + " · " + sec.name);
      setGoal("cp" + (cpIdx + 1), n.cx, n.y, n.cz, 0xffe08a);
    } else {
      objective("cp" + cpIdx, "Climb to the summit!", "Space jump · " + sec.name);
      setGoal("summit", P.portal.arrive.x, P.ysum, P.portal.arrive.z, 0xff6040);
    }
  }
  function restoreCp() {
    falling = false;
    peak.camHold(false);
    const isSummit = step === "summit";
    const y = isSummit ? P.ysum : cpIdx >= 0 ? CP[cpIdx].y : 0;
    peak.camRefY = y;
    peak.ice.on = false;
    peak.wind.phase = 0; peak.wind.t = 0; peak.wind.k = 0;
    FX("windStreaks", false);
    player.kx = player.kz = 0;
    peak.assist = ctx.checkpoint.tries;
    wasGrounded = true;
    if (cpIdx >= 0 && !isSummit) cam.yaw = CP[cpIdx].yaw;
    return true;
  }
  function onFall() {
    if (falling || ctx.checkpoint.respawning || cinema.playing) return;
    if (!(step === "setoff" || step === "summit" || CLIMB.indexOf(step) >= 0)) return;
    falling = true;
    falls++; deaths++;
    S("fallWhoosh");
    peak.camHold(true, cam.tx, cam.ty, cam.tz);
    if (falls === 3) later(0.6, () => ui.hint("Take your time: stop at the edge, then jump.", 3.5));
    later(0.45, () => { if (!ctx.health.kill({ kind: "fall" })) ctx.checkpoint.respawn({ slow: 0, fade: 0.18, text: "Fell! Try again" }); });
  }
  function onRockFall(T) {
    const d = Math.hypot(T.x - player.x, T.z - player.z);
    S("rockWhistle", 0, clamp(1 - d / 26, 0.15, 1));
  }
  function onRock(T) {
    const d = Math.hypot(T.x - player.x, T.z - player.z);
    const near = clamp(1 - d / 24, 0, 1);
    S("rockImpact", near, 0);
    FX("dust", T.x, T.y + 0.2, T.z, 0.9);
    if (d < 7) cinema.shake(0.018 * (1 - d / 7) + 0.004, 0.25);
    if (d < 1.15 && Math.abs(player.y - T.y) < 1.8 && !ctx.checkpoint.respawning && !falling) {
      if (ctx.health.damage(1, { x: T.x, z: T.z, kind: "blast", knock: 2.0 })) {
        rockHits++;
        if (!told.rock) { told.rock = true; later(0.4, () => ui.hint("Watch for the dark shadows: step out of them!", 3.5)); }
      }
    }
  }
  function onWind(phase) {
    if (CLIMB.indexOf(step) < 0) return;
    const W = peak.wind;
    if (phase === 1) {
      S("gustWarn", 0);
      FX("windStreaks", true, W.x, W.z, 0.3);
      if ((told.wind | 0) < 2) { told.wind = (told.wind | 0) + 1; ui.hint(W.mode === "back" ? "A gust is coming! Stop, and wait for it to pass." : "Wind! Walk away from the edge, into the wind.", 2.4); }
    } else if (phase === 2) {
      A("gust", 0.8, 0);
      FX("windStreaks", true, W.x, W.z, 1);
    } else FX("windStreaks", false);
  }
  function updateClimb(dt) {
    if (cinema.playing) return;
    const grounded = player.grounded;
    if (wasGrounded && !grounded) airY0 = player.y;
    wasGrounded = grounded;
    if (ctx.checkpoint.respawning || falling) return;
    // wind in the air (on the ground the world's carryAt pushes)
    const W = peak.wind;
    if (!grounded && W.on && W.k > 0.02) { const k = W.str * W.k * 3 * dt; player.kx += W.x * k; player.kz += W.z * k; }
    if (!grounded) return;
    const i = peak.pieceAt(player.x, player.z), kind = peak.lastKind;
    if (i >= 0) {
      const e = EL[i];
      if (e.cp > cpIdx) { reachCp(e.cp, false); return; }
      if (e.k === "bridge" && player.speed > 1 && Math.random() < dt * 0.5) S("bridgeCreak", 0.6);
    } else if (kind === 3) {
      if (step !== "summit") { startSummit(true); return; }
    } else if (kind === 0) {
      // landed on the slope (or the ground after a long drop): that is a fall
      const drop = airY0 - player.y;
      if (player.y > 1.2 || (drop > 3.5 && cpIdx >= 0)) { onFall(); return; }
    }
    // height: light and music follow you up
    setEnvKey(envFor(player.y), 2.5);
    musicT += dt;
    if (musicT > 2.5) {
      musicT = 0;
      M("setIntensity", musicI(player.y), 2);
      A("wind", clamp(0.1 + player.y / P.ysum * 0.5 + (W.on ? W.k * 0.4 : 0), 0.1, 0.8));
      if (player.y > 20) A("tribeChatter", 0);
    }
  }
  function updateSetoff(dt) {
    updateClimb(dt);
  }

  // =====================================================================================================
  // 3. the summit: the red portal
  // =====================================================================================================
  function portalYaw() { const p = P.portal; return Math.atan2(p.x - player.x, p.z - player.z); }
  function startSummit(fromClimb) {
    if (!fromClimb) {
      hardStop();
      toPeak();
      peak.reset();
      villageNow("calm");
      climbKit();
      for (let k = 0; k < CP.length; k++) peak.setFlag(k, true);
      player.teleport(P.portal.arrive.x, P.portal.arrive.z, 0);
      player.yaw = portalYaw();
      player.teleport(P.portal.arrive.x, P.portal.arrive.z, player.yaw);
      peak.camRefY = P.ysum;
      envKey = ""; setEnvKey("dusk", 0);
      cinema.fade("clear", 0.6);
    } else {
      partStop();
      FX("windStreaks", false);
      player.enabled = false; player.stop();
      setEnvKey("dusk", 2);
    }
    peak.rocksOn = false; peak.windOn = false;
    step = "summit";
    cpIdx = CP.length - 1;
    ctx.saveSpot("summit");
    ctx.checkpoint.set("summit", { x: P.portal.arrive.x, z: P.portal.arrive.z, yaw: portalYaw(), silent: true, restore: restoreCp });
    peak.killY = P.ysum - 9;
    peak.portal.set(1);
    peak.portal.beam(1);
    bed(S("portalBed", 0.09));
    S("portalWake");
    A("wind", 0.45);
    M("play", "dream", { at: "bar", intensity: 0.3 });
    const g = gen, pc = peak.portal.centre, px = P.portal.x, pz = P.portal.z, yaw = P.portal.yaw;
    const fx0 = Math.sin(yaw), fz0 = Math.cos(yaw);
    cinema.play([
      { shot: { pos: [px + fx0 * 9 + fz0 * 4, P.ysum + 2.2, pz + fz0 * 9 - fx0 * 4], look: [pc.x, pc.y, pc.z], fov: F(48), to: { pos: [px + fx0 * 6 - fz0 * 3, P.ysum + 1.4, pz + fz0 * 6 + fx0 * 3] }, dur: 8, ease: "inOut" }, hold: false },
      { caption: "The top of the world.", dur: 2.4, narr: true },
      { caption: "And here it is: a RED portal, humming like a heartbeat.", dur: 3.6, narr: true },
      { shot: { pos: [px + fx0 * 4, P.ysum + 0.7, pz + fz0 * 4], look: [pc.x, pc.y, pc.z], fov: F(40), dur: 3 }, hold: false },
      { wait: 2.2 },
    ], { skippable: seen(), release: 0.8, onDone: () => { if (g === gen) beginSummit(); } });
  }
  function beginSummit() {
    step = "summit";
    climbKit();
    peak.rocksOn = false; peak.windOn = false;
    player.enabled = true;
    ui.showHud(true);
    objective("summit", "Step into the red portal", "walk into it");
    setGoal("portal", P.portal.x, P.ysum, P.portal.z, 0xff4030);
    setHints("Walk into the middle of the red portal.", "The portal stands between the dark stones. Walk straight into it.");
  }
  function updateSummit(dt) {
    if (cinema.playing || flareT >= 0) return;
    updateClimb(dt);
    if (step !== "summit" || ctx.checkpoint.respawning || falling) return;
    const p = P.portal, d = Math.hypot(player.x - p.x, player.z - p.z);
    setAct(d < 3 ? "Step in" : null, "E");
    if (d < 0.9) enterPortal();
  }
  function enterPortal() {
    if (flareT >= 0) return;
    setAct(null); clearGoal(); ui.objectiveDone(); setHints(null);
    player.enabled = false; player.stop();
    flareT = 0;
    const g = gen, p = P.portal, pc = peak.portal.centre, yaw = p.yaw;
    S("portalSwallow");
    cinema.play([
      { call: () => { player.walkTo(p.x, p.z, { speed: 0.6 }); } },
      { shot: { pos: [p.x + Math.sin(yaw) * 3.2, P.ysum + 0.9, p.z + Math.cos(yaw) * 3.2], look: [pc.x, pc.y - 0.6, pc.z], fov: F(50), to: { fov: F(30) }, dur: 2.2, ease: "in" }, hold: false },
      { wait: 1.4 },
      { fade: "white", dur: 0.6 },
      { wait: 0.3 },
    ], { skippable: seen(), release: null, onSkip: () => { flareT = 1.5; }, onDone: () => { if (g === gen) startVision(true); } });
  }

  // =====================================================================================================
  // 4. the vision (five short sequences)
  // =====================================================================================================
  function spots() {
    const V = P.village;
    const H = { x: V.x + 1.5, z: V.z - 26 };        // where the new platypus watches from
    const O0 = { x: V.x + 20, z: V.z - 32 };     // where the original walks out of the trees
    const O1 = { x: V.x + 7, z: V.z - 21 };      // where he sits, looking at the village
    const dx = O1.x - H.x, dz = O1.z - H.z, d = Math.hypot(dx, dz);
    const D = { x: O1.x - (dx / d) * 0.95, z: O1.z - (dz / d) * 0.95 }; // where the new platypus stops to delete him
    return { V, H, O0, O1, D, hYaw: Math.atan2(dx, dz) };
  }
  function visionBase(fromChain, part) {
    if (!fromChain) { hardStop(); parts = []; } else partStop();
    toPeak();
    peak.portal.set(0.35, true); peak.portal.flare(0); peak.portal.beam(0.6);
    peak.portal.place(0, P.ysum, 0, 0, 1); // (re-seated on the summit in case home moved it)
    peak.reset();
    peak.portal.beam(0.6);
    peak.rocksOn = false; peak.windOn = false;
    peak.camFix = false;
    stopBeds();
    A("wind", 0); A("tribeChatter", 0);
    step = part;
    parts.push(part);
    vis.setFrame(1, !fromChain);
    player.enabled = false;
    ui.showHud(false);
  }
  function startVision(fromChain) {
    visionBase(fromChain, "vision");
    const { V, H, hYaw } = spots();
    tribe.reset();
    tribe.village.populate(P.spots);
    tribe.village.fire = { x: V.x, z: V.z };
    tribe.village.setCount(14);
    tribe.update(1.7, ctx.time.now);
    peak.setHuts(6, true);
    envKey = "vision"; ctx.setEnv(ENV.vision, 0);
    vis.lapse(0);
    player.teleport(H.x, H.z, hYaw);
    player.hidden = true;
    lapseT = 0; lapseOn = true; lapseYear = -1;
    bed(S("visionBed", 0.05));
    M("play", "dream", { at: "now", intensity: 0.45 });
    cinema.fade("clear", fromChain ? 1.6 : 0.6);
    const g = gen;
    cinema.play([
      { shot: { pos: [V.x + 32, 26, V.z - 26], look: [V.x, 1.5, V.z], fov: F(50), to: { pos: [V.x - 28, 30, V.z - 30], look: [V.x, 0.5, V.z + 2] }, dur: LAPSE_LEN + 1, ease: "linear" }, hold: false },
      { wait: 0.8 },
      { caption: "The portal shows him time.", dur: 3.2, narr: true },
      { caption: "Spring, summer, autumn, winter... again and again.", dur: 3.8, narr: true },
      { caption: "Huts go up. Pups are born, and grow up.", dur: 3.6, narr: true },
      { caption: "His tribe grows... and grows.", dur: 3.4, narr: true },
      { until: () => lapseT >= LAPSE_LEN, max: 25 },
    ], {
      skippable: seen(), release: null,
      onSkip: () => { lapseOn = false; vis.lapse(1); },
      onDone: () => { if (g === gen) { lapseOn = false; vis.lapse(1); startWatch(true); } },
    });
  }
  function updateLapse(raw) {
    if (!lapseOn) return;
    lapseT += raw;
    const k = clamp(lapseT / LAPSE_LEN, 0, 1);
    vis.lapse(k);
    const yr = Math.floor(k * 12);
    if (yr !== lapseYear) { lapseYear = yr; S("yearTick", (yr % 4) / 4); }
    if (k >= 1) lapseOn = false;
  }
  function bigVillage(envName) {
    villageBig();
    vis.lapse(1); vis.lapseEnd();
    peak.setSeason(1);
    envKey = envName; ctx.setEnv(ENV[envName], 0);
  }
  function startWatch(fromChain) {
    visionBase(fromChain, "watch");
    const { H, O0, O1, hYaw } = spots();
    bigVillage("eerie");
    player.teleport(H.x, H.z, hYaw);
    player.hidden = false;
    platypus.pose("still");
    vis.origShow(true, O0.x, O0.z, Math.atan2(O1.x - O0.x, O1.z - O0.z));
    vis.origGoto(O1.x, O1.z, 0.9);
    bed(S("visionBed", 0.06));
    M("stop", 2);
    A("wind", 0.12);
    cinema.fade("clear", fromChain ? 0.8 : 0.5);
    const g = gen;
    cinema.play([
      { shot: { pos: [O1.x - 3.2, 1.0, O1.z - 3.6], look: vis.orig.group, lookY: 0.2, fov: F(42), to: { pos: [O1.x - 2.4, 0.7, O1.z - 2.8] }, dur: 9, ease: "inOut" }, hold: false },
      { wait: 1.2 },
      { caption: "And then... him.", dur: 2.8, narr: true },
      { caption: "The first platypus. The one from long, long ago.", dur: 3.6, narr: true },
      { until: () => !vis.O.walking, max: 4 },
      { call: () => { vis.origFace(spots().V.x, spots().V.z); vis.origSit(true); } },
      { wait: 1.2 },
    ], {
      skippable: seen(), release: 0.8,
      onSkip: () => { vis.origShow(true, O1.x, O1.z, 0); vis.origFace(spots().V.x, spots().V.z); vis.origSit(true); },
      onDone: () => { if (g === gen) beginWait(); },
    });
  }
  let waitCine = false, wYaw = 0, wPitch = 0.28;
  function beginWait() {
    step = "watch";
    const { O1, hYaw } = spots();
    if (vis.O.walking) { vis.origShow(true, O1.x, O1.z, 0); }
    vis.origFace(spots().V.x, spots().V.z); vis.origSit(true);
    platypus.pose("still");
    cam.yaw = hYaw; cam.pitch = 0.28; cam.wantDist = 4.2; cam.manualT = 0.5;
    waitT = 0; waitStage = 0;
    ui.showHud(true);
    objective("watch", "Wait… and watch him", ctx.touch ? "drag to look around" : "move the mouse / arrows to look around");
    // once the level is beaten the same wait runs inside a skippable cinema (no bars) whose camera orbits from the same input
    wYaw = hYaw; wPitch = 0.28;
    waitCine = seen();
    if (waitCine) {
      const g = gen;
      waitCam();
      cinema.play([{ until: () => waitT < 0 || waitT > WAIT_LEN, max: WAIT_LEN + 5 }], {
        skippable: true, bars: false, release: null,
        onSkip: () => { waitT = -1; },
        onDone: () => { if (g === gen) { waitT = -1; waitCine = false; startCollapse(true); } },
      });
    }
  }
  function waitCam() {
    const cp = Math.cos(wPitch), d = 4.2;
    const x = player.x - Math.sin(wYaw) * cp * d, z = player.z - Math.cos(wYaw) * cp * d, y = player.y + 0.4 + Math.sin(wPitch) * d;
    cinema.shot({ pos: [x, y, z], look: [player.x + Math.sin(wYaw) * 3, player.y + 0.3, player.z + Math.cos(wYaw) * 3], fov: F(55), dur: 0 });
  }
  function updateWatch(raw) {
    if (waitT < 0 || (cinema.playing && !waitCine)) return;
    waitT += raw;
    // you can only look around
    const ix = ctx.input ? ctx.input.x : 0, iy = ctx.input ? ctx.input.y : 0;
    if (waitCine) { wYaw -= ix * raw * 1.5; wPitch = clamp(wPitch - iy * raw * 0.8, 0.05, 1.0); waitCam(); }
    else if (ix || iy) { cam.yaw -= ix * raw * 1.5; cam.pitch = clamp(cam.pitch - iy * raw * 0.8, 0.05, 1.0); cam.manualT = 0.4; }
    else cam.manualT = Math.max(cam.manualT, 0.2);
    if (waitStage === 0 && waitT > 3) { waitStage = 1; cinema.caption("He just sits there. Watching the tribe.", 3.2, { narr: true }); }
    if (waitStage === 1 && waitT > 6.5) { waitStage = 2; vis.origLook(platypus.group.position); S("eyeFlicker"); cinema.caption("He turns... and looks at you.", 2.8, { narr: true }); }
    if (waitStage === 2 && waitT > 10) { waitStage = 3; vis.origLook(null); cinema.caption("Wait.", 2, { narr: true }); }
    if (waitT > WAIT_LEN && !waitCine) { waitT = -1; startCollapse(true); }
  }
  function startCollapse(fromChain) {
    visionBase(fromChain, "collapse");
    const { H, O1, hYaw } = spots();
    if (!vis.orig.group.visible || !fromChain) bigVillage("eerie");
    player.teleport(H.x, H.z, hYaw);
    player.hidden = false;
    platypus.pose("still");
    if (!vis.orig.group.visible || vis.O.walking) vis.origShow(true, O1.x, O1.z, 0);
    vis.origFace(spots().V.x, spots().V.z);
    vis.origSit(true);
    vis.centre(H.x, 4, H.z);
    vis.skyColours(peak.sky.u.uTop.value, peak.sky.u.uHor.value);
    M("stop", 0.5);
    cinema.fade("clear", fromChain ? 0.3 : 0.5);
    const g = gen;
    cinema.play([
      { shot: { pos: [H.x - (O1.x - H.x) * 0.3 - 1.5, 2.4, H.z - (O1.z - H.z) * 0.3 - 1.0], look: [O1.x, 0.8, O1.z], fov: F(50), dur: 4 }, hold: false },
      { call: () => { vis.origSit(false); vis.origFace(H.x, H.z + 30); vis.origCharge(1); vis.clockTo(1); vis.spin(1); A("screamCharge", 0.5); S("skyCrack"); } },
      { caption: "He stands up. He opens his bill...", dur: 2.6, narr: true },
      { call: () => {
        A("screamCharge", 0);
        vis.origScream(); FX("screamWave", O1.x, 0.3, O1.z, 1); A("scream", 1, false);
        cinema.shake(0.035, 1.0);
        vis.collapseTo(1, 4.5); vis.spin(2.4);
        S("reverseSwell", 5); cinema.tint("sad", 0.92);
      } },
      { shot: { pos: [O1.x + 2.4, 0.5, O1.z - 2.4], look: vis.orig.group, lookY: 0.3, fov: F(46), to: { pos: [O1.x + 4.5, 2.6, O1.z - 5] }, dur: 5, ease: "out" }, hold: false },
      { caption: "...and SCREAMS.", dur: 2.4, narr: true },
      { call: () => { freezeWorld(true); } },
      { caption: "Time breaks. Everything stops.", dur: 2.8, narr: true },
      { call: () => { S("tapeStop", 1.3); vis.origFreeze(true); vis.spin(0.15); A("heartDrop"); bed(S("frozenBed", 0.02)); } },
      { wait: 1.6 },
    ], {
      skippable: seen(), release: null,
      onSkip: () => { frozenState(); },
      onDone: () => { if (g === gen) startDelete(true); },
    });
  }
  // the world with time broken: grey, the shards hanging in the sky, the clock ring round him, everyone frozen
  function frozenState() {
    const { O1 } = spots();
    if (!vis.orig.group.visible) vis.origShow(true, O1.x, O1.z, 0);
    vis.origSit(false); vis.origFreeze(true);
    vis.collapseTo(1, 0); vis.clockTo(1, true); vis.spin(0.15);
    cinema.tint("sad", 0.92);
    freezeWorld(true);
  }
  function startDelete(fromChain) {
    visionBase(fromChain, "delete");
    const { H, O1, D, hYaw } = spots();
    if (!fromChain) { bigVillage("eerie"); vis.centre(H.x, 4, H.z); vis.skyColours(peak.sky.u.uTop.value, peak.sky.u.uHor.value); }
    player.teleport(H.x, H.z, hYaw);
    player.hidden = false;
    platypus.pose(null);
    if (!vis.orig.group.visible) { vis.origShow(true, O1.x, O1.z, 0); vis.origFace(H.x, H.z + 30); }
    frozenState();
    bed(S("frozenBed", 0.02));
    cinema.fade("clear", fromChain ? 0.4 : 0.5);
    const g = gen, fy = Math.atan2(O1.x - D.x, O1.z - D.z);
    const mx = (D.x + O1.x) / 2, mz = (D.z + O1.z) / 2, sx = Math.cos(fy), sz = -Math.sin(fy);
    cinema.play([
      { shot: { track: platypus.group, trackYaw: true, pos: [0.7, 0.55, 2.3], look: [0, 0.25, 0], fov: F(44), dur: 7 }, hold: false },
      { call: () => { vis.eyeGlow(1); S("redSting"); } },
      { caption: "Only one thing could still move.", dur: 2.8, narr: true },
      { call: () => { player.walkTo(D.x, D.z, { speed: 0.55, face: fy }); } },
      { caption: "Him. The new platypus.", dur: 2.4, narr: true, hold: false },
      { until: () => !player.walking, max: 7.5 },
      { call: () => { player.face = fy; player.lock = 0.6; } },
      { shot: { pos: [mx + sx * 2.3, 0.75, mz + sz * 2.3], look: [mx, 0.2, mz], fov: F(40), to: { pos: [mx + sx * 2.0, 0.6, mz + sz * 2.0] }, dur: 7, ease: "inOut" }, hold: false },
      { wait: 0.6 },
      { call: () => { if (platypus.zap) platypus.zap(); } },
      { wait: 0.45 },
      { call: () => { vis.deleteStart(); S("staticBurst", 3.2); later(0.9, () => S("pixelScatter")); } },
      { caption: "He reached into the broken time...", dur: 2.2, narr: true },
      { caption: "...and DELETED him.", dur: 2.0, narr: true },
      { until: () => vis.deleted, max: 3 },
      { wait: 0.8 },
      { call: () => { vis.collapseTo(0, 1.4); vis.clockTo(0); vis.spin(-7); S("snapBack"); cinema.fade("white", 0.9); } },
      { wait: 1.2 },
      { call: () => { cinema.tint(null); freezeWorld(false); vis.spin(0); vis.eyeGlow(0); vis.setFrame(0.35); stopBeds(); envKey = "vision"; ctx.setEnv(ENV.vision, 0); cinema.fade("clear", 0.9); tribe.village.setMood("calm", 0.5); A("morningBirds", 0.35); } },
      { shot: { pos: [H.x - 6, 5, H.z - 8], look: [spots().V.x, 1, spots().V.z], fov: F(50), to: { pos: [H.x - 9, 9, H.z - 12] }, dur: 5, ease: "inOut" }, hold: false },
      { caption: "And everything else came back.", dur: 3.2, narr: true },
      { fade: "black", dur: 1.2 },
    ], {
      skippable: seen(), release: null,
      onSkip: () => { vis.deleteNow(); vis.collapseTo(0, 0); vis.clockTo(0, true); vis.eyeGlow(0); cinema.tint(null); freezeWorld(false); },
      onDone: () => { if (g === gen) startHome(true); },
    });
  }
  function startHome(fromChain) {
    visionBase(fromChain, "home");
    const skip = seen(); // (read before markWon: a first ending is watched)
    ctx.markWon(); // the ending has begun: the win is saved now (A10: a crash or a closed tab can no longer lose it)
    vis.setFrame(0, true);
    cinema.tint(null);
    villageNow("calm");
    peak.setSeason(-1);
    envKey = "home"; ctx.setEnv(ENV.home, 0);
    const V = P.village, HP = { x: V.x, z: V.z + 17 };
    const portal = peak.portal;
    portal.place(HP.x, 0, HP.z, PI, 0.7);
    portal.showStones(false); portal.beam(0); portal.set(1, true);
    player.teleport(HP.x, HP.z - 0.3, PI);
    player.hidden = true;
    A("tribeChatter", 0.3);
    M("play", "tribe", { at: "now", intensity: 0.15 });
    cinema.fade("clear", fromChain ? 1.0 : 0.6);
    const g = gen, pc = portal.centre, end = { x: HP.x, z: HP.z - 3.4 };
    const finish = () => { if (g === gen) win(); };
    cinema.play([
      { shot: { pos: [HP.x + 3.4, 1.3, HP.z - 6.5], look: [pc.x, pc.y - 0.5, pc.z], fov: F(44), to: { pos: [HP.x + 2.2, 1.0, HP.z - 7.5] }, dur: 7, ease: "inOut" }, hold: false },
      { wait: 1.4 },
      { call: () => { player.hidden = false; S("portalSpit"); player.walkTo(end.x, end.z, { speed: 0.5, face: PI }); } },
      { caption: "Then he came home, through the portal.", dur: 2.8, narr: true },
      { call: () => { portal.set(0); tribe.village.lookAt(platypus.group); tribe.village.setMood("cheer", 0.6); tribe.village.gather(end.x, end.z, 3.4, 12); A("tribeCheer", 0.75); } },
      { until: () => !player.walking, max: 3 },
      { call: () => { FX("hearts", v1.set(player.x, player.y + 0.6, player.z), 5); portal.showRing(false); } },
      { shot: { pos: [end.x + 4.5, 2.6, end.z - 5], look: [end.x, 0.3, end.z], fov: F(46), to: { pos: [end.x + 3.4, 1.8, end.z - 4.2] }, dur: 6, ease: "inOut" }, hold: false },
      { caption: "The tribe ran to meet him. They cheered and cheered.", dur: 3.2, narr: true },
      { caption: "They asked about the mountain. He only smiled.", dur: 3.2, narr: true },
      { call: closeUp },
      { wait: 1.0 },
      { caption: "Nobody knew what he had done.", dur: 3.4, narr: true, hold: false },
      { wait: 2.0 },
      { call: () => { vis.eyeFlicker(); S("eyeFlicker"); } },
      { wait: 2.2 },
      { fade: "black", dur: 1.0 },
      { wait: 0.3 },
    ], { skippable: skip, release: null, onDone: finish });
  }
  // the last shot: his face, very close (the eye the flicker shows in)
  function closeUp() {
    const eyes = platypus.meshes && platypus.meshes[2];
    if (eyes) eyes.getWorldPosition(v1); else v1.set(player.x, player.y + 0.2, player.z);
    const yaw = player.yaw, fx0 = Math.sin(yaw), fz0 = Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
    v2.set(v1.x + fx0 * 0.5 + rx * 0.2, v1.y + 0.05, v1.z + fz0 * 0.5 + rz * 0.2);
    cinema.shot({ pos: [v2.x, v2.y, v2.z], look: [v1.x, v1.y, v1.z], fov: F(30), to: { pos: [v1.x + fx0 * 0.36 + rx * 0.14, v1.y + 0.03, v1.z + fz0 * 0.36 + rz * 0.14] }, dur: 7, ease: "inOut" });
  }

  // =====================================================================================================
  // 5. the end
  // =====================================================================================================
  function win() {
    if (step === "done" || step === "boot") return;
    hardStop();
    step = "done";
    cinema.endCard("NOBODY KNOWS WHAT HE DID…", { hold: 4, sub: "UNTIL LEVEL 4" }, () => ctx.complete());
  }

  // =====================================================================================================
  // level interface
  // =====================================================================================================
  function enter() {
    hardStop();
    undoHero = wearHero(ctx);
    step = "intro";
    parts = []; deaths = 0; falls = 0; rockHits = 0; told = Object.create(null); cpIdx = -1;
    toPeak();
    peak.reset();
    villageNow("calm");
    envKey = ""; setEnvKey("dawn", 0);
    const H = heroSpot();
    player.teleport(H.x, H.z, H.yaw);
  }
  function update(dt, time) {
    if (step === "boot" || step === "done") return;
    const raw = ctx.time && ctx.time.rawDt !== undefined ? ctx.time.rawDt : dt;
    vis.update(raw);
    if (!tribeFrozen) tribe.update(dt, time);
    tickHints(dt);
    if (flareT >= 0) { flareT += raw; peak.portal.flare(clamp(flareT / 1.4, 0, 1)); }
    if (audio && audio.setEar) audio.setEar(player.x, player.z, cam.yaw);
    switch (step) {
      case "setoff": updateSetoff(dt); break;
      case "summit": updateSummit(dt); break;
      case "vision": updateLapse(raw); break;
      case "watch": updateWatch(raw); break;
      default: if (CLIMB.indexOf(step) >= 0) updateClimb(dt);
    }
  }
  function onAction(name) {
    if (cinema.playing) return false;
    if (step === "summit" && actName === "Step in" && name === "interact") { enterPortal(); return true; }
    return false;
  }
  function exit() {
    hardStop();
    if (undoHero) { undoHero(); undoHero = null; }
    A("stopAll");
    if (tribe) { tribe.reset(); if (tribe.group.parent) tribe.group.parent.remove(tribe.group); }
    if (peak) { peak.reset(); if (ctx.world === peak) ctx.setWorld(null); }
    FX("setGround", null, null);
    step = "boot";
  }
  function skipTo(name) {
    if (step === "boot") return false;
    const m = /^cp(\d+)$/.exec(name || "");
    if (m) { const i = +m[1]; if (i < 0 || i >= CP.length) return false; startClimb(i); return true; }
    if (STEPS.indexOf(name) < 0) return false;
    const ci = CLIMB.indexOf(name);
    if (ci >= 0) { startClimb(SEC[ci].cps[0]); return true; }
    switch (name) {
      case "intro": hardStop(); step = "intro"; toPeak(); start(); break;
      case "setoff": startSetoff(); break;
      case "summit": startSummit(false); break;
      case "vision": startVision(false); break;
      case "watch": parts = []; startWatch(false); break;
      case "collapse": parts = []; startCollapse(false); break;
      case "delete": parts = []; startDelete(false); break;
      case "home": parts = []; startHome(false); break;
      default: win();
    }
    return true;
  }
  return {
    build, enter, start, update, exit, onAction, skipTo, win, STEPS,
    onJump() { airY0 = player.y; },
    state() {
      const W = peak ? peak.wind : null;
      return {
        step, cp: cpIdx, cps: CP ? CP.length : 0, sec: peak ? peak.section : -1, deaths, falls, rockHits,
        hp: ctx.health.on ? Math.round(ctx.health.hp * 10) / 10 : 0,
        y: Math.round(player.y * 100) / 100, piece: peak ? peak.pieceAt(player.x, player.z) : -1, kind: peak ? peak.lastKind : 0,
        wind: W ? W.phase : 0, gusts: W ? W.gusts : 0, parts: parts.slice(), objective: objKey, action: actName || "", markers: goal ? 1 : 0,
        portal: peak ? Math.round(peak.portal.k * 100) / 100 : 0, lapse: vis ? Math.round(vis.lapseK * 100) / 100 : -1,
        collapse: vis ? Math.round(vis.collapseK * 100) / 100 : 0, deleted: vis ? vis.deleted : false, waitT: Math.round(waitT * 10) / 10,
        huts: peak ? peak.huts : 0, crowd: tribe ? tribe.village.count : 0, ending: ctx.ending || "",
      };
    },
  };
}
