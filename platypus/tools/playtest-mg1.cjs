// playtest-mg1.cjs - MINIGAME 1 "ZAP THE ARMY" (MINIGAMES.md Part B M1) end to end in a headless browser.
// Serves the repo root like platyfy.com; the relay answers 404 and ../platyfy-online.js is an in-page MOCK (the boards
// are recorded in window.__mockSubs), exactly as tools/playtest-mgengine.cjs does.
//   node tools/playtest-mg1.cjs                 everything
//   node tools/playtest-mg1.cjs --only=hooks    one part: menu, hooks, play, fail, skip, phone, l16
// Parts:
//   menu   M1 locked on a fresh save, unlocked by the debug seam, started FROM THE MENU by clicking its circle
//   hooks  every skipTo hook: objective, marker, no black screen (visible()), draw calls + triangles (< 150 / < 250k)
//   play   a BOT plays the whole minigame through REAL INPUT only (keys W/A/S/D + F held + R taps, steering by the
//          state it reads): start -> 38 / 38 -> the finale -> the end card -> the menu; then the board submission
//          (platypus-m1, lower is better, a time in ms within the plausibility window), the result card, M2 unlocked.
//          The busiest moment's draw calls / triangles are measured on the way.
//   fail   lose every heart -> the zone checkpoint, the turned stay turned, the clock keeps running, assist after 3
//   skip   the final cutscene skipped (hold Enter) still ends in the menu with the win recorded
//   phone  390 x 844 touch: the Fire / Scream buttons, the objective, nothing black or cut off
//   l16    Level 16 after the minigame still looks and plays as before (night, searchlights, doors, tanks, combat)
// Screenshots: tools/shots/mg1-<hook>-<w>x<h>.png (READ them).
const http = require("http"), fs = require("fs"), path = require("path");
const puppeteer = require(path.join(__dirname, "..", "..", "node_modules", "puppeteer"));
const SITE = path.join(__dirname, "..", "..");
const SHOTS = path.join(__dirname, "shots");
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".json": "application/json" };
const ONLY = (process.argv.find((a) => a.startsWith("--only=")) || "").split("=")[1] || "";
const run = (name) => (!ONLY && name !== "probe") || ONLY.split(",").includes(name);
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
  if (!ONLY) for (const f of fs.readdirSync(SHOTS)) if (f.startsWith("mg1-")) fs.unlinkSync(path.join(SHOTS, f));
  const srv = await serve();
  const PORT = srv.address().port, URL0 = "http://127.0.0.1:" + PORT + "/platypus/";
  const browser = await puppeteer.launch({ headless: true, defaultViewport: { width: 1280, height: 720 },
    args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required", "--mute-audio"] });
  const wd = setTimeout(async () => { log("WATCHDOG"); try { await browser.close(); } catch (_) {} process.exit(2); }, 1500000);
  const errors = [];
  let W = 1280, H = 720;
  const shot = async (page, name) => { try { await page.screenshot({ path: path.join(SHOTS, "mg1-" + name + "-" + W + "x" + H + ".png") }); } catch (e) { /* closed */ } };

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
  const render = async (page) => { await sleep(250); const s = await st(page); return s.render; };
  // the HUD + scene check at a hook: not black, not covered, objective on, budget
  async function hookCheck(page, name, o) {
    o = o || {};
    await sleep(o.wait || 1200);
    let v = await vis(page);
    for (let k = 0; k < 3 && v.cover >= 0.05; k++) { await sleep(1000); v = await vis(page); } // a fade still clearing
    const s = await st(page), r = s.render;
    const obj = await page.evaluate(() => { const e = document.getElementById("objective"); return e && e.classList.contains("on") ? e.textContent.trim() : ""; });
    log("  [" + name + "] step " + s.step + " zone " + s.zoneName + " turned " + s.turned + " alive " + s.alive.length + " | calls " + r.calls + " tris " + r.triangles + " | luma " + v.glMean.toFixed(3) + "/" + v.glStd.toFixed(3) + " cover " + v.cover.toFixed(2) + " | obj: " + obj);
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
    const ok = await page.evaluate(() => { const b = document.querySelector('#mgs .mgc[data-m="1"]'); if (!b || b.disabled) return false; b.click(); return true; });
    return ok && !!(await waitFor(page, () => { const s = window.__platy.state(); return s.mode === "level" && s.levelN === 101; }, 75000, "M1 running"));
  }
  const introOver = (page) => waitFor(page, () => { const s = window.__platy.state(); return s.step === "gate" && !s.cinema.playing && s.player.enabled; }, 60000, "intro over");

  // ---- the bot: REAL input only. Reads the state, holds W/A/S/D (relative to the camera, as the game maps them),
  // holds F to zap (with keys the aim snaps to the nearest target in 60% of the range), taps R to BURST. Paths: the
  // barracks corridor (door -> far door) and the HQ stairs (door -> stairs -> landing -> corridor -> office).
  // (the card table blocks the middle of the corridor at z 51.5..52.9: round it on its west side)
  const BARR = [[-8, 37.4], [-8, 41.5], [-8, 50.6], [-9.9, 51.4], [-9.9, 53.2], [-8, 54.2], [-8, 61.3], [-8, 66]];
  const HQP = [[4, 82.6], [4, 86.2], [4, 88.4], [4.2, 94.2], [9, 94.2], [11.7, 92.8], [12.2, 89.6]];
  function nextOnPath(path, p, goalI) {
    // the point after the nearest one, never past goalI
    let bi = 0, bd = 1e9;
    for (let i = 0; i <= goalI; i++) { const d = Math.hypot(path[i][0] - p.x, path[i][1] - p.z); if (d < bd) { bd = d; bi = i; } }
    // past the nearest point (along the next segment) or on it: head for the next one
    if (bi < goalI) { const ax = path[bi + 1][0] - path[bi][0], az = path[bi + 1][1] - path[bi][1]; if (bd < 1.3 || (p.x - path[bi][0]) * ax + (p.z - path[bi][1]) * az > 0) bi++; }
    return { x: path[bi][0], z: path[bi][1] };
  }
  function plan(s) {
    const p = s.player, inBarr = p.x > -13.2 && p.x < -2.8 && p.z > 40.5 && p.z < 63.5;
    let goal = null, zap = false;
    if (s.goTo) goal = { x: s.goTo.x, z: s.goTo.z + (s.goTo.next === "motorpool" || s.goTo.next === "yard" ? 3 : 0) };
    else {
      let best = null, bd = 1e9;
      for (const t of s.alive) { if (t.zone !== s.zone && t.zone > s.zone) continue; const d = Math.hypot(t.x - p.x, t.z - p.z) + (t.y - p.y > 1.5 ? 30 : 0); if (d < bd) { bd = d; best = t; } }
      if (!best) return { goal: null, zap: false };
      goal = { x: best.x, z: best.z, y: best.y, t: best };
      zap = true;
    }
    // upstairs in HQ but the next one is downstairs: back down the HQ path first
    if (p.y > 2.2 && !(goal.y !== undefined && goal.y > 2) && !(goal.t && goal.t.kind === "general")) return { goal: nextOnPath(HQP.slice().reverse(), p, HQP.length - 1), zap: false, path: true };
    // the general's office is upstairs: the HQ path
    if (goal.y !== undefined && goal.y > 2 || (goal.t && goal.t.kind === "general")) {
      const up = p.y > 2.5;
      if (!(up && Math.hypot(goal.x - p.x, goal.z - p.z) < 4.5)) return { goal: nextOnPath(HQP, p, HQP.length - 1), zap, path: true };
      return { goal: { x: goal.x, z: goal.z }, zap, near: true };
    }
    // through the barracks to the yard (and back out of it)
    const needYard = goal.z > 63.5, inYard = p.z > 63.5;
    if (needYard !== inYard && (p.z > 36 || needYard) && !(goal.z < 40 && p.z < 40)) {
      const path = needYard ? BARR : BARR.slice().reverse();
      return { goal: nextOnPath(path, p, path.length - 1), zap, path: true };
    }
    if (inBarr && goal.z < 41 && !needYard) return { goal: nextOnPath(BARR.slice().reverse(), p, BARR.length - 1), zap, path: true };
    return { goal, zap };
  }
  async function bot(page, each) {
    const keys = new Set();
    const set = async (k, on) => { if (on && !keys.has(k)) { keys.add(k); await page.keyboard.down(k); } else if (!on && keys.has(k)) { keys.delete(k); await page.keyboard.up(k); } };
    const t0 = Date.now();
    let lastTurned = -1, turnedT = Date.now(), logT = 0, lastX = 1e9, lastZ = 1e9, lastT = Date.now(), jumps = 0, detourT = 0, side = 1, lastBurst = 0, deaths = 0, why = "timeout";
    for (;;) {
      const s = await st(page);
      if (each) each(s);
      if (s.step === "flag" || s.step === "done") { why = "finale"; break; }
      if (Date.now() - t0 > 600000) break;
      if (s.turned !== lastTurned) { lastTurned = s.turned; turnedT = Date.now(); } else if (Date.now() - turnedT > 120000) { why = "stalled"; await shot(page, "stalled"); break; }
      if (s.cinema.playing || !s.player.enabled) { for (const k of Array.from(keys)) await set(k, false); lastT = Date.now(); await sleep(150); continue; }
      deaths = s.deaths;
      if (Date.now() - logT > 8000) { logT = Date.now(); log("  bot " + s.zoneName + " " + s.turned + "/38 hp " + s.hp + " deaths " + s.deaths + " at " + s.player.x.toFixed(1) + "," + s.player.y.toFixed(1) + "," + s.player.z.toFixed(1) + (s.goTo ? " goTo " + s.goTo.next : "") + " left: " + s.alive.filter((t) => t.zone <= s.zone).map((t) => t.kind[0] + "@" + t.x + "," + t.y + "," + t.z).join(" ")); }
      const pl = plan(s);
      const p = s.player;
      if (!pl.goal) { await set("KeyF", true); await sleep(100); continue; }
      const gd = Math.hypot(pl.goal.x - p.x, pl.goal.z - p.z);
      // zap: hold F when a target is within reach
      let near = 0, closest = 1e9;
      for (const t of s.alive) { const d = Math.hypot(t.x - p.x, t.z - p.z); if (Math.abs(t.y - p.y) < 1.6 || t.kind === "tank" || t.kind === "bertha") { if (d < 6) near += t.kind === "tank" || t.kind === "bertha" ? 3 : 1; if (d < closest) closest = d; } }
      await set("KeyF", closest < 10.5);
      if (s.burstReady && near >= 2 && Date.now() - lastBurst > 1500) { lastBurst = Date.now(); await page.keyboard.press("KeyR"); }
      // move: stop at ~6 m from a zap target (keep strafing a little so tank shells miss), walk the path otherwise
      let wantX = pl.goal.x - p.x, wantZ = pl.goal.z - p.z;
      let move = true;
      if (pl.zap && !pl.path && gd < (pl.near ? 2.2 : 6.5)) {
        // circle-strafe: perpendicular to the target
        const a = Math.atan2(wantX, wantZ) + side * Math.PI / 2;
        wantX = Math.sin(a); wantZ = Math.cos(a);
        if (Math.random() < 0.02) side = -side;
        lastT = Date.now();
      } else if (!pl.zap && gd < 0.6) move = false;
      if (Date.now() < detourT) { const a = Math.atan2(wantX, wantZ) + side * 1.35; wantX = Math.sin(a); wantZ = Math.cos(a); }
      const L = Math.hypot(wantX, wantZ) || 1;
      const dx = wantX / L, dz = wantZ / L, sy = Math.sin(s.cam.yaw), cy = Math.cos(s.cam.yaw);
      const iy = dx * sy + dz * cy, ix = -dx * cy + dz * sy;
      if (process.env.BOTDBG) log("dbg p " + p.x.toFixed(1) + "," + p.z.toFixed(1) + " goal " + pl.goal.x.toFixed(1) + "," + pl.goal.z.toFixed(1) + " zap " + pl.zap + " path " + !!pl.path + " move " + move + " iy " + iy.toFixed(2) + " ix " + ix.toFixed(2) + " cam " + s.cam.yaw.toFixed(2) + " detour " + (Date.now() < detourT));
      await set("KeyW", move && iy > 0.38); await set("KeyS", move && iy < -0.38);
      await set("KeyD", move && ix > 0.38); await set("KeyA", move && ix < -0.38);
      // stuck: jump, then detour to one side
      if (Math.hypot(p.x - lastX, p.z - lastZ) > 0.3) { lastX = p.x; lastZ = p.z; lastT = Date.now(); jumps = 0; }
      else if (move && Date.now() - lastT > 1000) {
        jumps++; lastT = Date.now();
        if (jumps % 3 === 0) { side = -side; detourT = Date.now() + 1400; } else await page.keyboard.press("Space");
      }
      await sleep(60);
    }
    for (const k of Array.from(keys)) await set(k, false);
    const s = await st(page);
    return { ok: s.turned === 38 && (s.step === "flag" || s.step === "done"), why, secs: Math.round((Date.now() - t0) / 1000), deaths, turned: s.turned, step: s.step, zone: s.zoneName, left: s.alive.map((t) => t.kind + "@" + t.x + "," + t.z) };
  }

  try {
    // ======================================================================================== hooks
    if (run("hooks")) {
      log("== hooks (1280x720)");
      const d = await device("hooks");
      const page = d.page;
      check(await startFromMenu(page), "M1 starts from its menu circle");
      await waitFor(page, () => window.__platy.state().step === "intro" && window.__platy.state().cinema.playing, 20000, "intro");
      await sleep(4200);
      await hookCheck(page, "intro", { noObjective: true, wait: 10 });
      check(!!(await introOver(page)), "the intro ends by itself and play starts");
      const s0 = await st(page);
      check(s0.turned === 1, "the intro turned one soldier to SHOW the goal (turned " + s0.turned + ")");
      await hookCheck(page, "gate");
      for (const h of ["motorpool", "barracks", "yard", "bertha", "hq", "general"]) {
        await page.evaluate((n) => window.__platy.mg.skipTo(n), h);
        await waitFor(page, () => { const s = window.__platy.state(); return !s.cinema.playing && s.player.enabled; }, 10000, h);
        const r = await hookCheck(page, h);
        if (h === "motorpool") check(r.s.tanks === 2 && r.s.turned === 8, "motorpool: 2 tanks, gate done (8)");
        if (h === "barracks") check(r.s.turned === 16, "barracks: 16 turned before");
        if (h === "yard") check(r.s.alive.some((t) => t.kind === "bertha"), "yard: Big Bertha is there");
        if (h === "general") check(r.s.alive.length === 1 && r.s.alive[0].kind === "general", "general: only the general left");
      }
      await page.evaluate(() => window.__platy.mg.skipTo("flag"));
      await sleep(4500);
      await hookCheck(page, "flag", { noObjective: true, wait: 10 });
      const sf = await st(page);
      check(sf.flag === "platypus", "the finale swaps the HQ flag to the platypus flag");
      await waitFor(page, () => document.querySelector(".cine-card") && getComputedStyle(document.querySelector(".cine-card")).opacity > 0.5, 25000, "end card");
      await shot(page, "endcard");
      await inMenu(page);
      const sm = await st(page);
      check(sm.mode === "menu" && sm.mg.beaten[0] === true, "the finale ends in the menu with M1 beaten");
      await d.bctx.close();
    }
    if (run("probe")) {
      const d = await device("probe"); const page = d.page;
      await startFromMenu(page);
      await waitFor(page, () => window.__platy.state().cinema.playing, 20000, "intro");
      await page.evaluate(() => window.__platy.mg.skipTo("barracks"));
      await sleep(1500);
      await page.evaluate(() => { const L = window.__platy.ctx.debug.mg1; for (const t of L.tk.targets) if (t.alive) L.tk.zap(t, 9); });
      await sleep(1500);
      if (process.env.BOTDBG) { const r = await Promise.race([bot(page), sleep(12000).then(() => "t")]); log(JSON.stringify(r)); }
      for (const [x, z] of [[-8, 42.5], [-8, 45], [-8, 50]]) {
        await page.evaluate((x, z) => { window.__platy.tp(x, z, 0); window.__platy.look(0, 0.5); }, x, z);
        await sleep(400);
        const a = await st(page);
        await page.keyboard.down("KeyW"); await sleep(1500); await page.keyboard.up("KeyW");
        const b = await st(page);
        log("probe from " + x + "," + z + " -> " + b.player.x.toFixed(2) + "," + b.player.z.toFixed(2) + " enabled " + b.player.enabled + " camyaw " + b.cam.yaw.toFixed(2) + " goTo " + JSON.stringify(b.goTo) + " step " + b.step);
      }
      const cols = await page.evaluate(() => { const f = window.__platy.ctx.debug.mg1.fort; return f.colliders.filter((c) => c.on !== false && Math.abs(c.x + 8) < 3 && c.z > 40 && c.z < 64).map((c) => [c.x, c.z, c.r, c.name]).concat(f.walls.filter((w) => w.on !== false && w.x0 < -6 && w.x1 > -10 && w.z1 > 41 && w.z0 < 64).map((w) => [w.name, w.x0, w.x1, w.z0, w.z1])); });
      log("blockers " + JSON.stringify(cols));
      await d.bctx.close();
    }
    // ======================================================================================== menu
    if (run("menu")) {
      log("== menu: locked on a fresh save, unlocked after Level 17 (lost1) by the seam, the circle starts it");
      const d = await device("menu");
      const page = d.page;
      const m0 = await page.evaluate(() => window.__platy.mg.state());
      check(m0.unlocked[0] === false, "M1 is locked on a fresh save");
      await page.evaluate(() => { const s = document.getElementById("menuScroll"); s.scrollTo({ top: s.scrollHeight, behavior: "instant" }); });
      await sleep(400);
      await shot(page, "menu-locked");
      check(await startFromMenu(page), "unlock (seam) -> scroll -> click the M1 circle -> minigame 1 runs");
      const s = await st(page);
      check(s.levelOpts && s.levelOpts.mg === 1 || s.mg.n === 1, "the engine runs it as minigame 1 (n " + s.mg.n + ")");
      await d.bctx.close();
    }

    // ======================================================================================== play (the bot)
    let busiest = { calls: 0, triangles: 0, where: "" };
    if (run("play")) {
      log("== play: a bot through real input only (W/A/S/D, F held, R taps, Enter to skip the intro)");
      const d = await device("play");
      const page = d.page;
      await waitFor(page, () => window.__platy.online.mgBoardsOn && window.__platy.state().online.enabled, 15000, "boards on");
      await page.evaluate(() => window.__platy.online.claimName("Zap Bot"));
      check(await startFromMenu(page), "M1 starts from the menu");
      // skip the intro the way a player does: hold Enter
      await waitFor(page, () => window.__platy.state().step === "intro" && window.__platy.state().cinema.playing, 20000, "intro");
      await sleep(1500);
      await page.keyboard.down("Enter"); await sleep(1400); await page.keyboard.up("Enter");
      check(!!(await introOver(page)), "holding Enter skips the intro and play starts");
      const s1 = await st(page);
      check(s1.turned === 1 && !s1.run.assisted, "the skipped intro still turned the demo soldier (1 / 38); the run is not assisted");
      const res = await bot(page, (s) => {
        const r = s.render;
        if (r.calls > busiest.calls || r.triangles > busiest.triangles) busiest = { calls: Math.max(busiest.calls, r.calls), triangles: Math.max(busiest.triangles, r.triangles), where: s.zoneName + " " + s.turned + "/38" };
      });
      log("  bot: " + JSON.stringify(res));
      check(res.ok, "the bot turned all 38 through real input (" + res.why + ", " + res.secs + " s, deaths " + res.deaths + ")");
      check(busiest.calls < 150 && busiest.triangles < 250000, "busiest moment: " + busiest.calls + " calls / " + busiest.triangles + " tris (" + busiest.where + ")");
      // the finale plays out by itself
      await waitFor(page, () => window.__platy.state().step === "flag", 20000, "finale");
      await sleep(5200);
      await shot(page, "finale-play");
      const ec = await waitFor(page, () => { const e = document.querySelector(".cine-card"); return e && getComputedStyle(e).opacity > 0.5 && /PLATYPIE/.test(e.textContent); }, 40000, "the end card");
      check(!!ec, "the end card: THE WHOLE ARMY IS PLATYPIE.");
      if (ec) await shot(page, "endcard-play");
      const card = await waitFor(page, () => { const s = window.__platy.state(); return s.mode === "menu" && document.getElementById("runCard").classList.contains("on"); }, 30000, "menu + run card");
      check(!!card, "the end card -> the menu (minigames section) with the run card");
      await waitFor(page, () => { const r = window.__platy.state().run.result; return r && r.rank !== undefined; }, 10000, "rank");
      const r = await page.evaluate(() => window.__platy.state().run.result);
      const text = await page.evaluate(() => document.getElementById("runCard").textContent.replace(/\s+/g, " ").trim());
      await sleep(600);
      await shot(page, "result");
      const subs = await page.evaluate(() => window.__mockSubs);
      const sub = subs.find((x) => x.board === "platypus-m1");
      log("  result " + JSON.stringify(r) + " | card '" + text + "' | sub " + JSON.stringify(sub));
      check(r && r.mg === 1 && r.unit === "time" && r.value === r.ms && r.value > 20000 && !r.practice && r.pb, "the result: unit time, value = the run ms (" + (r && r.value) + "), not practice, a PB");
      check(!!sub && sub.low === true && sub.value === r.value && sub.value >= sub.min && sub.value <= sub.max, "board platypus-m1: lower is better, the same ms, inside the plausibility window");
      check(/MINIGAME 1/.test(text) && /TIME \d+:\d\d\.\d\d/.test(text), "the run card shows MINIGAME 1 and a TIME ('" + text + "')");
      const mg = await page.evaluate(() => window.__platy.mg.state());
      check(mg.beaten[0] === true && mg.unlocked[1] === true && mg.best[0] === r.value, "M1 beaten, its best saved, M2 unlocked");
      await d.bctx.close();
    }

    // ======================================================================================== fail
    if (run("fail")) {
      log("== fail: every heart lost -> the zone checkpoint; turned stay turned; the clock keeps running; assist after 3");
      const d = await device("fail");
      const page = d.page;
      check(await startFromMenu(page), "M1 starts");
      await waitFor(page, () => window.__platy.state().cinema.playing, 20000, "intro");
      await page.keyboard.down("Enter"); await sleep(1400); await page.keyboard.up("Enter");
      await introOver(page);
      await page.evaluate(() => window.__platy.mg.skipTo("motorpool"));
      await waitFor(page, () => { const s = window.__platy.state(); return s.zoneName === "motorpool" && s.player.enabled && !s.cinema.playing; }, 10000, "motorpool");
      // walk away from the checkpoint and zap one, then lose every heart (real shots from the soldiers would do the same)
      await page.keyboard.down("KeyW"); await sleep(900); await page.keyboard.up("KeyW");
      await page.evaluate(() => { const L = window.__platy.ctx.debug.mg1, t = L.tk.targets.find((x) => x.zone === 1 && x.kind === "soldier" && x.alive); L.tk.zap(t, 5); });
      const a = await st(page);
      const ms0 = a.run.ms;
      for (let i = 0; i < 3; i++) {
        await waitFor(page, () => window.__platy.ctx.player.invuln <= 0 && window.__platy.state().player.enabled, 6000, "mercy over");
        const d0 = await page.evaluate(() => window.__platy.ctx.checkpoint.deaths);
        // (re-applied while the health service's own hit mercy may still swallow it)
        const dead = await waitFor(page, (k) => { if (window.__platy.ctx.checkpoint.deaths > k) return true; if (!window.__platy.ctx.checkpoint.respawning) window.__platy.ctx.health.damage(99, "test"); return false; }, 6000, "death", d0);
        if (i === 0) { check(!!dead, "losing every heart starts the respawn"); await sleep(250); await shot(page, "fail-respawn"); }
        await waitFor(page, () => { const s = window.__platy.state(); return !window.__platy.ctx.checkpoint.respawning && s.player.enabled; }, 8000, "back");
        await sleep(600);
      }
      const b = await st(page);
      log("  after 3 deaths: " + JSON.stringify({ turned: b.turned, hp: b.hp, cp: b.cp, tries: b.tries, deaths: b.deaths, p: [b.player.x.toFixed(1), b.player.z.toFixed(1)], ms: b.run.ms }));
      check(b.turned === a.turned, "the turned stay turned (" + a.turned + " -> " + b.turned + ")");
      check(b.cp === "z1" && Math.hypot(b.player.x + 8, b.player.z - 21.5) < 2.5 && b.hp === 6, "back at the motor pool checkpoint with 6 hearts");
      check(b.run.ms > ms0 && b.run.running, "the run clock keeps running through respawns");
      check(b.deaths >= 3 && b.tries >= 3, "3+ deaths / tries counted (" + b.deaths + " / " + b.tries + ")");
      const assist = await page.evaluate(() => { const L = window.__platy.ctx.debug.mg1; return { aim: L.combat.aimScale, tank: L.tanks.assist }; });
      check(assist.aim > 1 && assist.tank >= 1, "after 3 tries the soldiers aim slower and tanks telegraph longer (" + JSON.stringify(assist) + ")");
      await shot(page, "fail-back");
      await d.bctx.close();
    }

    // ======================================================================================== skip
    if (run("skip")) {
      log("== skip: the final cutscene skipped still wins");
      const d = await device("skip");
      const page = d.page;
      check(await startFromMenu(page), "M1 starts");
      await waitFor(page, () => window.__platy.state().cinema.playing, 20000, "intro");
      await page.evaluate(() => window.__platy.mg.skipTo("general"));
      await waitFor(page, () => { const s = window.__platy.state(); return s.player.enabled && !s.cinema.playing; }, 10000, "general");
      // the general: zap him from his floor (the seam zaps exactly as the fire button would)
      await page.evaluate(() => { const L = window.__platy.ctx.debug.mg1, g = L.general; for (let i = 0; i < 5; i++) L.tk.zap(g); });
      await waitFor(page, () => window.__platy.state().step === "flag" && window.__platy.state().cinema.playing, 15000, "finale");
      await sleep(1200);
      await page.keyboard.down("Enter"); await sleep(1400); await page.keyboard.up("Enter");
      const ok = await waitFor(page, () => { const s = window.__platy.state(); return s.step === "done"; }, 8000, "done");
      check(!!ok, "holding Enter skips the finale into the same win()");
      const s = await st(page);
      check(s.flag === "platypus", "the skipped finale still leaves the platypus flag up");
      check(!!(await waitFor(page, () => window.__platy.state().mode === "menu", 30000, "menu")), "back in the menu");
      const r = await page.evaluate(() => window.__platy.state().run.result);
      check(r && r.mg === 1 && r.practice === true && r.pb === false, "a seam-assisted run is practice: no PB, not submitted");
      const subs = await page.evaluate(() => window.__mockSubs);
      check(!subs.some((x) => x.board === "platypus-m1"), "nothing was sent to the board");
      const mg = await page.evaluate(() => window.__platy.mg.state());
      check(mg.beaten[0] === true, "the win is recorded (beaten)");
      await d.bctx.close();
    }

    // ======================================================================================== phone
    if (run("phone")) {
      log("== phone 390x844 touch");
      const d = await device("phone", { viewport: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } });
      const page = d.page;
      check(await startFromMenu(page), "M1 starts from the menu on a phone");
      await waitFor(page, () => window.__platy.state().step === "intro" && window.__platy.state().cinema.playing, 20000, "intro");
      await sleep(4300);
      await hookCheck(page, "intro", { noObjective: true, wait: 10 });
      for (const h of ["gate", "motorpool", "yard", "general"]) {
        await page.evaluate((n) => window.__platy.mg.skipTo(n), h);
        await waitFor(page, () => { const s = window.__platy.state(); return !s.cinema.playing && s.player.enabled; }, 10000, h);
        await hookCheck(page, h);
      }
      const btn = await page.evaluate(() => {
        const r = (id) => { const e = document.getElementById(id); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, vis: getComputedStyle(e).display !== "none" && getComputedStyle(e).visibility !== "hidden" && b.width > 0 }; };
        const o = document.getElementById("objective").getBoundingClientRect();
        return { fire: r("btnFire"), scream: r("btnScream"), obj: { x: o.x, w: o.width, r: o.right }, W: innerWidth, H: innerHeight };
      });
      log("  buttons " + JSON.stringify(btn));
      const inside = (b) => b && b.vis && b.x >= 0 && b.y >= 0 && b.x + b.w <= btn.W && b.y + b.h <= btn.H && b.w >= 44;
      check(inside(btn.fire) && inside(btn.scream), "the Fire (ZAP) and Scream (BURST) buttons are on screen and thumb-sized");
      check(btn.obj.x >= 0 && btn.obj.r <= btn.W + 1, "the objective fits the phone width");
      // a TAP on the Fire button zaps (touch)
      const t0 = (await st(page)).alive.find((t) => t.kind === "general");
      const hp0 = t0 ? t0.hp : 0;
      await page.evaluate(() => { const L = window.__platy.ctx.debug.mg1, g = L.general.ref; window.__platy.tp(g.x - 2.2, g.z, Math.PI / 2); });
      await sleep(300);
      const fb = btn.fire;
      await page.touchscreen.touchStart(fb.x + fb.w / 2, fb.y + fb.h / 2); await sleep(700); await page.touchscreen.touchEnd();
      await sleep(300);
      const t1 = (await st(page)).alive.find((t) => t.kind === "general");
      const hp1 = t1 ? t1.hp : 0;
      check(hp1 < hp0, "holding the Fire button on touch zaps the general (" + hp0 + " -> " + hp1 + ")");
      await shot(page, "touchzap");
      await d.bctx.close();
    }

    // ======================================================================================== l16
    if (run("l16")) {
      log("== l16: Level 16 after the minigame (shared fort / combat / tanks restored)");
      const d = await device("l16");
      const page = d.page;
      check(await startFromMenu(page), "M1 starts");
      await waitFor(page, () => window.__platy.state().cinema.playing, 20000, "intro");
      await page.evaluate(() => window.__platy.mg.skipTo("yard"));
      await sleep(1500);
      // leave mid-run (the levels button: Back to minigames / quit)
      await page.evaluate(() => { const L = window.__platy.ctx.debug.mg1; L.fort.farDoor.open(true); });
      await page.evaluate(() => window.__platy.mg.win());
      await waitFor(page, () => window.__platy.state().mode === "menu", 30000, "menu");
      await sleep(800);
      // in the menu: everything M1 changed on the shared fort / combat / tanks is undone
      const M = await page.evaluate(() => {
        const d = window.__platy, L = d.ctx.debug.mg1, f = L.fort, c = L.combat, t = L.tanks;
        return { aim: c.aimScale, dmg: c.bulletDamage, maxS: c.maxShooters, ev: c.onEvent, frozen: c.frozen, alive: c.alive, tanks: t.alive, assist: t.assist,
          door: f.farDoor.opened, extraCols: f.colliders.filter((x) => t.colliders.indexOf(x) >= 0).length, attached: !!(L.root.parent || L.tk.group.parent || c.group.parent) };
      });
      log("  after exit " + JSON.stringify(M));
      check(M.ev === null && M.frozen === false && M.alive === 0 && M.tanks === 0, "after the minigame: no soldiers, no tanks, no M1 hooks on combat");
      check(M.dmg === 34 && M.maxS === 2 && M.aim === 1, "combat tuning is back to its defaults (" + M.aim + " / " + M.dmg + " / " + M.maxS + ")");
      check(M.extraCols === 0 && !M.door && !M.attached, "the tank colliders M1 added are gone, the far door is shut, nothing of M1 is attached");
      await page.evaluate(() => { window.__platy.unlockAll(); });
      const ok = await page.evaluate(() => window.__platy.startLevel(16));
      await waitFor(page, () => { const s = window.__platy.state(); return s.mode === "level" && s.levelN === 16; }, 30000, "L16");
      await sleep(4000);
      const L = await page.evaluate(() => {
        const d = window.__platy;
        return { mg1InScene: !!d.ctx.scene.getObjectByName("mg1"), flag: !!d.ctx.scene.getObjectByName("mg1Flag"), step: d.state().step };
      });
      log("  L16 " + JSON.stringify(L));
      check(!!ok && L.step && L.step !== "boot", "Level 16 starts after the minigame (step " + L.step + ")");
      check(!L.mg1InScene && !L.flag, "nothing of the minigame is left in the scene");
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
