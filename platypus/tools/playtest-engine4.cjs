// playtest-engine4.cjs - the engine round of LEVELS4.md Part A (levels 14-17), end to end in a headless browser.
//   node tools/playtest-engine4.cjs              everything
//   node tools/playtest-engine4.cjs --only=menu  one part (menu, migrate, gate, chain, endings, resume, physics, sound)
//
// THE SAVE API LEVELS CAN RELY ON (the save fix, src/save.js + src/progress.js; extended here, nothing else needed):
//   - Progress is ONE document kept in localStorage (+ .bak), IndexedDB, a cookie and an encrypted cloud copy, merged
//     on every load (beaten = OR, best = min non-zero, flags = max, the "continue" place = the newer). Levels never
//     write progress themselves: the engine saves the win the moment the end card starts (ctx.markWon / endCard).
//   - Endings: ctx.setEnding(name, { beat, unlock, board }) once before the end card; stored as flags "16.end_<name>",
//     so they ride in every copy, the cloud backup and the save link. progress.setEnding / hasEnding / endings(n).
//   - Resume: ctx.saveSpot(skipToName) = progress.setCurrent(level, name) (the save fix's "cur"); once a level calls
//     it, the engine stops guessing the spot from state().step. The circle shows the save fix's green "continue" chip
//     and asks CONTINUE / START OVER (keys 1 / 2); CONTINUE = startLevel + level.skipTo(name), an assisted run.
//   - The save code carries the highest level beaten (up to 31) - endings come back with the cloud record / save link.
//
// Covers: the 17-circle menu at 5 viewports (rows, every circle on screen, NAME / TROPHY / save buttons never on a
// circle), colours, old saves (13-level v1 and the save-fix v2 format), LIVE_RELEASED gating on a fake platyfy.com
// host, the unlock chain 13 -> 14 -> 15 -> 16 (level 13 still loads), the endings API on the 16 and 17 stubs (hat and
// star badges, run card text, no board submission for board:false), resume, the A6 physics opt-ins, A7 sfxBus and
// music.define, the board tabs 1-17. Screenshots: tools/shots/engine4-*.png
const http = require("http"), fs = require("fs"), path = require("path");
const puppeteer = require(path.join(__dirname, "..", "..", "node_modules", "puppeteer"));
const SITE = path.join(__dirname, "..", "..");   // the repo root, laid out like platyfy.com
const SHOTS = path.join(__dirname, "shots");
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".json": "application/json" };
const ONLY = (process.argv.find((a) => a.startsWith("--only=")) || "").split("=")[1] || "";
const run = (name) => !ONLY || ONLY.split(",").includes(name);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const T0 = Date.now();
const log = (...a) => console.log("[" + ((Date.now() - T0) / 1000).toFixed(0).padStart(3) + "s]", ...a);
const fails = []; const check = (ok, what) => { log((ok ? "  ok   " : "  FAIL ") + what); if (!ok) fails.push(what); };

