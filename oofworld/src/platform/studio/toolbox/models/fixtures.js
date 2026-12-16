// src/platform/studio/toolbox/models/fixtures.js — the part-built models of the smaller
// toolbox items: the tycoon claim gate and collector, the buy button, the three boost
// pads, the two terminals and the morph pedestal. PURE (kit.js defs only). Each export
// also names the model-space ZONES the runtime tests the player (or ore) against, so the
// shape and the trigger can never drift apart.

import { P, box, cyl, ball, deco, tidy } from "./kit.js";

// ---- tycoon: a claim gate and a collector ------------------------------------------
export const TYCOON_FOOTPRINT = [16, 10, 10];
export const TYCOON_ZONES = Object.freeze({
  claim: { min: [-6, -1, -1.5], max: [-1, 4, 2.5] },
  collector: { min: [1.6, -1, -2.4], max: [6.4, 3.2, 2.4] },
  board: [-3.5, 8.6, 0.4],
  cashLabel: [4, 5.2, 0],
});

export function tycoonModel(color) {
  const c = color || "#2a67c9";
  return tidy([
    box([5.6, 0.3, 4], [-3.5, 0.15, 0.5], "#1b1d22", "concrete"),
    box([4.6, 0.2, 3.2], [-3.5, 0.35, 0.5], c, "neon", { key: "claimpad", canCollide: false }),
    box([1, 7.6, 1], [-6.2, 3.8, 0.5], "#2b2d31", "metal"),
    box([1, 7.6, 1], [-0.8, 3.8, 0.5], "#2b2d31", "metal"),
    box([6.6, 1.6, 1.2], [-3.5, 8.4, 0.5], c, "metal"),
    box([6.8, 0.3, 1.4], [-3.5, 9.35, 0.5], "#ffd23f", "metal", deco),
    ball(0.6, [-6.2, 7.9, 1.1], "#ffd23f", "neon", deco),
    ball(0.6, [-0.8, 7.9, 1.1], "#ffd23f", "neon", deco),
    // the collector: a walled tub whose floor glows; ore that drops in is cashed
    box([5.4, 0.6, 5.4], [4, 0.3, 0], "#2b2d31", "metal"),
    box([4.4, 0.2, 4.4], [4, 0.7, 0], "#36f06a", "neon", { key: "collectorglow", canCollide: false }),
    box([5.4, 1.6, 0.5], [4, 1.4, 2.45], "#5d6670", "metal"),
    box([5.4, 1.6, 0.5], [4, 1.4, -2.45], "#5d6670", "metal"),
    box([0.5, 1.6, 4.4], [6.45, 1.4, 0], "#5d6670", "metal"),
    box([0.5, 1.6, 4.4], [1.55, 1.4, 0], "#5d6670", "metal"),
    box([0.4, 3.4, 0.4], [6.4, 3.7, -2.4], "#2b2d31", "metal", deco),
    box([0.4, 3.4, 0.4], [1.6, 3.7, -2.4], "#2b2d31", "metal", deco),
    box([5.2, 1.6, 0.3], [4, 5.2, -2.4], "#14161a", "metal", deco),
  ]);
}

// ---- buy button -----------------------------------------------------------------------
export const BUTTON_FOOTPRINT = [4, 2, 4];
export const BUTTON_ZONES = Object.freeze({
  press: { min: [-1.8, -1, -1.8], max: [1.8, 4, 1.8] },
  label: [0, 3.4, 0],
});

export function buttonModel(color, pressed) {
  const c = color || "#36c25a";
  return tidy([
    cyl(3.6, 0.4, [0, 0.2, 0], "#2b2d31", "metal"),
    cyl(3, 0.3, [0, 0.55, 0], "#5d6670", "metal"),
    cyl(2.4, pressed ? 0.15 : 0.5, [0, pressed ? 0.78 : 0.95, 0], pressed ? "#5d6670" : c, "neon", { key: "cap", canCollide: false }),
  ]);
}

// ---- boost pads ----------------------------------------------------------------------
export const PAD_FOOTPRINT = [6, 2, 6];
export const PAD_ZONES = Object.freeze({
  touch: { min: [-2.6, -1, -2.6], max: [2.6, 4, 2.6] },
  label: [0, 4.2, 0],
});

