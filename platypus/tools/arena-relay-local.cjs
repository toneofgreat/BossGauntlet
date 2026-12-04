#!/usr/bin/env node
// arena-relay-local.cjs - a faithful LOCAL copy of the live relay's WebSocket protocol, for the arena tests (ARENA.md A14.2).
//
// It runs the relay's OWN rules: OofCubes tools/protocol.js + src/platform/services/censor.js, read-only, as they were
// in the DEPLOYED build (OofCubes commit 91bc4a3, the one tools/relay-probe.cjs dated the live relay to), fetched with
// `git show` (never changes the OofCubes checkout). That build is exactly what the probe measured live: join names NOT
// cleaned (only cut to 24), the old whole-word censor ("crap" -> "****", "helloshit" passes), room cap 20 with
// {t:"full"} + close 1013, 4 chats per 5 s, ping every 20 s / close 1001 without pongs, 40 bad frames in 10 s -> 1008.
// The transport reproduces the Cloudflare WORKER (worker/src/hub.js), not tools/relay.js: a text frame over 8,192
// chars (or a binary frame) is handed to the protocol as `null` = one BAD frame.
// If git or the commit is unavailable it falls back to the current files, patched to the same live behaviour (the
// current censor also catches glued words, which the live relay does not: a note is printed).
//
//   node tools/arena-relay-local.cjs                     ws://127.0.0.1:8799
//   node tools/arena-relay-local.cjs --port 8800 --lag 200,600 --choke 8 --drop-after 30 --sweep 20000
//     --lag a,b       every frame to every receiver is delayed a..b ms (in order per receiver)
//     --choke f       each receiver gets at most f frames/s (a congested Durable Object: frames queue, nothing drops)
//     --drop-after s  every socket is killed uncleanly s seconds after it opened (no close frame, no bye until the sweep)
//     --sweep ms      the ping / eviction alarm (default 20000 like the worker; pong timeout 50 s)
// In-process (the unit tests): const { startRelay } = require("./arena-relay-local.cjs");
//   const r = await startRelay({ port: 0, lag: [0, 0], choke: 0 }); r.url, r.stats(), r.resetStats(), r.setLag([a, b]),
//   r.setChoke(f), r.rooms(), r.kill(predicate), r.close()
// HTTP: GET /stats (JSON counters), POST /reset-stats, GET / ("OofCubes relay (local arena copy)").
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");
const { execFileSync } = require("child_process");
const { pathToFileURL } = require("url");

const OOF = path.join(__dirname, "..", "..", "..", "OofCubes");
const DEPLOYED = "91bc4a3";
const WS = require(path.join(__dirname, "..", "..", "node_modules", "ws"));

let protoPromise = null;
function loadProtocol() {
  if (protoPromise) return protoPromise;
  protoPromise = (async () => {
    const dir = path.join(os.tmpdir(), "platypus-arena-relay-" + DEPLOYED);
    fs.mkdirSync(path.join(dir, "tools"), { recursive: true });
    fs.mkdirSync(path.join(dir, "src", "platform", "services"), { recursive: true });
    let proto = null, censor = null, source = "";
    try {
      const show = (f) => execFileSync("git", ["show", DEPLOYED + ":" + f], { cwd: OOF, maxBuffer: 16 << 20, stdio: ["ignore", "pipe", "ignore"] }).toString();
      proto = show("tools/protocol.js");
      censor = show("src/platform/services/censor.js");
      source = "OofCubes " + DEPLOYED + " (the deployed build)";
    } catch (e) {
      proto = fs.readFileSync(path.join(OOF, "tools", "protocol.js"), "utf8")
        .replace(/import \{ censor, cleanName \} from/, "import { censor } from")
        .replace(/cleanName\(msg\.name\.slice\(0, 24\), "Guest"\) \|\| ""/g, "msg.name.slice(0, 24)");
      censor = fs.readFileSync(path.join(OOF, "src", "platform", "services", "censor.js"), "utf8");
      source = "OofCubes working tree, patched (NOTE: its censor also masks glued words; the live one does not)";
    }
    fs.writeFileSync(path.join(dir, "package.json"), '{ "type": "module" }\n');
    fs.writeFileSync(path.join(dir, "tools", "protocol.js"), proto);
    fs.writeFileSync(path.join(dir, "src", "platform", "services", "censor.js"), censor);
    const mod = await import(pathToFileURL(path.join(dir, "tools", "protocol.js")).href);
    return { mod, source };
  })();
  return protoPromise;
}

