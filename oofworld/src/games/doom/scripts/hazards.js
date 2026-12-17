// src/games/doom/scripts/hazards.js — things that come down the mountain at you:
// meteors, lava blobs and crashing/shattering blocks (the Volcano), avalanches and
// speeding skiers (Everest), and falling whales (the Unbelievable mountain).
//
// Fairness rules, checked by rules:29: every drop is telegraphed by a ring on the target
// for at least HAZ.*.telegraphS (>= 0.9 s) before it can hurt you, every pool is capped,
// and all of it is pooled instanced meshes — no allocation per hazard.

import { HAZ } from "./config.js";
import { levelOrigin, wallR } from "./layout.js";

const TAU = Math.PI * 2;

export function createHazards(ctx, gfx, level, hooks) {
  const THREE = gfx.THREE;
  const O = levelOrigin(level.n);
  const parts = ctx.engine.parts;
  const ids = [];
  const own = [];
  const add = (obj) => { ids.push(parts.addCustom(obj)); return obj; };
  const rnd = gfx.rng(level.n * 7919 + 3);
  const top = level.summit.top;
  const n = level.n;
  const stats = { meteors: 0, blobs: 0, blocks: 0, shattered: 0, crashed: 0, avalanches: 0, skiers: 0, whales: 0, hits: 0 };
  let clock = 0;

  // ---- telegraph rings ------------------------------------------------------------------
  const RING_MAX = 10;
  const ringGeo = new THREE.TorusGeometry(1, 0.12, 6, 32);
  ringGeo.rotateX(Math.PI / 2);
  own.push(ringGeo);
  const ringMesh = gfx.instanced(ringGeo, gfx.basic("tele-ring", { color: "#ff2a2a", transparent: true, opacity: 0.9, depthWrite: false }), RING_MAX, false);
  add(ringMesh);
  const fillGeo = new THREE.CircleGeometry(1, 24);
  fillGeo.rotateX(-Math.PI / 2);
  own.push(fillGeo);
  const fillMesh = gfx.instanced(fillGeo, gfx.basic("tele-fill", { color: "#ff3b1f", transparent: true, opacity: 0.32, depthWrite: false }), RING_MAX, false);
  add(fillMesh);

  // ---- burst particles ------------------------------------------------------------------
  const sparks = gfx.particles(420, n === 6 ? "#7fd3ff" : n === 5 ? "#ffffff" : "#ffa23a", n === 5 ? 1.0 : 0.9, { additive: n !== 5 });
  add(sparks.object);
  own.push(sparks);
  function burst(x, y, z, count, speed, life) {
    for (let i = 0; i < count; i++) {
      const a = rnd() * TAU, u = rnd();
      sparks.spawn(x, y + 0.5, z, Math.cos(a) * speed * u, speed * (0.4 + rnd() * 0.8), Math.sin(a) * speed * u, life * (0.6 + rnd() * 0.6));
    }
  }

  // ---- shards (shattering blocks) ------------------------------------------------------
  const SHARD_MAX = 120;
  const shardMesh = gfx.instanced(gfx.GEO.box, gfx.lambert("shard", gfx.TEX.basalt, {}), SHARD_MAX, false);
  add(shardMesh);
  const shards = [];
  let shardNext = 0;
  function spawnShards(x, y, z, count, size, speed) {
    for (let i = 0; i < count; i++) {
      const a = rnd() * TAU;
      shards[shardNext] = { p: [x, y + size, z], v: [Math.cos(a) * speed * (0.3 + rnd()), 12 + rnd() * speed, Math.sin(a) * speed * (0.3 + rnd())],
        r: [rnd() * 6, rnd() * 6, rnd() * 6], w: [(rnd() - 0.5) * 12, (rnd() - 0.5) * 12, 0], s: size * (0.4 + rnd() * 0.6), life: 1.8 + rnd() };
      shardNext = (shardNext + 1) % SHARD_MAX;
    }
  }

  // ---- droppers ---------------------------------------------------------------------------
  // kinds: meteor (diagonal, fiery), blob (lava), block (rock; crash or shatter), whale
  const KIND = {
    meteor: { cfg: HAZ.METEOR, from: [26, 60], size: 1.6 },
    blob: { cfg: HAZ.METEOR, from: [0, 55], size: 1.2 },
    block: { cfg: HAZ.BLOCK, from: [0, 50], size: 2.0 },
    whale: { cfg: HAZ.WHALE, from: [6, HAZ.WHALE.dropH], size: 1 },
  };
  const meteorMesh = gfx.instanced(gfx.GEO.ico, gfx.lambert("meteor", gfx.TEX.basalt, { emissive: "#c23a00" }), HAZ.METEOR.pool, false);
  const blobMesh = gfx.instanced(gfx.GEO.sphere, gfx.basic("blob", { map: gfx.TEX.lava, color: "#ffffff" }), HAZ.METEOR.pool, false);
  const blockMesh = gfx.instanced(gfx.GEO.box, gfx.lambert("block", gfx.TEX.basalt, { emissive: "#220800" }), HAZ.BLOCK.pool, false);
  if (n === 4) { add(meteorMesh); add(blobMesh); add(blockMesh); }

  const whales = [];
  if (n === 6) {
    for (let k = 0; k < HAZ.WHALE.pool; k++) {
      const g = makeWhale(gfx);
      add(g);
      g.visible = false;
      whales.push(g);
    }
  }

  const drops = [];   // { kind, slot, target:[x,y,z], from:[x,y,z], t, T, ring }
  const slotsUsed = { meteor: new Set(), blob: new Set(), block: new Set(), whale: new Set() };
  const poolOf = { meteor: HAZ.METEOR.pool, blob: HAZ.METEOR.pool, block: HAZ.BLOCK.pool, whale: HAZ.WHALE.pool };
  function freeSlot(kind) {
    for (let s = 0; s < poolOf[kind]; s++) if (!slotsUsed[kind].has(s)) return s;
    return -1;
  }
  function freeRing() {
    const used = new Set(drops.map((d) => d.ring));
    for (let r = 0; r < RING_MAX; r++) if (!used.has(r)) return r;
    return -1;
  }

  function launch(kind, target) {
    const slot = freeSlot(kind);
    const ring = freeRing();
    if (slot < 0 || ring < 0) return false;
    const K = KIND[kind];
    const a = rnd() * TAU;
    const from = [target[0] + Math.cos(a) * K.from[0], target[1] + K.from[1], target[2] + Math.sin(a) * K.from[0]];
    if (kind === "blob") {
      // lava comes from the crater, arcing out and down
      from[0] = O[0] + (target[0] - O[0]) * 0.15; from[2] = O[2] + (target[2] - O[2]) * 0.15; from[1] = top + 6;
    }
    slotsUsed[kind].add(slot);
    drops.push({ kind, slot, target, from, t: 0, T: K.cfg.telegraphS, ring, radius: K.cfg.radius, spin: rnd() * 6 });
    stats[kind === "meteor" ? "meteors" : kind === "blob" ? "blobs" : kind === "block" ? "blocks" : "whales"]++;
    if (kind === "whale" && hooks.warn) hooks.warn("whale");
    return true;
  }

  // pick a target: the rock you stand on (35%) or one a few ahead
  function pickTarget(progress) {
    const nodes = level.nodes;
    let i = progress;
    if (rnd() > 0.35) i = Math.min(nodes.length - 2, progress + 1 + Math.floor(rnd() * 4));
    i = Math.max(1, Math.min(nodes.length - 2, i));
    const nd = nodes[i];
    const j = rnd() * TAU, off = rnd() * Math.max(0, nd.r - 0.5);
    return [O[0] + nd.x + Math.cos(j) * off, nd.top, O[2] + nd.z + Math.sin(j) * off];
  }

  const lerp = (a, b, f) => a + (b - a) * f;
  const timers = { drop: 2.5, block: 4, whale: 3, aval: 6, ski: 3 };

  // ---- avalanches + skiers (Everest) -------------------------------------------------------
  const AV = HAZ.AVALANCHE;
  const SK = HAZ.SKIER;
  const avLanes = n === 5 ? Array.from({ length: AV.lanes }, (_, k) => (k / AV.lanes) * TAU + 0.45) : [];
  const skLanes = n === 5 ? Array.from({ length: SK.lanes }, (_, k) => (k / SK.lanes) * TAU + 1.3) : [];
  const BALLS = 14;
  const avMesh = n === 5 ? gfx.instanced(gfx.GEO.sphere, gfx.lambert("snowball", gfx.TEX.snow, {}), AV.lanes * BALLS, false) : null;
  if (avMesh) add(avMesh);
  const avs = avLanes.map((ang, k) => ({ k, ang, state: "idle", t: 0, y: top }));
  // lane marker poles where the path crosses a lane
  if (n === 5) {
    const poles = [];
    for (const [lanes, halfW, color] of [[avLanes, AV.halfW, "#ff3030"], [skLanes, 2.5, "#ffb400"]]) {
      for (const ang of lanes) {
        for (let y = 10; y < top - 10; y += 28) {
          const R = wallR(level.core, y) + 3.5;
          for (const side of [-1, 1]) {
            const da = (side * halfW) / R;
            poles.push([O[0] + Math.cos(ang + da) * R, y, O[2] + Math.sin(ang + da) * R, color]);
          }
        }
      }
    }
    const poleMesh = gfx.instanced(gfx.GEO.cyl, gfx.lambert("lanepole", null, { color: "#ffffff", emissive: "#330000" }), poles.length, true);
    const c = new THREE.Color();
    poles.forEach((p, i) => { gfx.setInst(poleMesh, i, p[0], p[1], p[2], 0.25, 9, 0.25); poleMesh.setColorAt(i, c.set(p[3])); });
    poleMesh.instanceMatrix.needsUpdate = true;
    if (poleMesh.instanceColor) poleMesh.instanceColor.needsUpdate = true;
    add(poleMesh);
    own.push({ dispose: () => poleMesh.dispose() });
  }
  const skiers = [];
  if (n === 5) {
    for (let k = 0; k < 3; k++) {
      const g = makeSkier(gfx, ["#ff2a2a", "#2a7bff", "#ffd400"][k]);
      g.visible = false;
      add(g);
      skiers.push({ g, on: false, lane: 0, y: 0, warn: 0 });
    }
  }
  const laneAngleOf = (p) => Math.atan2(p[2] - O[2], p[0] - O[0]);
  const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; return d; };
  const lanePoint = (ang, y, out = 3) => { const R = wallR(level.core, Math.max(0, y)) + out; return [O[0] + Math.cos(ang) * R, y, O[2] + Math.sin(ang) * R]; };

  function hit(cause) {
    stats.hits++;
    if (hooks.kill) hooks.kill(cause);
  }

  return {
    stats: () => ({ ...stats, live: drops.length, avalanches: stats.avalanches, skiersLive: skiers.filter((s) => s.on).length }),
    drops: () => drops.map((d) => ({ kind: d.kind, t: d.t, T: d.T, target: d.target.slice() })),

    // force one of each kind this level has (the smoke scenario's ticking check)
    poke(p) {
      if (n === 4) { launch("meteor", [p[0], p[1], p[2]]); launch("block", [p[0] + 6, p[1], p[2]]); launch("blob", [p[0], p[1], p[2] + 6]); }
      if (n === 6) launch("whale", [p[0] + 3, p[1], p[2]]);
      if (n === 5) { avs[0].state = "warn"; avs[0].t = 0; timers.ski = 0; }
    },

    update(dt, t, p, progress, dead, active) {
      clock += dt;
      const hf = Math.max(0, Math.min(1, p[1] / top));

      // --- spawn
      if (active && progress >= 1) {
        if (n === 4) {
          timers.drop -= dt;
          if (timers.drop <= 0) {
            timers.drop = lerp(HAZ.METEOR.every[0], HAZ.METEOR.every[1], hf) * (0.8 + rnd() * 0.4);
            launch(rnd() < 0.6 ? "meteor" : "blob", pickTarget(progress));
          }
          timers.block -= dt;
          if (timers.block <= 0) {
            timers.block = lerp(HAZ.BLOCK.every[0], HAZ.BLOCK.every[1], hf) * (0.8 + rnd() * 0.4);
            launch("block", pickTarget(progress));
          }
        }
        if (n === 6) {
          timers.whale -= dt;
          if (timers.whale <= 0) {
            timers.whale = lerp(HAZ.WHALE.every[0], HAZ.WHALE.every[1], hf) * (0.8 + rnd() * 0.4);
            launch("whale", pickTarget(progress));
          }
        }
        if (n === 5 && p[1] < top - 6) {
          timers.aval -= dt;
          if (timers.aval <= 0) {
            timers.aval = AV.every * (0.8 + rnd() * 0.4) * (1 - 0.35 * hf);
            // prefer a lane the climber is near, so it matters
            const pa = laneAngleOf(p);
            let best = avs[Math.floor(rnd() * avs.length)];
            if (rnd() < 0.6) for (const a of avs) if (Math.abs(angDiff(a.ang, pa)) < Math.abs(angDiff(best.ang, pa))) best = a;
            if (best.state === "idle") {
              best.state = "warn"; best.t = 0;
              best.y = Math.min(top, p[1] + 55);
              if (hooks.warn) hooks.warn("avalanche");
            }
          }
          timers.ski -= dt;
          if (timers.ski <= 0) {
            timers.ski = SK.every * (0.7 + rnd() * 0.6) * (1 - 0.3 * hf);
            const s = skiers.find((x) => !x.on);
            if (s) {
              s.on = true; s.warn = SK.warnS; s.lane = skLanes[Math.floor(rnd() * skLanes.length)];
              s.y = Math.min(top, p[1] + 45);
              stats.skiers++;
              if (hooks.warn) hooks.warn("skier");
            }
          }
        }
      }

      // --- drops
      for (let k = drops.length - 1; k >= 0; k--) {
        const d = drops[k];
        d.t += dt;
        const f = Math.min(1, d.t / d.T);
        // ring: shrinks onto the target as it arrives
        const rr = d.radius * (1.6 - 0.6 * f);
        gfx.setInst(ringMesh, d.ring, d.target[0], d.target[1] + 0.15, d.target[2], rr, 1, rr);
        gfx.setInst(fillMesh, d.ring, d.target[0], d.target[1] + 0.12, d.target[2], d.radius * f, 1, d.radius * f);
        // the falling thing: eased in so it is visible coming the whole time
        const e = f * f;
        const x = d.from[0] + (d.target[0] - d.from[0]) * (d.kind === "blob" ? f : e);
        const z = d.from[2] + (d.target[2] - d.from[2]) * (d.kind === "blob" ? f : e);
        const y = d.kind === "blob" ? d.from[1] + (d.target[1] - d.from[1]) * f + Math.sin(f * Math.PI) * 18 : d.from[1] + (d.target[1] - d.from[1]) * e;
        if (d.kind === "meteor") {
          gfx.setInst(meteorMesh, d.slot, x, y + 1.2, z, 1.6, 1.6, 1.6, clock * 3 + d.spin, clock * 2, 0);
          if (rnd() < 0.7) sparks.spawn(x, y + 1.2, z, (rnd() - 0.5) * 3, 2, (rnd() - 0.5) * 3, 0.6);
        } else if (d.kind === "blob") {
          gfx.setInst(blobMesh, d.slot, x, y + 1, z, 1.2, 1.4, 1.2);
          if (rnd() < 0.5) sparks.spawn(x, y + 1, z, 0, -3, 0, 0.5);
        } else if (d.kind === "block") {
          gfx.setInst(blockMesh, d.slot, x, y + 1.5, z, 2.6, 2.6, 2.6, clock + d.spin, d.spin, clock * 0.7);
        } else if (d.kind === "whale") {
          const g = whales[d.slot];
          g.visible = true;
          g.position.set(x, y + 1.5, z);
          g.rotation.set(-0.6 - f * 0.5, d.spin, Math.sin(clock * 3) * 0.2);
          const tail = g.userData.tail;
          if (tail) tail.rotation.x = Math.sin(clock * 10) * 0.5;
        }
        if (d.t >= d.T) {
          // impact
          const dx = p[0] - d.target[0], dz = p[2] - d.target[2];
          const dy = p[1] - d.target[1];
          if (!dead && Math.hypot(dx, dz) < d.radius + 0.8 && dy > -2 && dy < 6) {
            hit(d.kind === "whale" ? "a falling whale" : d.kind === "block" ? "a falling rock" : d.kind === "blob" ? "lava" : "a meteor");
          }
          if (d.kind === "meteor") { burst(d.target[0], d.target[1], d.target[2], 40, 20, 0.9); meteorMesh && gfx.hideInst(meteorMesh, d.slot); }
          else if (d.kind === "blob") { burst(d.target[0], d.target[1], d.target[2], 26, 12, 0.8); gfx.hideInst(blobMesh, d.slot); }
          else if (d.kind === "block") {
            gfx.hideInst(blockMesh, d.slot);
            if (rnd() < 0.5) { spawnShards(d.target[0], d.target[1], d.target[2], HAZ.BLOCK.shards, 0.7, 14); stats.shattered++; }
            else { spawnShards(d.target[0], d.target[1], d.target[2], 4, 1.6, 6); stats.crashed++; }
            burst(d.target[0], d.target[1], d.target[2], 14, 8, 0.6);
          } else if (d.kind === "whale") {
            whales[d.slot].visible = false;
            burst(d.target[0], d.target[1], d.target[2], 60, 16, 1.2);
          }
          if (Math.hypot(dx, dz) < 30) ctx.engine.camera.shake(0.5, 0.35);
          gfx.hideInst(ringMesh, d.ring);
          gfx.hideInst(fillMesh, d.ring);
          slotsUsed[d.kind].delete(d.slot);
          drops.splice(k, 1);
        }
      }
      ringMesh.instanceMatrix.needsUpdate = true;
      fillMesh.instanceMatrix.needsUpdate = true;
      if (n === 4) { meteorMesh.instanceMatrix.needsUpdate = true; blobMesh.instanceMatrix.needsUpdate = true; blockMesh.instanceMatrix.needsUpdate = true; }

      // --- shards
      for (let i = 0; i < SHARD_MAX; i++) {
        const s = shards[i];
        if (!s) continue;
        s.life -= dt;
        if (s.life <= 0) { shards[i] = null; gfx.hideInst(shardMesh, i); continue; }
        s.v[1] -= 70 * dt;
        s.p[0] += s.v[0] * dt; s.p[1] += s.v[1] * dt; s.p[2] += s.v[2] * dt;
        s.r[0] += s.w[0] * dt; s.r[1] += s.w[1] * dt;
        const sc = s.s * Math.min(1, s.life * 2);
        gfx.setInst(shardMesh, i, s.p[0], s.p[1], s.p[2], sc, sc, sc, s.r[0], s.r[1], 0);
      }
      shardMesh.instanceMatrix.needsUpdate = true;

      // --- avalanches
      for (const a of avs) {
        if (a.state === "idle") { for (let b = 0; b < BALLS; b++) gfx.hideInst(avMesh, a.k * BALLS + b); continue; }
        a.t += dt;
        if (a.state === "warn") {
          if (a.t < AV.warnS && Math.floor(a.t * 6) % 2 === 0) ctx.engine.camera.shake(0.15, 0.1);
          if (a.t >= AV.warnS) { a.state = "run"; a.t = 0; stats.avalanches++; }
        }
        const y = a.state === "run" ? a.y - AV.speed * a.t : a.y;
        for (let b = 0; b < BALLS; b++) {
          const off = ((b / (BALLS - 1)) - 0.5) * 2 * AV.halfW;
          const R = wallR(level.core, Math.max(0, y)) + 3;
          const ang = a.ang + off / R;
          const by = y + ((b * 37) % 5) * 0.8 + (a.state === "run" ? Math.abs(Math.sin(a.t * 6 + b)) * 1.5 : 0);
          const s = 2 + ((b * 13) % 3);
          gfx.setInst(avMesh, a.k * BALLS + b, O[0] + Math.cos(ang) * R, by + s * 0.5, O[2] + Math.sin(ang) * R, s, s, s, a.t * 4 + b, 0, 0);
        }
        if (a.state === "run") {
          if (rnd() < 0.8) { const q = lanePoint(a.ang + (rnd() - 0.5) * 0.1, y + 2); sparks.spawn(q[0], q[1], q[2], (rnd() - 0.5) * 8, 6 + rnd() * 6, (rnd() - 0.5) * 8, 0.8); }
          // in the lane, at the height of the snow = buried
          const R = wallR(level.core, Math.max(0, p[1])) + 3;
          const lateral = Math.abs(angDiff(laneAngleOf(p), a.ang)) * R;
          if (!dead && lateral < AV.halfW + 0.5 && p[1] > y - 3 && p[1] < y + AV.thick) hit("an avalanche");
          if (y < -10) a.state = "idle";
        }
      }
      if (avMesh) avMesh.instanceMatrix.needsUpdate = true;

      // --- skiers
      for (const s of skiers) {
        if (!s.on) continue;
        if (s.warn > 0) {
          s.warn -= dt;
          // the warning: the skier stands at the top of the lane, poles up
          const q = lanePoint(s.lane, s.y, 3.5);
          s.g.visible = true;
          s.g.position.set(q[0], q[1], q[2]);
          s.g.rotation.set(0, -s.lane, 0);
          continue;
        }
        // along the slope: down 1 for every (radius change) out
        s.y -= SK.speed * dt * 0.7;
        const q = lanePoint(s.lane, s.y, 3.5);
        s.g.position.set(q[0], q[1], q[2]);
        s.g.rotation.set(0.5, -s.lane, Math.sin(clock * 20) * 0.08);
        if (rnd() < 0.9) sparks.spawn(q[0], q[1], q[2], (rnd() - 0.5) * 6, 3 + rnd() * 4, (rnd() - 0.5) * 6, 0.5);
        if (!dead && Math.hypot(p[0] - q[0], p[1] + 2 - q[1] - 1.5, p[2] - q[2]) < SK.radius + 1) hit("a speeding skier");
        if (s.y < -5) { s.on = false; s.g.visible = false; }
      }

      sparks.update(dt, n === 5 ? 20 : 30, 0.6);
    },

    // a respawn clears what is in the air (you should not die twice to one meteor)
    reset() {
      for (const d of drops) {
        gfx.hideInst(ringMesh, d.ring); gfx.hideInst(fillMesh, d.ring);
        if (d.kind === "meteor") gfx.hideInst(meteorMesh, d.slot);
        if (d.kind === "blob") gfx.hideInst(blobMesh, d.slot);
        if (d.kind === "block") gfx.hideInst(blockMesh, d.slot);
        if (d.kind === "whale") whales[d.slot].visible = false;
        slotsUsed[d.kind].delete(d.slot);
      }
      drops.length = 0;
      for (const a of avs) a.state = "idle";
      for (const s of skiers) { s.on = false; s.g.visible = false; }
      timers.drop = 2.5; timers.block = 4; timers.whale = 3; timers.aval = 6; timers.ski = 3;
    },

    destroy() {
      for (const id of ids) { try { parts.remove(id); } catch { /* gone */ } }
      ids.length = 0;
      for (const o of own) { try { o.dispose(); } catch { /* fine */ } }
      for (const m of [ringMesh, fillMesh, shardMesh, meteorMesh, blobMesh, blockMesh, avMesh]) { if (m) { try { m.dispose(); } catch { /* fine */ } } }
      for (const g of whales.concat(skiers.map((s) => s.g))) disposeGroup(g);
    },
  };
}

