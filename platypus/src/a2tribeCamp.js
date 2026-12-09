// a2tribeCamp.js - AREA 2 · LEVEL 2 "THE TRIBE": the things the tribe builds and lives with.
//   buildings  the old hut + five sites (hut1, store, dock, hut2, hut3). Each building is ONE merged mesh whose parts pop
//              up in order from a uBuild uniform (vertex shader); a storm takes the thatch away by lowering uBuild.
//              A see-through blueprint ("ghost") marks the next site.
//   folk       one instanced platypus crowd (20 slots): newcomers walking in, the three pups, the two squabblers.
//   nest       a twig nest, its moss lining and three eggs (instanced egg halves that crack open).
//   critters   six masked little bandits (one InstancedMesh, legs and tail animated in the vertex shader). Bloodless:
//              shooed, they squeak, hop and scamper off into the woods.
//   fish       four fish (the squabble fish, its two halves, a caught fish).
// Nothing allocates per frame.
import { createPlatypusCrowd } from "./platypus.js";
import { clamp, lerp, TAU, mulberry, lumpify, createMerger, mat4, angDiff } from "./kit3.js";

export const FOLK = { ARRIVE0: 0, ARRIVE_N: 12, PUP0: 12, PUP_N: 3, SQ0: 15, N: 18 };

