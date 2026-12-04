// playtest-mgchain.cjs - INTEGRATION: the whole minigame chain on the REAL minigames in one browser session.
//   node tools/playtest-mgchain.cjs
// A save with ONLY the normal Level 17 ending (lost1): M1 opens; each minigame is started by a real click on its
// circle, played a few seconds (M9: real mouse smacks), then won through the level's own win() (__platy.level().win(),
// which does NOT mark the run assisted, so the real board submission runs against an in-page MOCK of
// ../platyfy-online.js). Checks: the next minigame unlocks after each win, the M6 -> M7 -> M8 armory (coins + a weapon
// bought in the M6 shop) carries over and survives a reload, all ten boards receive the right value / direction,
// the leaderboard UI shows them (M1..M10 tabs), and a save with ONLY won1 (Level 17.5) keeps M1 locked.
// No console errors. Screenshots: tools/shots/mgchain-*.png
const http = require("http"), fs = require("fs"), path = require("path");
const puppeteer = require(path.join(__dirname, "..", "..", "node_modules", "puppeteer"));
const SITE = path.join(__dirname, "..", "..");
const SHOTS = path.join(__dirname, "shots");
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".json": "application/json" };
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
  for (const f of fs.readdirSync(SHOTS)) if (f.startsWith("mgchain-")) fs.unlinkSync(path.join(SHOTS, f));
  const srv = await serve();
  const URL0 = "http://127.0.0.1:" + srv.address().port + "/platypus/";
  const browser = await puppeteer.launch({ headless: true, defaultViewport: { width: 1280, height: 720 },
    args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required", "--mute-audio"] });
  const wd = setTimeout(async () => { log("WATCHDOG"); try { await browser.close(); } catch (_) {} process.exit(2); }, 1200000);
  const errors = [];
  const shot = async (page, name) => { try { await page.screenshot({ path: path.join(SHOTS, "mgchain-" + name + ".png") }); } catch (e) { /* closed */ } };
  const ready = async (page) => {
    await page.waitForFunction(() => window.__platy && !document.getElementById("levelBtn").disabled, { timeout: 60000 });
    await page.evaluate(() => window.__platy.save.ready());
    await sleep(300);
  };
  async function device(tag, viewport) {
    const ctx = browser.createBrowserContext ? await browser.createBrowserContext() : await browser.createIncognitoBrowserContext();
    const page = await ctx.newPage();
    if (viewport) await page.setViewport(viewport);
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
    await ready(page);
    return { ctx, page };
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
  const mgs = (page) => page.evaluate(() => window.__platy.mg.state());
  const inMenu = (page, ms) => waitFor(page, () => { const s = window.__platy.state(); return s.mode === "menu" && !document.getElementById("start").classList.contains("hidden"); }, ms || 90000, "menu");
  const VALUE = (m, A) => m <= 5 ? "time" : m <= 8 ? "coins" : m === 9 ? "smacked" : "plants";

  try {
    // ---------------------------------------------------------------- won1 only: M1 stays locked
    {
      const d = await device("won1");
      const p = d.page;
      await p.evaluate(() => { window.__platy.progress.setEnding(17, "won1"); window.__platy.ui.showMenu(window.__platy.progress); });
      await p.reload({ waitUntil: "load" }); await ready(p);
      const s = await mgs(p);
      const why = await p.$eval("#mg1 .why", (e) => e.textContent);
      check(s.unlocked.every((x) => !x) && why === "Beat Level 17 the normal way", "a save with ONLY won1 (Level 17.5): all minigames locked, M1 says '" + why + "'");
      await p.evaluate(() => document.getElementById("menuScroll").scrollTo({ top: 1e5, behavior: "instant" })); await sleep(400);
      await p.click("#mg1"); await sleep(600);
      check((await p.evaluate(() => window.__platy.state().mode)) === "menu", "clicking the locked M1 starts nothing");
      await shot(p, "won1-only");
      await d.ctx.close();
    }

    // ---------------------------------------------------------------- the chain from a lost1-only save
    const d = await device("chain");
    const p = d.page;
    await p.evaluate(() => { window.__platy.progress.setEnding(17, "lost1"); });
    await p.reload({ waitUntil: "load" }); await ready(p);
    let s = await mgs(p);
    check(s.unlocked[0] && s.unlocked.slice(1).every((x) => !x), "lost1 only: M1 open, M2..M10 locked (" + s.unlocked.map((x) => (x ? 1 : 0)).join("") + ")");
    const on = await waitFor(p, () => window.__platy.online.mgBoardsOn && window.__platy.state().online.enabled, 15000, "fallback live");
    check(!!on, "the (mock) online fallback is live: minigame boards on");
    const nm = await p.evaluate(() => window.__platy.online.claimName("Chain Tester"));
    check(nm && nm.ok, "a board name is claimed");
    // a starting purse for the M6 shop (in the menu: no run is marked assisted)
    await p.evaluate(() => window.__platy.mg.coins(2000));
    const results = {};
    let carried = null;
    for (let m = 1; m <= 10; m++) {
      log("M" + m);
      await p.evaluate(() => document.getElementById("menuScroll").scrollTo({ top: 1e5, behavior: "instant" })); await sleep(500);
      const enabled = await p.$eval("#mg" + m, (e) => !e.classList.contains("locked") && !e.disabled);
      check(enabled, "M" + m + " circle is unlocked");
      await p.click("#mg" + m);
      // M6-M8 with a checkpoint ask CONTINUE / START OVER: none should exist here
      const started = await waitFor(p, (k) => { const s = window.__platy.state(); return s.mode === "level" && s.levelN === 100 + k && s.run.running; }, 90000, "M" + m + " running", m);
      check(!!started, "clicking M" + m + " starts it and its run clock");
      // let the intro play out by itself (no skip seam: the run must stay unassisted for the board)
      const playable = await waitFor(p, (k) => { const s = window.__platy.state(); if (k === 6) return window.__platy.ui.shopOpen; if (k === 9) return s.step === "play"; return !s.cinema.playing && s.step !== "intro"; }, 150000, "M" + m + " playable", m);
      check(!!playable, "M" + m + ": the intro ends by itself and play begins (step " + (await p.evaluate(() => window.__platy.state().step)) + ")");
      await sleep(2500);
      const vis = await p.evaluate(() => window.__platy.mg.visible());
      check(vis.glMean > 0.06 && vis.glStd > 0.02 && vis.cover < 0.3, "M" + m + " in play is not black / covered (" + JSON.stringify(vis) + ")");
      await shot(p, "m" + m + "-play");
      if (m === 6) {
        // M6: buy a weapon in the shop (real keys), carried to M7 and M8
        await sleep(700);
        const before = (await mgs(p)).armory;
        await p.keyboard.press("Digit2"); await sleep(600);
        const after = (await mgs(p)).armory;
        check(after.coins < before.coins && after.own !== before.own, "M6 shop: key 2 buys a weapon (" + before.coins + " -> " + after.coins + " coins, own " + before.own + " -> " + after.own + ")");
        carried = after;
      }
      if (m === 7 || m === 8) {
        const a = (await mgs(p)).armory;
        check(carried && (a.own & carried.own) === carried.own, "M" + m + ": the weapon bought in M6 is still owned (own " + a.own + ")");
        const hud = await waitFor(p, () => window.__platy.ui.el.coinTxt && window.__platy.ui.el.coinTxt.textContent, 20000, "coin hud");
        check(hud && Number(String(hud).replace(/[^0-9]/g, "")) === a.coins, "M" + m + " shows the carried coins (" + hud + " / " + a.coins + ")");
      }
      if (m === 9) {
        let n = 0; const t0 = Date.now();
        while (Date.now() - t0 < 15000) {
          const tg = await p.evaluate(() => window.__platy.level().targets());
          if (tg.length) { await p.mouse.click(tg[0].sx, tg[0].sy); n++; }
          await sleep(180);
        }
        const st = await p.evaluate(() => window.__platy.state().smacked);
        check(st > 0, "M9: real clicks smacked " + st + " platypusses (" + n + " clicks)");
      }
      const pre = await mgs(p);
      await p.evaluate(() => window.__platy.level().win());
      // end card / complete card -> the menu
      const back = await waitFor(p, () => {
        const s = window.__platy.state();
        if (s.mode === "menu" && !document.getElementById("start").classList.contains("hidden")) return "menu";
        const v = document.getElementById("victory");
        if (v.classList.contains("on")) { const b = document.getElementById("again"); if (b && !b.disabled && getComputedStyle(b).opacity > 0.9) b.click(); }
        return null;
      }, 120000, "M" + m + " back to the menu");
      check(back === "menu", "M" + m + " won: back to the menu");
      const r = await p.evaluate(() => window.__platy.state().run.result);
      results[m] = r;
      s = await mgs(p);
      const want = VALUE(m);
      let valOk = r && r.mg === m && r.unit === want && !r.practice;
      if (m <= 5) valOk = valOk && r.value === r.ms && r.value >= 1000;
      else if (m <= 8) valOk = valOk && r.value === s.armory.coins;
      check(valOk, "M" + m + " result: " + JSON.stringify(r));
      check(s.beaten[m - 1] && (m === 10 || s.unlocked[m]), "M" + m + " beaten" + (m < 10 ? ", M" + (m + 1) + " unlocked" : " (the last one: nothing more to unlock)"));
      if (m < 10) check(!s.unlocked.slice(m + 1).some((x) => x), "nothing past M" + (m + 1) + " is open");
      await sleep(800);
      await shot(p, "m" + m + "-won-menu");
    }
    // the ten boards
    const subs = await p.evaluate(() => window.__mockSubs);
    for (let m = 1; m <= 10; m++) {
      const sub = subs.filter((x) => x.board === "platypus-m" + m);
      const r = results[m];
      check(sub.length === 1 && sub[0].value === r.value && sub[0].low === (m <= 5), "platypus-m" + m + " received " + (sub[0] ? sub[0].value : "nothing") + " (" + r.unit + ", " + (m <= 5 ? "lower" : "higher") + " is better)");
    }
    // the leaderboard UI shows them
    await p.evaluate(() => window.__platy.ui.invalidateBoards && window.__platy.ui.invalidateBoards());
    for (const m of [1, 5, 6, 8, 10]) {
      await p.evaluate((k) => window.__platy.ui.openBoards(100 + k), m); await sleep(900);
      const bd = await p.evaluate(() => ({ title: document.querySelector("#boards .btitle").textContent, rows: Array.from(document.querySelectorAll("#boards .btable tbody tr")).map((r) => r.textContent.replace(/\s+/g, " ").trim()), tab: (document.querySelector("#boards .btab.on") || {}).textContent }));
      check(bd.tab === "M" + m && bd.rows.some((x) => /Chain Tester/.test(x)), "leaderboard M" + m + " shows the run: " + JSON.stringify(bd));
      if (m === 1 || m === 6) await shot(p, "boards-m" + m);
      await p.keyboard.press("Escape"); await sleep(300);
    }
    // (the mock boards live in the page: the reload comes after they are read)
    // reload: the armory and the minigame progress survive
    const a0 = (await mgs(p)).armory;
    await p.reload({ waitUntil: "load" }); await ready(p);
    s = await mgs(p);
    check(s.beaten.every((x) => x) && s.armory.coins === a0.coins && s.armory.own === a0.own, "after a reload: all 10 beaten, coins " + s.armory.coins + " and weapons " + s.armory.own + " kept");
    await d.ctx.close();
  } catch (e) {
    check(false, "the test itself crashed: " + (e.stack || e.message || e));
  }
  check(errors.length === 0, "no console errors" + (errors.length ? ":\n    " + errors.slice(0, 12).join("\n    ") : ""));
  clearTimeout(wd);
  try { await browser.close(); } catch (e) { /* ignore */ }
  srv.close();
  log(fails.length ? "FAILED " + fails.length + ":\n  " + fails.join("\n  ") : "ALL OK");
  process.exit(fails.length ? 1 : 0);
})();
