// mg3-planet.js - MINIGAME 3 "PLANET PLATYPUS": the EARTH world (MINIGAMES.md Part B M3, part 1) and the small shared
// pieces the Moon uses too (shared key "mg3planet"). Pure game module: no DOM, no input listeners, nothing allocated per
// frame, no geometry rebuilt after build.
//
//   createEarth3(ctx) -> world (LEVELS.md A4b) plus:
//     CORES: [{ x, z, y, b, name, color }]   the six PLANET CORES (one per biome, on the ring at r ~ 23)
//     BIOMES: ["volcano", "ice", "jungle", "desert", "city", "ocean"]
//     cores                                  createCores(...) handle (crystal + pedestal InstancedMeshes)
//     turnBiome(b, quiet)                    the biome turns platypus brown: a wave of fur rolling out of its core
//     resetTurns()                           every biome back to its own colours
//     update(dt, time)                       the lava glow, the brown waves, the clouds
//   A disc world ⌀ 70 m: a grassy central plain (r < 11) and a ring of six biomes (volcano, ice, jungle, desert, city,
//   ocean shelf), ringed by hills fading into the fog; a gradient sky dome. heightAt / waterAt are analytic.
//
//   Shared helpers (exported): vnoise, sstep, mergeParts(THREE, parts) -> BufferGeometry (vertex colours, flat normals),
//   createCores(THREE, n, o) -> crystal pylons with a per-instance charge glow, createChargeRing(THREE) -> the ring of
//   light that fills while a core charges, createMeteors(THREE, n) -> glowing pillow-rocks (also the Moon boulders).
//
// Budget (measured in tools/playtest-mg3.cjs): ground 1, water 1, sky 1, lava 1, trees 1, cacti 1, spikes 1, buildings 1,
// rocks 1, clouds 1, cores 2, ring 1, meteors 1 = 14 calls (+ their shadow passes), about 40k triangles.

