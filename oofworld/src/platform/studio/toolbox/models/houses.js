// src/platform/studio/toolbox/models/houses.js — the fifteen Custom House looks. Each is its
// own model (not a recolour): a different plan, roof, material set and set of details.
// Every one fits the house footprint (20 x 20 studs) and has a 4-stud-wide, 7-stud-tall
// doorway on its front (+Z) side, so an avatar (5 tall, radius 1) can walk in.
//
// PURE: plain local part defs (kit.js). `paint` is the builder's optional wall colour; a
// look uses its own palette when it is null.

import { P, box, cyl, ball, deco, wall, room, win, gableRoof, gableRoofZ, floor, ringWall, tidy } from "./kit.js";

export const HOUSE_FOOTPRINT = [20, 16, 20];

function cottage(paint) {
  const w = 14, d = 11, h = 9;
  const walls = paint || "#b5563c";
  return [
    floor(w, d, "#8a6a4a", "wood"),
    box([w + 1, 0.8, d + 1], [0, 0.4, 0], "#7d7d7d", "cobble"),
    ...room({ w, d, h, y: 0.8, color: walls, material: "brick",
      windows: { front: [win(-4.2, 2.6, 3.4, 2.6), win(4.2, 2.6, 3.4, 2.6)], back: [win(0, 3, 3.4, 2.6)],
        left: [win(0, 2.6, 3.4, 2.6)], right: [win(0, 2.6, 3.4, 2.6)] } }),
    ...gableRoof(w, d, h + 0.8, 5, "#8e2a22", "wood"),
    box([1.8, 5, 1.8], [4.2, h + 4.5, -2], "#6b4a3a", "brick"),
    box([2.1, 0.5, 2.1], [4.2, h + 7.1, -2], "#3a3a3a", "concrete"),
    box([4.6, 0.3, 1.6], [0, 8.4, d / 2 + 0.6], "#8e2a22", "wood", deco),
    box([3, 0.6, 0.6], [-4.2, 4, d / 2 + 0.3], "#6b4226", "wood", deco),
    box([3, 0.6, 0.6], [4.2, 4, d / 2 + 0.3], "#6b4226", "wood", deco),
    ball(0.8, [-5, 4.6, d / 2 + 0.3], "#e8508a", "plastic", deco),
    ball(0.8, [-3.6, 4.6, d / 2 + 0.3], "#f5cd30", "plastic", deco),
    ball(0.8, [3.6, 4.6, d / 2 + 0.3], "#e8508a", "plastic", deco),
    ball(0.8, [5, 4.6, d / 2 + 0.3], "#ffffff", "plastic", deco),
    box([4, 0.4, 2], [0, 0.2, d / 2 + 1.6], "#9a9a9a", "concrete"),
  ];
}

function modern(paint) {
  const walls = paint || "#eef0f2";
  return [
    floor(16, 12, "#d8d2c8", "marble"),
    ...room({ w: 16, d: 12, h: 8, color: walls, material: "concrete", doorX: -4,
      windows: { front: [{ a: -1, b: 7, y0: 1, y1: 7, glass: "#9fd3ff" }], back: [win(0, 10, 2, 4)],
        right: [win(0, 6, 2, 4)] } }),
    box([17.4, 0.6, 13.4], [0, 8.3, 0], "#2b2d31", "concrete"),
    ...room({ w: 9, d: 8, h: 5, y: 8.6, color: walls, material: "concrete", noDoor: true,
      windows: { front: [{ a: -3.6, b: 3.6, y0: 9.6, y1: 12.8, glass: "#9fd3ff" }] } }),
    box([10, 0.5, 9], [-0.0, 13.85, -0.5], "#2b2d31", "concrete"),
    box([6, 0.2, 4], [4.5, 8.7, 4], "#8a5a3a", "wood", deco),
    box([0.2, 1.1, 4], [7.4, 9.2, 4], "#bfe3ff", "glass", { transparency: 0.5 }),
    box([6, 1.1, 0.2], [4.5, 9.2, 6], "#bfe3ff", "glass", { transparency: 0.5 }),
    ...[0, 1, 2, 3, 4, 5].map((i) => box([0.3, 7.6, 0.3], [-7.6 + i * 0.7, 4, 6.3], "#8a5a3a", "wood", deco)),
    box([3, 0.1, 0.8], [5, 1.5, 6.6], "#ff4f4f", "neon", deco),
    box([4.4, 0.4, 2.4], [-4, 0.2, 7.4], "#bdbdbd", "concrete"),
  ];
}

