// tanks16.js - the tanks of level 16 (LEVELS4.md B5). createTanks16(ctx, fort) -> tanks (shared key "tanks16").
// Up to 4 tanks, every part INSTANCED (hull, turret, barrel, tracks+wheels with a scrolling tread shader, hatch, crew):
// 6 draw calls for all of them. Olive, chunky, rivets, a big white star on the side. Powerful and loud, never gory:
// a defeated tank coughs, puffs grey smoke, droops its barrel and its dizzy crew slump over the hatch rim.
//   tanks.spawn(i, x, z, { yaw, route, mode: "patrol"|"guard"|"hunt", heavy }) -> tank
//   tanks.climb(t) / slapHatch(t) -> 0..3 / screamHatch(t) / brace() (Space on the rock tell) / update(dt)
//   tanks.onEvent(type, t): "aim","fire","blast","mg","climbed","tell","thrown","hatch","stalled","treads"
// The rider: while you are on a deck, tanks.rider = t and tanks.deck(t, out) gives where you stand (the level moves you).
import { createMerger } from "./kit3.js";

const PI = Math.PI, TAU = PI * 2;
const MAXT = 4;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrap = (a) => { a = (a + PI) % TAU; if (a < 0) a += TAU; return a - PI; };
const STEER = (40 * PI) / 180, TURRET = (35 * PI) / 180;

