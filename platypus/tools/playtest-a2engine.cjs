// playtest-a2engine.cjs - AREA 2 engine (AREA2.md Part A): the menu section, the unlock rules, the chain 18 -> 19 -> 20,
// boards 21-23, the hero look on and off. Works on the stubs and on the real levels (it only plays the placeholder way
// when a level is still a stub; for real levels it uses __platy.markA2Win-free paths: progress.beat directly).
//   node tools/playtest-a2engine.cjs        Screenshots: tools/shots/a2engine-*.png
const http = require("http"), fs = require("fs"), path = require("path");
const puppeteer = require(path.join(__dirname, "..", "..", "node_modules", "puppeteer"));
const SITE = path.join(__dirname, "..", "..");
const SHOTS = path.join(__dirname, "shots");
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".json": "application/json" };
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

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const srv = await serve();
  const URL0 = "http://127.0.0.1:" + srv.address().port + "/platypus/";
  const browser = await puppeteer.launch({ headless: true, defaultViewport: { width: 1280, height: 720 },
    args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required", "--mute-audio"] });
  const wd = setTimeout(async () => { log("WATCHDOG"); try { await browser.close(); } catch (_) {} process.exit(2); }, 300000);
  const errors = [];
  try {
    const page = await browser.newPage();
    await page.setRequestInterception(true);
    page.on("request", (r) => { if (r.url().startsWith("https://relay.platyfy.com")) { if (r.url().includes("/api/platypus/")) r.respond({ status: 404, headers: { "Access-Control-Allow-Origin": "*" }, body: "{}" }); else r.abort("internetdisconnected"); } else r.continue(); });
    page.on("pageerror", (e) => errors.push("pageerror: " + (e.stack || e.message || e)));
    page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|ERR_INTERNET_DISCONNECTED|net::/.test(m.text())) errors.push("console: " + m.text()); });
    await page.goto(URL0, { waitUntil: "load" });
    await page.waitForFunction(() => window.__platy && !document.getElementById("levelBtn").disabled, { timeout: 60000 });
    await page.evaluate(() => window.__platy.save.ready());
    await sleep(300);
    const P = (fn, a) => page.evaluate(fn, a);
    const locked = () => P(() => [18, 19, 20].map((n) => document.getElementById("lvl" + n).classList.contains("locked")));

    // ---- section + fresh save
    const sec = await P(() => ({ s: !!document.getElementById("pageA2"), n: document.querySelectorAll("#a2s button.lvl").length, soon: !!document.querySelector("#a2s .a2soon"),
      tip: document.getElementById("a2Tip").textContent, el: window.__platy.ui.el.lvl.length }));
    check(sec.s && sec.n === 3 && sec.soon && sec.el === 20, "AREA 2 section: 3 level circles + a SOON disc; ui.el.lvl has 20 circles");
    check(/Level 17 /.test(sec.tip), "fresh save: tip says beat Level 17 (" + sec.tip + ")");
    check((await locked()).every(Boolean), "fresh save: 18-20 locked");
    check(!(await P(() => window.__platy.startLevel(18))), "startLevel(18) refused while locked");

    // ---- the 17.5 ending (16 secret) alone does NOT open Area 2 (owner 2026-12-09: it is Level 17 now)
    await P(() => { const p = window.__platy.progress; for (let n = 1; n <= 16; n++) p.beat(n); p.setEnding(16, "secret"); window.__platy.ui.showMenu(p); });
    await sleep(300);
    check((await locked()).every(Boolean), "1-16 beaten + Level 17.5: Area 2 still locked");

    // ---- beating Level 17 opens Area 2 Level 1 only; the main chain still tops out at 17
    await P(() => { const p = window.__platy.progress; p.beat(17); window.__platy.ui.showMenu(p); });
    await sleep(300);
    const l1 = await locked();
    check(!l1[0] && l1[1] && l1[2], "Level 17 beaten: Area 2 Level 1 open, 2 and 3 locked (" + l1 + ")");
    check(await P(() => window.__platy.progress.unlocked === 17 && window.__platy.progress.isUnlocked(17)), "the main chain still tops out at 17");
    await P(() => document.getElementById("pageA2").scrollIntoView({ block: "center" }));
    await sleep(700);
    await page.screenshot({ path: path.join(SHOTS, "a2engine-menu.png") });

    // ---- play Area 2 Level 1 (stub or real) to its title, check the hero look, then win it via the engine
    const started = await P(() => window.__platy.startLevel(18));
    check(started, "startLevel(18) accepted");
    const running = await page.waitForFunction(() => { const s = window.__platy.state(); return s.mode === "level" && s.levelN === 18 && s.running; }, { timeout: 90000 }).then(() => true, () => false);
    check(running, "Area 2 Level 1 is running");
    await sleep(2500);
    const leaf = await P(() => !!window.__platy.platypus.group.getObjectByName("a2leaf"));
    check(leaf, "the hero wears his leaf in Area 2");
    await page.screenshot({ path: path.join(SHOTS, "a2engine-l18.png") });
    // finish through the engine like any level does: ctx.markWon + complete (no level internals needed)
    await P(() => { window.__platy.ctx.markWon(); window.__platy.ctx.complete(); });
    const back = await page.waitForFunction(() => window.__platy.state().mode === "menu", { timeout: 60000 }).then(() => true, () => false);
    check(back, "back on the menu after Area 2 Level 1");
    await sleep(3200);
    const after = await P(() => ({ b: window.__platy.progress.isBeaten(18), u19: window.__platy.progress.isUnlocked(19), u20: window.__platy.progress.isUnlocked(20),
      leaf: !!window.__platy.platypus.group.getObjectByName("a2leaf"), un: window.__platy.progress.unlocked, b21: window.__platy.progress.best(21), b18: window.__platy.progress.best(18) }));
    check(after.b && after.u19 && !after.u20, "18 beaten -> 19 open, 20 still locked");
    check(!after.leaf, "the leaf is gone after leaving");
    check(after.un === 17, "the main chain is untouched (unlocked = " + after.un + ")");
    check(after.b18 === 0, "Area 2 never writes board 18 (the 'Level 17' board): best(18) = " + after.b18 + ", best(21) = " + after.b21);
    await page.screenshot({ path: path.join(SHOTS, "a2engine-after18.png") });

    // ---- 19 -> 20, and 20 opens nothing
    await P(() => { const p = window.__platy.progress; p.beat(19); window.__platy.ui.showMenu(p); });
    check(await P(() => window.__platy.progress.isUnlocked(20)), "19 beaten -> 20 open");
    const r20 = await P(() => window.__platy.progress.beat(20));
    check(r20 === 0, "beating 20 unlocks nothing (Level 4 is SOON)");

    // ---- boards: tabs 19-21 labelled A2
    const tabs = await P(() => { window.__platy.ui.openBoards && window.__platy.ui.openBoards(19); return Array.from(document.querySelectorAll("#boards .btab")).filter((b) => +b.dataset.n < 100).map((b) => b.textContent); });
    check(tabs.length === 21 && /A2/.test(tabs[18]) && /A2/.test(tabs[20]), "board tabs: 21 (" + tabs.slice(17).join(" ") + ")");
    await sleep(500);
    await page.screenshot({ path: path.join(SHOTS, "a2engine-boards.png") });
  } catch (e) {
    fails.push("exception: " + (e.stack || e));
  }
  for (const e of errors) check(false, e.slice(0, 300));
  clearTimeout(wd);
  await browser.close(); srv.close();
  log(fails.length ? "FAILED " + fails.length : "ALL OK");
  process.exit(fails.length ? 1 : 0);
})();
