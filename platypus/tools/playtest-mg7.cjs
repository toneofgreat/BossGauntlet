// playtest-mg7.cjs - MINIGAME 7 "DEFEND THE BASE: WAVES 11-20" end to end in a headless browser (MINIGAMES.md Part C tests).
// Serves the repo root like platyfy.com; the relay answers 404 and ../platyfy-online.js is replaced by an in-page MOCK
// (board submissions recorded in window.__mockSubs).
//   node tools/playtest-mg7.cjs            everything
//   node tools/playtest-mg7.cjs --only=a,b  parts: fresh, extras, phone, win, l16
// fresh   an armory as M6 leaves it (coins + Foam/Bubble/Pillow + upgrades), open M7 FROM THE MENU (click the circle):
//         title card, intro (power-ups, west gate, good weapons), the shop shows the M6 weapons as owned (carried over) and
//         the tier-7 weapons for sale; buy the Laser Rifle with key 5; wave 11 played by a bot through REAL input (mouse aim
//         + hold, WASD, Q grenades): coins, plush, power-up tips, the wave-11 checkpoint; the base falls -> GAME OVER ->
//         "Try wave 12 again" -> the shop; leave -> menu, the checkpoint kept
// extras  every skipTo hook: objective / visible() / render calls + tris; the busiest moment (40 powered platypie + plush +
//         fx) and the boss fight must stay < 150 calls / < 250k tris; boss phase 2, the General poofs, victory, skip -> menu
// phone   390x844 touch: intro, shop sheet, tap-buy, READY, the red Fire button really shoots, buttons never under the stick,
//         the boss on a phone, game over -> "Back to minigames"
// win     CONTINUE from wave 20 (a non-assisted board run), the bot fights GENERAL CHONKERS + escorts to the end, the giant
//         plush with his cap, hold Enter through the final cutscene -> menu; M7 beaten, M8 unlocked, board = coins
// l16     Level 16 after the minigame still looks and plays as before (screenshot + state)
// Screenshots: tools/shots/mg7-<hook>-<w>x<h>.png  (READ THEM)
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
const LN = 107;
// what M6 leaves behind: ~1,900 coins earned with Foam + Bubble + Pillow bought, grenades 2, armor 1, turret 1, magnet
const AFTER_M6 = { e: 3200, s: 1170, own: 15, up: "211010", run: null };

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
  for (const f of fs.readdirSync(SHOTS)) if (f.startsWith("mg7-")) fs.unlinkSync(path.join(SHOTS, f));
  const srv = await serve();
  const URL0 = "http://127.0.0.1:" + srv.address().port + "/platypus/index.html";
  const browser = await puppeteer.launch({ headless: true, args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--mute-audio", "--autoplay-policy=no-user-gesture-required"], defaultViewport: { width: 1280, height: 720 } });
  const wd = setTimeout(async () => { log("WATCHDOG"); try { await browser.close(); } catch (_) {} process.exit(2); }, 2100000);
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
  const shot = async (d, name) => { const f = path.join(SHOTS, "mg7-" + name + "-" + d.w + "x" + d.h + ".png"); try { await d.page.screenshot({ path: f }); } catch (e) { /* closed */ } return f; };
  const inMenu = (page, ms) => waitFor(page, () => { const s = window.__platy.state(); return s.mode === "menu" && !document.getElementById("start").classList.contains("hidden"); }, ms || 60000, "menu");
  const stepIs = (page, step, ms) => waitFor(page, (a) => { const s = window.__platy.state(); return s.mode === "level" && s.levelN === a[1] && s.step === a[0]; }, ms || 30000, "step " + step, [step, LN]);
  const setBt = (p, bt) => p.evaluate((b) => window.__platy.progress.store.update((doc) => { doc.mg.bt = b; }, { durable: true }), bt);
  async function look(d, hook, o) {
    o = o || {};
    await sleep(o.wait || 900);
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
    let mouseDown = false, lastQ = 0, frames = 0, shotTaken = false, bossShot = false;
    while (Date.now() - t0 < maxMs) {
      const info = await p.evaluate(() => {
        const P = window.__platy, s = P.state(), dk = P.ctx.debug.mg7.dk;
        const pl = s.player, th = dk.threat(), nr = dk.nearest(pl.x, pl.z);
        let tgt = th && Math.hypot(th.x - pl.x, th.z - pl.z) < 13 ? th : (nr && Math.hypot(nr.x - pl.x, nr.z - pl.z) < 9 ? nr : th);
        // the boss: shoot escorts near the base first, otherwise the General
        let scr = null, clump = 0;
        if (tgt) {
          const o = { x: 0, y: 0, visible: false };
          P.ctx.project(new P.ctx.THREE.Vector3(tgt.x, (tgt.y || 0) + (tgt.isBoss ? 1.2 : 0.35), tgt.z), o);
          scr = o;
          for (const e of dk.enemies) if (e.alive && Math.hypot(e.x - tgt.x, e.z - tgt.z) < 2.5) clump++;
        }
        return { firing: !!(s.svc.abilities.shoot && s.svc.abilities.shoot.firing), step: s.step, mode: s.mode, wave: s.wave, cine: s.cinema.playing, pl, tgt: tgt ? { x: tgt.x, z: tgt.z, boss: !!tgt.isBoss } : null, scr, clump, kit: s.kit, gren: s.kit ? s.kit.grenades : 0 };
      });
      if (info.mode !== "level" || info.step !== "wave") break;
      frames++;
      if (process.env.BOTLOG && frames % 15 === 0) log("    bot: pl " + info.pl.x.toFixed(1) + "," + info.pl.z.toFixed(1) + " tgt " + JSON.stringify(info.tgt) + " base " + info.kit.baseHp + " left " + info.kit.wave.left + " boss " + JSON.stringify(info.kit.boss) + " down " + info.kit.down);
      if (info.cine) { await sleep(200); continue; }
      if (info.tgt) {
        // stand ~5 m from the target on the base side (the General: ~10 m, out of his slam circle)
        const sd = info.tgt.boss ? 10 : 5;
        let gx = info.tgt.x, gz = Math.min(info.tgt.z + sd, 84.5);
        if (info.tgt.z > 80) { gz = 83.5; gx = info.tgt.x + (info.tgt.x < 9 ? 3 : -3); }
        if (info.tgt.x < 1.5 && info.tgt.z > 84) { gx = Math.max(info.tgt.x + 4, -1); gz = 84; } // the west face of the base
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
        if (!bossShot && o.bossLabel && info.kit && info.kit.boss && info.tgt.boss && info.scr && info.scr.visible) { bossShot = true; await sleep(300); await look(d, o.bossLabel, { wait: 50, note: "(the real boss fight)" }); }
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
    // ======================================================================= FRESH: menu -> intro -> shop -> wave 11 (bot) -> fail path
    if (run("fresh")) {
      log("FRESH: from the menu (armory carried from M6), intro, shop, buy the Laser, wave 11 by a bot, game over + retry");
      const d = await device("desk");
      const p = d.page;
      await p.evaluate((a) => { window.__platy.mg.unlockAll(); window.__platy.mg.setArmory(a); }, AFTER_M6);
      await setBt(p, "111111");
      await p.evaluate(() => window.__platy.ui.showMenu(window.__platy.progress));
      await sleep(300);
      const c0 = (await st(p)).mg.armory.coins;
      await p.evaluate(() => { const s = document.getElementById("menuScroll"); s.scrollTo({ top: s.scrollHeight, behavior: "instant" }); });
      await sleep(400);
      await shot(d, "menu");
      await p.click("#mg7");
      const started = await waitFor(p, (n) => { const s = window.__platy.state(); return s.mode === "level" && s.levelN === n; }, 30000, "M7 started", LN);
      check(!!started, "clicking the M7 circle on the menu starts minigame 7");
      await sleep(1600);
      await shot(d, "title");
      await stepIs(p, "intro", 15000);
      await waitFor(p, () => window.__platy.state().cinema.playing, 15000, "intro cutscene");
      // every caption line the intro shows (a MutationObserver: lines can be shorter than a poll)
      await p.evaluate(() => { window.__caps = []; const grab = () => { const c = document.querySelector(".cine-cap"); const t = c ? c.textContent : ""; if (t && window.__caps[window.__caps.length - 1] !== t) window.__caps.push(t); }; new MutationObserver(grab).observe(document.body, { subtree: true, childList: true, characterData: true }); grab(); });
      await sleep(2500);
      await look(d, "intro", { wait: 200 });
      const caps = new Set();
      const t0 = Date.now();
      while (Date.now() - t0 < 40000) {
        const c = await p.evaluate(() => { const c = document.querySelector(".cine-cap"); const s = window.__platy.state(); return { t: c ? c.textContent : "", step: s.step }; });
        if (c.t) { if (!caps.has(c.t) && /WEST GATE/.test(c.t)) { await sleep(900); await look(d, "intro-west", { wait: 50 }); } caps.add(c.t); }
        if (c.step !== "intro") break;
        await sleep(300);
      }
      for (const t of await p.evaluate(() => window.__caps)) caps.add(t);
      const all = Array.from(caps).join(" | ");
      check(/POWER-UPS/.test(all) && /WEST GATE/.test(all) && /ACTUALLY GOOD/.test(all) && /wave 20/i.test(all), "the sergeant explains power-ups, the west gate, the good weapons and the goal (" + caps.size + " lines)");
      const shop = await stepIs(p, "shop", 20000);
      check(!!shop, "the intro ends in the shop (before wave 11)");
      await sleep(700);
      const so = await p.evaluate(() => ({ on: window.__platy.ui.shopOpen, title: (document.querySelector("#shop h2, #shop .stitle") || {}).textContent, cards: Array.from(document.querySelectorAll("#shop .scard")).map((c) => c.querySelector(".nm").textContent + ":" + (c.textContent.match(/TAP TO USE|IN YOUR HANDS|WEAPON|UPGRADE|LEVEL[^A-Z]*/) || [""])[0]), ready: document.querySelector("#shop .sready").textContent }));
      log("    shop: " + so.cards.join(", "));
      check(so.on && /Laser Rifle:WEAPON/.test(so.cards.join()) && /Freeze Ray/.test(so.cards.join()) && /Cushion Rocket/.test(so.cards.join()) && /Base Shield/.test(so.cards.join()) && /READY! Start wave 11/.test(so.ready), "the shop sells the tier-7 weapons + Base Shield, READY starts wave 11");
      check(/Pillow Blaster:(TAP TO USE|IN YOUR HANDS)/.test(so.cards.join()) && /Foam Rifle:(TAP TO USE|IN YOUR HANDS)/.test(so.cards.join()), "the weapons bought in M6 are still owned (carried over)");
      const s0 = await st(p);
      check(s0.mg.armory.coins === c0 && s0.kit.weapon === "pillow", "the M6 coins carried over (" + s0.mg.armory.coins + ") and the best M6 weapon is in hand (" + s0.kit.weapon + ")");
      await look(d, "shop");
      await p.keyboard.press("Digit5"); await sleep(600);
      let s = await st(p);
      check((s.mg.armory.own & 16) && s.mg.armory.coins === c0 - 900 && s.kit.weapon === "laser", "key 5 buys the Laser Rifle (900): " + c0 + " -> " + s.mg.armory.coins + ", in your hands (" + s.kit.weapon + ")");
      await shot(d, "shop-laser");
      await p.keyboard.press("KeyR");
      check(!!(await stepIs(p, "wave", 5000)), "R = READY starts wave 11");
      await sleep(1500);
      const w1 = await look(d, "wave11-start", { wait: 300 });
      const cut = await p.evaluate(() => { const t = document.getElementById("objText"); return t.scrollWidth > t.clientWidth + 1; });
      check(/^Protect the base! 41 platypie left/.test(w1.obj) && !cut, "objective: '" + w1.obj + "' (not cut off: " + !cut + ")");
      const hud = await p.evaluate(() => ({ wave: document.getElementById("wavePill").textContent, base: document.getElementById("excite") ? document.getElementById("excite").textContent : "", coins: window.__platy.ui.el.coinTxt.textContent }));
      check(/WAVE 11 \/ 20/.test(hud.wave) && /BASE 150 \/ 150/.test(hud.base), "HUD: wave pill '" + hud.wave + "', base meter '" + hud.base + "', coins " + hud.coins);
      const c1 = (await st(p)).mg.armory.coins;
      const fr = await botWave(d, 300000, "wave11-fight");
      s = await st(p);
      check(s.step === "cleared" || s.step === "shop", "the bot (real mouse aim + WASD, " + fr + " decisions) clears wave 11 (step " + s.step + ", base " + (s.kit && s.kit.baseHp) + ")");
      check(s.mg.armory.coins > c1 + 150, "wave 11 paid coins: " + c1 + " -> " + s.mg.armory.coins + " (banked in the armory)");
      check(s.mg.armory.run && s.mg.armory.run.m === 7 && s.mg.armory.run.w === 11, "the wave-11 checkpoint is saved (" + JSON.stringify(s.mg.armory.run) + ")");
      check(s.seenPower && s.seenPower.length >= 3, "power-up tips were shown for: " + JSON.stringify(s.seenPower));
      await shot(d, "wave11-cleared");
      const clr = await p.evaluate(() => ({ step: window.__platy.state().step, obj: document.getElementById("objective").textContent }));
      check(clr.step !== "cleared" || /Wave 11 cleared/.test(clr.obj), "between the wave and the shop the objective says the wave is cleared ('" + clr.obj + "'), never '0 platypie left'");
      const lab = await p.evaluate(() => document.querySelector("#btnPotion .lab").textContent);
      check(lab === "Grenade", "the green button is labelled '" + lab + "' (it throws grenades)");
      await stepIs(p, "shop", 8000);
      await sleep(700);
      await look(d, "shop12");
      await p.keyboard.press("KeyR");
      await stepIs(p, "wave", 5000);
      await sleep(6000);
      await look(d, "wave12");
      await p.evaluate(() => window.__platy.mg.skipTo("over"));
      const go = await waitFor(p, () => document.getElementById("mgOver").classList.contains("on"), 6000, "game over card");
      const goTxt = await p.evaluate(() => document.querySelector("#mgOver .otitle").textContent + " | " + document.querySelector("#mgOver .sub").textContent + " | " + document.querySelector("#mgOver .oretry").textContent);
      check(!!go && /THE BASE FELL/.test(goTxt) && /coins and weapons are safe/.test(goTxt) && /Try wave 12 again/.test(goTxt), "game over card: '" + goTxt + "'");
      await sleep(900);
      await shot(d, "gameover");
      s = await st(p);
      check(!s.mg.beaten[6], "a game over records no win");
      const coinsAtFall = s.mg.armory.coins;
      await p.click("#mgOver .oretry");
      check(!!(await stepIs(p, "shop", 6000)), "retry -> the shop before wave 12 again");
      s = await st(p);
      check(s.wave === 12 && s.kit.baseHp === 150 && s.mg.armory.coins === coinsAtFall, "retry: wave 12, base repaired to 150, coins kept (" + s.mg.armory.coins + ")");
      await sleep(900); await p.keyboard.press("KeyR"); check(!!(await stepIs(p, "wave", 5000)), "READY after the retry starts wave 12 again"); await sleep(800);
      await p.click("#menuBtn"); await sleep(900);
      const lv = await p.evaluate(() => document.querySelector("#leaveDlg .sub").textContent);
      check(/coins and weapons are saved/.test(lv), "leave dialog: '" + lv + "'");
      await p.click("#leaveGo");
      check(!!(await inMenu(p)), "left to the menu");
      s = await st(p);
      check(s.mg.armory.run && s.mg.armory.run.m === 7 && s.mg.armory.run.w === 11 && (s.mg.armory.own & 16), "the checkpoint still says wave 11 cleared (CONTINUE = wave 12), the Laser is kept");
      await d.ctx.close();
    }

    // ======================================================================= EXTRAS: every hook, the budget, the boss
    if (run("extras")) {
      log("EXTRAS: hooks, budget at the busiest moment, the boss");
      const d = await device("desk");
      const p = d.page;
      await p.evaluate(() => { window.__platy.mg.unlockAll(); window.__platy.mg.setArmory({ e: 9000, s: 0, own: 127, up: "434110" }); });
      await setBt(p, "111111");
      await p.evaluate(() => window.__platy.startMinigame(7));
      await stepIs(p, "intro", 20000);
      await sleep(1200);
      for (const h of ["shop", "wave11", "wave14", "wave17", "wave19"]) {
        await p.evaluate((x) => window.__platy.mg.skipTo(x), h);
        await look(d, "hook-" + h, { wait: h === "shop" ? 900 : 9000 });
      }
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
        return Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, v]) => Math.round(v) + " " + k);
      });
      log("    biggest: " + probe.join(" | "));
      await p.evaluate(() => window.__platy.mg.skipTo("wave13")); await sleep(2500);
      await p.evaluate(() => window.__platy.mg.skipTo("cleared"));
      const cl = await waitFor(p, () => ["cleared", "shop"].includes(window.__platy.state().step), 8000, "cleared");
      check(!!cl, "skipTo cleared -> the wave clears");
      await p.evaluate(() => window.__platy.mg.skipTo("boss"));
      await sleep(5000);
      let s = await st(p);
      check(s.kit && s.kit.boss && s.kit.boss.id === "chonkers" && s.kit.boss.phase === 0, "wave 20: GENERAL CHONKERS is on the field (" + JSON.stringify(s.kit && s.kit.boss) + ")");
      const bo = await look(d, "boss", { wait: 200, note: "(boss + escorts)" });
      check(/GENERAL CHONKERS/.test(bo.obj), "boss objective: '" + bo.obj + "'");
      const bossBar = await p.evaluate(() => { const e = document.getElementById("bossBar") || document.querySelector(".bossbar, #boss"); return e ? e.textContent.trim().slice(0, 40) : ""; });
      log("    boss bar: '" + bossBar + "'");
      await p.evaluate(() => window.__platy.mg.skipTo("bosshalf"));
      await sleep(4000);
      s = await st(p);
      check(s.kit.boss && s.kit.boss.phase === 1, "the General reaches phase 2 at half health (" + JSON.stringify(s.kit.boss) + ")");
      await look(d, "boss-phase2", { wait: 200 });
      await p.evaluate(() => window.__platy.mg.skipTo("bossdown"));
      await sleep(2200);
      s = await st(p);
      check(s.generalDown && !s.kit.boss, "the General poofs into a giant plush (generalDown " + s.generalDown + ")");
      await shot(d, "boss-plush");
      const vic = await waitFor(p, () => window.__platy.state().step === "victory" && window.__platy.state().cinema.playing, 10000, "victory after the General");
      check(!!vic, "the escorts give up -> wave 20 cleared -> victory cutscene");
      await sleep(2500);
      const vv = await look(d, "victory", { wait: 200 });
      const capOn = await p.evaluate(() => { const c = window.__platy.ctx.debug.mg7.cap; return c.visible && !!c.parent; });
      check(capOn, "the giant plush General wears his cap");
      void vv;
      await sleep(2500);
      await shot(d, "victory2");
      await p.keyboard.down("Enter"); await sleep(2500); await p.keyboard.up("Enter");
      const back = await inMenu(p, 30000);
      check(!!back, "holding Enter through the final cutscene still ends in the menu");
      s = await st(p);
      check(s.mg.beaten[6] && s.run.result && s.run.result.mg === 7 && s.run.result.unit === "coins", "M7 beaten via the skip; result " + JSON.stringify(s.run.result));
      const capOff = await p.evaluate(() => { const c = window.__platy.ctx.debug.mg7.cap; return !c.parent; });
      check(capOff, "exit() takes the cap out of the shared fort");
      await d.ctx.close();
    }

    // ======================================================================= PHONE (touch)
    if (run("phone")) {
      log("PHONE: 390x844 touch");
      const d = await device("phone", { phone: true });
      const p = d.page;
      await p.evaluate((a) => { window.__platy.mg.unlockAll(); window.__platy.mg.setArmory(a); }, AFTER_M6);
      await p.evaluate(() => window.__platy.startMinigame(7));
      await stepIs(p, "intro", 20000);
      await sleep(2500);
      await waitFor(p, () => window.__platy.mg.visible().cover < 0.5 && !!document.querySelector(".cine-cap") && document.querySelector(".cine-cap").textContent.length > 0 && window.__platy.state().cinema.playing, 30000, "intro caption (title card gone)");
      await look(d, "intro");
      await p.evaluate(() => window.__platy.mg.skipTo("shop"));
      await look(d, "shop");
      const sheet = await p.evaluate(() => { const r = document.getElementById("shop").getBoundingClientRect(); return { top: r.top, bottom: r.bottom, h: innerHeight }; });
      check(sheet.bottom <= sheet.h + 1 && sheet.top >= sheet.h * 0.3, "phone: the shop is a bottom sheet (" + JSON.stringify(sheet) + ")");
      // tap the Laser Rifle card (the 5th)
      await p.evaluate(() => document.querySelectorAll("#shop .scard")[4].scrollIntoView({ block: "center" }));
      await sleep(300);
      const card = await p.evaluate(() => { const c = document.querySelectorAll("#shop .scard")[4].getBoundingClientRect(); return { x: c.left + c.width / 2, y: c.top + c.height / 2 }; });
      await p.touchscreen.tap(card.x, card.y); await sleep(500);
      let s = await st(p);
      check((s.mg.armory.own & 16) && s.kit.weapon === "laser", "phone: tapping the Laser Rifle card buys it (" + s.mg.armory.coins + " coins left)");
      await shot(d, "shop-laser");
      const rd = await p.evaluate(() => { const c = document.querySelector("#shop .sready").getBoundingClientRect(); return { x: c.left + c.width / 2, y: c.top + c.height / 2 }; });
      await p.touchscreen.tap(rd.x, rd.y);
      check(!!(await stepIs(p, "wave", 5000)), "phone: tapping READY starts the wave");
      await sleep(1000);
      const lay = await p.evaluate(() => {
        const r = (id) => { const e = document.getElementById(id); if (!e) return null; const cs = getComputedStyle(e); if (cs.display === "none" || cs.visibility === "hidden" || e.classList.contains("hide")) return null; const b = e.getBoundingClientRect(); return b.width ? { l: b.left, t: b.top, r: b.right, b: b.bottom } : null; };
        const stick = { l: 0, t: innerHeight * 0.55, r: innerWidth * 0.45, b: innerHeight };
        const out = {};
        for (const id of ["btnFire", "btnPotion", "btnJump"]) out[id] = r(id);
        out.trks = Array.from(document.querySelectorAll("#tricks .trk.on")).map((tr) => { const x = tr.getBoundingClientRect(); return { l: x.left, t: x.top, r: x.right, b: x.bottom }; });
        const st2 = window.__platy.ui.el.stick ? window.__platy.ui.el.stick.getBoundingClientRect() : null;
        return { out, stick, stickEl: st2 ? { l: st2.left, t: st2.top, r: st2.right, b: st2.bottom } : null, w: innerWidth, h: innerHeight };
      });
      const fire = lay.out.btnFire;
      check(!!fire && fire.r <= lay.w && fire.b <= lay.h && fire.l > lay.w * 0.45, "phone: the red Fire button is on screen, right side (" + JSON.stringify(fire) + ")");
      const overlap = (a, b) => a && b && a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
      const stickBox = lay.stickEl && lay.stickEl.r > 0 ? lay.stickEl : lay.stick;
      const zone = { l: 0, t: lay.h * 0.55, r: lay.w * 0.45, b: lay.h };
      const trkHit = (lay.out.trks || []).filter((b) => overlap(b, stickBox) || overlap(b, zone));
      check((lay.out.trks || []).length >= 4 && !trkHit.length, "phone: every weapon button (" + (lay.out.trks || []).length + ") stays clear of the move stick and its left-45 % zone (hits: " + JSON.stringify(trkHit) + ")");
      check(!overlap(fire, stickBox) && !overlap(lay.out.btnPotion, stickBox), "phone: Fire and grenade never sit on the move stick");
      await p.evaluate(() => { const P = window.__platy, dk = P.ctx.debug.mg7.dk, pl = P.state().player; dk.spawn("waddler", pl.x, pl.z - 4, { route: null, power: "shield" }); window.__hits = 0; window.__p0 = dk.state().plush; const of = P.ctx.abilities.shoot.onFire; P.ctx.abilities.shoot.onFire = (o, dx, dz, t, dd) => { if (t) window.__hits++; of(o, dx, dz, t, dd); }; });
      for (let k = 0; k < 8; k++) { await p.touchscreen.tap(fire.l + (fire.r - fire.l) / 2, fire.t + (fire.b - fire.t) / 2); await sleep(260); }
      await sleep(400);
      const hit = await p.evaluate(() => ({ hits: window.__hits, plushBefore: window.__p0, plushNow: window.__platy.ctx.debug.mg7.dk.state().plush }));
      check(hit.hits >= 1 && hit.plushNow > hit.plushBefore, "phone: tapping the Fire button shoots a shielded waddler to plush (" + JSON.stringify(hit) + ")");
      await sleep(5000);
      await look(d, "wave");
      await p.evaluate(() => window.__platy.mg.skipTo("busy"));
      await sleep(3000);
      await look(d, "busy", { wait: 100 });
      await p.evaluate(() => window.__platy.mg.skipTo("boss"));
      await sleep(6000);
      await look(d, "boss", { wait: 100 });
      await p.evaluate(() => window.__platy.mg.skipTo("over"));
      await waitFor(p, () => document.getElementById("mgOver").classList.contains("on"), 6000, "game over card");
      await sleep(900);
      await shot(d, "gameover");
      await p.evaluate(() => document.querySelector("#mgOver .oleave").click());
      check(!!(await inMenu(p)), "phone: 'Back to minigames' leaves to the menu");
      await d.ctx.close();
    }

    // ======================================================================= WIN: CONTINUE at wave 20, a real board run vs the boss
    if (run("win")) {
      log("WIN: CONTINUE from wave 20 (board run), the bot fights the General, the final cutscene, the board");
      const d = await device("desk");
      const p = d.page;
      await p.evaluate(() => { window.__platy.mg.unlockAll(); window.__platy.mg.setArmory({ e: 9000, s: 6000, own: 127, up: "434110", run: { m: 7, w: 19 } }); });
      await setBt(p, "111111");
      const nm = await p.evaluate(() => window.__platy.online.claimName("Base Tester"));
      check(nm && nm.ok, "a board name is claimed (no account: just a name)");
      await p.evaluate(() => window.__platy.ui.showMenu(window.__platy.progress));
      await sleep(400);
      await p.evaluate(() => { const s = document.getElementById("menuScroll"); s.scrollTo({ top: s.scrollHeight, behavior: "instant" }); });
      await sleep(400);
      await p.click("#mg7"); await sleep(500);
      const pick = await p.evaluate(() => document.getElementById("resumePick").classList.contains("on"));
      check(pick, "M7 with a checkpoint asks CONTINUE / START OVER");
      await p.keyboard.press("Digit1");
      const lo = await waitFor(p, (n) => { const s = window.__platy.state(); return s.mode === "level" && s.levelN === n ? s.levelOpts : null; }, 20000, "M7 continue", LN);
      check(lo && lo.cont && lo.cont.wave === 20, "CONTINUE -> ctx.levelOpts.cont = { wave: 20 } (" + JSON.stringify(lo) + ")");
      check(!!(await stepIs(p, "shop", 20000)), "CONTINUE opens the shop before wave 20 (no intro)");
      let s = await st(p);
      check(s.wave === 20 && !s.run.assisted, "wave 20, a clean (not assisted) run");
      await sleep(800);
      const rl = await p.evaluate(() => document.querySelector("#shop .sready").textContent);
      check(/Fight the General/.test(rl), "READY says '" + rl + "'");
      await p.keyboard.press("KeyR");
      await stepIs(p, "wave", 5000);
      await sleep(1200);
      await look(d, "boss-intro", { wait: 100 });
      const frames = await botWave(d, 480000, "wave20-fight", { bossLabel: "boss-real" });
      s = await st(p);
      log("    after the bot: step " + s.step + " base " + (s.kit && s.kit.baseHp) + " coins " + s.mg.armory.coins + " (" + frames + " decisions) generalDown " + s.generalDown);
      check(s.step === "victory" || s.mode === "menu" || s.step === "done", "the bot beats GENERAL CHONKERS + escorts -> victory");
      await sleep(3200);
      await look(d, "victory-real", { wait: 100 });
      const coins = (await st(p)).mg.armory.coins;
      await p.keyboard.down("Enter"); await sleep(2200); await p.keyboard.up("Enter");
      check(!!(await inMenu(p, 40000)), "the end card -> back to the menu");
      await sleep(1500);
      s = await st(p);
      const res = s.run.result;
      check(s.mg.beaten[6] && s.mg.unlocked[7], "M7 beaten, M8 unlocked");
      check(res && res.mg === 7 && res.unit === "coins" && res.value === coins && !res.practice, "result: " + JSON.stringify(res) + " (coins " + coins + ")");
      check(s.mg.best[6] === coins, "personal best = " + s.mg.best[6]);
      check(s.mg.armory.run === null && s.mg.armory.coins === coins && (s.mg.armory.own & 127) === 127, "checkpoint cleared; coins + weapons kept for M8");
      const subs = await waitFor(p, () => (window.__mockSubs || []).filter((x) => x.board === "platypus-m7"), 8000, "submission");
      check(subs && subs.length === 1 && subs[0].value === coins && subs[0].low === false, "board platypus-m7 got " + JSON.stringify(subs));
      const card = await p.evaluate(() => document.querySelector("#runCard .ttl").textContent + " | " + document.querySelector("#runCard .runres").textContent);
      check(/MINIGAME 7/.test(card) && /COINS/i.test(card), "run card: '" + card + "'");
      await shot(d, "menu-after-win");
      await d.ctx.close();
    }

    // ======================================================================= LEVEL 16 after the minigame: the shared fort is unchanged
    if (run("l16")) {
      log("L16: Level 16 after M7 (shared fort16 restored)");
      const d = await device("desk");
      const p = d.page;
      await p.evaluate(() => { window.__platy.mg.unlockAll(); window.__platy.unlockAll(); window.__platy.mg.setArmory({ e: 9000, s: 0, own: 127, up: "434110" }); });
      await p.evaluate(() => window.__platy.startMinigame(7));
      await stepIs(p, "intro", 20000);
      await sleep(1000);
      await p.evaluate(() => window.__platy.mg.skipTo("boss"));
      await sleep(4000);
      await p.evaluate(() => window.__platy.quit());
      await inMenu(p);
      await p.evaluate(() => window.__platy.startLevel(16));
      await waitFor(p, () => { const s = window.__platy.state(); return s.mode === "level" && s.levelN === 16 && s.step && s.step !== "boot"; }, 60000, "level 16");
      await sleep(1500);
      await p.evaluate(() => window.__platy.skipTo("yard"));
      await sleep(5000);
      const s = await st(p);
      const fort = await p.evaluate(() => { const f = window.__platy.world; return { name: f && f.name, blockers: f && f.camBlockers ? f.camBlockers.length : -1, kit: f ? f.group.children.some((c) => c.name === "defenseKit" || c.name === "mg7Cap") : null, combat: f ? f.group.children.some((c) => c.name === "combat") : null, hidden: window.__platy.player.hidden }; });
      check(s.step === "yard" && fort.name === "fort16" && fort.blockers > 100 && !fort.kit && fort.combat && !fort.hidden, "Level 16 yard after M7: " + JSON.stringify(fort));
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
