// arena-world.js - THE ARENA's map: THE PILLOW PIT (ARENA.md A6 "World", Part B1). createArenaWorld(ctx) -> world
// (shared key "arenaWorld"). Owner: GAMEPLAY.
//
// A round island of the levels' own white cushions (an own createCushionField that follows the player, its far rings
// continued by a flat painted quilt to the horizon), playable radius 40 m inside a ring fence of 48 giant puffy pastel
// pillows; a late-afternoon sky (peach horizon -> soft blue). Fixed places (never deletable, `PROTECT`):
//   N      the BOSS THRONE (0, 30): a three-step cushion dais, a velvet armchair-cushion with gold piping, a giant gold
//          crown arch over it with a banner that shows the current boss (setBossName: one canvas redraw per change)
//   centre the SPLASH POOL r 7: the cushions there sink into shallow water (fx.createWater), a little fountain spout
//   r 18   six SPAWN PADS every 60 deg from 30 deg (angles from +Z toward +X): soft glowing blue round cushions, SAFE
//   S      the TRAINING CORNER (0, -30): three straw dummies on springs (actors.createDummy) + "PRACTICE MOVES HERE"
// Build pieces (arena-pieces.js, BUILD) plug in with world.setPieces(pieces): heightAt = max(cushions, pieces), their
// colliders join world.colliders, carryAt delegates to the movers.
//
// Budget (fixed world, measured by tools/arena-harness.html): <= 14 draw calls, <= 35k triangles without the dummies
// (the dummies are 3 x createDummy, reported apart in world.stats()).
//
// API (A6 + extras)
//   group, heightAt(x, z), waterAt(x, z), colliders, confine(o, r), camBounds, env, fallOff, maxStep, killY, onFall()
//   carryAt(x, z, out), onFootstep / onJump / onLand, update(dt, time, focusX, focusZ)
//   spawnPads [{ x, z, yaw }], padAt(x, z, margin = 0) -> index | -1, farthestPad(x, z) -> pad, nearestPad(x, z)
//   throne { x, z, seat: { x, y, z, yaw }, r }, pool { x, z, r, surfaceY, water }, inPool(x, z)
//   dummies [{ x, z, yaw, dummy, r }], training { x, z }
//   setBossName(name | ""), setPieces(pieces | null), fallHandler (set by the level: called by onFall)
//   PROTECT (= ARENA_LAYOUT.protect), stats() -> { calls, tris, dummyCalls, dummyTris }, reset(), warm()
import { createCushionField } from "./cushions.js";
import { createDummy } from "./actors.js";
import { createMerger, mulberry, skyDome } from "./kit3.js";

const PI = Math.PI, TAU = PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

// ---------------------------------------------------------------- the layout (pure data: BUILD reads it too)
const PAD_R = 3, PAD_RING = 18, POOL_R = 7, THRONE_Z = 30, TRAIN_Z = -30, PLAY_R = 40, FENCE_R = 41.6;
const PADS = [];
for (let i = 0; i < 6; i++) {
  const a = (30 + 60 * i) * PI / 180;
  const x = +(Math.sin(a) * PAD_RING).toFixed(3), z = +(Math.cos(a) * PAD_RING).toFixed(3);
  PADS.push({ x, z, yaw: Math.atan2(-x, -z) }); // facing the centre
}
const DUMMIES = [{ x: -2.4, z: TRAIN_Z + 0.6 }, { x: 0, z: TRAIN_Z - 0.4 }, { x: 2.4, z: TRAIN_Z + 0.6 }];
export const ARENA_LAYOUT = {
  playR: PLAY_R, fenceR: FENCE_R, padR: PAD_R, padRing: PAD_RING, poolR: POOL_R,
  pads: PADS, throne: { x: 0, z: THRONE_Z, r: 4 }, pool: { x: 0, z: 0, r: POOL_R }, training: { x: 0, z: TRAIN_Z },
  dummies: DUMMIES,
  // protected zones (A11.5): never placeable / deletable. kind "pad" also has the 6 m no-hazard band (spawnBand)
  protect: [
    ...PADS.map((p, i) => ({ kind: "pad", i, x: p.x, z: p.z, r: PAD_R })),
    { kind: "pool", x: 0, z: 0, r: 8 },
    { kind: "throne", x: 0, z: THRONE_Z, r: 4 },
    ...DUMMIES.map((d, i) => ({ kind: "training", i, x: d.x, z: d.z, r: 3 })),
  ],
  spawnBand: 6,
};