function logCabin(paint) {
  const w = 14, d = 11, h = 8;
  const logs = paint || "#7a4a26";
  const out = [floor(w, d, "#6b4a2a", "wood")];
  out.push(...wall({ axis: "x", at: d / 2 - 0.4, from: -w / 2, to: w / 2, y0: 0, y1: h, t: 0.8, color: logs, material: "wood",
    holes: [{ a: -2, b: 2, y0: -1, y1: 7 }, win(-4.5, 2.4, 3, 2.4), win(4.5, 2.4, 3, 2.4)] }));
  out.push(...wall({ axis: "x", at: -d / 2 + 0.4, from: -w / 2, to: w / 2, y0: 0, y1: h, t: 0.8, color: logs, material: "wood", holes: [win(0, 2.8, 3, 2.4)] }));
  for (let i = 0; i < 6; i++) {
    const y = 0.7 + i * 1.3;
    for (const x of [-w / 2 + 0.5, w / 2 - 0.5]) {
      out.push(cyl(1.3, d + 1.2, [x, y, 0], logs, "wood", { rotation: [90, 0, 0] }));
    }
  }
  for (const x of [-w / 2 + 0.5, w / 2 - 0.5]) for (const z of [-d / 2 - 0.2, d / 2 + 0.2]) {
    out.push(cyl(1.5, h + 0.6, [x, (h + 0.6) / 2, z], "#5c3518", "wood", deco));
  }
  out.push(...gableRoof(w, d, h, 4.5, "#3f5a2a", "wood", 1.4));
  out.push(box([2.2, 12, 2.2], [-w / 2 - 0.8, 6, -1], "#8c8c8c", "cobble"));
  out.push(box([w, 0.4, 3.4], [0, 0.6, d / 2 + 1.9], "#8a5a30", "wood"));
  out.push(box([0.4, 3.4, 0.4], [-w / 2 + 0.4, 2.3, d / 2 + 3.4], "#5c3518", "wood", deco));
  out.push(box([0.4, 3.4, 0.4], [w / 2 - 0.4, 2.3, d / 2 + 3.4], "#5c3518", "wood", deco));
  out.push(box([w, 0.4, 0.4], [0, 2.6, d / 2 + 3.4], "#5c3518", "wood", deco));
  out.push(box([2.2, 0.6, 1.2], [5, 1.1, d / 2 + 2.6], "#5c3518", "wood"));
  return out;
}

function castle(paint) {
  const stone = paint || "#9a9a96";
  const w = 14, d = 12, h = 10;
  const out = [floor(w, d, "#6e6e6a", "cobble")];
  out.push(...room({ w, d, h, t: 1, color: stone, material: "cobble", doorW: 4.4, doorH: 7.5,
    windows: { left: [win(0, 1, 5, 2.4, "#ffd27a")], right: [win(0, 1, 5, 2.4, "#ffd27a")], back: [win(0, 1, 5, 2.4, "#ffd27a")] } }));
  out.push(box([w, 0.6, d], [0, h - 0.3, 0], "#7f7f7b", "cobble"));
  for (let i = 0; i < 6; i++) {
    const x = -w / 2 + 1.2 + i * ((w - 2.4) / 5);
    out.push(box([1.2, 1.4, 1], [x, h + 0.7, d / 2 - 0.5], stone, "cobble"));
    out.push(box([1.2, 1.4, 1], [x, h + 0.7, -d / 2 + 0.5], stone, "cobble"));
  }
  for (const x of [-w / 2, w / 2]) for (const z of [-d / 2, d / 2]) {
    out.push(cyl(4, h + 4, [x, (h + 4) / 2, z], stone, "cobble"));
    out.push(P("cone", [4.8, 4, 4.8], [x, h + 6, z], "#2d4f9e", "plastic"));
    out.push(box([0.2, 2.4, 0.2], [x, h + 9, z], "#3a3a3a", "metal", deco));
    out.push(box([1.4, 0.8, 0.1], [x + 0.7, h + 9.6, z], "#d93b3b", "plastic", deco));
  }
  out.push(box([5.2, 0.5, 0.6], [0, 7.7, d / 2 + 0.1], "#5c3518", "wood", deco));
  out.push(box([2.4, 3.2, 0.1], [0, 8.6, d / 2 + 0.1], "#d93b3b", "plastic", deco));
  out.push(P("star", [1.4, 1.4, 0.2], [0, 8.6, d / 2 + 0.2], "#f5cd30", "gold", deco));
  out.push(box([5, 0.4, 4], [0, 0.2, d / 2 + 2], "#6b4226", "wood"));
  return out;
}

