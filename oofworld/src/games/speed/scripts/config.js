// src/games/speed/scripts/config.js — Speed Simulator's numbers and pure helpers.
// Spec 24 §3/§4/§6. Pure data + pure functions: no imports, no DOM, no ctx, so
// tools/validate.js can run the real mapping and the real economy curve (rule 24:S1).

// The world run-speed the engine can actually apply tops out at 100 (physics.setWalkSpeed
// clamps there). The Speed STAT grows without limit — it is the HUD number and what the
// Keepers' speeds are compared against — but it is MAPPED to a run-speed that stays well
// under the cap, with diminishing returns, so a bigger number always helps a little and
// never slams into the ceiling.
export const BASE_WALK = 16;   // a standing start, before any training
export const WALK_MAX = 64;    // the fastest legs the mapping will ever grant (< 100 cap)
export const SPEED_SCALE = 50; // how much stat one "doubling" of the log is worth

// Running Shoes widen the gap the stat buys: level 0 barely helps, level 10 is a sprint.
export function shoeFactor(shoes) { return 6 + Math.max(0, Math.min(10, shoes | 0)) * 1.4; }

// stat -> world run-speed (studs/sec). Monotonic in `speed`, asymptotic to WALK_MAX.
export function walkFor(speed, shoes) {
  const s = Math.max(0, Number(speed) || 0);
  const w = BASE_WALK + shoeFactor(shoes) * Math.log2(1 + s / SPEED_SCALE);
  return Math.max(BASE_WALK, Math.min(WALK_MAX, w));
}

// The smallest stat whose run-speed BEATS a keeper by `margin` — used for the "you need
// about N speed" gate text and the reachability test. Inverts walkFor at fixed shoes.
export function speedToBeat(keeperSpeed, shoes, margin = 2) {
  const factor = shoeFactor(shoes);
  const target = keeperSpeed + margin - BASE_WALK;
  if (target <= 0) return 0;
  return Math.ceil((Math.pow(2, target / factor) - 1) * SPEED_SCALE);
}

// Treadmill gain: motor level lifts stat-per-second while you run on it.
export function gainPerSec(motor) { return 8 + Math.max(0, Math.min(10, motor | 0)) * 6; }

export const AUTO_RUN_COST = 2000; // Coins; one-time, then the treadmill runs itself

// Upgrade cost curves (Coins). Level is the CURRENT level being bought (0 -> 1 etc.).
export function motorCost(level) { return Math.round(50 * Math.pow(1.8, level)); }
export function shoesCost(level) { return Math.round(70 * Math.pow(1.85, level)); }
export const MOTOR_MAX = 10;
export const SHOES_MAX = 10;

// The six zones, entrance to finish. `keeper` is how fast that zone's Keeper runs
// (studs/sec, all < WALK_MAX so every one is beatable with enough training + shoes).
// `firstReachOofbux` is paid ONCE, ever, the first time you touch that zone's crate.
export const ZONES = Object.freeze([
  Object.freeze({ key: "grass", name: "Grassy Track", icon: "🌱", keeper: 24, firstReachOofbux: 40, color: "#4f9e3f", sky: "#8fce7a" }),
  Object.freeze({ key: "ridge", name: "Windy Ridge", icon: "🌬️", keeper: 31, firstReachOofbux: 80, color: "#8bd0e6", sky: "#bfe6f2" }),
  Object.freeze({ key: "neon", name: "Neon City", icon: "🌆", keeper: 38, firstReachOofbux: 140, color: "#b64bd6", sky: "#2a1140" }),
  Object.freeze({ key: "storm", name: "Storm Flats", icon: "⛈️", keeper: 45, firstReachOofbux: 220, color: "#5866a8", sky: "#3a4363" }),
  Object.freeze({ key: "volcano", name: "Volcano Rim", icon: "🌋", keeper: 52, firstReachOofbux: 340, color: "#e0562f", sky: "#5a2418" }),
  Object.freeze({ key: "light", name: "Lightspeed Gate", icon: "✨", keeper: 59, firstReachOofbux: 500, color: "#ffd93d", sky: "#101018" }),
  // The two end-game areas (added 2026-09-13). The Void is a vast dark expanse far past
  // the last gate; the Flash is bigger still — the ultimate. Both need top treadmills,
  // shoes and buffs (their Keepers run faster than base pace, so a pace buff is required).
  Object.freeze({ key: "void", name: "The Void", icon: "🕳️", keeper: 68, firstReachOofbux: 700, color: "#2a1a4a", sky: "#05030f" }),
  Object.freeze({ key: "flash", name: "The Flash Zone", icon: "🌟", keeper: 94, firstReachOofbux: 1000, color: "#ffe23a", sky: "#fffbe0" }),
  // Past the sun: THE finale (added 2026-09-10). The Big Bang — a blinding singularity
  // erupting into newborn rainbow galaxies, and a Keeper at the very edge of what is
  // beatable. Its crate pays ~30x the Flash's Coins. (A literal "15x the sun Keeper"
  // would be ~1200 studs/sec — utterly unbeatable, since the engine caps run-pace near
  // 100 [WALK_MAX_BUFFED 92]; so its Keeper is instead the fastest a run can still out-pace
  // at max shoes + the best pace buff. Same honesty as §12's capped 100x/25x lengths.)
  Object.freeze({ key: "bang", name: "The Big Bang", icon: "💥", keeper: 96, firstReachOofbux: 1500, color: "#ff5ccb", sky: "#12001a" }),
]);

// A crate you have reached goes on cooldown so a zone is a repeatable grind, not a
// one-tap infinite faucet. Session-only (not saved): wall-clock is not in the save API.
export const CRATE_COOLDOWN_S = 18;

