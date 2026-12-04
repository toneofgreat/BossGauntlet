#!/usr/bin/env node
// arena-net-live.cjs - ARENA.md A14.3: src/arena-net.js against the LIVE relay (wss://relay.platyfy.com) with 2 node
// clients. Be a good neighbour (A8.6): one throwaway room "probe-xxxxxx" (never a real arena room), names
// "probe-xxxx", User-Agent "relay-probe/1.0", under 60 s and under 400 frames sent, every socket closed at the end.
// Nothing is persisted: rooms and chat live only in the relay's memory and go when the room empties.
//   node tools/arena-net-live.cjs                 the live relay
//   node tools/arena-net-live.cjs --relay ws://127.0.0.1:8799   (tools/arena-relay-local.cjs)
// Proves: guest join (no token), both see each other, a move interpolates (one-way latency p50 / p90 logged), chat both
// ways (a glued curse the relay misses is masked client-side), state events dedupe, boss = higher score on both,
// clean bye. Exit 0 = the arena's network layer works on the live relay.
"use strict";
const path = require("path");
const { pathToFileURL } = require("url");
process.removeAllListeners("warning");
const WSpkg = require(path.join(__dirname, "..", "..", "node_modules", "ws"));

const argv = process.argv.slice(2);
const opt = (f, d) => { const i = argv.indexOf(f); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
const RELAY = opt("--relay", "wss://relay.platyfy.com");
const UA = "relay-probe/1.0";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rnd = (n) => { let s = ""; while (s.length < n) s += Math.random().toString(36).slice(2); return s.slice(0, n); };
const hex = (n) => { let s = ""; for (let i = 0; i < n; i++) s += "0123456789abcdef"[(Math.random() * 16) | 0]; return s; };
async function until(pred, ms) { const end = Date.now() + ms; while (Date.now() < end) { if (pred()) return true; await sleep(40); } return !!pred(); }
const stats = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))]; return { n: s.length, p50: Math.round(q(0.5)), p90: Math.round(q(0.9)), max: Math.round(s[s.length - 1]) }; };
// the ws package, so the probe's User-Agent and the game's Origin go with every socket
class ProbeWS extends WSpkg { constructor(url) { super(url, { headers: { "User-Agent": UA, Origin: "https://platyfy.com" } }); } }

const fails = [];
const check = (ok, what) => { console.log((ok ? "PASS  " : "FAIL  ") + what); if (!ok) fails.push(what); };

