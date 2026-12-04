// playtest-arena.cjs - THE ARENA, GAMEPLAY's test (ARENA.md A14.3). Owner: GAMEPLAY.
// Stage 1 (now): the module harness, tools/arena-harness.html, in ONE headless browser (closed after each part):
//   node tools/playtest-arena.cjs --harness            unit + view
//   node tools/playtest-arena.cjs --harness --only=unit
//   node tools/playtest-arena.cjs --harness --only=view
//   unit  the pure rules and two / three simulated clients over an in-page event bus (no relay)
//   view  THE PILLOW PIT with 5 fake peers (desktop 1280x720 + phone 390x844) and 19 fake peers (the crowd LOD):
//         budgets (fixed world <= 14 calls / 35k tris; the scene <= 110 calls / 225k tris with 5 bodies; < 150 / 250k with
//         19), heights (pool, pads, throne steps), screenshots tools/shots/arenaH-<shot>-<w>x<h>.png (READ them)
// Stage 2 (default, no --harness): THE ARENA in the real game, two pages (two browser contexts in ONE browser) against
//   tools/arena-relay-local.cjs (in-process) and a mocked platyfy-online kv; see runGame() at the end of this file.
//   node tools/playtest-arena.cjs [--only=net,combat,wig,boss,perm,chat,scare,reconnect,build,blur,practice,budget]
const http = require("http"), fs = require("fs"), path = require("path");
const puppeteer = require(path.join(__dirname, "..", "..", "node_modules", "puppeteer"));
const SITE = path.join(__dirname, "..", "..");
const SHOTS = path.join(__dirname, "shots");
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".json": "application/json" };
const ONLY = (process.argv.find((a) => a.startsWith("--only=")) || "").split("=")[1] || "";
const run = (name) => !ONLY || ONLY.split(",").includes(name);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const T0 = Date.now();
const log = (...a) => console.log("[" + ((Date.now() - T0) / 1000).toFixed(0).padStart(3) + "s]", ...a);
const fails = []; const check = (ok, what) => { log((ok ? "  ok   " : "  FAIL ") + what); if (!ok) fails.push(what); };

function serve() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split("?")[0]);
      if (p.endsWith("/")) p += "index.html";
      const file = path.join(SITE, p);
      if (!file.startsWith(SITE)) { res.writeHead(403); res.end(); return; }
      fs.readFile(file, (err, buf) => {
        if (err) { res.writeHead(404); res.end("nf"); return; }
        res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-store" });
        res.end(buf);
      });
    });
    srv.listen(0, "127.0.0.1", () => resolve(srv));
  });
}

async function withBrowser(fn) {
  const browser = await puppeteer.launch({ headless: true, defaultViewport: { width: 1280, height: 720 },
    args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required", "--mute-audio"] });
  const wd = setTimeout(async () => { log("WATCHDOG"); try { await browser.close(); } catch (_) {} process.exit(2); }, 600000);
  try { return await fn(browser); } finally { clearTimeout(wd); try { await browser.close(); } catch (_) {} }
}
const errors = [];
function watch(page, tag) {
  page.on("pageerror", (e) => errors.push(tag + " pageerror: " + (e.stack || e.message || e)));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(tag + " console: " + m.text()); });
  page.on("request", (r) => { const u = r.url(); if (!u.startsWith("http://127.0.0.1")) errors.push(tag + " OUTSIDE REQUEST: " + u); });
}

