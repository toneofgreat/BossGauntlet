// mg8.js - MINIGAME 8: DEFEND THE BASE: WAVES 21-30 (MINIGAMES.md Part B "M8", STORY5.md 8).
// The sky over the base glitches into rainbow static and the UNREAL platypie come: glitches (teleport), splitters
// (poof into two little ones), phantoms (go see-through), Rainbow Megas and Void Waddlers (grenades don't work on
// them), 60 % of them wearing power-ups (20 % of those wear TWO; the UNREAL "prism" one blocks the last weapon that hit
// it). Bosses: THE UNREAL KING (wave 25: teleports, rainbow beam, splits into 3 clones) and THE PLATYPUS OF EVERYTHING
// (wave 30: giant -> floats and rains glitch cubes -> small and fast). The shop sells the UNREAL weapons. You are the
// HUMAN soldier; every platypus poofs into a plush toy (bloodless). Coins and weapons come from M6 / M7 (the armory)
// and stay. Built on the DEFENSE KIT (kit-defense.js); the wave table is here, the sky + giant plush in mg8-sky.js,
// the music + sounds in mg8-sound.js.
//
// Beats (STEPS): intro (the sky glitches, three glitches blink toward the base, the sergeant explains) -> shop ->
// wave (21..30, a shop between every two) -> victory (the biggest plush toy in history lands on HQ) -> done
// ("THE BASE IS SAFE. FOREVER. PROBABLY."). The base falls -> GAME OVER card: "Try wave N again" (coins and weapons are
// safe) or back to the minigames. CONTINUE from the minigame menu (ctx.levelOpts.cont.wave, 21..30) starts at the shop
// before that wave.
// Board: the coins you have when you win (ctx.mg.setScore after the wave-30 boss coins are banked).
// Test hooks (skipTo): "intro", "shop", "wave21".."wave30", "busy" (wave 29 with a full field: the budget probe),
// "boss25", "clones" (the Unreal King split into 3), "boss30", "boss30p2" (floating, raining), "boss30p3", "cleared"
// (poof the current wave), "over" (the base falls), "victory", "done".
import { createFort16 } from "../fort16.js";
import { createDefenseKit } from "./kit-defense.js";
import { waveCoins, BOSSES } from "./kit-defense-data.js";
import { createHints, createGen, fmtInt, sharedKing } from "./mgkit.js";
import { createSky8 } from "./mg8-sky.js";
import { createSound8 } from "./mg8-sound.js";

export const meta = { n: 8, title: "DEFEND THE BASE: WAVES 21–30", kicker: "MINIGAME 8", board: "coins" };

