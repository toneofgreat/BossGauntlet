// mg6.js - MINIGAME 6: DEFEND THE BASE: WAVES 1-10 (MINIGAMES.md Part B "M6", STORY5.md 6).
// You are a HUMAN SOLDIER protecting HQ (the fort16 base, seen from the other side) from ten waves of platypie.
// Every platypus you hit poofs into a plush toy and pays coins; between waves the SHOP sells better weapons and
// upgrades. Coins and weapons live in the persistent armory (carry to M7 and M8). Built on the DEFENSE KIT
// (kit-defense.js); the wave table is here.
//
// Beats (STEPS): intro (the sergeant + three waddlers walking at the base) -> shop -> wave (1..10, a shop between
// every two) -> victory (the sergeant salutes, confetti) -> done ("THE BASE IS SAFE (FOR NOW).").
// The base falls -> GAME OVER card: "Try wave N again" (coins and weapons are safe) or back to the minigames.
// CONTINUE from the minigame menu (ctx.levelOpts.cont.wave) starts at the shop before that wave.
// Board: the coins you have when you win (ctx.mg.setScore after the wave-10 bonus is banked).
// Test hooks (skipTo): "intro", "shop", "wave1".."wave10", "busy" (wave 10 with a full field: the budget probe),
// "cleared" (poof the current wave), "over" (the base falls), "victory", "done", "kitboss" (the kit's boss, for M7/M8).
import { createFort16 } from "../fort16.js";
import { createDefenseKit } from "./kit-defense.js";
import { waveCoins } from "./kit-defense-data.js";
import { createHints, createGen, fmtInt } from "./mgkit.js";

export const meta = { n: 6, title: "DEFEND THE BASE: WAVES 1–10", kicker: "MINIGAME 6", board: "coins" };

const STEPS = ["intro", "shop", "wave", "victory", "done"];
const PI = Math.PI;
const LAST = 10;
// late-afternoon daylight over the base (fort16's own env is dusk / night)
const DAY = { background: 0xa8c6e4, fog: [0xc2d6e8, 45, 160], hemi: [0xe4ecff, 0x6a6446, 1.08], sun: [0xfff0d6, 1.55], sunDir: [-0.5, 0.78, 0.38], far: 170 };
// spawn points: 0 the inner vehicle gate, 1 the barracks door, 2 the east wall breach (from wave 5)
const SPAWNS = [
  { x: 12, z: 46.5, route: [{ x: 12, z: 55 }, { x: 11.5, z: 63 }, { x: 10.5, z: 74 }], face: "south", slot: [7.5, 15.3] },
  { x: -8, z: 60.5, route: [{ x: -8, z: 65.5 }, { x: -9.5, z: 72 }, { x: -6, z: 80 }], face: "south", slot: [2.6, 8.5] },
  { x: 36.6, z: 80, route: [{ x: 28, z: 79.5 }, { x: 21, z: 79 }], face: "south", slot: [11, 15.3] },
];
const PADS = [{ x: -2, z: 84 }, { x: 21.5, z: 86.5 }];
const BASE = { x0: 2, x1: 16, z0: 86, z1: 96, hp: 100, name: "BASE", door: { x: 6.5, z: 83.2, yaw: PI } };
// the wave table (MINIGAMES.md M6): waddler, sprinter, chonk, spitter, digger, medic, clear bonus
const TABLE = [
  [8, 0, 0, 0, 0, 0, 10], [10, 4, 0, 0, 0, 0, 20], [14, 6, 0, 0, 0, 0, 30], [12, 6, 2, 0, 0, 0, 40], [14, 6, 3, 3, 0, 0, 50],
  [16, 8, 4, 4, 0, 0, 60], [14, 8, 4, 4, 4, 0, 70], [18, 10, 5, 5, 5, 0, 80], [18, 10, 6, 6, 5, 3, 90], [22, 12, 8, 6, 6, 4, 100],
];
const TYPES = ["waddler", "sprinter", "chonk", "spitter", "digger", "medic"];
// when each kind starts in a wave (s) and how fast it comes (s between spawns): staggered, 0.9-1.6 s
const START = [0.5, 5, 9, 7, 11, 13], EVERY = [1.35, 1.5, 4.5, 3.2, 3.0, 4.0];
function waveDef(n) {
  const row = TABLE[n - 1], groups = [];
  for (let k = 0; k < 6; k++) if (row[k] > 0) groups.push({ type: TYPES[k], count: row[k], every: Math.max(0.9, EVERY[k] - n * 0.04), at: START[k] });
  return { n, groups, bonus: row[6], spawns: n >= 5 ? [0, 1, 2] : [0, 1] };
}
export const WAVES = TABLE.map((r, i) => waveDef(i + 1));
export const ECONOMY = WAVES.map((d) => waveCoins(d, true));
// what a new type looks like the first time it shows up (a callout, so a child learns them)
const NEW_TYPE = {
  2: ["SPRINTERS!", "Fast ones with a red stripe"], 4: ["CHONKS!", "Big and tough: 8 coins each"], 5: ["SPITTERS!", "Green stripe: they spit fluff. Step aside!"],
  7: ["DIGGERS!", "They dig under the ground and pop up at the base"], 9: ["MEDICS!", "White with a pink heart: they heal. Get them first!"],
};

