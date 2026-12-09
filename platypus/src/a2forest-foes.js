// a2forest-foes.js - the things that come your way in "ALONE IN THE FOREST" (AREA2.md Part C, level 18):
//   wave a: forest critters - BEETLES (rear up, headbutt), SNAPPING CRABS (claws up, snap), the BOAR (paws, charges)
//   wave b: THORN CREATURES - THORNLINGS and big BRAMBLES that grow out of the ground (a circle first), whip / slam
//   wave c: the NIGHT SWARM - mean FIREFLIES (glow, then dive along a line) and BATS (swoop low along a lane: jump!)
// createForestFoes(ctx, world, snd) -> foes   (shared key "a2foes")
// Every attack is telegraphed with fx.dangerZone / fx.telegraph. Bloodless: a beaten critter flips over, sees stars,
// then scurries off into the trees; a calmed firefly turns green and floats away; a bat flutters off.
// Rendering: one InstancedMesh per part kind (bodies per creature, shared legs / posts / claws / whips / eyes / wings),
// matrices composed on the CPU from reused scratch objects; nothing allocated per frame.

import { mulberry, clamp, lerp, TAU, angDiff, lumpify, createMerger, mat4 } from "./kit3.js";

const PI = Math.PI;
const KIND = {
  beetle: { hp: 2, spd: 1.25, range: 1.2, wind: 0.75, rec: 0.9, r: 0.38, max: 8, rise: 0.7 },
  crab: { hp: 2, spd: 1.6, range: 1.6, wind: 0.7, rec: 1.0, r: 0.4, max: 5, rise: 0.6 },
  boar: { hp: 4, spd: 2.2, range: 7, wind: 1.25, rec: 1.0, r: 0.75, max: 2, rise: 0.8 },
  thornling: { hp: 2, spd: 0.95, range: 1.9, wind: 0.85, rec: 1.0, r: 0.4, max: 8, rise: 1.0 },
  bramble: { hp: 4, spd: 0.7, range: 2.0, wind: 1.1, rec: 1.3, r: 0.75, max: 4, rise: 1.2 },
  firefly: { hp: 1, spd: 2.4, range: 5, wind: 0.75, rec: 1.2, r: 0.3, max: 14, rise: 0.8 },
  bat: { hp: 1, spd: 3, range: 99, wind: 1.1, rec: 0, r: 0.4, max: 5, rise: 0.1 },
};
const GROUND = { beetle: 1, crab: 1, boar: 1, thornling: 1, bramble: 1 };

