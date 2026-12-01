// playtest-save.cjs - the save system and the Level 7 skip bug (STORY4.md "Bug reported by the owner"), end to end.
//   node tools/playtest-save.cjs            every scenario
//   node tools/playtest-save.cjs --only=l7  one scenario (l7, crash, wipe, code, carry, tabs, idbslow, restoretab,
//                                           namehang, renamelost, hijack, follow, seventeen, legacy, quota, corrupt, offline)
// Each "device" is its own browser context (its own storage). relay.platyfy.com is FAKED in this process (request
// interception: /api/platypus/* answers 404 like the live worker, /api/games is a tiny in-memory record store), so the
// platyfy-online.js fallback (names) and the cloud save backup really run, and nothing touches the real relay.
// Screenshots: tools/shots/save-*.png
const http = require("http"), fs = require("fs"), path = require("path");
const puppeteer = require(path.join(__dirname, "..", "..", "node_modules", "puppeteer"));
const SITE = path.join(__dirname, "..", "..");   // the repo root, laid out like platyfy.com
const SHOTS = path.join(__dirname, "shots");
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".json": "application/json" };
const ONLY = (process.argv.find((a) => a.startsWith("--only=")) || "").split("=")[1] || "";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const T0 = Date.now();
const log = (...a) => console.log("[" + ((Date.now() - T0) / 1000).toFixed(0).padStart(3) + "s]", ...a);
const fails = []; const check = (ok, what) => { log((ok ? "  ok   " : "  FAIL ") + what); if (!ok) fails.push(what); };
const run = (name) => !ONLY || ONLY.split(",").includes(name);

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

