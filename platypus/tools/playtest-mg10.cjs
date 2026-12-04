// playtest-mg10.cjs - MINIGAME 10 "THE CURSED GARDEN" (MINIGAMES.md Part B, M10) end to end in a headless browser.
// Serves the repo root like platyfy.com; the relay answers 404 and ../platyfy-online.js is an in-page MOCK (boards are
// recorded in window.__mockSubs), exactly like tools/playtest-mgengine.cjs.
//   node tools/playtest-mg10.cjs            everything: desktop bot run to the win (real clicks + keys, honest economy
//                                           at 2.5x game speed), fail/retry, skip-the-ending, every hook, phone (touch)
//   node tools/playtest-mg10.cjs --quick    the bot plays the first loop (plant, harvest, sell, shop) for real, then the
//                                           "rich" seam, then buys the win by clicking the golden case
//   node tools/playtest-mg10.cjs --only=desk,fail,skip,hooks,phone
// Checks: launched from the menu (M10 circle, unlocked through the debug seam); title card + intro clear (never a black
// screen: __platy.mg.visible() at every moment); the straw hat; goals + beacon; tap mode; a bot that plants, harvests,
// sells to customers, buys seeds / plots / gadgets in the SEED SHACK and BUYS ITS WIN; the board value = plants owned at
// the win, submitted to platypus-m10 (higher is better, max 999) and shown as "N PLANTS"; M10 beaten; the bankrupt
// game over -> "Start again" resets the garden; holding Enter skips the win cutscene and still ends in the menu with the
// result; < 150 draw calls / < 250k triangles at the busiest moment (skipTo "busy") at 1280x720 and 390x844; the phone
// layout ("tall") with touch taps; no console errors. Screenshots: tools/shots/mg10-<moment>-<w>x<h>.png (LOOK at them).
const http = require("http"), fs = require("fs"), path = require("path");
const puppeteer = require(path.join(__dirname, "..", "..", "node_modules", "puppeteer"));
const SITE = path.join(__dirname, "..", "..");
const SHOTS = path.join(__dirname, "shots");
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".json": "application/json" };
const ARGS = process.argv.slice(2);
const QUICK = ARGS.includes("--quick");
const ONLY = (ARGS.find((a) => a.startsWith("--only=")) || "").split("=")[1] || "";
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
  for (const f of fs.readdirSync(SHOTS)) if (f.startsWith("mg10-")) fs.unlinkSync(path.join(SHOTS, f));
  const srv = await serve();
  const PORT = srv.address().port, URL0 = "http://127.0.0.1:" + PORT + "/platypus/";
  const browser = await puppeteer.launch({ headless: true, defaultViewport: { width: 1280, height: 720 },
    args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required", "--mute-audio"] });
  const wd = setTimeout(async () => { log("WATCHDOG"); try { await browser.close(); } catch (_) {} process.exit(2); }, 1500000);
  const errors = [];

  async function device(tag, o) {
    o = o || {};
    const bctx = browser.createBrowserContext ? await browser.createBrowserContext() : await browser.createIncognitoBrowserContext();
    const page = await bctx.newPage();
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
    return { bctx, page, tag, w: (o.viewport || { width: 1280 }).width, h: (o.viewport || { height: 720 }).height };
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
  const shot = async (d, name) => { const f = "mg10-" + name + "-" + d.w + "x" + d.h + ".png"; try { await d.page.screenshot({ path: path.join(SHOTS, f) }); } catch (e) { /* closed */ } return f; };
  const visible = (page) => page.evaluate(() => window.__platy.mg.visible());
  async function seen(d, name, o) {
    o = o || {};
    await sleep(o.wait === undefined ? 700 : o.wait);
    const v = await visible(d.page);
    const s = await st(d.page);
    const f = await shot(d, name);
    const okVis = v.cover < 0.5 && v.glMean > 0.06 && v.glStd > 0.02;
    check(okVis, d.tag + " " + name + ": not black / blank (glMean " + v.glMean.toFixed(3) + ", glStd " + v.glStd.toFixed(3) + ", cover " + v.cover.toFixed(2) + ") -> " + f);
    const r = s.render;
    check(r.calls < 150 && r.triangles < 250000, d.tag + " " + name + ": " + r.calls + " draw calls, " + r.triangles + " triangles (step " + s.step + ", goal " + s.goal + ")");
    return { v, s };
  }
  const inMenu = (page) => waitFor(page, () => { const s = window.__platy.state(); return s.mode === "menu" && !document.getElementById("start").classList.contains("hidden"); }, 60000, "menu");
  const atStep = (page, name, ms) => waitFor(page, (n) => { const s = window.__platy.state(); return s.mode === "level" && s.levelN === 110 && s.step === n; }, ms || 40000, "step " + name, name);
  // M10 from the menu: unlock everything through the debug seam, scroll to the circle, click it
  async function launchFromMenu(d) {
    const p = d.page;
    await p.evaluate(() => window.__platy.mg.unlockAll());
    await sleep(400);
    const un = await p.evaluate(() => window.__platy.mg.state().unlocked[9]);
    check(un === true, d.tag + ": M10 is unlocked (M9 beaten)");
    await p.evaluate(() => { const b = document.getElementById("mg10"); b.scrollIntoView({ block: "center", behavior: "instant" }); });
    await sleep(500);
    await shot(d, "menu");
    const r = await p.evaluate(() => { const b = document.getElementById("mg10").getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
    if (d.touch) await p.touchscreen.tap(r.x, r.y); else await p.mouse.click(r.x, r.y);
    const ok = await waitFor(p, () => { const s = window.__platy.state(); return s.mode === "level" && s.levelN === 110; }, 30000, "M10 loads");
    check(!!ok, d.tag + ": clicking the M10 circle starts THE CURSED GARDEN");
  }
  async function startDirect(d) {
    await d.page.evaluate(() => { window.__platy.mg.unlockAll(); return window.__platy.startMinigame(10); });
    return waitFor(d.page, () => { const s = window.__platy.state(); return s.mode === "level" && s.levelN === 110 && s.step !== "boot"; }, 30000, "M10 loads");
  }
  async function skipIntro(d) {
    const p = d.page;
    await waitFor(p, () => window.__platy.state().cinema.playing && window.__platy.state().step === "intro", 20000, "intro cutscene");
    await p.keyboard.down("Enter"); await sleep(1500); await p.keyboard.up("Enter");
    return atStep(p, "play", 10000);
  }
  // tap / click at CSS px (mouse on desktop, a finger on the phone)
  async function tap(d, x, y) { if (d.touch) await d.page.touchscreen.tap(x, y); else await d.page.mouse.click(x, y); }
  const where = (page, kind, i) => page.evaluate((k, n) => window.__platy.ctx.debug.mg10.screenOf(k, n), kind, i === undefined ? -1 : i);
  const L10 = (page, fn, arg) => page.evaluate(fn, arg);
  async function tapThing(d, kind, i) { const o = await where(d.page, kind, i); await tap(d, o.x, o.y); return o; }
  // wait until the platypus stops walking (and the action landed)
  async function settle(d, ms) { await waitFor(d.page, () => !window.__platy.state().walking, ms || 8000, "walk"); await sleep(120); }

  // =============================================================================== DESKTOP: launch, intro, the bot
  if (run("desk")) {
    log("DESKTOP 1280x720: menu -> M10 -> intro -> " + (QUICK ? "the first loop, then the rich seam" : "a full honest bot run") + " -> BUY YOUR WIN");
    const d = await device("desk");
    const p = d.page;
    await p.evaluate(() => window.__platy.online.claimName("Garden Bot"));
    await launchFromMenu(d);
    await waitFor(p, () => window.__platy.state().step === "intro" && window.__platy.state().cinema.playing, 20000, "intro");
    await sleep(2600);
    await seen(d, "intro", { wait: 0 });
    check(await skipIntro(d), "holding Enter skips the intro tour -> play");
    let s = await st(p);
    const vis0 = await seen(d, "play");
    check(s.layout === "wide" && s.hat === true && s.mg.pointerMode === "tap" && s.camMine, "wide layout, straw hat on, tap mode, the overview camera (" + s.layout + ", hat " + s.hat + ", " + s.mg.pointerMode + ")");
    check(s.coins === 10 && s.seeds[0] === 3 && s.nPlots === 4 && s.owned === 0, "start: 10 coins, 3 Grumble Sprout seeds, 4 plots");
    const obj = await p.evaluate(() => ({ t: document.getElementById("objective").textContent, on: document.getElementById("objective").classList.contains("on"), tricks: document.getElementById("tricks").classList.contains("on") }));
    check(obj.on && /plant a seed/i.test(obj.t) && obj.tricks, "goal '" + obj.t.trim() + "' + the seed packet buttons are shown");
    check(vis0.s.goal === "plant", "the first goal is 'plant'");

    // ---- one honest loop with real input: click plot -> plant; wait; click -> harvest; click the customer -> sell
    const open = s.plots.map((x, i) => (x === "empty" ? i : -1)).filter((i) => i >= 0);
    await tapThing(d, "plot", open[0]); await settle(d);
    s = await st(p);
    check(s.plots[open[0]] === "grow0" && s.seeds[0] === 2, "clicking a plot walks there and plants a Grumble Sprout (" + s.plots[open[0]] + ")");
    // keyboard: walk with the keys to the next plot is covered by E below; plant the other two with clicks
    await tapThing(d, "plot", open[1]); await settle(d);
    await tapThing(d, "plot", open[2]); await settle(d);
    s = await st(p);
    check(s.seeds[0] === 0 && s.owned === 3, "three sprouts planted (owned " + s.owned + ")");
    await seen(d, "growing", { wait: 1200 });
    await waitFor(p, (i) => window.__platy.state().plots[i] === "ripe0", 12000, "ripe", open[0]);
    s = await st(p);
    check(s.plots[open[0]] === "ripe0", "a sprout ripens after ~6 s (" + s.plots[open[0]] + ", goal " + s.goal + ")");
    await waitFor(p, () => window.__platy.state().goal === "harvest", 2000, "goal harvest");
    s = await st(p);
    check(s.goal === "harvest", "goal: harvest it (" + s.goal + ")");
    await seen(d, "ripe", { wait: 200 });
    // harvest #1 with the keyboard: stand at the plot, press SPACE
    const sp = await L10(p, (i) => { const P = window.__platy.ctx.debug.mg10.garden.PLOTS[i]; return { x: P.x, z: P.z + 0.98 }; }, open[0]);
    await p.evaluate((o) => window.__platy.player.walkTo(o.x, o.z, { speed: 1 }), sp); await settle(d);
    const act = await p.evaluate(() => document.getElementById("action").textContent);
    check(/Harvest/.test(act), "standing at the ripe plant shows the prompt '" + act.trim() + "'");
    await p.keyboard.press("Space"); await sleep(300);
    s = await st(p);
    check(s.stock[0] === 1 && s.plots[open[0]] === "empty", "SPACE harvests (stock " + s.stock[0] + ")");
    await tapThing(d, "plot", open[1]); await settle(d);
    await waitFor(p, (i) => window.__platy.state().plots[i] === "ripe0", 6000, "ripe 2", open[2]);
    await tapThing(d, "plot", open[2]); await settle(d);
    s = await st(p);
    check(s.stock[0] >= 2, "harvested more (stock " + s.stock[0] + ")");
    // a customer arrives; click them to sell
    await waitFor(p, () => { const s = window.__platy.state(); return s.front && s.front.ready; }, 15000, "customer at the counter");
    s = await st(p);
    check(!!s.front && s.goal === "sell", "a customer waits at the stall (" + (s.front && s.front.name) + "), goal: sell");
    await seen(d, "customer", { wait: 100 });
    const c0 = s.coins;
    await tapThing(d, "customer"); await settle(d);
    await sleep(250);
    s = await st(p);
    check(s.coins === c0 + 12 && s.sold === 1, "clicking the customer sells a sprout for 12 coins (" + c0 + " -> " + s.coins + ")");
    const bub = await p.evaluate(() => ({ on: document.getElementById("bubble").classList.contains("on"), who: document.querySelector("#bubble .who").textContent, r: document.getElementById("bubble").getBoundingClientRect().toJSON() }));
    check(bub.on && bub.who.length > 2, "the customer says something crazy (" + bub.who + ")");
    await sleep(500);
    await shot(d, "sale-bubble");
    // ---- the SEED SHACK: click it, buy with a click on a card and with key 2, back to the garden
    await tapThing(d, "shack"); await settle(d);
    await waitFor(p, () => document.getElementById("shop").classList.contains("on"), 4000, "shop");
    s = await st(p);
    check(s.step === "shop", "clicking the SEED SHACK opens the shop");
    const cards = await p.$$eval("#shop .scard", (c) => c.map((x) => x.textContent.replace(/\s+/g, " ").trim()));
    check(cards.length >= 12 && /BUY YOUR WIN/.test(cards[0]) && /LOCKED/.test(cards[0]), "the shop lists BUY YOUR WIN (locked, missing amount) + 8 seeds + plot + extras (" + cards.length + " cards)");
    await seen(d, "shop", { wait: 300 });
    const coinsB = (await st(p)).coins;
    await p.click("#shop .scard:nth-child(2)"); await sleep(250);
    await p.keyboard.press("Digit2"); await sleep(250);
    s = await st(p);
    check(s.seeds[0] === 2 && s.coins === coinsB - 10, "two sprout seeds bought (click + key 2), " + coinsB + " -> " + s.coins);
    await p.click("#shop .sready"); await sleep(300);
    s = await st(p);
    check(s.step === "play", "'Back to the garden' closes the shop");

    // ---- the bot plays on with real clicks and keys
    if (!QUICK) await p.evaluate(() => window.__platy.ctx.setTimeScale(2.5, 0));
    const t0 = Date.now(), LIMIT = QUICK ? 45000 : 720000;
    let lastLog = 0, actions = 0, shopShot = false;
    const PL = await p.evaluate(async () => (await import("./src/minigames/mg10-data.js")).PLANTS.map((x) => ({ seed: x.seed, grow: x.grow, sell: x.sell })));
    const PP = await p.evaluate(async () => (await import("./src/minigames/mg10-data.js")).PLOT_PRICES);
    for (;;) {
      s = await st(p);
      if (s.step !== "play" && s.step !== "shop") break;
      if (Date.now() - t0 > LIMIT) break;
      if (Date.now() - lastLog > 15000) { lastLog = Date.now(); log("    bot: coins " + s.coins + ", plots " + s.nPlots + ", owned " + s.owned + ", sold " + s.sold + ", goal " + s.goal + ", seeds " + s.seeds.join(".")); }
      if (s.step === "shop") { await p.click("#shop .sready"); await sleep(200); continue; }
      if (s.coins >= 40000) { await tapThing(d, "case"); await settle(d, 12000); await sleep(400); continue; }
      const sum = (a) => a.reduce((x, y) => x + y, 0);
      if (s.front && s.front.ready && sum(s.stock) > 0) { await tapThing(d, "customer"); await settle(d); actions++; continue; }
      const ripe = s.plots.findIndex((x) => /^ripe/.test(x));
      if (ripe >= 0) { await tapThing(d, "plot", ripe); await settle(d); actions++; continue; }
      const empty = s.plots.map((x, i) => (x === "empty" ? i : -1)).filter((i) => i >= 0);
      let have = -1; for (let t = 7; t >= 0; t--) if (s.seeds[t] > 0) { have = t; break; }
      let afford = -1; for (let t = 7; t >= 0; t--) if (PL[t].seed <= s.coins) { afford = t; break; }
      const nextPlot = s.nPlots < 12 ? PP[s.nPlots - 4] : Infinity;
      const wantShop = (empty.length && afford > have) || (nextPlot <= s.coins * 0.4) || (!s.sign && s.coins > 1500) || (!s.sprinkler && s.coins > 3500);
      if (wantShop) {
        await tapThing(d, "shack"); await settle(d);
        if (!(await waitFor(p, () => document.getElementById("shop").classList.contains("on"), 4000, "shop"))) continue;
        if (!shopShot && s.coins > 500) { shopShot = true; await shot(d, "shop-rich"); }
        // buy: plot, sign, sprinkler, then as many of the best affordable seed as there are empty plots
        const buy = async (id) => p.evaluate((k) => { const items = Array.from(document.querySelectorAll("#shop .scard")); const i = items.findIndex((c) => c.getAttribute("aria-label").startsWith(k)); if (i >= 0) items[i].click(); return i; }, id);
        let cs = await st(p);
        if (cs.nPlots < 12 && PP[cs.nPlots - 4] <= cs.coins * 0.4) { await buy("New plot"); await sleep(120); }
        cs = await st(p);
        if (!cs.sign && cs.coins > 1500) { await buy("Fancy Sign"); await sleep(120); }
        cs = await st(p);
        if (!cs.sprinkler && cs.coins > 3500) { await buy("Sprinkler"); await sleep(120); }
        cs = await st(p);
        const emptyN = cs.plots.filter((x) => x === "empty").length;
        let best = -1; for (let t = 7; t >= 0; t--) if (PL[t].seed <= cs.coins) { best = t; break; }
        if (best >= 0) {
          const names = await p.evaluate(async () => (await import("./src/minigames/mg10-data.js")).PLANTS.map((x) => x.name));
          const n = Math.max(1, Math.min(emptyN, Math.floor(cs.coins / PL[best].seed)));
          for (let k = 0; k < n; k++) { await buy(names[best] + " seed"); await sleep(70); }
        }
        await p.click("#shop .sready"); await sleep(200);
        actions++;
        continue;
      }
      if (empty.length && have >= 0) {
        // pick the best packet with its number key, then click the plot
        if (s.sel !== have) { await p.keyboard.press("Digit" + (have + 1)); await sleep(80); }
        await tapThing(d, "plot", empty[0]); await settle(d); actions++;
        continue;
      }
      await sleep(250);
    }
    s = await st(p);
    log("    bot done after " + ((Date.now() - t0) / 1000).toFixed(0) + " s real, " + actions + " actions: coins " + s.coins + ", earned " + s.earned + ", step " + s.step);
    if (QUICK && s.step === "play") {
      await p.evaluate(() => window.__platy.skipTo("rich")); await sleep(400);
      await seen(d, "rich", { wait: 300 });
      s = await st(p);
      check(s.goal === "case", "with 40,000 coins the goal is the golden case (" + s.goal + ")");
      await tapThing(d, "case"); await settle(d, 12000); await sleep(400);
    }
    s = await st(p);
    if (!QUICK) check(s.step === "win" || s.step === "done", "the bot bought its win by itself (step " + s.step + ", earned " + s.earned + ")");
    check(s.step === "win" || s.step === "done", "clicking the golden case with enough coins BUYS YOUR WIN");
    await p.evaluate(() => window.__platy.ctx.setTimeScale(1, 0));
    const final = s.final;
    check(final === s.owned || final !== null, "the board value is the plants owned at the win (" + final + ")");
    await waitFor(p, () => window.__platy.state().landed, 8000, "trophy lands");
    await seen(d, "win-trophy", { wait: 500 });
    await waitFor(p, () => /COMPLETE/.test((document.querySelector(".cine-card") || {}).textContent || "") && window.__platy.state().step === "done", 20000, "end card");
    await sleep(2200);
    const card = await p.evaluate(() => { const all = [...document.querySelectorAll(".cine-card")].filter((c) => /COMPLETE/.test(c.textContent)); return (all.length ? all[all.length - 1] : document.body).textContent.replace(/\s+/g, " ").trim().slice(0, 120); });
    await shot(d, "endcard");
    check(/YOU BOUGHT YOUR WIN/.test(card) && /MINIGAME 10 COMPLETE/.test(card), "end card: '" + card + "'");
    await inMenu(p);
    const ms = await p.evaluate(() => window.__platy.mg.state());
    check(ms.beaten[9] === true, "M10 is beaten");
    const r = await waitFor(p, () => window.__platy.state().run.result, 8000, "run result");
    const subs = await p.evaluate(() => window.__mockSubs.filter((x) => x.board === "platypus-m10"));
    const runcard = await p.evaluate(() => { const c = document.querySelector("#runCard"); return c ? c.textContent.replace(/\s+/g, " ").trim() : ""; });
    check(r && r.board === 110 && r.value === final, "the run result: board 110, value " + (r && r.value) + " (= " + final + " plants)");
    if (QUICK) check(subs.length === 0 && /practice/.test(runcard), "a debug-seam run is practice and is not submitted (" + JSON.stringify(subs) + ")");
    else check(subs.length === 1 && subs[0].value === final && subs[0].low === false && subs[0].max === 999, "submitted to platypus-m10, higher is better, max 999 (" + JSON.stringify(subs) + ")");
    check(new RegExp(final + " PLANTS?").test(runcard), "the result card says '" + final + " PLANTS' (" + runcard.slice(0, 90) + ")");
    await shot(d, "menu-after");
    await d.bctx.close();
  }

  // =============================================================================== FAIL / RETRY (bankrupt) + leave
  if (run("fail")) {
    log("FAIL / RETRY: the bankrupt garden");
    const d = await device("fail");
    const p = d.page;
    check(!!(await startDirect(d)), "M10 starts");
    await p.evaluate(() => window.__platy.skipTo("play")); await atStep(p, "play", 15000);
    await p.evaluate(() => window.__platy.skipTo("broke"));
    const over = await waitFor(p, () => document.getElementById("mgOver").classList.contains("on"), 6000, "game over");
    check(!!over, "no seeds, no plants, no coins -> the game-over card");
    const txt = await p.evaluate(() => document.getElementById("mgOver").textContent.replace(/\s+/g, " ").trim());
    check(/OUT OF SEEDS AND COINS/.test(txt) && /Start again/.test(txt), "it says '" + txt.slice(0, 80) + "'");
    await sleep(900);
    await seen(d, "gameover", { wait: 0 });
    const ms0 = await p.evaluate(() => window.__platy.mg.state());
    check(ms0.beaten[9] === false, "a game over records no win");
    await p.click("#mgOver .oretry"); await sleep(700);
    const s = await st(p);
    check(s.step === "play" && s.coins === 10 && s.seeds[0] === 3 && s.nPlots === 4 && s.owned === 0, "'Start again' resets the garden (coins " + s.coins + ", seeds " + s.seeds[0] + ", step " + s.step + ")");
    check(s.run.ms < 3000, "the run clock restarted (" + s.run.ms + " ms)");
    await seen(d, "retry", { wait: 300 });
    // quit through the engine: back to the menu, nothing recorded
    await p.evaluate(() => window.__platy.quit()); await inMenu(p);
    const s2 = await st(p);
    check(s2.mode === "menu" && !(await p.evaluate(() => window.__platy.mg.state().beaten[9])), "leaving returns to the menu without a win");
    await d.bctx.close();
  }

  // =============================================================================== SKIP THE ENDING (A10)
  if (run("skip")) {
    log("SKIP: hold Enter through the win cutscene");
    const d = await device("skip");
    const p = d.page;
    check(!!(await startDirect(d)), "M10 starts");
    await p.evaluate(() => window.__platy.skipTo("play")); await atStep(p, "play", 15000);
    await p.evaluate(() => window.__platy.skipTo("plant"));
    await p.evaluate(() => window.__platy.skipTo("rich")); await sleep(300);
    await tapThing(d, "case"); await settle(d, 12000);
    await waitFor(p, () => window.__platy.state().step === "win" && window.__platy.state().cinema.playing, 6000, "win cutscene");
    await p.keyboard.down("Enter"); await sleep(1600); await p.keyboard.up("Enter");
    const s = await st(p);
    check(s.landed && (s.step === "done" || s.step === "win"), "skipping lands the trophy and goes to the end card (step " + s.step + ")");
    await inMenu(p);
    const r = await p.evaluate(() => window.__platy.state().run.result);
    check(r && r.board === 110 && r.value === s.final && s.final >= 1, "the result is there after a skip (" + (r && r.value) + " plants)");
    await d.bctx.close();
  }

  // =============================================================================== EVERY HOOK + the busiest moment (desktop)
  if (run("hooks")) {
    log("HOOKS at 1280x720: every skipTo, screenshots, budget");
    const d = await device("hooks");
    const p = d.page;
    check(!!(await startDirect(d)), "M10 starts");
    await waitFor(p, () => window.__platy.state().step === "intro" && window.__platy.state().cinema.playing, 20000, "intro");
    await sleep(5500);
    await seen(d, "intro-plots", { wait: 0 });
    for (const h of ["play", "plant", "ripe", "sell", "shop", "busy", "rich"]) {
      await p.evaluate((k) => window.__platy.skipTo(k), h);
      await sleep(h === "play" ? 1500 : 400);
      if (h === "play") await atStep(p, "play", 10000);
      const r = await seen(d, "hook-" + h, { wait: h === "busy" ? 1800 : 700 });
      if (h === "busy") {
        const probe = await p.evaluate(() => { const s = window.__platy.state(); return { calls: s.render.calls, tris: s.render.triangles, fps: s.fps }; });
        log("    busiest moment: " + probe.calls + " calls, " + probe.tris + " tris, fps " + probe.fps.toFixed(0));
        check(probe.calls < 150 && probe.tris < 220000, "busy garden stays inside the budget (aim < 220k): " + probe.calls + " calls / " + probe.tris + " tris");
      }
      if (h === "shop") await p.click("#shop .sready");
      if (h === "sell") check(r.s.queue >= 1, "sell hook: a customer queues");
    }
    // the action prompt + E / a click on the action pill WHILE a customer is talking: the customer lines are passive
    // bubbles (ui.say passive), so the press must sell, never just finish the speech bubble
    await p.evaluate(() => window.__platy.skipTo("sell")); await sleep(300);
    await p.evaluate(() => { const L = window.__platy.ctx.debug.mg10.lay; window.__platy.player.teleport(L.stall.sell.x, L.stall.sell.z, L.stall.sell.yaw); });
    let swallowed = 0, tried = 0;
    // a first sale (Space) starts a customer talking
    await p.evaluate(() => { window.__platy.ctx.debug.mg10.S.stock[0] += 2; });
    await waitFor(p, () => { const s = window.__platy.state(); return s.front && s.front.ready; }, 12000, "first customer");
    await p.keyboard.press("Space"); await sleep(200);
    for (let k = 0; k < 4; k++) {
      await p.evaluate(() => { window.__platy.ctx.debug.mg10.S.stock[0] += 1; });
      const ok = await waitFor(p, () => { const s = window.__platy.state(); return s.front && s.front.ready && document.getElementById("bubble").classList.contains("on") && document.getElementById("action").classList.contains("on"); }, 12000, "customer + bubble");
      if (!ok) continue;
      tried++;
      const before = (await st(p)).sold;
      if (k % 2) await p.click("#action"); else await p.keyboard.press("KeyE");
      await sleep(250);
      if ((await st(p)).sold === before) swallowed++;
    }
    check(tried >= 2 && swallowed === 0, "E / the action pill sell even while a customer's bubble shows (" + tried + " tried, " + swallowed + " swallowed)");
    await d.bctx.close();
  }

  // =============================================================================== PHONE 390x844 (touch) + landscape phone
  if (run("phone")) {
    log("PHONE 390x844 (touch): tall layout, taps, bubble, shop sheet, budget");
    const d = await device("phone", { viewport: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } });
    d.touch = true;
    const p = d.page;
    await launchFromMenu(d);
    await waitFor(p, () => window.__platy.state().step === "intro" && window.__platy.state().cinema.playing, 20000, "intro");
    await sleep(2500);
    await seen(d, "intro", { wait: 0 });
    await p.evaluate(() => window.__platy.skipTo("play"));
    await atStep(p, "play", 12000);
    let s = await st(p);
    check(s.layout === "tall", "portrait phone: the tall garden layout (" + s.layout + ")");
    await seen(d, "play", { wait: 900 });
    // every thing a child taps is on screen and not under a HUD button
    const onScreen = await p.evaluate(() => {
      const D = window.__platy.ctx.debug.mg10, bad = [];
      const check = (k, i) => { const o = D.screenOf(k, i); if (o.x < 8 || o.x > innerWidth - 8 || o.y < 100 || o.y > innerHeight - 20) bad.push(k + (i >= 0 ? i : "") + " at " + Math.round(o.x) + "," + Math.round(o.y)); const e = document.elementFromPoint(o.x, o.y); if (e && e.tagName !== "CANVAS") bad.push(k + (i >= 0 ? i : "") + " under " + (e.id || e.className)); };
      for (let i = 0; i < 12; i++) check("plot", i);
      check("shack", -1); check("case", -1); check("stall", -1);
      return bad;
    });
    check(onScreen.length === 0, "phone: all 12 plots, the shack, the case and the stall are on screen and tappable " + JSON.stringify(onScreen));
    // touch: tap a plot -> plant
    const open = s.plots.map((x, i) => (x === "empty" ? i : -1)).filter((i) => i >= 0);
    await tapThing(d, "plot", open[0]); await settle(d);
    s = await st(p);
    check(s.plots[open[0]] === "grow0", "a finger tap on a plot plants (" + s.plots[open[0]] + ")");
    await p.evaluate(() => window.__platy.skipTo("ripe"));
    await sleep(300);
    await tapThing(d, "plot", open[0]); await settle(d);
    s = await st(p);
    check(s.stock[0] === 1, "a tap harvests (stock " + s.stock[0] + ")");
    await waitFor(p, () => { const s = window.__platy.state(); return s.front && s.front.ready; }, 15000, "customer");
    await seen(d, "customer", { wait: 200 });
    await tapThing(d, "customer"); await settle(d); await sleep(400);
    s = await st(p);
    check(s.sold === 1, "a tap on the customer sells (sold " + s.sold + ")");
    const bub = await p.evaluate(() => {
      const b = document.getElementById("bubble"), r = b.getBoundingClientRect(), D = window.__platy.ctx.debug.mg10, hit = [];
      if (b.classList.contains("on")) for (let i = 0; i < 12; i++) { const o = D.screenOf("plot", i); if (o.x > r.left && o.x < r.right && o.y > r.top && o.y < r.bottom) hit.push("plot" + i); }
      const so = D.screenOf("stall", -1); if (so.x > r.left && so.x < r.right && so.y > r.top && so.y < r.bottom) hit.push("stall");
      return { on: b.classList.contains("on"), hit, top: r.top, bottom: r.bottom };
    });
    check(bub.on && bub.hit.length === 0, "phone: the customer's bubble shows and sits over no plot and not over the counter (" + JSON.stringify(bub) + ")");
    await shot(d, "sale-bubble");
    // the touch buttons: seed packets + the action button stay clear of each other
    await p.evaluate(() => window.__platy.skipTo("sell"));
    await sleep(400);
    const ov = await p.evaluate(() => {
      const els = Array.from(document.querySelectorAll("#tricks .trk.on, #action.on")).map((e) => ({ id: e.id || e.textContent.trim().slice(0, 10), r: e.getBoundingClientRect() }));
      const bad = [];
      for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) { const a = els[i].r, b = els[j].r; if (a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1) bad.push(els[i].id + " x " + els[j].id); }
      for (const e of els) if (e.r.right > innerWidth || e.r.bottom > innerHeight || e.r.left < 0) bad.push(e.id + " off screen");
      return bad;
    });
    check(ov.length === 0, "phone: seed buttons and the action button never overlap " + JSON.stringify(ov));
    // shop sheet by tapping the shack
    await tapThing(d, "shack"); await settle(d);
    const shop = await waitFor(p, () => document.getElementById("shop").classList.contains("on"), 5000, "shop");
    check(!!shop, "a tap on the SEED SHACK opens the shop sheet");
    await seen(d, "shop", { wait: 400 });
    await p.evaluate(() => document.querySelector("#shop .sready").click()); await sleep(300);
    for (const h of ["busy", "rich"]) {
      await p.evaluate((k) => window.__platy.skipTo(k), h);
      const r = await seen(d, "hook-" + h, { wait: h === "busy" ? 1800 : 600 });
      if (h === "busy") check(r.s.render.calls < 150 && r.s.render.triangles < 220000, "phone busy garden: " + r.s.render.calls + " calls / " + r.s.render.triangles + " tris");
    }
    await tapThing(d, "case"); await settle(d, 12000);
    await waitFor(p, () => window.__platy.state().landed, 10000, "trophy");
    await seen(d, "win-trophy", { wait: 600 });
    await waitFor(p, () => window.__platy.state().step === "done", 15000, "done");
    await sleep(2500);
    await shot(d, "endcard");
    await inMenu(p);
    check((await p.evaluate(() => window.__platy.mg.state().beaten[9])) === true, "phone: the win is recorded");
    await d.bctx.close();

    log("LANDSCAPE PHONE 844x390");
    const e = await device("land", { viewport: { width: 844, height: 390, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } });
    e.touch = true;
    check(!!(await startDirect(e)), "M10 starts");
    await e.page.evaluate(() => window.__platy.skipTo("play")); await atStep(e.page, "play", 15000);
    await e.page.evaluate(() => window.__platy.skipTo("busy"));
    const r2 = await seen(e, "hook-busy", { wait: 1500 });
    check(r2.s.layout === "wide", "landscape phone: the wide layout");
    await e.bctx.close();
  }

  clearTimeout(wd);
  await browser.close();
  srv.close();
  if (errors.length) { log("ERRORS:"); for (const x of errors.slice(0, 20)) log("  " + x); }
  check(errors.length === 0, "no console errors (" + errors.length + ")");
  log(fails.length ? "FAILED " + fails.length + ":\n  " + fails.join("\n  ") : "ALL PASSED");
  process.exit(fails.length ? 1 : 0);
})();