export function createTribeCamp(ctx, world) {
  const THREE = ctx.THREE;
  const group = new THREE.Group(); group.name = "a2tribeCamp";
  const P = world.P;
  const R = mulberry(0x5eed19);
  const rr = (a, b) => a + (b - a) * R();
  const gy = (x, z) => world.heightAt(x, z);

  // ======================================================================================== buildings
  function partBuilder() {
    const mg = createMerger(THREE, ["aPart", "aPx", "aPy", "aPz"]);
    let n = 0;
    return {
      add(geo, m, col, px, py, pz, same) {
        const p = same ? n - 1 : n++;
        mg.add(geo, m, col, { aPart: p, aPx: px, aPy: py, aPz: pz });
        return p;
      },
      get n() { return n; },
      build() {
        const g = mg.build();
        // the four floats into one vec3 pivot attribute
        const px = g.attributes.aPx.array, py = g.attributes.aPy.array, pz = g.attributes.aPz.array, pv = new Float32Array(px.length * 3);
        for (let i = 0; i < px.length; i++) { pv[i * 3] = px[i]; pv[i * 3 + 1] = py[i]; pv[i * 3 + 2] = pz[i]; }
        g.deleteAttribute("aPx"); g.deleteAttribute("aPy"); g.deleteAttribute("aPz");
        g.setAttribute("aPivot", new THREE.BufferAttribute(pv, 3));
        g.userData.parts = n;
        return g;
      },
    };
  }
  function hutGeo(r) {
    const b = partBuilder();
    for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; b.add(lumpify(THREE, new THREE.DodecahedronGeometry(0.2, 0), 0.2, 3, i), mat4(THREE, Math.sin(a) * r, 0.1, Math.cos(a) * r, i, i, 0), 0x8a8478, Math.sin(a) * r, 0, Math.cos(a) * r, i > 0); }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + 0.2, x = Math.sin(a) * r * 0.95, z = Math.cos(a) * r * 0.95;
      b.add(new THREE.CylinderGeometry(0.05, 0.07, 2.5, 5), mat4(THREE, x * 0.7, 1.15, z * 0.7, Math.cos(a) * 0.42, 0, -Math.sin(a) * 0.42), 0x7a5634, x, 0, z);
    }
    b.add(new THREE.CylinderGeometry(r * 0.94, r, 0.95, 16, 3, true), mat4(THREE, 0, 0.5, 0), (x, y) => ((Math.round(y * 9) + Math.round(Math.atan2(x, 0.0001 + Math.abs(x)) * 2)) % 2 ? 0x9a7a4e : 0x86683e), 0, 0, 0);
    b.add(new THREE.CircleGeometry(0.45, 10, 0, Math.PI), mat4(THREE, 0, 0.02, r + 0.03, 0, 0, 0, 1, 1.8, 1), 0x1a140e, 0, 0, r, true);
    const thatchStart = b.n;
    for (let k = 0; k < 3; k++) {
      const rad = r * (1.18 - k * 0.3), h = 1.0 - k * 0.1, y = 1.0 + k * 0.55;
      b.add(lumpify(THREE, new THREE.ConeGeometry(rad, h, 16, 2, true), 0.05, 4, k), mat4(THREE, 0, y + h / 2, 0), (x, yy) => (Math.round(Math.atan2(x, yy) * 10) % 2 ? 0xc8a860 : 0xb89450), 0, y + h * 0.5, 0);
    }
    b.add(new THREE.CylinderGeometry(0.06, 0.12, 0.5, 6), mat4(THREE, 0, 2.75, 0), 0x6a4a30, 0, 2.5, 0);
    b.add(new THREE.PlaneGeometry(0.5, 0.3), mat4(THREE, 0.27, 3.0, 0), 0x3aa05a, 0, 2.9, 0, true);
    const g = b.build(); g.userData.thatch = thatchStart;
    return g;
  }
  function storeGeo() {
    const b = partBuilder();
    for (const [x, z] of [[-1, -0.8], [1, -0.8], [-1, 0.8], [1, 0.8]]) b.add(new THREE.CylinderGeometry(0.09, 0.11, 1.2, 6), mat4(THREE, x, 0.55, z), 0x6a4a30, x, 0, z);
    b.add(new THREE.BoxGeometry(2.4, 0.12, 2.0), mat4(THREE, 0, 1.15, 0), 0x8a6a44, 0, 1.15, 0);
    b.add(new THREE.BoxGeometry(2.1, 1.0, 1.7), mat4(THREE, 0, 1.7, 0), (x, y) => (Math.round(y * 8) % 2 ? 0x9a784a : 0x84643c), 0, 1.2, 0);
    const thatch = b.n;
    for (const s of [-1, 1]) b.add(new THREE.BoxGeometry(2.6, 0.12, 1.4), mat4(THREE, 0, 2.55, s * 0.52, s * 0.62, 0, 0), 0xc8a860, 0, 2.3, s * 0.4);
    b.add(new THREE.BoxGeometry(0.06, 1.3, 0.06), mat4(THREE, 1.35, 0.6, 1.1, 0.3, 0, 0), 0x6a4a30, 1.3, 0, 1.2);
    for (let k = 0; k < 3; k++) b.add(new THREE.CylinderGeometry(0.22, 0.17, 0.3, 8), mat4(THREE, -0.6 + k * 0.6, 1.36, 1.15), 0x9a6a3a, -0.6 + k * 0.6, 1.2, 1.15);
    for (let k = 0; k < 9; k++) b.add(new THREE.IcosahedronGeometry(0.06, 0), mat4(THREE, -0.6 + (k % 3) * 0.6 + rr(-0.08, 0.08), 1.52, 1.15 + rr(-0.08, 0.08)), k % 2 ? 0xd2283a : 0x8a3a8a, 0, 1.5, 1.15, true);
    const g = b.build(); g.userData.thatch = thatch;
    return g;
  }
  function dockGeo() {
    // built in local space: +z points into the river (toward the north)
    const b = partBuilder();
    const L = Math.abs(P.DOCK.z1 - P.DOCK.z0);
    for (let k = 0; k < 3; k++) for (const s of [-1, 1]) { const z = -L / 2 + k * (L / 2); b.add(new THREE.CylinderGeometry(0.08, 0.1, 1.9, 6), mat4(THREE, s * 1.1, -0.45, z), 0x5a4330, s * 1.1, -1.2, z); }
    const NP = Math.round(L / 0.42);
    for (let k = 0; k < NP; k++) { const z = -L / 2 + 0.2 + k * 0.42; b.add(new THREE.BoxGeometry(2.4, 0.06, 0.38), mat4(THREE, 0, 0.15, z, 0, rr(-0.03, 0.03), 0), k % 2 ? 0x8a6a48 : 0x9a7854, 0, 0.15, z); }
    b.add(new THREE.CylinderGeometry(0.03, 0.02, 2.2, 5), mat4(THREE, 0.8, 0.9, L / 2 - 0.2, -0.9, 0, 0), 0x6a4a30, 0.8, 0.2, L / 2 - 0.5);
    b.add(new THREE.CylinderGeometry(0.25, 0.2, 0.35, 8, 1, true), mat4(THREE, -0.7, 0.35, L / 2 - 0.6), 0x9a6a3a, -0.7, 0.18, L / 2 - 0.6);
    const g = b.build(); g.userData.thatch = g.userData.parts;
    return g;
  }
  function buildMat(ghost) {
    const u = { uBuild: { value: 1 }, uParts: { value: 1 }, uTime: { value: 0 } };
    const m = ghost
      ? new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.32, depthWrite: false, blending: THREE.AdditiveBlending })
      : new THREE.MeshLambertMaterial({ vertexColors: true });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uBuild = u.uBuild; sh.uniforms.uParts = u.uParts; sh.uniforms.uTime = u.uTime;
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute float aPart; attribute vec3 aPivot; uniform float uBuild, uParts, uTime;")
        .replace("#include <begin_vertex>", `#include <begin_vertex>
          { float k = clamp(uBuild * (uParts + 1.5) - aPart, 0.0, 1.0);
            float e = k <= 0.0 ? 0.0 : 1.0 + 2.2 * pow(k - 1.0, 3.0) + 1.2 * pow(k - 1.0, 2.0);
            transformed = aPivot + (transformed - aPivot) * e; transformed.y += (1.0 - k) * 0.5 * step(0.001, k);
            ${ghost ? "transformed *= 1.0 + 0.012 * sin(uTime * 3.0);" : ""} }`);
    };
    m.customProgramCacheKey = () => (ghost ? "a2tBuildGhost" : "a2tBuild");
    m.userData.u = u;
    return m;
  }
  const GEO = { hut: hutGeo(1.65), store: storeGeo(), dock: dockGeo() };
  const KIND = { hut0: "hut", hut1: "hut", store: "store", dock: "dock", hut2: "hut", hut3: "hut" };
  const RADIUS = { hut: 1.85, store: 1.5, dock: 0 };
  const buildings = {};
  const SPOTS = Object.assign({ hut0: P.HUT0 }, P.SITES);
  for (const id in KIND) {
    const s = SPOTS[id], kind = KIND[id], geo = GEO[kind];
    const mat = buildMat(false);
    mat.userData.u.uParts.value = geo.userData.parts;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = "a2tB-" + id; mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
    const y = kind === "dock" ? 0 : gy(s.x, s.z) - 0.02;
    mesh.position.set(s.x, y, s.z); mesh.rotation.y = s.yaw || 0;
    group.add(mesh);
    buildings[id] = { id, kind, mesh, u: mat.userData.u, k: 1, to: 1, speed: 0.45, x: s.x, z: s.z, r: RADIUS[kind], built: true, col: null, thatch: geo.userData.thatch / (geo.userData.parts + 1.5) };
  }
  const ghostMat = buildMat(true);
  const ghost = new THREE.Mesh(GEO.hut, ghostMat);
  ghost.name = "a2tGhost"; ghost.visible = false; ghost.frustumCulled = false; ghost.renderOrder = 4;
  group.add(ghost);
  function setBuilt(id, on) { const b = buildings[id]; b.built = !!on; b.k = b.to = on ? 1 : 0; b.u.uBuild.value = b.k; b.mesh.visible = b.k > 0; }
  function raise(id, seconds) { const b = buildings[id]; b.built = true; b.mesh.visible = true; b.to = 1; b.speed = (1 - b.k) / Math.max(0.2, seconds || 2.4); }
  function damage(id) { const b = buildings[id]; b.k = b.to = b.thatch; b.u.uBuild.value = b.k; }
  function showGhost(id) {
    if (!id) { ghost.visible = false; return; }
    const b = buildings[id];
    ghost.geometry = GEO[b.kind];
    ghostMat.userData.u.uParts.value = GEO[b.kind].userData.parts;
    ghost.position.copy(b.mesh.position); ghost.rotation.copy(b.mesh.rotation);
    ghost.visible = true;
  }

  // ======================================================================================== the folk (one crowd)
  const crowd = createPlatypusCrowd(THREE, 24, { castShadow: true });
  group.add(crowd.group);
  for (let i = 0; i < 24; i++) crowd.hide(i);
  const FURS = [0x4a3424, 0x5a3f2a, 0x6b4a30, 0x7a5a3c, 0x8a6a48, 0x5e4630, 0x3f2c1e, 0x9a7a52];
  // newcomers: walk from the woods to a home spot, then hand over to the village (crossfade)
  const arr = [];
  for (let i = 0; i < FOLK.ARRIVE_N; i++) arr.push({ on: false, x: 0, z: 0, y: 0, tx: 0, tz: 0, yaw: 0, wait: 0, fade: 0, done: null, tint: 0, sc: 1, ph: 0 });
  function arrive(fromX, fromZ, toX, toZ, delay, young, onHome, tint) {
    let a = null, s = -1;
    for (let i = 0; i < arr.length; i++) if (!arr[i].on) { a = arr[i]; s = i; break; }
    if (!a) { if (onHome) onHome(); return false; }
    a.on = true; a.x = fromX; a.z = fromZ; a.tx = toX; a.tz = toZ; a.wait = delay || 0; a.fade = 1; a.out = false; a.done = onHome || null;
    a.tint = tint || FURS[(s * 3 + 1) % FURS.length]; a.sc = young ? 0.55 : rr(0.85, 1.05); a.yaw = Math.atan2(toX - fromX, toZ - fromZ);
    a.y = gy(fromX, fromZ);
    crowd.set(FOLK.ARRIVE0 + s, a.x, a.y, a.z, a.yaw, a.sc, a.tint); crowd.anim(FOLK.ARRIVE0 + s, "idle"); crowd.fade(FOLK.ARRIVE0 + s, a.wait > 0 ? 0 : 1);
    return true;
  }
  function updateArrivals(dt) {
    for (let i = 0; i < arr.length; i++) {
      const a = arr[i]; if (!a.on) continue;
      const slot = FOLK.ARRIVE0 + i;
      if (a.wait > 0) { a.wait -= dt; if (a.wait <= 0) { crowd.fade(slot, 1); crowd.anim(slot, "walk"); } continue; }
      if (a.out) {
        a.fade -= dt / 1.5; crowd.fade(slot, Math.max(0, a.fade));
        if (a.fade <= 0) { a.on = false; crowd.hide(slot); }
        continue;
      }
      const dx = a.tx - a.x, dz = a.tz - a.z, d = Math.hypot(dx, dz), st = 1.5 * dt;
      if (d < st + 0.05) {
        a.x = a.tx; a.z = a.tz; a.out = true; crowd.anim(slot, "cheer");
        if (a.done) { const f = a.done; a.done = null; f(); }
      } else {
        a.yaw += clamp(angDiff(Math.atan2(dx, dz), a.yaw), -5 * dt, 5 * dt);
        a.x += Math.sin(a.yaw) * st; a.z += Math.cos(a.yaw) * st;
        crowd.anim(slot, "walk");
      }
      a.y = gy(a.x, a.z);
      crowd.set(slot, a.x, a.y, a.z, a.yaw, a.sc, a.tint);
    }
  }
  function clearArrivals() { for (let i = 0; i < arr.length; i++) { arr[i].on = false; crowd.hide(FOLK.ARRIVE0 + i); } }
  const arriving = () => { let n = 0; for (const a of arr) if (a.on && !a.out) n++; return n; };

  // the pups: three little ones (one sooty like dad, one silver like Kiri, one in between) that follow a leader in a line
  const PUP_TINT = [0x2e2622, 0x9a9ba2, 0x5e5650];
  const pups = [0, 1, 2].map((i) => ({ on: false, x: 0, y: 0, z: 0, yaw: 0, hop: R() * 6, mode: "follow", ax: 0, az: 0, anim: "" }));
  let pupLead = null;
  function pupAnim(i, name) { const p = pups[i]; if (p.anim !== name) { p.anim = name; crowd.anim(FOLK.PUP0 + i, name); } }
  function showPups(n, x, z) {
    for (let i = 0; i < 3; i++) {
      const p = pups[i];
      p.on = i < n; p.anim = "";
      if (!p.on) { crowd.hide(FOLK.PUP0 + i); continue; }
      p.x = x + Math.sin(i * 2.1) * 0.4; p.z = z + Math.cos(i * 2.1) * 0.4; p.y = gy(p.x, p.z); p.mode = "follow";
      crowd.set(FOLK.PUP0 + i, p.x, p.y, p.z, p.yaw, 0.36, PUP_TINT[i]); crowd.fade(FOLK.PUP0 + i, 1); pupAnim(i, "idle");
    }
  }
  // modes: follow (a line behind pupLead), nest (wriggling on the moss in the bowl), pose (a row at x, z facing yaw,
  // hopping one after another: the "look at them" shot), feast (dancing round a point)
  let poseYaw = 0;
  function pupsAt(mode, x, z, yaw) { if (typeof yaw === "number") poseYaw = yaw; for (const p of pups) { p.mode = mode; p.ax = x; p.az = z; } }
  function updatePups(dt) {
    const L = pupLead;
    for (let i = 0; i < 3; i++) {
      const p = pups[i]; if (!p.on) continue;
      let tx, tz, keep;
      if (p.mode === "follow" && L) {
        const prev = i === 0 ? L : pups[i - 1];
        tx = prev.x; tz = prev.z; keep = i === 0 ? 0.9 : 0.55;
      } else if (p.mode === "pose") {
        const side = i - 1, fwd = i === 1 ? 0.14 : 0;
        tx = p.ax + Math.cos(poseYaw) * side * 0.46 + Math.sin(poseYaw) * fwd; tz = p.az - Math.sin(poseYaw) * side * 0.46 + Math.cos(poseYaw) * fwd; keep = 0.03;
      } else if (p.mode === "nest" || p.mode === "feast") {
        const a = i * 2.1 + (p.mode === "feast" ? U.t * 0.8 : 0), r = p.mode === "nest" ? 0.2 : 0.55; tx = p.ax + Math.sin(a) * r; tz = p.az + Math.cos(a) * r; keep = 0.05;
      } else { tx = p.x; tz = p.z; keep = 1; }
      const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
      let moving = false;
      if (d > keep) {
        const sp = Math.min(d - keep, (d > 2.5 ? 4.2 : 2.6) * dt);
        moving = sp > 0.3 * dt;
        if (moving) p.yaw += clamp(angDiff(Math.atan2(dx, dz), p.yaw), -9 * dt, 9 * dt);   // (no turning on the last creep)
        p.x += (dx / d) * sp; p.z += (dz / d) * sp;
      }
      if (d > 9) { p.x = tx - (dx / d) * 1.5; p.z = tz - (dz / d) * 1.5; }
      const fl = world.waterAt(p.x, p.z) - 0.1, g = gy(p.x, p.z);
      p.hop += dt * (moving ? 11 : 0);
      let lift = 0;
      if (p.mode === "nest") lift = 0.15 + Math.max(0, Math.sin(U.t * 6 + i * 2.1)) * 0.05;            // on the moss, wriggling
      else if (p.mode === "pose" && !moving) {
        p.yaw += clamp(angDiff(poseYaw, p.yaw), -5 * dt, 5 * dt);
        const ph = (((U.t * 1.4 - i * 0.3) % 1) + 1) % 1;                                              // hop in turn: 1, 2, 3
        lift = ph < 0.28 ? Math.sin((ph / 0.28) * Math.PI) * 0.15 : 0;
      }
      p.y = Math.max(g, fl) + lift + (moving ? Math.abs(Math.sin(p.hop)) * 0.07 : 0) + (p.mode === "feast" ? Math.max(0, Math.sin(U.t * 7 + i * 2)) * 0.12 : 0);
      pupAnim(i, p.mode === "feast" ? "cheer" : moving ? "run" : "idle");
      crowd.set(FOLK.PUP0 + i, p.x, p.y, p.z, p.yaw, p.mode === "follow" ? 0.36 : 0.5, PUP_TINT[i]);
    }
  }

  // the squabble: two grown-ups tugging a fish between them
  const sq = { on: false, x: 0, z: 0, yaw: 0, t: 0, settled: false };
  function squabble(on, x, z, yaw) {
    sq.on = on; sq.settled = false; sq.t = 0;
    for (let i = 0; i < 2; i++) crowd.hide(FOLK.SQ0 + i);
    fishSet(0, null); fishSet(1, null); fishSet(2, null);
    if (!on) return;
    sq.x = x; sq.z = z; sq.yaw = yaw;
  }
  function settle() { sq.settled = true; sq.t = 0; }
  function updateSquabble(dt) {
    if (!sq.on) return;
    sq.t += dt;
    const c = Math.cos(sq.yaw), s = Math.sin(sq.yaw);
    const tug = sq.settled ? 0 : Math.sin(sq.t * 5) * 0.12;
    for (let i = 0; i < 2; i++) {
      const side = i ? 1 : -1, d = (sq.settled ? 0.75 : 0.62) + (i ? tug : -tug);
      const x = sq.x + s * side * d, z = sq.z + c * side * d, yaw = sq.yaw + (i ? Math.PI : 0);
      crowd.set(FOLK.SQ0 + i, x, gy(x, z), z, yaw, 1.0, i ? 0x7a5a3c : 0x5a3f2a);
      crowd.anim(FOLK.SQ0 + i, sq.settled ? (sq.t < 2.5 ? "cheer" : "eat") : "attack");
    }
    const y = gy(sq.x, sq.z) + 0.18;
    if (!sq.settled) fishSet(0, sq.x + s * tug, y + Math.abs(Math.sin(sq.t * 9)) * 0.04, sq.z + c * tug, sq.yaw + Math.PI / 2, 1.5, Math.sin(sq.t * 14) * 0.4);
    else {
      fishSet(0, null);
      for (let i = 1; i <= 2; i++) { const side = i === 1 ? -1 : 1, x = sq.x + s * side * 0.42, z = sq.z + c * side * 0.42; fishSet(i, x, gy(x, z) + 0.06, z, sq.yaw + Math.PI / 2, 0.85, 0); }
    }
  }

  // ======================================================================================== fish
  const fishGeo = (() => {
    const mg = createMerger(THREE, []);
    mg.add(new THREE.SphereGeometry(0.13, 10, 6), mat4(THREE, 0, 0, 0, 0, 0, 0, 0.55, 0.7, 1.6), (x, y) => (y > 0.02 ? 0x5a8aa0 : 0xd8e4e8));
    mg.add(new THREE.ConeGeometry(0.1, 0.16, 4), mat4(THREE, 0, 0, -0.25, -Math.PI / 2, 0, 0, 0.3, 1, 1), 0x4a7a90);
    mg.add(new THREE.SphereGeometry(0.018, 5, 4), mat4(THREE, 0.05, 0.03, 0.14), 0x101010);
    mg.add(new THREE.SphereGeometry(0.018, 5, 4), mat4(THREE, -0.05, 0.03, 0.14), 0x101010);
    return mg.build();
  })();
  const fishIM = new THREE.InstancedMesh(fishGeo, new THREE.MeshLambertMaterial({ vertexColors: true }), 4);
  fishIM.name = "a2tFish"; fishIM.frustumCulled = false; fishIM.instanceMatrix.setUsage(THREE.DynamicDrawUsage); fishIM.castShadow = true;
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < 4; i++) fishIM.setMatrixAt(i, ZERO);
  group.add(fishIM);
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
  function fishSet(i, x, y, z, yaw, sc, wig) {
    if (x === null || x === undefined) fishIM.setMatrixAt(i, ZERO);
    else { _e.set(0, yaw || 0, wig || 0, "YXZ"); _m.compose(_p.set(x, y, z), _q.setFromEuler(_e), _s.set(sc || 1, sc || 1, sc || 1)); fishIM.setMatrixAt(i, _m); }
    fishIM.instanceMatrix.needsUpdate = true;
  }

  // ======================================================================================== the nest + eggs
  const nest = (() => {
    const mg = createMerger(THREE, []);
    for (let i = 0; i < 40; i++) { const a = (i / 40) * TAU * 2.3, r = 0.55 + (i % 3) * 0.06, y = 0.06 + (i % 4) * 0.05; mg.add(new THREE.CylinderGeometry(0.025, 0.03, 0.55, 4), mat4(THREE, Math.sin(a) * r, y, Math.cos(a) * r, Math.PI / 2, a + 1.3, 0.25), i % 2 ? 0x8a6a40 : 0x6a4e30); }
    mg.add(new THREE.TorusGeometry(0.56, 0.13, 6, 18), mat4(THREE, 0, 0.12, 0, Math.PI / 2, 0, 0, 1, 1, 0.8), 0x7a5a36);
    const m = new THREE.Mesh(mg.build(), new THREE.MeshLambertMaterial({ vertexColors: true }));
    m.name = "a2tNest"; m.castShadow = true; m.receiveShadow = true;
    return m;
  })();
  const lining = new THREE.Mesh(lumpify(THREE, new THREE.CircleGeometry(0.5, 14).rotateX(-Math.PI / 2), 0.0, 1, 1), new THREE.MeshLambertMaterial({ color: 0x5fae3a }));
  lining.position.y = 0.1; lining.name = "a2tLining"; lining.scale.setScalar(0.001);
  nest.add(lining);
  nest.position.set(P.NEST.x, gy(P.NEST.x, P.NEST.z), P.NEST.z);
  group.add(nest);
  const eggHalf = (() => {
    const g = new THREE.SphereGeometry(0.1, 12, 6, 0, TAU, 0, Math.PI / 2);
    const p = g.attributes.position, col = new Float32Array(p.count * 3), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      p.setY(i, y * 1.35 - (y < 0.012 ? 0.012 * Math.sign(Math.sin(Math.atan2(x, z) * 6)) : 0));
      c.set(0xf4eee0); if ((Math.sin(x * 140) + Math.sin(z * 120 + y * 90)) > 1.5) c.set(0xb8a888);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3)); g.computeVertexNormals();
    return g;
  })();
  const eggIM = new THREE.InstancedMesh(eggHalf, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 6);
  eggIM.name = "a2tEggs"; eggIM.frustumCulled = false; eggIM.instanceMatrix.setUsage(THREE.DynamicDrawUsage); eggIM.castShadow = true;
  for (let i = 0; i < 6; i++) eggIM.setMatrixAt(i, ZERO);
  group.add(eggIM);
  // egg i: 0 hidden, 1 whole, 2 wobbling, 3 hatched (shell halves flying / lying)
  const eggs = [0, 1, 2].map((i) => ({ st: 0, t: 0, a: (i / 3) * TAU + 0.4, wob: 0 }));
  function setEggs(st) { for (const e of eggs) { e.st = st; e.t = 0; } writeEggs(); }
  function wobble(i) { if (eggs[i].st === 1) { eggs[i].st = 2; eggs[i].t = 0; } }
  function hatch(i) { const e = eggs[i]; if (e.st === 1 || e.st === 2) { e.st = 3; e.t = 0; } }
  function eggPos(i, out) { const e = eggs[i]; out.x = nest.position.x + Math.sin(e.a) * 0.2; out.y = nest.position.y + 0.12; out.z = nest.position.z + Math.cos(e.a) * 0.2; return out; }
  const eo = { x: 0, y: 0, z: 0 };
  function writeEggs() {
    for (let i = 0; i < 3; i++) {
      const e = eggs[i]; eggPos(i, eo);
      if (e.st === 0) { eggIM.setMatrixAt(i * 2, ZERO); eggIM.setMatrixAt(i * 2 + 1, ZERO); continue; }
      const w = e.st === 2 ? Math.sin(e.t * 22) * 0.25 * (0.6 + 0.4 * Math.sin(e.t * 3)) : 0;
      const H = 0.135;
      if (e.st === 3) {
        const k = Math.min(e.t, 0.6) / 0.6;
        _e.set(Math.PI, e.a, 0.35 * k, "YXZ"); _m.compose(_p.set(eo.x, eo.y + H - 0.01, eo.z), _q.setFromEuler(_e), _s.set(1, 0.85, 1)); eggIM.setMatrixAt(i * 2, _m);
        _e.set(-1.9 * k, e.a, 0, "YXZ"); _m.compose(_p.set(eo.x + Math.sin(e.a) * 0.5 * k, Math.max(eo.y + 0.02, eo.y + H + 0.45 * k - 0.9 * k * k), eo.z + Math.cos(e.a) * 0.5 * k), _q.setFromEuler(_e), _s.set(1, 1, 1)); eggIM.setMatrixAt(i * 2 + 1, _m);
        continue;
      }
      _e.set(Math.PI, e.a, w, "YXZ"); _m.compose(_p.set(eo.x, eo.y + H, eo.z), _q.setFromEuler(_e), _s.set(1, 1, 1)); eggIM.setMatrixAt(i * 2, _m);
      _e.set(0, e.a, w, "YXZ"); _m.compose(_p.set(eo.x, eo.y + H, eo.z), _q.setFromEuler(_e), _s.set(1, 0.85, 1)); eggIM.setMatrixAt(i * 2 + 1, _m);
    }
    eggIM.instanceMatrix.needsUpdate = true;
  }
  let liningK = 0, liningTo = 0;

  // ======================================================================================== critters
  const CN = 6;
  const critGeo = (() => {
    const mg = createMerger(THREE, ["aLimb"]);
    const fur = 0x7a7470, dark = 0x2a2624;
    mg.add(new THREE.SphereGeometry(0.16, 10, 7), mat4(THREE, 0, 0.2, 0, 0, 0, 0, 0.9, 0.85, 1.35), fur, { aLimb: 0 });
    mg.add(new THREE.SphereGeometry(0.11, 10, 7), mat4(THREE, 0, 0.27, 0.22), fur, { aLimb: 5 });
    mg.add(new THREE.ConeGeometry(0.05, 0.1, 6), mat4(THREE, 0, 0.25, 0.34, Math.PI / 2, 0, 0), 0xb8b0a8, { aLimb: 5 });
    mg.add(new THREE.SphereGeometry(0.02, 5, 4), mat4(THREE, 0, 0.255, 0.39), 0x101010, { aLimb: 5 });
    mg.add(new THREE.BoxGeometry(0.2, 0.05, 0.08), mat4(THREE, 0, 0.29, 0.29), dark, { aLimb: 5 });         // the bandit mask
    for (const s of [-1, 1]) {
      mg.add(new THREE.SphereGeometry(0.022, 6, 4), mat4(THREE, s * 0.05, 0.3, 0.325), 0xf8f0d8, { aLimb: 6 });  // eyes (shine)
      mg.add(new THREE.ConeGeometry(0.04, 0.07, 5), mat4(THREE, s * 0.07, 0.38, 0.2), fur, { aLimb: 5 });
    }
    for (const [x, z, id] of [[0.08, 0.13, 1], [-0.08, 0.13, 2], [0.08, -0.13, 3], [-0.08, -0.13, 4]]) mg.add(new THREE.CylinderGeometry(0.03, 0.025, 0.14, 5), mat4(THREE, x, 0.07, z), dark, { aLimb: id });
    for (let k = 0; k < 5; k++) mg.add(new THREE.CylinderGeometry(0.05 - k * 0.006, 0.055 - k * 0.006, 0.07, 6), mat4(THREE, 0, 0.27 + k * 0.035, -0.24 - k * 0.055, -0.9, 0, 0), k % 2 ? dark : 0xb8b0a8, { aLimb: 7 });
    return mg.build();
  })();
  const cAnim = new THREE.InstancedBufferAttribute(new Float32Array(CN * 4), 4); cAnim.setUsage(THREE.DynamicDrawUsage);
  critGeo.setAttribute("iAnim", cAnim);
  const critMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  critMat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute float aLimb; attribute vec4 iAnim; varying float vEye;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        { int L = int(aLimb + 0.5); float ph = iAnim.x, st = iAnim.y; vEye = L == 6 ? 1.0 : 0.0;
          if (L >= 1 && L <= 4) { float off = (L == 1 || L == 4) ? 0.0 : 3.14159; transformed.z += sin(ph + off) * 0.07 * st; transformed.y += max(0.0, cos(ph + off)) * 0.04 * st; }
          if (L == 7) { transformed.x += sin(ph * 0.5 + transformed.z * 6.0) * 0.06 * (0.4 + st); }
          transformed.y += abs(sin(ph)) * 0.035 * st + iAnim.z * 0.25; }`);
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vEye;")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(1.0, 0.95, 0.8) * vEye * 0.6;");
  };
  critMat.customProgramCacheKey = () => "a2tCritter";
  const critIM = new THREE.InstancedMesh(critGeo, critMat, CN);
  critIM.name = "a2tCritters"; critIM.frustumCulled = false; critIM.castShadow = true; critIM.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < CN; i++) critIM.setMatrixAt(i, ZERO);
  group.add(critIM);
  // st: off | wait | run (to the store) | eat | flee | gone
  const crit = [];
  for (let i = 0; i < CN; i++) crit.push({ i, st: "off", x: 0, z: 0, y: 0, yaw: 0, t: 0, ph: R() * 6, stride: 0, hop: 0, sx: 0, sz: 0, tx: 0, tz: 0, alive: false, r: 0.3 });
  const critters = {
    list: crit,
    onEvent: null,
    // send one critter from (sx, sz) toward the store (tx, tz) after `delay` seconds
    send(i, sx, sz, tx, tz, delay) { const c = crit[i]; c.st = "wait"; c.t = delay || 0; c.x = c.sx = sx; c.z = c.sz = sz; c.tx = tx; c.tz = tz; c.alive = true; c.yaw = Math.atan2(tx - sx, tz - sz); },
    shoo(i, fromX, fromZ) {
      const c = crit[i]; if (!c.alive || c.st === "flee" || c.st === "off" || c.st === "wait") return false;
      c.st = "flee"; c.t = 0; c.hop = 1; c.alive = false;
      const a = Math.atan2(c.x - fromX, c.z - fromZ); c.tx = c.x + Math.sin(a) * 30; c.tz = c.z + Math.cos(a) * 30;
      if (critters.onEvent) critters.onEvent("shoo", i, c);
      return true;
    },
    get left() { let n = 0; for (const c of crit) if (c.st !== "off" && c.st !== "gone" && c.st !== "flee") n++; return n; },
    get eating() { let n = 0; for (const c of crit) if (c.st === "eat") n++; return n; },
    clear() { for (const c of crit) { c.st = "off"; c.alive = false; critIM.setMatrixAt(c.i, ZERO); } critIM.instanceMatrix.needsUpdate = true; },
  };
  function updateCritters(dt) {
    let any = false;
    for (const c of crit) {
      if (c.st === "off" || c.st === "gone") continue;
      any = true;
      if (c.st === "wait") { c.t -= dt; if (c.t > 0) { critIM.setMatrixAt(c.i, ZERO); continue; } c.st = "run"; }
      let sp = 0;
      if (c.st === "run" || c.st === "flee") {
        const dx = c.tx - c.x, dz = c.tz - c.z, d = Math.hypot(dx, dz);
        sp = c.st === "flee" ? 6.5 : 3.2;
        c.yaw += clamp(angDiff(Math.atan2(dx, dz), c.yaw), -8 * dt, 8 * dt);
        const zig = c.st === "run" ? Math.sin(U.t * 5 + c.i * 2) * 0.6 : 0;
        c.x += (Math.sin(c.yaw) + Math.cos(c.yaw) * zig * 0.3) * sp * dt; c.z += (Math.cos(c.yaw) - Math.sin(c.yaw) * zig * 0.3) * sp * dt;
        if (c.st === "run" && d < 1.3) { c.st = "eat"; c.t = 0; if (critters.onEvent) critters.onEvent("eat", c.i, c); }
        if (c.st === "flee") { c.t += dt; if (c.t > 4.5) { c.st = "gone"; critIM.setMatrixAt(c.i, ZERO); critIM.instanceMatrix.needsUpdate = true; continue; } }
      } else if (c.st === "eat") { c.t += dt; c.yaw += Math.sin(U.t * 3 + c.i) * dt; }
      c.stride += ((sp > 0 ? 1 : c.st === "eat" ? 0.3 : 0) - c.stride) * Math.min(1, dt * 8);
      c.ph += dt * (4 + sp * 4);
      if (c.hop > 0) c.hop = Math.max(0, c.hop - dt * 2.2);
      c.y = gy(c.x, c.z);
      _m.compose(_p.set(c.x, c.y, c.z), _q.setFromAxisAngle(_s.set(0, 1, 0), c.yaw), _s.set(1.25, 1.25, 1.25));
      critIM.setMatrixAt(c.i, _m);
      cAnim.setXYZW(c.i, c.ph, c.stride, Math.sin(c.hop * Math.PI) * (c.hop > 0 ? 1 : 0), 0);
    }
    critIM.visible = any;
    if (any) { critIM.instanceMatrix.needsUpdate = true; cAnim.needsUpdate = true; }
  }

  // ======================================================================================== update / reset
  const U = { t: 0 };
  function update(dt) {
    U.t += dt;
    ghostMat.userData.u.uTime.value = U.t;
    ghostMat.opacity = 0.22 + 0.12 * Math.sin(U.t * 3);
    for (const id in buildings) {
      const b = buildings[id];
      if (b.k !== b.to) { b.k = b.k < b.to ? Math.min(b.to, b.k + b.speed * dt) : b.to; b.u.uBuild.value = b.k; }
    }
    for (let i = 0; i < 3; i++) if (eggs[i].st >= 2) eggs[i].t += dt;
    if (eggs[0].st || eggs[1].st || eggs[2].st) writeEggs();
    if (liningK !== liningTo) { liningK = liningK < liningTo ? Math.min(liningTo, liningK + dt * 1.5) : liningTo; lining.scale.setScalar(Math.max(0.001, liningK)); }
    updateArrivals(dt); updatePups(dt); updateSquabble(dt); updateCritters(dt);
    crowd.update(dt, U.t); crowd.commit();
  }
  function reset() {
    for (const id in buildings) setBuilt(id, id === "hut0");
    showGhost(null);
    clearArrivals();
    for (let i = 0; i < 3; i++) { pups[i].on = false; crowd.hide(FOLK.PUP0 + i); }
    pupLead = null;
    squabble(false);
    for (let i = 0; i < 4; i++) fishSet(i, null);
    setEggs(0); liningK = liningTo = 0; lining.scale.setScalar(0.001);
    critters.clear(); critters.onEvent = null;
    crowd.commit();
  }
  reset();

  return {
    group, crowd, buildings, ghost, nest, eggs, critters, pups, FOLK,
    setBuilt, raise, damage, showGhost,
    arrive, clearArrivals, get arriving() { return arriving(); },
    showPups, pupsAt, set pupLead(o) { pupLead = o; }, get pupLead() { return pupLead; },
    squabble, settle, get squabbling() { return sq.on && !sq.settled; },
    fishSet,
    setEggs, wobble, hatch, eggPos,
    setLining(on, instant) { liningTo = on ? 1 : 0; if (instant) { liningK = liningTo; lining.scale.setScalar(Math.max(0.001, liningK)); } },
    update, reset,
  };
}
