// src/games/doom/game.js — Oof's Mountains of Doom. A base camp (place.json) with six
// portals; each portal builds ONE mountain at runtime (layout.js -> world.js) and tears
// it down on the way out, so only one level's parts and meshes are ever live.
//
//   1 The Easy Mountain   rocks + vines you grab and swing on (swing.js)
//   2 The Pyramid         smaller jumps, a gusting desert wind pushing you off
//   3 The Ice Mountain    slippery everywhere, freezing water below, harder higher up
//   4 The Volcano         meteors, lava blobs, rocks that crash or shatter
//   5 Mount Everest       huge, slippery, avalanches, speeding skiers, Everest Bones
//   6 The Unbelievable    lava walls, whales, black holes, speed and jump pads
//
// Progress (which summits you have beaten, and the checkpoint you got to on each) is
// saved per Place; levels unlock in order. Beating a level awards its badge and grants
// its Catalog item through config BADGES `grants` — the obby's hat_bunny contract —
// and survives the item not existing in the Catalog yet.

import { LEVELS, LEVEL_COUNT, BADGES, ITEMS, FALL_LIMIT, SAVE_VERSION, HUB_MUSIC, HUB_LIGHTING, HUB_SPAWN, PORTAL_RING, PHYS } from "./scripts/config.js";
import { buildLevel, levelOrigin } from "./scripts/layout.js";
import { SWING, attach, step as swingStep, feetPos, handPos, releaseVelocity, ropeDistance } from "./scripts/swing.js";
import { createGfx } from "./scripts/gfx.js";
import { buildWorld } from "./scripts/world.js";
import { createMech } from "./scripts/mech.js";
import { createHazards } from "./scripts/hazards.js";
import { createBoss } from "./scripts/boss.js";
import { createUI } from "./scripts/ui.js";

export const meta = {
  slug: "doom",
  name: "Oof's Mountains of Doom",
  icon: "🌋",
  description: "Six mountains, from a gentle vine climb to the Unbelievable. Beat each summit for a reward — and a certain skeleton waits on top of Everest.",
  version: "1.0.0",
};

const HUD_EVERY_S = 0.25;

let G = null;

// ---- save -----------------------------------------------------------------------------------

function freshSave() {
  return { schemaVersion: SAVE_VERSION, beaten: [false, false, false, false, false, false], best: [0, 0, 0, 0, 0, 0], resume: [0, 0, 0, 0, 0, 0], wins: [0, 0, 0, 0, 0, 0], deaths: 0 };
}

function sanitize(raw) {
  const s = freshSave();
  if (!raw || typeof raw !== "object" || raw.schemaVersion !== SAVE_VERSION) return s;
  const arr = (a, f) => (Array.isArray(a) ? a.slice(0, LEVEL_COUNT).map(f) : null);
  const int = (v) => (Number.isInteger(v) && v >= 0 && v < 10000 ? v : 0);
  const b = arr(raw.beaten, (v) => v === true);
  if (b) s.beaten = b.concat(new Array(LEVEL_COUNT - b.length).fill(false));
  for (const k of ["best", "resume", "wins"]) {
    const a = arr(raw[k], int);
    if (a) s[k] = a.concat(new Array(LEVEL_COUNT - a.length).fill(0));
  }
  s.deaths = Number.isInteger(raw.deaths) && raw.deaths >= 0 ? raw.deaths : 0;
  // levels unlock in order: a beaten flag past an unbeaten one is not believed
  for (let i = 1; i < LEVEL_COUNT; i++) if (s.beaten[i] && !s.beaten[i - 1]) s.beaten[i] = false;
  return s;
}

function writeSave() {
  try { G.ctx.services.saves.save(G.save); } catch { /* a full quota is not worth the run */ }
}

const unlocked = (n) => n === 1 || (G && G.save.beaten[n - 2]);

// ---- helpers ----------------------------------------------------------------------------------

