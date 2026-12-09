// level18.js - AREA 2 · LEVEL 1 "ALONE IN THE FOREST" (STORY7.md, AREA2.md Part C).
// A new platypus wakes alone in a mossy hollow in a deep, wild forest. Things keep coming his way along the forest path
// (three waves, each in its own clearing), and between them he helps forest friends who then follow him: Pebble the
// otter, Sky the bluebird, a lost baby platypus, and Moss the shy one. By the stream he builds a camp - a fire and a
// first hut - and at night the BRAMBLE BOAR charges the camp. Three phases; the friends help. It runs off into the dark,
// and the friends sit round his fire: the start of a tribe.
//   beats (skipTo names): wake, critters, otter, thorns, bird, swarm, baby, camp, beast, beast2, beast3, end
// Modules (all owned by this level): ../a2forest.js (the world), ../a2forest-foes.js (critters, thorns, swarm),
// ../a2forest-beast.js (the boss), ../a2forest-friends.js (friends + traps), ../a2forest-camp.js, ../a2sound18.js.
// Every beat starts from hardStop() so skipTo() and the checkpoints set the world exactly as a playthrough would.
// Cutscenes are skippable once the level has been beaten; the final one is two chained sequences -> one win() (A10).
import { wearHero } from "../a2hero.js";
import { createA2Forest } from "../a2forest.js";
import { createForestFoes } from "../a2forest-foes.js";
import { createBeast, BEAST_HITS } from "../a2forest-beast.js";
import { createForestFriends } from "../a2forest-friends.js";
import { createForestCamp } from "../a2forest-camp.js";
import { createSound18 } from "../a2sound18.js";

export const meta = { n: 18, title: "ALONE IN THE FOREST", kicker: "AREA 2 · LEVEL 1" };

const PI = Math.PI, TAU = PI * 2;
const STEPS = ["wake", "critters", "otter", "thorns", "bird", "swarm", "baby", "camp", "beast", "beast2", "beast3", "end", "done"];
const END_TEXT = "A TRIBE HAS BEGUN.";
const END_SUB = "AREA 2 · LEVEL 1 COMPLETE";
const CD = { sting: 0.42, slap: 0.75 };
const SWARM_SECS = 60;
const WAVES = {
  critters: {
    cl: "a", time: "day", title: "CRITTERS", music: 0.55,
    rounds: [[["beetle", 4]], [["crab", 3], ["beetle", 2]], [["boar", 1], ["beetle", 2]]],
    obj: "Fight off the forest critters!",
    hints: ["Watch the ground: a RED shape means it is about to bite. Step out of it, then Sting (J) or Slap (L)!",
      "The boar paws the ground, then CHARGES down the red lane. Step aside: it crashes into the rocks and sees stars. Hit it then!"],
  },
  thorns: {
    cl: "b", time: "afternoon", title: "THORNS", music: 0.75,
    rounds: [[["thornling", 3]], [["thornling", 3], ["bramble", 1]], [["bramble", 2], ["thornling", 2]]],
    obj: "Break the thorn creatures apart!",
    hints: ["A red circle on the ground = something is growing there. Step off it! Then Sting (J) or Slap (L) them apart.",
      "Big brambles slam all around themselves. Back away from the red circle, then strike right after the slam."],
  },
};

