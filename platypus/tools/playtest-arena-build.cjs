// playtest-arena-build.cjs - the arena BUILD modules in a real browser (ARENA.md A14.3 "playtest-arena-build.cjs").
//   node tools/playtest-arena-build.cjs            everything (one browser; pages closed as soon as they are done)
//   node tools/playtest-arena-build.cjs --only=desk,two,full,phone
// The page is a HARNESS served by this script (never a file in the repo): the real arena-data / arena-map /
// arena-pieces / arena-build modules + the real cushions and platypus, a small copy of main.js's player physics
// (floor = max(cushions, pieces), maxStep 0.45, colliders, carryAt, jump 6 / gravity 17), a build palette that
// speaks the arenaui `aui.build` contract, a MOCKED kv (this script's HTTP server, shared by every page, so a reload
// gets the saved map back) and a fake relay between pages (BroadcastChannel: edit events + who is boss).
// Proves: the boss builds EVERY type with the keyboard, some with the mouse (hover ghost, click places) and with
// touch at 390x844 (tap moves the ghost, the tick places); standing on blocks / ramps / movers; jump pad, speed pad,
// spinner, lava, flag, bell and hoop effects; delete rules (5 minutes, protected zones, rate), undo; reload -> the
// map is back; a second page sees every edit live; a non-permitted page's forged edit is ignored; a granted page
// builds; the full 400-piece worst case measured with renderer.info (<= 52k tris, <= 28 calls incl. shadows).
// Screenshots: tools/shots/abuild-*.png (READ them). No console errors.
const http = require("http"), fs = require("fs"), path = require("path");
const puppeteer = require(path.join(__dirname, "..", "..", "node_modules", "puppeteer"));
const ROOT = path.join(__dirname, "..");
const SHOTS = path.join(__dirname, "shots");
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".json": "application/json" };
const ONLY = (process.argv.find((a) => a.startsWith("--only=")) || "").split("=")[1] || "";
const run = (n) => !ONLY || ONLY.split(",").includes(n);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const T0 = Date.now();
const log = (...a) => console.log("[" + ((Date.now() - T0) / 1000).toFixed(0).padStart(3) + "s]", ...a);
const fails = []; const check = (ok, what) => { log((ok ? "  ok   " : "  FAIL ") + what); if (!ok) fails.push(what); };

