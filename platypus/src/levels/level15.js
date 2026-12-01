// level15.js - LEVEL 15 "THE FALL" (LEVELS4.md Part C, B2, B3; STORY4.md).
// The Far Lands Portal opened by itself in the night. In the morning the tribe goes to the grove with you and Pip:
// the three babies step out of the portal as robots. You fight them on the stone court (Pebble's laser, Fern's rocket
// hop and Dot's blink + magnet, then all three stacked into a TOWER). When the last one powers down, the portal pulls
// and drags you in - and you fall into the real Far Lands: an obby of floating stone-glass where every piece you leave
// falls away behind you. Ten sections, each harder: easy jumps, jumping AROUND blocks, ropes, conveyors, jump and
// speed pads, flashing lights in the dark, falling parts, timed parts, ladder flicks, and THE END (one of everything)
// to the ring of light. You tumble out onto the grove grass at dawn; Pip knocks you over with a hug.
//
// Hooks: alarm arrive fight1 fight2 fight3 pull obby1 ... obby10 out home
// The player-side obby mechanics live here (ropes, ladders, pads, the fall, the camera over the void); the world's
// pieces live in ../obby15.js, the robots in ../robots15.js, the music and the new sounds in ../sound15.js.
import { createJungle } from "../jungle.js";
import { createTribe } from "../tribe.js";
import { createFriend } from "../friend.js";
import { createGrove, createBabies } from "./level13.js";
import { createRobots15 } from "../robots15.js";
import { createObby15, OBBY_SECTIONS } from "../obby15.js";
import { createSound15 } from "../sound15.js";

export const meta = { n: 15, title: "THE FALL" };

const PI = Math.PI, TAU = PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrapA = (a) => { while (a > PI) a -= TAU; while (a < -PI) a += TAU; return a; };
const OBBY_HOOKS = [];
for (let i = 1; i <= 10; i++) OBBY_HOOKS.push("obby" + i);
const STEPS = ["alarm", "arrive", "fight1", "fight2", "fight3", "pull", ...OBBY_HOOKS, "out", "home"];
const CD = { sting: 0.45, slap: 0.75 };
const FIGHT_TEXT = ["Stop Pebble: hit its back when it overheats", "Stop Fern and Dot", "Bring down the tower"];
const FIGHT_NEED = [3, 6, 9];
const OBJ = [
  ["Jump across! (Space)", "hop from stone to stone"],
  ["Jump AROUND the blocks", "jump past the block's corner onto the next beam"],
  ["Swing on the ropes — let go with Space!", "jump at a rope · W to swing · Space to let go"],
  ["Ride the conveyors", "watch the arrows · some flip!"],
  ["Green pads jump, yellow pads run!", "run over a yellow pad, then jump the gap"],
  ["Jump when the light flashes", "the next stone glows faintly"],
  ["Don't stop — the floor falls!", "keep running · the right path glows"],
  ["Wait for the tiles to come back", "go when the next tile appears · red = about to vanish"],
  ["Climb, then FLICK round the corner: hold ← or → and jump", "W climbs · hold the arrow's way + Space"],
  ["THE END — run!", "one of everything · into the ring of light"],
];
const OBBY_HINTS = [
  ["Run and press Space at the edge of each stone.", "Walk toward the glowing marker. Jump when the stone ends."],
  ["Walk off the side of the beam past the block, and jump round its corner.", "Aim for the next beam beside the block - jump diagonally!"],
  ["Jump at the rope to grab it. Hold W to swing higher.", "Let go at the FRONT of the swing!"],
  ["Arrows show which way a belt moves. Run hard against the red ones.", "Sideways belts push you off - lean the other way."],
  ["Green pad = big jump up. Yellow pad = run fast, then jump at the edge.", "Run over the yellow pad and jump at the very END of the stone."],
  ["Every flash shows the way. Jump right after it.", "The next stone always glows a little, even in the dark."],
  ["Don't wait! A stone falls half a second after you touch it.", "At a fork, take the stone with the glowing marker."],
  ["Stand at the edge until the next tile appears, then jump.", "The last four are quick: jump as each one shimmers in, and keep hopping!"],
  ["Hold W to climb to the top. Then hold the arrow's way and press Space.", "On the double pillars: flick, grab the next ladder, climb, flick again."],
  ["Swing, run the belt, sprint the yellow pad, wait for the tiles, keep moving, flick!", "The ring of light is at the very end. You can do it!"],
];

