// arena-net.js - the arena's network layer (ARENA.md A8). Plain ES module: NO three.js, NO DOM, so it runs in node 22+
// (global WebSocket) for tools/arena-net-unit.cjs and tools/arena-net-live.cjs.
//
// Transport: ONLY what the LIVE relay answers (A0, tools/relay-probe.cjs): a guest `join` (never a token), `move`,
// `state`, `chat`, `pong`. Never `build`, never `name`, never an unknown `t`, never a second join on one socket.
//
//   const net = createArenaNet({ url, prefix, softCap, maxRooms, room, name, pid, getState, WebSocket, now, ... });
//   net.connect() -> Promise<{ ok: true, room, roomNo } | { ok: false, reason: "off"|"offline"|"full"|"timeout"|"closed"|"dupe"|"kicked" }>
//   net.close(why)               closes 1000; nothing else is sent
//   net.status                   "idle" | "connecting" | "online" | "reconnecting" | "failed"   (net.reason after "failed")
//   net.room, net.roomNo, net.myId (the relay id: new on every connection, never an identity), net.pid, net.name
//   net.peers                    Map relayId -> peer (A8.5)
//   net.sendMove(x, y, z, yaw, anim) -> bool     the governor (A8.3) decides; true when a frame went out
//   net.event(ev) -> seq         appends { s: seq, ...ev } to the ring and schedules a state flush (A8.4)
//   net.dirty()                  something in getState() changed: flush soon
//   net.chat(text) -> { ok: true } | { ok: false, reason: "slow" (+ wait s) | "hate" | "personal" | "empty" | "off" | "offline" }
//   net.update(dt)               flushes, keepalive, liveness, overshoot, back-pressure, boss
//   net.sample(peer, out) -> bool   interpolated { x, y, z, yaw, anim, vx, vz } at (now - delay) into `out`, no allocation
//   net.leader() -> { pid, relayId, me, peer } | null       the arena boss (A8.7)
//   net.isBoss(), net.bossPeer(), net.bossLists() -> { b, f }, net.may(peerOrNull, "build" | "fly")  (null = me)
//   net.jumpscare(pids | "all", kind) -> { ok, s, to } | { ok: false, reason: "notboss" | "cooldown" (+ wait) | "nobody" }
//   net.scareWait() -> seconds until the boss may scare again;  net.checkScare(peer, ev, local) -> bool (victim side)
//   net.refreshFlags()           re-read mute / block for every peer (after the player changed a list)
//   net.on(type, fn) -> off()    "status"(s) "welcome"() "peer"(peer) "leave"(peer, why) "state"(peer, prev)
//                                "event"(peer, ev, first) "chat"({ peer|null, me, name, pid, text }) "boss"(cur, prev)
//                                "move"(peer) "live"(peer) "gap"(peer) "moving"(roomNo) "busy"()
//   net.stats                    { hz, R, N, sent, recv, sentPerS, recvPerS, lagMs, roomsTried, bp, stateChars, ... }
//   net.dropSocket()             tests: drop the socket as if the network died (the reconnect path runs)
// Everything resolves; nothing throws into the level; every handler runs in try/catch; every incoming frame is
// size-checked (<= 9000 chars) and parsed in try/catch.

import { ARENA_ON, ARENA_RELAY, ROOM_PREFIX, SOFT_CAP, MAX_ROOMS, FRAME_BUDGET, ARENA_EPOCH } from "./arena-config.js";
import { checkName } from "./names.js";
import { checkShirt, checkChat, cleanRemoteText } from "./textfilter.js";

