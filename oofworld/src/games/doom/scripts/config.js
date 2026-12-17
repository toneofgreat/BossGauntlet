// src/games/doom/scripts/config.js — Oof's Mountains of Doom: every number the Place and
// validate (rules:29) share. Pure ESM, no DOM, no ctx: tools/validate.js imports it.

// ARCHITECTURE §5 — the engine's character constants. Every reach check in layout.js and
// rules:29 is derived from these, never from a hand-picked "feels about right".
export const PHYS = Object.freeze({
  GRAVITY: 196.2,
  JUMP_V: 50,
  WALK: 16,
  SAFETY: 0.86,        // spec 12 §5.2.6 maxJumpGap's margin
  EDGE: 2,             // ...and its edge allowance
  CAP_R: 1,
  HEIGHT: 5,
  DT: 1 / 60,
});

// Spec 12 §5.2.6's maxJumpGap, generalised to a run speed and a launch speed (speed pads
// and jump pads). Same formula, same margins: at (16, 50) it IS the obby's 8.733.
export function maxGap(rise, walk = PHYS.WALK, jumpV = PHYS.JUMP_V) {
  const disc = jumpV * jumpV - 2 * PHYS.GRAVITY * rise;
  if (disc < 0) return -Infinity;
  const tAir = (jumpV + Math.sqrt(disc)) / PHYS.GRAVITY;
  return PHYS.SAFETY * (walk * tAir + PHYS.EDGE);
}

export const apexOf = (jumpV) => (jumpV * jumpV) / (2 * PHYS.GRAVITY);

// Slippery reach: the physics seam's traction blend (velocity moves `traction` of the way
// to the wish each 1/60 s tick, in the air too), simulated tick by tick from a STANDING
// start at the back edge of a takeoff platform `runUp` studs deep. The returned reach is
// passed through the same SAFETY/EDGE as maxGap so the two are comparable.
export function iceReach(rise, runUp, traction) {
  const dt = PHYS.DT;
  let v = 0;
  let x = 0;
  while (x < runUp) { v += (PHYS.WALK - v) * traction; x += v * dt; }
  let y = 0;
  let vy = PHYS.JUMP_V;
  let air = 0;
  for (let i = 0; i < 600; i++) {
    v += (PHYS.WALK - v) * traction;
    const vy0 = vy;
    vy -= PHYS.GRAVITY * dt;
    y += (vy0 + vy) / 2 * dt;
    air += v * dt;
    if (vy < 0 && y <= rise) break;
  }
  if (y > rise + 0.5) return -Infinity;
  return PHYS.SAFETY * (air + PHYS.EDGE);
}

export const LEVEL_COUNT = 6;
export const LEVEL_SPACING = 4000;      // level n lives at x = n * LEVEL_SPACING
export const MAX_LIVE_PARTS = 600;      // one level live at a time; the hub is ~70 more
export const FALL_LIMIT = 45;           // studs below your checkpoint = you fell
export const SAVE_VERSION = 1;

// Catalog ids another builder owns. The Place grants them through config BADGES `grants`
// (the obby's hat_bunny contract) and survives their absence.
export const ITEMS = Object.freeze({
  shirt_grassy: Object.freeze({ name: "Grassy Shirt", icon: "👕" }),
  aura_desert_fog: Object.freeze({ name: "Desert Fog Aura", icon: "🌫️" }),
  pants_ice: Object.freeze({ name: "Ice Pants", icon: "👖" }),
  aura_meteors: Object.freeze({ name: "Falling Meteors Aura", icon: "☄️" }),
  face_censored: Object.freeze({ name: "Censored Face", icon: "🙈" }),
  aura_insane_levitate: Object.freeze({ name: "Insane Levitating Aura", icon: "🌈" }),
});

// One row per summit. `id` is the bare suffix: ctx.services.badges prefixes "doom.".
export const BADGES = Object.freeze([
  Object.freeze({ id: "level-1", level: 1, grants: "shirt_grassy" }),
  Object.freeze({ id: "level-2", level: 2, grants: "aura_desert_fog" }),
  Object.freeze({ id: "level-3", level: 3, grants: "pants_ice" }),
  Object.freeze({ id: "level-4", level: 4, grants: "aura_meteors" }),
  Object.freeze({ id: "level-5", level: 5, grants: "face_censored" }),
  Object.freeze({ id: "level-6", level: 6, grants: "aura_insane_levitate" }),
]);

const L = (o) => Object.freeze(o);