export function createForestFoes(ctx, world, snd) {
  const THREE = ctx.THREE, player = ctx.player;
  const R = mulberry(0x18f0e5);
  const rr = (a, b) => a + (b - a) * R();
  const group = new THREE.Group(); group.name = "a2foes";
  function vfx(name, a, b, c, d, e, f) { const o = ctx.fx, fn = o && o[name]; return typeof fn === "function" ? fn.call(o, a, b, c, d, e, f) : undefined; }
  function S(name, a, b) { const f = snd && snd[name]; return typeof f === "function" ? f.call(snd, a, b) : undefined; }
  const cA = new THREE.Color(), cB = new THREE.Color();
  const grad = (a, b, y0, y1) => (x, y) => cA.set(a).lerp(cB.set(b), clamp((y - y0) / (y1 - y0), 0, 1)).getHex();

  // ------------------------------------------------------------------------------------------ geometry
  function beetleGeo() {
    const mg = createMerger(THREE, []);
    mg.add(new THREE.SphereGeometry(1, 16, 8, 0, TAU, 0, PI / 2), mat4(THREE, 0, 0.1, -0.05, 0, 0, 0, 0.33, 0.27, 0.42),
      (x, y, z) => (Math.abs(x) < 0.018 ? 0x0a1218 : cA.set(0x163650).lerp(cB.set(0x3fae86), clamp(0.5 + x * 1.4 + (y - 0.2) * 2, 0, 1)).getHex()));
    mg.add(new THREE.SphereGeometry(1, 12, 6), mat4(THREE, 0, 0.1, -0.05, 0, 0, 0, 0.3, 0.06, 0.4), 0x1a1410);
    mg.add(new THREE.SphereGeometry(1, 12, 8), mat4(THREE, 0, 0.15, 0.36, 0, 0, 0, 0.22, 0.13, 0.13), 0x14202a);
    mg.add(new THREE.SphereGeometry(1, 10, 6), mat4(THREE, 0, 0.13, 0.5, 0, 0, 0, 0.12, 0.09, 0.1), 0x101820);
    mg.add(new THREE.ConeGeometry(0.045, 0.32, 6), mat4(THREE, 0, 0.24, 0.6, 1.0, 0, 0), 0x22262c);
    for (const s of [-1, 1]) mg.add(new THREE.ConeGeometry(0.025, 0.14, 4), mat4(THREE, s * 0.06, 0.08, 0.6, 1.6, 0, -s * 0.5), 0x2a2018);
    return mg.build();
  }
  function crabGeo() {
    const mg = createMerger(THREE, []);
    mg.add(lumpify(THREE, new THREE.SphereGeometry(1, 16, 8), 0.06, 3, 2), mat4(THREE, 0, 0.2, 0, 0, 0, 0, 0.36, 0.14, 0.27),
      (x, y, z) => cA.set(0xa83a1e).lerp(cB.set(0xf07a3a), clamp((y - 0.12) * 5 + Math.sin(x * 30) * 0.1, 0, 1)).getHex());
    for (const s of [-1, 1]) mg.add(new THREE.CylinderGeometry(0.018, 0.022, 0.14, 5), mat4(THREE, s * 0.08, 0.31, 0.2, 0.3, 0, 0), 0xd06a3a);
    return mg.build();
  }
  function boarGeo() {
    const mg = createMerger(THREE, []);
    mg.add(lumpify(THREE, new THREE.SphereGeometry(1, 18, 12), 0.05, 2.5, 4), mat4(THREE, 0, 0.62, -0.05, 0, 0, 0, 0.42, 0.44, 0.8), grad(0x3a2618, 0x5a3e28, 0.3, 1.0));
    for (let i = 0; i < 11; i++) { const z = 0.55 - i * 0.11; mg.add(new THREE.ConeGeometry(0.06, 0.22 - Math.abs(i - 4) * 0.012, 4), mat4(THREE, 0, 1.04 - Math.abs(z - 0.1) * 0.2, z, -0.5, 0, 0), 0x22160e); }
    mg.add(new THREE.SphereGeometry(1, 14, 10), mat4(THREE, 0, 0.62, 0.82, 0.35, 0, 0, 0.26, 0.28, 0.4), grad(0x3a2618, 0x52382a, 0.4, 0.9));
    mg.add(new THREE.CylinderGeometry(0.11, 0.13, 0.12, 12), mat4(THREE, 0, 0.5, 1.18, PI / 2 + 0.3, 0, 0), 0x8a6a62);
    for (const s of [-1, 1]) {
      mg.add(new THREE.SphereGeometry(0.025, 6, 4), mat4(THREE, s * 0.04, 0.48, 1.245), 0x1a1010);
      mg.add(new THREE.ConeGeometry(0.035, 0.24, 6), mat4(THREE, s * 0.12, 0.52, 1.05, -0.4, 0, s * 0.5), 0xf2ead8);
      mg.add(new THREE.ConeGeometry(0.08, 0.2, 5), mat4(THREE, s * 0.16, 0.9, 0.68, -0.3, 0, s * 0.4), 0x3a2618);
    }
    mg.add(new THREE.CylinderGeometry(0.02, 0.03, 0.25, 4), mat4(THREE, 0, 0.7, -0.88, -0.8, 0, 0), 0x2a1a10);
    return mg.build();
  }
  function thornGeo() {
    const mg = createMerger(THREE, []);
    for (let k = 0; k < 5; k++) {
      const a0 = (k / 5) * TAU, pts = [];
      for (let i = 0; i <= 8; i++) { const t = i / 8, a = a0 + t * 2.4, r = lerp(0.24, 0.07, t); pts.push(new THREE.Vector3(Math.cos(a) * r, t * 0.72, Math.sin(a) * r)); }
      mg.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 12, 0.055 - k * 0.004, 5, false), null, grad(0x2a1e12, 0x3e5a24, 0, 0.7));
    }
    mg.add(lumpify(THREE, new THREE.IcosahedronGeometry(0.21, 1), 0.25, 5, 3), mat4(THREE, 0, 0.8, 0.02), grad(0x2a3a1a, 0x4a6a2a, 0.62, 0.98));
    const Rt = mulberry(77);
    for (let i = 0; i < 26; i++) {
      const y = Rt() * 0.9, a = Rt() * TAU, r = y > 0.68 ? 0.2 : lerp(0.27, 0.1, y / 0.7);
      mg.add(new THREE.ConeGeometry(0.022, 0.13, 4), mat4(THREE, Math.cos(a) * r, y, Math.sin(a) * r, 0, -a, PI / 2), (x, yy) => (yy > y + 0.0 ? 0xd8402a : 0x6a2a1a));
    }
    for (let i = 0; i < 6; i++) { const a = i * 1.1; mg.add(new THREE.IcosahedronGeometry(0.07, 0), mat4(THREE, Math.cos(a) * 0.2, 0.3 + i * 0.08, Math.sin(a) * 0.2, 0, 0, 0, 1.4, 0.4, 1), 0x4e7a2c); }
    return mg.build();
  }
  function legGeo() {
    const mg = createMerger(THREE, []);
    mg.add(new THREE.CylinderGeometry(0.02, 0.026, 0.24, 4).rotateZ(PI / 2 - 0.3).translate(0.11, 0.035, 0), null, 0xffffff);
    mg.add(new THREE.CylinderGeometry(0.012, 0.02, 0.24, 4).rotateZ(-0.5).translate(0.27, -0.04, 0), null, 0xffffff);
    return mg.build();
  }
  const postGeo = new THREE.CylinderGeometry(1, 0.7, 1, 7, 1).translate(0, -0.5, 0);
  {
    const p = postGeo.attributes.position, c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { const k = p.getY(i) < -0.85 ? 0.35 : 1; c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = k; }
    postGeo.setAttribute("color", new THREE.BufferAttribute(c, 3));
  }
  function clawGeo() {
    const mg = createMerger(THREE, []);
    mg.add(new THREE.CylinderGeometry(0.03, 0.035, 0.16, 5).rotateX(PI / 2).translate(0, 0, 0.08), null, 0xc8502a);
    mg.add(new THREE.SphereGeometry(1, 10, 6), mat4(THREE, 0, 0, 0.24, 0, 0, 0, 0.09, 0.07, 0.12), 0xe0602e);
    mg.add(new THREE.ConeGeometry(0.035, 0.16, 5).rotateX(PI / 2), mat4(THREE, 0.025, 0.02, 0.38, 0, 0.15, 0), 0xf0e0c8);
    mg.add(new THREE.ConeGeometry(0.03, 0.13, 5).rotateX(PI / 2), mat4(THREE, -0.02, -0.02, 0.36, 0, -0.2, 0), 0xf0e0c8);
    return mg.build();
  }
  function whipGeo() {
    const mg = createMerger(THREE, []);
    const pts = [];
    for (let i = 0; i <= 6; i++) { const t = i / 6; pts.push(new THREE.Vector3(Math.sin(t * 5) * 0.04, Math.sin(t * PI * 0.6) * 0.25, t * 0.85)); }
    const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 10, 0.03, 4, false);
    const p = tube.attributes.position;
    for (let i = 0; i < p.count; i++) { const k = 1 - clamp(p.getZ(i) / 0.95, 0, 0.85); const ax = pts[Math.min(6, Math.round(p.getZ(i) / 0.85 * 6))]; p.setX(i, ax.x + (p.getX(i) - ax.x) * k); p.setY(i, ax.y + (p.getY(i) - ax.y) * k); }
    tube.computeVertexNormals();
    mg.add(tube, null, 0x3a4a20);
    for (let i = 1; i < 7; i++) { const t = i / 7; mg.add(new THREE.ConeGeometry(0.016, 0.08, 4), mat4(THREE, 0, Math.sin(t * PI * 0.6) * 0.25 + 0.03, t * 0.85, 0, 0, (i % 2 ? 1 : -1) * 1.2), 0xd04030); }
    return mg.build();
  }
  function batGeo() {
    const mg = createMerger(THREE, []);
    mg.add(new THREE.SphereGeometry(1, 10, 8), mat4(THREE, 0, 0, 0, 0, 0, 0, 0.1, 0.09, 0.16), 0x2a2030);
    mg.add(new THREE.SphereGeometry(1, 8, 6), mat4(THREE, 0, 0.04, 0.15, 0, 0, 0, 0.07, 0.065, 0.07), 0x30243a);
    for (const s of [-1, 1]) mg.add(new THREE.ConeGeometry(0.025, 0.08, 4), mat4(THREE, s * 0.04, 0.12, 0.15), 0x30243a);
    return mg.build();
  }
  function wingGeo() {
    const sh = new THREE.Shape();
    sh.moveTo(0, 0.05); sh.lineTo(0.38, 0.08); sh.lineTo(0.42, -0.02);
    sh.quadraticCurveTo(0.34, -0.06, 0.3, -0.12); sh.quadraticCurveTo(0.22, -0.06, 0.18, -0.13); sh.quadraticCurveTo(0.1, -0.05, 0.04, -0.1); sh.lineTo(0, -0.06);
    const g = new THREE.ShapeGeometry(sh, 3).rotateX(-PI / 2);
    const c = new Float32Array(g.attributes.position.count * 3).fill(0.2);
    g.setAttribute("color", new THREE.BufferAttribute(c, 3));
    return g;
  }

  const lam = new THREE.MeshLambertMaterial({ vertexColors: true });
  const lamD = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  function IM(geo, mat, n, name, shadow) {
    const m = new THREE.InstancedMesh(geo, mat, n);
    m.name = name; m.count = 0; m.frustumCulled = false; m.castShadow = !!shadow;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < n; i++) m.setColorAt(i, cA.setRGB(1, 1, 1));
    m.instanceColor.setUsage(THREE.DynamicDrawUsage);
    group.add(m);
    return m;
  }
  const B = {
    beetle: IM(beetleGeo(), lam, KIND.beetle.max, "a2beetles", true),
    crab: IM(crabGeo(), lam, KIND.crab.max, "a2crabs", true),
    boar: IM(boarGeo(), lam, KIND.boar.max, "a2boars", true),
    thorn: IM(thornGeo(), lam, KIND.thornling.max + KIND.bramble.max, "a2thorns", true),
    bat: IM(batGeo(), lam, KIND.bat.max, "a2bats", false),
  };
  const legs = IM(legGeo(), lam, 100, "a2legs", false);
  const posts = IM(postGeo, lam, 8, "a2posts", true);
  const claws = IM(clawGeo(), lam, 10, "a2claws", true);
  const whips = IM(whipGeo(), lam, 32, "a2whips", false);
  const wings = IM(wingGeo(), lamD, 10, "a2wings", false);
  const eyes = IM(new THREE.SphereGeometry(0.03, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }), 70, "a2eyes", false);
  // fireflies: tiny bodies + additive halos (one Points cloud)
  const flyBody = IM(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }), KIND.firefly.max, "a2flyBodies", false);
  const haloPos = new Float32Array(KIND.firefly.max * 3), haloCol = new Float32Array(KIND.firefly.max * 3), haloSize = new Float32Array(KIND.firefly.max);
  const haloGeo = new THREE.BufferGeometry();
  haloGeo.setAttribute("position", new THREE.BufferAttribute(haloPos, 3).setUsage(THREE.DynamicDrawUsage));
  haloGeo.setAttribute("color", new THREE.BufferAttribute(haloCol, 3).setUsage(THREE.DynamicDrawUsage));
  haloGeo.setAttribute("aSize", new THREE.BufferAttribute(haloSize, 1).setUsage(THREE.DynamicDrawUsage));
  const haloMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true,
    vertexShader: "attribute float aSize; varying vec3 vC; void main(){ vC = color; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = aSize * 420.0 / max(-mv.z, 0.5); }",
    fragmentShader: "varying vec3 vC; void main(){ float r = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, r); a = a * a; if (a < 0.01) discard; gl_FragColor = vec4(vC * a, a); }",
  });
  const halos = new THREE.Points(haloGeo, haloMat);
  halos.frustumCulled = false; halos.name = "a2flyHalos";
  group.add(halos);

  // ------------------------------------------------------------------------------------------ scratch + compose
  const M = new THREE.Matrix4(), L = new THREE.Matrix4(), W = new THREE.Matrix4(), Z = new THREE.Matrix4().makeScale(0, 0, 0);
  const Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, "YXZ"), V = new THREE.Vector3(), SV = new THREE.Vector3();
  const C = new THREE.Color();
  function body(x, y, z, yaw, pitch, roll, sx, sy, sz) { E.set(pitch, yaw, roll); Q.setFromEuler(E); M.compose(V.set(x, y, z), Q, SV.set(sx, sy, sz)); return M; }
  function part(lx, ly, lz, rx, ry, rz, sx, sy, sz) { E.set(rx, ry, rz); Q.setFromEuler(E); L.compose(V.set(lx, ly, lz), Q, SV.set(sx, sy, sz)); return W.multiplyMatrices(M, L); }
  const cnt = { legs: 0, posts: 0, claws: 0, whips: 0, wings: 0, eyes: 0, fly: 0, b: { beetle: 0, crab: 0, boar: 0, thorn: 0, bat: 0 } };
  function eye(x, y, z, r, g, b, s) { if (cnt.eyes >= 70) return; eyes.setMatrixAt(cnt.eyes, part(x, y, z, 0, 0, 0, s, s, s)); eyes.setColorAt(cnt.eyes, C.setRGB(r, g, b)); cnt.eyes++; }

  // ------------------------------------------------------------------------------------------ the creatures
  const list = [];
  for (const k in KIND) for (let i = 0; i < KIND[k].max; i++) list.push({ kind: k, on: false, alive: false, st: "", t: 0, x: 0, y: 0, z: 0, yaw: 0, hp: 1, max: 1, ph: rr(0, 10), flash: 0, s: 1, dz: -1, tg: -1, ax: 0, az: 0, ay: 0, vx: 0, vz: 0, orbitA: 0, orbitR: 4, orbitY: 1.6, fade: 1, roll: 0, hitDone: false, spd: 1, wait: 0, stars: 0, i });
  const arena = { x: 0, z: 0, r: 10 };
  const foes = {
    group, list, arena,
    frozen: false,
    onEvent: null,   // (type, e): "hit" | "ko" | "hurt" (it hit you) | "gone" | "calm"
    tokens: 2,       // ground attackers winding up at once
    dmg: 1,
    spawn, update, strike, scream, clear, calmAll, count, alive,
    get busy() { let n = 0; for (const e of list) if (e.alive) n++; return n; },
  };
  function emit(t, e) { if (foes.onEvent) foes.onEvent(t, e); }
  function gy(x, z) { const h = world.heightAt(x, z), w = world.waterAt(x, z) - 0.1; return h > w ? h : w; }
  function cancelDz(e) { if (e.dz >= 0) { vfx("dangerCancel", e.dz); e.dz = -1; } if (e.tg >= 0) { vfx("telegraphCancel", e.tg); e.tg = -1; } }
  function setSt(e, s) { e.st = s; e.t = 0; e.hitDone = false; }

  // spawn(kind, x, z, { delay }) -> e (or null when that kind is full)
  function spawn(kind, x, z, o) {
    const K = KIND[kind];
    let e = null;
    for (const q of list) if (q.kind === kind && !q.on) { e = q; break; }
    if (!e) return null;
    e.on = true; e.alive = true; e.hp = e.max = K.hp; e.x = x; e.z = z; e.y = gy(x, z);
    e.yaw = Math.atan2(player.x - x, player.z - z); e.flash = 0; e.s = 1; e.fade = 1; e.roll = 0; e.stars = 0;
    e.vx = e.vz = 0; e.spd = K.spd * rr(0.9, 1.1); e.wait = (o && o.delay) || 0; e.dz = -1; e.tg = -1;
    e.orbitA = Math.atan2(x - player.x, z - player.z); e.orbitR = rr(3.6, 5.6); e.orbitY = rr(1.3, 2.2);
    setSt(e, "rise");
    if (kind === "thornling" || kind === "bramble") e.dz = vfx("dangerZone", { shape: "circle", x, z, r: kind === "bramble" ? 1.4 : 0.9, seconds: K.rise + e.wait, colorHex: 0xff5a30 });
    if (kind === "firefly") e.y = gy(x, z) + 3.5;
    if (kind === "bat") { e.y = 5; setSt(e, "away"); e.wait = rr(0.5, 2.5) + ((o && o.delay) || 0); }
    return e;
  }
  function count(kind) { let n = 0; for (const e of list) if (e.alive && (!kind || e.kind === kind)) n++; return n; }
  function alive() { return count(); }
  function clear() {
    for (const e of list) { cancelDz(e); e.on = e.alive = false; e.st = ""; }
  }
  function busyTokens() { let n = 0; for (const e of list) if (e.alive && GROUND[e.kind] && (e.st === "wind" || e.st === "act")) n++; return n; }
  function divers(kind) { let n = 0; for (const e of list) if (e.alive && e.kind === kind && (e.st === "wind" || e.st === "act")) n++; return n; }
  function hurtPlayer(e, knock) {
    const h = ctx.health;
    if (!h || !h.on) return false;
    const ok = h.damage(foes.dmg, { x: e.x, z: e.z, kind: "melee", knock: knock || 3.5 });
    if (ok) emit("hurt", e);
    return ok;
  }
  function knockOut(e) {
    cancelDz(e);
    e.alive = false; e.flash = 0.2;
    if (e.kind === "firefly") { setSt(e, "calm"); S("swarmCalm"); vfx("sparkle", V.set(e.x, e.y, e.z), 0x9aff7a, 8); }
    else if (e.kind === "bat") { setSt(e, "flee"); S("batScreech"); }
    else { setSt(e, "ko"); S("critterPoof", e.kind === "boar" || e.kind === "bramble" ? 1 : 0.6); vfx("leaves", e.x, e.y + 0.4, e.z, 10, e.kind === "thornling" || e.kind === "bramble" ? 0x4e6a2c : 0x8a6a3a); }
    emit("ko", e);
  }
  function damage(e, n, fromX, fromZ, push) {
    if (!e.alive) return false;
    e.hp -= n; e.flash = 0.14;
    const dx = e.x - fromX, dz = e.z - fromZ, d = Math.hypot(dx, dz) || 1;
    if (GROUND[e.kind]) { e.vx += (dx / d) * (push || 3) / (e.kind === "boar" || e.kind === "bramble" ? 2.5 : 1); e.vz += (dz / d) * (push || 3) / (e.kind === "boar" || e.kind === "bramble" ? 2.5 : 1); }
    vfx("hitBurst", V.set(e.x, e.y + (GROUND[e.kind] ? 0.4 * e.s : 0), e.z), e.kind === "firefly" ? 0xffd070 : 0xfff2c0);
    emit("hit", e);
    if (e.hp <= 0) { knockOut(e); return true; }
    // a hit interrupts a windup (fair: you got there first)
    if (GROUND[e.kind] && e.st === "wind" && e.kind !== "boar" && e.kind !== "bramble") { cancelDz(e); setSt(e, "rec"); }
    return true;
  }
  // the player's sting / slap lands now. Returns the number of creatures hit.
  function strike(kind, px, pz, yaw, py) {
    const range = kind === "slap" ? 1.8 : 1.45, maxN = kind === "slap" ? 3 : 1;
    let n = 0;
    for (let pass = 0; pass < maxN; pass++) {
      let best = null, bd = 1e9;
      for (const e of list) {
        if (!e.alive || e.hitMark === strikeId || e.st === "away" || (e.st === "rise" && e.t < KIND[e.kind].rise * 0.6)) continue;
        if (e.kind === "firefly" || e.kind === "bat") { if (e.y - (py || 0) > 1.15) continue; }
        const dx = e.x - px, dz = e.z - pz, d = Math.hypot(dx, dz) - KIND[e.kind].r * e.s;
        if (d > range) continue;
        const off = Math.abs(angDiff(Math.atan2(dx, dz), yaw));
        if (off > 1.35 && d > 0.6) continue;
        if (d < bd) { bd = d; best = e; }
      }
      if (!best) break;
      best.hitMark = strikeId;
      const dm = best.kind === "boar" && best.st === "crash" ? 2 : 1;
      damage(best, dm, px, pz, kind === "slap" ? 4 : 3);
      n++;
    }
    strikeId++;
    return n;
  }
  let strikeId = 1;
  // the scream: stuns ground creatures (1 damage), calms fireflies and knocks bats away within the radius
  function scream(x, z, power) {
    const rad = 4 + 3 * (power === undefined ? 1 : power);
    let n = 0;
    for (const e of list) {
      if (!e.alive || e.st === "away") continue;
      const d = Math.hypot(e.x - x, e.z - z);
      if (d > rad) continue;
      n++;
      if (!GROUND[e.kind]) { damage(e, 5, x, z); continue; }
      cancelDz(e);
      if (!damage(e, 1, x, z, 5)) continue;
      if (e.alive) { setSt(e, "stun"); e.wait = 2.0; }
    }
    return n;
  }
  function calmAll() { for (const e of list) if (e.alive && (e.kind === "firefly" || e.kind === "bat")) knockOut(e); }

  // ------------------------------------------------------------------------------------------ behaviour
  function inArena(e, r) {
    const dx = e.x - arena.x, dz = e.z - arena.z, d = Math.hypot(dx, dz), m = arena.r - r;
    if (d > m) { e.x = arena.x + (dx / d) * m; e.z = arena.z + (dz / d) * m; return true; }
    return false;
  }
  function turnTo(e, yaw, rate, dt) { const d = angDiff(yaw, e.yaw); e.yaw += clamp(d, -rate * dt, rate * dt); }
  function stepTo(e, tx, tz, speed, stop, dt) {
    const dx = tx - e.x, dz = tz - e.z, d = Math.hypot(dx, dz);
    if (d <= stop) return d;
    const k = Math.min(1, (speed * dt) / d);
    e.x += dx * k; e.z += dz * k;
    return d;
  }
  // keep ground creatures from stacking on each other
  function separate(e) {
    for (const o of list) {
      if (o === e || !o.alive || !GROUND[o.kind]) continue;
      const dx = e.x - o.x, dz = e.z - o.z, d = Math.hypot(dx, dz), m = (KIND[e.kind].r + KIND[o.kind].r) * 0.9;
      if (d < m && d > 1e-4) { const k = (m - d) * 0.5 / d; e.x += dx * k; e.z += dz * k; }
    }
    // the boulders
    const cl = world.colliders;
    for (let i = 0; i < cl.length; i++) { const c = cl[i], dx = e.x - c.x, dz = e.z - c.z, d = Math.hypot(dx, dz), m = c.r + KIND[e.kind].r * 0.8; if (d < m && d > 1e-4) { e.x = c.x + (dx / d) * m; e.z = c.z + (dz / d) * m; } }
  }
  function pdist(e) { return Math.hypot(player.x - e.x, player.z - e.z); }
  function faceP(e) { return Math.atan2(player.x - e.x, player.z - e.z); }

  function updateGround(e, dt) {
    const K = KIND[e.kind];
    e.t += dt;
    if (e.wait > 0 && e.st === "rise") { e.wait -= dt; e.t = 0; return; }
    // knock-back
    e.x += e.vx * dt; e.z += e.vz * dt;
    const damp = Math.exp(-6 * dt); e.vx *= damp; e.vz *= damp;
    const d = pdist(e);
    switch (e.st) {
      case "rise": {
        if (e.t < dt * 1.5) { if (e.kind === "beetle" || e.kind === "crab" || e.kind === "boar") vfx("leaves", e.x, e.y + 0.1, e.z, 6, 0x7a5a30); }
        if (e.t >= K.rise) {
          if ((e.kind === "thornling" || e.kind === "bramble")) {
            S("thornBurst"); vfx("dust", e.x, e.y, e.z, 0.6); vfx("leaves", e.x, e.y + 0.3, e.z, 8, 0x3a5a22);
            if (d < (e.kind === "bramble" ? 1.4 : 0.9)) hurtPlayer(e, 4);
            e.dz = -1;
          }
          setSt(e, "walk");
        }
        break;
      }
      case "walk": {
        if (e.kind === "boar") {
          // circle at a distance, then paw the ground
          const want = 6.5, a = Math.atan2(e.x - player.x, e.z - player.z) + dt * 0.35;
          stepTo(e, player.x + Math.sin(a) * want, player.z + Math.cos(a) * want, e.spd, 0.2, dt);
          turnTo(e, faceP(e), 3, dt);
          if (e.t > 2.2 && busyTokens() < foes.tokens) startWind(e);
          break;
        }
        if (e.kind === "crab") {
          // scuttle sideways round you, closing in
          const a = Math.atan2(e.x - player.x, e.z - player.z) + dt * 0.8 * (e.i % 2 ? 1 : -1);
          stepTo(e, player.x + Math.sin(a) * 1.4, player.z + Math.cos(a) * 1.4, e.spd, 0.05, dt);
          turnTo(e, faceP(e), 5, dt);
        } else {
          if (d > K.range * 0.9) stepTo(e, player.x, player.z, e.spd, K.range * 0.85, dt);
          turnTo(e, faceP(e), 4, dt);
        }
        if (d < K.range + 0.1 && e.t > 0.6 && busyTokens() < foes.tokens) startWind(e);
        break;
      }
      case "wind": {
        if (e.kind !== "boar") turnTo(e, faceP(e), e.kind === "crab" ? 2 : 1.2, dt * (e.t < K.wind * 0.5 ? 1 : 0.2));
        if (e.t >= K.wind) { setSt(e, "act"); S(e.kind === "boar" ? "boarCharge" : e.kind === "crab" ? "crabSnap" : e.kind === "beetle" ? "beetleClick" : "thornWhip"); if (e.kind === "bramble") vfx("slam", e.x, e.z, 2.1, 0xc06040); }
        break;
      }
      case "act": {
        if (e.kind === "boar") {
          const sp = 9.5;
          e.x += Math.sin(e.yaw) * sp * dt; e.z += Math.cos(e.yaw) * sp * dt;
          if (e.t % 0.12 < dt) vfx("footDust", e.x, e.y, e.z, 0.7, 0x7a6448);
          if (!e.hitDone && d < 1.0) { e.hitDone = true; hurtPlayer(e, 7); }
          const dx = e.x - arena.x, dz = e.z - arena.z;
          let crash = Math.hypot(dx, dz) > arena.r - 0.9;
          const cl = world.colliders;
          for (let i = 0; i < cl.length && !crash; i++) if (Math.hypot(e.x - cl[i].x, e.z - cl[i].z) < cl[i].r + 0.7) crash = true;
          if (crash || e.t > 2.5) { setSt(e, "crash"); e.wait = 2.8; vfx("slam", e.x + Math.sin(e.yaw) * 0.8, e.z + Math.cos(e.yaw) * 0.8, 1.6, 0xd8c8a0); S("boarCrash"); emit("crash", e); }
          break;
        }
        const tAct = e.kind === "bramble" ? 0.25 : e.kind === "beetle" ? 0.28 : 0.22;
        if (e.kind === "beetle") { const k = e.t < tAct ? 1 : 0; e.x += Math.sin(e.yaw) * 3.2 * dt * k; e.z += Math.cos(e.yaw) * 3.2 * dt * k; }
        if (!e.hitDone && e.t >= tAct * 0.6) {
          e.hitDone = true;
          if (e.kind === "beetle" && pdist(e) < 0.95) hurtPlayer(e, 3.5);
          else if (e.kind === "crab" && d < 1.85 && Math.abs(angDiff(faceP(e), e.yaw)) < 0.85) hurtPlayer(e, 3.5);
          else if (e.kind === "thornling") {
            const fx = Math.sin(e.yaw), fz = Math.cos(e.yaw), px = player.x - e.x, pz = player.z - e.z, along = px * fx + pz * fz, side = Math.abs(px * fz - pz * fx);
            if (along > -0.3 && along < 2.4 && side < 0.6) hurtPlayer(e, 3.5);
          } else if (e.kind === "bramble" && d < 2.1 && player.y - gy(player.x, player.z) < 0.4) hurtPlayer(e, 5);
        }
        if (e.t >= tAct + 0.15) setSt(e, "rec");
        break;
      }
      case "crash": case "stun": {
        e.wait -= dt;
        e.stars += dt;
        if (e.wait <= 0) setSt(e, "walk");
        break;
      }
      case "rec": {
        if (e.t >= K.rec) setSt(e, "walk");
        break;
      }
      case "ko": {
        e.roll = Math.min(PI, e.roll + dt * 9);
        if (e.t > 1.0) { setSt(e, "flee"); e.roll = 0; }
        break;
      }
      case "flee": {
        // scurry away from you, out of the clearing, and vanish into the trees
        const a = Math.atan2(e.x - player.x, e.z - player.z);
        turnTo(e, a, 6, dt);
        const sp = e.kind === "boar" ? 6 : 4;
        e.x += Math.sin(e.yaw) * sp * dt; e.z += Math.cos(e.yaw) * sp * dt;
        if (e.kind === "thornling" || e.kind === "bramble") e.fade = Math.max(0, 1 - e.t / 1.0);
        else if (Math.hypot(e.x - arena.x, e.z - arena.z) > arena.r + 1) e.fade = Math.max(0, e.fade - dt * 2);
        if (e.t > 3.5 || e.fade <= 0) { e.on = false; emit("gone", e); }
        break;
      }
    }
    if (e.st !== "flee" && e.st !== "ko") { inArena(e, K.r); separate(e); }
    e.y = gy(e.x, e.z);
  }
  function startWind(e) {
    const K = KIND[e.kind];
    setSt(e, "wind");
    e.yaw = faceP(e);
    const fx = Math.sin(e.yaw), fz = Math.cos(e.yaw);
    if (e.kind === "beetle") { e.dz = vfx("dangerZone", { shape: "circle", x: e.x + fx * 0.75, z: e.z + fz * 0.75, r: 0.75, seconds: K.wind, colorHex: 0xff4020 }); S("beetleClick"); }
    else if (e.kind === "crab") { e.dz = vfx("dangerZone", { shape: "cone", x: e.x, z: e.z, yaw: e.yaw, arc: 1.7, r: 1.9, seconds: K.wind, colorHex: 0xff4020 }); }
    else if (e.kind === "boar") {
      // the lane runs to the edge of the clearing
      let len = 2;
      for (; len < 26; len += 0.5) if (Math.hypot(e.x + fx * len - arena.x, e.z + fz * len - arena.z) > arena.r - 0.9) break;
      e.dz = vfx("dangerZone", { shape: "line", x: e.x, z: e.z, yaw: e.yaw, len, width: 1.5, seconds: K.wind, colorHex: 0xff3020 });
      S("boarPaw"); vfx("footDust", e.x, e.y, e.z, 0.9, 0x7a6448);
    } else if (e.kind === "thornling") { e.dz = vfx("dangerZone", { shape: "line", x: e.x, z: e.z, yaw: e.yaw, len: 2.4, width: 1.0, seconds: K.wind, colorHex: 0xff4020 }); S("thornCreak"); }
    else if (e.kind === "bramble") { e.dz = vfx("dangerZone", { shape: "circle", x: e.x, z: e.z, r: 2.1, seconds: K.wind, colorHex: 0xff4020 }); S("thornCreak"); }
  }

  function updateFly(e, dt) {
    const K = KIND.firefly;
    e.t += dt;
    const g = gy(player.x, player.z);
    switch (e.st) {
      case "rise": case "walk": {
        if (e.st === "rise" && e.t > K.rise) setSt(e, "walk");
        e.orbitA += dt * (0.7 + (e.i % 3) * 0.15) * (e.i % 2 ? 1 : -1);
        const tx = player.x + Math.sin(e.orbitA) * e.orbitR, tz = player.z + Math.cos(e.orbitA) * e.orbitR, ty = g + e.orbitY + Math.sin(e.t * 2 + e.i) * 0.25;
        stepTo(e, tx, tz, e.spd * 1.6, 0.02, dt);
        e.y += (ty - e.y) * Math.min(1, dt * 2);
        if (e.st === "walk" && e.t > 2 + (e.i % 4) && divers("firefly") < foes.flyTokens) {
          setSt(e, "wind");
          e.ax = player.x; e.az = player.z; e.ay = g + 0.25;
          V.set(e.x, e.y, e.z); SV.set(e.ax, e.ay, e.az);
          e.tg = vfx("telegraph", V, SV, K.wind, 0xff6a20);
          S("flyWhine");
        }
        break;
      }
      case "wind": {
        e.y += Math.sin(e.t * 40) * 0.004;
        if (e.t >= K.wind) { setSt(e, "act"); const dx = e.ax - e.x, dy = e.ay - e.y, dz = e.az - e.z, d = Math.hypot(dx, dy, dz) || 1; e.vx = dx / d; e.vz = dz / d; e.wait = dy / d; e.tg = -1; }
        break;
      }
      case "act": {
        const sp = 8.5;
        e.x += e.vx * sp * dt; e.z += e.vz * sp * dt; e.y += e.wait * sp * dt;
        if (!e.hitDone && Math.hypot(player.x - e.x, player.z - e.z) < 0.55 && Math.abs(player.y + 0.2 - e.y) < 0.55) { e.hitDone = true; hurtPlayer(e, 2.5); }
        const rem = Math.hypot(e.ax - e.x, e.az - e.z);
        if (rem < 0.25 || e.t > 1.4) { setSt(e, "rec"); e.y = Math.max(e.y, g + 0.45); }
        break;
      }
      case "rec": {
        // hovers low, dazed: sting it now!
        e.y += (gy(e.x, e.z) + 0.55 - e.y) * Math.min(1, dt * 4);
        if (e.t > K.rec) { setSt(e, "walk"); e.orbitA = Math.atan2(e.x - player.x, e.z - player.z); }
        break;
      }
      case "calm": {
        e.y += dt * 0.9; e.x += Math.sin(e.t * 2 + e.i) * dt * 0.5;
        e.fade = Math.max(0, 1 - e.t / 2.8);
        if (e.t > 2.8) { e.on = false; emit("gone", e); }
        break;
      }
    }
  }
  function updateBat(e, dt) {
    e.t += dt;
    switch (e.st) {
      case "away": {
        e.wait -= dt;
        e.y = 6;
        if (e.wait <= 0 && divers("bat") < 1) {
          // a lane across the clearing through where you stand
          const a = rr(0, TAU), r = arena.r + 2;
          const bx = arena.x + Math.sin(a) * r, bz = arena.z + Math.cos(a) * r;
          e.yaw = Math.atan2(player.x - bx, player.z - bz);
          e.x = bx; e.z = bz; e.y = 4;
          const len = Math.hypot(player.x - bx, player.z - bz) + arena.r + 2;
          e.ax = len;
          setSt(e, "wind");
          e.dz = vfx("dangerZone", { shape: "line", x: bx, z: bz, yaw: e.yaw, len, width: 1.4, seconds: KIND.bat.wind, colorHex: 0xc050ff });
          S("batScreech");
        }
        break;
      }
      case "wind": {
        e.y += (3 - e.y) * Math.min(1, dt * 3);
        if (e.t >= KIND.bat.wind) { setSt(e, "act"); e.dz = -1; }
        break;
      }
      case "act": {
        const sp = 11;
        e.x += Math.sin(e.yaw) * sp * dt; e.z += Math.cos(e.yaw) * sp * dt;
        const g = gy(e.x, e.z);
        e.y += (g + 0.45 - e.y) * Math.min(1, dt * 9);
        if (!e.hitDone && Math.hypot(player.x - e.x, player.z - e.z) < 0.8 && player.y - gy(player.x, player.z) < 0.45) { e.hitDone = true; hurtPlayer(e, 3); }
        if (e.t * sp > e.ax) { setSt(e, "away"); e.wait = rr(2.5, 4.5); }
        break;
      }
      case "flee": {
        e.y += dt * 4; e.x += Math.sin(e.yaw) * dt * 6; e.z += Math.cos(e.yaw) * dt * 6;
        e.fade = Math.max(0, 1 - e.t / 1.5);
        if (e.t > 1.5) { e.on = false; emit("gone", e); }
        break;
      }
    }
  }

  // ------------------------------------------------------------------------------------------ drawing
  function setB(kind, mesh, e, x, y, z, yaw, pitch, roll, s, sy, tint) {
    body(x, y, z, yaw, pitch, roll, s, s * (sy || 1), s);
    const i = cnt.b[kind]++;
    mesh.setMatrixAt(i, M);
    const f = e.flash > 0 ? 2.4 : 1;
    if (tint) mesh.setColorAt(i, C.setRGB(tint[0] * f, tint[1] * f, tint[2] * f)); else mesh.setColorAt(i, C.setRGB(f, f, f));
  }
  const RED = [1, 0.25, 0.1], AMBER = [1, 0.6, 0.1], DAZE = [0.9, 0.9, 1];
  const BRAMBLE_T = [0.62, 0.55, 0.5], NORM = [1, 1, 1];
  function legSet(lx, ly, lz, side, swing, lift, s, r, g, b) {
    if (cnt.legs >= 100) return;
    legs.setMatrixAt(cnt.legs, part(lx, ly, lz, 0, side > 0 ? swing : PI - swing, side * lift, s, s, s));
    legs.setColorAt(cnt.legs, C.setRGB(r, g, b));
    cnt.legs++;
  }
  function eyeCol(e) { return e.st === "crash" || e.st === "stun" || e.st === "ko" ? DAZE : e.st === "wind" || e.st === "act" ? RED : AMBER; }
  function starsAt(e, h) { if ((e.st === "crash" || e.st === "stun" || e.st === "ko") && (e.t % 0.5) < 0.034) vfx("sparkle", V.set(e.x, e.y + h, e.z), 0xfff2a0, 3); }
  function draw(e) {
    const K = KIND[e.kind], st = e.st, t = e.t, ph = e.ph;
    let grow = 1;
    if (st === "rise") grow = e.wait > 0 ? 0 : Math.min(1, t / K.rise);
    const sc = e.s * (e.kind === "thornling" || e.kind === "bramble" ? grow : 1) * e.fade;
    if (sc <= 0.001) return;
    const walking = st === "walk" || st === "flee" || (e.kind === "boar" && st === "act");
    const wph = ph + t * (st === "flee" ? 22 : e.kind === "boar" && st === "act" ? 20 : 12);
    const sink = st === "rise" && GROUND[e.kind] && e.kind !== "thornling" && e.kind !== "bramble" ? (1 - grow) * 0.35 : 0;
    if (e.kind === "beetle") {
      const rear = st === "wind" ? Math.min(1, t / 0.3) * -0.5 : st === "act" ? 0.25 : 0;
      setB("beetle", B.beetle, e, e.x, e.y - sink, e.z, e.yaw, rear, e.roll, 1.15 * sc);
      for (let i = 0; i < 6; i++) {
        const side = i < 3 ? 1 : -1, k = i % 3, z = 0.26 - k * 0.2;
        const sw = walking ? Math.sin(wph + k * 2.1 + (side > 0 ? 0 : PI)) * 0.45 : st === "ko" ? Math.sin(t * 30 + i) * 0.6 : 0;
        legSet(side * 0.24, 0.12, z, side, sw - (k - 1) * 0.5, 0.2 + Math.max(0, Math.sin(wph + k * 2.1)) * 0.25, 1, 0.12, 0.12, 0.14);
      }
      const c = eyeCol(e);
      eye(0.07, 0.17, 0.57, c[0], c[1], c[2], 0.9); eye(-0.07, 0.17, 0.57, c[0], c[1], c[2], 0.9);
      starsAt(e, 0.5);
    } else if (e.kind === "crab") {
      const side = Math.sin(wph * 0.8) * 0.05;
      setB("crab", B.crab, e, e.x, e.y - sink + 0.02 + Math.abs(side), e.z, e.yaw, 0, e.roll, 1.25 * sc);
      for (let i = 0; i < 6; i++) {
        const s = i < 3 ? 1 : -1, k = i % 3;
        const sw = walking ? Math.sin(wph + k * 2 + (s > 0 ? 0 : PI)) * 0.35 : st === "ko" ? Math.sin(t * 30 + i) * 0.5 : 0;
        legSet(s * 0.3, 0.18, 0.08 - k * 0.12, s, sw - (k - 1) * 0.5 - 0.2, 0.15 + Math.max(0, Math.sin(wph + k * 2)) * 0.3, 1.05, 0.85, 0.32, 0.15);
      }
      const up = st === "wind" ? Math.min(1, t / 0.25) : 0, snap = st === "act" ? 1 - Math.min(1, t / 0.15) : 0;
      for (const s of [-1, 1]) {
        if (cnt.claws >= 10) break;
        claws.setMatrixAt(cnt.claws, part(s * 0.32, 0.22, 0.18, -1.1 * up + 0.5 * snap + Math.sin(ph + t * 3) * 0.05, s * (0.5 - 0.4 * up), 0, 1.2, 1.2, 1.2));
        claws.setColorAt(cnt.claws, C.setRGB(e.flash > 0 ? 2.4 : 1, e.flash > 0 ? 2.4 : 1, e.flash > 0 ? 2.4 : 1));
        cnt.claws++;
      }
      const c = eyeCol(e);
      eye(0.08, 0.385, 0.22, c[0] * 0.3, c[1] * 0.3, c[2] * 0.3, 1.1); eye(-0.08, 0.385, 0.22, c[0] * 0.3, c[1] * 0.3, c[2] * 0.3, 1.1);
      starsAt(e, 0.6);
    } else if (e.kind === "boar") {
      const paw = st === "wind" ? Math.sin(t * 16) * 0.5 : 0, crash = st === "crash" ? Math.max(0, 1 - t * 2) * 0.3 : 0;
      const bob = walking ? Math.abs(Math.sin(wph)) * 0.05 : 0;
      const pitch = st === "wind" ? 0.12 : st === "act" ? 0.18 : st === "crash" ? -crash : 0;
      setB("boar", B.boar, e, e.x, e.y - sink + bob, e.z, e.yaw, pitch, e.roll + (st === "crash" ? Math.sin(t * 10) * 0.05 : 0), 1.05 * sc);
      const LP = [[0.24, 0.5], [-0.24, 0.5], [0.24, -0.5], [-0.24, -0.5]];
      for (let i = 0; i < 4; i++) {
        if (cnt.posts >= 8) break;
        const sw = walking ? Math.sin(wph + (i === 0 || i === 3 ? 0 : PI)) * 0.55 : i === 0 ? paw : st === "ko" ? Math.sin(t * 30 + i) * 0.7 : 0;
        posts.setMatrixAt(cnt.posts, part(LP[i][0], 0.48, LP[i][1], sw, 0, 0, 0.09, 0.5, 0.09));
        posts.setColorAt(cnt.posts, C.setRGB(0.26, 0.17, 0.11));
        cnt.posts++;
      }
      const c = eyeCol(e);
      eye(0.15, 0.72, 0.97, c[0], c[1], c[2], 1.2); eye(-0.15, 0.72, 0.97, c[0], c[1], c[2], 1.2);
      starsAt(e, 1.3);
    } else if (e.kind === "thornling" || e.kind === "bramble") {
      const big = e.kind === "bramble", bs = (big ? 1.75 : 1.05) * sc;
      const sway = Math.sin(ph + t * 2.2) * 0.08 + (st === "wind" ? -0.15 : st === "act" ? 0.25 : 0);
      setB("thorn", B.thorn, e, e.x, e.y, e.z, e.yaw, sway, e.roll + Math.sin(ph * 2 + t * 1.7) * 0.05, bs, st === "wind" && big ? 0.85 : 1, big ? BRAMBLE_T : NORM);
      const nW = big ? 3 : 2;
      for (let k = 0; k < nW; k++) {
        if (cnt.whips >= 32) break;
        const s = k === 2 ? 0 : k ? -1 : 1;
        const lift = st === "wind" ? -1.3 * Math.min(1, t / 0.4) : st === "act" ? 0.9 : -0.2 + Math.sin(ph + t * 3 + k) * 0.25;
        whips.setMatrixAt(cnt.whips, part(s * 0.17, 0.62, k === 2 ? -0.1 : 0.03, lift, s * 0.55 + (k === 2 ? PI : 0), 0, 1, 1, 1));
        whips.setColorAt(cnt.whips, C.setRGB(e.flash > 0 ? 2.4 : 1, e.flash > 0 ? 2.4 : 1, e.flash > 0 ? 2.4 : 1));
        cnt.whips++;
      }
      const c = eyeCol(e);
      eye(0.075, 0.84, 0.17, c[0], c[1], c[2], 1); eye(-0.075, 0.84, 0.17, c[0], c[1], c[2], 1);
      starsAt(e, big ? 1.8 : 1.1);
    } else if (e.kind === "bat") {
      if (st === "away") return;
      setB("bat", B.bat, e, e.x, e.y, e.z, e.yaw, 0, 0, 1.4 * e.fade);
      const fl = Math.sin(t * (st === "act" ? 26 : 18)) * 0.8;
      for (const s of [-1, 1]) {
        if (cnt.wings >= 10) break;
        wings.setMatrixAt(cnt.wings, part(s * 0.06, 0, 0, 0, s > 0 ? 0 : PI, s * fl, 1, 1, 1));
        cnt.wings++;
      }
      eye(0.035, 0.05, 0.21, 1, 0.3, 1, 0.7); eye(-0.035, 0.05, 0.21, 1, 0.3, 1, 0.7);
    } else if (e.kind === "firefly") {
      const i = cnt.fly++;
      const calm = st === "calm", hot = st === "wind" ? 1 + Math.sin(t * 30) * 0.3 : st === "act" ? 1.3 : 0.8;
      body(e.x, e.y, e.z, 0, 0, 0, e.fade, e.fade, e.fade);
      flyBody.setMatrixAt(i, M);
      flyBody.setColorAt(i, calm ? C.setRGB(0.7, 1, 0.4) : C.setRGB(1, 0.55, 0.2));
      haloPos[i * 3] = e.x; haloPos[i * 3 + 1] = e.y; haloPos[i * 3 + 2] = e.z;
      if (calm) { haloCol[i * 3] = 0.5; haloCol[i * 3 + 1] = 1; haloCol[i * 3 + 2] = 0.3; }
      else { haloCol[i * 3] = 1; haloCol[i * 3 + 1] = 0.35 * hot; haloCol[i * 3 + 2] = 0.08; }
      haloSize[i] = (calm ? 0.5 : 0.55 * hot) * e.fade;
    }
  }

  function update(dt) {
    cnt.legs = cnt.posts = cnt.claws = cnt.whips = cnt.wings = cnt.eyes = cnt.fly = 0;
    for (const k in cnt.b) cnt.b[k] = 0;
    for (const e of list) {
      if (!e.on) continue;
      if (!foes.frozen) {
        if (e.flash > 0) e.flash -= dt;
        if (GROUND[e.kind]) updateGround(e, dt);
        else if (e.kind === "firefly") updateFly(e, dt);
        else updateBat(e, dt);
      }
      if (e.on) draw(e);
    }
    for (const k in B) { const m = B[k]; m.count = cnt.b[k]; m.visible = m.count > 0; if (m.count) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; } }
    for (let i = 0; i < PARTS.length; i++) {
      const m = PARTS[i], n = cnt[PART_N[i]];
      m.count = n; m.visible = n > 0;
      if (n) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
    }
    halos.visible = cnt.fly > 0;
    if (cnt.fly) { haloGeo.setDrawRange(0, cnt.fly); haloGeo.attributes.position.needsUpdate = true; haloGeo.attributes.color.needsUpdate = true; haloGeo.attributes.aSize.needsUpdate = true; }
  }
  const PARTS = [legs, posts, claws, whips, wings, eyes, flyBody], PART_N = ["legs", "posts", "claws", "whips", "wings", "eyes", "fly"];
  foes.flyTokens = 1;
  // warm: show one of everything once (shader compile), returns undo
  foes.warm = () => { for (const k in B) { B[k].count = 1; B[k].visible = true; } return () => {}; };
  return foes;
}