function toast(msg, icon, duration) {
  try { G.ctx.services.ui.toast(msg, { icon, duration: duration || 3 }); } catch { /* fine */ }
}

function sfx(name) { try { G.ctx.engine.audio.playSfx(name); } catch { /* fine */ } }

function uiState() {
  const L = G.level;
  return { level: G.n, cp: G.cp, cps: L ? L.checkpoints.length - 1 : 0, beaten: G.save.beaten, best: G.save.best };
}

function refreshUi() {
  if (!G) return;
  G.ui.refresh(uiState());
  refreshSigns();
}

function hud() {
  const ui = G.ctx.services.ui;
  // the level + checkpoint live in the top pill (ui.js); the stat column keeps one row so
  // it never runs under that pill
  ui.setHudStat("doomWins", { icon: "🏔️", label: "Summits", value: `${G.save.beaten.filter(Boolean).length}/${LEVEL_COUNT}` });
}

function yawToward(a, b) {
  return (Math.atan2(b[0] - a[0], b[2] - a[2]) * 180) / Math.PI;
}

// teleport AND swing the camera round behind you, so you arrive looking up the mountain
function place(at, yawDeg) {
  G.ctx.player.teleport(at, yawDeg);
  try { if (G.ctx.engine.camera.setYaw) G.ctx.engine.camera.setYaw(yawDeg); } catch { /* fine */ }
}

// ---- base camp signs ----------------------------------------------------------------------------

function refreshSigns() {
  const ctx = G.ctx;
  for (const s of G.signs) { try { ctx.engine.parts.remove(s.id); } catch { /* gone */ } s.sign.dispose(); }
  G.signs = [];
  for (let k = 0; k < LEVEL_COUNT; k++) {
    const n = k + 1;
    const lv = LEVELS[k];
    const a = ((-62.5 + 25 * k) * Math.PI) / 180;
    const open = unlocked(n);
    const text = `${n}. ${lv.short.toUpperCase()}\n${G.save.beaten[k] ? "✅ BEATEN" : open ? "▶ CLIMB" : "🔒 LOCKED"}`;
    const sign = G.gfx.sign(text, 8, 3.2, open ? "#ffffff" : "#aaaaaa", open ? `${lv.color}cc` : "rgba(30,30,30,0.75)", 60);
    sign.mesh.position.set(Math.sin(a) * (PORTAL_RING + 3.4), 11.8, Math.cos(a) * (PORTAL_RING + 3.4));
    sign.mesh.rotation.y = a + Math.PI;
    G.signs.push({ id: ctx.engine.parts.addCustom(sign.mesh), sign });
  }
}

// ---- level lifecycle -----------------------------------------------------------------------

function teardown() {
  if (G.swing) releaseSwing(false);
  for (const k of ["B", "Hz", "M", "W"]) {
    if (G[k]) { try { G[k].destroy(); } catch (err) { console.warn("[doom] teardown", k, err); } G[k] = null; }
  }
  G.level = null;
  G.n = 0;
  G.cp = 0;
  G.progress = 0;
  G.ui.boss(null);
  G.ui.action(null);
  G.ctx.player.setTraction(1);
  G.ctx.player.setDrift(0, 0);
  G.ctx.player.setWalkSpeed(PHYS.WALK);
  G.ctx.player.setJumpPower(PHYS.JUMP_V);
  try { G.ctx.engine.physics.setGravity(PHYS.GRAVITY); } catch { /* fine */ }
}

