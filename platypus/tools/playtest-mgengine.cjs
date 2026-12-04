// playtest-mgengine.cjs - the MINIGAMES engine (MINIGAMES.md Part A) end to end in a headless browser, on the stub
// minigames (src/minigames/mgstub.js, forced with the test-only __platy.mg.useStubs() after every page load). Serves the repo root like platyfy.com; the relay answers 404 for /api/platypus/*
// and ../platyfy-online.js is replaced by an in-page MOCK (boards recorded in window.__mockSubs / __mockBoards).
//   node tools/playtest-mgengine.cjs              everything
//   node tools/playtest-mgengine.cjs --only=menu  one part: menu, scroll, unlock, armory, boards, modes
// Covers: the scrolling main screen at 5 viewports (screenshots mgengine-menu-<w>x<h>-top / -mg, fixed buttons never
// move, the hint pill clear of every button and circle, every minigame circle reachable and uncovered), row 1 vs the
// engine4 screenshot, wheel / keyboard (PageDown, ArrowDown, End, Home, Tab, ArrowRight) / a real touch swipe; the unlock
// rules (fresh, won1 only, lost1 + reload, M1 win -> M2 unlock animation scrolled to the section, the Level 17 lost1
// announce); locked click texts; the armory (earn / buy / reload / CONTINUE / START OVER / M6 -> M7 -> M8 carry / a
// stale copy cannot bring spent coins back / reset wipes it); the ten boards (submit direction + unit, titles, tabs,
// order, result cards); tap mode + screenToPlane; pause on blur in a minigame and not in a story level; game over
// records no win; the leave dialog; visible() never black. No console errors.  Screenshots: tools/shots/mgengine-*.png
const http = require("http"), fs = require("fs"), path = require("path");
const { execFileSync } = require("child_process");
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

