#!/usr/bin/env node
// tools/relay-probe.cjs - measures what the LIVE relay (wss://relay.platyfy.com) really does for realtime
// multiplayer, with real sockets. Read-mostly and tiny: guest joins only (no account, no token), throwaway
// room names "probe-xxxxxx", a few hundred frames in total, ~2 minutes, every socket closed at the end.
// Nothing it does is persisted on the relay: rooms, chat and builds live in the Durable Object's memory and
// are dropped when the room empties (tools/protocol.js drop()). The HTTP part only does GETs.
//
//   node platypus/tools/relay-probe.cjs            full run (~2 min, includes the 50-70 s idle-kill test)
//   node platypus/tools/relay-probe.cjs --quick    skips the idle-kill and room-cap tests (~20 s)
//   node platypus/tools/relay-probe.cjs --relay ws://127.0.0.1:8799   (a local `wrangler dev`)
//   node platypus/tools/relay-probe.cjs --json     prints the machine-readable result too
//   node platypus/tools/relay-probe.cjs --load 16,2   fan-out test with 16 sockets at 2 Hz (default 8,10)
//
// Exit code 0 when guest join + move relay + chat relay all work (the arena's minimum), else 1.
"use strict";
const path = require("path");

let WS = null;
try { WS = require(path.join(__dirname, "..", "..", "node_modules", "ws")); } catch (e) { WS = null; }
if (!WS && typeof globalThis.WebSocket === "function") WS = globalThis.WebSocket;
if (!WS) { console.error("no WebSocket: install ws in BossGauntlet or use Node >= 22"); process.exit(2); }
const usingWsPkg = typeof WS === "function" && WS.prototype && typeof WS.prototype.on === "function";