const PI = Math.PI, TAU = PI * 2, SECT = PI / 3;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function hash(i, j) { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); }
// smooth value noise 0..1
export function vnoise(x, z) {
  const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
// a little seeded random (props are placed the same way every build)
export function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

// parts: [{ geo, color: hex | (x, y, z) -> hex, glow: 0..1 }] -> one non-indexed geometry with flat normals,
// "color" and "aGlow" attributes
export function mergeParts(THREE, parts) {
  const pos = [], col = [], glow = [];
  const c = new THREE.Color();
  for (const p of parts) {
    const g = p.geo.index ? p.geo.toNonIndexed() : p.geo;
    const pa = g.attributes.position;
    const fn = typeof p.color === "function" ? p.color : null;
    if (!fn) c.set(p.color === undefined ? 0xffffff : p.color);
    for (let i = 0; i < pa.count; i++) {
      const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i);
      pos.push(x, y, z);
      if (fn) c.set(fn(x, y, z));
      col.push(c.r, c.g, c.b);
      glow.push(p.glow || 0);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute("aGlow", new THREE.Float32BufferAttribute(glow, 1));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

// ------------------------------------------------------------------------------------------------------------------
// the PLANET CORES: a crystal pylon on a stone pedestal. Per instance: position, colour, charge glow, shake, shrink.
// ------------------------------------------------------------------------------------------------------------------
export function createCores(THREE, n, o) {
  o = o || {};
  const S = o.scale || 1;
  const crystalGeo = mergeParts(THREE, [
    { geo: new THREE.CylinderGeometry(0.42, 0.6, 2.6, 6).translate(0, 0.45 + 1.3, 0), color: 0xffffff },
    { geo: new THREE.ConeGeometry(0.42, 1.0, 6).translate(0, 0.45 + 2.6 + 0.5, 0), color: 0xffffff },
    { geo: new THREE.CylinderGeometry(0.16, 0.24, 1.3, 5).rotateZ(0.45).translate(0.55, 0.45 + 0.75, 0.1), color: 0xe8e8ff },
    { geo: new THREE.ConeGeometry(0.16, 0.4, 5).translate(0, 0.85, 0).rotateZ(0.45).translate(0.55, 0.45 + 0.75, 0.1), color: 0xe8e8ff },
    { geo: new THREE.CylinderGeometry(0.13, 0.2, 1.0, 5).rotateZ(-0.5).rotateY(2.2).translate(-0.4, 0.45 + 0.6, -0.35), color: 0xe8e8ff },
  ]);
  crystalGeo.scale(S, S, S);
  const pedGeo = mergeParts(THREE, [
    { geo: new THREE.CylinderGeometry(1.25, 1.5, 0.45, 10).translate(0, 0.225, 0), color: 0x8d8a86 },
    { geo: new THREE.CylinderGeometry(1.0, 1.05, 0.06, 10).translate(0, 0.47, 0), color: 0xbfb6a8 },
  ]);
  pedGeo.scale(S, S, S);
  const charge = new Float32Array(n);
  const aCharge = new THREE.InstancedBufferAttribute(charge, 1);
  aCharge.setUsage(THREE.DynamicDrawUsage);
  crystalGeo.setAttribute("aCharge", aCharge);
  const uT = { value: 0 };
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.22, metalness: 0.05, flatShading: true });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uCT = uT;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aCharge; varying float vCharge; varying float vCY; uniform float uCT;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvCharge = aCharge; vCY = position.y;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vCharge; varying float vCY; uniform float uCT;")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\nfloat cBand = smoothstep(0.0, 0.08, vCharge * 3.6 * " + S.toFixed(3) + " - vCY + 0.45 * " + S.toFixed(3) + ");\n" +
        "totalEmissiveRadiance += diffuseColor.rgb * (0.28 + 0.12 * sin(uCT * 2.4 + vCY) + cBand * (0.9 + 0.5 * sin(uCT * 14.0)) * step(0.001, vCharge));");
  };
  mat.customProgramCacheKey = () => "mg3-core-" + S.toFixed(2);
  const crystal = new THREE.InstancedMesh(crystalGeo, mat, n);
  crystal.name = "mg3CoreCrystals";
  crystal.castShadow = true; crystal.receiveShadow = false;
  crystal.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  crystal.frustumCulled = false;
  const ped = new THREE.InstancedMesh(pedGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true }), n);
  ped.name = "mg3CorePedestals";
  ped.castShadow = true; ped.receiveShadow = true;
  ped.frustumCulled = false;
  const group = new THREE.Group();
  group.add(crystal, ped);
  const P = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), col = new THREE.Color();
  for (let i = 0; i < n; i++) { P.push({ x: 0, y: 0, z: 0, yaw: 0, scale: 1, shake: 0 }); crystal.setColorAt(i, col.set(0xffffff)); }
  let dirty = false, dirtyC = false;
  function write(i) {
    const c = P[i];
    const sh = c.shake;
    e.set(sh * Math.sin(uT.value * 51 + i) * 0.06, c.yaw, sh * Math.cos(uT.value * 47 + i) * 0.06);
    q.setFromEuler(e);
    m.compose(p.set(c.x + sh * Math.sin(uT.value * 63) * 0.05, c.y, c.z), q, s.set(c.scale, c.scale, c.scale));
    crystal.setMatrixAt(i, m);
    dirty = true;
  }
  return {
    group, crystal, ped, n,
    place(i, x, y, z, hex, yaw) {
      const c = P[i]; c.x = x; c.y = y; c.z = z; c.yaw = yaw || 0; c.scale = 1; c.shake = 0;
      crystal.setColorAt(i, col.set(hex)); dirtyC = true;
      write(i);
      m.compose(p.set(x, y, z), q.setFromEuler(e.set(0, c.yaw, 0)), s.set(1, 1, 1));
      ped.setMatrixAt(i, m); ped.instanceMatrix.needsUpdate = true;
    },
    charge(i, f) { if (charge[i] !== f) { charge[i] = f; aCharge.needsUpdate = true; } },
    scale(i, k) { if (P[i].scale !== k) { P[i].scale = k; write(i); } },
    shake(i, k) { P[i].shake = k; write(i); },
    get(i) { return P[i]; },
    update(dt) {
      uT.value += dt;
      for (let i = 0; i < n; i++) if (P[i].shake > 0) write(i);
      if (dirty) { crystal.instanceMatrix.needsUpdate = true; dirty = false; }
      if (dirtyC && crystal.instanceColor) { crystal.instanceColor.needsUpdate = true; dirtyC = false; }
    },
  };
}

// the ring of light around a core that fills while it charges (one mesh, moved to the core being charged)
export function createChargeRing(THREE) {
  const geo = new THREE.RingGeometry(1.75, 2.25, 72, 1).rotateX(-PI / 2);
  const u = { uFrac: { value: 0 }, uKeep: { value: 0 }, uT: { value: 0 }, uCol: { value: new THREE.Color(0x8ff7ff) }, uA: { value: 1 } };
  const mat = new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    vertexShader: "varying vec2 vP; void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: [
      "uniform float uFrac; uniform float uKeep; uniform float uT; uniform vec3 uCol; uniform float uA; varying vec2 vP;",
      "void main() {",
      "  float a = atan(vP.x, -vP.y) / 6.28318 + 0.5;",
      "  float r = length(vP); float edge = smoothstep(1.75, 1.85, r) * (1.0 - smoothstep(2.15, 2.25, r));",
      "  float on = step(a, uFrac);",
      "  float tick = step(0.94, fract(a * 12.0));",
      "  vec3 c = mix(vec3(1.0) * 0.55, uCol * (1.3 + 0.4 * sin(uT * 10.0 - a * 30.0)), on);",
      "  float al = mix(0.32, 0.95, on) * edge * uA;",
      "  c = mix(c, vec3(1.0, 0.85, 0.4), step(abs(a - uKeep), 0.006) * step(0.01, uKeep));",
      "  gl_FragColor = vec4(c + tick * 0.15, al);",
      "}",
    ].join("\n"),
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = "mg3ChargeRing";
  mesh.renderOrder = 4;
  mesh.visible = false;
  mesh.frustumCulled = false;
  return {
    mesh,
    set(x, y, z, frac, hex, scale) { mesh.visible = true; mesh.position.set(x, y + 0.08, z); mesh.scale.setScalar(scale || 1); u.uFrac.value = frac; if (hex !== undefined) u.uCol.value.set(hex); },
    keep(f) { u.uKeep.value = f; },
    hide() { mesh.visible = false; },
    update(dt) { u.uT.value += dt; },
  };
}

