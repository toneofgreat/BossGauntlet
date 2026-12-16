// src/games/speed/game.js — Speed Simulator. Spec 24 owns this Place.
//
// The loop (redesigned 2026-09-12, spec 24 §11): train Speed on the auto-running
// treadmill in the SAFE ZONE, then run out into one continuous danger field and STEAL a
// crate. The moment you grab it, every Keeper between you and safety wakes and chases —
// you must carry it back across the safe line before they catch you. Make it and the
// crate is yours (Coins, cosmetics, buffs, and rarely an active ability). Get caught and
// you drop it. Keepers never cross into the safe zone.
//
// Buffs are passive multipliers (equip 3). Abilities are active powers on cooldowns
// (equip 1, fire with the ⚡ button): freeze the Keepers, blink to safety, drop a decoy,
// or jinx nearby players. The Keepers are hazards, not players (ARCHITECTURE §9).
//
// 2026-12-15 (owner request): two BOSSES through portals in the safe zone (Turbo Titan,
// a three-heat race; Comet Colossus, a ring-blasting fight — scripts/bosses.js), each
// paying Coins, timed power-ups and three auras at win milestones; eight more treadmill
// tiers and three Pro Belts; ten upgrade ladders with exponential costs; and rebirths.

import {
  ZONES, walkForBuffed, gainPerSec, fmt,
  motorCost, shoesCost, MOTOR_MAX, SHOES_MAX, CRATE_COOLDOWN_S,
  TREADMILLS, treadmillById, treadmillIndex,
  BUFFS, buffById, BUFF_RARITY, MAX_EQUIPPED, rollBuff,
  ABILITIES, abilityById, rollAbility,
  SAVE_VERSION, migrateSave, PRO_BELTS, proBeltById, UPGRADES, upgradeLevel, upgradeCost, upgradePerks,
  REBIRTH, rebirthNeed, POWERUPS, powerupById, grantPowerup, totalEffect, BOSSES, bossByKey, bossReward,
} from "./scripts/config.js";
import { buildWorld, FLOOR_TOP, TREAD, proBeltAt, BOSS_HOME, bossArrival } from "./scripts/layout.js";
import { tableFor, weightTotal, oddsText, rollCrate, RARITY } from "./scripts/crates.js";
import * as board from "./scripts/board.js";
import { createBosses } from "./scripts/bosses.js";

export const meta = {
  slug: "speed",
  name: "Speed Simulator",
  icon: "🏃",
  description: "Train, steal a crate, and out-run the Keepers back to safety. Buffs, abilities, 17 treadmills.",
  version: "4.0.0",
};

const HUD_EVERY_S = 0.2;
const TAG_R = 3.4;
const KEEPER_RETURN = 26;

let world = null;
let safeX = 26;
let live = new Map();
let subs = [];
let save = null;
let carrying = null;          // zone index of the crate you are carrying, or null
let chasing = new Set();      // keeper indices currently pursuing you
let keeperPos = [];
let keeperStunUntil = [];     // per-keeper: sim time it is stunned until
let keeperFreezeUntil = 0;    // all chasing keepers frozen until this sim time
let decoy = null;             // { x, z, until } while a Hologram Decoy is out
let carryIds = [];            // the floating crate parts that ride you
let cooldown = [];            // per-crate: seconds until it can be stolen again
let abilityReady = {};        // ability id -> sim time it is off cooldown
let jinxedUntil = 0;          // you are stunned by another player's Jinx until this time
let onTreadmill = false;
let lastMusic = "clash";  // Place music switches to chill out in the Void/Flash end-game
let runT = 0;
let hudAt = 0;
let panelOpen = false;
let welcomed = false;
let buffBar = null;
let openInventory = null;
let actionButtons = null;
let abilityBtn = null;        // the fixed ⚡ activate button
let bosses = null;            // scripts/bosses.js — the two boss encounters
let onPro = null;             // id of the Pro Belt you stand on (owned or not)
let rebirthArmedUntil = 0;    // a rebirth needs a second tap within 4 s

// ---------------------------------------------------------------------------------

// The save lives in config.js (migrateSave/defaultSave, SAVE_VERSION 4) so validate.js
// can prove every older version still loads.
function loadSave(ctx) {
  let s = null;
  try { s = ctx.services.saves.load(); } catch { s = null; }
  save = migrateSave(s);
}

function saveNow(ctx) {
  try { ctx.services.saves.save(save); } catch { /* a full quota is not worth a lost run */ }
}

function perks() { return upgradePerks(save.upgrades, save.rebirths); }
function eff() { return totalEffect(save.equipped, save.powerups, perks()); }
function trainRate() { return gainPerSec(save.motor) * treadmillById(save.treadmill).gain * eff().train; }
function isChased() { return chasing.size > 0; }

// ---------------------------------------------------------------------------------

const DOM = {
  el(tag, style, text) {
    const e = document.createElement(tag);
    if (style) e.setAttribute("style", style);
    if (text != null) e.textContent = text;
    return e;
  },
  btn(label, onClick, disabled) {
    const b = DOM.el("button", "padding:8px 12px;border-radius:8px;border:none;cursor:pointer;font:inherit;"
      + "font-weight:700;white-space:nowrap;background:" + (disabled ? "var(--oof-line,#333a48)" : "var(--oof-accent,#ff7a1a)") + ";"
      + "color:" + (disabled ? "var(--oof-text-dim,#8a93a6)" : "#141018") + ";", label);
    b.disabled = !!disabled;
    if (!disabled) b.addEventListener("click", onClick);
    return b;
  },
  badge(thing, size) {
    const s = size || 44;
    const wrap = DOM.el("div", `position:relative;width:${s}px;height:${s}px;flex:none;`);
    const tint = thing.rarity ? BUFF_RARITY[thing.rarity].tint : "#f5c948";
    const ring = DOM.el("div", `position:absolute;inset:0;border-radius:12px;background:`
      + `radial-gradient(circle at 50% 35%, ${thing.look[1]}, ${thing.look[0]});`
      + `box-shadow:0 0 10px ${thing.look[1]}, inset 0 0 6px rgba(255,255,255,.35);`
      + `border:2px solid ${tint};`);
    const glyph = DOM.el("div", `position:absolute;inset:0;display:flex;align-items:center;justify-content:center;`
      + `font-size:${Math.round(s * 0.5)}px;filter:drop-shadow(0 1px 1px rgba(0,0,0,.5));`, thing.icon);
    wrap.append(ring, glyph);
    return wrap;
  },
};

// ---- buff bar (equipped passives) -------------------------------------------------

function buildBuffBar() {
  const bar = DOM.el("div", "position:fixed;left:50%;bottom:42px;transform:translateX(-50%);z-index:40;"
    + "display:flex;gap:8px;padding:8px 10px;border-radius:14px;pointer-events:auto;cursor:pointer;"
    + "background:rgba(14,16,24,.72);border:1px solid rgba(255,255,255,.10);backdrop-filter:blur(4px);");
  bar.title = "Your buffs — click to open the inventory";
  bar.addEventListener("click", () => { if (openInventory) openInventory(); });
  document.body.appendChild(bar);
  return bar;
}
function refreshBuffBar() {
  if (!buffBar) return;
  buffBar.textContent = "";
  for (let i = 0; i < MAX_EQUIPPED; i++) {
    const id = save.equipped[i];
    const bf = id ? buffById(id) : null;
    if (bf) buffBar.appendChild(DOM.badge(bf, 42));
    else buffBar.appendChild(DOM.el("div", "width:42px;height:42px;border-radius:12px;flex:none;"
      + "border:2px dashed rgba(255,255,255,.18);display:flex;align-items:center;justify-content:center;"
      + "color:rgba(255,255,255,.3);font-size:20px;", "＋"));
  }
}

