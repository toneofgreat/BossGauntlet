// mg4-beasts.js - MINIGAME 4 "EVERY BEAST AND GOD": the five beings, their signature items and the weak-spot glow
// (MINIGAMES.md Part B M4). createBeasts(ctx) -> beasts (shared key "mg4beasts"). Built once; only ONE being is in the
// scene at a time (mg4.js adds / removes them). Every being is a few merged vertex-coloured meshes on the shared beast
// material (mg4-mesh.js): the weak spots carry aGlow = 1 and light up with U.uGlow; U.uFlash is the rainbow hit flicker,
// U.uTurn the pink wash while it turns. Budget per being: <= 6 draw calls (+ shadows), < 12k triangles.
//   dragon  { root, body, head, wingL, wingR }                 the THUNDER DRAGON (belly glows)
//   kraken  { root, body, segs (InstancedMesh 8 x 10), tips (InstancedMesh 8), SEGS }   the STAR KRAKEN (tentacle tips)
//   gorbo   { root, body, legL, legR }                         GORBO THE SPACE BEAST (toe gems glow)
//   king    { root, body }                                     THE SKY KING (crown sparks; knocked down = zappable)
//   goddess { root, body, glass, bubbles (InstancedMesh 6) }   THE TIME GODDESS (the hourglass glows when it flips)
//   items[k] Group: the signature item the platypus wears afterwards, in crowd-platypus units (size 1): place it at the
//            platypus' feet, rotation.y = its yaw, scale = its size
//   halo     a pulsing additive glow sprite for the open weak spot; spark: a ring that marks "BURST here" (Sky King)
//   U        the shared uniforms { uGlow, uGlowCol, uFlash, uTurn, uTime }
import { createBuilder, createBeastMaterial, M } from "./mg4-mesh.js";

const PI = Math.PI, TAU = PI * 2;