function enterLevel(n) {
  if (!G || !Number.isInteger(n) || n < 1 || n > LEVEL_COUNT) return false;
  const ctx = G.ctx;
  if (!unlocked(n)) {
    toast(`Beat level ${n - 1} first to unlock ${LEVELS[n - 1].name}.`, "🔒");
    sfx("denied");
    return false;
  }
  teardown();
  G.ui.closePanel();
  G.ui.closeReward();
  const lv = LEVELS[n - 1];
  const L = buildLevel(n);
  G.level = L;
  G.n = n;
  G.W = buildWorld(ctx, G.gfx, L, lv);
  const kill = (cause) => { if (!G.dead) ctx.player.kill(cause); };
  G.M = createMech(ctx, G.gfx, L, {
    kill,
    warn: (what) => { if (what === "wind") G.ui.warn("💨 GUST INCOMING!"); },
    warp: (to, nodeIndex) => {
      sfx("warp");
      G.ui.flash();
      G.warps++;
      place(to, yawToward(to, nextNodeWorld(nodeIndex)));
    },
  });
  G.Hz = createHazards(ctx, G.gfx, L, {
    kill,
    warn: (what) => {
      if (what === "avalanche") G.ui.warn("⚠️ AVALANCHE! GET OUT OF THE LANE!");
      else if (what === "skier") G.ui.warn("⛷️ SKIER INCOMING!");
      else if (what === "whale") G.ui.warn("🐋 WHALE!!");
    },
  });
  if (L.prof.arena) {
    const O = levelOrigin(n);
    const sm = L.summit;
    const last = L.nodes[L.nodes.length - 2];
    const d = Math.hypot(last.x - sm.x, last.z - sm.z) || 1;
    G.B = createBoss(ctx, G.gfx, {
      center: [O[0] + sm.x, sm.top, O[2] + sm.z], r: sm.r,
      back: [-(last.x - sm.x) / d, 0, -(last.z - sm.z) / d],
    }, {
      say: (lines) => G.ui.say(lines),
      hud: () => G.ui.boss(G.B ? G.B.state() : null),
      dead: (what) => kill(`Everest Bones (${what})`),
      won: () => { G.ui.boss(G.B.state()); win(5); },
      music: (on) => { try { ctx.engine.audio.playMusic(on ? lv.bossMusic : lv.music); } catch { /* fine */ } },
    });
  }
  try { ctx.engine.renderer.applyLighting(lv.lighting); } catch { /* fine */ }
  try { ctx.engine.audio.playMusic(lv.music); } catch { /* fine */ }
  // resume at the furthest checkpoint saved for this level
  const cps = L.checkpoints;
  G.cp = Math.max(0, Math.min(cps.length - 1, G.save.resume[n - 1] | 0));
  if (G.cp === cps.length - 1 && !L.prof.arena) G.cp = 0;  // a beaten summit restarts at the camp
  const at = cpFeet(G.cp);
  ctx.player.setCheckpoint(at);
  place(at, yawToward(at, nextNodeWorld(cps[G.cp].i + 1)));
  for (let c = 1; c <= G.cp; c++) G.W.markCheckpoint(c);
  G.progress = cps[G.cp].i;
  sfx("warp");
  toast(`${lv.icon} ${lv.name}${G.cp ? ` — back at checkpoint ${G.cp}` : ""}`, lv.icon, 3.5);
  if (n === 1 && !G.save.best[0]) toast("Jump at the vines to grab them, swing, and press JUMP to let go!", "🌿", 6);
  if (n === 2) toast("When the sand picks up, a gust is coming — lean into it!", "💨", 5);
  if (n === 3 || n === 5) toast("It's slippery! You slide when you let go — tap the other way to stop.", "🧊", 5);
  if (n === 6) toast("Green pads = speed, pink pads = launch. Ride the black holes!", "🌀", 6);
  hud();
  refreshUi();
  return true;
}

function goHub() {
  if (!G) return;
  teardown();
  const ctx = G.ctx;
  ctx.player.setCheckpoint(HUB_SPAWN.slice());
  place(HUB_SPAWN.slice(), 0);
  try { ctx.engine.renderer.applyLighting(HUB_LIGHTING); } catch { /* fine */ }
  try { ctx.engine.audio.playMusic(HUB_MUSIC); } catch { /* fine */ }
  hud();
  refreshUi();
}

