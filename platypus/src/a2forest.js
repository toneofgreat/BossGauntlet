// a2forest.js - AREA 2 · LEVEL 1 "ALONE IN THE FOREST": the deep wild forest world (AREA2.md Part C, level 18).
//   createA2Forest(ctx) -> world   (shared key "a2forest")
// A long forest path running north (+z) through a chain of clearings: the mossy hollow under a giant tree (start),
// the critter clearing, the otter's stream bend, the thorn clearing, the bird's thicket, the swarm clearing, the
// baby's stump and the camp clearing by the stream. Daylight -> afternoon -> dusk -> night (setTime).
// Trees: three species (oak, fir, birch) x two LODs, instanced, re-assigned only when the focus moves 4 m; canopy wind in
// the vertex shader. Ground cover (ferns, grass, flowers, mushrooms, rocks, logs) merged into z-chunks (frustum culled).
// A shallow stream (shader water), sky dome with day / dusk / night looks, pollen / falling leaves / fireflies.
// Thorn hedges ("gates") rise across the path at a clearing while a fight is on; world.lock confines the player to it.
// No lights (LEVELS.md A4b), no per-frame allocations.

import { mulberry, clamp, lerp, sstep, TAU, noise3, fbm2, lumpify, createMerger, mat4, heightGrid, skyDome, particleCloud, GLSL_NOISE } from "./kit3.js";

export const A2_PATH_X = (z) => 5 * Math.sin(z * 0.045) + 2.2 * Math.sin(z * 0.13 + 1);
export const A2_STREAM_X = (z) => A2_PATH_X(z) + 7.5 + 2 * Math.sin(z * 0.08);
const BAND = 4.5; // half width of the walkable path

// the clearings along the path: id, z, radius, x offset from the path
const CLEARINGS = [
  { id: "hollow", z: 0, r: 7, dx: -0.5 },
  { id: "a", z: 32, r: 11, dx: 0 },
  { id: "otter", z: 52, r: 6.5, dx: 5 },
  { id: "b", z: 74, r: 11, dx: 0 },
  { id: "bird", z: 92, r: 6.5, dx: -3.5 },
  { id: "c", z: 112, r: 12, dx: 0 },
  { id: "baby", z: 128, r: 6.5, dx: 3.5 },
  { id: "camp", z: 148, r: 12, dx: 1 },
];
for (const c of CLEARINGS) c.x = A2_PATH_X(c.z) + c.dx;
const MINZ = -6, MAXZ = 161;

// time-of-day looks (env + sky)
const ENVS = {
  morning: { background: 0xbcd6e4, fog: [0xb4cbc2, 16, 88], hemi: [0xe6f2ff, 0x3c4a2c, 1.15], sun: [0xffe9c8, 1.9], sunDir: [0.55, 0.62, -0.4], far: 170 },
  day: { background: 0xa8cde8, fog: [0xa9c6b6, 18, 92], hemi: [0xdcf0ff, 0x3a4a2a, 1.15], sun: [0xfff2d8, 2.15], sunDir: [0.35, 0.85, 0.3], far: 170 },
  afternoon: { background: 0xc8c8b0, fog: [0xb9b493, 16, 85], hemi: [0xfff0d8, 0x40402a, 1.05], sun: [0xffdca0, 1.95], sunDir: [-0.55, 0.55, 0.45], far: 170 },
  dusk: { background: 0xd88a66, fog: [0x8e6a6c, 13, 70], hemi: [0xffb898, 0x2a2232, 0.85], sun: [0xff9a5c, 1.35], sunDir: [-0.75, 0.22, 0.35], far: 160 },
  night: { background: 0x0e1730, fog: [0x14203a, 13, 64], hemi: [0x8a9cd0, 0x283040, 1.05], sun: [0xb8ccf4, 1.15], sunDir: [0.35, 0.6, 0.72], far: 150, dark: true },
};
const SKY = {
  morning: { top: 0x6fa6d8, hor: 0xe8dcc8, bot: 0x55604a, glow: 0xffd8a0, gk: 0.7, moon: 0, stars: 0, clouds: 0.5, cloud: 0xffffff },
  day: { top: 0x4d8ed6, hor: 0xcfe4f0, bot: 0x4e5c44, glow: 0xfff0c0, gk: 0.5, moon: 0, stars: 0, clouds: 0.55, cloud: 0xffffff },
  afternoon: { top: 0x6a90c0, hor: 0xf0dcb0, bot: 0x5a5a40, glow: 0xffc070, gk: 0.8, moon: 0, stars: 0, clouds: 0.45, cloud: 0xfff0dc },
  dusk: { top: 0x3a3a70, hor: 0xf09a60, bot: 0x2a2028, glow: 0xff7a3a, gk: 1.1, moon: 0.3, stars: 0.25, clouds: 0.4, cloud: 0xc07a70 },
  night: { top: 0x070d22, hor: 0x1c2a50, bot: 0x080a12, glow: 0x5a70b0, gk: 0.5, moon: 1.4, stars: 1, clouds: 0.2, cloud: 0x2a3456 },
};
const DAYK = { morning: 1, day: 1, afternoon: 0.9, dusk: 0.45, night: 0 };