function igloo(paint) {
  const snow = paint || "#f4f8fb";
  const out = [floor(14, 14, "#dfeaf2", "snow")];
  const tiers = [[6.2, 0, 2.4], [5.7, 2.4, 2.2], [4.7, 4.6, 2], [3.2, 6.6, 1.6]];
  tiers.forEach(([r, y, h], i) => {
    out.push(...ringWall(12, r, y, h, 1, i % 2 ? "#e8f1f8" : snow, "snow", i < 3 ? 0.36 : 0));
  });
  out.push(P("dome", [6, 2.4, 6], [0, 8.2, 0], snow, "snow"));
  // the entrance tunnel: two walls and a curved-looking lid, leading out of the gap
  out.push(box([0.8, 4.4, 3.6], [-2.4, 2.2, 7.6], snow, "snow"));
  out.push(box([0.8, 4.4, 3.6], [2.4, 2.2, 7.6], snow, "snow"));
  out.push(box([5.6, 0.8, 3.6], [0, 7.6, 7.6], snow, "snow"));
  out.push(cyl(5.6, 3.6, [0, 5.8, 7.6], "#e8f1f8", "ice", { rotation: [90, 0, 0], canCollide: false }));
  out.push(box([1.4, 1.4, 0.3], [-4.4, 4.6, 4.1], "#bfe3ff", "ice", { transparency: 0.3, canCollide: false, rotation: [0, 40, 0] }));
  out.push(ball(1.6, [5.6, 0.8, 7], snow, "snow", deco));
  out.push(ball(1.2, [5.6, 2.2, 7], snow, "snow", deco));
  out.push(ball(0.9, [5.6, 3.2, 7], snow, "snow", deco));
  out.push(P("cone", [0.3, 0.8, 0.3], [5.6, 3.2, 7.6], "#ff8c1a", "plastic", { canCollide: false, rotation: [90, 0, 0] }));
  return out;
}

function treehouse(paint) {
  const planks = paint || "#a0703c";
  const out = [];
  out.push(cyl(3.2, 12, [0, 6, -1], "#6b4423", "wood"));
  out.push(cyl(4.4, 1.2, [0, 0.6, -1], "#5a3a1e", "wood"));
  out.push(box([12, 0.6, 10], [0, 9.3, -1], "#7a5230", "wood"));
  out.push(...room({ w: 9, d: 7, h: 6, y: 9.6, color: planks, material: "wood", doorW: 3.2, doorH: 5.2,
    windows: { left: [win(0, 2, 11.6, 2)], right: [win(0, 2, 11.6, 2)], back: [win(0, 2.4, 11.6, 2)] } })
    .map((p) => ({ ...p, position: [p.position[0], p.position[1], p.position[2] - 1] })));
  out.push(...gableRoof(9, 7, 15.6, 3, "#4f7a2e", "wood", 0.8).map((p) => ({ ...p, position: [p.position[0], p.position[1], p.position[2] - 1] })));
  for (const [x, y, z, s] of [[-5, 18, -3, 7], [4.5, 19, -2, 8], [0, 21, -5, 7], [-1, 19.5, 3, 6], [5, 16.5, 4, 5]]) {
    out.push(ball(s, [x, y, z], "#3f8f3a", "grass", deco));
  }
  // a staircase up the right-hand side, OUTSIDE the platform's footprint so nobody
  // climbing it hits their head; every rise is under the 6.4-stud jump apex
  for (let i = 0; i < 8; i++) {
    const top = 1.15 * (i + 1);
    out.push(box([2.6, 0.5, 1.8], [7.4, top - 0.25, 9 - i * 1.6], "#8a5a30", "wood"));
  }
  out.push(box([0.3, 1.4, 10], [-6, 10.3, -1], "#6b4423", "wood"));
  out.push(box([12, 1.4, 0.3], [0, 10.3, -6], "#6b4423", "wood"));
  out.push(box([1.4, 0.8, 0.2], [2.6, 12.8, 2.6], "#d93b3b", "plastic", deco));
  return out;
}

