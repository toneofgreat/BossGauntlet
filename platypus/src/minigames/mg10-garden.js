// mg10-garden.js - MINIGAME 10 "THE CURSED GARDEN": the world (MINIGAMES.md Part B, M10). createGarden(ctx) -> garden
// (shared key "mg10garden"). Everything procedural, built once:
//   - the ground: an own createCushionField instance (the cushion fields ring the garden) under an oval lawn
//   - 12 soil PLOTS in a 4 x 3 grid (instanced), "FOR SALE" signs on the locked ones (instanced) and ONE price tag
//     (a small canvas texture, redrawn only when a plot is bought) on the next plot you can buy
//   - one instanced growth RING (per-instance progress attribute, drawn as an arc in the shader)
//   - the eight cursed platypus PLANTS: one merged mesh each, drawn as 8 InstancedMeshes (plots + the stall's stock
//     display + plants carried off by customers), growth = instance scale, wiggle/hum = a vertex-shader wobble
//   - the SEED SHACK, the MARKET STALL (+ stock bench), the golden WIN CASE (glass, opening lid), the TROPHY (a golden
//     platypus holding a smaller golden platypus), a picket fence, bushes, the player's straw hat
//   - two LAYOUTS: "wide" (landscape: shack left, stall right) and "tall" (portrait phones: shack + case above the
//     plots, stall below) - the props move, the plots never do. layout(kind) returns the spots mg10.js walks to.
// Labels (SEEDS / MARKET / YOUR WIN / FOR SALE) share one canvas atlas drawn at build time. No per-frame allocation;
// per frame: the plant instance matrices (<= ~40) and the ring progress are rewritten by mg10.js through plants/rings.
import { createCushionField } from "../cushions.js";
import { createKit, WHITE_UV } from "./mg10-mesh.js";
import { PLANTS, WIN_PRICE } from "./mg10-data.js";

const PI = Math.PI, TAU = PI * 2;
export const LAWN_Y = 0.06;          // the lawn's top
export const SOIL_Y = LAWN_Y + 0.12; // where a plant stands
export const PLOT_STEP = 1.7, ROW_STEP = 2.0;
export const PLANT_CAP = 30;         // instances per plant type: 12 plots + 12 stock + carried
const LAWN_RX = 9.4, LAWN_RZ = 8.4;

// the plots: col 0..3 (x), row 0..2 (z, row 0 at the back)
export const PLOTS = [];
for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) PLOTS.push({ x: -2.55 + c * PLOT_STEP, z: -3.0 + r * ROW_STEP, c, r });

// where things are, per layout. Stall: the counter is at (x, z); customers face the seller across it.
const LAYOUTS = {
  wide: {
    shack: { x: -5.85, z: -1.0, ry: PI / 2, stand: { x: -4.45, z: -0.85, yaw: -PI / 2 } },
    case: { x: 0, z: -5.15, ry: 0, stand: { x: 0, z: -4.15, yaw: PI } },
    trophy: { x: 2.55, z: -5.0 },
    stall: { x: 5.1, z: -1.0, ry: PI / 2, bench: -1, sell: { x: 4.05, z: -1.0, yaw: PI / 2 } },
    queue: [{ x: 6.45, z: -1.0 }, { x: 6.95, z: 0.0 }, { x: 7.35, z: 1.0 }, { x: 7.65, z: 2.0 }, { x: 7.85, z: 2.95 }],
    entry: { x: 10.4, z: 4.6 }, exit: { x: 9.9, z: -7.4 },
    bbox: [-7.0, 8.6, -6.0, 3.3],
  },
  tall: {
    shack: { x: -2.3, z: -5.7, ry: 0, stand: { x: -2.3, z: -4.35, yaw: PI } },
    case: { x: 2.3, z: -5.45, ry: 0, stand: { x: 2.3, z: -4.35, yaw: PI } },
    trophy: { x: 0.05, z: -5.55 },
    stall: { x: -1.5, z: 3.4, ry: -PI / 2, bench: 1, sell: { x: -0.45, z: 3.4, yaw: -PI / 2 } },
    queue: [{ x: -2.55, z: 3.4 }, { x: -3.0, z: 4.3 }, { x: -3.35, z: 5.15 }, { x: -3.6, z: 6.0 }, { x: -3.8, z: 6.85 }],
    entry: { x: -6.2, z: 9.8 }, exit: { x: -2.4, z: 10.4 },
    bbox: [-4.3, 3.6, -6.7, 7.3],
  },
};

