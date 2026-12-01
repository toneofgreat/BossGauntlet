// day14.js - LEVEL 14 "ANOTHER DAY": the games of a normal day (LEVELS4.md B1).
// createDay14(ctx, jungle, tribe, friend) -> day   (shared key "day14")
//   day.group     every prop of the day, ONE group the level adds to the jungle group (merged / instanced, <= 10 calls)
//   day.P         { seat, palm, creekHead, pool, goals:[a,b], field, bush, fig, figSpot, hunt:[4], fireLog, ... }
//   day.games     breakfast, boats, ball, hunt, dance, sunset: each { start(onDone), stop(), state(), update(dt),
//                 act(name) -> bool, prompt, target } - nothing can be lost, Pip and the tribe take part
//   day.update(dt) (the level calls it every frame in the jungle), day.act(name), day.reset()
//   day.onEvent = (type, a, b) => {}   "got","delivered","ready","leaf","launch","count","go","push","eddy","finish",
//                 "raceEnd","goal","save","trip","header","clue","found","note","miss"   (the level shows / says things)
//   day.portalShapes / day.spill   two cutscene props (the three small shapes in the portal, the violet light on the wall)
// Everything is derived from jungle.P / jungle.camp / jungle.field / jungle.creekX, so it matches the jungle exactly.
// Nothing allocates in update().
import { createMerger, lumpify, mulberry } from "./kit3.js";
import { createSound14 } from "./sound14.js";

const PI = Math.PI, TAU = PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
function wrap(a) { while (a > PI) a -= TAU; while (a < -PI) a += TAU; return a; }

const TRICKS = ["spin", "backflip", "tailStand", "wave"];
const TRICK_LABELS = [{ label: "Spin" }, { label: "Backflip" }, { label: "Tail stand" }, { label: "Wave" }];
const KINDS = ["cray", "berry", "fig"];

