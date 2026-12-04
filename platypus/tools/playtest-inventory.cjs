// playtest-inventory.cjs - the INVENTORY and the engine side of the ARENA (ARENA.md A1-A3, A12, A13) end to end in a
// headless browser. Serves the repo root like platyfy.com; ../platyfy-online.js is a local MOCK; every request to
// relay.platyfy.com is answered 404 / refused (this test never talks to the real relay: the arena runs with
// { practice: true }, which arena-config only honours on localhost).
//   node tools/playtest-inventory.cjs              everything
//   node tools/playtest-inventory.cjs --only=unlock,inv,shirt,arena,views
// Covers: the side buttons appear exactly when Level 1 / Level 2 are beaten (fresh none; win L1 -> Inventory + toast;
// win L2 -> Arena + toast + "NEW HAT"); the secret ending gives the aura; NEW dots go once seen; equip by mouse,
// keyboard and touch; the custom shirt editor (a curse is accepted, hate and a phone number are refused with the right
// line); reload keeps everything; isMg(200) is false, the arena never pauses on blur, Esc asks "LEAVE THE ARENA?";
// no overlaps on the main screen at 7 viewports and in the arena HUD at 4. No console errors.
// Screenshots: tools/shots/inv-*.png (LOOK at them).
const http = require("http"), fs = require("fs"), path = require("path");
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

