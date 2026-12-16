// src/platform/studio/toolbox/models/droppers.js — the fifteen tycoon dropper looks, each
// with its own ORE. A look is a model plus a spout (where ore appears, in model space) and
// the ore it makes. Every dropper stands on a short belt (an engine `conveyor` part) that
// carries its ore out of the front (+Z), so drops can be lined up into a collector the way
// tycoon builders expect; ore that lands anywhere else still cashes in once it settles
// (runtime/ore.js).
//
// PURE: local part defs only (kit.js).

import { P, box, cyl, ball, deco, tidy } from "./kit.js";

export const DROPPER_FOOTPRINT = [6, 10, 14];

// The belt every look shares: 3 wide, 9 long, its top at y = 1.2, running +Z.
const BELT_TOP = 1.2;
function belt() {
  return [
    box([3, 0.4, 9], [0, BELT_TOP - 0.2, 2.5], "#2b2d31", "metal",
      { key: "belt", behaviors: [{ type: "conveyor", direction: [0, 0, 1], speed: 6 }] }),
    box([0.3, 1.6, 9], [-1.65, 0.8, 2.5], "#ffd23f", "metal"),
    box([0.3, 1.6, 9], [1.65, 0.8, 2.5], "#ffd23f", "metal"),
    box([3.6, 0.6, 0.6], [0, 0.3, -1.6], "#3a3a3a", "metal", deco),
    box([3.6, 0.6, 0.6], [0, 0.3, 6.6], "#3a3a3a", "metal", deco),
  ];
}

const legs = (sx, sz, h, color, mat) => [-1, 1].flatMap((x) => [-1, 1].map((z) =>
  box([0.5, h, 0.5], [x * sx, h / 2, z * sz], color, mat || "metal")));

function classic() {
  return [
    ...legs(1.9, 1.9, 5, "#5d6670"),
    box([4.4, 3, 4.4], [0, 6.5, -1], "#8f969c", "metal"),
    box([4.6, 0.4, 4.6], [0, 8.2, -1], "#ffd23f", "metal"),
    P("pyramid", [3.6, 2, 3.6], [0, 4, -1], "#5d6670", "metal", { rotation: [180, 0, 0] }),
    box([1.4, 0.4, 1.4], [0, 2.9, -1], "#3a3a3a", "metal", deco),
    box([4.5, 0.5, 0.1], [0, 6.5, 1.25], "#ffd23f", "neon", deco),
    box([0.8, 0.8, 0.2], [1.4, 7.4, 1.3], "#36f06a", "neon", deco),
  ];
}

function pipe() {
  return [
    cyl(1.8, 7, [0, 6.5, -4], "#4a8f5a", "metal"),
    cyl(2.2, 0.4, [0, 3.2, -4], "#2f5f3a", "metal"),
    P("tube", [1.8, 4.2, 1.8], [0, 10, -2.1], "#4a8f5a", "metal", { rotation: [90, 0, 0] }),
    cyl(2.2, 0.4, [0, 10, -0.2], "#2f5f3a", "metal", { rotation: [90, 0, 0] }),
    P("tube", [1.8, 6, 1.8], [0, 7, 0], "#4a8f5a", "metal"),
    P("ring", [2.6, 2.6, 0.3], [1.4, 8, -4], "#d93b3b", "metal", { rotation: [0, 90, 0], canCollide: false }),
    cyl(0.3, 1.4, [1.2, 8, -4], "#3a3a3a", "metal", { rotation: [0, 0, 90], canCollide: false }),
    box([3, 0.6, 3], [0, 0.3, -4], "#3a3a3a", "concrete"),
  ];
}

function hopper() {
  return [
    ...legs(2.4, 2.4, 6, "#c46a1a"),
    P("pyramid", [6, 4, 6], [0, 7.4, -1], "#e8862a", "metal", { rotation: [180, 0, 0] }),
    box([6, 1, 6], [0, 9.9, -1], "#e8862a", "metal"),
    box([6.4, 0.3, 6.4], [0, 10.5, -1], "#3a3a3a", "metal", deco),
    ...[0, 1, 2, 3, 4].map((i) => box([1.4, 0.2, 0.2], [2.9, 1.2 + i * 1.8, 1.6], "#cfd3d6", "metal", deco)),
    box([0.2, 9, 0.2], [2.3, 4.5, 1.6], "#cfd3d6", "metal", deco),
    box([0.2, 9, 0.2], [3.5, 4.5, 1.6], "#cfd3d6", "metal", deco),
  ];
}

