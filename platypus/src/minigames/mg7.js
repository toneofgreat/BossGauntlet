// mg7.js - MINIGAME 7: DEFEND THE BASE: WAVES 11-20 (MINIGAMES.md Part B "M7", STORY5.md 7).
// You are the HUMAN SOLDIER again, protecting HQ (the fort16 base) from waves 11 to 20. The platypie now wear POWER-UPS
// (bubble shields, speed boots, jetpacks, giant crowns, healer glow), new kinds come (bruisers, hoppers, bombers), they also
// come through the WEST GATE, and the shop sells ACTUALLY GOOD weapons (Laser Rifle, Freeze Ray, Cushion Rocket, Mega
// Turrets, Base Shield). Wave 20 is a BOSS: GENERAL CHONKERS. Everything poofs into plush toys (bloodless). Coins and
// weapons come from the persistent armory (bought in M6) and carry on to M8. Built on the DEFENSE KIT (kit-defense.js).
//
// Beats (STEPS): intro (the sergeant + powered platypie walking at the base) -> shop -> wave (11..20, a shop between every
// two) -> victory (the General is a giant plush, the sergeant salutes) -> done ("THE GENERAL IS A PLUSHIE.").
// Wave 20 starts with a short cutscene: the General marches through the inner gate (bugle), then the fight.
// The base falls -> GAME OVER card: "Try wave N again" (coins and weapons are safe) or back to the minigames.
// CONTINUE from the minigame menu (ctx.levelOpts.cont.wave, 12..20) starts at the shop before that wave.
// Board: the coins you have when you win (ctx.mg.setScore after the wave-20 bonus is banked).
// Test hooks (skipTo): "intro", "shop", "wave11".."wave20", "busy" (wave 19 with a full, powered field: budget probe),
// "boss" (wave 20 without its cutscene), "bosshalf" (the General to phase 2), "bossdown" (the General poofs),
// "cleared" (poof the current wave), "over" (the base falls), "victory", "done".
import { createFort16 } from "../fort16.js";
import { createDefenseKit } from "./kit-defense.js";
import { waveCoins, POWERUPS } from "./kit-defense-data.js";
import { createHints, createGen, fmtInt, sharedKing } from "./mgkit.js";
import { createSound7 } from "./mg7-sound.js";

export const meta = { n: 7, title: "DEFEND THE BASE: WAVES 11–20", kicker: "MINIGAME 7", board: "coins" };

