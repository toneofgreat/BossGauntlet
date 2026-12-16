// src/platform/studio/toolbox/runtime/ore.js — dropper ore. Each piece falls under gravity,
// lands on whatever is under it (the engine's own raycast, so it lands on real parts), rides
// any conveyor it lands on (the engine `conveyor` behaviour's direction and speed — the same
// belt that pushes players), and cashes in when it drops into a tycoon collector or comes to
// rest anywhere else. Ore is a visual: it never collides with players.

import { GUMBALL_COLORS } from "../models/droppers.js";

const GRAVITY = 120;
const MAX_ORE = 90;
const LIFE_S = 30;
const REST_S = 1.1;

export function createOres(deps) {
  const { THREE, scene, raycast, conveyorFor, collectors, onCash } = deps;
  const live = [];
  const geos = new Map();
  const mats = new Map();

  function geometry(shape, size) {
    const key = shape + size.join(",");
    if (geos.has(key)) return geos.get(key);
    let g;
    if (shape === "sphere") g = new THREE.SphereGeometry(size[0] / 2, 12, 9);
    else if (shape === "prism") g = new THREE.CylinderGeometry(size[0] / 2, size[0] / 2, size[1], 6);
    else if (shape === "diamond") { g = new THREE.OctahedronGeometry(0.5); g.scale(size[0], size[1], size[2]); }
    else if (shape === "capsule") g = new THREE.CapsuleGeometry(size[0] / 2, Math.max(0.01, size[1] - size[0]), 4, 10);
    else if (shape === "dome") g = new THREE.SphereGeometry(size[0] / 2, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    else g = new THREE.BoxGeometry(size[0], size[1], size[2]);
    geos.set(key, g);
    return g;
  }

  function material(color, matName) {
    const key = color + matName;
    if (mats.has(key)) return mats.get(key);
    const glow = matName === "neon" || matName === "lava";
    const m = new THREE.MeshStandardMaterial({
      color,
      roughness: matName === "metal" || matName === "gold" ? 0.3 : matName === "ice" ? 0.1 : 0.6,
      metalness: matName === "metal" || matName === "gold" ? 0.75 : 0,
      emissive: glow ? color : "#000000",
      emissiveIntensity: glow ? 0.7 : 0,
      transparent: matName === "ice",
      opacity: matName === "ice" ? 0.8 : 1,
    });
    mats.set(key, m);
    return m;
  }

  // spawn({ ore, at, value, tycoon, pays }) — `pays` says whether cashing this piece in
  // credits the local player (it does for your own tycoon or an unlinked dropper; another
  // player's dropper still drops visibly in your world, it just pays them, not you).
  function spawn(o) {
    if (live.length >= MAX_ORE) remove(live[0]);
    const color = o.ore.color === "rainbow" ? GUMBALL_COLORS[Math.floor(Math.random() * GUMBALL_COLORS.length)] : o.ore.color;
    const mesh = new THREE.Mesh(geometry(o.ore.shape, o.ore.size), material(color, o.ore.material));
    mesh.castShadow = true;
    mesh.position.set(o.at[0], o.at[1], o.at[2]);
    mesh.rotation.set(Math.random() * 3, Math.random() * 3, 0);
    scene.add(mesh);
    live.push({
      mesh, pos: o.at.slice(), vel: [(Math.random() - 0.5) * 0.6, 0, (Math.random() - 0.5) * 0.6],
      half: o.ore.size[1] / 2, value: o.value, tycoon: o.tycoon || null, pays: !!o.pays, age: 0, rest: 0, spin: [Math.random() * 2, Math.random() * 2],
    });
  }

  function remove(p) {
    const i = live.indexOf(p);
    if (i !== -1) live.splice(i, 1);
    scene.remove(p.mesh);
  }

  function inBox(pos, b) {
    return pos[0] >= b.min[0] && pos[0] <= b.max[0] && pos[1] >= b.min[1] && pos[1] <= b.max[1]
      && pos[2] >= b.min[2] && pos[2] <= b.max[2];
  }

  function cash(p, where) {
    if (p.pays) onCash(p.value, p.pos.slice(), where);
    remove(p);
  }

  function update(dt) {
    const boxes = collectors();
    for (const p of live.slice()) {
      p.age += dt;
      if (p.age > LIFE_S) { remove(p); continue; }
      p.vel[1] -= GRAVITY * dt;
      const fall = Math.max(0, -p.vel[1] * dt);
      const hit = raycast([p.pos[0], p.pos[1] + 0.25, p.pos[2]], [0, -1, 0], 0.25 + p.half + fall + 0.05);
      let ground = null;
      if (hit && p.vel[1] <= 0) {
        p.pos[1] = hit.point[1] + p.half;
        p.vel[1] = 0;
        ground = hit;
      } else {
        p.pos[1] += p.vel[1] * dt;
      }
      const belt = ground ? conveyorFor(ground.partId) : null;
      if (belt) {
        p.vel[0] += (belt.dir[0] * belt.speed - p.vel[0]) * Math.min(1, dt * 10);
        p.vel[2] += (belt.dir[2] * belt.speed - p.vel[2]) * Math.min(1, dt * 10);
      } else if (ground) {
        p.vel[0] *= Math.max(0, 1 - dt * 6);
        p.vel[2] *= Math.max(0, 1 - dt * 6);
      }
      const hs = Math.hypot(p.vel[0], p.vel[2]);
      if (hs > 0.01) {
        const wall = raycast([p.pos[0], p.pos[1], p.pos[2]], [p.vel[0] / hs, 0, p.vel[2] / hs], hs * dt + p.half);
        if (wall) { p.vel[0] = 0; p.vel[2] = 0; } else { p.pos[0] += p.vel[0] * dt; p.pos[2] += p.vel[2] * dt; }
      }
      p.mesh.position.set(p.pos[0], p.pos[1], p.pos[2]);
      if (!ground || belt) { p.mesh.rotation.x += p.spin[0] * dt; p.mesh.rotation.y += p.spin[1] * dt; }
      const box = boxes.find((b) => inBox(p.pos, b));
      if (box) { cash(p, "collector"); continue; }
      if (ground && !belt && hs < 0.3) {
        p.rest += dt;
        if (p.rest > REST_S) cash(p, "ground");
      } else p.rest = 0;
      if (p.pos[1] < -300) remove(p);
    }
  }

  function dispose() {
    for (const p of live.slice()) remove(p);
    for (const g of geos.values()) g.dispose();
    for (const m of mats.values()) m.dispose();
    geos.clear();
    mats.clear();
  }

  return { spawn, update, dispose, count: () => live.length };
}