function robot() {
  return [
    box([3, 4.4, 2.4], [0, 4.4, -3], "#7f8c99", "metal"),
    box([0.9, 2.2, 0.9], [-0.8, 1.1, -3], "#5d6670", "metal"),
    box([0.9, 2.2, 0.9], [0.8, 1.1, -3], "#5d6670", "metal"),
    box([2.6, 2.4, 2.4], [0, 7.8, -3], "#9aa6b2", "metal"),
    ball(0.7, [-0.6, 8.2, -1.85], "#36d6ff", "neon", deco),
    ball(0.7, [0.6, 8.2, -1.85], "#36d6ff", "neon", deco),
    box([1.6, 0.5, 0.3], [0, 7.2, -1.85], "#202020", "metal", deco),
    box([0.7, 3.2, 0.7], [-1.9, 4.8, -3], "#5d6670", "metal", { rotation: [-50, 0, 0] }),
    box([0.7, 3.2, 0.7], [1.9, 4.8, -3], "#5d6670", "metal", { rotation: [-50, 0, 0] }),
    cyl(0.2, 1.2, [0, 9.6, -3], "#3a3a3a", "metal", deco),
    ball(0.5, [0, 10.3, -3], "#ff3b3b", "neon", deco),
    box([1.6, 1, 2], [0, 6.6, -1.2], "#5d6670", "metal"),
  ];
}

function volcano() {
  return [
    P("cone", [8, 7, 8], [0, 3.5, -3], "#5a3a2a", "cobble"),
    P("cone", [4.6, 3, 4.6], [0, 6.5, -3], "#3a2a22", "cobble", deco),
    cyl(2.2, 0.4, [0, 7.4, -3], "#ff5a1a", "lava", deco),
    P("wedge", [1.6, 5.6, 3], [1, 3.4, -0.6], "#ff5a1a", "lava", { canCollide: false }),
    ball(1, [-2.6, 1, -0.8], "#3a2a22", "cobble", deco),
    ball(0.8, [2.8, 0.8, -4.4], "#3a2a22", "cobble", deco),
    box([2.4, 3, 2], [0, 4.4, 0.4], "#5a3a2a", "cobble"),
  ];
}

function crystal() {
  return [
    P("dome", [6, 2.4, 6], [0, 1.2, -3], "#6d6d78", "cobble"),
    P("diamond", [1.8, 6, 1.8], [0, 5.2, -3], "#b36bff", "neon"),
    P("diamond", [1.2, 4, 1.2], [-1.6, 3.8, -2.4], "#7fe8ff", "neon", { rotation: [0, 0, 22] }),
    P("diamond", [1.2, 4.4, 1.2], [1.7, 4, -3.6], "#ff6bd6", "neon", { rotation: [14, 0, -20] }),
    P("diamond", [0.9, 3, 0.9], [0.4, 3.2, -1.2], "#b36bff", "neon", { rotation: [-24, 0, 6] }),
    box([1.6, 0.6, 1.6], [0, 3.4, 0.4], "#6d6d78", "cobble"),
    P("ring", [3.4, 3.4, 0.2], [0, 8.6, -3], "#ffffff", "neon", { rotation: [90, 0, 0], canCollide: false }),
  ];
}

function factory() {
  return [
    box([5.6, 5, 5], [0, 2.5, -4], "#8a4a3a", "brick"),
    P("wedge", [5.8, 1.6, 2.6], [0, 5.8, -2.8], "#5a5a5a", "metal"),
    P("wedge", [5.8, 1.6, 2.6], [0, 5.8, -5.2], "#5a5a5a", "metal", { rotation: [0, 180, 0] }),
    cyl(1.2, 6, [-1.8, 8, -5.2], "#6b3a2a", "brick"),
    cyl(1, 4.4, [1.4, 7.2, -5.2], "#6b3a2a", "brick"),
    ball(1.6, [-1.8, 11.6, -5.2], "#d6d6d6", "plastic", { canCollide: false, transparency: 0.4 }),
    box([1.6, 1, 2.4], [0, 4.6, -0.8], "#5d6670", "metal"),
    box([2.6, 0.4, 0.2], [0, 3.6, -1.45], "#ffd23f", "neon", deco),
    box([1.2, 1.4, 0.2], [-1.6, 2.2, -1.45], "#9fd3ff", "glass", { canCollide: false }),
    box([1.2, 1.4, 0.2], [1.6, 2.2, -1.45], "#9fd3ff", "glass", { canCollide: false }),
  ];
}

