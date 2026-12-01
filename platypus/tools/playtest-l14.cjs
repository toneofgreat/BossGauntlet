// Level 14 "ANOTHER DAY": full browser playthrough (modelled on playtest-l13.cjs).
//   node tools/playtest-l14.cjs --play        wake .. portal with real keys (WASD, Space, E, L, 1-4, Enter), end card, main screen
//   node tools/playtest-l14.cjs --extras      every skipTo hook: objective, marker, draw calls / triangles; win(); the A10 check
//   node tools/playtest-l14.cjs --a10         only the A10 checks: on a fresh save the final cutscene can NOT be skipped
//                                             (it plays out to the menu); once beaten, each hold of Enter goes on to the
//                                             next of its three parts, the last one to the end card and the main screen
//   node tools/playtest-l14.cjs --from=ball / --only=hunt     start at / play just one beat
// The seam reads state and aims the camera; it only teleports (logged as a FALLBACK) when a walk gets stuck.
// Screenshots: tools/shots/l14-NNN-name.png. Serves the repo root like platyfy.com (/platypus/), the relay is offline.
const http = require("http");
const fs = require("fs");
const path = require("path");
const puppeteer = require(path.join(__dirname, "..", "..", "node_modules", "puppeteer"));

const SITE = path.join(__dirname, "..", "..");
const SHOTS = path.join(__dirname, "shots");
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".json": "application/json" };
const arg = (k) => { const a = process.argv.find((x) => x.startsWith("--" + k + "=")); return a ? a.split("=")[1] : null; };
const FROM = arg("from"), ONLY = arg("only"), PLAY = process.argv.includes("--play") || !!FROM || !!ONLY, EXTRAS = process.argv.includes("--extras"), A10 = process.argv.includes("--a10") || EXTRAS;
const PRE = "l14-" + (FROM ? FROM + "-" : ONLY ? ONLY + "-" : PLAY ? "" : EXTRAS ? "x-" : "a10-");
const BEATS = ["wake", "breakfast", "boats", "ball", "hunt", "feast", "sunset", "bed", "portal"];
const HOOKS = ["wake", "breakfast", "boats", "ball", "hunt", "feast", "sunset", "bed", "portal"];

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
  setTimeout(async () => { console.log("WATCHDOG: " + LIMIT / 1000 + " s, closing"); try { await page.screenshot({ path: path.join(SHOTS, PRE + "watchdog.png") }); } catch (_) {} try { await browser.close(); } catch (_) {} srv.close(); process.exit(2); }, LIMIT).unref();
  const errors = [];
  const report = { steps: [], errors, fallbacks: [], seamTeleports: [], budget: {}, fails: [] };
  let n = 0;
  page = await browser.newPage();
  await page.setRequestInterception(true);
  page.on("request", (r) => {
    if (r.url().startsWith("https://relay.platyfy.com")) { if (r.url().includes("/api/platypus/")) r.respond({ status: 404, headers: { "Access-Control-Allow-Origin": "*" }, body: "{}" }); else r.abort("internetdisconnected"); }
    else r.continue();
  });
  page.on("pageerror", (e) => errors.push("pageerror: " + (e.stack || e.message || e)));
  page.on("error", (e) => errors.push("PAGE CRASHED: " + (e.message || e)));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|ERR_INTERNET_DISCONNECTED|net::/.test(m.text())) errors.push("console: " + m.text()); });

  const T0 = Date.now();
  const log = (m) => { m = "[" + ((Date.now() - T0) / 1000).toFixed(0).padStart(3) + "s] " + m; report.steps.push(m); console.log(m); };
  const fail = (m) => { report.fails.push(m); log("FAIL: " + m); };
  const fallback = (m) => { report.fallbacks.push(m); log("FALLBACK: " + m); };
  const shot = async (name) => { n++; const f = path.join(SHOTS, PRE + String(n).padStart(3, "0") + "-" + name + ".png"); try { await page.screenshot({ path: f }); } catch (_) {} return f; };
  let maxCalls = 0, maxTris = 0, maxWhere = "";
  const st = async () => {
    const s = await page.evaluate(() => {
      const d = window.__platy; if (!d) return null;
      const s = d.state();
      s.obj = (document.getElementById("objective") || {}).textContent || "";
      s.playing = d.cinema.playing;
      s.faded = d.cinema.faded;
      s.grounded = d.player.grounded; s.swim = d.player.swimming; s.dive = d.player.diving; s.wet = d.player.inWater;
      s.worldName = d.world ? d.world.name : "";
      const L = d.ctx.debug.level14;
      if (L && s.levelN === 14) { const f = L.friend; s.pip = { x: f.x, z: f.z, b: f.behaviour }; }
      return s;
    });
    if (s && s.render && s.mode === "level") {
      if (s.render.calls > maxCalls) { maxCalls = s.render.calls; maxWhere = s.step; }
      if (s.render.triangles > maxTris) maxTris = s.render.triangles;
      const b = report.budget[s.step] || (report.budget[s.step] = { calls: 0, tris: 0 });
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
      if (Date.now() - t0 > ms) throw new Error("timeout waiting for " + label + " (step=" + (s && s.step) + " obj=" + (s && s.obj) + " action=" + (s && s.action) + ")");
      await sleep(100);
    }
  };
  const keys = new Set();
  const down = async (k) => { if (!keys.has(k)) { keys.add(k); await page.keyboard.down(k); } };
  const up = async (k) => { if (keys.has(k)) { keys.delete(k); await page.keyboard.up(k); } };
  const upAll = async () => { for (const k of Array.from(keys)) await up(k); };
  const press = (k) => page.keyboard.press(k);
  const aimAt = (x, z) => page.evaluate((x, z) => { const d = window.__platy, p = d.player; d.cam.yaw = Math.atan2(x - p.x, z - p.z); d.cam.manualT = 1.5; }, x, z);
  const tp = async (x, z, why) => { report.seamTeleports.push(why || ""); log("  seam tp -> " + x.toFixed(1) + "," + z.toFixed(1) + " (" + why + ")"); await page.evaluate((x, z) => window.__platy.tp(x, z), x, z); await sleep(300); };
  const E = (fn, ...a) => page.evaluate(fn, ...a);
  const L14 = (fnBody) => E(new Function("const d = window.__platy, L = d.ctx.debug.level14; " + fnBody));
  async function walk(target, o) {
    o = o || {};
    const stop = o.stop === undefined ? 0.5 : o.stop, tEnd = Date.now() + (o.timeout || 15000);
    let lastX = 1e9, lastZ = 1e9, lastT = Date.now(), jumps = 0, res = "timeout", detourT = 0, detourSide = 1;
    for (;;) {
      const s = await st();
      if (!s || (o.until && o.until(s))) { res = "until"; break; }
      const t = await target(s);
      if (!t) { res = "notarget"; break; }
      const d = Math.hypot(t.x - s.player.x, t.z - s.player.z);
      if (d < stop) { res = "ok"; break; }
      if (Date.now() > tEnd) break;
      if (Date.now() < detourT) {
        const a = Math.atan2(t.x - s.player.x, t.z - s.player.z) + detourSide * 1.35;
        await aimAt(s.player.x + Math.sin(a) * 3, s.player.z + Math.cos(a) * 3);
      } else await aimAt(t.x, t.z);
      await down("KeyW");
      if (o.each) await o.each(s, t, d);
      if (Math.hypot(s.player.x - lastX, s.player.z - lastZ) > 0.25) { lastX = s.player.x; lastZ = s.player.z; lastT = Date.now(); jumps = 0; }
      else if (s.player.enabled && Date.now() - lastT > 900 + jumps * 700) {
        if (jumps >= 7) { res = "stuck"; break; }
        jumps++;
        if (jumps >= 2 && !o.noDetour) { detourSide = jumps % 2 ? 1 : -1; detourT = Date.now() + 1300 + jumps * 250; lastT = Date.now() + 1200; }
        else if (!o.noJump) { await press("Space"); lastT = Date.now(); }
      }
      await sleep(50);
    }
    await up("KeyW");
    return res;
  }
  async function go(p, o, why) {
    const r = await walk(() => p, o);
    if (r === "stuck" || r === "timeout") {
      const s = await st();
      fallback("walk " + r + " to " + (why || JSON.stringify(p)) + " from " + s.player.x.toFixed(1) + "," + s.player.z.toFixed(1));
      await shot("stuck-" + (why || "walk").replace(/\W+/g, "_"));
      await tp(p.x, p.z, why);
    }
    return r;
  }
  async function skipCine(label) {
    const s = await st();
    if (!s.playing) return false;
    await down("Enter"); await sleep(1300); await up("Enter");
    await sleep(600);
    log("  skipped cutscene " + (label || ""));
    return true;
  }
  async function waitPlay(step, ms) { return waitFor((s) => s.step === step && s.player.enabled && !s.playing, ms || 25000, step + " playable"); }
  async function skipUntil(pred, ms, label) {
    const t0 = Date.now();
    for (;;) { const s = await st(); if (pred(s)) return s; if (s.playing) await skipCine(label); else await sleep(200); if (Date.now() - t0 > (ms || 30000)) throw new Error("timeout: " + label + " (step " + s.step + ")"); }
  }
  const waitAct = (re, ms, label) => waitFor((s) => re.test(s.action || ""), ms || 4000, label || String(re));
  const fpsOnce = () => page.evaluate(() => new Promise((res) => {
    const gaps = []; let last = performance.now(); const t0 = last;
    function f(t) { gaps.push(t - last); last = t; if (t - t0 < 2500) requestAnimationFrame(f); else { gaps.sort((a, b) => a - b); res({ fps: gaps.length / ((t - t0) / 1000), p95: gaps[(gaps.length * 0.95) | 0] }); } }
    requestAnimationFrame(f);
  }));

  await page.goto(url, { waitUntil: "load" });
  await page.waitForFunction(() => window.__platy && !document.getElementById("levelBtn").disabled, { timeout: 60000 });
  await E(() => { const d = window.__platy; if (d.save && d.save.ready) return d.save.ready(); });
  await E(() => { window.__platy.unlockAll(); });
  const startL14 = async () => {
    await E(() => window.__platy.startLevel(14));
    await page.waitForFunction(() => { const s = window.__platy.state(); return s.mode === "level" && s.levelN === 14; }, { timeout: 60000 });
  };

  // =========================================================================================== the beats
  async function playWake() {
    await waitFor((s) => s.step === "intro" || s.step === "wake", 30000, "recap");
    await sleep(4500); await shot("recap");
    await skipUntil((s) => s.step === "wake" && !s.playing && s.player.enabled, 40000, "recap + title + wake-up");
    await shot("wake");
    await walk(async () => { const s = await st(); return s.pip; }, { stop: 1.1, timeout: 10000, until: (q) => q.action === "Nuzzle" });
    await waitAct(/^Nuzzle$/, 5000);
    await press("KeyE");
    await sleep(2500); await shot("nuzzle");
    await skipUntil((s) => s.step === "breakfast" && s.player.enabled && !s.playing, 30000, "nuzzle");
  }
  async function deliver(kind) {
    const f = await L14("return L.day.P.fireLog;");
    await go({ x: f.x, z: f.z - 1.1 }, { stop: 0.8, timeout: 25000, until: (q) => q.action === "Put it on the leaf" }, "fire log");
    await waitAct(/^Put it on the leaf$/, 4000);
    await press("KeyE"); await sleep(500);
    const s = await st();
    log("  delivered " + kind + " -> " + s.breakfast + "/3");
    if (s.gameState && s.gameState.got.indexOf(kind) < 0) fail("breakfast: " + kind + " not delivered");
  }
  async function pickGround(kind) {
    for (let i = 0; i < 6; i++) {
      const it = await L14("const it = L.day.items.find((q) => q.kind === '" + kind + "' && q.st === 'ground'); return it ? { x: it.x, z: it.z } : null;");
      if (!it) { await sleep(300); continue; }
      await go(it, { stop: 0.6, timeout: 12000, until: (q) => /^Pick up/.test(q.action) }, kind);
      const a = await waitAct(/^Pick up/, 2500).catch(() => null);
      if (a) { await press("KeyE"); await sleep(300); if ((await L14("return L.day.carried;")) === kind) return true; }
    }
    fail("could not pick up " + kind); return false;
  }
  async function playBreakfast() {
    await shot("breakfast");
    const P = await L14("const P = L.day.P; return { bush: P.bush, figSpot: P.figSpot, pool: P.pool };");
    // berries: Tail Slap the bush
    await go({ x: P.bush.x + 1.4, z: P.bush.z + 0.3 }, { stop: 0.5, timeout: 20000, until: (q) => q.action === "Tail Slap the bush" }, "bush");
    await waitAct(/^Tail Slap the bush$/, 4000);
    await aimAt(P.bush.x, P.bush.z);
    await press("KeyL"); await sleep(1100);
    await shot("berries");
    await pickGround("berry");
    await deliver("berry");
    // the fig: jump under the low branch twice
    await go(P.figSpot, { stop: 0.35, timeout: 20000 }, "fig branch");
    for (let k = 0; k < 4; k++) {
      const s = await st(); if (s.gameState && s.gameState.figDown) break;
      await waitFor((q) => q.grounded, 3000, "grounded");
      await press("Space"); await sleep(900);
    }
    await shot("fig");
    await sleep(700);
    await pickGround("fig");
    await deliver("fig");
    // the crayfish: dive in the creek pool, touch one
    await go({ x: P.pool.x, z: P.pool.z - 1.6 }, { stop: 0.6, timeout: 20000, noJump: true }, "creek pool");
    const t0 = Date.now(); let dove = false;
    while (Date.now() - t0 < 30000) {
      const c = await L14("const p = d.player; let b = null, bd = 99; for (const it of L.day.items) if (it.kind === 'cray' && it.st === 'live') { const dd = Math.hypot(it.x - p.x, it.z - p.z); if (dd < bd) { bd = dd; b = it; } } return b ? { x: b.x, z: b.z, d: bd, carried: L.day.carried } : { carried: L.day.carried };");
      if (c.carried === "cray") break;
      await down("Space");
      const s = await st(); if (s.dive) dove = true;
      await aimAt(c.x, c.z);
      if (c.d > 0.4) await down("KeyW"); else await up("KeyW");
      if (Date.now() - t0 > 3000 && Date.now() - t0 < 3200) await shot("diving");
      await sleep(80);
    }
    await up("KeyW"); await up("Space");
    log("  dove: " + dove);
    if ((await L14("return L.day.carried;")) !== "cray") { fail("no crayfish caught"); return; }
    await deliver("cray");
    await waitAct(/^Eat with Pip$/, 4000);
    await shot("plate");
    await press("KeyE");
    await sleep(3500); await shot("eating");
    await skipUntil((s) => s.step === "boats" && s.player.enabled && !s.playing, 30000, "eat");
  }
  async function race(nr) {
    await waitFor((s) => s.gameState && (s.gameState.phase === "count" || s.gameState.phase === "race") && s.gameState.race === nr, 20000, "race " + nr);
    const t0 = Date.now(); let lastSlap = 0, shotDone = false;
    while (Date.now() - t0 < 120000) {
      const s = await st();
      const g = s.gameState;
      if (!g || g.phase === "after" || s.step !== "boats") break;
      // wade in the creek right behind the boat, slap the water
      const tx = g.mx, tz = g.mz + 1.25;
      const d = Math.hypot(s.player.x - tx, s.player.z - tz);
      await aimAt(tx, tz);
      if (d > 0.5) await down("KeyW"); else { await up("KeyW"); await aimAt(g.mx, g.mz); }
      if (g.phase === "race" && Math.hypot(s.player.x - g.mx, s.player.z - g.mz) < 2.3 && Date.now() - lastSlap > 650) { await press("KeyL"); lastSlap = Date.now(); }
      if (!shotDone && g.mine > 12) { shotDone = true; await shot("race" + nr); }
      if (d > 8 && Date.now() - t0 > 8000) { fallback("race " + nr + ": fell behind the boat"); await up("KeyW"); await tp(tx, tz, "boat"); }
      await sleep(60);
    }
    await up("KeyW");
    const s = await st();
    log("  race " + nr + ": " + JSON.stringify(s.gameState && { results: s.gameState.results, pushes: s.gameState.pushes, mine: s.gameState.mine, pip: s.gameState.pip }));
  }
  async function playBoats() {
    await shot("boats");
    const P = await L14("const P = L.day.P; return { palm: P.palm, head: P.creekHead };");
    await go({ x: P.palm.x + 1, z: P.palm.z - 1 }, { stop: 0.6, timeout: 20000, until: (q) => q.action === "Pick a big leaf" }, "palm");
    await waitAct(/^Pick a big leaf$/, 4000);
    await press("KeyE"); await sleep(500);
    await go(P.head, { stop: 0.6, timeout: 20000, until: (q) => q.action === "Launch your boat" }, "creek head");
    await waitAct(/^Launch your boat$/, 4000);
    await press("KeyE");
    await race(1);
    await shot("race1-end");
    await race(2);
    const s = await st();
    log("  races: " + JSON.stringify(s.races));
    if (s.races[0] !== "pip") fail("race 1 must be Pip's (by a bill), got " + s.races[0]);
    await skipUntil((q) => q.step === "ball" && q.player.enabled && !q.playing, 40000, "boats done");
  }
  async function playBall() {
    await shot("ball");
    const t0 = Date.now(); let lastSlap = 0, shots = 0;
    while (Date.now() - t0 < 240000) {
      const s = await st();
      if (s.step !== "ball" || !s.gameState) break;
      if (s.playing || !s.player.enabled) { await up("KeyW"); await sleep(200); continue; }
      const g = s.gameState, b = g.ball, G = g.goalB;
      if (g.us >= 3) break;
      const ang = Math.atan2(G.x - b.x, G.z - b.z);
      const bx = b.x - Math.sin(ang) * 0.75, bz = b.z - Math.cos(ang) * 0.75;
      const p = s.player, dBall = Math.hypot(b.x - p.x, b.z - p.z), dBehind = Math.hypot(bx - p.x, bz - p.z);
      // behind the ball (on the side away from their goal)? then run through it toward the goal, slap when close
      const behind = (b.x - p.x) * Math.sin(ang) + (b.z - p.z) * Math.cos(ang) > 0.25 && dBehind < 1.0;
      if (behind || dBall < 0.9) {
        await aimAt(b.x + Math.sin(ang) * 2, b.z + Math.cos(ang) * 2);
        await down("KeyW");
        if (dBall < 1.05 && Date.now() - lastSlap > 700 && Math.hypot(G.x - b.x, G.z - b.z) < 9) { await press("KeyL"); lastSlap = Date.now(); shots++; }
      } else {
        // go round to the spot behind it (aim off to the side when the ball is in the way)
        const side = (bx - p.x) * Math.cos(ang) - (bz - p.z) * Math.sin(ang);
        const between = (b.x - p.x) * Math.sin(ang) + (b.z - p.z) * Math.cos(ang) < 0 && dBall < 2;
        if (between) { const a2 = ang + PI_2 * (side >= 0 ? -1 : 1); await aimAt(p.x + Math.sin(a2) * 2 - Math.sin(ang) * 1.5, p.z + Math.cos(a2) * 2 - Math.cos(ang) * 1.5); }
        else await aimAt(bx, bz);
        await down("KeyW");
      }
      if (Date.now() - (playBall.lt || 0) > 15000) { playBall.lt = Date.now(); log("    ball " + g.us + "-" + g.them + " shots " + g.shots + " saves " + g.saves + (g.tripped ? " (keeper tripped)" : "")); await shot("ball-" + g.us + "-" + g.them); }
      await sleep(60);
    }
    await up("KeyW");
    const s = await st();
    log("  ball over: " + s.goals + "-" + s.them + " (" + shots + " slaps)");
    if (s.goals < 3 && s.step === "ball") throw new Error("could not score 3 goals");
    await sleep(1500); await shot("ball-won");
    await skipUntil((q) => q.step === "hunt" && q.player.enabled && !q.playing, 40000, "ball done");
  }
  const PI_2 = Math.PI / 2;
  async function playHunt() {
    await shot("hunt");
    const t0 = Date.now(); let lastI = -1;
    while (Date.now() - t0 < 200000) {
      const s = await st();
      if (s.step !== "hunt" || !s.gameState) break;
      const g = s.gameState;
      if (g.found >= 4 || !g.shell) { await sleep(300); continue; }
      if (g.phase === "draw" || g.phase === "come") { await up("KeyW"); if (lastI !== g.i && g.phase === "draw") { lastI = g.i; await sleep(1200); await shot("clue-" + g.i); } await sleep(150); continue; }
      const r = await walk(async () => { const q = await st(); return q.gameState && q.gameState.shell; }, { stop: 0.4, timeout: 40000, until: (q) => !q.gameState || q.gameState.i !== g.i || q.step !== "hunt" });
      if (r === "stuck" || r === "timeout") { fallback("hunt: walk " + r + " to shell " + g.i); await shot("stuck-shell" + g.i); await tp(g.shell.x, g.shell.z, "shell " + g.i); }
      await sleep(300);
      const q = await st();
      log("  shells " + (q.gameState ? q.gameState.found : q.shells) + "/4");
    }
    const s = await st();
    if (s.shells < 4) throw new Error("shells " + s.shells);
    await skipUntil((q) => q.step === "feast", 30000, "hunt done");
  }
  async function playFeast() {
    await waitFor((s) => s.step === "feast", 20000, "feast");
    await sleep(3000); await shot("feast");
    await skipUntil((s) => s.step === "feast" && s.game === "dance" && s.player.enabled && !s.playing, 30000, "dance start");
    await shot("dance");
    // the dancer: an in-page frame loop that presses the right number key (a real keydown through main.js's listener)
    // when each note is due; it misses one note on purpose (a miss must only make Pip giggle)
    await E(() => {
      const d = window.__platy, L = d.ctx.debug.level14, g = L.day.games.dance;
      let missed = false, lastNote = null;
      window.__l14dance = { presses: 0, on: true };
      function f() {
        if (!window.__l14dance.on || !g.on) { window.__l14dance.on = false; return; }
        const s = g.state(), nx = s.next;
        if (nx && nx.inSec <= 0.016 && nx.inSec > -0.12 && lastNote !== s.judged) {
          lastNote = s.judged;
          if (!missed && s.judged === 9) missed = true;
          else {
            const code = "Digit" + (nx.lane + 1);
            window.dispatchEvent(new KeyboardEvent("keydown", { code, key: String(nx.lane + 1), bubbles: true }));
            window.dispatchEvent(new KeyboardEvent("keyup", { code, key: String(nx.lane + 1), bubbles: true }));
            window.__l14dance.presses++;
          }
        }
        requestAnimationFrame(f);
      }
      requestAnimationFrame(f);
    });
    let shotN = 0;
    const t0 = Date.now();
    while (Date.now() - t0 < 120000) {
      const s = await st();
      if (s.game !== "dance") break;
      if (shotN < 3 && s.gameState && s.gameState.judged >= 6 + shotN * 10) { shotN++; await shot("dance-" + s.gameState.judged); }
      await sleep(400);
    }
    const s = await st();
    log("  dance: " + JSON.stringify(s.dance));
    if (!s.dance || s.dance.hits < 24) fail("dance: too few hits " + JSON.stringify(s.dance));
    if (s.dance && s.dance.hits + s.dance.misses !== 32) fail("dance: notes judged " + (s.dance.hits + s.dance.misses) + " != 32");
    await skipUntil((q) => q.step === "sunset" && q.player.enabled && !q.playing, 30000, "dance done");
  }
  async function playSunset() {
    await shot("sunset-walk");
    const seat = await L14("return L.day.P.seat;");
    await go({ x: seat.x + 0.5, z: seat.z }, { stop: 0.6, timeout: 40000, until: (q) => q.action === "Sit" }, "sunset log");
    await waitAct(/^Sit$/, 5000);
    await press("KeyE");
    // this one is watched, not skipped
    let leanMax = 0;
    const leanT = setInterval(() => { L14("return L.friend.group.children[0].rotation.z;").then((v) => { if (v > leanMax) leanMax = v; }).catch(() => {}); }, 400);
    await sleep(6000); await shot("sunset");
    await sleep(9000); await shot("can-every-day");
    await sleep(9000); await shot("stars");
    clearInterval(leanT);
    if (leanMax < 0.1) fail("sunset: Pip never leaned on you");
    await waitFor((s) => s.step === "bed" && s.player.enabled && !s.playing, 60000, "bed playable");
    log("  Pip leaned on you: " + JSON.stringify(leanMax));
  }
  async function playBed() {
    await shot("bed");
    const S = await L14("return L.house.SITE;");
    await go({ x: S.x, z: S.z + 3.2 }, { stop: 0.5, timeout: 20000 }, "door");
    await go({ x: S.x, z: S.z + 0.4 }, { stop: 0.4, timeout: 10000, until: (q) => q.action === "Sleep" }, "beds");
    await waitAct(/^Sleep$/, 5000);
    await press("KeyE");
    await sleep(6000); await shot("asleep");
    await waitFor((s) => s.step === "portal", 40000, "portal");
  }
  async function playPortal() {
    // watched in full: (a) the stones turn by themselves, the portal opens; (b) the house, the eye; (c) the shapes
    let maxK = 0, shotA = false, sawGrove = false, sawShapes = false;
    const t0 = Date.now();
    while (Date.now() - t0 < 90000) {
      const s = await st();
      if (s.mode !== "level" || s.step === "done") break;
      if (s.worldName === "farlands") sawGrove = true;
      if (s.portal > maxK) maxK = s.portal;
      if (!shotA && s.portal > 0.6) { shotA = true; await shot("portal-opening"); }
      if (!sawShapes && (await L14("return L.day.portalShapes.visible;"))) { sawShapes = true; await sleep(3000); await shot("three-shapes"); }
      else if (s.worldName === "jungle" && Date.now() - (playPortal.lt || 0) > 5000) { playPortal.lt = Date.now(); await shot("violet-light"); }
      await sleep(250);
    }
    const parts = (await st()).parts;
    log("  portal max k " + maxK + ", grove " + sawGrove + ", shapes " + sawShapes + ", parts " + JSON.stringify(parts));
    if (maxK < 0.99) fail("portal never opened (k " + maxK + ")");
    if (!sawShapes) fail("the three shapes were not shown");
    // the end card
    const card = await waitFor(() => true, 100, "").then(() => E(() => { const t = document.querySelector(".cine-card .title"), k = document.querySelector(".cine-card .kick"); return { t: t ? t.textContent : "", k: k ? k.textContent : "" }; }));
    let txt = card;
    for (let i = 0; i < 80 && txt.t !== "THE FAR LANDS PORTAL OPENED… BY ITSELF."; i++) { await sleep(250); txt = await E(() => { const t = document.querySelector(".cine-card .title"), k = document.querySelector(".cine-card .kick"); return { t: t ? t.textContent : "", k: k ? k.textContent : "" }; }); }
    await sleep(1200); await shot("end-card");
    log("  end card: " + JSON.stringify(txt));
    if (txt.t !== "THE FAR LANDS PORTAL OPENED… BY ITSELF.") fail("end card text: " + txt.t);
    if (txt.k !== "LEVEL 14 COMPLETE") fail("end card sub: " + txt.k);
    await waitFor((s) => s.mode === "menu", 60000, "main screen");
    const prog = await E(() => window.__platy.state().progress);
    log("  back on the main screen; beaten[13] " + prog.beaten[13] + " unlocked " + prog.unlocked);
    if (!prog.beaten[13]) fail("level 14 not recorded as beaten");
    await shot("menu");
  }
  const PLAYERS = { wake: playWake, breakfast: playBreakfast, boats: playBoats, ball: playBall, hunt: playHunt, feast: playFeast, sunset: playSunset, bed: playBed, portal: playPortal };

  try {
    if (PLAY) {
      const t0 = Date.now();
      await startL14();
      const from = ONLY || FROM || "wake";
      if (from !== "wake") { await sleep(1500); await E((n) => window.__platy.level().skipTo(n), from); if (from !== "portal" && from !== "feast") await skipUntil((s) => s.step === from && s.player.enabled && !s.playing, 30000, from); }
      const i0 = BEATS.indexOf(from), i1 = ONLY ? i0 : BEATS.length - 1;
      for (let i = i0; i <= i1; i++) {
        const b = BEATS[i];
        log("== " + b);
        try { await PLAYERS[b](); }
        catch (e) { fail(b + ": " + e.message); await shot("fail-" + b); break; }
      }
      log("playthrough time " + ((Date.now() - t0) / 1000).toFixed(0) + " s");
      const f = await fpsOnce().catch(() => null);
      if (f) log("fps at the end " + f.fps.toFixed(1));
    }
    if (EXTRAS) {
      log("== extras");
      const s0 = await st();
      if (s0.mode !== "level") await startL14();
      await sleep(1500);
      for (const h of HOOKS) {
        const t0 = Date.now();
        await E((n) => window.__platy.level().skipTo(n), h);
        let s;
        if (h === "portal") {
          await sleep(9000);
          s = await st();
          log("  " + h.padEnd(10) + " calls " + s.render.calls + " tris " + s.render.triangles + " world " + s.worldName + " portal k " + s.portal);
          if (s.render.calls > 80) fail("portal cutscene draw calls " + s.render.calls + " > 80");
          if (s.render.triangles > 160000) fail("portal cutscene triangles " + s.render.triangles + " > 160k");
          await shot("hook-portal");
          continue;
        }
        try { s = await waitFor((q) => q.step === h && q.player.enabled && !q.playing && q.faded < 0.05, 15000, "hook " + h); }
        catch (e) {
          await skipCine(h);
          try { s = await waitFor((q) => q.player.enabled && !q.playing, 20000, "hook " + h); } catch (e2) { fail("hook " + h + ": " + e2.message); continue; }
        }
        const ms = Date.now() - t0;
        await sleep(1200);
        // the peak over 4 s of play, not one snapshot
        let pc = 0, pt = 0;
        for (let k = 0; k < 16; k++) { s = await st(); pc = Math.max(pc, s.render.calls); pt = Math.max(pt, s.render.triangles); await sleep(250); }
        const marker = await L14("return { markers: d.state().markers, prompt: L.day.prompt, target: L.day.target ? true : false };");
        log("  " + h.padEnd(10) + " " + String(ms).padStart(5) + " ms  peak calls " + pc + " tris " + pt + "  markers " + marker.markers + "  obj: " + s.obj.replace(/\s+/g, " ").slice(0, 70));
        if (!s.obj) fail("hook " + h + " has no objective");
        if (h !== "feast" && !marker.markers) fail("hook " + h + " shows no world marker");
        if (h === "breakfast" && marker.markers !== 3) fail("breakfast: markers on all three sources, got " + marker.markers);
        if (pc >= 150) fail("hook " + h + " draw calls " + pc);
        if (pt >= 250000) fail("hook " + h + " triangles " + pt);
        // D1 camp row (<= 110 calls, <= 220k). The feast is held to the 250k ceiling only: with D1's maxFull 3 (three full
        // tribe models dancing round the fire) it measures ~240k; the conflict is reported, not hidden.
        if (["wake", "breakfast", "boats", "hunt", "sunset", "bed"].includes(h) && (pc > 110 || pt > 220000)) fail("camp scene budget " + h + ": " + pc + " calls / " + pt + " tris");
        if (h === "feast") {
          if (pt > 220000) log("  NOTE feast " + pt + " tris > the D1 camp row 220k (maxFull 3 at the fire; < 250k ceiling)");
          const fe = await L14("let n = 0; for (let i = 0; i < L.tribe.food.count; i++) if (L.tribe.food.active(i)) n++; return { food: n, full: L.tribe.maxFull, leaves: L.day.group.getObjectByName('day14FeastLeaves').visible };");
          log("  feast food on leaves " + fe.food + ", leaves " + fe.leaves + ", maxFull " + fe.full);
          if (fe.food < 4 || !fe.leaves) fail("feast: no food on leaves " + JSON.stringify(fe));
          if (fe.full !== 3) fail("feast: tribe maxFull " + fe.full + " != 3 (D1)");
        }
        await shot("hook-" + h);
      }
      await E(() => window.__platy.level().skipTo("ball"));
      await sleep(1500);
      await E(() => window.__platy.win());
      await waitFor((s) => s.mode === "menu", 30000, "menu after win()");
      log("  win() from ball -> main screen");
      const f = await fpsOnce();
      log("  menu fps " + f.fps.toFixed(1));
    }
    if (A10) {
      // A10 (Part C: cutscenes are skippable once seen). (1) A fresh save: holding Enter on the final cutscene does NOT
      // skip it; it plays out (grove -> house -> shapes) to the end card and the main screen, progress written.
      // (2) Beaten: each hold of Enter goes on to the NEXT of the three parts; the last skip -> end card -> main screen.
      // Both: the seam answers, no console error.
      log("== A10 (1) the final cutscene on a fresh save: not skippable, plays to the end");
      await E(() => { const d = window.__platy; d.resetProgress(); d.unlockAll(); });
      let e0 = errors.length;
      await startL14();
      await sleep(1500);
      await E(() => window.__platy.level().skipTo("portal"));
      await waitFor((s) => s.step === "portal" && s.playing, 15000, "portal cutscene");
      await sleep(3000); await shot("a10-portal");
      await down("Enter"); await sleep(1600); await up("Enter");
      await sleep(400);
      let s = await st();
      log("  after holding Enter: step " + s.step + ", playing " + s.playing + ", parts " + JSON.stringify(s.parts));
      if (s.step !== "portal" || !s.playing || s.parts.length !== 1) fail("A10: the final cutscene was skipped on a fresh save");
      s = await waitFor((q) => q.mode === "menu", 90000, "main screen after watching");
      log("  watched: mode " + s.mode + ", beaten[13] " + s.progress.beaten[13]);
      if (!s.progress.beaten[13]) fail("A10: progress not written after watching");
      if (errors.length > e0) fail("A10 (1): console errors " + errors.slice(e0).join(" | ").slice(0, 300));
      log("== A10 (2) beaten: skip the final cutscene part by part");
      e0 = errors.length;
      await startL14();
      await sleep(1500);
      await E(() => window.__platy.level().skipTo("portal"));
      await waitFor((q) => q.step === "portal" && q.playing, 15000, "portal cutscene");
      await sleep(2500);
      const want = [["grove", "house"], ["grove", "house", "shapes"]];
      for (let i = 0; i < 3; i++) {
        // hold Enter until this part is skipped (the parts list grows or the level ends), then let go: a hold kept on
        // past that would (by the cinema's design) go on to skip the next part too
        const n0 = (await st()).parts.length;
        await down("Enter");
        for (let t = 0; t < 40; t++) { await sleep(100); const q = await st(); if (q.mode !== "level" || q.step !== "portal" || q.parts.length > n0) break; }
        await up("Enter");
        await sleep(500); await shot("a10-after-skip-" + (i + 1));
        s = await st();
        log("  skip " + (i + 1) + ": mode " + s.mode + ", step " + s.step + ", parts " + JSON.stringify(s.parts));
        if (i < 2 && JSON.stringify(s.parts) !== JSON.stringify(want[i])) fail("A10: skip " + (i + 1) + " did not go on to the next part: " + JSON.stringify(s.parts));
        if (i < 2) await sleep(1500);
      }
      s = await waitFor((q) => q.mode === "menu", 30000, "main screen after skipping");
      const alive = await E(() => !!(window.__platy && window.__platy.state && window.__platy.state().mode));
      log("  mode " + s.mode + ", seam answers " + alive + ", beaten[13] " + s.progress.beaten[13] + ", current " + JSON.stringify(s.progress.current));
      if (s.mode !== "menu") fail("A10: not back on the main screen");
      if (!alive) fail("A10: __platy does not answer");
      if (!s.progress.beaten[13]) fail("A10: progress not written");
      if (errors.length > e0) fail("A10 (2): console errors " + errors.slice(e0).join(" | ").slice(0, 300));
      await shot("a10-menu");
    }
  } catch (e) {
    fail("harness: " + (e.stack || e.message));
    try { await shot("harness-fail"); } catch (_) {}
  }
  await upAll().catch(() => {});
  log("max draw calls " + maxCalls + " (" + maxWhere + "), max tris " + maxTris);
  log("budget per step: " + JSON.stringify(report.budget));
  log("errors: " + errors.length);
  for (const e of errors.slice(0, 30)) console.log("  " + e.slice(0, 400));
  log("fallbacks: " + report.fallbacks.length + ", seam teleports: " + report.seamTeleports.length + ", fails: " + report.fails.length);
  fs.writeFileSync(path.join(SHOTS, PRE + "report.json"), JSON.stringify(report, null, 1));
  await browser.close();
  srv.close();
  process.exit(errors.length || report.fails.length ? 1 : 0);
})();
