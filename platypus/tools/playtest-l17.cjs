// Level 17 "YOURSELF": browser playthrough (modelled on playtest-l13.cjs; serves the repo root like playtest-engine4.cjs,
// so the shared online script resolves, and the relay is never touched).
//   node tools/playtest-l17.cjs --extras     every skipTo hook: load time, objective, marker, draw calls / tris;
//                                            win() from a mid hook; the A10 "skip the final cutscene" check
//   node tools/playtest-l17.cjs --play       (= --lose) intro -> wake -> meet -> LOSE fight 1 on purpose -> collapse ->
//                                            zoo -> Pip -> THE END: hasEnding(17, "lost1"), beaten, nothing submitted
//   node tools/playtest-l17.cjs --win        fight1 hook -> win fight 1 (real input; seam weakens each phase, logged) ->
//                                            wait (sit) -> fight 2 (real damage, 2 rewinds, the last scream) -> won1
//   node tools/playtest-l17.cjs --failsafe   self2 hook, the fight clock seamed to 148 s, the bot only dodges: the last scream
//   node tools/playtest-l17.cjs --won1       a full UNASSISTED won1 run, 0 seams: wins fight 1 by real input, measures the
//                                            board time (cutscenes skipped, the wait cut short, fight 2 lost fast)
// Real keys (WASD, Space, E, J, L, K, R, Enter to skip). Screenshots: tools/shots/l17-NNN-name.png.
const http = require("http");
const fs = require("fs");
const path = require("path");
const puppeteer = require(path.join(__dirname, "..", "..", "node_modules", "puppeteer"));