(async () => {
  const A8 = await import(pathToFileURL(path.join(__dirname, "..", "src", "arena-net.js")).href);
  const room = "probe-" + rnd(6);
  const t0 = Date.now();
  console.log(`arena-net-live -> ${RELAY}  room ${room}`);
  const mk = (name, score) => {
    const c = { name, st: { score, bt: "11", hp: 10, cos: { h: "beach", r: "", s: "custom", k: "", f: "", a: "", w: "", tx: "HELLO FROM NODE", c: 2 }, mv: [], ko: 0, fly: 0, ty: 0, wig: null, boss: null },
      chats: [], events: [], moves: [], x: 0, z: 0, anim: "i-00000" };
    c.net = A8.createArenaNet({ url: RELAY, room, name, pid: hex(12), getState: () => c.st, WebSocket: ProbeWS, lock: null });
    c.net.on("chat", (m) => c.chats.push(m));
    c.net.on("event", (p, ev, first) => c.events.push({ s: ev.s, k: ev.k, first }));
    c.net.on("move", (p) => c.moves.push({ at: Date.now(), x: p.snaps.x[p.snaps.head] }));
    return c;
  };
  const A = mk("probe-a" + rnd(3), 30), B = mk("probe-b" + rnd(3), 10);
  const sentAt = new Map();   // x of a sent move -> time
  const loop = setInterval(() => {
    for (const c of [A, B]) {
      c.net.update(0.033);
      if (c.net.sendMove(c.x, 0, c.z, 0, c.anim) && c === A) sentAt.set(Math.round(c.x * 100), Date.now());
    }
  }, 33);
  try {
    // ---- join, see each other
    const ra = await A.net.connect();
    const rb = await B.net.connect();
    check(ra.ok && rb.ok, "guest join, no token: " + JSON.stringify([ra, rb]));
    if (!ra.ok || !rb.ok) throw new Error("could not join");
    const pa = () => { for (const p of B.net.peers.values()) if (p.pid === A.net.pid) return p; return null; };
    const pb = () => { for (const p of A.net.peers.values()) if (p.pid === B.net.pid) return p; return null; };
    const seen = await until(() => pa() && pa().seenState && pb() && pb().seenState, 5000);
    check(seen, `each sees the other within 5 s (${A.net.myId} <-> ${B.net.myId})`);
    check(pa() && pa().name === A.name && pa().state.cos.tx === "HELLO FROM NODE", "B sees A's validated name and shirt text");

    // ---- move: A walks a straight line for 3 s; B interpolates; one-way latency from the shared clock
    const tm = Date.now();
    A.anim = "w-00000k";
    while (Date.now() - tm < 3000) { A.x = (Date.now() - tm) / 1000 * 3; A.z = 1; await sleep(33); }
    A.anim = "i-00000";
    await sleep(800);
    const lat = [];
    for (const m of B.moves) { const s = sentAt.get(Math.round(m.x * 100)); if (s) lat.push(m.at - s); }
    const L = stats(lat);
    console.log("INFO  move one-way latency ms " + JSON.stringify(L) + `, moves sent at ${A.net.stats.hz} Hz`);
    check(L && L.n >= 15 && L.p90 < 600, "moves arrive (p90 < 600 ms)");
    const out = {};
    check(B.net.sample(pa(), out) && Math.abs(out.x - A.x) < 0.05 && Math.abs(out.z - 1) < 0.2, `B's interpolated A ends where A stopped (${out.x && out.x.toFixed(2)} vs ${A.x.toFixed(2)})`);

    // ---- chat both ways, incl. a glued curse the live relay's old whole-word censor misses
    const rot = (s) => s.replace(/[a-z]/g, (c) => String.fromCharCode(((c.charCodeAt(0) - 97 + 13) % 26) + 97));
    const hi = "hi from " + A.name;
    check(A.net.chat(hi).ok && B.net.chat("hello back").ok, "both send a line");
    const glued = rot("cebor uryybfuvg tyhrq");
    check(A.net.chat(glued).ok, "a glued curse is allowed to be sent");
    await until(() => B.chats.some((m) => /glued/.test(m.text)) && A.chats.some((m) => m.text === "hello back"), 4000);
    check(B.chats.some((m) => m.text === hi && m.name === A.name && m.peer && m.peer.pid === A.net.pid), "A -> B arrives under A's validated name");
    check(A.chats.some((m) => m.text === "hello back" && m.name === B.name), "B -> A arrives");
    const g = B.chats.find((m) => /glued/.test(m.text));
    check(g && g.text.indexOf("★") >= 0 && g.text.indexOf(rot("fuvg")) < 0, "the glued curse is masked client-side: " + (g && g.text));
    check(A.net.chat(rot("lbh avttre")).reason === "hate", "hate is never sent");

    // ---- state events: each applied once although every keepalive carries the ring again
    const s1 = A.net.event({ k: "fx", a: "flip" }), s2 = A.net.event({ k: "hit", a: "sting", to: [B.net.pid], p: [0, 0], d: [0, 1] });
    await sleep(3800);
    const evs = B.events.filter((e) => e.s === s1 || e.s === s2);
    check(evs.length === 2 && evs.every((e) => !e.first), "B applied the 2 events exactly once: " + JSON.stringify(evs));

    // ---- boss = the higher score on both
    check(await until(() => A.net.isBoss() && B.net.leader() && B.net.leader().pid === A.net.pid, 3000), "both agree: A (30) is the boss over B (10)");

    // ---- clean bye
    const left = new Promise((res) => A.net.on("leave", (p, why) => { if (p.pid === B.net.pid) res({ why, at: Date.now() }); }));
    const tc = Date.now();
    B.net.close("done");
    const lv = await Promise.race([left, sleep(2500).then(() => null)]);
    check(lv && lv.why === "bye" && lv.at - tc < 2000, "A sees B leave (bye) within 2 s" + (lv ? `: ${lv.at - tc} ms` : ""));
  } catch (e) {
    check(false, "error: " + (e && e.message));
  } finally {
    clearInterval(loop);
    const sent = A.net.stats.sent + B.net.stats.sent;
    A.net.close("done"); B.net.close("done");
    const secs = (Date.now() - t0) / 1000;
    console.log(`\nframes sent ${sent} (budget 400), ${secs.toFixed(1)} s (budget 60)`);
    check(sent < 400 && secs < 60, "a good neighbour: < 400 frames, < 60 s");
    await sleep(300);
    console.log(fails.length ? `${fails.length} FAILED` : "arena-net works on the live relay");
    process.exit(fails.length ? 1 : 0);
  }
})();
setTimeout(() => { console.error("watchdog: 70 s"); process.exit(3); }, 70000).unref();
