// level19.js - AREA 2 · LEVEL 2 "THE TRIBE" (STORY7.md, AREA2.md Part C level 19).
// The new platypus's small tribe grows: at the river he meets Kiri from the strict Stone tribe across the water; that night
// he sneaks her out past their lantern guards (caught = back to the last checkpoint, nothing lost); back home he gathers
// sticks, stones and food and builds huts, a storehouse and a fishing dock while new members walk in from the woods;
// Kiri makes a nest and three eggs hatch into pups that follow him about; then a few fast days of keeping the tribe
// running (food, a storm-broken hut, a critter raid, a squabble over a fish) and a big feast.
// Beats (skipTo + ctx.saveSpot names): meet, sneak, escape, build, eggs, food, storm, raid, squabble, feast.
// Cutscenes are skippable once the level has been beaten; the finale is two chained sequences ending in ONE win() (A10).
// World / camp / sneak live in ../a2tribeWorld.js, ../a2tribeCamp.js, ../a2tribeSneak.js; sounds in ../a2sound19.js.
import { wearHero } from "../a2hero.js";
import { createTribe } from "../tribe.js";
import { createFriend } from "../friend.js";
import { createTribeWorld } from "../a2tribeWorld.js";
import { createTribeCamp } from "../a2tribeCamp.js";
import { createTribeSneak } from "../a2tribeSneak.js";
import { createSound19 } from "../a2sound19.js";

export const meta = { n: 19, title: "THE TRIBE", kicker: "AREA 2 · LEVEL 2" };

const PI = Math.PI, TAU = PI * 2;
const STEPS = ["intro", "meet", "sneak", "escape", "build", "eggs", "food", "storm", "raid", "squabble", "feast", "done"];
const END_TEXT = "THE TRIBE KEEPS GROWING.";
const END_SUB = "AREA 2 · LEVEL 2 COMPLETE";
const KIRI = "Kiri";
const KIRI_LOOK = { fur: 0x8e9098, belly: 0xece6da, bill: 0x4a4250 };
const BUILDS = [
  { id: "hut1", name: "a hut", short: "Hut", cost: { sticks: 3, stones: 0, food: 0 }, arrive: 3 },
  { id: "store", name: "a storehouse", short: "Storehouse", cost: { sticks: 3, stones: 2, food: 3 }, arrive: 2 },
  { id: "dock", name: "a fishing dock", short: "Fishing dock", cost: { sticks: 4, stones: 2, food: 0 }, arrive: 3 },
  { id: "hut2", name: "a second hut", short: "Hut 2", cost: { sticks: 5, stones: 3, food: 0 }, arrive: 4 },
  { id: "hut3", name: "a big family hut", short: "Hut 3", cost: { sticks: 5, stones: 3, food: 0 }, arrive: 5 },
];
const RES_NAME = { sticks: "sticks", stones: "stones", food: "food" };
// tribe size at the start of each beat (the founders from level 18 are three)
const MEMBERS = { meet: 3, sneak: 3, escape: 3, build: 3, eggs: 20, food: 20, storm: 22, raid: 24, squabble: 27, feast: 27 };
const EDGES = [[-30, -26], [30, -24], [0, -45], [-24, -42], [24, -42], [-30, -10], [30, -12]];