// ------------------------------------------------------------------------------------------------------------
const HTML = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<title>arena build harness</title><style>
html,body{margin:0;height:100%;overflow:hidden;background:#ffd9b3;font:14px system-ui,sans-serif;touch-action:none;user-select:none}
canvas{display:block;width:100%;height:100%}
#pal{position:fixed;right:10px;top:60px;width:290px;background:rgba(255,255,255,.93);border-radius:14px;padding:8px;box-shadow:0 4px 18px rgba(0,0,0,.18);display:none}
#pal.on{display:block}
.tabs{display:flex;gap:4px;margin-bottom:6px}.tabs button{flex:1;padding:6px 0;border:0;border-radius:8px;background:#eee;font-weight:700}
.tabs button.on{background:#ffcf4a}
.grid{display:grid;grid-template-columns:repeat(4,64px);gap:6px;max-height:330px;overflow:auto}
.card{width:64px;height:72px;border:2px solid transparent;border-radius:10px;background:#f6f3ee;padding:0;position:relative;font-size:10px}
.card.on{border-color:#2fa84f;background:#e6ffe9}.card canvas{width:44px;height:44px;display:block;margin:2px auto 0}
.card b{position:absolute;left:3px;top:1px;font-size:9px;color:#888}
.tools{display:flex;flex-wrap:wrap;gap:4px;margin-top:6px}.tools button{padding:6px 8px;border:0;border-radius:8px;background:#eee;font-size:13px}
.tools button.big{background:#2fa84f;color:#fff;font-weight:700}.tools button.red{background:#e33}.tools button.no{opacity:.5}
#reason{color:#c22;font-weight:700;min-height:18px;margin-top:4px}#count{color:#555;font-size:12px}
#bbtn{position:fixed;right:10px;top:10px;width:48px;height:48px;border-radius:24px;border:0;background:#fff;font-size:22px;box-shadow:0 2px 8px rgba(0,0,0,.2)}
#hint{position:fixed;left:50%;top:8px;transform:translateX(-50%);background:rgba(0,0,0,.55);color:#fff;padding:4px 10px;border-radius:10px;font-size:12px}
#side{position:fixed;right:8px;bottom:200px;display:none;flex-direction:column;gap:8px}
#side button{width:52px;height:52px;border-radius:14px;border:0;font-size:22px;background:#fff;box-shadow:0 2px 8px rgba(0,0,0,.2)}
#side button.big{background:#2fa84f;color:#fff}
@media (max-width:500px){#pal{left:0;right:0;top:auto;bottom:0;width:auto;border-radius:14px 14px 0 0;padding:6px 6px 10px}
 .grid{grid-auto-flow:column;grid-template-rows:repeat(2,72px);grid-template-columns:none;grid-auto-columns:64px;overflow-x:auto;max-height:none}
 .tools{display:none} #side.on{display:flex}}
</style></head><body><canvas id="c"></canvas><button id="bbtn" aria-label="Build">🔨</button><div id="hint"></div>
<div id="pal"><div class="tabs"></div><div class="grid"></div><div class="tools"></div><div id="reason"></div><div id="count"></div></div>
<div id="side"></div>
<script type="module" src="./__abuild-harness.js"></script></body></html>`;

const JS = String.raw`
import * as THREE from "./vendor/three.module.js";
import { createCushionField } from "./src/cushions.js";
import { createPlatypus } from "./src/platypus.js";
import { createArenaMap } from "./src/arena-map.js";
import { createArenaPieces } from "./src/arena-pieces.js";
import { createArenaBuild } from "./src/arena-build.js";
import { SPAWN_PADS, TYPES, CATS, POOL, THRONE, DUMMY_SPOTS } from "./src/arena-data.js";

const Q = new URLSearchParams(location.search);
const ME = { pid: Q.get("pid") || "aaaaaaaaaaaa", id: Q.get("rid") || "rA", boss: Q.get("boss") === "1", name: Q.get("name") || "test-a" };
let seconds = +(Q.get("sec") || 0);
const NS = Q.get("ns") || "arenat-harness";
const TOUCH = Q.get("touch") === "1";
const errors = [];
window.addEventListener("error", (e) => errors.push(String(e.message)));

const canvas = document.getElementById("c");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xffd9b3);
scene.fog = new THREE.Fog(0xffe9d6, 30, 95);
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.1, 250);
const hemi = new THREE.HemisphereLight(0xfff3e6, 0x8f8478, 1.35); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffe2bd, 2.0);
sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
const sc = sun.shadow.camera; sc.left = -22; sc.right = 22; sc.top = 22; sc.bottom = -22; sc.near = 1; sc.far = 90;
scene.add(sun); scene.add(sun.target);

const cushions = createCushionField(THREE, { renderer, gridSize: 11 });
cushions.fadeColor.set(0xffe9d6);
scene.add(cushions.group);
// the fixed places, just enough to see them (arena-world.js draws the real ones)
const zone = new THREE.Group(); scene.add(zone);
const padGeo = new THREE.CylinderGeometry(3, 3, 0.12, 32);
const padM = new THREE.InstancedMesh(padGeo, new THREE.MeshStandardMaterial({ color: 0x7fc8ff, emissive: 0x3070c0, emissiveIntensity: 0.25 }), 6);
SPAWN_PADS.forEach((p, i) => { const m = new THREE.Matrix4().makeTranslation(p.x, 0.02, p.z); padM.setMatrixAt(i, m); });
zone.add(padM);
const pool = new THREE.Mesh(new THREE.CylinderGeometry(POOL.r, POOL.r, 0.1, 40), new THREE.MeshStandardMaterial({ color: 0x5ab8f0, roughness: 0.2 }));
pool.position.y = -0.05; zone.add(pool);
const throne = new THREE.Mesh(new THREE.BoxGeometry(3, 1.2, 3), new THREE.MeshStandardMaterial({ color: 0x7a1fa2 }));
throne.position.set(THRONE.x, 0.6, THRONE.z); zone.add(throne);
const dumG = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.25, 0.3, 1.3, 8), new THREE.MeshStandardMaterial({ color: 0xd8b870 }), 3);
DUMMY_SPOTS.forEach((d, i) => dumG.setMatrixAt(i, new THREE.Matrix4().makeTranslation(d.x, 0.65, d.z))); zone.add(dumG);

const platypus = createPlatypus(THREE);
scene.add(platypus.group);
platypus.group.traverse((o) => { if (o.isMesh) o.castShadow = true; });

const player = { x: 26, y: 0, z: -14, yaw: 0, vy: 0, grounded: true, speed: 0, maxSpeed: 3, kx: 0, kz: 0, airT: 0, turn: 0 };
const cam = { yaw: Math.PI, pitch: 0.42, wantDist: 3.7, dist: 6, minDist: 2.2, maxDist: 6.5, manualT: 0 };
let pmode = null;
const raycaster = new THREE.Raycaster(), ndc = new THREE.Vector2(), nV = new THREE.Vector3();
const ctx = {
  THREE, renderer, scene, camera, player, cam, touch: TOUCH, fx: null, audio: null,
  setPointerMode(m) { pmode = m; },
  screenToPlane(sx, sy, nx, ny, nz, c, out) {
    ndc.set((sx / innerWidth) * 2 - 1, -(sy / innerHeight) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const o = raycaster.ray.origin, d = raycaster.ray.direction;
    nV.set(nx, ny, nz); const den = nV.dot(d);
    if (Math.abs(den) < 1e-6) return false;
    const t = (c - nV.dot(o)) / den; if (!(t >= 0)) return false;
    out.x = o.x + d.x * t; out.y = o.y + d.y * t; out.z = o.z + d.z * t; return true;
  },
};

// ---- the mocked kv (this test's HTTP server) ----
const kv = {
  async kvGet(sub) { try { const r = await fetch("/__kv/" + sub); const j = await r.json(); return j; } catch (e) { return { ok: false, reason: "network" }; } },
  async kvPut(sub, v) { try { const r = await fetch("/__kv/" + sub, { method: "POST", body: JSON.stringify(v) }); return await r.json(); } catch (e) { return { ok: false, reason: "network" }; } },
};
const map = createArenaMap({ store: async () => kv, ns: NS, storage: localStorage, log: (m) => console.log(m) });
const pieces = createArenaPieces(ctx);
scene.add(pieces.group);

// ---- a fake relay between pages: hello (who is boss, the build list) + edit events ----
const bc = new BroadcastChannel("abuild-" + NS);
const peers = new Map();
const perms = { b: [], f: [] };
let seq = 0;
const net = {
  status: "online", peers,
  event(ev) { seq++; bc.postMessage({ t: "ev", id: ME.id, pid: ME.pid, ev: Object.assign({ s: seq }, ev) }); return seq; },
  leader() {
    if (ME.boss) return { pid: ME.pid, relayId: ME.id, me: true };
    for (const p of peers.values()) if (p.isBoss) return { pid: p.pid, relayId: p.id, me: false };
    return null;
  },
};
const hello = () => bc.postMessage({ t: "hello", id: ME.id, pid: ME.pid, score: seconds, boss: ME.boss ? { b: perms.b.slice(), f: [] } : null });
setInterval(hello, 300); hello();
const events = { place: 0, recv: 0, ignored: 0, bell: 0, hoop: 0, lava: 0, flag: 0, jump: 0, speed: 0, spin: 0 };
bc.onmessage = (m) => {
  const d = m.data;
  if (!d || d.id === ME.id) return;
  let p = peers.get(d.id);
  if (!p) { p = { id: d.id, pid: d.pid, live: true, score: 0, state: { score: 0, boss: null }, isBoss: false }; peers.set(d.id, p); }
  if (d.t === "hello") { p.score = d.score; p.state.score = d.score; p.state.boss = d.boss; p.isBoss = !!d.boss; }
  if (d.t === "ev") { if (build.receive(p, d.ev)) events.recv++; else events.ignored++; }
};
function bossLists() { if (ME.boss) return perms; for (const p of peers.values()) if (p.isBoss) return p.state.boss || { b: [] }; return { b: [] }; }
function may() {
  const b = ME.boss || bossLists().b.includes(ME.pid);
  return { build: b, del: b && seconds >= 300, reason: b ? (seconds >= 300 ? "" : "You can delete after 5 minutes in the Arena") : "Only the boss can do that" };
}

// ---- a palette that speaks the arenaui aui.build contract ----
const pal = document.getElementById("pal"), tabs = pal.querySelector(".tabs"), grid = pal.querySelector(".grid"), tools = pal.querySelector(".tools");
const reasonEl = document.getElementById("reason"), countEl = document.getElementById("count"), side = document.getElementById("side");
let palCards = [], palSt = {};
for (const c of CATS) { const b = document.createElement("button"); b.textContent = c.label; b.dataset.cat = c.id; b.onclick = () => build.cmd("cat", c.id); tabs.appendChild(b); }
const tb = (parent, a, label, cls) => { const b = document.createElement("button"); b.textContent = label; b.dataset.a = a; if (cls) b.className = cls; b.onclick = () => build.cmd(a); parent.appendChild(b); return b; };
tb(tools, "rotate", "⟳ Rotate"); tb(tools, "up", "▲ Up"); tb(tools, "down", "▼ Down"); tb(tools, "undo", "↶ Undo"); const delB = tb(tools, "delete", "🗑 Delete");
const placeB = tb(tools, "place", "✔ Place", "big"); tb(tools, "close", "✕ Close");
const sPlace = tb(side, "place", "✔", "big"); tb(side, "rotate", "⟳"); tb(side, "up", "▲"); tb(side, "down", "▼");
function paint() {
  grid.innerHTML = "";
  palCards.filter((c) => c.cat === palSt.cat).forEach((c, i) => {
    const b = document.createElement("button"); b.className = "card"; b.dataset.type = c.type;
    if (c.icon && c.icon.tagName === "CANVAS") { const cv = document.createElement("canvas"); cv.width = cv.height = 44; cv.getContext("2d").drawImage(c.icon, 0, 0, 44, 44); b.appendChild(cv); }
    else { const s = document.createElement("div"); s.textContent = c.emoji; s.style.fontSize = "26px"; b.appendChild(s); }
    const n = document.createElement("div"); n.textContent = c.name; b.appendChild(n);
    if (i < 9) { const k = document.createElement("b"); k.textContent = i + 1; b.appendChild(k); }
    b.onclick = () => build.cmd("pick", c.type);
    grid.appendChild(b);
  });
}
const aui = { build: {
  show(cards, st) { palCards = cards; pal.classList.add("on"); side.classList.add("on"); this.set(st); paint(); },
  set(st) {
    const prev = palSt.cat; palSt = Object.assign({}, st);
    if (prev !== palSt.cat) paint();
    for (const b of tabs.children) b.classList.toggle("on", b.dataset.cat === palSt.cat);
    for (const b of grid.children) b.classList.toggle("on", +b.dataset.type === palSt.pick && !palSt.del);
    reasonEl.textContent = palSt.ok === false && palSt.reason ? palSt.reason : "";
    placeB.textContent = palSt.del ? "🗑 Delete" : "✔ Place"; placeB.classList.toggle("red", !!palSt.del); sPlace.classList.toggle("red", !!palSt.del);
    placeB.classList.toggle("no", palSt.ok === false); delB.style.display = palSt.canDelete === false ? "none" : "";
    countEl.textContent = "Map: " + palSt.count + " / " + palSt.total + " pieces";
    window.__lastAui = palSt;
  },
  hide() { pal.classList.remove("on"); side.classList.remove("on"); },
} };
document.getElementById("bbtn").onclick = () => (build.active ? build.close() : build.open());

const build = createArenaBuild({ ctx, map, pieces, net, aui, may, myBoss: () => perms, updatePieces: true, say: (t) => { document.getElementById("hint").textContent = t; } });
let ready = false;
build.start().then((r) => { ready = true; window.__loadResult = r; });

// ---- input (a small copy of main.js + the arenaui build keys) ----
const keys = Object.create(null);
let jumpReq = false;
addEventListener("keydown", (e) => {
  const k = e.code;
  if (build.active) {
    const ctrlZ = (e.ctrlKey || e.metaKey) && k === "KeyZ";
    if (k === "Enter") { build.cmd("place"); e.preventDefault(); return; }
    if (k === "KeyR") { build.cmd("rotate"); return; }
    if (/^Digit[1-9]$/.test(k)) { const c = grid.children[+k.slice(-1) - 1]; if (c) build.cmd("pick", +c.dataset.type); return; }
    if (k === "Tab") { e.preventDefault(); build.cmd("cat", "next"); return; }
    if (k === "PageUp") { build.cmd("up"); return; }
    if (k === "PageDown") { build.cmd("down"); return; }
    if (k === "KeyX" || k === "Delete") { build.cmd("delete"); return; }
    if (ctrlZ) { build.cmd("undo"); return; }
    if (k === "KeyB" || k === "Escape") { build.close(); return; }
    if (k === "KeyJ" || k === "KeyK" || k === "KeyL" || k === "KeyF" || k === "KeyQ" || k === "KeyG") { build.onAction({ KeyJ: "primary", KeyK: "secondary", KeyL: "tailSlap", KeyF: "fire", KeyQ: "potion", KeyG: "wig" }[k]); return; }
  } else if (k === "KeyB") { build.open(); return; }
  if (k === "Space") { jumpReq = true; e.preventDefault(); }
  if (k === "KeyE" && pieces.playState.bellNear) { pieces.ring(pieces.playState.bellNear); events.bell++; }
  keys[k] = true;
});
addEventListener("keyup", (e) => { keys[e.code] = false; });
const stick = { id: -1, x0: 0, y0: 0, sx: 0, sy: 0 };
const press = { id: -1, x: 0, y: 0, t: 0, moved: 0, btn: 0, touch: false };
canvas.addEventListener("contextmenu", (e) => e.preventDefault());
canvas.addEventListener("pointerdown", (e) => {
  const touch = e.pointerType === "touch";
  if (touch && e.clientX < innerWidth * 0.45 && stick.id < 0) { stick.id = e.pointerId; stick.x0 = e.clientX; stick.y0 = e.clientY; return; }
  press.id = e.pointerId; press.x = e.clientX; press.y = e.clientY; press.t = performance.now(); press.moved = 0; press.btn = e.button; press.touch = touch;
});
addEventListener("pointermove", (e) => {
  if (e.pointerId === stick.id) { stick.sx = Math.max(-1, Math.min(1, (e.clientX - stick.x0) / 50)); stick.sy = Math.max(-1, Math.min(1, -(e.clientY - stick.y0) / 50)); return; }
  if (e.pointerId === press.id) {
    const dx = e.movementX || 0, dy = e.movementY || 0;
    press.moved = Math.max(press.moved, Math.hypot(e.clientX - press.x, e.clientY - press.y));
    if ((press.touch && press.moved > 12) || (!press.touch && press.btn === 2)) { cam.yaw -= dx * 0.006; cam.pitch = Math.max(0.05, Math.min(1.3, cam.pitch + dy * 0.004)); cam.manualT = 2; }
  }
  if (e.pointerType === "mouse" && build.active) build.onPointerMove(e.clientX, e.clientY);
});
addEventListener("pointerup", (e) => {
  if (e.pointerId === stick.id) { stick.id = -1; stick.sx = stick.sy = 0; return; }
  if (e.pointerId !== press.id) return;
  press.id = -1;
  if (!build.active) return;
  if (press.touch ? (press.moved < 12 && performance.now() - press.t < 300) : (press.btn === 0 && press.moved < 6)) build.onTap(e.clientX, e.clientY, press.touch ? "touch" : "mouse");
});
canvas.addEventListener("wheel", (e) => { e.preventDefault(); cam.wantDist = Math.max(cam.minDist, Math.min(cam.maxDist, cam.wantDist + Math.sign(e.deltaY) * 0.4)); }, { passive: false });

// ---- player physics (main.js rules, trimmed) ----
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const floorAt = (x, z) => Math.max(cushions.heightAt(x, z), pieces.heightAt(x, z));
const carry = { dx: 0, dy: 0, dz: 0 };
let checkpoint = null, maxY = 0;
const anim = { speed: 0, maxSpeed: 3, grounded: true, vy: 0, turn: 0, moving: false, time: 0 };
const hooks = {
  onJump() { events.jump++; platypus.jump(); }, onSpeed() { events.speed++; },
  onLava() { events.lava++; const c = checkpoint || SPAWN_PADS[1]; teleport(c.x, c.z); },
  onFlag(id, x, y, z) { events.flag++; checkpoint = { x: x + 1.2, z }; pieces.flagColor(id, 0x3ec1d3); },
  onHoop() { events.hoop++; }, onSpin() { events.spin++; },
};
function teleport(x, z, yaw) { player.x = x; player.z = z; if (yaw !== undefined) player.yaw = yaw; player.vy = 0; player.kx = player.kz = 0; player.speed = 0; player.y = floorAt(x, z); player.grounded = true; }
function step(dt) {
  let ix = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + stick.sx;
  let iy = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) + stick.sy;
  let mag = Math.hypot(ix, iy); if (mag > 1) { ix /= mag; iy /= mag; mag = 1; }
  let target = 0, turned = 0;
  if (mag > 0.08) {
    const fx = Math.sin(cam.yaw), fz = Math.cos(cam.yaw);
    const wx = fx * iy - fz * ix, wz = fz * iy + fx * ix;
    const diff = wrap(Math.atan2(wx, wz) - player.yaw);
    turned = Math.max(-11 * dt, Math.min(11 * dt, diff));
    target = player.maxSpeed * mag * (Math.abs(diff) > 1.7 ? 0.2 : Math.abs(diff) > 0.9 ? 0.6 : 1);
  }
  player.yaw = wrap(player.yaw + turned);
  player.speed += Math.max(-20 * dt, Math.min((player.grounded ? 13 : 6) * dt, target - player.speed));
  if (player.speed < 0.01 && !target) player.speed = 0;
  const ox = player.x, oz = player.z;
  player.x += (Math.sin(player.yaw) * player.speed + player.kx) * dt;
  player.z += (Math.cos(player.yaw) * player.speed + player.kz) * dt;
  const damp = Math.exp(-(player.grounded ? 7 : 7) * dt); player.kx *= damp; player.kz *= damp;
  if (player.grounded && pieces.carryAt(player.x, player.z, carry)) { player.x += carry.dx; player.z += carry.dz; }
  for (const c of pieces.colliders) {
    if (!c.on) continue;
    const dx = player.x - c.x, dz = player.z - c.z, r = c.r + 0.35, d2 = dx * dx + dz * dz;
    if (d2 < r * r && d2 > 1e-6) { const d = Math.sqrt(d2); player.x = c.x + dx / d * r; player.z = c.z + dz / d * r; }
  }
  if (player.x !== ox || player.z !== oz) {
    const lim = player.y + 0.45;
    if (floorAt(player.x, player.z) > lim) {
      if (floorAt(player.x, oz) <= lim) player.z = oz; else if (floorAt(ox, player.z) <= lim) player.x = ox; else { player.x = ox; player.z = oz; }
    }
  }
  const h = floorAt(player.x, player.z);
  if (player.grounded && h < player.y - 0.35) { player.grounded = false; player.vy = 0; }
  else if (player.grounded) {
    player.y += (h - player.y) * Math.min(1, dt * 22); player.vy = 0;
    if (jumpReq) { player.grounded = false; player.vy = 6; platypus.jump(); }
  } else {
    player.vy -= 17 * dt; player.y += player.vy * dt;
    if (player.y <= h && player.vy <= 0) { player.y = h; player.grounded = true; player.vy = 0; platypus.land(0.4); }
  }
  jumpReq = false;
  pieces.play(dt, player, hooks);
  if (player.y > maxY) maxY = player.y;
  platypus.group.position.set(player.x, player.y, player.z);
  platypus.group.rotation.set(0, player.yaw, 0);
  anim.speed = player.speed; anim.maxSpeed = player.maxSpeed; anim.grounded = player.grounded; anim.vy = player.vy; anim.turn = dt ? turned / dt : 0; anim.moving = player.speed > 0.05; anim.time += dt;
  platypus.update(dt, anim);
}
const tgt = new THREE.Vector3();
function updateCam(dt) {
  if (cam.manualT > 0) cam.manualT -= dt;
  cam.dist += (cam.wantDist - cam.dist) * Math.min(1, dt * 1.6);
  tgt.set(player.x, player.y + 0.4, player.z);
  const cp = Math.cos(cam.pitch);
  camera.position.set(tgt.x - Math.sin(cam.yaw) * cp * cam.dist, tgt.y + Math.sin(cam.pitch) * cam.dist, tgt.z - Math.cos(cam.yaw) * cp * cam.dist);
  camera.lookAt(tgt);
  sun.position.set(player.x - 12, 30, player.z + 18); sun.target.position.set(player.x, 0, player.z);
}
let last = performance.now(), frames = 0;
const info = { calls: 0, tris: 0 };
function frame() {
  const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (!window.__frozen) { step(dt); build.update(dt); cushions.update(dt, player.x, player.z); }
  updateCam(dt);
  renderer.render(scene, camera);
  info.calls = renderer.info.render.calls; info.tris = renderer.info.render.triangles;
  frames++;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
addEventListener("resize", () => { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });

const pv = new THREE.Vector3();
window.__h = {
  get ready() { return ready; }, errors, events, ME, perms, map, pieces, build, player, cam,
  state() { return { ready, frames, pmode, build: build.state(), count: map.count, online: map.online, dirty: map.dirty, player: { x: player.x, y: player.y, z: player.z, grounded: player.grounded, maxSpeed: player.maxSpeed, vy: player.vy }, maxY, events: Object.assign({}, events), aui: window.__lastAui || null, info: Object.assign({}, info), stats: Object.assign({}, pieces.stats), checkpoint }; },
  teleport(x, z, yaw) { teleport(x, z, yaw); maxY = player.y; },
  drop(x, y, z) { player.x = x; player.z = z; player.y = y; player.vy = 0; player.grounded = false; maxY = y; },
  face(yaw) { player.yaw = yaw; },
  camLook(yaw, pitch, dist) { cam.yaw = yaw; cam.pitch = pitch; if (dist) { cam.wantDist = cam.dist = dist; cam.maxDist = Math.max(cam.maxDist, dist); } cam.manualT = 1e9; },
  setSeconds(s) { seconds = s; },
  grant(pid, on) { const i = perms.b.indexOf(pid); if (on && i < 0) perms.b.push(pid); if (!on && i >= 0) perms.b.splice(i, 1); hello(); },
  forge(rec) { seq++; bc.postMessage({ t: "ev", id: ME.id, pid: ME.pid, ev: { k: "ed", s: seq, pc: rec } }); },
  project(x, y, z) { pv.set(x, y, z).project(camera); return { x: (pv.x * 0.5 + 0.5) * innerWidth, y: (-pv.y * 0.5 + 0.5) * innerHeight }; },
  flush: () => map.flush(),
  icons: () => pieces.icons(renderer).filter(Boolean).length,
  // where a moving platform's top is RIGHT NOW (scan around its centre for the highest piece surface)
  moverNow(cx, cz, top) {
    let n = 0, sx = 0, sz = 0;
    for (let dx = -3; dx <= 3; dx += 0.25) for (let dz = -3; dz <= 3; dz += 0.25) if (Math.abs(pieces.heightAt(cx + dx, cz + dz) - top) < 0.05) { sx += cx + dx; sz += cz + dz; n++; }
    return n ? { x: sx / n, z: sz / n, h: top } : { x: cx, z: cz, h: top };
  },
  // a free legal spot for a type near (x0, z0): nothing under it, nothing within 1.6 m, on the 2 m grid
  findSpot(type, x0, z0) {
    for (let r = 0; r < 14; r++) for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
      const x = Math.round(x0) + dx * 2, z = Math.round(z0) + dz * 2;
      if (Math.hypot(x, z) > 37 || map.check(type, x, 0, z) || pieces.footprintTop(type, x, z, 0) > 0 || pieces.pick(x, z, 1.8)) continue;
      return [x, z];
    }
    return null;
  },
  entry: (id) => { const e = pieces.entry(id); return e ? { cx: e.cx, cz: e.cz, x: e.x, y: e.y, z: e.z } : null; },
  ids: () => map.list().map((r) => r[0]).sort(),
  find: (pred) => map.list().filter((r) => pred(r)),
  // the full worst-case map, drawn by a second pieces instance alone (nothing else in the scene) -> renderer.info
  measureWorst() {
    const order = [4, 21, 20, 5, 7, 3, 19, 1, 2, 14, 16, 6, 8, 12, 0, 10, 9, 11, 13, 15, 17, 18];
    const recs = []; let k = 0;
    for (const ty of order) for (let i = 0; i < TYPES[ty].cap && recs.length < 400; i++) {
      const a = (k * 2.399) % (Math.PI * 2), r = 9 + (k % 29);
      recs.push(["w" + (k++).toString(36).padStart(4, "0"), ty, Math.round(Math.sin(a) * r * 10), 0, Math.round(Math.cos(a) * r * 10), k % 8, 1]);
    }
    const p2 = createArenaPieces(ctx);
    p2.setAll(recs);
    const s2 = new THREE.Scene(); s2.add(hemi.clone()); const sun2 = sun.clone(); sun2.castShadow = true; sun2.shadow.mapSize.set(1024, 1024); s2.add(sun2); s2.add(p2.group);
    p2.update(0.016);
    const old = renderer.info.autoReset; renderer.info.autoReset = false; renderer.info.reset();
    const c2 = camera.clone(); c2.position.set(0, 70, -60); c2.lookAt(0, 0, 0);
    renderer.render(s2, c2);
    const m = { calls: renderer.info.render.calls, tris: renderer.info.render.triangles, count: p2.count, stats: Object.assign({}, p2.stats) };
    renderer.info.autoReset = old;
    window.__worst = { scene: s2, cam: c2, p: p2 };
    return m;
  },
  showWorst(on) { window.__showWorst = on; },
  visible() {
    const c2 = document.createElement("canvas"); c2.width = 64; c2.height = 36;
    const g = c2.getContext("2d"); g.drawImage(canvas, 0, 0, 64, 36);
    const d = g.getImageData(0, 0, 64, 36).data; let s = 0, s2 = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) { const l = (d[i] + d[i + 1] + d[i + 2]) / 3; s += l; s2 += l * l; n++; }
    const mean = s / n; return { mean, std: Math.sqrt(Math.max(0, s2 / n - mean * mean)) };
  },
};
// the worst-case view for a screenshot (the measuring scene, rendered in place of the harness scene)
const _render = renderer.render.bind(renderer);
renderer.render = (s, c) => (window.__showWorst && window.__worst ? _render(window.__worst.scene, window.__worst.cam) : _render(s, c));
`;

// ------------------------------------------------------------------------------------------------------------
function serve() {
  const kv = new Map();
  const st = { gets: 0, puts: 0 };
  const srv = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split("?")[0]);
    if (p.startsWith("/__kv/")) {
      const sub = p.slice(6);
      if (req.method === "GET") {
        st.gets++;
        setTimeout(() => { res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify({ ok: true, data: kv.has(sub) ? JSON.parse(kv.get(sub)) : null })); }, 25);
        return;
      }
      let body = "";
      req.on("data", (c) => { body += c; });
      req.on("end", () => {
        st.puts++;
        setTimeout(() => {
          if (body.length > 4000) { res.writeHead(200); res.end(JSON.stringify({ ok: false, reason: "big" })); return; }
          kv.set(sub, body); res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify({ ok: true }));
        }, 25);
      });
      return;
    }
    if (p === "/platypus/__abuild.html") { res.writeHead(200, { "Content-Type": "text/html", "Cache-Control": "no-store" }); res.end(HTML); return; }
    if (p === "/platypus/__abuild-harness.js") { res.writeHead(200, { "Content-Type": "text/javascript", "Cache-Control": "no-store" }); res.end(JS); return; }
    if (p === "/favicon.ico") { res.writeHead(204); res.end(); return; }
    if (p.endsWith("/")) p += "index.html";
    const file = path.join(ROOT, "..", p);
    if (!file.startsWith(path.join(ROOT, ".."))) { res.writeHead(403); res.end(); return; }
    fs.readFile(file, (err, buf) => {
      if (err) { res.writeHead(404); res.end("nf"); return; }
      res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-store" });
      res.end(buf);
    });
  });
  return new Promise((resolve) => srv.listen(0, "127.0.0.1", () => resolve({ srv, kv, st })));
}

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  for (const f of fs.readdirSync(SHOTS)) if (f.startsWith("abuild-")) fs.unlinkSync(path.join(SHOTS, f));
  const { srv, kv, st } = await serve();
  const base = "http://127.0.0.1:" + srv.address().port + "/platypus/__abuild.html";
  const browser = await puppeteer.launch({
    headless: true,
    args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required", "--mute-audio"],
  });
  const errors = [];
  async function open(q, vp) {
    const page = await browser.newPage();
    await page.setViewport(vp || { width: 1280, height: 720 });
    page.on("pageerror", (e) => errors.push("pageerror: " + (e.stack || e.message || e)));
    page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
    page.on("requestfailed", (r) => errors.push("requestfailed: " + r.url()));
    await page.goto(base + "?" + q, { waitUntil: "load" });
    await page.waitForFunction(() => window.__h && window.__h.ready, { timeout: 30000 });
    await sleep(400);
    return page;
  }
  const H = (page, fn, ...a) => page.evaluate(fn, ...a);
  const S = (page) => H(page, () => window.__h.state());
  let shotN = 0;
  const shot = async (page, name) => { shotN++; const f = path.join(SHOTS, "abuild-" + String(shotN).padStart(2, "0") + "-" + name + ".png"); await page.screenshot({ path: f }); log("  shot " + path.basename(f)); return f; };
  const key = async (page, k, mods) => { if (mods) await page.keyboard.down(mods); await page.keyboard.press(k); if (mods) await page.keyboard.up(mods); await sleep(60); };
  const T = { grass: 0, tallgrass: 1, flowers: 2, bush: 3, oak: 4, pine: 5, stone: 6, boulder: 7, wall: 8, path: 9, block: 10, plank: 11, pillar: 12, ramp: 13, jump: 14, speed: 15, spinner: 16, lava: 17, mover: 18, flag: 19, bell: 20, hoop: 21 };

  const NSA = "arenat-pt" + Math.random().toString(36).slice(2, 6);
  const QA = "boss=1&pid=aaaaaaaaaaaa&rid=rA&ns=" + NSA;
  try {
    // ======================================================================================== desktop, the boss
    if (run("desk") || run("two")) {
      log("desktop 1280x720: the boss");
      const A = await open(QA);
      let s = await S(A);
      check(s.count >= 100 && s.online === true, "the seed map is drawn and kv answered (" + s.count + " pieces)");
      await H(A, () => { window.__h.teleport(26, -14, 0); window.__h.camLook(-0.6, 0.38, 9); });
      await sleep(600);
      await shot(A, "overview-wobble-run");
      const vis = await H(A, () => window.__h.visible());
      check(vis.mean > 40 && vis.std > 8, "not a black / blank screen (mean " + vis.mean.toFixed(0) + ", std " + vis.std.toFixed(0) + ")");

      // --- open build mode with B, the palette + the ghost
      await H(A, () => { window.__h.teleport(10, 25, 0); window.__h.camLook(0, 0.45, 6); });
      await key(A, "KeyB");
      await sleep(900);
      s = await S(A);
      check(s.build.open && s.pmode === "build", "B opens build mode (pointer mode \"build\")");
      check((await H(A, () => window.__h.icons())) === 22, "all 22 palette icons rendered");
      const fz0 = await H(A, () => window.__h.visible());
      await H(A, () => window.__h.teleport(-20, 25, 0)); await sleep(500);
      const fz1 = await H(A, () => window.__h.visible());
      await H(A, () => window.__h.teleport(10, 25, 0)); await sleep(500);
      check(Math.abs(fz0.mean - fz1.mean) + Math.abs(fz0.std - fz1.std) > 0.05, "the 3D view keeps drawing after the icons are made (not frozen)");
      check(s.aui && s.aui.cat === "nature" && s.aui.total === 400 && typeof s.aui.count === "number", "the palette got { cat, pick, ok, reason, del, count, total }");
      check(await H(A, () => document.querySelectorAll("#pal .card canvas").length === 10), "NATURE shows 10 cards with rendered icons");
      check(s.build.ok && s.build.ghost.x === 10 && s.build.ghost.z === 28, "the ghost: 3 m in front on the 1 m grid, green (" + s.build.ghost.x + "," + s.build.ghost.z + ")");
      await shot(A, "build-open-ghost");

      // --- keyboard: EVERY type, Tab + digits + Enter, walking a row
      let placedKb = 0;
      const cats = { nature: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], obby: [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21] };
      let idx = 0;
      for (const cat of ["nature", "obby"]) {
        // Tab until the category is open
        for (let g = 0; g < 3; g++) { const c = (await S(A)).aui.cat; if (c === cat) break; await key(A, "Tab"); }
        const list = cats[cat];
        for (let j = 0; j < list.length; j++) {
          const spot = await H(A, (t, x0, z0) => window.__h.findSpot(t, x0, z0), list[j], -24 + idx * 2.3, idx % 2 ? 24 : 19);
          idx++;
          if (!spot) { log("   no free spot for type " + list[j]); continue; }
          const [x, z] = spot;
          await H(A, (x, z) => window.__h.teleport(x, z - 3, 0), x, z);
          await sleep(120);
          if (j < 9) await key(A, "Digit" + (j + 1)); else await H(A, (t) => window.__h.build.cmd("pick", t), list[j]);
          await sleep(80);
          const before = (await S(A)).count;
          await key(A, "Enter");
          await sleep(560);
          const after = await S(A);
          if (after.count === before + 1) placedKb++;
          else log("   could not place type " + list[j] + " at " + x + "," + z + ": " + after.build.reason);
        }
      }
      check(placedKb === 22, "keyboard: every one of the 22 types placed (" + placedKb + ")");
      await H(A, () => { window.__h.teleport(0, 18, 0); window.__h.camLook(0, 0.75, 16); });
      await sleep(800);
      await shot(A, "every-type-north");

      // --- R rotates, PageUp raises, stacking
      await H(A, () => { window.__h.teleport(-20, 9, 0); window.__h.build.cmd("pick", 10); });
      await key(A, "Enter"); await sleep(560); await key(A, "Enter"); await sleep(600);
      let stack = await H(A, () => window.__h.find((r) => r[1] === 10 && r[2] === -200 && r[4] === 120).map((r) => r[3]).sort((a, b) => a - b));
      check(JSON.stringify(stack) === "[0,10]", "a second block stacks on the first (y " + JSON.stringify(stack) + ")");
      await H(A, () => window.__h.build.cmd("pick", 11));
      await key(A, "KeyR"); await key(A, "KeyR"); await key(A, "PageUp"); await key(A, "PageUp");
      s = await S(A);
      check(s.build.rot === 2 && s.build.lift === 10, "R turns 45 deg, PageUp raises 0.5 m");
      await key(A, "Enter"); await sleep(600);
      const plank = await H(A, () => window.__h.find((r) => r[1] === 11 && r[2] === -200 && r[4] === 120)[0]);
      check(plank && plank[5] === 2 && plank[3] === 30, "the plank: turned 90 deg, on the 2 m stack + 1 m lift (y " + (plank && plank[3]) + ")");
      await key(A, "PageDown"); await key(A, "PageDown");

      // --- attacks swallowed
      check(await H(A, () => window.__h.build.onAction("primary") === true && window.__h.build.onAction("jump") === false), "J / K / L ... do nothing while building; jump still works");

      // --- refusals: a spawn pad, the band, the pool
      await H(A, () => { window.__h.teleport(18, -3.5, 0); window.__h.build.cmd("pick", 17); });
      await sleep(300);
      s = await S(A);
      check(!s.build.ok && s.build.reason === "Too close to the spawn pad", "lava on a spawn pad: red ghost, \"" + s.build.reason + "\"");
      await shot(A, "red-ghost-spawn-pad");
      await H(A, () => window.__h.teleport(18, -9, 0)); await sleep(200);
      s = await S(A);
      check(!s.build.ok && s.build.reason === "Keep the spawn pads free!", "lava in the 6 m band: \"" + s.build.reason + "\"");
      const before2 = s.count;
      await key(A, "Enter"); await sleep(300);
      check((await S(A)).count === before2, "Enter on a red ghost places nothing");
      await H(A, () => window.__h.build.cmd("pick", 0)); await sleep(200);
      check((await S(A)).build.ok, "grass in the band is fine (walk-over)");
      await H(A, () => { window.__h.teleport(0, -4, 0); window.__h.build.cmd("pick", 10); }); await sleep(200);
      check((await S(A)).build.reason === "Keep the Splash Pool free!", "the pool is protected");

      // --- the mouse: hover ghost follows, a click places (and no sting)
      await H(A, () => { window.__h.teleport(-14, 26, 0); window.__h.camLook(0, 0.7, 14); window.__h.build.cmd("pick", 6); });
      await sleep(1200);
      let placedMouse = 0;
      for (const [t, wx, wz] of [[6, -16, 31], [10, -13, 31], [3, -11, 30], [14, -17, 28]]) {
        await H(A, (t) => window.__h.build.cmd("pick", t), t);
        const sp = await H(A, (x, z) => window.__h.project(x, 0, z), wx, wz);
        await A.mouse.move(sp.x, sp.y, { steps: 4 }); await sleep(150);
        const g = (await S(A)).build.ghost;
        const c0 = (await S(A)).count;
        await A.mouse.click(sp.x, sp.y); await sleep(600);
        if ((await S(A)).count === c0 + 1 && Math.abs(g.x - wx) <= 1 && Math.abs(g.z - wz) <= 1) placedMouse++;
        else log("   mouse place at " + wx + "," + wz + " ghost " + JSON.stringify(g) + " reason " + (await S(A)).build.reason);
      }
      check(placedMouse === 4, "mouse: the ghost follows the cursor and a click places (" + placedMouse + "/4)");
      await shot(A, "mouse-hover-ghost");

      // --- standing on pieces, ramps, movers
      await H(A, () => window.__h.build.close());
      await H(A, () => window.__h.drop(-20, 4, 12)); await sleep(900);
      s = await S(A);
      check(s.player.grounded && Math.abs(s.player.y - 3.3) < 0.08, "dropped on the 2-block stack with the lifted plank on it: stands on the plank (y " + s.player.y.toFixed(2) + ")");
      await H(A, () => window.__h.drop(-20, 2.4, 10.2)); await sleep(700);
      s = await S(A);
      check(s.player.grounded && s.player.y < 0.2, "beside the stack: back on the cushions (y " + s.player.y.toFixed(2) + ")");
      const ramp = (await H(A, () => window.__h.find((r) => r[1] === 13)))[0];
      if (ramp) {
        const rx = ramp[2] / 10, rz = ramp[4] / 10, yaw = ramp[5] * Math.PI / 4;
        await H(A, (x, z, y) => { window.__h.teleport(x - Math.sin(y) * 2.2, z - Math.cos(y) * 2.2, y); window.__h.cam.yaw = y; }, rx, rz, yaw);
        await sleep(200);
        await A.keyboard.down("KeyW"); await sleep(1000); await A.keyboard.up("KeyW"); await sleep(200);
        s = await S(A);
        check(s.maxY >= ramp[3] / 10 + 0.8, "walking up a ramp (it rises toward its facing): reached y " + s.maxY.toFixed(2));
      } else check(false, "a ramp exists");
      const mover = (await H(A, () => window.__h.find((r) => r[1] === 18)))[0];
      const me0 = await H(A, (id) => window.__h.entry(id), mover[0]);
      let m0 = null, m1 = null;
      for (let tries = 0; tries < 3; tries++) {
        await H(A, (cx, cz, top) => { const n = window.__h.moverNow(cx, cz, top); window.__h.drop(n.x, n.h + 0.4, n.z); }, me0.cx, me0.cz, mover[3] / 10 + 0.3);
        await sleep(300);
        m0 = await S(A);
        await sleep(900);
        m1 = await S(A);
        if (m1.player.grounded && m1.player.y > mover[3] / 10) break;
      }
      check(m1.player.grounded && Math.abs(m1.player.y - (mover[3] / 10 + 0.3)) < 0.1 && Math.hypot(m1.player.x - m0.player.x, m1.player.z - m0.player.z) > 0.3,
        "standing on a moving platform: carried " + Math.hypot(m1.player.x - m0.player.x, m1.player.z - m0.player.z).toFixed(2) + " m, still on top");
      // --- effects (the seed Wobble Run + the new pieces)
      const jp = (await H(A, () => window.__h.find((r) => r[1] === 14)))[0];
      await H(A, (x, z) => window.__h.teleport(x, z, 0), jp[2] / 10, jp[4] / 10); await sleep(1300);
      s = await S(A);
      check(s.events.jump >= 1 && s.maxY > 4, "jump pad: boing, up to " + s.maxY.toFixed(1) + " m");
      const sp = (await H(A, () => window.__h.find((r) => r[1] === 15)))[0];
      await H(A, (x, z) => window.__h.teleport(x, z, 0), sp[2] / 10, sp[4] / 10); await sleep(250);
      s = await S(A);
      check(s.events.speed >= 1 && s.player.maxSpeed > 5, "speed pad: x1.8 (" + s.player.maxSpeed.toFixed(1) + ")");
      const fl = (await H(A, () => window.__h.find((r) => r[1] === 19)))[0];
      await H(A, (x, z) => window.__h.teleport(x + 0.4, z, 0), fl[2] / 10, fl[4] / 10); await sleep(300);
      s = await S(A);
      check(s.events.flag >= 1 && s.checkpoint, "checkpoint flag: touched, it is my respawn point now");
      const lv = (await H(A, () => window.__h.find((r) => r[1] === 17)))[0];
      await H(A, (x, z) => window.__h.teleport(x + 0.6, z + 0.6, 0), lv[2] / 10, lv[4] / 10); await sleep(300);
      s = await S(A);
      check(s.events.lava >= 1 && Math.hypot(s.player.x - s.checkpoint.x, s.player.z - s.checkpoint.z) < 0.6, "lava: TOO HOT, back to the checkpoint flag");
      const sn = (await H(A, () => window.__h.find((r) => r[1] === 16)))[0];
      await H(A, (x, z) => window.__h.teleport(x + 1.0, z, 0), sn[2] / 10, sn[4] / 10);
      await sleep(5500);
      s = await S(A);
      check(s.events.spin >= 1, "spinner: its bar knocked me away (" + s.events.spin + "x)");
      const bl = (await H(A, () => window.__h.find((r) => r[1] === 20)))[0];
      await H(A, (x, y, z) => window.__h.drop(x - 0.8, y + 0.2, z), bl[2] / 10, bl[3] / 10, bl[4] / 10); await sleep(500);
      await key(A, "KeyE"); await sleep(200);
      check((await S(A)).events.bell >= 1, "finish bell: E rings it");
      const hp = (await H(A, () => window.__h.find((r) => r[1] === 21)))[0];
      const hy = hp[3] / 10, hyaw = hp[5] * Math.PI / 4;
      await H(A, (x, y, z, yw) => window.__h.drop(x - Math.sin(yw) * 0.2, y + 1.3, z - Math.cos(yw) * 0.2), hp[2] / 10, hy, hp[4] / 10, hyaw);
      await sleep(150);
      check((await S(A)).events.hoop >= 1, "hoop: passing through its ring sparkles");

      // --- delete rules
      await H(A, () => { window.__h.teleport(-14, 26, 0); window.__h.camLook(0, 0.75, 14); });
      await key(A, "KeyB"); await sleep(1200);
      await key(A, "KeyX"); await sleep(200);
      s = await S(A);
      check(s.aui.del === true && s.aui.canDelete === false, "X: the delete tool (canDelete false before 5 minutes)");
      const victim = (await H(A, () => window.__h.find((r) => r[1] === 6 && Math.abs(r[2] + 160) <= 10 && Math.abs(r[4] - 310) <= 10)))[0];
      const vp = await H(A, (x, z) => window.__h.project(x, 0.3, z), victim[2] / 10, victim[4] / 10);
      await A.mouse.move(vp.x, vp.y, { steps: 3 }); await sleep(200);
      await A.mouse.click(vp.x, vp.y); await sleep(300);
      s = await S(A);
      check(s.count > 0 && (await H(A, (id) => !!window.__h.map.get(id), victim[0])) && /5 minutes/.test(s.build.reason), "deleting before 5 minutes is refused: \"" + s.build.reason + "\"");
      await H(A, () => window.__h.setSeconds(400)); await sleep(400);
      const vp2 = await H(A, (x, z) => window.__h.project(x, 0.3, z), victim[2] / 10, victim[4] / 10);
      vp.x = vp2.x; vp.y = vp2.y;
      await A.mouse.move(vp.x + 1, vp.y, { steps: 2 }); await sleep(250);
      s = await S(A);
      check(s.build.target === victim[0], "the piece under the cursor is highlighted red");
      await shot(A, "delete-highlight");
      await A.mouse.click(vp.x + 1, vp.y); await sleep(250);
      check(!(await H(A, (id) => !!window.__h.map.get(id), victim[0])), "...and a click removes it (poof)");
      const v2 = (await H(A, () => window.__h.find((r) => r[1] === 10 && Math.abs(r[2] + 130) <= 10 && Math.abs(r[4] - 310) <= 10)))[0];
      const r2 = await H(A, (id) => window.__h.build.deleteId(id), v2 && v2[0]);
      check(!r2.ok && /Slow down/.test(r2.reason), "a second delete within 0.5 s is refused");
      const seedPad = await H(A, () => window.__h.build.placeAt(10, 9, 15.6, 0));
      check(!seedPad.ok, "nothing can be built on the spawn pad (protected): " + seedPad.reason);
      await sleep(600);
      await key(A, "KeyZ", "Control"); await sleep(300);
      check(await H(A, (id) => !!window.__h.map.get(id), victim[0]), "Ctrl+Z: undo brings the deleted stone back");
      await key(A, "KeyX"); await sleep(100);
      await key(A, "KeyB"); await sleep(200);
      check(!(await S(A)).build.open, "B closes build mode");

      // --- reload: the map is back
      await H(A, () => window.__h.flush());
      const idsBefore = await H(A, () => window.__h.ids());
      await A.reload({ waitUntil: "load" });
      await A.waitForFunction(() => window.__h && window.__h.ready, { timeout: 30000 });
      await sleep(500);
      await H(A, () => window.__h.setSeconds(400));
      const idsAfter = await H(A, () => window.__h.ids());
      check(JSON.stringify(idsAfter) === JSON.stringify(idsBefore) && idsAfter.length > 130, "reload: the same " + idsAfter.length + " pieces come back from kv");
      check(st.puts > 0 && st.puts < 80, "saving cost " + st.puts + " kv puts / " + st.gets + " gets so far");

      // ====================================================================================== a second page
      if (run("two")) {
        log("two pages: live edits, forged edits, granted builder");
        const Bp = await open("boss=0&pid=bbbbbbbbbbbb&rid=rB&ns=" + NSA);
        await sleep(700);
        const nB0 = (await S(Bp)).count;
        check(nB0 === idsAfter.length, "page B loads the same map (" + nB0 + ")");
        const placed = await H(A, () => { window.__h.teleport(-6, 24, 0); return window.__h.build.placeAt(12, -6, 27, 0); });
        await sleep(500);
        check(placed.ok && (await H(Bp, (id) => !!window.__h.map.get(id), placed.id)), "A's new pillar shows on page B at once (live edit)");
        await sleep(600);
        const gone = await H(A, (id) => window.__h.build.deleteId(id), placed.id);
        await sleep(500);
        check(gone.ok && !(await H(Bp, (id) => !!window.__h.map.get(id), placed.id)), "A's delete shows on page B");
        const bOpen = await H(Bp, () => window.__h.build.open());
        check(!bOpen && !(await S(Bp)).build.open, "page B (no permission) cannot open build mode");
        const ign0 = (await S(A)).events.ignored;
        await H(Bp, () => window.__h.forge(["evil1", 10, -60, 0, 300, 0, 99999999]));
        await H(Bp, () => window.__h.forge(["s0001", -1, 0, 0, 0, 0, 99999999]));
        await sleep(500);
        s = await S(A);
        check(s.events.ignored >= ign0 + 2 && !(await H(A, () => !!window.__h.map.get("evil1"))) && (await H(A, () => !!window.__h.map.get("s0001"))), "B's forged edits (a block, a seed delete) are ignored by A");
        await H(A, () => window.__h.grant("bbbbbbbbbbbb", true));
        await sleep(800);
        const bp = await H(Bp, () => { window.__h.teleport(-10, 24, 0); return window.__h.build.placeAt(10, -10, 27, 0); });
        await sleep(600);
        check(bp.ok && (await H(A, (id) => !!window.__h.map.get(id), bp.id)), "once granted, B builds and A sees it");
        const bd = await H(Bp, () => window.__h.build.deleteId("s0090"));
        check(!bd.ok && /5 minutes/.test(bd.reason), "B (0 arena seconds) still cannot delete");
        await H(Bp, () => window.__h.flush());
        await shot(Bp, "page-b-sees-edits");
        await Bp.close();
      }
      await A.close();
    }

    // ======================================================================================== the full map budget
    if (run("full")) {
      log("the full 400-piece worst case");
      const F = await open("boss=1&pid=aaaaaaaaaaaa&rid=rF&ns=arenat-full");
      const m = await H(F, () => window.__h.measureWorst());
      check(m.count === 400, "400 pieces drawn");
      check(m.tris <= 52000, "renderer.info: " + m.tris + " tris <= 52k (main " + m.stats.tris + " + shadow)");
      check(m.calls <= 28, "renderer.info: " + m.calls + " calls <= 28 (incl. shadow)");
      await H(F, () => window.__h.showWorst(true)); await sleep(500);
      await shot(F, "full-400-pieces");
      await F.close();
    }

    // ======================================================================================== phone 390x844, touch
    if (run("phone")) {
      log("phone 390x844: touch");
      const Pp = await open("boss=1&touch=1&pid=aaaaaaaaaaaa&rid=rP&sec=400&ns=" + NSA + "p", { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
      await H(Pp, () => { window.__h.teleport(16, 27, 0); window.__h.camLook(0, 0.7, 14); });
      await sleep(400);
      const bb = await Pp.$("#bbtn"); const bbb = await bb.boundingBox();
      await Pp.touchscreen.tap(bbb.x + bbb.width / 2, bbb.y + bbb.height / 2); await sleep(900);
      let s = await S(Pp);
      check(s.build.open, "the hammer button opens build mode by touch");
      const palBox = await H(Pp, () => { const r = document.getElementById("pal").getBoundingClientRect(); return { top: r.top, left: r.left, h: r.height }; });
      check(palBox.top > 844 * 0.6, "the palette is a bottom sheet (top " + Math.round(palBox.top) + " px)");
      let placedTouch = 0;
      for (const t of [10, 0, 12]) {
        const sp = await H(Pp, (t) => {
          const h = window.__h, top = document.getElementById("pal").getBoundingClientRect().top;
          const cand = []; for (let dz = 3; dz <= 12; dz++) for (let dx = -8; dx <= 8; dx++) cand.push([dx, dz]);
          for (const [dx, dz] of cand) {
            const x = Math.round(h.player.x) + dx, z = Math.round(h.player.z) + dz;
            if (h.map.check(t, x, 0, z) || h.pieces.footprintTop(t, x, z, 0) > 0 || h.pieces.pick(x, z, 1.8)) continue;
            const q = h.project(x, 0, z);
            if (q.x > 190 && q.x < 300 && q.y > 120 && q.y < top - 40) return [x, z];
          }
          return null;
        }, t);
        if (!sp) { log("   no on-screen spot for " + t); continue; }
        const [wx, wz] = sp;
        const card = await Pp.$('#pal .card[data-type="' + t + '"]');
        if (!card) { const cat = t >= 10 ? "obby" : "nature"; const tab = await Pp.$('#pal .tabs button[data-cat="' + cat + '"]'); const tb = await tab.boundingBox(); await Pp.touchscreen.tap(tb.x + 5, tb.y + 5); await sleep(200); }
        const card2 = await Pp.$('#pal .card[data-type="' + t + '"]');
        await card2.evaluate((e) => e.scrollIntoView({ inline: "center", block: "nearest" }));
        const cb = await card2.boundingBox();
        await Pp.touchscreen.tap(cb.x + cb.width / 2, cb.y + cb.height / 2); await sleep(200);
        const pt = await H(Pp, (x, z) => window.__h.project(x, 0, z), wx, wz);
        await Pp.touchscreen.tap(pt.x, pt.y); await sleep(300);
        s = await S(Pp);
        const c0 = s.count;
        const gOk = Math.abs(s.build.ghost.x - wx) <= 1 && Math.abs(s.build.ghost.z - wz) <= 1 && s.build.ghost.mode === "touch";
        if (!gOk) log("   tap ghost " + JSON.stringify(s.build.ghost) + " want " + wx + "," + wz + " tap " + JSON.stringify(pt));
        const ok0 = (await S(Pp)).count === c0;
        const tick = await Pp.$("#side button.big"); const tbx = await tick.boundingBox();
        await Pp.touchscreen.tap(tbx.x + tbx.width / 2, tbx.y + tbx.height / 2); await sleep(650);
        if (gOk && ok0 && (await S(Pp)).count === c0 + 1) placedTouch++;
      }
      check(placedTouch === 3, "touch: a tap moves the ghost (nothing placed), the tick places it (" + placedTouch + "/3)");
      await shot(Pp, "phone-build");
      const sideBox = await H(Pp, () => { const r = document.getElementById("side").getBoundingClientRect(); return { left: r.left, top: r.top, bottom: r.bottom }; });
      check(sideBox.left > 390 * 0.45, "the tick / rotate / up / down column is clear of the stick zone (left 45 %)");
      // the stick still walks while building
      const p0 = (await S(Pp)).player;
      const cv = { x: 80, y: 520 };
      await Pp.touchscreen.touchStart(cv.x, cv.y); await Pp.touchscreen.touchMove(cv.x, cv.y - 45); await sleep(800); await Pp.touchscreen.touchEnd();
      const p1 = (await S(Pp)).player;
      check(Math.hypot(p1.x - p0.x, p1.z - p0.z) > 0.8, "the move stick still walks while building (" + Math.hypot(p1.x - p0.x, p1.z - p0.z).toFixed(1) + " m)");
      const vis = await H(Pp, () => window.__h.visible());
      check(vis.mean > 40 && vis.std > 8, "phone: not a blank screen");
      await Pp.close();
    }
  } catch (e) {
    console.error(e);
    fails.push("crash: " + (e && e.message));
  }
  check(errors.length === 0, "no console errors" + (errors.length ? ": " + errors.slice(0, 5).join(" | ") : ""));
  await browser.close();
  srv.close();
  console.log("\n" + (fails.length ? fails.length + " FAILED:\n  " + fails.join("\n  ") : "ALL PASSED"));
  process.exit(fails.length ? 1 : 0);
})();