export function createLevel(ctx) {
  const { THREE, player, platypus, cam, ui, cinema } = ctx;
  const audio = ctx.audio, fx = ctx.fx, music = ctx.music, ab = ctx.abilities;
  function A(name, a, b, c, d) { const f = audio[name]; return typeof f === "function" ? f.call(audio, a, b, c, d) : undefined; }
  function FX(name, a, b, c, d, e, g) { const f = fx[name]; return typeof f === "function" ? f.call(fx, a, b, c, d, e, g) : undefined; }
  function M(name, a, b) { const f = music && music[name]; return typeof f === "function" ? f.call(music, a, b) : undefined; }
  function SN(name, a, b) { const f = snd && snd[name]; return typeof f === "function" ? f.call(snd, a, b) : undefined; }
  function F(v) { const a = ctx.camera.aspect || 1.78; if (a >= 1.3) return v; return Math.min(80, (2 * Math.atan((Math.tan((v * PI) / 360) * 1.3) / a) * 180) / PI); }
  const seen = () => ctx.progress.isBeaten(meta.n);

  let forest = null, foes = null, beast = null, friends = null, camp = null, snd = null, W = null;
  let step = "boot", sub = "", gen = 0, undoHero = null;
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
  const tm = new THREE.Matrix4(), tq = new THREE.Quaternion(), ts = new THREE.Vector3();
  const beds = [], myCols = [], goals = [];
  const cd = { sting: 0, slap: 0 };
  let actName = null, actKind = "", objKey = "", hints = null, hintT = 0, hintLv = 0, hurtN = 0, clankT = 0;
  let wave = null, waveName = "", round = 0, roundT = 0, roundWait = -1, swarmT = 0, swarmSpawnT = 0, fire = null, carryBerries = false, finishing = false;
  const R = { freed: [], waves: [], boss: [], sticks: 0, leaves: 0, hits: 0, hurt: 0, swarmCalmed: 0, ending: [] };

  const later = (s, fn) => { const g = gen; ctx.after(s, () => { if (g === gen) fn(); }); };
  const keyHint = (keys, touch) => (ctx.touch ? touch : keys);
  const near = (p, r) => Math.hypot(player.x - p.x, player.z - p.z) <= r;
  function gy(x, z) { const w = ctx.world; if (!w) return 0; const h = w.heightAt(x, z), wa = w.waterAt ? w.waterAt(x, z) - 0.1 : -1e9; return h > wa ? h : wa; }
  function setGoals(list, hex) {
    const col = hex === undefined ? 0xffe08a : hex;
    while (goals.length > list.length) goals.pop().remove();
    for (let i = 0; i < list.length; i++) {
      const t = list[i], y = t.y !== undefined ? t.y : gy(t.x, t.z);
      if (goals[i]) goals[i].set(t.x, y, t.z); else goals.push(FX("beacon", t.x, y, t.z, col));
    }
  }
  const ONE = [{ x: 0, z: 0, y: undefined }];
  let goalHex = -1;
  function setGoal(x, z, hex) { ONE[0].x = x; ONE[0].z = z; ONE[0].y = undefined; if (hex !== goalHex) { clearGoal(); goalHex = hex; } setGoals(ONE, hex); }
  function clearGoal() { while (goals.length) goals.pop().remove(); goalHex = -1; }
  function setAct(label, key, kind) { actKind = label ? kind || "e" : ""; if (label !== actName) { actName = label; ui.setAction(label, key || "E"); } }
  const KEYS_RE = / ?\((?:E|Space|R|J|L)\)/g;
  const forTouch = (s) => (ctx.touch && typeof s === "string" ? s.replace(KEYS_RE, "").replace(/\bSpace\b/g, "Jump") : s);
  function objective(key, text, keys) { if (key !== objKey) { objKey = key; ui.setObjective(text, forTouch(keys || "")); } }
  function setHints(a, b) { a = forTouch(a); b = forTouch(b); hints = a ? [a, b || a] : null; hintT = 0; hintLv = 0; }
  function progressed() { hintT = 0; hintLv = 0; }
  function tickHints(dt) {
    if (!hints || !player.enabled || cinema.playing) return;
    hintT += dt;
    if (hintLv === 0 && hintT > 20) { hintLv = 1; ui.hint(hints[0], 4.5); }
    else if (hintLv === 1 && hintT > 42) { ui.hint(hints[1], 6); hintT = 20; }
  }
  function bed(h) { if (h && h.stop) beds.push(h); return h; }
  function stopBeds() { for (let i = 0; i < beds.length; i++) beds[i].stop(); beds.length = 0; }
  function clearCols() { for (const c of myCols) { const i = ctx.colliders.indexOf(c); if (i >= 0) ctx.colliders.splice(i, 1); } myCols.length = 0; }
  function addCol(c) { myCols.push(c); ctx.colliders.push(c); return c; }
  function save(name) { ctx.saveSpot(name); }
  function go(x, z, yaw) {
    player.teleport(x, z, yaw);
    cam.yaw = yaw || 0;
    const a = yaw || 0;
    ctx.camera.position.set(x - Math.sin(a) * 3.4, player.y + 1.7, z - Math.cos(a) * 3.4);
    ctx.camera.lookAt(x, player.y + 0.4, z);
    ctx.camera.updateMatrixWorld();
    friends.trailReset();
  }
  // the friends wait out a fight at the edge of the clearing, off to the sides of the way in (out of the camera line)
  function waitAtEdge(cl) {
    let k = 0;
    const a0 = Math.atan2(W.pathX(cl.z - cl.r) - cl.x, -cl.r);
    for (const a of friends.all) {
      if (!a.joined) continue;
      const ang = a0 + (k % 2 ? 1 : -1) * (1.0 + (k >> 1) * 0.35), r = cl.r - 1.3, x = cl.x + Math.sin(ang) * r, z = cl.z + Math.cos(ang) * r;
      friends.setMode(a, a === friends.bird ? "perch" : "goto", { x, z, y: gy(x, z) + 1.4, yaw: ang + PI });
      k++;
    }
  }
  const entryOf = (cl, out) => { const z = cl.z - cl.r + Math.min(6.5, cl.r * 0.55); out.x = W.pathX(z); out.z = z; out.yaw = Math.atan2(cl.x - out.x, cl.z - z); return out; };
  const exitOf = (cl, out) => { const z = cl.z + cl.r - 1.6; out.x = W.pathX(z); out.z = z; out.yaw = 0; return out; };
  const tmpP = { x: 0, z: 0, yaw: 0 };

  function build() {
    snd = ctx.shared("sound18", () => createSound18(ctx));
    forest = ctx.shared("a2forest", () => createA2Forest(ctx));
    W = forest;
    foes = ctx.shared("a2foes", () => createForestFoes(ctx, forest, snd));
    beast = ctx.shared("a2beast", () => createBeast(ctx, forest, foes, snd));
    friends = ctx.shared("a2friends", () => createForestFriends(ctx, forest));
    camp = ctx.shared("a2camp", () => createForestCamp(ctx, forest));
    for (const g of [foes.group, beast.group, friends.group, camp.group]) if (g.parent !== forest.group) forest.group.add(g);
    if (ctx.debug) ctx.debug.level18 = { forest, foes, beast, friends, camp, snd, R, get step() { return step; }, get sub() { return sub; } };
  }

  // =====================================================================================================
  // stopping everything (soft: keep the picture - a seamless beat change while walking)
  // =====================================================================================================
  function hardStop(soft) {
    gen++;
    if (!soft) { cinema.reset(); cinema.fade("black", 0); cinema.tint(null); }
    ctx.clearTimers();
    ctx.setTimeScale(1, 0);
    ui.clearSpeech();
    if (!soft) ui.showHud(false);
    ui.setObjective(null); objKey = "";
    ui.setAction(null); actName = null; actKind = "";
    ui.boss.hide(); ui.setPing(null); ui.setQuests(null);
    if (ui.setWave) ui.setWave(null);
    if (ui.setCountdown) ui.setCountdown(null);
    ctx.setSpeaker(null);
    clearGoal(); setHints(null); clearCols();
    if (!soft) stopBeds();
    ab.cancel();
    ab.scream.disable();
    ab.buttons({});
    ctx.health.disable(); ctx.health.onHurt = null; ctx.health.onDeath = null;
    ctx.checkpoint.clear();
    if (foes) { foes.clear(); foes.frozen = false; foes.onEvent = null; }
    if (beast) { beast.reset(); beast.onEvent = null; }
    if (forest) forest.setGate(null, false);
    if (!soft) { FX("lightShafts", null); FX("mistCards", null); FX("fireflies", false); }
    if (!soft && fire) { fire.remove(); fire = null; }
    if (camp) camp.handBerries.count = 0;
    carryBerries = false;
    wave = null; waveName = ""; round = 0; roundWait = -1;
    platypus.reset(); platypus.pose(null); platypus.setEyes(null);
    if (!soft) {
      player.scripted = false; player.hidden = false; player.enabled = false; player.carrying = false;
      player.lock = 0; player.face = null; player.canJump = true; player.kx = player.kz = 0; player.invuln = 0;
      player.stop();
    }
    player.maxSpeed = 3.4;
    cam.wantDist = 3.9; cam.pitch = 0.42;
    cd.sting = cd.slap = 0;
    hurtN = 0;
  }

  // =====================================================================================================
  // the world, the time of day, the friends, the kit
  // =====================================================================================================
  function groundWater(x, z) { const w = forest.waterAt(x, z); return w > -1e6 ? w : null; }
  function base(time, blend) {
    if (ctx.world !== forest) {
      forest.reset();
      forest.setTime(time, 0);
      ctx.setWorld(forest);
      FX("setGround", forest.heightAt, groundWater);
    } else forest.setTime(time, blend || 0);
  }
  function ambience(time) {
    stopBeds();
    if (time === "night" || time === "dusk") { bed(A("forestNight", 0.6)); if (time === "night") bed(A("cricketNight", 0.4)); }
    else bed(A("morningBirds", time === "afternoon" ? 0.4 : 0.6));
  }
  function shaftsAt(cl, on) {
    if (!on) { FX("lightShafts", null); return; }
    const list = [];
    for (let i = 0; i < 6; i++) { const a = i * 1.07 + 0.4, r = cl.r * (0.35 + (i % 3) * 0.22), x = cl.x + Math.sin(a) * r, z = cl.z + Math.cos(a) * r; list.push({ x, y: forest.heightAt(x, z), z, yaw: 0.6, w: 1.6 + (i % 2) * 0.9, h: 13, tilt: 0.32 }); }
    FX("lightShafts", list, forest.day > 0.95 ? 0xfff2c8 : 0xffd8a0, 0.55);
  }
  function mistAt(cl) {
    const list = [];
    for (let i = 0; i < 5; i++) { const a = i * 1.3; list.push({ x: cl.x + Math.sin(a) * (cl.r + 4), y: forest.heightAt(cl.x, cl.z) + 1.1, z: cl.z + Math.cos(a) * (cl.r + 4), w: 14, h: 3 }); }
    FX("mistCards", list, forest.day > 0.3 ? 0xd8c0b0 : 0x8090b8, 0.22);
  }
  // the friends already met by this beat: 0 none, 1 otter, 2 + bird, 3 + baby, 4 + the shy one
  function friendsUpTo(n, x, z, yaw) {
    friends.reset();
    const order = [friends.otter, friends.bird, friends.baby, friends.shy];
    for (let i = 0; i < n; i++) {
      const a = order[i], b = yaw + PI + (i - 1.5) * 0.4, d = 1.2 + i * 0.6;
      friends.place(a, x + Math.sin(b) * d, z + Math.cos(b) * d, yaw);
      friends.setMode(a, "follow");
      if (a === friends.bird) a.y = gy(x, z) + 1.3;
    }
    friends.log.gone = n >= 1; if (n >= 1) friends.log.roll = 3;
    if (n >= 2) { for (const k of friends.KNOTS) k.cut = true; friends.cageK = 0; }
    if (n >= 3) friends.stumpOn = true;
  }
  // the fight kit: hearts, sting / slap / scream, the hurt hints
  function fightKit(maxHearts) {
    ab.buttons({ sting: true, slap: true });
    const tries = ctx.checkpoint.tries || 0;
    ctx.health.enable({ max: (maxHearts || 5) + (tries >= 3 ? 2 : 0), hearts: true, regen: 0.12, regenDelay: 7, label: "Hearts" });
    ctx.health.onHurt = () => {
      hurtN++; R.hurt++;
      if ((hurtN === 2 || hurtN === 6) && hints) ui.hint(hints[hurtN === 2 ? 0 : 1], 4.5);
    };
    screamKit();
  }
  function screamKit() {
    ab.scream.enable({ chargeTime: 0.8, minCharge: 0.2, cooldown: 4, tap: true });
    ab.scream.onStart = () => { if (platypus.screamCharge) platypus.screamCharge(0.02); };
    ab.scream.onCharge = (f) => { if (platypus.screamCharge) platypus.screamCharge(f); };
    ab.scream.onCancel = ab.scream.onFizzle = () => { if (platypus.screamCharge) platypus.screamCharge(0); };
    ab.scream.onRelease = onScream;
  }
  function freePlay() { player.enabled = true; ui.showHud(true); }
  function play(state, intensity) { M("play", state, { at: "bar", intensity: intensity === undefined ? 0.5 : intensity }); }

  // =====================================================================================================
  // the opening: title, then WAKE
  // =====================================================================================================
  function start() {
    const g = gen;
    cinema.titleCard({ kicker: meta.kicker, title: meta.title }, () => { if (g === gen) startWake(true); });
  }
  function startWake(story) {
    hardStop();
    base("morning");
    step = "wake"; sub = "hollow"; save("wake");
    const H = W.HOLLOW;
    go(H.x, H.z, 0.15);
    friendsUpTo(0, H.x, H.z, 0);
    friends.stumpOn = true;
    ambience("morning");
    shaftsAt(W.P.hollow, true);
    play("wildwood", 0.2);
    const g = gen;
    if (!story) { cinema.fade("clear", 0.6); beginWake(); return; }
    platypus.sleep(true);
    platypus.billTip.getWorldPosition(v1); v1.y += 0.1;
    v2.set(v1.x + 0.8, v1.y + 5, v1.z + 2.5);
    player.hidden = true;
    cinema.eye.shut("day");
    const y = gy(H.x, H.z);
    cinema.play([
      { shot: { pos: v1.clone(), look: v2.clone(), fov: F(64), dur: 0 } },
      { fade: "clear", dur: 0.6 },
      { eye: "open", duration: 4.2, blinks: 2, tint: "day" },
      { caption: "Leaves. Light. A forest - deep, green and very old.", dur: 3, narr: true },
      { call: () => { player.hidden = false; } },
      { shot: { pos: [H.x + 2.6, y + 2.4, H.z + 2.8], look: [H.x, y + 0.2, H.z], fov: F(44), to: { pos: [H.x + 1.6, y + 1.1, H.z + 2.2] }, dur: 6, ease: "inOut" }, hold: false },
      { call: () => { platypus.sleep(false); if (platypus.wakeStretch) platypus.wakeStretch(); A("yawn"); } },
      { caption: "A small, sooty platypus wakes up in a mossy hollow.", dur: 3, narr: true },
      { shot: { pos: [H.x - 3, y + 5.5, H.z - 4], look: [H.x + 1, y + 1.5, H.z + 8], fov: F(56), to: { pos: [H.x - 1.5, y + 3, H.z - 3] }, dur: 6, ease: "inOut" }, hold: false },
      { caption: "He doesn't know this place. Nobody is here. Nobody at all.", dur: 3.4, narr: true },
      { call: () => { A("owl"); } },
      { caption: "Something rustles further down the path...", dur: 2.6, narr: true },
    ], { skippable: seen(), onSkip: () => { player.hidden = false; platypus.sleep(false); cinema.eye.clear(); }, onDone: () => { if (g === gen) beginWake(); } });
  }
  function beginWake() {
    step = "wake"; sub = "walk";
    player.hidden = false; platypus.sleep(false);
    fightKit(5);
    freePlay();
    objective("wake", "Follow the forest path", keyHint("WASD move · Space jump · J sting · L slap · R scream", "stick to move · Jump · Sting · Slap · Scream"));
    setHints("Walk along the brown dirt path. The glowing light shows where to go.", "Keep following the path north, toward the light.");
    later(1.2, () => ui.hint(keyHint("You know the moves: J sting with your spurs, L slap with your tail, R scream!", "You know the moves: Sting, Slap and Scream!"), 4));
  }
  function updateWalk(targetCl, onArrive, inset) {
    if (cinema.playing) return;
    entryOf(targetCl, tmpP);
    const d = Math.hypot(player.x - targetCl.x, player.z - targetCl.z);
    // the marker leads along the path: a point 8 m ahead of you, or the clearing itself when close
    if (d < targetCl.r + 10) setGoal(targetCl.x, targetCl.z, 0xffe08a);
    else { const z = Math.min(tmpP.z, player.z + 9); setGoal(W.pathX(z), z, 0xffe08a); }
    if (d < targetCl.r - (inset || 2.2)) onArrive();
  }

  // =====================================================================================================
  // the WAVES (critters, thorns): three rounds each in a clearing, hedges over the path, hearts + checkpoint
  // =====================================================================================================
  function startWave(name, story) {
    const Wv = WAVES[name], cl = W.P[Wv.cl];
    hardStop(story);
    base(Wv.time, story ? 5 : 0);
    step = name; sub = "fight"; save(name);
    wave = Wv; waveName = name; round = 0; roundWait = -1;
    const nFr = name === "critters" ? 0 : 1;
    if (!story) {
      entryOf(cl, tmpP); go(tmpP.x, tmpP.z, tmpP.yaw);
      friendsUpTo(nFr, tmpP.x, tmpP.z, tmpP.yaw);
      ambience(Wv.time); cinema.fade("clear", 0.5);
    } else cam.yaw = Math.atan2(cl.x - player.x, cl.z - player.z);   // look INTO the clearing, away from the hedge
    shaftsAt(cl, true);
    waveKit(name);
    entryOf(cl, tmpP);
    ctx.checkpoint.set(name, { x: tmpP.x, z: tmpP.z, yaw: tmpP.yaw, label: Wv.title, silent: true, restore: () => { restartWave(name); return true; } });
    play("combat", Wv.music);
    SN("waveStart");
    ui.banner(Wv.title, "Something is coming out of the " + (name === "thorns" ? "ground" : "leaves") + "!", 2.4);
    spawnRound();
    freePlay();
  }
  function waveKit(name) {
    const Wv = WAVES[name], cl = W.P[Wv.cl];
    forest.setGate(Wv.cl, true);
    foes.arena.x = cl.x; foes.arena.z = cl.z; foes.arena.r = cl.r - 0.4;
    foes.tokens = name === "thorns" ? 3 : 2;
    foes.onEvent = onFoe;
    fightKit(5);
    setHints(Wv.hints[0], Wv.hints[1]);
    // the friends wait at the edge, out of the way
    entryOf(cl, tmpP);
    waitAtEdge(cl);
  }
  function restartWave(name) {
    gen++; ctx.clearTimers();
    foes.clear();
    round = 0; roundWait = -1;
    waveKit(name);
    spawnRound();
  }
  function spawnRound() {
    const cl = W.P[wave.cl], defs = wave.rounds[round];
    let delay = 0;
    for (const [kind, n] of defs) {
      for (let i = 0; i < n; i++) {
        let x = 0, z = 0;
        for (let tries = 0; tries < 12; tries++) {
          if (kind === "thornling" || kind === "bramble") {
            const a = Math.random() * TAU, r = 2.6 + Math.random() * 2.4;
            x = player.x + Math.sin(a) * r; z = player.z + Math.cos(a) * r;
          } else {
            const away = Math.atan2(cl.x - player.x, cl.z - player.z) + (Math.random() - 0.5) * 2.2;
            x = cl.x + Math.sin(away) * (cl.r - 1.6); z = cl.z + Math.cos(away) * (cl.r - 1.6);
          }
          if (Math.hypot(x - cl.x, z - cl.z) < cl.r - 1.2 && Math.hypot(x - player.x, z - player.z) > 2.2) break;
        }
        foes.spawn(kind, x, z, { delay });
        delay += kind === "boar" ? 0 : 0.45;
      }
    }
    if (ui.setWave) ui.setWave(wave.title + "  " + (round + 1) + " / " + wave.rounds.length);
    objective(waveName + round, wave.obj + " (" + (round + 1) + "/" + wave.rounds.length + ")", keyHint("J sting · L slap · R scream · step out of the red", "Sting · Slap · Scream · step out of the red"));
    if (round === 2 && waveName === "critters") later(1.2, () => { ui.call("THE BOAR!", "it charges down the red lane", "miss"); });
  }
  function updateWave(dt) {
    if (!wave || cinema.playing) return;
    fightMarker();
    if (roundWait >= 0) {
      roundWait -= dt;
      if (roundWait < 0) { round++; spawnRound(); }
      return;
    }
    if (foes.alive() === 0) {
      progressed();
      if (round + 1 < wave.rounds.length) {
        roundWait = 1.6;
        ui.call("ROUND " + (round + 2), "", "good");
        ctx.health.heal(1);
        M("stinger", "checkpoint");
      } else waveDone();
    }
  }
  function fightMarker() {
    let best = null, bd = 1e9;
    for (const e of foes.list) {
      if (!e.alive || e.st === "away") continue;
      const d = Math.hypot(e.x - player.x, e.z - player.z) - (e.st === "crash" || e.st === "rec" || e.st === "stun" ? 50 : 0);
      if (d < bd) { bd = d; best = e; }
    }
    if (best) {
      const open = best.st === "crash" || best.st === "stun" || (best.kind === "firefly" && best.st === "rec");
      setGoal(best.x, best.z, open ? 0xffb040 : 0xff5a3a);
      ui.setPing(ctx.bearing(best.x, best.z), open ? 0.9 : 0.5, open ? "goal" : "danger");
    } else if (step === "swarm") { const c = W.P.c; setGoal(c.x, c.z, 0xffe08a); ui.setPing(null); }
    else { ui.setPing(null); }
  }
  function waveDone() {
    const name = waveName;
    R.waves.push(name);
    wave = null; roundWait = -1;
    forest.setGate(null, false);
    ui.objectiveDone(); if (ui.setWave) ui.setWave(null);
    ui.setPing(null); clearGoal();
    SN("waveClear"); M("stinger", "victory");
    ctx.health.heal(5);
    ui.banner(name === "critters" ? "THE CRITTERS RAN OFF" : "THE THORNS ARE GONE", "", 2.2);
    for (const a of friends.all) if (a.joined) { friends.setMode(a, "follow"); friends.emote(a, "cheer"); }
    later(2.4, () => { if (name === "critters") startOtter(true); else startBird(true); });
  }
  function onFoe(type, e) {
    if (type === "hit") { progressed(); R.hits++; }
    else if (type === "ko") {
      progressed();
      if (e.kind === "firefly") { R.swarmCalmed++; }
      else if (e.kind === "boar") ui.call("BOAR DOWN!", "", "perfect");
    } else if (type === "crash" && e.kind === "boar") { ui.call("IT'S STUCK!", "hit it now!", "good"); }
  }

  // =====================================================================================================
  // OTTER - pinned under a log by the stream: Tail Slap the log 3 times
  // =====================================================================================================
  function startOtter(story) {
    hardStop(story);
    base("day", story ? 4 : 0);
    step = "otter"; sub = "free"; save("otter");
    if (!story) {
      const z = W.P.otter.z - 9; go(W.pathX(z), z, 0.3);
      friendsUpTo(0, player.x, player.z, 0.3);
      ambience("day"); cinema.fade("clear", 0.5);
    }
    shaftsAt(W.P.otter, true);
    const L = friends.LOG;
    friends.place(friends.otter, L.x - 0.15, L.z - 0.75, PI * 0.75);
    friends.setMode(friends.otter, "trapped");
    friends.log.hits = 0; friends.log.roll = 0; friends.log.gone = false;
    screamKit(); ab.buttons({ sting: true, slap: true });
    play("wildwood", 0.45);
    freePlay();
    objective("otter", "Someone is squeaking by the stream...", "follow the light");
    setHints("Follow the light to the stream. Someone is stuck under a fallen log!", keyHint("Stand next to the log and press L to Tail Slap it.", "Stand next to the log and press Slap."));
    later(1.0, () => { SN("otterChirp"); cinema.caption("*squeak! squeak!*", 2, { who: "???" }); });
  }
  function updateOtter() {
    if (cinema.playing) return;
    const L = friends.LOG;
    if (sub === "free") {
      setGoal(L.x, L.z, 0xffe08a);
      const close = near(L, 2.6);
      setAct(close ? "Tail Slap the log" : null, "L", "slap");
      if (close) objective("otterLog", "Free the otter: Tail Slap the log " + friends.log.hits + "/3", keyHint("press L next to the log", "press Slap next to the log"));
      if ((ctx.time.now % 4) < 0.02) SN("otterChirp");
    } else if (sub === "walk") updateWalk(W.P.b, () => startWave("thorns", true), 6.5);
  }
  function logHit() {
    friends.log.hits++; progressed();
    friends.log.roll = friends.log.hits;
    A("placeLog"); FX("dust", friends.LOG.x, gy(friends.LOG.x, friends.LOG.z), friends.LOG.z, 0.6);
    cinema.shake(0.02, 0.2);
    SN("otterChirp");
    ui.call("THUMP!", friends.log.hits + "/3", "good");
    if (friends.log.hits >= 3) freeOtter();
  }
  function freeOtter() {
    setAct(null); clearGoal(); ui.objectiveDone();
    player.enabled = false;
    R.freed.push("otter");
    friends.log.gone = true;
    const g = gen, o = friends.otter, y = gy(o.x, o.z);
    cinema.play([
      { shot: { pos: [o.x + 2.2, y + 1.3, o.z - 1.6], look: [o.x, y + 0.3, o.z], fov: F(42), to: { pos: [o.x + 1.6, y + 1.0, o.z - 1.2] }, dur: 5, ease: "inOut" }, hold: false },
      { call: () => { friends.log.roll = 3.2; friends.setMode(o, "goto", { x: player.x + 0.8, z: player.z + 0.4, yaw: Math.atan2(player.x - o.x, player.z - o.z) }); } },
      { wait: 1.2 },
      { call: () => { SN("otterChirp"); friends.emote(o, "cheer"); FX("hearts", v1.set(o.x, y + 0.6, o.z), 4); SN("friendJoin"); } },
      { caption: "An otter! She shakes the mud off her tail and squeaks a thank-you.", dur: 3, narr: true },
      { call: () => { ui.banner("A FRIEND", "Pebble the otter follows you now", 2.6); } },
      { wait: 1.2 },
    ], { skippable: seen(), onSkip: () => { friends.log.roll = 3.2; }, onDone: () => { if (g === gen) otterJoined(); } });
  }
  function otterJoined() {
    sub = "walk";
    friends.setMode(friends.otter, "follow");
    freePlay();
    objective("toB", "Follow the path deeper into the forest", "Pebble follows you");
    setHints("Keep following the dirt path north. The glowing light shows the way.", "Walk on along the path - Pebble will keep up.");
  }

  // =====================================================================================================
  // BIRD - caught in a thorn cage held by 3 vines: Sting each glowing knot
  // =====================================================================================================
  function startBird(story) {
    hardStop(story);
    base("afternoon", story ? 4 : 0);
    step = "bird"; sub = "free"; save("bird");
    if (!story) {
      const z = W.P.bird.z - 9; go(W.pathX(z), z, -0.2);
      friendsUpTo(1, player.x, player.z, 0);
      ambience("afternoon"); cinema.fade("clear", 0.5);
    }
    shaftsAt(W.P.bird, true);
    const C = friends.CAGE;
    friends.place(friends.bird, C.x, C.z, 0.5);
    friends.setMode(friends.bird, "trapped");
    for (const k of friends.KNOTS) k.cut = false;
    friends.cageK = 1;
    screamKit(); ab.buttons({ sting: true, slap: true });
    play("wildwood", 0.55);
    freePlay();
    objective("bird", "Something is fluttering in the thorns...", "follow the light");
    setHints(keyHint("A bird is caught in a cage of thorns! Sting (J) each of the 3 glowing knots.", "A bird is caught in a cage of thorns! Sting each of the 3 glowing knots."), "Walk right up to a glowing orange knot at the bottom of the cage and Sting it.");
    later(1.0, () => { SN("birdTweet"); cinema.caption("*tweet! tweet-tweet!*", 2, { who: "???" }); });
  }
  const knotGoals = [];
  function updateBird() {
    if (cinema.playing) return;
    if (sub === "free") {
      knotGoals.length = 0;
      for (const k of friends.KNOTS) if (!k.cut) knotGoals.push(k);
      const C = friends.CAGE, close = near(C, 3.2);
      if (close) { setGoals(knotGoals, 0xffa040); goalHex = 0xffa040; } else setGoal(C.x, C.z, 0xffe08a);
      const k = nearestKnot(1.5);
      setAct(k ? "Sting the knot" : null, "J", "sting");
      if (close) objective("birdKnots", "Free the bird: Sting the glowing knots " + (3 - knotGoals.length) + "/3", keyHint("press J next to a knot", "press Sting next to a knot"));
      if ((ctx.time.now % 3.5) < 0.02) SN("birdTweet");
    } else if (sub === "walk") updateWalk(W.P.c, () => startSwarm(true), 6.5);
  }
  function nearestKnot(r) {
    let best = null, bd = r;
    for (const k of friends.KNOTS) { if (k.cut) continue; const d = Math.hypot(k.x - player.x, k.z - player.z); if (d < bd) { bd = d; best = k; } }
    return best;
  }
  function cutKnot(k) {
    k.cut = true; progressed();
    SN("thornScratch"); A("vines");
    FX("sparkle", v1.set(k.x, gy(k.x, k.z) + 0.45, k.z), 0xffa060, 10);
    FX("leaves", k.x, gy(k.x, k.z) + 0.4, k.z, 6, 0x4e6a2c);
    const n = friends.KNOTS.filter((q) => q.cut).length;
    ui.call("SNAP!", n + "/3", "good");
    if (n >= 3) freeBird();
  }
  function freeBird() {
    setAct(null); clearGoal(); ui.objectiveDone();
    player.enabled = false;
    R.freed.push("bird");
    const g = gen, C = friends.CAGE, y = gy(C.x, C.z), b = friends.bird;
    cinema.play([
      { shot: { pos: [C.x + 2.6, y + 1.5, C.z - 2.2], look: [C.x, y + 0.8, C.z], fov: F(44), to: { pos: [C.x + 2.0, y + 2.4, C.z - 1.6], look: [C.x, y + 1.6, C.z] }, dur: 5, ease: "inOut" }, hold: false },
      { call: () => { friends.cageK = 0.99; A("vines"); } },
      { wait: 0.8 },
      { call: () => { friends.setMode(b, "perch", { x: C.x, z: C.z, y: y + 2.4, yaw: 0 }); SN("birdTweet"); } },
      { wait: 1.2 },
      { call: () => { friends.setMode(b, "follow"); FX("hearts", v1.set(player.x, player.y + 1.4, player.z), 4); SN("friendJoin"); } },
      { caption: "A bluebird! It shakes out its feathers and lands on your shoulder... nearly.", dur: 3.2, narr: true },
      { call: () => { ui.banner("A FRIEND", "Sky the bluebird follows you now", 2.6); } },
      { wait: 1 },
    ], { skippable: seen(), onSkip: () => { friends.cageK = 0; friends.setMode(b, "follow"); }, onDone: () => { if (g === gen) birdJoined(); } });
  }
  function birdJoined() {
    sub = "walk";
    friends.setMode(friends.bird, "follow");
    freePlay();
    objective("toC", "Follow the path - the sun is going down", "your friends follow you");
    setHints("Keep following the path north before it gets dark.", "The glowing light shows the way along the path.");
  }

  // =====================================================================================================
  // SWARM - dusk turns to night: mean fireflies + bats. Survive until the moon is up.
  // =====================================================================================================
  function startSwarm(story) {
    const cl = W.P.c;
    hardStop(story);
    base("dusk", story ? 4 : 0);
    step = "swarm"; sub = "fight"; save("swarm");
    if (!story) {
      entryOf(cl, tmpP); go(tmpP.x, tmpP.z, tmpP.yaw);
      friendsUpTo(2, tmpP.x, tmpP.z, tmpP.yaw);
      ambience("dusk"); cinema.fade("clear", 0.5);
    } else cam.yaw = Math.atan2(cl.x - player.x, cl.z - player.z);   // look INTO the clearing, away from the hedge
    FX("lightShafts", null);
    mistAt(cl);
    swarmKit();
    entryOf(cl, tmpP);
    ctx.checkpoint.set("swarm", { x: tmpP.x, z: tmpP.z, yaw: tmpP.yaw, label: "THE SWARM", silent: true, restore: () => { gen++; ctx.clearTimers(); foes.clear(); forest.setTime("dusk", 0); swarmKit(); return true; } });
    SN("waveStart");
    ui.banner("THE NIGHT SWARM", "Hold on until the moon comes up!", 2.6);
    freePlay();
  }
  function swarmKit() {
    const cl = W.P.c;
    forest.setGate("c", true);
    foes.arena.x = cl.x; foes.arena.z = cl.z; foes.arena.r = cl.r - 0.4;
    foes.flyTokens = 1;
    foes.onEvent = onFoe;
    fightKit(5);
    swarmT = SWARM_SECS; swarmSpawnT = 0;
    forest.setTime("night", SWARM_SECS);
    entryOf(cl, tmpP);
    waitAtEdge(cl);
    for (let i = 0; i < 5; i++) { const a = i * 1.26; foes.spawn("firefly", player.x + Math.sin(a) * 6, player.z + Math.cos(a) * 6, { delay: i * 0.3 }); }
    stopBeds(); bed(SN("swarmBed", 0.8)); bed(A("forestNight", 0.5));
    play("chase", 0.6);
    objective("swarm", "Survive the night swarm until the moon is up!", keyHint("step out of the lines · J sting the low ones · Space jump the bats · R scream", "step out of the lines · Sting the low ones · Jump the bats · Scream"));
    setHints("Fireflies glow, then dive along a line: step aside, then Sting them while they hover low!", "Bats swoop low along the purple lane: JUMP (Space) as they pass! Scream (R) scares everything near you.");
  }
  function updateSwarm(dt) {
    if (sub !== "fight" || cinema.playing) return;
    swarmT -= dt;
    const el = SWARM_SECS - swarmT;
    if (ui.setCountdown) ui.setCountdown(Math.max(0, swarmT), "MOONRISE");
    foes.flyTokens = el > 30 ? 2 : 1;
    swarmSpawnT -= dt;
    if (swarmSpawnT <= 0) {
      swarmSpawnT = 1.1;
      const want = Math.min(9, 5 + Math.floor(el / 10));
      if (foes.count("firefly") < want) { const a = Math.random() * TAU; foes.spawn("firefly", player.x + Math.sin(a) * 7, player.z + Math.cos(a) * 7); }
      const bats = el > 34 ? 2 : el > 12 ? 1 : 0;
      if (foes.count("bat") < bats) foes.spawn("bat", player.x, player.z, { delay: 0.5 });
    }
    fightMarker();
    if (swarmT <= 0) swarmDone();
  }
  function swarmDone() {
    sub = "done";
    R.waves.push("swarm");
    if (ui.setCountdown) ui.setCountdown(null);
    foes.calmAll();
    forest.setGate(null, false);
    forest.setTime("night", 0.5);
    stopBeds(); bed(A("forestNight", 0.5)); bed(A("cricketNight", 0.4));
    SN("moonRise"); M("stinger", "victory");
    ui.objectiveDone(); clearGoal(); ui.setPing(null);
    ctx.health.heal(5);
    FX("fireflies", true, player.x, player.z, 16, 36);
    player.enabled = false;
    const g = gen, y = gy(player.x, player.z);
    cinema.play([
      { shot: { pos: [player.x + 3, y + 1.4, player.z - 3], look: [player.x - 6, y + 9, player.z + 10], fov: F(56), to: { pos: [player.x + 2.4, y + 1.2, player.z - 2.4] }, dur: 6, ease: "inOut" }, hold: false },
      { caption: "The moon comes up over the trees.", dur: 2.6, narr: true },
      { caption: "The fireflies remember they are fireflies, and glow green again.", dur: 3.2, narr: true },
    ], { skippable: seen(), onDone: () => { if (g === gen) startBaby(true); } });
  }

  // =====================================================================================================
  // BABY - night: someone is crying in a hollow stump. Comfort the lost baby platypus.
  // =====================================================================================================
  function startBaby(story) {
    hardStop(story);
    base("night");
    step = "baby"; sub = "find"; save("baby");
    if (!story) {
      exitOf(W.P.c, tmpP); go(tmpP.x, tmpP.z, 0);
      friendsUpTo(2, tmpP.x, tmpP.z, 0);
      stopBeds(); bed(A("forestNight", 0.5)); bed(A("cricketNight", 0.4));
      cinema.fade("clear", 0.5);
      FX("fireflies", true, player.x, player.z + 8, 18, 36);
    }
    for (const a of friends.all) if (a.joined) friends.setMode(a, "follow");
    mistAt(W.P.baby);
    const S = friends.STUMP;
    friends.stumpOn = true;
    friends.place(friends.baby, S.x, S.z, PI);
    friends.setMode(friends.baby, "hide");
    screamKit(); ab.buttons({ sting: true, slap: true });
    play("lullaby", 0.3);
    freePlay();
    objective("baby", "Someone is crying in the dark... find them", "follow the sound and the light");
    setHints("Listen! The crying comes from a hollow stump up the path. Follow the light.", keyHint("Walk right up to the hollow stump and press E to comfort the little one.", "Walk right up to the hollow stump and tap Comfort."));
    later(0.8, () => SN("babyPeep", true));
  }
  let cryT = 0;
  function updateBaby(dt) {
    if (cinema.playing) return;
    const S = friends.STUMP;
    if (sub === "find") {
      setGoal(S.x, S.z, 0xc8d8ff);
      ui.setPing(ctx.bearing(S.x, S.z), 0.7, "sound");
      cryT -= dt; if (cryT <= 0) { cryT = 3.2; SN("babyPeep", true); }
      const close = near(S, 2.0);
      setAct(close ? "Comfort the little one" : null, "E");
      // the baby hides lower when you are far, peeks when you come near
      friends.baby.y = gy(S.x, S.z) + (close ? 0.55 : 0.35);
    } else if (sub === "walk") updateWalk(W.P.camp, () => startCamp(true));
  }
  function comfortBaby() {
    setAct(null); clearGoal(); ui.objectiveDone(); ui.setPing(null);
    player.enabled = false;
    R.freed.push("baby");
    const g = gen, S = friends.STUMP, y = gy(S.x, S.z), b = friends.baby;
    player.face = Math.atan2(S.x - player.x, S.z - player.z);
    cinema.play([
      { shot: { pos: [S.x - 1.8, y + 1.3, S.z - 2.2], look: [S.x, y + 0.6, S.z], fov: F(42), to: { pos: [S.x - 1.4, y + 1.0, S.z - 1.7] }, dur: 6, ease: "inOut" }, hold: false },
      { call: () => { if (platypus.nuzzle) platypus.nuzzle(); A("nuzzle"); } },
      { caption: "A tiny platypus, all alone, shivering in the stump.", dur: 3, narr: true },
      { call: () => { friends.place(b, player.x + Math.sin(player.yaw + 0.8) * 0.8, player.z + Math.cos(player.yaw + 0.8) * 0.8, player.yaw + PI); friends.setMode(b, "idle"); friends.emote(b, "cheer"); SN("babyPeep", false); FX("hearts", v1.set(b.x, b.y + 0.4, b.z), 5); } },
      { caption: "Just like you. But not alone any more.", dur: 3, narr: true },
      { call: () => { SN("friendJoin"); ui.banner("A FRIEND", "The little one follows you now", 2.6); } },
      { wait: 1.2 },
    ], { skippable: seen(), onSkip: () => { friends.place(b, player.x + 0.8, player.z - 0.4, 0); }, onDone: () => { if (g === gen) babyJoined(); } });
  }
  function babyJoined() {
    sub = "walk";
    friends.setMode(friends.baby, "follow");
    play("wildwood", 0.3);
    freePlay();
    objective("toCamp", "Find a safe place by the stream to make a camp", "follow the path");
    setHints("Follow the path to the big clearing by the stream. That's where you'll make camp.", "The glowing light shows the camp clearing.");
  }

  // =====================================================================================================
  // CAMP - gather sticks, build + light the fire, gather leaves, build the hut, feed the shy one
  // =====================================================================================================
  function startCamp(story) {
    hardStop(story);
    base("night");
    step = "camp"; save("camp");
    if (!story) {
      entryOf(W.P.camp, tmpP); go(tmpP.x, tmpP.z, tmpP.yaw);
      friendsUpTo(3, tmpP.x, tmpP.z, tmpP.yaw);
      stopBeds(); bed(A("forestNight", 0.5)); bed(A("cricketNight", 0.4));
      cinema.fade("clear", 0.5);
    }
    camp.reset();
    for (const c of camp.colliders) addCol(c);
    FX("fireflies", true, W.P.camp.x, W.P.camp.z, 16, 34);
    mistAt(W.P.camp);
    const C = W.P.camp;
    let k = 0;
    for (const a of friends.all) if (a.joined && a !== friends.shy) { friends.setMode(a, a === friends.bird ? "perch" : "goto", { x: camp.FIRE.x + 1.6 + k * 0.7, z: camp.FIRE.z + 1.4, y: gy(C.x, C.z) + 2.2, yaw: PI }); k++; }
    friends.place(friends.shy, camp.SHY.x, camp.SHY.z, Math.atan2(camp.FIRE.x - camp.SHY.x, camp.FIRE.z - camp.SHY.z));
    friends.shy.visible = false;
    screamKit(); ab.buttons({ sting: true, slap: true });
    play("wildwood", 0.35);
    freePlay();
    sub = "sticks";
    later(0.6, () => cinema.caption("A clearing by the stream. Moonlight. A good place for a home.", 3.2, { narr: true }));
    campObjective();
  }
  function campObjective() {
    const ns = camp.got("stick"), nl = camp.got("leaf");
    switch (sub) {
      case "sticks": objective("cs" + ns, "Gather sticks for a fire " + ns + "/5", "walk over the glowing sticks"); setHints("Sticks are glowing all around the clearing. Walk over them to pick them up.", "Follow the lights to each stick."); break;
      case "teepee": objective("ct", "Build the fire", keyHint("at the stone ring · Build (E)", "at the stone ring · tap Build")); setHints("Walk to the ring of stones and press E to stack the sticks.", "The stone ring is near the middle of the clearing."); break;
      case "flint": objective("cf", "Light the fire: Sting the flint stone (J)", keyHint("next to the dark stone by the fire · J", "next to the dark stone by the fire · Sting")); setHints("Stand next to the dark flint stone beside the fire and Sting it to make sparks.", "Sting the flint a couple of times - the sparks will catch!"); break;
      case "leaves": objective("cl" + nl, "Gather big leaves for a hut " + nl + "/4", "walk over the glowing leaves"); setHints("Big green leaves are glowing around the clearing. Walk over them.", "Follow the lights to each big leaf."); break;
      case "hut": objective("ch" + camp.hut, "Build the hut " + camp.hut + "/3", keyHint("at the hut spot · Build (E) three times", "at the hut spot · tap Build three times")); setHints("Walk to the glowing hut spot and press E to build it, three times.", "Frame, walls, then the leaf roof!"); break;
      case "shyHide": objective("csh", "Someone is watching from the ferns...", "go and see"); break;
      case "berries": objective("cb", "The shy one is hungry: pick berries", keyHint("at the berry bush · Pick (E)", "at the berry bush · tap Pick")); setHints("The berry bush is at the edge of the clearing - follow the light and press E.", "Pick the dark purple berries, then bring them to the shy one."); break;
      case "give": objective("cg", "Give the berries to the shy one", keyHint("walk up close · Give (E)", "walk up close · tap Give")); setHints("Walk slowly up to the shy platypus in the ferns and press E.", "The shy one is hiding by the ferns - the light marks them."); break;
    }
  }
  const pickGoals = [];
  function updateCamp() {
    if (cinema.playing) return;
    const FIRE = camp.FIRE;
    let act = null, key = "E", kind = "e";
    switch (sub) {
      case "sticks": case "leaves": {
        const want = sub === "sticks" ? "stick" : "leaf";
        const got = camp.collect(player.x, player.z, want);
        if (got) {
          progressed(); R[got === "stick" ? "sticks" : "leaves"]++;
          SN(got === "stick" ? "pickStick" : "pickLeaf"); A("materialPickup", got === "stick" ? "stick" : "leaf");
          FX("sparkle", v1.set(player.x, player.y + 0.5, player.z), got === "stick" ? 0xffd080 : 0xa0ff80, 8);
          const n = camp.got(want), need = want === "stick" ? 5 : 4;
          ui.call(want === "stick" ? "STICK" : "LEAF", n + "/" + need, "good");
          if (n >= need) { ui.objectiveDone(); sub = want === "stick" ? "teepee" : "hut"; }
          campObjective();
        }
        pickGoals.length = 0;
        const L = camp.left(want);
        for (let i = 0; i < L.length && i < 5; i++) pickGoals.push(L[i]);
        if (pickGoals.length) { if (goalHex !== 0xa0ffb0) clearGoal(); setGoals(pickGoals, 0xa0ffb0); goalHex = 0xa0ffb0; }
        break;
      }
      case "teepee": setGoal(FIRE.x, FIRE.z, 0xffd080); if (near(FIRE, 1.9)) act = "Build the fire"; break;
      case "flint": setGoal(camp.FLINT.x, camp.FLINT.z, 0xff9a40); if (near(camp.FLINT, 1.7)) { act = "Sting the flint"; key = "J"; kind = "sting"; } break;
      case "hut": setGoal(camp.HUT.x, camp.HUT.z, 0xffd080); if (near(camp.HUT, 2.9) && camp.hutK >= camp.hut - 0.01) act = "Build the hut"; break;
      case "berries": setGoal(camp.BUSH.x, camp.BUSH.z, 0xd080ff); if (near(camp.BUSH, 1.9)) act = "Pick berries"; break;
      case "give": { const s = friends.shy; setGoal(s.x, s.z, 0xffd0e0); if (near(s, 1.9)) act = "Give the berries"; break; }
      default: clearGoal();
    }
    setAct(act, key, kind);
    if (carryBerries) {
      platypus.billTip.getWorldPosition(v1);
      const hb = camp.handBerries;
      for (let i = 0; i < 3; i++) { tm.compose(v2.set(v1.x + (i - 1) * 0.06, v1.y + 0.05 + (i === 1 ? 0.05 : 0), v1.z), tq.identity(), ts.setScalar(1)); hb.setMatrixAt(i, tm); }
      hb.count = 3; hb.instanceMatrix.needsUpdate = true;
    }
  }
  function campAct() {
    const g = gen;
    if (sub === "teepee") {
      camp.teepee = true; camp.layout(); A("placeLog"); SN("hutBuild", 0); progressed();
      platypus.tailSlap(); player.lock = 0.6;
      ui.objectiveDone(); sub = "flint"; campObjective();
    } else if (sub === "hut") {
      camp.hut++; SN("hutBuild", camp.hut); A(camp.hut === 3 ? "thatchRustle" : "hammer", "wood"); progressed();
      platypus.tailSlap(); player.lock = 0.7;
      FX("dust", camp.HUT.x, gy(camp.HUT.x, camp.HUT.z), camp.HUT.z, 0.6);
      ui.call(["FRAME!", "WALLS!", "ROOF!"][camp.hut - 1], camp.hut + "/3", "good");
      if (camp.hut >= 3) { ui.objectiveDone(); later(1.4, () => shyAppears()); sub = "built"; }
      campObjective();
    } else if (sub === "berries") {
      camp.berries -= 3; camp.layout(); A("eatFruit"); carryBerries = true; progressed();
      ui.objectiveDone(); sub = "give"; campObjective();
      void g;
    } else if (sub === "give") giveBerries();
  }
  let flintN = 0;
  function flintHit() {
    flintN++; progressed();
    SN("flintSpark");
    FX("embers", camp.FIRE.x, gy(camp.FIRE.x, camp.FIRE.z) + 0.3, camp.FIRE.z, 0.4, 8);
    FX("sparkle", v1.set(camp.FLINT.x, gy(camp.FLINT.x, camp.FLINT.z) + 0.2, camp.FLINT.z), 0xffc060, 10);
    if (flintN >= 2) lightFire(true);
    else ui.hint("Sparks! Once more!", 1.6);
  }
  function lightFire(story) {
    camp.lit = true; camp.layout();
    if (!fire) fire = FX("campfire", camp.FIRE.x, gy(camp.FIRE.x, camp.FIRE.z) + 0.05, camp.FIRE.z, 1.0);
    bed(A("campFire", 0.6));
    if (!story) return;
    SN("fireCatch"); M("stinger", "discover");
    ui.objectiveDone();
    ui.banner("FIRE!", "Warm light in the dark forest", 2.4);
    for (const a of friends.all) if (a.joined) friends.emote(a, "cheer");
    sub = "leaves"; campObjective();
  }
  function shyAppears() {
    const g = gen, s = friends.shy, y = gy(s.x, s.z), dl = Math.hypot(camp.FIRE.x - s.x, camp.FIRE.z - s.z) || 1, ux = (camp.FIRE.x - s.x) / dl, uz = (camp.FIRE.z - s.z) / dl;
    friends.shy.visible = true; friends.setMode(s, "hide");
    sub = "shyHide";
    player.enabled = false;
    cinema.play([
      { shot: { pos: [s.x + ux * 3.4, y + 1.2, s.z + uz * 3.4], look: [s.x, y + 0.3, s.z], fov: F(40), to: { pos: [s.x + ux * 2.5, y + 0.9, s.z + uz * 2.5] }, dur: 5, ease: "inOut" }, hold: false },
      { caption: "Two eyes in the ferns. Another platypus - watching the fire.", dur: 3, narr: true },
      { caption: "Too shy to come out. And very, very hungry.", dur: 2.6, narr: true },
    ], { skippable: seen(), onDone: () => { if (g !== gen) return; sub = "berries"; freePlay(); campObjective(); } });
  }
  function giveBerries() {
    carryBerries = false; camp.handBerries.count = 0;
    setAct(null); clearGoal(); ui.objectiveDone();
    player.enabled = false;
    R.freed.push("shy");
    const g = gen, s = friends.shy, y = gy(s.x, s.z), F0 = camp.FIRE;
    cinema.play([
      { shot: { pos: [s.x + 2.2, y + 1.1, s.z - 1.6], look: [(s.x + player.x) / 2, y + 0.3, (s.z + player.z) / 2], fov: F(42), dur: 6 }, hold: false },
      { call: () => { friends.setMode(s, "idle"); s.fyaw = Math.atan2(player.x - s.x, player.z - s.z); A("eatCrunch"); FX("crumbs", v1.set(s.x, y + 0.2, s.z)); } },
      { caption: "Crunch. Crunch. A shy little smile.", dur: 2.6, narr: true },
      { call: () => { friends.emote(s, "cheer"); SN("friendJoin"); FX("hearts", v1.set(s.x, y + 0.5, s.z), 5); friends.setMode(s, "goto", { x: F0.x - 1.2, z: F0.z + 1.4, yaw: 2.4 }); } },
      { call: () => { ui.banner("A FRIEND", "Moss the shy one joins your camp", 2.6); } },
      { wait: 2.2 },
    ], { skippable: seen(), onSkip: () => { friends.place(s, F0.x - 1.2, F0.z + 1.4, 2.4); }, onDone: () => { if (g === gen) startBeast(0, true); } });
  }

  // =====================================================================================================
  // BEAST - the Bramble Boar charges the camp at night. Three phases, a checkpoint each.
  // =====================================================================================================
  const PHASE_HINTS = [
    ["Wait for the red lane, then step aside! It crashes into the rocks or skids at the fire - then Sting (J) it!", "Stand in front of a big rock or near the fire, then dodge at the last moment."],
    ["When it rears up, a thorn ring rolls out: JUMP (Space) over it! Then Sky dives at its eyes - hit it while it shakes its head!", "Charges still work too: make it crash, then strike."],
    [keyHint("When it REARS UP to roar, SCREAM back (R)! It falls over - then hit it!", "When it REARS UP to roar, tap Scream! It falls over - then hit it!"), "Jump the thorn rings, dodge the charges, and scream when it rears."],
  ];
  function beastScene() {
    const C = W.P.camp;
    camp.reset(); camp.finish();
    for (const c of camp.colliders) addCol(c);
    lightFire(false);
    FX("fireflies", true, C.x, C.z, 16, 30);
    beast.arena.x = C.x; beast.arena.z = C.z; beast.arena.r = C.r - 0.3;
    beast.obstacles.length = 0;
    beast.obstacles.push({ x: camp.FIRE.x, z: camp.FIRE.z, r: 0.9 }, { x: camp.HUT.x, z: camp.HUT.z, r: 1.6 });
    foes.arena.x = C.x; foes.arena.z = C.z; foes.arena.r = C.r - 0.4;
    addCol(beast.col);
    // the friends huddle by the hut
    const H = camp.HUT, order = [friends.otter, friends.baby, friends.shy];
    friends.reset();
    for (let i = 0; i < 3; i++) { const a = order[i], x = H.x + 1.6 + i * 0.6, z = H.z - 1.4 - i * 0.4; friends.place(a, x, z, 1.2); friends.setMode(a, "idle", { yaw: 1.4 }); a.joined = true; }
    friends.place(friends.bird, H.x + 0.5, H.z - 0.5, 1.2); friends.setMode(friends.bird, "perch", { x: H.x, z: H.z, y: gy(H.x, H.z) + 2.0, yaw: 1.2 }); friends.bird.joined = true;
    friends.log.gone = true; friends.log.roll = 3; friends.cageK = 0; for (const k of friends.KNOTS) k.cut = true;
    friends.shy.visible = true;
  }
  function startBeast(phase, story) {
    hardStop();
    base("night");
    step = phase === 0 ? "beast" : "beast" + (phase + 1); sub = "fight"; save(step);
    beastScene();
    stopBeds(); bed(A("forestNight", 0.4)); bed(A("campFire", 0.6));
    const C = W.P.camp;
    const sx = C.x - 0.5, sz = C.z - 2.5;   // well inside: the camera (5.2 m back) stays clear of the hedge
    go(sx, sz, 0.5);
    beast.onEvent = onBeast;
    foes.onEvent = onFoe;
    forest.setGate("camp", true);
    cam.wantDist = 5.2; cam.pitch = 0.5;
    const g = gen;
    const begin = () => {
      if (g !== gen) return;
      beast.place(C.x + 3, C.z + 8.5, PI);
      beast.start(phase);
      beastKit(phase);
      ctx.checkpoint.set(step, { x: sx, z: sz, yaw: 0.5, label: phase === 0 ? "THE BRAMBLE BOAR" : "Checkpoint", silent: phase === 0, restore: () => { gen++; ctx.clearTimers(); foes.clear(); beast.place(C.x + 3, C.z + 8.5, PI); beast.start(phase); beastKit(phase); cam.yaw = 0.5; return true; } });
      freePlay();
    };
    if (!story) { cinema.fade("clear", 0.5); begin(); return; }
    const y = gy(C.x, C.z);
    beast.place(C.x + 3, C.z + 13, PI);
    if (phase === 0) {
      M("stop", 1);
      beast.root.visible = true; beast.on = true;
      cinema.play([
        { shot: { pos: [sx - 1.5, y + 1.6, sz - 2.5], look: [C.x + 2, y + 1.2, C.z + 9], fov: F(46), dur: 4 }, hold: false },
        { fade: "clear", dur: 0.6 },
        { caption: "The fire crackles. Everyone is warm. Then...", dur: 2.6, narr: true },
        { call: () => { SN("beastGrowl"); cinema.shake(0.05, 1.2); FX("leaves", C.x + 3, y + 3, C.z + 12, 30, 0x3a5a22); } },
        { wait: 1.2 },
        { call: () => { beast.place(C.x + 3, C.z + 9.5, PI); SN("beastRoar"); cinema.shake(0.12, 1.2); for (const a of friends.all) friends.emote(a, "cheer"); SN("babyPeep", true); } },
        { shot: { pos: [C.x + 0.5, y + 1.0, C.z + 3.5], look: [C.x + 3, y + 2.2, C.z + 9.5], fov: F(50), to: { pos: [C.x + 1, y + 0.7, C.z + 4.5] }, dur: 4, ease: "inOut" }, hold: false },
        { caption: "Something HUGE steps into the firelight. A boar - wrapped in living thorns.", dur: 3.4, narr: true },
        { card: { kicker: "BOSS", title: "THE BRAMBLE BOAR", hold: 1.6 } },
      ], { skippable: seen(), onDone: begin });
    } else {
      const lines = phase === 1 ? ["It shakes itself. Its thorns bristle - it stamps the ground!", "[*tweet!*] Sky is ready to help!"] : ["Its eyes burn red. It rears up and ROARS.", "Roar back! SCREAM when it rears up!"];
      cinema.play([
        { shot: { pos: [sx - 1, y + 2.2, sz - 2], look: [C.x + 3, y + 1.4, C.z + 8.5], fov: F(46), dur: 4.5 }, hold: false },
        { fade: "clear", dur: 0.5 },
        { call: () => { beast.place(C.x + 3, C.z + 8.5, PI); SN("beastRoar"); cinema.shake(0.1, 1); M("stinger", "phase"); } },
        { caption: lines[0], dur: 2.8, narr: true },
        { caption: lines[1], dur: 2.4, narr: true },
      ], { skippable: true, onDone: begin });
    }
  }
  function beastKit(phase) {
    fightKit(phase === 2 ? 6 : 5);
    setHints(PHASE_HINTS[phase][0], PHASE_HINTS[phase][1]);
    ui.boss.show("THE BRAMBLE BOAR", 3);
    ui.boss.phase(phase);
    ui.boss.set(1 - beast.total / (3 * BEAST_HITS));
    play("boss", 0.6 + phase * 0.2);
    M("setPhase", phase);
    beastObjective();
  }
  function beastObjective() {
    const ph = beast.phase, hits = beast.hits;
    const txt = ph === 0 ? "Make it crash, then hit it!" : ph === 1 ? "Jump the thorn rings - hit it when it's dazed!" : "Scream when it rears up - then hit it!";
    objective("b" + ph + ":" + hits, "THE BRAMBLE BOAR: " + txt + " " + hits + "/" + BEAST_HITS, keyHint("J sting · L slap · Space jump · R scream", "Sting · Slap · Jump · Scream"));
  }
  function updateBeast() {
    if (cinema.playing || sub !== "fight") return;
    const open = beast.open;
    setGoal(beast.x, beast.z, open ? 0xffb040 : 0xff4030);
    ui.setPing(ctx.bearing(beast.x, beast.z), open ? 0.9 : 0.55, open ? "goal" : "danger");
    if (clankT > 0) clankT -= ctx.time.dt;
  }
  function onBeast(type, a) {
    switch (type) {
      case "open":
        progressed();
        ui.call(a === "blind" ? "IT'S DAZED!" : a === "down" ? "IT FELL OVER!" : a === "fire" ? "IT SKIDDED AT THE FIRE!" : "IT'S STUCK!", "hit it now!", "perfect");
        for (const f of friends.all) if (f.visible && f !== friends.bird) friends.emote(f, "cheer");
        SN("otterChirp");
        break;
      case "hit":
        progressed(); R.hits++;
        ui.boss.set(1 - beast.total / (3 * BEAST_HITS));
        beastObjective();
        break;
      case "clank":
        if (clankT <= 0) { clankT = 4; ui.hint("Ouch, thorns! Wait until it's stuck or dazed, then hit it.", 2.4); }
        break;
      case "birdDive": {
        beast.headPos(v1);
        cinema.caption("[*TWEET!*] Sky dives at its eyes!", 2, { narr: true });
        SN("birdTweet");
        const g = gen;
        friends.dive(v1.x, v1.y, v1.z, () => { if (g === gen) { beast.blind(); friends.setMode(friends.bird, "perch", { x: camp.HUT.x, z: camp.HUT.z, y: gy(camp.HUT.x, camp.HUT.z) + 2.0, yaw: 1.2 }); } });
        break;
      }
      case "rear": ui.call("SCREAM!", keyHint("press R now!", "tap Scream now!"), "miss"); break;
      case "screamed": ui.call("YES!", "", "perfect"); break;
      case "phaseDone": phaseDone(a); break;
    }
  }
  function phaseDone(phase) {
    R.boss.push(phase);
    ui.objectiveDone();
    player.enabled = false;
    foes.clear();
    if (phase < 2) { const g = gen; later(1.0, () => { if (g === gen) startBeast(phase + 1, true); }); return; }
    // the end of it: the brambles fall off; an ordinary, frightened boar runs off into the dark
    ui.boss.set(0);
    M("stop", 1.5);
    beast.defeat();
    const g = gen, y = gy(beast.x, beast.z);
    cinema.play([
      { shot: { pos: [beast.x - 4.5, y + 2.0, beast.z - 4], look: [beast.x, y + 1.3, beast.z], fov: F(46), to: { pos: [beast.x - 3.6, y + 1.6, beast.z - 3.4] }, dur: 5, ease: "inOut" }, hold: false },
      { caption: "It shakes and shakes - and the brambles fall away.", dur: 2.8, narr: true },
      { caption: "Underneath: just an old, frightened boar.", dur: 2.4, narr: true },
      { until: () => beast.st === "gone", max: 4 },
      { caption: "It runs off into the dark. It won't be back.", dur: 2.4, narr: true },
      { fade: "black", dur: 0.8 },
    ], { skippable: seen(), release: null, onDone: () => { if (g === gen) startEnd(); } });
  }

  // =====================================================================================================
  // END - the friends round your fire. Two short sequences -> one win() (A10).
  // =====================================================================================================
  function startEnd() {
    hardStop();
    base("night");
    step = "end"; sub = "fire"; save("end");
    finishing = false;
    R.ending.length = 0; R.ending.push("fire");
    beastScene();
    beast.reset();
    camp.setSeats(true);
    forest.setGate(null, false);
    stopBeds(); bed(A("campFire", 0.6)); bed(A("cricketNight", 0.4));
    const Fp = camp.FIRE, S = camp.SEATS, y = gy(Fp.x, Fp.z);
    go(S[0].x, S[0].z, S[0].yaw);
    const sit = [[friends.otter, 1], [friends.baby, 2], [friends.shy, 3]];
    friends.reset();
    for (const [a, i] of sit) { friends.place(a, S[i].x, S[i].z, S[i].yaw); friends.setMode(a, "sit", { yaw: S[i].yaw }); a.joined = true; }
    friends.place(friends.bird, S[4].x, S[4].z, S[4].yaw); friends.setMode(friends.bird, "perch", { x: S[4].x, z: S[4].z, y: y + 0.45, yaw: S[4].yaw });
    friends.bird.y = y + 0.45;
    friends.log.gone = true; friends.log.roll = 3; friends.cageK = 0;
    platypus.pose("sit", 0.4);
    play("lullaby", 0.4);
    const g = gen;
    cinema.play([
      { shot: { pos: [Fp.x + 4.2, y + 2.4, Fp.z - 3.4], look: [Fp.x, y + 0.5, Fp.z], fov: F(46), to: { pos: [Fp.x + 3.2, y + 1.6, Fp.z - 2.6] }, dur: 8, ease: "inOut" }, hold: false },
      { fade: "clear", dur: 1.2 },
      { caption: "This morning, he woke up alone in the forest.", dur: 3, narr: true },
      { call: () => { SN("otterChirp"); friends.emote(friends.otter, "cheer"); } },
      { caption: "Now there is a fire. A hut. And friends round it.", dur: 3.2, narr: true },
      { shot: { pos: [Fp.x - 2.8, y + 1.0, Fp.z + 2.4], look: [Fp.x + 0.4, y + 0.35, Fp.z - 0.4], fov: F(40), to: { pos: [Fp.x - 2.2, y + 0.9, Fp.z + 1.9] }, dur: 7, ease: "inOut" }, hold: false },
      { call: () => { SN("babyPeep", false); friends.emote(friends.baby, "cheer"); SN("birdTweet"); } },
      { caption: "Pebble. Sky. The little one. And Moss.", dur: 3, narr: true },
      { fade: "black", dur: 0.8 },
    ], { skippable: seen(), release: null, onDone: () => { if (g === gen && step === "end") endStars(); } });
  }
  function endStars() {
    const g = gen, Fp = camp.FIRE, y = gy(Fp.x, Fp.z);
    R.ending.push("stars");
    cinema.play([
      { shot: { pos: [Fp.x + 1.5, y + 3, Fp.z - 4], look: [Fp.x, y + 0.6, Fp.z], fov: F(50), to: { pos: [Fp.x + 4, y + 16, Fp.z - 9], look: [Fp.x, y + 1, Fp.z] }, dur: 10, ease: "inOut" }, hold: false },
      { fade: "clear", dur: 1 },
      { caption: "It's small. But it's a start.", dur: 3, narr: true },
      { caption: "The start of a tribe.", dur: 3, narr: true },
      { call: () => { M("stop", 2.5); } },
      { wait: 1.2 },
    ], { skippable: seen(), release: null, onSkip: finishEnd, onDone: () => { if (g === gen) finishEnd(); } });
  }
  function finishEnd() {
    if (finishing || step !== "end") return;
    finishing = true;
    R.ending.push("win");
    win();
  }

  // =====================================================================================================
  // attacks (sting / slap) and the scream
  // =====================================================================================================
  function nearestTarget(max) {
    let best = null, bd = max;
    for (const e of foes.list) { if (!e.alive || e.st === "away") continue; const d = Math.hypot(e.x - player.x, e.z - player.z); if (d < bd) { bd = d; best = e; } }
    if (beast.on && beast.root.visible) { const d = Math.hypot(beast.x - player.x, beast.z - player.z) - 1.2; if (d < bd) { bd = d; best = beast; } }
    if (step === "otter" && sub === "free") { const L = friends.LOG, d = Math.hypot(L.x - player.x, L.z - player.z) - 0.6; if (d < bd) { bd = d; best = L; } }
    if (step === "bird" && sub === "free") { const k = nearestKnot(max); if (k) { best = k; } }
    if (step === "camp" && sub === "flint") { const f = camp.FLINT, d = Math.hypot(f.x - player.x, f.z - player.z); if (d < bd) { best = f; } }
    return best;
  }
  function attack(kind) {
    if (!player.enabled || cd[kind] > 0) return true;
    if (platypus.acting) return true;
    const t = (kind === "slap" ? platypus.slapHitTime : platypus.stingHitTime) || 0.25;
    const tg = nearestTarget(3.2);
    if (tg) { player.yaw = Math.atan2(tg.x - player.x, tg.z - player.z); player.face = player.yaw; }
    if (kind === "slap") platypus.tailSlap(); else { platypus.sting(); A("sting"); }
    cd[kind] = CD[kind];
    player.lock = Math.max(player.lock, t + 0.1);
    later(t, () => resolveStrike(kind));
    return true;
  }
  function resolveStrike(kind) {
    const px = player.x, pz = player.z, yaw = player.yaw;
    const n = foes.strike(kind, px, pz, yaw, player.y);
    if (n) { A(kind === "slap" ? "tailSlapHit" : "stingHit"); cinema.shake(0.015, 0.12); }
    else if (kind === "slap") A("tailSlap");
    const b = beast.strike(kind, px, pz, yaw);
    if (b === "hit") { A(kind === "slap" ? "tailSlapHit" : "stingHit"); cinema.shake(0.03, 0.2); }
    if (step === "otter" && sub === "free" && Math.hypot(friends.LOG.x - px, friends.LOG.z - pz) < 2.6) { if (kind === "slap") logHit(); else ui.hint(keyHint("Use your big tail: Tail Slap (L) the log!", "Use your big tail: tap Slap!"), 2); }
    if (step === "bird" && sub === "free") { const k = nearestKnot(1.6); if (k) cutKnot(k); }
    if (step === "camp" && sub === "flint" && Math.hypot(camp.FLINT.x - px, camp.FLINT.z - pz) < 1.9) flintHit();
  }
  function onScream(p) {
    if (platypus.screamCharge) platypus.screamCharge(0);
    const dur = (platypus.scream ? platypus.scream(p, true) : 0) || 0.8;
    player.lock = Math.max(player.lock, Math.min(dur, 0.9));
    later(platypus.screamTime || 0.12, () => {
      A("scream", p, true);
      FX("screamWave", player.x, player.y + 0.3, player.z, p);
      cinema.shake(0.03 + 0.04 * p, 0.5);
      const n = foes.scream(player.x, player.z, p);
      const b = beast.scream(player.x, player.z, p);
      if (n || b) progressed();
    });
  }

  // =====================================================================================================
  // level interface
  // =====================================================================================================
  function enter() {
    hardStop();
    if (undoHero) undoHero();
    undoHero = wearHero(ctx);
    R.freed.length = 0; R.waves.length = 0; R.boss.length = 0; R.ending.length = 0; R.sticks = R.leaves = R.hits = R.hurt = R.swarmCalmed = 0;
    step = "intro"; sub = ""; finishing = false; flintN = 0;
    camp.reset(); friends.reset(); beast.reset(); foes.clear();
    base("morning");
    go(W.HOLLOW.x, W.HOLLOW.z, 0.15);
  }
  function update(dt, time) {
    if (step === "boot" || step === "done") return;
    tickHints(dt);
    if (cd.sting > 0) { cd.sting = Math.max(0, cd.sting - dt); ui.setCooldown("sting", cd.sting / CD.sting); }
    if (cd.slap > 0) { cd.slap = Math.max(0, cd.slap - dt); ui.setCooldown("slap", cd.slap / CD.slap); }
    foes.update(dt); beast.update(dt); friends.update(dt, time); camp.update(dt);
    if (forest.pushed > 0 && forest.lock && player.enabled && !cinema.playing && (ctx.time.now % 3) < dt) ui.hint("Hedges of thorns block the path. Finish the fight first!", 2);
    switch (step) {
      case "wake": if (sub === "walk") updateWalk(W.P.a, () => startWave("critters", true), 6.5); break;
      case "critters": case "thorns": updateWave(dt); break;
      case "otter": updateOtter(); break;
      case "bird": updateBird(); break;
      case "swarm": updateSwarm(dt); break;
      case "baby": updateBaby(dt); break;
      case "camp": updateCamp(); break;
      case "beast": case "beast2": case "beast3": updateBeast(); break;
    }
    if (audio.setEar) audio.setEar(player.x, player.z, cam.yaw);
  }
  function onAction(name) {
    if (cinema.playing || !player.enabled) return false;
    if (name === "primary") return attack("sting");
    if (name === "tailSlap") return attack("slap");
    if (name === "interact") {
      if (actKind === "slap") return attack("slap");
      if (actKind === "sting") return attack("sting");
      if (step === "baby" && actName === "Comfort the little one") { comfortBaby(); return true; }
      if (step === "camp" && actName) { campAct(); return true; }
    }
    return false;
  }
  function exit() {
    hardStop();
    cinema.tint(null);
    A("stopAll");
    if (beast) beast.reset();
    if (foes) foes.clear();
    if (forest) { forest.reset(); if (ctx.world === forest) ctx.setWorld(null); }
    FX("setGround", null, null);
    if (undoHero) { undoHero(); undoHero = null; }
    step = "boot"; sub = "";
  }
  function win() {
    if (step === "done" || step === "boot") return;
    hardStop(true);
    step = "done";
    player.enabled = false;
    M("stop", 2);
    cinema.endCard(END_TEXT, { hold: 3.5, sub: END_SUB }, () => ctx.complete());
  }
  function skipTo(name) {
    if (step === "boot" || STEPS.indexOf(name) < 0) return false;
    switch (name) {
      case "wake": startWake(false); break;
      case "critters": startWave("critters", false); break;
      case "otter": startOtter(false); break;
      case "thorns": startWave("thorns", false); break;
      case "bird": startBird(false); break;
      case "swarm": startSwarm(false); break;
      case "baby": startBaby(false); break;
      case "camp": startCamp(false); break;
      case "beast": startBeast(0, false); break;
      case "beast2": startBeast(1, false); break;
      case "beast3": startBeast(2, false); break;
      case "end": startEnd(); break;
      default: win();
    }
    return true;
  }
  return {
    build, enter, start, update, exit, onAction, skipTo, win, STEPS,
    state() {
      const h = ctx.health;
      return {
        step, sub, action: actName || "", markers: goals.length,
        wave: waveName, round, foes: foes ? foes.alive() : 0,
        friends: friends ? friends.followers() : 0, freed: R.freed.slice(), waves: R.waves.slice(),
        log: friends ? friends.log.hits : 0, knots: friends ? friends.KNOTS.filter((k) => k.cut).length : 0,
        camp: camp ? { sticks: camp.got("stick"), leaves: camp.got("leaf"), teepee: camp.teepee, lit: camp.lit, hut: camp.hut } : null,
        beast: beast ? { st: beast.st, phase: beast.phase, hits: beast.hits, open: beast.open, x: beast.x, z: beast.z } : null,
        swarmT: Math.round(swarmT * 10) / 10, hp: h && h.on ? h.hp : null, hits: R.hits, hurt: R.hurt, boss: R.boss.slice(), endParts: R.ending.slice(),
        time: forest ? forest.time : "",
      };
    },
  };
}
