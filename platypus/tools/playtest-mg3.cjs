// playtest-mg3.cjs - MINIGAME 3 "PLANET PLATYPUS (AND THE MOON)" (MINIGAMES.md Part B M3) end to end in a headless browser.
// Serves the repo root like platyfy.com; the relay answers 404 and ../platyfy-online.js is an in-page MOCK (the boards
// are recorded in window.__mockSubs), exactly as tools/playtest-mg1.cjs does.
//   node tools/playtest-mg3.cjs                 everything
//   node tools/playtest-mg3.cjs --only=hooks    one part: menu, hooks, play, fail, skip, phone
// Parts:
//   menu   M3 locked on a fresh save, unlocked by the debug seam, started FROM THE MENU by clicking its circle
//   hooks  every skipTo hook: objective, no black screen (visible()), draw calls + triangles (< 150 / < 250k), screenshots
//   play   a BOT plays the whole minigame through REAL INPUT only (W/A/S/D + F held + R taps + Space, steering by the state
//          it reads): Enter-held intro skip -> 6 planet cores (dodging meteors) -> the Earth morph -> the Moon (float-jumps
//          from rock to rock) -> 5 moon cores -> the Moon morph -> the end card -> the menu; then the board submission
//          (platypus-m3, lower is better, the run ms inside the plausibility window), the result card, M4 unlocked.
//          The busiest moment's draw calls / triangles are measured on the way.
//   fail   Earth: lose every heart -> the checkpoint, the cores stay turned, the clock keeps running, meteors slower after
//          3 tries; Moon: floating off the edge -> back on safe ground with one heart less; then lose every heart there
//   skip   the final cutscene skipped (hold Enter) still ends in the menu with the win recorded (practice: no board)
//   phone  390 x 844 touch: Fire / Burst / Jump buttons, the objective, a held Fire button charges a core, nothing black
// Screenshots: tools/shots/mg3-<hook>-<w>x<h>.png (READ them).
const http = require("http"), fs = require("fs"), path = require("path");
const puppeteer = require(path.join(__dirname, "..", "..", "node_modules", "puppeteer"));
const SITE = path.join(__dirname, "..", "..");
const SHOTS = path.join(__dirname, "shots");
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".json": "application/json" };
const ONLY = (process.argv.find((a) => a.startsWith("--only=")) || "").split("=")[1] || "";
const run = (name) => (!ONLY && name !== "moonbot") || ONLY.split(",").includes(name);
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
  if (!ONLY) for (const f of fs.readdirSync(SHOTS)) if (f.startsWith("mg3-")) fs.unlinkSync(path.join(SHOTS, f));
  const srv = await serve();
  const PORT = srv.address().port, URL0 = "http://127.0.0.1:" + PORT + "/platypus/";
  const browser = await puppeteer.launch({ headless: true, defaultViewport: { width: 1280, height: 720 },
    args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required", "--mute-audio"] });
  const wd = setTimeout(async () => { log("WATCHDOG"); try { await browser.close(); } catch (_) {} process.exit(2); }, 1700000);
  const errors = [];
  let W = 1280, H = 720;
  const shot = async (page, name) => { try { await page.screenshot({ path: path.join(SHOTS, "mg3-" + name + "-" + W + "x" + H + ".png") }); } catch (e) { /* closed */ } };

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
    await sleep(o.wait || 1200);
    let v = await vis(page);
    for (let k = 0; k < 3 && v.cover >= 0.05; k++) { await sleep(1000); v = await vis(page); }
    const s = await st(page), r = s.render;
    const obj = await page.evaluate(() => { const e = document.getElementById("objective"); return e && e.classList.contains("on") ? e.textContent.trim() : ""; });
    log("  [" + name + "] step " + s.step + " part " + s.part + " world " + s.world + " turned " + s.turned + "/" + s.total + " | calls " + r.calls + " tris " + r.triangles + " | luma " + v.glMean.toFixed(3) + "/" + v.glStd.toFixed(3) + " cover " + v.cover.toFixed(2) + " | obj: " + obj);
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
    const ok = await page.evaluate(() => { const b = document.querySelector('#mgs .mgc[data-m="3"]'); if (!b || b.disabled) return false; b.click(); return true; });
    return ok && !!(await waitFor(page, () => { const s = window.__platy.state(); return s.mode === "level" && s.levelN === 103; }, 75000, "M3 running"));
  }
  const playing = (page, steps) => waitFor(page, (st) => { const s = window.__platy.state(); return st.includes(s.step) && !s.cinema.playing && s.player.enabled && s.cinema.faded < 0.05; }, 60000, "playing " + steps.join("/"), steps);
  const holdEnter = async (page) => { await page.keyboard.down("Enter"); await sleep(1400); await page.keyboard.up("Enter"); };

  // ---- the bot: REAL input only (keys). Earth: walk to the nearest core, hold F within reach, dodge the red circles,
  // tap R when a meteor aims close and the BURST is ready. Moon: follow the green stepping-stone marker the game shows,
  // float-jump (Space) toward the next stone, hold F at the core.
  async function bot(page, each, o) {
    o = o || {};
    const keys = new Set();
    const set = async (k, on) => { if (on && !keys.has(k)) { keys.add(k); await page.keyboard.down(k); } else if (!on && keys.has(k)) { keys.delete(k); await page.keyboard.up(k); } };
    const t0 = Date.now();
    let lastTurned = -1, turnedT = Date.now(), logT = 0, lastX = 1e9, lastZ = 1e9, lastT = Date.now(), jumps = 0, detourT = 0, side = 1, lastBurst = 0, why = "timeout", jumpT = 0;
    const steer = async (s, wantX, wantZ, move) => {
      const L = Math.hypot(wantX, wantZ) || 1;
      const dx = wantX / L, dz = wantZ / L, sy = Math.sin(s.cam.yaw), cy = Math.cos(s.cam.yaw);
      const iy = dx * sy + dz * cy, ix = -dx * cy + dz * sy;
      await set("KeyW", move && iy > 0.38); await set("KeyS", move && iy < -0.38);
      await set("KeyD", move && ix > 0.38); await set("KeyA", move && ix < -0.38);
    };
    for (;;) {
      const s = await st(page);
      if (each) each(s);
      if (o.until && o.until(s)) { why = "until"; break; }
      if (s.step === "earthmorph" || s.step === "moonmorph" || s.step === "done") { why = s.step; break; }
      if (Date.now() - t0 > (o.max || 600000)) break;
      const prog = s.turned + (s.part === "moon" ? 100 : 0);
      if (prog !== lastTurned) { lastTurned = prog; turnedT = Date.now(); } else if (Date.now() - turnedT > 150000) { why = "stalled"; await shot(page, "stalled"); break; }
      if (s.cinema.playing || !s.player.enabled) { for (const k of Array.from(keys)) await set(k, false); lastT = Date.now(); await sleep(150); continue; }
      const p = s.player;
      if (Date.now() - logT > 8000) { logT = Date.now(); log("  bot " + s.step + " " + s.turned + "/" + s.total + " hp " + s.hp + " deaths " + s.deaths + " at " + p.x.toFixed(1) + "," + p.y.toFixed(1) + "," + p.z.toFixed(1) + " target " + s.target + " stone " + JSON.stringify(s.stone) + " plat " + s.plat + " cores " + s.cores.filter((c) => c.alive).map((c) => c.i + ":" + c.charge).join(" ")); }
      const alive = s.cores.filter((c) => c.alive);
      if (s.part === "earth") {
        let best = null, bd = 1e9;
        for (const c of alive) { const d = Math.hypot(c.x - p.x, c.z - p.z); if (d < bd) { bd = d; best = c; } }
        if (!best) { await sleep(100); continue; }
        await set("KeyF", bd < 10.5);
        // a meteor aiming at me: step out (perpendicular-ish away from its centre); BURST if it is ready
        let threat = null;
        for (const m of s.meteors) if (Math.hypot(m.x - p.x, m.z - p.z) < 2.9 && m.t > 0.05) threat = m;
        if (threat && s.burstReady && Date.now() - lastBurst > 1500 && Math.random() < 0.5) { lastBurst = Date.now(); await page.keyboard.press("KeyR"); }
        let wantX = best.x - p.x, wantZ = best.z - p.z, move = bd > 5.5;
        if (threat) { wantX = p.x - threat.x + (best.x - p.x) * 0.05; wantZ = p.z - threat.z + (best.z - p.z) * 0.05; if (Math.hypot(wantX, wantZ) < 0.2) { wantX = 1; wantZ = 0; } move = true; }
        if (Date.now() < detourT) { const a = Math.atan2(wantX, wantZ) + side * 1.35; wantX = Math.sin(a); wantZ = Math.cos(a); }
        await steer(s, wantX, wantZ, move);
        if (Math.hypot(p.x - lastX, p.z - lastZ) > 0.3 || !move) { lastX = p.x; lastZ = p.z; lastT = Date.now(); jumps = 0; }
        else if (Date.now() - lastT > 1000) { jumps++; lastT = Date.now(); if (jumps % 3 === 0) { side = -side; detourT = Date.now() + 1400; } else await page.keyboard.press("Space"); }
      } else if (s.part === "moon") {
        const core = s.target >= 0 ? s.cores.find((c) => c.i === s.target) : null;
        if (!s.stone) {
          // on the core's platform (or no marker yet): walk to the core, hold F
          const c = core || alive[0];
          if (!c) { await sleep(100); continue; }
          const d = Math.hypot(c.x - p.x, c.z - p.z);
          await set("KeyF", d < 7 && Math.abs(c.y - p.y) < 1.9);
          await steer(s, c.x - p.x, c.z - p.z, d > 2.6);
        } else {
          await set("KeyF", false);
          const g = s.stone, d = Math.hypot(g.x - p.x, g.z - p.z);
          let wx = g.x - p.x, wz = g.z - p.z;
          if (Date.now() < detourT) { const a = Math.atan2(wx, wz) + side * 1.35; wx = Math.sin(a); wz = Math.cos(a); }
          await steer(s, wx, wz, d > 0.5 || !p.grounded);
          if (g.k > 0 && p.grounded && d < 6.2 && Date.now() - jumpT > 700) { jumpT = Date.now(); await page.keyboard.press("Space"); }
          // walking into a wall (the crater rim, a mesa side): walk round it
          if (Math.hypot(p.x - lastX, p.z - lastZ) > 0.3 || d < 0.6) { lastX = p.x; lastZ = p.z; lastT = Date.now(); }
          else if (Date.now() - lastT > 1200) { lastT = Date.now(); side = -side; detourT = Date.now() + 1800; }
        }
      }
      await sleep(60);
    }
    for (const k of Array.from(keys)) await set(k, false);
    const s = await st(page);
    return { why, secs: Math.round((Date.now() - t0) / 1000), deaths: s.deaths, turned: s.turned, total: s.total, step: s.step, part: s.part };
  }

  try {
    // ======================================================================================== menu
    if (run("menu")) {
      log("== menu: locked on a fresh save, unlocked by the seam, the circle starts it");
      const d = await device("menu");
      const page = d.page;
      const m0 = await page.evaluate(() => window.__platy.mg.state());
      check(m0.unlocked[2] === false, "M3 is locked on a fresh save");
      check(await startFromMenu(page), "unlock (seam) -> scroll -> click the M3 circle -> minigame 3 runs");
      const s = await st(page);
      check(s.mg.n === 3 || (s.levelOpts && s.levelOpts.mg === 3), "the engine runs it as minigame 3");
      await d.bctx.close();
    }

    // ======================================================================================== hooks
    if (run("hooks")) {
      log("== hooks (1280x720)");
      const d = await device("hooks");
      const page = d.page;
      check(await startFromMenu(page), "M3 starts from its menu circle");
      await waitFor(page, () => window.__platy.state().step === "intro" && window.__platy.state().cinema.playing, 20000, "intro");
      await sleep(3500);
      await hookCheck(page, "intro", { noObjective: true, wait: 10 });
      await sleep(7600);
      await hookCheck(page, "intro-core", { noObjective: true, wait: 10 });
      check(!!(await playing(page, ["earth"])), "the intro ends by itself and the Earth part starts");
      const e0 = await hookCheck(page, "earth");
      check(e0.s.total === 6 && e0.s.turned === 0 && e0.s.cores.length === 6 && e0.s.world === "mg3earth", "earth: 6 planet cores, none turned");
      // a meteor comes (wait for its red circle)
      const met = await waitFor(page, () => window.__platy.state().meteors.length > 0, 12000, "a meteor");
      check(!!met, "a meteor aims at the player");
      await sleep(700);
      await shot(page, "meteor");
      // views of each biome (the camera turned toward each core)
      for (let i = 0; i < 6; i++) {
        await page.evaluate((i) => { const L = window.__platy.ctx.debug.mg3, c = L.earth.CORES[i], r = Math.hypot(c.x, c.z), k = (r - 8) / r; window.__platy.tp(c.x * k, c.z * k, Math.atan2(c.x, c.z)); window.__platy.look(Math.atan2(c.x, c.z), 0.42); }, i);
        await sleep(900);
        await shot(page, "biome" + i);
      }
      for (const h of ["core6", "earthmorph", "moonintro", "moon", "moon5", "moonmorph"]) {
        await page.evaluate((n) => window.__platy.mg.skipTo(n), h);
        if (h === "earthmorph" || h === "moonmorph") {
          await sleep(h === "earthmorph" ? 10500 : 9500);
          const r = await hookCheck(page, h, { noObjective: true, wait: 10 });
          check(r.s.world === "mg3space" && (h === "earthmorph" ? r.s.morph.earth > 0.3 : r.s.morph.moon > 0.3), h + ": in space, the morph is under way (" + JSON.stringify(r.s.morph) + ")");
          if (h === "earthmorph") { await sleep(3500); await shot(page, "earthmorph-done"); }
          else { await sleep(5000); await shot(page, "moonmorph-orbit"); }
          if (h === "moonmorph") break;
          continue;
        }
        if (h === "moonintro") {
          await sleep(3000);
          const r = await hookCheck(page, h, { noObjective: true, wait: 10 });
          check(r.s.world === "mg3moon", "moonintro: on the Moon");
          continue;
        }
        await playing(page, [h]);
        const r = await hookCheck(page, h);
        if (h === "core6") check(r.s.turned === 5 && r.s.biomes.filter((x) => x).length === 5, "core6: five cores and five biomes already platypus");
        if (h === "moon") check(r.s.total === 5 && r.s.turned === 0 && r.s.gravity < 6 && !!r.s.stone, "moon: 5 moon cores, low gravity, a stepping-stone marker");
        if (h === "moon5") check(r.s.turned === 4 && r.s.target === 4, "moon5: four turned, the far rock is the target");
        if (h === "moon") {
          // views: the high rocks, the east rocks, the mesa
          for (const [n, x, z, yaw] of [["moon-north", -2, 24, 0], ["moon-east", 24, 6, 1.2], ["moon-mesa", 12, -16, 0.1]]) {
            await page.evaluate((x, z, yaw) => { window.__platy.tp(x, z, yaw); window.__platy.look(yaw, 0.35, 8); }, x, z, yaw);
            await sleep(900);
            await shot(page, n);
          }
        }
      }
      await waitFor(page, () => document.querySelector(".cine-card") && getComputedStyle(document.querySelector(".cine-card")).opacity > 0.5, 40000, "end card");
      await shot(page, "endcard");
      await inMenu(page);
      const sm = await st(page);
      check(sm.mode === "menu" && sm.mg.beaten[2] === true, "the finale ends in the menu with M3 beaten");
      await d.bctx.close();
    }

    // ======================================================================================== play (the bot)
    let busiest = { calls: 0, triangles: 0, where: "" };
    if (run("play")) {
      log("== play: a bot through real input only (W/A/S/D, F held, R taps, Space, Enter to skip the intro)");
      const d = await device("play");
      const page = d.page;
      await waitFor(page, () => window.__platy.online.mgBoardsOn && window.__platy.state().online.enabled, 15000, "boards on");
      await page.evaluate(() => window.__platy.online.claimName("Planet Bot"));
      check(await startFromMenu(page), "M3 starts from the menu");
      await waitFor(page, () => window.__platy.state().step === "intro" && window.__platy.state().cinema.playing, 20000, "intro");
      await sleep(1500);
      await holdEnter(page);
      check(!!(await playing(page, ["earth"])), "holding Enter skips the intro and the Earth part starts");
      const s1 = await st(page);
      check(s1.turned === 0 && !s1.run.assisted, "0 / 6, the run is not assisted");
      const meas = (s) => { const r = s.render; if (r.calls > busiest.calls || r.triangles > busiest.triangles) busiest = { calls: Math.max(busiest.calls, r.calls), triangles: Math.max(busiest.triangles, r.triangles), where: s.step + " " + s.turned + "/" + s.total }; };
      let shotHalf = false;
      const r1 = await bot(page, (s) => { meas(s); if (!shotHalf && s.cores.some((c) => c.alive && c.charge > 0.4 && c.charge < 0.9)) { shotHalf = true; shot(page, "play-charging"); } });
      log("  earth bot: " + JSON.stringify(r1));
      check(r1.why === "earthmorph", "the bot charged all 6 planet cores through real input (" + r1.why + ", " + r1.secs + " s, deaths " + r1.deaths + ")");
      const sb = await st(page);
      check(sb.biomes.every((x) => x === 1), "every biome turned platypus brown");
      log("  meteors popped by BURST: " + sb.popped + ", bursts " + sb.bursts);
      // the Earth morph plays by itself, then the Moon intro
      await sleep(11000);
      await shot(page, "play-earthmorph");
      check(!!(await playing(page, ["moon"])), "the Earth morph and the Moon intro play out and the Moon part starts");
      const sm = await st(page);
      check(sm.morph.earth > 0.99 && sm.world === "mg3moon" && sm.gravity < 6, "the Earth is a platypus (k " + sm.morph.earth + "), we are on the Moon in low gravity");
      let shotJump = false;
      const r2 = await bot(page, (s) => { meas(s); if (!shotJump && s.part === "moon" && s.player.y > 2.5 && !s.player.grounded) { shotJump = true; shot(page, "play-floatjump"); } });
      log("  moon bot: " + JSON.stringify(r2));
      check(r2.why === "moonmorph", "the bot float-jumped to all 5 moon cores and charged them (" + r2.why + ", " + r2.secs + " s, deaths " + r2.deaths + ")");
      check(busiest.calls < 150 && busiest.triangles < 250000, "busiest moment: " + busiest.calls + " calls / " + busiest.triangles + " tris (" + busiest.where + ")");
      await sleep(12000);
      await shot(page, "finale-play");
      const ec = await waitFor(page, () => { const e = document.querySelector(".cine-card"); return e && getComputedStyle(e).opacity > 0.5 && /PLATYPUSSES/.test(e.textContent); }, 40000, "the end card");
      check(!!ec, "the end card: THE EARTH AND THE MOON ARE PLATYPUSSES.");
      if (ec) await shot(page, "endcard-play");
      const card = await waitFor(page, () => { const s = window.__platy.state(); return s.mode === "menu" && document.getElementById("runCard").classList.contains("on"); }, 30000, "menu + run card");
      check(!!card, "the end card -> the menu (minigames section) with the run card");
      await waitFor(page, () => { const r = window.__platy.state().run.result; return r && r.rank !== undefined; }, 10000, "rank");
      const r = await page.evaluate(() => window.__platy.state().run.result);
      const text = await page.evaluate(() => document.getElementById("runCard").textContent.replace(/\s+/g, " ").trim());
      await sleep(600);
      await shot(page, "result");
      const subs = await page.evaluate(() => window.__mockSubs);
      const sub = subs.find((x) => x.board === "platypus-m3");
      log("  result " + JSON.stringify(r) + " | card '" + text + "' | sub " + JSON.stringify(sub));
      check(r && r.mg === 3 && r.unit === "time" && r.value === r.ms && r.value > 30000 && !r.practice && r.pb, "the result: unit time, value = the run ms (" + (r && r.value) + "), not practice, a PB");
      check(!!sub && sub.low === true && sub.value === r.value && sub.value >= sub.min && sub.value <= sub.max, "board platypus-m3: lower is better, the same ms, inside the plausibility window");
      check(/MINIGAME 3/.test(text) && /TIME \d+:\d\d\.\d\d/.test(text), "the run card shows MINIGAME 3 and a TIME ('" + text + "')");
      const mg = await page.evaluate(() => window.__platy.mg.state());
      check(mg.beaten[2] === true && mg.unlocked[3] === true && mg.best[2] === r.value, "M3 beaten, its best saved, M4 unlocked");
      await d.bctx.close();
    }

    // ======================================================================================== moonbot (debug only: --only=moonbot[,from=moon5])
    if (run("moonbot")) {
      const from = (process.argv.find((a) => a.startsWith("--from=")) || "--from=moon").split("=")[1];
      const d = await device("moonbot");
      const page = d.page;
      check(await startFromMenu(page), "M3 starts");
      await page.evaluate((f) => window.__platy.mg.skipTo(f), from);
      await playing(page, [from]);
      const r = await bot(page, null, { max: 240000 });
      log("  moon bot: " + JSON.stringify(r));
      check(r.why === "moonmorph", "moon bot from " + from + " (" + r.why + ", " + r.secs + " s, deaths " + r.deaths + ")");
      await d.bctx.close();
    }

    // ======================================================================================== fail
    if (run("fail")) {
      log("== fail: Earth hearts lost -> checkpoint, cores stay turned, clock runs, slower meteors after 3; Moon: float off -> safe ground");
      const d = await device("fail");
      const page = d.page;
      check(await startFromMenu(page), "M3 starts");
      await waitFor(page, () => window.__platy.state().cinema.playing, 20000, "intro");
      await holdEnter(page);
      await playing(page, ["earth"]);
      // turn one core (the seam zaps exactly as the fire button would), walk a little
      await page.evaluate(() => { const L = window.__platy.ctx.debug.mg3; L.tk.zap(L.coreT[0], 13); });
      await sleep(1500);
      await page.keyboard.down("KeyW"); await sleep(800); await page.keyboard.up("KeyW");
      const a = await st(page);
      const ms0 = a.run.ms;
      check(a.turned === 1 && a.cp === "e1", "one core turned, its checkpoint set (" + a.cp + ")");
      for (let i = 0; i < 3; i++) {
        await waitFor(page, () => window.__platy.ctx.player.invuln <= 0 && window.__platy.state().player.enabled, 6000, "mercy over");
        const d0 = await page.evaluate(() => window.__platy.ctx.checkpoint.deaths);
        const dead = await waitFor(page, (k) => { if (window.__platy.ctx.checkpoint.deaths > k) return true; if (!window.__platy.ctx.checkpoint.respawning) window.__platy.ctx.health.damage(99, "test"); return false; }, 6000, "death", d0);
        if (i === 0) { check(!!dead, "losing every heart starts the respawn"); await sleep(250); await shot(page, "fail-respawn"); }
        await waitFor(page, () => { const s = window.__platy.state(); return !window.__platy.ctx.checkpoint.respawning && s.player.enabled; }, 8000, "back");
        await sleep(600);
      }
      const b = await st(page);
      log("  after 3 deaths: " + JSON.stringify({ turned: b.turned, hp: b.hp, cp: b.cp, tries: b.tries, deaths: b.deaths, p: [b.player.x.toFixed(1), b.player.z.toFixed(1)], ms: b.run.ms, every: b.meteorEvery }));
      check(b.turned === a.turned, "the turned core stays turned (" + a.turned + " -> " + b.turned + ")");
      check(b.cp === "e1" && b.hp === 5, "back at the checkpoint with 5 hearts");
      check(b.run.ms > ms0 && b.run.running, "the run clock keeps running through respawns");
      check(b.tries >= 3 && b.meteorEvery > 2.5, "after 3 tries the meteors come slower (every " + b.meteorEvery + " s)");
      await shot(page, "fail-back");
      // the Moon: float off the edge
      await page.evaluate(() => window.__platy.mg.skipTo("moon"));
      await playing(page, ["moon"]);
      await sleep(800);
      const m0 = await st(page);
      await page.evaluate(() => { window.__platy.tp(0, 27.5, 0); window.__platy.look(0, 0.4); });
      await sleep(300);
      await page.keyboard.down("KeyW"); await sleep(1600); await page.keyboard.up("KeyW");
      await sleep(400);
      await shot(page, "fail-float-off");
      const back = await waitFor(page, () => { const s = window.__platy.state(); return s.player.enabled && s.player.y > -1 && s.hp < 5 && s.cinema.faded < 0.05; }, 10000, "back on the Moon");
      const m1 = await st(page);
      log("  moon fall: hp " + m0.hp + " -> " + m1.hp + " at " + m1.player.x.toFixed(1) + "," + m1.player.y.toFixed(1) + "," + m1.player.z.toFixed(1) + " safe " + JSON.stringify(m1.safe));
      check(!!back && m1.hp === m0.hp - 1 && Math.hypot(m1.player.x, m1.player.z) < 29.5, "floating off the Moon -> back on safe ground with one heart less");
      await shot(page, "fail-moon-back");
      await d.bctx.close();
    }

    // ======================================================================================== skip
    if (run("skip")) {
      log("== skip: the final cutscene skipped still wins");
      const d = await device("skip");
      const page = d.page;
      check(await startFromMenu(page), "M3 starts");
      await waitFor(page, () => window.__platy.state().cinema.playing, 20000, "intro");
      await page.evaluate(() => window.__platy.mg.skipTo("moon5"));
      await playing(page, ["moon5"]);
      await page.evaluate(() => { const L = window.__platy.ctx.debug.mg3; L.tk.zap(L.coreT[4], 9); });
      await waitFor(page, () => window.__platy.state().step === "moonmorph" && window.__platy.state().cinema.playing, 15000, "finale");
      await sleep(1500);
      await holdEnter(page);
      const ok = await waitFor(page, () => window.__platy.state().step === "done", 8000, "done");
      check(!!ok, "holding Enter skips the finale into the same win()");
      const s = await st(page);
      check(s.morph.moon === 1 && s.morph.earth === 1, "the skipped finale leaves both platypusses morphed");
      check(!!(await waitFor(page, () => window.__platy.state().mode === "menu", 30000, "menu")), "back in the menu");
      const r = await page.evaluate(() => window.__platy.state().run.result);
      check(r && r.mg === 3 && r.practice === true && r.pb === false, "a seam-assisted run is practice: no PB, not submitted");
      const subs = await page.evaluate(() => window.__mockSubs);
      check(!subs.some((x) => x.board === "platypus-m3"), "nothing was sent to the board");
      const mg = await page.evaluate(() => window.__platy.mg.state());
      check(mg.beaten[2] === true, "the win is recorded (beaten)");
      await d.bctx.close();
    }

    // ======================================================================================== phone
    if (run("phone")) {
      log("== phone 390x844 touch");
      const d = await device("phone", { viewport: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } });
      const page = d.page;
      check(await startFromMenu(page), "M3 starts from the menu on a phone");
      await waitFor(page, () => window.__platy.state().step === "intro" && window.__platy.state().cinema.playing, 20000, "intro");
      await sleep(4000);
      await hookCheck(page, "intro", { noObjective: true, wait: 10 });
      for (const h of ["earth", "core6", "moon", "moon5"]) {
        await page.evaluate((n) => window.__platy.mg.skipTo(n), h);
        await playing(page, [h]);
        await hookCheck(page, h);
        if (h === "earth") {
          const btn = await page.evaluate(() => {
            const r = (id) => { const e = document.getElementById(id); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, vis: getComputedStyle(e).display !== "none" && getComputedStyle(e).visibility !== "hidden" && b.width > 0 }; };
            const o = document.getElementById("objective").getBoundingClientRect();
            const stick = document.getElementById("stick"); const sb = stick ? stick.getBoundingClientRect() : null;
            return { fire: r("btnFire"), scream: r("btnScream"), jump: r("btnJump"), obj: { x: o.x, w: o.width, r: o.right }, stick: sb ? { x: sb.x, y: sb.y, w: sb.width, h: sb.height } : null, W: innerWidth, H: innerHeight };
          });
          log("  buttons " + JSON.stringify(btn));
          const inside = (b) => b && b.vis && b.x >= 0 && b.y >= 0 && b.x + b.w <= btn.W && b.y + b.h <= btn.H && b.w >= 44;
          check(inside(btn.fire) && inside(btn.scream) && inside(btn.jump), "the Fire (ZAP), Scream (BURST) and Jump buttons are on screen and thumb-sized");
          check(btn.obj.x >= 0 && btn.obj.r <= btn.W + 1, "the objective fits the phone width");
          // hold the Fire button next to a core: it charges
          await page.evaluate(() => { const L = window.__platy.ctx.debug.mg3, c = L.earth.CORES[0]; window.__platy.tp(c.x + 0.5, c.z - 4.5, 0); });
          await sleep(400);
          const fb = btn.fire;
          await page.touchscreen.touchStart(fb.x + fb.w / 2, fb.y + fb.h / 2); await sleep(1600);
          await shot(page, "touchzap");
          await page.touchscreen.touchEnd();
          await sleep(100);
          const c1 = (await st(page)).cores[0];
          check(c1.charge > 0.2, "holding the Fire button on touch charges the core (" + c1.charge + ")");
        }
        if (h === "moon") {
          const y0 = (await st(page)).player.y;
          const jb = await page.evaluate(() => { const b = document.getElementById("btnJump").getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; });
          await page.touchscreen.tap(jb.x, jb.y);
          const up = await waitFor(page, (y0) => window.__platy.state().player.y > y0 + 2.5, 3000, "float jump", y0);
          check(!!up, "the touch Jump button float-jumps high on the Moon");
          await shot(page, "touchjump");
        }
      }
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
