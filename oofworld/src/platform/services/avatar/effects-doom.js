// src/platform/services/avatar/effects-doom.js — the three AURAS that Oof's Mountains of
// Doom hands out as level rewards (owner request 2026-12-17). effects.js's createAura()
// gives any spec whose `motion` is one of DOOM_MOTIONS to createDoomAura() here, with the
// same (parent, group, spec, held) contract as effects-boss.js: everything built goes into
// `held` so effects.js's one dispose() frees it, update(dt) runs on SIM ticks from
// rig.update, and nothing allocates per tick.
//
//   desertfog       — Level 2: drifting sun-tinted sand fog (layered soft sprites that
//                     swirl, breathe and fade), two wandering dust devils and a single
//                     Points cloud of blowing sand grains.
//   meteors         — Level 4: small meteors with fire trails keep falling around you and
//                     hit the ground with an impact flash, a shock ring and embers.
//   insanelevitate  — Level 6: you LEVITATE (the rig's body floats and bobs; physics and
//                     the camera are untouched, it is a look), rainbow shapes and music
//                     symbols pour out of you, orbiting coloured light sprites, sweeping
//                     stage beams and a pulsing ground ring — all on the beat of the
//                     music the wearer picked (beat.js), or a steady 128 BPM without it.
//
// Weak-laptop rules (Intel UHD 620 class): every count below is a HARD cap, the big
// particle sets are ONE draw call each (Points), no real lights are added (three.js bakes
// the light count into every shader), and a frame-time governor trims spawn rates and
// visible counts when ticks run slow. A second, third... wearer on screen starts at
// EXTRA_Q, so a room full of them cannot multiply the cost.

import * as THREE from "../../../../assets/vendor/three.module.js";
import { getBeat } from "./beat.js";

export const DOOM_MOTIONS = Object.freeze(["desertfog", "meteors", "insanelevitate"]);

// Hard caps — the most of each thing one aura can ever have alive.
export const DOOM_CAPS = Object.freeze({
  fogPuffs: 16, devils: 2, devilSprites: 11, sandGrains: 220,
  meteors: 5, trailPoints: 10, embers: 48,
  lights: 10, beams: 6, symbols: 26,
});

const EXTRA_Q = 0.5;           // quality for every doom aura after the first on screen
const Q_MIN = 0.3;
const SLOW_TICK_MS = 24;
const FAST_TICK_MS = 19;
const DEFAULT_BPM = 128;
const LIFT = 1.3;              // studs the Insane Levitation raises the body
const LIFT_BOB = 0.28;
const LIFT_BOB_HZ = 0.45;
let liveCount = 0;             // doom auras alive in this page

// ---- shared, process-wide textures (never disposed: a handful of small canvases) ------

function makeCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  return c;
}
let glowTex = null;
function glowTexture() {
  if (glowTex) return glowTex;
  const c = makeCanvas(64, 64);
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.3, "rgba(255,255,255,0.75)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  glowTex = new THREE.CanvasTexture(c);
  return glowTex;
}
// A soft, lumpy fog puff: a dozen overlapping blobs with a seeded layout, so the edge is
// irregular (a perfect radial gradient reads as a "ball", not as fog).
let fogTex = null;
function fogTexture() {
  if (fogTex) return fogTex;
  const c = makeCanvas(128, 128);
  const g = c.getContext("2d");
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 14; i++) {
    const a = rnd() * Math.PI * 2, d = rnd() * 30;
    const x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d * 0.8, r = 26 + rnd() * 30;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, "rgba(255,255,255," + (0.22 + rnd() * 0.18).toFixed(2) + ")");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  }
  fogTex = new THREE.CanvasTexture(c);
  return fogTex;
}
// The beam's fade: bright at the cone's tip (uv.y = 1 after the flip below), gone at the top.
let beamTex = null;
function beamTexture() {
  if (beamTex) return beamTex;
  const c = makeCanvas(4, 64);
  const g = c.getContext("2d");
  const grad = g.createLinearGradient(0, 0, 0, 64);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.5, "rgba(120,120,120,1)");
  grad.addColorStop(1, "rgba(0,0,0,1)");
  g.fillStyle = grad; g.fillRect(0, 0, 4, 64);
  beamTex = new THREE.CanvasTexture(c);
  return beamTex;
}
// White glyphs with a dark outline, so a sprite's colour tints the glyph and the outline
// keeps it readable against snow and sky alike.
const GLYPHS = Object.freeze(["♪", "♫", "♬", "★", "♥", "●", "▲", "◆"]);
const glyphTex = new Map();
function glyphTexture(ch) {
  if (glyphTex.has(ch)) return glyphTex.get(ch);
  const c = makeCanvas(64, 64);
  const g = c.getContext("2d");
  g.font = "bold 50px system-ui, 'Segoe UI Symbol', sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.lineWidth = 6;
  g.strokeStyle = "rgba(20,10,30,0.9)";
  g.strokeText(ch, 32, 35);
  g.fillStyle = "#ffffff";
  g.fillText(ch, 32, 35);
  const tex = new THREE.CanvasTexture(c);
  if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
  glyphTex.set(ch, tex);
  return tex;
}

// ---- small builders (all registered in `held`) -------------------------------------------

function sprite(group, held, color, scale, opts) {
  const o = opts || {};
  const mat = new THREE.SpriteMaterial({
    map: o.map || glowTexture(), color: new THREE.Color(color), transparent: true, depthWrite: false,
    blending: o.normal ? THREE.NormalBlending : THREE.AdditiveBlending, opacity: o.opacity == null ? 1 : o.opacity,
  });
  const s = new THREE.Sprite(mat);
  s.scale.set(scale, scale, 1);
  group.add(s);
  held.sprites.push(s);
  return s;
}
function mesh(group, held, geo, matOpts) {
  const mat = new THREE.MeshBasicMaterial(Object.assign({ transparent: true, depthWrite: false }, matOpts || {}));
  const m = new THREE.Mesh(geo, mat);
  group.add(m);
  held.geometries.push(geo); held.materials.push(mat);
  return m;
}
function points(group, held, n, size, opts) {
  const o = opts || {};
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  geo.setDrawRange(0, n);
  const mat = new THREE.PointsMaterial({
    size, vertexColors: true, transparent: true, depthWrite: false, sizeAttenuation: true,
    map: o.map === null ? null : glowTexture(),
    blending: o.normal ? THREE.NormalBlending : THREE.AdditiveBlending, opacity: o.opacity == null ? 1 : o.opacity,
  });
  const p = new THREE.Points(geo, mat);
  p.frustumCulled = false;
  group.add(p);
  held.geometries.push(geo); held.materials.push(mat);
  return { p, pos, col, geo };
}

// ---- the frame-time governor (same shape as effects-boss.js's) ---------------------------

function governor(isExtra) {
  const base = isExtra ? EXTRA_Q : 1;
  let q = base, last = 0, acc = 0, n = 0, slowFor = 0, fastFor = 0;
  return {
    get q() { return q; },
    tick() {
      const now = (typeof performance !== "undefined" && performance.now) ? performance.now() : 0;
      if (last) { acc += Math.min(250, now - last); n++; }
      last = now;
      if (n < 60) return false;
      const avg = acc / n;
      acc = 0; n = 0;
      if (avg > SLOW_TICK_MS) { slowFor++; fastFor = 0; } else if (avg < FAST_TICK_MS) { fastFor++; slowFor = 0; } else { slowFor = 0; fastFor = 0; }
      if (slowFor >= 2 && q > Q_MIN) { q = Math.max(Q_MIN, q - 0.15); slowFor = 0; return true; }
      if (fastFor >= 5 && q < base) { q = Math.min(base, q + 0.1); fastFor = 0; return true; }
      return false;
    },
  };
}

