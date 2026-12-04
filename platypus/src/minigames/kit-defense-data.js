// kit-defense-data.js - THE DEFENSE KIT's tables (MINIGAMES.md A6.2): pure data + pure functions, node-testable.
// Owned by the KIT-D builder. Used by kit-defense.js and by mg6.js / mg7.js / mg8.js (their WAVE tables live there).
//
// SAVE FORMAT WARNING: every WEAPONS[i].bit and every UPGRADES[i].slot is stored in the player's save
// (progress.mg.armory: own = bitmask of weapon bits, up = one digit per upgrade slot). They never change once
// shipped. Add new things with NEW bits / slots only.
//
//   ENEMIES[id]   { name, hp, speed (m/s), dps (base damage per second while nibbling), coins, scale, tint, paint,
//                   tier (first minigame it appears in), ...behaviour flags (see each entry) }
//   POWERUPS[id]  { name, mult (coin multiplier), color, ...effect numbers }
//   WEAPONS[]     { id, bit, tier, name, price, dmg, rate (shots/s), range (m), color, icon, desc, sfx, ...pellets,
//                   spread (rad, full cone), splash (m), pierce (extra targets), slow { k, t } }
//   UPGRADES[]    { id, slot, name, icon, levels: [{ tier, price, ...level stats }] }   level n = levels[n - 1]
//   CONSUMABLES[] { id, tier, name, price, icon, desc, base (hp repaired) }   bought again and again
//   BOSSES[id]    { name, hp, phases, scale, speed, coins, tint, gear, attacks per phase, summon, ... }
//   waveCoins(def) -> coins a wave pays with average play (every enemy defeated, no power-ups, + bonus)
//   priceOf(id, lvl) -> the price of a weapon, of upgrade level `lvl` (default 1), or of a consumable; -1 unknown
//   weaponById(id), upgradeById(id), weaponsForTier(t), upgradeLevel(id, lvl)

export const ENEMIES = {
  // ---- M6 (tier 6) ----
  waddler: { name: "Waddler", tier: 6, hp: 20, speed: 1.6, dps: 2, coins: 2, scale: 1.0, tint: 0x7a4f2e, paint: null, bite: 1 },
  sprinter: { name: "Sprinter", tier: 6, hp: 14, speed: 3.2, dps: 1, coins: 3, scale: 0.85, tint: 0xd9b27a, paint: 0xe0342e, run: true, bite: 1 },
  chonk: { name: "Chonk", tier: 6, hp: 90, speed: 1.0, dps: 5, coins: 8, scale: 1.7, tint: 0x3e2c22, paint: null, bite: 1 },
  // stops ~9 m from the soldier and spits a fluff ball (0.8 s tell, 1 heart)
  spitter: { name: "Spitter", tier: 6, hp: 30, speed: 1.4, dps: 1, coins: 6, scale: 1.0, tint: 0x6f6a3c, paint: 0x52d64a, spit: { range: 9, notice: 15, tell: 0.8, every: 3.0, speed: 11 } },
  // burrows for the middle 70 % of its path (untargetable, a dirt trail moves), pops up near the base
  digger: { name: "Digger", tier: 6, hp: 30, speed: 2.0, dps: 3, coins: 7, scale: 1.0, tint: 0x9b6b3d, paint: 0x5a3a20, dig: [0.15, 0.85], bite: 1 },
  // heals the others around it (a pink heart patch, never a cross)
  medic: { name: "Medic", tier: 6, hp: 40, speed: 1.4, dps: 1, coins: 10, scale: 1.0, tint: 0xf3eee6, paint: 0xff6fa8, heal: { rate: 6, r: 3 } },
  // ---- M7 (tier 7) ----
  bruiser: { name: "Bruiser", tier: 7, hp: 220, speed: 1.2, dps: 8, coins: 18, scale: 2.0, tint: 0x5a2f2a, paint: 0x2a2a2a, bite: 2, breaks: true },
  hopper: { name: "Hopper", tier: 7, hp: 60, speed: 2.6, dps: 3, coins: 12, scale: 1.0, tint: 0xc98a4a, paint: 0x3fa9ff, hop: { every: 1.1, h: 1.4 }, bite: 1 },
  // 15 damage ONCE at the base, then poofs into a fluff cloud (no coins for that)
  bomber: { name: "Bomber", tier: 7, hp: 50, speed: 2.2, dps: 0, boom: 15, coins: 15, scale: 1.05, tint: 0x8a8f9a, paint: 0xffd23a },
  // ---- M8 (tier 8): UNREAL ----
  glitch: { name: "Glitch", tier: 8, hp: 120, speed: 2.0, dps: 4, coins: 30, scale: 1.1, tint: 0x40e0ff, paint: 0xff2bd6, teleport: { every: 2, dist: 4 }, bite: 1 },
  splitter: { name: "Splitter", tier: 8, hp: 160, speed: 1.6, dps: 4, coins: 35, scale: 1.3, tint: 0x9c5cff, paint: 0xffffff, split: { into: "half", n: 2 }, bite: 1 },
  half: { name: "Half", tier: 8, hp: 70, speed: 1.9, dps: 2, coins: 10, scale: 0.7, tint: 0xb58cff, paint: 0xffffff, bite: 1 },
  phantom: { name: "Phantom", tier: 8, hp: 140, speed: 1.8, dps: 4, coins: 40, scale: 1.1, tint: 0xdfe8ff, paint: 0x8fa0ff, phase: { period: 3, off: 1.5 } },
  mega: { name: "Rainbow Mega", tier: 8, hp: 900, speed: 1.0, dps: 20, coins: 120, scale: 2.6, tint: 0xff4040, paint: 0xffffff, rainbow: true, bite: 2 },
  void: { name: "Void Waddler", tier: 8, hp: 300, speed: 1.5, dps: 6, coins: 60, scale: 1.3, tint: 0x14101e, paint: 0x7a3cff, noSplash: true, bite: 1 },
  // a boss clone (The Unreal King splits into three at 50 %)
  kingClone: { name: "King Clone", tier: 8, hp: 1000, speed: 1.6, dps: 8, coins: 100, scale: 3.0, tint: 0x24242e, paint: 0xff2bd6, teleport: { every: 3, dist: 5 }, bite: 2 },
};