export function createDay14(ctx, jungle, tribe, friend) {
  const THREE = ctx.THREE, player = ctx.player, platypus = ctx.platypus;
  const mem = tribe.members;
  const snd = ctx.shared("sound14", () => createSound14(ctx));
  const R = mulberry(0x14d4);
  const rr = (a, b) => a + (b - a) * R();
  const group = new THREE.Group(); group.name = "day14";
  const H = (x, z) => jungle.heightAt(x, z);
  const W = (x, z) => { const w = jungle.waterAt(x, z); return w > -1e6 ? w : -Infinity; };
  const GY = (x, z) => { const h = H(x, z), w = W(x, z); return w > h ? w : h; };
  const cx = (z) => jungle.creekX(z);
  const pt = (x, z, yaw) => ({ x, y: H(x, z), z, yaw: yaw || 0 });
  const J = jungle.P;
  // the first dry spot from (x, z) walking along (dx, dz)
  function dryFrom(x, z, dx, dz, extra) { for (let k = 0; k < 80; k++) { if (W(x, z) === -Infinity && H(x, z) > 0.05) break; x += dx * 0.25; z += dz * 0.25; } return pt(x + dx * (extra || 0), z + dz * (extra || 0)); }
  // every sound / effect named here exists (LEVELS4: levels feature-detect nothing)
  const sfx = (name, a, b, c) => ctx.audio[name](a, b, c);
  const vfx = (name, a, b, c, d, e, f) => ctx.fx[name](a, b, c, d, e, f);
  function emit(type, a, b) { if (day.onEvent) day.onEvent(type, a, b); }
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3();

  // =====================================================================================================
  // POINTS
  // =====================================================================================================
  const POOL = { x: cx(79), z: 79 };
  const RACE_Z0 = 72, RACE_LEN = 40, EDDY_S = 14, REED_S0 = 25, REED_S1 = 29.5;
  // the clear middle of the jungle field (between its stump at -14,-22, the boulders and the trees): goals 14 m apart (B1)
  const GA = { x: -12.8, z: -24.5 }, GB = { x: 1.2, z: -24.5 }, MOUTH = 1.5;     // our goal (A), theirs (B): we attack +x
  const FIELD = { x: -5.8, z: -24.5, x0: -13.4, x1: 1.8, z0: -28.6, z1: -20.6 };
  const P = {
    fireLog: pt(20.4, 70.2, 0),                     // the camp's own seat log by the main fire (jungle.js addLog 20.4, 70.2)
    bush: pt(9.4, 69.8),
    fig: pt(27.9, 63.1),
    figSpot: pt(26.5, 64.0),
    pool: pt(POOL.x, POOL.z),
    cray: [pt(POOL.x - 0.9, POOL.z - 0.6), pt(POOL.x + 0.8, POOL.z + 0.5), pt(POOL.x - 0.3, POOL.z + 1.1)],
    palm: pt(cx(70) - 2.9, 69.6),
    creekHead: pt(cx(RACE_Z0 + 0.4) - 2.3, RACE_Z0 + 0.4, PI / 2),
    launch: pt(cx(RACE_Z0), RACE_Z0),
    finish: pt(cx(RACE_Z0 - RACE_LEN), RACE_Z0 - RACE_LEN),
    field: pt(FIELD.x, FIELD.z),
    goals: [pt(GA.x, GA.z, PI / 2), pt(GB.x, GB.z, -PI / 2)],
    seat: null, hunt: [], huntWait: [], huntStart: pt(-4.2, -13.6, 0.6),
    house: { x: 21, z: 61 },
    fieldSpots: [],
  };
  P.seat = dryFrom(POOL.x, POOL.z, 1, 0, 1.5); P.seat.yaw = -PI / 2;          // the east bank of the creek pool, looking west
  // the shells: on the stepping stones, inside the hollow log, under the fig, by the waterfall pool
  { const st = jungle.stones[3]; P.hunt.push({ x: st.x, y: H(st.x, st.z), z: st.z, yaw: 0 }); }
  { const L = jungle.log; P.hunt.push({ x: L.x, y: H(L.x, L.z), z: L.z, yaw: 0 }); }
  { const f = jungle.figTree, a = 0.7; const x = f.x + Math.sin(a) * (f.r + 0.9), z = f.z + Math.cos(a) * (f.r + 0.9); P.hunt.push(pt(x, z)); }
  P.hunt.push(dryFrom(J.pool.x + 3, J.pool.z, 0, 1, 0.9));
  // where Pip waits (and draws the next clue): a few metres short of each shell
  P.huntWait.push(dryFrom(P.hunt[0].x - 0.4, P.hunt[0].z, 0, -1, 1.2));
  P.huntWait.push({ x: J.logIn.x - 0.9, y: H(J.logIn.x - 0.9, J.logIn.z - 0.7), z: J.logIn.z - 0.7, yaw: 0 });
  P.huntWait.push(pt(P.hunt[2].x + 2.6, P.hunt[2].z + 2.2));
  P.huntWait.push(pt(P.hunt[3].x + 3.0, P.hunt[3].z + 1.8));
  // the tribe watches the ball game from the long sides of the field
  { const wc = jungle.colliders || [];
    const free = (x, z) => { for (const c of wc) if (c.on !== false && Math.hypot(c.x - x, c.z - z) < (c.r || 0.5) + 0.7) return false; return true; };
    for (let i = 0; i < 10; i++) { const x = -12.6 + i * 1.5, z = FIELD.z1 + 1.1 + (i % 2) * 0.5; if (free(x, z)) P.fieldSpots.push({ x, z, yaw: PI, kind: i % 2 === 0 ? "sit" : "idle" }); }
    for (let i = 0; i < 10; i++) { const x = -12.6 + i * 1.5, z = FIELD.z0 - 1.1 - (i % 2) * 0.5; if (free(x, z)) P.fieldSpots.push({ x, z, yaw: 0, kind: i % 2 === 1 ? "sit" : "idle" }); } }
  for (const s of P.fieldSpots) s.y = H(s.x, s.z);

  // =====================================================================================================
  // PROPS: one merged, vertex-coloured mesh (berry bush, fig tree, fire log + leaf plate, the palm and its leaves,
  // the weir at the creek head, the finish posts, two log goals, the sunset log)
  // =====================================================================================================
  const colliders = [];
  const mg = createMerger(THREE, []);
  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e4 = new THREE.Euler(), p4 = new THREE.Vector3(), s4 = new THREE.Vector3();
  const put = (geo, x, y, z, rx, ry, rz, sx, sy, sz, col) => { e4.set(rx || 0, ry || 0, rz || 0, "YXZ"); q4.setFromEuler(e4); m4.compose(p4.set(x, y, z), q4, s4.set(sx || 1, sy === undefined ? sx || 1 : sy, sz === undefined ? sx || 1 : sz)); mg.add(geo, m4, col); };
  const barkCol = (x, y, z) => (Math.sin(y * 23 + x * 3) > 0.2 ? 0x5e4632 : 0x4e3a28);
  // ---- the berry bush (west of the camp)
  { const b = P.bush;
    for (let k = 0; k < 5; k++) { const a = k * 1.3; put(lumpify(THREE, new THREE.IcosahedronGeometry(0.55, 2), 0.18, 2.2, k + 3), b.x + Math.sin(a) * 0.35, b.y + 0.45 + (k % 2) * 0.25, b.z + Math.cos(a) * 0.35, 0, a, 0, 1.1, 0.85, 1.1, (x, y, z) => (Math.sin(x * 9 + z * 7 + y * 5) > 0.35 ? 0x3f6a2c : 0x2f5622)); }
    for (let k = 0; k < 26; k++) { const a = k * 2.399, h = 0.35 + (k % 5) * 0.16, r = 0.68 - Math.abs(h - 0.7) * 0.35; put(new THREE.IcosahedronGeometry(0.045, 0), b.x + Math.sin(a) * r, b.y + h, b.z + Math.cos(a) * r, 0, 0, 0, 1, 1, 1, k % 3 ? 0xb3203a : 0x6a1a5a); }
    colliders.push({ x: b.x, z: b.z, r: 0.75, on: true }); }
  // ---- the fig tree (by the food store) with its low branch reaching toward the camp
  const FIG_TIP = { x: 0, y: 0, z: 0 };
  { const f = P.fig, sp = P.figSpot;
    put(lumpify(THREE, new THREE.CylinderGeometry(0.16, 0.26, 3.2, 9, 5).translate(0, 1.6, 0), 0.04, 2, 4), f.x, f.y - 0.1, f.z, 0, 0, 0.05, 1, 1, 1, barkCol);
    const dx = sp.x - f.x, dz = sp.z - f.z, L = Math.hypot(dx, dz), yaw = Math.atan2(dx, dz);
    // the low branch: from the trunk at 1.9 m, dipping to 1.62 m over the fig spot
    put(new THREE.CylinderGeometry(0.05, 0.09, L + 0.5, 7).rotateX(PI / 2).translate(0, 0, (L + 0.5) / 2), f.x, f.y + 1.9, f.z, 0.17, yaw, 0, 1, 1, 1, 0x5a4330);
    FIG_TIP.x = sp.x; FIG_TIP.z = sp.z; FIG_TIP.y = H(sp.x, sp.z) + 1.62;
    put(new THREE.CylinderGeometry(0.04, 0.07, 1.6, 6).rotateZ(0.9), f.x - 0.4, f.y + 2.6, f.z - 0.3, 0, 1.2, 0, 1, 1, 1, 0x5a4330);
    for (let k = 0; k < 6; k++) { const a = k * 1.05; put(lumpify(THREE, new THREE.IcosahedronGeometry(1, 2), 0.25, 1.4, k + 11), f.x + Math.sin(a) * 1.0, f.y + 3.2 + (k % 2) * 0.5, f.z + Math.cos(a) * 1.0, 0, a, 0, 1.25, 0.8, 1.25, (x, y, z) => (Math.sin(x * 5 + z * 4 + y * 3) > 0 ? 0x3d6a2a : 0x2e5522)); }
    // a few big fig leaves on the low branch
    for (let k = 0; k < 5; k++) { const t = 0.35 + k * 0.15; put(new THREE.SphereGeometry(0.2, 8, 4).scale(1, 0.12, 1.5), lerp(f.x, sp.x, t) + 0.12 * Math.sin(k * 2), f.y + 1.9 - 0.2 * t + 0.06, lerp(f.z, sp.z, t) + 0.12 * Math.cos(k * 2), 0.3, yaw + k, 0, 1, 1, 1, 0x3f7a30); }
    colliders.push({ x: f.x, z: f.z, r: 0.4, on: true }); }
  // ---- the big leaf plate on the camp's seat log by the fire
  { const f = P.fireLog;
    put(new THREE.SphereGeometry(0.42, 12, 4).scale(1.25, 0.06, 0.75), f.x, f.y + 0.335, f.z, 0, 0.1, 0, 1, 1, 1, (x, y, z) => (Math.abs(Math.sin((x - f.x) * 30)) < 0.15 ? 0x9ac060 : 0x5a9a3a));
  }
  // ---- the palm by the creek and its pile of big leaves
  { const p = P.palm;
    const pts = []; for (let k = 0; k <= 8; k++) { const t = k / 8; pts.push(new THREE.Vector3(Math.sin(t * 1.3) * 0.5 * t, t * 4.2, -Math.sin(t * 1.1) * 0.3 * t)); }
    const trunkGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 10, 0.13, 7);
    put(trunkGeo, p.x - 0.6, p.y - 0.05, p.z + 0.4, 0, 0, 0, 1, 1, 1, (x, y) => (Math.sin(y * 18) > 0.4 ? 0x7a6040 : 0x655034));
    const top = pts[8];
    for (let k = 0; k < 8; k++) { const a = k * TAU / 8; put(new THREE.SphereGeometry(0.5, 8, 3).scale(0.55, 0.06, 2.6).translate(0, 0, 1.1), p.x - 0.6 + top.x, p.y + top.y - 0.08, p.z + 0.4 + top.z, 0.35 + (k % 2) * 0.15, a, 0, 1, 1, 1, (x, y, z) => (Math.sin(x * 14 + z * 14) > 0.5 ? 0x5a9a3a : 0x3f7a2a)); }
    for (let k = 0; k < 4; k++) put(new THREE.SphereGeometry(0.3, 8, 3).scale(1.6, 0.1, 0.8), p.x + 0.4 + (k % 2) * 0.2, p.y + 0.05 + k * 0.05, p.z - 0.2 + k * 0.12, 0, 0.4 + k * 0.6, 0, 1, 1, 1, 0x4f8a34);
    colliders.push({ x: p.x - 0.6, z: p.z + 0.4, r: 0.3, on: true }); }
  // ---- the weir stones at the creek head, the finish posts with a vine and leaf flags
  { const z = RACE_Z0 + 0.7;
    for (let k = -3; k <= 3; k++) { const x = cx(z) + k * 0.45; put(lumpify(THREE, new THREE.IcosahedronGeometry(0.22, 1), 0.07, 3, k + 30), x, Math.max(W(x, z), H(x, z)) - 0.03, z, 0, k, 0, 1, 0.55, 1, 0x7d786c); }
    const zf = RACE_Z0 - RACE_LEN, xc = cx(zf);
    for (const s of [-1, 1]) { const x = xc + s * 1.9; put(new THREE.CylinderGeometry(0.05, 0.07, 1.6, 6), x, H(x, zf) + 0.75, zf, 0, 0, 0, 1, 1, 1, 0x6a5038); }
    put(new THREE.CylinderGeometry(0.018, 0.018, 3.8, 4).rotateZ(PI / 2), xc, H(xc - 1.9, zf) + 1.45, zf, 0, 0, 0.02, 1, 1, 1, 0x3f6a2a);
    for (let k = 0; k < 7; k++) put(new THREE.PlaneGeometry(0.22, 0.3).translate(0, -0.15, 0), xc - 1.5 + k * 0.5, H(xc - 1.9, zf) + 1.44, zf, 0, 0, 0, 1, 1, 1, k % 2 ? 0xf0c040 : 0xe04a3a); }
  // ---- the two log goals (posts + crossbar, the net a few vines)
  for (const g of [GA, GB]) {
    const y = H(g.x, g.z);
    for (const s of [-1, 1]) { put(lumpify(THREE, new THREE.CylinderGeometry(0.1, 0.12, 1.3, 8), 0.03, 3, s + 40), g.x, H(g.x, g.z + s * MOUTH) + 0.6, g.z + s * MOUTH, 0, 0, 0, 1, 1, 1, barkCol); colliders.push({ x: g.x, z: g.z + s * MOUTH, r: 0.16, on: true }); }
    put(new THREE.CylinderGeometry(0.09, 0.09, MOUTH * 2 + 0.3, 8).rotateX(PI / 2), g.x, y + 1.26, g.z, 0, 0, 0, 1, 1, 1, 0x5a4330);
    const back = g.x === GA.x ? -0.9 : 0.9;
    for (let k = 0; k < 5; k++) put(new THREE.CylinderGeometry(0.012, 0.012, 1.55, 3).rotateX(-0.6 * Math.sign(back)), g.x + back * 0.5, y + 0.62, g.z - MOUTH + k * (MOUTH / 2), 0, PI / 2, 0, 1, 1, 1, 0x4a6a2a);
  }
  // ---- the sunset log on the east bank of the creek pool
  { const s = P.seat;
    put(lumpify(THREE, new THREE.CylinderGeometry(0.22, 0.24, 1.8, 10, 3).rotateX(PI / 2), 0.03, 3, 50), s.x + 0.15, s.y + 0.16, s.z, 0, 0, 0, 1, 1, 1, barkCol);
    colliders.push({ x: s.x + 0.35, z: s.z - 0.5, r: 0.2, on: true }, { x: s.x + 0.35, z: s.z + 0.5, r: 0.2, on: true }); }
  const props = new THREE.Mesh(mg.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }));
  props.name = "day14Props"; props.castShadow = true; props.receiveShadow = true;
  group.add(props);

  // =====================================================================================================
  // INSTANCED THINGS: food (crayfish, berries, figs), two leaf boats, the ball, four shells, the clue card
  // =====================================================================================================
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  function mergedGeo(build) { const m = createMerger(THREE, []); build(m, new THREE.Matrix4()); return m.build(); }
  const crayGeo = mergedGeo((m, x) => {
    m.add(new THREE.CapsuleGeometry(0.035, 0.1, 3, 8).rotateX(PI / 2), x.makeTranslation(0, 0.035, 0), 0x3a2c28);
    m.add(new THREE.ConeGeometry(0.045, 0.06, 6).rotateX(-PI / 2).scale(1, 0.35, 1), x.makeTranslation(0, 0.03, -0.1), 0x4a3430);
    for (const s of [-1, 1]) { m.add(new THREE.SphereGeometry(0.025, 7, 5).scale(1, 0.55, 1.6), x.makeTranslation(s * 0.05, 0.035, 0.1), 0x5a3a30); m.add(new THREE.CylinderGeometry(0.003, 0.003, 0.12, 3).rotateX(PI / 2 - 0.3), x.makeTranslation(s * 0.015, 0.05, 0.12), 0x2a2020); }
  });
  const berryGeo = mergedGeo((m, x) => { m.add(new THREE.IcosahedronGeometry(0.05, 1), x.makeTranslation(0, 0.05, 0), 0xb3203a); m.add(new THREE.IcosahedronGeometry(0.04, 1), x.makeTranslation(0.05, 0.04, 0.02), 0x8a1a4a); m.add(new THREE.ConeGeometry(0.012, 0.03, 4), x.makeTranslation(0.02, 0.1, 0), 0x3f6a2c); });
  const figGeo = mergedGeo((m, x) => { m.add(new THREE.SphereGeometry(0.06, 10, 8).scale(1, 1.25, 1), x.makeTranslation(0, 0.075, 0), (px, py) => (py > 0.1 ? 0x6a8a3a : 0x6a2a5a)); m.add(new THREE.CylinderGeometry(0.006, 0.01, 0.04, 4), x.makeTranslation(0, 0.16, 0), 0x5a4330); });
  const foodMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 });
  const FOOD = { cray: new THREE.InstancedMesh(crayGeo, foodMat, 3), berry: new THREE.InstancedMesh(berryGeo, foodMat, 6), fig: new THREE.InstancedMesh(figGeo, foodMat, 3) };
  for (const k in FOOD) { FOOD[k].name = "day14_" + k; FOOD[k].frustumCulled = false; FOOD[k].castShadow = k !== "cray"; group.add(FOOD[k]); }
  // ---- the feast: big leaves laid round the fire, each with food on it (the tribe's own food items sit on top)
  const LEAF_N = 8;
  const leafGeo = mergedGeo((m, x) => {
    m.add(new THREE.SphereGeometry(0.3, 12, 3).scale(1.35, 0.05, 0.8), x.makeTranslation(0, 0.012, 0), (px, py, pz) => (Math.abs(pz) < 0.012 ? 0x9ac060 : Math.abs(Math.sin(px * 26)) < 0.12 ? 0x6aa848 : 0x4f8f36));
  });
  const feastLeaves = new THREE.InstancedMesh(leafGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }), LEAF_N);
  feastLeaves.name = "day14FeastLeaves"; feastLeaves.frustumCulled = false; feastLeaves.receiveShadow = true; feastLeaves.visible = false;
  group.add(feastLeaves);
  // ---- leaf boats
  const boatGeo = mergedGeo((m, x) => {
    const hull = new THREE.SphereGeometry(1, 14, 7, 0, TAU, PI / 2, PI / 2);
    const p = hull.attributes.position;
    for (let i = 0; i < p.count; i++) { const z = p.getZ(i); p.setY(i, p.getY(i) + 0.25 * z * z); }   // ends turned up
    hull.computeVertexNormals();
    m.add(hull, x.makeScale(0.13, 0.06, 0.3), (px, py, pz) => (Math.abs(px) < 0.006 ? 0xd8e8a0 : 0xffffff));
    m.add(new THREE.CylinderGeometry(0.005, 0.006, 0.22, 4), x.makeTranslation(0, 0.1, 0.02), 0x6a5038);
    m.add(new THREE.PlaneGeometry(0.12, 0.14).translate(0.06, 0.13, 0.02), x.identity(), 0xfff0e0);
  });
  const boats = new THREE.InstancedMesh(boatGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide }), 2);
  boats.name = "day14Boats"; boats.frustumCulled = false; boats.castShadow = true;
  boats.setColorAt(0, new THREE.Color(0x58b040)); boats.setColorAt(1, new THREE.Color(0xc8d040));
  group.add(boats);
  // ---- the ball: a woven palm-leaf ball
  const ballTex = (() => {
    const cv = document.createElement("canvas"); cv.width = 256; cv.height = 128;
    const g = cv.getContext("2d");
    g.fillStyle = "#c8a860"; g.fillRect(0, 0, 256, 128);
    for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? "rgba(120,90,40,.55)" : "rgba(240,220,150,.5)"; g.fillRect(i * 16, 0, 8, 128); }
    for (let j = 0; j < 8; j++) { g.fillStyle = j % 2 ? "rgba(90,130,50,.45)" : "rgba(120,90,40,.35)"; g.fillRect(0, j * 16, 256, 7); }
    g.fillStyle = "#b0302a"; g.fillRect(0, 58, 256, 12);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
  })();
  const BALL_R = 0.22;
  const ballMesh = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 18, 12), new THREE.MeshStandardMaterial({ map: ballTex, roughness: 0.8 }));
  ballMesh.name = "day14Ball"; ballMesh.castShadow = true; ballMesh.visible = false;
  group.add(ballMesh);
  // ---- shells
  const shellGeo = (() => {
    const g = new THREE.CircleGeometry(0.11, 16, 0, PI);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), r = Math.hypot(x, y), a = Math.atan2(y, x); p.setZ(i, 0.04 * (1 - (r / 0.11) * (r / 0.11)) + 0.006 * Math.cos(a * 18) * (r / 0.11)); }
    g.rotateX(-PI / 2); g.computeVertexNormals();
    const m = createMerger(THREE, []);
    m.add(g, null, (x, y, z) => (Math.cos(Math.atan2(-z, x) * 18) > 0.3 ? 0xffd2c8 : 0xf09a8a));
    m.add(new THREE.BoxGeometry(0.06, 0.02, 0.03), new THREE.Matrix4().makeTranslation(0, 0.01, 0.005), 0xe08070);
    return m.build();
  })();
  const shells = new THREE.InstancedMesh(shellGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.1, side: THREE.DoubleSide, emissive: 0x402020 }), 4);
  shells.name = "day14Shells"; shells.frustumCulled = false; shells.castShadow = true;
  group.add(shells);
  // ---- the clue card: Pip's sand drawings (stones, the hollow log, a fig leaf, the waterfall), one atlas
  const clueTex = (() => {
    const cv = document.createElement("canvas"); cv.width = 1024; cv.height = 256;
    const g = cv.getContext("2d");
    g.clearRect(0, 0, 1024, 256);
    for (let k = 0; k < 4; k++) {
      const x0 = k * 256;
      const gr = g.createRadialGradient(x0 + 128, 128, 20, x0 + 128, 128, 124);
      gr.addColorStop(0, "rgba(214,190,140,.95)"); gr.addColorStop(0.78, "rgba(200,172,120,.85)"); gr.addColorStop(1, "rgba(190,160,110,0)");
      g.fillStyle = gr; g.beginPath(); g.arc(x0 + 128, 128, 124, 0, TAU); g.fill();
      g.strokeStyle = "rgba(92,66,40,.92)"; g.fillStyle = "rgba(92,66,40,.92)"; g.lineWidth = 9; g.lineCap = g.lineJoin = "round";
      const X = (u) => x0 + u;
      if (k === 0) { // stepping stones across wavy water
        for (let w = 0; w < 3; w++) { g.beginPath(); for (let u = 40; u <= 216; u += 8) g.lineTo(X(u), 70 + w * 58 + Math.sin(u * 0.09 + w) * 7); g.stroke(); }
        for (let s = 0; s < 4; s++) { g.beginPath(); g.ellipse(X(62 + s * 44), 128 + (s % 2) * 8, 17, 12, 0, 0, TAU); g.stroke(); }
        g.beginPath(); g.arc(X(150), 118, 7, 0, TAU); g.fill();
      } else if (k === 1) { // the hollow log, a shell inside
        g.beginPath(); g.moveTo(X(60), 92); g.lineTo(X(190), 92); g.moveTo(X(60), 164); g.lineTo(X(190), 164); g.stroke();
        g.beginPath(); g.ellipse(X(60), 128, 18, 36, 0, 0, TAU); g.stroke();
        g.beginPath(); g.ellipse(X(190), 128, 22, 36, 0, 0, TAU); g.stroke();
        g.beginPath(); g.arc(X(125), 140, 12, PI, TAU); g.closePath(); g.stroke();
      } else if (k === 2) { // a fig leaf (five lobes) and a fig
        g.beginPath();
        for (let i = 0; i <= 5; i++) { const a = -PI / 2 + (i - 2.5) * 0.55, r = i % 5 === 0 ? 40 : 92; g.lineTo(X(128) + Math.cos(a) * r, 150 + Math.sin(a) * r); }
        g.closePath(); g.stroke();
        for (let i = 1; i < 5; i++) { const a = -PI / 2 + (i - 2.5) * 0.55; g.beginPath(); g.moveTo(X(128), 150); g.lineTo(X(128) + Math.cos(a) * 70, 150 + Math.sin(a) * 70); g.stroke(); }
        g.beginPath(); g.moveTo(X(128), 150); g.lineTo(X(128), 205); g.stroke();
        g.beginPath(); g.ellipse(X(190), 190, 13, 17, 0, 0, TAU); g.fill();
      } else { // the waterfall: a cliff, falling lines, the pool
        g.beginPath(); g.moveTo(X(40), 60); g.lineTo(X(120), 60); g.lineTo(X(120), 150); g.stroke();
        for (let l = 0; l < 4; l++) { g.beginPath(); g.moveTo(X(130 + l * 14), 62); g.lineTo(X(130 + l * 14), 160); g.stroke(); }
        for (let w = 0; w < 2; w++) { g.beginPath(); for (let u = 60; u <= 220; u += 8) g.lineTo(X(u), 180 + w * 26 + Math.sin(u * 0.12 + w) * 6); g.stroke(); }
      }
    }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.repeat.set(0.25, 1); t.anisotropy = 4; return t;
  })();
  const cardMat = new THREE.MeshBasicMaterial({ map: clueTex, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const card = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 1.25).rotateX(-PI / 2), cardMat);
  card.name = "day14Clue"; card.visible = false; card.renderOrder = 2;
  group.add(card);

  // ---- cutscene props: the three small shapes in the portal (dark lumps, glowing red eyes) and the violet wall light
  const portalShapes = new THREE.Mesh(mergedGeo((m, x) => {
    for (let i = 0; i < 3; i++) {
      const ox = (i - 1) * 0.42, s = i === 1 ? 1.1 : 0.95;
      m.add(new THREE.SphereGeometry(1, 12, 9), x.compose(p4.set(ox, 0.1 * s, 0), q4.identity(), s4.set(0.11 * s, 0.09 * s, 0.15 * s)), 0x0c0a10);
      m.add(new THREE.SphereGeometry(1, 12, 9), x.compose(p4.set(ox, 0.17 * s, 0.12 * s), q4, s4.set(0.08 * s, 0.075 * s, 0.08 * s)), 0x0c0a10);
      m.add(new THREE.SphereGeometry(1, 10, 6), x.compose(p4.set(ox, 0.155 * s, 0.2 * s), q4, s4.set(0.05 * s, 0.017 * s, 0.06 * s)), 0x16121a);
      for (const e of [-1, 1]) m.add(new THREE.SphereGeometry(0.017 * s, 8, 6), x.makeTranslation(ox + e * 0.035 * s, 0.195 * s, 0.185 * s), 0xff2a1a);
      m.add(new THREE.CylinderGeometry(0.004, 0.004, 0.08, 4), x.makeTranslation(ox, 0.28 * s, 0.1 * s), 0x22262c);
      m.add(new THREE.SphereGeometry(0.014, 6, 5), x.makeTranslation(ox, 0.32 * s, 0.1 * s), 0x40f0ff);
    }
  }), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
  portalShapes.name = "day14PortalShapes"; portalShapes.visible = false;
  const spillTex = (() => {
    const cv = document.createElement("canvas"); cv.width = cv.height = 128;
    const g = cv.getContext("2d"), gr = g.createRadialGradient(64, 64, 4, 64, 64, 64);
    gr.addColorStop(0, "rgba(200,150,255,1)"); gr.addColorStop(0.45, "rgba(150,90,255,.45)"); gr.addColorStop(1, "rgba(120,60,255,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const spill = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 2.2), new THREE.MeshBasicMaterial({ map: spillTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide }));
  spill.name = "day14Spill"; spill.visible = false;

  // =====================================================================================================
  // shared little state for the props
  // =====================================================================================================
  const mI = new THREE.Matrix4(), qI = new THREE.Quaternion(), eI = new THREE.Euler(), pI = new THREE.Vector3(), sI = new THREE.Vector3(1, 1, 1);
  function setI(mesh, i, x, y, z, yaw, s, pitch) { eI.set(pitch || 0, yaw || 0, 0, "YXZ"); qI.setFromEuler(eI); mI.compose(pI.set(x, y, z), qI, sI.set(s || 1, s || 1, s || 1)); mesh.setMatrixAt(i, mI); mesh.instanceMatrix.needsUpdate = true; }
  function hideI(mesh, i) { mesh.setMatrixAt(i, ZERO); mesh.instanceMatrix.needsUpdate = true; }
  // food items: { kind, i, st: "hidden"|"live"|"fall"|"ground"|"carried"|"plate", x, y, z, yaw, t, y0, y1, vx, vz }
  const items = [];
  for (const k of KINDS) for (let i = 0; i < FOOD[k].count; i++) items.push({ kind: k, i, st: "hidden", x: 0, y: 0, z: 0, yaw: 0, t: 0, y0: 0, y1: 0, ax: 0, az: 0, a: 0, r: 0, sp: 0 });
  const itemOf = (kind, i) => items[KINDS.indexOf(kind) === 0 ? i : KINDS.indexOf(kind) === 1 ? 3 + i : 9 + i];
  let carried = null, clock = 0;
  // a point on the middle of your back (an empty Object3D on the spine bone; nothing else changes on the model)
  const backAnchor = new THREE.Object3D(); backAnchor.name = "day14Back";
  platypus.group.getObjectByName("spine1").add(backAnchor); backAnchor.position.set(0, 0.085, -0.02);
  const near = (x, z, r) => Math.hypot(player.x - x, player.z - z) <= r;
  function drawItem(it) {
    const mesh = FOOD[it.kind];
    if (it.st === "hidden") { hideI(mesh, it.i); return; }
    setI(mesh, it.i, it.x, it.y, it.z, it.yaw, it.kind === "cray" ? 1.15 : 1, 0);
  }
  function resetItems() {
    carried = null;
    for (const it of items) {
      it.st = "hidden"; it.t = 0;
      if (it.kind === "cray") { const c = P.cray[it.i]; it.st = "live"; it.ax = c.x; it.az = c.z; it.a = rr(0, TAU); it.r = rr(0.25, 0.55); it.sp = rr(0.35, 0.6) * (it.i % 2 ? 1 : -1); }
      if (it.kind === "fig") { it.st = "live"; it.x = FIG_TIP.x + (it.i - 1) * 0.22 + (it.i === 0 ? 0 : 0.1); it.z = FIG_TIP.z + (it.i === 2 ? 0.16 : -0.05); it.y = FIG_TIP.y - 0.2 - (it.i % 2) * 0.05; it.yaw = it.i; }
      drawItem(it);
    }
  }
  // ---- ball state
  const ball = {
    x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, r: BALL_R, active: false, last: "",
    place(x, z) { this.active = true; this.x = x; this.z = z; this.y = H(x, z) + BALL_R; this.vx = this.vy = this.vz = 0; ballMesh.visible = true; ballMesh.position.set(this.x, this.y, this.z); },
    kick(dx, dz, speed, up) { const d = Math.hypot(dx, dz); if (d > 1e-5) { this.vx = (dx / d) * speed; this.vz = (dz / d) * speed; } this.vy = Math.max(this.vy, up === undefined ? 1 : up); if (this.y - BALL_R < H(this.x, this.z) + 0.02) this.y += 0.02; this.last = "pip"; snd.kick(speed / 7); },
    hide() { this.active = false; ballMesh.visible = false; },
  };
  const spinAx = new THREE.Vector3(), spinQ = new THREE.Quaternion();
  // ---- shells / card
  const shellOn = [false, false, false, false];
  let cardK = 0, cardTo = 0, cardRate = 1;
  function showCard(i, x, z, yaw) {
    clueTex.offset.x = (i & 3) * 0.25;
    card.position.set(x, H(x, z) + 0.03, z); card.rotation.y = yaw || 0;
    card.visible = true; cardK = 0; cardTo = 1; cardRate = 0.8;
  }
  function hideCard(s) { cardTo = 0; cardRate = 1 / Math.max(0.05, s || 0.6); }

  // =====================================================================================================
  // GAMES
  // =====================================================================================================
  const doneCb = (g, a, b) => { const f = g.onDone; g.onDone = null; g.on = false; if (f) f(a, b); };

  // ---------------------------------------------------------------------------------- BREAKFAST
  const bf = {
    on: false, onDone: null, prompt: null, target: null, targets: [], got: { cray: false, berry: false, fig: false }, n: 0,
    berries: false, shakes: 0, figDown: false, wasGround: true, ready: false, pipMode: "", pipT: 0,
    start(onDone) {
      bf.stop(); bf.on = true; bf.onDone = onDone || null;
      bf.got.cray = bf.got.berry = bf.got.fig = false; bf.n = 0; bf.berries = false; bf.shakes = 0; bf.figDown = false; bf.ready = false;
      bf.wasGround = true; bf.pipMode = ""; bf.pipT = 0;
      resetItems();
    },
    stop() { bf.on = false; bf.prompt = null; bf.target = null; bf.targets.length = 0; dropCarry(); },
    state() { return { got: KINDS.filter((k) => bf.got[k]), n: bf.n, carrying: carried ? carried.kind : "", berries: bf.berries, shakes: bf.shakes, figDown: bf.figDown, ready: bf.ready }; },
    sources() { return [{ kind: "cray", x: POOL.x, z: POOL.z }, { kind: "berry", x: P.bush.x, z: P.bush.z }, { kind: "fig", x: P.figSpot.x, z: P.figSpot.z }]; },
    act(name) {
      if (!bf.on) return false;
      if (name === "tailSlap") {
        if (!bf.berries && !bf.got.berry && near(P.bush.x, P.bush.z, 2.1)) {
          platypus.tailSlap(); sfx("tailSlapHit"); player.lock = Math.max(player.lock, 0.4);
          const g = gen; ctx.after(platypus.slapHitTime || 0.25, () => { if (g === gen && bf.on) dropBerries(); });
          return true;
        }
        return false;
      }
      if (name !== "interact" && name !== "hold") return false;
      if (bf.ready && near(P.fireLog.x, P.fireLog.z, 2.4)) { bf.prompt = null; doneCb(bf); return true; }
      if (carried && near(P.fireLog.x, P.fireLog.z, 2.4)) { deliver(); return true; }
      if (!carried) {
        const it = pickable(1.3);
        if (it) { carry(it); return true; }
      }
      return false;
    },
    update(dt) {
      // crayfish: caught by touching one while diving
      if (!carried) for (let i = 0; i < 3; i++) { const it = items[i]; if (it.st === "live" && !bf.got.cray && player.diving && Math.hypot(player.x - it.x, player.z - it.z) < 0.85) { carry(it); snd.crayfishSnap(); emit("got", "cray"); break; } }
      // the fig: jump under the low branch twice
      const ground = player.grounded;
      if (bf.wasGround && !ground && player.vy > 2 && !bf.figDown && !bf.got.fig && near(P.figSpot.x, P.figSpot.z, 1.35)) {
        bf.shakes++; vfx("leaves", FIG_TIP.x, FIG_TIP.y + 0.3, FIG_TIP.z, 6, 0x3f7a30); sfx("vines", 0.4);
        emit("shake", bf.shakes);
        if (bf.shakes >= 2) dropFig();
      }
      bf.wasGround = ground;
      // Pip: splashes about in the pool while you dive for crayfish, follows you otherwise
      bf.pipT -= dt;
      if (bf.pipT <= 0) {
        bf.pipT = 0.8;
        const want = player.inWater && near(POOL.x, POOL.z, 6) ? "splash" : "follow";
        if (want !== bf.pipMode) { bf.pipMode = want; if (want === "splash") friend.do("splash", { at: { x: POOL.x + 1.4, z: POOL.z + 1.2 } }); else friend.do("follow", { dist: 1.3, side: 0.7 }); }
      }
      // prompt + marker
      let pr = null, tg = null;
      bf.targets.length = 0;
      if (bf.ready) { tg = P.fireLog; if (near(P.fireLog.x, P.fireLog.z, 2.4)) pr = "Eat with Pip"; }
      else if (carried) { tg = P.fireLog; if (near(P.fireLog.x, P.fireLog.z, 2.4)) pr = "Put it on the leaf"; }
      else {
        sourceTargets(bf.targets);
        const it = pickable(1.3);
        if (it) pr = "Pick up " + (it.kind === "berry" ? "a berry" : it.kind === "fig" ? "the fig" : "it");
        else if (!bf.berries && !bf.got.berry && near(P.bush.x, P.bush.z, 2.1)) pr = "Tail Slap the bush";
        tg = nearestSource();
      }
      bf.prompt = pr; bf.target = tg;
      if (!bf.targets.length && tg) bf.targets.push(tg);
    },
  };
  // where each unfinished source is right now (the bush, or its fallen berries; the branch, or the fallen fig)
  function sourcePos(k) {
    const t = TGT[k];
    if (k === "cray") { t.x = POOL.x; t.z = POOL.z; }
    else if (k === "berry") { let b = null; if (bf.berries) for (let i = 3; i < 9; i++) if (items[i].st === "ground") { b = items[i]; break; } t.x = b ? b.x : P.bush.x; t.z = b ? b.z : P.bush.z; }
    else { const f = itemOf("fig", 0); t.x = bf.figDown && f.st !== "live" ? f.x : P.figSpot.x; t.z = bf.figDown && f.st !== "live" ? f.z : P.figSpot.z; }
    t.y = GY(t.x, t.z);
    return t;
  }
  function sourceTargets(out) { for (const k of KINDS) if (!bf.got[k]) out.push(sourcePos(k)); return out; }
  function nearestSource() {
    let best = null, bd = 1e9;
    for (const k of KINDS) {
      if (bf.got[k]) continue;
      const t = sourcePos(k), d = Math.hypot(player.x - t.x, player.z - t.z);
      if (d < bd) { bd = d; best = t; }
    }
    return best;
  }
  const TGT = { cray: { x: 0, y: 0, z: 0, kind: "cray" }, berry: { x: 0, y: 0, z: 0, kind: "berry" }, fig: { x: 0, y: 0, z: 0, kind: "fig" } };
  function pickable(r) {
    let best = null, bd = r;
    for (const it of items) {
      if (it.st !== "ground" || bf.got[it.kind]) continue;
      const d = Math.hypot(player.x - it.x, player.z - it.z);
      if (d < bd) { bd = d; best = it; }
    }
    return best;
  }
  // breakfast rides on your back (LEVELS4 Part C), so your hands stay free: no carry pose
  function carry(it) {
    carried = it; it.st = "carried";
    sfx("pickup");
    emit("carry", it.kind);
  }
  function dropCarry() {
    if (carried) { if (carried.st === "carried") { carried.st = "hidden"; drawItem(carried); } carried = null; }
  }
  function deliver() {
    const it = carried; carried = null;
    const k = KINDS.indexOf(it.kind);
    it.st = "plate"; it.x = P.fireLog.x - 0.32 + k * 0.32; it.z = P.fireLog.z + (k === 1 ? 0.12 : -0.05); it.y = P.fireLog.y + 0.355; it.yaw = k * 1.3;
    drawItem(it);
    bf.got[it.kind] = true; bf.n++;
    sfx("thatchRustle");
    emit("delivered", it.kind, bf.n);
    if (bf.n >= 3) { bf.ready = true; emit("ready"); }
  }
  function dropBerries() {
    if (bf.berries) return;
    bf.berries = true;
    snd.berryDrop();
    vfx("leaves", P.bush.x, P.bush.y + 1, P.bush.z, 10, 0x3f6a2c);
    const toward = Math.atan2(J.fire.x - P.bush.x, J.fire.z - P.bush.z);
    for (let i = 0; i < 6; i++) {
      const it = itemOf("berry", i), a = toward + (i - 2.5) * 0.42, r = 0.95 + (i % 3) * 0.22;
      it.st = "fall"; it.t = -i * 0.05; it.x = P.bush.x + Math.sin(a) * r; it.z = P.bush.z + Math.cos(a) * r;
      it.y0 = P.bush.y + 0.9; it.y1 = H(it.x, it.z); it.y = it.y0; it.yaw = a;
    }
    emit("berries");
  }
  function dropFig() {
    bf.figDown = true;
    const it = itemOf("fig", 0);
    it.st = "fall"; it.t = 0; it.y0 = it.y; it.x = P.figSpot.x + 0.35; it.z = P.figSpot.z + 0.3; it.y1 = H(it.x, it.z);
    ctx.after(0.42, () => snd.figDrop());
    emit("fig");
  }
  function updateItems(dt) {
    for (const it of items) {
      if (it.st === "live" && it.kind === "cray") {
        it.a += it.sp * dt * (0.6 + 0.4 * Math.sin(clock * 1.7 + it.i * 2));
        const x = it.ax + Math.cos(it.a) * it.r, z = it.az + Math.sin(it.a) * it.r;
        it.yaw = Math.atan2(x - it.x, z - it.z) || it.yaw; it.x = x; it.z = z; it.y = H(x, z) + 0.01;
        drawItem(it);
      } else if (it.st === "fall") {
        it.t += dt;
        if (it.t < 0) continue;
        const k = Math.min(1, it.t / 0.42);
        it.y = lerp(it.y0, it.y1, k * k) + (k >= 1 ? 0 : 0);
        if (k >= 1) { it.st = "ground"; it.y = it.y1; if (it.kind === "fig") vfx("footDust", it.x, it.y + 0.02, it.z, 0.3); }
        drawItem(it);
      } else if (it.st === "carried") {
        backAnchor.getWorldPosition(v1);
        it.x = v1.x; it.y = v1.y; it.z = v1.z; it.yaw = player.yaw + (it.kind === "cray" ? 0 : 0.6);
        drawItem(it);
      } else if (it.st === "live" && it.kind === "fig") {
        // ripe figs sway on the branch
        setI(FOOD.fig, it.i, it.x + Math.sin(clock * 1.3 + it.i) * 0.01, it.y, it.z, it.yaw, 1, Math.sin(clock * 1.7 + it.i) * 0.08);
      }
    }
  }

  // ---------------------------------------------------------------------------------- BOATS
  const BT = [
    { s: 0, boost: 0, spin: false, eddy: false, fin: -1, x: 0, y: 0, z: 0, yaw: PI, wob: 0 },
    { s: 0, boost: 0, spin: false, eddy: false, fin: -1, x: 0, y: 0, z: 0, yaw: PI, wob: 1.3 },
  ];
  const LANE = [-0.35, 0.35];
  const bt = {
    on: false, onDone: null, prompt: null, target: null, phase: "", race: 0, t: 0, pushCd: 0, pipPush: 0, slower: false, finN: 0, endT: -1,
    results: [], pipGoT: 0, pushes: 0,
    start(onDone) {
      bt.stop(); bt.on = true; bt.onDone = onDone || null;
      bt.phase = "leaf"; bt.race = 1; bt.results.length = 0; bt.pushes = 0;
      resetBoats(); hideI(boats, 0); hideI(boats, 1); boats.visible = true;
    },
    // the second race (the level faded to black and put everyone back at the creek head)
    next() { if (!bt.on) return; bt.race = 2; resetBoats(); placeBoats(); bt.phase = "count"; bt.t = 0; emit("count", 2); },
    stop() { bt.on = false; bt.prompt = null; bt.target = null; bt.phase = ""; if (carriedLeaf) { carriedLeaf = false; platypus.setCarry(false); player.carrying = false; } },
    state() { return { phase: bt.phase, race: bt.race, mine: Math.round(BT[0].s * 10) / 10, pip: Math.round(BT[1].s * 10) / 10, spin: BT[0].spin, boost: Math.round(BT[0].boost * 10) / 10, results: bt.results.slice(), pushes: bt.pushes, mx: BT[0].x, mz: BT[0].z, px: BT[1].x, pz: BT[1].z }; },
    // where to stand to push: just behind your boat, on the west bank
    pushSpot(out) { const b = BT[0], z = b.z + 1.0; out.x = cx(z) - 1.9; out.z = z; return out; },
    act(name) {
      if (!bt.on) return false;
      if ((name === "interact" || name === "hold") && bt.phase === "leaf" && near(P.palm.x, P.palm.z, 2.4)) {
        carriedLeaf = true; platypus.setCarry(true); player.carrying = true; sfx("thatchRustle"); bt.phase = "launch"; emit("leaf"); return true;
      }
      if ((name === "interact" || name === "hold") && bt.phase === "launch" && near(P.creekHead.x, P.creekHead.z, 2.6)) {
        carriedLeaf = false; platypus.setCarry(false); player.carrying = false;
        placeBoats(); snd.leafPlop(); vfx("splash", P.launch.x, GY(P.launch.x, P.launch.z), P.launch.z, 0.25);
        bt.phase = "count"; bt.t = 0; emit("launch"); emit("count", 1); return true;
      }
      if (name === "tailSlap" && (bt.phase === "race" || bt.phase === "count")) {
        platypus.tailSlap(); player.lock = Math.max(player.lock, 0.3);
        const g = gen; ctx.after(platypus.slapHitTime || 0.22, () => { if (g === gen && bt.on) tryPush(); });
        return true;
      }
      return false;
    },
    update(dt) {
      for (let i = 0; i < 2; i++) BT[i].wob += dt;
      if (bt.pushCd > 0) bt.pushCd -= dt;
      if (bt.phase === "leaf") { bt.target = P.palm; bt.prompt = near(P.palm.x, P.palm.z, 2.4) ? "Pick a big leaf" : null; }
      else if (bt.phase === "launch") {
        bt.target = P.launch; bt.prompt = near(P.creekHead.x, P.creekHead.z, 2.6) ? "Launch your boat" : null;
        platypus.holdAnchor.getWorldPosition(v1); setI(boats, 0, v1.x, v1.y, v1.z, player.yaw, 1.2, 0.2);
      } else if (bt.phase === "count") {
        bt.t += dt; bt.prompt = null; bt.target = BT[0];
        if (bt.t >= 2.4) { bt.phase = "race"; bt.t = 0; bt.pipPush = 0.8; bt.slower = false; bt.finN = 0; bt.endT = -1; emit("go", bt.race); }
        drawBoats();
      } else if (bt.phase === "race") {
        bt.t += dt; bt.prompt = null; bt.target = BT[0];
        raceStep(dt);
      } else if (bt.phase === "after") { bt.t += dt; bt.prompt = null; drawBoats(); }
      // Pip swims behind her boat during the race, waits at the head before it
      bt.pipGoT -= dt;
      if (bt.pipGoT <= 0 && (bt.phase === "race" || bt.phase === "count")) { bt.pipGoT = 0.5; const b = BT[1]; friend.do("goto", { x: cx(b.z + 1.1) + 0.45, z: b.z + 1.1, run: true }); }
    },
  };
  let carriedLeaf = false;
  function resetBoats() { for (let i = 0; i < 2; i++) { const b = BT[i]; b.s = 0; b.boost = 0; b.spin = false; b.eddy = false; b.fin = -1; boatPos(b, i); } }
  function boatPos(b, i) { b.z = RACE_Z0 - b.s; b.x = cx(b.z) + LANE[i]; const w = W(b.x, b.z); b.y = (w > -1e6 ? w : H(b.x, b.z)) + 0.02; }
  function placeBoats() { for (let i = 0; i < 2; i++) boatPos(BT[i], i); drawBoats(); }
  function drawBoats() {
    for (let i = 0; i < 2; i++) {
      const b = BT[i], zA = b.z + 0.5, zB = b.z - 0.5;
      const flowYaw = Math.atan2(cx(zB) - cx(zA), zB - zA);
      if (!b.spin) b.yaw += wrap(flowYaw - b.yaw) * 0.12;
      setI(boats, i, b.x, b.y + Math.sin(b.wob * 2.4) * 0.012, b.z, b.yaw, 1.25, Math.sin(b.wob * 1.7) * 0.06);
    }
  }
  function pushBoat(i, who) {
    const b = BT[i];
    b.boost = Math.min(2.2, b.boost + 1.4);
    if (b.spin) { b.spin = false; emit("unspin", who); }
    vfx("splash", b.x, b.y, b.z + 0.8, 0.3);
    vfx("wake", b.x, b.z, b.yaw, 0.6);
    snd.boatPush(i ? 0.3 : -0.2);
    sfx("splashSmall");
  }
  function tryPush() {
    if (bt.phase !== "race" || bt.pushCd > 0) return;
    const b = BT[0];
    // 2.5 m from the water just behind the boat (anywhere along its last 1.5 m of wake)
    let best = 1e9;
    for (let k = 0; k <= 3; k++) { const z = b.z + 0.3 + k * 0.4, x = cx(z) + LANE[0]; const d = Math.hypot(player.x - x, player.z - z); if (d < best) best = d; }
    if (best > 2.5) { emit("far"); return; }
    bt.pushCd = 0.6; bt.pushes++;
    pushBoat(0, "you");
    emit("push");
  }
  function raceStep(dt) {
    const me = BT[0], pip = BT[1];
    // Pip's paddle: every 1.2-1.8 s (30 % slower in race 2 when you are behind at the halfway reeds)
    bt.pipPush -= dt;
    if (bt.pipPush <= 0 && pip.fin < 0) {
      bt.pipPush = rr(1.2, 1.8) / (bt.slower ? 0.7 : 1);
      pushBoat(1, "pip");
      if (!friend.busy) friend.trick("tailSplash");
    }
    if (bt.race === 2 && !bt.slower && pip.s >= RACE_LEN / 2 && me.s < pip.s) bt.slower = true;
    for (let i = 0; i < 2; i++) {
      const b = BT[i];
      if (b.fin >= 0) { b.boost = 0; drawBoats(); continue; }
      let v = 0.6 + b.boost;
      if (b.s > REED_S0 && b.s < REED_S1) v *= 0.5;
      // race 1: Pip wins by a bill whatever happens (a scripted catch-up, then your boat noses into a reed)
      if (bt.race === 1 && i === 1 && me.s > 18) v += clamp((me.s - pip.s + 0.5) * 1.3, 0, 4.5);
      if (bt.race === 1 && i === 0 && me.s > RACE_LEN - 1.2 && me.s > pip.s - 0.12) v = Math.min(v, 0.15);
      if (!b.eddy && b.s >= EDDY_S && b.s < EDDY_S + 1) { b.eddy = true; b.spin = true; b.boost = 0; emit("eddy", i ? "pip" : "you"); }
      if (b.spin) { v = 0; b.yaw += dt * 5.5; }
      b.s += v * dt;
      b.boost = Math.max(0, b.boost - 1.4 * dt);
      if (bt.race === 1 && i === 0 && pip.fin < 0) b.s = Math.min(b.s, RACE_LEN - 0.08);
      if (b.s >= RACE_LEN) { b.s = RACE_LEN; b.fin = bt.finN++; emit("finish", i ? "pip" : "you", b.fin); if (bt.endT < 0) bt.endT = 0; }
      boatPos(b, i);
    }
    drawBoats();
    if (bt.endT >= 0) {
      bt.endT += dt;
      if ((me.fin >= 0 && pip.fin >= 0) || bt.endT > 6) {
        const winner = me.fin === 0 ? "you" : "pip";
        bt.results.push(winner);
        bt.phase = "after"; bt.t = 0;
        emit("raceEnd", bt.race, winner);
        if (bt.race === 2) { const g = gen; ctx.after(2.2, () => { if (g === gen && bt.on) doneCb(bt, winner); }); }
      }
    }
  }

  // ---------------------------------------------------------------------------------- BALL
  const KEEPER = { z: GB.z, t: 0, dive: -1, wait: -1, z0: 0, zc: 0, side: 1 };
  const bl = {
    on: false, onDone: null, prompt: null, target: null, us: 0, them: 0, sinceGoal: 0, resetT: -1, cd: 0, kickCd: { rok: 0, tika: 0 },
    tripT: 0, tripped: false, aiT: 0, headers: 0, shots: 0, saves: 0, savesRun: 0, over: false,
    start(onDone) {
      bl.stop(); bl.on = true; bl.onDone = onDone || null;
      bl.us = bl.them = 0; bl.sinceGoal = 0; bl.resetT = -1; bl.cd = 0; bl.kickCd.rok = bl.kickCd.tika = 0; bl.tripT = 0; bl.tripped = false; bl.aiT = 0; bl.headers = bl.shots = bl.saves = bl.savesRun = 0; bl.over = false;
      ball.place(FIELD.x + 1.2, FIELD.z);
      KEEPER.z = GB.z; KEEPER.t = 0; endDive();
      friend.do("playBall", { ball });
    },
    stop() { bl.on = false; bl.prompt = null; bl.target = null; ball.hide(); endDive(); },
    state() { return { us: bl.us, them: bl.them, ball: { x: ball.x, y: ball.y, z: ball.z, vx: ball.vx, vz: ball.vz }, goalB: GB, goalA: GA, sinceGoal: Math.round(bl.sinceGoal), tripped: bl.tripped, shots: bl.shots, headers: bl.headers, saves: bl.saves, diving: KEEPER.dive >= 0, resetting: bl.resetT >= 0 }; },
    act(name) {
      if (!bl.on || bl.over) return false;
      if (name === "tailSlap") {
        platypus.tailSlap(); player.lock = Math.max(player.lock, 0.25);
        const g = gen; ctx.after(platypus.slapHitTime || 0.2, () => { if (g === gen && bl.on) slapShot(); });
        return true;
      }
      return false;
    },
    update(dt) { if (bl.on) ballStep(dt); },
  };
  function slapShot() {
    if (!ball.active || bl.resetT >= 0) return;
    const d = Math.hypot(ball.x - player.x, ball.z - player.z);
    if (d > 1.2 || ball.y - H(ball.x, ball.z) > 1.3) return;
    let a = player.yaw;
    const toGoal = Math.atan2(GB.x - ball.x, GB.z - ball.z), da = wrap(toGoal - a);
    a += clamp(da, -0.21, 0.21);                                       // 12 degrees of aim assist toward their goal
    ball.vx = Math.sin(a) * 7; ball.vz = Math.cos(a) * 7; ball.vy = 2.0; ball.y += 0.02; ball.last = "you";
    bl.shots++; snd.kick(1); vfx("footDust", ball.x, ball.y - 0.1, ball.z, 0.4);
    emit("shot");
  }
  const MEMB = ["rok", "tika"];
  function ballStep(dt) {
    bl.sinceGoal += dt;
    if (bl.cd > 0) bl.cd -= dt;
    for (const k of MEMB) if (bl.kickCd[k] > 0) bl.kickCd[k] -= dt;
    if (bl.resetT >= 0) { bl.resetT -= dt; if (bl.resetT < 0) { ball.place(FIELD.x + (bl.us > bl.them ? -1.2 : 1.2), FIELD.z); friend.do("playBall", { ball }); emit("kickoff"); } }
    // after 90 s without a goal the keeper "trips"
    if (!bl.tripped && bl.sinceGoal > 90) { endDive(); bl.tripped = true; bl.tripT = 9; const n = mem.nib; n.do("sit"); n.emote("scared"); emit("trip"); }
    if (bl.tripT > 0) { bl.tripT -= dt; if (bl.tripT <= 0) { bl.tripped = false; bl.sinceGoal = 45; } }
    if (!ball.active) { bl.target = null; return; }
    // ---- physics: gravity 9.8, bounce 0.55, rolling friction 1.2 /s
    ball.vy -= 9.8 * dt;
    const ox = ball.x, oz = ball.z;
    ball.x += ball.vx * dt; ball.y += ball.vy * dt; ball.z += ball.vz * dt;
    const g1 = H(ball.x, ball.z);
    if (ball.y - BALL_R < g1) {
      ball.y = g1 + BALL_R;
      if (ball.vy < -1.2) { ball.vy = -ball.vy * 0.55; sfx("ballBounce", Math.min(1, -ball.vy * 0.15)); } else ball.vy = 0;
    }
    if (ball.y - BALL_R < g1 + 0.02) { const f = Math.exp(-1.2 * dt); ball.vx *= f; ball.vz *= f; }
    // the side lines: bounce back in
    if (ball.z < FIELD.z0 && ball.vz < 0) { ball.z = FIELD.z0; ball.vz = -ball.vz * 0.6; }
    if (ball.z > FIELD.z1 && ball.vz > 0) { ball.z = FIELD.z1; ball.vz = -ball.vz * 0.6; }
    // the goal lines
    const inMouth = Math.abs(ball.z - GB.z) < MOUTH - 0.12 && ball.y < H(GB.x, GB.z) + 1.25;
    if (ox < GB.x && ball.x >= GB.x && bl.resetT < 0) {
      // a save only when Nib's body (standing or mid-dive) is where the ball crosses; never 3 in a row (kids must score)
      const nib = mem.nib, saved = !bl.tripped && inMouth && Math.abs(nib.z - ball.z) < (KEEPER.dive >= 0 ? 0.42 : 0.3) && Math.abs(nib.x - GB.x) < 1.1 && bl.savesRun < 2;
      if (saved) bl.savesRun++;
      if (inMouth && !saved) goal("us");
      else { ball.x = GB.x - 0.01; ball.vx = -Math.abs(ball.vx) * 0.6; if (saved) { bl.saves++; nib.emote("happy"); emit("save"); } }
    }
    const inMouthA = Math.abs(ball.z - GA.z) < MOUTH - 0.12 && ball.y < H(GA.x, GA.z) + 1.25;
    if (ox > GA.x && ball.x <= GA.x && bl.resetT < 0) {
      if (inMouthA && bl.them < 2) goal("them");
      else { ball.x = GA.x + 0.01; ball.vx = Math.abs(ball.vx) * 0.6; if (inMouthA) emit("block"); }
    }
    // trees, stumps, boulders and the goal posts: the ball bounces off
    for (let L = 0; L < 2; L++) {
      const list = L ? colliders : jungle.colliders;
      if (!list) continue;
      for (let i = 0; i < list.length; i++) {
        const c = list[i]; if (c.on === false) continue;
        const dx = ball.x - c.x, dz = ball.z - c.z, rr2 = (c.r || 0) + BALL_R;
        if (dx > rr2 || dx < -rr2 || dz > rr2 || dz < -rr2) continue;
        const d = Math.hypot(dx, dz);
        if (d >= rr2 || d < 1e-5) continue;
        const nx = dx / d, nz = dz / d;
        ball.x = c.x + nx * rr2; ball.z = c.z + nz * rr2;
        const vn = ball.vx * nx + ball.vz * nz;
        if (vn < 0) { ball.vx -= 1.6 * vn * nx; ball.vz -= 1.6 * vn * nz; if (vn < -1.5) sfx("ballBounce", Math.min(1, -vn * 0.12)); }
      }
    }
    if (ball.x > FIELD.x1 + 1.5 || ball.x < FIELD.x0 - 1.5) { ball.x = clamp(ball.x, FIELD.x0, FIELD.x1); ball.vx = -ball.vx * 0.5; }
    // ---- bodies: you, Rok, Tika, Nib push it; you kick it by running into it; a header in the air
    const pg = player.y;
    const dB = Math.hypot(ball.x - player.x, ball.z - player.z);
    if (dB < 0.57 && ball.y - pg < 0.75) {
      const nx = (ball.x - player.x) / (dB || 1), nz = (ball.z - player.z) / (dB || 1);
      ball.x = player.x + nx * 0.57; ball.z = player.z + nz * 0.57;
      if (!player.grounded && ball.y - H(ball.x, ball.z) > 0.45 && bl.cd <= 0) {
        ball.vy = Math.max(ball.vy, 0) + 2; ball.vx = Math.sin(player.yaw) * 4.5; ball.vz = Math.cos(player.yaw) * 4.5; bl.cd = 0.3; bl.headers++; ball.last = "you"; snd.kick(0.6); emit("header");
      } else if (player.speed > 0.6 && bl.cd <= 0) {
        const sp = player.speed + 1.5;
        ball.vx = Math.sin(player.yaw) * sp; ball.vz = Math.cos(player.yaw) * sp; ball.vy = Math.max(ball.vy, 0.5); bl.cd = 0.25; ball.last = "you"; snd.kick(sp / 7);
      } else { const vn = ball.vx * nx + ball.vz * nz; if (vn < 0) { ball.vx -= 1.5 * vn * nx; ball.vz -= 1.5 * vn * nz; } }
    } else if (!player.grounded && dB < 0.7 && ball.y - H(ball.x, ball.z) > 0.45 && Math.abs(ball.y - (pg + 0.45)) < 0.5 && bl.cd <= 0) {
      ball.vy = Math.max(ball.vy, 0) + 2; ball.vx = Math.sin(player.yaw) * 4.5; ball.vz = Math.cos(player.yaw) * 4.5; bl.cd = 0.3; bl.headers++; ball.last = "you"; snd.kick(0.6); emit("header");
    }
    for (const k of MEMB) {
      const m = mem[k]; if (!m.visible) continue;
      const d = Math.hypot(ball.x - m.x, ball.z - m.z);
      if (d < 0.55 && ball.y - H(ball.x, ball.z) < 0.6) {
        const nx = (ball.x - m.x) / (d || 1), nz = (ball.z - m.z) / (d || 1);
        ball.x = m.x + nx * 0.55; ball.z = m.z + nz * 0.55;
        if (bl.kickCd[k] <= 0 && bl.resetT < 0) {
          bl.kickCd[k] = rr(1.6, 2.4) + (bl.sinceGoal > 40 ? 1 : 0);   // they tire when the game drags on
          // they kick toward your goal; once they have 2 the kicks go wide (the other side is capped at 2)
          const wide = bl.them >= 2 || Math.random() < (bl.them >= 1 ? 0.55 : 0.35);
          const tz = GA.z + (wide ? (Math.random() < 0.5 ? -1 : 1) * rr(2.2, 3.5) : rr(-0.9, 0.9));
          const sp = rr(3.4, 5);
          ball.kick(GA.x - ball.x, tz - ball.z, sp, rr(0.6, 1.4)); ball.last = k;
        } else { const vn = ball.vx * nx + ball.vz * nz; if (vn < 0) { ball.vx -= 1.6 * vn * nx; ball.vz -= 1.6 * vn * nz; } }
      }
    }
    // ---- the AI: Rok chases, Tika marks the space between the ball and your goal; Nib keeps (late)
    bl.aiT -= dt;
    if (bl.aiT <= 0) {
      bl.aiT = bl.sinceGoal > 40 ? 0.9 : 0.6;   // a slow reaction: kids can get round them
      const rok = mem.rok, tika = mem.tika;
      if (bl.resetT >= 0) { rok.do("goto", { x: FIELD.x - 2.5, z: FIELD.z + 1.5, run: false }); tika.do("goto", { x: FIELD.x - 4, z: FIELD.z - 1.8, run: false }); }
      else {
        // Rok runs at the ball, approaching from your side (so he kicks it toward your goal)
        rok.do("goto", { x: ball.x + 0.45, z: ball.z + (ball.z > FIELD.z ? 0.1 : -0.1), run: true });
        const mx = lerp(ball.x, GA.x, 0.45), mz = lerp(ball.z, GA.z, 0.45);
        const tx = ball.x < FIELD.x - 1 ? ball.x + 0.4 : mx, tz = ball.x < FIELD.x - 1 ? ball.z : mz;
        tika.do("goto", { x: tx, z: tz, run: ball.x < FIELD.x });
      }
      const nib = mem.nib;
      if (!bl.tripped && KEEPER.dive < 0 && KEEPER.wait < 0) nib.do("goto", { x: GB.x - 0.55, z: KEEPER.z, yaw: -PI / 2, run: Math.abs(nib.z - KEEPER.z) > 0.8 });
    }
    // the keeper's late reaction: his idea of where the ball is lags 0.6 s behind
    KEEPER.z += (clamp(ball.z, GB.z - MOUTH + 0.3, GB.z + MOUTH - 0.3) - KEEPER.z) * Math.min(1, dt * 1.6);
    keeperDive(dt);
    // ---- draw (rolling)
    const dx = ball.x - ox, dz = ball.z - oz, dd = Math.hypot(dx, dz);
    if (dd > 1e-5) { spinAx.set(dz / dd, 0, -dx / dd); spinQ.setFromAxisAngle(spinAx, dd / BALL_R); ballMesh.quaternion.premultiply(spinQ); }
    ballMesh.position.set(ball.x, ball.y, ball.z);
    bl.target = ball;
  }
  // Nib dives LATE: a shot heading into the mouth -> he notices 0.35 s later, throws himself sideways (0.45 s, up to
  // 0.85 m, rolled onto his side), lies there a moment, then gets up. Far-side shots beat him; ones at him are saved.
  const DIVE_LAG = 0.35, DIVE_T = 0.45, DIVE_REACH = 0.85;
  function keeperDive(dt) {
    const nib = mem.nib;
    if (KEEPER.wait >= 0) {
      KEEPER.wait -= dt;
      if (KEEPER.wait < 0) { KEEPER.dive = 0; KEEPER.z0 = nib.z; nib.do("still"); sfx("tribeChirp", "call"); }
    } else if (KEEPER.dive < 0 && !bl.tripped && bl.resetT < 0 && ball.vx > 1.5 && ball.x < GB.x) {
      const eta = (GB.x - ball.x) / ball.vx, zc = ball.z + ball.vz * eta;
      if (eta < 0.75 && Math.abs(zc - GB.z) < MOUTH && Math.abs(zc - nib.z) > 0.22) {
        KEEPER.wait = DIVE_LAG; KEEPER.zc = clamp(zc, nib.z - DIVE_REACH, nib.z + DIVE_REACH); KEEPER.side = zc > nib.z ? 1 : -1;
      }
    }
    if (KEEPER.dive < 0) return;
    KEEPER.dive += dt;
    const t = KEEPER.dive, k = smooth(t / DIVE_T);
    const roll = t < DIVE_T + 0.6 ? Math.min(1, t / 0.18) : Math.max(0, 1 - (t - DIVE_T - 0.6) / 0.4);
    nib.place(GB.x - 0.55, lerp(KEEPER.z0, KEEPER.zc, k), -PI / 2);
    // facing -x, his right is -z: roll him onto the side he dives to
    nib.body.group.rotation.z = -KEEPER.side * 1.15 * roll;
    nib.body.group.position.y = 0.06 * roll;
    if (t >= DIVE_T + 1.0) endDive();
  }
  function endDive() {
    if (KEEPER.dive < 0 && KEEPER.wait < 0) return;
    KEEPER.dive = -1; KEEPER.wait = -1;
    const g = mem.nib.body.group; g.rotation.z = 0; g.position.y = 0;
  }
  function goal(side) {
    endDive();
    if (side === "us") { bl.us++; bl.savesRun = 0; } else bl.them++;
    bl.sinceGoal = 0; bl.resetT = 2.6;
    if (bl.tripped) { bl.tripped = false; bl.tripT = 0; }
    vfx("confetti", v2.set(side === "us" ? GB.x + 0.6 : GA.x - 0.6, H(GB.x, GB.z) + 1.4, side === "us" ? GB.z : GA.z), null, 26);
    snd.refWhistle(false);
    if (side === "us") { snd.goal(); sfx("tribeCheer", 0.9); tribe.village.wave(GB.x, GB.z); friend.emote("happy"); }
    else { sfx("tribeCheer", 0.5); mem.rok.emote("cheer"); }
    emit("goal", side, side === "us" ? bl.us : bl.them);
    if (bl.us >= 3) {
      bl.over = true; bl.resetT = -1;
      const g = gen; ctx.after(1.8, () => { if (g === gen && bl.on) { snd.refWhistle(true); ball.hide(); doneCb(bl, bl.us, bl.them); } });
    }
  }

  // ---------------------------------------------------------------------------------- HUNT
  const ht = {
    on: false, onDone: null, prompt: null, target: null, i: 0, phase: "", t: 0, glintT: 0, found: [false, false, false, false], searchT: 0,
    start(onDone) {
      ht.stop(); ht.on = true; ht.onDone = onDone || null;
      ht.i = 0; ht.found.fill(false); ht.searchT = 0; shells.visible = true;
      for (let i = 0; i < 4; i++) { shellOn[i] = true; const s = P.hunt[i]; setI(shells, i, s.x, GY(s.x, s.z) + 0.02, s.z, i * 1.7, 1.15); }
      beginDraw();
    },
    stop() { ht.on = false; ht.prompt = null; ht.target = null; ht.phase = ""; hideCard(0.3); },
    state() { return { i: ht.i, phase: ht.phase, found: ht.found.filter(Boolean).length, shell: ht.i < 4 ? P.hunt[ht.i] : null, wait: ht.i < 4 ? P.huntWait[ht.i] : null }; },
    act() { return false; },
    update(dt) {
      if (!ht.on) return;
      ht.t += dt;
      if (ht.phase === "draw") {
        if (ht.t > 2.8) beginLead();
        ht.target = friend;
      } else if (ht.phase === "lead" || ht.phase === "search") {
        const w = P.huntWait[ht.i];
        if (ht.phase === "lead" && Math.hypot(friend.x - w.x, friend.z - w.z) < 0.9) { ht.phase = "search"; friend.do("sit", { lookAt: player.group || null }); }
        ht.searchT += dt;
        const s = P.hunt[ht.i];
        ht.target = ht.searchT > 20 ? HTGT.set(s) : HTGT.set(friend);
        // the shell glints every 2 s within 4 m
        ht.glintT -= dt;
        const d = Math.hypot(player.x - s.x, player.z - s.z);
        if (ht.glintT <= 0 && d < 4) { ht.glintT = 2; vfx("sparkle", v2.set(s.x, GY(s.x, s.z) + 0.12, s.z), 0xfff2c8, 8); }
        if (d < 0.85) foundShell();
      }
    },
  };
  const HTGT = { x: 0, y: 0, z: 0, set(o) { this.x = o.x; this.z = o.z; this.y = GY(o.x, o.z); return this; } };
  function beginDraw() {
    ht.phase = "draw"; ht.t = 0;
    const yaw = friend.yaw, x = friend.x + Math.sin(yaw) * 0.95, z = friend.z + Math.cos(yaw) * 0.95;
    friend.do("idle");
    showCard(ht.i, x, z, yaw);
    snd.sandScribble();
    emit("clue", ht.i);
  }
  function beginLead() {
    ht.phase = "lead"; ht.t = 0; ht.searchT = 0;
    const w = P.huntWait[ht.i];
    friend.do("goto", { x: w.x, z: w.z, run: true });
    friend.emote("call");
  }
  function foundShell() {
    const i = ht.i;
    ht.found[i] = true; shellOn[i] = false; hideI(shells, i);
    const s = P.hunt[i];
    vfx("sparkle", v2.set(s.x, GY(s.x, s.z) + 0.2, s.z), 0xffd2c8, 16);
    snd.shellChime(i);
    friend.emote("happy");
    emit("found", i, ht.found.filter(Boolean).length);
    ht.i++;
    hideCard(0.8);
    if (ht.i >= 4) { ht.phase = "done"; ht.target = null; const g = gen; ctx.after(1.4, () => { if (g === gen && ht.on) doneCb(ht); }); return; }
    // Pip comes to you, then draws the next clue
    ht.phase = "come"; ht.t = 0;
    friend.do("goto", { x: player.x + 1.1, z: player.z + 0.6, run: true });
    const g = gen; ctx.after(1.6, () => { if (g === gen && ht.on && ht.phase === "come") beginDraw(); });
  }

  // ---------------------------------------------------------------------------------- DANCE
  const BPM = 96, BEAT = 60 / BPM, LEAD = 2.6, WIN_P = 0.08, WIN_G = 0.16;
  const NOTES = [];
  (function chart() {
    const rnd = mulberry(1414);
    let lastLane = -1;
    for (let p = 0; p < 12; p++) {
      const call = 2 + p * 2, resp = call + 1, beats = p < 4 ? [0, 2] : p < 8 ? [0, 1, 2] : [0, 2, 3];
      for (const b of beats) {
        let lane = Math.floor(rnd() * 4); if (lane === lastLane) lane = (lane + 1 + Math.floor(rnd() * 3)) % 4; lastLane = lane;
        if (p < 2) lane = b === 0 ? 0 : 1;
        NOTES.push({ beat: resp * 4 + b, pip: call * 4 + b, lane, id: -1, judged: false, pipDone: false, spawned: false, rate: 0 });
      }
    }
  })();
  const LAST_BEAT = NOTES[NOTES.length - 1].beat;
  const dn = {
    on: false, onDone: null, prompt: null, target: null, b0: 0, songB: 0, lastMB: -1, hits: 0, perfect: 0, misses: 0, first: 0, want: -1, laughT: 0, endT: -1,
    start(onDone) {
      dn.stop(); dn.on = true; dn.onDone = onDone || null;
      for (const n of NOTES) { n.id = -1; n.judged = false; n.pipDone = false; n.spawned = false; n.rate = 0; }
      dn.hits = dn.perfect = dn.misses = 0; dn.first = 0; dn.want = -1; dn.laughT = 0; dn.endT = -1;
      const mb = curBeat();
      dn.songB = mb; dn.lastMB = mb;
      dn.b0 = Math.ceil(mb / 4) * 4;                                       // the chart's bar 0 is the next bar line
      ctx.ui.beat.show(true); ctx.ui.beat.clear();
      // on touch the four buttons go left + right, clear of the stick in the bottom corner and of the note lane
      ctx.ui.setTricks(TRICK_LABELS, ctx.touch ? { layout: "scatter" } : undefined);
    },
    stop() { if (dn.on || dn.onDone) { ctx.ui.beat.clear(); ctx.ui.beat.show(false); ctx.ui.setTricks(null); } dn.on = false; dn.prompt = null; dn.target = null; },
    state() {
      let next = null;
      for (let i = dn.first; i < NOTES.length; i++) if (!NOTES[i].judged) { next = NOTES[i]; break; }
      return { songBeat: Math.round((dn.songB - dn.b0) * 100) / 100, hits: dn.hits, perfect: dn.perfect, misses: dn.misses, total: NOTES.length,
        judged: dn.hits + dn.misses, next: next ? { lane: next.lane, inBeats: Math.round((dn.b0 + next.beat - dn.songB) * 100) / 100, inSec: Math.round((dn.b0 + next.beat - dn.songB) * BEAT * 1000) / 1000 } : null, bpm: BPM };
    },
    act(name) {
      if (!dn.on) return false;
      if (name.length === 6 && name.charCodeAt(0) === 116 && name.charCodeAt(5) >= 49 && name.charCodeAt(5) <= 52) { press(name.charCodeAt(5) - 49); return true; }
      if (name === "jump" || name === "primary") { press(-1); return true; }
      return false;
    },
    update(dt) {
      if (!dn.on) return;
      // the beat: the music's clock while "tribe" plays; our own (never backwards) if it jumps
      const mb = curBeat();
      let b = dn.songB + dt / BEAT;
      if (ctx.music.state === "tribe" && Math.abs(mb - b) < 0.5) b = mb;
      dn.songB = Math.max(dn.songB, b);
      const sb = dn.songB - dn.b0;
      let want = -1;
      for (let i = dn.first; i < NOTES.length; i++) {
        const n = NOTES[i];
        if (!n.pipDone && sb >= n.pip) { n.pipDone = true; friend.trick(TRICKS[n.lane]); ctx.ui.flashTrick(n.lane, true); }
        if (n.judged) { if (i === dn.first) dn.first++; continue; }
        const ahead = n.beat - sb;
        if (!n.spawned && ahead <= LEAD) { n.spawned = true; n.id = ahead > 0.3 ? ctx.ui.beat.spawn(n.lane, ahead * BEAT) : -1; }
        if (-ahead * BEAT > WIN_G) { judge(n, 0); continue; }
        if (want < 0 && ahead < 1.6) want = n.lane;
        if (ahead > LEAD + 6) break;
      }
      if (want !== dn.want) { if (dn.want >= 0) ctx.ui.setTrickState(dn.want, { want: false }); if (want >= 0) ctx.ui.setTrickState(want, { want: true }); dn.want = want; }
      if (dn.laughT > 0) dn.laughT -= dt;
      if (dn.endT < 0 && sb > LAST_BEAT + 2 && dn.first >= NOTES.length) {
        dn.endT = 0;
        if (dn.want >= 0) ctx.ui.setTrickState(dn.want, { want: false });
        const res = { hits: dn.hits, perfect: dn.perfect, misses: dn.misses };
        ctx.ui.beat.clear(); ctx.ui.beat.show(false); ctx.ui.setTricks(null);
        doneCb(dn, res);
      }
    },
  };
  function curBeat() { const m = ctx.music; return m.beat() * (m.bpm ? BPM / m.bpm : 1); }
  function judge(n, rate) {
    n.judged = true; n.rate = rate;
    if (rate > 0) {
      dn.hits++; if (rate === 2) dn.perfect++;
      if (n.id >= 0) ctx.ui.beat.resolve(n.id, true);
      ctx.ui.flashTrick(n.lane, true);
      platypus.trick(TRICKS[n.lane]);
      snd.noteHit(rate);
      if (rate === 2) ctx.ui.call(TRICK_LABELS[n.lane].label.toUpperCase() + "!", "PERFECT", "perfect");
      emit("note", rate, dn.hits);
    } else {
      dn.misses++;
      if (n.id >= 0) ctx.ui.beat.resolve(n.id, false);
      snd.noteHit(0);
      // a miss only makes Pip giggle
      if (dn.laughT <= 0) { dn.laughT = 2.5; friend.emote("laugh"); }
      emit("miss", dn.misses);
    }
  }
  function press(lane) {
    const sb = dn.songB - dn.b0;
    let hit = null, hd = 0;
    for (let i = dn.first; i < NOTES.length; i++) {
      const n = NOTES[i];
      if (n.judged) continue;
      const d = (n.beat - sb) * BEAT;
      if (d > WIN_G * 1.6) break;
      if (d < -WIN_G) continue;
      if (lane < 0 || n.lane === lane) { hit = n; hd = Math.abs(d); break; }
    }
    if (!hit) return;
    if (lane < 0) judge(hit, hd <= WIN_G ? 1 : 0);
    else judge(hit, hd <= WIN_P ? 2 : hd <= WIN_G ? 1 : 0);
  }

  // ---------------------------------------------------------------------------------- SUNSET
  const ss = {
    on: false, onDone: null, prompt: null, target: null,
    start(onDone) { ss.stop(); ss.on = true; ss.onDone = onDone || null; },
    stop() { ss.on = false; ss.prompt = null; ss.target = null; },
    state() { return { seat: P.seat }; },
    act(name) { if (ss.on && (name === "interact" || name === "hold") && ss.prompt) { ss.prompt = null; doneCb(ss); return true; } return false; },
    update() { if (!ss.on) return; ss.target = P.seat; ss.prompt = near(P.seat.x, P.seat.z, 1.7) ? "Sit" : null; },
  };

  // =====================================================================================================
  const games = { breakfast: bf, boats: bt, ball: bl, hunt: ht, dance: dn, sunset: ss };
  let gen = 0;
  const day = {
    group, P, games, colliders, portalShapes, spill, ball, boatsMesh: boats, shells, card, items, snd, propsMesh: props,
    POOL, GA, GB, FIELD, RACE: { z0: RACE_Z0, len: RACE_LEN, eddy: EDDY_S, reeds: [REED_S0, REED_S1] }, NOTES, BEAT,
    onEvent: null,
    get active() { for (const k in games) if (games[k].on) return k; return null; },
    get prompt() { for (const k in games) if (games[k].on) return games[k].prompt; return null; },
    get target() { for (const k in games) if (games[k].on) return games[k].target; return null; },
    act(name) { for (const k in games) if (games[k].on) return games[k].act(name); return false; },
    update(dt) {
      clock += dt;
      updateItems(dt);
      for (const k in games) if (games[k].on) games[k].update(dt);
      if (cardK !== cardTo) { const d = cardTo - cardK, st = dt * cardRate; cardK = Math.abs(d) <= st ? cardTo : cardK + Math.sign(d) * st; cardMat.opacity = smooth(cardK) * 0.95; card.visible = cardK > 0.01; }
      for (let i = 0; i < 4; i++) if (shellOn[i]) { const s = P.hunt[i]; setI(shells, i, s.x, GY(s.x, s.z) + 0.02 + 0.01 * Math.sin(clock * 2 + i), s.z, i * 1.7 + Math.sin(clock * 0.7 + i) * 0.1, 1.15); }
    },
    // the shells and the boats show only in their games; the food only from breakfast on
    reset() {
      gen++;
      for (const k in games) games[k].stop();
      dn.onDone = null;
      resetItems();
      for (let i = 0; i < 4; i++) { shellOn[i] = false; hideI(shells, i); }
      hideI(boats, 0); hideI(boats, 1); boats.visible = false; shells.visible = false;
      ball.hide();
      card.visible = false; cardK = cardTo = 0; cardMat.opacity = 0;
      portalShapes.visible = false; spill.visible = false; spill.material.opacity = 0; feastLeaves.visible = false;
      if (portalShapes.parent) portalShapes.parent.remove(portalShapes);
      if (spill.parent) spill.parent.remove(spill);
    },
    // breakfast eaten: the plate shows the three things (for the eating cutscene), then they are gone
    eatAll() { for (const it of items) if (it.st === "plate") { it.st = "hidden"; drawItem(it); } },
    plate() { for (const k of KINDS) { const it = itemOf(k, 0); const kk = KINDS.indexOf(k); it.st = "plate"; it.x = P.fireLog.x - 0.32 + kk * 0.32; it.z = P.fireLog.z + (kk === 1 ? 0.12 : -0.05); it.y = P.fireLog.y + 0.355; it.yaw = kk * 1.3; drawItem(it); } },
    get carried() { return carried ? carried.kind : ""; },
    // every marker the current game wants (breakfast: all three sources), else just its one target
    get targets() { if (bf.on) return bf.targets; const t = day.target; one.length = 0; if (t) one.push(t); return one; },
    // the feast leaves: spots [{ x, z, yaw }] (up to 8) or null to hide them
    feastLeaves(spots) {
      if (!spots) { feastLeaves.visible = false; return; }
      for (let i = 0; i < LEAF_N; i++) { const s = spots[i]; if (s) setI(feastLeaves, i, s.x, H(s.x, s.z) + 0.01, s.z, s.yaw || 0, 1); else hideI(feastLeaves, i); }
      feastLeaves.visible = true;
    },
  };
  const one = [];
  day.reset();
  return day;
}