export function createLevel(ctx) {
  const { THREE, player, platypus, cam, ui, cinema, fx } = ctx;
  const audio = ctx.audio, music = ctx.music, ab = ctx.abilities;
  function A(name, a, b, c, d) { const f = audio && audio[name]; if (typeof f !== "function") return undefined; try { return f.call(audio, a, b, c, d); } catch (e) { console.warn(e); return undefined; } }
  function FX(name, a, b, c, d, e, g) { const f = fx && fx[name]; if (typeof f !== "function") return undefined; try { return f.call(fx, a, b, c, d, e, g); } catch (er) { console.warn(er); return undefined; } }
  function M(name, a, b) { const f = music && music[name]; if (typeof f !== "function") return undefined; try { return f.call(music, a, b); } catch (e) { console.warn(e); return undefined; } }
  function S(name, a, b) { const f = s15 && s15[name]; if (typeof f !== "function") return undefined; try { return f.call(s15, a, b); } catch (e) { console.warn(e); return undefined; } }
  function F(v) { const a = ctx.camera.aspect || 1.78; if (a >= 1.3) return v; return Math.min(80, (2 * Math.atan((Math.tan((v * PI) / 360) * 1.3) / a) * 180) / PI); }

  let jungle = null, tribe = null, friend = null, grove = null, babies = null, robots = null, obby = null, s15 = null;
  let J = null, G = null, mem = null;
  let step = "boot", gen = 0, place = "";
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
  const cd = { sting: 0, slap: 0 };
  const beds = [];
  // ---- beat state
  let goal = null, actName = null, objKey = "";
  let hints = null, hintT = 0, hintLv = 0;
  let fightN = 0, coresTotal = 0, overheatSeen = false, clankSeen = false, endingDone = false;
  // ---- obby state
  let section = 0, deaths = 0, falling = false, ended = false;
  const secTries = new Array(OBBY_SECTIONS).fill(0);
  const rope = { on: false, r: null, L: 3.6, last: -1, lastT: 0, good: false, creak: 0 };
  const lad = { on: false, l: null, last: null, lastT: 0, atTop: false, rungY: 0, flicked: false };
  let speedT = 0, baseFov = 0, fovK = 0, beltBed = null, windBed = null, ringBed = null;
  let flashT = 0, flashK = 0, darkK = 0, darkTo = 0, reduced = false, lights = null;
  let routeNext = null, nextHint = "";
  const exitNode = { x: 0, y: 0, z: 0, el: -1, goal: true };
  let lastStandEl = -1, camRef = 0, killRef = 0, lastGrab = "", lastGrabT = 0;
  let pullK = 0, fallY = 0, fallV = 0, fallOn = false, landed = false;
  const predX = new Float32Array(16), predY = new Float32Array(16), predZ = new Float32Array(16);
  const later = (s, fn) => { const g = gen; ctx.after(s, () => { if (g === gen) fn(); }); };

  function setGoal(x, y, z, hex) { if (goal && goal.set) { goal.set(x, y, z); return; } goal = FX("beacon", x, y, z, hex === undefined ? 0xffe08a : hex) || null; }
  function clearGoal() { if (goal && goal.remove) goal.remove(); goal = null; }
  function setAct(label, key) { if (label !== actName) { actName = label; ui.setAction(label, key); } }
  const KEYS_RE = / ?\((?:E|Space|R|Q|J|L|hold R)\)/g;
  // touch: no letters or arrows a child can't press (buttons by name, the stick is "the stick")
  const forTouch = (s) => (ctx.touch && typeof s === "string" ? s.replace(KEYS_RE, "")
    .replace(/hold the arrow's way/g, "push the stick sideways").replace(/hold ← or →/g, "push the stick sideways")
    .replace(/\bSpace\b/g, "Jump").replace(/Hold W\b/g, "Push the stick forward").replace(/\bW\b/g, "forward") : s);
  function objective(key, text, keys) { if (key !== objKey) { objKey = key; ui.setObjective(forTouch(text), forTouch(keys || "")); } }
  function setHints(a, b) { a = forTouch(a); b = forTouch(b); hints = a ? [a, b || a] : null; hintT = 0; hintLv = 0; }
  function progressed() { hintT = 0; hintLv = 0; }
  function tickHints(dt) {
    if (!hints || !player.enabled || cinema.playing) return;
    hintT += dt;
    if (hintLv === 0 && hintT > 20) { hintLv = 1; ui.hint(hints[0], 4.5); }
    else if (hintLv === 1 && hintT > 45) { hintLv = 2; ui.hint(hints[1], 6); hintT = 20; hintLv = 1; }
  }
  function bed(h) { if (h && typeof h.stop === "function") beds.push(h); return h; }
  function stopBelt() { if (beltBed) { try { beltBed.stop(); } catch (_) { /* gone */ } beltBed = null; } }
  function stopBeds() { for (let i = 0; i < beds.length; i++) { try { beds[i].stop(); } catch (_) { /* gone */ } } beds.length = 0; }
  function walkSpeed(k) { player.maxSpeed = 3 * ((ctx.gear && ctx.gear.speed) || 1) * (k || 1); }
  function wearGear() { ctx.gear.wear("body", "suit", { armor: 0.25 }); if (ctx.gear.worn && ctx.gear.worn.eyes) ctx.gear.remove("eyes"); }
  function gy(x, z) { const w = ctx.world; if (!w) return 0; return w.heightAt(x, z); }

  // =====================================================================================================
  // build / worlds
  // =====================================================================================================
  function build() {
    jungle = ctx.shared("jungle", () => createJungle(ctx));
    tribe = ctx.shared("tribe", () => createTribe(ctx));
    friend = ctx.shared("friend", () => createFriend(ctx));
    grove = ctx.shared("farlands", () => createGrove(ctx));
    babies = ctx.shared("babies", () => createBabies(ctx));
    s15 = ctx.shared("sound15", () => createSound15(ctx));
    obby = ctx.shared("obby15", () => createObby15(ctx));
    robots = createRobots15(ctx, babies, grove, s15);
    J = jungle.P; G = grove.P; mem = tribe.members;
    if (typeof tribe.warm === "function") tribe.warm();
    try { reduced = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (_) { reduced = false; }
    obby.onFall = onFall;
    obby.onElement = onElement;
    robots.onEvent = onRobot;
    if (ctx.debug) ctx.debug.level15 = {
      jungle, tribe, friend, grove, babies, robots, obby, s15, rope, lad,
      get section() { return section; }, get step() { return step; }, get deaths() { return deaths; },
      get falling() { return falling; }, get speedT() { return speedT; }, get flashK() { return flashK; }, get darkK() { return darkK; },
      setReduced(on) { reduced = !!on; },
    };
  }
  function findLights() {
    if (lights) return lights;
    lights = { hemi: null, sun: null };
    ctx.scene.traverse((o) => { if (o.isHemisphereLight && !lights.hemi) lights.hemi = o; if (o.isDirectionalLight && !lights.sun) lights.sun = o; });
    return lights;
  }

  function hardStop() {
    gen++;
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
    clearGoal(); setHints(null); stopBeds(); stopBelt();
    A("jungleAmbience", false); A("screamCharge", 0);
    if (ctx.vehicle && ctx.vehicle.active) ctx.vehicle.exit();
    ab.cancel();
    ab.potion.disable(); ab.scream.disable(); ab.shoot.disable();
    ab.scream.onStart = ab.scream.onCharge = ab.scream.onRelease = ab.scream.onFizzle = ab.scream.onCancel = null;
    ab.targets = null;
    ab.buttons({});
    ctx.health.disable(); ctx.health.shield = false; ctx.health.onHurt = null; ctx.health.onDeath = null;
    ctx.checkpoint.clear();
    if (robots) robots.stop();
    tribe.reset();
    friend.attachTo(null); friend.reset(); friend.onEvent = null;
    babies.reset();
    for (const b of babies.list) b.group.visible = true;
    platypus.reset();
    if (platypus.setCarry) platypus.setCarry(false);
    player.scripted = false; player.hidden = false; player.enabled = false; player.carrying = false;
    player.maxSpeed = 3; player.lock = 0; player.face = null; player.canJump = player.canDive = true;
    player.kx = player.kz = 0; player.invuln = 0;
    player.jumpV = 6.0; player.gravity = 17; player.kDampAir = 7;
    player.stop();
    cam.wantDist = 3.7; cam.pitch = 0.42;
    cd.sting = cd.slap = 0; ui.setCooldown("sting", 0); ui.setCooldown("slap", 0);
    overheatSeen = clankSeen = false; endingDone = false;
    // the obby's player side
    rope.on = false; if (rope.r) rope.r.grabbed = false; rope.r = null; rope.good = false;
    lad.on = false; lad.l = null; lad.atTop = false;
    falling = false; fallOn = false; landed = false; pullK = 0;
    endSpeed(true);
    setDark(0, true);
    FX("windStreaks", false);
    if (obby) { obby.camHold(false); obby.setTraj(0); obby.showArrow(false); obby.highlight(-1); }
    windBed = ringBed = null;
    groveLook(false);
  }

  function leaveWorld(w) { if (ctx.world === w) ctx.setWorld(null); }
  function groundWater(x, z) { const w = jungle.waterAt(x, z); return w > -1e6 ? w : null; }
  function toJungle(time) {
    leaveWorld(jungle);
    jungle.reset();
    jungle.group.add(tribe.group, friend.group, babies.group);
    tribe.setWorld(jungle); friend.setWorld(jungle); babies.setWorld(jungle);
    jungle.setTime(time, 0);
    ctx.setWorld(jungle);
    FX("setGround", jungle.heightAt, groundWater);
    jungle.setZone("camp", true);
    place = "jungle";
  }
  // the grove's own lights are "afternoon" and "dusk"; level 15 needs a fresh MORNING (the fights) and a pink DAWN
  // (you come back after a night in the Far Lands): its sky from the nearest one, the light set on top of it
  const GROVE_ENV = {
    morning: { base: "afternoon", env: { background: 0xd9dcc8, fog: [0xd2d6c0, 16, 74], hemi: [0xf4f4e6, 0x3a4a2a, 1.22], sun: [0xfff2da, 1.85], sunDir: [0.62, 0.6, 0.3], far: 150, dark: false } },
    dawn: { base: "dusk", env: { background: 0xe6b8ac, fog: [0xdcab9e, 12, 62], hemi: [0xf8d2c8, 0x2e3232, 1.02], sun: [0xffbc94, 1.5], sunDir: [0.86, 0.2, 0.3], far: 150, dark: false } },
  };
  function groveLight(name) {
    const L = GROVE_ENV[name];
    if (!L) { grove.setLight(name || "afternoon", 0); return; }
    grove.setLight(L.base, 0);
    ctx.setEnv(L.env, 0);
  }
  function toGrove(light) {
    leaveWorld(grove);
    grove.reset();
    grove.group.add(tribe.group, friend.group, babies.group, robots.group);
    tribe.setWorld(grove); friend.setWorld(grove); babies.setWorld(grove);
    ctx.setWorld(grove);
    groveLight(light || "morning");
    grove.puzzle.solveAll();
    groveLook(true);
    FX("setGround", grove.heightAt, null);
    place = "grove";
  }
  // level 13's rock is split open now: its carved FAR LANDS PORTAL plate would float over the swirl - hidden here,
  // put back on exit (the grove is shared)
  let signSave = null;
  function groveLook(on) {
    if (!grove) return;
    if (on && !signSave) {
      signSave = [];
      for (const n of ["farlandsLetters", "farlandsGlow"]) { const o = grove.group.getObjectByName(n); if (o) { signSave.push(o, o.visible); o.visible = false; } }
    } else if (!on && signSave) {
      for (let i = 0; i < signSave.length; i += 2) signSave[i].visible = signSave[i + 1];
      signSave = null;
    }
    if (!on) showLanterns(false);
  }
  // the tribe's lanterns round the court (they waited all night): 3 draw calls, built once
  let lanterns = null;
  function buildLanterns() {
    const N = 14, g = new THREE.Group(); g.name = "l15Lanterns";
    const pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.025, 0.035, 1.25, 5).translate(0, 0.625, 0), new THREE.MeshStandardMaterial({ color: 0x5a4430, roughness: 0.9 }), N);
    const lamp = new THREE.InstancedMesh(new THREE.SphereGeometry(0.13, 10, 8).scale(1, 1.25, 1), new THREE.MeshBasicMaterial({ color: 0xffc070 }), N);
    const pos = new Float32Array(N * 3);
    const cv = document.createElement("canvas"); cv.width = cv.height = 64;
    const c2 = cv.getContext("2d"), gr = c2.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "rgba(255,210,140,0.9)"); gr.addColorStop(0.4, "rgba(255,170,80,0.35)"); gr.addColorStop(1, "rgba(255,150,60,0)");
    c2.fillStyle = gr; c2.fillRect(0, 0, 64, 64);
    const glowGeo = new THREE.BufferGeometry(); glowGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const glow = new THREE.Points(glowGeo, new THREE.PointsMaterial({ size: 1.3, map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true, fog: false }));
    const m = new THREE.Matrix4();
    for (let i = 0; i < N; i++) {
      // the south rim where the tribe stands, plus two by the portal
      const a = i < 12 ? PI * 0.6 + (i / 11) * PI * 0.8 : (i === 12 ? -0.5 : 0.5), r = i < 12 ? 10.0 + (i % 2) * 0.7 : 7.2;
      const x = Math.sin(a) * r, z = (i < 12 ? 60 + Math.cos(a) * r : 60 + Math.cos(a) * r), y = grove.heightAt(x, z);
      m.makeTranslation(x, y, z); pole.setMatrixAt(i, m);
      m.makeTranslation(x, y + 1.32, z); lamp.setMatrixAt(i, m);
      pos[i * 3] = x; pos[i * 3 + 1] = y + 1.32; pos[i * 3 + 2] = z;
    }
    pole.castShadow = false; glow.frustumCulled = false;
    g.add(pole, lamp, glow);
    return g;
  }
  function showLanterns(on) {
    if (on) { if (!lanterns) lanterns = buildLanterns(); if (lanterns.parent !== grove.group) grove.group.add(lanterns); }
    else if (lanterns && lanterns.parent) lanterns.parent.remove(lanterns);
  }
  function toObby() {
    if (ctx.world !== obby) { ctx.setWorld(obby); }
    FX("setGround", obby.heightAt, null);
    place = "obby";
  }
  function tribeLite(on) {
    tribe.maxFull = on ? 3 : 4;
    for (const k in mem) {
      const g = mem[k] && mem[k].body && mem[k].body.group;
      if (!g) continue;
      g.traverse((o) => { if (o.isMesh) { if (o.userData.l15Shadow === undefined) o.userData.l15Shadow = o.castShadow; o.castShadow = on ? false : o.userData.l15Shadow; } });
    }
  }
  function hideMembers() { for (const k in mem) mem[k].visible = false; }

  // =====================================================================================================
  // PART 1 - the alarm, the grove, the robot babies
  // =====================================================================================================
  function start() {
    const g = gen;
    cinema.titleCard({ kicker: "LEVEL 15", title: meta.title }, () => { if (g !== gen || step !== "alarm") return; startAlarm(true); });
  }
  function startAlarm(story) {
    hardStop();
    toJungle("day");
    tribeLite(true);
    step = "alarm";
    if (tribe.village) { tribe.village.populate(J.spots); tribe.village.setMood("alarm", 0); }
    hideMembers();
    ctx.gear.clear();
    walkSpeed();
    const c = J.camp;
    player.teleport(c.x - 1, c.z - 3, PI + 0.4);
    cam.yaw = PI + 0.4;
    friend.visible = true;
    friend.place(c.x - 0.2, c.z - 3.6, PI);
    mem.burra.visible = true; mem.burra.place(c.x - 2.2, c.z - 4.2, PI + 0.3);
    A("jungleAmbience", true, "day");
    M("play", "farlands", { at: "now", intensity: 0.3 });
    ctx.saveSpot("alarm");
    const g = gen;
    const go = () => {
      if (g !== gen) return;
      friend.do("follow", { dist: 1.0, side: -0.6 });
      mem.burra.do("follow", { dist: 2.2, side: 0.9 });
      player.enabled = true;
      ui.showHud(true);
      objective("alarm", "Go to the grove", "with Pip and Burra · follow the marker");
      setHints("Walk to the glowing marker at the edge of the camp.", "The grove path starts at the camp gate - the light shows the way.");
      setGoal(J.campGate.x, gy(J.campGate.x, J.campGate.z) + 0.3, J.campGate.z, 0xc8a0ff);
    };
    if (!story) { cinema.fade("clear", 0.6); go(); return; }
    cinema.play([
      { fade: "clear", dur: 1.4 },
      { shot: { pos: [c.x + 2.5, gy(c.x, c.z) + 2.4, c.z - 8], look: [c.x - 1, gy(c.x, c.z) + 0.6, c.z - 3], fov: F(44), to: { pos: [c.x + 1.6, gy(c.x, c.z) + 1.6, c.z - 6.4] }, dur: 9, ease: "inOut" }, hold: false },
      { caption: "Morning. The Far Lands Portal opened by itself in the night.", dur: 2.8, narr: true },
      { caption: "Something small is standing in it.", dur: 2.4, narr: true },
      { call: () => { mem.burra.emote && mem.burra.emote("alarm"); } },
      { caption: "[It opened by itself. That has never happened.]", dur: 2.8, who: "Burra" },
      { call: () => { friend.emote("curious"); } },
      { caption: "Pip holds your side and doesn't let go.", dur: 2.4, narr: true },
    ], { skippable: true, onDone: go });
  }
  function updateAlarm() {
    if (cinema.playing || !player.enabled) return;
    const p = J.campGate;
    ui.setPing(ctx.bearing(p.x, p.z), 0.6, "goal");
    if (Math.hypot(player.x - p.x, player.z - p.z) < 2.6) startArrive();
  }

  // the fights start just inside the court, beside (not behind) the south rune stone, facing the robots
  const FIGHT_START = { x: 1.6, z: 56.2 };
  const FIGHT_YAW = Math.atan2(0 - FIGHT_START.x, 62.4 - FIGHT_START.z);
  function placeCourt() {
    player.teleport(G.court.x, G.court.z, 0);
    cam.yaw = 0;
  }
  function placeFight() {
    player.teleport(FIGHT_START.x, FIGHT_START.z, FIGHT_YAW);
    cam.yaw = FIGHT_YAW;
  }
  // the fight's "done" only counts for the fight it was given to (a quit / retry / skip in between drops it)
  function doneFor() { const g = gen; return () => { if (g === gen) fightDone(); }; }
  function hideFriends() {
    // Pip and Burra behind the west stones, safe from the robots
    friend.visible = true; friend.place(-9.6, 57.2, 1.2); friend.do("sit", { at: { x: -9.6, z: 57.2, yaw: 1.2 } });
    mem.burra.visible = true; mem.burra.place(-10.4, 58.4, 1.3); mem.burra.do("idle", {});
  }
  function startArrive() {
    hardStop();
    toGrove("morning");
    tribeLite(true);
    step = "arrive";
    hideMembers();
    ctx.saveSpot("arrive");
    grove.portal.set(1);
    player.teleport(2.8, 52.9, 0); cam.yaw = 0;
    friend.visible = true; friend.place(2.0, 52.5, 0);
    mem.burra.visible = true; mem.burra.place(3.9, 52.1, 0);
    // the three come out of the portal
    babies.reset(); babies.show(true); babies.setRobot(0);
    // they step out of the swirl on both sides of the north rune stone (never hidden behind it)
    const OUT = [[-1.3, 68.8], [-2.5, 68.5], [1.3, 68.8]];
    for (const b of babies.list) { b.group.visible = true; b.group.scale.setScalar(2.3); babies.place(b, OUT[b.i][0], OUT[b.i][1], PI); }
    M("play", "farlands", { at: "now", intensity: 0.2 });
    const portalHum = bed(A("portalHum", 0.6));
    void portalHum;
    const g = gen;
    const P = G.portal || { x: 0, y: 0, z: 70.4 };
    // the babies come out beside the north rune stone (not behind it), on the court floor (-0.5)
    const cz = G.court.z, gc = gy(G.court.x, cz);
    cinema.play([
      { fade: "clear", dur: 1.0 },
      { shot: { pos: [0.4, 1.2, 52.6], look: [0, 1.3, 70.4], fov: F(40), to: { pos: [0.3, 0.9, 55.5] }, dur: 5, ease: "inOut" }, hold: false },
      { caption: "The portal is open. It hums.", dur: 2.4, narr: true },
      { call: () => { babies.goTo(babies.list[0], -0.9, 64.0, 1.3); babies.goTo(babies.list[1], -2.9, 63.4, 1.3); babies.goTo(babies.list[2], 1.4, 63.6, 1.3); A("babyChirp", 0); } },
      // low on the court, from the east side (the stone stays out of the way): three small shapes walk out of the light
      { shot: { pos: [3.2, 0.05, 59.0], look: [-0.7, -0.2, 65.8], fov: F(46), to: { pos: [2.8, 0.0, 59.6] }, dur: 5, ease: "inOut" }, hold: false },
      { caption: "Three small shapes step out of the light.", dur: 2.8, narr: true },
      { shot: { pos: [0.9, -0.12, 60.4], look: [-1.1, -0.25, 64.0], fov: F(40), to: { pos: [0.7, -0.16, 60.9] }, dur: 5, ease: "inOut" }, hold: false },
      { call: () => { babies.setRobot(1, 0.4); A("robotServo"); M("stinger", "glitch"); } },
      { wait: 0.8 },
      { call: () => { for (let i = 0; i < 3; i++) A("robotBeep", i); FX("shockRing", -0.9, 63.8, 6, 6, 0xb070ff); A("rockCrack"); cinema.shake(0.08, 0.6); } },
      { caption: "Steel faces. Red eyes. The ground cracks under them.", dur: 2.6, narr: true },
      // Pip and Burra beside you at the edge of the court, faces toward the camera
      { shot: { pos: [2.6, gc + 0.6, cz + 3.4], look: [2.7, gc + 0.15, cz], fov: F(48), dur: 4 }, hold: false },
      { call: () => { friend.emote("sad"); } },
      { caption: "[Those aren't babies. They were never babies.]", dur: 3, who: "Pip" },
      { call: () => { mem.burra.do("goto", { x: -10.4, z: 58.4, run: true }); friend.do("goto", { x: -9.6, z: 57.2, run: true }); } },
      // wide: the two run to the west stones
      { shot: { pos: [5.4, gc + 1.7, cz - 2.2], look: [-5.4, -0.3, 56.2], fov: F(54), to: { pos: [4.8, gc + 1.6, cz - 1.8] }, dur: 3, ease: "inOut" }, hold: false },
      { caption: "Burra pulls Pip behind the stones.", dur: 2.4, narr: true },
      { shot: { pos: [2.4, 0.25, 58.6], look: [-0.8, -0.15, 64.0], fov: F(44), dur: 3.5 }, hold: false },
      { card: { kicker: "BOSS", title: "THE ROBOT BABIES", hold: 1.6 } },
    ], { skippable: true, onDone: () => { if (g === gen) startFight(0, true); } });
    void P;
  }

  // ---- the fight
  function fightKit() {
    wearGear();
    walkSpeed(1.1);
    ab.buttons({ sting: true, slap: true });
    const tries = ctx.checkpoint.tries || 0;
    const extra = tries >= 3 ? 2 : 0;
    ctx.health.enable({ max: 6 + extra, hearts: true, regen: 0.2, regenDelay: 6, label: "Health" });
    ctx.health.onHurt = () => { A("robotBeep", 1); };
    robots.teleK = tries >= 6 ? 1.5 : tries >= 3 ? 1.25 : 1;
    ab.scream.enable({ chargeTime: 0.8, minCharge: 0.2, cooldown: 2.2, tap: true }); // owner: one tap screams at full power
    ab.scream.onStart = () => { if (platypus.screamCharge) platypus.screamCharge(0.02); };
    ab.scream.onCharge = (f) => { if (platypus.screamCharge) platypus.screamCharge(f); A("screamCharge", f); };
    ab.scream.onCancel = ab.scream.onFizzle = () => { if (platypus.screamCharge) platypus.screamCharge(0); A("screamCharge", 0); };
    ab.scream.onRelease = onScream;
  }
  const FIGHT_HINTS = [
    ["Wait for it to OVERHEAT, then hit its glowing back!", "Scream (R) to make it turn around!"],
    ["Fern jumps at you - run out of the red circle. Dot blinks behind you - walk away from the magnet.", "After every power a robot overheats. Run behind it and hit the orange cores (J)."],
    ["JUMP the ring on the ground. Don't jump when the high laser comes.", "When the tower overheats, run behind it and hit it - one core each time."],
  ];
  function startFight(n, story) {
    hardStop();
    toGrove("morning");
    tribeLite(true);
    hideMembers();
    grove.portal.set(1);
    fightN = n;
    step = "fight" + (n + 1);
    ctx.saveSpot(step);
    coresTotal = n === 0 ? 0 : n === 1 ? 3 : 9;
    placeFight();
    hideFriends();
    fightKit();
    ctx.checkpoint.set(step, {
      x: FIGHT_START.x, z: FIGHT_START.z, yaw: FIGHT_YAW, label: n === 0 ? "THE ROBOT BABIES" : n === 1 ? "Checkpoint" : "THE TOWER", silent: n === 0 && story,
      restore: () => { gen++; ctx.clearTimers(); fightKit(); robots.start(fightN, doneFor()); coresTotal = fightN === 0 ? 0 : fightN === 1 ? 3 : 9; fightUi(); cam.yaw = FIGHT_YAW; return true; },
    });
    robots.start(n, doneFor());
    M("play", "robots", { at: "now", intensity: 0.7 + n * 0.12 });
    M("setPhase", n);
    bed(A("portalHum", 0.3));
    ui.boss.show(n === 2 ? "THE TOWER" : "THE ROBOT BABIES", 3);
    fightUi();
    setHints(FIGHT_HINTS[n][0], FIGHT_HINTS[n][1]);
    const g = gen;
    const begin = () => { if (g !== gen) return; player.enabled = true; ui.showHud(true); };
    if (n === 0 || !story) { cinema.fade("clear", 0.5); begin(); return; }
    // a short reveal for phases 1 and 2
    player.enabled = false;
    robots.stop();
    const tower = n === 2;
    cinema.play([
      { fade: "clear", dur: 0.6 },
      { shot: { pos: [1.5, 0.5, 58.6], look: [0, tower ? 0.2 : -0.15, 64.8], fov: F(44), to: { pos: [0.9, 0.35, 59.6] }, dur: 4, ease: "inOut" }, hold: false },
      { call: () => { A("robotServo"); for (let i = 0; i < 3; i++) A("robotBeep", i); M("stinger", tower ? "phase" : "danger"); } },
      { caption: tower ? "The last two climb onto Pebble's back... ALL THREE, stacked into a TOWER." : "[Two more!] Fern and Dot march out of the light.", dur: 3, narr: !tower, who: tower ? undefined : "Pip" },
      tower ? { card: { kicker: "BOSS", title: "THE TOWER", hold: 1.2 } } : { wait: 0.2 },
    ], { skippable: true, onDone: () => { if (g !== gen) return; robots.start(fightN, doneFor()); begin(); } });
  }
  function fightUi() {
    const n = fightN, done = robots.cores;
    objective("fight" + n + ":" + done, FIGHT_TEXT[n] + " " + done + "/" + FIGHT_NEED[n], n === 0 ? (ctx.touch ? "Sting · Slap · Scream buttons" : "J sting · L slap · R scream") : n === 1 ? "dodge the powers · hit the overheated backs" : "jump the rings · stay low for the high laser");
    ui.boss.set(1 - (coresTotal + done) / 18);
    ui.boss.phase(n);
  }
  function fightDone() {
    if (!step.startsWith("fight")) return;
    const g = gen;
    if (fightN < 2) {
      ui.objectiveDone();
      M("stinger", "phase");
      player.enabled = false;
      later(0.6, () => { if (g === gen) startFight(fightN + 1, true); });
      return;
    }
    // the last one: silence, the last mist enters the portal
    ui.objectiveDone();
    ui.boss.hide();
    M("stop", 1.2);
    player.enabled = false;
    later(1.6, () => { if (g === gen) startPull(); });
  }
  function onRobot(type, i) {
    if (!step.startsWith("fight")) return;
    switch (type) {
      case "overheat":
        if (!overheatSeen) { overheatSeen = true; ui.hint(forTouch("It's OVERHEATING! Run behind it and hit the orange cores (J)!"), 3); }
        M("setIntensity", 1, 0.3);
        break;
      case "core": progressed(); A("stingHit"); fightUi(); M("stinger", "checkpoint"); break;
      case "down": {
        const b = babies.list[i];
        cinema.caption(b ? b.name + " powers down..." : "Down!", 2, { narr: true });
        A("babyCry", i);
        fightUi();
        break;
      }
      case "clank":
        if (!clankSeen) { clankSeen = true; ui.hint("CLANK! The front is armour. Get BEHIND it!", 3); }
        break;
      case "allDown": ui.boss.set(fightN === 2 ? 0 : 1 - (coresTotal + FIGHT_NEED[fightN]) / 18); break;
    }
  }
  function combatTick(dt) {
    if (cd.sting > 0) { cd.sting = Math.max(0, cd.sting - dt); ui.setCooldown("sting", cd.sting / CD.sting); }
    if (cd.slap > 0) { cd.slap = Math.max(0, cd.slap - dt); ui.setCooldown("slap", cd.slap / CD.slap); }
    // the marker: over the robot to go for (an overheated one first)
    let best = null, bd = 1e9, hot = false;
    for (const r of robots.R) {
      if (!r.on || r.down || !r.b.group.visible) continue;
      const isHot = r.st === "hot" || r.expose > 0;
      const d = Math.hypot(r.b.x - player.x, r.b.z - player.z) - (isHot ? 100 : 0);
      if (d < bd) { bd = d; best = r; hot = isHot; }
      if (fightN === 2) break;
    }
    if (best) {
      const b = best.b;
      setGoal(b.x, b.y + b.fly + 1.1, b.z, hot ? 0xff9a30 : 0xff4030);
      ui.setPing(ctx.bearing(b.x, b.z), hot ? 0.9 : 0.5, hot ? "goal" : "danger");
    } else { clearGoal(); ui.setPing(null); }
  }
  function nearestRobot(max) {
    let best = null, bd = max;
    for (const r of robots.R) { if (!r.on || r.down || !r.b.group.visible) continue; const d = Math.hypot(r.b.x - player.x, r.b.z - player.z); if (d < bd) { bd = d; best = r; } }
    return best;
  }
  function attack(kind) {
    if (!player.enabled || platypus.acting || cd[kind] > 0) return true;
    const t = (kind === "slap" ? platypus.slapHitTime : platypus.stingHitTime) || 0.25;
    const near = nearestRobot(3.2);
    if (near) { player.yaw = Math.atan2(near.b.x - player.x, near.b.z - player.z); player.face = player.yaw; }
    if (kind === "slap") platypus.tailSlap(); else { platypus.sting(); A("sting"); }
    cd[kind] = CD[kind];
    player.lock = Math.max(player.lock, t + 0.12);
    later(t, () => {
      const res = robots.hitPlayerStrike(kind);
      if (kind === "slap") A(res === "core" || res === "down" ? "tailSlapHit" : "tailSlap");
      if (res === "core" || res === "down") { cinema.shake(0.02, 0.15); }
    });
    return true;
  }
  function onScream(p) {
    if (platypus.screamCharge) platypus.screamCharge(0);
    A("screamCharge", 0);
    const dur = (platypus.scream ? platypus.scream(p, true) : 0) || 0.8;
    player.lock = Math.max(player.lock, Math.min(dur, 0.9));
    later(platypus.screamTime || 0.12, () => {
      A("scream", p, true);
      FX("screamWave", player.x, player.y + 0.3, player.z, p);
      cinema.shake(0.03 + 0.04 * p, 0.6);
      if (step.startsWith("fight")) { const n = robots.scream(player.x, player.z, p); if (n) progressed(); }
    });
  }

  // ---- the pull
  function startPull() {
    hardStop();
    toGrove("morning");
    tribeLite(true);
    hideMembers();
    step = "pull";
    ctx.saveSpot("pull");
    babies.hide();
    grove.portal.set(1);
    const sx = 1.4, sz = 62.6;
    player.teleport(sx, sz, 0);
    cam.yaw = 0;
    friend.visible = true; friend.place(sx + 0.3, sz - 1.2, 0.2);
    mem.burra.visible = true; mem.burra.place(sx - 0.7, sz - 2.4, 0.3);
    const pull = bed(S("pullBed"));
    void pull;
    const g = gen;
    const P = { x: 0, z: 70.4 };
    let dragOn = false;
    cinema.play([
      { fade: "clear", dur: 0.8 },
      // from the side: you, Pip and the portal in one frame
      { shot: { pos: [5.0, 0.6, sz - 2.4], look: [0.7, -0.15, sz + 1.2], fov: F(54), to: { pos: [4.6, 0.5, sz - 1.6] }, dur: 7, ease: "inOut" }, hold: false },
      { call: () => { FX("windStreaks", true, 0, 1, 0.9); A("portalOpen"); cinema.shake(0.05, 2.5); M("stinger", "danger"); } },
      { caption: "Silence. Then the portal breathes IN.", dur: 2.4, narr: true },
      { call: () => { dragOn = true; pullK = 0.25; for (let i = 0; i < 6; i++) FX("sparkle", v1.set((Math.random() - 0.5) * 6, 0.4 + Math.random(), sz + Math.random() * 4), 0x6aa04a, 4); } },
      { caption: "Leaves, dust, light - everything slides toward it. So do you.", dur: 2.6, narr: true },
      { call: () => { friend.do("follow", { dist: 0.5, side: 0 }); } },
      // close on you (the shot follows you as you slide, from the west so no stone is in the way): Pip grabs your tail
      { shot: { track: platypus.group, pos: [-2.1, 0.5, -0.9], look: [0.1, 0.1, -0.3], fov: F(50), dur: 6 }, hold: false },
      { wait: 0.6 },
      { caption: "Pip grabs your tail!", dur: 1.8, narr: true },
      { call: () => { mem.burra.do("goto", { x: -1.2, z: sz - 1.2, run: true }); } },
      { caption: "[Hold on!]", dur: 1.6, who: "Burra" },
      { call: () => { pullK = 1; friend.do("goto", { x: player.x - 0.5, z: player.z - 1.6, run: false }); friend.emote("sad"); } },
      { caption: "...Pip's paws slip.", dur: 1.6, narr: true },
      { shot: { pos: [0, 1.2, P.z - 4.4], look: [0, 1.4, P.z + 2], fov: F(52), to: { fov: F(70) }, dur: 1.6, ease: "in" }, hold: false },
      { call: () => { S("exitSwell"); cinema.shake(0.12, 1.2); } },
      { fade: "white", dur: 0.9 },
      { call: () => { dragOn = false; pullK = 0; FX("windStreaks", false); stopBeds(); toObbyFall(); } },
      // the fall lasts ~3 s: the caption ends while you are still in the air, then the landing
      { shot: { pos: [obby.P.cp[0].x + 7, obby.P.cp[0].y + 9, obby.P.cp[0].z - 6], look: [obby.P.cp[0].x, obby.P.cp[0].y + 12, obby.P.cp[0].z], fov: F(55), to: { pos: [obby.P.cp[0].x + 5, obby.P.cp[0].y + 2.2, obby.P.cp[0].z - 5], look: [obby.P.cp[0].x, obby.P.cp[0].y + 0.4, obby.P.cp[0].z] }, dur: 3.2, ease: "inOut" }, hold: false },
      { fade: "clear", dur: 0.6 },
      { caption: "You fall through a violet sky...", dur: 1.8, narr: true },
      { until: () => landed, max: 4 },
      { wait: 0.5 },
      { card: { kicker: "", title: "THE FAR LANDS", hold: 1.6 } },
    ], { skippable: true, onDone: () => { if (g === gen) startObby(0, true); } });
    // the drag is applied in update() while dragOn
    pullDrag = () => dragOn;
  }
  let pullDrag = () => false;
  function updatePull(dt) {
    if (!pullDrag() || pullK <= 0) return;
    // slide toward the portal (the player is not in control in a cutscene)
    const dz = 70.0 - player.z;
    // along x = 1.4 past the rune stone at (0, 66), then in toward the middle of the portal
    if (dz > 0.6) { player.z += Math.min(dz, (0.4 + pullK * 1.4) * dt); player.x = 1.4 - 1.0 * clamp((player.z - 66.8) / 2.6, 0, 1); player.y = gy(player.x, player.z); platypus.group.position.set(player.x, player.y, player.z); }
    platypus.group.rotation.set(-0.2 * pullK, 0, Math.sin(ctx.time.now * 20) * 0.05);
  }
  function toObbyFall() {
    leaveWorld(grove);
    obby.reset();
    toObby();
    section = 0;
    obby.setSection(0);
    const p = obby.P.cp[0];
    player.teleport(p.x, p.z, 0);
    player.scripted = true;
    fallOn = true; landed = false; fallY = p.y + 30; fallV = -2;
    player.y = fallY;
    platypus.group.position.set(p.x, fallY, p.z);
    platypus.pose("scared");
    windBed = bed(S("windBed"));
    M("play", "fall", { at: "now", intensity: 0.15 });
    M("setPhase", 0);
  }
  function updateFall(dt) {
    if (!fallOn) return;
    const p = obby.P.cp[0];
    fallV -= 5 * dt; fallY += fallV * dt;
    const ground = p.y;
    if (fallY <= ground) {
      fallY = ground; fallOn = false; landed = true;
      S("land", 1); FX("shockRing", p.x, p.z, 5, 3, 0xd8c8ff, ground); FX("dust", v1.set(p.x, ground, p.z), 1);
      cinema.shake(0.08, 0.4);
      platypus.pose(null); platypus.land && platypus.land(1);
      player.scripted = false;
    }
    player.y = fallY;
    platypus.group.position.set(p.x, fallY, p.z);
    platypus.group.rotation.set(Math.sin(ctx.time.now * 3) * 0.6, ctx.time.now * 2, Math.cos(ctx.time.now * 2.4) * 0.4);
  }

  // =====================================================================================================
  // PART 2 - THE FALL: the obby
  // =====================================================================================================
  function obbyKit() {
    ctx.gear.clear();
    // health on, no hearts, hidden: a fall is a death through ctx.health (B3), never a heart counter on screen
    ctx.health.enable({ max: 1, hearts: false, regen: 0, invuln: 0, label: "" });
    ui.setHealth(null);
    ctx.health.onDeath = () => { ui.setHealth(null); ctx.checkpoint.respawn({ slow: 0, fade: 0.15, text: "Fell! Try again" }); return true; };
    player.maxSpeed = 4.2; player.jumpV = 7.0; player.gravity = 17; player.kDampAir = 0.9;
    cam.wantDist = 5.2; cam.pitch = 0.5;
    ab.buttons({ jump: true });
  }
  function startObby(i, story) {
    hardStop();
    obby.reset();
    toObby();
    step = "obby" + (i + 1);
    section = i;
    obbyKit();
    obby.restore(i);
    applyAssist();
    const p = obby.P.cp[i];
    player.teleport(p.x, p.z, 0);
    cam.yaw = 0;
    lastStandEl = obby.SEC[i].pad; camRef = p.y; killRef = p.y;
    obby.camRefY = p.y;
    obby.killY = p.y - 6;
    windBed = bed(S("windBed"));
    ringBed = null;
    M("play", "fall", { at: "now", intensity: musicI(i) });
    M("setPhase", i === 5 ? 1 : 0);
    enterSection(i, true, story);
    player.enabled = true;
    ui.showHud(true);
    cinema.fade("clear", story ? 0.2 : 0.5);
  }
  function musicI(i) { return i >= 9 ? 1 : clamp((i + 1) / 10, 0.12, 0.95); }
  function enterSection(i, first, story) {
    section = i;
    step = "obby" + (i + 1);
    ctx.saveSpot(step);
    const p = obby.P.cp[i];
    ctx.checkpoint.set(step, { x: p.x, z: p.z, yaw: 0, label: "Checkpoint " + (i + 1) + "/10", silent: !!(first && (story || i === 0)), restore: restoreSection });
    if (!first) { obby.setSection(i); obby.cascade(i - 1); M("setIntensity", musicI(i), 1.5); M("setPhase", i === 5 ? 1 : 0); }
    applyAssist();
    setHints(OBBY_HINTS[i][0], OBBY_HINTS[i][1]);
    darkTo = i === 5 ? 1 : 0;
    if (i === 5) { flashBeat = -1; lastFlash = performance.now() / 1000 - 0.6; }
    if (i === 9 && !ringBed) ringBed = bed(S("ringBed"));
    questUi();
    if (i === 2 && !first) later(0.8, () => cinema.caption("Ropes! Jump at one to grab it.", 2.4, { narr: true }));
    if (i === 8 && !first) later(0.8, () => cinema.caption("Ladders round the corners. FLICK off them!", 2.4, { narr: true }));
  }
  const narrowHud = () => (window.innerWidth <= 700 && window.innerHeight > window.innerWidth);
  let hudNarrow = false;
  function questUi() {
    hudNarrow = narrowHud();
    if (hudNarrow) {
      ui.setQuests(null);
      // (the main line always names the control; the small line keeps to the section and the falls)
      objective("obby" + section + ":" + deaths, OBJ[section][0], "Section " + (section + 1) + "/10 · falls " + deaths);
      return;
    }
    objective("obby" + section, OBJ[section][0], OBJ[section][1]);
    ui.setQuests([
      { id: "sec", text: "Section " + (section + 1) + "/10 · " + obby.SEC[section].name, current: true },
      { id: "falls", text: "Falls: " + deaths },
    ], "THE FALL");
  }
  function applyAssist() {
    const t = secTries[section] || 0;
    obby.assist = t;
  }
  function restoreSection() {
    gen++; ctx.clearTimers();
    // let go of whatever we held
    if (rope.r) rope.r.grabbed = false;
    rope.on = false; rope.r = null; rope.good = false; obby.setTraj(0);
    lad.on = false; lad.l = null; lad.atTop = false; obby.showArrow(false);
    player.scripted = false; platypus.pose(null);
    platypus.group.rotation.set(0, 0, 0);
    endSpeed(true);
    falling = false;
    obby.camHold(false);
    obby.restore(section);
    applyAssist();
    lastStandEl = obby.SEC[section].pad;
    const p = obby.P.cp[section];
    camRef = p.y; obby.camRefY = p.y; killRef = p.y; obby.killY = p.y - 6;
    cam.yaw = 0;
    stopBelt();
    ui.setHealth(null);
    questUi();
    return true;
  }
  function onFall() {
    if (falling || !step.startsWith("obby") || ctx.checkpoint.respawning) return;
    falling = true;
    deaths++; secTries[section]++;
    S("fallWhoosh");
    obby.camHold(true, cam.tx, cam.ty, cam.tz);
    questUi();
    const t = secTries[section];
    if (t === 2 && section === 2) later(0.5, () => ui.hint("Let go at the FRONT of the swing!", 3.5));
    // (the assist from 5 tries on is quiet: bigger tiles, slower clocks - never announced)
    // from 15 tries: one concrete hint about the thing that got you, each time
    if (t >= 15) { const h = killHint(); later(0.6, () => ui.hint(h, 5)); }
    // the camera watches you fall for 0.5 s, then the death goes through health (no hearts) -> the checkpoint
    later(0.5, () => { if (!ctx.health.kill({ kind: "fall" })) ctx.checkpoint.respawn({ slow: 0, fade: 0.15, text: "Fell! Try again" }); });
  }
  // what got you: the rope, the ladder, or the last piece you stood on
  function killHint() {
    if (lastGrab === "rope") return forTouch(section === 9 ? "Hold W to swing high, then let go (Space) as the rope swings FORWARD." : "Let go (Space) right as the rope swings forward - the moving stone must be under you.");
    if (lastGrab === "ladder") return forTouch("Climb to the very top first. Then hold the arrow's way and press Space - let go of the arrow as you fly.");
    const e = lastStandEl >= 0 ? obby.EL[lastStandEl] : null, k = e ? e.k : "";
    switch (k) {
      case "belt": return forTouch(e.bk === "against" ? "That belt runs against you: hold W the whole way and jump at its very end." : e.flip ? "That belt flips! Wait for the click, then run with it." : "That belt pushes you sideways: lean the other way as you run.");
      case "jump": return "Stand on the green pad and let it throw you - steer onto the high ledge in the air.";
      case "speed": return forTouch("Run straight over the yellow pad and jump (Space) at the very END of the stone.");
      case "timed": return "Wait until the next tile is fully there. Red and flickering = it's about to go!";
      case "fall": return "Those stones drop half a second after you touch them: keep running, never stop.";
      case "beam": return "Walk to the end of the beam beside the block, then jump diagonally round its corner.";
      case "move": return "The stone moves: wait until it slides toward you, then jump.";
      case "ledge": return section === 8 ? forTouch("On the ladders: climb to the top, then hold the arrow's way and press Space.") : "Jump onto the middle of the ledge, not its edge.";
      default: return OBBY_HINTS[section][1];
    }
  }
  // an element under the player / an event of the world
  function onElement(kind, i, what) {
    if (!step.startsWith("obby")) return;
    const e = i >= 0 ? obby.EL[i] : null;
    switch (what) {
      case "step":
        if (!e) return;
        lastStandEl = i;
        if (kind === "pad" && e.s > section) { enterSection(e.s, false); progressed(); }
        if (kind === "goal") { /* the ring decides */ }
        if (kind === "jump") jumpPad(e);
        if (kind === "speed") speedPad(e);
        break;
      case "shake": case "crack": if (e && e.s === section) S("crack", clamp((e.cx - player.x) * 0.2, -1, 1)); break;
      case "fall":
        if (kind === "drop" && e && Math.abs(e.cz - player.z) < 24) S("tileFall", clamp((e.cx - player.x) * 0.2, -1, 1), Math.abs(e.cz - player.z) > 10);
        break;
      case "warn": S("beltClick"); break;
      case "flip": break;
      case "tick0": case "tick1": case "tick2": if (e && Math.abs(e.cz - player.z) < 8) S("timedTick", +what.slice(4)); break;
      case "vanish": if (e && Math.abs(e.cz - player.z) < 8) S("vanish"); break;
      case "land": if (typeof what === "number") S("land", what); break;
    }
    if (kind === "land" && typeof what === "number") S("land", what);
  }
  function jumpPad(e) {
    player.grounded = false; player.vy = 11; player.airT = 0;
    FX("shockRing", e.cx, e.cz, 5, 1.6, 0x60ff90, e.y); S("boing");
    if (platypus.jump) platypus.jump();
    progressed();
  }
  function speedPad(e) {
    if (speedT <= 0) { S("speedUp"); FX("windStreaks", true, 0, 1, 0.8); baseFov = ctx.camera.fov; }
    speedT = 2.2;
    void e;
  }
  function endSpeed(now) {
    if (speedT > 0 || fovK > 0) { if (baseFov) { ctx.camera.fov = baseFov; ctx.camera.updateProjectionMatrix(); } FX("windStreaks", false); }
    speedT = 0; fovK = 0;
    if (now && step.startsWith("obby")) player.maxSpeed = 4.2;
  }
  function tickSpeed(dt) {
    if (speedT <= 0 && fovK <= 0) return;
    speedT = Math.max(0, speedT - dt);
    const k = speedT > 0.4 ? 1 : speedT / 0.4;
    player.maxSpeed = 4.2 + (6.5 - 4.2) * k;
    if (player.speed > player.maxSpeed && player.grounded) player.speed = player.maxSpeed;
    fovK = k;
    if (baseFov && !cinema.playing) { ctx.camera.fov = baseFov + 8 * k; ctx.camera.updateProjectionMatrix(); }
    if (speedT <= 0) { fovK = 0; FX("windStreaks", false); if (baseFov) { ctx.camera.fov = baseFov; ctx.camera.updateProjectionMatrix(); } }
  }

  // ---- the dark section: flashes on their own 1.1 s clock (never more than one a second)
  function setDark(k, now) {
    darkTo = k;
    if (now) darkK = k;
    if (obby) { obby.setDark(darkK); obby.setFlash(0); }
    if (now && k === 0 && lights && lights.base) { lights.hemi && (lights.hemi.intensity = lights.base[0]); lights.sun && (lights.sun.intensity = lights.base[1]); lights.base = null; }
  }
  const FLASH_PER = 1.0, FLASH_BEATS = 2;
  let flashBeat = -1, lastFlash = -9;
  function tickDark(dt) {
    const was = darkK;
    darkK += clamp(darkTo - darkK, -dt * 0.8, dt * 0.8);
    if (darkK <= 0 && was <= 0) return;
    const L = findLights();
    if (!L.base) L.base = [L.hemi ? L.hemi.intensity : 1, L.sun ? L.sun.intensity : 1];
    // the flash: 0.3 s eased white-violet on every 2nd beat of the music (1.0 s at the dark section's 120 bpm), never
    // more than one a second (at least 0.98 s apart, whatever the clock does). Reduced motion: a soft 1.0 s pulse, same peak.
    let f = 0;
    if (darkTo > 0) {
      // real seconds (the flash limit is about the eye, not the game clock)
      const now = performance.now() / 1000;
      const b = music && typeof music.beat === "function" ? music.beat() : 0;
      const slot = b > 0 ? Math.floor(b / FLASH_BEATS) : Math.floor(now / FLASH_PER);
      if (slot !== flashBeat && now - lastFlash >= 0.98) { flashBeat = slot; lastFlash = now; if (!reduced) S("flash"); }
      const ph = now - lastFlash; // seconds since the last flash
      flashT = ph;
      f = reduced ? 0.95 * (0.5 - 0.5 * Math.cos(clamp(ph / FLASH_PER, 0, 1) * TAU)) : ph < 0.3 ? Math.sin((ph / 0.3) * PI) : 0;
    }
    flashK = f;
    obby.setDark(darkK); obby.setFlash(f);
    const lit = 1 - darkK * (0.92 - 0.85 * f);
    if (L.hemi) L.hemi.intensity = L.base[0] * lit;
    if (L.sun) L.sun.intensity = L.base[1] * lit;
    if (darkK <= 0) { if (L.hemi) L.hemi.intensity = L.base[0]; if (L.sun) L.sun.intensity = L.base[1]; L.base = null; obby.setFlash(0); flashK = 0; }
  }

  // ---- ropes
  function ropePoint(r, L, out) { out.set(r.x, r.y - Math.cos(r.a) * L, r.z + Math.sin(r.a) * L); return out; }
  function tryGrabRope() {
    if (player.grounded || rope.on || falling) return;
    const S2 = obby.SEC;
    for (let s = Math.max(0, section - 1); s <= Math.min(9, section + 1); s++) {
      for (const ri of S2[s].ropes) {
        const r = obby.ROPES[ri];
        if (ri === rope.last && ctx.time.now - rope.lastT < 0.7) continue;
        // distance from the body to the rope's lower 2 m
        const by = player.y + 0.35;
        // along the rope from the anchor: project
        const dx = player.x - r.x;
        if (Math.abs(dx) > 0.9) continue;
        const ux = 0, uy = -Math.cos(r.a), uz = Math.sin(r.a);
        const py = by - r.y, pz = player.z - r.z;
        let t = py * uy + pz * uz;
        t = clamp(t, r.len - 2, r.len);
        const cy = uy * t, cz = uz * t;
        const d = Math.hypot(dx - ux * t, py - cy, pz - cz);
        if (d <= 0.9) { grabRope(r, t); return; }
      }
    }
  }
  function grabRope(r, t) {
    rope.on = true; rope.r = r; rope.L = clamp(t, r.len - 1.6, r.len - 0.2); rope.good = false;
    r.grabbed = true;
    // the swing angle from where you are; the speed from how you came in
    const a = Math.atan2(player.z - r.z, r.y - (player.y + 0.35));
    const vz = Math.cos(player.yaw) * player.speed + player.kz, vy = player.vy;
    r.a = clamp(a, -1.0, 1.0);
    r.w = (vy * Math.sin(r.a) + vz * Math.cos(r.a)) / rope.L;
    if (r.w < 0.6) r.w = 0.6;
    player.scripted = true; player.kx = player.kz = 0; player.speed = 0; player.vy = 0; player.grounded = false;
    platypus.pose("carried", 0.15);
    lastGrab = "rope"; lastGrabT = ctx.time.now;
    S("ropeGrab");
    progressed();
  }
  function updateRope(dt) {
    const r = rope.r;
    if (!r) return;
    const L = rope.L, iy = ctx.input.y;
    let acc = -(17 / L) * Math.sin(r.a) - 0.15 * r.w;
    if (iy > 0.2 && Math.abs(r.a) < 0.96) acc += Math.sign(r.w || 1) * 1.5;
    if (iy < -0.2) r.w *= Math.exp(-2 * dt);
    r.w += acc * dt;
    r.a += r.w * dt;
    if (Math.abs(r.a) > 0.96 && Math.sign(r.w) === Math.sign(r.a)) r.w *= Math.exp(-8 * dt);
    if (Math.abs(r.a) > 1.15) { r.a = Math.sign(r.a) * 1.15; r.w = 0; }
    // creak at the ends of the swing
    rope.creak -= dt;
    if (Math.abs(r.w) < 0.25 && rope.creak <= 0) { rope.creak = 0.6; S("ropeCreak", Math.abs(r.a)); }
    ropePoint(r, L, v1);
    player.x = v1.x; player.y = v1.y - 0.5; player.z = v1.z; player.yaw = 0;
    const g = platypus.group;
    g.position.set(player.x, player.y, player.z);
    g.rotation.set(-r.a * 0.85, 0, 0);
    // the release preview
    predictRelease(r, L);
    obby.setTraj(r.indicator && !lad.on ? 16 : 0, predX, predY, predZ, rope.good);
  }
  function releaseVel(r, L) { const vt = r.w * L; return { vy: vt * Math.sin(r.a) + 2, vz: vt * Math.cos(r.a) }; }
  const relV = { vy: 0, vz: 0 };
  function predictRelease(r, L) {
    const vt = r.w * L;
    relV.vy = vt * Math.sin(r.a) + 2; relV.vz = vt * Math.cos(r.a);
    let x = player.x, y = player.y, z = player.z, vy = relV.vy, kz = relV.vz, sp = 0;
    const dt = 1 / 30, kd = Math.exp(-0.9 * dt);
    let good = false, n = 0, k = 0;
    for (let i = 0; i < 75; i++) {
      sp = Math.min(4.2, sp + 6 * dt);
      z += (kz + sp) * dt; kz *= kd;
      vy -= 17 * dt; y += vy * dt;
      if (i % 4 === 0 && n < 16) { predX[n] = x; predY[n] = y + 0.15; predZ[n] = z; n++; }
      const h = obby.heightAt(x, z, (i + 1) * dt);
      // flying into the side of a piece (more than a step below its top): the engine stops you there - a miss
      if (h > -50 && y < h - 0.45 && y > h - 4) { good = false; break; }
      if (vy < 0) {
        if (h > -50 && y <= h) {
          // a landing well inside a piece ahead (not the edge, not back where you came from)
          const ah = (i + 1) * dt, ei = obby.elementAt(x, z, ah), e2 = obby.elementAt(x, z + 0.35, ah), e0 = obby.elementAt(x, z - 0.45, ah);
          good = ei >= 0 && ei === e2 && ei === e0 && ei !== r.from && obby.EL[ei].z > r.z - 0.5;
          rope.landX = x; rope.landZ = z; rope.landE = ei; rope.landT = i * dt;
          break;
        }
        if (y < r.y - 12) break;
      }
      k = i;
    }
    for (let i = n; i < 16; i++) { predX[i] = predX[Math.max(0, n - 1)]; predY[i] = predY[Math.max(0, n - 1)]; predZ[i] = predZ[Math.max(0, n - 1)]; }
    rope.good = good;
    void k;
  }
  function releaseRope() {
    const r = rope.r;
    if (!r) return;
    const v = releaseVel(r, rope.L);
    r.grabbed = false;
    rope.on = false; rope.last = r.i; rope.lastT = ctx.time.now; rope.r = null; rope.good = false;
    obby.setTraj(0);
    player.scripted = false; player.grounded = false;
    player.vy = v.vy; player.kz = v.vz; player.kx = 0; player.speed = 0; player.yaw = 0;
    platypus.pose(null, 0.2);
    platypus.group.rotation.set(0, 0, 0);
    S("ropeRelease");
  }

  // ---- ladders
  function tryGrabLadder() {
    if (lad.on || falling) return;
    for (let s = Math.max(0, section - 1); s <= Math.min(9, section + 1); s++) {
      for (const li of obby.SEC[s].ladders) {
        const l = obby.LADDERS[li];
        if (obby.EL[l.pillar].st >= 2) continue;
        if (l === lad.last && ctx.time.now - lad.lastT < 0.35) continue;
        const air = !player.grounded;
        const rx = air ? 0.6 : 0.5;
        if (Math.abs(player.x - l.x) > rx) continue;
        const dz = l.z - player.z;
        if (dz < -0.1 || dz > (air ? 0.95 : 0.6)) continue;
        if (player.y < l.y0 - 0.4 || player.y > l.y1 + (air ? 1.2 : 0.2)) continue;
        if (!air && Math.abs(wrapA(player.yaw)) > PI / 3) continue;
        grabLadder(l);
        return;
      }
    }
  }
  function grabLadder(l) {
    lad.on = true; lad.l = l; lad.atTop = false; lad.flicked = false;
    player.scripted = true; player.speed = 0; player.kx = player.kz = 0; player.vy = 0; player.grounded = false;
    player.x = l.x; player.z = l.z - 0.3; player.yaw = 0;
    player.y = clamp(player.y, l.y0, l.y1 - 0.5);
    lad.rungY = player.y;
    platypus.pose("balance", 0.15);
    lastGrab = "ladder"; lastGrabT = ctx.time.now;
    S("rung");
    progressed();
  }
  function ladderSide() {
    // the stick / arrow keys are camera-relative: screen-right is world (-cos yaw, sin yaw)
    const ix = ctx.input.x;
    if (Math.abs(ix) < 0.3) return 0;
    const wx = -Math.cos(cam.yaw) * ix;
    return wx > 0 ? 1 : -1;
  }
  function updateLadder(dt) {
    const l = lad.l;
    if (!l) return;
    const iy = ctx.input.y;
    const top = l.y1 - 0.5;
    if (iy > 0.2) player.y = Math.min(top, player.y + 2 * dt);
    else if (iy < -0.2) player.y -= 3 * dt;
    lad.atTop = player.y >= top - 0.02;
    if (Math.abs(player.y - lad.rungY) > 0.36) { lad.rungY = player.y; S("rung"); }
    // slid to the bottom: stand on the ground there (or fall off into the void)
    if (player.y < l.y0) {
      player.y = l.y0;
      const h = obby.heightAt(player.x, player.z);
      leaveLadder();
      if (h > player.y - 0.3) { player.grounded = true; player.y = h; } else { player.grounded = false; player.vy = 0; }
      return;
    }
    const g = platypus.group;
    g.position.set(player.x, player.y + Math.sin(player.y * 9) * 0.02, player.z);
    g.rotation.set(-65 * PI / 180, 0, 0);
    // the ghost arrow on the first ladders
    obby.showArrow(!!l.arrow && lad.atTop, l.x + l.side * 0.75, player.y + 0.9, l.z - 0.35, l.side);
  }
  function leaveLadder() {
    lad.last = lad.l; lad.lastT = ctx.time.now;
    lad.on = false; lad.l = null; lad.atTop = false;
    obby.showArrow(false);
    player.scripted = false;
    platypus.pose(null, 0.15);
    platypus.group.rotation.set(0, 0, 0);
  }
  // a flick is a GUIDED arc: from the press until the landing the stick / arrow held the flick's way adds nothing, so
  // a child who keeps holding it (the hint says "hold the arrow's way") lands on the ledge instead of sailing past it.
  // The arc aims at the next route node (the ledge, or the mid-air ladder of a double flick).
  const flickRun = { on: false, vx: 0, t: 0 };
  function flickAim(l, side) {
    const r = obby.SEC[l.s] && obby.SEC[l.s].route;
    if (!r) return null;
    let k = -1;
    for (let i = 0; i < r.length; i++) if (r[i].ladder === l.i) { k = i; break; }
    const n = k >= 0 ? r[k + 1] : null;
    if (!n || (n.x - player.x) * side <= 0.2) return null;
    const vy = 5.8, g = player.gravity, drop = Math.max(-1.5, player.y - n.y);
    const t = (vy + Math.sqrt(Math.max(0, vy * vy + 2 * g * drop))) / g;
    return { vx: (n.x - player.x) / Math.max(0.3, t), t: t + 0.05 };
  }
  function flick() {
    const l = lad.l;
    if (!l) return;
    const side = ladderSide();
    const aim = side ? flickAim(l, side) : null;
    leaveLadder();
    player.grounded = false; player.speed = 0; player.yaw = 0;
    if (side) {
      player.kx = aim ? aim.vx : side * 4.2; player.kz = -1.2; player.vy = 5.8;
      flickRun.on = !!aim; flickRun.vx = aim ? aim.vx : 0; flickRun.t = aim ? aim.t : 0;
      player.yaw = side > 0 ? PI / 2 : -PI / 2;
      S("flick"); FX("footDust", player.x, player.y, player.z, 0.3, 0xc8b0ff);
      progressed();
    } else {
      player.kx = 0; player.kz = -2; player.vy = 4;
      player.yaw = PI;
    }
    if (platypus.jump) platypus.jump();
  }

  // ---- the per-frame obby
  function nextNode() {
    const S2 = obby.SEC[section];
    const r = S2.route;
    let best = null;
    for (let k = 0; k < r.length; k++) { const n = r[k]; if (n.z > player.z + 0.6 || (n.ladder !== undefined && Math.abs(n.z - player.z) < 0.8 && n.y > player.y + 0.5)) { best = n; break; } }
    if (!best) { const nx = obby.SEC[Math.min(9, section + 1)]; best = nx.route[0]; if (section === 9) { const x = obby.P.exit; exitNode.x = x.x; exitNode.y = x.y; exitNode.z = x.z; exitNode.el = obby.EL.length - 1; best = exitNode; } }
    return best;
  }
  function updateObby(dt) {
    if (fallOn) { updateFall(dt); return; }
    if (cinema.playing) { obby.camFix(dt, cam, player); return; }
    tickHints(dt);
    tickSpeed(dt);
    tickDark(dt);
    // what am I standing on?
    if (!player.scripted && player.grounded && !falling) {
      const i = obby.elementAt(player.x, player.z);
      obby.stepOn(i);
      if (i >= 0) { lastStandEl = i; camRef = obby.EL[i].y; killRef = obby.EL[i].y; if (lastGrab && ctx.time.now - lastGrabT > 0.4) lastGrab = ""; }
      const e = i >= 0 ? obby.EL[i] : null;
      // jump pads launch whenever you stand on one
      if (e && e.k === "jump" && player.grounded && player.vy <= 0) jumpPad(e);
      if (e && e.k === "speed") speedPad(e);
      // the belt hum
      // (the belt hum is not in beds: it starts and stops all the time; stopBelt() ends it)
      if (e && e.k === "belt") { if (!beltBed) beltBed = S("beltBed") || null; } else stopBelt();
    } else if (!player.grounded) stopBelt();
    if (!player.grounded && !player.scripted) obby.stepOn(-1);
    if (rope.on) { camRef = Math.min(camRef, player.y); updateRope(dt); }
    if (flickRun.on) {
      flickRun.t -= dt;
      if (flickRun.t <= 0 || player.grounded || lad.on || rope.on || falling) { flickRun.on = false; player.face = null; }
      else { player.kx = flickRun.vx; player.speed = 0; player.lock = Math.max(player.lock, 0.05); player.face = player.yaw; }
    }
    if (lad.on) { camRef = Math.max(camRef, player.y - 1.2); killRef = Math.min(killRef, lad.l ? lad.l.y0 : killRef); updateLadder(dt); }
    if (!rope.on && !lad.on && player.enabled && !falling) { tryGrabRope(); if (!rope.on) tryGrabLadder(); }
    obby.camRefY = camRef;
    obby.killY = killRef - 6;
    if (narrowHud() !== hudNarrow) questUi();
    // the scripted player falls off the edge of the world too (ropes / ladders never go below their pieces, but be safe)
    if (player.scripted && player.y < killRef - 6 && !falling) onFall();
    obby.camFix(dt, cam, player);
    // the marker: the next step; the exit ring always glows
    const n = nextNode();
    routeNext = n;
    if (n) {
      setGoal(n.x, (n.y || 0) + 1.2, n.z, n.goal ? 0xfff0c0 : 0xc8a0ff);
      const assistN = secTries[section] >= 10 ? 3 : 1;
      obby.highlight(n.el !== undefined && n.el >= 0 ? n.el : -1, assistN);
      ui.setPing(ctx.bearing(n.x, n.z), 0.4, "goal");
    }
    // actions shown on the button
    if (rope.on) setAct("Let go!", "Space"); else if (lad.on && lad.atTop) setAct("Flick!", "Space"); else setAct(null);
    // the way out
    if (section === 9) {
      const x = obby.P.exit;
      if (!ended && Math.hypot(player.x - x.x, player.z - x.z) < 1.7 && player.y > x.y - 0.5) { ended = true; startOut(true); }
    }
  }

  // =====================================================================================================
  // PART 3 - out, home
  // =====================================================================================================
  function startOut(story) {
    hardStop();
    step = "out";
    ctx.saveSpot("out");
    const g = gen;
    if (story) {
      // the last moment on the goal island: into the ring of light
      cinema.fade("white", 0);
    }
    toGrove("dawn");
    tribeLite(true);
    hideMembers();
    babies.hide();
    grove.portal.set(0.7);
    showLanterns(true);
    cinema.tint("warm", 0.12);
    const land = G.land || { x: 0, z: 64 };
    const lx = land.x + 1.4;
    player.teleport(lx, land.z + 2.2, PI);
    player.scripted = true;
    pullK = 0;
    let tumble = 0;
    outTumble = (dt) => {
      if (tumble >= 1) return;
      tumble = Math.min(1, tumble + dt / 1.4);
      const z = land.z + 4.6 - 4.4 * tumble, y = gy(lx, z) + Math.sin(tumble * PI) * 1.4;
      player.x = lx; player.z = z; player.y = y;
      platypus.group.position.set(player.x, y, z);
      platypus.group.rotation.set(tumble * TAU * 1.5, PI, 0);
      if (tumble >= 1) { platypus.group.rotation.set(0, PI, 0); platypus.pose("sit", 0.3); S("land", 0.8); FX("dust", v1.set(player.x, player.y, player.z), 1); }
    };
    M("stop", 1);
    cinema.play([
      { fade: "clear", dur: 1.6 },
      // low, from the side of the court: the portal behind, you tumbling out toward the camera
      { shot: { pos: [4.6, -0.05, land.z - 1.0], look: [1.0, -0.15, land.z + 3.4], fov: F(50), to: { pos: [4.2, -0.1, land.z - 0.6] }, dur: 7, ease: "inOut" }, hold: false },
      { call: () => { S("exitSwell"); } },
      { wait: 1.4 },
      { caption: "You tumble out of the portal onto the grove's grass.", dur: 2.6, narr: true },
      { shot: { pos: [2.6, 0.6, land.z - 3.4], look: [0.6, -0.1, land.z + 1.6], fov: F(52), dur: 4 }, hold: false },
      { caption: "It is dawn. The portal is still open - and quiet.", dur: 2.6, narr: true },
    ], { skippable: true, onDone: () => { if (g === gen) startHome(); } });
  }
  let outTumble = null, homeTick = null;
  function startHome() {
    hardStop();
    toGrove("dawn");
    tribeLite(true);
    step = "home";
    ctx.saveSpot("home");
    babies.hide();
    grove.portal.set(0.6);
    cinema.tint("warm", 0.12);
    const land = G.land || { x: 0, z: 64 };
    const hx = land.x + 1.4, hz = land.z + 0.2;
    player.teleport(hx, hz, PI);
    // scripted: the hug knocks you over (the level tilts the model, the engine leaves it alone)
    player.scripted = true;
    platypus.group.position.set(hx, gy(hx, hz), hz); platypus.group.rotation.set(0, PI, 0);
    platypus.pose("sit");
    showLanterns(true);
    // the tribe waited all night round the court
    if (tribe.village && grove.spots) { tribe.village.populate(grove.spots); tribe.village.setMood("calm", 0); }
    hideMembers();
    mem.burra.visible = true; mem.burra.place(0.2, land.z - 2.6, 0.5);
    if (mem.rok) { mem.rok.visible = true; mem.rok.place(2.9, land.z - 2.9, -0.5); }
    friend.visible = true; friend.place(hx - 0.4, land.z - 5.2, 0);
    FX("fireflies", false);
    const g = gen;
    let fin = false;
    const finish = () => { if (fin) return; fin = true; if (g === gen) win(); };
    // the knock-over: tip back and lie there a moment, then sit up again
    let tip = 0, tipTo = 0;
    homeTick = (dt) => {
      tip += clamp(tipTo - tip, -dt * 5, dt * 2.2);
      platypus.group.position.set(hx, gy(hx, hz) + 0.05 * Math.sin(tip * PI), hz);
      platypus.group.rotation.set(-1.1 * tip, PI, 0);
    };
    cinema.play([
      { fade: "clear", dur: 1.2 },
      // low and close, side on: Pip comes running from the court
      { shot: { pos: [hx + 2.6, -0.1, hz - 1.4], look: [hx - 0.2, -0.3, hz - 0.6], fov: F(46), to: { pos: [hx + 2.3, -0.15, hz - 1.1] }, dur: 8, ease: "inOut" }, hold: false },
      { call: () => { friend.do("goto", { x: hx, z: hz - 0.5, run: true }); A("friendChirp", "happy"); } },
      { wait: 1.5 },
      { call: () => { tipTo = 1; cinema.shake(0.05, 0.3); platypus.nuzzle && platypus.nuzzle(); friend.emote("happy"); FX("hearts", v1.set(hx, player.y + 0.4, hz), 8); M("motif", "pip", { gain: 0.9 }); } },
      { caption: "Pip runs at you so fast she knocks you over with a hug.", dur: 2.8, narr: true },
      { call: () => { tipTo = 0; if (tribe.village) tribe.village.setMood("cheer", 0.6); A("tribeCheer", 1); } },
      // over your shoulder to the court: Burra and Rok close, the tribe and its lanterns on the rim behind
      { shot: { pos: [hx + 0.9, 0.45, hz + 2.2], look: [0.6, -0.1, 57.5], fov: F(50), to: { pos: [hx + 0.7, 0.4, hz + 1.8] }, dur: 6, ease: "inOut" }, hold: false },
      { caption: "The whole tribe waited all night round the court, with lanterns.", dur: 2.8, narr: true },
      { shot: { pos: [hx + 1.4, 0.3, hz - 0.9], look: [0.3, -0.05, land.z - 2.2], fov: F(40), dur: 6 }, hold: false },
      { caption: "[You went to the Far Lands... and came back alive.]", dur: 3, who: "Burra" },
      { caption: "[Only a god can do that.]", dur: 2.4, who: "Rok" },
      { call: () => { M("stop", 1.5); } },
      { caption: "Burra looks at you for a long moment.", dur: 2.6, narr: true },
      { wait: 0.6 },
    ], { skippable: true, onDone: finish });
  }

  // =====================================================================================================
  // level interface
  // =====================================================================================================
  function enter() {
    hardStop();
    step = "alarm";
    baseFov = ctx.camera.fov;
    toJungle("day");
  }
  function update(dt, time) {
    if (step === "boot" || step === "done") return;
    if (place === "jungle") {
      tribe.update(dt, time); friend.update(dt, time);
      if (step === "alarm") { tickHints(dt); updateAlarm(); }
      return;
    }
    if (place === "grove") {
      tribe.update(dt, time); friend.update(dt, time);
      if (step.startsWith("fight")) {
        tickHints(dt);
        combatTick(dt);
        robots.update(dt);
      } else babies.update(dt);
      if (step === "pull") updatePull(dt);
      if (step === "out" && outTumble) outTumble(dt);
      if (step === "home" && homeTick) homeTick(dt);
      return;
    }
    if (place === "obby") updateObby(dt);
  }
  function onAction(name) {
    if (cinema.playing) return false;
    if (step.startsWith("fight")) {
      if (name === "primary") return attack("sting");
      if (name === "tailSlap") return attack("slap");
      return false;
    }
    if (step.startsWith("obby") && name === "jump") {
      if (rope.on) { releaseRope(); return true; }
      if (lad.on) { flick(); return true; }
    }
    return false;
  }
  function exit() {
    hardStop();
    cinema.tint(null);
    A("stopAll");
    FX("fireflies", false);
    friend.reset(); friend.visible = true;
    tribe.reset(); tribeLite(false);
    babies.reset();
    for (const b of babies.list) { b.group.visible = true; b.group.scale.set(1, 1, 1); }
    for (const o of [babies.group, robots.group]) if (o && o.parent) o.parent.remove(o);
    robots.release();
    groveLook(false);
    if (baseFov) { ctx.camera.fov = baseFov; ctx.camera.updateProjectionMatrix(); }
    setDark(0, true);
    obby.reset();
    jungle.reset(); grove.reset();
    leaveWorld(grove); leaveWorld(obby); leaveWorld(jungle);
    FX("setGround", null, null);
    place = ""; step = "boot"; ended = false;
  }
  function win() {
    if (step === "done" || step === "boot") return;
    hardStop();
    step = "done";
    cinema.endCard("YOU CAME BACK FROM THE FAR LANDS.", { hold: 2.5, sub: "LEVEL 15 COMPLETE" }, () => ctx.complete());
  }
  function skipTo(name) {
    if (step === "boot" || STEPS.indexOf(name) < 0) return false;
    ended = false;
    switch (name) {
      case "alarm": startAlarm(false); break;
      case "arrive": startArrive(); break;
      case "fight1": startFight(0, false); break;
      case "fight2": startFight(1, false); break;
      case "fight3": startFight(2, false); break;
      case "pull": startPull(); break;
      case "out": startOut(false); break;
      case "home": startHome(); break;
      default:
        if (name.startsWith("obby")) { deaths = 0; secTries.fill(0); startObby(+name.slice(4) - 1, false); }
        else win();
    }
    return true;
  }
  return {
    build, enter, start, update, exit, onAction, skipTo, win, STEPS,
    state() {
      return {
        step, place, hp: ctx.health.on ? Math.round(ctx.health.hp * 10) / 10 : 0, tries: ctx.checkpoint.tries || 0,
        fight: fightN, cores: robots ? robots.cores : 0, alive: robots ? robots.alive : 0,
        section, deaths, secTries: secTries.slice(), falling, rope: rope.on, ropeGood: rope.good, ladder: lad.on, ladderTop: lad.atTop,
        speed: speedT > 0, dark: Math.round(darkK * 100) / 100, flash: Math.round(flashK * 100) / 100,
        standing: obby ? obby.standing : -1, action: actName || "",
      };
    },
  };
}