// the platyfy-online.js stand-in: ping ok, names always free, boards kept in the page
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
  // the engine4 menu shot is the "before" picture of row 1 (read before anything could rewrite it)
  const before1280 = fs.existsSync(path.join(SHOTS, "engine4-menu-1280x720.png")) ? fs.readFileSync(path.join(SHOTS, "engine4-menu-1280x720.png")).toString("base64") : "";
  for (const f of fs.readdirSync(SHOTS)) if (f.startsWith("mgengine-")) fs.unlinkSync(path.join(SHOTS, f));
  const srv = await serve();
  const PORT = srv.address().port, URL0 = "http://127.0.0.1:" + PORT + "/platypus/";
  const browser = await puppeteer.launch({ headless: true, defaultViewport: { width: 1280, height: 720 },
    args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required", "--mute-audio"] });
  const wd = setTimeout(async () => { log("WATCHDOG"); try { await browser.close(); } catch (_) {} process.exit(2); }, 900000);
  const errors = [];
  const shot = async (page, name) => { try { await page.screenshot({ path: path.join(SHOTS, "mgengine-" + name + ".png") }); } catch (e) { /* closed */ } };

  async function device(tag, o) {
    o = o || {};
    const ctx = browser.createBrowserContext ? await browser.createBrowserContext() : await browser.createIncognitoBrowserContext();
    const page = await ctx.newPage();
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
    await ready(page);
    return { ctx, page, tag };
  }
  const ready = async (page) => {
    await page.waitForFunction(() => window.__platy && !document.getElementById("levelBtn").disabled, { timeout: 60000 });
    await page.evaluate(() => window.__platy.save.ready());
    // the real minigames have landed: this test drives the ENGINE loop on the stub (E = WIN) via the test-only switch
    const stubs = await page.evaluate(() => window.__platy.mg.useStubs());
    if (!stubs) throw new Error("__platy.mg.useStubs() refused");
    await sleep(300);
  };
  const reload = async (page) => { await page.reload({ waitUntil: "load" }); await ready(page); };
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
  const mgs = (page) => page.evaluate(() => window.__platy.mg.state());
  const inMenu = (page) => waitFor(page, () => { const s = window.__platy.state(); return s.mode === "menu" && !document.getElementById("start").classList.contains("hidden"); }, 60000, "menu");
  const playing = (page, m) => waitFor(page, (k) => { const s = window.__platy.state(); return s.mode === "level" && s.levelN === 100 + k && s.step === "play"; }, 40000, "M" + m + " playing", m);
  const startMg = async (page, m, o) => { const ok = await page.evaluate((k, oo) => window.__platy.startMinigame(k, oo), m, o || null); return ok && !!(await playing(page, m)); };
  // the end card -> Continue -> the menu
  const finishCard = async (page) => {
    await waitFor(page, () => document.getElementById("victory").classList.contains("on"), 15000, "end card");
    await sleep(1650);
    await page.click("#again");
    return inMenu(page);
  };
  const scrollTo = (page, y) => page.evaluate((v) => { const s = document.getElementById("menuScroll"); s.scrollTo({ top: v === "end" ? s.scrollHeight : v, behavior: "instant" }); }, y);
  const scrollTop = (page) => page.evaluate(() => document.getElementById("menuScroll").scrollTop);
  const fixedRects = (page) => page.evaluate(() => {
    const out = {};
    const els = [document.getElementById("nameBtn"), document.getElementById("trophyBtn"), document.getElementById("back")].concat(Array.from(document.querySelectorAll("#saveRow .mbtn")));
    for (const e of els) { if (!e) continue; const r = e.getBoundingClientRect(); out[e.id || e.textContent.trim().slice(0, 12)] = [r.left, r.top, r.width, r.height].map((x) => Math.round(x * 10) / 10).join(","); }
    return out;
  });

  try {
    // ========================================================================================= MENU (A1)
    if (run("menu")) {
      log("MENU: the scrolling main screen at 5 viewports");
      const d = await device("menu");
      const p = d.page;
      await p.evaluate(() => { window.__platy.unlockAll(); window.__platy.progress.setEnding(17, "lost1"); window.__platy.progress.mg.beat(1); window.__platy.ui.showMenu(window.__platy.progress); });
      await sleep(500);
      // row 1 at 1280 x 720 against the engine4 picture (the circles must not have moved: same place, same look)
      if (before1280) {
        await scrollTo(p, 0); await sleep(700);
        const now = (await p.screenshot({ encoding: "base64" }));
        const diff = await p.evaluate(async (a, b) => {
          const load = (s) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.src = "data:image/png;base64," + s; });
          const [A, B] = await Promise.all([load(a), load(b)]);
          const c = document.createElement("canvas"); c.width = 1280; c.height = 720; const g = c.getContext("2d");
          const px = (img) => { g.clearRect(0, 0, 1280, 720); g.drawImage(img, 0, 0); return g.getImageData(0, 300, 1280, 120).data; };
          const x = px(A), y = px(B);
          let sum = 0, big = 0;
          for (let i = 0; i < x.length; i += 4) { const dd = (Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2])) / 3; sum += dd; if (dd > 60) big++; }
          return { mean: sum / (x.length / 4), big, w: A.width, h: A.height };
        }, before1280, now);
        check(diff.w === 1280 && diff.mean < 4 && diff.big < 400, "1280x720 row 1 matches engine4-menu-1280x720.png (mean diff " + diff.mean.toFixed(2) + "/255, " + diff.big + " px differ strongly; only the breathing glow)");
      } else log("  (no engine4-menu-1280x720.png to compare row 1 with)");
      for (const [w, h] of [[1280, 720], [1920, 1080], [768, 1024], [390, 844], [844, 390], [360, 640], [667, 375]]) {
        await p.setViewport({ width: w, height: h });
        await scrollTo(p, 0); await sleep(500);
        const top = await p.evaluate(() => {
          const hit = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
          const lv = Array.from(document.querySelectorAll("#levels .lvl")).map((x) => x.getBoundingClientRect());
          const hint = document.getElementById("mgHint"), hr = hint.getBoundingClientRect();
          const btns = [document.getElementById("nameBtn"), document.getElementById("trophyBtn"), document.getElementById("back"), document.getElementById("startTip")].concat(Array.from(document.querySelectorAll("#saveRow .mbtn")));
          const bad = [];
          if (!(hr.width > 0 && getComputedStyle(hint).display !== "none")) bad.push("hint hidden");
          if (hr.left < 0 || hr.right > innerWidth || hr.bottom > innerHeight) bad.push("hint off screen");
          for (const e of btns) { if (!e) continue; let r = e.getBoundingClientRect(); if (e.id === "startTip") { const g = document.createRange(); g.selectNodeContents(e); r = g.getBoundingClientRect(); } if (r.width && hit(r, hr)) bad.push("hint on " + (e.id || e.textContent.trim().slice(0, 10))); } // (the tip is a full-width block: its TEXT is what must stay clear)
          for (let i = 0; i < lv.length; i++) { if (hit(lv[i], hr)) bad.push("hint on circle " + (i + 1)); if (lv[i].top < 0 || lv[i].bottom > innerHeight || lv[i].left < 0 || lv[i].right > innerWidth) bad.push("circle " + (i + 1) + " off screen"); }
          if (document.documentElement.scrollWidth > innerWidth + 1) bad.push("horizontal page scroll");
          const sc = document.getElementById("menuScroll");
          if (sc.classList.contains("sc")) bad.push("dimming band at the top (row 1 must look exactly as before)");
          return { bad, text: hint.textContent.replace(/\s+/g, " ").trim(), more: sc.scrollHeight > sc.clientHeight + 50 };
        });
        check(top.bad.length === 0 && /MINIGAMES/.test(top.text) && top.more, w + "x" + h + " top: 17 circles on screen, '" + top.text + "' hint clear of everything, more below" + (top.bad.length ? " " + JSON.stringify(top.bad) : ""));
        const fx0 = await fixedRects(p);
        await shot(p, "menu-" + w + "x" + h + "-top");
        await scrollTo(p, "end"); await sleep(500);
        const fx1 = await fixedRects(p);
        check(JSON.stringify(fx0) === JSON.stringify(fx1) && Object.keys(fx0).length >= 4, w + "x" + h + ": NAME / TROPHY / save / back buttons did not move while scrolling (" + Object.keys(fx0).join(", ") + ")");
        const bottom = await p.evaluate(() => {
          const hint = document.getElementById("mgHint");
          const bad = [];
          const hit = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
          const hr = hint.getBoundingClientRect();
          // scrolled to the end, the whole section sits clear of EVERY fixed button (not only the pill), uncovered
          const fixed = [document.getElementById("nameBtn"), document.getElementById("trophyBtn"), document.getElementById("back")].concat(Array.from(document.querySelectorAll("#saveRow .mbtn"))).filter((e) => e && getComputedStyle(e).display !== "none");
          const hit1 = (a, b) => a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1;
          for (const b of document.querySelectorAll("#mgs .mgc")) {
            const r = b.getBoundingClientRect(), why = b.querySelector(".why").getBoundingClientRect();
            if (hit(r, hr) || hit(why, hr)) bad.push("hint on M" + b.dataset.m);
            for (const f of fixed) { const fr = f.getBoundingClientRect(); if (hit1(r, fr) || hit1(why, fr)) bad.push("M" + b.dataset.m + " under " + (f.id || f.textContent.trim().slice(0, 10))); }
            const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            if (!el || !b.contains(el)) bad.push("M" + b.dataset.m + " covered");
          }
          const tr = document.getElementById("mgTtl").getBoundingClientRect();
          for (const f of fixed) if (hit1(tr, f.getBoundingClientRect())) bad.push("MINIGAMES title under " + (f.id || f.textContent.trim().slice(0, 10)));
          if (!document.getElementById("menuScroll").classList.contains("sc")) bad.push("no dimming band while scrolled");
          return { up: hint.classList.contains("up"), text: hint.textContent.replace(/\s+/g, " ").trim(), bad };
        });
        check(bottom.up && /LEVELS/.test(bottom.text) && !bottom.bad.length, w + "x" + h + " bottom: the hint now says '" + bottom.text + "' (arrow up), clear of the circles" + (bottom.bad.length ? " " + JSON.stringify(bottom.bad) : ""));
        await shot(p, "menu-" + w + "x" + h + "-mg");
        // every minigame circle can be brought into view and is then not covered by anything (the fixed buttons)
        const cov = await p.evaluate(async () => {
          const sc = document.getElementById("menuScroll"), bad = [];
          for (const b of document.querySelectorAll("#mgs .mgc")) {
            const r0 = b.getBoundingClientRect(), sr = sc.getBoundingClientRect();
            sc.scrollTo({ top: sc.scrollTop + r0.top - sr.top - sr.height / 2 + r0.height / 2, behavior: "instant" });
            await new Promise((res) => requestAnimationFrame(() => res()));
            const r = b.getBoundingClientRect();
            const pts = [[r.left + r.width / 2, r.top + r.height / 2], [r.left + 6, r.top + r.height / 2], [r.right - 6, r.top + r.height / 2]];
            for (const [x, y] of pts) { const e = document.elementFromPoint(x, y); if (!e || !b.contains(e)) { bad.push("M" + b.dataset.m + " covered by " + (e ? (e.id || e.className || e.tagName) : "nothing")); break; } }
            const wy = b.querySelector(".why").getBoundingClientRect();
            if (wy.bottom > innerHeight || wy.top < 0) bad.push("M" + b.dataset.m + " label off screen");
          }
          // the two rows never touch: row 1 labels above row 2 circles
          const m1 = document.querySelector("#mg1 .why").getBoundingClientRect(), m6 = document.getElementById("mg6").getBoundingClientRect();
          if (m1.bottom > m6.top - 2) bad.push("row 1 labels touch row 2");
          return bad;
        });
        check(cov.length === 0, w + "x" + h + ": every minigame circle reachable, uncovered, labels clear" + (cov.length ? " " + JSON.stringify(cov) : ""));
      }
      await p.setViewport({ width: 1280, height: 720 });
      await d.ctx.close();
    }

    // ========================================================================================= SCROLLING INPUT (A1)
    if (run("scroll")) {
      log("SCROLL: wheel, keyboard, touch swipe; fixed buttons stay put");
      for (const [w, h] of [[1280, 720], [390, 844]]) {
        const d = await device("scroll" + w, { viewport: { width: w, height: h } });
        const p = d.page;
        await p.evaluate(() => { window.__platy.progress.setEnding(17, "lost1"); window.__platy.ui.showMenu(window.__platy.progress); });
        await sleep(400);
        const fx0 = await fixedRects(p);
        await scrollTo(p, 0); await sleep(200);
        await p.mouse.move(w / 2, h * 0.3);
        await p.mouse.wheel({ deltaY: 500 }); await sleep(900);
        const yW = await scrollTop(p);
        check(yW > 100, w + "x" + h + " mouse wheel scrolls the main screen (" + yW + " px)");
        check(JSON.stringify(await fixedRects(p)) === JSON.stringify(fx0), w + "x" + h + " the buttons did not move with the wheel");
        // keyboard
        await scrollTo(p, 0); await sleep(150);
        await p.evaluate(() => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); });
        await p.keyboard.press("PageDown"); await sleep(800);
        const yP = await scrollTop(p);
        check(yP > 100, w + "x" + h + " PageDown scrolls (" + yP + ")");
        await scrollTo(p, 0); await sleep(150);
        await p.keyboard.press("ArrowDown"); await sleep(600);
        const yA = await scrollTop(p);
        check(yA > 40 && yA < 200, w + "x" + h + " ArrowDown scrolls a step (" + yA + ")");
        await p.keyboard.press("End"); await sleep(900);
        const yE = await scrollTop(p), maxY = await p.evaluate(() => { const s = document.getElementById("menuScroll"); return s.scrollHeight - s.clientHeight; });
        check(Math.abs(yE - maxY) < 3, w + "x" + h + " End goes to the bottom (" + yE + " / " + maxY + ")");
        await p.keyboard.press("Home"); await sleep(900);
        check((await scrollTop(p)) < 3, w + "x" + h + " Home goes back to the top");
        // Tab from circle 17 -> M1, scrolled into view; ArrowLeft walks back to 17
        await p.focus("#lvl17"); await sleep(100);
        await p.keyboard.press("Tab"); await sleep(900);
        const tabbed = await p.evaluate(() => { const a = document.activeElement, r = a.getBoundingClientRect(); return { id: a.id, inView: r.top >= 0 && r.bottom <= innerHeight }; });
        check(tabbed.id === "mg1" && tabbed.inView, w + "x" + h + " Tab from Level 17 reaches Minigame 1 and it scrolls into view (" + JSON.stringify(tabbed) + ")");
        await p.keyboard.press("ArrowLeft"); await sleep(700);
        check((await p.evaluate(() => document.activeElement.id)) === "lvl17", w + "x" + h + " ArrowLeft on M1 goes back to Level 17");
        await p.keyboard.press("ArrowRight"); await sleep(400);
        check((await p.evaluate(() => document.activeElement.id)) === "mg1", w + "x" + h + " ArrowRight on Level 17 goes to M1");
        // the hint pill: click it -> the section; again -> back up
        await scrollTo(p, 0); await sleep(300);
        await p.click("#mgHint"); await sleep(1000);
        const yH = await scrollTop(p);
        check(yH > 100, w + "x" + h + " the MINIGAMES pill scrolls down to the section (" + yH + ")");
        await p.click("#mgHint"); await sleep(1000);
        check((await scrollTop(p)) < 3, w + "x" + h + " the LEVELS pill scrolls back up");
        // Space on a focused circle still presses it (does not scroll): Space on M1 opens it
        await d.ctx.close();
      }
      // a REAL touch swipe on a touch-emulated phone
      {
        const ctx = browser.createBrowserContext ? await browser.createBrowserContext() : await browser.createIncognitoBrowserContext();
        const p = await ctx.newPage();
        await p.setRequestInterception(true);
        p.on("request", (r) => { if (r.url().startsWith("https://relay.platyfy.com")) r.respond({ status: 404, headers: { "Access-Control-Allow-Origin": "*" }, body: "{}" }); else r.continue(); });
        p.on("pageerror", (e) => errors.push("touch pageerror: " + e.message));
        await p.emulate({ viewport: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, userAgent: "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36" });
        await p.goto(URL0, { waitUntil: "load" });
        await ready(p);
        const fx0 = await fixedRects(p);
        // CDP Input.dispatchTouchEvent (puppeteer touchscreen): a finger down on the level circles, dragged up, lifted
        // (Input.synthesizeScrollGesture does not reach this headless build at all, not even on a plain page)
        // the finger goes down ON a level circle (most of a phone screen is circles): it must scroll, never start it
        const c7 = await p.evaluate(() => { const r = document.querySelectorAll("#levels .lvl")[6].getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; });
        await p.touchscreen.touchStart(c7.x, c7.y);
        for (let i = 1; i <= 10; i++) { await p.touchscreen.touchMove(c7.x, c7.y - i * 40); await sleep(16); }
        await p.touchscreen.touchEnd();
        await sleep(1200);
        const y = await scrollTop(p);
        const after = await p.evaluate(() => ({ mode: window.__platy.state().mode, pick: !!document.querySelector("#resumePick.on, #l4pick.on") }));
        check(y > 150 && after.mode === "menu" && !after.pick, "390x844 touch: a finger swipe starting ON circle 7 scrolls the main screen (" + y + " px) and starts nothing");
        check(JSON.stringify(await fixedRects(p)) === JSON.stringify(fx0), "390x844 touch: the buttons stayed where they were");
        await shot(p, "touch-swiped-390x844");
        await ctx.close();
      }
    }

    // ========================================================================================= UNLOCK RULES (A2)
    if (run("unlock")) {
      log("UNLOCK: lost1 only, Mn after Mn-1, NEW, animations, locked texts");
      const d = await device("unlock");
      const p = d.page;
      let s = await mgs(p);
      check(s.unlocked.every((x) => !x), "fresh: all 10 minigames locked");
      const why1 = await p.$eval("#mg1 .why", (e) => e.textContent);
      check(why1 === "Beat Level 17", "fresh: M1 says '" + why1 + "'");
      await scrollTo(p, "end"); await sleep(300);
      await p.click("#mg1"); await sleep(300);
      let tip = await p.$eval("#mgTip", (e) => e.textContent);
      check(/normal way/.test(tip) && /Minigame 1/.test(tip) && (await mgs(p)).n === 0, "locked M1 click: shake + '" + tip + "', nothing starts");
      await p.click("#mg4"); await sleep(300);
      tip = await p.$eval("#mgTip", (e) => e.textContent);
      check(tip === "Beat Minigame 3 to unlock Minigame 4", "locked M4 click: '" + tip + "'");
      // won1 (Level 17.5) alone
      await p.evaluate(() => { window.__platy.progress.setEnding(17, "won1"); window.__platy.ui.showMenu(window.__platy.progress); });
      await sleep(300);
      s = await mgs(p);
      const why1b = await p.$eval("#mg1 .why", (e) => e.textContent);
      check(!s.unlocked[0] && why1b === "Beat Level 17 the normal way", "won1 only (Level 17.5): M1 stays locked, '" + why1b + "'");
      await shot(p, "unlock-won1-only");
      // lost1
      await p.evaluate(() => { window.__platy.progress.setEnding(17, "lost1"); window.__platy.ui.showMenu(window.__platy.progress); });
      await sleep(300);
      s = await mgs(p);
      check(s.unlocked[0] && !s.unlocked[1] && s.isNew[0], "lost1: M1 open with the NEW badge, M2 locked");
      await reload(p);
      s = await mgs(p);
      const newShown = await p.$eval("#mg1", (e) => e.classList.contains("isnew") && !e.classList.contains("locked"));
      check(s.unlocked[0] && s.isNew[0] && newShown, "reload: M1 still open with NEW (no replay of Level 17 needed)");
      const hintNew = await p.$eval("#mgHint", (e) => e.classList.contains("new"));
      check(hintNew, "the MINIGAMES pill shows the pink NEW dot");
      await scrollTo(p, "end"); await sleep(400);
      await shot(p, "unlock-m1-new");
      // play M1 from its circle (a real click), win with E, Continue -> the menu, scrolled to the section, M2 unlocks
      await p.click("#mg1");
      check(!!(await playing(p, 1)), "clicking M1 starts minigame 1 (the stub) and its title card clears");
      const lo = await p.evaluate(() => window.__platy.state().levelOpts);
      check(lo.mg === 1 && lo.cont === null, "ctx.levelOpts.mg = 1 (" + JSON.stringify(lo) + ")");
      // (the title card's 1 s fade-in is still running when step = play: give it time to clear)
      await waitFor(p, () => window.__platy.mg.visible().cover < 0.05, 4000, "fade clear");
      const v = await p.evaluate(() => window.__platy.mg.visible());
      check(v.glMean > 0.06 && v.glStd > 0.02 && v.cover < 0.05, "visible(): not black, not covered (" + JSON.stringify(v) + ")");
      await shot(p, "m1-stub-play");
      await sleep(1200);
      await p.keyboard.press("KeyE");
      check(!!(await finishCard(p)), "E wins the stub; Continue returns to the menu");
      s = await mgs(p);
      check(s.beaten[0] && s.unlocked[1], "M1 beaten, M2 unlocked");
      const pos = await p.evaluate(() => { const sc = document.getElementById("menuScroll"), r = document.getElementById("pageMg").getBoundingClientRect(); return { top: sc.scrollTop, mgTop: r.top, h: innerHeight }; });
      check(pos.top > 100 && pos.mgTop < pos.h * 0.6, "the menu comes back scrolled to the MINIGAMES section (" + JSON.stringify(pos) + ")");
      const anim = await waitFor(p, () => document.getElementById("mg2").classList.contains("unlocking"), 4000, "M2 unlocking");
      check(!!anim, "the M2 circle plays the unlock animation");
      const tip2 = await p.$eval("#mgTip", (e) => e.textContent);
      check(/Minigame 2 unlocked/.test(tip2), "tip: '" + tip2 + "'");
      await sleep(300);
      await shot(p, "unlock-m2-anim");
      const unl = await p.$eval("#mg1 .why", (e) => e.textContent);
      check(unl === "Zap the Army", "an unlocked circle shows its short name ('" + unl + "')");
      const card = await p.evaluate(() => document.querySelector("#runCard .ttl").textContent + " | " + document.querySelector("#runCard .runres").textContent);
      check(/MINIGAME 1/.test(card) && /TIME \d+:\d\d\.\d\d/.test(card), "run card: '" + card + "'");
      const lvlUnl = await p.evaluate(() => Array.from(document.querySelectorAll("#levels .lvl.unlocking")).length);
      check(lvlUnl === 0, "no LEVEL circle played an unlock animation");
      await d.ctx.close();

      // the Level 17 lost1 announce (A2 b): run 17, end it the normal way -> menu at the top, at 2.2 s it scrolls + unlocks M1
      const d2 = await device("l17");
      const q = d2.page;
      await q.evaluate(() => window.__platy.unlockAll());
      const ok17 = await q.evaluate(() => window.__platy.startLevel(17));
      await waitFor(q, () => { const s = window.__platy.state(); return s.mode === "level" && s.levelN === 17; }, 60000, "level 17");
      check(ok17, "Level 17 starts");
      await sleep(1500);
      await q.evaluate(() => { window.__platy.setEnding("lost1"); window.__platy.ctx.complete(); });
      await inMenu(q);
      await sleep(500);
      const y0 = await scrollTop(q);
      const l0 = await q.$eval("#mg1", (e) => e.classList.contains("locked"));
      check(y0 < 3 && l0, "after the lost1 ending the menu opens at the top, M1 still shows locked (" + y0 + ")");
      await shot(q, "l17-lost1-menu");
      // the first finished level asks for a name: the unlock waits behind that dialog and plays once it closes
      const nameUp = await waitFor(q, () => { const e = document.getElementById("nameCancel"); return !!e && !!e.offsetParent; }, 4000, "name dialog");
      if (nameUp) {
        await sleep(2600);
        check(await q.$eval("#mg1", (e) => e.classList.contains("locked")) && (await scrollTop(q)) < 3, "with the name dialog open the M1 unlock waits (no scroll, still locked)");
        await q.click("#nameCancel");
      }
      const un1 = await waitFor(q, () => document.getElementById("mg1").classList.contains("unlocking"), 6000, "M1 unlocking");
      const tip1 = await q.$eval("#mgTip", (e) => e.textContent);
      const y1 = await scrollTop(q);
      check(!!un1 && /NEW! MINIGAMES unlocked/.test(tip1) && y1 > 100, "at 2.2 s it scrolls to the section and unlocks M1: '" + tip1 + "' (scroll " + y1 + ")");
      await sleep(400);
      await shot(q, "l17-lost1-m1-unlock");
      check((await mgs(q)).announced[0], "M1 is now announced (no second animation)");
      await d2.ctx.close();
    }

    // ========================================================================================= ARMORY (A3 / A4)
    if (run("armory")) {
      log("ARMORY: coins + weapons persist, carry 6 -> 7 -> 8, spent coins never come back");
      const d = await device("armory");
      const p = d.page;
      await p.evaluate(() => window.__platy.mg.unlockAll());
      await p.evaluate(() => window.__platy.mg.coins(500));
      check((await mgs(p)).armory.coins === 500, "earn 500 coins");
      check(await startMg(p, 6), "M6 starts");
      const lsStale = await p.evaluate(() => localStorage.getItem("platypus.save.v2")); // a copy from before the purchase
      await p.evaluate(() => window.__platy.mg.skipTo("shop"));
      await sleep(700);
      const shopOn = await p.evaluate(() => window.__platy.ui.shopOpen && document.getElementById("shop").classList.contains("on"));
      check(shopOn, "the shop opens");
      await shot(p, "shop-1280x720");
      await p.keyboard.press("Digit2"); await sleep(400);
      let a = (await mgs(p)).armory;
      check(a.coins === 470 && (a.own & 2), "key 2 buys the Foam Blaster: 470 coins left, bit 1 owned (" + JSON.stringify(a) + ")");
      const trick = await p.evaluate(() => window.__platy.state().step);
      check(trick === "shop", "the shop key never reached the level as a trick (still in the shop)");
      await p.keyboard.press("Digit2"); await sleep(300); // owned: nothing
      check((await mgs(p)).armory.coins === 470, "buying an owned weapon again spends nothing");
      await p.keyboard.press("KeyR"); await sleep(500);
      a = (await mgs(p)).armory;
      check(!(await p.evaluate(() => window.__platy.ui.shopOpen)) && a.run && a.run.m === 6 && a.run.w === 1, "R = READY closes the shop; the wave checkpoint is saved (" + JSON.stringify(a.run) + ")");
      // the leave dialog text + pause
      await p.click("#menuBtn"); await sleep(400);
      const lv = await p.evaluate(() => ({ t: document.querySelector("#leaveDlg h2").textContent, s: document.querySelector("#leaveDlg .sub").textContent, paused: window.__platy.mg.state().paused, ts: window.__platy.state().timeScale }));
      check(/MINIGAME/.test(lv.t) && /coins and weapons are saved/.test(lv.s) && /wave 2/.test(lv.s), "leave dialog: '" + lv.t + "' / '" + lv.s + "'");
      check(lv.paused && lv.ts === 0, "the open leave dialog pauses the minigame (time scale 0)");
      await shot(p, "leave-m6");
      await sleep(800);
      await p.click("#leaveGo");
      await inMenu(p);
      await reload(p);
      a = (await mgs(p)).armory;
      check(a.coins === 470 && (a.own & 2) && a.run && a.run.m === 6, "after a reload: 470 coins, the Foam Blaster, the M6 checkpoint (" + JSON.stringify(a) + ")");
      // a stale copy (from before the purchase) put back into localStorage cannot resurrect the spent coins
      await p.evaluate((s) => { localStorage.setItem("platypus.save.v2", s); localStorage.setItem("platypus.save.v2.bak", s); }, lsStale);
      await reload(p);
      a = (await mgs(p)).armory;
      check(a.coins === 470 && a.s >= 30, "a stale localStorage copy (500 coins, nothing spent) merged in: still 470, spent coins never come back (" + JSON.stringify(a) + ")");
      // CONTINUE / START OVER on the M6 circle
      await scrollTo(p, "end"); await sleep(300);
      await p.click("#mg6"); await sleep(400);
      const rp = await p.evaluate(() => { const r = document.getElementById("resumePick"), c = document.getElementById("mg6").getBoundingClientRect(), pr = r.getBoundingClientRect(); return { on: r.classList.contains("on"), near: Math.abs((pr.left + pr.width / 2) - (c.left + c.width / 2)) < 60 && (pr.top > c.bottom - 4 || pr.bottom < c.top + 4) }; });
      check(rp.on && rp.near, "M6 with a checkpoint asks CONTINUE / START OVER, right at the M6 circle (" + JSON.stringify(rp) + ")");
      await shot(p, "m6-continue-pick");
      await p.keyboard.press("Digit1");
      check(!!(await playing(p, 6)), "CONTINUE starts M6");
      const lo = await p.evaluate(() => window.__platy.state().levelOpts);
      check(lo.cont && lo.cont.wave === 2, "ctx.levelOpts.cont = { wave: 2 } (" + JSON.stringify(lo) + ")");
      // win M6: its board value is the coin balance at the win
      await p.evaluate(() => window.__platy.mg.win());
      await finishCard(p);
      let s = await mgs(p);
      let res = await p.evaluate(() => window.__platy.state().run.result);
      check(s.beaten[5] && s.armory.run === null && res && res.mg === 6 && res.value === 470 && res.unit === "coins", "M6 won with 470 coins: checkpoint cleared, coins + weapons kept (" + JSON.stringify(res) + ")");
      // M7: earn 50 in the run (banked at the win)
      check(await startMg(p, 7), "M7 starts");
      check((await p.evaluate(() => window.__platy.ui.el.coinTxt.textContent)) === "470", "M7 shows the 470 coins carried over from M6");
      await p.evaluate(() => window.__platy.mg.skipTo("earn"));
      await p.evaluate(() => window.__platy.mg.win());
      await finishCard(p);
      res = await p.evaluate(() => window.__platy.state().run.result);
      check(res.value === 520 && (await mgs(p)).armory.coins === 520, "M7 won: 470 + 50 earned = 520 (" + res.value + ")");
      // M8: buy an upgrade, then win
      check(await startMg(p, 8), "M8 starts");
      await p.evaluate(() => window.__platy.mg.skipTo("shop")); await sleep(500);
      await p.keyboard.press("Digit3"); await sleep(300);
      await p.keyboard.press("KeyR"); await sleep(300);
      await p.evaluate(() => window.__platy.mg.win());
      await finishCard(p);
      res = await p.evaluate(() => window.__platy.state().run.result);
      a = (await mgs(p)).armory;
      check(res.value === 500 && a.coins === 500 && a.up === "1" && (a.own & 2), "M8: armor bought (20), won with 500; weapons + upgrades carried 6 -> 7 -> 8 (" + JSON.stringify(a) + ")");
      await reload(p);
      a = (await mgs(p)).armory;
      check(a.coins === 500 && a.up === "1" && (a.own & 2), "and they are still there after a reload");
      // START OVER keeps the coins
      await p.evaluate(() => window.__platy.mg.setArmory({ run: { m: 7, w: 4 } }));
      await p.evaluate(() => window.__platy.ui.showMenu(window.__platy.progress, { toMg: true }));
      await sleep(400);
      await p.click("#mg7"); await sleep(400);
      await p.keyboard.press("Digit2");
      check(!!(await playing(p, 7)), "START OVER starts M7 fresh");
      const lo2 = await p.evaluate(() => window.__platy.state().levelOpts);
      a = (await mgs(p)).armory;
      check(lo2.cont === null && a.run === null && a.coins === 500, "START OVER: no wave to continue, checkpoint gone, coins kept (" + JSON.stringify(a) + ")");
      // game over records no win
      await p.evaluate(() => window.__platy.mg.skipTo("over")); await sleep(900);
      check(await p.evaluate(() => document.getElementById("mgOver").classList.contains("on")), "showGameOver shows its card");
      await shot(p, "gameover");
      const bt0 = (await mgs(p)).beaten.slice();
      await p.click("#mgOver .oleave");
      await inMenu(p);
      const s2 = await mgs(p);
      check(JSON.stringify(s2.beaten) === JSON.stringify(bt0) && !(await p.evaluate(() => window.__platy.state().run.result)), "'Back to minigames' leaves without a win or a result");
      // reset progress wipes the minigames and the armory
      await p.evaluate(() => window.__platy.resetProgress()); await sleep(300);
      const s3 = await mgs(p);
      check(s3.unlocked.every((x) => !x) && s3.beaten.every((x) => !x) && s3.armory.coins === 0 && s3.armory.own === 1, "reset progress wipes the minigames and the armory");
      await d.ctx.close();
    }

    // ========================================================================================= BOARDS (A5)
    if (run("boards")) {
      log("BOARDS: ten boards, units, direction, tabs, titles, result cards");
      const d = await device("boards");
      const p = d.page;
      const on = await waitFor(p, () => window.__platy.online.mgBoardsOn && window.__platy.state().online.enabled, 15000, "fallback live");
      check(!!on, "the relay 404s, the (mock) fallback answers: minigame boards are on");
      const nm = await p.evaluate(() => window.__platy.online.claimName("Mg Tester"));
      check(nm && nm.ok, "a name is claimed (" + JSON.stringify(nm) + ")");
      await p.evaluate(() => window.__platy.mg.unlockAll());
      await p.evaluate(() => window.__platy.mg.coins(321));
      // a real (unassisted) run of each kind: play -> E
      const results = {};
      for (const m of [1, 6, 9, 10]) {
        if (m === 6) await p.evaluate(() => window.__platy.runTimer.markAssisted && 0); // (coins was assisted before the run; the run itself is not)
        check(await startMg(p, m), "M" + m + " starts");
        await sleep(1300);
        await p.keyboard.press("KeyE");
        await waitFor(p, () => document.getElementById("victory").classList.contains("on"), 10000, "card");
        await waitFor(p, () => { const r = window.__platy.state().run.result; return r && r.rank !== undefined; }, 8000, "rank");
        const card = await p.evaluate(() => document.getElementById("vicRun").textContent.replace(/\s+/g, " ").trim());
        results[m] = { card, r: await p.evaluate(() => window.__platy.state().run.result) };
        if (m === 1) await shot(p, "result-m1");
        if (m === 9) await shot(p, "result-m9");
        await sleep(1700);
        await p.click("#again");
        await inMenu(p);
      }
      const subs = await p.evaluate(() => window.__mockSubs);
      const sub = (b) => subs.find((x) => x.board === b);
      const s1 = sub("platypus-m1"), s6 = sub("platypus-m6"), s9 = sub("platypus-m9"), s10 = sub("platypus-m10");
      check(!!s1 && s1.low === true && s1.value >= 1000 && s1.min === 1000, "M1 submits its run time to platypus-m1, lower is better (" + JSON.stringify(s1) + ")");
      check(!!s6 && s6.low === false && s6.value === 321, "M6 submits the coins ended with to platypus-m6, higher is better (" + JSON.stringify(s6) + ")");
      check(!!s9 && s9.low === false && s9.value === 42 && s9.max === 5000, "M9 submits platypusses smacked, higher is better (" + JSON.stringify(s9) + ")");
      check(!!s10 && s10.low === false && s10.value === 7 && s10.max === 999, "M10 submits plants ended with, higher is better (" + JSON.stringify(s10) + ")");
      check(/^TIME \d+:\d\d\.\d\d/.test(results[1].card) && /#1 in the world/.test(results[1].card), "M1 result card: '" + results[1].card + "'");
      check(/^321 COINS/.test(results[6].card), "M6 result card: '" + results[6].card + "'");
      check(/^42 SMACKED/.test(results[9].card), "M9 result card: '" + results[9].card + "'");
      check(/^7 PLANTS/.test(results[10].card), "M10 result card: '" + results[10].card + "'");
      check(results[1].r.board === 101 && results[9].r.board === 109 && results[1].r.pb, "results carry board 100 + m and NEW BEST (" + results[1].r.board + ", " + results[9].r.board + ")");
      check((await mgs(p)).best[8] === 42 && (await mgs(p)).best[5] === 321, "personal bests saved by direction");
      // more rows, then the order on a low and a high board
      await p.evaluate(() => {
        const B = window.__mockBoards;
        B["platypus-m1"].push({ name: "Fast Otter", value: 1001 }, { name: "Slow Otter", value: 999999 });
        B["platypus-m9"].push({ name: "Big Smacker", value: 400 }, { name: "Small Smacker", value: 3 });
        window.__platy.ui.invalidateBoards();
      });
      await p.evaluate(() => window.__platy.ui.openBoards(101)); await sleep(500);
      let bd = await p.evaluate(() => ({ title: document.querySelector("#boards .btitle").textContent, head: Array.from(document.querySelectorAll("#boards .btable th")).map((t) => t.textContent).join("|"), rows: Array.from(document.querySelectorAll("#boards .btable tbody tr")).map((r) => r.textContent.replace(/\s+/g, " ").trim()), mine: document.querySelector("#boards .bfoot .mine").textContent, tab: document.querySelector("#boards .btab.on").textContent }));
      check(bd.title === "Minigame 1: fastest times" && /TIME/.test(bd.head) && /Fast Otter/.test(bd.rows[0]) && /Slow Otter/.test(bd.rows[bd.rows.length - 1]) && bd.tab === "M1", "M1 board: lowest time first (" + JSON.stringify(bd) + ")");
      await shot(p, "boards-m1");
      await p.evaluate(() => window.__platy.ui.openBoards(109)); await sleep(500);
      bd = await p.evaluate(() => ({ title: document.querySelector("#boards .btitle").textContent, head: Array.from(document.querySelectorAll("#boards .btable th")).map((t) => t.textContent).join("|"), rows: Array.from(document.querySelectorAll("#boards .btable tbody tr")).map((r) => r.textContent.replace(/\s+/g, " ").trim()), mine: document.querySelector("#boards .bfoot .mine").textContent }));
      check(bd.title === "Minigame 9: most platypusses smacked" && /SMACKED/.test(bd.head) && /Big Smacker/.test(bd.rows[0]) && /Small Smacker/.test(bd.rows[bd.rows.length - 1]) && bd.mine === "Your best: 42 smacked", "M9 board: most smacked first, 'Your best: 42 smacked' (" + JSON.stringify(bd) + ")");
      await shot(p, "boards-m9");
      // the ten tabs, their labels and titles
      const tabs = await p.$$eval("#boards .mgtabs .btab", (t) => t.map((x) => ({ t: x.textContent, a: x.getAttribute("aria-label") })));
      check(tabs.length === 10 && tabs.every((x, i) => x.t === "M" + (i + 1) && x.a === "Minigame " + (i + 1)), "M1..M10 tabs under the level tabs (" + tabs.map((x) => x.t).join(" ") + ")");
      const titles = [];
      for (let m = 1; m <= 10; m++) {
        await p.evaluate((k) => document.querySelectorAll("#boards .mgtabs .btab")[k - 1].click(), m);
        await sleep(250);
        titles.push(await p.evaluate(() => document.querySelector("#boards .btitle").textContent + " / " + ((document.querySelector("#boards .btable th.r") || {}).textContent || "-")));
      }
      const want = ["Minigame 1: fastest times", "Minigame 2: fastest times", "Minigame 3: fastest times", "Minigame 4: fastest times", "Minigame 5: fastest times",
        "Minigame 6: most coins when you won", "Minigame 7: most coins when you won", "Minigame 8: most coins when you won", "Minigame 9: most platypusses smacked", "Minigame 10: most plants when you bought your win"];
      check(titles.every((t, i) => t.indexOf(want[i]) === 0), "every minigame board says what it measures: " + titles.join(" ; "));
      check(/TIME/.test(titles[0]) && /COINS/.test(titles[5]) && /SMACKED/.test(titles[8]) && /PLANTS/.test(titles[9]), "column headers TIME / COINS / SMACKED / PLANTS");
      // arrow keys walk from 17.5 into M1
      await p.evaluate(() => document.querySelectorAll("#boards .btabs:not(.mgtabs) .btab")[17].click()); await sleep(200);
      await p.evaluate(() => document.querySelectorAll("#boards .btabs:not(.mgtabs) .btab")[17].focus());
      await p.keyboard.press("ArrowRight"); await sleep(300);
      check((await p.$eval("#boards .btab.on", (e) => e.textContent)) === "M1", "ArrowRight on the 17.5 tab walks into the minigame row (M1)");
      await shot(p, "boards-tabs");
      await p.keyboard.press("Escape"); await sleep(200);
      // the run card's "See leaderboard" opens the minigame's own board
      await d.ctx.close();
    }

    // ========================================================================================= MODES (A4)
    if (run("modes")) {
      log("MODES: tap mode + screenToPlane, pause on blur, HUD pieces, phone shop");
      const d = await device("modes");
      const p = d.page;
      await p.evaluate(() => window.__platy.mg.unlockAll());
      check(await startMg(p, 9), "M9 starts");
      await p.evaluate(() => window.__platy.mg.skipTo("tap")); await sleep(300);
      await p.mouse.click(640, 520); await sleep(200);
      let st = await p.evaluate(() => ({ step: window.__platy.state().step, tap: window.__platy.state().lastTap, pm: window.__platy.mg.state().pointerMode, held: window.__platy.state().svc }));
      check(st.pm === "tap" && st.tap && st.tap.sx === 640 && st.tap.sy === 520 && st.tap.pointerType === "mouse" && st.tap.ok && Math.abs(st.tap.y) < 1e-6, "tap mode: a click reaches onTap with screenToPlane on the ground (" + JSON.stringify(st.tap) + ")");
      const sp = await p.evaluate(() => { const o = {}; const ok = window.__platy.ctx.screenToPlane(innerWidth / 2, 2, 0, 1, 0, 0, o); return ok; });
      check(sp === false, "screenToPlane: a ray into the sky misses the ground plane (false)");
      check(await p.evaluate(() => window.__platy.mg.tap(100, 600)) && (await p.evaluate(() => window.__platy.state().lastTap.sx)) === 100, "__platy.mg.tap synthesizes onTap");
      // pause on blur (minigame)
      await p.evaluate(() => window.dispatchEvent(new Event("blur"))); await sleep(400);
      st = await p.evaluate(() => ({ paused: window.__platy.mg.state().paused, ts: window.__platy.state().timeScale, card: document.getElementById("mgPause").classList.contains("on"), runPaused: window.__platy.state().run.paused }));
      check(st.paused && st.ts === 0 && st.card && st.runPaused, "blur pauses the minigame: card, time scale 0, the run clock stopped (" + JSON.stringify(st) + ")");
      await shot(p, "paused");
      await p.evaluate(() => window.dispatchEvent(new Event("focus"))); await sleep(200);
      check(await p.evaluate(() => window.__platy.mg.state().paused), "focus alone does not resume: the PAUSED card waits for the player");
      await p.keyboard.press("KeyK"); await sleep(300);
      st = await p.evaluate(() => ({ paused: window.__platy.mg.state().paused, ts: window.__platy.state().timeScale, card: document.getElementById("mgPause").classList.contains("on"), runPaused: window.__platy.state().run.paused }));
      check(!st.paused && st.ts === 1 && !st.card && !st.runPaused, "any key resumes (" + JSON.stringify(st) + ")");
      // HUD pieces: wave, countdown with segments
      await p.evaluate(() => { window.__platy.mg.skipTo("countdown"); window.__platy.ui.setWave("ROUND 12"); });
      await sleep(500);
      const hud = await p.evaluate(() => ({ cd: document.getElementById("countdown").textContent, segs: document.querySelectorAll("#countdown .ticks i").length, wave: document.getElementById("wavePill").textContent, clock: getComputedStyle(document.getElementById("runClock")).display }));
      check(/2:5\d|3:00/.test(hud.cd) && hud.segs === 2 && hud.wave === "ROUND 12" && hud.clock === "none", "countdown 'x:xx' with 3 segments, wave pill, run clock hidden under it (" + JSON.stringify(hud) + ")");
      await shot(p, "hud-countdown");
      await p.evaluate(() => window.__platy.quit());
      await inMenu(p);
      check((await p.evaluate(() => window.__platy.mg.state().pointerMode)) === null, "leaving resets tap mode");
      // a story level does NOT pause on blur
      await p.evaluate(() => window.__platy.startLevel(1));
      await waitFor(p, () => { const s = window.__platy.state(); return s.mode === "level" && s.levelN === 1; }, 60000, "level 1");
      await sleep(1500);
      await p.evaluate(() => window.dispatchEvent(new Event("blur"))); await sleep(300);
      st = await p.evaluate(() => ({ card: document.getElementById("mgPause").classList.contains("on"), paused: window.__platy.mg.state().paused, ts: window.__platy.state().timeScale }));
      check(!st.card && !st.paused, "a story level (Level 1) shows no PAUSED card on blur (" + JSON.stringify(st) + ")");
      await p.evaluate(() => window.dispatchEvent(new Event("focus")));
      await p.evaluate(() => window.__platy.quit());
      await inMenu(p);
      // the shop as a bottom sheet on a phone
      await p.setViewport({ width: 390, height: 844 });
      check(await startMg(p, 6), "M6 starts at 390x844");
      await p.evaluate(() => window.__platy.mg.skipTo("shop")); await sleep(600);
      const sheet = await p.evaluate(() => { const r = document.getElementById("shop").getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, h: innerHeight, w: innerWidth }; });
      check(sheet.bottom <= sheet.h && sheet.top >= sheet.h * 0.37 && sheet.left >= 0 && sheet.right <= sheet.w, "phone: the shop is a bottom sheet <= 62vh, on screen (" + JSON.stringify(sheet) + ")");
      await shot(p, "shop-390x844");
      await p.evaluate(() => window.__platy.quit());
      await inMenu(p);
      await d.ctx.close();
    }
  } catch (e) {
    check(false, "the test itself crashed: " + (e.stack || e.message || e));
  }

  // the node unit test of the save schema
  try {
    const out = execFileSync(process.execPath, [path.join(__dirname, "save-unit-mg.cjs")], { encoding: "utf8" });
    check(/ALL OK/.test(out), "node tools/save-unit-mg.cjs: ALL OK");
  } catch (e) { check(false, "node tools/save-unit-mg.cjs failed: " + ((e.stdout || "") + (e.message || "")).slice(-600)); }

  check(errors.length === 0, "no console errors" + (errors.length ? ":\n    " + errors.slice(0, 12).join("\n    ") : ""));
  clearTimeout(wd);
  try { await browser.close(); } catch (e) { /* ignore */ }
  srv.close();
  log(fails.length ? "FAILED " + fails.length + ":\n  " + fails.join("\n  ") : "ALL OK");
  process.exit(fails.length ? 1 : 0);
})();
