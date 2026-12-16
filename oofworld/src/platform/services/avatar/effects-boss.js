// src/platform/services/avatar/effects-boss.js — the six Speed Simulator boss auras
// (owner request 2026-12-15). effects.js's createAura() hands any spec whose `motion` is
// one of BOSS_MOTIONS to createBossAura() here, with the same (parent, group, spec, held)
// contract as its own bespoke `timewarp` and `killstreak` motions: everything built goes
// into `held` so the one dispose() in effects.js frees it, and update(dt) runs on SIM
// ticks from rig.update.
//
// Three styles per boss (Turbo Titan / Comet Colossus):
//   classic  — nitroblaze / rainbowhalo: the look most players ask for, a glowing flame
//              ring and a rainbow ring. Light: under 80 sprites.
//   detailed — grandprix / cometcrown: as busy as the Killstreak aura — a dozen moving
//              systems each, canvas-painted dials and sigils, hundreds of motes.
//   heavy    — lightspeed / cosmicstorm: deliberately enormous (a 14-28 stud footprint,
//              thousands of streaks/stars and hundreds of instanced rocks) but built so
//              integrated graphics keep their frame rate: every big set is ONE draw call
//              (Points, LineSegments, InstancedMesh), counts are hard-capped, and a quality
//              governor trims them (setDrawRange / instance count) when frames run slow or
//              when more than one heavy aura is on screen (a second, third... wearer draws
//              at HEAVY_EXTRA_Q). Nothing allocates per tick.

import * as THREE from "../../../../assets/vendor/three.module.js";

export const BOSS_MOTIONS = Object.freeze(["nitroblaze", "rainbowhalo", "grandprix", "cometcrown", "lightspeed", "cosmicstorm"]);

const HEAVY_EXTRA_Q = 0.3;     // quality for every heavy aura after the first on screen
const Q_MIN = 0.25;            // the governor never trims below this
const SLOW_TICK_MS = 24;       // average wall time per sim tick above this = struggling
const FAST_TICK_MS = 19;       // ...below this for a while = room to grow back
let heavyLive = 0;             // heavy auras currently alive in this page

// ---- shared bits ----------------------------------------------------------------------

