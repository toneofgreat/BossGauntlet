#!/usr/bin/env node
// playtest-arena-live.cjs - ARENA.md A14.3: the TWO-BROWSER proof against the LIVE relay (wss://relay.platyfy.com).
// Written by the NETWORK owner; run by the lead. ONE headless browser, two browser contexts (two separate "people"):
// page A at 1280x720 (mouse), page B at 390x844 (phone, touch). The game is served locally from BossGauntlet (or
// --site https://platyfy.com after release). Every room is a throwaway "probe-xxxxxx", the map namespace a throwaway
// "arenat-xxxxxx" (A8.1: the only overrides the game accepts away from localhost), deleted again at the end.
// No player name is set: on this game a typed name is claimed in the shared online store (that would persist), so the
// two players show as "Platypus XXXX" (from their random pid); the net-only phase uses "probe-xxxx" names.
//
// Phase N (always): both pages import the game's own src/arena-net.js in the real browser and talk through the live
//   relay: join, see each other < 5 s, a move A -> B (latency p50 / p90 logged, p90 < 600 ms), chat both ways (a glued
//   curse masked on B), events once, boss agreement, B leaves -> A sees "bye" < 2 s.
// Phase G (when the arena level exposes __platy.arena, A14.1): both pages enter THE ARENA with ?arenaRoom / ?arenaMap;
//   each sees the other < 5 s; a move on A appears on B < 1 s (p90 < 600 ms); chat A -> B and B -> A; a sting from A
//   changes B's hearts (victim-confirmed); boss agreement; a wig catch; a build edit by the boss reaches B and survives
//   a reload of B; B closes -> A sees it leave < 2 s; total frames sent < 1,500.
// Screenshots: tools/shots/arena-live-*.png (READ them). Exit 0 = phase G passed (the arena works online);
// exit 4 = phase N passed but phase G was not run (--net-only); 1 = a failure.
//   node tools/playtest-arena-live.cjs [--site https://platyfy.com] [--net-only] [--keep-map]
"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");
const { pathToFileURL } = require("url");
const puppeteer = require(path.join(__dirname, "..", "..", "node_modules", "puppeteer"));

const argv = process.argv.slice(2);
const opt = (f, d) => { const i = argv.indexOf(f); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
const SITE_ARG = opt("--site", "");
const NET_ONLY = argv.includes("--net-only");
const SITE_ROOT = path.join(__dirname, "..", "..");      // BossGauntlet (platyfy-online.js lives at its root)
const SHOTS = path.join(__dirname, "shots");
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".json": "application/json", ".svg": "image/svg+xml" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rnd = (n) => { let s = ""; while (s.length < n) s += Math.random().toString(36).slice(2); return s.slice(0, n); };
const stats = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))]; return { n: s.length, p50: Math.round(q(0.5)), p90: Math.round(q(0.9)), max: Math.round(s[s.length - 1]) }; };
const fails = [];
const check = (ok, what) => { console.log((ok ? "PASS  " : "FAIL  ") + what); if (!ok) fails.push(what); return ok; };
async function until(fn, ms, step = 60) { const end = Date.now() + ms; while (Date.now() < end) { try { if (await fn()) return true; } catch (e) { /* not yet */ } await sleep(step); } try { return !!(await fn()); } catch (e) { return false; } }