function cpFeet(cp) {
  const L = G.level;
  const c = L.checkpoints[cp];
  const O = levelOrigin(G.n);
  const nd = L.nodes[c.i];
  if (L.prof.arena && nd.kind === "summit") {
    // the arena checkpoint is its rim, where you climbed on, not the middle of the fight
    const last = L.nodes[c.i - 1];
    const d = Math.hypot(last.x - nd.x, last.z - nd.z) || 1;
    return [O[0] + nd.x + ((last.x - nd.x) / d) * (nd.r - 3), nd.top + 0.1, O[2] + nd.z + ((last.z - nd.z) / d) * (nd.r - 3)];
  }
  return [O[0] + c.feet[0], c.feet[1] + 0.1, O[2] + c.feet[2]];
}

function nextNodeWorld(i) {
  const L = G.level;
  const nd = L.nodes[Math.min(L.nodes.length - 1, Math.max(0, i))];
  const O = levelOrigin(G.n);
  return [O[0] + nd.x, nd.top, O[2] + nd.z];
}

function reachCheckpoint(cp) {
  if (cp <= G.cp) return;
  G.cp = cp;
  const at = cpFeet(cp);
  G.ctx.player.setCheckpoint(at);
  G.W.markCheckpoint(cp);
  const n = G.n;
  if (cp > G.save.best[n - 1]) G.save.best[n - 1] = cp;
  G.save.resume[n - 1] = cp;
  writeSave();
  sfx("chime");
  const total = G.level.checkpoints.length - 1;
  if (cp < total) toast(`Checkpoint ${cp}/${total}!`, "🚩", 2);
  hud();
  refreshUi();
}

// ---- winning ------------------------------------------------------------------------------------

function win(n) {
  if (!G || G.wonLevel === n) return;
  G.wonLevel = n;
  const ctx = G.ctx;
  const lv = LEVELS[n - 1];
  const first = !G.save.beaten[n - 1];
  G.save.beaten[n - 1] = true;
  G.save.wins[n - 1] += 1;
  G.save.resume[n - 1] = 0;
  writeSave();
  const badge = BADGES[n - 1];
  try { ctx.services.badges.award(badge.id); } catch (err) { console.warn("[doom] badge", err); }
  // the grant: idempotent (spec 05 §5.9), and GUARDED — the Catalog item may not exist in
  // this build yet, which grantItem reports as { ok:false, reason:"unknown" } (or a throw
  // from an older avatar service). Either way the summit still counts and the popup says so.
  let granted = false;
  let missing = false;
  let had = false;
  try {
    had = !!ctx.services.avatar.owns(badge.grants);
    const res = ctx.services.avatar.grantItem(badge.grants, "doom");
    granted = !!(res && res.ok);
    missing = !granted;
  } catch (err) {
    missing = true;
    console.warn("[doom] grant failed", badge.grants, err);
  }
  G.lastGrant = { n, item: badge.grants, granted, missing, had };
  let paid = 0;
  if (first) {
    try { ctx.services.economy.award(lv.reward, `doom:level${n}`); paid = lv.reward; } catch (err) { console.warn("[doom] award", err); }
  }
  sfx("fanfare");
  G.ui.reward({ n, item: ITEMS[badge.grants], granted, missing, had, oofbux: paid, first });
  hud();
  refreshUi();
}

// ---- vines --------------------------------------------------------------------------------------

function vineWorld(k) {
  const v = G.level.vines[k];
  const O = levelOrigin(G.n);
  return { anchor: [O[0] + v.anchor[0], v.anchor[1], O[2] + v.anchor[2]], length: v.length, u: v.u, k };
}

function tryGrab(p, vel) {
  const vines = G.level.vines;
  const hand = [p[0], p[1] + SWING.HAND, p[2]];
  for (let k = 0; k < vines.length; k++) {
    const v = vineWorld(k);
    if (Math.abs(hand[0] - v.anchor[0]) > 14 || Math.abs(hand[2] - v.anchor[2]) > 14) continue;
    if (ropeDistance(v, hand) > SWING.GRAB_R) continue;
    G.swing = { v, s: attach(v, hand, vel) };
    G.swings++;
    sfx("whoosh");
    G.ui.action("LET GO", "rgba(200,120,30,0.85)");
    return true;
  }
  return false;
}