// Number units. Extended 2026-12-15 past Qi: the upgrade ladders now climb into the
// sextillions and beyond, and a price must never print as "1234567Qi".
export const FMT_UNITS = Object.freeze(["", "K", "M", "B", "T", "Qa", "Qi", "Sx", "Sp", "Oc", "No", "Dc", "Ud", "Dd", "Td", "Qad", "Qid"]);
export function fmt(n) {
  n = Math.floor(Number(n) || 0);
  if (!Number.isFinite(n)) return "∞";
  if (n < 1000) return String(n);
  let u = 0;
  while (n >= 1000 && u < FMT_UNITS.length - 1) { n /= 1000; u++; }
  // 999.95 would round up to "1000.0": carry it into the next unit instead
  if (n >= 999.5 && u < FMT_UNITS.length - 1) { n /= 1000; u++; }
  return (n < 10 ? n.toFixed(2) : n < 100 ? n.toFixed(1) : Math.floor(n)) + FMT_UNITS[u];
}

// ---------------------------------------------------------------------------------
// Treadmills (spec 24 §4, expanded 2026-09-11, again 2026-12-15). Seventeen tiers in the
// owner's order, rusty up to LIGHTNING, then eight more past it (Plasma … Infinity) for the
// late game the bosses and the big upgrade ladders open up. Each multiplies how fast the belt
// trains you (`gain`) and costs steeply more (Coins). You always own `rusty`; the rest
// are bought at the shop. `belt`/`stripe`/`rail`/`mat`/`glow` drive the look in
// layout.js so every tier is visibly a different, better machine.
// ---------------------------------------------------------------------------------
export const TREADMILLS = Object.freeze([
  Object.freeze({ id: "rusty",    name: "Rusty Treadmill",       gain: 1.0,  cost: 0,        belt: "#5a4a3a", stripe: "#3a2f24", rail: "#6b5a45", mat: "metal",   glow: null }),
  Object.freeze({ id: "dirt",     name: "Dirt Treadmill",        gain: 1.4,  cost: 400,      belt: "#6b4a2c", stripe: "#4a3320", rail: "#7a5a3a", mat: "plastic", glow: null }),
  Object.freeze({ id: "wooden",   name: "Wooden Treadmill",      gain: 1.9,  cost: 1400,     belt: "#8a5a34", stripe: "#5f3d20", rail: "#a06a3a", mat: "wood",    glow: null }),
  Object.freeze({ id: "metal",    name: "Metal Treadmill",       gain: 2.6,  cost: 4200,     belt: "#7d8694", stripe: "#565d70", rail: "#9aa3b8", mat: "metal",   glow: null }),
  Object.freeze({ id: "stone",    name: "Stone Treadmill",       gain: 3.5,  cost: 12000,    belt: "#5c6478", stripe: "#3b4152", rail: "#8a93a6", mat: "plastic", glow: null }),
  Object.freeze({ id: "dplate",   name: "Diamond-Plate Treadmill", gain: 4.8, cost: 34000,   belt: "#9aa3b8", stripe: "#6b7386", rail: "#c7cdd9", mat: "metal",   glow: null }),
  Object.freeze({ id: "gold",     name: "Gold Treadmill",        gain: 6.5,  cost: 95000,    belt: "#e0b23a", stripe: "#9c7a12", rail: "#f5cd30", mat: "metal",   glow: "#ffd93d" }),
  Object.freeze({ id: "diamond",  name: "Diamond Treadmill",     gain: 8.8,  cost: 260000,   belt: "#59d6e6", stripe: "#2a9fb5", rail: "#bff2fa", mat: "glass",   glow: "#7af0ff" }),
  Object.freeze({ id: "cherry",   name: "Cherry Treadmill",      gain: 12,   cost: 700000,   belt: "#e86a9c", stripe: "#b03c6c", rail: "#ffc0d8", mat: "wood",    glow: "#ff9ec8" }),
  Object.freeze({ id: "speedster", name: "Speedster Treadmill",  gain: 16,   cost: 1.9e6,    belt: "#2f7fff", stripe: "#1a4fbf", rail: "#8fc0ff", mat: "neon",    glow: "#40a0ff" }),
  Object.freeze({ id: "hacker",   name: "Hacker Treadmill",      gain: 22,   cost: 5.2e6,    belt: "#0f1a10", stripe: "#1f8f2a", rail: "#3ddc84", mat: "neon",    glow: "#3ddc84" }),
  Object.freeze({ id: "devil",    name: "Devil Treadmill",       gain: 30,   cost: 1.4e7,    belt: "#1b0e0e", stripe: "#c0281a", rail: "#ff5a2f", mat: "lava",    glow: "#ff3a1a" }),
  Object.freeze({ id: "heavenly", name: "Heavenly Treadmill",    gain: 41,   cost: 3.8e7,    belt: "#fbf6e8", stripe: "#e6cf7a", rail: "#fff4c0", mat: "neon",    glow: "#fff0b0" }),
  Object.freeze({ id: "godly",    name: "Godly Treadmill",       gain: 56,   cost: 1.0e8,    belt: "#ffe58a", stripe: "#e0a622", rail: "#fffbe0", mat: "neon",    glow: "#ffd93d" }),
  Object.freeze({ id: "tornado",  name: "Tornado Treadmill",     gain: 76,   cost: 2.8e8,    belt: "#7d8fb0", stripe: "#4a5a80", rail: "#c9d6f0", mat: "neon",    glow: "#a0c0ff" }),
  Object.freeze({ id: "flash",    name: "Flash Treadmill",       gain: 103,  cost: 7.6e8,    belt: "#ffe23a", stripe: "#c0a012", rail: "#fff59e", mat: "neon",    glow: "#ffee00" }),
  Object.freeze({ id: "lightning", name: "Lightning Treadmill",  gain: 140,  cost: 2.1e9,    belt: "#3a5cff", stripe: "#e8f0ff", rail: "#bfd4ff", mat: "neon",    glow: "#7ab0ff" }),
  // ---- eight more (2026-12-15): each ~1.36x the gain for ~2.8x the price ----
  Object.freeze({ id: "plasma",   name: "Plasma Treadmill",      gain: 190,  cost: 5.8e9,    belt: "#ff36c8", stripe: "#8a1f6e", rail: "#ffb0ec", mat: "neon",    glow: "#ff5ad8" }),
  Object.freeze({ id: "quantum",  name: "Quantum Treadmill",     gain: 260,  cost: 1.6e10,   belt: "#1a1440", stripe: "#7af0ff", rail: "#bff2fa", mat: "neon",    glow: "#7af0ff" }),
  Object.freeze({ id: "nebula",   name: "Nebula Treadmill",      gain: 355,  cost: 4.5e10,   belt: "#6b3fa0", stripe: "#ff8fd0", rail: "#d0b0ff", mat: "galaxy",  glow: "#c080ff" }),
  Object.freeze({ id: "blackhole", name: "Black Hole Treadmill", gain: 485,  cost: 1.3e11,   belt: "#06040c", stripe: "#a05cff", rail: "#3a2a5a", mat: "metal",   glow: "#a05cff" }),
  Object.freeze({ id: "supernova", name: "Supernova Treadmill",  gain: 660,  cost: 3.8e11,   belt: "#fff6e0", stripe: "#ff8c00", rail: "#ffd93d", mat: "neon",    glow: "#ffb020" }),
  Object.freeze({ id: "titan",    name: "Titan Treadmill",       gain: 900,  cost: 1.1e12,   belt: "#2a2f3a", stripe: "#ff5a1f", rail: "#c7cdd9", mat: "metal",   glow: "#ff7a1a" }),
  Object.freeze({ id: "cosmic",   name: "Cosmic Treadmill",      gain: 1230, cost: 3.2e12,   belt: "#0c0230", stripe: "#35e0e0", rail: "#ff36c8", mat: "galaxy",  glow: "#35e0e0" }),
  Object.freeze({ id: "infinity", name: "Infinity Treadmill",    gain: 1700, cost: 1.0e13,   belt: "#ffffff", stripe: "#ffd93d", rail: "#7af0ff", mat: "neon",    glow: "#ffffff" }),
]);
export function treadmillById(id) { return TREADMILLS.find((t) => t.id === id) || TREADMILLS[0]; }
export function treadmillIndex(id) { const i = TREADMILLS.findIndex((t) => t.id === id); return i < 0 ? 0 : i; }