const STEPS = ["intro", "shop", "wave", "victory", "done"];
const PI = Math.PI;
const FIRST = 21, LAST = 30;
// the base under a glitched sky: bright, a little violet (the fort's own env is dusk / night)
const GLITCH_ENV = { background: 0x6a4f96, fog: [0x9a86c4, 50, 165], hemi: [0xf0e6ff, 0x5c5060, 1.12], sun: [0xfff2fa, 1.5], sunDir: [-0.45, 0.8, 0.4], far: 170 };
// spawn points: 0 the inner vehicle gate, 1 the barracks door, 2 the east wall breach, 3 the west gate (M7+)
const SPAWNS = [
  { x: 12, z: 46.5, route: [{ x: 12, z: 55 }, { x: 11.5, z: 63 }, { x: 10.5, z: 74 }], face: "south", slot: [7.5, 15.3] },
  { x: -8, z: 60.5, route: [{ x: -8, z: 65.5 }, { x: -9.5, z: 72 }, { x: -6, z: 80 }], face: "south", slot: [2.6, 8.5] },
  { x: 36.6, z: 80, route: [{ x: 28, z: 79.5 }, { x: 21, z: 79 }], face: "south", slot: [11, 15.3] },
  { x: -36, z: 80, route: [{ x: -28, z: 80 }, { x: -17, z: 81 }, { x: -5, z: 82 }], face: "south", slot: [2.6, 7.5] },
];
const PADS = [{ x: -2, z: 84 }, { x: 21.5, z: 86.5 }];
const BASE = { x0: 2, x1: 16, z0: 86, z1: 96, hp: 200, name: "BASE", door: { x: 6.5, z: 83.2, yaw: PI } };
const HQ_ROOF = { x: 9, y: 6.9, z: 91 };
// the open faces of the fort's roofed sheds (Big Bertha's shed x 26..36 z 66..76 opens west; the two motor-pool sheds
// open east): the high camera looks down through their roofs, so a soldier who walks in vanishes from the screen.
// While M8 runs a row of invisible posts closes each opening (removed again in restoreFort; Level 16 needs them open).
const KEEP_OUT = [{ x: 25.55, z0: 66.2, z1: 75.8 }, { x: -25.55, z0: 22.2, z1: 29.8 }, { x: -25.55, z0: 31.2, z1: 38.8 }];
// "M7 mix" = wave 19 of M7 (waddler, sprinter, chonk, spitter, digger, medic, bruiser, hopper, bomber), scaled per wave
const M7_MIX = [30, 20, 12, 10, 8, 6, 8, 10, 10];
const MIX_TYPES = ["waddler", "sprinter", "chonk", "spitter", "digger", "medic", "bruiser", "hopper", "bomber"];
const MIX_START = [0.5, 4, 8, 6, 10, 12, 14, 9, 16];
const UNREAL_TYPES = ["glitch", "splitter", "phantom", "mega", "void"];
const UNREAL_START = [2, 7, 11, 22, 16];
// the wave table (MINIGAMES.md M8): mix scale, glitch, splitter, phantom, mega, void, clear bonus, boss
const TABLE = [
  [0.6, 6, 0, 0, 0, 0, 300, null], [0.6, 6, 6, 0, 0, 0, 320, null], [0.6, 6, 6, 6, 0, 0, 340, null], [0.6, 8, 6, 6, 2, 0, 360, null],
  [0.3, 12, 0, 8, 0, 0, 0, "unrealKing"],
  [0.5, 6, 6, 6, 2, 4, 400, null], [0.5, 8, 8, 8, 3, 4, 420, null], [0.5, 10, 10, 10, 4, 5, 440, null], [0.5, 12, 12, 12, 5, 6, 460, null],
  [0.3, 8, 8, 8, 2, 2, 0, "everything"],
];
// power-ups: 60 % of the platypie wear one (equal odds), 20 % of those wear two
const POWERS = { shield: 0.1, boots: 0.1, jet: 0.1, giant: 0.1, heal: 0.1, prism: 0.1 };
const WINDOW = 50; // every group spreads its platypie over ~50 s from its start (the field cap of 40 queues the rest)
function waveDef(n) {
  const row = TABLE[n - FIRST], groups = [];
  for (let k = 0; k < 9; k++) {
    const c = Math.round(M7_MIX[k] * row[0]);
    if (c > 0) groups.push({ type: MIX_TYPES[k], count: c, at: MIX_START[k], every: Math.max(0.9, (WINDOW - MIX_START[k]) / c), powers: POWERS, double: 0.2 });
  }
  for (let k = 0; k < 5; k++) {
    const c = row[1 + k];
    if (c > 0) groups.push({ type: UNREAL_TYPES[k], count: c, at: UNREAL_START[k], every: Math.max(1.2, (WINDOW - UNREAL_START[k]) / c), powers: POWERS, double: 0.2 });
  }
  return { n, groups, bonus: row[6], boss: row[7], spawns: [0, 1, 2, 3] };
}
export const WAVES = TABLE.map((r, i) => waveDef(FIRST + i));
export const ECONOMY = WAVES.map((d) => waveCoins(d, true));
// what a new type looks like the first time it shows up (a callout, so a child learns them)
const NEW_TYPE = {
  21: ["GLITCHES!", "Blue + pink: they teleport forward. Keep shooting!"],
  22: ["SPLITTERS!", "Purple: they split into 2 little ones"],
  23: ["PHANTOMS!", "Pale ones go see-through: shoot when they are solid"],
  24: ["RAINBOW MEGA!", "Huge and tough: 120 coins! Use your best weapon"],
  26: ["VOID WADDLERS!", "Dark ones eat grenades: shoot them instead"],
};
const BOSS_TIP = {
  unrealKing: ["BOSS: THE UNREAL KING!", "Step out of the rainbow lines!"],
  everything: ["FINAL BOSS: THE PLATYPUS OF EVERYTHING!", "Step out of the red and pink circles!"],
};