function releaseSwing(fling) {
  const sw = G.swing;
  G.swing = null;
  G.regrab = SWING.REGRAB_S;
  if (G.W) G.W.restVine(sw.v.k);
  G.ui.action(null);
  if (fling) {
    const rv = releaseVelocity(sw.v, sw.s);
    G.ctx.player.fling(rv, SWING.FLING_DECAY);
    G.releases++;
    G.lastRelease = rv;
    sfx("pop");
  } else {
    G.ctx.player.release();
  }
}

function tickSwing(dt, jumpEdge) {
  const sw = G.swing;
  const mv = G.ctx.engine.input.getMoveVector();
  const pump = mv && Math.hypot(mv.x || 0, mv.z || 0) > 0.3 ? 1 : 0;
  swingStep(sw.v, sw.s, dt, pump);
  const feet = feetPos(sw.v, sw.s);
  const yaw = (Math.atan2(sw.v.u[0] * Math.sign(sw.s.w || 1), sw.v.u[2] * Math.sign(sw.s.w || 1)) * 180) / Math.PI;
  G.ctx.player.hold(feet, yaw);
  G.W.poseVine(sw.v.k, handPos(sw.v, sw.s));
  if (jumpEdge) releaseSwing(true);
}

// ---- the action button (E / the round button) -------------------------------------------------

function onAction() {
  if (!G) return;
  if (G.swing) { releaseSwing(true); return; }
  if (G.B && G.B.active()) {
    const n = G.B.reflect(G.ctx.player.position());
    if (n) G.ui.warn(`↩️ REFLECTED ${n > 1 ? "x" + n : ""}`.trim());
  }
}

// ---- lifecycle ----------------------------------------------------------------------------------

export function init(ctx) {
  const gfx = createGfx(ctx.engine.THREE);
  G = {
    ctx, gfx, ui: null, save: sanitize(ctx.services.saves.load()), signs: [], subs: [],
    n: 0, level: null, W: null, M: null, Hz: null, B: null, cp: 0, progress: 0,
    dead: false, swing: null, regrab: 0, jumpWas: false, hudAt: 0, t: 0,
    swings: 0, releases: 0, lastRelease: null, warps: 0, deathsHere: 0, wonLevel: 0, lastGrant: null,
  };
  G.ui = createUI({
    enter: (n) => enterLevel(n),
    home: () => goHub(),
    locked: (n) => { toast(`Beat level ${n - 1} first!`, "🔒"); sfx("denied"); },
    refresh: () => G.ui.refresh(uiState()),
    action: () => onAction(),
  });

  G.subs.push(ctx.events.on("touch:doom-portal", (e) => {
    const n = parseInt(String(e && e.partId).replace("portal-", ""), 10);
    if (G.n === 0 && Number.isInteger(n)) enterLevel(n);
  }));
  G.subs.push(ctx.events.on("touch:doom-home", () => { if (G.n) goHub(); }));
  G.subs.push(ctx.events.on("touch:doom-summit", () => { if (G.n && !(G.level && G.level.prof.arena)) win(G.n); }));
  G.subs.push(ctx.events.on("player:died", () => {
    G.dead = true;
    G.save.deaths += 1;
    G.deathsHere += 1;
    if (G.swing) releaseSwing(false);
    if (G.B) G.B.playerDied();
    writeSave();
  }));
  G.subs.push(ctx.events.on("player:respawned", () => {
    G.dead = false;
    G.wonLevel = 0;
    if (G.M) G.M.reset();
    if (G.Hz) G.Hz.reset();
    if (G.B) G.ui.boss(null);
    ctx.player.setJumpPower(PHYS.JUMP_V);
    try { ctx.engine.physics.setGravity(PHYS.GRAVITY); } catch { /* fine */ }
  }));
  G.subs.push(ctx.engine.input.onAction("action1", () => onAction()));

  ctx.player.setCheckpoint(HUB_SPAWN.slice());
  ctx.services.ui.setHudTitle("Oof's Mountains of Doom");
  try { ctx.engine.audio.playMusic(HUB_MUSIC); } catch { /* fine */ }
  hud();
  refreshUi();
  const done = G.save.beaten.filter(Boolean).length;
  toast(done ? `Welcome back, climber. ${done}/${LEVEL_COUNT} summits done.` : "Walk into a glowing portal to climb. Level 1 first!", "🌋", 5);
}