const STEPS = ["intro", "shop", "wave", "victory", "done"];
const PI = Math.PI;
const FIRST = 11, LAST = 20;
// a clear, warm afternoon (a little later than M6: the sun lower, the shadows longer)
const DAY = { background: 0xa9c0de, fog: [0xc6d2e2, 45, 160], hemi: [0xe8ecff, 0x6a6446, 1.05], sun: [0xffe6c4, 1.55], sunDir: [-0.55, 0.7, 0.45], far: 170 };
// spawn points: 0 the inner vehicle gate, 1 the barracks door, 2 the east wall breach, 3 the WEST GATE (new in M7)
const SPAWNS = [
  { x: 12, z: 46.5, route: [{ x: 12, z: 55 }, { x: 11.5, z: 63 }, { x: 10.5, z: 74 }], face: "south", slot: [7.5, 15.3] },
  { x: -8, z: 60.5, route: [{ x: -8, z: 65.5 }, { x: -9.5, z: 72 }, { x: -6, z: 80 }], face: "south", slot: [2.6, 8.5] },
  { x: 36.6, z: 80, route: [{ x: 28, z: 79.5 }, { x: 21, z: 79 }], face: "south", slot: [11, 15.3] },
  { x: -36.6, z: 80, route: [{ x: -28, z: 80.5 }, { x: -18, z: 81.5 }, { x: -6, z: 86 }], face: "west", slot: [86.8, 95] },
];
const WEST = 3;
const PADS = [{ x: -2, z: 84 }, { x: 21.5, z: 86.5 }];
const BASE = { x0: 2, x1: 16, z0: 86, z1: 96, hp: 150, name: "BASE", door: { x: 6.5, z: 83.2, yaw: PI } };
// the wave table (MINIGAMES.md M7): waddler, sprinter, chonk, spitter, digger, medic, bruiser, hopper, bomber, power %, bonus
const TABLE = [
  [20, 10, 4, 4, 0, 0, 3, 0, 0, 15, 110],
  [20, 12, 5, 5, 4, 0, 3, 0, 0, 20, 120],
  [18, 12, 6, 5, 4, 3, 3, 4, 0, 25, 130],
  [20, 14, 6, 6, 4, 3, 4, 6, 4, 30, 140],
  [24, 14, 8, 6, 5, 4, 4, 6, 5, 30, 150],
  [24, 16, 8, 8, 6, 4, 5, 8, 6, 35, 160],
  [26, 16, 10, 8, 6, 5, 6, 8, 8, 38, 170],
  [28, 18, 10, 8, 8, 5, 6, 10, 8, 40, 180],
  [30, 20, 12, 10, 8, 6, 8, 10, 10, 45, 190],
  [20, 10, 6, 0, 0, 0, 4, 0, 0, 45, 200], // + GENERAL CHONKERS (500 coins)
];
const TYPES = ["waddler", "sprinter", "chonk", "spitter", "digger", "medic", "bruiser", "hopper", "bomber"];
// when each kind starts in a wave (s) and how fast it comes (s between spawns)
const START = [0.5, 4, 9, 7, 11, 14, 12, 8, 16], EVERY = [1.25, 1.4, 3.8, 3.2, 3.0, 4.0, 5.5, 2.6, 3.2];
// how the power-up chance of a wave splits between the five M7 power-ups
const POWER_SHARE = { shield: 0.26, boots: 0.22, jet: 0.14, giant: 0.18, heal: 0.2 };
function powersFor(p) { const o = {}; for (const k in POWER_SHARE) o[k] = POWER_SHARE[k] * p; return o; }
function waveDef(n) {
  const row = TABLE[n - FIRST], groups = [], powers = powersFor(row[9] / 100);
  for (let k = 0; k < 9; k++) if (row[k] > 0) groups.push({ type: TYPES[k], count: row[k], every: Math.max(0.8, EVERY[k] - (n - FIRST) * 0.035), at: n === LAST ? START[k] * 0.6 : START[k], powers });
  return { n, groups, bonus: row[10], spawns: [0, 1, 2, 3], boss: n === LAST ? "chonkers" : null };
}
export const WAVES = TABLE.map((r, i) => waveDef(FIRST + i));
export const ECONOMY = WAVES.map((d) => waveCoins(d, true));
// what a new thing looks like the first time it shows up (a callout, so a child learns them)
const NEW_TYPE = {
  11: ["BRUISERS!", "Huge and tough: 18 coins each. Rockets help!"],
  12: ["DIGGERS ARE BACK!", "They pop up right at the base"],
  13: ["HOPPERS!", "Blue stripe: they hop over the sandbags"],
  14: ["BOMBERS!", "Yellow bundle: stop them before they reach the base!"],
};
const POWER_TIP = {
  shield: ["BUBBLE SHIELD!", "Keep shooting: the bubble pops first"],
  boots: ["SPEED BOOTS!", "Glowing feet: they run fast!"],
  jet: ["JETPACK!", "It flies over the walls! Shoot it down"],
  giant: ["GIANT WITH A CROWN!", "Double health, almost double coins"],
  heal: ["HEALER!", "Green glow: it heals friends. Get it first!"],
};

