// a2tribeWorld.js - AREA 2 · LEVEL 2 "THE TRIBE" (AREA2.md Part C, level 19): the river valley.
// South of the river: the new platypus's camp clearing (a fire, the first hut, the big nest tree, woods all round with
// stick piles, river stones and berry bushes). North of the river, up on a low plateau: the STONE TRIBE's camp (grey
// huts, a stake fence with two gaps, a totem, lantern posts, a jetty) where Kiri lives.
// Budget: ground 1, water 1, sky 1, hills 1, trees 2, rocks 1, bushes 1, reeds 1, grass 1, camp 1, stone camp 1,
// rain 1 = 13 draw calls. Nothing allocates per frame.
import { mulberry, clamp, lerp, sstep, TAU, fbm2, noise3, lumpify, createMerger, mat4, heightGrid, skyDome, GLSL_NOISE } from "./kit3.js";

export function createTribeWorld(ctx) {
  const THREE = ctx.THREE;
  const group = new THREE.Group(); group.name = "a2tribeWorld";
  const R = mulberry(0x19a2);
  const rr = (a, b) => a + (b - a) * R();
  const sq = (v) => v * v;
  const U = { uTime: { value: 0 }, uWind: { value: 1 } };

  // ------------------------------------------------------------------------------------------ layout
  const MINX = -40, MAXX = 40, MINZ = -48, MAXZ = 44;
  const WY = -0.3, RW = 5.2;                                   // water surface, river half width
  const riverZ = (x) => 1.8 * Math.sin(x * 0.06 + 0.4);
  const C = { x: 0, z: -24 };                                  // our camp (the fire)
  const S = { x: 0, z: 27 };                                   // the Stone tribe camp (the totem)
  const MEET = { x: 3, z: riverZ(3) };                         // the flat rock in the river
  const JETTY = { x: 12, z0: riverZ(12) + RW + 1.2, z1: riverZ(12) + 1.6, hw: 1.3 };
  const DOCK = { x: -10, z0: riverZ(-10) - RW - 1.2, z1: riverZ(-10) - 2.2, hw: 1.2 };
  let dockOn = false;
  const FENCE_Z = 14;
  const GAPS = [[-8, -5], [14, 17]];
  // places to hide: reed beds on the north bank, bushes in the Stone camp (ellipses x, z, rx, rz)
  const HIDE = [
    { x: -13, z: riverZ(-13) + RW + 0.6, rx: 5.5, rz: 1.9, kind: "reeds" },
    { x: 19.5, z: riverZ(19.5) + RW + 0.5, rx: 3.6, rz: 1.9, kind: "reeds" },
    { x: -10, z: 20.5, rx: 1.6, rz: 1.6, kind: "bush" },
    { x: -12, z: 33.5, rx: 1.6, rz: 1.5, kind: "bush" },
    { x: 1.5, z: 36, rx: 1.7, rz: 1.5, kind: "bush" },
    { x: 15.5, z: 27, rx: 1.6, rz: 1.6, kind: "bush" },
  ];
  // the Stone camp huts (x, z, r); Kiri's is the one with the blue cloth over the door
  const STONE_HUTS = [
    { x: -14, z: 25, r: 1.9 }, { x: -6, z: 31, r: 1.9 }, { x: 4, z: 20, r: 1.8 }, { x: -2, z: 19.5, r: 1.6 }, { x: 10, z: 31.5, r: 1.9, kiri: true }, { x: 18, z: 21, r: 1.8 },
  ];
  const KIRI_HUT = STONE_HUTS[4];
  // resource spots on our side
  const STICKS = [{ x: 19, z: -18 }, { x: 21, z: -30 }];
  const STONES = [{ x: 5, z: riverZ(5) - RW - 1.6 }, { x: -3, z: riverZ(-3) - RW - 1.7 }];
  const BERRIES = [{ x: -20, z: -21 }, { x: -18, z: -33 }];
  const NEST_TREE = { x: 13, z: -28 };
  const NEST = { x: 11.2, z: -26.6 };
  const MOSS = [{ x: 16, z: -33 }, { x: 8, z: -33.5 }, { x: 16.5, z: -23 }];
  const HUT0 = { x: -6.5, z: -19.5, yaw: 2.6 };
  const SITES = {
    hut1: { x: 7, z: -18.5, yaw: -2.5 },
    store: { x: -9, z: -29, yaw: 1.0 },
    dock: { x: DOCK.x, z: (DOCK.z0 + DOCK.z1) / 2, yaw: 0 },
    hut2: { x: 6, z: -32, yaw: -0.6 },
    hut3: { x: -3, z: -37, yaw: 0.1 },
  };

  function rawH(x, z) {
    let h = 0.32 + 0.28 * fbm2(x * 0.04, z * 0.04, 3) + 0.1 * fbm2(x * 0.15 + 3, z * 0.15, 2);
    h = Math.max(h, 0.05);
    if (Math.abs(x) > 31) h += (Math.abs(x) - 31) * 0.4;
    if (z < -40) h += (-40 - z) * 0.4;
    if (z > 37) h += (z - 37) * 0.4;
    const dc = Math.hypot(x - C.x, z - C.z);
    h = lerp(h, 0.25 + 0.04 * fbm2(x * 0.2, z * 0.2, 2), 1 - sstep(15, 21, dc));
    const ds = Math.hypot((x - S.x) * 0.85, z - S.z);
    h = lerp(h, 0.9 + 0.05 * fbm2(x * 0.2, z * 0.2, 2), 1 - sstep(13, 19, ds));
    const d = Math.abs(z - riverZ(x));
    if (d < RW) h = WY - 0.05 - 1.55 * (1 - sq(d / RW));
    else if (d < RW + 3.2) h = lerp(WY - 0.05, h, sstep(RW, RW + 3.2, d));
    return h;
  }
  const TG = heightGrid(THREE, {
    x0: MINX - 8, z0: MINZ - 8, nx: 65, nz: 73, pitch: 1.5, h: rawH,
    c: (x, z, y, slope) => {
      const n = fbm2(x * 0.18, z * 0.18, 3);
      const c = new THREE.Color(0x4f7a2e).lerp(new THREE.Color(0x6a8f36), 0.5 + 0.5 * n);
      c.lerp(new THREE.Color(0x3e5e2a), sstep(0.1, 0.6, fbm2(x * 0.06 + 9, z * 0.06, 2)) * 0.6);
      const d = Math.abs(z - riverZ(x));
      if (d < RW + 2.4) c.lerp(new THREE.Color(0x8a7a5a), (1 - sstep(RW + 0.8, RW + 2.4, d)) * 0.8);
      if (d < RW) c.lerp(new THREE.Color(0x5a5040), 0.7);
      const dc = Math.hypot(x - C.x, z - C.z);
      if (dc < 15) c.lerp(new THREE.Color(0x8a6e4a), (1 - sstep(4, 15, dc)) * 0.75 * (0.7 + 0.3 * n));
      const ds = Math.hypot(x - S.x, z - S.z);
      if (ds < 14 && z > FENCE_Z - 1) c.lerp(new THREE.Color(0x7c7466), (1 - sstep(6, 14, ds)) * 0.7);
      if (slope > 0.25) c.lerp(new THREE.Color(0x5a5446), 0.5);
      return { hex: c.getHex() };
    },
  });
  const ground = new THREE.Mesh(TG.geometry, new THREE.MeshLambertMaterial({ vertexColors: true }));
  ground.receiveShadow = true; ground.name = "a2tGround";
  group.add(ground);

  function inRect(x, z, R0) { return Math.abs(x - R0.x) < R0.hw && z < Math.max(R0.z0, R0.z1) && z > Math.min(R0.z0, R0.z1); }
  function heightAt(x, z) {
    let h = TG.heightAt(x, z);
    if (sq(x - MEET.x) + sq(z - MEET.z) < 1.69) h = Math.max(h, 0.02);
    if (inRect(x, z, JETTY)) h = Math.max(h, 0.2);
    if (dockOn && inRect(x, z, DOCK)) h = Math.max(h, 0.18);
    return h;
  }
  function waterAt(x, z) { return Math.abs(z - riverZ(x)) < RW + 1.2 ? WY : -Infinity; }
  function inHide(x, z) {
    for (let i = 0; i < HIDE.length; i++) { const h = HIDE[i]; if (sq((x - h.x) / h.rx) + sq((z - h.z) / h.rz) < 1) return h; }
    return null;
  }

  // ------------------------------------------------------------------------------------------ water
  const water = (() => {
    const NX = 96, NZ = 6, L = MAXX - MINX + 20, Wd = (RW + 1.3) * 2;
    const g = new THREE.PlaneGeometry(L, Wd, NX, NZ).rotateX(-Math.PI / 2);
    const P = g.attributes.position, dep = new Float32Array(P.count);
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), z = P.getZ(i) + riverZ(x);
      P.setZ(i, z); P.setY(i, WY);
      dep[i] = clamp((WY - TG.heightAt(x, z)) / 1.4, 0, 1);
    }
    g.setAttribute("aDepth", new THREE.BufferAttribute(dep, 1));
    const u = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uDeep: { value: new THREE.Color(0x1c4a52) }, uShal: { value: new THREE.Color(0x5f8f78) }, uSky: { value: new THREE.Color(0xb8dcef) },
      uSpark: { value: 1 }, uSunDir: { value: new THREE.Vector3(0.4, 0.8, 0.3).normalize() },
    }]);
    u.uTime = U.uTime;
    const m = new THREE.ShaderMaterial({
      uniforms: u, fog: true, transparent: true, depthWrite: false,
      vertexShader: "#include <common>\n#include <fog_pars_vertex>\nattribute float aDepth; varying float vDep; varying vec3 vW; void main(){ vDep = aDepth; vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n}",
      fragmentShader: "#include <common>\n#include <fog_pars_fragment>\nuniform float uTime, uSpark; uniform vec3 uDeep, uShal, uSky, uSunDir; varying float vDep; varying vec3 vW;\n" + GLSL_NOISE +
        "\nvoid main(){ vec2 p = vW.xz; float n1 = k3f(vec2(p.x * 0.5 - uTime * 0.35, p.y * 0.9)); float n2 = k3f(vec2(p.x * 1.3 - uTime * 0.8, p.y * 2.1 + 4.0));" +
        " vec3 V = normalize(cameraPosition - vW); float fr = pow(1.0 - clamp(V.y, 0.0, 1.0), 3.0);" +
        " vec3 c = mix(uShal, uDeep, smoothstep(0.0, 0.8, vDep)); c = mix(c, uSky, 0.18 + 0.5 * fr); c += (n1 - 0.5) * 0.06;" +
        " float sp = smoothstep(0.72, 0.9, n2 * 0.6 + n1 * 0.5) * uSpark; c += vec3(1.0, 0.97, 0.9) * sp * 0.35;" +
        " float edge = smoothstep(0.0, 0.12, vDep); float a = mix(0.35, 0.88, edge) ; a = max(a, 0.5 * fr);" +
        " gl_FragColor = vec4(c, a);\n#include <colorspace_fragment>\n#include <fog_fragment>\n}",
    });
    const mesh = new THREE.Mesh(g, m); mesh.name = "a2tRiver"; mesh.renderOrder = 2;
    return mesh;
  })();
  group.add(water);

  // ------------------------------------------------------------------------------------------ sky + hills
  const SKY = {
    day: { top: 0x4f8fd8, horizon: 0xcfe6f2, bottom: 0x9fc0c8, glow: 0xfff0c8, glowK: 0.5, stars: 0, moon: 0, clouds: 0.55, cloud: 0xffffff },
    dusk: { top: 0x3a4a8a, horizon: 0xf0a070, bottom: 0x6a4a50, glow: 0xff8040, glowK: 1.0, stars: 0.2, moon: 0, clouds: 0.5, cloud: 0xe8906a },
    night: { top: 0x050a1c, horizon: 0x1c2a4a, bottom: 0x0a0e18, glow: 0x4a5a90, glowK: 0.45, stars: 1, moon: 1.2, clouds: 0.25, cloud: 0x1a2236 },
    storm: { top: 0x2a3038, horizon: 0x56606a, bottom: 0x30363c, glow: 0x000000, glowK: 0, stars: 0, moon: 0, clouds: 1, cloud: 0x4a5058 },
    dawn: { top: 0x5a78b8, horizon: 0xf4c8a0, bottom: 0x8a8a90, glow: 0xffd0a0, glowK: 0.8, stars: 0, moon: 0, clouds: 0.45, cloud: 0xffe0c8 },
  };
  const SUN = { day: [0.4, 0.8, 0.3], dusk: [-0.85, 0.22, 0.35], night: [0.35, 0.65, -0.55], storm: [0.2, 0.9, 0.2], dawn: [0.85, 0.25, -0.3] };
  const ENV = {
    day: { background: 0xb8dcef, fog: [0xc4e0ec, 35, 130], hemi: [0xe4f2ff, 0x5a6a3a, 1.25], sun: [0xfff0d8, 2.3], sunDir: SUN.day, far: 240 },
    dusk: { background: 0xe0a080, fog: [0xc8907a, 28, 115], hemi: [0xffd0b0, 0x4a3a34, 0.95], sun: [0xffa060, 1.7], sunDir: SUN.dusk, far: 240 },
    night: { background: 0x0a1226, fog: [0x0e1a32, 16, 80], hemi: [0x6a7ab4, 0x141822, 0.85], sun: [0xa8bce8, 0.85], sunDir: SUN.night, far: 240, dark: true },
    storm: { background: 0x48525c, fog: [0x56606a, 14, 70], hemi: [0x9aa4b0, 0x30343a, 0.9], sun: [0xb0b8c4, 0.7], sunDir: SUN.storm, far: 240, dark: true },
    dawn: { background: 0xe8c8b0, fog: [0xe0c4b0, 30, 120], hemi: [0xffe8d0, 0x50503a, 1.05], sun: [0xffc890, 1.8], sunDir: SUN.dawn, far: 240 },
  };
  const sky = skyDome(THREE, { top: SKY.day.top, horizon: SKY.day.horizon, bottom: SKY.day.bottom, glowCol: SKY.day.glow, glowDir: SUN.day, glowK: 0.5, moonDir: SUN.night, moon: 0, stars: 0, uTime: U.uTime, clouds: 0.5, cloudCol: 0xffffff });
  group.add(sky.mesh);
  // a ring of distant hills + the highest mountain far away to the north-east (level 20's climb)
  const hills = (() => {
    const mg = createMerger(THREE, []);
    const N = 96, r0 = 95;
    const g = new THREE.BufferGeometry(), pos = [], idx = [];
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * TAU;
      let top = 9 + 7 * (0.5 + 0.5 * noise3(Math.cos(a) * 2, 0.3, Math.sin(a) * 2)) + 4 * noise3(Math.cos(a) * 6, 1.3, Math.sin(a) * 6);
      const peak = Math.exp(-sq((a - 0.75) / 0.06)); top += peak * 46;
      pos.push(Math.sin(a) * r0, -4, Math.cos(a) * r0, Math.sin(a) * r0, top, Math.cos(a) * r0);
      if (i < N) { const b = i * 2; idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); }
    }
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    mg.add(g, null, (x, y) => new THREE.Color(0x2e4a34).lerp(new THREE.Color(0x6a7a80), clamp(y / 40, 0, 1)).lerp(new THREE.Color(0xf4f4f8), clamp((y - 38) / 10, 0, 1)).getHex());
    const m = new THREE.Mesh(mg.build(), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: true }));
    m.name = "a2tHills"; m.frustumCulled = false;
    return m;
  })();
  group.add(hills);
  const PEAK = { x: Math.sin(0.75) * 95, z: Math.cos(0.75) * 95, y: 56 };

  // ------------------------------------------------------------------------------------------ trees
  const woodMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  woodMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.uTime; sh.uniforms.uWind = U.uWind;
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform float uTime, uWind;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        { float h = max(transformed.y - 2.0, 0.0); vec4 ip = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          float s = sin(uTime * (0.8 + uWind * 0.9) + ip.x * 0.3 + ip.z * 0.2) * 0.014 * h * uWind; transformed.x += s; transformed.z += s * 0.6; }`);
  };
  woodMat.customProgramCacheKey = () => "a2tTree";
  function broadleaf() {
    const mg = createMerger(THREE, []);
    mg.add(new THREE.CylinderGeometry(0.17, 0.32, 3.4, 7, 1), mat4(THREE, 0, 1.7, 0), 0x5a4330);
    mg.add(new THREE.CylinderGeometry(0.06, 0.12, 1.6, 5), mat4(THREE, 0.5, 2.9, 0, 0, 0, -0.8), 0x5a4330);
    const blobs = [[0, 4.2, 0, 1.7], [1.0, 3.7, 0.5, 1.25], [-0.9, 3.8, -0.3, 1.3], [0.2, 4.9, -0.6, 1.15]];
    blobs.forEach(([x, y, z, r], i) => {
      const g = lumpify(THREE, new THREE.IcosahedronGeometry(r, 1), 0.28, 0.9, i + 2);
      mg.add(g, mat4(THREE, x, y, z, 0, 0, 0, 1, 0.82, 1), (vx, vy) => new THREE.Color(0x2c5a22).lerp(new THREE.Color(0x5e9a3a), clamp((vy - 3) / 2.4, 0, 1)).getHex());
    });
    return mg.build();
  }
  function pine() {
    const mg = createMerger(THREE, []);
    mg.add(new THREE.CylinderGeometry(0.12, 0.3, 7, 6, 1), mat4(THREE, 0, 3.5, 0), 0x4a3626);
    for (let i = 0; i < 4; i++) {
      const k = i / 3, r = lerp(2.0, 0.7, k), y = lerp(2.6, 6.8, k), h = lerp(2.8, 1.8, k);
      mg.add(new THREE.ConeGeometry(r, h, 8, 1, false), mat4(THREE, 0, y, 0, 0, i * 0.6, 0), (x, yy) => new THREE.Color(0x1e3c24).lerp(new THREE.Color(0x3a6a3a), clamp((yy - y + h / 2) / h, 0, 1) * 0.9).getHex());
    }
    return mg.build();
  }
  const TREES = [[], []];
  const treeCols = [];
  function treeOK(x, z, s) {
    if (Math.abs(z - riverZ(x)) < RW + 3) return false;
    if (Math.hypot(x - C.x, z - C.z) < 19) return false;
    if (Math.hypot(x - S.x, z - S.z) < 17) return false;
    for (const p of STICKS.concat(BERRIES, STONES, MOSS)) if (Math.hypot(x - p.x, z - p.z) < 3.2) return false;
    if (Math.hypot(x - NEST_TREE.x, z - NEST_TREE.z) < 6) return false;
    for (const T of TREES) for (const t of T) if (sq(t.x - x) + sq(t.z - z) < sq((t.s + s) * 1.6)) return false;
    return true;
  }
  TREES[0].push({ x: NEST_TREE.x, z: NEST_TREE.z, s: 1.75, yaw: 0.6 });
  for (let i = 0; i < 4000 && TREES[0].length + TREES[1].length < 150; i++) {
    const x = rr(MINX - 6, MAXX + 6), z = rr(MINZ - 6, MAXZ + 4), s = rr(0.85, 1.4);
    if (!treeOK(x, z, s)) continue;
    const ty = Math.abs(z) > 30 || Math.abs(x) > 28 ? (R() < 0.55 ? 1 : 0) : (R() < 0.25 ? 1 : 0);
    TREES[ty].push({ x, z, s, yaw: rr(0, TAU) });
  }
  const colliders = [];
  const treeMeshes = [broadleaf(), pine()].map((geo, k) => {
    const list = TREES[k];
    const m = new THREE.InstancedMesh(geo, woodMat, list.length);
    m.name = k ? "a2tPines" : "a2tTrees"; m.castShadow = false; m.receiveShadow = false;
    const tm = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);
    list.forEach((t, i) => {
      tm.compose(new THREE.Vector3(t.x, rawH(t.x, t.z) - 0.15, t.z), q.setFromAxisAngle(Y, t.yaw), new THREE.Vector3(t.s, t.s, t.s));
      m.setMatrixAt(i, tm);
      colliders.push({ x: t.x, z: t.z, r: 0.35 * t.s, on: true });
    });
    m.computeBoundingSphere();
    group.add(m);
    return m;
  });
  void treeCols;

  // ------------------------------------------------------------------------------------------ rocks, bushes, reeds, grass
  const tm = new THREE.Matrix4(), tq = new THREE.Quaternion(), te = new THREE.Euler(), tv = new THREE.Vector3(), ts = new THREE.Vector3(), YAX = new THREE.Vector3(0, 1, 0);
  const rockGeo = lumpify(THREE, new THREE.DodecahedronGeometry(1, 1), 0.22, 0.9, 7);
  { const P = rockGeo.attributes.position, c = new Float32Array(P.count * 3), col = new THREE.Color(); for (let i = 0; i < P.count; i++) { const up = P.getY(i) > 0.35 ? 1 : 0, n = noise3(P.getX(i) * 3, P.getY(i) * 3, P.getZ(i) * 3); col.set(0x7a7a72).lerp(new THREE.Color(0x4f7a34), up * (0.4 + 0.4 * n)); c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; } rockGeo.setAttribute("color", new THREE.BufferAttribute(c, 3)); }
  const rocks = new THREE.InstancedMesh(rockGeo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), 64);
  rocks.name = "a2tRocks"; rocks.castShadow = false; rocks.receiveShadow = true;
  let nr = 0;
  function rock(x, z, s, sy, y) { te.set(rr(0, 3), rr(0, 6), rr(0, 3)); tm.compose(tv.set(x, y === undefined ? rawH(x, z) + s * 0.1 : y, z), tq.setFromEuler(te), ts.set(s, s * (sy || 0.6), s)); rocks.setMatrixAt(nr++, tm); }
  rock(MEET.x, MEET.z, 1.45, 0.25, WY - 0.05);                                // the flat meeting rock
  for (const p of STONES) for (let k = 0; k < 5; k++) rock(p.x + rr(-0.8, 0.8), p.z + rr(-0.6, 0.6), rr(0.22, 0.4), 0.7);
  for (const p of MOSS) rock(p.x, p.z, 0.7, 0.55);
  for (let i = 0; i < 400 && nr < 64; i++) {
    const x = rr(MINX, MAXX), z = rr(MINZ, MAXZ);
    if (Math.hypot(x - C.x, z - C.z) < 15 || Math.hypot(x - S.x, z - S.z) < 13 || Math.abs(z - riverZ(x)) < RW - 1) continue;
    const s = rr(0.3, 1.2); rock(x, z, s);
    if (s > 0.8) colliders.push({ x, z, r: s * 0.7, on: true });
  }
  rocks.count = nr; group.add(rocks);

  const bushGeo = lumpify(THREE, new THREE.IcosahedronGeometry(1, 1), 0.3, 1.1, 9);
  { const P = bushGeo.attributes.position, c = new Float32Array(P.count * 3), col = new THREE.Color(); for (let i = 0; i < P.count; i++) { col.set(0x2f5a26).lerp(new THREE.Color(0x5c8f3a), clamp(P.getY(i) * 0.6 + 0.5, 0, 1)); c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; } bushGeo.setAttribute("color", new THREE.BufferAttribute(c, 3)); }
  const bushes = new THREE.InstancedMesh(bushGeo, new THREE.MeshLambertMaterial({ vertexColors: true }), 70);
  bushes.name = "a2tBushes"; bushes.castShadow = true; bushes.receiveShadow = true;
  let nb = 0;
  function bush(x, z, s, sy) { tm.compose(tv.set(x, rawH(x, z) + s * 0.25, z), tq.setFromAxisAngle(YAX, rr(0, 6)), ts.set(s * 1.2, s * (sy || 0.8), s * 1.2)); bushes.setMatrixAt(nb++, tm); }
  for (const h of HIDE) if (h.kind === "bush") { bush(h.x, h.z, 1.25, 1.0); bush(h.x + 0.9, h.z + 0.4, 0.8); bush(h.x - 0.8, h.z - 0.3, 0.75); }
  for (let i = 0; i < 400 && nb < 70; i++) {
    const x = rr(MINX, MAXX), z = rr(MINZ, MAXZ);
    if (Math.hypot(x - C.x, z - C.z) < 16 || Math.hypot(x - S.x, z - S.z) < 15 || Math.abs(z - riverZ(x)) < RW + 2) continue;
    bush(x, z, rr(0.5, 1.0));
  }
  bushes.count = nb; group.add(bushes);

  const windMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  windMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.uTime; sh.uniforms.uWind = U.uWind;
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform float uTime, uWind;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        { vec4 ip = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0); float h = max(transformed.y, 0.0);
          float s = sin(uTime * (1.3 + uWind) + ip.x * 0.7 + ip.z * 0.5 + transformed.x * 3.0) * 0.06 * h * h * (0.5 + uWind); transformed.x += s; transformed.z += s * 0.5; }`);
  };
  windMat.customProgramCacheKey = () => "a2tWindy";
  const reedGeo = (() => {
    const pos = [], col = [], c = new THREE.Color();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU + i, r = 0.08 + (i % 4) * 0.07, h = 1.1 + ((i * 7) % 5) * 0.16, x = Math.sin(a) * r, z = Math.cos(a) * r, lx = Math.cos(a) * 0.035, lz = -Math.sin(a) * 0.035, bend = 0.12 * Math.sin(i * 3.1);
      pos.push(x - lx, 0, z - lz, x + lx, 0, z + lz, x + bend, h, z + bend * 0.5);
      for (let k = 0; k < 3; k++) { c.set(k < 2 ? 0x3e5e2a : 0x9ab060); col.push(c.r, c.g, c.b); }
    }
    for (let i = 0; i < 3; i++) { // cattails
      const a = i * 2.1, x = Math.sin(a) * 0.12, z = Math.cos(a) * 0.12, y0 = 1.15 + i * 0.12;
      pos.push(x - 0.035, y0, z, x + 0.035, y0, z, x, y0 + 0.28, z, x, y0, z - 0.035, x, y0, z + 0.035, x, y0 + 0.28, z);
      for (let k = 0; k < 6; k++) { c.set(0x6a4426); col.push(c.r, c.g, c.b); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
    return g;
  })();
  const reeds = new THREE.InstancedMesh(reedGeo, windMat, 150);
  reeds.name = "a2tReeds"; reeds.receiveShadow = true;
  let nrd = 0;
  function reed(x, z, s) { tm.compose(tv.set(x, Math.max(rawH(x, z), WY - 0.3), z), tq.setFromAxisAngle(YAX, rr(0, 6)), ts.set(s, s * rr(0.85, 1.15), s)); reeds.setMatrixAt(nrd++, tm); }
  for (const h of HIDE) if (h.kind === "reeds") { const n = Math.round(h.rx * h.rz * 4.5); for (let i = 0; i < n; i++) { const a = rr(0, TAU), q = Math.sqrt(R()); reed(h.x + Math.sin(a) * h.rx * q, h.z + Math.cos(a) * h.rz * q, rr(0.9, 1.25)); } }
  for (let i = 0; i < 500 && nrd < 150; i++) {
    const x = rr(MINX, MAXX), side = R() < 0.5 ? -1 : 1, z = riverZ(x) + side * rr(RW - 0.3, RW + 1.2);
    if (Math.abs(x - MEET.x) < 4 && side < 0) continue;
    if (Math.abs(x - JETTY.x) < 2.5 || Math.abs(x - DOCK.x) < 2.5 || inHide(x, z)) continue;
    if (Math.abs(x - STONES[0].x) < 2 || Math.abs(x - STONES[1].x) < 2) continue;
    reed(x, z, rr(0.7, 1.05));
  }
  reeds.count = nrd; group.add(reeds);

  const grassGeo = (() => {
    const pos = [], col = [], c = new THREE.Color();
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4, r = 0.05 + (i % 3) * 0.05, h = 0.22 + (i % 4) * 0.07, x = Math.sin(a) * r, z = Math.cos(a) * r, lx = Math.cos(a) * 0.025, lz = -Math.sin(a) * 0.025;
      pos.push(x - lx, 0, z - lz, x + lx, 0, z + lz, x + Math.sin(a) * 0.08, h, z + Math.cos(a) * 0.08);
      for (let k = 0; k < 3; k++) { c.set(k < 2 ? 0x3a6a28 : 0x8ab850); col.push(c.r, c.g, c.b); }
    }
    for (let i = 0; i < 2; i++) { const x = 0.1 * (i ? 1 : -1), y = 0.26, hex = i ? 0xf2e46a : 0xf4f0f8; pos.push(x - 0.04, y, 0, x + 0.04, y, 0, x, y + 0.03, 0.04, x - 0.04, y, 0, x, y + 0.03, -0.04, x + 0.04, y, 0); for (let k = 0; k < 6; k++) { c.set(hex); col.push(c.r, c.g, c.b); } }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
    return g;
  })();
  const grass = new THREE.InstancedMesh(grassGeo, windMat, 700);
  grass.name = "a2tGrass";
  let ng = 0;
  for (let i = 0; i < 3000 && ng < 700; i++) {
    const x = rr(-30, 30), z = rr(-42, 38);
    if (Math.abs(z - riverZ(x)) < RW + 0.8) continue;
    if (Math.hypot(x - C.x, z - C.z) < 6) continue;
    const s = rr(0.8, 1.6);
    tm.compose(tv.set(x, rawH(x, z) - 0.02, z), tq.setFromAxisAngle(YAX, rr(0, 6)), ts.set(s, s, s));
    grass.setMatrixAt(ng++, tm);
  }
  grass.count = ng; group.add(grass);

  // ------------------------------------------------------------------------------------------ our camp (static): fire ring, logs, piles, bushes with berries
  const propMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const camp = (() => {
    const mg = createMerger(THREE, []);
    const y0 = rawH(C.x, C.z);
    for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU; mg.add(lumpify(THREE, new THREE.DodecahedronGeometry(0.2, 0), 0.2, 3, i), mat4(THREE, C.x + Math.sin(a) * 0.85, y0 + 0.08, C.z + Math.cos(a) * 0.85, i, i * 2, 0, 1, 0.7, 1), 0x7a766e); }
    for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + 0.4; mg.add(new THREE.CylinderGeometry(0.2, 0.22, 2.2, 8), mat4(THREE, C.x + Math.sin(a) * 3.2, y0 + 0.2, C.z + Math.cos(a) * 3.2, 0, a, Math.PI / 2), 0x6a4a30); }
    // the stick piles: crossed sticks
    for (const p of STICKS) { const y = rawH(p.x, p.z); for (let k = 0; k < 14; k++) { const a = rr(0, TAU); mg.add(new THREE.CylinderGeometry(0.035, 0.045, rr(0.9, 1.5), 5), mat4(THREE, p.x + rr(-0.4, 0.4), y + 0.08 + (k % 4) * 0.07, p.z + rr(-0.4, 0.4), Math.PI / 2, a, 0), k % 3 ? 0x7a5a3a : 0x5e4430); } }
    // berry bushes: a leafy dome with red berries
    for (const p of BERRIES) {
      const y = rawH(p.x, p.z);
      mg.add(lumpify(THREE, new THREE.IcosahedronGeometry(0.9, 1), 0.25, 1.4, 3), mat4(THREE, p.x, y + 0.55, p.z, 0, 0, 0, 1.2, 0.8, 1.2), 0x2f6a2a);
      for (let k = 0; k < 18; k++) { const a = rr(0, TAU), e = rr(0.1, 1.2); mg.add(new THREE.IcosahedronGeometry(0.07, 0), mat4(THREE, p.x + Math.sin(a) * Math.cos(e) * 1.05, y + 0.55 + Math.sin(e) * 0.66, p.z + Math.cos(a) * Math.cos(e) * 1.05), k % 4 ? 0xd2283a : 0x7a1a5a); }
    }
    // moss on the moss rocks (bright cushions)
    for (const p of MOSS) mg.add(lumpify(THREE, new THREE.SphereGeometry(0.42, 8, 5, 0, TAU, 0, 1.4), 0.2, 3, 4), mat4(THREE, p.x, rawH(p.x, p.z) + 0.32, p.z), 0x6abf3a);
    // a drying rack with fish and a wood pile by the old hut
    { const x = -3, z = -29.5, y = rawH(x, z); for (const s of [-1, 1]) mg.add(new THREE.CylinderGeometry(0.04, 0.05, 1.4, 5), mat4(THREE, x + s * 0.8, y + 0.7, z), 0x6a4a30); mg.add(new THREE.CylinderGeometry(0.03, 0.03, 1.8, 5), mat4(THREE, x, y + 1.3, z, 0, 0, Math.PI / 2), 0x6a4a30); for (let k = 0; k < 4; k++) mg.add(new THREE.SphereGeometry(0.09, 6, 4), mat4(THREE, x - 0.6 + k * 0.4, y + 1.05, z, 0, 0, 0, 0.5, 1.9, 0.5), 0x9ab0b8); }
    for (let k = 0; k < 9; k++) mg.add(new THREE.CylinderGeometry(0.1, 0.1, 1.2, 6), mat4(THREE, HUT0.x + 2.1 + (k % 3) * 0.21, rawH(HUT0.x, HUT0.z) + 0.1 + Math.floor(k / 3) * 0.19, HUT0.z + 1.2, Math.PI / 2, 0.3, 0), 0x7a5634);
    const m = new THREE.Mesh(mg.build(), propMat); m.name = "a2tCamp"; m.castShadow = true; m.receiveShadow = true;
    return m;
  })();
  group.add(camp);
  colliders.push({ x: C.x, z: C.z, r: 0.85, on: true });
  for (const p of BERRIES) colliders.push({ x: p.x, z: p.z, r: 1.0, on: true });

  // ------------------------------------------------------------------------------------------ the Stone tribe camp
  const torchSpots = [];
  const stoneCamp = (() => {
    const mg = createMerger(THREE, []);
    for (const h of STONE_HUTS) {
      const y = rawH(h.x, h.z), r = h.r;
      for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU; mg.add(lumpify(THREE, new THREE.DodecahedronGeometry(0.3, 0), 0.2, 3, i + h.x), mat4(THREE, h.x + Math.sin(a) * r, y + 0.2, h.z + Math.cos(a) * r, i, i, 0, 1, 0.9, 1), 0x8a8a8e); }
      mg.add(new THREE.CylinderGeometry(r * 0.98, r, 0.6, 14, 1, true), mat4(THREE, h.x, y + 0.3, h.z), 0x7a7a7e);
      mg.add(lumpify(THREE, new THREE.SphereGeometry(r * 1.08, 14, 7, 0, TAU, 0, Math.PI / 2), 0.08, 2.5, h.z), mat4(THREE, h.x, y + 0.5, h.z, 0, 0, 0, 1, 1.05, 1), (x, yy) => new THREE.Color(0x6e665a).lerp(new THREE.Color(0x9a9282), clamp((yy - y - 0.5) / 2, 0, 1)).getHex());
      // door (dark) facing the totem, red stripes over it (Kiri's: a blue cloth)
      const a = Math.atan2(S.x - h.x, S.z - h.z);
      mg.add(new THREE.CircleGeometry(0.42, 10, 0, Math.PI), mat4(THREE, h.x + Math.sin(a) * (r + 0.02), y + 0.05, h.z + Math.cos(a) * (r + 0.02), 0, a, 0, 1, 1.9, 1), 0x15120e);
      mg.add(new THREE.BoxGeometry(0.95, 0.1, 0.05), mat4(THREE, h.x + Math.sin(a) * (r + 0.06), y + 0.98, h.z + Math.cos(a) * (r + 0.06), 0, a, 0), h.kiri ? 0x3a7ad8 : 0xb3261e);
      if (h.kiri) mg.add(new THREE.PlaneGeometry(0.7, 0.55), mat4(THREE, h.x + Math.sin(a) * (r + 0.1), y + 0.62, h.z + Math.cos(a) * (r + 0.1), 0, a, 0), 0x4a8ae8);
    }
    // the totem: carved blocks, a stone face with red eyes
    { const y = rawH(S.x, S.z); for (let i = 0; i < 4; i++) mg.add(new THREE.CylinderGeometry(0.42 - i * 0.04, 0.46 - i * 0.04, 0.75, 8), mat4(THREE, S.x, y + 0.38 + i * 0.76, S.z, 0, i * 0.4, 0), i % 2 ? 0x8a8478 : 0x6a645a);
      mg.add(new THREE.BoxGeometry(0.9, 0.5, 0.5), mat4(THREE, S.x, y + 3.3, S.z), 0x9a948a);
      for (const s of [-1, 1]) { mg.add(new THREE.BoxGeometry(0.14, 0.1, 0.05), mat4(THREE, S.x + s * 0.2, y + 3.38, S.z - 0.27), 0xd02a1e); mg.add(new THREE.BoxGeometry(0.5, 0.12, 0.08), mat4(THREE, S.x + s * 0.55, y + 2.6, S.z, 0, 0, s * 0.5), 0xb3261e); }
      for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; mg.add(lumpify(THREE, new THREE.DodecahedronGeometry(0.18, 0), 0.2, 3, i), mat4(THREE, S.x + 2.4 + Math.sin(a) * 0.7, rawH(S.x + 2.4, S.z - 2) + 0.08, S.z - 2 + Math.cos(a) * 0.7), 0x6a6660); } }
    // the stake fence along the plateau edge, two gaps
    for (let x = -21; x <= 23; x += 0.85) {
      if ((x > GAPS[0][0] && x < GAPS[0][1]) || (x > GAPS[1][0] && x < GAPS[1][1])) continue;
      const z = FENCE_Z + 0.4 * Math.sin(x * 0.3), y = rawH(x, z), h = 1.3 + 0.25 * Math.sin(x * 2.3);
      mg.add(new THREE.CylinderGeometry(0.09, 0.11, h, 5), mat4(THREE, x, y + h / 2 - 0.1, z, rr(-0.08, 0.08), 0, rr(-0.08, 0.08)), 0x6e5a44);
      mg.add(new THREE.ConeGeometry(0.1, 0.3, 5), mat4(THREE, x, y + h + 0.03, z), 0x8a7458);
      colliders.push({ x, z, r: 0.42, on: true });
    }
    for (const g of GAPS) for (const x of g) { const z = FENCE_Z, y = rawH(x, z); mg.add(new THREE.CylinderGeometry(0.13, 0.15, 2.1, 6), mat4(THREE, x, y + 1.0, z), 0x5a4834); mg.add(new THREE.BoxGeometry(0.4, 0.12, 0.12), mat4(THREE, x, y + 1.7, z), 0xb3261e); }
    // lantern posts (a torch flame sits on each top)
    const posts = [[-6.5, FENCE_Z + 1.2], [15.5, FENCE_Z + 1.2], [-4, 25], [6, 28], [JETTY.x + 1.15, JETTY.z1 + 0.3]];
    for (const [x, z] of posts) { const y = heightAt(x, z); mg.add(new THREE.CylinderGeometry(0.06, 0.08, 2.0, 6), mat4(THREE, x, y + 1.0, z), 0x4a3a2c); mg.add(new THREE.BoxGeometry(0.22, 0.2, 0.22), mat4(THREE, x, y + 2.05, z), 0x2a2420); torchSpots.push({ x, y: y + 2.2, z }); colliders.push({ x, z, r: 0.25, on: true }); }
    // the jetty: posts + planks
    { const J = JETTY; for (let z = J.z1; z <= J.z0; z += 0.42) mg.add(new THREE.BoxGeometry(J.hw * 2, 0.06, 0.38), mat4(THREE, J.x, 0.17, z, 0, rr(-0.03, 0.03), 0), z % 0.84 < 0.42 ? 0x8a6a48 : 0x7a5c3e);
      for (const z of [J.z1, (J.z0 + J.z1) / 2, J.z0]) for (const s of [-1, 1]) mg.add(new THREE.CylinderGeometry(0.09, 0.1, 2.2, 6), mat4(THREE, J.x + s * (J.hw - 0.05), -0.6, z), 0x5a4330); }
    // pots, a drum, drying hides
    for (let i = 0; i < 5; i++) mg.add(new THREE.CylinderGeometry(0.2, 0.15, 0.35, 8), mat4(THREE, -8 + i * 0.5, rawH(-8, 36) + 0.17, 36 + (i % 2) * 0.4), 0x8a5a3a);
    const m = new THREE.Mesh(mg.build(), propMat); m.name = "a2tStoneCamp"; m.castShadow = true; m.receiveShadow = true;
    return m;
  })();
  group.add(stoneCamp);
  for (const h of STONE_HUTS) colliders.push({ x: h.x, z: h.z, r: h.r + 0.2, on: true });
  colliders.push({ x: S.x, z: S.z, r: 0.6, on: true });

  // ------------------------------------------------------------------------------------------ rain (one mesh of thin streak quads round the camera)
  const rain = (() => {
    const N = 700, pos = new Float32Array(N * 4 * 3), seed = new Float32Array(N * 4), corner = new Float32Array(N * 4), idx = [];
    for (let i = 0; i < N; i++) {
      const x = R() * 24 - 12, y = R() * 14, z = R() * 24 - 12, s = R();
      for (let k = 0; k < 4; k++) { pos.set([x, y, z], (i * 4 + k) * 3); seed[i * 4 + k] = s; corner[i * 4 + k] = k; }
      const b = i * 4; idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1)); g.setAttribute("aCorner", new THREE.BufferAttribute(corner, 1)); g.setIndex(idx);
    const u = { uTime: U.uTime, uCam: { value: new THREE.Vector3() }, uOn: { value: 0 } };
    const m = new THREE.ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false, fog: false,
      vertexShader: `uniform float uTime, uOn; uniform vec3 uCam; attribute float aSeed; attribute float aCorner; varying float vA;
        void main(){ vec3 p = position; p.y = mod(p.y - uTime * (11.0 + aSeed * 4.0), 14.0) - 4.0; p.x += p.y * 0.12;
          vec3 w = uCam + vec3(mod(p.x - uCam.x + 12.0, 24.0) - 12.0, p.y, mod(p.z - uCam.z + 12.0, 24.0) - 12.0); w.y = uCam.y + p.y;
          vec4 mv = viewMatrix * vec4(w, 1.0); float cx = (aCorner == 1.0 || aCorner == 2.0) ? 1.0 : -1.0; float cy = aCorner >= 2.0 ? 1.0 : 0.0;
          mv.x += cx * 0.012; mv.y += cy * 0.55; gl_Position = projectionMatrix * mv; vA = uOn * (0.25 + 0.2 * aSeed); }`,
      fragmentShader: "varying float vA; void main(){ if (vA < 0.01) discard; gl_FragColor = vec4(0.75, 0.82, 0.92, vA); }",
    });
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.visible = false; mesh.name = "a2tRain"; mesh.renderOrder = 3;
    return { mesh, u };
  })();
  group.add(rain.mesh);

  // ------------------------------------------------------------------------------------------ time of day
  const cur = { top: new THREE.Color(), hor: new THREE.Color(), bot: new THREE.Color(), glow: new THREE.Color(), cloud: new THREE.Color(), glowK: 0, stars: 0, moon: 0, clouds: 0 };
  const from = { top: new THREE.Color(), hor: new THREE.Color(), bot: new THREE.Color(), glow: new THREE.Color(), cloud: new THREE.Color(), glowK: 0, stars: 0, moon: 0, clouds: 0, dir: new THREE.Vector3() };
  const to = { top: new THREE.Color(), hor: new THREE.Color(), bot: new THREE.Color(), glow: new THREE.Color(), cloud: new THREE.Color(), glowK: 0, stars: 0, moon: 0, clouds: 0, dir: new THREE.Vector3() };
  let tK = 1, tDur = 0, timeName = "day", active = false;
  function loadTo(o, name) {
    const s = SKY[name];
    o.top.setHex(s.top); o.hor.setHex(s.horizon); o.bot.setHex(s.bottom); o.glow.setHex(s.glow); o.cloud.setHex(s.cloud);
    o.glowK = s.glowK; o.stars = s.stars; o.moon = s.moon; o.clouds = s.clouds; o.dir.fromArray(SUN[name]).normalize();
  }
  function snapshot(o) {
    const u = sky.u;
    o.top.copy(u.uTop.value); o.hor.copy(u.uHor.value); o.bot.copy(u.uBot.value); o.glow.copy(u.uGlowCol.value); o.cloud.copy(u.uCloudCol.value);
    o.glowK = u.uGlowK.value; o.stars = u.uStars.value; o.moon = u.uMoon.value; o.clouds = u.uClouds.value; o.dir.copy(u.uGlowDir.value);
  }
  const WATER = { day: [0x1c4a52, 0x5f8f78, 0xb8dcef, 1], dusk: [0x2a3a52, 0x8a7060, 0xf0a880, 1], night: [0x081424, 0x1a2a38, 0x2a3a5a, 0.5], storm: [0x2a3a40, 0x4a5a58, 0x707a84, 0.2], dawn: [0x2a4a5a, 0x7a8a80, 0xf4c8a8, 0.9] };
  function applySky(k) {
    const u = sky.u;
    u.uTop.value.copy(from.top).lerp(to.top, k); u.uHor.value.copy(from.hor).lerp(to.hor, k); u.uBot.value.copy(from.bot).lerp(to.bot, k);
    u.uGlowCol.value.copy(from.glow).lerp(to.glow, k); u.uCloudCol.value.copy(from.cloud).lerp(to.cloud, k);
    u.uGlowK.value = lerp(from.glowK, to.glowK, k); u.uStars.value = lerp(from.stars, to.stars, k); u.uMoon.value = lerp(from.moon, to.moon, k); u.uClouds.value = lerp(from.clouds, to.clouds, k);
    u.uGlowDir.value.copy(from.dir).lerp(to.dir, k).normalize();
  }
  const wFrom = [new THREE.Color(), new THREE.Color(), new THREE.Color(), 0], wTo = [new THREE.Color(), new THREE.Color(), new THREE.Color(), 0];
  function applyWater(k) {
    const wu = water.material.uniforms;
    wu.uDeep.value.copy(wFrom[0]).lerp(wTo[0], k); wu.uShal.value.copy(wFrom[1]).lerp(wTo[1], k); wu.uSky.value.copy(wFrom[2]).lerp(wTo[2], k); wu.uSpark.value = lerp(wFrom[3], wTo[3], k);
    wu.uSunDir.value.copy(sky.u.uGlowDir.value);
  }
  function setTime(name, seconds) {
    if (!SKY[name]) name = "day";
    timeName = name;
    world.env = ENV[name];
    snapshot(from); loadTo(to, name);
    const wu = water.material.uniforms;
    wFrom[0].copy(wu.uDeep.value); wFrom[1].copy(wu.uShal.value); wFrom[2].copy(wu.uSky.value); wFrom[3] = wu.uSpark.value;
    const w = WATER[name]; wTo[0].setHex(w[0]); wTo[1].setHex(w[1]); wTo[2].setHex(w[2]); wTo[3] = w[3];
    tDur = Math.max(0, seconds || 0); tK = tDur > 0 ? 0 : 1;
    applySky(tK); applyWater(tK);
    if (active) ctx.setEnv(ENV[name], tDur);
  }
  // a lightning flash: the env jumps bright for an instant and comes back
  const FLASH = { background: 0xc8d4e8, fog: [0xa8b4c8, 20, 90], hemi: [0xf0f4ff, 0x606878, 2.4], sun: [0xe8f0ff, 2.6], sunDir: SUN.storm, far: 240, dark: true };
  let flashT = 0;
  function flash() { if (!active) return; ctx.setEnv(FLASH, 0); flashT = 0.12; }

  // ------------------------------------------------------------------------------------------ the world object
  function surfaceAt(x, z) {
    if (inRect(x, z, JETTY) || (dockOn && inRect(x, z, DOCK))) return "wood";
    if (Math.abs(z - riverZ(x)) < RW + 0.4) return "water";
    if (Math.hypot(x - C.x, z - C.z) < 13 || Math.hypot(x - S.x, z - S.z) < 13) return "dirt";
    return "grass";
  }
  function confine(o, r) {
    r = r || 0;
    if (o.x < MINX + 3 + r) o.x = MINX + 3 + r; if (o.x > MAXX - 3 - r) o.x = MAXX - 3 - r;
    if (o.z < MINZ + 3 + r) o.z = MINZ + 3 + r; if (o.z > MAXZ - 4 - r) o.z = MAXZ - 4 - r;
  }
  const pt = (x, z, yaw) => ({ x, y: heightAt(x, z), z, yaw: yaw || 0 });
  const P = {
    C, S, MEET, JETTY, DOCK, HIDE, STONE_HUTS, KIRI_HUT, STICKS, STONES, BERRIES, NEST, NEST_TREE, MOSS, HUT0, SITES, PEAK, FENCE_Z, GAPS, RW, WY, torchSpots,
    riverZ,
    southShore: (x) => riverZ(x) - RW - 0.6, northShore: (x) => riverZ(x) + RW + 0.6,
    start: pt(0, -15, Math.PI),
    meetShore: pt(MEET.x, riverZ(MEET.x) - RW - 0.9, 0),
    kiriBank: pt(-6, riverZ(-6) + RW + 1.2, Math.PI),
    nightStart: pt(-13, riverZ(-13) - RW - 2.2, 0),
    landW: pt(-13, riverZ(-13) + RW + 0.6, 0),
    kiriDoor: (() => { const h = KIRI_HUT, a = Math.atan2(S.x - h.x, S.z - h.z); return pt(h.x + Math.sin(a) * (h.r + 0.9), h.z + Math.cos(a) * (h.r + 0.9), a + Math.PI); })(),
    landE: pt(19.5, riverZ(19.5) + RW + 0.5, Math.PI),
    homeE: pt(18, riverZ(18) - RW - 2.2, Math.PI),
  };
  const world = {
    name: "a2tribe", group, maxStep: 0.5, swim: true, env: ENV.day, P, colliders,
    heightAt, waterAt, surfaceAt, confine, inHide, riverZ,
    camBounds: { minX: MINX - 4, maxX: MAXX + 4, minZ: MINZ - 4, maxZ: MAXZ + 4, maxY: 40 },
    get time() { return timeName; },
    setTime,
    flash,
    setWind(k) { U.uWind.value = k; },
    setRain(k) { rain.u.uOn.value = k; rain.mesh.visible = k > 0.001; },
    setDock(on) { dockOn = !!on; },
    get dockOn() { return dockOn; },
    update(dt, time) {
      U.uTime.value += dt;
      const cam = ctx.camera;
      if (cam) { sky.mesh.position.copy(cam.position); rain.u.uCam.value.copy(cam.position); }
      if (tK < 1) { tK = Math.min(1, tK + dt / Math.max(0.001, tDur)); applySky(tK); applyWater(tK); }
      if (flashT > 0) { flashT -= dt; if (flashT <= 0 && active) ctx.setEnv(ENV[timeName], 0.35); }
    },
    reset() { dockOn = false; world.setRain(0); world.setWind(1); flashT = 0; setTime("day", 0); },
    onEnter() { active = true; },
    onLeave() { active = false; },
    onFootstep(wx, wz, strength, foot, wet, pan) { const a = ctx.audio; if (a && a.step) a.step(wet ? "water" : surfaceAt(wx, wz), strength * 0.8, pan); },
    onLand(x, z, floorY, impact, wet) { const a = ctx.audio; if (a && a.step) a.step(wet ? "water" : surfaceAt(x, z), 0.6 + impact * 0.5, 0); },
    onSwim(on, x, z) { const a = ctx.audio, f = ctx.fx; if (on) { if (a && a.splash) a.splash(0.5); if (f && f.splash) f.splash(x, WY, z, 0.5); } },
    onDive(under, x, z) { const a = ctx.audio; if (!a) return; if (under) { if (a.diveIn) a.diveIn(); if (a.underwater) a.underwater(true); } else { if (a.surface) a.surface(); if (a.underwater) a.underwater(false); } },
  };
  setTime("day", 0);
  return world;
}