function serve() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split("?")[0]);
      if (p.endsWith("/")) p += "index.html";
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
function fnv1a(str) { let h = 0x811c9dc5; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h >>> 0; }

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  for (const f of fs.readdirSync(SHOTS)) if (f.startsWith("engine4-")) fs.unlinkSync(path.join(SHOTS, f));
  const srv = await serve();
  const PORT = srv.address().port, URL0 = "http://127.0.0.1:" + PORT + "/platypus/";
  const browser = await puppeteer.launch({ headless: true, defaultViewport: { width: 1280, height: 720 },
    args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required", "--mute-audio", "--host-resolver-rules=MAP xplatyfy.com 127.0.0.1"] });
  const wd = setTimeout(async () => { log("WATCHDOG"); try { await browser.close(); } catch (_) {} process.exit(2); }, 900000);
  const errors = [];
  let shotN = 0;
  const shot = async (page, name) => { try { await page.screenshot({ path: path.join(SHOTS, "engine4-" + name + ".png") }); shotN++; } catch (e) { /* closed */ } };

  // a "device" = its own storage. o: { url, seed: { key: value } localStorage before the first load }
  async function device(tag, o) {
    o = o || {};
    const ctx = browser.createBrowserContext ? await browser.createBrowserContext() : await browser.createIncognitoBrowserContext();
    const page = await ctx.newPage();
    if (o.seed) await page.evaluateOnNewDocument((seed) => { if (!sessionStorage.getItem("__seeded")) { sessionStorage.setItem("__seeded", "1"); for (const k in seed) localStorage.setItem(k, seed[k]); } }, o.seed);
    await page.setRequestInterception(true);
    page.on("request", (r) => {
      // the relay is never touched: the boards answer 404 (= offline, exactly like the live worker), the rest fails
      if (r.url().startsWith("https://relay.platyfy.com")) { if (r.url().includes("/api/platypus/")) r.respond({ status: 404, headers: { "Access-Control-Allow-Origin": "*" }, body: "{}" }); else r.abort("internetdisconnected"); }
      else r.continue();
    });
    page.on("pageerror", (e) => errors.push(tag + " pageerror: " + (e.stack || e.message || e)));
    page.on("error", (e) => errors.push(tag + " PAGE CRASHED: " + (e.message || e)));
    page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|ERR_INTERNET_DISCONNECTED|net::/.test(m.text())) errors.push(tag + " console: " + m.text()); });
    await page.goto(o.url || URL0, { waitUntil: "load" });
    await ready(page);
    return { ctx, page, tag };
  }
  const ready = async (page) => {
    await page.waitForFunction(() => window.__platy && !document.getElementById("levelBtn").disabled, { timeout: 60000 });
    await page.evaluate(() => window.__platy.save.ready());
    await sleep(300);
  };
  const st = (page) => page.evaluate(() => window.__platy.state());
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
  const inMenu = (page) => waitFor(page, () => { const s = window.__platy.state(); return s.mode === "menu" && !document.getElementById("start").classList.contains("hidden"); }, 90000, "menu");
  const startAndPlay = async (page, n) => {
    const ok = await page.evaluate((k) => window.__platy.startLevel(k), n);
    if (!ok) return false;
    return !!(await waitFor(page, (k) => { const s = window.__platy.state(); return s.mode === "level" && s.levelN === k && s.running && (s.step === "play" || k >= 13 && !/boot/.test(s.step)); }, 60000, "level " + n + " playing", n));
  };
  // reads the end card text while the ending plays, until the menu is back
  const watchEnding = async (page) => {
    let text = "";
    const t0 = Date.now();
    while (Date.now() - t0 < 120000) {
      const r = await page.evaluate(() => ({ m: window.__platy.state().mode, t: (document.getElementById("cine") || {}).textContent || "" })).catch(() => ({ m: "?", t: "" }));
      if (r.t && r.t.trim()) text = text.indexOf(r.t.trim()) >= 0 ? text : text + " | " + r.t.trim();
      if (r.m === "menu") break;
      await sleep(150);
    }
    await inMenu(page);
    return text;
  };
  const circles = (page) => page.evaluate(() => Array.from(document.querySelectorAll("#levels .lvl")).map((b) => {
    const r = b.getBoundingClientRect();
    return { n: +b.dataset.n, l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, locked: b.classList.contains("locked"), cls: b.className, aria: b.getAttribute("aria-label") };
  }));

  try {
    // =========================================================================================== MENU (A2)
    if (run("menu")) {
      log("MENU: 17 circles, colours, 5 viewports, tabs");
      const d = await device("menu");
      const p = d.page;
      await p.evaluate(() => window.__platy.unlockAll());
      await sleep(400);
      const c = await circles(p);
      check(c.length === 17 && c.every((x, i) => x.n === i + 1), "17 circles in order 1..17");
      const glow = await p.evaluate(() => [14, 15, 16, 17].map((n) => getComputedStyle(document.getElementById("lvl" + n)).getPropertyValue("--glow").trim()));
      check(/255, ?143, ?177/.test(glow[0]) && /24, ?200, ?216/.test(glow[1]) && /127, ?143, ?58/.test(glow[2]) && /220, ?220, ?240/.test(glow[3]), "14 dawn pink, 15 cyan, 16 camo, 17 mirror (" + glow.join(" / ") + ")");
      const fxOk = await p.evaluate(() => [14, 15, 16, 17].every((n) => !!document.querySelector("#lvl" + n + " .fx")) && !!document.querySelector("#lvl16 .hat") && !!document.querySelector("#lvl17 .star"));
      check(fxOk, "14-17 carry their flourish layer; 16 a hat badge, 17 a star badge (hidden until earned)");
      const order = await p.evaluate(() => Array.from(document.querySelectorAll("#levels button")).map((b) => +b.dataset.n).join(","));
      check(order === Array.from({ length: 17 }, (_, i) => i + 1).join(","), "keyboard focus order 1 -> 17");
      const layout = async (w, h, want) => {
        await p.setViewport({ width: w, height: h });
        await sleep(450);
        const r = await p.evaluate(() => {
          const rs = Array.from(document.querySelectorAll("#levels .lvl")).map((x) => x.getBoundingClientRect());
          const rows = []; for (const x of rs) { const y = Math.round(x.top); let q = rows.find((v) => Math.abs(v.y - y) < 8); if (!q) rows.push(q = { y, n: 0 }); q.n++; }
          const hit = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
          const bad = [];
          const btns = ["nameBtn", "trophyBtn"].map((id) => document.getElementById(id)).concat(Array.from(document.querySelectorAll("#saveRow .mbtn")));
          for (const el of btns) { if (!el) continue; const r = el.getBoundingClientRect(); if (r.width === 0) continue; for (let i = 0; i < rs.length; i++) if (hit(r, rs[i])) bad.push((el.id || el.textContent.trim().slice(0, 10)) + " on circle " + (i + 1)); }
          for (let i = 0; i < rs.length; i++) { const x = rs[i]; if (x.left < 0 || x.top < 0 || x.right > innerWidth || x.bottom > innerHeight) bad.push("circle " + (i + 1) + " off screen"); }
          for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) if (hit(rs[i], rs[j])) bad.push("circles " + (i + 1) + "/" + (j + 1) + " overlap");
          if (document.documentElement.scrollWidth > innerWidth + 1) bad.push("horizontal scroll");
          return { rows: rows.map((v) => v.n).join("+"), wmin: Math.min(...rs.map((x) => x.width)), bad };
        });
        check(r.rows === want && r.bad.length === 0, w + "x" + h + ": rows " + r.rows + " (want " + want + "), circles " + r.wmin.toFixed(0) + " px" + (r.bad.length ? " " + JSON.stringify(r.bad) : ", clear of every button"));
        await shot(p, "menu-" + w + "x" + h);
      };
      await layout(1280, 720, "17");
      await layout(1024, 768, "9+8");
      await layout(812, 375, "9+8");
      await layout(390, 844, "5+4+4+4");
      await layout(360, 640, "5+4+4+4");
      await layout(1920, 1080, "17");
      await p.setViewport({ width: 1280, height: 720 });
      await sleep(300);
      // board tabs 1-17
      await p.click("#trophyBtn"); await sleep(400);
      const tabs = await p.$$eval("#boards .btabs:not(.mgtabs) .btab", (t) => t.map((x) => x.textContent)); // (the level row; MINIGAMES.md adds an M1-M10 row below)
      check(tabs.length === 18 && tabs[16] === "17" && /17.5/.test(tabs[17]), "board tabs 1..17 + 17.5 (" + tabs.join(" ") + ")");
      await p.evaluate(() => document.querySelectorAll("#boards .btabs:not(.mgtabs) .btab")[15].click()); await sleep(200);
      for (let i = 0; i < 2; i++) { await p.keyboard.press("ArrowRight"); await sleep(80); } // (one more walks on into the minigame row)
      const cur = await p.$eval("#boards .btab.on", (e) => e.textContent);
      check(/17.5/.test(cur), "arrow keys reach the last level tab, 17.5 (" + cur + ")");
      const vis = await p.evaluate(() => { const t = document.querySelector("#boards .btab.on").getBoundingClientRect(), r = document.querySelector("#boards .btabs").getBoundingClientRect(); return t.left >= r.left - 1 && t.right <= r.right + 1; });
      check(vis, "the selected tab is scrolled into view");
      await shot(p, "boards-17");
      await p.keyboard.press("Escape"); await sleep(200);
      await d.ctx.close();
    }

    // =========================================================================================== MIGRATION (A1)
    if (run("migrate")) {
      log("MIGRATE: a 13-level v1 save and a save-fix v2 save load unchanged");
      const v1 = { unlocked: 14, beaten: Array(13).fill(true), best: [50000, 60000, 61000, 0, 92000, 130000, 190000, 160000, 210000, 250000, 310000, 370000, 430000], l4wins: 2 };
      const d1 = await device("mig1", { seed: { "platypus.progress.v1": JSON.stringify(v1), "platypus.name.v1": JSON.stringify("Old Timer") } });
      const s1 = await st(d1.page);
      check(s1.progress.unlocked === 14 && s1.progress.beaten.length === 17 && s1.progress.beaten.slice(0, 13).every(Boolean) && !s1.progress.beaten.slice(13).some(Boolean),
        "v1 (13 levels): 1-13 beaten, 14 open, 14-17 not beaten (" + s1.progress.unlocked + ")");
      const b13 = await d1.page.evaluate(() => [window.__platy.progress.best(13), window.__platy.progress.best(14), window.__platy.progress.endings(16).length]);
      check(b13[0] === 430000 && b13[1] === 0 && b13[2] === 0, "bests kept, missing ones 0, no endings (" + b13.join(",") + ")");
      const c1 = await circles(d1.page);
      check(!c1[13].locked && c1.slice(14).every((x) => x.locked), "circle 14 open, 15-17 padlocked");
      await d1.ctx.close();
      const doc = { v: 2, ep: 0, rev: 5, t: Date.now() - 1000, sec: "", sp: 0, secT: 0, name: "Saved Fix", nameT: Date.now() - 1000, tok: "", rid: "", rname: "", o: "", pcl: "", os: [],
        p: { un: 16, bt: "111111111111111", best: [], l4w: 1, l4hw: 0, l4c: 0, l4hc: 0 }, fl: { "16.end_secret": 1 }, cur: null, curT: 0 };
      const env = JSON.stringify({ v: 2, sum: ("0000000" + fnv1a(JSON.stringify(doc)).toString(16)).slice(-8), d: doc });
      const d2 = await device("mig2", { seed: { "platypus.save.v2": env } });
      const s2 = await d2.page.evaluate(() => { const P = window.__platy.progress; return { un: P.unlocked, b15: P.isBeaten(15), b16: P.isBeaten(16), sec: P.hasEnding(16, "secret"), e: P.endings(16) }; });
      check(s2.un === 16 && s2.b15 && !s2.b16 && s2.sec && s2.e.join() === "secret", "save-fix v2: 16 open, 15 beaten, the secret ending flag read back " + JSON.stringify(s2));
      await sleep(1300);
      const hat = await d2.page.evaluate(() => { const b = document.getElementById("lvl16"); return { on: b.classList.contains("hatOn"), op: getComputedStyle(b.querySelector(".hat")).opacity, aria: b.getAttribute("aria-label") }; });
      check(hat.on && +hat.op > 0.9 && hat.aria === "Level 16, secret ending found, Level 17.5 award earned", "the hat badge shows on circle 16 " + JSON.stringify(hat));
      await d2.ctx.close();
    }

    // =========================================================================================== GATE (A1)
    if (run("gate")) {
      // (LIVE_RELEASED is now 17: every level is out on platyfy.com; the gate that still holds things back there is
      //  MG_LIVE_RELEASED = 0 for the minigames. This part used to expect 14-17 padlocked, from when it was 13.)
      log("GATE: on platyfy.com all 17 levels are released; MG_LIVE_RELEASED keeps the minigames locked");
      const d = await device("gate", { url: "http://xplatyfy.com:" + PORT + "/platypus/" });
      const host = await d.page.evaluate(() => location.hostname);
      await d.page.evaluate(() => { window.__platy.progress.unlock(17); window.__platy.progress.setEnding(17, "lost1"); });
      await d.page.evaluate(() => window.__platy.ui.showMenu(window.__platy.progress));
      await sleep(300);
      const c = await circles(d.page);
      check(host === "xplatyfy.com" && c.length === 17 && c.every((x) => !x.locked), "host " + host + ": all 17 levels open (unlocked = " + (await st(d.page)).progress.unlocked + ")");
      const mg = await d.page.evaluate(() => window.__platy.mg.state());
      check(mg.released.every((x) => x) && mg.unlocked[0] && !mg.unlocked[1], "host " + host + ": all 10 minigames released, M1 open with the lost1 ending, M2 locked (" + JSON.stringify(mg) + ")");
      const sec = await d.page.evaluate(() => { const e = document.getElementById("mg1"); return { shown: !!(e && e.offsetParent), hint: !!(document.getElementById("mgHint") || {}).offsetParent }; });
      check(sec.shown, "host " + host + ": the MINIGAMES section shows there (" + JSON.stringify(sec) + ")");
      await shot(d.page, "gate");
      await d.ctx.close();
    }

    // =========================================================================================== CHAIN + ENDINGS (A1, A3, A4, A8, A10)
    let dev = null;
    if (run("chain") || run("endings") || run("resume") || run("physics") || run("sound")) dev = await device("main");
    const p = dev && dev.page;
    if (run("chain")) {
      log("CHAIN: 13 -> 14 -> 15 -> 16 through win() (level 13 still loads)");
      await p.evaluate(() => window.__platy.progress.unlock(13));
      await p.evaluate(() => window.__platy.ui.showMenu(window.__platy.progress));
      const ok13 = await startAndPlay(p, 13);
      check(ok13, "level 13 loads and runs (its three factories are now exports)");
      await sleep(1500);
      await p.evaluate(() => window.__platy.win());
      await watchEnding(p);
      for (const n of [14, 15, 16]) {
        const s0 = await st(p);
        const cls = (await waitFor(p, (k) => { const c = document.getElementById("lvl" + k).className; return /unlocking/.test(c) && c; }, 3000, "unlock " + n, n)) || "";
        check(s0.progress.unlocked >= n && /unlocking/.test(cls), "level " + n + " unlocked with its animation (" + cls + ")");
        if (n === 14) await shot(p, "unlock14");
        await sleep(1900);
        const ok = await startAndPlay(p, n);
        const title = await p.evaluate(() => (window.__platy.state().step, document.getElementById("cine").textContent));
        check(ok, "level " + n + " stub plays");
        await p.evaluate(() => window.__platy.win());
        const txt = await watchEnding(p);
        const want = { 14: "THE FAR LANDS PORTAL OPENED… BY ITSELF.", 15: "YOU CAME BACK FROM THE FAR LANDS.", 16: "PIP SLEPT ALL NIGHT." }[n];
        check(txt.indexOf(want) >= 0 && txt.indexOf("LEVEL " + n + " COMPLETE") >= 0, "end card of " + n + ": " + txt.slice(0, 120));
        void title;
      }
      const s1 = await st(p);
      check(s1.progress.unlocked === 17 && s1.progress.beaten[15], "16 without an ending = the old behaviour: beaten, 17 unlocked");
    }
    if (run("endings")) {
      log("ENDINGS: the 16 and 17 stubs with ctx.setEnding");
      await p.evaluate(() => { window.__platy.resetProgress(); window.__platy.progress.unlock(16); window.__platy.ui.showMenu(window.__platy.progress); });
      await sleep(300);
      // 16 secret
      check(await startAndPlay(p, 16), "16 plays");
      const okSet = await p.evaluate(() => window.__platy.setEnding("secret", { beat: false, unlock: false }));
      const pend = (await st(p)).ending;
      check(okSet && pend && pend.name === "secret" && !pend.beat && !pend.unlock && pend.board, "state().ending = the pending secret " + JSON.stringify(pend));
      await p.evaluate(() => window.__platy.win());
      let txt = await watchEnding(p);
      check(txt.indexOf("THE WIZARD WAS THE BABY ALL ALONG.") >= 0 && txt.indexOf("SECRET ENDING") >= 0, "secret end card: " + txt.slice(0, 100));
      let s = await st(p);
      check(!s.progress.beaten[15] && s.progress.unlocked === 16 && s.progress.endings[16].join() === "secret" && s.ending === null, "secret: not beaten, 17 still locked, ending recorded, pending cleared " + JSON.stringify(s.progress.endings));
      await sleep(400);
      const pre = await p.evaluate(() => document.getElementById("lvl16").classList.contains("hatOn"));
      await sleep(1400);
      const hat = await p.evaluate(() => ({ on: document.getElementById("lvl16").classList.contains("hatOn"), aria: document.getElementById("lvl16").getAttribute("aria-label"), card: document.getElementById("runCard").textContent, l17: document.getElementById("lvl17").classList.contains("locked") }));
      check(!pre && hat.on && hat.aria === "Level 16, secret ending found, Level 17.5 award earned", "the hat badge pops in after the menu shows " + JSON.stringify({ pre, on: hat.on }));
      check(/Secret ending found!/.test(hat.card) && hat.l17, "run card reads 'Secret ending found!', circle 17 stays locked (" + hat.card.slice(0, 60) + ")");
      await shot(p, "secret-menu");
      // 16 normal (the real level: the normal ending through ctx.setEnding + the level's own win())
      check(await startAndPlay(p, 16), "16 plays again");
      await p.evaluate(() => { window.__platy.ctx.setEnding("normal"); window.__platy.level().win(); });
      txt = await watchEnding(p);
      s = await st(p);
      const cls17 = (await waitFor(p, () => { const c = document.getElementById("lvl17").className; return /unlocking/.test(c) && c; }, 3000, "unlock 17")) || "";
      check(s.progress.beaten[15] && s.progress.unlocked === 17 && /unlocking/.test(cls17) && s.progress.endings[16].join() === "normal,secret", "normal: beaten, 17 unlocks with its animation, both endings kept " + JSON.stringify(s.progress.endings[16]));
      check(txt.indexOf("PIP SLEPT ALL NIGHT.") >= 0, "normal end card");
      await sleep(1500);
      // 17 with a mocked online: lost1 is never submitted, won1 is
      await p.evaluate(() => {
        const o = window.__platy.online; window.__subs = [];
        Object.defineProperty(o, "enabled", { get: () => true, configurable: true });
        Object.defineProperty(o, "claimed", { get: () => true, configurable: true });
        o.startRun = () => Promise.resolve({ ok: true }); o.hasRun = () => true;
        o.submitTime = (level, ms, board) => { window.__subs.push(board || level); return Promise.resolve({ ok: true, rank: 3 }); };
      });
      check(await startAndPlay(p, 17), "17 plays");
      await p.evaluate(() => { window.__platy.ctx.setEnding("lost1"); window.__platy.level().win(); }); // not the debug win: a real run
      txt = await watchEnding(p);
      s = await st(p);
      let subs = await p.evaluate(() => window.__subs.slice());
      check(txt.indexOf("THE END") >= 0 && !/COMPLETE/.test(txt), "17 end card is just THE END (" + txt.slice(0, 60) + ")");
      check(s.progress.beaten[16] && s.progress.endings[17].join() === "lost1" && subs.join() === "" && s.run.result && s.run.result.noBoard, "lost1: 17 beaten, kept off the boards " + JSON.stringify({ subs, r: s.run.result }));
      await sleep(1200);
      let card = await p.evaluate(() => ({ t: document.getElementById("runCard").textContent, star: document.getElementById("lvl17").classList.contains("starOn") }));
      check(/THE END/.test(card.t) && !card.star, "run card reads THE END over the time; no star yet (" + card.t.slice(0, 50) + ")");
      await shot(p, "lost1-menu");
      check(await startAndPlay(p, 17), "17 plays again");
      // the real level 17: won1 is the ending of a lost fight 2 (a real run: not the debug win, so it is submitted)
      await p.evaluate(() => { window.__platy.ctx.setEnding("won1"); window.__platy.level().win(); });
      await watchEnding(p);
      await sleep(400);
      subs = await p.evaluate(() => window.__subs.slice());
      s = await st(p);
      await sleep(1300);
      card = await p.evaluate(() => ({ star: document.getElementById("lvl17").classList.contains("starOn"), aria: document.getElementById("lvl17").getAttribute("aria-label") }));
      check(subs.join() === "18" && s.progress.endings[17].join() === "lost1,won1" && card.star && card.aria === "Level 17, beat yourself the secret way", "won1: submitted to the Level 17 board (18), the star " + JSON.stringify({ subs, card }));
      await shot(p, "won1-menu");
      await p.evaluate(() => window.__platy.ui.showRunCard(false));
      // a skipped end (the level 7 lesson): hold Enter through 17's end card
      check(await startAndPlay(p, 17), "17 plays (skip test)");
      await p.evaluate(() => { window.__platy.ctx.setEnding("won1"); window.__platy.level().win(); });
      await p.keyboard.down("Enter"); await sleep(2500); await p.keyboard.up("Enter");
      await watchEnding(p);
      s = await st(p);
      check(s.mode === "menu" && s.progress.beaten[16], "holding Enter through the end: back on the menu, alive, saved");
    }

    // =========================================================================================== RESUME (A5)
    if (run("resume")) {
      log("RESUME: ctx.saveSpot, reload, CONTINUE");
      await p.evaluate(() => { window.__platy.progress.unlock(14); window.__platy.ui.showMenu(window.__platy.progress); });
      check(await startAndPlay(p, 14), "14 plays");
      const ok = await p.evaluate(() => window.__platy.ctx.saveSpot("boats"));
      await sleep(2500); // the engine's own once-a-second guess must not overwrite it
      const cur = (await st(p)).progress.current;
      check(ok && cur && cur.lv === 14 && cur.at === "boats", "spot saved and kept " + JSON.stringify(cur));
      await p.reload({ waitUntil: "load" });
      await ready(p);
      await sleep(400);
      const chip = await p.evaluate(() => document.getElementById("lvl14").classList.contains("resume"));
      check(chip, "after the reload circle 14 wears the continue chip");
      await shot(p, "resume-chip");
      await p.click("#lvl14"); await sleep(400);
      const pick = await p.evaluate(() => window.__platy.sui.resumeOpen);
      check(pick, "the circle asks CONTINUE / START OVER");
      await p.keyboard.press("Digit1");
      const back = await waitFor(p, () => { const s = window.__platy.state(); return s.mode === "level" && s.levelN === 14 && s.step === "boats" && s.run.assisted; }, 30000, "resumed at the spot");
      check(!!back, "CONTINUE reaches the spot; the run is assisted (not on the board)");
      await p.evaluate(() => window.__platy.quit());
      await inMenu(p);
    }

    // =========================================================================================== PHYSICS (A6)
    if (run("physics")) {
      log("PHYSICS: fallOff, coyote, killY, jumpV, kDampAir, carryAt");
      await p.evaluate(() => { window.__platy.progress.unlock(14); window.__platy.ui.showMenu(window.__platy.progress); });
      check(await startAndPlay(p, 14), "14 plays (a stub world is swapped in)");
      // the real level 14 opens on cutscenes (input is off while one plays): skip them all, then take control
      const free = await waitFor(p, () => { const P = window.__platy; if (P.cinema.playing) { P.cinema.skip(); return false; } return P.player.enabled; }, 30000, "14 out of its cutscenes");
      check(!!free, "14: out of its opening cutscenes with the player in control");
      const defs = await p.evaluate(() => { const P = window.__platy.player; return [P.jumpV, P.gravity, P.kDampAir]; });
      check(defs.join() === "6,17,7", "defaults jumpV 6, gravity 17, kDampAir 7");
      await p.evaluate(() => {
        const P = window.__platy, T = P.ctx.THREE;
        window.__falls = 0;
        // z < 5: floor 0; 5..20: a 1 m step down; beyond: the void
        window.__w = { name: "e4stub", group: new T.Group(), heightAt: (x, z) => (z < 5 ? 0 : z < 20 ? -1 : -100), fallOff: true, killY: -5, onFall() { window.__falls++; } };
        P.ctx.setWorld(window.__w);
        // record one sample per frame for n frames
        window.__rec = (n, each) => new Promise((res) => { const out = []; const f = () => { const pl = P.player; if (each) each(pl, out.length); out.push({ t: P.ctx.time.now, y: pl.y, vy: pl.vy, g: pl.grounded, kx: pl.kx, x: pl.x }); if (out.length >= n) res(out); else requestAnimationFrame(f); }; requestAnimationFrame(f); });
        window.__space = () => { const c = document.getElementById("scene"); c.dispatchEvent(new KeyboardEvent("keydown", { code: "Space", key: " ", bubbles: true })); setTimeout(() => c.dispatchEvent(new KeyboardEvent("keyup", { code: "Space", key: " ", bubbles: true })), 60); };
      });
      // walk off the 1 m step: it falls through the air (no snap)
      let r = await p.evaluate(async () => { const P = window.__platy; P.player.teleport(0, 4.7, 0); P.player.kz = 6; return window.__rec(50); });
      const mid = r.filter((q) => !q.g && q.y < -0.05 && q.y > -0.95).length, end = r[r.length - 1];
      check(mid >= 2 && end.g && Math.abs(end.y + 1) < 0.02, "a 1 m ledge: " + mid + " frames in the air, lands at " + end.y.toFixed(2));
      // coyote: Space just after leaving the edge still jumps
      r = await p.evaluate(async () => { const P = window.__platy; P.player.teleport(0, 4.7, 0); P.player.kz = 6; let sent = false; return window.__rec(30, (pl) => { if (!sent && !pl.grounded) { sent = true; window.__space(); } }); });
      check(r.some((q) => q.vy > 3), "coyote jump off the edge (max vy " + Math.max(...r.map((q) => q.vy)).toFixed(2) + ")");
      // killY fires onFall once, re-armed by teleport
      await p.evaluate(async () => { const P = window.__platy; P.player.teleport(0, 30, 0); await window.__rec(150); });
      const f1 = await p.evaluate(() => window.__falls);
      await p.evaluate(async () => { const P = window.__platy; P.player.teleport(0, 30, 0); await window.__rec(90); });
      const f2 = await p.evaluate(() => window.__falls);
      check(f1 === 1 && f2 === 2, "killY: onFall once per fall (" + f1 + ", then " + f2 + " after a teleport)");
      // jumpV = 7 reaches 1.44 m
      r = await p.evaluate(async () => { const P = window.__platy; P.player.teleport(0, 0, 0); P.player.jumpV = 7; await window.__rec(5); window.__space(); return window.__rec(70); });
      const top = Math.max(...r.map((q) => q.y));
      check(Math.abs(top - 1.44) < 0.07, "jumpV 7 peaks at " + top.toFixed(3) + " m (want 1.44)");
      // kDampAir = 1 keeps ~80 % of kx after 0.2 s in the air
      r = await p.evaluate(async () => { const P = window.__platy; P.player.jumpV = 6; P.player.kDampAir = 1; P.player.teleport(0, 0, 0); await window.__rec(5); window.__space(); let set = false; return window.__rec(30, (pl) => { if (!set && !pl.grounded) { set = true; pl.kx = 1; } }); });
      const i0 = r.findIndex((q) => !q.g && Math.abs(q.kx) > 0.5);
      const i1 = r.findIndex((q, i) => i > i0 && q.t - r[i0].t >= 0.2);
      const keep = i0 >= 0 && i1 > 0 ? r[i1].kx / r[i0].kx : 0, want = i1 > 0 ? Math.exp(-(r[i1].t - r[i0].t)) : 1;
      check(keep > 0.75 && Math.abs(keep - want) < 0.03, "kDampAir 1: kx keeps " + (keep * 100).toFixed(0) + "% after " + (i1 > 0 ? (r[i1].t - r[i0].t).toFixed(2) : "?") + " s");
      // carryAt moves a grounded player
      r = await p.evaluate(async () => { const P = window.__platy; P.player.kDampAir = 7; P.player.teleport(0, 0, 0); window.__w.carryAt = (x, z, out) => { out.dx = 0.01; return true; }; const o = await window.__rec(30); delete window.__w.carryAt; return o; });
      check(r[r.length - 1].x - r[0].x > 0.2, "carryAt carries the player (" + (r[r.length - 1].x - r[0].x).toFixed(2) + " m in 30 frames)");
      await p.evaluate(() => window.__platy.quit());
      await inMenu(p);
      const back = await p.evaluate(() => { const P = window.__platy.player; return [P.jumpV, P.gravity, P.kDampAir].join(); });
      check(back === "6,17,7", "leaving the level resets the opt-ins (" + back + ")");
    }

    // =========================================================================================== SOUND (A7)
    if (run("sound")) {
      log("SOUND: sfxBus and music.define");
      await p.mouse.click(640, 690); // a gesture (the tip line, not a circle)
      await sleep(300);
      const r = await p.evaluate(async () => {
        const P = window.__platy;
        P.audio.resume(); await new Promise((res) => setTimeout(res, 300));
        const bus = P.audio.sfxBus();
        let beep = false;
        if (bus) { const o = bus.ctx.createOscillator(), g = bus.ctx.createGain(); g.gain.value = 0.01; o.connect(g); g.connect(bus.input); o.start(); o.stop(bus.ctx.currentTime + 0.05); o.onended = () => { o.disconnect(); g.disconnect(); }; beep = true; }
        const def = { layers: 2, swing: 0, calm: true, bpm: 90, forms: [{ root: 60, scale: "major", bars: 4, prog: "1 | 4 | 5 | 1",
          tracks: [{ type: "pad", inst: "pad", L: 0, g: 0.06, o: 0, fat: 1, atk: 0.5, rel: 0.4, lp: 1000, verb: 0.5, vel: 0.7 }, { type: "mel", inst: "box", L: 1, g: 0.1, o: 1, dec: 0.4, lines: "1 3 5 3 | 4 . 6 . | 5 . 7 . | 1' . . ." }] }] };
        const a = P.music.define("e4test", def), b = P.music.define("e4test", def), c = P.music.define("boss", def);
        P.music.play("e4test");
        await new Promise((res) => setTimeout(res, 2500));
        P.music.setIntensity(0.8);
        const s = P.music.state;
        P.music.stop(0.3);
        return { bus: !!bus && !!bus.input && !!bus.verb, keys: bus ? Object.keys(bus).join(",") : "", beep, a, b, c, s, inStates: "e4test" in P.music.STATES };
      });
      check(r.bus && r.beep, "sfxBus() after a gesture: " + r.keys);
      check(r.a === true && r.b === false && r.c === false && r.inStates, "music.define adds a state once; a second define and a built-in name are ignored");
      check(r.s === "e4test", "music.play plays the defined state (" + r.s + ")");
    }
    if (dev) await dev.ctx.close();
  } catch (e) {
    fails.push("CRASH " + (e.stack || e));
    log("CRASH", e.stack || e);
  }
  clearTimeout(wd);
  for (const e of errors) log("  ERR " + e);
  if (errors.length) fails.push(errors.length + " page error(s)");
  await browser.close();
  srv.close();
  log(fails.length ? "FAILED (" + fails.length + "):\n  " + fails.join("\n  ") : "ENGINE4 ALL OK (" + shotN + " shots)");
  process.exit(fails.length ? 1 : 0);
})();