export function update(dt, ctx) {
  if (!G) return;
  G.t += dt;
  const t = G.t;
  const p = ctx.player.position();
  const ph = ctx.engine.physics;
  const jumpHeld = ctx.engine.input.isJumpHeld();
  const jumpEdge = jumpHeld && !G.jumpWas;
  G.jumpWas = jumpHeld;

  if (G.n && G.level) {
    const L = G.level;
    const grounded = ph.isGrounded();
    const sp = ph.getStandingOn();
    const standing = sp != null && G.W.nodeByPart.has(sp) ? G.W.nodeByPart.get(sp) : -1;
    if (standing >= 0) {
      if (standing > G.progress) G.progress = standing;
      const nd = L.nodes[standing];
      if (nd.cp !== undefined && nd.cp > G.cp) reachCheckpoint(nd.cp);
    }

    // vines
    if (G.regrab > 0) G.regrab -= dt;
    if (G.swing) tickSwing(dt, jumpEdge);
    else if (L.vines.length && !grounded && !G.dead && G.regrab <= 0) tryGrab(p, ctx.player.velocity());

    // falling: well below your checkpoint, or back on the ground once you have climbed
    if (!G.dead && !G.swing) {
      const cpY = cpFeet(G.cp)[1];
      if (p[1] < cpY - FALL_LIMIT) ctx.player.kill("fell");
      else if (G.cp > 0 && sp != null && sp === G.W.groundPart) ctx.player.kill("fell");
    }

    // the boss wakes when you step onto the arena
    if (G.B) {
      const sm = L.summit;
      const O = levelOrigin(G.n);
      const inArena = p[1] > sm.top - 1 && Math.hypot(p[0] - O[0] - sm.x, p[2] - O[2] - sm.z) < sm.r - 1;
      if (inArena && !G.dead && !G.B.active() && !G.B.won()) { G.B.begin(); G.ui.action("↩️", "rgba(60,140,220,0.85)"); }
      G.B.update(dt, t, p);
      if (!G.B.active() && !G.swing && G.ui) { if (!inArena) G.ui.action(null); }
    }

    G.M.update(dt, t, p, grounded, standing, G.dead);
    G.Hz.update(dt, t, p, G.progress, G.dead, !(G.B && G.B.active()));
    G.W.update(dt, t, p, G.M.wind());
  }

  G.ui.tick(dt);
  if (t - G.hudAt >= HUD_EVERY_S) {
    G.hudAt = t;
    hud();
    if (G.B && G.B.active()) G.ui.boss(G.B.state());
  }
}

export function dispose(ctx) {
  if (!G) return;
  for (const off of G.subs) { try { off(); } catch { /* gone */ } }
  G.subs = [];
  try { teardown(); } catch (err) { console.warn("[doom] dispose teardown", err); }
  for (const s of G.signs) { try { ctx.engine.parts.remove(s.id); } catch { /* gone */ } s.sign.dispose(); }
  G.signs = [];
  try { G.ui.dispose(); } catch { /* fine */ }
  try { G.gfx.dispose(); } catch { /* fine */ }
  for (const k of ["doomWins"]) { try { ctx.services.ui.removeHudStat(k); } catch { /* fine */ } }
  writeSave();
  G = null;
}

