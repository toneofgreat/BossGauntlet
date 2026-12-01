// Level 16 "THE MILITARY BASE": browser playthrough (modelled on playtest-l13.cjs).
//   node tools/playtest-l16.cjs --play          camp .. home (the normal ending, real keys) -> main screen, 16 beaten, 17 unlocked
//   node tools/playtest-l16.cjs --secret        from a FRESH save: barracks -> the baby -> babyEscape -> raise -> wizard -> loss -> teach
//                                               -> main screen: 16 NOT beaten, 17 locked, hasEnding(16,"secret"), hat badge; then
//                                               the normal ending after it (home) -> beaten + unlocked
//   node tools/playtest-l16.cjs --extras        every skipTo hook: objective, marker, budget, load time; win() from a mid hook;
//                                               the A10 "skip the final cutscene" check
//   node tools/playtest-l16.cjs --from=motorpool / --only=barracks      start at / play just one beat of the normal path
// Real keys (WASD, Space, Shift, E, J, L, R, F, 1-4, Enter to skip cutscenes); the seam reads state, aims the camera and
// only teleports (logged as a fallback) when a walk gets stuck. Screenshots: tools/shots/l16-NNN-name.png.
const http = require("http");
const fs = require("fs");
const path = require("path");
const puppeteer = require(path.join(__dirname, "..", "..", "node_modules", "puppeteer"));

const ROOT = path.join(__dirname, "..");
const SHOTS = path.join(__dirname, "shots");
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".json": "application/json" };
const arg = (k) => { const a = process.argv.find((x) => x.startsWith("--" + k + "=")); return a ? a.split("=")[1] : null; };
const FROM = arg("from"), ONLY = arg("only"), UNTIL = arg("until");
const PLAY = process.argv.includes("--play"), SECRET = process.argv.includes("--secret"), EXTRAS = process.argv.includes("--extras");
const PRE = "l16-" + (SECRET ? "s-" : PLAY ? "p-" : FROM ? FROM + "-" : ONLY ? ONLY + "-" : EXTRAS ? "x-" : "");
const BEATS = ["camp", "approach", "fence", "motorpool", "barracks", "yard", "bertha", "hq", "escape", "home"];
const HOOKS = ["camp", "approach", "fence", "motorpool", "barracks", "yard", "bertha", "hq", "escape", "home", "babyEscape", "raise", "wizard", "loss", "teach"];
const CUTSCENE_HOOKS = { raise: true, loss: true };       // these hooks are cutscenes: no objective by design