export const STATE_MAX = 3800, RECV_MAX = 9000, RING_MAX = 12;
const PID_RE = /^[0-9a-f]{12}$/;
const ITEM_RE = /^[a-z]{2,12}$/;
const KEY_RE = /^[a-zA-Z][a-zA-Z0-9]{0,11}$/;
const KEEPALIVE = 3, KEEPALIVE_ALONE = 10, FLUSH_MIN = 0.25;
const LIVE_S = 8, REMOVE_S = 25, DUP_SILENT = 3, HOLD_CHAT_S = 2;
const BACKOFF = [1, 2, 4, 8, 15, 15];
const CONNECT_TIMEOUT_MS = 8000;
const SNAPS = 10;
const SCARE_COOLDOWN = 60, SCARE_GRACE = 60;
const BOSS_MARGIN = 10;                         // s: a challenger must lead the crowned player by more than this
const CHAT_RATE = 4, CHAT_WINDOW = 5.3;          // the relay allows 4 per 5 s (fixed window): a 5.3 s sliding window never trips it
const KNOWN = new Set(["v", "pid", "n", "score", "bt", "sec", "cos", "mv", "hp", "ko", "fly", "ty", "wig", "boss", "ev", "bp"]);
const MOVING = "wrjfsdgyxp";                    // locomotion codes that mean "moving" for the back-pressure sampler

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const fin = (v) => typeof v === "number" && Number.isFinite(v);
// untrusted positions / yaws (a griefer sent yaw 1e300: a while-loop angle wrap downstream never ended and froze every page)
const okPos = (a) => Array.isArray(a) && a.length === 3 && a.every((v) => fin(v) && Math.abs(v) < 10000);
const normYaw = (y) => ((y % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI) - Math.PI;
const r2 = (v) => Math.round(v * 100) / 100;
const r3 = (v) => Math.round(v * 1000) / 1000;

// the governor's per-client frame rate for a room of N live players (A8.3)
export function rateFor(N, budget = FRAME_BUDGET) {
  if (N < 2) return 14;
  return clamp(budget / (N * (N - 1)), 2, 14);
}

// ---------------------------------------------------------------------------------------------- anim codes (A8.3)
// "L A S T F V V": locomotion, one-shot, one-shot seq (base36), reserved "0", flags (base32), speed x10 (base36, 2)
const LOCO = "iwrjfsdgykxpzt", SHOT = "-SZLCPBWFRHEKMVTAGQ";
export function encodeAnim(loco, shot, seq, flags, speed) {
  const l = LOCO.indexOf(loco) >= 0 ? loco : "i";
  const a = SHOT.indexOf(shot) >= 0 ? shot : "-";
  const s = ((seq | 0) % 36 + 36) % 36;
  const f = clamp(flags | 0, 0, 31);
  const v = clamp(Math.round((speed || 0) * 10), 0, 1295);
  return l + a + s.toString(36) + "0" + f.toString(32) + (v < 36 ? "0" : "") + v.toString(36);
}
// parseAnim(str, out) -> out { loco, shot, seq, flags, speed }; unknown characters -> idle / none
export function parseAnim(str, out) {
  const o = out || {};
  const s = typeof str === "string" ? str : "";
  o.loco = s.length > 0 && LOCO.indexOf(s[0]) >= 0 ? s[0] : "i";
  o.shot = s.length > 1 && SHOT.indexOf(s[1]) >= 0 ? s[1] : "-";
  const q = s.length > 2 ? parseInt(s[2], 36) : 0;
  o.seq = Number.isFinite(q) ? q : 0;
  const f = s.length > 4 ? parseInt(s[4], 32) : 0;
  o.flags = Number.isFinite(f) ? f : 0;
  const v = s.length > 6 ? parseInt(s.slice(5, 7), 36) : 0;
  o.speed = Number.isFinite(v) ? v / 10 : 0;
  return o;
}

// ---------------------------------------------------------------------------------------------- the local tab lock (A8.3 "dupe")
// One arena per browser: a localStorage heartbeat (key platypus.arena.lock, refreshed every 2 s, stale after 6 s) plus a
// BroadcastChannel("platypus-arena") question "anyone here?". Detected LOCALLY, never over the network.
export function createTabLock(o = {}) {
  const key = o.key || "platypus.arena.lock";
  const store = o.storage !== undefined ? o.storage : (() => { try { return globalThis.localStorage || null; } catch (e) { return null; } })();
  const sess = o.session !== undefined ? o.session : (() => { try { return globalThis.sessionStorage || null; } catch (e) { return null; } })();
  const BC = o.BroadcastChannel !== undefined ? o.BroadcastChannel : globalThis.BroadcastChannel;
  const wall = o.wallNow || (() => Date.now());
  const waitMs = o.waitMs || 200;
  const rnd = () => Math.random().toString(36).slice(2, 10);
  let tabId = "";
  try { tabId = (sess && sess.getItem("platypus.arena.tab")) || ""; } catch (e) { tabId = ""; }
  if (!tabId) { tabId = rnd(); try { if (sess) sess.setItem("platypus.arena.tab", tabId); } catch (e) { /* blocked */ } }
  const nonce = rnd();
  let held = false, timer = 0, ch = null;
  const read = () => { try { const v = store && store.getItem(key); return v ? JSON.parse(v) : null; } catch (e) { return null; } };
  const write = () => { try { if (store) store.setItem(key, JSON.stringify({ id: tabId, t: wall() })); } catch (e) { /* full / blocked */ } };
  function openChannel() {
    if (ch || typeof BC !== "function") return;
    try {
      ch = new BC("platypus-arena");
      ch.onmessage = (e) => {
        const m = e && e.data;
        if (held && m && m.q === "who" && m.n !== nonce) { try { ch.postMessage({ a: "here", n: nonce }); } catch (er) { /* closed */ } }
      };
    } catch (e) { ch = null; }
  }
  async function acquire() {
    if (held) return true;
    const cur = read();
    if (cur && cur.id !== tabId && fin(cur.t) && Math.abs(wall() - cur.t) < 6000) return false;
    openChannel();
    if (ch) {
      let other = false;
      let probe = null;
      try {
        probe = new BC("platypus-arena");
        probe.onmessage = (e) => { const m = e && e.data; if (m && m.a === "here" && m.n !== nonce) other = true; };
        probe.postMessage({ q: "who", n: nonce });
      } catch (e) { probe = null; }
      await new Promise((r) => setTimeout(r, waitMs));
      try { if (probe) probe.close(); } catch (e) { /* closed */ }
      if (other) return false;
    }
    held = true;
    write();
    timer = setInterval(write, 2000);
    return true;
  }
  function release() {
    if (timer) { clearInterval(timer); timer = 0; }
    if (held) { const cur = read(); try { if (store && cur && cur.id === tabId) store.removeItem(key); } catch (e) { /* blocked */ } }
    held = false;
    try { if (ch) ch.close(); } catch (e) { /* closed */ }
    ch = null;
  }
  return { acquire, release, get held() { return held; }, tabId };
}

// ---------------------------------------------------------------------------------------------- validation (A8.4)
function pidList(a) {
  const out = [];
  if (!Array.isArray(a)) return out;
  for (let i = 0; i < a.length && out.length < 12; i++) if (typeof a[i] === "string" && PID_RE.test(a[i]) && out.indexOf(a[i]) < 0) out.push(a[i]);
  return out;
}
function cleanCos(c) {
  const o = { h: "", r: "", s: "", k: "", f: "", a: "", w: "", tx: "", c: 0 };
  if (!c || typeof c !== "object" || Array.isArray(c)) return o;
  for (const k of ["h", "r", "s", "k", "f", "a", "w"]) if (typeof c[k] === "string" && ITEM_RE.test(c[k])) o[k] = c[k];
  if (typeof c.tx === "string" && c.tx.length <= 200) { const ck = checkShirt(c.tx); if (ck.ok) o.tx = ck.text; }
  if (fin(c.c)) o.c = clamp(Math.round(c.c), 0, 5);
  return o;
}
function cleanEvents(a) {
  const out = [];
  if (!Array.isArray(a)) return out;
  for (let i = Math.max(0, a.length - 16); i < a.length; i++) {
    const e = a[i];
    if (!e || typeof e !== "object" || Array.isArray(e)) continue;
    if (!Number.isInteger(e.s) || e.s < 0 || e.s > 2147483647) continue;
    if (typeof e.k !== "string" || !/^[a-z]{1,8}$/.test(e.k)) continue;
    out.push(e);
  }
  out.sort((x, y) => x.s - y.s);
  return out;
}
// the score cap: (now - epoch) / 1000 + 2 days, skipped on a device whose clock is before epoch + 1 day
export function scoreCap(wallMs) {
  if (!fin(wallMs) || wallMs < ARENA_EPOCH + 86400000) return 1e9;
  return Math.min(1e9, Math.floor((wallMs - ARENA_EPOCH) / 1000) + 2 * 86400);
}
// validateState(raw, wallMs) -> a clean state object or null (no pid = not an arena player)
export function validateState(raw, wallMs) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  if (typeof raw.pid !== "string" || !PID_RE.test(raw.pid)) return null;
  const st = { v: 1, pid: raw.pid };
  const cn = typeof raw.n === "string" ? checkName(raw.n.slice(0, 40)) : { ok: false };
  st.n = cn.ok ? cn.name : "";
  const sc = Math.floor(Number(raw.score));
  st.score = Number.isFinite(sc) && sc > 0 ? Math.min(sc, scoreCap(wallMs)) : 0;
  st.bt = typeof raw.bt === "string" && /^[01]{0,17}$/.test(raw.bt) ? raw.bt : "";
  st.sec = raw.sec === 1 ? 1 : 0;
  st.cos = cleanCos(raw.cos);
  st.mv = [];
  if (Array.isArray(raw.mv)) for (let i = 0; i < raw.mv.length && st.mv.length < 4; i++) if (typeof raw.mv[i] === "string" && ITEM_RE.test(raw.mv[i])) st.mv.push(raw.mv[i]);
  st.hp = fin(raw.hp) ? clamp(Math.round(raw.hp), 0, 12) : 0;
  st.ko = raw.ko ? 1 : 0;
  st.fly = raw.fly ? 1 : 0;
  st.ty = raw.ty ? 1 : 0;
  st.bp = raw.bp ? 1 : 0;   // the sender is under back-pressure (A8.3): a fresh joiner does not stay
  st.wig = raw.wig && typeof raw.wig === "object" && typeof raw.wig.by === "string" && PID_RE.test(raw.wig.by) && fin(raw.wig.until)
    ? { by: raw.wig.by, until: raw.wig.until } : null;
  st.boss = raw.boss && typeof raw.boss === "object" && !Array.isArray(raw.boss)
    ? { b: pidList(raw.boss.b), f: pidList(raw.boss.f), js: fin(raw.boss.js) ? raw.boss.js : 0 } : null;
  st.ev = cleanEvents(raw.ev);
  // anything else the gameplay adds: short primitives only (<= 16 keys)
  let extra = 0;
  for (const k in raw) {
    if (extra >= 16 || KNOWN.has(k) || !KEY_RE.test(k)) continue;
    const v = raw[k];
    if (fin(v)) st[k] = v; else if (typeof v === "boolean") st[k] = v; else if (typeof v === "string") st[k] = v.slice(0, 40); else continue;
    extra++;
  }
  return st;
}