export function createArenaWorld(ctx) {
  const THREE = ctx.THREE;
  const group = new THREE.Group(); group.name = "arenaWorld";
  const R = mulberry(0xa7e4a);
  const rr = (a, b) => a + (b - a) * R();
  const U = { uTime: { value: 0 } };
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v3 = new THREE.Vector3(), sc = new THREE.Vector3();
  function sfx(name, a, b, c) { const o = ctx.audio, fn = o && o[name]; return typeof fn === "function" ? fn.call(o, a, b, c) : undefined; }
  function vfx(name, a, b, c, d, f) { const o = ctx.fx, fn = o && o[name]; return typeof fn === "function" ? fn.call(o, a, b, c, d, f) : undefined; }

  // ---------------------------------------------------------------- the cushions (4 calls), the pool sink
  const cushions = createCushionField(THREE, { renderer: ctx.renderer, gridSize: 11 });
  const S = cushions.SPACING;
  cushions.material.color.set(0xfbf6ef);
  const SINK = 0.8;
  const uArena = { value: new THREE.Vector4(0, 0, POOL_R, SINK) }; // xy: the field's inner offset, z: pool r, w: sink
  {
    const base = cushions.material.onBeforeCompile;
    cushions.material.onBeforeCompile = (sh) => {
      base(sh);
      sh.uniforms.uArena = uArena;
      sh.vertexShader = sh.vertexShader
        .replace("uniform vec4 uSq;", "uniform vec4 uSq;\nuniform vec4 uArena;")
        .replace("transformed.y -= sqD * aFT.x * aFT.y;", `transformed.y -= sqD * aFT.x * aFT.y;
#ifdef USE_INSTANCING
{ vec2 icW = instanceMatrix[3].xz + uArena.xy;
  vec2 icC = floor(icW / ${S.toFixed(4)} + 0.5) * ${S.toFixed(4)};
  transformed.y -= uArena.w * step(length(icC), uArena.z) * (0.5 + 0.5 * step(length(icC), 5.0)) / max(instanceMatrix[1].y, 0.5); // rim cells half: two steps
}
#endif`);
    };
    cushions.material.customProgramCacheKey = () => "arena-cushion-1";
  }
  // (budget) the field's full-detail centre tier (3.9k tris a cushion) is drawn with the middle tier's mesh, and the
  // middle tier with the far tier's: the tufts are painted in the texture. Each tier keeps its own squish attribute.
  const lodGeos = [];
  const cmesh = [0, 1, 2].map((t) => cushions.group.getObjectByName("cushions-lod" + t));
  const cgeo = cmesh.map((m) => (m ? m.geometry : null));
  function remap(dst, gs) {
    if (!dst || !gs || !dst.geometry.attributes.aSquish) return;
    const g = new THREE.BufferGeometry();
    g.setIndex(gs.index);
    for (const k in gs.attributes) if (k !== "aSquish") g.setAttribute(k, gs.attributes[k]);
    g.setAttribute("aSquish", dst.geometry.attributes.aSquish);
    g.userData = Object.assign({}, gs.userData);
    dst.geometry = g; lodGeos.push(g);
  }
  remap(cmesh[0], cgeo[1]);
  remap(cmesh[1], cgeo[2]);
  const inner = cmesh[0] ? cmesh[0].parent : null;
  const gapFloor = cushions.group.getObjectByName("cushionGapFloor");
  // the painted quilt continues the field, so no fade-to-white rim; the gap floor sits under the pool bed (warm, not blue-grey)
  if (cushions.setFade) cushions.setFade(1000, 1001);
  if (gapFloor) { gapFloor.position.y = -1.2; if (gapFloor.material && gapFloor.material.color) gapFloor.material.color.set(0x9a8c7e); }
  group.add(cushions.group);

  // ---------------------------------------------------------------- the far quilt: the cushions continue to the fog (1 call)
  const FOG_COL = 0xf7e3d3;
  const quiltTex = (() => {
    if (typeof document === "undefined") return null;
    const cv = document.createElement("canvas"); cv.width = cv.height = 128;
    const g = cv.getContext("2d");
    g.fillStyle = "#9d968e"; g.fillRect(0, 0, 128, 128);
    const rg = g.createRadialGradient(64, 58, 6, 64, 64, 70);
    rg.addColorStop(0, "#fffdf8"); rg.addColorStop(0.55, "#f3eee6"); rg.addColorStop(0.85, "#ddd6cc"); rg.addColorStop(1, "#bdb5aa");
    g.fillStyle = rg;
    const rr0 = 14; g.beginPath();
    g.moveTo(4 + rr0, 4); g.lineTo(124 - rr0, 4); g.quadraticCurveTo(124, 4, 124, 4 + rr0); g.lineTo(124, 124 - rr0);
    g.quadraticCurveTo(124, 124, 124 - rr0, 124); g.lineTo(4 + rr0, 124); g.quadraticCurveTo(4, 124, 4, 124 - rr0);
    g.lineTo(4, 4 + rr0); g.quadraticCurveTo(4, 4, 4 + rr0, 4); g.fill();
    g.fillStyle = "rgba(150,140,130,0.45)";
    for (const [x, y] of [[64, 64], [36, 36], [92, 36], [36, 92], [92, 92]]) { g.beginPath(); g.arc(x, y, 3, 0, TAU); g.fill(); }
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return t;
  })();
  const QN = 81, QW = QN * S;
  if (quiltTex) quiltTex.repeat.set(QN, QN);
  const uQuilt = { value: new THREE.Vector3(0, 0, 0) }; // the field's base (its inner offset) xz
  const SS = S.toFixed(4);
  const quiltMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: quiltTex, roughness: 1, metalness: 0 });
  quiltMat.color.setRGB(1.1, 1.08, 1.06); // the painted quilt a touch brighter: it meets the sheen of the real cushions
  quiltMat.onBeforeCompile = (sh) => {
    sh.uniforms.uQuilt = uQuilt;
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vQW;")
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvQW = (modelMatrix * vec4(transformed, 1.0)).xz;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform vec3 uQuilt; varying vec2 vQW;")
      .replace("void main() {", `void main() {
  { // cell-exact: the quilt stops where the real cushions (11 x 11 cells round the field base) and the sunk pool cells are
    vec2 k = floor(vQW / ${SS} + 0.5), c = floor(uQuilt.xy / ${SS} + 0.5);
    if (max(abs(k.x - c.x), abs(k.y - c.y)) < 5.5 || length(k) * ${SS} <= ${(POOL_R + 0.01).toFixed(2)}) discard;
  }`);
  };
  quiltMat.customProgramCacheKey = () => "arena-quilt-2";
  const quilt = new THREE.Mesh(new THREE.PlaneGeometry(QW, QW).rotateX(-PI / 2), quiltMat);
  quilt.position.y = -0.16; quilt.name = "arenaQuilt"; quilt.receiveShadow = true; quilt.renderOrder = -2;
  group.add(quilt);

  // ---------------------------------------------------------------- sky (1 call)
  const sky = skyDome(THREE, { top: 0x8fc4f4, horizon: 0xffd9b3, bottom: 0xf7e3d3, glowCol: 0xffc48a, glowDir: [-0.5, 0.25, 0.83], glowK: 0.9, clouds: 0.35, cloudCol: 0xfff1e6, uTime: U.uTime });
  group.add(sky.mesh);

  // ---------------------------------------------------------------- shared helpers: lathes, the merged meshes
  const stdMat = (o) => new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.85, metalness: 0, vertexColors: true }, o));
  function lathe(profile, seg) {
    // profiles are written top-centre -> outside -> down; LatheGeometry faces outward for bottom -> top, so reverse
    const pts = profile.map(([r, y]) => new THREE.Vector2(Math.max(0.0001, r), y)).reverse();
    return new THREE.LatheGeometry(pts, seg || 32);
  }
  // a round cushion "puff" profile: radius R, crown height h, rim y0, n samples
  function puffProfile(Rr, h, y0, n) {
    const out = [[0, y0 + h]];
    for (let i = 1; i <= n; i++) { const t = i / n, r = Rr * t; out.push([r, y0 + h * Math.pow(1 - Math.pow(t, 4), 0.55)]); }
    out.push([Rr * 1.01, y0 - 0.06]); out.push([Rr * 0.97, y0 - 0.45]);
    return out;
  }

  // ---------------------------------------------------------------- spawn pads: 6 soft blue round cushions + glow rings (2 calls)
  const PAD_TOP = 0.55, PAD_RIM = 0.36; // above the cushion tops (~0.3) so the blue pad reads as its own place
  const padGeo = lathe(puffProfile(PAD_R, PAD_TOP - PAD_RIM, PAD_RIM, 6), 20);
  {
    const p = padGeo.attributes.position, col = new Float32Array(p.count * 3), c0 = new THREE.Color(0xa6dcff), c1 = new THREE.Color(0x6cb6f0), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) { const r = Math.hypot(p.getX(i), p.getZ(i)) / PAD_R; c.copy(c0).lerp(c1, smooth((r - 0.6) / 0.4)); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
    padGeo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  }
  const uPad = { value: 0 };
  const padMat = stdMat({ roughness: 0.75, emissive: 0x2a7fd0, emissiveIntensity: 0.25 });
  padMat.onBeforeCompile = (sh) => {
    sh.uniforms.uPad = uPad;
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uPad;")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance *= 0.7 + 0.6 * uPad;");
  };
  padMat.customProgramCacheKey = () => "arena-pad-1";
  const pads = new THREE.InstancedMesh(padGeo, padMat, 6);
  pads.name = "arenaPads"; pads.receiveShadow = true;
  PADS.forEach((p, i) => { m4.makeTranslation(p.x, 0, p.z); pads.setMatrixAt(i, m4); });
  group.add(pads);
  const ringMat = new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }",
    fragmentShader: `uniform float uTime; varying vec2 vUv;
      void main(){ float r = length(vUv);
        float rim = 1.0 - smoothstep(0.0, 0.05, abs(r - 0.93));
        float wave = 1.0 - smoothstep(0.0, 0.06, abs(r - fract(uTime * 0.35) * 0.95));
        float a = rim * (0.55 + 0.25 * sin(uTime * 2.2)) + wave * 0.35 * (1.0 - r) * step(r, 0.95);
        gl_FragColor = vec4(vec3(0.45, 0.78, 1.0) * a, 1.0); }`,
  });
  const padRings = new THREE.InstancedMesh(new THREE.PlaneGeometry(PAD_R * 2.08, PAD_R * 2.08).rotateX(-PI / 2), ringMat, 6);
  padRings.name = "arenaPadRings"; padRings.renderOrder = 3; padRings.frustumCulled = false;
  PADS.forEach((p, i) => { m4.makeTranslation(p.x, PAD_TOP + 0.03, p.z); padRings.setMatrixAt(i, m4); });
  group.add(padRings);
  function padTopAt(d) { // d = distance from a pad centre
    if (d >= PAD_R) return -1000;
    const t = d / PAD_R;
    return PAD_RIM + (PAD_TOP - PAD_RIM) * Math.pow(1 - Math.pow(t, 4), 0.55);
  }

  // ---------------------------------------------------------------- the throne (dais + chair share ONE call with the fountain and
  // the sign post: one merger, built after the Training Corner), the gold arch, the banner
  const STEP_R = [4.2, 3.35, 2.5], STEP_H = [0.4, 0.8, 1.2];
  const SEAT = { x: 0, y: STEP_H[2] + 0.42, z: THRONE_Z + 0.55, yaw: PI }; // the chair faces the centre (-Z)
  const throneG = new THREE.Group(); throneG.name = "arenaThrone"; throneG.position.set(0, 0, THRONE_Z);
  group.add(throneG);
  const staticM = createMerger(THREE); // world-space parts (the throne group sits at z THRONE_Z)
  {
    const M = staticM, T = (x, y, z, rx) => mat4(x, y, z + THRONE_Z, rx);
    for (let i = 0; i < 3; i++) { // three stacked cushion discs with piping
      const r = STEP_R[i], top = STEP_H[i], bot = i ? STEP_H[i - 1] - 0.05 : -0.4;
      const g = lathe([[0, top + 0.06], [r * 0.5, top + 0.05], [r * 0.85, top + 0.02], [r * 0.98, top - 0.04], [r, top - 0.1], [r * 0.99, bot]], 24);
      M.add(g, T(0, 0, 0), i === 2 ? 0xfff6ea : 0xf6efe6);
      const pipe = new THREE.TorusGeometry(r - 0.02, 0.035, 3, 24).rotateX(PI / 2).translate(0, top - 0.08, 0);
      M.add(pipe, T(0, 0, 0), 0xe2b64a);
    }
    // the chair: a velvet armchair-cushion (seat, back, two arms) with gold piping, facing -Z
    const vel = 0x7a1fa2, velD = 0x5c1480, gold = 0xe7b93e;
    const box = (w, h, d, x, y, z, col, rx) => { const g = new THREE.BoxGeometry(w, h, d, 3, 2, 3); rounded(g, 0.6); M.add(g, T(x, y, z, rx || 0), col); };
    const top = STEP_H[2];
    box(1.5, 0.42, 1.25, 0, top + 0.21, 0.55, vel);            // seat
    box(1.55, 1.5, 0.42, 0, top + 0.85, 1.25, velD, -0.12);     // back
    box(0.32, 0.72, 1.3, -0.84, top + 0.36, 0.6, velD);         // arms
    box(0.32, 0.72, 1.3, 0.84, top + 0.36, 0.6, velD);
    for (const x of [-0.84, 0.84]) M.add(new THREE.CylinderGeometry(0.04, 0.04, 1.3, 6).rotateX(PI / 2), T(x, top + 0.74, 0.6), gold);
    M.add(new THREE.CylinderGeometry(0.045, 0.045, 1.56, 6).rotateZ(PI / 2), T(0, top + 1.62, 1.33), gold);
    M.add(new THREE.SphereGeometry(0.12, 10, 8), T(0, top + 1.72, 1.33), gold);
  }
  function rounded(g, k) { // puff a subdivided box toward a rounded cushion
    const p = g.attributes.position; g.computeBoundingBox(); const bb = g.boundingBox, c = new THREE.Vector3(), h = new THREE.Vector3();
    bb.getCenter(c); bb.getSize(h).multiplyScalar(0.5);
    for (let i = 0; i < p.count; i++) {
      const x = (p.getX(i) - c.x) / h.x, y = (p.getY(i) - c.y) / h.y, z = (p.getZ(i) - c.z) / h.z;
      const s = 1 - k * 0.18 * (x * x * y * y + y * y * z * z + x * x * z * z);
      p.setXYZ(i, c.x + x * h.x * s, c.y + y * h.y * s, c.z + z * h.z * s);
    }
    g.computeVertexNormals();
  }
  function mat4(x, y, z, rx, ry, rz) { return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0)), new THREE.Vector3(1, 1, 1)); }
  // the gold crown arch: two pillars, a half ring, five crown points with ball tips, gems
  const ARCH_W = 3.1, ARCH_H = 4.2;
  {
    const M = createMerger(THREE);
    const gold = 0xf2c443, goldD = 0xc99a2a;
    for (const x of [-ARCH_W, ARCH_W]) {
      M.add(new THREE.CylinderGeometry(0.2, 0.26, ARCH_H, 8), mat4(x, STEP_H[2] + ARCH_H / 2 - 0.6, 0.9), gold);
      M.add(new THREE.CylinderGeometry(0.34, 0.34, 0.22, 8), mat4(x, STEP_H[2] - 0.5, 0.9), goldD);
      M.add(new THREE.SphereGeometry(0.3, 8, 6), mat4(x, STEP_H[2] + ARCH_H - 0.55, 0.9), goldD);
    }
    const ring = new THREE.TorusGeometry(ARCH_W, 0.17, 6, 22, PI).translate(0, STEP_H[2] + ARCH_H - 0.6, 0.9);
    M.add(ring, null, gold);
    for (let i = 0; i < 5; i++) {
      const a = PI * (0.12 + 0.19 * i), x = Math.cos(a) * ARCH_W, y = STEP_H[2] + ARCH_H - 0.6 + Math.sin(a) * ARCH_W;
      const g = new THREE.ConeGeometry(0.22, 0.85, 8).translate(0, 0.42, 0);
      M.add(g, mat4(x, y, 0.9, 0, 0, a - PI / 2), gold);
      M.add(new THREE.SphereGeometry(0.13, 8, 6), mat4(x + Math.cos(a) * 0.9, y + Math.sin(a) * 0.9, 0.9), 0xfff0a0);
      M.add(new THREE.OctahedronGeometry(0.16), mat4(x * 0.96, y - 0.02, 0.73), [0xff2d55, 0x2d7dff, 0x2ddf6a, 0xb44dff, 0xe8fbff][i]);
    }
    const arch = new THREE.Mesh(M.build(), stdMat({ roughness: 0.35, metalness: 0.55, emissive: 0x3a2400, emissiveIntensity: 0.35 }));
    arch.castShadow = true; arch.name = "throneArch";
    throneG.add(arch);
  }
  // the banner under the arch top (1 call; one canvas redraw per boss change)
  const bannerCv = typeof document !== "undefined" ? document.createElement("canvas") : null;
  if (bannerCv) { bannerCv.width = 512; bannerCv.height = 128; }
  const bannerTex = bannerCv ? new THREE.CanvasTexture(bannerCv) : null;
  if (bannerTex) { bannerTex.colorSpace = THREE.SRGBColorSpace; bannerTex.anisotropy = 4; }
  const banner = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.9), new THREE.MeshStandardMaterial({ map: bannerTex, roughness: 0.9, side: THREE.DoubleSide, emissive: 0x220a2c, emissiveIntensity: 0.4, emissiveMap: bannerTex }));
  banner.position.set(0, STEP_H[2] + ARCH_H - 1.0, 0.86); banner.rotation.y = PI; banner.name = "throneBanner";
  throneG.add(banner);
  let bossName = null;
  function drawBanner(name) {
    if (!bannerCv) return;
    const g = bannerCv.getContext("2d");
    const gr = g.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, "#8e2bbd"); gr.addColorStop(1, "#5a1381");
    g.fillStyle = gr; g.fillRect(0, 0, 512, 128);
    g.strokeStyle = "#f2c443"; g.lineWidth = 8; g.strokeRect(6, 6, 500, 116);
    g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#ffe48a";
    g.font = "bold 26px Arial Rounded MT Bold, Arial, sans-serif";
    g.fillText("\u{1F451} ARENA BOSS \u{1F451}", 256, 30);
    let fs = 54; const label = (name || "").toUpperCase() || "THE ARENA";
    g.font = "bold " + fs + "px Arial Rounded MT Bold, Arial, sans-serif";
    while (fs > 22 && g.measureText(label).width > 470) { fs -= 4; g.font = "bold " + fs + "px Arial Rounded MT Bold, Arial, sans-serif"; }
    g.lineWidth = 6; g.strokeStyle = "#3a0a52"; g.strokeText(label, 256, 82);
    g.fillStyle = "#ffffff"; g.fillText(label, 256, 82);
    bannerTex.needsUpdate = true;
  }
  function setBossName(name) {
    const n = typeof name === "string" ? name.slice(0, 24) : "";
    if (n === bossName) return false;
    bossName = n; drawBanner(n);
    return true;
  }
  setBossName("");
  function throneTop(x, z) {
    const dx = x, dz = z - THRONE_Z, d = Math.hypot(dx, dz);
    if (d >= STEP_R[0]) return -1000;
    let h = d < STEP_R[2] ? STEP_H[2] : d < STEP_R[1] ? STEP_H[1] : STEP_H[0];
    // the chair: seat top / arms / back (stand on the seat: the "proud" sit)
    const lx = dx, lz = dz;
    if (Math.abs(lx) < 0.75 && lz > -0.08 && lz < 1.05) h = Math.max(h, STEP_H[2] + 0.42);
    return h;
  }

  // ---------------------------------------------------------------- the Splash Pool + fountain (2 calls)
  const WATER_Y = -0.2;
  let water = null;
  if (ctx.fx && typeof ctx.fx.createWater === "function") {
    water = ctx.fx.createWater(0, 0, POOL_R * 2 + 1.6, POOL_R * 2 + 1.6, 0, { surfaceY: WATER_Y });
    if (water && water.mesh) { water.mesh.name = "arenaPool"; if (water.mesh.parent) water.mesh.parent.remove(water.mesh); group.add(water.mesh); }
  }
  {
    const M = staticM;
    M.add(new THREE.CircleGeometry(POOL_R + 2.4, 28).rotateX(-PI / 2).translate(0, -1.12, 0), null, 0x8fc9e8); // the pool bed
    M.add(lathe([[0, 0.95], [0.18, 0.92], [0.22, 0.85], [0.16, 0.55], [0.3, 0.32], [0.62, 0.18], [0.7, 0.02], [0.66, -0.5]], 16), null, 0xf4efe8);
    M.add(new THREE.TorusGeometry(0.66, 0.04, 4, 28).rotateX(PI / 2).translate(0, 0.08, 0), null, 0x7fd0ff);
    M.add(new THREE.TorusGeometry(0.2, 0.03, 5, 20).rotateX(PI / 2).translate(0, 0.88, 0), null, 0x7fd0ff);
  }
  const inPool = (x, z) => x * x + z * z <= POOL_R * POOL_R;

  // ---------------------------------------------------------------- the pillow fence: 48 giant pastel pillows (1 call)
  const pillowGeo = (() => { // a puffy pillow standing on its long edge: x width, y height, z thickness
    const NX = 6, NY = 3, W2 = 1, H2 = 1;
    const pos = [], idx = [];
    for (let side = 0; side < 2; side++) {
      const sgn = side ? -1 : 1, base = pos.length / 3;
      for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) {
        const u = -W2 + (2 * W2 * i) / NX, v = -H2 + (2 * H2 * j) / NY;
        const t = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 5)), 0.5) * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(v), 4)), 0.55);
        const pinch = 1 - 0.12 * Math.pow(Math.abs(u * v), 2);
        pos.push(u * pinch, v * pinch, sgn * t * 0.5);
      }
      for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
        const a = base + j * (NX + 1) + i, b = a + 1, c = a + NX + 1, d = c + 1;
        if (side) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    return g;
  })();
  const fenceMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0 });
  const fence = new THREE.InstancedMesh(pillowGeo, fenceMat, 48);
  fence.name = "arenaFence"; fence.castShadow = false; fence.receiveShadow = true;
  const PASTEL = [0xffe3ec, 0xe3f2ff, 0xfff4d6, 0xe6ffe9];
  const cc = new THREE.Color();
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * TAU + rr(-0.012, 0.012), r = FENCE_R + rr(-0.3, 0.3);
    const x = Math.sin(a) * r, z = Math.cos(a) * r;
    e.set(rr(-0.08, 0.08), a + PI / 2 + rr(-0.1, 0.1), rr(-0.06, 0.06), "YXZ");
    m4.compose(v3.set(x, 0.62 + rr(-0.05, 0.08), z), q.setFromEuler(e), sc.set(2.95 + rr(-0.15, 0.2), 0.95 + rr(-0.05, 0.12), 1.15));
    fence.setMatrixAt(i, m4);
    fence.setColorAt(i, cc.set(PASTEL[i % 4]));
  }
  group.add(fence);

  // ---------------------------------------------------------------- the Training Corner: 3 dummies + the sign (2 calls + dummies)
  const dummies = DUMMIES.map((p, i) => {
    const d = createDummy(THREE);
    d.group.position.set(p.x, 0, p.z); d.group.rotation.y = 0; // they face +Z: toward the centre
    d.group.name = "arenaDummy" + i;
    group.add(d.group);
    return { i, x: p.x, z: p.z, yaw: 0, r: (d.radius || 0.3) + 0.05, dummy: d, hitT: 0, y: 0 };
  });
  {
    const M = staticM, SZ = TRAIN_Z - 3.2;
    const wood = 0xb07a48, woodD = 0x8a5a32;
    M.add(new THREE.BoxGeometry(0.14, 1.6, 0.14), mat4(-1.05, 0.5, SZ), woodD);
    M.add(new THREE.BoxGeometry(0.14, 1.6, 0.14), mat4(1.05, 0.5, SZ), woodD);
    M.add(new THREE.BoxGeometry(2.5, 0.78, 0.1), mat4(0, 1.05, SZ - 0.02), wood);
    const signG = new THREE.Group(); signG.name = "arenaSign"; signG.position.set(0, 0, SZ);
    let tex = null;
    if (typeof document !== "undefined") {
      const cv = document.createElement("canvas"); cv.width = 512; cv.height = 160;
      const g = cv.getContext("2d");
      g.fillStyle = "#f3d9a4"; g.fillRect(0, 0, 512, 160);
      g.strokeStyle = "#8a5a32"; g.lineWidth = 8; g.strokeRect(4, 4, 504, 152);
      g.fillStyle = "#4a2a12"; g.textAlign = "center"; g.textBaseline = "middle";
      g.font = "bold 52px Arial Rounded MT Bold, Arial, sans-serif"; g.fillText("PRACTICE", 256, 54);
      g.font = "bold 40px Arial Rounded MT Bold, Arial, sans-serif"; g.fillText("MOVES HERE →", 256, 112);
      tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    }
    const face = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.74), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }));
    face.position.set(0, 1.05, 0.035); face.name = "arenaSignFace";
    signG.add(face);
    group.add(signG);
  }
  // the dais + chair, the fountain spout and the sign post: one static mesh (1 call)
  const statics = new THREE.Mesh(staticM.build(), stdMat({ roughness: 0.75 }));
  statics.castShadow = true; statics.receiveShadow = true; statics.name = "arenaStatics";
  group.add(statics);

  // ---------------------------------------------------------------- colliders, height, confine
  const staticColliders = [
    { x: 0, z: 0, r: 0.6, on: true },                                  // the fountain
    { x: -ARCH_W, z: THRONE_Z + 0.9, r: 0.35, on: true }, { x: ARCH_W, z: THRONE_Z + 0.9, r: 0.35, on: true },
    { x: 0, z: THRONE_Z + 1.3, r: 0.75, on: true },                    // the chair back
    { x: -1.05, z: TRAIN_Z - 3.2, r: 0.15, on: true }, { x: 1.05, z: TRAIN_Z - 3.2, r: 0.15, on: true },
    ...dummies.map((d) => ({ x: d.x, z: d.z, r: d.r, on: true })),
  ];
  const colliders = staticColliders.slice();
  let pieces = null;
  function heightAt(x, z) {
    let h = cushions.heightAt(x, z);
    // the pool's sunk cushions (cell centre inside the pool radius)
    const cx = Math.round(x / S) * S, cz = Math.round(z / S) * S;
    const cr2 = cx * cx + cz * cz;
    if (cr2 <= POOL_R * POOL_R) h -= cr2 <= 25 ? SINK : SINK * 0.5; // the rim cells sink half: walk in and out in two steps
    // the spawn pads, the throne dais
    for (let i = 0; i < 6; i++) { const p = PADS[i], dx = x - p.x, dz = z - p.z; if (dx * dx + dz * dz < PAD_R * PAD_R) { const t = padTopAt(Math.sqrt(dx * dx + dz * dz)); if (t > h) h = t; break; } }
    if (z > THRONE_Z - STEP_R[0] - 0.1) { const t = throneTop(x, z); if (t > h) h = t; }
    if (pieces) { const t = pieces.heightAt(x, z); if (t > h) h = t; }
    return h;
  }
  function waterAt(x, z) { return inPool(x, z) ? WATER_Y : -Infinity; }
  function confine(o, r) { const d = Math.hypot(o.x, o.z), m = PLAY_R - (r || 0); if (d > m) { o.x *= m / d; o.z *= m / d; } }
  function padAt(x, z, margin) {
    const rm = PAD_R + (margin || 0);
    for (let i = 0; i < 6; i++) { const p = PADS[i], dx = x - p.x, dz = z - p.z; if (dx * dx + dz * dz < rm * rm) return i; }
    return -1;
  }
  function farthestPad(x, z) {
    let best = PADS[0], bd = -1;
    for (const p of PADS) { const d = (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z); if (d > bd) { bd = d; best = p; } }
    return best;
  }
  function nearestPad(x, z) {
    let best = PADS[0], bd = Infinity;
    for (const p of PADS) { const d = (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z); if (d < bd) { bd = d; best = p; } }
    return best;
  }

  let fountainT = 0.4;
  const ownKids = new Set(group.children); // the world's own objects: stats() skips bodies / props others parent here
  const world = {
    name: "arenaWorld", group, cushions,
    maxStep: 0.45, fallOff: true, killY: -6, swim: false,
    env: { background: 0xffd9b3, fog: [FOG_COL, 26, 105], hemi: [0xfff3e6, 0x8f8478, 1.2], sun: [0xffe2bd, 2.05], sunDir: [-0.42, 0.5, 0.76], far: 240, dark: false },
    colliders,
    camBounds: { minX: -46, maxX: 46, minZ: -46, maxZ: 46, maxY: 34 },
    heightAt, waterAt, confine, inPool, padAt, farthestPad, nearestPad,
    spawnPads: PADS,
    throne: { x: 0, z: THRONE_Z, r: 4, seat: SEAT, group: throneG },
    pool: { x: 0, z: 0, r: POOL_R, surfaceY: WATER_Y, water },
    dummies, training: { x: 0, z: TRAIN_Z },
    PROTECT: ARENA_LAYOUT.protect, LAYOUT: ARENA_LAYOUT,
    fallHandler: null,
    get bossName() { return bossName; },
    setBossName,
    onFall() { if (typeof world.fallHandler === "function") world.fallHandler(); },
    carryAt(x, z, out) { return pieces && typeof pieces.carryAt === "function" ? pieces.carryAt(x, z, out) : false; },
    setPieces(p) {
      if (pieces && pieces.group && pieces.group.parent === group) group.remove(pieces.group);
      pieces = p || null;
      if (pieces && pieces.group && pieces.group.parent !== group) group.add(pieces.group);
      syncColliders();
    },
    get pieces() { return pieces; },
    onFootstep(wx, wz, strength, foot, wet, pan) {
      cushions.press(wx, wz, 0.32 + 0.4 * strength);
      if (wet || inPool(wx, wz)) { sfx("step", "water", strength, pan); if (foot < 2) vfx("splash", wx, WATER_Y, wz, 0.1); }
      else { sfx("cushionStep", strength, pan); if (foot < 2 || strength > 0.7) vfx("cushionPuff", wx, heightAt(wx, wz) + 0.02, wz, strength * 0.45); }
    },
    onJump(x, z, h) { cushions.press(x, z, 1.3); if (!inPool(x, z)) vfx("cushionPuff", x, h + 0.03, z, 0.9); },
    onLand(x, z, h, impact, wet) {
      cushions.press(x, z, 0.8 + 1.15 * impact);
      if (wet || inPool(x, z)) { sfx("splashSmall"); vfx("splash", x, WATER_Y, z, 0.25 + 0.3 * impact); }
      else { sfx("cushionLand", impact); vfx("cushionPuff", x, h + 0.03, z, 0.8 + 1.4 * impact); }
    },
    update(dt, time, focusX, focusZ) {
      U.uTime.value += dt;
      const fx0 = Number.isFinite(focusX) ? focusX : 0, fz0 = Number.isFinite(focusZ) ? focusZ : 0;
      cushions.update(dt, fx0, fz0);
      if (inner) { uArena.value.x = inner.position.x; uArena.value.y = inner.position.z; }
      if (inner) { uQuilt.value.x = inner.position.x; uQuilt.value.y = inner.position.z; }
      const cp = ctx.camera; if (cp) sky.mesh.position.copy(cp.position);
      uPad.value = 0.5 + 0.5 * Math.sin(U.uTime.value * 1.6);
      fountainT -= dt;
      if (fountainT <= 0) { fountainT = 1.5; const d = Math.hypot(fx0, fz0); if (d < 30) vfx("splash", 0, 0.9, 0, 0.32); }
      for (const d of dummies) {
        d.dummy.update(dt, U.uTime.value);
        if (d.hitT > 0) { d.hitT -= dt; if (d.hitT <= 0 && d.dummy.reset) d.dummy.reset(); }
      }
      if (pieces) { if (typeof pieces.update === "function") pieces.update(dt, U.uTime.value); syncColliders(); }
    },
    // a dummy took a hit (arena-combat): wobble, reset 5 s after the last hit
    hitDummy(i, dirX, dirZ, strength, kind) {
      const d = dummies[i]; if (!d) return;
      if (kind === "zap" && d.dummy.shock) d.dummy.shock();
      else if (d.dummy.hit) d.dummy.hit(dirX, dirZ, strength === undefined ? 1 : strength);
      d.hitT = 5;
    },
    warm() { return () => {}; },
    reset() {
      for (const d of dummies) { d.hitT = 0; if (d.dummy.reset) d.dummy.reset(); }
      fountainT = 0.4;
    },
    stats() {
      let calls = 0, tris = 0, dCalls = 0, dTris = 0;
      const dset = new Set(dummies.map((d) => d.dummy.group));
      const walk = (o, inD) => {
        if (!o.visible) return;
        if (dset.has(o)) inD = true;
        if (pieces && o === pieces.group) return;
        if (o.isMesh && o.material && o.material.visible !== false) {
          const g = o.geometry; const n = g.index ? g.index.count / 3 : g.attributes.position.count / 3;
          const inst = o.isInstancedMesh ? o.count : 1;
          if (inD) { dCalls++; dTris += n * inst; } else { calls++; tris += n * inst; }
        }
        for (const c of o.children) walk(c, inD);
      };
      for (const c of group.children) if (ownKids.has(c)) walk(c, false); // not the bodies / pieces others parent here
      return { calls, tris: Math.round(tris), dummyCalls: dCalls, dummyTris: Math.round(dTris) };
    },
    dispose() { cushions.dispose(); for (const g of lodGeos) g.dispose(); },
  };
  function syncColliders() {
    colliders.length = staticColliders.length;
    const pc = pieces && pieces.colliders;
    if (pc) for (let i = 0; i < pc.length; i++) colliders.push(pc[i]);
  }
  world.reset();
  return world;
}
