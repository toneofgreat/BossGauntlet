// playtest-mg4.cjs - MINIGAME 4 "EVERY BEAST AND GOD" (MINIGAMES.md Part B M4) end to end in a headless browser.
// Serves the repo root like platyfy.com; the relay answers 404 and ../platyfy-online.js is an in-page MOCK (the boards
// are recorded in window.__mockSubs), exactly as tools/playtest-mgengine.cjs does.
//   node tools/playtest-mg4.cjs                 everything
//   node tools/playtest-mg4.cjs --only=hooks    one part: menu, hooks, play, fail, skip, phone
// Parts:
//   menu   M4 locked on a fresh save, unlocked by the debug seam, started FROM THE MENU by clicking its circle
//   hooks  every skipTo hook: objective, marker, no black screen (visible()), draw calls + triangles (< 150 / < 250k),
//          and the open weak-spot moment of every being (the busiest frames)
//   play   a BOT plays the whole minigame through REAL INPUT only (W/A/S/D steering by the state it reads, F held when a
//          weak spot glows, Space to jump Gorbo's rings, R to BURST the Sky King and the parade, Enter to skip the intro):
//          start -> 5 beings -> the parade -> the finale -> the end card -> the menu; then the board submission
//          (platypus-m4, lower is better, the run time in ms), the result card, M5 unlocked. Busiest calls / tris logged.
//   fail   lose every heart -> the being's checkpoint, the meter back to its last full quarter, the clock keeps running,
//          the assist after 3 tries (longer windows)
//   skip   the final cutscene skipped (hold Enter) still ends in the menu with the win recorded (practice: no board)
//   phone  390 x 844 touch: the Fire / Scream buttons, the objective, every hook not black or cut off, a touch zap
// Screenshots: tools/shots/mg4-<hook>-<w>x<h>.png (READ them).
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

const MOCK = `
const W = window;
W.__mockSubs = W.__mockSubs || []; W.__mockBoards = W.__mockBoards || {};
let name = "", claimed = false;
export async function ping() { return { ok: true }; }
export function getId() { return "abcdefabcdef"; }
export function isClaimed() { return claimed; }
export function getName() { return name; }
export function setName(n) { name = n; }
export async function claimName(n) { name = n; claimed = true; return { ok: true, name: n }; }
export async function ensureName() { return { ok: claimed, name }; }
const sorted = (b, low) => (W.__mockBoards[b] || []).slice().sort((x, y) => (low ? x.value - y.value : y.value - x.value));
export async function submitScore(board, value, o) {
  W.__mockSubs.push({ board, value, low: !!o.lowerIsBetter, min: o.min, max: o.max, name: o.name });
  (W.__mockBoards[board] = W.__mockBoards[board] || []).push({ name: o.name || name, value });
  const rows = sorted(board, o.lowerIsBetter);
  return { ok: true, rank: rows.findIndex((r) => r.value === value) + 1, best: value };
}
export async function getTop(board, n, o) {
  const rows = sorted(board, o && o.lowerIsBetter).slice(0, n || 50).map((r, i) => ({ rank: i + 1, name: r.name, value: r.value }));
  return { ok: true, rows };
}
export async function flush() {}
export async function kvGet() { return { ok: false, reason: "notfound" }; }
export async function kvPut() { return { ok: true }; }
export function kvBeacon() { return false; }
export default { ping, getId, isClaimed, getName, claimName, submitScore, getTop, flush, kvGet, kvPut, kvBeacon };
`;

