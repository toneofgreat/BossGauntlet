// mg3-moon.js - MINIGAME 3 "PLANET PLATYPUS": THE MOON (part 2) and SPACE (the two morph cutscenes). Shared key
// "mg3moon". Pure game module: no DOM, no input listeners, nothing allocated per frame.
//
//   createMoon3(ctx) -> world (LEVELS.md A4b + LEVELS4.md A6: fallOff, killY, maxStep) plus:
//     CORES: [{ x, z, y, name, plat }]   the five MOON CORES (crater rim, mesa top, three floating-rock routes)
//     PLATS: [{ x, z, r, top, core }]    every raised / floating platform (the bot and the hints read them)
//     LANES: [{ x0, z0, x1, z1 }]        where the moon boulders roll
//     ROUTES: [[platform index ...] per core]   the jumps that lead to each core, in order
//     cores, boulders (createMeteors handles), stars, sky (a group for the Earth-platypus in the sky)
//     solidAt(x, z) -> bool              is there ground (not the void)?
//   A chunk of grey moon (a disc r 30 with a rocky underside) floating in space; craters; a ring-shaped crater rim and a
//   two-tier mesa you can only jump onto because you FLOAT (gravity 5.5, jump 6.5: apex 3.8 m); chains of floating
//   rocks off its edges. Falling off = into space (killY), the level puts you back on the last safe ground.
//
//   createSpace3(ctx) -> world: stars and a soft sun (the Earth and Moon morphs are parented in by the level).
//
// Budget: ground 1, platforms 1, rocks 1, stars 1, cores 2, boulders 1, (Earth-platypus 1) = 8 calls, about 45k tris.
import { vnoise, sstep, rng, mergeParts, createCores, createMeteors } from "./mg3-planet.js";

const PI = Math.PI, TAU = PI * 2;
const MOON_R = 30;
const CRATER = { x: -13, z: 2, rIn: 4.2, rOut: 6.4, top: 2.4 };
// decorative shallow craters (smooth: walkable)
const BOWLS = [[5, 8, 5, 0.8], [-6, -26, 3.2, 0.5], [19, 19, 4, 0.6], [-22, 16, 3.5, 0.5], [12, -22, 3, 0.45], [-2, -8, 2.4, 0.35]];

// platforms: x, z, r, top. core: the core index standing on it (-1 none)
export const PLATS = [
  // the mesa (two tiers) south-east
  { x: 14, z: -4, r: 4.5, top: 2.2, core: -1, kind: "mesa" },
  { x: 14, z: -4, r: 2.4, top: 4.6, core: 1, kind: "mesa" },
  // east chain
  { x: 34.0, z: 10.0, r: 2.0, top: 1.0, core: -1, kind: "rock" },
  { x: 39.0, z: 14.5, r: 1.9, top: 2.4, core: -1, kind: "rock" },
  { x: 41.5, z: 21.5, r: 2.6, top: 3.4, core: 2, kind: "rock" },
  // north staircase
  { x: -3, z: 34, r: 2.0, top: 1.6, core: -1, kind: "rock" },
  { x: -7.5, z: 38.5, r: 2.0, top: 3.8, core: -1, kind: "rock" },
  { x: -3.5, z: 43.5, r: 2.0, top: 6.0, core: -1, kind: "rock" },
  { x: 2.5, z: 47.0, r: 2.8, top: 7.6, core: 3, kind: "rock" },
  // far west
  { x: -33.2, z: -7.4, r: 2.3, top: 0.8, core: -1, kind: "rock" },
  { x: -39.2, z: -11.4, r: 2.1, top: 1.8, core: -1, kind: "rock" },
  { x: -45, z: -8, r: 3.0, top: 2.6, core: 4, kind: "rock" },
];
// the jump routes per core: [x, z, top] stepping stones from the moon's floor (the bot follows them; hints name them)
export const ROUTES = [
  [{ x: -13, z: -6.6, top: 0, ground: true }, { x: -13, z: -3.4, top: 2.4 }],
  [{ x: 14, z: -11, top: 0, ground: true }, { x: 14, z: -7.9, top: 2.2 }, { x: 14, z: -5.6, top: 4.6 }],
  [{ x: 27.5, z: 7.6, top: 0, ground: true }, { x: 34.0, z: 10.0, top: 1.0 }, { x: 39.0, z: 14.5, top: 2.4 }, { x: 40.8, z: 19.9, top: 3.4 }],
  [{ x: -2, z: 27.5, top: 0, ground: true }, { x: -3, z: 34, top: 1.6 }, { x: -7.5, z: 38.5, top: 3.8 }, { x: -3.5, z: 43.5, top: 6.0 }, { x: 1.4, z: 45.8, top: 7.6 }],
  [{ x: -27.5, z: -6.4, top: 0, ground: true }, { x: -33.2, z: -7.4, top: 0.8 }, { x: -39.2, z: -11.4, top: 1.8 }, { x: -43.2, z: -8.9, top: 2.6 }],
];
export const LANES = [
  { x0: -27, z0: -13.5, x1: 27, z1: -11.5 },
  { x0: 22.5, z0: -18, x1: 22.5, z1: 18 },
  { x0: -24, z0: 14, x1: 8, z1: 26.5 },
];
export const MOON_START = { x: 0, z: -20, yaw: 0 };

