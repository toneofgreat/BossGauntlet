// src/platform/cmdbuilder/fx.js — the CMD String Builder's visual effects: two pooled
// particle systems (one additive for light — fire, sparks, glitter, notes — and one
// alpha-blended for matter — smoke, feathers, confetti, leaves), a pool of explosion
// flashes and shockwave rings, the rainbow aura, and rock mode's lightning.
//
// Performance on integrated graphics was a requirement, so every particle in the world is
// ONE draw call per system: a fixed-size THREE.Points buffer with a tiny shader that reads
// its sprite from a 4x4 glyph atlas painted once on a canvas. Dead particles are compacted
// out every frame and the draw range shrinks with them; nothing is allocated while playing.
// The engine's point-light pool is never touched (ARCHITECTURE §6 rule 3 — a light that
// joined the scene would recompile every material); glow is additive blending instead.

export const TILE = Object.freeze({
  glow: 0, spark: 1, note: 2, notes: 3, heart: 4, star: 5, leaf: 6, bubble: 7,
  smoke: 8, flame: 9, confetti: 10, feather: 11, ring: 12, sparkle: 13, chunk: 14, drop: 15,
});

function paintAtlas() {
  const S = 64;
  const c = document.createElement("canvas");
  c.width = S * 4; c.height = S * 4;
  const g = c.getContext("2d");
  const cell = (i, fn) => { const x = (i % 4) * S, y = Math.floor(i / 4) * S; g.save(); g.translate(x + S / 2, y + S / 2); fn(); g.restore(); };
  const radial = (r0, stops) => { const gr = g.createRadialGradient(0, 0, 0, 0, 0, r0); for (const [o, col] of stops) gr.addColorStop(o, col); return gr; };
  cell(TILE.glow, () => { g.fillStyle = radial(31, [[0, "rgba(255,255,255,1)"], [0.35, "rgba(255,255,255,0.55)"], [1, "rgba(255,255,255,0)"]]); g.fillRect(-32, -32, 64, 64); });
  cell(TILE.spark, () => {
    g.fillStyle = radial(30, [[0, "rgba(255,255,255,1)"], [0.2, "rgba(255,255,255,0.7)"], [1, "rgba(255,255,255,0)"]]);
    g.beginPath(); for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; const r = i % 2 ? 5 : 30; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.fill();
  });
  const glyph = (ch, size) => { g.fillStyle = "#fff"; g.font = `bold ${size}px serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.shadowColor = "rgba(255,255,255,0.8)"; g.shadowBlur = 6; g.fillText(ch, 0, 2); };
  cell(TILE.note, () => glyph("♪", 50));
  cell(TILE.notes, () => glyph("♫", 50));
  cell(TILE.heart, () => {
    g.fillStyle = "#fff"; g.beginPath(); g.moveTo(0, 22);
    g.bezierCurveTo(-34, -2, -18, -30, 0, -12); g.bezierCurveTo(18, -30, 34, -2, 0, 22); g.fill();
  });
  cell(TILE.star, () => { g.fillStyle = "#fff"; g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i / 10) * Math.PI * 2; const r = i % 2 ? 11 : 27; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.fill(); });
  cell(TILE.leaf, () => {
    g.rotate(-0.6); g.fillStyle = "#fff"; g.beginPath(); g.moveTo(0, -26); g.quadraticCurveTo(22, 0, 0, 26); g.quadraticCurveTo(-22, 0, 0, -26); g.fill();
    g.strokeStyle = "rgba(0,0,0,0.25)"; g.lineWidth = 2; g.beginPath(); g.moveTo(0, -22); g.lineTo(0, 24); g.stroke();
  });
  cell(TILE.bubble, () => {
    g.strokeStyle = "rgba(255,255,255,0.9)"; g.lineWidth = 3; g.beginPath(); g.arc(0, 0, 25, 0, Math.PI * 2); g.stroke();
    g.fillStyle = "rgba(255,255,255,0.15)"; g.fill();
    g.fillStyle = "rgba(255,255,255,0.9)"; g.beginPath(); g.ellipse(-9, -10, 6, 3.5, -0.7, 0, Math.PI * 2); g.fill();
  });
  cell(TILE.smoke, () => {
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2, r = 9;
      g.fillStyle = radial(20, [[0, "rgba(255,255,255,0.5)"], [1, "rgba(255,255,255,0)"]]);
      g.save(); g.translate(Math.cos(a) * r, Math.sin(a) * r); g.fillRect(-22, -22, 44, 44); g.restore();
    }
    g.fillStyle = radial(26, [[0, "rgba(255,255,255,0.6)"], [1, "rgba(255,255,255,0)"]]); g.fillRect(-32, -32, 64, 64);
  });
  cell(TILE.flame, () => {
    const gr = g.createRadialGradient(0, 8, 2, 0, 4, 28);
    gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.5, "rgba(255,255,255,0.6)"); gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr; g.beginPath(); g.moveTo(0, -30); g.quadraticCurveTo(22, 4, 0, 28); g.quadraticCurveTo(-22, 4, 0, -30); g.fill();
  });
  cell(TILE.confetti, () => { g.fillStyle = "#fff"; g.fillRect(-14, -8, 28, 16); });
  cell(TILE.feather, () => {
    g.rotate(0.5); g.fillStyle = "#fff"; g.beginPath(); g.moveTo(0, -28); g.quadraticCurveTo(14, -4, 3, 26); g.lineTo(-3, 26); g.quadraticCurveTo(-14, -4, 0, -28); g.fill();
    g.strokeStyle = "rgba(0,0,0,0.35)"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, -26); g.lineTo(0, 28); g.stroke();
    for (let k = -20; k < 20; k += 6) { g.beginPath(); g.moveTo(0, k); g.lineTo(8, k + 5); g.moveTo(0, k); g.lineTo(-8, k + 5); g.stroke(); }
  });
  cell(TILE.ring, () => { g.strokeStyle = "#fff"; g.lineWidth = 5; g.shadowColor = "#fff"; g.shadowBlur = 8; g.beginPath(); g.arc(0, 0, 22, 0, Math.PI * 2); g.stroke(); });
  cell(TILE.sparkle, () => {
    g.fillStyle = "#fff"; g.beginPath();
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; const r = i % 2 ? 4 : (i % 4 ? 16 : 30); g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    g.closePath(); g.fill();
  });
  cell(TILE.chunk, () => { g.fillStyle = "#fff"; g.beginPath(); g.moveTo(-14, -10); g.lineTo(10, -16); g.lineTo(16, 6); g.lineTo(-4, 16); g.lineTo(-16, 4); g.closePath(); g.fill(); g.fillStyle = "rgba(0,0,0,0.3)"; g.fillRect(-4, -4, 12, 10); });
  cell(TILE.drop, () => { g.fillStyle = "#fff"; g.beginPath(); g.moveTo(0, -24); g.quadraticCurveTo(18, 6, 0, 22); g.quadraticCurveTo(-18, 6, 0, -24); g.fill(); });
  return c;
}

const VERT = `
attribute float aSize; attribute vec4 aColor; attribute float aTile; attribute float aRot;
uniform float uScale;
varying vec4 vColor; varying float vTile; varying float vRot;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(aSize * uScale / max(0.2, -mv.z), 0.0, 256.0);
  vColor = aColor; vTile = aTile; vRot = aRot;
}`;
const FRAG = `
uniform sampler2D uMap;
varying vec4 vColor; varying float vTile; varying float vRot;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  float c = cos(vRot), s = sin(vRot);
  p = vec2(c * p.x - s * p.y, s * p.x + c * p.y) + 0.5;
  if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0) discard;
  float tx = mod(vTile, 4.0);
  float ty = floor(vTile / 4.0 + 0.001);
  vec2 uv = vec2((tx + p.x) / 4.0, 1.0 - (ty + p.y) / 4.0);
  vec4 t = texture2D(uMap, uv);
  gl_FragColor = vec4(vColor.rgb * t.rgb, vColor.a * t.a);
  if (gl_FragColor.a < 0.004) discard;
}`;

function hexRgb(hex) {
  const n = parseInt(String(hex).slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
export { hexRgb };
export function hsl(h, s, l) {
  h = ((h % 1) + 1) % 1;
  const k = (n) => (n + h * 12) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0), f(8), f(4)];
}

function createSystem(THREE, scene, atlasTex, max, additive) {
  const pos = new Float32Array(max * 3);
  const col = new Float32Array(max * 4);
  const size = new Float32Array(max);
  const tile = new Float32Array(max);
  const rot = new Float32Array(max);
  // CPU-side state, struct-of-arrays.
  const vel = new Float32Array(max * 3);
  const life = new Float32Array(max);
  const age = new Float32Array(max);
  const s0 = new Float32Array(max);
  const s1 = new Float32Array(max);
  const a0 = new Float32Array(max);
  const grav = new Float32Array(max);
  const drag = new Float32Array(max);
  const spin = new Float32Array(max);
  const rgb0 = new Float32Array(max * 3);
  const rgb1 = new Float32Array(max * 3);
  let count = 0;

  const geo = new THREE.BufferGeometry();
  const attr = (arr, n) => { const a = new THREE.BufferAttribute(arr, n); a.setUsage(THREE.DynamicDrawUsage); return a; };
  geo.setAttribute("position", attr(pos, 3));
  geo.setAttribute("aColor", attr(col, 4));
  geo.setAttribute("aSize", attr(size, 1));
  geo.setAttribute("aTile", attr(tile, 1));
  geo.setAttribute("aRot", attr(rot, 1));
  geo.setDrawRange(0, 0);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: atlasTex }, uScale: { value: 600 } },
    vertexShader: VERT, fragmentShader: FRAG,
    transparent: true, depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = additive ? 20 : 19;
  points.name = additive ? "CmdFxAdd" : "CmdFxMix";
  scene.add(points);

  function emit(o) {
    if (count >= max) return false;
    const i = count++;
    pos[i * 3] = o.p[0]; pos[i * 3 + 1] = o.p[1]; pos[i * 3 + 2] = o.p[2];
    const v = o.v || [0, 0, 0];
    vel[i * 3] = v[0]; vel[i * 3 + 1] = v[1]; vel[i * 3 + 2] = v[2];
    const c0 = o.c || [1, 1, 1];
    const c1 = o.c1 || c0;
    rgb0[i * 3] = c0[0]; rgb0[i * 3 + 1] = c0[1]; rgb0[i * 3 + 2] = c0[2];
    rgb1[i * 3] = c1[0]; rgb1[i * 3 + 1] = c1[1]; rgb1[i * 3 + 2] = c1[2];
    life[i] = o.life || 1; age[i] = 0;
    s0[i] = o.s == null ? 1 : o.s; s1[i] = o.s1 == null ? s0[i] : o.s1;
    a0[i] = o.a == null ? 1 : o.a;
    grav[i] = o.g || 0; drag[i] = o.drag || 0;
    tile[i] = o.t || 0; rot[i] = o.r == null ? Math.random() * 6.283 : o.r; spin[i] = o.spin || 0;
    return true;
  }

  function copy(dst, src) {
    pos[dst * 3] = pos[src * 3]; pos[dst * 3 + 1] = pos[src * 3 + 1]; pos[dst * 3 + 2] = pos[src * 3 + 2];
    vel[dst * 3] = vel[src * 3]; vel[dst * 3 + 1] = vel[src * 3 + 1]; vel[dst * 3 + 2] = vel[src * 3 + 2];
    for (let k = 0; k < 3; k++) { rgb0[dst * 3 + k] = rgb0[src * 3 + k]; rgb1[dst * 3 + k] = rgb1[src * 3 + k]; }
    life[dst] = life[src]; age[dst] = age[src]; s0[dst] = s0[src]; s1[dst] = s1[src]; a0[dst] = a0[src];
    grav[dst] = grav[src]; drag[dst] = drag[src]; tile[dst] = tile[src]; rot[dst] = rot[src]; spin[dst] = spin[src];
  }

  function update(dt) {
    let i = 0;
    while (i < count) {
      age[i] += dt;
      if (age[i] >= life[i]) { count--; if (i !== count) copy(i, count); continue; }
      const k = age[i] / life[i];
      const d = Math.max(0, 1 - drag[i] * dt);
      vel[i * 3] *= d; vel[i * 3 + 1] = vel[i * 3 + 1] * d - grav[i] * dt; vel[i * 3 + 2] *= d;
      pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      size[i] = s0[i] + (s1[i] - s0[i]) * k;
      rot[i] += spin[i] * dt;
      for (let c = 0; c < 3; c++) col[i * 4 + c] = rgb0[i * 3 + c] + (rgb1[i * 3 + c] - rgb0[i * 3 + c]) * k;
      // fade in over the first 8% of life, out over the last 40%
      const fade = Math.min(1, k / 0.08) * Math.min(1, (1 - k) / 0.4);
      col[i * 4 + 3] = a0[i] * fade;
      i++;
    }
    geo.setDrawRange(0, count);
    for (const name of ["position", "aColor", "aSize", "aTile", "aRot"]) geo.attributes[name].needsUpdate = true;
  }

  return {
    emit, update, count: () => count,
    setScale(v) { mat.uniforms.uScale.value = v; },
    clear() { count = 0; geo.setDrawRange(0, 0); },
    dispose() { scene.remove(points); geo.dispose(); mat.dispose(); },
  };
}

const RAND = () => Math.random() * 2 - 1;

// createFx(THREE, scene) — everything visual that is not a held model.
export function createFx(THREE, scene) {
  const atlas = new THREE.CanvasTexture(paintAtlas());
  atlas.generateMipmaps = true;
  const add = createSystem(THREE, scene, atlas, 1800, true);
  const mix = createSystem(THREE, scene, atlas, 900, false);

  // Flash spheres and shockwave rings, pooled.
  const flashGeo = new THREE.SphereGeometry(1, 16, 12);
  const ringGeo = new THREE.RingGeometry(0.82, 1, 48);
  const flashes = [];
  const rings = [];
  for (let i = 0; i < 6; i++) {
    const fm = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    const f = new THREE.Mesh(flashGeo, fm); f.visible = false; f.renderOrder = 21; scene.add(f);
    flashes.push({ mesh: f, t: 0, life: 0, size: 1 });
    const rm = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const r = new THREE.Mesh(ringGeo, rm); r.visible = false; r.rotation.x = -Math.PI / 2; r.renderOrder = 21; scene.add(r);
    rings.push({ mesh: r, t: 0, life: 0, size: 1 });
  }
  let fi = 0, ri = 0;
  function flash(at, size, color) {
    const f = flashes[fi++ % flashes.length];
    f.mesh.position.set(at[0], at[1], at[2]); f.mesh.material.color.setRGB(color[0], color[1], color[2]);
    f.t = 0; f.life = 0.32; f.size = size; f.mesh.visible = true;
  }
  function ring(at, size, color, life = 0.6) {
    const r = rings[ri++ % rings.length];
    r.mesh.position.set(at[0], at[1] + 0.2, at[2]); r.mesh.material.color.setRGB(color[0], color[1], color[2]);
    r.t = 0; r.life = life; r.size = size; r.mesh.visible = true;
  }

  // Rock mode's lightning: a few jagged line strips, regenerated many times a second.
  const BOLT_SEGS = 10, BOLTS = 4;
  const boltPos = new Float32Array(BOLTS * BOLT_SEGS * 2 * 3);
  const boltGeo = new THREE.BufferGeometry();
  boltGeo.setAttribute("position", new THREE.BufferAttribute(boltPos, 3).setUsage(THREE.DynamicDrawUsage));
  boltGeo.setDrawRange(0, 0);
  const boltMat = new THREE.LineBasicMaterial({ color: 0xbff4ff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
  const bolts = new THREE.LineSegments(boltGeo, boltMat);
  bolts.frustumCulled = false; bolts.renderOrder = 22;
  scene.add(bolts);
  let boltsUsed = 0;
  function bolt(from, to, jag = 0.8) {
    if (boltsUsed >= BOLTS) return;
    const base = boltsUsed * BOLT_SEGS * 6;
    let px = from[0], py = from[1], pz = from[2];
    for (let s = 1; s <= BOLT_SEGS; s++) {
      const k = s / BOLT_SEGS;
      const j = s === BOLT_SEGS ? 0 : jag;
      const nx = from[0] + (to[0] - from[0]) * k + RAND() * j, ny = from[1] + (to[1] - from[1]) * k + RAND() * j, nz = from[2] + (to[2] - from[2]) * k + RAND() * j;
      const o = base + (s - 1) * 6;
      boltPos[o] = px; boltPos[o + 1] = py; boltPos[o + 2] = pz; boltPos[o + 3] = nx; boltPos[o + 4] = ny; boltPos[o + 5] = nz;
      px = nx; py = ny; pz = nz;
    }
    boltsUsed++;
  }

  function burst(at, n, o) {
    for (let i = 0; i < n; i++) {
      const sp = (o.speed || 10) * (0.35 + Math.random() * 0.65);
      const dir = [RAND(), RAND() * (o.flat ? 0.3 : 1) + (o.up || 0), RAND()];
      const l = Math.hypot(dir[0], dir[1], dir[2]) || 1;
      const sys = o.mix ? mix : add;
      sys.emit({
        p: [at[0] + RAND() * (o.spread || 0), at[1] + RAND() * (o.spread || 0), at[2] + RAND() * (o.spread || 0)],
        v: [dir[0] / l * sp, dir[1] / l * sp, dir[2] / l * sp],
        c: typeof o.c === "function" ? o.c(i) : o.c, c1: typeof o.c1 === "function" ? o.c1(i) : o.c1,
        life: (o.life || 1) * (0.6 + Math.random() * 0.6), s: o.s, s1: o.s1, a: o.a, g: o.g, drag: o.drag,
        t: Array.isArray(o.t) ? o.t[i % o.t.length] : o.t, spin: (o.spin || 0) * RAND(),
      });
    }
  }

  // explode(at, { size, mode, palette, kind }) — a full explosion. `kind` is the weapon.
  function explode(at, o = {}) {
    const size = o.size || 1;
    const pal = o.palette || { primary: "#ff7a1a", secondary: "#ffd34a", accent: "#ffffff" };
    const P = hexRgb(pal.primary), S2 = hexRgb(pal.secondary), A = hexRgb(pal.accent || "#ffffff");
    const fire = [1, 0.55, 0.12], hot = [1, 0.92, 0.6];
    flash(at, 3.2 * size, hot);
    ring(at, 9 * size, P, 0.55);
    ring(at, 6 * size, S2, 0.8);
    if (o.kind === "turkey") {
      burst(at, 26, { mix: true, t: TILE.feather, c: () => (Math.random() < 0.5 ? [0.55, 0.36, 0.2] : [0.95, 0.92, 0.85]), life: 2.2, s: 0.9, s1: 0.7, speed: 9, up: 0.8, g: 4, drag: 1.6, spin: 4 });
      burst(at, 18, { mix: true, t: TILE.drop, c: [0.62, 0.36, 0.1], life: 0.9, s: 0.45, speed: 12, up: 0.6, g: 30, spin: 0 });
      burst(at, 12, { t: TILE.glow, c: [1, 0.75, 0.35], c1: [0.6, 0.2, 0.05], life: 0.5, s: 2.2, s1: 3.5, speed: 3 });
      burst(at, 8, { mix: true, t: TILE.smoke, c: [0.85, 0.82, 0.78], life: 1.6, s: 2, s1: 4.5, a: 0.55, speed: 2, up: 0.8, drag: 1.2 });
      return;
    }
    burst(at, Math.round(26 * size), { t: TILE.flame, c: hot, c1: fire, life: 0.7, s: 2.4 * size, s1: 4.2 * size, speed: 9 * size, up: 0.4, drag: 2.5, spin: 2 });
    burst(at, Math.round(14 * size), { t: TILE.glow, c: P, c1: [0.2, 0.05, 0], life: 0.6, s: 3 * size, s1: 5 * size, speed: 5 * size, drag: 2 });
    burst(at, Math.round(30 * size), { t: TILE.spark, c: hot, c1: S2, life: 1.1, s: 0.55, s1: 0.2, speed: 26 * size, up: 0.5, g: 30, drag: 0.4 });
    burst(at, Math.round(16 * size), { mix: true, t: TILE.smoke, c: [0.32, 0.3, 0.3], c1: [0.55, 0.53, 0.52], life: 2.4, s: 2.6 * size, s1: 7 * size, a: 0.7, speed: 4 * size, up: 0.9, g: -2.2, drag: 1.4, spin: 0.8 });
    burst(at, Math.round(12 * size), { mix: true, t: TILE.chunk, c: [0.24, 0.22, 0.2], life: 1.4, s: 0.5, speed: 18 * size, up: 1.2, g: 45, spin: 8 });
    // Each mode signs its blasts.
    if (o.mode === "jazz") burst(at, 14, { t: [TILE.note, TILE.notes], c: () => (Math.random() < 0.5 ? P : S2), life: 1.8, s: 1.4, s1: 1.0, speed: 6, up: 1.2, g: -1.5, drag: 1.2, spin: 1.5 });
    else if (o.mode === "pop") {
      burst(at, 40, { mix: true, t: TILE.confetti, c: (i) => hsl(i * 0.137, 0.95, 0.6), life: 2.6, s: 0.5, speed: 16, up: 1.4, g: 10, drag: 1.8, spin: 9 });
      burst(at, 12, { t: [TILE.heart, TILE.star], c: () => (Math.random() < 0.5 ? P : A), life: 1.6, s: 1.5, s1: 0.6, speed: 8, up: 0.8, drag: 1.5, spin: 2 });
    } else if (o.mode === "rock") {
      burst(at, 18, { t: TILE.flame, c: [1, 0.3, 0.05], c1: [0.3, 0, 0], life: 1.2, s: 3 * size, s1: 1.5, speed: 6, up: 1.5, g: -6, drag: 1 });
      for (let i = 0; i < 3; i++) boltReqs.push({ from: at.slice(), to: [at[0] + RAND() * 8, at[1] + 4 + Math.random() * 6, at[2] + RAND() * 8], jag: 1.2, life: 0.3 });
    } else if (o.mode === "chill") {
      burst(at, 22, { t: TILE.bubble, c: A, life: 3, s: 1.2, s1: 1.8, speed: 5, up: 1.5, g: -3, drag: 1.4, spin: 0.5 });
    }
  }

  const boltReqs = [];
  let camScale = 600;

  function update(dt, camera, renderer) {
    if (camera && renderer) {
      const h = renderer.getDrawingBufferSize ? renderer.getDrawingBufferSize(tmpV2).y : 800;
      camScale = h / (2 * Math.tan((camera.fov * Math.PI) / 360));
    }
    add.setScale(camScale); mix.setScale(camScale);
    add.update(dt); mix.update(dt);
    for (const f of flashes) {
      if (!f.mesh.visible) continue;
      f.t += dt;
      const k = f.t / f.life;
      if (k >= 1) { f.mesh.visible = false; continue; }
      f.mesh.scale.setScalar(f.size * (0.4 + k * 0.9));
      f.mesh.material.opacity = 0.9 * (1 - k) * (1 - k);
    }
    for (const r of rings) {
      if (!r.mesh.visible) continue;
      r.t += dt;
      const k = r.t / r.life;
      if (k >= 1) { r.mesh.visible = false; continue; }
      const e = 1 - (1 - k) * (1 - k);
      r.mesh.scale.setScalar(0.3 + r.size * e);
      r.mesh.material.opacity = 0.85 * (1 - k);
    }
    boltsUsed = 0;
    for (let i = boltReqs.length - 1; i >= 0; i--) {
      const b = boltReqs[i];
      bolt(b.from, b.to, b.jag);
      b.life -= dt;
      if (b.life <= 0) boltReqs.splice(i, 1);
    }
    boltGeo.setDrawRange(0, boltsUsed * BOLT_SEGS * 2);
    if (boltsUsed) { boltGeo.attributes.position.needsUpdate = true; boltMat.opacity = 0.5 + Math.random() * 0.5; }
  }
  const tmpV2 = new THREE.Vector2();

  return {
    add, mix, burst, explode, flash, ring, TILE,
    // A held lightning bolt (the aura's): drawn for this frame only.
    bolt(from, to, jag) { if (boltReqs.length < BOLTS) boltReqs.push({ from: from.slice(), to: to.slice(), jag: jag || 0.8, life: 0.0001 }); },
    update,
    clear() { add.clear(); mix.clear(); },
    dispose() {
      add.dispose(); mix.dispose(); atlas.dispose();
      for (const f of flashes) { scene.remove(f.mesh); f.mesh.material.dispose(); }
      for (const r of rings) { scene.remove(r.mesh); r.mesh.material.dispose(); }
      flashGeo.dispose(); ringGeo.dispose();
      scene.remove(bolts); boltGeo.dispose(); boltMat.dispose();
    },
  };
}