export function createLevel(ctx) {
  const { THREE, player, platypus, cam, ui, cinema, fx } = ctx;
  const audio = ctx.audio, music = ctx.music, ab = ctx.abilities, checkpoint = ctx.checkpoint;
  function A(name, a, b, c, d) { const f = audio[name]; if (typeof f !== "function") return undefined; try { return f.call(audio, a, b, c, d); } catch (e) { return undefined; } }
  function FX(name, a, b, c, d, e, g) { const f = fx[name]; if (typeof f !== "function") return undefined; try { return f.call(fx, a, b, c, d, e, g); } catch (err) { return undefined; } }
  function M(name, a, b) { const f = music && music[name]; if (typeof f !== "function") return undefined; try { return f.call(music, a, b); } catch (e) { return undefined; } }
  function SN(name, a, b) { const f = snd && snd[name]; if (typeof f === "function") f.call(snd, a, b); }
  function F(v) { const a = ctx.camera.aspect || 1.78; if (a >= 1.3) return v; return Math.min(80, (2 * Math.atan((Math.tan((v * PI) / 360) * 1.3) / a) * 180) / PI); }
  const seen = () => ctx.progress.isBeaten(meta.n);

  let world = null, camp = null, sneak = null, tribe = null, friend = null, snd = null, W = null;
  let undoHero = null, oldFriendName = "";
  let step = "boot", sub = "", gen = 0;
  const v1 = new THREE.Vector3();
  const scr = { x: 0, y: 0, visible: false };
  const goals = [], myCols = [], fires = [];
  let actName = null, actFn = null, objKey = "";
  let hints = null, hintT = 0, hintLv = 0;
  const VSP = [];
  // the run
  const R = { members: 3, inv: { sticks: 0, stones: 0, food: 0 }, built: [], next: 0, stored: 0, moss: [false, false, false], lined: false, eggs: 0, pups: 0,
    met: false, kiriOut: false, escaped: false, caught: 0, meters: { food: 0.6, homes: 0.8, happy: 0.6 }, fixed: false, shooed: 0, settled: false, feast: false, parts: [] };
  let pendingArrivals = 0, flashT = 0, wave2 = false, waveT = 0, raidT = 0, decayOn = false;

  const nearP = (p, r) => Math.hypot(player.x - p.x, player.z - p.z) <= r;
  const dist = (p) => Math.hypot(player.x - p.x, player.z - p.z);
  const later = (s, fn) => { const g = gen; ctx.after(s, () => { if (g === gen) fn(); }); };
  const keyHint = (keys, touch) => (ctx.touch ? touch : keys);
  function gy(x, z) { const h = world.heightAt(x, z), wa = world.waterAt(x, z) - 0.1; return h > wa ? h : wa; }
  function setGoals(list, hex) {
    const col = hex === undefined ? 0xffe08a : hex;
    while (goals.length > list.length) goals.pop().remove();
    for (let i = 0; i < list.length; i++) { const t = list[i], y = gy(t.x, t.z); if (goals[i]) goals[i].set(t.x, y, t.z); else { const b = FX("beacon", t.x, y, t.z, col); if (b) goals.push(b); } }
  }
  const ONE = [{ x: 0, z: 0 }], TWO = [{ x: 0, z: 0 }, { x: 0, z: 0 }];
  function setGoal(x, z, hex) { ONE[0].x = x; ONE[0].z = z; setGoals(ONE, hex); }
  function clearGoal() { while (goals.length) goals.pop().remove(); }
  function setAct(label, fn) { actFn = label ? fn : null; if (label !== actName) { actName = label; ui.setAction(label, "E"); } }
  const KEYS_RE = / ?\((?:E|Space|Q|J|R|hold Space)\)/g;
  const forTouch = (s) => (ctx.touch && typeof s === "string" ? s.replace(KEYS_RE, "").replace(/\bSpace\b/g, "Jump") : s);
  function objective(key, text, keys) { if (key !== objKey) { objKey = key; ui.setObjective(text, forTouch(keys || "")); } }
  function setHints(a, b) { a = forTouch(a); b = forTouch(b); hints = a ? [a, b || a] : null; hintT = 0; hintLv = 0; }
  function progressed() { hintT = 0; hintLv = 0; }
  function tickHints(dt) {
    if (!hints || !player.enabled || cinema.playing) return;
    hintT += dt;
    if (hintLv === 0 && hintT > 20) { hintLv = 1; ui.hint(hints[0], 4.5); }
    else if (hintLv === 1 && hintT > 45) { ui.hint(hints[1], 6); hintT = 20; }
  }
  function clearCols() { for (const c of myCols) { const i = ctx.colliders.indexOf(c); if (i >= 0) ctx.colliders.splice(i, 1); } myCols.length = 0; }
  function addCol(x, z, r) { const c = { x, z, r, on: true }; myCols.push(c); ctx.colliders.push(c); return c; }
  function save(name) { ctx.saveSpot(name); }
  function go(x, z, yaw) {
    player.teleport(x, z, yaw);
    const a = yaw || 0;
    cam.yaw = a;
    ctx.camera.position.set(x - Math.sin(a) * 3.2, player.y + 1.6, z - Math.cos(a) * 3.2);
    ctx.camera.lookAt(x, player.y + 0.4, z); ctx.camera.updateMatrixWorld();
  }
  function line(text, secs) { cinema.caption(text, secs || 3, { who: KIRI }); }
  function narr(text, secs) { cinema.caption(text, secs || 3, { narr: true }); }
  function float(text, kind) { ctx.project(platypus.group, scr, 0.6); if (scr.visible) ui.floatText(text, scr.x, scr.y, kind || "plain"); }
  const BEDS = ["morningBirds", "cricketNight", "forestNight", "river", "rain", "wind", "tribeChatter", "campFire"];
  function beds(o) { for (const k of BEDS) A(k, (o && o[k]) || 0); }
  function tune(state, intensity) { M("play", state, { at: "now", intensity: intensity === undefined ? 0.6 : intensity }); }

  // =====================================================================================================
  // build / setup
  // =====================================================================================================
  function build() {
    world = ctx.shared("a2tribeWorld", () => createTribeWorld(ctx));
    camp = ctx.shared("a2tribeCamp", () => createTribeCamp(ctx, world));
    sneak = ctx.shared("a2tribeSneak", () => createTribeSneak(ctx, world, camp.crowd));
    tribe = ctx.shared("tribe", () => createTribe(ctx));
    friend = ctx.shared("friend", () => createFriend(ctx));
    snd = ctx.shared("a2sound19", () => createSound19(ctx));
    W = world.P;
    world.group.add(camp.group, sneak.group);
    try { tribe.warm(); } catch (e) { /* built lazily then */ }
    // the village's homes, in the order the members arrive
    const C = W.C;
    for (let i = 0; i < 3; i++) { const a = 2.2 + i * 1.1; VSP.push({ x: C.x + Math.sin(a) * 4.3, z: C.z + Math.cos(a) * 4.3, yaw: a + PI, kind: i === 1 ? "idle" : "sit" }); }
    for (const b of BUILDS) {
      const s = W.SITES[b.id], toC = Math.atan2(C.x - s.x, C.z - s.z);
      for (let k = 0; k < b.arrive; k++) {
        if (b.id === "dock") { const x = s.x - 1.6 + k * 1.5, z = W.DOCK.z0 - 1.6 - (k % 2) * 0.8; VSP.push({ x, z, yaw: 0, kind: k === 1 ? "work" : "idle" }); continue; }
        const a = toC + (k - (b.arrive - 1) / 2) * 0.62, r = b.id === "store" ? 2.6 : 3.2;
        VSP.push({ x: s.x + Math.sin(a) * r, z: s.z + Math.cos(a) * r, yaw: a + (k % 2 ? 0.4 : PI), kind: ["idle", "sit", "work", "eat", "idle"][k % 5] });
      }
    }
    for (let k = 0; k < 10; k++) { const a = 0.3 + k * 0.63, r = 6.2 + (k % 3) * 0.8; VSP.push({ x: C.x + Math.sin(a) * r, z: C.z + Math.cos(a) * r, yaw: a + PI, kind: ["sit", "idle", "eat"][k % 3] }); }
    if (ctx.debug) ctx.debug.level19 = { world, camp, sneak, tribe, friend, R, VSP, get step() { return step; }, get sub() { return sub; } };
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
    ui.setAction(null); actName = null; actFn = null;
    ui.setQuests(null); ui.setExcitement(null); ui.setSeen(null); ui.setPing(null); ui.setArmy(null);
    ctx.setSpeaker(null);
    clearGoal(); setHints(null); clearCols();
    for (const f of fires) f.remove(); fires.length = 0;
    if (world) beds(null);
    A("underwater", false);
    FX("fireflies", false);
    ab.cancel();
    ab.potion.disable(); ab.scream.disable();
    ab.potion.onThrow = ab.potion.onEmpty = null; ab.scream.onRelease = null;
    ab.buttons({});
    ctx.health.disable();
    checkpoint.clear(); checkpoint.onRespawn = null;
    if (sneak) { sneak.stop(); sneak.setNight(false); sneak.onCaught = null; sneak.onNoise = null; sneak.ease = 1; sneak.show(false); }
    if (camp) { camp.critters.clear(); camp.critters.onEvent = null; camp.squabble(false); camp.clearArrivals(); camp.showGhost(null); }
    if (friend) { friend.attachTo(null); friend.reset(); friend.onEvent = null; }
    if (tribe) { tribe.reset(); }
    platypus.reset(); platypus.setCarry(false); platypus.pose(null);
    player.scripted = false; player.hidden = false; player.enabled = false; player.carrying = false;
    player.maxSpeed = 3; player.lock = 0; player.face = null; player.canJump = player.canDive = true;
    player.kx = player.kz = 0; player.invuln = 0;
    player.stop();
    cam.wantDist = 3.7; cam.pitch = 0.42;
    pendingArrivals = 0; flashT = 0; decayOn = false;
    if (world) { world.setRain(0); world.setWind(1); }
  }

  // one call puts the whole valley in the state a beat starts from
  function base(o) {
    if (ctx.world !== world) ctx.setWorld(world);
    world.group.add(tribe.group, friend.group);
    tribe.setWorld(world); friend.setWorld(world);
    FX("setGround", world.heightAt, (x, z) => { const w = world.waterAt(x, z); return w > -1e6 ? w : null; });
    world.setTime(o.time || "day", 0);
    ctx.setEnv(world.env, 0);
    world.setDock(false);
    // buildings
    R.built.length = 0;
    for (const id of o.built || []) R.built.push(id);
    for (const b of BUILDS) camp.setBuilt(b.id, R.built.indexOf(b.id) >= 0);
    camp.setBuilt("hut0", true);
    addCol(W.HUT0.x, W.HUT0.z, 1.9);
    for (const id of R.built) addBuildingCol(id);
    if (R.built.indexOf("dock") >= 0) world.setDock(true);
    R.next = BUILDS.findIndex((b) => R.built.indexOf(b.id) < 0); if (R.next < 0) R.next = BUILDS.length;
    // the village
    R.members = o.members;
    tribe.village.populate(VSP);
    tribe.village.hide();
    tribe.village.setCount(R.members);
    tribe.village.setMood(o.mood || "calm", 0);
    tribe.village.fire = { x: W.C.x, z: W.C.z };
    for (const k in tribe.members) tribe.members[k].visible = false;
    tribe.maxFull = 1;
    // Kiri
    friend.setName(KIRI); friend.body.setLook(KIRI_LOOK);
    friend.visible = o.kiri !== "none";
    // pups
    R.pups = o.pups || 0;
    camp.showPups(R.pups, player.x, player.z);
    camp.pupLead = player;
    // eggs / nest
    camp.setEggs(0); camp.setLining(!!o.lined, true);
    // the fire
    const C = W.C;
    fires.push(FX("campfire", C.x, world.heightAt(C.x, C.z) + 0.05, C.z, o.time === "night" ? 1.0 : 0.8) || { remove() {}, level() {} });
    // guards
    sneak.show(!!o.guards);
    sneak.setNight(o.time === "night");
    sneak.reset();
    if (o.time === "night") for (const t of W.torchSpots) { const h = FX("torch", t.x, t.y, t.z); if (h) fires.push(h); }
    inv(0, 0, 0);
    ui.setArmy(R.members, "Tribe");
  }
  function addBuildingCol(id) {
    const b = camp.buildings[id];
    if (b.kind === "hut") addCol(b.x, b.z, 1.9);
    else if (b.kind === "store") { addCol(b.x - 0.6, b.z, 1.2); addCol(b.x + 0.6, b.z, 1.2); }
  }
  function inv(s, t, f) { R.inv.sticks = s; R.inv.stones = t; R.inv.food = f; }
  function freePlay() { player.enabled = true; ui.showHud(true); }
  function ambDay() { beds({ morningBirds: 0.55, river: 0.35, tribeChatter: 0.25, campFire: 0.25 }); }
  function ambNight() { beds({ cricketNight: 0.5, forestNight: 0.4, river: 0.3 }); }
  function kiriFollow() { friend.do("follow", { dist: 1.5, side: 0.8 }); }
  function edgeNear(x, z) { let b = EDGES[0], bd = 1e9; for (const e of EDGES) { const d = Math.hypot(e[0] - x, e[1] - z); if (d < bd) { bd = d; b = e; } } return b; }
  // n newcomers walk in from the woods to their homes (the next village spots), then join the village
  function arrivals(n, tint) {
    for (let k = 0; k < n; k++) {
      const idx = R.members + pendingArrivals;
      if (idx >= VSP.length) break;
      const s = VSP[idx], e = edgeNear(s.x, s.z);
      pendingArrivals++;
      const g = gen;
      camp.arrive(e[0] + (k % 3) * 0.9, e[1] + Math.floor(k / 3) * 0.9, s.x, s.z, k * 0.6, idx % 5 === 4, () => {
        if (g !== gen) return;
        pendingArrivals--; R.members++;
        tribe.village.setCount(R.members);
        ui.setArmy(R.members, "Tribe");
        A("tribeChirp", "greet", 0.6, 0);
      }, tint);
    }
  }

  // =====================================================================================================
  // the opening: title card, then the camp in the morning
  // =====================================================================================================
  function start() {
    const g0 = gen;
    cinema.titleCard({ kicker: meta.kicker, title: meta.title }, () => {
      if (g0 !== gen) return;
      const g = gen;
      const C = W.C, y = gy(C.x, C.z), M0 = W.MEET;
      cinema.play([
        { shot: { pos: [C.x + 9, y + 6, C.z - 9], look: [C.x, y + 0.6, C.z], fov: F(46), to: { pos: [C.x + 6, y + 3.5, C.z - 5] }, dur: 7, ease: "inOut" }, hold: false },
        { fade: "clear", dur: 1.2 },
        { caption: "The new platypus has a tribe now: three friends, one hut, one fire.", dur: 3.6, narr: true },
        { caption: "But a tribe needs more than three.", dur: 2.6, narr: true },
        { shot: { pos: [M0.x - 3, 1.6, M0.z - 8], look: [W.kiriBank.x, 0.6, W.kiriBank.z], fov: F(38), to: { pos: [M0.x - 2, 1.2, M0.z - 6] }, dur: 5, ease: "inOut" }, hold: false },
        { caption: "Down at the river, across the water, somebody is humming a song.", dur: 3.4, narr: true },
        { fade: "black", dur: 0.6 },
      ], { skippable: seen(), release: 0.01, onDone: () => { if (g === gen) beginMeet(); } });
    });
  }

  // =====================================================================================================
  // MEET - wave across the river, swim to the flat rock, meet Kiri
  // =====================================================================================================
  function setupMeet() {
    hardStop();
    step = "meet"; sub = "river";
    base({ time: "day", members: MEMBERS.meet, kiri: "bank", guards: true });
    const s = W.start;
    go(s.x, s.z, 0);
    const k = W.kiriBank;
    friend.place(k.x, k.z, PI); friend.do("idle");
    sneak.reset();
    ambDay();
    tune("chill", 0.4);
  }
  function beginMeet() {
    if (step !== "meet") setupMeet();
    save("meet");
    cinema.fade("clear", 0.6);
    freePlay();
    sub = "river";
    objective("m1", "Go down to the river", "follow the light");
    setHints("Walk north, down to the edge of the river. Someone is waving on the other side!", "The light is on the river bank. Walk there and press E to wave.");
  }
  function updateMeet() {
    if (cinema.playing) return;
    const M0 = W.MEET;
    if (sub === "river") {
      const t = W.meetShore;
      setGoal(t.x, t.z);
      setAct(nearP(t, 2.6) ? "Wave" : null, waveToKiri);
    } else if (sub === "rock") {
      setGoal(M0.x, M0.z);
      objective("m2", "Swim to the flat rock in the river", "walk into the water");
      setAct(nearP(M0, 2.0) && friend.distTo(M0.x, M0.z) < 2.2 ? "Say hello" : null, meetKiri);
    }
  }
  function waveToKiri() {
    progressed(); setAct(null); ui.objectiveDone();
    platypus.celebrate();
    player.lock = 1.1;
    sub = "rock";
    friend.emote("happy");
    later(0.9, () => { line("[Oh! Hello over there! Wait - I'm coming!]", 2.6); friend.do("goto", { x: W.MEET.x + 0.45, z: W.MEET.z + 0.35, run: true }); });
    setHints("Kiri is swimming to the flat rock in the middle of the river. Walk into the water and swim there.", "Platypuses float! Just walk into the river and keep going to the flat rock.");
  }
  function meetKiri() {
    setAct(null); clearGoal(); ui.objectiveDone();
    player.enabled = false;
    R.met = true;
    const g = gen, M0 = W.MEET, y = 0.1;
    player.walkTo(M0.x - 0.45, M0.z - 0.3, { speed: 0.5, face: 0.9 });
    friend.do("goto", { x: M0.x + 0.4, z: M0.z + 0.35 });
    M("motif", "pip", { gain: 0.5 });
    cinema.play([
      { shot: { pos: [M0.x + 2.6, y + 1.2, M0.z - 1.6], look: [M0.x, y + 0.3, M0.z], fov: F(38), to: { pos: [M0.x + 2.1, y + 0.9, M0.z - 1.2] }, dur: 9, ease: "inOut" }, hold: false },
      { until: () => !player.walking, max: 2.5 },
      { call: () => { friend.lookAt(platypus.group); friend.emote("happy"); A("friendChirp", "happy", 0.8, 0); } },
      { caption: "[Hi! I'm Kiri. I live over there, with the Stone tribe.]", dur: 3.2, who: KIRI },
      { caption: "[You have a tribe too? With a FIRE? And nobody shouting rules?]", dur: 3.4, who: KIRI },
      { call: () => { platypus.nuzzle(); A("nuzzle"); FX("hearts", v1.set(M0.x, y + 0.5, M0.z), 4); } },
      { wait: 1.2 },
      { call: () => { friend.emote("sad"); } },
      { caption: "[Our chief says nobody may EVER leave. The guards watch all night.]", dur: 3.6, who: KIRI },
      { caption: "[But... I want to come with you.]", dur: 2.8, who: KIRI },
      { call: () => { SN("horn"); friend.emote("scared"); } },
      { shot: { pos: [M0.x - 2, 2.2, M0.z - 3], look: [W.S.x, 1.6, W.S.z - 6], fov: F(40), dur: 3.2 }, hold: false },
      { caption: "(far away, a horn: the Stone tribe's guards)", dur: 2.6, narr: true },
      { shot: { pos: [M0.x + 1.6, y + 0.8, M0.z - 1.4], look: friend.group, lookY: 0.25, fov: F(34), dur: 4 }, hold: false },
      { caption: "[That's the guard horn! Come and get me tonight. My hut has a BLUE cloth on the door!]", dur: 4, who: KIRI },
      { call: () => { friend.do("goto", { x: W.kiriBank.x, z: W.kiriBank.z, run: true }); } },
      { wait: 1.6 },
      { caption: "That night...", dur: 2, narr: true },
      { fade: "black", dur: 1 },
    ], { skippable: seen(), release: null, onDone: () => { if (g === gen) startSneak(); } });
  }

  // =====================================================================================================
  // SNEAK - night: swim across, sneak through the Stone camp to Kiri's hut (guards, cones, hiding, pebbles)
  // ESCAPE - lead Kiri out by the east gap, dive past the jetty lantern, swim home
  // =====================================================================================================
  const CPS = {
    bank: { at: () => W.nightStart, yaw: 0, phases: null, kiri: "none" },
    reeds: { at: () => W.landW, yaw: 0.6, phases: [0.0, 0.5, 0.25, 0.0, 0.0], kiri: "none" },
    kiri: { at: () => W.kiriDoor, yaw: 1.5, phases: [0.5, 0.0, 0.45, 0.5, 0.0], kiri: "follow" },
    reedsE: { at: () => W.landE, yaw: PI + 0.3, phases: [0.0, 0.5, 0.25, 0.0, 0.3], kiri: "follow" },
  };
  function nightBase(kiriOut) {
    base({ time: "night", members: MEMBERS.sneak, kiri: kiriOut ? "follow" : "none", guards: true });
    ambNight();
    tune("stealth", 0.4);
    sneak.start();
    sneak.onCaught = onCaught;
    sneak.onNoise = (x, z) => { if (world.waterAt(x, z) <= world.heightAt(x, z)) SN("pebble", ctx.bearing ? Math.sin(ctx.bearing(x, z)) : 0); progressed(); };
    ab.potion.enable({ count: 5, max: 5, cooldown: 0.5, range: [2, 12], flight: [0.45, 0.85], assist: 0, splash: 0.5 });
    ab.buttons({ potionLabel: "Pebble" });
    ab.potion.onThrow = (from, to, flight, apex) => { sneak.throwPebble(from, to, flight, apex); A("throwWhoosh"); };
    ab.potion.onEmpty = () => ui.hint("No pebbles left! The next checkpoint gives you more.", 2.2);
    cinema.tint("night", 0.25);
  }
  function setCp(id, silent) {
    const c = CPS[id], p = c.at();
    checkpoint.set(id, { x: p.x, z: p.z, yaw: c.yaw, label: "Checkpoint", silent: !!silent, restore: restoreCp });
  }
  function restoreCp(id) {
    const c = CPS[id];
    sneak.ease = Math.max(0.55, 1 - checkpoint.tries * 0.12);
    sneak.reset(c.phases || undefined);
    sneak.start();
    ab.potion.enable({ count: 5, max: 5, cooldown: 0.5, range: [2, 12], flight: [0.45, 0.85], assist: 0, splash: 0.5 });
    ab.buttons({ potionLabel: "Pebble" });
    const p = c.at();
    cam.yaw = c.yaw;
    if (c.kiri === "follow") { friend.visible = true; friend.place(p.x - Math.sin(c.yaw) * 1.1, p.z - Math.cos(c.yaw) * 1.1, c.yaw); kiriFollow(); }
    ui.setSeen(0, "hidden");
    return true;
  }
  function onCaught(g) {
    R.caught++;
    player.enabled = false;
    SN("spotted");
    A("tribeChirp", "war", 1, 0, 0.8);
    cinema.shake(0.02, 0.3);
    cinema.caption(["[HEY! Back to your own side of the river!]", "[Who's there?! Off you go!]", "[Not tonight, little one! Shoo!]"][R.caught % 3], 1.8, { who: "Stone guard" });
    ui.setSeen(1, "spotted");
    later(1.1, () => checkpoint.respawn({ slow: 0.25, text: "Caught! Try again" }));
  }
  function startSneak() {
    hardStop();
    step = "sneak"; sub = "swim"; save("sneak");
    nightBase(false);
    const s = W.nightStart;
    go(s.x, s.z, 0);
    friend.visible = false; friend.place(W.KIRI_HUT.x, W.KIRI_HUT.z, 0);
    setCp("bank", true);
    cinema.fade("clear", 1.0);
    freePlay();
    objective("s1", "Swim across to the reeds", keyHint("hold Space to swim under the water", "hold Jump to swim under the water"));
    setHints(keyHint("Swim north across the river to the tall reeds. Holding Space dives you under the water, where nobody can see you.", "Swim north across the river to the tall reeds. Hold Jump to dive under the water."),
      "In the reeds the guards can't see you. Watch their lantern light on the ground.");
    later(0.8, () => narr("Lanterns on the far bank. The Stone tribe's guards are awake.", 3.2));
  }
  function updateSneak() {
    if (cinema.playing || checkpoint.respawning) return;
    seenHud();
    if (sub === "swim") {
      setGoal(W.landW.x, W.landW.z, 0xc8e0ff);
      const h = world.inHide(player.x, player.z);
      if (h && h.kind === "reeds" && player.z > W.riverZ(player.x)) {
        sub = "camp"; ui.objectiveDone(); progressed(); setCp("reeds");
        objective("s2", "Sneak to Kiri's blue door", keyHint("avoid the lantern light · Pebble (Q)", "avoid the lantern light"));
        setHints(keyHint("Wait in the reeds until the guard walks away, then go through the gap in the fence. Hide in bushes; huts block their view. Throw a pebble (Q) to make a guard look somewhere else.", "Wait in the reeds until the guard walks away, then go through the gap in the fence. Throw a pebble to make a guard look away."),
          "Kiri's hut is at the back of their camp, on the right. Sneak round behind the huts on the left.");
        ui.hint(keyHint("Hidden in the reeds! Pebbles (Q, then click or J to throw) make the guards go and look.", "Hidden in the reeds! Throw a pebble to make the guards go and look."), 4);
      }
    } else if (sub === "camp") {
      const d = W.kiriDoor;
      setGoal(d.x, d.z, 0x8ab8ff);
      setAct(nearP(d, 1.7) ? "Whisper to Kiri" : null, whisperKiri);
    }
  }
  function seenHud() {
    const s = sneak.sus;
    ui.setSeen(s, s >= 1 ? "spotted" : s > 0.04 ? "suspicious" : "hidden");
  }
  function whisperKiri() {
    setAct(null); clearGoal(); ui.objectiveDone();
    player.enabled = false;
    sneak.stop();
    R.kiriOut = true;
    const g = gen, d = W.kiriDoor, h = W.KIRI_HUT, y = gy(d.x, d.z);
    friend.visible = true;
    friend.place(h.x + (d.x - h.x) * 0.55, h.z + (d.z - h.z) * 0.55, d.yaw + PI);
    friend.do("idle");
    cinema.play([
      { shot: { pos: [d.x - 2.2, y + 1.4, d.z - 1.8], look: [h.x, y + 0.5, h.z], fov: F(40), dur: 5 }, hold: false },
      { call: () => { friend.do("goto", { x: d.x + 0.6, z: d.z + 0.2 }); A("friendChirp", "curious", 0.4, 0); } },
      { wait: 1.2 },
      { call: () => { friend.emote("happy"); } },
      { caption: "[You CAME! Shh... follow me - no, I follow YOU. Let's go!]", dur: 3.2, who: KIRI },
    ], { skippable: seen(), onSkip: () => { friend.place(d.x + 0.6, d.z + 0.2, 0); }, onDone: () => { if (g === gen) beginEscape(false); } });
  }
  function beginEscape(fresh) {
    step = "escape"; sub = "out";
    if (fresh) {
      hardStop();
      nightBase(true);
      const d = W.kiriDoor;
      go(d.x, d.z, 1.5);
      friend.visible = true; friend.place(d.x - 1.1, d.z, 1.5);
      cinema.fade("clear", 0.9);
    }
    save("escape");
    sneak.start();
    setCp("kiri", fresh);
    kiriFollow();
    freePlay();
    objective("e1", "Lead Kiri out to the east reeds", keyHint("hide in bushes · Pebble (Q)", "hide in bushes"));
    setHints("Go right, past the bush, then down through the gap in the fence to the reeds by the river. Kiri copies everything you do.",
      keyHint("A guard walks up and down by the east gap. Wait in the bush until he turns away, or throw a pebble (Q) behind him.", "A guard walks up and down by the east gap. Wait in the bush until he turns away, or throw a pebble behind him."));
  }
  function updateEscape() {
    if (cinema.playing || checkpoint.respawning) return;
    seenHud();
    if (sub === "out") {
      setGoal(W.landE.x, W.landE.z, 0xc8e0ff);
      const h = world.inHide(player.x, player.z);
      if (h && h.kind === "reeds" && player.x > 12) {
        sub = "swim"; ui.objectiveDone(); progressed(); setCp("reedsE");
        objective("e2", "Swim home under the water", keyHint("dive past the jetty lantern: hold Space", "dive past the jetty lantern: hold Jump"));
        setHints(keyHint("The guard on the jetty shines his lantern over the water. Hold Space to swim UNDER the water and he can't see you.", "The guard on the jetty shines his lantern over the water. Hold Jump to swim UNDER the water."),
          "Swim to the light on your own side of the river. Kiri swims right behind you.");
      }
    } else if (sub === "swim") {
      setGoal(W.homeE.x, W.homeE.z, 0xffe08a);
      if (player.z < W.riverZ(player.x) - W.RW - 0.4 && !player.swimming) escaped();
    }
  }
  function escaped() {
    setAct(null); clearGoal(); ui.objectiveDone(); ui.setSeen(null);
    player.enabled = false;
    sneak.stop();
    R.escaped = true;
    const g = gen, p = W.homeE, y = gy(p.x, p.z);
    friend.place(player.x + 0.8, player.z - 0.4, PI);
    friend.do("idle");
    M("play", "chill", { at: "now", intensity: 0.4 });
    cinema.play([
      { shot: { pos: [p.x + 2.6, y + 1.2, p.z - 2.2], look: [player.x, y + 0.3, player.z], fov: F(40), dur: 5 }, hold: false },
      { call: () => { friend.emote("happy"); FX("hearts", v1.set(player.x, player.y + 0.5, player.z), 5); A("friendChirp", "happy", 0.9, 0); } },
      { caption: "[We did it! I'm FREE!]", dur: 2.6, who: KIRI },
      { call: () => { platypus.nuzzle(); A("nuzzle"); } },
      { caption: "[Now... show me your tribe. Let's make it the best tribe in the whole forest!]", dur: 3.6, who: KIRI },
      { fade: "black", dur: 1 },
    ], { skippable: seen(), release: null, onDone: () => { if (g === gen) startBuild(); } });
  }

  // =====================================================================================================
  // BUILD - gather sticks / stones / food; build a hut, a storehouse, a fishing dock and two more huts.
  // New members walk in from the woods after each building.
  // =====================================================================================================
  function campBase(st, extra) {
    base(Object.assign({ time: "day", members: MEMBERS[st], kiri: "camp", guards: false }, extra));
    ambDay();
  }
  function startBuild() {
    hardStop();
    step = "build"; sub = "gather"; save("build");
    campBase("build", { built: [] });
    const C = W.C;
    go(C.x + 1.5, C.z + 6, PI);
    friend.place(C.x + 2.6, C.z + 6.5, PI); kiriFollow();
    world.setTime("dawn", 0); ctx.setEnv(world.env, 0); world.setTime("day", 25);
    tune("build", 0.5);
    cinema.fade("clear", 1.0);
    freePlay();
    buildUi();
    setHints(keyHint("Walk to a glowing pile (sticks in the woods, stones by the river, berries on the bushes) and press E to gather. Then press E at the see-through hut to build it.", "Walk to a glowing pile and tap to gather. Then tap at the see-through hut to build it."),
      "The glowing lights always show where to go next.");
    later(0.6, () => line("[Wow, your camp! It needs more huts. I'll help - bring sticks and stones!]", 3.4));
  }
  function needOf(b) { const c = b.cost, I = R.inv; return { sticks: Math.max(0, c.sticks - I.sticks), stones: Math.max(0, c.stones - I.stones), food: Math.max(0, c.food - I.food) }; }
  function costText(b) { const c = b.cost, p = []; if (c.sticks) p.push(c.sticks + " sticks"); if (c.stones) p.push(c.stones + " stones"); if (c.food) p.push(c.food + " food"); return p.join(", "); }
  function invText() { const I = R.inv; return "You carry: " + I.sticks + " sticks · " + I.stones + " stones · " + I.food + " food"; }
  function buildUi() {
    const b = BUILDS[R.next];
    if (!b) { ui.setQuests(null); return; }
    if (!ctx.touch) ui.setQuests([{ id: "next", text: "Build " + b.short + ": " + costText(b), current: true }, { id: "inv", text: invText() }, { id: "done", text: "Built " + R.built.length + "/5" }], "The tribe");
    camp.showGhost(b.id);
    objKey = "";
  }
  function nearestOf(list) { let best = list[0], bd = 1e9; for (const p of list) { const d = dist(p); if (d < bd) { bd = d; best = p; } } return best; }
  function gather(kind) {
    progressed();
    const nb = R.built.length;
    const n = kind === "sticks" ? 3 + (nb >= 1 ? 1 : 0) + (nb >= 3 ? 1 : 0) : kind === "stones" ? 2 + (nb >= 2 ? 1 : 0) : 2 + (step === "build" ? 1 : 0);
    R.inv[kind] += n;
    player.lock = 0.8;
    platypus.eat();
    A(kind === "stones" ? "placeStone" : kind === "food" ? "eatFruit" : "materialPickup", kind === "sticks" ? "vine" : undefined);
    FX(kind === "food" ? "leaves" : "dust", player.x + Math.sin(player.yaw) * 0.5, player.y + 0.2, player.z + Math.cos(player.yaw) * 0.5, 8, kind === "food" ? 0x2f6a2a : 0x9c8c72);
    float("+" + n + " " + RES_NAME[kind]);
    if (step === "build") buildUi();
    if (helperNote === 0 && nb >= 1 && kind === "sticks") { helperNote = 1; ui.hint("Your new tribe members help: you get more each time now!", 2.6); }
  }
  let helperNote = 0;
  function resourceAct() {
    // the gather prompts (any beat that gathers)
    const s = nearestOf(W.STICKS), t = nearestOf(W.STONES), b = nearestOf(W.BERRIES);
    if (dist(s) < 2.3) return ["Gather sticks", () => gather("sticks")];
    if (dist(t) < 2.3) return ["Pick up stones", () => gather("stones")];
    if (dist(b) < 2.4) return ["Pick berries", () => gather("food")];
    return null;
  }
  function updateBuild() {
    if (cinema.playing) return;
    const b = BUILDS[R.next];
    if (!b) { clearGoal(); setAct(null); return; }
    const need = needOf(b), site = camp.buildings[b.id];
    const enough = !need.sticks && !need.stones && !need.food;
    if (enough) {
      setGoal(site.x, site.z, 0x9fe8ff);
      objective("b" + R.next + "go", "Build " + b.name + "!", keyHint("at the see-through " + b.short.toLowerCase() + " · Build (E)", "at the see-through " + b.short.toLowerCase() + " · tap Build"));
      setAct(nearP(site, b.id === "dock" ? 3.2 : 3.0) ? "Build " + b.short : null, () => doBuild(b));
      return;
    }
    // what is missing: the markers stand on the nearest pile of each missing thing
    const list = [];
    if (need.sticks) list.push(nearestOf(W.STICKS));
    if (need.stones) list.push(nearestOf(W.STONES));
    if (need.food) list.push(nearestOf(W.BERRIES));
    for (let i = 0; i < list.length && i < 2; i++) { TWO[i].x = list[i].x; TWO[i].z = list[i].z; }
    setGoals(list.length > 1 ? TWO : (ONE[0].x = list[0].x, ONE[0].z = list[0].z, ONE));
    const miss = []; if (need.sticks) miss.push(need.sticks + " more sticks"); if (need.stones) miss.push(need.stones + " more stones"); if (need.food) miss.push(need.food + " more food");
    objective("b" + R.next + "-" + need.sticks + "-" + need.stones + "-" + need.food, "Build " + b.name + ": get " + miss.join(", "), ctx.touch ? invText() : keyHint("glowing piles · Gather (E)", ""));
    const ra = resourceAct();
    setAct(ra ? ra[0] : null, ra ? ra[1] : null);
  }
  function doBuild(b) {
    setAct(null); progressed();
    const c = b.cost;
    R.inv.sticks -= c.sticks; R.inv.stones -= c.stones; R.inv.food -= c.food;
    R.built.push(b.id);
    camp.showGhost(null);
    camp.raise(b.id, 2.4);
    if (b.id === "dock") world.setDock(true);
    const site = camp.buildings[b.id];
    player.lock = 2.4; player.face = Math.atan2(site.x - player.x, site.z - player.z);
    friend.do("goto", { x: site.x + 1.6, z: site.z - 1.2 });
    for (let i = 0; i < 5; i++) later(0.15 + i * 0.45, () => { A(i % 2 ? "hammer" : "placeLog", "wood"); FX("dust", site.x + (Math.random() - 0.5) * 2, gy(site.x, site.z) + 0.2, site.z + (Math.random() - 0.5) * 2, 0.6); });
    later(2.5, () => {
      addBuildingCol(b.id);
      SN("built"); A("tribeCheer", 0.5);
      ui.call(b.short.toUpperCase() + " BUILT!", "+" + b.arrive + " new friends are coming!", "perfect");
      R.next = BUILDS.findIndex((q) => R.built.indexOf(q.id) < 0); if (R.next < 0) R.next = BUILDS.length;
      arrivals(b.arrive);
      kiriFollow();
      if (R.next >= BUILDS.length) { ui.setQuests(null); clearGoal(); objective("bdone", "Welcome the new tribe members!", ""); later(5.5, () => buildDone()); }
      else { buildUi(); if (b.id === "store") ui.hint("Food goes in the storehouse now. The next thing is a fishing dock on the river!", 3); }
    });
  }
  function buildDone() {
    player.enabled = false; setAct(null); clearGoal();
    const g = gen, C = W.C, y = gy(C.x, C.z);
    tribe.village.setMood("cheer", 1);
    A("tribeCheer", 1);
    cinema.play([
      { shot: { pos: [C.x + 12, y + 9, C.z - 12], look: [C.x, y + 0.5, C.z - 4], fov: F(48), to: { pos: [C.x + 8, y + 7, C.z - 15] }, dur: 6, ease: "inOut" }, hold: false },
      { caption: "Five new buildings. Twenty platypuses. A real tribe!", dur: 3.4, narr: true },
      { call: () => { friend.emote("curious"); } },
      { caption: "[Psst... come with me. I want to show you something under the big tree.]", dur: 3.4, who: KIRI },
      { fade: "black", dur: 0.9 },
    ], { skippable: seen(), release: null, onDone: () => { if (g === gen) startEggs(); } });
  }

  // =====================================================================================================
  // EGGS - moss for the nest, Kiri lays three eggs, keep them warm through the night, they hatch: three pups
  // =====================================================================================================
  const ALL = BUILDS.map((b) => b.id);
  function startEggs() {
    hardStop();
    step = "eggs"; sub = "moss"; save("eggs");
    campBase("eggs", { built: ALL });
    R.moss[0] = R.moss[1] = R.moss[2] = false; R.lined = false; R.eggs = 0;
    world.setTime("dusk", 0); ctx.setEnv(world.env, 0);
    const N = W.NEST;
    go(N.x - 3.5, N.z + 2, 2.2);
    friend.place(N.x + 0.9, N.z - 0.4, -1.2); friend.do("sit", { at: { x: N.x + 0.9, z: N.z - 0.4 }, lookAt: platypus.group });
    tune("lullaby", 0.3);
    cinema.fade("clear", 1);
    freePlay();
    objective("moss", "Bring soft moss for Kiri's nest 0/3", keyHint("the bright green moss rocks · Pick (E)", "the bright green moss rocks · tap Pick"));
    setHints("Three rocks near the big tree have soft bright-green moss on top. Walk to each one and press E.", "The lights stand on the moss rocks. After three, bring the moss to the nest.");
    later(0.5, () => line("[A nest! Right here, under the big tree. It just needs soft moss...]", 3.2));
  }
  function updateEggs() {
    if (cinema.playing) return;
    if (sub === "moss") {
      const left = [];
      for (let i = 0; i < 3; i++) if (!R.moss[i]) left.push(W.MOSS[i]);
      if (!left.length) {
        sub = "line"; ui.objectiveDone();
        objective("line", "Line the nest with the moss", keyHint("at the nest · E", "at the nest"));
      } else {
        setGoals(left, 0xb8ff8a);
        let near = -1; for (let i = 0; i < 3; i++) if (!R.moss[i] && nearP(W.MOSS[i], 1.9)) near = i;
        setAct(near >= 0 ? "Pick soft moss" : null, () => { R.moss[near] = true; progressed(); player.lock = 0.7; platypus.eat(); A("materialPickup", "leaf"); FX("leaves", W.MOSS[near].x, gy(W.MOSS[near].x, W.MOSS[near].z) + 0.5, W.MOSS[near].z, 10, 0x6abf3a); const n = R.moss.filter(Boolean).length; objective("moss" + n, "Bring soft moss for Kiri's nest " + n + "/3", keyHint("the bright green moss rocks · Pick (E)", "the bright green moss rocks · tap Pick")); });
      }
    }
    if (sub === "line") { setGoal(W.NEST.x, W.NEST.z, 0xb8ff8a); setAct(nearP(W.NEST, 2.0) ? "Line the nest" : null, lineNest); }
    if (sub === "warm") { setGoal(W.NEST.x, W.NEST.z, 0xffd8b0); setAct(nearP(W.NEST, 2.0) ? "Keep the eggs warm" : null, warmEggs); }
  }
  function lineNest() {
    setAct(null); clearGoal(); ui.objectiveDone();
    player.enabled = false;
    R.lined = true;
    const g = gen, N = W.NEST, y = gy(N.x, N.z);
    camp.setLining(true);
    A("thatchRustle");
    friend.do("goto", { x: N.x, z: N.z + 0.05 });
    cinema.play([
      { shot: { pos: [N.x - 2.4, y + 1.5, N.z + 1.6], look: [N.x, y + 0.2, N.z], fov: F(40), to: { pos: [N.x - 1.9, y + 1.2, N.z + 1.3] }, dur: 9, ease: "inOut" }, hold: false },
      { caption: "[Perfect! So soft.]", dur: 2, who: KIRI },
      { call: () => { friend.place(N.x, N.z, 0.4); friend.do("sit", { at: { x: N.x, z: N.z } }); } },
      { caption: "Kiri settles into the nest. She is very quiet for a long time.", dur: 3.4, narr: true },
      { call: () => { cinema.fade("black", 0.5); } },
      { wait: 0.7 },
      { call: () => { friend.place(N.x + 0.9, N.z - 0.4, -1.2); friend.do("sit", { at: { x: N.x + 0.9, z: N.z - 0.4 }, lookAt: camp.nest }); camp.setEggs(1); R.eggs = 3; cinema.fade("clear", 0.6); } },
      { wait: 0.8 },
      { call: () => { friend.emote("happy"); FX("sparkle", v1.set(N.x, y + 0.3, N.z), 0xfff2c8, 16); A("friendChirp", "happy", 0.9, 0); M("motif", "pip", { gain: 0.6 }); } },
      { caption: "THREE EGGS! (Platypuses lay eggs, you know.)", dur: 3.2, narr: true },
      { caption: "[Our babies! We have to keep them warm, all night long.]", dur: 3.2, who: KIRI },
    ], { skippable: seen(), onSkip: () => { camp.setEggs(1); camp.setLining(true, true); R.eggs = 3; friend.place(N.x + 0.9, N.z - 0.4, -1.2); friend.do("sit", { at: { x: N.x + 0.9, z: N.z - 0.4 } }); cinema.fade("clear", 0.01); },
      onDone: () => { if (g !== gen) return; sub = "warm"; freePlay(); objective("warm", "Keep the eggs warm", keyHint("snuggle up by the nest · E", "snuggle up by the nest")); setHints("Walk to the nest and press E to keep the eggs warm.", "The nest is right under the big tree."); } });
  }
  function warmEggs() {
    setAct(null); clearGoal(); ui.objectiveDone();
    player.enabled = false;
    const g = gen, N = W.NEST, y = gy(N.x, N.z);
    // the family portrait: the camera looks at the nest with the big tree behind it; dad on the left, Kiri on the right,
    // the pups climb out to the front and hop for the camera
    const T = W.NEST_TREE, dl = Math.hypot(N.x - T.x, N.z - T.z) || 1, Dx = (N.x - T.x) / dl, Dz = (N.z - T.z) / dl, Lx = Dz, Lz = -Dx;
    const at = (f, l) => [N.x + Dx * f + Lx * l, N.z + Dz * f + Lz * l];
    const dad = at(0.2, -1.05), kiri = at(0.2, 1.05), front = at(1.1, 0), faceCam = Math.atan2(Dx, Dz);
    player.walkTo(dad[0], dad[1], { speed: 0.5, face: Math.atan2(N.x - dad[0], N.z - dad[1]) });
    friend.place(kiri[0], kiri[1], Math.atan2(N.x - kiri[0], N.z - kiri[1]));
    friend.do("sit", { at: { x: kiri[0], z: kiri[1] }, lookAt: camp.nest });
    const cam0 = at(3.4, 0.9), cam1 = at(2.6, 0.5), camH = at(2.5, 0.1), camP = at(3.0, 0), camP1 = at(2.5, 0);
    const hatchOne = (i) => { camp.hatch(i); SN("eggCrack", i); A("babyChirp", i); FX("sparkle", camp.eggPos(i, v1), 0xfff2c8, 12); };
    cinema.play([
      { shot: { pos: [cam0[0], y + 1.5, cam0[1]], look: [N.x, y + 0.2, N.z], fov: F(42), to: { pos: [cam1[0], y + 1.2, cam1[1]] }, dur: 12, ease: "inOut" }, hold: false },
      { until: () => !player.walking, max: 2.5 },
      { call: () => { platypus.sleep(true); A("lullaby", true); world.setTime("night", 3); FX("fireflies", true, N.x, N.z, 10, 30); } },
      { caption: "All night long they keep the eggs warm.", dur: 3.4, narr: true },
      { call: () => { world.setTime("dawn", 4); } },
      { wait: 1.6 },
      { call: () => { platypus.sleep(false); camp.wobble(0); SN("eggCrack", 0); } },
      { caption: "Then, at dawn... wobble. Wobble.", dur: 2.4, narr: true },
      { call: () => { camp.wobble(1); camp.wobble(2); SN("eggCrack", 1); } },
      // close on the eggs for the hatching
      { shot: { pos: [camH[0], y + 1.15, camH[1]], look: [N.x + Dx * 0.2, y + 0.12, N.z + Dz * 0.2], fov: F(46), dur: 6 }, hold: false },
      { wait: 1.2 },
      { call: () => { hatchOne(0); camp.showPups(1, N.x, N.z); camp.pupsAt("nest", N.x, N.z); } },
      { wait: 0.9 },
      { call: () => { hatchOne(1); camp.showPups(2, N.x, N.z); camp.pupsAt("nest", N.x, N.z); } },
      { wait: 0.9 },
      { call: () => { hatchOne(2); camp.showPups(3, N.x, N.z); camp.pupsAt("nest", N.x, N.z); SN("hatch"); R.pups = 3; FX("hearts", v1.set(N.x, y + 0.4, N.z), 8); } },
      { call: () => { ui.banner("THREE PUPS!", "your tribe's first babies", 3.2); friend.emote("happy"); A("tribeCheer", 0.5); } },
      { wait: 1.6 },
      // they tumble out of the nest and line up in front of it: the family portrait
      { call: () => { camp.pupsAt("pose", front[0], front[1], faceCam); } },
      { shot: { pos: [camP[0], y + 1.35, camP[1]], look: [N.x + Dx * 0.75, y + 0.05, N.z + Dz * 0.75], fov: F(46), to: { pos: [camP1[0], y + 1.2, camP1[1]] }, dur: 8, ease: "inOut" }, hold: false },
      { caption: "[That one has your sooty fur! And that one is silver, like me!]", dur: 3.4, who: KIRI },
      { call: () => { A("babyChirp", 0); A("babyChirp", 2); FX("hearts", v1.set(front[0], y + 0.4, front[1]), 5); } },
      { caption: "[Look - they want to follow their dad everywhere.]", dur: 3.2, who: KIRI },
      { fade: "black", dur: 1 },
    ], { skippable: seen(), release: null, onSkip: () => { platypus.sleep(false); camp.setEggs(3); camp.showPups(3, N.x, N.z); R.pups = 3; }, onDone: () => { if (g === gen) startFood(); } });
  }

  // =====================================================================================================
  // KEEP THE TRIBE RUNNING - a few fast days. A tribe meter (food / homes / happy) that is forgiving: nothing is lost.
  // =====================================================================================================
  function daysBase(st, time, meters) {
    campBase(st, { built: ALL, pups: 3, lined: true });
    world.setTime(time, 0); ctx.setEnv(world.env, 0);
    camp.setEggs(3);
    R.meters.food = meters[0]; R.meters.homes = meters[1]; R.meters.happy = meters[2];
    decayOn = true;
    kiriFollow();
  }
  function meterUi() {
    const m = R.meters, avg = (m.food + m.homes + m.happy) / 3;
    ui.setExcitement(avg, "TRIBE");
    if (!ctx.touch) ui.setQuests([
      { id: "food", text: "Food " + Math.round(m.food * 100) + "%" + (m.food < 0.45 ? " - hungry!" : ""), done: m.food >= 0.95 },
      { id: "homes", text: "Homes " + Math.round(m.homes * 100) + "%" + (m.homes < 0.45 ? " - a roof is broken!" : ""), done: m.homes >= 0.95 },
      { id: "happy", text: "Happy " + Math.round(m.happy * 100) + "%", done: m.happy >= 0.95 },
    ], "Tribe meter");
  }
  let meterT = 0;
  function tickMeters(dt) {
    if (!decayOn) return;
    const m = R.meters, k = dt * 0.0035;
    m.food = Math.max(0.25, m.food - k); m.happy = Math.max(0.25, m.happy - k * 0.5);
    meterT -= dt;
    if (meterT <= 0) { meterT = 0.5; meterUi(); }
  }
  function bump(key, d) { R.meters[key] = Math.min(1, R.meters[key] + d); meterUi(); }
  function dayBanner(t, s) { ui.banner(t, s, 3.2); }
  function startFood() {
    hardStop();
    step = "food"; sub = "gather"; save("food");
    daysBase("food", "day", [0.3, 0.8, 0.65]);
    R.stored = 0;
    const S = camp.buildings.store;
    go(S.x + 2.5, S.z + 3, PI + 0.6);
    camp.showPups(3, player.x, player.z);
    friend.place(S.x + 3.6, S.z + 3.6, PI);
    tune("tribe", 0.4);
    cinema.fade("clear", 0.9);
    freePlay();
    meterUi();
    dayBanner("DAY 1", "the tribe is hungry");
    tribe.village.lookAt(null);
    setHints(keyHint("Pick berries at the bushes (E) or catch fish at the end of the dock (E), then press E at the storehouse.", "Pick berries at the bushes or catch fish at the end of the dock, then tap at the storehouse."),
      "Six food in the storehouse fills the Food meter.");
    later(0.8, () => line("[Everyone's hungry! Let's fill up the storehouse!]", 2.8));
  }
  const dockEnd = () => ({ x: W.DOCK.x, z: W.DOCK.z1 - 0.4 });
  function updateFood() {
    if (cinema.playing) return;
    const S = camp.buildings.store, de = dockEnd();
    if (R.inv.food > 0) {
      setGoal(S.x, S.z, 0xffd28a);
      objective("f-store" + R.inv.food, "Put the food in the storehouse (" + R.stored + "/6)", keyHint("Store (E)", "tap Store"));
    } else {
      ONE[0].x = de.x; ONE[0].z = de.z; TWO[0].x = de.x; TWO[0].z = de.z; const b = nearestOf(W.BERRIES); TWO[1].x = b.x; TWO[1].z = b.z;
      setGoals(TWO, 0xffd28a);
      objective("f-get" + R.stored, "Feed the tribe: get food (" + R.stored + "/6 stored)", keyHint("berry bushes · fish at the dock · E", "berry bushes · fish at the dock"));
    }
    if (nearP(S, 2.6) && R.inv.food > 0) { setAct("Store the food", storeFood); return; }
    if (nearP(de, 1.6)) { setAct("Catch a fish", fish); return; }
    const b = nearestOf(W.BERRIES);
    setAct(dist(b) < 2.4 ? "Pick berries" : null, () => gather("food"));
  }
  function fish() {
    progressed();
    player.lock = 1.2; player.face = 0;
    platypus.eat();
    const de = dockEnd();
    A("splash", 0.4); FX("splash", de.x, W.WY, de.z + 0.9, 0.4);
    later(0.6, () => { camp.fishSet(3, player.x, player.y + 0.45, player.z + 0.3, 0, 1, 0.5); A("splashSmall"); });
    later(1.2, () => { camp.fishSet(3, null); R.inv.food += 2; float("+2 food"); });
  }
  function storeFood() {
    progressed();
    const n = R.inv.food; R.inv.food = 0;
    R.stored += n;
    A("craft", "weave"); A("eatCrunch");
    bump("food", n * 0.12);
    float("+" + n + " stored");
    if (R.stored >= 6) {
      R.meters.food = 1; meterUi();
      setAct(null); clearGoal(); ui.objectiveDone();
      ui.call("FOOD FULL!", "the tribe eats", "perfect");
      tribe.village.setMood("feast", 1); A("tribeCheer", 0.6);
      arrivals(2);
      later(3.5, () => tribe.village.setMood("calm", 2));
      player.enabled = false;
      const g = gen;
      later(1.2, () => {
        cinema.play([
          { caption: "Full tummies. Two more platypuses smell the food and come to stay.", dur: 3.4, narr: true },
          { call: () => { world.setTime("storm", 3); A("wind", 0.5); } },
          { caption: "But that evening, dark clouds roll in...", dur: 3, narr: true },
          { fade: "black", dur: 0.8 },
        ], { skippable: seen(), release: null, onDone: () => { if (g === gen) startStorm(); } });
      });
    }
  }

  function startStorm() {
    hardStop();
    step = "storm"; sub = "blow"; save("storm");
    daysBase("storm", "storm", [0.85, 0.75, 0.6]);
    world.setRain(1); world.setWind(2.6);
    beds({ rain: 0.8, wind: 0.6, river: 0.4 });
    tribe.village.setMood("sleep", 0);
    const H = camp.buildings.hut1;
    go(H.x - 4, H.z - 5, 0.7);
    camp.showPups(3, player.x, player.z);
    friend.place(player.x - 1, player.z - 1, 0.7);
    tune("woods", 0.5);
    const g = gen, y = gy(H.x, H.z);
    cinema.play([
      { shot: { pos: [H.x - 5, y + 3, H.z - 5], look: [H.x, y + 1.6, H.z], fov: F(44), to: { pos: [H.x - 4, y + 2.2, H.z - 4] }, dur: 5, ease: "inOut" }, hold: false },
      { fade: "clear", dur: 0.8 },
      { call: () => { A("thunder", 0.2); world.flash(); } },
      { caption: "A storm! The wind howls through the camp...", dur: 2.6, narr: true },
      { call: () => { camp.damage("hut1"); A("windGust", 1); A("thatchRustle"); FX("leaves", H.x, y + 2.5, H.z, 24, 0xc8a860); cinema.shake(0.02, 0.5); R.meters.homes = 0.35; } },
      { caption: "...and blows the roof right off the first hut!", dur: 2.8, narr: true },
      { caption: "[Oh no! The family in there is getting soaked!]", dur: 2.6, who: KIRI },
    ], { skippable: seen(), onSkip: () => { camp.damage("hut1"); R.meters.homes = 0.35; }, onDone: () => {
      if (g !== gen) return;
      sub = "fix"; R.fixed = false;
      freePlay(); meterUi();
      setHints("Get 3 sticks from a stick pile in the woods, then press E at the hut with no roof.", "The light shows the stick pile. Then go back to the broken hut.");
    } });
  }
  function updateStorm(dt) {
    flashT -= dt;
    if (flashT <= 0) { flashT = 5 + Math.random() * 5; world.flash(); later(0.3 + Math.random() * 0.8, () => A("thunder", 0.3 + Math.random() * 0.5)); }
    if (cinema.playing || sub !== "fix") return;
    const H = camp.buildings.hut1;
    if (R.inv.sticks < 3) {
      const s = nearestOf(W.STICKS); setGoal(s.x, s.z);
      objective("st-get" + R.inv.sticks, "Fix the broken hut: get 3 sticks (" + R.inv.sticks + "/3)", keyHint("stick pile · Gather (E)", "stick pile · tap Gather"));
      const ra = resourceAct(); setAct(ra && ra[0] === "Gather sticks" ? ra[0] : null, ra ? ra[1] : null);
    } else {
      setGoal(H.x, H.z, 0x9fe8ff);
      objective("st-fix", "Fix the roof of the broken hut", keyHint("at the hut · Fix (E)", "at the hut · tap Fix"));
      setAct(nearP(H, 3.0) ? "Fix the roof" : null, fixRoof);
    }
  }
  function fixRoof() {
    setAct(null); clearGoal(); ui.objectiveDone(); progressed();
    R.inv.sticks -= 3; R.fixed = true;
    const H = camp.buildings.hut1;
    player.lock = 2.2; player.face = Math.atan2(H.x - player.x, H.z - player.z);
    camp.raise("hut1", 2.0);
    for (let i = 0; i < 4; i++) later(0.2 + i * 0.45, () => A("hammer", "wood"));
    later(2.2, () => {
      bump("homes", 1); SN("built");
      ui.call("ROOF FIXED!", "everyone is dry again", "perfect");
      player.enabled = false;
      const g = gen;
      cinema.play([
        { call: () => { world.setRain(0); world.setWind(1); beds({ river: 0.4, morningBirds: 0.4 }); world.setTime("dawn", 4); } },
        { caption: "The storm blows over. A family whose den was flooded comes to live with you.", dur: 3.6, narr: true },
        { call: () => { arrivals(2); tribe.village.setMood("calm", 2); } },
        { wait: 1.2 },
        { fade: "black", dur: 0.8 },
      ], { skippable: seen(), release: null, onDone: () => { if (g === gen) startRaid(); } });
    });
  }

  function startRaid() {
    hardStop();
    step = "raid"; sub = "raid"; save("raid");
    daysBase("raid", "day", [0.8, 1, 0.7]);
    R.shooed = 0; wave2 = false; waveT = 0; raidT = 0;
    const S = camp.buildings.store;
    go(S.x + 3, S.z + 2.5, -1.6);
    camp.showPups(3, player.x, player.z);
    friend.place(S.x + 3.5, S.z + 3.5, -1.6);
    tune("chase", 0.5);
    dayBanner("DAY 2", "critters!");
    camp.critters.onEvent = (type, i, c) => {
      if (type === "shoo") { R.shooed++; SN("squeak", 0); FX("dust", c.x, c.y + 0.1, c.z, 0.5); progressed(); ui.call("SHOO!", R.shooed + "/6", "good"); }
      if (type === "eat") { SN("squeak", 0); SN("attention"); }
    };
    for (let i = 0; i < 3; i++) camp.critters.send(i, -27 + i * 1.2, -24 - i * 2, S.x - 0.6, S.z + (i - 1) * 0.7, 1.5 + i * 0.9);
    ab.scream.enable({ chargeTime: 0.5, minCharge: 0.05, cooldown: 1.5, tap: true });
    ab.scream.onRelease = (p) => {
      const dur = (platypus.scream ? platypus.scream(1, true) : 0) || 1.0;
      player.lock = Math.max(player.lock, Math.min(dur, 1.0));
      A("scream", 0.6, true); FX("screamWave", player.x, player.y + 0.3, player.z, 0.6);
      for (const c of camp.critters.list) if (Math.hypot(c.x - player.x, c.z - player.z) < 8) camp.critters.shoo(c.i, player.x, player.z);
    };
    cinema.fade("clear", 0.9);
    freePlay();
    meterUi();
    objective("raid", "Shoo the critters away from the storehouse!", keyHint("run into them · J or click · Scream (R)", "run into them · Scream"));
    setHints(keyHint("Little masked critters are sneaking into the storehouse. Run into them, press J, or Scream (R) to scare them all off at once!", "Run into the critters or press Scream to scare them off!"),
      "They're harmless - just cheeky. Chase every one of them away.");
    later(1.0, () => line("[Critters! They're after our berries! Chase them off!]", 2.8));
  }
  function updateRaid(dt) {
    if (cinema.playing) return;
    raidT += dt;
    const S = camp.buildings.store, list = camp.critters.list;
    // food goes down while they nibble (never below a quarter)
    const eating = camp.critters.eating;
    if (eating) R.meters.food = Math.max(0.3, R.meters.food - dt * 0.012 * eating);
    // walking into one shoos it
    for (const c of list) if ((c.st === "run" || c.st === "eat") && Math.hypot(c.x - player.x, c.z - player.z) < 0.95) camp.critters.shoo(c.i, player.x, player.z);
    if (!wave2 && camp.critters.left === 0 && R.shooed >= 3) {
      wave2 = true; waveT = 2.5;
      later(1.2, () => ui.hint("More are coming from the south woods!", 2.4));
      for (let i = 3; i < 6; i++) camp.critters.send(i, -18 + (i - 3) * 2.5, -44, S.x + (i - 4) * 0.7, S.z - 0.6, 2.5 + (i - 3) * 0.8);
    }
    // markers on the critters (or the store when none is out yet)
    let n = 0; const L = goals.length;
    const tg = [];
    for (const c of list) if (c.st === "run" || c.st === "eat") { tg.push(c); n++; if (n >= 3) break; }
    if (tg.length) setGoals(tg, 0xffa060); else setGoal(S.x, S.z, 0xffa060);
    void L;
    objective("raid" + R.shooed, "Shoo the critters away! (" + R.shooed + "/6)", keyHint("run into them · J or click · Scream (R)", "run into them · Scream"));
    setAct(null);
    if (R.shooed >= 6 && camp.critters.left === 0) raidDone();
  }
  function raidDone() {
    clearGoal(); ui.objectiveDone();
    sub = "done";
    ab.scream.disable();
    bump("happy", 0.15); bump("food", 0.2);
    A("tribeCheer", 0.8); tribe.village.setMood("cheer", 0.5);
    ui.call("ALL GONE!", "the berries are safe", "perfect");
    arrivals(3);
    player.enabled = false;
    const g = gen;
    later(1.5, () => cinema.play([
      { caption: "Three young platypuses saw the brave chase, and ask to join the tribe.", dur: 3.4, narr: true },
      { fade: "black", dur: 0.8 },
    ], { skippable: seen(), release: null, onDone: () => { if (g === gen) startSquabble(); } }));
  }

  const SQ = () => ({ x: -4.5, z: W.riverZ(-4.5) - W.RW - 3.2 });
  function startSquabble() {
    hardStop();
    step = "squabble"; sub = "squabble"; save("squabble");
    daysBase("squabble", "day", [0.85, 1, 0.45]);
    R.settled = false;
    const q = SQ();
    camp.squabble(true, q.x, q.z, 0.3);
    go(W.C.x - 2, W.C.z + 7, -0.4);
    camp.showPups(3, player.x, player.z);
    friend.place(player.x + 1, player.z - 1, -0.4);
    tune("tribe", 0.5);
    dayBanner("DAY 3", "a squabble");
    cinema.fade("clear", 0.9);
    freePlay();
    meterUi();
    objective("sq", "Settle the squabble by the river", keyHint("Share the fish (E)", "tap Share the fish"));
    setHints("Two tribe members are pulling on the same fish by the river. Walk over and press E to share it.", "Follow the light toward the river.");
    later(0.8, () => { A("tribeChirp", "war", 0.7, 0); line("[Uh-oh. Bo and Pim are fighting over a fish again...]", 3); });
  }
  function updateSquabble() {
    if (cinema.playing) return;
    const q = SQ();
    if (!R.settled) {
      setGoal(q.x, q.z, 0xffd28a);
      setAct(nearP(q, 2.4) ? "Share the fish" : null, settle);
      if (Math.random() < 0.02) A("tribeChirp", "war", 0.4, 0);
    }
  }
  function settle() {
    setAct(null); clearGoal(); ui.objectiveDone(); progressed();
    R.settled = true;
    player.enabled = false;
    const q = SQ(), g = gen, y = gy(q.x, q.z);
    player.face = Math.atan2(q.x - player.x, q.z - player.z);
    camp.settle();
    A("tailSlap"); FX("sparkle", v1.set(q.x, y + 0.3, q.z), 0xfff2a8, 12);
    later(0.4, () => { FX("hearts", v1.set(q.x, y + 0.4, q.z), 6); A("tribeChirp", "greet", 0.8, 0); });
    bump("happy", 1);
    ui.call("SHARED!", "half each - everyone's happy", "perfect");
    cinema.play([
      { shot: { pos: [q.x + 2.4, y + 1.3, q.z - 2], look: [q.x, y + 0.25, q.z], fov: F(40), dur: 5 }, hold: false },
      { wait: 1 },
      { caption: "Half a fish each. Bo and Pim share... and hug.", dur: 3, narr: true },
      { caption: "[Everybody's fed, dry and happy. You know what that means?]", dur: 3.2, who: KIRI },
      { caption: "[A FEAST!]", dur: 2, who: KIRI },
      { fade: "black", dur: 0.9 },
    ], { skippable: seen(), release: null, onDone: () => { if (g === gen) startFeast(); } });
  }

  // =====================================================================================================
  // FEAST - dusk, the whole tribe round the fire; light the feast; the finale (two sequences -> one win())
  // =====================================================================================================
  const FEAST_FOOD = ["berries", "crayfish", "grub", "berries", "crayfish", "grub", "berries", "crayfish"];
  function startFeast() {
    hardStop();
    step = "feast"; sub = "light"; save("feast");
    campBase("feast", { built: ALL, pups: 3, lined: true, mood: "feast" });
    camp.setEggs(3);
    world.setTime("dusk", 0); ctx.setEnv(world.env, 0);
    const C = W.C, y = gy(C.x, C.z);
    tribe.village.gather(C.x, C.z, 6.5);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + 0.2, x = C.x + Math.sin(a) * 2.2, z = C.z + Math.cos(a) * 2.2; tribe.food.place(i, x, z, FEAST_FOOD[i]); }
    for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + 0.8, h = FX("torch", C.x + Math.sin(a) * 9, y + 1.5, C.z + Math.cos(a) * 9); if (h) fires.push(h); }
    go(C.x + 0.5, C.z + 4.6, PI);
    camp.showPups(3, player.x, player.z);
    friend.place(C.x + 1.5, C.z + 4.4, PI); kiriFollow();
    beds({ campFire: 0.6, tribeChatter: 0.5, cricketNight: 0.2 });
    tune("tribe", 0.5);
    cinema.fade("clear", 1);
    freePlay();
    ui.setArmy(R.members, "Tribe");
    objective("feast", "Start the feast!", keyHint("at the big fire · E", "at the big fire"));
    setHints("Walk up to the big fire in the middle of the camp and press E.", "Everyone is waiting round the fire for you!");
    later(0.6, () => line("[Everyone's here! Go on - you start the feast!]", 2.8));
  }
  function updateFeast() {
    if (cinema.playing || sub !== "light") return;
    const C = W.C;
    setGoal(C.x, C.z, 0xffc070);
    setAct(nearP(C, 3.2) ? "Start the feast!" : null, finale);
  }
  let finishing = false;
  function finale() {
    if (sub !== "light") return;
    sub = "finale"; finishing = false;
    setAct(null); clearGoal(); ui.objectiveDone();
    player.enabled = false;
    R.feast = true; R.parts.length = 0; R.parts.push("cheer");
    const g = gen, C = W.C, y = gy(C.x, C.z);
    player.walkTo(C.x + 0.3, C.z + 2.9, { speed: 0.6, face: PI });
    friend.do("goto", { x: C.x + 1.3, z: C.z + 2.8 });
    if (fires[0] && fires[0].level) fires[0].level(1);
    cinema.play([
      { shot: { pos: [C.x + 4.5, y + 2.2, C.z + 5.5], look: [C.x, y + 0.7, C.z], fov: F(46), to: { pos: [C.x + 3.4, y + 1.6, C.z + 4.4] }, dur: 8, ease: "inOut" }, hold: false },
      { call: () => { SN("horn"); } },
      { wait: 1.4 },
      { call: () => { M("play", "tribe", { at: "now", intensity: 1 }); A("tribeDrums", true, 0.8); A("tribeCheer", 1); tribe.village.setMood("cheer", 0.3); tribe.village.wave(C.x, C.z); platypus.celebrate(); camp.pupsAt("feast", C.x + 0.3, C.z + 2.2); } },
      { caption: "THE FEAST!", dur: 2, narr: true },
      { call: () => { friend.trick("spin"); FX("confetti", v1.set(C.x, y + 1.2, C.z), null, 80, y); for (let i = 0; i < 8; i += 2) if (tribe.food.active(i)) tribe.food.eat(i); A("eatCrunch"); } },
      { wait: 1.4 },
      { call: () => { tribe.village.setMood("feast", 0.5); arrivals(3, 0x86888e); } },
      { caption: "Even three of the Stone tribe come over the river - to join the fun.", dur: 3.6, narr: true },
      { call: () => { platypus.eat(); friend.eat(); A("eatCrunch"); for (let i = 1; i < 8; i += 2) if (tribe.food.active(i)) tribe.food.eat(i); } },
      { caption: "[Look at it. A REAL tribe. And it's ours.]", dur: 3.2, who: KIRI },
    ], { skippable: seen(), release: null, onDone: () => { if (g === gen && step === "feast") finale2(); } });
  }
  function finale2() {
    const g = gen, C = W.C, y = gy(C.x, C.z), PK = W.PEAK;
    R.parts.push("crane");
    tribe.village.setMood("cheer", 0.5);
    cinema.play([
      { shot: { pos: [C.x + 3, y + 2, C.z + 4], look: [C.x, y + 0.6, C.z], fov: F(48), to: { pos: [C.x - 10, y + 16, C.z + 18] }, dur: 9, ease: "inOut" }, hold: false },
      { call: () => { platypus.nuzzle(); A("nuzzle"); FX("hearts", v1.set(player.x, player.y + 0.6, player.z), 6); } },
      { caption: "Huts, a storehouse, a dock, three pups... and new friends every day.", dur: 3.6, narr: true },
      { wait: 1.2 },
      { shot: { pos: [C.x - 10, y + 16, C.z + 18], look: [PK.x, PK.y * 0.7, PK.z], fov: F(40), dur: 5.5 }, hold: false },
      { caption: "Far away, the highest mountain watches over the forest.", dur: 3.6, narr: true },
      { wait: 1.6 },
      { fade: "black", dur: 1.0 },
    ], { skippable: seen(), release: null, onSkip: finishFeast, onDone: () => { if (g === gen) finishFeast(); } });
  }
  function finishFeast() {
    if (finishing || step !== "feast") return;
    finishing = true;
    win();
  }

  // =====================================================================================================
  // level interface
  // =====================================================================================================
  function enter() {
    hardStop();
    if (undoHero) { undoHero(); undoHero = null; }
    undoHero = wearHero(ctx);
    oldFriendName = friend.name || "";
    R.caught = 0; R.met = R.kiriOut = R.escaped = R.fixed = R.settled = R.feast = false; R.parts.length = 0;
    step = "intro";
    // the opening camp behind the title card
    setupMeet();
    step = "intro";
  }
  function update(dt, time) {
    if (step === "boot" || step === "done") return;
    tickHints(dt);
    if (ctx.world === world) {
      sneak.update(dt);
      camp.update(dt);
      tribe.update(dt, time);
      friend.update(dt, time);
      tickMeters(dt);
      audio.setEar && audio.setEar(player.x, player.z, cam.yaw);
    }
    switch (step) {
      case "meet": updateMeet(); break;
      case "sneak": updateSneak(); break;
      case "escape": updateEscape(); break;
      case "build": updateBuild(); break;
      case "eggs": updateEggs(); break;
      case "food": updateFood(); break;
      case "storm": updateStorm(dt); break;
      case "raid": updateRaid(dt); break;
      case "squabble": updateSquabble(); break;
      case "feast": updateFeast(); break;
    }
  }
  function onAction(name) {
    if (cinema.playing || !player.enabled || checkpoint.respawning) return false;
    if (name === "interact" && actFn) { const f = actFn; f(); return true; }
    if (step === "raid" && (name === "primary" || name === "interact")) {
      // J / click: shoo the nearest critter within reach
      let best = null, bd = 2.6;
      for (const c of camp.critters.list) { if (c.st !== "run" && c.st !== "eat") continue; const d = Math.hypot(c.x - player.x, c.z - player.z); if (d < bd) { bd = d; best = c; } }
      if (best) { platypus.tailSlap ? platypus.tailSlap() : platypus.eat(); player.lock = 0.4; camp.critters.shoo(best.i, player.x, player.z); A("tailSlap"); }
      else ui.hint("Get closer to a critter!", 1.2);
      return true;
    }
    return false;
  }
  function exit() {
    hardStop();
    cinema.tint(null);
    A("stopAll");
    if (camp) camp.reset();
    if (sneak) sneak.show(false);
    if (tribe) tribe.reset();
    if (friend) { friend.reset(); friend.visible = true; friend.body.setLook(null); friend.setName(oldFriendName || "Pip"); }
    for (const o of [tribe && tribe.group, friend && friend.group]) if (o && o.parent === world.group) world.group.remove(o);
    if (world) { world.reset(); world.setDock(false); }
    if (ctx.world === world) ctx.setWorld(null);
    FX("setGround", null, null);
    if (undoHero) { undoHero(); undoHero = null; }
    step = "boot";
  }
  function win() {
    if (step === "done" || step === "boot") return;
    hardStop();
    step = "done";
    M("stop", 2);
    cinema.endCard(END_TEXT, { hold: 3.5, sub: END_SUB }, () => ctx.complete());
  }
  function skipTo(name) {
    if (step === "boot" || STEPS.indexOf(name) < 0) return false;
    switch (name) {
      case "intro": case "meet": setupMeet(); beginMeet(); break;
      case "sneak": startSneak(); break;
      case "escape": beginEscape(true); break;
      case "build": startBuild(); break;
      case "eggs": startEggs(); break;
      case "food": startFood(); break;
      case "storm": startStorm(); break;
      case "raid": startRaid(); break;
      case "squabble": startSquabble(); break;
      case "feast": startFeast(); break;
      default: win();
    }
    return true;
  }
  return {
    build, enter, start, update, exit, onAction, skipTo, win, STEPS,
    state() {
      return {
        step, sub, action: actName || "", markers: goals.length,
        members: R.members, arriving: camp ? camp.arriving : 0, carry: { sticks: R.inv.sticks, stones: R.inv.stones, food: R.inv.food }, built: R.built.slice(),
        stored: R.stored, moss: R.moss.filter(Boolean).length, lined: R.lined, eggs: R.eggs, pups: R.pups,
        met: R.met, kiriOut: R.kiriOut, escaped: R.escaped, caught: R.caught, sus: sneak ? Math.round(sneak.sus * 100) / 100 : 0, hidden: sneak ? sneak.hidden : false,
        meters: { food: Math.round(R.meters.food * 100) / 100, homes: Math.round(R.meters.homes * 100) / 100, happy: Math.round(R.meters.happy * 100) / 100 },
        fixed: R.fixed, shooed: R.shooed, critters: camp ? camp.critters.left : 0, settled: R.settled, feast: R.feast, parts: R.parts.slice(),
        kiri: friend ? { x: friend.x, z: friend.z, b: friend.behaviour, visible: friend.visible } : null, time: world ? world.time : "",
      };
    },
  };
}