// ---- test seam: scenario:doom imports this module and drives these ---------------------------
export const debug = Object.freeze({
  state() {
    if (!G) return null;
    return {
      level: G.n, cp: G.cp, cps: G.level ? G.level.checkpoints.length - 1 : 0, progress: G.progress,
      nodes: G.level ? G.level.nodes.length : 0, vines: G.level ? G.level.vines.length : 0,
      save: JSON.parse(JSON.stringify(G.save)), dead: G.dead,
      swinging: !!G.swing, swing: G.swing ? { phi: G.swing.s.phi, w: G.swing.s.w, t: G.swing.s.t } : null,
      swings: G.swings, releases: G.releases, lastRelease: G.lastRelease, warps: G.warps,
      wind: G.M ? { vec: G.M.wind(), phase: G.M.windPhase(), gusts: G.M.gusts() } : null,
      traction: G.ctx.player.getTraction(),
      hazards: G.Hz ? G.Hz.stats() : null,
      holes: G.M ? G.M.holes() : [],
      walls: G.M ? G.M.walls() : [],
      boss: G.B ? G.B.state() : null,
      reward: G.ui.isRewardOpen(), panel: G.ui.isPanelOpen(),
      lastGrant: G.lastGrant,
      parts: G.ctx.engine.parts.count(),
    };
  },
  enter: (n) => enterLevel(n),
  hub: () => goHub(),
  unlockAll() { if (!G) return; for (let i = 0; i < LEVEL_COUNT - 1; i++) G.save.beaten[i] = true; writeSave(); refreshUi(); },
  win: (n) => win(n),
  closeReward: () => { if (G) G.ui.closeReward(); },
  openPanel: () => { if (G) G.ui.openPanel(); },
  // stand on node i of the live level (top centre)
  node(i) {
    if (!G || !G.level) return null;
    const w = nextNodeWorld(i);
    G.ctx.player.teleport([w[0], w[1] + 0.1, w[2]], 0);
    return w;
  },
  cpNodes: () => (G && G.level ? G.level.checkpoints.map((c) => c.i) : []),
  nodeInfo(i) { if (!G || !G.level) return null; const nd = G.level.nodes[i]; const O = levelOrigin(G.n); return { ...nd, world: [O[0] + nd.x, nd.top, O[2] + nd.z] }; },
  // a running jump at vine k: the avatar appears just short of the rope, hands at grab
  // height, moving along the gap at `speed`, so the Place's own grab test catches it
  vine(k, speed = PHYS.WALK) {
    if (!G || !G.level || !G.level.vines[k]) return null;
    const v = vineWorld(k);
    G.ctx.player.teleport([v.anchor[0] - v.u[0] * 0.6, v.anchor[1] - v.length + 1 - SWING.HAND, v.anchor[2] - v.u[2] * 0.6], 0);
    G.ctx.player.fling([v.u[0] * speed, 0, v.u[2] * speed], 0);
    return v;
  },
  letGo() { if (G && G.swing) releaseSwing(true); },
  poke() { if (G && G.Hz) G.Hz.poke(G.ctx.player.position()); },
  gust() { if (!G || !G.M) return; for (let i = 0; i < 400 && G.M.windPhase() !== "gust"; i++) G.M.update(0.05, G.t, G.ctx.player.position(), true, -1, false); },
  // the black-hole gate k: where its hole is now and whether it is open
  holes: () => (G && G.M ? G.M.holes() : []),
  arena() {
    if (!G || !G.level || !G.level.prof.arena) return null;
    const sm = G.level.summit;
    const O = levelOrigin(G.n);
    const at = [O[0] + sm.x, sm.top + 0.1, O[2] + sm.z + 6];
    G.ctx.player.teleport(at, 0);
    return at;
  },
  bossWin() { if (G && G.B) G.B.forceWin(); },
});