const rand = (a, b) => a + Math.random() * (b - a);

// =========================================================================================
// LEVEL 2 — Desert Fog. Sand haze that drifts round you in layers: big soft puffs (normal
// blending, so they OCCLUDE like real fog rather than glowing), tinted warm on the sun side
// and dusky on the other, two dust devils spiralling up out of the ground as they wander,
// and a cloud of individual sand grains whipping past in the wind.
// =========================================================================================
function createDesertFog(group, spec, held, gov) {
  const C = DOOM_CAPS;
  const SUN = new THREE.Color("#ffd79a"), SAND = new THREE.Color("#d9b27a"), DUSK = new THREE.Color("#a8794a");
  const sunDir = Math.PI * 0.25;                  // the side the sun lights the fog from
  const haze = sprite(group, held, "#f0c68a", 8, { map: fogTexture(), normal: true, opacity: 0.24 });
  haze.position.y = 1.4;
  const sunGlow = sprite(group, held, "#ffcf80", 3.2, { opacity: 0.16 });
  sunGlow.position.set(Math.cos(sunDir) * 2.6, 3.6, Math.sin(sunDir) * 2.6);

  const puffs = [];
  const tmp = new THREE.Color();
  function respawnPuff(p, fresh) {
    p.ang = Math.random() * Math.PI * 2;
    p.r = rand(1.2, 3.6);
    p.y = rand(0.2, 2.4);
    p.w = rand(0.18, 0.45) * (Math.random() < 0.8 ? 1 : -1);   // most swirl one way
    p.size = rand(2.2, 4.2);
    p.life = rand(4, 7);
    p.age = fresh ? Math.random() * p.life : 0;
    p.max = rand(0.42, 0.66);
    p.spin = rand(-0.25, 0.25);
  }
  for (let i = 0; i < C.fogPuffs; i++) {
    const s = sprite(group, held, "#d9b27a", 2.5, { map: fogTexture(), normal: true, opacity: 0 });
    const p = { s };
    respawnPuff(p, true);
    puffs.push(p);
  }

  const devils = [];
  for (let d = 0; d < C.devils; d++) {
    const parts = [];
    for (let i = 0; i < C.devilSprites; i++) {
      parts.push(sprite(group, held, "#caa06a", 0.4, { map: fogTexture(), normal: true, opacity: 0 }));
    }
    devils.push({ parts, ang: d * Math.PI, R: rand(2.6, 3.6), age: d * 3.5, life: 7, wander: rand(0.15, 0.3) });
  }

  const G = C.sandGrains;
  const grains = points(group, held, G, 0.07, { map: null, normal: true, opacity: 0.9 });
  const gData = [];
  for (let i = 0; i < G; i++) {
    gData.push({ a: Math.random() * Math.PI * 2, r: rand(0.9, 4.2), y: rand(0.05, 2.8), w: rand(1.2, 3.2), ph: Math.random() * 6.28 });
    tmp.copy(SAND).lerp(SUN, Math.random() * 0.6);
    grains.col[i * 3] = tmp.r; grains.col[i * 3 + 1] = tmp.g; grains.col[i * 3 + 2] = tmp.b;
  }
  grains.geo.attributes.color.needsUpdate = true;

  let t = 0;
  function applyQuality() {
    grains.geo.setDrawRange(0, Math.max(40, Math.round(G * gov.q)));
    const keepPuffs = Math.max(6, Math.round(C.fogPuffs * gov.q));
    for (let i = 0; i < puffs.length; i++) puffs[i].s.visible = i < keepPuffs;
    devils[1].off = gov.q < 0.6;
  }
  applyQuality();
  return {
    update(dt) {
      if (gov.tick()) applyQuality();
      t += dt;
      haze.material.opacity = 0.22 + 0.05 * Math.sin(t * 0.4);
      haze.material.rotation += dt * 0.05;
      for (const p of puffs) {
        if (!p.s.visible) continue;
        p.age += dt;
        if (p.age >= p.life) respawnPuff(p, false);
        p.ang += p.w * dt;
        p.y += 0.08 * dt;
        const k = p.age / p.life;
        const x = Math.cos(p.ang) * p.r, z = Math.sin(p.ang) * p.r;
        p.s.position.set(x, p.y, z);
        const sz = p.size * (0.8 + 0.45 * k);
        p.s.scale.set(sz, sz * 0.72, 1);
        p.s.material.opacity = p.max * Math.sin(Math.PI * k);
        p.s.material.rotation += p.spin * dt;
        // facing the sun: warm and bright; the far side: dusky
        const lit = 0.5 + 0.5 * Math.cos(p.ang - sunDir);
        tmp.copy(DUSK).lerp(SAND, Math.min(1, lit * 1.4)).lerp(SUN, Math.max(0, lit - 0.55));
        p.s.material.color.copy(tmp);
      }
      for (let d = 0; d < devils.length; d++) {
        const dv = devils[d];
        dv.age += dt;
        if (dv.age >= dv.life) { dv.age = 0; dv.ang = Math.random() * Math.PI * 2; dv.R = rand(2.4, 3.8); }
        dv.ang += dv.wander * dt;
        const k = dv.age / dv.life;
        const fade = dv.off ? 0 : Math.min(1, Math.sin(Math.PI * k) * 1.6);
        const cx = Math.cos(dv.ang) * dv.R, cz = Math.sin(dv.ang) * dv.R;
        for (let i = 0; i < dv.parts.length; i++) {
          const s = dv.parts[i];
          const h = i / dv.parts.length;
          const rr = 0.12 + 0.75 * h * h;
          const a = t * 7.5 - i * 0.7;
          s.position.set(cx + Math.cos(a) * rr, 0.1 + h * 3.4, cz + Math.sin(a) * rr);
          const sz = 0.45 + 1.1 * h;
          s.scale.set(sz, sz * 0.8, 1);
          s.material.opacity = fade * (0.6 - 0.3 * h);
          s.material.rotation = a;
          s.visible = fade > 0.01;
        }
      }
      const pos = grains.pos;
      const n = grains.geo.drawRange.count;
      for (let i = 0; i < n; i++) {
        const g = gData[i];
        g.a += g.w * dt / Math.max(0.6, g.r);
        const r = g.r + 0.3 * Math.sin(t * 1.7 + g.ph);
        pos[i * 3] = Math.cos(g.a) * r;
        pos[i * 3 + 1] = g.y + 0.25 * Math.sin(t * 2.3 + g.ph);
        pos[i * 3 + 2] = Math.sin(g.a) * r;
      }
      grains.geo.attributes.position.needsUpdate = true;
    },
  };
}