// ---- the ⚡ ability button (bottom-right) ------------------------------------------

function buildAbilityButton(ctx) {
  const b = document.createElement("button");
  b.setAttribute("style", "position:fixed;right:14px;bottom:40px;z-index:40;width:64px;height:64px;"
    + "border-radius:16px;border:2px solid rgba(255,255,255,.18);cursor:pointer;pointer-events:auto;"
    + "font-size:30px;background:rgba(14,16,24,.8);color:#f2f4fa;box-shadow:0 2px 8px rgba(0,0,0,.4);");
  b.addEventListener("click", () => activateAbility(ctx));
  document.body.appendChild(b);
  abilityBtn = b;
  refreshAbilityButton();
}
function refreshAbilityButton() {
  if (!abilityBtn) return;
  const ab = save.ability ? abilityById(save.ability) : null;
  if (!ab) {
    abilityBtn.textContent = "⚡";
    abilityBtn.title = "No ability equipped — find one in a crate, then equip it in the inventory";
    abilityBtn.style.opacity = "0.45";
    return;
  }
  const readyAt = abilityReady[ab.id] || 0;
  const cd = Math.max(0, readyAt - runT);
  abilityBtn.title = ab.name + " — " + (cd > 0 ? Math.ceil(cd) + "s" : "ready (tap)");
  if (cd > 0) {
    abilityBtn.textContent = Math.ceil(cd) + "";
    abilityBtn.style.fontSize = "18px";
    abilityBtn.style.opacity = "0.6";
    abilityBtn.style.background = "rgba(14,16,24,.8)";
  } else {
    abilityBtn.textContent = ab.icon;
    abilityBtn.style.fontSize = "30px";
    abilityBtn.style.opacity = "1";
    abilityBtn.style.background = "radial-gradient(circle at 50% 35%, " + ab.look[1] + ", rgba(14,16,24,.85))";
  }
}

// ---- on-screen shop / upgrade buttons (mobile) ------------------------------------

function nextTreadmill() { return TREADMILLS[treadmillIndex(save.treadmill) + 1] || null; }
function buyNextTreadmill(ctx) {
  const next = nextTreadmill();
  if (!next || save.coins < next.cost) { ctx.engine.audio.playSfx("denied"); return false; }
  save.coins -= next.cost; save.treadmill = next.id;
  recolorTreadmill(ctx); saveNow(ctx); ctx.engine.audio.playSfx("purchase");
  ctx.services.ui.toast(`New treadmill: ${next.name}!`, { icon: "🏃", duration: 4 });
  refreshActionButtons(); emitState(ctx);
  return true;
}
function bigBtn(label, onTap) {
  const b = document.createElement("button");
  b.setAttribute("style", "min-height:44px;padding:10px 14px;border-radius:12px;border:none;cursor:pointer;"
    + "font:inherit;font-weight:800;font-size:14px;white-space:nowrap;pointer-events:auto;"
    + "background:rgba(14,16,24,.78);color:#f2f4fa;border:1px solid rgba(255,255,255,.14);"
    + "box-shadow:0 2px 8px rgba(0,0,0,.35);backdrop-filter:blur(4px);");
  b.textContent = label;
  b.addEventListener("click", onTap);
  return b;
}
function buildActionButtons(ctx) {
  const wrap = document.createElement("div");
  // Raised clear of the "Press Enter to chat" line at the very bottom (2026-09-13).
  wrap.setAttribute("style", "position:fixed;left:12px;bottom:92px;z-index:40;display:flex;flex-direction:column;gap:8px;pointer-events:none;");
  const shopBtn = bigBtn("🛠 Upgrades", () => openShop(ctx));
  const treadBtn = bigBtn("⬆ Treadmill", () => buyNextTreadmill(ctx));
  const topBtn = bigBtn("🏆 Top 10", () => board.openPanel(ctx, save ? save.speed : 0));
  const bossBtn = bigBtn("⚔ Bosses", () => openBossPanel(ctx));
  wrap.append(shopBtn, treadBtn, bossBtn, topBtn);
  document.body.appendChild(wrap);
  actionButtons = { wrap, treadBtn };
  refreshActionButtons();
}
function refreshActionButtons() {
  if (!actionButtons) return;
  const b = actionButtons.treadBtn;
  const next = nextTreadmill();
  if (!next) { b.textContent = "⬆ Treadmill: MAXED ⚡"; b.style.opacity = "0.6"; b.disabled = true; return; }
  const afford = save.coins >= next.cost;
  b.disabled = false;
  b.textContent = `⬆ ${next.name.replace(" Treadmill", "")} — ${fmt(next.cost)} 🪙`;
  b.style.opacity = afford ? "1" : "0.65";
  b.style.background = afford ? "rgba(34,120,60,.85)" : "rgba(14,16,24,.78)";
}

// ---- inventory (buffs + abilities) ------------------------------------------------