// ---------------------------------------------------------------------------------
// Buffs / abilities (spec 24 §9, added 2026-09-11). Ten commons, five rares that are
// "kinda OP", three godlies that are OP — dropped from crates at 30% / 5% / 0.5%. You
// equip at most THREE (never while a Keeper is chasing you). Each carries multipliers
// that stack multiplicatively while equipped:
//   train — Speed gained on the belt · pace — run-speed (helps beat Keepers)
//   coin  — crate Coins · luck — chance of a buff drop · keeperSlow — Keepers run slower
// `look` is a two-tone [core, glow] for the detailed icon drawn in the bottom bar.
// ---------------------------------------------------------------------------------
export const BUFF_RARITY = Object.freeze({
  common: { label: "Common", tint: "#7ac74f", chance: 0.30 },
  rare: { label: "Rare", tint: "#35a3e0", chance: 0.05 },
  godly: { label: "Godly", tint: "#f7c948", chance: 0.005 },
});

const buff = (id, name, rarity, icon, eff, look, blurb) => Object.freeze({ id, name, rarity, icon, eff: Object.freeze(eff), look, blurb });

export const BUFFS = Object.freeze([
  // ---- 10 commons (small, friendly boosts) ----
  buff("c_boots", "Swift Boots", "common", "👟", { pace: 1.10 }, ["#7ac74f", "#c8f0a8"], "Light on your feet: +10% pace."),
  buff("c_energy", "Energy Drink", "common", "🥤", { train: 1.15 }, ["#e0562f", "#ffb37a"], "+15% Speed gained on the belt."),
  buff("c_coin", "Lucky Coin", "common", "🪙", { coin: 1.15 }, ["#e0b23a", "#fff0a0"], "+15% Coins from crates."),
  buff("c_magnet", "Coin Magnet", "common", "🧲", { coin: 1.12 }, ["#d94436", "#ffb0a8"], "+12% Coins from crates."),
  buff("c_feather", "Feather", "common", "🪶", { pace: 1.08 }, ["#c7cdd9", "#ffffff"], "+8% pace, weightless."),
  buff("c_spark", "Spark Plug", "common", "🔌", { train: 1.12 }, ["#f5cd30", "#fff59e"], "+12% training speed."),
  buff("c_clover", "Clover", "common", "🍀", { luck: 1.20 }, ["#37a04c", "#9ee0a8"], "+20% chance of a buff drop."),
  buff("c_wind", "Tailwind", "common", "🌬️", { pace: 1.09 }, ["#8bd0e6", "#d8f2fa"], "+9% pace on a good breeze."),
  buff("c_gears", "Oiled Gears", "common", "⚙️", { train: 1.13 }, ["#8a93a6", "#d0d6e0"], "+13% training speed."),
  buff("c_piggy", "Piggy Bank", "common", "🐷", { coin: 1.18 }, ["#ff9ec8", "#ffd0e4"], "+18% Coins from crates."),
  // ---- 5 rares (kinda OP) ----
  buff("r_rocket", "Rocket Skates", "rare", "🚀", { pace: 1.45 }, ["#35a3e0", "#bff2fa"], "+45% pace — leave Keepers behind."),
  buff("r_goldmine", "Gold Mine", "rare", "⛏️", { coin: 1.6 }, ["#e0b23a", "#fff0a0"], "+60% Coins from every crate."),
  buff("r_fortune", "Fortune Idol", "rare", "🔮", { luck: 2.2 }, ["#6b3fa0", "#d0b0ff"], "×2.2 buff-drop chance."),
  buff("r_turbo", "Turbo Core", "rare", "🌀", { train: 1.7 }, ["#2f7fff", "#a0c8ff"], "+70% training speed."),
  buff("r_phantom", "Phantom Cloak", "rare", "👻", { keeperSlow: 0.30 }, ["#5c6478", "#c9d6f0"], "Keepers run 30% slower at you."),
  // ---- 3 godlies (OP, and they look amazing) ----
  buff("g_flash", "The Flash", "godly", "⚡", { pace: 2.4, keeperSlow: 0.15 }, ["#ffe23a", "#fff7c0"], "×2.4 pace. Nothing catches you."),
  buff("g_midas", "Midas Heart", "godly", "💛", { coin: 3.0, luck: 1.5 }, ["#ffd93d", "#fffbe0"], "×3 Coins and ×1.5 luck. Everything is gold."),
  buff("g_destiny", "Destiny", "godly", "🌟", { luck: 3.0, keeperSlow: 0.45, train: 1.5 }, ["#7ab0ff", "#e8f0ff"], "×3 luck, half-speed Keepers, +50% training."),

  // ---- 10 more commons (added 2026-09-13) ----
  buff("c_skate", "Roller Skate", "common", "🛼", { pace: 1.11 }, ["#35a3e0", "#bff2fa"], "+11% pace."),
  buff("c_coffee", "Espresso", "common", "☕", { train: 1.14 }, ["#6b4423", "#c8946a"], "+14% training speed."),
  buff("c_ticket", "Golden Ticket", "common", "🎫", { coin: 1.14 }, ["#e0b23a", "#fff0a0"], "+14% Coins from crates."),
  buff("c_horse", "Lucky Horse", "common", "🐴", { luck: 1.18 }, ["#8c5a3c", "#d9b48f"], "+18% buff-drop chance."),
  buff("c_wing", "Wing Pin", "common", "🪽", { pace: 1.09 }, ["#c7cdd9", "#ffffff"], "+9% pace."),
  buff("c_battery", "Battery", "common", "🔋", { train: 1.12 }, ["#37a04c", "#9ee0a8"], "+12% training speed."),
  buff("c_ring", "Gold Ring", "common", "💍", { coin: 1.16 }, ["#e0b23a", "#fff0a0"], "+16% Coins from crates."),
  buff("c_star2", "Wishing Star", "common", "⭐", { luck: 1.15 }, ["#f5cd30", "#fff59e"], "+15% buff-drop chance."),
  buff("c_kite", "Kite", "common", "🪁", { pace: 1.08 }, ["#e0245e", "#ffb0c8"], "+8% pace on the breeze."),
  buff("c_bell", "Coin Bell", "common", "🔔", { coin: 1.13 }, ["#e0b23a", "#fff0a0"], "+13% Coins from crates."),
  // ---- 5 more rares ----
  buff("r_jet", "Jet Pack", "rare", "🛩️", { pace: 1.5 }, ["#35a3e0", "#bff2fa"], "+50% pace."),
  buff("r_vault", "Bank Vault", "rare", "🏦", { coin: 1.7 }, ["#e0b23a", "#fff0a0"], "+70% Coins from crates."),
  buff("r_charm", "Evil-Eye Charm", "rare", "🧿", { luck: 2.4 }, ["#2f7fff", "#a0c8ff"], "×2.4 buff-drop chance."),
  buff("r_reactor", "Reactor Core", "rare", "☢️", { train: 1.8 }, ["#37a04c", "#c8f0a8"], "+80% training speed."),
  buff("r_wraith", "Wraith Veil", "rare", "🫥", { keeperSlow: 0.32 }, ["#5c6478", "#c9d6f0"], "Keepers run 32% slower at you."),
  // ---- 1 more godly ----
  buff("g_cosmos", "Cosmos", "godly", "🌌", { coin: 3.5, luck: 2.0, pace: 1.4 }, ["#6b3fa0", "#d0b0ff"], "×3.5 Coins, ×2 luck, +40% pace. The universe on your side."),
]);
export function buffById(id) { return BUFFS.find((b) => b.id === id) || null; }
export const MAX_EQUIPPED = 3;

