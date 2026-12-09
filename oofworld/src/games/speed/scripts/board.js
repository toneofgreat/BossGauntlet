// src/games/speed/scripts/board.js — the TOP 10 SPEEDIEST board (owner request 2026-12-07).
//
// A big lit scoreboard standing in the safe zone, plus a "🏆 Top 10" button that opens the same
// list in a panel (readable on a phone). The rows are every player who ever played, ranked by the
// Speed they reached (ctx.services.games.speedTop / speedScore). With no online board (local dev,
// offline) it shows the players in this room instead, and says so.
//
// Like lifting's board: ONE THREE.Group through parts.addCustom, repainted at most every
// REDRAW_S of sim time, never per frame; all timing on ctx.time (no timers in games).

import { fmt } from "./config.js";
import { FLOOR_TOP, SAFE_X } from "./layout.js";

const ROWS = 10;
const TEX_W = 512, TEX_H = 680, HEAD_H = 160, ROW_H = 52;
const SIZE = [9, 12, 0.4];
// in the safe zone, left of the run-out lane, facing +Z (toward the treadmill and spawn)
const POS = [SAFE_X - 12, FLOOR_TOP + 1.2 + SIZE[1] / 2, -22];
const REDRAW_S = 1;
const FETCH_S = 30;   // the top list refreshes this often (and right after a submit)
const SUBMIT_S = 40;  // a GROWN Speed is claimed at most this often
const MEDAL = ["#d4af37", "#c8c8cd", "#cd7f32"];

let root = null, rootId = null, legIds = [], board = null;
let online = null;        // { rows, me } from the server, or null -> room fallback
let lastFetch = -1e9, lastSubmit = -1e9, sentBest = 0, fetching = false, lastSlot = -1;
let panel = null, panelList = null, panelNote = null;

function myName(ctx) {
  const s = ctx.services || {};
  try { const u = s.account && typeof s.account.username === "function" ? s.account.username() : null; if (u) return u; } catch { /* guest */ }
  try { const me = s.net && typeof s.net.self === "function" ? s.net.self() : null; if (me && me.name) return me.name; } catch { /* offline */ }
  return "";
}
function games(ctx) {
  const g = ctx.services && ctx.services.games;
  return g && typeof g.speedTop === "function" ? g : null;
}

// the room fallback: everybody here (their shared sp:state Speed when the room carries it) + you
function roomRows(ctx, speed) {
  const rows = [];
  const net = ctx.services && ctx.services.net;
  let list = [];
  try { list = net && typeof net.roster === "function" ? net.roster() || [] : []; } catch { list = []; }
  for (const o of list) {
    const v = o && o.state && Number.isFinite(o.state.speed) ? o.state.speed : null;
    if (v !== null) rows.push({ name: o.name || "Player", value: v, me: false });
  }
  rows.push({ name: myName(ctx) || "You", value: speed, me: true });
  rows.sort((a, b) => b.value - a.value);
  return rows.slice(0, ROWS).map((r, i) => ({ ...r, rank: i + 1 }));
}

// the online list, with YOUR live Speed folded in (your row moves up as you train, before the next submit)
function liveRows(ctx, speed) {
  if (!online) return null;
  const name = myName(ctx);
  const rows = online.rows.map((r) => ({ name: r.name, value: r.me ? Math.max(r.value, speed) : r.value, me: !!r.me }));
  if (!rows.some((r) => r.me) && speed > 0) rows.push({ name: name || "You", value: speed, me: true });
  rows.sort((a, b) => b.value - a.value);
  const top = rows.slice(0, ROWS).map((r, i) => ({ ...r, rank: i + 1 }));
  if (!top.some((r) => r.me) && online.me && top.length === ROWS) {
    top[ROWS - 1] = { name: name || "You", value: Math.max(online.me.value, speed), me: true, rank: online.me.rank };
  }
  return top;
}

function rowsFor(ctx, speed) { return liveRows(ctx, speed) || roomRows(ctx, speed); }

