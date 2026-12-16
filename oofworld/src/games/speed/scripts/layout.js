// src/games/speed/scripts/layout.js — the avenue, as data. Spec 24 §3. Pure ESM (no
// THREE, no DOM, no ctx) so rule 24:S3 can build the real world and measure it.
//
// One straight avenue along +x: a treadmill plaza at the start, then the six zones in a
// line. Each zone is an entrance pad, a lane, and a crate pedestal at the far end with
// its Keeper. The treadmill and the Keepers are proper machines/robots now — the belt
// takes its colours from the current tier (game.js recolours it on upgrade), and each
// biome carries scenery so the six zones read as different places.

import { ZONES, treadmillById, PRO_BELTS, BOSSES, bossByKey } from "./config.js";

export const FLOOR_TOP = 4;
export const SPAWN = Object.freeze([18, FLOOR_TOP + 0.2, 0]); // open avenue, clear of the belt
export const SPAWN_YAW = 90;
export const KILL_Y = -20;

export const LANE_HALF_Z = 30; // a WIDE open field — room to juke the Keepers sideways
export const WALL_H = 12;

export const TREAD = Object.freeze({ cx: 0, cz: 0, w: 10, d: 16 });
export const UPGRADE_PAD = Object.freeze({ cx: 0, cz: 12 });

// The SAFE ZONE is everything x < SAFE_X (the treadmill base). Keepers can chase you all
// the way back but never cross this line; reach it carrying a crate and it is yours.
export const SAFE_X = 26;

const ZONE_PITCH = 40;   // crates are closer together now — one continuous gauntlet
const ZONE0_X = 44;      // first crate x
// The Void (index 6) and Flash (index 7) sit far out past a big gap — an epic run into a
// vast dark expanse, then a bigger blazing one. The gaps are long but capped so the run
// back stays possible with the top treadmills, shoes and abilities (a literal 100x/25x
// — 4,000 then 100,000 studs — would be an 18-minute run and past float precision).
const EPIC_GAP = Object.freeze({ 6: 120, 7: 220, 8: 780 });

// Crates sit along +x with no gates or safe gaps between them (spec 24 §11). The Keeper
// guards its crate; grabbing a crate wakes it and every Keeper between it and safety.
export function zonePedestalX(i) {
  let x = ZONE0_X;
  for (let k = 1; k <= i; k++) x += EPIC_GAP[k] || ZONE_PITCH;
  return x;
}
export function zoneEntranceX(i) { return zonePedestalX(i); } // kept for the smoke helper
// The Keeper guards its crate from just BEHIND it (the far side from safety), so
// grabbing gives you a head start to turn and flee — it isn't an instant tag.
export function zoneKeeperHomeX(i) { return zonePedestalX(i) + 9; }

const C = Object.freeze({
  plaza: "#2f333f", plazaTrim: "#464c5c", wall: "#3a4050", wallTrim: "#4a5165",
  pad: "#f5c542", pedestal: "#c9d2e4", pedTrim: "#8a93a6",
  crate: "#8c5a3c", crateTrim: "#f5c542", crateDark: "#5f3d20",
  keeperDark: "#2a2f3a", keeperTrim: "#8a93a6", keeperEye: "#ffd93d",
  sign: "#12141c",
});

let nextId = 0;
const idFor = (p) => `${p}_${++nextId}`;
const part = (p, def) => ({ id: idFor(p), material: "plastic", canCollide: true, ...def });

// ---- the treadmill: a real machine, coloured by tier ------------------------------
// Returns { beltIds, stripeIds, glowIds, screenId } so game.js can recolour the belt and
// light the glow bars when you buy a better treadmill.
function buildTreadmill(parts, tm) {
  const beltIds = [], stripeIds = [], glowIds = [];
  const bx = TREAD.cx, bz = TREAD.cz, bw = TREAD.w, bd = TREAD.d;
  const deckY = FLOOR_TOP + 0.7;

  parts.push(part("tm_motor", { size: [bw + 1.4, 2.2, 3], position: [bx, FLOOR_TOP + 1.1, bz - bd / 2 - 0.5], color: C.plazaTrim, material: "metal" }));
  const motorTrim = part("tm_motortrim", { size: [bw + 0.6, 0.5, 3.2], position: [bx, FLOOR_TOP + 2.3, bz - bd / 2 - 0.5], color: tm.belt, material: tm.mat, canCollide: false });
  parts.push(motorTrim); beltIds.push(motorTrim.id);

  const deck = { id: idFor("tm_deck"), size: [bw, 0.6, bd], position: [bx, deckY, bz], color: "#14161c", material: "metal", canCollide: true };
  parts.push(deck);
  const surf = { id: idFor("tm_surf"), size: [bw - 0.6, 0.24, bd - 0.4], position: [bx, deckY + 0.42, bz], color: tm.belt, material: tm.mat, canCollide: false };
  parts.push(surf); beltIds.push(surf.id);
  for (let s = 0; s < 8; s++) {
    const st = { id: idFor("tm_stripe"), size: [bw - 1.4, 0.1, 0.7], position: [bx, deckY + 0.56, bz - bd / 2 + 1.4 + s * 1.9], color: tm.stripe, material: tm.mat, canCollide: false };
    parts.push(st); stripeIds.push(st.id);
  }

  for (const side of [-1, 1]) {
    parts.push(part("tm_side", { size: [0.8, 1.4, bd], position: [bx + side * (bw / 2 + 0.4), FLOOR_TOP + 1.1, bz], color: "#20242e", material: "metal" }));
    const railBar = part("tm_railbar", { shape: "cylinder", size: [0.35, bd, 0.35], position: [bx + side * (bw / 2 + 0.4), FLOOR_TOP + 2.2, bz], rotation: [90, 0, 0], color: tm.rail, material: tm.mat, canCollide: false });
    parts.push(railBar); beltIds.push(railBar.id);
    parts.push(part("tm_upright", { shape: "cylinder", size: [0.4, 2.6, 0.4], position: [bx + side * (bw / 2 + 0.4), FLOOR_TOP + 2.3, bz + bd / 2 - 0.6], color: "#20242e", material: "metal" }));
  }
  parts.push(part("tm_handle", { shape: "cylinder", size: [0.35, bw + 1.6, 0.35], position: [bx, FLOOR_TOP + 3.5, bz + bd / 2 - 0.6], rotation: [0, 0, 90], color: tm.rail, material: tm.mat, canCollide: false }));
  parts.push(part("tm_console", { size: [4.4, 1.8, 0.6], position: [bx, FLOOR_TOP + 3.4, bz + bd / 2 - 0.3], color: "#181b22", material: "metal", canCollide: false }));
  const screen = { id: idFor("tm_screen"), size: [3.6, 1.2, 0.12], position: [bx, FLOOR_TOP + 3.5, bz + bd / 2 - 0.05], color: tm.glow || "#2a3550", material: "neon", canCollide: false };
  parts.push(screen); glowIds.push(screen.id);

  for (const side of [-1, 1]) {
    const g = { id: idFor("tm_glow"), size: [0.3, 0.14, bd - 1], position: [bx + side * (bw / 2 - 0.6), deckY + 0.58, bz], color: tm.glow || tm.stripe, material: "neon", canCollide: false };
    parts.push(g); glowIds.push(g.id);
  }

  // Each treadmill wears its OWN detail (added 2026-09-13) — not just a recolour. These
  // are decorative parts unique to the tier, hung around the machine.
  buildTreadmillDetail(parts, tm, bx, bz, bw, bd);

  return { beltIds, stripeIds, glowIds, screenId: screen.id };
}