function openInventoryPanel(ctx) {
  if (panelOpen) return;
  const panel = ctx.services.ui.openPanel({ title: "🎒 Buffs & Abilities", onClose: () => { panelOpen = false; } });
  panelOpen = true;
  const body = panel.bodyEl;
  if (!body) { panelOpen = false; return; }

  const status = DOM.el("div", "text-align:center;font-weight:800;margin-bottom:4px;");
  const note = DOM.el("div", "text-align:center;color:var(--oof-text-dim,#8a93a6);font-size:var(--oof-size-sm,13px);margin-bottom:10px;");
  const list = DOM.el("div", "");
  body.append(status, note, list);

  function repaint() {
    status.textContent = `Buffs ${save.equipped.length}/${MAX_EQUIPPED} · Ability ${save.ability ? "1/1" : "0/1"}`;
    note.textContent = isChased()
      ? "⚠ A Keeper is chasing you — you can't change gear right now."
      : "Equip up to three buffs (passive) and one ability (tap ⚡ to use).";
    list.textContent = "";
    const canChange = !isChased();

    // abilities section
    if (save.abilities.length) {
      list.append(DOM.el("div", "font-weight:800;margin:6px 0 4px;", "⚡ Abilities"));
      for (const id of save.abilities) {
        const ab = abilityById(id); if (!ab) continue;
        const equipped = save.ability === id;
        const row = DOM.el("div", "display:flex;align-items:center;gap:10px;padding:8px;border-radius:10px;margin-bottom:6px;"
          + "background:var(--oof-bg-2,#171a24);border:1px solid " + (equipped ? "#f5c948" : "var(--oof-line,#2b3040)") + ";");
        row.append(DOM.badge(ab, 40));
        const mid = DOM.el("div", "flex:1;min-width:0;");
        mid.append(DOM.el("div", "font-weight:700;", ab.name));
        mid.append(DOM.el("div", "font-size:var(--oof-size-sm,13px);color:var(--oof-text-dim,#8a93a6);", ab.blurb));
        row.append(mid);
        row.append(DOM.btn(equipped ? "Unequip" : "Equip", () => {
          if (isChased()) return;
          save.ability = equipped ? null : id;
          saveNow(ctx); refreshAbilityButton(); repaint(); emitState(ctx); ctx.engine.audio.playSfx("click");
        }, !canChange));
        list.append(row);
      }
    }

    // buffs section
    list.append(DOM.el("div", "font-weight:800;margin:10px 0 4px;", "✨ Buffs"));
    if (!save.buffs.length) {
      list.append(DOM.el("div", "color:var(--oof-text-dim,#8a93a6);padding:8px;",
        "No buffs yet. Steal crates and bring them home — 3 in 10 give a buff, and rarer ones are something else."));
    } else {
      const order = { godly: 0, rare: 1, common: 2 };
      const owned = save.buffs.map(buffById).filter(Boolean).sort((a, b) => order[a.rarity] - order[b.rarity]);
      for (const bf of owned) {
        const equipped = save.equipped.includes(bf.id);
        const full = save.equipped.length >= MAX_EQUIPPED;
        const row = DOM.el("div", "display:flex;align-items:center;gap:10px;padding:8px;border-radius:10px;margin-bottom:6px;"
          + "background:var(--oof-bg-2,#171a24);border:1px solid " + (equipped ? BUFF_RARITY[bf.rarity].tint : "var(--oof-line,#2b3040)") + ";");
        row.append(DOM.badge(bf, 40));
        const mid = DOM.el("div", "flex:1;min-width:0;");
        mid.append(DOM.el("div", "font-weight:700;", bf.name));
        mid.append(DOM.el("div", "font-size:var(--oof-size-sm,13px);color:" + BUFF_RARITY[bf.rarity].tint + ";", BUFF_RARITY[bf.rarity].label));
        mid.append(DOM.el("div", "font-size:var(--oof-size-sm,13px);color:var(--oof-text-dim,#8a93a6);", bf.blurb));
        row.append(mid);
        row.append(DOM.btn(equipped ? "Unequip" : (full ? "3 equipped" : "Equip"), () => {
          if (isChased()) return;
          if (equipped) save.equipped = save.equipped.filter((x) => x !== bf.id);
          else if (save.equipped.length < MAX_EQUIPPED) save.equipped.push(bf.id);
          saveNow(ctx); refreshBuffBar(); repaint(); emitState(ctx); ctx.engine.audio.playSfx("click");
        }, !canChange || (!equipped && full)));
        list.append(row);
      }
    }
  }
  repaint();
}

// ---- keepers ----------------------------------------------------------------------

function keeperHome(i) { return [world.zones[i].keeperHomeX, 0]; }
function placeKeeper(ctx, i) {
  const z = world.zones[i];
  const [kx, kz] = keeperPos[i];
  for (const k of z.keeper) {
    try { ctx.engine.parts.setPosition(k.id, [kx + k.off[0], FLOOR_TOP + k.off[1], kz + k.off[2]]); } catch { /* gone */ }
  }
}
function resetKeeper(ctx, i) { keeperPos[i] = keeperHome(i); placeKeeper(ctx, i); }

// ---- steal / carry / deliver / drop ----------------------------------------------

function startCarry(ctx, i) {
  if (carrying !== null || cooldown[i] > 0 || panelOpen) return;
  carrying = i;
  // wake this crate's Keeper and every Keeper between it and safety (indices <= i),
  // with a short grab grace so you always get a moment to turn and run.
  chasing = new Set();
  for (let k = 0; k <= i; k++) { chasing.add(k); keeperStunUntil[k] = runT + 0.6; }
  // the crate now rides above your head
  spawnCarryCrate(ctx);
  ctx.engine.audio.playSfx("whoosh");
  ctx.services.ui.toast(`You grabbed the ${ZONES[i].name} crate! RUN back to the safe zone!`, { icon: "🏃", duration: 5 });
  emitState(ctx);
}

function spawnCarryCrate(ctx) {
  removeCarryCrate(ctx);
  try {
    carryIds.push(ctx.engine.parts.create({ size: [2.2, 2.2, 2.2], position: [0, -50, 0], color: "#8c5a3c", material: "wood", canCollide: false }));
    carryIds.push(ctx.engine.parts.create({ size: [2.4, 0.4, 2.4], position: [0, -50, 0], color: "#f5c948", material: "neon", canCollide: false }));
  } catch { /* fine */ }
}
function removeCarryCrate(ctx) {
  for (const id of carryIds) { try { ctx.engine.parts.remove(id); } catch { /* gone */ } }
  carryIds = [];
}
function placeCarryCrate(ctx, p) {
  if (!carryIds.length) return;
  try { ctx.engine.parts.setPosition(carryIds[0], [p[0], p[1] + 6.4, p[2]]); } catch { /* gone */ }
  if (carryIds[1]) { try { ctx.engine.parts.setPosition(carryIds[1], [p[0], p[1] + 7.6, p[2]]); } catch { /* gone */ } }
}

function deliverCrate(ctx, i) {
  const zone = ZONES[i];
  const e = eff();
  const pk = perks();
  const cm = e.coin * pk.crate; // crate Coins: every coin multiplier and the Crate Payout ladder
  const row = rollCrate(zone.key);
  let gotText;
  if (row.kind === "coins") {
    const amt = Math.floor(row.amount * cm);
    save.coins += amt; gotText = `${fmt(amt)} Coins`;
  } else {
    const had = ctx.services.avatar.owns(row.id);
    ctx.services.avatar.grantItem(row.id, "speed");
    // Timewarp comes bundled with the Time Hammer — the only way to get either.
    if (row.id === "aura_timewarp") { try { ctx.services.avatar.grantItem("gear_timehammer", "speed"); } catch { /* fine */ } }
    if (had) { const bonus = Math.floor(500 * cm); save.coins += bonus; gotText = `${row.note} (owned) → ${fmt(bonus)} Coins`; }
    else gotText = row.note;
  }
  // buff roll (30/5/0.5%) and the rare special-ability roll (1%)
  let buffDrop = null, abilityDrop = null;
  const bf = rollBuff(e.luck);
  if (bf) {
    if (save.buffs.includes(bf.id)) { const dup = Math.floor(300 * cm); save.coins += dup; buffDrop = { bf, dup }; }
    else { save.buffs.push(bf.id); buffDrop = { bf, dup: 0 }; }
  }
  const ab = rollAbility(e.luck);
  if (ab) {
    if (save.abilities.includes(ab.id)) { const dup = Math.floor(1000 * cm); save.coins += dup; abilityDrop = { ab, dup }; }
    else { save.abilities.push(ab.id); if (!save.ability) save.ability = ab.id; abilityDrop = { ab, dup: 0 }; }
  }
  if (!save.reached[i]) {
    save.reached[i] = true;
    ctx.services.economy.award(zone.firstReachOofbux, "speed:" + zone.key);
    ctx.services.badges.award("zone" + (i + 1));
    if (ZONES.every((_, z) => save.reached[z])) ctx.services.badges.award("all");
  }
  cooldown[i] = CRATE_COOLDOWN_S * pk.restockMult;
  carrying = null; chasing.clear(); removeCarryCrate(ctx);
  for (let k = 0; k < world.zones.length; k++) resetKeeper(ctx, k);
  saveNow(ctx);
  ctx.engine.audio.playSfx(abilityDrop && !abilityDrop.dup ? "sparkle" : "fanfare");
  refreshAbilityButton();
  openCratePanel(ctx, i, row, gotText, buffDrop, abilityDrop);
  emitState(ctx);
}