export function createTanks16(ctx, fort) {
  const THREE = ctx.THREE, fx = ctx.fx || {}, audio = ctx.audio || {}, player = ctx.player;
  const s16 = ctx.shared ? ctx.shared("sound16", () => null) : null;
  const A = (name, a, b, c) => { const f = audio[name]; if (typeof f === "function") { try { return f.call(audio, a, b, c); } catch (e) { /* never fatal */ } } return undefined; };
  const S = (name, a, b) => { const f = s16 && s16[name]; if (typeof f === "function") { try { return f.call(s16, a, b); } catch (e) { /* never fatal */ } } return undefined; };
  const FX = (name, a, b, c, d, e, g) => { const f = fx[name]; if (typeof f === "function") { try { return f.call(fx, a, b, c, d, e, g); } catch (err) { /* never fatal */ } } return undefined; };
  const group = new THREE.Group(); group.name = "tanks16";

  // =====================================================================================================
  // geometry (local: +z forward, y up; the hull's origin on the ground)
  // =====================================================================================================
  const UNIT = new THREE.BoxGeometry(1, 1, 1);
  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e4 = new THREE.Euler(), v4 = new THREE.Vector3(), s4 = new THREE.Vector3();
  function put(mg, geo, x, y, z, rx, ry, rz, sx, sy, sz, col, ex) { e4.set(rx || 0, ry || 0, rz || 0); q4.setFromEuler(e4); m4.compose(v4.set(x, y, z), q4, s4.set(sx, sy, sz)); mg.add(geo, m4, col, ex); }
  const OL = 0x5f6b3a, OLD = 0x48522c, OLL = 0x75824a, DARK = 0x2c2f26, STEELC = 0x5a5d58;
  // ---- the hull: a sloped glacis, side skirts, rivets, the star, lamps, the engine deck grille, tow hooks
  const hullGeo = (() => {
    const mg = createMerger(THREE, []);
    put(mg, UNIT, 0, 0.95, -0.2, 0, 0, 0, 2.7, 0.7, 4.4, OL);                         // the body
    put(mg, UNIT, 0, 0.98, 2.05, -0.62, 0, 0, 2.7, 0.12, 1.25, OLL);                 // the glacis plate
    put(mg, UNIT, 0, 0.72, 2.25, 0, 0, 0, 2.6, 0.4, 0.5, OLD);
    put(mg, UNIT, 0, 1.28, -0.4, 0, 0, 0, 2.6, 0.06, 3.6, OLL);                      // the deck
    for (const s of [-1, 1]) {
      put(mg, UNIT, s * 1.42, 1.08, 0, 0, 0, 0, 0.2, 0.32, 5.0, OLD);                 // skirts
      for (let k = 0; k < 9; k++) put(mg, new THREE.SphereGeometry(0.045, 6, 4), s * 1.53, 1.1, -2.2 + k * 0.55, 0, 0, 0, 1, 1, 1, OLL);
      put(mg, new THREE.CylinderGeometry(0.11, 0.11, 0.1, 10).rotateZ(PI / 2), s * 1.05, 1.08, 2.62, 0, 0, 0, 1, 1, 1, 0xfff2c0);   // headlamps
      put(mg, UNIT, s * 0.9, 1.33, -2.25, 0, 0, 0, 0.5, 0.05, 0.4, DARK);             // exhausts
      put(mg, new THREE.CylinderGeometry(0.08, 0.08, 0.5, 8).rotateX(PI / 2), s * 0.9, 1.2, -2.55, 0, 0, 0, 1, 1, 1, DARK);
    }
    for (let k = 0; k < 5; k++) put(mg, UNIT, 0, 1.32, -1.0 - k * 0.24, 0, 0, 0, 1.6, 0.03, 0.08, DARK); // grille
    // the white star on both sides (two crossed triangles = a 6-point star: friendly, readable)
    const star = new THREE.CircleGeometry(0.42, 5).rotateY(PI / 2);
    for (const s of [-1, 1]) { put(mg, star, s * 1.535, 1.0, 0.4, 0, s > 0 ? 0 : PI, 0, 1, 1, 1, 0xf2efe6); put(mg, star, s * 1.535, 1.0, 0.4, 0, s > 0 ? 0 : PI, PI, 1, 1, 1, 0xf2efe6); }
    put(mg, UNIT, 0, 0.75, -2.45, 0, 0, 0, 1.8, 0.4, 0.15, OLD);                      // the rear plate
    for (const s of [-1, 1]) put(mg, new THREE.TorusGeometry(0.1, 0.03, 5, 10), s * 0.6, 0.7, 2.55, 0, 0, 0, 1, 1, 1, DARK);
    return mg.build();
  })();
  // ---- tracks + road wheels (aTread = 1 on the tread surfaces: the shader scrolls stripes on them)
  const trackGeo = (() => {
    const mg = createMerger(THREE, ["aTread"]);
    for (const s of [-1, 1]) {
      put(mg, UNIT, s * 1.5, 0.48, 0, 0, 0, 0, 0.62, 0.78, 4.6, 0x2a2b26, { aTread: 1 });
      put(mg, new THREE.CylinderGeometry(0.39, 0.39, 0.62, 12).rotateZ(PI / 2), s * 1.5, 0.48, 2.3, 0, 0, 0, 1, 1, 1, 0x2a2b26, { aTread: 1 });
      put(mg, new THREE.CylinderGeometry(0.39, 0.39, 0.62, 12).rotateZ(PI / 2), s * 1.5, 0.48, -2.3, 0, 0, 0, 1, 1, 1, 0x2a2b26, { aTread: 1 });
      for (let k = 0; k < 6; k++) put(mg, new THREE.CylinderGeometry(0.27, 0.27, 0.66, 12).rotateZ(PI / 2), s * 1.5, 0.36, -1.8 + k * 0.72, 0, 0, 0, 1, 1, 1, STEELC, { aTread: 0 });
      for (let k = 0; k < 6; k++) put(mg, new THREE.CylinderGeometry(0.09, 0.09, 0.68, 8).rotateZ(PI / 2), s * 1.5, 0.36, -1.8 + k * 0.72, 0, 0, 0, 1, 1, 1, OLL, { aTread: 0 });
    }
    return mg.build();
  })();
  // ---- the turret (with its hatch ring, an MG, periscopes, a stowage box); pivot at the turret ring centre
  const turretGeo = (() => {
    const mg = createMerger(THREE, []);
    const body = new THREE.CylinderGeometry(1.05, 1.2, 0.7, 10).scale(1, 1, 1.12);
    put(mg, body, 0, 0.35, 0, 0, PI / 10, 0, 1, 1, 1, OL);
    put(mg, UNIT, 0, 0.42, 0.95, 0, 0, 0, 0.9, 0.5, 0.5, OLL);                       // the mantlet
    put(mg, UNIT, 0, 0.32, -1.25, 0, 0, 0, 1.6, 0.45, 0.4, OLD);                     // the bustle box
    put(mg, new THREE.TorusGeometry(0.36, 0.06, 6, 14).rotateX(PI / 2), 0.4, 0.72, -0.45, 0, 0, 0, 1, 1, 1, OLD);
    put(mg, UNIT, -0.5, 0.82, -0.1, 0, 0, 0, 0.14, 0.2, 0.22, DARK);                 // periscope
    put(mg, new THREE.CylinderGeometry(0.04, 0.04, 0.9, 6).rotateX(PI / 2), -0.45, 0.95, 0.3, 0, 0, 0, 1, 1, 1, DARK); // MG
    put(mg, UNIT, -0.45, 0.85, -0.05, 0, 0, 0, 0.16, 0.16, 0.3, DARK);
    for (let k = 0; k < 10; k++) { const a = (k / 10) * TAU; put(mg, new THREE.SphereGeometry(0.04, 5, 4), Math.sin(a) * 1.02, 0.66, Math.cos(a) * 1.12, 0, 0, 0, 1, 1, 1, OLL); }
    return mg.build();
  })();
  // ---- the barrel (pivot at the mantlet, along +z)
  const barrelGeo = (() => {
    const mg = createMerger(THREE, []);
    put(mg, new THREE.CylinderGeometry(0.12, 0.14, 3.1, 12).rotateX(PI / 2), 0, 0, 1.55, 0, 0, 0, 1, 1, 1, OL);
    put(mg, new THREE.CylinderGeometry(0.17, 0.17, 0.42, 12).rotateX(PI / 2), 0, 0, 3.0, 0, 0, 0, 1, 1, 1, OLD);   // the muzzle brake
    put(mg, new THREE.CylinderGeometry(0.19, 0.19, 0.3, 12).rotateX(PI / 2), 0, 0, 0.2, 0, 0, 0, 1, 1, 1, OLD);
    return mg.build();
  })();
  // ---- the hatch lid (hinge at its back edge)
  const hatchGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.07, 14).translate(0, 0, 0.34);
  // ---- crew heads: a round face under a helmet (bloodless: dizzy stars come from fx)
  const crewGeo = (() => {
    const mg = createMerger(THREE, []);
    put(mg, new THREE.SphereGeometry(0.15, 12, 9), 0, 0, 0, 0, 0, 0, 1, 1.05, 1, 0xe3b28c);
    put(mg, new THREE.SphereGeometry(0.18, 12, 7, 0, TAU, 0, PI / 2), 0, 0.03, 0, 0, 0, 0, 1, 0.85, 1.05, OLD);
    put(mg, UNIT, 0, 0.02, 0.17, 0, 0, 0, 0.3, 0.03, 0.06, OLD);
    put(mg, new THREE.SphereGeometry(0.022, 6, 4), -0.055, 0.01, 0.135, 0, 0, 0, 1, 1, 1, 0x1a1a1a);
    put(mg, new THREE.SphereGeometry(0.022, 6, 4), 0.055, 0.01, 0.135, 0, 0, 0, 1, 1, 1, 0x1a1a1a);
    put(mg, UNIT, 0, -0.07, 0.14, 0, 0, 0, 0.07, 0.025, 0.02, 0x8a4a3a);
    put(mg, UNIT, 0, -0.16, 0, 0, 0, 0, 0.28, 0.12, 0.2, OL);                          // shoulders
    return mg.build();
  })();

  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.28 });
  const trackMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.2 });
  const aScroll = new THREE.InstancedBufferAttribute(new Float32Array(MAXT), 1);
  trackGeo.setAttribute("aScroll", aScroll);
  trackMat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute float aTread; attribute float aScroll; varying float vTread; varying float vTZ;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvTread = aTread; vTZ = position.y < 0.48 ? aScroll - position.z : position.z - aScroll;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vTread; varying float vTZ;")
      .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb *= mix(1.0, 0.55 + 0.45 * step(0.45, fract(vTZ * 3.2)), vTread);");
  };
  trackMat.customProgramCacheKey = () => "tanks16tread";
  const crewMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 });
  const mk = (geo, m, name) => { const im = new THREE.InstancedMesh(geo, m, name === "tankCrew" ? MAXT * 2 : MAXT); im.name = name; im.castShadow = true; im.frustumCulled = false; group.add(im); return im; };
  const hulls = mk(hullGeo, mat, "tankHulls"), tracks = mk(trackGeo, trackMat, "tankTracks"), turrets = mk(turretGeo, mat, "tankTurrets"),
    barrels = mk(barrelGeo, mat, "tankBarrels"), hatches = mk(hatchGeo, mat, "tankHatches"), crews = mk(crewGeo, crewMat, "tankCrew");
  crews.castShadow = false;
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  const tris = Math.round((hullGeo.index.count + trackGeo.index.count + turretGeo.index.count + barrelGeo.index.count + hatchGeo.index.count + 2 * crewGeo.index.count) / 3);

  // =====================================================================================================
  // the tanks
  // =====================================================================================================
  const list = [];
  for (let i = 0; i < MAXT; i++) {
    list.push({
      i, x: 0, z: 0, y: 0, yaw: 0, turretYaw: 0, pitch: 0, alive: false, used: false, stalled: false, stallT: 0, hatchHits: 0, hatchK: 0, crewK: 0, crewOut: false,
      state: "off", heavy: false, calm: false, mode: "patrol", route: null, ri: 0, speed: 0, scroll: 0, aimT: 0, aimId: -1, lockId: -1, lockX: 0, lockZ: 0, shots: 0, recT: 0,
      mgT: 0, mgCd: 2, mgId: -1, mgN: 0, mgShotT: 0, mgX: 0, mgZ: 0, treadT: 0, treadZone: 0, dip: 0, droop: 0, rockT: 0, tell: 0, braced: false, smokeT: 0,
      waitT: 0, scale: 1, col: [{ x: 0, z: 0, r: 1.55, on: false }, { x: 0, z: 0, r: 1.55, on: false }], engine: null, seen: false, shellT: -1, shellX: 0, shellZ: 0,
    });
  }
  const _p = { x: 0, z: 0 };
  const _from = new THREE.Vector3(), _to = new THREE.Vector3(), _m = new THREE.Matrix4(), _t = new THREE.Matrix4(), _r = new THREE.Matrix4();
  const tanks = {
    group, list, onEvent: null, rider: null, assist: 0, frozen: false, triangles: tris, drawCalls: 6,
    get alive() { let n = 0; for (const t of list) if (t.used && t.alive) n++; return n; },
    get stalledCount() { let n = 0; for (const t of list) if (t.used && !t.alive) n++; return n; },
    get colliders() { const out = []; for (const t of list) out.push(t.col[0], t.col[1]); return out; },
    spawn, reset, update, climb, slapHatch, screamHatch, brace, dismount, deck, behind, nearest, kill: knockOut,
  };
  function emit(type, t) { const f = tanks.onEvent; if (f) { try { f(type, t); } catch (e) { console.error(e); } } }
  const pan = (x, z) => (ctx.bearing ? clamp(Math.sin(ctx.bearing(x, z)), -1, 1) : 0);
  const dist = (x, z) => Math.hypot(x - player.x, z - player.z);

  function spawn(i, x, z, o) {
    o = o || {};
    const t = list[i]; if (!t) return null;
    t.used = true; t.alive = true; t.stalled = false; t.stallT = 0; t.hatchHits = 0; t.hatchK = 0; t.crewK = 0; t.crewOut = false;
    t.x = x; t.z = z; t.yaw = o.yaw || 0; t.turretYaw = t.yaw; t.pitch = 0; t.droop = 0;
    t.heavy = !!o.heavy; t.calm = !!o.calm; t.scale = t.heavy ? 1.25 : 1; t.mode = o.mode || "patrol"; t.route = o.route || null; t.ri = 0; t.speed = 0;
    t.state = "drive"; t.aimT = 0; t.recT = 0; t.mgCd = 2 + i; t.mgT = 0; t.mgN = 0; t.dip = 0; t.rockT = 0; t.tell = 0; t.smokeT = 0; t.waitT = 0; t.shellT = -1;
    t.col[0].on = t.col[1].on = true; t.col[0].r = t.col[1].r = 1.55 * t.scale;
    cancelFx(t);
    place(t);
    return t;
  }
  function cancelFx(t) {
    if (t.aimId >= 0) FX("telegraphCancel", t.aimId); t.aimId = -1;
    if (t.lockId >= 0) FX("dangerCancel", t.lockId); t.lockId = -1;
    if (t.mgId >= 0) FX("telegraphCancel", t.mgId); t.mgId = -1;
    if (t.treadZone) { FX("dangerCancel", t.treadZone); t.treadZone = 0; }
  }
  function reset() {
    for (const t of list) { cancelFx(t); t.used = false; t.alive = false; t.state = "off"; t.col[0].on = t.col[1].on = false; if (t.engine) { t.engine.stop(); t.engine = null; } }
    tanks.rider = null; tanks.frozen = false; tanks.assist = 0;
    for (let i = 0; i < MAXT; i++) { hulls.setMatrixAt(i, ZERO); tracks.setMatrixAt(i, ZERO); turrets.setMatrixAt(i, ZERO); barrels.setMatrixAt(i, ZERO); hatches.setMatrixAt(i, ZERO); crews.setMatrixAt(i * 2, ZERO); crews.setMatrixAt(i * 2 + 1, ZERO); }
    for (const im of [hulls, tracks, turrets, barrels, hatches, crews]) im.instanceMatrix.needsUpdate = true;
  }
  // where things are, in world space
  function place(t) {
    const i = t.i, s = t.scale;
    t.y = fort.heightAt(t.x, t.z);
    e4.set(t.dip * 0.09, t.yaw, t.dip * 0.05, "YXZ"); q4.setFromEuler(e4);
    _m.compose(v4.set(t.x, t.y, t.z), q4, s4.set(s, s, s));
    hulls.setMatrixAt(i, _m); tracks.setMatrixAt(i, _m);
    aScroll.setX(i, t.scroll);
    // turret: hull * T(0, 1.32, -0.25) * Ry(turretYaw - yaw)
    _t.makeRotationY(wrap(t.turretYaw - t.yaw)).setPosition(0, 1.32, -0.25);
    _t.premultiply(_m);
    turrets.setMatrixAt(i, _t);
    // barrel: turret * T(0, 0.42, 1.15) * Rx(-pitch + droop)
    _r.makeRotationX(-t.pitch + t.droop).setPosition(0, 0.42, 1.15);
    _r.premultiply(_t);
    barrels.setMatrixAt(i, _r);
    // hatch: turret * T(0.4, 0.74, -0.79) * Rx(-open)
    _r.makeRotationX(-t.hatchK * 1.9).setPosition(0.4, 0.74, -0.79);
    _r.premultiply(_t);
    hatches.setMatrixAt(i, _r);
    // the crew: two heads in the hatch (popK 0 hidden .. 1 up), slumped when knocked out
    for (let k = 0; k < 2; k++) {
      if (t.crewK < 0.02) { crews.setMatrixAt(i * 2 + k, ZERO); continue; }
      const sl = t.crewOut ? 1 : 0;
      e4.set(sl * 0.9, (k ? -0.5 : 0.5) + (sl ? (k ? 0.6 : -0.6) : 0), sl * (k ? 0.3 : -0.3)); q4.setFromEuler(e4);
      _r.compose(v4.set(0.4 + (k ? 0.14 : -0.14), 0.72 + 0.32 * t.crewK - sl * 0.06, -0.45 + (sl ? 0.22 : 0) + (k ? 0.05 : -0.05)), q4, s4.set(0.9, 0.9, 0.9));
      _r.premultiply(_t);
      crews.setMatrixAt(i * 2 + k, _r);
    }
    // two collider circles along the hull
    const fx0 = Math.sin(t.yaw) * 1.2 * s, fz0 = Math.cos(t.yaw) * 1.2 * s;
    t.col[0].x = t.x + fx0; t.col[0].z = t.z + fz0; t.col[1].x = t.x - fx0; t.col[1].z = t.z - fz0;
  }
  function muzzle(t, out) {
    const s = t.scale, c = Math.cos(t.turretYaw), sn = Math.sin(t.turretYaw);
    const L = (1.15 + 3.2) * s;
    out.set(t.x + Math.sin(t.yaw) * -0.25 * s + sn * L, t.y + (1.32 + 0.42) * s + Math.sin(t.pitch - t.droop) * 3.2 * s, t.z + Math.cos(t.yaw) * -0.25 * s + c * L);
    return out;
  }
  // is the player behind the tank (the rear 120 degrees), within reach to climb on
  function behind(t, x, z, r) {
    const dx = x - t.x, dz = z - t.z, d = Math.hypot(dx, dz);
    if (d > (r || 3.6) * t.scale) return false;
    const a = Math.abs(wrap(Math.atan2(dx, dz) - t.yaw));
    return a > (2 * PI) / 3 || t.stalled;
  }
  function nearest(x, z, r, aliveOnly) { let b = null, bd = r || 99; for (const t of list) { if (!t.used || (aliveOnly && !t.alive)) continue; const d = Math.hypot(t.x - x, t.z - z); if (d < bd) { bd = d; b = t; } } return b; }
  function deck(t, out) {
    const s = t.scale, c = Math.cos(t.yaw), sn = Math.sin(t.yaw);
    const lx = -0.2, lz = -1.4;                               // on the engine deck, behind the turret
    out.x = t.x + (lx * c + lz * sn) * s; out.z = t.z + (-lx * sn + lz * c) * s; out.y = t.y + 1.32 * s + 0.02 + t.dip * 0.08; out.yaw = t.turretYaw;
    return out;
  }
  function climb(t) {
    if (!t || !t.alive || tanks.rider) return false;
    tanks.rider = t; t.rockT = 2.2; t.tell = 0; t.braced = false;
    if (t.aimId >= 0) { FX("telegraphCancel", t.aimId); t.aimId = -1; }
    if (t.state === "aim") { t.state = "recover"; t.recT = 1; }
    A("armorClank", 0.4);
    emit("climbed", t);
    return true;
  }
  function dismount(t, thrown) {
    if (tanks.rider !== t) return;
    tanks.rider = null; t.tell = 0;
    if (thrown) emit("thrown", t);
  }
  // Space on the rock tell: you hold on
  function brace() { const t = tanks.rider; if (!t || t.tell <= 0) return false; t.braced = true; return true; }
  function slapHatch(t) {
    if (!t || !t.alive || tanks.rider !== t || t.hatchHits >= 3) return t ? t.hatchHits : 0;
    t.hatchHits++;
    S("hatchClank", pan(t.x, t.z), t.hatchHits >= 3);
    A("armorClank", 0.7);
    if (t.hatchHits >= 3) {
      t.hatchK = 0.01;
      A("guardVoice", "huh", pan(t.x, t.z), 0);
      emit("hatch", t);
    }
    return t.hatchHits;
  }
  function screamHatch(t) {
    if (!t || !t.alive || t.hatchHits < 3) return false;
    knockOut(t);
    return true;
  }
  function knockOut(t, quiet) {
    if (!t || !t.alive) return;
    t.alive = false; t.stalled = true; t.state = "stalled"; t.speed = 0; t.crewOut = true; t.crewK = 1; t.hatchK = Math.max(t.hatchK, 1);
    cancelFx(t);
    if (quiet) { t.droop = 0.22; place(t); return; }
    S("stallCough", pan(t.x, t.z));
    _from.set(t.x, t.y + 2.4 * t.scale, t.z - 0.4);
    FX("hearts", _from, 0); FX("smoke", t.x, t.y + 2 * t.scale, t.z, 0.8, 3);
    FX("sparkle", _from, 0xfff4a0, 10);
    if (t.engine) { t.engine.stop(); t.engine = null; }
    emit("stalled", t);
  }

  // =====================================================================================================
  // per frame
  // =====================================================================================================
  const CAN_SEE = 30;
  function update(dt) {
    let any = false;
    const busy = tanks.frozen || (ctx.cinema && ctx.cinema.playing);
    for (const t of list) {
      if (!t.used) continue;
      any = true;
      if (!t.alive) {
        t.droop = Math.min(0.22, t.droop + dt * 0.3); t.speed = 0;
        t.smokeT -= dt;
        if (t.smokeT <= 0) { t.smokeT = 1.4; FX("smoke", t.x - Math.sin(t.yaw) * 2.2 * t.scale, t.y + 1.4 * t.scale, t.z - Math.cos(t.yaw) * 2.2 * t.scale, 0.45, 2.2); }
        place(t); continue;
      }
      if (t.hatchK > 0 && t.hatchK < 1) { t.hatchK = Math.min(1, t.hatchK + dt * 3); t.crewK = Math.min(1, t.crewK + dt * 2.5); }
      if (t.stallT > 0) { t.stallT -= dt; if (t.stallT <= 0) { t.stalled = false; } }
      const riding = tanks.rider === t;
      const d = dist(t.x, t.z);
      // engine bed for the nearest tanks only
      if (!t.engine && d < 26 && s16 && s16.tankEngine) t.engine = s16.tankEngine();
      if (t.engine) { if (d > 30) { t.engine.stop(); t.engine = null; } else t.engine.set(clamp(1 - d / 28, 0, 1) * (t.stalled ? 0.3 : 0.6 + 0.4 * Math.min(1, t.speed / 2))); }
      // ---- driving
      let want = 0;
      if (!busy && !t.stalled) {
        let tx = t.x, tz = t.z, go = false;
        if (t.mode === "hunt" && !riding) { tx = player.x; tz = player.z; go = d > 9; }
        else if (t.route && t.route.length) {
          const p = t.route[t.ri % t.route.length];
          tx = p.x; tz = p.z; go = true;
          if (Math.hypot(tx - t.x, tz - t.z) < 1.5) {
            if (p.wait && t.waitT <= 0) t.waitT = p.wait;
            if (t.waitT > 0) { t.waitT -= dt; go = false; if (t.waitT <= 0) t.ri++; } else t.ri++;
          }
        }
        if (go) {
          const a = wrap(Math.atan2(tx - t.x, tz - t.z) - t.yaw);
          t.yaw = wrap(t.yaw + clamp(a, -STEER * dt, STEER * dt));
          want = (t.heavy ? 1.6 : 2.2) * (Math.abs(a) > 1.2 ? 0.25 : 1);
          // never into the player standing right in front for long: it slows when aiming
          if (t.state === "aim") want *= 0.4;
        }
      }
      t.speed += (want - t.speed) * Math.min(1, dt * 1.6);
      if (t.speed > 0.02) {
        const nx = t.x + Math.sin(t.yaw) * t.speed * dt, nz = t.z + Math.cos(t.yaw) * t.speed * dt;
        // the fort's walls stop it (tanks are big: radius 1.6)
        _p.x = nx; _p.z = nz;
        if (fort.confine) fort.confine(_p, 1.6 * t.scale);
        t.x = _p.x; t.z = _p.z;
        t.scroll += t.speed * dt;
      }
      // ---- the rock (only with a rider): every 2 s a 0.5 s tell; Space on the tell or you fall off
      if (riding) {
        if (t.tell > 0) {
          t.tell -= dt; t.dip = Math.sin((1 - t.tell / 0.5) * PI) * -1;
          if (t.tell <= 0) { t.dip = 0; if (!t.braced) dismount(t, true); t.rockT = 2; }
        } else {
          t.rockT -= dt;
          t.dip *= Math.max(0, 1 - dt * 6);
          if (t.rockT <= 0 && t.hatchHits < 3) { t.tell = 0.5; t.braced = false; S("rockTell"); emit("tell", t); }
        }
      } else t.dip *= Math.max(0, 1 - dt * 6);
      // ---- the guns
      // calm: driving its rounds, guns cold (seen from the overlook and the fence strip, before the motor pool)
      if (busy || t.stalled || riding || t.calm || ctx.health && ctx.health.dead) {
        if (t.state === "aim") { cancelFx(t); t.state = "recover"; t.recT = 1; }
        place(t); continue;
      }
      const sees = d < CAN_SEE && (!fort.sight || fort.sight(t.x, t.z, player.x, player.z)) && !player.hidden;
      t.seen = sees;
      // the turret tracks you while it sees you (else it looks ahead)
      const tgt = sees ? Math.atan2(player.x - t.x, player.z - t.z) : t.yaw;
      const da = wrap(tgt - t.turretYaw);
      t.turretYaw = wrap(t.turretYaw + clamp(da, -TURRET * dt, TURRET * dt));
      t.pitch += ((sees ? clamp(0.02 - (d - 10) * 0.004, -0.05, 0.08) : 0) - t.pitch) * Math.min(1, dt * 2);
      t.mgCd -= dt;
      const aimS = tanks.assist >= 1 ? 1.75 : 1.4, lockAt = aimS * (0.9 / 1.4);
      switch (t.state) {
        case "drive":
          if (sees && Math.abs(da) < 0.1 && d > 4.5 && d < 26) {
            t.state = "aim"; t.aimT = 0; t.shots = t.heavy ? 2 : 1;
            muzzle(t, _from); _to.set(player.x, player.y + 0.3, player.z);
            t.aimId = FX("telegraph", _from, _to, aimS, 0xff3020); if (t.aimId === undefined) t.aimId = -1;
            S("aimWhine", pan(t.x, t.z), aimS);
            emit("aim", t);
          } else if (sees && d < 15 && t.mgCd <= 0) startMG(t);
          break;
        case "aim":
          t.aimT += dt;
          if (t.lockId < 0 && t.aimT >= lockAt) {
            t.lockX = player.x; t.lockZ = player.z;
            const z0 = FX("dangerZone", { shape: "circle", x: t.lockX, z: t.lockZ, r: 2.8, seconds: aimS - lockAt + 0.5, colorHex: 0xff3020 });
            t.lockId = typeof z0 === "number" ? z0 : -1;
            if (t.lockId < 0) t.lockId = 0;
          }
          if (t.aimT >= aimS) fire(t);
          break;
        case "shell":
          t.shellT -= dt;
          if (t.shellT <= 0) {
            blast(t, t.shellX, t.shellZ);
            if (--t.shots > 0) { t.state = "gap"; t.recT = 0.6 - 0.5; }
            else { t.state = "recover"; t.recT = 2.5; t.smokeT = 0; }
          }
          break;
        case "gap":
          t.recT -= dt;
          if (t.recT <= 0) { t.lockX = player.x * 0.5 + t.lockX * 0.5; t.lockZ = player.z * 0.5 + t.lockZ * 0.5; FX("dangerZone", { shape: "circle", x: t.lockX, z: t.lockZ, r: 2.8, seconds: 0.6, colorHex: 0xff3020 }); fire(t); }
          break;
        case "recover":
          t.recT -= dt;
          t.smokeT -= dt;
          if (t.smokeT <= 0) { t.smokeT = 0.6; muzzle(t, _from); FX("smoke", _from.x, _from.y, _from.z, 0.25, 1.2); }
          if (t.recT <= 0) t.state = "drive";
          else if (sees && d < 15 && t.mgCd <= 0) startMG(t);
          break;
      }
      // the machine gun (runs beside the main gun's cycle)
      if (t.mgN > 0) {
        t.mgT -= dt;
        if (t.mgT <= 0) {
          t.mgT = 0.1; t.mgN--;
          muzzle(t, _from); _to.set(t.mgX + (Math.random() - 0.5) * 0.6, player.y + 0.3, t.mgZ + (Math.random() - 0.5) * 0.6);
          FX("tracer", _from, _to, 120, 0xffd070);
          S("mgShot", pan(t.x, t.z), d);
          if (Math.hypot(player.x - t.mgX, player.z - t.mgZ) < 1.1 && ctx.health) {
            ctx.health.damage(1, { x: t.x, z: t.z, kind: "bullet", knock: 1.5 });
          }
          if (t.mgN === 0) emit("mg", t);
        }
      } else if (t.mgId >= 0 && t.mgT > 0) {
        t.mgT -= dt;
        if (t.mgT <= 0) { t.mgId = -1; t.mgN = 6; t.mgT = 0; }
      }
      // the treads: in front, moving, within 2 m (a warning 0.6 s before)
      if (t.speed > 0.4) {
        const dx = player.x - t.x, dz = player.z - t.z, c = Math.cos(t.yaw), sn = Math.sin(t.yaw);
        const fwd = dx * sn + dz * c, side = dx * c - dz * sn;
        const front = 2.5 * t.scale;
        if (fwd > front - 0.5 && fwd < front + 2.0 + t.speed * 0.6 && Math.abs(side) < 1.8 * t.scale) {
          if (t.treadT <= 0) {
            t.treadT = 1.4;
            FX("dangerZone", { shape: "line", x: t.x + sn * front, z: t.z + c * front, yaw: t.yaw, len: 2.4, width: 3.2 * t.scale, seconds: 0.6, colorHex: 0xff6030 });
          }
          if (fwd < front + 2.0 && ctx.health && ctx.health.damage(tanks.assist >= 2 ? 1 : 2, { x: t.x, z: t.z, kind: "crash", knock: 6 })) emit("treads", t);
        }
      }
      if (t.treadT > 0) t.treadT -= dt;
      place(t);
    }
    if (any) {
      for (const im of [hulls, tracks, turrets, barrels, hatches, crews]) im.instanceMatrix.needsUpdate = true;
      aScroll.needsUpdate = true;
    }
  }
  function startMG(t) {
    t.mgCd = 4;
    t.mgX = player.x; t.mgZ = player.z;
    muzzle(t, _from); _to.set(player.x, player.y + 0.3, player.z);
    const tel = tanks.assist >= 1 ? 0.9 : 0.7;
    const id = FX("telegraph", _from, _to, tel, 0xffb030);
    t.mgId = typeof id === "number" ? id : 0;
    t.mgT = tel; t.mgN = 0;
  }
  function fire(t) {
    if (t.aimId >= 0) { FX("telegraphCancel", t.aimId); t.aimId = -1; }
    t.lockId = -1;
    t.state = "shell"; t.shellT = 0.5; t.shellX = t.lockX; t.shellZ = t.lockZ;
    muzzle(t, _from);
    FX("muzzleFlash", _from, Math.sin(t.turretYaw), Math.cos(t.turretYaw), 1.8);
    FX("smoke", _from.x, _from.y, _from.z, 0.6, 1.4);
    _to.set(t.shellX, fort.heightAt(t.shellX, t.shellZ) + 0.2, t.shellZ);
    FX("tracer", _from, _to, Math.max(10, _from.distanceTo(_to) / 0.5), 0xffe0a0);
    S("cannon", pan(t.x, t.z), dist(t.x, t.z));
    S("shellWhistle", pan(t.shellX, t.shellZ));
    t.dip = 0.5;
    if (ctx.cinema) ctx.cinema.shake(0.01, 0.2);
    emit("fire", t);
  }
  function blast(t, x, z) {
    const y = fort.heightAt(x, z);
    A("explosion", clamp(dist(x, z) / 40, 0, 1));
    FX("dust", x, y + 0.2, z, 1.4); FX("smoke", x, y + 0.3, z, 0.9, 2.2); FX("slam", x, z, 2.2, 0x4a4236, y);
    _from.set(x, y + 0.3, z); FX("crashSparks", _from, 14);
    if (ctx.cinema) ctx.cinema.shake(0.03 * clamp(1 - dist(x, z) / 30, 0.2, 1), 0.4);
    if (dist(x, z) < 2.8 && ctx.health) ctx.health.damage(tanks.assist >= 2 ? 1 : 2, { x, z, kind: "blast", knock: 6 });
    // sandbags in the radius break
    if (fort.cover) for (const c of fort.cover) if (c.on && c.break && Math.hypot(c.x - x, c.z - z) < 2.8 + c.r) c.break();
    // a shell near ANOTHER tank stalls it for 4 s
    for (const o of list) if (o !== t && o.used && o.alive && Math.hypot(o.x - x, o.z - z) < 3 * o.scale) { o.stalled = true; o.stallT = 4; o.speed = 0; FX("smoke", o.x, o.y + 1.5, o.z, 0.5, 2); }
    emit("blast", t);
  }

  reset();
  return tanks;
}