// A distinct ornament set per treadmill tier. Engine parts are box/cylinder/sphere/wedge
// only (no cone/torus), so every flourish is built from those.
function buildTreadmillDetail(parts, tm, bx, bz, bw, bd) {
  const y0 = FLOOR_TOP;
  const frontZ = bz + bd / 2;   // the console end
  const backZ = bz - bd / 2;    // the motor end
  const dp = (o) => parts.push(part("tm_det_" + tm.id, { canCollide: false, ...o }));
  const L = bx - bw / 2 - 0.4, R = bx + bw / 2 + 0.4; // rail lines
  switch (tm.id) {
    case "rusty":
      for (const [x, z] of [[L, backZ + 3], [R, bz], [bx - 2, frontZ - 1]]) dp({ shape: "sphere", size: [0.9, 0.7, 0.9], position: [x, y0 + 1.4, z], color: "#7a3a1a" });
      dp({ shape: "cylinder", size: [0.3, 1, 0.3], position: [R, y0 + 2.6, backZ + 2], rotation: [0, 0, 40], color: "#3a2f24", material: "metal" }); // a loose bolt sticking out
      break;
    case "dirt":
      for (const [x, z] of [[L, bz + 2], [R, bz - 2], [bx + 2, backZ + 2]]) dp({ shape: "sphere", size: [1, 0.8, 1], position: [x, y0 + 1.1, z], color: "#4a3320" });
      dp({ shape: "cylinder", size: [0.2, 1.2, 0.2], position: [L, y0 + 2, bz + 2], color: "#37a04c" }); // a weed
      dp({ shape: "sphere", size: [0.8, 0.8, 0.8], position: [L, y0 + 2.6, bz + 2], color: "#2f8f4a" });
      break;
    case "wooden":
      for (let i = 0; i < 3; i++) dp({ size: [0.2, 0.1, bd - 2], position: [bx - 2 + i * 2, y0 + 1.35, bz], color: "#5f3d20", material: "wood" }); // grain lines
      dp({ shape: "sphere", size: [0.6, 0.6, 0.6], position: [bx + 1.5, y0 + 1.4, bz + 3], color: "#4a3320", material: "wood" }); // a knot
      break;
    case "metal":
      for (const [x, z] of [[L, backZ + 2], [L, frontZ - 2], [R, backZ + 2], [R, frontZ - 2]]) dp({ shape: "sphere", size: [0.5, 0.5, 0.5], position: [x, y0 + 1.5, z], color: "#c7cdd9", material: "metal" }); // rivets
      dp({ shape: "cylinder", size: [1.2, 0.3, 1.2], position: [bx - 3, y0 + 3.7, frontZ - 0.2], rotation: [90, 0, 0], color: "#20242e", material: "metal" }); // a gauge
      break;
    case "stone":
      for (const [x, z, s] of [[L, bz + 3, 1], [R, bz - 3, 1.2], [bx + 2, backZ + 2, 0.9]]) dp({ size: [1.4 * s, 1.2 * s, 1.4 * s], position: [x, y0 + 1.2, z], rotation: [0, x * 30, 0], color: "#4a5165" }); // rough chunks
      break;
    case "dplate":
      for (let i = 0; i < 5; i++) dp({ shape: "wedge", size: [0.5, 0.4, 0.5], position: [bx - 3 + i * 1.5, y0 + 1.4, bz + 2], rotation: [0, 45, 0], color: "#c7cdd9", material: "metal" }); // tread bumps
      break;
    case "gold":
      dp({ size: [2, 0.5, 0.6], position: [bx, y0 + 4.6, frontZ - 0.2], color: "#ffd93d", material: "metal" }); // crown base
      for (const x of [-0.7, 0, 0.7]) dp({ size: [0.4, 0.7, 0.5], position: [bx + x, y0 + 5.1, frontZ - 0.2], color: "#ffd93d", material: "metal" }); // crown points
      for (const [x, z] of [[L, bz + 2], [R, bz - 2]]) dp({ shape: "cylinder", size: [0.7, 0.15, 0.7], position: [x, y0 + 1.5, z], rotation: [90, 0, 0], color: "#f5cd30", material: "metal" }); // coins
      break;
    case "diamond":
      for (const [x, z] of [[L, bz + 3], [R, bz - 3], [bx, backZ + 1.5]]) dp({ shape: "wedge", size: [0.8, 1.4, 0.8], position: [x, y0 + 2.6, z], rotation: [180, x * 40, 0], color: "#7af0ff", material: "glass" }); // gem shards
      break;
    case "cherry":
      dp({ shape: "cylinder", size: [0.3, 3, 0.3], position: [L, y0 + 2.5, backZ + 3], rotation: [0, 0, 20], color: "#6b4423", material: "wood" }); // branch
      for (const [x, z] of [[L - 0.5, backZ + 3.5], [L + 0.6, backZ + 2], [R, bz + 1], [bx + 2, frontZ - 1]]) dp({ shape: "sphere", size: [0.6, 0.6, 0.6], position: [x, y0 + 3.6, z], color: "#ff9ec8", material: "neon" }); // blossoms
      break;
    case "speedster":
      for (let i = 0; i < 4; i++) dp({ size: [1.8 - i * 0.3, 0.2, 0.2], position: [R + 0.6, y0 + 2.5, bz - 2 + i * 1.3], color: "#40a0ff", material: "neon" }); // speed lines
      dp({ shape: "wedge", size: [bw + 1, 0.4, 1.2], position: [bx, y0 + 3.4, backZ - 0.4], rotation: [200, 0, 0], color: "#1a4fbf", material: "neon" }); // spoiler
      break;
    case "hacker":
      for (let i = 0; i < 6; i++) dp({ size: [0.4 + (i % 3) * 0.4, 0.5, 0.1], position: [L - 0.5, y0 + 1.4 + i * 0.8, bz - 2 + (i % 2) * 3], color: "#3ddc84", material: "neon" }); // code bars
      break;
    case "devil":
      for (const x of [-1, 1]) dp({ shape: "wedge", size: [0.6, 1.6, 0.6], position: [bx + x * 1.4, y0 + 5, frontZ - 0.2], rotation: [0, 0, x * 18], color: "#ff3a1a", material: "lava" }); // horns
      dp({ shape: "cylinder", size: [0.3, 4, 0.3], position: [bx, y0 + 2, backZ - 1], rotation: [30, 0, 0], color: "#c0281a", material: "lava" }); // tail
      dp({ shape: "sphere", size: [0.7, 1, 0.7], position: [bx, y0 + 4, backZ - 2.5], color: "#ff5a2f", material: "lava" }); // tail tip
      break;
    case "heavenly":
      dp({ shape: "cylinder", size: [2.4, 0.2, 2.4], position: [bx, y0 + 6, bz], rotation: [90, 0, 0], color: "#fff0b0", material: "neon" }); // halo (flat ring-ish)
      for (const x of [-1, 1]) dp({ shape: "wedge", size: [2.6, 3, 0.4], position: [bx + x * (bw / 2 + 1.4), y0 + 3.4, bz], rotation: [0, x * 90, 0], color: "#fbf6e8", material: "neon" }); // wings
      break;
    case "godly":
      dp({ size: [2.6, 0.6, 0.7], position: [bx, y0 + 5.4, frontZ - 0.2], color: "#ffd93d", material: "neon" });
      for (const x of [-1, -0.5, 0, 0.5, 1]) dp({ shape: "wedge", size: [0.4, 1, 0.5], position: [bx + x * 1, y0 + 6, frontZ - 0.2], color: "#fffbe0", material: "neon" }); // radiant crown
      break;
    case "tornado":
      for (let i = 0; i < 5; i++) dp({ shape: "cylinder", size: [2.4 - i * 0.4, 0.6, 2.4 - i * 0.4], position: [bx, y0 + 4 + i * 1.2, bz], rotation: [0, i * 40, 0], color: "#a0c0ff", material: "neon" }); // funnel
      break;
    case "flash":
      for (const [x, z] of [[L - 0.5, bz + 2], [R + 0.5, bz - 2], [bx, backZ - 0.5]]) {
        dp({ shape: "wedge", size: [0.5, 1.6, 0.3], position: [x, y0 + 3, z], rotation: [0, 0, 25], color: "#ffee00", material: "neon" });
        dp({ shape: "wedge", size: [0.5, 1.6, 0.3], position: [x + 0.4, y0 + 1.8, z], rotation: [0, 0, -25], color: "#ffee00", material: "neon" });
      }
      break;
    case "lightning":
      // the ultimate: a storm cloud over the deck with electric arcs shooting down
      dp({ shape: "sphere", size: [4, 1.6, 3], position: [bx, y0 + 8, bz], color: "#2a3550" });
      dp({ shape: "sphere", size: [2.6, 1.2, 2.2], position: [bx - 1.6, y0 + 8.2, bz + 1], color: "#3a4560" });
      dp({ shape: "sphere", size: [2.6, 1.2, 2.2], position: [bx + 1.6, y0 + 8.2, bz - 1], color: "#3a4560" });
      for (const [x, z, r] of [[bx - 1, bz + 2, 12], [bx + 1.4, bz - 2, -14], [bx, backZ + 2, 8]]) {
        dp({ shape: "wedge", size: [0.5, 2.4, 0.4], position: [x, y0 + 6, z], rotation: [0, 0, r], color: "#7ab0ff", material: "neon" });
        dp({ shape: "wedge", size: [0.5, 2.4, 0.4], position: [x + 0.5, y0 + 3.6, z], rotation: [0, 0, -r], color: "#e8f0ff", material: "neon" });
      }
      for (const side of [-1, 1]) dp({ shape: "sphere", size: [0.6, 0.6, 0.6], position: [bx + side * (bw / 2 + 0.4), y0 + 3.2, frontZ - 0.6], color: "#3a5cff", material: "neon" }); // charged rail caps
      break;
    // ---- the eight tiers past Lightning (2026-12-15) ----
    case "plasma":
      for (const [x, z] of [[L, backZ + 3], [R, bz], [L, frontZ - 3]]) {
        dp({ shape: "sphere", size: [1.1, 1.1, 1.1], position: [x, y0 + 2.8, z], color: "#ff5ad8", material: "neon" }); // plasma orbs
        dp({ shape: "cylinder", size: [0.18, 1.4, 0.18], position: [x, y0 + 1.9, z], color: "#ffb0ec", material: "neon" });
      }
      break;
    case "quantum":
      for (let i = 0; i < 3; i++) dp({ shape: "ring", size: [3.2 - i * 0.7, 3.2 - i * 0.7, 0.3], position: [bx, y0 + 5.5 + i * 0.5, bz], rotation: [90, i * 60, i * 30], color: "#7af0ff", material: "neon" }); // gyroscope
      dp({ shape: "diamond", size: [0.8, 1.2, 0.8], position: [bx, y0 + 5.9, bz], color: "#ffffff", material: "neon" });
      break;
    case "nebula":
      for (const [x, z, c] of [[L - 0.6, bz + 3, "#ff8fd0"], [R + 0.6, bz - 3, "#c080ff"], [bx, backZ - 0.8, "#7af0ff"]]) dp({ shape: "sphere", size: [2.2, 1.4, 2.2], position: [x, y0 + 4.2, z], color: c, transparency: 0.4, material: "neon" }); // nebula puffs
      for (let i = 0; i < 6; i++) dp({ shape: "star", size: [0.6, 0.6, 0.2], position: [bx - 3 + i * 1.2, y0 + 5.8 + (i % 2) * 0.6, bz + (i % 3) - 1], color: "#ffffff", material: "neon" });
      break;
    case "blackhole":
      dp({ shape: "sphere", size: [2.4, 2.4, 2.4], position: [bx, y0 + 7, bz], color: "#000000" }); // the event horizon
      dp({ shape: "ring", size: [5, 5, 0.3], position: [bx, y0 + 7, bz], rotation: [75, 0, 15], color: "#a05cff", material: "neon" }); // accretion disc
      dp({ shape: "ring", size: [6.2, 6.2, 0.2], position: [bx, y0 + 7, bz], rotation: [75, 0, 15], color: "#ff8c1a", material: "neon" });
      break;
    case "supernova":
      dp({ shape: "sphere", size: [2, 2, 2], position: [bx, y0 + 7, bz], color: "#fff6e0", material: "neon" });
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * 360;
        dp({ shape: "cone", size: [0.5, 2.4, 0.5], position: [bx + Math.cos(a * Math.PI / 180) * 1.8, y0 + 7, bz + Math.sin(a * Math.PI / 180) * 1.8], rotation: [0, -a, -90], color: i % 2 ? "#ff8c00" : "#ffd93d", material: "neon" }); // flare spikes
      }
      break;
    case "titan":
      for (const x of [-1, 1]) {
        dp({ shape: "cylinder", size: [0.9, 3, 0.9], position: [bx + x * 3, y0 + 3.2, backZ - 0.6], color: "#5d626c", material: "metal" }); // exhaust stacks
        dp({ shape: "cone", size: [0.8, 1.2, 0.8], position: [bx + x * 3, y0 + 5.2, backZ - 0.6], color: "#ff7a1a", material: "neon" }); // flames
      }
      dp({ size: [bw + 1, 0.5, 0.5], position: [bx, y0 + 4.2, frontZ - 0.2], color: "#ff5a1f", material: "neon" }); // racing stripe bar
      break;
    case "cosmic":
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2;
        dp({ shape: "sphere", size: [0.9 + i * 0.2, 0.9 + i * 0.2, 0.9 + i * 0.2], position: [bx + Math.cos(a) * 4, y0 + 5 + i * 0.5, bz + Math.sin(a) * 5], color: ["#35e0e0", "#ff36c8", "#ffd93d", "#a05cff"][i], material: "neon" }); // planets
      }
      dp({ shape: "ring", size: [9, 9, 0.2], position: [bx, y0 + 5.6, bz], rotation: [90, 0, 0], color: "#35e0e0", material: "neon" }); // orbit line
      break;
    case "infinity":
      for (const x of [-1, 1]) dp({ shape: "ring", size: [3, 3, 0.4], position: [bx + x * 1.4, y0 + 6.5, frontZ - 0.3], color: "#ffffff", material: "neon" }); // the ∞ sign
      for (let i = 0; i < 6; i++) dp({ shape: "diamond", size: [0.5, 0.9, 0.5], position: [bx + Math.cos(i) * 3.4, y0 + 3.6 + (i % 3) * 0.8, bz + Math.sin(i) * 6], color: ["#ffd93d", "#7af0ff", "#ff36c8"][i % 3], material: "neon" });
      break;
    default:
      break;
  }
}

