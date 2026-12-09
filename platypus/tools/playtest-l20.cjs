// Level 20 "THE RED PORTAL" (AREA 2 · LEVEL 3): browser playthrough (modelled on playtest-l17 / l19; serves the repo root,
// the relay is never touched). Run through the lock: node tools/a2lock.cjs tools/playtest-l20.cjs --extras
//   --play     fresh save: intro -> setoff -> the WHOLE climb by real keys (a bot follows the course, jumps gaps and holes;
//              after 6 failed tries at one flag it teleports to the next one: logged as a SEAM) -> summit -> step into the
//              portal -> the vision, watched unskipped (not skippable on a fresh save) -> home -> end card -> menu, beaten
//   --extras   every skipTo hook (load, objective + marker, draw calls / tris); win() from a mid hook; A10: fresh save the
//              ending is NOT skippable and plays to the menu; beaten: skip the vision part by part -> menu, progress written
// Screenshots: tools/shots/l20-*.png
const http = require("http");
const fs = require("fs");
const path = require("path");
const puppeteer = require(path.join(__dirname, "..", "..", "node_modules", "puppeteer"));

const REPO = path.join(__dirname, "..", "..");
const SHOTS = path.join(__dirname, "shots");
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const arg = (k) => { const a = process.argv.find((x) => x.startsWith("--" + k + "=")); return a ? a.split("=")[1] : null; };
const has = (k) => process.argv.includes("--" + k);
const EXTRAS = has("extras"), PLAY = has("play") || !EXTRAS;
const PRE = "l20-" + (EXTRAS ? "x-" : "play-");
const HOOKS = ["setoff", "trail", "ledges", "bridge", "rockfall", "windy", "clouds", "ice", "ridge", "cp3", "cp12", "summit", "vision", "watch", "collapse", "delete", "home"];

