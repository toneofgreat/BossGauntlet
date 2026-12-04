// arena-data.js - the ARENA build palette, the protected zones and the SEED map (ARENA.md A11.1, A11.2, B1).
// PURE: no THREE, no DOM, no imports. Read by arena-map.js (validation, merge), arena-pieces.js (looks, heights,
// effects), arena-build.js (palette, rules), arena-world.js (the zones) and the node tests.
//
// TYPE INDEX = POSITION IN `TYPES`, FOREVER. A saved piece is [id, type, x, y, z, r, u]; a new type is APPENDED,
// never inserted, and no type is ever removed (an old record must keep meaning the same thing).
//
// Units: the piece RECORD stores x, y, z in DECIMETRES (ints); everything in this file's tables is METRES.
// Angles: a piece's r is 0..7 (45 deg steps); r = 0 faces +Z, the yaw is r * PI / 4 (toward +X), like the player.
// Sectors: the 45 deg wedge around the centre, s = floor(atan2(x, z) / (PI / 4)) with the angle measured from +Z
// toward +X, 0..2PI. s0 = N..NE, s1 = NE..E, s2 = E..SE, s3 = SE..S, s4 = S..SW, s5 = SW..W, s6 = W..NW, s7 = NW..N.
//
// THE PILLOW PIT, seed layout from above (+Z = north is UP, +X = east is RIGHT; 1 char ~ 2.5 m; r 40 fence):
//
//                         .  .  .  .  .  .  .  .
//                   .        s7   [THRONE]   s0      .
//               .     g  f  s       (0,30)     s  f  g     .
//            .                 P(-9,16)    P(9,16)            .
//          .   o  t  b                                    B=bell  .
//         .  p  o  t  g   s6           ~~~~~             M  #  #   .
//        .  o  p  ==path==  P(-18,0)  ~POOL~  P(18,0)  J  #lava~    .
//        .  t  o  b  t    s5           ~~~~~            ##  ==  r   .
//         .  o  p  b  f                                  s1 | s2   .
//          .  WOODS (x -38..-22)                   WOBBLE RUN       .
//            .                 P(-9,-16)   P(9,-16)    (24,-8)..(33,14)
//               .     g  f  s   [TRAINING CORNER]   s  f  g     .
//                   .        s4      (0,-30)      s3        .
//                         .  .  .  .  .  .  .  .
//   o oak, p pine, t tall grass, b bush/boulder, f flowers, g grass, s stone, # cushion blocks / planks,
//   J jump pad, M moving platform, r ramp, P spawn pad (r 3, SAFE), ~ water.
//
// Wobble Run (s1 / s2, south to north): ramp -> 3 cushion blocks stepping up -> 2 planks -> checkpoint flag ->
// jump pad onto a pillar -> moving platform -> a block -> the top platform (4 m) with the FINISH BELL. Side loop:
// a speed pad into a lava strip with a block path over it, and a spinner by the start.

export const BUILD_R = 40;            // the build circle (metres); the fence ring is beyond it
export const MAX_PIECES = 400;        // the whole map
export const SECTOR_PIECES = 60;      // per sector record
export const SECTOR_TOMBS = 40;       // per sector record (oldest beyond dropped, by COUNT only)
export const SECTOR_BYTES = 3900;     // a sector record is kept at or under this (kv limit 4000)
export const SECTORS = 8;
export const Y_MAX = 120;             // decimetres (12 m)

// effects (pieces.effectAt)
export const FX_NONE = 0, FX_JUMP = 1, FX_SPEED = 2, FX_LAVA = 3, FX_FLAG = 4, FX_BELL = 5, FX_HOOP = 6, FX_TALLGRASS = 7;