export function createLevel(ctx) {
  const { THREE, player, ui, cinema, fx } = ctx;
  const A = ctx.mg.armory;
  const hints = createHints(ui, ctx), G = createGen(ctx);
  function M(name, a, b) { const m = ctx.music, f = m && m[name]; if (typeof f !== "function") return undefined; try { return f.call(m, a, b); } catch (e) { return undefined; } }
  function FX(name, a, b, c, d, e) { const f = fx && fx[name]; if (typeof f !== "function") return undefined; try { return f.call(fx, a, b, c, d, e); } catch (err) { return undefined; } }
  function AU(name, a, b) { const au = ctx.audio, f = au && au[name]; if (typeof f !== "function") return undefined; try { return f.call(au, a, b); } catch (e) { return undefined; } }

  let fort = null, dk = null, sky = null, S = null, king = null;
  let step = "boot", waveN = 0, musState = "", lastLeft = -1, beacon = null, overCount = 0, cleared = 0, startedAt = FIRST;
  let bossPhaseSeen = -1, bossHiddenSeen = false, floatK = 0, roofOff = false;
  const saved = { blockers: null, detached: [], colliders: [], on: [], skyVis: [], posts: [] };
  const P3 = { x: 0, y: 0, z: 0 };

  function build() {
    fort = ctx.shared("fort16", () => createFort16(ctx));
    S = ctx.shared("mg8sound", () => createSound8(ctx));
    sky = createSky8(ctx);
    king = sharedKing(ctx);
    dk = createDefenseKit(ctx, { world: fort, base: BASE, spawns: SPAWNS, pads: PADS, tier: 8, m: 8, maxAlive: 40, camYaw: PI });
    dk.onBaseFell = baseFell;
    dk.onLeftChange = paintGoal;
    dk.onBossDefeated = bossDefeated;
    // warm the shaders of the kit + the sky with the fort (no hitch on the first wave)
    try { fort.group.add(dk.group, sky.group); ctx.renderer.compile(fort.group, ctx.camera); } catch (e) { /* compiled on first sight */ }
    fort.group.remove(dk.group, sky.group);
    if (ctx.debug) ctx.debug.mg8 = { fort, dk, sky, WAVES, ECONOMY, get step() { return step; }, get wave() { return waveN; } };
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
    fort.camBlockers = []; // the high camera looks over the roofs: never pull it in front of a wall
    fort.reset();
    fort.setNight(0, 0);
    for (let i = 0; i < 4; i++) { fort.searchlights[i].on = false; fort.searchlights[i].track(null); }
    fort.innerGate.open(1); fort.innerGate.k = 0.99;
    fort.farDoor.open(true); fort.farDoor.k = 0.99;
    // the fort's own dusk sky makes way for the glitch sky
    saved.skyVis.length = 0;
    for (const c of fort.group.children) if (c.name === "fortSky") { saved.skyVis.push(c, c.visible); c.visible = false; }
    sky.reset();
    sky.placeTiles(fort.heightAt);
    fort.group.add(dk.group, sky.group);
    removePosts();
    if (fort.colliders) {
      for (const K of KEEP_OUT) for (let z = K.z0; z <= K.z1 + 0.01; z += 0.8) { const c = { x: K.x, z, r: 0.45, on: true, mg8: true }; fort.colliders.push(c); saved.posts.push(c); }
    }
  }
  function removePosts() {
    if (!saved.posts.length) return;
    if (fort && fort.colliders) for (let i = fort.colliders.length - 1; i >= 0; i--) if (fort.colliders[i].mg8) fort.colliders.splice(i, 1);
    saved.posts.length = 0;
  }
  function restoreFort() {
    if (!fort) return;
    fort.group.remove(dk.group, sky.group);
    removePosts();
    for (let i = 0; i < saved.skyVis.length; i += 2) saved.skyVis[i].visible = saved.skyVis[i + 1];
    saved.skyVis.length = 0;
    if (saved.blockers) { fort.camBlockers = saved.blockers; saved.blockers = null; }
    for (const c of saved.detached) fort.group.add(c);
    saved.detached.length = 0;
    for (let i = 0; i < saved.colliders.length; i++) saved.colliders[i].on = saved.on[i];
    saved.colliders.length = 0; saved.on.length = 0;
    undressKing();
    roofOff = false;
    fort.reset();
  }

  function clearBeacon() { if (beacon && beacon.remove) beacon.remove(); beacon = null; }
  function mus(state, intensity) {
    if (musState !== state) { musState = state; M("play", state, { at: "bar", intensity }); }
    else if (intensity !== undefined) M("setIntensity", intensity, 1.5);
  }

  // Everything back to a clean beat. Every beat starter begins here.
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
    if (dk) { dk.commit(); dk.stopWave(true); dk.avatar.cheer(false); dk.avatar.salute(false); }
    undressKing();
    floatK = 0; bossPhaseSeen = -1; bossHiddenSeen = false;
    lastLeft = -1;
  }

  function enter() {
    step = "intro";
    waveN = 0; overCount = 0; cleared = 0; musState = "";
    ctx.setWorld(fort);
    borrowFort();
    ctx.setEnv(GLITCH_ENV, 0);
    FX("setGround", fort.heightAt, null);
    dk.reset();
    const d = BASE.door;
    player.teleport(d.x, d.z, PI);
    dk.enable();
    player.enabled = false;
    ui.showHud(false);
    const cont = ctx.levelOpts && ctx.levelOpts.cont;
    startedAt = cont && cont.wave >= FIRST && cont.wave <= LAST ? cont.wave | 0 : FIRST;
  }

  function start() {
    cinema.titleCard({ kicker: "MINIGAME 8", title: meta.title }, () => {
      if (startedAt > FIRST) { cinema.fade("clear", 0.8); openShop(startedAt); return; }
      intro();
    });
  }

  // ---- INTRO: the sky glitches, three glitch platypie blink toward the base, the sergeant explains
  function intro() {
    hardStop();
    step = "intro";
    const g = G.gen;
    for (let k = 0; k < 3; k++) { const e = dk.spawn("glitch", SPAWNS[0].x + (k - 1) * 1.2, SPAWNS[0].route[1].z - k * 2, { route: SPAWNS[0].route.slice(2), face: "south", slot: SPAWNS[0].slot, quiet: true }); if (e) e.speed = 1.2; }
    mus("glitch", 0.3);
    cinema.fade("clear", 0.9);
    sky.glitch(1); S.glitch(0);
    G.after(3.2, () => { sky.glitch(0.8); S.glitch(0.3); });
    cinema.play([
      // looking up at the glitching sky over the yard, then down to the gate
      { shot: { pos: [9, 4, 80], look: [10, 16, 50], to: { pos: [9.5, 8, 73], look: [11, 0.5, 58] }, dur: 4.5 }, hold: false },
      { caption: "Look at the sky... it's GLITCHING! The UNREAL platypie are coming!", who: "Sergeant", dur: 3.4 },
      { caption: "They teleport, split and go see-through. Waves 21 to 30, and two BOSSES!", who: "Sergeant", dur: 3.6 },
      { shot: { pos: [11, 4.5, 76], look: [6.5, 1.3, 83], dur: 0 }, hold: false },
      { caption: "Your coins and weapons came with you. The shop has UNREAL weapons now!", who: "Sergeant", dur: 3.4 },
    ], {
      onSkip() { /* the shop beat sets everything up */ },
      onDone() { if (g !== G.gen) return; dk.reset(); dk.enable(); openShop(FIRST); },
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
    mus("glitch", 0.25);
    const boss = TABLE[n - FIRST][7];
    const title = n === FIRST ? "SHOP: UNREAL WEAPONS!" : "SHOP: WAVE " + (n - 1) + " CLEARED";
    dk.openShop(() => startWave(n), { title, readyLabel: (boss ? "READY! BOSS wave " : "READY! Start wave ") + n });
    ui.setObjective(boss ? "Shop: get ready for the BOSS, then READY!" : "Shop: buy weapons, then READY!", ctx.touch ? "tap a card · READY" : "1-9 / arrows + Enter: buy · R: ready");
    hints.set(ctx.touch ? "Tap a card to buy it (or to hold that weapon). Then tap READY!" : "Click a card (or press its number, or arrows + Enter) to buy. Then press R (READY).",
      "The Rainbow Minigun shoots 20 times a second. Saving up for the Reality Eraser? It erases a whole line! Then press READY.");
  }

  // ---- WAVE n
  function startWave(n) {
    hardStop();
    step = "wave";
    waveN = n;
    cinema.fade("clear", 0.3);
    ui.showHud(true);
    player.enabled = !dk.down;
    ui.setWave("WAVE " + n + " / " + LAST);
    const def = WAVES[n - FIRST];
    ui.banner("WAVE " + n, def.boss ? (n === LAST ? "THE FINAL BOSS!" : "A BOSS is coming!") : "Protect the base!", 2.2);
    AU("robotBeep", 2); S.zap(0); sky.glitch(0.7);
    const g = G.gen;
    if (NEW_TYPE[n]) G.after(2.6, () => { if (g === G.gen) { ui.call(NEW_TYPE[n][0], NEW_TYPE[n][1], "good"); S.glitch(0); } });
    if (n === 22) G.after(9, () => { if (g === G.gen) ui.call("PRISM POWER-UP!", "A pink-ring one blocks the weapon that hit it: switch weapons!", "good"); });
    if (def.boss && BOSS_TIP[def.boss]) G.after(1.2, () => { if (g === G.gen) ui.call(BOSS_TIP[def.boss][0], BOSS_TIP[def.boss][1], "miss"); });
    if (!def.boss) mus("glitch", Math.min(1, 0.5 + (n - FIRST) * 0.06));
    lastLeft = -1;
    warnedEat = 0; baseSeen = dk.baseHp;
    dk.startWave(def, (info) => waveCleared(n, info));
    if (def.boss) musState = "boss"; // the kit plays "boss" when it spawns one
    paintGoal(dk.wave.left);
    if (def.boss) {
      hints.set(ctx.touch ? "Hold the red Fire button near the BOSS. Move out of the coloured lines and circles on the ground!" : "Point at the BOSS and hold F or the mouse. Move out of the coloured lines and circles on the ground!",
        "The boss is big: use your strongest weapon (1-5). Turrets and grenades help with the little ones.");
    } else {
      hints.set(ctx.touch ? "Hold the red Fire button: it aims by itself. Shoot the platypie before they reach the base!" : "Hold F or the left mouse button to shoot. Point the mouse at the platypie!",
        "Stand near the base and shoot the ones closest to it. The arrow at the top shows the next one. " + (ctx.touch ? "The green button throws a grenade." : "Hold Q to throw a grenade."));
    }
  }
  function paintGoal(left) {
    if (step !== "wave") return;
    if (left === lastLeft) return;
    if (lastLeft >= 0 && left < lastLeft) hints.progressed();
    lastLeft = left;
    const b = dk.boss;
    const keys = ctx.touch ? "Fire · green = grenade" : "F / mouse: shoot · Q: grenade · 1-5: weapons";
    // (left counts the boss too: "Poof the BOSS! 54 to go" read as 54 hits on the boss)
    if (b && b.hp > 0) hints.objective("b" + waveN + "-" + left, "Poof the BOSS" + (left > 1 ? " + " + (left - 1) + " more" : "") + "!", keys);
    else hints.objective("w" + waveN + "-" + left, "Protect the base! " + left + (left === 1 ? " platypus" : " platypie") + " left", keys);
  }
  function waveCleared(n, info) {
    if (step !== "wave") return;
    cleared = n;
    clearBeacon(); ui.setPing(null);
    const def = WAVES[n - FIRST];
    const bossCoins = def.boss && BOSSES[def.boss] ? BOSSES[def.boss].coins : 0;
    ui.call("WAVE " + n + " CLEARED!", (bossCoins ? "+" + fmtInt(bossCoins) + " BOSS COINS" : "+" + info.bonus + " bonus") + (info.perfect ? "  +25 PERFECT DEFENSE" : ""), info.perfect ? "perfect" : "good");
    AU("checkpoint");
    P3.x = player.x; P3.y = player.y + 1.6; P3.z = player.z;
    FX("confetti", P3, null, 40);
    dk.avatar.cheer(true);
    const g = G.gen;
    if (n >= LAST) { step = "victory"; G.after(1.6, () => { if (g === G.gen) victory(); }); return; }
    step = "cleared";
    G.after(2.4, () => { if (g === G.gen) openShop(n + 1); });
  }
  function bossDefeated(id) {
    // the kit switches back to "combat": M8 plays its own glitch state
    musState = "";
    if (step === "wave") mus("glitch", 0.8);
    S.sparkle(); sky.glitch(1);
    undressKing();
    floatK = 0;
    ui.call(id === "everything" ? "THE PLATYPUS OF EVERYTHING IS A PLUSHIE!" : "THE UNREAL KING IS A PLUSHIE!", "Poof the last ones!", "perfect");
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
        if (!retry) return; // the engine leaves
        ctx.mg.retry();
        dk.reset();
        dk.enable();
        openShop(n);
      });
    });
  }

  // ---- VICTORY: the biggest plush toy in history lands on HQ with a squeak; the sergeant salutes
  function victory() {
    hardStop();
    step = "victory";
    player.enabled = false;
    dk.commit();
    ctx.mg.setScore(A.coins);
    const g = G.gen;
    dk.avatar.salute(true);
    AU("victory");
    mus("glitch", 0.35);
    sky.glitch(1);
    G.after(0.9, () => {
      sky.plush.drop(HQ_ROOF.x, HQ_ROOF.y, HQ_ROOF.z, () => {
        S.squeak(); AU("cushionHit"); cinema.shake(0.03, 0.6);
        P3.x = HQ_ROOF.x; P3.y = HQ_ROOF.y + 3; P3.z = HQ_ROOF.z - 3; FX("confetti", P3, null, 90);
        FX("cushionPuff", HQ_ROOF.x, HQ_ROOF.y + 1, HQ_ROOF.z - 4, 3);
      });
    });
    for (let k = 0; k < 4; k++) G.after(3 + k * 0.5, () => { P3.x = HQ_ROOF.x + (Math.random() - 0.5) * 10; P3.y = HQ_ROOF.y + 5; P3.z = HQ_ROOF.z - 4 - Math.random() * 4; FX("confetti", P3, null, 60); });
    cinema.play([
      { shot: { pos: [8.5, 7, 70], look: [9, 8, 90], to: { pos: [10, 9, 66], look: [9, 9, 90] }, dur: 7 }, hold: false },
      { caption: "Look up! THE PLATYPUS OF EVERYTHING is coming down...", who: "Sergeant", dur: 3 },
      { caption: "...as the BIGGEST PLUSH TOY IN HISTORY! *squeak*", who: "Sergeant", dur: 3.4 },
      { shot: { pos: [player.x - 2.2, player.y + 2.3, player.z - 3.6], look: [player.x, player.y + 1.3, player.z], to: { pos: [player.x + 2.5, player.y + 3.2, player.z - 5.5] }, dur: 4.5 }, hold: false },
      { caption: "Thirty waves, soldier. THE BASE IS SAFE. Forever. Probably.", who: "Sergeant", dur: 3 },
      { caption: "You kept " + fmtInt(A.coins) + " coins. That's a LOT of coins.", who: "Sergeant", dur: 2.8 },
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
    cinema.endCard("THE BASE IS SAFE. FOREVER. PROBABLY.", { hold: 3.2, sub: "MINIGAME 8 COMPLETE" }, () => ctx.complete());
  }

  // ---- per frame: the danger marker (the platypus closest to the base, or the boss) + hints + boss callouts
  const vT = new THREE.Vector3(), SCR = { x: 0, y: 0, visible: false };
  let baseSeen = 200, warnedEat = 0;
  // the shared "mgKing" model is re-coloured while an M8 boss wears it (the kit only adds a little gear prop): the Unreal
  // King glows violet, THE PLATYPUS OF EVERYTHING cycles through the rainbow. Always put back (other minigames share it).
  let dressed = "";
  function furMat() { const m = king && king.meshes && king.meshes[0]; return m && m.material && m.material.emissive ? m.material : null; }
  function dressKing(id, t) {
    const mat = furMat(); if (!mat) return;
    if (dressed !== id) { dressed = id; mat.color.setHex(id === "everything" ? 0xffc4f0 : 0xc8b4ff); }
    if (id === "everything") mat.emissive.setHSL((t * 0.12) % 1, 0.9, 0.22);
    else mat.emissive.setHSL(0.74 + Math.sin(t * 2) * 0.04, 0.85, 0.12);
  }
  function undressKing() {
    if (king) king.group.position.y = 0;
    if (!dressed) return;
    dressed = "";
    const mat = furMat(); if (mat) { mat.color.setHex(0xffffff); mat.emissive.setHex(0x000000); }
  }
  function bossWatch(dt, t) {
    const b = dk.boss;
    if (!b) { if (floatK > 0 || dressed) { floatK = 0; undressKing(); } return; }
    dressKing(b.id, t);
    if (b.phase !== bossPhaseSeen) {
      if (bossPhaseSeen >= 0) { sky.glitch(1); S.warp(0); }
      bossPhaseSeen = b.phase;
      if (b.id === "everything" && b.phase === 1) ui.call("IT'S FLOATING!", "Glitch cubes fall: step out of the pink circles!", "miss");
      if (b.id === "everything" && b.phase === 2) ui.call("SMALL AND FAST!", "Watch the red lines: step aside!", "miss");
      lastLeft = -1; paintGoal(dk.wave.left);
    }
    if (b.hidden && !bossHiddenSeen) { bossHiddenSeen = true; ui.call("HE SPLIT INTO 3!", "Poof all three clones!", "miss"); S.warp(0); sky.glitch(1); }
    // THE PLATYPUS OF EVERYTHING floats in phase 2 (cosmetic: the kit keeps its ground position for hits)
    const want = b.id === "everything" && b.phase === 1 && b.hp > 0 ? 1 : 0;
    floatK += (want - floatK) * Math.min(1, dt * 2);
    if (floatK > 0.002) king.group.position.y += floatK * (2.4 + Math.sin(t * 1.6) * 0.5);
  }
  function guide() {
    if (step !== "wave") return;
    const e = dk.threat();
    if (!e) { clearBeacon(); ui.setPing(null); return; }
    const near = Math.max(0, Math.max(BASE.x0 - e.x, e.x - BASE.x1, 0) + Math.max(BASE.z0 - e.z, e.z - BASE.z1, 0));
    if (near < 7 && !e.isBoss) {
      if (!beacon) beacon = FX("beacon", e.x, e.y, e.z, 0xff5a5a) || null;
      else if (beacon.set) beacon.set(e.x, e.y, e.z);
    } else clearBeacon();
    ctx.project(vT.set(e.x, e.y + 0.4, e.z), SCR);
    const W = window.innerWidth, H = window.innerHeight;
    const onScreen = SCR.visible && SCR.x > W * 0.04 && SCR.x < W * 0.96 && SCR.y > H * 0.08 && SCR.y < H * 0.9;
    const eating = near < 1.6;
    if (!onScreen) ui.setPing(ctx.bearing(e.x, e.z), 1, eating ? "danger" : "sound"); else ui.setPing(null);
    const hp = dk.baseHp;
    if (hp < baseSeen - 0.01) {
      if ((warnedEat === 0 && hp < dk.baseMax - 4) || (warnedEat === 1 && hp < dk.baseMax * 0.5)) {
        warnedEat++;
        ui.call(warnedEat === 1 ? "AT THE BASE!" : "HELP THE BASE!", onScreen ? "Shoot the red-light ones!" : "Follow the arrow back!", "miss");
      }
    }
    baseSeen = hp;
  }

  function toDoor() { const d = BASE.door; player.teleport(d.x, d.z, PI); }
  function bossHook(n) { dk.reset(); dk.enable(); toDoor(); ui.showHud(true); startWave(n); }
  // tests: bring the boss down to `frac` of its health with real shots through the kit (so its phase logic runs)
  function bossTo(frac) {
    const b = dk.targets.find((x) => x.isBoss && x.alive);
    const sh = ctx.abilities.shoot;
    if (!b || !sh || typeof sh.onFire !== "function") return false;
    b.hp = Math.max(1, b.max * frac + 1);
    player.teleport(b.x, b.z + 6, PI);
    const dx = b.x - player.x, dz = b.z - player.z, d = Math.hypot(dx, dz) || 1;
    P3.x = player.x; P3.y = player.y + 1.2; P3.z = player.z;
    for (let k = 0; k < 4 && b.alive && b.hp > b.max * frac; k++) sh.onFire(P3, dx / d, dz / d, b, d);
    return true;
  }

  return {
    build, enter, start,
    update(dt, t) {
      hints.tick(dt);
      dk.update(dt, t);
      if (step === "wave" || step === "cleared") bossWatch(dt, t);
      // the high camera sits over HQ while the soldier guards its front: fade the HQ's upper storey + roof (the fort's
      // own cut-away shells) so it never hides him; back to normal for the cutscenes (the plush lands on that roof)
      const roof = (step === "wave" || step === "shop" || step === "cleared") && player.z > 80.5;
      if (roof !== roofOff) { roofOff = roof; fort.setRoofs(roof ? 0.12 : null); }
      sky.update(dt, t, ctx.camera);
      guide();
    },
    exit() {
      hardStop();
      step = "boot";
      if (dk) { dk.commit(); dk.disable(); dk.reset(); }
      if (sky) sky.reset();
      restoreFort();
      player.hidden = false;
    },
    onAction(name) {
      if (dk && dk.onAction(name)) return true;
      return false;
    },
    state() {
      return { step, wave: waveN, cleared, overCount, startedAt, kit: dk ? dk.state() : null, objective: hints.key, coins: A.coins, score: ctx.mg.score, plush: sky ? sky.plush.state : null, floatK };
    },
    skipTo(name) {
      if (step === "boot") return false;
      if (cinema.playing) cinema.skip();
      if (name === "intro") { intro(); return true; }
      if (name !== "shop") dk.closeShop();
      if (name === "shop") { dk.closeShop(); dk.reset(); dk.enable(); openShop(Math.max(FIRST, waveN || FIRST)); return true; }
      const wm = /^wave(\d+)$/.exec(name);
      if (wm) { const n = Math.max(FIRST, Math.min(LAST, +wm[1])); dk.reset(); dk.enable(); toDoor(); ui.showHud(true); startWave(n); return true; }
      if (name === "busy") {
        dk.reset(); dk.enable(); toDoor(); startWave(29);
        // fill the field at once (the busiest moment: 40 platypie of every kind, powered, plush everywhere)
        const kinds = UNREAL_TYPES.concat(MIX_TYPES), pw = ["shield", "jet", "giant", "heal", "prism", "boots", null];
        for (let k = 0; k < 40; k++) { const sp = SPAWNS[k % 4], end = sp.route[sp.route.length - 1]; dk.spawn(kinds[k % kinds.length], end.x + (k % 5) - 2, end.z - (k % 4), { route: null, face: sp.face, slot: sp.slot, power: pw[k % pw.length] }); }
        return true;
      }
      if (name === "boss25") { bossHook(25); return true; }
      if (name === "boss30") { bossHook(30); return true; }
      if (name === "clones" || name === "boss30p2" || name === "boss30p3") {
        bossHook(name === "clones" ? 25 : 30);
        bossTo(name === "boss30p3" ? 0.3 : name === "boss30p2" ? 0.62 : 0.48);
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