export function createA2Forest(ctx) {
  const THREE = ctx.THREE;
  const group = new THREE.Group(); group.name = "a2forest";
  const R = mulberry(0xa2f0e5);
  const rr = (a, b) => a + (b - a) * R();
  const sq = (v) => v * v;
  const pathX = A2_PATH_X, streamX = A2_STREAM_X;
  function sfx(name, a, b, c) { const o = ctx.audio, f = o && o[name]; return typeof f === "function" ? f.call(o, a, b, c) : undefined; }
  function vfx(name, a, b, c, d, e, f) { const o = ctx.fx, fn = o && o[name]; return typeof fn === "function" ? fn.call(o, a, b, c, d, e, f) : undefined; }
  const U = { uTime: { value: 0 }, uWind: { value: 1 }, uDay: { value: 1 } };
  const P = {};
  for (const c of CLEARINGS) P[c.id] = c;

  // ------------------------------------------------------------------------------------------ the walkable region
  // signed distance outside the walkable region (<= 0 inside): the path band and the clearing discs
  function outside(x, z) {
    let d = Math.abs(x - pathX(z)) - BAND;
    for (let i = 0; i < CLEARINGS.length; i++) {
      const c = CLEARINGS[i], dc = Math.hypot(x - c.x, z - c.z) - c.r;
      if (dc < d) d = dc;
    }
    if (z < MINZ) d = Math.max(d, MINZ - z);
    if (z > MAXZ) d = Math.max(d, z - MAXZ);
    return d;
  }
  const HOLLOW = { x: P.hollow.x - 1.4, z: -1.2 };          // where the new platypus wakes
  const GIANT = { x: P.hollow.x - 5.6, z: -5.2, r: 2.6 };    // the giant hollow tree behind it
  function rawH(x, z) {
    let h = 0.55 * fbm2(x * 0.04 + 11, z * 0.04, 3) + 0.14 * fbm2(x * 0.21, z * 0.21 + 4, 2);
    const o = outside(x, z);
    h = lerp(h * 0.3, h, sstep(-1, 6, o)) + Math.max(0, o - 1.5) * 0.2;
    const dh = Math.hypot(x - HOLLOW.x, z - HOLLOW.z);
    if (dh < 2.2) h -= (1 - sstep(0.6, 2.2, dh)) * 0.25;
    const ds = Math.abs(x - streamX(z));
    if (ds < 2.8) h -= (1 - sstep(1.0, 2.8, ds)) * 0.5;
    return h;
  }
  const X0 = -50, Z0 = MINZ - 22, PITCH = 1.5;
  const NX = Math.ceil(110 / PITCH) + 1, NZ = Math.ceil((MAXZ + 22 - Z0) / PITCH) + 1;
  const cA = new THREE.Color(), cB = new THREE.Color();
  const TG = heightGrid(THREE, {
    x0: X0, z0: Z0, nx: NX, nz: NZ, pitch: PITCH, h: rawH,
    c: (x, z, y) => {
      const n = fbm2(x * 0.16, z * 0.16, 3), o = outside(x, z);
      const c = cA.set(0x2f4a22).lerp(cB.set(0x4f6a2a), 0.5 + 0.6 * n);                         // moss
      c.lerp(cB.set(0x5a4428), sstep(0.15, 0.6, fbm2(x * 0.07 + 3, z * 0.07, 2)) * 0.65);           // leaf litter
      if (o < 0) {
        let inC = 0;
        for (const cl of CLEARINGS) { const d = Math.hypot(x - cl.x, z - cl.z); if (d < cl.r) inC = Math.max(inC, 1 - d / cl.r); }
        c.lerp(cB.set(0x6a8a34), Math.min(1, inC * 1.6) * 0.55);                                    // clearing grass
      }
      const dp = Math.abs(x - pathX(z));
      if (dp < 1.6) c.lerp(cB.set(0x7a6244), 0.72 * (1 - dp / 1.6) * (0.75 + 0.25 * n));           // the trail
      const ds = Math.abs(x - streamX(z));
      if (ds < 2.6) c.lerp(cB.set(0x3a3428), 0.7 * (1 - sstep(1.2, 2.6, ds)));                    // wet banks
      if (Math.hypot(x - HOLLOW.x, z - HOLLOW.z) < 2.4) c.lerp(cB.set(0x4c7a2c), 0.7);              // the moss hollow
      if (o > 3) c.multiplyScalar(0.82);
      return { hex: c.getHex(), glow: 0 };
    },
  });
  const groundMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  groundMat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWp;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vWp;\n" + GLSL_NOISE)
      .replace("#include <color_fragment>", "#include <color_fragment>\n{ float n = k3f(vWp.xz * 0.9); float m = k3n(vWp.xz * 4.0); diffuseColor.rgb *= 0.8 + 0.32 * n + 0.1 * m; }");
  };
  groundMat.customProgramCacheKey = () => "a2forestGround";
  const ground = new THREE.Mesh(TG.geometry, groundMat); ground.receiveShadow = true; ground.name = "a2forestGround";
  group.add(ground);

  // ------------------------------------------------------------------------------------------ the stream
  const WATER_Y = -0.14;
  const water = (() => {
    const g = new THREE.PlaneGeometry(6, MAXZ + 40 - Z0, 6, 160).rotateX(-Math.PI / 2);
    const Pp = g.attributes.position;
    for (let i = 0; i < Pp.count; i++) { const z = Pp.getZ(i) + (Z0 + MAXZ + 40) / 2; Pp.setZ(i, z); Pp.setX(i, Pp.getX(i) + streamX(z)); Pp.setY(i, WATER_Y); }
    g.computeBoundingSphere();
    const m = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 }, uDay: { value: 1 } }]), fog: true, transparent: true, depthWrite: false,
      vertexShader: "#include <common>\n#include <fog_pars_vertex>\nvarying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n}",
      fragmentShader: "#include <common>\n#include <fog_pars_fragment>\nuniform float uTime, uDay; varying vec3 vW;\n" + GLSL_NOISE +
        "\nvoid main(){ float n = k3f(vec2(vW.x * 1.3, vW.z * 0.5 - uTime * 0.9)); float n2 = k3f(vec2(vW.x * 2.6 + 3.0, vW.z * 1.1 - uTime * 1.6));" +
        " float sp = smoothstep(0.66, 0.82, n * 0.6 + n2 * 0.5);" +
        " vec3 dayC = mix(vec3(0.16, 0.26, 0.22), vec3(0.42, 0.62, 0.62), n); vec3 nightC = mix(vec3(0.02, 0.035, 0.06), vec3(0.07, 0.1, 0.16), n);" +
        " vec3 c = mix(nightC, dayC, uDay) + mix(vec3(0.5, 0.6, 0.8), vec3(1.0, 0.98, 0.9), uDay) * sp * 0.45;" +
        " gl_FragColor = vec4(c, mix(0.86, 0.74, uDay));\n#include <colorspace_fragment>\n#include <fog_fragment>\n}",
    });
    m.uniforms.uTime = U.uTime; m.uniforms.uDay = U.uDay;
    const mesh = new THREE.Mesh(g, m); mesh.name = "a2stream"; mesh.renderOrder = 2;
    return mesh;
  })();
  group.add(water);

  // ------------------------------------------------------------------------------------------ sky, particles
  const sky = skyDome(THREE, { top: 0x4d8ed6, horizon: 0xcfe4f0, bottom: 0x4e5c44, glowCol: 0xfff0c0, glowDir: [0.35, 0.85, 0.3], glowK: 0.5, moonDir: ENVS.night.sunDir, moon: 0, stars: 0, clouds: 0.55, cloudCol: 0xffffff, uTime: U.uTime });
  sky.mesh.scale.setScalar(0.35);   // radius 140 < env.far
  group.add(sky.mesh);
  const pollen = particleCloud(THREE, U, { kind: 3, count: 200, box: 22, color: 0xfff2b0, size: 0.035, name: "a2pollen", seed: 18 });
  const fall = particleCloud(THREE, U, { kind: 0, count: 120, box: 26, color: 0x9a7a3a, size: 0.07, name: "a2leaves", seed: 19 });
  const flies = particleCloud(THREE, U, { kind: 2, count: 60, box: 30, color: 0xd8ff70, size: 0.09, name: "a2flies", seed: 20, y0: -1 });
  flies.u.uScale.value = 500;
  group.add(pollen.points, fall.points, flies.points);

  // ------------------------------------------------------------------------------------------ trees (3 species x 2 LODs)
  const treeMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  treeMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.uTime; sh.uniforms.uWind = U.uWind;
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform float uTime, uWind;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        { float h = max(transformed.y - 2.5, 0.0); vec4 ip = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          float s = sin(uTime * 0.8 + ip.x * 0.31 + ip.z * 0.17) * 0.011 * h * uWind + sin(uTime * 2.3 + transformed.y + ip.x) * 0.006 * h * uWind;
          transformed.x += s; transformed.z += s * 0.6; }`);
  };
  treeMat.customProgramCacheKey = () => "a2forestTree";
  const leafCol = (a, b, y0, y1) => (x, y) => cA.set(a).lerp(cB.set(b), clamp((y - y0) / (y1 - y0), 0, 1)).getHex();
  function oak(detail) {
    const mg = createMerger(THREE, []);
    let x = 0, z = 0, y = 0, r = 0.55;
    const segs = detail ? 3 : 2;
    for (let i = 0; i < segs; i++) {
      const len = 2.4, ax = Math.sin(i * 1.9) * 0.12, az = Math.cos(i * 1.4) * 0.14;
      mg.add(new THREE.CylinderGeometry(r * 0.78, r, len, detail ? 8 : 5, 1), mat4(THREE, x, y + len / 2, z, ax, 0, az), detail ? (px, py) => cA.set(0x3a2c20).lerp(cB.set(0x58483a), 0.5 + 0.5 * Math.sin(py * 3 + px * 7)).getHex() : 0x40322a);
      x += -Math.sin(az) * len; z += Math.sin(ax) * len; y += len * 0.97; r *= 0.78;
    }
    if (detail) for (let k = 0; k < 4; k++) { const a = k * 1.6 + 0.3; mg.add(new THREE.ConeGeometry(0.28, 1.1, 5, 1, true), mat4(THREE, Math.sin(a) * 0.45, 0.35, Math.cos(a) * 0.45, Math.cos(a) * 0.9, 0, -Math.sin(a) * 0.9), 0x3a2c20); }
    const clumps = detail ? 4 : 3;
    for (let i = 0; i < clumps; i++) {
      const a = (i / clumps) * TAU + 0.4, d = i === 0 ? 0 : 1.7, cy = y + (i === 0 ? 1.4 : 0.2 + (i % 2) * 0.7);
      const s = i === 0 ? 2.5 : 2.0;
      const g = lumpify(THREE, new THREE.IcosahedronGeometry(s, detail ? 1 : 0), 0.35, 0.7, i + 2);
      mg.add(g, mat4(THREE, x + Math.sin(a) * d, cy, z + Math.cos(a) * d, 0, a, 0, 1, 0.72, 1), leafCol(0x1f3a1a, 0x5c8a34, cy - s * 0.7, cy + s * 0.7));
    }
    return mg.build();
  }
  function fir(detail) {
    const mg = createMerger(THREE, []);
    const tall = 13;
    mg.add(new THREE.CylinderGeometry(0.14, 0.38, tall, detail ? 7 : 5, 1), mat4(THREE, 0, tall / 2, 0), 0x3a2a1e);
    const layers = detail ? 5 : 3;
    for (let i = 0; i < layers; i++) {
      const k = i / (layers - 1), r = lerp(2.7, 0.8, k), yy = lerp(3.6, tall - 0.8, k), h = lerp(4.2, 2.4, k);
      const g = new THREE.ConeGeometry(r, h, detail ? 9 : 6, 1, true);
      if (detail) lumpify(THREE, g, 0.22, 0.9, i + 5);
      mg.add(g, mat4(THREE, 0, yy, 0, 0, i * 0.7, 0), leafCol(0x132a1c, 0x2f5a34, yy - h / 2, yy + h / 2));
    }
    return mg.build();
  }
  function birch(detail) {
    const mg = createMerger(THREE, []);
    const tall = 10;
    mg.add(new THREE.CylinderGeometry(0.13, 0.24, tall, detail ? 7 : 5, detail ? 8 : 1), mat4(THREE, 0, tall / 2, 0, 0.04, 0, 0.03),
      detail ? (px, py, pz) => (noise3(px * 9, py * 2.2, pz * 9) > 0.35 ? 0x2a2622 : 0xe8e4da) : 0xdcd8cc);
    const clumps = detail ? 4 : 2;
    for (let i = 0; i < clumps; i++) {
      const a = i * 2.2, cy = tall - 2.6 + i * 0.8, d = 0.6 + (i % 2) * 0.4;
      const g = lumpify(THREE, new THREE.IcosahedronGeometry(1.35, detail ? 1 : 0), 0.3, 0.9, i + 9);
      mg.add(g, mat4(THREE, Math.sin(a) * d, cy, Math.cos(a) * d, 0, a, 0, 1, 1.25, 1), leafCol(0x4a6a24, 0x9ab848, cy - 1.4, cy + 1.6));
    }
    return mg.build();
  }
  const TYPES = [
    { geo: [oak(1), oak(0)], list: [] },
    { geo: [fir(1), fir(0)], list: [] },
    { geo: [birch(1), birch(0)], list: [] },
  ];
  {
    let n = 0;
    for (let i = 0; i < 9000 && n < 760; i++) {
      const x = rr(X0 + 4, X0 + 106), z = rr(Z0 + 4, MAXZ + 18);
      const o = outside(x, z);
      if (o < 1.2 || o > 34) continue;
      if (Math.abs(x - streamX(z)) < 2.4) continue;
      if (Math.hypot(x - GIANT.x, z - GIANT.z) < 5) continue;
      if (o > 8 && R() < 0.35) continue;
      let ok = true;
      const mind = o < 4 ? 2.6 : 3.4;
      for (const T of TYPES) { for (const t of T.list) if (sq(t.x - x) + sq(t.z - z) < sq(mind * t.s)) { ok = false; break; } if (!ok) break; }
      if (!ok) continue;
      const u = R(), ty = u < 0.42 ? 0 : u < 0.78 ? 1 : 2;
      const s = ty === 0 ? rr(0.85, 1.35) : ty === 1 ? rr(0.8, 1.3) : rr(0.8, 1.15);
      TYPES[ty].list.push({ x, z, y: rawH(x, z) - 0.15, s, yaw: rr(0, TAU) });
      n++;
    }
  }
  const lodMeshes = [];
  const tm = new THREE.Matrix4(), tq = new THREE.Quaternion(), tv = new THREE.Vector3(), ts = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  for (const T of TYPES) {
    T.meshes = T.geo.map((g, l) => {
      const m = new THREE.InstancedMesh(g, treeMat, Math.max(1, T.list.length));
      m.name = "a2trees" + l; m.castShadow = l === 0; m.receiveShadow = l === 0; m.count = 0; m.frustumCulled = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      group.add(m); lodMeshes.push(m); return m;
    });
    T.mats = new Float32Array(T.list.length * 16);
    T.list.forEach((t, i) => { tm.compose(tv.set(t.x, t.y, t.z), tq.setFromAxisAngle(UP, t.yaw), ts.set(t.s, t.s, t.s)); tm.toArray(T.mats, i * 16); });
  }
  let lodX = 1e9, lodZ = 1e9;
  const NEAR2 = 25 * 25, FAR2 = 92 * 92;
  function relod(fx, fz) {
    lodX = fx; lodZ = fz;
    for (let k = 0; k < TYPES.length; k++) {
      const T = TYPES[k], m0 = T.meshes[0].instanceMatrix.array, m1 = T.meshes[1].instanceMatrix.array;
      let c0 = 0, c1 = 0;
      for (let i = 0; i < T.list.length; i++) {
        const t = T.list[i], d2 = sq(t.x - fx) + sq(t.z - fz);
        if (d2 > FAR2) continue;
        const dst = d2 < NEAR2 ? m0 : m1, o = (d2 < NEAR2 ? c0++ : c1++) * 16, s = i * 16;
        for (let j = 0; j < 16; j++) dst[o + j] = T.mats[s + j];
      }
      T.meshes[0].count = c0; T.meshes[1].count = c1;
      T.meshes[0].instanceMatrix.needsUpdate = true; T.meshes[1].instanceMatrix.needsUpdate = true;
    }
  }

  // ------------------------------------------------------------------------------------------ the giant trees
  const giantGeo = (() => {
    const mg = createMerger(THREE, []);
    const trunk = new THREE.CylinderGeometry(1.8, 2.7, 16, 14, 6);
    lumpify(THREE, trunk, 0.25, 0.6, 3);
    mg.add(trunk, mat4(THREE, 0, 8, 0), (px, py, pz) => cA.set(0x3a2e22).lerp(cB.set(0x5a6a2c), sstep(0.4, 0.9, noise3(px * 1.4, py * 0.5, pz * 1.4) + (py < 2 ? 0.3 : 0))).getHex());
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * TAU + 0.3;
      const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(Math.sin(a) * 1.6, 2.6, Math.cos(a) * 1.6), new THREE.Vector3(Math.sin(a) * 3.0, 1.2, Math.cos(a) * 3.0), new THREE.Vector3(Math.sin(a) * 4.2, -0.3, Math.cos(a) * 4.2)]);
      mg.add(new THREE.TubeGeometry(curve, 6, 0.55 - k * 0.03, 6, false), null, (px, py) => (py > 1.4 ? 0x4a5a2a : 0x3c3024));
    }
    for (let i = 0; i < 6; i++) {
      const a = i * 1.1, d = i ? 3.6 : 0, cy = 17.5 + (i % 3) * 1.2;
      const g = lumpify(THREE, new THREE.IcosahedronGeometry(i ? 3.6 : 4.4, 1), 0.4, 0.5, i + 20);
      mg.add(g, mat4(THREE, Math.sin(a) * d, cy, Math.cos(a) * d, 0, a, 0, 1, 0.65, 1), leafCol(0x1c331a, 0x4e7c30, cy - 3, cy + 3));
    }
    return mg.build();
  })();
  const GIANTS = [GIANT, { x: pathX(16) - 14, z: 16, r: 2.6 }, { x: pathX(58) + 14.5, z: 58, r: 2.6 }, { x: pathX(96) - 14, z: 96, r: 2.6 }, { x: pathX(136) + 14, z: 136, r: 2.6 }, { x: P.camp.x - 17.5, z: 158, r: 2.6 }];
  const giants = new THREE.InstancedMesh(giantGeo, treeMat, GIANTS.length);
  GIANTS.forEach((g, i) => { tm.compose(tv.set(g.x, rawH(g.x, g.z) - 0.3, g.z), tq.setFromAxisAngle(UP, i * 1.3), ts.set(1, 1, 1)); giants.setMatrixAt(i, tm); });
  giants.castShadow = true; giants.receiveShadow = true; giants.name = "a2giants";
  giants.computeBoundingSphere();
  group.add(giants);

  // ------------------------------------------------------------------------------------------ ground cover (z-chunks)
  const coverMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  coverMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.uTime; sh.uniforms.uWind = U.uWind;
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform float uTime, uWind; attribute float aWind;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n{ float s = sin(uTime * 1.7 + position.x * 0.8 + position.z * 0.6) * 0.06 * aWind * uWind; transformed.x += s; transformed.z += s * 0.7; }");
  };
  coverMat.customProgramCacheKey = () => "a2forestCover";
  const solidMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  function fern() {
    const pos = [], col = [], idx = [];
    const fr = 6, seg = 5;
    for (let f = 0; f < fr; f++) {
      const a = (f / fr) * TAU + (f % 2) * 0.3, L = 0.75 + (f % 3) * 0.12, base = pos.length / 3;
      for (let i = 0; i <= seg; i++) {
        const t = i / seg, h = 0.5 * Math.sin(t * Math.PI * 0.85) + 0.05, w = 0.13 * Math.sin(Math.PI * Math.min(1, t * 1.1 + 0.05)) * (i % 2 ? 1.25 : 0.8);
        const cx = Math.sin(a) * L * t, cz = Math.cos(a) * L * t, ox = Math.cos(a) * w, oz = -Math.sin(a) * w;
        pos.push(cx - ox, h, cz - oz, cx + ox, h, cz + oz);
        cA.set(0x1e3a16).lerp(cB.set(0x6c9a3a), t);
        col.push(cA.r, cA.g, cA.b, cA.r * 0.9, cA.g * 0.95, cA.b);
        if (i) { const q = base + (i - 1) * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  }
  function tuft() {
    const pos = [], col = [];
    for (let b = 0; b < 6; b++) {
      const a = b * 1.05 + 0.2, h = 0.28 + (b % 3) * 0.08, l = 0.1;
      pos.push(Math.cos(a) * 0.04, 0, -Math.sin(a) * 0.04, -Math.cos(a) * 0.04, 0, Math.sin(a) * 0.04, Math.sin(a) * l, h, Math.cos(a) * l);
      col.push(0.12, 0.22, 0.07, 0.12, 0.22, 0.07, 0.45, 0.6, 0.2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  }
  const FERN = fern(), TUFT = tuft();
  const STEM = new THREE.CylinderGeometry(0.008, 0.012, 0.22, 3, 1).translate(0, 0.11, 0);
  const PETALS = new THREE.ConeGeometry(0.055, 0.025, 5, 1).translate(0, 0.23, 0);
  const MSTEM = new THREE.CylinderGeometry(0.035, 0.045, 0.14, 6, 1).translate(0, 0.07, 0);
  const MCAP = new THREE.SphereGeometry(0.09, 8, 4, 0, TAU, 0, Math.PI / 2).scale(1, 0.7, 1).translate(0, 0.13, 0);
  const ROCK = lumpify(THREE, new THREE.IcosahedronGeometry(0.6, 1), 0.3, 1.4, 7);
  const LOG = new THREE.CylinderGeometry(0.3, 0.36, 3.2, 9, 2).rotateZ(Math.PI / 2);
  const FLOWERS = [0xf4f0e0, 0xf0d040, 0xb07ad8, 0xf08aa8, 0x6aa0ff];
  const chunks = [];
  const CH = 26;
  for (let z0 = Z0; z0 < MAXZ + 24; z0 += CH) {
    const mgC = createMerger(THREE, ["aWind"]), mgS = createMerger(THREE, []);
    const z1 = z0 + CH;
    const hAt = (x, z) => rawH(x, z);
    const wind = (k) => (x, y, z) => Math.max(0, y - hAt(x, z)) * k;
    // ferns along the edges and under the trees
    for (let i = 0; i < 60; i++) {
      const z = rr(z0, z1), px = pathX(z), x = px + rr(-26, 26), o = outside(x, z);
      if (o < -0.6 || o > 18 || Math.abs(x - streamX(z)) < 1.8) continue;
      const s = rr(0.8, 1.5) * (o > 4 ? 1.3 : 1);
      mgC.add(FERN, mat4(THREE, x, hAt(x, z) - 0.02, z, 0, rr(0, TAU), 0, s, s * rr(0.8, 1.2), s), null, { keepColor: true, aWind: wind(0.9) });
    }
    // grass tufts everywhere you can walk (not on the trail)
    for (let i = 0; i < 230; i++) {
      const z = rr(z0, z1), x = pathX(z) + rr(-16, 16), o = outside(x, z);
      if (o > 3 || Math.abs(x - pathX(z)) < 1.1 || Math.abs(x - streamX(z)) < 1.4) continue;
      const s = rr(0.8, 1.6);
      mgC.add(TUFT, mat4(THREE, x, hAt(x, z) - 0.02, z, 0, rr(0, TAU), 0, s, s, s), null, { keepColor: true, aWind: wind(1.6) });
    }
    // flowers in the clearings
    for (let i = 0; i < 60; i++) {
      const z = rr(z0, z1), x = pathX(z) + rr(-14, 14), o = outside(x, z);
      if (o > 0 || Math.abs(x - pathX(z)) < 1.4 || Math.abs(x - streamX(z)) < 1.6) continue;
      const c = FLOWERS[(R() * FLOWERS.length) | 0], y = hAt(x, z), yaw = rr(0, TAU), s = rr(0.8, 1.3);
      mgC.add(STEM, mat4(THREE, x, y, z, 0, yaw, 0, s), 0x3a6a22, { aWind: wind(1.4) });
      mgC.add(PETALS, mat4(THREE, x, y, z, 0, yaw, 0, s), c, { aWind: wind(1.4) });
    }
    // mushrooms at the forest edge
    for (let i = 0; i < 22; i++) {
      const z = rr(z0, z1), x = pathX(z) + rr(-20, 20), o = outside(x, z);
      if (o < -1 || o > 8) continue;
      const y = hAt(x, z), red = R() < 0.55, s = rr(0.8, 1.8);
      for (let k = 0; k < (R() < 0.5 ? 3 : 1); k++) {
        const dx = k ? rr(-0.25, 0.25) : 0, dz = k ? rr(-0.25, 0.25) : 0, sk = s * (k ? 0.65 : 1);
        mgC.add(MSTEM, mat4(THREE, x + dx, y, z + dz, 0, 0, rr(-0.15, 0.15), sk), 0xe8e0cc, { aWind: 0 });
        mgC.add(MCAP, mat4(THREE, x + dx, y, z + dz, 0, 0, 0, sk), red ? (px, py, pz) => (noise3(px * 40, py * 40, pz * 40) > 0.45 ? 0xfff6e8 : 0xc8281c) : 0x8a5a34, { aWind: 0 });
      }
    }
    // rocks and fallen logs out in the forest (never in the way)
    for (let i = 0; i < 16; i++) {
      const z = rr(z0, z1), x = pathX(z) + rr(-30, 30), o = outside(x, z);
      if (o < 0.8 || o > 22) continue;
      const s = rr(0.5, 1.8), y = hAt(x, z);
      mgS.add(ROCK, mat4(THREE, x, y + s * 0.12, z, rr(0, 1), rr(0, TAU), 0, s, s * 0.7, s), (px, py, pz) => (py > y + s * 0.3 ? 0x4e6a30 : cA.set(0x6a6a64).lerp(cB.set(0x8a8a80), 0.5 + 0.5 * noise3(px * 3, py * 3, pz * 3)).getHex()));
    }
    for (let i = 0; i < 3; i++) {
      const z = rr(z0, z1), x = pathX(z) + (R() < 0.5 ? -1 : 1) * rr(7, 16), o = outside(x, z);
      if (o < 1.5) continue;
      const y = hAt(x, z);
      mgS.add(LOG, mat4(THREE, x, y + 0.2, z, 0, rr(0, TAU), 0.05), (px, py) => (py > y + 0.4 ? 0x4c6a2c : 0x4a3a2a));
    }
    const chunk = { z0, z1 };
    if (mgC.count) { const m = new THREE.Mesh(mgC.build(), coverMat); m.name = "a2cover"; m.receiveShadow = true; group.add(m); chunk.cover = m; }
    if (mgS.count) { const m = new THREE.Mesh(mgS.build(), solidMat); m.name = "a2rocks"; m.castShadow = true; m.receiveShadow = true; group.add(m); chunk.solid = m; }
    chunks.push(chunk);
  }

  // ------------------------------------------------------------------------------------------ stepping stones / boulders in the clearings
  // a few boulders the player walks round (colliders): the boar crashes into them too
  const colliders = [];
  const BOULDERS = [
    { x: P.a.x - 6.5, z: P.a.z + 4, s: 1.1 }, { x: P.a.x + 5.5, z: P.a.z - 5, s: 0.9 },
    { x: P.b.x + 6, z: P.b.z + 3.5, s: 1.0 }, { x: P.b.x - 5.5, z: P.b.z - 4.5, s: 1.2 },
    { x: P.c.x - 7, z: P.c.z + 2, s: 1.0 },
    { x: P.camp.x + 7, z: P.camp.z + 5.5, s: 1.4 }, { x: P.camp.x + 2, z: P.camp.z + 9, s: 1.2 }, { x: P.camp.x - 2, z: P.camp.z - 9, s: 1.25 },
  ];
  const boulderGeo = lumpify(THREE, new THREE.IcosahedronGeometry(1, 2), 0.25, 1.1, 31);
  const boulders = new THREE.InstancedMesh(boulderGeo, new THREE.MeshLambertMaterial({ color: 0xffffff }), BOULDERS.length);
  BOULDERS.forEach((b, i) => {
    b.y = rawH(b.x, b.z);
    tm.compose(tv.set(b.x, b.y + b.s * 0.25, b.z), tq.setFromAxisAngle(UP, i * 2.1), ts.set(b.s, b.s * 0.8, b.s));
    boulders.setMatrixAt(i, tm);
    boulders.setColorAt(i, cA.set(0x8a8a82).lerp(cB.set(0x6a7a52), (i % 3) * 0.3));
    colliders.push({ x: b.x, z: b.z, r: b.s * 0.95 + 0.05, on: true });
  });
  boulders.castShadow = boulders.receiveShadow = true; boulders.name = "a2boulders";
  boulders.computeBoundingSphere();
  group.add(boulders);
  colliders.push({ x: GIANT.x, z: GIANT.z, r: GIANT.r + 0.3, on: true });

  // ------------------------------------------------------------------------------------------ thorn hedges across the path ("gates")
  const hedgeGeo = (() => {
    const mg = createMerger(THREE, []);
    for (let k = 0; k < 7; k++) {
      const pts = [];
      for (let i = 0; i <= 6; i++) { const t = i / 6; pts.push(new THREE.Vector3((t - 0.5) * 9, 0.15 + Math.sin(t * Math.PI) * (1.3 + (k % 3) * 0.35) + Math.sin(t * 13 + k) * 0.2, Math.sin(t * 9 + k * 2) * 0.5)); }
      mg.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 18, 0.09 + (k % 2) * 0.04, 5, false), null, 0x3a2a1c);
    }
    for (let i = 0; i < 46; i++) {
      const x = rr(-4.3, 4.3), y = rr(0.2, 1.9) * Math.sin((x / 9 + 0.5) * Math.PI), z = rr(-0.5, 0.5);
      mg.add(new THREE.ConeGeometry(0.05, 0.28, 4), mat4(THREE, x, y, z, rr(-1.5, 1.5), 0, rr(-1.5, 1.5)), 0xb8382a);
      if (i % 2) mg.add(new THREE.IcosahedronGeometry(0.16, 0), mat4(THREE, x, y, z, 0, 0, 0, 1, 0.5, 1), 0x2f5a22);
    }
    return mg.build();
  })();
  const hedges = new THREE.InstancedMesh(hedgeGeo, new THREE.MeshLambertMaterial({ vertexColors: true }), 2);
  hedges.name = "a2hedges"; hedges.castShadow = true; hedges.count = 0; hedges.frustumCulled = false;
  group.add(hedges);
  const gate = { id: null, k: 0, to: 0, pts: [{ x: 0, z: 0, yaw: 0 }, { x: 0, z: 0, yaw: 0 }] };
  function placeGate() {
    const c = P[gate.id];
    if (!c) { hedges.count = 0; return; }
    const y = Math.max(0.0001, gate.k);
    for (let i = 0; i < 2; i++) {
      const q = gate.pts[i];
      tm.compose(tv.set(q.x, rawH(q.x, q.z) - (1 - gate.k) * 0.6, q.z), tq.setFromAxisAngle(UP, q.yaw), ts.set(1, y, 1));
      hedges.setMatrixAt(i, tm);
    }
    hedges.count = 2;
    hedges.instanceMatrix.needsUpdate = true;
  }

  // ------------------------------------------------------------------------------------------ time of day
  const skyA = { top: new THREE.Color(), hor: new THREE.Color(), bot: new THREE.Color(), glow: new THREE.Color(), cloud: new THREE.Color(), gk: 0, moon: 0, stars: 0, clouds: 0, day: 1 };
  const skyB = { top: new THREE.Color(), hor: new THREE.Color(), bot: new THREE.Color(), glow: new THREE.Color(), cloud: new THREE.Color(), gk: 0, moon: 0, stars: 0, clouds: 0, day: 1 };
  const glowDir = new THREE.Vector3();
  let todT = 1, todDur = 0, timeName = "day";
  function readSky(name, o) {
    const s = SKY[name];
    o.top.setHex(s.top); o.hor.setHex(s.hor); o.bot.setHex(s.bot); o.glow.setHex(s.glow); o.cloud.setHex(s.cloud);
    o.gk = s.gk; o.moon = s.moon; o.stars = s.stars; o.clouds = s.clouds; o.day = DAYK[name];
  }
  function copySky(from, to) { to.top.copy(from.top); to.hor.copy(from.hor); to.bot.copy(from.bot); to.glow.copy(from.glow); to.cloud.copy(from.cloud); to.gk = from.gk; to.moon = from.moon; to.stars = from.stars; to.clouds = from.clouds; to.day = from.day; }
  function applySky(k) {
    const u = sky.u, a = skyA, b = skyB;
    u.uTop.value.copy(a.top).lerp(b.top, k); u.uHor.value.copy(a.hor).lerp(b.hor, k); u.uBot.value.copy(a.bot).lerp(b.bot, k);
    u.uGlowCol.value.copy(a.glow).lerp(b.glow, k); u.uCloudCol.value.copy(a.cloud).lerp(b.cloud, k);
    u.uGlowK.value = lerp(a.gk, b.gk, k); u.uMoon.value = lerp(a.moon, b.moon, k); u.uStars.value = lerp(a.stars, b.stars, k); u.uClouds.value = lerp(a.clouds, b.clouds, k);
    const day = lerp(a.day, b.day, k);
    U.uDay.value = day;
    pollen.setOn(clamp(day * 1.2 - 0.2, 0, 1));
    fall.setOn(clamp(day, 0.2, 1) * 0.8);
    flies.setOn(clamp(1 - day * 2, 0, 1));
  }
  readSky("day", skyA); readSky("day", skyB); applySky(1);
  let active = false;
  function setTime(name, seconds) {
    if (!ENVS[name]) return;
    timeName = name;
    world.env = ENVS[name];
    // the current blend becomes the start
    const k = todT >= 1 ? 1 : todT;
    const u = sky.u;
    skyA.top.copy(u.uTop.value); skyA.hor.copy(u.uHor.value); skyA.bot.copy(u.uBot.value); skyA.glow.copy(u.uGlowCol.value); skyA.cloud.copy(u.uCloudCol.value);
    skyA.gk = u.uGlowK.value; skyA.moon = u.uMoon.value; skyA.stars = u.uStars.value; skyA.clouds = u.uClouds.value; skyA.day = U.uDay.value;
    void k;
    readSky(name, skyB);
    const sd = ENVS[name].sunDir; glowDir.set(sd[0], sd[1], sd[2]).normalize(); sky.u.uGlowDir.value.copy(glowDir);
    if (seconds > 0) { todT = 0; todDur = seconds; } else { todT = 1; copySky(skyB, skyA); applySky(1); }
    if (active) ctx.setEnv(ENVS[name], seconds || 0);
  }

  // ------------------------------------------------------------------------------------------ queries
  function heightAt(x, z) { return TG.heightAt(x, z); }
  function waterAt(x, z) { return Math.abs(x - streamX(z)) < 2.1 && TG.heightAt(x, z) < WATER_Y ? WATER_Y : -Infinity; }
  function surfaceAt(x, z) {
    if (waterAt(x, z) > -Infinity) return "water";
    if (Math.abs(x - pathX(z)) < 1.4) return "dirt";
    for (let i = 0; i < CLEARINGS.length; i++) { const c = CLEARINGS[i]; if (sq(x - c.x) + sq(z - c.z) < sq(c.r * 0.85)) return "grass"; }
    return "leaves";
  }
  // keep obj (x, z) inside the walkable region (or inside world.lock while a fight is on)
  function confine(o, r) {
    r = r || 0;
    const L = world.lock;
    if (L) {
      const dx = o.x - L.x, dz = o.z - L.z, d = Math.hypot(dx, dz), m = L.r - r;
      if (d > m) { o.x = L.x + (dx / d) * m; o.z = L.z + (dz / d) * m; world.pushed = 0.3; }
      return;
    }
    if (o.z < MINZ + r) o.z = MINZ + r;
    if (o.z > MAXZ - r) o.z = MAXZ - r;
    const px = pathX(o.z);
    let best = Math.abs(o.x - px) - (BAND - r), kind = -1;
    for (let i = 0; i < CLEARINGS.length; i++) {
      const c = CLEARINGS[i], d = Math.hypot(o.x - c.x, o.z - c.z) - (c.r - r);
      if (d < best) { best = d; kind = i; }
    }
    if (best <= 0) return;
    if (kind < 0) { o.x = o.x > px ? px + BAND - r : px - BAND + r; return; }
    const c = CLEARINGS[kind], dx = o.x - c.x, dz = o.z - c.z, d = Math.hypot(dx, dz) || 1, m = c.r - r;
    o.x = c.x + (dx / d) * m; o.z = c.z + (dz / d) * m;
  }
  function isOutside(x, z) { return outside(x, z); }

  // ------------------------------------------------------------------------------------------ the world object
  let lastT = -1, owlT = 8, birdT = 5;
  const world = {
    name: "a2forest", group, maxStep: 0.6, swim: false, env: ENVS.day, P, colliders, CLEARINGS, HOLLOW, GIANT, BOULDERS, WATER_Y,
    heightAt, waterAt, surfaceAt, confine, pathX, streamX, outside: isOutside,
    camBounds: { minX: X0 + 4, maxX: X0 + 106, minZ: Z0 + 4, maxZ: MAXZ + 18, maxY: 30 },
    lock: null, pushed: 0,
    get time() { return timeName; },
    get day() { return U.uDay.value; },
    setTime,
    // a fight in clearing `id`: hedges rise over the path both sides; the player is locked into the clearing
    setGate(id, on) {
      if (!on || !P[id]) { gate.to = 0; world.lock = null; return; }
      const c = P[id];
      if (gate.id !== id) {
        gate.id = id; gate.k = 0;
        for (let i = 0; i < 2; i++) {
          // across the path: the hedge's long axis is its local x -> (cos yaw, -sin yaw), perpendicular to the path (dx, 1)
          const z = c.z + (i ? 1 : -1) * (c.r + 0.4), x = pathX(z), dz = 0.5, dx = pathX(z + dz) - pathX(z - dz);
          gate.pts[i].x = x; gate.pts[i].z = z; gate.pts[i].yaw = Math.atan2(dx, 2 * dz);
        }
      }
      gate.to = 1;
      world.lock = { x: c.x, z: c.z, r: c.r - 0.3 };
      sfx("vines");
    },
    gateK() { return gate.k; },
    stats() { return { trees: TYPES.map((t) => t.list.length).join("/"), lod: lodMeshes.map((m) => m.count).join("/"), chunks: chunks.length }; },
    update,
    reset() { gate.id = null; gate.k = gate.to = 0; hedges.count = 0; world.lock = null; world.pushed = 0; },
    onEnter() { active = true; relod(ctx.player ? ctx.player.x : 0, ctx.player ? ctx.player.z : 0); },
    onLeave() { active = false; },
    onFootstep(wx, wz, strength, foot, wet, pan) {
      const s = surfaceAt(wx, wz);
      sfx("step", s, strength, pan);
      if (s === "leaves" && strength > 0.8 && foot === 0) vfx("leaves", wx, heightAt(wx, wz) + 0.1, wz, 2, 0x6a5228);
      if (s === "water" && foot < 2) vfx("splash", wx, WATER_Y, wz, 0.12);
    },
    onJump(x, z, floorY) { vfx("footDust", x, floorY + 0.03, z, 0.4, 0x6a5a40); },
    onLand(x, z, floorY, impact) { const s = surfaceAt(x, z); sfx("step", s, 0.7 + impact * 0.5, 0); if (s === "water") vfx("splash", x, WATER_Y, z, 0.3 + impact * 0.4); else vfx("footDust", x, floorY + 0.03, z, 0.3 + impact * 0.5, 0x6a5a40); },
  };
  setTime("day", 0);

  function update(dt, time, fx, fz) {
    if (time !== undefined && time === lastT) return;
    lastT = time;
    U.uTime.value += dt;
    const cam = ctx.camera, p = ctx.player;
    const px = typeof fx === "number" ? fx : p ? p.x : 0, pz = typeof fz === "number" ? fz : p ? p.z : 0;
    if (cam) { sky.mesh.position.copy(cam.position); pollen.follow(cam); fall.follow(cam); flies.follow(cam); }
    if (sq(px - lodX) + sq(pz - lodZ) > 16) relod(px, pz);
    if (todT < 1) { todT = Math.min(1, todT + dt / Math.max(0.01, todDur)); const k = todT * todT * (3 - 2 * todT); applySky(k); if (todT >= 1) copySky(skyB, skyA); }
    if (gate.k !== gate.to) {
      gate.k = gate.to > gate.k ? Math.min(gate.to, gate.k + dt * 1.6) : Math.max(gate.to, gate.k - dt * 1.2);
      if (gate.k <= 0 && gate.to === 0) { hedges.count = 0; gate.id = null; } else placeGate();
    }
    // a hedge never blocks the view: it fades when the camera comes within 3.5 m of it (distance to its 9 m span)
    if (hedges.count && cam) {
      let dmin = 1e9;
      for (let i = 0; i < 2; i++) {
        const q = gate.pts[i], ax = Math.cos(q.yaw), az = -Math.sin(q.yaw), rx = cam.position.x - q.x, rz = cam.position.z - q.z;
        const along = clamp(rx * ax + rz * az, -4.5, 4.5), d = Math.hypot(rx - ax * along, rz - az * along);
        if (d < dmin) dmin = d;
      }
      const op = clamp((dmin - 1.2) / 2.3, 0.15, 1), hm = hedges.material;
      if (Math.abs(hm.opacity - op) > 0.01) { hm.opacity = op; const tr = op < 0.99; if (hm.transparent !== tr) { hm.transparent = tr; hm.depthWrite = !tr; hm.needsUpdate = true; } }
    }
    if (world.pushed > 0) world.pushed -= dt;
    if (active) {
      const night = U.uDay.value < 0.3;
      owlT -= dt; birdT -= dt;
      if (night && owlT <= 0) { owlT = rr(10, 20); sfx("owl"); }
      if (!night && birdT <= 0) { birdT = rr(25, 45); sfx("birdsFlush", 3, rr(-0.8, 0.8)); }
    }
  }
  return world;
}