export function createBeasts(ctx) {
  const THREE = ctx.THREE;
  const U = { uGlow: { value: 0 }, uGlowCol: { value: new THREE.Color(0xffe066) }, uFlash: { value: 0 }, uTurn: { value: 0 }, uTime: { value: 0 } };
  const mat = createBeastMaterial(THREE, U);
  const matD = createBeastMaterial(THREE, U, { side: THREE.DoubleSide });
  const mesh = (b, m, shadow) => { const o = new THREE.Mesh(b.build(), m || mat); o.castShadow = shadow !== false; o.receiveShadow = false; return o; };
  let tris = 0;
  const count = (o) => { o.traverse((c) => { if (c.isMesh && c.geometry.index) tris += (c.geometry.index.count / 3) * (c.isInstancedMesh ? c.count : 1); }); return o; };

  // =====================================================================================================
  // 1. THE THUNDER DRAGON (~9 m nose to tail). root at the feet; +z forward
  // =====================================================================================================
  const dragon = (() => {
    const root = new THREE.Group(); root.name = "mg4Dragon";
    const BLUE = 0x3d5fc0, DARK = 0x283f8a, BELLY = 0xffd75a, HORN = 0xfff1c8, SPIKE = 0x9fe0ff;
    const b = createBuilder(THREE);
    b.sphere(0, 2.5, 0, 1.35, 1.25, 2.3, BLUE, 0, 16, 12);
    b.sphere(0, 2.0, 0.2, 1.05, 0.95, 1.85, BELLY, 1, 14, 10);          // the belly plate (glows)
    for (let i = 0; i < 5; i++) b.box(0, 1.15 + i * 0.02, -1.3 + i * 0.65, 1.5 - Math.abs(i - 2) * 0.18, 0.05, 0.08, 0xc99a2a, 1); // plate lines
    // legs
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const x = sx * 0.95, z = sz * 1.25;
      b.cyl(x, 2.0, z, x * 1.05, 0.35, z + 0.15, 0.42, 0.3, DARK, 0, 8);
      b.sphere(x * 1.05, 0.25, z + 0.35, 0.42, 0.25, 0.55, DARK, 0, 10, 6);
      for (let c = -1; c <= 1; c++) b.cone(x * 1.05 + c * 0.22, 0.2, z + 0.88, 0.09, 0.32, HORN, 0, PI / 2, 0, 0, 5);
    }
    // the tail: a chain of spheres, a spade at the end
    for (let i = 0; i < 8; i++) { const k = i / 7; b.sphere(0, 2.5 + k * 0.6 - Math.sin(k * PI) * 0.3, -2.0 - k * 5, 0.95 - k * 0.72, 0.85 - k * 0.62, 0.9, i % 2 ? BLUE : DARK, 0, 10, 8); }
    b.cone(0, 3.15, -7.6, 0.6, 1.1, SPIKE, 0.5, -PI / 2, 0, 0, 4);
    // back spikes
    for (let i = 0; i < 9; i++) { const z = 1.9 - i * 0.95, y = 3.75 - Math.max(0, i - 3) * 0.12 + (i < 2 ? -0.1 : 0); b.cone(0, y, z, 0.26 - i * 0.015, 0.75 - i * 0.03, SPIKE, 0.45, -0.35, 0, 0, 4); }
    // the neck (up and forward to the head pivot)
    for (let i = 0; i < 5; i++) { const k = i / 4; b.sphere(0, 3.0 + k * 1.6, 1.8 + k * 1.4, 0.82 - k * 0.24, 0.78 - k * 0.22, 0.82 - k * 0.2, i % 2 ? BLUE : DARK, 0, 10, 8); }
    const body = mesh(b);
    root.add(body);
    // the head (pivot at the top of the neck)
    const head = new THREE.Group(); head.position.set(0, 4.6, 3.2); root.add(head);
    const h = createBuilder(THREE);
    h.sphere(0, 0.15, 0.4, 0.72, 0.62, 0.9, BLUE, 0, 14, 10);
    h.box(0, -0.05, 1.25, 0.78, 0.48, 1.0, BLUE);
    h.box(0, -0.32, 1.2, 0.72, 0.16, 0.9, DARK);                         // the jaw
    for (const sx of [-1, 1]) {
      h.sphere(sx * 0.42, 0.42, 0.85, 0.2, 0.2, 0.2, 0xfff6b0, 0.6, 10, 8); // eyes
      h.sphere(sx * 0.5, 0.44, 0.96, 0.09, 0.14, 0.08, 0x111018, 0, 8, 6);
      h.cone(sx * 0.38, 0.75, -0.05, 0.13, 0.95, HORN, 0, -1.0, 0, sx * -0.3, 6);  // horns
      h.cone(sx * 0.62, 0.35, 0.0, 0.08, 0.55, HORN, 0, -1.2, 0, sx * -0.9, 5);
      h.sphere(sx * 0.2, 0.06, 1.76, 0.07, 0.05, 0.05, 0x10101a, 0, 6, 4);  // nostrils
      for (let t = 0; t < 3; t++) h.cone(sx * (0.18 + t * 0.1), -0.25, 1.62 - t * 0.22, 0.05, 0.16, 0xffffff, 0, PI, 0, 0, 4);
    }
    h.cone(0, 0.65, 0.95, 0.16, 0.5, SPIKE, 0.45, -0.3, 0, 0, 4);
    head.add(mesh(h));
    // the wings: a fan of a membrane + a bony leading edge; pivots at the shoulders
    function wing(sx) {
      const g = new THREE.Group(); g.position.set(sx * 0.95, 3.25, 0.7);
      const w = createBuilder(THREE);
      const P = [[0, 0, 0], [5.2 * sx, 1.5, -0.4], [8.4 * sx, 0.6, -2.6], [6.8 * sx, 0.1, -3.4], [4.4 * sx, 0, -3.7], [1.8 * sx, -0.1, -2.9], [0.2 * sx, -0.15, -1.6]];
      w.fan(P, 0x6f62e6, true);
      w.fan([[0, 0.02, -0.2], [5.0 * sx, 1.45, -0.6], [6.4 * sx, 0.3, -2.9], [3.6 * sx, 0.05, -3.2], [1.4 * sx, 0, -2.2]], 0x9a8cff, true);
      w.cyl(0, 0, 0, 5.2 * sx, 1.5, -0.4, 0.22, 0.12, DARK, 0, 6);
      w.cyl(5.2 * sx, 1.5, -0.4, 8.4 * sx, 0.6, -2.6, 0.12, 0.05, DARK, 0, 5);
      for (const p of [P[3], P[4], P[5]]) w.cyl(5.2 * sx, 1.5, -0.4, p[0], p[1], p[2], 0.07, 0.04, DARK, 0, 4);
      w.cone(5.2 * sx, 1.75, -0.4, 0.1, 0.45, HORN, 0, 0, 0, -sx * 0.4, 4);
      const m = mesh(w, matD);
      g.add(m);
      root.add(g);
      return g;
    }
    const wingL = wing(1), wingR = wing(-1);
    return { root, body, head, wingL, wingR, belly: { x: 0, y: 1.95, z: 0.3 } };
  })();
  count(dragon.root);

  // =====================================================================================================
  // 2. THE STAR KRAKEN: a dome head in the pool + 8 tentacles (10 segments each, instanced) + 8 star tips
  // =====================================================================================================
  const kraken = (() => {
    const root = new THREE.Group(); root.name = "mg4Kraken";
    const PUR = 0x7a46c8, SPOT = 0xc7a4ff;
    const b = createBuilder(THREE);
    const dome = new THREE.SphereGeometry(1, 22, 16);
    // star speckles in the vertex colours
    b.add(dome, M(0, 1.2, 0, 0, 0, 0, 2.9, 3.4, 2.7), PUR);
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * TAU * 3.7, y = 0.15 + ((i * 0.37) % 1) * 0.8;
      const r = Math.sqrt(1 - y * y);
      b.sphere(Math.sin(a) * r * 2.92, 1.2 + y * 3.4, Math.cos(a) * r * 2.72, 0.2, 0.2, 0.08, i % 3 ? SPOT : 0xfff2a0, i % 3 ? 0 : 0.6, 6, 4, 0, a, 0);
    }
    for (const sx of [-1, 1]) {
      b.sphere(sx * 1.15, 2.1, 2.25, 0.78, 0.86, 0.5, 0xffffff, 0, 14, 10);
      b.sphere(sx * 1.08, 2.0, 2.65, 0.4, 0.5, 0.2, 0x15102a, 0, 10, 8);
      b.sphere(sx * 0.95, 2.25, 2.78, 0.12, 0.12, 0.06, 0xffffff, 0.5, 6, 4);
      b.cyl(sx * 0.5, 3.05, 2.2, sx * 1.75, 2.9, 2.0, 0.12, 0.1, 0x4c2a8a, 0, 6);  // brows
    }
    for (let i = 0; i < 5; i++) { const a = (i - 2) * 0.45; b.cone(Math.sin(a) * 1.4, 4.4 - Math.abs(i - 2) * 0.25, Math.cos(a) * 0.6 - 0.3, 0.3, 1.0, 0xffd06a, 0.6, -0.3, 0, -a * 0.6, 5); }
    const body = mesh(b);
    root.add(body);
    const SEGS = 10;
    const segGeo = new THREE.SphereGeometry(1, 10, 7);
    const segMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55 });
    const segs = new THREE.InstancedMesh(segGeo, segMat, 8 * SEGS);
    segs.name = "mg4Tentacles"; segs.frustumCulled = false; segs.castShadow = true;
    segs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const c = new THREE.Color();
    for (let i = 0; i < 8 * SEGS; i++) { const k = (i % SEGS) / (SEGS - 1); segs.setColorAt(i, c.set(PUR).lerp(c.clone().set(0xff8ad8), k * 0.8)); }
    root.add(segs);
    // the star tips: a fat 3D star each
    const star = (() => {
      const g = new THREE.OctahedronGeometry(1, 0);
      return g;
    })();
    const tipMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const tips = new THREE.InstancedMesh(star, tipMat, 8);
    tips.name = "mg4Tips"; tips.frustumCulled = false;
    tips.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < 8; i++) tips.setColorAt(i, c.set(0xffe680));
    root.add(tips);
    return { root, body, segs, tips, SEGS, PUR };
  })();
  count(kraken.root);

  // =====================================================================================================
  // 3. GORBO THE SPACE BEAST (~8 m tall biped): body + two legs with glowing toe gems
  // =====================================================================================================
  const gorbo = (() => {
    const root = new THREE.Group(); root.name = "mg4Gorbo";
    const FUR = 0x4fb08a, DARKF = 0x2f7a62, BELLY = 0xbff0c8, HORN = 0xf3e6c8;
    const b = createBuilder(THREE);
    b.sphere(0, 4.7, 0, 2.3, 2.5, 1.9, FUR, 0, 18, 14);
    b.sphere(0, 4.3, 0.95, 1.6, 1.8, 1.05, BELLY, 0, 14, 10);
    for (let i = 0; i < 14; i++) { const a = i * 2.4, y = 3.4 + (i * 0.53) % 2.8; b.sphere(Math.sin(a) * 2.1, y, Math.cos(a) * 1.65, 0.36, 0.36, 0.2, 0x6fd0a8, 0, 6, 4, 0, a, 0); } // spots
    // the head
    b.sphere(0, 7.4, 0.25, 1.65, 1.35, 1.45, FUR, 0, 16, 12);
    b.sphere(0, 7.6, 1.32, 0.78, 0.78, 0.4, 0xffffff, 0, 14, 10);       // the one big eye
    b.sphere(0, 7.6, 1.62, 0.42, 0.42, 0.18, 0xff5fd2, 0, 12, 8);
    b.sphere(0, 7.6, 1.76, 0.2, 0.2, 0.08, 0x120a1e, 0, 8, 6);
    b.sphere(0.18, 7.82, 1.78, 0.08, 0.08, 0.04, 0xffffff, 0, 6, 4);
    b.sphere(0, 6.75, 1.15, 0.95, 0.38, 0.4, 0x2a0f30, 0, 12, 8);       // the mouth
    for (let i = -2; i <= 2; i++) b.cone(i * 0.32, 6.95, 1.4, 0.13, 0.32, 0xffffff, 0, PI, 0, 0, 4);
    for (const sx of [-1, 1]) {
      b.cone(sx * 1.25, 8.6, 0.0, 0.32, 1.6, HORN, 0, -0.25, 0, -sx * 0.55, 6);
      b.cone(sx * 1.95, 9.35, -0.2, 0.18, 0.8, HORN, 0, -0.5, 0, -sx * 1.4, 5);
      // arms
      b.cyl(sx * 2.1, 5.9, 0.1, sx * 2.95, 3.4, 0.5, 0.62, 0.5, FUR, 0, 10);
      b.sphere(sx * 3.05, 2.85, 0.6, 0.8, 0.75, 0.8, DARKF, 0, 12, 8);
      for (let f = -1; f <= 1; f++) b.cone(sx * 3.05 + f * 0.3, 2.25, 1.15, 0.1, 0.3, HORN, 0, PI * 0.75, 0, 0, 4);
      // fur tufts on the shoulders
      for (let t = 0; t < 3; t++) b.cone(sx * (1.3 + t * 0.35), 6.9 - t * 0.15, -0.2 + t * 0.1, 0.25, 0.7, DARKF, 0, 0, 0, -sx * 0.5, 5);
    }
    const body = mesh(b);
    root.add(body);
    function leg(sx) {
      const g = new THREE.Group(); g.position.set(sx * 1.15, 3.1, 0);
      const l = createBuilder(THREE);
      l.cyl(0, 0, 0, 0, -2.3, 0.1, 0.85, 0.7, DARKF, 0, 12);
      l.sphere(0, -2.65, 0.35, 1.0, 0.5, 1.35, DARKF, 0, 14, 8);
      for (let t = -1; t <= 1; t++) {
        l.sphere(t * 0.52, -2.75, 1.45, 0.3, 0.26, 0.34, DARKF, 0, 8, 6);
        l.add(new THREE.OctahedronGeometry(0.3, 0), M(t * 0.52, -2.55, 1.62, 0, PI / 4, 0, 0.8, 1.2, 0.8), t === 0 ? 0x7ff4ff : 0xff7ae8, 1); // toe gems
      }
      g.add(mesh(l));
      root.add(g);
      return g;
    }
    const legL = leg(1), legR = leg(-1);
    return { root, body, legL, legR };
  })();
  count(gorbo.root);

  // =====================================================================================================
  // 4. THE SKY KING (a god; ~5.5 m, floats on his own little cloud). root at the cloud's bottom
  // =====================================================================================================
  const king = (() => {
    const root = new THREE.Group(); root.name = "mg4SkyKing";
    const ROBE = 0xdfe9ff, TRIM = 0xffd24a, SKIN = 0xf2c9a0, BEARD = 0xffffff;
    const b = createBuilder(THREE);
    for (let j = 0; j < 7; j++) { const a = (j / 7) * TAU; b.sphere(j ? Math.sin(a) * 1.3 : 0, 0.45, j ? Math.cos(a) * 1.3 : 0, j ? 0.95 : 1.25, 0.6, j ? 0.95 : 1.25, 0xf4f0ff, 0, 10, 8); }
    b.add(new THREE.CylinderGeometry(0.75, 1.55, 3.0, 18, 1), M(0, 2.3, 0), ROBE);
    b.torus(0, 0.85, 0, 1.52, 0.09, TRIM, 0, PI / 2, 0, 0, 6, 32);
    b.box(0, 2.3, 1.05, 0.28, 2.7, 0.1, TRIM, 0, 0.27, 0, 0);
    b.sphere(0, 3.85, 0, 0.95, 0.75, 0.8, 0x3c5ad8, 0, 14, 10);            // the cape collar
    b.sphere(0, 4.55, 0.05, 0.62, 0.68, 0.6, SKIN, 0, 14, 10);
    b.cone(0, 3.85, 0.42, 0.55, 1.6, BEARD, 0, PI + 0.25, 0, 0, 10);       // the beard
    b.sphere(0, 4.4, 0.52, 0.45, 0.2, 0.2, BEARD, 0, 10, 6);               // the moustache
    for (const sx of [-1, 1]) {
      b.sphere(sx * 0.22, 4.68, 0.55, 0.08, 0.1, 0.05, 0x1a1a2a, 0, 6, 4);
      b.box(sx * 0.27, 4.84, 0.52, 0.32, 0.08, 0.1, BEARD, 0, 0, 0, sx * -0.3);
      // sleeves + hands
      b.cyl(sx * 0.75, 3.7, 0, sx * 1.7, 3.0, 0.55, 0.34, 0.28, ROBE, 0, 8);
      b.sphere(sx * 1.78, 2.95, 0.62, 0.22, 0.22, 0.22, SKIN, 0, 8, 6);
    }
    // the staff with a lightning bolt
    b.cyl(-1.8, 0.8, 0.65, -1.8, 4.6, 0.65, 0.08, 0.08, TRIM, 0, 6);
    b.fan([[-1.8, 5.5, 0.65], [-1.55, 4.95, 0.65], [-1.72, 4.95, 0.65], [-1.5, 4.55, 0.65], [-2.05, 5.1, 0.65], [-1.88, 5.1, 0.65], [-2.1, 5.5, 0.65]], 0xfff35a, true, 1);
    // the crown (sparks = glow)
    b.add(new THREE.CylinderGeometry(0.55, 0.5, 0.32, 14, 1, true), M(0, 5.15, 0.02), TRIM, 0.3);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; b.cone(Math.sin(a) * 0.52, 5.5, Math.cos(a) * 0.52 + 0.02, 0.12, 0.45, TRIM, 0.3, 0, 0, 0, 4); b.sphere(Math.sin(a) * 0.52, 5.78, Math.cos(a) * 0.52 + 0.02, 0.09, 0.09, 0.09, 0x9ff6ff, 1, 6, 4); }
    const body = mesh(b);
    root.add(body);
    return { root, body, crownY: 5.5 };
  })();
  count(king.root);

  // =====================================================================================================
  // 5. THE TIME GODDESS (a god; ~6 m) + her hourglass (flips) + the slow-time bubbles
  // =====================================================================================================
  const goddess = (() => {
    const root = new THREE.Group(); root.name = "mg4Goddess";
    const GOWN = 0xb9a2ff, GOLD = 0xffd36a, SKIN = 0xf6d8c8, HAIR = 0xeef0ff;
    const b = createBuilder(THREE);
    b.add(new THREE.CylinderGeometry(0.55, 1.9, 3.6, 22, 1), M(0, 1.8, 0), GOWN);
    for (let i = 0; i < 3; i++) b.torus(0, 0.35 + i * 1.05, 0, 1.75 - i * 0.37, 0.07, GOLD, 0, PI / 2, 0, 0, 6, 32);
    b.sphere(0, 3.9, 0, 0.7, 0.55, 0.55, GOWN, 0, 12, 10);
    b.sphere(0, 4.65, 0.05, 0.52, 0.6, 0.52, SKIN, 0, 14, 10);
    b.sphere(0, 4.95, -0.25, 0.62, 0.55, 0.55, HAIR, 0, 12, 10);
    b.sphere(0, 5.35, -0.45, 0.38, 0.38, 0.38, HAIR, 0, 10, 8);       // the bun
    for (const sx of [-1, 1]) {
      b.box(sx * 0.2, 4.7, 0.5, 0.2, 0.05, 0.05, 0x3a2a5a, 0, 0, 0, sx * 0.25);   // calm closed eyes
      b.sphere(sx * 0.3, 4.48, 0.46, 0.09, 0.05, 0.03, 0xffa0b8, 0, 6, 4);
      // arms raised to the hourglass
      b.cyl(sx * 0.6, 4.0, 0, sx * 0.85, 5.6, 0.25, 0.2, 0.15, GOWN, 0, 8);
      b.sphere(sx * 0.86, 5.75, 0.28, 0.17, 0.17, 0.17, SKIN, 0, 8, 6);
    }
    // the clock halo behind her head
    b.torus(0, 4.8, -0.75, 1.35, 0.07, GOLD, 0.25, 0, 0, 0, 6, 40);
    for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; b.box(Math.sin(a) * 1.35, 4.8 + Math.cos(a) * 1.35, -0.75, 0.12, i % 3 ? 0.18 : 0.34, 0.08, GOLD, 0.25, 0, 0, -a); }
    b.box(0, 5.25, -0.74, 0.08, 0.9, 0.06, 0x3a2a5a, 0, 0, 0, 0);
    b.box(0.3, 4.8, -0.74, 0.62, 0.08, 0.06, 0x3a2a5a, 0, 0, 0, 0);
    const body = mesh(b);
    root.add(body);
    // the hourglass (pivot at its waist, above her hands)
    const glass = new THREE.Group(); glass.position.set(0, 6.55, 0.3);
    const g = createBuilder(THREE);
    g.add(new THREE.CylinderGeometry(0.62, 0.08, 0.95, 14, 1), M(0, 0.5, 0), 0xcfe8ff, 0.35);
    g.add(new THREE.CylinderGeometry(0.08, 0.62, 0.95, 14, 1), M(0, -0.5, 0), 0xcfe8ff, 0.35);
    g.add(new THREE.CylinderGeometry(0.5, 0.06, 0.55, 12, 1), M(0, 0.4, 0), 0xffc640, 1);   // the sand (glows)
    g.add(new THREE.CylinderGeometry(0.06, 0.4, 0.3, 12, 1), M(0, -0.82, 0), 0xffc640, 1);
    for (const y of [-1.02, 1.02]) g.add(new THREE.CylinderGeometry(0.82, 0.82, 0.12, 18, 1), M(0, y, 0), GOLD);
    for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU; g.cyl(Math.sin(a) * 0.72, -1.0, Math.cos(a) * 0.72, Math.sin(a) * 0.72, 1.0, Math.cos(a) * 0.72, 0.05, 0.05, GOLD, 0, 6); }
    glass.add(mesh(g));
    root.add(glass);
    // slow-time bubbles: a fresnel sphere with clock marks, additive (one instanced mesh, 6)
    const bubMat = new THREE.ShaderMaterial({
      uniforms: { uTime: U.uTime },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: "varying vec3 vN; varying vec3 vV; varying vec3 vL; void main(){ vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix * instanceMatrix) * normal); vV = normalize(cameraPosition - w.xyz); vL = position; gl_Position = projectionMatrix * viewMatrix * w; }",
      fragmentShader: [
        "uniform float uTime; varying vec3 vN; varying vec3 vV; varying vec3 vL;",
        "void main(){ float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2);",
        "  float a = atan(vL.x, vL.z); float tick = smoothstep(0.92, 1.0, cos(a * 12.0)) * smoothstep(0.25, 0.0, abs(vL.y));",
        "  float hand = smoothstep(0.06, 0.0, abs(sin(a - uTime * 0.8))) * step(0.0, cos(a - uTime * 0.8)) * smoothstep(0.5, 0.0, abs(vL.y));",
        "  vec3 c = vec3(0.45, 0.55, 1.0) * (0.12 + f * 0.9) + vec3(1.0, 0.85, 0.5) * (tick * 0.8 + hand * 0.6);",
        "  gl_FragColor = vec4(c, 1.0); }",
      ].join("\n"),
    });
    const bubbles = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 24, 16), bubMat, 6);
    bubbles.name = "mg4Bubbles"; bubbles.frustumCulled = false; bubbles.renderOrder = 5;
    bubbles.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    bubbles.count = 0;
    return { root, body, glass, bubbles };
  })();
  count(goddess.root);

  // =====================================================================================================
  // the signature items (crowd-platypus units: feet at 0, +z forward, head at ~(0, 0.2, 0.26))
  // =====================================================================================================
  const items = [];
  {
    // 0 dragon wings (on the back)
    const b = createBuilder(THREE);
    for (const sx of [-1, 1]) {
      b.fan([[sx * 0.06, 0.22, -0.02], [sx * 0.34, 0.42, -0.08], [sx * 0.46, 0.3, -0.22], [sx * 0.34, 0.22, -0.26], [sx * 0.16, 0.2, -0.2]], 0x6f62e6, true);
      b.cyl(sx * 0.06, 0.22, -0.02, sx * 0.34, 0.42, -0.08, 0.016, 0.01, 0x283f8a, 0, 5);
    }
    items.push(b.build());
  }
  {
    // 1 star-tentacle crown
    const b = createBuilder(THREE);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; b.cyl(Math.sin(a) * 0.05, 0.2, 0.24 + Math.cos(a) * 0.05, Math.sin(a) * 0.09, 0.3, 0.24 + Math.cos(a) * 0.09, 0.022, 0.01, 0x7a46c8, 0, 5); b.add(new THREE.OctahedronGeometry(0.022, 0), M(Math.sin(a) * 0.09, 0.31, 0.24 + Math.cos(a) * 0.09), 0xffe680, 1); }
    b.torus(0, 0.2, 0.24, 0.055, 0.014, 0x7a46c8, 0, PI / 2, 0, 0, 5, 12);
    items.push(b.build());
  }
  {
    // 2 gem toes
    const b = createBuilder(THREE);
    for (const [x, z] of [[-0.12, 0.13], [0.12, 0.13], [-0.13, -0.12], [0.13, -0.12]]) for (let t = -1; t <= 1; t++) b.add(new THREE.OctahedronGeometry(0.018, 0), M(x + t * 0.022, 0.02, z + 0.04), t === 0 ? 0x7ff4ff : 0xff7ae8, 1);
    items.push(b.build());
  }
  {
    // 3 the Sky King's crown
    const b = createBuilder(THREE);
    b.add(new THREE.CylinderGeometry(0.07, 0.065, 0.045, 12, 1, true), M(0, 0.225, 0.23), 0xffd24a, 0.3);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; b.cone(Math.sin(a) * 0.068, 0.27, 0.23 + Math.cos(a) * 0.068, 0.018, 0.06, 0xffd24a, 0.3, 0, 0, 0, 4); b.sphere(Math.sin(a) * 0.068, 0.305, 0.23 + Math.cos(a) * 0.068, 0.012, 0.012, 0.012, 0x9ff6ff, 1, 5, 4); }
    items.push(b.build());
  }
  {
    // 4 the hourglass (on the back)
    const b = createBuilder(THREE);
    b.add(new THREE.CylinderGeometry(0.07, 0.01, 0.1, 10, 1), M(0, 0.38, -0.06), 0xcfe8ff, 0.35);
    b.add(new THREE.CylinderGeometry(0.01, 0.07, 0.1, 10, 1), M(0, 0.28, -0.06), 0xcfe8ff, 0.35);
    b.add(new THREE.CylinderGeometry(0.05, 0.008, 0.06, 8, 1), M(0, 0.37, -0.06), 0xffc640, 1);
    for (const y of [0.225, 0.435]) b.add(new THREE.CylinderGeometry(0.09, 0.09, 0.018, 12, 1), M(0, y, -0.06), 0xffd36a);
    items.push(b.build());
  }
  const itemMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.1, side: THREE.DoubleSide, emissive: 0x332200 });
  const itemMeshes = items.map((g, k) => { const m = new THREE.Mesh(g, itemMat); m.name = "mg4Item" + k; m.castShadow = true; m.visible = false; return m; });

  // =====================================================================================================
  // the weak-spot glow (an additive sprite) + the "BURST here" ring
  // =====================================================================================================
  const glowTex = (() => {
    if (typeof document === "undefined") return null;
    const cv = document.createElement("canvas"); cv.width = cv.height = 128;
    const g = cv.getContext("2d");
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.25, "rgba(255,240,170,0.85)"); gr.addColorStop(0.6, "rgba(255,170,230,0.25)"); gr.addColorStop(1, "rgba(255,150,220,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    // a star sparkle
    g.fillStyle = "rgba(255,255,255,0.9)";
    g.beginPath(); for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU, r = i % 2 ? 9 : 60; g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); } g.closePath(); g.fill();
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffffff, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, fog: false }));
  halo.name = "mg4Halo"; halo.visible = false; halo.renderOrder = 20;
  const spark = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 48).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color: 0xff9ef0, transparent: true, opacity: 0.8, depthWrite: false, fog: false, side: THREE.DoubleSide }));
  spark.name = "mg4BurstRing"; spark.visible = false; spark.renderOrder = 4;

  return { U, mat, dragon, kraken, gorbo, king, goddess, items: itemMeshes, halo, spark, get tris() { return tris; } };
}