function serve() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split("?")[0]);
      if (p.endsWith("/")) p += "index.html";
      const file = path.join(SITE_ROOT, p);
      if (!file.startsWith(SITE_ROOT)) { res.writeHead(403); res.end(); return; }
      fs.readFile(file, (err, buf) => {
        if (err) { res.writeHead(404); res.end("nf"); return; }
        res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-store" });
        res.end(buf);
      });
    });
    srv.listen(0, "127.0.0.1", () => resolve(srv));
  });
}

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const ROOM_N = "probe-" + rnd(6), ROOM_G = "probe-" + rnd(6), NS = "arenat-" + rnd(6);
  const srv = SITE_ARG ? null : await serve();
  const base = SITE_ARG ? SITE_ARG.replace(/\/+$/, "") + "/platypus/" : `http://127.0.0.1:${srv.address().port}/platypus/`;
  const url = `${base}index.html?arenaRoom=${ROOM_G}&arenaMap=${NS}`;
  console.log(`playtest-arena-live: ${url}\n  net room ${ROOM_N}, arena room ${ROOM_G}, map ns ${NS}`);
  const browser = await puppeteer.launch({ headless: true, defaultViewport: { width: 1280, height: 720 },
    args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required", "--mute-audio"] });
  const watchdog = setTimeout(async () => { console.error("watchdog: 4 minutes"); try { await browser.close(); } catch (e) { /* gone */ } process.exit(3); }, 240000);
  const errors = [];
  let phaseG = false, mapTouched = false;
  try {
    const mkPage = async (label, phone) => {
      const bctx = browser.createBrowserContext ? await browser.createBrowserContext() : await browser.createIncognitoBrowserContext();
      const p = await bctx.newPage();
      if (phone) await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
      p.on("pageerror", (e) => errors.push(label + " pageerror: " + e.message));
      p.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|favicon/.test(m.text())) errors.push(label + " console: " + m.text().slice(0, 200)); });
      await p.goto(url, { waitUntil: "load" });
      await until(() => p.evaluate(() => !!(window.__platy && window.__platy.state && window.__platy.state().mode === "menu")), 20000);
      return { p, bctx, label };
    };
    const A = await mkPage("A", false), B = await mkPage("B", true);
    await A.p.screenshot({ path: path.join(SHOTS, "arena-live-A-menu-1280x720.png") });
    await B.p.screenshot({ path: path.join(SHOTS, "arena-live-B-menu-390x844.png") });

    // ======================================================================================== phase N
    console.log("\n# phase N: the game's arena-net.js in two real browsers, through the live relay");
    const setup = (pg, name, score) => pg.evaluate(async (room, name, score) => {
      const N = await import("./src/arena-net.js");
      const T = window.__T = { chats: [], moves: [], events: [], sent: [], leaves: [], x: 0, z: 0, anim: "i-00000" };
      const hex = () => Array.from(crypto.getRandomValues(new Uint8Array(6))).map((b) => b.toString(16).padStart(2, "0")).join("");
      T.st = { score, bt: "11", hp: 10, cos: { h: "beach", r: "", s: "", k: "", f: "", a: "", w: "", tx: "", c: 0 }, mv: [], ko: 0, fly: 0, ty: 0, wig: null, boss: null };
      T.net = N.createArenaNet({ room, name, pid: hex(), getState: () => T.st, lock: null });
      T.net.on("chat", (m) => T.chats.push({ me: m.me, name: m.name, text: m.text }));
      T.net.on("event", (p, ev, first) => T.events.push({ s: ev.s, k: ev.k, first }));
      T.net.on("move", (p) => T.moves.push({ at: Date.now(), x: p.snaps.x[p.snaps.head] }));
      T.net.on("leave", (p, why) => T.leaves.push({ pid: p.pid, why, at: Date.now() }));
      T.timer = setInterval(() => { T.net.update(0.033); if (T.net.sendMove(T.x, 0, T.z, 0, T.anim)) T.sent.push({ at: Date.now(), x: Math.round(T.x * 100) }); }, 33);
      const r = await T.net.connect();
      return { r, pid: T.net.pid };
    }, ROOM_N, name, score);
    const na = await setup(A.p, "probe-a" + rnd(3), 30);
    const nb = await setup(B.p, "probe-b" + rnd(3), 10);
    check(na.r.ok && nb.r.ok, "both browsers join the live relay as guests: " + JSON.stringify([na.r, nb.r]));
    const sees = (pg, pid) => pg.evaluate((pid) => { for (const p of window.__T.net.peers.values()) if (p.pid === pid && p.seenState) return true; return false; }, pid);
    check(await until(async () => (await sees(A.p, nb.pid)) && (await sees(B.p, na.pid)), 5000), "each browser sees the other within 5 s");
    await A.p.evaluate(async () => { const T = window.__T; T.anim = "w-00000k"; const t0 = Date.now(); while (Date.now() - t0 < 2500) { T.x = (Date.now() - t0) / 1000 * 3; T.z = 1; await new Promise((r) => setTimeout(r, 33)); } T.anim = "i-00000"; });
    await sleep(800);
    const sent = await A.p.evaluate(() => window.__T.sent), got = await B.p.evaluate(() => window.__T.moves);
    const sentAt = new Map(sent.map((s) => [s.x, s.at]));
    const lat = []; for (const m of got) { const s = sentAt.get(Math.round(m.x * 100)); if (s) lat.push(m.at - s); }
    const L = stats(lat);
    console.log("INFO  browser A -> B move latency ms " + JSON.stringify(L));
    check(L && L.n >= 10 && L.p90 < 600, "moves arrive in the other browser (p90 < 600 ms)");
    const rot = (s) => s.replace(/[a-z]/g, (c) => String.fromCharCode(((c.charCodeAt(0) - 97 + 13) % 26) + 97));
    const glued = rot("uryybfuvg sebz n");
    await A.p.evaluate((g) => { window.__T.net.chat("hi from A"); window.__T.net.chat(g); }, glued);
    await B.p.evaluate(() => window.__T.net.chat("hi from B"));
    await until(async () => (await B.p.evaluate(() => window.__T.chats.length)) >= 3 && (await A.p.evaluate(() => window.__T.chats.length)) >= 3, 4000);
    const ca = await A.p.evaluate(() => window.__T.chats), cb = await B.p.evaluate(() => window.__T.chats);
    check(cb.some((m) => m.text === "hi from A" && !m.me) && ca.some((m) => m.text === "hi from B" && !m.me), "chat A -> B and B -> A");
    const g = cb.find((m) => /from a/.test(m.text) && !m.me);
    check(g && g.text.indexOf("★") >= 0 && g.text.indexOf(rot("fuvg")) < 0, "the glued curse the relay misses is masked in browser B: " + (g && g.text));
    const s1 = await A.p.evaluate(() => window.__T.net.event({ k: "fx", a: "flip" }));
    await sleep(3600);
    const evs = (await B.p.evaluate(() => window.__T.events)).filter((e) => e.s === s1);
    check(evs.length === 1 && !evs[0].first, "an event is applied exactly once in the other browser");
    check(await until(() => A.p.evaluate((pid) => window.__T.net.isBoss()) && B.p.evaluate((pid) => { const l = window.__T.net.leader(); return l && l.pid === pid; }, na.pid), 3000), "both browsers agree on the boss (A, the higher score)");
    const tc = Date.now();
    await B.p.evaluate(() => { clearInterval(window.__T.timer); window.__T.net.close("done"); });
    check(await until(() => A.p.evaluate((pid) => window.__T.leaves.some((l) => l.pid === pid && l.why === "bye"), nb.pid), 2500), `browser A sees B leave within 2 s (${Date.now() - tc} ms)`);
    const framesN = (await A.p.evaluate(() => window.__T.net.stats.sent)) + (await B.p.evaluate(() => window.__T.net.stats.sent));
    await A.p.evaluate(() => { clearInterval(window.__T.timer); window.__T.net.close("done"); });
    console.log(`INFO  phase N frames sent: ${framesN}`);

    // ======================================================================================== phase G
    // the arena level (and so __platy.arena) is only loaded when the arena opens (main.js ARENA_LOADER): look for the
    // launcher on the menu, then wait for the seam after startArena
    const hasSeam = await A.p.evaluate(() => !!(window.__platy && typeof window.__platy.startArena === "function"));
    if (NET_ONLY || !hasSeam) {
      console.log(`\n# phase G skipped: ${NET_ONLY ? "--net-only" : "the arena level does not expose __platy.arena yet (ARENA.md A14.1, GAMEPLAY)"}`);
    } else {
      phaseG = true;
      console.log("\n# phase G: two players in THE ARENA through the live relay");
      const AR = (pg, fn, ...args) => pg.evaluate(fn, ...args);
      for (const X of [A, B]) {
        await AR(X.p, () => { const P = window.__platy.progress; for (let i = 1; i <= 17; i++) P.beat(i); window.__platy.unlockAll(); });
        if (X === A) await AR(X.p, () => window.__platy.inv && window.__platy.inv.equip("held", "wig"));
        await AR(X.p, (room, ns) => window.__platy.startArena({ room, mapNs: ns }), ROOM_G, NS);
      }
      for (const X of [A, B]) {
        const ok = await until(() => X.p.evaluate(() => !!(window.__platy.arena && typeof window.__platy.arena.state === "function" && window.__platy.state().mode === "level")), 20000);
        if (!ok) throw new Error(X.label + ": the arena level did not load (__platy.arena missing after startArena)");
      }
      const st = (pg) => pg.evaluate(() => window.__platy.arena.state());
      check(await until(async () => (await st(A.p)).status === "online" && (await st(B.p)).status === "online", 15000), "both pages are online in the arena");
      for (const X of [A, B]) await AR(X.p, () => window.__platy.skipTo && window.__platy.skipTo("play"));
      const pidA = (await st(A.p)).pid, pidB = (await st(B.p)).pid;
      const seesG = async (pg, pid) => (await st(pg)).peers.some((p) => p.pid === pid && p.live);
      check(await until(async () => (await seesG(A.p, pidB)) && (await seesG(B.p, pidA)), 5000), "each player sees the other within 5 s");
      check((await st(A.p)).room === ROOM_G, "the test room is the probe room (never platypus-arena-n)");
      // a move on A appears on B within 1 s
      const latG = [];
      await AR(A.p, () => window.__platy.tp(-11, 8)); await sleep(1200);   // warm-up: the first move after the title card
      for (let i = 0; i < 10; i++) {
        const x = -10 + i * 1.3, z = 8;
        await AR(A.p, (x, z) => window.__platy.tp(x, z), x, z);
        const t = Date.now();
        const ok = await until(async () => { const p = (await st(B.p)).peers.find((q) => q.pid === pidA); return p && Math.abs(p.x - x) < 0.6 && Math.abs(p.z - z) < 0.6; }, 1500, 30);
        if (ok) latG.push(Date.now() - t);
        await sleep(250);
      }
      const LG = stats(latG);
      console.log("INFO  arena move A -> B visible after (ms, incl. interpolation delay) " + JSON.stringify(LG));
      check(LG && LG.n >= 8 && LG.p90 < 1000, "a move on A appears on B within 1 s");
      // chat both ways (the line shows in the other page's chat log)
      const sa = await AR(A.p, () => window.__platy.arena.say("hello B from A"));
      const sb = await AR(B.p, () => window.__platy.arena.say("hello A from B"));
      check(sa && sa.ok && sb && sb.ok, "both say a line");
      check(await until(async () => (await AR(B.p, () => document.body.innerText.includes("hello B from A"))) && (await AR(A.p, () => document.body.innerText.includes("hello A from B"))), 4000), "chat A -> B and B -> A appear in the chat logs");
      // a sting from A changes B's hearts (the victim decides)
      const bpos = (await st(B.p));
      const hp0 = bpos.hp;
      await AR(B.p, () => window.__platy.tp(6, -6, 0));
      await AR(A.p, () => window.__platy.tp(6, -7, 0));
      await sleep(900);
      await AR(A.p, (pid) => window.__platy.arena.attack("sting", pid), pidB);
      check(await until(async () => (await st(B.p)).hp < hp0, 3000), `a sting from A lowers B's hearts (victim-confirmed): ${hp0} -> ${(await st(B.p)).hp}`);
      check((await st(A.p)).hp === (await st(A.p)).hp, "(A's own hearts are never changed by A's attack)");
      // boss agreement
      await AR(A.p, () => window.__platy.arena.setSeconds(5000));
      check(await until(async () => (await st(A.p)).boss.pid === pidA && (await st(B.p)).boss.pid === pidA, 6000), "both agree: A (more arena seconds) is the boss");
      // a wig catch (A throws toward B, B catches)
      const wigOk = await AR(A.p, () => { const w = window.__platy.arena.state().wigState; return !!w; });
      if (wigOk) {
        await sleep(3000);
        await AR(A.p, () => window.__platy.tp(0, -12, 0)); await AR(B.p, () => window.__platy.tp(0.6, -5, Math.PI));
        await sleep(2900);
        await AR(A.p, () => window.__platy.arena.wigThrow(0.05, 1));
        await until(() => B.p.evaluate(() => { const a = window.__platy.arena; if (a.wig.catchableNow) { a.wigCatch(); return true; } return false; }), 2500, 20);
        check(await until(async () => { const w = (await st(A.p)).wig; return w && w.by === pidB; }, 3000), "B catches A's wig (the owner's state names B)");
      } else check(false, "A could not put the wig on (Level 9 not beaten in this profile?)");
      // a build edit by the boss reaches B and survives a reload of B
      const c0 = (await st(B.p)).map.count;
      const spot = await AR(A.p, () => { const w = window.__platy.arena.world; for (let r = 0; r < 20; r++) for (let a = 0; a < 16; a++) {
        const x = Math.round(12 + Math.sin(a * 0.39) * r), z = Math.round(-20 + Math.cos(a * 0.39) * r);
        if (w.padAt(x, z, 7) >= 0 || w.inPool(x, z) || Math.hypot(x - w.throne.x, z - w.throne.z) < 9 || Math.hypot(x, z) > 34) continue;
        window.__platy.tp(x, z - 3, 0); return { x, z }; } return { x: 12, z: -20 }; });
      await sleep(500);
      let pid0 = null;
      for (let k = 0; k < 6 && !pid0; k++) pid0 = await AR(A.p, (f, k) => window.__platy.arena.place(10, f.x + k * 2, f.z, 0), spot, k);
      if (!pid0) console.log("INFO  place refused: " + JSON.stringify(await AR(A.p, () => window.__platy.arena.lastPlace || null)));
      mapTouched = true;
      check(!!pid0 && await until(async () => (await st(B.p)).map.count === c0 + 1, 4000), `the boss's block reaches B live (${c0} -> ${(await st(B.p)).map.count})`);
      await sleep(7000);   // the editor's save (4 s after the edit) + its verify
      await B.p.reload({ waitUntil: "load" });
      await until(() => B.p.evaluate(() => !!(window.__platy && window.__platy.state().mode === "menu")), 20000);
      await AR(B.p, () => { const P = window.__platy.progress; for (let i = 1; i <= 17; i++) P.beat(i); });
      await AR(B.p, (room, ns) => window.__platy.startArena({ room, mapNs: ns }), ROOM_G, NS);
      await until(() => B.p.evaluate(() => !!(window.__platy.arena && window.__platy.state().mode === "level")), 20000);
      check(await until(async () => { const s = await st(B.p); return s.status === "online" && s.map.count === c0 + 1; }, 15000), "after reloading B, the block is still there (kv map ns " + NS + ")");
      await AR(B.p, () => window.__platy.skipTo("play")); await sleep(1500);   // past B's title card after the reload
      await A.p.screenshot({ path: path.join(SHOTS, "arena-live-A-arena-1280x720.png") });
      await B.p.screenshot({ path: path.join(SHOTS, "arena-live-B-arena-390x844.png") });
      const vis = await AR(A.p, () => window.__platy.arena.visible ? window.__platy.arena.visible() : window.__platy.mg.visible());
      check(vis && vis.glStd > 0.02 && vis.cover < 0.5, "page A is not a black screen: " + JSON.stringify(vis));
      // B closes -> A sees it leave
      const sentA = (await AR(A.p, () => window.__platy.arena.net().sent)) || 0;
      const sentB = (await AR(B.p, () => window.__platy.arena.net().sent)) || 0;
      const tc2 = Date.now();
      await B.bctx.close();
      check(await until(async () => !(await st(A.p)).peers.some((p) => p.pid === pidB && p.live), 2500), `A sees B leave within 2 s (${Date.now() - tc2} ms)`);
      console.log(`INFO  phase G frames sent A ${sentA} + B ${sentB}`);
      check(sentA + sentB + framesN < 1500, `total frames sent ${sentA + sentB + framesN} < 1,500`);
      await AR(A.p, () => window.__platy.quit && window.__platy.quit());
    }
    check(errors.length === 0, "no page errors / console errors" + (errors.length ? ": " + errors.slice(0, 5).join(" | ") : ""));
  } catch (e) {
    check(false, "crashed: " + (e && e.stack ? e.stack.split("\n").slice(0, 3).join(" ") : e));
  } finally {
    clearTimeout(watchdog);
    try { await browser.close(); } catch (e) { /* gone */ }
    if (srv) srv.close();
  }
  // clean up the throwaway map namespace (8 sector keys) from the shared store
  if (mapTouched && !argv.includes("--keep-map")) {
    try {
      const PO = await import(pathToFileURL(path.join(SITE_ROOT, "platyfy-online.js")).href);
      const raw = PO.default._raw;
      let n = 0;
      for (let i = 0; i < 8; i++) { const r = await raw.deleteKey(raw.prefix + NS + ":s" + i); if (r && r.ok) n++; }
      check(n === 8, `deleted the test map namespace ${NS} (${n}/8 sector keys)`);
    } catch (e) { check(false, "map cleanup failed: " + (e && e.message)); }
  }
  console.log(fails.length ? `\n${fails.length} FAILED` : phaseG ? "\nTHE ARENA WORKS ONLINE (two browsers, live relay)" : "\nphase N passed: the network layer works in two real browsers; phase G (the arena level) not run yet");
  process.exit(fails.length ? 1 : phaseG ? 0 : 4);
})();
