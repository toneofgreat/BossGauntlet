// obby15.js - LEVEL 15 "THE FALL": the Far Lands obby world (LEVELS4.md B3). Shared key "obby15".
// The Far Lands seen for real: a violet-gold sky, a sea of slow clouds far below, broken islands far off, a pale ring
// of light on the horizon (the way out). The course runs along +Z through TEN sections, each starting on a 4 x 4 m
// checkpoint island. The world owns geometry, element state and visibility; the level owns the player-side
// mechanics (ropes, ladders, pads) and reads ropes / ladders / route from here.
//
// Rendering: all solid stone-glass pieces (tiles, beams, blocks, belts' bodies, pads, pillars, ledges, the goal) are
// ONE InstancedMesh; the hanging rock under each piece a second; belt tops, pad glyphs, ropes, ladders, shards and the
// release-trajectory dots one each. Shake / fall / dissolve run in the vertex / fragment shader from per-instance start
// times (aState), so nothing is rebuilt. Only the current section +- 1 is drawn (aState.z = 0 hides an instance).
// Walls (the blocks of section 2, the ladder pillars) are circle colliders: a wall in heightAt would lift the player
// through the engine's slope probes.
import { skyDome, lumpify, createMerger, mulberry, GLSL_NOISE } from "./kit3.js";

const PI = Math.PI, TAU = PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const VOID = -100;
export const OBBY_SECTIONS = 10;
// "fall behind you" delay per section (s)
const DELAY = [1.2, 1.0, 1.0, 0.9, 0.9, 0.8, 0.6, 0.6, 0.6, 0.4];
const SEC_NAME = ["EASY JUMPS", "AROUND BLOCKS", "ROPES", "CONVEYORS", "JUMP & SPEED BOOSTS", "FLASHING LIGHTS", "FALLING PARTS", "TIMED PARTS", "LADDER FLICKS", "THE END"];
// colours (base, rim glow)
const COL = {
  pad: [0x9fd8e8, 0x40f0ff], tile: [0xb9a8d8, 0xb070ff], beam: [0xa898c8, 0xb070ff], block: [0x7a6aa0, 0xd090ff],
  belt: [0x5a5470, 0xffa040], jump: [0x6ad08a, 0x40ff80], speed: [0xe8c850, 0xffe040], fall: [0xc8a0a0, 0xff7060],
  timed: [0x7ad8e8, 0x40e8ff], pillar: [0x8070a8, 0xc090ff], ledge: [0xb0a0d0, 0xb070ff], goal: [0xf0e6c8, 0xffe8a0],
  move: [0xa8b8e0, 0x80c0ff], deco: [0x8a7ab0, 0x9060e0],
};