function serve() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split("?")[0]);
      if (p.endsWith("/")) p += "index.html";
      if (p.startsWith("/platypus/")) p = p.slice(9);
      const file = p === "/platyfy-online.js" ? path.join(ROOT, "..", "platyfy-online.js") : path.join(ROOT, p);
      if (!file.startsWith(path.join(ROOT, ".."))) { res.writeHead(403); res.end(); return; }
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
  const url = "http://127.0.0.1:" + srv.address().port + "/index.html";
  const browser = await puppeteer.launch({
    headless: true,
    args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--window-size=1280,720", "--autoplay-policy=no-user-gesture-required", "--mute-audio"],
    defaultViewport: { width: 1280, height: 720 },
  });
  const LIMIT = +(arg("limit") || 900) * 1000;
  let page = null;
  setTimeout(async () => { console.log("WATCHDOG: " + LIMIT / 1000 + " s, closing"); try { await page.screenshot({ path: path.join(SHOTS, PRE + "watchdog.png") }); } catch (_) {} try { await browser.close(); } catch (_) {} srv.close(); process.exit(2); }, LIMIT).unref();
  const errors = [];
  const report = { steps: [], errors, fallbacks: [], seamTeleports: [], budget: {}, fails: [], times: {} };
  let n = 0;
  page = await browser.newPage();
  page.on("pageerror", (e) => errors.push("pageerror: " + (e.stack || e.message || e)));
  page.on("console", (m) => { if (((m.location && m.location()) || {}).url && m.location().url.includes("/api/platypus/")) return; if (m.type() === "error" || m.type() === "warning") errors.push(m.type() + ": " + m.text()); });
  page.on("requestfailed", (r) => errors.push("requestfailed: " + r.url()));

  const T0 = Date.now();
  const log = (m) => { m = "[" + ((Date.now() - T0) / 1000).toFixed(0).padStart(3) + "s] " + m; report.steps.push(m); console.log(m); };
  const fail = (m) => { report.fails.push(m); log("FAIL: " + m); };
  const fallback = (m) => { report.fallbacks.push(m); log("FALLBACK: " + m); };
  const shot = async (name) => { n++; const f = path.join(SHOTS, PRE + String(n).padStart(3, "0") + "-" + name + ".png"); await page.screenshot({ path: f }); return f; };
  let maxCalls = 0, maxTris = 0, maxWhere = "";
  const st = async () => {
    const s = await page.evaluate(() => {
      const d = window.__platy; if (!d) return null;
      const s = d.state();
      s.obj = (document.getElementById("objective") || {}).textContent || "";
      s.dead = !!d.ctx.health.dead;
      s.respawning = !!d.ctx.checkpoint.respawning;
      s.playing = d.cinema.playing;
      s.faded = d.cinema.faded;
      s.worldName = d.world ? d.world.name : "";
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
      if (Date.now() - t0 > ms) throw new Error("timeout waiting for " + label + " (step=" + (s && s.step) + " obj=" + (s && s.obj) + " act=" + (s && s.action) + ")");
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
  const L16 = (body) => E(new Function("const d = window.__platy, L = d.ctx.debug.level16; " + body));
  async function walk(target, o) {
    o = o || {};
    const stop = o.stop === undefined ? 0.5 : o.stop, tEnd = Date.now() + (o.timeout || 20000);
    let lastX = 1e9, lastZ = 1e9, lastT = Date.now(), jumps = 0, res = "timeout", detourT = 0, detourSide = 1;
    if (o.sneak) await down("ShiftLeft");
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
      if (o.each) await o.each(s, t, d);
      if (Math.hypot(s.player.x - lastX, s.player.z - lastZ) > 0.25) { lastX = s.player.x; lastZ = s.player.z; lastT = Date.now(); jumps = 0; }
      else if (s.player.enabled && Date.now() - lastT > 1100 + jumps * 700) {
        if (jumps >= 7) { res = "stuck"; break; }
        jumps++;
        if (jumps >= 2 && !o.noDetour) { detourSide = jumps % 2 ? 1 : -1; detourT = Date.now() + 1300 + jumps * 250; lastT = Date.now() + 1200; }
        else if (!o.noJump) { await press("Space"); lastT = Date.now(); }
      }
      await sleep(50);
    }
    await up("KeyW");
    if (o.sneak) await up("ShiftLeft");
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
  async function walkPts(pts, o, why) {
    for (const p of pts) {
      const r = await go(p, Object.assign({ stop: 1.2, timeout: 30000 }, o || {}), why);
      if (r === "until" || r === "died") return r;
    }
    return "ok";
  }
  async function skipCine(label) {
    const s = await st();
    if (!s.playing) return false;
    await down("Enter"); await sleep(1300); await up("Enter");
    await sleep(500);
    log("  skipped cutscene " + (label || ""));
    return true;
  }
  async function skipUntil(pred, ms, label) {
    const t0 = Date.now();
    for (;;) { const s = await st(); if (pred(s)) return s; if (s.playing) await skipCine(label); else await sleep(200); if (Date.now() - t0 > (ms || 30000)) throw new Error("timeout: " + label + " (step " + s.step + ")"); }
  }
  async function waitPlay(step, ms) { return waitFor((s) => s.step === step && s.player.enabled && !s.playing && !s.respawning, ms || 25000, step + " playable"); }
  const fpsOnce = () => page.evaluate(() => new Promise((res) => {
    const gaps = []; let last = performance.now(); const t0 = last;
    function f(t) { gaps.push(t - last); last = t; if (t - t0 < 2500) requestAnimationFrame(f); else { gaps.sort((a, b) => a - b); res({ fps: gaps.length / ((t - t0) / 1000), p95: gaps[(gaps.length * 0.95) | 0] }); } }
    requestAnimationFrame(f);
  }));

  // =========================================================================================== start
  await page.goto(url, { waitUntil: "load" });
  await page.waitForFunction(() => window.__platy && !document.getElementById("levelBtn").disabled, { timeout: 60000 });
  if (SECRET) await E(() => { window.__platy.resetProgress(); window.__platy.unlock(16); });
  else await E(() => { window.__platy.unlockAll(); });
  const start16 = async () => {
    await E(() => window.__platy.startLevel(16));
    await page.waitForFunction(() => { const s = window.__platy.state(); return s.mode === "level" && s.levelN === 16; }, { timeout: 60000 });
  };
  const prog = () => E(() => { const p = window.__platy.progress; return { b16: p.isBeaten(16), u17: p.isUnlocked(17), sec: p.hasEnding(16, "secret"), nor: p.hasEnding(16, "normal"), hat: !!document.querySelector(".hatOn") }; });

  // ------------------------------------------------------------------------- fighting helpers
  // the nearest live soldier: { x, z, d, behind }
  const nearestFoe = () => L16("const p = d.player; let b = null, bd = 99; for (const e of L.combat.enemies) { if (!e.alive) continue; const dd = Math.hypot(e.x - p.x, e.z - p.z); if (dd < bd) { bd = dd; b = e; } } return b ? { x: b.x, z: b.z, d: bd, aware: !!b.aware } : null;");
  async function shootNear(maxD) {
    const f = await nearestFoe();
    if (!f || f.d > (maxD || 14)) return false;
    await aimAt(f.x, f.z);
    if (f.d < 1.8) { await press("KeyJ"); await sleep(250); return true; }
    await down("KeyF"); await sleep(350); await up("KeyF");
    return true;
  }
  // beat one tank with real input: get behind, E, Space on the tells, L x3, R
  async function beatTank(i, ms) {
    const t0 = Date.now(); let climbs = 0, deaths = 0;
    let logT = Date.now();
    while (Date.now() - t0 < (ms || 150000)) {
      const s = await st();
      const T = await L16("const t = L.tanks.list[" + i + "]; return { x: t.x, z: t.z, yaw: t.yaw, alive: t.alive, used: t.used, scale: t.scale };");
      if (Date.now() - logT > 25000) { logT = Date.now(); log("    tank " + i + " at " + T.x.toFixed(1) + "," + T.z.toFixed(1) + " me " + s.player.x.toFixed(1) + "," + s.player.z.toFixed(1) + " act " + s.action + " riding " + (s.tanks && s.tanks.riding) + " climbs " + climbs); }
      if (!T.used || !T.alive) { log("    tank " + i + " stopped (climbs " + climbs + ", deaths " + deaths + ")"); return true; }
      if (s.dead || s.respawning) { deaths++; await upAll(); await waitFor((q) => !q.respawning && q.player.enabled, 15000, "respawn"); continue; }
      if (s.playing) { await sleep(200); continue; }
      if (s.tanks && s.tanks.riding === i) {
        await up("KeyW");
        if (s.tanks.tell > 0) { await press("Space"); await sleep(120); continue; }
        if (s.tanks.hatch < 3) { await press("KeyL"); await sleep(560); continue; }
        await press("KeyR"); await sleep(900); continue;
      }
      if (s.action === "Climb on (E)") { await up("KeyW"); await press("KeyE"); climbs++; await sleep(300); continue; }
      // behind the tank
      const bx = T.x - Math.sin(T.yaw) * 3.4 * T.scale, bz = T.z - Math.cos(T.yaw) * 3.4 * T.scale;
      const d = Math.hypot(bx - s.player.x, bz - s.player.z);
      // a soldier in the face: deal with him first
      const f = await nearestFoe();
      if (f && f.d < 6 && f.aware) { await up("KeyW"); await shootNear(6); continue; }
      // swing wide round the front of the tank
      const tx = s.player.x - T.x, tz = s.player.z - T.z, fwd = tx * Math.sin(T.yaw) + tz * Math.cos(T.yaw);
      let gx = bx, gz = bz;
      if (fwd > -1 && Math.hypot(tx, tz) < 7) { const side = tx * Math.cos(T.yaw) - tz * Math.sin(T.yaw) > 0 ? 1 : -1; gx = T.x + Math.cos(T.yaw) * 4.5 * side - Math.sin(T.yaw) * 1.5; gz = T.z - Math.sin(T.yaw) * 4.5 * side - Math.cos(T.yaw) * 1.5; }
      await aimAt(gx, gz);
      if (d > 0.6) await down("KeyW"); else await up("KeyW");
      await sleep(80);
    }
    await upAll();
    return false;
  }

  // ------------------------------------------------------------------------- the beats, played (normal path)
  async function playCamp() {
    await waitFor((s) => s.step === "camp" && s.playing, 40000, "camp cutscene");
    await sleep(4500); await shot("recap-card");
    await sleep(3000); await shot("camp-pip");
    await skipCine("camp");
    await waitPlay("camp");
    await shot("camp-play");
    const T = await L16("return L.jungle.P.campGate;");
    await go({ x: T.x, z: T.z }, { stop: 1.5, timeout: 40000, until: (q) => q.step !== "camp" }, "camp gate");
    await waitFor((s) => s.step === "approach", 20000, "approach");
  }
  async function playApproach() {
    await waitFor((s) => s.step === "approach" && s.playing, 20000, "overlook");
    await sleep(2500); await shot("overlook");
    await sleep(4500); await shot("overlook-office");
    await skipCine("overlook");
    await waitPlay("approach");
    const P = await L16("return L.fort.P;");
    await walkPts([{ x: -10, z: -14 }, { x: P.gapOut.x, z: P.gapOut.z - 2 }], { until: (s) => s.step !== "approach" });
    await waitFor((s) => s.step === "fence", 15000, "fence");
  }
  async function playFence() {
    await waitPlay("fence");
    await shot("fence");
    const P = await L16("return L.fort.P;");
    // wait for the west searchlight to be away from the gap
    await go({ x: P.gapOut.x, z: P.gapOut.z - 0.6 }, { stop: 0.5, sneak: true, timeout: 15000 }, "gap");
    const a = await waitFor((s) => s.action === "Crawl through (E)" || s.player.z > 0.5, 6000, "crawl prompt").catch(() => null);
    if (a && a.action === "Crawl through (E)") { await press("KeyE"); await sleep(3500); }
    await shot("through-the-gap");
    // across the strip in the dark, sneaking, to the motor pool
    const route = [{ x: -15, z: 6 }, { x: -12, z: 12 }, { x: -12, z: 18 }, { x: -10, z: 22.5 }];
    for (let tries = 0; tries < 6; tries++) {
      const r = await walkPts(route, { sneak: true, stop: 1.2, until: (s) => s.step !== "fence" || s.dead });
      const s = await st();
      if (s.step !== "fence") break;
      if (s.dead || s.respawning) { log("    caught at the fence, retry"); await waitFor((q) => !q.respawning && q.player.enabled, 15000, "respawn"); continue; }
      void r;
    }
    await waitFor((s) => s.step === "motorpool", 15000, "motorpool");
  }
  async function playMotor() {
    await waitPlay("motorpool");
    await shot("motorpool");
    const ok0 = await beatTank(0, 200000);
    await shot("tank0-down");
    const ok1 = await beatTank(1, 200000);
    if (!ok0 || !ok1) throw new Error("tanks not beaten");
    const s = await st();
    log("  tanks: " + JSON.stringify(s.tanks));
    await waitFor((q) => q.step === "barracks", 15000, "barracks");
  }
  async function playBarracks() {
    await waitPlay("barracks");
    await shot("barracks-door");
    const P = await L16("return L.fort.P.barracks;");
    await walkPts([{ x: P.door.x, z: P.door.z - 0.6 }, { x: P.door.x, z: P.door.z + 2.2 }, { x: P.door.x, z: 48 }, { x: -9.6, z: 52.2 }, { x: P.door.x, z: 56 }, { x: P.farDoor.x, z: P.farDoor.z }], { sneak: true, stop: 0.6 });
    await sleep(400);
    let s = await st();
    await shot("barracks-inside");
    if (s.awake) fail("the barracks woke up while sneaking");
    else log("  through the barracks without waking anyone");
    if (s.goalOnBaby) fail("the marker pointed at the baby");
    s = await waitFor((q) => q.action === "Open the door (E)", 5000, "door prompt");
    await press("KeyE");
    await waitFor((q) => q.step === "yard", 10000, "yard");
  }
  // p: where to go; follow = walk to the level's own marker (s.goal) instead, like a child following it
  async function fightTo(p, done, ms, follow) {
    const t0 = Date.now(); let deaths = 0;
    while (Date.now() - t0 < (ms || 200000)) {
      const s = await st();
      if (done(s)) return deaths;
      if (s.dead || s.respawning) { deaths++; await upAll(); await waitFor((q) => !q.respawning && q.player.enabled, 15000, "respawn"); continue; }
      if (s.playing || !s.player.enabled) { await sleep(200); continue; }
      const f = await nearestFoe();
      // out of ammo: no more standing still clicking an empty blaster; sting only what is in reach, else keep going
      if (f && f.d < 9 && Math.random() < 0.5 && (s.ammo > 0 || f.d < 1.8)) { await up("KeyW"); await shootNear(9); if (s.ammo === 0 && f.d < 2.5) await press("KeyJ"); continue; }
      const r = await walk((q) => (follow && q.goal ? q.goal : p), { stop: 1.2, timeout: 2500, until: done });
      if (r === "ok" || r === "until") { if (done(await st())) return deaths; }
    }
    throw new Error("fightTo timed out");
  }
  async function playYard() {
    await waitPlay("yard");
    await shot("yard-alarm");
    const H = await L16("return L.fort.P.hq;");
    await fightTo({ x: H.door.x - 2, z: H.door.z - 6 }, (s) => s.step !== "yard", 200000, true);
    await waitFor((s) => s.step === "bertha", 15000, "bertha");
  }
  async function playBertha() {
    await waitPlay("bertha");
    await sleep(1500); await shot("big-bertha");
    const ok = await beatTank(2, 300000);
    if (!ok) throw new Error("Big Bertha not beaten");
    await shot("bertha-down");
    await waitFor((s) => s.step === "hq", 20000, "hq");
  }
  async function playHq() {
    await waitPlay("hq");
    await shot("hq-door");
    const H = await L16("return L.fort.P.hq;");
    const pts = [{ x: H.stairs.x, z: H.stairs.z }, { x: 4, z: 93.6 }, { x: 4, z: 94.6 }, { x: 9, z: 94.4 }, { x: H.officeDoor.x, z: H.officeDoor.z }, { x: H.office.x, z: H.office.z }, { x: H.bearAt.x, z: H.bearAt.z }];
    for (const p of pts) {
      const r = await walk(() => p, { stop: 0.6, timeout: 15000 });
      if (r === "died") { await waitFor((q) => !q.respawning && q.player.enabled, 15000, "respawn"); }
      const f = await nearestFoe();
      if (f && f.d < 5) { for (let k = 0; k < 6; k++) { await shootNear(6); const g = await nearestFoe(); if (!g || g.d > 6) break; } }
      if (r === "stuck" || r === "timeout") { fallback("hq walk " + r); await tp(p.x, p.z, "hq"); }
    }
    await shot("office");
    await waitFor((s) => s.action === "Take the toy bear (E)", 6000, "bear prompt");
    await press("KeyE");
    await sleep(1500); await shot("its-soft");
    await skipUntil((s) => s.step === "escape" && s.player.enabled && !s.playing, 20000, "escape");
  }
  // walk a route; after a death, carry on from the waypoint nearest the respawn
  async function runRoute(route, stepName, o) {
    o = o || {};
    let i = 0, deaths = 0;
    { const q = await st(); let bd = 1e9; route.forEach((p, k) => { const dd = Math.hypot(p.x - q.player.x, p.z - q.player.z); if (dd < bd) { bd = dd; i = k; } }); }
    while (i < route.length) {
      const s = await st();
      if (s.step !== stepName) return "until";
      const r = await walk(() => route[i], Object.assign({ stop: 1.0, timeout: 25000, until: (q) => q.step !== stepName }, o));
      if (r === "until") return r;
      if (r === "died") {
        deaths++; if (deaths > 8) throw new Error("too many deaths in " + stepName);
        await waitFor((q) => !q.respawning && q.player.enabled, 15000, "respawn");
        const q = await st(); let bi = 0, bd = 1e9;
        route.forEach((p, k) => { const dd = Math.hypot(p.x - q.player.x, p.z - q.player.z); if (dd < bd) { bd = dd; bi = k; } });
        log("    died in " + stepName + " (" + deaths + "), on from waypoint " + bi); i = bi; continue;
      }
      if (r === "stuck" || r === "timeout") { fallback(stepName + " walk " + r + " to " + JSON.stringify(route[i])); await shot("stuck-" + stepName); await tp(route[i].x, route[i].z, stepName); }
      i++;
    }
    return "ok";
  }
  const skirmish = async (q) => { if (Math.random() < 0.08) { const f = await nearestFoe(); if (f && f.d < 7 && f.aware) { await up("KeyW"); await shootNear(7); } } };
  async function playEscape() {
    await waitPlay("escape");
    const s0 = await st();
    if (s0.carrying !== "bear") fail("escape without the bear");
    const P = await L16("return L.fort.P;");
    const H = P.hq;
    const out = [{ x: H.officeDoor.x, z: H.officeDoor.z }, { x: 9, z: 94.2 }, { x: 4, z: 94.4 }, { x: 4, z: 93 }, { x: 4, z: 87.4 }, { x: 4, z: 84 }, { x: 10, z: 70 }, { x: 12, z: 56 }, { x: 12, z: 50 }, { x: 18, z: 36 }, { x: 18, z: 10 }];
    for (let round = 0; round < 8; round++) {
      const s = await st();
      if (s.step !== "escape") break;
      if (!s.gate) {
        const toCharge = out.concat([{ x: P.charge.x, z: P.charge.z }]);
        if (!s.charge) {
          await runRoute(toCharge, "escape", { each: skirmish });
          const a = await waitFor((q) => q.action === "Take the gate charge (E)" || q.charge, 4000, "charge prompt").catch(() => null);
          if (a && !a.charge) { await press("KeyE"); await sleep(300); }
          if (!(await st()).charge) continue;
        }
        const r = await runRoute(toCharge.concat([{ x: P.gate.x, z: P.gate.z + 0.8 }]), "escape", { each: skirmish });
        if (r !== "ok") continue;
        const b = await waitFor((q) => q.action === "Set the charge (E)", 4000, "set prompt").catch(() => null);
        if (b) { await press("KeyE"); await walk(() => ({ x: P.gate.x + 7, z: 7 }), { stop: 1, timeout: 6000 }); await sleep(2800); await shot("gate-blown"); }
        log("  gate blown: " + (await st()).gate);
        continue;
      }
      await runRoute(out.concat([{ x: P.gate.x, z: 2 }, { x: P.gate.x, z: -1 }, { x: P.gate.x, z: -6 }]), "escape", { each: skirmish });
    }
    await waitFor((q) => q.step === "home", 20000, "home");
  }
  async function playHome() {
    await waitPlay("home");
    await shot("home");
    for (let k = 0; k < 8; k++) {
      const r = await walk(async () => { const p = await L16("return { x: L.friend.x, z: L.friend.z };"); return p; }, { stop: 1.2, timeout: 30000, until: (q) => q.action === "Give the bear (E)" });
      if (r === "until" || r === "ok") break;
    }
    await waitFor((s) => s.action === "Give the bear (E)", 6000, "give prompt");
    await press("KeyE");
    await sleep(6000); await shot("pip-hugs-the-bear");
    await sleep(9000); await shot("pip-asleep");
    await waitFor((s) => s.step === "done" || s.mode === "menu", 60000, "end card");
    { const r = (await st()).run; log("  run timer: " + (r.ms / 1000).toFixed(1) + " s (assisted " + r.assisted + ", result " + JSON.stringify(r.result) + ")"); }
    await sleep(2500); await shot("end-card");
    await waitFor((s) => s.mode === "menu", 60000, "main screen");
    await sleep(1500);
    const p = await prog();
    log("  back on the main screen: " + JSON.stringify(p));
    if (!p.b16 || !p.u17) fail("normal ending did not beat 16 / unlock 17: " + JSON.stringify(p));
  }
  const PLAYERS = { camp: playCamp, approach: playApproach, fence: playFence, motorpool: playMotor, barracks: playBarracks, yard: playYard, bertha: playBertha, hq: playHq, escape: playEscape, home: playHome };

  // ------------------------------------------------------------------------- the secret path
  async function playSecret() {
    await start16();
    await sleep(1500);
    await E(() => window.__platy.skipTo("barracks"));
    await waitPlay("barracks");
    const B = await L16("return L.fort.P.barracks;");
    // sneak down the aisle to the far end, then along the north wall to the corner (listening: the giggle)
    await walkPts([{ x: B.door.x, z: B.door.z - 0.6 }, { x: B.door.x, z: B.door.z + 2.2 }, { x: B.door.x, z: 48 }, { x: -9.6, z: 52.2 }, { x: B.door.x, z: 56 }, { x: B.door.x, z: 61.6 }], { sneak: true, stop: 0.6 });
    let s = await st();
    if (s.action && s.action.indexOf("bed") >= 0) fail("baby prompt in the aisle");
    // 1.6 m away facing the gap: no prompt
    await walk(() => ({ x: -4.8, z: 61.7 }), { sneak: true, stop: 0.3, timeout: 15000 });
    await aimAt(B.gap.x, B.gap.z); await down("ShiftLeft"); await down("KeyW"); await sleep(120); await up("KeyW"); await up("ShiftLeft");
    await sleep(300); s = await st();
    const d1 = Math.hypot(s.player.x - B.gap.x, s.player.z - B.gap.z);
    log("  at " + d1.toFixed(2) + " m from the gap: action='" + s.action + "'");
    if (d1 > 1.2 && s.action) fail("baby prompt at " + d1.toFixed(2) + " m");
    // close, facing AWAY: no prompt
    await walk(() => ({ x: -3.55, z: 61.35 }), { sneak: true, stop: 0.15, timeout: 15000 });
    await aimAt(-8, 63); await down("ShiftLeft"); await down("KeyW"); await sleep(140); await up("KeyW"); await up("ShiftLeft");
    await sleep(300); s = await st();
    const d2 = Math.hypot(s.player.x - B.gap.x, s.player.z - B.gap.z);
    log("  at " + d2.toFixed(2) + " m facing away: action='" + s.action + "'");
    if (s.action && s.action.indexOf("bed") >= 0) fail("baby prompt while facing away");
    // close and facing the gap: the prompt
    await aimAt(B.gap.x, B.gap.z); await down("ShiftLeft"); await down("KeyW"); await sleep(160); await up("KeyW"); await up("ShiftLeft");
    s = await waitFor((q) => q.action === "Look behind the bed (E)", 4000, "look prompt").catch(() => null);
    const s2 = await st();
    log("  at " + Math.hypot(s2.player.x - B.gap.x, s2.player.z - B.gap.z).toFixed(2) + " m facing the gap: action='" + s2.action + "'");
    if (!s) { fail("no baby prompt facing the gap"); await shot("no-baby-prompt"); return; }
    if (s2.obj.toLowerCase().indexOf("baby") >= 0) fail("an objective mentions the baby before it is taken");
    if (s2.goalOnBaby) fail("the marker pointed at the baby");
    await press("KeyE");
    await sleep(2200); await shot("the-baby");
    await waitFor((q) => !q.playing && q.action === "Take the baby (E)", 12000, "take prompt");
    await press("KeyE");
    await waitFor((q) => q.step === "babyEscape" && q.carrying === "baby", 8000, "babyEscape");
    await shot("baby-in-the-sling");
    // home with the baby: hold E on every "!"
    const P = await L16("return L.fort.P;");
    const route = [{ x: -8, z: 56 }, { x: -9.6, z: 52.2 }, { x: -8, z: 48 }, { x: -8, z: 44 }, { x: -8, z: 39.5 }, { x: -12, z: 30 }, { x: -12, z: 18 }, { x: -13, z: 8 }, { x: P.gapIn.x, z: P.gapIn.z }, { x: P.gapOut.x, z: P.gapOut.z - 1 }, { x: P.gapOut.x, z: -6 }];
    let shh = 0;
    const each = async (q) => {
      if (q.action === "Shh… (hold E)") {
        await up("KeyW"); await down("KeyE"); await sleep(1250); await up("KeyE"); shh++;
      }
    };
    for (let i = 0; i < route.length; i++) {
      const r = await walk(() => route[i], { sneak: true, stop: 1.1, timeout: 40000, each, until: (q) => q.step !== "babyEscape" });
      if (r === "until") break;
      if (r === "died") { log("    caught with the baby, from the checkpoint"); await waitFor((q) => !q.respawning && q.player.enabled, 15000, "respawn"); i = -1; continue; }
      if (r === "stuck" || r === "timeout") { fallback("babyEscape walk " + r); await tp(route[i].x, route[i].z, "babyEscape"); }
    }
    log("  rocked the baby quiet " + shh + " time(s)");
    await waitFor((q) => q.step === "raise", 20000, "raise");
    await sleep(4000); await shot("raise-tribe");
    await skipCine("raise");
    // the montage: 6 shots, each skippable
    for (let k = 0; k < 6; k++) {
      await sleep(2500);
      const q = await st();
      if (q.step !== "raise") break;
      await shot("montage-" + q.montage);
      await skipCine("montage " + q.montage);
    }
    await waitFor((q) => q.step === "wizard" && q.ws && q.ws.on, 30000, "wizard");
    await sleep(1500); await shot("wizard-side");
    await sayLines("wizard");
    await waitFor((q) => q.step === "loss", 30000, "loss");
    await sleep(3000); await shot("loss-wobble");
    await skipCine("loss 1");
    await sleep(2500); await shot("loss-zoo");
    await skipCine("loss 2");
    await sleep(2000); await shot("loss-tear");
    await skipCine("loss 3");
    await waitFor((q) => q.step === "teach" && q.ws && q.ws.on, 30000, "teach");
    await sleep(1500); await shot("teach");
    await sayLines("teach");
    await waitFor((q) => q.step === "done" || q.mode === "menu", 30000, "secret end card");
    await sleep(3000); await shot("secret-end-card");
    await waitFor((q) => q.mode === "menu", 60000, "main screen");
    await sleep(3500);
    await shot("menu-hat");
    const p = await prog();
    log("  after the secret ending: " + JSON.stringify(p));
    if (p.b16) fail("secret ending marked 16 beaten");
    if (p.u17) fail("secret ending unlocked 17");
    if (!p.sec) fail("no 16.end_secret");
    if (!p.hat) fail("no hat badge on circle 16");
    // then the normal ending: beaten + unlocked
    await start16();
    await sleep(1500);
    await E(() => window.__platy.skipTo("home"));
    await playHome();
  }
  async function sayLines(stepName) {
    let lines = 0, gest = 0;
    const t0 = Date.now();
    while (Date.now() - t0 < 180000) {
      const s = await st();
      if (s.step !== stepName) break;
      if (s.ws && s.ws.finished) break;
      if (s.action === "Say it (E)") {
        if (gest < 2) { await press(String(gest + 1)); gest++; await sleep(400); }
        await press("KeyE"); lines++; await sleep(600);
        if (lines === 7 || lines === 3) await shot(stepName + "-line" + lines);
      } else await sleep(250);
    }
    log("  " + stepName + ": said " + lines + " lines");
  }

  try {
    if (SECRET) {
      log("== secret path (fresh save)");
      await playSecret();
    } else if (!EXTRAS || PLAY || FROM || ONLY) {
      await start16();
      const from = ONLY || FROM || "camp";
      if (from !== "camp") { await sleep(1500); await E((n) => window.__platy.skipTo(n), from); }
      const i0 = BEATS.indexOf(from), i1 = ONLY ? i0 : UNTIL ? BEATS.indexOf(UNTIL) : BEATS.length - 1;
      const tRun = Date.now();
      for (let i = i0; i <= i1; i++) {
        const b = BEATS[i];
        log("== " + b);
        const tb = Date.now();
        try { await PLAYERS[b](); }
        catch (e) { fail(b + ": " + e.message); await shot("fail-" + b); break; }
        report.times[b] = Math.round((Date.now() - tb) / 1000);
      }
      log("beat times (s): " + JSON.stringify(report.times) + " total " + Math.round((Date.now() - tRun) / 1000));
    }
    if (EXTRAS) {
      log("== extras");
      const s0 = await st();
      if (s0.mode !== "level") await start16();
      await sleep(1500);
      for (const h of HOOKS) {
        const t0 = Date.now();
        await E((n) => window.__platy.skipTo(n), h);
        let s;
        try { s = await waitFor((q) => q.step === h && (q.player.enabled || (q.ws && q.ws.on)) && !q.playing && q.faded < 0.05, 6000, "hook " + h); }
        catch (e) {
          await sleep(1500);
          s = await st();
          if (s.playing) { await sleep(1200); await shot("hook-" + h + "-cine"); }
          s = await st();
        }
        const ms = Date.now() - t0;
        await sleep(900);
        s = await st();
        const goal = s.goal ? s.goal.x.toFixed(1) + "," + s.goal.z.toFixed(1) : "-";
        log("  " + h.padEnd(10) + " " + String(ms).padStart(5) + " ms  calls " + s.render.calls + " tris " + s.render.triangles + "  step " + s.step + "  goal " + goal + "  obj: " + s.obj.replace(/\s+/g, " ").slice(0, 60));
        if (!s.obj && !CUTSCENE_HOOKS[h] && h !== "wizard") fail("hook " + h + " has no objective");
        if (!s.goal && !CUTSCENE_HOOKS[h] && ["wizard", "teach"].indexOf(h) < 0) fail("hook " + h + " has no marker");
        if (s.render.calls >= 150) fail("hook " + h + " draw calls " + s.render.calls);
        if (s.render.triangles >= 250000) fail("hook " + h + " triangles " + s.render.triangles);
        await shot("hook-" + h);
      }
      // win() from the middle
      await E(() => window.__platy.skipTo("yard"));
      await sleep(2000);
      await E(() => window.__platy.win());
      await waitFor((s) => s.mode === "menu", 40000, "menu after win()");
      log("  win() from yard -> main screen " + JSON.stringify(await prog()));
      // A10: skip the final cutscene (hold Enter through it)
      await start16();
      await sleep(1500);
      await E(() => window.__platy.skipTo("home"));
      await waitPlay("home");
      await L16("d.tp(L.friend.x + 1.0, L.friend.z - 0.6);");
      await waitFor((q) => q.action === "Give the bear (E)", 6000, "give prompt");
      await press("KeyE");
      await sleep(1500);
      await down("Enter"); await sleep(2500); await up("Enter");
      await waitFor((s) => s.mode === "menu", 40000, "menu after skipping the final cutscene");
      const alive = await E(() => !!(window.__platy && window.__platy.state()));
      const p = await prog();
      log("  skipped the final cutscene -> menu; __platy alive " + alive + "; progress " + JSON.stringify(p));
      if (!alive || !p.b16 || !p.nor) fail("A10 skip check: " + JSON.stringify(p));
      const f = await fpsOnce();
      log("  menu fps " + f.fps.toFixed(1));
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
  log("fallbacks: " + report.fallbacks.length + ", fails: " + report.fails.length);
  fs.writeFileSync(path.join(SHOTS, PRE + "report.json"), JSON.stringify(report, null, 1));
  await browser.close();
  srv.close();
  process.exit(errors.length || report.fails.length ? 1 : 0);
})();
