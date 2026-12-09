// a2peak.js - AREA 2 · LEVEL 3 "THE RED PORTAL": the highest mountain (AREA2.md Part C, level 20).
// createPeak(ctx) -> world (shared key "a2peak", name "a2peak").
//   The tribe's village sits on the forest floor at P.village. North of it the mountain rises ~110 m: one path spirals
//   up its face almost twice round (ledges, ramps, two rope bridges, ice, a narrow ridge) to a flat summit where the
//   RED portal stands (a2peakPortal.js). A ring of clouds lies round the mountain's waist; the forest below turns tiny.
//   Walking:  heightAt = max(ground / mountain slope, the path pieces, an invisible wall on each ledge's inner side,
//             rope rails on the bridges). Off the path is the slope far below: the level treats landing there as a fall.
//   Hazards (world-owned state, the level reacts): falling rocks with growing shadows (onRock(target)), wind gusts
//   (wind.phase 0 calm / 1 warn / 2 gust, carried in carryAt), ice (momentum in carryAt).
//   Vision hooks: setSeason(s) (0 spring .. 3 winter, wraps), setHuts(n), village spots (P.spots) for tribe.js.
// Budget: ~26 draw calls for the whole place, ~95k triangles. Nothing allocates in update().
import { mulberry, fbm2, lumpify, createMerger, skyDome, particleCloud, noiseTexture, GLSL_NOISE } from "./kit3.js";
import { createRedPortal } from "./a2peakPortal.js";

const PI = Math.PI, TAU = PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

// ---- the mountain's profile: radius at height y, and its inverse (the slope's height at radius r)
export const YT = 134, RB = 64, RTOP = 12, RK = 52;
export const mountR = (y) => RTOP + RK * Math.pow(Math.max(0, 1 - y / YT), 1.25);
const slopeH = (r) => (r >= RB ? 0 : r <= RTOP ? YT : YT * (1 - Math.pow((r - RTOP) / RK, 0.8)));
const NONE = -1e9;

// ---- the course: sections of pieces laid along the spiral (k: pad | rock | ice | bridge)
//   len (m along the path), w (full width), rise (inside the piece), gap (before it), gr (rise over the gap),
//   cp (a checkpoint pad), off (radius beyond the face), holes (bridges: [u0, u1] with no planks), rk (falling rocks: 1 | 2)
function courseSpec() {
  const S = [];
  const sec = (key, name, o) => { const s = Object.assign({ key, name, list: [] }, o || {}); S.push(s); return s.list; };
  let L = sec("trail", "The trail");
  L.push({ k: "pad", len: 5, w: 3.8, rise: 0, cp: 1 });
  for (let i = 0; i < 8; i++) L.push({ k: "rock", len: 6.5, w: 3.2, rise: 2.2 });
  L = sec("ledges", "Cliff ledges");
  L.push({ k: "pad", len: 4.2, w: 3.4, rise: 0.2, cp: 1 });
  [[3.6, 1.0, 0.3, 0.6], [3.2, 1.2, 0.4, 0.5], [4.0, 1.1, 0.3, 0.8], [3.0, 1.4, 0.5, 0.4], [3.6, 1.3, 0.4, 0.7]].forEach(([len, gap, gr, rise]) => L.push({ k: "rock", len, w: 2.5, rise, gap, gr }));
  L.push({ k: "pad", len: 4, w: 3.2, rise: 0, gap: 1.2, gr: 0.3, cp: 1 });
  [[3.2, 1.5, 0.5, 0.5], [2.8, 1.6, 0.4, 0.4], [3.6, 1.4, 0.6, 0.6], [3.0, 1.7, 0.5, 0.5], [3.4, 1.6, 0.5, 0.8], [4.0, 1.5, 0.4, 0.6]].forEach(([len, gap, gr, rise]) => L.push({ k: "rock", len, w: 2.4, rise, gap, gr }));
  L = sec("bridge", "The rope bridge");
  L.push({ k: "pad", len: 4.5, w: 3.4, rise: 0.2, gap: 1.3, gr: 0.4, cp: 1, off: 3.0 });
  L.push({ k: "bridge", len: 20, w: 1.3, rise: 2.0, off: 3.0, sag: 0.9, holes: [[0.3, 0.36], [0.55, 0.6], [0.77, 0.83]] });
  L = sec("rockfall", "Rockfall");
  L.push({ k: "pad", len: 4.5, w: 3.4, rise: 0, cp: 1, off: 3.0 });
  [0, 0, 0.8, 0, 0.9].forEach((gap, i) => L.push({ k: "rock", len: 6, w: 2.8, rise: 2.5, gap, gr: gap ? 0.3 : 0, rk: i === 2 ? 1 : 2 }));
  L.push({ k: "pad", len: 4, w: 3.2, rise: 0, gap: 0, cp: 1 });
  [0.8, 0, 0, 0.9, 0].forEach((gap, i) => L.push({ k: "rock", len: 6, w: 2.7, rise: 2.5, gap, gr: gap ? 0.3 : 0, rk: i % 2 ? 1 : 2 }));
  L = sec("windy", "The windy bridge", { wind: { mode: "back", str: 1.9, calm: 3.2 } });
  L.push({ k: "pad", len: 4.5, w: 3.4, rise: 0, gap: 0, cp: 1, off: 3.0 });
  L.push({ k: "bridge", len: 26, w: 1.3, rise: 3.0, off: 3.0, sag: 1.1, holes: [[0.2, 0.245], [0.42, 0.465], [0.62, 0.67], [0.82, 0.86]] });
  L = sec("clouds", "Through the clouds");
  L.push({ k: "pad", len: 4.5, w: 3.4, rise: 0, cp: 1, off: 3.0 });
  [[3.4, 1.2, 0.4, 1.0], [3.0, 1.4, 0.5, 0.9], [3.6, 1.3, 0.4, 1.2], [3.0, 1.6, 0.5, 0.8], [3.4, 1.5, 0.4, 1.0]].forEach(([len, gap, gr, rise]) => L.push({ k: "rock", len, w: 2.5, rise, gap, gr }));
  L.push({ k: "pad", len: 4, w: 3.2, rise: 0, gap: 1.3, gr: 0.4, cp: 1 });
  [[3.2, 1.6, 0.5, 1.0], [2.8, 1.7, 0.5, 0.9], [3.4, 1.5, 0.5, 1.1], [3.0, 1.8, 0.5, 0.9], [3.4, 1.6, 0.5, 1.2], [4.2, 1.5, 0.4, 0.8]].forEach(([len, gap, gr, rise]) => L.push({ k: "rock", len, w: 2.4, rise, gap, gr }));
  L = sec("ice", "Ice", { wind: { mode: "out", str: 1.5, calm: 4.2 }, snow: 1 });
  L.push({ k: "pad", len: 4.2, w: 3.2, rise: 0, gap: 1.3, gr: 0.4, cp: 1 });
  [[5, 1.0, 0.3], [4.5, 1.2, 0.3], [5, 1.1, 0.4], [4.5, 1.4, 0.3], [5, 1.2, 0.4]].forEach(([len, gap, gr]) => L.push({ k: "ice", len, w: 2.6, rise: 1.3, gap, gr }));
  L.push({ k: "pad", len: 4, w: 3.0, rise: 0, gap: 1.2, gr: 0.3, cp: 1 });
  [[5, 1.2, 0.4], [4.5, 1.4, 0.4], [5, 1.3, 0.3], [4.5, 1.5, 0.4], [5, 1.3, 0.4]].forEach(([len, gap, gr]) => L.push({ k: "ice", len, w: 2.4, rise: 1.4, gap, gr }));
  L = sec("ridge", "The summit ridge", { wind: { mode: "out", str: 1.4, calm: 4.6 }, snow: 1 });
  L.push({ k: "pad", len: 4, w: 3.0, rise: 0, gap: 1.2, gr: 0.3, cp: 1 });
  [[4.2, 1.1, 0.3, "ice"], [3.6, 1.3, 0.4, "rock"], [4.2, 1.2, 0.3, "ice"], [3.6, 1.4, 0.4, "rock"]].forEach(([len, gap, gr, k], i) => L.push({ k, len, w: 1.6, rise: 1.2, gap, gr, rk: i % 2 ? 1 : 0 }));
  L.push({ k: "pad", len: 4, w: 3.0, rise: 0, gap: 1.2, gr: 0.3, cp: 1 });
  [[4.2, 1.2, 0.3, "rock"], [3.6, 1.4, 0.4, "ice"], [4.2, 1.3, 0.3, "rock"], [4.0, 1.3, 0.4, "ice"]].forEach(([len, gap, gr, k], i) => L.push({ k, len, w: 1.5, rise: 1.3, gap, gr, rk: i % 2 ? 0 : 1 }));
  L.push({ k: "rock", len: 5, w: 2.6, rise: 0.6, gap: 1.1, gr: 0.3, last: 1, off: 0.5 }); // (tucked in: it ends ON the plateau)
  return S;
}

