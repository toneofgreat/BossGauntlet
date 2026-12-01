// fort16.js - THE MILITARY BASE of level 16 (LEVELS4.md B4). createFort16(ctx) -> world (shared key "fort16").
// NOT level 10's base.js: a bigger army base in a cleared valley, dusk turning to night.
//   south   the jungle edge, the overlook, the perimeter fence (chain link, a torn gap at x -14), the gate (x 12)
//   z 0-20  the fence strip: tall grass, crates, two south towers with sweeping SEARCHLIGHTS
//   z 20-52 the MOTOR POOL: two tank sheds, fuel drums, a ramp; the inner wall (z 52) with a vehicle gate (x 12)
//   barracks x -13..-3, z 41..63: the only way north on foot. 12 bunks, sleepers, the corner bed pulled from the wall
//   z 63-96 the YARD: parade ground, sandbag walls (shells break them), crates, ammo, BIG BERTHA's shed (east)
//   HQ      x 2..16, z 86..96, two storeys: the stairs (west strip), the corridor, the GENERAL'S OFFICE + the shelf
// No real lights: floodlight pools are a baked per-vertex term (aLamp) scaled by the night level; the searchlights are
// additive cones + ground discs (instanced); lamp heads, lit windows and the alarm beacons are one billboard mesh.
// Walls are axis-aligned boxes (confine; "small" ones let a platypus through but not a man), sight boxes block eyes,
// cover circles stop bullets (sandbag walls can be broken by tank shells: cover[i].break()).
import { createMerger, heightGrid, skyDome, lumpify, mulberry, textTexture } from "./kit3.js";

const PI = Math.PI, TAU = PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// the plan (metres)
const FX0 = -38, FX1 = 38, FZ0 = 0, FZ1 = 98;           // the fence
const X0 = -46, X1 = 46, Z0 = -36, Z1 = 102;            // the walkable world
const GAP = { x: -14, z: 0 };                           // the torn fence gap
const GATE = { x: 12, z: 0, x0: 8, x1: 16 };
const IGATE = { x: 12, z: 52, x0: 8, x1: 16 };          // the inner vehicle gate
const BAR = { x0: -13, x1: -3, z0: 41, z1: 63, door: -8 };
const HQ = { x0: 2, x1: 16, z0: 86, z1: 96, up: 3.2 };
const BERTHA = { x0: 26, x1: 36, z0: 66, z1: 76 };
const SHEDS = [{ x0: -36, x1: -26, z0: 22, z1: 30 }, { x0: -36, x1: -26, z0: 31, z1: 39 }];
const BED_Z = [44, 47.3, 50.6, 53.9, 57.2, 60.5];
const SLEEP_BEDS = [0, 2, 3, 5, 6, 8, 10];               // 7 of the 12 bunks have a sleeper (bed 11 = "bed 12": empty, pulled out)
const LAMPS = [
  { x: 12, y: 5.5, z: 5, r: 11, k: 1 }, { x: -20, y: 5.5, z: 24, r: 10, k: 0.9 }, { x: 2, y: 5.5, z: 30, r: 11, k: 1 },
  { x: -24, y: 5, z: 44, r: 9, k: 0.8 }, { x: 14, y: 5.5, z: 46, r: 10, k: 0.9 }, { x: -18, y: 6, z: 72, r: 12, k: 1 },
  { x: 4, y: 6, z: 70, r: 12, k: 1 }, { x: 22, y: 6, z: 80, r: 11, k: 1 }, { x: 9, y: 4.6, z: 84.6, r: 6, k: 0.9 },
  { x: 31, y: 4, z: 71, r: 7, k: 0.7 },
];
const OFFICE_LAMP = { x: 11, y: HQ.up + 1.2, z: 88.4, r: 4.5, k: 1.1 };
const ENVS = {
  dusk: { background: 0x433f5c, fog: [0x4e4664, 26, 120], hemi: [0xa596c4, 0x33301f, 0.95], sun: [0xffa070, 1.15], sunDir: [-0.72, 0.34, 0.42], far: 170 },
  night: { background: 0x0a1120, fog: [0x0d1526, 20, 96], hemi: [0x6078a6, 0x141810, 0.66], sun: [0x9ab4ff, 0.72], sunDir: [0.3, 0.8, 0.45], far: 150, dark: true },
};

