// Level 19 "THE TRIBE" (AREA 2 · LEVEL 2): browser playthrough + hooks (modelled on playtest-l14.cjs).
//   node tools/a2lock.cjs tools/playtest-l19.cjs --play     meet .. feast with real keys (WASD, Space, E, Q/J, R, Enter), end card, menu
//   node tools/a2lock.cjs tools/playtest-l19.cjs --extras   every skipTo hook: objective, marker, state, draw calls / tris; win() from
//                                                           a mid hook; the A10 check (skip the final cutscene -> menu, progress, seam)
//   --from=build / --only=raid    start at / play just one beat
// The seam reads state and aims the camera; it only teleports (logged as a FALLBACK) when a walk gets stuck or the
// sneak is failed too often. Screenshots: tools/shots/l19-NNN-name.png.
const http = require("http");
const fs = require("fs");
const path = require("path");
const puppeteer = require(path.join(__dirname, "..", "..", "node_modules", "puppeteer"));

const SITE = path.join(__dirname, "..", "..");
const SHOTS = path.join(__dirname, "shots");
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".json": "application/json" };
const arg = (k) => { const a = process.argv.find((x) => x.startsWith("--" + k + "=")); return a ? a.split("=")[1] : null; };
const FROM = arg("from"), ONLY = arg("only"), PLAY = process.argv.includes("--play") || !!FROM || !!ONLY, EXTRAS = process.argv.includes("--extras"), A10 = process.argv.includes("--a10") || EXTRAS;
const PRE = "l19-" + (FROM ? FROM + "-" : ONLY ? ONLY + "-" : PLAY ? "" : EXTRAS ? "x-" : "a10-");
const BEATS = ["meet", "sneak", "escape", "build", "eggs", "food", "storm", "raid", "squabble", "feast"];
const HOOKS = arg("hooks") ? arg("hooks").split(",") : BEATS;
const MAX_CALLS = 120, MAX_TRIS = 230000;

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
  const report = { steps: [], errors, fallbacks: [], seamTeleports: [], budget: {}, fails: [], update: {} };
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
      s.swim = d.player.swimming; s.dive = d.player.diving;
      s.worldName = d.world ? d.world.name : "";
      s.respawning = d.ctx.checkpoint ? d.ctx.checkpoint.respawning : false;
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
      if (Date.now() - t0 > ms) throw new Error("timeout waiting for " + label + " (step=" + (s && s.step) + " sub=" + (s && s.sub) + " obj=" + (s && s.obj) + " action=" + (s && s.action) + ")");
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
  const L19 = (fnBody, ...a) => E(new Function("...a", "const d = window.__platy, L = d.ctx.debug.level19; " + fnBody), ...a);
  async function walk(target, o) {
    o = o || {};
    const stop = o.stop === undefined ? 0.5 : o.stop, tEnd = Date.now() + (o.timeout || 15000);
    let lastX = 1e9, lastZ = 1e9, lastT = Date.now(), jumps = 0, res = "timeout", detourT = 0, detourSide = 1;
    for (;;) {
      const s = await st();
      if (!s || (o.until && o.until(s))) { res = "until"; break; }
      if (o.abort && o.abort(s)) { res = "abort"; break; }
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
      if (o.dive) { if (s.swim) await down("Space"); else await up("Space"); }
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
    await up("KeyW"); if (o.dive) await up("Space");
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
  async function skipUntil(pred, ms, label) {
    const t0 = Date.now();
    for (;;) { const s = await st(); if (pred(s)) return s; if (s.playing) await skipCine(label); else await sleep(200); if (Date.now() - t0 > (ms || 30000)) throw new Error("timeout: " + label + " (step " + s.step + " sub " + s.sub + ")"); }
  }
  const waitAct = (re, ms, label) => waitFor((s) => re.test(s.action || ""), ms || 4000, label || String(re));
  const ready = (step) => skipUntil((s) => s.step === step && s.player.enabled && !s.playing && !s.respawning, 40000, step + " playable");
  // walk to p and press E for the action matching re (fallback tp when the walk fails)
  async function useAt(p, re, why, o) {
    await go(p, Object.assign({ stop: 1.0, timeout: 30000, until: (q) => re.test(q.action || "") }, o || {}), why);
    await waitAct(re, 5000, why);
    await press("KeyE"); await sleep(400);
  }
  const fpsOnce = () => page.evaluate(() => new Promise((res) => {
    const gaps = []; let last = performance.now(); const t0 = last;
    function f(t) { gaps.push(t - last); last = t; if (t - t0 < 2500) requestAnimationFrame(f); else { gaps.sort((a, b) => a - b); res({ fps: gaps.length / ((t - t0) / 1000), p95: gaps[(gaps.length * 0.95) | 0] }); } }
    requestAnimationFrame(f);
  }));
  // time level.update over a few hundred frames (wraps it in the page)
  const timeUpdate = () => page.evaluate(() => new Promise((res) => {
    const lv = window.__platy.level(), orig = lv.update; let sum = 0, n = 0, worst = 0;
    lv.update = function (dt, t) { const a = performance.now(); orig.call(lv, dt, t); const d = performance.now() - a; sum += d; n++; if (d > worst) worst = d; };
    setTimeout(() => { lv.update = orig; res({ avg: n ? sum / n : 0, worst, n }); }, 2500);
  }));

  await page.goto(url, { waitUntil: "load" });
  await page.waitForFunction(() => window.__platy && !document.getElementById("levelBtn").disabled, { timeout: 60000 });
  await E(() => { const d = window.__platy; if (d.save && d.save.ready) return d.save.ready(); });
  await E(() => { window.__platy.openA2(true); });
  const startL19 = async () => {
    await E(() => window.__platy.startLevel(19));
    await page.waitForFunction(() => { const s = window.__platy.state(); return s.mode === "level" && s.levelN === 19; }, { timeout: 60000 });
  };
  const P = () => L19("const P = L.world.P; return { C: P.C, S: P.S, MEET: P.MEET, meetShore: P.meetShore, nightStart: P.nightStart, landW: P.landW, kiriDoor: P.kiriDoor, landE: P.landE, homeE: P.homeE, STICKS: P.STICKS, STONES: P.STONES, BERRIES: P.BERRIES, NEST: P.NEST, MOSS: P.MOSS, DOCK: P.DOCK, rz: [-10, -4.5].map(P.riverZ), RW: P.RW };");

  // =========================================================================================== the beats
  async function playMeet() {
    await waitFor((s) => s.step === "intro" || s.step === "meet", 30000, "intro");
    await sleep(3500); await shot("title");
    await ready("meet");
    await shot("meet");
    const p = await P();
    await useAt(p.meetShore, /^Wave$/, "river bank");
    await sleep(1800);
    await shot("wave");
    await useAt({ x: p.MEET.x, z: p.MEET.z }, /^Say hello$/, "flat rock", { stop: 0.9, timeout: 40000 });
    await sleep(3000); await shot("meet-kiri");
  }
  // guards near a point (for the sneak: wait in hiding until the way is clear)
  const guardsNear = (x, z, r) => L19("let n = 0; for (const g of L.sneak.guards) if (Math.hypot(g.x - a[0], g.z - a[1]) < a[2]) n++; return n;", x, z, r);
  async function waitClear(pts, r, maxMs) {
    const t0 = Date.now();
    for (;;) {
      let bad = 0; for (const q of pts) bad += await guardsNear(q.x, q.z, r);
      if (!bad || Date.now() - t0 > (maxMs || 12000)) return !bad;
      await sleep(200);
    }
  }
  // one sneaking route: waypoints with optional "wait until clear" points; caught -> back at the checkpoint, try again;
  // after 3 catches the seam teleports to the goal (FALLBACK)
  async function sneakRoute(name, route, done, goal) {
    for (let attempt = 0; attempt < 4; attempt++) {
      const c0 = (await st()).caught;
      let caught = false;
      for (const w of route) {
        if (w.clear) await waitClear(w.clear, w.r || 7.5, 14000);
        const r = await walk(() => w, { stop: w.stop || 0.7, timeout: 25000, dive: !!w.dive, abort: (q) => q.caught > c0 || q.respawning || done(q) });
        const s = await st();
        if (done(s)) return true;
        if (s.caught > c0 || r === "abort") { caught = true; break; }
        if (r === "stuck" || r === "timeout") { fallback(name + ": walk " + r + " to " + JSON.stringify([w.x, w.z])); await tp(w.x, w.z, name); }
      }
      if (!caught) { const s = await st(); if (done(s)) return true; }
      if (caught) {
        log("  " + name + ": caught (attempt " + (attempt + 1) + ")");
        if (attempt === 0) await shot(name + "-caught");
        await waitFor((q) => !q.respawning && q.player.enabled && !q.playing, 15000, "respawn");
        await sleep(400);
      } else break;
    }
    const s = await st();
    if (done(s)) return true;
    fallback(name + ": teleport to the goal");
    await tp(goal.x, goal.z, name);
    return false;
  }
  async function playSneak() {
    await ready("sneak");
    await shot("night");
    const p = await P();
    await sneakRoute("swim", [{ x: p.landW.x, z: p.landW.z + 0.4, dive: true }], (q) => q.sub === "camp", p.landW);
    await waitFor((q) => q.sub === "camp", 5000, "sneak camp");
    await shot("reeds");
    // a pebble to the east, to pull the bank guard away, then through the west gap, behind the bushes
    await down("KeyQ"); await sleep(300); await page.mouse.move(900, 330); await sleep(200); await press("KeyJ"); await sleep(200); await up("KeyQ");
    await sleep(500); await shot("pebble");
    const d = p.kiriDoor;
    await sneakRoute("camp", [
      { x: -6.5, z: 12.5, clear: [{ x: -6.5, z: 12.5 }], r: 7 },
      { x: -10, z: 20.5, clear: [{ x: -6.5, z: 16 }], r: 6 },
      { x: -11, z: 34, clear: [{ x: -12, z: 28 }], r: 7 },
      { x: 1.5, z: 36.5, clear: [{ x: -5, z: 35 }], r: 6 },
      { x: d.x + 0.5, z: d.z + 1.5, clear: [{ x: 5, z: 33 }], r: 6.5 },
      { x: d.x, z: d.z, stop: 0.6 },
    ], (q) => /^Whisper/.test(q.action || "") || q.step !== "sneak", d);
    await waitAct(/^Whisper to Kiri$/, 6000);
    await shot("kiri-door");
    await press("KeyE"); await sleep(1500);
  }
  async function playEscape() {
    await ready("escape");
    const p = await P();
    await shot("escape");
    await sneakRoute("escape", [
      { x: 15.5, z: 27, clear: [{ x: 13, z: 28 }], r: 5 },
      { x: 15.5, z: 15.5, clear: [{ x: 15.5, z: 19 }], r: 6.5 },
      { x: p.landE.x, z: p.landE.z + 0.3 },
    ], (q) => q.sub === "swim" || q.step !== "escape", p.landE);
    await waitFor((q) => q.sub === "swim" || q.step !== "escape", 6000, "escape swim");
    await shot("reeds-east");
    await sneakRoute("home", [{ x: p.homeE.x, z: p.homeE.z, dive: true, stop: 0.9 }], (q) => q.step !== "escape" || q.escaped, p.homeE);
    await waitFor((q) => q.escaped || q.step !== "escape", 8000, "escaped");
    await sleep(1500); await shot("escaped");
  }
  async function gatherAt(list, re, why) {
    const s0 = await st();
    let b = list[0], bd = 1e9; for (const q of list) { const dd = Math.hypot(q.x - s0.player.x, q.z - s0.player.z); if (dd < bd) { bd = dd; b = q; } }
    await useAt(b, re, why, { stop: 1.4 });
    await sleep(700);
  }
  async function playBuild() {
    await ready("build");
    await shot("build");
    const p = await P();
    let guard = 0;
    for (;;) {
      const s = await st();
      if (s.step !== "build" || s.built.length >= 5) break;
      if (++guard > 40) throw new Error("build loop did not finish: " + JSON.stringify(s.carry) + " " + s.built.join(","));
      const sites = await L19("const b = L.camp.buildings, out = {}; for (const k in b) out[k] = { x: b[k].x, z: b[k].z }; return out;");
      const ids = ["hut1", "store", "dock", "hut2", "hut3"], cost = { hut1: [3, 0, 0], store: [3, 2, 3], dock: [4, 2, 0], hut2: [5, 3, 0], hut3: [5, 3, 0] };
      const id = ids.find((k) => s.built.indexOf(k) < 0), c = cost[id];
      if (s.carry.sticks < c[0]) await gatherAt(p.STICKS, /^Gather sticks$/, "sticks");
      else if (s.carry.stones < c[1]) await gatherAt(p.STONES, /^Pick up stones$/, "stones");
      else if (s.carry.food < c[2]) await gatherAt(p.BERRIES, /^Pick berries$/, "berries");
      else {
        await useAt(sites[id], /^Build /, "build " + id, { stop: 2.2 });
        await sleep(3200);
        await shot("built-" + id);
      }
    }
    await sleep(4000); await shot("tribe-grown");
  }
  async function playEggs() {
    await ready("eggs");
    await shot("eggs");
    const p = await P();
    for (let i = 0; i < 3; i++) {
      const s = await st();
      // nearest moss rock not taken yet: try each until the count grows
      const m0 = s.moss;
      let best = null, bd = 1e9;
      for (const m of p.MOSS) { if (m.taken) continue; const dd = Math.hypot(m.x - s.player.x, m.z - s.player.z); if (dd < bd) { bd = dd; best = m; } }
      best.taken = true;
      await useAt(best, /^Pick soft moss$/, "moss", { stop: 1.3 });
      await waitFor((q) => q.moss > m0, 3000, "moss count");
      await sleep(600);
    }
    await useAt(p.NEST, /^Line the nest$/, "nest", { stop: 1.4 });
    await sleep(4000); await shot("nest");
    await skipUntil((q) => q.step === "eggs" && q.sub === "warm" && q.player.enabled && !q.playing, 30000, "eggs laid");
    await shot("eggs-laid");
    await useAt(p.NEST, /^Keep the eggs warm$/, "warm", { stop: 1.4 });
    // the hatch (close on the nest), then the family portrait (pups lined up in front, dad and Kiri either side)
    await waitFor((q) => q.pups >= 2, 25000, "hatching"); await sleep(500); await shot("hatching");
    await sleep(4000); await shot("pups");
    log("  pups " + JSON.stringify(await L19("return L.camp.pups.map((p) => [p.mode, +p.yaw.toFixed(2), +p.x.toFixed(2), +p.z.toFixed(2), p.anim]);")));
    await sleep(2200); await shot("pups-2");
  }
  async function playFood() {
    await ready("food");
    await shot("food");
    const p = await P();
    for (let k = 0; k < 6; k++) {
      const s = await st();
      if (s.step !== "food" || s.stored >= 6) break;
      if (s.carry.food >= 4 || (s.carry.food > 0 && s.stored + s.carry.food >= 6)) {
        const S = await L19("const b = L.camp.buildings.store; return { x: b.x, z: b.z };");
        await useAt(S, /^Store the food$/, "store", { stop: 2.0 });
        await sleep(800);
      } else if (k === 0) {
        // fish at the end of the dock
        const de = { x: p.DOCK.x, z: p.DOCK.z1 - 0.4 };
        await useAt(de, /^Catch a fish$/, "dock", { stop: 0.9 });
        await sleep(1800); await shot("fishing");
      } else await gatherAt(p.BERRIES, /^Pick berries$/, "berries");
    }
    await waitFor((q) => q.stored >= 6, 6000, "food stored");
    await sleep(1500); await shot("food-full");
  }
  async function playStorm() {
    await ready("storm");
    await shot("storm");
    const p = await P();
    await gatherAt(p.STICKS, /^Gather sticks$/, "sticks");
    const H = await L19("const b = L.camp.buildings.hut1; return { x: b.x, z: b.z };");
    await useAt(H, /^Fix the roof$/, "fix", { stop: 2.2 });
    await sleep(2600); await shot("fixed");
  }
  async function playRaid() {
    await ready("raid");
    await sleep(2500); await shot("raid");
    let screamed = 0;
    const t0 = Date.now();
    for (;;) {
      const s = await st();
      if (s.step !== "raid" || s.sub === "done") break;
      if (Date.now() - t0 > 90000) throw new Error("raid did not finish: shooed " + s.shooed);
      const c = await L19("const p = d.player; let b = null, bd = 1e9; for (const c of L.camp.critters.list) { if (c.st !== 'run' && c.st !== 'eat') continue; const q = Math.hypot(c.x - p.x, c.z - p.z); if (q < bd) { bd = q; b = { x: c.x, z: c.z, d: q }; } } return b;");
      if (!c) { await sleep(300); continue; }
      if (c.d < 5 && screamed < 1) { await press("KeyR"); screamed++; log("  scream (R)"); await sleep(1300); await shot("scream"); continue; }
      if (c.d < 2.2) { await press("KeyJ"); await sleep(400); continue; }
      await walk(async () => c, { stop: 1.8, timeout: 2500 });
    }
    await sleep(1200); await shot("raid-done");
  }
  async function playSquabble() {
    await ready("squabble");
    await shot("squabble");
    const p = await P();
    const q = { x: -4.5, z: p.rz[1] - p.RW - 3.2 };
    await useAt(q, /^Share the fish$/, "squabble", { stop: 1.8 });
    await sleep(2500); await shot("shared");
  }
  async function playFeast() {
    await ready("feast");
    await sleep(800); await shot("feast");
    const p = await P();
    await useAt(p.C, /^Start the feast!$/, "fire", { stop: 2.6 });
    await sleep(5000); await shot("feast-cheer");
    // watch part one, skip part two
    await waitFor((q) => (q.parts || []).length >= 2 || q.step === "done" || q.mode !== "level", 60000, "finale part 2");
    await sleep(2500); await shot("feast-crane");
    await skipCine("finale");
    const want = "THE TRIBE KEEPS GROWING.";
    let txt = { t: "", k: "" };
    for (let i = 0; i < 80 && txt.t !== want; i++) { await sleep(250); txt = await E(() => { const t = document.querySelector(".cine-card .title"), k = document.querySelector(".cine-card .kick"); return { t: t ? t.textContent : "", k: k ? k.textContent : "" }; }); }
    await sleep(1200); await shot("end-card");
    log("  end card: " + JSON.stringify(txt));
    if (txt.t !== want) fail("end card text: " + txt.t);
    if (txt.k !== "AREA 2 · LEVEL 2 COMPLETE") fail("end card sub: " + txt.k);
    await waitFor((s) => s.mode === "menu", 60000, "main screen");
    await shot("menu");
  }
  const PLAYERS = { meet: playMeet, sneak: playSneak, escape: playEscape, build: playBuild, eggs: playEggs, food: playFood, storm: playStorm, raid: playRaid, squabble: playSquabble, feast: playFeast };

  try {
    if (PLAY) {
      const t0 = Date.now();
      await startL19();
      const from = ONLY || FROM || "meet";
      if (from !== "meet") { await sleep(1500); await E((n) => window.__platy.level().skipTo(n), from); }
      const i0 = BEATS.indexOf(from), i1 = ONLY ? i0 : BEATS.length - 1;
      for (let i = i0; i <= i1; i++) {
        const b = BEATS[i];
        log("== " + b);
        try { await PLAYERS[b](); }
        catch (e) { fail(b + ": " + e.message); await shot("fail-" + b); break; }
        const s = await st(); log("  state: members " + s.members + " built " + (s.built || []).length + " pups " + s.pups + " caught " + s.caught);
      }
      log("playthrough time " + ((Date.now() - t0) / 1000).toFixed(0) + " s");
    }
    if (EXTRAS) {
      log("== extras");
      const s0 = await st();
      if (s0.mode !== "level") await startL19();
      await sleep(1500);
      for (const h of HOOKS) {
        const t0 = Date.now();
        await E((n) => window.__platy.level().skipTo(n), h);
        let s;
        try { s = await skipUntil((q) => q.step === h && q.player.enabled && !q.playing && q.faded < 0.05, 20000, "hook " + h); }
        catch (e) { fail("hook " + h + ": " + e.message); await shot("fail-hook-" + h); continue; }
        const ms = Date.now() - t0;
        await sleep(1500);
        let pc = 0, pt = 0;
        for (let k = 0; k < 16; k++) { s = await st(); pc = Math.max(pc, s.render.calls); pt = Math.max(pt, s.render.triangles); await sleep(250); }
        const u = await timeUpdate();
        report.update[h] = u;
        log("  " + h.padEnd(9) + " " + String(ms).padStart(5) + " ms  peak calls " + pc + " tris " + pt + "  markers " + s.markers + "  update " + u.avg.toFixed(2) + "/" + u.worst.toFixed(2) + " ms  obj: " + s.obj.replace(/\s+/g, " ").slice(0, 70));
        if (!s.obj) fail("hook " + h + " has no objective");
        if (!s.markers) fail("hook " + h + " shows no world marker");
        if (!("step" in s)) fail("state() has no step");
        if (pc > MAX_CALLS) fail("hook " + h + " draw calls " + pc + " > " + MAX_CALLS);
        if (pt > MAX_TRIS) fail("hook " + h + " triangles " + pt + " > " + MAX_TRIS);
        if (u.avg > 1.5) fail("hook " + h + " level.update avg " + u.avg.toFixed(2) + " ms > 1.5");
        if (s.worldName !== "a2tribe") fail("hook " + h + " world " + s.worldName);
        if (process.argv.includes("--diag") && (h === "meet" || h === "feast")) {
          const rows = await E(() => {
            const d = window.__platy, out = [];
            d.scene.traverse((o) => {
              if (!o.isMesh || !o.visible) return; let v = o; while (v) { if (!v.visible) return; v = v.parent; }
              const g = o.geometry, idx = g.index ? g.index.count : (g.attributes.position ? g.attributes.position.count : 0);
              const inst = o.isInstancedMesh ? o.count : (g.isInstancedBufferGeometry ? g.instanceCount : 1);
              out.push({ n: (o.name || o.parent && o.parent.name || "?"), t: Math.round(idx / 3 * inst), sh: !!o.castShadow });
            });
            out.sort((a, b) => b.t - a.t); return out.slice(0, 25);
          });
          for (const r of rows) log("    diag " + r.n.padEnd(24) + " " + r.t + (r.sh ? " (shadow)" : ""));
        }
        await shot("hook-" + h);
      }
      await E(() => window.__platy.level().skipTo("food"));
      await sleep(2500);
      await E(() => window.__platy.level().win());
      await E(() => window.__platy.level().win());
      await waitFor((s) => s.mode === "menu", 30000, "menu after win()");
      log("  win() (twice) from food -> main screen");
    }
    if (A10) {
      log("== A10: skip the final cutscene (beaten) -> end card -> main screen");
      const e0 = errors.length;
      await E(() => { const d = window.__platy; d.openA2(true); });
      await startL19();
      await sleep(1500);
      await E(() => window.__platy.level().skipTo("feast"));
      await skipUntil((q) => q.step === "feast" && q.player.enabled && !q.playing && q.faded < 0.05, 20000, "feast");
      await E(() => { const L = window.__platy.ctx.debug.level19; L.R; });
      // start the finale through the action (teleport next to the fire)
      const C = await L19("return L.world.P.C;");
      await tp(C.x + 0.5, C.z + 2.6, "a10 at the fire");
      await waitAct(/^Start the feast!$/, 5000, "feast action");
      await press("KeyE");
      await waitFor((q) => q.playing, 5000, "finale");
      await sleep(2500);
      // hold Enter: skip part one -> part two plays; hold again: skip part two -> end card
      for (let i = 0; i < 2; i++) {
        const n0 = (await st()).parts.length;
        await down("Enter");
        for (let t = 0; t < 40; t++) { await sleep(100); const q = await st(); if (q.mode !== "level" || q.step !== "feast" || q.parts.length > n0) break; }
        await up("Enter");
        await sleep(600); await shot("a10-skip-" + (i + 1));
        const q = await st();
        log("  skip " + (i + 1) + ": mode " + q.mode + " step " + q.step + " parts " + JSON.stringify(q.parts));
        if (i === 0) await sleep(1500);
      }
      const s = await waitFor((q) => q.mode === "menu", 30000, "main screen after skipping");
      const alive = await E(() => !!(window.__platy && window.__platy.state && window.__platy.state().mode));
      log("  mode " + s.mode + ", seam " + alive + ", beaten[18] " + s.progress.beaten[18] + ", current " + JSON.stringify(s.progress.current));
      if (s.mode !== "menu") fail("A10: not back on the main screen");
      if (!alive) fail("A10: __platy does not answer");
      if (!s.progress.beaten[18]) fail("A10: progress not written (beaten[18])");
      if (errors.length > e0) fail("A10: console errors " + errors.slice(e0).join(" | ").slice(0, 300));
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