async function startRelay(o = {}) {
  const { mod, source } = await loadProtocol();
  const api = { resolveSession: () => null, setPresence: () => {}, areFriends: () => false };
  const proto = mod.createProtocol({ api, log: o.log || (() => {}) });
  let lag = Array.isArray(o.lag) ? o.lag.slice(0, 2) : [0, 0];
  let choke = o.choke || 0;
  const dropAfter = o.dropAfter || 0;
  const sweepMs = o.sweepMs || 20000;
  const pongTimeoutS = o.pongTimeoutS || 50;

  // counters: frames the relay SENDS (= relayed frames), by type
  let S = null;
  const resetStats = () => { S = { since: Date.now(), out: 0, byType: Object.create(null), in: 0, inByType: Object.create(null), bad: 0, closes: Object.create(null), maxQueue: 0 }; };
  resetStats();

  const conns = new Set();
  function deliver(c, text) {
    if (!lag[1] && !choke) { if (c.ws.readyState === 1) c.ws.send(text); return; }
    const now = Date.now();
    let at = now + (lag[1] ? lag[0] + Math.random() * (lag[1] - lag[0]) : 0);
    if (at < c.lastAt) at = c.lastAt;                          // in order per receiver
    if (choke && at < c.lastAt + 1000 / choke) at = c.lastAt + 1000 / choke;
    c.lastAt = at;
    c.q.push([at, text]);
    if (c.q.length > S.maxQueue) S.maxQueue = c.q.length;
    pump(c);
  }
  function pump(c) {
    if (c.timer) return;
    const step = () => {
      c.timer = 0;
      const now = Date.now();
      while (c.q.length && c.q[0][0] <= now) { const t = c.q.shift()[1]; if (c.ws.readyState === 1) c.ws.send(t); }
      if (c.q.length) c.timer = setTimeout(step, Math.max(1, c.q[0][0] - now));
    };
    c.timer = setTimeout(step, Math.max(1, c.q[0][0] - Date.now()));
  }

  const server = http.createServer((req, res) => {
    const u = (req.url || "/").split("?")[0];
    res.setHeader("Access-Control-Allow-Origin", "*");
    if (u === "/stats") { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify(stats())); return; }
    if (u === "/reset-stats" && req.method === "POST") { resetStats(); res.writeHead(200); res.end("ok"); return; }
    res.writeHead(200, { "content-type": "text/plain" });
    res.end("OofCubes relay (local arena copy): " + proto.roomCount() + " room(s), " + proto.clientCount() + " client(s)\n");
  });
  const wss = new WS.WebSocketServer({ server, maxPayload: 1 << 20 });
  wss.on("connection", (ws) => {
    const c = { ws, q: [], timer: 0, lastAt: 0, conn: null, dropTimer: 0 };
    c.conn = proto.attach(
      (obj) => {
        const text = JSON.stringify(obj);
        S.out++; S.byType[obj.t] = (S.byType[obj.t] || 0) + 1;
        try { deliver(c, text); } catch (e) { proto.drop(c.conn); }
      },
      (code) => { S.closes[code] = (S.closes[code] || 0) + 1; try { ws.close(code, "closed"); } catch (e) { /* gone */ } }
    );
    conns.add(c);
    ws.on("message", (data, isBinary) => {
      S.in++;
      if (isBinary) { S.bad++; proto.onMessage(c.conn, null); return; }
      const text = data.toString();
      if (text.length > 8192) { S.bad++; proto.onMessage(c.conn, null); return; }   // the WORKER's rule (hub.js:196)
      let msg = null;
      try { msg = JSON.parse(text); } catch (e) { msg = null; }
      if (msg && typeof msg.t === "string") S.inByType[msg.t] = (S.inByType[msg.t] || 0) + 1; else S.bad++;
      proto.onMessage(c.conn, msg);
    });
    const gone = () => { conns.delete(c); if (c.timer) clearTimeout(c.timer); if (c.dropTimer) clearTimeout(c.dropTimer); proto.onClose(c.conn); };
    ws.on("close", gone);
    ws.on("error", gone);
    if (dropAfter) c.dropTimer = setTimeout(() => { try { ws.terminate(); } catch (e) { /* gone */ } }, dropAfter * 1000);
  });
  const sweep = setInterval(() => { try { proto.sweep(pongTimeoutS); } catch (e) { /* a dead socket */ } }, sweepMs);

  await new Promise((r) => server.listen(o.port === undefined ? 8799 : o.port, "127.0.0.1", r));
  const port = server.address().port;
  function stats() {
    const secs = Math.max(0.001, (Date.now() - S.since) / 1000);
    const relayed = (S.byType.move || 0) + (S.byType.state || 0);
    return { secs: +secs.toFixed(2), out: S.out, byType: { ...S.byType }, in: S.in, inByType: { ...S.inByType }, bad: S.bad,
      closes: { ...S.closes }, relayedPerS: +(relayed / secs).toFixed(1), maxQueue: S.maxQueue, rooms: rooms(), clients: proto.clientCount() };
  }
  function rooms() { const out = {}; for (const [k, set] of proto.rooms) out[k] = set.size; return out; }
  function kill(pred) {   // unclean drop of matching sockets (by protocol conn)
    let n = 0;
    for (const c of Array.from(conns)) if (!pred || pred(c.conn)) { try { c.ws.terminate(); } catch (e) { /* gone */ } n++; }
    return n;
  }
  async function close() {
    clearInterval(sweep);
    for (const c of Array.from(conns)) { try { c.ws.terminate(); } catch (e) { /* gone */ } }
    await new Promise((r) => wss.close(() => r()));
    await new Promise((r) => server.close(() => r()));
  }
  return { port, url: "ws://127.0.0.1:" + port, source, stats, resetStats, setLag: (l) => { lag = l.slice(0, 2); }, setChoke: (f) => { choke = f; },
    rooms, kill, close, proto };
}

module.exports = { startRelay, loadProtocol, DEPLOYED };

if (require.main === module) {
  const argv = process.argv.slice(2);
  const opt = (f, d) => { const i = argv.indexOf(f); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
  const lag = opt("--lag", "0,0").split(",").map(Number);
  startRelay({ port: Number(opt("--port", "8799")), lag: [lag[0] || 0, lag[1] || lag[0] || 0], choke: Number(opt("--choke", "0")),
    dropAfter: Number(opt("--drop-after", "0")), sweepMs: Number(opt("--sweep", "20000")),
    log: argv.includes("--verbose") ? (m) => console.log(m) : undefined })
    .then((r) => console.log(`arena relay (local) on ${r.url} - protocol from ${r.source}`))
    .catch((e) => { console.error("relay failed:", e && e.message); process.exit(1); });
}
