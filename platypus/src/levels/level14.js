// level14.js - LEVEL 14 "ANOTHER DAY" (LEVELS4.md Part C, STORY4.md). A normal day with Pip, start to finish:
// wake up in the house, breakfast, leaf-boat races down the creek, tribe ball, a shell hunt, the fire dance, the sunset,
// bed... and then, while everyone sleeps, the Far Lands portal opens by itself.
// Nothing here can be lost: no health, no checkpoints; ctx.saveSpot() at each beat.
// The games themselves live in ../day14.js (shared key "day14"), the new sounds + the "sunday" music in ../sound14.js.
// Every cutscene is skippable once the level has been beaten (Part C); the final one is three chained sequences, and
// skipping one of them goes on to the next, the last one to the single win() (A10).
import { createJungle } from "../jungle.js";
import { createTribe } from "../tribe.js";
import { createFriend } from "../friend.js";
import { createGrove, createHouse } from "./level13.js";
import { createDay14 } from "../day14.js";
import { createSound14 } from "../sound14.js";

export const meta = { n: 14, title: "ANOTHER DAY" };

const PI = Math.PI, TAU = PI * 2;
const STEPS = ["wake", "breakfast", "boats", "ball", "hunt", "feast", "sunset", "bed", "portal", "done"];
const END_TEXT = "THE FAR LANDS PORTAL OPENED… BY ITSELF.";
const END_SUB = "LEVEL 14 COMPLETE";
// the grove at night (grove.setLight has only dusk / afternoon): a dark, violet-blue env on top of it
const GROVE_NIGHT = { background: 0x0b1226, fog: [0x0b1226, 8, 44], hemi: [0x4a5a98, 0x0c1010, 0.7], sun: [0x9ab0ff, 0.7], sunDir: [0.3, 0.8, 0.4], far: 150, dark: true };
// the named tribe round the fire at the feast: the far side of the fire from the player and the camera
const FEAST_RING = [["burra", 5.3], ["moss", 4.75], ["tika", 5.85], ["rok", 0.1], ["nib", 0.75]];
// the jungle's 8 vegetation zones (understorey + mid-storey, shown within 48 m): index (x < 0 ? 0 : 4) + row, rows
// z < -18 / < 18 / < 54 / beyond. A beat switches off the ones its views never face (D1 budget); hardStop restores all.
const ZONES_CAMP = [2];          // camp beats: the far south-west (18+ m away, behind the trees)
const ZONES_FEAST = [2, 3, 6];   // the feast / dance looks north-east over the fire
const ZONES_FIELD = [2, 6];      // the ball field: everything north of z 18 is 40+ m behind the goals