// glowing pillow-rocks (the meteors; the Moon's rolling boulders use the same mesh in grey)
export function createMeteors(THREE, n, o) {
  o = o || {};
  const R = o.radius || 0.85;
  const geo = new THREE.SphereGeometry(R, 12, 9);
  const pa = geo.attributes.position;
  for (let i = 0; i < pa.count; i++) {
    const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i);
    const k = 1 + 0.16 * (vnoise(x * 2.1 + 5, z * 2.1 + y * 1.3) - 0.5) + 0.08 * Math.sin(y * 5 + x * 3);
    pa.setXYZ(i, x * k, y * k * 0.92, z * k);
  }
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ color: o.color === undefined ? 0xffb38a : o.color, emissive: o.emissive === undefined ? 0xff5a2a : o.emissive,
    emissiveIntensity: o.glow === undefined ? 0.85 : o.glow, roughness: 0.85, flatShading: !!o.flat });
  const mesh = new THREE.InstancedMesh(geo, mat, n);
  mesh.name = o.name || "mg3Meteors";
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const Z = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < n; i++) mesh.setMatrixAt(i, Z);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
  return {
    mesh, radius: R,
    set(i, x, y, z, rx, ry, rz, sx, sy, sz) { e.set(rx, ry, rz); q.setFromEuler(e); m.compose(p.set(x, y, z), q, s.set(sx, sy === undefined ? sx : sy, sz === undefined ? sx : sz)); mesh.setMatrixAt(i, m); },
    hide(i) { mesh.setMatrixAt(i, Z); },
    commit() { mesh.instanceMatrix.needsUpdate = true; },
  };
}

// ------------------------------------------------------------------------------------------------------------------
// THE EARTH
// ------------------------------------------------------------------------------------------------------------------
export const BIOMES = ["volcano", "ice", "jungle", "desert", "city", "ocean"];
export const BIOME_NAMES = ["THE VOLCANO", "THE ICE", "THE JUNGLE", "THE DESERT", "THE CITY", "THE OCEAN"];
export const BIOME_COLORS = [0xff7a3a, 0x9fe8ff, 0x7dff7a, 0xffd86a, 0xd8a8ff, 0x5ab8ff];
const R_PLAIN = 11, R_PLAY = 34.5, R_OUT = 76;
const CORE_R = 23;
const VA = 0.24, VR = 31;                                   // the volcano: polar angle / radius of its cone
const VX = VR * Math.sin(VA), VZ = VR * Math.cos(VA);
const OA = -SECT, OCR = 24;                                  // the ocean core's island
const OX = OCR * Math.sin(OA), OZ = OCR * Math.cos(OA);

function wrapA(a) { a = (a + PI) % TAU; if (a < 0) a += TAU; return a - PI; }

function bioH(b, x, z, r) {
  switch (b) {
    case 0: {
      const d = Math.hypot(x - VX, z - VZ);
      let cone = d < 12 ? 8.6 * Math.pow(1 - d / 12, 1.5) : 0;
      if (d < 2.5) cone -= (2.5 - d) * 0.95;
      return 0.45 * vnoise(x * 0.15, z * 0.15) + cone;
    }
    case 1: return 0.95 * Math.abs(vnoise(x * 0.12 + 7, z * 0.12) * 2 - 1) + 0.2 * vnoise(x * 0.5, z * 0.5);
    case 2: return 1.1 * vnoise(x * 0.1 + 3, z * 0.1) + 0.15 * vnoise(x * 0.6, z * 0.6);
    case 3: return 0.55 + 0.5 * Math.sin(x * 0.33 + z * 0.11 + 2.5 * vnoise(x * 0.08, z * 0.08));
    case 4: return 0.04;
    default: {
      let h = -1.4 * sstep(13.5, 19, r);
      const d = Math.hypot(x - OX, z - OZ);
      if (d < 5) h = Math.max(h, 0.45 - 0.075 * d * d);
      return h;
    }
  }
}
// the sample: height + which biome(s) it belongs to (scratch, no allocation)
const SMP = { h: 0, b: 0, nb: 0, w: 0, ring: 0, ocean: 0, r: 0 };
function sample(x, z) {
  const r = Math.hypot(x, z);
  const a = Math.atan2(x, z);
  let b = Math.round(a / SECT); b = ((b % 6) + 6) % 6;
  const off = wrapA(a - b * SECT);
  const edge = Math.abs(off) / (SECT / 2);
  let h = bioH(b, x, z, r), nb = b, w = 0;
  if (edge > 0.72) {
    nb = (b + (off > 0 ? 1 : 5)) % 6;
    w = 0.5 * sstep(0.72, 1.0, edge);
    h = h * (1 - w) + bioH(nb, x, z, r) * w;
  }
  const ring = sstep(R_PLAIN - 1.5, R_PLAIN + 4, r);
  let H = h * ring + (1 - ring) * 0.06 * vnoise(x * 0.4, z * 0.4);
  const oc = (b === 5 ? 1 - w : 0) + (nb === 5 && nb !== b ? w : 0);
  const out = sstep(37, 52, r);
  if (out > 0) H += out * (4.5 + 7 * vnoise(x * 0.07, z * 0.07)) * (1 - 0.72 * oc);
  SMP.h = H; SMP.b = b; SMP.nb = nb; SMP.w = w; SMP.ring = ring; SMP.ocean = oc * ring; SMP.r = r;
  return SMP;
}