// One entry per type. w / d / h in metres (footprint along local X / Z, visual height); rad: footprint circle
// radius for round pieces (0 = a box); stand: the height a walker stands on, relative to the piece's base (0 = not
// standable; the heightfield takes the highest top); slope: a ramp rising toward local +Z; col: a circle collider
// radius (trunks, bushes, bell, spinner posts); walk: allowed in a spawn pad's 6 m band (walk-over, harmless);
// fx: effect; tris: the triangle budget of one piece; cap: map-wide limit; shadow: casts shadows;
// plural: the word for the cap message ("No more trees - 30 is the most").
export const TYPES = [
  /* 0 */ { id: "grass", name: "Grass Patch", cat: "nature", w: 2, d: 2, h: 0.2, rad: 0, stand: 0.2, col: 0, walk: true, fx: 0, tris: 48, cap: 100, shadow: false, plural: "grass patches" },
  /* 1 */ { id: "tallgrass", name: "Tall Grass", cat: "nature", w: 2, d: 2, h: 0.9, rad: 0, stand: 0, col: 0, walk: true, fx: FX_TALLGRASS, tris: 96, cap: 60, shadow: false, plural: "tall grass" },
  /* 2 */ { id: "flowers", name: "Flowers", cat: "nature", w: 1.5, d: 1.5, h: 0.3, rad: 0, stand: 0.08, col: 0, walk: true, fx: 0, tris: 72, cap: 50, shadow: false, plural: "flowers" },
  /* 3 */ { id: "bush", name: "Bush", cat: "nature", w: 1.6, d: 1.6, h: 0.9, rad: 0.8, stand: 0, col: 0.7, walk: false, fx: 0, tris: 140, cap: 30, shadow: false, plural: "bushes" },
  /* 4 */ { id: "oak", name: "Oak Tree", cat: "nature", w: 0.7, d: 0.7, h: 5, rad: 0.35, stand: 0, col: 0.35, walk: false, fx: 0, tris: 260, cap: 30, shadow: true, plural: "trees", crown: 2.2 },
  /* 5 */ { id: "pine", name: "Pine Tree", cat: "nature", w: 0.6, d: 0.6, h: 6, rad: 0.3, stand: 0, col: 0.3, walk: false, fx: 0, tris: 180, cap: 30, shadow: true, plural: "trees", crown: 1.6 },
  /* 6 */ { id: "stone", name: "Stone", cat: "nature", w: 0.9, d: 0.9, h: 0.5, rad: 0, stand: 0.5, col: 0, walk: false, fx: 0, tris: 60, cap: 50, shadow: false, plural: "stones" },
  /* 7 */ { id: "boulder", name: "Boulder", cat: "nature", w: 2.2, d: 2.2, h: 1.6, rad: 1.1, stand: 1.6, col: 0, walk: false, fx: 0, tris: 180, cap: 25, shadow: true, plural: "boulders" },
  /* 8 */ { id: "wall", name: "Stone Wall", cat: "nature", w: 3, d: 0.6, h: 1.2, rad: 0, stand: 1.2, col: 0, walk: false, fx: 0, tris: 60, cap: 40, shadow: true, plural: "walls" },
  /* 9 */ { id: "path", name: "Stone Path", cat: "nature", w: 2, d: 2, h: 0.05, rad: 0, stand: 0.05, col: 0, walk: true, fx: 0, tris: 24, cap: 60, shadow: false, plural: "path stones" },
  /* 10 */ { id: "block", name: "Cushion Block", cat: "obby", w: 1, d: 1, h: 1, rad: 0, stand: 1, col: 0, walk: false, fx: 0, tris: 44, cap: 100, shadow: true, plural: "blocks" },
  /* 11 */ { id: "plank", name: "Plank", cat: "obby", w: 3, d: 1, h: 0.3, rad: 0, stand: 0.3, col: 0, walk: false, fx: 0, tris: 12, cap: 60, shadow: false, plural: "planks" },
  /* 12 */ { id: "pillar", name: "Pillar", cat: "obby", w: 1, d: 1, h: 2, rad: 0.5, stand: 2, col: 0, walk: false, fx: 0, tris: 48, cap: 30, shadow: false, plural: "pillars" },
  /* 13 */ { id: "ramp", name: "Ramp", cat: "obby", w: 2, d: 2, h: 1, rad: 0, stand: 1, slope: true, col: 0, walk: false, fx: 0, tris: 8, cap: 30, shadow: false, plural: "ramps" },
  /* 14 */ { id: "jump", name: "Jump Pad", cat: "obby", w: 1.6, d: 1.6, h: 0.15, rad: 0.8, stand: 0.15, col: 0, walk: false, fx: FX_JUMP, tris: 64, cap: 15, shadow: false, plural: "jump pads" },
  /* 15 */ { id: "speed", name: "Speed Pad", cat: "obby", w: 1.5, d: 2, h: 0.05, rad: 0, stand: 0.05, col: 0, walk: false, fx: FX_SPEED, tris: 24, cap: 15, shadow: false, plural: "speed pads" },
  /* 16 */ { id: "spinner", name: "Spinner", cat: "obby", w: 3, d: 3, h: 0.6, rad: 1.5, stand: 0, col: 0.2, walk: false, fx: 0, tris: 60, cap: 10, shadow: false, plural: "spinners" },
  /* 17 */ { id: "lava", name: "Lava Strip", cat: "obby", w: 2, d: 2, h: 0.05, rad: 0, stand: 0.05, col: 0, walk: false, fx: FX_LAVA, tris: 8, cap: 25, shadow: false, plural: "lava strips" },
  /* 18 */ { id: "mover", name: "Moving Platform", cat: "obby", w: 2, d: 2, h: 0.3, rad: 0, stand: 0.3, col: 0, walk: false, fx: 0, tris: 12, cap: 10, shadow: false, plural: "moving platforms", mover: true },
  /* 19 */ { id: "flag", name: "Checkpoint Flag", cat: "obby", w: 0.6, d: 0.6, h: 1.6, rad: 0.3, stand: 0, col: 0, walk: false, fx: FX_FLAG, tris: 110, cap: 10, shadow: false, plural: "flags" },
  /* 20 */ { id: "bell", name: "Finish Bell", cat: "obby", w: 0.6, d: 0.6, h: 1.8, rad: 0.3, stand: 0, col: 0.4, walk: false, fx: FX_BELL, tris: 180, cap: 6, shadow: false, plural: "bells" },
  /* 21 */ { id: "hoop", name: "Hoop", cat: "obby", w: 2.6, d: 0.3, h: 2.6, rad: 0, stand: 0, col: 0, walk: false, fx: FX_HOOP, tris: 192, cap: 10, shadow: false, plural: "hoops" },
];
export const TYPE_COUNT = TYPES.length;
export const TYPE_INDEX = Object.freeze(Object.fromEntries(TYPES.map((t, i) => [t.id, i])));
// half-extent of a piece's footprint as a circle (protected-zone tests use it, so no piece pokes into a zone)
export function footRad(type) {
  const t = TYPES[type];
  if (!t) return 0;
  return t.rad > 0 ? t.rad : Math.hypot(t.w, t.d) / 2;
}