// ---------------------------------------------------------------------------------------------- the net
export function createArenaNet(opts = {}) {
  const url = opts.url || ARENA_RELAY;
  const prefix = opts.prefix || ROOM_PREFIX;
  const softCap = opts.softCap || SOFT_CAP;
  const joinCap = opts.joinCap || softCap;   // tests only: lets two joiners both "see 5" (a serialized relay never does that)
  const maxRooms = opts.maxRooms || MAX_ROOMS;
  const budget = opts.frameBudget || FRAME_BUDGET;
  const forced = typeof opts.room === "string" && opts.room ? opts.room.slice(0, 64) : null;
  const WS = opts.WebSocket !== undefined ? opts.WebSocket : globalThis.WebSocket;
  const nowMs = opts.now || (() => (typeof performance !== "undefined" ? performance.now() : Date.now()));
  const wallNow = opts.wallNow || (() => Date.now());
  const enabled = opts.on !== undefined ? !!opts.on : ARENA_ON;
  const getState = typeof opts.getState === "function" ? opts.getState : () => ({});
  const isMuted = typeof opts.isMuted === "function" ? opts.isMuted : () => false;
  const isBlocked = typeof opts.isBlocked === "function" ? opts.isBlocked : () => false;
  const chatOff = typeof opts.chatOff === "function" ? opts.chatOff : () => false;
  const toLook = typeof opts.toLook === "function" ? opts.toLook : null;
  const log = typeof opts.log === "function" ? opts.log : () => {};
  const lock = opts.lock !== undefined ? opts.lock
    : ((() => { try { return !!globalThis.localStorage; } catch (e) { return false; } })() ? createTabLock() : null);
  const T = () => nowMs() / 1000;
  const scareGrace = fin(opts.scareGrace) ? opts.scareGrace : SCARE_GRACE;   // tests only

  let pid = typeof opts.pid === "string" && PID_RE.test(opts.pid) ? opts.pid : "";
  if (!pid) { for (let i = 0; i < 12; i++) pid += "0123456789abcdef"[(Math.random() * 16) | 0]; }
  let myName = "";
  function setName(n) { const c = checkName(n); myName = c.ok ? c.name : "Platypus " + pid.slice(0, 4).toUpperCase(); }
  setName(opts.name);

  // ---- listeners
  const L = Object.create(null);
  function on(type, fn) {
    (L[type] || (L[type] = [])).push(fn);
    return () => { const a = L[type]; const i = a ? a.indexOf(fn) : -1; if (i >= 0) a.splice(i, 1); };
  }
  function emit(type, a, b, c) {
    const fs = L[type];
    if (!fs) return;
    for (let i = 0; i < fs.length; i++) { try { fs[i](a, b, c); } catch (e) { log("handler " + type + " threw: " + (e && e.message)); } }
  }

  // ---- connection state
  let sock = null, status = "idle", reason = "", room = "", roomNo = 0, myId = "", myOrder = 0, nextOrder = 0;
  let manualClose = false, moving = 0, reconnectTimer = 0, tickTimer = 0, connectBusy = false;
  let roomJoinedAt = 0, roomJoinedNo = 0, joinedRoomAt = 0;   // roomJoinedAt: first arrival in this room number (scare grace)
  const oldIds = new Set();                                    // my own previous relay ids (ghosts after a reconnect)
  const removed = new Map();                                   // relay id -> order, for peers removed for silence
  const peers = new Map();
  const held = [];                                             // chat lines waiting for their sender's first state
  const st = { hz: 0, R: 14, N: 1, sent: 0, recv: 0, sentPerS: 0, recvPerS: 0, lagMs: 0, roomsTried: 0, bp: false,
    stateChars: 0, maxStateChars: 0, moves: 0, states: 0, chats: 0, dropped: 0, bytesIn: 0, bytesOut: 0 };
  let secAt = 0, secSent = 0, secRecv = 0;

  function setStatus(s) { if (status !== s) { status = s; emit("status", s); } }

  // ---- the token bucket (A8.3): ONE budget for moves + state
  let tokens = 3, tokAt = 0, bpUntil = 0, slowTicks = 0, lastBpCheck = 0;
  function liveCount() { let n = 0; for (const p of peers.values()) if (p.live) n++; return n; }
  function rate() {
    const N = liveCount() + 1;
    let R = rateFor(N, budget);
    if (T() < bpUntil) R = Math.max(1.5, R / 2);
    return R;
  }
  function moveHz() { const N = liveCount() + 1; if (N < 2) return 0; return clamp(rate() - 1, 0, 10); }
  function refill() {
    const t = T();
    if (!tokAt) tokAt = t;
    tokens = Math.min(3, tokens + (t - tokAt) * rate());
    tokAt = t;
  }
  function take() { refill(); if (tokens >= 1) { tokens -= 1; return true; } return false; }

  function rawSend(obj) {
    if (!sock || sock.readyState !== 1) return false;
    const s = typeof obj === "string" ? obj : JSON.stringify(obj);
    try { sock.send(s); } catch (e) { return false; }
    st.sent++; secSent++; st.bytesOut += s.length;
    return true;
  }

  // ---- the event ring + state blob (A8.4)
  let ring = [], seq = 0, pending = false, pendingEv = false, lastFlush = 0, lastSentScore = 0, scoreAt = 0, lastBoss = null;
  let lastScareAt = 0, lastScareWall = 0, lastScaredAt = 0;
  function event(ev) {
    seq++;
    const e = Object.assign({}, ev || {});
    e.s = seq;
    if (typeof e.k !== "string") e.k = "fx";
    ring.push(e);
    while (ring.length > RING_MAX) {
      let i = ring.findIndex((x) => x.k !== "ed");
      if (i < 0) i = 0;
      ring.splice(i, 1);
    }
    pending = true; pendingEv = true;
    return seq;
  }
  function dirty() { pending = true; }

  // build the JSON text of my full state, kept <= STATE_MAX chars
  function stateJson() {
    let base = null;
    try { base = getState(); } catch (e) { base = null; }
    const s = Object.assign({}, base && typeof base === "object" ? base : {});
    s.v = 1; s.pid = pid; s.n = myName;
    // extras the gameplay adds travel only as short primitives (the receivers' rule), at most 16
    let extra = 0;
    for (const k of Object.keys(s)) {
      if (KNOWN.has(k)) continue;
      const v = s[k];
      if (extra >= 16 || !KEY_RE.test(k)) { delete s[k]; continue; }
      if (typeof v === "string") s[k] = v.slice(0, 40); else if (!fin(v) && typeof v !== "boolean") { delete s[k]; continue; }
      extra++;
    }
    const sc = Math.floor(Number(s.score));
    s.score = Number.isFinite(sc) && sc > 0 ? Math.min(sc, 1e9) : 0;
    // the sender never lets its own score jump inside one connection (receivers would flag it as a cheat, A8.7)
    const tn = T();
    if (scoreAt > 0) s.score = Math.min(s.score, lastSentScore + Math.floor(tn - scoreAt) + 20);
    if (tn >= bpUntil) delete s.bp; else s.bp = 1;
    if (s.boss && typeof s.boss === "object") {
      s.boss = { b: pidList(s.boss.b), f: pidList(s.boss.f), js: lastScareWall || (fin(s.boss.js) ? s.boss.js : 0) };
    } else s.boss = null;
    s.ev = ring.slice();
    let j = JSON.stringify(s);
    if (j.length > STATE_MAX) {
      while (j.length > STATE_MAX && s.ev.length) {
        let i = s.ev.findIndex((x) => x.k !== "ed");
        if (i < 0) i = 0;
        s.ev.splice(i, 1);
        j = JSON.stringify(s);
      }
      if (j.length > STATE_MAX && s.cos && typeof s.cos === "object") { s.cos = Object.assign({}, s.cos, { tx: "" }); j = JSON.stringify(s); }
      if (j.length > STATE_MAX && s.boss) { s.boss.b = s.boss.b.slice(0, 6); s.boss.f = s.boss.f.slice(0, 6); j = JSON.stringify(s); }
      if (j.length > STATE_MAX) {
        for (const k of Object.keys(s)) if (!KNOWN.has(k)) delete s[k];
        j = JSON.stringify(s);
      }
      if (j.length > STATE_MAX) { s.cos = null; s.mv = []; j = JSON.stringify(s); }
    }
    if (s.score !== lastSentScore || !scoreAt) { lastSentScore = s.score; scoreAt = tn; }
    lastBoss = s.boss;
    return j;
  }
  function sendState() {
    const j = stateJson();
    const ok = rawSend('{"t":"state","state":' + j + "}");
    if (ok) {
      st.states++; st.stateChars = j.length; if (j.length > st.maxStateChars) st.maxStateChars = j.length;
      lastFlush = T(); pending = false; pendingEv = false;
    }
    return ok;
  }

  // ---- peers
  function newPeer(id, order) {
    const t = T();
    return {
      id, pid: null, name: "", order, live: true, lastHeard: t, firstAt: t, lastStateAt: 0,
      state: null, look: null, score: 0, scoreAt: 0, hp: 0, ko: false, flying: false, typing: false, boss: null, wig: null,
      bt: "", sec: 0, mv: [], flags: 0, anim: "", muted: false, blocked: false, cheat: false, dupPid: false,
      lastSeq: -1, seenState: false, lastChat: "", lastChatAt: 0, record: null,
      snaps: { t: new Float64Array(SNAPS), x: new Float64Array(SNAPS), y: new Float64Array(SNAPS), z: new Float64Array(SNAPS),
        yaw: new Float64Array(SNAPS), anim: new Array(SNAPS).fill(""), n: 0, head: 0 },
      ivEma: 0, iv: new Float32Array(8), ivN: 0, ivHead: 0, lastMoveAt: 0, lastMoveAnim: "",
    };
  }
  const _pa = {};
  function pushSnap(p, x, y, z, yaw, anim) {
    const S = p.snaps, t = T();
    if (S.n > 0) {
      const h = S.head;
      const dx = x - S.x[h], dy = y - S.y[h], dz = z - S.z[h];
      if (dx * dx + dy * dy + dz * dz > 36) S.n = 0;          // a respawn / rewind: snap, no slide across the map
      else {
        const gap = t - S.t[h];
        const iv = p.ivEma > 0 ? p.ivEma : 0.25;
        // after standing still (no frames), hold the old position until one interval before this frame
        if (gap > Math.max(0.5, 2.5 * iv)) put(S, t - Math.min(iv, 0.3), S.x[h], S.y[h], S.z[h], S.yaw[h], S.anim[h]);
      }
    }
    put(S, t, x, y, z, yaw, anim);
  }
  function put(S, t, x, y, z, yaw, anim) {
    const i = S.n === 0 ? 0 : (S.head + 1) % SNAPS;
    S.t[i] = t; S.x[i] = x; S.y[i] = y; S.z[i] = z; S.yaw[i] = yaw; S.anim[i] = anim;
    S.head = i; if (S.n < SNAPS) S.n++;
  }
  function delayOf(p) {
    const iv = p.ivEma > 0 ? p.ivEma : (moveHz() > 0 ? 1 / moveHz() : 0.25);
    return clamp(2.2 * iv, 0.15, 0.45);
  }
  function sample(p, out) {
    if (!p || !p.snaps || p.snaps.n === 0) return false;
    const S = p.snaps;
    const rt = T() - delayOf(p);
    const h = S.head;
    let a = -1, b = -1;
    if (rt >= S.t[h]) {
      // past the newest: extrapolate for <= 0.25 s, then hold
      let vx = 0, vz = 0;
      // only a player whose newest frame says it is moving is extrapolated; one that stopped holds exactly there
      if (S.n >= 2 && MOVING.indexOf(S.anim[h][0] || "i") >= 0) {
        const pv = (h - 1 + SNAPS) % SNAPS, dt = S.t[h] - S.t[pv];
        if (dt > 0.001 && dt < 1) { vx = (S.x[h] - S.x[pv]) / dt; vz = (S.z[h] - S.z[pv]) / dt; }
      }
      const e = Math.min(rt - S.t[h], 0.25);
      out.x = S.x[h] + vx * e; out.y = S.y[h]; out.z = S.z[h] + vz * e; out.yaw = S.yaw[h]; out.anim = S.anim[h];
      out.vx = e < 0.25 ? vx : 0; out.vz = e < 0.25 ? vz : 0;
      return true;
    }
    for (let k = 1; k < S.n; k++) {
      const i = (h - k + SNAPS) % SNAPS;
      if (S.t[i] <= rt) { a = i; b = (i + 1) % SNAPS; break; }
    }
    if (a < 0) {   // older than everything we hold: the oldest
      const o = (h - (S.n - 1) + SNAPS) % SNAPS;
      out.x = S.x[o]; out.y = S.y[o]; out.z = S.z[o]; out.yaw = S.yaw[o]; out.anim = S.anim[o]; out.vx = 0; out.vz = 0;
      return true;
    }
    const span = S.t[b] - S.t[a];
    const f = span > 1e-6 ? clamp((rt - S.t[a]) / span, 0, 1) : 1;
    out.x = S.x[a] + (S.x[b] - S.x[a]) * f;
    out.y = S.y[a] + (S.y[b] - S.y[a]) * f;
    out.z = S.z[a] + (S.z[b] - S.z[a]) * f;
    let dy = S.yaw[b] - S.yaw[a];
    dy = ((dy + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
    out.yaw = S.yaw[a] + dy * f;
    out.anim = S.anim[a];
    out.vx = span > 1e-6 ? (S.x[b] - S.x[a]) / span : 0;
    out.vz = span > 1e-6 ? (S.z[b] - S.z[a]) / span : 0;
    return true;
  }

  function heard(p) {
    p.lastHeard = T();
    if (!p.live) { p.live = true; emit("live", p); recomputeBoss(); }
  }
  function flagsOf(p) {
    if (!p.pid) return;
    let m = false, b = false;
    try { m = !!isMuted(p.pid); } catch (e) { m = false; }
    try { b = !!isBlocked(p.pid); } catch (e) { b = false; }
    p.muted = m; p.blocked = b;
  }

  function processState(p, raw, first) {
    const v = validateState(raw, wallNow());
    if (!v) return;
    const prev = p.state;
    const t = T();
    if (!p.pid) { p.pid = v.pid; flagsOf(p); }
    else if (v.pid !== p.pid) v.pid = p.pid;                    // one connection = one pid (no hopping past a mute)
    // score plausibility: a rise bigger than the wall time between two states + 30 s = cheat (A8.7)
    if (p.scoreAt > 0 && v.score - p.score > (t - p.scoreAt) + 30) p.cheat = true;
    p.score = v.score; p.scoreAt = t;
    p.name = v.n || "Platypus " + p.pid.slice(0, 4).toUpperCase();
    p.hp = v.hp; p.ko = !!v.ko; p.flying = !!v.fly; p.typing = !!v.ty; p.boss = v.boss; p.wig = v.wig;
    p.bt = v.bt; p.sec = v.sec; p.mv = v.mv; p.bp = !!v.bp;
    if (toLook) { try { p.look = toLook(v.cos, p.name); } catch (e) { p.look = null; } }
    // back-pressure: a keepalive that comes > 2 s late (A8.3)
    if (p.lastStateAt > 0 && t - p.firstAt > 10 && t - p.lastStateAt > KEEPALIVE + 2 && p.live) stateLate = true;
    p.lastStateAt = t;
    p.state = v;
    const wasSeen = p.seenState;
    p.seenState = true;
    checkDups();
    recomputeBoss();
    // events: dedupe by s per relay id; the FIRST state only applies edits (no replay of old fights / scares)
    const ev = v.ev;
    if (ev.length) {
      const maxS = ev[ev.length - 1].s;
      if (first || !wasSeen) {
        for (let i = 0; i < ev.length; i++) if (ev[i].k === "ed" && ev[i].s > p.lastSeq) emit("event", p, ev[i], true);
      } else {
        if (p.lastSeq >= 0 && ev[0].s > p.lastSeq + 1) emit("gap", p);
        for (let i = 0; i < ev.length; i++) if (ev[i].s > p.lastSeq) emit("event", p, ev[i], false);
      }
      if (maxS > p.lastSeq) p.lastSeq = maxS;
    }
    emit("state", p, prev);
    if (held.length) releaseHeld(p);
  }

  function addPeer(rec, order) {
    if (!rec || typeof rec.id !== "string" || rec.id.length > 16) return null;
    if (rec.id === myId || oldIds.has(rec.id)) return null;
    let p = peers.get(rec.id);
    const isNew = !p;
    if (!p) { p = newPeer(rec.id, order); peers.set(rec.id, p); }
    p.record = { pos: rec.pos, yaw: rec.yaw, anim: rec.anim };
    if (okPos(rec.pos) && fin(rec.yaw)) {
      pushSnap(p, rec.pos[0], rec.pos[1], rec.pos[2], normYaw(rec.yaw), typeof rec.anim === "string" ? rec.anim.slice(0, 16) : "");
      p.anim = typeof rec.anim === "string" ? rec.anim.slice(0, 16) : "";
    }
    if (rec.state !== undefined && rec.state !== null) processState(p, rec.state, true);
    return isNew ? p : null;
  }
  function removePeer(p, why) {
    if (!peers.has(p.id)) return;
    peers.delete(p.id);
    if (why === "silent") removed.set(p.id, p.order);
    emit("leave", p, why);
    checkDups();
    recomputeBoss();
  }

  // duplicate pids (A8.3 / A8.5): a silent (>= 3 s) older connection is a ghost and goes; two LIVE ones both stay, and
  // the LATER one in join order is marked dupPid (no pid-keyed powers) until one is gone, so a copier who lifts a pid
  // from the state blob cannot dethrone the original. A peer claiming MY pid: same rule (meDup if THEY came first).
  let meDup = false;
  function checkDups() {
    const t = T();
    let anyMe = false;
    for (const p of peers.values()) p._d = false;
    for (const p of peers.values()) {
      if (!p.pid || !peers.has(p.id)) continue;
      if (p.pid === pid) {
        if (t - p.lastHeard >= DUP_SILENT) { removePeerQuiet(p, "replaced"); continue; }
        if (p.order < myOrder) anyMe = true; else p._d = true;       // the EARLIER connection keeps the pid's powers
        continue;
      }
      for (const q of peers.values()) {
        if (q === p || q.pid !== p.pid) continue;
        const sp = t - p.lastHeard, sq = t - q.lastHeard;
        if (sp >= DUP_SILENT && sq < sp) { removePeerQuiet(p, "replaced"); break; }
        if (sq >= DUP_SILENT && sp < sq) { removePeerQuiet(q, "replaced"); continue; }
        if (p.order < q.order) q._d = true; else p._d = true;      // the later copy gets nothing; the original keeps it
      }
    }
    for (const p of peers.values()) p.dupPid = p._d;
    meDup = anyMe;
  }
  const quietQueue = [];
  function removePeerQuiet(p, why) { peers.delete(p.id); quietQueue.push(p, why); }
  function drainQuiet() {
    while (quietQueue.length) { const p = quietQueue.shift(), why = quietQueue.shift(); emit("leave", p, why); }
  }

  // ---- the boss (A8.7): among LIVE peers + me, the highest score; ties -> earliest in join order; cheat / dupPid skipped
  let boss = null;
  function recomputeBoss() {
    drainQuiet();
    // Hysteresis that every client computes the same way (no private memory): whoever CLAIMS the crown in its own
    // last state (state.boss set; for me = what I last sent) keeps it while within BOSS_MARGIN s of the top score.
    // Without it two close totals swapped the crown back and forth (stale scores in flight).
    let bp = null, bs = -1, bo = 0, bme = false;
    let cp = null, cs = -1, co = 0, cme = false;
    if (status === "online" || status === "reconnecting") {
      if (!meDup) { bme = true; bs = lastSentScore; bo = myOrder; if (lastBoss) { cme = true; cs = lastSentScore; co = myOrder; } }
      for (const p of peers.values()) {
        if (!p.live || p.cheat || p.dupPid || !p.pid || !p.seenState) continue;
        if (bs < 0 || p.score > bs || (p.score === bs && p.order < bo)) { bp = p; bs = p.score; bo = p.order; bme = false; }
        if (p.boss && (cs < 0 || p.score > cs || (p.score === cs && p.order < co))) { cp = p; cs = p.score; co = p.order; cme = false; }
      }
      if (cs >= 0 && cs + BOSS_MARGIN >= bs) { bp = cp; bs = cs; bo = co; bme = cme; }
    }
    const curId = bme ? myId : bp ? bp.id : "";
    const prevId = boss ? boss.relayId : "";
    if (curId === prevId && (!boss || boss.me === bme)) { if (boss && bp) boss.peer = bp; return; }
    const prev = boss;
    boss = curId ? { pid: bme ? pid : bp.pid, relayId: curId, me: bme, peer: bme ? null : bp } : null;
    if (!!(boss && boss.me) !== !!(prev && prev.me)) pending = true;   // my claim (state.boss) changes: tell the room soon
    emit("boss", boss, prev);
  }
  function leader() { return boss; }
  function isBoss() { return !!(boss && boss.me); }
  function bossPeer() { return boss && !boss.me ? boss.peer : null; }
  function bossLists() {
    if (isBoss()) {
      let b = null;
      try { const s = getState(); b = s && s.boss; } catch (e) { b = null; }
      return { b: pidList(b && b.b), f: pidList(b && b.f) };
    }
    const p = bossPeer();
    const b = p && p.state && p.state.boss;
    return { b: b ? b.b : [], f: b ? b.f : [] };
  }
  // may(peer | null (= me), "build" | "fly"): authority is per CONNECTION (the boss connection) + the boss's lists by pid
  function may(p, what) {
    if (!boss) return false;
    if (!p) {
      if (meDup) return false;
      if (boss.me) return true;
      const l = bossLists();
      return (what === "fly" ? l.f : l.b).indexOf(pid) >= 0;
    }
    if (p.dupPid || !p.live || p.cheat || !p.pid) return false;
    if (!boss.me && boss.peer === p) return true;
    const l = bossLists();
    return (what === "fly" ? l.f : l.b).indexOf(p.pid) >= 0;
  }

  // ---- jumpscares (A8.7)
  function scareWait() { return lastScareAt ? Math.max(0, Math.ceil(SCARE_COOLDOWN - (T() - lastScareAt))) : 0; }
  function jumpscare(to, kind) {
    if (!isBoss()) return { ok: false, reason: "notboss" };
    const w = scareWait();
    if (w > 0) return { ok: false, reason: "cooldown", wait: w };
    const list = [];
    if (to === "all") { for (const p of peers.values()) if (p.live && p.pid && !p.dupPid && list.length < 12 && list.indexOf(p.pid) < 0) list.push(p.pid); }
    else if (Array.isArray(to)) {
      for (const x of to) {
        if (typeof x !== "string" || !PID_RE.test(x) || list.indexOf(x) >= 0 || list.length >= 12) continue;
        for (const p of peers.values()) if (p.pid === x && p.live) { list.push(x); break; }
      }
    }
    if (!list.length) return { ok: false, reason: "nobody" };
    lastScareAt = T(); lastScareWall = wallNow();
    const s = event({ k: "js", to: list, kind: clamp(kind | 0, 0, 3) });
    return { ok: true, s, to: list };
  }
  // the victim's side: local = { enabled, visible, busy, ko }
  function checkScare(p, ev, local) {
    const l = local || {};
    if (!p || !ev || ev.k !== "js" || !Array.isArray(ev.to) || ev.to.indexOf(pid) < 0) return false;
    if (!boss || boss.me || boss.peer !== p || p.dupPid) return false;
    if (l.enabled === false || l.visible === false || l.busy || l.ko) return false;
    let blk = false;
    try { blk = !!isBlocked(p.pid); } catch (e) { blk = false; }
    if (blk) return false;
    const t = T();
    if (!roomJoinedAt || t - roomJoinedAt < scareGrace) return false;
    if (lastScaredAt && t - lastScaredAt < SCARE_COOLDOWN) return false;
    lastScaredAt = t;
    return true;
  }

  // ---- chat
  const chatTimes = [];
  let chatSentAt = [];
  function chat(text) {
    let off = false;
    try { off = !!chatOff(); } catch (e) { off = false; }
    if (off) return { ok: false, reason: "off" };
    const c = checkChat(text);
    if (!c.ok) return c;
    if (status !== "online" || !sock) return { ok: false, reason: "offline" };
    const t = T();
    while (chatTimes.length && t - chatTimes[0] > CHAT_WINDOW) chatTimes.shift();
    if (chatTimes.length >= CHAT_RATE) return { ok: false, reason: "slow", wait: Math.max(1, Math.ceil(CHAT_WINDOW - (t - chatTimes[0]))) };
    if (!rawSend({ t: "chat", text: c.text })) return { ok: false, reason: "offline" };
    chatTimes.push(t); chatSentAt.push(t); if (chatSentAt.length > 8) chatSentAt.shift();
    st.chats++;
    return { ok: true, text: c.text };
  }
  function deliverChat(p, raw) {
    flagsOf(p);
    if (p.muted || p.blocked) return;
    let off = false;
    try { off = !!chatOff(); } catch (e) { off = false; }
    if (off) return;
    const text = cleanRemoteText(raw, "chat", false);
    if (!text) return;
    p.lastChat = text; p.lastChatAt = T();
    emit("chat", { peer: p, me: false, name: p.name, pid: p.pid, text });
  }
  function releaseHeld(p) {
    for (let i = 0; i < held.length; i++) if (held[i].id === p.id) { const h = held.splice(i, 1)[0]; i--; deliverChat(p, h.text); }
  }
  function onChat(m) {
    if (typeof m.text !== "string" || typeof m.id !== "string") return;
    if (m.id === myId) {
      if (chatSentAt.length) st.lagMs = Math.round((T() - chatSentAt.shift()) * 1000);
      const text = cleanRemoteText(m.text, "chat", false);
      if (text) emit("chat", { peer: null, me: true, name: myName, pid, text });
      return;
    }
    const p = peers.get(m.id);
    if (p) heard(p);
    if (!p || !p.pid) { if (held.length < 20) held.push({ id: m.id, text: m.text, at: T() }); return; }
    deliverChat(p, m.text);
  }

  // ---- incoming frames
  function onFrame(ws, data) {
    if (ws !== sock) return;
    lastRecvAt = T();
    st.recv++; secRecv++;
    if (typeof data !== "string") return;
    st.bytesIn += data.length;
    if (data.length > RECV_MAX) { st.dropped++; return; }
    let m = null;
    try { m = JSON.parse(data); } catch (e) { m = null; }
    if (!m || typeof m !== "object") return;
    try {
      switch (m.t) {
        case "ping": rawSend('{"t":"pong"}'); return;
        case "move": {
          let p = peers.get(m.id);
          if (!p) p = revive(m.id);
          if (!p) return;
          if (!okPos(m.pos) || !fin(m.yaw)) return;
          const anim = typeof m.anim === "string" ? m.anim.slice(0, 16) : "";
          const t = T();
          // inter-arrival while moving (back-pressure sampler + interpolation delay)
          if (p.lastMoveAt > 0) {
            const gap = t - p.lastMoveAt;
            if (gap < 1) p.ivEma = p.ivEma > 0 ? p.ivEma * 0.8 + gap * 0.2 : gap;
            if (gap < 3 && MOVING.indexOf(anim[0]) >= 0 && MOVING.indexOf(p.lastMoveAnim[0] || "i") >= 0) {
              p.iv[p.ivHead] = gap; p.ivHead = (p.ivHead + 1) % 8; if (p.ivN < 8) p.ivN++;
            }
          }
          p.lastMoveAt = t; p.lastMoveAnim = anim;
          pushSnap(p, m.pos[0], m.pos[1], m.pos[2], normYaw(m.yaw), anim);
          p.anim = anim;
          parseAnim(anim, _pa); p.flags = _pa.flags;
          heard(p);
          emit("move", p);
          return;
        }
        case "state": {
          let p = peers.get(m.id);
          if (!p) p = revive(m.id);
          if (!p) return;
          heard(p);
          processState(p, m.state, !p.seenState);
          return;
        }
        case "peer": {
          const rec = m.record;
          if (!rec || typeof rec.id !== "string") return;
          const p = addPeer(rec, removed.has(rec.id) ? removed.get(rec.id) : nextOrder++);
          if (p) { forceMove = true; emit("peer", p); }
          return;
        }
        case "bye": {
          const p = peers.get(m.id);
          removed.delete(m.id);
          if (p) removePeer(p, "bye");
          return;
        }
        case "chat": onChat(m); return;
        default: return;   // welcome / full after joining, build (never used by the arena), invite, ...
      }
    } catch (e) { log("frame error: " + (e && e.message)); }
  }
  // a frame from a relay id we removed for silence (its tab was asleep): bring it back at its old place in the order
  function revive(id) {
    if (typeof id !== "string" || id.length > 16 || id === myId || oldIds.has(id) || !removed.has(id)) return null;
    const p = newPeer(id, removed.get(id));
    removed.delete(id);
    peers.set(id, p);
    emit("peer", p);
    return p;
  }

  // ---- joining
  function attempt(place, n, noCap) {
    return new Promise((resolve) => {
      let ws = null, settled = false, opened = false, tJoin = 0;
      const done = (r) => { if (settled) return; settled = true; clearTimeout(timer); resolve(r); };
      if (typeof WS !== "function") { resolve({ ok: false, reason: "offline" }); return; }
      try { ws = new WS(url); } catch (e) { resolve({ ok: false, reason: "offline" }); return; }
      const timer = setTimeout(() => { done({ ok: false, reason: "timeout" }); try { ws.close(1000); } catch (e) { /* gone */ } }, CONNECT_TIMEOUT_MS);
      ws.onopen = () => {
        opened = true;
        tJoin = T();
        scoreAt = 0;   // a new connection: receivers see a new peer, its first score is free
        const join = { t: "join", place, name: myName, avatar: { v: 1, pid }, state: JSON.parse(stateJson()) };
        try { ws.send(JSON.stringify(join)); st.sent++; } catch (e) { done({ ok: false, reason: "closed" }); }
      };
      ws.onerror = () => { if (!settled) done({ ok: false, reason: opened ? "closed" : "offline" }); };
      ws.onclose = (e) => {
        if (!settled) { done({ ok: false, reason: e && e.code === 1013 ? "roomfull" : e && e.code === 1008 ? "kicked" : opened ? "closed" : "offline" }); return; }
        onSocketClose(ws, e);
      };
      ws.onmessage = (e) => {
        if (settled) { onFrame(ws, e.data); return; }
        let m = null;
        try { m = typeof e.data === "string" && e.data.length <= RECV_MAX ? JSON.parse(e.data) : null; } catch (er) { m = null; }
        if (!m) return;
        if (m.t === "ping") { try { ws.send('{"t":"pong"}'); } catch (er) { /* gone */ } return; }
        if (m.t === "full") { done({ ok: false, reason: "roomfull" }); return; }
        if (m.t !== "welcome" || typeof m.id !== "string") return;
        if (manualClose) { ws.onclose = null; try { ws.close(1000); } catch (er) { /* gone */ } done({ ok: false, reason: "closed" }); return; }
        const ps = Array.isArray(m.peers) ? m.peers : [];
        if (!noCap && !forced && ps.length >= joinCap) {
          ws.onclose = null; ws.onmessage = null;
          try { ws.close(1000); } catch (er) { /* gone */ }
          done({ ok: false, reason: "capped" });
          return;
        }
        st.lagMs = Math.round((T() - tJoin) * 1000);
        adopt(ws, m, place, n);
        done({ ok: true, room: place, roomNo: n });
      };
    });
  }
  function adopt(ws, m, place, n) {
    if (myId) oldIds.add(myId);
    const sameRoom = roomJoinedNo === n && room === place;
    sock = ws; myId = m.id; room = place;
    roomNo = n;
    if (!sameRoom || !roomJoinedAt) { roomJoinedAt = T(); roomJoinedNo = n; }
    joinedRoomAt = T(); lastRecvAt = T(); closingAt = 0;
    removed.clear();
    const ps = Array.isArray(m.peers) ? m.peers : [];
    const keep = new Set();
    for (const r of ps) if (r && typeof r.id === "string") keep.add(r.id);
    for (const p of Array.from(peers.values())) if (!keep.has(p.id) || !sameRoom) { peers.delete(p.id); emit("leave", p, "gone"); }
    nextOrder = 0;
    for (const r of ps) {
      const p = addPeer(r, nextOrder);
      const q = r && peers.get(r.id);
      if (q) { q.order = nextOrder; q.lastHeard = T(); q.live = true; }
      nextOrder++;
      if (p) emit("peer", p);
    }
    myOrder = nextOrder++;
    ring = [];
    pending = false; pendingEv = false;
    lastFlush = T();
    tokens = 2; tokAt = T();
    forceMove = true;
    bpUntil = 0; slowTicks = 0; stateLate = false; overshootAt = 0;
    checkDups();
    setStatus("online");
    recomputeBoss();
    emit("welcome");
  }
  // rooms first..maxRooms (or the forced room once) -> { ok, room, roomNo } | { ok: false, reason }
  async function joinLoop(first, noCap) {
    if (forced) { st.roomsTried++; const r = await attempt(forced, 1, true); return r.ok ? r : { ok: false, reason: r.reason === "roomfull" ? "full" : r.reason }; }
    let sawFull = false;
    for (let n = Math.max(1, first); n <= maxRooms; n++) {
      st.roomsTried++;
      const r = await attempt(prefix + n, n, noCap);
      if (r.ok) return r;
      if (manualClose) return { ok: false, reason: "closed" };
      if (r.reason === "roomfull" || r.reason === "capped") { sawFull = true; continue; }
      return r;
    }
    return { ok: false, reason: sawFull ? "full" : "closed" };
  }

  async function connect() {
    if (!enabled) { reason = "off"; setStatus("failed"); return { ok: false, reason: "off" }; }
    if (status === "online") return { ok: true, room, roomNo };
    if (connectBusy || moving) return { ok: false, reason: "closed" };
    stopTimers();
    connectBusy = true;
    manualClose = false;
    try {
      if (lock) {
        let ok = true;
        try { ok = await lock.acquire(); } catch (e) { ok = true; }
        if (!ok) { reason = "dupe"; setStatus("failed"); return { ok: false, reason: "dupe" }; }
      }
      setStatus("connecting");
      const r = await joinLoop(1, false);
      if (manualClose) { return { ok: false, reason: "closed" }; }
      if (r.ok) { startTick(); return { ok: true, room: r.room, roomNo: r.roomNo }; }
      fail(r.reason);
      return { ok: false, reason: reason };
    } finally { connectBusy = false; }
  }
  function fail(why) {
    reason = why === "roomfull" || why === "capped" ? "full" : why || "closed";
    stopTimers();
    if (sock) { const s = sock; sock = null; try { s.onclose = null; s.close(1000); } catch (e) { /* gone */ } }
    try { if (lock) lock.release(); } catch (e) { /* ignore */ }
    setStatus("failed");
  }
  function stopTimers() {
    if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = 0; }
    if (tickTimer) { clearInterval(tickTimer); tickTimer = 0; }
  }
  let lastUpdateAt = 0;
  let lastRecvAt = 0, closingAt = 0;   // the dead-socket watchdog (update)
  function startTick() {
    if (tickTimer) return;
    // keeps keepalives and liveness going while the page's frame loop is asleep (a hidden tab has no rAF)
    tickTimer = setInterval(() => { if (T() - lastUpdateAt > 0.5) update(0); }, 1000);
  }

  function onSocketClose(ws, e) {
    if (ws !== sock) return;
    sock = null;
    if (manualClose || moving) return;
    const code = e && e.code;
    if (code === 1008) { fail("kicked"); return; }
    if (code === 1013 && !forced && roomNo < maxRooms) { reconnectFrom(roomNo + 1, 0); return; }
    reconnectFrom(roomNo, 0);
  }
  function reconnectFrom(first, i) {
    setStatus("reconnecting");
    for (const p of peers.values()) p.live = false;   // remote players freeze and fade
    if (i >= BACKOFF.length) { fail("closed"); return; }
    reconnectTimer = setTimeout(async () => {
      reconnectTimer = 0;
      if (manualClose) return;
      const r = await joinLoop(first, false);
      if (manualClose) return;
      if (r.ok) return;
      if (r.reason === "kicked") { fail("kicked"); return; }
      reconnectFrom(first, i + 1);
    }, BACKOFF[i] * 1000);
  }

  // ---- overshoot (A8.3): a client whose place in the join order is >= SOFT_CAP moves itself to the next room
  let overshootAt = 0;
  async function moveRoom(n) {
    const from = roomNo;
    moving = n;
    emit("moving", n);
    setStatus("reconnecting");
    const s = sock; sock = null;
    try { if (s) { s.onclose = null; s.close(1000); } } catch (e) { /* gone */ }
    let r = await joinLoop(n, false);
    if (!r.ok && !manualClose) r = await attempt(prefix + from, from, true);   // nowhere better: stay where we were
    moving = 0;
    if (manualClose) return;
    if (!r.ok) reconnectFrom(from, 0);
  }

  // ---- back-pressure (A8.3)
  let stateLate = false;
  const _med = new Float32Array(8);
  function medianOf(p) {
    for (let i = 0; i < p.ivN; i++) _med[i] = p.iv[i];
    // tiny insertion sort on <= 8 values
    for (let i = 1; i < p.ivN; i++) { const v = _med[i]; let j = i - 1; while (j >= 0 && _med[j] > v) { _med[j + 1] = _med[j]; j--; } _med[j + 1] = v; }
    return _med[p.ivN >> 1];
  }
  function checkBackPressure(t) {
    const hz = moveHz();
    let eligible = 0, slow = 0;
    if (hz > 0) {
      const want = 2.5 / hz;
      for (const p of peers.values()) {
        if (!p.live || p.ivN < 4) continue;
        eligible++;
        if (medianOf(p) > want) slow++;
      }
    }
    if (eligible > 0 && slow * 2 > eligible) slowTicks++; else slowTicks = 0;
    if (slowTicks >= 5 || stateLate) {
      const fresh = t - roomJoinedAt < 10;
      if (t >= bpUntil) log("back-pressure on (" + (stateLate ? "late keepalive" : "slow moves") + ")");
      bpUntil = t + 20; slowTicks = 0; stateLate = false; pending = true;
      for (const p of peers.values()) { p.ivN = 0; p.ivHead = 0; }
      if (fresh && !forced) { emit("busy"); fail("full"); return; }
    }
  }

  // ---- the frame loop
  let forceMove = false, lastLive = 0;
  const lastMove = { x: 0, y: 0, z: 0, yaw: 0, anim: "", t: 0, set: false };
  const cur = { x: 0, y: 0, z: 0, yaw: 0, anim: "", set: false };   // the newest position the level gave us
  function sendMove(x, y, z, yaw, anim) {
    if (!fin(x) || !fin(y) || !fin(z) || !fin(yaw)) return false;
    const a = typeof anim === "string" ? anim.slice(0, 16) : "";
    cur.x = x; cur.y = y; cur.z = z; cur.yaw = yaw; cur.anim = a; cur.set = true;
    if (status !== "online" || !sock) return false;
    const t = T();
    const hz = moveHz();
    if (hz <= 0 && !forceMove) return false;
    const animChanged = a !== lastMove.anim;
    if (!forceMove && lastMove.set) {
      const dx = x - lastMove.x, dy = y - lastMove.y, dz = z - lastMove.z;
      let dyaw = Math.abs(yaw - lastMove.yaw); if (dyaw > Math.PI) dyaw = 2 * Math.PI - (dyaw % (2 * Math.PI));
      if (dx * dx + dy * dy + dz * dz <= 0.0009 && dyaw <= 0.03 && !animChanged) return false;
      if (hz <= 0 || t - lastMove.t < 1 / hz - (animChanged ? 0.05 : 0)) return false;
    }
    if (pendingEv && tokens < 2) { refill(); if (tokens < 2) return false; }   // event flushes go first
    if (!take()) return false;
    const ok = rawSend('{"t":"move","pos":[' + r2(x) + "," + r2(y) + "," + r2(z) + '],"yaw":' + r3(yaw) + ',"anim":' + JSON.stringify(a) + "}");
    if (ok) {
      st.moves++;
      lastMove.x = x; lastMove.y = y; lastMove.z = z; lastMove.yaw = yaw; lastMove.anim = a; lastMove.t = t; lastMove.set = true;
      forceMove = false;
    }
    return ok;
  }

  function update() {
    const t = T();
    lastUpdateAt = t;
    // dead-socket watchdog: a close the relay never answers leaves the socket CLOSING with no close event (seen LIVE with
    // dropSocket: the relay dropped us, the page stayed "online" alone forever); a dead network sends nothing at all
    // (the relay pings every ~20 s). Either way: treat it as dropped and run the normal reconnect path.
    if (status === "online" && sock) {
      const rs = sock.readyState;
      if (rs >= 2) { if (!closingAt) closingAt = t; } else closingAt = 0;
      if ((closingAt && t - closingAt > 3) || (lastRecvAt && t - lastRecvAt > 50)) {
        const s = sock; closingAt = 0;
        try { s.onclose = null; s.onmessage = null; s.close(); } catch (e) { /* gone */ }
        onSocketClose(s, { code: 1006 });
        statTick(t); return;
      }
    }
    if (status !== "online" || !sock) { statTick(t); return; }
    // liveness + duplicates + held chat, 4 times a second
    if (t - lastLive >= 0.25) {
      lastLive = t;
      let changed = false;
      for (const p of Array.from(peers.values())) {
        const silent = t - p.lastHeard;
        if (silent > REMOVE_S) { removePeer(p, "silent"); continue; }
        const live = silent < LIVE_S;
        if (live !== p.live) { p.live = live; changed = true; emit("live", p); }
      }
      checkDups();
      for (let i = 0; i < held.length; i++) if (t - held[i].at > HOLD_CHAT_S) { held.splice(i, 1); i--; }
      recomputeBoss();
      // a NEW joiner who finds the room under back-pressure in its first 10 s does not stay (A8.3)
      if (!forced && t - roomJoinedAt < 10) {
        for (const p of peers.values()) if (p.live && p.bp) { log("the room is under back-pressure: leaving"); emit("busy"); fail("full"); return; }
      }
      // overshoot: count the live players who joined before me
      if (!forced && roomNo < maxRooms && !moving) {
        let ahead = 0;
        for (const p of peers.values()) if (p.live && p.order < myOrder) ahead++;
        if (ahead >= softCap) {
          if (!overshootAt) overshootAt = t + 0.3 + Math.random() * 1.2;
          else if (t >= overshootAt) { overshootAt = 0; moveRoom(roomNo + 1); return; }
        } else overshootAt = 0;
      }
    }
    if (t - lastBpCheck >= 1) { lastBpCheck = t; checkBackPressure(t); if (status !== "online") return; }
    // state flush: events / dirty at most every 250 ms, keepalive every 3 s (10 s alone); only with a token
    const ka = liveCount() >= 1 ? KEEPALIVE : KEEPALIVE_ALONE;
    if (((pending && t - lastFlush >= FLUSH_MIN) || t - lastFlush >= ka) && take()) sendState();
    // a forced move (just joined / a new peer) goes out even when standing still
    if (forceMove && cur.set) sendMove(cur.x, cur.y, cur.z, cur.yaw, cur.anim);
    statTick(t);
  }
  function statTick(t) {
    if (!secAt) secAt = t;
    if (t - secAt >= 1) {
      const d = t - secAt;
      st.sentPerS = Math.round(secSent / d * 10) / 10; st.recvPerS = Math.round(secRecv / d * 10) / 10;
      secSent = 0; secRecv = 0; secAt = t;
    }
    st.N = liveCount() + 1; st.R = Math.round(rate() * 100) / 100; st.hz = Math.round(moveHz() * 100) / 100; st.bp = t < bpUntil;
  }

  function close(why) {
    manualClose = true;
    stopTimers();
    if (sock) { const s = sock; sock = null; try { s.onclose = null; s.onmessage = null; s.close(1000, typeof why === "string" ? why.slice(0, 60) : undefined); } catch (e) { try { s.close(1000); } catch (er) { /* gone */ } } }
    try { if (lock) lock.release(); } catch (e) { /* ignore */ }
    peers.clear(); held.length = 0; removed.clear();
    boss = null; myId = ""; lastBoss = null;
    setStatus("idle");
  }
  function dropSocket() {
    if (!sock) return false;
    const s = sock;
    try { if (typeof s.terminate === "function") s.terminate(); else s.close(4000); } catch (e) { /* gone */ }
    return true;
  }
  function refreshFlags() { for (const p of peers.values()) flagsOf(p); }

  return {
    connect, close, update, sendMove, event, dirty, chat, sample, leader, isBoss, bossPeer, bossLists, may,
    jumpscare, scareWait, checkScare, refreshFlags, on, dropSocket, setName,
    get status() { return status; }, get reason() { return reason; }, get room() { return room; }, get roomNo() { return roomNo; },
    get myId() { return myId; }, get myOrder() { return myOrder; }, get pid() { return pid; }, get name() { return myName; },
    get meDup() { return meDup; }, get moving() { return moving; }, get joinedAt() { return roomJoinedAt; },
    get score() { return lastSentScore; }, get ring() { return ring; },
    peers, stats: st,
  };
}