function dropCrate(ctx) {
  if (carrying === null) return;
  const i = carrying;
  carrying = null; chasing.clear(); removeCarryCrate(ctx);
  for (let k = 0; k < world.zones.length; k++) resetKeeper(ctx, k);
  ctx.engine.audio.playSfx("denied");
  ctx.services.ui.toast(`The Keepers caught you — you dropped the ${ZONES[i].name} crate!`, { icon: "😈", duration: 4 });
  emitState(ctx);
}

function openCratePanel(ctx, i, wonRow, gotText, buffDrop, abilityDrop) {
  const zone = ZONES[i];
  const panel = ctx.services.ui.openPanel({ title: `${zone.icon} ${zone.name} Crate — delivered!`, onClose: () => { panelOpen = false; } });
  panelOpen = true;
  const body = panel.bodyEl;
  if (!body) { panelOpen = false; return; }
  body.append(DOM.el("div", "text-align:center;font-size:var(--oof-size-lg,20px);font-weight:800;margin-bottom:4px;", `You got: ${gotText}`));
  const banner = (thing, tint, label, sub) => {
    const b = DOM.el("div", "display:flex;align-items:center;gap:10px;justify-content:center;margin:8px 0;padding:8px;border-radius:10px;"
      + "background:rgba(255,255,255,.05);border:1px solid " + tint + ";");
    b.append(DOM.badge(thing, 40));
    const t = DOM.el("div", "");
    t.append(DOM.el("div", "font-weight:800;color:" + tint + ";", label));
    t.append(DOM.el("div", "font-size:var(--oof-size-sm,13px);color:var(--oof-text-dim,#8a93a6);", sub));
    b.append(t);
    body.append(b);
  };
  if (abilityDrop) banner(abilityDrop.ab, "#f5c948",
    `⚡ SPECIAL ABILITY: ${abilityDrop.ab.name}`,
    abilityDrop.dup ? `Already owned → +${fmt(abilityDrop.dup)} Coins` : abilityDrop.ab.blurb + " — equipped!");
  if (buffDrop) banner(buffDrop.bf, BUFF_RARITY[buffDrop.bf.rarity].tint,
    `${BUFF_RARITY[buffDrop.bf.rarity].label} BUFF: ${buffDrop.bf.name}`,
    buffDrop.dup ? `Already owned → +${fmt(buffDrop.dup)} Coins` : buffDrop.bf.blurb + " — in your inventory!");
  body.append(DOM.el("div", "text-align:center;color:var(--oof-text-dim,#8a93a6);font-size:var(--oof-size-sm,13px);margin-bottom:10px;",
    "Every drop and its real odds — read off the same weights the roll uses."));
  const total = weightTotal(zone.key);
  for (const row of tableFor(zone.key)) {
    const isWon = row === wonRow;
    const line = DOM.el("div", "display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:8px;margin-bottom:6px;"
      + "background:var(--oof-bg-2,#171a24);border:1px solid " + (isWon ? RARITY[row.rarity].tint : "var(--oof-line,#2b3040)") + ";");
    line.append(DOM.el("span", "font-size:20px;line-height:1;", row.icon));
    const mid = DOM.el("div", "flex:1;min-width:0;");
    mid.append(DOM.el("div", "font-weight:700;", row.kind === "coins" ? `${fmt(row.amount)} Coins` : row.note));
    mid.append(DOM.el("div", "font-size:var(--oof-size-sm,13px);color:" + RARITY[row.rarity].tint + ";", RARITY[row.rarity].label));
    line.append(mid);
    line.append(DOM.el("span", "font-variant-numeric:tabular-nums;color:var(--oof-text-dim,#8a93a6);white-space:nowrap;", oddsText(row.weight, total)));
    body.append(line);
  }
}

// ---- abilities --------------------------------------------------------------------

function activateAbility(ctx) {
  const id = save.ability;
  const ab = id ? abilityById(id) : null;
  if (!ab) { ctx.services.ui.toast("Equip an ability first — find one in a crate.", { icon: "⚡", duration: 3 }); return; }
  if ((abilityReady[ab.id] || 0) > runT) { ctx.engine.audio.playSfx("denied"); return; }
  abilityReady[ab.id] = runT + ab.cooldownS * perks().cdMult;
  const p = ctx.player.position();
  if (ab.kind === "freeze") {
    keeperFreezeUntil = runT + ab.durS;
    ctx.services.ui.toast("Boss Freeze! Every Keeper is frozen solid.", { icon: "❄️", duration: 3 });
  } else if (ab.kind === "shock") {
    for (let i = 0; i < world.zones.length; i++) {
      if (Math.hypot(p[0] - keeperPos[i][0], p[2] - keeperPos[i][1]) <= ab.radius) keeperStunUntil[i] = runT + ab.durS;
    }
    ctx.services.ui.toast("Shockwave! Nearby Keepers stunned.", { icon: "⚡", duration: 3 });
  } else if (ab.kind === "blink") {
    try { ctx.player.teleport([Math.max(safeX - 2, p[0] - ab.dist), p[1], p[2]], 90); } catch { /* fine */ }
    ctx.services.ui.toast("Blink!", { icon: "💨", duration: 2 });
  } else if (ab.kind === "decoy") {
    decoy = { x: p[0], z: p[2], until: runT + ab.durS };
    ctx.services.ui.toast("Decoy dropped — the Keepers chase it!", { icon: "🪞", duration: 3 });
  } else if (ab.kind === "jinx") {
    // broadcast to nearby players over the presence STATE channel (no new net message
    // type — publish/state is already forwarded). Others honour it if they are close.
    try {
      const net = ctx.services.net;
      lastJinx = { t: runT, x: p[0], z: p[2], r: ab.radius, d: ab.durS };
      if (net && typeof net.publish === "function") net.publish(sharedState());
    } catch { /* offline: no one to jinx */ }
    for (let i = 0; i < world.zones.length; i++) {
      if (Math.hypot(p[0] - keeperPos[i][0], p[2] - keeperPos[i][1]) <= ab.radius) keeperStunUntil[i] = runT + ab.durS;
    }
    ctx.services.ui.toast("Jinx! Nearby players stunned.", { icon: "😵", duration: 3 });
  }
  ctx.engine.audio.playSfx("sparkle");
  refreshAbilityButton();
  emitState(ctx);
}

// what the room sees from us: our Speed (for the room fallback of the TOP 10 board) + our last Jinx.
// publish() replaces the whole state, so both always ride together.
let lastJinx = null, pubAt = -1e9;
function sharedState() {
  const st = { speed: Math.floor(save ? save.speed : 0) };
  if (lastJinx) st.jinx = lastJinx;
  return st;
}
function publishSpeed(ctx) {
  if (runT - pubAt < 5) return; // at most every 5 s: a climbing number must not flood the relay
  pubAt = runT;
  try { const net = ctx.services.net; if (net && typeof net.publish === "function") net.publish(sharedState()); } catch { /* offline */ }
}

