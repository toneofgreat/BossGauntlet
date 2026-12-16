// src/platform/studio/toolbox/runtime/world-props.js — the loose things the Item Giver
// puts in the world, and how they act on each other the way the real things would:
//
//   ball    — bounces (restitution 0.62), rolls to a stop on friction, rebounds off walls,
//             is kicked by a walking player, flung by a car, knocked by a sword
//   balloon — floats up on its own buoyancy and drifts; pops on a sword, a car, a flame
//             or a lit torch
//   crate   — heavy and solid (players stand on it and it blocks them), slides when pushed,
//             catches fire from a torch or a neighbouring burning crate, burns down to
//             charred planks, is put out by water, smashed by a sword or a fast car
//   fire    — spreads to crates within 3.5 studs after 4 s, pops balloons within 2.5
//
// All of it is LOCAL to the player who spawned it: nothing here is sent to the room, the
// same rule services/gear-actions.js follows for a released balloon (ARCHITECTURE §9).

import { buildItem, buildFire } from "../models/vehicles.js";

const G = 160;
const MAX_PROPS = 40;
const SPREAD_S = 4;
const BURN_S = 9;
const SPREAD_R = 3.5;
const HEAT_POP_R = 2.5;

export function createWorldProps(deps) {
  const { THREE, scene, raycast, parts, sfx, pop } = deps;
  const props = [];
  const debris = [];
  let seq = 0;

  const debrisGeo = new THREE.BoxGeometry(0.25, 0.18, 1.2);
  const debrisMat = new THREE.MeshStandardMaterial({ color: "#8a5a30", roughness: 0.9 });
  const charMat = new THREE.MeshStandardMaterial({ color: "#2a1d14", roughness: 1 });
  const dropGeo = new THREE.SphereGeometry(0.12, 6, 4);
  const dropMat = new THREE.MeshBasicMaterial({ color: "#7cc4ff", transparent: true, opacity: 0.85 });
  const steamMat = new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.6, depthWrite: false });
  const steamGeo = new THREE.SphereGeometry(0.5, 8, 6);

  function spawn(type, pos, vel) {
    if (props.length >= MAX_PROPS) remove(props[0]);
    const v = buildItem(THREE, type);
    const p = {
      id: ++seq, type, visual: v, pos: pos.slice(), vel: (vel || [0, 0, 0]).slice(), age: 0,
      r: type === "crate" ? 1 : type === "ball" ? 0.7 : 0.9, burning: 0, fire: null, collider: null, popped: false,
    };
    if (type === "balloon") { v.root.position.y = 0; p.r = 0.9; }
    scene.add(v.root);
    if (type === "crate") {
      p.collider = "tb-crate-" + p.id;
      parts.create({ id: p.collider, shape: "box", size: [2, 2, 2], position: p.pos, color: "#b5824a",
        material: "wood", transparency: 1, anchored: true, canCollide: true, behaviors: [] });
    }
    props.push(p);
    place(p);
    return p;
  }

  function place(p) {
    if (p.type === "balloon") p.visual.root.position.set(p.pos[0], p.pos[1] - 3.4, p.pos[2]);
    else p.visual.root.position.set(p.pos[0], p.pos[1], p.pos[2]);
    if (p.collider) { try { parts.setPosition(p.collider, p.pos); } catch { /* removed */ } }
  }

  function remove(p) {
    const i = props.indexOf(p);
    if (i !== -1) props.splice(i, 1);
    scene.remove(p.visual.root);
    p.visual.dispose();
    if (p.fire) { p.visual.root.remove(p.fire.root); p.fire.dispose(); p.fire = null; }
    if (p.collider) { try { parts.remove(p.collider); } catch { /* already gone */ } p.collider = null; }
  }

  function shatter(p, charred) {
    for (let i = 0; i < 7; i++) {
      const m = new THREE.Mesh(debrisGeo, charred ? charMat : debrisMat);
      m.position.set(p.pos[0], p.pos[1], p.pos[2]);
      m.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      scene.add(m);
      const a = Math.random() * Math.PI * 2;
      debris.push({ m, vel: [Math.cos(a) * (3 + Math.random() * 5), 6 + Math.random() * 7, Math.sin(a) * (3 + Math.random() * 5)], t: 0, life: 2.6 });
    }
    remove(p);
  }

  function popBalloon(p) {
    if (p.popped) return;
    p.popped = true;
    sfx("pop", { volume: 0.9 });
    pop([p.pos[0], p.pos[1] + 0.5, p.pos[2]], "POP!", "#ff6bd6");
    remove(p);
  }

  function ignite(p) {
    if (p.type !== "crate" || p.burning > 0) return false;
    p.burning = 0.001;
    p.fire = buildFire(THREE, 1.4);
    p.fire.root.position.y = 0.6;
    p.visual.root.add(p.fire.root);
    sfx("whoosh", { volume: 0.7, detune: -500 });
    return true;
  }

  function extinguish(p) {
    if (!p.fire) return false;
    p.visual.root.remove(p.fire.root);
    p.fire.dispose();
    p.fire = null;
    p.burning = 0;
    puff(p.pos);
    return true;
  }

  function puff(at) {
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(steamGeo, steamMat);
      m.position.set(at[0] + (Math.random() - 0.5), at[1] + 0.8, at[2] + (Math.random() - 0.5));
      scene.add(m);
      debris.push({ m, vel: [0, 3 + Math.random() * 2, 0], t: 0, life: 1.4, steam: true });
    }
    sfx("whoosh", { volume: 0.5, detune: 600 });
  }

  const dist2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

  // ---- what held items do to the world ---------------------------------------------
  function torchAt(pos, r) {
    let lit = 0;
    for (const p of props.slice()) {
      if (dist2(p.pos, pos) > (r + p.r) ** 2) continue;
      if (p.type === "crate" && ignite(p)) lit++;
      if (p.type === "balloon") popBalloon(p);
    }
    return lit;
  }

  function splash(pos, dir, r) {
    for (let i = 0; i < 18; i++) {
      const m = new THREE.Mesh(dropGeo, dropMat);
      m.position.set(pos[0], pos[1], pos[2]);
      scene.add(m);
      const s = 6 + Math.random() * 6;
      debris.push({ m, vel: [dir[0] * s + (Math.random() - 0.5) * 4, 4 + Math.random() * 4, dir[2] * s + (Math.random() - 0.5) * 4], t: 0, life: 0.9, water: true });
    }
    sfx("whoosh", { volume: 0.6, detune: 200 });
    let out = 0;
    const centre = [pos[0] + dir[0] * r * 0.6, pos[1], pos[2] + dir[2] * r * 0.6];
    for (const p of props) if (p.fire && dist2(p.pos, centre) < r * r) { if (extinguish(p)) out++; }
    return out;
  }

  // power: 1 = a scratch or nip (knocks things), 2+ = a blade or a big bite (smashes crates)
  function swordHit(pos, dir, reach, power = 2) {
    let hit = 0;
    for (const p of props.slice()) {
      const d = [p.pos[0] - pos[0], p.pos[2] - pos[2]];
      const len = Math.hypot(d[0], d[1]);
      if (len > reach + p.r || Math.abs(p.pos[1] - pos[1]) > 3.5) continue;
      if (len > 0.01 && (d[0] * dir[0] + d[1] * dir[2]) / len < 0.2) continue;
      hit++;
      if (p.type === "balloon") popBalloon(p);
      else if (p.type === "crate" && power >= 2) { sfx("oof", { volume: 0.6, detune: -900 }); shatter(p, false); }
      else if (p.type === "crate") { p.vel[0] += dir[0] * 5; p.vel[2] += dir[2] * 5; sfx("land", { volume: 0.4 }); }
      else { p.vel[0] += dir[0] * 22; p.vel[2] += dir[2] * 22; p.vel[1] += 9; sfx("boing", { volume: 0.5 }); }
    }
    return hit;
  }

  // heat(pos) -> distance to the nearest flame (Infinity if none). A held balloon near a
  // fire pops; a torch held into a fire relights.
  function heat(pos) {
    let best = Infinity;
    for (const p of props) if (p.fire) best = Math.min(best, Math.sqrt(dist2(p.pos, pos)));
    return best;
  }

  function floorUnder(p) {
    const hit = raycast([p.pos[0], p.pos[1] - p.r + 0.3, p.pos[2]], [0, -1, 0], 0.3 + Math.max(0.05, -p.vel[1] * 0.02));
    return hit;
  }

  // update(dt, actors) — actors: { player: { pos, vel, moving }, car: { pos, vel } | null,
  // torch: { pos, lit } | null }
  function update(dt, actors) {
    const pl = actors.player;
    for (const p of props.slice()) {
      p.age += dt;
      if (p.type === "balloon") {
        // buoyancy: a gentle net lift and a drift, then it is gone high in the sky
        p.vel[1] += (3.2 - p.vel[1]) * Math.min(1, dt * 1.5);
        p.vel[0] += Math.sin(p.age * 0.7 + p.id) * 0.4 * dt;
        p.pos[0] += p.vel[0] * dt; p.pos[1] += p.vel[1] * dt; p.pos[2] += p.vel[2] * dt;
        place(p);
        p.visual.root.rotation.z = Math.sin(p.age * 1.3) * 0.12;
        if (p.age > 20) { remove(p); continue; }
        if (heat(p.pos) < HEAT_POP_R) { popBalloon(p); continue; }
        if (actors.torch && actors.torch.lit && dist2(actors.torch.pos, p.pos) < (p.r + 0.6) ** 2) { popBalloon(p); continue; }
        if (actors.car && dist2(actors.car.pos, [p.pos[0], p.pos[1] - 2.5, p.pos[2]]) < 3.4 ** 2) { popBalloon(p); continue; }
        continue;
      }
      // ---- ball and crate: gravity, floor, walls --------------------------------
      p.vel[1] -= G * dt;
      const floor = floorUnder(p);
      const heavy = p.type === "crate";
      if (floor && p.vel[1] <= 0) {
        p.pos[1] = floor.point[1] + p.r;
        if (!heavy && p.vel[1] < -4) { p.vel[1] = -p.vel[1] * 0.62; sfx("boing", { volume: Math.min(0.5, Math.abs(p.vel[1]) / 40), detune: 400 }); }
        else p.vel[1] = 0;
        const fr = heavy ? 9 : 1.4;
        p.vel[0] *= Math.max(0, 1 - dt * fr);
        p.vel[2] *= Math.max(0, 1 - dt * fr);
      } else {
        p.pos[1] += p.vel[1] * dt;
      }
      const hs = Math.hypot(p.vel[0], p.vel[2]);
      if (hs > 0.02) {
        const dir = [p.vel[0] / hs, 0, p.vel[2] / hs];
        const from = [p.pos[0] + dir[0] * (p.r + 0.02), p.pos[1], p.pos[2] + dir[2] * (p.r + 0.02)];
        const wall = raycast(from, dir, hs * dt + 0.05);
        if (wall && wall.partId !== p.collider) {
          if (heavy) { p.vel[0] = 0; p.vel[2] = 0; }
          else {
            // reflect off the wall's normal, losing a third
            const n = wall.normal || [-dir[0], 0, -dir[2]];
            const dot = p.vel[0] * n[0] + p.vel[2] * n[2];
            p.vel[0] = (p.vel[0] - 2 * dot * n[0]) * 0.66;
            p.vel[2] = (p.vel[2] - 2 * dot * n[2]) * 0.66;
          }
        } else {
          p.pos[0] += p.vel[0] * dt;
          p.pos[2] += p.vel[2] * dt;
        }
      }
      if (!heavy && hs > 0.05) {
        // roll: spin about the axis perpendicular to travel
        p.visual.root.rotation.x += (p.vel[2] / p.r) * dt;
        p.visual.root.rotation.z -= (p.vel[0] / p.r) * dt;
      }
      // ---- the player: kick a ball, shove a crate --------------------------------
      if (pl) {
        const dx = p.pos[0] - pl.pos[0];
        const dz = p.pos[2] - pl.pos[2];
        const d = Math.hypot(dx, dz);
        const touching = d < p.r + 1.15 && p.pos[1] - p.r < pl.pos[1] + 5 && p.pos[1] + p.r > pl.pos[1] - 0.2;
        if (touching && d > 0.01) {
          if (!heavy) {
            const sp = Math.max(6, Math.hypot(pl.vel[0], pl.vel[2]) * 1.3);
            p.vel[0] = (dx / d) * sp; p.vel[2] = (dz / d) * sp; p.vel[1] = Math.max(p.vel[1], 7);
            p.pos[0] = pl.pos[0] + (dx / d) * (p.r + 1.2); p.pos[2] = pl.pos[2] + (dz / d) * (p.r + 1.2);
            if (p.age > 0.3) sfx("boing", { volume: 0.35, detune: 600 });
            p.age = Math.max(p.age, 0.31);
          } else if (pl.moving && p.pos[1] - p.r < pl.pos[1] + 1) {
            p.vel[0] = (dx / d) * 7; p.vel[2] = (dz / d) * 7;
          }
        }
      }
      // ---- a car: fling it ----------------------------------------------------------
      if (actors.car) {
        const c = actors.car;
        const dx = p.pos[0] - c.pos[0];
        const dz = p.pos[2] - c.pos[2];
        const d = Math.hypot(dx, dz);
        const cs = Math.hypot(c.vel[0], c.vel[2]);
        if (d < p.r + 3 && Math.abs(p.pos[1] - c.pos[1] - 1) < 3 && d > 0.01) {
          const push = Math.max(cs * 1.25, 8);
          p.vel[0] = (dx / d) * push * 0.5 + c.vel[0] * 0.9;
          p.vel[2] = (dz / d) * push * 0.5 + c.vel[2] * 0.9;
          p.vel[1] = Math.max(p.vel[1], heavy ? 5 + cs * 0.15 : 8 + cs * 0.25);
          p.pos[0] = c.pos[0] + (dx / d) * (p.r + 3.05);
          p.pos[2] = c.pos[2] + (dz / d) * (p.r + 3.05);
          if (heavy && cs > 26) { sfx("oof", { volume: 0.7, detune: -1100 }); shatter(p, !!p.fire); continue; }
          sfx(heavy ? "land" : "boing", { volume: 0.6 });
        }
      }
      // ---- fire --------------------------------------------------------------------
      if (p.fire) {
        p.burning += dt;
        p.fire.animate(dt);
        p.fire.root.scale.setScalar(1 + Math.min(1, p.burning / 3) * 0.6);
        if (p.burning > SPREAD_S) {
          for (const q of props) if (q !== p && q.type === "crate" && dist2(q.pos, p.pos) < SPREAD_R * SPREAD_R) ignite(q);
        }
        if (p.burning > BURN_S) { sfx("pop", { volume: 0.5, detune: -1200 }); shatter(p, true); continue; }
      }
      if (actors.torch && actors.torch.lit && p.type === "crate" && dist2(actors.torch.pos, p.pos) < (p.r + 0.9) ** 2) ignite(p);
      if (p.pos[1] < -300) { remove(p); continue; }
      if (p.age > 300 && p.type === "ball") { remove(p); continue; }
      place(p);
    }
    // ---- one prop on another: separate overlapping props and trade momentum -------------
    for (let i = 0; i < props.length; i++) {
      for (let j = i + 1; j < props.length; j++) {
        const a = props[i], b = props[j];
        if (a.type === "balloon" || b.type === "balloon") continue;
        const dx = b.pos[0] - a.pos[0], dy = b.pos[1] - a.pos[1], dz = b.pos[2] - a.pos[2];
        const d = Math.hypot(dx, dy, dz);
        const min = a.r + b.r;
        if (d >= min || d < 0.001) continue;
        const n = [dx / d, dy / d, dz / d];
        const ma = a.type === "crate" ? 6 : 1, mb = b.type === "crate" ? 6 : 1;
        const push = (min - d);
        a.pos[0] -= n[0] * push * (mb / (ma + mb)); a.pos[2] -= n[2] * push * (mb / (ma + mb));
        b.pos[0] += n[0] * push * (ma / (ma + mb)); b.pos[2] += n[2] * push * (ma / (ma + mb));
        const rel = (b.vel[0] - a.vel[0]) * n[0] + (b.vel[1] - a.vel[1]) * n[1] + (b.vel[2] - a.vel[2]) * n[2];
        if (rel < 0) {
          const j2 = (-(1 + 0.5) * rel) / (1 / ma + 1 / mb);
          for (let k = 0; k < 3; k++) { a.vel[k] -= (j2 / ma) * n[k]; b.vel[k] += (j2 / mb) * n[k]; }
        }
      }
    }
    // ---- flying planks, water drops, steam ---------------------------------------------
    for (const d of debris.slice()) {
      d.t += dt;
      if (!d.steam) d.vel[1] -= G * 0.6 * dt;
      d.m.position.x += d.vel[0] * dt; d.m.position.y += d.vel[1] * dt; d.m.position.z += d.vel[2] * dt;
      if (d.steam) d.m.scale.setScalar(1 + d.t * 1.5);
      else if (!d.water) { d.m.rotation.x += dt * 6; d.m.rotation.y += dt * 4; }
      if (d.water && d.m.position.y < -200) d.t = d.life;
      if (d.t >= d.life) { scene.remove(d.m); debris.splice(debris.indexOf(d), 1); }
    }
  }

  function dispose() {
    for (const p of props.slice()) remove(p);
    for (const d of debris) scene.remove(d.m);
    debris.length = 0;
    for (const x of [debrisGeo, debrisMat, charMat, dropGeo, dropMat, steamMat, steamGeo]) x.dispose();
  }

  return {
    spawn, update, dispose, torchAt, splash, swordHit, heat,
    count: () => props.length,
    list: () => props.map((p) => ({ type: p.type, pos: p.pos.slice(), vel: p.vel.slice(), burning: p.burning > 0, id: p.id })),
    ignite: (id) => { const p = props.find((q) => q.id === id); return p ? ignite(p) : false; },
  };
}