export function createFort16(ctx) {
  const THREE = ctx.THREE;
  const audio = ctx.audio || {}, fx = ctx.fx || {};
  const R = mulberry(0x16f0);
  const rr = (a, b) => a + (b - a) * R();
  const group = new THREE.Group(); group.name = "fort16";
  const U = { uTime: { value: 0 }, uLampK: { value: 1 }, uAlarm: { value: 0 }, uNight: { value: 0 } };
  const sfx = (name, a, b, c) => { const f = audio[name]; if (typeof f === "function") { try { return f.call(audio, a, b, c); } catch (e) { /* never fatal */ } } return undefined; };
  const has = (name) => typeof fx[name] === "function";

  // =====================================================================================================
  // ground height and surfaces
  // =====================================================================================================
  function outside(x, z) { return Math.max(FX0 - x, x - FX1, FZ0 - z, z - FZ1, 0); }
  function baseH(x, z) {
    const d = outside(x, z);
    let h = 0;
    if (d > 0) h = sm(0, 14, d) * (1.8 + 1.2 * Math.sin(x * 0.11) * Math.cos(z * 0.09)) + 0.04 * d;
    h += 1.4 * Math.exp(-((x + 4) * (x + 4) + (z + 21) * (z + 21)) / 40);          // the overlook
    if (z < -4 && Math.abs(x - GATE.x) < 3) h *= 0.4;                                  // the road out
    h += 0.04 * Math.sin(x * 0.7) * Math.sin(z * 0.6);
    return h;
  }
  function inHQ(x, z) { return x > HQ.x0 && x < HQ.x1 && z > HQ.z0 && z < HQ.z1; }
  function inBarracks(x, z) { return x > BAR.x0 && x < BAR.x1 && z > BAR.z0 && z < BAR.z1; }
  function heightAt(x, z) {
    if (inHQ(x, z)) {
      if (x < 6) return z < 87 ? 0.02 : z < 93 ? ((z - 87) / 6) * HQ.up : HQ.up;     // the stair strip
      return HQ.up;
    }
    if (inBarracks(x, z)) return 0.06;
    if (x > FX0 && x < FX1 && z > FZ0 && z < FZ1) {
      if (z > 20 && z < 52) return 0.03;                                                // concrete
      return baseH(x, z) * 0.3;
    }
    return baseH(x, z);
  }
  const grass = [];                                                                     // tall grass patches (hide)
  function inGrass(x, z) { for (let i = 0; i < grass.length; i++) { const g = grass[i]; if ((x - g.x) * (x - g.x) + (z - g.z) * (z - g.z) < g.r * g.r) return true; } return false; }
  function surfaceAt(x, z) {
    if (inHQ(x, z) || inBarracks(x, z)) return "wood";
    if (x > FX0 && x < FX1 && z > 20 && z < 52) return "concrete";
    if (x > FX0 && x < FX1 && z > 63 && z < 86 && Math.abs(x) < 24) return "concrete";
    if (Math.abs(x - GATE.x) < 2.6 && z < 52) return "dirt";
    return inGrass(x, z) ? "grass" : "dirt";
  }

  // =====================================================================================================
  // registries: walls (confine boxes), sight boxes, cover circles, colliders, cover points
  // =====================================================================================================
  const walls = [], sightBoxes = [], cover = [], colliders = [], coverPoints = [];
  function wall(x0, x1, z0, z1, o) {
    o = o || {};
    const w = { x0, x1, z0, z1, on: true, small: !!o.small, sight: o.sight !== false, name: o.name || "" };
    walls.push(w);
    if (w.sight) sightBoxes.push(w);
    return w;
  }
  function coverPts(x, z, hw, hd) {
    coverPoints.push({ x, z: z - hd - 0.75, facing: 0 }, { x, z: z + hd + 0.75, facing: PI }, { x: x - hw - 0.75, z, facing: PI / 2 }, { x: x + hw + 0.75, z, facing: -PI / 2 });
  }

  // =====================================================================================================
  // baked floodlight term (per vertex): every merged mesh and the ground carry aLamp
  // =====================================================================================================
  function lampAt(x, y, z, indoor) {
    let s = 0;
    for (let i = 0; i < LAMPS.length; i++) {
      const L = LAMPS[i], dx = x - L.x, dz = z - L.z, q = 1 - (dx * dx + dz * dz) / (L.r * L.r);
      if (q > 0) s += L.k * q * q * (y < L.y ? 1 : 0.2);
    }
    const O = OFFICE_LAMP, dx = x - O.x, dz = z - O.z, dy = y - O.y, q = 1 - (dx * dx + dz * dz + dy * dy) / (O.r * O.r);
    if (q > 0 && inHQ(x, z) && y > HQ.up - 0.1) s += O.k * q * q;
    if (indoor) s *= 0.15;
    return Math.min(1.4, s);
  }
  const LAMP_COL = new THREE.Color(0xffc98a);
  function lampify(mat, key) {
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uLampK = U.uLampK; sh.uniforms.uLampCol = { value: LAMP_COL };
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute float aLamp; varying float vLamp;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvLamp = aLamp;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uLampK; uniform vec3 uLampCol; varying float vLamp;")
        .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uLampCol * vLamp * uLampK * 0.9;");
    };
    mat.customProgramCacheKey = () => "fort16lamp" + key;
    return mat;
  }

  // =====================================================================================================
  // ground + sky
  // =====================================================================================================
  const grid = heightGrid(THREE, {
    x0: X0, z0: Z0, nx: 47, nz: 70, pitch: 2,
    h: (x, z) => (inHQ(x, z) || inBarracks(x, z) ? 0.02 : heightAt(x, z) - 0.02),
    c: (x, z) => {
      const ins = x > FX0 && x < FX1 && z > FZ0 && z < FZ1;
      if (ins && z > 20 && z < 52) return ((Math.floor(x / 4) + Math.floor(z / 4)) & 1) ? 0x5e5c56 : 0x67645d;
      if (ins && z > 63 && z < 86 && Math.abs(x) < 24) return 0x6d6a62;
      if (Math.abs(x - GATE.x) < 2.4 && z < 52) return 0x6a5a44;
      const n = Math.sin(x * 0.9) * Math.cos(z * 0.7);
      if (!ins && z < -6) return n > 0.2 ? 0x2f4a24 : 0x37552a;
      return n > 0.4 ? 0x5a6a38 : n < -0.4 ? 0x6a6040 : 0x55643a;
    },
  });
  {
    const P = grid.geometry.attributes.position, a = new Float32Array(P.count);
    for (let i = 0; i < P.count; i++) a[i] = lampAt(P.getX(i), 0, P.getZ(i), false);
    grid.geometry.setAttribute("aLamp", new THREE.BufferAttribute(a, 1));
  }
  const ground = new THREE.Mesh(grid.geometry, lampify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96 }), "g"));
  ground.name = "fortGround"; ground.receiveShadow = true;
  group.add(ground);
  const sky = skyDome(THREE, { top: 0x2a3160, horizon: 0xe08a5a, bottom: 0x2a2a22, glowCol: 0xff7a40, glowDir: [-0.8, 0.1, 0.45], glowK: 0.9, uTime: U.uTime, clouds: 0.3, cloudCol: 0x8a6a7a, stars: 0.0, moon: 0, moonDir: [0.3, 0.6, 0.6] });
  sky.mesh.scale.setScalar(0.38); sky.mesh.name = "fortSky";
  group.add(sky.mesh);
  const SKY_DUSK = { top: new THREE.Color(0x2a3160), hor: new THREE.Color(0xe08a5a), cloud: new THREE.Color(0x8a6a7a) };
  const SKY_NIGHT = { top: new THREE.Color(0x050a1a), hor: new THREE.Color(0x1a2440), cloud: new THREE.Color(0x1a2034) };

  // =====================================================================================================
  // the static structures: ONE merged, vertex-coloured, lamp-baked mesh (walls, towers, sheds, posts, stairs ...)
  // =====================================================================================================
  const mg = createMerger(THREE, ["aLamp"]);
  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e4 = new THREE.Euler(), v4 = new THREE.Vector3(), s4 = new THREE.Vector3();
  const UNIT = new THREE.BoxGeometry(1, 1, 1);
  const lampEx = (indoor) => ({ aLamp: (x, y, z) => lampAt(x, y, z, indoor) });
  function put(target, geo, x, y, z, ry, sx, sy, sz, col, indoor) {
    e4.set(0, ry || 0, 0); q4.setFromEuler(e4); m4.compose(v4.set(x, y, z), q4, s4.set(sx, sy, sz));
    target.add(geo, m4, col, lampEx(indoor));
  }
  // a box from its extents
  function bx(target, x0, x1, y0, y1, z0, z1, col, indoor) { put(target, UNIT, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, 0, x1 - x0, y1 - y0, z1 - z0, col, indoor); }
  // a vertex-colour function that weathers a base colour (darker near the ground, streaks)
  const tmpC = new THREE.Color(), tmpC2 = new THREE.Color();
  function weathered(hex, k) {
    return (x, y, z) => {
      tmpC.set(hex);
      const n = 0.5 + 0.5 * Math.sin(x * 3.1 + z * 2.3) * Math.sin(y * 5.7 + x);
      const low = y < 0.5 ? 0.78 : 1;
      tmpC.multiplyScalar(low * (1 - k * 0.12 + k * 0.12 * n));
      return tmpC.getHex();
    };
  }
  const OLIVE = 0x5d6438, OLIVE_D = 0x474d2a, CONC = 0x8d8a80, CONC_D = 0x6e6b62, STEEL = 0x55585c, RUST = 0x7a5a3c, BEIGE = 0xa49a7e, GREEN_B = 0x6f7a5c;

  // ---- the perimeter fence: posts, rails, barbed wire (the mesh of the panels is a separate alpha mesh)
  const fenceRuns = [];
  function fenceRun(xa, za, xb, zb) { fenceRuns.push({ xa, za, xb, zb }); }
  fenceRun(FX0, FZ0, GAP.x - 0.5, FZ0); fenceRun(GAP.x + 0.5, FZ0, GATE.x0, FZ0); fenceRun(GATE.x1, FZ0, FX1, FZ0);
  fenceRun(FX1, FZ0, FX1, FZ1); fenceRun(FX1, FZ1, FX0, FZ1); fenceRun(FX0, FZ1, FX0, FZ0);
  const postGeo = new THREE.CylinderGeometry(0.06, 0.07, 2.9, 6);
  for (const f of fenceRuns) {
    const L = Math.hypot(f.xb - f.xa, f.zb - f.za), n = Math.max(1, Math.round(L / 3)), yaw = Math.atan2(f.xb - f.xa, f.zb - f.za);
    for (let i = 0; i <= n; i++) {
      const x = lerp(f.xa, f.xb, i / n), z = lerp(f.za, f.zb, i / n), y = heightAt(x, z);
      put(mg, postGeo, x, y + 1.45, z, 0, 1, 1, 1, STEEL);
      put(mg, UNIT, x, y + 2.95, z, yaw + PI / 2, 0.05, 0.4, 0.05, STEEL);   // the barbed-wire arm
    }
    const cx = (f.xa + f.xb) / 2, cz = (f.za + f.zb) / 2, cy = heightAt(cx, cz);
    for (let k = 0; k < 3; k++) put(mg, UNIT, cx, cy + 2.85 + k * 0.12, cz, yaw, 0.018, 0.018, L, 0x3a3c3e);
    put(mg, UNIT, cx, cy + 2.6, cz, yaw, 0.05, 0.05, L, STEEL);
  }
  // fence confine walls (the gap is "small": a platypus wriggles through, a man does not)
  wall(FX0, GAP.x - 0.55, FZ0 - 0.15, FZ0 + 0.15, { sight: false, name: "fenceS1" });
  const gapWall = wall(GAP.x - 0.55, GAP.x + 0.55, FZ0 - 0.15, FZ0 + 0.15, { small: true, sight: false, name: "gap" });
  wall(GAP.x + 0.55, GATE.x0, FZ0 - 0.15, FZ0 + 0.15, { sight: false, name: "fenceS2" });
  const gateWall = wall(GATE.x0, GATE.x1, FZ0 - 0.2, FZ0 + 0.2, { sight: false, name: "gate" });
  wall(GATE.x1, FX1, FZ0 - 0.15, FZ0 + 0.15, { sight: false, name: "fenceS3" });
  wall(FX1 - 0.15, FX1 + 0.15, FZ0, FZ1, { sight: false }); wall(FX0 - 0.15, FX0 + 0.15, FZ0, FZ1, { sight: false }); wall(FX0, FX1, FZ1 - 0.15, FZ1 + 0.15, { sight: false });
  void gapWall;

  // ---- the gate: two posts + a guard hut (the leaves are their own mesh: they slide / blow)
  bx(mg, GATE.x0 - 0.5, GATE.x0, 0, 3.2, -0.3, 0.3, CONC); bx(mg, GATE.x1, GATE.x1 + 0.5, 0, 3.2, -0.3, 0.3, CONC);
  bx(mg, GATE.x0 - 0.6, GATE.x0 + 0.1, 3.2, 3.5, -0.4, 0.4, CONC_D); bx(mg, GATE.x1 - 0.1, GATE.x1 + 0.6, 3.2, 3.5, -0.4, 0.4, CONC_D);
  const HUT = { x: 19.5, z: 4.5 };
  bx(mg, HUT.x - 1.4, HUT.x + 1.4, 0, 2.4, HUT.z - 1.2, HUT.z + 1.2, weathered(BEIGE, 1));
  bx(mg, HUT.x - 1.6, HUT.x + 1.6, 2.4, 2.6, HUT.z - 1.4, HUT.z + 1.4, OLIVE_D);
  bx(mg, HUT.x - 1.45, HUT.x - 1.38, 1.0, 1.8, HUT.z - 0.7, HUT.z + 0.7, 0x2a3038);                 // window
  wall(HUT.x - 1.4, HUT.x + 1.4, HUT.z - 1.2, HUT.z + 1.2, { name: "hut" }); coverPts(HUT.x, HUT.z, 1.4, 1.2);
  // the boom barrier on the road
  bx(mg, GATE.x0 - 1.2, GATE.x0 - 0.9, 0, 1.1, 1.0, 1.3, 0xb8b0a0);

  // ---- towers: 4 legs, a platform, a hut, the searchlight housing
  const TOWERS = [{ x: -34, z: 4 }, { x: 34, z: 4 }, { x: -34, z: 93 }, { x: 34, z: 93 }];
  const legGeo = new THREE.CylinderGeometry(0.11, 0.14, 7.2, 6);
  for (const T of TOWERS) {
    for (let k = 0; k < 4; k++) { const ox = k & 1 ? 1.1 : -1.1, oz = k & 2 ? 1.1 : -1.1; put(mg, legGeo, T.x + ox, 3.6, T.z + oz, 0, 1, 1, 1, OLIVE_D); }
    for (let k = 0; k < 3; k++) { const y = 1.6 + k * 2; bx(mg, T.x - 1.15, T.x + 1.15, y, y + 0.08, T.z - 1.18, T.z - 1.1, OLIVE_D); bx(mg, T.x - 1.15, T.x + 1.15, y, y + 0.08, T.z + 1.1, T.z + 1.18, OLIVE_D); }
    bx(mg, T.x - 1.5, T.x + 1.5, 7.2, 7.4, T.z - 1.5, T.z + 1.5, weathered(OLIVE, 1));
    bx(mg, T.x - 1.5, T.x + 1.5, 7.4, 8.3, T.z - 1.5, T.z - 1.4, OLIVE); bx(mg, T.x - 1.5, T.x + 1.5, 7.4, 8.3, T.z + 1.4, T.z + 1.5, OLIVE);
    bx(mg, T.x - 1.5, T.x - 1.4, 7.4, 8.3, T.z - 1.5, T.z + 1.5, OLIVE); bx(mg, T.x + 1.4, T.x + 1.5, 7.4, 8.3, T.z - 1.5, T.z + 1.5, OLIVE);
    put(mg, new THREE.ConeGeometry(2.3, 1.1, 4), T.x, 9.4, T.z, PI / 4, 1, 1, 1, OLIVE_D);
    for (let k = 0; k < 4; k++) put(mg, UNIT, T.x + (k & 1 ? 1.4 : -1.4), 8.6, T.z + (k & 2 ? 1.4 : -1.4), 0, 0.1, 0.8, 0.1, OLIVE_D);
    put(mg, new THREE.CylinderGeometry(0.32, 0.38, 0.55, 10).rotateX(PI / 2), T.x, 8.55, T.z + (T.z < 40 ? 1.2 : -1.2), 0, 1, 1, 1, 0x3a3c3e);
    walls.push({ x0: T.x - 1.3, x1: T.x + 1.3, z0: T.z - 1.3, z1: T.z + 1.3, on: true, small: true, sight: false, name: "towerLegs" });
  }

  // ---- motor pool: sheds (open to the east), the ramp, a pad of tyre stacks, the fuel bay
  for (const S of SHEDS) {
    const c = weathered(OLIVE, 1.4);
    bx(mg, S.x0, S.x1, 0, 4.4, S.z0, S.z0 + 0.25, c); bx(mg, S.x0, S.x1, 0, 4.4, S.z1 - 0.25, S.z1, c);
    bx(mg, S.x0, S.x0 + 0.25, 0, 4.4, S.z0, S.z1, c);
    for (let k = 0; k < 8; k++) { const z = S.z0 + (k + 0.5) * ((S.z1 - S.z0) / 8); put(mg, UNIT, (S.x0 + S.x1) / 2, 4.6 + (k % 2) * 0.04, z, 0, S.x1 - S.x0 + 0.6, 0.12, (S.z1 - S.z0) / 8, k % 2 ? OLIVE_D : OLIVE); }
    bx(mg, S.x1 - 0.2, S.x1, 3.6, 4.5, S.z0, S.z1, OLIVE_D);
    wall(S.x0, S.x1, S.z0, S.z0 + 0.25); wall(S.x0, S.x1, S.z1 - 0.25, S.z1); wall(S.x0, S.x0 + 0.25, S.z0, S.z1);
  }
  // the big white star on each shed wall (painted: vertex colour quads)
  const RAMP = { x: 10, z: 30 };
  for (let k = 0; k < 6; k++) bx(mg, RAMP.x - 1.6, RAMP.x + 1.6, 0, 0.12 + k * 0.16, RAMP.z - 3 + k * 0.6, RAMP.z - 2.4 + k * 0.6, CONC_D);
  bx(mg, RAMP.x - 1.6, RAMP.x + 1.6, 0, 1.0, RAMP.z + 0.6, RAMP.z + 3.6, CONC);
  wall(RAMP.x - 1.6, RAMP.x + 1.6, RAMP.z - 0.6, RAMP.z + 3.6, { sight: false }); coverPts(RAMP.x, RAMP.z + 1.5, 1.6, 2.1);
  cover.push({ x: RAMP.x, z: RAMP.z + 1.5, r: 1.8, h: 1.0, on: true, surface: "concrete" });
  // ---- the inner wall (z 52) with the vehicle gate posts; the barracks is the only way through on foot
  const IW = [[FX0, BAR.x0], [BAR.x1, IGATE.x0], [IGATE.x1, FX1]];
  for (const s of IW) {
    bx(mg, s[0], s[1], 0, 3.0, 51.7, 52.3, weathered(CONC, 1.6));
    bx(mg, s[0], s[1], 3.0, 3.15, 51.6, 52.4, CONC_D);
    for (let x = s[0] + 1; x < s[1]; x += 4) bx(mg, x, x + 0.08, 0.4, 2.6, 51.62, 51.66, 0x5e5a52);
    wall(s[0], s[1], 51.7, 52.3);
  }
  bx(mg, IGATE.x0 - 0.5, IGATE.x0, 0, 3.6, 51.5, 52.5, CONC); bx(mg, IGATE.x1, IGATE.x1 + 0.5, 0, 3.6, 51.5, 52.5, CONC);
  const igateWall = wall(IGATE.x0, IGATE.x1, 51.75, 52.25, { name: "igate" });

  // ---- THE BARRACKS: lower walls (the upper walls + the roof are the cut-away shell), the bunks, lockers, the clock
  const BW = weathered(GREEN_B, 1.2);
  const shellB = createMerger(THREE, ["aLamp"]);
  const wallPieces = (target, y0, y1, indoor) => {
    bx(target, BAR.x0, BAR.x0 + 0.2, y0, y1, BAR.z0, BAR.z1, BW, indoor); bx(target, BAR.x1 - 0.2, BAR.x1, y0, y1, BAR.z0, BAR.z1, BW, indoor);
    bx(target, BAR.x0, BAR.door - 0.7, y0, y1, BAR.z0, BAR.z0 + 0.2, BW, indoor); bx(target, BAR.door + 0.7, BAR.x1, y0, y1, BAR.z0, BAR.z0 + 0.2, BW, indoor);
    bx(target, BAR.x0, BAR.door - 0.7, y0, y1, BAR.z1 - 0.2, BAR.z1, BW, indoor); bx(target, BAR.door + 0.7, BAR.x1, y0, y1, BAR.z1 - 0.2, BAR.z1, BW, indoor);
  };
  wallPieces(mg, 0, 1.0, false);
  wallPieces(shellB, 1.0, 3.0, false);
  bx(shellB, BAR.door - 0.7, BAR.door + 0.7, 2.2, 3.0, BAR.z0, BAR.z0 + 0.2, BW); bx(shellB, BAR.door - 0.7, BAR.door + 0.7, 2.2, 3.0, BAR.z1 - 0.2, BAR.z1, BW);
  // windows (dark glass with frames) on the long walls, in the shell
  for (let i = 0; i < 6; i++) {
    const z = BED_Z[i] + 1.6;
    if (z > BAR.z1 - 0.6) continue;
    bx(shellB, BAR.x0 - 0.02, BAR.x0 + 0.22, 1.35, 2.25, z - 0.55, z + 0.55, 0x1c2430); bx(shellB, BAR.x1 - 0.22, BAR.x1 + 0.02, 1.35, 2.25, z - 0.55, z + 0.55, 0x1c2430);
  }
  // the roof: two sloped corrugated planes + the ridge
  for (const sgn of [-1, 1]) {
    const w = (BAR.x1 - BAR.x0) / 2 + 0.6;
    e4.set(0, 0, sgn * 0.32); q4.setFromEuler(e4);
    m4.compose(v4.set((BAR.x0 + BAR.x1) / 2 + sgn * w / 2 * 0.95, 3.0 + 0.75, (BAR.z0 + BAR.z1) / 2), q4, s4.set(w * 1.06, 0.12, BAR.z1 - BAR.z0 + 1.2));
    shellB.add(UNIT, m4, (x, y, z) => ((Math.floor(z * 2.5) & 1) ? 0x56603a : 0x4c5534), lampEx(false));
  }
  const barSign = { x: BAR.door, y: 2.6, z: BAR.z0 - 0.06 };
  // doors: the south one stands open; the far (north) door is its own mesh
  wall(BAR.x0, BAR.x0 + 0.2, BAR.z0, BAR.z1); wall(BAR.x1 - 0.2, BAR.x1, BAR.z0, BAR.z1);
  // the door gaps collide 0.1 m wider than they look: no sticking on the frame
  wall(BAR.x0, BAR.door - 0.8, BAR.z0, BAR.z0 + 0.2); wall(BAR.door + 0.8, BAR.x1, BAR.z0, BAR.z0 + 0.2);
  wall(BAR.x0, BAR.door - 0.8, BAR.z1 - 0.2, BAR.z1); wall(BAR.door + 0.8, BAR.x1, BAR.z1 - 0.2, BAR.z1);
  const farDoorWall = wall(BAR.door - 0.7, BAR.door + 0.7, BAR.z1 - 0.2, BAR.z1, { name: "farDoor" });
  // the bunks (frames, two mattresses, the blanket below) + lockers + the table + the clock: interior merged mesh
  const inner = createMerger(THREE, ["aLamp"]);
  const beds = [];
  for (let side = 0; side < 2; side++) {
    for (let i = 0; i < 6; i++) {
      const n = side * 6 + i, z = BED_Z[i];
      const pulled = n === 11;
      const xc = side === 0 ? BAR.x0 + 1.1 : BAR.x1 - 1.1 - (pulled ? 0.5 : 0);
      const yaw = side === 0 ? PI / 2 : -PI / 2;                                     // the head at the wall: the foot faces the aisle
      beds.push({ i: n, x: xc, z, yaw, pulled });
      const x0 = xc - 1.05, x1 = xc + 1.05;
      for (const cx of [x0 + 0.03, x1 - 0.03]) for (const cz of [z - 0.45, z + 0.45]) bx(inner, cx - 0.03, cx + 0.03, 0, 1.75, cz - 0.03, cz + 0.03, 0x4a4e44, true);
      bx(inner, x0, x1, 0.38, 0.44, z - 0.47, z + 0.47, 0x45493e, true);
      bx(inner, x0 + 0.04, x1 - 0.04, 0.44, 0.58, z - 0.43, z + 0.43, 0xd8d2c2, true);
      bx(inner, x0, x1, 1.36, 1.42, z - 0.47, z + 0.47, 0x45493e, true);
      bx(inner, x0 + 0.04, x1 - 0.04, 1.42, 1.54, z - 0.43, z + 0.43, 0xcfc8b6, true);
      bx(inner, x0 + 0.06, x1 - 0.5, 1.54, 1.58, z - 0.44, z + 0.44, 0x55613f, true);    // the folded blanket up top
      const empty = SLEEP_BEDS.indexOf(n) < 0;
      if (empty) bx(inner, x0 + 0.06, x1 - 0.4, 0.58, 0.63, z - 0.44, z + 0.44, 0x5b6744, true);
      const pillowX = side === 0 ? x0 + 0.25 : x1 - 0.25;
      bx(inner, pillowX - 0.18, pillowX + 0.18, 0.58, 0.68, z - 0.28, z + 0.28, 0xefeadb, true);
      // foot lockers at the foot of each bunk
      const fx = side === 0 ? x1 + 0.3 : x0 - 0.3;
      bx(inner, fx - 0.25, fx + 0.25, 0, 0.42, z - 0.35, z + 0.35, 0x58603c, true);
      wall(Math.min(x0, fx - 0.25), Math.max(x1, fx + 0.25), z - 0.5, z + 0.5, { sight: false, name: "bed" + n });
    }
  }
  // bed 12's gap: the wall-side 0.5 m stays out of reach (the bunk's box runs to the wall)
  walls[walls.length - 1].x1 = BAR.x1;
  // tall lockers by the south door, a table with a lamp and cards, the clock over the far door
  for (let k = 0; k < 4; k++) bx(inner, BAR.x0 + 0.25, BAR.x0 + 0.75, 0, 1.9, BAR.z0 + 0.4 + k * 0.62, BAR.z0 + 0.98 + k * 0.62, k % 2 ? 0x5e6650 : 0x56604a, true);
  wall(BAR.x0, BAR.x0 + 0.8, BAR.z0, BAR.z0 + 3, { sight: false });
  bx(inner, BAR.door - 0.7, BAR.door + 0.7, 0.72, 0.78, 51.6, 52.8, 0x6a5038, true);
  for (const dx of [-0.6, 0.6]) for (const dz of [-0.5, 0.5]) bx(inner, BAR.door + dx - 0.03, BAR.door + dx + 0.03, 0, 0.72, 52.2 + dz - 0.03, 52.2 + dz + 0.03, 0x4a3a28, true);
  for (let k = 0; k < 5; k++) bx(inner, BAR.door - 0.4 + k * 0.16, BAR.door - 0.3 + k * 0.16, 0.78, 0.785, 52.0 + (k % 2) * 0.2, 52.15 + (k % 2) * 0.2, 0xf2eee4, true);
  wall(BAR.door - 0.75, BAR.door + 0.75, 51.55, 52.85, { sight: false, name: "table" });
  put(inner, new THREE.CylinderGeometry(0.26, 0.26, 0.05, 20).rotateX(PI / 2), BAR.door + 2.2, 2.45, BAR.z1 - 0.24, 0, 1, 1, 1, 0xf4efe0, true);
  bx(inner, BAR.door + 2.19, BAR.door + 2.21, 2.45, 2.62, BAR.z1 - 0.28, BAR.z1 - 0.26, 0x222222, true);
  bx(inner, BAR.door + 2.2, BAR.door + 2.32, 2.44, 2.46, BAR.z1 - 0.28, BAR.z1 - 0.26, 0x222222, true);
  // a rag rug in the aisle
  bx(inner, BAR.door - 0.6, BAR.door + 0.6, 0.06, 0.075, 44, 49, 0x6a4a3a, true);

  // ---- THE HQ: two storeys. Lower storey + upper floor slab in the static mesh; the upper walls + roof are the shell.
  const shellH = createMerger(THREE, ["aLamp"]);
  const HW = weathered(BEIGE, 1.2);
  // outer walls, lower storey (0 .. 3.2) with the door (x 3..5) in the south wall
  bx(mg, HQ.x0, HQ.x0 + 0.25, 0, HQ.up + 1.1, HQ.z0, HQ.z1, HW); bx(mg, HQ.x1 - 0.25, HQ.x1, 0, HQ.up + 1.1, HQ.z0, HQ.z1, HW);
  bx(mg, HQ.x0, 3, 0, HQ.up + 1.1, HQ.z0, HQ.z0 + 0.25, HW); bx(mg, 5, HQ.x1, 0, HQ.up + 1.1, HQ.z0, HQ.z0 + 0.25, HW);
  bx(mg, 3, 5, 2.4, HQ.up + 1.1, HQ.z0, HQ.z0 + 0.25, HW);
  bx(mg, HQ.x0, HQ.x1, 0, HQ.up + 1.1, HQ.z1 - 0.25, HQ.z1, HW);
  bx(mg, HQ.x0 - 0.1, HQ.x1 + 0.1, HQ.up - 0.1, HQ.up + 0.05, HQ.z0 - 0.1, HQ.z0 + 0.1, 0x7a705a);       // the floor band
  // ground-floor windows (dark) and the porch
  for (let k = 0; k < 4; k++) { const x = 6.5 + k * 2.4; bx(mg, x, x + 1.2, 1.0, 2.2, HQ.z0 - 0.03, HQ.z0 + 0.02, 0x232a33); }
  bx(mg, 2.6, 5.4, 0, 0.18, HQ.z0 - 1.6, HQ.z0, CONC); bx(mg, 2.6, 5.4, 2.7, 2.85, HQ.z0 - 1.6, HQ.z0, OLIVE_D);
  // the stairs (west strip, z 87 -> 93), the side wall at x 6 and the landing
  for (let k = 0; k < 12; k++) { const z = 87 + k * 0.5, y = ((k + 1) / 12) * HQ.up; bx(mg, HQ.x0 + 0.25, 6, y - 0.12, y, z, z + 0.5, 0x6e5a40, true); bx(mg, HQ.x0 + 0.25, 6, 0, y - 0.12, z, z + 0.5, 0x5a4a36, true); }
  bx(mg, HQ.x0 + 0.25, 6, HQ.up - 0.15, HQ.up, 93, HQ.z1 - 0.25, 0x6e5a40, true);
  bx(mg, 6, 6.2, 0, HQ.up + 1.0, HQ.z0, 93, HW, true);
  // the upper floor slab and the inside walls (office / closet), lower parts static, the rest in the shell
  bx(mg, 6, HQ.x1 - 0.25, HQ.up - 0.15, HQ.up, HQ.z0 + 0.25, HQ.z1 - 0.25, (x, y, z) => ((Math.floor(x * 2) + Math.floor(z * 0.5)) & 1 ? 0x7a6448 : 0x705c42), true);
  bx(mg, 8, HQ.x1 - 0.25, HQ.up, HQ.up + 1.1, 91.5, 91.7, 0xb0a68e, true);   // office / corridor wall (the door gap is cut below)
  bx(mg, 8, 8.2, HQ.up, HQ.up + 1.1, HQ.z0 + 0.25, 91.7, 0xb0a68e, true);
  // upper storey shell: outer walls 4.3 .. 6.6 and the inner walls above 1.1 m, the roof
  bx(shellH, HQ.x0, HQ.x0 + 0.25, HQ.up + 1.1, 6.8, HQ.z0, HQ.z1, HW); bx(shellH, HQ.x1 - 0.25, HQ.x1, HQ.up + 1.1, 6.8, HQ.z0, HQ.z1, HW);
  bx(shellH, HQ.x0, HQ.x1, HQ.up + 1.1, 6.8, HQ.z0, HQ.z0 + 0.25, HW); bx(shellH, HQ.x0, HQ.x1, HQ.up + 1.1, 6.8, HQ.z1 - 0.25, HQ.z1, HW);
  bx(shellH, 8, 11, HQ.up + 1.1, 6.4, 91.5, 91.7, 0xb0a68e); bx(shellH, 12.4, HQ.x1 - 0.25, HQ.up + 1.1, 6.4, 91.5, 91.7, 0xb0a68e); bx(shellH, 11, 12.4, HQ.up + 2.3, 6.4, 91.5, 91.7, 0xb0a68e);
  bx(shellH, 8, 8.2, HQ.up + 1.1, 6.4, HQ.z0 + 0.25, 91.7, 0xb0a68e);
  bx(shellH, HQ.x0 - 0.3, HQ.x1 + 0.3, 6.8, 7.1, HQ.z0 - 0.3, HQ.z1 + 0.3, 0x5a5448);
  for (let k = 0; k < 4; k++) { const x = 6.5 + k * 2.4; bx(shellH, x, x + 1.2, 4.6, 5.8, HQ.z0 - 0.03, HQ.z0 + 0.02, k === 2 ? 0xffd890 : 0x232a33); }
  bx(shellH, 13.5, 15.5, 7.1, 7.9, 92, 94, CONC_D);                                // the roof unit
  // office furniture: the desk, the chair, the map wall, the shelf (the bear sits on it), the framed photo, the desk lamp
  const OFF = { desk: { x: 11.6, z: 88.6 }, shelf: { x: 15.45, z: 88.6 } };
  const fy = HQ.up;
  bx(mg, OFF.desk.x - 1.1, OFF.desk.x + 1.1, fy + 0.74, fy + 0.8, OFF.desk.z - 0.55, OFF.desk.z + 0.55, 0x5a3a24, true);
  bx(mg, OFF.desk.x - 1.05, OFF.desk.x - 0.55, fy, fy + 0.74, OFF.desk.z - 0.5, OFF.desk.z + 0.5, 0x4e321e, true);
  bx(mg, OFF.desk.x + 0.55, OFF.desk.x + 1.05, fy, fy + 0.74, OFF.desk.z - 0.5, OFF.desk.z + 0.5, 0x4e321e, true);
  bx(mg, OFF.desk.x - 0.3, OFF.desk.x + 0.3, fy, fy + 1.1, OFF.desk.z - 1.2, OFF.desk.z - 0.8, 0x3a3028, true);
  bx(mg, OFF.desk.x + 0.5, OFF.desk.x + 0.56, fy + 0.8, fy + 1.15, OFF.desk.z + 0.2, OFF.desk.z + 0.26, 0x2a2a2a, true);
  put(mg, new THREE.ConeGeometry(0.14, 0.14, 10, 1, true), OFF.desk.x + 0.53, fy + 1.18, OFF.desk.z + 0.23, 0, 1, 1, 1, 0x3c5a3a, true);
  bx(mg, OFF.desk.x - 0.5, OFF.desk.x - 0.2, fy + 0.8, fy + 0.83, OFF.desk.z - 0.1, OFF.desk.z + 0.2, 0xe8e2d0, true);
  bx(mg, OFF.shelf.x - 0.3, OFF.shelf.x, fy, fy + 2.2, OFF.shelf.z - 0.8, OFF.shelf.z + 0.8, 0x5e4430, true);
  for (let k = 0; k < 4; k++) bx(mg, OFF.shelf.x - 0.42, OFF.shelf.x, fy + 0.3 + k * 0.5, fy + 0.34 + k * 0.5, OFF.shelf.z - 0.8, OFF.shelf.z + 0.8, 0x6e5038, true);
  for (let k = 0; k < 7; k++) bx(mg, OFF.shelf.x - 0.38, OFF.shelf.x - 0.12, fy + 0.34, fy + 0.62 + (k % 3) * 0.04, OFF.shelf.z - 0.75 + k * 0.1, OFF.shelf.z - 0.67 + k * 0.1, [0x7a2a22, 0x2a4a6a, 0x6a6a2a, 0x3a3a3a][k % 4], true);
  bx(mg, HQ.x1 - 0.3, HQ.x1 - 0.27, fy + 1.6, fy + 2.0, 86.8, 87.4, 0x6a4a2a, true);
  wall(OFF.desk.x - 1.15, OFF.desk.x + 1.15, OFF.desk.z - 0.6, OFF.desk.z + 0.6, { sight: false, name: "desk" });
  wall(OFF.shelf.x - 0.45, HQ.x1, OFF.shelf.z - 0.85, OFF.shelf.z + 0.85, { sight: false, name: "shelf" });
  // HQ confine walls
  wall(HQ.x0, HQ.x0 + 0.25, HQ.z0, HQ.z1); wall(HQ.x1 - 0.25, HQ.x1, HQ.z0, HQ.z1); wall(HQ.x0, HQ.x1, HQ.z1 - 0.25, HQ.z1);
  wall(HQ.x0, 3, HQ.z0, HQ.z0 + 0.25); wall(5, HQ.x1, HQ.z0, HQ.z0 + 0.25);
  wall(6, 6.2, HQ.z0, 93);
  wall(8, 11, 91.5, 91.7); wall(12.4, HQ.x1, 91.5, 91.7); wall(8, 8.2, HQ.z0, 91.7);
  // the map wall: a canvas map behind the desk (one plane)
  const mapTex = (() => {
    const cv = document.createElement("canvas"); cv.width = 512; cv.height = 256;
    const g = cv.getContext("2d");
    g.fillStyle = "#d8cfa8"; g.fillRect(0, 0, 512, 256);
    g.strokeStyle = "#7a8a6a"; g.lineWidth = 3;
    for (let k = 0; k < 9; k++) { g.beginPath(); g.moveTo(0, 30 + k * 26); for (let x = 0; x <= 512; x += 16) g.lineTo(x, 30 + k * 26 + 9 * Math.sin(x * 0.02 + k)); g.stroke(); }
    g.fillStyle = "#5d8a4a"; g.beginPath(); g.ellipse(150, 120, 90, 60, 0.3, 0, TAU); g.fill();
    g.fillStyle = "#4a7ab0"; g.beginPath(); for (let x = 0; x <= 512; x += 8) g.lineTo(x, 200 + 14 * Math.sin(x * 0.03)); g.lineTo(512, 256); g.lineTo(0, 256); g.fill();
    g.strokeStyle = "#a02020"; g.lineWidth = 4; g.setLineDash([10, 8]); g.beginPath(); g.moveTo(330, 60); g.lineTo(220, 130); g.lineTo(150, 120); g.stroke(); g.setLineDash([]);
    for (const p of [[330, 60], [380, 150], [150, 120], [430, 90]]) { g.fillStyle = "#c02020"; g.beginPath(); g.arc(p[0], p[1], 7, 0, TAU); g.fill(); }
    g.strokeStyle = "#3a3020"; g.lineWidth = 10; g.strokeRect(5, 5, 502, 246);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const mapWall = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 1.7), new THREE.MeshStandardMaterial({ map: mapTex, roughness: 0.9, emissive: 0x332a1a, emissiveIntensity: 0.6 }));
  mapWall.position.set(OFF.desk.x, fy + 1.7, HQ.z0 + 0.27); mapWall.name = "fortMap";
  group.add(mapWall);

  // ---- the yard: Big Bertha's shed (open to the west), the flag pole, the lamp posts everywhere
  {
    const c = weathered(OLIVE, 1.4), B = BERTHA;
    bx(mg, B.x0, B.x1, 0, 5, B.z0, B.z0 + 0.3, c); bx(mg, B.x0, B.x1, 0, 5, B.z1 - 0.3, B.z1, c); bx(mg, B.x1 - 0.3, B.x1, 0, 5, B.z0, B.z1, c);
    for (let k = 0; k < 10; k++) { const z = B.z0 + (k + 0.5) * ((B.z1 - B.z0) / 10); put(mg, UNIT, (B.x0 + B.x1) / 2, 5.2 + (k % 2) * 0.04, z, 0, B.x1 - B.x0 + 0.6, 0.12, (B.z1 - B.z0) / 10, k % 2 ? OLIVE_D : OLIVE); }
    bx(mg, B.x0, B.x0 + 0.2, 4.2, 5.1, B.z0, B.z1, OLIVE_D);
    wall(B.x0, B.x1, B.z0, B.z0 + 0.3); wall(B.x0, B.x1, B.z1 - 0.3, B.z1); wall(B.x1 - 0.3, B.x1, B.z0, B.z1);
  }
  put(mg, new THREE.CylinderGeometry(0.06, 0.09, 9, 8), -2, 4.5, 76, 0, 1, 1, 1, 0xc8c4bc);
  bx(mg, -2.6, -1.4, 0, 0.3, 75.4, 76.6, CONC);
  const lampPost = new THREE.CylinderGeometry(0.07, 0.1, 1, 6);
  for (const L of LAMPS) {
    if (L.x === 9 && L.z === 84.6) continue;
    const y = heightAt(L.x, L.z);
    put(mg, lampPost, L.x, y + L.y / 2, L.z, 0, 1, L.y, 1, 0x3a3c3e);
    bx(mg, L.x - 0.35, L.x + 0.35, y + L.y - 0.05, y + L.y + 0.12, L.z - 0.2, L.z + 0.2, 0x2a2c2e);
    colliders.push({ x: L.x, z: L.z, r: 0.18, on: true });
  }

  const structMat = lampify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0.04 }), "s");
  const structures = new THREE.Mesh(mg.build(), structMat);
  structures.name = "fortStructures"; structures.castShadow = true; structures.receiveShadow = true;
  group.add(structures);
  const innerMesh = new THREE.Mesh(inner.build(), lampify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), "i"));
  innerMesh.name = "fortInterior"; innerMesh.receiveShadow = true;
  group.add(innerMesh);
  function shellMat() { const m = lampify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, transparent: true, opacity: 1 }), "sh"); return m; }
  const barShell = new THREE.Mesh(shellB.build(), shellMat()); barShell.name = "barracksShell"; barShell.castShadow = true;
  const hqShell = new THREE.Mesh(shellH.build(), shellMat()); hqShell.name = "hqShell"; hqShell.castShadow = true;
  group.add(barShell, hqShell);
  const shells = [{ mesh: barShell, k: 1, want: 1, force: -1, inside: inBarracks }, { mesh: hqShell, k: 1, want: 1, force: -1, inside: inHQ }];
  // sight boxes for the buildings, the sheds, the walls (combat's eyes); the HQ is one solid box from outside
  sightBoxes.push({ x0: HQ.x0, x1: HQ.x1, z0: HQ.z0, z1: HQ.z0 + 0.25, on: true }, { x0: 6, x1: 6.2, z0: HQ.z0, z1: 93, on: true });

  // ---- the chain-link panels (one alpha-tested mesh, double sided, a generated texture)
  const linkTex = (() => {
    const cv = document.createElement("canvas"); cv.width = cv.height = 64;
    const g = cv.getContext("2d");
    g.clearRect(0, 0, 64, 64); g.strokeStyle = "#c8ccd0"; g.lineWidth = 3;
    g.beginPath(); g.moveTo(0, 32); g.lineTo(32, 0); g.lineTo(64, 32); g.lineTo(32, 64); g.closePath(); g.stroke();
    g.beginPath(); g.moveTo(-32, 32); g.lineTo(0, 0); g.moveTo(64, 0); g.lineTo(96, 32); g.stroke();
    const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  {
    const pos = [], uv = [], idx = [];
    const quad = (xa, za, xb, zb, y0, y1) => {
      const L = Math.hypot(xb - xa, zb - za), b = pos.length / 3;
      const ya = heightAt(xa, za), yb = heightAt(xb, zb);
      pos.push(xa, ya + y0, za, xb, yb + y0, zb, xb, yb + y1, zb, xa, ya + y1, za);
      uv.push(0, y0 / 0.5, L / 0.5, y0 / 0.5, L / 0.5, y1 / 0.5, 0, y1 / 0.5);
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    };
    for (const f of fenceRuns) {
      const L = Math.hypot(f.xb - f.xa, f.zb - f.za), n = Math.max(1, Math.round(L / 6));
      for (let i = 0; i < n; i++) quad(lerp(f.xa, f.xb, i / n), lerp(f.za, f.zb, i / n), lerp(f.xa, f.xb, (i + 1) / n), lerp(f.za, f.zb, (i + 1) / n), 0.05, 2.6);
    }
    quad(GAP.x - 0.5, FZ0, GAP.x + 0.5, FZ0, 0.62, 2.6);                       // the torn flap leaves a hole below
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const fence = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: linkTex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.6, metalness: 0.3, color: 0x9a9ea2 }));
    fence.name = "fortFence";
    group.add(fence);
  }

  // =====================================================================================================
  // instanced props: crates, drums, sandbag walls, ammo crates, tall grass, trees
  // =====================================================================================================
  const crateTex = (() => {
    const cv = document.createElement("canvas"); cv.width = cv.height = 128;
    const g = cv.getContext("2d");
    g.fillStyle = "#6a6a3a"; g.fillRect(0, 0, 128, 128);
    for (let k = 0; k < 6; k++) { g.fillStyle = k % 2 ? "#626234" : "#707040"; g.fillRect(0, k * 21, 128, 20); }
    g.strokeStyle = "#45452a"; g.lineWidth = 8; g.strokeRect(4, 4, 120, 120);
    g.beginPath(); g.moveTo(8, 8); g.lineTo(120, 120); g.stroke();
    g.fillStyle = "#e0dcc0"; g.font = "bold 26px sans-serif"; g.textAlign = "center"; g.fillText("ARMY", 64, 74);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  })();
  const CRATES = [[-10, 10, 1.2], [-9, 11.3, 0.9], [0, 16, 1.2], [1.3, 16.4, 1], [-22, 26, 1.2], [-6, 35, 1.2], [-4.8, 35.2, 1], [20, 30, 1.2], [21, 42, 1.2],
    [-22, 68, 1.2], [-21, 69.4, 1], [8, 66, 1.2], [18, 74, 1.2], [-12, 82, 1.2], [-30, 80, 1.2], [24, 88, 1.2], [-6, 90, 1.2]];
  const crates = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), lampify(new THREE.MeshStandardMaterial({ map: crateTex, roughness: 0.85 }), "c"), CRATES.length);
  {
    const a = new Float32Array(24 * 1);
    crates.geometry.setAttribute("aLamp", new THREE.BufferAttribute(a.fill(0), 1));
  }
  crates.name = "fortCrates"; crates.castShadow = true; crates.receiveShadow = true;
  CRATES.forEach((c, i) => {
    const y = heightAt(c[0], c[1]);
    e4.set(0, (i * 0.7) % 0.6 - 0.3, 0); q4.setFromEuler(e4); m4.compose(v4.set(c[0], y + c[2] / 2, c[1]), q4, s4.set(c[2], c[2], c[2])); crates.setMatrixAt(i, m4);
    colliders.push({ x: c[0], z: c[1], r: c[2] * 0.62, on: true });
    cover.push({ x: c[0], z: c[1], r: c[2] * 0.62, h: c[2], on: true, surface: "wood" });
    coverPts(c[0], c[1], c[2] / 2, c[2] / 2);
  });
  group.add(crates);
  // fuel drums (olive and one red) in the motor pool and by the sheds
  const DRUMS = [];
  for (let k = 0; k < 9; k++) DRUMS.push([-24.5 + (k % 3) * 0.62, 37.6 + ((k / 3) | 0) * 0.62]);
  for (let k = 0; k < 4; k++) DRUMS.push([24 + (k % 2) * 0.62, 21 + ((k / 2) | 0) * 0.62]);
  const drums = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.29, 0.29, 0.88, 14), lampify(new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.4 }), "d"), DRUMS.length);
  drums.geometry.setAttribute("aLamp", new THREE.BufferAttribute(new Float32Array(drums.geometry.attributes.position.count), 1));
  drums.name = "fortDrums"; drums.castShadow = true;
  const dcol = new THREE.Color();
  DRUMS.forEach((d, i) => { m4.makeTranslation(d[0], 0.44, d[1]); drums.setMatrixAt(i, m4); drums.setColorAt(i, dcol.set(i === 4 ? 0x8a2a22 : i % 3 ? 0x4e5a30 : 0x5a6436)); });
  colliders.push({ x: -23.9, z: 38.2, r: 1.1, on: true }, { x: 24.3, z: 21.3, r: 0.75, on: true });
  cover.push({ x: -23.9, z: 38.2, r: 1.0, h: 0.9, on: true, surface: "metal" });
  group.add(drums);
  // sandbag walls: one lumpy curved wall segment geometry, instanced; shells break them (cover[i].break())
  const sandGeo = (() => {
    const sm2 = createMerger(THREE, []);
    for (let row = 0; row < 3; row++) {
      for (let k = 0; k < 6 - row; k++) {
        const t = (k + 0.5 + row * 0.5) / 6 - 0.5, a = t * 0.9, rad = 3.2;
        const g = lumpify(THREE, new THREE.SphereGeometry(0.3, 8, 6).scale(1.45, 0.62, 0.9), 0.05, 4, row * 10 + k);
        e4.set(0, a, 0); q4.setFromEuler(e4); m4.compose(v4.set(Math.sin(a) * rad, 0.16 + row * 0.3, Math.cos(a) * rad - rad), q4, s4.set(1, 1, 1));
        sm2.add(g, m4, (row + k) % 3 ? 0xa89870 : 0x9a8a64);
      }
    }
    return sm2.build();
  })();
  const SANDS = [[-16, 14, 0.2], [6, 10, -0.4], [-18, 30, 0.5], [-2, 26, 0], [-14, 70, 0.3], [-4, 74, -0.2], [6, 78, 0.2], [14, 70, -0.5], [-24, 86, 0.4], [20, 84, 0]];
  const sandMat = lampify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), "sb");
  sandGeo.setAttribute("aLamp", new THREE.BufferAttribute(new Float32Array(sandGeo.attributes.position.count).fill(0.35), 1));
  const sandbags = new THREE.InstancedMesh(sandGeo, sandMat, SANDS.length);
  sandbags.name = "fortSandbags"; sandbags.castShadow = true; sandbags.receiveShadow = true;
  const sandState = [];
  function placeSand(i, broken) {
    const s = SANDS[i];
    e4.set(broken ? 0.12 : 0, s[2], broken ? 0.08 : 0); q4.setFromEuler(e4);
    m4.compose(v4.set(s[0], heightAt(s[0], s[1]) + (broken ? -0.08 : 0), s[1] + 1.6 * Math.cos(s[2]) * 0), q4, s4.set(broken ? 1.15 : 1, broken ? 0.32 : 1, broken ? 1.25 : 1));
    sandbags.setMatrixAt(i, m4); sandbags.instanceMatrix.needsUpdate = true;
  }
  SANDS.forEach((s, i) => {
    const c = { x: s[0], z: s[1], r: 1.5, h: 0.9, on: true, surface: "sand", sand: i, broken: false,
      break() {
        if (c.broken) return false;
        c.broken = true; c.on = false; col.on = false; placeSand(i, true);
        if (has("dust")) fx.dust(c.x, heightAt(c.x, c.z) + 0.3, c.z, 1);
        if (has("sandPuff")) fx.sandPuff(c.x, heightAt(c.x, c.z) + 0.2, c.z);
        return true;
      },
      restore() { c.broken = false; c.on = true; col.on = true; placeSand(i, false); },
    };
    const col = { x: s[0], z: s[1], r: 1.0, on: true };
    colliders.push(col); cover.push(c); sandState.push(c);
    coverPoints.push({ x: s[0] - Math.sin(s[2]) * 0, z: s[1] + 1.2, facing: PI }, { x: s[0], z: s[1] - 1.2, facing: 0 });
    placeSand(i, false);
  });
  group.add(sandbags);
  // ammo crates (the blaster refills): small green boxes with a yellow band
  const AMMO = [[-1, 18], [-18, 72], [10, 74], [20, 90], [-20, 36]];
  const ammoMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.7, 0.42, 0.45), new THREE.MeshStandardMaterial({ color: 0x3e5a2a, roughness: 0.7, emissive: 0x2a3a10, emissiveIntensity: 0.6 }), AMMO.length);
  ammoMesh.name = "fortAmmo";
  const ammo = AMMO.map((a, i) => {
    const o = { i, x: a[0], z: a[1], taken: false,
      take() { if (o.taken) return false; o.taken = true; m4.makeScale(0, 0, 0); ammoMesh.setMatrixAt(i, m4); ammoMesh.instanceMatrix.needsUpdate = true; return true; },
      reset() { o.taken = false; m4.makeTranslation(a[0], heightAt(a[0], a[1]) + 0.21, a[1]); ammoMesh.setMatrixAt(i, m4); ammoMesh.instanceMatrix.needsUpdate = true; } };
    o.reset();
    return o;
  });
  group.add(ammoMesh);
  // the gate charge (a satchel with a red dot) on the hut's bench
  const charge = (() => {
    const g = new THREE.Group(); g.name = "gateCharge";
    const bag = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 0.3), new THREE.MeshStandardMaterial({ color: 0x5a4a2a, roughness: 0.8 }));
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2a20 }));
    dot.position.set(0, 0.16, 0.08); bag.add(dot); g.add(bag);
    return { group: g, x: HUT.x - 2.1, z: HUT.z - 1.6, home() { g.position.set(this.x, heightAt(this.x, this.z) + 0.15, this.z); g.rotation.set(0, 0.4, 0); g.visible = true; }, dot };
  })();
  charge.home(); group.add(charge.group);
  // tall grass in the fence strip (the hiding places) and along the outside of the fence
  const GRASS = [[-14, 5, 2.6], [-20, 9, 2.4], [-8, 7, 2.0], [-24, 15, 2.6], [-4, 14, 2.2], [4, 6, 2.2], [-30, 8, 2.2], [-16, -4, 3.2], [-8, -6, 3], [-22, -7, 3], [2, -9, 3], [-28, 36, 1.6], [-12, 24, 1.8], [-32, 60, 2.4], [30, 60, 2.4], [-14, 46, 1.6]];
  for (const g of GRASS) grass.push({ x: g[0], z: g[1], r: g[2] });
  const tuftGeo = (() => {
    const pos = [], col = [], c0 = new THREE.Color(0x4f6a2a), c1 = new THREE.Color(0xa8b860);
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * TAU + k, r = 0.12 + (k % 3) * 0.05, h = 0.75 + (k % 4) * 0.12, lean = 0.25;
      const bx0 = Math.cos(a) * r, bz0 = Math.sin(a) * r, w = 0.07;
      const px = -Math.sin(a) * w, pz = Math.cos(a) * w;
      pos.push(bx0 - px, 0, bz0 - pz, bx0 + px, 0, bz0 + pz, bx0 + Math.cos(a) * lean, h, bz0 + Math.sin(a) * lean);
      col.push(c0.r, c0.g, c0.b, c0.r, c0.g, c0.b, c1.r, c1.g, c1.b);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
    return g;
  })();
  const TUFTS = [];
  for (const g of GRASS) { const n = Math.round(g[2] * g[2] * 5); for (let k = 0; k < n; k++) { const a = rr(0, TAU), r = Math.sqrt(R()) * g[2]; TUFTS.push([g[0] + Math.cos(a) * r, g[1] + Math.sin(a) * r, rr(0.8, 1.35)]); } }
  const grassMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide });
  grassMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.uTime;
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform float uTime;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n{ vec4 ip = instanceMatrix * vec4(0.0,0.0,0.0,1.0); float w = sin(uTime * 1.7 + ip.x * 0.7 + ip.z * 0.5) * 0.08 * position.y; transformed.x += w; transformed.z += w * 0.6; }");
  };
  grassMat.customProgramCacheKey = () => "fort16grass";
  const tufts = new THREE.InstancedMesh(tuftGeo, grassMat, TUFTS.length);
  tufts.name = "fortGrass";
  TUFTS.forEach((t, i) => { e4.set(0, i * 1.7, 0); q4.setFromEuler(e4); m4.compose(v4.set(t[0], heightAt(t[0], t[1]) - 0.02, t[1]), q4, s4.set(t[2], t[2], t[2])); tufts.setMatrixAt(i, m4); });
  group.add(tufts);
  // trees round the valley (outside the fence), the jungle edge thick in the south
  const TREES = [];
  for (let tries = 0; tries < 1400 && TREES.length < 90; tries++) {
    const x = rr(X0 - 10, X1 + 10), z = rr(Z0 - 12, Z1 + 12);
    const d = outside(x, z);
    if (d < 5) continue;
    if (Math.abs(x - GATE.x) < 5 && z < 0) continue;
    if (Math.hypot(x + 4, z + 21) < 7) continue;
    if (Math.abs(x - GAP.x) < 5 && z < 0 && z > -30) continue;
    if (x > -10 && x < 4 && z < -24) continue;
    let ok = true; for (const t of TREES) if (Math.hypot(t.x - x, t.z - z) < 4) { ok = false; break; }
    if (ok) TREES.push({ x, z, s: rr(0.8, 1.5) });
  }
  const trunks = new THREE.InstancedMesh(lumpify(THREE, new THREE.CylinderGeometry(0.3, 0.5, 9, 8, 4).translate(0, 4.5, 0), 0.1, 1.2, 4), new THREE.MeshStandardMaterial({ color: 0x3e3226, roughness: 0.95 }), TREES.length);
  const cans = new THREE.InstancedMesh(lumpify(THREE, new THREE.IcosahedronGeometry(3, 1), 0.5, 0.7, 6), new THREE.MeshStandardMaterial({ color: 0x23391c, roughness: 0.9, flatShading: true }), TREES.length);
  trunks.name = "fortTrunks"; cans.name = "fortCanopy"; trunks.castShadow = cans.castShadow = true;
  TREES.forEach((t, i) => {
    const y = baseH(t.x, t.z);
    m4.compose(v4.set(t.x, y - 0.2, t.z), q4.identity(), s4.set(t.s, t.s, t.s)); trunks.setMatrixAt(i, m4);
    m4.compose(v4.set(t.x, y + 8.5 * t.s, t.z), q4, s4.set(t.s * 1.2, t.s * 0.85, t.s * 1.2)); cans.setMatrixAt(i, m4);
    if (t.x > X0 && t.x < X1 && t.z > Z0 && t.z < Z1) colliders.push({ x: t.x, z: t.z, r: 0.5 * t.s, on: true });
  });
  group.add(trunks, cans);

  // =====================================================================================================
  // moving parts: the main gate, the inner gate, the barracks' far door, the gate wreck
  // =====================================================================================================
  function gateGeo(w) {
    const g = createMerger(THREE, []);
    const add = (x0, x1, y0, y1, c) => { m4.compose(v4.set((x0 + x1) / 2, (y0 + y1) / 2, 0), q4.identity(), s4.set(x1 - x0, y1 - y0, 0.12)); g.add(UNIT, m4, c); };
    add(0, w, 0.1, 0.25, 0x6a6e62); add(0, w, 2.55, 2.7, 0x6a6e62); add(0, 0.15, 0.1, 2.7, 0x6a6e62); add(w - 0.15, w, 0.1, 2.7, 0x6a6e62);
    for (let x = 0.4; x < w - 0.2; x += 0.35) add(x, x + 0.05, 0.25, 2.55, 0x7a7e72);
    for (let k = 0; k < 8; k++) { const t = k / 7; m4.compose(v4.set(w * t, 1.4 + Math.sin(t * PI * 3) * 0.2, 0), q4.setFromEuler(e4.set(0, 0, (t - 0.5) * 2.1)), s4.set(0.06, 2.6, 0.05)); g.add(UNIT, m4, 0x7a7e72); }
    // the warning sign
    add(w / 2 - 0.5, w / 2 + 0.5, 1.4, 2.0, 0xd8c020); add(w / 2 - 0.4, w / 2 + 0.4, 1.5, 1.9, 0xb02a1a);
    return g.build();
  }
  const gateMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.45 });
  const gateL = new THREE.Mesh(gateGeo(4), gateMat), gateR = new THREE.Mesh(gateGeo(4), gateMat);
  gateL.name = "fortGateL"; gateR.name = "fortGateR"; gateL.castShadow = gateR.castShadow = true;
  const gateWreck = new THREE.Mesh(gateGeo(4), gateMat); gateWreck.name = "fortGateWreck"; gateWreck.visible = false;
  group.add(gateL, gateR, gateWreck);
  const igate = new THREE.Mesh(gateGeo(8), gateMat); igate.name = "fortInnerGate"; igate.castShadow = true;
  group.add(igate);
  const farDoor = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.2, 0.08).translate(0.7, 1.1, 0), new THREE.MeshStandardMaterial({ color: 0x5a6448, roughness: 0.8 }));
  farDoor.name = "barracksFarDoor"; farDoor.position.set(BAR.door - 0.7, 0.06, BAR.z1 - 0.1);
  group.add(farDoor);
  const gate = {
    x: GATE.x, z: GATE.z, k: 0, want: 0, blown: false,
    open(k) { gate.want = k === undefined ? 1 : clamp(k, 0, 1); },
    blow() {
      if (gate.blown) return false;
      gate.blown = true; gate.k = gate.want = 1; gateWall.on = false;
      gateL.visible = gateR.visible = false; gateWreck.visible = true;
      gateWreck.position.set(GATE.x - 2.5, 0.12, -3.2); gateWreck.rotation.set(-PI / 2 + 0.14, 0.5, 0.1);
      if (has("slam")) fx.slam(GATE.x, GATE.z - 0.5, 4.5, 0xc8b8a0, 0);
      if (has("crashSparks")) { v4.set(GATE.x, 1.2, GATE.z); fx.crashSparks(v4, 36); }
      if (has("dust")) { fx.dust(GATE.x - 2, 0.3, -1, 1.2); fx.dust(GATE.x + 2, 0.3, -1.5, 1.2); }
      if (has("smoke")) fx.smoke(GATE.x, 0.3, -0.5, 1.4, 4);
      return true;
    },
    reset() { gate.blown = false; gate.k = gate.want = 0; gateWall.on = true; gateL.visible = gateR.visible = true; gateWreck.visible = false; place(); },
  };
  const inner2 = { k: 0, want: 0, open(k) { inner2.want = k === undefined ? 1 : clamp(k, 0, 1); }, reset() { inner2.k = inner2.want = 0; igateWall.on = true; } };
  const door = { k: 0, want: 0, open(on) { door.want = on === false ? 0 : 1; }, get opened() { return door.k > 0.5; }, reset() { door.k = door.want = 0; farDoorWall.on = true; } };
  function place() {
    const k = gate.k;
    gateL.position.set(GATE.x0 - k * 3.6, heightAt(GATE.x, 0), 0); gateR.position.set(GATE.x + k * 3.6, heightAt(GATE.x, 0), 0);
    igate.position.set(IGATE.x0 + inner2.k * 7.4, 0, IGATE.z);
    farDoor.rotation.y = -door.k * 1.7;
  }
  place();

  // =====================================================================================================
  // searchlights (4): additive cones + ground discs; sleepers; glows
  // =====================================================================================================
  const coneGeo = new THREE.CylinderGeometry(0.04, 1, 1, 24, 1, true).translate(0, -0.5, 0);
  const coneMat = new THREE.ShaderMaterial({
    uniforms: { uCol: { value: new THREE.Color(0xfff0cc) }, uK: { value: 1 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    vertexShader: `varying float vY; varying vec3 vN; varying vec3 vV;
      void main(){ vY = -position.y; vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * mat3(instanceMatrix) * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uCol; uniform float uK; varying float vY; varying vec3 vN; varying vec3 vV;
      void main(){ float e = abs(dot(normalize(vN), normalize(vV))); float a = uK * 0.16 * (1.0 - 0.55 * vY) * smoothstep(0.0, 0.6, e) * smoothstep(0.0, 0.08, vY);
        gl_FragColor = vec4(uCol * a, a); }`,
  });
  const cones = new THREE.InstancedMesh(coneGeo, coneMat, 4); cones.name = "fortBeams"; cones.frustumCulled = false;
  const discMat = new THREE.ShaderMaterial({
    uniforms: { uCol: { value: new THREE.Color(0xfff4d8) } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: `varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 uCol; varying vec2 vP; void main(){ float d = length(vP); float a = (1.0 - smoothstep(0.75, 1.0, d)) * 0.55 + 0.25 * (1.0 - smoothstep(0.0, 0.8, d)); gl_FragColor = vec4(uCol * a, a); }`,
  });
  const discs = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 32).rotateX(-PI / 2), discMat, 4); discs.name = "fortDiscs"; discs.frustumCulled = false;
  group.add(cones, discs);
  const SWEEPS = [{ cx: -18, cz: 10, ax: 13, az: 6, period: 9, phase: 0 }, { cx: 16, cz: 11, ax: 13, az: 6.5, period: 11, phase: 0.45 },
    { cx: -14, cz: 76, ax: 14, az: 9, period: 10, phase: 0.2 }, { cx: 14, cz: 78, ax: 14, az: 9, period: 12, phase: 0.7 }];
  const DOWN = new THREE.Vector3(0, -1, 0), dirV = new THREE.Vector3();
  const searchlights = TOWERS.map((T, i) => {
    const S = SWEEPS[i];
    return {
      i, tower: T, lamp: { x: T.x, y: 8.55, z: T.z + (T.z < 40 ? 1.2 : -1.2) }, x: S.cx, z: S.cz, r: 3.4, on: i < 2, angle: 0, t: S.phase,
      target: null, hunt: false, held: 0,
      inBeam(x, z) { return this.on && (x - this.x) * (x - this.x) + (z - this.z) * (z - this.z) < this.r * this.r; },
      track(o) { this.target = o || null; },
    };
  });
  function placeLights(dt) {
    for (let i = 0; i < 4; i++) {
      const L = searchlights[i], S = SWEEPS[i];
      if (!L.on) { m4.makeScale(0, 0, 0); cones.setMatrixAt(i, m4); discs.setMatrixAt(i, m4); continue; }
      L.t += dt / S.period;
      let tx = S.cx + S.ax * Math.cos(L.t * TAU), tz = S.cz + S.az * Math.sin(L.t * TAU * (i & 1 ? 2 : 1));
      if (L.target) { tx = L.target.x; tz = L.target.z; }
      const k = Math.min(1, dt * (L.target ? 1.4 : 6));
      L.x += (tx - L.x) * k; L.z += (tz - L.z) * k;
      const gy = heightAt(L.x, L.z) + 0.04;
      dirV.set(L.x - L.lamp.x, gy - L.lamp.y, L.z - L.lamp.z);
      const len = dirV.length(); dirV.multiplyScalar(1 / len);
      L.angle = Math.atan2(dirV.x, dirV.z);
      q4.setFromUnitVectors(DOWN, dirV);
      m4.compose(v4.set(L.lamp.x, L.lamp.y, L.lamp.z), q4, s4.set(L.r * 1.05, len, L.r * 1.05)); cones.setMatrixAt(i, m4);
      m4.compose(v4.set(L.x, gy, L.z), q4.identity(), s4.set(L.r, 1, L.r)); discs.setMatrixAt(i, m4);
    }
    cones.instanceMatrix.needsUpdate = true; discs.instanceMatrix.needsUpdate = true;
  }

  // ---- the sleepers in the barracks: a blanket lump + a head on the pillow (2 instanced meshes)
  const lumpGeo = lumpify(THREE, new THREE.CapsuleGeometry(0.26, 1.2, 4, 10).rotateZ(PI / 2).scale(1, 0.62, 1), 0.04, 3, 3);
  const lumpMat = new THREE.MeshStandardMaterial({ color: 0x55613f, roughness: 0.95 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xd9a888, roughness: 0.7 });
  const sleepLumps = new THREE.InstancedMesh(lumpGeo, lumpMat, SLEEP_BEDS.length);
  const sleepHeads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.13, 12, 9), headMat, SLEEP_BEDS.length);
  sleepLumps.name = "sleepers"; sleepHeads.name = "sleeperHeads";
  const SKINS = [0xe8c0a0, 0xc99468, 0xa87449, 0xf1c9a8, 0x7c4f30, 0xe3b28c, 0xb88460];
  const sleepers = SLEEP_BEDS.map((b, i) => { const bed = beds[b]; sleepHeads.setColorAt(i, dcol.set(SKINS[i])); return { i, bed: b, x: bed.x, z: bed.z, yaw: bed.yaw, awake: false, ph: i * 1.3 }; });
  group.add(sleepLumps, sleepHeads);
  function placeSleepers(t) {
    for (let i = 0; i < sleepers.length; i++) {
      const s = sleepers[i], b = beds[s.bed], side = b.x < -8 ? -1 : 1;
      if (s.awake) { m4.makeScale(0, 0, 0); sleepLumps.setMatrixAt(i, m4); sleepHeads.setMatrixAt(i, m4); continue; }
      const br = 1 + 0.06 * Math.sin(t * 1.6 + s.ph);
      m4.compose(v4.set(b.x - side * 0.15, 0.68, b.z), q4.identity(), s4.set(1, br, 1)); sleepLumps.setMatrixAt(i, m4);
      m4.compose(v4.set(b.x + side * 0.78, 0.76 + 0.01 * Math.sin(t * 1.6 + s.ph), b.z), q4.identity(), s4.set(1, 1, 1)); sleepHeads.setMatrixAt(i, m4);
    }
    sleepLumps.instanceMatrix.needsUpdate = true; sleepHeads.instanceMatrix.needsUpdate = true;
  }
  placeSleepers(0);

  // ---- glows: lamp heads, lit windows, moonlight patches, the alarm beacons (one billboard mesh)
  const GLOWS = [];
  for (const L of LAMPS) if (!(L.x === 9 && L.z === 84.6)) GLOWS.push({ x: L.x, y: heightAt(L.x, L.z) + L.y - 0.1, z: L.z, s: 1.4, c: 0xffd8a0, kind: 0 });
  GLOWS.push({ x: 4, y: 2.6, z: HQ.z0 - 0.4, s: 1.1, c: 0xffd8a0, kind: 0 });
  GLOWS.push({ x: 11.9, y: 5.2, z: HQ.z0 - 0.15, s: 2.6, c: 0xffcf80, kind: 2 });               // the lit office window
  GLOWS.push({ x: OFFICE_LAMP.x + 0.53, y: HQ.up + 1.2, z: 88.8, s: 0.9, c: 0xffe0a0, kind: 0 });
  for (const T of TOWERS) GLOWS.push({ x: T.x, y: 9.95, z: T.z, s: 1.6, c: 0xff2a1a, kind: 1 });
  GLOWS.push({ x: 15, y: 8.1, z: 93, s: 1.8, c: 0xff2a1a, kind: 1 }, { x: BAR.door, y: 3.3, z: BAR.z1 + 0.1, s: 1.2, c: 0xff2a1a, kind: 1 });
  for (const sl of searchlights) GLOWS.push({ x: sl.lamp.x, y: sl.lamp.y, z: sl.lamp.z, s: 1.5, c: 0xfff4d8, kind: 3, light: sl.i });
  const glowGeo = new THREE.PlaneGeometry(1, 1);
  glowGeo.setAttribute("aKind", new THREE.InstancedBufferAttribute(new Float32Array(GLOWS.length * 2), 2));
  const glowMat = new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uLampK: U.uLampK, uAlarm: U.uAlarm, uLights: { value: new THREE.Vector4(1, 1, 0, 0) } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    vertexShader: `attribute vec2 aKind; uniform float uTime, uLampK, uAlarm; uniform vec4 uLights; varying vec2 vUv; varying vec3 vC; varying float vA;
      void main(){ vUv = uv; vec4 c = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0); float s = length(instanceMatrix[0].xyz);
        float k = aKind.x; float a = 1.0;
        if (k < 0.5) a = uLampK * (0.92 + 0.08 * sin(uTime * 13.0 + aKind.y * 7.0));
        else if (k < 1.5) a = uAlarm * (0.25 + 0.75 * pow(max(0.0, sin(uTime * 6.0 + aKind.y)), 2.0));
        else if (k < 2.5) a = 0.4 + 0.6 * uLampK;
        else { int li = int(aKind.y + 0.5); a = li == 0 ? uLights.x : li == 1 ? uLights.y : li == 2 ? uLights.z : uLights.w; }
        vA = a; c.xy += position.xy * s * (0.6 + 0.4 * min(a, 1.0));
        #ifdef USE_INSTANCING_COLOR
          vC = instanceColor;
        #else
          vC = vec3(1.0);
        #endif
        gl_Position = projectionMatrix * c; }`,
    fragmentShader: `varying vec2 vUv; varying vec3 vC; varying float vA;
      void main(){ float d = length(vUv - 0.5) * 2.0; float a = (exp(-d * d * 5.0) * 0.9 + exp(-d * d * 40.0)) * (1.0 - smoothstep(0.85, 1.0, d)) * vA; if (a < 0.003) discard; gl_FragColor = vec4(vC * a, a); }`,
  });
  const glows = new THREE.InstancedMesh(glowGeo, glowMat, GLOWS.length); glows.name = "fortGlows"; glows.frustumCulled = false;
  GLOWS.forEach((g, i) => {
    m4.compose(v4.set(g.x, g.y, g.z), q4.identity(), s4.set(g.s, g.s, g.s)); glows.setMatrixAt(i, m4); glows.setColorAt(i, dcol.set(g.c));
    glowGeo.attributes.aKind.setXY(i, g.kind, g.light !== undefined ? g.light : i * 0.9);
  });
  group.add(glows);
  // moonlight through the barracks windows: soft quads on the floor (the room's only light)
  const moonMat = new THREE.MeshBasicMaterial({ color: 0x5a6a9a, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const moon = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.3, 1).rotateX(-PI / 2), moonMat, 10); moon.name = "moonPatches";
  { let n = 0; for (let i = 0; i < 5; i++) for (const sd of [0, 1]) { const z = BED_Z[i] + 1.6; e4.set(0, 0.25 * (sd ? -1 : 1), 0); q4.setFromEuler(e4); m4.compose(v4.set(sd ? BAR.x1 - 2.8 : BAR.x0 + 2.8, 0.08, z), q4, s4.set(1, 1, 1)); moon.setMatrixAt(n++, m4); } }
  group.add(moon);

  // =====================================================================================================
  // the world interface: sight, hidden, lit, confine
  // =====================================================================================================
  function segBox(x0, z0, x1, z1, b) {
    let t0 = 0, t1 = 1;
    const dx = x1 - x0, dz = z1 - z0;
    if (Math.abs(dx) < 1e-9) { if (x0 <= b.x0 || x0 >= b.x1) return false; }
    else { let a = (b.x0 - x0) / dx, c = (b.x1 - x0) / dx; if (a > c) { const t = a; a = c; c = t; } t0 = Math.max(t0, a); t1 = Math.min(t1, c); if (t0 > t1) return false; }
    if (Math.abs(dz) < 1e-9) { if (z0 <= b.z0 || z0 >= b.z1) return false; }
    else { let a = (b.z0 - z0) / dz, c = (b.z1 - z0) / dz; if (a > c) { const t = a; a = c; c = t; } t0 = Math.max(t0, a); t1 = Math.min(t1, c); if (t0 > t1) return false; }
    return t1 > 0.02 && t0 < 0.98;
  }
  function sight(x0, z0, x1, z1) {
    // inside a building, eyes only reach inside it (and out through its doors)
    for (let i = 0; i < sightBoxes.length; i++) { const b = sightBoxes[i]; if (b.on !== false && segBox(x0, z0, x1, z1, b)) return false; }
    if ((inHQ(x0, z0) && heightAt(x0, z0) > 1.5) !== (inHQ(x1, z1) && heightAt(x1, z1) > 1.5)) return false;
    return true;
  }
  function hidden(x, z) { return inGrass(x, z); }
  let alarmOn = false;
  function lit(x, z) {
    for (let i = 0; i < 4; i++) if (searchlights[i].inBeam(x, z)) return 1;
    if (inBarracks(x, z)) return 0.12;
    let v = 0.15 + 0.7 * clamp(lampAt(x, 0, z, false) * U.uLampK.value, 0, 1);
    if (alarmOn && v < 0.55 && !inGrass(x, z)) v = 0.55;
    return v;
  }
  function confine(o, radius) {
    const r = radius === undefined ? 0.35 : radius;
    if (o.x < X0 + 0.5) o.x = X0 + 0.5; else if (o.x > X1 - 0.5) o.x = X1 - 0.5;
    if (o.z < Z0 + 0.5) o.z = Z0 + 0.5; else if (o.z > Z1 - 0.5) o.z = Z1 - 0.5;
    for (let i = 0; i < walls.length; i++) {
      const w = walls[i];
      if (!w.on || (w.small && r <= 0.4)) continue;
      const a = o.x - (w.x0 - r), b = w.x1 + r - o.x;
      if (a <= 0 || b <= 0) continue;
      const c = o.z - (w.z0 - r), d = w.z1 + r - o.z;
      if (c <= 0 || d <= 0) continue;
      if (Math.min(a, b) < Math.min(c, d)) o.x = a < b ? w.x0 - r : w.x1 + r;
      else o.z = c < d ? w.z0 - r : w.z1 + r;
    }
  }

  // =====================================================================================================
  // named points, routes, cameras
  // =====================================================================================================
  const pt = (x, z, yaw) => ({ x, y: heightAt(x, z), z, yaw: yaw || 0 });
  const camPair = (px, py, pz, lx, ly, lz) => ({ pos: { x: px, y: py, z: pz }, look: { x: lx, y: ly, z: lz } });
  const b11 = beds[11];
  const P = {
    edge: pt(-2, -32, 0), overlook: pt(-4, -21, 0.2), fenceGap: pt(GAP.x, GAP.z, 0), gapOut: pt(GAP.x, -1.6, 0), gapIn: pt(GAP.x, 1.8, 0),
    fence: fenceRuns.map((f) => ({ x: (f.xa + f.xb) / 2, z: (f.za + f.zb) / 2 })),
    motor: pt(-8, 30, 0), sheds: SHEDS.map((S) => pt((S.x0 + S.x1) / 2, (S.z0 + S.z1) / 2, PI / 2)),
    barracks: {
      door: pt(BAR.door, BAR.z0 - 1.2, 0), inDoor: pt(BAR.door, BAR.z0 + 1.0, 0), farDoor: pt(BAR.door, BAR.z1 - 1.0, 0), out: pt(BAR.door, BAR.z1 + 1.6, 0),
      beds: beds.map((b) => ({ x: b.x, y: 0.06, z: b.z, yaw: b.yaw, pulled: b.pulled })),
      gap: { x: BAR.x1 - 0.25, y: 0.06, z: b11.z, yaw: 0 }, basket: { x: BAR.x1 - 0.26, y: 0.06, z: b11.z, yaw: -PI / 2 },
      corner: { x: BAR.x1 - 0.55, y: 0.06, z: b11.z + 0.95, yaw: PI }, rattle: { x: BAR.x1 - 0.45, y: 0.07, z: b11.z + 0.78 },
    },
    yard: pt(0, 66, 0), yardMid: pt(2, 76, 0), bertha: pt((BERTHA.x0 + BERTHA.x1) / 2, (BERTHA.z0 + BERTHA.z1) / 2, -PI / 2), berthaOut: pt(22, 71, -PI / 2),
    hq: { door: pt(4, HQ.z0 - 1.2, 0), stairs: pt(4, 87.6, 0), top: { x: 4, y: HQ.up, z: 94.4, yaw: PI / 2 }, corridor: { x: 9, y: HQ.up, z: 94, yaw: PI / 2 },
      officeDoor: { x: 11.7, y: HQ.up, z: 92.6, yaw: PI }, office: { x: 12.4, y: HQ.up, z: 89.8, yaw: PI }, shelf: { x: OFF.shelf.x - 0.42, y: HQ.up + 1.34, z: OFF.shelf.z, yaw: -PI / 2 },
      bearAt: { x: OFF.shelf.x - 0.9, y: HQ.up, z: OFF.shelf.z, yaw: PI / 2 }, desk: { x: OFF.desk.x, y: HQ.up, z: OFF.desk.z } },
    gate: pt(GATE.x, 1.5, PI), gateOut: pt(GATE.x, -3, PI), hut: pt(HUT.x, HUT.z), charge: pt(charge.x, charge.z), road: pt(GATE.x, 30, PI), igate: pt(IGATE.x, IGATE.z - 1.5, PI),
    exit: pt(GATE.x, -16, PI), exitGap: pt(GAP.x, -12, PI),
    camOverlook: camPair(-7, 7.5, -27, 2, 1, 46), camOffice: camPair(13.8, HQ.up + 1.9, 90.9, 15.2, HQ.up + 1.2, 88.6), camGate: camPair(16, 3.2, -8, 12, 1.2, 2),
    camBarracks: camPair(-4.5, 2.4, 61.8, -9, 0.6, 50), camBaby: camPair(-3.55, 1.05, 61.7, -3.25, 0.25, 60.5), camYard: camPair(-6, 9, 58, 10, 1, 80), camBertha: camPair(18, 4, 64, 31, 1.5, 71),
    camMotor: camPair(-2, 8, 12, -14, 1, 32),
  };
  const R2 = (list) => list.map((q) => (q[2] ? { x: q[0], z: q[1], wait: q[2] } : { x: q[0], z: q[1] }));
  const routes = {
    fenceA: R2([[-26, 6, 2], [-8, 6], [-8, 16, 2], [-26, 16]]),
    fenceB: R2([[2, 4, 2], [2, 18], [18, 18, 2], [18, 4]]),
    fenceC: R2([[-30, 18, 1.5], [-18, 19, 2], [-30, 19]]),
    fenceD: R2([[8, 12, 2], [-4, 12], [-4, 4, 2], [8, 4]]),
    motorA: R2([[-18, 24, 2], [-18, 40], [-10, 46, 2], [-18, 40]]),
    motorB: R2([[0, 40, 2], [4, 24], [16, 24, 2], [16, 44]]),
    motorC: R2([[-14, 48, 2], [-24, 48], [-22, 42, 2]]),
    tankA: R2([[-20, 26], [-2, 26], [-2, 44], [-20, 44]]),
    tankB: R2([[4, 46], [20, 46], [20, 26], [4, 26]]),
    yardA: R2([[-24, 70, 2], [-6, 70], [-6, 84, 2], [-24, 84]]),
    yardB: R2([[24, 66, 2], [8, 68], [8, 82, 2], [22, 82]]),
    bertha: R2([[22, 71], [8, 74], [-4, 76], [8, 80], [20, 76]]),
    hqHall: R2([[9, 94, 2], [15, 94, 2]]),
    escapeTank: R2([[12, 12], [12, 22], [12, 12]]),
    patrolGap: R2([[-24, 8, 1.5], [-6, 8, 1.5]]),
    patrolMotor: R2([[-14, 46, 1.5], [-14, 32], [-2, 32, 1.5], [-2, 46]]),
  };

  // =====================================================================================================
  // state: night, alarm, roofs, update
  // =====================================================================================================
  const ENV_NOW = { background: 0, fog: [0, 0, 0], hemi: [0, 0, 0], sun: [0, 0], sunDir: [0, 0, 0], far: 160, dark: false };
  const cA = new THREE.Color(), cB = new THREE.Color();
  const mix = (a, b, k) => cA.set(a).lerp(cB.set(b), k).getHex();
  let nightK = 0, nightTo = 0, nightRate = 0;
  function applyNight() {
    const a = ENVS.dusk, b = ENVS.night, k = nightK;
    ENV_NOW.background = mix(a.background, b.background, k);
    ENV_NOW.fog[0] = mix(a.fog[0], b.fog[0], k); ENV_NOW.fog[1] = lerp(a.fog[1], b.fog[1], k); ENV_NOW.fog[2] = lerp(a.fog[2], b.fog[2], k);
    ENV_NOW.hemi[0] = mix(a.hemi[0], b.hemi[0], k); ENV_NOW.hemi[1] = mix(a.hemi[1], b.hemi[1], k); ENV_NOW.hemi[2] = lerp(a.hemi[2], b.hemi[2], k);
    ENV_NOW.sun[0] = mix(a.sun[0], b.sun[0], k); ENV_NOW.sun[1] = lerp(a.sun[1], b.sun[1], k);
    for (let i = 0; i < 3; i++) ENV_NOW.sunDir[i] = lerp(a.sunDir[i], b.sunDir[i], k);
    ENV_NOW.far = lerp(a.far, b.far, k); ENV_NOW.dark = k > 0.5;
    sky.u.uTop.value.copy(SKY_DUSK.top).lerp(SKY_NIGHT.top, k); sky.u.uHor.value.copy(SKY_DUSK.hor).lerp(SKY_NIGHT.hor, k);
    sky.u.uCloudCol.value.copy(SKY_DUSK.cloud).lerp(SKY_NIGHT.cloud, k);
    sky.u.uGlowK.value = 0.9 * (1 - k); sky.u.uStars.value = k; sky.u.uMoon.value = k;
    U.uLampK.value = 0.35 + 0.85 * k; U.uNight.value = k;
  }
  function setNight(k, seconds) {
    nightTo = clamp(k, 0, 1);
    if (!(seconds > 0)) { nightK = nightTo; nightRate = 0; applyNight(); if (ctx.world === world) ctx.setEnv(ENV_NOW, 0); }
    else nightRate = Math.abs(nightTo - nightK) / seconds;
  }
  let alarmK = 0, sirenT = 0;
  function alarm(on) {
    alarmOn = !!on;
    world.alarmOn = alarmOn;
  }
  function setRoofs(k) { for (const s of shells) s.force = k === null || k === undefined ? -1 : clamp(k, 0, 1); }
  let clock = 0, envT = 0;
  function update(dt, time, px, pz) {
    clock += dt; U.uTime.value = clock;
    if (nightK !== nightTo) {
      const d = nightTo - nightK, st = nightRate * dt;
      nightK = Math.abs(d) <= st ? nightTo : nightK + Math.sign(d) * st;
      applyNight();
      envT -= dt;
      if (envT <= 0 || nightK === nightTo) { envT = 0.25; if (ctx.world === world) ctx.setEnv(ENV_NOW, 0); }
    }
    alarmK += ((alarmOn ? 1 : 0) - alarmK) * Math.min(1, dt * 3);
    U.uAlarm.value = alarmK;
    glowMat.uniforms.uLights.value.set(searchlights[0].on ? 1 : 0, searchlights[1].on ? 1 : 0, searchlights[2].on ? 1 : 0, searchlights[3].on ? 1 : 0);
    void sirenT;
    placeLights(dt);
    placeSleepers(clock);
    // shells: fade out while the player is inside that building
    const ppx = typeof px === "number" ? px : 0, ppz = typeof pz === "number" ? pz : 0;
    for (const s of shells) {
      s.want = s.force >= 0 ? s.force : s.inside(ppx, ppz) ? 0 : 1;
      if (s.k !== s.want) {
        s.k += clamp(s.want - s.k, -dt * 3, dt * 3);
        const m = s.mesh.material;
        m.opacity = s.k; m.depthWrite = s.k > 0.98; s.mesh.visible = s.k > 0.02; s.mesh.castShadow = s.k > 0.5;
      }
    }
    // gates and the door
    let moved = false;
    if (gate.k !== gate.want && !gate.blown) { gate.k += clamp(gate.want - gate.k, -dt * 0.5, dt * 0.5); gateWall.on = gate.k < 0.6; moved = true; }
    if (inner2.k !== inner2.want) { inner2.k += clamp(inner2.want - inner2.k, -dt * 0.35, dt * 0.35); igateWall.on = inner2.k < 0.6; moved = true; }
    if (door.k !== door.want) { door.k += clamp(door.want - door.k, -dt * 2.2, dt * 2.2); farDoorWall.on = door.k < 0.5; moved = true; }
    if (moved) place();
  }
  function reset() {
    setNight(0, 0); alarm(false); alarmK = 0; U.uAlarm.value = 0;
    gate.reset(); inner2.reset(); door.reset(); place();
    for (const s of sandState) s.restore();
    for (const a of ammo) a.reset();
    charge.home();
    for (let i = 0; i < 4; i++) { const L = searchlights[i], S = SWEEPS[i]; L.on = i < 2; L.target = null; L.t = S.phase; L.x = S.cx; L.z = S.cz; L.held = 0; }
    for (const s of sleepers) s.awake = false;
    placeSleepers(clock);
    for (const s of shells) { s.k = 1; s.want = 1; s.force = -1; s.mesh.material.opacity = 1; s.mesh.material.depthWrite = true; s.mesh.visible = true; s.mesh.castShadow = true; }
    placeLights(0);
  }

  // ---- the follow camera must not sit behind a wall (main.js avoids round blockers only): every tall wall
  // (the sight-blocking ones: buildings, sheds, the inner wall, the gates, the HQ office walls) becomes a row of
  // small circles along its length (a thick block: along its four sides). col = the wall, so an open door or gate
  // (wall.on false) stops blocking. ~600 circles, one cheap 2D test each per frame.
  const camBlockers = [];
  function camRow(x0, z0, x1, z1, col) {
    const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / 0.5));
    for (let i = 0; i <= n; i++) { const k = i / n; camBlockers.push({ x: x0 + (x1 - x0) * k, z: z0 + (z1 - z0) * k, r: 0.32, col }); }
  }
  for (const w of walls) {
    if (!w.sight) continue;
    const dx = w.x1 - w.x0, dz = w.z1 - w.z0, cx = (w.x0 + w.x1) / 2, cz = (w.z0 + w.z1) / 2;
    if (Math.min(dx, dz) <= 1) { if (dx >= dz) camRow(w.x0, cz, w.x1, cz, w); else camRow(cx, w.z0, cx, w.z1, w); }
    else { camRow(w.x0, w.z0, w.x1, w.z0, w); camRow(w.x0, w.z1, w.x1, w.z1, w); camRow(w.x0, w.z0, w.x0, w.z1, w); camRow(w.x1, w.z0, w.x1, w.z1, w); }
  }
  camBlockers.push({ x: -2, z: 76, r: 0.35, col: null });                                // the flag pole and its plinth

  let tris = 0;
  group.traverse((o) => { if (o.isMesh && o.geometry && o.geometry.index) tris += (o.geometry.index.count / 3) * (o.isInstancedMesh ? o.count : 1); });
  const world = {
    name: "fort16",
    group,
    env: ENV_NOW,
    ENV: ENVS,
    maxStep: 0.45,
    colliders, cover, coverPoints, walls, camBlockers,
    camBounds: { minX: X0, maxX: X1, minZ: Z0, maxZ: Z1, maxY: 30 },
    P, routes,
    heightAt, surfaceAt, sight, hidden, lit, confine, update, reset,
    searchlights, gate, innerGate: inner2, farDoor: door, ammo, charge, sleepers, beds, sandbags: sandState,
    alarm, alarmOn: false, setNight, get night() { return nightK; }, setRoofs,
    inBarracks, inHQ, inGrass,
    onSpotted: null,
    wake(i) { const s = sleepers[i]; if (s && !s.awake) { s.awake = true; return true; } return false; },
    stats: { triangles: Math.round(tris), walls: walls.length, cover: cover.length },
    onFootstep(wx, wz, strength, i, wet, pan) {
      const s = surfaceAt(wx, wz);
      sfx("step", s, strength, pan);
      if (s === "dirt" && i < 2 && strength > 0.45 && has("footDust")) fx.footDust(wx, heightAt(wx, wz) + 0.02, wz, strength * 0.5, 0x8a7a62);
    },
    onLand(x, z, floorY, impact) {
      const s = surfaceAt(x, z);
      sfx("step", s, Math.min(1.3, 0.75 + impact), 0);
      if ((s === "dirt" || s === "grass") && has("footDust")) fx.footDust(x, floorY + 0.02, z, 0.6 + impact, 0x8a7a62);
    },
    onEnv(o) { void o; },
  };
  applyNight();
  reset();
  return world;
}