function paint(rows) {
  if (!board) return;
  const g = board.c2d;
  g.fillStyle = "#0c1020"; g.fillRect(0, 0, TEX_W, TEX_H);
  g.textAlign = "center"; g.textBaseline = "middle";
  g.fillStyle = "#37d0ff"; g.font = "bold 50px system-ui, sans-serif";
  g.fillText("🏃 TOP 10 SPEEDIEST", TEX_W / 2, 58, TEX_W - 24);
  g.fillStyle = "#9aa3b8"; g.font = "bold 22px system-ui, sans-serif";
  g.fillText(online ? "every player, all time" : "players in this server", TEX_W / 2, 108, TEX_W - 24);
  g.font = "bold 20px system-ui, sans-serif"; g.textAlign = "left"; g.fillText("#  NAME", 14, 142);
  g.textAlign = "right"; g.fillText("SPEED", TEX_W - 14, 142);
  for (let i = 0; i < ROWS; i++) {
    const y = HEAD_H + i * ROW_H, row = rows[i];
    g.fillStyle = i % 2 ? "#11152a" : "#161b33"; g.fillRect(0, y, TEX_W, ROW_H);
    if (!row) continue;
    if (row.rank <= 3) { g.globalAlpha = 0.28; g.fillStyle = MEDAL[row.rank - 1]; g.fillRect(0, y, TEX_W, ROW_H); g.globalAlpha = 1; }
    g.font = "bold 26px system-ui, sans-serif"; g.textBaseline = "middle";
    g.textAlign = "left"; g.fillStyle = "#9aa3b8"; g.fillText("#" + row.rank, 12, y + ROW_H / 2);
    g.fillStyle = row.me ? "#ffd84a" : "#f2f4fa"; g.fillText(row.name, 82, y + ROW_H / 2, 250);
    g.textAlign = "right"; g.fillStyle = row.me ? "#ffd84a" : "#7cf2a6"; g.fillText(fmt(row.value), TEX_W - 14, y + ROW_H / 2, 150);
    if (row.me) { g.strokeStyle = "#ffd84a"; g.lineWidth = 3; g.strokeRect(2, y + 2, TEX_W - 4, ROW_H - 4); }
  }
  board.tex.needsUpdate = true;
}

function paintPanel(ctx, rows) {
  if (!panelList) return;
  panelNote.textContent = online
    ? "The 10 fastest players ever in Speed Simulator. Your row is gold."
    : "Can't reach the online board right now: showing the players in this server.";
  panelList.textContent = "";
  if (!rows.length) { const e = document.createElement("div"); e.textContent = "Nobody yet. Train on the treadmill!"; e.style.cssText = "text-align:center;padding:12px;"; panelList.append(e); return; }
  for (const r of rows) {
    const e = document.createElement("div");
    e.style.cssText = "display:flex;gap:10px;align-items:center;padding:8px 10px;border-radius:10px;margin:4px 0;font-weight:800;"
      + "background:" + (r.rank <= 3 ? ["rgba(212,175,55,.28)", "rgba(200,200,205,.22)", "rgba(205,127,50,.25)"][r.rank - 1] : "rgba(255,255,255,.05)") + ";"
      + (r.me ? "outline:2px solid #ffd84a;" : "");
    const rank = document.createElement("span"); rank.textContent = "#" + r.rank; rank.style.cssText = "width:42px;opacity:.75;";
    const nm = document.createElement("span"); nm.textContent = r.name; nm.style.cssText = "flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" + (r.me ? "color:#ffd84a;" : "");
    const sp = document.createElement("span"); sp.textContent = "🏃 " + fmt(r.value); sp.style.cssText = "white-space:nowrap;";
    e.append(rank, nm, sp); panelList.append(e);
  }
}

function fetchTop(ctx) {
  const g = games(ctx);
  if (!g || fetching) return;
  fetching = true; lastFetch = ctx.time;
  g.speedTop().then((out) => {
    if (out && Array.isArray(out.rows)) online = { rows: out.rows, me: out.me || null };
    lastSlot = -1;
  }).catch(() => { /* keep what we had */ }).then(() => { fetching = false; });
}