(async () => {
  if (!process.argv.includes("--harness")) { await runGame(); return; }
  fs.mkdirSync(SHOTS, { recursive: true });
  const srv = await serve();
  const BASE = "http://127.0.0.1:" + srv.address().port + "/platypus/tools/arena-harness.html";

  if (run("unit")) await withBrowser(async (browser) => {
    log("UNIT");
    const page = await browser.newPage(); watch(page, "unit");
    await page.goto(BASE + "?mode=unit", { waitUntil: "load" });
    await page.waitForFunction(() => window.__harness && window.__harness.done, { timeout: 60000 });
    const H = await page.evaluate(() => window.__harness);
    for (const r of H.results) if (r.name) check(r.ok, "[unit] " + r.name + (r.info && !r.ok ? "  (" + r.info + ")" : ""));
    log("  unit: " + H.pass + " passed, " + H.fail + " failed");
  });

  if (run("view")) for (const vp of [{ width: 1280, height: 720, tag: "desktop" }, { width: 390, height: 844, tag: "phone", mobile: true }]) await withBrowser(async (browser) => {
    log("VIEW " + vp.tag);
    const page = await browser.newPage(); watch(page, "view-" + vp.tag);
    await page.setViewport({ width: vp.width, height: vp.height, isMobile: !!vp.mobile, hasTouch: !!vp.mobile, deviceScaleFactor: vp.mobile ? 2 : 1 });
    await page.goto(BASE + "?mode=view&peers=5", { waitUntil: "load" });
    await page.waitForFunction(() => window.__view && window.__view.ready, { timeout: 90000 });
    await sleep(1500);
    const W = vp.width, Hh = vp.height;
    const shot = async (name) => { await page.screenshot({ path: path.join(SHOTS, "arenaH-" + name + "-" + W + "x" + Hh + ".png") }); };
    const luma = async () => page.evaluate(() => {
      const c = document.querySelector("canvas"), g = c.getContext("webgl2") || c.getContext("webgl");
      const w = g.drawingBufferWidth, h = g.drawingBufferHeight, px = new Uint8Array(4 * 64);
      let s = 0, s2 = 0, n = 0;
      for (let i = 0; i < 64; i++) { g.readPixels(Math.floor(((i % 8) + 0.5) / 8 * w), Math.floor((Math.floor(i / 8) + 0.5) / 8 * h), 1, 1, g.RGBA, g.UNSIGNED_BYTE, px.subarray(i * 4, i * 4 + 4)); }
      for (let i = 0; i < 64; i++) { const l = (0.2126 * px[i * 4] + 0.7152 * px[i * 4 + 1] + 0.0722 * px[i * 4 + 2]) / 255; s += l; s2 += l * l; n++; }
      const m = s / n; return { mean: m, std: Math.sqrt(Math.max(0, s2 / n - m * m)) };
    });
    // the layout heights
    const H = await page.evaluate(() => {
      const v = window.__view, L = v.layout(), p = L.pads[0];
      return {
        pool: v.heightAt(2, 2), poolW: v.waterAt(2, 2), inPool: v.inPool(2, 2), out: v.waterAt(20, 0) === -Infinity,
        pad: v.heightAt(p.x, p.z), padEdge: v.heightAt(p.x + 2.9, p.z),
        step1: v.heightAt(0, 30 - 3.8), step2: v.heightAt(0, 30 - 3.0), step3: v.heightAt(0, 30 - 2.0), seat: v.heightAt(0, 30.5),
        field: v.heightAt(-20, 5),
      };
    });
    log("  heights " + JSON.stringify(H));
    if (vp.tag === "desktop") {
      check(H.inPool && H.poolW === -0.2 && H.pool < H.poolW - 0.1 && H.out === true, "pool: sunk cushions under shallow water at the centre");
      check(H.pad > 0.5 && H.pad < 0.6 && H.padEdge > 0.05, "pads: a raised round cushion (0.55 m) you can walk onto");
      check(Math.abs(H.step1 - 0.4) < 0.02 && Math.abs(H.step2 - 0.8) < 0.02 && Math.abs(H.step3 - 1.2) < 0.02, "throne: three 0.4 m steps (walkable: maxStep 0.45)");
      check(H.seat > 1.55 && H.seat < 1.7, "throne: the seat can be stood on");
      check(H.field > -0.5 && H.field < 0.1, "cushions everywhere else");
    }
    for (const name of ["spawn", "centre", "throne", "training", "fence", "peers", "top"]) {
      await page.evaluate((n) => window.__view.shot(n), name);
      await sleep(700);
      const st = await page.evaluate(() => window.__view.stats());
      const L = await luma();
      log("  [" + name + "] calls " + st.calls + " tris " + st.tris + " | world " + st.world.calls + "/" + st.world.tris + " (dummies " + st.world.dummyCalls + "/" + st.world.dummyTris + ") | remote " + JSON.stringify(st.remote) + " | luma " + L.mean.toFixed(2) + "/" + L.std.toFixed(3) + " | tags " + st.tags);
      check(L.mean > 0.15 && L.std > 0.01, name + " (" + vp.tag + "): the screen is not black / blank");
      check(st.calls <= 110 && st.tris <= 225000, name + " (" + vp.tag + "): 5 peers budget <= 110 calls / 225k tris (" + st.calls + " / " + st.tris + ")");
      if (name === "spawn" && vp.tag === "desktop") check(st.world.calls <= 14 && st.world.tris <= 35000, "fixed world <= 14 calls / 35k tris (" + st.world.calls + " / " + st.world.tris + ")");
      if (name === "peers") check(st.remote.bodies >= (vp.mobile ? 2 : 3) && st.tags >= 3, "peers: full bodies + name tags in view (" + st.remote.bodies + " bodies, " + st.tags + " tags)");
      await shot(name);
    }
    // the wig in flight
    await page.evaluate(() => { window.__view.shot("spawn"); return window.__view.wigThrow(); });
    await sleep(380);
    await shot("wig");
    // 19 fake peers: 5 bodies + 14 crowd, the budget still holds
    await page.evaluate(() => window.__view.setPeers(19));
    await page.evaluate(() => window.__view.shot("peers"));
    await sleep(1600);
    const s19 = await page.evaluate(() => window.__view.stats());
    log("  [crowd19] calls " + s19.calls + " tris " + s19.tris + " | remote " + JSON.stringify(s19.remote));
    check(s19.calls <= 115 && s19.tris <= 235000, "19 fake peers (" + vp.tag + "): <= 115 calls / 235k tris (" + s19.calls + " / " + s19.tris + ")");
    check(s19.remote.bodies >= (vp.mobile ? 2 : 5) && s19.remote.bodies <= 5 && s19.remote.bodies + s19.remote.crowd >= 15, "19 fake peers: 5 full bodies + the crowd (" + s19.remote.bodies + " + " + s19.remote.crowd + ")");
    await shot("crowd19");
    await page.evaluate(() => window.__view.shot("top"));
    await sleep(500);
    await shot("crowd19top");
  });

  srv.close();
  if (errors.length) { log("ERRORS:"); for (const e of errors.slice(0, 20)) log("  " + e); }
  check(errors.length === 0, "no page errors, no console errors, no outside requests");
  log(fails.length ? "FAILED: " + fails.length : "ALL PASSED");
  process.exit(fails.length ? 1 : 0);
})();

