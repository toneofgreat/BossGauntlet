// src/platform/studio/toolbox/models/kit.js — the little vocabulary every part-built toolbox
// model is written in. PURE (no imports): a model is a list of plain local part defs, so
// tools/validate.js can measure every look under Node.
//
// Local frame (math.js): origin at the middle of the footprint on the floor, +Z is the
// front, Y up. Every helper returns ONE def or an array of defs; models concatenate them.

export function P(shape, size, position, color, material, extra) {
  const d = { shape, size, position, color, material: material || "plastic" };
  if (extra) Object.assign(d, extra);
  return d;
}

export const box = (size, pos, color, mat, extra) => P("box", size, pos, color, mat, extra);
export const cyl = (d, h, pos, color, mat, extra) => P("cylinder", [d, h, d], pos, color, mat, extra);
export const ball = (d, pos, color, mat, extra) => P("sphere", [d, d, d], pos, color, mat, extra);
export const deco = { canCollide: false };

// A wall on the plane z = `at` (axis "x", running along X) or x = `at` (axis "z", running
// along Z), from `from` to `to` along its run, `y0`..`y1` tall, `t` thick, with rectangular
// `holes` ({ a, b, y0, y1, glass? }) cut out along the run. The solid is split into the
// fewest boxes that leave every hole open; a hole marked `glass` gets a see-through pane
// (non-colliding) so it reads as a window, an unmarked one stays open as a doorway.
export function wall(o) {
  const { axis, at, from, to, y0, y1, t, color, material } = o;
  const holes = (o.holes || []).slice().sort((p, q) => p.a - q.a);
  const out = [];
  const cuts = new Set([from, to]);
  for (const h of holes) { cuts.add(h.a); cuts.add(h.b); }
  const xs = [...cuts].filter((n) => n >= from && n <= to).sort((p, q) => p - q);
  const put = (a, b, ya, yb) => {
    if (b - a < 0.05 || yb - ya < 0.05) return;
    const mid = (a + b) / 2;
    const midY = (ya + yb) / 2;
    const size = axis === "x" ? [b - a, yb - ya, t] : [t, yb - ya, b - a];
    const pos = axis === "x" ? [mid, midY, at] : [at, midY, mid];
    out.push(box(size, pos, color, material));
  };
  for (let i = 0; i < xs.length - 1; i++) {
    const a = xs[i];
    const b = xs[i + 1];
    const inside = holes.filter((h) => h.a <= a && h.b >= b);
    if (!inside.length) { put(a, b, y0, y1); continue; }
    let ya = y0;
    for (const h of inside.slice().sort((p, q) => p.y0 - q.y0)) {
      put(a, b, ya, h.y0);
      ya = Math.max(ya, h.y1);
    }
    put(a, b, ya, y1);
  }
  for (const h of holes) {
    if (!h.glass) continue;
    const mid = (h.a + h.b) / 2;
    const midY = (h.y0 + h.y1) / 2;
    const size = axis === "x" ? [h.b - h.a, h.y1 - h.y0, t * 0.3] : [t * 0.3, h.y1 - h.y0, h.b - h.a];
    const pos = axis === "x" ? [mid, midY, at] : [at, midY, mid];
    out.push(box(size, pos, h.glass === true ? "#bfe3ff" : h.glass, "glass", { transparency: 0.45, canCollide: false }));
  }
  return out;
}

// A four-walled room w (X) by d (Z), walls `h` tall, a door centred in the front wall and
// optional windows per side ({ front:[...], back:[...], left:[...], right:[...] } of hole
// specs whose `a`/`b` run along that wall).
export function room(o) {
  const { w, d, h, t = 0.6, color, material, y = 0 } = o;
  const doorW = o.doorW || 4;
  const doorH = o.doorH || 7;
  const win = o.windows || {};
  const front = [{ a: -doorW / 2 + (o.doorX || 0), b: doorW / 2 + (o.doorX || 0), y0: y - 1, y1: y + doorH }]
    .concat(win.front || []);
  return [
    ...wall({ axis: "x", at: d / 2 - t / 2, from: -w / 2, to: w / 2, y0: y, y1: y + h, t, color, material, holes: o.noDoor ? (win.front || []) : front }),
    ...wall({ axis: "x", at: -d / 2 + t / 2, from: -w / 2, to: w / 2, y0: y, y1: y + h, t, color, material, holes: win.back || [] }),
    ...wall({ axis: "z", at: -w / 2 + t / 2, from: -d / 2 + t, to: d / 2 - t, y0: y, y1: y + h, t, color, material, holes: win.left || [] }),
    ...wall({ axis: "z", at: w / 2 - t / 2, from: -d / 2 + t, to: d / 2 - t, y0: y, y1: y + h, t, color, material, holes: win.right || [] }),
  ];
}

// Window hole helper: centred at `c` along the wall, `w` wide, sill at `y0`, `h` tall.
export const win = (c, w, y0, h, glass) => ({ a: c - w / 2, b: c + w / 2, y0, y1: y0 + h, glass: glass || true });

// A gable roof over a w x d box whose walls top out at `y`: ridge along X, `rise` tall,
// `over` overhang on every side. Two wedges (spec 03: a wedge is tall at -Z and slopes to
// +Z), plus the two triangular gable ends filled by the wedges' own side faces.
export function gableRoof(w, d, y, rise, color, material, over = 0.8) {
  const half = d / 2 + over;
  return [
    P("wedge", [w + over * 2, rise, half], [0, y + rise / 2, half / 2], color, material),
    P("wedge", [w + over * 2, rise, half], [0, y + rise / 2, -half / 2], color, material, { rotation: [0, 180, 0] }),
  ];
}

// The same roof with its ridge running front-to-back (gable end facing +Z).
export function gableRoofZ(w, d, y, rise, color, material, over = 0.8) {
  const half = w / 2 + over;
  return [
    P("wedge", [d + over * 2, rise, half], [half / 2, y + rise / 2, 0], color, material, { rotation: [0, 90, 0] }),
    P("wedge", [d + over * 2, rise, half], [-half / 2, y + rise / 2, 0], color, material, { rotation: [0, -90, 0] }),
  ];
}

export function floor(w, d, color, material, y = 0, th = 0.4) {
  return box([w, th, d], [0, y + th / 2 - 0.2, 0], color, material);
}

// n boxes around a circle of radius r (a round wall made of flat segments), each `h` tall,
// skipping the segments whose centre angle falls inside a gap (radians, 0 = +Z front).
export function ringWall(n, r, y0, h, t, color, material, gapHalf) {
  const out = [];
  const seg = (2 * Math.PI * r) / n * 1.04;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const wrapped = Math.atan2(Math.sin(a), Math.cos(a));
    if (gapHalf && Math.abs(wrapped) < gapHalf) continue;
    out.push(box([seg, h, t], [Math.sin(a) * r, y0 + h / 2, Math.cos(a) * r], color, material,
      { rotation: [0, (a * 180) / Math.PI, 0] }));
  }
  return out;
}

// Rounds every number in a model to 3 decimals so the generated defs stay readable in a
// debugger and stable across runs.
export function tidy(defs) {
  const r = (n) => { const v = Math.round(n * 1000) / 1000; return v === 0 ? 0 : v; };
  return defs.map((d) => ({
    ...d,
    size: d.size.map(r),
    position: d.position.map(r),
    ...(d.rotation ? { rotation: d.rotation.map(r) } : {}),
  }));
}