// ---- 2026-12-15: Pro Belts, boss portals, the Titan Speedway, the Colossus arena ----
// Three extra treadmills along the back of the safe zone, each a fixed multiplier on your
// tier (config PRO_BELTS). Stand on one you own to train; step on its pad to buy it.
export const PRO_BELT_SIZE = Object.freeze({ w: 6, d: 10 });
export const PRO_BELT_POS = Object.freeze({
  twin: Object.freeze({ cx: -14, cz: -16 }),
  hyper: Object.freeze({ cx: -14, cz: 0 }),
  omega: Object.freeze({ cx: -14, cz: 16 }),
});
export function proBeltAt(x, z, y) {
  if (y > FLOOR_TOP + 4) return null;
  for (const b of PRO_BELTS) {
    const p = PRO_BELT_POS[b.id];
    if (Math.abs(x - p.cx) <= PRO_BELT_SIZE.w / 2 + 0.4 && Math.abs(z - p.cz) <= PRO_BELT_SIZE.d / 2 + 0.4) return b.id;
  }
  return null;
}

// The two boss portals stand in the safe zone, clear of the belts, the board and spawn.
export const BOSS_PORTALS = Object.freeze({
  titan: Object.freeze({ cx: -4, cz: -25 }),
  colossus: Object.freeze({ cx: -4, cz: 25 }),
});
export const BOSS_HOME = Object.freeze([10, FLOOR_TOP + 0.2, 0]); // where a portal home drops you