function lighthouse(paint) {
  const out = [floor(14, 14, "#c7b48a", "sand")];
  const stripes = ["#ffffff", paint || "#d93b3b"];
  for (let i = 0; i < 6; i++) {
    out.push(cyl(6 - i * 0.45, 3, [0, 1.5 + i * 3, -2], stripes[i % 2], "concrete"));
  }
  out.push(cyl(5.6, 0.5, [0, 18.25, -2], "#2b2d31", "metal"));
  out.push(P("ring", [5.6, 5.6, 0.6], [0, 19, -2], "#2b2d31", "metal", { rotation: [90, 0, 0], canCollide: false }));
  out.push(cyl(3.4, 2.6, [0, 19.8, -2], "#ffe9a8", "glass", { transparency: 0.35, canCollide: false }));
  out.push(ball(1.6, [0, 19.8, -2], "#fff2a0", "neon", { canCollide: false, light: { color: "#fff2a0", intensity: 3, range: 40 } }));
  out.push(P("dome", [3.8, 1.6, 3.8], [0, 21.9, -2], "#d93b3b", "metal"));
  out.push(box([0.2, 1.4, 0.2], [0, 23.3, -2], "#2b2d31", "metal", deco));
  // the keeper's cottage at its foot — the part you can walk into
  out.push(...room({ w: 8, d: 6, h: 6, color: "#ffffff", material: "concrete", doorW: 3.4, doorH: 5.4,
    windows: { left: [win(0, 2, 2.6, 2)], right: [win(0, 2, 2.6, 2)] } })
    .map((p) => ({ ...p, position: [p.position[0], p.position[1], p.position[2] + 4] })));
  out.push(...gableRoof(8, 6, 6, 2.6, "#2d4f9e", "wood", 0.6).map((p) => ({ ...p, position: [p.position[0], p.position[1], p.position[2] + 4] })));
  out.push(box([0.2, 2, 0.2], [5.4, 1, 7.6], "#6b4226", "wood", deco));
  out.push(P("ring", [1.6, 1.6, 0.3], [5.4, 1.6, 7.8], "#ff6a3d", "plastic", deco));
  return out;
}

function pagoda(paint) {
  const red = paint || "#c0392b";
  const out = [box([16, 1, 16], [0, 0.5, 0], "#8c8c8c", "cobble")];
  out.push(box([5, 0.5, 2], [0, 0.25, 8.8], "#8c8c8c", "cobble"));
  out.push(...room({ w: 11, d: 11, h: 6.5, y: 1, color: "#f1e3c6", material: "wood", doorW: 4, doorH: 6,
    windows: { left: [win(0, 3, 3, 2.4, "#ffd27a")], right: [win(0, 3, 3, 2.4, "#ffd27a")] } }));
  for (const x of [-5.6, 5.6]) for (const z of [-5.6, 5.6]) out.push(cyl(0.9, 6.5, [x, 4.25, z], red, "wood"));
  const tiers = [[18, 7.5, 2.4], [13, 12.4, 2], [9, 16.4, 1.8]];
  tiers.forEach(([s, y, rise], i) => {
    out.push(P("pyramid", [s, rise, s], [0, y + rise / 2, 0], "#2f4f3a", "wood"));
    out.push(box([s - 1, 0.4, s - 1], [0, y + 0.1, 0], red, "wood"));
    if (i < 2) {
      const inner = s - 5;
      out.push(box([inner, 2.4, inner], [0, y + rise + 1.2 - 0.6, 0], "#f1e3c6", "wood"));
      for (const x of [-inner / 2, inner / 2]) for (const z of [-inner / 2, inner / 2]) {
        out.push(cyl(0.6, 2.4, [x, y + rise + 0.6, z], red, "wood", deco));
      }
    }
  });
  out.push(cyl(0.4, 3, [0, 19.7, 0], "#f5cd30", "gold", deco));
  out.push(ball(0.9, [0, 21.3, 0], "#f5cd30", "gold", deco));
  for (const x of [-8.5, 8.5]) for (const z of [-8.5, 8.5]) out.push(ball(0.8, [x, 8.2, z], "#ff4f4f", "neon", deco));
  return out;
}

