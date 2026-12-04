// arena-pieces.js - the built pieces of the arena map in the 3D world (ARENA.md A11.4).
// One InstancedMesh per type (capacity = the type's cap), all sharing ONE vertex-coloured material, except the lava
// strip and the speed pad (their own animated materials) and the flag cloth (instance-tinted). No per-frame
// allocation; spinners, movers, flags, pop-ins and the two animated materials only touch matrices and uniforms.
//
//   const pieces = createArenaPieces(ctx, { now })        ctx: { THREE, renderer?, fx?, audio? } (ctx of a level)
//   pieces.group; pieces.setAll(records); pieces.add(rec); pieces.remove(id, poof)
//   pieces.heightAt(x, z) -> top of the highest standable piece there, -1000 where none (0.5 m grid + movers)
//   pieces.colliders -> [{ x, z, r, on }] (trunks, bushes, bell, spinner posts; ONE array, refilled on change)
//   pieces.effectAt(x, y, z) -> FX_* (+ pieces.lastId)      pieces.spinnerHit(x, y, z, out) -> bool (out.kx, kz)
//   pieces.carryAt(x, z, out) -> bool (out.dx, dy, dz this frame)
//   pieces.ghost(type, x, y, z, r, ok); pieces.hideGhost(); pieces.pick(x, z, maxDist, y) -> id | null
//   pieces.highlight(id | null); pieces.update(dt, time); pieces.stats -> { count, calls, tris }
//   pieces.footprintTop(type, x, z, r) -> the highest piece top under a footprint (stacking a new piece)
//   pieces.icons(renderer?) -> [a 96 px canvas per type] (rendered ONCE, lazily; null entries without a renderer)
//   pieces.play(dt, player, hooks) -> applies jump / speed / lava / spinner / flag / tall grass to the player
//   pieces.flagColor(id, hex); pieces.ring(id) (the bell swings)
import { TYPES, TYPE_COUNT, FX_NONE, FX_JUMP, FX_SPEED, FX_LAVA, FX_FLAG, FX_BELL, FX_HOOP, FX_TALLGRASS } from "./arena-data.js";
export { FX_NONE, FX_JUMP, FX_SPEED, FX_LAVA, FX_FLAG, FX_BELL, FX_HOOP, FX_TALLGRASS };

const GRID_N = 168, GRID_C = 0.5, GRID_O = -42;    // 84 m square, 0.5 m cells
const NONE = -1000;
const R45 = Math.PI / 4;
const SPIN_W = 1.2, MOVE_A = 2, MOVE_P = 4;
const SKIRT = 0.45;                                  // ground pieces reach down into the gaps between cushions
const POP_T = 0.28;

function hash01(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 100000) / 100000;
}
function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }

// ---------------------------------------------------------------------------------------------------------------
// geometry kit: parts -> one non-indexed BufferGeometry with position / normal / color / uv
function makeKit(THREE) {
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s3 = new THREE.Vector3();
  const nm = new THREE.Matrix3();
  const cA = new THREE.Color(), cB = new THREE.Color();
  // o: { x, y, z, rx, ry, rz, sx, sy, sz, c (hex), top (hex for up faces), grad: [hexLow, hexHigh, y0, y1], flat, jit, seed }
  function part(geo, o) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    geo.dispose();
    if (!g.attributes.uv) g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    const pos = g.attributes.position;
    if (o.jit) {
      const r = o.jit;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        const h = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719 + (o.seed || 0)) * 43758.5453;
        const f = (h - Math.floor(h)) - 0.5;
        const k = 1 + f * r;
        pos.setXYZ(i, x * k, y * (1 + f * r * 0.6), z * k);
      }
    }
    e.set(o.rx || 0, o.ry || 0, o.rz || 0);
    q.setFromEuler(e);
    v.set(o.x || 0, o.y || 0, o.z || 0);
    s3.set(o.sx || 1, o.sy || 1, o.sz || 1);
    m4.compose(v, q, s3);
    g.applyMatrix4(m4);
    if (o.flat || o.jit) g.computeVertexNormals();          // non-indexed -> faceted normals (stylised rocks / leaves)
    const nrm = g.attributes.normal;
    const col = new Float32Array(pos.count * 3);
    cA.set(o.c === undefined ? 0xffffff : o.c);
    for (let i = 0; i < pos.count; i++) {
      let c = cA;
      if (o.grad) {
        const t = Math.min(1, Math.max(0, (pos.getY(i) - o.grad[2]) / (o.grad[3] - o.grad[2])));
        cB.set(o.grad[0]).lerp(cA.clone().set(o.grad[1]), t); c = cB;
      } else if (o.top !== undefined && nrm.getY(i) > 0.6) { cB.set(o.top); c = cB; }
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    return g;
  }
  function merge(parts) {
    let n = 0;
    for (const p of parts) n += p.attributes.position.count;
    const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3), U = new Float32Array(n * 2);
    let o = 0;
    for (const p of parts) {
      const c = p.attributes.position.count;
      P.set(p.attributes.position.array, o * 3); N.set(p.attributes.normal.array, o * 3);
      C.set(p.attributes.color.array, o * 3); U.set(p.attributes.uv.array, o * 2);
      o += c; p.dispose();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(P, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(N, 3));
    g.setAttribute("color", new THREE.BufferAttribute(C, 3));
    g.setAttribute("uv", new THREE.BufferAttribute(U, 2));
    g.computeBoundingSphere();
    return g;
  }
  return { part, merge };
}

// a ramp wedge 2 x 1 x 2 rising toward +Z (8 triangles)
function wedge(THREE, w, h, d) {
  const x = w / 2, z = d / 2;
  const A = [-x, 0, -z], B = [x, 0, -z], C = [x, 0, z], D = [-x, 0, z], E = [x, h, z], F = [-x, h, z];
  const tris = [A, C, B, A, D, C, /* slope */ A, B, E, A, E, F, /* back */ D, E, C, D, F, E, /* sides */ B, C, E, A, F, D];
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(tris.flat()), 3));
  g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------------------------------------------------------