// The Titan Speedway: a long straight on its own floor far off the -z side of the
// avenue. You run the near lane, the Titan the far one; boost strips sit in your lane.
export const TITAN = Object.freeze({
  z0: -300, startX: 10, laneZ: -306, bossLaneZ: -292, halfW: 20,
  boostXs: Object.freeze([70, 140, 210, 280]),
});
export function titanFinishX() { return TITAN.startX + bossByKey("titan").trackLen; }
// The Colossus arena: a round floor far off the +z side.
export const COLOSSUS = Object.freeze({ cx: 60, cz: 300, startX: 18 });

function buildBossWorld(parts) {
  const ids = { pro: {}, portals: {}, titan: {}, colossus: {} };
  // ---- Pro Belts ----
  for (const b of PRO_BELTS) {
    const p = PRO_BELT_POS[b.id];
    const { w, d } = PRO_BELT_SIZE;
    parts.push(part("pro_deck_" + b.id, { size: [w, 0.6, d], position: [p.cx, FLOOR_TOP + 0.7, p.cz], color: "#14161c", material: "metal" }));
    const surf = part("pro_surf_" + b.id, { size: [w - 0.6, 0.24, d - 0.4], position: [p.cx, FLOOR_TOP + 1.12, p.cz], color: b.color, material: "neon", canCollide: false });
    parts.push(surf);
    for (let s = 0; s < 4; s++) parts.push(part("pro_stripe_" + b.id, { size: [w - 1.4, 0.1, 0.6], position: [p.cx, FLOOR_TOP + 1.26, p.cz - d / 2 + 1.6 + s * 2.3], color: "#0e1018", canCollide: false }));
    for (const side of [-1, 1]) {
      parts.push(part("pro_rail_" + b.id, { shape: "cylinder", size: [0.3, d, 0.3], position: [p.cx + side * (w / 2 + 0.3), FLOOR_TOP + 2.2, p.cz], rotation: [90, 0, 0], color: b.glow, material: "neon", canCollide: false }));
    }
    parts.push(part("pro_console_" + b.id, { size: [0.6, 1.8, 3.6], position: [p.cx + w / 2 + 0.4, FLOOR_TOP + 3.2, p.cz], color: "#181b22", material: "metal", canCollide: false }));
    const lamp = part("pro_lamp_" + b.id, { shape: "sphere", size: [1.2, 1.2, 1.2], position: [p.cx, FLOOR_TOP + 5, p.cz], color: "#5d626c", material: "neon", canCollide: false });
    parts.push(lamp);
    const pad = { id: idFor("pro_pad_" + b.id), shape: "cylinder", size: [3, 0.3, 3], position: [p.cx + w / 2 + 2.4, FLOOR_TOP + 0.16, p.cz], color: b.color, material: "neon", canCollide: false, behaviors: [{ type: "touchEvent", event: "sp_pro_" + b.id, cooldownS: 1.5 }] };
    parts.push(pad);
    ids.pro[b.id] = { surfId: surf.id, lampId: lamp.id, padId: pad.id };
  }
  // ---- boss portals: a ring frame on a glowing pad ----
  for (const boss of BOSSES) {
    const p = BOSS_PORTALS[boss.key];
    parts.push(part("portal_ring_" + boss.key, { shape: "ring", size: [6, 6, 1], position: [p.cx, FLOOR_TOP + 3.6, p.cz], rotation: [0, 90, 0], color: boss.color, material: "neon", canCollide: false }));
    parts.push(part("portal_fill_" + boss.key, { shape: "cylinder", size: [5, 0.2, 5], position: [p.cx, FLOOR_TOP + 3.6, p.cz], rotation: [0, 0, 90], color: boss.trim, material: "neon", transparency: 0.35, canCollide: false }));
    for (const side of [-1, 1]) parts.push(part("portal_post_" + boss.key, { shape: "cylinder", size: [0.7, 7, 0.7], position: [p.cx, FLOOR_TOP + 3.5, p.cz + side * 3.4], color: "#2a2f3a", material: "metal" }));
    const pad = { id: idFor("portal_pad_" + boss.key), shape: "cylinder", size: [4, 0.3, 4], position: [p.cx + 2.6, FLOOR_TOP + 0.16, p.cz], color: boss.color, material: "neon", canCollide: false, behaviors: [{ type: "touchEvent", event: "sp_portal_" + boss.key, cooldownS: 2 }] };
    parts.push(pad);
    ids.portals[boss.key] = pad.id;
  }

  // ---- the Titan Speedway ----
  const T = TITAN;
  const fin = titanFinishX();
  const tLen = fin + 70 + 30;
  const tCx = -30 + tLen / 2;
  parts.push(part("titan_floor", { size: [tLen, 4, T.halfW * 2 + 4], position: [tCx, FLOOR_TOP - 2, T.z0], color: "#23262e" }));
  for (const side of [-1, 1]) {
    parts.push(part("titan_wall", { size: [tLen, WALL_H, 2], position: [tCx, FLOOR_TOP + WALL_H / 2, T.z0 + side * (T.halfW + 1)], color: "#1a1d24" }));
    parts.push(part("titan_walltrim", { size: [tLen, 0.6, 2.3], position: [tCx, FLOOR_TOP + WALL_H, T.z0 + side * (T.halfW + 1)], color: "#ff5a1f", material: "neon", canCollide: false }));
  }
  for (const x of [-30, -30 + tLen]) parts.push(part("titan_end", { size: [2, WALL_H, T.halfW * 2 + 4], position: [x, FLOOR_TOP + WALL_H / 2, T.z0], color: "#1a1d24" }));
  // lanes: asphalt strips and a dashed divider
  parts.push(part("titan_lane", { size: [fin + 40, 0.12, 10], position: [(fin + 40) / 2 - 10, FLOOR_TOP + 0.08, T.laneZ], color: "#30343e", canCollide: false }));
  parts.push(part("titan_lane", { size: [fin + 40, 0.12, 12], position: [(fin + 40) / 2 - 10, FLOOR_TOP + 0.08, T.bossLaneZ], color: "#2b2e37", canCollide: false }));
  for (let x = T.startX; x < fin; x += 16) parts.push(part("titan_dash", { size: [7, 0.14, 0.5], position: [x + 3.5, FLOOR_TOP + 0.1, (T.laneZ + T.bossLaneZ) / 2], color: "#f2f4fa", canCollide: false }));
  // start and finish lines, chequered
  for (const [x, tag] of [[T.startX, "start"], [fin, "finish"]]) {
    for (let k = 0; k < 10; k++) parts.push(part("titan_" + tag + "check", { size: [1.2, 0.14, 3.6], position: [x + (k % 2) * 1.2, FLOOR_TOP + 0.12, T.z0 - T.halfW + 2 + k * 3.6], color: k % 2 ? "#ffffff" : "#111111", canCollide: false }));
    parts.push(part("titan_" + tag + "arch", { size: [1.2, 1.6, T.halfW * 2], position: [x, FLOOR_TOP + WALL_H + 2, T.z0], color: tag === "finish" ? "#ffd93d" : "#3ddc84", material: "neon", canCollide: false }));
    for (const side of [-1, 1]) parts.push(part("titan_" + tag + "post", { size: [1.2, WALL_H + 3, 1.2], position: [x, FLOOR_TOP + (WALL_H + 3) / 2, T.z0 + side * (T.halfW - 0.6)], color: "#2a2f3a", material: "metal" }));
  }
  // boost strips in the player's lane
  ids.titan.boostIds = [];
  for (const bx of T.boostXs) {
    const strip = { id: idFor("titan_boost"), size: [4, 0.2, 8], position: [bx, FLOOR_TOP + 0.14, T.laneZ], color: "#3ddc84", material: "neon", canCollide: false, behaviors: [{ type: "touchEvent", event: "sp_titan_boost", cooldownS: 0.6 }] };
    parts.push(strip);
    ids.titan.boostIds.push(strip.id);
    for (let c = 0; c < 3; c++) parts.push(part("titan_chev", { shape: "wedge", size: [0.6, 0.2, 2.4], position: [bx - 1 + c * 0.9, FLOOR_TOP + 0.26, T.laneZ], rotation: [0, 90, 0], color: "#d8ffe8", material: "neon", canCollide: false }));
  }
  // grandstands with chequered flags
  for (let x = 30; x < fin; x += 60) {
    parts.push(part("titan_stand", { shape: "wedge", size: [20, 6, 4], position: [x, FLOOR_TOP + 3, T.z0 + T.halfW - 2.5], rotation: [0, 180, 0], color: "#3a4050" }));
    parts.push(part("titan_flag", { size: [0.2, 1.6, 2.4], position: [x, FLOOR_TOP + 8.2, T.z0 + T.halfW - 2.5], color: "#f2f4fa", canCollide: false }));
    parts.push(part("titan_pole", { shape: "cylinder", size: [0.2, 3, 0.2], position: [x, FLOOR_TOP + 7.5, T.z0 + T.halfW - 3.8], color: "#8a93a6", material: "metal", canCollide: false }));
  }
  const tStart = { id: idFor("titan_startpad"), shape: "cylinder", size: [4.4, 0.3, 4.4], position: [T.startX - 6, FLOOR_TOP + 0.16, T.laneZ], color: "#3ddc84", material: "neon", canCollide: false, behaviors: [{ type: "touchEvent", event: "sp_titan_start", cooldownS: 2 }] };
  const tHome = { id: idFor("titan_homepad"), shape: "cylinder", size: [4, 0.3, 4], position: [-20, FLOOR_TOP + 0.16, T.z0], color: "#c9d2e4", material: "neon", canCollide: false, behaviors: [{ type: "touchEvent", event: "sp_boss_home", cooldownS: 2 }] };
  parts.push(tStart, tHome);
  ids.titan.startPad = tStart.id;
  ids.titan.homePad = tHome.id;

  // ---- the Comet Colossus arena ----
  const Cz = COLOSSUS;
  const R = bossByKey("colossus").arenaR;
  parts.push(part("col_floor", { shape: "cylinder", size: [R * 2 + 4, 4, R * 2 + 4], position: [Cz.cx, FLOOR_TOP - 2, Cz.cz], color: "#120e26" }));
  parts.push(part("col_inlay", { shape: "cylinder", size: [R * 1.2, 0.14, R * 1.2], position: [Cz.cx, FLOOR_TOP + 0.08, Cz.cz], color: "#1f1a40", canCollide: false }));
  parts.push(part("col_ring", { shape: "ring", size: [R * 1.2, R * 1.2, 0.3], position: [Cz.cx, FLOOR_TOP + 0.12, Cz.cz], rotation: [90, 0, 0], color: "#7af0ff", material: "neon", canCollide: false }));
  // a ring wall of 24 segments
  const SEG = 24;
  for (let i = 0; i < SEG; i++) {
    const a = (i / SEG) * Math.PI * 2;
    const segLen = 2 * Math.PI * (R + 2) / SEG + 0.6;
    parts.push(part("col_wall", { size: [2, WALL_H, segLen], position: [Cz.cx + Math.cos(a) * (R + 2), FLOOR_TOP + WALL_H / 2, Cz.cz + Math.sin(a) * (R + 2)], rotation: [0, -a * 180 / Math.PI, 0], color: "#1a1440" }));
    if (i % 3 === 0) parts.push(part("col_pylon", { shape: "cylinder", size: [1.4, WALL_H + 6, 1.4], position: [Cz.cx + Math.cos(a) * (R + 1), FLOOR_TOP + (WALL_H + 6) / 2, Cz.cz + Math.sin(a) * (R + 1)], color: "#7af0ff", material: "neon", canCollide: false }));
  }
  const cStart = { id: idFor("col_startpad"), shape: "cylinder", size: [4.4, 0.3, 4.4], position: [Cz.cx - R + 14, FLOOR_TOP + 0.16, Cz.cz], color: "#7af0ff", material: "neon", canCollide: false, behaviors: [{ type: "touchEvent", event: "sp_colossus_start", cooldownS: 2 }] };
  const cHome = { id: idFor("col_homepad"), shape: "cylinder", size: [4, 0.3, 4], position: [Cz.cx - R + 6, FLOOR_TOP + 0.16, Cz.cz + 8], color: "#c9d2e4", material: "neon", canCollide: false, behaviors: [{ type: "touchEvent", event: "sp_boss_home", cooldownS: 2 }] };
  parts.push(cStart, cHome);
  ids.colossus.startPad = cStart.id;
  ids.colossus.homePad = cHome.id;
  return ids;
}
// Where each portal lands you: just inside its arena, facing the action.
export function bossArrival(key) {
  if (key === "titan") return { pos: [TITAN.startX - 12, FLOOR_TOP + 0.2, TITAN.laneZ], yaw: 90 };
  const R = bossByKey("colossus").arenaR;
  return { pos: [COLOSSUS.cx - R + 9, FLOOR_TOP + 0.2, COLOSSUS.cz - 6], yaw: 90 };
}