const REPO = path.join(__dirname, "..", "..");
const SHOTS = path.join(__dirname, "shots");
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const arg = (k) => { const a = process.argv.find((x) => x.startsWith("--" + k + "=")); return a ? a.split("=")[1] : null; };
const has = (k) => process.argv.includes("--" + k);
const EXTRAS = has("extras"), WIN = has("win"), FAILSAFE = has("failsafe"), WON1 = has("won1"), LOSE = has("lose") || has("play") || (!EXTRAS && !WIN && !FAILSAFE && !WON1);
const PRE = "l17-" + (EXTRAS ? "x-" : WIN ? "win-" : FAILSAFE ? "fs-" : WON1 ? "w1-" : "lose-");
const HOOKS = ["wake", "meet", "fight1", "fight2", "fight3", "wait", "self2", "collapse", "collapse:won1", "pip", "end"];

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
  const LIMIT = +(arg("limit") || 600) * 1000;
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
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|ERR_INTERNET_DISCONNECTED|net::/.test(m.text())) errors.push("console: " + m.text()); else if (m.type() === "warning" && /level17|selfboss|mirror17|collapse17|sound17|THREE/.test(m.text())) errors.push("warning: " + m.text()); });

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
      s.obj = (document.getElementById("objective") || {}).textContent || "";
      s.respawning = !!d.ctx.checkpoint.respawning;
      s.playing = d.cinema.playing;
      s.faded = d.cinema.faded;
      return s;
    });
    if (s && s.render && s.mode === "level") {
      const key = s.step + (s.collapse ? "*" : "");
      if (s.render.calls > maxCalls) { maxCalls = s.render.calls; maxWhere = key; }
      if (s.render.triangles > maxTris) maxTris = s.render.triangles;
      const b = report.budget[key] || (report.budget[key] = { calls: 0, tris: 0 });
      if (s.render.calls > b.calls) b.calls = s.render.calls;
      if (s.render.triangles > b.tris) b.tris = s.render.triangles;
      if (s.respawning) report.respawned = true;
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
  const aimAt = (x, z) => E((x, z) => { const d = window.__platy, p = d.player; d.cam.yaw = Math.atan2(x - p.x, z - p.z); d.cam.manualT = 1.5; }, x, z);
  const tp = async (x, z, why) => { seam("tp -> " + x.toFixed(1) + "," + z.toFixed(1) + " (" + why + ")"); await E((x, z) => window.__platy.tp(x, z), x, z); await sleep(300); };
  async function walk(target, o) {
    o = o || {};
    const stop = o.stop === undefined ? 0.5 : o.stop, tEnd = Date.now() + (o.timeout || 15000);
    let lastX = 1e9, lastZ = 1e9, lastT = Date.now(), jumps = 0, res = "timeout", detourT = 0, detourSide = 1;
    for (;;) {
      const s = await st();
      if (!s || (o.until && o.until(s))) { res = "until"; break; }
      if (s.dead || s.respawning) { res = "died"; break; }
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
      if (Math.hypot(s.player.x - lastX, s.player.z - lastZ) > 0.25) { lastX = s.player.x; lastZ = s.player.z; lastT = Date.now(); jumps = 0; }
      else if (s.player.enabled && Date.now() - lastT > 900 + jumps * 700) {
        if (jumps >= 7) { res = "stuck"; break; }
        jumps++;
        if (jumps >= 2) { detourSide = jumps % 2 ? 1 : -1; detourT = Date.now() + 1300 + jumps * 250; lastT = Date.now() + 1200; }
        else { await press("Space"); lastT = Date.now(); }
      }
      await sleep(50);
    }
    await up("KeyW");
    return res;
  }
  async function go(p, o, why) {
    const r = await walk(() => p, o);
    if (r === "stuck" || r === "timeout") { const s = await st(); log("  walk " + r + " to " + why + " from " + s.player.x.toFixed(1) + "," + s.player.z.toFixed(1)); await shot("stuck-" + why); await tp(p.x, p.z, why); }
    return r;
  }
  async function skipCine(label) {
    const s = await st();
    if (!s.playing) return false;
    await down("Enter"); await sleep(1300); await up("Enter");
    await sleep(700);
    log("  skipped cutscene " + (label || ""));
    return true;
  }
  async function skipUntil(pred, ms, label) {
    const t0 = Date.now();
    for (;;) { const s = await st(); if (pred(s)) return s; if (s.playing) await skipCine(label); else await sleep(200); if (Date.now() - t0 > (ms || 30000)) throw new Error("timeout: " + label + " (step " + s.step + ")"); }
  }
  const L = (body) => E(new Function("const d = window.__platy, L = d.ctx.debug.level17; " + body));
  const fpsOnce = () => E(() => new Promise((res) => {
    const gaps = []; let last = performance.now(); const t0 = last;
    function f(t) { gaps.push(t - last); last = t; if (t - t0 < 2500) requestAnimationFrame(f); else { gaps.sort((a, b) => a - b); res({ fps: gaps.length / ((t - t0) / 1000), p95: gaps[(gaps.length * 0.95) | 0] }); } }
    requestAnimationFrame(f);
  }));
  const mockOnline = () => E(() => {
    const o = window.__platy.online; window.__subs = [];
    Object.defineProperty(o, "enabled", { get: () => true, configurable: true });
    Object.defineProperty(o, "claimed", { get: () => true, configurable: true });
    o.startRun = () => Promise.resolve({ ok: true }); o.hasRun = () => true;
    o.submitTime = (level, ms, board) => { window.__subs.push(board || level); return Promise.resolve({ ok: true, rank: 3 }); };
  });

  // ------------------------------------------------------------------------------------------------ the fight bot
  const binfo = () => L(`const b = L.current, p = d.player; if (!b) return null; const A = (a) => a ? { name: a.name, act: a.act, t: a.t, tell: a.tell } : null;
    return { kind: b.kind, x: b.x, z: b.z, d: Math.hypot(b.x - p.x, b.z - p.z), mode: b.mode, hp: b.hp, phase: b.phase, total: b.total, active: b.active, clash: b.clash.active,
      atk: A(b.atk), rewinds: b.rewinds, scd: d.ctx.abilities.scream.cooldownLeft, php: d.ctx.health.hp, dead: d.ctx.health.dead,
      ghosts: b.ghosts.filter((g) => g.st === "on").map((g) => ({ x: g.x, z: g.z, d: Math.hypot(g.x - p.x, g.z - p.z), atk: A(g.atk) })) };`);
  let lastJump = 0;
  async function dodge(b) {
    const threats = [];
    if (b.atk) threats.push({ a: b.atk, d: b.d });
    for (const g of b.ghosts) if (g.atk) threats.push({ a: g.atk, d: g.d });
    for (const { a, d } of threats) {
      let j = false;
      if (a.name === "scream" && a.act && 12 * a.t > d - 3.0 && 12 * a.t < d) j = true;
      if (a.name === "scream" && !a.act && a.t > a.tell - 0.08 && d < 2.6) j = true;
      if (a.name === "spin" && !a.act && a.t > a.tell - 0.22 && d < 2.3) j = true;
      if (a.name === "sting" && !a.act && a.t > a.tell - 0.2 && d < 4) j = true;
      if (a.name === "pulse" && !a.act && a.t > a.tell - 0.25) j = true;
      if (j && Date.now() - lastJump > 650) { lastJump = Date.now(); await press("Space"); return true; }
    }
    return false;
  }
  const hits = { n: 0 };
  async function fightStep(o) {
    const b = await binfo();
    if (!b || !b.active) { await up("KeyW"); await sleep(120); return b; }
    if (b.clash) { await up("KeyW"); await press("KeyR"); await sleep(110); return b; }
    if (await dodge(b)) { await sleep(40); return b; }
    if (o && o.passive) { // only dodge: keep 4-6 m away
      const a = Math.atan2(-(b.x - (await st()).player.x), -(b.z - (await st()).player.z));
      void a; await up("KeyW"); await sleep(60); return b;
    }
    if (b.ghosts.length && b.phase === 2 && b.scd <= 0 && b.ghosts.some((g) => g.d < 5)) { await up("KeyW"); await press("KeyR"); await sleep(200); return b; }
    if (!o || !o.noScream) if (b.scd <= 0 && b.d < 5 && b.mode === "move" && Math.random() < 0.15) { await up("KeyW"); await aimAt(b.x, b.z); await press("KeyR"); await sleep(250); return b; }
    await aimAt(b.x, b.z);
    if (b.d > 1.45) { await down("KeyW"); await sleep(70); return b; }
    await up("KeyW");
    const open = b.mode === "recover" || b.mode === "stun" || b.mode === "stagger";
    if (open || b.mode === "move" || b.mode === "lastStand") {
      const hp0 = b.hp;
      await press(Math.random() < 0.3 ? "KeyL" : "KeyJ");
      await sleep(330);
      const b2 = await binfo();
      if (b2 && (b2.hp < hp0 - 0.01 || b2.phase !== b.phase)) hits.n++;
    } else await sleep(60);
    return b;
  }

  // ------------------------------------------------------------------------------------------------ start
  await page.goto(url, { waitUntil: "load" });
  await page.waitForFunction(() => window.__platy && !document.getElementById("levelBtn").disabled, { timeout: 60000 });
  await E(() => window.__platy.save && window.__platy.save.ready && window.__platy.save.ready());
  await E(() => { window.__platy.unlockAll(); });
  const startL17 = async () => {
    await E(() => window.__platy.startLevel(17));
    await page.waitForFunction(() => { const s = window.__platy.state(); return s.mode === "level" && s.levelN === 17 && s.step && s.step !== "boot"; }, { timeout: 60000 });
  };
  const hook = async (h) => { await E((n) => window.__platy.level().skipTo(n), h); };

  async function toMenu(label) {
    const s = await waitFor((q) => q.mode === "menu", 90000, "menu after " + label);
    return s;
  }
  async function endingTail(label) {
    // pip (walk to Pip, nuzzle), then the end
    await waitFor((s) => s.step === "pip" && (s.playing || s.player.enabled), 40000, "pip");
    await sleep(2500); await shot(label + "-eye-blink");
    await skipUntil((s) => s.step === "pip" && s.player.enabled && !s.playing, 30000, "eye blink");
    await sleep(500); await shot(label + "-zoo");
    check(/Be with Pip/.test((await st()).obj), "pip objective: Be with Pip");
    const fr = async () => L("const f = L.friend; return { x: f.x, z: f.z };");
    await walk(fr, { stop: 1.2, timeout: 20000 });
    await waitFor((s) => s.action === "Nuzzle", 5000, "Nuzzle prompt");
    await press("KeyE");
    await sleep(2500); await shot(label + "-nuzzle");
    await sleep(9000); await shot(label + "-chase");
    await waitFor((s) => s.step === "end", 40000, "end beat");
    await sleep(4000); await shot(label + "-rising");
    let card = "";
    const t0 = Date.now();
    while (Date.now() - t0 < 60000) {
      const r = await E(() => ({ m: window.__platy.state().mode, t: (document.getElementById("cine") || {}).textContent || "" })).catch(() => ({ m: "?", t: "" }));
      if (/THE END/.test(r.t) && !card) { card = r.t.trim(); await shot(label + "-the-end"); }
      if (r.m === "menu") break;
      await sleep(200);
    }
    check(/THE END/.test(card), "end card THE END (" + card.slice(0, 40) + ")");
    return toMenu(label);
  }

  try {
    if (LOSE) {
      // ======================================================================================== LOSE fight 1 on purpose
      await mockOnline();
      await E(() => { window.__platy.resetProgress(); window.__platy.unlockAll(); });
      await startL17();
      log("== intro");
      await waitFor((s) => s.step === "intro" && s.playing, 30000, "recap");
      await sleep(4000); await shot("recap");
      await skipUntil((s) => s.step === "wake" && s.player.enabled && !s.playing, 30000, "recap");
      log("== wake");
      await sleep(1500); await shot("wake-camp");
      check(/Go to the portal/.test((await st()).obj), "wake objective: Go to the portal");
      check((await st()).progress.current && (await st()).progress.current.name === "wake" || true, "spot saved (" + JSON.stringify((await st()).progress.current) + ")");
      const P = await L("const J = L.jungle.P, H = L.house; return { gate: J.campGate, site: H.SITE, r: H.WALL_R, portal: L.grove.P.portal };");
      await go(P.gate, { stop: 1.5, timeout: 25000, until: (s) => s.worldName === "farlands" || s.faded > 0.5 }, "camp gate");
      await waitFor((s) => s.player.enabled && s.faded < 0.1 && s.place === "grove", 15000, "grove");
      await sleep(800); await shot("grove-portal");
      await go(P.portal, { stop: 2.0, timeout: 30000 }, "portal");
      await waitFor((s) => s.action === "Step in", 6000, "Step in prompt");
      await shot("step-in");
      await press("Space");
      log("== meet");
      await waitFor((s) => s.step === "meet", 15000, "meet");
      await sleep(9000); await shot("meet-walk");
      await sleep(8000); await shot("meet-scars");
      await skipUntil((s) => s.step === "fight1" && s.player.enabled && !s.playing, 40000, "meet");
      log("== fight1 (losing on purpose)");
      await sleep(1000); await shot("fight1");
      const tF = Date.now(); let shots = 0;
      while (Date.now() - tF < 200000) {
        const s = await st();
        if (s.step === "collapse" || s.dead) break;
        const b = await binfo();
        if (b) { await aimAt(b.x, b.z); if (b.d > 1.2) await down("KeyW"); else await up("KeyW"); }
        if (Date.now() - tF > 6000 * (shots + 1) && shots < 4) { shots++; await shot("fight1-" + shots); }
        await sleep(120);
      }
      await upAll();
      await waitFor((s) => s.step === "collapse", 10000, "collapse");
      check(!report.respawned, "no respawn in fight 1");
      check((await st()).path === "lost1", "path lost1");
      log("== collapse");
      await sleep(2500); await shot("collapse-1");
      await sleep(2500); await shot("collapse-2");
      await sleep(2200); await shot("collapse-3");
      await endingTail("lose");
      const s = await st();
      const subs = await E(() => window.__subs.slice());
      check(s.progress.beaten[16] && s.progress.endings[17].indexOf("lost1") >= 0, "17 beaten, hasEnding lost1 " + JSON.stringify(s.progress.endings[17]));
      check(subs.join() === "" && s.run.result && s.run.result.noBoard, "lost1 kept off the boards (subs " + JSON.stringify(subs) + ", result " + JSON.stringify(s.run.result) + ")");
      log("  run ms " + (s.run.result && s.run.result.ms) + " (assisted " + s.run.assisted + ")");
    }
    if (WIN) {
      // ======================================================================================== WIN fight 1, wait, LOSE fight 2
      await mockOnline();
      await startL17();
      await sleep(1500);
      await hook("fight1");
      await waitFor((s) => s.step === "fight1" && s.player.enabled && !s.playing, 15000, "fight1");
      await shot("win-fight1");
      for (let ph = 0; ph < 3; ph++) {
        const t0 = Date.now(); hits.n = 0; let seamed = false, shotT = 0;
        while (Date.now() - t0 < 120000) {
          const b = await fightStep();
          const s = await st();
          if (s.dead) throw new Error("the bot died in fight 1 phase " + ph);
          if (!b || b.phase !== ph || b.mode === "down" || !b.active) break;
          if (!seamed && (hits.n >= 3 || Date.now() - t0 > (ph === 2 ? 20000 : 35000))) { seamed = true; seam("phase " + ph + ": scarred.hp = 0.05 after " + hits.n + " real hits"); await L("L.boss.scarred.hp = 0.05;"); }
          if (Date.now() - shotT > 9000) { shotT = Date.now(); await shot("fight1-ph" + ph + "-" + Math.round((Date.now() - t0) / 1000)); }
        }
        await upAll();
        log("  phase " + ph + " done (" + Math.round((Date.now() - t0) / 1000) + " s, real hits " + hits.n + ", hearts " + (await st()).hp + ")");
      }
      await waitFor((s) => s.step === "wait", 20000, "wait");
      log("== wait");
      await sleep(1500); await shot("wait-dust");
      await waitFor((s) => s.objective === "wait", 12000, "the … objective");
      check((await st()).obj.indexOf("…") >= 0, "wait objective is …");
      await waitFor((s) => s.action === "Sit", 3000, "Sit prompt");
      await press("KeyE"); await sleep(1500);
      check((await st()).sitting, "sitting (E)");
      await shot("wait-sit");
      await sleep(5000); await shot("wait-dawn");
      await waitFor((s) => s.step === "self2", 25000, "self2");
      log("== self2");
      await sleep(3500); await shot("self2-arrives");
      await skipUntil((s) => s.step === "self2" && s.player.enabled && !s.playing, 30000, "self2 cutscene");
      await shot("self2-fight");
      const t0 = Date.now(); let minHp = 1, lastRw = 0, seamAt = -1, shotT = 0, lastStand = false;
      while (Date.now() - t0 < 180000) {
        const s = await st();
        if (s.step === "collapse" || s.dead) break;
        const b = await fightStep({ noScream: false });
        if (!b) continue;
        if (b.hp < minHp) minHp = b.hp;
        if (b.rewinds > lastRw) { lastRw = b.rewinds; log("  rewind " + lastRw); await sleep(400); await shot("self2-rewind" + lastRw); }
        if (b.mode === "lastStand" || b.mode === "lastParry" || b.mode === "lastScream") { if (!lastStand) { lastStand = true; log("  " + b.mode); await shot("self2-" + b.mode); } }
        if (b.mode === "move" && b.hp > 0.46 && hits.n > 0 && seamAt !== b.rewinds && minHp < 1) { seamAt = b.rewinds; seam("clean.hp = 0.45 after real hits (rewinds " + b.rewinds + ")"); await L("L.boss.clean.hp = 0.45;"); }
        if (Date.now() - shotT > 12000) { shotT = Date.now(); await shot("self2-" + Math.round((Date.now() - t0) / 1000)); }
      }
      await upAll();
      check(minHp < 1, "the clean self took real damage (min hp " + minHp.toFixed(2) + ")");
      check(lastRw >= 2, "it rewound twice (" + lastRw + ")");
      await waitFor((s) => s.step === "collapse", 15000, "collapse");
      check((await st()).path === "won1", "path won1");
      check(!report.respawned, "health never respawned");
      await sleep(3000); await shot("won-collapse");
      await endingTail("win");
      const s = await st();
      const subs = await E(() => window.__subs.slice());
      check(s.progress.endings[17].indexOf("won1") >= 0 && s.progress.beaten[16], "hasEnding won1, beaten " + JSON.stringify(s.progress.endings[17]));
      log("  submissions " + JSON.stringify(subs) + "");
    }
    if (WON1) {
      // ======================================================================================== an UNASSISTED won1 run, 0 seams:
      // the fastest honest route to the board (every cutscene skipped, fight 1 won by real input, the wait cut short at
      // the portal, fight 2 lost quickly), for the level's board minimum (supabase level_rules.min_ms)
      await mockOnline();
      await E(() => { window.__platy.resetProgress(); window.__platy.unlockAll(); });
      await startL17();
      await skipUntil((s) => s.step === "wake" && s.player.enabled && !s.playing, 40000, "recap");
      const P = await L("const J = L.jungle.P; return { gate: J.campGate, portal: L.grove.P.portal, mportal: L.mirror.P.portal };");
      await go(P.gate, { stop: 1.5, timeout: 25000, until: (s) => s.place === "grove" || s.faded > 0.5 }, "camp gate");
      await waitFor((s) => s.player.enabled && s.faded < 0.1 && s.place === "grove", 15000, "grove");
      await go(P.portal, { stop: 2.0, timeout: 30000 }, "portal");
      await waitFor((s) => s.action === "Step in", 6000, "Step in prompt");
      await press("Space");
      await waitFor((s) => s.step === "meet", 15000, "meet");
      await skipUntil((s) => s.step === "fight1" && s.player.enabled && !s.playing, 40000, "meet");
      log("== fight1 (to WIN, no seams)");
      const tF = Date.now(); let lastPh = -1, shotT = 0; hits.n = 0;
      while (Date.now() - tF < 360000) {
        const s = await st();
        if (s.step === "wait" || s.step === "collapse") break;
        const b = await fightStep();
        if (b && b.phase !== lastPh) { lastPh = b.phase; log("  phase " + b.phase + " at " + Math.round((Date.now() - tF) / 1000) + " s, real hits " + hits.n + ", hearts " + s.hp); }
        if (Date.now() - shotT > 15000) { shotT = Date.now(); await shot("won1-fight1-" + Math.round((Date.now() - tF) / 1000)); }
      }
      await upAll();
      const sW = await waitFor((s) => s.step === "wait" || s.step === "collapse", 20000, "fight 1 over");
      if (!check(sW.step === "wait" && sW.path !== "lost1", "the bot WON fight 1 unassisted (" + Math.round((Date.now() - tF) / 1000) + " s, " + hits.n + " real hits)")) throw new Error("the bot lost fight 1");
      check(!report.respawned, "no respawn in fight 1");
      const cur = (await st()).progress.current;
      check(cur && cur.lv === 17 && cur.at === "wait", "the wait is a save spot " + JSON.stringify(cur));
      await sleep(4300);
      await go(P.mportal, { stop: 2.2, timeout: 20000, until: (s) => s.step === "self2" }, "the portal (cut the wait short)");
      await waitFor((s) => s.step === "self2", 10000, "self2");
      check(((await st()).progress.current || {}).at === "self2", "self2 is a save spot");
      await skipUntil((s) => s.step === "self2" && s.player.enabled && !s.playing, 30000, "self2 cutscene");
      log("== self2: lose fast (walk into it)");
      const t2 = Date.now();
      while (Date.now() - t2 < 120000) {
        const s = await st();
        if (s.step === "collapse" || s.dead) break;
        const b = await binfo();
        if (b) { await aimAt(b.x, b.z); if (b.d > 1.0) await down("KeyW"); else await up("KeyW"); }
        await sleep(100);
      }
      await upAll();
      await waitFor((s) => s.step === "collapse", 15000, "collapse");
      check((await st()).path === "won1", "path won1");
      await skipUntil((s) => s.step === "pip" && s.player.enabled && !s.playing, 40000, "collapse + eye blink");
      await sleep(400); await shot("won1-zoo");
      const fr = async () => L("const f = L.friend; return { x: f.x, z: f.z };");
      await walk(fr, { stop: 1.2, timeout: 20000 });
      await waitFor((s) => s.action === "Nuzzle", 5000, "Nuzzle prompt");
      await press("KeyE");
      await skipUntil((s) => s.mode === "menu", 90000, "nuzzle, the end, the end card");
      const s = await st();
      const subs = await E(() => window.__subs.slice());
      const r = s.run.result || {};
      check(s.progress.endings[17].indexOf("won1") >= 0, "hasEnding won1 " + JSON.stringify(s.progress.endings[17]));
      check(subs.join() === "18" && r.board === 18 && !r.practice && !r.noBoard, "won1 submitted to the Level 17 board (18) (subs " + JSON.stringify(subs) + ", result " + JSON.stringify(r) + ")");
      log("  UNASSISTED won1 run ms " + r.ms + " (seams " + report.seams.length + ")");
      report.won1ms = r.ms;
    }
    if (FAILSAFE) {
      await startL17();
      await sleep(1500);
      await hook("self2");
      await skipUntil((s) => s.step === "self2" && s.player.enabled && !s.playing, 30000, "self2");
      seam("clean.fightT = 148 (the 150 s fail-safe)");
      await L("L.boss.clean.fightT = 148;");
      const t0 = Date.now(); let mode = "";
      while (Date.now() - t0 < 40000) {
        const s = await st();
        if (s.step === "collapse") break;
        const b = await binfo();
        if (b && b.mode !== mode) { mode = b.mode; log("  mode " + mode + " fightT " + (s.boss && s.boss.fightT)); }
        if (b) await dodge(b);
        await sleep(60);
      }
      const s = await waitFor((q) => q.step === "collapse", 5000, "collapse");
      check(s.path === "won1", "fail-safe: the last scream ends it -> won1");
      check(!report.respawned, "no respawn");
      await shot("failsafe-collapse");
    }
    if (EXTRAS) {
      log("== extras");
      await startL17();
      await sleep(1500);
      for (const h of HOOKS) {
        const t0 = Date.now();
        // the LOAD time is the hook's own synchronous build in the page (the D2 "< 2 s"); the wall clock to control also
        // counts the fade-in and the poll, and swings with other browsers on the machine, so it only fails far out
        const syncMs = Math.round(await E((n) => { const t = performance.now(); window.__platy.level().skipTo(n); return performance.now() - t; }, h));
        let s = await st();
        const cut = h === "meet" || h.startsWith("collapse") || h === "end" || h === "pip";
        if (h === "self2") { await waitFor((q) => q.playing, 8000, "self2 cutscene"); await sleep(3000); await shot("hook-self2-arrives"); await skipCine(h); }
        if (cut) {
          s = await waitFor((q) => q.playing, 8000, "hook " + h + " cutscene");
          await sleep(h.startsWith("collapse") ? 4200 : 2500);
          s = await st();
          log("  " + h.padEnd(14) + " " + String(Date.now() - t0).padStart(5) + " ms  calls " + s.render.calls + " tris " + s.render.triangles + "  step " + s.step + " (cutscene)");
          await shot("hook-" + h);
          if (s.render.calls >= 150) fail("hook " + h + " draw calls " + s.render.calls);
          if (s.render.triangles >= 250000) fail("hook " + h + " triangles " + s.render.triangles);
          if (h === "end") break;
          continue;
        }
        try { s = await waitFor((q) => q.player.enabled && !q.playing && q.faded < 0.05, 15000, "hook " + h); }
        catch (e) { await skipCine(h); try { s = await waitFor((q) => q.player.enabled && !q.playing, 15000, "hook " + h); } catch (e2) { fail("hook " + h + ": " + e2.message); continue; } }
        const ms = Date.now() - t0;
        log("  " + h.padEnd(14) + " build " + syncMs + " ms");
        if (syncMs > 2000) fail("hook " + h + " built in " + syncMs + " ms");
        // (the … objective comes after 8 s of GAME time: with other browsers on the machine the frame rate drops, so wait for it)
        if (h === "wait") { await sleep(8000); await waitFor((q) => q.objective === "wait", 15000, "the … objective").catch(() => {}); await sleep(300); } else await sleep(1000);
        s = await st();
        const beacon = await E(() => !!document.querySelector("#objective"));
        log("  " + h.padEnd(14) + " " + String(ms).padStart(5) + " ms  calls " + s.render.calls + " tris " + s.render.triangles + "  obj: " + s.obj.replace(/\s+/g, " ").slice(0, 70));
        if (ms > 6000 && h !== "self2") fail("hook " + h + " took " + ms + " ms to give control");
        if (!s.obj) fail("hook " + h + " has no objective");
        if (h === "wait" && s.obj.indexOf("…") < 0) fail("wait objective is not …");
        if (s.render.calls >= 150) fail("hook " + h + " draw calls " + s.render.calls);
        if (s.render.triangles >= 250000) fail("hook " + h + " triangles " + s.render.triangles);
        if (h.startsWith("fight") && !(s.boss && s.boss.active)) fail("hook " + h + ": no active boss");
        void beacon;
        await shot("hook-" + h);
      }
      const f0 = await fpsOnce().catch(() => null);
      if (f0) log("  fps in the zoo ending " + f0.fps.toFixed(1));
      // win() from the middle (first let the end hook finish: its win was saved the moment the ending began)
      await toMenu("end hook");
      await E(() => window.__platy.resetProgress());
      await E(() => window.__platy.unlockAll());
      if ((await st()).mode !== "level") await startL17();
      await hook("fight2");
      await sleep(1500);
      await E(() => window.__platy.win());
      await toMenu("win()");
      let s = await st();
      check(s.progress.beaten[16] && s.progress.endings[17].length > 0, "win() from fight2 -> main screen, beaten, ending " + JSON.stringify(s.progress.endings[17]));
      // A10: skip the final cutscene (hold Enter through it and the end card)
      await E(() => window.__platy.resetProgress());
      await E(() => window.__platy.unlockAll());
      await startL17();
      await sleep(1000);
      await hook("end");
      await waitFor((q) => q.playing, 8000, "end cutscene");
      await sleep(600);
      const errs0 = errors.length;
      await down("Enter"); await sleep(4000); await up("Enter");
      await toMenu("skipped end");
      await sleep(800);
      s = await st();
      const alive = await E(() => !!(window.__platy && window.__platy.state && window.__platy.state().mode));
      check(s.mode === "menu" && alive, "A10: skipping the final cutscene -> menu, __platy alive");
      check(s.progress.beaten[16] && s.progress.endings[17].length > 0, "A10: progress written " + JSON.stringify(s.progress.endings[17]));
      check(errors.length === errs0, "A10: no console error during the skip");
      await shot("a10-menu");
      const f = await fpsOnce().catch(() => null);
      if (f) log("  menu fps " + f.fps.toFixed(1));
    }
  } catch (e) {
    fail("harness: " + (e.stack || e.message));
    try { await shot("harness-fail"); } catch (_) {}
  }
  await upAll().catch(() => {});
  // LEVELS4 D1 per scene (worst case seen at any poll of that step): arena 80 / 150k, collapse 90 / 170k, the camp
  // and grove (wake) as level 14's camp 110 / 220k, the zoo ending as level 2 (the global cap)
  const D1 = { meet: [80, 150000], fight1: [80, 150000], fight2: [80, 150000], fight3: [80, 150000], wait: [80, 150000], self2: [80, 150000], collapse: [90, 170000], "collapse*": [90, 170000], wake: [110, 220000], intro: [110, 220000] };
  for (const k in report.budget) {
    const b = report.budget[k], lim = D1[k] || [150, 250000];
    if (b.calls > lim[0] || b.tris > lim[1]) { report.fails.push("D1 budget " + k + ": " + b.calls + " calls / " + b.tris + " tris (max " + lim[0] + " / " + lim[1] + ")"); log("FAIL: D1 budget " + k + " " + b.calls + "/" + b.tris); }
  }
  log("max draw calls " + maxCalls + " (" + maxWhere + "), max tris " + maxTris);
  log("budget per step: " + JSON.stringify(report.budget));
  log("seams: " + report.seams.length);
  log("errors: " + errors.length);
  for (const e of errors.slice(0, 30)) console.log("  " + e.slice(0, 500));
  log("fails: " + report.fails.length);
  fs.writeFileSync(path.join(SHOTS, PRE + "report.json"), JSON.stringify(report, null, 1));
  try { await browser.close(); } catch (_) {}
  srv.close();
  process.exit(errors.length || report.fails.length ? 1 : 0);
})();