// another player's Jinx: freeze our own movement briefly if we are close to its source.
function readIncomingJinx(ctx, p) {
  try {
    const net = ctx.services.net;
    if (!net || typeof net.roster !== "function") return;
    for (const peer of net.roster()) {
      const j = peer && peer.state && peer.state.jinx;
      if (!j) continue;
      // fresh (published within ~0.4 s of its stamp reaching us) and near us
      if (Math.hypot(p[0] - j.x, p[2] - j.z) <= (j.r || 16)) {
        // we cannot trust the peer's clock, so honour it once per distinct stamp
        if (!readIncomingJinx._seen) readIncomingJinx._seen = new Set();
        const key = peer.id + ":" + j.t;
        if (!readIncomingJinx._seen.has(key)) {
          readIncomingJinx._seen.add(key);
          jinxedUntil = runT + (j.d || 2);
          ctx.services.ui.toast("You were Jinxed! Frozen for a moment.", { icon: "😵", duration: 3 });
        }
      }
    }
  } catch { /* presence hiccup */ }
}

// ---------------------------------------------------------------------------------

function recolorTreadmill(ctx) {
  const tm = treadmillById(save.treadmill);
  const t = world.tread;
  if (!t) return;
  const set = (id, color) => { try { ctx.engine.parts.setColor(id, color); } catch { /* gone */ } };
  for (const id of t.beltIds) set(id, tm.belt);
  for (const id of t.stripeIds) set(id, tm.stripe);
  for (const id of t.glowIds) { set(id, tm.glow || tm.stripe); try { ctx.engine.parts.setEmissiveIntensity(id, tm.glow ? 1.6 : 0.6); } catch { /* gone */ } }
}

function openShop(ctx) {
  if (panelOpen) return;
  const panel = ctx.services.ui.openPanel({ title: "🛠 Treadmill & Upgrades", onClose: () => { panelOpen = false; } });
  panelOpen = true;
  const body = panel.bodyEl;
  if (!body) { panelOpen = false; return; }
  const coinLine = DOM.el("div", "text-align:center;font-weight:800;margin-bottom:12px;font-size:var(--oof-size-lg,20px);");
  const treadWrap = DOM.el("div", "margin-bottom:12px;");
  const upgWrap = DOM.el("div", "");
  body.append(coinLine, treadWrap, upgWrap);

  function upgRow(where, title, desc, level, max, cost, apply) {
    const wrap = DOM.el("div", "padding:10px;border-radius:8px;margin-bottom:8px;background:var(--oof-bg-2,#171a24);border:1px solid var(--oof-line,#2b3040);");
    const top = DOM.el("div", "display:flex;align-items:center;gap:8px;");
    const mid = DOM.el("div", "flex:1;min-width:0;");
    mid.append(DOM.el("div", "font-weight:700;", `${title}  (Lv ${level}/${max})`));
    mid.append(DOM.el("div", "font-size:var(--oof-size-sm,13px);color:var(--oof-text-dim,#8a93a6);", desc));
    top.append(mid);
    const maxed = level >= max;
    const afford = save.coins >= cost;
    top.append(DOM.btn(maxed ? "MAX" : `${fmt(cost)} 🪙`, () => {
      if (maxed || save.coins < cost) return;
      save.coins -= cost; apply(); saveNow(ctx); ctx.engine.audio.playSfx("buy"); repaint(); emitState(ctx);
    }, maxed || !afford));
    wrap.append(top); where.append(wrap);
  }
  function repaint() {
    coinLine.textContent = `🪙 ${fmt(save.coins)} Coins`;
    treadWrap.textContent = "";
    const idx = treadmillIndex(save.treadmill);
    const cur = TREADMILLS[idx];
    const next = TREADMILLS[idx + 1] || null;
    const card = DOM.el("div", "padding:10px;border-radius:10px;background:var(--oof-bg-2,#171a24);border:1px solid var(--oof-accent,#ff7a1a);");
    card.append(DOM.el("div", "font-weight:800;", `Treadmill: ${cur.name}  (${idx + 1}/${TREADMILLS.length})`));
    card.append(DOM.el("div", "font-size:var(--oof-size-sm,13px);color:var(--oof-text-dim,#8a93a6);margin-bottom:6px;",
      `Trains ×${cur.gain.toFixed(cur.gain < 10 ? 1 : 0)} Speed. ${next ? "" : "This is the ultimate treadmill."}`));
    if (next) {
      const row = DOM.el("div", "display:flex;align-items:center;gap:8px;");
      const mid = DOM.el("div", "flex:1;min-width:0;");
      mid.append(DOM.el("div", "font-weight:700;", `Next: ${next.name}`));
      mid.append(DOM.el("div", "font-size:var(--oof-size-sm,13px);color:var(--oof-text-dim,#8a93a6);", `Trains ×${next.gain.toFixed(next.gain < 10 ? 1 : 0)} Speed`));
      row.append(mid);
      row.append(DOM.btn(`${fmt(next.cost)} 🪙`, () => { if (buyNextTreadmill(ctx)) repaint(); }, save.coins < next.cost));
      card.append(row);
    }
    treadWrap.append(card);
    upgWrap.textContent = "";
    upgRow(upgWrap, "Motor", `Train faster (+6/level). Now ${gainPerSec(save.motor)}/sec before the treadmill's ×${treadmillById(save.treadmill).gain}.`,
      save.motor, MOTOR_MAX, motorCost(save.motor), () => { save.motor++; });
    upgRow(upgWrap, "Running Shoes", `Turn Speed into pace — beat faster Keepers. Level ${save.shoes}.`,
      save.shoes, SHOES_MAX, shoesCost(save.shoes), () => { save.shoes++; });
    // the ten long ladders (config UPGRADES): none is a jump, none is another treadmill
    upgWrap.append(DOM.el("div", "font-weight:800;margin:14px 0 6px;", "⭐ Upgrades"));
    for (const u of UPGRADES) {
      const lv = upgradeLevel(save.upgrades, u.id);
      upgRow(upgWrap, `${u.icon} ${u.name}`, u.blurb + " " + upgradeNow(u.id), lv, u.max, upgradeCost(u.id, lv), () => {
        save.upgrades[u.id] = lv + 1;
      });
    }
    // rebirth: Speed and Coins for a permanent multiplier
    const need = rebirthNeed(save.rebirths);
    const rb = DOM.el("div", "padding:10px;border-radius:10px;margin-top:14px;background:var(--oof-bg-2,#171a24);border:1px solid #a05cff;");
    rb.append(DOM.el("div", "font-weight:800;", `🌀 Rebirth  (${save.rebirths}/${REBIRTH.max})`));
    rb.append(DOM.el("div", "font-size:var(--oof-size-sm,13px);color:var(--oof-text-dim,#8a93a6);margin-bottom:6px;",
      `Reset your Speed and Coins for a permanent +${REBIRTH.trainPer * 100}% training and +${REBIRTH.coinPer * 100}% Coins each. `
      + `Treadmills, belts, upgrades, buffs, auras and boss wins are kept. Needs ${fmt(need)} Speed.`));
    const maxedRb = save.rebirths >= REBIRTH.max;
    const armed = rebirthArmedUntil > runT;
    rb.append(DOM.btn(maxedRb ? "MAX" : armed ? "Tap again to REBIRTH" : `Rebirth (${fmt(need)} Speed)`, () => {
      if (rebirthArmedUntil > runT) { doRebirth(ctx); rebirthArmedUntil = 0; } else rebirthArmedUntil = runT + 4;
      repaint();
    }, maxedRb || save.speed < need));
    upgWrap.append(rb);
  }
  repaint();
}