// Per-level presentation. `music` names spec 02 TRACKS only (validate 04:V7 / rules:29).
export const LEVELS = Object.freeze([
  L({
    n: 1, name: "The Easy Mountain", short: "Easy Mountain", icon: "⛰️", color: "#5fbf4a",
    blurb: "Normal rocks and little vines to swing on. A nice warm-up.",
    music: "plaza", reward: 50,
    lighting: L({ skyTop: "#5fb4ff", skyBottom: "#dff2ff", ambient: "#b8c9d9", ambientIntensity: 0.72,
      sunColor: "#fff4dc", sunIntensity: 1.05, sunDirection: [-0.5, -1, -0.3], fog: L({ color: "#d6ecff", near: 160, far: 520 }) }),
  }),
  L({
    n: 2, name: "The Pyramid", short: "Pyramid", icon: "🏜️", color: "#e0b35a",
    blurb: "Smaller jumps, and a foggy desert wind that tries to shove you off.",
    music: "cashflow", reward: 100,
    lighting: L({ skyTop: "#d9a35c", skyBottom: "#f6dfb4", ambient: "#e6cfa6", ambientIntensity: 0.8,
      sunColor: "#ffe2a8", sunIntensity: 1.0, sunDirection: [-0.3, -1, 0.4], fog: L({ color: "#e9cf9c", near: 60, far: 230 }) }),
  }),
  L({
    n: 3, name: "The Ice Mountain", short: "Ice Mountain", icon: "🧊", color: "#7fd8ff",
    blurb: "Every surface is slippery and the water below is freezing. Higher is harder.",
    music: "voidchill", reward: 200,
    lighting: L({ skyTop: "#7aa8d8", skyBottom: "#eaf6ff", ambient: "#c5dcf2", ambientIntensity: 0.85,
      sunColor: "#eef8ff", sunIntensity: 0.95, sunDirection: [0.4, -1, -0.2], fog: L({ color: "#dcecf8", near: 120, far: 420 }) }),
  }),
  L({
    n: 4, name: "The Volcano", short: "Volcano", icon: "🌋", color: "#ff5722",
    blurb: "Normal jumps — while meteors, lava and crashing rocks rain from the top.",
    music: "clash", reward: 300,
    lighting: L({ skyTop: "#2a0b08", skyBottom: "#b8401c", ambient: "#a0614c", ambientIntensity: 0.75,
      sunColor: "#ffb07a", sunIntensity: 0.9, sunDirection: [-0.2, -1, 0.5], fog: L({ color: "#6b2414", near: 110, far: 420 }) }),
  }),
  L({
    n: 5, name: "Mount Everest", short: "Everest", icon: "🏔️", color: "#e8f1ff",
    blurb: "Huge and slippery. Avalanches, speeding skiers, and Everest Bones on top.",
    music: "ascent", bossMusic: "pighide_frenzy", reward: 600,
    lighting: L({ skyTop: "#3d6fb3", skyBottom: "#f2f7ff", ambient: "#cdd9ea", ambientIntensity: 0.85,
      sunColor: "#ffffff", sunIntensity: 1.1, sunDirection: [-0.6, -1, -0.2], fog: L({ color: "#e6eef9", near: 160, far: 600 }) }),
  }),
  L({
    n: 6, name: "The Unbelievable Mountain", short: "Unbelievable", icon: "🌀", color: "#b04dff",
    blurb: "Lava walls, falling whales, black holes, speed and jump pads. Not Possible is where it STARTS.",
    music: "pump", reward: 1000,
    lighting: L({ skyTop: "#090418", skyBottom: "#3a1460", ambient: "#8a74b8", ambientIntensity: 0.8,
      sunColor: "#e6c8ff", sunIntensity: 0.9, sunDirection: [0.3, -1, -0.4], fog: L({ color: "#1d0b38", near: 150, far: 560 }) }),
  }),
]);

export const HUB_MUSIC = "chill";

// The base camp's lighting, restored on the way home. rules:29 checks it equals
// place.json's own `lighting`, so the two cannot drift.
export const HUB_LIGHTING = L({ skyTop: "#3a4f8a", skyBottom: "#f6c29a", ambient: "#c9b9b0", ambientIntensity: 0.75,
  sunColor: "#ffd9b0", sunIntensity: 1, sunDirection: [-0.4, -1, 0.5], fog: L({ color: "#e8b99a", near: 200, far: 520 }) });
export const HUB_SPAWN = Object.freeze([0, 0.25, -10]);
export const PORTAL_RING = 28;   // the portals stand on this radius around the campfire

// Hazard tuning. Every telegraph is ≥ 0.9 s (rules:29 checks it): nothing in this Place
// kills you without warning first.
export const HAZ = Object.freeze({
  WIND: Object.freeze({ calm: 1.5, max: 9, calmS: 2.6, warnS: 1.1, gustS: 2.2 }),
  METEOR: Object.freeze({ telegraphS: 1.3, radius: 3.2, every: [2.3, 1.1], pool: 6 }),
  BLOCK: Object.freeze({ telegraphS: 1.2, radius: 2.6, every: [5.5, 3.0], pool: 4, shards: 24 }),
  AVALANCHE: Object.freeze({ lanes: 4, halfW: 7, speed: 46, every: 11, warnS: 1.6, thick: 5 }),
  SKIER: Object.freeze({ lanes: 3, speed: 70, radius: 2.2, every: 4.5, warnS: 1.0 }),
  WHALE: Object.freeze({ telegraphS: 1.6, radius: 5.5, every: [6, 3.5], pool: 3, dropH: 70 }),
  BLACKHOLE: Object.freeze({ openS: 4.2, closedS: 1.4, touchR: 2.7 }),
  LAVAWALL: Object.freeze({ amp: 12, period: 3.6, width: 6, height: 11, thick: 0.9, corridor: 2.5 }),
  LAVAPAD: Object.freeze({ onS: 1.0, offS: 1.6 }),
});

// The boss. HP is "stamina": every survived attack drains it, and a reflected snowball
// drains a big chunk. Three phases; the player has HEARTS hearts per phase attempt.
export const BOSS = Object.freeze({
  NAME: "Everest Bones",
  STAMINA: 300,
  PHASES: Object.freeze([
    Object.freeze({ at: 300, name: "warming up", attacks: ["bonewall", "bonerain", "snowballs"] }),
    Object.freeze({ at: 200, name: "getting serious", attacks: ["blasters", "slam", "bonewall", "snowballs"] }),
    Object.freeze({ at: 100, name: "the bad time", attacks: ["blasters", "slam", "bonerain", "bonewall", "snowballs", "combo"] }),
  ]),
  SURVIVE_DMG: 25,     // stamina drained by outlasting one attack
  REFLECT_DMG: 12,     // per snowball sent back into him
  HEARTS: 5,
  IFRAMES: 1.0,
  REFLECT_R: 4.2,
  ARENA_R: 28,
  TELEGRAPH_MIN: 0.9,
});