function ufo() {
  return [
    cyl(0.6, 6, [0, 3, -3.4], "#5d6670", "metal"),
    cyl(7, 0.9, [0, 7.6, -1], "#c9d1db", "metal"),
    P("dome", [7, 1.2, 7], [0, 6.55, -1], "#8f969c", "metal", { rotation: [180, 0, 0] }),
    P("dome", [3.6, 2, 3.6], [0, 8.05, -1], "#7fe8ff", "glass", { transparency: 0.4 }),
    P("ring", [7.4, 7.4, 0.3], [0, 7.6, -1], "#36f06a", "neon", { rotation: [90, 0, 0], canCollide: false }),
    P("cone", [3, 5, 3], [0, 3.7, -1], "#b6ff9e", "neon", { transparency: 0.75, canCollide: false }),
    ball(0.8, [0, 8.6, -1], "#36f06a", "neon", deco),
  ];
}

function cannon() {
  return [
    box([3.4, 1.4, 4], [0, 2.4, -3], "#6b4226", "wood"),
    cyl(2.6, 0.5, [-1.9, 1.3, -2], "#3a2a22", "wood", { rotation: [0, 0, 90] }),
    cyl(2.6, 0.5, [1.9, 1.3, -2], "#3a2a22", "wood", { rotation: [0, 0, 90] }),
    cyl(2.6, 0.5, [-1.9, 1.3, -4.2], "#3a2a22", "wood", { rotation: [0, 0, 90] }),
    cyl(2.6, 0.5, [1.9, 1.3, -4.2], "#3a2a22", "wood", { rotation: [0, 0, 90] }),
    cyl(2, 6, [0, 5.2, -2.2], "#2b2d31", "metal", { rotation: [35, 0, 0] }),
    P("tube", [2.4, 0.6, 2.4], [0, 7.7, -0.4], "#2b2d31", "metal", { rotation: [35, 0, 0], canCollide: false }),
    ball(2.2, [0, 3.6, -4.8], "#2b2d31", "metal"),
    P("pyramid", [1.6, 1.2, 1.6], [2.4, 0.6, -6], "#1a1a1a", "metal", deco),
  ];
}

function appleTree() {
  return [
    cyl(1.4, 7, [0, 3.5, -3.6], "#6b4423", "wood"),
    box([0.6, 3, 0.6], [1.2, 6, -3.2], "#6b4423", "wood", { rotation: [0, 0, -35] }),
    ball(6, [0, 9, -3], "#3f8f3a", "grass", deco),
    ball(4, [2.4, 8.2, -1.6], "#4aa84a", "grass", deco),
    ball(4, [-2.2, 8.4, -2], "#3f8f3a", "grass", deco),
    ...[[1.6, 7.4, 0], [-1.4, 7.2, -0.3], [2.8, 9, -2], [-2.4, 9.6, -3.6], [0.4, 11.6, -2.4]].map((p) =>
      ball(0.8, p, "#d93b3b", "plastic", deco)),
    box([4, 0.4, 4], [0, 0.2, -3.6], "#5c8f3a", "grass"),
  ];
}

function rainCloud() {
  return [
    cyl(0.5, 8, [-2.4, 4, -4], "#cfd3d6", "metal"),
    box([3, 0.4, 0.4], [-1, 8.2, -4], "#cfd3d6", "metal", deco),
    ball(3.4, [0, 9, -1], "#e8edf2", "plastic", deco),
    ball(2.6, [-1.8, 8.6, -1.4], "#dfe5ea", "plastic", deco),
    ball(2.8, [1.8, 8.8, -0.6], "#e8edf2", "plastic", deco),
    ball(2.2, [0.6, 10.2, -1.6], "#f4f7fa", "plastic", deco),
    ball(2, [-0.8, 8.2, 0.6], "#dfe5ea", "plastic", deco),
    P("star", [1.2, 1.8, 0.2], [2.2, 6.6, 0.2], "#ffe14d", "neon", { canCollide: false, rotation: [0, 0, 15] }),
  ];
}