// =========================================================================================
// LEVEL 4 — Falling Meteors. Up to five meteors in the air at once: a dark rock wrapped in
// a fireball glow, dragging a fire trail (one Points cloud for all five trails), slanting
// down onto the ground around you. Each landing flashes, throws a shock ring across the
// ground and sprays embers (a second Points cloud) that arc and die.
// =========================================================================================
function createMeteors(group, spec, held, gov) {
  const C = DOOM_CAPS;
  const M = C.meteors, TR = C.trailPoints, E = C.embers;
  const rockGeo = new THREE.IcosahedronGeometry(0.2, 0);
  held.geometries.push(rockGeo);
  const rockMat = new THREE.MeshBasicMaterial({ color: new THREE.Color("#4a2412") });
  held.materials.push(rockMat);
  const ringGeo = new THREE.RingGeometry(0.75, 1, 28);
  held.geometries.push(ringGeo);
  const trail = points(group, held, M * TR, 0.36);
  const embers = points(group, held, E, 0.14);
  const HOT = new THREE.Color("#ffe48a"), FIRE = new THREE.Color("#ff6a1a"), RED = new THREE.Color("#b3200a");
  const tmp = new THREE.Color();

  const meteors = [];
  for (let i = 0; i < M; i++) {
    const rock = new THREE.Mesh(rockGeo, rockMat);
    group.add(rock);
    const glow = sprite(group, held, "#ff8a2a", 0.95);
    const flash = sprite(group, held, "#ffd27a", 0.1);
    flash.visible = false;
    const ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color("#ff9a3a"), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    held.materials.push(ringMat);
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.visible = false;
    group.add(ring);
    const hist = [];
    for (let k = 0; k < TR; k++) hist.push([0, -999, 0]);
    meteors.push({ rock, glow, flash, ring, hist, head: 0, falling: false, wait: i * 0.45, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, impact: -1, ix: 0, iz: 0 });
  }
  const em = [];
  for (let i = 0; i < E; i++) em.push({ live: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0, life: 1 });
  let emNext = 0;

  function launch(m) {
    const a = Math.random() * Math.PI * 2, r = rand(1.6, 4.2);
    const tx = Math.cos(a) * r, tz = Math.sin(a) * r;
    const from = Math.random() * Math.PI * 2;
    const sx = tx + Math.cos(from) * rand(3, 5.5), sz = tz + Math.sin(from) * rand(3, 5.5), sy = rand(11, 14);
    const dist = Math.hypot(tx - sx, 0 - sy, tz - sz), T = dist / rand(13, 17);
    m.x = sx; m.y = sy; m.z = sz;
    m.vx = (tx - sx) / T; m.vy = (0 - sy) / T; m.vz = (tz - sz) / T;
    m.falling = true;
    for (const h of m.hist) { h[0] = sx; h[1] = sy; h[2] = sz; }
    m.rock.visible = true; m.glow.visible = true;
  }
  function land(m) {
    m.falling = false;
    m.rock.visible = false; m.glow.visible = false;
    m.impact = 0; m.ix = m.x; m.iz = m.z;
    m.flash.visible = true; m.ring.visible = true;
    m.flash.position.set(m.x, 0.35, m.z);
    m.ring.position.set(m.x, 0.06, m.z);
    const count = Math.max(3, Math.round(10 * gov.q));
    for (let i = 0; i < count; i++) {
      const e = em[emNext]; emNext = (emNext + 1) % E;
      const a = Math.random() * Math.PI * 2, sp = rand(1.5, 4);
      e.live = true; e.age = 0; e.life = rand(0.55, 1.1);
      e.x = m.x; e.y = 0.15; e.z = m.z;
      e.vx = Math.cos(a) * sp; e.vz = Math.sin(a) * sp; e.vy = rand(3, 6.5);
    }
    m.wait = rand(0.15, 1.1) / Math.max(0.35, gov.q);
    for (const h of m.hist) h[1] = -999;
  }

  return {
    update(dt) {
      gov.tick();
      const tp = trail.pos, tc = trail.col;
      for (let i = 0; i < M; i++) {
        const m = meteors[i];
        if (m.falling) {
          m.x += m.vx * dt; m.y += m.vy * dt; m.z += m.vz * dt;
          m.rock.position.set(m.x, m.y, m.z);
          m.rock.rotation.x += dt * 5; m.rock.rotation.y += dt * 3.5;
          m.glow.position.set(m.x, m.y, m.z);
          const fl = 0.85 + 0.25 * Math.sin(m.y * 9);
          m.glow.scale.set(fl, fl, 1);
          m.head = (m.head + 1) % TR;
          const h = m.hist[m.head]; h[0] = m.x; h[1] = m.y; h[2] = m.z;
          if (m.y <= 0) land(m);
        } else {
          m.wait -= dt;
          if (m.wait <= 0 && (i < Math.max(2, Math.round(M * gov.q)))) launch(m);
        }
        for (let k = 0; k < TR; k++) {
          const h = m.hist[(m.head - k + TR) % TR];
          const o = (i * TR + k) * 3;
          tp[o] = h[0]; tp[o + 1] = h[1]; tp[o + 2] = h[2];
          const f = m.falling ? 0.85 * (1 - k / TR) : 0;
          tmp.copy(HOT).lerp(FIRE, Math.min(1, k / (TR * 0.4))).lerp(RED, Math.max(0, k / TR - 0.4));
          tc[o] = tmp.r * f; tc[o + 1] = tmp.g * f; tc[o + 2] = tmp.b * f;
        }
        if (m.impact >= 0) {
          m.impact += dt;
          const k = m.impact;
          const fs = 0.4 + 6 * k;
          m.flash.scale.set(fs, fs, 1);
          m.flash.material.opacity = Math.max(0, 1 - k / 0.3);
          const rs = 0.2 + 3.2 * k;
          m.ring.scale.set(rs, rs, rs);
          m.ring.material.opacity = Math.max(0, 0.9 - k / 0.55);
          if (k > 0.6) { m.impact = -1; m.flash.visible = false; m.ring.visible = false; }
        }
      }
      trail.geo.attributes.position.needsUpdate = true;
      trail.geo.attributes.color.needsUpdate = true;
      const ep = embers.pos, ec = embers.col;
      for (let i = 0; i < E; i++) {
        const e = em[i];
        const o = i * 3;
        if (!e.live) { ec[o] = 0; ec[o + 1] = 0; ec[o + 2] = 0; continue; }
        e.age += dt;
        if (e.age >= e.life) { e.live = false; ec[o] = 0; ec[o + 1] = 0; ec[o + 2] = 0; continue; }
        e.vy -= 14 * dt;
        e.x += e.vx * dt; e.y += e.vy * dt; e.z += e.vz * dt;
        if (e.y < 0.03) { e.y = 0.03; e.vy *= -0.3; e.vx *= 0.6; e.vz *= 0.6; }
        ep[o] = e.x; ep[o + 1] = e.y; ep[o + 2] = e.z;
        const k = e.age / e.life;
        tmp.copy(HOT).lerp(FIRE, Math.min(1, k * 2)).lerp(RED, Math.max(0, k * 2 - 1));
        const f = 1 - k;
        ec[o] = tmp.r * f; ec[o + 1] = tmp.g * f; ec[o + 2] = tmp.b * f;
      }
      embers.geo.attributes.position.needsUpdate = true;
      embers.geo.attributes.color.needsUpdate = true;
    },
  };
}