// ======================================================================================================================
// Stage 2: THE ARENA in the real game (ARENA.md A14.3, GAMEPLAY row). One headless browser, two contexts:
//   A = desktop 1280x720 (mouse + keyboard), B = phone 390x844 (touch). The relay is tools/arena-relay-local.cjs
//   (in-process: the deployed protocol), the kv map an in-memory store behind a MOCK /platyfy-online.js.
//   Nothing leaves 127.0.0.1 (every other request is refused and counted as an error).
// ======================================================================================================================
async function runGame() {
  // --live: the same game test through the LIVE relay (wss://relay.platyfy.com: ONE Durable Object shared with all of
  //   OofWorld, A8.6), short and small: a throwaway probe room, no names (players show as "Platypus XXXX"), the map in
  //   the local mock kv (nothing persisted online), only the net / combat / wig / boss / chat sections by default.
  const LIVE = process.argv.includes("--live");
  const { startRelay } = require("./arena-relay-local.cjs");
  const relay = LIVE ? { url: "", close: async () => {} } : await startRelay({ port: 0 });
  const kv = new Map(); const kvStat = { gets: 0, puts: 0 };
  const MOCK = [
    "export async function ping() { return { ok: true }; }",
    "export function getId() { return ''; }",
    "export function isClaimed() { return false; }",
    "export function getName() { return ''; }",
    "export function setName() {}",
    "export async function claimName(n) { return { ok: true, name: n }; }",
    "export async function submitScore(b, v) { return { ok: true, rank: 1, best: v }; }",
    "export async function getTop() { return { ok: true, rows: [] }; }",
    "export async function flush() {}",
    "export async function kvGet(sub) { try { const r = await fetch('/__kv/' + encodeURIComponent(sub)); return await r.json(); } catch (e) { return { ok: false, reason: 'network' }; } }",
    "export async function kvPut(sub, v) { try { const r = await fetch('/__kv/' + encodeURIComponent(sub), { method: 'POST', body: JSON.stringify(v) }); return await r.json(); } catch (e) { return { ok: false, reason: 'network' }; } }",
    "export function kvBeacon() { return false; }",
  ].join("\n");
  const srv = await new Promise((resolve) => {
    const s = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split("?")[0]);
      if (p.startsWith("/__kv/")) {
        const sub = p.slice(6);
        if (req.method === "GET") { kvStat.gets++; setTimeout(() => { res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify({ ok: true, data: kv.has(sub) ? JSON.parse(kv.get(sub)) : null })); }, 20); return; }
        let body = ""; req.on("data", (c) => { body += c; });
        req.on("end", () => { kvStat.puts++; setTimeout(() => { if (body.length > 4000) { res.writeHead(200); res.end('{"ok":false,"reason":"big"}'); return; } kv.set(sub, body); res.writeHead(200, { "Content-Type": "application/json" }); res.end('{"ok":true}'); }, 20); });
        return;
      }
      if (p === "/platyfy-online.js") { res.writeHead(200, { "Content-Type": "text/javascript", "Cache-Control": "no-store" }); res.end(MOCK); return; }
      if (p === "/favicon.ico") { res.writeHead(204); res.end(); return; }
      if (p.endsWith("/")) p += "index.html";
      const file = path.join(SITE, p);
      if (!file.startsWith(SITE)) { res.writeHead(403); res.end(); return; }
      fs.readFile(file, (err, buf) => {
        if (err) { res.writeHead(404); res.end("nf"); return; }
        res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-store" });
        res.end(buf);
      });
    });
    s.listen(0, "127.0.0.1", () => resolve(s));
  });
  fs.mkdirSync(SHOTS, { recursive: true });
  const PFX = process.argv.includes("--live") ? "arenaL-" : "arenaG-";
  for (const f of fs.readdirSync(SHOTS)) if (f.startsWith(PFX)) fs.unlinkSync(path.join(SHOTS, f));
  const rnd = (n) => { let x = ""; while (x.length < n) x += Math.random().toString(36).slice(2); return x.slice(0, n); };
  const ROOM = "probe-" + rnd(6), NS = "arenat-" + rnd(6);
  const BASE = "http://127.0.0.1:" + srv.address().port + "/platypus/";
  const URLQ = BASE + "index.html?" + (LIVE ? "" : "relay=" + encodeURIComponent(relay.url) + "&") + "arenaRoom=" + ROOM + "&arenaMap=" + NS;
  log("GAME  relay " + (LIVE ? "LIVE wss://relay.platyfy.com" : relay.url) + "  room " + ROOM + "  map " + NS);
  const runG = (n) => (ONLY ? ONLY.split(",").includes(n) : !LIVE || ["combat", "wig", "boss", "chat"].includes(n));
  const browser = await puppeteer.launch({ headless: true, defaultViewport: { width: 1280, height: 720 },
    args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required", "--mute-audio"] });
  const wd = setTimeout(async () => { log("WATCHDOG (15 min)"); try { await browser.close(); } catch (_) { /* gone */ } process.exit(2); }, 900000);
  const until = async (pg, fn, ms, arg, step) => { const end = Date.now() + ms; for (;;) { let v = null; try { v = await pg.evaluate(fn, arg); } catch (e) { v = null; } if (v) return v; if (Date.now() > end) return v; await sleep(step || 80); } };
  const E = (pg, fn, ...a) => pg.evaluate(fn, ...a);
  const st = (pg) => E(pg, () => window.__platy.arena.state());
  const shotG = async (pg, name) => { try { await pg.screenshot({ path: path.join(SHOTS, PFX + name + ".png") }); } catch (e) { /* closed */ } };
  const ready = (page) => page.waitForFunction(() => window.__platy && window.__platy.state().mode === "menu" && document.getElementById("levelBtn") && !document.getElementById("levelBtn").disabled, { timeout: 60000 });
  async function device(tag, vp) {
    const bctx = browser.createBrowserContext ? await browser.createBrowserContext() : await browser.createIncognitoBrowserContext();
    const page = await bctx.newPage();
    if (vp) await page.setViewport(vp);
    await page.setRequestInterception(true);
    page.on("request", (r) => {
      const u = r.url();
      if (u.startsWith("http://127.0.0.1") || u.startsWith("ws://127.0.0.1") || u.startsWith("data:") || u.startsWith("blob:")) { r.continue(); return; }
      // the game's own leaderboard fetch (main.js, not the arena): refused offline, as on a plane
      if (u.startsWith("https://relay.platyfy.com/api/platypus/top")) { r.abort("internetdisconnected"); return; }
      errors.push(tag + " OUTSIDE REQUEST: " + u); r.abort("internetdisconnected");
    });
    page.on("pageerror", (e) => errors.push(tag + " pageerror: " + (e.stack || e.message || e)));
    page.on("console", (m) => { const t = m.text(); if (m.type() === "error" && !/Failed to load resource|ERR_INTERNET_DISCONNECTED|net::|WebSocket connection to 'ws:\/\/127\.0\.0\.1:1\//.test(t)) errors.push(tag + " console: " + t.slice(0, 300)); });
    await page.goto(URLQ, { waitUntil: "load" });
    await ready(page);
    // every level beaten (all abilities, every item)
    await E(page, () => { const P = window.__platy.progress; for (let i = 1; i <= 17; i++) P.beat(i); window.__platy.unlockAll(); });
    return { tag, page, bctx };
  }
  const enterArena = async (D) => {
    await E(D.page, (o) => window.__platy.startArena(o), LIVE ? { room: ROOM, mapNs: NS } : { room: ROOM, mapNs: NS, relay: relay.url });
    await until(D.page, () => window.__platy.arena && window.__platy.state().mode === "level", 20000);
  };
  let A = null, B = null, pidA = "", pidB = "";
  const liveSent = {};
  try {
    A = await device("A", { width: 1280, height: 720 });
    B = await device("B", { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    const eqA = await E(A.page, () => { const I = window.__platy.inv; return [I.equip("held", "wig"), I.equip("hat", "beach"), I.equip("shirt", "dj")]; });
    const eqB = await E(B.page, () => { const I = window.__platy.inv; return [I.equip("hat", "tophat"), I.setText("HELLO FROM B", 3).ok, I.equip("shirt", "custom"), I.equip("held", "wig")]; });
    log("  equips A " + JSON.stringify(eqA) + " B " + JSON.stringify(eqB));

    // ---------------------------------------------------------------- connect, see each other with their looks
    log("NET");
    await enterArena(A); await enterArena(B);
    const tJoin = Date.now();
    check(!!(await until(A.page, () => window.__platy.arena.state().status === "online", 15000)) && !!(await until(B.page, () => window.__platy.arena.state().status === "online", 15000)), "both pages are online in the arena (local relay)");
    await shotG(B.page, "B-titlecard-390x844");
    for (const D of [A, B]) await E(D.page, () => window.__platy.skipTo("play"));
    pidA = (await st(A.page)).pid; pidB = (await st(B.page)).pid;
    check(!!(await until(A.page, (p) => window.__platy.arena.state().peers.some((q) => q.pid === p && q.live && q.look), 6000, pidB)) && !!(await until(B.page, (p) => window.__platy.arena.state().peers.some((q) => q.pid === p && q.live && q.look), 6000, pidA)), "each page sees the other (live, with a look)");
    const sA = await st(A.page), sB = await st(B.page);
    const lookB = (sA.peers.find((q) => q.pid === pidB) || {}).look || {}, lookA = (sB.peers.find((q) => q.pid === pidA) || {}).look || {};
    check(lookA.held === "wig" && lookA.hat === "beach" && lookA.shirt === "dj", "B sees A's outfit (wig, beach hat, DJ shirt): " + JSON.stringify(lookA));
    check(lookB.hat === "tophat" && lookB.shirt === "custom" && lookB.tx === "HELLO FROM B", "A sees B's outfit (top hat, custom shirt text): " + JSON.stringify(lookB));
    check(sA.room === ROOM && sB.room === ROOM, "both are in the probe room");
    check(!sA.card && !sB.card, "no card is up once online (" + sA.card + "/" + sB.card + ")");
    await E(B.page, () => window.__platy.tp(3, -14, Math.PI));
    await E(A.page, () => { window.__platy.tp(3, -10.5, Math.PI); window.__platy.look(0, 0.35, 4.2); });
    await E(B.page, () => window.__platy.look(Math.PI, 0.35, 4.2));
    await sleep(1800);
    await shotG(A.page, "A-meet-1280x720"); await shotG(B.page, "B-meet-390x844");
    const visA = await E(A.page, () => window.__platy.arena.visible()), visB = await E(B.page, () => window.__platy.arena.visible());
    check(visA && visA.glStd > 0.02 && visA.cover < 0.5 && visB && visB.glStd > 0.02 && visB.cover < 0.5, "visible(): neither page is black (" + JSON.stringify(visA) + " / " + JSON.stringify(visB) + ")");
    const rA = (await st(A.page)).render;
    check(rA.calls <= 110 && rA.tris <= 225000, "A with 1 remote player: " + rA.calls + " calls / " + rA.tris + " tris");
    for (const D of [A, B]) await E(D.page, () => { const u = window.__platy.aui, j = u.jumpscare; window.__scares = 0; if (!u.__wrapped) { u.__wrapped = true; u.jumpscare = function (k, n) { window.__scares++; return j.call(u, k, n); }; } });
    const place = async () => { await E(B.page, () => window.__platy.tp(6, -6, 0)); await E(A.page, () => window.__platy.tp(6, -7.1, 0)); await sleep(1100); };
    const hpB = async () => (await st(B.page)).hp;
    // a buildable spot: >= 7 m from every spawn pad, off the throne and the pool, near (x0, z0)
    const freeSpot = (pg, x0, z0) => E(pg, (o) => { const w = window.__platy.arena.world; let best = null;
      for (let r = 0; r < 20 && !best; r += 1) for (let a = 0; a < 16 && !best; a++) { const x = Math.round(o[0] + Math.sin(a * 0.39) * r), z = Math.round(o[1] + Math.cos(a * 0.39) * r);
        if (w.padAt(x, z, 7) >= 0 || w.inPool(x, z) || Math.hypot(x - w.throne.x, z - w.throne.z) < 9 || Math.hypot(x, z) > 34) continue; best = { x, z }; }
      return best; }, [x0, z0]);
    // become the boss the fair way: the net only lets a score rise ~20 per state (anti-cheat), so step past the others
    //   (a clear lead over the other page's REAL total, so the two clocks ticking side by side never swap the crown back)
    const makeBoss = async (D, other) => {
      const end = Date.now() + 60000;
      const theirs = other ? (await st(other.page)).score : 0;
      await E(D.page, (n) => window.__platy.arena.setSeconds(Math.max(window.__platy.arena.state().score, n)), theirs + 60);
      while (Date.now() < end) {
        const s = await st(D.page);
        if (s.boss && s.boss.me && (!other || (await until(other.page, (p) => { const q = window.__platy.arena.state(); return q.boss && q.boss.pid === p; }, 300, s.pid)))) {
          // and the lead is real on the wire (the net lets a total rise ~20 per state)
          const seen = other ? ((await st(other.page)).peers.find((q) => q.pid === s.pid) || {}).score | 0 : 0;
          if (!other || seen >= theirs + 30) return true;
        }
        await E(D.page, () => window.__platy.arena.netObj && window.__platy.arena.netObj.dirty());
        await sleep(700);
      }
      return false;
    };

    // ---------------------------------------------------------------- combat: victim-confirmed
    if (runG("combat")) {
      log("COMBAT");
      await place();
      const max = (await st(B.page)).max;
      log("  B max halves " + max);
      const hpA0 = (await st(A.page)).hp;
      const okS = await E(A.page, (p) => window.__platy.arena.attack("sting", p), pidB);
      check(okS && !!(await until(B.page, (m) => window.__platy.arena.state().hp < m, 3000, max)), "a sting from A lowers B's hearts (B's own client decided): " + (await hpB()) + "/" + max);
      check((await st(A.page)).hp === hpA0, "A's hearts do not change from A's own attack");
      check(!!(await until(A.page, (a) => { const q = window.__platy.arena.state().peers.find((x) => x.pid === a[0]); return q && q.hp < a[1]; }, 3000, [pidB, max])), "A sees B's hearts drop (from B's state)");
      let h = await hpB(); await sleep(900);
      await E(A.page, () => window.__platy.arena.attack("slap"));
      check(!!(await until(B.page, (x) => window.__platy.arena.state().hp < x, 3000, h)), "tail slap hits B");
      await place(); h = await hpB(); await sleep(400);
      await E(A.page, (p) => window.__platy.arena.attack("blaster", p), pidB);
      check(!!(await until(B.page, (x) => window.__platy.arena.state().hp < x, 3000, h)), "foam blaster hits B");
      await place(); h = await hpB(); await sleep(400);
      const okScr = await E(A.page, () => window.__platy.arena.attack("scream"));
      check(!!(await until(B.page, (x) => window.__platy.arena.state().hp < x, 3000, h)), "scream hits a grounded B (perform " + okScr + ", B " + JSON.stringify((await st(B.page)).combat.statuses) + ")");
      // scream dodge: B in the air
      await sleep(1200); await place(); h = await hpB();
      await E(B.page, () => { const P = window.__platy.player; P.grounded = false; P.vy = 9; });
      await sleep(120);
      await E(A.page, () => window.__platy.arena.attack("scream"));
      await sleep(1500);
      check((await hpB()) === h, "a jumping B dodges the scream (" + h + " -> " + (await hpB()) + ")");
      // safe pad
      const pad = await E(B.page, () => { const w = window.__platy.arena.world.spawnPads[0]; return { x: w.x, z: w.z }; });
      await E(B.page, (p) => window.__platy.tp(p.x, p.z, 0), pad); await E(A.page, (p) => window.__platy.tp(p.x, p.z - 3.6, 0), pad);
      await sleep(1300); h = await hpB();
      await E(A.page, (p) => window.__platy.arena.attack("blaster", p), pidB);
      await sleep(1500);
      check((await hpB()) === h, "a player on a blue SAFE pad takes no damage (" + h + " -> " + (await hpB()) + ")");
      await E(B.page, () => window.__platy.tp(6, -3, 0)); await E(A.page, () => window.__platy.tp(6, -7, 0)); await sleep(1400);
      const okPot = await E(A.page, (p) => window.__platy.arena.attack("potion", p), pidB);
      log("  potion perform " + okPot);
      log("  A after potion: " + JSON.stringify(await E(A.page, () => { const a = window.__platy.arena, c = a.combat, P = window.__platy.player; return { can: c.canAttack(true), en: P.enabled, ko: c.ko, st: c.statuses(), pad: a.world.padAt(P.x, P.z), x: P.x, z: P.z, step: a.state().step, card: a.state().card, panel: a.state().panel, build: a.state().build.open, ab: window.__platy.ctx.abilities && window.__platy.ctx.abilities.potion ? window.__platy.ctx.abilities.potion.count : null }; })));
      check(!!(await until(B.page, () => window.__platy.arena.state().combat.statuses.plush > 0, 3500)), "plush potion turns B into a plush toy");
      await sleep(3200);
      await place();
      let ko = false;
      for (let i = 0; i < 40 && !ko; i++) {
        await E(A.page, (a) => window.__platy.arena.attack(a[0] % 2 ? "blaster" : "sting", a[1]), [i, pidB]);
        await sleep(380);
        ko = (await st(B.page)).ko;
        if (!ko && i % 8 === 7) await place();
      }
      check(ko, "B is knocked out (KO poof) when its hearts run out");
      await sleep(700);
      await shotG(A.page, "A-ko-1280x720");
      const aliveAgain = await until(B.page, () => { const s = window.__platy.arena.state(); return !s.ko && s.hp === s.max; }, 5000);
      const onPad = await E(B.page, () => { const s = window.__platy.arena.state(); return window.__platy.arena.world.padAt(s.x, s.z) >= 0; });
      check(!!aliveAgain && onPad, "B pops back on a spawn pad with full hearts");
      check(!!(await until(A.page, () => /bonk/i.test(document.getElementById("aFeed").innerText), 2000)), "the kill feed shows the bonk on A");
      check(((await st(A.page)).combat.bonks[pidA] | 0) >= 1, "A's bonk is counted (session only)");
    }

    // ---------------------------------------------------------------- the boomerang wig
    if (runG("wig")) {
      log("WIG");
      await sleep(2200);
      await E(A.page, () => window.__platy.tp(0, -12, 0)); await E(B.page, () => window.__platy.tp(0, -7, Math.PI));
      await sleep(1200);
      const h = await hpB();
      check(!!(await E(A.page, () => window.__platy.arena.wigThrow(0, 1))), "A throws the wig");
      await sleep(250);
      await shotG(A.page, "A-wig-flying-1280x720");
      check(!!(await until(B.page, (x) => window.__platy.arena.state().hp < x, 3000, h)), "the wig hits B on its way (B's own simulation)");
      await sleep(3200);
      await E(A.page, () => window.__platy.tp(0, -12, 0)); await E(B.page, () => window.__platy.tp(0.6, -5, Math.PI));
      await sleep(2900);
      await E(A.page, () => window.__platy.arena.wigThrow(0.05, 1));
      const caught = await until(B.page, () => { const a = window.__platy.arena; if (a.wig.catchableNow) { a.wigCatch(); return true; } return false; }, 2500, null, 20);
      check(!!caught, "B gets the CATCH! chance and takes it");
      check(!!(await until(A.page, (p) => { const w = window.__platy.arena.state().wig; return w && w.by === p; }, 3000, pidB)), "A's state says B has A's wig (the owner judged)");
      await sleep(400);
      await shotG(B.page, "B-caught-wig-390x844");
      const wigTxt = await E(A.page, () => document.getElementById("aWigTx").innerText);
      log("  A wig text: " + wigTxt);
      check(!!(await until(B.page, () => window.__platy.arena.wig.holding, 2000)), "B holds the caught wig");
      await sleep(4000);
      check(!!(await until(A.page, (p) => { const w = window.__platy.arena.state().wig; return w && w.by === p; }, 500, pidB)), "the wig is NOT taken back while B is still online (lastHeard units fix)");
      await place();
      for (let i = 0; i < 40; i++) { await E(A.page, (p) => window.__platy.arena.attack("blaster", p), pidB); await sleep(380); if ((await st(B.page)).ko) break; }
      check(!!(await until(A.page, () => { const w = window.__platy.arena.state().wig; return !w || !w.by; }, 4000)), "B is bonked -> the wig goes back to A");
      await sleep(3500);
    }

    // ---------------------------------------------------------------- the boss
    if (runG("boss")) {
      log("BOSS");
      await E(B.page, () => window.__platy.arena.setSeconds(400));
      check(!!(await until(B.page, (p) => { const s = window.__platy.arena.state(); return s.boss && s.boss.pid === p; }, 15000, pidB)) && !!(await until(A.page, (p) => { const s = window.__platy.arena.state(); return s.boss && s.boss.pid === p; }, 5000, pidB)), "both agree: B (more arena seconds) is the boss");
      check(await makeBoss(A, B), "A passes B: the crown moves to A on both pages");
      const pill = await E(A.page, () => document.getElementById("aPill").innerText);
      log("  pill: " + pill);
      await sleep(600);
      await shotG(B.page, "B-boss-is-A-390x844");
    }

    // ---------------------------------------------------------------- permissions
    if (runG("perm")) {
      log("PERMS");
      const bossA = (await st(A.page)).boss;
      void bossA; check(await makeBoss(A, B), "A is the boss (a clear lead)");
      check(!(await st(B.page)).perms.fly, "B cannot fly before the boss allows it");
      check(!(await E(B.page, () => window.__platy.arena.fly(true))), "B's fly attempt is refused");
      await E(A.page, (p) => { window.__platy.arena.grant(p, "fly", true); window.__platy.arena.grant(p, "build", true); }, pidB);
      check(!!(await until(B.page, () => { const s = window.__platy.arena.state(); return s.perms.fly && s.perms.build; }, 5000)), "B got fly + build from the boss");
      check(!!(await E(B.page, () => !document.getElementById("aFlyB").hidden && !document.getElementById("aBuildB").hidden)), "B's fly and build buttons appear");
      await E(B.page, () => window.__platy.arena.fly(true));
      await sleep(1500);
      check((await st(B.page)).flying, "B flies");
      check(!!(await until(A.page, (p) => { const q = window.__platy.arena.state().peers.find((x) => x.pid === p); return q && q.flying; }, 4000, pidB)), "A sees B flying");
      await shotG(B.page, "B-flying-390x844");
      await E(A.page, (p) => window.__platy.arena.grant(p, "fly", false), pidB);
      check(!!(await until(B.page, () => !window.__platy.arena.state().flying, 4000)), "the boss takes flying back: B glides down");
      await sleep(1500);
      const c0 = (await st(A.page)).map.count;
      const fs1 = await freeSpot(B.page, 12, -20);
      await E(B.page, (f) => window.__platy.tp(f.x, f.z - 3, 0), fs1); await sleep(500);
      const idB = await E(B.page, (f) => window.__platy.arena.place(10, f.x, f.z, 0), fs1);
      check(!!idB, "B (permitted) places a block (" + JSON.stringify(await E(B.page, () => window.__platy.arena.lastPlace || null)) + ")");
      check(!!(await until(A.page, (c) => window.__platy.arena.state().map.count === c + 1, 4000, c0)), "the block reaches A live");
      await E(A.page, (p) => window.__platy.arena.grant(p, "build", false), pidB);
      check(!!(await until(B.page, () => !window.__platy.arena.state().perms.build, 4000)), "the boss takes building back");
      check(!(await E(B.page, (f) => window.__platy.arena.place(10, f.x + 2, f.z, 0), fs1)), "B can no longer build");
    }

    // ---------------------------------------------------------------- chat, mute, block
    if (runG("chat")) {
      log("CHAT");
      const ra = await E(A.page, () => window.__platy.arena.say("hello B nice hat"));
      check(ra && ra.ok, "A says a line (" + JSON.stringify(ra) + ")");
      check(!!(await until(B.page, () => document.getElementById("aLog").innerText.includes("hello B nice hat"), 3000)), "B sees A's line in the chat log");
      const rb = await E(B.page, () => window.__platy.arena.say("hi A"));
      check(rb && rb.ok && !!(await until(A.page, () => document.getElementById("aLog").innerText.includes("hi A"), 3000)), "B -> A works too");
      await sleep(300);
      await shotG(A.page, "A-chat-1280x720");
      await sleep(5400);
      const bad = await E(A.page, () => window.__platy.arena.say("call me 555 123 4567"));
      check(bad && bad.ok === false, "a phone number is never sent (" + JSON.stringify(bad) + ")");
      await E(B.page, (p) => { window.__platy.progress.cos.mute(p, true); window.__platy.arena.netObj.refreshFlags(); }, pidA);
      await sleep(5400);
      await E(A.page, () => window.__platy.arena.say("can you hear me"));
      await sleep(1500);
      check(!(await E(B.page, () => document.getElementById("aLog").innerText.includes("can you hear me"))), "muted: B does not see A's line");
      await E(B.page, (p) => { window.__platy.progress.cos.mute(p, false); window.__platy.progress.cos.block(p, true); window.__platy.arena.netObj.refreshFlags(); }, pidA);
      await sleep(5400);
      await E(A.page, () => window.__platy.arena.say("blocked line"));
      await sleep(1500);
      check(!(await E(B.page, () => document.getElementById("aLog").innerText.includes("blocked line"))), "blocked: B does not see A's line");
      await E(B.page, (p) => { window.__platy.progress.cos.block(p, false); window.__platy.arena.netObj.refreshFlags(); }, pidA);
      await E(B.page, () => document.getElementById("aChatB").click());
      await sleep(600);
      await shotG(B.page, "B-chat-sheet-390x844");
      check(await E(B.page, () => window.__platy.aui.state().chatOpen), "the touch chat sheet opens on the phone");
      check(!!(await until(A.page, (p) => { for (const x of window.__platy.arena.netObj.peers.values()) if (x.pid === p) return x.typing; return false; }, 3000, pidB)), "A sees B typing");
      await E(B.page, () => document.getElementById("aChatX").click());
    }

    // ---------------------------------------------------------------- jumpscares
    if (runG("scare")) {
      log("SCARE");
      const bossA = (await st(A.page)).boss;
      void bossA; check(await makeBoss(A, B), "A is the boss (a clear lead)");
      if (Date.now() - tJoin < 55000) {
        const r0 = await E(A.page, (p) => window.__platy.arena.jumpscare([p], 0), pidB);
        await sleep(1500);
        check(r0 && r0.ok && (await E(B.page, () => window.__scares)) === 0, "a scare in B's first 60 s in the room is never shown (" + JSON.stringify(r0) + ")");
        const w = await E(A.page, () => window.__platy.arena.netObj.scareWait());
        log("  waiting for B's first minute and the boss cooldown (" + w + " s)…");
        await sleep(Math.max(62000 - (Date.now() - tJoin), w * 1000 + 800));
      }
      await E(B.page, () => window.__platy.arena.setting(1, false));
      const r1 = await E(A.page, (p) => window.__platy.arena.jumpscare([p], 1), pidB);
      await sleep(1500);
      check(r1 && r1.ok && (await E(B.page, () => window.__scares)) === 0, "B turned jumpscares OFF: not shown (" + JSON.stringify(r1) + ")");
      await E(B.page, () => window.__platy.arena.setting(1, true));
      const w2 = await E(A.page, () => window.__platy.arena.netObj.scareWait());
      log("  waiting for the boss cooldown (" + w2 + " s)…");
      await sleep(w2 * 1000 + 800);
      const r2 = await E(A.page, (p) => window.__platy.arena.jumpscare([p], 3), pidB);
      check(r2 && r2.ok, "the boss scares again after the cooldown");
      check(!!(await until(B.page, () => window.__scares === 1, 3000)), "B (setting ON, > 60 s in the room) sees the jumpscare");
      await sleep(250);
      await shotG(B.page, "B-jumpscare-390x844");
      await sleep(3000);
    }

    // ---------------------------------------------------------------- reconnect
    if (runG("reconnect")) {
      log("RECONNECT");
      const s0 = await st(B.page);
      await E(B.page, () => window.__platy.arena.dropSocket());
      const lost = await until(B.page, () => window.__platy.arena.state().status === "reconnecting", 4000, null, 30);
      check(!!lost, "B: dropped socket -> reconnecting");
      await shotG(B.page, "B-reconnecting-390x844");
      check(!!(await until(B.page, () => window.__platy.arena.state().status === "online", 15000)), "B is back online");
      const s2 = await st(B.page);
      check(s2.pid === s0.pid && s2.myId !== s0.myId, "same pid, new relay id");
      check(!!(await until(A.page, (p) => window.__platy.arena.state().peers.some((q) => q.pid === p && q.live), 8000, s0.pid)), "A sees B again");
      check(!(await st(B.page)).card, "no failure card after a good reconnect");
    }

    // ---------------------------------------------------------------- build mode: mouse (A) and touch (B)
    if (runG("build")) {
      log("BUILD");
      const bossA = (await st(A.page)).boss;
      void bossA; check(await makeBoss(A, B), "A is the boss (a clear lead)");
      const fa = await freeSpot(A.page, 16, -14);
      await E(A.page, (f) => { window.__platy.tp(f.x, f.z, 0); window.__platy.look(Math.PI, 0.5, 6); }, fa);
      await sleep(600);
      await A.page.keyboard.press("KeyB");
      check(!!(await until(A.page, () => window.__platy.arena.state().build.open && window.__platy.aui.state().build, 3000)), "the B key opens build mode + the palette (boss)");
      await sleep(900);
      const seq0 = await E(A.page, () => window.__platy.arena.combat.seq);
      const c0 = (await st(A.page)).map.count;
      await A.page.mouse.move(560, 430); await sleep(250); await A.page.mouse.move(565, 432); await sleep(500);
      const bs = (await st(A.page)).build;
      check(bs.ghost && bs.ghost.mode === "mouse", "the ghost follows the mouse (" + JSON.stringify(bs.ghost) + ")");
      await shotG(A.page, "A-build-mouse-1280x720");
      log("  under the click: " + JSON.stringify(await E(A.page, () => { const e = document.elementFromPoint(565, 432); return e ? e.tagName + "#" + e.id + "." + e.className : null; })) + " shot " + JSON.stringify(await E(A.page, () => [window.__platy.arena.combat.seq, window.__platy.arena.combat.shot])));
      await A.page.mouse.click(565, 432); await sleep(800);
      log("  after: " + JSON.stringify(await E(A.page, () => [window.__platy.arena.combat.seq, window.__platy.arena.combat.shot, window.__platy.arena.state().build.open, window.__platy.arena.state().build.reason])));
      const c1 = (await st(A.page)).map.count;
      check(c1 === c0 + 1, "a left click places the piece (" + c0 + " -> " + c1 + ", ok " + bs.ok + ", " + bs.reason + ")");
      check((await E(A.page, () => window.__platy.arena.combat.seq)) === seq0, "the click did not attack");
      check(!!(await until(B.page, (c) => window.__platy.arena.state().map.count === c, 4000, c1)), "B sees A's new piece live");
      await A.page.keyboard.press("KeyB");
      check(!!(await until(A.page, () => !window.__platy.arena.state().build.open, 2000)), "B closes build mode");
      await E(A.page, (p) => window.__platy.arena.grant(p, "build", true), pidB);
      await until(B.page, () => window.__platy.arena.state().perms.build, 5000);
      const fb = await freeSpot(B.page, -16, -14);
      await E(B.page, (f) => { window.__platy.tp(f.x, f.z, 0); window.__platy.look(Math.PI, 0.5, 6); }, fb);
      await sleep(600);
      await E(B.page, () => document.getElementById("aBuildB").click());
      check(!!(await until(B.page, () => window.__platy.arena.state().build.open, 3000)), "the build button opens build mode on the phone");
      await sleep(1000);
      await shotG(B.page, "B-build-palette-390x844");
      const gb0 = (await st(B.page)).build.ghost;
      await B.page.touchscreen.tap(230, 420); await sleep(600);
      const gb1 = (await st(B.page)).build.ghost;
      check(gb1.mode === "touch" && (gb1.x !== gb0.x || gb1.z !== gb0.z), "a tap on the ground moves the ghost there (" + JSON.stringify(gb0) + " -> " + JSON.stringify(gb1) + ")");
      const cb0 = (await st(B.page)).map.count;
      const okB = (await st(B.page)).build;
      const pl = await E(B.page, () => { const cands = Array.from(document.querySelectorAll('#aPal [data-a="place"], #aPalSide [data-a="place"]')); for (const b of cands) { const r = b.getBoundingClientRect(); if (r.width > 0 && r.height > 0) return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; } return null; });
      if (pl) await B.page.touchscreen.tap(pl.x, pl.y);
      await sleep(800);
      check((await st(B.page)).map.count === cb0 + 1, "the Place button places it on the phone (ok " + okB.ok + " " + okB.reason + ", " + cb0 + " -> " + (await st(B.page)).map.count + ")");
      const p0 = await st(B.page);
      const sheetTop = await E(B.page, () => document.getElementById("aPal").getBoundingClientRect().top);
      const sy = Math.min(700, sheetTop - 40);
      log("  phone build sheet top " + Math.round(sheetTop) + " px; stick at y " + Math.round(sy));
      await B.page.touchscreen.touchStart(70, sy); await sleep(60);
      for (let i = 1; i <= 6; i++) { await B.page.touchscreen.touchMove(70, sy - i * 12); await sleep(60); }
      await sleep(900);
      await B.page.touchscreen.touchEnd();
      const p1 = await st(B.page);
      check(Math.hypot(p1.x - p0.x, p1.z - p0.z) > 0.6, "the move stick still walks in build mode (" + Math.hypot(p1.x - p0.x, p1.z - p0.z).toFixed(2) + " m)");
      await E(B.page, () => { const b = document.querySelector('#aPal [data-a="close"]'); if (b) b.click(); else document.getElementById("aBuildB").click(); });
      await E(A.page, (p) => window.__platy.arena.grant(p, "build", false), pidB);
      await until(B.page, () => !window.__platy.arena.state().perms.build, 4000);
      const cA = (await st(A.page)).map.count;
      await E(B.page, () => { window.__platy.arena.netObj.event({ k: "ed", pc: ["zzzzz", 10, 50, 0, -200, 0, 999999] }); });
      await sleep(2000);
      check((await st(A.page)).map.count === cA, "a forged edit from a player without building is ignored");
    }

    // ---------------------------------------------------------------- no pause when the window loses focus
    if (runG("blur")) {
      log("BLUR");
      const f0 = (await E(A.page, () => window.__platy.state().frames));
      await E(A.page, () => { window.dispatchEvent(new Event("blur")); document.dispatchEvent(new Event("visibilitychange")); });
      await sleep(1000);
      const s1 = await E(A.page, () => window.__platy.state());
      check(s1.frames - f0 > 10 && s1.mode === "level", "the arena keeps running when its window loses focus (" + (s1.frames - f0) + " frames)");
    }

    // ---------------------------------------------------------------- reload: the map persisted in kv
    if (runG("build")) {
      log("PERSIST");
      const cA = (await st(A.page)).map.count;
      await sleep(7000);
      await B.page.reload({ waitUntil: "load" });
      await ready(B.page);
      await enterArena(B);
      await until(B.page, () => window.__platy.arena.state().status === "online", 15000);
      await E(B.page, () => window.__platy.skipTo("play"));
      check(!!(await until(B.page, (c) => window.__platy.arena.state().map.count === c, 12000, cA)), "after a reload B loads the same map from kv (" + cA + " pieces)");
      log("  kv: " + kvStat.gets + " gets, " + kvStat.puts + " puts, " + kv.size + " keys");
    }

    // ---------------------------------------------------------------- B leaves
    for (const D of [A, B]) liveSent[D.tag] = await E(D.page, () => (window.__platy.arena.net() || {}).sent | 0);
    log("LEAVE");
    const tc = Date.now();
    await B.bctx.close(); B = null;
    check(!!(await until(A.page, (p) => !window.__platy.arena.state().peers.some((q) => q.pid === p && q.live), 6000, pidB)), "A sees B leave (" + (Date.now() - tc) + " ms)");

    // ---------------------------------------------------------------- budgets with fake peers + the full map
    if (runG("budget")) {
      log("BUDGET");
      check(await E(A.page, () => typeof window.__platy.arena.fakePeers === "function"), "fakePeers exists on localhost");
      await E(A.page, () => { window.__platy.tp(0, -16, 0); window.__platy.look(Math.PI, 0.5, 5.5); });
      for (const [n, full, maxC, maxT] of [[5, false, 110, 225000], [7, true, 110, 225000], [19, true, 115, 235000]]) {
        await E(A.page, (k) => window.__platy.arena.fakePeers(k), n);
        if (full) await E(A.page, () => window.__platy.arena.fullMap()); else await E(A.page, () => window.__platy.arena.restoreMap());
        await sleep(2200);
        let worst = { calls: 0, tris: 0 };
        for (let i = 0; i < 6; i++) { const r = (await st(A.page)).render; if (r.calls > worst.calls) worst.calls = r.calls; if (r.tris > worst.tris) worst.tris = r.tris; await sleep(250); }
        const s = await st(A.page);
        log("  fakePeers(" + n + ")" + (full ? " + full map" : "") + ": " + worst.calls + " calls / " + worst.tris + " tris | remote " + JSON.stringify(s.parts.remote) + " | pieces " + JSON.stringify(s.parts.pieces) + " | world " + JSON.stringify(s.parts.world) + " | dress " + JSON.stringify(await E(A.page, () => window.__platy.inv.dressStats())));
        check(worst.calls <= maxC && worst.tris <= maxT, "budget fakePeers(" + n + ")" + (full ? " + full map" : "") + ": <= " + maxC + " calls / " + maxT / 1000 + "k tris (" + worst.calls + " / " + worst.tris + ")");
        await shotG(A.page, "A-fake" + n + (full ? "-full" : "") + "-1280x720");
        const vis = await E(A.page, () => window.__platy.arena.visible());
        check(vis && vis.glStd > 0.02 && vis.cover < 0.5, "visible() fakePeers(" + n + ")");
      }
      await E(A.page, () => { window.__platy.arena.fakePeers(0); window.__platy.arena.restoreMap(); });
    }

    // ---------------------------------------------------------------- practice when the relay is down
    if (runG("practice")) {
      log("PRACTICE");
      await E(A.page, () => window.__platy.quit());
      await until(A.page, () => window.__platy.state().mode === "menu", 15000);
      await sleep(1500);
      await E(A.page, (o) => window.__platy.startArena(o), { room: ROOM, mapNs: NS, relay: "ws://127.0.0.1:1/" });
      check(!!(await until(A.page, () => window.__platy.arena.state().card === "offline", 20000)), "relay down: the 'can't be reached' card (" + (await st(A.page)).card + ")");
      await sleep(400);
      await shotG(A.page, "A-offline-card-1280x720");
      await E(A.page, () => { const b = document.querySelector('#aCardB [data-a="practice"]'); if (b) b.click(); else window.__platy.arena.practice(); });
      check(!!(await until(A.page, () => window.__platy.arena.state().step === "practice", 3000)), "Practise alone -> practice mode");
      await E(A.page, () => { window.__platy.tp(0, -26.5, Math.PI); window.__platy.look(Math.PI, 0.35, 4.5); });
      await sleep(900);
      await E(A.page, () => window.__platy.arena.attack("sting"));
      await sleep(600);
      await shotG(A.page, "A-practice-dummies-1280x720");
      const vis = await E(A.page, () => window.__platy.arena.visible());
      check(vis && vis.glStd > 0.02 && vis.cover < 0.5, "visible() in practice");
      check((await st(A.page)).peers.length === 0, "practice: no players at all (owner rule 9)");
      await E(A.page, () => window.__platy.quit());
      check(!!(await until(A.page, () => window.__platy.state().mode === "menu", 15000)), "quit from practice back to the menu");
    }
  } catch (e) {
    check(false, "crashed: " + (e && e.stack ? e.stack.split("\n").slice(0, 4).join(" | ") : e));
  } finally {
    clearTimeout(wd);
    try { await browser.close(); } catch (_) { /* gone */ }
    srv.close();
    try { await relay.close(); } catch (_) { /* gone */ }
  }
  if (errors.length) { log("ERRORS:"); for (const e of errors.slice(0, 25)) log("  " + e); }
  check(errors.length === 0, "no page errors, no console errors, no outside requests");
  if (LIVE) log("  live relay: A sent " + (liveSent.A | 0) + " + B sent " + (liveSent.B | 0) + " frames");
  log(fails.length ? "FAILED: " + fails.length + "\n  - " + fails.join("\n  - ") : "ALL PASSED");
  process.exit(fails.length ? 1 : 0);
}
