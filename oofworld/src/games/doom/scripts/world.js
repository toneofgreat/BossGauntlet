// src/games/doom/scripts/world.js — turns one buildLevel() result into a live mountain:
// invisible engine parts for every collider (anchored, so physics is the engine's), and
// instanced / merged meshes for everything you see. Exactly one level is live at a time;
// destroy() removes every part and disposes every per-level GPU object it made.

import { levelOrigin } from "./layout.js";
import { SWING } from "./swing.js";

const LOOK = {
  grass: { tex: "rock", side: "#8d8577", top: "#5aa845", sideVar: 0.18 },
  sand: { tex: "sandstone", side: "#d6ad62", top: "#e8c886", sideVar: 0.08 },
  ice: { tex: "ice", side: "#9fdcff", top: "#ffffff", sideVar: 0.12 },
  basalt: { tex: "basalt", side: "#3a302c", top: "#2a221f", sideVar: 0.2 },
  snow: { tex: "rock", side: "#7f7a76", top: "#f7fbff", sideVar: 0.18 },
  crystal: { tex: "crystal", side: "#4a2780", top: "#8f5cff", sideVar: 0.25 },
};

const NODE_TEX = { rock: "rock", sand: "sandstone", ice: "ice", basalt: "basalt", snow: "snow", crystal: "crystal", speed: "speed", jump: "jump" };