export function createLevel(ctx) {
  const { THREE, player, ui, cinema, fx } = ctx;
  const A = ctx.mg.armory;
  const hints = createHints(ui, ctx), G = createGen(ctx);
  let S7 = null;
  function M(name, a, b) { const m = ctx.music, f = m && m[name]; if (typeof f !== "function") return undefined; try { return f.call(m, a, b); } catch (e) { return undefined; } }
  function FX(name, a, b, c, d, e) { const f = fx && fx[name]; if (typeof f !== "function") return undefined; try { return f.call(fx, a, b, c, d, e); } catch (err) { return undefined; } }
  function AU(name, a, b) { const au = ctx.audio, f = au && au[name]; if (typeof f !== "function") return undefined; try { return f.call(au, a, b); } catch (e) { return undefined; } }
  function SND(name, a) { if (!S7) return; try { S7[name](a); } catch (e) { /* never fatal */ } }

  let fort = null, dk = null, king = null, cap = null;
  let step = "boot", waveN = 0, musState = "", lastLeft = -1, beacon = null, overCount = 0, cleared = 0, startedAt = FIRST;
  let generalDown = false, kx = 12, kz = 60, kyaw = 0, westT = 0;
  const seenPower = {}; // power-ups already explained this session
  const callQ = []; let callT = 0;
  const saved = { blockers: null, detached: [], colliders: [], on: [] };
  const P3 = { x: 0, y: 0, z: 0 };

  function build() {
    fort = ctx.shared("fort16", () => createFort16(ctx));
    dk = createDefenseKit(ctx, { world: fort, base: BASE, spawns: SPAWNS, pads: PADS, tier: 7, m: 7, maxAlive: 40, camYaw: PI });
    dk.onBaseFell = baseFell;
    dk.onLeftChange = paintGoal;
    dk.onBossDefeated = generalPoofed;
    S7 = ctx.shared("mg7Sound", () => createSound7(ctx));
    king = sharedKing(ctx);
    cap = buildCap();
    try { fort.group.add(dk.group); ctx.renderer.compile(fort.group, ctx.camera); } catch (e) { /* compiled on first sight */ }
    fort.group.remove(dk.group);
    if (ctx.debug) ctx.debug.mg7 = { fort, dk, WAVES, ECONOMY, cap, get step() { return step; }, get wave() { return waveN; } };
  }

  // the General's officer cap for his giant plush (the kit's plush is a plain platypus toy): 2 draw calls, ~400 tris
  function buildCap() {
    const g = new THREE.Group(); g.name = "mg7Cap";
    const olive = new THREE.MeshStandardMaterial({ color: 0x5b6a30, roughness: 0.75 });
    const gold = new THREE.MeshStandardMaterial({ color: 0xffd23a, roughness: 0.35, metalness: 0.6, emissive: 0x332200 });
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.42, 0.26, 18), olive); top.position.y = 0.13;
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.035, 18, 1, false, -PI / 2, PI), olive); brim.position.set(0, 0.02, 0.12);
    const badge = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), gold); badge.position.set(0, 0.15, 0.4); badge.scale.set(1, 1, 0.5);
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.405, 0.025, 6, 22), gold); band.rotation.x = PI / 2; band.position.y = 0.05;
    g.add(top, brim, badge, band);
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    g.visible = false;
    return g;
  }

  // ---- the shared fort16 world: everything changed here is undone in restoreFort() (MINIGAMES.md A4 "Shared worlds")
  function borrowFort() {
    saved.detached.length = 0;
    for (let i = fort.group.children.length - 1; i >= 0; i--) {
      const c = fort.group.children[i];
      if (c.name === "combat" || c.name === "tanks16" || c.name === "baby16") { saved.detached.push(c); fort.group.remove(c); }
    }
    saved.colliders.length = 0; saved.on.length = 0;
    if (fort.l16) {
      const tanks = ctx.shared("tanks16", () => null);
      if (tanks && tanks.colliders) for (const c of tanks.colliders) { saved.colliders.push(c); saved.on.push(c.on); c.on = false; }
    }
    saved.blockers = fort.camBlockers;
    fort.camBlockers = [];
    fort.reset();
    fort.setNight(0, 0);
    for (let i = 0; i < 4; i++) { fort.searchlights[i].on = false; fort.searchlights[i].track(null); }
    fort.innerGate.open(1); fort.innerGate.k = 0.99;
    fort.farDoor.open(true); fort.farDoor.k = 0.99;
    fort.group.add(dk.group);
    fort.group.add(cap);
    cap.visible = false;
  }
  function restoreFort() {
    if (!fort) return;
    fort.group.remove(dk.group);
    if (cap && cap.parent) cap.parent.remove(cap);
    if (saved.blockers) { fort.camBlockers = saved.blockers; saved.blockers = null; }
    for (const c of saved.detached) fort.group.add(c);
    saved.detached.length = 0;
    for (let i = 0; i < saved.colliders.length; i++) saved.colliders[i].on = saved.on[i];
    saved.colliders.length = 0; saved.on.length = 0;
    fort.reset();
  }

  function clearBeacon() { if (beacon && beacon.remove) beacon.remove(); beacon = null; }
  function mus(state, intensity) {
    if (musState !== state) { musState = state; M("play", state, { at: "bar", intensity }); }
    else if (intensity !== undefined) M("setIntensity", intensity, 1.5);
  }
  // ui.call shows one line at a time: queue ours so two news never overwrite each other
  function say(title, sub, rating) { if (callQ.length < 6) callQ.push([title, sub, rating || "good"]); }

  function hardStop() {
    G.bump();
    cinema.reset();
    ctx.clearTimers();
    ctx.setTimeScale(1, 0);
    ui.clearSpeech();
    ui.closeShop();
    ui.setObjective(null); hints.clear();
    ui.setWave(null);
    ui.setPing(null);
    ui.boss.hide();
    clearBeacon();
    callQ.length = 0; callT = 0; westT = 0;
    if (dk) { dk.commit(); dk.stopWave(true); dk.avatar.cheer(false); dk.avatar.salute(false); }
    lastLeft = -1;
  }

  function enter() {
    step = "intro";
    waveN = 0; overCount = 0; cleared = 0; musState = ""; generalDown = false;
    ctx.setWorld(fort);
    borrowFort();
    ctx.setEnv(DAY, 0);
    FX("setGround", fort.heightAt, null);
    dk.reset();
    dk.setBaseMax(BASE.hp, true);
    const d = BASE.door;
    player.teleport(d.x, d.z, PI);
    dk.enable();
    player.enabled = false;
    ui.showHud(false);
    const cont = ctx.levelOpts && ctx.levelOpts.cont;
    startedAt = cont && cont.wave > FIRST && cont.wave <= LAST ? cont.wave | 0 : FIRST;
  }

  function start() {
    cinema.titleCard({ kicker: "MINIGAME 7", title: meta.title }, () => {
      if (startedAt > FIRST) { cinema.fade("clear", 0.8); openShop(startedAt); return; }
      intro();
    });
  }

  // ---- INTRO: powered platypie come through the gate and the west gate; the sergeant explains power-ups + the new shop
  function intro() {
    hardStop();
    step = "intro";
    const g = G.gen;
    const POW = ["shield", "jet", "giant", "boots"];
    for (let k = 0; k < 4; k++) {
      const sp = SPAWNS[0];
      const e = dk.spawn("waddler", sp.x + (k - 1.5) * 1.3, sp.route[0].z - 1 - (k % 2) * 1.8, { route: sp.route.slice(1), face: "south", slot: sp.slot, power: POW[k], quiet: true });
      if (e) e.speed = 0.85;
    }
    const w = SPAWNS[WEST];
    // the bruiser walks in from the west gate: about at x -20 when the camera looks there (~11 s in)
    const b = dk.spawn("bruiser", -31, 80.3, { route: w.route.slice(1), face: w.face, slot: w.slot, quiet: true });
    if (b) b.speed = 0.95;
    mus("combat", 0.3);
    cinema.fade("clear", 0.9);
    cinema.play([
      { shot: { pos: [8, 10, 84], look: [10, 0, 63], to: { pos: [9.5, 6.5, 73], look: [11, 0.6, 59] }, dur: 4.5 }, hold: false },
      { caption: "Wave 11, soldier! The platypie are back... and they found POWER-UPS!", who: "Sergeant", dur: 3.6 },
      { caption: "Bubble shields, speed boots, JETPACKS, giant crowns. Keep shooting: the bubble pops first!", who: "Sergeant", dur: 4 },
      { shot: { pos: [-6, 7, 90], look: [-18, 0.8, 81], dur: 0 }, hold: false },
      { caption: "And now they come through the WEST GATE too. Look at that BRUISER!", who: "Sergeant", dur: 3.4 },
      { shot: { pos: [11, 4.5, 76], look: [6.5, 1.3, 83], dur: 0 }, hold: false },
      { caption: "Good news: the shop has ACTUALLY GOOD weapons now. Laser! Freeze Ray! ROCKETS!", who: "Sergeant", dur: 3.8 },
      { caption: "Hold the base to wave 20. Something BIG is coming...", who: "Sergeant", dur: 3 },
    ], {
      onSkip() { /* the shop beat sets everything up */ },
      onDone() { if (g !== G.gen) return; dk.reset(); dk.setBaseMax(BASE.hp, true); dk.enable(); openShop(FIRST); },
      release: 0.6,
    });
  }

  // ---- SHOP (before every wave)
  function openShop(n) {
    hardStop();
    step = "shop";
    waveN = n;
    cinema.fade("clear", 0.4);
    ui.showHud(true);
    ui.hideVictory();
    ui.setWave("WAVE " + n + " / " + LAST);
    mus("combat", 0.2);
    const title = n === FIRST ? "SHOP: ACTUALLY GOOD WEAPONS!" : n === LAST ? "SHOP: THE GENERAL IS COMING!" : "SHOP: WAVE " + (n - 1) + " CLEARED";
    dk.openShop(() => startWave(n), { title, readyLabel: n === LAST ? "READY! Fight the General" : "READY! Start wave " + n });
    ui.setObjective(n === LAST ? "Get ready for the BOSS, then READY!" : "Shop: buy weapons, then READY!", ctx.touch ? "tap a card · READY" : "1-9 buy · R ready");
    const rich = dk.coins >= 900;
    hints.set(ctx.touch ? "Tap a card to buy it (or to hold that weapon). Then tap READY!" : "Press a number (or click a card) to buy. Then press R (READY).",
      rich ? "You have enough for the Laser Rifle: it zips through 3 platypie at once! Then press READY." : "Coins come from poofing platypie. Powered ones pay MORE. Press READY to start.");
  }

  // ---- WAVE n
  function startWave(n) {
    hardStop();
    step = "wave";
    waveN = n;
    generalDown = false;
    cinema.fade("clear", 0.3);
    ui.showHud(true);
    player.enabled = !dk.down;
    ui.setWave("WAVE " + n + " / " + LAST);
    lastLeft = -1;
    warnedEat = 0; baseSeen = dk.baseHp;
    const g = G.gen;
    if (n === LAST) {
      // the General marches through the inner gate (a short cutscene, then the fight)
      dk.startWave(WAVES[n - FIRST], (info) => waveCleared(n, info));
      mus("boss", 0.8);
      SND("bugle");
      player.enabled = false;
      cinema.play([
        { shot: { pos: [9, 6, 66], look: [12, 1.6, 49], to: { pos: [10, 5, 63], look: [12, 2, 52] }, dur: 3.4 }, hold: false },
        { caption: "GENERAL CHONKERS: \"PLATYPIE! TAKE! THAT! BASE!\"", who: "", dur: 3.0 },
      ], {
        onSkip() {},
        onDone() { if (g !== G.gen) return; player.enabled = !dk.down; bossFightGoal(); },
        release: 0.5,
      });
      ui.banner("WAVE 20: BOSS!", "GENERAL CHONKERS", 2.6);
      paintGoal(dk.wave.left);
      return;
    }
    ui.banner("WAVE " + n, n === LAST - 1 ? "One more wave before the boss!" : "Protect the base!", 2.2);
    callT = 2.4; // queued callouts wait until the wave banner is gone (both use the middle of the screen)
    if (n === FIRST) {
      // the west gate opens: say so and point there for a few seconds
      G.after(1.2, () => { if (g !== G.gen) return; SND("gate"); say("WEST GATE OPEN!", "They come from the left side too", "miss"); westT = 6.5; });
    }
    if (NEW_TYPE[n]) G.after(2.6, () => { if (g === G.gen) say(NEW_TYPE[n][0], NEW_TYPE[n][1], "good"); });
    mus("combat", Math.min(1, 0.55 + (n - FIRST) * 0.05));
    dk.startWave(WAVES[n - FIRST], (info) => waveCleared(n, info));
    paintGoal(dk.wave.left);
    hints.set(ctx.touch ? "Hold the red Fire button: it aims by itself. Shoot the platypie before they reach the base!" : "Hold F or the left mouse button to shoot. Point the mouse at the platypie!",
      "Shoot the ones closest to the base first. Jetpacks fly over walls: watch the sky! " + (ctx.touch ? "The green button throws a grenade." : "Hold Q to throw a grenade."));
  }
  function bossFightGoal() {
    hints.set(ctx.touch ? "Hold Fire to shoot GENERAL CHONKERS. Move out of the red circles and lanes!" : "Shoot GENERAL CHONKERS (hold F / mouse). Step out of the red circles and lanes!",
      "Red circle = he jumps there. Red lane = he charges. Move away, then shoot him again! The Cushion Rocket hits hard.");
  }
  function paintGoal(left) {
    if (step !== "wave") return;
    if (left === lastLeft) return;
    if (lastLeft >= 0 && left < lastLeft) hints.progressed();
    lastLeft = left;
    if (waveN === LAST && !generalDown) {
      hints.objective("w20-" + left, "Poof GENERAL CHONKERS!", ctx.touch ? "Fire · dodge the red" : "F / mouse: shoot · dodge the red circles");
      return;
    }
    hints.objective("w" + waveN + "-" + left, "Protect the base! " + left + (left === 1 ? " platypus" : " platypie") + " left", ctx.touch ? "Fire · green = grenade" : "F / mouse: shoot · Q: grenade · 1-5: weapons");
  }
  // the General went POOF: the escorts give up (they poof too, and pay)
  function generalPoofed(id) {
    if (id !== "chonkers" || step !== "wave") return;
    generalDown = true;
    say("THE GENERAL IS A PLUSHIE!", "+500 coins · his army gives up!", "perfect");
    SND("squeak");
    const g = G.gen;
    G.after(1.0, () => { if (g === G.gen && step === "wave") dk.killAll(true, true); });
  }
  function waveCleared(n, info) {
    if (step !== "wave") return;
    cleared = n;
    clearBeacon(); ui.setPing(null);
    hints.objective("clr" + n, n >= LAST ? "You did it! The base is safe!" : "Wave " + n + " cleared! The shop opens...", "");
    hints.set(null);
    ui.call("WAVE " + n + " CLEARED!", "+" + info.bonus + " bonus" + (info.perfect ? "  +25 PERFECT DEFENSE" : ""), info.perfect ? "perfect" : "good");
    callT = 2.2;
    AU("checkpoint");
    P3.x = player.x; P3.y = player.y + 1.6; P3.z = player.z;
    FX("confetti", P3, null, 40);
    dk.avatar.cheer(true);
    const g = G.gen;
    if (n >= LAST) { step = "victory"; G.after(1.8, () => { if (g === G.gen) victory(); }); return; }
    step = "cleared";
    G.after(2.4, () => { if (g === G.gen) openShop(n + 1); });
  }

  // ---- the base fell: GAME OVER (no win recorded); retry = the same wave from its shop
  function baseFell() {
    if (step !== "wave") return;
    const n = waveN;
    hardStop();
    step = "over";
    overCount++;
    player.enabled = false;
    ui.setObjective(null);
    AU("denied");
    ctx.after(1.0, () => {
      if (step !== "over") return;
      ui.showGameOver({ title: "THE BASE FELL!", sub: "Your coins and weapons are safe.", retry: "Try wave " + n + " again" }, (retry) => {
        if (!retry) return;
        ctx.mg.retry();
        dk.reset();
        dk.setBaseMax(BASE.hp, true);
        dk.enable();
        openShop(n);
      });
    });
  }

  // ---- VICTORY: the General is a giant plush with his cap; the sergeant salutes; then the end card
  function victory() {
    hardStop();
    step = "victory";
    player.enabled = false;
    dk.commit();
    ctx.mg.setScore(A.coins);
    const g = G.gen;
    dk.avatar.salute(true);
    AU("victory");
    mus("combat", 0.3);
    // the cap sits on the plush General's head (the plush is 3.1x a platypus, sitting, facing kyaw)
    // (the crowd's "sit" pose pitches the body up 0.85 rad about (0, 0.03, -0.2): the crown of the head ends up at about
    // (0, 0.47, 0.03) in the toy's space, its top facing up and back)
    const s = 3.1, hx = kx + Math.sin(kyaw) * 0.03 * s, hz = kz + Math.cos(kyaw) * 0.03 * s;
    cap.position.set(hx, fort.heightAt(kx, kz) + 0.47 * s, hz);
    cap.rotation.set(-0.6, kyaw, 0, "YXZ");
    cap.scale.setScalar(s * 0.24);
    cap.visible = true;
    G.after(0.5, () => SND("squeak"));
    for (let k = 0; k < 4; k++) G.after(0.4 + k * 0.5, () => { P3.x = kx + (Math.random() - 0.5) * 5; P3.y = fort.heightAt(kx, kz) + 3.5; P3.z = kz + (Math.random() - 0.5) * 5; FX("confetti", P3, null, 60); });
    // frame the plush General with the soldier in front of it
    const dx = player.x - kx, dz = player.z - kz, dd = Math.max(1, Math.hypot(dx, dz));
    const ux = dx / dd, uz = dz / dd, gy0 = fort.heightAt(kx, kz);
    cinema.play([
      { shot: { pos: [kx + ux * 9 + uz * 3, gy0 + 4.5, kz + uz * 9 - ux * 3], look: [kx, gy0 + 1.2, kz], to: { pos: [kx + ux * 7 - uz * 3, gy0 + 3.2, kz + uz * 7 + ux * 3] }, dur: 5.5 }, hold: false },
      { caption: "GENERAL CHONKERS... is a PLUSHIE! Wave 20 cleared!", who: "Sergeant", dur: 3.2 },
      { caption: "You have " + fmtInt(A.coins) + " coins. Keep them: the platypie are getting... UNREAL.", who: "Sergeant", dur: 3.4 },
    ], { onSkip() {}, onDone() { if (g === G.gen) win(); }, release: null });
  }
  function win() {
    if (step === "done" || step === "boot") return;
    hardStop();
    step = "done";
    player.enabled = false;
    dk.commit();
    if (ctx.mg.score === null || ctx.mg.score === undefined) ctx.mg.setScore(A.coins);
    ui.setTricks(null);
    cinema.endCard("THE GENERAL IS A PLUSHIE.", { hold: 3.2, sub: "MINIGAME 7 COMPLETE" }, () => ctx.complete());
  }

  // ---- per frame: the danger marker (the platypus closest to the base), the west-gate arrow, power-up tips, hints
  const vT = new THREE.Vector3(), SCR = { x: 0, y: 0, visible: false };
  let baseSeen = 150, warnedEat = 0, scanT = 0;
  function guide(dt) {
    if (step !== "wave") return;
    // track the General (his plush lands where he poofs)
    const B = dk.boss;
    if (B && B.hp > 0 && king && king.group) { kx = B.x; kz = B.z; kyaw = king.group.rotation.y; }
    // power-ups: explain each kind the first time one walks in
    scanT -= dt;
    if (scanT <= 0) {
      scanT = 0.3;
      const E = dk.enemies;
      for (let i = 0; i < E.length; i++) {
        const e = E[i];
        if (!e.alive || !e.power || seenPower[e.power] || !POWER_TIP[e.power]) continue;
        seenPower[e.power] = 1;
        say(POWER_TIP[e.power][0], POWER_TIP[e.power][1], "good");
        SND("powerUp", e.power);
        break;
      }
    }
    if (westT > 0) {
      westT -= dt;
      const w = SPAWNS[WEST];
      ui.setPing(ctx.bearing(w.x, w.z), 1, "sound");
      if (westT <= 0) ui.setPing(null);
      return;
    }
    const e = dk.threat();
    if (!e) { clearBeacon(); ui.setPing(null); return; }
    const near = Math.max(0, Math.max(BASE.x0 - e.x, e.x - BASE.x1, 0) + Math.max(BASE.z0 - e.z, e.z - BASE.z1, 0));
    if (near < 7) {
      if (!beacon) beacon = FX("beacon", e.x, e.y, e.z, 0xff5a5a) || null;
      else if (beacon.set) beacon.set(e.x, e.y, e.z);
    } else clearBeacon();
    ctx.project(vT.set(e.x, (e.y || 0) + 0.4, e.z), SCR);
    const W = window.innerWidth, H = window.innerHeight;
    const onScreen = SCR.visible && SCR.x > W * 0.04 && SCR.x < W * 0.96 && SCR.y > H * 0.08 && SCR.y < H * 0.9;
    const eating = near < 1.6;
    if (!onScreen) ui.setPing(ctx.bearing(e.x, e.z), 1, eating ? "danger" : "sound"); else ui.setPing(null);
    const hp = dk.baseHp;
    if (hp < baseSeen - 0.01) {
      if ((warnedEat === 0 && hp < dk.baseMax - 4) || (warnedEat === 1 && hp < dk.baseMax * 0.5)) {
        warnedEat++;
        say(warnedEat === 1 ? "AT THE BASE!" : "HELP THE BASE!", onScreen ? "Shoot the red-light ones!" : "Follow the arrow back!", "miss");
      }
    }
    baseSeen = hp;
  }
  function stepCalls(dt) {
    if (callT > 0) callT -= dt;
    if (callT <= 0 && callQ.length && !cinema.playing) {
      const c = callQ.shift();
      ui.call(c[0], c[1], c[2]);
      callT = 2.3;
    }
  }

  return {
    build, enter, start,
    update(dt, t) {
      hints.tick(dt);
      dk.update(dt, t);
      guide(dt);
      stepCalls(dt);
    },
    exit() {
      hardStop();
      step = "boot";
      if (dk) { dk.commit(); dk.disable(); dk.reset(); }
      if (cap) cap.visible = false;
      restoreFort();
      player.hidden = false;
    },
    onAction(name) {
      if (dk && dk.onAction(name)) return true;
      return false;
    },
    state() {
      return { step, wave: waveN, cleared, overCount, startedAt, generalDown, kit: dk ? dk.state() : null, objective: hints.key, coins: A.coins, score: ctx.mg.score, seenPower: Object.keys(seenPower) };
    },
    skipTo(name) {
      if (step === "boot") return false;
      if (cinema.playing) cinema.skip();
      if (name === "intro") { intro(); return true; }
      if (name !== "shop") dk.closeShop();
      if (name === "shop") { dk.closeShop(); dk.reset(); dk.setBaseMax(BASE.hp, true); dk.enable(); openShop(Math.max(FIRST, waveN || FIRST)); return true; }
      const wm = /^wave(\d+)$/.exec(name);
      if (wm) { const n = Math.max(FIRST, Math.min(LAST, +wm[1])); dk.reset(); dk.setBaseMax(BASE.hp, true); dk.enable(); ui.showHud(true); startWave(n); if (n === LAST && cinema.playing) cinema.skip(); return true; }
      if (name === "busy") {
        dk.reset(); dk.setBaseMax(BASE.hp, true); dk.enable(); startWave(LAST - 1);
        const P = ["shield", "boots", "jet", "giant", "heal", null];
        for (let k = 0; k < 40; k++) { const sp = SPAWNS[k % 4], r = sp.route[sp.route.length - 1]; dk.spawn(TYPES[k % 9], r.x + (k % 5) - 2, r.z - (k % 4), { route: null, face: sp.face, slot: sp.slot, power: P[k % 6] }); }
        return true;
      }
      if (name === "boss") { dk.reset(); dk.setBaseMax(BASE.hp, true); dk.enable(); ui.showHud(true); startWave(LAST); if (cinema.playing) cinema.skip(); return true; }
      if (name === "bosshalf" || name === "bossdown") {
        if (step !== "wave" || waveN !== LAST || !dk.boss) { dk.reset(); dk.setBaseMax(BASE.hp, true); dk.enable(); startWave(LAST); if (cinema.playing) cinema.skip(); }
        const B = dk.boss;
        if (!B) return false;
        if (name === "bossdown") { dk.killAll(false); return true; }
        // phase 2: the General down to just over half, then one real shot through the kit's damage path (onFire at him)
        const t = dk.targets.find((x) => x.isBoss);
        if (t) t.hp = Math.min(t.hp, t.max * 0.5 + 5);
        const f = ctx.abilities.shoot && ctx.abilities.shoot.onFire;
        if (t && f) { player.teleport(t.x + 1.5, t.z + 6.5, PI); f({ x: t.x + 1.5, y: player.y + 1.2, z: t.z + 6.5 }, -0.225, -0.974, t, 6.7); }
        return true;
      }
      if (name === "cleared") { if (step !== "wave") startWave(Math.max(FIRST, waveN || FIRST)); dk.killAll(true, true); return true; }
      if (name === "over") { if (step !== "wave") startWave(Math.max(FIRST, waveN || FIRST)); dk.hitBase(1e6); return true; }
      if (name === "victory") { waveN = LAST; dk.commit(); victory(); return true; }
      if (name === "done") { win(); return true; }
      return false;
    },
    win,
    STEPS,
  };
}