export function createGarden(ctx) {
  const THREE = ctx.THREE;
  const kit = createKit(THREE);
  const { mb, M } = kit;
  const group = new THREE.Group();
  group.name = "mg10garden";
  const U = { uTime: { value: 0 } };
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), vp = new THREE.Vector3(), vs = new THREE.Vector3();
  let seed = 0x10a7;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

  // ---------------------------------------------------------------- label atlas (drawn once)
  const atlas = (() => {
    if (typeof document === "undefined") return null;
    const cv = document.createElement("canvas"); cv.width = 1024; cv.height = 512;
    const g = cv.getContext("2d");
    g.fillStyle = "#ffffff"; g.fillRect(0, 0, 1024, 512);
    const board = (x, y, w, h, bg, edge) => {
      g.fillStyle = edge; g.beginPath(); g.roundRect(x + 4, y + 4, w - 8, h - 8, 26); g.fill();
      g.fillStyle = bg; g.beginPath(); g.roundRect(x + 14, y + 14, w - 28, h - 28, 18); g.fill();
    };
    const txt = (s, x, y, size, color, stroke) => {
      g.font = "900 " + size + "px 'Trebuchet MS', Verdana, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
      if (stroke) { g.lineWidth = size * 0.16; g.strokeStyle = stroke; g.lineJoin = "round"; g.strokeText(s, x, y); }
      g.fillStyle = color; g.fillText(s, x, y);
    };
    board(0, 0, 512, 128, "#ffe9b8", "#8a5a2a"); txt("SEEDS", 256, 68, 76, "#3f7a2a", "#fff6dc");
    board(512, 0, 512, 128, "#ffd6e4", "#a23a5a"); txt("MARKET", 768, 68, 72, "#a2245a", "#fff0f5");
    // the win label: gold
    const gr = g.createLinearGradient(0, 128, 0, 384); gr.addColorStop(0, "#fff2a8"); gr.addColorStop(1, "#f0b828");
    g.fillStyle = "#8a5a08"; g.beginPath(); g.roundRect(4, 132, 504, 248, 30); g.fill();
    g.fillStyle = gr; g.beginPath(); g.roundRect(16, 144, 480, 224, 22); g.fill();
    txt("YOUR WIN", 256, 210, 78, "#7a3a00", "#fff8d0");
    txt(WIN_PRICE.toLocaleString("en-US") + " coins", 256, 304, 58, "#7a3a00", "#fff8d0");
    board(512, 128, 512, 128, "#fff7e8", "#7a5a3a"); txt("FOR SALE", 768, 196, 70, "#c0392b", null);
    // the white corner (untextured parts) stays white: x 512..1024, y 384..512
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return t;
  })();
  // uv rects (u0, v0, u1, v1); canvas y grows down, v grows up
  const UV_SEEDS = [0, 0.75, 0.5, 1], UV_MARKET = [0.5, 0.75, 1, 1], UV_WIN = [0, 0.25, 0.5, 0.75], UV_SALE = [0.5, 0.5, 1, 0.75];
  const propMat = new THREE.MeshStandardMaterial({ vertexColors: true, map: atlas, roughness: 0.78, metalness: 0 });
  const goldMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.3, emissive: 0x7a5200, emissiveIntensity: 0.45 });
  const mesh = (geo, mat, shadow) => { const m = new THREE.Mesh(geo, mat || propMat); m.castShadow = shadow !== false; m.receiveShadow = true; return m; };

  // ---------------------------------------------------------------- ground: cushions + lawn
  const cushions = createCushionField(THREE, { renderer: ctx.renderer, gridSize: 9 });
  cushions.material.color.set(0xfff4e6);
  cushions.fadeColor.set(0xd9efff);
  group.add(cushions.group);
  // the field is focused on the garden centre for good: its finest ring (3 x 3 cushions) always lies under the lawn
  cushions.update(0.016, 0, 0);
  cushions.group.traverse((o) => { if (o.name === "cushions-lod0") o.visible = false; });
  {
    const b = mb();
    // the lawn: a thick oval with a soft darker rim
    const lawn = new THREE.CylinderGeometry(1, 1, 0.16, 72, 1);
    b.raw(lawn, M(0, LAWN_Y - 0.08, 0, 0, 0, 0, LAWN_RX, 1, LAWN_RZ), 0x8ccf6a);
    b.raw(new THREE.CylinderGeometry(1, 1, 0.1, 72, 1, true), M(0, LAWN_Y - 0.1, 0, 0, 0, 0, LAWN_RX + 0.05, 1, LAWN_RZ + 0.05), 0x6aa84e);
    // mown stripes
    for (let k = -5; k <= 5; k++) {
      const x = k * 1.6, half = LAWN_RZ * Math.sqrt(Math.max(0, 1 - (x / LAWN_RX) ** 2)) - 0.25;
      if (half > 0.4) b.box(x, LAWN_Y + 0.001, 0, 0.8, 0.002, half * 2, 0x98d876);
    }
    const g = b.build();
    const m = mesh(g, propMat, false);
    m.name = "lawn";
    group.add(m);
  }
  function inLawn(x, z) { return (x / LAWN_RX) ** 2 + (z / LAWN_RZ) ** 2 < 1; }
  function heightAt(x, z) {
    if (inLawn(x, z)) return LAWN_Y;
    return Math.max(LAWN_Y - 0.06, cushions.heightAt(x, z));
  }

  // ---------------------------------------------------------------- plots: soil beds (instanced) + sale signs + price tag
  const soilGeo = (() => {
    const b = mb();
    b.box(0, LAWN_Y + 0.05, 0, 1.2, 0.1, 1.2, 0x6b4428);
    for (let k = -2; k <= 2; k++) b.box(0, LAWN_Y + 0.105, k * 0.22, 1.08, 0.03, 0.1, 0x5a3820);
    b.box(0, LAWN_Y + 0.07, 0.63, 1.34, 0.14, 0.08, 0xc89058);
    b.box(0, LAWN_Y + 0.07, -0.63, 1.34, 0.14, 0.08, 0xc89058);
    b.box(0.63, LAWN_Y + 0.07, 0, 0.08, 0.14, 1.18, 0xb88048);
    b.box(-0.63, LAWN_Y + 0.07, 0, 0.08, 0.14, 1.18, 0xb88048);
    return b.build();
  })();
  const soil = new THREE.InstancedMesh(soilGeo, propMat, 12);
  soil.name = "soil"; soil.receiveShadow = true; soil.castShadow = false; soil.frustumCulled = false;
  group.add(soil);
  const signGeo = (() => {
    const b = mb();
    b.box(0, LAWN_Y + 0.33, -0.09, 0.08, 0.66, 0.07, 0x8a6038);
    b.push(M(0, LAWN_Y + 0.7, 0, -0.35, 0, 0));
    b.box(0, 0, -0.03, 1.12, 0.4, 0.05, 0x7a5a3a);
    b.plane(0, 0, 0.0, 1.08, 0.36, UV_SALE);
    b.pop();
    // a little grass tuft bed marks the spot
    for (let k = 0; k < 5; k++) b.cone(-0.45 + k * 0.22, LAWN_Y + 0.07, 0.35 - (k % 2) * 0.6, 0.06, 0.16, 0x6aaa4a, 0, k, 0, 4);
    return b.build();
  })();
  const signs = new THREE.InstancedMesh(signGeo, propMat, 12);
  signs.name = "saleSigns"; signs.castShadow = true; signs.frustumCulled = false;
  group.add(signs);
  // the price tag over the next plot to buy (texture redrawn only when that plot changes)
  const tag = (() => {
    if (typeof document === "undefined") return null;
    const cv = document.createElement("canvas"); cv.width = 256; cv.height = 128;
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.7), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, fog: false }));
    m.name = "priceTag"; m.renderOrder = 3; m.visible = false;
    return { cv, t, m };
  })();
  if (tag) group.add(tag.m);
  let tagPrice = -1;
  function setPriceTag(i, price, afford) {
    if (!tag) return;
    if (i < 0) { tag.m.visible = false; return; }
    const P = PLOTS[i];
    tag.m.visible = true;
    tag.m.position.set(P.x, LAWN_Y + 1.35, P.z + 0.05);
    const key = price * 2 + (afford ? 1 : 0);
    if (key === tagPrice) return;
    tagPrice = key;
    const g = tag.cv.getContext("2d");
    g.clearRect(0, 0, 256, 128);
    g.fillStyle = afford ? "#2f9e44" : "#7a5a3a"; g.beginPath(); g.roundRect(6, 10, 244, 108, 26); g.fill();
    g.fillStyle = "#ffffff"; g.beginPath(); g.roundRect(14, 18, 228, 92, 20); g.fill();
    g.fillStyle = "#f2b91f"; g.beginPath(); g.arc(52, 64, 22, 0, TAU); g.fill();
    g.strokeStyle = "#b77b06"; g.lineWidth = 4; g.stroke();
    g.font = "900 48px 'Trebuchet MS', Verdana, sans-serif"; g.textAlign = "left"; g.textBaseline = "middle";
    g.fillStyle = afford ? "#1f7a34" : "#5a3a1a"; g.fillText(price.toLocaleString("en-US"), 84, 66);
    tag.t.needsUpdate = true;
  }
  const plotOpen = new Array(12).fill(false);
  function setPlot(i, open) {
    plotOpen[i] = !!open;
    const P = PLOTS[i];
    m4.compose(vp.set(P.x, 0, P.z), q.identity(), vs.setScalar(open ? 1 : 0.0001));
    soil.setMatrixAt(i, m4);
    m4.compose(vp.set(P.x, 0, P.z), q.identity(), vs.setScalar(open ? 0.0001 : 1));
    signs.setMatrixAt(i, m4);
    soil.instanceMatrix.needsUpdate = true; signs.instanceMatrix.needsUpdate = true;
  }
  for (let i = 0; i < 12; i++) setPlot(i, false);

  // ---------------------------------------------------------------- growth rings (one instanced mesh, per-instance progress)
  const ringGeo = new THREE.RingGeometry(0.66, 0.78, 48, 1).rotateX(-PI / 2);
  const ringProg = new THREE.InstancedBufferAttribute(new Float32Array(12).fill(-1), 1);
  ringGeo.setAttribute("aProg", ringProg);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, fog: false });
  ringMat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aProg;\nvarying float vProg;\nvarying vec2 vRP;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvProg = aProg;\nvRP = position.xz;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vProg;\nvarying vec2 vRP;")
      .replace("#include <color_fragment>", `#include <color_fragment>
        if (vProg < 0.0) discard;
        float ang = atan(vRP.x, -vRP.y) / 6.2831853 + 0.5;
        float on = step(ang, vProg);
        diffuseColor.rgb = mix(vec3(1.0), diffuseColor.rgb, on);
        diffuseColor.a *= mix(0.35, 1.0, on);`);
  };
  ringMat.customProgramCacheKey = () => "mg10ring";
  const rings = new THREE.InstancedMesh(ringGeo, ringMat, 12);
  rings.name = "growRings"; rings.renderOrder = 2; rings.frustumCulled = false;
  for (let i = 0; i < 12; i++) {
    m4.compose(vp.set(PLOTS[i].x, LAWN_Y + 0.15, PLOTS[i].z), q.identity(), vs.setScalar(1));
    rings.setMatrixAt(i, m4);
    rings.setColorAt(i, new THREE.Color(0x58d68c));
  }
  group.add(rings);
  const ringCol = new THREE.Color();
  const ringApi = {
    // prog < 0 hides it; hex = the arc colour
    set(i, prog, hex) {
      const a = ringProg.array;
      if (a[i] !== prog) { a[i] = prog; ringProg.needsUpdate = true; }
      if (hex !== undefined) { ringCol.setHex(hex); rings.setColorAt(i, ringCol); rings.instanceColor.needsUpdate = true; }
    },
  };

  // ---------------------------------------------------------------- the eight cursed plants
  const plantMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0 });
  const glowMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0, emissive: 0x2a4a88, emissiveIntensity: 0.55 });
  const goldPlantMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.55, emissive: 0x3a2800, emissiveIntensity: 0.4 });
  const wobble = (sh) => {
    sh.uniforms.uTime = U.uTime;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uTime;\nattribute float aWig;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        #ifdef USE_INSTANCING
          float ph = instanceMatrix[3].x * 1.7 + instanceMatrix[3].z * 2.3;
        #else
          float ph = 0.0;
        #endif
        float hh = max(position.y, 0.0);
        float ww = 0.05 + aWig * 0.2;
        transformed.x += sin(uTime * (2.0 + aWig * 7.0) + ph) * hh * hh * ww;
        transformed.z += cos(uTime * 1.6 + ph * 1.3) * hh * hh * 0.04;
        transformed.y *= 1.0 + aWig * 0.06 * sin(uTime * 10.0 + ph);`);
  };
  for (const m of [plantMat, glowMat, goldPlantMat]) { m.onBeforeCompile = wobble; m.customProgramCacheKey = () => "mg10plant"; }

  function buildPlant(t) {
    const P = PLANTS[t], b = mb();
    const L = P.leaf, B = P.body, A = P.acc;
    const tailLeaf = (x, y, z, ry, k, col) => b.sph(x, y, z, 0.08 * k, 0.018 * k, 0.17 * k, col || L, 0.45, ry, 0, 8, 5);
    if (t === 0) { // Grumble Sprout: a grumpy green bulb
      b.cyl(0, 0.09, 0, 0.035, 0.05, 0.18, L);
      b.sph(0, 0.3, 0, 0.19, 0.17, 0.18, B);
      b.face(0, 0.31, 0.13, 1.0, { brows: true, look: -0.2 });
      b.sph(-0.07, 0.5, 0, 0.05, 0.015, 0.13, L, -0.2, 0.5, 0.6, 8, 5);
      b.sph(0.07, 0.52, 0, 0.05, 0.015, 0.14, L, -0.2, -0.4, -0.6, 8, 5);
      tailLeaf(-0.2, 0.2, -0.04, -1.1, 0.9); tailLeaf(0.2, 0.2, -0.04, 1.1, 0.9);
    } else if (t === 1) { // Shrieking Turnipus: white-and-purple, mouth wide open
      b.sph(0, 0.2, 0, 0.21, 0.22, 0.21, B);
      b.sph(0, 0.31, 0, 0.215, 0.12, 0.215, A);
      b.cone(0, -0.02, 0, 0.06, 0.12, B, PI, 0, 0, 5);
      for (let k = 0; k < 3; k++) b.sph((k - 1) * 0.07, 0.56, -0.02, 0.05, 0.17, 0.016, L, 0, 0, (k - 1) * 0.45, 8, 5);
      b.face(0, 0.24, 0.17, 1.05, { open: true, eye: 0.055 });
      tailLeaf(-0.22, 0.12, 0, -1.3, 0.8); tailLeaf(0.22, 0.12, 0, 1.3, 0.8);
    } else if (t === 2) { // Bill-Lily: a pink lily whose middle is a platypus face
      b.cyl(0, 0.25, 0, 0.022, 0.03, 0.5, L);
      b.sph(-0.12, 0.12, 0, 0.05, 0.016, 0.16, L, 0.5, -0.9, 0, 8, 5);
      b.sph(0.12, 0.16, 0, 0.05, 0.016, 0.16, L, 0.5, 0.9, 0, 8, 5);
      b.push(M(0, 0.56, 0, 0.55, 0, 0));
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * TAU;
        b.push(M(0, 0, 0, 0, a, 0));
        b.sph(0, 0.04, 0.14, 0.075, 0.022, 0.17, k % 2 ? B : 0xffd0e4, 0.75, 0, 0, 8, 5);
        b.pop();
      }
      b.sph(0, 0.04, 0, 0.08, 0.07, 0.08, A);
      b.pop();
      b.face(0, 0.62, 0.1, 0.95, { look: 0.3 });
    } else if (t === 3) { // Tail Cactus: two flappy platypus tails for arms
      b.cyl(0, 0.27, 0, 0.15, 0.17, 0.54, B, 0, 0, 0, 10);
      b.sph(0, 0.54, 0, 0.15, 0.13, 0.15, B);
      for (let k = 0; k < 10; k++) { const a = k * 2.4, y = 0.12 + (k % 5) * 0.1; b.sph(Math.sin(a) * 0.165, y, Math.cos(a) * 0.165, 0.012, 0.012, 0.012, 0xfffbe8, 0, 0, 0, 4, 3); }
      b.sph(-0.24, 0.38, 0, 0.1, 0.03, 0.18, 0x8a6a3a, 0.2, -1.4, 0.7, 8, 5);
      b.sph(0.24, 0.32, 0, 0.1, 0.03, 0.18, 0x8a6a3a, 0.2, 1.4, -0.7, 8, 5);
      for (let k = 0; k < 5; k++) { const a = (k / 5) * TAU; b.sph(Math.sin(a) * 0.05, 0.68, Math.cos(a) * 0.05, 0.05, 0.02, 0.05, A, 0, a, 0.4, 6, 4); }
      b.sph(0, 0.69, 0, 0.03, 0.03, 0.03, 0xffe27a, 0, 0, 0, 6, 4);
      b.face(0, 0.4, 0.14, 1.0, { look: -0.3 });
    } else if (t === 4) { // Venom Rose: purple, hissing, with little ankle spurs
      b.cyl(0, 0.25, 0, 0.022, 0.03, 0.5, L);
      b.cone(-0.04, 0.12, 0, 0.018, 0.08, 0xe8e0c0, 0, 0, 1.2, 4);
      b.cone(0.04, 0.12, 0, 0.018, 0.08, 0xe8e0c0, 0, 0, -1.2, 4);
      b.sph(-0.12, 0.28, 0, 0.05, 0.015, 0.14, L, 0.4, -1, 0, 8, 5);
      b.sph(0.12, 0.33, 0, 0.05, 0.015, 0.14, L, 0.4, 1, 0, 8, 5);
      b.sph(0, 0.6, 0, 0.19, 0.15, 0.19, B);
      for (let k = 0; k < 5; k++) { const a = (k / 5) * TAU + 0.3; b.sph(Math.sin(a) * 0.13, 0.66, Math.cos(a) * 0.13, 0.11, 0.08, 0.04, 0x7a2ab8, 0.2, a, 0, 8, 5); }
      b.sph(0, 0.73, 0, 0.09, 0.07, 0.09, 0xb070f0);
      b.face(0, 0.6, 0.16, 0.95, { brows: true });
      b.sph(0.03, 0.51, 0.27, 0.025, 0.035, 0.025, A, 0, 0, 0, 6, 5);
    } else if (t === 5) { // Moon Melonpus: a pale glowing melon that whispers about cheese
      b.sph(0, 0.29, 0, 0.31, 0.27, 0.31, B, 0, 0, 0, 12, 8);
      for (let k = 0; k < 4; k++) b.sph(0, 0.29, 0, 0.315, 0.275, 0.05, A, 0, (k / 4) * PI, 0, 10, 6);
      b.cyl(0, 0.58, 0, 0.02, 0.03, 0.08, L);
      b.sph(0.08, 0.6, 0, 0.05, 0.012, 0.12, L, 0.3, 0.9, 0, 8, 5);
      b.tor(0.02, 0.7, 0, 0.06, 0.012, 0xfff2a0, 0, 0, 0.4, 4, 10, PI * 1.3);
      b.face(0, 0.31, 0.28, 1.25, { look: 0.25 });
      tailLeaf(-0.3, 0.1, 0.05, -1.2, 1.0); tailLeaf(0.3, 0.1, 0.05, 1.2, 1.0);
    } else if (t === 6) { // Pumpkin King Platypus: a crowned pumpkin with a royal bill
      for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU; b.sph(Math.sin(a) * 0.13, 0.25, Math.cos(a) * 0.13, 0.17, 0.22, 0.17, k % 2 ? B : 0xf08a20, 0, a, 0, 8, 6); }
      b.cyl(0, 0.5, 0, 0.03, 0.04, 0.08, 0x3f6a2a);
      b.cyl(0, 0.53, 0, 0.13, 0.12, 0.07, A, 0, 0, 0, 10, true);
      for (let k = 0; k < 5; k++) { const a = (k / 5) * TAU; b.cone(Math.sin(a) * 0.12, 0.6, Math.cos(a) * 0.12, 0.03, 0.08, A, 0, 0, 0, 4); }
      b.sph(0, 0.64, 0.12, 0.022, 0.022, 0.022, 0xe0303a, 0, 0, 0, 6, 4);
      b.face(0, 0.3, 0.27, 1.25, { brows: true, bill: 0x5a3a1a });
      tailLeaf(-0.32, 0.12, -0.05, -1.4, 1.0); tailLeaf(0.32, 0.12, -0.05, 1.4, 1.0);
    } else { // The Golden Cursed Platyfig Tree: every fig has a little bill
      b.cyl(0, 0.35, 0, 0.06, 0.09, 0.7, A, 0, 0, 0, 8);
      b.cyl(0.08, 0.6, 0, 0.025, 0.035, 0.3, A, 0, 0, -0.7, 6);
      b.sph(0, 0.92, 0, 0.32, 0.26, 0.3, B, 0, 0, 0, 10, 7);
      b.sph(-0.22, 0.82, 0.02, 0.22, 0.18, 0.22, 0xf0c030, 0, 0, 0, 8, 6);
      b.sph(0.24, 0.84, -0.02, 0.22, 0.19, 0.22, 0xffe070, 0, 0, 0, 8, 6);
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * TAU + 0.4, x = Math.sin(a) * 0.36, z = Math.cos(a) * 0.3, y = 0.7 + (k % 2) * 0.12;
        b.sph(x, y, z, 0.055, 0.065, 0.055, 0x8a3a8a, 0, 0, 0, 7, 5);
        b.sph(x + Math.sin(a) * 0.05, y - 0.01, z + Math.cos(a) * 0.05, 0.035, 0.012, 0.035, 0x4a3f3a, 0, a, 0, 6, 4);
      }
      b.face(0, 0.92, 0.27, 1.25, { look: -0.25 });
    }
    return b.build();
  }
  const plants = [];
  for (let t = 0; t < 8; t++) {
    const g = buildPlant(t);
    const wig = new THREE.InstancedBufferAttribute(new Float32Array(PLANT_CAP), 1);
    g.setAttribute("aWig", wig);
    const m = new THREE.InstancedMesh(g, t === 5 ? glowMat : t === 7 ? goldPlantMat : plantMat, PLANT_CAP);
    m.name = "plant" + t; m.castShadow = true; m.receiveShadow = false; m.frustumCulled = false; m.count = 0;
    group.add(m);
    plants.push({ m, wig, n: 0 });
  }
  const plantApi = {
    begin() { for (const p of plants) p.n = 0; },
    // one plant this frame: type, position, scale, yaw, wiggle 0..1
    put(t, x, y, z, s, yaw, wig) {
      const p = plants[t];
      if (!p || p.n >= PLANT_CAP) return;
      e.set(0, yaw || 0, 0); q.setFromEuler(e);
      m4.compose(vp.set(x, y, z), q, vs.setScalar(Math.max(0.0001, s)));
      p.m.setMatrixAt(p.n, m4);
      p.wig.array[p.n] = wig || 0;
      p.n++;
    },
    end() {
      for (const p of plants) {
        if (p.m.count !== p.n) p.m.count = p.n;
        if (p.n > 0) { p.m.instanceMatrix.needsUpdate = true; p.wig.needsUpdate = true; }
      }
    },
    height(t) { return plants[t].m.geometry.boundingBox.max.y; },
  };

  // ---------------------------------------------------------------- the seed shack (door faces local +Z)
  const shack = new THREE.Group(); shack.name = "shack";
  {
    const b = mb();
    b.box(0, 0.95, 0, 2.1, 1.8, 1.6, 0xb07a48);
    for (let k = 0; k < 7; k++) b.box(0, 0.2 + k * 0.26, 0.805, 2.12, 0.03, 0.02, 0x8a5a30);
    // the roof: two slanted boards and the gables
    b.box(0, 2.27, -0.42, 2.4, 0.08, 1.22, 0xd0503a, -0.76, 0, 0);
    b.box(0, 2.27, 0.42, 2.4, 0.08, 1.22, 0xd0503a, 0.76, 0, 0);
    b.raw(new THREE.CylinderGeometry(0.92, 0.92, 2.06, 3), M(0, 2.1, 0, -PI / 2, 0, -PI / 2, 1, 1, 0.55), 0xb07a48);
    b.box(0, 2.66, 0, 2.44, 0.1, 0.12, 0x9a3a2a);
    // door, window, a counter with seed packets
    b.box(-0.45, 0.72, 0.82, 0.62, 1.3, 0.05, 0x6a3f22);
    b.sph(-0.24, 0.72, 0.86, 0.04, 0.04, 0.04, 0xf2c94c);
    b.box(0.5, 1.15, 0.82, 0.72, 0.56, 0.04, 0xbfe6ff);
    b.box(0.5, 1.15, 0.84, 0.76, 0.06, 0.04, 0x8a5a30); b.box(0.5, 1.15, 0.84, 0.06, 0.6, 0.04, 0x8a5a30);
    b.box(0.5, 0.82, 1.0, 1.0, 0.08, 0.4, 0x9a6a3a);
    for (let k = 0; k < 8; k++) b.box(0.1 + k * 0.115, 0.95, 1.02, 0.09, 0.17, 0.03, PLANTS[k].body, 0, 0, (k % 2 ? 0.08 : -0.06));
    // sacks of seeds by the door
    b.sph(-1.25, 0.32, 0.7, 0.28, 0.34, 0.26, 0xe8d8a8); b.box(-1.25, 0.68, 0.7, 0.12, 0.08, 0.12, 0xc8a868);
    b.sph(-1.32, 0.24, 0.2, 0.24, 0.26, 0.22, 0xdcc898);
    b.cyl(1.25, 0.3, 0.7, 0.24, 0.2, 0.6, 0x7a9aa8, 0, 0, 0, 10);
    for (let k = 0; k < 5; k++) b.cone(1.12 + (k % 3) * 0.12, 0.66 + (k % 2) * 0.04, 0.62 + Math.floor(k / 3) * 0.14, 0.05, 0.22, 0x5fae3a, 0, k, 0, 4);
    shack.add(mesh(b.build()));
  }
  group.add(shack);

  // ---------------------------------------------------------------- the market stall (customers stand at local +Z)
  const stall = new THREE.Group(); stall.name = "stall";
  {
    const b = mb();
    b.box(0, 0.48, 0, 2.2, 0.96, 0.7, 0xd59a5e);
    for (let k = 0; k < 5; k++) b.box(-0.88 + k * 0.44, 0.48, 0.36, 0.2, 0.9, 0.02, k % 2 ? 0xffffff : 0xf06a8a);
    b.box(0, 0.98, 0, 2.3, 0.06, 0.82, 0xb87a40);
    for (let s = -1; s <= 1; s += 2) b.cyl(s * 1.08, 1.05, -0.85, 0.05, 0.05, 2.1, 0x9a6a3a);
    for (let s = -1; s <= 1; s += 2) b.cyl(s * 1.08, 1.25, 0.3, 0.045, 0.045, 2.5, 0x9a6a3a);
    // the striped awning
    b.push(M(0, 2.3, -0.3, -0.3, 0, 0));
    for (let k = 0; k < 8; k++) b.box(-1.155 + k * 0.33 + 0.165, 0, 0, 0.33, 0.05, 1.35, k % 2 ? 0xffffff : 0xe8455a);
    for (let k = 0; k < 8; k++) b.cone(-1.155 + k * 0.33 + 0.165, -0.05, 0.69, 0.165, 0.16, k % 2 ? 0xe8455a : 0xffffff, PI, 0, 0, 3);
    b.pop();
    // a cash box and a bell
    b.box(-0.6, 1.1, -0.1, 0.36, 0.2, 0.26, 0x4a8a5a); b.box(-0.6, 1.21, -0.1, 0.3, 0.03, 0.2, 0xf2c94c);
    b.sph(0.7, 1.08, 0.0, 0.08, 0.06, 0.08, 0xf2c94c); b.cyl(0.7, 1.16, 0, 0.012, 0.012, 0.06, 0x8a6a2a);
    stall.add(mesh(b.build()));
  }
  // the stock bench (beside the counter, on the seller's side)
  const bench = new THREE.Group(); bench.name = "stockBench";
  {
    const b = mb();
    b.box(0, 0.24, 0, 1.7, 0.08, 1.2, 0xc89058);
    for (const sx of [-0.75, 0.75]) for (const sz of [-0.5, 0.5]) b.box(sx, 0.11, sz, 0.08, 0.22, 0.08, 0x8a5a30);
    b.box(0, 0.3, 0.62, 1.74, 0.1, 0.04, 0xa06a38); b.box(0, 0.3, -0.62, 1.74, 0.1, 0.04, 0xa06a38);
    bench.add(mesh(b.build()));
  }
  group.add(stall, bench);
  const BENCH_TOP = 0.28;

  // ---------------------------------------------------------------- the golden WIN case (faces +Z) + the trophy
  const caseG = new THREE.Group(); caseG.name = "winCase";
  const lidPivot = new THREE.Group();
  let caseGlass = null;
  {
    const b = mb();
    b.box(0, 0.3, 0, 1.6, 0.6, 1.1, 0xfff6e0);
    b.box(0, 0.62, 0, 1.7, 0.06, 1.2, 0xf2c94c);
    b.box(0, 0.03, 0, 1.75, 0.06, 1.25, 0xf2c94c);
    // the prize inside: a golden star on a stand
    b.cyl(0, 0.75, 0, 0.12, 0.16, 0.2, 0xf2c94c, 0, 0, 0, 10);
    for (let k = 0; k < 5; k++) { const a = (k / 5) * TAU; b.cone(Math.sin(a) * 0.14, 1.2 + Math.cos(a) * 0.14, 0, 0.09, 0.26, 0xffd84d, 0, 0, -a, 4); }
    b.sph(0, 1.2, 0, 0.13, 0.13, 0.07, 0xffe58a);
    // corner posts of the glass
    for (const sx of [-0.7, 0.7]) for (const sz of [-0.48, 0.48]) b.box(sx, 1.15, sz, 0.06, 1.05, 0.06, 0xf2c94c);
    caseG.add(mesh(b.build(), goldMat));
    caseGlass = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.02, 0.96), new THREE.MeshStandardMaterial({ color: 0xf4fbff, emissive: 0x9fd8ff, emissiveIntensity: 0.25, transparent: true, opacity: 0.18, roughness: 0.05, metalness: 0, depthWrite: false }));
    caseGlass.position.set(0, 1.15, 0); caseGlass.renderOrder = 4;
    caseG.add(caseGlass);
    const l = mb();
    l.box(0, 0.03, 0.54, 1.5, 0.06, 1.08, 0xf2c94c);
    l.sph(0, 0.1, 0.54, 0.1, 0.06, 0.1, 0xffe58a);
    lidPivot.add(mesh(l.build(), goldMat));
    lidPivot.position.set(0, 1.68, -0.54);
    caseG.add(lidPivot);
  }
  group.add(caseG);
  // labels: world-space boards facing the camera (they never turn with a prop)
  const labels = [];
  function label(uvRect, w, h, name) {
    const b = mb();
    b.box(0, 0, -0.03, w + 0.08, h + 0.08, 0.04, 0x6a4a2a);
    b.plane(0, 0, 0, w, h, uvRect);
    const m = mesh(b.build(), propMat, false);
    m.name = name; m.rotation.x = -0.32;
    group.add(m); labels.push(m);
    return m;
  }
  const labShack = label(UV_SEEDS, 1.5, 0.375, "labelSeeds");
  const labStall = label(UV_MARKET, 1.5, 0.375, "labelMarket");
  const labCase = label(UV_WIN, 1.5, 0.75, "labelWin");
  for (const m of labels) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1, 6), propMat);
    post.name = "labelPost";
    m.userData.post = post;
  }

  const trophy = new THREE.Group(); trophy.name = "trophy"; trophy.visible = false;
  {
    const b = mb();
    const G = 0xffd24a, G2 = 0xf0b020, D = 0x8a5a08;
    b.cyl(0, 0.15, 0, 0.62, 0.72, 0.3, 0xfff2c0, 0, 0, 0, 16);
    b.cyl(0, 0.33, 0, 0.55, 0.6, 0.06, G2, 0, 0, 0, 16);
    // the big platypus standing on its tail and hind feet
    const pb = (k, ox, oy, oz, up) => {
      b.push(M(ox, oy, oz, up ? -1.2 : 0, 0, 0, k));
      b.sph(0, 0.45, 0, 0.32, 0.26, 0.5, G);           // body
      b.sph(0, 0.5, 0.48, 0.2, 0.18, 0.2, G);           // head
      b.sph(0, 0.46, 0.75, 0.2, 0.05, 0.17, G2, -0.05, 0, 0); // bill
      b.sph(0, 0.4, -0.6, 0.24, 0.05, 0.28, G2, 0.2, 0, 0);  // tail
      for (const s of [-1, 1]) { b.sph(s * 0.09, 0.6, 0.6, 0.04, 0.04, 0.03, D, 0, 0, 0, 6, 4); b.sph(s * 0.28, 0.2, 0.25, 0.08, 0.06, 0.12, G2); b.sph(s * 0.28, 0.2, -0.25, 0.08, 0.06, 0.12, G2); }
      b.pop();
    };
    pb(1.1, 0, 0.55, -0.15, true);
    pb(0.5, 0, 1.5, 0.3, false);
    for (const s of [-1, 1]) b.sph(s * 0.24, 1.3, 0.05, 0.075, 0.3, 0.075, G2, 0.5, 0, s * 0.35);
    trophy.add(mesh(b.build(), goldMat));
  }
  group.add(trophy);

  // ---------------------------------------------------------------- fence + bushes (instanced)
  const fence = (() => {
    const pick = mb();
    pick.box(0, 0.32, 0, 0.12, 0.64, 0.05, 0xfffaf0);
    pick.cone(0, 0.7, 0, 0.085, 0.13, 0xfffaf0, 0, PI / 4, 0, 4);
    const pg = pick.build();
    const rail = mb();
    rail.box(0, 0.22, 0, 1, 0.06, 0.04, 0xf2ead8); rail.box(0, 0.48, 0, 1, 0.06, 0.04, 0xf2ead8);
    const rg = rail.build();
    const pts = [];
    const RX = LAWN_RX - 0.35, RZ = LAWN_RZ - 0.35;
    const gaps = [];
    for (const k in LAYOUTS) for (const p of [LAYOUTS[k].entry, LAYOUTS[k].exit]) gaps.push(Math.atan2(p.x / RX, p.z / RZ));
    const N = 96;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU;
      let skip = false;
      for (const g of gaps) { let d = Math.abs(a - g); if (d > PI) d = TAU - d; if (d < 0.2) skip = true; }
      pts.push({ a, x: Math.sin(a) * RX, z: Math.cos(a) * RZ, skip });
    }
    const pickets = new THREE.InstancedMesh(pg, propMat, N), rails = new THREE.InstancedMesh(rg, propMat, N);
    let np = 0, nr = 0;
    for (let i = 0; i < N; i++) {
      const P = pts[i], Q = pts[(i + 1) % N];
      if (P.skip) continue;
      e.set(0, Math.atan2(Q.x - P.x, Q.z - P.z) + PI / 2, 0); q.setFromEuler(e);
      m4.compose(vp.set(P.x, LAWN_Y, P.z), q, vs.set(1, 1, 1)); pickets.setMatrixAt(np++, m4);
      if (!Q.skip) {
        const L = Math.hypot(Q.x - P.x, Q.z - P.z);
        m4.compose(vp.set((P.x + Q.x) / 2, LAWN_Y, (P.z + Q.z) / 2), q, vs.set(L, 1, 1)); rails.setMatrixAt(nr++, m4);
      }
    }
    pickets.count = np; rails.count = nr;
    pickets.castShadow = rails.castShadow = true;
    pickets.name = "pickets"; rails.name = "rails";
    group.add(pickets, rails);
    return { pickets, rails };
  })();
  {
    const bb = mb();
    bb.sph(0, 0.22, 0, 0.36, 0.28, 0.34, 0x5fae4a, 0, 0, 0, 8, 5);
    bb.sph(0.2, 0.3, 0.1, 0.22, 0.2, 0.22, 0x6cbf52, 0, 0, 0, 7, 4);
    for (let k = 0; k < 5; k++) { const a = k * 1.3; bb.sph(Math.sin(a) * 0.3, 0.3 + (k % 2) * 0.1, Math.cos(a) * 0.28, 0.05, 0.05, 0.05, [0xff7aa8, 0xffe066, 0xffffff, 0xb08cff, 0xff9a4a][k], 0, 0, 0, 4, 3); }
    const g = bb.build();
    const spots = [];
    for (let i = 0; i < 34; i++) {
      const a = (i / 34) * TAU + rnd() * 0.08, r = 0.86 + rnd() * 0.06;
      const x = Math.sin(a) * LAWN_RX * r, z = Math.cos(a) * LAWN_RZ * r;
      let near = false;
      for (const k in LAYOUTS) for (const p of [LAYOUTS[k].entry, LAYOUTS[k].exit]) if (Math.hypot(p.x * 0.85 - x, p.z * 0.85 - z) < 2.2) near = true;
      if (!near) spots.push([x, z, 0.7 + rnd() * 0.6, rnd() * TAU]);
    }
    const bushes = new THREE.InstancedMesh(g, propMat, spots.length);
    spots.forEach((s, i) => { e.set(0, s[3], 0); q.setFromEuler(e); m4.compose(vp.set(s[0], LAWN_Y, s[1]), q, vs.setScalar(s[2])); bushes.setMatrixAt(i, m4); });
    bushes.castShadow = true; bushes.name = "bushes";
    group.add(bushes);
  }

  // ---------------------------------------------------------------- the straw hat (parented to the player's head)
  const hat = (() => {
    const b = mb();
    b.cyl(0, 0, 0, 0.2, 0.21, 0.014, 0xf0d890, 0, 0, 0, 20);
    b.cyl(0, 0.05, 0, 0.09, 0.105, 0.09, 0xe8cc78, 0, 0, 0, 14);
    b.cyl(0, 0.022, 0, 0.108, 0.108, 0.03, 0xe04a5a, 0, 0, 0, 14, true);
    b.sph(0.1, 0.03, 0.04, 0.035, 0.025, 0.02, 0xffe066, 0, 0.5, 0, 6, 4);
    const m = mesh(b.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), true);
    m.name = "strawHat";
    return m;
  })();
  const hatW = new THREE.Vector3();
  let hatOn = null;
  function attachHat(platypus) {
    detachHat();
    const anchor = platypus.crownAnchor || platypus.group;
    anchor.updateWorldMatrix(true, false);
    anchor.getWorldScale(hatW);
    platypus.group.getWorldScale(vs);
    // world size: as big as on a 1-scaled platypus head (the anchor carries the rig's scale)
    const k = (hatW.x > 1e-6 ? vs.x / hatW.x : 1) * 0.95;
    hat.scale.setScalar(k);
    hat.position.set(0, platypus.crownAnchor ? 0.004 * k : 0.62, platypus.crownAnchor ? 0 : 0.35);
    hat.rotation.set(platypus.crownAnchor ? -0.12 : 0, 0, 0);
    anchor.add(hat);
    hatOn = anchor;
  }
  function detachHat() { if (hatOn) { hatOn.remove(hat); hatOn = null; } }

  // ---------------------------------------------------------------- layouts
  let lay = null, layKind = "";
  const slots = [];
  for (let i = 0; i < 12; i++) slots.push({ x: 0, z: 0 });
  function placeLabel(m, x, y, z) {
    m.position.set(x, y, z);
    const post = m.userData.post;
    if (post) { if (!post.parent) group.add(post); post.position.set(x, y / 2, z - 0.06); post.scale.set(1, y, 1); }
  }
  function layout(kind) {
    if (kind === layKind) return lay;
    layKind = kind;
    const L = LAYOUTS[kind];
    shack.position.set(L.shack.x, LAWN_Y - 0.02, L.shack.z); shack.rotation.y = L.shack.ry;
    caseG.position.set(L.case.x, LAWN_Y, L.case.z); caseG.rotation.y = L.case.ry;
    stall.position.set(L.stall.x, LAWN_Y, L.stall.z); stall.rotation.y = L.stall.ry;
    // the bench sits beside the counter on the side the layout asks for (local x), stock slots on it in a 4 x 3 grid
    const s = Math.sin(L.stall.ry), c = Math.cos(L.stall.ry), side = L.stall.bench;
    const bx = L.stall.x + c * side * 2.15, bz = L.stall.z - s * side * 2.15;
    bench.position.set(bx, LAWN_Y, bz); bench.rotation.y = L.stall.ry;
    for (let i = 0; i < 12; i++) {
      const lx = -0.6 + (i % 4) * 0.4, lz = -0.38 + Math.floor(i / 4) * 0.38;
      slots[i].x = bx + c * lx + s * lz; slots[i].z = bz - s * lx + c * lz;
    }
    if (kind === "wide") {
      placeLabel(labShack, L.shack.x, 3.15, L.shack.z + 0.2);
      placeLabel(labStall, L.stall.x + 0.2, 3.0, L.stall.z + 0.2);
      placeLabel(labCase, L.case.x, 2.65, L.case.z - 0.2);
    } else {
      placeLabel(labShack, L.shack.x, 3.15, L.shack.z + 0.2);
      placeLabel(labStall, L.stall.x - 0.2, 2.95, L.stall.z + 0.4);
      placeLabel(labCase, L.case.x, 2.65, L.case.z - 0.2);
    }
    trophy.position.set(L.trophy.x, LAWN_Y, L.trophy.z);
    trophy.scale.setScalar(1.2);
    lay = {
      kind,
      shack: { x: L.shack.x, z: L.shack.z, r: 1.3, h: 1.5, stand: L.shack.stand },
      case: { x: L.case.x, z: L.case.z, r: 1.0, h: 1.2, stand: L.case.stand },
      trophy: L.trophy,
      stall: { x: L.stall.x, z: L.stall.z, r: 1.1, h: 1.0, sell: L.stall.sell, ry: L.stall.ry },
      bench: { x: bx, z: bz },
      queue: L.queue, entry: L.entry, exit: L.exit, bbox: L.bbox, slots, benchY: LAWN_Y + BENCH_TOP,
    };
    return lay;
  }
  layout("wide");

  // ---------------------------------------------------------------- per frame
  let lidK = 0;
  function setLid(k) { lidK = k; lidPivot.rotation.x = -k * 1.9; }
  function update(dt, t, fx0, fz0) {
    U.uTime.value = t;
    cushions.update(dt, 0, 0);
  }

  return {
    group, cushions, heightAt, inLawn, update, layout, get lay() { return lay; },
    PLOTS, setPlot, plotOpen, setPriceTag, rings: ringApi, plants: plantApi,
    shack, stall, bench, caseG, caseGlass, trophy, setLid, get lid() { return lidK; }, fence,
    attachHat, detachHat, hat, U, labels,
  };
}