// =========================================================================================
// LEVEL 6 — Insane Levitation. The body floats and bobs; a rainbow ground ring pulses under
// you on every beat; ten coloured light sprites orbit in two counter-rotating rings; six
// stage beams sweep up out of the ring; and rainbow shapes and ♪ ♫ ♬ pour out of your
// chest. The beat comes from beat.js (the song you picked) or a steady 128 BPM.
// =========================================================================================
function createInsaneLevitate(parent, group, spec, held, gov) {
  const C = DOOM_CAPS;
  const body = parent && typeof parent.getObjectByName === "function" ? parent.getObjectByName("OofRigBody") : null;
  const baseY = body ? body.position.y : 0;
  const tmp = new THREE.Color();
  const hue = (h, s, l) => tmp.setHSL(((h % 1) + 1) % 1, s == null ? 1 : s, l == null ? 0.58 : l);

  const ringGeo = new THREE.RingGeometry(1.55, 1.85, 48);
  const ring = mesh(group, held, ringGeo, { blending: THREE.AdditiveBlending, side: THREE.DoubleSide, color: new THREE.Color("#ff36c8") });
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.06;
  const ring2 = mesh(group, held, new THREE.RingGeometry(0.9, 1.02, 40), { blending: THREE.AdditiveBlending, side: THREE.DoubleSide, color: new THREE.Color("#7af0ff") });
  ring2.rotation.x = -Math.PI / 2; ring2.position.y = 0.07;
  const floor = sprite(group, held, "#ff7af0", 4.5, { opacity: 0.35 });
  floor.position.y = 0.25;

  const lights = [];
  for (let i = 0; i < C.lights; i++) {
    const s = sprite(group, held, "#ffffff", 0.6);
    lights.push({ s, ring: i % 2, ph: (i / C.lights) * Math.PI * 2, h: 1.4 + (i % 5) * 0.75 });
  }

  const beamGeo = new THREE.ConeGeometry(0.6, 7, 14, 1, true);
  beamGeo.translate(0, -3.5, 0);           // tip at the origin...
  beamGeo.rotateX(Math.PI);                // ...and the cone opening UPWARD from it
  held.geometries.push(beamGeo);
  const beams = [];
  for (let i = 0; i < C.beams; i++) {
    const mat = new THREE.MeshBasicMaterial({ map: beamTexture(), color: new THREE.Color("#ffffff"), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, opacity: 0.2 });
    held.materials.push(mat);
    const pivot = new THREE.Group();
    const a = (i / C.beams) * Math.PI * 2;
    pivot.position.set(Math.cos(a) * 1.7, 0.08, Math.sin(a) * 1.7);
    const m = new THREE.Mesh(beamGeo, mat);
    pivot.add(m);
    group.add(pivot);
    beams.push({ pivot, m, a });
  }

  const SYM = C.symbols;
  const syms = [];
  for (let i = 0; i < SYM; i++) {
    const ch = GLYPHS[i % GLYPHS.length];
    const s = sprite(group, held, "#ffffff", 0.5, { map: glyphTexture(ch), normal: true, opacity: 0 });
    s.visible = false;
    syms.push({ s, live: false, age: 0, life: 1.8, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, spin: 0, h: 0, size: 0.5 });
  }
  let symNext = 0, spawnDebt = 0, lastBeatInt = -1, t = 0, lift = 0;

  function emit(n, y) {
    for (let k = 0; k < n; k++) {
      const p = syms[symNext]; symNext = (symNext + 1) % SYM;
      const a = Math.random() * Math.PI * 2, sp = rand(2.2, 4);
      p.live = true; p.age = 0; p.life = rand(1.4, 2.1);
      p.x = 0; p.y = y; p.z = 0;
      p.vx = Math.cos(a) * sp; p.vz = Math.sin(a) * sp; p.vy = rand(1.2, 3.2);
      p.spin = rand(-3, 3); p.h = Math.random(); p.size = rand(0.6, 0.95);
      p.s.visible = true;
    }
  }

  function applyQuality() {
    const keepLights = Math.max(4, Math.round(C.lights * gov.q));
    lights.forEach((l, i) => { l.s.visible = i < keepLights; });
    const keepBeams = gov.q < 0.55 ? 3 : C.beams;
    beams.forEach((b, i) => { b.pivot.visible = i < keepBeams; });
  }
  applyQuality();

  return {
    update(dt) {
      if (gov.tick()) applyQuality();
      t += dt;
      const src = getBeat();
      const beat = src ? src.beat : t * DEFAULT_BPM / 60;
      const bf = ((beat % 1) + 1) % 1;
      const pulse = Math.exp(-bf * 5.5);              // a sharp hit on the beat, then decay
      const bar = Math.floor(beat / 4);
      const downbeat = Math.floor(beat) % 4 === 0;

      lift = Math.min(1, lift + dt / 0.8);
      const ease = lift * lift * (3 - 2 * lift);
      const y = ease * LIFT + LIFT_BOB * Math.sin(2 * Math.PI * LIFT_BOB_HZ * t);
      if (body) body.position.y = baseY + y;

      const hb = t * 0.12 + bar * 0.17;
      ring.material.color.copy(hue(hb));
      ring.material.opacity = 0.45 + 0.55 * pulse;
      const rs = 1 + 0.22 * pulse;
      ring.scale.set(rs, rs, rs);
      ring2.material.color.copy(hue(hb + 0.5));
      ring2.material.opacity = 0.35 + 0.5 * pulse;
      ring2.rotation.z = -t * 0.8;
      floor.material.color.copy(hue(hb + 0.25, 1, 0.6));
      floor.material.opacity = 0.18 + 0.3 * pulse;

      for (let i = 0; i < lights.length; i++) {
        const l = lights[i];
        if (!l.s.visible) continue;
        const dir = l.ring ? -1 : 1;
        const a = l.ph + dir * t * (l.ring ? 1.9 : 1.3);
        const r = l.ring ? 2.6 : 2.05;
        l.s.position.set(Math.cos(a) * r, y + l.h + 0.35 * Math.sin(t * 2 + i), Math.sin(a) * r);
        l.s.material.color.copy(hue(i / lights.length + t * 0.25));
        const sc = 0.65 + 0.85 * pulse;
        l.s.scale.set(sc, sc, 1);
      }

      for (let i = 0; i < beams.length; i++) {
        const b = beams[i];
        if (!b.pivot.visible) continue;
        b.pivot.rotation.set(0.42 * Math.sin(t * 1.1 + i * 1.3), 0, 0.42 * Math.cos(t * 0.9 + i * 0.7));
        b.m.material.color.copy(hue(i / beams.length + t * 0.18));
        b.m.material.opacity = (downbeat ? 0.16 : 0.1) + 0.3 * pulse;
      }

      const beatInt = Math.floor(beat);
      if (beatInt !== lastBeatInt) {
        if (lastBeatInt >= 0) emit(Math.max(1, Math.round((downbeat ? 4 : 2) * gov.q)), y + 3);
        lastBeatInt = beatInt;
      }
      spawnDebt += 9 * gov.q * dt;
      while (spawnDebt >= 1) { spawnDebt -= 1; emit(1, y + 3); }
      for (const p of syms) {
        if (!p.live) continue;
        p.age += dt;
        if (p.age >= p.life) { p.live = false; p.s.visible = false; continue; }
        p.vy -= 1.2 * dt;
        p.vx *= 1 - 0.6 * dt; p.vz *= 1 - 0.6 * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        p.s.position.set(p.x, p.y, p.z);
        p.s.material.rotation += p.spin * dt;
        p.s.material.color.copy(hue(p.h + t * 0.5, 1, 0.62));
        const k = p.age / p.life;
        const sc = p.size * (1 + 0.25 * pulse) * Math.min(1, p.age / 0.15);
        p.s.scale.set(sc, sc, 1);
        p.s.material.opacity = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
      }
    },
    release() {
      if (body) body.position.y = baseY;
    },
  };
}

// createDoomAura(parent, group, spec, held) -> mover { update(dt), release() } | null
export function createDoomAura(parent, group, spec, held) {
  if (!DOOM_MOTIONS.includes(spec.motion)) return null;
  const gov = governor(liveCount > 0);
  liveCount++;
  let m;
  if (spec.motion === "desertfog") m = createDesertFog(group, spec, held, gov);
  else if (spec.motion === "meteors") m = createMeteors(group, spec, held, gov);
  else m = createInsaneLevitate(parent, group, spec, held, gov);
  const inner = m.release;
  let released = false;
  m.release = () => {
    if (released) return;
    released = true;
    liveCount = Math.max(0, liveCount - 1);
    if (typeof inner === "function") inner();
  };
  m.quality = () => gov.q;
  return m;
}

// For the smoke scenario: how many doom auras are alive in this page.
export function doomAuraCount() {
  return liveCount;
}