// ---- a Keeper: a proper single-eyed guard robot -----------------------------------
function keeperParts(i, zone) {
  const spec = [
    { key: "hips", shape: "box", size: [2.6, 1.2, 1.9], off: [0, 1.7, 0], color: C.keeperDark, mat: "metal" },
    { key: "body", shape: "box", size: [2.4, 2.6, 1.7], off: [0, 3.3, 0], color: zone.color, mat: "metal" },
    { key: "chest", shape: "box", size: [1.8, 1.0, 0.3], off: [0, 3.6, -0.85], color: C.keeperDark, mat: "metal" },
    { key: "vent", shape: "box", size: [1.4, 0.2, 0.2], off: [0, 3.1, -0.9], color: zone.color, mat: "neon" },
    { key: "neck", shape: "cylinder", size: [0.9, 0.6, 0.9], off: [0, 4.8, 0], color: C.keeperDark, mat: "metal" },
    { key: "head", shape: "box", size: [1.8, 1.5, 1.7], off: [0, 5.6, 0], color: zone.color, mat: "metal" },
    { key: "visor", shape: "box", size: [1.7, 0.7, 0.2], off: [0, 5.7, -0.86], color: "#0e1018", mat: "metal" },
    { key: "eye", shape: "sphere", size: [0.7, 0.7, 0.7], off: [0, 5.7, -1.0], color: C.keeperEye, mat: "neon" },
    { key: "antenna", shape: "cylinder", size: [0.14, 1.4, 0.14], off: [0.5, 6.9, 0], color: C.keeperTrim, mat: "metal" },
    { key: "anttip", shape: "sphere", size: [0.35, 0.35, 0.35], off: [0.5, 7.6, 0], color: zone.color, mat: "neon" },
    { key: "shoulderL", shape: "sphere", size: [1.0, 1.0, 1.0], off: [-1.5, 4.1, 0], color: C.keeperDark, mat: "metal" },
    { key: "shoulderR", shape: "sphere", size: [1.0, 1.0, 1.0], off: [1.5, 4.1, 0], color: C.keeperDark, mat: "metal" },
    { key: "armL", shape: "cylinder", size: [0.6, 2.6, 0.6], off: [-1.7, 2.9, 0.1], rotation: [12, 0, 8], color: zone.color, mat: "metal" },
    { key: "armR", shape: "cylinder", size: [0.6, 2.6, 0.6], off: [1.7, 2.9, 0.1], rotation: [12, 0, -8], color: zone.color, mat: "metal" },
    { key: "fistL", shape: "sphere", size: [0.7, 0.7, 0.7], off: [-1.9, 1.7, 0.4], color: C.keeperTrim, mat: "metal" },
    { key: "fistR", shape: "sphere", size: [0.7, 0.7, 0.7], off: [1.9, 1.7, 0.4], color: C.keeperTrim, mat: "metal" },
    { key: "legL", shape: "cylinder", size: [0.8, 2.2, 0.8], off: [-0.7, 0.7, 0], color: C.keeperDark, mat: "metal" },
    { key: "legR", shape: "cylinder", size: [0.8, 2.2, 0.8], off: [0.7, 0.7, 0], color: C.keeperDark, mat: "metal" },
    { key: "footL", shape: "wedge", size: [0.9, 0.5, 1.4], off: [-0.7, 0.2, -0.3], color: C.keeperTrim, mat: "metal" },
    { key: "footR", shape: "wedge", size: [0.9, 0.5, 1.4], off: [0.7, 0.2, -0.3], color: C.keeperTrim, mat: "metal" },
  ];
  return spec.map((sPart) => ({
    key: sPart.key, off: sPart.off,
    def: part("keeper" + i, { shape: sPart.shape, size: sPart.size, rotation: sPart.rotation || [0, 0, 0], color: sPart.color, material: sPart.mat || "metal", canCollide: false }),
  }));
}