// the palette (A13.9): categories in tab order, each a list of type indices (1-9 pick the cards of the open one)
export const CATS = [
  { id: "nature", label: "NATURE", types: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] },
  { id: "obby", label: "OBBY", types: [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21] },
  { id: "tools", label: "TOOLS", types: [] },
];

// ---- fixed things of THE PILLOW PIT (Part B1); arena-world.js draws them, the rules here protect them ----
const D2R = Math.PI / 180;
export const SPAWN_PADS = [30, 90, 150, 210, 270, 330].map((a) => ({ x: +(18 * Math.sin(a * D2R)).toFixed(3), z: +(18 * Math.cos(a * D2R)).toFixed(3), r: 3 }));
export const POOL = { x: 0, z: 0, r: 7 };                 // the water (the protected zone is r 8)
export const THRONE = { x: 0, z: 30, r: 4 };
export const TRAINING = { x: 0, z: -30, r: 3 };
// where the three training dummies stand (arena-world.js uses these; each is protected r 3)
export const DUMMY_SPOTS = [{ x: -2.4, z: -29.4 }, { x: 0, z: -30.4 }, { x: 2.4, z: -29.4 }];   // = arena-world.js ARENA_LAYOUT.dummies
export const SPAWN_BAND = 6;                                // only walk-over pieces this close to a pad centre
// the protected zones: no piece may be placed in, or deleted from, these circles (with the piece's footprint)
export const PROTECT = [
  ...SPAWN_PADS.map((p) => ({ x: p.x, z: p.z, r: 3, k: "pad" })),
  { x: 0, z: 0, r: 8, k: "pool" },
  { x: THRONE.x, z: THRONE.z, r: 4, k: "throne" },
  ...DUMMY_SPOTS.map((p) => ({ x: p.x, z: p.z, r: 3, k: "dummy" })),
];

