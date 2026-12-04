// playtest-mg8.cjs - MINIGAME 8 "DEFEND THE BASE: WAVES 21-30" end to end in a headless browser (MINIGAMES.md Part C tests).
// Serves the repo root like platyfy.com; the relay answers 404 and ../platyfy-online.js is replaced by an in-page MOCK
// (board submissions recorded in window.__mockSubs).
//   node tools/playtest-mg8.cjs             everything
//   node tools/playtest-mg8.cjs --only=a,b   parts: fresh, extras, phone, win, l16
// fresh   unlock via the debug seam with an M7-sized armory, open M8 FROM THE MENU (click the circle), title card, intro
//         (glitch sky), the shop (UNREAL weapons), buy the Rainbow Minigun with the mouse, wave 21 played by a bot through
//         REAL input (mouse aim + hold, WASD, Q grenades), coins banked + checkpoint {m:8,w:21}; the base falls -> GAME
//         OVER -> "Try wave 22 again" -> the shop of wave 22 again, coins kept; leave -> menu
// extras  every skipTo hook: objective / visible() / render calls + tris: waves, both bosses + their phases (clones, the
//         floating phase, the small fast phase), the busiest moment (40 powered platypie + plush + fx) < 150 / < 250k;
//         the final victory: the giant plush lands on HQ; hold Enter -> menu
// phone   390x844 touch: shop sheet, wave HUD, the red Fire button really shoots, buttons never under the stick, boss
// win     CONTINUE from wave 30 (a non-assisted board run), the bot beats wave 30 + THE PLATYPUS OF EVERYTHING, hold
//         Enter through the final cutscene -> menu; M8 beaten, M9 unlocked, the board value = the coins (unit COINS),
//         submitted to platypus-m8, best saved, coins + weapons kept
// l16     Level 16 after the minigame still looks and plays as before (its dusk sky back, no kit, no glitch sky)
// Screenshots: tools/shots/mg8-<hook>-<w>x<h>.png  (READ THEM)
const http = require("http"), fs = require("fs"), path = require("path");
const puppeteer = require(path.join(__dirname, "..", "..", "node_modules", "puppeteer"));
const SITE = path.join(__dirname, "..", "..");
const SHOTS = path.join(__dirname, "shots");
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".json": "application/json" };
const ONLY = (process.argv.find((a) => a.startsWith("--only=")) || "").split("=")[1] || "";
const run = (name) => !ONLY || ONLY.split(",").includes(name);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const T0 = Date.now();
const log = (...a) => console.log("[" + ((Date.now() - T0) / 1000).toFixed(0).padStart(4) + "s]", ...a);
const fails = []; const check = (ok, what) => { log((ok ? "  ok   " : "  FAIL ") + what); if (!ok) fails.push(what); };
const LN = 108; // the level number the engine gives minigame 8 (MG_BASE + 8)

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
export async function getTop(board, n, o) { const rows = sorted(board, o && o.lowerIsBetter).slice(0, n || 50).map((r, i) => ({ rank: i + 1, name: r.name, value: r.value })); return { ok: true, rows }; }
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
  for (const f of fs.readdirSync(SHOTS)) if (f.startsWith("mg8-")) fs.unlinkSync(path.join(SHOTS, f));
  const srv = await serve();
  const URL0 = "http://127.0.0.1:" + srv.address().port + "/platypus/index.html";
  const browser = await puppeteer.launch({ headless: true, args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--mute-audio", "--autoplay-policy=no-user-gesture-required"], defaultViewport: { width: 1280, height: 720 } });
  const wd = setTimeout(async () => { log("WATCHDOG"); try { await browser.close(); } catch (_) {} process.exit(2); }, 2400000);
  const errors = [];
  const budgetMax = { calls: 0, tris: 0, at: "" };

  async function device(tag, o) {
    o = o || {};
    const ctx = browser.createBrowserContext ? await browser.createBrowserContext() : await browser.createIncognitoBrowserContext();
    const page = await ctx.newPage();
    if (o.phone) await page.emulate({ viewport: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, userAgent: "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36" });
    else await page.setViewport({ width: 1280, height: 720 });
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
    return { ctx, page, tag, w: o.phone ? 390 : 1280, h: o.phone ? 844 : 720 };
  }
  const waitFor = async (page, pred, ms, label, arg) => {
    const t0 = Date.now();
    for (;;) {
      let v = null;
      try { v = await page.evaluate(pred, arg); } catch (e) { v = null; }
      if (v) return v;
      if (Date.now() - t0 > ms) { log("  (timeout: " + label + ")"); return null; }
      await sleep(150);
    }
  };
  const st = (page) => page.evaluate(() => window.__platy.state());
  const shot = async (d, name) => { const f = path.join(SHOTS, "mg8-" + name + "-" + d.w + "x" + d.h + ".png"); try { await d.page.screenshot({ path: f }); } catch (e) { /* closed */ } return f; };
  const inMenu = (page, ms) => waitFor(page, () => { const s = window.__platy.state(); return s.mode === "menu" && !document.getElementById("start").classList.contains("hidden"); }, ms || 60000, "menu");
  const stepIs = (page, step, ms) => waitFor(page, (a) => { const s = window.__platy.state(); return s.mode === "level" && s.levelN === a[1] && s.step === a[0]; }, ms || 30000, "step " + step, [step, LN]);
  async function look(d, hook, o) {
    o = o || {};
    await sleep(o.wait === undefined ? 900 : o.wait);
    const v = await d.page.evaluate(() => window.__platy.mg.visible());
    const s = await st(d.page);
    const r = s.render;
    if (r.calls > budgetMax.calls) budgetMax.calls = r.calls;
    if (r.triangles > budgetMax.tris) { budgetMax.tris = r.triangles; budgetMax.at = d.tag + " " + hook; }
    const okVis = v.cover < 0.5 && v.glMean > 0.06 && v.glStd > 0.02;
    check(okVis, d.tag + " " + hook + ": visible (mean " + v.glMean.toFixed(3) + ", std " + v.glStd.toFixed(3) + ", cover " + v.cover.toFixed(2) + ")");
    check(r.calls < 150 && r.triangles < 250000, d.tag + " " + hook + ": budget " + r.calls + " calls / " + r.triangles + " tris" + (o.note ? " " + o.note : ""));
    const obj = await d.page.evaluate(() => { const e = document.getElementById("objective"); return e && e.classList.contains("on") ? e.textContent.trim() : ""; });
    log("    " + hook + ": step " + s.step + " wave " + s.wave + " objective '" + obj + "'");
    await shot(d, hook);
    return { v, s, obj };
  }

  // ---------------------------------------------------------------- the bot: real mouse aim + hold, WASD to stay near the threat
  async function botWave(d, maxMs, label, o) {
    o = o || {};
    const p = d.page;
    const t0 = Date.now();
    const keys = { KeyW: false, KeyA: false, KeyS: false, KeyD: false };
    const setKey = async (k, on) => { if (keys[k] === on) return; keys[k] = on; if (on) await p.keyboard.down(k); else await p.keyboard.up(k); };
    let mouseDown = false, lastQ = 0, frames = 0, shotTaken = false, busyShot = false, lastW = 0;
    while (Date.now() - t0 < maxMs) {
      const info = await p.evaluate(() => {
        const P = window.__platy, s = P.state(), dk = P.ctx.debug.mg8.dk;
        const pl = s.player, th = dk.threat(), nr = dk.nearest(pl.x, pl.z);
        const tgt = th && Math.hypot(th.x - pl.x, th.z - pl.z) < 13 ? th : (nr && Math.hypot(nr.x - pl.x, nr.z - pl.z) < 9 ? nr : th);
        let scr = null, clump = 0;
        if (tgt) {
          const o2 = { x: 0, y: 0, visible: false };
          P.ctx.project(new P.ctx.THREE.Vector3(tgt.x, tgt.y + (tgt.isBoss ? 1.2 : 0.35), tgt.z), o2);
          scr = o2;
          for (const e of dk.enemies) if (e.alive && Math.hypot(e.x - tgt.x, e.z - tgt.z) < 2.5) clump++;
        }
        return { firing: !!(s.svc.abilities.shoot && s.svc.abilities.shoot.firing), step: s.step, mode: s.mode, wave: s.wave, pl, tgt: tgt ? { x: tgt.x, z: tgt.z, boss: !!tgt.isBoss } : null, scr, clump, kit: s.kit, gren: s.kit ? s.kit.grenades : 0, render: s.render };
      });
      if (info.mode !== "level" || info.step !== "wave") break;
      frames++;
      if (info.render && info.render.triangles > budgetMax.tris) { budgetMax.tris = info.render.triangles; budgetMax.at = d.tag + " bot " + (label || ""); }
      if (info.render && info.render.calls > budgetMax.calls) budgetMax.calls = info.render.calls;
      if (info.render && (info.render.calls >= 150 || info.render.triangles >= 250000)) check(false, "bot frame over budget: " + JSON.stringify(info.render));
      if ((process.env.BOTLOG && frames % 15 === 0) || Date.now() - lastW > 20000) { lastW = Date.now(); log("    bot: wave " + info.wave + " base " + info.kit.baseHp + " left " + info.kit.wave.left + " alive " + info.kit.alive + " boss " + JSON.stringify(info.kit.boss && { hp: Math.round(info.kit.boss.hp), ph: info.kit.boss.phase }) + " calls " + info.render.calls + " tris " + info.render.triangles); }
      if (info.tgt) {
        let gx = info.tgt.x, gz = Math.min(info.tgt.z + (info.tgt.boss ? 9 : 5), 84.5);
        if (info.tgt.z > 80) { gz = 83.5; gx = info.tgt.x + (info.tgt.x < 9 ? 3 : -3); }
        const dx = gx - info.pl.x, dz = gz - info.pl.z, dist = Math.hypot(dx, dz);
        await setKey("KeyW", dist > 1.5 && dz < -0.7);
        await setKey("KeyS", dist > 1.5 && dz > 0.7);
        await setKey("KeyA", dist > 1.5 && dx < -0.7);
        await setKey("KeyD", dist > 1.5 && dx > 0.7);
        if (info.scr && info.scr.visible) {
          await p.mouse.move(info.scr.x, info.scr.y);
          const onCanvas = await p.evaluate((x, y) => { const e = document.elementFromPoint(x, y); return !!e && e.id === "scene"; }, info.scr.x, info.scr.y);
          if (mouseDown && !info.firing) { await p.mouse.up(); mouseDown = false; }
          if (!mouseDown && onCanvas) { await p.mouse.down(); mouseDown = true; }
        }
        if (info.clump >= 4 && info.gren > 0 && Date.now() - lastQ > 2500 && info.scr && info.scr.visible) {
          lastQ = Date.now();
          if (mouseDown) { await p.mouse.up(); mouseDown = false; }
          await p.keyboard.down("KeyQ"); await sleep(120); await p.mouse.move(info.scr.x + 2, info.scr.y + 2); await sleep(160); await p.keyboard.up("KeyQ");
        }
        if (!shotTaken && label && info.kit && info.kit.plush >= 3) { shotTaken = true; await shot(d, label); }
        if (o.bossShot && !busyShot && info.kit.boss && info.kit.boss.phase >= 1) { busyShot = true; await shot(d, o.bossShot); }
      } else {
        for (const k of Object.keys(keys)) await setKey(k, false);
        if (mouseDown) { await p.mouse.up(); mouseDown = false; }
      }
      await sleep(110);
    }
    for (const k of Object.keys(keys)) await setKey(k, false);
    if (mouseDown) await p.mouse.up();
    return frames;
  }
  const M7_ARMORY = { e: 7000, s: 0, own: 127, up: "434110" };            // what a player brings from M7 (no UNREAL gear yet)
  const UNREAL_ARMORY = { e: 30000, s: 0, own: 511, up: "455111" };       // everything bought

  try {
    // ======================================================================= FRESH: menu -> intro -> shop -> wave 21 (bot) -> fail path
    if (run("fresh")) {
      log("FRESH: from the menu, intro, shop (buy the minigun), wave 21 by a bot, game over + retry");
      const d = await device("desk");
      const p = d.page;
      await p.evaluate((arm) => { window.__platy.mg.unlockAll(); window.__platy.mg.resetArmory(); window.__platy.mg.setArmory(arm); window.__platy.progress.store.update((doc) => { doc.mg.bt = "1111111"; }, { durable: true }); window.__platy.ui.showMenu(window.__platy.progress); }, M7_ARMORY);
      await sleep(300);
      await p.evaluate(() => { const s = document.getElementById("menuScroll"); s.scrollTo({ top: s.scrollHeight, behavior: "instant" }); });
      await sleep(400);
      await shot(d, "menu");
      await p.click("#mg8");
      const started = await waitFor(p, (n) => { const s = window.__platy.state(); return s.mode === "level" && s.levelN === n; }, 30000, "M8 started", LN);
      check(!!started, "clicking the M8 circle on the menu starts minigame 8");
      await sleep(1600);
      await shot(d, "title");
      await stepIs(p, "intro", 15000);
      await waitFor(p, () => window.__platy.state().cinema.playing, 15000, "intro cutscene");
      await sleep(2600);
      await look(d, "intro-sky", { wait: 0 });
      await sleep(2600);
      await look(d, "intro", { wait: 200 });
      const cap = await p.evaluate(() => { const c = document.querySelector(".cine-cap"); return c ? c.textContent : ""; });
      check(/UNREAL|GLITCH|teleport|BOSSES/i.test(cap), "the sergeant explains: '" + cap.slice(0, 90) + "'");
      const sky = await p.evaluate(() => { const f = window.__platy.world; const s = f.group.children.find((c) => c.name === "fortSky"); const g = f.group.children.find((c) => c.name === "mg8sky"); return { fortSky: s ? s.visible : null, glitch: !!g }; });
      check(sky.fortSky === false && sky.glitch, "the glitch sky replaces the fort's dusk sky (" + JSON.stringify(sky) + ")");
      const shop = await stepIs(p, "shop", 25000);
      check(!!shop, "the intro ends in the shop (before wave 21)");
      await sleep(700);
      const so = await p.evaluate(() => ({ on: window.__platy.ui.shopOpen, names: Array.from(document.querySelectorAll("#shop .scard .nm")).map((e) => e.textContent), ready: document.querySelector("#shop .sready").textContent, title: (document.querySelector("#shop .stitle") || document.querySelector("#shop h2") || { textContent: "" }).textContent }));
      check(so.on && /Rainbow Minigun/.test(so.names.join()) && /Reality Eraser/.test(so.names.join()) && /Black-Hole/.test(so.names.join()) && /READY/.test(so.ready), "the shop sells UNREAL weapons (" + so.names.join(", ") + ") + '" + so.ready + "'");
      const hud0 = await p.evaluate(() => window.__platy.ui.el.coinTxt.textContent);
      check(/7,?000/.test(hud0), "the coins from M7 carried over: HUD '" + hud0 + "'");
      await look(d, "shop");
      // buy the Rainbow Minigun with a mouse click on its card
      const card = await p.evaluate(() => { const c = Array.from(document.querySelectorAll("#shop .scard")).find((x) => /Rainbow Minigun/.test(x.textContent)); c.scrollIntoView({ block: "center" }); const r = c.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
      await sleep(300);
      await p.mouse.click(card.x, card.y); await sleep(600);
      let s = await st(p);
      check((s.mg.armory.own & 128) && s.mg.armory.coins === 2000 && s.kit.weapon === "minigun", "clicking the Rainbow Minigun card buys it (5,000): coins " + s.mg.armory.coins + ", in your hands: " + s.kit.weapon);
      await look(d, "shop-bought");
      await p.keyboard.press("KeyR");
      check(!!(await stepIs(p, "wave", 5000)), "R = READY starts wave 21");
      await sleep(1500);
      const w1 = await look(d, "wave21-start", { wait: 300 });
      const cut = await p.evaluate(() => { const t = document.getElementById("objText"); return t.scrollWidth > t.clientWidth + 1; });
      check(/^Protect the base! \d+ platypie left/.test(w1.obj) && !cut, "objective: '" + w1.obj + "' (not cut off: " + !cut + ")");
      const hud = await p.evaluate(() => ({ wave: document.getElementById("wavePill").textContent, base: document.getElementById("excite") ? document.getElementById("excite").textContent : "" }));
      check(/WAVE 21 \/ 30/.test(hud.wave) && /BASE 200 \/ 200/.test(hud.base), "HUD: wave pill '" + hud.wave + "', base meter '" + hud.base + "'");
      const c0 = (await st(p)).mg.armory.coins;
      const fr = await botWave(d, 300000, "wave21-fight");
      s = await st(p);
      check(s.step === "cleared" || s.step === "shop", "the bot (real mouse aim + WASD, " + fr + " decisions) clears wave 21 (step " + s.step + ", base " + (s.kit && s.kit.baseHp) + ")");
      check(s.mg.armory.coins > c0 + 600, "wave 21 paid coins: " + c0 + " -> " + s.mg.armory.coins + " (banked in the armory)");
      check(s.mg.armory.run && s.mg.armory.run.m === 8 && s.mg.armory.run.w === 21, "the wave-21 checkpoint is saved (" + JSON.stringify(s.mg.armory.run) + ")");
      await shot(d, "wave21-cleared");
      await stepIs(p, "shop", 8000);
      await sleep(700);
      await p.keyboard.press("KeyR");
      await stepIs(p, "wave", 5000);
      await sleep(5000);
      await look(d, "wave22");
      await p.evaluate(() => window.__platy.mg.skipTo("over"));
      const go = await waitFor(p, () => document.getElementById("mgOver").classList.contains("on"), 6000, "game over card");
      const goTxt = await p.evaluate(() => document.querySelector("#mgOver .otitle").textContent + " | " + document.querySelector("#mgOver .sub").textContent + " | " + document.querySelector("#mgOver .oretry").textContent);
      check(!!go && /THE BASE FELL/.test(goTxt) && /coins and weapons are safe/.test(goTxt) && /Try wave 22 again/.test(goTxt), "game over card: '" + goTxt + "'");
      await sleep(900);
      await shot(d, "gameover");
      s = await st(p);
      check(!s.mg.beaten[7], "a game over records no win");
      const coinsAtFall = s.mg.armory.coins;
      await p.click("#mgOver .oretry");
      check(!!(await stepIs(p, "shop", 6000)), "retry -> the shop before wave 22 again");
      s = await st(p);
      check(s.wave === 22 && s.kit.baseHp === 200 && s.mg.armory.coins === coinsAtFall && s.kit.weapon === "minigun", "retry: wave 22, base repaired to 200, coins kept (" + s.mg.armory.coins + "), minigun kept");
      await sleep(900); await p.keyboard.press("KeyR"); check(!!(await stepIs(p, "wave", 5000)), "READY after the retry starts wave 22 again"); await sleep(800);
      await p.click("#menuBtn"); await sleep(900);
      const lv = await p.evaluate(() => document.querySelector("#leaveDlg .sub").textContent);
      check(/coins and weapons are saved/.test(lv), "leave dialog: '" + lv + "'");
      await p.click("#leaveGo");
      check(!!(await inMenu(p)), "left to the menu");
      s = await st(p);
      check(s.mg.armory.run && s.mg.armory.run.m === 8 && s.mg.armory.run.w === 21, "the checkpoint still says wave 21 cleared (CONTINUE = wave 22)");
      await d.ctx.close();
    }

    // ======================================================================= EXTRAS: every hook, both bosses, the budget, the finale
    if (run("extras")) {
      log("EXTRAS: hooks, bosses + phases, budget at the busiest moment, the finale");
      const d = await device("desk");
      const p = d.page;
      await p.evaluate((arm) => { window.__platy.mg.unlockAll(); window.__platy.mg.setArmory(arm); window.__platy.progress.store.update((doc) => { doc.mg.bt = "1111111"; }, { durable: true }); }, UNREAL_ARMORY);
      await p.evaluate(() => window.__platy.startMinigame(8));
      await stepIs(p, "intro", 20000);
      await sleep(1200);
      const eco = await p.evaluate(() => window.__platy.ctx.debug.mg8.ECONOMY);
      const counts = await p.evaluate(() => window.__platy.ctx.debug.mg8.WAVES.map((w) => w.groups.reduce((a, g) => a + g.count, 0)));
      log("    economy per wave (average play, perfect): " + eco.join(", ") + " = " + eco.reduce((a, b) => a + b, 0) + " ; platypie per wave: " + counts.join(", "));
      check(eco.reduce((a, b) => a + b, 0) > 20000, "M8 pays tens of thousands of coins with average play (spec: ~30,000)");
      for (const h of ["shop", "wave21", "wave23", "wave24", "wave26", "wave28"]) {
        await p.evaluate((x) => window.__platy.mg.skipTo(x), h);
        await look(d, "hook-" + h, { wait: h === "shop" ? 900 : 7000 });
      }
      // nobody defends: the base gets eaten -> a call-out
      await p.evaluate(() => { window.__calls = []; const u = window.__platy.ui, oc = u.call; u.call = function (a, b) { window.__calls.push(a + " / " + b); return oc.apply(this, arguments); }; });
      // BOSS 25: THE UNREAL KING
      await p.evaluate(() => window.__platy.mg.skipTo("boss25"));
      await sleep(4000);
      let s = await st(p);
      check(s.kit.boss && s.kit.boss.id === "unrealKing" && s.kit.boss.max === 6000, "wave 25: THE UNREAL KING is on the field (" + JSON.stringify(s.kit.boss) + ")");
      await waitFor(p, () => window.__calls.some((c) => /UNREAL KING/.test(c)), 15000, "boss call-out");
      const bb = await p.evaluate(() => ({ calls: window.__calls.slice() }));
      check(bb.calls.some((c) => /UNREAL KING/.test(c)), "the boss is announced with what to do: " + JSON.stringify(bb.calls.filter((c) => /BOSS/.test(c))));
      const b25 = await look(d, "boss25", { wait: 2500, note: "(the king + escorts)" });
      check(/^Poof the BOSS \+ \d+ more!/.test(b25.obj), "boss objective says the boss + how many MORE platypie (not '54 to go'): '" + b25.obj + "'");
      // the roofed sheds are closed while M8 runs (the high camera looked down through Big Bertha's roof: the soldier vanished)
      await p.evaluate(() => window.__platy.player.teleport(22, 71, Math.PI / 2));
      await p.keyboard.down("KeyD"); await sleep(3500); await p.keyboard.up("KeyD");
      const inShed = await p.evaluate(() => { const pl = window.__platy.state().player; return { x: +pl.x.toFixed(2), z: +pl.z.toFixed(2) }; });
      check(inShed.x < 26, "walking east into Big Bertha's shed is blocked (the soldier never disappears under its roof): " + JSON.stringify(inShed));
      await p.evaluate(() => window.__platy.player.teleport(6.5, 83.2, Math.PI));
      await p.evaluate(() => window.__platy.mg.skipTo("clones"));
      await sleep(2500);
      s = await st(p);
      const clones = await p.evaluate(() => window.__platy.ctx.debug.mg8.dk.enemies.filter((e) => e.alive && e.type === "kingClone").length);
      check(s.kit.boss && s.kit.boss.hidden && clones === 3, "at half health the Unreal King splits into 3 clones (" + clones + ", hidden " + (s.kit.boss && s.kit.boss.hidden) + ")");
      const cl = await p.evaluate(() => window.__calls.slice());
      check(cl.some((c) => /SPLIT INTO 3/.test(c)), "the split is called out ('Poof all three clones!')");
      await look(d, "boss25-clones", { wait: 1500 });
      await p.evaluate(() => window.__platy.ctx.debug.mg8.dk.killAll(true));
      await sleep(3000);
      s = await st(p);
      check(!s.kit.boss, "poofing the 3 clones poofs the king (a giant plush)");
      await shot(d, "boss25-plush");
      // BOSS 30: THE PLATYPUS OF EVERYTHING, 3 phases
      await p.evaluate(() => window.__platy.mg.skipTo("boss30"));
      await sleep(4500);
      s = await st(p);
      check(s.kit.boss && s.kit.boss.id === "everything" && s.kit.boss.max === 12000, "wave 30: THE PLATYPUS OF EVERYTHING (" + JSON.stringify(s.kit.boss) + ")");
      await look(d, "boss30", { wait: 1500, note: "(giant boss + escorts)" });
      await p.evaluate(() => window.__platy.mg.skipTo("boss30p2"));
      await sleep(5000);
      s = await st(p);
      check(s.kit.boss && s.kit.boss.phase === 1 && s.floatK > 0.5, "phase 2: it floats (floatK " + s.floatK.toFixed(2) + ", phase " + (s.kit.boss && s.kit.boss.phase) + ")");
      await look(d, "boss30-float", { wait: 600 });
      await p.evaluate(() => window.__platy.mg.skipTo("boss30p3"));
      await sleep(4000);
      s = await st(p);
      check(s.kit.boss && s.kit.boss.phase === 2, "phase 3: small and fast (phase " + (s.kit.boss && s.kit.boss.phase) + ")");
      await look(d, "boss30-fast", { wait: 600 });
      // the busiest moment: 40 powered platypie of every kind + shooting + plush
      await p.evaluate(() => window.__platy.mg.skipTo("busy"));
      await sleep(2500);
      await p.mouse.move(640, 300); await p.mouse.down();
      await sleep(2500);
      const busy = await look(d, "busy", { wait: 100, note: "(busiest: 40 powered platypie + plush + fx)" });
      await p.mouse.up();
      log("    busy kit: " + JSON.stringify(busy.s.kit));
      const probe = await p.evaluate(() => {
        const P = window.__platy, by = {};
        P.scene.traverseVisible((o) => { if (!o.isMesh) return; const g = o.geometry; let n = (g.index ? g.index.count : g.attributes.position.count) / 3; if (o.isInstancedMesh) n *= o.count; let top = o; while (top.parent && top.parent !== P.scene) top = top.parent; const k = (top.name || top.type) + ">" + (o.name || o.type); by[k] = (by[k] || 0) + n; });
        return Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => Math.round(v) + " " + k);
      });
      log("    biggest: " + probe.join(" | "));
      await p.evaluate(() => window.__platy.mg.skipTo("wave27")); await sleep(2500);
      await p.evaluate(() => window.__platy.mg.skipTo("cleared"));
      const clr = await waitFor(p, () => ["cleared", "shop"].includes(window.__platy.state().step), 8000, "cleared");
      check(!!clr, "skipTo cleared -> the wave clears");
      await p.evaluate(() => window.__platy.mg.skipTo("victory"));
      await waitFor(p, () => { const s2 = window.__platy.state(); return s2.plush && s2.plush.landed; }, 12000, "giant plush landed");
      await sleep(600);
      s = await st(p);
      check(s.plush && s.plush.on && s.plush.landed, "the finale: the BIGGEST PLUSH TOY IN HISTORY lands on HQ (" + JSON.stringify(s.plush) + ")");
      await look(d, "victory-plush", { wait: 100 });
      await sleep(3500);
      await look(d, "victory", { wait: 100 });
      await p.keyboard.down("Enter"); await sleep(2500); await p.keyboard.up("Enter");
      const endTxt = await waitFor(p, () => { const e = document.querySelector(".cine-end, #endCard, .endcard"); return e && e.textContent.trim() ? e.textContent.trim() : null; }, 6000, "end card text");
      log("    end card: " + endTxt);
      const back = await inMenu(p, 30000);
      check(!!back, "holding Enter through the final cutscene still ends in the menu");
      s = await st(p);
      check(s.mg.beaten[7] && s.run.result && s.run.result.mg === 8 && s.run.result.unit === "coins", "M8 beaten via the skip; result " + JSON.stringify(s.run.result));
      const fortBack = await p.evaluate(() => { const f = window.__platy.ctx.shared("fort16", () => null); const sk = f.group.children.find((c) => c.name === "fortSky"); return { sky: sk ? sk.visible : null, glitch: f.group.children.some((c) => c.name === "mg8sky"), kit: f.group.children.some((c) => c.name === "defenseKit") }; });
      check(fortBack.sky === true && !fortBack.glitch && !fortBack.kit, "leaving gives the fort its sky back (" + JSON.stringify(fortBack) + ")");
      await d.ctx.close();
    }

    // ======================================================================= PHONE (touch)
    if (run("phone")) {
      log("PHONE: 390x844 touch");
      const d = await device("phone", { phone: true });
      const p = d.page;
      await p.evaluate((arm) => { window.__platy.mg.unlockAll(); window.__platy.mg.setArmory(arm); }, M7_ARMORY);
      await p.evaluate(() => window.__platy.startMinigame(8));
      await stepIs(p, "intro", 20000);
      await sleep(2500);
      await waitFor(p, () => window.__platy.mg.visible().cover < 0.5 && !!document.querySelector(".cine-cap") && document.querySelector(".cine-cap").textContent.length > 0, 12000, "intro caption (title card gone)");
      await look(d, "intro");
      await p.evaluate(() => window.__platy.mg.skipTo("shop"));
      await look(d, "shop");
      const sheet = await p.evaluate(() => { const r = document.getElementById("shop").getBoundingClientRect(); return { top: r.top, bottom: r.bottom, h: innerHeight }; });
      check(sheet.bottom <= sheet.h + 1 && sheet.top >= sheet.h * 0.3, "phone: the shop is a bottom sheet (" + JSON.stringify(sheet) + ")");
      const card = await p.evaluate(() => { const c = Array.from(document.querySelectorAll("#shop .scard")).find((x) => /Rainbow Minigun/.test(x.textContent)); c.scrollIntoView({ block: "center" }); const r = c.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
      await sleep(400);
      await p.touchscreen.tap(card.x, card.y); await sleep(600);
      let s = await st(p);
      check((s.mg.armory.own & 128) && s.kit.weapon === "minigun", "phone: tapping the Rainbow Minigun card buys it (" + s.mg.armory.coins + " coins left)");
      await shot(d, "shop-bought");
      const rd = await p.evaluate(() => { const c = document.querySelector("#shop .sready").getBoundingClientRect(); return { x: c.left + c.width / 2, y: c.top + c.height / 2 }; });
      await p.touchscreen.tap(rd.x, rd.y);
      check(!!(await stepIs(p, "wave", 5000)), "phone: tapping READY starts the wave");
      await sleep(1000);
      const lay = await p.evaluate(() => {
        const r = (id) => { const e = document.getElementById(id); if (!e) return null; const cs = getComputedStyle(e); if (cs.display === "none" || cs.visibility === "hidden" || e.classList.contains("hide")) return null; const b = e.getBoundingClientRect(); return b.width ? { l: b.left, t: b.top, r: b.right, b: b.bottom } : null; };
        const stick = { l: 0, t: innerHeight * 0.55, r: innerWidth * 0.45, b: innerHeight };
        const out = {};
        for (const id of ["btnFire", "btnPotion", "btnJump"]) out[id] = r(id);
        out.tricks = Array.from(document.querySelectorAll("#tricks .trk.on")).map((e) => { const x = e.getBoundingClientRect(); return { l: x.left, t: x.top, r: x.right, b: x.bottom }; });
        const st2 = window.__platy.ui.el.stick ? window.__platy.ui.el.stick.getBoundingClientRect() : null;
        return { out, stick, stickEl: st2 ? { l: st2.left, t: st2.top, r: st2.right, b: st2.bottom } : null, w: innerWidth, h: innerHeight };
      });
      const fire = lay.out.btnFire;
      check(!!fire && fire.r <= lay.w && fire.b <= lay.h && fire.l > lay.w * 0.45, "phone: the red Fire button is on screen, right side (" + JSON.stringify(fire) + ")");
      const overlap = (a, b) => a && b && a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
      const stickBox = lay.stickEl && lay.stickEl.r > 0 ? lay.stickEl : lay.stick;
      check(!overlap(fire, stickBox) && !overlap(lay.out.btnPotion, stickBox) && !lay.out.tricks.some((t) => overlap(t, stickBox)), "phone: Fire, grenade and the " + lay.out.tricks.length + " weapon buttons never sit on the move stick");
      await p.evaluate(() => { const P = window.__platy, dk = P.ctx.debug.mg8.dk, pl = P.state().player; dk.spawn("glitch", pl.x, pl.z - 4, { route: null }); window.__hits = 0; window.__p0 = dk.state().plush; const of = P.ctx.abilities.shoot.onFire; P.ctx.abilities.shoot.onFire = (o, dx, dz, t, dd) => { if (t) window.__hits++; of(o, dx, dz, t, dd); }; });
      for (let k = 0; k < 8; k++) { await p.touchscreen.tap(fire.l + (fire.r - fire.l) / 2, fire.t + (fire.b - fire.t) / 2); await sleep(240); }
      await sleep(500);
      const hit = await p.evaluate(() => ({ hits: window.__hits, plushBefore: window.__p0, plushNow: window.__platy.ctx.debug.mg8.dk.state().plush }));
      check(hit.hits >= 2 && hit.plushNow > hit.plushBefore, "phone: tapping the Fire button shoots a glitch platypus into a plush (" + JSON.stringify(hit) + ")");
      await sleep(5000);
      await look(d, "wave");
      await p.evaluate(() => window.__platy.mg.skipTo("busy"));
      await sleep(3000);
      await look(d, "busy", { wait: 100 });
      await p.evaluate(() => window.__platy.mg.skipTo("boss30"));
      await sleep(5000);
      await look(d, "boss30", { wait: 100 });
      await p.evaluate(() => window.__platy.mg.skipTo("victory"));
      await waitFor(p, () => { const s2 = window.__platy.state(); return s2.plush && s2.plush.landed; }, 12000, "giant plush landed");
      await look(d, "victory-plush", { wait: 600 });
      await p.evaluate(() => window.__platy.mg.skipTo("over"));
      await waitFor(p, () => document.getElementById("mgOver").classList.contains("on"), 6000, "game over card");
      await sleep(900);
      await shot(d, "gameover");
      await p.evaluate(() => document.querySelector("#mgOver .oleave").click());
      check(!!(await inMenu(p)), "phone: 'Back to minigames' leaves to the menu");
      await d.ctx.close();
    }

    // ======================================================================= WIN: CONTINUE at wave 30, a real board run
    if (run("win")) {
      log("WIN: CONTINUE from wave 30 (board run), the bot beats the final boss, the final cutscene, the board");
      const d = await device("desk");
      const p = d.page;
      await p.evaluate((arm) => { window.__platy.mg.unlockAll(); window.__platy.mg.setArmory(Object.assign({}, arm, { run: { m: 8, w: 29 } })); }, UNREAL_ARMORY);
      await p.evaluate(() => window.__platy.progress.store.update((doc) => { doc.mg.bt = "1111111"; }, { durable: true }));
      const nm = await p.evaluate(() => window.__platy.online.claimName("Base Tester"));
      check(nm && nm.ok, "a board name is claimed (no account: just a name)");
      await p.evaluate(() => window.__platy.ui.showMenu(window.__platy.progress));
      await sleep(400);
      await p.evaluate(() => { const s = document.getElementById("menuScroll"); s.scrollTo({ top: s.scrollHeight, behavior: "instant" }); });
      await sleep(400);
      await p.click("#mg8"); await sleep(500);
      const pick = await p.evaluate(() => document.getElementById("resumePick").classList.contains("on"));
      check(pick, "M8 with a checkpoint asks CONTINUE / START OVER");
      await p.keyboard.press("Digit1");
      const lo = await waitFor(p, (n) => { const s = window.__platy.state(); return s.mode === "level" && s.levelN === n ? s.levelOpts : null; }, 20000, "M8 continue", LN);
      check(lo && lo.cont && lo.cont.wave === 30, "CONTINUE -> ctx.levelOpts.cont = { wave: 30 } (" + JSON.stringify(lo) + ")");
      check(!!(await stepIs(p, "shop", 20000)), "CONTINUE opens the shop before wave 30 (no intro)");
      let s = await st(p);
      check(s.wave === 30 && !s.run.assisted, "wave 30, a clean (not assisted) run");
      await sleep(800);
      // hold the Reality Eraser (the best weapon) for the final boss
      await p.keyboard.press("KeyR");
      await stepIs(p, "wave", 5000);
      const frames = await botWave(d, 600000, "wave30-fight", { bossShot: "wave30-boss-phase" });
      s = await st(p);
      log("    after the bot: step " + s.step + " base " + (s.kit && s.kit.baseHp) + " coins " + s.mg.armory.coins + " (" + frames + " decisions)");
      check(s.step === "victory" || s.mode === "menu" || s.step === "done", "the bot beats wave 30 + THE PLATYPUS OF EVERYTHING -> victory");
      await sleep(3500);
      await look(d, "victory-real", { wait: 100 });
      const coins = (await st(p)).mg.armory.coins;
      await p.keyboard.down("Enter"); await sleep(2200); await p.keyboard.up("Enter");
      check(!!(await inMenu(p, 40000)), "the end card -> back to the menu");
      await sleep(1500);
      s = await st(p);
      const res = s.run.result;
      check(s.mg.beaten[7] && s.mg.unlocked[8], "M8 beaten, M9 unlocked");
      check(res && res.mg === 8 && res.unit === "coins" && res.value === coins && !res.practice && coins > 30000, "result: " + JSON.stringify(res) + " (coins " + coins + ", after the 5,000 boss coins)");
      check(s.mg.best[7] === coins, "personal best = " + s.mg.best[7]);
      check(s.mg.armory.run === null && s.mg.armory.coins === coins && (s.mg.armory.own & 511) === 511, "checkpoint cleared; coins + weapons kept");
      const subs = await waitFor(p, () => (window.__mockSubs || []).filter((x) => x.board === "platypus-m8"), 8000, "submission");
      check(subs && subs.length === 1 && subs[0].value === coins && subs[0].low === false, "board platypus-m8 got " + JSON.stringify(subs));
      const card = await p.evaluate(() => document.querySelector("#runCard .ttl").textContent + " | " + document.querySelector("#runCard .runres").textContent);
      check(/MINIGAME 8/.test(card) && /COINS/i.test(card), "run card: '" + card + "'");
      await shot(d, "menu-after-win");
      // the leaderboard tab for M8 says what it measures
      const bd = await p.evaluate(async () => { window.__platy.ui.openBoards && window.__platy.ui.openBoards(); await new Promise((r) => setTimeout(r, 600)); const t = Array.from(document.querySelectorAll("button, .tab")).find((b) => /^M8$/.test(b.textContent.trim())); if (t) t.click(); await new Promise((r) => setTimeout(r, 900)); const b = document.getElementById("boards") || document.body; return b.innerText.slice(0, 400); });
      log("    boards: " + bd.replace(/\s+/g, " ").slice(0, 200));
      await shot(d, "boards");
      await d.ctx.close();
    }

    // ======================================================================= LEVEL 16 after the minigame: the shared fort is unchanged
    if (run("l16")) {
      log("L16: Level 16 after M8 (shared fort16 restored)");
      const d = await device("desk");
      const p = d.page;
      await p.evaluate(() => { window.__platy.mg.unlockAll(); window.__platy.unlockAll(); });
      await p.evaluate(() => window.__platy.startMinigame(8));
      await stepIs(p, "intro", 20000);
      await sleep(1000);
      await p.evaluate(() => window.__platy.mg.skipTo("wave23"));
      await sleep(4000);
      await p.evaluate(() => window.__platy.quit());
      await inMenu(p);
      await p.evaluate(() => window.__platy.startLevel(16));
      await waitFor(p, () => { const s = window.__platy.state(); return s.mode === "level" && s.levelN === 16 && s.step && s.step !== "boot"; }, 60000, "level 16");
      await sleep(1500);
      await p.evaluate(() => window.__platy.skipTo("yard"));
      await sleep(5000);
      const s = await st(p);
      const fort = await p.evaluate(() => { const f = window.__platy.world; const sk = f.group.children.find((c) => c.name === "fortSky"); return { name: f && f.name, blockers: f && f.camBlockers ? f.camBlockers.length : -1, kit: f.group.children.some((c) => c.name === "defenseKit"), glitch: f.group.children.some((c) => c.name === "mg8sky"), sky: sk ? sk.visible : null, combat: f.group.children.some((c) => c.name === "combat"), hidden: window.__platy.player.hidden, posts: (f.colliders || []).filter((c) => c.mg8).length }; });
      check(s.step === "yard" && fort.name === "fort16" && fort.blockers > 100 && !fort.kit && !fort.glitch && fort.sky && fort.combat && !fort.hidden && fort.posts === 0, "Level 16 yard after M8: " + JSON.stringify(fort));
      const v = await p.evaluate(() => window.__platy.mg.visible());
      check(v.cover < 0.5 && v.glMean > 0.03 && v.glStd > 0.02, "Level 16 is visible (" + JSON.stringify(v) + ")");
      await shot(d, "l16-yard");
      await d.ctx.close();
    }
  } catch (e) {
    check(false, "the test itself crashed: " + (e.stack || e.message || e));
  }
  log("budget max over all hooks + bot frames: " + budgetMax.calls + " calls, " + budgetMax.tris + " tris (at " + budgetMax.at + ")");
  check(errors.length === 0, "no console errors" + (errors.length ? ":\n    " + errors.slice(0, 12).join("\n    ") : ""));
  clearTimeout(wd);
  try { await browser.close(); } catch (e) { /* ignore */ }
  srv.close();
  log(fails.length ? "FAILED " + fails.length + ":\n  " + fails.join("\n  ") : "ALL OK");
  process.exit(fails.length ? 1 : 0);
})();
