// playtest-mg2.cjs - MINIGAME 2 "PLATYPUS WORLD" (MINIGAMES.md Part B M2) end to end in a headless browser.
// Serves the repo root like platyfy.com; the relay answers 404 and ../platyfy-online.js is an in-page MOCK (the boards
// are recorded in window.__mockSubs), exactly as tools/playtest-mgengine.cjs / playtest-mg1.cjs do.
//   node tools/playtest-mg2.cjs                 everything
//   node tools/playtest-mg2.cjs --only=hooks    one part: menu, hooks, play, fail, skip, phone
// Parts:
//   menu   M2 locked on a fresh save, unlocked by the debug seam, started FROM THE MENU by clicking its circle
//   hooks  every skipTo hook: objective, marker, no black screen (visible()), draw calls + triangles (< 150 / < 250k),
//          the dome (zaps blocked, a BURST pops it), a net bomb on the platypus, the finale + the end card -> menu
//   play   a BOT plays the whole minigame through REAL INPUT only (W/A/S/D + F held + R taps, steering by the state it
//          reads): intro skipped with Enter -> 30 / 30 -> the finale -> the end card -> the menu; then the board
//          submission (platypus-m2, lower is better, a time in ms in the plausibility window), the result card, M3
//          unlocked. The busiest moment's draw calls / triangles are measured on the way.
//   fail   lose every heart -> the checkpoint at the last turned place; the turned stay turned; the clock keeps running;
//          the jets fly off and the bombs are cleared; assist after 3 tries (slower bombs)
//   skip   the final cutscene skipped (hold Enter) still ends in the menu with the win recorded
//   phone  390 x 844 touch: the Fire / Scream buttons, the objective, nothing black or cut off, a touch ZAP
// Screenshots: tools/shots/mg2-<hook>-<w>x<h>.png (READ them).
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
  if (!ONLY) for (const f of fs.readdirSync(SHOTS)) if (f.startsWith("mg2-")) fs.unlinkSync(path.join(SHOTS, f));
  const srv = await serve();
  const PORT = srv.address().port, URL0 = "http://127.0.0.1:" + PORT + "/platypus/";
  const browser = await puppeteer.launch({ headless: true, defaultViewport: { width: 1280, height: 720 },
    args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required", "--mute-audio"] });
  const wd = setTimeout(async () => { log("WATCHDOG"); try { await browser.close(); } catch (_) {} process.exit(2); }, 1500000);
  const errors = [];
  let W = 1280, H = 720;
  const shot = async (page, name) => { try { await page.screenshot({ path: path.join(SHOTS, "mg2-" + name + "-" + W + "x" + H + ".png") }); } catch (e) { /* closed */ } };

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
  const inMenu = (page) => waitFor(page, () => { const s = window.__platy.state(); return s.mode === "menu" && !document.getElementById("start").classList.contains("hidden"); }, 60000, "menu");
  const vis = (page) => page.evaluate(() => window.__platy.mg.visible());
  async function hookCheck(page, name, o) {
    o = o || {};
    await sleep(o.wait === undefined ? 1200 : o.wait);
    let v = await vis(page);
    for (let k = 0; k < 3 && v.cover >= 0.05; k++) { await sleep(1000); v = await vis(page); } // a fade still clearing
    const s = await st(page), r = s.render;
    const obj = await page.evaluate(() => { const e = document.getElementById("objective"); return e && e.classList.contains("on") ? e.textContent.trim() : ""; });
    log("  [" + name + "] step " + s.step + " turned " + s.turned + " alive " + s.alive.length + " jets " + s.jets + " | calls " + r.calls + " tris " + r.triangles + " | luma " + v.glMean.toFixed(3) + "/" + v.glStd.toFixed(3) + " cover " + v.cover.toFixed(2) + " | obj: " + obj);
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
    const ok = await page.evaluate(() => { const b = document.querySelector('#mgs .mgc[data-m="2"]'); if (!b || b.disabled) return false; b.click(); return true; });
    return ok && !!(await waitFor(page, () => { const s = window.__platy.state(); return s.mode === "level" && s.levelN === 102; }, 75000, "M2 running"));
  }
  const introOver = (page) => waitFor(page, () => { const s = window.__platy.state(); return s.step === "play" && !s.cinema.playing && s.player.enabled; }, 60000, "intro over");
  const playing = (page, label) => waitFor(page, () => { const s = window.__platy.state(); return s.step === "play" && !s.cinema.playing && s.player.enabled; }, 15000, label || "playing");

  // ---- the bot: REAL input only. Reads the state, holds W/A/S/D (relative to the camera, as the game maps them), holds F
  // to zap, taps R to BURST a dome. The sea is wadeable, so a straight line to the nearest place always works; places'
  // colliders are walked round (detour on a stall).
  async function bot(page, each, limitMs) {
    const keys = new Set();
    const set = async (k, on) => { if (on && !keys.has(k)) { keys.add(k); await page.keyboard.down(k); } else if (!on && keys.has(k)) { keys.delete(k); await page.keyboard.up(k); } };
    const t0 = Date.now();
    let lastTurned = -1, turnedT = Date.now(), logT = 0, lastX = 1e9, lastZ = 1e9, lastT = Date.now(), jumps = 0, detourT = 0, side = 1, lastBurst = 0, why = "timeout", maxDeaths = 0, goalI = -1;
    for (;;) {
      const s = await st(page);
      if (each) each(s);
      if (s.step === "finale" || s.step === "done") { why = "finale"; break; }
      if (Date.now() - t0 > (limitMs || 600000)) break;
      if (s.turned !== lastTurned) { lastTurned = s.turned; turnedT = Date.now(); goalI = -1; } else if (Date.now() - turnedT > 90000) { why = "stalled"; await shot(page, "stalled"); break; }
      if (s.cinema.playing || !s.player.enabled) { for (const k of Array.from(keys)) await set(k, false); lastT = Date.now(); await sleep(150); continue; }
      maxDeaths = Math.max(maxDeaths, s.deaths);
      const p = s.player;
      // the goal: keep the one we are working on (no dithering between two), else the nearest
      let goal = s.alive.find((t) => t.i === goalI) || null;
      if (!goal) { let bd = 1e9; for (const t of s.alive) { const d = Math.hypot(t.x - p.x, t.z - p.z); if (d < bd) { bd = d; goal = t; } } goalI = goal ? goal.i : -1; }
      if (Date.now() - logT > 8000) { logT = Date.now(); log("  bot " + s.turned + "/30 hp " + s.hp + " deaths " + s.deaths + " at " + p.x.toFixed(1) + "," + p.z.toFixed(1) + (goal ? " -> " + goal.name + " hp " + goal.hp + (goal.shield ? " (dome)" : "") : "") + " jets " + s.jets); }
      if (!goal) { await set("KeyF", true); await sleep(100); continue; }
      const gd = Math.hypot(goal.x - p.x, goal.z - p.z);
      const stand = goal.kind === "mega" ? 5.2 : goal.kind === "city" ? 4.6 : 3.8;
      await set("KeyF", gd < 11 && !goal.shield);
      if (goal.shield && gd < 7.6 && s.burstReady && Date.now() - lastBurst > 1200) { lastBurst = Date.now(); await page.keyboard.press("KeyR"); }
      else if (!goal.shield && goal.kind === "mega" && gd < 8 && s.burstReady && Date.now() - lastBurst > 1500) { lastBurst = Date.now(); await page.keyboard.press("KeyR"); }
      let wantX = goal.x - p.x, wantZ = goal.z - p.z, move = true;
      if (gd < stand) {
        // in range: step sideways now and then (the net bombs aim where you will be)
        if (s.bombs > 0) { const a = Math.atan2(wantX, wantZ) + side * Math.PI / 2; wantX = Math.sin(a); wantZ = Math.cos(a); } else move = false;
        lastT = Date.now();
      }
      if (Date.now() < detourT) { const a = Math.atan2(wantX, wantZ) + side * 1.4; wantX = Math.sin(a); wantZ = Math.cos(a); }
      const L = Math.hypot(wantX, wantZ) || 1;
      const dx = wantX / L, dz = wantZ / L, sy = Math.sin(s.cam.yaw), cy = Math.cos(s.cam.yaw);
      const iy = dx * sy + dz * cy, ix = -dx * cy + dz * sy;
      await set("KeyW", move && iy > 0.38); await set("KeyS", move && iy < -0.38);
      await set("KeyD", move && ix > 0.38); await set("KeyA", move && ix < -0.38);
      if (Math.hypot(p.x - lastX, p.z - lastZ) > 0.3) { lastX = p.x; lastZ = p.z; lastT = Date.now(); jumps = 0; }
      else if (move && Date.now() - lastT > 1000) {
        jumps++; lastT = Date.now();
        if (jumps % 3 === 0) { side = -side; detourT = Date.now() + 1400; } else await page.keyboard.press("Space");
      }
      await sleep(60);
    }
    for (const k of Array.from(keys)) await set(k, false);
    const s = await st(page);
    return { ok: s.turned === 30 && (s.step === "finale" || s.step === "done"), why, secs: Math.round((Date.now() - t0) / 1000), deaths: s.deaths, turned: s.turned, step: s.step, left: s.alive.map((t) => t.name) };
  }

  try {
    // ======================================================================================== menu
    if (run("menu")) {
      log("== menu: M2 locked on a fresh save, unlocked by the seam, the circle starts it");
      const d = await device("menu");
      const page = d.page;
      const m0 = await page.evaluate(() => window.__platy.mg.state());
      check(m0.unlocked[1] === false, "M2 is locked on a fresh save");
      check(await startFromMenu(page), "unlock (seam) -> scroll -> click the M2 circle -> minigame 2 runs");
      const s = await st(page);
      check(s.mg && s.mg.n === 2, "the engine runs it as minigame 2 (n " + (s.mg && s.mg.n) + ")");
      await d.bctx.close();
    }

    // ======================================================================================== hooks
    if (run("hooks")) {
      log("== hooks (1280x720)");
      const d = await device("hooks");
      const page = d.page;
      check(await startFromMenu(page), "M2 starts from its menu circle");
      await waitFor(page, () => window.__platy.state().step === "intro" && window.__platy.state().cinema.playing, 20000, "intro");
      await sleep(2600);
      await hookCheck(page, "intro-map", { noObjective: true, wait: 10 });
      await sleep(6400);
      await hookCheck(page, "intro-town", { noObjective: true, wait: 10 });
      check(!!(await introOver(page)), "the intro ends by itself and play starts");
      const s0 = await st(page);
      check(s0.turned === 1, "the intro turned the first town to SHOW the goal (turned " + s0.turned + ")");
      check(s0.cont === 0, "you start on Meadowia (cont " + s0.cont + ")");
      await hookCheck(page, "play");
      // wading: walk into the sea south-west of the start
      await page.evaluate(() => window.__platy.tp(-17, -9, Math.PI));
      await sleep(900);
      const sw = await st(page);
      check(sw.wading && sw.maxSpeed === 4, "wading in the sea is allowed and 20 % slower (" + sw.maxSpeed + ")");
      await shot(page, "wading");
      for (const h of ["city", "mega", "last"]) {
        await page.evaluate((n) => window.__platy.mg.skipTo(n), h);
        await playing(page, h);
        const r = await hookCheck(page, h, { wait: h === "city" ? 3500 : 1500 });
        if (h === "city") check(r.s.turned === 3 && r.s.jets >= 1, "city: Meadowia's towns done, a jet circles Big Meadow City (jets " + r.s.jets + ")");
        if (h === "mega") {
          check(r.s.alive.some((t) => t.kind === "mega" && t.shield), "mega: the dome is up");
          check(/BURST/.test(r.obj), "mega: the objective says to BURST the dome ('" + r.obj + "')");
          // a zap is blocked by the dome; a BURST pops it
          const z = await page.evaluate(() => { const L = window.__platy.ctx.debug.mg2, t = L.T[9]; const a = L.tk.zap(t, 1); return { a, hp: t.hp }; });
          check(z.a === "blocked" && z.hp === 9, "a zap on the dome is blocked (" + z.a + ")");
          await page.evaluate(() => window.__platy.tp(-11, 16.6, 0));
          await sleep(400);
          await page.keyboard.press("KeyR");
          await sleep(1500);
          const sm = await st(page);
          const mega = sm.alive.find((t) => t.kind === "mega" && t.i === 9);
          check(mega && !mega.shield && mega.hp === 6, "R next to the dome: the BURST pops it and lands 3 (hp " + (mega && mega.hp) + ")");
          await shot(page, "mega-popped");
          // and the zaps finish it (real input: hold F)
          await page.keyboard.down("KeyF");
          await waitFor(page, () => !window.__platy.state().alive.some((t) => t.i === 9), 8000, "mega turned");
          await page.keyboard.up("KeyF");
          await sleep(1200);
          const s2 = await st(page);
          check(!s2.alive.some((t) => t.i === 9) && s2.turned === 10, "holding F turns MEGA BRRRLIN (turned " + s2.turned + ")");
          await shot(page, "mega-turned");
        }
        if (h === "last") check(r.s.alive.length === 1 && r.s.turned === 29, "last: one place left");
      }
      // a net bomb on the platypus: the red ring, 1 heart, the net
      await page.evaluate(() => window.__platy.mg.skipTo("city"));
      await playing(page, "city again");
      const hp0 = (await st(page)).hp;
      // (the page records "netted" itself: a slow screenshot used to outlast the 1.3 s net and fail this check)
      await page.evaluate(() => { window.__mg2Net = false; const id = setInterval(() => { if (window.__platy.state().netted) { window.__mg2Net = true; clearInterval(id); } }, 50); setTimeout(() => clearInterval(id), 8000); window.__platy.ctx.debug.mg2.dropOnPlayer(); });
      await sleep(500);
      await shot(page, "netbomb-ring");
      const caught = await waitFor(page, () => window.__mg2Net, 3000, "netted");
      await sleep(250);
      const sn = await st(page);
      check(!!caught && sn.hp <= hp0 - 1 && sn.hp >= hp0 - 2, "a net bomb that lands on you: 1 heart, netted (hp " + hp0 + " -> " + sn.hp + ")");
      await shot(page, "netted");
      // the finale
      await page.evaluate(() => window.__platy.mg.skipTo("finale"));
      await sleep(4200);
      await hookCheck(page, "finale", { noObjective: true, wait: 10 });
      await sleep(3000);
      await hookCheck(page, "finale-high", { noObjective: true, wait: 10 });
      await waitFor(page, () => { const e = document.querySelector(".cine-card"); return e && getComputedStyle(e).opacity > 0.5; }, 25000, "end card");
      await shot(page, "endcard");
      await inMenu(page);
      const sm = await st(page);
      check(sm.mode === "menu" && sm.mg.beaten[1] === true, "the finale ends in the menu with M2 beaten");
      const left = await page.evaluate(() => ({ root: !!window.__platy.ctx.scene.getObjectByName("mg2"), world: !!window.__platy.ctx.scene.getObjectByName("mg2world") }));
      check(!left.root && !left.world, "nothing of the minigame is left in the scene");
      await d.bctx.close();
    }

    // ======================================================================================== play (the bot)
    let busiest = { calls: 0, triangles: 0, where: "" };
    if (run("play")) {
      log("== play: a bot through real input only (W/A/S/D, F held, R taps, Enter to skip the intro)");
      const d = await device("play");
      const page = d.page;
      await waitFor(page, () => window.__platy.online.mgBoardsOn && window.__platy.state().online.enabled, 15000, "boards on");
      await page.evaluate(() => window.__platy.online.claimName("World Bot"));
      check(await startFromMenu(page), "M2 starts from the menu");
      await waitFor(page, () => window.__platy.state().step === "intro" && window.__platy.state().cinema.playing, 20000, "intro");
      await sleep(1500);
      await page.keyboard.down("Enter"); await sleep(1400); await page.keyboard.up("Enter");
      check(!!(await introOver(page)), "holding Enter skips the intro and play starts");
      const s1 = await st(page);
      check(s1.turned === 1 && !s1.run.assisted, "the skipped intro still turned the demo town (1 / 30); the run is not assisted");
      let shots = 0;
      const res = await bot(page, (s) => {
        const r = s.render;
        if (r.calls > busiest.calls || r.triangles > busiest.triangles) busiest = { calls: Math.max(busiest.calls, r.calls), triangles: Math.max(busiest.triangles, r.triangles), where: s.turned + "/30 jets " + s.jets };
        if (shots === 0 && s.turned >= 8) { shots++; shot(page, "bot-8"); }
        if (shots === 1 && s.turned >= 20) { shots++; shot(page, "bot-20"); }
      });
      log("  bot: " + JSON.stringify(res));
      check(res.ok, "the bot turned all 30 through real input (" + res.why + ", " + res.secs + " s, deaths " + res.deaths + ")");
      check(busiest.calls < 150 && busiest.triangles < 250000, "busiest moment: " + busiest.calls + " calls / " + busiest.triangles + " tris (" + busiest.where + ")");
      await waitFor(page, () => window.__platy.state().step === "finale", 20000, "finale");
      await sleep(5000);
      await shot(page, "finale-play");
      const ec = await waitFor(page, () => { const e = document.querySelector(".cine-card"); return e && getComputedStyle(e).opacity > 0.5 && /PLATYPUSSES/.test(e.textContent); }, 40000, "the end card");
      check(!!ec, "the end card: THE WHOLE WORLD IS PLATYPUSSES.");
      if (ec) await shot(page, "endcard-play");
      const card = await waitFor(page, () => { const s = window.__platy.state(); return s.mode === "menu" && document.getElementById("runCard").classList.contains("on"); }, 30000, "menu + run card");
      check(!!card, "the end card -> the menu (minigames section) with the run card");
      await waitFor(page, () => { const r = window.__platy.state().run.result; return r && r.rank !== undefined; }, 10000, "rank");
      const r = await page.evaluate(() => window.__platy.state().run.result);
      const text = await page.evaluate(() => document.getElementById("runCard").textContent.replace(/\s+/g, " ").trim());
      await sleep(600);
      await shot(page, "result");
      const subs = await page.evaluate(() => window.__mockSubs);
      const sub = subs.find((x) => x.board === "platypus-m2");
      log("  result " + JSON.stringify(r) + " | card '" + text + "' | sub " + JSON.stringify(sub));
      check(r && r.mg === 2 && r.unit === "time" && r.value === r.ms && r.value > 20000 && !r.practice && r.pb, "the result: unit time, value = the run ms (" + (r && r.value) + "), not practice, a PB");
      check(!!sub && sub.low === true && sub.value === r.value && sub.value >= sub.min && sub.value <= sub.max, "board platypus-m2: lower is better, the same ms, inside the plausibility window");
      check(/MINIGAME 2/.test(text) && /TIME \d+:\d\d\.\d\d/.test(text), "the run card shows MINIGAME 2 and a TIME ('" + text + "')");
      const mg = await page.evaluate(() => window.__platy.mg.state());
      check(mg.beaten[1] === true && mg.unlocked[2] === true && mg.best[1] === r.value, "M2 beaten, its best saved, M3 unlocked");
      await d.bctx.close();
    }

    // ======================================================================================== fail
    if (run("fail")) {
      log("== fail: every heart lost -> the last turned place; turned stay turned; the clock keeps running; assist after 3");
      const d = await device("fail");
      const page = d.page;
      check(await startFromMenu(page), "M2 starts");
      await waitFor(page, () => window.__platy.state().cinema.playing, 20000, "intro");
      await page.keyboard.down("Enter"); await sleep(1400); await page.keyboard.up("Enter");
      await introOver(page);
      await page.evaluate(() => window.__platy.mg.skipTo("city"));
      await playing(page, "city");
      // zap Big Meadow City for real (hold F), then walk away and lose every heart
      await page.keyboard.down("KeyF");
      await waitFor(page, () => !window.__platy.state().alive.some((t) => t.i === 3), 8000, "city turned");
      await page.keyboard.up("KeyF");
      const a = await st(page);
      check(a.cp === "p3" && a.lastTurned === 3, "turning a place makes it the checkpoint (" + a.cp + ")");
      await page.evaluate(() => window.__platy.tp(8, -10, 0));
      await sleep(300);
      const ms0 = (await st(page)).run.ms;
      for (let i = 0; i < 3; i++) {
        await waitFor(page, () => window.__platy.ctx.player.invuln <= 0 && window.__platy.state().player.enabled, 6000, "mercy over");
        const d0 = await page.evaluate(() => window.__platy.ctx.checkpoint.deaths);
        const dead = await waitFor(page, (k) => { if (window.__platy.ctx.checkpoint.deaths > k) return true; if (!window.__platy.ctx.checkpoint.respawning) window.__platy.ctx.health.damage(99, "test"); return false; }, 6000, "death", d0);
        if (i === 0) { check(!!dead, "losing every heart starts the respawn"); await sleep(250); await shot(page, "fail-respawn"); }
        await waitFor(page, () => { const s = window.__platy.state(); return !window.__platy.ctx.checkpoint.respawning && s.player.enabled; }, 8000, "back");
        await sleep(600);
      }
      const b = await st(page);
      log("  after 3 deaths: " + JSON.stringify({ turned: b.turned, hp: b.hp, cp: b.cp, tries: b.tries, deaths: b.deaths, p: [b.player.x.toFixed(1), b.player.z.toFixed(1)], ms: b.run.ms, bombs: b.bombs }));
      check(b.turned === a.turned, "the turned stay turned (" + a.turned + " -> " + b.turned + ")");
      check(b.cp === "p3" && Math.hypot(b.player.x - 1, b.player.z + 1) < 5.5 && b.hp === 5, "back next to Big Meadow City with 5 hearts");
      check(b.run.ms > ms0 && b.run.running, "the run clock keeps running through respawns");
      check(b.deaths >= 3 && b.tries >= 3 && b.bombs === 0, "3+ deaths / tries counted, no bombs left (" + b.deaths + " / " + b.tries + ")");
      // the assist: bombs fall slower after 3 tries
      const slow = await page.evaluate(() => { const L = window.__platy.ctx.debug.mg2; L.dropOnPlayer(); const b = L.bombs.find((q) => q.on); return b ? b.dur : 0; });
      check(slow >= 1.5, "after 3 tries the net bombs fall slower (" + slow + " s)");
      const v = await vis(page);
      check(v.cover < 0.05 && v.glMean > 0.06, "after the respawns the screen is not black (" + v.glMean.toFixed(3) + " cover " + v.cover.toFixed(2) + ")");
      // (the engine's mercy flicker blinks group.visible while player.invuln < 1.35: wait for it to end first)
      await waitFor(page, () => window.__platy.ctx.player.invuln <= 0, 6000, "mercy flicker over");
      await sleep(100);
      const pm = await page.evaluate(() => { const d = window.__platy, g = d.ctx.platypus.group, p = d.ctx.player; let vis = true; for (let o = g; o; o = o.parent) if (!o.visible) vis = false; return { vis, hidden: p.hidden, gx: +g.position.x.toFixed(2), gy: +g.position.y.toFixed(2), gz: +g.position.z.toFixed(2), px: +p.x.toFixed(2), pz: +p.z.toFixed(2), s: +g.scale.x.toFixed(2), inScene: !!g.parent }; });
      log("  the platypus after the respawns " + JSON.stringify(pm));
      check(pm.vis && !pm.hidden && pm.inScene && Math.hypot(pm.gx - pm.px, pm.gz - pm.pz) < 0.2, "the platypus is visible where the player is after the respawns");
      await shot(page, "fail-back");
      await d.bctx.close();
    }

    // ======================================================================================== skip
    if (run("skip")) {
      log("== skip: the final cutscene skipped still wins");
      const d = await device("skip");
      const page = d.page;
      check(await startFromMenu(page), "M2 starts");
      await waitFor(page, () => window.__platy.state().cinema.playing, 20000, "intro");
      await page.evaluate(() => window.__platy.mg.skipTo("last"));
      await playing(page, "last");
      await page.keyboard.down("KeyF");
      await waitFor(page, () => window.__platy.state().step === "finale" && window.__platy.state().cinema.playing, 15000, "finale");
      await page.keyboard.up("KeyF");
      await sleep(1500);
      await page.keyboard.down("Enter"); await sleep(1400); await page.keyboard.up("Enter");
      const ok = await waitFor(page, () => window.__platy.state().step === "done", 8000, "done");
      check(!!ok, "holding Enter skips the finale into the same win()");
      check(!!(await waitFor(page, () => window.__platy.state().mode === "menu", 30000, "menu")), "back in the menu");
      const r = await page.evaluate(() => window.__platy.state().run.result);
      check(r && r.mg === 2 && r.practice === true && r.pb === false, "a seam-assisted run is practice: no PB, not submitted");
      const subs = await page.evaluate(() => window.__mockSubs);
      check(!subs.some((x) => x.board === "platypus-m2"), "nothing was sent to the board");
      const mg = await page.evaluate(() => window.__platy.mg.state());
      check(mg.beaten[1] === true, "the win is recorded (beaten)");
      await d.bctx.close();
    }

    // ======================================================================================== phone
    if (run("phone")) {
      log("== phone 390x844 touch");
      const d = await device("phone", { viewport: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } });
      const page = d.page;
      check(await startFromMenu(page), "M2 starts from the menu on a phone");
      await waitFor(page, () => window.__platy.state().step === "intro" && window.__platy.state().cinema.playing, 20000, "intro");
      await sleep(2600);
      await hookCheck(page, "intro-map", { noObjective: true, wait: 10 });
      for (const h of ["play", "city", "mega", "last"]) {
        await page.evaluate((n) => window.__platy.mg.skipTo(n), h);
        await playing(page, h);
        await hookCheck(page, h, { wait: 2200 });
      }
      const btn = await page.evaluate(() => {
        const r = (id) => { const e = document.getElementById(id); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, vis: getComputedStyle(e).display !== "none" && getComputedStyle(e).visibility !== "hidden" && b.width > 0 }; };
        const o = document.getElementById("objective").getBoundingClientRect();
        return { fire: r("btnFire"), scream: r("btnScream"), stick: r("stick"), obj: { x: o.x, w: o.width, r: o.right }, W: innerWidth, H: innerHeight };
      });
      log("  buttons " + JSON.stringify(btn));
      const inside = (b) => b && b.vis && b.x >= 0 && b.y >= 0 && b.x + b.w <= btn.W && b.y + b.h <= btn.H && b.w >= 44;
      check(inside(btn.fire) && inside(btn.scream), "the Fire (ZAP) and Scream (BURST) buttons are on screen and thumb-sized");
      const stickR = btn.stick && btn.stick.vis ? btn.stick.x + btn.stick.w : btn.W * 0.4;
      check(btn.fire.x > stickR + 8 && btn.scream.x > stickR + 8, "the buttons are right of the move stick, no overlap (stick ends at " + Math.round(stickR) + ", burst at " + Math.round(btn.scream.x) + ")");
      check(btn.obj.x >= 0 && btn.obj.r <= btn.W + 1, "the objective fits the phone width");
      // a TAP-and-hold on the Fire button zaps the last town
      const fb = btn.fire;
      await page.touchscreen.touchStart(fb.x + fb.w / 2, fb.y + fb.h / 2); await sleep(700); await page.touchscreen.touchEnd();
      const ok = await waitFor(page, () => window.__platy.state().step === "finale", 6000, "finale (touch zap)");
      check(!!ok, "holding the Fire button on touch zaps the last town -> the finale");
      await sleep(5500);
      await hookCheck(page, "finale", { noObjective: true, wait: 10 });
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