// power-ups an enemy can wear (M7+). chance per enemy comes from the wave group (groups[i].powers = { shield: p, ... })
export const POWERUPS = {
  shield: { name: "Shield", mult: 1.5, color: 0x6fe3ff, absorb: 0.4 },     // a bubble that soaks 40 % of max hp first
  boots: { name: "Speed boots", mult: 1.3, color: 0xffe04a, speed: 1.6 },  // glowing trail
  jet: { name: "Jetpack", mult: 1.4, color: 0xff8a3a, fly: 2 },            // flies 2 m up, straight at the base over walls
  giant: { name: "Giant", mult: 1.8, color: 0xffc83a, hp: 2, scale: 1.5 }, // a crown
  heal: { name: "Healer", mult: 1.5, color: 0x7dff9a, regen: 4, r: 3 },    // regen on itself and around it
  prism: { name: "Prism", mult: 1.6, color: 0xff6bff, immune: 2 },         // immune to the last weapon that hit it, 2 s (M8)
};

const DEG = Math.PI / 180;
export const WEAPONS = [
  { id: "pea", bit: 0, tier: 6, name: "Pea Shooter", price: 0, dmg: 10, rate: 4, range: 14, color: 0x7be04a, icon: "\u{1F7E2}", sfx: "pea", desc: "Pew pew! The free one." },
  { id: "foam", bit: 1, tier: 6, name: "Foam Rifle", price: 60, dmg: 14, rate: 7, range: 18, color: 0xff8a1f, icon: "\u{1F52B}", sfx: "foam", desc: "Fast foam darts. Great first buy!" },
  { id: "bubble", bit: 2, tier: 6, name: "Bubble Shotgun", price: 150, dmg: 9, pellets: 6, spread: 30 * DEG, rate: 1.4, range: 9, color: 0x5fd8ff, icon: "\u{1FAE7}", sfx: "bubble", desc: "6 bubbles at once. Up close!" },
  { id: "pillow", bit: 3, tier: 6, name: "Pillow Blaster", price: 350, dmg: 45, splash: 1.5, rate: 1.6, range: 20, color: 0xf6a5ff, icon: "\u{1F6CF}", sfx: "pillow", desc: "Big pillow, big POOF. Hits a group." },
  { id: "laser", bit: 4, tier: 7, name: "Laser Rifle", price: 900, dmg: 22, rate: 8, range: 24, pierce: 2, color: 0xff3b5c, icon: "\u{1F526}", sfx: "laser", desc: "Zips through 3 platypie." },
  { id: "freeze", bit: 5, tier: 7, name: "Freeze Ray", price: 1200, dmg: 8, rate: 10, range: 16, slow: { k: 0.5, t: 2 }, color: 0x9ff3ff, icon: "\u{1F9CA}", sfx: "freeze", desc: "Slows them down. Ice cube hats!" },
  { id: "rocket", bit: 6, tier: 7, name: "Cushion Rocket", price: 1500, dmg: 120, splash: 3, rate: 1, range: 26, color: 0xffd23a, icon: "\u{1F680}", sfx: "rocket", desc: "A rocket made of cushions. BOOM-poof." },
  { id: "minigun", bit: 7, tier: 8, name: "Rainbow Minigun", price: 5000, dmg: 18, rate: 20, range: 22, color: 0xff5ad2, rainbow: true, icon: "\u{1F308}", sfx: "minigun", desc: "20 rainbow shots a second." },
  { id: "eraser", bit: 8, tier: 8, name: "Reality Eraser", price: 12000, dmg: 20, rate: 10, range: 30, pierce: 99, beam: true, color: 0xffffff, icon: "\u{2728}", sfx: "eraser", desc: "A beam that erases everything in a line." },
];