const MOCK = `
let name = "", claimed = false;
export async function ping() { return { ok: true }; }
export function getId() { return "abcdefabcdef"; }
export function isClaimed() { return claimed; }
export function getName() { return name; }
export function setName(n) { name = n; }
export async function claimName(n) { name = n; claimed = true; return { ok: true, name: n }; }
export async function ensureName() { return { ok: claimed, name }; }
export async function submitScore(b, v) { return { ok: true, rank: 1, best: v }; }
export async function getTop() { return { ok: true, rows: [] }; }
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
  for (const f of fs.readdirSync(SHOTS)) if (f.startsWith("inv-")) fs.unlinkSync(path.join(SHOTS, f));
  const srv = await serve();
  const URL0 = "http://127.0.0.1:" + srv.address().port + "/platypus/";
  const browser = await puppeteer.launch({ headless: true, defaultViewport: { width: 1280, height: 720 },
    args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required", "--mute-audio"] });
  const wd = setTimeout(async () => { log("WATCHDOG"); try { await browser.close(); } catch (_) {} process.exit(2); }, 900000);
  const errors = [];
  const shot = async (page, name) => { try { await page.screenshot({ path: path.join(SHOTS, "inv-" + name + ".png") }); } catch (e) { /* closed */ } };

  async function device(tag, o) {
    o = o || {};
    const ctx = browser.createBrowserContext ? await browser.createBrowserContext() : await browser.createIncognitoBrowserContext();
    const page = await ctx.newPage();
    if (o.viewport) await page.setViewport(o.viewport);
    await page.setRequestInterception(true);
    page.on("request", (r) => {
      const u = r.url();
      if (u.startsWith("https://relay.platyfy.com") || u.startsWith("wss://")) { if (u.includes("/api/")) r.respond({ status: 404, headers: { "Access-Control-Allow-Origin": "*" }, body: "{}" }); else r.abort("internetdisconnected"); }
      else if (!u.startsWith("http://127.0.0.1")) r.abort("internetdisconnected");
      else r.continue();
    });
    page.on("pageerror", (e) => errors.push(tag + " pageerror: " + (e.stack || e.message || e)));
    page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|ERR_INTERNET_DISCONNECTED|net::|CORS|WebSocket/.test(m.text())) errors.push(tag + " console: " + m.text()); });
    await page.goto(URL0, { waitUntil: "load" });
    await ready(page);
    return { ctx, page, tag };
  }
  const ready = async (page) => {
    await page.waitForFunction(() => window.__platy && !document.getElementById("levelBtn").disabled, { timeout: 60000 });
    await page.evaluate(() => window.__platy.save.ready());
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
  const inMenu = (page) => waitFor(page, () => { const s = window.__platy.state(); return s.mode === "menu" && !document.getElementById("start").classList.contains("hidden"); }, 90000, "menu");
  const invState = (page) => page.evaluate(() => window.__platy.inv.state());
  const vis = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); if (!e || e.hidden) return false; const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none"; }, sel);
  // wins level n for real (the level's own win path), and collects every reward toast text until they are all shown
  async function winLevel(page, n) {
    await page.evaluate((k) => window.__platy.startLevel(k), n);
    await waitFor(page, (k) => { const s = window.__platy.state(); return s.mode === "level" && s.levelN === k && s.running; }, 60000, "level " + n, n);
    await sleep(1200);
    await page.evaluate(() => window.__platy.win());
    const toasts = [];
    const t0 = Date.now();
    let seenMenu = false, idle = 0;
    while (Date.now() - t0 < 120000) {
      const r = await page.evaluate(() => ({
        m: window.__platy.state().mode, again: !!document.querySelector("#victory.on #again"),
        t: Array.from(document.querySelectorAll("#invToast .itoast")).map((x) => x.textContent), q: window.__platy.inv.state().toasts,
      })).catch(() => ({ m: "?", t: [], q: 0 }));
      if (r.again) { try { await page.click("#again"); } catch (e) { /* ignore */ } }
      for (const x of r.t) if (!toasts.includes(x)) toasts.push(x);
      if (r.m === "menu") seenMenu = true;
      if (seenMenu && r.q === 0) { if (++idle > 30) break; } else idle = 0;
      await sleep(150);
    }
    await inMenu(page);
    return toasts;
  }
  function overlaps(rs) {
    const bad = [];
    for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) {
      const a = rs[i], b = rs[j];
      if (!a.w || !b.w) continue;
      if (a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1) bad.push(a.id + " x " + b.id);
    }
    return bad;
  }
  const rects = (page, sels) => page.evaluate((ss) => {
    const out = [];
    for (const s of ss) for (const e of document.querySelectorAll(s)) {
      const cs = getComputedStyle(e); if (e.hidden || cs.display === "none" || cs.visibility === "hidden") continue;
      const r = e.getBoundingClientRect(); if (!r.width) continue;
      out.push({ id: e.id || s, l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, inView: r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1 });
    }
    return out;
  }, sels);

  try {
    // ================================================================ UNLOCK + TOASTS (A1)
    if (run("unlock")) {
      log("UNLOCK: buttons appear exactly when Level 1 / Level 2 are beaten; reward toasts");
      const d = await device("unlock");
      const p = d.page;
      let st = await invState(p);
      check(!st.buttons.inv && !st.buttons.arena, "fresh save: no Inventory, no Arena button (" + JSON.stringify(st.buttons) + ")");
      check(st.owned.length === 0, "fresh save owns nothing");
      check(await p.evaluate(() => window.__platy.isMg(200) === false && window.__platy.isArena(200) && window.__platy.isMg(101) && !window.__platy.isMg(250)), "isMg(200) false, isArena(200) true, isMg bounded");
      await shot(p, "fresh-1280");
      let toasts = await winLevel(p, 1);
      st = await invState(p);
      check(st.buttons.inv && st.buttons.invNew && !st.buttons.arena, "after Level 1: the Inventory button with a NEW dot, no Arena yet (" + JSON.stringify(st.buttons) + ")");
      check(toasts.some((t) => /INVENTORY/.test(t)), "Level 1 win shows the INVENTORY toast (" + JSON.stringify(toasts) + ")");
      toasts = await winLevel(p, 2);
      st = await invState(p);
      check(st.buttons.arena && st.buttons.arenaNew, "after Level 2: the Arena button with a NEW dot (" + JSON.stringify(st.buttons) + ")");
      check(toasts.some((t) => /ARENA/.test(t)) && toasts.some((t) => /NEW HAT/i.test(t)), "Level 2 win shows ARENA + NEW HAT toasts (" + JSON.stringify(toasts) + ")");
      check(st.owned.includes("beach"), "the beach hat is owned after Level 2");
      await shot(p, "after-l2-1280");
      // the secret ending of Level 16 gives the aura; winning Level 16 the plain way does not
      const aura = await p.evaluate(() => { const P = window.__platy.progress; P.beat(16); const a = P.inv.owns("idaura"); P.setEnding(16, "secret"); return [a, P.inv.owns("idaura")]; });
      check(aura[0] === false && aura[1] === true, "Level 16 beaten: no aura; the secret ending: aura (" + aura + ")");
      // reload keeps the buttons; NEW dots stay until seen
      await reload(p);
      st = await invState(p);
      check(st.buttons.inv && st.buttons.arena && st.buttons.invNew, "reload keeps both buttons and the NEW dot");
      await d.ctx.close();
    }

    // ================================================================ INVENTORY: mouse / keyboard / touch (A12, A13.1)
    if (run("inv")) {
      log("INVENTORY: open, NEW seen, equip by mouse / keyboard / touch, reload");
      const d = await device("inv");
      const p = d.page;
      await p.evaluate(() => { const P = window.__platy.progress; for (const n of [1, 2, 3, 4, 13, 14]) P.beat(n); window.__platy.ui.showMenu(P); });
      await sleep(600);
      await p.click("#invBtn");
      await sleep(400);
      let st = await invState(p);
      check(st.open && st.where === "menu", "mouse: the Inventory button opens the inventory");
      check(await vis(p, "#invScr"), "the inventory screen is visible");
      const cards = await p.evaluate(() => document.querySelectorAll("#invGrid .icard").length);
      check(cards >= 3, "the Hats tab lists cards (" + cards + ")");
      await sleep(1400);
      st = await invState(p);
      check(!st.isNew.includes("beach"), "a NEW item that was on screen for 1 s is seen");
      await shot(p, "open-1280");
      // mouse: equip the beach hat
      await p.click('#invGrid .icard[data-id="beach"]');
      await sleep(200);
      st = await invState(p);
      check(st.eq.hat === "beach", "mouse: clicking an owned hat wears it (" + st.eq.hat + ")");
      check(await p.evaluate(() => document.querySelector('#invGrid .icard[data-id="beach"]').classList.contains("on")), "the worn card shows its tick");
      // a locked card says how to get it, wears nothing
      await p.click('#invGrid .icard.locked');
      await sleep(200);
      st = await invState(p);
      const info = await p.evaluate(() => document.getElementById("invInfo").textContent);
      check(st.eq.hat === "beach" && /level|beat|ending/i.test(info), "a locked card wears nothing and says how to get it (" + info.slice(0, 80) + ")");
      // clicking the worn item again takes it off
      await p.click('#invGrid .icard[data-id="beach"]');
      await sleep(200);
      check((await invState(p)).eq.hat === "", "clicking the worn hat again takes it off");
      // keyboard: Escape closes; Enter on the button opens; arrows + Enter wear
      await p.keyboard.press("Escape");
      await sleep(300);
      check(!(await invState(p)).open, "keyboard: Escape closes");
      await p.focus("#invBtn"); await p.keyboard.press("Enter"); await sleep(400);
      check((await invState(p)).open, "keyboard: Enter on the Inventory button opens it");
      const foc = await p.evaluate(() => document.activeElement && document.activeElement.className);
      check(/icard|itab/.test(foc || ""), "focus lands on a card or tab (" + foc + ")");
      await p.evaluate(() => { const b = document.querySelector('#invGrid .icard[data-id="umbrella"]'); if (b) b.focus(); });
      await p.keyboard.press("Enter"); await sleep(200);
      check((await invState(p)).eq.hat === "umbrella", "keyboard: Enter on a card wears it");
      // Tab moves between tabs (Feet: sandals from Level 13)
      await p.evaluate(() => document.querySelector('#invTabs .itab[data-tab="feet"]').click()); await sleep(200);
      check((await invState(p)).tab === "feet", "the Feet tab opens");
      await p.keyboard.press("Escape"); await sleep(300);
      // touch: a phone, tap a card
      await p.setViewport({ width: 390, height: 844, hasTouch: true, isMobile: true });
      await sleep(400);
      await p.evaluate(() => window.__platy.inv.open("feet")); await sleep(500);
      const r = await p.evaluate(() => { const b = document.querySelector('#invGrid .icard[data-id="sandals"]'); const q = b.getBoundingClientRect(); return { x: q.left + q.width / 2, y: q.top + q.height / 2, w: q.width, h: q.height }; });
      check(r.w >= 72 && r.h >= 88, "phone: cards are at least 72 x 88 (" + Math.round(r.w) + "x" + Math.round(r.h) + ")");
      await p.touchscreen.tap(r.x, r.y); await sleep(300);
      check((await invState(p)).eq.feet === "sandals", "touch: tapping a card wears it");
      await shot(p, "open-390x844");
      await p.evaluate(() => window.__platy.inv.close());
      await p.setViewport({ width: 1280, height: 720 });
      // reload keeps what you wear
      await reload(p);
      st = await invState(p);
      check(st.eq.hat === "umbrella" && st.eq.feet === "sandals", "reload keeps the outfit (" + JSON.stringify(st.eq) + ")");
      // wearing something dresses the player in a level (when the cosmetics module exists)
      const hasCos = await p.evaluate(() => window.__platy.state().cos.module);
      await p.evaluate(() => window.__platy.startLevel(3));
      await waitFor(p, () => { const s = window.__platy.state(); return s.mode === "level" && s.levelN === 3 && s.running; }, 60000, "level 3");
      await sleep(800);
      const cs = await p.evaluate(() => window.__platy.state().cos);
      if (hasCos) check(cs.dressed && cs.where === "all", "Level 3 dresses the player (" + JSON.stringify(cs) + ")");
      else check(!cs.dressed, "no cosmetics.js yet: Level 3 plays undressed, no error (" + JSON.stringify(cs) + ")");
      await p.evaluate(() => window.__platy.quit());
      await inMenu(p);
      await d.ctx.close();
    }

    // ================================================================ THE CUSTOM SHIRT (A12.3)
    if (run("shirt")) {
      log("SHIRT: the editor accepts a curse, refuses hate and a phone number");
      const d = await device("shirt");
      const p = d.page;
      await p.evaluate(() => { const P = window.__platy.progress; for (const n of [1, 2, 17]) P.beat(n); window.__platy.ui.showMenu(P); });
      await sleep(500);
      await p.evaluate(() => window.__platy.inv.open("shirt")); await sleep(400);
      await p.click('#invGrid .icard[data-id="custom"]'); await sleep(300);
      check(await vis(p, "#invShirt"), "the custom shirt card opens the editor");
      const tryText = async (t) => {
        await p.evaluate(() => { const i = document.getElementById("invShirtIn"); i.value = ""; i.dispatchEvent(new Event("input")); }); await p.focus("#invShirtIn");
        await p.type("#invShirtIn", t); await sleep(150);
        return p.evaluate(() => ({ msg: document.getElementById("invShirtMsg").textContent, dis: document.getElementById("invShirtGo").disabled }));
      };
      let r = await tryText("kill yourself");
      check(r.dis && /isn't allowed/.test(r.msg), "hate is refused: '" + r.msg + "'");
      r = await tryText("call 555 123 4567");
      check(r.dis && /phone|safe/i.test(r.msg), "a phone number is refused: '" + r.msg + "'");
      r = await tryText("damn cool platypus");
      check(!r.dis, "a curse is accepted on a shirt ('" + r.msg + "')");
      await shot(p, "shirt-1280");
      await p.click("#invShirtGo"); await sleep(300);
      let st = await invState(p);
      check(st.eq.shirt === "custom" && st.tx === "damn cool platypus", "Put it on wears the custom shirt with the text (" + st.eq.shirt + ", " + st.tx + ")");
      const api = await p.evaluate(() => [window.__platy.inv.setText("me@example.com", 1), window.__platy.inv.setText("nice", 9)]);
      check(api[0].ok === false && api[0].reason === "personal" && api[1].ok, "setText: personal refused, colour clamped, ok (" + JSON.stringify(api) + ")");
      await reload(p);
      st = await invState(p);
      check(st.tx === "nice" && st.eq.shirt === "custom", "reload keeps the shirt text");
      await d.ctx.close();
    }

    // ================================================================ THE ARENA (engine side, A3)
    if (run("arena")) {
      log("ARENA: launch (practice, offline), no blur pause, Esc -> LEAVE THE ARENA?, back to menu; minigame 1 still pauses");
      const d = await device("arena");
      const p = d.page;
      await p.evaluate(() => { const P = window.__platy.progress; P.beat(1); P.beat(2); window.__platy.ui.showMenu(P); });
      await sleep(500);
      const ok = await p.evaluate(() => window.__platy.startArena({ practice: true }));
      check(ok !== false, "__platy.startArena({ practice: true }) starts");
      const inA = await waitFor(p, () => { const s = window.__platy.state(); return s.mode === "level" && s.levelN === 200 && s.running && s.arena && s.arena.step !== "connect"; }, 60000, "arena");
      check(!!inA, "the arena is running (levelN 200)");
      await sleep(2500);
      let s = await p.evaluate(() => { const s = window.__platy.state(); return { arena: s.arena, opts: s.levelOpts, ui: window.__platy.aui.state ? window.__platy.aui.state() : null, uiBits: window.__platy.progress.cos.get().ui }; });
      check(s.opts.arena && s.opts.arena.practice === true, "levelOpts.arena.practice reaches the level on localhost (" + JSON.stringify(s.opts.arena) + ")");
      check(!!s.arena, "state().arena comes from the level (" + JSON.stringify(s.arena).slice(0, 120) + ")");
      check((s.uiBits & 2) === 2, "entering the arena clears the Arena button's NEW dot (ui bit 2)");
      check(await p.evaluate(() => document.getElementById("aHud").classList.contains("on")), "the arena HUD is on");
      check(await p.evaluate(() => getComputedStyle(document.getElementById("runClock")).display === "none" || !document.getElementById("runClock").classList.contains("on")), "no run clock in the arena");
      await shot(p, "arena-1280");
      await p.evaluate(() => window.dispatchEvent(new Event("blur"))); await sleep(400);
      const bl = await p.evaluate(() => ({ card: document.getElementById("mgPause") ? document.getElementById("mgPause").classList.contains("on") : false, ts: window.__platy.state().timeScale }));
      check(!bl.card && bl.ts !== 0, "the arena does not pause on blur (" + JSON.stringify(bl) + ")");
      await p.evaluate(() => window.dispatchEvent(new Event("focus")));
      // the inventory from inside the arena
      await p.evaluate(() => window.__platy.inv.open()); await sleep(600);
      const ia = await p.evaluate(() => ({ st: window.__platy.inv.state(), cos: window.__platy.state().cos }));
      check(ia.st.open && ia.st.where === "arena" && ia.cos.arenaCam, "the inventory opens over the arena with the 3/4 camera");
      await shot(p, "arena-inv-1280");
      await p.evaluate(() => window.__platy.inv.close()); await sleep(400);
      check(!(await p.evaluate(() => window.__platy.state().cos.arenaCam)), "closing gives the camera back");
      // the arena screens, driven directly (the real level wires them; here they are only drawn and read)
      await p.evaluate(() => {
        const A = window.__platy.aui;
        A.setPowers({ build: false, fly: false, boss: true });
        A.boss.set({ isBoss: true, cooldown: 0, b: [], f: [] });
        A.players.set([{ pid: "aaaaaaaaaaaa", name: "test-me01", color: "#3a7bd5", me: true, boss: true, seconds: 3600, bonks: 3 },
          { pid: "bbbbbbbbbbbb", name: "test-ab12", color: "#e0457b", seconds: 120, bonks: 1 }]);
        A.chat.add({ pid: "bbbbbbbbbbbb", name: "test-ab12", color: "#e0457b", text: "Nice hat!" });
        A.chat.add({ system: true, text: "test-ab12 joined" });
        A.players.open();
      });
      await sleep(400);
      let pv = await p.evaluate(() => ({ rows: document.querySelectorAll("#aPlayers .prow").length, mute: !!document.querySelector('#aPlayers .prow[data-pid="bbbbbbbbbbbb"] [data-act="mute"]') }));
      check(pv.rows === 2 && pv.mute, "player list: 2 rows, a Mute button on the other player (" + JSON.stringify(pv) + ")");
      await shot(p, "arena-players-1280");
      await p.keyboard.press("Escape"); await sleep(250);
      check(!(await p.evaluate(() => document.getElementById("aPlayers").classList.contains("on"))), "Esc closes the player list first (not the leave dialog)");
      check(!(await p.evaluate(() => document.getElementById("leaveDlg").classList.contains("on"))), "... and the leave dialog stays shut");
      await p.evaluate(() => window.__platy.aui.showCard("offline")); await sleep(300);
      pv = await p.evaluate(() => ({ on: document.getElementById("aCardDlg").classList.contains("on"), t: document.getElementById("aCardDlg").textContent.slice(0, 120), btns: document.querySelectorAll("#aCardDlg button").length }));
      check(pv.on && pv.btns >= 1, "the offline card shows with a button (" + pv.t + ")");
      await shot(p, "arena-card-1280");
      await p.evaluate(() => window.__platy.aui.hideCard());
      await p.evaluate(() => window.__platy.aui.jumpscare(3, "test-me01")); await sleep(500);
      check(await p.evaluate(() => document.getElementById("aScare").classList.contains("on")), "a jumpscare shows (cartoon, short)");
      await shot(p, "arena-scare-1280");
      await sleep(2500);
      check(!(await p.evaluate(() => document.getElementById("aScare").classList.contains("on"))), "... and goes away by itself");
      await p.evaluate(() => { window.__platy.aui.chat.open(); }); await sleep(300);
      await shot(p, "arena-chat-1280");
      await p.evaluate(() => { window.__platy.aui.chat.close(); window.__platy.aui.closeAll(); });
      // Esc -> the leave dialog
      await p.evaluate(() => document.getElementById("c") ? document.getElementById("c").focus() : document.body.focus());
      await p.keyboard.press("Escape"); await sleep(400);
      const lv = await p.evaluate(() => ({ on: document.getElementById("leaveDlg").classList.contains("on"), t: document.getElementById("leaveTtl").textContent, go: document.getElementById("leaveGo").textContent, stay: document.getElementById("leaveStay").textContent }));
      check(lv.on && lv.t === "LEAVE THE ARENA?" && lv.go === "Leave" && lv.stay === "Stay", "Esc asks LEAVE THE ARENA? (" + JSON.stringify(lv) + ")");
      await shot(p, "arena-leave-1280");
      await p.click("#leaveGo");
      await inMenu(p);
      s = await p.evaluate(() => ({ won: window.__platy.progress.isBeaten(3), un: window.__platy.progress.unlocked, mode: window.__platy.state().mode, bound: window.__platy.aui.bound, hud: document.getElementById("aHud").classList.contains("on"), pm: window.__platy.state().levelOpts.arena }));
      check(s.mode === "menu" && !s.won && !s.bound && !s.hud && s.pm === null, "leaving: menu, nothing won, arena UI unbound, opts cleared (" + JSON.stringify(s) + ")");
      // minigame 1 still pauses on blur
      await p.evaluate(() => window.__platy.mg.unlockAll());
      check(await p.evaluate(() => window.__platy.startMinigame(1)) !== false, "minigame 1 starts");
      await waitFor(p, () => { const s = window.__platy.state(); return s.mode === "level" && s.levelN === 101 && s.running; }, 60000, "M1");
      await sleep(2500);
      await p.evaluate(() => window.dispatchEvent(new Event("blur"))); await sleep(400);
      check(await p.evaluate(() => document.getElementById("mgPause").classList.contains("on")), "minigame 1 still pauses on blur");
      await p.evaluate(() => window.dispatchEvent(new Event("focus")));
      await p.evaluate(() => window.__platy.quit());
      await inMenu(p);
      await d.ctx.close();
    }

    // ================================================================ VIEWPORTS: no overlaps (A13)
    if (run("views")) {
      log("VIEWS: the main screen at 7 viewports, the inventory, the arena HUD at 4");
      const d = await device("views");
      const p = d.page;
      await p.evaluate(() => { const P = window.__platy.progress; P.beat(1); P.beat(2); window.__platy.ui.showMenu(P); });
      await sleep(500);
      const VP = [[1280, 720], [1920, 1080], [390, 844], [844, 390], [768, 1024], [360, 640], [667, 375]];
      const MENU_SEL = ["#nameBtn", "#trophyBtn", "#back", "#saveRow .mbtn", "#invBtn", "#arenaBtn"];
      for (const [w, h] of VP) {
        await p.setViewport({ width: w, height: h });
        await sleep(500);
        const rs = await rects(p, MENU_SEL);
        const bad = overlaps(rs);
        const out = rs.filter((r) => !r.inView).map((r) => r.id);
        const both = rs.some((r) => r.id === "invBtn") && rs.some((r) => r.id === "arenaBtn");
        check(!bad.length && !out.length && both, "menu " + w + "x" + h + ": side buttons shown, no overlap, all on screen (" + bad.concat(out) + ")");
        // the side buttons must not sit on a level circle
        const hit = await p.evaluate(() => {
          const bs = ["invBtn", "arenaBtn"].map((i) => document.getElementById(i).getBoundingClientRect());
          return Array.from(document.querySelectorAll("#levels .lvl")).some((c) => { const r = c.getBoundingClientRect(); return bs.some((b) => b.left < r.right && r.left < b.right && b.top < r.bottom && r.top < b.bottom); });
        });
        check(!hit, "menu " + w + "x" + h + ": no side button covers a level circle");
        await shot(p, "menu-" + w + "x" + h);
        await p.evaluate(() => window.__platy.inv.open()); await sleep(500);
        const ir = await rects(p, ["#invClose", "#invTabs", "#invGrid"]);
        check(ir.length === 3 && ir.every((r) => r.inView || r.id === "invGrid"), "inventory " + w + "x" + h + ": close, tabs and grid on screen");
        await shot(p, "invscr-" + w + "x" + h);
        await p.evaluate(() => window.__platy.inv.close()); await sleep(300);
      }
      await p.setViewport({ width: 1280, height: 720 });
      await p.evaluate(() => window.__platy.startArena({ practice: true }));
      await waitFor(p, () => { const s = window.__platy.state(); return s.mode === "level" && s.levelN === 200 && s.running && s.arena && s.arena.step !== "connect"; }, 60000, "arena");
      await sleep(2500);
      for (const [w, h] of [[1280, 720], [390, 844], [360, 640], [667, 375]]) {
        await p.setViewport({ width: w, height: h });
        if (w < 900) await p.evaluate(() => window.__platy.ui.enableTouch && window.__platy.ui.enableTouch());
        await sleep(600);
        const rs = await rects(p, ["#aBar", "#menuBtn", "#abilities", "#objective", "#aPill"]);
        const bad = overlaps(rs).filter((x) => !/topmid x aPill|aPill x topmid/.test(x) || true);
        const out = rs.filter((r) => !r.inView).map((r) => r.id);
        check(!bad.length && !out.length, "arena HUD " + w + "x" + h + ": no overlap, on screen (" + bad.concat(out) + ")");
        await shot(p, "arenahud-" + w + "x" + h);
      }
      await p.evaluate(() => window.__platy.quit());
      await inMenu(p);
      await d.ctx.close();
    }
  } catch (e) {
    fails.push("CRASH " + (e.stack || e));
    log("CRASH", e);
  }
  clearTimeout(wd);
  try { await browser.close(); } catch (_) { /* ignore */ }
  srv.close();
  check(!errors.length, "no page errors (" + errors.length + ")" + (errors.length ? "\n    " + errors.slice(0, 8).join("\n    ") : ""));
  console.log(fails.length ? "\nFAILED " + fails.length + ":\n  " + fails.join("\n  ") : "\nALL OK");
  process.exit(fails.length ? 1 : 0);
})();