let glowTex = null;
function glowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement("canvas");
  c.width = 64; c.height = 64;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.35, "rgba(255,255,255,0.7)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  glowTex = new THREE.CanvasTexture(c);
  return glowTex;
}
let smokeTex = null;
function smokeTexture() {
  if (smokeTex) return smokeTex;
  const c = document.createElement("canvas");
  c.width = 64; c.height = 64;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(60,60,66,0.85)");
  grad.addColorStop(1, "rgba(60,60,66,0)");
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  smokeTex = new THREE.CanvasTexture(c);
  return smokeTex;
}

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
function glowMat(held, color, opacity) {
  const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(color), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: opacity == null ? 1 : opacity });
  held.materials.push(m);
  return m;
}
function solidMat(held, color) {
  const m = new THREE.MeshLambertMaterial({ color: new THREE.Color(color) });
  held.materials.push(m);
  return m;
}
function canvasTex(held, w, h, draw) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d");
  const tex = new THREE.CanvasTexture(c);
  if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
  held.textures.push(tex);
  const redraw = (...a) => { draw(g, ...a); tex.needsUpdate = true; };
  return { tex, redraw, g };
}
// A shell of N motes in one Points draw call (the Timewarp/Killstreak technique).
function moteShell(group, held, n, colors, size, rMin, rSpan, cy, squash) {
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  const c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const u = Math.random(), v = Math.random();
    const th = 2 * Math.PI * u, ph = Math.acos(2 * v - 1), rr = rMin + Math.random() * rSpan;
    pos[i * 3] = rr * Math.sin(ph) * Math.cos(th);
    pos[i * 3 + 1] = cy + rr * Math.cos(ph) * (squash || 0.8);
    pos[i * 3 + 2] = rr * Math.sin(ph) * Math.sin(th);
    c.set(colors[i % colors.length]);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const mat = new THREE.PointsMaterial({ size, vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
  const pts = new THREE.Points(geo, mat);
  group.add(pts);
  held.geometries.push(geo); held.materials.push(mat);
  return pts;
}
function hueHex(h) { return "#" + new THREE.Color().setHSL(((h % 1) + 1) % 1, 0.9, 0.58).getHexString(); }
function lerpColor(out, a, b, t) { out.setRGB(a.r + (b.r - a.r) * t, a.g + (b.g - a.g) * t, a.b + (b.b - a.b) * t); return out; }

// ---- the quality governor for the two heavy auras ----------------------------------------

function governor(isExtra) {
  const base = isExtra ? HEAVY_EXTRA_Q : 1;
  let q = base, last = 0, acc = 0, n = 0, slowFor = 0, fastFor = 0;
  return {
    get q() { return q; },
    // returns true when q changed this tick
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

// =========================================================================================
// CLASSIC 1 — Nitro Blaze (Turbo Titan, 1st win): the classic fire ring. Two glowing rings
// at your feet (nitro blue inside orange), flames licking up all round them, embers above.
// =========================================================================================
function createNitroBlaze(group, spec, held) {
  const outer = mesh(group, held, new THREE.TorusGeometry(1.55, 0.09, 8, 48), { color: new THREE.Color("#ff6a1a"), blending: THREE.AdditiveBlending });
  outer.rotation.x = -Math.PI / 2; outer.position.y = 0.2;
  const inner = mesh(group, held, new THREE.TorusGeometry(1.2, 0.06, 8, 40), { color: new THREE.Color("#3aa0ff"), blending: THREE.AdditiveBlending });
  inner.rotation.x = -Math.PI / 2; inner.position.y = 0.22;
  const floorGlow = sprite(group, held, "#ff7a1a", 4.2, { opacity: 0.35 });
  floorGlow.position.y = 0.3;
  const N = 40, LIFE = 0.85;
  const cBlue = new THREE.Color("#5ab8ff"), cOrange = new THREE.Color("#ff6a1a"), cYellow = new THREE.Color("#ffe24a");
  const flames = [];
  for (let i = 0; i < N; i++) {
    const s = sprite(group, held, "#ff6a1a", 0.5);
    s.visible = false;
    flames.push({ s, age: Math.random() * LIFE, a: 0, live: false });
  }
  const embers = [];
  for (let i = 0; i < 12; i++) { const s = sprite(group, held, "#ffd93d", 0.12); s.visible = false; embers.push({ s, age: 0, live: false, x: 0, z: 0 }); }
  let t = 0, spawnDebt = 0, emberDebt = 0;
  const tmp = new THREE.Color();
  return {
    update(dt) {
      t += dt;
      outer.material.opacity = 0.75 + 0.25 * Math.sin(t * 9);
      inner.material.opacity = 0.6 + 0.4 * Math.sin(t * 13 + 1);
      outer.rotation.z += dt * 0.8; inner.rotation.z -= dt * 1.3;
      floorGlow.material.opacity = 0.3 + 0.1 * Math.sin(t * 7);
      spawnDebt += (N / LIFE) * dt;
      for (const f of flames) {
        if (f.live) {
          f.age += dt;
          if (f.age >= LIFE) { f.live = false; f.s.visible = false; continue; }
          const k = f.age / LIFE;
          const r = 1.45 - 0.35 * k;
          f.s.position.set(Math.cos(f.a) * r, 0.3 + k * 2.4, Math.sin(f.a) * r);
          const sc = 0.7 * (1 - k * 0.75);
          f.s.scale.set(sc * 0.8, sc * 1.25, 1);
          if (k < 0.25) lerpColor(tmp, cBlue, cOrange, k / 0.25); else lerpColor(tmp, cOrange, cYellow, (k - 0.25) / 0.75);
          f.s.material.color.copy(tmp);
          f.s.material.opacity = k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85;
          continue;
        }
        if (spawnDebt < 1) continue;
        spawnDebt -= 1;
        f.live = true; f.age = 0; f.a = Math.random() * Math.PI * 2; f.s.visible = true;
      }
      if (spawnDebt > 3) spawnDebt = 3;
      emberDebt += 7 * dt;
      for (const e of embers) {
        if (e.live) {
          e.age += dt;
          if (e.age >= 1.2) { e.live = false; e.s.visible = false; continue; }
          e.s.position.set(e.x + Math.sin(t * 5 + e.x) * 0.1, 2.4 + e.age * 1.6, e.z);
          e.s.material.opacity = 1 - e.age / 1.2;
          continue;
        }
        if (emberDebt < 1) continue;
        emberDebt -= 1;
        const a = Math.random() * Math.PI * 2;
        e.live = true; e.age = 0; e.x = Math.cos(a) * 1.1; e.z = Math.sin(a) * 1.1; e.s.visible = true;
      }
      if (emberDebt > 2) emberDebt = 2;
    },
  };
}

// =========================================================================================
// CLASSIC 2 — Rainbow Halo (Comet Colossus, 1st win): the rainbow ring everyone wants. A
// spinning rainbow halo over your head, a rainbow ring pulsing at your feet, a ring of
// rainbow motes round your waist, and sparkles.
// =========================================================================================
function rainbowTorus(held, radius, tube, seg) {
  const geo = new THREE.TorusGeometry(radius, tube, 8, seg);
  const pos = geo.getAttribute("position");
  const col = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const a = Math.atan2(pos.getY(i), pos.getX(i));
    c.setHSL((a / (Math.PI * 2) + 1) % 1, 0.95, 0.58);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  held.geometries.push(geo);
  return geo;
}
function createRainbowHalo(group, spec, held) {
  // normal blending so the rainbow stays saturated instead of adding up to white
  const haloMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false });
  held.materials.push(haloMat);
  const halo = new THREE.Mesh(rainbowTorus(held, 0.75, 0.09, 56), haloMat);
  halo.rotation.x = -Math.PI / 2; halo.position.y = 5.9;
  group.add(halo);
  const haloGlow = sprite(group, held, "#ffe9a0", 2.0, { opacity: 0.18 });
  haloGlow.position.y = 5.9;
  const footMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false });
  held.materials.push(footMat);
  const foot = new THREE.Mesh(rainbowTorus(held, 1.6, 0.08, 64), footMat);
  foot.rotation.x = -Math.PI / 2; foot.position.y = 0.2;
  group.add(foot);
  const N = 24;
  const motes = [];
  for (let i = 0; i < N; i++) motes.push(sprite(group, held, hueHex(i / N), 0.28));
  const sparks = [];
  for (let i = 0; i < 14; i++) { const s = sprite(group, held, "#ffffff", 0.16); s.visible = false; sparks.push({ s, age: 0, live: false }); }
  let t = 0, sparkDebt = 0;
  return {
    update(dt) {
      t += dt;
      halo.rotation.z += dt * 1.4;
      halo.position.y = 5.9 + Math.sin(t * 2) * 0.08;
      haloGlow.position.y = halo.position.y;
      foot.rotation.z -= dt * 0.9;
      const pulse = 1 + 0.08 * Math.sin(t * 4);
      foot.scale.set(pulse, pulse, 1);
      footMat.opacity = 0.7 + 0.3 * Math.sin(t * 4);
      for (let i = 0; i < N; i++) {
        const a = (i / N) * Math.PI * 2 + t * 2.2;
        motes[i].position.set(Math.cos(a) * 2, 2.6 + Math.sin(t * 3 + i) * 0.25, Math.sin(a) * 2);
        motes[i].material.color.setHSL(((i / N + t * 0.15) % 1), 0.95, 0.6);
      }
      sparkDebt += 10 * dt;
      for (const p of sparks) {
        if (p.live) {
          p.age += dt;
          if (p.age >= 0.6) { p.live = false; p.s.visible = false; continue; }
          p.s.material.opacity = 1 - Math.abs((p.age / 0.6) * 2 - 1);
          continue;
        }
        if (sparkDebt < 1) continue;
        sparkDebt -= 1;
        const a = Math.random() * Math.PI * 2, r = 0.8 + Math.random() * 1.2;
        p.live = true; p.age = 0; p.s.visible = true;
        p.s.position.set(Math.cos(a) * r, 0.5 + Math.random() * 5, Math.sin(a) * r);
        p.s.material.color.setHSL(Math.random(), 0.9, 0.7);
      }
      if (sparkDebt > 2) sparkDebt = 2;
    },
  };
}