function baseH(x, z) {
  const r = Math.hypot(x, z);
  let h = 0.18 * vnoise(x * 0.25, z * 0.25) + 0.08 * vnoise(x * 0.9, z * 0.9) - 0.6 * sstep(25, MOON_R, r);
  for (let i = 0; i < BOWLS.length; i++) {
    const B = BOWLS[i], d = Math.hypot(x - B[0], z - B[1]), R = B[2];
    if (d < R * 1.35) { const k = d / R; h += k < 1 ? -B[3] * (1 - k * k) : 0; h += B[3] * 0.45 * Math.exp(-Math.pow((k - 1.05) * 4, 2)); }
  }
  const dc = Math.hypot(x - CRATER.x, z - CRATER.z);
  if (dc < CRATER.rIn) h -= 0.55 * (1 - Math.pow(dc / CRATER.rIn, 2));
  return h;
}

export function createMoon3(ctx) {
  const THREE = ctx.THREE;
  const audio = ctx.audio;
  const group = new THREE.Group();
  group.name = "mg3moon";
  const C = new THREE.Color();

  function solidAt(x, z) { return Math.hypot(x, z) <= MOON_R; }
  function heightAt(x, z) {
    let h = solidAt(x, z) ? baseH(x, z) : -100;
    const dc = Math.hypot(x - CRATER.x, z - CRATER.z);
    if (dc >= CRATER.rIn && dc <= CRATER.rOut && CRATER.top > h) h = CRATER.top;
    for (let i = 0; i < PLATS.length; i++) {
      const p = PLATS[i];
      if (p.top > h && (x - p.x) * (x - p.x) + (z - p.z) * (z - p.z) <= p.r * p.r) h = p.top;
    }
    return h;
  }
  // which platform you stand on (-1 floor / crater rim -2)
  function platAt(x, z, y) {
    let best = -1, bt = -1e9;
    for (let i = 0; i < PLATS.length; i++) { const p = PLATS[i]; if (Math.hypot(x - p.x, z - p.z) <= p.r && Math.abs(y - p.top) < 0.4 && p.top > bt) { bt = p.top; best = i; } }
    if (best < 0) { const dc = Math.hypot(x - CRATER.x, z - CRATER.z); if (dc >= CRATER.rIn && dc <= CRATER.rOut && Math.abs(y - CRATER.top) < 0.4) return -2; }
    return best;
  }

  // ---- the cores (on top of their platforms)
  const CORES = [];
  { const a = PI + 0.7; const x = CRATER.x + Math.sin(a) * 5.3, z = CRATER.z + Math.cos(a) * 5.3; CORES.push({ x, z, y: CRATER.top, name: "THE CRATER RIM", plat: -2 }); }
  for (let ci = 1; ci < 5; ci++) { const i = PLATS.findIndex((p) => p.core === ci); const p = PLATS[i]; CORES.push({ x: p.x, z: p.z, y: p.top, name: ci === 1 ? "THE MESA" : ci === 2 ? "THE EAST ROCKS" : ci === 3 ? "THE HIGH ROCKS" : "THE FAR ROCK", plat: i }); }

  // ---- the ground: a polar grid out to the rim, grey, craters darker
  const RINGS = 40, SEG = 120;
  const nV = 1 + RINGS * SEG;
  const pos = new Float32Array(nV * 3), col = new Float32Array(nV * 3);
  for (let k = 0, v = 0; k <= RINGS; k++) {
    const r = MOON_R * Math.pow(k / RINGS, 0.9);
    const segs = k === 0 ? 1 : SEG;
    for (let j = 0; j < segs; j++) {
      const a = (j / SEG) * TAU + (k % 2) * (0.5 / SEG) * TAU;
      const rr = k === RINGS ? r * (1 + 0.012 * Math.sin(a * 7)) : r;
      const x = rr * Math.sin(a), z = rr * Math.cos(a);
      const h = baseH(x, z);
      pos[v * 3] = x; pos[v * 3 + 1] = h; pos[v * 3 + 2] = z;
      const n = vnoise(x * 0.6, z * 0.6);
      C.set(0xa3a19c).lerp(new THREE.Color(0x85837f), n * 0.7);
      if (h < -0.05) C.lerp(new THREE.Color(0x6f6d6a), Math.min(1, -h * 1.3));
      if (h > 0.12) C.lerp(new THREE.Color(0xd2d0cb), Math.min(1, (h - 0.12) * 2.5));
      col[v * 3] = C.r; col[v * 3 + 1] = C.g; col[v * 3 + 2] = C.b;
      v++;
    }
  }
  const idx = [];
  for (let j = 0; j < SEG; j++) idx.push(0, 1 + j, 1 + ((j + 1) % SEG));
  for (let k = 1; k < RINGS; k++) {
    const a0 = 1 + (k - 1) * SEG, b0 = 1 + k * SEG;
    for (let j = 0; j < SEG; j++) { const j1 = (j + 1) % SEG; if (k % 2 === 1) idx.push(a0 + j, b0 + j, b0 + j1, a0 + j, b0 + j1, a0 + j1); else idx.push(a0 + j, b0 + j, a0 + j1, a0 + j1, b0 + j, b0 + j1); }
  }
  const gGeo = new THREE.BufferGeometry();
  gGeo.setIndex(idx);
  gGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  gGeo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  gGeo.computeVertexNormals();
  gGeo.computeBoundingSphere();
  const ground = new THREE.Mesh(gGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 }));
  ground.name = "mg3MoonGround";
  ground.receiveShadow = true;
  group.add(ground);

  // ---- platforms + the underside of the moon chunk: one merged mesh (lathes, jittered)
  const rand = rng(4242);
  function lathe(profile, segs, jit, seed) {
    const pts = profile.map((p) => new THREE.Vector2(p[0], p[1]));
    const g = new THREE.LatheGeometry(pts, segs);
    const pa = g.attributes.position;
    for (let i = 0; i < pa.count; i++) {
      const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i), r = Math.hypot(x, z);
      if (r < 1e-3) continue;
      const a = Math.atan2(x, z);
      const k = 1 - jit * vnoise(Math.cos(a) * 2 + seed, Math.sin(a) * 2 + y * 0.6 + seed);
      pa.setXYZ(i, x * k, y, z * k);
    }
    return g;
  }
  const parts = [];
  const top = (y0) => (x, y) => (y > y0 - 0.05 ? 0xd6d4cf : y > y0 - 0.6 ? 0xa9a7a2 : 0x86847f);
  // the underside of the chunk
  parts.push({ geo: lathe([[MOON_R * 1.004, -0.62], [MOON_R * 0.96, -2.4], [MOON_R * 0.8, -6], [MOON_R * 0.55, -10], [MOON_R * 0.25, -14], [0.01, -16]], 64, 0.05, 1), color: (x, y) => (y > -1.2 ? 0x9a9894 : y > -7 ? 0x7f7d79 : 0x6a6865) });
  // the crater rim: a ring wall
  {
    const R0 = CRATER.rIn, R1 = CRATER.rOut, T = CRATER.top;
    const g = lathe([[R0, -0.7], [R0 - 0.05, T - 0.25], [R0 + 0.2, T], [R1 - 0.2, T], [R1 + 0.05, T - 0.25], [R1 + 0.35, -0.3]], 56, 0.0, 3);
    g.translate(CRATER.x, 0, CRATER.z);
    parts.push({ geo: g, color: top(T) });
  }
  for (let i = 0; i < PLATS.length; i++) {
    const p = PLATS[i];
    const floating = p.kind === "rock";
    const prof = floating
      ? [[0.01, p.top], [p.r * 0.92, p.top], [p.r, p.top - 0.22], [p.r * 0.98, p.top - 0.7], [p.r * 0.75, p.top - 1.6], [p.r * 0.4, p.top - 2.6 - p.r * 0.4], [0.01, p.top - 3.2 - p.r * 0.5]]
      : [[0.01, p.top], [p.r - 0.15, p.top], [p.r, p.top - 0.2], [p.r + 0.05, -0.6]];
    const g = lathe(prof, floating ? 14 : 30, floating ? 0.06 : 0.0, i * 3.7);
    g.translate(p.x, 0, p.z);
    parts.push({ geo: g, color: top(p.top) });
  }
  const platMesh = new THREE.Mesh(mergeParts(THREE, parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true }));
  platMesh.name = "mg3MoonPlatforms";
  platMesh.castShadow = true; platMesh.receiveShadow = true;
  group.add(platMesh);

  // ---- small moon rocks scattered (decoration, no collision)
  const rocks = new THREE.InstancedMesh(mergeParts(THREE, [{ geo: new THREE.IcosahedronGeometry(1, 0), color: 0xa8a6a1 }]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true }), 34);
  rocks.name = "mg3MoonRocks";
  rocks.castShadow = true; rocks.receiveShadow = true;
  {
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3();
    let n = 0;
    for (let k = 0; k < 120 && n < 34; k++) {
      const a = rand() * TAU, r = 3 + rand() * 25, x = r * Math.sin(a), z = r * Math.cos(a);
      if (Math.hypot(x - MOON_START.x, z - MOON_START.z) < 4) continue;
      if (Math.hypot(x - CRATER.x, z - CRATER.z) < CRATER.rOut + 1.2) continue;
      if (Math.hypot(x - 14, z + 4) < 5.5) continue;
      let onLane = false;
      for (const L of LANES) { const dx = L.x1 - L.x0, dz = L.z1 - L.z0, l2 = dx * dx + dz * dz, t = Math.max(0, Math.min(1, ((x - L.x0) * dx + (z - L.z0) * dz) / l2)); if (Math.hypot(x - L.x0 - dx * t, z - L.z0 - dz * t) < 2) onLane = true; }
      if (onLane) continue;
      const s = 0.18 + rand() * 0.42;
      E.set(rand() * 3, rand() * 3, rand() * 3); Q.setFromEuler(E);
      M.compose(V.set(x, baseH(x, z) + s * 0.3, z), Q, S.set(s * 1.3, s * 0.8, s));
      rocks.setMatrixAt(n++, M);
    }
    rocks.count = n;
  }
  group.add(rocks);

  // ---- the stars (and a sky group the level parents the Earth-platypus into)
  const stars = makeStars(THREE, 1400, 220, 7);
  group.add(stars, makeNebula(THREE, 260, 0.75));
  const sky = new THREE.Group();
  sky.name = "mg3MoonSky";
  group.add(sky);

  // ---- the cores, the boulders
  const cores = createCores(THREE, 5, { scale: 0.72 });
  CORES.forEach((c, i) => cores.place(i, c.x, c.y, c.z, [0xe8f0ff, 0xc8b8ff, 0xa8e8ff, 0xffe0a8, 0xffb8e0][i], Math.atan2(-c.x, -c.z)));
  group.add(cores.group);
  const boulders = createMeteors(THREE, LANES.length, { radius: 1.05, color: 0x9c9a95, emissive: 0x000000, glow: 0, name: "mg3Boulders", flat: true });
  group.add(boulders.mesh);

  const colliders = CORES.map((c) => ({ x: c.x, z: c.z, r: 0.95, on: true }));
  let t = 0;
  const world = {
    name: "mg3moon", group, heightAt, solidAt, platAt, colliders, CORES, PLATS, ROUTES, LANES, CRATER, cores, boulders, stars, sky,
    baseH,
    maxStep: 0.5, fallOff: true, killY: -6.5, coyote: 0.14,
    env: { background: 0x0a0e26, fog: [0x0a0e26, 80, 250], hemi: [0xc8d4ff, 0x3a3a48, 0.75], sun: [0xfff8ee, 2.3], sunDir: [-0.5, 0.75, -0.45], far: 320, dark: true },
    update(dt) { t += dt; cores.update(dt); stars.rotation.y = t * 0.003; },
    reset() { for (let i = 0; i < 5; i++) { cores.scale(i, 1); cores.charge(i, 0); cores.shake(i, 0); } },
    onFootstep(wx, wz, strength, i, wet, pan) { audio.step("ash", strength * 0.55, pan); },
    onLand(x, z, h, impact) { audio.cushionLand(impact * 0.45); },
    onFall: null,
  };
  return world;
}

