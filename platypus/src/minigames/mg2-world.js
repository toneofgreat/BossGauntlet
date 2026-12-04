// mg2-world.js - MINIGAME 2 "PLATYPUS WORLD": the WORLD MAP diorama (MINIGAMES.md Part B M2). Shared key "mg2world".
// createMg2World(ctx) -> world (LEVELS.md A4b) + the map's own pieces. Pure game module: no DOM, no listeners, no
// per-frame allocation; everything is built ONCE (the height grid, the land mesh, the instanced towns).
//
// The map: 120 x 70 m of shallow sea (wading allowed; the level makes it 20 % slower) with SIX continents (noise-edged
// blobs, vertex-coloured by biome: grass, snow, desert, forest, jungle, outback) joined by land bridges. 30 PLACES on
// them: 18 towns (8 tiny houses), 9 cities (towers), 3 megacities (skyscrapers under a glass DOME). The platypus is a
// GIANT here: houses are 0.25 m, people (the transform kit's pawns, placed by the level) 0.13 m.
//
//   world.PLACES[i]        { i, kind: "town" | "city" | "mega", x, z, y, cont, name, r (footprint), people, houses: [i0, i1),
//                            towers: [i0, i1), col (its collider) }
//   world.CONTS[c]         { name, biome, places: [i...], cx, cz }
//   world.contAt(x, z)     the continent under that point, -1 in the sea / on a bridge
//   world.peopleSpots(i, n, rnd) -> [{ x, z, yaw }]   where the people of place i stand
//   world.turnPlace(i, quiet)  the wave: roofs go platypus-bill dark, bills pop out, towers go brown, the land around it
//                              turns brown-and-cream (a spreading circle with a pink rim)
//   world.fillCont(c, quiet)   the whole continent fills brown-and-cream from its middle
//   world.fillAll(k)           0..1 every bit of land (the finale)
//   world.popDome(i, quiet) / world.domeFlash(i) / world.domeOn(i)
//   world.beamOn(i, on)    the tall glowing beam over an unturned place (the child always sees where to go)
//   world.reset()          everything back to the untouched planet
//   world.update(dt)       (the engine calls it with the scaled dt)
// Draw calls: land 1, sea 1, houses 2, bills 1, towers 1, trees 1, beams 1, domes <= 3, clouds 1 (+ shadow casters).

const PI = Math.PI, TAU = PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export const MAP = { x0: -60, x1: 60, z0: -35, z1: 35 };
export const CONTS = [
  { name: "MEADOWIA", biome: "grass", blobs: [[-4, 0, 12], [6, 4, 9]] },
  { name: "FROSTIA", biome: "snow", blobs: [[-22, 25, 8], [-8, 27, 9], [7, 25, 8]] },
  { name: "SANDARA", biome: "desert", blobs: [[-8, -23, 9], [8, -24, 9]] },
  { name: "WESTWOOD", biome: "forest", blobs: [[-42, 8, 10], [-38, -8, 9]] },
  { name: "JUNGLIA", biome: "jungle", blobs: [[30, -10, 9], [40, 0, 9]] },
  { name: "DOWNUNDA", biome: "outback", blobs: [[44, 22, 9], [52, 18, 8]] },
];
const BRIDGES = [[-4, 10, -8, 19.5, 2.1], [0, -9, 0, -20, 2.1], [-14, -1, -36, 2, 2.1], [13, 1, 24, -6, 2.1], [42, 4, 47, 13, 2.1]];
// [kind, x, z, continent, name]
const PLACE_LIST = [
  ["town", -11, -3, 0, "Puddleton"], ["town", -4, 8, 0, "Little Splash"], ["town", 9, 8, 0, "Muddyford"],
  ["city", 1, -1, 0, "Big Meadow City"], ["city", 10, -3, 0, "Port Paddle"],
  ["town", -24, 24, 1, "Icicle End"], ["town", -12, 31, 1, "Snowbottom"], ["town", 9, 27, 1, "Frostbite Hill"],
  ["city", 1, 23, 1, "Chilly City"], ["mega", -11, 22.5, 1, "MEGA BRRRLIN"],
  ["town", -13, -20, 2, "Dusty Doo"], ["town", -4, -29, 2, "Camel Corner"], ["town", 13, -29, 2, "Sandy Socks"],
  ["city", -2, -21, 2, "Cactopolis"], ["city", 9, -20, 2, "Dune Town City"],
  ["town", -47, 12, 3, "Pinecone Point"], ["town", -35, 12, 3, "Mossy Knees"], ["town", -43, -12, 3, "Owlsbury"],
  ["city", -46, 0, 3, "Timberton"], ["mega", -35, -3, 3, "MEGA WOODYORK"],
  ["town", 26, -16, 4, "Vine Village"], ["town", 36, -14, 4, "Monkey Muddle"], ["town", 44, 4, 4, "Banana Bend"],
  ["city", 30, -6, 4, "Junglopolis"], ["city", 40, -3, 4, "Parrot Port"],
  ["town", 37, 24, 5, "Billabong"], ["town", 47, 28, 5, "Wombat Waddle"], ["town", 55, 21, 5, "Kanga Corner"],
  ["city", 52, 12, 5, "Boomerang Bay"], ["mega", 44, 19, 5, "MEGA PLATYDNEY"],
];
const FOOT = { town: 1.6, city: 2.2, mega: 2.7 };
const PLATEAU = { town: 2.3, city: 2.9, mega: 3.7 };
const BIOME_COL = { grass: 0x86c96a, snow: 0xeef3f8, desert: 0xe7c67c, forest: 0x5c9e52, jungle: 0x45a04e, outback: 0xd99258 };
const TREE_COL = { grass: [0x4f9a45, 0x5fae4c], snow: [0x2f6d4a, 0x3d7a55], desert: [0x7fae4a, 0x92b856], forest: [0x2f7a3a, 0x3d8a3f, 0x4a9445], jungle: [0x2a8a3c, 0x3aa046, 0x2f9a5a], outback: [0x8a9a4a, 0x9aa858] };
const TREES = { grass: 55, snow: 70, desert: 22, forest: 150, jungle: 150, outback: 34 };
const HOUSE_WALL = [0xfff4e0, 0xffe0e6, 0xdcefff, 0xfff1b8, 0xe6ffe0, 0xf3e6ff];
const HOUSE_ROOF = [0xd8574a, 0x4a78c8, 0xc8743a, 0x5aa05a, 0xb04a7a];
const TOWER_COL = [0xcfd8e2, 0xb8c8d8, 0xe2d6c4, 0xa8b8cc, 0xd8e0ea];
const FUR = 0x7a5436, BILL = 0x2c2a2e;