function serve() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split("?")[0]);
      if (p.endsWith("/")) p += "index.html";
      if (p === "/platyfy-online.js") { res.writeHead(200, { "Content-Type": "text/javascript", "Cache-Control": "no-store" }); res.end(MOCK); return; }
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

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  if (!ONLY) for (const f of fs.readdirSync(SHOTS)) if (f.startsWith("mg4-")) fs.unlinkSync(path.join(SHOTS, f));
  const srv = await serve();
  const PORT = srv.address().port, URL0 = "http://127.0.0.1:" + PORT + "/platypus/";
  const browser = await puppeteer.launch({ headless: true, defaultViewport: { width: 1280, height: 720 },
    args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required", "--mute-audio"] });
  const wd = setTimeout(async () => { log("WATCHDOG"); try { await browser.close(); } catch (_) {} process.exit(2); }, 1800000);
  const errors = [];
  let W = 1280, H = 720;
  const shot = async (page, name) => { try { await page.screenshot({ path: path.join(SHOTS, "mg4-" + name + "-" + W + "x" + H + ".png") }); } catch (e) { /* closed */ } };

  async function device(tag, o) {
    o = o || {};
    const bctx = browser.createBrowserContext ? await browser.createBrowserContext() : await browser.createIncognitoBrowserContext();
    const page = await bctx.newPage();
    W = (o.viewport && o.viewport.width) || 1280; H = (o.viewport && o.viewport.height) || 720;
    if (o.viewport) await page.setViewport(o.viewport);
    await page.setRequestInterception(true);
    page.on("request", (r) => {
      const u = r.url();
      if (u.startsWith("https://relay.platyfy.com")) { if (u.includes("/api/platypus/")) r.respond({ status: 404, headers: { "Access-Control-Allow-Origin": "*" }, body: "{}" }); else r.abort("internetdisconnected"); }
      else r.continue();
    });
    page.on("pageerror", (e) => errors.push(tag + " pageerror: " + (e.stack || e.message || e)));
    page.on("error", (e) => errors.push(tag + " PAGE CRASHED: " + (e.message || e)));
    page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|ERR_INTERNET_DISCONNECTED|net::|CORS/.test(m.text())) errors.push(tag + " console: " + m.text()); });
    await page.goto(URL0, { waitUntil: "load" });
    await page.waitForFunction(() => window.__platy && !document.getElementById("levelBtn").disabled, { timeout: 60000 });
    await page.evaluate(() => window.__platy.save.ready());
    await sleep(300);
    return { bctx, page, tag };
  }
  const waitFor = async (page, pred, ms, label, arg) => {
    const t0 = Date.now();
    for (;;) {
      let v = null;
      try { v = await page.evaluate(pred, arg); } catch (e) { v = null; }
      if (v) return v;
      if (Date.now() - t0 > ms) { log("  (timeout: " + label + ")"); return null; }
      await sleep(120);
    }
  };
  const st = (page) => page.evaluate(() => window.__platy.state());
  const vis = (page) => page.evaluate(() => window.__platy.mg.visible());
  async function hookCheck(page, name, o) {
    o = o || {};
    await sleep(o.wait === undefined ? 1200 : o.wait);
    let v = await vis(page);
    for (let k = 0; k < 3 && v.cover >= 0.05; k++) { await sleep(1000); v = await vis(page); }
    const s = await st(page), r = s.render;
    const obj = await page.evaluate(() => { const e = document.getElementById("objective"); return e && e.classList.contains("on") ? e.textContent.trim() : ""; });
    log("  [" + name + "] step " + s.step + " mode " + s.mode + " meter " + s.meter + "/" + s.total + " seats " + s.seats + " | calls " + r.calls + " tris " + r.triangles + " | luma " + v.glMean.toFixed(3) + "/" + v.glStd.toFixed(3) + " cover " + v.cover.toFixed(2) + " | obj: " + obj);
    check(v.cover < 0.05 && v.glMean > 0.06 && v.glStd > 0.02, name + ": the screen is not black / covered");
    if (!o.noObjective) check(obj.length > 4, name + ": the objective line is on");
    check(r.calls < 150 && r.triangles < 250000, name + ": budget " + r.calls + " calls / " + r.triangles + " tris");
    await shot(page, name);
    return { v, s, r, obj };
  }
  async function startFromMenu(page) {
    await page.evaluate(() => { window.__platy.mg.unlockAll(); });
    await sleep(400);
    await page.evaluate(() => { const s = document.getElementById("menuScroll"); s.scrollTo({ top: s.scrollHeight, behavior: "instant" }); });
    await sleep(500);
    const ok = await page.evaluate(() => { const b = document.querySelector('#mgs .mgc[data-m="4"]'); if (!b || b.disabled) return false; b.click(); return true; });
    return ok && !!(await waitFor(page, () => { const s = window.__platy.state(); return s.mode === "level" && s.levelN === 104; }, 75000, "M4 running"));
  }
  const fightOn = (page, id) => waitFor(page, (b) => { const s = window.__platy.state(); return s.step === b && !s.cinema.playing && s.player.enabled; }, 30000, "fight " + id, id);
  // wait until the being's weak spot is open (skipping its pattern a little with real time)
  const openOn = (page, ms) => waitFor(page, () => { const s = window.__platy.state(); return s.open && !s.cinema.playing; }, ms || 40000, "open window");

  // ---- the bot: REAL input only. Steering = W/A/S/D relative to the camera (as the game maps them), F held while a
  // weak spot glows, Space when Gorbo's ring reaches us, R next to the sparking Sky King / the parade.
  async function bot(page, each, o) {
    o = o || {};
    const keys = new Set();
    const set = async (k, on) => { if (on && !keys.has(k)) { keys.add(k); await page.keyboard.down(k); } else if (!on && keys.has(k)) { keys.delete(k); await page.keyboard.up(k); } };
    const t0 = Date.now();
    let logT = 0, lastJump = 0, lastBurst = 0, why = "timeout", lastProg = "", progT = Date.now(), side = 1, sideT = 0;
    for (;;) {
      const s = await st(page);
      if (each) each(s);
      if (o.until && o.until(s)) { why = "until"; break; }
      if (s.step === "finale" || s.step === "done" || s.mode === "menu") { why = "finale"; break; }
      if (Date.now() - t0 > (o.max || 900000)) break;
      const prog = s.step + ":" + s.meter + ":" + s.parade.turned + ":" + s.seats;
      if (prog !== lastProg) { lastProg = prog; progT = Date.now(); } else if (Date.now() - progT > 150000) { why = "stalled"; await shot(page, "stalled"); break; }
      if (s.cinema.playing || !s.player.enabled) { for (const k of Array.from(keys)) await set(k, false); await sleep(150); continue; }
      const p = s.player;
      if (Date.now() - logT > 10000) { logT = Date.now(); log("  bot " + s.step + " " + s.mode + " meter " + s.meter + "/" + s.total + " seats " + s.seats + " parade " + s.parade.turned + " hp " + s.hp + " deaths " + s.deaths + " at " + p.x.toFixed(1) + "," + p.z.toFixed(1)); }
      // where to stand
      let gx = p.x, gz = p.z, want = 6, zap = false, move = true;
      const tgt = s.open ? s.aim : s.body;
      if (s.step === "parade") {
        const n = s.parade.near;
        if (n) { gx = n.x; gz = n.z; want = 1.5; }
        if (n && n.d < 4.5 && s.burstReady && Date.now() - lastBurst > 600) { lastBurst = Date.now(); await page.keyboard.press("KeyR"); }
      } else if (s.being === "skyking" && s.king && (s.king.mode === "spark")) {
        gx = s.king.x; gz = s.king.z; want = 2.5;
        if (Math.hypot(s.king.x - p.x, s.king.z - p.z) < 5.5 && Date.now() - lastBurst > 800) { lastBurst = Date.now(); await page.keyboard.press("KeyR"); }
      } else if (tgt) {
        gx = tgt.x; gz = tgt.z; want = s.being === "kraken" ? 5 : s.being === "goddess" ? 6.5 : 6.5;
        zap = s.open && s.targetable;
      }
      if (s.being === "kraken" && !s.open) { const a = Math.atan2(p.x, p.z); gx = Math.sin(a) * 9; gz = Math.cos(a) * 9; want = 0.5; }
      await set("KeyF", zap);
      // the vector we want to move along
      let wx = gx - p.x, wz = gz - p.z;
      const d = Math.hypot(wx, wz);
      if (d < want) { if (d < want - 1.5) { wx = -wx; wz = -wz; } else move = false; }
      if (zap && d > 11) move = true;   // (keys: the zap reaches whatever is within 60 % of its range, any direction)
      // dodge: hazards that are about to strike, bubbles
      let ex = 0, ez = 0, danger = false;
      for (const h of s.hazards) {
        if (h.in > 2.2 || h.dmg <= 0 && h.kind !== "line") continue;
        let cx = h.x, cz = h.z;
        if (h.kind === "line") { const dx = h.bx - h.x, dz = h.bz - h.z, L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((p.x - h.x) * dx + (p.z - h.z) * dz) / L2)); cx = h.x + dx * t; cz = h.z + dz * t; }
        const dd = Math.hypot(p.x - cx, p.z - cz);
        if (dd < h.r + 1.3) { danger = true; const k = dd || 0.01; ex += (p.x - cx) / k; ez += (p.z - cz) / k; if (dd < 0.05) { ex += 1; } }
      }
      for (const b of s.bubbles) { const dd = Math.hypot(p.x - b.x, p.z - b.z); if (dd < b.r + (s.open ? 0.3 : 1.2)) { danger = true; ex += (p.x - b.x) / (dd || 0.01); ez += (p.z - b.z) / (dd || 0.01); } }
      if (danger) { wx = ex; wz = ez; move = true; }
      // keep off the pool and inside the island
      const r = Math.hypot(p.x, p.z);
      if (r < 5.4) { wx += p.x / r * 2; wz += p.z / r * 2; move = true; }
      if (r > 16.5) { wx -= p.x / r * 2; wz -= p.z / r * 2; move = true; }
      // a little strafe while zapping (dodges, and the auto-aim keeps the target)
      if (!danger && !move && zap) { if (Date.now() > sideT) { sideT = Date.now() + 1500; side = -side; } const a = Math.atan2(gx - p.x, gz - p.z) + side * Math.PI / 2; wx = Math.sin(a); wz = Math.cos(a); move = Math.random() < 0.4; }
      // Gorbo's ring: jump as it reaches us
      if (s.ring && !s.ring.hit) { const dd = Math.hypot(p.x - s.ring.x, p.z - s.ring.z); if (s.ring.r < dd && dd - s.ring.r < 1.6 && Date.now() - lastJump > 700) { lastJump = Date.now(); await page.keyboard.press("Space"); } }
      const L = Math.hypot(wx, wz) || 1;
      const dx = wx / L, dz = wz / L, sy = Math.sin(s.cam.yaw), cy = Math.cos(s.cam.yaw);
      const iy = dx * sy + dz * cy, ix = -dx * cy + dz * sy;
      await set("KeyW", move && iy > 0.38); await set("KeyS", move && iy < -0.38);
      await set("KeyD", move && ix > 0.38); await set("KeyA", move && ix < -0.38);
      await sleep(50);
    }
    for (const k of Array.from(keys)) await set(k, false);
    const s = await st(page);
    return { ok: s.step === "finale" || s.step === "done" || s.mode === "menu", why, secs: Math.round((Date.now() - t0) / 1000), deaths: s.deaths, step: s.step, seats: s.seats, parade: s.parade.turned };
  }

  try {
    // ======================================================================================== menu
    if (run("menu")) {
      log("== menu: locked on a fresh save, unlocked by the seam, the circle starts it");
      const d = await device("menu");
      const page = d.page;
      const m0 = await page.evaluate(() => window.__platy.mg.state());
      check(m0.unlocked[3] === false, "M4 is locked on a fresh save");
      check(await startFromMenu(page), "unlock (seam) -> scroll -> click the M4 circle -> minigame 4 runs");
      const s = await st(page);
      check(s.mg && s.mg.n === 4, "the engine runs it as minigame 4 (n " + (s.mg && s.mg.n) + ")");
      await d.bctx.close();
    }

    // ======================================================================================== hooks
    let busiest = { calls: 0, triangles: 0, where: "" };
    const note = (s, where) => { const r = s.render; if (r && (r.calls > busiest.calls || r.triangles > busiest.triangles)) busiest = { calls: Math.max(busiest.calls, r.calls), triangles: Math.max(busiest.triangles, r.triangles), where }; };
    if (run("hooks")) {
      log("== hooks (1280x720)");
      const d = await device("hooks");
      const page = d.page;
      check(await startFromMenu(page), "M4 starts from its menu circle");
      await waitFor(page, () => window.__platy.state().step === "intro" && window.__platy.state().cinema.playing, 20000, "intro");
      await sleep(3500);
      await hookCheck(page, "intro", { noObjective: true, wait: 10 });
      await sleep(5500);
      await hookCheck(page, "intro-seats", { noObjective: true, wait: 10 });
      check(!!(await fightOn(page, "dragon")), "the intro ends by itself, the dragon arrives and the fight starts");
      for (const h of ["dragon", "kraken", "gorbo", "skyking", "goddess"]) {
        if (h !== "dragon") await page.evaluate((n) => window.__platy.mg.skipTo(n), h);
        await fightOn(page, h);
        const r = await hookCheck(page, h);
        note(r.s, h);
        check(r.s.being === h && r.s.meter === 0, h + ": the being is there, meter 0");
        // its weak spot opens (Sky King: knock him down with a scripted burst)
        if (h === "skyking") {
          await waitFor(page, () => window.__platy.state().king && window.__platy.state().king.mode === "spark", 40000, "spark");
          await hookCheck(page, h + "-spark", { wait: 400 });
          await page.evaluate(() => { const s = window.__platy.state(); window.__platy.tp(s.king.x + 2, s.king.z + 2, 0); });
          await sleep(200);
          await page.keyboard.press("KeyR");
        }
        const o = await openOn(page, 45000);
        check(!!o, h + ": the weak spot opens (glows)");
        const r2 = await hookCheck(page, h + "-open", { wait: 300 });
        note(r2.s, h + " open");
      }
      await page.evaluate(() => window.__platy.mg.skipTo("parade"));
      await fightOn(page, "parade");
      const rp = await hookCheck(page, "parade");
      note(rp.s, "parade");
      check(rp.s.seats === 5 && rp.s.parade.left === 60, "parade: all 5 seats full, 60 little beasts");
      await page.evaluate(() => window.__platy.mg.skipTo("finale"));
      await sleep(4500);
      await hookCheck(page, "finale", { noObjective: true, wait: 10 });
      await waitFor(page, () => document.querySelector(".cine-card") && getComputedStyle(document.querySelector(".cine-card")).opacity > 0.5, 25000, "end card");
      await shot(page, "endcard");
      // the card's white text must stay on BLACK the whole time (the engine's stuck-black safety net used to lift the
      // fade 2.5 s in, putting the text on the bright cushions)
      let litMax = 0;
      for (let k = 0; k < 8; k++) {
        const c = await page.evaluate(() => { const e = document.querySelector(".cine-card"); return { op: e ? +getComputedStyle(e).opacity : 0, fade: window.__platy.state().cinema.faded, mode: window.__platy.state().mode }; });
        if (c.mode !== "level" || c.op < 0.3) break;
        litMax = Math.max(litMax, 1 - c.fade);
        await sleep(450);
      }
      check(litMax < 0.1, "the end card stays on black while its text shows (lit " + litMax.toFixed(2) + ")");
      await waitFor(page, () => window.__platy.state().mode === "menu", 30000, "menu");
      const sm = await st(page);
      check(sm.mode === "menu" && sm.mg.beaten[3] === true, "the finale ends in the menu with M4 beaten");
      log("  busiest hook: " + JSON.stringify(busiest));
      await d.bctx.close();
    }

    // ======================================================================================== the turn moment
    if (run("turn")) {
      log("== turn: the meter fills -> the being becomes the king platypus -> its seat");
      const d = await device("turn");
      const page = d.page;
      check(await startFromMenu(page), "M4 starts");
      await waitFor(page, () => window.__platy.state().cinema.playing, 20000, "intro");
      await page.evaluate(() => window.__platy.mg.skipTo("gorbo"));
      await fightOn(page, "gorbo");
      await openOn(page, 40000);
      await page.evaluate(() => { const L = window.__platy.ctx.debug.mg4; for (let i = 0; i < 32; i++) L.tk.zap(L.target, 1); });
      await waitFor(page, () => window.__platy.state().step === "turn", 5000, "turn");
      await sleep(900);
      await shot(page, "turn-swirl");
      await sleep(2200);
      await shot(page, "turn-king");
      const rk = await st(page); note(rk, "turn king");
      log("  turn king: calls " + rk.render.calls + " tris " + rk.render.triangles);
      await sleep(3000);
      await shot(page, "turn-seat");
      const ok = await fightOn(page, "skyking");
      check(!!ok, "after Gorbo's turn the Sky King arrives");
      const s = await st(page);
      check(s.seats === 3, "3 seats taken (" + s.seats + ")");
      await hookCheck(page, "after-turn");
      await d.bctx.close();
    }
    // ======================================================================================== fail
    if (run("fail")) {
      log("== fail: every heart lost -> the being's checkpoint, the meter back to its last full quarter, clock runs, assist");
      const d = await device("fail");
      const page = d.page;
      check(await startFromMenu(page), "M4 starts");
      await waitFor(page, () => window.__platy.state().cinema.playing, 20000, "intro");
      await page.evaluate(() => window.__platy.mg.skipTo("dragon"));
      await fightOn(page, "dragon");
      await openOn(page, 45000);
      await page.evaluate(() => { const L = window.__platy.ctx.debug.mg4; for (let i = 0; i < 10; i++) L.tk.zap(L.target, 1); });
      await sleep(200);
      const a = await st(page);
      log("  meter before: " + a.meter + "/" + a.total);
      check(a.meter >= 9, "zaps in the open window fill the meter (" + a.meter + ")");
      const ms0 = a.run.ms;
      for (let i = 0; i < 3; i++) {
        await waitFor(page, () => window.__platy.ctx.player.invuln <= 0 && window.__platy.state().player.enabled, 8000, "mercy over");
        const d0 = await page.evaluate(() => window.__platy.ctx.checkpoint.deaths);
        const dead = await waitFor(page, (k) => { if (window.__platy.ctx.checkpoint.deaths > k) return true; if (!window.__platy.ctx.checkpoint.respawning) window.__platy.ctx.health.damage(99, "test"); return false; }, 8000, "death", d0);
        if (i === 0) { check(!!dead, "losing every heart starts the respawn"); await sleep(250); await shot(page, "fail-respawn"); }
        await waitFor(page, () => { const s = window.__platy.state(); return !window.__platy.ctx.checkpoint.respawning && s.player.enabled && !s.cinema.playing; }, 10000, "back");
        await sleep(600);
      }
      const b = await st(page);
      log("  after 3 deaths: " + JSON.stringify({ meter: b.meter, hp: b.hp, cp: b.cp, tries: b.tries, deaths: b.deaths, step: b.step, p: [b.player.x.toFixed(1), b.player.z.toFixed(1)], ms: b.run.ms }));
      check(b.step === "dragon" && b.meter === 8, "back at the dragon with the meter at its last full quarter (" + a.meter + " -> " + b.meter + ")");
      check(b.hp === 6, "6 hearts again");
      check(b.run.ms > ms0 && b.run.running, "the run clock keeps running through respawns");
      check(b.deaths >= 3 && b.tries >= 3, "3+ deaths / tries counted (" + b.deaths + " / " + b.tries + ")");
      await hookCheck(page, "fail-back");
      await d.bctx.close();
    }

    // ======================================================================================== skip
    if (run("skip")) {
      log("== skip: the final cutscene skipped still wins (practice: the seam was used)");
      const d = await device("skip");
      const page = d.page;
      check(await startFromMenu(page), "M4 starts");
      await waitFor(page, () => window.__platy.state().cinema.playing, 20000, "intro");
      await page.evaluate(() => window.__platy.mg.skipTo("finale"));
      await sleep(1500);
      await page.keyboard.down("Enter"); await sleep(1400); await page.keyboard.up("Enter");
      check(!!(await waitFor(page, () => window.__platy.state().step === "done" || window.__platy.state().mode === "menu", 15000, "done")), "holding Enter skips the finale into win()");
      check(!!(await waitFor(page, () => window.__platy.state().mode === "menu", 30000, "menu")), "back in the menu");
      const r = await page.evaluate(() => window.__platy.state().run.result);
      check(r && r.mg === 4 && r.practice === true, "a seam-assisted run is practice (" + JSON.stringify(r) + ")");
      const subs = await page.evaluate(() => window.__mockSubs);
      check(!subs.some((x) => x.board === "platypus-m4"), "nothing was sent to the board");
      const mg = await page.evaluate(() => window.__platy.mg.state());
      check(mg.beaten[3] === true, "the win is recorded (beaten)");
      await d.bctx.close();
    }

    // ======================================================================================== play
    if (run("play")) {
      log("== play: a bot through real input only (W/A/S/D, F held, R, Space, Enter to skip the intro)");
      const d = await device("play");
      const page = d.page;
      await waitFor(page, () => window.__platy.online.mgBoardsOn && window.__platy.state().online.enabled, 15000, "boards on");
      await page.evaluate(() => window.__platy.online.claimName("Zap Bot"));
      check(await startFromMenu(page), "M4 starts from the menu");
      await waitFor(page, () => window.__platy.state().step === "intro" && window.__platy.state().cinema.playing, 20000, "intro");
      await sleep(1500);
      await page.keyboard.down("Enter"); await sleep(1400); await page.keyboard.up("Enter");
      check(!!(await fightOn(page, "dragon")), "holding Enter skips the intro and the dragon fight starts");
      let shotAt = {};
      const res = await bot(page, (s) => {
        note(s, s.step + (s.open ? " open" : ""));
        if (!shotAt[s.step] && s.open && s.step !== "parade") { shotAt[s.step] = 1; shot(page, "play-" + s.step); }
      });
      log("  bot: " + JSON.stringify(res));
      check(res.ok, "the bot turned every beast and god + the parade through real input (" + res.why + ", " + res.secs + " s, deaths " + res.deaths + ")");
      check(busiest.calls < 150 && busiest.triangles < 250000, "busiest moment: " + busiest.calls + " calls / " + busiest.triangles + " tris (" + busiest.where + ")");
      await sleep(4000);
      await shot(page, "finale-play");
      const ec = await waitFor(page, () => { const e = document.querySelector(".cine-card"); return e && getComputedStyle(e).opacity > 0.5 && /PLATYPUS/.test(e.textContent); }, 60000, "the end card");
      check(!!ec, "the end card: EVERY BEAST AND GOD IS A PLATYPUS.");
      if (ec) await shot(page, "endcard-play");
      const card = await waitFor(page, () => { const s = window.__platy.state(); return s.mode === "menu" && document.getElementById("runCard").classList.contains("on"); }, 30000, "menu + run card");
      check(!!card, "the end card -> the menu with the run card");
      await waitFor(page, () => { const r = window.__platy.state().run.result; return r && r.rank !== undefined; }, 10000, "rank");
      const r = await page.evaluate(() => window.__platy.state().run.result);
      const text = await page.evaluate(() => document.getElementById("runCard").textContent.replace(/\s+/g, " ").trim());
      await sleep(600);
      await shot(page, "result");
      const subs = await page.evaluate(() => window.__mockSubs);
      const sub = subs.find((x) => x.board === "platypus-m4");
      log("  result " + JSON.stringify(r) + " | card '" + text + "' | sub " + JSON.stringify(sub));
      check(r && r.mg === 4 && r.unit === "time" && r.value === r.ms && r.value > 30000 && !r.practice && r.pb, "the result: unit time, value = the run ms (" + (r && r.value) + "), not practice, a PB");
      check(!!sub && sub.low === true && sub.value === r.value && sub.value >= sub.min && sub.value <= sub.max, "board platypus-m4: lower is better, the same ms, inside the plausibility window");
      check(/MINIGAME 4/.test(text) && /TIME \d+:\d\d\.\d\d/.test(text), "the run card shows MINIGAME 4 and a TIME");
      const mg = await page.evaluate(() => window.__platy.mg.state());
      check(mg.beaten[3] === true && mg.unlocked[4] === true && mg.best[3] === r.value, "M4 beaten, its best saved, M5 unlocked");
      await d.bctx.close();
    }

    // ======================================================================================== phone
    if (run("phone")) {
      log("== phone 390x844 touch");
      const d = await device("phone", { viewport: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } });
      const page = d.page;
      check(await startFromMenu(page), "M4 starts from the menu on a phone");
      await waitFor(page, () => window.__platy.state().step === "intro" && window.__platy.state().cinema.playing, 20000, "intro");
      await sleep(4300);
      await hookCheck(page, "intro", { noObjective: true, wait: 10 });
      for (const h of ["dragon", "kraken", "gorbo", "skyking", "goddess", "parade"]) {
        await page.evaluate((n) => window.__platy.mg.skipTo(n), h);
        await fightOn(page, h);
        await hookCheck(page, h);
      }
      await page.evaluate(() => window.__platy.mg.skipTo("gorbo"));
      await fightOn(page, "gorbo");
      await openOn(page, 40000);
      const btn = await page.evaluate(() => {
        const r = (id) => { const e = document.getElementById(id); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, vis: getComputedStyle(e).display !== "none" && getComputedStyle(e).visibility !== "hidden" && b.width > 0 }; };
        const o = document.getElementById("objective").getBoundingClientRect();
        return { fire: r("btnFire"), scream: r("btnScream"), stick: r("stick"), obj: { x: o.x, w: o.width, r: o.right }, W: innerWidth, H: innerHeight };
      });
      log("  buttons " + JSON.stringify(btn));
      const inside = (b) => b && b.vis && b.x >= 0 && b.y >= 0 && b.x + b.w <= btn.W && b.y + b.h <= btn.H && b.w >= 44;
      check(inside(btn.fire) && inside(btn.scream), "the Fire (ZAP) and Scream (BURST) buttons are on screen and thumb-sized");
      const sx = btn.stick && btn.stick.w > 0 ? btn.stick.x + btn.stick.w : 130;
      check(btn.scream.x >= sx && btn.fire.x >= sx, "the buttons do not overlap the move stick (stick right edge " + Math.round(sx) + ", BURST at " + Math.round(btn.scream.x) + ")");
      check(btn.obj.x >= 0 && btn.obj.r <= btn.W + 1, "the objective fits the phone width");
      const m0 = (await st(page)).meter;
      const fb = btn.fire;
      await page.touchscreen.touchStart(fb.x + fb.w / 2, fb.y + fb.h / 2); await sleep(900); await page.touchscreen.touchEnd();
      await sleep(300);
      const m1 = (await st(page)).meter;
      check(m1 > m0, "holding the Fire button on touch zaps Gorbo's glowing toes (meter " + m0 + " -> " + m1 + ")");
      await shot(page, "touchzap");
      await d.bctx.close();
    }
  } catch (e) {
    errors.push("TEST CRASH: " + (e.stack || e));
  }
  clearTimeout(wd);
  for (const e of errors) log("ERROR " + e);
  check(errors.length === 0, "no console errors (" + errors.length + ")");
  await browser.close();
  srv.close();
  log(fails.length ? "FAILED " + fails.length + ": " + fails.join(" | ") : "ALL OK");
  process.exit(fails.length ? 1 : 0);
})();