function disposeGroup(g) {
  g.traverse((o) => { if (o.isMesh && o.userData.ownGeo) o.geometry.dispose(); });
}

// A cartoon whale: blue-grey body, pale belly, a tail you can see flapping, one surprised eye.
function makeWhale(gfx) {
  const THREE = gfx.THREE;
  const g = new THREE.Group();
  const body = gfx.lambert("whale", null, { color: "#4a6f96" });
  const belly = gfx.lambert("whale-belly", null, { color: "#dbe7f2" });
  const dark = gfx.lambert("whale-eye", null, { color: "#0a0a0a" });
  const m = (geo, mat, s, p, r) => { const o = new THREE.Mesh(geo, mat); o.scale.set(...s); o.position.set(...p); if (r) o.rotation.set(...r); g.add(o); return o; };
  m(gfx.GEO.sphere, body, [5, 2.6, 2.8], [0, 0, 0]);
  m(gfx.GEO.sphere, belly, [4.4, 1.6, 2.4], [0.2, -1.0, 0]);
  const tail = new THREE.Group();
  tail.position.set(-4.8, 0.3, 0);
  const t1 = new THREE.Mesh(gfx.GEO.cone, body); t1.scale.set(1.2, 3, 0.4); t1.rotation.set(0, 0, 1.0); t1.position.set(-0.6, 0.9, 0);
  const t2 = new THREE.Mesh(gfx.GEO.cone, body); t2.scale.set(1.2, 3, 0.4); t2.rotation.set(0, 0, 2.1); t2.position.set(-0.6, -0.9, 0);
  tail.add(t1, t2);
  g.add(tail);
  g.userData.tail = tail;
  m(gfx.GEO.cone, body, [0.9, 2, 0.3], [0.8, -1.5, 2.2], [0.9, 0, 0]);
  m(gfx.GEO.cone, body, [0.9, 2, 0.3], [0.8, -1.5, -2.2], [-0.9, 0, 0]);
  m(gfx.GEO.sphere, dark, [0.35, 0.35, 0.35], [3.3, 0.5, 1.9]);
  m(gfx.GEO.sphere, dark, [0.35, 0.35, 0.35], [3.3, 0.5, -1.9]);
  m(gfx.GEO.box, dark, [1.6, 0.12, 4.2], [4.2, -0.5, 0]);
  g.scale.set(0.9, 0.9, 0.9);
  return g;
}