export const UPGRADES = [
  { id: "grenades", slot: 0, name: "Fluff Grenades", icon: "\u{1F4A3}", levels: [
    { tier: 6, price: 120, count: 2, dmg: 60, r: 2.5, desc: "2 grenades every wave. Hold Q, let go to throw." },
    { tier: 6, price: 250, count: 3, dmg: 60, r: 2.5, desc: "3 grenades every wave." },
    { tier: 6, price: 450, count: 4, dmg: 60, r: 2.5, desc: "4 grenades every wave." },
    { tier: 7, price: 900, count: 4, dmg: 70, r: 2.8, sticky: true, desc: "Sticky grenades: they stick to a platypus." },
  ] },
  { id: "armor", slot: 1, name: "Helmet & Vest", icon: "\u{1F6E1}", levels: [
    { tier: 6, price: 120, hearts: 1, desc: "+1 heart." },
    { tier: 6, price: 300, hearts: 2, desc: "+1 more heart." },
    { tier: 7, price: 800, hearts: 3, desc: "+1 more heart." },
    { tier: 8, price: 6000, hearts: 4, regen: 0.5, desc: "UNREAL Armor: +1 heart, faster healing." },
    { tier: 8, price: 9000, hearts: 5, regen: 0.5, desc: "UNREAL Armor II: +1 heart." },
  ] },
  { id: "turret", slot: 2, name: "Sentry Turret", icon: "\u{1F5FC}", levels: [
    { tier: 6, price: 300, count: 1, dmg: 6, rate: 3, range: 12, desc: "A turret that shoots by itself." },
    { tier: 6, price: 450, count: 2, dmg: 6, rate: 3, range: 12, desc: "A second turret." },
    { tier: 7, price: 1000, count: 2, dmg: 15, rate: 3, range: 13, mega: 1, desc: "Mega Turret: 2.5x damage (one turret)." },
    { tier: 7, price: 1600, count: 2, dmg: 15, rate: 3, range: 13, mega: 2, desc: "Both turrets go Mega." },
    { tier: 8, price: 7000, count: 2, dmg: 18, rate: 5, range: 15, mega: 2, pierce: 2, desc: "Rainbow Turrets: they pierce." },
  ] },
  { id: "shieldgen", slot: 3, name: "Base Shield", icon: "\u{1F6E1}", levels: [
    { tier: 7, price: 1400, cut: 0.5, desc: "The base takes half damage." },
  ] },
  { id: "magnet", slot: 4, name: "Coin Magnet", icon: "\u{1F9F2}", levels: [
    { tier: 6, price: 100, bonus: 0.1, desc: "+10% coins from every poof." },
  ] },
  { id: "blackhole", slot: 5, name: "Black-Hole Pillow", icon: "\u{1F573}", levels: [
    { tier: 8, price: 8000, pull: 5, dmg: 80, desc: "Grenades pull everything in, then POOF." },
  ] },
];