// the looks, one builder per type: returns { geo, cloth? } (cloth = a second, instance-tinted layer)
function buildTypes(THREE) {
  const { part, merge } = makeKit(THREE);
  const G = THREE;
  const out = [];
  const R = rng(7);
  // 0 grass
  out.push({ geo: merge([
    part(new G.BoxGeometry(2, 0.2 + SKIRT, 2), { y: (0.2 - SKIRT) / 2, c: 0x3e8f2b, top: 0x6cc24a }),
    ...[[-0.55, -0.5], [0.4, -0.6], [0.65, 0.35], [-0.3, 0.55], [0.05, 0.05], [-0.7, 0.2]].map(([x, z], i) =>
      part(new G.ConeGeometry(0.11, 0.3, 4, 1, true), { x, z, y: 0.33, ry: i, rz: (i % 2 ? 0.25 : -0.2), c: 0x57b03d, flat: true })),
  ]) });
  // 1 tall grass
  const blades = [];
  for (let i = 0; i < 22; i++) {
    const x = (R() - 0.5) * 1.8, z = (R() - 0.5) * 1.8, h = 0.7 + R() * 0.35;
    blades.push(part(new G.ConeGeometry(0.1, h, 3, 1, true), { x, z, y: 0.08 + h / 2, ry: R() * 6, rx: (R() - 0.5) * 0.35, rz: (R() - 0.5) * 0.35, c: 0x7fd65a, grad: [0x2f7a22, 0x8fdc62, 0.05, 0.95] }));
  }
  out.push({ geo: merge([part(new G.BoxGeometry(2, 0.1 + SKIRT, 2), { y: (0.1 - SKIRT) / 2, c: 0x3e8f2b, top: 0x4f9e36 }), ...blades]) });
  // 2 flowers
  const fl = [part(new G.BoxGeometry(1.5, 0.08 + SKIRT, 1.5), { y: (0.08 - SKIRT) / 2, c: 0x3e8f2b, top: 0x66bb48 })];
  const petal = [0xff7eb6, 0xffd84a, 0xffffff, 0xb07cff, 0xff5a5a];
  [[-0.4, -0.35], [0.38, -0.3], [0.05, 0.1], [-0.35, 0.42], [0.42, 0.4]].forEach(([x, z], i) => {
    fl.push(part(new G.ConeGeometry(0.035, 0.22, 4, 1, true), { x, z, y: 0.19, c: 0x3f9a2e }));
    fl.push(part(new G.OctahedronGeometry(0.1, 0), { x, z, y: 0.32, sy: 0.6, ry: i, c: petal[i] }));
  });
  out.push({ geo: merge(fl) });
  // 3 bush
  const bu = [];
  [[0, 0.45, 0, 0.55], [0.35, 0.38, 0.2, 0.42], [-0.35, 0.36, 0.15, 0.42], [0.1, 0.35, -0.38, 0.42], [-0.15, 0.62, -0.05, 0.36], [0.25, 0.3, -0.15, 0.35]].forEach(([x, y, z, r], i) => {
    bu.push(part(new G.IcosahedronGeometry(r, 0), { x, y, z, ry: i, c: [0x4f9d3a, 0x5aa845, 0x468c33][i % 3], jit: 0.18, seed: i }));
  });
  out.push({ geo: merge(bu) });
  // 4 oak
  const ok = [part(new G.CylinderGeometry(0.24, 0.36, 2.9, 7, 1, true), { y: 1.35, c: 0x6b4a2b, flat: true })];
  [[0, 3.6, 0, 1.45, 1], [0.95, 3.1, 0.4, 1.0, 1], [-0.9, 3.25, -0.3, 1.05, 0], [0.2, 3.0, -1.0, 0.9, 0], [-0.3, 3.0, 1.0, 0.9, 0], [0.1, 4.35, 0.1, 0.8, 0]].forEach(([x, y, z, r, d], i) => {
    ok.push(part(new G.IcosahedronGeometry(r, d), { x, y, z, ry: i * 1.3, c: [0x4f9d3a, 0x5aa845, 0x468c33][i % 3], jit: 0.16, seed: 10 + i }));
  });
  out.push({ geo: merge(ok) });
  // 5 pine
  const pn = [part(new G.CylinderGeometry(0.16, 0.3, 1.6, 6, 1, true), { y: 0.7, c: 0x5c3d22, flat: true })];
  [[1.6, 1.9, 1.35], [1.3, 1.7, 2.45], [1.0, 1.5, 3.5], [0.65, 1.4, 4.45]].forEach(([r, h, y], i) => {
    pn.push(part(new G.ConeGeometry(r, h, 11, 1, false), { y: y + h / 2 - 0.25, ry: i * 0.5, c: 0x2f6b3a, grad: [0x234f2b, 0x3f8448, y - 0.3, y + h], flat: true }));
  });
  out.push({ geo: merge(pn) });
  // 6 stone
  out.push({ geo: merge([part(new G.DodecahedronGeometry(0.5, 0), { y: 0.2, sx: 0.95, sy: 0.75, sz: 0.95, c: 0x9a9a95, top: 0xaaa9a3, jit: 0.22, seed: 3 })]) });
  // 7 boulder
  out.push({ geo: merge([
    part(new G.IcosahedronGeometry(1, 1), { y: 0.65, sx: 1.12, sy: 0.95, sz: 1.08, c: 0x7d7b75, grad: [0x6c6a64, 0x9a9a95, -0.2, 1.6], jit: 0.2, seed: 5 }),
    part(new G.DodecahedronGeometry(0.4, 0), { x: 0.95, y: 0.1, z: 0.55, c: 0x8d8b85, jit: 0.25, seed: 6 }),
  ]) });
  // 8 stone wall
  out.push({ geo: merge([
    part(new G.BoxGeometry(3, 1.05 + SKIRT, 0.6), { y: (1.05 - SKIRT) / 2, c: 0x9a9a95, top: 0xaeaca6 }),
    part(new G.BoxGeometry(3.12, 0.15, 0.72), { y: 1.125, c: 0xb4b2ab, top: 0xc2c0b9 }),
    part(new G.BoxGeometry(3.02, 0.035, 0.62), { y: 0.38, c: 0x6a6862 }),
    part(new G.BoxGeometry(3.02, 0.035, 0.62), { y: 0.74, c: 0x6a6862 }),
  ]) });
  // 9 stone path
  out.push({ geo: merge([
    part(new G.BoxGeometry(2, 0.05 + SKIRT, 2), { y: (0.05 - SKIRT) / 2, c: 0x8f8a80, top: 0xc4bfb3 }),
    part(new G.BoxGeometry(2.01, 0.012, 0.05), { y: 0.052, c: 0x7d786e }),
  ]) });
  // 10 cushion block
  out.push({ geo: merge([
    part(new G.BoxGeometry(1, 1, 1), { y: 0.5, c: 0xf1ede5, top: 0xfbf9f4 }),
    part(new G.BoxGeometry(1.04, 0.05, 1.04), { y: 0.5, c: 0xe0d9cc }),
    part(new G.OctahedronGeometry(0.06, 0), { y: 1.0, sy: 0.4, c: 0xe8e2d6 }),
    part(new G.BoxGeometry(0.94, SKIRT, 0.94), { y: -SKIRT / 2, c: 0xe6e0d4 }),
  ]) });
  // 11 plank
  out.push({ geo: merge([part(new G.BoxGeometry(3, 0.3, 1), { y: 0.15, c: 0x9a6a3a, top: 0xc08a52 })]) });
  // 12 pillar
  out.push({ geo: merge([part(new G.CylinderGeometry(0.5, 0.5, 2, 10, 1, false), { y: 1, c: 0xebe6dc, top: 0xfbf9f4 })]) });
  // 13 ramp
  out.push({ geo: merge([part(wedge(THREE, 2, 1, 2), { c: 0xe2ddd2, top: 0xf6f3ec })]) });
  // 14 jump pad
  out.push({ geo: merge([
    part(new G.CylinderGeometry(0.8, 0.8, 0.15, 12, 1, false), { y: 0.075, c: 0xffffff, top: 0xff6fae }),
    part(new G.CylinderGeometry(0.35, 0.35, 0.02, 6, 1, true), { y: 0.16, c: 0xffd0e6 }),
  ]) });
  // 15 speed pad (own material; uv on the top face carries the arrows)
  out.push({ geo: merge([part(new G.BoxGeometry(1.5, 0.05, 2), { y: 0.025, c: 0xffffff })]), mat: "speed" });
  // 16 spinner (the whole piece turns: the post is round, so only the bar visibly sweeps)
  out.push({ geo: merge([
    part(new G.CylinderGeometry(0.2, 0.26, 0.6, 6, 1, false), { y: 0.3, c: 0xff5a5a, top: 0xffffff }),
    part(new G.BoxGeometry(3, 0.14, 0.18), { y: 0.45, c: 0xffcc33 }),
    part(new G.BoxGeometry(0.2, 0.18, 0.22), { x: 1.45, y: 0.45, c: 0xff5a5a }),
    part(new G.BoxGeometry(0.2, 0.18, 0.22), { x: -1.45, y: 0.45, c: 0xff5a5a }),
  ]) });
  // 17 lava (own material)
  out.push({ geo: merge([part(new G.PlaneGeometry(2, 2, 2, 2), { rx: -Math.PI / 2, y: 0.03, c: 0xffffff })]), mat: "lava" });
  // 18 moving platform
  out.push({ geo: merge([
    part(new G.BoxGeometry(2, 0.3, 2), { y: 0.15, c: 0xffc93a, top: 0xa98bff }),
  ]) });
  // 19 checkpoint flag: pole (+ base, + knob); the cloth is its own tinted layer
  out.push({ geo: merge([
    part(new G.CylinderGeometry(0.28, 0.33, 0.1, 8, 1, false), { y: 0.05, c: 0xe8e2d6, top: 0xfbf9f4 }),
    part(new G.CylinderGeometry(0.035, 0.045, 1.6, 6, 1, true), { y: 0.85, c: 0xffffff }),
    part(new G.OctahedronGeometry(0.07, 0), { y: 1.68, c: 0xffd84a }),
  ]), cloth: merge([
    part(new G.PlaneGeometry(0.62, 0.4, 4, 2), { x: 0.33, y: 1.4, c: 0xffffff }),
    part(new G.PlaneGeometry(0.62, 0.4, 4, 2), { x: 0.33, y: 1.4, ry: Math.PI, c: 0xffffff }),
  ]) });
  // 20 finish bell
  const bellPts = [];
  [[0.02, 0], [0.26, 0.02], [0.24, 0.08], [0.17, 0.2], [0.15, 0.36], [0.1, 0.44], [0.02, 0.46]].forEach(([x, y]) => bellPts.push(new G.Vector2(x, y)));
  out.push({ geo: merge([
    part(new G.BoxGeometry(0.6, 0.1, 0.6), { y: 0.05, c: 0xe8e2d6, top: 0xfbf9f4 }),
    part(new G.BoxGeometry(0.12, 1.75, 0.12), { y: 0.95, c: 0xffffff }),
    part(new G.BoxGeometry(0.5, 0.08, 0.1), { x: 0.2, y: 1.78, c: 0xffffff }),
    part(new G.LatheGeometry(bellPts, 10), { x: 0.36, y: 1.28, c: 0xd4a73a, flat: true }),
    part(new G.OctahedronGeometry(0.05, 0), { x: 0.36, y: 1.27, c: 0x8a6a20 }),
  ]) });
  // 21 hoop (upright ring, its hole faces +Z)
  const hoop = part(new G.TorusGeometry(1.2, 0.08, 6, 16), { y: 1.35, c: 0xff8a3d });
  { // stripes by angle
    const p = hoop.attributes.position, c = hoop.attributes.color;
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getY(i) - 1.35, p.getX(i));
      const k = (Math.floor((a + Math.PI) / (Math.PI / 4)) % 2) === 0;
      c.setXYZ(i, 1, k ? 0.54 : 0.85, k ? 0.24 : 0.3);
    }
  }
  out.push({ geo: merge([hoop]) });
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
export function createArenaPieces(ctx, data) {
  const THREE = ctx.THREE;
  const clock = (data && data.now) || (() => Date.now());
  const group = new THREE.Group();
  group.name = "arenaPieces";
  const looks = buildTypes(THREE);

  // materials
  const atlas = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.0 });
  atlas.name = "arenaPiecesAtlas";
  const clothMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide });
  const lavaU = { uT: { value: 0 } };
  const lavaMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  lavaMat.onBeforeCompile = (sh) => {
    sh.uniforms.uT = lavaU.uT;
    sh.vertexShader = "varying vec2 vLavaP;\n" + sh.vertexShader.replace("#include <project_vertex>", [
      "#include <project_vertex>",
      "vec4 lavaW = vec4(transformed, 1.0);",
      "#ifdef USE_INSTANCING",
      "lavaW = instanceMatrix * lavaW;",
      "#endif",
      "vLavaP = (modelMatrix * lavaW).xz;",
    ].join("\n"));
    sh.fragmentShader = "uniform float uT;\nvarying vec2 vLavaP;\n" +
      "float lh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }\n" +
      "float ln(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);\n" +
      "  return mix(mix(lh(i), lh(i + vec2(1.0, 0.0)), f.x), mix(lh(i + vec2(0.0, 1.0)), lh(i + vec2(1.0, 1.0)), f.x), f.y); }\n" +
      sh.fragmentShader.replace("vec4 diffuseColor = vec4( diffuse, opacity );", [
        "vec2 lp = vLavaP * 1.3;",
        "float n = ln(lp + vec2(uT * 0.35, uT * 0.2)) * 0.6 + ln(lp * 2.3 - vec2(uT * 0.5, -uT * 0.3)) * 0.4;",
        "float k = smoothstep(0.35, 0.75, n);",
        "vec3 lc = mix(vec3(1.0, 0.25, 0.02), vec3(1.0, 0.86, 0.3), k);",
        "lc = mix(lc, vec3(0.55, 0.08, 0.02), smoothstep(0.3, 0.12, n) * 0.6);",
        "vec4 diffuseColor = vec4( lc, opacity );",
      ].join("\n"));
  };
  lavaMat.customProgramCacheKey = () => "arenaLava1";
  const speedTex = (() => {
    if (typeof document === "undefined" && typeof OffscreenCanvas === "undefined") return null;
    const cv = typeof document !== "undefined" ? document.createElement("canvas") : new OffscreenCanvas(64, 64);
    cv.width = 64; cv.height = 64;
    const g = cv.getContext("2d");
    if (!g) return null;
    g.fillStyle = "#3ec1d3"; g.fillRect(0, 0, 64, 64);
    g.fillStyle = "#e9fbff";
    for (const y0 of [6, 38]) { g.beginPath(); g.moveTo(10, y0 + 20); g.lineTo(32, y0); g.lineTo(54, y0 + 20); g.lineTo(54, y0 + 28); g.lineTo(32, y0 + 10); g.lineTo(10, y0 + 28); g.closePath(); g.fill(); }
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1, 1.5);
    if ("colorSpace" in t) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const speedMat = new THREE.MeshBasicMaterial({ color: speedTex ? 0xffffff : 0x3ec1d3, map: speedTex });

  // per-type instanced layers
  const T = [];
  let tris = 0;
  for (let i = 0; i < TYPE_COUNT; i++) {
    const t = TYPES[i], L = looks[i];
    const mat = L.mat === "lava" ? lavaMat : L.mat === "speed" ? speedMat : atlas;
    const mk = (geo, m) => {
      const im = new THREE.InstancedMesh(geo, m, t.cap);
      im.count = 0; im.visible = false; im.frustumCulled = false;
      im.castShadow = !!t.shadow; im.receiveShadow = L.mat !== "lava" && L.mat !== "speed";
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.name = "piece_" + t.id;
      group.add(im);
      return im;
    };
    const mesh = mk(L.geo, mat);
    let cloth = null;
    if (L.cloth) {
      cloth = mk(L.cloth, clothMat); cloth.castShadow = false;
      const c = new THREE.Color(0xff5a5a);
      for (let k = 0; k < t.cap; k++) cloth.setColorAt(k, c);
    }
    const triOne = L.geo.attributes.position.count / 3 + (L.cloth ? L.cloth.attributes.position.count / 3 : 0);
    T.push({ t, mesh, cloth, geo: L.geo, triOne, ids: [], recs: [] });
    tris += 0;
  }

  // ---- instance bookkeeping ----
  const byId = new Map();       // id -> { rec, type, slot, x, y, z, yaw, h (phase), pop }
  const m4 = new THREE.Matrix4(), qq = new THREE.Quaternion(), pv = new THREE.Vector3(), sv = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const spinners = [], movers = [], flags = [], bells = [], fxList = [], pops = [];
  const colliders = [];
  const colPool = [];

  function writeMatrix(e, extraYaw, ox, oy, oz, scale) {
    const L = T[e.type];
    qq.setFromAxisAngle(up, e.yaw + (extraYaw || 0));
    pv.set(e.x + (ox || 0), e.y + (oy || 0), e.z + (oz || 0));
    const s = scale === undefined ? 1 : scale;
    sv.set(s, s, s);
    m4.compose(pv, qq, sv);
    L.mesh.setMatrixAt(e.slot, m4);
    L.mesh.instanceMatrix.needsUpdate = true;
    if (L.cloth) { L.cloth.setMatrixAt(e.slot, m4); L.cloth.instanceMatrix.needsUpdate = true; }
  }
  function entryOf(rec) {
    const type = rec[1];
    const e = { rec, id: rec[0], type, slot: -1, x: rec[2] / 10, y: rec[3] / 10, z: rec[4] / 10, yaw: rec[5] * R45, h: hash01(rec[0]),
      cx: 0, cz: 0, px: 0, pz: 0, dx: 0, dz: 0, swing: 0, pop: 0, ang: rec[5] * R45, cos: 1, sin: 0 };
    e.cx = e.x; e.cz = e.z; e.px = e.x; e.pz = e.z;
    e.cos = Math.cos(e.yaw); e.sin = Math.sin(e.yaw);
    return e;
  }

  // ---- the heightfield ----
  const hf = new Float32Array(GRID_N * GRID_N).fill(NONE);
  const standers = [];          // static standable entries
  // local coordinates of a world point in a piece's frame (yaw toward +X)
  function local(e, x, z, out) {
    const dx = x - e.cx, dz = z - e.cz;
    out.lx = dx * e.cos - dz * e.sin;
    out.lz = dx * e.sin + dz * e.cos;
    return out;
  }
  const lo = { lx: 0, lz: 0 };
  function covers(e, x, z, pad) {
    const t = TYPES[e.type];
    const p = pad || 0;
    if (t.rad > 0 && t.id !== "spinner") { const dx = x - e.cx, dz = z - e.cz; return dx * dx + dz * dz <= (t.rad + p) * (t.rad + p); }
    local(e, x, z, lo);
    return Math.abs(lo.lx) <= t.w / 2 + p && Math.abs(lo.lz) <= t.d / 2 + p;
  }
  function topAt(e, x, z) {
    const t = TYPES[e.type];
    if (t.id === "boulder") { const dx = x - e.cx, dz = z - e.cz; if (dx * dx + dz * dz > 1.0) return NONE; return e.y + t.stand; }
    if (!covers(e, x, z)) return NONE;
    if (t.slope) { local(e, x, z, lo); return e.y + t.stand * Math.min(1, Math.max(0, (lo.lz + t.d / 2) / t.d)); }
    return e.y + t.stand;
  }
  function refreshCells(e) {
    const t = TYPES[e.type];
    const r = t.rad > 0 ? t.rad : Math.hypot(t.w, t.d) / 2;
    const i0 = Math.max(0, Math.floor((e.x - r - GRID_O) / GRID_C)), i1 = Math.min(GRID_N - 1, Math.floor((e.x + r - GRID_O) / GRID_C));
    const j0 = Math.max(0, Math.floor((e.z - r - GRID_O) / GRID_C)), j1 = Math.min(GRID_N - 1, Math.floor((e.z + r - GRID_O) / GRID_C));
    for (let j = j0; j <= j1; j++) {
      const z = GRID_O + (j + 0.5) * GRID_C;
      for (let i = i0; i <= i1; i++) {
        const x = GRID_O + (i + 0.5) * GRID_C;
        let h = NONE;
        for (let k = 0; k < standers.length; k++) { const v = topAt(standers[k], x, z); if (v > h) h = v; }
        hf[j * GRID_N + i] = h;
      }
    }
  }
  function heightAt(x, z) {
    let h = NONE;
    const i = Math.floor((x - GRID_O) / GRID_C), j = Math.floor((z - GRID_O) / GRID_C);
    if (i >= 0 && j >= 0 && i < GRID_N && j < GRID_N) h = hf[j * GRID_N + i];
    for (let k = 0; k < movers.length; k++) {
      const e = movers[k];
      if (covers(e, x, z)) { const v = e.y + 0.3; if (v > h) h = v; }
    }
    return h;
  }
  // the highest top under a footprint (a new piece stacks on it); cushions are not counted (0 = the ground)
  const fe = { cx: 0, cz: 0, cos: 1, sin: 0, type: 0, x: 0, z: 0, y: 0 };
  function footprintTop(type, x, z, r) {
    const t = TYPES[type];
    fe.type = type; fe.cx = fe.x = x; fe.cz = fe.z = z; const yaw = (r | 0) * R45; fe.cos = Math.cos(yaw); fe.sin = Math.sin(yaw);
    const rad = t.rad > 0 ? Math.min(t.rad, 1.2) : Math.hypot(t.w, t.d) / 2;
    let best = 0;
    for (let k = 0; k < standers.length; k++) {
      const e = standers[k];
      const st = TYPES[e.type];
      const er = st.rad > 0 ? st.rad : Math.hypot(st.w, st.d) / 2;
      if (Math.hypot(e.x - x, e.z - z) > er + rad) continue;
      // sample the new footprint on a small grid against this piece
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
        const lx = a * Math.min(t.w, 2.4) * 0.42, lz = b * Math.min(t.d, 2.4) * 0.42;
        const wx = x + lx * fe.cos + lz * fe.sin, wz = z - lx * fe.sin + lz * fe.cos;
        const v = topAt(e, wx, wz);
        if (v > best) best = v;
      }
    }
    for (let k = 0; k < movers.length; k++) { const e = movers[k]; if (Math.hypot(e.x - x, e.z - z) < 1.6) best = Math.max(best, e.y + 0.3); }
    return best;
  }

  function rebuildColliders() {
    colliders.length = 0;
    let n = 0;
    for (const e of byId.values()) {
      const t = TYPES[e.type];
      if (!(t.col > 0)) continue;
      let c = colPool[n];
      if (!c) { c = { x: 0, z: 0, r: 0, on: true, id: "", y0: 0, y1: 0 }; colPool[n] = c; }
      n++;
      c.x = e.x; c.z = e.z; c.r = t.col; c.on = e.y < 1.2; c.id = e.id; c.y0 = e.y; c.y1 = e.y + t.h;
      if (t.id === "bell") { c.x = e.x + 0.12 * e.cos; c.z = e.z - 0.12 * e.sin; }
      colliders.push(c);
    }
  }
  function listRemove(list, e) { const i = list.indexOf(e); if (i >= 0) list.splice(i, 1); }

  function add(rec, popIn) {
    if (!rec || rec[1] < 0 || !TYPES[rec[1]]) return false;
    if (byId.has(rec[0])) remove(rec[0], false);
    const e = entryOf(rec);
    const L = T[e.type];
    if (L.ids.length >= L.t.cap) return false;
    e.slot = L.ids.length;
    L.ids.push(e.id); L.recs.push(e);
    L.mesh.count = L.ids.length; L.mesh.visible = true;
    if (L.cloth) { L.cloth.count = L.mesh.count; L.cloth.visible = true; }
    byId.set(e.id, e);
    const t = L.t;
    if (t.id === "spinner") spinners.push(e);
    if (t.mover) movers.push(e);
    if (t.id === "flag") flags.push(e);
    if (t.id === "bell") bells.push(e);
    if (t.fx) fxList.push(e);
    if (t.stand > 0 && !t.mover) { standers.push(e); refreshCells(e); }
    if (popIn) { e.pop = POP_T; pops.push(e); writeMatrix(e, 0, 0, 0, 0, 0.2); } else writeMatrix(e, 0, 0, 0, 0, 1);
    if (L.cloth) { L.cloth.setColorAt(e.slot, tint.set(0xff5a5a)); L.cloth.instanceColor.needsUpdate = true; }
    if (t.col > 0) rebuildColliders();
    return true;
  }
  const tint = new THREE.Color();
  function remove(id, poof) {
    const e = byId.get(id);
    if (!e) return false;
    const L = T[e.type];
    const last = L.recs.length - 1;
    if (e.slot !== last) {
      const m = L.recs[last];
      L.recs[e.slot] = m; L.ids[e.slot] = m.id; m.slot = e.slot;
      L.mesh.getMatrixAt(last, m4); L.mesh.setMatrixAt(e.slot, m4);
      if (L.cloth) {
        L.cloth.getMatrixAt(last, m4); L.cloth.setMatrixAt(e.slot, m4);
        L.cloth.getColorAt(last, tint); L.cloth.setColorAt(e.slot, tint); L.cloth.instanceColor.needsUpdate = true;
        L.cloth.instanceMatrix.needsUpdate = true;
      }
    }
    L.recs.pop(); L.ids.pop();
    L.mesh.count = L.recs.length; L.mesh.visible = L.mesh.count > 0; L.mesh.instanceMatrix.needsUpdate = true;
    if (L.cloth) { L.cloth.count = L.mesh.count; L.cloth.visible = L.mesh.visible; }
    byId.delete(id);
    listRemove(spinners, e); listRemove(movers, e); listRemove(flags, e); listRemove(bells, e); listRemove(fxList, e); listRemove(pops, e);
    const t = L.t;
    if (t.stand > 0 && !t.mover) { listRemove(standers, e); refreshCells(e); }
    if (t.col > 0) rebuildColliders();
    if (hlId === id) highlight(null);
    if (poof) {
      try { if (ctx.fx && ctx.fx.cushionPuff) ctx.fx.cushionPuff(e.x, e.y + 0.3, e.z, 0.9); } catch (err) { /* fx optional */ }
    }
    return true;
  }
  function setAll(records) {
    const want = new Set();
    for (const r of records) if (r && r[1] >= 0) want.add(r[0]);
    for (const id of [...byId.keys()]) if (!want.has(id)) remove(id, false);
    for (const r of records) {
      if (!r || r[1] < 0) continue;
      const e = byId.get(r[0]);
      if (e && JSON.stringify(e.rec) === JSON.stringify(r)) continue;
      add(r, false);
    }
  }

  // ---- ghost + highlight (one mesh each, the type's own geometry, no rebuilds) ----
  const ghostMat = new THREE.MeshBasicMaterial({ color: 0x4cff7a, transparent: true, opacity: 0.45, depthWrite: false });
  const ghost = new THREE.Mesh(T[0].geo, ghostMat);
  ghost.visible = false; ghost.renderOrder = 5; ghost.frustumCulled = false; ghost.name = "pieceGhost";
  const ringGeo = new THREE.RingGeometry(0.0, 1, 24, 1);
  ringGeo.rotateX(-Math.PI / 2);
  const ghostFoot = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0x4cff7a, transparent: true, opacity: 0.25, depthWrite: false }));
  ghostFoot.renderOrder = 4; ghostFoot.frustumCulled = false;
  ghost.add(ghostFoot);
  group.add(ghost);
  const hlMat = new THREE.MeshBasicMaterial({ color: 0xff3b3b, transparent: true, opacity: 0.5, depthWrite: false });
  const hl = new THREE.Mesh(T[0].geo, hlMat);
  hl.visible = false; hl.renderOrder = 6; hl.frustumCulled = false; hl.name = "pieceHighlight";
  group.add(hl);
  let hlId = null, ghostType = -1;
  function ghostSet(type, x, y, z, r, ok) {
    const L = T[type];
    if (!L) return hideGhost();
    if (ghostType !== type) { ghost.geometry = L.geo; ghostType = type; const t = L.t; const fr = t.rad > 0 ? t.rad : Math.hypot(t.w, t.d) / 2; ghostFoot.scale.set(fr, 1, fr); }
    ghost.position.set(x, y + 0.01, z);
    ghost.rotation.set(0, (r | 0) * R45, 0);
    ghostMat.color.setHex(ok ? 0x4cff7a : 0xff4040);
    ghostFoot.material.color.setHex(ok ? 0x4cff7a : 0xff4040);
    ghostFoot.position.y = 0.02;
    ghost.visible = true;
  }
  function hideGhost() { ghost.visible = false; }
  function highlight(id) {
    const e = id ? byId.get(id) : null;
    hlId = e ? id : null;
    if (!e) { hl.visible = false; return; }
    hl.geometry = T[e.type].geo;
    hl.position.set(e.cx, e.y, e.cz);
    hl.rotation.set(0, e.yaw, 0);
    hl.scale.setScalar(1.06);
    hl.visible = true;
  }
  // the piece nearest to a ground point (within maxDist of its footprint); y (optional) prefers pieces near that height
  function pick(x, z, maxDist, y) {
    const md = maxDist === undefined ? 1.4 : maxDist;
    let best = null, bd = Infinity;
    for (const e of byId.values()) {
      const t = TYPES[e.type];
      const fr = t.rad > 0 ? t.rad : Math.min(t.w, t.d) / 2;
      let d;
      if (covers(e, x, z)) d = 0; else d = Math.max(0, Math.hypot(x - e.cx, z - e.cz) - fr);
      if (d > md) continue;
      let score = d;
      if (y !== undefined) score += Math.abs(y - e.y) * 0.15;
      if (score < bd) { bd = score; best = e.id; }
    }
    return best;
  }

  // ---- effects ----
  const api = { lastId: null };
  function effectAt(x, y, z) {
    api.lastId = null;
    let best = FX_NONE, rank = 99;
    const RANK = [99, 1, 2, 0, 3, 4, 5, 6];
    for (let k = 0; k < fxList.length; k++) {
      const e = fxList[k];
      const t = TYPES[e.type];
      let hit = false;
      switch (t.fx) {
        case FX_LAVA: hit = covers(e, x, z) && y <= e.y + 0.32 && y >= e.y - 0.6; break;
        case FX_JUMP: hit = covers(e, x, z) && Math.abs(y - (e.y + t.stand)) < 0.25; break;
        case FX_SPEED: hit = covers(e, x, z) && Math.abs(y - (e.y + t.stand)) < 0.25; break;
        case FX_FLAG: hit = Math.hypot(x - e.x, z - e.z) < 0.9 && y > e.y - 0.4 && y < e.y + 1.7; break;
        case FX_BELL: hit = Math.hypot(x - e.x, z - e.z) < 1.5 && y > e.y - 0.6 && y < e.y + 2.2; break;
        case FX_HOOP: {
          const dx = x - e.x, dy = y + 0.2 - (e.y + 1.35), dz = z - e.z;
          const along = dx * e.sin + dz * e.cos;               // the hole faces local +Z
          const side = dx * e.cos - dz * e.sin;
          hit = Math.abs(along) < 0.4 && side * side + dy * dy < 1.1 * 1.1;
          break;
        }
        case FX_TALLGRASS: hit = covers(e, x, z) && y < e.y + 0.9 && y > e.y - 0.6; break;
      }
      if (hit && RANK[t.fx] < rank) { rank = RANK[t.fx]; best = t.fx; api.lastId = e.id; }
    }
    return best;
  }
  function spinAngle(e, now) { return (e.rec[5] * R45 + ((now / 1000) * SPIN_W) % (Math.PI * 2) + e.h * Math.PI * 2) % (Math.PI * 2); }
  function spinnerHit(x, y, z, out) {
    for (let k = 0; k < spinners.length; k++) {
      const e = spinners[k];
      if (y > e.y + 0.45 + 0.5 || y < e.y - 0.6) continue;
      const dx = x - e.x, dz = z - e.z;
      if (dx * dx + dz * dz > 1.85 * 1.85) continue;
      const th = e.ang;
      const c = Math.cos(th), s = Math.sin(th);
      const along = dx * c - dz * s;                          // the bar lies along local X
      const perp = dx * s + dz * c;
      if (Math.abs(along) > 1.55 || Math.abs(perp) > 0.45) continue;
      const sg = along >= 0 ? 1 : -1;
      // the bar's sweep direction (angle increasing) at this point, plus a little outward
      out.kx = (-s * sg) * 5 + (dx / (Math.hypot(dx, dz) || 1)) * 1.2;
      out.kz = (-c * sg) * 5 + (dz / (Math.hypot(dx, dz) || 1)) * 1.2;
      out.id = e.id;
      return true;
    }
    return false;
  }
  function carryAt(x, z, out) {
    for (let k = 0; k < movers.length; k++) {
      const e = movers[k];
      if (!covers(e, x, z)) continue;
      out.dx = e.dx; out.dy = 0; out.dz = e.dz;
      return true;
    }
    return false;
  }

  // ---- per frame ----
  let lastNow = 0;
  function update(dt) {
    const now = clock();
    if (now === lastNow) return;                      // a second call in the same millisecond (no double step)
    lavaU.uT.value = (now % 600000) / 1000;
    if (speedTex) speedTex.offset.y = -((now % 100000) / 1000) * 1.4 % 1;
    for (let k = 0; k < spinners.length; k++) {
      const e = spinners[k];
      e.ang = spinAngle(e, now);
      if (e.pop > 0) continue;
      writeMatrix(e, e.ang - e.yaw, 0, 0, 0, 1);
    }
    for (let k = 0; k < movers.length; k++) {
      const e = movers[k];
      const off = MOVE_A * Math.sin(Math.PI * 2 * ((now / 1000) / MOVE_P + e.h));
      const nx = e.x + e.sin * off, nz = e.z + e.cos * off;
      e.dx = lastNow ? nx - e.cx : 0; e.dz = lastNow ? nz - e.cz : 0;
      if (Math.abs(e.dx) > 0.5 || Math.abs(e.dz) > 0.5) { e.dx = 0; e.dz = 0; }  // a clock jump: no fling
      e.cx = nx; e.cz = nz;
      if (e.pop > 0) continue;
      writeMatrix(e, 0, e.cx - e.x, 0, e.cz - e.z, 1);
    }
    for (let k = 0; k < flags.length; k++) {
      const e = flags[k];
      const L = T[e.type];
      qq.setFromAxisAngle(up, e.yaw + Math.sin(now / 1000 * 3.1 + e.h * 9) * 0.35);
      pv.set(e.x, e.y, e.z); sv.set(1, 1, 1);
      m4.compose(pv, qq, sv);
      L.cloth.setMatrixAt(e.slot, m4); L.cloth.instanceMatrix.needsUpdate = true;
    }
    for (let k = 0; k < bells.length; k++) {
      const e = bells[k];
      if (e.swing <= 0) continue;
      e.swing = Math.max(0, e.swing - (dt || 0));
      const L = T[e.type];
      qq.setFromAxisAngle(up, e.yaw + Math.sin(e.swing * 30) * 0.12 * e.swing);
      pv.set(e.x, e.y, e.z); sv.set(1, 1, 1); m4.compose(pv, qq, sv);
      L.mesh.setMatrixAt(e.slot, m4); L.mesh.instanceMatrix.needsUpdate = true;
    }
    for (let k = pops.length - 1; k >= 0; k--) {
      const e = pops[k];
      e.pop = Math.max(0, e.pop - (dt || 0));
      const f = 1 - e.pop / POP_T;
      const s = e.pop > 0 ? 0.2 + 0.8 * f + Math.sin(f * Math.PI) * 0.18 : 1;
      writeMatrix(e, e.ang && TYPES[e.type].id === "spinner" ? e.ang - e.yaw : 0, e.cx - e.x, 0, e.cz - e.z, s);
      if (e.pop <= 0) pops.splice(k, 1);
    }
    lastNow = now;
  }

  // ---- the standard effects on the local player (the level may use this, or read effectAt itself) ----
  // hooks: { onJump(id), onSpeed(id), onLava(id), onFlag(id, x, y, z), onHoop(id), onSpin(id), onBell(id) } - all optional
  const spinOut = { kx: 0, kz: 0, id: null };
  const play = { speedT: 0, baseSpeed: 0, hoopId: null, flagId: null, hidden: false, lavaT: 0, spinT: 0, bellNear: null };
  function playEffects(dt, player, hooks) {
    const h = hooks || {};
    const fx = effectAt(player.x, player.y, player.z);
    const id = api.lastId;
    play.hidden = fx === FX_TALLGRASS;
    play.bellNear = fx === FX_BELL ? id : null;
    if (play.lavaT > 0) play.lavaT -= dt;
    if (play.spinT > 0) play.spinT -= dt;
    if (fx === FX_JUMP && player.grounded && player.vy <= 0.01) {
      player.grounded = false; player.vy = 13; player.airT = 0;
      if (h.onJump) h.onJump(id);
    } else if (fx === FX_SPEED && player.grounded) {
      if (play.speedT <= 0) { play.baseSpeed = player.maxSpeed; player.maxSpeed = play.baseSpeed * 1.8; if (h.onSpeed) h.onSpeed(id); }
      play.speedT = 1.5;
      player.speed = Math.max(player.speed, player.maxSpeed * 0.9);
    } else if (fx === FX_LAVA && play.lavaT <= 0) {
      play.lavaT = 1.2;
      if (h.onLava) h.onLava(id);
    } else if (fx === FX_FLAG && play.flagId !== id) {
      play.flagId = id;
      if (h.onFlag) { const e = byId.get(id); h.onFlag(id, e.x, e.y, e.z); }
    }
    if (fx === FX_HOOP) { if (play.hoopId !== id) { play.hoopId = id; if (h.onHoop) h.onHoop(id); } } else play.hoopId = null;
    if (play.speedT > 0) { play.speedT -= dt; if (play.speedT <= 0) player.maxSpeed = play.baseSpeed; }
    if (play.spinT <= 0 && spinnerHit(player.x, player.y, player.z, spinOut)) {
      play.spinT = 0.5;
      player.kx = spinOut.kx; player.kz = spinOut.kz;
      if (player.grounded) { player.grounded = false; player.vy = 3.5; }
      if (h.onSpin) h.onSpin(spinOut.id);
    }
    return fx;
  }

  function flagColor(id, hex) {
    const e = byId.get(id);
    if (!e || !T[e.type].cloth) return;
    T[e.type].cloth.setColorAt(e.slot, tint.set(hex));
    T[e.type].cloth.instanceColor.needsUpdate = true;
  }
  function ring(id) { const e = byId.get(id); if (e && TYPES[e.type].id === "bell") e.swing = 1.2; }

  // ---- palette icons: each type rendered ONCE into a small canvas (lazily, the first time build mode opens) ----
  let iconCache = null;
  function icons(renderer) {
    if (iconCache) return iconCache;
    const r = renderer || ctx.renderer;
    iconCache = new Array(TYPE_COUNT).fill(null);
    if (!r || typeof document === "undefined") return iconCache;
    const prevTarget = r.getRenderTarget();
    const prevClear = r.getClearColor(new THREE.Color()).getHex(), prevAlpha = r.getClearAlpha();
    let rt = null;
    try {
      const S = 96;
      rt = new THREE.WebGLRenderTarget(S, S);
      const sc = new THREE.Scene();
      sc.add(new THREE.HemisphereLight(0xffffff, 0x8a8070, 1.6));
      const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(3, 6, 4); sc.add(sun);
      const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
      const buf = new Uint8Array(S * S * 4);
      const img = new ImageData(S, S);
      r.setClearColor(0x000000, 0);
      for (let i = 0; i < TYPE_COUNT; i++) {
        const L = T[i];
        const m = new THREE.Mesh(L.geo, L.mesh.material);
        sc.add(m);
        let m2 = null;
        if (L.cloth) { m2 = new THREE.Mesh(L.cloth.geometry, new THREE.MeshStandardMaterial({ color: 0xff5a5a, side: THREE.DoubleSide })); sc.add(m2); }
        L.geo.computeBoundingBox();
        const bb = L.geo.boundingBox;
        const ext = Math.max(bb.max.x - bb.min.x, bb.max.y - Math.max(bb.min.y, -0.05), bb.max.z - bb.min.z);
        const cy = (bb.max.y + Math.max(bb.min.y, -0.05)) / 2;
        const dist = ext * 2.05 + 0.4;
        cam.position.set(dist * 0.62, cy + dist * 0.5, dist * 0.78);
        cam.lookAt(0, cy, 0);
        r.setRenderTarget(rt);
        r.clear();
        r.render(sc, cam);
        r.readRenderTargetPixels(rt, 0, 0, S, S, buf);
        for (let y = 0; y < S; y++) img.data.set(buf.subarray((S - 1 - y) * S * 4, (S - y) * S * 4), y * S * 4);
        const cv = document.createElement("canvas"); cv.width = S; cv.height = S;
        const g2 = cv.getContext("2d");
        if (g2) g2.putImageData(img, 0, 0);
        iconCache[i] = cv;
        sc.remove(m); if (m2) { sc.remove(m2); m2.material.dispose(); }
      }
    } catch (e) {
      /* icons are optional; the palette falls back to names + swatches */
    } finally {
      // ALWAYS give the renderer back (a throw here once left it bound to the render target: a frozen screen)
      r.setRenderTarget(prevTarget);
      r.setClearColor(prevClear, prevAlpha);
      if (rt) rt.dispose();
    }
    return iconCache;
  }

  const statsObj = { count: 0, calls: 0, tris: 0, shadowCalls: 0 };
  function stats() {
    let count = 0, calls = 0, trisN = 0, sh = 0;
    for (const L of T) {
      const n = L.recs.length;
      if (!n) continue;
      count += n;
      calls += 1 + (L.cloth ? 1 : 0);
      if (L.t.shadow) sh++;
      trisN += n * L.triOne;
    }
    if (ghost.visible) { calls++; trisN += ghost.geometry.attributes.position.count / 3; }
    if (hl.visible) { calls++; trisN += hl.geometry.attributes.position.count / 3; }
    statsObj.count = count; statsObj.calls = calls; statsObj.tris = Math.round(trisN); statsObj.shadowCalls = sh;
    return statsObj;
  }

  return Object.defineProperties(api, Object.getOwnPropertyDescriptors({
    group, setAll, add, remove, heightAt, footprintTop, colliders, effectAt, spinnerHit, carryAt,
    ghost: ghostSet, hideGhost, pick, highlight, update, icons, play: playEffects, playState: play, flagColor, ring,
    get stats() { return stats(); },
    has: (id) => byId.has(id),
    entry: (id) => byId.get(id) || null,
    triOne: (type) => T[type] ? T[type].triOne : 0,
    get count() { return byId.size; },
    get highlighted() { return hlId; },
    get ghostVisible() { return ghost.visible; },
    dispose() {
      for (const L of T) { L.geo.dispose(); if (L.cloth) L.cloth.dispose(); }
      atlas.dispose(); clothMat.dispose(); lavaMat.dispose(); speedMat.dispose(); ghostMat.dispose(); hlMat.dispose();
      if (speedTex) speedTex.dispose();
    },
  }));
}