function barn(paint) {
  const red = paint || "#a8322a";
  const w = 14, d = 12, h = 8;
  const out = [floor(w, d, "#b89a62", "wood")];
  out.push(...room({ w, d, h, color: red, material: "wood", doorW: 5.2, doorH: 7,
    windows: { left: [win(-2, 2, 4, 2)], right: [win(2, 2, 4, 2)] } }));
  // gambrel roof: steep lower slopes and shallow upper ones
  out.push(P("wedge", [w + 1, 3.2, 2.6], [0, h + 1.6, d / 2 - 0.6], "#5a5a5a", "metal", { rotation: [0, 0, 0] }));
  out.push(P("wedge", [w + 1, 3.2, 2.6], [0, h + 1.6, -d / 2 + 0.6], "#5a5a5a", "metal", { rotation: [0, 180, 0] }));
  out.push(box([w + 1, 3.2, d - 4.4], [0, h + 1.6, 0], red, "wood"));
  out.push(...gableRoof(w, d - 5, h + 3.2, 2.6, "#5a5a5a", "metal", 0.4));
  out.push(box([0.4, 7.4, 0.2], [-1.3, 3.7, d / 2 + 0.05], "#ffffff", "wood", deco));
  out.push(box([0.4, 7.4, 0.2], [1.3, 3.7, d / 2 + 0.05], "#ffffff", "wood", deco));
  out.push(box([5.4, 0.4, 0.2], [0, 7.2, d / 2 + 0.05], "#ffffff", "wood", deco));
  out.push(box([3, 2.4, 0.2], [0, 10, d / 2 + 0.05], "#ffffff", "wood", deco));
  out.push(box([2.4, 1.8, 0.25], [0, 10, d / 2 + 0.1], "#4a2a18", "wood", deco));
  out.push(cyl(4, 14, [w / 2 + 3, 7, -2], "#cfd3d6", "metal"));
  out.push(P("dome", [4, 2, 4], [w / 2 + 3, 15, -2], "#8f969c", "metal"));
  out.push(box([3, 1.4, 1.6], [-5, 0.7, d / 2 + 2.2], "#e8c86a", "sand"));
  out.push(box([3, 1.4, 1.6], [-5, 2.1, d / 2 + 2.2], "#e8c86a", "sand"));
  return out;
}