// A crate's buff roll (spec 24 §9). One draw, biased by `luck`: godly band first, then
// rare, then common, else nothing. Returns a buff or null.
export function rollBuff(luck = 1, rand = Math.random) {
  const gC = BUFF_RARITY.godly.chance * luck;
  const rC = BUFF_RARITY.rare.chance * luck;
  const cC = BUFF_RARITY.common.chance * luck;
  const r = rand();
  let pool = null;
  if (r < gC) pool = "godly";
  else if (r < gC + rC) pool = "rare";
  else if (r < gC + rC + cC) pool = "common";
  if (!pool) return null;
  const options = BUFFS.filter((b) => b.rarity === pool);
  return options[Math.floor(rand() * options.length) % options.length];
}

// The combined effect of a set of equipped buff ids — multipliers multiply, keeperSlow
// adds and is capped at 0.85 so a Keeper is never fully frozen.
export function combinedEffect(equippedIds) {
  const e = { train: 1, pace: 1, coin: 1, luck: 1, keeperSlow: 0 };
  for (const id of equippedIds || []) {
    const b = buffById(id);
    if (!b) continue;
    if (b.eff.train) e.train *= b.eff.train;
    if (b.eff.pace) e.pace *= b.eff.pace;
    if (b.eff.coin) e.coin *= b.eff.coin;
    if (b.eff.luck) e.luck *= b.eff.luck;
    if (b.eff.keeperSlow) e.keeperSlow = Math.min(0.85, e.keeperSlow + b.eff.keeperSlow);
  }
  return e;
}