export const CONSUMABLES = [
  { id: "repair", tier: 6, name: "Base Repair", price: 40, base: 25, icon: "\u{1F527}", desc: "+25 base health right now." },
];

// Bosses. attacks: names the kit knows ("slam", "charge", "summon", "pound", "beam", "teleport", "rain"); one list per phase.
export const BOSSES = {
  chonkers: { name: "GENERAL CHONKERS", hp: 3000, phases: 2, scale: 1.15, speed: 1.3, coins: 500, tint: 0x4f5a2a, gear: "cap",
    attacks: [["slam", "charge", "slam", "summon"], ["pound", "slam", "charge", "summon"]],
    summon: { type: "waddler", n: 6, every: 25 }, escortPower: [null, "shield"], dps: 10, plush: 0x9aa86a },
  unrealKing: { name: "THE UNREAL KING", hp: 6000, phases: 2, scale: 1.2, speed: 1.6, coins: 1500, tint: 0x241a3a, gear: "glitch",
    attacks: [["teleport", "beam", "slam", "summon"], ["clones"]], summon: { type: "glitch", n: 4, every: 22 }, clones: { type: "kingClone", n: 3 }, dps: 14, plush: 0xc8a0ff },
  everything: { name: "THE PLATYPUS OF EVERYTHING", hp: 12000, phases: 3, scale: 1.9, speed: 1.0, coins: 5000, tint: 0xff4fd8, gear: "rainbow",
    attacks: [["slam", "summon", "slam"], ["rain", "rain", "beam"], ["charge", "beam", "charge", "slam"]],
    phaseScale: [1.9, 1.5, 0.65], phaseSpeed: [1.0, 0.8, 3.2], summon: { type: "glitch", n: 4, every: 20 }, dps: 20, plush: 0xffb0f0 },
};

export function weaponById(id) { for (let i = 0; i < WEAPONS.length; i++) if (WEAPONS[i].id === id) return WEAPONS[i]; return null; }
export function upgradeById(id) { for (let i = 0; i < UPGRADES.length; i++) if (UPGRADES[i].id === id) return UPGRADES[i]; return null; }
export function upgradeLevel(id, lvl) { const u = upgradeById(id); return u && lvl >= 1 && lvl <= u.levels.length ? u.levels[lvl - 1] : null; }
export function weaponsForTier(t) { return WEAPONS.filter((w) => w.tier <= t); }

export function priceOf(id, lvl) {
  const w = weaponById(id);
  if (w) return w.price;
  const u = upgradeById(id);
  if (u) { const L = u.levels[(lvl === undefined ? 1 : lvl) - 1]; return L ? L.price : -1; }
  for (let i = 0; i < CONSUMABLES.length; i++) if (CONSUMABLES[i].id === id) return CONSUMABLES[i].price;
  return -1;
}

// coins of one wave with average play: every enemy defeated (no power-up multipliers, no magnet) + the clear bonus.
// def: { groups: [{ type, count }], bonus, boss } ; perfect: add the +25 "perfect defense" bonus
export function waveCoins(def, perfect) {
  let c = 0;
  const gs = (def && def.groups) || [];
  for (let i = 0; i < gs.length; i++) {
    const E = ENEMIES[gs[i].type];
    if (!E) continue;
    let per = E.coins;
    if (E.split) { const H = ENEMIES[E.split.into]; if (H) per += H.coins * E.split.n; }
    c += per * (gs[i].count | 0);
  }
  if (def && def.boss && BOSSES[def.boss]) c += BOSSES[def.boss].coins;
  c += (def && def.bonus) | 0;
  if (perfect) c += 25;
  return c;
}