function mansion(paint) {
  const walls = paint || "#f3ead8";
  const w = 18, d = 12;
  const out = [box([w + 2, 1, d + 2], [0, 0.5, 0], "#b9b4aa", "marble")];
  const winsF = [win(-6.5, 2.2, 3, 3.2), win(6.5, 2.2, 3, 3.2)];
  out.push(...room({ w, d, h: 7, y: 1, color: walls, material: "brick", doorW: 4, doorH: 6.4,
    windows: { front: winsF, back: [win(-4, 2.2, 3, 3), win(4, 2.2, 3, 3)], left: [win(0, 2.4, 3, 3)], right: [win(0, 2.4, 3, 3)] } }));
  out.push(box([w, 0.6, d], [0, 8.3, 0], "#d8d0c0", "marble"));
  out.push(...room({ w, d, h: 6, y: 8.6, color: walls, material: "brick", noDoor: true,
    windows: { front: [win(-6.5, 2.2, 10, 3), win(0, 3.6, 9.8, 3.6), win(6.5, 2.2, 10, 3)], back: [win(0, 3, 10, 3)] } }));
  out.push(P("pyramid", [w + 1.6, 5, d + 1.6], [0, 17.1, 0], "#3d3f57", "concrete"));
  for (const x of [-3.2, -1.1, 1.1, 3.2]) out.push(cyl(0.9, 7.6, [x, 4.8, d / 2 + 2.4], "#ffffff", "marble"));
  out.push(box([8.4, 0.6, 3.6], [0, 8.9, d / 2 + 1.8], "#ffffff", "marble"));
  out.push(box([8.4, 1, 0.3], [0, 9.7, d / 2 + 3.5], "#ffffff", "marble", deco));
  out.push(P("wedge", [8.4, 1.8, 3.6], [0, 10.1, d / 2 + 1.8], "#3d3f57", "concrete", { rotation: [0, 0, 0] }));
  out.push(box([6, 0.66, 1], [0, 0.33, d / 2 + 1.5], "#d8d0c0", "marble"));
  out.push(box([6, 0.33, 1], [0, 0.17, d / 2 + 2.5], "#d8d0c0", "marble"));
  for (const x of [-7, 7]) {
    out.push(box([1.4, 3, 1.4], [x, 19.2, -2], "#8a4a3a", "brick"));
  }
  out.push(ball(1.2, [-8.5, 1.6, d / 2 + 2.2], "#3f8f3a", "grass", deco));
  out.push(ball(1.2, [8.5, 1.6, d / 2 + 2.2], "#3f8f3a", "grass", deco));
  return out;
}

function biodome(paint) {
  const out = [floor(17, 17, "#7fae58", "grass")];
  out.push(...ringWall(14, 7.6, 0, 3.4, 0.8, paint || "#dfe5ea", "metal", 0.3));
  out.push(P("dome", [16.4, 8, 16.4], [0, 3.4 + 4, 0], "#a8e4ff", "glass", { transparency: 0.55, canCollide: false }));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    out.push(box([0.3, 0.3, 8.2], [Math.sin(a) * 3.9, 9, Math.cos(a) * 3.9], "#ffffff", "metal",
      { rotation: [-45, (a * 180) / Math.PI, 0], canCollide: false }));
  }
  out.push(cyl(1, 6, [-3, 3, -3], "#6b4423", "wood"));
  out.push(ball(4.4, [-3, 7, -3], "#2e9e4a", "grass", deco));
  out.push(box([3, 1, 2], [3, 0.5, -3], "#8a5a3a", "wood"));
  out.push(box([1.2, 0.2, 1.2], [3, 1.1, -3], "#6fdcff", "neon", deco));
  out.push(box([4.4, 4.8, 1.2], [0, 2.4, 8.6], "#c8ced3", "metal", { canCollide: false }));
  out.push(box([3.8, 0.2, 0.4], [0, 4.6, 9.2], "#36f0a0", "neon", deco));
  return out;
}