function upgradeNow(id) {
  const pk = perks();
  switch (id) {
    case "coinMult": return `Now ×${pk.coin.toFixed(2)}.`;
    case "cratePay": return `Now ×${pk.crate.toFixed(2)}.`;
    case "luck": return `Now ×${pk.luck.toFixed(2)}.`;
    case "bossDmg": return `Now ×${pk.bossDmg.toFixed(2)}.`;
    case "powerTime": return `Now ×${pk.powerTime.toFixed(2)}.`;
    case "recharge": return `Now ×${pk.cdMult.toFixed(2)} cooldowns.`;
    case "autoTrain": return `Now ${Math.round(pk.autoTrain * 100)}%.`;
    case "coinDrip": return `Now ${fmt(Math.floor(pk.drip * eff().coin))}/sec.`;
    case "keeperRepel": return `Now −${Math.round(pk.keeperSlow * 100)}%.`;
    case "restock": return `Now ×${pk.restockMult.toFixed(2)} restock time.`;
    default: return "";
  }
}

function doRebirth(ctx) {
  const need = rebirthNeed(save.rebirths);
  if (save.speed < need || save.rebirths >= REBIRTH.max || carrying !== null) { ctx.engine.audio.playSfx("denied"); return false; }
  save.rebirths++;
  save.speed = 0; save.coins = 0;
  saveNow(ctx);
  ctx.engine.audio.playSfx("fanfare");
  ctx.services.ui.toast(`REBIRTH ${save.rebirths}! Training ×${perks().train.toFixed(1)}, Coins ×${(1 + save.rebirths * REBIRTH.coinPer).toFixed(2)} forever.`, { icon: "🌀", duration: 5 });
  emitState(ctx);
  return true;
}

// ---- Pro Belts ---------------------------------------------------------------------

function buyProBelt(ctx, id) {
  const b = proBeltById(id);
  if (!b || save.pro.includes(id) || save.coins < b.cost) { ctx.engine.audio.playSfx("denied"); return false; }
  save.coins -= b.cost; save.pro.push(id);
  saveNow(ctx); ctx.engine.audio.playSfx("purchase");
  ctx.services.ui.toast(`${b.name} unlocked! Stand on it: ×${b.mult} your treadmill.`, { icon: "🏭", duration: 4 });
  emitState(ctx);
  return true;
}
function openProPanel(ctx, id) {
  if (panelOpen || carrying !== null) return;
  const b = proBeltById(id);
  if (!b) return;
  const panel = ctx.services.ui.openPanel({ title: `🏭 ${b.name}`, onClose: () => { panelOpen = false; } });
  panelOpen = true;
  const body = panel.bodyEl;
  if (!body) { panelOpen = false; return; }
  function repaint() {
    body.textContent = "";
    const owned = save.pro.includes(id);
    body.append(DOM.el("div", "margin-bottom:10px;", `Trains ×${b.mult} your current treadmill (${fmt(trainRate() * b.mult)} Speed/sec right now). `
      + `Bought once, kept forever — even through a rebirth.`));
    body.append(owned
      ? DOM.el("div", "font-weight:800;color:#3ddc84;", "✔ Owned — stand on the belt to train.")
      : DOM.btn(`Buy for ${fmt(b.cost)} 🪙`, () => { if (buyProBelt(ctx, id)) repaint(); }, save.coins < b.cost));
  }
  repaint();
}

// ---- Bosses ------------------------------------------------------------------------

function goToBoss(ctx, key) {
  if (carrying !== null) { ctx.services.ui.toast("Bring your crate home first — no crates through portals!", { icon: "📦", duration: 3 }); ctx.engine.audio.playSfx("denied"); return; }
  const a = bossArrival(key);
  try { ctx.player.teleport(a.pos, a.yaw); } catch { /* fine */ }
  ctx.engine.audio.playSfx("teleport");
  const b = bossByKey(key);
  ctx.services.ui.toast(`${b.icon} ${b.name}: ${b.blurb}`, { icon: "🌀", duration: 6 });
}
function goHome(ctx) {
  try { ctx.player.teleport(BOSS_HOME.slice(), 90); } catch { /* fine */ }
  ctx.engine.audio.playSfx("teleport");
}

function onBossWin(ctx, key) {
  const b = bossByKey(key);
  const rec = save.bosses[key];
  const r = bossReward(b, rec.wins, eff().coin);
  rec.wins = r.win;
  save.coins += r.coins;
  const durMult = perks().powerTime;
  for (const id of r.powerups) grantPowerup(save.powerups, id, durMult);
  let auraNew = false;
  if (r.aura) {
    try { auraNew = !ctx.services.avatar.owns(r.aura); ctx.services.avatar.grantItem(r.aura, "speed"); } catch { /* fine */ }
  }
  if (r.oofbux > 0) { try { ctx.services.economy.award(r.oofbux, "speedboss:" + key); } catch { /* fine */ } }
  if (r.win === 1) { try { ctx.services.badges.award(key); } catch { /* fine */ } }
  saveNow(ctx);
  emitState(ctx);
  openBossRewardPanel(ctx, b, r, auraNew);
}

function openBossRewardPanel(ctx, b, r, auraNew) {
  // openPanel closes whatever panel was up: the win moment always shows
  const panel = ctx.services.ui.openPanel({ title: `${b.icon} ${b.name} defeated!`, onClose: () => { panelOpen = false; } });
  panelOpen = true;
  const body = panel.bodyEl;
  if (!body) { panelOpen = false; return; }
  body.append(DOM.el("div", "font-weight:800;font-size:var(--oof-size-lg,20px);text-align:center;margin-bottom:10px;", `Win #${r.win}`));
  body.append(DOM.el("div", "margin-bottom:6px;", `🪙 +${fmt(r.coins)} Coins`));
  if (r.oofbux > 0) body.append(DOM.el("div", "margin-bottom:6px;", `💎 +${r.oofbux} Oofbux (first win bonus)`));
  for (const id of r.powerups) {
    const p = powerupById(id);
    const row = DOM.el("div", "display:flex;align-items:center;gap:8px;margin-bottom:6px;");
    row.append(DOM.badge(p, 34), DOM.el("div", "", `${p.name} — ${p.blurb} (${Math.ceil(save.powerups[id] || 0)}s)`));
    body.append(row);
  }
  if (r.aura) {
    const a = b.auras.find((x) => x.id === r.aura);
    body.append(DOM.el("div", "margin:10px 0 6px;font-weight:800;color:#ffd93d;", `✨ NEW AURA: ${a.name}${auraNew ? "" : " (already owned)"} — equip it in the Avatar shop!`));
  }
  const nextA = b.auras.find((x) => x.wins > r.win);
  body.append(DOM.el("div", "font-size:var(--oof-size-sm,13px);color:var(--oof-text-dim,#8a93a6);margin-top:8px;",
    nextA ? `Next aura: ${nextA.name} at win ${nextA.wins} (${nextA.wins - r.win} to go).` : "You have every aura this boss gives. Keep farming it for 🪙 and power-ups!"));
}

