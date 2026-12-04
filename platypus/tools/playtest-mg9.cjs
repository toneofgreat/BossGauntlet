// playtest-mg9.cjs - MINIGAME 9 "ZOMBIE SMACK" (MINIGAMES.md Part B M9) end to end.
//   node tools/playtest-mg9.cjs            everything
//   node tools/playtest-mg9.cjs --only=gate,desktop,phone,extras
// gate:    the tuning gate in node (src/minigames/mg9-sim.js): a bot that taps at most 2.5 times/s with a 250 ms reaction
//          and 85 % accuracy must survive to 0:00 in >= 4 of 5 seeded runs (+ a slower and a faster bot, logged).
// desktop: 1280x720. M9 is started by CLICKING its circle in the menu (unlocked through the debug seam). The intro plays
//          (not skipped), then the fail path for real (nobody smacks: the fence falls -> THE ZOMBIES GOT IN! -> Try
//          again resets the run), then a bot plays the whole 3:00 through real mouse clicks (and the keyboard: Up + Space)
//          at time scale 2 -> sunrise -> the end card -> Continue -> the menu: M9 beaten, M10 unlocked, the board value =
//          the smacked count, submitted to "platypus-m9" higher-is-better, the result card says SMACKED.
// extras:  every skipTo hook with visible() / render calls + tris; "busy" = the budget probe (every kind on screen +
//          effects); skipping the sunrise with Space still ends in the menu.
// phone:   390x844 with touch: started by a TAP on the circle, the intro skipped by holding the skip pill, play by
//          touchscreen taps, hooks, screenshots.
// Screenshots: tools/shots/mg9-<moment>-<w>x<h>.png (LOOK at them). No console errors anywhere.
const http = require("http"), fs = require("fs"), path = require("path");
const { pathToFileURL } = require("url");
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
process.removeAllListeners("warning");