function aFrame(paint) {
  const out = [floor(14, 14, "#8a6a4a", "wood")];
  const roof = paint || "#3b3f46";
  // two leaning roof panels meet at a 13-stud ridge; the room under them is hollow
  const lean = (Math.atan(6.4 / 13) * 180) / Math.PI;
  const len = Math.hypot(6.4, 13);
  out.push(box([0.6, len, 14], [3.2, 6.5, 0], roof, "wood", { rotation: [0, 0, lean] }));
  out.push(box([0.6, len, 14], [-3.2, 6.5, 0], roof, "wood", { rotation: [0, 0, -lean] }));
  // the back gable: two thin wedges turned so their triangles face front and back
  out.push(P("wedge", [0.4, 13, 6.4], [3.2, 6.5, -6.8], "#6b4a3a", "wood", { rotation: [0, 90, 0] }));
  out.push(P("wedge", [0.4, 13, 6.4], [-3.2, 6.5, -6.8], "#6b4a3a", "wood", { rotation: [0, -90, 0] }));
  // the front gable is glass above a timber door frame
  out.push(P("wedge", [0.2, 13, 6.4], [3.2, 6.5, 6.8], "#bfe3ff", "glass", { rotation: [0, 90, 0], transparency: 0.5, canCollide: false }));
  out.push(P("wedge", [0.2, 13, 6.4], [-3.2, 6.5, 6.8], "#bfe3ff", "glass", { rotation: [0, -90, 0], transparency: 0.5, canCollide: false }));
  out.push(box([0.5, 7.4, 0.5], [-2.2, 3.7, 6.9], "#6b4226", "wood"));
  out.push(box([0.5, 7.4, 0.5], [2.2, 3.7, 6.9], "#6b4226", "wood"));
  out.push(box([4.9, 0.5, 0.5], [0, 7.4, 6.9], "#6b4226", "wood", deco));
  out.push(box([14, 0.5, 5], [0, 0.25, 9.6], "#9a6a3a", "wood"));
  out.push(box([14, 1.2, 0.3], [0, 1.1, 12], "#6b4226", "wood", deco));
  out.push(box([1.2, 3.4, 1.2], [-3, 12.4, -3], "#6b4a3a", "brick"));
  out.push(cyl(2.4, 0.3, [4.5, 0.65, 10.4], "#3b3f46", "metal", deco));
  out.push(box([0.6, 0.6, 0.6], [4.5, 1.1, 10.4], "#ff7a1a", "neon", deco));
  return out;
}

function beachHut(paint) {
  const out = [];
  const wood = paint || "#4fb3c8";
  for (const x of [-4, 4]) for (const z of [-3.6, 3.6]) out.push(cyl(0.8, 4, [x, 2, z], "#7a5230", "wood"));
  out.push(box([10, 0.6, 9], [0, 4.3, 0], "#b98a52", "wood"));
  out.push(...room({ w: 8.4, d: 7, h: 5.4, y: 4.6, color: wood, material: "wood", doorW: 3, doorH: 4.8,
    windows: { left: [win(0, 2, 6.6, 1.8)], right: [win(0, 2, 6.6, 1.8)] } }));
  out.push(P("pyramid", [11, 4, 10], [0, 12, 0], "#d6b26a", "sand"));
  // a ramp up to the deck: a wedge is tall at -Z, so unturned it climbs toward the hut
  out.push(P("wedge", [3, 4.6, 7], [0, 2.3, 8], "#b98a52", "wood"));
  out.push(cyl(0.7, 12, [-8, 6, 5], "#9a6a3a", "wood"));
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    out.push(box([6, 0.2, 1.6], [-8 + Math.sin(a) * 2.6, 11.8, 5 + Math.cos(a) * 2.6], "#2e9e4a", "grass",
      { rotation: [0, (a * 180) / Math.PI + 90, -18], canCollide: false }));
  }
  out.push(ball(0.9, [-7.6, 11.4, 5.4], "#6b4423", "wood", deco));
  out.push(P("capsule", [1, 5, 0.3], [5.2, 2.6, 5.4], "#ff6a3d", "plastic", { rotation: [12, 0, 0], canCollide: false }));
  return out;
}

function mushroom(paint) {
  const cap = paint || "#d63a3a";
  const out = [floor(16, 16, "#5c8f3a", "grass")];
  out.push(...ringWall(10, 4.4, 0, 8, 0.8, "#f3ecd8", "plastic", 0.4));
  out.push(P("dome", [16, 6, 16], [0, 8 + 3, 0], cap, "plastic"));
  out.push(cyl(15.6, 0.6, [0, 8.2, 0], "#efe4c8", "plastic"));
  for (const [x, z, s] of [[3, 4, 2], [-4, 3, 1.6], [0, -5, 2.2], [5, -2, 1.4], [-5, -3, 1.8], [0, 0, 2.4], [2.4, 1.2, 1.2]]) {
    out.push(P("dome", [s, s * 0.45, s], [x, 8.2 + 6 * Math.sqrt(Math.max(0, 1 - (x * x + z * z) / 64)) - 0.1, z], "#ffffff", "plastic", deco));
  }
  out.push(P("ring", [1.8, 1.8, 0.3], [-3.3, 5, 3.1], "#6b4226", "wood", { rotation: [0, -45, 0], canCollide: false }));
  out.push(P("ring", [1.8, 1.8, 0.3], [3.3, 5, 3.1], "#6b4226", "wood", { rotation: [0, 45, 0], canCollide: false }));
  for (const [x, z, s, c] of [[6, 6, 1.6, "#f5cd30"], [-6.5, 5, 1.2, "#8e44ad"], [6.6, -5, 1.4, "#d63a3a"]]) {
    out.push(cyl(s * 0.4, s, [x, s / 2, z], "#f3ecd8", "plastic", deco));
    out.push(P("dome", [s * 1.4, s * 0.6, s * 1.4], [x, s + s * 0.3, z], c, "plastic", deco));
  }
  out.push(box([3, 0.3, 4], [0, 0.15, 6.4], "#c2b59b", "cobble"));
  return out;
}

