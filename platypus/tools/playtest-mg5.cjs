// playtest-mg5.cjs - MINIGAME 5 "THE UNIVERSE" (MINIGAMES.md Part B M5) end to end in a headless browser.
// Serves the repo root like platyfy.com; the relay answers 404 and ../platyfy-online.js is an in-page MOCK (the boards
// are recorded in window.__mockSubs), exactly as tools/playtest-mgengine.cjs does.
//   node tools/playtest-mg5.cjs                 everything
//   node tools/playtest-mg5.cjs --only=hooks    one part: menu, hooks, play, fail, skip, phone, after
// Parts:
//   menu   M5 locked on a fresh save, unlocked by the debug seam, started FROM THE MENU by clicking its circle
//   hooks  every skipTo hook: objective, lock ring, no black screen (visible()), draw calls + triangles (< 150 / < 250k);
//          the mouse zaps (left button held) and the keys steer
//   play   a BOT plays the whole minigame through REAL INPUT only (W/A/S/D steer, F held, R taps): intro (skipped with
//          Enter) -> stars 30 -> galaxies 18 -> giants 12 -> the universe finale -> the end card -> the menu; then the
//          board submission (platypus-m5, lower is better, the run time in ms), the run card, M6 unlocked. The busiest
//          moment's draw calls / triangles are measured on the way.
//   fail   M5 cannot be lost: an asteroid pillow / black hole only slows you (no game over, no hearts); then the
//          retry path: leave mid-run (the levels button -> Leave), start again from the circle = a fresh run (clock at 0)
//   skip   the final cutscene skipped (hold Enter) still ends in the menu with the win recorded
//   phone  390 x 844 touch: the Zap / Burst buttons on screen and off the stick, the stick steers, holding Zap zaps
//   nosteer a child who never steers (only holds the left mouse button, no keys) still finishes the galaxies and the giants
//          (the lap assist widens the auto-aim cone from the 2nd lap; before it, 8 galaxies on the outside of the bends were
//          out of reach for ever)
//   finale the universe constellation reads as a platypus: side view, feet + a winking eye (screenshot, READ it)
//   after  a story level after the minigame: camera / platypus / scene back to normal
// Screenshots: tools/shots/mg5-<hook>-<w>x<h>.png (READ them).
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
  if (!ONLY) for (const f of fs.readdirSync(SHOTS)) if (f.startsWith("mg5-")) fs.unlinkSync(path.join(SHOTS, f));
  const srv = await serve();
  const PORT = srv.address().port, URL0 = "http://127.0.0.1:" + PORT + "/platypus/";
  const browser = await puppeteer.launch({ headless: true, defaultViewport: { width: 1280, height: 720 },
    args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required", "--mute-audio"] });
  const wd = setTimeout(async () => { log("WATCHDOG"); try { await browser.close(); } catch (_) {} process.exit(2); }, 1800000);
  const errors = [];
  let W = 1280, H = 720;
  const shot = async (page, name) => { try { await page.screenshot({ path: path.join(SHOTS, "mg5-" + name + "-" + W + "x" + H + ".png") }); } catch (e) { /* closed */ } };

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
    await sleep(o.wait || 1200);
    let v = await vis(page);
    for (let k = 0; k < 3 && v.cover >= 0.05; k++) { await sleep(1000); v = await vis(page); }
    const s = await st(page), r = s.render;
    const obj = await page.evaluate(() => { const e = document.getElementById("objective"); return e && e.classList.contains("on") ? e.textContent.trim() : ""; });
    log("  [" + name + "] step " + s.step + " stage " + s.stageName + " turned " + s.turned + "/" + s.quota + " total " + s.totalTurned + " lock " + s.lock + " next " + s.next + " | calls " + r.calls + " tris " + r.triangles + " | luma " + v.glMean.toFixed(3) + "/" + v.glStd.toFixed(3) + " cover " + v.cover.toFixed(2) + " | obj: " + obj);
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
    const ok = await page.evaluate(() => { const b = document.querySelector('#mgs .mgc[data-m="5"]'); if (!b || b.disabled) return false; b.click(); return true; });
    return ok && !!(await waitFor(page, () => { const s = window.__platy.state(); return s.mode === "level" && s.levelN === 105; }, 75000, "M5 running"));
  }
  const playing = (page, stepName) => waitFor(page, (n) => { const s = window.__platy.state(); return s.step === n && !s.cinema.playing && s.player.enabled && s.cinema.faded < 0.05; }, 30000, "playing " + stepName, stepName);

  // ---- the bot: REAL input only. Reads the state (rail-local offsets of what is ahead), holds W/A/S/D to put the next
  // target near the middle of the screen, dodges asteroid pillows and black holes, flies through boost rings, holds F,
  // taps R when several lights are close.
  async function bot(page, each, maxMs) {
    const keys = new Set();
    const set = async (k, on) => { if (on && !keys.has(k)) { keys.add(k); await page.keyboard.down(k); } else if (!on && keys.has(k)) { keys.delete(k); await page.keyboard.up(k); } };
    const t0 = Date.now();
    let logT = 0, lastBurst = 0, why = "timeout", bonks = 0, wasBonk = false, boosts = 0, wasBoost = false;
    for (;;) {
      const s = await st(page);
      if (each) each(s);
      if (s.step === "universe" || s.step === "done") { why = "finale"; break; }
      if (Date.now() - t0 > (maxMs || 600000)) break;
      if (s.cinema.playing || !s.player.enabled || !s.board) { for (const k of Array.from(keys)) await set(k, false); await sleep(150); continue; }
      const b = s.board;
      if (b.bonk && !wasBonk) bonks++; wasBonk = b.bonk;
      if (b.boost && !wasBoost) boosts++; wasBoost = b.boost;
      if (Date.now() - logT > 8000) { logT = Date.now(); log("  bot " + s.stageName + " " + s.turned + "/" + s.quota + " lap " + s.lap + " total " + s.totalTurned + " s " + b.s + " off " + b.ox + "," + b.oy + " speed " + b.speed + " lock " + s.lock + " bonks " + bonks + " boosts " + boosts + " | run " + (s.run.ms / 1000).toFixed(1) + "s"); }
      // where to be
      const tg = s.ahead.find((t) => t.a > 5 && t.a < 140);
      let wx = 0, wy = 0;
      if (tg) { wx = Math.max(-3.5, Math.min(3.5, tg.ox * (tg.kind === "star" ? 1 : 0.6))); wy = Math.max(-2, Math.min(2, tg.oy * 0.8)); }
      const ring = s.rings.find((r) => r.a < 35);
      if (ring) { wx = ring.ox; wy = ring.oy; }
      const hole = s.holes.find((h) => h.a > -12 && h.a < 70);
      if (hole) { wx = hole.ox > 0 ? -3.3 : 3.3; wy = 0; }
      for (const r of s.rocks) {
        if (r.a < 0 || r.a > 26) continue;
        if (Math.abs(wx - r.ox) < r.r + 0.7 && Math.abs(wy - r.oy) < r.r + 0.6) {
          let nx = r.ox + (wx >= r.ox ? 1 : -1) * (r.r + 1.2);
          if (nx > 3.5 || nx < -3.5) nx = r.ox - (wx >= r.ox ? 1 : -1) * (r.r + 1.2);
          wx = Math.max(-3.5, Math.min(3.5, nx));
        }
      }
      const dx = wx - b.ox, dy = wy - b.oy;
      await set("KeyD", dx > 0.25); await set("KeyA", dx < -0.25);
      await set("KeyW", dy > 0.25); await set("KeyS", dy < -0.25);
      await set("KeyF", true);
      const close = s.ahead.filter((t) => Math.abs(t.a) < 9 + (t.r || 1)).length;
      if (s.burstReady && close >= 2 && Date.now() - lastBurst > 1200) { lastBurst = Date.now(); await page.keyboard.press("KeyR"); }
      await sleep(60);
    }
    for (const k of Array.from(keys)) await set(k, false);
    const s = await st(page);
    return { ok: s.step === "universe" || s.step === "done", why, secs: Math.round((Date.now() - t0) / 1000), bonks, boosts, step: s.step, stage: s.stageName, turned: s.turned, total: s.totalTurned };
  }

  try {
    // ======================================================================================== menu
    if (run("menu")) {
      log("== menu: locked on a fresh save, unlocked by the seam, the circle starts it");
      const d = await device("menu");
      const page = d.page;
      const m0 = await page.evaluate(() => window.__platy.mg.state());
      check(m0.unlocked[4] === false, "M5 is locked on a fresh save");
      check(await startFromMenu(page), "unlock (seam) -> scroll -> click the M5 circle -> minigame 5 runs");
      const s = await st(page);
      check(s.mg.n === 5, "the engine runs it as minigame 5 (n " + s.mg.n + ")");
      await waitFor(page, () => document.querySelector(".cine-card") && getComputedStyle(document.querySelector(".cine-card")).opacity > 0.5, 15000, "title card");
      await shot(page, "titlecard");
      await d.bctx.close();
    }

    // ======================================================================================== hooks
    if (run("hooks")) {
      log("== hooks (1280x720)");
      const d = await device("hooks");
      const page = d.page;
      check(await startFromMenu(page), "M5 starts from its menu circle");
      await waitFor(page, () => window.__platy.state().step === "intro" && window.__platy.state().cinema.playing, 20000, "intro");
      await sleep(1600);
      await hookCheck(page, "intro-a", { noObjective: true, wait: 10 });
      await sleep(2600);
      await hookCheck(page, "intro-b", { noObjective: true, wait: 10 });
      check(!!(await playing(page, "stars")), "the intro ends by itself and the stars stage starts");
      const s0 = await st(page);
      check(s0.turned === 1 && s0.halo + 0 >= 0, "the intro zapped one star to SHOW the goal (turned " + s0.turned + ")");
      await hookCheck(page, "stars");
      // the mouse zaps: wait for the gold lock ring, hold the left button
      const lk = await waitFor(page, () => window.__platy.state().lock, 15000, "lock");
      const a0 = (await st(page)).turned;
      await page.mouse.move(640, 360); await page.mouse.down(); await sleep(900); await page.mouse.up();
      const a1 = (await st(page)).turned;
      check(!!lk && a1 > a0, "holding the left mouse button zaps the locked star (" + a0 + " -> " + a1 + ")");
      await shot(page, "stars-zap");
      // the keys steer inside the window
      const o0 = (await st(page)).board;
      await page.keyboard.down("KeyD"); await page.keyboard.down("KeyW"); await sleep(900); await page.keyboard.up("KeyD"); await page.keyboard.up("KeyW");
      const o1 = (await st(page)).board;
      check(o1.ox > o0.ox + 1 && o1.oy > o0.oy + 0.5 && o1.ox <= 3.51 && o1.oy <= 2.01, "D + W steer right and up, inside the 7 x 4 window (" + o0.ox + "," + o0.oy + " -> " + o1.ox + "," + o1.oy + ")");
      await page.keyboard.down("KeyA"); await sleep(1600); await page.keyboard.up("KeyA");
      const o2 = (await st(page)).board;
      check(o2.ox >= -3.51 && o2.ox < o1.ox - 2, "A steers left and stops at the edge (" + o2.ox + ")");
      // BURST: R once (a tap)
      await sleep(400);
      const br = await page.evaluate(() => window.__platy.state().svc.abilities.scream);
      await page.keyboard.press("KeyR");
      await sleep(300);
      const br2 = await page.evaluate(() => window.__platy.state().svc.abilities.scream);
      check(br && br2 && br2.fired === br.fired + 1 && br2.cd > 5, "one tap on R fires the BURST (fired " + (br && br.fired) + " -> " + (br2 && br2.fired) + ", cooldown " + (br2 && br2.cd.toFixed(1)) + ")");
      for (const h of ["galaxies", "giants", "blackhole"]) {
        await page.evaluate((n) => window.__platy.mg.skipTo(n), h);
        await playing(page, h === "blackhole" ? "giants" : h);
        if (h === "blackhole") {
          // the black hole pulls: no input for 1.4 s -> the board drifts towards it
          const bh = await st(page);
          await sleep(1400);
          const bh2 = await st(page);
          const hole = bh.holes[0];
          check(!!hole && Math.sign(bh2.board.ox - bh.board.ox) === Math.sign(hole.ox) && Math.abs(bh2.board.ox - bh.board.ox) > 1, "the black hole pulls the board towards it (" + bh.board.ox + " -> " + bh2.board.ox + ", hole at " + (hole && hole.ox) + ", " + (hole && hole.a) + " m ahead)");
          await shot(page, "blackhole-pull");
        }
        const r = await hookCheck(page, h, { wait: h === "blackhole" ? 300 : 2200 });
        if (h === "galaxies") check(r.s.quota === 18 && r.s.halo === 12 && r.s.totalTurned === 30, "galaxies: quota 18, the halo of 12 star-platypie, 30 turned before");
        if (h === "giants") check(r.s.quota === 12 && r.s.totalTurned === 48, "giants: quota 12, 48 turned before");
        if (h === "blackhole") check(r.s.stage === 2, "blackhole: still the giants stage");
      }
      // zap a galaxy to see the swirl (seam: zap the first live galaxy)
      await page.evaluate(() => window.__platy.mg.skipTo("galaxies"));
      await playing(page, "galaxies");
      await sleep(600);
      await page.evaluate(() => { const L = window.__platy.ctx.debug.mg5; const t = L.tk.targets.filter((x) => x.alive).sort((a, b) => ((a.data.slot.s - L.board.s + 2 * L.space.rail.L) % L.space.rail.L) - ((b.data.slot.s - L.board.s + 2 * L.space.rail.L) % L.space.rail.L))[0]; if (t) L.tk.zap(t, 3); });
      await sleep(900);
      await shot(page, "galaxy-swirl");
      await page.evaluate(() => window.__platy.mg.skipTo("universe"));
      await waitFor(page, () => window.__platy.state().step === "universe", 15000, "universe");
      await sleep(3500);
      await hookCheck(page, "universe-a", { noObjective: true, wait: 10 });
      await sleep(4000);
      await hookCheck(page, "universe-b", { noObjective: true, wait: 10 });
      await waitFor(page, () => { const e = document.querySelector(".cine-card"); return e && getComputedStyle(e).opacity > 0.5 && /PLATYPUS/.test(e.textContent); }, 30000, "end card");
      await shot(page, "endcard");
      const m = await waitFor(page, () => window.__platy.state().mode === "menu", 40000, "menu");
      check(!!m, "the finale ends in the menu");
      const mg = await page.evaluate(() => window.__platy.mg.state());
      check(mg.beaten[4] === true, "M5 beaten");
      await d.bctx.close();
    }

    // ======================================================================================== play (the bot)
    let busiest = { calls: 0, triangles: 0, where: "" };
    if (run("play")) {
      log("== play: a bot through real input only (W/A/S/D steer, F held, R taps, Enter to skip the intro)");
      const d = await device("play");
      const page = d.page;
      await waitFor(page, () => window.__platy.online.mgBoardsOn && window.__platy.state().online.enabled, 15000, "boards on");
      await page.evaluate(() => window.__platy.online.claimName("Space Bot"));
      check(await startFromMenu(page), "M5 starts from the menu");
      await waitFor(page, () => window.__platy.state().step === "intro" && window.__platy.state().cinema.playing, 20000, "intro");
      await sleep(1500);
      await page.keyboard.down("Enter"); await sleep(1400); await page.keyboard.up("Enter");
      check(!!(await playing(page, "stars")), "holding Enter skips the intro and the stars stage starts");
      const s1 = await st(page);
      check(s1.turned === 1 && !s1.run.assisted, "the skipped intro still turned the demo star (1 / 30); the run is not assisted");
      let shots = { galaxies: false, giants: false };
      const res = await bot(page, (s) => {
        const r = s.render;
        if (r.calls > busiest.calls || r.triangles > busiest.triangles) busiest = { calls: Math.max(busiest.calls, r.calls), triangles: Math.max(busiest.triangles, r.triangles), where: s.stageName + " " + s.turned + "/" + s.quota };
        if (!shots[s.stageName] && s.stageName !== "stars" && s.turned >= 3) { shots[s.stageName] = true; shot(page, "play-" + s.stageName); }
      });
      log("  bot: " + JSON.stringify(res));
      check(res.ok, "the bot turned the universe through real input (" + res.why + ", " + res.secs + " s, bonks " + res.bonks + ", boosts " + res.boosts + ")");
      check(busiest.calls < 150 && busiest.triangles < 250000, "busiest moment: " + busiest.calls + " calls / " + busiest.triangles + " tris (" + busiest.where + ")");
      await waitFor(page, () => window.__platy.state().step === "universe", 20000, "finale");
      await sleep(6000);
      const fr = await st(page);
      check(fr.render.calls < 150 && fr.render.triangles < 250000, "the finale (40k points) is in budget: " + fr.render.calls + " calls / " + fr.render.triangles + " tris");
      await shot(page, "finale-play");
      const ec = await waitFor(page, () => { const e = document.querySelector(".cine-card"); return e && getComputedStyle(e).opacity > 0.5 && /UNIVERSE IS A PLATYPUS/.test(e.textContent); }, 40000, "the end card");
      check(!!ec, "the end card: THE UNIVERSE IS A PLATYPUS.");
      const card = await waitFor(page, () => { const s = window.__platy.state(); return s.mode === "menu" && document.getElementById("runCard").classList.contains("on"); }, 30000, "menu + run card");
      check(!!card, "the end card -> the menu (minigames section) with the run card");
      await waitFor(page, () => { const r = window.__platy.state().run.result; return r && r.rank !== undefined; }, 10000, "rank");
      const r = await page.evaluate(() => window.__platy.state().run.result);
      const text = await page.evaluate(() => document.getElementById("runCard").textContent.replace(/\s+/g, " ").trim());
      await sleep(600);
      await shot(page, "result");
      const subs = await page.evaluate(() => window.__mockSubs);
      const sub = subs.find((x) => x.board === "platypus-m5");
      log("  result " + JSON.stringify(r) + " | card '" + text + "' | sub " + JSON.stringify(sub));
      check(r && r.mg === 5 && r.unit === "time" && r.value === r.ms && r.value > 60000 && !r.practice && r.pb, "the result: unit time, value = the run ms (" + (r && r.value) + "), not practice, a PB");
      check(!!sub && !!r && sub.low === true && sub.value === r.value && sub.value >= sub.min && sub.value <= sub.max, "board platypus-m5: lower is better, the same ms, inside the plausibility window");
      check(/MINIGAME 5/.test(text) && /TIME \d+:\d\d\.\d\d/.test(text), "the run card shows MINIGAME 5 and a TIME ('" + text + "')");
      const mg = await page.evaluate(() => window.__platy.mg.state());
      check(!!r && mg.beaten[4] === true && mg.unlocked[5] === true && mg.best[4] === r.value, "M5 beaten, its best saved, M6 unlocked");
      await d.bctx.close();
    }

    // ======================================================================================== fail / retry
    if (run("fail")) {
      log("== fail: it cannot be lost (pillows / black holes only slow you); retry = leave + start again = a fresh run");
      const d = await device("fail");
      const page = d.page;
      check(await startFromMenu(page), "M5 starts");
      await waitFor(page, () => window.__platy.state().cinema.playing, 20000, "intro");
      await page.keyboard.down("Enter"); await sleep(1400); await page.keyboard.up("Enter");
      await playing(page, "stars");
      // steer INTO the next asteroid pillow with real keys
      let bonked = false, boosted = false, minSpeed = 99, base = 0;
      const t0 = Date.now();
      while (Date.now() - t0 < 60000 && !bonked) {
        const s = await st(page);
        base = base || s.board.speed;
        const r = s.rocks.find((x) => x.a > 1 && x.a < 40);
        const wx = r ? r.ox : 0, wy = r ? r.oy : 0;
        await page.keyboard[wx - s.board.ox > 0.2 ? "down" : "up"]("KeyD"); await page.keyboard[wx - s.board.ox < -0.2 ? "down" : "up"]("KeyA");
        await page.keyboard[wy - s.board.oy > 0.2 ? "down" : "up"]("KeyW"); await page.keyboard[wy - s.board.oy < -0.2 ? "down" : "up"]("KeyS");
        if (s.board.bonk) {
          bonked = true; boosted = s.board.boost;
          for (let i = 0; i < 8; i++) { const q = await st(page); minSpeed = Math.min(minSpeed, q.board.speed); await sleep(80); }
          await shot(page, "bonk");
        }
        await sleep(50);
      }
      for (const k of ["KeyD", "KeyA", "KeyW", "KeyS"]) await page.keyboard.up(k);
      const sb = await st(page);
      check(bonked, "flying into an asteroid pillow bonks");
      check(minSpeed < base * (boosted ? 1.4 : 1) * 0.9 && sb.mode === "level" && sb.step === "stars" && !sb.svc.health, "the bonk only slows the board (" + base + (boosted ? " x1.4 boost" : "") + " -> " + minSpeed + " m/s): no hearts, no game over, still playing");
      // retry: leave mid-run and start again from the circle
      const ms0 = sb.run.ms;
      await page.evaluate(() => document.getElementById("menuBtn") && document.getElementById("menuBtn").click());
      await waitFor(page, () => document.getElementById("leaveDlg").classList.contains("on"), 5000, "leave dialog");
      const paused = await page.evaluate(() => window.__platy.state().mg.paused);
      check(paused === true, "the leave dialog pauses the minigame");
      await shot(page, "leave");
      await sleep(900);
      await page.evaluate(() => document.getElementById("leaveGo").click());
      check(!!(await waitFor(page, () => window.__platy.state().mode === "menu", 20000, "menu")), "Leave -> back to the minigames");
      await sleep(800);
      check(await startFromMenu(page), "the M5 circle starts it again");
      await waitFor(page, () => window.__platy.state().step === "intro" && window.__platy.state().cinema.playing, 20000, "intro 2");
      await page.keyboard.down("Enter"); await sleep(1400); await page.keyboard.up("Enter");
      await playing(page, "stars");
      const s2 = await st(page);
      check(s2.turned === 1 && s2.totalTurned === 1 && s2.lap === 1 && s2.run.ms < ms0 + 5000 && s2.run.ms < 30000, "a fresh run: 1 / 30 (the demo star), lap 1, the clock from 0 (" + (s2.run.ms / 1000).toFixed(1) + " s)");
      await d.bctx.close();
    }

    // ======================================================================================== skip
    if (run("skip")) {
      log("== skip: the final cutscene skipped still wins");
      const d = await device("skip");
      const page = d.page;
      check(await startFromMenu(page), "M5 starts");
      await waitFor(page, () => window.__platy.state().cinema.playing, 20000, "intro");
      await page.evaluate(() => window.__platy.mg.skipTo("giants"));
      await playing(page, "giants");
      await page.evaluate(() => { const L = window.__platy.ctx.debug.mg5; for (const t of L.tk.targets) if (t.alive) L.tk.zap(t, 9); });
      await waitFor(page, () => window.__platy.state().step === "universe" && window.__platy.state().cinema.playing, 15000, "finale");
      await sleep(1500);
      await page.keyboard.down("Enter"); await sleep(1400); await page.keyboard.up("Enter");
      const ok = await waitFor(page, () => window.__platy.state().step === "done", 8000, "done");
      check(!!ok, "holding Enter skips the finale into the same win()");
      const s = await st(page);
      check(s.morphK >= 0.99, "the skipped finale still shows the finished platypus constellation (k " + s.morphK + ")");
      await sleep(800);
      await shot(page, "skip-done");
      check(!!(await waitFor(page, () => window.__platy.state().mode === "menu", 30000, "menu")), "back in the menu");
      const r = await page.evaluate(() => window.__platy.state().run.result);
      check(r && r.mg === 5 && r.practice === true && r.pb === false, "a seam-assisted run is practice: no PB, not submitted");
      const subs = await page.evaluate(() => window.__mockSubs);
      check(!subs.some((x) => x.board === "platypus-m5"), "nothing was sent to the board");
      const mg = await page.evaluate(() => window.__platy.mg.state());
      check(mg.beaten[4] === true, "the win is recorded (beaten)");
      await d.bctx.close();
    }

    // ======================================================================================== phone
    if (run("phone")) {
      log("== phone 390x844 touch");
      const d = await device("phone", { viewport: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } });
      const page = d.page;
      check(await startFromMenu(page), "M5 starts from the menu on a phone");
      await waitFor(page, () => window.__platy.state().step === "intro" && window.__platy.state().cinema.playing, 20000, "intro");
      await sleep(3500);
      await hookCheck(page, "intro", { noObjective: true, wait: 10 });
      await playing(page, "stars");
      await hookCheck(page, "stars");
      const btn = await page.evaluate(() => {
        const r = (id) => { const e = document.getElementById(id); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, vis: getComputedStyle(e).display !== "none" && getComputedStyle(e).visibility !== "hidden" && b.width > 0 }; };
        const o = document.getElementById("objective").getBoundingClientRect();
        return { fire: r("btnFire"), scream: r("btnScream"), jump: r("btnJump"), obj: { x: o.x, w: o.width, r: o.right }, W: innerWidth, H: innerHeight, touch: document.body.classList.contains("touch") };
      });
      log("  buttons " + JSON.stringify(btn));
      const inside = (b) => b && b.vis && b.x >= 0 && b.y >= 0 && b.x + b.w <= btn.W && b.y + b.h <= btn.H && b.w >= 44;
      check(inside(btn.fire) && inside(btn.scream), "the Zap and Burst buttons are on screen and thumb-sized");
      check(btn.fire.x > btn.W * 0.45 && btn.scream.x > btn.W * 0.45, "the buttons sit right of the move stick (the left 45 %)");
      check(!btn.jump || !btn.jump.vis, "no Jump button (nothing to jump in space)");
      check(btn.obj.x >= 0 && btn.obj.r <= btn.W + 1, "the objective fits the phone width");
      // the stick steers: a finger dragged right + up in the left half
      const o0 = (await st(page)).board;
      const sx = 90, sy = btn.H - 140;
      const cdp = await page.target().createCDPSession();
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: sx, y: sy, id: 1 }] });
      for (let i = 1; i <= 6; i++) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: sx + i * 9, y: sy - i * 6, id: 1 }] }); await sleep(40); }
      await sleep(900);
      await shot(page, "stick");
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      const o1 = (await st(page)).board;
      check(o1.ox > o0.ox + 1 && o1.oy > o0.oy + 0.3, "the touch stick steers right and up (" + o0.ox + "," + o0.oy + " -> " + o1.ox + "," + o1.oy + ")");
      // holding Zap zaps the locked star
      await waitFor(page, () => window.__platy.state().lock, 15000, "lock");
      const a0 = (await st(page)).turned;
      const fb = btn.fire;
      await page.touchscreen.touchStart(fb.x + fb.w / 2, fb.y + fb.h / 2); await sleep(900); await page.touchscreen.touchEnd();
      await sleep(200);
      const a1 = (await st(page)).turned;
      check(a1 > a0, "holding the Zap button on touch zaps (" + a0 + " -> " + a1 + ")");
      await shot(page, "touchzap");
      for (const h of ["galaxies", "giants", "blackhole"]) {
        await page.evaluate((n) => window.__platy.mg.skipTo(n), h);
        await playing(page, h === "blackhole" ? "giants" : h);
        await hookCheck(page, h, { wait: 2200 });
      }
      await page.evaluate(() => window.__platy.mg.skipTo("universe"));
      await waitFor(page, () => window.__platy.state().step === "universe", 15000, "universe");
      await sleep(8500);
      await hookCheck(page, "universe", { noObjective: true, wait: 10 });
      await d.bctx.close();
    }

    // ======================================================================================== after
    if (run("nosteer")) {
      log("== nosteer: hold the mouse button, never steer");
      const d = await device("nosteer");
      const page = d.page;
      await page.evaluate(() => { window.__platy.mg.unlockAll(); window.__platy.startMinigame(5); });
      await waitFor(page, () => window.__platy.state().step === "intro" && window.__platy.state().cinema.playing, 30000, "intro");
      await sleep(1500);
      await page.evaluate(() => window.__platy.mg.skipTo("galaxies"));
      await playing(page, "galaxies");
      const c0 = await page.evaluate(() => window.__platy.mg5.cone());
      await page.mouse.move(640, 330); await page.mouse.down();
      const g = await waitFor(page, () => window.__platy.state().step === "giants", 200000, "galaxies done without steering");
      const sg = await st(page);
      log("  galaxies done: " + !!g + " (lap " + sg.lap + ", cone " + c0 + ")");
      check(!!g, "a player who never steers finishes the galaxies (lap assist)");
      const u = await waitFor(page, () => ["universe", "done"].includes(window.__platy.state().step), 200000, "giants done without steering");
      check(!!u, "... and the cosmic giants");
      await page.mouse.up();
      if (run("finale") || !ONLY) {
        await sleep(9000);
        await shot(page, "finale-shape");
        const v = await vis(page);
        check(v.glMean > 0.06, "the finale constellation is on screen (not black)");
      }
      await d.bctx.close();
    }

    if (run("after")) {
      log("== after: a story level after the minigame looks and plays as before");
      const d = await device("after");
      const page = d.page;
      check(await startFromMenu(page), "M5 starts");
      await waitFor(page, () => window.__platy.state().cinema.playing, 20000, "intro");
      await page.evaluate(() => window.__platy.mg.skipTo("giants"));
      await playing(page, "giants");
      await sleep(1500);
      await page.evaluate(() => window.__platy.quit());
      await waitFor(page, () => window.__platy.state().mode === "menu", 30000, "menu");
      await sleep(800);
      const M = await page.evaluate(() => { const d = window.__platy; return { inScene: !!d.scene.getObjectByName("mg5space"), q: d.platypus.group.quaternion.toArray(), fov: d.camera.fov }; });
      log("  after exit " + JSON.stringify(M));
      check(!M.inScene, "nothing of M5 is left in the scene");
      await page.evaluate(() => { window.__platy.unlockAll(); });
      const ok = await page.evaluate(() => window.__platy.startLevel(16));
      await waitFor(page, () => { const s = window.__platy.state(); return s.mode === "level" && s.levelN === 16; }, 30000, "L16");
      await sleep(5000);
      const L = await page.evaluate(() => { const d = window.__platy; return { step: d.state().step, scripted: d.player.scripted, rot: d.platypus.group.rotation.toArray().slice(0, 3), taken: d.state().cam.taken, fov: d.camera.fov, inScene: !!d.scene.getObjectByName("mg5space") }; });
      log("  L16 " + JSON.stringify(L));
      check(!!ok && L.step && L.step !== "boot" && !L.inScene, "Level 16 starts after the minigame (step " + L.step + ")");
      check(!L.scripted && Math.abs(L.rot[0]) < 0.15 && Math.abs(L.rot[2]) < 0.15, "the platypus is a normal walking platypus again (no board roll / pitch left, not scripted)");
      await sleep(1500);
      const v = await vis(page);
      check(v.glMean > 0.03 && v.glStd > 0.02, "Level 16 is not black (" + v.glMean.toFixed(3) + ")");
      await shot(page, "l16-after");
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