function buildCourse() {
  const S = courseSpec();
  const EL = [], CP = [], SEC = [], ROCKS = [];
  let th = PI, y = 0.25, px = 0, pz = 0, have = false, prevCont = false;
  const polar = (a, r, o) => { o.x = Math.sin(a) * r; o.z = Math.cos(a) * r; return o; };
  const P0 = { x: 0, z: 0 }, P1 = { x: 0, z: 0 };
  S.forEach((s, si) => {
    const sec = { i: si, key: s.key, name: s.name, wind: s.wind || null, snow: !!s.snow, first: EL.length, last: 0, cps: [], rocks: [], y0: y, y1: 0 };
    s.list.forEach((p) => {
      const off = p.off === undefined ? 1.6 : p.off;
      const gap = p.gap || 0;
      if (gap > 0 || !have) {
        const rc = mountR(y) + off;
        th += gap / rc; y += p.gr || 0;
        polar(th, mountR(y) + off, P0);
      } else { P0.x = px; P0.z = pz; }
      const rc = mountR(y + p.rise * 0.5) + off;
      th += p.len / rc;
      const y1 = y + p.rise;
      polar(th, mountR(y1) + off, P1);
      const dx = P1.x - P0.x, dz = P1.z - P0.z, L = Math.hypot(dx, dz);
      const tx = dx / L, tz = dz / L;
      const e = {
        i: EL.length, s: si, k: p.k, cx: (P0.x + P1.x) / 2, cz: (P0.z + P1.z) / 2, tx, tz, nx: -tz, nz: tx,
        hl: L / 2, hw: p.w / 2, y0: y, y1, sag: p.sag || 0, holes: p.holes || null,
        wd: p.k === "bridge" || p.last ? 0 : 4.6, rail: p.k === "bridge" ? 0.4 : 0, m: 0.12, cont: gap === 0 && have,
        cp: -1, last: !!p.last, th0: th - p.len / rc, th1: th,
      };
      // outward normal must point away from the axis
      if (e.nx * e.cx + e.nz * e.cz < 0) { e.nx = -e.nx; e.nz = -e.nz; }
      if (e.cont && EL.length) { e.m = 0.3; EL[EL.length - 1].m = 0.3; }
      void prevCont;
      if (p.cp) { e.cp = CP.length; CP.push({ i: CP.length, el: e.i, s: si, x: e.cx, z: e.cz, y: (e.y0 + e.y1) / 2, yaw: Math.atan2(tx, tz) }); sec.cps.push(e.cp); }
      if (p.rk) {
        const us = p.rk === 2 ? [0.3, 0.75] : [0.55];
        for (const u of us) {
          const lx = (u - 0.5) * L, tyy = y + p.rise * u;
          ROCKS.push({ i: ROCKS.length, s: si, el: e.i, x: e.cx + tx * lx, z: e.cz + tz * lx, y: tyy, nx: e.nx, nz: e.nz, per: 3.4 + (ROCKS.length % 3) * 0.45, ph: (ROCKS.length * 1.37) % 3.4 });
          sec.rocks.push(ROCKS.length - 1);
        }
      }
      EL.push(e);
      px = P1.x; pz = P1.z; have = true; y = y1;
    });
    sec.last = EL.length - 1; sec.y1 = y;
    SEC.push(sec);
  });
  return { EL, CP, SEC, ROCKS, top: y, thEnd: th };
}