export function createLevel(ctx) {
  const { THREE, player, platypus, cam, ui, cinema, fx } = ctx;
  const audio = ctx.audio, music = ctx.music, ab = ctx.abilities;
  // every function named here exists (LEVELS4: levels feature-detect nothing)
  const A = (name, a, b, c, d) => audio[name](a, b, c, d);
  const FX = (name, a, b, c, d, e, g) => fx[name](a, b, c, d, e, g);
  const M = (name, a, b) => music[name](a, b);
  const SN = (name, a, b) => snd[name](a, b);
  function F(v) { const a = ctx.camera.aspect || 1.78; if (a >= 1.3) return v; return Math.min(80, (2 * Math.atan((Math.tan((v * PI) / 360) * 1.3) / a) * 180) / PI); }
  // cutscenes: skippable once the level has been beaten (Part C); the first time through they are watched
  const seen = () => ctx.progress.isBeaten(meta.n);

  let jungle = null, tribe = null, friend = null, grove = null, house = null, day = null, snd = null;
  let J = null, G = null, mem = null, D = null, lanternGlow = null;
  let step = "boot", gen = 0, place = "";
  const v1 = new THREE.Vector3();
  const beds = [];
  const myCols = [];
  const goals = [];
  let actName = null, actKind = "", objKey = "";
  let hints = null, hintT = 0, hintLv = 0;
  let wind = null;
  let lanternDim = 0, lanternTo = 0, pipLean = 0, pipLeanTo = 0;
  // what happened (for state() / the test)
  const R = { pipAwake: false, breakfast: 0, races: [], pushes: 0, goals: 0, them: 0, shells: 0, dance: null, sat: false, slept: false, portalSeen: false, parts: [] };

  const nearP = (p, r) => Math.hypot(player.x - p.x, player.z - p.z) <= r;
  const later = (s, fn) => { const g = gen; ctx.after(s, () => { if (g === gen) fn(); }); };
  const keyHint = (keys, touch) => (ctx.touch ? touch : keys);
  // world markers: one beacon per target (breakfast marks all three sources at once)
  function setGoals(list, hex) {
    const col = hex === undefined ? 0xffe08a : hex;
    while (goals.length > list.length) goals.pop().remove();
    for (let i = 0; i < list.length; i++) {
      const t = list[i], y = t.y !== undefined ? t.y : gy(t.x, t.z);
      if (goals[i]) goals[i].set(t.x, y, t.z); else goals.push(FX("beacon", t.x, y, t.z, col));
    }
  }
  const ONE = [{ x: 0, y: 0, z: 0 }];
  function setGoal(x, y, z, hex) { ONE[0].x = x; ONE[0].y = y; ONE[0].z = z; setGoals(ONE, hex); }
  function clearGoal() { while (goals.length) goals.pop().remove(); }
  function setAct(label, key) { if (label !== actName) { actName = label; ui.setAction(label, key); } }
  const KEYS_RE = / ?\((?:E|Space|R|Q|J|L|H|1-4|hold Space)\)/g;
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
  // a looping bed sound; its handle is undefined while the audio is not running yet (no user gesture)
  function bed(name, a, b) { const h = A(name, a, b); if (h) beds.push(h); return h; }
  function stopBeds() { for (let i = 0; i < beds.length; i++) beds[i].stop(); beds.length = 0; if (wind) { wind.stop(0.5); wind = null; } }
  function walkSpeed(k) { player.maxSpeed = 3 * (ctx.gear.speed || 1) * (k || 1); }
  function gy(x, z) { const w = ctx.world; if (!w) return 0; const h = w.heightAt(x, z), wa = w.waterAt ? w.waterAt(x, z) - 0.1 : -1e9; return h > wa ? h : wa; }
  function clearCols() { for (const c of myCols) { const i = ctx.colliders.indexOf(c); if (i >= 0) ctx.colliders.splice(i, 1); } myCols.length = 0; }
  function addCol(x, z, r) { const c = { x, z, r, on: true }; myCols.push(c); ctx.colliders.push(c); return c; }
  function save(name) { ctx.saveSpot(name); }
  // teleport, and put the render camera near you at once: the jungle's zone culling and the tribe's full-model choice
  // read the camera position, which would otherwise stand at the old place for the first frame after a jump.
  // The engine's follow camera (or the cutscene) takes over from here on the next frame.
  function go(x, z, yaw) {
    player.teleport(x, z, yaw);
    const a = yaw || 0;
    ctx.camera.position.set(x - Math.sin(a) * 3.2, player.y + 1.6, z - Math.cos(a) * 3.2);
    ctx.camera.lookAt(x, player.y + 0.4, z);
    ctx.camera.updateMatrixWorld();
  }
  // Pip's model inside her outer group: lifted onto a moss bed, leaning on you at the sunset
  const pipModel = () => friend.group.children[0];

  function build() {
    jungle = ctx.shared("jungle", () => createJungle(ctx));
    tribe = ctx.shared("tribe", () => createTribe(ctx));
    friend = ctx.shared("friend", () => createFriend(ctx));
    grove = ctx.shared("farlands", () => createGrove(ctx));
    house = ctx.shared("house", () => createHouse(ctx, jungle));
    snd = ctx.shared("sound14", () => createSound14(ctx));
    day = ctx.shared("day14", () => createDay14(ctx, jungle, tribe, friend));
    J = jungle.P; G = grove.P; mem = tribe.members; D = day.P;
    lanternGlow = house.group.getObjectByName("lanternGlow");
    tribe.warm();
    if (ctx.debug) ctx.debug.level14 = { jungle, tribe, friend, grove, house, day, snd, R, get step() { return step; } };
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
    ui.setAction(null); actName = null; actKind = "";
    ui.boss.hide();
    ui.setQuests(null);
    ui.setPing(null);
    ui.setTricks(null);
    ui.beat.clear(); ui.beat.show(false);
    ctx.setSpeaker(null);
    clearGoal(); setHints(null); stopBeds(); clearCols();
    A("jungleAmbience", false);
    FX("fireflies", false);
    if (ctx.vehicle.active) ctx.vehicle.exit();
    ab.cancel();
    ab.potion.disable(); ab.scream.disable(); ab.shoot.disable();
    ab.targets = null;
    ab.buttons({});
    ctx.health.disable();
    ctx.checkpoint.clear();
    if (day) { day.reset(); day.onEvent = null; }
    if (tribe) { tribe.reset(); tribe.food.clear(); }
    if (friend) { friend.attachTo(null); friend.reset(); friend.onEvent = null; }
    platypus.reset();
    platypus.setCarry(false);
    platypus.setEyes(null);
    platypus.pose(null);
    player.scripted = false; player.hidden = false; player.enabled = false; player.carrying = false;
    player.maxSpeed = 3; player.lock = 0; player.face = null; player.canJump = player.canDive = true;
    player.kx = player.kz = 0; player.invuln = 0;
    player.stop();
    cam.wantDist = 3.7; cam.pitch = 0.42;
    lanternDim = lanternTo = 0; pipLean = pipLeanTo = 0;
    if (house) house.interior(false);
    if (grove) groveNight(false);
    if (friend) { bedLift(false, false); pipModel().rotation.z = 0; }
    if (jungle) for (let z = 0; z < 8; z++) jungle.setZone(z, null);
  }

  // ---- worlds
  function leaveWorld(w) { if (ctx.world === w) ctx.setWorld(null); }
  function groundWater(x, z) { const w = jungle.waterAt(x, z); return w > -1e6 ? w : null; }
  function toJungle(time) {
    leaveWorld(jungle);
    clearCols();
    jungle.reset();
    jungle.group.add(tribe.group, friend.group, house.group, house.piles, day.group);
    house.skipToStage(6); house.interior(false);
    house.group.visible = true; house.piles.visible = false;
    tribe.setWorld(jungle); friend.setWorld(jungle);
    jungle.setTime(time, 0);
    ctx.setWorld(jungle);
    FX("setGround", jungle.heightAt, groundWater);
    jungle.setZone("camp", true);
    place = "jungle";
    // the house walls (the door side open) and the day's props
    const S = house.SITE;
    for (let k = 1; k < 7; k++) { const a = (k / 7) * TAU; addCol(S.x + Math.sin(a) * house.WALL_R, S.z + Math.cos(a) * house.WALL_R, 0.85); }
    for (const c of day.colliders) addCol(c.x, c.z, c.r);
  }
  function toGrove(light) {
    leaveWorld(grove);
    grove.reset();
    grove.group.add(friend.group);
    friend.setWorld(grove);
    grove.setLight(light || "dusk", 0);
    ctx.setWorld(grove);
    grove.setLight(light || "dusk", 0);
    FX("setGround", grove.heightAt, null);
    place = "grove";
  }
  // level 13's tribeLite (D1): at most three full tribe models, no tribe shadows; the rest are crowd stand-ins
  function tribeLite(on) {
    tribe.maxFull = on ? 3 : 4;
    for (const k in mem) {
      const g = mem[k].body.group;
      g.traverse((o) => { if (o.isMesh) { if (o.userData.l14Shadow === undefined) o.userData.l14Shadow = o.castShadow; o.castShadow = on ? false : o.userData.l14Shadow; } });
    }
  }
  // Pip's shadow (D1 budget): "full", or "body" (her furred body and legs cast it, the bill / feet / tail do not: the
  // same soft shape on the ground for half the shadow-pass triangles), or "off" (the level restores it on exit)
  function pipShadow(mode) {
    friend.group.traverse((o) => {
      if (!o.isMesh) return;
      if (o.userData.l14Shadow === undefined) o.userData.l14Shadow = o.castShadow;
      o.castShadow = mode === "off" ? false : mode === "body" && o.name !== "platypusFur" ? false : o.userData.l14Shadow;
    });
  }
  function zonesOff(list) { for (const z of list) jungle.setZone(z, false); }
  // the moss beds stand ~0.2 m above the floor: lift the sleeping models onto them (the world floor is the ground)
  function bedLift(me, pip) {
    platypus.group.getObjectByName("platypusScale").position.y = me ? 0.17 : 0;
    pipModel().position.y = pip ? 0.19 : 0;
  }
  // the camp: the village at its spots, the named tribe hidden; Burra already sits at the fire (Part C 1) unless told not
  function camp(mood, spots, burra) {
    tribeLite(true);
    tribe.village.populate(spots || J.spots); tribe.village.setMood(mood || "calm", 0);
    for (const k in mem) mem[k].visible = false;
    if (burra) {
      const f = J.fire, b = mem.burra;
      b.visible = true; b.place(f.x + 0.4, f.z + 2.3, PI + 0.15); b.do("sit", { at: { x: f.x + 0.4, z: f.z + 2.3, yaw: PI + 0.15 } });
    }
  }
  function jungleBase(time, mood, spots, burra) {
    toJungle(time);
    camp(mood, spots, burra);
    ctx.gear.clear();
    walkSpeed();
    friend.visible = true;
    pipShadow("full");
    day.propsMesh.castShadow = true;
    zonesOff(ZONES_CAMP);
    A("jungleAmbience", true, time === "night" ? "night" : time === "dusk" ? "dusk" : "day");
  }
  // away from the camp (the field, the hunt): let the jungle cull the camp, hide the house
  function awayFromCamp() { jungle.setZone("camp", null); house.group.visible = false; }
  function play(state, intensity, at) { M("play", state, { at: at || "bar", intensity }); }
  // ---- a playable beat: HUD on, the player free, the markers on the game's targets
  function freePlay() { player.enabled = true; ui.showHud(true); }
  function gameMarker() {
    if (!cinema.playing) setGoals(day.targets); else clearGoal();
    const pr = cinema.playing || !player.enabled ? null : day.prompt;
    if (pr && /^Tail Slap/.test(pr)) { actKind = "slap"; setAct(pr, "L"); }
    else { actKind = pr ? "e" : ""; setAct(pr, "E"); }
  }

  // =====================================================================================================
  // the opening: the recap, the title
  // =====================================================================================================
  function start() {
    const g = gen;
    const S = house.SITE, y = gy(S.x, S.z);
    house.interior(true);
    platypus.sleep(true); bedLift(true, true);
    go(house.BEDS[0].x, house.BEDS[0].z, house.BEDS[0].yaw || 0);
    friend.place(house.BEDS[1].x, house.BEDS[1].z, house.BEDS[1].yaw || 0); friend.do("sleep", { at: { x: house.BEDS[1].x, z: house.BEDS[1].z, yaw: house.BEDS[1].yaw } });
    cinema.tint("night", 0.45);
    play("lullaby", 0.3, "now");
    bed("cricketNight", 0.4);
    cinema.play([
      { shot: { pos: [S.x + 0.6, y + 13, S.z - 0.6], look: [S.x, y + 0.2, S.z], fov: F(46), to: { pos: [S.x + 2, y + 3.2, S.z - 2] }, dur: 7, ease: "inOut" }, hold: false },
      { fade: "clear", dur: 1.4 },
      { caption: "Everyone sleeps somewhere safe and cozy now.", dur: 3, narr: true },
      { caption: "The portal is closed.", dur: 2.4, narr: true },
      { caption: "Today is just… a day.", dur: 2.6, narr: true },
      { fade: "black", dur: 1 },
    ], { skippable: seen(), release: null, onDone: () => { if (g !== gen) return; cinema.titleCard({ kicker: "LEVEL 14", title: meta.title }, () => { if (g === gen) startWake(); }); } });
  }

  // =====================================================================================================
  // WAKE - dawn, in the house; wake Pip up with a nuzzle
  // =====================================================================================================
  function startWake() {
    hardStop();
    jungleBase("dawn", "calm");   // (Burra is already out at the fire: you see him from the door at breakfast)
    step = "wake"; save("wake");
    const B = house.BEDS, S = house.SITE, y = gy(S.x, S.z);
    house.interior(true);
    lanternDim = lanternTo = 1;   // morning: the night lantern is out (its glow would sit right over the two beds)
    go(B[0].x, B[0].z, B[0].yaw || 0); cam.yaw = (B[0].yaw || 0) + PI;
    platypus.sleep(true); bedLift(true, true);
    friend.place(B[1].x, B[1].z, B[1].yaw || 0);
    friend.do("sleep", { at: { x: B[1].x, z: B[1].z, yaw: B[1].yaw } });
    play("lullaby", 0.3, "now");
    bed("morningBirds", 0.8);
    const g = gen;
    cinema.play([
      { shot: { pos: [S.x + 1.6, y + 2.6, S.z - 1.4], look: [B[0].x, y + 0.2, B[0].z], fov: F(44), to: { pos: [S.x + 1.1, y + 1.7, S.z - 1] }, dur: 5, ease: "inOut" }, hold: false },
      { call: () => { cinema.eye.shut("day"); } }, // lids closed before the black lifts
      { fade: "clear", dur: 0.5 },
      { eye: "open", duration: 2.2, tint: "day", blinks: 2 },
      { call: () => { platypus.sleep(false); platypus.wakeStretch(); A("yawn"); } },
      { caption: "Morning. Birds. Warm moss.", dur: 2.6, narr: true },
      { call: () => { A("tribeChirp", "greet", 0.4); } },
      { caption: "Outside, the tribe is waking up. Burra already has the fire going.", dur: 3, narr: true },
      { call: () => { A("snore", "pip"); FX("zzz", v1.set(friend.x, friend.y + 0.4, friend.z)); } },
      { caption: "Pip is still fast asleep.", dur: 2.2, narr: true },
    ], { skippable: seen(), onSkip: () => { platypus.sleep(false); cinema.eye.clear(); cinema.fade("clear", 0.01); }, onDone: () => { if (g === gen) beginWake(); } });
  }
  function beginWake() {
    step = "wake";
    cinema.fade("clear", 0.3);   // never leave the house scene behind the black
    platypus.sleep(false);
    bedLift(false, true);
    { const B = house.BEDS; go(B[0].x + 0.1, B[0].z + 0.75, 0); }
    cam.wantDist = 3.2; cam.pitch = 1.12;   // inside the house: look steeply down over the cut-away walls (high above the lantern)
    M("play", "chill", { at: "bar", intensity: 0.3 });
    freePlay();
    objective("wake", "Wake up Pip", keyHint("walk to her bed · Nuzzle (E)", "walk to her bed · Nuzzle"));
    setHints("Pip is asleep on the moss bed next to yours. Walk up to her and press E to nuzzle her.", "She is right beside you, inside the house. Step close and press E.");
  }
  function updateWake() {
    if (cinema.playing) return;
    house.interior(true);
    // the marker stands on the floor at the far side of Pip's bed: it lights her up without covering the two beds
    const B = house.BEDS[1], S = house.SITE, dx = B.x - S.x, dz = B.z - S.z, d = Math.hypot(dx, dz) || 1;
    setGoal(B.x + (dx / d) * 0.45, gy(B.x, B.z), B.z + (dz / d) * 0.45, 0xffd0a0);
    setAct(Math.hypot(player.x - friend.x, player.z - friend.z) < 1.5 ? "Nuzzle" : null, "E");
  }
  function wakePip() {
    setAct(null); clearGoal(); ui.objectiveDone();
    player.enabled = false;
    R.pipAwake = true;
    const g = gen, S = house.SITE, y = gy(S.x, S.z);
    player.face = Math.atan2(friend.x - player.x, friend.z - player.z);
    platypus.nuzzle(); A("nuzzle");
    cinema.play([
      { shot: { pos: [S.x - 1.4, y + 1.8, S.z - 1.2], look: [friend.x, y + 0.25, friend.z], fov: F(40), dur: 4 }, hold: false },
      { wait: 0.8 },
      { call: () => { bedLift(false, false); friend.place(friend.x, friend.z + 0.7, 0); friend.do("idle"); friend.emote("yawn"); A("yawn"); } },
      { wait: 1 },
      { call: () => { friend.emote("happy"); A("friendChirp", "happy", 0.8, 0); M("motif", "pip", { gain: 0.5 }); } },
      { caption: "[Mmm... morning! I'm SO hungry. Breakfast?]", dur: 3, who: "Pip" },
      { fade: "black", dur: 0.6 },
    ], { skippable: seen(), release: null, onDone: () => { if (g === gen) startBreakfast(true); } });
  }

  // =====================================================================================================
  // BREAKFAST - a crayfish (dive), berries (Tail Slap the bush), a fig (jump under the branch twice)
  // =====================================================================================================
  // the how-to for each thing: in the quest list on a big screen, and on the objective line (for the nearest one) always
  const HOW = {
    cray: ["Crayfish: dive in the creek pool (hold Space)", "Crayfish: dive in the pool (hold Jump)"],
    berry: ["Berries: Tail Slap the bush (L), pick one up (E)", "Berries: Slap the bush"],
    fig: ["Fig: jump under the low branch twice (Space)", "Fig: jump under the branch twice"],
  };
  const BF_QUESTS = () => ["cray", "berry", "fig"].map((k) => ({ id: k, text: HOW[k][0], done: false }));
  function startBreakfast(fromWake) {
    hardStop();
    // the morning camp: some of the tribe still in their burrows, Burra already at the fire
    jungleBase("dawn", "calm", J.spots.slice(0, 6), true);
    pipShadow("body"); day.propsMesh.castShadow = false;   // D1 camp budget with Burra out at the fire (soft dawn light)
    step = "breakfast"; save("breakfast");
    const S = house.SITE;
    // out in front of the door, looking over the camp (the fire log, the bush, the pool), the house behind the camera
    go(S.x - 0.4, S.z + 7.2, 0.5); cam.yaw = 0.5;
    friend.place(S.x + 0.7, S.z + 7.6, 0.5); friend.do("follow", { dist: 1.3, side: 0.7 });
    play("sunday", 0.3, "now");
    bed("morningBirds", 0.6); bed("campFire", 0.3);
    ab.buttons({ slap: true });
    day.onEvent = onDay;
    day.games.breakfast.start(() => eatBreakfast());
    freePlay();
    // phones: no quest panel (it would sit under the objective card); the objective line carries the how-to instead
    if (!ctx.touch) ui.setQuests(BF_QUESTS(), "Breakfast");
    bfObjective();
    setHints("Bring three things to the leaf by the fire: a crayfish from the creek pool, a berry from the bush, a fig from the tree.",
      keyHint("Crayfish: hold Space in the deep pool to dive. Berries: Tail Slap (L) the bush. Fig: jump under the low branch twice.", "Crayfish: hold Jump in the deep pool. Berries: Slap the bush. Fig: jump under the low branch twice."));
    cinema.fade("clear", fromWake ? 0.8 : 1);
    later(0.6, () => cinema.caption("[Let's get breakfast! You catch, I'll carry the leaf!]", 2.8, { who: "Pip" }));
  }
  function bfObjective() {
    const b = day.games.breakfast;
    if (b.ready) { objective("eat", "Eat with Pip", keyHint("at the fire log · Eat (E)", "at the fire log · Eat")); return; }
    if (day.carried) { objective("bf" + b.n + "c", "Get breakfast " + b.n + "/3", keyHint("put it on the big leaf by the fire (E)", "put it on the big leaf by the fire")); return; }
    // the how-to of the source you are looking toward (near ones first): it matches the marker in front of you
    let k = "", best = 1e9;
    for (const t of b.targets) {
      if (!t.kind) continue;
      const d = Math.hypot(t.x - player.x, t.z - player.z), off = Math.cos(Math.atan2(t.x - player.x, t.z - player.z) - cam.yaw);
      const sc = d * (1 + 1.2 * (1 - off));
      if (sc < best) { best = sc; k = t.kind; }
    }
    objective("bf" + b.n + k, "Get breakfast " + b.n + "/3", k ? HOW[k][ctx.touch ? 1 : 0] : keyHint("bring each to the leaf by the fire · E", "bring each to the leaf by the fire"));
  }
  function eatBreakfast() {
    setAct(null); clearGoal(); ui.objectiveDone();
    player.enabled = false;
    R.breakfast = 3;
    const f = D.fireLog, g = gen;
    day.plate();
    player.walkTo(f.x - 0.5, f.z - 0.7, { speed: 0.6, face: 0 });
    friend.do("sit", { at: { x: f.x + 0.6, z: f.z - 0.7, yaw: 0 } });
    cinema.play([
      { shot: { pos: [f.x + 2.6, f.y + 2.0, f.z - 2.2], look: [f.x, f.y + 0.4, f.z - 0.4], fov: F(42), to: { pos: [f.x + 2.0, f.y + 1.6, f.z - 1.8] }, dur: 6, ease: "inOut" }, hold: false },
      { until: () => !player.walking, max: 2.5 },
      { call: () => { platypus.eat(); A("eatCrunch"); day.eatAll(); } },
      { wait: 0.5 },
      { call: () => { friend.eat(); A("eatCrunch"); } },
      { wait: 1.2 },
      { call: () => { platypus.eat(); A("eat"); friend.emote("happy"); } },
      { caption: "[Mmmm! Best breakfast EVER.]", dur: 2.4, who: "Pip" },
      { caption: "[Now... BOATS! Race you down the creek!]", dur: 2.6, who: "Pip" },
      { fade: "black", dur: 0.7 },
    ], { skippable: seen(), release: null, onSkip: () => day.eatAll(), onDone: () => { if (g === gen) startBoats(); } });
  }
  function updateBreakfast() { gameMarker(); if (!cinema.playing) bfObjective(); }

  // =====================================================================================================
  // BOATS - two leaf-boat races down the creek; splash your boat along with Tail Slaps
  // =====================================================================================================
  function startBoats() {
    hardStop();
    jungleBase("day", "calm");
    step = "boats"; save("boats");
    const p = D.palm;
    go(p.x - 1.2, p.z - 2.2, 0.4); cam.yaw = 0.4;
    friend.place(D.creekHead.x + 0.6, D.creekHead.z + 0.6, PI / 2); friend.do("goto", { x: D.creekHead.x + 0.4, z: D.creekHead.z + 0.8, yaw: PI });
    play("sunday", 0.6, "now");
    bed("morningBirds", 0.4);
    ab.buttons({ slap: true });
    day.onEvent = onDay;
    day.games.boats.start((winner) => boatsDone(winner));
    freePlay();
    if (ctx.touch) ui.setQuests([{ id: "races", text: "Races 0/2", current: true }], "Leaf boats");
    else ui.setQuests([{ id: "r1", text: "Race 1", current: true }, { id: "r2", text: "Race 2" }], "Leaf boats");
    objective("boatLeaf", "Race leaf boats with Pip!", keyHint("pick a big leaf at the palm (E)", "pick a big leaf at the palm"));
    setHints("Walk to the palm tree by the creek and press E to pick a big leaf for your boat.", "The palm is the tall bendy tree right by the creek. The glowing light marks it.");
    cinema.fade("clear", 0.9);
    later(0.5, () => cinema.caption("[Pick a big leaf! We drop them in at the top of the creek!]", 3, { who: "Pip" }));
  }
  function updateBoats() { gameMarker(); }
  function nextRace() {
    const g = gen;
    player.enabled = false; clearGoal(); setAct(null);
    cinema.fade("black", 0.6, () => {
      if (g !== gen) return;
      const h = D.creekHead;
      go(h.x - 0.4, h.z + 0.6, PI); cam.yaw = PI;
      friend.place(h.x + 2.6, h.z + 1.3, PI);
      day.games.boats.next();
      if (!ctx.touch) ui.setQuest("r2", { current: true });
      cinema.fade("clear", 0.6);
      player.enabled = true;
    });
  }
  function boatsDone(winner) {
    clearGoal(); setAct(null); ui.objectiveDone();
    player.enabled = false;
    const g = gen;
    if (winner === "you") { friend.emote("happy"); A("friendChirp", "laugh", 0.8, 0); }
    else friend.emote("laugh");
    cinema.play([
      { caption: winner === "you" ? "[You WON! Next time I'm using a bigger leaf...]" : "[Two for Pip! Hehe. You were SO close!]", dur: 2.8, who: "Pip" },
      { caption: "[Come on - the tribe is playing ball in the field!]", dur: 2.6, who: "Pip" },
      { fade: "black", dur: 0.7 },
    ], { skippable: seen(), release: null, onDone: () => { if (g === gen) startBall(); } });
  }

  // =====================================================================================================
  // BALL - tribe ball in the field: you + Pip against Rok + Tika, Nib in goal. First to 3.
  // =====================================================================================================
  function startBall() {
    hardStop();
    // the tribe watches from the field edges, sitting or standing (calm), and cheers at each goal
    jungleBase("day", "calm", D.fieldSpots);
    step = "ball"; save("ball");
    // three full tribe models on the field (D1 maxFull 3): Pip's body shadow, no prop shadows, the far zones off
    awayFromCamp(); zonesOff(ZONES_FIELD); pipShadow("body"); day.propsMesh.castShadow = false;
    const f = day.FIELD;
    go(f.x - 2.5, f.z, PI / 2); cam.yaw = PI / 2;
    friend.place(f.x - 2.8, f.z + 1.4, PI / 2);
    for (const k of ["rok", "tika", "nib"]) mem[k].visible = true;
    mem.rok.place(f.x + 2.5, f.z + 0.6, -PI / 2); mem.tika.place(f.x + 3.5, f.z - 1.5, -PI / 2);
    mem.nib.place(day.GB.x - 0.55, day.GB.z, -PI / 2);
    play("tribe", 0.7, "now");
    A("crowd", "cheer", 0.25);
    ab.buttons({ slap: true });
    day.onEvent = onDay;
    day.games.ball.start((us, them) => ballDone(us, them));
    freePlay();
    ui.setQuests([{ id: "goals", text: "Goals 0/3", current: true }], "Tribe ball");
    objective("ball", "Play tribe ball: score 3 goals", keyHint("run into the ball · Tail Slap (L) to shoot · into the far log goal", "run into the ball · Slap to shoot · into the far log goal"));
    setHints(keyHint("Run into the ball to dribble it toward the far goal (Nib is the keeper). Close to it, Tail Slap (L) shoots!", "Run into the ball to dribble it toward the far goal. Close to it, press Slap to shoot!"),
      "Get the ball between the two log posts at the far end. Shoot to the side Nib is not standing on.");
    cinema.fade("clear", 0.9);
    later(0.5, () => cinema.caption("[Us against Rok and Tika! Kick it in the far goal!]", 3.2, { who: "Pip" }));
  }
  function updateBall() { gameMarker(); setAct(null); }
  function ballDone(us, them) {
    R.goals = us; R.them = them;
    clearGoal(); ui.objectiveDone();
    player.enabled = false;
    const g = gen, f = day.FIELD;
    tribe.village.setMood("cheer", 0);
    mem.rok.emote("cheer"); mem.tika.emote("cheer");
    SN("dayDone");
    cinema.play([
      { shot: { pos: [f.x - 4, gy(f.x, f.z) + 2.4, f.z - 6], look: [player.x, player.y + 0.4, player.z], fov: F(46), dur: 4 }, hold: false },
      { call: () => { platypus.celebrate(); friend.trick("spin"); A("tribeCheer", 1); } },
      { caption: "[WE WON! " + us + " to " + them + "!]", dur: 2.4, who: "Pip" },
      { caption: "[Good game, little ones.]", dur: 2.2, who: "Rok" },
      { call: () => { friend.emote("curious"); } },
      { caption: "[Ooh - I want to make you a shell necklace! Help me find shells?]", dur: 3, who: "Pip" },
      { fade: "black", dur: 0.7 },
    ], { skippable: seen(), release: null, onDone: () => { if (g === gen) startHunt(); } });
  }

  // =====================================================================================================
  // HUNT - Pip draws a picture clue in the sand, runs ahead; find the 4 shells
  // =====================================================================================================
  function startHunt() {
    hardStop();
    jungleBase("day", "calm");
    step = "hunt"; save("hunt");
    awayFromCamp();
    const h = D.huntStart;
    go(h.x, h.z, h.yaw); cam.yaw = h.yaw;
    friend.place(h.x + Math.sin(h.yaw) * 1.6, h.z + Math.cos(h.yaw) * 1.6, h.yaw);
    jungle.setTime("dusk", 200);
    play("sunday", 0.5, "now");
    bed("morningBirds", 0.3);
    day.onEvent = onDay;
    day.games.hunt.start(() => huntDone());
    freePlay();
    ui.setQuests([{ id: "shells", text: "Shells 0/4", current: true }], "Shell hunt");
    objective("hunt", "Find Pip's 4 shells", "look at Pip's sand picture · follow her · walk over the shell");
    setHints("Pip draws a picture of where the shell is, then runs there. Follow her and look for a sparkle on the ground.",
      "Walk right over the sparkling shell to pick it up. Pip sits down next to where it is hidden.");
    cinema.fade("clear", 0.9);
  }
  function updateHunt() { gameMarker(); }
  function huntDone() {
    clearGoal(); ui.objectiveDone();
    player.enabled = false;
    R.shells = 4;
    const g = gen;
    friend.do("goto", { x: player.x + 0.9, z: player.z + 0.5 });
    cinema.play([
      { wait: 0.8 },
      { call: () => { friend.emote("happy"); SN("dayDone"); FX("sparkle", v1.set(player.x, player.y + 0.6, player.z), 0xffd2c8, 20); } },
      { caption: "[All four! A necklace for you... and one for me!]", dur: 3, who: "Pip" },
      { caption: "The sun gets low. Someone lights the fires.", dur: 2.8, narr: true },
      { fade: "black", dur: 0.8 },
    ], { skippable: seen(), release: null, onDone: () => { if (g === gen) startFeast(); } });
  }

  // =====================================================================================================
  // FEAST - dusk, the fires lit, everyone eats (food on leaves); then the fire dance (copy Pip, 4 tricks)
  // =====================================================================================================
  const FEAST_FOOD = ["crayfish", "berries", "grub", "egg", "berries", "crayfish", "grub", "berries"];
  const feastSpots = [];
  function feastTable() {
    // a leaf with food in front of each named member, and two by you and Pip
    const f = J.fire;
    feastSpots.length = 0;
    for (const [, a] of FEAST_RING) feastSpots.push({ x: f.x + Math.sin(a) * 2.3, z: f.z + Math.cos(a) * 2.3, yaw: a });
    for (const a of [3.62, 3.98, 4.38]) feastSpots.push({ x: f.x + Math.sin(a) * 2.25, z: f.z + Math.cos(a) * 2.25, yaw: a });
    day.feastLeaves(feastSpots);
    for (let i = 0; i < feastSpots.length && i < tribe.food.count; i++) tribe.food.place(i, feastSpots[i].x, feastSpots[i].z, FEAST_FOOD[i]);
  }
  function feastEat(i) { if (tribe.food.active(i)) tribe.food.eat(i); }
  function startFeast() {
    hardStop();
    jungleBase("dusk", "feast", J.spots.slice(0, 8));
    step = "feast"; save("feast");
    // the busiest scene of the day (three full tribe models dancing, the fire, the food): Pip's shadow off, the zones
    // and the house behind the camera off
    pipShadow("off"); zonesOff(ZONES_FEAST); house.group.visible = false; day.propsMesh.castShadow = false;
    const f = J.fire;
    go(f.x - 2.6, f.z - 2.2, 0.8); cam.yaw = 0.8;
    friend.place(f.x - 1.4, f.z - 2.8, 0.4);
    for (const [k, a] of FEAST_RING) {
      const m = mem[k], x = f.x + Math.sin(a) * 3.1, z = f.z + Math.cos(a) * 3.1;
      m.visible = true; m.place(x, z, a + PI); m.do("sit", { at: { x, z, yaw: a + PI } });
    }
    feastTable();
    play("tribe", 0.6, "now");
    bed("campFire", 0.6);
    const g = gen;
    cinema.play([
      { shot: { pos: [f.x + 3.8, gy(f.x, f.z) + 2.0, f.z - 3.2], look: [f.x, gy(f.x, f.z) + 0.5, f.z], fov: F(42), to: { pos: [f.x + 3.0, gy(f.x, f.z) + 1.5, f.z - 2.5] }, dur: 7, ease: "inOut" }, hold: false },
      { fade: "clear", dur: 1 },
      { call: () => { A("tribeCheer", 0.6); A("eatCrunch"); mem.burra.do("eat"); feastEat(0); } },
      { caption: "Dusk. The fires are lit, and everybody eats together.", dur: 3.2, narr: true },
      { call: () => { platypus.eat(); friend.eat(); A("eatCrunch"); feastEat(6); feastEat(5); feastEat(2); } },
      { caption: "[Music! Dance with me! Copy my moves!]", dur: 2.8, who: "Pip" },
    ], { skippable: seen(), onDone: () => { if (g === gen) beginDance(); } });
  }
  function beginDance() {
    step = "feast";
    const f = J.fire;
    M("play", "tribe", { at: "bar", intensity: 1 });
    for (const [k] of FEAST_RING) mem[k].do("dance", { center: { x: f.x, z: f.z }, radius: 3.4 });
    tribe.village.setMood("cheer", 0);
    go(f.x - 1.6, f.z - 1.6, 0.78); cam.yaw = 0.78;
    friend.place(f.x - 0.4, f.z - 2.4, -0.4); friend.do("still");
    // the dancing is in the open by the fire now: the leftover food stays on its leaves, the eaten ones are gone
    day.onEvent = onDay;
    day.games.dance.start((res) => danceDone(res));
    player.enabled = true; ui.showHud(true);
    walkSpeed(0.001); player.canJump = false;
    ab.buttons({ jump: false });   // on touch: only the four trick buttons (Space still works on a keyboard)
    objective("dance", "Dance at the fire!", keyHint("Pip does a move, then you copy it: 1 2 3 4 (or Space)", "Pip does a move, then you copy it: tap the trick buttons"));
    setHints(keyHint("Watch Pip's move, then press the same number (1 Spin, 2 Backflip, 3 Tail stand, 4 Wave) when the note reaches the circle.", "Watch Pip, then tap the same trick button when the note reaches the circle."),
      "You can't get it wrong - missed notes just make Pip giggle. Press when each note hits the circle.");
  }
  function updateFeast() {
    clearGoal(); setAct(null);
  }
  function danceDone(res) {
    R.dance = res;
    walkSpeed(); player.canJump = true;
    ab.buttons({});
    player.enabled = false; ui.objectiveDone();
    const g = gen;
    A("tribeCheer", 1); SN("dayDone");
    friend.emote("happy");
    cinema.play([
      { caption: res.hits >= 24 ? "[You dance better than RO-OK!]" : res.hits >= 12 ? "[Hehe! Your Tail stand is the best!]" : "[Hehe! You dance funny! I love it!]", dur: 2.8, who: "Pip" },
      { caption: "[Come on - the sun's going down. Let's watch it from the pool!]", dur: 2.8, who: "Pip" },
      { fade: "black", dur: 0.7 },
    ], { skippable: seen(), release: null, onDone: () => { if (g === gen) startSunset(); } });
  }

  // =====================================================================================================
  // SUNSET - sit with Pip on the log by the creek pool; "Can every day be like this?"
  // =====================================================================================================
  // (the same start after the dance and on a skipTo / resume: the feast is over, the tribe sits about the camp fires,
  // the named five back among them; Pip walks you to the pool)
  function startSunset() {
    hardStop();
    jungleBase("dusk", "feast");
    const f = J.fire;
    go(f.x + 1.6, f.z + 2.4, 1.6); cam.yaw = 1.6;
    friend.place(f.x + 2.4, f.z + 2.8, 1.6);
    bed("campFire", 0.5);
    cinema.fade("clear", 0.9);
    step = "sunset"; save("sunset");
    tribe.village.setMood("calm", 2);
    play("sunday", 0.4, "now");
    friend.do("follow", { dist: 1.2, side: 0.7 });
    day.onEvent = onDay;
    day.games.sunset.start(() => watchSunset());
    freePlay();
    objective("sunset", "Watch the sunset with Pip", keyHint("the log by the creek pool · Sit (E)", "the log by the creek pool · Sit"));
    setHints("Walk to the log on the far side of the creek pool (follow the light) and press E to sit.", "The log is just past the deep pool, east of the camp. Press E right next to it.");
  }
  function updateSunset() { gameMarker(); }
  function watchSunset() {
    setAct(null); clearGoal(); ui.objectiveDone();
    player.enabled = false;
    R.sat = true;
    const s = D.seat, g = gen, y = s.y;
    // sit with your backs to the log, looking west over the pool, Pip right beside you (she leans on you)
    player.walkTo(s.x - 0.3, s.z - 0.2, { speed: 0.6, face: s.yaw });
    friend.do("sit", { at: { x: s.x - 0.3, z: s.z + 0.24, yaw: s.yaw } });
    M("play", "sunday", { at: "bar", intensity: 0.3 });
    cinema.play([
      { until: () => !player.walking, max: 3 },
      { call: () => { platypus.pose("sit", 0.5); R.sat = true; } },
      { shot: { pos: [s.x + 2.8, y + 1.2, s.z + 0.6], look: [s.x - 8, y + 1.4, s.z - 2], fov: F(50), to: { pos: [s.x + 2.2, y + 1.0, s.z + 0.25] }, dur: 9, ease: "inOut" }, hold: false },
      { caption: "The sun slides down behind the trees. The pool turns gold, then pink.", dur: 4, narr: true },
      { call: () => { cinema.tint("warm", 0.2); pipLeanTo = 1; } },
      { wait: 2 },
      // the two of them side by side against the log, the last light on their faces
      { shot: { pos: [s.x - 2.5, y + 0.75, s.z + 0.25], look: [s.x - 0.3, y + 0.3, s.z + 0.02], fov: F(34), to: { pos: [s.x - 1.95, y + 0.65, s.z + 0.12] }, dur: 8, ease: "inOut" }, hold: false },
      { call: () => { friend.emote("curious"); } },
      { caption: "[Can every day be like this?]", dur: 3.4, who: "Pip" },
      // the light starts to go now, so the sky is violet with stars by the time the caption says so
      { call: () => { jungle.setTime("night", 8); cinema.tint(null); } },
      { wait: 1 },
      { call: () => { platypus.nuzzle(); A("nuzzle"); M("motif", "pip", { gain: 0.7 }); } },
      { wait: 1.6 },
      { call: () => { friend.emote("happy"); A("friendChirp", "happy", 0.7, 0); } },
      { caption: "You don't need to say anything. She knows.", dur: 3.4, narr: true },
      { call: () => { FX("fireflies", true); A("firefly"); } },
      { wait: 1.6 },
      { shot: { pos: [s.x + 3, y + 2.4, s.z - 3.5], look: [s.x - 4, y + 3.5, s.z], fov: F(54), to: { pos: [s.x + 3.4, y + 1.9, s.z - 2.6] }, dur: 8, ease: "inOut" }, hold: false },
      { call: () => { SN("starTwinkle"); bed("cricketNight", 0.4); } },
      { caption: "The stars come out one by one.", dur: 3, narr: true },
      { wait: 2 },
      { fade: "black", dur: 1.2 },
    ], { skippable: seen(), release: null, onDone: () => { if (g === gen) startBed(); } });
  }

  // =====================================================================================================
  // BED - back to the house; find your moss bed; both sleep, the lantern dims
  // =====================================================================================================
  function startBed() {
    hardStop();
    jungleBase("night", "sleep", J.spots.slice(0, 6));
    step = "bed"; save("bed");
    const S = house.SITE;
    house.interior(true);
    go(S.x, S.z + 4.2, PI); cam.yaw = PI;
    friend.place(S.x + 0.9, S.z + 4.4, PI); friend.do("follow", { dist: 1.0, side: 0.6 });
    play("lullaby", 0.4, "now");
    bed("cricketNight", 0.5); bed("campFire", 0.3);
    walkSpeed(0.8);
    freePlay();
    objective("bed", "Go to bed", keyHint("your moss bed in the house · Sleep (E)", "your moss bed in the house · Sleep"));
    setHints("Walk in through the door of the house to your moss bed (the light marks it) and press E.", "The house is right in front of you. Go inside to the glowing moss bed and press E.");
    cinema.fade("clear", 1);
    later(0.8, () => cinema.caption("[I'm SO sleepy...]", 2.2, { who: "Pip" }));
  }
  function updateBed() {
    if (cinema.playing) return;
    house.interior(true);
    const B = house.BEDS[0];
    setGoal(B.x, gy(B.x, B.z), B.z, 0xc8d8ff);
    setAct(nearP(B, 1.1) ? "Sleep" : null, "E");
  }
  function goToSleep() {
    setAct(null); clearGoal(); ui.objectiveDone();
    player.enabled = false;
    R.slept = true;
    const S = house.SITE, B = house.BEDS, g = gen, y = gy(S.x, S.z);
    cinema.play([
      { call: () => { player.walkTo(B[0].x, B[0].z, { speed: 0.5, face: B[0].yaw }); friend.do("goto", { x: B[1].x, z: B[1].z + 0.6 }); } },
      { until: () => !player.walking, max: 3 },
      { call: () => { platypus.sleep(true); bedLift(true, true); friend.place(B[1].x, B[1].z, B[1].yaw || 0); friend.do("sleep", { at: { x: B[1].x, z: B[1].z, yaw: B[1].yaw } }); A("thatchRustle"); } },
      { shot: { pos: [S.x + 2, y + 2.6, S.z - 2], look: [S.x, y + 0.2, S.z], fov: F(44), to: { pos: [S.x + 0.5, y + 10, S.z - 0.5] }, dur: 9, ease: "inOut" }, hold: false },
      { call: () => { A("snore", "pip"); FX("zzz", v1.set(B[1].x, y + 0.5, B[1].z)); } },
      { wait: 1 },
      { call: () => { lanternTo = 1; } },
      { caption: "Another day. A good one.", dur: 3, narr: true },
      { call: () => { M("stop", 3); } },
      { wait: 2.4 },
      { fade: "black", dur: 1.6 },
      { wait: 1 },
    ], { skippable: seen(), release: null, onDone: () => { if (g === gen) startPortal(); } });
  }

  // =====================================================================================================
  // PORTAL - while everyone sleeps: (a) the grove, the stones turn by themselves, the portal opens;
  // (b) violet light in the house, your eye opens, Pip sleeps on; (c) three small shapes with glowing eyes. Cut.
  // Three short sequences chained by onDone: skipping (a) or (b) goes on to the NEXT one (A10); skipping or finishing
  // (c) goes to the one gen-guarded finishPortal() -> win().
  // =====================================================================================================
  let finishing = false;
  function finishPortal() {
    if (finishing || step !== "portal") return;
    finishing = true;
    R.portalSeen = true;
    grove.portal.set(1);
    win();
  }
  // the grove sky at night (its sky dome has only the dusk / afternoon looks): saved, darkened, restored
  let skySaved = null;
  function groveNight(on) {
    const u = grove.group.getObjectByName("groveSky").material.uniforms;
    if (on) {
      if (!skySaved) skySaved = { top: u.uTop.value.getHex(), hor: u.uHor.value.getHex(), bot: u.uBot.value.getHex(), glow: u.uGlowK.value, stars: u.uStars.value, cloud: u.uCloudCol.value.getHex() };
      u.uTop.value.setHex(0x070d22); u.uHor.value.setHex(0x1e2650); u.uBot.value.setHex(0x080a12); u.uGlowK.value = 0.12; u.uStars.value = 1; u.uCloudCol.value.setHex(0x2a3050);
    } else if (skySaved) {
      u.uTop.value.setHex(skySaved.top); u.uHor.value.setHex(skySaved.hor); u.uBot.value.setHex(skySaved.bot); u.uGlowK.value = skySaved.glow; u.uStars.value = skySaved.stars; u.uCloudCol.value.setHex(skySaved.cloud);
      skySaved = null;
    }
  }
  function portalNightGrove() {
    toGrove("dusk");
    grove.puzzle.onTurn = null;
    grove.puzzle.scramble();
    grove.portal.set(0); grove.letters(0, 0);
    ctx.setEnv(GROVE_NIGHT, 0);
    groveNight(true);
    cinema.tint("night", 0.55);
    friend.visible = false;
  }
  function startPortal() {
    hardStop();
    finishing = false;
    step = "portal"; save("portal");
    R.parts.length = 0; R.parts.push("grove");
    portalNightGrove();
    M("stop", 0.5);
    wind = SN("nightWind", 0.6);
    const g = gen, cr = G.camRock;
    const turns = [2, 2, 1, 1];
    const turn = (i) => grove.stones[i].turn();
    // (each part sets its first camera BEFORE fading in, so the fade never shows where the last part's camera was)
    const seq = [
      { shot: { pos: [cr.pos.x + 2, cr.pos.y + 1.2, cr.pos.z - 4], look: [0, 1.2, G.centre.z], fov: F(50), to: { pos: [cr.pos.x, cr.pos.y + 0.6, cr.pos.z - 1.5] }, dur: 8, ease: "inOut" }, hold: false },
      { fade: "clear", dur: 2 },
      { caption: "Far away, in the grove, it is very quiet.", dur: 3, narr: true },
    ];
    for (let i = 0; i < 4; i++) for (let t = 0; t < turns[i]; t++) seq.push({ call: () => turn(i) }, { wait: 0.55 });
    seq.push(
      { caption: "One by one, the stones turn. Nobody is touching them.", dur: 2.6, narr: true },
      { call: () => { grove.letters(1, 2); grove.allLines(1); grove.centre(0.8); A("runeHum"); } },
      { shot: { pos: [cr.pos.x, cr.pos.y, cr.pos.z], look: [cr.look.x, cr.look.y, cr.look.z], fov: F(42), to: { pos: [cr.pos.x - 1.5, cr.pos.y - 0.2, cr.pos.z + 2] }, dur: 7, ease: "inOut" }, hold: false },
      // grove.portal.open() plays portalOpen itself (level13.js): no second copy here
      { call: () => { grove.portal.open(4); bed("portalHum", 0.3); SN("violetSwell"); } },
      { wait: 1.5 },
      { call: () => { bed("portalHum", 0.6); cinema.shake(0.15, 0.8); } },   // a second, louder layer: the hum rises
      { until: () => grove.portal.k >= 0.99, max: 4 },
      { caption: "The Far Lands portal is opening.", dur: 2.6, narr: true },
      { fade: "black", dur: 0.8 },
    );
    // skipped or not, (a) goes on to (b)
    cinema.play(seq, { skippable: seen(), release: null, onDone: () => { if (g === gen && step === "portal") portalCamp(); } });
  }
  function portalCamp() {
    // (b) the house, the violet light on the wall; your eye opens; Pip sleeps on
    const g = gen;
    R.parts.push("house");
    stopBeds();
    jungleBase("night", "sleep", J.spots.slice(0, 12));
    house.interior(true);
    const S = house.SITE, B = house.BEDS, y = gy(S.x, S.z);
    go(B[0].x, B[0].z, B[0].yaw || 0);
    platypus.sleep(true); bedLift(true, true);
    friend.place(B[1].x, B[1].z, B[1].yaw || 0); friend.do("sleep", { at: { x: B[1].x, z: B[1].z, yaw: B[1].yaw } });
    lanternDim = lanternTo = 1;
    jungle.group.add(day.spill);
    day.spill.position.set(S.x, y + 0.9, S.z - house.WALL_R + 0.12);
    day.spill.rotation.set(0, 0, 0);
    day.spill.visible = true; day.spill.material.opacity = 0;
    spillK = spillTo = 0;
    bed("cricketNight", 0.3);
    wind = SN("nightWind", 0.4);
    cinema.play([
      { shot: { pos: [B[0].x + 0.5, y + 2.1, B[0].z + 2.3], look: [S.x, y + 0.45, S.z - 1.1], fov: F(54), to: { pos: [B[0].x + 0.3, y + 1.8, B[0].z + 1.9] }, dur: 7, ease: "inOut" }, hold: false },
      { fade: "clear", dur: 1.2 },
      { call: () => { spillK = 0; spillTo = 0.85; SN("violetSwell"); bed("portalHum", 0.15); } },
      { caption: "Back home, a strange violet light spills across the wall.", dur: 3.2, narr: true },
      { call: () => { cinema.eye.shut("night"); } },
      { eye: "open", duration: 1.6, tint: "night", blinks: 1 },
      { call: () => { platypus.setEyes(1); } },
      { shot: { pos: [B[1].x + 0.9, y + 0.7, B[1].z + 0.6], look: [B[1].x, y + 0.2, B[1].z], fov: F(38), dur: 3.6 }, hold: false },
      { call: () => { A("snore", "pip"); FX("zzz", v1.set(B[1].x, y + 0.5, B[1].z)); } },
      { caption: "Your eye opens. Pip sleeps on.", dur: 2.8, narr: true },
      { fade: "black", dur: 0.8 },
    ], { skippable: seen(), release: null, onSkip: () => cinema.eye.clear(), onDone: () => { if (g === gen && step === "portal") portalShapes(); } });
  }
  function portalShapes() {
    // (c) three small shapes in the swirl, very still - their eyes light up red; then a hard cut to black and one beep
    const g = gen;
    R.parts.push("shapes");
    stopBeds();
    day.spill.visible = false;
    if (day.spill.parent) day.spill.parent.remove(day.spill);
    portalNightGrove();
    grove.letters(1, 0); grove.allLines(1); grove.portal.set(1);
    const P0 = G.portal;
    grove.group.add(day.portalShapes);
    day.portalShapes.position.set(P0.x, 0.72, P0.z - 0.12);
    day.portalShapes.rotation.set(0, PI, 0);
    day.portalShapes.visible = true;
    eyesK = 0; eyesTo = 0; day.portalShapes.material.color.setScalar(EYES_DIM);
    bed("portalHum", 0.8);
    wind = SN("nightWind", 0.5);
    cinema.play([
      { shot: { pos: [P0.x + 0.6, 1.3, P0.z - 4.2], look: [P0.x, 1.1, P0.z], fov: F(40), to: { pos: [P0.x + 0.15, 1.15, P0.z - 2.1] }, dur: 6, ease: "in" }, hold: false },
      { fade: "clear", dur: 0.8 },
      { wait: 1.4 },
      { caption: "In the swirl: three small shapes.", dur: 2.4, narr: true },
      { call: () => { eyesTo = 1; A("runeHum"); } },
      { wait: 1.6 },
      { call: () => { stopBeds(); cinema.fade("black", 0); A("robotBeep", 0); } },
      { wait: 1.6 },
    ], { skippable: seen(), release: null, onSkip: finishPortal, onDone: () => { if (g === gen) finishPortal(); } });
  }
  // the shapes are drawn dim (their eyes a faint ember) until the eyes light up
  const EYES_DIM = 0.22;
  let spillK = 0, spillTo = 0, eyesK = 0, eyesTo = 0, pclock = 0;
  function updatePortal(dt) {
    pclock += dt;
    if (spillK !== spillTo) { const d = spillTo - spillK, st = dt * 0.5; spillK = Math.abs(d) <= st ? spillTo : spillK + Math.sign(d) * st; }
    if (day.spill.visible) day.spill.material.opacity = spillK * (0.85 + 0.15 * Math.sin(pclock * 3));
    if (day.portalShapes.visible) {
      day.portalShapes.position.y = 0.72 + Math.sin(pclock * 1.7) * 0.02;
      if (eyesK !== eyesTo) { eyesK = Math.min(eyesTo, eyesK + dt * 2.2); day.portalShapes.material.color.setScalar(EYES_DIM + (1 - EYES_DIM) * eyesK); }
    }
  }
  // the lantern glow (house.update rewrites it every frame while the house is done): dimmed after it
  function updateLantern(dt) {
    if (lanternDim !== lanternTo) lanternDim = Math.min(lanternTo, lanternDim + dt * 0.35);
    if (lanternDim > 0) lanternGlow.material.opacity *= 1 - 0.9 * lanternDim;
  }
  function updateLean(dt) {
    if (pipLean === pipLeanTo) return;
    pipLean = pipLean < pipLeanTo ? Math.min(pipLeanTo, pipLean + dt * 0.6) : Math.max(pipLeanTo, pipLean - dt * 0.6);
    // she sits on your left-hand side (+z, facing west): her model leans over toward you (-z = her local -x)
    pipModel().rotation.z = 0.24 * pipLean;
  }

  // =====================================================================================================
  // the day's events (from day14.js): UI, captions, Pip's reactions
  // =====================================================================================================
  const KIND_NAME = { cray: "Crayfish", berry: "Berries", fig: "Fig" };
  // Pip's sand pictures carry the clue: no words for where (B1)
  const CLUE_LINES = ["[Look! I drew where the shell is!]", "[Here's the next one. Can you read my picture?]", "[Another picture! Where could that be?]", "[The last one! Look closely...]"];
  function onDay(type, a, b) {
    switch (type) {
      case "carry": progressed(); ui.hint(keyHint("Got it! It's on your back. Bring it to the big leaf by the fire (E).", "Got it! It's on your back. Bring it to the big leaf by the fire."), 2.6); break;
      case "got": progressed(); break;
      case "berries": progressed(); ui.hint(keyHint("Berries fell down! Pick one up (E).", "Berries fell down! Pick one up."), 2.4); A("friendChirp", "happy", 0.5, 0); break;
      case "shake": progressed(); if (a === 1) ui.hint(keyHint("The branch shook! Jump again (Space)!", "The branch shook! Jump again!"), 2); break;
      case "fig": progressed(); friend.emote("happy"); break;
      case "delivered": progressed(); if (!ctx.touch) ui.setQuest(a, { done: true, text: KIND_NAME[a] + " ✓" }); bfObjective(); ui.call(KIND_NAME[a].toUpperCase(), b + "/3", "good"); break;
      case "ready": bfObjective(); A("friendChirp", "happy", 0.8, 0); cinema.caption("[That's everything! Let's eat!]", 2.2, { who: "Pip" }); break;
      case "leaf": progressed(); objective("boatLaunch", "Race leaf boats with Pip!", keyHint("launch it at the top of the creek (E)", "launch it at the top of the creek")); setHints("Carry your leaf to the top of the creek, where Pip waits, and press E.", "Pip is standing at the little stone weir at the top of the creek."); break;
      case "launch": progressed(); break;
      case "count": {
        const g = gen;
        ui.call("3", a === 2 ? "Race 2" : "Race 1", "good");
        ctx.after(0.8, () => { if (g === gen) ui.call("2", "", "good"); });
        ctx.after(1.6, () => { if (g === gen) ui.call("1", "", "good"); });
        objective("boatRace" + a, "Splash your boat along! (L)", keyHint("walk beside it · Tail Slap (L) the water behind it", "walk beside it · Slap the water behind it"));
        setHints(keyHint("Walk along the creek right behind your leaf boat and Tail Slap (L) the water to push it.", "Walk right behind your leaf boat and press Slap to push it."),
          "Stay close behind your boat (the light is on it). If it spins on a rock, slap it free!");
        break;
      }
      case "go": ui.call("GO!", "", "perfect"); A("tribeChirp", "cheer"); break;
      case "push": progressed(); R.pushes++; break;
      case "far": ui.hint("Get closer behind your boat!", 1.4); break;
      case "eddy": if (a === "you") { ui.hint(keyHint("Your boat is stuck spinning on a rock! Slap it free (L)!", "Your boat is stuck spinning! Slap it free!"), 2.6); } else { A("friendChirp", "scared", 0.5, 0.3); } break;
      case "finish": if (a === "you") A("tribeChirp", "cheer"); break;
      case "raceEnd": {
        R.races.push(b);
        if (ctx.touch) ui.setQuest("races", { text: "Races " + a + "/2", done: a >= 2 });
        else ui.setQuest("r" + a, { done: true, text: "Race " + a + ": " + (b === "you" ? "you won!" : "Pip won") });
        if (a === 1) {
          friend.emote("laugh");
          cinema.caption(b === "you" ? "[No way! Again! Again!]" : "[Hehe! By a bill! Again! Again!]", 2.6, { who: "Pip" });
          const g = gen; ctx.after(2.8, () => { if (g === gen) nextRace(); });
        } else ui.call(b === "you" ? "YOU WIN!" : "PIP WINS", "", b === "you" ? "perfect" : "good");
        break;
      }
      case "goal":
        progressed();
        if (a === "us") { ui.setQuest("goals", { text: "Goals " + b + "/3", done: b >= 3 }); ui.call("GOAL!", b + " - " + day.games.ball.them, "perfect"); R.goals = b; }
        else { ui.call("Rok scores", day.games.ball.us + " - " + b, "miss"); R.them = b; }
        break;
      case "save": ui.hint("Nib dived and saved it! Shoot to the other side!", 2); break;
      case "trip": ui.hint("Nib tripped over! Quick - shoot now!", 3); break;
      case "header": progressed(); ui.call("HEADER!", "", "good"); break;
      case "shot": progressed(); break;
      case "clue": cinema.caption(CLUE_LINES[a] || "", 2.8, { who: "Pip" }); break;
      case "found": progressed(); ui.setQuest("shells", { text: "Shells " + b + "/4", done: b >= 4 }); ui.call("SHELL!", b + "/4", "perfect"); R.shells = b; break;
      case "note": progressed(); break;
      case "miss": break;
    }
  }

  // =====================================================================================================
  // level interface
  // =====================================================================================================
  function enter() {
    hardStop();
    R.pipAwake = false; R.breakfast = 0; R.races.length = 0; R.pushes = 0; R.goals = R.them = R.shells = 0; R.dance = null; R.sat = R.slept = R.portalSeen = false; R.parts.length = 0;
    step = "intro";
    jungleBase("night", "sleep", J.spots.slice(0, 12));
  }
  function update(dt, time) {
    if (step === "boot" || step === "done") return;
    tickHints(dt);
    if (place === "grove") { friend.update(dt, time); updatePortal(dt); return; }
    if (place !== "jungle") return;
    tribe.update(dt, time); friend.update(dt, time); house.update(dt); day.update(dt);
    updateLean(dt);
    switch (step) {
      case "wake": updateWake(); break;
      case "breakfast": updateBreakfast(); break;
      case "boats": updateBoats(); break;
      case "ball": updateBall(); break;
      case "hunt": updateHunt(); break;
      case "feast": updateFeast(); break;
      case "sunset": updateSunset(); break;
      case "bed": updateBed(); break;
      case "portal": updatePortal(dt); break;
    }
    updateLantern(dt);   // after house.update / house.interior, which both write the glow
    audio.setEar(player.x, player.z, cam.yaw);
  }
  function onAction(name) {
    if (cinema.playing || !player.enabled) return false;
    if (step === "wake") { if (name === "interact" && actName === "Nuzzle") { wakePip(); return true; } return false; }
    if (step === "bed") { if (name === "interact" && actName === "Sleep") { goToSleep(); return true; } return false; }
    if (name === "interact" && actKind === "slap") return day.act("tailSlap");
    if (day.active) return day.act(name) === true;
    return false;
  }
  function exit() {
    hardStop();
    cinema.tint(null);
    A("stopAll");
    friend.reset(); friend.visible = true;
    tribe.reset(); tribeLite(false); pipShadow("full");
    day.reset();
    for (const o of [house.group, house.piles, day.group, day.spill, day.portalShapes]) if (o.parent) o.parent.remove(o);
    day.portalShapes.material.color.setScalar(1);
    house.reset();
    jungle.reset(); grove.reset();
    leaveWorld(grove); leaveWorld(jungle);
    FX("setGround", null, null);
    place = ""; step = "boot";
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
      case "wake": startWake(); break;
      case "breakfast": startBreakfast(false); break;
      case "boats": startBoats(); break;
      case "ball": startBall(); break;
      case "hunt": startHunt(); break;
      case "feast": startFeast(); break;
      case "sunset": startSunset(); break;
      case "bed": startBed(); break;
      case "portal": startPortal(); break;
      default: win();
    }
    return true;
  }
  return {
    build, enter, start, update, exit, onAction, skipTo, win, STEPS,
    state() {
      const a = day ? day.active : null;
      return {
        step, place, action: actName || "", game: a || "", gameState: a ? day.games[a].state() : null,
        pipAwake: R.pipAwake, breakfast: day ? day.games.breakfast.n : 0, races: R.races.slice(), pushes: R.pushes,
        goals: R.goals, them: R.them, shells: R.shells, dance: R.dance, sat: R.sat, slept: R.slept,
        portal: grove ? Math.round(grove.portal.k * 100) / 100 : 0, portalSeen: R.portalSeen, parts: R.parts.slice(), markers: goals.length,
      };
    },
  };
}