export function buildWorld(ctx, gfx, level, meta) {
  const THREE = gfx.THREE;
  const O = levelOrigin(level.n);
  const parts = ctx.engine.parts;
  const ids = [];
  const own = [];               // per-level geometries/materials to dispose
  const nodeByPart = new Map(); // engine part id -> node index
  const look = LOOK[level.core.look] || LOOK.grass;
  const rnd = gfx.rng(level.n * 977);
  const add = (obj) => { ids.push(parts.addCustom(obj)); return obj; };
  const mk = (def) => { const id = parts.create(def); ids.push(id); return id; };

  // ---- colliders ------------------------------------------------------------------------
  const H = level.nodeH;
  for (const nd of level.nodes) {
    const big = nd.kind === "camp";
    const h = big ? nd.top : H;
    const behaviors = [];
    if (nd.pad && nd.pad.power) behaviors.push({ type: "bounce", power: nd.pad.power });
    if (nd.kind === "summit" && !level.prof.arena) behaviors.push({ type: "touchEvent", event: "doom-summit", cooldownS: 2 });
    const id = mk({
      id: `doom${level.n}_n${nd.i}`,
      shape: nd.shape === "cyl" ? "cylinder" : "box",
      size: [nd.r * 2, h, nd.r * 2],
      position: [O[0] + nd.x, nd.top - h / 2, O[2] + nd.z],
      color: "#888888", material: "plastic", transparency: 1, anchored: true, canCollide: true, behaviors,
    });
    nodeByPart.set(id, nd.i);
  }
  for (const t of level.tiers) {
    mk({
      id: `doom${level.n}_t${t.k}`,
      shape: level.core.shape === "pyramid" ? "box" : "cylinder",
      size: [t.r * 2, t.y1 - t.y0, t.r * 2],
      position: [O[0], (t.y0 + t.y1) / 2, O[2]],
      color: "#888888", material: "plastic", transparency: 1, anchored: true, canCollide: true, behaviors: [],
    });
  }
  const deadly = level.ground === "water" || level.ground === "lava";
  let groundPart = null;
  if (level.ground !== "void") {
    groundPart = mk({
      id: `doom${level.n}_ground`, shape: "cylinder", size: [1000, 2, 1000], position: [O[0], deadly ? -0.7 : -1, O[2]],
      color: "#888888", material: "plastic", transparency: 1, anchored: true, canCollide: true,
      behaviors: deadly ? [{ type: "kill" }] : [],
    });
  }
  // the way home: a glowing pad on the camp rock's edge
  const camp = level.nodes[0];
  const homeAt = [O[0] + camp.x + camp.r - 2.2, camp.top + 0.15, O[2] + camp.z + camp.r * 0.45];
  mk({
    id: `doom${level.n}_home`, shape: "cylinder", size: [3, 0.3, 3], position: homeAt,
    color: "#ffd54a", material: "neon", transparency: 0.1, anchored: true, canCollide: false,
    behaviors: [{ type: "touchEvent", event: "doom-home", cooldownS: 2 }],
  });

  // ---- the mountain core: one merged, vertex-coloured mesh -------------------------------
  {
    const geos = [];
    const sideC = new THREE.Color(look.side);
    const topC = new THREE.Color(look.top);
    const glow = new THREE.Color("#ff6a1a");
    for (const t of level.tiers) {
      const h = t.y1 - t.y0;
      let g;
      if (level.core.shape === "pyramid") {
        g = new THREE.BoxGeometry(t.r * 2, h, t.r * 2, 6, 2, 6);
      } else {
        const seg = Math.max(18, Math.min(44, Math.round(t.r * 0.7)));
        g = new THREE.CylinderGeometry(t.r, t.r * 1.025, h, seg, 3);
        const pos = g.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
          const rad = Math.hypot(x, z);
          if (rad > t.r * 0.9 && y < h / 2 - 0.01) {
            const a = Math.atan2(z, x);
            const k = 1 + 0.035 * Math.sin(a * 7 + t.k * 1.7) + 0.025 * Math.sin(a * 13 + y * 0.4);
            pos.setXYZ(i, x * k, y, z * k);
          }
        }
        g.computeVertexNormals();
      }
      // world-ish UVs so the texture tiles at a constant size on every tier
      const uv = g.attributes.uv;
      const circ = level.core.shape === "pyramid" ? 4 : (2 * Math.PI * t.r) / 14;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * circ, uv.getY(i) * (h / 14));
      g.translate(0, (t.y0 + t.y1) / 2, 0);
      const top = t.y1;
      gfx.paint(g, (c, x, y, z) => {
        const n = rnd() * look.sideVar;
        if (y > top - 0.05) c.copy(topC).offsetHSL(0, 0, (rnd() - 0.5) * 0.06);
        else c.copy(sideC).offsetHSL(0, 0, n - look.sideVar / 2);
        // volcano: glowing cracks running down the sides
        if (level.core.shape === "volcano" && y < top - 0.05 && Math.sin(Math.atan2(z, x) * 9 + y * 0.05) > 0.93) c.copy(glow);
      });
      geos.push(g);
    }
    const geo = gfx.merge(geos);
    own.push(geo);
    const mat = new THREE.MeshLambertMaterial({ map: gfx.TEX[look.tex], vertexColors: true });
    own.push(mat);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(O[0], 0, O[2]);
    add(mesh);
  }

  // ---- path rocks: one InstancedMesh per look ------------------------------------------
  const groups = new Map();
  for (const nd of level.nodes) {
    let key;
    if (nd.kind === "camp" || nd.kind === "summit" || nd.kind === "cp") key = (nd.shape === "box" ? "box:" : "slab:") + (nd.kind === "summit" && !level.prof.arena ? "gold" : level.core.look);
    else if (nd.pad && nd.pad.speed) key = "pad:speed";
    else if (nd.pad && nd.pad.power) key = "pad:jump";
    else key = (nd.shape === "box" ? "box:" : "rock:") + (NODE_TEX[nd.kind] || "rock");
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(nd);
  }
  const cpMarks = [];
  for (const [key, list] of groups) {
    const [geoKey, texKey] = key.split(":");
    const geo = geoKey === "box" ? gfx.GEO.box : geoKey === "slab" ? gfx.GEO.slab : geoKey === "pad" ? gfx.GEO.cyl : gfx.GEO.rock;
    let mat;
    if (texKey === "gold") mat = gfx.lambert("gold", null, { color: "#ffd54a", emissive: "#5a3c00" });
    else if (texKey === "speed") mat = gfx.lambert("speedpad", gfx.TEX.speed, { emissive: "#0d5a2c" });
    else if (texKey === "jump") mat = gfx.lambert("jumppad", gfx.TEX.jump, { emissive: "#5a0d4a" });
    else {
      const tk = texKey === "grass" ? "rock" : texKey === "sand" ? "sandstone" : texKey;
      mat = gfx.lambert("node-" + tk, gfx.TEX[tk] || gfx.TEX.rock, { emissive: tk === "crystal" ? "#2a1050" : "#000000" });
    }
    const mesh = gfx.instanced(geo, mat, list.length, true);
    const col = new THREE.Color();
    list.forEach((nd, k) => {
      const h = nd.kind === "camp" ? nd.top + 1 : H;
      gfx.setInst(mesh, k, O[0] + nd.x, nd.top - h / 2, O[2] + nd.z, nd.r, h, nd.r, 0, geoKey === "box" ? 0 : rnd() * 6.28, 0);
      col.set(level.n === 1 && geoKey === "rock" ? (rnd() < 0.3 ? "#9aa07a" : "#b0a898") : "#ffffff").offsetHSL(0, 0, (rnd() - 0.5) * 0.12);
      if (nd.kind === "cp") col.set("#ffffff");
      mesh.setColorAt(k, col);
      if (nd.cp !== undefined && nd.kind !== "camp") cpMarks.push(nd);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    add(mesh);
  }

  // ---- checkpoint flags (grey until reached, then green) --------------------------------
  const flagPole = gfx.instanced(gfx.GEO.cyl, gfx.lambert("flagpole", null, { color: "#dddddd" }), cpMarks.length, false);
  const flag = gfx.instanced(gfx.GEO.box, gfx.lambert("flag", null, { color: "#ffffff", emissive: "#111111" }), cpMarks.length, true);
  const flagIndex = new Map();
  cpMarks.forEach((nd, k) => {
    const a = Math.atan2(nd.z, nd.x);
    const px = O[0] + nd.x + Math.cos(a) * nd.r * 0.55, pz = O[2] + nd.z + Math.sin(a) * nd.r * 0.55;
    gfx.setInst(flagPole, k, px, nd.top + 3, pz, 0.12, 6, 0.12);
    gfx.setInst(flag, k, px + 0.9 * Math.cos(a + 1.57), nd.top + 5.2, pz + 0.9 * Math.sin(a + 1.57), 1.8, 1.1, 0.08, 0, -(a + 1.57), 0);
    flag.setColorAt(k, new THREE.Color(nd.kind === "summit" ? "#ffd54a" : "#9a9a9a"));
    flagIndex.set(nd.cp, k);
  });
  flagPole.instanceMatrix.needsUpdate = true;
  flag.instanceMatrix.needsUpdate = true;
  if (flag.instanceColor) flag.instanceColor.needsUpdate = true;
  if (cpMarks.length) { add(flagPole); add(flag); }

  function markCheckpoint(cp) {
    const k = flagIndex.get(cp);
    if (k === undefined) return;
    flag.setColorAt(k, new THREE.Color("#3dff6a"));
    if (flag.instanceColor) flag.instanceColor.needsUpdate = true;
  }

  // ---- ground -----------------------------------------------------------------------------
  {
    let mat;
    if (level.ground === "lava") mat = gfx.basic("lava-ground", { map: gfx.TEX.lava, color: "#ffffff" });
    else if (level.ground === "water") mat = gfx.lambert("water", gfx.TEX.water, { transparent: true, opacity: 0.92, emissive: "#0a2a44" });
    else if (level.ground === "sand") mat = gfx.lambert("sand-ground", gfx.TEX.sand, {});
    else if (level.ground === "snow") mat = gfx.lambert("snow-ground", gfx.TEX.snow, {});
    else if (level.ground === "grass") mat = gfx.lambert("grass-ground", gfx.TEX.grass, {});
    if (mat) {
      const g = new THREE.CircleGeometry(900, 48);
      g.rotateX(-Math.PI / 2);
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 90, uv.getY(i) * 90);
      own.push(g);
      const m = new THREE.Mesh(g, mat);
      m.position.set(O[0], deadly ? -0.1 : 0, O[2]);
      add(m);
    }
  }

  // ---- the summit: a beacon you can see from the bottom ------------------------------------
  const sm = level.summit;
  {
    const beamGeo = new THREE.CylinderGeometry(1.2, 2.2, 140, 12, 1, true);
    own.push(beamGeo);
    const beamMat = new THREE.MeshBasicMaterial({ color: level.n === 6 ? "#d08cff" : "#ffe680", transparent: true, opacity: 0.28, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    own.push(beamMat);
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(O[0] + sm.x, sm.top + 70, O[2] + sm.z);
    add(beam);
    const trophy = new THREE.Group();
    const gold = gfx.lambert("gold", null, { color: "#ffd54a", emissive: "#5a3c00" });
    const cup = new THREE.Mesh(gfx.GEO.cone, gold); cup.scale.set(1.4, 2, 1.4); cup.rotation.x = Math.PI; cup.position.y = 3.2;
    const stem = new THREE.Mesh(gfx.GEO.cyl, gold); stem.scale.set(0.3, 1.6, 0.3); stem.position.y = 1.4;
    const base = new THREE.Mesh(gfx.GEO.box, gold); base.scale.set(1.8, 0.5, 1.8); base.position.y = 0.3;
    trophy.add(cup, stem, base);
    const tOff = level.prof.arena ? [0, 0, -level.summit.r + 4] : [0, 0, 0];
    trophy.position.set(O[0] + sm.x + tOff[0], sm.top, O[2] + sm.z + tOff[2]);
    add(trophy);
  }

  // ---- the camp sign ---------------------------------------------------------------------
  {
    const lv = meta;
    const s = gfx.sign(`LEVEL ${level.n}\n${lv ? lv.name.toUpperCase() : ""}`, 10, 4, "#ffffff", "rgba(10,10,20,0.7)", 64);
    s.mesh.position.set(O[0] + camp.x + camp.r - 1, camp.top + 4.5, O[2] + camp.z - camp.r * 0.6);
    s.mesh.rotation.y = -Math.PI / 2;
    own.push(s);
    add(s.mesh);
  }

  // ---- vines (one rope + leaf knots each; the rope is re-posed while you swing) ----------
  const vineRope = gfx.instanced(gfx.GEO.cyl, gfx.lambert("vine", null, { color: "#3f8a31", emissive: "#0c2a08" }), Math.max(1, level.vines.length), false);
  const vineLeaf = gfx.instanced(gfx.GEO.ico, gfx.lambert("leaf", null, { color: "#5cc443" }), Math.max(1, level.vines.length * 5), false);
  const branch = gfx.instanced(gfx.GEO.box, gfx.lambert("branch", null, { color: "#6b4a2b" }), Math.max(1, level.vines.length), false);
  const up = new THREE.Vector3(0, 1, 0);
  const tmpQ = new THREE.Quaternion();
  const tmpP = new THREE.Vector3();
  const tmpS = new THREE.Vector3();
  function poseVine(k, hand) {
    const v = level.vines[k];
    const a = [O[0] + v.anchor[0], v.anchor[1], O[2] + v.anchor[2]];
    const dir = new THREE.Vector3(hand[0] - a[0], hand[1] - a[1], hand[2] - a[2]);
    const len = dir.length() || 1;
    dir.normalize();
    tmpQ.setFromUnitVectors(up, dir.clone().negate());
    tmpP.set((a[0] + hand[0]) / 2, (a[1] + hand[1]) / 2, (a[2] + hand[2]) / 2);
    tmpS.set(0.16, len, 0.16);
    gfx.setInstQ(vineRope, k, tmpP, tmpQ, tmpS);
    for (let j = 0; j < 5; j++) {
      const f = (j + 0.5) / 5;
      gfx.setInst(vineLeaf, k * 5 + j, a[0] + (hand[0] - a[0]) * f + (j % 2 ? 0.25 : -0.25), a[1] + (hand[1] - a[1]) * f, a[2] + (hand[2] - a[2]) * f, 0.45, 0.3, 0.45, j, j * 1.3, 0);
    }
    vineRope.instanceMatrix.needsUpdate = true;
    vineLeaf.instanceMatrix.needsUpdate = true;
  }
  function restVine(k) {
    const v = level.vines[k];
    poseVine(k, [O[0] + v.anchor[0], v.anchor[1] - v.length, O[2] + v.anchor[2]]);
  }
  level.vines.forEach((v, k) => {
    restVine(k);
    // the branch: from the mountain wall out to the anchor
    const ax = v.anchor[0], az = v.anchor[2];
    const d = Math.hypot(ax, az) || 1;
    const wallD = Math.max(1, d - 12);
    const mx = (ax / d) * (wallD + d) / 2, mz = (az / d) * (wallD + d) / 2;
    gfx.setInst(branch, k, O[0] + mx, v.anchor[1] + 0.3, O[2] + mz, d - wallD + 1.5, 0.7, 0.7, 0, -Math.atan2(az, ax), 0);
  });
  branch.instanceMatrix.needsUpdate = true;
  if (level.vines.length) { add(vineRope); add(vineLeaf); add(branch); }

  // ---- scenery ---------------------------------------------------------------------------
  const scenery = buildScenery(gfx, level, O, rnd, own);
  for (const obj of scenery.objects) add(obj);

  return {
    level, origin: O, nodeByPart, groundPart, markCheckpoint, poseVine, restVine,
    update(dt, t, p, wind) { scenery.update(dt, t, p, wind); if (level.ground === "lava") gfx.TEX.lava.offset.set(t * 0.01, t * 0.004); },
    destroy() {
      for (const id of ids) { try { parts.remove(id); } catch { /* gone */ } }
      ids.length = 0;
      for (const o of own) { try { o.dispose(); } catch { /* fine */ } }
      own.length = 0;
      scenery.dispose();
      for (const m of [flagPole, flag, vineRope, vineLeaf, branch]) { try { m.dispose(); } catch { /* fine */ } }
    },
  };
}

// Per-level dressing: a few instanced meshes and at most two particle clouds.
function buildScenery(gfx, level, O, rnd, own) {
  const THREE = gfx.THREE;
  const objects = [];
  const clouds = [];
  const ticks = [];
  const n = level.n;
  const baseR = level.core.baseR;
  const ring = (count, r0, r1, fn) => {
    for (let i = 0; i < count; i++) {
      const a = rnd() * Math.PI * 2, r = r0 + rnd() * (r1 - r0);
      fn(i, O[0] + Math.cos(a) * r, O[2] + Math.sin(a) * r, a);
    }
  };
  const inst = (geo, mat, count) => { const m = gfx.instanced(geo, mat, count, true); objects.push(m); own.push({ dispose: () => m.dispose() }); return m; };
  const col = new THREE.Color();

  if (n === 1) {
    const trunks = inst(gfx.GEO.cyl, gfx.lambert("trunk", null, { color: "#7a5230" }), 70);
    const tops = inst(gfx.GEO.cone, gfx.lambert("pine", null, { color: "#2f7d32" }), 140);
    ring(70, baseR + 26, baseR + 140, (i, x, z) => {
      const s = 0.8 + rnd() * 0.9;
      gfx.setInst(trunks, i, x, 2 * s, z, 0.6 * s, 4 * s, 0.6 * s);
      gfx.setInst(tops, i * 2, x, 7 * s, z, 3.2 * s, 7 * s, 3.2 * s);
      gfx.setInst(tops, i * 2 + 1, x, 10.5 * s, z, 2.2 * s, 5 * s, 2.2 * s);
      col.set("#2f7d32").offsetHSL(0, 0, (rnd() - 0.5) * 0.12);
      tops.setColorAt(i * 2, col); tops.setColorAt(i * 2 + 1, col);
    });
    trunks.instanceMatrix.needsUpdate = true; tops.instanceMatrix.needsUpdate = true;
    if (tops.instanceColor) tops.instanceColor.needsUpdate = true;
  } else if (n === 2) {
    const dunes = inst(gfx.GEO.sphere, gfx.lambert("dune", gfx.TEX.sand, {}), 40);
    ring(40, baseR + 40, baseR + 260, (i, x, z) => {
      const s = 12 + rnd() * 26;
      gfx.setInst(dunes, i, x, -s * 0.72, z, s * 1.6, s, s);
    });
    dunes.instanceMatrix.needsUpdate = true;
    // the desert fog: drifting sand motes around the climber (wind blows them harder)
    const sand = gfx.particles(500, "#e8c886", 0.55, { opacity: 0.55 });
    objects.push(sand.object);
    clouds.push(sand);
    ticks.push((dt, t, p, wind) => {
      if (!p) return;
      const w = wind || [0, 0, 0];
      const k = 3 + Math.round(Math.hypot(w[0], w[2]) * 1.2);
      for (let j = 0; j < k; j++) {
        sand.spawn(p[0] + (rnd() - 0.5) * 50 - w[0] * 2, p[1] + rnd() * 14 - 2, p[2] + (rnd() - 0.5) * 50 - w[2] * 2,
          w[0] * 3 + (rnd() - 0.5) * 2, (rnd() - 0.5) * 1.5, w[2] * 3 + (rnd() - 0.5) * 2, 2.5);
      }
      sand.update(dt, 0, 0);
    });
  } else if (n === 3) {
    const bergs = inst(gfx.GEO.ico, gfx.lambert("berg", gfx.TEX.ice, {}), 36);
    ring(36, baseR + 30, baseR + 240, (i, x, z) => {
      const s = 4 + rnd() * 12;
      gfx.setInst(bergs, i, x, s * 0.2, z, s, s * 0.8, s * 1.2, rnd(), rnd() * 6, 0);
    });
    bergs.instanceMatrix.needsUpdate = true;
    const snow = gfx.particles(400, "#ffffff", 0.45, { opacity: 0.85 });
    objects.push(snow.object);
    clouds.push(snow);
    ticks.push(snowTick(snow, rnd, 3));
  } else if (n === 4) {
    // lava pool in the crater and an eruption fountain
    const top = level.coreTop;
    const pool = new THREE.Mesh(new THREE.CircleGeometry(level.core.topR * 0.8, 32), gfx.basic("lava-pool", { map: gfx.TEX.lava, color: "#ffffff" }));
    own.push(pool.geometry);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(O[0], top + 0.2, O[2]);
    objects.push(pool);
    const sparks = gfx.particles(500, "#ffb02e", 1.2, { additive: true });
    const smoke = gfx.particles(160, "#3a2a26", 9, { opacity: 0.45 });
    objects.push(sparks.object, smoke.object);
    ticks.push((dt) => {
      for (let k = 0; k < 6; k++) {
        const a = rnd() * 6.28, sp = 8 + rnd() * 18;
        sparks.spawn(O[0] + Math.cos(a) * 3, top + 1, O[2] + Math.sin(a) * 3, Math.cos(a) * sp * 0.5, 45 + rnd() * 40, Math.sin(a) * sp * 0.5, 2.4);
      }
      if (rnd() < 0.4) smoke.spawn(O[0] + (rnd() - 0.5) * 10, top + 4, O[2] + (rnd() - 0.5) * 10, (rnd() - 0.5) * 3, 10 + rnd() * 6, (rnd() - 0.5) * 3, 8);
      sparks.update(dt, 60, 0.2);
      smoke.update(dt, -1, 0.1);
    });
    // lava rivers glowing down the slope
    const rivers = inst(gfx.GEO.box, gfx.basic("lava-river", { map: gfx.TEX.lava, color: "#ffffff" }), 8);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.3;
      const r0 = level.core.topR, r1 = baseR + 30;
      const len = Math.hypot(r1 - r0, top);
      const mid = (r0 + r1) / 2;
      gfx.setInst(rivers, i, O[0] + Math.cos(a) * mid, top / 2, O[2] + Math.sin(a) * mid, len, 0.4, 2.2, 0, -a, -Math.atan2(top, r1 - r0));
    }
    rivers.instanceMatrix.needsUpdate = true;
  } else if (n === 5) {
    const peaks = inst(gfx.GEO.cone, gfx.lambert("peak", gfx.TEX.snow, {}), 12);
    ring(12, baseR + 260, baseR + 520, (i, x, z) => {
      const s = 80 + rnd() * 120;
      gfx.setInst(peaks, i, x, s / 2, z, s * 0.8, s, s * 0.8, 0, rnd() * 6, 0);
    });
    peaks.instanceMatrix.needsUpdate = true;
    const snow = gfx.particles(500, "#ffffff", 0.5, { opacity: 0.85 });
    objects.push(snow.object);
    clouds.push(snow);
    ticks.push(snowTick(snow, rnd, 5));
  } else if (n === 6) {
    const starGeo = new THREE.BufferGeometry();
    const sp = new Float32Array(900 * 3);
    for (let i = 0; i < 900; i++) {
      const u = rnd() * 2 - 1, a = rnd() * Math.PI * 2, r = 520;
      const s = Math.sqrt(1 - u * u);
      sp[i * 3] = O[0] + Math.cos(a) * s * r; sp[i * 3 + 1] = 150 + u * r; sp[i * 3 + 2] = O[2] + Math.sin(a) * s * r;
    }
    starGeo.setAttribute("position", new THREE.BufferAttribute(sp, 3));
    const starMat = new THREE.PointsMaterial({ color: "#ffffff", size: 2.2, map: gfx.DOT, transparent: true, depthWrite: false, sizeAttenuation: true, fog: false });
    own.push(starGeo, starMat);
    const stars = new THREE.Points(starGeo, starMat);
    stars.frustumCulled = false;
    objects.push(stars);
    const shards = inst(gfx.GEO.ico, gfx.lambert("floatshard", gfx.TEX.crystal, { emissive: "#3a1670" }), 44);
    const shardPos = [];
    ring(44, baseR + 40, baseR + 200, (i, x, z) => { shardPos.push([x, 20 + rnd() * 300, z, 2 + rnd() * 7, rnd() * 6]); });
    ticks.push((dt, t) => {
      shardPos.forEach((p, i) => gfx.setInst(shards, i, p[0], p[1] + Math.sin(t * 0.6 + p[4]) * 3, p[2], p[3], p[3] * 1.6, p[3], t * 0.2 + p[4], t * 0.3, 0));
      shards.instanceMatrix.needsUpdate = true;
    });
  }

  return {
    objects,
    clouds,
    update(dt, t, p, wind) { for (const f of ticks) f(dt, t, p, wind); },
    dispose() { for (const c of clouds) c.dispose(); },
  };
}

function snowTick(snow, rnd, rate) {
  return (dt, t, p) => {
    if (p) {
      for (let j = 0; j < rate; j++) {
        snow.spawn(p[0] + (rnd() - 0.5) * 60, p[1] + 18 + rnd() * 8, p[2] + (rnd() - 0.5) * 60, (rnd() - 0.5) * 2, -6 - rnd() * 4, (rnd() - 0.5) * 2, 5);
      }
    }
    snow.update(dt, 0, 0);
  };
}

export { SWING };