export function createPeak(ctx) {
  const THREE = ctx.THREE;
  const group = new THREE.Group(); group.name = "a2peak";
  const C = buildCourse();
  const { EL, CP, SEC, ROCKS } = C;
  const YSUM = C.top;                       // the summit plateau's height
  const RPLAT = mountR(YSUM) + 1.0;         // its radius
  const VILLAGE = { x: 0, z: -100 };
  const START = { x: CP[0].x, z: CP[0].z, y: CP[0].y, yaw: CP[0].yaw };
  const CLOUD_Y = (SEC[5].y0 + SEC[5].y1) / 2 + 1;
  const tN = noiseTexture(THREE);
  const R = mulberry(2020);

  // ---------------------------------------------------------------- the spatial grid for heightAt (cells of 10 m)
  const G0 = -100, GC = 10, GN = 20;
  const grid = [];
  for (let i = 0; i < GN * GN; i++) grid.push([]);
  for (const e of EL) {
    const rad = Math.hypot(e.hl + 0.4, e.hw + Math.max(e.wd, e.rail) + 0.4);
    const ex = e.cx - e.nx * (e.wd * 0.5), ez = e.cz - e.nz * (e.wd * 0.5);
    for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) {
      const x0 = G0 + i * GC, z0 = G0 + j * GC;
      const qx = clamp(ex, x0, x0 + GC), qz = clamp(ez, z0, z0 + GC);
      if (Math.hypot(qx - ex, qz - ez) < rad + 0.5) grid[j * GN + i].push(e.i);
    }
  }
  let lastIdx = -1, lastKind = 0, hitKind = 0;
  function pieceTop(e, x, z) {
    const dx = x - e.cx, dz = z - e.cz;
    const lx = dx * e.tx + dz * e.tz;
    if (lx < -e.hl - e.m || lx > e.hl + e.m) return NONE;
    const lz = dx * e.nx + dz * e.nz;
    const u = clamp((lx + e.hl) / (2 * e.hl), 0, 1);
    let y = e.y0 + (e.y1 - e.y0) * u;
    if (e.sag) y -= e.sag * Math.sin(PI * u);
    if (lz > e.hw) { if (e.rail > 0 && lz < e.hw + e.rail && u > 0.02 && u < 0.98) { hitKind = 2; return y + 1.1; } return NONE; }
    if (lz < -e.hw) {
      if (e.wd > 0 && lz > -e.hw - e.wd) { hitKind = 2; return y + 3.2; }
      if (e.rail > 0 && lz > -e.hw - e.rail && u > 0.02 && u < 0.98) { hitKind = 2; return y + 1.1; }
      return NONE;
    }
    if (e.holes) { const H = e.holes; for (let k = 0; k < H.length; k++) if (u > H[k][0] && u < H[k][1]) return NONE; }
    hitKind = 1;
    return y;
  }
  function heightAt(x, z) {
    const r = Math.sqrt(x * x + z * z);
    let best, kind = 0, idx = -1;
    if (r < RPLAT) { best = YSUM; kind = 3; } else best = slopeH(r);
    const i = Math.floor((x - G0) / GC), j = Math.floor((z - G0) / GC);
    if (i >= 0 && j >= 0 && i < GN && j < GN) {
      const list = grid[j * GN + i];
      for (let k = 0; k < list.length; k++) {
        const e = EL[list[k]];
        const t = pieceTop(e, x, z);
        if (t > best) { best = t; kind = hitKind; idx = e.i; }
      }
    }
    lastIdx = kind === 1 ? idx : -1; lastKind = kind;
    return best;
  }
  // which piece is under (x, z): -1 = none; kind 0 slope/ground, 1 piece top, 2 wall/rail, 3 the summit plateau
  function pieceAt(x, z) { heightAt(x, z); return lastIdx; }
  function kindAt(x, z) { heightAt(x, z); return lastKind; }

  // ---------------------------------------------------------------- materials
  const SEASON = { uLeaf: { value: new THREE.Color(1, 1, 1) }, uSnow: { value: 0 } };
  function detailed(mat, o) {
    o = o || {};
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.tN = { value: tN };
      sh.uniforms.uLeaf = SEASON.uLeaf; sh.uniforms.uSnow = SEASON.uSnow;
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWP; varying vec3 vWN;" + (o.leaf ? "\nattribute float aLeaf; varying float vLeaf;" : ""))
        .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\n{ vec4 wp4 = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\n wp4 = instanceMatrix * wp4;\n#endif\n wp4 = modelMatrix * wp4; vWP = wp4.xyz; vec3 wn4 = objectNormal;\n#ifdef USE_INSTANCING\n wn4 = mat3(instanceMatrix) * wn4;\n#endif\n vWN = normalize(mat3(modelMatrix) * wn4);" + (o.leaf ? " vLeaf = aLeaf;" : "") + " }");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform sampler2D tN; uniform vec3 uLeaf; uniform float uSnow; varying vec3 vWP; varying vec3 vWN;" + (o.leaf ? " varying float vLeaf;" : ""))
        .replace("#include <color_fragment>", `#include <color_fragment>
          { float dn = texture2D(tN, vWP.xz * ${o.scale || "0.06"} + vWP.y * 0.031).r * 0.6 + texture2D(tN, vWP.zy * 0.13).g * 0.4;
            diffuseColor.rgb *= 0.72 + 0.56 * dn;
            ${o.season ? `float lf = ${o.leaf ? "vLeaf" : "1.0"}; diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * uLeaf, lf);
            float sn = uSnow * smoothstep(0.35, 0.8, vWN.y + (dn - 0.5) * 0.6); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.94, 0.98), sn);` : ""}
            ${o.snowCap ? `float cap = smoothstep(${o.snowCap - 18}.0, ${o.snowCap}.0, vWP.y + dn * 14.0) * smoothstep(0.15, 0.55, vWN.y + dn * 0.3);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.92, 0.97), cap);` : ""} }`);
    };
    mat.customProgramCacheKey = () => "a2peak-" + (o.key || "d");
    return mat;
  }

  // ---------------------------------------------------------------- sky, ground, forest, far range
  const SKY = skyDome(THREE, { top: 0x4a6aa8, horizon: 0xf0c0a0, bottom: 0x8a8070, glowCol: 0xffb070, glowDir: [-0.6, 0.25, -0.75], glowK: 0.8 });
  SKY.mesh.name = "a2peakSky";
  group.add(SKY.mesh);

  const groundGeo = new THREE.RingGeometry(RB - 3, 1300, 128, 22).rotateX(-PI / 2);
  {
    const P = groundGeo.attributes.position, col = new Float32Array(P.count * 3), c = new THREE.Color(), c2 = new THREE.Color();
    for (let k = 0; k < P.count; k++) {
      const x = P.getX(k), z = P.getZ(k), n = fbm2(x * 0.01, z * 0.01, 4);
      c.setHex(0x4a6a32).lerp(c2.setHex(0x6f7a3a), clamp(n + 0.5, 0, 1));
      const far = clamp((Math.hypot(x, z) - 500) / 600, 0, 1);
      c.lerp(c2.setHex(0x3c5a3a), far * 0.6);
      col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
    }
    groundGeo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  }
  const ground = new THREE.Mesh(groundGeo, detailed(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), { season: 1, key: "ground", scale: "0.05" }));
  ground.name = "a2peakGround"; ground.receiveShadow = true;
  group.add(ground);

  // the village clearing + the trail to the mountain's foot (one mesh, lying just over the grass)
  {
    const mg = createMerger(THREE, []);
    const disc = new THREE.CircleGeometry(23, 48).rotateX(-PI / 2);
    mg.add(disc, new THREE.Matrix4().makeTranslation(VILLAGE.x, 0.03, VILLAGE.z), (x, y, z) => {
      const d = Math.hypot(x - VILLAGE.x, z - VILLAGE.z) / 23, n = fbm2(x * 0.3, z * 0.3, 3);
      return new THREE.Color(0x8a7454).lerp(new THREE.Color(0x5f6a36), smooth(d * 1.2 - 0.2 + n * 0.5)).getHex();
    });
    const ax = VILLAGE.x, az = VILLAGE.z + 18, bx = START.x, bz = START.z - 2.5, len = Math.hypot(bx - ax, bz - az);
    const strip = new THREE.PlaneGeometry(2.4, len, 2, 24).rotateX(-PI / 2);
    const m = new THREE.Matrix4().makeRotationY(Math.atan2(bx - ax, bz - az)).setPosition((ax + bx) / 2, 0.04, (az + bz) / 2);
    mg.add(strip, m, (x, y, z) => new THREE.Color(0x7c6a4c).lerp(new THREE.Color(0x6a6a3e), clamp(fbm2(x * 0.5, z * 0.5, 2) + 0.4, 0, 1)).getHex());
    const mesh = new THREE.Mesh(mg.build(), detailed(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), { season: 1, key: "clear", scale: "0.2" }));
    mesh.name = "a2peakClearing"; mesh.receiveShadow = true;
    group.add(mesh);
  }

  // the forest: one instanced pine (trunk + two cones), foliage marked aLeaf for the seasons
  const TREES = 900;
  {
    const mg = createMerger(THREE, ["aLeaf"]);
    mg.add(new THREE.CylinderGeometry(0.18, 0.28, 2.2, 5, 1, true).translate(0, 1.1, 0), null, 0x4a3424, { aLeaf: 0 });
    mg.add(new THREE.ConeGeometry(2.3, 4.6, 7, 1, true).translate(0, 3.6, 0), null, 0x2f5a2c, { aLeaf: 1 });
    mg.add(new THREE.ConeGeometry(1.6, 3.6, 7, 1, true).translate(0, 6.0, 0), null, 0x3a6a32, { aLeaf: 1 });
    const geo = mg.build();
    const mat = detailed(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }), { season: 1, leaf: 1, key: "tree", scale: "0.4" });
    const trees = new THREE.InstancedMesh(geo, mat, TREES);
    trees.name = "a2peakForest"; trees.receiveShadow = true;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color();
    let n = 0, guard = 0;
    const ax = VILLAGE.x, az = VILLAGE.z, bx = START.x, bz = START.z;
    while (n < TREES && guard++ < 40000) {
      const a = R() * TAU, r = RB + 6 + Math.pow(R(), 1.6) * 470;
      const x = Math.sin(a) * r, z = Math.cos(a) * r;
      if (Math.hypot(x - ax, z - az) < 27) continue;
      // keep the walk from the village to the mountain open
      const t = clamp(((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2), 0, 1);
      if (Math.hypot(x - (ax + (bx - ax) * t), z - (az + (bz - az) * t)) < 6) continue;
      if (fbm2(x * 0.012, z * 0.012, 3) < -0.18 && r > 120) continue; // meadows
      const k = 0.75 + R() * 0.9;
      e.set((R() - 0.5) * 0.08, R() * TAU, (R() - 0.5) * 0.08);
      m.compose(p.set(x, 0, z), q.setFromEuler(e), s.set(k, k * (0.85 + R() * 0.35), k));
      trees.setMatrixAt(n, m);
      trees.setColorAt(n, c.setHSL(0.27 + (R() - 0.5) * 0.06, 0.25 + R() * 0.2, 0.42 + R() * 0.2));
      n++;
    }
    trees.count = n;
    group.add(trees);
  }

  // far peaks round the horizon (fog makes them pale blue)
  {
    const mg = createMerger(THREE, []);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU + R() * 0.25, r = 760 + R() * 220, h = 90 + R() * 170, w = 120 + R() * 110;
      const cone = lumpify(THREE, new THREE.ConeGeometry(w, h, 18, 5), 14, 0.02, i * 3.1).translate(0, h / 2 - 6, 0);
      mg.add(cone, new THREE.Matrix4().makeTranslation(Math.sin(a) * r, 0, Math.cos(a) * r), (x, y) => (y > h * 0.62 + R() * 8 ? 0xe8eef6 : 0x5a6470));
    }
    const far = new THREE.Mesh(mg.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true }));
    far.name = "a2peakRange";
    group.add(far);
  }

  // ---------------------------------------------------------------- the mountain
  {
    const NA = 128, NY = 72, Y0 = -3;
    const pos = [], col = [], idx = [];
    const c = new THREE.Color(), c2 = new THREE.Color();
    const inw = (a, y) => 0.4 + 2.4 * clamp(0.5 + fbm2(Math.cos(a) * 3 + y * 0.05, Math.sin(a) * 3 + y * 0.09, 4), 0, 1.2);
    for (let j = 0; j <= NY; j++) {
      const y = Y0 + (YSUM - Y0) * Math.pow(j / NY, 0.92);
      for (let i = 0; i <= NA; i++) {
        const a = (i / NA) * TAU;
        const r = Math.max(1, mountR(y) - inw(a, y) * (j === NY ? 0.3 : 1));
        pos.push(Math.sin(a) * r, y, Math.cos(a) * r);
        const band = fbm2(y * 0.08, a * 2, 3);
        c.setHex(0x6a625a).lerp(c2.setHex(0x4a433e), clamp(band + 0.5, 0, 1));
        if (y < 6) c.lerp(c2.setHex(0x55623c), smooth((6 - y) / 6) * 0.7);
        col.push(c.r, c.g, c.b);
      }
    }
    for (let j = 0; j < NY; j++) for (let i = 0; i < NA; i++) {
      const a = j * (NA + 1) + i, b = a + NA + 1;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
    // the summit plateau: a snowy disc
    const centre = pos.length / 3;
    pos.push(0, YSUM, 0); col.push(0.86, 0.88, 0.92);
    const ring0 = NY * (NA + 1);
    for (let i = 0; i < NA; i++) idx.push(centre, ring0 + i, ring0 + i + 1);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    // flatten the plateau's own normals
    const Nn = g.attributes.normal; Nn.setXYZ(centre, 0, 1, 0);
    const mat = detailed(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), { snowCap: 92, key: "mount", scale: "0.045" });
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = "a2peakMountain"; mesh.receiveShadow = true;
    group.add(mesh);
    // crags: lumps of rock sticking out of the face between the turns of the path
    const cg = lumpify(THREE, new THREE.IcosahedronGeometry(1, 1), 0.35, 1.3, 7);
    const crags = new THREE.InstancedMesh(cg, mat, 150);
    crags.name = "a2peakCrags"; crags.receiveShadow = true;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
    let n = 0, guard = 0;
    while (n < 150 && guard++ < 5000) {
      const y = 4 + R() * (YSUM - 8), a = R() * TAU, r = mountR(y) - 0.6;
      const x = Math.sin(a) * r, z = Math.cos(a) * r;
      // never on or just above the path
      let near = false;
      for (const el of EL) { const dx = x - el.cx, dz = z - el.cz; if (dx * dx + dz * dz < (el.hl + 5) * (el.hl + 5) && y > el.y0 - 8 && y < el.y1 + 7) { near = true; break; } }
      if (near) continue;
      const k = 1.5 + R() * 3.5;
      m.compose(p.set(x, y, z), q.setFromEuler(e.set(R() * 3, R() * 3, R() * 3)), s.set(k, k * (0.6 + R() * 0.6), k));
      crags.setMatrixAt(n++, m);
    }
    crags.count = n;
    group.add(crags);
  }

  // ---------------------------------------------------------------- the path: slabs (rock / ice), bridges, cairns + flags
  const slabGeo = lumpify(THREE, new THREE.BoxGeometry(1, 1, 1, 4, 2, 4), 0.05, 2.2, 3);
  const rockSlabMat = detailed(new THREE.MeshStandardMaterial({ vertexColors: false, roughness: 0.92 }), { key: "slab", scale: "0.12", snowCap: 104 });
  const iceSlabMat = new THREE.MeshStandardMaterial({ color: 0xbfe0f4, roughness: 0.12, metalness: 0.05, emissive: 0x16303c, emissiveIntensity: 0.6 });
  const nRock = EL.filter((e) => e.k !== "bridge" && e.k !== "ice").length, nIce = EL.filter((e) => e.k === "ice").length;
  const rockSlabs = new THREE.InstancedMesh(slabGeo, rockSlabMat, Math.max(1, nRock));
  const iceSlabs = new THREE.InstancedMesh(slabGeo, iceSlabMat, Math.max(1, nIce));
  rockSlabs.name = "a2peakSlabs"; iceSlabs.name = "a2peakIce";
  rockSlabs.receiveShadow = iceSlabs.receiveShadow = true;
  {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e3 = new THREE.Euler(0, 0, 0, "YXZ"), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color();
    let a = 0, b = 0;
    const T = 1.4; // slab thickness
    for (const e of EL) {
      if (e.k === "bridge") continue;
      const slope = (e.y1 - e.y0) / (2 * e.hl);
      const yaw = Math.atan2(e.tx, e.tz);
      e3.set(-Math.atan(slope), yaw, 0, "YXZ");
      q.setFromEuler(e3);
      const inner = e.wd > 0 ? 2.6 : 0.2; // the slab runs on into the rock
      const ym = (e.y0 + e.y1) / 2 - T / 2;
      p.set(e.cx - e.nx * inner * 0.5, ym, e.cz - e.nz * inner * 0.5);
      s.set(2 * e.hw + inner, T, 2 * e.hl / Math.cos(Math.atan(slope)) + 0.1);
      m.compose(p, q, s);
      if (e.k === "ice") iceSlabs.setMatrixAt(b++, m);
      else {
        rockSlabs.setMatrixAt(a, m);
        c.setHex(e.k === "pad" ? 0x8a8074 : 0x746a60).offsetHSL(0, 0, (R() - 0.5) * 0.06);
        rockSlabs.setColorAt(a++, c);
      }
    }
    rockSlabs.count = a; iceSlabs.count = b;
  }
  group.add(rockSlabs, iceSlabs);

  // bridges: planks (instanced, sway in the vertex shader), rails + hangers + posts (one merged mesh)
  const BR = EL.filter((e) => e.k === "bridge");
  const swayU = { value: new THREE.Vector2(0, 0) };
  const swayHook = (mat, key) => {
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uSway = swayU;
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform vec2 uSway; attribute vec4 aSw;")
        .replace("#include <project_vertex>", `vec4 mvPosition = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
          mvPosition = instanceMatrix * mvPosition;
          #endif
          mvPosition = modelMatrix * mvPosition;
          float sw = aSw.w < 0.5 ? uSway.x : uSway.y;
          mvPosition.xyz += aSw.xyz * sw + vec3(0.0, -abs(sw) * 0.35 * length(aSw.xyz), 0.0);
          mvPosition = viewMatrix * mvPosition;
          gl_Position = projectionMatrix * mvPosition;`);
    };
    mat.customProgramCacheKey = () => "a2sway-" + key;
    return mat;
  };
  const planksList = [];
  for (const e of BR) {
    const n = Math.round((2 * e.hl) / 0.42);
    for (let k = 0; k < n; k++) {
      const u = (k + 0.5) / n;
      if (e.holes.some((h) => u > h[0] - 0.012 && u < h[1] + 0.012)) continue;
      planksList.push({ e, u, b: BR.indexOf(e) });
    }
  }
  const plankGeo = new THREE.BoxGeometry(1.5, 0.07, 0.34);
  const plankSw = new Float32Array(planksList.length * 4);
  const planks = new THREE.InstancedMesh(plankGeo, swayHook(new THREE.MeshStandardMaterial({ color: 0x8a6a46, roughness: 0.95 }), "plank"), Math.max(1, planksList.length));
  planks.name = "a2peakPlanks"; planks.receiveShadow = true;
  {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e3 = new THREE.Euler(0, 0, 0, "YXZ"), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color();
    planksList.forEach((pl, i) => {
      const e = pl.e, lx = (pl.u - 0.5) * 2 * e.hl;
      const y = e.y0 + (e.y1 - e.y0) * pl.u - e.sag * Math.sin(PI * pl.u);
      const dy = (e.y1 - e.y0) / (2 * e.hl) - (e.sag * PI * Math.cos(PI * pl.u)) / (2 * e.hl);
      e3.set(-Math.atan(dy), Math.atan2(e.tx, e.tz), (R() - 0.5) * 0.05, "YXZ");
      m.compose(p.set(e.cx + e.tx * lx, y - 0.04, e.cz + e.tz * lx), q.setFromEuler(e3), s.set(1 + (R() - 0.5) * 0.08, 1, 1));
      planks.setMatrixAt(i, m);
      planks.setColorAt(i, c.setHex(0x8a6a46).offsetHSL(0, 0, (R() - 0.5) * 0.1));
      const amp = Math.sin(PI * pl.u);
      plankSw[i * 4] = e.nx * amp; plankSw[i * 4 + 1] = 0; plankSw[i * 4 + 2] = e.nz * amp; plankSw[i * 4 + 3] = pl.b;
    });
    plankGeo.setAttribute("aSw", new THREE.InstancedBufferAttribute(plankSw, 4));
  }
  group.add(planks);
  {
    const mg = createMerger(THREE, ["aSx", "aSz", "aSb", "aSa"]);
    BR.forEach((e, bi) => {
      const deckY = (u) => e.y0 + (e.y1 - e.y0) * u - e.sag * Math.sin(PI * u);
      const at = (u, side, h) => new THREE.Vector3(e.cx + e.tx * (u - 0.5) * 2 * e.hl + e.nx * side * (e.hw + 0.12), deckY(u) + h, e.cz + e.tz * (u - 0.5) * 2 * e.hl + e.nz * side * (e.hw + 0.12));
      const ex = { aSx: e.nx, aSz: e.nz, aSb: bi, aSa: (x, y, z) => { const lx = (x - e.cx) * e.tx + (z - e.cz) * e.tz; return Math.sin(PI * clamp(lx / (2 * e.hl) + 0.5, 0, 1)); } };
      for (const side of [-1, 1]) {
        for (const h of [0.72, 0.05]) {
          const pts = [];
          for (let k = 0; k <= 24; k++) pts.push(at(k / 24, side, h - (h > 0.5 ? 0.08 * Math.sin(PI * k / 24) : 0)));
          mg.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.035, 5, false), null, 0xb49a6a, ex);
        }
        const n = Math.round((2 * e.hl) / 1.2);
        for (let k = 1; k < n; k++) {
          const u = k / n, a = at(u, side, 0.05), b = at(u, side, 0.7 - 0.08 * Math.sin(PI * u));
          const len = a.distanceTo(b);
          mg.add(new THREE.CylinderGeometry(0.018, 0.018, len, 4, 1, true), new THREE.Matrix4().makeTranslation((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), 0xa48a5a, ex);
        }
        for (const u of [0, 1]) {
          const a = at(u, side, -0.2);
          mg.add(lumpify(THREE, new THREE.CylinderGeometry(0.1, 0.13, 1.2, 6, 2), 0.02, 4, bi + side).translate(0, 0.55, 0), new THREE.Matrix4().makeTranslation(a.x, a.y, a.z), 0x5a4430, { aSx: 0, aSz: 0, aSb: bi, aSa: 0 });
        }
      }
    });
    const g = mg.build();
    const P = g.attributes.position, sw = new Float32Array(P.count * 4);
    const ax = g.attributes.aSx, az = g.attributes.aSz, ab = g.attributes.aSb, aa = g.attributes.aSa;
    for (let k = 0; k < P.count; k++) { const a = aa.getX(k); sw[k * 4] = ax.getX(k) * a; sw[k * 4 + 1] = 0; sw[k * 4 + 2] = az.getX(k) * a; sw[k * 4 + 3] = ab.getX(k); }
    g.setAttribute("aSw", new THREE.BufferAttribute(sw, 4));
    ["aSx", "aSz", "aSb", "aSa"].forEach((n) => g.deleteAttribute(n));
    const ropes = new THREE.Mesh(g, swayHook(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), "rope"));
    ropes.name = "a2peakRopes";
    group.add(ropes);
  }

  // checkpoint cairns (stones + a pole) and their flags (a waving cloth; white = not reached, leaf green = reached)
  const flagU = { uT: { value: 0 } };
  let cairns, flags;
  {
    const mg = createMerger(THREE, []);
    const st = (r, y, sx, sy) => lumpify(THREE, new THREE.IcosahedronGeometry(r, 1), r * 0.25, 3, y * 7).scale(sx, sy, sx).translate(0, y, 0);
    mg.add(st(0.42, 0.25, 1.2, 0.6), null, 0x7a7068);
    mg.add(st(0.32, 0.58, 1.1, 0.65), null, 0x8a8076);
    mg.add(st(0.22, 0.82, 1, 0.7), null, 0x6e665e);
    mg.add(new THREE.CylinderGeometry(0.035, 0.04, 1.9, 5).translate(0, 1.35, 0), null, 0x6a4a30);
    cairns = new THREE.InstancedMesh(mg.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), CP.length);
    cairns.name = "a2peakCairns"; cairns.castShadow = true; cairns.receiveShadow = true;
    const fg = new THREE.PlaneGeometry(0.75, 0.46, 6, 3).translate(0.375, 0, 0);
    const fm = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, side: THREE.DoubleSide });
    fm.onBeforeCompile = (sh) => {
      sh.uniforms.uT = flagU.uT;
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform float uT;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nfloat fk = position.x / 0.75; transformed.z += sin(uT * 7.0 - position.x * 6.0 + float(gl_InstanceID) * 1.3) * 0.12 * fk; transformed.y -= fk * fk * 0.05;");
    };
    fm.customProgramCacheKey = () => "a2flag";
    flags = new THREE.InstancedMesh(fg, fm, CP.length);
    flags.name = "a2peakFlags";
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1), c = new THREE.Color();
    CP.forEach((cp, i) => {
      const e = EL[cp.el];
      const x = cp.x - e.nx * (e.hw - 0.55), z = cp.z - e.nz * (e.hw - 0.55);
      cp.cx = x; cp.cz = z;
      q.setFromAxisAngle(p.set(0, 1, 0), Math.atan2(e.tx, e.tz) + PI / 2);
      m.compose(p.set(x, cp.y - 0.05, z), q, s);
      cairns.setMatrixAt(i, m);
      m.compose(p.set(x, cp.y + 2.0, z), q, s);
      flags.setMatrixAt(i, m);
      flags.setColorAt(i, c.setHex(0xf2efe6));
    });
  }
  group.add(cairns, flags);
  const flagCol = new THREE.Color();
  function setFlag(i, reached) { if (i < 0 || i >= CP.length) return; flags.setColorAt(i, flagCol.setHex(reached ? 0x4fae3c : 0xf2efe6)); flags.instanceColor.needsUpdate = true; }

  // ---------------------------------------------------------------- falling rocks + their shadows
  const NR = 10;
  const rockGeo = lumpify(THREE, new THREE.IcosahedronGeometry(0.55, 1), 0.18, 2.4, 11);
  const rocks = new THREE.InstancedMesh(rockGeo, new THREE.MeshStandardMaterial({ color: 0x6a6058, roughness: 0.95, flatShading: true }), NR);
  rocks.name = "a2peakRocks"; rocks.castShadow = true; rocks.frustumCulled = false;
  const shGeo = new THREE.CircleGeometry(1, 24).rotateX(-PI / 2);
  const shOp = new Float32Array(NR);
  shGeo.setAttribute("aOp", new THREE.InstancedBufferAttribute(shOp, 1));
  const shadows = new THREE.InstancedMesh(shGeo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    vertexShader: "attribute float aOp; varying float vOp; varying vec2 vP; void main(){ vOp = aOp; vP = position.xz; vec4 p = vec4(position, 1.0);\n#ifdef USE_INSTANCING\n p = instanceMatrix * p;\n#endif\n gl_Position = projectionMatrix * modelViewMatrix * p; }",
    fragmentShader: "varying float vOp; varying vec2 vP; void main(){ float r = length(vP); float a = (1.0 - smoothstep(0.55, 1.0, r)) * vOp; float ring = smoothstep(0.86, 0.93, r) * (1.0 - smoothstep(0.95, 1.0, r)) * vOp; gl_FragColor = vec4(mix(vec3(0.03, 0.02, 0.02), vec3(1.0, 0.35, 0.2), ring), max(a * 0.75, ring * 0.8)); }",
  }), NR);
  shadows.name = "a2peakRockShadows"; shadows.frustumCulled = false; shadows.renderOrder = 2;
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < NR; i++) { rocks.setMatrixAt(i, ZERO); shadows.setMatrixAt(i, ZERO); }
  group.add(rocks, shadows);
  const rk = { phase: new Float32Array(ROCKS.length), live: new Uint8Array(ROCKS.length), slot: new Int8Array(ROCKS.length).fill(-1) };

  // ---------------------------------------------------------------- clouds round the waist, snow up high
  const cloudU = { tN: { value: tN }, uT: { value: 0 }, uCam: { value: new THREE.Vector3() }, uK: { value: 1 } };
  function cloudLayer(y, scale, col, shade, k, name) {
    const g = new THREE.RingGeometry(Math.max(4, mountR(y) - 3), 1200, 96, 6).rotateX(-PI / 2).translate(0, y, 0);
    const mat = new THREE.ShaderMaterial({
      uniforms: { tN: cloudU.tN, uT: cloudU.uT, uCam: cloudU.uCam, uK: cloudU.uK, uCol: { value: new THREE.Color(col) }, uShade: { value: new THREE.Color(shade) }, uA: { value: k }, uS: { value: scale } },
      transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
      vertexShader: "varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }",
      fragmentShader: `uniform sampler2D tN; uniform float uT, uK, uA, uS; uniform vec3 uCol, uShade, uCam; varying vec3 vW;
        void main(){
          vec2 p = vW.xz * uS + vec2(uT * 0.0035, uT * 0.0012);
          float n = texture2D(tN, p).r * 0.62 + texture2D(tN, p * 2.9 + 0.37).g * 0.38;
          float a = smoothstep(0.4, 0.66, n);
          float r = length(vW.xz);
          a *= 1.0 - smoothstep(650.0, 1150.0, r);
          float dc = length(vW - uCam);
          a *= smoothstep(1.5, 16.0, dc);
          vec3 c = mix(uShade, uCol, smoothstep(0.42, 0.85, n));
          gl_FragColor = vec4(c, a * uA * uK);
          #include <colorspace_fragment>
        }`,
    });
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = name; mesh.renderOrder = 3; mesh.frustumCulled = false;
    group.add(mesh);
    return mesh;
  }
  const clouds = [cloudLayer(CLOUD_Y, 0.0042, 0xffffff, 0xb8c0cc, 0.92, "a2peakClouds"), cloudLayer(CLOUD_Y - 5, 0.0026, 0xe8ecf2, 0x9aa2b0, 0.6, "a2peakClouds2")];
  const snow = particleCloud(THREE, { uTime: cloudU.uT }, { count: 520, box: 22, kind: 0, color: 0xffffff, size: 0.07, seed: 20, name: "a2peakSnow" });
  snow.setOn(0);
  group.add(snow.points);

  // ---------------------------------------------------------------- the village (huts, the fire, a few props)
  const HUTS = 20;
  const hutSpots = [];
  for (let i = 0; i < HUTS; i++) {
    const a = i * 2.39996 + 0.6, r = 8 + 9.5 * Math.sqrt((i + 0.5) / HUTS) + (i % 3) * 0.6;
    hutSpots.push({ x: VILLAGE.x + Math.sin(a) * r, z: VILLAGE.z + Math.cos(a) * r, yaw: a + PI, s: 0.85 + ((i * 7) % 5) * 0.07 });
  }
  // keep the north side (the walk out to the mountain) clear
  for (const h of hutSpots) { const dx = h.x - VILLAGE.x, dz = h.z - VILLAGE.z; if (dz > 4 && Math.abs(dx) < 4.5) { h.x += dx < 0 ? -5 : 5; } }
  let huts, hutN = 6, hutShown = 0;
  const hutPop = new Float32Array(HUTS);
  const hutCols = [];
  {
    const mg = createMerger(THREE, []);
    mg.add(lumpify(THREE, new THREE.CylinderGeometry(1.25, 1.4, 1.1, 12, 2, true), 0.05, 2, 3).translate(0, 0.55, 0), null, 0x8a6a48);
    mg.add(lumpify(THREE, new THREE.ConeGeometry(1.85, 1.7, 12, 2), 0.08, 2, 5).translate(0, 1.85, 0), null, 0xc8a85a);
    mg.add(new THREE.CircleGeometry(1.24, 12).rotateX(-PI / 2).translate(0, 0.02, 0), null, 0x5a4430);
    mg.add(new THREE.PlaneGeometry(0.62, 0.78).translate(0, 0.4, 1.27), null, 0x2a1e16);
    huts = new THREE.InstancedMesh(mg.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide }), HUTS);
    huts.name = "a2peakHuts"; huts.castShadow = true; huts.receiveShadow = true;
    for (let i = 0; i < HUTS; i++) huts.setMatrixAt(i, ZERO);
  }
  group.add(huts);
  const hutM = new THREE.Matrix4(), hutQ = new THREE.Quaternion(), hutP = new THREE.Vector3(), hutS = new THREE.Vector3(), hutY = new THREE.Vector3(0, 1, 0);
  function writeHut(i) {
    const h = hutSpots[i], k = hutPop[i];
    if (k <= 0.001) { huts.setMatrixAt(i, ZERO); return; }
    const sc = h.s * (k < 1 ? smooth(k) * (1 + 0.18 * Math.sin(PI * k)) : 1);
    hutQ.setFromAxisAngle(hutY, h.yaw);
    huts.setMatrixAt(i, hutM.compose(hutP.set(h.x, 0, h.z), hutQ, hutS.set(sc, sc * (0.6 + 0.4 * smooth(k)), sc)));
  }
  function setHuts(n, instant) {
    hutN = clamp(n | 0, 0, HUTS);
    for (let i = 0; i < HUTS; i++) { if (instant) hutPop[i] = i < hutN ? 1 : 0; writeHut(i); }
    huts.instanceMatrix.needsUpdate = true;
    hutShown = hutN;
  }
  void hutCols;
  // the fire pit (stones, logs, benches) + the flames (crossed cards) + the glow
  const fireU = { uT: { value: 0 }, uK: { value: 1 } };
  {
    const mg = createMerger(THREE, []);
    for (let k = 0; k < 9; k++) { const a = (k / 9) * TAU; mg.add(lumpify(THREE, new THREE.IcosahedronGeometry(0.22, 0), 0.05, 3, k), new THREE.Matrix4().makeTranslation(Math.sin(a) * 0.75, 0.12, Math.cos(a) * 0.75), 0x6a6460); }
    for (let k = 0; k < 4; k++) mg.add(new THREE.CylinderGeometry(0.07, 0.08, 1.0, 6), new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(PI / 2 - 0.35, (k / 4) * TAU, 0)).setPosition(0, 0.22, 0), 0x3a2418);
    for (let k = 0; k < 3; k++) { const a = (k / 3) * TAU + 0.4; mg.add(new THREE.CylinderGeometry(0.22, 0.22, 2.0, 8).rotateZ(PI / 2).rotateY(a + PI / 2), new THREE.Matrix4().makeTranslation(Math.sin(a) * 2.6, 0.2, Math.cos(a) * 2.6), 0x6a4a30); }
    // drying racks and a pile of leaf beds round the edge
    for (let k = 0; k < 3; k++) {
      const a = 2.2 + k * 1.6, x = Math.sin(a) * 6.5, z = Math.cos(a) * 6.5;
      mg.add(new THREE.CylinderGeometry(0.05, 0.05, 1.3, 5).translate(-0.7, 0.65, 0), new THREE.Matrix4().makeRotationY(a).setPosition(x, 0, z), 0x5a3e28);
      mg.add(new THREE.CylinderGeometry(0.05, 0.05, 1.3, 5).translate(0.7, 0.65, 0), new THREE.Matrix4().makeRotationY(a).setPosition(x, 0, z), 0x5a3e28);
      mg.add(new THREE.CylinderGeometry(0.04, 0.04, 1.5, 5).rotateZ(PI / 2).translate(0, 1.25, 0), new THREE.Matrix4().makeRotationY(a).setPosition(x, 0, z), 0x5a3e28);
      mg.add(new THREE.PlaneGeometry(1.2, 0.5).translate(0, 0.95, 0), new THREE.Matrix4().makeRotationY(a).setPosition(x, 0, z), 0x6a8a3a);
    }
    const pit = new THREE.Mesh(mg.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }));
    pit.position.set(VILLAGE.x, 0, VILLAGE.z); pit.name = "a2peakFirePit"; pit.castShadow = true; pit.receiveShadow = true;
    group.add(pit);
    const fg = new THREE.PlaneGeometry(0.9, 1.3, 1, 4).translate(0, 0.62, 0);
    const g2 = fg.clone().rotateY(PI / 2);
    const mgF = createMerger(THREE, []); mgF.add(fg, null, 0xffffff); mgF.add(g2, null, 0xffffff);
    const flame = new THREE.Mesh(mgF.build(), new THREE.ShaderMaterial({
      uniforms: { uT: fireU.uT, uK: fireU.uK, tN: { value: tN } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: "varying vec2 vU; void main(){ vU = vec2(position.x + position.z, position.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `uniform float uT, uK; uniform sampler2D tN; varying vec2 vU;
        void main(){ float h = clamp(vU.y / 1.3, 0.0, 1.0); float n = texture2D(tN, vec2(vU.x * 0.8, vU.y * 0.6 - uT * 0.9)).r;
          float w = (1.0 - h) * 0.45 + 0.05; float a = smoothstep(w, w * 0.3, abs(vU.x + (n - 0.5) * 0.3 * h)) * smoothstep(1.0, 0.25, h + (n - 0.5) * 0.5);
          vec3 c = mix(vec3(1.0, 0.85, 0.4), vec3(1.0, 0.3, 0.05), h); gl_FragColor = vec4(c * a * 1.4 * uK, 1.0); }`,
    }));
    flame.position.set(VILLAGE.x, 0.1, VILLAGE.z); flame.name = "a2peakFlame"; flame.renderOrder = 4;
    group.add(flame);
  }

  // ---------------------------------------------------------------- the red portal on the summit
  const portal = createRedPortal(THREE, { tN });
  const PORTAL = { x: 0, y: YSUM, z: 0, yaw: C.thEnd + PI };
  // a little way in from the plateau edge, facing the arrival
  {
    const a = C.thEnd + 0.15, r = RPLAT * 0.35;
    PORTAL.x = Math.sin(a) * r * -1; PORTAL.z = Math.cos(a) * r * -1;
    const lastE = EL[EL.length - 1];
    const ex = lastE.cx + lastE.tx * lastE.hl, ez = lastE.cz + lastE.tz * lastE.hl;
    PORTAL.yaw = Math.atan2(ex - PORTAL.x, ez - PORTAL.z);
    PORTAL.arrive = { x: ex - lastE.nx * 1.4, z: ez - lastE.nz * 1.4 };
  }
  portal.place(PORTAL.x, PORTAL.y, PORTAL.z, PORTAL.yaw, 1);
  group.add(portal.group);
  // the standing stones round the portal block the walk; the portal itself is walked INTO
  const colliders = [];
  for (const st of portal.stones) colliders.push({ x: PORTAL.x + st.x, z: PORTAL.z + st.z, r: st.r, on: true, portal: 1 });
  for (const h of hutSpots) colliders.push({ x: h.x, z: h.z, r: 1.35 * h.s, on: false, hut: 1 });
  colliders.push({ x: VILLAGE.x, z: VILLAGE.z, r: 0.9, on: true });
  for (const cp of CP) colliders.push({ x: cp.cx, z: cp.cz, r: 0.42, on: true });

  // ---------------------------------------------------------------- the crowd's places (tribe.js village spots)
  const spots = [];
  for (let i = 0; i < 36; i++) {
    const a = i * 2.39996 + 0.3, r = 3.2 + 12.5 * Math.sqrt((i + 0.5) / 36);
    let x = VILLAGE.x + Math.sin(a) * r, z = VILLAGE.z + Math.cos(a) * r;
    for (const h of hutSpots) { const dx = x - h.x, dz = z - h.z, d = Math.hypot(dx, dz); if (d < 1.9) { x = h.x + (dx / (d || 1)) * 1.9; z = h.z + (dz / (d || 1)) * 1.9; } }
    const kinds = ["idle", "idle", "sit", "eat", "idle", "work", "sleep"];
    spots.push({ x, z, yaw: Math.atan2(VILLAGE.x - x, VILLAGE.z - z), kind: kinds[i % 7] });
  }

  // ---------------------------------------------------------------- per-frame state
  let time = 0, section = 0, assist = 0;
  const wind = { phase: 0, t: 0, k: 0, x: 0, z: 0, str: 0, mode: "", on: false, warnings: 0, gusts: 0 };
  const ice = { mx: 0, mz: 0, on: false };
  let camRefY = 0, camFreeze = false, camFX = 0, camFY = 0, camFZ = 0;
  let seasonS = -1;
  const sc0 = new THREE.Color(), sc1 = new THREE.Color();
  const SEAS = [[0.95, 1.12, 0.82, 0], [0.85, 1.0, 0.72, 0], [1.55, 0.92, 0.42, 0], [0.92, 0.93, 0.98, 0.9]];
  function setSeason(s) {
    if (s === seasonS) return;
    seasonS = s;
    if (s < 0) { SEASON.uLeaf.value.setRGB(1, 1, 1); SEASON.uSnow.value = 0; return; }
    const f = ((s % 4) + 4) % 4, i = Math.floor(f), k = smooth(f - i), a = SEAS[i], b = SEAS[(i + 1) % 4];
    sc0.setRGB(a[0], a[1], a[2]); sc1.setRGB(b[0], b[1], b[2]);
    SEASON.uLeaf.value.copy(sc0).lerp(sc1, k);
    SEASON.uSnow.value = a[3] + (b[3] - a[3]) * k;
  }
  setSeason(-1);

  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e4 = new THREE.Euler(), v4 = new THREE.Vector3(), s4 = new THREE.Vector3();
  function rockWrite(slot, x, y, z, rot, sc) { q4.setFromEuler(e4.set(rot, rot * 0.7, rot * 0.3)); rocks.setMatrixAt(slot, m4.compose(v4.set(x, y, z), q4, s4.set(sc, sc, sc))); }
  function shadowWrite(slot, x, y, z, r, op) { q4.identity(); shadows.setMatrixAt(slot, m4.compose(v4.set(x, y + 0.04, z), q4, s4.set(r, 1, r))); shOp[slot] = op; }
  const FALL_H = 22, GRAV = 17, FALL_T = Math.sqrt((2 * FALL_H) / GRAV);
  function updateRocks(dt, px, pz) {
    let used = 0;
    const sec = SEC[section];
    const warnExtra = assist >= 4 ? 0.45 : 0, perExtra = assist >= 4 ? 1.0 : 0;
    for (let i = 0; i < NR; i++) { rocks.setMatrixAt(i, ZERO); shadows.setMatrixAt(i, ZERO); shOp[i] = 0; }
    if (world.rocksOn && sec && sec.rocks.length) {
      for (let j = 0; j < sec.rocks.length && used < NR; j++) {
        const T = ROCKS[sec.rocks[j]];
        const d = Math.hypot(T.x - px, T.z - pz);
        if (d > 26) { rk.live[T.i] = 0; continue; }
        const per = T.per + perExtra + warnExtra;
        if (!rk.live[T.i]) { rk.live[T.i] = 1; rk.phase[T.i] = (T.ph + time) % per; if (per - rk.phase[T.i] < FALL_T + 0.6) rk.phase[T.i] = 0; }
        const was = rk.phase[T.i];
        let ph = was + dt;
        const slot = used++;
        if (ph >= per) {
          ph -= per;
          if (world.onRock) world.onRock(T);
        }
        rk.phase[T.i] = ph;
        const left = per - ph, W = FALL_T + 0.5 + warnExtra;
        if (per - was >= FALL_T && left < FALL_T && world.onRockFall) world.onRockFall(T);
        if (left < W) {
          const k = 1 - left / W;
          shadowWrite(slot, T.x, T.y, T.z, 0.35 + 0.95 * smooth(k), 0.25 + 0.75 * k);
          if (left < FALL_T) {
            const tf = left; // seconds until impact
            const y = T.y + 0.5 * GRAV * tf * tf + 0.5;
            const inward = tf / FALL_T * 4;
            rockWrite(slot, T.x - T.nx * inward, y, T.z - T.nz * inward, time * 3 + T.i, 1 + (T.i % 3) * 0.15);
          }
        } else if (ph < 1.4) {
          // bounced: it tumbles out over the edge and away
          const t = ph;
          rockWrite(slot, T.x + T.nx * t * 4.5, T.y + 0.5 + 3.2 * t - 8.5 * t * t, T.z + T.nz * t * 4.5, time * 5 + T.i, (1 + (T.i % 3) * 0.15) * (1 - smooth((t - 1.0) / 0.4)));
        }
      }
    }
    rocks.instanceMatrix.needsUpdate = true; shadows.instanceMatrix.needsUpdate = true;
    shGeo.attributes.aOp.needsUpdate = true;
  }
  function updateWind(dt, px, pz) {
    const sec = SEC[section], W = world.windOn && sec ? sec.wind : null;
    if (!W) { wind.on = false; wind.phase = 0; wind.k += (0 - wind.k) * Math.min(1, dt * 3); wind.str = 0; return; }
    wind.on = true; wind.mode = W.mode;
    const calm = W.calm + (assist >= 4 ? 1.2 : 0), warn = 1.3, gust = 2.1;
    wind.t += dt;
    if (wind.phase === 0 && wind.t > calm) { wind.phase = 1; wind.t = 0; wind.warnings++; if (world.onWind) world.onWind(1); }
    else if (wind.phase === 1 && wind.t > warn) { wind.phase = 2; wind.t = 0; wind.gusts++; if (world.onWind) world.onWind(2); }
    else if (wind.phase === 2 && wind.t > gust) { wind.phase = 0; wind.t = 0; if (world.onWind) world.onWind(0); }
    const want = wind.phase === 2 ? Math.pow(Math.sin(PI * clamp(wind.t / gust, 0, 1)), 0.5) : wind.phase === 1 ? 0.12 : 0;
    wind.k += (want - wind.k) * Math.min(1, dt * 6);
    wind.str = W.str * (assist >= 8 ? 0.35 : assist >= 4 ? 0.6 : 1);
    // direction: out over the edge (ledges) or back along the bridge (headwind)
    if (W.mode === "back") {
      let e = null;
      for (let i = sec.first; i <= sec.last; i++) if (EL[i].k === "bridge") { e = EL[i]; break; }
      if (e) { wind.x = -e.tx; wind.z = -e.tz; }
    } else {
      const r = Math.hypot(px, pz) || 1;
      wind.x = px / r; wind.z = pz / r;
    }
  }
  function sectionOfPiece(i) { return i >= 0 ? EL[i].s : -1; }

  const world = {
    name: "a2peak", group, maxStep: 0.5, swim: false, fallOff: true, coyote: 0.12, killY: -50,
    env: null, colliders,
    P: { village: VILLAGE, start: START, spots, hutSpots, portal: PORTAL, ysum: YSUM, rplat: RPLAT, cloudY: CLOUD_Y },
    EL, CP, SEC, ROCKS, portal, sky: SKY, clouds, snow, huts,
    rocksOn: false, windOn: false,
    onRock: null, onWind: null, onFall: null,
    wind, ice,
    get section() { return section; },
    setSection(i) { if (i !== section) { section = clamp(i | 0, 0, SEC.length - 1); wind.phase = 0; wind.t = 0; for (let k = 0; k < rk.live.length; k++) rk.live[k] = 0; } },
    get assist() { return assist; },
    set assist(v) { assist = v | 0; },
    heightAt, pieceAt, kindAt, sectionOfPiece,
    get lastKind() { return lastKind; },
    snowForce: 0, onRockFall: null, onIceStep: null,
    waterAt() { return -Infinity; },
    mountR,
    setFlag, setSeason, setHuts,
    get huts() { return hutN; },
    fire: fireU,
    camHold(on, x, y, z) { camFreeze = !!on; if (on) { camFX = x; camFY = y; camFZ = z; } },
    get camRefY() { return camRefY; },
    set camRefY(v) { camRefY = v; },
    camFix: true,
    hutColliders(on) { for (const c of colliders) if (c.hut) c.on = !!on; },
    // carryAt (A6): wind gusts push, ice keeps your momentum (grounded only; the level pushes in the air)
    carryAt(x, z, out) {
      const P = ctx.player, dt = ctx.time.dt || 0;
      let hit = false;
      if (wind.on && wind.k > 0.02) {
        // standing still braces you against the gust (what the hint tells you to do): only a fifth of the push gets through
        const brace = P.speed < 0.4 ? 0.2 : 1;
        out.dx += wind.x * wind.str * wind.k * brace * dt; out.dz += wind.z * wind.str * wind.k * brace * dt; hit = true;
      }
      const i = pieceAt(x, z);
      if (i >= 0 && EL[i].k === "ice") {
        const vx = Math.sin(P.yaw) * P.speed, vz = Math.cos(P.yaw) * P.speed;
        if (!ice.on) { ice.on = true; ice.mx = vx; ice.mz = vz; }
        const grip = assist >= 8 ? 4.5 : 2.2;
        const k = Math.min(1, grip * dt);
        ice.mx += (vx - ice.mx) * k; ice.mz += (vz - ice.mz) * k;
        out.dx += (ice.mx - vx) * 0.85 * dt; out.dz += (ice.mz - vz) * 0.85 * dt;
        hit = true;
      } else ice.on = false;
      return hit;
    },
    onFootstep(wx, wz, strength, fi, wet, pan) {
      const i = pieceAt(wx, wz), k = i >= 0 ? EL[i].k : "";
      const A = ctx.audio;
      if (k === "bridge") A.step("wood", strength * 0.7, pan);
      else if (k === "ice") { if (world.onIceStep) world.onIceStep(strength, pan); else A.step("rock", strength * 0.5, pan); }
      else if (lastKind === 3 || (k && EL[i].s >= 6)) A.step("ash", strength * 0.6, pan);
      else if (k) A.step("rock", strength * 0.6, pan);
      else A.step("dirt", strength * 0.6, pan);
    },
    onLand(x, z, h, impact) { const A = ctx.audio; const i = pieceAt(x, z); A.step(i >= 0 && EL[i].k === "bridge" ? "wood" : "rock", 0.5 + impact * 0.6, 0); if (impact > 0.5 && ctx.fx.dust) ctx.fx.dust(x, h, z, impact * 0.5); },
    onEnv(o) {
      // the sky dome follows the engine's env: its top from the background, the horizon from the fog, glow toward the sun
      SKY.u.uTop.value.copy(o.bg); SKY.u.uHor.value.copy(o.fog); SKY.u.uBot.value.copy(o.fog).multiplyScalar(0.7);
      SKY.u.uGlowCol.value.copy(o.sunC); SKY.u.uGlowDir.value.copy(o.dir);
      SKY.u.uGlowK.value = clamp(0.9 - o.dir.y, 0.15, 0.9);
    },
    reset() {
      section = 0; assist = 0; time = 0;
      wind.phase = 0; wind.t = 0; wind.k = 0; wind.on = false; wind.warnings = 0; wind.gusts = 0;
      ice.on = false; camFreeze = false;
      world.rocksOn = false; world.windOn = false;
      for (let i = 0; i < rk.live.length; i++) rk.live[i] = 0;
      for (let i = 0; i < CP.length; i++) setFlag(i, false);
      setSeason(-1); setHuts(6, true);
      portal.reset(); portal.place(PORTAL.x, PORTAL.y, PORTAL.z, PORTAL.yaw, 1);
      snow.setOn(0); cloudU.uK.value = 1;
      fireU.uK.value = 1;
      updateRocks(0, 1e4, 1e4);
    },
    freeze: false,
    update(dt, t, fx, fz) {
      const cam = ctx.camera;
      const frozen = world.freeze;
      if (!frozen) { time += dt; cloudU.uT.value = time; flagU.uT.value = time; fireU.uT.value = time; }
      SKY.mesh.position.copy(cam.position);
      cloudU.uCam.value.copy(cam.position);
      snow.follow(cam);
      if (!frozen) {
        updateRocks(dt, fx, fz);
        updateWind(dt, fx, fz);
        const sw = Math.sin(time * 1.3) * 0.04;
        swayU.value.set(sw + (section === 2 ? 0.02 * Math.sin(time * 2.1) : 0), sw * 0.6 + wind.k * 0.22 * Math.sin(time * 2.7) + (section === 4 ? 0.03 * Math.sin(time * 1.7) : 0));
      }
      // huts popping up (the time-lapse)
      let dirty = false;
      for (let i = 0; i < HUTS; i++) {
        const want = i < hutN ? 1 : 0;
        if (hutPop[i] !== want) { hutPop[i] = want > hutPop[i] ? Math.min(1, hutPop[i] + dt * 2.5) : Math.max(0, hutPop[i] - dt * 2.5); writeHut(i); dirty = true; }
      }
      if (dirty) huts.instanceMatrix.needsUpdate = true;
      portal.update(frozen ? 0 : dt, time, cam);
      // snow and cloud thickness by height
      const P = ctx.player;
      const hy = cam.position.y;
      snow.setOn(Math.max(clamp((hy - (CLOUD_Y + 10)) / 12, 0, 1), world.snowForce || 0) * (world.snowK === undefined ? 1 : world.snowK));
      if (world.camFix && !ctx.cinema.playing && ctx.world === world) camFix(dt, ctx.cam, P);
    },
    snowK: 1,
  };
  // the camera: follow the last ground (never the slope far below a gap), and never into the mountain
  function camFix(dt, cam, player) {
    const floorV = ctx.floorAt(player.x, player.z), gy = Math.max(floorV, -0.3);
    const T = gy + Math.max(0, player.y - gy) * 0.35 + 0.38;
    const ky = Math.min(1, dt * 5), kx = Math.min(1, dt * 11);
    if (camFreeze) {
      if (kx < 0.99) { cam.tx = (camFX - player.x * kx) / (1 - kx); cam.tz = (camFZ - player.z * kx) / (1 - kx); }
      if (ky < 0.99) cam.ty = (camFY - T * ky) / (1 - ky);
      return;
    }
    if (player.grounded) camRefY = player.y;
    const want = camRefY + Math.max(0, player.y - camRefY) * 0.35 + 0.38;
    const D = cam.ty + (want - cam.ty) * ky;
    if (ky < 0.99) cam.ty = (D - T * ky) / (1 - ky);
    // never inside the rock: pull the camera in (and swing it outward) when its spot would be in the mountain
    const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    const tx = cam.tx, tz = cam.tz, ty = D;
    const inside = (d) => { const x = tx - Math.sin(cam.yaw) * cp * d, z = tz - Math.cos(cam.yaw) * cp * d, y = ty + sp * d; return y < YSUM + 1 && Math.hypot(x, z) < mountR(y) + 0.6; };
    if (inside(cam.dist)) {
      let lo = 0.9, hi = cam.dist;
      for (let k = 0; k < 6; k++) { const mid = (lo + hi) / 2; if (inside(mid)) hi = mid; else lo = mid; }
      cam.dist = Math.max(1.1, lo);
      if (cam.manualT <= 0) {
        const r = Math.hypot(tx, tz) || 1, nx = tx / r, nz = tz / r;
        const s = -Math.cos(cam.yaw) * nx + Math.sin(cam.yaw) * nz;
        cam.yaw += (s >= 0 ? 1 : -1) * dt * 1.4;
      }
    }
  }

  // warm: everything that hides needs its shader compiled behind the title card
  world.warm = () => {
    const rv = rocks.count; snow.points.visible = true;
    return () => { rocks.count = rv; snow.setOn(0); };
  };
  setHuts(6, true);
  updateRocks(0, 1e4, 1e4);
  return world;
}