export function boostPadModel(kind) {
  const base = [
    cyl(5.6, 0.4, [0, 0.2, 0], "#2b2d31", "metal"),
    P("ring", [5.6, 5.6, 0.4], [0, 0.45, 0], "#c9d1db", "metal", { rotation: [90, 0, 0], canCollide: false }),
  ];
  if (kind === "speed") {
    return tidy([
      ...base,
      cyl(4.8, 0.2, [0, 0.5, 0], "#1d6cff", "neon", { canCollide: false }),
      ...[-1.4, 0, 1.4].map((z, i) => P("wedge", [2.6, 0.3, 1], [0, 0.75, z], i === 1 ? "#ffffff" : "#9fd3ff", "neon",
        { rotation: [90, 0, 0], canCollide: false })),
      box([0.3, 2.4, 0.3], [2.2, 1.6, -2.2], "#c9d1db", "metal", deco),
      box([1.4, 0.8, 0.2], [2.2, 3, -2.2], "#1d6cff", "neon", deco),
    ]);
  }
  if (kind === "jump") {
    return tidy([
      ...base,
      cyl(4.8, 0.2, [0, 0.5, 0], "#36f06a", "neon", { canCollide: false }),
      ...[0, 1, 2, 3].map((i) => P("ring", [2.4 - i * 0.2, 2.4 - i * 0.2, 0.25], [0, 0.8 + i * 0.35, 0], "#c9d1db", "metal",
        { rotation: [90, 0, 0], canCollide: false })),
      cyl(2.6, 0.2, [0, 2.2, 0], "#36f06a", "metal", deco),
    ]);
  }
  // size: a growth pad — a mushroom on a glowing ring
  return tidy([
    ...base,
    cyl(4.8, 0.2, [0, 0.5, 0], "#c35bff", "neon", { canCollide: false }),
    cyl(0.6, 1.4, [-1.6, 1.3, -1.6], "#f3ecd8", "plastic", deco),
    P("dome", [1.8, 0.8, 1.8], [-1.6, 2, -1.6], "#d63a3a", "plastic", deco),
    ball(0.3, [-1.3, 2.6, -1.3], "#ffffff", "plastic", deco),
    P("pyramid", [0.8, 0.8, 0.8], [1.4, 1, 1.4], "#c35bff", "neon", deco),
    P("pyramid", [0.8, 0.8, 0.8], [1.4, 1.8, 1.4], "#c35bff", "neon", { rotation: [180, 0, 0], canCollide: false }),
  ]);
}

// ---- terminals: a kiosk with a screen, a touch zone in front of it -------------------
export const TERMINAL_FOOTPRINT = [10, 6, 14];
export const TERMINAL_ZONES = Object.freeze({
  use: { min: [-2.6, -1, -4.6], max: [2.6, 5, 1.2] },   // stand in front of the screen
  spot: [0, 0, 3.6],                                      // where a car appears / a crate drops
  label: [0, 6.2, -3.6],
  display: [0, 3.2, -3.4],
});

export function terminalModel(kind, color) {
  const c = color || (kind === "car" ? "#ff7a1a" : "#2a9df4");
  const parts = [
    box([3.4, 0.4, 2.4], [0, 0.2, -3.8], "#2b2d31", "concrete"),
    box([2.6, 3.6, 1.6], [0, 2.2, -4], "#5d6670", "metal"),
    box([2.8, 2, 0.4], [0, 4.4, -3.2], "#14161a", "metal", { rotation: [-20, 0, 0] }),
    box([2.3, 1.5, 0.1], [0, 4.45, -2.98], c, "neon", { rotation: [-20, 0, 0], canCollide: false }),
    box([1.6, 0.2, 0.9], [0, 3.1, -3], "#2b2d31", "metal", { rotation: [-30, 0, 0], canCollide: false }),
    ball(0.3, [-0.5, 3.25, -2.7], "#36f06a", "neon", deco),
    ball(0.3, [0.5, 3.25, -2.7], "#ff4f4f", "neon", deco),
    box([3, 0.5, 0.5], [0, 5.8, -3.8], c, "metal", deco),
  ];
  if (kind === "car") {
    // a painted parking bay where the car pops up
    parts.push(box([5.2, 0.08, 0.3], [0, 0.04, 0.4], "#ffffff", "concrete", deco));
    parts.push(box([0.3, 0.08, 8.6], [-2.6, 0.04, 4.6], "#ffffff", "concrete", deco));
    parts.push(box([0.3, 0.08, 8.6], [2.6, 0.04, 4.6], "#ffffff", "concrete", deco));
    parts.push(box([4.4, 0.06, 8.2], [0, 0.03, 4.6], "#3a3d44", "concrete", deco));
  } else {
    // a display plinth for the item on offer
    parts.push(cyl(2.4, 1.2, [3, 0.6, -3.4], "#c9d1db", "marble"));
    parts.push(cyl(2.2, 2.6, [3, 2.5, -3.4], "#dff3ff", "glass", { transparency: 0.65, canCollide: false }));
  }
  return tidy(parts);
}

// ---- morph pedestal ------------------------------------------------------------------
export const MORPH_FOOTPRINT = [8, 3, 8];
export const MORPH_ZONES = Object.freeze({
  touch: { min: [-3, -1, -3], max: [3, 4, 3] },
  statue: [0, 1.4, 0],
  label: [0, 6.6, 0],
});

export function morphPadModel(color) {
  const c = color || "#ffb020";
  return tidy([
    P("prism", [7.6, 0.6, 7.6], [0, 0.3, 0], "#3a3d44", "marble"),
    P("prism", [6.4, 0.4, 6.4], [0, 0.8, 0], "#dcdcdc", "marble"),
    cyl(5.6, 0.12, [0, 1.06, 0], c, "neon", { canCollide: false }),
    ...[0, 1, 2, 3, 4, 5].map((i) => {
      const a = (i / 6) * Math.PI * 2;
      return box([0.4, 2.4, 0.4], [Math.sin(a) * 3.5, 1.8, Math.cos(a) * 3.5], "#c9a227", "gold", deco);
    }),
  ]);
}