// ---- biome scenery so each zone reads as a different place ------------------------
function zoneScenery(parts, i, zone, ex, px) {
  const midX = (ex + px) / 2;
  const put = (o) => parts.push(part("scn" + i, { canCollide: false, ...o }));
  if (zone.key === "grass") {
    for (const [x, z, sc] of [[ex + 12, -14, 1.1], [px - 10, 14, 0.9], [midX, -16, 1.3]]) {
      put({ shape: "cylinder", size: [1.4 * sc, 6 * sc, 1.4 * sc], position: [x, FLOOR_TOP + 3 * sc, z], color: "#6b4423", material: "wood", canCollide: true });
      put({ shape: "sphere", size: [6 * sc, 6 * sc, 6 * sc], position: [x, FLOOR_TOP + 7 * sc, z], color: "#2f8f4a" });
    }
    for (const [x, z] of [[ex + 8, 6], [midX - 6, -8], [px - 6, 10], [midX + 8, 12]]) put({ shape: "sphere", size: [0.9, 0.9, 0.9], position: [x, FLOOR_TOP + 0.9, z], color: "#e0245e", material: "neon" });
  } else if (zone.key === "ridge") {
    for (const [x, z, h] of [[ex + 10, -15, 8], [midX, 15, 11], [px - 8, -14, 9]]) {
      put({ shape: "wedge", size: [5, h, 5], position: [x, FLOOR_TOP + h / 2, z], color: "#7d8694", material: "plastic" });
      put({ shape: "wedge", size: [4.2, h * 0.5, 4.2], position: [x, FLOOR_TOP + h * 0.75, z], color: "#bfe6f2", material: "plastic" });
    }
  } else if (zone.key === "neon") {
    for (const [x, z, h] of [[ex + 8, -16, 14], [midX - 4, 16, 18], [px - 6, -15, 12], [midX + 10, 15, 16]]) {
      put({ size: [5, h, 5], position: [x, FLOOR_TOP + h / 2, z], color: "#1a1030" });
      for (let w = 0; w < 4; w++) put({ size: [5.2, 0.5, 0.6], position: [x, FLOOR_TOP + 3 + w * 3.5, z + 2.55], color: zone.color, material: "neon" });
    }
  } else if (zone.key === "storm") {
    for (const [x, z] of [[ex + 10, -14], [midX, 15], [px - 8, -13]]) {
      put({ shape: "cylinder", size: [1, 9, 1], position: [x, FLOOR_TOP + 4.5, z], color: "#2e3345", material: "metal", canCollide: true });
      put({ shape: "sphere", size: [4, 2.4, 4], position: [x, FLOOR_TOP + 10, z], color: "#3a4363" });
      put({ size: [0.3, 3, 0.3], position: [x + 1, FLOOR_TOP + 6, z], rotation: [0, 0, 18], color: "#ffe23a", material: "neon" });
    }
  } else if (zone.key === "volcano") {
    for (const [x, z] of [[ex + 9, -15], [midX + 4, 15], [px - 7, -14]]) {
      put({ shape: "wedge", size: [4, 6 + (x % 3), 4], position: [x, FLOOR_TOP + 3, z], rotation: [0, x * 30, 0], color: "#1b0e0e" });
      put({ shape: "sphere", size: [1.4, 1.4, 1.4], position: [x, FLOOR_TOP + 6.5, z], color: "#ff5a1f", material: "lava" });
    }
    for (let g = 0; g < 5; g++) put({ size: [8, 0.14, 0.7], position: [midX + (g - 2) * 6, FLOOR_TOP + 0.16, (g % 2 ? 6 : -6)], rotation: [0, g * 25, 0], color: "#ff5a1f", material: "lava" });
  } else if (zone.key === "light") {
    for (const [x, z] of [[ex + 9, -15], [midX, 16], [px - 7, -14], [midX + 8, 14]]) {
      put({ shape: "cylinder", size: [1.2, 13, 1.2], position: [x, FLOOR_TOP + 6.5, z], color: "#101018" });
      put({ shape: "sphere", size: [2.2, 2.2, 2.2], position: [x, FLOOR_TOP + 13.5, z], color: zone.color, material: "neon" });
    }
    for (let s = 0; s < 6; s++) put({ size: [0.5, 0.5, LANE_HALF_Z * 2], position: [midX - 20 + s * 8, FLOOR_TOP + 8, 0], color: "#fff59e", material: "neon" });
  } else if (zone.key === "void") {
    // a vast dark expanse: a black overlay, a black hole with a glowing accretion band,
    // drifting planets, and stars scattered high overhead.
    put({ size: [180, 0.14, LANE_HALF_Z * 2], position: [px + 40, FLOOR_TOP + 0.16, 0], color: "#05030f" });
    put({ shape: "sphere", size: [14, 14, 14], position: [px + 30, FLOOR_TOP + 18, 0], color: "#0a0616" }); // the black hole
    put({ shape: "cylinder", size: [24, 0.5, 24], position: [px + 30, FLOOR_TOP + 18, 0], rotation: [70, 0, 20], color: "#7a3fd0", material: "neon" }); // accretion band
    put({ shape: "cylinder", size: [19, 0.4, 19], position: [px + 30, FLOOR_TOP + 18, 0], rotation: [70, 0, 20], color: "#35a3e0", material: "neon" });
    for (const [x, z, s, c] of [[px + 8, -18, 4, "#35a3e0"], [px + 60, 16, 6, "#c02a6a"], [px + 90, -14, 5, "#e0b23a"]]) put({ shape: "sphere", size: [s, s, s], position: [x, FLOOR_TOP + 12, z], color: c });
    for (let s = 0; s < 40; s++) put({ shape: "sphere", size: [0.5, 0.5, 0.5], position: [px - 20 + s * 6, FLOOR_TOP + 8 + (s % 7) * 2.5, ((s * 53) % 34) - 17], color: "#ffffff", material: "neon" });
  } else if (zone.key === "flash") {
    // THE ultimate: a blinding blaze — a golden expanse, a GIANT sun, and lightning
    // pillars marching off into the light. The best-looking place in the game.
    put({ size: [640, 0.16, LANE_HALF_Z * 2], position: [px + 320, FLOOR_TOP + 0.18, 0], color: "#ffe23a", material: "neon" });
    put({ shape: "sphere", size: [46, 46, 46], position: [px + 120, FLOOR_TOP + 34, 0], color: "#fff59e", material: "neon" }); // the giant sun
    put({ shape: "sphere", size: [58, 58, 58], position: [px + 120, FLOOR_TOP + 34, 0], color: "#ffd93d" });
    for (let s = 0; s < 16; s++) {
      const gx = px + 20 + s * 38;
      put({ shape: "cylinder", size: [2, WALL_H + 8, 2], position: [gx, FLOOR_TOP + (WALL_H + 8) / 2, (s % 2 ? 1 : -1) * (LANE_HALF_Z - 1)], color: "#fffbe0", material: "neon" });
      put({ shape: "wedge", size: [1, 4, 0.6], position: [gx, FLOOR_TOP + 7, (s % 2 ? 1 : -1) * (LANE_HALF_Z - 3)], rotation: [0, 0, 20], color: "#3a5cff", material: "neon" }); // a bolt
    }
    for (let s = 0; s < 30; s++) put({ shape: "sphere", size: [0.7, 0.7, 0.7], position: [px + 10 + s * 20, FLOOR_TOP + 6 + (s % 5) * 3, ((s * 47) % 30) - 15], color: "#ffffff", material: "neon" });
  } else if (zone.key === "bang") {
    // THE finale, past the sun: the Big Bang — a blinding white singularity ringed by
    // rainbow accretion bands, erupting into newborn galaxies and rainbow light pillars.
    // Bigger than the sun; a dark cosmic floor makes every colour blaze.
    const cols = ["#ff2a6d", "#ff8c1a", "#ffe23a", "#3ddc84", "#35a3e0", "#a05cff"];
    put({ size: [640, 0.16, LANE_HALF_Z * 2], position: [px + 300, FLOOR_TOP + 0.18, 0], color: "#0c0210" }); // dark cosmic floor
    put({ shape: "sphere", size: [76, 76, 76], position: [px + 150, FLOOR_TOP + 46, 0], color: "#fff6f0", material: "neon" }); // white-hot core
    put({ shape: "sphere", size: [94, 94, 94], position: [px + 150, FLOOR_TOP + 46, 0], color: "#ffcdf2" }); // outer glow
    cols.forEach((c, r) => put({ shape: "cylinder", size: [46 + r * 8, 0.5, 46 + r * 8], position: [px + 150, FLOOR_TOP + 46, 0], rotation: [74, 0, r * 12], color: c, material: "neon" })); // rainbow accretion rings
    for (const [x, z, s, ci] of [[px + 44, -20, 6, 5], [px + 96, 18, 7, 4], [px + 250, -16, 8, 0], [px + 320, 16, 6, 3]]) put({ shape: "sphere", size: [s, s, s], position: [x, FLOOR_TOP + 16, z], color: cols[ci], material: "neon" }); // newborn galaxies
    for (let s = 0; s < 16; s++) {
      const gx = px + 22 + s * 38;
      put({ shape: "cylinder", size: [1.8, WALL_H + 10, 1.8], position: [gx, FLOOR_TOP + (WALL_H + 10) / 2, (s % 2 ? 1 : -1) * (LANE_HALF_Z - 1)], color: cols[s % cols.length], material: "neon" }); // rainbow pillars
    }
    for (let s = 0; s < 40; s++) put({ shape: "sphere", size: [0.7, 0.7, 0.7], position: [px + 10 + s * 15, FLOOR_TOP + 7 + (s % 6) * 3, ((s * 47) % 34) - 17], color: cols[s % cols.length], material: "neon" }); // coloured newborn stars
  }
}