function vault() {
  return [
    box([5.4, 6.4, 4], [0, 3.2, -4], "#5d6670", "metal"),
    cyl(4.4, 0.6, [0, 3.6, -1.7], "#c9a227", "gold", { rotation: [90, 0, 0] }),
    P("ring", [3.6, 3.6, 0.4], [0, 3.6, -1.3], "#8f969c", "metal", { canCollide: false }),
    cyl(0.4, 2.8, [0, 3.6, -1.2], "#8f969c", "metal", { rotation: [0, 0, 90], canCollide: false }),
    cyl(0.4, 2.8, [0, 3.6, -1.2], "#8f969c", "metal", { canCollide: false }),
    box([2.4, 1, 1.6], [0, 7, -0.6], "#5d6670", "metal"),
    box([5.6, 0.3, 4.2], [0, 6.55, -4], "#c9a227", "gold", deco),
    box([1, 0.5, 2], [2.2, 0.25, -0.4], "#c9a227", "gold", deco),
  ];
}

function portal() {
  return [
    box([5.6, 0.8, 2.4], [0, 0.4, -4], "#3a2f4f", "cobble"),
    P("ring", [6, 6, 1], [0, 4.6, -4], "#8e44ff", "neon", { canCollide: false }),
    cyl(5, 0.3, [0, 4.6, -4], "#2a1a4a", "galaxy", { rotation: [90, 0, 0], canCollide: false }),
    box([0.8, 4, 0.8], [-3, 2.4, -4], "#3a2f4f", "cobble"),
    box([0.8, 4, 0.8], [3, 2.4, -4], "#3a2f4f", "cobble"),
    box([2, 1, 4.6], [0, 7.6, -1.9], "#3a2f4f", "cobble"),
    ball(0.6, [-3, 4.8, -4], "#c99bff", "neon", deco),
    ball(0.6, [3, 4.8, -4], "#c99bff", "neon", deco),
  ];
}

function gumball() {
  return [
    cyl(2.6, 3, [0, 1.5, -2.6], "#d93b3b", "plastic"),
    cyl(1.6, 0.6, [0, 3.3, -2.6], "#c9a227", "gold"),
    ball(4.6, [0, 5.6, -2.6], "#dff3ff", "glass", { transparency: 0.55 }),
    ...[[0.8, 4.6, -2], [-0.9, 4.8, -2.8], [0.2, 5.6, -3.4], [-0.4, 6.4, -2], [1, 6, -3], [-1.2, 5.6, -2.2]].map((p, i) =>
      ball(0.9, p, ["#ff4f4f", "#4fb3ff", "#ffd23f", "#36f06a", "#ff6bd6", "#ffffff"][i], "plastic", deco)),
    P("dome", [1.4, 0.6, 1.4], [0, 7.9, -2.6], "#d93b3b", "plastic"),
    cyl(0.9, 0.4, [0, 2.2, -1.3], "#c9a227", "gold", { rotation: [90, 0, 0], canCollide: false }),
    box([1.6, 1.2, 1.6], [0, 4.4, -0.6], "#d93b3b", "plastic"),
  ];
}

function beehive() {
  return [
    cyl(0.8, 6.4, [0, 3.2, -4.2], "#6b4423", "wood"),
    box([4, 0.5, 0.6], [0, 6.6, -4.2], "#6b4423", "wood", deco),
    P("capsule", [3.6, 5, 3.6], [0, 6.8, -2.4], "#e8b030", "sand"),
    ...[5.4, 6.4, 7.4, 8.4].map((y) => cyl(y === 6.4 || y === 7.4 ? 3.9 : 3.3, 0.3, [0, y, -2.4], "#c98a1a", "sand", deco)),
    ball(0.9, [0, 5.2, -0.6], "#2b1a0a", "plastic", deco),
    P("capsule", [0.5, 0.9, 0.5], [1.8, 8.6, -0.8], "#ffd23f", "plastic", { canCollide: false, rotation: [0, 0, 70] }),
    P("capsule", [0.5, 0.9, 0.5], [-2, 7.2, -1.4], "#ffd23f", "plastic", { canCollide: false, rotation: [0, 0, -60] }),
    box([1.4, 0.8, 1.4], [0, 4.6, -0.6], "#c98a1a", "sand"),
  ];
}