export function createObby15(ctx) {
  const THREE = ctx.THREE;
  const R = mulberry(0x15fa11);
  const rr = (a, b) => a + (b - a) * R();
  const group = new THREE.Group(); group.name = "obby15";
  const U = { uTime: { value: 0 }, uDark: { value: 0 }, uFlash: { value: 0 }, uAssist: { value: 0 } };

  // =====================================================================================================
  // THE COURSE (data)
  // =====================================================================================================
  const EL = [];        // elements
  const SEC = [];       // sections
  const ROPES = [], LADDERS = [];
  for (let s = 0; s < OBBY_SECTIONS; s++) SEC.push({ i: s, name: SEC_NAME[s], els: [], route: [], ropes: [], ladders: [], pad: -1, minTop: 1e9, delay: DELAY[s], tries: 0 });
  let cx = 0, cy = 0, cz = 0; // cursor: centre x of the last piece, its top, its far edge (z)
  function add(o) {
    const e = Object.assign({
      i: EL.length, k: "tile", s: 0, x: 0, y: 0, z: 0, hx: 1.3, hz: 1.3, th: 0.7, yaw: 0, solid: true, crumble: true, root: true,
      ord: SEC[o.s].els.length, link: -1, cols: null,
      // dynamic
      st: 0, tShake: -1, tFall: -1, vis: 1, cx: 0, cz: 0, cyaw: 0, cc: 1, cs: 0, vx: 0, vz: 0, onNow: true, tOn: 0, hi: 0,
      // moving
      amp: 0, w: 0, ph: 0, ax: 1, az: 0,
      // timed
      per: 0, on: 0, t0: 0,
      // belt
      sp: 0, dx: 0, dz: 1, flip: 0, flipT: 0, warn: 0,
      spin: 0, boost: "",
    }, o);
    e.cx = e.x; e.cz = e.z; e.cyaw = e.yaw; e.cc = Math.cos(e.yaw); e.cs = Math.sin(e.yaw);
    EL.push(e);
    SEC[e.s].els.push(e.i);
    if (e.solid && e.k !== "block" && e.k !== "pillar" && e.k !== "deco") SEC[e.s].minTop = Math.min(SEC[e.s].minTop, e.y);
    return e;
  }
  function node(s, e, o) { const n = Object.assign({ x: e ? e.x : cx, y: e ? e.y : cy, z: e ? e.z : cz, el: e ? e.i : -1 }, o || {}); SEC[s].route.push(n); return n; }
  function pad(s, gap) {
    const z = cz + gap + 2;
    const e = add({ k: "pad", s, x: cx, y: cy, z, hx: 2, hz: 2, th: 1.0, crumble: false });
    SEC[s].pad = e.i;
    cz = z + 2;
    node(s, e, { pad: true });
    return e;
  }
  // a piece `gap` beyond the cursor, `dx` sideways, `dy` up; w x l
  function piece(s, k, gap, dx, dy, w, l, extra) {
    const z = cz + gap + l / 2;
    const e = add(Object.assign({ k, s, x: cx + dx, y: cy + dy, z, hx: w / 2, hz: l / 2 }, extra || {}));
    cx = e.x; cy = e.y; cz = z + l / 2;
    return e;
  }
  // two-to-four circles standing in for a box wall (the engine's collider list)
  function wallCols(e, x, z, hx, hz) {
    const cols = [];
    const r = Math.min(hx, hz);
    cols.push({ x, z, r: r * 0.98, on: false });
    const ox = hx - r * 0.55, oz = hz - r * 0.55, rr2 = r * 0.6;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) cols.push({ x: x + sx * ox, z: z + sz * oz, r: rr2, on: false });
    e.cols = cols;
    return cols;
  }

  // ---------------------------------------------------------------- 1 EASY JUMPS: 14 tiles 2.6 x 2.6, gaps 1.2-2.0, steps +-0.4
  const start = pad(0, 0);
  {
    const gaps = [1.2, 1.3, 1.4, 1.3, 1.5, 1.6, 1.5, 1.7, 1.6, 1.8, 1.9, 1.7, 2.0, 1.8];
    const dys = [0, 0.4, 0, -0.4, 0.4, 0.4, 0, -0.4, 0.4, 0, -0.4, 0.4, 0, 0];
    const dxs = [0, 0, 0, 0, 0, 0, 0, 1.4, -1.5, 1.6, -1.6, 1.5, -1.4, 0.8];
    for (let i = 0; i < 14; i++) { const e = piece(0, "tile", gaps[i], dxs[i], dys[i], 2.6, 2.6); node(0, e); }
  }
  // ---------------------------------------------------------------- 2 AROUND BLOCKS: 9 wraparounds L R L R ...
  pad(1, 1.6);
  {
    const sides = [-1, 1, -1, 1, 1, -1, 1, -1, 1];
    // the first beam
    let beam = piece(1, "beam", 1.2, 0, 0, 1.0, 3.4 + 1.6, { root: false });
    for (let k = 0; k < 9; k++) {
      const bw = k === 7 ? 1.8 : 1.6, side = sides[k];
      // the block stands on the far end of `beam`
      const bz = beam.z + beam.hz - bw / 2, by = beam.y;
      const blk = add({ k: "block", s: 1, x: beam.x, y: by + 2.4, z: bz, hx: bw / 2, hz: bw / 2, th: 2.4, solid: false, root: false, link: beam.i, spin: k === 8 ? 0.4 : 0 });
      wallCols(blk, beam.x, bz, bw / 2, bw / 2);
      if (k === 8) blk.cols = [{ x: beam.x, z: bz, r: bw * 0.66, on: false }]; // the spinning one: a round wall
      // route: on the beam in front of the block, round the corner (in the air), onto the next beam
      const front = bz - bw / 2;
      node(1, beam, { x: beam.x, z: front - 1.4 });
      node(1, null, { x: beam.x + side * (bw / 2 + 0.55), y: by, z: front + 0.1, air: true, el: -1 });
      const nx = beam.x + side * (bw / 2 + 0.75);
      const len = k === 8 ? 3.0 : 3.4 + 1.6;
      const nz0 = front + 0.3;
      const nb = add({ k: "beam", s: 1, x: nx, y: by + (k % 3 === 1 ? 0.3 : 0), z: nz0 + len / 2, hx: 0.5, hz: len / 2, root: false });
      node(1, nb, { z: Math.max(nb.z - nb.hz + 1.3, front + bw + 0.6) });
      beam = nb;
      cx = nb.x; cy = nb.y; cz = nb.z + nb.hz;
    }
    node(1, beam, { z: beam.z + beam.hz - 0.6 });
  }
  // ---------------------------------------------------------------- 3 ROPES: 6 ropes, len 4, anchors 5.5 m up; 4-6 onto MOVING tiles
  pad(2, 1.5);
  {
    const gaps = [5.0, 5.4, 6.0, 5.4, 6.2, 7.0];
    let from = piece(2, "tile", 1.4, 0, 0, 2.6, 2.6);
    node(2, from);
    for (let k = 0; k < 6; k++) {
      const edge = from.z + from.hz, ax = from.x, ay = from.y + 5.5, az = edge + 2.3;
      const rope = { i: ROPES.length, s: 2, k, x: ax, y: ay, z: az, len: 4, a: -0.12, w: 0, rest: -0.12, yaw: 0, indicator: k < 3, from: from.i, to: -1, grabbed: false };
      ROPES.push(rope); SEC[2].ropes.push(rope.i);
      // a floating anchor stone the rope hangs from
      add({ k: "deco", s: 2, x: ax, y: ay + 0.35, z: az, hx: 0.55, hz: 0.55, th: 0.5, solid: false, crumble: false, root: true });
      const moving = k >= 3;
      cz = edge;
      const to = piece(2, moving ? "move" : "tile", gaps[k], 0, k === 2 ? -0.4 : 0, moving ? 3.4 : 2.8, 3.0, moving ? { amp: 2.0, w: 0.75, ph: k * 1.7, ax: 1, az: 0 } : {});
      rope.to = to.i;
      node(2, null, { x: ax, y: from.y, z: az, rope: rope.i, el: -1, air: true });
      node(2, to, { z: to.z - 0.3 });
      from = to;
    }
  }
  // ---------------------------------------------------------------- 4 CONVEYORS: 8 belts 2.2 m wide, 6-10 m long
  pad(3, 1.6);
  {
    // [gap, dx, len, kind, speed]: "with" +3, "against" -2.4, "left"/"right" 1.8 sideways, "flip" every 2.0 s
    const B = [[1.3, 0, 8, "with", 3], [1.4, 0, 8, "against", -2.4], [1.3, 0.4, 7, "left", 1.8], [1.5, -0.3, 6, "with", 3],
      [1.4, 0, 8, "flip", 2.4], [1.3, 0.3, 7, "right", 1.8], [1.4, 0, 10, "against", -2.4], [1.5, 0, 6, "flip", 2.6]];
    B.forEach((b, k) => {
      const side = b[3] === "left" ? -1 : b[3] === "right" ? 1 : 0;
      const e = piece(3, "belt", b[0], b[1], k === 3 ? 0.3 : 0, 2.2, b[2], {
        sp: b[4], dx: side ? side : 0, dz: side ? 0 : 1, flip: b[3] === "flip" ? 2.0 : 0, flipT: k * 0.37, bk: b[3],
      });
      node(3, e, { z: e.z - e.hz + 1.2 });
      node(3, e, { z: e.z + e.hz - 0.9, belt: true });
    });
  }
  // ---------------------------------------------------------------- 5 JUMP & SPEED BOOSTS
  pad(4, 1.5);
  {
    // jump pad up to a ledge 3 m higher
    let t = piece(4, "tile", 1.4, 0, 0, 3, 3); node(4, t);
    let p = piece(4, "jump", 0, 0, 0, 1.8, 1.8, { boost: "jump", crumble: true }); node(4, p, { padJump: true });
    let l = piece(4, "ledge", 0.7, 0, 3.0, 3, 3); node(4, l, { air: false, afterPad: true });
    // speed pad, then a 5.0 m gap (landing 0.5 lower)
    p = piece(4, "speed", 0.4, 0, 0, 2.2, 3.0, { boost: "speed" }); node(4, p, { speed: true });
    l = piece(4, "tile", 5.0, 0, -0.5, 3, 3); node(4, l);
    // jump pad -> ledge
    p = piece(4, "jump", 0, 0.6, 0, 1.8, 1.8, { boost: "jump" }); node(4, p, { padJump: true });
    l = piece(4, "ledge", 0.8, 0, 3.0, 3, 3.4); node(4, l, { afterPad: true });
    // speed pad (5.4 m gap)
    p = piece(4, "speed", 0.4, 0, 0, 2.2, 3.0, { boost: "speed" }); node(4, p, { speed: true });
    l = piece(4, "tile", 5.4, -0.6, -0.5, 3, 3); node(4, l);
    // the combo: speed -> jump pad -> a long HIGH jump (the ledge starts 4.4 m out: only a boosted run gets there)
    p = piece(4, "speed", 0.9, 0, 0, 2.2, 3.0, { boost: "speed" }); node(4, p, { speed: true });
    p = piece(4, "jump", 0.0, 0, 0, 2.2, 1.8, { boost: "jump" }); node(4, p, { padJump: true });
    l = piece(4, "ledge", 3.6, 0, 3.0, 3.2, 3.6); node(4, l, { afterPad: true });
    // last: a speed pad onto a belt running against you
    p = piece(4, "speed", 0.4, 0, 0, 2.2, 3.0, { boost: "speed" }); node(4, p, { speed: true });
    l = piece(4, "belt", 4.6, 0, -0.5, 2.4, 8, { sp: -2.4, dx: 0, dz: 1, bk: "against" }); node(4, l, { z: l.z - l.hz + 1.4 }); node(4, l, { z: l.z + l.hz - 0.9, belt: true });
    t = piece(4, "tile", 1.3, 0, 0, 2.6, 2.6); node(4, t);
  }
  // ---------------------------------------------------------------- 6 FLASHING LIGHTS: 12 jumps in the dark (2 wraparounds)
  pad(5, 1.5);
  {
    const gaps = [1.8, 2.0, 1.9, 2.2, 2.0, 2.3, 2.1, 2.4, 2.0, 2.2];
    const dxs = [0, 1.2, -1.2, 0, 1.4, -1.4, 0.8, -0.8, 1.0, 0];
    const dys = [0, 0.3, 0, -0.3, 0.3, 0, 0, 0.3, -0.3, 0];
    for (let i = 0; i < 10; i++) {
      if (i === 4 || i === 8) {
        // a wraparound in the dark
        const beam = piece(5, "beam", gaps[i], 0, 0, 1.0, 4.6, { root: false });
        node(5, beam, { z: beam.z - beam.hz + 0.8 });
        const bw = 1.6, side = i === 4 ? 1 : -1, bz = beam.z + beam.hz - bw / 2, front = bz - bw / 2;
        const blk = add({ k: "block", s: 5, x: beam.x, y: beam.y + 2.4, z: bz, hx: bw / 2, hz: bw / 2, th: 2.4, solid: false, root: false, link: beam.i });
        wallCols(blk, beam.x, bz, bw / 2, bw / 2);
        node(5, beam, { z: front - 1.4 });
        node(5, null, { x: beam.x + side * (bw / 2 + 0.55), y: beam.y, z: front + 0.1, air: true, el: -1 });
        const nb = add({ k: "beam", s: 5, x: beam.x + side * (bw / 2 + 0.75), y: beam.y, z: front + 0.3 + 1.9, hx: 0.5, hz: 1.9, root: false });
        node(5, nb, { z: front + bw + 0.6 });
        cx = nb.x; cy = nb.y; cz = nb.z + nb.hz;
        continue;
      }
      const e = piece(5, "tile", gaps[i], dxs[i], dys[i], 2.4, 2.4); node(5, e);
    }
  }
  // ---------------------------------------------------------------- 7 FALLING PARTS: 10 tiles that fall 0.5 s after a touch; two forks
  pad(6, 1.5);
  {
    const gaps = [1.6, 1.8, 2.0, 1.7, 2.2, 1.9, 2.0, 2.4, 1.8, 2.1];
    const dxs = [0, 0.8, -0.8, 0, 0, 0.9, -0.9, 0, 0, 0];
    for (let i = 0; i < 10; i++) {
      let dx = dxs[i];
      if (i === 3 || i === 7) {
        // a fork: two tiles, the wrong one leads nowhere
        const good = i === 3 ? 1 : -1;
        const prevX = cx, prevY = cy, prevZ = cz;
        add({ k: "fall", s: 6, x: prevX - good * 1.9, y: prevY, z: prevZ + gaps[i] + 1.1, hx: 1.1, hz: 1.1, decoy: true });
        dx = good * 1.9;
      }
      const e = piece(6, "fall", gaps[i], dx, 0, 2.2, 2.2); node(6, e, { keepMoving: true });
    }
  }
  // ---------------------------------------------------------------- 8 TIMED PARTS: 12 tiles on a clock
  pad(7, 1.5);
  {
    const gaps = [1.4, 1.5, 1.6, 1.4, 1.7, 1.5, 1.6, 1.7, 1.3, 1.4, 1.3, 1.4];
    // B3: solid 1.4 s, gone 1.0 s; the last four 1.0 s on / 1.2 s off. The phase shift travels down the row like a
    // wave: each tile comes on (gap + tile) / 3.4 s after the one before, so whoever waits for the next tile to appear
    // and then goes at once lands on a solid one. Before the last four (their own, faster clock: a 2.2 s period)
    // a plain stone to stand on - two clocks side by side would drift and sometimes leave no way across. Those four
    // come on one HOP apart (0.9 s): no waiting there, a steady rhythm - jump as each one shimmers in.
    let t0 = 0;
    for (let i = 0; i < 12; i++) {
      const last4 = i >= 8, w = last4 ? 2.2 : 2.4;
      const per = last4 ? 2.2 : 2.4, on = last4 ? 1.0 : 1.4;
      if (i === 8) { const rest = piece(7, "tile", 1.4, 0, 0, 2.6, 2.6); node(7, rest); t0 = 0; }
      else if (i > 8) t0 += 0.9;
      else if (i > 0) t0 += (gaps[i] + w) / 3.4;
      const e = piece(7, "timed", gaps[i], i % 4 === 1 ? 0.7 : i % 4 === 3 ? -0.7 : 0, 0, w, w, { per, on, t0 });
      node(7, e, { timed: true });
    }
  }
  // ---------------------------------------------------------------- 9 LADDER FLICKS: 6 pillars (5 and 6 need two flicks)
  pad(8, 1.5);
  {
    const sides = [1, -1, 1, -1, 1, -1];
    let base = cy;
    let approach = piece(8, "tile", 1.4, 0, 0, 2.6, 2.6); node(8, approach);
    cz = approach.z + approach.hz;
    for (let k = 0; k < 6; k++) {
      const side = sides[k], double = k >= 4;
      // the pillar: its ladder face looks back down the course (-z)
      const px = cx, pzF = cz + 0.25, ph = 4.2;
      const pil = add({ k: "pillar", s: 8, x: px, y: base + ph, z: pzF + 0.8, hx: 0.8, hz: 0.8, th: ph + 0.4, solid: false, crumble: false, root: true });
      wallCols(pil, px, pzF + 0.8, 0.8, 0.8);
      const lad = { i: LADDERS.length, s: 8, k, x: px, z: pzF - 0.02, y0: base, y1: base + 3.2, face: 0, next: -1, side, arrow: k < 2, pillar: pil.i };
      LADDERS.push(lad); SEC[8].ladders.push(lad.i);
      node(8, null, { x: px, y: base, z: pzF - 0.3, ladder: lad.i, el: approach.i, flick: side });
      // B3: the ledge round the corner is a 1.2 - 1.8 m wide target (1.8 on the first two, 1.2 on the double flicks),
      // starting 0.3 m past the pillar's side
      const lhx = k < 2 ? 0.9 : k < 4 ? 0.75 : 0.6;
      let ledgeBaseX = px + side * (0.8 + 0.3 + lhx), ledgeY = base + 2.6 + 0.5;
      if (double) {
        // a thin pillar round the corner with a ladder on the same plane: grab it in mid-air, then flick again
        const qx = px + side * 2.35;
        const q = add({ k: "pillar", s: 8, x: qx, y: base + ph, z: pzF + 0.6, hx: 0.5, hz: 0.6, th: ph + 0.4, solid: false, crumble: false, root: true });
        wallCols(q, qx, pzF + 0.6, 0.5, 0.6);
        const lad2 = { i: LADDERS.length, s: 8, k: k + 0.5, x: qx, z: pzF - 0.02, y0: base, y1: base + 3.2, face: 0, next: -1, side, arrow: false, pillar: q.i };
        LADDERS.push(lad2); SEC[8].ladders.push(lad2.i);
        lad.next = lad2.i;
        node(8, null, { x: qx, y: base + 2.6, z: pzF - 0.3, ladder: lad2.i, el: -1, flick: side, air: true, midAir: true });
        ledgeBaseX = qx + side * (0.5 + 0.3 + lhx);
      }
      const ledge = add({ k: "ledge", s: 8, x: ledgeBaseX, y: ledgeY, z: pzF + 0.9, hx: lhx, hz: 2.3, crumble: true });
      node(8, ledge, { z: ledge.z - 0.6, afterFlick: true });
      cx = ledge.x; cy = ledge.y; cz = ledge.z + ledge.hz;
      base = ledgeY;
      approach = ledge;
    }
  }
  // ---------------------------------------------------------------- 10 THE END: one of everything, then the exit ring
  pad(9, 1.5);
  {
    // a rope
    let from = piece(9, "tile", 1.3, 0, 0, 2.6, 2.6); node(9, from);
    const edge = from.z + from.hz, ax = from.x, ay = from.y + 5.5, az = edge + 2.3;
    const rope = { i: ROPES.length, s: 9, k: 6, x: ax, y: ay, z: az, len: 4, a: -0.12, w: 0, rest: -0.12, yaw: 0, indicator: false, from: from.i, to: -1, grabbed: false };
    ROPES.push(rope); SEC[9].ropes.push(rope.i);
    add({ k: "deco", s: 9, x: ax, y: ay + 0.35, z: az, hx: 0.55, hz: 0.55, th: 0.5, solid: false, crumble: false });
    cz = edge;
    const to = piece(9, "tile", 5.6, 0, 0, 3, 3);
    rope.to = to.i;
    node(9, null, { x: ax, y: from.y, z: az, rope: rope.i, el: -1, air: true });
    node(9, to, { z: to.z - 0.3 });
    // a belt against you
    let e = piece(9, "belt", 1.3, 0, 0, 2.2, 6, { sp: -2.4, dx: 0, dz: 1, bk: "against" }); node(9, e, { z: e.z - e.hz + 1.2 }); node(9, e, { z: e.z + e.hz - 0.9, belt: true });
    // a speed pad over a gap
    e = piece(9, "speed", 1.2, 0, 0, 2.2, 3, { boost: "speed" }); node(9, e, { speed: true });
    e = piece(9, "tile", 5.0, 0, -0.5, 3, 3); node(9, e);
    // a timed pair
    // a timed pair on the hard clock (1.0 s on / 1.2 s off), one hop apart
    e = piece(9, "timed", 1.5, 0.6, 0, 2.2, 2.2, { per: 2.2, on: 1.0, t0: 0 }); node(9, e, { timed: true });
    e = piece(9, "timed", 1.4, -0.6, 0, 2.2, 2.2, { per: 2.2, on: 1.0, t0: 0.9 }); node(9, e, { timed: true });
    // a falling run
    for (let i = 0; i < 4; i++) { e = piece(9, "fall", 1.7 + i * 0.1, i % 2 ? 0.7 : -0.7, 0, 2.2, 2.2); node(9, e, { keepMoving: true }); }
    // the final ladder flick
    const base = cy, px = cx, pzF = cz + 1.6;
    const appr = piece(9, "tile", 1.6, 0, 0, 2.6, 2.6); node(9, appr);
    const pil = add({ k: "pillar", s: 9, x: px, y: base + 4.2, z: appr.z + appr.hz + 0.25 + 0.8, hx: 0.8, hz: 0.8, th: 4.6, solid: false, crumble: false });
    void pzF;
    const pz = appr.z + appr.hz + 0.25;
    wallCols(pil, px, pz + 0.8, 0.8, 0.8);
    const lad = { i: LADDERS.length, s: 9, k: 6, x: px, z: pz - 0.02, y0: base, y1: base + 3.2, face: 0, next: -1, side: 1, arrow: false, pillar: pil.i };
    LADDERS.push(lad); SEC[9].ladders.push(lad.i);
    node(9, null, { x: px, y: base, z: pz - 0.3, ladder: lad.i, el: appr.i, flick: 1 });
    const ledge = add({ k: "ledge", s: 9, x: px + 0.8 + 0.3 + 0.75, y: base + 3.1, z: pz + 0.9, hx: 0.75, hz: 2.3 });
    node(9, ledge, { z: ledge.z - 0.6, afterFlick: true });
    cx = ledge.x; cy = ledge.y; cz = ledge.z + ledge.hz;
    // the goal island
    const goal = piece(9, "goal", 1.4, -0.6, 0, 8, 8, { crumble: false, th: 1.6 });
    node(9, goal, { goal: true });
  }
  const GOAL = EL[EL.length - 1];
  const EXIT = { x: GOAL.x, y: GOAL.y, z: GOAL.z + 1.8 };
  // per-section kill height: 6 m under the lowest walkable top
  for (const S of SEC) S.killY = S.minTop - 6;
  const pts = SEC.map((S) => { const p = EL[S.pad]; return { x: p.x, y: p.y, z: p.z - 0.8, yaw: 0 }; });

  // =====================================================================================================
  // MESHES
  // =====================================================================================================
  const N = EL.length;
  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e3 = new THREE.Euler(), v3 = new THREE.Vector3(), s3 = new THREE.Vector3(), zero = new THREE.Matrix4().makeScale(0, 0, 0);
  // ---- the solids: a rounded box (unit cube, top face at y = 0.5)
  function roundedBox(seg, r) {
    const g = new THREE.BoxGeometry(1, 1, 1, seg, seg, seg), p = g.attributes.position, v = new THREE.Vector3(), c = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      c.set(clamp(v.x, -0.5 + r, 0.5 - r), clamp(v.y, -0.5 + r, 0.5 - r), clamp(v.z, -0.5 + r, 0.5 - r));
      v.sub(c); const l = v.length(); if (l > 1e-6) v.multiplyScalar(r / l); v.add(c);
      p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    return g;
  }
  const boxGeo = roundedBox(2, 0.07);
  const aState = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); // shakeStart, fallStart, vis, hi
  const aCol = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3);
  const aGlow = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3);
  aState.setUsage(THREE.DynamicDrawUsage); aCol.setUsage(THREE.DynamicDrawUsage);
  boxGeo.setAttribute("aState", aState); boxGeo.setAttribute("aCol", aCol); boxGeo.setAttribute("aGlow", aGlow);
  const VS_HEAD = `#include <common>
    attribute vec4 aState; attribute vec3 aCol; attribute vec3 aGlow;
    uniform float uTime;
    varying vec3 vCol; varying vec3 vGlowC; varying float vFade; varying float vHi; varying vec3 vLoc; varying vec3 vScl; varying float vTopN; varying vec3 vWP;`;
  const VS_BEGIN = `#include <begin_vertex>
    vec3 offW = vec3(0.0);
    {
      float vis = aState.z;
      if (vis <= 0.001) transformed = vec3(0.0, -9999.0, 0.0);
      float ts = uTime - aState.x, tf = uTime - aState.y;
      bool falling = aState.y > 0.0 && tf > 0.0;
      if (aState.x > 0.0 && ts > 0.0 && !falling) { float k = min(1.0, ts * 5.0); offW.x = sin(uTime * 61.0) * 0.045 * k; offW.z = cos(uTime * 47.0) * 0.04 * k; offW.y = sin(uTime * 37.0) * 0.015 * k; }
      if (falling) { offW.y = -7.0 * tf * tf - 0.6 * tf; offW.x = sin(aState.y * 13.0) * tf * 0.5; offW.z = cos(aState.y * 7.0) * tf * 0.4; }
      vFade = falling ? clamp(tf / 1.4, 0.0, 1.0) : 0.0;
      vFade = max(vFade, 1.0 - vis);
      vHi = aState.w;
      vCol = aCol; vGlowC = aGlow; vLoc = position;
      #ifdef USE_INSTANCING
        vScl = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        vWP = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz + offW;
      #else
        vScl = vec3(1.0); vWP = (modelMatrix * vec4(transformed, 1.0)).xyz + offW;
      #endif
      vTopN = normal.y;
    }`;
  const VS_PROJ = `#include <project_vertex>
    mvPosition.xyz += mat3(viewMatrix) * offW;
    gl_Position = projectionMatrix * mvPosition;`;
  const solidMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0.08 });
  solidMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.uTime; sh.uniforms.uDark = U.uDark; sh.uniforms.uFlash = U.uFlash;
    sh.vertexShader = sh.vertexShader.replace("#include <common>", VS_HEAD).replace("#include <begin_vertex>", VS_BEGIN).replace("#include <project_vertex>", VS_PROJ);
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>
      uniform float uTime, uDark, uFlash;
      varying vec3 vCol; varying vec3 vGlowC; varying float vFade; varying float vHi; varying vec3 vLoc; varying vec3 vScl; varying float vTopN; varying vec3 vWP;
      ${GLSL_NOISE}`)
      .replace("vec4 diffuseColor = vec4( diffuse, opacity );", `
      if (vFade > 0.0) { float dn = k3h(floor(vWP.xz * 7.0) + floor(vWP.y * 7.0) * 13.1); if (dn < vFade) discard; }
      vec3 e3 = (0.5 - abs(vLoc)) * vScl;
      float mn = min(e3.x, min(e3.y, e3.z)), mx = max(e3.x, max(e3.y, e3.z)), mid = e3.x + e3.y + e3.z - mn - mx;
      float rim = 1.0 - smoothstep(0.015, 0.11, mid);
      float top = smoothstep(0.6, 0.9, vTopN);
      // stone on top (worn, with fine cracks), violet glass on the sides (darker downwards)
      float n1 = k3f(vWP.xz * 1.7), cell = k3cell(vWP.xz * 1.3);
      vec3 stone = vCol * (0.78 + 0.3 * n1) * (0.86 + 0.14 * smoothstep(0.02, 0.12, cell));
      float depth = clamp((0.5 - vLoc.y) * vScl.y, 0.0, 3.0);
      vec3 glass = mix(vCol * 0.62, vec3(0.22, 0.14, 0.36), clamp(depth * 0.45, 0.0, 0.85)) * (0.85 + 0.25 * k3n(vWP.xy * 3.0 + vWP.zy * 2.0));
      vec3 base = mix(glass, stone, top);
      base *= 1.0 - 0.92 * uDark;
      vec4 diffuseColor = vec4( base, opacity );`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
      {
        float hiP = vHi * (0.7 + 0.3 * sin(uTime * 4.0));
        float g = mix(0.38 + 0.55 * hiP, 0.12 + 0.13 * vHi, uDark);
        totalEmissiveRadiance += vGlowC * rim * g;
        totalEmissiveRadiance += vGlowC * (1.0 - top) * 0.06 * (1.0 - uDark) * (0.6 + 0.4 * sin(vWP.y * 3.0 - uTime * 1.3));
        totalEmissiveRadiance += vCol * uFlash * uDark * (0.55 + 0.45 * top) + vec3(0.55, 0.45, 0.9) * uFlash * uDark * rim;
        totalEmissiveRadiance += vGlowC * vFade * 0.8;
      }`);
  };
  solidMat.customProgramCacheKey = () => "obby15solid";
  const depthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depthMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.uTime;
    sh.vertexShader = sh.vertexShader.replace("#include <common>", VS_HEAD).replace("#include <begin_vertex>", VS_BEGIN).replace("#include <project_vertex>", VS_PROJ);
  };
  depthMat.customProgramCacheKey = () => "obby15solidD";
  const solids = new THREE.InstancedMesh(boxGeo, solidMat, N);
  solids.name = "obbySolids"; solids.castShadow = true; solids.receiveShadow = true; solids.customDepthMaterial = depthMat; solids.frustumCulled = false;
  group.add(solids);
  // ---- the hanging rock under each piece (shares aState / aCol / aGlow)
  const rootGeo = lumpify(THREE, new THREE.ConeGeometry(0.5, 1, 7, 2).rotateX(PI).translate(0, -0.5, 0), 0.06, 3.1, 7);
  rootGeo.setAttribute("aState", aState); rootGeo.setAttribute("aCol", aCol); rootGeo.setAttribute("aGlow", aGlow);
  const roots = new THREE.InstancedMesh(rootGeo, solidMat, N);
  roots.name = "obbyRoots"; roots.castShadow = false; roots.receiveShadow = false; roots.frustumCulled = false;
  group.add(roots);
  const tcol = new THREE.Color();
  function writeSolid(e) {
    const isPill = e.k === "pillar", isBlock = e.k === "block";
    const h = e.th;
    e3.set(0, e.cyaw, 0); q4.setFromEuler(e3);
    // a piece's top is at e.y; blocks / pillars stand up to their top
    m4.compose(v3.set(e.cx, e.y - h / 2, e.cz), q4, s3.set(e.hx * 2, h, e.hz * 2));
    solids.setMatrixAt(e.i, m4);
    if (e.root && !isBlock) {
      const d = isPill ? 2.2 : clamp((e.hx + e.hz) * 0.9, 1.2, 5);
      m4.compose(v3.set(e.cx, e.y - h + 0.05, e.cz), q4, s3.set(e.hx * 1.7, d, e.hz * 1.7));
      roots.setMatrixAt(e.i, m4);
    } else roots.setMatrixAt(e.i, zero);
  }
  for (const e of EL) {
    writeSolid(e);
    const c = COL[e.k] || COL.tile;
    tcol.set(c[0]); if (e.decoy) tcol.offsetHSL(0, 0, 0); aCol.setXYZ(e.i, tcol.r, tcol.g, tcol.b);
    tcol.set(c[1]); aGlow.setXYZ(e.i, tcol.r, tcol.g, tcol.b);
    aState.setXYZW(e.i, -1, -1, 1, 0);
  }
  // ---- belt tops: scrolling chevrons
  const BELTS = EL.filter((e) => e.k === "belt");
  const beltGeo = new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2);
  const aBelt = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, BELTS.length) * 4), 4); // speed (local +z), length, warn, vis
  aBelt.setUsage(THREE.DynamicDrawUsage);
  beltGeo.setAttribute("aBelt", aBelt);
  const beltMat = new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uDark: U.uDark, fogColor: { value: new THREE.Color() }, fogNear: { value: 1 }, fogFar: { value: 1000 } },
    fog: true,
    vertexShader: `attribute vec4 aBelt; varying vec2 vUv; varying vec4 vB; varying float vSide;
      #include <fog_pars_vertex>
      void main(){ vUv = uv; vB = aBelt; vec3 p = position; if (aBelt.w < 0.5) p = vec3(0.0, -9999.0, 0.0);
        vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mvPosition;
        vSide = length(instanceMatrix[0].xyz);
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform float uTime, uDark; varying vec2 vUv; varying vec4 vB; varying float vSide;
      #include <fog_pars_fragment>
      void main(){
        float along = (vUv.y - 0.5) * vB.y, across = (vUv.x - 0.5) * vSide;
        float sp = vB.x, dirS = sp >= 0.0 ? 1.0 : -1.0;
        float v = along * dirS - uTime * abs(sp) - abs(across) * 0.7;
        float ch = smoothstep(0.42, 0.5, fract(v / 0.9)) * (1.0 - smoothstep(0.62, 0.7, fract(v / 0.9)));
        float edge = smoothstep(0.42, 0.48, abs(vUv.x - 0.5));
        vec3 rub = vec3(0.13, 0.12, 0.16) * (0.85 + 0.15 * sin(along * 40.0 - uTime * sp * 40.0));
        vec3 arrow = sp >= 0.0 ? vec3(1.0, 0.62, 0.18) : vec3(1.0, 0.3, 0.22);
        float warn = vB.z * (0.5 + 0.5 * sin(uTime * 40.0));
        arrow = mix(arrow, vec3(1.0, 1.0, 0.85), warn);
        vec3 c = mix(rub, arrow, ch * (1.0 - edge) * 0.95) + vec3(0.9, 0.55, 0.2) * edge * 0.5;
        c *= 1.0 - 0.9 * uDark;
        gl_FragColor = vec4(c, 1.0);
        #include <fog_fragment>
      }`,
  });
  const beltTops = new THREE.InstancedMesh(beltGeo, beltMat, Math.max(1, BELTS.length));
  beltTops.name = "obbyBelts"; beltTops.frustumCulled = false; beltTops.receiveShadow = false;
  BELTS.forEach((e, j) => {
    e.bj = j;
    // the plane's local +z runs along the belt's length: sideways belts are turned by 90 degrees
    const side = e.dx !== 0, yaw = side ? (e.dx > 0 ? PI / 2 : -PI / 2) : 0;
    e3.set(0, yaw, 0); q4.setFromEuler(e3);
    m4.compose(v3.set(e.x, e.y + 0.012, e.z), q4, side ? s3.set(e.hz * 2 - 0.1, 1, e.hx * 2 - 0.1) : s3.set(e.hx * 2 - 0.1, 1, e.hz * 2 - 0.1));
    beltTops.setMatrixAt(j, m4);
    aBelt.setXYZW(j, side ? Math.abs(e.sp) : e.sp, side ? e.hx * 2 : e.hz * 2, 0, 1);
  });
  group.add(beltTops);
  // ---- pad glyphs: checkpoint rings, jump arrows, speed chevrons, the goal rune
  const GLY = EL.filter((e) => e.k === "pad" || e.k === "jump" || e.k === "speed" || e.k === "goal");
  const glyGeo = new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2);
  const aGly = new THREE.InstancedBufferAttribute(new Float32Array(GLY.length * 4), 4); // kind, vis, lit, -
  aGly.setUsage(THREE.DynamicDrawUsage);
  glyGeo.setAttribute("aGly", aGly);
  const glyMat = new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uDark: U.uDark }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec4 aGly; varying vec2 vUv; varying vec4 vG; void main(){ vUv = uv; vG = aGly; vec3 p = position; if (aGly.y < 0.5) p = vec3(0.0, -9999.0, 0.0);
      gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0); }`,
    fragmentShader: `uniform float uTime, uDark; varying vec2 vUv; varying vec4 vG;
      void main(){ vec2 p = vUv - 0.5; float r = length(p) * 2.0; float k = vG.x; vec3 c = vec3(0.0); float a = 0.0;
        if (k < 0.5) { // checkpoint: two rings + a slow sweep
          float ring = smoothstep(0.06, 0.0, abs(r - 0.78)) + 0.6 * smoothstep(0.04, 0.0, abs(r - 0.6));
          float sw = smoothstep(0.75, 1.0, fract(atan(p.y, p.x) / 6.2832 - uTime * 0.25)) * smoothstep(0.85, 0.4, r);
          c = mix(vec3(0.25, 0.95, 1.0), vec3(1.0, 0.95, 0.6), vG.z); a = ring * 0.8 + sw * 0.35;
        } else if (k < 1.5) { // jump pad: rising arrows
          float y = fract(vUv.y * 2.0 - uTime * 1.4); float ar = smoothstep(0.1, 0.0, abs(abs(p.x) * 1.2 - (y - 0.3)));
          c = vec3(0.3, 1.0, 0.5); a = ar * smoothstep(0.5, 0.42, abs(p.x)) + 0.25 * smoothstep(0.1, 0.0, abs(r - 0.9));
        } else if (k < 2.5) { // speed pad: chevrons streaming forward
          float y = fract(vUv.y * 2.5 + uTime * 2.6); float ch = smoothstep(0.09, 0.0, abs(y - 0.5 - abs(p.x) * 0.9));
          c = vec3(1.0, 0.85, 0.2); a = ch * smoothstep(0.5, 0.4, abs(p.x));
        } else { // the goal: a big soft rune circle
          float ring = smoothstep(0.03, 0.0, abs(r - 0.82)) + smoothstep(0.02, 0.0, abs(r - 0.7)) * 0.7;
          float star = smoothstep(0.03, 0.0, abs(sin(atan(p.y, p.x) * 3.0 + uTime * 0.3) * r - 0.0)) * step(r, 0.7) * 0.4;
          c = vec3(1.0, 0.92, 0.7); a = ring + star;
        }
        gl_FragColor = vec4(c * a * (1.0 + 0.6 * uDark), 1.0); }`,
  });
  const glyphs = new THREE.InstancedMesh(glyGeo, glyMat, Math.max(1, GLY.length));
  glyphs.name = "obbyGlyphs"; glyphs.frustumCulled = false; glyphs.renderOrder = 2;
  GLY.forEach((e, j) => {
    e.gj = j;
    const s = e.k === "pad" ? 3.6 : e.k === "goal" ? 7 : Math.min(e.hx, e.hz) * 2 - 0.2;
    m4.compose(v3.set(e.x, e.y + 0.02, e.z), q4.identity(), e.k === "speed" ? s3.set(e.hx * 2 - 0.3, 1, e.hz * 2 - 0.3) : s3.set(s, 1, s));
    glyphs.setMatrixAt(j, m4);
    aGly.setXYZW(j, e.k === "pad" ? 0 : e.k === "jump" ? 1 : e.k === "speed" ? 2 : 3, 1, 0, 0);
  });
  group.add(glyphs);
  // ---- ropes (cylinder hanging from y = 0 down to -1; scaled by the length; a knot at the top and the bottom)
  const ropeTex = (() => {
    const cv = document.createElement("canvas"); cv.width = 32; cv.height = 128; const g = cv.getContext("2d");
    g.fillStyle = "#8a6a44"; g.fillRect(0, 0, 32, 128);
    for (let i = -8; i < 24; i++) { g.strokeStyle = i % 2 ? "#5e4428" : "#b08c5c"; g.lineWidth = 3; g.beginPath(); g.moveTo(0, i * 8); g.lineTo(32, i * 8 + 14); g.stroke(); }
    const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, 10); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const ropeMg = createMerger(THREE, []);
  ropeMg.add(new THREE.CylinderGeometry(0.045, 0.045, 1, 7, 1, true).translate(0, -0.5, 0), null, 0xffffff);
  const ropeGeo = ropeMg.build();
  { const uv = new Float32Array(ropeGeo.attributes.position.count * 2); const p = ropeGeo.attributes.position; for (let i = 0; i < p.count; i++) { uv[i * 2] = Math.atan2(p.getZ(i), p.getX(i)) / TAU + 0.5; uv[i * 2 + 1] = -p.getY(i); } ropeGeo.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); }
  const ropeMat = new THREE.MeshStandardMaterial({ map: ropeTex, roughness: 0.9, vertexColors: true });
  const ropes = new THREE.InstancedMesh(ropeGeo, ropeMat, Math.max(1, ROPES.length));
  ropes.name = "obbyRopes"; ropes.castShadow = true; ropes.frustumCulled = false;
  group.add(ropes);
  const knots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.11, 8, 6).scale(1, 1.4, 1), new THREE.MeshStandardMaterial({ color: 0x7a5a38, roughness: 0.9 }), Math.max(1, ROPES.length));
  knots.name = "obbyKnots"; knots.frustumCulled = false;
  group.add(knots);
  // ---- ladders (3.2 m: two rails, nine rungs; local: climbing face toward -z, rungs across x)
  const ladMg = createMerger(THREE, []);
  { const mm = new THREE.Matrix4();
    for (const sx of [-0.33, 0.33]) ladMg.add(new THREE.BoxGeometry(0.07, 3.3, 0.07), mm.makeTranslation(sx, 1.62, 0), 0x6a5a8a);
    for (let r = 0; r < 9; r++) ladMg.add(new THREE.CylinderGeometry(0.03, 0.03, 0.66, 6).rotateZ(PI / 2), mm.makeTranslation(0, 0.25 + r * 0.36, 0), 0xc8b070);
    for (const sx of [-0.33, 0.33]) ladMg.add(new THREE.SphereGeometry(0.06, 6, 4), mm.makeTranslation(sx, 3.28, 0), 0xffd890); }
  const ladders = new THREE.InstancedMesh(ladMg.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.25, emissive: 0x201030 }), Math.max(1, LADDERS.length));
  ladders.name = "obbyLadders"; ladders.castShadow = true; ladders.frustumCulled = false;
  LADDERS.forEach((l, j) => { m4.compose(v3.set(l.x, l.y0, l.z - 0.08), q4.identity(), s3.set(1, 1, 1)); ladders.setMatrixAt(j, m4); });
  group.add(ladders);
  // ---- shards (pooled): bits that burst off a crumbling piece
  const NSH = 240;
  const shardGeo = new THREE.TetrahedronGeometry(0.16, 0);
  const shards = new THREE.InstancedMesh(shardGeo, new THREE.MeshStandardMaterial({ color: 0xa894d0, roughness: 0.5, emissive: 0x2a1450, flatShading: true }), NSH);
  shards.name = "obbyShards"; shards.frustumCulled = false;
  const shP = new Float32Array(NSH * 3), shV = new Float32Array(NSH * 3), shR = new Float32Array(NSH * 2), shL = new Float32Array(NSH);
  for (let i = 0; i < NSH; i++) shards.setMatrixAt(i, zero);
  let shCursor = 0, shLive = 0;
  group.add(shards);
  // ---- trajectory dots (the release indicator of ropes 1-3)
  const NT = 16;
  const traj = new THREE.InstancedMesh(new THREE.SphereGeometry(0.07, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false, fog: false }), NT);
  traj.name = "obbyTraj"; traj.frustumCulled = false; traj.visible = false;
  for (let i = 0; i < NT; i++) { traj.setMatrixAt(i, zero); traj.setColorAt(i, tcol.set(0xffffff)); }
  group.add(traj);
  // ---- the ghost arrow (flick direction on the first ladders)
  const arrowShape = new THREE.Shape();
  arrowShape.moveTo(0, 0.12); arrowShape.lineTo(0.55, 0.12); arrowShape.lineTo(0.55, 0.3); arrowShape.lineTo(0.95, 0); arrowShape.lineTo(0.55, -0.3); arrowShape.lineTo(0.55, -0.12); arrowShape.lineTo(0, -0.12); arrowShape.closePath();
  const arrow = new THREE.Mesh(new THREE.ShapeGeometry(arrowShape), new THREE.MeshBasicMaterial({ color: 0x9ef4ff, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  arrow.name = "flickArrow"; arrow.visible = false;
  group.add(arrow);
  // ---- the exit ring on the goal island, and its disc
  const ringU = { uTime: U.uTime, uK: { value: 1 } };
  const exitRing = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.16, 12, 72), new THREE.MeshBasicMaterial({ color: 0xfff2c8, fog: false }));
  exitRing.position.set(EXIT.x, EXIT.y + 2.9, EXIT.z); exitRing.name = "exitRing";
  const exitDisc = new THREE.Mesh(new THREE.CircleGeometry(2.5, 48), new THREE.ShaderMaterial({
    uniforms: ringU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
    fragmentShader: `uniform float uTime, uK; varying vec2 vUv; ${GLSL_NOISE}
      void main(){ vec2 p = vUv * 2.0 - 1.0; float r = length(p), a = atan(p.y, p.x);
        float sw = k3f(vec2(a * 2.0 - r * 5.0 + uTime * 1.6, r * 2.0 - uTime * 0.5));
        vec3 c = mix(vec3(1.0, 0.85, 0.55), vec3(1.0), sw * (1.0 - r)) * ((1.0 - r) * (0.55 + 0.6 * sw) + smoothstep(0.8, 1.0, r) * 0.5);
        gl_FragColor = vec4(c * uK, 1.0); }`,
  }));
  exitDisc.position.copy(exitRing.position); exitDisc.name = "exitDisc";
  group.add(exitRing, exitDisc);
  // ---- the horizon ring (the way out, seen from everywhere)
  const horizon = new THREE.Mesh(new THREE.TorusGeometry(120, 2.2, 8, 96), new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uDark: U.uDark }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    vertexShader: "varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
    fragmentShader: "uniform float uTime, uDark; varying vec3 vP; void main(){ float a = atan(vP.y, vP.x); float k = 0.65 + 0.35 * sin(a * 5.0 + uTime * 0.4); gl_FragColor = vec4(vec3(1.0, 0.93, 0.78) * k * (1.0 - 0.75 * uDark), 1.0); }",
  }));
  horizon.position.set(GOAL.x, GOAL.y + 60, GOAL.z + 520); horizon.name = "horizonRing"; horizon.renderOrder = -8;
  group.add(horizon);
  // ---- the sky
  const sky = skyDome(THREE, { top: 0x2a1a5a, horizon: 0xffc98a, bottom: 0x5a3a8a, glowCol: 0xffb070, glowDir: [0.2, 0.18, 1], glowK: 1.2, uTime: U.uTime, clouds: 0.25, cloudCol: 0xffd8ec, stars: 0.45 });
  sky.mesh.scale.setScalar(2); sky.mesh.name = "obbySky";
  {
    // darkness for section 6: one more uniform on the dome
    const m = sky.mesh.material;
    m.uniforms.uDark = U.uDark;
    m.fragmentShader = m.fragmentShader.replace("gl_FragColor = vec4(col, 1.0);", "col *= 1.0 - 0.93 * uDark; gl_FragColor = vec4(col, 1.0);").replace("uniform vec3 uTop", "uniform float uDark; uniform vec3 uTop");
  }
  group.add(sky.mesh);
  // ---- the sea of clouds far below
  const cloudMat = new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uDark: U.uDark }, transparent: true, depthWrite: false, fog: false,
    vertexShader: "varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }",
    fragmentShader: `uniform float uTime, uDark; varying vec3 vW; ${GLSL_NOISE}
      void main(){ vec2 p = vW.xz * 0.012 + vec2(uTime * 0.006, uTime * 0.01);
        // domain-warped (value noise alone shows its square cells at a grazing angle)
        mat2 rot = mat2(0.8, -0.6, 0.6, 0.8);
        vec2 q = vec2(k3f(p * 0.7 + 1.3), k3f(rot * p * 0.7 + 5.1));
        float c = k3f(rot * (p + q * 1.7)) * 1.15;
        float d = length(vW.xz - cameraPosition.xz);
        vec3 lo = vec3(0.38, 0.26, 0.6), hi = vec3(1.0, 0.82, 0.86);
        vec3 col = mix(lo, hi, smoothstep(0.35, 0.85, c));
        col = mix(col, vec3(1.0, 0.78, 0.55), smoothstep(250.0, 900.0, d) * 0.6);
        col *= 1.0 - 0.9 * uDark;
        float a = smoothstep(1400.0, 600.0, d) * (0.75 + 0.25 * smoothstep(0.3, 0.7, c));
        gl_FragColor = vec4(col, a); }`,
  });
  const clouds = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000, 1, 1).rotateX(-PI / 2), cloudMat);
  clouds.position.y = -110; clouds.name = "cloudSea"; clouds.frustumCulled = false; clouds.renderOrder = -5;
  group.add(clouds);
  // ---- broken islands far off
  const islMg = createMerger(THREE, []);
  { const mm = new THREE.Matrix4();
    islMg.add(lumpify(THREE, new THREE.ConeGeometry(1, 1.6, 10, 5).rotateX(PI).translate(0, -0.8, 0), 0.12, 2.2, 3), mm.identity(), 0x5a4a7a);
    islMg.add(lumpify(THREE, new THREE.CylinderGeometry(1.05, 1.0, 0.22, 12, 1), 0.05, 3, 4), mm.makeTranslation(0, 0.05, 0), 0x8aa070);
    islMg.add(lumpify(THREE, new THREE.ConeGeometry(0.18, 0.7, 6), 0.03, 4, 9), mm.makeTranslation(0.3, 0.5, 0.1), 0x4a6a40);
    islMg.add(lumpify(THREE, new THREE.ConeGeometry(0.14, 0.5, 6), 0.03, 4, 10), mm.makeTranslation(-0.35, 0.4, -0.2), 0x4a6a40); }
  const NISL = 22;
  const isles = new THREE.InstancedMesh(islMg.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true }), NISL);
  isles.name = "farIslands"; isles.frustumCulled = false;
  const ZEND = GOAL.z;
  for (let i = 0; i < NISL; i++) {
    const side = i % 2 ? 1 : -1, z = rr(-80, ZEND + 200), x = side * rr(55, 260), y = rr(-45, 8), s = rr(6, 24);
    m4.compose(v3.set(x, y, z), q4.setFromEuler(e3.set(rr(-0.1, 0.1), rr(0, TAU), rr(-0.1, 0.1))), s3.set(s, s * rr(0.8, 1.3), s));
    isles.setMatrixAt(i, m4);
  }
  group.add(isles);

  // =====================================================================================================
  // STATE + PHYSICS
  // =====================================================================================================
  let section = 0, lo = 0, hi = 1, time = 0, standing = -1, lastStand = -1, dark = 0, assist = 0;
  let flashK = 0;
  const colliders = [];
  for (const e of EL) if (e.cols) for (const c of e.cols) { c.e = e.i; colliders.push(c); }
  function solidNow(e) {
    if (!e.solid || e.st >= 2) return false;
    if (e.k === "timed") return e.onNow;
    return true;
  }
  // the top of the solid piece under (x, z), else VOID; `idx` = which piece
  let lastIdx = -1;
  // ahead (optional, s): where the moving pieces will be that much later (the rope release preview)
  function heightAt(x, z, ahead) {
    let best = VOID, bi = -1;
    for (let s = lo; s <= hi; s++) {
      const list = SEC[s].els;
      for (let j = 0; j < list.length; j++) {
        const e = EL[list[j]];
        if (!solidNow(e)) continue;
        let ex = e.cx, ez = e.cz;
        if (ahead && e.amp > 0) { const o = Math.sin(e.w * (time + ahead) + e.ph) * e.amp; ex = e.x + o * e.ax; ez = e.z + o * e.az; }
        const dx = x - ex, dz = z - ez;
        const lx = dx * e.cc - dz * e.cs, lz = dx * e.cs + dz * e.cc;
        const m = e.k === "pad" || e.k === "goal" ? 0.15 : 0.1;
        if (lx > -e.hx - m && lx < e.hx + m && lz > -e.hz - m && lz < e.hz + m && e.y > best) { best = e.y; bi = e.i; }
      }
    }
    lastIdx = bi;
    return best;
  }
  function elementAt(x, z, ahead) { heightAt(x, z, ahead); return lastIdx; }
  // the quiet assist (B3, tries >= 5): the walkable pieces 10 % bigger (pads, the goal, belts, walls stay)
  const GROW = { tile: 1, timed: 1, fall: 1, move: 1, ledge: 1, jump: 1, speed: 1, beam: 2 };
  let grown = false;
  function grow(on) {
    if (on === grown) return;
    grown = on;
    const k = on ? 1.1 : 1 / 1.1;
    for (const e of EL) {
      const g = GROW[e.k];
      if (!g) continue;
      e.hx *= k; if (g === 1) e.hz *= k;
      writeSolid(e);
    }
    solids.instanceMatrix.needsUpdate = true; roots.instanceMatrix.needsUpdate = true;
  }
  function setVis(e, v) { e.vis = v; aState.setZ(e.i, v); }
  function onSec(s) { return s >= lo && s <= hi; }
  function setSection(i) {
    section = clamp(i | 0, 0, OBBY_SECTIONS - 1);
    lo = Math.max(0, section - 1); hi = Math.min(OBBY_SECTIONS - 1, section + 1);
    for (const e of EL) {
      const on = onSec(e.s) && e.st < 3;
      if (!on) setVis(e, 0); else if (e.k !== "timed" && e.st < 2) setVis(e, 1);
      if (e.cols) for (const c of e.cols) c.on = onSec(e.s) && e.st < 2;
    }
    for (let j = 0; j < BELTS.length; j++) aBelt.setW(j, onSec(BELTS[j].s) && BELTS[j].st < 2 ? 1 : 0);
    for (let j = 0; j < GLY.length; j++) aGly.setY(j, onSec(GLY[j].s) && GLY[j].st < 2 ? 1 : 0);
    aState.needsUpdate = true; aBelt.needsUpdate = true; aGly.needsUpdate = true;
    world.killY = SEC[section].killY;
    // the pieces are stored section by section: nothing past the next section is drawn at all
    let last = 0;
    for (const j of SEC[hi].els) last = Math.max(last, j);
    solids.count = roots.count = last + 1;
    ladderVis();
  }
  function ladderVis() {
    LADDERS.forEach((l, j) => {
      const p = EL[l.pillar];
      if (onSec(l.s) && p.st < 2) { m4.compose(v3.set(l.x, l.y0, l.z - 0.08), q4.identity(), s3.set(1, 1, 1)); ladders.setMatrixAt(j, m4); } else ladders.setMatrixAt(j, zero);
    });
    ladders.instanceMatrix.needsUpdate = true;
  }
  // start a piece crumbling: shake at `at`, drop 0.25 s later
  function crumble(e, at, quick) {
    if (!e.crumble || e.st > 0) return;
    e.st = 1; e.tShake = at; e.tFall = at + (quick ? 0.12 : 0.25);
    aState.setX(e.i, e.tShake); aState.setY(e.i, e.tFall); aState.needsUpdate = true;
    for (const f of EL) if (f.link === e.i) { f.st = 1; f.tShake = e.tShake; f.tFall = e.tFall; aState.setX(f.i, f.tShake); aState.setY(f.i, f.tFall); }
  }
  function burst(e, n) {
    for (let k = 0; k < n; k++) {
      const i = shCursor; shCursor = (shCursor + 1) % NSH;
      if (shL[i] <= 0) shLive++;
      shP[i * 3] = e.cx + rr(-e.hx, e.hx); shP[i * 3 + 1] = e.y - rr(0, 0.5); shP[i * 3 + 2] = e.cz + rr(-e.hz, e.hz);
      shV[i * 3] = rr(-1.5, 1.5); shV[i * 3 + 1] = rr(0.5, 3); shV[i * 3 + 2] = rr(-1.5, 1.5);
      shR[i * 2] = rr(0, TAU); shR[i * 2 + 1] = rr(-6, 6); shL[i] = rr(1.4, 2.2);
    }
  }
  function ev(kind, i, what) { if (world.onElement) world.onElement(kind, i, what); }
  // the player stands on piece `i` (or -1): pieces left behind crumble after the section's delay
  function stepOn(i) {
    if (i === standing) return;
    const was = standing;
    standing = i;
    if (i < 0) { ev("leave", was, "leave"); return; }
    const e = EL[i];
    lastStand = i;
    ev(e.k, i, "step");
    const S = SEC[e.s];
    const delay = S.delay + (assist >= 5 ? 0.2 : 0);
    // the falling parts fall 0.5 s after a touch (0.25 s shake first)
    if (e.k === "fall" && e.st === 0) { const t = time + 0.25 + (assist >= 5 ? 0.15 : 0); crumble(e, t); ev("fall", i, "touch"); }
    // everything behind it in this section (and the section before) goes
    for (let s = lo; s <= e.s; s++) {
      const list = SEC[s].els;
      for (let j = 0; j < list.length; j++) {
        const f = EL[list[j]];
        if (f.i === i || f.st > 0 || !f.crumble || f.k === "block") continue;
        if (s < e.s || f.ord < e.ord) { if (f.k === "pad" || (f.k === "pillar")) continue; crumble(f, time + delay + (s < e.s ? 0 : 0)); }
      }
    }
  }
  // a checkpoint: the previous section's leftovers cascade away in 2 s (spectacle)
  function cascade(s) {
    if (s < 0) return;
    const list = SEC[s].els;
    let n = 0;
    for (let j = 0; j < list.length; j++) {
      const f = EL[list[j]];
      if (f.st > 0) continue;
      f.crumble = true;
      crumble(f, time + 0.2 + (n++ % 12) * 0.16);
    }
  }
  function restore(i) {
    for (const e of EL) {
      if (e.s < i) { if (e.st < 3) { e.st = 3; setVis(e, 0); if (e.cols) for (const c of e.cols) c.on = false; } continue; }
      e.st = 0; e.tShake = e.tFall = -1;
      e.crumble = !(e.k === "pad" || e.k === "pillar" || e.k === "deco" || e.k === "goal") && e.k !== "block";
      aState.setX(e.i, -1); aState.setY(e.i, -1);
      if (e.k === "belt" && e.flip) { e.sp = Math.abs(e.sp); e.flipT = e.ord * 0.37; aBelt.setX(e.bj, e.sp); aBelt.setZ(e.bj, 0); }
    }
    for (const r of ROPES) if (r.s >= i) { r.a = r.rest; r.w = 0; r.grabbed = false; }
    standing = -1; lastStand = -1;
    setSection(i);
    aState.needsUpdate = true; aBelt.needsUpdate = true;
  }
  // the timed tiles' warning colours
  const C_CY = new THREE.Color(0x7ad8e8), C_AM = new THREE.Color(0xffb040), C_RD = new THREE.Color(0xff4040), C_GL = new THREE.Color(0x40e8ff);
  function timedUpdate(e) {
    const on = e.on + (assist >= 5 ? 0.3 : 0), per = e.per;
    let tt = (time - e.t0) % per; if (tt < 0) tt += per;
    const was = e.onNow;
    e.onNow = tt < on;
    e.tOn = tt;
    const left = on - tt;
    let v = 1;
    if (e.onNow) {
      if (tt < 0.15) v = tt / 0.15;
      if (left < 0.2) v = (((time * 30) | 0) % 2) ? 0.55 : 1;
      if (left < 0.6) { tcol.copy(left < 0.3 ? C_RD : C_AM); if (onSec(e.s)) { const tick = left < 0.2 ? 2 : left < 0.4 ? 1 : 0; if (tick !== e.tick) { e.tick = tick; ev("timed", e.i, "tick" + tick); } } }
      else { tcol.copy(C_CY); e.tick = -1; }
    } else {
      // gone: for the last 0.5 s before it comes back it shimmers in (dithered, not solid yet) - you can see it coming
      const back = per - tt;
      v = back < 0.5 ? 0.08 + 0.3 * (1 - back / 0.5) : 0; e.tick = -1; tcol.copy(C_CY);
    }
    if (was && !e.onNow && onSec(e.s)) ev("timed", e.i, "vanish");
    aCol.setXYZ(e.i, tcol.r, tcol.g, tcol.b);
    tcol.copy(left < 0.6 && e.onNow ? (left < 0.3 ? C_RD : C_AM) : C_GL);
    aGlow.setXYZ(e.i, tcol.r, tcol.g, tcol.b);
    if (e.st < 2 && onSec(e.s)) { e.vis = v; aState.setZ(e.i, v <= 0 ? 0 : Math.max(0.002, v)); }
  }
  // moving pieces, the spinning block
  function moveUpdate(e, dt) {
    if (e.amp > 0) {
      const a = e.w * time + e.ph, ox = Math.sin(a) * e.amp, vv = Math.cos(a) * e.amp * e.w;
      e.cx = e.x + ox * e.ax; e.cz = e.z + ox * e.az; e.vx = vv * e.ax; e.vz = vv * e.az;
      writeSolid(e);
      return true;
    }
    if (e.spin) { e.cyaw += e.spin * dt; e.cc = Math.cos(e.cyaw); e.cs = Math.sin(e.cyaw); writeSolid(e); return true; }
    return false;
  }
  const ropeQ = new THREE.Quaternion(), ropeAxis = new THREE.Vector3(1, 0, 0);
  function ropeWrite(r) {
    // the swing plane is along +z: the rope leans by angle a about the x axis (positive a = toward +z)
    ropeQ.setFromAxisAngle(ropeAxis, r.a);
    m4.compose(v3.set(r.x, r.y, r.z), ropeQ, s3.set(1, r.len, 1));
    ropes.setMatrixAt(r.i, m4);
    m4.compose(v3.set(r.x + 0, r.y - Math.cos(r.a) * r.len, r.z + Math.sin(r.a) * r.len), ropeQ, s3.set(1, 1, 1));
    knots.setMatrixAt(r.i, onSec(r.s) ? m4 : zero);
    if (!onSec(r.s)) ropes.setMatrixAt(r.i, zero);
  }
  ROPES.forEach(ropeWrite);
  // the camera: the engine follows floorAt (the VOID under a gap would drag the frame down); keep it on the last ground
  let camRefY = 0, camFreeze = false, camFX = 0, camFZ = 0, camFY = 0;
  const flashOn = { k: 0 };

  const world = {
    name: "obby15", group, maxStep: 0.5, swim: false, fallOff: true, coyote: 0.12, killY: SEC[0].killY,
    env: { background: 0x3a2a6a, fog: [0xc8a0c8, 70, 420], hemi: [0xffe0f4, 0x4a3478, 1.15], sun: [0xffd8a0, 1.7], sunDir: [0.35, 0.55, 0.6], far: 1600, dark: false },
    colliders, P: { start: pts[0], cp: pts, exit: EXIT, goal: { x: GOAL.x, y: GOAL.y, z: GOAL.z } },
    EL, SEC, ROPES, LADDERS, U, SEC_NAME, DELAY,
    get section() { return section; },
    get standing() { return standing; },
    get lastStand() { return lastStand; },
    get time() { return time; },
    get assist() { return assist; },
    set assist(v) { assist = v; grow(v >= 5); },
    onElement: null,
    onFall: null,
    heightAt, elementAt,
    surfaceAt(x, z) {
      const i = elementAt(x, z); if (i < 0) return "void";
      const k = EL[i].k;
      return k === "belt" ? "belt" : k === "pad" || k === "goal" ? "pad" : k === "jump" || k === "speed" ? "boost" : k === "timed" ? "timed" : "tile";
    },
    waterAt() { return -Infinity; },
    sight() { return true; }, hidden() { return false; }, lit() { return 1; }, cover: [],
    setSection, restore, cascade, crumble, stepOn,
    get dark() { return dark; },
    setDark(k) { dark = k; U.uDark.value = k; },
    setFlash(k) { flashK = k; U.uFlash.value = k; flashOn.k = k; },
    // the piece the bot / beacon should aim at next
    // the piece to go for next glows (n > 1: the next n solid pieces of its section - the assist's ghost trail)
    highlight(i, n) {
      for (const e of EL) if (e.hi) { e.hi = 0; aState.setW(e.i, 0); }
      if (i >= 0) {
        let left = n || 1;
        for (let j = i; j < EL.length && left > 0; j++) { const e = EL[j]; if (e.s !== EL[i].s && j > i) break; if (!e.solid || e.decoy) continue; e.hi = 1; aState.setW(j, 1); left--; }
      }
      aState.needsUpdate = true;
    },
    // moving pieces under (x, z): A6 carryAt (belts carry the player too)
    carryAt(x, z, out) {
      const i = elementAt(x, z);
      if (i < 0) return false;
      const e = EL[i], dt = ctx.time.dt || 0;
      let hit = false;
      if (e.amp > 0) { out.dx += e.vx * dt; out.dz += e.vz * dt; hit = true; }
      if (e.k === "belt" && e.st < 2) { const sp = e.sp * (assist >= 5 ? 0.8 : 1); out.dx += e.dx * sp * dt; out.dz += e.dz * sp * dt; hit = true; }
      return hit;
    },
    // the trajectory dots: n points (xs, ys, zs arrays), good = green
    setTraj(n, xs, ys, zs, good) {
      if (!n) { traj.visible = false; return; }
      traj.visible = true;
      tcol.set(good ? 0x60ff90 : 0xff7060);
      for (let i = 0; i < NT; i++) {
        if (i < n) { m4.compose(v3.set(xs[i], ys[i], zs[i]), q4.identity(), s3.setScalar(1 - (i / NT) * 0.5)); traj.setMatrixAt(i, m4); traj.setColorAt(i, tcol); }
        else traj.setMatrixAt(i, zero);
      }
      traj.instanceMatrix.needsUpdate = true; if (traj.instanceColor) traj.instanceColor.needsUpdate = true;
    },
    showArrow(on, x, y, z, side) {
      arrow.visible = !!on;
      if (!on) return;
      arrow.position.set(x, y, z);
      arrow.rotation.set(0, side > 0 ? 0 : PI, 0);
      arrow.material.opacity = 0.45 + 0.3 * Math.sin(time * 6);
    },
    ropeWrite,
    burst,
    exitK(k) { ringU.uK.value = k; },
    // the camera ground reference (the level / world keeps it on the last solid ground)
    camHold(on, x, y, z) { camFreeze = !!on; if (on) { camFX = x; camFY = y; camFZ = z; } },
    get camRefY() { return camRefY; },
    set camRefY(v) { camRefY = v; },
    reset() {
      time = 0; dark = 0; U.uDark.value = 0; U.uFlash.value = 0; assist = 0; grow(false); camFreeze = false;
      for (const S of SEC) S.tries = 0;
      restore(0);
      world.highlight(-1);
      traj.visible = false; arrow.visible = false;
      for (let i = 0; i < NSH; i++) { shL[i] = 0; shards.setMatrixAt(i, zero); } shLive = 0; shards.instanceMatrix.needsUpdate = true;
      ringU.uK.value = 1;
    },
    onFootstep(wx, wz, strength, foot, wet, pan) { const a = ctx.audio; if (a && a.step) a.step("rock", strength * 0.7, pan); },
    onJump() {},
    onLand(x, z, h, impact) { if (world.onElement) world.onElement("land", elementAt(x, z), impact); },
    update(dt, t) {
      time += dt;
      U.uTime.value = time;
      const camera = ctx.camera;
      if (camera) { sky.mesh.position.copy(camera.position); clouds.position.x = camera.position.x; clouds.position.z = camera.position.z; }
      let moved = false;
      // pieces: moving, timed, crumbling
      for (let s = lo; s <= hi; s++) {
        const list = SEC[s].els;
        for (let j = 0; j < list.length; j++) {
          const e = EL[list[j]];
          if (moveUpdate(e, dt)) moved = true;
          if (e.k === "timed") timedUpdate(e);
          if (e.st === 1 && time >= e.tFall) {
            e.st = 2;
            if (e.cols) for (const c of e.cols) c.on = false;
            if (e.k === "belt") aBelt.setW(e.bj, 0);
            if (e.gj !== undefined) aGly.setY(e.gj, 0);
            burst(e, e.k === "block" || e.k === "pillar" ? 6 : 12);
            ev("drop", e.i, "fall");
            if (e.k === "pillar") ladderVis();
          } else if (e.st === 1 && time >= e.tShake && !e.cracked) { e.cracked = true; ev("crack", e.i, "shake"); }
          else if (e.st === 2 && time >= e.tFall + 1.5) { e.st = 3; setVis(e, 0); e.cracked = false; }
          if (e.st === 0) e.cracked = false;
          // conveyors that flip: arrows flash + click 0.3 s before
          if (e.k === "belt" && e.flip && e.st < 2) {
            e.flipT += dt;
            const left = e.flip - e.flipT;
            const w = left < 0.3 ? 1 : 0;
            if (w !== e.warn) { e.warn = w; aBelt.setZ(e.bj, w); aBelt.needsUpdate = true; if (w) ev("belt", e.i, "warn"); }
            if (e.flipT >= e.flip) { e.flipT = 0; e.sp = -e.sp; e.dz = 1; aBelt.setX(e.bj, e.sp); aBelt.needsUpdate = true; ev("belt", e.i, "flip"); }
          }
        }
      }
      aState.needsUpdate = true; aCol.needsUpdate = true; aGlow.needsUpdate = true; aGly.needsUpdate = true;
      if (moved) { solids.instanceMatrix.needsUpdate = true; roots.instanceMatrix.needsUpdate = true; }
      // free ropes sway gently (a grabbed one is driven by the level)
      for (let s = lo; s <= hi; s++) for (const ri of SEC[s].ropes) {
        const r = ROPES[ri];
        if (!r.grabbed) { const acc = -(17 / r.len) * Math.sin(r.a - r.rest) - 0.6 * r.w + Math.sin(time * 0.9 + r.i) * 0.35; r.w += acc * dt; r.a += r.w * dt; }
        ropeWrite(r);
      }
      ropes.instanceMatrix.needsUpdate = true; knots.instanceMatrix.needsUpdate = true;
      // shards
      if (shLive > 0) {
        shLive = 0;
        for (let i = 0; i < NSH; i++) {
          if (shL[i] <= 0) continue;
          shL[i] -= dt;
          if (shL[i] <= 0) { shards.setMatrixAt(i, zero); continue; }
          shLive++;
          shV[i * 3 + 1] -= 9 * dt;
          shP[i * 3] += shV[i * 3] * dt; shP[i * 3 + 1] += shV[i * 3 + 1] * dt; shP[i * 3 + 2] += shV[i * 3 + 2] * dt;
          shR[i * 2] += shR[i * 2 + 1] * dt;
          const sc = Math.min(1, shL[i] * 1.2);
          m4.compose(v3.set(shP[i * 3], shP[i * 3 + 1], shP[i * 3 + 2]), q4.setFromEuler(e3.set(shR[i * 2], shR[i * 2] * 0.7, 0)), s3.setScalar(sc));
          shards.setMatrixAt(i, m4);
        }
        shards.instanceMatrix.needsUpdate = true;
      }
      exitRing.rotation.z += dt * 0.3;
      void t;
    },
    // called by the level right before the engine's camera update would run (world.update runs just before it):
    // pre-compensates cam.tx / ty / tz so the frame follows camRefY instead of the VOID under a gap
    camFix(dt, cam, player) {
      const floorV = ctx.floorAt(player.x, player.z), gy = Math.max(floorV, -0.3);
      const T = gy + Math.max(0, player.y - gy) * 0.35 + 0.38;
      const ky = Math.min(1, dt * 5), kx = Math.min(1, dt * 11);
      if (camFreeze) {
        if (kx < 0.99) { cam.tx = (camFX - player.x * kx) / (1 - kx); cam.tz = (camFZ - player.z * kx) / (1 - kx); }
        if (ky < 0.99) cam.ty = (camFY - T * ky) / (1 - ky);
        return;
      }
      const want = camRefY + Math.max(0, player.y - camRefY) * 0.35 + 0.38;
      // ease toward `want` at the engine's own rate, then undo the engine's step toward T
      const D = cam.ty + (want - cam.ty) * ky;
      if (ky < 0.99) cam.ty = (D - T * ky) / (1 - ky);
    },
  };
  restore(0);
  return world;
}