// Run-pace with a buff pace multiplier. Buffed pace may exceed the base WALK_MAX (so a
// pace buff really does out-run a fast Keeper) but is still capped under the engine's
// hard 100 ceiling.
export const WALK_MAX_BUFFED = 98; // raised toward the engine's 100 ceiling so the Flash/Big Bang Keepers can climb
export function walkForBuffed(speed, shoes, paceMult) {
  return Math.min(WALK_MAX_BUFFED, walkFor(speed, shoes) * (paceMult || 1));
}

// ---------------------------------------------------------------------------------
// Special ABILITIES (spec 24 §11, added 2026-09-12). Five active, triggered powers you
// activate with the on-screen ⚡ button, each on its own cooldown. Dropped from crates at
// ABILITY_DROP (1%) — rare and exciting. You equip ONE at a time. Unlike buffs (passive
// multipliers), these fire on demand: freeze the Keepers chasing you, blink to safety,
// drop a decoy, or jinx nearby players. `look` is the two-tone for the badge.
// ---------------------------------------------------------------------------------
export const ABILITY_DROP = 0.01; // 1% per crate crack
export const ABILITIES = Object.freeze([
  Object.freeze({ id: "a_freeze", name: "Boss Freeze", icon: "❄️", look: ["#35a3e0", "#d0f2ff"], cooldownS: 300, kind: "freeze", durS: 4,
    blurb: "Freeze EVERY chasing Keeper solid for 4 seconds. 5-min cooldown." }),
  Object.freeze({ id: "a_shock", name: "Shockwave", icon: "⚡", look: ["#f5cd30", "#fff59e"], cooldownS: 300, kind: "shock", radius: 24, durS: 3,
    blurb: "Stun every Keeper near you for 3 seconds. 5-min cooldown." }),
  Object.freeze({ id: "a_blink", name: "Blink", icon: "💨", look: ["#7ac74f", "#d8f5c8"], cooldownS: 180, kind: "blink", dist: 28,
    blurb: "Dash 28 studs toward safety in a blink. 3-min cooldown." }),
  Object.freeze({ id: "a_decoy", name: "Hologram Decoy", icon: "🪞", look: ["#6b3fa0", "#d0b0ff"], cooldownS: 240, kind: "decoy", durS: 5,
    blurb: "Leave a decoy the Keepers chase for 5 seconds. 4-min cooldown." }),
  Object.freeze({ id: "a_jinx", name: "Jinx", icon: "😵", look: ["#e0245e", "#ffb0c8"], cooldownS: 240, kind: "jinx", radius: 18, durS: 2,
    blurb: "Stun nearby PLAYERS for 2 seconds — and rattle the Keepers. 4-min cooldown." }),
]);
export function abilityById(id) { return ABILITIES.find((a) => a.id === id) || null; }

export function rollAbility(luck = 1, rand = Math.random) {
  if (rand() < ABILITY_DROP * luck) return ABILITIES[Math.floor(rand() * ABILITIES.length) % ABILITIES.length];
  return null;
}

// =================================================================================
// 2026-12-15 (owner request): two BOSSES, six boss auras, more treadmills, and a long
// ladder of upgrades that are not about jumping. Everything below is pure, like the rest
// of this file, so validate.js (rules 24:S6-S8) runs the real curves.
// =================================================================================

// ---------------------------------------------------------------------------------
// Pro Belts — three extra treadmill machines placed in the safe zone. Each is bought
// ONCE and then trains at your current tier's rate times its multiplier while you stand
// on it, so a better tier still matters on every belt. Positions live in layout.js.
// ---------------------------------------------------------------------------------
export const PRO_BELTS = Object.freeze([
  Object.freeze({ id: "twin",  name: "Twin-Turbo Belt", mult: 2,  cost: 250000, color: "#35a3e0", glow: "#7af0ff" }),
  Object.freeze({ id: "hyper", name: "Hyper Belt",      mult: 4,  cost: 2.5e8,  color: "#ff36c8", glow: "#ffb0ec" }),
  Object.freeze({ id: "omega", name: "Omega Belt",      mult: 10, cost: 2.5e11, color: "#ffd93d", glow: "#fffbe0" }),
]);
export function proBeltById(id) { return PRO_BELTS.find((b) => b.id === id) || null; }