// ORE looks: what each dropper drops. `size` is the ore's own size; `spin` makes it tumble.
// DROPPER_LOOKS ids are stored in saves and share codes: APPEND-ONLY, never renamed.
export const DROPPER_LOOKS = Object.freeze([
  { id: "classic", label: "Classic Dropper", build: classic, spout: [0, 2.6, -1],
    ore: { shape: "box", size: [0.9, 0.9, 0.9], color: "#a3a2a5", material: "metal" } },
  { id: "pipe", label: "Green Pipe", build: pipe, spout: [0, 3.6, 0],
    ore: { shape: "sphere", size: [0.9, 0.9, 0.9], color: "#36f06a", material: "neon" } },
  { id: "hopper", label: "Big Hopper", build: hopper, spout: [0, 5, -1],
    ore: { shape: "box", size: [1, 0.7, 1], color: "#e8862a", material: "brick" } },
  { id: "robot", label: "Robot Muncher", build: robot, spout: [0, 6, -0.2],
    ore: { shape: "prism", size: [0.9, 0.9, 0.9], color: "#36d6ff", material: "metal" } },
  { id: "volcano", label: "Mini Volcano", build: volcano, spout: [0, 5.5, 2],
    ore: { shape: "sphere", size: [1, 1, 1], color: "#ff5a1a", material: "lava" } },
  { id: "crystal", label: "Crystal Cave", build: crystal, spout: [0, 3, 0.6],
    ore: { shape: "diamond", size: [0.7, 1.1, 0.7], color: "#b36bff", material: "neon" } },
  { id: "factory", label: "Brick Factory", build: factory, spout: [0, 4, 0],
    ore: { shape: "box", size: [1.2, 0.5, 0.6], color: "#a64a2a", material: "brick" } },
  { id: "ufo", label: "UFO Beam", build: ufo, spout: [0, 5.6, -1],
    ore: { shape: "sphere", size: [0.9, 0.9, 0.9], color: "#9eff6b", material: "neon" } },
  { id: "cannon", label: "Pirate Cannon", build: cannon, spout: [0, 7.6, 0.8],
    ore: { shape: "sphere", size: [1, 1, 1], color: "#2b2d31", material: "metal" } },
  { id: "appletree", label: "Apple Tree", build: appleTree, spout: [0, 6.8, 0],
    ore: { shape: "sphere", size: [0.9, 0.9, 0.9], color: "#d93b3b", material: "plastic" } },
  { id: "raincloud", label: "Rain Cloud", build: rainCloud, spout: [0, 7.6, -0.4],
    ore: { shape: "capsule", size: [0.5, 0.9, 0.5], color: "#6fd3ff", material: "ice" } },
  { id: "vault", label: "Gold Vault", build: vault, spout: [0, 6.3, -0.6],
    ore: { shape: "box", size: [1.1, 0.45, 0.55], color: "#f5cd30", material: "gold" } },
  { id: "portal", label: "Space Portal", build: portal, spout: [0, 7, -1.4],
    ore: { shape: "dome", size: [1, 0.8, 1], color: "#8e44ff", material: "galaxy" } },
  { id: "gumball", label: "Gumball Machine", build: gumball, spout: [0, 3.6, -0.6],
    ore: { shape: "sphere", size: [0.8, 0.8, 0.8], color: "rainbow", material: "plastic" } },
  { id: "beehive", label: "Honey Hive", build: beehive, spout: [0, 4, -0.6],
    ore: { shape: "capsule", size: [0.6, 0.9, 0.6], color: "#f5b020", material: "gold" } },
]);

export const GUMBALL_COLORS = ["#ff4f4f", "#4fb3ff", "#ffd23f", "#36f06a", "#ff6bd6", "#ffffff"];

export function dropperLook(lookId) {
  return DROPPER_LOOKS.find((l) => l.id === lookId) || DROPPER_LOOKS[0];
}

export function dropperModel(lookId) {
  const look = dropperLook(lookId);
  return tidy([...belt(), ...look.build()]);
}