export function createLevel(ctx) {
  const { THREE, player, ui, cinema, fx, cam } = ctx;
  const A = ctx.mg.armory;
  const hints = createHints(ui, ctx), G = createGen(ctx);
  function M(name, a, b) { const m = ctx.music, f = m && m[name]; if (typeof f !== "function") return undefined; try { return f.call(m, a, b); } catch (e) { return undefined; } }
  function FX(name, a, b, c, d, e) { const f = fx && fx[name]; if (typeof f !== "function") return undefined; try { return f.call(fx, a, b, c, d, e); } catch (err) { return undefined; } }
  function AU(name, a, b) { const au = ctx.audio, f = au && au[name]; if (typeof f !== "function") return undefined; try { return f.call(au, a, b); } catch (e) { return undefined; } }

  let fort = null, dk = null;
  let step = "boot", waveN = 0, musState = "", lastLeft = -1, beacon = null, overCount = 0, cleared = 0, startedAt = 1;
  const saved = { blockers: null, detached: [], colliders: [], on: [] };
  const P3 = { x: 0, y: 0, z: 0 };

  function build() {
    fort = ctx.shared("fort16", () => createFort16(ctx));
    dk = createDefenseKit(ctx, { world: fort, base: BASE, spawns: SPAWNS, pads: PADS, tier: 6, m: 6, maxAlive: 40, camYaw: PI });
    dk.onBaseFell = baseFell;
    dk.onLeftChange = paintGoal;
    // warm the shaders of the kit with the fort (no hitch on the first wave)
    try { fort.group.add(dk.group); ctx.renderer.compile(fort.group, ctx.camera); } catch (e) { /* compiled on first sight */ }
    fort.group.remove(dk.group);
    if (ctx.debug) ctx.debug.mg6 = { fort, dk, WAVES, ECONOMY, get step() { return step; }, get wave() { return waveN; } };
  }

  // ---- the shared fort16 world: everything changed here is undone in restoreFort() (MINIGAMES.md A4 "Shared worlds")
  function borrowFort() {
    saved.detached.length = 0;
    for (let i = fort.group.children.length - 1; i >= 0; i--) {
      const c = fort.group.children[i];
      if (c.name === "combat" || c.name === "tanks16" || c.name === "baby16") { saved.detached.push(c); fort.group.remove(c); }
    }
    // level 16's tanks stay parked in the motor pool (their colliders would block nothing we see): switch them off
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
    fort.innerGate.open(1); fort.innerGate.k = 0.99; // k just below want: the next fort update switches the gate wall off
    fort.farDoor.open(true); fort.farDoor.k = 0.99;
    fort.group.add(dk.group);
  }
  function restoreFort() {
    if (!fort) return;
    fort.group.remove(dk.group);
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
    lastLeft = -1;
  }

  function enter() {
    step = "intro";
    waveN = 0; overCount = 0; cleared = 0; musState = "";
    ctx.setWorld(fort);
    borrowFort();
    ctx.setEnv(DAY, 0);
    FX("setGround", fort.heightAt, null);
    dk.reset();
    const d = BASE.door;
    player.teleport(d.x, d.z, PI);
    dk.enable();
    player.enabled = false;
    ui.showHud(false);
    const cont = ctx.levelOpts && ctx.levelOpts.cont;
    startedAt = cont && cont.wave >= 1 && cont.wave <= LAST ? cont.wave | 0 : 1;
  }

  function start() {
    cinema.titleCard({ kicker: "MINIGAME 6", title: meta.title }, () => {
      if (startedAt > 1) { cinema.fade("clear", 0.8); openShop(startedAt); return; }
      intro();
    });
  }

  // ---- INTRO: the yard from above, three waddlers come through the gate, the sergeant explains
  function intro() {
    hardStop();
    step = "intro";
    const g = G.gen;
    for (let k = 0; k < 3; k++) { const e = dk.spawn("waddler", SPAWNS[0].x + (k - 1) * 0.8, SPAWNS[0].route[1].z - k * 1.6, { route: SPAWNS[0].route.slice(2), face: "south", slot: SPAWNS[0].slot, quiet: true }); if (e) e.speed = 1.3; }
    mus("combat", 0.25);
    cinema.fade("clear", 0.9);
    cinema.play([
      // starts just in front of the HQ wall (from z 100 the flat HQ roof filled half the picture, most of a phone screen)
      { shot: { pos: [8, 11, 85], look: [9, 0, 66], to: { pos: [9.5, 7, 71], look: [11, 0.5, 58] }, dur: 4.5 }, hold: false },
      { caption: "Here they come! Shoot them with the foam blaster: they poof into plush toys.", who: "Sergeant", dur: 3.8 },
      { shot: { pos: [11, 4.5, 76], look: [6.5, 1.3, 83], dur: 0 }, hold: false },
      { caption: "Every one gives you coins. Spend coins on better weapons between waves!", who: "Sergeant", dur: 3.8 },
    ], {
      onSkip() { /* the shop beat sets everything up */ },
      onDone() { if (g !== G.gen) return; dk.reset(); dk.enable(); openShop(1); },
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
    if (player.enabled === false && !dk.down) { /* the shop keeps the soldier still */ }
    ui.setWave("WAVE " + n + " / " + LAST);
    mus("combat", 0.2);
    dk.openShop(() => startWave(n), { title: n === 1 ? "SHOP: GET READY!" : "SHOP: WAVE " + (n - 1) + " CLEARED", readyLabel: "READY! Start wave " + n });
    ui.setObjective("Shop: buy weapons, then READY!", ctx.touch ? "tap a card · READY" : "1-9 buy · R ready");
    hints.set(ctx.touch ? "Tap a card to buy it (or to hold that weapon). Then tap READY!" : "Press a number (or click a card) to buy. Then press R (READY).",
      "Coins come from poofing platypie. Buy the Foam Rifle first: it is fast! Then press READY.");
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
    ui.banner("WAVE " + n, n === LAST ? "The last wave! Hold the base!" : "Protect the base!", 2.2);
    if (NEW_TYPE[n]) { const g = G.gen; G.after(2.6, () => { if (g === G.gen) ui.call(NEW_TYPE[n][0], NEW_TYPE[n][1], "good"); }); }
    mus("combat", Math.min(1, 0.45 + n * 0.055));
    lastLeft = -1;
    warnedEat = 0; baseSeen = dk.baseHp;
    dk.startWave(WAVES[n - 1], (info) => waveCleared(n, info));
    paintGoal(dk.wave.left);
    hints.set(ctx.touch ? "Hold the red Fire button: it aims by itself. Shoot the platypie before they reach the base!" : "Hold F or the left mouse button to shoot. Point the mouse at the platypie!",
      "Stand near the base and shoot the ones closest to it. The arrow at the top shows the next one. " + (ctx.touch ? "The green button throws a grenade." : "Hold Q to throw a grenade."));
  }
  function paintGoal(left) {
    if (step !== "wave") return;
    if (left === lastLeft) return;
    if (lastLeft >= 0 && left < lastLeft) hints.progressed();
    lastLeft = left;
    // short on purpose: the wave number is on the WAVE pill right under it, and the desktop pill cut a longer line
    // off before the count ("Protect the base! Wave 3 / 10 — ...")
    hints.objective("w" + waveN + "-" + left, "Protect the base! " + left + (left === 1 ? " platypus" : " platypie") + " left", ctx.touch ? "Fire · green = grenade" : "F / mouse: shoot · Q: grenade · 1-5: weapons");
  }
  function waveCleared(n, info) {
    if (step !== "wave") return;
    cleared = n;
    clearBeacon(); ui.setPing(null);
    ui.call("WAVE " + n + " CLEARED!", "+" + info.bonus + " bonus" + (info.perfect ? "  +25 PERFECT DEFENSE" : ""), info.perfect ? "perfect" : "good");
    AU("checkpoint");
    P3.x = player.x; P3.y = player.y + 1.6; P3.z = player.z;
    FX("confetti", P3, null, 40);
    dk.avatar.cheer(true);
    const g = G.gen;
    if (n >= LAST) { step = "victory"; G.after(1.6, () => { if (g === G.gen) victory(); }); return; }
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
        if (!retry) return; // the engine leaves
        ctx.mg.retry();
        dk.reset();
        dk.enable();
        openShop(n);
      });
    });
  }

  // ---- VICTORY: the sergeant salutes, plush rain, then the end card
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
    for (let k = 0; k < 4; k++) G.after(0.4 + k * 0.5, () => { P3.x = player.x + (Math.random() - 0.5) * 6; P3.y = player.y + 3; P3.z = player.z - 2 - Math.random() * 4; FX("confetti", P3, null, 60); });
    cinema.play([
      { shot: { pos: [player.x - 2.2, player.y + 2.3, player.z - 3.6], look: [player.x, player.y + 1.3, player.z], to: { pos: [player.x + 2.5, player.y + 3.2, player.z - 5.5] }, dur: 5 }, hold: false },
      { caption: "Ten waves! THE BASE IS SAFE! You did it, soldier!", who: "Sergeant", dur: 3.2 },
      { caption: "You have " + fmtInt(A.coins) + " coins. Keep them: more waves are coming...", who: "Sergeant", dur: 3 },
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
    cinema.endCard("THE BASE IS SAFE (FOR NOW).", { hold: 3.2, sub: "MINIGAME 6 COMPLETE" }, () => ctx.complete());
  }

  // ---- per frame: the danger marker (the platypus closest to the base) + hints
  // The arrow shows whenever that platypus is OFF the screen (the high camera looks away from the base, so the ones
  // nibbling it can be behind the soldier even when they are close); red while they are eating the base. When the
  // base starts losing HP the sergeant shouts where to go (once per wave, again under half HP).
  const vT = new THREE.Vector3(), SCR = { x: 0, y: 0, visible: false };
  let baseSeen = 100, warnedEat = 0;
  function guide() {
    if (step !== "wave") { return; }
    const e = dk.threat();
    if (!e) { clearBeacon(); ui.setPing(null); return; }
    const near = Math.max(0, Math.max(BASE.x0 - e.x, e.x - BASE.x1, 0) + Math.max(BASE.z0 - e.z, e.z - BASE.z1, 0));
    if (near < 7) {
      if (!beacon) beacon = FX("beacon", e.x, e.y, e.z, 0xff5a5a) || null;
      else if (beacon.set) beacon.set(e.x, e.y, e.z);
    } else clearBeacon();
    ctx.project(vT.set(e.x, e.y + 0.4, e.z), SCR);
    const W = window.innerWidth, H = window.innerHeight;
    const onScreen = SCR.visible && SCR.x > W * 0.04 && SCR.x < W * 0.96 && SCR.y > H * 0.08 && SCR.y < H * 0.9;
    const eating = near < 1.6;
    if (!onScreen) ui.setPing(ctx.bearing(e.x, e.z), 1, eating ? "danger" : "sound"); else ui.setPing(null);
    // the base is being eaten: say so (and where), so nobody watches the BASE bar drop without knowing why
    const hp = dk.baseHp;
    if (hp < baseSeen - 0.01) {
      if ((warnedEat === 0 && hp < dk.baseMax - 3) || (warnedEat === 1 && hp < dk.baseMax * 0.5)) {
        warnedEat++;
        ui.call(warnedEat === 1 ? "AT THE BASE!" : "HELP THE BASE!", onScreen ? "Shoot the red-light ones!" : "Follow the arrow back!", "miss");      }
    }
    baseSeen = hp;
  }

  return {
    build, enter, start,
    update(dt, t) {
      hints.tick(dt);
      dk.update(dt, t);
      guide();
    },
    exit() {
      hardStop();
      step = "boot";
      if (dk) { dk.commit(); dk.disable(); dk.reset(); }
      restoreFort();
      player.hidden = false;
    },
    onAction(name) {
      if (dk && dk.onAction(name)) return true;
      return false;
    },
    state() {
      return { step, wave: waveN, cleared, overCount, startedAt, kit: dk ? dk.state() : null, objective: hints.key, coins: A.coins, score: ctx.mg.score };
    },
    skipTo(name) {
      if (step === "boot") return false;
      if (cinema.playing) cinema.skip();
      if (name === "intro") { intro(); return true; }
      if (name !== "shop") dk.closeShop();
      if (name === "shop") { dk.closeShop(); dk.reset(); dk.enable(); openShop(Math.max(1, waveN || 1)); return true; }
      const wm = /^wave(\d+)$/.exec(name);
      if (wm) { const n = Math.max(1, Math.min(LAST, +wm[1])); dk.reset(); dk.enable(); ui.showHud(true); startWave(n); return true; }
      if (name === "busy") {
        dk.reset(); dk.enable(); startWave(LAST);
        // fill the field at once (the busiest moment: 40 platypie of every kind, plush everywhere)
        for (let k = 0; k < 40; k++) { const sp = SPAWNS[k % 3]; dk.spawn(TYPES[k % 6], sp.route[sp.route.length - 1].x + (k % 5) - 2, sp.route[sp.route.length - 1].z - (k % 4), { route: null, face: sp.face, slot: sp.slot }); }
        return true;
      }
      if (name === "cleared") { if (step !== "wave") startWave(Math.max(1, waveN || 1)); dk.killAll(true, true); return true; }
      if (name === "over") { if (step !== "wave") startWave(Math.max(1, waveN || 1)); dk.hitBase(1e6); return true; }
      if (name === "victory") { waveN = LAST; dk.commit(); victory(); return true; }
      if (name === "done") { win(); return true; }
      if (name === "kitboss") { if (step !== "wave") startWave(1); dk.spawnBoss("chonkers", null); return true; }
      return false;
    },
    win,
    STEPS,
  };
}