export function makeStars(THREE, n, R, seed) {
  const r = rng(seed || 7);
  const p = new Float32Array(n * 3), c = new Float32Array(n * 3);
  const col = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const u = r() * 2 - 1, a = r() * TAU, s = Math.sqrt(1 - u * u);
    p[i * 3] = Math.cos(a) * s * R; p[i * 3 + 1] = u * R; p[i * 3 + 2] = Math.sin(a) * s * R;
    const k = r();
    col.set(k < 0.7 ? 0xffffff : k < 0.85 ? 0xbcd4ff : 0xffe2b0).multiplyScalar(0.55 + r() * 0.45);
    c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(p, 3));
  g.setAttribute("color", new THREE.BufferAttribute(c, 3));
  const m = new THREE.PointsMaterial({ size: 2.2, sizeAttenuation: false, vertexColors: true, fog: false, depthWrite: false, transparent: true, opacity: 0.95 });
  const pts = new THREE.Points(g, m);
  pts.name = "mg3Stars";
  pts.frustumCulled = false;
  pts.renderOrder = -10;
  return pts;
}

// a soft nebula backdrop (one BackSide sphere, fog off): purple and blue clouds, brighter along a band
export function makeNebula(THREE, R, k) {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uK: { value: k === undefined ? 1 : k } },
    vertexShader: "varying vec3 vD; void main() { vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: [
      "uniform float uK; varying vec3 vD;",
      "float h(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }",
      "float n3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);",
      "  return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y),",
      "             mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }",
      "void main() {",
      "  vec3 d = normalize(vD);",
      "  float f = n3(d * 2.2) * 0.55 + n3(d * 4.7 + 3.1) * 0.3 + n3(d * 9.3 - 1.7) * 0.15;",
      "  float band = exp(-pow((d.y * 0.9 + d.x * 0.35) * 2.6, 2.0));",
      "  float a = smoothstep(0.38, 0.85, f) * (0.35 + 0.65 * band);",
      "  vec3 c = mix(vec3(0.04, 0.06, 0.17), vec3(0.28, 0.12, 0.42), a);",
      "  c = mix(c, vec3(0.12, 0.3, 0.55), smoothstep(0.55, 0.95, n3(d * 3.3 + 7.0)) * band * 0.8);",
      "  gl_FragColor = vec4(c * uK, 1.0);",
      "}",
    ].join("\n"),
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(R, 32, 16), m);
  mesh.name = "mg3Nebula";
  mesh.renderOrder = -11;
  mesh.frustumCulled = false;
  return mesh;
}