const argv = process.argv.slice(2);
const flag = (f) => argv.includes(f);
const opt = (f, d) => { const i = argv.indexOf(f); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
const RELAY = opt("--relay", "wss://relay.platyfy.com");
const HTTP = RELAY.replace(/^ws/, "http");
const QUICK = flag("--quick");
const UA = "relay-probe/1.0";

const rnd = (n) => { let s = ""; while (s.length < n) s += Math.random().toString(36).slice(2); return s.slice(0, n); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = () => Number(process.hrtime.bigint() / 1000n) / 1000; // ms, monotonic, shared by every client here
const stats = (a) => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  const q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
  return { n: s.length, min: +s[0].toFixed(1), p50: +q(0.5).toFixed(1), p90: +q(0.9).toFixed(1), max: +s[s.length - 1].toFixed(1) };
};

const R = { relay: RELAY, startedAt: new Date().toISOString(), checks: {}, notes: [] };
const check = (k, ok, detail) => { R.checks[k] = { ok: !!ok, detail }; console.log(`${ok ? "PASS" : "FAIL"}  ${k}${detail !== undefined ? "  " + (typeof detail === "string" ? detail : JSON.stringify(detail)) : ""}`); };
const info = (k, v) => { R.checks[k] = { info: v }; console.log(`INFO  ${k}  ${typeof v === "string" ? v : JSON.stringify(v)}`); };

const all = [];
// One socket. Keeps every decoded frame with its arrival time; answers the relay's ping unless told not to.
function client(label, { autoPong = true } = {}) {
  const c = { label, msgs: [], waiters: [], open: false, closed: null, autoPong, sent: 0, t0: now() };
  const ws = usingWsPkg ? new WS(RELAY, { headers: { "User-Agent": UA, Origin: "https://platyfy.com" } }) : new WS(RELAY);
  c.ws = ws;
  all.push(c);
  const onMsg = (data) => {
    let m = null;
    try { m = JSON.parse(String(data)); } catch (e) { m = { t: "<non-json>", raw: String(data).slice(0, 80) }; }
    m.__at = now();
    c.msgs.push(m);
    if (m.t === "ping" && c.autoPong) c.send({ t: "pong" });
    for (const w of [...c.waiters]) if (w.pred(m)) { c.waiters.splice(c.waiters.indexOf(w), 1); w.res(m); }
  };
  c.opened = new Promise((res, rej) => {
    const ok = () => { c.open = true; c.openMs = now() - c.t0; res(c); };
    const bad = (e) => rej(e instanceof Error ? e : new Error("ws error"));
    if (usingWsPkg) {
      ws.on("open", ok); ws.on("error", bad); ws.on("message", onMsg);
      ws.on("close", (code, reason) => { c.open = false; c.closed = { code, reason: String(reason || ""), at: now() }; });
      ws.on("unexpected-response", (req, res) => bad(new Error("HTTP " + res.statusCode)));
    } else {
      ws.addEventListener("open", ok); ws.addEventListener("error", bad);
      ws.addEventListener("message", (e) => onMsg(e.data));
      ws.addEventListener("close", (e) => { c.open = false; c.closed = { code: e.code, reason: e.reason, at: now() }; });
    }
  });
  c.send = (obj) => { if (!c.open) return false; c.sent++; ws.send(typeof obj === "string" ? obj : JSON.stringify(obj)); return true; };
  c.wait = (pred, ms = 4000) => new Promise((res) => {
    const hit = c.msgs.find((m) => !m.__used && pred(m));
    if (hit) { hit.__used = true; return res(hit); }
    const w = { pred: (m) => { if (pred(m)) { m.__used = true; return true; } return false; }, res };
    c.waiters.push(w);
    setTimeout(() => { const i = c.waiters.indexOf(w); if (i >= 0) { c.waiters.splice(i, 1); res(null); } }, ms);
  });
  c.count = (pred) => c.msgs.filter(pred).length;
  c.close = () => { try { ws.close(1000); } catch (e) { /* gone */ } };
  c.waitClosed = async (ms) => { const end = now() + ms; while (!c.closed && now() < end) await sleep(100); return c.closed; };
  return c;
}
async function joined(label, place, extra = {}, opts) {
  const c = client(label, opts);
  await c.opened;
  const t = now();
  c.send({ t: "join", place, name: label, ...extra });
  c.welcome = await c.wait((m) => m.t === "welcome" || m.t === "full", 6000);
  c.joinMs = now() - t;
  return c;
}

async function httpProbe() {
  const get = async (p) => {
    const t = now();
    try {
      const r = await fetch(HTTP + p, { headers: { "User-Agent": UA }, cache: "no-store" });
      const body = await r.text();
      return { status: r.status, ms: +(now() - t).toFixed(0), body: body.slice(0, 120), full: body };
    } catch (e) { return { status: 0, ms: +(now() - t).toFixed(0), body: String(e && e.message) }; }
  };
  const status = await get("/");
  info("http.status", { status: status.status, ms: status.ms, body: status.body });
  // Endpoint presence dates the deploy (OofCubes git): /api/battles/top 2026-09-12, likes/canRate 2026-09-16,
  // "OofCubes relay" banner renamed to "OofWorld" 2026-09-25, /api/places + /api/rooms 2026-11-12,
  // /api/cats 2026-11-15, /api/platypus 2026-11-23.
  const ep = {};
  for (const p of ["/api/battles/top", "/api/games?limit=1", "/api/rooms", "/api/places/visits", "/api/cats/top", "/api/platypus/top"]) ep[p] = (await get(p)).status;
  info("http.endpoints", ep);
  const g = await get("/api/games?limit=1");
  const banner = /OofCubes relay/.test(status.body) ? "OofCubes (pre-2026-09-25 rename)" : /OofWorld/.test(status.body) ? "OofWorld" : "?";
  info("deploy.estimate", `banner=${banner}; canRate=${/canRate/.test(g.full || "")}; places=${ep["/api/places/visits"]}; platypus=${ep["/api/platypus/top"]}`
    + " -> deployed build sits between 2026-09-16 13:02 (91bc4a3) and 2026-09-25 07:02 (4cbe56c)" );
  const lat = [];
  for (let i = 0; i < 5; i++) lat.push((await get("/api/games?limit=1&q=probe-nothing-" + rnd(4))).ms);
  info("http.read_latency_ms", stats(lat));
}

async function main() {
  console.log(`relay-probe -> ${RELAY}  (ws: ${usingWsPkg ? "ws package" : "global WebSocket"})`);
  await httpProbe();

  const room = "probe-" + rnd(6);
  info("room", room);

  // ---- idle / heartbeat: D never answers ping; started first so its timer runs during everything else
  let D = null;
  if (!QUICK) { D = await joined("probe-d" + rnd(3), "probe-" + rnd(6), {}, { autoPong: false }); }

  // ---- 1. guest join, no token, no account
  const A = await joined("probe-a" + rnd(3), room, { avatar: { hat: "beach", skin: "green" }, state: { score: 0, v: 1 } });
  check("join.guest_no_token", A.welcome && A.welcome.t === "welcome", A.welcome && { id: A.welcome.id, room: A.welcome.room, peers: A.welcome.peers.length, build: A.welcome.build.length, keys: Object.keys(A.welcome).filter((k) => k !== "__at" && k !== "__used") });
  info("connect_ms", { open: +A.openMs.toFixed(0), joinToWelcome: +A.joinMs.toFixed(0) });
  const B = await joined("probe-b" + rnd(3), room, { state: { score: 0 } });
  const peerAtA = await A.wait((m) => m.t === "peer");
  const bp = B.welcome && B.welcome.peers && B.welcome.peers[0];
  check("join.second_sees_first", !!bp && bp.id === A.welcome.id, bp);
  check("join.first_gets_peer", !!peerAtA, peerAtA && peerAtA.record);
  check("join.avatar_arbitrary_json_kept", !!bp && bp.avatar && bp.avatar.hat === "beach", bp && bp.avatar);
  info("join.name_echoed_as", bp && bp.name);

  // ---- 2. move relay, latency, ~10 Hz for 3 s
  const sentAt = new Map();
  for (let i = 0; i < 30; i++) {
    const tag = "s" + i; sentAt.set(tag, now());
    A.send({ t: "move", pos: [i * 0.5, 1.25, -3.75], yaw: i / 10, anim: tag });
    await sleep(100);
  }
  await sleep(600);
  const mv = B.msgs.filter((m) => m.t === "move" && /^s\d+$/.test(m.anim));
  const lat = mv.map((m) => m.__at - sentAt.get(m.anim));
  check("move.relayed_10hz", mv.length === 30, `${mv.length}/30 arrived, in order=${mv.every((m, i) => m.anim === "s" + i)}`);
  info("move.one_way_latency_ms (same machine clock)", stats(lat));
  info("move.fields_received", mv[0] && Object.keys(mv[0]).filter((k) => !k.startsWith("__")));
  check("move.not_echoed_to_sender", A.count((m) => m.t === "move") === 0);

  // anim is the only free-form field on move: is it really capped at 16 chars?
  A.send({ t: "move", pos: [0, 0, 0], yaw: 0, anim: "x".repeat(40) });
  const longAnim = await B.wait((m) => m.t === "move" && /^x+$/.test(m.anim));
  info("move.anim_cap", longAnim ? longAnim.anim.length : null);
  // extra fields on move are dropped?
  A.send({ t: "move", pos: [1, 2, 3], yaw: 0, anim: "extra", hit: { to: "x" } });
  const ex = await B.wait((m) => m.t === "move" && m.anim === "extra");
  info("move.extra_fields_forwarded", ex ? "hit" in ex : null);

  // burst: 100 as fast as possible -> any server-side rate limit on move?
  const bAt = now();
  for (let i = 0; i < 100; i++) A.send({ t: "move", pos: [i, 0, 0], yaw: 0, anim: "b" + i });
  for (let w = 0, last = -1; w < 40; w++) { // wait until it stops growing (max 10 s): delayed is not dropped
    await sleep(250); const g = B.count((m) => m.t === "move" && /^b\d+$/.test(m.anim)); if (g === last) break; last = g;
  }
  const burst = B.msgs.filter((m) => m.t === "move" && /^b\d+$/.test(m.anim));
  check("move.no_rate_limit_100_burst", burst.length === 100, `${burst.length}/100 arrived in ${burst.length ? (burst[burst.length - 1].__at - bAt).toFixed(0) : "?"} ms; A still open=${A.open}`);

  // ---- 3. state: arbitrary JSON (cosmetics, hit events, projectiles), echo, size limits
  const blob = { score: 5, cos: { hat: "tophat", shirt: { kind: "custom", text: "hi" }, aura: "interdim" }, ev: [{ k: "hit", to: B.welcome.id, dmg: 1, n: 7 }, { k: "wig", p: [1, 2, 3], v: [0, 0, 9] }], arr: [1, 2.5, null, true, "s"] };
  let t = now();
  A.send({ t: "state", state: blob });
  const st = await B.wait((m) => m.t === "state" && m.state && m.state.score === 5);
  check("state.arbitrary_json_relayed_verbatim", !!st && JSON.stringify(st.state) === JSON.stringify(blob), st ? `${(st.__at - t).toFixed(0)} ms` : "missing");
  check("state.not_echoed_to_sender", A.count((m) => m.t === "state") === 0);
  // sizes: the Worker drops any text frame > 8192 UTF-16 chars as a "bad" message
  for (const n of [4000, 8000, 8300]) {
    const pad = "p".repeat(n);
    const frame = JSON.stringify({ t: "state", state: { score: 5, sz: n, pad } });
    A.send(frame);
    const got = await B.wait((m) => m.t === "state" && m.state && m.state.sz === n, 2500);
    info(`state.frame_${frame.length}_chars`, got ? "relayed" : "DROPPED");
  }
  // state rate: 30 in a burst
  for (let i = 0; i < 30; i++) A.send({ t: "state", state: { score: 5, q: i } });
  await sleep(3000);
  info("state.burst_30_arrived", B.count((m) => m.t === "state" && m.state && Number.isInteger(m.state.q)));

  // ---- 4. chat: filter + rate limit + echo
  const clean = "hello from the probe " + rnd(4);
  A.send({ t: "chat", text: clean });
  const c1 = await B.wait((m) => m.t === "chat" && m.text === clean);
  const c1self = await A.wait((m) => m.t === "chat" && m.text === clean);
  check("chat.relayed", !!c1, c1 && { id: c1.id, name: c1.name, keys: Object.keys(c1).filter((k) => !k.startsWith("__")) });
  check("chat.echoed_to_sender", !!c1self);
  await sleep(5200); // let the 4-per-5-s window reset
  A.send({ t: "chat", text: "this is crap" });              // a mild word on the list
  A.send({ t: "chat", text: "probe helloshit glued" });     // glued form: only the 2026-11-13 filter catches it
  const sw = await B.wait((m) => m.t === "chat" && /this is/.test(m.text));
  const gl = await B.wait((m) => m.t === "chat" && /glued/.test(m.text));
  info("chat.filter_mild", sw && sw.text);
  info("chat.filter_glued (masked => new filter, raw => pre-2026-11-13 filter)", gl && gl.text);
  await sleep(5200);
  for (let i = 0; i < 7; i++) A.send({ t: "chat", text: "rate " + i });
  await sleep(1500);
  info("chat.rate_7_sent_arrived", B.count((m) => m.t === "chat" && /^rate \d$/.test(m.text)));
  await sleep(5200);
  A.send({ t: "chat", text: "L".repeat(300) });
  const lc = await B.wait((m) => m.t === "chat" && /^L+$/.test(m.text), 7000);
  info("chat.max_chars", lc ? lc.text.length : "dropped (rate window?)");

  // ---- 5. name change (guest only)
  B.send({ t: "name", name: "probe-renamed" });
  const nm = await A.wait((m) => m.t === "peer" && m.record && m.record.id === B.welcome.id);
  info("name.change_broadcast", nm && nm.record.name);

  // ---- 6. build: who may build (the leader = highest state.score, ties keep the earliest joiner)
  // A currently has score 5 (last state), B has 0 -> A leads.
  const part = (id, x, mat) => ({ t: "build", op: "add", id, part: { shape: "box", size: [2, 1, 2], position: [x, 0.5, 0], color: "#3a9a3a", material: mat, text: "tree" } });
  B.send(part("pb1", 0, "grass"));
  const bByB = await A.wait((m) => m.t === "build" && m.part && m.part.id === "pb1", 1500);
  check("build.non_leader_refused", !bByB);
  A.send(part("pa1", 4, "grass"));
  const bA_B = await B.wait((m) => m.t === "build" && m.part && m.part.id === "pa1");
  const bA_A = await A.wait((m) => m.t === "build" && m.part && m.part.id === "pa1");
  check("build.leader_add_relayed", !!bA_B, bA_B && bA_B.part);
  info("build.echoed_to_builder", !!bA_A);
  A.send({ t: "build", op: "add", id: "pa2", part: { shape: "cone", size: [1, 1, 1], position: [8, 0, 0], material: "stone", color: "red", extra: 1 } });
  const san = await B.wait((m) => m.t === "build" && m.part && m.part.id === "pa2");
  info("build.sanitised_unknowns", san && { shape: san.part.shape, material: san.part.material, color: san.part.color, extra: "extra" in san.part });
  // B raises its score -> B leads now; A's build is ignored
  B.send({ t: "state", state: { score: 99 } });
  await A.wait((m) => m.t === "state" && m.state && m.state.score === 99);
  A.send(part("pa3", 12, "grass"));
  const a3 = await B.wait((m) => m.t === "build" && m.part && m.part.id === "pa3", 1500);
  B.send(part("pb2", 16, "wood"));
  const b2 = await A.wait((m) => m.t === "build" && m.part && m.part.id === "pb2");
  check("build.leadership_follows_score", !a3 && !!b2, `old leader refused=${!a3}, new leader accepted=${!!b2}`);
  // late joiner gets the build in welcome
  const C = await joined("probe-c" + rnd(3), room);
  check("build.late_joiner_gets_parts", C.welcome && C.welcome.build.length >= 3, C.welcome && C.welcome.build.map((p) => p.id));
  info("room.peers_seen_by_third", C.welcome && C.welcome.peers.map((p) => ({ id: p.id, name: p.name, score: p.state && p.state.score, pos: p.pos })));
  B.send({ t: "build", op: "remove", id: "pb2" });
  const rm = await A.wait((m) => m.t === "build" && m.op === "remove" && m.id === "pb2");
  info("build.remove", !!rm);

  // ---- 7. reconnect: A drops, B sees bye; A comes back as a NEW id with nothing remembered
  const oldA = A.welcome.id;
  const closeAt = now();
  A.close();
  const bye = await B.wait((m) => m.t === "bye" && m.id === oldA);
  check("leave.bye_broadcast", !!bye, bye ? `${(bye.__at - closeAt).toFixed(0)} ms after close` : "none");
  const A2 = await joined("probe-a2" + rnd(2), room);
  info("reconnect.new_id", { old: oldA, now: A2.welcome && A2.welcome.id, sameId: A2.welcome && A2.welcome.id === oldA });
  info("reconnect.peers_after", A2.welcome && A2.welcome.peers.length);
  // a second join on the same socket is "abuse" and silently ignored
  A2.send({ t: "join", place: "probe-other" });
  await sleep(400);
  info("join.second_join_same_socket", A2.open ? "ignored (socket kept)" : "socket closed");

  // ---- 8. room persistence: everybody leaves, does the build survive?
  for (const c of [A2, B, C]) c.close();
  await sleep(1500);
  const E = await joined("probe-e" + rnd(3), room);
  check("build.lost_when_room_empties", E.welcome && E.welcome.build.length === 0, `parts after empty room: ${E.welcome && E.welcome.build.length}`);
  E.close();

  // ---- 9. abuse: unknown message types / garbage count toward a 40-per-10-s kill
  const F = await joined("probe-f" + rnd(3), "probe-" + rnd(6));
  F.send({ t: "hit", to: "x" });
  await sleep(300);
  info("unknown_type.single", F.open ? "ignored (counts as 1 bad)" : "closed");
  for (let i = 0; i < 42; i++) F.send("not json");
  const fc = await F.waitClosed(3000);
  info("abuse.42_bad_frames", fc ? `closed code ${fc.code}` : "still open");
  F.close();

  // ---- 9b. fan-out load. The relay sends one frame per receiver per move, so the cost is N*(N-1)*Hz
  // frames/s. Default 8 sockets at 10 Hz (nominal 560 out/s). --load N,HZ changes it (e.g. --load 16,2).
  // Measured 2026-12-03 from one home connection: everything is delivered (nothing dropped), but above
  // ~150-250 delivered frames/s for the whole room the relay queues and latency climbs into SECONDS.
  if (!QUICK) {
    const [LN, LHZ] = String(opt("--load", "8,10")).split(",").map(Number);
    const lr = "probe-" + rnd(6);
    const L = [];
    for (let i = 0; i < LN; i++) L.push(await joined("probe-l" + i, lr));
    await sleep(500);
    const sent = new Map();
    const ticks = Math.max(3, Math.round(LHZ * 2.5));
    const t0 = now();
    for (let k = 0; k < ticks; k++) {
      for (let i = 0; i < L.length; i++) { const tag = "l" + i + "_" + k; sent.set(tag, now()); L[i].send({ t: "move", pos: [i, 0, k], yaw: 0, anim: tag }); }
      await sleep(1000 / LHZ);
    }
    const sendMs = now() - t0;
    const count = () => { let g = 0; for (const c of L) for (const m of c.msgs) if (m.t === "move" && sent.has(m.anim)) g++; return g; };
    let last = -1; // wait until delivery stops growing (max 10 s): delayed is not the same as dropped
    for (let w = 0; w < 40; w++) { await sleep(250); const g = count(); if (g === last) break; last = g; }
    const lats = [];
    for (const c of L) for (const m of c.msgs) if (m.t === "move" && sent.has(m.anim)) lats.push(m.__at - sent.get(m.anim));
    const want = LN * (LN - 1) * ticks;
    const outPerS = Math.round(want / (sendMs / 1000));
    const ls = stats(lats);
    check(`load.${LN}x${LHZ}hz_all_delivered`, lats.length === want, `${lats.length}/${want} delivered; real send rate ${(ticks / (sendMs / 1000)).toFixed(1)} Hz each = ~${outPerS} relayed frames/s`);
    check(`load.${LN}x${LHZ}hz_p90_under_250ms`, ls && ls.p90 < 250, ls);
    for (const c of L) c.close();
  }

  // ---- 10. room cap (ROOM_MAX = 20 in protocol.js)
  if (!QUICK) {
    const capRoom = "probe-" + rnd(6);
    const many = [];
    for (let i = 0; i < 21; i++) many.push(await joined("probe-n" + i, capRoom));
    const full = many.filter((c) => c.welcome && c.welcome.t === "full");
    await sleep(500);
    check("room.cap_20", full.length === 1 && many.filter((c) => c.welcome && c.welcome.t === "welcome").length === 20,
      full[0] ? `21st got ${JSON.stringify({ t: full[0].welcome.t, cap: full[0].welcome.cap })}, close code ${full[0].closed && full[0].closed.code}` : "no refusal");
    for (const c of many) c.close();
  }

  // ---- 11. heartbeat + idle kill: relay alarm every 20 s sends {t:"ping"}; no pong for 50 s -> close 1001
  if (D) {
    const pings = () => D.msgs.filter((m) => m.t === "ping").map((m) => +(m.__at - D.t0).toFixed(0));
    const closed = await D.waitClosed(95000 - (now() - D.t0));
    info("heartbeat.pings_at_ms_after_open", pings());
    check("heartbeat.idle_client_evicted", !!closed, closed ? `code ${closed.code} after ${((closed.at - D.t0) / 1000).toFixed(1)} s without pongs` : "still open after 95 s");
  }

  for (const c of all) c.close();
  await sleep(500);
  R.ok = !!(R.checks["join.guest_no_token"]?.ok && R.checks["move.relayed_10hz"]?.ok && R.checks["chat.relayed"]?.ok);
  R.framesSent = all.reduce((n, c) => n + c.sent, 0);
  R.framesReceived = all.reduce((n, c) => n + c.msgs.length, 0);
  console.log(`\nframes sent ${R.framesSent}, received ${R.framesReceived}; sockets ${all.length}; arena minimum ${R.ok ? "WORKS" : "BROKEN"}`);
  if (flag("--json")) console.log(JSON.stringify(R, null, 1));
  process.exit(R.ok ? 0 : 1);
}

process.on("unhandledRejection", (e) => { console.error("probe error:", e && e.message ? e.message : e); for (const c of all) c.close(); process.exit(2); });
main();