// ---- the fake relay (the published-games API the platyfy-online.js fallback uses)
const recs = new Map(); let nextId = 1;
const relayStats = { puts: 0, gets: 0, beacons: 0 };
const relayHits = { n: 0 };
const relayHang = { on: false }; // true: the relay never answers (requests stay pending)
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET,POST,DELETE,OPTIONS", "Access-Control-Allow-Headers": "content-type" };
function relay(req, offline) {
  if (offline) return req.abort("internetdisconnected");
  if (relayHang.on) return; // never answered
  const u = new URL(req.url()), m = req.method();
  const json = (status, o) => req.respond({ status, headers: CORS, contentType: "application/json", body: JSON.stringify(o) });
  if (m === "OPTIONS") return req.respond({ status: 204, headers: CORS, body: "" });
  if (u.pathname.startsWith("/api/platypus/")) return json(404, { error: "No such endpoint" });
  if (u.pathname === "/api/games" && m === "GET") {
    const q = u.searchParams.get("q") || "";
    const games = [...recs.values()].filter((g) => g.name.includes(q)).map((g) => ({ id: g.id, name: g.name, authorId: "1d7249", visibility: "private", published: g.published, updated: g.updated }));
    return json(200, { games: games.slice(0, +(u.searchParams.get("limit") || 100)), total: games.length });
  }
  const mm = /^\/api\/games\/([^/]+)$/.exec(u.pathname);
  if (mm && m === "GET") { relayStats.gets++; const g = recs.get(mm[1]); return g ? json(200, { game: { ...g, authorId: "1d7249" } }) : json(404, { error: "nf" }); }
  if (mm && m === "DELETE") { recs.delete(mm[1]); return json(200, { ok: true }); }
  if (u.pathname === "/api/games" && m === "POST") {
    let b = null; try { b = JSON.parse(req.postData() || "null"); } catch (e) { b = null; }
    if (!b || !b.name || typeof b.code !== "string") return json(400, { error: "bad" });
    if ((req.headers()["content-type"] || "").startsWith("text/plain")) relayStats.beacons++;
    relayStats.puts++;
    const now = Date.now() + (nextId++);
    if (b.gameId && recs.has(b.gameId)) { const g = recs.get(b.gameId); g.code = b.code; g.updated = now; return json(200, { id: g.id }); }
    const id = "g" + nextId++;
    recs.set(id, { id, name: b.name, code: b.code, published: now, updated: now });
    return json(200, { id });
  }
  return json(404, { error: "nf" });
}

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  for (const f of fs.readdirSync(SHOTS)) if (f.startsWith("save-")) fs.unlinkSync(path.join(SHOTS, f));
  const srv = await serve();
  const ORIGIN = "http://127.0.0.1:" + srv.address().port, URL0 = ORIGIN + "/platypus/";
  const browser = await puppeteer.launch({ headless: true, args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required", "--mute-audio"], defaultViewport: { width: 1280, height: 720 } });
  const wd = setTimeout(async () => { log("WATCHDOG"); try { await browser.close(); } catch (_) {} process.exit(2); }, 600000);
  const errors = [];
  let shotN = 0;
  const shot = async (page, name) => { try { await page.screenshot({ path: path.join(SHOTS, "save-" + String(++shotN).padStart(2, "0") + "-" + name + ".png") }); } catch (e) { /* closed */ } };

  // a "device": its own storage. o: { cloud (default true), offline, quota, hash }
  async function device(tag) {
    const ctx = browser.createBrowserContext ? await browser.createBrowserContext() : await browser.createIncognitoBrowserContext();
    return { ctx, tag };
  }
  async function open(dev, o) {
    o = o || {};
    const page = await dev.ctx.newPage();
    await page.evaluateOnNewDocument((cloud, quota, idbDelay) => {
      if (cloud) window.__PLATY_SAVE_CLOUD = true;
      if (idbDelay) {
        // the save's IndexedDB answers late (idbDelay ms) or never (-1)
        const open0 = IDBFactory.prototype.open;
        IDBFactory.prototype.open = function (name, v) {
          if (name !== "platypus-save") return open0.apply(this, arguments);
          const me = this, fake = { result: null };
          if (idbDelay > 0) setTimeout(() => {
            const r = open0.call(me, name, v);
            r.onupgradeneeded = () => { fake.result = r.result; if (fake.onupgradeneeded) fake.onupgradeneeded(); };
            r.onsuccess = () => { fake.result = r.result; if (fake.onsuccess) fake.onsuccess(); };
            r.onerror = () => { if (fake.onerror) fake.onerror(); };
          }, idbDelay);
          return fake;
        };
      }
      if (quota) {
        const set0 = Storage.prototype.setItem;
        Storage.prototype.setItem = function (k, v) { if (window.__quota !== false) throw new DOMException("The quota has been exceeded.", "QuotaExceededError"); return set0.call(this, k, v); };
      }
    }, o.cloud !== false, !!o.quota, o.idbDelay || 0);
    await page.setRequestInterception(true);
    page.on("request", (r) => {
      if (r.url().startsWith("https://relay.platyfy.com")) { relayHits.n++; relay(r, o.offline); }
      else if (o.noConfig && /\/online-config\.js$/.test(r.url().split("?")[0])) r.respond({ status: 200, contentType: "text/javascript", body: 'export const PLATY_API = ""; export const PLATY_FALLBACK = "";' });
      else r.continue();
    });
    page.on("pageerror", (e) => errors.push(dev.tag + " pageerror: " + (e.message || e)));
    page.on("error", (e) => errors.push(dev.tag + " PAGE CRASHED: " + (e.message || e)));
    page.on("framenavigated", (fr) => { if (fr === page.mainFrame() && page._loaded) log("  (" + dev.tag + " navigated to " + fr.url().slice(0, 80) + ")"); });
    page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|ERR_INTERNET_DISCONNECTED|net::/.test(m.text())) errors.push(dev.tag + " console: " + m.text()); });
    await page.goto(URL0 + (o.hash || ""), { waitUntil: "load" });
    page._loaded = true;
    if (o.noWait) return page;
    await page.waitForFunction(() => window.__platy && !document.getElementById("levelBtn").disabled, { timeout: 60000 });
    await page.evaluate(() => window.__platy.save.ready());
    await sleep(300);
    return page;
  }
  const st = (page) => page.evaluate(() => { const s = window.__platy.state(); const L = window.__platy.ctx.debug.level7; if (L && L.heli && s.levelN === 7) { const c = L.heli.craft; s.craft = { crashed: !!c.crashed }; } return s; });
  const until = async (page, fn, ms, what, arg) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await page.evaluate(fn, arg)) return true; } catch (e) { /* navigating */ } await sleep(150); } log("  (timed out: " + what + ")"); return false; };
  // leave the game first (its pagehide / hidden flush writes every copy), let that land, then clear and CHECK that
  // the cleared kinds are really empty on a same-origin page with no game on it (a late flush used to undo the clear)
  const wipe = async (page, types) => {
    const c = await page.target().createCDPSession();
    await page.goto(ORIGIN + "/platypus/no-such-page.html");
    await sleep(400);
    let left = null;
    for (let i = 0; i < 5; i++) {
      await c.send("Storage.clearDataForOrigin", { origin: ORIGIN, storageTypes: types });
      await sleep(200);
      left = await page.evaluate(async (t) => {
        const out = [];
        if (/local_storage/.test(t) && localStorage.length) out.push("ls:" + localStorage.length);
        if (/cookies/.test(t) && document.cookie) out.push("ck");
        if (/indexeddb/.test(t) && indexedDB.databases) { const d = await indexedDB.databases(); if (d.some((x) => x.name === "platypus-save")) out.push("idb"); }
        return out.join(",");
      }, types);
      if (!left) break;
    }
    if (left) log("  (wipe left " + left + ")");
    await c.detach();
  };
  const reload = async (page) => {
    await page.goto(URL0, { waitUntil: "load" });
    await page.waitForFunction(() => window.__platy && !document.getElementById("levelBtn").disabled, { timeout: 60000 });
    await page.evaluate(() => window.__platy.save.ready());
    await sleep(400);
  };
  const prog = (page) => page.evaluate(() => ({ unlocked: window.__platy.progress.unlocked, beaten: window.__platy.progress.beaten.slice(), name: window.__platy.online.name, current: window.__platy.progress.current, nameDlg: document.getElementById("nameDlg").classList.contains("on"), saveDlg: document.getElementById("saveDlg").classList.contains("on"), status: { ...window.__platy.save.status }, code: window.__platy.save.code }));
  const setName = async (page, name) => {
    await page.click("#nameBtn"); await sleep(250);
    await page.$eval("#nameIn", (e) => { e.value = ""; e.focus(); });
    await page.type("#nameIn", name, { delay: 5 });
    await page.click("#nameSave");
    await until(page, () => !document.getElementById("nameDlg").classList.contains("on"), 15000, "name saved");
  };

  try {
    // ======================================================================= A: a player with a name and progress
    const A = await device("A");
    let pa = await open(A);
    log("A: fresh device");
    const online0 = await until(pa, () => window.__platy.state().online.enabled, 15000, "online (fake relay)");
    check(online0, "A: online through the platyfy-online fallback (fake relay)");
    await setName(pa, "Save Tester");
    let p = await prog(pa);
    check(p.name === "Save Tester" && await pa.evaluate(() => window.__platy.online.claimed), "A: name claimed (" + p.name + ")");
    check(/^PLATY-[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}$/.test(p.code), "A: has a save code " + p.code);
    await pa.click("#saveBtn"); await sleep(400);
    const shownCode = await pa.$eval("#saveCode", (e) => e.textContent);
    check(shownCode === p.code, "A: the save dialog shows the code");
    await shot(pa, "dialog");
    await pa.click("#saveClose"); await sleep(200);
    await pa.evaluate(() => { for (let n = 1; n <= 6; n++) window.__platy.progress.beat(n); });
    await reload(pa);
    p = await prog(pa);
    check(p.unlocked === 7 && p.beaten.slice(0, 6).every(Boolean) && p.name === "Save Tester" && !p.nameDlg, "A: reload keeps progress + name (unlocked " + p.unlocked + ")");

    // ======================================================================= the Level 7 skip bug
    if (run("l7")) {
      log("L7: boarding cutscene skip, then the ending");
      await pa.evaluate(() => window.__platy.startLevel(7));
      await until(pa, () => { const s = window.__platy.state(); return s.mode === "level" && s.levelN === 7; }, 60000, "L7 loaded");
      await pa.evaluate(() => window.__platy.skipTo("heli"));
      await until(pa, () => { const s = window.__platy.state(); return s.step === "heli" && s.player.enabled; }, 15000, "heli step");
      await pa.evaluate(() => { const P = window.__platy.ctx.debug.level7.circus.P; window.__platy.tp(P.heliSpot.x - 1.6, P.heliSpot.z, 0); });
      await sleep(500);
      await pa.keyboard.press("KeyE");
      const boarded = await until(pa, () => window.__platy.state().cinema.playing, 5000, "boarding cutscene");
      check(boarded, "L7: the boarding cutscene plays");
      const pill = await pa.evaluate(() => { const r = document.querySelector(".cine-skip").getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width }; });
      const menuVis = await pa.evaluate(() => getComputedStyle(document.getElementById("menuBtn")).display);
      check(menuVis === "none", "L7: no '‹ levels' button under the skip pill during the cutscene (" + menuVis + ")");
      await shot(pa, "l7-boarding");
      // a child taps the pill twice (arm, skip), then keeps tapping the same corner - the pill's right end, right over
      // where '‹ levels' comes back - calmly, every 400 ms, for 6 s (well past the button's return)
      await pa.mouse.click(pill.x, pill.y); await sleep(250);
      const armed = await pa.evaluate(() => document.querySelector(".cine-skip").classList.contains("armed"));
      check(armed, "L7: one tap arms the skip ('tap again to skip')");
      await pa.mouse.click(pill.x, pill.y);
      const corner = { x: pill.x + pill.w / 2 - 14, y: pill.y };
      let left = false, sawBtn = false, sawDlg = false;
      for (let i = 0; i < 15; i++) {
        await pa.mouse.click(corner.x, corner.y); await sleep(400);
        const s = await st(pa);
        const v = await pa.evaluate(() => ({ b: getComputedStyle(document.getElementById("menuBtn")).display !== "none", d: document.getElementById("leaveDlg").classList.contains("on") }));
        sawBtn = sawBtn || v.b; sawDlg = sawDlg || v.d;
        if (s.mode !== "level") { left = true; break; }
      }
      let s = await st(pa);
      check(!left && s.mode === "level", "L7: skip + 6 s of tapping the corner never leaves the level (mode " + s.mode + ", button seen " + sawBtn + ", leave card seen " + sawDlg + ")");
      await pa.evaluate(() => { const d = document.getElementById("leaveDlg"); if (d.classList.contains("on")) document.getElementById("leaveStay").click(); });
      // the same through touch taps, right on the button (a viewport switch to a phone would reload the page)
      const mbP = await pa.evaluate(() => { const r = document.getElementById("menuBtn").getBoundingClientRect(); return r.width ? { x: r.right - 14, y: r.y + r.height / 2 } : { x: 350, y: 26 }; });
      left = false;
      for (let i = 0; i < 12; i++) { await pa.touchscreen.tap(mbP.x, mbP.y || 26); await sleep(250); if ((await st(pa)).mode !== "level") { left = true; break; } }
      check(!left, "L7: 3 s of touch taps on the '‹ levels' corner only open / close the leave card");
      await pa.evaluate(() => { const d = document.getElementById("leaveDlg"); if (d.classList.contains("on")) document.getElementById("leaveStay").click(); });
      await until(pa, () => window.__platy.state().step === "takeoff", 8000, "takeoff after skip");
      s = await st(pa);
      check(s.step === "takeoff" && !s.cinema.playing, "L7: the skip lands in the flight (step " + s.step + ")");
      await shot(pa, "l7-after-skip");
      // '‹ levels' opens a "Leave this level?" card; "Leave level" right away does nothing, "Keep playing" closes it
      await sleep(2200);
      const mb = await pa.evaluate(() => { const e = document.getElementById("menuBtn"); const r = e.getBoundingClientRect(); return { d: getComputedStyle(e).display, x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
      if (mb.d !== "none") {
        await pa.mouse.click(mb.x, mb.y); await sleep(100);
        const dlgOn = await pa.evaluate(() => document.getElementById("leaveDlg").classList.contains("on"));
        await pa.evaluate(() => document.getElementById("leaveGo").click());
        s = await st(pa);
        check(s.mode === "level" && dlgOn, "L7: one tap on '‹ levels' only asks, and a hasty 'Leave level' does nothing");
        await shot(pa, "l7-leave-card");
        await pa.click("#leaveStay"); await sleep(200);
        const off = await pa.evaluate(() => !document.getElementById("leaveDlg").classList.contains("on"));
        check(off && (await st(pa)).mode === "level", "L7: 'Keep playing' closes the card");
      } else check(false, "L7: '‹ levels' is back in the flight");
      // the ending: crash landing, then mash the corner during the ending
      await pa.evaluate(() => window.__platy.skipTo("landing"));
      await sleep(1500);
      await pa.evaluate(() => window.__platy.ctx.debug.level7.heli.craft.crash("ground"));
      await until(pa, () => window.__platy.state().step === "end" || window.__platy.state().step === "done", 6000, "ending");
      p = await prog(pa);
      check(p.beaten[6] === true && p.unlocked >= 8, "L7: beaten + Level 8 unlocked the moment the ending starts (before any card)");
      const stored = await pa.evaluate(() => JSON.parse(localStorage.getItem("platypus.progress.v1")).beaten[6]);
      check(stored === true, "L7: ... and already written to storage");
      let quit = false;
      for (let i = 0; i < 16; i++) { await pa.mouse.click(1230, 30); await pa.mouse.click(pill.x, pill.y); await sleep(150); if ((await st(pa)).mode !== "level") { quit = true; break; } }
      check(!quit, "L7: mashing the top-right corner during the ending does not quit");
      const card = await until(pa, () => document.getElementById("victory").classList.contains("on"), 10000, "complete card");
      check(card, "L7: the COMPLETE card shows");
      await shot(pa, "l7-card");
      await sleep(1700);
      await pa.click("#again");
      await until(pa, () => window.__platy.state().mode === "menu", 10000, "menu");
      p = await prog(pa);
      check(p.beaten[6] && p.unlocked >= 8, "L7: back on the main screen with Level 7 beaten, unlocked " + p.unlocked);
      await shot(pa, "l7-menu");
    }

    // ======================================================================= crash mid-level -> Continue
    if (run("crash")) {
      log("crash: kill the page in the middle of Level 7, reopen");
      await pa.evaluate(() => window.__platy.startLevel(7));
      await until(pa, () => { const s = window.__platy.state(); return s.mode === "level" && s.levelN === 7; }, 60000, "L7 loaded");
      await pa.evaluate(() => window.__platy.skipTo("lot"));
      await until(pa, () => { const c = window.__platy.progress.current; return c && c.lv === 7 && c.at === "lot"; }, 8000, "current saved");
      p = await prog(pa);
      check(p.current && p.current.at === "lot", "crash: the level in progress is saved (" + JSON.stringify(p.current) + ")");
      // a crash: nothing may be saved on the way out (the pagehide / hidden flush is switched off), the tab just dies
      // (CDP Page.crash takes the whole headless connection down with it, so it is not used)
      await pa.evaluate(() => { window.__platy.save.flush = () => {}; });
      await Promise.race([pa.close({ runBeforeUnload: false }).catch(() => {}), sleep(3000)]);
      pa = await open(A);
      p = await prog(pa);
      check(p.beaten[5] && p.name === "Save Tester" && !p.nameDlg && !p.saveDlg, "crash: progress + name intact after the crash, no name dialog");
      check(p.current && p.current.lv === 7, "crash: Level 7 waits to be continued");
      const badge = await pa.$eval("#lvl7", (e) => e.classList.contains("resume"));
      check(badge, "crash: circle 7 wears the continue badge");
      await shot(pa, "crash-menu");
      await pa.click("#lvl7");
      const picked = await until(pa, () => document.getElementById("resumePick").classList.contains("on"), 3000, "continue picker");
      check(picked, "crash: CONTINUE / START OVER appears");
      await shot(pa, "crash-pick");
      await pa.click("#resumePick .cnt");
      await until(pa, () => { const s = window.__platy.state(); return s.mode === "level" && s.levelN === 7 && s.step === "lot"; }, 60000, "resumed at lot");
      const s = await st(pa);
      check(s.step === "lot" && s.run.assisted, "crash: resumed at the saved step (" + s.step + "), not a leaderboard run");
      await pa.evaluate(() => window.__platy.quit());
      await until(pa, () => window.__platy.state().mode === "menu", 10000, "menu");
    }

    // ======================================================================= wiped storage
    if (run("wipe")) {
      log("wipe: localStorage only / localStorage + cookies (IndexedDB left) / localStorage + IndexedDB (cookie left)");
      const before = await prog(pa);
      await wipe(pa, "local_storage");
      await reload(pa);
      p = await prog(pa);
      check(p.unlocked === before.unlocked && p.beaten[5] && p.name === "Save Tester" && !p.nameDlg && !p.saveDlg, "wipe: localStorage gone -> restored (unlocked " + p.unlocked + ", " + p.name + ", from " + p.status.restoredFrom + ")");
      const note = await pa.$eval("#saveNote", (e) => e.classList.contains("on") ? e.textContent : "");
      check(/backup/.test(note), "wipe: the main screen says it came back from a backup");
      await shot(pa, "wipe-note");
      await wipe(pa, "local_storage,cookies");
      await reload(pa);
      await until(pa, () => window.__platy.progress.unlocked >= 7, 5000, "idb restore");
      p = await prog(pa);
      check(p.unlocked === before.unlocked && p.name === "Save Tester", "wipe: localStorage + cookies gone -> IndexedDB restored it (" + p.unlocked + ")");
      check(p.code.slice(0, 16) === before.code.slice(0, 16), "wipe: ... and the save code is still the photographed one (" + before.code + " -> " + p.code + ")");
      await wipe(pa, "local_storage,indexeddb");
      await reload(pa);
      p = await prog(pa);
      check(p.unlocked === before.unlocked && p.name === "Save Tester", "wipe: localStorage + IndexedDB gone -> the cookie restored it (" + p.unlocked + ")");
      const claimed = await until(pa, () => window.__platy.online.claimed, 15000, "claimed again");
      check(claimed && !(await prog(pa)).saveDlg, "wipe: the name is still this player's (claimed, never 'taken')");
    }

    // ======================================================================= everything wiped -> the save code
    const codeA = (await prog(pa)).code;
    if (run("code")) {
      log("code: a new device, nothing saved; type the code " + codeA);
      await pa.evaluate(() => window.__platy.save.syncCloud());
      check(await pa.evaluate(() => window.__platy.save.status.cloud) === "synced", "code: A is backed up in the (fake) cloud");
      check([...recs.values()].some((g) => /^pfo:s:[0-9a-f]{20}$/.test(g.name) && !/Save Tester/.test(g.code)), "code: the cloud record is named by a hash and encrypted (no name in it)");
      const B = await device("B");
      const pb = await open(B);
      p = await prog(pb);
      check(p.unlocked === 1 && !p.name, "code: B starts empty");
      await pb.click("#restoreBtn"); await sleep(300);
      await pb.type("#restoreIn", codeA.toLowerCase().replace(/-/g, " "), { delay: 3 });
      await shot(pb, "code-typed");
      const nav = pb.waitForNavigation({ waitUntil: "load", timeout: 20000 }).catch(() => null);
      await pb.click("#restoreGo");
      await until(pb, () => /back/i.test(document.getElementById("restoreHint").textContent), 15000, "restore hint");
      const hint = await pb.$eval("#restoreHint", (e) => e.textContent);
      await shot(pb, "code-restored");
      await nav;
      await pb.waitForFunction(() => window.__platy && !document.getElementById("levelBtn").disabled, { timeout: 60000 });
      await pb.evaluate(() => window.__platy.save.ready()); await sleep(500);
      p = await prog(pb);
      check(p.unlocked === (await prog(pa)).unlocked && p.name === "Save Tester", "code: B has A's progress and name (" + hint + ")");
      const cl = await until(pb, () => window.__platy.online.claimed, 15000, "B claimed");
      p = await prog(pb);
      check(cl && !p.nameDlg && !p.saveDlg, "code: the name is B's now too - no rename, no 'taken'");
      // a typo
      await pb.click("#restoreBtn"); await sleep(300);
      await pb.type("#restoreIn", codeA.slice(0, -1) + (codeA.slice(-1) === "A" ? "B" : "A"));
      await pb.click("#restoreGo"); await sleep(400);
      const bad = await pb.$eval("#restoreHint", (e) => e.className);
      check(bad === "bad", "code: a typo is refused with a friendly message");
      await pb.keyboard.press("Escape");
      // the code offline (no cloud): progress comes back from the code alone
      const C = await device("C");
      const pc = await open(C, { cloud: false, offline: true });
      const r = await pc.evaluate((c) => window.__platy.save.restore(c), codeA);
      await pc.evaluate(() => window.__platy.ui.showMenu(window.__platy.progress));
      p = await prog(pc);
      check(r.ok && r.applied === "offline" && p.unlocked >= 8, "code: offline, the code alone restores the levels (unlocked " + p.unlocked + ")");
      // the save link carries the name too, with no network - and never the relay token (nor does the cookie)
      const link = await pa.evaluate(() => window.__platy.save.longCode());
      const tokOut = await pa.evaluate(() => {
        const dec = (t) => { t = t.replace(/-/g, "+").replace(/_/g, "/"); while (t.length % 4) t += "="; return decodeURIComponent(escape(atob(t))); };
        const m = document.cookie.match(/platy_s2=([^;]*)/);
        const ck = m ? dec(decodeURIComponent(m[1])) : "";
        return { link: /"tok":"[0-9a-f]{64}"/.test(dec(window.__platy.save.longCode().split(".")[1])), cookie: /"tok":"[0-9a-f]{64}"/.test(ck), hasCookie: !!ck, hasTok: !!window.__platy.save.doc.tok };
      });
      check(!tokOut.link && !tokOut.cookie && tokOut.hasCookie, "code: the relay token is in neither the save link nor the cookie (device has one: " + tokOut.hasTok + ")");
      const D = await device("D");
      const pd = await open(D, { cloud: false, offline: true, hash: "#save=" + link });
      await until(pd, () => document.getElementById("saveDlg").classList.contains("on"), 5000, "restore prefilled");
      p = await prog(pd);
      check(p.saveDlg && p.unlocked === 1, "code: a #save= link only opens RESTORE, prefilled - nothing changes until Restore is pressed");
      const navD = pd.waitForNavigation({ waitUntil: "load", timeout: 20000 }).catch(() => null);
      await pd.click("#restoreGo");
      await navD;
      await pd.waitForFunction(() => window.__platy && !document.getElementById("levelBtn").disabled, { timeout: 60000 });
      await pd.evaluate(() => window.__platy.save.ready()); await sleep(300);
      p = await prog(pd);
      check(p.unlocked >= 8 && p.name === "Save Tester", "code: a save link brings progress and name offline");
      await pd.close(); await pc.close(); await pb.close();
    }

    // ======================================================================= #carry= from anyone else
    if (run("carry")) {
      log("carry: only the http -> https move this browser started is merged");
      const V = await device("V");
      const pv = await open(V, { cloud: false, offline: true });
      await pv.evaluate(() => { for (let n = 1; n <= 6; n++) window.__platy.progress.beat(n); });
      const crafted = await pv.evaluate(() => {
        const d = JSON.parse(JSON.stringify(window.__platy.save.doc));
        d.ep = 99; d.name = "Hacked"; d.nameT = 9e12; d.p = { un: 13, bt: "", best: [], l4w: 0, l4hw: 0, l4c: 0, l4hc: 0 };
        const j = JSON.stringify(d);
        let h = 0x811c9dc5; for (let i = 0; i < j.length; i++) { h ^= j.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
        const b = btoa(unescape(encodeURIComponent(j))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
        return "P2." + b + "." + ("0000000" + h.toString(16)).slice(-8);
      });
      for (const hash of ["#carry=" + crafted, "#carry=0123456789abcdef." + crafted]) {
        await pv.goto(ORIGIN + "/platypus/no-such-page.html"); // (a hash-only change would not reload the game)
        await pv.goto(URL0 + hash, { waitUntil: "load" });
        await pv.waitForFunction(() => window.__platy && !document.getElementById("levelBtn").disabled, { timeout: 60000 });
        await pv.evaluate(() => window.__platy.save.ready()); await sleep(300);
        p = await prog(pv);
        const h2 = await pv.evaluate(() => location.hash);
        check(p.unlocked === 7 && p.beaten[5] && p.name !== "Hacked" && !/carry/.test(h2), "carry: a crafted #carry= link is ignored (" + hash.slice(0, 24) + "...: unlocked " + p.unlocked + ", name '" + p.name + "')");
      }
      // the real move: this browser set the nonce
      const W2 = await device("W");
      const pw = await open(W2, { cloud: false, offline: true });
      const good = await pv.evaluate(() => window.__platy.save.longCode());
      await pw.setCookie({ name: "platy_carry", value: "00112233445566ff", url: ORIGIN + "/" });
      await pw.goto(ORIGIN + "/platypus/no-such-page.html");
      await pw.goto(URL0 + "#carry=00112233445566ff." + good, { waitUntil: "load" });
      await pw.waitForFunction(() => window.__platy && !document.getElementById("levelBtn").disabled, { timeout: 60000 });
      await pw.evaluate(() => window.__platy.save.ready()); await sleep(300);
      p = await prog(pw);
      const used = await pw.evaluate(() => document.cookie.includes("platy_carry"));
      check(p.unlocked === 7 && !used, "carry: the http -> https move this browser started brings the save (unlocked " + p.unlocked + "), its nonce is used up");
      await pw.close(); await pv.close();
    }

    // ======================================================================= two tabs
    if (run("tabs")) {
      log("tabs: two tabs of the same browser never erase each other");
      const T = await device("T");
      const t1 = await open(T, { cloud: false, offline: true });
      await t1.evaluate(() => window.__platy.progress.beat(1));
      const t2 = await open(T, { cloud: false, offline: true });
      await t1.bringToFront();
      await t1.evaluate(() => { for (let n = 2; n <= 6; n++) window.__platy.progress.beat(n); });
      await sleep(300);
      // the stale tab is switched to and away from (its flush), and writes something of its own
      await t2.bringToFront(); await sleep(300);
      await t2.evaluate(() => window.__platy.save.flush({ beacon: true }));
      await t1.bringToFront(); await sleep(300);
      const lsAfter = await t1.evaluate(() => JSON.parse(localStorage.getItem("platypus.progress.v1")).beaten.slice(0, 6).every(Boolean));
      check(lsAfter, "tabs: the stale tab's flush does not overwrite the newer progress");
      const t2sees = await t2.evaluate(() => window.__platy.progress.unlocked);
      check(t2sees === 7, "tabs: the other tab picks the new progress up at once (unlocked " + t2sees + ")");
      // the stale tab beats a best; the newer tab dies with no flush; the stale one is closed normally; reopen
      await t2.evaluate(() => window.__platy.progress.setBest(3, 99999));
      await t1.evaluate(() => { window.__platy.save.flush = () => {}; });
      await Promise.race([t1.close({ runBeforeUnload: false }).catch(() => {}), sleep(3000)]);
      await t2.close().catch(() => {});
      const t3 = await open(T, { cloud: false, offline: true });
      p = await prog(t3);
      const b3 = await t3.evaluate(() => window.__platy.progress.best(3));
      check(p.unlocked === 7 && p.beaten.slice(0, 6).every(Boolean) && b3 === 99999, "tabs: after both tabs close, everything from both is there (unlocked " + p.unlocked + ", best3 " + b3 + ")");
      // the platyfy-wide identity of the other games is never taken over
      await t3.evaluate(() => localStorage.setItem("platyfy.online.v1", JSON.stringify({ o: "bbbbbbbbbbbb", name: "CubeName", claimed: "CubeName" })));
      await t3.evaluate(() => window.__platy.progress.beat(7));
      const pf = await t3.evaluate(() => JSON.parse(localStorage.getItem("platyfy.online.v1")));
      check(pf.o === "bbbbbbbbbbbb" && pf.claimed === "CubeName", "tabs: a save never rewrites the other platyfy games' identity (" + JSON.stringify(pf) + ")");
      await t3.close();
    }

    // ======================================================================= IndexedDB slow / hung after a partial wipe
    if (run("idbslow")) {
      log("idbslow: the save code survives a tab closed before IndexedDB answers, and a hung IndexedDB");
      const X = await device("X");
      let px = await open(X, { cloud: false, offline: true });
      await px.evaluate(() => { window.__platy.online.setLocalName("Idb Ida"); for (let n = 1; n <= 3; n++) window.__platy.progress.beat(n); });
      const sec0 = await px.evaluate(() => window.__platy.save.doc.sec), code0 = (await prog(px)).code;
      // (a) IndexedDB answers after 1.5 s, the tab is closed after 0.4 s
      await wipe(px, "local_storage,cookies");
      await px.close();
      px = await open(X, { cloud: false, offline: true, idbDelay: 1500, noWait: true });
      await sleep(400);
      await px.close();
      px = await open(X, { cloud: false, offline: true });
      p = await prog(px);
      let sec = await px.evaluate(() => window.__platy.save.doc.sec);
      check(sec === sec0 && p.code === code0 && p.unlocked === 4 && p.name === "Idb Ida", "idbslow: closed before IndexedDB answered -> the code is still " + code0 + " (" + p.code + ", unlocked " + p.unlocked + ", " + p.name + ")");
      // (b) IndexedDB never answers: that load is provisional (no code cookie, no cloud); the next normal load is back
      await wipe(px, "local_storage,cookies");
      await px.close();
      px = await open(X, { cloud: false, offline: true, idbDelay: -1 });
      const hung = await px.evaluate(() => ({ sp: window.__platy.save.doc.sp, ck: /platy_c=/.test(document.cookie) }));
      await px.evaluate(() => window.__platy.online.setLocalName("Hung Hal"));
      await px.close();
      px = await open(X, { cloud: false, offline: true });
      p = await prog(px);
      sec = await px.evaluate(() => window.__platy.save.doc.sec);
      check(hung.sp === 1 && !hung.ck, "idbslow: a hung IndexedDB keeps the secret provisional (sp " + hung.sp + ", code cookie " + hung.ck + ")");
      check(sec === sec0 && p.code === code0 && p.unlocked === 4 && p.name === "Idb Ida", "idbslow: the next normal load has the real code, progress and name back (" + p.code + ", unlocked " + p.unlocked + ", " + p.name + ")");
      await px.close();
    }

    // ======================================================================= restoring a code while an older tab is open
    if (run("restoretab") || run("follow")) {
      const R = await device("R");
      const pr = await open(R);
      await until(pr, () => window.__platy.online.enabled, 8000, "R online");
      await pr.evaluate(() => window.__platy.online.claimName("Rest Rio"));
      await pr.evaluate(() => { for (let n = 1; n <= 5; n++) window.__platy.progress.beat(n); });
      await pr.evaluate(() => window.__platy.save.syncCloud());
      const secR = await pr.evaluate(() => window.__platy.save.doc.sec), codeR = (await prog(pr)).code;
      await pr.close();
      if (run("restoretab")) {
        log("restoretab: a code restored in one tab is kept although an older tab writes last");
        const K = await device("K");
        const k1 = await open(K);
        await until(k1, () => window.__platy.online.enabled, 8000, "k1 online");
        await k1.evaluate(() => window.__platy.online.claimName("Kid Kim"));
        await k1.evaluate(() => window.__platy.progress.beat(1));
        const k2 = await open(K);
        const r = await k1.evaluate((c) => window.__platy.save.restore(c), codeR);
        await sleep(600);
        const k2now = await k2.evaluate(() => ({ sec: window.__platy.save.doc.sec, name: window.__platy.online.name }));
        check(r.ok && r.applied === "cloud" && k2now.sec === secR && k2now.name === "Rest Rio", "restoretab: the other open tab follows the restored code and name at once (" + r.applied + ", " + k2now.name + ")");
        await k1.close();
        await k2.evaluate(() => window.__platy.progress.beat(2));
        await k2.close();
        const k3 = await open(K);
        p = await prog(k3);
        const sec3 = await k3.evaluate(() => window.__platy.save.doc.sec);
        check(sec3 === secR && p.name === "Rest Rio" && p.unlocked >= 6, "restoretab: after the old tab wrote last, the restored code is still the device's (" + p.code + " vs " + codeR + ", " + p.name + ")");
        await k3.close();
      }
      if (run("follow")) {
        log("follow: a name that comes back through the cloud is shown and claimed in the same session");
        const C2 = await device("C2");
        let pc2 = await open(C2, { cloud: false, offline: true });
        const r = await pc2.evaluate((c) => window.__platy.save.restore(c), codeR);
        check(r.ok && r.applied === "offline" && !r.name, "follow: offline restore brings levels, no name yet");
        await pc2.close();
        pc2 = await open(C2);
        const got = await until(pc2, () => window.__platy.online.name === "Rest Rio" && window.__platy.online.claimed, 15000, "name followed");
        p = await prog(pc2);
        const btn = await pc2.$eval("#nameBtn", (e) => e.textContent);
        check(got && !p.nameDlg && !/pick a name/i.test(btn), "follow: online the cloud's name is the session's name, claimed (" + p.name + ", button '" + btn.trim() + "')");
        await pc2.close();
      }
    }

    // ======================================================================= the relay hangs while a name is checked
    if (run("namehang")) {
      log("namehang: a typed name is saved before the server answers");
      const N = await device("N");
      let pn = await open(N);
      await until(pn, () => window.__platy.online.enabled, 8000, "N online");
      await pn.evaluate(() => window.__platy.progress.beat(1));
      relayHang.on = true;
      await pn.click("#nameBtn"); await sleep(250);
      await pn.$eval("#nameIn", (e) => { e.value = ""; e.focus(); });
      await pn.type("#nameIn", "Crash Cody", { delay: 5 });
      await pn.click("#nameSave");
      await sleep(1500);
      const mid = await pn.evaluate(() => ({ doc: window.__platy.save.doc.name, ls: JSON.parse(localStorage.getItem("platypus.name.v1") || "null"), v2: /Crash Cody/.test(localStorage.getItem("platypus.save.v2") || "") }));
      check(mid.doc === "Crash Cody" && mid.ls === "Crash Cody" && mid.v2, "namehang: while 'Checking...' the name is already saved (" + JSON.stringify(mid) + ")");
      await pn.evaluate(() => { window.__platy.save.flush = () => {}; });
      await Promise.race([pn.close({ runBeforeUnload: false }).catch(() => {}), sleep(3000)]);
      relayHang.on = false;
      pn = await open(N);
      const cl = await until(pn, () => window.__platy.online.claimed, 15000, "claimed after reopen");
      p = await prog(pn);
      check(p.name === "Crash Cody" && cl && p.unlocked === 2, "namehang: tab killed mid-check -> reopened with the name, then claimed (" + p.name + ", claimed " + cl + ")");
      await pn.close();
    }

    // ======================================================================= a rename to a taken name never answered
    if (run("renamelost")) {
      log("renamelost: a rename to someone else's name, killed mid-check, keeps the player's own name");
      const X = await device("X");
      const px = await open(X);
      await until(px, () => window.__platy.online.enabled, 8000, "X online");
      const xr = await px.evaluate(() => window.__platy.online.claimName("Zed Taken"));
      await px.close();
      const A2 = await device("A2");
      let pq = await open(A2);
      await until(pq, () => window.__platy.online.enabled, 8000, "A2 online");
      const ar = await pq.evaluate(() => window.__platy.online.claimName("Bob Second"));
      await pq.evaluate(() => window.__platy.progress.beat(1));
      await pq.evaluate(() => window.__platy.save.syncCloud());
      const codeQ = (await prog(pq)).code;
      relayHang.on = true;
      pq.evaluate(() => { window.__platy.online.rename("Zed Taken"); }).catch(() => {});
      await sleep(800);
      await pq.evaluate(() => { window.__platy.save.flush = () => {}; });
      await Promise.race([pq.close({ runBeforeUnload: false }).catch(() => {}), sleep(3000)]);
      relayHang.on = false;
      pq = await open(A2);
      await until(pq, () => window.__platy.online.claimed, 15000, "claimed after reopen");
      await sleep(500);
      let q = await pq.evaluate(() => ({ name: window.__platy.online.name, claimed: window.__platy.online.claimed, needs: window.__platy.online.needsName, dlg: document.getElementById("nameDlg").classList.contains("on") }));
      check(xr.ok && ar.ok && q.name === "Bob Second" && q.claimed && !q.needs && !q.dlg, "renamelost: reopened with the old claimed name, no 'taken' dialog (" + JSON.stringify(q) + ")");
      const rr = await pq.evaluate((c) => window.__platy.save.restore(c), codeQ);
      await sleep(4000);
      q = await pq.evaluate(() => ({ name: window.__platy.online.name, claimed: window.__platy.online.claimed, needs: window.__platy.online.needsName }));
      check(rr.ok && q.name === "Bob Second" && q.claimed && !q.needs, "renamelost: restoring the own code keeps the own name (" + rr.applied + ", " + JSON.stringify(q) + ")");
      await reload(pq);
      await sleep(1500);
      q = await pq.evaluate(() => ({ name: window.__platy.online.name, claimed: window.__platy.online.claimed, needs: window.__platy.online.needsName }));
      check(q.name === "Bob Second" && q.claimed && !q.needs, "renamelost: and after a reload (" + JSON.stringify(q) + ")");
      await pq.close();
    }

    // ======================================================================= a crafted save link must not take a name
    if (run("hijack")) {
      log("hijack: a crafted #save= link with someone's public id takes nothing");
      const V = await device("V");
      const pv = await open(V);
      await until(pv, () => window.__platy.online.enabled, 8000, "V online");
      const vr = await pv.evaluate(() => window.__platy.online.claimName("Victim Vee"));
      const xo = await pv.evaluate(() => window.__platy.save.doc.o);
      await pv.close();
      const Y = await device("Y");
      let py = await open(Y);
      await until(py, () => window.__platy.online.enabled, 8000, "Y online");
      for (const variant of ["os", "o"]) {
        const link = await py.evaluate(async (xo, variant) => {
          const S = await import("./src/save.js");
          const d = JSON.parse(JSON.stringify(window.__platy.save.doc));
          const evil = { ...d, name: "Victim Vee", nameT: Date.now(), sec: variant === "os" ? "0123456789" : "0123456788", os: [xo] };
          if (variant === "o") evil.o = xo;
          return S.encodeLong(evil);
        }, xo, variant);
        await py.goto(ORIGIN + "/platypus/no-such-page.html");
        await py.goto(URL0 + "#save=" + link, { waitUntil: "load" });
        await until(py, () => document.getElementById("saveDlg").classList.contains("on"), 8000, "restore prefilled");
        const nav = py.waitForNavigation({ waitUntil: "load", timeout: 20000 }).catch(() => null);
        await py.click("#restoreGo");
        await nav;
        await py.waitForFunction(() => window.__platy && !document.getElementById("levelBtn").disabled, { timeout: 60000 });
        await py.evaluate(() => window.__platy.save.ready());
        await sleep(6000);
        const y = await py.evaluate((xo) => ({ name: window.__platy.online.name, claimed: window.__platy.online.claimed, o: window.__platy.save.doc.o, os: window.__platy.save.doc.os.includes(xo), pf: (JSON.parse(localStorage.getItem("platyfy.online.v1") || "{}").o || "") === xo }), xo);
        const rec = [...recs.values()].find((g) => g.name === "pfo:n:victim vee");
        let owner = ""; try { owner = JSON.parse(rec.code).o; } catch (e) { owner = rec ? rec.code.slice(0, 40) : "none"; }
        check(vr.ok && !(y.name === "Victim Vee" && y.claimed) && y.o !== xo && !y.os && !y.pf, "hijack (" + variant + "): the link's ids are not adopted, the name is not taken (" + JSON.stringify({ ...y, o: y.o === xo }) + ")");
        check(owner === xo || (rec && rec.code.includes(xo)), "hijack (" + variant + "): the victim still owns 'Victim Vee' on the relay");
      }
      await py.close();
    }

    // ======================================================================= old saves
    // ======================================================================= 17 levels + both level-16 endings
    if (run("seventeen")) {
      log("seventeen: 16 beaten (secret + normal), 17 unlocked; reload / crash / wipe / code on a new device");
      const S = await device("S");
      let ps = await open(S);
      await setName(ps, "Seventeen Sam");
      await until(ps, () => window.__platy.online.claimed, 15000, "S claimed");
      await ps.evaluate(() => { const P = window.__platy.progress; for (let n = 1; n <= 15; n++) P.beat(n); P.setEnding(16, "secret"); P.beat(16, { beat: false, unlock: false }); P.setEnding(16, "normal"); P.beat(16); P.setEnding(17, "lost1"); P.beat(17); });
      await ps.evaluate(() => window.__platy.save.flush());
      const want = async (page, what) => {
        const q = await page.evaluate(() => ({ un: window.__platy.progress.unlocked, b16: window.__platy.progress.beaten[15], b17: window.__platy.progress.beaten[16], e16: window.__platy.progress.endings(16).join(), e17: window.__platy.progress.endings(17).join(), name: window.__platy.online.name, nameDlg: document.getElementById("nameDlg").classList.contains("on") }));
        check(q.un === 17 && q.b16 && q.b17 && q.name === "Seventeen Sam" && !q.nameDlg, "seventeen: " + what + " -> " + JSON.stringify(q));
        return q;
      };
      await reload(ps);
      let q = await want(ps, "reload");
      check(q.e16 === "normal,secret" && q.e17 === "lost1", "seventeen: endings survive the reload (" + q.e16 + " / " + q.e17 + ")");
      // crash: kill the tab mid-level 17 with no flush, reopen
      await ps.evaluate(() => window.__platy.startLevel(17));
      await sleep(2500);
      await ps.evaluate(() => { window.__platy.save.flush = () => {}; });
      await ps.close({ runBeforeUnload: false });
      ps = await open(S);
      await want(ps, "crash mid-level 17");
      await wipe(ps, "local_storage");
      await reload(ps);
      q = await want(ps, "localStorage wiped");
      check(q.e16 === "normal,secret", "seventeen: endings back from the backup (" + q.e16 + ")");
      await ps.evaluate(() => window.__platy.save.syncCloud());
      const codeS = (await prog(ps)).code;
      const S2 = await device("S2");
      const p2 = await open(S2);
      // the player's way: Restore save, type the code, Restore (the page reloads into the restored save)
      await p2.click("#restoreBtn"); await sleep(300);
      await p2.type("#restoreIn", codeS, { delay: 3 });
      const nav2 = p2.waitForNavigation({ waitUntil: "load", timeout: 20000 }).catch(() => null);
      await p2.click("#restoreGo");
      await nav2;
      await p2.waitForFunction(() => window.__platy && !document.getElementById("levelBtn").disabled, { timeout: 60000 });
      await p2.evaluate(() => window.__platy.save.ready()); await sleep(500);
      const r = { applied: "typed code" };
      await until(p2, () => window.__platy.progress.unlocked === 17, 10000, "S2 restored");
      q = await want(p2, "save code on a new device (" + (r && r.applied) + ")");
      await p2.evaluate(() => window.__platy.ui.showMenu(window.__platy.progress));
      await sleep(1800);
      const m = await p2.evaluate(() => [...Array(17)].map((_, i) => (document.getElementById("lvl" + (i + 1)) || { className: "missing locked" }).className).map((c, i) => (i + 1) + ":" + c).filter((c) => /locked/.test(c)));
      check(m.length === 0, "seventeen: the restored menu has all 17 circles open (locked: " + m.join(" / ") + ")");
      await shot(p2, "seventeen-restored");
    }

    if (run("legacy")) {
      log("legacy: a v1 save from an older build");
      const E = await device("E");
      const pe = await open(E);
      // plant the old keys with the game NOT running (it would save over them), on a blank page of the same origin
      await wipe(pe, "local_storage,indexeddb,cookies");
      await pe.goto(ORIGIN + "/platypus/no-such-page.html");
      await pe.evaluate(() => {
        localStorage.setItem("platypus.progress.v1", JSON.stringify({ unlocked: 5, beaten: [true, true, true, true, false], best: [61000, 0, 0, 0, 0] }));
        localStorage.setItem("platypus.name.v1", JSON.stringify("Old Otter"));
      });
      await reload(pe);
      p = await prog(pe);
      check(p.unlocked === 5 && p.beaten.slice(0, 4).every(Boolean) && !p.beaten[4] && p.name === "Old Otter" && !p.nameDlg, "legacy: v1 progress + name load (unlocked " + p.unlocked + ", " + p.name + ")");
      check(await pe.evaluate(() => !!localStorage.getItem("platypus.save.v2") && window.__platy.progress.best(1) === 61000 && window.__platy.progress.l4wins === 1), "legacy: migrated to v2, bests and the Level 4 rule kept");
      await pe.close();
    }

    // ======================================================================= quota full
    if (run("quota")) {
      log("quota: localStorage refuses every write");
      const F = await device("F");
      const pf = await open(F, { quota: true, cloud: false });
      await pf.evaluate(() => { for (let n = 1; n <= 3; n++) window.__platy.progress.beat(n); window.__platy.ui.showMenu(window.__platy.progress); });
      await sleep(400);
      p = await prog(pf);
      const warn = await pf.$eval("#saveNote", (e) => e.classList.contains("on") && e.classList.contains("warn"));
      check(p.status.local === "failed" && warn, "quota: the player is told (not silently dropped)");
      await shot(pf, "quota-note");
      await reload(pf);
      await until(pf, () => window.__platy.progress.unlocked >= 4, 5000, "quota restore");
      p = await prog(pf);
      check(p.unlocked === 4, "quota: still saved (IndexedDB / cookie) across a reload (unlocked " + p.unlocked + ")");
      await pf.close();
    }

    // ======================================================================= a damaged save
    if (run("corrupt")) {
      log("corrupt: the main copy is garbage");
      const G = await device("G");
      const pg = await open(G, { cloud: false });
      await pg.evaluate(() => { for (let n = 1; n <= 4; n++) window.__platy.progress.beat(n); });
      await pg.evaluate(() => { localStorage.setItem("platypus.save.v2", "{\"v\":2,\"sum\":\"00000000\",\"d\":{\"v\":2,\"p\":{\"un\":1}}}"); localStorage.setItem("platypus.progress.v1", "{broken"); });
      await reload(pg);
      p = await prog(pg);
      check(p.unlocked === 5, "corrupt: a broken copy is ignored, the others win (unlocked " + p.unlocked + ")");
      await pg.close();
    }

    // ======================================================================= offline
    if (run("offline")) {
      log("offline: no network at all");
      const H = await device("H");
      const ph = await open(H, { offline: true });
      await ph.evaluate(() => window.__platy.progress.beat(1));
      await ph.click("#saveBtn"); await sleep(300);
      const stat = await ph.$eval("#saveStat", (e) => e.textContent);
      check(/Saved on this device/.test(stat), "offline: the save dialog is calm (" + stat.trim() + ")");
      await ph.keyboard.press("Escape");
      await ph.evaluate(() => window.__platy.startLevel(2));
      await until(ph, () => window.__platy.state().mode === "level", 30000, "L2 offline");
      await sleep(1500);
      await ph.evaluate(() => window.__platy.quit());
      await until(ph, () => window.__platy.state().mode === "menu", 10000, "menu");
      check(true, "offline: a level starts and quits cleanly");
      await ph.close();
      // online-config.js emptied = fully offline: not one request for the save either (even on "platyfy.com")
      const J = await device("J");
      const hits0 = relayHits.n;
      const pj = await open(J, { noConfig: true });
      await setName(pj, "Quiet Quokka");
      await pj.evaluate(() => window.__platy.progress.beat(1));
      await sleep(6000);
      await pj.evaluate(() => window.__platy.save.flush({ beacon: true }));
      await sleep(300);
      check(relayHits.n === hits0, "offline: an empty online-config.js sends no save traffic at all (" + (relayHits.n - hits0) + " requests)");
      await pj.close();
    }
  } catch (e) {
    check(false, "exception: " + (e.stack || e));
  }
  check(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 6).join(" | ") : ""));
  log("fake relay: " + recs.size + " records, " + relayStats.puts + " writes, " + relayStats.beacons + " beacons");
  clearTimeout(wd);
  await browser.close();
  srv.close();
  console.log(fails.length ? "\nFAILED " + fails.length + ":\n  " + fails.join("\n  ") : "\nALL OK");
  process.exit(fails.length ? 1 : 0);
})();