// SPACE: where the Earth and the Moon become platypusses (the level parents the morph meshes into `group`)
export function createSpace3(ctx) {
  const THREE = ctx.THREE;
  const group = new THREE.Group();
  group.name = "mg3space";
  const stars = makeStars(THREE, 2200, 220, 11);
  group.add(stars, makeNebula(THREE, 300, 1));
  // a soft sun glow far away
  const sunMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    vertexShader: "varying vec2 vU; void main() { vU = uv - 0.5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "varying vec2 vU; void main() { float d = length(vU) * 2.0; float a = pow(max(0.0, 1.0 - d), 2.2); gl_FragColor = vec4(vec3(1.0, 0.92, 0.75) * a, a); }",
  });
  const sun = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), sunMat);
  sun.position.set(-120, 50, 140);
  sun.lookAt(0, 0, 0);
  sun.name = "mg3Sun";
  group.add(sun);
  let t = 0;
  return {
    name: "mg3space", group, stars,
    heightAt() { return -50; },
    env: { background: 0x0a0f2e, fog: [0x0a0f2e, 200, 420], hemi: [0xd8e0ff, 0x5a4a66, 1.5], sun: [0xfff4e0, 3.4], sunDir: [-0.35, 0.7, -0.6], far: 420, dark: true },
    update(dt) { t += dt; stars.rotation.y = t * 0.006; },
  };
}