export function createEarth3(ctx) {
  const THREE = ctx.THREE;
  const audio = ctx.audio;
  const group = new THREE.Group();
  group.name = "mg3earth";
  const C = new THREE.Color(), C2 = new THREE.Color();

  function heightAt(x, z) { return sample(x, z).h; }
  function waterAt(x, z) { const s = sample(x, z); return s.ocean > 0.02 && s.r > R_PLAIN ? 0 : -Infinity; }

  // ---- the cores (one per biome)
  const CORES = [];
  for (let b = 0; b < 6; b++) {
    const a = b * SECT + (b === 0 ? -0.16 : 0);
    const r = b === 5 ? OCR : CORE_R;
    const x = r * Math.sin(a), z = r * Math.cos(a);
    CORES.push({ x, z, y: heightAt(x, z), b, name: BIOME_NAMES[b], color: BIOME_COLORS[b], yaw: a });
  }

  // ---- ground: a polar grid out to R_OUT, vertex coloured per biome, with the "turn into a platypus" wave shader
  const RINGS = 54, SEG = 168;
  const radii = [];
  for (let k = 0; k <= RINGS; k++) radii.push(R_OUT * Math.pow(k / RINGS, 1.22));
  const nV = 1 + RINGS * SEG;
  const pos = new Float32Array(nV * 3), col = new Float32Array(nV * 3), bio = new Float32Array(nV);
  function groundColor(x, z, s, out) {
    const r = s.r;
    const bc = (b) => {
      const n = vnoise(x * 0.35 + b * 11, z * 0.35);
      switch (b) {
        case 0: { const d = Math.hypot(x - VX, z - VZ); C2.set(0x4b3d3a).lerp(C.set(0x6e3a2c), clamp(1 - d / 12, 0, 1) * 0.8 + n * 0.15); if (d < 3.2) C2.lerp(C.set(0xff6a2a), sstep(3.2, 2.2, d) * 0.85); return C2; }
        case 1: return C2.set(0xeef5fb).lerp(C.set(0xb8d8ee), n * 0.8);
        case 2: return C2.set(0x3f8f3c).lerp(C.set(0x2a6630), n);
        case 3: return C2.set(0xe6c88a).lerp(C.set(0xcfa463), 0.5 + 0.5 * Math.sin(x * 0.33 + z * 0.11 + 2.5 * vnoise(x * 0.08, z * 0.08)) * 0.8);
        case 4: { const rx = Math.abs(((x + 400) % 9) - 4.5), rz = Math.abs(((z + 400) % 9) - 4.5); C2.set(0x9a9ca2).lerp(C.set(0x8a8c93), n); if (rx > 3.6 || rz > 3.6) C2.set(0x55585f); return C2; }
        default: { const h = s.h; return C2.set(0xe8d7a6).lerp(C.set(0x5f9f9a), sstep(-0.1, -0.9, h)); }
      }
    };
    const tmp = out;
    tmp.copy(bc(s.b));
    if (s.w > 0) { const r0 = tmp.r, g0 = tmp.g, b0 = tmp.b; const nbC = bc(s.nb); tmp.setRGB(r0 * (1 - s.w) + nbC.r * s.w, g0 * (1 - s.w) + nbC.g * s.w, b0 * (1 - s.w) + nbC.b * s.w); }
    // the outer hills: rockier and darker up high (snowy over the ice)
    if (r > 37) { const hk = sstep(3, 9, s.h); tmp.lerp(C.set(s.b === 1 ? 0xffffff : 0x7d7468), hk * 0.6); }
    // the central plain: grass, and a stone pad in the middle
    const pl = 1 - s.ring;
    if (pl > 0) {
      const g = C.set(0x8fc76a).lerp(C2.set(0x77b25a), vnoise(x * 0.5, z * 0.5));
      if (r < 3.1) g.set(r > 2.6 ? 0xb3a892 : 0xd8cfbf);
      tmp.lerp(g, pl);
    }
    return tmp;
  }
  const cTmp = new THREE.Color();
  for (let k = 0, v = 0; k <= RINGS; k++) {
    const r = radii[k];
    const segs = k === 0 ? 1 : SEG;
    for (let j = 0; j < segs; j++) {
      const a = (j / SEG) * TAU + (k % 2) * (0.5 / SEG) * TAU;
      const x = r * Math.sin(a), z = r * Math.cos(a);
      const s = sample(x, z);
      pos[v * 3] = x; pos[v * 3 + 1] = s.h; pos[v * 3 + 2] = z;
      groundColor(x, z, s, cTmp);
      col[v * 3] = cTmp.r; col[v * 3 + 1] = cTmp.g; col[v * 3 + 2] = cTmp.b;
      bio[v] = s.ring < 0.35 || r > 40 ? -1 : s.w > 0.25 ? s.nb : s.b;
      v++;
    }
  }
  const idx = [];
  for (let j = 0; j < SEG; j++) idx.push(0, 1 + j, 1 + ((j + 1) % SEG));
  for (let k = 1; k < RINGS; k++) {
    const a0 = 1 + (k - 1) * SEG, b0 = 1 + k * SEG;
    for (let j = 0; j < SEG; j++) {
      const j1 = (j + 1) % SEG;
      if (k % 2 === 1) { idx.push(a0 + j, b0 + j, b0 + j1, a0 + j, b0 + j1, a0 + j1); }
      else { idx.push(a0 + j, b0 + j, a0 + j1, a0 + j1, b0 + j, b0 + j1); }
    }
  }
  const gGeo = new THREE.BufferGeometry();
  gGeo.setIndex(idx);
  gGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  gGeo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  gGeo.setAttribute("aBio", new THREE.BufferAttribute(bio, 1));
  gGeo.computeVertexNormals();
  gGeo.computeBoundingSphere();
  const uTurnR = { value: [0, 0, 0, 0, 0, 0] };
  const uCoreP = { value: CORES.map((c) => new THREE.Vector2(c.x, c.z)) };
  const furA = new THREE.Color(0x6b4a30), furB = new THREE.Color(0x9a6c45), furGlow = new THREE.Color(0xff9ee8);
  const uFurA = { value: new THREE.Vector3(furA.r, furA.g, furA.b) }, uFurB = { value: new THREE.Vector3(furB.r, furB.g, furB.b) }, uGlowC = { value: new THREE.Vector3(furGlow.r, furGlow.g, furGlow.b) };
  const gMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
  gMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTurnR = uTurnR; sh.uniforms.uCoreP = uCoreP; sh.uniforms.uFurA = uFurA; sh.uniforms.uFurB = uFurB; sh.uniforms.uGlowC = uGlowC;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aBio; uniform float uTurnR[6]; uniform vec2 uCoreP[6]; varying float vTurn; varying float vRingD;")
      .replace("#include <begin_vertex>", [
        "#include <begin_vertex>",
        "float tr = 0.0; vec2 cp = vec2(0.0);",
        "for (int i = 0; i < 6; i++) { if (abs(aBio - float(i)) < 0.5) { tr = uTurnR[i]; cp = uCoreP[i]; } }",
        "float dd = distance(position.xz, cp);",
        "vRingD = dd;",
        "vTurn = aBio < -0.5 ? 0.0 : clamp((tr - dd) / 4.0, 0.0, 1.0) * step(0.01, tr);",
      ].join("\n"));
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uFurA; uniform vec3 uFurB; uniform vec3 uGlowC; varying float vTurn; varying float vRingD;")
      .replace("#include <color_fragment>", [
        "#include <color_fragment>",
        "float stp = 0.5 + 0.5 * sin(vRingD * 1.05);",
        "diffuseColor.rgb = mix(diffuseColor.rgb, mix(uFurA, uFurB, stp), vTurn * 0.8);",
      ].join("\n"))
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += uGlowC * vTurn * (1.0 - vTurn) * 2.2;");
  };
  gMat.customProgramCacheKey = () => "mg3-earth-ground";
  const ground = new THREE.Mesh(gGeo, gMat);
  ground.name = "mg3Ground";
  ground.receiveShadow = true;
  group.add(ground);

  // ---- the ocean water (only over the ocean sector; the ground hides it where it is dry)
  const wGeo = new THREE.RingGeometry(R_PLAIN, R_OUT, 40, 8, OA - PI / 2 - 0.75, 1.5).rotateX(-PI / 2);
  const uWT = { value: 0 };
  const wMat = new THREE.MeshStandardMaterial({ color: 0x3a9ad0, transparent: true, opacity: 0.74, roughness: 0.12, metalness: 0.15, depthWrite: false });
  wMat.onBeforeCompile = (sh) => {
    sh.uniforms.uWT = uWT;
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform float uWT;")
      .replace("#include <beginnormal_vertex>", "vec3 objectNormal = normalize(vec3(0.06 * sin(position.x * 0.9 + uWT * 1.7), 1.0, 0.06 * cos(position.z * 0.8 + uWT * 1.3)));\n#ifdef USE_TANGENT\nvec3 objectTangent = vec3(tangent.xyz);\n#endif")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\ntransformed.y += 0.05 * sin(position.x * 0.7 + uWT * 1.6) * cos(position.z * 0.6 - uWT * 1.2);");
  };
  wMat.customProgramCacheKey = () => "mg3-water";
  const water = new THREE.Mesh(wGeo, wMat);
  water.name = "mg3Water";
  water.renderOrder = 2;
  group.add(water);

  // ---- the sky dome
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uTop: { value: new THREE.Color(0x4f9cf5) }, uMid: { value: new THREE.Color(0xa9d4ff) }, uLow: { value: new THREE.Color(0xd9eeff) } },
    vertexShader: "varying vec3 vD; void main() { vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "uniform vec3 uTop; uniform vec3 uMid; uniform vec3 uLow; varying vec3 vD; void main() { float h = vD.y; vec3 c = mix(uLow, uMid, smoothstep(0.0, 0.18, h)); c = mix(c, uTop, smoothstep(0.18, 0.75, h)); gl_FragColor = vec4(c, 1.0); }",
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(150, 32, 14), skyMat);
  sky.name = "mg3Sky";
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  group.add(sky);

  // ---- the volcano's lava (glows and bubbles) and the clouds
  const lavaY = heightAt(VX, VZ) + 0.3;
  const lavaMat = new THREE.MeshBasicMaterial({ color: 0xff6a20 });
  const lava = new THREE.Mesh(new THREE.CircleGeometry(2.2, 24).rotateX(-PI / 2), lavaMat);
  lava.position.set(VX, lavaY, VZ);
  lava.name = "mg3Lava";
  group.add(lava);

  // ---- props: InstancedMeshes, placed with a seeded random, each with its biome (for the turn tint)
  const rand = rng(31337);
  const props = [];      // { mesh, biome[], base[] (hex) }
  const colliders = [];
  for (const c of CORES) colliders.push({ x: c.x, z: c.z, r: 1.3, on: true });
  const okSpot = (x, z, gap) => {
    if (Math.hypot(x, z) < R_PLAIN + 1.5) return false;
    for (const c of CORES) if (Math.hypot(x - c.x, z - c.z) < (gap || 4.2)) return false;
    return true;
  };
  function spot(b, rMin, rMax, spread) {
    for (let k = 0; k < 40; k++) {
      const a = b * SECT + (rand() - 0.5) * SECT * (spread || 0.85), r = rMin + rand() * (rMax - rMin);
      const x = r * Math.sin(a), z = r * Math.cos(a);
      if (okSpot(x, z)) return { x, z, a };
    }
    return null;
  }
  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S3 = new THREE.Vector3();
  function makeProp(name, geo, list, o) {
    o = o || {};
    const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: o.rough === undefined ? 0.85 : o.rough, flatShading: true }), Math.max(1, list.length));
    mesh.name = name;
    mesh.castShadow = o.shadow !== false; mesh.receiveShadow = !!o.receive;
    const biome = [], base = [];
    list.forEach((it, i) => {
      E.set(it.rx || 0, it.yaw || 0, it.rz || 0); Q.setFromEuler(E);
      M4.compose(V.set(it.x, it.y, it.z), Q, S3.set(it.sx, it.sy, it.sz));
      mesh.setMatrixAt(i, M4);
      mesh.setColorAt(i, C.set(it.color === undefined ? 0xffffff : it.color));
      biome.push(it.b); base.push(it.color === undefined ? 0xffffff : it.color);
      if (it.col) colliders.push({ x: it.x, z: it.z, r: it.col, on: true });
    });
    mesh.count = list.length;
    mesh.computeBoundingSphere && mesh.computeBoundingSphere();
    group.add(mesh);
    props.push({ mesh, biome, base, fur: o.fur });
    return mesh;
  }
  // trees: the jungle (and a few on the plain)
  const trees = [];
  for (let i = 0; i < 30; i++) { const p = spot(2, 13, 34); if (!p) continue; const k = 0.9 + rand() * 0.7; trees.push({ x: p.x, z: p.z, y: heightAt(p.x, p.z) - 0.1, yaw: rand() * TAU, sx: k, sy: k * (0.9 + rand() * 0.4), sz: k, b: 2, color: rand() < 0.3 ? 0xd8ffd0 : 0xffffff, col: 0.35 * k }); }
  for (let i = 0; i < 7; i++) { const a = (i / 7) * TAU + 0.3, r = 7.5 + rand() * 2; const x = r * Math.sin(a), z = r * Math.cos(a); trees.push({ x, z, y: heightAt(x, z) - 0.1, yaw: rand() * TAU, sx: 0.8, sy: 0.85, sz: 0.8, b: -1, color: 0xfff4d8, col: 0.3 }); }
  makeProp("mg3Trees", mergeParts(THREE, [
    { geo: new THREE.CylinderGeometry(0.16, 0.26, 2.2, 6).translate(0, 1.1, 0), color: 0x6b4a2e },
    { geo: new THREE.IcosahedronGeometry(1.25, 0).translate(0, 2.7, 0), color: 0x3f9a44 },
    { geo: new THREE.IcosahedronGeometry(0.9, 0).translate(0.5, 3.4, 0.2), color: 0x4fb050 },
    { geo: new THREE.IcosahedronGeometry(0.8, 0).translate(-0.55, 3.1, -0.3), color: 0x38893c },
  ]), trees, { fur: true });
  // cacti: the desert
  const cacti = [];
  for (let i = 0; i < 16; i++) { const p = spot(3, 13, 34); if (!p) continue; const k = 0.8 + rand() * 0.6; cacti.push({ x: p.x, z: p.z, y: heightAt(p.x, p.z) - 0.1, yaw: rand() * TAU, sx: k, sy: k, sz: k, b: 3, col: 0.3 * k }); }
  makeProp("mg3Cacti", mergeParts(THREE, [
    { geo: new THREE.CylinderGeometry(0.26, 0.3, 2.2, 7).translate(0, 1.1, 0), color: 0x4f9a4a },
    { geo: new THREE.SphereGeometry(0.26, 7, 4, 0, TAU, 0, PI / 2).translate(0, 2.2, 0), color: 0x4f9a4a },
    { geo: new THREE.CylinderGeometry(0.15, 0.17, 0.8, 6).translate(0, 0.4, 0).rotateZ(-1.1).translate(0.25, 1.0, 0), color: 0x4a9145 },
    { geo: new THREE.CylinderGeometry(0.15, 0.15, 0.8, 6).translate(0.95, 1.65, 0), color: 0x4a9145 },
    { geo: new THREE.SphereGeometry(0.18, 6, 4).translate(0.1, 2.45, 0), color: 0xff7ab8 },
  ]), cacti, { fur: true });
  // ice spikes: the ice
  const spikes = [];
  for (let i = 0; i < 20; i++) { const p = spot(1, 13, 34); if (!p) continue; const k = 0.7 + rand() * 0.9; spikes.push({ x: p.x, z: p.z, y: heightAt(p.x, p.z) - 0.2, yaw: rand() * TAU, rx: (rand() - 0.5) * 0.3, rz: (rand() - 0.5) * 0.3, sx: k, sy: k * (0.8 + rand() * 0.8), sz: k, b: 1, color: rand() < 0.5 ? 0xffffff : 0xd8f0ff, col: 0.45 * k }); }
  makeProp("mg3Spikes", mergeParts(THREE, [
    { geo: new THREE.ConeGeometry(0.6, 3.2, 6).translate(0, 1.6, 0), color: 0xcfeaff },
    { geo: new THREE.ConeGeometry(0.35, 1.7, 5).translate(0, 0.85, 0).rotateZ(0.4).translate(0.45, 0, 0.1), color: 0xb5ddff },
  ]), spikes, { rough: 0.25, fur: true });
  // buildings: the city (on the road grid's blocks)
  const blds = [];
  const BCOL = [0xc9cdd6, 0xe0d6c4, 0xaab8d0, 0xd8c8e0, 0xb9c4b0];
  for (let gx = -40; gx <= 40; gx += 9) for (let gz = -40; gz <= 40; gz += 9) {
    const x = gx + 0.0, z = gz + 0.0;
    const s = sample(x, z);
    if (s.b !== 4 || s.w > 0.2 || s.r < 13 || s.r > 33.5 || !okSpot(x, z, 5)) continue;
    const w = 3.2 + rand() * 2.2, d = 3.2 + rand() * 2.2, h = 3 + rand() * 7;
    blds.push({ x, z, y: 0, yaw: 0, sx: w, sy: h, sz: d, b: 4, color: BCOL[(rand() * BCOL.length) | 0], col: Math.min(w, d) * 0.62 });
  }
  makeProp("mg3Buildings", mergeParts(THREE, [
    { geo: new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), color: (x, y) => (y > 0.98 ? 0x8a8f99 : 0xffffff) },
    { geo: new THREE.BoxGeometry(1.02, 0.08, 1.02).translate(0, 0.35, 0), color: 0x6fa0d8 },
    { geo: new THREE.BoxGeometry(1.02, 0.08, 1.02).translate(0, 0.62, 0), color: 0x6fa0d8 },
    { geo: new THREE.BoxGeometry(1.02, 0.08, 1.02).translate(0, 0.86, 0), color: 0x6fa0d8 },
  ]), blds, { receive: true, fur: true });
  // rocks everywhere (ocean rocks, desert boulders, volcanic bombs ...)
  const rocks = [];
  const RCOL = [0x5a4a46, 0xc8d8e8, 0x6f7a60, 0xb89a6a, 0x8a8a8a, 0x8f8a7a];
  for (let b = 0; b < 6; b++) for (let i = 0; i < 8; i++) { const p = spot(b, 13, 35, 0.95); if (!p) continue; const k = 0.4 + rand() * 0.9; rocks.push({ x: p.x, z: p.z, y: heightAt(p.x, p.z) + 0.1 * k, yaw: rand() * TAU, rx: rand(), sx: k * 1.2, sy: k * 0.8, sz: k, b, color: RCOL[b], col: k > 0.9 ? 0.8 * k : 0 }); }
  makeProp("mg3Rocks", mergeParts(THREE, [{ geo: new THREE.IcosahedronGeometry(1, 0), color: 0xffffff }]), rocks, { receive: true, fur: true });
  // clouds
  const clouds = [];
  for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU + rand() * 0.4, r = 22 + rand() * 40; clouds.push({ x: r * Math.sin(a), z: r * Math.cos(a), y: 22 + rand() * 9, yaw: rand() * TAU, sx: 3.5 + rand() * 3, sy: 1.1 + rand() * 0.6, sz: 2.4 + rand() * 1.6, b: -1 }); }
  const cloudMesh = makeProp("mg3Clouds", mergeParts(THREE, [
    { geo: new THREE.IcosahedronGeometry(1, 1), color: 0xffffff },
    { geo: new THREE.IcosahedronGeometry(0.7, 1).translate(0.8, 0.15, 0.2), color: 0xf4f8ff },
    { geo: new THREE.IcosahedronGeometry(0.65, 1).translate(-0.85, 0.05, -0.1), color: 0xf4f8ff },
  ]), clouds, { shadow: false });
  cloudMesh.material.flatShading = false;
  cloudMesh.material.emissive = new THREE.Color(0x8090a0);

  // ---- the cores
  const cores = createCores(THREE, 6, { scale: 1 });
  CORES.forEach((c, i) => cores.place(i, c.x, c.y, c.z, c.color, c.yaw));
  group.add(cores.group);

  // ---- turning a biome brown (the wave) + tinting its props
  const turnT = [-1, -1, -1, -1, -1, -1];
  function tintProps(b, on) {
    for (const pr of props) {
      if (!pr.fur) continue;
      let any = false;
      for (let i = 0; i < pr.biome.length; i++) {
        if (pr.biome[i] !== b) continue;
        if (on) C.set(pr.base[i]).lerp(C2.set(i % 2 ? 0x9a6c45 : 0x6b4a30), 0.72); else C.set(pr.base[i]);
        pr.mesh.setColorAt(i, C); any = true;
      }
      if (any && pr.mesh.instanceColor) pr.mesh.instanceColor.needsUpdate = true;
    }
  }
  function turnBiome(b, quiet) {
    if (b < 0 || b > 5) return;
    turnT[b] = quiet ? 99 : 0;
    uTurnR.value[b] = quiet ? 60 : 0.01;
    tintProps(b, true);
  }
  function resetTurns() {
    for (let b = 0; b < 6; b++) { turnT[b] = -1; uTurnR.value[b] = 0; tintProps(b, false); }
  }

  let t = 0;
  const world = {
    name: "mg3earth", group, heightAt, waterAt, colliders, CORES, cores, BIOMES,
    maxStep: 0.6,
    confine(o, rad) { const r = Math.hypot(o.x, o.z), m = R_PLAY - (rad || 0); if (r > m) { o.x *= m / r; o.z *= m / r; } },
    env: { background: 0xd9eeff, fog: [0xd9eeff, 42, 105], hemi: [0xe8f4ff, 0x7a8a5a, 1.2], sun: [0xfff2dc, 2.2], sunDir: [0.45, 0.8, -0.35], far: 200 },
    biomeAt(x, z) { const s = sample(x, z); return s.ring < 0.5 ? -1 : s.w > 0.25 ? s.nb : s.b; },
    turnBiome, resetTurns,
    get turnState() { return uTurnR.value.slice(); },
    lavaPos: { x: VX, y: lavaY, z: VZ },
    update(dt) {
      t += dt;
      uWT.value = t;
      cores.update(dt);
      const k = 0.6 + 0.4 * Math.sin(t * 2.3) * Math.sin(t * 0.7 + 1);
      lavaMat.color.setRGB(1, 0.34 + 0.18 * k, 0.08 + 0.06 * k);
      for (let b = 0; b < 6; b++) if (turnT[b] >= 0 && turnT[b] < 99) { turnT[b] += dt; uTurnR.value[b] = Math.min(60, 0.01 + turnT[b] * 11); if (turnT[b] > 6) turnT[b] = 99; }
      cloudMesh.rotation.y = t * 0.004;
    },
    reset() { resetTurns(); for (let i = 0; i < 6; i++) { cores.scale(i, 1); cores.charge(i, 0); cores.shake(i, 0); } },
    onFootstep(wx, wz, strength, i, wet, pan) {
      if (wet) { audio.step("water", strength * 0.7, pan); return; }
      const b = world.biomeAt(wx, wz);
      audio.step(b === 0 ? "basalt" : b === 1 ? "rock" : b === 2 ? "leaves" : b === 3 ? "sand" : b === 4 ? "concrete" : b === 5 ? "sand" : "grass", strength * 0.7, pan);
    },
    onLand(x, z, h, impact, wet) { if (wet) audio.splashSmall(); else audio.cushionLand(impact * 0.5); },
  };
  return world;
}