function spacePod(paint) {
  const hull = paint || "#c9d1db";
  const out = [];
  for (const x of [-4.5, 4.5]) for (const z of [-4.5, 4.5]) {
    out.push(cyl(0.8, 3, [x, 1.5, z], "#4a525c", "metal"));
    out.push(P("dome", [1.8, 0.6, 1.8], [x, 0.3, z], "#2b2d31", "metal"));
  }
  out.push(box([12, 0.6, 12], [0, 3.3, 0], "#5d6670", "metal"));
  out.push(...room({ w: 11, d: 11, h: 5.6, y: 3.6, color: hull, material: "metal", doorW: 3.4, doorH: 5,
    windows: { left: [win(0, 4, 5.4, 1.4, "#58f0ff")], right: [win(0, 4, 5.4, 1.4, "#58f0ff")], back: [win(0, 5, 5.4, 1.4, "#58f0ff")] } }));
  out.push(cyl(11.4, 0.5, [0, 9.45, 0], "#5d6670", "metal"));
  out.push(P("dome", [9, 4, 9], [0, 11.7, 0], "#7fe8ff", "glass", { transparency: 0.5, canCollide: false }));
  out.push(cyl(11.6, 0.3, [0, 6.4, 0], "#36f0ff", "neon", deco));
  out.push(P("wedge", [3.4, 3.6, 6], [0, 1.8, 8.9], "#5d6670", "metal"));
  out.push(cyl(0.2, 4, [3, 13.6, -3], "#2b2d31", "metal", deco));
  out.push(ball(0.7, [3, 15.8, -3], "#ff3b3b", "neon", deco));
  out.push(P("dome", [3.2, 1.2, 3.2], [-3.4, 10.4, -3.4], "#e8edf2", "metal", { rotation: [35, 0, 20], canCollide: false }));
  return out;
}

// HOUSE_LOOKS — the fifteen, in the order the picker shows them. `id` is stored in saves
// and share codes: APPEND-ONLY, never renamed.
export const HOUSE_LOOKS = Object.freeze([
  { id: "cottage", label: "Brick Cottage", build: cottage },
  { id: "modern", label: "Modern Villa", build: modern },
  { id: "logcabin", label: "Log Cabin", build: logCabin },
  { id: "castle", label: "Mini Castle", build: castle },
  { id: "igloo", label: "Igloo", build: igloo },
  { id: "treehouse", label: "Treehouse", build: treehouse },
  { id: "lighthouse", label: "Lighthouse", build: lighthouse },
  { id: "pagoda", label: "Pagoda", build: pagoda },
  { id: "barn", label: "Red Barn", build: barn },
  { id: "mansion", label: "Mansion", build: mansion },
  { id: "biodome", label: "Glass Biodome", build: biodome },
  { id: "aframe", label: "A-Frame Chalet", build: aFrame },
  { id: "beachhut", label: "Beach Hut", build: beachHut },
  { id: "mushroom", label: "Mushroom House", build: mushroom },
  { id: "spacepod", label: "Space Pod", build: spacePod },
]);

export function houseModel(lookId, paint) {
  const look = HOUSE_LOOKS.find((l) => l.id === lookId) || HOUSE_LOOKS[0];
  return tidy(look.build(paint || null));
}