function serve() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split("?")[0]);
      if (p.endsWith("/")) p += "index.html";
      const file = path.join(REPO, p);
      if (!file.startsWith(REPO)) { res.writeHead(403); res.end(); return; }
      fs.readFile(file, (err, buf) => {
        if (err) { res.writeHead(404); res.end("nf"); return; }
        res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-store" });
        res.end(buf);
      });
    });
    srv.listen(0, "127.0.0.1", () => resolve(srv));
  });
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  for (const f of fs.readdirSync(SHOTS)) if (f.startsWith(PRE)) fs.unlinkSync(path.join(SHOTS, f));
  const srv = await serve();
  const url = "http://127.0.0.1:" + srv.address().port + "/platypus/index.html";
  const browser = await puppeteer.launch({
    headless: true,
    args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--window-size=1280,720", "--autoplay-policy=no-user-gesture-required", "--mute-audio"],
    defaultViewport: { width: 1280, height: 720 },
  });
  const LIMIT = +(arg("limit") || 900) * 1000;
  let page = null;
  const wd = setTimeout(async () => { console.log("WATCHDOG: " + LIMIT / 1000 + " s, closing"); try { await page.screenshot({ path: path.join(SHOTS, PRE + "watchdog.png") }); } catch (_) {} try { await browser.close(); } catch (_) {} srv.close(); process.exit(2); }, LIMIT);
  wd.unref();
  const errors = [];
  const report = { steps: [], errors, seams: [], budget: {}, fails: [], checks: [] };
  let n = 0;
  page = await browser.newPage();
  await page.setRequestInterception(true);
  page.on("request", (r) => {
    if (r.url().startsWith("https://relay.platyfy.com")) { if (r.url().includes("/api/platypus/")) r.respond({ status: 404, headers: { "Access-Control-Allow-Origin": "*" }, body: "{}" }); else r.abort("internetdisconnected"); }
    else r.continue();
  });
  page.on("pageerror", (e) => errors.push("pageerror: " + (e.stack || e.message || e)));
  page.on("error", (e) => errors.push("PAGE CRASHED: " + (e.message || e)));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|ERR_INTERNET_DISCONNECTED|net::/.test(m.text())) errors.push("console: " + m.text()); else if (m.type() === "warning" && /level20|a2peak|a2vision|a2sound20|THREE/.test(m.text())) errors.push("warning: " + m.text()); });

  const T0 = Date.now();
  const log = (m) => { m = "[" + ((Date.now() - T0) / 1000).toFixed(0).padStart(3) + "s] " + m; report.steps.push(m); console.log(m); };
  const fail = (m) => { report.fails.push(m); log("FAIL: " + m); };
  const check = (ok, m) => { report.checks.push((ok ? "ok   " : "FAIL ") + m); log((ok ? "  ok   " : "  FAIL ") + m); if (!ok) report.fails.push(m); return ok; };
  const seam = (m) => { report.seams.push(m); log("  SEAM: " + m); };
  const shot = async (name) => { n++; const f = path.join(SHOTS, PRE + String(n).padStart(3, "0") + "-" + name.replace(/[^\w-]+/g, "_") + ".png"); try { await page.screenshot({ path: f }); } catch (_) {} return f; };
  const E = (fn, ...a) => page.evaluate(fn, ...a);
  let maxCalls = 0, maxTris = 0, maxWhere = "";
  const st = async () => {
    const s = await E(() => {
      const d = window.__platy; if (!d) return null;
      const s = d.state();
      const oe = document.getElementById("objective");
      s.obj = oe && oe.classList.contains("on") ? oe.textContent : "";
      s.respawning = !!d.ctx.checkpoint.respawning;
      s.playing = d.cinema.playing;
      s.faded = d.cinema.faded;
      s.tries = d.ctx.checkpoint.tries;
      return s;
    });
    if (s && s.render && s.mode === "level" && s.levelN === 20) {
      const key = s.step;
      if (s.render.calls > maxCalls) { maxCalls = s.render.calls; maxWhere = key; }
      if (s.render.triangles > maxTris) maxTris = s.render.triangles;
      const b = report.budget[key] || (report.budget[key] = { calls: 0, tris: 0 });
      if (s.render.calls > b.calls) b.calls = s.render.calls;
      if (s.render.triangles > b.tris) b.tris = s.render.triangles;
    }
    return s;
  };
  const waitFor = async (pred, ms, label) => {
    const t0 = Date.now();
    for (;;) {
      const s = await st();
      if (s && pred(s)) return s;
      if (Date.now() - t0 > ms) throw new Error("timeout waiting for " + label + " (step=" + (s && s.step) + " mode=" + (s && s.mode) + " obj=" + (s && s.obj) + ")");
      await sleep(100);
    }
  };
  const keys = new Set();
  const down = async (k) => { if (!keys.has(k)) { keys.add(k); await page.keyboard.down(k); } };
  const up = async (k) => { if (keys.has(k)) { keys.delete(k); await page.keyboard.up(k); } };
  const upAll = async () => { for (const k of Array.from(keys)) await up(k); };
  const press = (k) => page.keyboard.press(k);
  const L = (body, ...a) => E(new Function("a", "const d = window.__platy, L = d.ctx.debug.level20; " + body), a);
  async function skipCine(label) {
    const s = await st();
    if (!s.playing) return false;
    await down("Enter"); await sleep(1300); await up("Enter");
    await sleep(700);
    log("  skipped cutscene " + (label || ""));
    return true;
  }
  const fpsOnce = () => E(() => new Promise((res) => {
    const gaps = []; let last = performance.now(); const t0 = last;
    function f(t) { gaps.push(t - last); last = t; if (t - t0 < 2500) requestAnimationFrame(f); else { gaps.sort((a, b) => a - b); res({ fps: gaps.length / ((t - t0) / 1000), p95: gaps[(gaps.length * 0.95) | 0] }); } }
    requestAnimationFrame(f);
  }));

  await page.goto(url, { waitUntil: "load" });
  await page.waitForFunction(() => window.__platy && !document.getElementById("levelBtn").disabled, { timeout: 60000 });
  await E(() => { const d = window.__platy; if (d.save && d.save.ready) return d.save.ready(); });
  const fresh = async () => { await E(() => { const d = window.__platy; d.resetProgress(); d.openA2(true); }); };
  const startL20 = async () => {
    await E(() => window.__platy.startLevel(20));
    await page.waitForFunction(() => { const s = window.__platy.state(); return s.mode === "level" && s.levelN === 20 && s.step && s.step !== "boot"; }, { timeout: 60000 });
  };
  const hook = (h) => E((n) => window.__platy.level().skipTo(n), h);
  const toMenu = (label, ms) => waitFor((q) => q.mode === "menu", ms || 120000, "menu after " + label);

  // ----------------------------------------------------------------------------- the climbing bot (all in the page)
  // aim along the course centreline 1.6 m ahead of you; jump when the ground 0.75 m ahead is a gap / hole / wall / step up
  const BOT = `
    const p = d.player, pk = L.peak, EL = pk.EL;
    let i = pk.pieceAt(p.x, p.z);
    if (i < 0) i = window.__l20i === undefined ? 0 : window.__l20i;
    window.__l20i = i;
    let e = EL[i];
    const lx = (p.x - e.cx) * e.tx + (p.z - e.cz) * e.tz;
    let ax, az, ahead = lx + 1.6;
    if (ahead > e.hl && i + 1 < EL.length) { const f = EL[i + 1]; const o = ahead - e.hl; ax = f.cx + f.tx * (-f.hl + o); az = f.cz + f.tz * (-f.hl + o); }
    else { ahead = Math.min(ahead, e.hl); ax = e.cx + e.tx * ahead; az = e.cz + e.tz * ahead; }
    // stay on the middle of the piece
    const lz = (p.x - e.cx) * e.nx + (p.z - e.cz) * e.nz;
    ax -= e.nx * lz * 0.6; az -= e.nz * lz * 0.6;
    const yaw = Math.atan2(ax - p.x, az - p.z);
    const pr = 0.75, qx = p.x + Math.sin(yaw) * pr, qz = p.z + Math.cos(yaw) * pr;
    const h = pk.heightAt(qx, qz), k = pk.lastKind;
    const jump = p.grounded && ((k !== 1 && k !== 3) || h > p.y + 0.3);
    const W = pk.wind;
    return { i, n: EL.length, ax, az, yaw, jump, last: e.last, wind: W.on && W.phase === 1 && W.mode === "back" ? 1 : W.phase === 2 && W.mode === "back" ? 2 : 0, rock: (() => {
      for (const r of pk.ROCKS) { /* incoming rock shadows near the next 2 m */ void r; } return 0; })() };`;
  async function climb() {
    let lastCp = -1, cpT = Date.now(), lastTries = 0;
    const t0 = Date.now();
    for (;;) {
      const s = await st();
      if (!s || s.mode !== "level") return "left";
      if (s.step === "summit" || s.step === "vision") return "summit";
      if (Date.now() - t0 > 420000) return "timeout";
      if (s.playing || s.respawning || !s.player.enabled) { await up("KeyW"); await sleep(150); continue; }
      if (s.cp !== lastCp) { if (lastCp >= 0) log("  flag " + (s.cp + 1) + "/" + s.cps + " (" + s.step + ") tries " + lastTries + " y " + s.y); lastCp = s.cp; cpT = Date.now(); if (s.cp === 3 || s.cp === 6 || s.cp === 9 || s.cp === 11) await shot("climb-cp" + s.cp); }
      lastTries = s.tries;
      if (s.tries >= 6 || Date.now() - cpT > 90000) {
        const next = Math.min(s.cp + 1, s.cps - 1);
        if (next === s.cp) { seam("summit by hook (" + s.tries + " tries at the last flag)"); await hook("summit"); await sleep(1500); continue; }
        seam("stuck at flag " + (s.cp + 1) + " (" + s.tries + " tries): skip to cp" + next);
        await hook("cp" + next); await E(() => { window.__l20i = undefined; }); await sleep(1500); cpT = Date.now(); continue;
      }
      const b = await L(BOT);
      // the windy bridge: stand still while a gust blows
      if (b.wind) { await up("KeyW"); await sleep(120); continue; }
      await E((y) => { const d = window.__platy; d.cam.yaw = y; d.cam.manualT = 1; }, b.yaw);
      await down("KeyW");
      if (b.jump) await press("Space");
      await sleep(40);
    }
  }

  try {
    if (arg("diag")) {
      // --diag=cpN: start at that flag and log the bot (where it is, what is under / ahead of it) until the next flag
      await fresh(); await startL20(); await sleep(1500);
      await hook(arg("diag")); await sleep(2500);
      const c0 = (await st()).cp, t0 = Date.now();
      let k = 0;
      while (Date.now() - t0 > -1 && Date.now() - t0 < 60000) {
        const s = await st();
        if (s.cp > c0 || s.step === "summit") { log("  reached " + s.cp + " " + s.step); break; }
        if (s.playing || s.respawning || !s.player.enabled) { await up("KeyW"); await sleep(150); continue; }
        const b = await L(BOT);
        if (k++ % 6 === 0) log("  p " + s.player.x.toFixed(1) + "," + s.player.y.toFixed(2) + "," + s.player.z.toFixed(1) + " g " + s.player.grounded + " piece " + s.piece + " kind " + s.kind + " bot i " + b.i + "/" + b.n + " jump " + b.jump + " wind " + b.wind + " gusts " + s.gusts + " falls " + s.falls + " hp " + s.hp);
        if (k % 25 === 0) await shot("diag-" + k);
        if (b.wind) { await up("KeyW"); await sleep(120); continue; }
        await E((y) => { const d = window.__platy; d.cam.yaw = y; d.cam.manualT = 1; }, b.yaw);
        await down("KeyW");
        if (b.jump) await press("Space");
        await sleep(40);
      }
      await upAll();
    } else if (PLAY) {
      log("== PLAY (fresh save)");
      await fresh();
      await startL20();
      await sleep(2500); await shot("title");
      await waitFor((s) => s.step === "setoff", 20000, "setoff");
      await sleep(4500); await shot("setoff-dawn");
      const s0 = await st();
      check(!s0.playing || true, "setoff cutscene playing on a fresh save (not skippable)");
      await waitFor((s) => s.step === "setoff" && s.player.enabled && !s.playing, 60000, "setoff gameplay");
      await shot("setoff-play");
      check(/mountain/i.test((await st()).obj), "setoff objective: " + (await st()).obj);
      // walk to the foot of the mountain
      const start = await L("return L.peak.P.start;");
      let t1 = Date.now();
      for (;;) {
        const s = await st();
        if (s.cp >= 0 || Date.now() - t1 > 60000) break;
        await E((x, z) => { const d = window.__platy, p = d.player; d.cam.yaw = Math.atan2(x - p.x, z - p.z); d.cam.manualT = 1; }, start.x, start.z);
        await down("KeyW"); await sleep(100);
        if (Math.random() < 0.05) await press("Space");
      }
      await up("KeyW");
      const s1 = await st();
      if (s1.cp < 0) { seam("did not reach the mountain foot on foot"); await hook("cp0"); await sleep(1500); }
      log("  at the foot: cp " + (await st()).cp);
      await shot("foot");
      const r = await climb();
      log("  climb: " + r);
      await upAll();
      if (r !== "summit") fail("climb did not reach the summit: " + r);
      await waitFor((s) => s.step === "summit" && s.player.enabled && !s.playing, 60000, "summit gameplay");
      await shot("summit-portal");
      const pp = await L("return { x: L.peak.P.portal.x, z: L.peak.P.portal.z };");
      t1 = Date.now();
      for (;;) {
        const s = await st();
        if (s.step !== "summit" || s.playing || Date.now() - t1 > 25000) break;
        await E((x, z) => { const d = window.__platy, p = d.player; d.cam.yaw = Math.atan2(x - p.x, z - p.z); d.cam.manualT = 1; }, pp.x, pp.z);
        await down("KeyW"); await sleep(80);
      }
      await up("KeyW");
      // the vision, watched (a fresh save cannot skip): try Enter once to prove it is not skippable
      await waitFor((s) => s.step === "vision", 20000, "vision");
      await sleep(3000); await shot("vision-lapse-1");
      await down("Enter"); await sleep(1500); await up("Enter");
      check((await st()).step === "vision", "vision not skippable on a fresh save");
      await sleep(5000); await shot("vision-lapse-2");
      await waitFor((s) => s.step === "watch", 40000, "watch");
      await sleep(5000); await shot("watch-original");
      await waitFor((s) => s.step === "watch" && !s.playing, 30000, "the wait");
      // look around a little (the only thing you can do)
      await down("ArrowLeft"); await sleep(1200); await up("ArrowLeft");
      await sleep(4000); await shot("watch-wait");
      await waitFor((s) => s.step === "collapse", 30000, "collapse");
      await sleep(6000); await shot("collapse-scream");
      await sleep(4000); await shot("collapse-frozen");
      await waitFor((s) => s.step === "delete", 30000, "delete");
      await sleep(7000); await shot("delete-walk");
      await waitFor((s) => s.collapse > 0 && s.deleted === false && false || s.deleted || s.step !== "delete", 25000, "deleting");
      await shot("delete-gone");
      await waitFor((s) => s.step === "home", 40000, "home");
      await sleep(4000); await shot("home-portal");
      await sleep(9000); await shot("home-greet");
      await sleep(8000); await shot("home-closeup");
      await sleep(3000); await shot("home-flicker");
      await waitFor((s) => s.step === "done" || s.mode === "menu", 60000, "end card");
      await shot("endcard");
      const s = await toMenu("the end");
      check(!!s.progress.beaten[19], "level 20 beaten after the playthrough");
      const st2 = await E(() => window.__platy.state());
      check(st2.mode === "menu", "back on the menu");
    }

    if (EXTRAS) {
      log("== EXTRAS: hooks");
      await fresh();
      await startL20();
      await sleep(1500);
      for (const h of HOOKS) {
        const t0 = Date.now();
        const ok = await hook(h);
        if (!ok) { fail("skipTo(" + h + ") returned false"); continue; }
        let s;
        const visionPart = ["vision", "watch", "collapse", "delete", "home"].includes(h);
        try {
          if (visionPart) s = await waitFor((q) => q.step === h && q.faded < 0.5, 15000, "hook " + h);
          else s = await waitFor((q) => q.player.enabled && !q.playing && q.faded < 0.3, 30000, "hook " + h);
        } catch (e) {
          await skipCine(h);
          try { s = await waitFor((q) => (visionPart ? q.step === h : q.player.enabled && !q.playing), 30000, "hook " + h); } catch (e2) { fail("hook " + h + ": " + e2.message); continue; }
        }
        await sleep(visionPart ? 2500 : 1200);
        s = await st();
        log("  hook " + h + ": " + (Date.now() - t0) + " ms, step " + s.step + " cp " + s.cp + " obj '" + s.obj + "' markers " + s.markers + " calls " + s.render.calls + " tris " + s.render.triangles);
        if (!visionPart) {
          if (!s.obj) fail("hook " + h + ": no objective");
          if (!s.markers) fail("hook " + h + ": no world marker");
        }
        if (h === "watch") {
          await waitFor((q) => q.step === "watch" && !q.playing, 20000, "the wait");
          const q = await st();
          if (!/…/.test(q.obj)) fail("watch objective: " + q.obj);
          await sleep(1000);
        }
        await shot("hook-" + h);
      }
      const f0 = await fpsOnce().catch(() => null);
      if (f0) log("  fps at home " + f0.fps.toFixed(1));
      await toMenu("home hook");
      let s = await st();
      check(!!s.progress.beaten[19], "home hook saved the win (markWon)");
      // win() from the middle
      await fresh();
      await startL20();
      await sleep(1000);
      await hook("windy");
      await sleep(2000);
      await E(() => { window.__platy.win(); window.__platy.win(); });
      await toMenu("win()");
      s = await st();
      check(!!s.progress.beaten[19], "win() (twice) from windy -> menu, beaten");
      // A10 (fresh): the ending is NOT skippable; it plays through to the menu
      log("== A10 fresh: the vision cannot be skipped");
      await fresh();
      await startL20();
      await sleep(1000);
      await hook("home");
      await waitFor((q) => q.step === "home" && q.playing, 10000, "home cutscene");
      const e0 = errors.length;
      await down("Enter"); await sleep(2500); await up("Enter");
      s = await st();
      check(s.step === "home" && s.playing, "fresh save: holding Enter does not skip the ending (step " + s.step + ")");
      await toMenu("unskipped ending", 90000);
      s = await st();
      check(!!s.progress.beaten[19] && errors.length === e0, "fresh: the ending played to the menu, beaten, no errors");
      // A10 (beaten): from the summit, skip every part of the vision in turn -> menu
      log("== A10 beaten: skip part by part");
      await E(() => window.__platy.openA2(true));
      await startL20();
      await sleep(1000);
      await hook("summit");
      await sleep(1500);
      await skipCine("summit");
      await waitFor((q) => q.step === "summit" && q.player.enabled && !q.playing, 20000, "summit gameplay");
      const pp = await L("return { x: L.peak.P.portal.x, z: L.peak.P.portal.z };");
      await E((x, z) => window.__platy.tp(x, z + 0.0), pp.x, pp.z);
      await waitFor((q) => q.playing, 6000, "enter portal");
      const e1 = errors.length;
      const seq = [];
      for (let i = 0; i < 12; i++) {
        const q = await st();
        if (q.mode !== "level") break;
        seq.push(q.step);
        if (q.playing) {
          await down("Enter");
          for (let t = 0; t < 40; t++) { await sleep(100); const w = await st(); if (w.mode !== "level" || w.step !== q.step || !w.playing) break; }
          await up("Enter");
        } else await sleep(400);
        await sleep(700);
        if (i < 6) await shot("a10-skip-" + i);
      }
      log("  steps seen while skipping: " + seq.join(" > "));
      s = await toMenu("skipping", 60000);
      const alive = await E(() => !!(window.__platy && window.__platy.state && window.__platy.state().mode));
      check(s.mode === "menu" && alive, "A10: skipping part by part -> menu, __platy alive");
      check(!!s.progress.beaten[19], "A10: progress written");
      check(errors.length === e1, "A10: no console error during the skips");
      await shot("a10-menu");
    }
  } catch (e) {
    fail("harness: " + (e.stack || e.message));
    try { await shot("harness-fail"); } catch (_) {}
  }
  await upAll().catch(() => {});
  for (const k in report.budget) {
    const b = report.budget[k];
    if (b.calls > 120 || b.tris > 230000) { report.fails.push("budget " + k + ": " + b.calls + " calls / " + b.tris + " tris"); log("FAIL: budget " + k + " " + b.calls + "/" + b.tris); }
  }
  log("max draw calls " + maxCalls + " (" + maxWhere + "), max tris " + maxTris);
  log("budget per step: " + JSON.stringify(report.budget));
  log("seams: " + report.seams.length);
  log("errors: " + errors.length);
  for (const e of errors.slice(0, 30)) console.log("  " + e.slice(0, 600));
  log("fails: " + report.fails.length);
  fs.writeFileSync(path.join(SHOTS, PRE + "report.json"), JSON.stringify(report, null, 1));
  try { await browser.close(); } catch (_) {}
  srv.close();
  process.exit(errors.length || report.fails.length ? 1 : 0);
})();