// ---------------------------------------------------------------------------------
// Upgrades. Each is a ladder: level L -> L+1 costs round(base * growth^L) Coins, so
// the curves are exponential and the top rungs run into the sextillions. `per` is the
// effect of one level; upgradePerks() turns the levels into the multipliers game.js
// applies. None of them is a jump, and none of them is another treadmill.
// ---------------------------------------------------------------------------------
export const UPGRADES = Object.freeze([
  Object.freeze({ id: "coinMult",   name: "Money Multiplier",  icon: "💰", max: 100, base: 2500,   growth: 1.55, per: 0.20, blurb: "+20% money (🪙) from crates, bosses and the drip, per level." }),
  Object.freeze({ id: "cratePay",   name: "Crate Payout",      icon: "📦", max: 60,  base: 6000,   growth: 1.65, per: 0.15, blurb: "+15% money (🪙) from every crate you bring home, per level." }),
  Object.freeze({ id: "luck",       name: "Lucky Paws",        icon: "🍀", max: 40,  base: 15000,  growth: 1.8,  per: 0.06, blurb: "+6% chance of buff and ability drops, per level." }),
  Object.freeze({ id: "bossDmg",    name: "Boss Breaker",      icon: "🥊", max: 60,  base: 50000,  growth: 1.7,  per: 0.12, blurb: "+12% damage to bosses, per level." }),
  Object.freeze({ id: "powerTime",  name: "Power-Up Duration", icon: "⏳", max: 40,  base: 40000,  growth: 1.85, per: 0.08, blurb: "Boss power-ups last 8% longer, per level." }),
  Object.freeze({ id: "recharge",   name: "Quick Recharge",    icon: "🔁", max: 30,  base: 75000,  growth: 2.0,  per: 0.02, blurb: "Ability cooldowns 2% shorter, per level (up to 60%)." }),
  Object.freeze({ id: "autoTrain",  name: "Auto Trainer",      icon: "🤖", max: 50,  base: 120000, growth: 1.75, per: 0.02, blurb: "Train 2% of your belt rate per level even OFF the treadmill." }),
  Object.freeze({ id: "coinDrip",   name: "Money Drip",        icon: "🚰", max: 75,  base: 5000,   growth: 1.5,  per: 1,    blurb: "Money (🪙) trickles in every second, wherever you are." }),
  Object.freeze({ id: "keeperRepel", name: "Keeper Repellent", icon: "🧪", max: 25,  base: 300000, growth: 2.1,  per: 0.01, blurb: "Keepers run 1% slower at you, per level." }),
  Object.freeze({ id: "restock",    name: "Fast Restock",      icon: "⏱️", max: 20,  base: 90000,  growth: 1.95, per: 0.03, blurb: "Crates restock 3% faster, per level (up to 60%)." }),
]);
export function upgradeById(id) { return UPGRADES.find((u) => u.id === id) || null; }
export function upgradeLevel(levels, id) {
  const u = upgradeById(id);
  const v = levels && Number.isInteger(levels[id]) ? levels[id] : 0;
  return u ? Math.max(0, Math.min(u.max, v)) : 0;
}
// Cost of buying the NEXT level when you are at `level` (Infinity once maxed).
export function upgradeCost(id, level) {
  const u = upgradeById(id);
  if (!u || level >= u.max) return Infinity;
  return Math.round(u.base * Math.pow(u.growth, Math.max(0, level)));
}
// Coins per second from the Coin Drip at `level` (before the coin multiplier).
export function dripPerSec(level) {
  const l = Math.max(0, level | 0);
  return l === 0 ? 0 : Math.round(3 * l * Math.pow(1.12, l));
}

// ---------------------------------------------------------------------------------
// Rebirth: trade your Speed and Coins for a permanent perk. Treadmills, shoes, motor,
// upgrades, buffs, abilities, auras and boss wins are all KEPT, so a rebirth never takes
// back a purchase. Each one needs more Speed than the last.
// ---------------------------------------------------------------------------------
export const REBIRTH = Object.freeze({ baseNeed: 1e5, growth: 6, trainPer: 0.5, coinPer: 0.25, max: 99 });
export function rebirthNeed(rebirths) { return Math.round(REBIRTH.baseNeed * Math.pow(REBIRTH.growth, Math.max(0, rebirths | 0))); }

// Every multiplier the upgrades and rebirths give, from saved levels.
export function upgradePerks(levels, rebirths) {
  const L = (id) => upgradeLevel(levels, id);
  const rb = Math.max(0, Math.min(REBIRTH.max, rebirths | 0));
  return {
    coin: (1 + L("coinMult") * upgradeById("coinMult").per) * (1 + rb * REBIRTH.coinPer),
    crate: 1 + L("cratePay") * upgradeById("cratePay").per,
    luck: 1 + L("luck") * upgradeById("luck").per,
    bossDmg: 1 + L("bossDmg") * upgradeById("bossDmg").per,
    powerTime: 1 + L("powerTime") * upgradeById("powerTime").per,
    cdMult: Math.max(0.4, 1 - L("recharge") * upgradeById("recharge").per),
    autoTrain: L("autoTrain") * upgradeById("autoTrain").per,
    drip: dripPerSec(L("coinDrip")),
    keeperSlow: L("keeperRepel") * upgradeById("keeperRepel").per,
    restockMult: Math.max(0.4, 1 - L("restock") * upgradeById("restock").per),
    train: 1 + rb * REBIRTH.trainPer,
  };
}

