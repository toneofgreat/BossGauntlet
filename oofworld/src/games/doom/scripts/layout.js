// src/games/doom/scripts/layout.js — the six mountains as pure data. buildLevel(n) is
// deterministic (seeded), has no DOM and no ctx, and is what both the Place (world.js
// turns it into parts and meshes) and validate's rules:29 (which proves every hop is
// makeable with the engine's own physics) consume.
//
// A level is a CORE (the mountain itself: stacked tiers, widest at the bottom, so it can
// never overhang a ledge) and a PATH spiralling up it. Each path node says how you get
// onto it from the one before: a jump, a vine swing, a speed-pad jump, a jump-pad launch,
// or a black-hole warp.

import { PHYS, LEVEL_SPACING, HAZ, BOSS, maxGap, apexOf } from "./config.js";
import { SWING } from "./swing.js";

export function mulberry32(seed) {
  let a = seed | 0;
  return function next() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const lerp = (a, b, f) => a + (b - a) * f;
const clamp01 = (f) => Math.max(0, Math.min(1, f));

// Edge distance from a node's centre along unit (ux, uz): a cylinder is its radius, a
// square block is the ray-to-box distance (the trollobby 21:T2 formula).
export function edgeDist(p, ux, uz) {
  if (p.shape === "cyl") return p.r;
  const ax = Math.abs(ux), az = Math.abs(uz);
  return Math.min(ax < 1e-9 ? Infinity : p.r / ax, az < 1e-9 ? Infinity : p.r / az);
}

// Horizontal edge-to-edge gap and top-to-top rise from a to b.
export function hop(a, b) {
  const dx = b.x - a.x, dz = b.z - a.z;
  const d = Math.hypot(dx, dz);
  if (d < 1e-9) return { gap: 0, rise: b.top - a.top, ux: 1, uz: 0 };
  const ux = dx / d, uz = dz / d;
  return { gap: Math.max(0, d - edgeDist(a, ux, uz) - edgeDist(b, ux, uz)), rise: b.top - a.top, ux, uz };
}

// ---- the six profiles -----------------------------------------------------------------
// `core`: shape, base and top wall radius (half-width for the pyramid), expected height,
// tier height. `hops(rng)` returns the path recipe, one row per node after the start.

const P = (o) => Object.freeze(o);

function ramp(count, f0, f1, fn) {
  const out = [];
  for (let i = 0; i < count; i++) out.push(fn(lerp(f0, f1, count > 1 ? i / (count - 1) : 0), i));
  return out;
}

function standard(rng, o) {
  // o: { count, gap:[a,b], rise:[a,b], r:[a,b], cpEvery, kind, vines:Set, vineGap:[a,b] }
  return ramp(o.count, 0, 1, (f, i) => {
    if (o.vines && o.vines.has(i)) {
      return { link: "vine", gap: lerp(o.vineGap[0], o.vineGap[1], f) + rng() * 0.8, rise: rng() * 0.8, r: Math.max(3.4, lerp(o.r[0], o.r[1], f)), kind: o.kind };
    }
    return {
      link: "jump",
      gap: lerp(o.gap[0], o.gap[1], f) * (0.92 + rng() * 0.08),
      rise: lerp(o.rise[0], o.rise[1], f) * (0.75 + rng() * 0.25),
      r: lerp(o.r[0], o.r[1], f) * (0.95 + rng() * 0.05),
      kind: o.kind,
    };
  });
}

export const PROFILES = Object.freeze([
  P({
    n: 1, seed: 101,
    core: P({ shape: "cone", baseR: 54, topR: 9, H: 96, tierH: 12, embed: 0.8, look: "grass" }),
    start: P({ r: 9 }), cpEvery: 7, summitR: 6, ground: "grass",
    hops: (rng) => standard(rng, {
      count: 42, gap: [2.4, 4.4], rise: [1.4, 2.5], r: [3.0, 2.3], kind: "rock",
      vines: new Set([5, 12, 19, 26, 32, 38]), vineGap: [12, 14.5],
    }),
  }),
  P({
    n: 2, seed: 202,
    core: P({ shape: "pyramid", baseR: 50, topR: 6, H: 104, tierH: 9, embed: 0.6, look: "sand" }),
    start: P({ r: 8 }), cpEvery: 8, summitR: 5, ground: "sand", blocks: true,
    hops: (rng) => standard(rng, {
      count: 48, gap: [2.0, 3.8], rise: [1.6, 2.5], r: [2.0, 1.4], kind: "sand",
    }),
  }),
  P({
    n: 3, seed: 303,
    core: P({ shape: "cone", baseR: 48, topR: 8, H: 112, tierH: 12, embed: 0.8, look: "ice" }),
    start: P({ r: 8 }), cpEvery: 7, summitR: 6, ground: "water",
    traction: [0.14, 0.05],
    hops: (rng) => standard(rng, {
      count: 46, gap: [3.0, 5.4], rise: [1.0, 2.4], r: [3.0, 1.7], kind: "ice",
    }),
  }),
  P({
    n: 4, seed: 404,
    core: P({ shape: "volcano", baseR: 58, topR: 18, H: 110, tierH: 12, embed: 0.8, look: "basalt" }),
    start: P({ r: 8 }), cpEvery: 7, summitR: 6, ground: "lava",
    hops: (rng) => standard(rng, {
      count: 46, gap: [3.0, 5.4], rise: [1.5, 2.8], r: [2.8, 2.1], kind: "basalt",
    }),
  }),
  P({
    n: 5, seed: 505,
    core: P({ shape: "cone", baseR: 136, topR: 31, H: 246, tierH: 14, embed: 0.8, look: "snow" }),
    start: P({ r: 10 }), cpEvery: 8, summitR: BOSS.ARENA_R, arena: true, ground: "snow",
    traction: [0.12, 0.045],
    hops: (rng) => standard(rng, {
      count: 96, gap: [3.0, 6.0], rise: [1.9, 3.3], r: [3.0, 1.6], kind: "snow",
    }),
  }),
  P({
    n: 6, seed: 606,
    core: P({ shape: "spire", baseR: 110, topR: 18, H: 250, tierH: 14, embed: -16, look: "crystal" }),
    start: P({ r: 9 }), cpEvery: 6, summitR: 6, ground: "void",
    hops: (rng) => unbelievable(rng),
  }),
]);

// Level 6's recipe, section by section. Every number is checked by rules:29 against
// maxGap() with the pad that launches it, so "harder" here only ever means closer to the
// edge of what the engine can do, never past it.
export const L6 = Object.freeze({
  SPEED_A: 30,       // first speed pads
  SPEED_B: 40,       // the 500x section's pads
  BOUNCE_A: 85,      // jump pads (apex 18.4)
  BOUNCE_B: 100,     // apex 25.5
});

function unbelievable(rng) {
  const out = [];
  const add = (o) => out.push(o);
  // S1 — BIG platforms, SMALL gaps, lava walls sweeping across.
  for (let i = 0; i < 14; i++) {
    const f = i / 13;
    add({ link: "jump", gap: lerp(1.6, 5.2, f), rise: lerp(1.2, 2.4, f) * (0.8 + rng() * 0.2), r: lerp(4.2, 2.4, f), kind: "crystal",
      lavaWall: i === 4 || i === 8 || i === 12, section: 1 });
  }
  // S2 — Not Possible: the obby's top tier, every hop maximal, 1.4 rocks, flat or down.
  for (let i = 0; i < 12; i++) {
    add({ link: "jump", gap: 8.3 + rng() * 0.3, rise: i % 3 === 2 ? -0.6 : 0, r: 0.7, kind: "crystal", section: 2 });
  }
  // S3 — speed pads: every takeoff is a pad, gaps no walking jump could clear.
  for (let i = 0; i < 12; i++) {
    const f = i / 11;
    add({ link: i === 0 ? "jump" : "speed", gap: i === 0 ? 6 : lerp(10, 14.0, f), rise: i === 0 ? 0 : rng() * 0.8, r: lerp(0.8, 0.6, f), kind: "speed",
      pad: { speed: L6.SPEED_A }, lavaCover: i > 2 && i % 3 === 0, section: 3 });
  }
  // S4 — the first black-hole gate: unjumpable, you have to ride the hole.
  add({ link: "warp", gap: 34, rise: 22, r: 3.2, kind: "crystal", section: 4 });
  // S5 — jump pads: launch straight up 18 studs and steer onto the next.
  for (let i = 0; i < 12; i++) {
    const f = i / 11;
    add({ link: i === 0 ? "jump" : "bounce", gap: i === 0 ? 4 : lerp(6.0, 9.8, f), rise: i === 0 ? 0 : lerp(9, 14, f) * (0.9 + rng() * 0.1), r: lerp(1.0, 0.6, f), kind: "jump",
      pad: { power: L6.BOUNCE_A }, lavaCover: i > 1 && i % 4 === 1, lavaWall: i === 6, section: 5 });
  }
  // S6 — 500x: speed-40 and power-100 pads alternating, the smallest rocks, the longest
  // hops, lava walls, whales, and a black hole to the summit.
  for (let i = 0; i < 16; i++) {
    const f = i / 15;
    const speedHop = i % 2 === 0;
    add({
      link: i === 0 ? "jump" : (speedHop ? "speed" : "bounce"),
      gap: i === 0 ? 5 : (speedHop ? lerp(15.5, 18.3, f) : lerp(9.5, 12.2, f)),
      rise: i === 0 ? 0 : (speedHop ? rng() * 0.6 : lerp(12, 19, f)),
      r: lerp(0.55, 0.5, f),
      kind: "crystal",
      pad: speedHop ? { speed: L6.SPEED_B } : { power: L6.BOUNCE_B },
      lavaCover: i > 3 && i % 5 === 0, lavaWall: i === 5 || i === 11, section: 6,
    });
  }
  add({ link: "warp", gap: 30, rise: 16, r: 6, kind: "summit", section: 7 });
  return out;
}

// ---- placement ----------------------------------------------------------------------

function tierCount(core) {
  return Math.max(1, Math.ceil(core.H / core.tierH));
}

// Wall radius at height y: the radius of the tier that contains y (cake tiers).
export function wallR(core, y) {
  const k = Math.max(0, Math.min(tierCount(core) - 1, Math.floor(y / core.tierH)));
  return tierRadius(core, k);
}

export function tierRadius(core, k) {
  const f = clamp01(((k + 1) * core.tierH) / core.H);
  return lerp(core.baseR, core.topR, f);
}

// Node centre for angle th at height top (pyramid: on the square, normal-out).
function placeAt(core, th, top, r) {
  const w = wallR(core, top - 1);
  const off = r - core.embed;
  if (core.shape === "pyramid") {
    const c = Math.cos(th), s = Math.sin(th);
    const m = Math.max(Math.abs(c), Math.abs(s));
    const px = (c / m) * w, pz = (s / m) * w;
    const nx = Math.abs(c) >= Math.abs(s) ? Math.sign(c) : 0;
    const nz = nx === 0 ? Math.sign(s) : 0;
    return [px + nx * off, pz + nz * off];
  }
  return [Math.cos(th) * (w + off), Math.sin(th) * (w + off)];
}

function node(core, shapeKind, th, top, spec) {
  const [x, z] = placeAt(core, th, top, spec.r);
  return { x, z, top, r: spec.r, shape: shapeKind, th };
}

// The smallest angle step past `prev` whose node sits `gap` from it (binary search: the
// gap grows monotonically with the angle over the first half-turn).
function solveNext(core, shapeKind, prev, top, spec) {
  let lo = 0, hi = Math.PI;
  const at = (d) => node(core, shapeKind, prev.th + d, top, spec);
  if (hop(prev, at(hi)).gap < spec.gap) return at(hi);
  for (let i = 0; i < 48; i++) {
    const mid = (lo + hi) / 2;
    if (hop(prev, at(mid)).gap < spec.gap) lo = mid; else hi = mid;
  }
  return at(hi);
}

const NODE_H = 2;

export function levelOrigin(n) {
  return [n * LEVEL_SPACING, 0, 0];
}

// buildLevel(n) -> the whole level in LOCAL coordinates (origin at the mountain's axis,
// ground at y 0). world.js adds levelOrigin(n).
export function buildLevel(n) {
  const prof = PROFILES[n - 1];
  if (!prof) throw new Error("no level " + n);
  const rng = mulberry32(prof.seed);
  const recipe = prof.hops(rng);
  // The core is as tall as the path climbs, so the wall narrows to topR exactly at the
  // summit whatever the recipe's rises add up to.
  const core = { ...prof.core, H: recipe.reduce((s, x) => s + x.rise, 2) };
  const shapeKind = core.shape === "pyramid" ? "box" : "cyl";

  const nodes = [];
  // the start camp: a big flat rock at the foot of the mountain
  const sr = prof.start.r;
  const startR = core.baseR + sr + (core.embed < 0 ? -core.embed : 2);
  const start = { x: startR, z: 0, top: 2, r: sr, shape: shapeKind, th: 0, kind: "camp", link: "start", cp: 0, i: 0 };
  nodes.push(start);

  let cpIndex = 0;
  let sinceCp = 0;
  for (let i = 0; i < recipe.length; i++) {
    const spec = recipe[i];
    const prev = nodes[nodes.length - 1];
    sinceCp++;
    const isLast = i === recipe.length - 1;
    const nextLink = recipe[i + 1] ? recipe[i + 1].link : null;
    // A warp always lands on a checkpoint; otherwise every cpEvery hops, never on a jump
    // pad (a respawn there would launch you) and never under a lava wall.
    const makeCp = !isLast && (spec.link === "warp"
      || (sinceCp >= prof.cpEvery && spec.link !== "bounce" && nextLink !== "bounce" && !spec.lavaWall));
    const r = makeCp ? Math.max(spec.r, 2.6) : isLast && !prof.arena ? Math.max(spec.r, prof.summitR) : spec.r;
    const top = prev.top + spec.rise;
    let nd;
    if (isLast && prof.arena) {
      // Everest: the summit is the arena, centred on the mountain's axis. The core's top
      // radius sits just outside it, so the last ledge is a normal hop from its rim.
      nd = { x: 0, z: 0, top, r: prof.summitR, shape: "cyl", th: prev.th };
    } else {
      nd = solveNext(core, shapeKind, prev, top, { ...spec, r });
    }
    nd.kind = isLast ? "summit" : makeCp ? "cp" : spec.kind;
    nd.link = spec.link;
    nd.i = nodes.length;
    if (spec.section) nd.section = spec.section;
    if (makeCp) { cpIndex++; nd.cp = cpIndex; sinceCp = 0; }
    if (isLast) { cpIndex++; nd.cp = cpIndex; }
    // a pad belongs to the node you TAKE OFF from: the recipe's pad on hop i is carried
    // by node i (the landing of hop i, the takeoff of hop i+1) — see the recipe comment.
    const nextSpec = recipe[i + 1];
    if (nextSpec && (nextSpec.link === "speed" || nextSpec.link === "bounce")) {
      nd.pad = nextSpec.link === "speed" ? { speed: nextSpec.pad.speed } : { power: nextSpec.pad.power };
      nd.kind = nextSpec.link === "speed" ? "speed" : "jump";
      if (spec.lavaCover && !makeCp) nd.lavaCover = true;
    }
    if (spec.lavaWall) nd.lavaWall = true;
    nodes.push(nd);
  }

  // A checkpoint is never a JUMP pad, and the summit is never a pad at all.
  for (const nd of nodes) {
    if (nd.pad && nd.cp !== undefined && (nd.pad.power || nd.kind === "summit")) { delete nd.pad; delete nd.lavaCover; }
    if (nd.kind === "summit") { delete nd.pad; delete nd.lavaCover; }
  }

  const summit = nodes[nodes.length - 1];
  const coreTop = prof.arena ? summit.top - NODE_H : Math.min(core.H, summit.top - 3);
  const tiers = [];
  const tc = Math.max(1, Math.ceil(coreTop / core.tierH));
  for (let k = 0; k < tc; k++) {
    const y0 = k * core.tierH;
    const y1 = Math.min(coreTop, (k + 1) * core.tierH);
    if (y1 <= y0 + 0.5) break;
    tiers.push({ k, y0, y1, r: tierRadius(core, k) });
  }

  // vines: one per "vine" link, hung over the middle of the gap
  const vines = [];
  for (let i = 1; i < nodes.length; i++) {
    if (nodes[i].link !== "vine") continue;
    const a = nodes[i - 1], b = nodes[i];
    const h = hop(a, b);
    const ea = edgeDist(a, h.ux, h.uz), eb = edgeDist(b, h.ux, h.uz);
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    const midD = ea + (d - ea - eb) / 2;
    const length = 10;
    const bottom = Math.max(a.top, b.top) + SWING.HAND + 0.4;
    vines.push({
      i, from: i - 1, to: i, length,
      anchor: [a.x + h.ux * midD, bottom + length, a.z + h.uz * midD],
      u: [h.ux, 0, h.uz],
    });
  }

  // black-hole gates: three candidate spots around the takeoff node, one open at a time
  const gates = [];
  for (let i = 1; i < nodes.length; i++) {
    if (nodes[i].link !== "warp") continue;
    const a = nodes[i - 1], b = nodes[i];
    const h = hop(a, b);
    const px = -h.uz, pz = h.ux;
    const dist = a.r + 1.6;
    const spots = [
      [a.x + h.ux * dist, a.top + 2.6, a.z + h.uz * dist],
      [a.x + (h.ux * 0.5 + px * 0.87) * dist, a.top + 2.6, a.z + (h.uz * 0.5 + pz * 0.87) * dist],
      [a.x + (h.ux * 0.5 - px * 0.87) * dist, a.top + 2.6, a.z + (h.uz * 0.5 - pz * 0.87) * dist],
    ];
    gates.push({ i, from: i - 1, to: i, spots, target: [b.x, b.top + 0.1, b.z] });
  }

  // lava walls: a sheet sweeping across the hop INTO the flagged node
  const lavaWalls = [];
  for (let i = 1; i < nodes.length; i++) {
    if (!nodes[i].lavaWall) continue;
    const a = nodes[i - 1], b = nodes[i];
    const h = hop(a, b);
    lavaWalls.push({
      i, center: [(a.x + b.x) / 2, Math.max(a.top, b.top) + HAZ.LAVAWALL.height / 2 - 1.5, (a.z + b.z) / 2],
      perp: [-h.uz, 0, h.ux], along: [h.ux, 0, h.uz],
      amp: HAZ.LAVAWALL.amp, period: HAZ.LAVAWALL.period, phase: (i * 0.37) % 1,
    });
  }

  // checkpoints in order (index 0 = the camp)
  const checkpoints = nodes.filter((nd) => nd.cp !== undefined).sort((p, q) => p.cp - q.cp)
    .map((nd) => ({ cp: nd.cp, i: nd.i, feet: [nd.x, nd.top, nd.z] }));

  const traction = prof.traction
    ? nodes.map((nd) => lerp(prof.traction[0], prof.traction[1], clamp01(nd.top / summit.top)))
    : null;

  return {
    n, prof, core, tiers, coreTop, nodes, vines, gates, lavaWalls, checkpoints, traction,
    nodeH: NODE_H, summit, spawn: [start.x, start.top, start.z],
    ground: prof.ground,
  };
}

// Every collider part a level makes, in local coordinates. Used by world.js AND by
// rules:29's part budget, so the two can never disagree about the count.
export function partCount(level) {
  return level.nodes.length + level.tiers.length + 2; // + ground + catch
}

// rules:29 and the debug seam both want "what launches hop i": speed, jump power, and
// the traction at its takeoff node.
export function hopPhysics(level, i) {
  const a = level.nodes[i - 1];
  const b = level.nodes[i];
  const h = hop(a, b);
  const walk = a.pad && a.pad.speed ? a.pad.speed : PHYS.WALK;
  const jumpV = a.pad && a.pad.power ? a.pad.power : PHYS.JUMP_V;
  const traction = level.traction ? level.traction[i - 1] : 1;
  return { a, b, gap: h.gap, rise: h.rise, walk, jumpV, traction, reach: maxGap(Math.max(0, h.rise), walk, jumpV), apex: apexOf(jumpV) };
}