export function buildWorld(treadmillId) {
  nextId = 0;
  const parts = [];
  const tm = treadmillById(treadmillId);
  const lastX = zonePedestalX(ZONES.length - 1);
  // extra floor past the last (Big Bang) crate so its blazing expanse is walkable spectacle
  const floorLen = lastX + 700;

  parts.push(part("ground", { size: [floorLen, 4, LANE_HALF_Z * 2 + 4], position: [floorLen / 2 - 20, FLOOR_TOP - 2, 0], color: C.plaza }));
  for (const side of [-1, 1]) {
    parts.push(part("wall", { size: [floorLen, WALL_H, 2], position: [floorLen / 2 - 20, FLOOR_TOP + WALL_H / 2, side * (LANE_HALF_Z + 1)], color: C.wall }));
    parts.push(part("walltrim", { size: [floorLen, 0.6, 2.3], position: [floorLen / 2 - 20, FLOOR_TOP + WALL_H, side * (LANE_HALF_Z + 1)], color: C.wallTrim, material: "neon", canCollide: false }));
  }
  parts.push(part("wallback", { size: [2, WALL_H, LANE_HALF_Z * 2 + 4], position: [-21, FLOOR_TOP + WALL_H / 2, 0], color: C.wall }));

  parts.push(part("plaza", { shape: "cylinder", size: [26, 0.3, 26], position: [0, FLOOR_TOP + 0.12, 0], color: C.plazaTrim, canCollide: false }));
  const tread = buildTreadmill(parts, tm);

  const upgradeId = idFor("upgradepad");
  parts.push({ id: upgradeId, shape: "cylinder", size: [6, 0.4, 6], position: [UPGRADE_PAD.cx, FLOOR_TOP + 0.2, UPGRADE_PAD.cz], color: C.pad, material: "neon", canCollide: false, behaviors: [{ type: "touchEvent", event: "sp_upgrade", cooldownS: 1.5 }] });
  parts.push(part("upgradepost", { shape: "cylinder", size: [0.8, 4, 0.8], position: [UPGRADE_PAD.cx - 3.7, FLOOR_TOP + 2, UPGRADE_PAD.cz], color: C.plazaTrim, material: "metal" }));
  parts.push(part("upgradesign", { size: [3.4, 1.6, 0.3], position: [UPGRADE_PAD.cx - 3.7, FLOOR_TOP + 4.4, UPGRADE_PAD.cz], color: C.pad, material: "neon", canCollide: false }));

  // ---- the SAFE-ZONE boundary: a big glowing gate at SAFE_X ----
  // Cross back over this line carrying a crate and it is yours; Keepers never pass it.
  for (const side of [-1, 1]) {
    parts.push(part("safepost", { size: [2, WALL_H + 2, 2], position: [SAFE_X, FLOOR_TOP + (WALL_H + 2) / 2, side * (LANE_HALF_Z + 0.5)], color: "#3ddc84", material: "metal" }));
  }
  parts.push(part("safearch", { size: [2.4, 2, LANE_HALF_Z * 2 + 2], position: [SAFE_X, FLOOR_TOP + WALL_H + 1, 0], color: "#3ddc84", material: "neon", canCollide: false }));
  parts.push(part("safeline", { size: [1.2, 0.3, LANE_HALF_Z * 2], position: [SAFE_X, FLOOR_TOP + 0.2, 0], color: "#3ddc84", material: "neon", canCollide: false }));
  parts.push(part("safesign", { size: [7, 2.4, 0.4], position: [SAFE_X, FLOOR_TOP + WALL_H - 2, LANE_HALF_Z - 0.4], color: "#0f2a18", canCollide: false }));
  // a faint danger tint over the whole field past the safe line
  parts.push(part("dangerfloor", { size: [floorLen - SAFE_X, 0.16, LANE_HALF_Z * 2], position: [(SAFE_X + floorLen - 20) / 2 + 10, FLOOR_TOP + 0.09, 0], color: "#3a1520", canCollide: false }));

  const zones = [];
  for (let i = 0; i < ZONES.length; i++) {
    const zone = ZONES[i];
    const px = zonePedestalX(i);
    // a coloured disc under each crate so its zone still reads
    const discR = zone.key === "bang" ? 48 : zone.key === "flash" ? 44 : zone.key === "void" ? 34 : 22;
    parts.push(part("zonedisc" + i, { shape: "cylinder", size: [discR, 0.2, discR], position: [px, FLOOR_TOP + 0.12, 0], color: zone.color, canCollide: false }));

    // A LOW walkable plinth so you can run right up and grab the crate — the crate sits
    // at capsule height, its sensor generous, and nothing tall blocks the approach.
    parts.push(part("plinth" + i, { shape: "cylinder", size: [7, 0.6, 7], position: [px, FLOOR_TOP + 0.3, 0], color: C.pedTrim, material: "metal", canCollide: true }));
    parts.push(part("plinthglow" + i, { shape: "cylinder", size: [7.3, 0.2, 7.3], position: [px, FLOOR_TOP + 0.65, 0], color: zone.color, material: "neon", canCollide: false }));
    const crateId = idFor("crate" + i);
    parts.push({ id: crateId, size: [3.6, 3.6, 3.6], position: [px, FLOOR_TOP + 2.4, 0], color: C.crate, material: "wood", canCollide: false, behaviors: [{ type: "touchEvent", event: "sp_crate" + i, cooldownS: 0.4 }] });
    parts.push(part("cratelid" + i, { size: [3.9, 0.5, 3.9], position: [px, FLOOR_TOP + 4.3, 0], color: C.crateTrim, material: "neon", canCollide: false }));
    parts.push(part("crateband1" + i, { size: [3.7, 0.5, 3.7], position: [px, FLOOR_TOP + 2.4, 0], color: C.crateTrim, canCollide: false }));
    parts.push(part("crateband2" + i, { size: [0.5, 3.7, 3.7], position: [px, FLOOR_TOP + 2.4, 0], color: C.crateDark, canCollide: false }));

    const keeper = keeperParts(i, zone);
    for (const k of keeper) parts.push(k.def);
    zoneScenery(parts, i, zone, px - 26, px);

    zones.push({ key: zone.key, crateId, pedestalX: px, keeperHomeX: zoneKeeperHomeX(i), keeper: keeper.map((k) => ({ id: k.def.id, off: k.off })) });
  }

  const boss = buildBossWorld(parts);

  return { parts, tread, upgradeId, zones, floorLen, safeX: SAFE_X, boss };
}