// =========================================================================================
// DETAILED 1 — Grand Prix (Turbo Titan, 3rd win): a whole race around your waist. A banked
// track with kerbs, four little race cars (body, cockpit, spoiler, four wheels, exhaust)
// overtaking each other, a start gantry whose five red lights count down and go GREEN, a
// speedometer over your head whose needle swings to the redline, a lap board that ticks,
// two chequered flags waving off your shoulders, tyre smoke, speed streaks and 800 motes.
// =========================================================================================
function createGrandPrix(group, spec, held) {
  const CY = 2.3, TR = 2.7;
  // ---- the track: a ring with a painted surface (asphalt, white edges, red/white kerbs) ----
  const track = canvasTex(held, 256, 256, (g) => {
    g.clearRect(0, 0, 256, 256);
    const cx = 128, cy = 128;
    g.lineWidth = 34; g.strokeStyle = "#2b2e36"; g.beginPath(); g.arc(cx, cy, 105, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 3; g.strokeStyle = "#f2f4fa";
    for (const r of [90, 120]) { g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke(); }
    for (let i = 0; i < 48; i++) {
      g.strokeStyle = i % 2 ? "#ffffff" : "#e02a2a"; g.lineWidth = 5;
      g.beginPath(); g.arc(cx, cy, 124, (i / 48) * Math.PI * 2, ((i + 1) / 48) * Math.PI * 2); g.stroke();
    }
    g.setLineDash([8, 10]); g.lineWidth = 2; g.strokeStyle = "#ffd93d";
    g.beginPath(); g.arc(cx, cy, 105, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
    for (let k = 0; k < 6; k++) { g.fillStyle = k % 2 ? "#111" : "#fff"; g.fillRect(cx + 88 + k * 6, cy - 3, 6, 6); } // start line
  });
  track.redraw();
  const trackMesh = mesh(group, held, new THREE.PlaneGeometry(TR * 2.6, TR * 2.6), { map: track.tex, side: THREE.DoubleSide });
  trackMesh.rotation.x = -Math.PI / 2 + 0.12; trackMesh.position.y = CY - 0.5;

  // ---- four cars ----
  const carColors = ["#e02a2a", "#2f7fff", "#ffd93d", "#3ddc84"];
  const bodyGeo = new THREE.BoxGeometry(0.62, 0.16, 0.26); held.geometries.push(bodyGeo);
  const noseGeo = new THREE.ConeGeometry(0.11, 0.28, 6); held.geometries.push(noseGeo);
  const cockGeo = new THREE.SphereGeometry(0.09, 8, 6); held.geometries.push(cockGeo);
  const wingGeo = new THREE.BoxGeometry(0.06, 0.12, 0.34); held.geometries.push(wingGeo);
  const wheelGeo = new THREE.CylinderGeometry(0.07, 0.07, 0.07, 10); held.geometries.push(wheelGeo);
  const tyreMat = solidMat(held, "#111216");
  const glassMat = solidMat(held, "#1a2a3a");
  const cars = [];
  carColors.forEach((col, i) => {
    const car = new THREE.Group();
    const bm = solidMat(held, col);
    const body = new THREE.Mesh(bodyGeo, bm); car.add(body);
    const nose = new THREE.Mesh(noseGeo, bm); nose.rotation.z = -Math.PI / 2; nose.position.x = 0.44; car.add(nose);
    const cock = new THREE.Mesh(cockGeo, glassMat); cock.position.set(0.02, 0.1, 0); car.add(cock);
    const wing = new THREE.Mesh(wingGeo, bm); wing.position.set(-0.3, 0.13, 0); car.add(wing);
    for (const [wx, wz] of [[0.2, 0.15], [0.2, -0.15], [-0.2, 0.15], [-0.2, -0.15]]) {
      const w = new THREE.Mesh(wheelGeo, tyreMat); w.rotation.x = Math.PI / 2; w.position.set(wx, -0.04, wz); car.add(w);
    }
    const flame = sprite(car, held, "#ff8c1a", 0.22); flame.position.set(-0.42, 0.02, 0);
    group.add(car);
    cars.push({ car, flame, a: (i / 4) * Math.PI * 2, base: 1.6 + i * 0.12, laps: 0, lastA: 0 });
  });

  // ---- tyre smoke puffs (NormalBlending so they read grey) ----
  const smoke = [];
  for (let i = 0; i < 12; i++) {
    const s = sprite(group, held, "#ffffff", 0.3, { map: smokeTexture(), normal: true, opacity: 0 });
    s.visible = false;
    smoke.push({ s, age: 0, live: false });
  }
  // ---- the start gantry: five lights over the start line ----
  const gantry = new THREE.Group();
  const barGeo = new THREE.BoxGeometry(0.1, 0.12, 1.3); held.geometries.push(barGeo);
  gantry.add(new THREE.Mesh(barGeo, solidMat(held, "#2a2f3a")));
  const lights = [];
  for (let i = 0; i < 5; i++) { const l = sprite(gantry, held, "#330000", 0.22); l.position.set(0.06, 0, -0.5 + i * 0.25); lights.push(l); }
  gantry.position.set(TR, CY + 0.15, 0);
  group.add(gantry);

  // ---- the speedometer over your head: a painted dial and a sprite needle ----
  const dial = canvasTex(held, 256, 256, (g, redline) => {
    g.clearRect(0, 0, 256, 256);
    g.fillStyle = "rgba(14,16,24,0.85)"; g.beginPath(); g.arc(128, 128, 120, 0, Math.PI * 2); g.fill();
    g.lineWidth = 6; g.strokeStyle = redline ? "#ff3a2a" : "#7ab0ff"; g.beginPath(); g.arc(128, 128, 116, 0, Math.PI * 2); g.stroke();
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
      g.strokeStyle = i >= 8 ? "#ff3a2a" : "#f2f4fa"; g.lineWidth = i % 5 === 0 ? 6 : 3;
      g.beginPath(); g.moveTo(128 + Math.cos(a) * 92, 128 + Math.sin(a) * 92); g.lineTo(128 + Math.cos(a) * 110, 128 + Math.sin(a) * 110); g.stroke();
    }
    g.fillStyle = "#f2f4fa"; g.font = "bold 30px sans-serif"; g.textAlign = "center"; g.fillText("MPH", 128, 190);
  });
  dial.redraw(false);
  const dialMat = new THREE.SpriteMaterial({ map: dial.tex, transparent: true, depthWrite: false });
  const dialS = new THREE.Sprite(dialMat); dialS.scale.set(1.5, 1.5, 1); dialS.position.set(0, 6.4, 0); dialS.renderOrder = 1;
  group.add(dialS); held.materials.push(dialMat);
  const needleTex = canvasTex(held, 64, 64, (g) => {
    g.clearRect(0, 0, 64, 64); g.fillStyle = "#ff5a1f"; g.fillRect(30, 4, 4, 30);
    g.beginPath(); g.arc(32, 32, 5, 0, Math.PI * 2); g.fill();
  });
  needleTex.redraw();
  const needleMat = new THREE.SpriteMaterial({ map: needleTex.tex, transparent: true, depthWrite: false });
  const needle = new THREE.Sprite(needleMat); needle.scale.set(1.5, 1.5, 1); needle.position.set(0, 6.4, 0.02); needle.renderOrder = 2;
  group.add(needle); held.materials.push(needleMat);
  // ---- the lap board ----
  const lapBoard = canvasTex(held, 256, 64, (g, lap) => {
    g.clearRect(0, 0, 256, 64); g.fillStyle = "rgba(14,16,24,0.85)"; g.fillRect(0, 0, 256, 64);
    g.fillStyle = "#ffd93d"; g.font = "bold 40px sans-serif"; g.textAlign = "center"; g.fillText("LAP " + lap, 128, 46);
  });
  lapBoard.redraw(1);
  const lapMat = new THREE.SpriteMaterial({ map: lapBoard.tex, transparent: true, depthWrite: false });
  const lapS = new THREE.Sprite(lapMat); lapS.scale.set(1.2, 0.3, 1); lapS.position.set(0, 7.35, 0);
  group.add(lapS); held.materials.push(lapMat);

  // ---- two chequered flags on poles off the shoulders, waving (vertex-animated) ----
  const checker = canvasTex(held, 64, 48, (g) => { for (let y = 0; y < 4; y++) for (let x = 0; x < 6; x++) { g.fillStyle = (x + y) % 2 ? "#111" : "#fff"; g.fillRect(x * 11, y * 12, 11, 12); } });
  checker.redraw();
  const flags = [];
  const poleGeo = new THREE.CylinderGeometry(0.025, 0.025, 1.4, 6); held.geometries.push(poleGeo);
  const poleMat = solidMat(held, "#c7cdd9");
  for (const side of [-1, 1]) {
    const geo = new THREE.PlaneGeometry(0.7, 0.5, 8, 2);
    const base = Float32Array.from(geo.getAttribute("position").array);
    const f = mesh(group, held, geo, { map: checker.tex, side: THREE.DoubleSide, transparent: false });
    f.position.set(-0.3, 5.6, side * 1.05);
    const pole = new THREE.Mesh(poleGeo, poleMat); pole.position.set(-0.65, 5.2, side * 1.05); group.add(pole);
    flags.push({ geo, base, side });
  }
  // ---- speed streaks rushing backward, and 800 motes ----
  const streaks = [];
  for (let i = 0; i < 36; i++) {
    const s = sprite(group, held, i % 3 ? "#ffffff" : "#ffd93d", 0.1, { opacity: 0.6 });
    s.scale.set(0.9, 0.05, 1);
    streaks.push({ s, x: Math.random() * 8 - 4, y: 0.6 + Math.random() * 5, z: (Math.random() < 0.5 ? -1 : 1) * (1.2 + Math.random() * 1.8), v: 6 + Math.random() * 8 });
  }
  const shell = moteShell(group, held, 800, ["#ff5a1f", "#ffd93d", "#ffffff"], 0.06, 3.2, 1.0, CY, 0.7);

  let t = 0, lightT = 0, lap = 1, smokeI = 0, speedK = 0;
  return {
    update(dt) {
      t += dt;
      // the start sequence: five reds in one second each, then GREEN and the cars launch
      lightT += dt;
      const cycle = lightT % 9;
      const reds = Math.min(5, Math.floor(cycle));
      const green = cycle >= 5 && cycle < 6.5;
      lights.forEach((l, i) => { l.material.color.set(green ? "#3ddc84" : i < reds && cycle < 5 ? "#ff2a2a" : "#330000"); });
      const launch = cycle >= 5 && cycle < 8 ? 1.6 : 1;
      // cars: each its own pace, wobbling so they overtake one another
      let lead = null;
      for (let i = 0; i < cars.length; i++) {
        const c = cars[i];
        const w = (c.base + 0.35 * Math.sin(t * 0.7 + i * 1.7)) * launch;
        c.lastA = c.a;
        c.a += w * dt;
        if (Math.floor(c.a / (Math.PI * 2)) > Math.floor(c.lastA / (Math.PI * 2))) c.laps++;
        const r = TR - 0.3 + (i % 2) * 0.3;
        const x = Math.cos(c.a) * r, z = Math.sin(c.a) * r;
        c.car.position.set(x, CY - 0.5 + Math.sin(c.a) * 0.32 + 0.12, z); // follows the banked tilt
        c.car.rotation.y = -c.a - Math.PI / 2;
        c.flame.material.opacity = 0.5 + 0.5 * Math.random();
        if (!lead || c.laps > lead.laps || (c.laps === lead.laps && c.a > lead.a)) lead = c;
        if (Math.random() < dt * 2.5) {
          const p = smoke[smokeI = (smokeI + 1) % smoke.length];
          p.live = true; p.age = 0; p.s.visible = true; p.s.position.copy(c.car.position);
        }
      }
      if (lead && lead.laps + 1 !== lap) { lap = lead.laps + 1; lapBoard.redraw(lap); }
      for (const p of smoke) {
        if (!p.live) continue;
        p.age += dt;
        if (p.age >= 0.9) { p.live = false; p.s.visible = false; continue; }
        const k = p.age / 0.9;
        p.s.position.y += dt * 0.4;
        const sc = 0.25 + k * 0.6; p.s.scale.set(sc, sc, 1);
        p.s.material.opacity = 0.7 * (1 - k);
      }
      // the needle chases the lead car's pace; at the redline the dial rim goes red
      const target = Math.min(1, (launch - 1) * 1.2 + 0.45 + 0.2 * Math.sin(t * 1.3));
      speedK += (target - speedK) * Math.min(1, dt * 3);
      // the needle is painted pointing up; a sprite turns counter-clockwise, the dial runs clockwise
      needle.material.rotation = -(Math.PI * 0.75 + speedK * Math.PI * 1.5 + Math.PI / 2);
      const red = speedK > 0.8;
      if (red !== dialS.userData.red) { dialS.userData.red = red; dial.redraw(red); }
      // flags wave
      for (const f of flags) {
        const pos = f.geo.getAttribute("position");
        for (let i = 0; i < pos.count; i++) {
          const bx = f.base[i * 3], by = f.base[i * 3 + 1];
          const k = (bx + 0.35) / 0.7;
          pos.setXYZ(i, bx, by + Math.sin(t * 9 + bx * 8) * 0.03 * k, Math.sin(t * 7 + bx * 6 + f.side) * 0.12 * k);
        }
        pos.needsUpdate = true;
      }
      for (const s of streaks) {
        s.x -= s.v * dt;
        if (s.x < -4) { s.x = 4; s.y = 0.6 + Math.random() * 5; }
        s.s.position.set(s.x, s.y, s.z);
      }
      shell.rotation.y += 2.2 * dt; shell.rotation.x += 0.5 * dt;
    },
  };
}

// =========================================================================================
// DETAILED 2 — Comet Crown (Comet Colossus, 3rd win): five comets circling your head with
// long glowing tails, an asteroid belt tumbling round your waist, two little planets (one
// ringed) with a moon, meteors streaking down and flashing, a star-chart sigil turning
// under your feet, a twinkling constellation, and 900 motes.
// =========================================================================================
function createCometCrown(group, spec, held) {
  const CY = 2.6;
  // comets with history tails
  const comets = [];
  const TAIL = 12;
  for (let i = 0; i < 5; i++) {
    const head = sprite(group, held, "#ffffff", 0.45);
    const tail = [];
    for (let k = 0; k < TAIL; k++) tail.push(sprite(group, held, i % 2 ? "#7af0ff" : "#a0c8ff", 0.36 * (1 - k / TAIL)));
    const hist = [];
    comets.push({ head, tail, hist, phase: (i / 5) * Math.PI * 2 });
  }
  // asteroid belt: one shared low-poly geometry, 28 tumbling rocks
  const rockGeo = new THREE.IcosahedronGeometry(0.16, 0); held.geometries.push(rockGeo);
  const rockMats = [solidMat(held, "#6b6f7a"), solidMat(held, "#8a7a6a"), solidMat(held, "#5c6478")];
  const rocks = [];
  for (let i = 0; i < 28; i++) {
    const r = new THREE.Mesh(rockGeo, rockMats[i % 3]);
    const s = 0.6 + Math.random() * 0.9; r.scale.set(s, s * (0.7 + Math.random() * 0.5), s);
    group.add(r);
    rocks.push({ r, a: (i / 28) * Math.PI * 2, rad: 2.2 + Math.random() * 0.5, h: CY - 0.6 + (Math.random() - 0.5) * 0.4, spin: new THREE.Vector3(Math.random(), Math.random(), Math.random()) });
  }
  // planets
  const pGeo = new THREE.SphereGeometry(0.32, 16, 12); held.geometries.push(pGeo);
  const planetA = new THREE.Mesh(pGeo, solidMat(held, "#ff8fd0")); group.add(planetA);
  const ringA = mesh(planetA, held, new THREE.RingGeometry(0.45, 0.62, 32), { color: new THREE.Color("#ffd93d"), side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  ringA.rotation.x = 1.2;
  const planetB = new THREE.Mesh(pGeo, solidMat(held, "#35a3e0")); planetB.scale.setScalar(0.7); group.add(planetB);
  const moon = new THREE.Mesh(pGeo, solidMat(held, "#c7cdd9")); moon.scale.setScalar(0.3); group.add(moon);
  // meteors
  const meteors = [];
  for (let i = 0; i < 6; i++) {
    const m = sprite(group, held, "#ffd9a0", 0.3); m.scale.set(0.25, 0.9, 1); m.visible = false;
    const flash = sprite(group, held, "#ffffff", 0.1); flash.visible = false;
    meteors.push({ m, flash, live: false, t: 0, x: 0, z: 0, fl: 0 });
  }
  // the star-chart sigil
  const sig = canvasTex(held, 256, 256, (g) => {
    g.clearRect(0, 0, 256, 256);
    g.strokeStyle = "#7af0ff"; g.lineWidth = 3;
    for (const r of [120, 100, 60]) { g.beginPath(); g.arc(128, 128, r, 0, Math.PI * 2); g.stroke(); }
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      g.beginPath(); g.moveTo(128 + Math.cos(a) * 100, 128 + Math.sin(a) * 100); g.lineTo(128 + Math.cos(a) * 120, 128 + Math.sin(a) * 120); g.stroke();
    }
    g.strokeStyle = "rgba(255,255,255,0.8)"; g.lineWidth = 2;
    const stars = [[80, 70], [110, 60], [140, 82], [170, 70], [150, 120], [175, 160], [120, 175], [90, 150], [70, 110]];
    g.beginPath(); stars.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
    g.fillStyle = "#ffffff"; for (const [x, y] of stars) { g.beginPath(); g.arc(x, y, 4, 0, Math.PI * 2); g.fill(); }
  });
  sig.redraw();
  const sigil = mesh(group, held, new THREE.PlaneGeometry(4.6, 4.6), { map: sig.tex, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, opacity: 0.85 });
  sigil.rotation.x = -Math.PI / 2; sigil.position.y = 0.22;
  // twinkling constellation above
  const stars = [];
  for (let i = 0; i < 16; i++) { const s = sprite(group, held, "#ffffff", 0.14); s.position.set((Math.random() - 0.5) * 4, 5.8 + Math.random() * 1.6, (Math.random() - 0.5) * 4); stars.push(s); }
  const shell = moteShell(group, held, 900, ["#7af0ff", "#ffffff", "#a05cff"], 0.06, 2.8, 1.2, CY, 0.8);

  let t = 0, meteorT = 0.5;
  return {
    update(dt) {
      t += dt;
      for (let i = 0; i < comets.length; i++) {
        const c = comets[i];
        const a = c.phase + t * 1.6;
        const x = Math.cos(a) * 1.5, z = Math.sin(a) * 1.5, y = 5.6 + Math.sin(t * 2 + i) * 0.25;
        c.head.position.set(x, y, z);
        c.hist.unshift(x, y, z);
        if (c.hist.length > TAIL * 3 * 2) c.hist.length = TAIL * 3 * 2;
        for (let k = 0; k < TAIL; k++) {
          const j = Math.min(c.hist.length / 3 - 1, (k + 1) * 2) * 3;
          c.tail[k].position.set(c.hist[j], c.hist[j + 1], c.hist[j + 2]);
          c.tail[k].material.opacity = 0.8 * (1 - k / TAIL);
        }
      }
      for (const r of rocks) {
        r.a += dt * 0.55;
        r.r.position.set(Math.cos(r.a) * r.rad, r.h + Math.sin(t + r.a * 3) * 0.06, Math.sin(r.a) * r.rad);
        r.r.rotation.x += r.spin.x * dt; r.r.rotation.y += r.spin.y * dt; r.r.rotation.z += r.spin.z * dt;
      }
      planetA.position.set(Math.cos(t * 0.5) * 3.3, CY + 1.4, Math.sin(t * 0.5) * 3.3);
      planetA.rotation.y += dt;
      planetB.position.set(Math.cos(-t * 0.7 + 2) * 3.0, CY - 0.2, Math.sin(-t * 0.7 + 2) * 3.0);
      moon.position.set(planetB.position.x + Math.cos(t * 3) * 0.5, planetB.position.y + 0.1, planetB.position.z + Math.sin(t * 3) * 0.5);
      meteorT -= dt;
      if (meteorT <= 0) {
        meteorT = 0.4 + Math.random() * 0.6;
        const m = meteors.find((q) => !q.live && q.fl <= 0);
        if (m) { const a = Math.random() * Math.PI * 2, r = 1.5 + Math.random() * 2; m.live = true; m.t = 0; m.x = Math.cos(a) * r; m.z = Math.sin(a) * r; m.m.visible = true; }
      }
      for (const m of meteors) {
        if (m.live) {
          m.t += dt;
          const k = m.t / 0.6;
          m.m.position.set(m.x + (1 - k) * 1.2, 7 - k * 6.6, m.z);
          m.m.material.rotation = 0.6;
          if (k >= 1) { m.live = false; m.m.visible = false; m.fl = 0.3; m.flash.visible = true; m.flash.position.set(m.x, 0.4, m.z); }
        } else if (m.fl > 0) {
          m.fl -= dt;
          const s = 0.2 + (0.3 - m.fl) * 4; m.flash.scale.set(s, s, 1);
          m.flash.material.opacity = Math.max(0, m.fl / 0.3);
          if (m.fl <= 0) m.flash.visible = false;
        }
      }
      sigil.rotation.z += dt * 0.25;
      sigil.material.opacity = 0.65 + 0.2 * Math.sin(t * 1.8);
      for (let i = 0; i < stars.length; i++) stars[i].material.opacity = 0.4 + 0.6 * Math.abs(Math.sin(t * 2.3 + i * 1.7));
      shell.rotation.y -= 1.6 * dt; shell.rotation.z += 0.4 * dt;
    },
  };
}

// =========================================================================================
// HEAVY 1 — Lightspeed Tunnel (Turbo Titan, 7th win): you are going so fast space folds
// into a tunnel around you. 3,000 star streaks rush past (one LineSegments call), 16 rings
// of light 20 studs across race by, 400 instanced chevrons spiral down the tunnel walls,
// 2,000 dust motes, and a blazing warp core ahead. ~60 studs long, 28 across.
// =========================================================================================
function createLightspeed(group, spec, held, gov) {
  const LEN = 60, RMIN = 3, RMAX = 14, CY = 2.6;
  const NS = 3000;
  const seg = new Float32Array(NS * 6);
  const segCol = new Float32Array(NS * 6);
  const sz = new Float32Array(NS), sv = new Float32Array(NS), sl = new Float32Array(NS);
  const c = new THREE.Color();
  for (let i = 0; i < NS; i++) {
    const a = Math.random() * Math.PI * 2, r = RMIN + Math.random() * (RMAX - RMIN);
    const x = Math.cos(a) * r, y = CY + Math.sin(a) * r * 0.75;
    sz[i] = (Math.random() - 0.5) * LEN; sv[i] = 30 + Math.random() * 50; sl[i] = 0.6 + Math.random() * 2.2;
    seg[i * 6] = x; seg[i * 6 + 1] = y; seg[i * 6 + 3] = x; seg[i * 6 + 4] = y;
    c.setHSL(0.55 + Math.random() * 0.15, 0.8, 0.6 + Math.random() * 0.35);
    segCol[i * 6] = c.r; segCol[i * 6 + 1] = c.g; segCol[i * 6 + 2] = c.b;
    segCol[i * 6 + 3] = c.r * 0.2; segCol[i * 6 + 4] = c.g * 0.2; segCol[i * 6 + 5] = c.b * 0.2;
  }
  const lineGeo = new THREE.BufferGeometry();
  const linePos = new THREE.BufferAttribute(seg, 3);
  linePos.setUsage(THREE.DynamicDrawUsage);
  lineGeo.setAttribute("position", linePos);
  lineGeo.setAttribute("color", new THREE.BufferAttribute(segCol, 3));
  const lineMat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const lines = new THREE.LineSegments(lineGeo, lineMat);
  lines.frustumCulled = false;
  group.add(lines); held.geometries.push(lineGeo); held.materials.push(lineMat);

  // rings of light
  const ringGeo = new THREE.TorusGeometry(10, 0.12, 6, 64); held.geometries.push(ringGeo);
  const rings = [];
  for (let i = 0; i < 16; i++) {
    const m = new THREE.Mesh(ringGeo, glowMat(held, hueHex(0.5 + i / 32), 0.7));
    m.position.set(0, CY, -LEN / 2 + (i / 16) * LEN);
    group.add(m);
    rings.push(m);
  }
  // instanced chevrons on a helix
  const NC = 400;
  const chevGeo = new THREE.ConeGeometry(0.35, 1.1, 4); held.geometries.push(chevGeo);
  const chevMat = glowMat(held, "#ffb020", 0.85);
  const chev = new THREE.InstancedMesh(chevGeo, chevMat, NC);
  chev.frustumCulled = false;
  group.add(chev);
  const dummy = new THREE.Object3D();
  const cz = new Float32Array(NC), ca = new Float32Array(NC);
  for (let i = 0; i < NC; i++) { cz[i] = -LEN / 2 + (i / NC) * LEN; ca[i] = (i / NC) * Math.PI * 2 * 9; }
  // dust and the warp core
  const dust = moteShell(group, held, 2000, ["#ffffff", "#7af0ff", "#ffd93d"], 0.08, 4, 10, CY, 0.7);
  dust.frustumCulled = false;
  const core = sprite(group, held, "#ffffff", 9, { opacity: 0.8 });
  core.position.set(0, CY, -LEN / 2 - 4);
  const coreHalo = sprite(group, held, "#7af0ff", 16, { opacity: 0.35 });
  coreHalo.position.copy(core.position);

  function applyQ() {
    const q = gov.q;
    lineGeo.setDrawRange(0, Math.floor(NS * q) * 2);
    chev.count = Math.max(1, Math.floor(NC * q));
    dust.geometry.setDrawRange(0, Math.floor(2000 * q));
    rings.forEach((r, i) => { r.visible = i < Math.ceil(16 * Math.max(0.5, q)); });
  }
  applyQ();
  let t = 0;
  return {
    update(dt) {
      t += dt;
      if (gov.tick()) applyQ();
      const n = Math.floor(NS * gov.q);
      for (let i = 0; i < n; i++) {
        let z = sz[i] + sv[i] * dt;
        if (z > LEN / 2) z -= LEN;
        sz[i] = z;
        seg[i * 6 + 2] = z; seg[i * 6 + 5] = z - sl[i];
      }
      linePos.needsUpdate = true;
      for (const r of rings) {
        r.position.z += 24 * dt;
        if (r.position.z > LEN / 2) r.position.z -= LEN;
        const k = 1 - Math.abs(r.position.z) / (LEN / 2);
        r.material.opacity = 0.75 * k;
        r.rotation.z += dt * 0.3;
      }
      const nc = chev.count;
      for (let i = 0; i < nc; i++) {
        let z = cz[i] + 18 * dt;
        if (z > LEN / 2) z -= LEN;
        cz[i] = z;
        const a = ca[i] + t * 0.8;
        dummy.position.set(Math.cos(a) * 8.5, CY + Math.sin(a) * 8.5 * 0.75, z);
        dummy.rotation.set(Math.PI / 2, 0, a);
        dummy.updateMatrix();
        chev.setMatrixAt(i, dummy.matrix);
      }
      chev.instanceMatrix.needsUpdate = true;
      dust.rotation.z += dt * 0.6;
      core.material.opacity = 0.65 + 0.25 * Math.sin(t * 6);
      coreHalo.material.rotation += dt * 0.5;
    },
  };
}

// =========================================================================================
// HEAVY 2 — Cosmic Storm (Comet Colossus, 7th win): a whole spiral galaxy turns around you
// — 5,000 stars in four coloured arms, 28 studs across — with 300 instanced asteroids in a
// wide tumbling belt, three drifting nebula banks, two ringed planets and a sun, forked
// lightning cracking across it, and a 1,500-star sky dome.
// =========================================================================================
function createCosmicStorm(group, spec, held, gov) {
  const CY = 2.4;
  const NG = 5000;
  const gp = new Float32Array(NG * 3), gc = new Float32Array(NG * 3);
  const arms = ["#ff36c8", "#7af0ff", "#ffd93d", "#a05cff"];
  const c = new THREE.Color(), w = new THREE.Color("#ffffff");
  for (let i = 0; i < NG; i++) {
    const arm = i % 4;
    const r = 1.8 + Math.pow(Math.random(), 0.7) * 12.2;
    const a = arm * (Math.PI / 2) + r * 0.42 + (Math.random() - 0.5) * 0.5;
    gp[i * 3] = Math.cos(a) * r + (Math.random() - 0.5) * 0.6;
    gp[i * 3 + 1] = (Math.random() - 0.5) * 0.5 * (1 - r / 16);
    gp[i * 3 + 2] = Math.sin(a) * r + (Math.random() - 0.5) * 0.6;
    lerpColor(c, w, new THREE.Color(arms[arm]), Math.min(1, r / 7));
    gc[i * 3] = c.r; gc[i * 3 + 1] = c.g; gc[i * 3 + 2] = c.b;
  }
  const gGeo = new THREE.BufferGeometry();
  gGeo.setAttribute("position", new THREE.BufferAttribute(gp, 3));
  gGeo.setAttribute("color", new THREE.BufferAttribute(gc, 3));
  const gMat = new THREE.PointsMaterial({ size: 0.11, vertexColors: true, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending });
  const galaxy = new THREE.Points(gGeo, gMat);
  galaxy.frustumCulled = false;
  const tilt = new THREE.Group(); tilt.position.y = CY; tilt.rotation.x = 0.35; tilt.add(galaxy);
  group.add(tilt); held.geometries.push(gGeo); held.materials.push(gMat);
  const bulge = sprite(tilt, held, "#fff1d0", 3.2, { opacity: 0.8 });

  // the asteroid belt
  const NA = 300;
  const aGeo = new THREE.IcosahedronGeometry(0.22, 0); held.geometries.push(aGeo);
  const aMat = new THREE.MeshLambertMaterial({ color: new THREE.Color("#8a8070") }); held.materials.push(aMat);
  const belt = new THREE.InstancedMesh(aGeo, aMat, NA);
  belt.frustumCulled = false;
  group.add(belt);
  const ar = new Float32Array(NA), aa = new Float32Array(NA), ah = new Float32Array(NA), as = new Float32Array(NA), sp = new Float32Array(NA);
  for (let i = 0; i < NA; i++) { ar[i] = 9 + Math.random() * 3.5; aa[i] = Math.random() * Math.PI * 2; ah[i] = CY + (Math.random() - 0.5) * 1.4; as[i] = 0.5 + Math.random() * 1.6; sp[i] = 0.12 + Math.random() * 0.1; }
  const dummy = new THREE.Object3D();
  // nebula banks
  const nebulae = [];
  const nebCols = ["#ff36c8", "#35a3e0", "#a05cff"];
  for (let i = 0; i < 24; i++) {
    const s = sprite(group, held, nebCols[i % 3], 6 + Math.random() * 5, { opacity: 0.16 });
    const a = Math.random() * Math.PI * 2, r = 6 + Math.random() * 8;
    s.position.set(Math.cos(a) * r, CY + 1 + Math.random() * 6, Math.sin(a) * r);
    nebulae.push({ s, a, r, v: 0.03 + Math.random() * 0.05 });
  }
  // planets and a sun
  const plGeo = new THREE.SphereGeometry(0.9, 20, 14); held.geometries.push(plGeo);
  const plRingGeo = new THREE.RingGeometry(1.2, 1.8, 40); held.geometries.push(plRingGeo);
  const planets = [];
  for (const [col, ringCol, r, h, sp2] of [["#35a3e0", "#bff2fa", 13, CY + 4, 0.12], ["#e86a3a", "#ffd93d", 10, CY + 6.5, -0.18]]) {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(plGeo, solidMat(held, col)));
    const ring = new THREE.Mesh(plRingGeo, glowMat(held, ringCol, 0.6)); ring.material.side = THREE.DoubleSide; ring.rotation.x = 1.25; g.add(ring);
    group.add(g);
    planets.push({ g, r, h, sp: sp2, a: Math.random() * 6 });
  }
  const sun = sprite(group, held, "#ffe6a0", 5, { opacity: 0.9 });
  // lightning: four jagged bolts, re-forked every crack
  const NB = 4, PTS = 10;
  const bPos = new Float32Array(NB * (PTS - 1) * 6);
  const bGeo = new THREE.BufferGeometry();
  const bAttr = new THREE.BufferAttribute(bPos, 3); bAttr.setUsage(THREE.DynamicDrawUsage);
  bGeo.setAttribute("position", bAttr);
  const bMat = new THREE.LineBasicMaterial({ color: new THREE.Color("#e8f0ff"), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  const bolts = new THREE.LineSegments(bGeo, bMat);
  bolts.frustumCulled = false;
  group.add(bolts); held.geometries.push(bGeo); held.materials.push(bMat);
  function fork() {
    let o = 0;
    for (let b = 0; b < NB; b++) {
      const a = Math.random() * Math.PI * 2;
      let x = Math.cos(a) * 3, y = CY + 7, z = Math.sin(a) * 3;
      const ex = Math.cos(a) * (8 + Math.random() * 5), ez = Math.sin(a) * (8 + Math.random() * 5), ey = CY - 1;
      for (let k = 1; k < PTS; k++) {
        const f = k / (PTS - 1);
        const nx = x + (ex - x) / (PTS - k) + (Math.random() - 0.5) * 1.4;
        const ny = y + (ey - y) / (PTS - k) + (Math.random() - 0.5) * 0.8;
        const nz = z + (ez - z) / (PTS - k) + (Math.random() - 0.5) * 1.4;
        bPos[o++] = x; bPos[o++] = y; bPos[o++] = z; bPos[o++] = f === 1 ? ex : nx; bPos[o++] = f === 1 ? ey : ny; bPos[o++] = f === 1 ? ez : nz;
        x = nx; y = ny; z = nz;
      }
    }
    bAttr.needsUpdate = true;
  }
  const sky = moteShell(group, held, 1500, ["#ffffff", "#ffd93d", "#7af0ff"], 0.12, 15, 3, CY + 2, 0.6);
  sky.frustumCulled = false;

  function applyQ() {
    const q = gov.q;
    gGeo.setDrawRange(0, Math.floor(NG * q));
    belt.count = Math.max(1, Math.floor(NA * q));
    sky.geometry.setDrawRange(0, Math.floor(1500 * q));
    nebulae.forEach((n, i) => { n.s.visible = i < Math.ceil(24 * Math.max(0.35, q)); });
  }
  applyQ();
  let t = 0, crackT = 1.5, flash = 0;
  return {
    update(dt) {
      t += dt;
      if (gov.tick()) applyQ();
      galaxy.rotation.y += dt * 0.35;
      bulge.material.opacity = 0.65 + 0.2 * Math.sin(t * 2);
      const n = belt.count;
      for (let i = 0; i < n; i++) {
        aa[i] += sp[i] * dt;
        dummy.position.set(Math.cos(aa[i]) * ar[i], ah[i], Math.sin(aa[i]) * ar[i]);
        dummy.rotation.set(t * as[i], t * as[i] * 0.7, 0);
        dummy.scale.setScalar(as[i]);
        dummy.updateMatrix();
        belt.setMatrixAt(i, dummy.matrix);
      }
      belt.instanceMatrix.needsUpdate = true;
      for (const nb of nebulae) {
        if (!nb.s.visible) continue;
        nb.a += nb.v * dt;
        nb.s.position.x = Math.cos(nb.a) * nb.r; nb.s.position.z = Math.sin(nb.a) * nb.r;
        nb.s.material.rotation += dt * 0.05;
      }
      for (const p of planets) {
        p.a += p.sp * dt;
        p.g.position.set(Math.cos(p.a) * p.r, p.h, Math.sin(p.a) * p.r);
        p.g.rotation.y += dt * 0.4;
      }
      sun.position.set(Math.cos(-t * 0.06) * 16, CY + 9, Math.sin(-t * 0.06) * 16);
      crackT -= dt;
      if (crackT <= 0) { crackT = 1.2 + Math.random() * 2; fork(); flash = 0.35; }
      if (flash > 0) { flash = Math.max(0, flash - dt); bMat.opacity = Math.min(1, flash / 0.2); }
      sky.rotation.y -= dt * 0.02;
    },
  };
}

// createBossAura(parent, group, spec, held) -> mover { update(dt), release() } | null
export function createBossAura(parent, group, spec, held) {
  switch (spec.motion) {
    case "nitroblaze": return createNitroBlaze(group, spec, held);
    case "rainbowhalo": return createRainbowHalo(group, spec, held);
    case "grandprix": return createGrandPrix(group, spec, held);
    case "cometcrown": return createCometCrown(group, spec, held);
    case "lightspeed":
    case "cosmicstorm": {
      const gov = governor(heavyLive > 0);
      heavyLive++;
      const m = spec.motion === "lightspeed" ? createLightspeed(group, spec, held, gov) : createCosmicStorm(group, spec, held, gov);
      let released = false;
      m.release = () => { if (!released) { released = true; heavyLive = Math.max(0, heavyLive - 1); } };
      return m;
    }
    default: return null;
  }
}