// ---------------------------------------------------------------------------------
// Power-ups: TIMED boss rewards. While one runs it multiplies like a buff (train, pace,
// coin, luck; keeperSlow adds). Re-earning one adds its time, capped at 3x its duration.
// ---------------------------------------------------------------------------------
export const POWERUPS = Object.freeze([
  Object.freeze({ id: "p_nitro",     name: "Nitro Rush",         icon: "🔥", durS: 90,  eff: Object.freeze({ pace: 1.3 }),        look: ["#ff5a1f", "#ffd93d"], blurb: "+30% run pace." }),
  Object.freeze({ id: "p_overdrive", name: "Overdrive Training", icon: "⚙️", durS: 180, eff: Object.freeze({ train: 3 }),         look: ["#2f7fff", "#a0c8ff"], blurb: "×3 Speed from every belt." }),
  Object.freeze({ id: "p_goldrush",  name: "Gold Rush",          icon: "💰", durS: 180, eff: Object.freeze({ coin: 2.5 }),        look: ["#e0b23a", "#fff0a0"], blurb: "×2.5 money (🪙) from everything." }),
  Object.freeze({ id: "p_repel",     name: "Keeper Repel",       icon: "🛡️", durS: 120, eff: Object.freeze({ keeperSlow: 0.35 }), look: ["#5c6478", "#c9d6f0"], blurb: "Keepers run 35% slower." }),
  Object.freeze({ id: "p_luck",      name: "Comet Luck",         icon: "☄️", durS: 150, eff: Object.freeze({ luck: 3 }),          look: ["#7af0ff", "#ffffff"], blurb: "×3 buff and ability drop chance." }),
]);
export const POWERUP_STACK_MAX = 3;
export function powerupById(id) { return POWERUPS.find((p) => p.id === id) || null; }
// Adds a power-up's time to an active map { id: secondsLeft } (mutates, returns it).
export function grantPowerup(active, id, durMult = 1) {
  const p = powerupById(id);
  if (!p) return active;
  const add = p.durS * Math.max(0.1, durMult || 1);
  const cur = Number.isFinite(active[id]) && active[id] > 0 ? active[id] : 0;
  active[id] = Math.min(p.durS * POWERUP_STACK_MAX * Math.max(1, durMult || 1), cur + add);
  return active;
}
// The combined multipliers of the running power-ups.
export function powerupEffect(active) {
  const e = { train: 1, pace: 1, coin: 1, luck: 1, keeperSlow: 0 };
  for (const [id, left] of Object.entries(active || {})) {
    if (!(left > 0)) continue;
    const p = powerupById(id);
    if (!p) continue;
    if (p.eff.train) e.train *= p.eff.train;
    if (p.eff.pace) e.pace *= p.eff.pace;
    if (p.eff.coin) e.coin *= p.eff.coin;
    if (p.eff.luck) e.luck *= p.eff.luck;
    if (p.eff.keeperSlow) e.keeperSlow += p.eff.keeperSlow;
  }
  return e;
}
// Buffs x power-ups x upgrades into ONE effect, keeperSlow capped at 0.85 as before.
export function totalEffect(equippedIds, active, perks) {
  const b = combinedEffect(equippedIds);
  const p = powerupEffect(active);
  const k = perks || upgradePerks({}, 0);
  return {
    train: b.train * p.train * k.train,
    pace: b.pace * p.pace,
    coin: b.coin * p.coin * k.coin,
    luck: b.luck * p.luck * k.luck,
    keeperSlow: Math.min(0.85, b.keeperSlow + p.keeperSlow + k.keeperSlow),
  };
}

// ---------------------------------------------------------------------------------
// BOSSES. Two real encounters reached through portals in the safe zone (layout.js):
//
//  TURBO TITAN — a race. Three heats down the Titan Speedway against a giant racing
//  robot; every heat you win knocks a third off his engine (his health bar), and each
//  heat he runs faster and fires his nitro harder. Boost strips on the track give you
//  a short pace kick, so heat three is winnable without a pace buff if you hit them.
//
//  COMET COLOSSUS — a fight. A floating star-giant in a round arena. Charge rings
//  appear around the floor; run through one before it fades and it fires a bolt at
//  the Colossus (damage x Boss Breaker). It throws homing comets that you out-run and,
//  from phase two, shockwaves that roll across the floor that you JUMP. Three hearts.
//
// Every win pays Coins and power-ups; the first win also pays Oofbux once. Each boss
// awards its three auras as WIN MILESTONES (1st, 3rd and 7th win) — no dice, so the
// panel can say exactly when each one comes.
// ---------------------------------------------------------------------------------
export const BOSS_AURA_WINS = Object.freeze([1, 3, 7]);
export const BOSS_REMATCH_S = 20;

export const BOSSES = Object.freeze([
  Object.freeze({
    key: "titan", name: "Turbo Titan", icon: "🤖", kind: "race", color: "#ff5a1f", trim: "#2a2f3a",
    blurb: "Race the giant robot down the Titan Speedway. Win three heats to blow his engine.",
    trackLen: 360, startDelayS: 3, nitroEveryS: 5, nitroS: 1.4,
    boost: Object.freeze({ mult: 1.25, durS: 2.5 }),
    heats: Object.freeze([
      Object.freeze({ pace: 38, nitro: 1.3 }),
      Object.freeze({ pace: 47, nitro: 1.35 }),
      Object.freeze({ pace: 56, nitro: 1.4 }),
    ]),
    coins: 250000, firstOofbux: 900,
    powerups: Object.freeze(["p_nitro", "p_overdrive"]),
    auras: Object.freeze([
      Object.freeze({ id: "aura_nitroblaze", name: "Nitro Blaze", style: "classic", wins: 1 }),
      Object.freeze({ id: "aura_grandprix", name: "Grand Prix", style: "detailed", wins: 3 }),
      Object.freeze({ id: "aura_lightspeed", name: "Lightspeed Tunnel", style: "heavy", wins: 7 }),
    ]),
  }),
  Object.freeze({
    key: "colossus", name: "Comet Colossus", icon: "☄️", kind: "fight", color: "#7af0ff", trim: "#1a1440",
    blurb: "A star-giant. Run through charge rings to blast it, out-run its comets, jump its shockwaves.",
    hp: 240, hearts: 3, ringDmg: 12, arenaR: 52, ringR: 2.6, hitR: 2.2, invulnS: 1.2,
    phases: Object.freeze([
      Object.freeze({ at: 1.0,  orbSpeed: 24, orbs: 2, orbEveryS: 3.2, ringLifeS: 7, waveEveryS: 0,   waveSpeed: 0 }),
      Object.freeze({ at: 0.66, orbSpeed: 33, orbs: 3, orbEveryS: 2.6, ringLifeS: 6, waveEveryS: 7,   waveSpeed: 20 }),
      Object.freeze({ at: 0.33, orbSpeed: 42, orbs: 4, orbEveryS: 2.0, ringLifeS: 5, waveEveryS: 4.5, waveSpeed: 26 }),
    ]),
    orbLifeS: 6, waveJumpY: 1.6,
    coins: 3000000, firstOofbux: 1500,
    powerups: Object.freeze(["p_goldrush", "p_repel", "p_luck"]),
    auras: Object.freeze([
      Object.freeze({ id: "aura_rainbowhalo", name: "Rainbow Halo", style: "classic", wins: 1 }),
      Object.freeze({ id: "aura_cometcrown", name: "Comet Crown", style: "detailed", wins: 3 }),
      Object.freeze({ id: "aura_cosmicstorm", name: "Cosmic Storm", style: "heavy", wins: 7 }),
    ]),
  }),
]);
export function bossByKey(key) { return BOSSES.find((b) => b.key === key) || null; }