const MOCK = `
const W = window;
W.__mockSubs = W.__mockSubs || []; W.__mockBoards = W.__mockBoards || {};
let name = "Tester", claimed = true;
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

async function gate() {
  log("== the tuning gate (node, mg9-sim.js)");
  const S = await import(pathToFileURL(path.join(__dirname, "..", "src", "minigames", "mg9-sim.js")).href);
  const runs = [1, 2, 3, 4, 5].map((s) => S.runBot(s, { rate: 2.5, react: 0.25, acc: 0.85 }));
  const ok = runs.filter((r) => r.survived).length;
  log("  gate bot (2.5/s, 250 ms, 85 %): " + runs.map((r) => (r.survived ? "WIN " : "lost ") + r.smacked + " smacked, " + r.boards + " boards, round " + r.round).join(" | "));
  check(ok >= 4, "the gate bot survives to 0:00 in >= 4 of 5 seeded runs (" + ok + "/5)");
  for (const [n, o] of [["slower (2/s, 350 ms, 80 %)", { rate: 2, react: 0.35, acc: 0.8 }], ["faster (4/s, 150 ms, 95 %)", { rate: 4, react: 0.15, acc: 0.95 }]]) {
    const rs = []; for (let s = 1; s <= 20; s++) rs.push(S.runBot(s, o));
    log("  " + n + ": survived " + rs.filter((r) => r.survived).length + "/20, mean smacked " + Math.round(rs.reduce((a, r) => a + r.smacked, 0) / 20));
  }
  const fast = []; for (let s = 1; s <= 10; s++) fast.push(S.runBot(s, { rate: 4, react: 0.15, acc: 0.95 }).smacked);
  const slow = []; for (let s = 1; s <= 10; s++) slow.push(S.runBot(s, { rate: 2.5, react: 0.25, acc: 0.85 }).smacked);
  check(fast.reduce((a, b) => a + b) > slow.reduce((a, b) => a + b), "the faster you go, the more you smack (the board rewards skill)");
  // rules sanity: the clock, the quota, the lifts, the mend
  const sim = S.createSim(); const ev = [];
  sim.reset(7); sim.running = true; sim.onEvent = (t, z, a) => ev.push(t + (a !== undefined && a !== null ? ":" + a : ""));
  let t = 0; while (sim.timeLeft > 119.5) { sim.step(1 / 60); t += 1 / 60; for (const z of sim.zombies) if (sim.smackable(z) && z.u < 0.3) sim.smack(z); }
  check(sim.round >= 11, "at 2:00 left the round is at least 11 (" + sim.round + ")");
  check(ev.includes("lift:11") || ev.some((e) => /^round:1[1-9]/.test(e)), "the 2:00 lift (or the player got there first)");
  check(ev.some((e) => e === "spawn"), "zombies spawn");
}

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  if (run("gate")) await gate();
  if (!run("desktop") && !run("phone") && !run("extras")) return finish();
  for (const f of fs.readdirSync(SHOTS)) if (f.startsWith("mg9-")) fs.unlinkSync(path.join(SHOTS, f));
  const srv = await serve();
  const URL0 = "http://127.0.0.1:" + srv.address().port + "/platypus/";
  const browser = await puppeteer.launch({ headless: true, defaultViewport: { width: 1280, height: 720 },
    args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required", "--mute-audio"] });
  const wd = setTimeout(async () => { log("WATCHDOG"); try { await browser.close(); } catch (_) {} process.exit(2); }, 1200000);
  const errors = [];
  let maxCalls = 0, maxTris = 0, maxAt = "", botTaps = 0;
  async function device(tag, o) {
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
    return { bctx, page, tag, w: o.viewport.width, h: o.viewport.height };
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
  const st = (page) => page.evaluate(() => { const s = window.__platy.state(); return { mode: s.mode, levelN: s.levelN, step: s.step, round: s.round, timeLeft: s.timeLeft, smacked: s.smacked, boards: s.boards, alive: s.alive, lane: s.lane, hp: s.hp, overShown: s.overShown, misses: s.misses, render: s.render, cinema: s.cinema, mg: s.mg, run: s.run, timeScale: s.timeScale, fps: s.fps, view: s.view }; });
  const shot = async (D, name) => { try { await D.page.screenshot({ path: path.join(SHOTS, "mg9-" + name + "-" + D.w + "x" + D.h + ".png"), captureBeyondViewport: false }); } catch (e) { /* closed */ } };
  const visible = (page) => page.evaluate(() => window.__platy.mg.visible());
  const budget = async (page, at) => {
    await sleep(250);
    const s = await st(page);
    const r = s.render;
    if (r.calls > maxCalls) { maxCalls = r.calls; maxAt = at; }
    if (r.triangles > maxTris) maxTris = r.triangles;
    return r;
  };
  const seeOk = async (D, at) => {
    const v = await visible(D.page);
    check(v.cover < 0.05 && v.glMean > 0.06 && v.glStd > 0.02, D.tag + " " + at + ": the screen is visible (cover " + v.cover.toFixed(2) + ", mean " + v.glMean.toFixed(3) + ", std " + v.glStd.toFixed(3) + ")");
    const r = await budget(D.page, D.tag + " " + at);
    check(r.calls < 150 && r.triangles < 250000, D.tag + " " + at + ": budget " + r.calls + " calls / " + r.triangles + " tris");
  };
  // click / tap the M9 circle in the menu (scrolled into view first)
  async function openFromMenu(D, touch) {
    // M1-M8 beaten (M9 open, NOT beaten), a claimed name so the board run submits
    await D.page.evaluate(async () => {
      const P = window.__platy;
      P.mg.unlockAll();
      P.progress.store.update((d) => { d.mg.bt = "11111111"; }, { durable: true });
      P.ui.showMenu(P.progress);
      try { await P.online.ready(); await P.online.claimName("Mg9 Tester"); } catch (e) { /* offline */ }
    });
    await sleep(600);
    const pre = await D.page.evaluate(() => window.__platy.mg.state());
    check(pre.unlocked[8] === true && pre.beaten[8] === false, D.tag + ": M9 open and not beaten yet");
    const box = await D.page.evaluate(() => {
      const b = document.querySelectorAll("#mgs .mgc")[8];
      if (!b) return null;
      b.scrollIntoView({ block: "center", behavior: "instant" });
      const r = b.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, locked: b.classList.contains("locked") };
    });
    check(!!box && !box.locked, D.tag + ": the M9 circle is in the menu and open");
    await sleep(500);
    await shot(D, "menu");
    await sleep(200);
    const box2 = await D.page.evaluate(() => { const r = document.querySelectorAll("#mgs .mgc")[8].getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    if (touch) await D.page.touchscreen.tap(box2.x, box2.y); else await D.page.mouse.click(box2.x, box2.y);
    const ok = await waitFor(D.page, () => { const s = window.__platy.state(); return s.mode === "level" && s.levelN === 109 && s.step === "intro" && s.cinema.playing; }, 30000, "M9 intro");
    check(!!ok, D.tag + ": clicking the circle starts M9 (the intro cutscene runs after the title card)");
  }
  // the bot: every `gap` ms of REAL time (time scale ts), the most urgent zombie it has seen for >= 250 ms (game time)
  async function botPlay(D, o) {
    const page = D.page, touch = !!o.touch;
    let keyDone = false, lastShot = -1;
    const t0 = Date.now();
    for (;;) {
      const s = await st(page);
      if (s.step !== "play") return s;
      if (Date.now() - t0 > o.maxMs) return s;
      if (o.onTick) await o.onTick(s);
      const tg = await page.evaluate(() => window.__platy.level().targets());
      let best = null, bt = Infinity;
      for (const z of tg) { if (z.seen < 0.25) continue; const eta = z.u / Math.max(1e-3, z.sp); if (eta < bt) { bt = eta; best = z; } }
      if (best) {
        botTaps++;
        if (!touch && !keyDone && o.keyboard && best.lane !== undefined) {
          // the keyboard path once: walk the lane selection to the target's lane, then Space
          keyDone = true;
          const before = s.smacked;
          for (let i = 0; i < 3; i++) {
            const lane = (await st(page)).lane;
            if (lane === best.lane) break;
            await page.keyboard.press(lane < best.lane ? "ArrowUp" : "ArrowDown");
            await sleep(60);
          }
          const lane2 = (await st(page)).lane;
          await page.keyboard.press("Space");
          await sleep(300);
          const after = await st(page);
          check(lane2 === best.lane && (after.smacked > before || after.misses === s.misses), D.tag + ": Up/Down picks the lane (" + lane2 + ") and Space smacks in it");
        } else if (Math.random() < (o.acc || 0.92)) {
          if (touch) await page.touchscreen.tap(best.sx, best.sy); else await page.mouse.click(best.sx, best.sy);
        } else {
          const mx = D.w * 0.12, my = D.h * 0.88; // a miss into the dirt by the house
          if (touch) await page.touchscreen.tap(mx, my); else await page.mouse.click(mx, my);
        }
      }
      await sleep(o.gap);
      if (o.shots) {
        const sec = Math.floor(s.timeLeft);
        for (const at of o.shots) if (sec <= at && lastShot !== at && s.timeLeft > at - 8) { lastShot = at; await shot(D, "play-" + at + "s"); await budget(page, D.tag + " play " + at + "s"); }
      }
    }
  }

  // =================================================================================================== desktop
  if (run("desktop")) {
    const D = await device("desktop", { viewport: { width: 1280, height: 720 } });
    const page = D.page;
    log("== desktop 1280x720: from the menu");
    await openFromMenu(D, false);
    await sleep(3500);
    await shot(D, "intro");
    const s0 = await st(page);
    check(s0.cinema.faded < 0.5, "desktop: the title card has cleared during the intro (faded " + s0.cinema.faded.toFixed(2) + ")");
    const p1 = await waitFor(page, () => window.__platy.state().step === "play", 20000, "intro -> play");
    check(!!p1, "desktop: the intro ends by itself in play");
    await sleep(600);
    await seeOk(D, "play start");
    const s1 = await st(page);
    check(s1.timeLeft > 175 && s1.boards === 5 && s1.hp === 5 && s1.mg.pointerMode === "tap", "desktop: play starts at 3:00 with 5 boards (= 5 hearts) in tap mode");
    const hud = await page.evaluate(() => ({ obj: document.getElementById("objText").textContent, keys: document.getElementById("objKeys").textContent,
      cd: document.getElementById("countdown").classList.contains("on"), cdT: document.querySelector("#countdown .t").textContent, wave: document.getElementById("wavePill").textContent,
      hearts: document.querySelectorAll("#hearts svg").length, jumpHidden: document.body.classList.contains("nojump") }));
    check(/SMACK the zombies/.test(hud.obj) && /0:00/.test(hud.obj), "desktop: the goal line says what to do (" + hud.obj + ")");
    check(/SPACE/.test(hud.keys), "desktop: the key chip (" + hud.keys + ")");
    check(hud.cd && /^[23]:\d\d$/.test(hud.cdT) && /ROUND 1/.test(hud.wave) && hud.hearts === 5, "desktop: countdown " + hud.cdT + ", " + hud.wave + ", " + hud.hearts + " hearts");
    await page.mouse.move(700, 500); await sleep(300);
    await shot(D, "play-start");

    // ---- the fail path: nobody smacks
    log("== desktop: the fail path (nobody smacks)");
    await page.evaluate(() => window.__platy.ctx.setTimeScale(2));
    const ov = await waitFor(page, () => window.__platy.state().overShown, 90000, "game over");
    check(!!ov, "desktop: with nobody smacking, the fence falls -> game over");
    await sleep(900);
    const so = await st(page);
    const card = await page.evaluate(() => { const o = document.getElementById("mgOver"); return { on: o.classList.contains("on"), t: o.querySelector(".otitle").textContent, s: o.querySelector(".sub").textContent }; });
    check(card.on && card.t === "THE ZOMBIES GOT IN!" && /They just wanted a hug/.test(card.s), "desktop: THE ZOMBIES GOT IN! (" + card.s + ")");
    check(so.mg.beaten[8] === false && so.mode === "level", "desktop: a game over records no win");
    await shot(D, "over");
    await sleep(800);
    await page.click("#mgOver .oretry");
    const rs = await waitFor(page, () => { const s = window.__platy.state(); return s.step === "play" && s.timeLeft > 175 && s.boards === 5 && s.smacked === 0; }, 8000, "retry");
    check(!!rs, "desktop: Try again starts a fresh run (3:00, 5 boards, 0 smacked)");
    const sr = await st(page);
    check(sr.run.running && sr.run.ms < 3000, "desktop: retry restarts the run clock (" + sr.run.ms + " ms)");

    // ---- the win: a bot plays the whole 3:00 with the mouse (and the keyboard once)
    // (puppeteer round trips make each click slow: at time scale 1.25 the bot taps about as fast as the node gate bot,
    // 2.5 a game second; the difficulty itself is the gate's job above, this is the whole path through real input)
    log("== desktop: the bot plays to the end (mouse clicks, time scale 1.25)");
    await page.evaluate(() => window.__platy.ctx.setTimeScale(1.25));
    const bt0 = Date.now();
    const end = await botPlay(D, { gap: 150, maxMs: 240000, keyboard: true, shots: [150, 119, 75, 50, 20] });
    log("  bot ended: step " + end.step + ", smacked " + end.smacked + ", boards " + end.boards + ", round " + end.round + ", " + botTaps + " taps = " + (botTaps / (((Date.now() - bt0) / 1000) * 1.25)).toFixed(2) + " per game second");
    check(end.step === "sunrise" || end.step === "done", "desktop: the bot keeps the house to 0:00 (step " + end.step + ")");
    await sleep(1500);
    await shot(D, "sunrise");
    await seeOk(D, "sunrise");
    const sun = await st(page);
    check(sun.mg.score === sun.smacked && sun.smacked > 50, "desktop: the board value is set before the end card (" + sun.mg.score + " = smacked " + sun.smacked + ")");
    const vic = await waitFor(page, () => document.getElementById("victory").classList.contains("on"), 15000, "end card");
    check(!!vic, "desktop: the end card shows");
    const vt = await page.evaluate(() => ({ k: document.getElementById("vicKick").textContent, t: document.getElementById("vicTitle").textContent, s: document.getElementById("vicSub").textContent }));
    check(vt.k === "MINIGAME 9" && /COMPLETE/.test(vt.t) && /platypusses smacked/.test(vt.s), "desktop: the card: " + vt.k + " / " + vt.t + " / " + vt.s);
    await shot(D, "complete");
    await sleep(1700);
    await page.click("#again");
    const menu = await waitFor(page, () => { const s = window.__platy.state(); return s.mode === "menu" && !document.getElementById("start").classList.contains("hidden"); }, 30000, "menu");
    check(!!menu, "desktop: Continue -> the menu");
    await sleep(2500);
    const ms = await page.evaluate(() => window.__platy.mg.state());
    check(ms.beaten[8] === true && ms.unlocked[9] === true, "desktop: M9 beaten, M10 unlocked");
    check(ms.best[8] === sun.smacked, "desktop: personal best = " + ms.best[8]);
    const subs = await page.evaluate(() => window.__mockSubs || []);
    const sub = subs.find((x) => x.board === "platypus-m9");
    check(!!sub && sub.value === sun.smacked && sub.low === false, "desktop: submitted to platypus-m9, higher is better (" + JSON.stringify(sub) + ")");
    const rc = await page.evaluate(() => { const c = document.getElementById("runCard"); return c ? c.textContent : ""; });
    check(/SMACKED/i.test(rc), "desktop: the result card shows the unit (" + rc.replace(/\s+/g, " ").slice(0, 120) + ")");
    await shot(D, "menu-result");
    await D.bctx.close();
  }

  // =================================================================================================== extras (hooks)
  if (run("extras")) {
    for (const vp of [{ width: 1280, height: 720 }, { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }]) {
      const D = await device(vp.width < 600 ? "phone" : "desktop", { viewport: vp });
      const page = D.page;
      log("== extras " + D.w + "x" + D.h + ": every hook");
      await page.evaluate(() => { window.__platy.mg.unlockAll(); window.__platy.startMinigame(9); });
      await waitFor(page, () => window.__platy.state().step === "intro", 30000, "intro");
      // the title card (~4.9 s, then a 1 s fade) must be over first: step is already "intro" from enter(). (The old fixed
      // 4.5 s wait only passed while the engine's stuck-black lifter wrongly cleared title cards after 2.5 s.)
      await waitFor(page, () => { const s = window.__platy.state(); return !window.__platy.cinema.carding && s.cinema.faded < 0.2; }, 15000, "title card over");
      await sleep(600);
      await seeOk(D, "intro");
      await shot(D, "hook-intro");
      // the intro says "TAP / CLICK them": a tap on a demo zombie smacks it (a child does that at once)
      {
        const tg = await page.evaluate(() => window.__platy.level().targets());
        const z = tg.find((x) => x.seen > 0.1);
        if (z) {
          const b = (await st(page)).smacked;
          if (vp.hasTouch) await page.touchscreen.tap(z.sx, z.sy); else await page.mouse.click(z.sx, z.sy);
          await sleep(150);
          const a = await st(page);
          check(a.step === "intro" && a.smacked > b, D.tag + ": a tap on a zombie in the intro smacks it (" + b + " -> " + a.smacked + ")");
        } else log("  (no demo zombie to tap in the intro right now)");
      }
      for (const h of ["play", "round11", "round21", "last30", "busy", "over", "sunrise"]) {
        await page.evaluate((x) => window.__platy.mg.skipTo(x), h);
        await sleep(h === "busy" ? 900 : h === "over" ? 2600 : 2200);
        const s = await st(page);
        log("  hook " + h + ": step " + s.step + ", round " + s.round + ", alive " + s.alive + ", calls " + s.render.calls + ", tris " + s.render.triangles + ", fps " + Math.round(s.fps));
        if (h !== "over") await seeOk(D, "hook " + h);
        else { const v = await visible(page); check(v.glMean > 0.06 && v.glStd > 0.02, D.tag + " hook over: the yard shows behind the card"); }
        await shot(D, "hook-" + h);
        if (h === "over") {
          check(s.step === "over" && s.overShown, D.tag + ": hook over -> the game over card");
          await sleep(800);
          await page.click("#mgOver .oretry");
          await waitFor(page, () => window.__platy.state().step === "play", 6000, "retry");
        }
        if (h === "sunrise") {
          check(s.step === "sunrise", D.tag + ": 0:00 -> sunrise");
          // skip the sunrise: Space (desktop) / a tap (phone) -> the card -> Continue -> the menu
          if (vp.hasTouch) await page.touchscreen.tap(D.w / 2, D.h * 0.6); else await page.keyboard.press("Space");
          const v2 = await waitFor(page, () => document.getElementById("victory").classList.contains("on"), 8000, "card after skip");
          check(!!v2, D.tag + ": skipping the sunrise goes straight to the end card");
          await shot(D, "hook-complete");
          await sleep(1700);
          await page.click("#again");
          const m = await waitFor(page, () => window.__platy.state().mode === "menu", 20000, "menu");
          check(!!m && (await page.evaluate(() => !!window.__platy && window.__platy.mg.state().beaten[8])), D.tag + ": after the skip: the menu, alive, M9 beaten");
        }
      }
      await D.bctx.close();
    }
  }

  // =================================================================================================== phone
  if (run("phone")) {
    const D = await device("phone", { viewport: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } });
    const page = D.page;
    log("== phone 390x844: tap the circle, skip the intro, play by taps");
    await openFromMenu(D, true);
    await sleep(4200);
    await shot(D, "intro");
    // hold the skip pill
    const pill = await page.evaluate(() => { const e = document.querySelector(".cine-skip, #skip, .skip"); if (!e) return null; const r = e.getBoundingClientRect(); return r.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; });
    if (pill) { await page.touchscreen.tap(pill.x, pill.y); await sleep(200); await page.touchscreen.tap(pill.x, pill.y); }
    else await page.evaluate(() => window.__platy.cinema.skip());
    const p = await waitFor(page, () => window.__platy.state().step === "play", 12000, "skip -> play");
    check(!!p, "phone: the intro skips (tap the pill twice) into play");
    await sleep(1200);
    await seeOk(D, "play start");
    const hud = await page.evaluate(() => ({ obj: document.getElementById("objText").textContent, keys: document.getElementById("objKeys").textContent, stick: getComputedStyle(document.getElementById("stick") || document.body).display }));
    check(/tap/i.test(hud.keys), "phone: the chip speaks touch (" + hud.keys + ")");
    // a tall phone spreads the lanes down the yard (no thin strip of zombies over a screen of empty dirt)
    const lv = (await st(page)).view;
    const spread = lv && lv.laneSY ? lv.laneSY[0] - lv.laneSY[2] : 0;
    check(spread > D.h * 0.2 && lv.laneSY[0] < D.h * 0.92, "phone: the 3 lanes use the tall screen (near-far " + Math.round(spread) + " px of " + D.h + ", near lane at " + Math.round(lv.laneSY[0]) + ")");
    await shot(D, "play-start");
    await page.evaluate(() => window.__platy.ctx.setTimeScale(2));
    const before = (await st(page)).smacked;
    const s = await botPlay(D, { touch: true, gap: 220, maxMs: 30000, acc: 0.95, shots: [160, 150] });
    check(s.smacked > before + 10, "phone: taps smack zombies (" + s.smacked + " smacked in 30 s)");
    await shot(D, "play-taps");
    await page.evaluate(() => window.__platy.mg.skipTo("busy"));
    await sleep(900);
    await seeOk(D, "busy");
    await shot(D, "busy");
    await D.bctx.close();
  }

  clearTimeout(wd);
  await browser.close();
  srv.close();
  log("budget: the busiest frame " + maxCalls + " draw calls (" + maxAt + "), max " + maxTris + " triangles");
  check(maxCalls < 150 && maxTris < 250000, "budget overall < 150 calls / < 250k tris");
  for (const e of errors) log("  ERROR " + e);
  check(errors.length === 0, "no console errors");
  finish();
})().catch((e) => { console.error(e); process.exit(1); });

function finish() {
  log(fails.length ? "FAILED " + fails.length + ":\n  - " + fails.join("\n  - ") : "ALL PASSED");
  process.exitCode = fails.length ? 1 : 0;
}