function openBossPanel(ctx) {
  if (panelOpen) return;
  const panel = ctx.services.ui.openPanel({ title: "⚔ Bosses", onClose: () => { panelOpen = false; } });
  panelOpen = true;
  const body = panel.bodyEl;
  if (!body) { panelOpen = false; return; }
  for (const b of BOSSES) {
    const rec = save.bosses[b.key];
    const card = DOM.el("div", `padding:10px;border-radius:10px;margin-bottom:10px;background:var(--oof-bg-2,#171a24);border:1px solid ${b.color};`);
    card.append(DOM.el("div", "font-weight:800;", `${b.icon} ${b.name} — ${rec.wins} win${rec.wins === 1 ? "" : "s"}`));
    card.append(DOM.el("div", "font-size:var(--oof-size-sm,13px);color:var(--oof-text-dim,#8a93a6);margin:4px 0;", b.blurb));
    card.append(DOM.el("div", "font-size:var(--oof-size-sm,13px);margin-bottom:4px;",
      `Pays ${fmt(Math.floor(b.coins * eff().coin))} 🪙 + ${b.powerups.map((id) => powerupById(id).name).join(", ")}`
      + (rec.wins === 0 ? ` + ${b.firstOofbux} Oofbux (first win)` : "")));
    card.append(DOM.el("div", "font-size:var(--oof-size-sm,13px);margin-bottom:6px;",
      "Auras: " + b.auras.map((a) => `${rec.wins >= a.wins ? "✔" : "🔒"} ${a.name} (win ${a.wins})`).join(" · ")));
    card.append(DOM.btn(carrying !== null ? "Bring your crate home first" : `🌀 Go fight ${b.name}`, () => {
      try { panel.close(); } catch { /* fine */ }
      panelOpen = false;
      goToBoss(ctx, b.key);
    }, carrying !== null));
    body.append(card);
  }
}

// ---------------------------------------------------------------------------------

function hud(ctx) {
  const ui = ctx.services.ui;
  ui.setHudStat("spSpeed", { icon: "🏃", label: "Speed", value: fmt(save.speed) });
  ui.setHudStat("spCoins", { icon: "🪙", label: "Coins", value: fmt(save.coins) });
  ui.setHudStat("spTier", { icon: "🏭", label: "Treadmill", value: treadmillById(save.treadmill).name.replace(" Treadmill", "") });
  const reached = save.reached.filter(Boolean).length;
  ui.setHudStat("spZones", { icon: "🏁", label: "Crates", value: `${reached}/${ZONES.length}` });
  if (carrying !== null) ui.setHudStat("spCarry", { icon: "📦", label: "Carrying!", value: "get to the safe zone!" });
  else if (onTreadmill || onPro) ui.setHudStat("spCarry", { icon: "⚡", label: onPro ? proBeltById(onPro).name : "Treadmill", value: onTreadmill ? "training…" : "buy it at its pad" });
  else ui.removeHudStat("spCarry");
  const ups = POWERUPS.filter((pu) => save.powerups[pu.id] > 0);
  if (ups.length) ui.setHudStat("spPower", { icon: "⚡", label: "Power-ups", value: ups.map((pu) => `${pu.icon}${Math.ceil(save.powerups[pu.id])}s`).join(" ") });
  else ui.removeHudStat("spPower");
  if (save.rebirths > 0) ui.setHudStat("spRebirth", { icon: "🌀", label: "Rebirths", value: String(save.rebirths) });
}

function emitState(ctx) {
  try {
    const e = eff();
    ctx.events.emit("sp:state", {
      speed: save.speed, coins: save.coins, motor: save.motor, shoes: save.shoes,
      treadmill: save.treadmill, buffs: save.buffs.slice(), equipped: save.equipped.slice(),
      abilities: save.abilities.slice(), ability: save.ability,
      reached: save.reached.slice(), carrying, chasing: [...chasing], cooldown: cooldown.slice(),
      walk: walkForBuffed(save.speed, save.shoes, e.pace), onTreadmill, chased: isChased(), safeX, eff: e,
      abilityReady: { ...abilityReady }, runT,
      keepers: world ? world.zones.map((_, i) => keeperPos[i] ? keeperPos[i].slice() : null) : [],
      upgrades: { ...save.upgrades }, rebirths: save.rebirths, pro: save.pro.slice(), onPro,
      powerups: { ...save.powerups }, bossWins: Object.fromEntries(Object.entries(save.bosses).map(([k, v]) => [k, v.wins])),
      boss: bosses ? bosses.state() : null, perks: perks(), trainRate: trainRate(),
    });
  } catch { /* an events hiccup must not stop the run */ }
}

// ---------------------------------------------------------------------------------

export function init(ctx) {
  subs = [];
  live = new Map();
  carrying = null; chasing = new Set();
  keeperFreezeUntil = 0; decoy = null; jinxedUntil = 0; carryIds = [];
  abilityReady = {};
  runT = 0; hudAt = 0; onTreadmill = false; panelOpen = false;
  lastMusic = "clash"; // place.json starts on clash; the end-game switches to voidchill
  loadSave(ctx);

  world = buildWorld(save.treadmill);
  safeX = world.safeX;
  const parts = ctx.engine.parts;
  for (const def of world.parts) {
    try { parts.create(def); live.set(def.id, def.id); } catch { /* one bad part is not a dead Place */ }
  }
  recolorTreadmill(ctx);
  lastJinx = null; pubAt = -1e9;
  try { board.init(ctx); } catch { /* the board is decor: never a dead Place */ }

  keeperPos = world.zones.map((_, i) => keeperHome(i));
  keeperStunUntil = world.zones.map(() => 0);
  cooldown = world.zones.map(() => 0);
  for (let i = 0; i < world.zones.length; i++) placeKeeper(ctx, i);

  for (let i = 0; i < ZONES.length; i++) {
    subs.push(ctx.events.on("touch:sp_crate" + i, () => startCarry(ctx, i)));
  }
  subs.push(ctx.events.on("touch:sp_upgrade", () => openShop(ctx)));
  for (const b of PRO_BELTS) subs.push(ctx.events.on("touch:sp_pro_" + b.id, () => openProPanel(ctx, b.id)));
  for (const b of BOSSES) subs.push(ctx.events.on("touch:sp_portal_" + b.key, () => goToBoss(ctx, b.key)));
  subs.push(ctx.events.on("touch:sp_boss_home", () => { if (!bosses || !bosses.busy()) goHome(ctx); }));
  subs.push(ctx.events.on("touch:sp_titan_start", () => { if (bosses) bosses.startTitan(); }));
  subs.push(ctx.events.on("touch:sp_titan_boost", () => { if (bosses) bosses.boost(); }));
  subs.push(ctx.events.on("touch:sp_colossus_start", () => { if (bosses) bosses.startColossus(); }));
  try {
    bosses = createBosses(ctx, { onWin: (key) => onBossWin(ctx, key), bossDamage: () => perks().bossDmg });
  } catch (err) { console.warn("[speed] bosses failed to build", err); bosses = null; }

  buffBar = buildBuffBar();
  refreshBuffBar();
  buildActionButtons(ctx);
  buildAbilityButton(ctx);
  openInventory = () => openInventoryPanel(ctx);

  try { ctx.player.setWalkSpeed(walkForBuffed(save.speed, save.shoes, eff().pace)); } catch { /* fine */ }

  hud(ctx);
  emitState(ctx);
  if (!welcomed) {
    welcomed = true;
    ctx.services.ui.toast("Stand on the treadmill to train (it runs for you). Then run out, STEAL a crate, and race it back past the green line before the Keepers catch you!", { icon: "🏃", duration: 9 });
  }
}