// Titan's pace at time `t` into a heat (sim seconds after the start): his nitro fires
// for nitroS out of every nitroEveryS.
export function titanPace(boss, heat, t) {
  const h = boss.heats[Math.max(0, Math.min(boss.heats.length - 1, heat | 0))];
  const inNitro = t > 0 && (t % boss.nitroEveryS) >= boss.nitroEveryS - boss.nitroS;
  return h.pace * (inNitro ? h.nitro : 1);
}
// His average pace over a heat (what you have to beat, on average).
export function titanAvgPace(boss, heat) {
  const h = boss.heats[Math.max(0, Math.min(boss.heats.length - 1, heat | 0))];
  return h.pace * (1 + (h.nitro - 1) * (boss.nitroS / boss.nitroEveryS));
}
// The Colossus phase for an hp fraction (1 = full).
export function colossusPhase(boss, frac) {
  let idx = 0;
  for (let i = 0; i < boss.phases.length; i++) if (frac <= boss.phases[i].at + 1e-9) idx = i;
  return idx;
}
// What a win pays: Coins (scaled by coin multipliers), the power-ups, Oofbux on the
// first win only, and the aura whose milestone this win reaches (or null).
export function bossReward(boss, winsBefore, coinMult = 1) {
  const win = (winsBefore | 0) + 1;
  const aura = boss.auras.find((a) => a.wins === win) || null;
  return {
    win,
    coins: Math.floor(boss.coins * Math.max(0, coinMult)),
    oofbux: win === 1 ? boss.firstOofbux : 0,
    powerups: boss.powerups.slice(),
    aura: aura ? aura.id : null,
  };
}

// ---------------------------------------------------------------------------------
// The save (SAVE_VERSION 4, 2026-12-15). Total: anything unusable falls back to a
// default, and every older version (1-3) loads with the new fields empty.
// ---------------------------------------------------------------------------------
export const SAVE_VERSION = 4;
export function defaultSave() {
  return {
    schemaVersion: SAVE_VERSION,
    speed: 0, coins: 0, motor: 0, shoes: 0,
    treadmill: "rusty", reached: ZONES.map(() => false),
    buffs: [], equipped: [], abilities: [], ability: null,
    upgrades: {}, rebirths: 0, pro: [], powerups: {},
    bosses: Object.fromEntries(BOSSES.map((b) => [b.key, { wins: 0, best: 0 }])),
  };
}
const finitePos = (v) => (Number.isFinite(v) && v > 0 ? v : 0);
export function migrateSave(s) {
  const d = defaultSave();
  if (!s || typeof s !== "object" || !(s.schemaVersion >= 1 && s.schemaVersion <= SAVE_VERSION)) return d;
  try {
    d.speed = finitePos(s.speed);
    d.coins = finitePos(s.coins);
    d.motor = Number.isInteger(s.motor) ? Math.max(0, Math.min(MOTOR_MAX, s.motor)) : 0;
    d.shoes = Number.isInteger(s.shoes) ? Math.max(0, Math.min(SHOES_MAX, s.shoes)) : 0;
    if (Array.isArray(s.reached)) d.reached = ZONES.map((_, i) => !!s.reached[i]);
    if (typeof s.treadmill === "string" && treadmillById(s.treadmill).id === s.treadmill) d.treadmill = s.treadmill;
    if (Array.isArray(s.buffs)) d.buffs = s.buffs.filter((id) => buffById(id));
    if (Array.isArray(s.equipped)) d.equipped = s.equipped.filter((id) => buffById(id) && d.buffs.includes(id)).slice(0, MAX_EQUIPPED);
    if (Array.isArray(s.abilities)) d.abilities = s.abilities.filter((id) => abilityById(id));
    if (typeof s.ability === "string" && d.abilities.includes(s.ability)) d.ability = s.ability;
    // ---- v4 ----
    if (s.upgrades && typeof s.upgrades === "object") {
      for (const u of UPGRADES) { const lv = upgradeLevel(s.upgrades, u.id); if (lv > 0) d.upgrades[u.id] = lv; }
    }
    d.rebirths = Number.isInteger(s.rebirths) ? Math.max(0, Math.min(REBIRTH.max, s.rebirths)) : 0;
    if (Array.isArray(s.pro)) d.pro = PRO_BELTS.filter((b) => s.pro.includes(b.id)).map((b) => b.id);
    if (s.powerups && typeof s.powerups === "object") {
      for (const p of POWERUPS) {
        const left = s.powerups[p.id];
        if (Number.isFinite(left) && left > 0) d.powerups[p.id] = Math.min(left, p.durS * POWERUP_STACK_MAX * 10);
      }
    }
    if (s.bosses && typeof s.bosses === "object") {
      for (const b of BOSSES) {
        const r = s.bosses[b.key];
        if (r && typeof r === "object") {
          d.bosses[b.key].wins = Number.isInteger(r.wins) ? Math.max(0, Math.min(1e9, r.wins)) : 0;
          d.bosses[b.key].best = Number.isFinite(r.best) && r.best > 0 ? r.best : 0;
        }
      }
    }
  } catch {
    return defaultSave();
  }
  return d;
}