function tickOnline(ctx, speed) {
  const g = games(ctx);
  if (!g) return;
  const best = Math.floor(speed);
  if (best > sentBest && best > 0 && ctx.time - lastSubmit >= SUBMIT_S) {
    lastSubmit = ctx.time;
    const was = sentBest; sentBest = best;
    g.speedScore(best, myName(ctx)).then((r) => {
      if (!r || !r.ok) { if (!r || r.reason === "network") sentBest = was; return; } // retry later
      lastFetch = -1e9; // show the new rank soon
    }).catch(() => { sentBest = was; });
  }
  if (ctx.time - lastFetch >= FETCH_S) fetchTop(ctx);
}

export function openPanel(ctx, speed) {
  if (panel) return;
  const p = ctx.services.ui.openPanel({ title: "🏆 Top 10 Speediest", onClose: () => { panel = null; panelList = null; panelNote = null; } });
  if (!p || !p.bodyEl) return;
  panel = p;
  panelNote = document.createElement("div");
  panelNote.style.cssText = "text-align:center;color:var(--oof-text-dim,#8a93a6);font-size:var(--oof-size-sm,13px);margin-bottom:8px;";
  panelList = document.createElement("div");
  p.bodyEl.append(panelNote, panelList);
  paintPanel(ctx, rowsFor(ctx, speed));
  if (ctx.time - lastFetch >= 5) fetchTop(ctx);
}

export function init(ctx) {
  dispose(ctx);
  const THREE = ctx.engine.THREE;
  root = new THREE.Group(); root.name = "speed-board";
  const canvas = document.createElement("canvas"); canvas.width = TEX_W; canvas.height = TEX_H;
  const tex = new THREE.CanvasTexture(canvas);
  if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
  const face = new THREE.MeshBasicMaterial({ map: tex }); // unlit: readable at any light
  const side = new THREE.MeshLambertMaterial({ color: "#1b2236" });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(SIZE[0], SIZE[1], SIZE[2]), [side, side, side, side, face, side]);
  mesh.position.set(POS[0], POS[1], POS[2]);
  root.add(mesh);
  rootId = ctx.engine.parts.addCustom(root);
  for (const s of [-1, 1]) {
    try {
      legIds.push(ctx.engine.parts.create({ size: [0.6, POS[1] - FLOOR_TOP, 0.6], position: [POS[0] + s * (SIZE[0] / 2 - 0.6), FLOOR_TOP + (POS[1] - FLOOR_TOP) / 2, POS[2] - 0.5], color: "#37d0ff", material: "metal" }));
    } catch { /* decor only */ }
  }
  board = { mesh, c2d: canvas.getContext("2d"), tex };
  online = null; lastFetch = -1e9; lastSubmit = -1e9; sentBest = 0; fetching = false; lastSlot = -1;
}

export function update(ctx, speed) {
  if (!root) return;
  const slot = Math.floor(ctx.time / REDRAW_S);
  if (slot === lastSlot) return;
  lastSlot = slot;
  tickOnline(ctx, speed);
  const rows = rowsFor(ctx, speed);
  paint(rows);
  if (panel) paintPanel(ctx, rows);
}

// for tests: what the board shows right now
export function debugRows(ctx, speed) { return { online: !!online, rows: rowsFor(ctx, speed) }; }

export function dispose(ctx) {
  if (rootId !== null && ctx) { try { ctx.engine.parts.remove(rootId); } catch { /* gone */ } }
  for (const id of legIds) { try { ctx.engine.parts.remove(id); } catch { /* gone */ } }
  if (root) root.traverse((o) => { if (o.geometry) o.geometry.dispose(); const m = o.material; for (const x of Array.isArray(m) ? m : m ? [m] : []) { if (x.map) x.map.dispose(); x.dispose(); } });
  if (panel) { try { panel.close(); } catch { /* closed */ } }
  root = null; rootId = null; legIds = []; board = null; online = null;
  panel = null; panelList = null; panelNote = null;
  fetching = false; lastSlot = -1;
}
