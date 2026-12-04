// arena-net-unit.cjs - ARENA.md A8 / A14.3: src/arena-net.js against tools/arena-relay-local.cjs (the live relay's own
// protocol, in-process) with 2-9 node clients. Node 22+ (global WebSocket). No browser, nothing sent to the internet.
//   node tools/arena-net-unit.cjs            everything (~3 min)
//   node tools/arena-net-unit.cjs --only=budget,boss     some sections
//   node tools/arena-net-unit.cjs --full     the ping / pong test runs the real 70 s with the worker's 20 s alarm
// Sections: basic overflow overshoot full dupe lock ping budget backpressure size clock interp dedupe silent reconnect
//           boss hyst chat perms scare kick junk
const path = require("path");
const { pathToFileURL } = require("url");
process.removeAllListeners("warning");
const { startRelay } = require("./arena-relay-local.cjs");

const argv = process.argv.slice(2);
const ONLY = (argv.find((a) => a.startsWith("--only=")) || "").slice(7).split(",").filter(Boolean);
const FULL = argv.includes("--full");
const want = (k) => !ONLY.length || ONLY.includes(k);
const fails = [];
let nChecks = 0;
const check = (ok, what) => { nChecks++; console.log((ok ? "  ok   " : "  FAIL ") + what); if (!ok) fails.push(what); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rnd = (n) => { let s = ""; while (s.length < n) s += Math.random().toString(36).slice(2); return s.slice(0, n); };
const hex = (n) => { let s = ""; for (let i = 0; i < n; i++) s += "0123456789abcdef"[(Math.random() * 16) | 0]; return s; };
async function until(pred, ms = 5000, step = 50) { const end = Date.now() + ms; while (Date.now() < end) { try { if (pred()) return true; } catch (e) { /* not yet */ } await sleep(step); } return !!pred(); }

let A8 = null, relay = null;
const clients = new Set();
let loop = 0;
function startLoop() {
  if (loop) return;
  loop = setInterval(() => {
    for (const c of clients) {
      if (c.frozen) continue;
      if (c.walk) { c.t += 0.033; c.x = Math.sin(c.t * c.walk) * 5; c.z = Math.cos(c.t * c.walk) * 5; c.anim = "w-00000a"; }
      try { c.net.update(0.033); c.net.sendMove(c.x, 0, c.z, c.yaw, c.anim); } catch (e) { console.log("update threw", e); }
    }
  }, 33);
}
// a client: { net, st (its state), x, z, yaw, anim, walk, frozen, events[], chats[] }
function mk(name, o = {}) {
  const c = { name, x: o.x || 0, z: o.z || 0, yaw: 0, anim: "i-00000", t: Math.random() * 10, walk: o.walk || 0, frozen: false,
    events: [], chats: [], st: Object.assign({ score: 0, bt: "11", hp: 10, cos: { h: "beach", r: "", s: "", k: "", f: "", a: "", w: "", tx: "", c: 0 }, mv: ["flip"], ko: 0, fly: 0, ty: 0, wig: null, boss: null }, o.st || {}),
    muted: new Set(), blocked: new Set() };
  c.net = A8.createArenaNet(Object.assign({
    url: relay.url, prefix: o.prefix, name, pid: o.pid || hex(12), getState: () => c.st, WebSocket: globalThis.WebSocket, lock: null,
    isMuted: (p) => c.muted.has(p), isBlocked: (p) => c.blocked.has(p),
  }, o.net || {}));
  c.net.on("event", (p, ev, first) => c.events.push({ from: p.pid, s: ev.s, k: ev.k, first }));
  c.net.on("chat", (m) => c.chats.push(m));
  clients.add(c);
  startLoop();
  return c;
}
async function done(...cs) { for (const c of cs) { try { c.net.close("test"); } catch (e) { /* ignore */ } clients.delete(c); } await sleep(150); }
async function doneAll() { await done(...Array.from(clients)); }
function rawClient(url) {
  const ws = new WebSocket(url);
  const c = { ws, msgs: [], open: false };
  c.opened = new Promise((res, rej) => { ws.onopen = () => { c.open = true; res(); }; ws.onerror = () => rej(new Error("ws")); });
  ws.onmessage = (e) => { let m = null; try { m = JSON.parse(e.data); } catch (er) { return; } c.msgs.push(m); if (m.t === "ping" && c.pong !== false) ws.send('{"t":"pong"}'); };
  ws.onclose = () => { c.open = false; c.closed = true; };
  c.send = (o) => ws.send(typeof o === "string" ? o : JSON.stringify(o));
  return c;
}
const peerByPid = (c, pid) => { for (const p of c.net.peers.values()) if (p.pid === pid) return p; return null; };

(async () => {
  A8 = await import(pathToFileURL(path.join(__dirname, "..", "src", "arena-net.js")).href);
  relay = await startRelay({ port: 0, sweepMs: FULL ? 20000 : 1500, pongTimeoutS: FULL ? 50 : 4 });
  console.log(`local relay ${relay.url} - protocol from ${relay.source}`);
  const P = () => "t" + rnd(5) + "-";

  // ------------------------------------------------------------------------------------------------ basic
  if (want("basic")) {
    console.log("\n# basic: two clients join, see each other, positions interpolate");
    const pre = P();
    const a = mk("PipA", { prefix: pre }), b = mk("BobB", { prefix: pre, x: 3 });
    const ra = await a.net.connect(), rb = await b.net.connect();
    check(ra.ok && rb.ok && ra.roomNo === 1 && rb.roomNo === 1 && a.net.room === pre + "1", "both connect to room 1: " + JSON.stringify([ra, rb]));
    await until(() => peerByPid(a, b.net.pid) && peerByPid(b, a.net.pid) && peerByPid(a, b.net.pid).seenState);
    const pa = peerByPid(b, a.net.pid), pb = peerByPid(a, b.net.pid);
    check(!!pa && !!pb, "each sees the other by pid");
    check(pa && pa.name === "PipA" && pb && pb.name === "BobB", "names from the validated state: " + (pa && pa.name) + " / " + (pb && pb.name));
    check(pa && pa.state.cos.h === "beach" && pa.hp === 10, "look + hp arrive");
    b.walk = 1.5;
    await sleep(1500);
    const out = {};
    check(a.net.sample(peerByPid(a, b.net.pid), out) && Math.hypot(out.x, out.z) > 3 && Math.hypot(out.x, out.z) < 7, "a samples b moving on its circle: " + JSON.stringify(out));
    check(a.net.status === "online" && a.net.stats.hz === 10, "N = 2 -> 10 Hz moves: " + a.net.stats.hz);
    await doneAll();
  }

  // ------------------------------------------------------------------------------------------------ overflow
  if (want("overflow")) {
    console.log("\n# overflow: room 1 holds 6, the 7th goes to room 2");
    const pre = P();
    const cs = [];
    for (let i = 0; i < 6; i++) { const c = mk("Fill" + i, { prefix: pre }); cs.push(c); await c.net.connect(); }
    check(cs.every((c) => c.net.roomNo === 1), "six in room 1");
    const g = mk("Seventh", { prefix: pre });
    const r = await g.net.connect();
    check(r.ok && r.roomNo === 2 && g.net.room === pre + "2", "the 7th lands in room 2: " + JSON.stringify(r));
    check(g.net.stats.roomsTried === 2, "it tried 2 rooms: " + g.net.stats.roomsTried);
    await sleep(800);
    check(relay.rooms()[pre + "1"] === 6 && relay.rooms()[pre + "2"] === 1, "relay rooms: " + JSON.stringify(relay.rooms()));
    await doneAll();
  }

  // ------------------------------------------------------------------------------------------------ overshoot
  if (want("overshoot")) {
    console.log("\n# overshoot: two players join a room of 5 at the same moment -> 6 stay, 1 moves itself");
    const pre = P();
    for (let i = 0; i < 5; i++) await mk("Five" + i, { prefix: pre }).net.connect();
    // The live relay is ONE Durable Object that handles joins one at a time, so the second joiner always sees the first;
    // the race is emulated with joinCap 7 (both accept a welcome showing 5 or 6), then the overshoot rule must fix it.
    const x = mk("Twin1", { prefix: pre, net: { joinCap: 7 } }), y = mk("Twin2", { prefix: pre, net: { joinCap: 7 } });
    let moved = 0;
    x.net.on("moving", () => moved++); y.net.on("moving", () => moved++);
    const [rx, ry] = await Promise.all([x.net.connect(), y.net.connect()]);
    check(rx.ok && ry.ok && rx.roomNo === 1 && ry.roomNo === 1, "both joined room 1 (7 in it): " + JSON.stringify([rx.roomNo, ry.roomNo]));
    const ok = await until(() => relay.rooms()[pre + "1"] === 6 && relay.rooms()[pre + "2"] === 1 && x.net.status === "online" && y.net.status === "online", 6000);
    check(ok, "settles at 6 + 1 within a few seconds: " + JSON.stringify(relay.rooms()));
    check(moved === 1 && (x.net.roomNo === 2) !== (y.net.roomNo === 2), "exactly one moved (the later joiner): moving events " + moved + ", rooms " + x.net.roomNo + "/" + y.net.roomNo);
    await doneAll();
  }

  // ------------------------------------------------------------------------------------------------ full
  if (want("full")) {
    console.log("\n# full: after MAX_ROOMS rooms of SOFT_CAP the answer is 'full'");
    const pre = P();
    const o = { prefix: pre, net: { softCap: 2, maxRooms: 2 } };
    for (let i = 0; i < 4; i++) await mk("Cap" + i, o).net.connect();
    const late = mk("Late", o);
    const r = await late.net.connect();
    check(!r.ok && r.reason === "full" && late.net.status === "failed", "the 5th is told full: " + JSON.stringify(r));
    await doneAll();
  }

  // ------------------------------------------------------------------------------------------------ dupe (pid copied)
  if (want("dupe")) {
    console.log("\n# dupPid: a stranger copying my pid neither locks me out nor takes my permissions");
    const pre = P();
    const boss = mk("BossC", { prefix: pre, st: { score: 900 } });
    await boss.net.connect();
    const me = mk("RealMe", { prefix: pre, st: { score: 10 } });
    await me.net.connect();
    boss.st.boss = { b: [me.net.pid], f: [me.net.pid], js: 0 }; boss.net.dirty();
    await until(() => me.net.isBoss() === false && me.net.may(null, "build"));
    check(me.net.may(null, "build") && me.net.may(null, "fly"), "the boss gave me build + fly (my own view)");
    check(boss.net.may(peerByPid(boss, me.net.pid), "build"), "the boss's view: I may build");
    const thief = mk("Thief", { prefix: pre, pid: me.net.pid, st: { score: 5 } });
    const rt = await thief.net.connect();
    check(rt.ok && me.net.status === "online", "the copier joins; I am still online (not locked out)");
    const both = () => { const r = []; for (const p of boss.net.peers.values()) if (p.pid === me.net.pid) r.push(p); return r; };
    await until(() => { const r = both(); return r.length === 2 && r.some((p) => p.dupPid); }, 4000);
    const pair = both().sort((a, b) => a.order - b.order);
    check(pair.length === 2 && !pair[0].dupPid && pair[1].dupPid, "the boss's client marks only the LATER connection (the copy) dupPid");
    check(boss.net.may(pair[0], "build") && !boss.net.may(pair[1], "build"), "the original keeps build; the thief gets nothing");
    check(!me.net.meDup && me.net.may(null, "build") && thief.net.meDup && !thief.net.may(null, "build"), "I keep my powers; the copier knows it is the copy");
    await done(thief);
    await until(() => both().length === 1, 5000);
    check(!me.net.meDup && me.net.may(null, "build") && both().length === 1, "the copier leaves -> nothing changed for me");
    await doneAll();
  }

  // ------------------------------------------------------------------------------------------------ lock
  if (want("lock")) {
    console.log("\n# the local tab lock (BroadcastChannel + localStorage heartbeat)");
    const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
    const ls = mem();
    const l1 = A8.createTabLock({ storage: ls, session: mem() }), l2 = A8.createTabLock({ storage: ls, session: mem() });
    check(await l1.acquire(), "tab 1 takes the lock");
    check(!(await l2.acquire()), "tab 2 is refused while tab 1 holds it");
    const l3 = A8.createTabLock({ storage: mem(), session: mem() });
    check(!(await l3.acquire()), "a tab with its own storage is still refused (BroadcastChannel answer)");
    const pre = P();
    const c = mk("DupeTab", { prefix: pre, net: { lock: A8.createTabLock({ storage: ls, session: mem() }) } });
    const r = await c.net.connect();
    check(!r.ok && r.reason === "dupe" && relay.stats().clients === 0, "net.connect() -> dupe, nothing sent to the relay: " + JSON.stringify(r));
    l1.release();
    check(await l2.acquire(), "after tab 1 lets go, tab 2 gets it");
    const sess = mem();
    const r1 = A8.createTabLock({ storage: ls, session: sess }); // a reload of tab 2 keeps the same tab id
    l2.release();
    check(await r1.acquire(), "a reload of the same tab is not a dupe");
    r1.release(); l3.release();
    await doneAll();
  }

  // ------------------------------------------------------------------------------------------------ ping
  if (want("ping")) {
    const secs = FULL ? 70 : 12;
    console.log(`\n# ping / pong: a client survives ${secs} s of relay alarms; a silent socket is evicted` + (FULL ? "" : " (alarm sped up: 1.5 s, pong timeout 4 s; --full for the real 70 s)"));
    const pre = P();
    const a = mk("Pinger", { prefix: pre });
    await a.net.connect();
    const raw = rawClient(relay.url); raw.pong = false;
    await raw.opened; raw.send({ t: "join", place: pre + "1", name: "nopong" });
    const t0 = Date.now();
    await sleep(secs * 1000);
    check(a.net.status === "online" && relay.stats().clients >= 1, `still online after ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    check(raw.closed === true, "the socket that never answered was closed by the relay");
    raw.ws.close();
    await doneAll();
  }

  // ------------------------------------------------------------------------------------------------ budget
  if (want("budget")) {
    console.log("\n# the token bucket keeps the room <= FRAME_BUDGET relayed frames/s (moves + state), N = 2..8");
    for (let N = 2; N <= 8; N++) {
      const room = "probe-" + rnd(6);
      const cs = [];
      for (let i = 0; i < N; i++) { const c = mk("Bud" + i, { net: { room }, walk: 1 + i * 0.2 }); cs.push(c); await c.net.connect(); }
      // busy players: moving all the time, a dirty() every 0.4 s and an event every 0.7 s each
      const busy = setInterval(() => { for (const c of cs) { c.net.dirty(); if (Math.random() < 0.6) c.net.event({ k: "fx", a: "flip" }); } }, 400);
      await sleep(1500);
      relay.resetStats();
      await sleep(5000);
      const s = relay.stats();
      clearInterval(busy);
      const relayed = s.relayedPerS;
      const moveHz = cs[0].net.stats.hz;
      check(relayed <= 150 * 1.08, `N=${N}: ${relayed} relayed frames/s (move ${s.byType.move || 0}, state ${s.byType.state || 0} in ${s.secs} s), moves ${moveHz} Hz, R ${cs[0].net.stats.R}`);
      await done(...cs);
    }
  }

  // ------------------------------------------------------------------------------------------------ backpressure
  if (want("backpressure")) {
    console.log("\n# back-pressure: a congested relay (each receiver gets 4 frames/s) halves R; a fresh joiner sees 'busy'");
    const room = "probe-" + rnd(6);
    const cs = [];
    for (let i = 0; i < 3; i++) { const c = mk("Bp" + i, { net: { room }, walk: 2 }); cs.push(c); await c.net.connect(); }
    await sleep(11000);   // past the 10 s "fresh joiner" window
    const R0 = cs[0].net.stats.R;
    relay.setChoke(4);
    const on = await until(() => cs.some((c) => c.net.stats.bp), 15000, 200);
    const who = cs.find((c) => c.net.stats.bp);
    check(on && who && who.net.stats.R <= R0 / 2 + 0.01, `back-pressure switched on, R ${R0} -> ${who ? who.net.stats.R : "?"}`);
    check(cs.every((c) => c.net.status === "online"), "the players already in the room stay");
    await done(...cs);
    relay.setChoke(0);
    // a fresh joiner into a congested room leaves with the 'full' card instead of making it worse
    // (by prefix: a forced test room never gives up)
    const pre = P();
    const o2 = [];
    for (let i = 0; i < 2; i++) { const c = mk("Old" + i, { prefix: pre, walk: 2 }); o2.push(c); await c.net.connect(); }
    await sleep(11000);
    relay.setChoke(3);
    check(await until(() => o2.some((c) => c.net.stats.bp), 15000, 200), "the players in the congested room switch back-pressure on");
    await sleep(1000);
    const f2 = mk("Fresh2", { prefix: pre, walk: 2 });
    let busy = 0; f2.net.on("busy", () => busy++);
    await f2.net.connect();
    const gone = await until(() => f2.net.status === "failed", 12000, 200);
    check(gone && f2.net.reason === "full" && busy === 1, `a joiner that sees back-pressure in its first 10 s leaves with 'full' (status ${f2.net.status}, reason ${f2.net.reason}, busy ${busy})`);
    relay.setChoke(0);
    await doneAll();
  }

  // ------------------------------------------------------------------------------------------------ size
  if (want("size")) {
    console.log("\n# state size: the worst case stays <= 3,800 chars");
    const pre = P();
    const pids = Array.from({ length: 12 }, () => hex(12));
    const a = mk("Worst", { prefix: pre, st: { score: 123456789, bt: "11111111111111111", sec: 1,
      cos: { h: "tallhat", r: "tallgrass", s: "custom", k: "magma", f: "sandals", a: "idaura", w: "wig", tx: "ABCDEFGHIJ abcdefghij KLMNOPQRST klmnopq", c: 5 },
      mv: ["flip", "sense", "roll", "heal"], hp: 12, wig: { by: pids[0], until: 1e13 }, boss: { b: pids, f: pids, js: 1e13 } } });
    const b = mk("Watcher", { prefix: pre });
    await a.net.connect(); await b.net.connect();
    for (let i = 0; i < 14; i++) a.net.event({ k: "hit", a: "scream", to: pids.slice(0, 8), p: [12.34, -23.45], d: [0.707, -0.707] });
    for (let i = 0; i < 4; i++) a.net.event({ k: "ed", pc: ["ab" + i + "cd", 21, -399, 120, 399, 7, 2147483647] });
    a.net.event({ k: "js", to: pids, kind: 3 });
    await sleep(800);
    check(a.net.ring.length === 12, "the ring holds 12 events: " + a.net.ring.length);
    check(a.net.stats.maxStateChars > 1500 && a.net.stats.maxStateChars <= 3800, "worst-case state " + a.net.stats.maxStateChars + " chars <= 3800");
    // a getState that returns junk / huge extras is still cut to <= 3800
    a.st.junk = "x".repeat(9000); a.st.big = Array.from({ length: 1000 }, (_, i) => i);
    a.net.dirty(); await sleep(600);
    check(a.net.stats.stateChars <= 3800, "a state with huge extras is trimmed: " + a.net.stats.stateChars);
    const pa = peerByPid(b, a.net.pid);
    check(pa && pa.state.boss && pa.state.boss.b.length === 12 && pa.state.cos.tx.length === 40, "the receiver got the full boss lists and the 40-char shirt");
    await doneAll();
  }

  // ------------------------------------------------------------------------------------------------ clock
  if (want("clock")) {
    console.log("\n# a device whose clock says 2025 still agrees on the boss");
    const pre = P();
    const wrong = () => Date.UTC(2025, 2, 3);
    const big = Math.floor((Date.now() - Date.UTC(2026, 11, 1)) / 1000) + 3600;   // plausible today
    const a = mk("Normal", { prefix: pre, st: { score: big } });
    const b = mk("Tablet", { prefix: pre, st: { score: 50 }, net: { wallNow: wrong } });
    const c = mk("Third", { prefix: pre, st: { score: 10 } });
    await a.net.connect(); await b.net.connect(); await c.net.connect();
    await until(() => [a, b, c].every((x) => x.net.leader() && x.net.leader().pid === a.net.pid), 4000);
    check([a, b, c].every((x) => x.net.leader() && x.net.leader().pid === a.net.pid), "all three agree: boss = the highest score (" + [a, b, c].map((x) => x.net.leader() && x.net.leader().pid === a.net.pid) + ")");
    const pa = peerByPid(b, a.net.pid);
    check(pa && pa.score === big, "the 2025 tablet did not clamp the real score to 0: " + (pa && pa.score));
    check(A8.scoreCap(Date.now()) < 1e9 && A8.scoreCap(wrong()) === 1e9, "a right clock caps impossible scores; a 2025 clock skips the cap");
    await doneAll();
  }

  // ------------------------------------------------------------------------------------------------ interp
  if (want("interp")) {
    console.log("\n# interpolation is smooth at 4 Hz");
    const pre = P();
    const a = mk("Runner", { prefix: pre, net: { frameBudget: 10 } }), b = mk("Viewer", { prefix: pre, net: { frameBudget: 10 } });
    await a.net.connect(); await b.net.connect();
    check(a.net.stats.hz === 4 || (await until(() => a.net.stats.hz === 4, 1000)), "frame budget 10 with N = 2 -> 4 Hz moves: " + a.net.stats.hz);
    // run a straight line at 4 m/s, sample on b at ~60 Hz
    a.frozen = true;
    const t0 = Date.now();
    const runner = setInterval(() => { const t = (Date.now() - t0) / 1000; a.net.update(0.016); a.net.sendMove(t * 4, 0, 0, 0, "r-00000k"); }, 16);
    await sleep(1200);
    const xs = []; const out = {};
    const sampler = setInterval(() => { const p = peerByPid(b, a.net.pid); if (p && b.net.sample(p, out)) xs.push(out.x); }, 16);
    await sleep(2500);
    clearInterval(sampler); clearInterval(runner);
    const steps = []; for (let i = 1; i < xs.length; i++) steps.push(xs[i] - xs[i - 1]);
    const back = steps.filter((d) => d < -0.001).length;
    const mean = steps.reduce((s, d) => s + d, 0) / Math.max(1, steps.length);
    const maxStep = Math.max(...steps);
    check(xs.length > 100 && back === 0, `no backwards steps (${xs.length} samples, ${back} backwards)`);
    check(mean > 0.04 && maxStep < mean * 4 + 0.05, `even steps: mean ${mean.toFixed(3)} m, max ${maxStep.toFixed(3)} m per 16 ms (a 4 Hz raw feed would jump ~1 m)`);
    a.frozen = false;
    await doneAll();
  }

  // ------------------------------------------------------------------------------------------------ dedupe
  if (want("dedupe")) {
    console.log("\n# events: each applied once; a late joiner gets NO replay of the cached ring (edits only)");
    const pre = P();
    const a = mk("Fighter", { prefix: pre }), b = mk("Victim", { prefix: pre });
    await a.net.connect(); await b.net.connect();
    await sleep(300);
    const s1 = a.net.event({ k: "hit", a: "sting", to: [b.net.pid], p: [0, 0], d: [0, 1] });
    const s2 = a.net.event({ k: "ed", pc: ["s0001", 10, 0, 0, 0, 0, 5] });
    const s3 = a.net.event({ k: "js", to: [b.net.pid], kind: 1 });
    await sleep(4000);   // several keepalives carry the same ring again
    const got = b.events.filter((e) => e.from === a.net.pid);
    check(got.length === 3 && got.map((e) => e.s).join() === [s1, s2, s3].join() && got.every((e) => !e.first), "b got each event exactly once, in order: " + JSON.stringify(got));
    const c = mk("LateJoin", { prefix: pre });
    await c.net.connect();
    await sleep(3500);
    const late = c.events.filter((e) => e.from === a.net.pid);
    check(late.length === 1 && late[0].k === "ed" && late[0].first === true, "the late joiner applied only the edit, no hit / scare replay: " + JSON.stringify(late));
    a.net.event({ k: "hit", a: "slap", to: [c.net.pid] });
    await sleep(600);
    check(c.events.filter((e) => e.from === a.net.pid && e.k === "hit").length === 1, "a NEW hit after joining does reach the late joiner");
    await doneAll();
  }

  // ------------------------------------------------------------------------------------------------ silent
  if (want("silent")) {
    console.log("\n# a silent peer: hidden (live = false) at 8 s, removed at 25 s (no bye from a dead socket)");
    const pre = P();
    const a = mk("Watch", { prefix: pre });
    await a.net.connect();
    const raw = rawClient(relay.url);
    await raw.opened;
    const zpid = hex(12);
    raw.send({ t: "join", place: pre + "1", name: "zzz", avatar: { v: 1, pid: zpid }, state: { v: 1, pid: zpid, n: "Sleepy", score: 0 } });
    await until(() => peerByPid(a, zpid));
    const t0 = Date.now();
    const p = peerByPid(a, zpid);
    await until(() => !p.live, 10000, 100);
    const hid = (Date.now() - t0) / 1000;
    check(!p.live && hid > 7 && hid < 9.5, "not live after " + hid.toFixed(1) + " s (want ~8)");
    await until(() => !a.net.peers.has(p.id), 20000, 200);
    const rem = (Date.now() - t0) / 1000;
    check(!a.net.peers.has(p.id) && rem > 24 && rem < 27, "removed after " + rem.toFixed(1) + " s (want ~25)");
    // it wakes up: a frame from it brings it back (its tab was asleep)
    raw.send({ t: "state", state: { v: 1, pid: zpid, n: "Sleepy", score: 0 } });
    check(await until(() => peerByPid(a, zpid) && peerByPid(a, zpid).live, 2000), "it comes back on its next frame");
    raw.ws.close();
    await doneAll();
  }

  // ------------------------------------------------------------------------------------------------ reconnect
  if (want("reconnect")) {
    console.log("\n# reconnect: the socket drops -> reconnecting -> back with a NEW relay id and the SAME pid");
    const pre = P();
    const a = mk("Dropper", { prefix: pre }), b = mk("Stayer", { prefix: pre });
    await a.net.connect(); await b.net.connect();
    await until(() => peerByPid(b, a.net.pid));
    const id0 = a.net.myId, pid0 = a.net.pid;
    const seen = [];
    a.net.on("status", (s) => seen.push(s));
    a.net.dropSocket();
    const back = await until(() => a.net.status === "online" && a.net.myId !== id0, 8000);
    check(back && seen[0] === "reconnecting" && seen.includes("online"), "statuses: " + seen.join(" -> "));
    check(a.net.pid === pid0 && a.net.myId !== id0 && a.net.roomNo === 1, `new relay id ${id0} -> ${a.net.myId}, same pid, same room`);
    await until(() => { let n = 0; for (const p of b.net.peers.values()) if (p.pid === pid0) n++; return n === 1 && peerByPid(b, pid0).id === a.net.myId; }, 5000);
    let n = 0; for (const p of b.net.peers.values()) if (p.pid === pid0) n++;
    check(n === 1 && peerByPid(b, pid0).id === a.net.myId, "the other player sees exactly one of it, the new connection");
    // a kill from the relay side (as a network death) also comes back
    const id1 = a.net.myId;
    relay.kill((conn) => conn.id === id1);
    check(await until(() => a.net.status === "online" && a.net.myId !== id1, 8000), "an unclean drop from the relay side reconnects too");
    // reconnect gives up after the backoff when the relay is gone: tested with a closed port (fast)
    const dead = mk("NoRelay", { prefix: pre, net: { url: "ws://127.0.0.1:9" } });
    const r = await dead.net.connect();
    check(!r.ok && (r.reason === "offline" || r.reason === "closed"), "no relay -> offline: " + JSON.stringify(r));
    await doneAll();
  }

  // ------------------------------------------------------------------------------------------------ boss
  if (want("boss")) {
    console.log("\n# the boss: every client agrees; ties go to the earlier joiner; a score jump is a cheat");
    const pre = P();
    const cs = [mk("S10", { prefix: pre, st: { score: 10 } }), mk("S50a", { prefix: pre, st: { score: 50 } }), mk("S50b", { prefix: pre, st: { score: 50 } }), mk("S5", { prefix: pre, st: { score: 5 } })];
    for (const c of cs) await c.net.connect();
    const agree = (pid) => cs.every((c) => c.net.leader() && c.net.leader().pid === pid);
    check(await until(() => agree(cs[1].net.pid), 4000), "tie at 50: the earlier joiner (S50a) is boss on all 4: " + cs.map((c) => c.net.leader() && c.net.leader().pid.slice(0, 4)));
    check(cs[1].net.isBoss() && !cs[2].net.isBoss(), "isBoss() true only on the boss's own client");
    let bossEvents = 0; cs[0].net.on("boss", () => bossEvents++);
    cs[2].st.score = 52; cs[2].net.dirty();
    check(await until(() => agree(cs[2].net.pid), 4000), "S50b passes it (52) -> the crown moves on every client");
    check(bossEvents === 1, "one 'boss' event on a watcher: " + bossEvents);
    cs[3].st.score = 100000; cs[3].net.dirty();   // e.g. a cloud-save merge mid-session: the sender itself never jumps
    await sleep(1500);
    check(cs[3].net.score < 60 && agree(cs[2].net.pid) && cs.every((c) => c === cs[3] || !peerByPid(c, cs[3].net.pid).cheat), "an honest client's own score never jumps (sent " + cs[3].net.score + "), so it is never flagged");
    // a modified client that jumps anyway
    const raw = rawClient(relay.url); await raw.opened;
    const cp = hex(12);
    raw.send({ t: "join", place: pre + "1", name: "cheat", avatar: { v: 1, pid: cp }, state: { v: 1, pid: cp, n: "Cheater", score: 5 } });
    await until(() => cs.every((c) => peerByPid(c, cp)));
    await sleep(300);
    raw.send({ t: "state", state: { v: 1, pid: cp, n: "Cheater", score: 100000 } });
    await sleep(800);
    check(agree(cs[2].net.pid), "a sudden huge jump does NOT make a boss");
    check(cs.every((c) => peerByPid(c, cp) && peerByPid(c, cp).cheat), "every client flagged the jumper as cheat");
    await done(cs[2]);
    check(await until(() => cs.filter((c) => c !== cs[2]).every((c) => c.net.leader() && c.net.leader().pid === cs[1].net.pid), 4000), "the boss leaves -> the next highest (not the cheat) everywhere");
    raw.ws.close();
    await doneAll();
  }

  // ------------------------------------------------------------------------------------------------ hyst
  if (want("hyst")) {
    console.log("\n# boss hysteresis: the crowned player (state.boss set) keeps the crown until passed by more than 10 s");
    const pre = P();
    const claim = (c) => { c.net.on("boss", () => { c.st.boss = c.net.isBoss() ? { b: [], f: [], js: 0 } : null; c.net.dirty(); }); };
    const a = mk("HyA", { prefix: pre, st: { score: 100 } }), b = mk("HyB", { prefix: pre, st: { score: 90 } }), w = mk("HyW", { prefix: pre, st: { score: 1 } });
    for (const c of [a, b, w]) claim(c);
    for (const c of [a, b, w]) await c.net.connect();
    const agree = (pid) => [a, b, w].every((c) => c.net.leader() && c.net.leader().pid === pid);
    check(await until(() => agree(a.net.pid), 4000), "A (100) is boss everywhere");
    let flips = 0; w.net.on("boss", () => flips++);
    b.st.score = 105; b.net.dirty(); await sleep(900);
    check(agree(a.net.pid) && flips === 0, "B at 105 (5 s ahead) does not take the crown: no flicker");
    b.st.score = 112; b.net.dirty();
    check(await until(() => agree(b.net.pid), 4000) && flips === 1, "B at 112 (12 s ahead) takes it on every client, once");
    const late = mk("HyLate", { prefix: pre, st: { score: 2 } }); claim(late);
    a.st.score = 111; a.net.dirty(); await sleep(600);
    await late.net.connect();
    check(await until(() => late.net.leader() && late.net.leader().pid === b.net.pid, 4000) && agree(b.net.pid), "a late joiner agrees with the room (B keeps it at 112 vs 111)");
    await doneAll();
  }

  // ------------------------------------------------------------------------------------------------ chat
  if (want("chat")) {
    console.log("\n# chat: filter before sending, rate 4 / 5 s, receivers mask, names never from the relay");
    const rot = (s) => s.replace(/[a-z]/g, (c) => String.fromCharCode(((c.charCodeAt(0) - 97 + 13) % 26) + 97));
    const pre = P();
    const a = mk("Talker", { prefix: pre }), b = mk("Listen", { prefix: pre });
    await a.net.connect(); await b.net.connect();
    await until(() => peerByPid(b, a.net.pid) && peerByPid(b, a.net.pid).seenState);
    check(a.net.chat("Hi! 👋").ok, "a friendly line is sent");
    check(await until(() => b.chats.some((m) => m.text === "Hi! 👋" && m.name === "Talker" && m.peer && m.peer.pid === a.net.pid)), "b gets it under a's validated name");
    check(await until(() => a.chats.some((m) => m.me && m.text === "Hi! 👋")), "a sees its own line (relay echo), marked me");
    const h = a.net.chat(rot("lbh ner n avttre"));
    check(!h.ok && h.reason === "hate", "hate is not sent: " + JSON.stringify(h));
    const pr = a.net.chat("call me 555 123 4567");
    check(!pr.ok && pr.reason === "personal", "a phone number is not sent");
    const c1 = a.net.chat(rot("guvf vf penc")), c2 = a.net.chat(rot("uryybfuvg tyhrq")), c3 = a.net.chat("three");
    check(c1.ok && c2.ok && c3.ok, "plain + glued curses are sent (3 more lines = 4 in 5 s)");
    const slow = a.net.chat("five");
    check(!slow.ok && slow.reason === "slow" && slow.wait >= 1, "the 5th line in 5 s: slow (wait " + slow.wait + " s)");
    await sleep(900);
    const relayMasked = b.chats.find((m) => /this is/.test(m.text));
    const glued = b.chats.find((m) => /glued/.test(m.text));
    check(relayMasked && relayMasked.text === "this is ****", "the relay's own censor masks a whole word: " + (relayMasked && relayMasked.text));
    check(glued && glued.text.indexOf("★") >= 0 && glued.text.indexOf(rot("fuvg")) < 0, "the glued curse the relay misses is masked by the receiver: " + (glued && glued.text));
    check(b.chats.every((m) => m.text !== "five"), "the refused line never arrived");
    // a peer whose join name is rude: the arena shows its state name, never the relay record
    const raw = rawClient(relay.url); await raw.opened;
    const rpid = hex(12);
    raw.send({ t: "join", place: pre + "1", name: rot("shpxsnpr"), avatar: { v: 1, pid: rpid } });   // no state yet
    await sleep(300);
    raw.send({ t: "chat", text: "early line" });
    await sleep(400);
    check(!b.chats.some((m) => m.text === "early line"), "a line from a player whose state has not arrived is held, not shown unattributed");
    raw.send({ t: "state", state: { v: 1, pid: rpid, n: "NiceName", score: 0 } });
    check(await until(() => b.chats.some((m) => m.text === "early line" && m.name === "NiceName")), "... and shown under its validated name once the state arrives");
    raw.send({ t: "chat", text: "renamed?" });
    await until(() => b.chats.some((m) => m.text === "renamed?"));
    check(b.chats.filter((m) => m.peer && m.peer.pid === rpid).every((m) => m.name === "NiceName"), "the relay's rude record name is never used");
    // a name that fails checkName -> "Platypus XXXX"
    raw.send({ t: "state", state: { v: 1, pid: rpid, n: rot("shpx"), score: 0 } });
    await sleep(400);
    check(peerByPid(b, rpid).name === "Platypus " + rpid.slice(0, 4).toUpperCase(), "a rude state name falls back to 'Platypus " + rpid.slice(0, 4).toUpperCase() + "': " + peerByPid(b, rpid).name);
    // held lines are dropped after 2 s when no state ever comes
    const raw2 = rawClient(relay.url); await raw2.opened;
    raw2.send({ t: "join", place: pre + "1", name: "ghost" }); await sleep(300);
    raw2.send({ t: "chat", text: "never attributed" });
    await sleep(2600);
    raw2.send({ t: "state", state: { v: 1, pid: hex(12), n: "LateState", score: 0 } });
    await sleep(500);
    check(!b.chats.some((m) => m.text === "never attributed"), "a held line is dropped after 2 s");
    // mute / block hide chat
    b.muted.add(a.net.pid); b.net.refreshFlags();
    await sleep(4200);
    a.net.chat("can you hear me");
    await sleep(600);
    check(!b.chats.some((m) => m.text === "can you hear me"), "muted: the line is not shown at all");
    b.muted.clear(); b.blocked.add(a.net.pid); b.net.refreshFlags();
    a.net.chat("blocked?"); await sleep(600);
    check(!b.chats.some((m) => m.text === "blocked?"), "blocked: the line is not shown at all");
    const off = mk("NoChat", { prefix: pre, net: { chatOff: () => true } });
    await off.net.connect();
    check(off.net.chat("hello").reason === "off", "chat OFF setting: nothing is sent");
    raw.ws.close(); raw2.ws.close();
    await doneAll();
  }

  // ------------------------------------------------------------------------------------------------ perms
  if (want("perms")) {
    console.log("\n# permissions live in the boss's state; authority is per connection");
    const pre = P();
    const boss = mk("Boss", { prefix: pre, st: { score: 500 } }), b = mk("Builder", { prefix: pre, st: { score: 60 } }), c = mk("Nobody", { prefix: pre, st: { score: 10 } });
    for (const x of [boss, b, c]) await x.net.connect();
    boss.st.boss = { b: [b.net.pid], f: [c.net.pid], js: 0 }; boss.net.dirty();
    await until(() => b.net.may(null, "build") && c.net.may(null, "fly"));
    for (const v of [boss, b, c]) {
      const pb = v === b ? null : peerByPid(v, b.net.pid), pc = v === c ? null : peerByPid(v, c.net.pid);
      check(v.net.may(pb, "build") && !v.net.may(pb, "fly") && v.net.may(pc, "fly") && !v.net.may(pc, "build"), v.name + "'s view: Builder builds, Nobody flies, nothing else");
    }
    check(b.net.may(peerByPid(b, boss.net.pid), "build") && b.net.may(peerByPid(b, boss.net.pid), "fly"), "the boss connection may everything");
    // c claims to be boss in its own state: ignored (it is not the boss connection)
    c.st.boss = { b: [c.net.pid], f: [c.net.pid], js: 0 }; c.net.dirty();
    await sleep(700);
    check(!b.net.may(peerByPid(b, c.net.pid), "build"), "a non-boss's own 'boss' field gives nothing");
    // the boss changes -> the new boss's (empty) lists apply (Nobody's false claim is > BOSS_MARGIN behind Builder)
    await done(boss);
    const newBoss = await until(() => b.net.isBoss() && c.net.leader() && c.net.leader().pid === b.net.pid, 4000);
    check(newBoss && !b.net.may(peerByPid(b, c.net.pid), "fly") && !c.net.may(null, "fly"), "the boss leaves: the new boss's empty lists apply (Nobody loses flying)");
    await doneAll();
  }

  // ------------------------------------------------------------------------------------------------ scare
  if (want("scare"))  {
    console.log("\n# jumpscares: boss only, 60 s cooldown, the victim's rules");
    const pre = P();
    const boss = mk("Scary", { prefix: pre, st: { score: 400 } });
    const v = mk("Victim", { prefix: pre, net: { scareGrace: 0 } });
    const fresh = mk("NewKid", { prefix: pre });   // real 60 s grace
    for (const x of [boss, v, fresh]) await x.net.connect();
    await until(() => boss.net.isBoss() && v.net.leader() && v.net.leader().pid === boss.net.pid && peerByPid(boss, v.net.pid) && peerByPid(boss, fresh.net.pid) && peerByPid(fresh, boss.net.pid) && fresh.net.leader().pid === boss.net.pid);
    check(v.net.jumpscare("all", 1).reason === "notboss", "a non-boss cannot scare");
    const scares = { v: [], fresh: [] };
    v.net.on("event", (p, ev, first) => { if (ev.k === "js" && !first) scares.v.push(v.net.checkScare(p, ev, { enabled: true, visible: true })); });
    fresh.net.on("event", (p, ev, first) => { if (ev.k === "js" && !first) scares.fresh.push(fresh.net.checkScare(p, ev, { enabled: true, visible: true })); });
    const r1 = boss.net.jumpscare("all", 2);
    check(r1.ok && r1.to.length === 2, "the boss scares everyone present: " + JSON.stringify(r1));
    const r2 = boss.net.jumpscare([v.net.pid], 0);
    check(!r2.ok && r2.reason === "cooldown" && r2.wait > 55, "a second scare inside 60 s is refused: " + JSON.stringify(r2));
    await until(() => scares.v.length && scares.fresh.length, 3000);
    check(scares.v[0] === true, "the victim (past its grace) is scared");
    check(scares.fresh[0] === false, "a player in their first 60 s in the room is never scared");
    const p = peerByPid(v, boss.net.pid);
    const ev = { k: "js", s: 999, to: [v.net.pid], kind: 0 };
    check(!v.net.checkScare(p, ev, { enabled: true, visible: true }), "the victim's own 60 s cooldown");
    const v2 = mk("Victim2", { prefix: pre, net: { scareGrace: 0 } }); await v2.net.connect();
    await until(() => peerByPid(v2, boss.net.pid) && v2.net.leader() && v2.net.leader().pid === boss.net.pid);
    const p2 = peerByPid(v2, boss.net.pid), ev2 = { k: "js", s: 1000, to: [v2.net.pid], kind: 0 };
    check(!v2.net.checkScare(p2, ev2, { enabled: false, visible: true }), "jumpscares OFF in settings: nothing");
    check(!v2.net.checkScare(p2, ev2, { enabled: true, visible: false }), "a hidden tab: dropped, never queued");
    check(!v2.net.checkScare(p2, ev2, { enabled: true, visible: true, busy: true }), "a card / panel / chat box open: dropped");
    check(!v2.net.checkScare(p2, ev2, { enabled: true, visible: true, ko: true }), "KO'd: dropped");
    check(!v2.net.checkScare(p2, { k: "js", s: 1, to: [hex(12)], kind: 0 }, { enabled: true, visible: true }), "not in the list: nothing");
    v2.blocked.add(boss.net.pid);
    check(!v2.net.checkScare(p2, ev2, { enabled: true, visible: true }), "the victim blocked the boss: nothing");
    v2.blocked.clear();
    const pf = peerByPid(v2, fresh.net.pid);
    check(!v2.net.checkScare(pf, { k: "js", s: 5, to: [v2.net.pid], kind: 0 }, { enabled: true, visible: true }), "a scare from someone who is not the boss: nothing");
    check(v2.net.checkScare(p2, ev2, { enabled: true, visible: true }), "all rules pass: scared");
    await doneAll();
  }

  // ------------------------------------------------------------------------------------------------ kick
  if (want("kick")) {
    console.log("\n# close 1008 from the relay -> straight to the failure card ('kicked'), no reconnect loop");
    const pre = P();
    const a = mk("Kicked", { prefix: pre });
    await a.net.connect();
    const id = a.net.myId;
    for (const conn of relay.proto.clients) if (conn.id === id) relay.proto.kill(conn, 1008);
    check(await until(() => a.net.status === "failed", 3000) && a.net.reason === "kicked", "status failed, reason " + a.net.reason);
    const off = mk("Off", { prefix: pre, net: { on: false } });
    const r = await off.net.connect();
    check(!r.ok && r.reason === "off", "ARENA_ON false -> 'off' without touching the relay");
    await doneAll();
  }

  // ------------------------------------------------------------------------------------------------ junk
  if (want("junk")) {
    console.log("\n# validation: junk states are clamped, junk frames never crash");
    const pre = P();
    const a = mk("Judge", { prefix: pre });
    await a.net.connect();
    const raw = rawClient(relay.url); await raw.opened;
    const jp = hex(12);
    raw.send({ t: "join", place: pre + "1", name: "junk", avatar: null, state: { v: 1, pid: jp, n: "Junky", score: -5, hp: 99, bt: "abc", ko: "yes",
      cos: { h: "<script>", s: "custom", tx: "call 555 123 4567", c: 77 }, mv: ["flip", 5, "x".repeat(40), "roll", "heal", "sense"], boss: { b: ["zz", jp], f: "nope" },
      wig: { by: "bad", until: 1 }, ev: [{ s: -1, k: "hit" }, { s: 2, k: "<b>" }, { s: 3, k: "fx" }, "str", null], extra: "x".repeat(100), fn: { a: 1 } } });
    await until(() => peerByPid(a, jp) && peerByPid(a, jp).seenState);
    const p = peerByPid(a, jp), s = p && p.state;
    check(s && s.score === 0 && s.hp === 12 && s.bt === "" && s.ko === 1, "numbers clamped: " + JSON.stringify(s && { score: s.score, hp: s.hp, bt: s.bt, ko: s.ko }));
    check(s && s.cos.h === "" && s.cos.s === "custom" && s.cos.tx === "" && s.cos.c === 5, "unknown item dropped, personal shirt text blanked, colour clamped: " + JSON.stringify(s && s.cos));
    check(s && s.mv.join() === "flip,roll,heal,sense" && s.boss.b.join() === jp && s.boss.f.length === 0 && s.wig === null, "lists cleaned");
    check(s && s.extra.length === 40 && !("fn" in s), "extras cut / objects dropped");
    raw.send("{not json"); raw.send({ t: "state", state: "string" }); raw.send({ t: "move", pos: [NaN, 1], yaw: 0 });
    raw.send({ t: "state", state: { v: 1, pid: jp, n: "Junky", ev: [{ s: 4, k: "fx" }] } });
    await sleep(600);
    check(a.net.status === "online" && peerByPid(a, jp), "still online after junk frames");
    raw.ws.close();
    await doneAll();
  }

  clearInterval(loop);
  await relay.close();
  console.log(`\n${nChecks} checks, ${fails.length} failed`);
  if (fails.length) for (const f of fails) console.log("  FAILED: " + f);
  process.exit(fails.length ? 1 : 0);
})().catch(async (e) => { console.error("test crashed:", e); try { await relay.close(); } catch (er) { /* ignore */ } process.exit(2); });

setTimeout(() => { console.error("watchdog: 10 minutes"); process.exit(3); }, 600000).unref();