export function update(dt, ctx) {
  if (!world) return;
  runT += dt;
  const p = ctx.player.position();
  const e = eff();
  const safe = p[0] < safeX;

  // Out in the Void/Flash end-game the frantic track gives way to a calm, dreamy one.
  // Hysteresis (enter at 300, leave at 270) so it never flickers at the boundary. Only
  // on the avenue itself: the boss arenas are far off to the sides and keep "clash".
  const onAvenue = Math.abs(p[2]) < 60;
  const wantMusic = onAvenue && (lastMusic === "voidchill" ? p[0] >= 270 : p[0] >= 300) ? "voidchill" : "clash";
  if (wantMusic !== lastMusic) {
    try { ctx.engine.audio.playMusic(wantMusic); } catch { /* audio may be muted */ }
    lastMusic = wantMusic;
  }

  // incoming Jinx from another player freezes us
  readIncomingJinx(ctx, p);
  const frozenSelf = jinxedUntil > runT;

  // treadmill auto-run (only when not carrying and not frozen)
  const onBelt = Math.abs(p[0] - TREAD.cx) <= TREAD.w / 2 + 0.5
    && Math.abs(p[2] - TREAD.cz) <= TREAD.d / 2 + 0.5 && p[1] <= FLOOR_TOP + 4;
  // the Pro Belts: only the ones you own train (the others show their buy pad)
  const pro = proBeltAt(p[0], p[2], p[1]);
  onPro = pro;
  const proMult = pro && save.pro.includes(pro) ? proBeltById(pro).mult : 0;
  onTreadmill = onBelt || proMult > 0;
  const pk = perks();
  if (!frozenSelf) {
    const rate = trainRate();
    if (proMult > 0) save.speed += rate * proMult * dt;
    else if (onBelt) save.speed += rate * dt;
    else if (pk.autoTrain > 0) save.speed += rate * pk.autoTrain * dt; // the Auto Trainer, anywhere else
  }
  if (pk.drip > 0) save.coins += pk.drip * e.coin * dt;
  // power-ups tick down in sim time (and are saved with what is left)
  for (const id of Object.keys(save.powerups)) {
    save.powerups[id] -= dt;
    if (!(save.powerups[id] > 0)) { delete save.powerups[id]; const pu = powerupById(id); if (pu) ctx.services.ui.toast(`${pu.name} wore off.`, { icon: pu.icon, duration: 2 }); }
  }
  if (bosses) { try { bosses.update(dt, p); } catch (err) { console.warn("[speed] boss tick failed", err); } }
  const bossFrozen = bosses ? bosses.frozen() : false;
  const paceMult = e.pace * (bosses ? bosses.paceMult() : 1);
  try { ctx.player.setWalkSpeed(frozenSelf || bossFrozen ? 0 : walkForBuffed(save.speed, save.shoes, paceMult)); } catch { /* fine */ }

  // carrying: follow the crate, deliver on reaching safety
  if (carrying !== null) {
    placeCarryCrate(ctx, p);
    if (safe) { deliverCrate(ctx, carrying); }
  }

  // keepers
  const frozen = keeperFreezeUntil > runT;
  const target = decoy && decoy.until > runT ? [decoy.x, decoy.z] : [p[0], p[2]];
  for (let i = 0; i < world.zones.length; i++) {
    if (cooldown[i] > 0) cooldown[i] = Math.max(0, cooldown[i] - dt);
    const home = keeperHome(i);
    if (chasing.has(i) && carrying !== null) {
      const stunned = frozen || keeperStunUntil[i] > runT;
      if (!stunned) {
        const kx = keeperPos[i][0], kz = keeperPos[i][1];
        const dx = target[0] - kx, dz = target[1] - kz;
        const d = Math.hypot(dx, dz) || 1;
        const step = ZONES[i].keeper * (1 - e.keeperSlow) * dt;
        let nx = kx + (dx / d) * step, nz = kz + (dz / d) * step;
        if (nx < safeX) nx = safeX; // never cross into the safe zone
        keeperPos[i] = [nx, nz];
        placeKeeper(ctx, i);
      }
      // caught?
      if (!safe && Math.hypot(p[0] - keeperPos[i][0], p[2] - keeperPos[i][1]) <= TAG_R) { dropCrate(ctx); break; }
    } else {
      const kx = keeperPos[i][0], kz = keeperPos[i][1];
      const dx = home[0] - kx, dz = home[1] - kz;
      const d = Math.hypot(dx, dz);
      if (d > 0.5) {
        const stp = Math.min(d, KEEPER_RETURN * dt);
        keeperPos[i] = [kx + (dx / d) * stp, kz + (dz / d) * stp];
        placeKeeper(ctx, i);
      }
    }
  }

  try { board.update(ctx, save.speed); } catch { /* decor */ }
  publishSpeed(ctx);
  if (runT - hudAt >= HUD_EVERY_S) { hudAt = runT; hud(ctx); refreshActionButtons(); refreshAbilityButton(); emitState(ctx); saveNow(ctx); }
}

export function dispose(ctx) {
  for (const off of subs) { try { off(); } catch { /* already gone */ } }
  subs = [];
  removeCarryCrate(ctx);
  try { board.dispose(ctx); } catch { /* gone */ }
  for (const node of [buffBar, actionButtons && actionButtons.wrap, abilityBtn]) {
    if (node && node.parentNode) node.parentNode.removeChild(node);
  }
  buffBar = null; actionButtons = null; abilityBtn = null; openInventory = null;
  if (bosses) { try { bosses.dispose(); } catch { /* gone */ } bosses = null; }
  onPro = null; rebirthArmedUntil = 0;
  if (ctx && ctx.services && ctx.services.ui) {
    for (const k of ["spSpeed", "spCoins", "spTier", "spZones", "spCarry", "spPower", "spRebirth"]) ctx.services.ui.removeHudStat(k);
  }
  try { ctx.player.setWalkSpeed(16); } catch { /* fine */ }
  world = null; live = new Map(); save = null;
  carrying = null; chasing = new Set(); keeperPos = []; keeperStunUntil = []; cooldown = []; carryIds = [];
}

// Smoke hook (tools/smoke.js scenario:speed): grant Coins/Speed so the boss, upgrade,
// Pro Belt and rebirth checks run in seconds instead of hours. Only with ?smoke=1.
export function debugGrant(g) {
  if (!save || typeof location === "undefined" || !/[?&]smoke=1\b/.test(location.search)) return false;
  if (g && Number.isFinite(g.coins)) save.coins += g.coins;
  if (g && Number.isFinite(g.speed)) save.speed += g.speed;
  return true;
}