function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function hash2(x, z) { let h = Math.imul(x | 0, 374761393) + Math.imul(z | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function vnoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash2(xi, zi), b = hash2(xi + 1, zi), c = hash2(xi, zi + 1), d = hash2(xi + 1, zi + 1);
  return lerp(lerp(a, b, u), lerp(c, d, u), v) * 2 - 1;
}
function fbm(x, z) { return vnoise(x, z) * 0.55 + vnoise(x * 2.1 + 17, z * 2.1 - 9) * 0.3 + vnoise(x * 4.3 - 5, z * 4.3 + 23) * 0.15; }
function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz;
  const t = L > 0 ? clamp(((px - ax) * dx + (pz - az) * dz) / L, 0, 1) : 0;
  return Math.hypot(px - ax - dx * t, pz - az - dz * t);
}

export function createMg2World(ctx) {
  const THREE = ctx.THREE;
  const group = new THREE.Group();
  group.name = "mg2world";
  const R = rng(20260212);

  // ===================================================================================================== the height grid
  const GX0 = -64, GZ0 = -38, STEP = 0.5, NX = 257, NZ = 153;
  const H = new Float32Array(NX * NZ), CI = new Int8Array(NX * NZ);
  const PLACES = PLACE_LIST.map((p, i) => ({ i, kind: p[0], x: p[1], z: p[2], cont: p[3], name: p[4], r: FOOT[p[0]], y: 0, houses: [0, 0], towers: [0, 0], col: null, people: p[0] === "town" ? 16 : p[0] === "city" ? 40 : 80 }));
  const CONT = CONTS.map((c) => { let sx = 0, sz = 0, sw = 0; for (const b of c.blobs) { sx += b[0] * b[2]; sz += b[1] * b[2]; sw += b[2]; } return { name: c.name, biome: c.biome, blobs: c.blobs, cx: sx / sw, cz: sz / sw, places: [] }; });
  for (const p of PLACES) CONT[p.cont].places.push(p.i);
  // snow peaks / hills (never on a place)
  const PEAKS = [];
  {
    const r2 = rng(77);
    for (let c = 0; c < CONT.length; c++) {
      const C = CONT[c], n = C.biome === "snow" ? 9 : C.biome === "forest" || C.biome === "jungle" ? 4 : C.biome === "outback" ? 2 : 2;
      for (let k = 0, tries = 0; k < n && tries < 200; tries++) {
        const b = C.blobs[Math.floor(r2() * C.blobs.length)], a = r2() * TAU, rr = Math.sqrt(r2()) * b[2] * 0.75;
        const x = b[0] + Math.sin(a) * rr, z = b[1] + Math.cos(a) * rr;
        if (PLACES.some((p) => Math.hypot(p.x - x, p.z - z) < PLATEAU[p.kind] + 3.2)) continue;
        if (PEAKS.some((q) => Math.hypot(q.x - x, q.z - z) < 3.5)) continue;
        const h = C.biome === "snow" ? 1.6 + r2() * 1.6 : C.biome === "outback" ? 1.0 + r2() * 0.4 : 0.6 + r2() * 0.7;
        PEAKS.push({ x, z, h, r: C.biome === "snow" ? 2.6 + r2() * 1.4 : 2.4 + r2() * 1.2, c, mesa: C.biome === "outback" });
        k++;
      }
    }
  }
  function maskAt(x, z, out) {
    let m = -1, best = -1, bc = -1;
    for (let c = 0; c < CONT.length; c++) {
      for (const b of CONT[c].blobs) { const v = 1 - Math.hypot(x - b[0], z - b[1]) / b[2]; if (v > best) { best = v; bc = c; } }
    }
    m = best + fbm(x * 0.13 + 3.1, z * 0.13 - 7.7) * 0.2;
    let br = -1;
    for (const B of BRIDGES) { const v = 1 - segDist(x, z, B[0], B[1], B[2], B[3]) / B[4]; if (v > br) br = v; }
    br = br * 0.35 + fbm(x * 0.4, z * 0.4) * 0.05;
    // the edge of the map is always sea
    const edge = Math.min(x - MAP.x0, MAP.x1 - x, z - MAP.z0, MAP.z1 - z);
    m = Math.min(m, edge * 0.12 - 0.05);
    if (out) { out.c = m >= br ? bc : -1; }
    return Math.max(m, br);
  }
  const mo = { c: -1 };
  function baseLand(m) { return 0.1 + 0.5 * sstep(0, 0.55, m); }
  function rawHeight(x, z, out) {
    const m = maskAt(x, z, out);
    const c = out.c;
    const sea = -0.62 + 0.42 * sstep(-0.3, 0, m);
    let land = baseLand(m);
    const inner = sstep(0.04, 0.35, m);
    const bi = c >= 0 ? CONT[c].biome : "grass";
    if (bi === "grass") land += 0.22 * (fbm(x * 0.18, z * 0.18) * 0.5 + 0.5) * inner;
    else if (bi === "desert") land += (0.14 * Math.sin(x * 0.9 + fbm(x * 0.2, z * 0.2) * 3) * Math.cos(z * 0.35) + 0.12) * inner;
    else if (bi === "forest" || bi === "jungle") land += 0.35 * (fbm(x * 0.22 + 9, z * 0.22) * 0.5 + 0.5) * inner;
    else if (bi === "snow") land += 0.25 * (fbm(x * 0.25, z * 0.25 + 4) * 0.5 + 0.5) * inner;
    else land += 0.18 * (fbm(x * 0.3, z * 0.3) * 0.5 + 0.5) * inner;
    for (const q of PEAKS) {
      const d = Math.hypot(x - q.x, z - q.z);
      if (d > q.r) continue;
      const k = 1 - d / q.r;
      land += q.mesa ? q.h * sstep(0.08, 0.6, k) : q.h * k * k * (3 - 2 * k) * (0.85 + 0.15 * fbm(x * 0.9, z * 0.9)) * inner;
    }
    return lerp(sea, land, sstep(-0.1, 0.1, m));
  }
  for (const p of PLACES) { p.y = Math.max(0.22, baseLand(maskAt(p.x, p.z, mo)) + 0.06); }
  for (let j = 0; j < NZ; j++) {
    for (let i = 0; i < NX; i++) {
      const x = GX0 + i * STEP, z = GZ0 + j * STEP;
      let h = rawHeight(x, z, mo);
      for (const p of PLACES) {
        const d = Math.hypot(x - p.x, z - p.z), pr = PLATEAU[p.kind];
        if (d < pr + 2.6) h = lerp(h, p.y, 1 - sstep(pr, pr + 2.6, d));
      }
      H[j * NX + i] = h;
      CI[j * NX + i] = h > -0.05 ? mo.c : -1;
    }
  }
  function heightAt(x, z) {
    let fx = (x - GX0) / STEP, fz = (z - GZ0) / STEP;
    if (fx < 0 || fz < 0 || fx > NX - 1.001 || fz > NZ - 1.001) return -0.62;
    const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, o = j * NX + i;
    return (H[o] * (1 - u) + H[o + 1] * u) * (1 - v) + (H[o + NX] * (1 - u) + H[o + NX + 1] * u) * v;
  }
  function contAt(x, z) {
    const i = Math.round((x - GX0) / STEP), j = Math.round((z - GZ0) / STEP);
    if (i < 0 || j < 0 || i >= NX || j >= NZ) return -1;
    return CI[j * NX + i];
  }

  // ===================================================================================================== the land mesh
  const uTurn = []; for (let i = 0; i < 30; i++) uTurn.push(new THREE.Vector4(0, 0, 0, 0));
  const uCont = []; for (let i = 0; i < 6; i++) uCont.push(new THREE.Vector4(CONT[i].cx, CONT[i].cz, 0, 0));
  const uAll = { value: 0 }, uTime = { value: 0 };
  const cFur = new THREE.Color(0x92603a), cFur2 = new THREE.Color(0x6a4228), cCream = new THREE.Color(0xf1dcae), cRim = new THREE.Color(0xff8fd0);
  let land;
  {
    const pos = new Float32Array(NX * NZ * 3), col = new Float32Array(NX * NZ * 3), ca = new Float32Array(NX * NZ * 3), cb = new Float32Array(NX * NZ * 3);
    const c = new THREE.Color(), cB0 = new THREE.Color(), sand = new THREE.Color(0xf0dca0), snowSand = new THREE.Color(0xdfe6ea), rock = new THREE.Color(0x9aa0a8), white = new THREE.Color(0xffffff), red = new THREE.Color(0xc0643a), bed = new THREE.Color(0xc9c08a);
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
      const o = j * NX + i, x = GX0 + i * STEP, z = GZ0 + j * STEP, h = H[o];
      pos[o * 3] = x; pos[o * 3 + 1] = h; pos[o * 3 + 2] = z;
      const ci = CI[o] >= 0 ? CI[o] : contNear(x, z);
      const bi = CONT[ci].biome;
      c.set(BIOME_COL[bi]);
      // slope
      const hx = H[o + (i < NX - 1 ? 1 : 0)] - H[o - (i > 0 ? 1 : 0)], hz = H[o + (j < NZ - 1 ? NX : 0)] - H[o - (j > 0 ? NX : 0)];
      const slope = Math.hypot(hx, hz) / (2 * STEP);
      if (bi === "snow") { if (slope > 0.7) c.lerp(rock, sstep(0.7, 1.2, slope) * 0.6); }
      else if (bi === "outback") { if (h > 0.8) c.lerp(red, 0.6); }
      else if (h > 1.1) c.lerp(rock, sstep(1.1, 1.6, h) * 0.5);
      c.multiplyScalar(0.92 + 0.12 * (fbm(x * 0.7, z * 0.7) * 0.5 + 0.5));
      // beaches, the sea bed
      if (h < 0.2) c.lerp(bi === "snow" ? snowSand : sand, sstep(0.2, 0.1, h));
      if (h < 0) c.lerp(bed, 0.7);
      col[o * 3] = c.r; col[o * 3 + 1] = c.g; col[o * 3 + 2] = c.b;
      // which continent fills this vertex: one-hot over 6 (smooth at the borders; a bridge goes with the nearest)
      const fc = CI[o] >= 0 ? CI[o] : contNear(x, z);
      if (fc < 3) ca[o * 3 + fc] = 1; else cb[o * 3 + fc - 3] = 1;
      void cB0; void white;
    }
    const idx = [];
    for (let j = 0; j < NZ - 1; j++) for (let i = 0; i < NX - 1; i++) {
      const a = j * NX + i, b = a + 1, c2 = a + NX, d = c2 + 1;
      if (Math.max(H[a], H[b], H[c2], H[d]) < -0.06) continue;
      idx.push(a, c2, b, b, c2, d);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    geo.setAttribute("aC1", new THREE.BufferAttribute(ca, 3));
    geo.setAttribute("aC2", new THREE.BufferAttribute(cb, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTurn = { value: uTurn }; sh.uniforms.uCont = { value: uCont }; sh.uniforms.uAll = uAll; sh.uniforms.uT = uTime;
      sh.uniforms.uFur = { value: cFur }; sh.uniforms.uFur2 = { value: cFur2 }; sh.uniforms.uCream = { value: cCream }; sh.uniforms.uRim = { value: cRim };
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nattribute vec3 aC1; attribute vec3 aC2; varying vec3 vC1; varying vec3 vC2; varying vec3 vWP;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvC1 = aC1; vC2 = aC2; vWP = (modelMatrix * vec4(transformed, 1.0)).xyz;");
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vC1; varying vec3 vC2; varying vec3 vWP; uniform vec4 uTurn[30]; uniform vec4 uCont[6]; uniform float uAll; uniform float uT; uniform vec3 uFur; uniform vec3 uFur2; uniform vec3 uCream; uniform vec3 uRim;")
        .replace("#include <color_fragment>", [
          "#include <color_fragment>",
          "float pk = 0.0; float rim = 0.0; float plaza = 0.0;",
          // (a cream "belly" plaza under every turned place: its little brown platypusses vanished on the brown fur)
          "for (int i = 0; i < 30; i++) { vec4 t = uTurn[i]; if (t.z > 0.0) { float d = length(vWP.xz - t.xy); pk = max(pk, 1.0 - smoothstep(t.z - 0.6, t.z, d)); rim = max(rim, (1.0 - smoothstep(0.0, 0.45, abs(d - t.z + 0.25))) * t.w); plaza = max(plaza, 1.0 - smoothstep(t.z * 0.4, t.z * 0.4 + 0.3, d)); } }",
          "float cw[6]; cw[0] = vC1.x; cw[1] = vC1.y; cw[2] = vC1.z; cw[3] = vC2.x; cw[4] = vC2.y; cw[5] = vC2.z;",
          "for (int c = 0; c < 6; c++) { vec4 u = uCont[c]; if (u.z > 0.0 && cw[c] > 0.01) { float d = length(vWP.xz - u.xy); pk = max(pk, cw[c] * (1.0 - smoothstep(u.z - 1.5, u.z, d))); rim = max(rim, cw[c] * (1.0 - smoothstep(0.0, 0.8, abs(d - u.z + 0.6))) * u.w); } }",
          "pk = max(pk, uAll * smoothstep(-0.05, 0.05, vWP.y));",
          "float sw = sin(vWP.x * 0.9 + sin(vWP.z * 0.7) * 1.6) + sin(vWP.z * 0.8 + sin(vWP.x * 0.6) * 1.4) + 0.6 * sin((vWP.x + vWP.z) * 1.7);",
          "float streak = 0.5 + 0.5 * sin(vWP.x * 9.0 + vWP.z * 4.0 + sin(vWP.z * 3.0) * 2.0);",
          "vec3 fur = mix(uFur2, uFur, 0.45 + 0.55 * streak);",
          "vec3 pcol = mix(fur, uCream, smoothstep(1.25, 1.5, sw));",
          "pcol = mix(pcol, uCream * 1.02, plaza);",
          "pcol *= 0.9 + 0.2 * clamp(vWP.y, 0.0, 1.0);",
          "diffuseColor.rgb = mix(diffuseColor.rgb, pcol, pk);",
          "diffuseColor.rgb += uRim * rim * 0.7;",
        ].join("\n"));
    };
    mat.customProgramCacheKey = () => "mg2land-2";
    land = new THREE.Mesh(geo, mat);
    land.name = "mg2Land";
    land.receiveShadow = true;
    group.add(land);
  }
  function contNear(x, z) {
    let best = 1e9, bc = 0;
    for (let c = 0; c < CONT.length; c++) for (const b of CONT[c].blobs) { const d = Math.hypot(x - b[0], z - b[1]) - b[2]; if (d < best) { best = d; bc = c; } }
    return bc;
  }

  // ===================================================================================================== the sea
  let sea;
  {
    const W = 120, D = 80, TW = 128, TD = 80;
    const data = new Uint8Array(TW * TD * 4);
    for (let j = 0; j < TD; j++) for (let i = 0; i < TW; i++) {
      const x = -64 + (i + 0.5) * (128 / TW), z = -40 + (j + 0.5) * (80 / TD);
      const h = heightAt(x, z), v = clamp(Math.round(((h + 1) / 3) * 255), 0, 255), o = (j * TW + i) * 4;
      data[o] = v; data[o + 1] = v; data[o + 2] = v; data[o + 3] = 255;
    }
    void W; void D;
    const tex = new THREE.DataTexture(data, TW, TD, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;
    const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uT: { value: 0 }, uB: { value: new THREE.Vector4(-64, -40, 1 / 128, 1 / 80) },
      uShallow: { value: new THREE.Color(0x7fe0d6) }, uMid: { value: new THREE.Color(0x3fa8d8) }, uDeep: { value: new THREE.Color(0x2a6fb8) }, uFoam: { value: new THREE.Color(0xffffff) },
    }]);
    uniforms.uH = { value: tex };
    uniforms.uT = uTime;
    const mat = new THREE.ShaderMaterial({
      uniforms, fog: true,
      vertexShader: [
        "varying vec3 vWP;",
        "#include <fog_pars_vertex>",
        "void main() { vec4 wp = modelMatrix * vec4(position, 1.0); vWP = wp.xyz; vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;",
        "#include <fog_vertex>",
        "}",
      ].join("\n"),
      fragmentShader: [
        "uniform sampler2D uH; uniform vec4 uB; uniform float uT; uniform vec3 uShallow; uniform vec3 uMid; uniform vec3 uDeep; uniform vec3 uFoam; varying vec3 vWP;",
        "#include <fog_pars_fragment>",
        "void main() {",
        "  float h = texture2D(uH, (vWP.xz - uB.xy) * uB.zw).r * 3.0 - 1.0;",
        "  float dep = max(0.0, -0.03 - h);",
        "  vec3 col = mix(uShallow, uMid, smoothstep(0.02, 0.3, dep));",
        "  col = mix(col, uDeep, smoothstep(0.3, 0.6, dep) * 0.8);",
        "  float w = sin(vWP.x * 1.3 + uT * 1.1 + sin(vWP.z * 0.9 + uT * 0.7) * 1.5) * sin(vWP.z * 1.15 - uT * 0.9 + sin(vWP.x * 0.6) * 1.2);",
        "  col *= 0.96 + 0.06 * w;",
        "  float band = 0.09 + 0.05 * sin(uT * 1.6 + vWP.x * 0.7 + vWP.z * 0.5);",
        "  float foam = 1.0 - smoothstep(band * 0.6, band, dep);",
        "  foam += (1.0 - smoothstep(0.0, 0.04, abs(dep - band - 0.07 - 0.03 * sin(uT * 1.6 + vWP.z)))) * 0.45 * (1.0 - smoothstep(0.1, 0.3, dep));",
        "  col = mix(col, uFoam, clamp(foam, 0.0, 1.0) * 0.85);",
        "  gl_FragColor = vec4(col, 1.0);",
        "#include <colorspace_fragment>",
        "#include <fog_fragment>",
        "}",
      ].join("\n"),
    });
    const geo = new THREE.PlaneGeometry(1600, 1600, 1, 1).rotateX(-PI / 2);   // (big: the finale camera on a phone saw past its edge)
    sea = new THREE.Mesh(geo, mat);
    sea.name = "mg2Sea";
    sea.position.y = -0.03;
    sea.frustumCulled = false;
    group.add(sea);
  }

  // ===================================================================================================== merge helper
  function merged(parts) {
    // parts: [geometry, colorHex] -> one indexed geometry with vertex colours
    const pos = [], col = [], idx = [];
    const c = new THREE.Color();
    let base = 0;
    for (const [g0, hex] of parts) {
      const g = g0.index ? g0 : g0;
      const pa = g.attributes.position;
      c.set(hex);
      for (let i = 0; i < pa.count; i++) { pos.push(pa.getX(i), pa.getY(i), pa.getZ(i)); col.push(c.r, c.g, c.b); }
      if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + base);
      else for (let i = 0; i < pa.count; i++) idx.push(i + base);
      base += pa.count;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  }
  function instanced(geo, mat, n, name, shadow) {
    const m = new THREE.InstancedMesh(geo, mat, n);
    m.name = name; m.frustumCulled = false; m.castShadow = !!shadow; m.receiveShadow = false;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.count = n;
    group.add(m);
    return m;
  }
  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P3 = new THREE.Vector3(), S3 = new THREE.Vector3(), CC = new THREE.Color();
  function setM(mesh, i, x, y, z, yaw, sx, sy, sz) { E.set(0, yaw, 0); Q.setFromEuler(E); M4.compose(P3.set(x, y, z), Q, S3.set(sx, sy, sz)); mesh.setMatrixAt(i, M4); }

  // ===================================================================================================== towns: houses, roofs, bills
  const houses = [];    // { x, y, z, yaw, w, h, d, place, wall, roof }
  const towers = [];    // { x, y, z, yaw, w, h, d, place, col }
  for (const p of PLACES) {
    const r2 = rng(1000 + p.i * 31);
    if (p.kind === "town") {
      p.houses[0] = houses.length;
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * TAU + r2() * 0.4, rr = 0.75 + r2() * 0.65;
        const x = p.x + Math.sin(a) * rr, z = p.z + Math.cos(a) * rr;
        houses.push({ x, y: p.y, z, yaw: a + PI + (r2() - 0.5) * 0.5, w: 0.22 + r2() * 0.08, h: 0.15 + r2() * 0.06, d: 0.2 + r2() * 0.07, place: p.i, wall: HOUSE_WALL[Math.floor(r2() * HOUSE_WALL.length)], roof: HOUSE_ROOF[Math.floor(r2() * HOUSE_ROOF.length)] });
      }
      p.houses[1] = houses.length;
    } else {
      const big = p.kind === "mega";
      p.towers[0] = towers.length;
      const n = big ? 14 : 10;
      for (let k = 0; k < n; k++) {
        let x = p.x, z = p.z;
        for (let t = 0; t < 30; t++) {
          const a = r2() * TAU, rr = (k === 0 ? 0 : 0.45 + Math.sqrt(r2()) * (big ? 1.7 : 1.35));
          x = p.x + Math.sin(a) * rr; z = p.z + Math.cos(a) * rr;
          if (!towers.slice(p.towers[0]).some((o) => Math.hypot(o.x - x, o.z - z) < 0.5)) break;
        }
        const centre = 1 - Math.hypot(x - p.x, z - p.z) / (big ? 2.3 : 1.9);
        const h = big ? 0.7 + centre * 1.6 + r2() * 0.5 : 0.35 + centre * 0.75 + r2() * 0.3;
        towers.push({ x, y: p.y, z, yaw: (r2() - 0.5) * 0.4, w: 0.3 + r2() * 0.14, h, d: 0.3 + r2() * 0.14, place: p.i, col: TOWER_COL[Math.floor(r2() * TOWER_COL.length)] });
      }
      p.towers[1] = towers.length;
      // a ring of houses round the city
      p.houses[0] = houses.length;
      const nh = big ? 0 : 6;
      for (let k = 0; k < nh; k++) {
        const a = (k / nh) * TAU + r2() * 0.5, rr = 1.85 + r2() * 0.4;
        houses.push({ x: p.x + Math.sin(a) * rr, y: p.y, z: p.z + Math.cos(a) * rr, yaw: a + PI, w: 0.22 + r2() * 0.06, h: 0.15 + r2() * 0.05, d: 0.2 + r2() * 0.05, place: p.i, wall: HOUSE_WALL[Math.floor(r2() * HOUSE_WALL.length)], roof: HOUSE_ROOF[Math.floor(r2() * HOUSE_ROOF.length)] });
      }
      p.houses[1] = houses.length;
    }
  }
  const lam = (o) => new THREE.MeshLambertMaterial(Object.assign({ color: 0xffffff }, o || {}));
  const houseGeo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  // a gable roof: a triangular prism, ridge along x
  const roofGeo = (() => {
    const g = new THREE.BufferGeometry();
    const w = 0.6, d = 0.58, h = 0.62;
    const v = [-w, 0, -d, w, 0, -d, 0 * w, h, -d, -w, 0, d, w, 0, d, 0, h, d];
    // [x left/right] the ridge runs along z here
    const P = [
      [-w, 0, -d], [-w, 0, d], [0, h, d], [0, h, -d], // left slope
      [w, 0, d], [w, 0, -d], [0, h, -d], [0, h, d],   // right slope
    ];
    void v;
    const pos = [];
    const quad = (a, b, c, e) => { pos.push(...a, ...b, ...c, ...a, ...c, ...e); };
    quad(P[0], P[1], P[2], P[3]); quad(P[4], P[5], P[6], P[7]);
    pos.push(-w, 0, d, w, 0, d, 0, h, d); pos.push(w, 0, -d, -w, 0, -d, 0, h, -d);
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return g;
  })();
  const billGeo = (() => { const g = new THREE.SphereGeometry(1, 6, 4); g.scale(0.5, 0.16, 0.62); return g; })();
  const NH = houses.length, NT = towers.length;
  const houseMesh = instanced(houseGeo, lam(), NH, "mg2Houses", true);
  const roofMesh = instanced(roofGeo, lam({ side: THREE.DoubleSide }), NH, "mg2Roofs", true);
  const billMesh = instanced(billGeo, lam(), NH + NT, "mg2Bills", false);
  // towers: windows drawn in the shader (metres, from the instance scale), the top darker
  const towerMat = lam();
  towerMat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vLP; varying vec3 vLN;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n#ifdef USE_INSTANCING\nvec3 isc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));\n#else\nvec3 isc = vec3(1.0);\n#endif\nvLP = position * isc; vLN = normal;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vLP; varying vec3 vLN;")
      .replace("#include <color_fragment>", [
        "#include <color_fragment>",
        "float side = 1.0 - step(0.5, abs(vLN.y));",
        "float u = abs(vLN.x) > 0.5 ? vLP.z : vLP.x;",
        "float win = step(0.35, fract(vLP.y / 0.11)) * step(0.3, fract(u / 0.075 + 0.5)) * step(0.06, vLP.y);",
        "diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.55, 0.68, 0.85) + vec3(0.05, 0.08, 0.12), win * side * 0.85);",
        "diffuseColor.rgb *= mix(1.0, 0.8, step(0.5, vLN.y));",
      ].join("\n"));
  };
  towerMat.customProgramCacheKey = () => "mg2tower-1";
  const towerMesh = instanced(houseGeo, towerMat, NT, "mg2Towers", true);
  const HZ = new THREE.Matrix4().makeScale(0, 0, 0);
  function placeHouse(i, turned) {
    const h = houses[i];
    setM(houseMesh, i, h.x, h.y - 0.02, h.z, h.yaw, h.w, h.h + 0.02, h.d);
    setM(roofMesh, i, h.x, h.y + h.h, h.z, h.yaw, h.w, h.h * 0.9, h.d);
    houseMesh.setColorAt(i, CC.set(h.wall));
    roofMesh.setColorAt(i, CC.set(turned ? BILL : h.roof));
  }
  function placeTower(i, turned) {
    const t = towers[i];
    setM(towerMesh, i, t.x, t.y - 0.03, t.z, t.yaw, t.w, t.h + 0.03, t.d);
    towerMesh.setColorAt(i, CC.set(turned ? (i % 3 === 0 ? 0x8a6040 : FUR) : t.col));
  }
  // bills: the first NH belong to houses (on the roof front), the rest to towers (on the top front)
  function billAt(k, s) {
    if (s <= 0.001) { billMesh.setMatrixAt(k, HZ); return; }
    if (k < NH) {
      const h = houses[k], fy = Math.sin(h.yaw), fz = Math.cos(h.yaw);
      E.set(0.25, h.yaw, 0); Q.setFromEuler(E);
      M4.compose(P3.set(h.x + fy * h.d * 0.62, h.y + h.h * 1.18, h.z + fz * h.d * 0.62), Q, S3.set(h.w * 0.62 * s, h.w * 0.62 * s, h.d * 0.7 * s));
    } else {
      const t = towers[k - NH], fy = Math.sin(t.yaw), fz = Math.cos(t.yaw);
      E.set(0.15, t.yaw, 0); Q.setFromEuler(E);
      M4.compose(P3.set(t.x + fy * t.d * 0.62, t.y + t.h - 0.03, t.z + fz * t.d * 0.62), Q, S3.set(t.w * 0.7 * s, t.w * 0.7 * s, t.d * 0.75 * s));
    }
    billMesh.setMatrixAt(k, M4);
  }
  for (let i = 0; i < NH + NT; i++) billMesh.setColorAt(i, CC.set(BILL));

  // ===================================================================================================== trees, clouds
  let treeMesh, cloudMesh;
  const clouds = [];
  {
    const trunk = new THREE.CylinderGeometry(0.035, 0.05, 0.22, 5, 1).translate(0, 0.11, 0);
    const crown = new THREE.ConeGeometry(0.2, 0.5, 6, 1).translate(0, 0.42, 0);
    const geo = merged([[trunk, 0x6b4a32], [crown, 0xffffff]]);
    const spots = [];
    const r3 = rng(4242);
    for (let c = 0; c < CONT.length; c++) {
      const C = CONT[c], n = TREES[C.biome], cols = TREE_COL[C.biome];
      for (let k = 0, t = 0; k < n && t < n * 30; t++) {
        const b = C.blobs[Math.floor(r3() * C.blobs.length)], a = r3() * TAU, rr = Math.sqrt(r3()) * b[2];
        const x = b[0] + Math.sin(a) * rr, z = b[1] + Math.cos(a) * rr;
        if (contAt(x, z) !== c) continue;
        const h = heightAt(x, z);
        if (h < 0.18) continue;
        if (PLACES.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + 0.9)) continue;
        if (C.biome === "snow" && h > 1.6) continue;
        spots.push({ x, y: h, z, s: 0.5 * (C.biome === "jungle" || C.biome === "forest" ? 0.9 + r3() * 0.7 : 0.7 + r3() * 0.5) * (C.biome === "desert" ? 0.7 : 1), col: cols[Math.floor(r3() * cols.length)], yaw: r3() * TAU });
        k++;
      }
    }
    treeMesh = instanced(geo, lam({ vertexColors: true }), spots.length, "mg2Trees", true);
    spots.forEach((s, i) => { setM(treeMesh, i, s.x, s.y - 0.02, s.z, s.yaw, s.s, s.s * (0.9 + (i % 5) * 0.06), s.s); treeMesh.setColorAt(i, CC.set(s.col)); });
    treeMesh.instanceMatrix.needsUpdate = true;
    if (treeMesh.instanceColor) treeMesh.instanceColor.needsUpdate = true;
    // clouds: soft puffs high over the sea (the finale's camera flies over them)
    const puff = new THREE.IcosahedronGeometry(1, 1);
    const r4 = rng(99);
    for (let k = 0; k < 9; k++) {
      const cx = -52 + r4() * 104, cz = -30 + r4() * 60, cy = 9 + r4() * 3, n = 4;
      for (let q = 0; q < n; q++) clouds.push({ x: cx + (q - 1.5) * 1.6 + r4(), y: cy + r4() * 0.6, z: cz + (r4() - 0.5) * 1.6, s: 1.1 + r4() * 0.9, sp: 0.35 + r4() * 0.25 });
    }
    cloudMesh = instanced(puff, new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x6a7a8a, transparent: true, opacity: 0.92 }), clouds.length, "mg2Clouds", false);
  }

  // ===================================================================================================== beams, domes
  const uBeamT = { value: 0 };
  const beamMesh = (() => {
    const cyl = new THREE.CylinderGeometry(0.26, 0.34, 1, 10, 1, true).translate(0, 0.5, 0);
    const ring = new THREE.RingGeometry(0.75, 1, 24, 1).rotateX(-PI / 2).translate(0, 0.03, 0);
    const parts = [];
    const pos = [], part = [], idx = [];
    let base = 0;
    for (const [g, k] of [[cyl, 0], [ring, 1]]) {
      const pa = g.attributes.position;
      for (let i = 0; i < pa.count; i++) { pos.push(pa.getX(i), pa.getY(i), pa.getZ(i)); part.push(k); }
      for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + base);
      base += pa.count;
    }
    void parts;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("aPart", new THREE.Float32BufferAttribute(part, 1));
    geo.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uT: uBeamT },
      vertexShader: [
        "attribute float aPart; varying float vY; varying float vPart; varying vec3 vC; varying float vNear;",
        "void main() { vY = position.y; vPart = aPart; vec4 p = vec4(position, 1.0); vec4 b = vec4(0.0, 0.0, 0.0, 1.0);",
        "#ifdef USE_INSTANCING\n p = instanceMatrix * p; b = instanceMatrix * b;\n#endif",
        "vNear = smoothstep(5.0, 13.0, distance(cameraPosition.xz, (modelMatrix * b).xz));",
        "#ifdef USE_INSTANCING_COLOR\n vC = instanceColor;\n#else\n vC = vec3(1.0);\n#endif",
        "gl_Position = projectionMatrix * modelViewMatrix * p; }",
      ].join("\n"),
      fragmentShader: [
        "uniform float uT; varying float vY; varying float vPart; varying vec3 vC; varying float vNear;",
        "void main() {",
        "  float a;",
        "  if (vPart < 0.5) { a = pow(1.0 - vY, 1.4) * (0.62 + 0.15 * sin(uT * 4.0 - vY * 9.0)) * mix(0.12, 1.0, vNear); }",
        "  else { a = 0.6 + 0.3 * sin(uT * 3.0); }",
        "  gl_FragColor = vec4(mix(vC, vec3(1.0), (1.0 - vY) * 0.25 * (1.0 - vPart)), a);",
        "}",
      ].join("\n"),
      transparent: true, depthWrite: false, fog: false,
    });
    const m = instanced(geo, mat, PLACES.length, "mg2Beams", false);
    m.renderOrder = 2;
    return m;
  })();
  const BEAM_COL = { town: 0xffb81a, city: 0x1ac8ff, mega: 0xff3ac8 };
  const beam = PLACES.map(() => ({ on: true, s: 1, want: 1 }));
  function beamSet(i) {
    const p = PLACES[i], b = beam[i];
    if (b.s <= 0.001) { beamMesh.setMatrixAt(i, HZ); return; }
    const big = p.kind === "mega" ? 1.25 : p.kind === "city" ? 1.1 : 1, rr = p.r / 1.6;
    E.set(0, 0, 0); Q.setFromEuler(E);
    M4.compose(P3.set(p.x, p.y, p.z), Q, S3.set(rr * b.s, 9 * big * b.s, rr * b.s));
    beamMesh.setMatrixAt(i, M4);
  }
  PLACES.forEach((p, i) => beamMesh.setColorAt(i, CC.set(BEAM_COL[p.kind])));

  const uDomeT = { value: 0 };
  const domeMat = new THREE.ShaderMaterial({
    uniforms: { uT: uDomeT, uFlash: { value: 0 } },
    vertexShader: "varying vec3 vN; varying vec3 vV; varying vec3 vP; void main() { vP = position; vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * mv; }",
    fragmentShader: [
      "uniform float uT; uniform float uFlash; varying vec3 vN; varying vec3 vV; varying vec3 vP;",
      "void main() {",
      "  float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2);",
      "  vec2 g = vec2(atan(vP.z, vP.x) * 4.0, vP.y * 9.0);",
      "  float hex = max(1.0 - smoothstep(0.0, 0.08, abs(fract(g.x) - 0.5) - 0.42), 1.0 - smoothstep(0.0, 0.08, abs(fract(g.y) - 0.5) - 0.42));",
      "  float sweep = 1.0 - smoothstep(0.0, 0.12, abs(fract(vP.y * 0.9 - uT * 0.35) - 0.5));",
      "  vec3 c = mix(vec3(0.55, 0.85, 1.0), vec3(1.0, 0.6, 0.9), uFlash);",
      "  float a = 0.12 + f * 0.55 + hex * 0.12 + sweep * 0.12 + uFlash * 0.35;",
      "  gl_FragColor = vec4(c * (0.8 + f), a);",
      "}",
    ].join("\n"),
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
  const domeGeo = new THREE.SphereGeometry(1, 28, 10, 0, TAU, 0, PI / 2);
  const domes = [];
  for (const p of PLACES) {
    if (p.kind !== "mega") continue;
    const mat = domeMat.clone();
    mat.uniforms.uT = uDomeT;
    const m = new THREE.Mesh(domeGeo, mat);
    m.name = "mg2Dome"; m.position.set(p.x, p.y - 0.05, p.z); m.scale.setScalar(3.05);
    m.renderOrder = 3;
    group.add(m);
    domes[p.i] = { mesh: m, on: true, pop: 0, flash: 0 };
  }

  // ===================================================================================================== colliders
  const colliders = PLACES.map((p) => { const c = { x: p.x, z: p.z, r: p.kind === "mega" ? 3.05 : p.kind === "city" ? 1.7 : 1.15, on: true, name: "mg2-" + p.i }; p.col = c; return c; });

  // ===================================================================================================== turning
  const anim = [];      // { kind: "house" | "tower", i, t (delay, counts down), s }
  const turnState = PLACES.map(() => ({ turned: false, ring: 0, ringW: 0, rmax: 0 }));
  const contState = CONT.map(() => ({ k: 0, want: 0, w: 0 }));
  let dirtyM = false, dirtyC = false, allK = 0, allWant = 0;
  function turnPlace(i, quiet) {
    const p = PLACES[i], st = turnState[i];
    if (st.turned) return;
    st.turned = true;
    st.rmax = p.kind === "mega" ? 7.5 : p.kind === "city" ? 5.5 : 4.2;
    st.ring = quiet ? st.rmax : 0.01; st.ringW = quiet ? 0 : 1;
    uTurn[i].set(p.x, p.z, st.ring, st.ringW);
    beam[i].want = 0; if (quiet) { beam[i].s = 0; beamSet(i); dirtyM = true; }
    for (let k = p.houses[0]; k < p.houses[1]; k++) {
      if (quiet) { placeHouse(k, true); billAt(k, 1); dirtyM = dirtyC = true; }
      else anim.push({ kind: "house", i: k, t: 0.1 + 0.6 * Math.hypot(houses[k].x - p.x, houses[k].z - p.z) / 2.4, s: 0 });
    }
    for (let k = p.towers[0]; k < p.towers[1]; k++) {
      if (quiet) { placeTower(k, true); billAt(NH + k, 1); dirtyM = dirtyC = true; }
      else anim.push({ kind: "tower", i: k, t: 0.1 + 0.6 * Math.hypot(towers[k].x - p.x, towers[k].z - p.z) / 2.4, s: 0 });
    }
    if (p.col) p.col.r = p.kind === "mega" ? 2.4 : p.col.r;
  }
  function fillCont(c, quiet) {
    const s = contState[c];
    s.want = 1;
    if (quiet) { s.k = 1; uCont[c].z = 46; uCont[c].w = 0; }
    else s.w = 1;
  }
  function fillAll(k) { allWant = k; if (k <= 0) { allK = 0; uAll.value = 0; } }
  function popDome(i, quiet) {
    const d = domes[i];
    if (!d || !d.on) return;
    d.on = false; d.pop = quiet ? 1 : 0.0001;
    if (quiet) d.mesh.visible = false;
    const p = PLACES[i];
    if (p.col) p.col.r = 2.4;
  }
  function domeFlash(i) { const d = domes[i]; if (d && d.on) d.flash = 1; }
  function domeOn(i) { const d = domes[i]; return !!(d && d.on); }
  function reset() {
    anim.length = 0;
    for (let i = 0; i < NH; i++) { placeHouse(i, false); billAt(i, 0); }
    for (let i = 0; i < NT; i++) { placeTower(i, false); billAt(NH + i, 0); }
    PLACES.forEach((p, i) => {
      turnState[i].turned = false; turnState[i].ring = 0; turnState[i].ringW = 0;
      uTurn[i].set(p.x, p.z, 0, 0);
      beam[i].s = 1; beam[i].want = 1; beamSet(i);
      p.col.r = p.kind === "mega" ? 3.05 : p.kind === "city" ? 1.7 : 1.15; p.col.on = true;
    });
    for (const d of domes) if (d) { d.on = true; d.pop = 0; d.flash = 0; d.mesh.visible = true; d.mesh.scale.setScalar(3.05); d.mesh.material.uniforms.uFlash.value = 0; d.mesh.material.opacity = 1; }
    contState.forEach((s, c) => { s.k = 0; s.want = 0; s.w = 0; uCont[c].z = 0; uCont[c].w = 0; });
    allK = 0; allWant = 0; uAll.value = 0;
    dirtyM = dirtyC = true;
    commit();
  }
  function commit() {
    if (dirtyM) { houseMesh.instanceMatrix.needsUpdate = true; roofMesh.instanceMatrix.needsUpdate = true; towerMesh.instanceMatrix.needsUpdate = true; billMesh.instanceMatrix.needsUpdate = true; beamMesh.instanceMatrix.needsUpdate = true; dirtyM = false; }
    if (dirtyC) { for (const m of [houseMesh, roofMesh, towerMesh, billMesh, beamMesh]) if (m.instanceColor) m.instanceColor.needsUpdate = true; dirtyC = false; }
  }
  function update(dt) {
    uTime.value += dt; uBeamT.value += dt; uDomeT.value += dt;
    // the house / tower wave
    for (let k = anim.length - 1; k >= 0; k--) {
      const a = anim[k];
      if (a.t > 0) { a.t -= dt; if (a.t <= 0) { if (a.kind === "house") placeHouse(a.i, true); else placeTower(a.i, true); dirtyC = true; } continue; }
      a.s += dt / 0.3;
      const s = a.s >= 1 ? 1 : a.s < 0.6 ? lerp(0, 1.3, a.s / 0.6) : lerp(1.3, 1, (a.s - 0.6) / 0.4);
      billAt(a.kind === "house" ? a.i : NH + a.i, s);
      // a little hop of the building as it turns
      if (a.kind === "house") { const h = houses[a.i]; setM(houseMesh, a.i, h.x, h.y - 0.02 + Math.sin(Math.min(1, a.s) * PI) * 0.06, h.z, h.yaw, h.w, h.h + 0.02, h.d); setM(roofMesh, a.i, h.x, h.y + h.h + Math.sin(Math.min(1, a.s) * PI) * 0.06, h.z, h.yaw, h.w, h.h * 0.9, h.d); }
      dirtyM = true;
      if (a.s >= 1) { if (a.kind === "house") placeHouse(a.i, true); anim.splice(k, 1); }
    }
    // the land circles
    for (let i = 0; i < PLACES.length; i++) {
      const st = turnState[i];
      if (!st.turned) continue;
      if (st.ring < st.rmax) { st.ring = Math.min(st.rmax, st.ring + dt * st.rmax / 1.3); uTurn[i].z = st.ring; }
      if (st.ringW > 0) { st.ringW = Math.max(0, st.ringW - dt / 1.8); uTurn[i].w = st.ringW; }
      const b = beam[i];
      if (b.s > b.want) { b.s = Math.max(0, b.s - dt * 2.5); beamSet(i); dirtyM = true; }
    }
    for (let c = 0; c < contState.length; c++) {
      const s = contState[c];
      if (s.k < s.want) { s.k = Math.min(1, s.k + dt / 3); uCont[c].z = 2 + s.k * s.k * 44; }
      if (s.w > 0) { s.w = Math.max(0, s.w - dt / 3.4); uCont[c].w = s.w; }
    }
    if (allK < allWant) { allK = Math.min(allWant, allK + dt / 2.5); uAll.value = allK; }
    // domes: flash, pop
    for (const d of domes) {
      if (!d) continue;
      const u = d.mesh.material.uniforms;
      if (d.flash > 0) { d.flash = Math.max(0, d.flash - dt * 3); u.uFlash.value = d.flash; }
      if (d.pop > 0 && d.pop < 1) {
        d.pop = Math.min(1, d.pop + dt / 0.35);
        d.mesh.scale.setScalar(3.05 * (1 + d.pop * 0.25));
        u.uFlash.value = 1 - d.pop;
        if (d.pop >= 1) d.mesh.visible = false;
      }
    }
    // clouds drift east, wrap
    for (let i = 0; i < clouds.length; i++) {
      const c = clouds[i];
      c.x += c.sp * dt;
      if (c.x > 64) c.x -= 128;
      setM(cloudMesh, i, c.x, c.y, c.z, 0, c.s * 1.3, c.s * 0.75, c.s);
    }
    cloudMesh.instanceMatrix.needsUpdate = true;
    commit();
  }

  function peopleSpots(i, n, rnd) {
    const p = PLACES[i], out = [];
    const big = p.kind === "mega" ? 2.45 : p.kind === "city" ? 2.25 : 1.55;
    for (let k = 0; k < n; k++) {
      let x = p.x, z = p.z;
      for (let t = 0; t < 12; t++) {
        const a = rnd() * TAU, rr = 0.25 + Math.sqrt(rnd()) * (big - 0.25);
        x = p.x + Math.sin(a) * rr; z = p.z + Math.cos(a) * rr;
        let ok = true;
        for (let q = p.towers[0]; q < p.towers[1] && ok; q++) { const T = towers[q]; if (Math.abs(T.x - x) < T.w * 0.62 && Math.abs(T.z - z) < T.d * 0.62) ok = false; }
        for (let q = p.houses[0]; q < p.houses[1] && ok; q++) { const Hh = houses[q]; if (Math.hypot(Hh.x - x, Hh.z - z) < Hh.w * 0.75) ok = false; }
        if (ok) break;
      }
      out.push({ x, z, yaw: rnd() * TAU });
    }
    return out;
  }
  function confine(o, r) {
    r = r || 0;
    if (o.x < MAP.x0 + 2 + r) o.x = MAP.x0 + 2 + r; else if (o.x > MAP.x1 - 2 - r) o.x = MAP.x1 - 2 - r;
    if (o.z < MAP.z0 + 2 + r) o.z = MAP.z0 + 2 + r; else if (o.z > MAP.z1 - 2 - r) o.z = MAP.z1 - 2 - r;
  }
  function warm() {
    // show every lazily-hidden piece once so its shader compiles behind black
    const was = domes.map((d) => (d ? d.mesh.visible : false));
    for (const d of domes) if (d) d.mesh.visible = true;
    return () => { domes.forEach((d, i) => { if (d) d.mesh.visible = was[i]; }); };
  }

  reset();

  return {
    name: "mg2world",
    group,
    heightAt, contAt,
    waterAt() { return 0; },
    colliders,
    confine,
    env: { background: 0x9fd8ff, fog: [0xb6e2ff, 70, 190], hemi: [0xeef8ff, 0x7a8a6a, 1.25], sun: [0xfff4e0, 1.75], sunDir: [-0.45, 0.8, -0.35], far: 280 },
    update,
    warm,
    PLACES, CONTS: CONT, MAP, PEAKS,
    turnPlace, fillCont, fillAll, popDome, domeFlash, domeOn, beamOn(i, on) { beam[i].want = on ? 1 : 0; if (on) { beam[i].s = 1; beamSet(i); dirtyM = true; } },
    peopleSpots, reset,
    get houses() { return houses.length; }, get towers() { return towers.length; },
    meshes: { land, sea, houseMesh, roofMesh, billMesh, towerMesh, treeMesh, beamMesh, cloudMesh },
  };
}