export function sectorOf(x, z) {                            // works for metres or decimetres alike
  let a = Math.atan2(x, z);
  if (a < 0) a += Math.PI * 2;
  const s = Math.floor(a / (Math.PI / 4));
  return s >= 8 ? 7 : s < 0 ? 0 : s;
}

// the placement / validation rule, the SAME on every client (x, z in metres). -> "" when fine, else a reason key:
// "out" (outside the build circle), "pad" | "pool" | "throne" | "dummy" (a protected zone), "spawn" (a hazard /
// blocker in a spawn pad's 6 m band)
export function zoneRule(type, x, z) {
  const t = TYPES[type];
  if (!t) return "out";
  if (Math.hypot(x, z) > BUILD_R) return "out";
  const fr = footRad(type);
  for (let i = 0; i < PROTECT.length; i++) {
    const p = PROTECT[i];
    if (Math.hypot(x - p.x, z - p.z) < p.r + fr) return p.k;
  }
  if (!t.walk) {
    for (let i = 0; i < SPAWN_PADS.length; i++) {
      const p = SPAWN_PADS[i];
      if (Math.hypot(x - p.x, z - p.z) < SPAWN_BAND + fr) return "spawn";
    }
  }
  return "";
}

// ---- the SEED map (u 0, ids "s0001"...). [typeId, x m, y m, z m, r] ----
const RAW = [
  // E: the Wobble Run (s1 / s2)
  ["ramp", 24, 0, -10.5, 0], ["block", 24, 0, -8, 0], ["block", 25, 0.5, -6, 0], ["block", 26, 1, -4, 0],
  ["plank", 26, 1.7, -1.5, 2], ["plank", 26, 1.7, 2.5, 2], ["flag", 24.5, 0, 5.5, 0],
  ["jump", 27, 0, 6.5, 0], ["pillar", 27, 0, 9, 0], ["mover", 29.5, 1.7, 10.5, 0], ["block", 31.5, 2.2, 11, 0],
  ["block", 32, 3, 13, 0], ["block", 33, 3, 13, 0], ["block", 32, 3, 14, 0], ["block", 33, 3, 14, 0],
  ["pillar", 32.5, 0, 13.5, 0], ["pillar", 32.5, 2, 13.5, 0], ["bell", 33, 4, 14, 0],
  ["spinner", 28.5, 0, -6.5, 0], ["speed", 29.5, 0, -4.5, 0],
  ["lava", 29.5, 0, -2, 0], ["lava", 29.5, 0, 0, 0], ["lava", 29.5, 0, 2, 0],
  ["block", 29.5, 0, -1.5, 0], ["block", 29.5, 0, 0.5, 0], ["block", 29.5, 0, 2.5, 0],
  ["hoop", 26, 1.5, 0.5, 0], ["grass", 22.5, 0, -4, 0], ["grass", 22.5, 0, 4.5, 0], ["flowers", 23, 0, 9, 0],
  ["stone", 30.5, 0, 6, 1], ["grass", 26.5, 0, -12, 0], ["flowers", 31, 0, -9, 0], ["stone", 34, 0, 9, 3],
  // W: Hide & Sneak Woods (s5 / s6)
  ["oak", -28, 0, -6, 0], ["oak", -33, 0, 2, 1], ["oak", -27, 0, 7, 2], ["oak", -35, 0, -10, 3],
  ["oak", -30, 0, 12, 4], ["oak", -24.5, 0, -12, 5], ["oak", -36, 0, 8, 6], ["oak", -31, 0, -2, 7],
  ["pine", -25, 0, 3, 0], ["pine", -34, 0, -4.5, 1], ["pine", -29, 0, -11, 2], ["pine", -37.5, 0, 0, 3],
  ["pine", -25.5, 0, 13, 4], ["pine", -32, 0, 6, 5],
  ["tallgrass", -27, 0, -2, 0], ["tallgrass", -29, 0, 4, 1], ["tallgrass", -23, 0, -6, 0], ["tallgrass", -31, 0, 9, 1],
  ["tallgrass", -26, 0, -9, 0], ["tallgrass", -33, 0, -8, 1], ["tallgrass", -28, 0, 10, 0], ["tallgrass", -22.5, 0, 8, 1],
  ["tallgrass", -37, 0, 4, 0], ["tallgrass", -30, 0, 0.5, 1],
  ["grass", -24, 0, 0, 0], ["grass", -27, 0, 10.5, 0], ["grass", -36, 0, -3, 0], ["grass", -30, 0, -8, 0],
  ["grass", -25, 0, -4, 0], ["grass", -33, 0, 11, 0], ["grass", -29, 0, -14, 0], ["grass", -37, 0, -6, 0],
  ["bush", -23, 0, 10.5, 0], ["bush", -33.5, 0, 13.5, 1], ["bush", -26, 0, -15, 2], ["bush", -36.5, 0, -12.5, 3],
  ["boulder", -24, 0, 6, 0], ["boulder", -32.5, 0, -13, 2], ["boulder", -35, 0, 4.5, 5],
  ["path", -22.5, 0, -1, 0], ["path", -24.5, 0, -1.5, 0], ["path", -26.5, 0, -0.5, 1], ["path", -28.5, 0, 1.5, 0],
  ["path", -30.5, 0, 3, 1], ["path", -32.5, 0, 4, 0],
  ["flowers", -23, 0, -9.5, 0], ["flowers", -27, 0, -12.5, 1], ["flowers", -31, 0, 14, 0], ["flowers", -36, 0, 11, 1],
  ["flowers", -25.5, 0, 9, 0], ["flowers", -38, 0, -2, 1],
  // sprinkles: s0 (N..NE), s7 (NW..N), s3 (SE..S), s4 (S..SW)
  ["grass", 4, 0, 24, 0], ["stone", 12, 0, 26, 2], ["flowers", 17, 0, 22, 0], ["grass", 6, 0, 36, 0], ["stone", 14, 0, 33, 5], ["flowers", 22, 0, 28, 1],
  ["grass", -4, 0, 24, 0], ["stone", -12, 0, 26, 1], ["flowers", -17, 0, 22, 0], ["grass", -6, 0, 36, 0], ["stone", -14, 0, 33, 3], ["flowers", -22, 0, 28, 1],
  ["grass", 5, 0, -24, 0], ["stone", 12, 0, -26, 2], ["flowers", 17, 0, -22, 0], ["grass", 7, 0, -36, 0], ["stone", 14, 0, -33, 6], ["flowers", 22, 0, -28, 1],
  ["grass", -5, 0, -24, 0], ["stone", -12, 0, -26, 4], ["flowers", -17, 0, -22, 0], ["grass", -7, 0, -36, 0], ["stone", -14, 0, -33, 7], ["flowers", -22, 0, -28, 1],
];
// SEED[s] = the seed records of sector s ([id, type, x, y, z, r, 0], decimetres)
export const SEED = (() => {
  const out = [[], [], [], [], [], [], [], []];
  RAW.forEach((e, i) => {
    const type = TYPE_INDEX[e[0]];
    const rec = ["s" + String(i + 1).padStart(4, "0"), type, Math.round(e[1] * 10), Math.round(e[2] * 10), Math.round(e[3] * 10), e[4], 0];
    out[sectorOf(rec[2], rec[4])].push(rec);
  });
  return out;
})();
export const SEED_COUNT = SEED.reduce((n, s) => n + s.length, 0);