// A skier going WAY too fast: bright suit, goggles, skis and poles.
function makeSkier(gfx, suit) {
  const THREE = gfx.THREE;
  const g = new THREE.Group();
  const s = gfx.lambert("skisuit-" + suit, null, { color: suit, emissive: "#220000" });
  const skin = gfx.lambert("skin", null, { color: "#f2c9a0" });
  const black = gfx.lambert("goggle", null, { color: "#111111" });
  const ski = gfx.lambert("ski", null, { color: "#f4f4f4" });
  const m = (geo, mat, sc, p) => { const o = new THREE.Mesh(geo, mat); o.scale.set(...sc); o.position.set(...p); g.add(o); return o; };
  m(gfx.GEO.box, s, [1.2, 1.8, 0.9], [0, 2.4, 0]);
  m(gfx.GEO.box, s, [0.5, 1.4, 0.5], [0, 0.9, 0.3]);
  m(gfx.GEO.box, s, [0.5, 1.4, 0.5], [0, 0.9, -0.3]);
  m(gfx.GEO.sphere, skin, [0.55, 0.55, 0.55], [0, 3.7, 0]);
  m(gfx.GEO.box, black, [0.3, 0.25, 0.9], [0.45, 3.75, 0]);
  m(gfx.GEO.box, ski, [3.6, 0.12, 0.3], [0.4, 0.1, 0.35]);
  m(gfx.GEO.box, ski, [3.6, 0.12, 0.3], [0.4, 0.1, -0.35]);
  m(gfx.GEO.cyl, black, [0.06, 2.4, 0.06], [-0.4, 1.6, 0.8]);
  m(gfx.GEO.cyl, black, [0.06, 2.4, 0.06], [-0.4, 1.6, -0.8]);
  return g;
}
