// playtest-mg6.cjs - MINIGAME 6 "DEFEND THE BASE: WAVES 1-10" end to end in a headless browser (MINIGAMES.md Part C tests).
// Serves the repo root like platyfy.com; the relay answers 404 and ../platyfy-online.js is replaced by an in-page MOCK
// (board submissions recorded in window.__mockSubs).
//   node tools/playtest-mg6.cjs            everything
//   node tools/playtest-mg6.cjs --only=a,b  parts: fresh, extras, phone, win, l16
// fresh   unlock via the debug seam, open M6 FROM THE MENU (click the circle), title card, intro, the shop, wave 1 played by
//         a bot through REAL input (mouse aim + hold the button, WASD), coins + plush, buy the Foam Rifle with key 2,
//         the base falls -> GAME OVER -> "Try wave 2 again" -> the shop of wave 2 again; leave -> menu, the checkpoint
// extras  every skipTo hook: objective / visible() / render calls + tris; the busiest moment (40 platypie + plush + fx)
//         must stay < 150 calls / < 250k tris; the kit's boss (for M7/M8) runs without errors
// phone   390x844 touch: shop sheet, wave HUD, the red Fire button really shoots (touch tap), buttons never under the stick
// win     CONTINUE from wave 10 (a non-assisted board run), the bot plays wave 10 to the end, hold Enter through the
//         final cutscene -> menu; M6 beaten, M7 unlocked, the board value = the coins (unit COINS), submitted, best saved
// l16     Level 16 after the minigame still looks and plays as before (screenshot + state)
// Screenshots: tools/shots/mg6-<hook>-<w>x<h>.png  (READ THEM)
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
  for (const f of fs.readdirSync(SHOTS)) if (f.startsWith("mg6-")) fs.unlinkSync(path.join(SHOTS, f));
  const srv = await serve();
  const URL0 = "http://127.0.0.1:" + srv.address().port + "/platypus/index.html";
  const browser = await puppeteer.launch({ headless: true, args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--mute-audio", "--autoplay-policy=no-user-gesture-required"], defaultViewport: { width: 1280, height: 720 } });
  const wd = setTimeout(async () => { log("WATCHDOG"); try { await browser.close(); } catch (_) {} process.exit(2); }, 1500000);
  const errors = [];
  let budgetMax = { calls: 0, tris: 0, at: "" };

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
  const shot = async (d, name) => { const f = path.join(SHOTS, "mg6-" + name + "-" + d.w + "x" + d.h + ".png"); try { await d.page.screenshot({ path: f }); } catch (e) { /* closed */ } return f; };
  const inMenu = (page, ms) => waitFor(page, () => { const s = window.__platy.state(); return s.mode === "menu" && !document.getElementById("start").classList.contains("hidden"); }, ms || 60000, "menu");
  const stepIs = (page, step, ms) => waitFor(page, (s0) => { const s = window.__platy.state(); return s.mode === "level" && s.levelN === 106 && s.step === s0; }, ms || 30000, "step " + step, step);
  // visibility + budget at a hook
  async function look(d, hook, o) {
    o = o || {};
    await sleep(o.wait || 900);
    const v = await d.page.evaluate(() => window.__platy.mg.visible());
    const s = await st(d.page);
    const r = s.render;
    if (r.calls > budgetMax.calls) budgetMax.calls = r.calls;
    if (r.triangles > budgetMax.tris) { budgetMax.tris = r.triangles; budgetMax.at = hook; }
    const okVis = v.cover < 0.5 && v.glMean > 0.06 && v.glStd > 0.02;
    check(okVis, d.tag + " " + hook + ": visible (mean " + v.glMean.toFixed(3) + ", std " + v.glStd.toFixed(3) + ", cover " + v.cover.toFixed(2) + ")");
    check(r.calls < 150 && r.triangles < 250000, d.tag + " " + hook + ": budget " + r.calls + " calls / " + r.triangles + " tris" + (o.note ? " " + o.note : ""));
    const obj = await d.page.evaluate(() => { const e = document.getElementById("objective"); return e && e.classList.contains("on") ? e.textContent.trim() : ""; });
    log("    " + hook + ": step " + s.step + " wave " + s.wave + " objective '" + obj + "'");
    await shot(d, hook);
    return { v, s, obj };
  }

  // ---------------------------------------------------------------- the bot: real mouse aim + hold, WASD to stay near the threat
  async function botWave(d, maxMs, label) {
    const p = d.page;
    const t0 = Date.now();
    const keys = { KeyW: false, KeyA: false, KeyS: false, KeyD: false };
    const setKey = async (k, on) => { if (keys[k] === on) return; keys[k] = on; if (on) await p.keyboard.down(k); else await p.keyboard.up(k); };
    let mouseDown = false, lastQ = 0, frames = 0, shotTaken = false;
    while (Date.now() - t0 < maxMs) {
      const info = await p.evaluate(() => {
        const P = window.__platy, s = P.state(), dk = P.ctx.debug.mg6.dk;
        const pl = s.player, th = dk.threat(), nr = dk.nearest(pl.x, pl.z);
        const tgt = th && Math.hypot(th.x - pl.x, th.z - pl.z) < 13 ? th : (nr && Math.hypot(nr.x - pl.x, nr.z - pl.z) < 9 ? nr : th);
        let scr = null, clump = 0;
        if (tgt) {
          const o = { x: 0, y: 0, visible: false };
          P.ctx.project(new P.ctx.THREE.Vector3(tgt.x, tgt.y + 0.35, tgt.z), o);
          scr = o;
          for (const e of dk.enemies) if (e.alive && Math.hypot(e.x - tgt.x, e.z - tgt.z) < 2.5) clump++;
        }
        return { firing: !!(s.svc.abilities.shoot && s.svc.abilities.shoot.firing), step: s.step, mode: s.mode, wave: s.wave, pl, tgt: tgt ? { x: tgt.x, z: tgt.z } : null, scr, clump, kit: s.kit, gren: s.kit ? s.kit.grenades : 0 };
      });
      if (info.mode !== "level" || info.step !== "wave") break;
      frames++;
      if (process.env.BOTLOG && frames % 15 === 0) log("    bot: pl " + info.pl.x.toFixed(1) + "," + info.pl.z.toFixed(1) + " tgt " + JSON.stringify(info.tgt) + " scr " + (info.scr ? Math.round(info.scr.x) + "," + Math.round(info.scr.y) + "," + info.scr.visible : "-") + " base " + info.kit.baseHp + " left " + info.kit.wave.left + " plush " + info.kit.plush + " fire " + JSON.stringify(await p.evaluate(() => window.__platy.state().svc.abilities.shoot)));
      if (info.tgt) {
        // stand ~5 m from the target on the base side (never far from the base front)
        let gx = info.tgt.x, gz = Math.min(info.tgt.z + 5, 84.5);
        if (info.tgt.z > 80) { gz = 83.5; gx = info.tgt.x + (info.tgt.x < 9 ? 3 : -3); }
        const dx = gx - info.pl.x, dz = gz - info.pl.z, dist = Math.hypot(dx, dz);
        // camera yaw = PI: W = -Z, S = +Z, A = -X, D = +X
        await setKey("KeyW", dist > 1.5 && dz < -0.7);
        await setKey("KeyS", dist > 1.5 && dz > 0.7);
        await setKey("KeyA", dist > 1.5 && dx < -0.7);
        await setKey("KeyD", dist > 1.5 && dx > 0.7);
        if (info.scr && info.scr.visible) {
          await p.mouse.move(info.scr.x, info.scr.y);
          // press only over the 3D view (not on a HUD pill); a press that landed on the HUD is let go and pressed again
          const onCanvas = await p.evaluate((x, y) => { const e = document.elementFromPoint(x, y); return !!e && e.id === "scene"; }, info.scr.x, info.scr.y);
          if (mouseDown && !info.firing) { await p.mouse.up(); mouseDown = false; }
          if (!mouseDown && onCanvas) { await p.mouse.down(); mouseDown = true; }
        }
        // a clump: throw a grenade at it (hold Q with the mouse on it, let go)
        if (info.clump >= 4 && info.gren > 0 && Date.now() - lastQ > 2500 && info.scr && info.scr.visible) {
          lastQ = Date.now();
          if (mouseDown) { await p.mouse.up(); mouseDown = false; }
          await p.keyboard.down("KeyQ"); await sleep(120); await p.mouse.move(info.scr.x + 2, info.scr.y + 2); await sleep(160); await p.keyboard.up("KeyQ");
        }
        if (!shotTaken && label && info.kit && info.kit.plush >= 2) { shotTaken = true; await shot(d, label); }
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

  try {
    // ======================================================================= FRESH: menu -> intro -> shop -> wave 1 (bot) -> fail path
    if (run("fresh")) {
      log("FRESH: from the menu, intro, shop, wave 1 by a bot, buy, game over + retry");
      const d = await device("desk");
      const p = d.page;
      await p.evaluate(() => { window.__platy.mg.unlockAll(); window.__platy.mg.resetArmory(); window.__platy.progress.store.update((doc) => { doc.mg.bt = "11111"; }, { durable: true }); window.__platy.ui.showMenu(window.__platy.progress); });
      await sleep(300);
      // open it from the menu: scroll down to the MINIGAMES section and click circle 6
      await p.evaluate(() => { const s = document.getElementById("menuScroll"); s.scrollTo({ top: s.scrollHeight, behavior: "instant" }); });
      await sleep(400);
      await p.click("#mg6");
      const started = await waitFor(p, () => { const s = window.__platy.state(); return s.mode === "level" && s.levelN === 106; }, 30000, "M6 started");
      check(!!started, "clicking the M6 circle on the menu starts minigame 6");
      await sleep(1600);
      await shot(d, "title");
      await stepIs(p, "intro", 15000);
      await waitFor(p, () => window.__platy.state().cinema.playing, 15000, "intro cutscene");
      await sleep(2500);
      await look(d, "intro", { wait: 200 });
      const cap = await p.evaluate(() => { const c = document.querySelector(".cine-cap"); return c ? c.textContent : ""; });
      check(/Shoot them|coins/i.test(cap), "the sergeant explains the goal: '" + cap.slice(0, 90) + "'");
      const shop = await stepIs(p, "shop", 20000);
      check(!!shop, "the intro ends in the shop (before wave 1)");
      await sleep(600);
      const so = await p.evaluate(() => ({ on: window.__platy.ui.shopOpen, cards: document.querySelectorAll("#shop .scard").length, names: Array.from(document.querySelectorAll("#shop .scard .nm")).map((e) => e.textContent), ready: document.querySelector("#shop .sready").textContent }));
      check(so.on && so.cards >= 8 && /Foam Rifle/.test(so.names.join()) && /READY/.test(so.ready), "the shop shows the catalog (" + so.cards + " cards: " + so.names.join(", ") + ") + '" + so.ready + "'");
      await look(d, "shop");
      await p.keyboard.press("KeyR");
      check(!!(await stepIs(p, "wave", 5000)), "R = READY starts wave 1");
      await sleep(1500);
      const w1 = await look(d, "wave1-start", { wait: 300 });
      const cut = await p.evaluate(() => { const t = document.getElementById("objText"); return t.scrollWidth > t.clientWidth + 1; });
      check(/^Protect the base! 8 platypie left/.test(w1.obj) && !cut, "objective: '" + w1.obj + "' (not cut off: " + !cut + ")");
      const hud = await p.evaluate(() => ({ wave: document.getElementById("wavePill").textContent, base: document.getElementById("excite") ? document.getElementById("excite").textContent : "", coins: window.__platy.ui.el.coinTxt.textContent }));
      check(/WAVE 1 \/ 10/.test(hud.wave) && /BASE 100 \/ 100/.test(hud.base), "HUD: wave pill '" + hud.wave + "', base meter '" + hud.base + "', coins " + hud.coins);
      // the bot plays wave 1 with the mouse + WASD
      const c0 = (await st(p)).mg.armory.coins;
      const fr = await botWave(d, 120000, "wave1-fight");
      let s = await st(p);
      check(s.step === "cleared" || s.step === "shop", "the bot (real mouse aim + WASD, " + fr + " decisions) clears wave 1 (step " + s.step + ", base " + (s.kit && s.kit.baseHp) + ")");
      check(s.mg.armory.coins > c0 + 15, "wave 1 paid coins: " + c0 + " -> " + s.mg.armory.coins + " (banked in the armory)");
      check(s.mg.armory.run && s.mg.armory.run.m === 6 && s.mg.armory.run.w === 1, "the wave-1 checkpoint is saved (" + JSON.stringify(s.mg.armory.run) + ")");
      await shot(d, "wave1-cleared");
      await stepIs(p, "shop", 8000);
      await sleep(700);
      // buy the Foam Rifle (card 2) with the keyboard
      const before = (await st(p)).mg.armory;
      await p.keyboard.press("Digit2"); await sleep(500);
      s = await st(p);
      if (before.coins >= 60) check((s.mg.armory.own & 2) && s.mg.armory.coins === before.coins - 60 && s.kit.weapon === "foam", "key 2 buys the Foam Rifle (60): " + before.coins + " -> " + s.mg.armory.coins + ", now in your hands (" + s.kit.weapon + ")");
      else check(!(s.mg.armory.own & 2) && s.mg.armory.coins === before.coins, "can't afford the Foam Rifle yet (" + before.coins + "): nothing spent");
      await look(d, "shop2");
      await p.keyboard.press("KeyR");
      await stepIs(p, "wave", 5000);
      await sleep(4000);
      await look(d, "wave2");
      // the fail path: the base falls -> GAME OVER -> retry the same wave
      await p.evaluate(() => window.__platy.mg.skipTo("over"));
      const go = await waitFor(p, () => document.getElementById("mgOver").classList.contains("on"), 6000, "game over card");
      const goTxt = await p.evaluate(() => document.querySelector("#mgOver .otitle").textContent + " | " + document.querySelector("#mgOver .sub").textContent + " | " + document.querySelector("#mgOver .oretry").textContent);
      check(!!go && /THE BASE FELL/.test(goTxt) && /coins and weapons are safe/.test(goTxt) && /Try wave 2 again/.test(goTxt), "game over card: '" + goTxt + "'");
      await sleep(900);
      await shot(d, "gameover");
      s = await st(p);
      check(!s.mg.beaten[5], "a game over records no win");
      const coinsAtFall = s.mg.armory.coins;
      await p.click("#mgOver .oretry");
      check(!!(await stepIs(p, "shop", 6000)), "retry -> the shop before wave 2 again");
      s = await st(p);
      check(s.wave === 2 && s.kit.baseHp === 100 && s.mg.armory.coins === coinsAtFall, "retry: wave 2, base repaired to 100, coins kept (" + s.mg.armory.coins + ")");
      await sleep(900); await p.keyboard.press("KeyR"); check(!!(await stepIs(p, "wave", 5000)), "READY after the retry starts wave 2 again"); await sleep(800);
      // leave from the menu button -> the leave dialog says the coins are saved
      await p.click("#menuBtn"); await sleep(900); // the dialog ignores LEAVE for its first 700 ms (an accidental double tap)
      const lv = await p.evaluate(() => document.querySelector("#leaveDlg .sub").textContent);
      check(/coins and weapons are saved/.test(lv), "leave dialog: '" + lv + "'");
      await p.click("#leaveGo");
      check(!!(await inMenu(p)), "left to the menu");
      s = await st(p);
      check(s.mg.armory.run && s.mg.armory.run.w === 1, "the checkpoint still says wave 1 cleared (CONTINUE = wave 2)");
      await d.ctx.close();
    }

    // ======================================================================= EXTRAS: every hook, the budget, the kit's boss
    if (run("extras")) {
      log("EXTRAS: hooks, budget at the busiest moment, kit boss");
      const d = await device("desk");
      const p = d.page;
      await p.evaluate(() => { window.__platy.mg.unlockAll(); window.__platy.mg.setArmory({ e: 3000, s: 0, own: 15, up: "222010" }); window.__platy.progress.store.update((doc) => { doc.mg.bt = "11111"; }, { durable: true }); });
      await p.evaluate(() => window.__platy.startMinigame(6));
      await stepIs(p, "intro", 20000);
      await sleep(1200);
      for (const h of ["shop", "wave1", "wave5", "wave9"]) {
        await p.evaluate((x) => window.__platy.mg.skipTo(x), h);
        await look(d, "hook-" + h, { wait: h === "shop" ? 900 : 5000 });
      }
      // nobody defends: when the platypie start eating the base the game SAYS so and points there (the high camera can
      // have them under the bottom edge / behind the HQ roof)
      await p.evaluate(() => { window.__calls = []; const u = window.__platy.ui, oc = u.call; u.call = function (a, b) { window.__calls.push(a + " / " + b); return oc.apply(this, arguments); }; window.__platy.mg.setArmory({ e: 0, s: 0, own: 1, up: "000000" }); window.__platy.mg.skipTo("wave4"); }); // no turrets: they would defend it
      const eaten = await waitFor(p, () => window.__platy.ctx.debug.mg6.dk.baseHp < 94, 60000, "the base is eaten");
      await sleep(400);
      const warn = await p.evaluate(() => ({ calls: window.__calls, ping: document.getElementById("ping").className }));
      check(!!eaten && warn.calls.some((c) => /AT THE BASE/.test(c)), "the base is being eaten -> a call-out (+ the arrow when they are off screen) (" + JSON.stringify(warn) + ")");
      await shot(d, "base-eaten");
      await p.evaluate(() => window.__platy.mg.setArmory({ e: 3000, s: 0, own: 15, up: "222010" }));
      await p.evaluate(() => window.__platy.mg.skipTo("busy"));
      await sleep(2500);
      // shoot into the crowd while it is busiest (tracers + plush + confetti)
      await p.mouse.move(640, 300); await p.mouse.down();
      await sleep(2500);
      const busy = await look(d, "busy", { wait: 100, note: "(busiest: 40 platypie + plush + fx)" });
      await p.mouse.up();
      log("    busy kit: " + JSON.stringify(busy.s.kit));
      const probe = await p.evaluate(() => {
        const P = window.__platy, THREE = P.ctx.THREE, by = {};
        P.scene.traverseVisible((o) => { if (!o.isMesh) return; const g = o.geometry; let n = (g.index ? g.index.count : g.attributes.position.count) / 3; if (o.isInstancedMesh) n *= o.count; let top = o; while (top.parent && top.parent !== P.scene) top = top.parent; const k = (top.name || top.type) + ">" + (o.name || o.type); by[k] = (by[k] || 0) + n; });
        void THREE;
        return Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => Math.round(v) + " " + k);
      });
      log("    biggest: " + probe.join(" | "));
      await p.evaluate(() => window.__platy.mg.skipTo("wave3")); await sleep(2500);
      await p.evaluate(() => window.__platy.mg.skipTo("cleared"));
      const cl = await waitFor(p, () => ["cleared", "shop"].includes(window.__platy.state().step), 8000, "cleared");
      check(!!cl, "skipTo cleared -> the wave clears");
      await p.evaluate(() => window.__platy.mg.skipTo("kitboss"));
      await sleep(6000);
      let s = await st(p);
      check(s.kit && s.kit.boss && s.kit.boss.id === "chonkers", "the kit's boss (General Chonkers) is on the field (" + JSON.stringify(s.kit && s.kit.boss) + ")");
      await look(d, "kitboss", { wait: 200, note: "(boss + escorts)" });
      // shoot the boss down via the kit (its defeat poofs it into a giant plush)
      await p.evaluate(() => { const dk = window.__platy.ctx.debug.mg6.dk; dk.killAll(true); });
      await sleep(2500);
      s = await st(p);
      check(s.kit && !s.kit.boss, "the boss poofs into a giant plush and leaves the field");
      await shot(d, "kitboss-plush");
      await p.evaluate(() => window.__platy.mg.skipTo("victory"));
      await sleep(3000);
      await look(d, "victory", { wait: 200 });
      // hold Enter through the final cutscene: must end in the menu with the result
      await p.keyboard.down("Enter"); await sleep(2500); await p.keyboard.up("Enter");
      const back = await inMenu(p, 30000);
      check(!!back, "holding Enter through the final cutscene still ends in the menu");
      s = await st(p);
      check(s.mg.beaten[5] && s.run.result && s.run.result.mg === 6 && s.run.result.unit === "coins", "M6 beaten via the skip; result " + JSON.stringify(s.run.result));
      await d.ctx.close();
    }

    // ======================================================================= PHONE (touch)
    if (run("phone")) {
      log("PHONE: 390x844 touch");
      const d = await device("phone", { phone: true });
      const p = d.page;
      await p.evaluate(() => { window.__platy.mg.unlockAll(); window.__platy.mg.setArmory({ e: 500, s: 0, own: 1, up: "000000" }); });
      await p.evaluate(() => window.__platy.startMinigame(6));
      await stepIs(p, "intro", 20000);
      await sleep(2500);
      await waitFor(p, () => window.__platy.mg.visible().cover < 0.5 && !!document.querySelector(".cine-cap") && document.querySelector(".cine-cap").textContent.length > 0, 12000, "intro caption (title card gone)");
      await look(d, "intro");
      await p.evaluate(() => window.__platy.mg.skipTo("shop"));
      await look(d, "shop");
      const sheet = await p.evaluate(() => { const r = document.getElementById("shop").getBoundingClientRect(); return { top: r.top, bottom: r.bottom, h: innerHeight }; });
      check(sheet.bottom <= sheet.h + 1 && sheet.top >= sheet.h * 0.35, "phone: the shop is a bottom sheet (" + JSON.stringify(sheet) + ")");
      // tap the Foam Rifle card
      const card = await p.evaluate(() => { const c = document.querySelectorAll("#shop .scard")[1].getBoundingClientRect(); return { x: c.left + c.width / 2, y: c.top + c.height / 2 }; });
      await p.touchscreen.tap(card.x, card.y); await sleep(500);
      let s = await st(p);
      check((s.mg.armory.own & 2) && s.kit.weapon === "foam", "phone: tapping the Foam Rifle card buys it (" + s.mg.armory.coins + " coins left)");
      const rd = await p.evaluate(() => { const c = document.querySelector("#shop .sready").getBoundingClientRect(); return { x: c.left + c.width / 2, y: c.top + c.height / 2 }; });
      await p.touchscreen.tap(rd.x, rd.y);
      check(!!(await stepIs(p, "wave", 5000)), "phone: tapping READY starts the wave");
      await sleep(1000);
      // buttons: the Fire button is on screen and never under the move stick
      const lay = await p.evaluate(() => {
        const r = (id) => { const e = document.getElementById(id); if (!e) return null; const cs = getComputedStyle(e); if (cs.display === "none" || cs.visibility === "hidden" || e.classList.contains("hide")) return null; const b = e.getBoundingClientRect(); return b.width ? { l: b.left, t: b.top, r: b.right, b: b.bottom } : null; };
        const stick = { l: 0, t: innerHeight * 0.55, r: innerWidth * 0.45, b: innerHeight };
        const ids = ["btnFire", "btnPotion", "btnJump", "trk0"];
        const out = {};
        for (const id of ids) { const b = r(id) || (id === "trk0" ? (() => { const e = document.querySelector("#tricks .trk.on"); if (!e) return null; const x = e.getBoundingClientRect(); return { l: x.left, t: x.top, r: x.right, b: x.bottom }; })() : null); out[id] = b; }
        const st2 = window.__platy.ui.el.stick ? window.__platy.ui.el.stick.getBoundingClientRect() : null;
        return { out, stick, stickEl: st2 ? { l: st2.left, t: st2.top, r: st2.right, b: st2.bottom } : null, w: innerWidth, h: innerHeight };
      });
      const fire = lay.out.btnFire;
      check(!!fire && fire.r <= lay.w && fire.b <= lay.h && fire.l > lay.w * 0.45, "phone: the red Fire button is on screen, right side (" + JSON.stringify(fire) + ")");
      const overlap = (a, b) => a && b && a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
      const stickBox = lay.stickEl && lay.stickEl.r > 0 ? lay.stickEl : lay.stick;
      check(!overlap(fire, stickBox) && !overlap(lay.out.trk0, stickBox), "phone: Fire and the weapon buttons never sit on the move stick");
      // the Fire button really shoots: a waddler right in front, tap Fire a few times
      await p.evaluate(() => { const P = window.__platy, dk = P.ctx.debug.mg6.dk, pl = P.state().player; dk.spawn("waddler", pl.x, pl.z - 4, { route: null }); window.__hits = 0; window.__p0 = dk.state().plush; const of = P.ctx.abilities.shoot.onFire; P.ctx.abilities.shoot.onFire = (o, dx, dz, t, d) => { if (t) window.__hits++; of(o, dx, dz, t, d); }; });
      for (let k = 0; k < 6; k++) { await p.touchscreen.tap(fire.l + (fire.r - fire.l) / 2, fire.t + (fire.b - fire.t) / 2); await sleep(260); }
      await sleep(400);
      const hit = await p.evaluate(() => ({ hits: window.__hits, plushBefore: window.__p0, plushNow: window.__platy.ctx.debug.mg6.dk.state().plush }));
      check(hit.hits >= 2 && hit.plushNow > hit.plushBefore, "phone: tapping the Fire button shoots the waddler (" + JSON.stringify(hit) + ")");
      await sleep(5000);
      await look(d, "wave");
      await p.evaluate(() => window.__platy.mg.skipTo("busy"));
      await sleep(3000);
      await look(d, "busy", { wait: 100 });
      await p.evaluate(() => window.__platy.mg.skipTo("over"));
      await waitFor(p, () => document.getElementById("mgOver").classList.contains("on"), 6000, "game over card");
      await sleep(900);
      await shot(d, "gameover");
      // leave through the game over card's "Back to minigames"
      await p.evaluate(() => document.querySelector("#mgOver .oleave").click());
      check(!!(await inMenu(p)), "phone: 'Back to minigames' leaves to the menu");
      await d.ctx.close();
    }

    // ======================================================================= WIN: CONTINUE at wave 10, a real board run
    if (run("win")) {
      log("WIN: CONTINUE from wave 10 (board run), the bot plays it, the final cutscene, the board");
      const d = await device("desk");
      const p = d.page;
      await p.evaluate(() => { window.__platy.mg.unlockAll(); window.__platy.mg.setArmory({ e: 2400, s: 0, own: 15, up: "322010", run: { m: 6, w: 9 } }); });
      await p.evaluate(() => window.__platy.progress.store.update((doc) => { doc.mg.bt = "11111"; }, { durable: true }));
      const nm = await p.evaluate(() => window.__platy.online.claimName("Base Tester"));
      check(nm && nm.ok, "a board name is claimed (no account: just a name)");
      await p.evaluate(() => window.__platy.ui.showMenu(window.__platy.progress));
      await sleep(400);
      await p.evaluate(() => { const s = document.getElementById("menuScroll"); s.scrollTo({ top: s.scrollHeight, behavior: "instant" }); });
      await sleep(400);
      await p.click("#mg6"); await sleep(500);
      const pick = await p.evaluate(() => document.getElementById("resumePick").classList.contains("on"));
      check(pick, "M6 with a checkpoint asks CONTINUE / START OVER");
      await p.keyboard.press("Digit1");
      const lo = await waitFor(p, () => { const s = window.__platy.state(); return s.mode === "level" && s.levelN === 106 ? s.levelOpts : null; }, 20000, "M6 continue");
      check(lo && lo.cont && lo.cont.wave === 10, "CONTINUE -> ctx.levelOpts.cont = { wave: 10 } (" + JSON.stringify(lo) + ")");
      check(!!(await stepIs(p, "shop", 20000)), "CONTINUE opens the shop before wave 10 (no intro)");
      let s = await st(p);
      check(s.wave === 10 && !s.run.assisted, "wave 10, a clean (not assisted) run");
      await sleep(800);
      await p.keyboard.press("KeyR");
      await stepIs(p, "wave", 5000);
      const frames = await botWave(d, 300000, "wave10-fight");
      s = await st(p);
      log("    after the bot: step " + s.step + " base " + (s.kit && s.kit.baseHp) + " coins " + s.mg.armory.coins + " (" + frames + " decisions)");
      check(s.step === "victory" || s.mode === "menu" || s.step === "done", "the bot clears wave 10 -> victory");
      await sleep(3200);
      await look(d, "victory-real", { wait: 100 });
      const coins = (await st(p)).mg.armory.coins;
      // hold Enter: skip the final cutscene
      await p.keyboard.down("Enter"); await sleep(2200); await p.keyboard.up("Enter");
      check(!!(await inMenu(p, 40000)), "the end card -> back to the menu");
      await sleep(1500);
      s = await st(p);
      const res = s.run.result;
      check(s.mg.beaten[5] && s.mg.unlocked[6], "M6 beaten, M7 unlocked");
      check(res && res.mg === 6 && res.unit === "coins" && res.value === coins && !res.practice, "result: " + JSON.stringify(res) + " (coins " + coins + ")");
      check(s.mg.best[5] === coins, "personal best = " + s.mg.best[5]);
      check(s.mg.armory.run === null && s.mg.armory.coins === coins && (s.mg.armory.own & 15) === 15, "checkpoint cleared; coins + weapons kept for M7");
      const subs = await waitFor(p, () => (window.__mockSubs || []).filter((x) => x.board === "platypus-m6"), 8000, "submission");
      check(subs && subs.length === 1 && subs[0].value === coins && subs[0].low === false, "board platypus-m6 got " + JSON.stringify(subs));
      const card = await p.evaluate(() => document.querySelector("#runCard .ttl").textContent + " | " + document.querySelector("#runCard .runres").textContent);
      check(/MINIGAME 6/.test(card) && /COINS/i.test(card), "run card: '" + card + "'");
      await shot(d, "menu-after-win");
      await d.ctx.close();
    }

    // ======================================================================= LEVEL 16 after the minigame: the shared fort is unchanged
    if (run("l16")) {
      log("L16: Level 16 after M6 (shared fort16 restored)");
      const d = await device("desk");
      const p = d.page;
      await p.evaluate(() => { window.__platy.mg.unlockAll(); window.__platy.unlockAll(); });
      await p.evaluate(() => window.__platy.startMinigame(6));
      await stepIs(p, "intro", 20000);
      await sleep(1000);
      await p.evaluate(() => window.__platy.mg.skipTo("wave3"));
      await sleep(4000);
      await p.evaluate(() => window.__platy.quit());
      await inMenu(p);
      await p.evaluate(() => window.__platy.startLevel(16));
      await waitFor(p, () => { const s = window.__platy.state(); return s.mode === "level" && s.levelN === 16 && s.step && s.step !== "boot"; }, 60000, "level 16");
      await sleep(1500);
      await p.evaluate(() => window.__platy.skipTo("yard"));
      await sleep(5000);
      const s = await st(p);
      const fort = await p.evaluate(() => { const f = window.__platy.world; return { name: f && f.name, blockers: f && f.camBlockers ? f.camBlockers.length : -1, kit: f ? f.group.children.some((c) => c.name === "defenseKit") : null, combat: f ? f.group.children.some((c) => c.name === "combat") : null, hidden: window.__platy.player.hidden }; });
      check(s.step === "yard" && fort.name === "fort16" && fort.blockers > 100 && !fort.kit && fort.combat && !fort.hidden, "Level 16 yard after M6: " + JSON.stringify(fort));
      const v = await p.evaluate(() => window.__platy.mg.visible());
      check(v.cover < 0.5 && v.glMean > 0.03 && v.glStd > 0.02, "Level 16 is visible (" + JSON.stringify(v) + ")");
      await shot(d, "l16-yard");
      await d.ctx.close();
    }
  } catch (e) {
    check(false, "the test itself crashed: " + (e.stack || e.message || e));
  }
  log("budget max over all hooks: " + budgetMax.calls + " calls, " + budgetMax.tris + " tris (at " + budgetMax.at + ")");
  check(errors.length === 0, "no console errors" + (errors.length ? ":\n    " + errors.slice(0, 12).join("\n    ") : ""));
  clearTimeout(wd);
  try { await browser.close(); } catch (e) { /* ignore */ }
  srv.close();
  log(fails.length ? "FAILED " + fails.length + ":\n  " + fails.join("\n  ") : "ALL OK");
  process.exit(fails.length ? 1 : 0);
})();
