// Level 18 "ALONE IN THE FOREST" (AREA 2 · LEVEL 1): full browser playthrough (modelled on playtest-l14.cjs).
//   node tools/playtest-l18.cjs --play        wake .. end with real keys (WASD, Space, E, J, L, R, Enter), end card, main screen
//   node tools/playtest-l18.cjs --extras      every skipTo hook: objective, marker, draw calls / triangles; win() from a mid
//                                             hook; the A10 check (skip the final cutscene -> end card -> main screen)
//   node tools/playtest-l18.cjs --from=camp / --only=swarm     start at / play just one beat
// The seam reads state and aims the camera; it only teleports (logged as a FALLBACK) when a walk gets stuck.
// Screenshots: tools/shots/l18-NNN-name.png. Serves the repo root like platyfy.com (/platypus/), the relay is offline.
const http = require("http");
const fs = require("fs");
const path = require("path");
const puppeteer = require(path.join(__dirname, "..", "..", "node_modules", "puppeteer"));

const SITE = path.join(__dirname, "..", "..");
const SHOTS = path.join(__dirname, "shots");
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".json": "application/json" };
const arg = (k) => { const a = process.argv.find((x) => x.startsWith("--" + k + "=")); return a ? a.split("=")[1] : null; };
const FROM = arg("from"), ONLY = arg("only"), PLAY = process.argv.includes("--play") || !!FROM || !!ONLY, EXTRAS = process.argv.includes("--extras");
const PRE = "l18-" + (FROM ? FROM + "-" : ONLY ? ONLY + "-" : PLAY ? "" : "x-");
const BEATS = ["wake", "critters", "otter", "thorns", "bird", "swarm", "baby", "camp", "beast", "beast2", "beast3", "end"];
const HOOKS = ["wake", "critters", "otter", "thorns", "bird", "swarm", "baby", "camp", "beast", "beast2", "beast3", "end"];
const BUDGET = { calls: 120, tris: 230000 };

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
  const LIMIT = +(arg("limit") || 1200) * 1000;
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
  const log = (m) => { m = "[" + ((Date.now() - T0) / 1000).toFixed(0).padStart(4) + "s] " + m; report.steps.push(m); console.log(m); };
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
      s.grounded = d.player.grounded;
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
      if (Date.now() - t0 > ms) throw new Error("timeout waiting for " + label + " (step=" + (s && s.step) + "/" + (s && s.sub) + " obj=" + (s && s.obj) + " action=" + (s && s.action) + ")");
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
  const L18 = (fnBody) => E(new Function("const d = window.__platy, L = d.ctx.debug.level18; " + fnBody));
  async function walk(target, o) {
    o = o || {};
    const stop = o.stop === undefined ? 0.5 : o.stop, tEnd = Date.now() + (o.timeout || 15000);
    let lastX = 1e9, lastZ = 1e9, lastT = Date.now(), jumps = 0, res = "timeout", detourT = 0, detourSide = 1;
    for (;;) {
      const s = await st();
      if (!s || (o.until && o.until(s))) { res = "until"; break; }
      if (s.playing || !s.player.enabled) { await up("KeyW"); if (o.allowCine) { await sleep(150); continue; } res = "cine"; break; }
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
    if (r === "stuck" || r === "timeout") {
      const s = await st();
      fallback("walk " + r + " to " + (why || JSON.stringify(p)) + " from " + s.player.x.toFixed(1) + "," + s.player.z.toFixed(1));
      await shot("stuck-" + (why || "walk").replace(/\W+/g, "_"));
      await tp(p.x, p.z, why);
    }
    return r;
  }
  // walk along the forest path to a clearing (the path waypoint 6 m ahead each tick)
  async function pathTo(clId, untilStep) {
    const r = await walk(async () => L18("const c = L.forest.P['" + clId + "'], p = d.player; const z = Math.min(c.z, p.z + 6); return Math.abs(c.z - p.z) < 7 ? { x: c.x, z: c.z } : { x: L.forest.pathX(z), z };"),
      { stop: 0.6, timeout: 60000, until: (q) => q.step === untilStep });
    if (r === "stuck" || r === "timeout") {
      const c = await L18("return L.forest.P['" + clId + "'];");
      fallback("path walk " + r + " to " + clId);
      await shot("stuck-path-" + clId);
      await tp(c.x, c.z - c.r + 3, "clearing " + clId);
      await walk(async () => c, { stop: 0.6, timeout: 10000, until: (q) => q.step === untilStep });
    }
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
    for (;;) { const s = await st(); if (pred(s)) return s; if (s.playing) await skipCine(label); else await sleep(200); if (Date.now() - t0 > (ms || 30000)) throw new Error("timeout: " + label + " (step " + s.step + "/" + s.sub + ")"); }
  }
  const playable = (step) => (s) => s.step === step && s.player.enabled && !s.playing;
  const waitAct = (re, ms, label) => waitFor((s) => re.test(s.action || ""), ms || 4000, label || String(re));
  // the heaviest visible meshes in the frustum (instances x triangles; no per-instance culling): for budget work
  const trisTop = () => E(() => {
    const d = window.__platy, cam = d.camera, THREE = d.ctx.THREE, fr = new THREE.Frustum(), m = new THREE.Matrix4(), sp = new THREE.Sphere();
    m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); fr.setFromProjectionMatrix(m);
    const out = [];
    d.scene.traverseVisible((o) => {
      if (!o.isMesh || !o.geometry) return;
      const g = o.geometry, t = (g.index ? g.index.count : g.attributes.position.count) / 3, k = o.isInstancedMesh ? o.count : 1;
      if (!k) return;
      if (o.frustumCulled !== false) { if (!g.boundingSphere) g.computeBoundingSphere(); sp.copy(g.boundingSphere).applyMatrix4(o.matrixWorld); if (!o.isInstancedMesh && !fr.intersectsSphere(sp)) return; }
      out.push([o.name || o.parent && o.parent.name || "?", Math.round(t * k), k]);
    });
    out.sort((a, b) => b[1] - a[1]);
    return out.slice(0, 8).map((r) => r[0] + ":" + Math.round(r[1] / 1000) + "k" + (r[2] > 1 ? "x" + r[2] : "")).join(" ");
  });
  const fpsOnce = () => page.evaluate(() => new Promise((res) => {
    const gaps = []; let last = performance.now(); const t0 = last;
    function f(t) { gaps.push(t - last); last = t; if (t - t0 < 2500) requestAnimationFrame(f); else { gaps.sort((a, b) => a - b); res({ fps: gaps.length / ((t - t0) / 1000), p95: gaps[(gaps.length * 0.95) | 0] }); } }
    requestAnimationFrame(f);
  }));

  await page.goto(url, { waitUntil: "load" });
  await page.waitForFunction(() => window.__platy && !document.getElementById("levelBtn").disabled, { timeout: 60000 });
  await E(() => { const d = window.__platy; if (d.save && d.save.ready) return d.save.ready(); });
  await E(() => { window.__platy.openA2(true); });
  const startL18 = async () => {
    await E(() => window.__platy.startLevel(18));
    await page.waitForFunction(() => { const s = window.__platy.state(); return s.mode === "level" && s.levelN === 18; }, { timeout: 60000 });
  };

  // =========================================================================================== the fight bot
  // Reads the foes, steps out of wind-ups, closes in and stings; slaps when two are near; screams when crowded.
  const foesQ = () => L18("const p = d.player, out = []; for (const e of L.foes.list) if (e.alive && e.st !== 'away') out.push({ k: e.kind, st: e.st, x: e.x, z: e.z, y: e.y - p.y, d: Math.hypot(e.x - p.x, e.z - p.z), yaw: e.yaw }); return out;");
  async function fight(step, ms, shotName) {
    const t0 = Date.now(); let lastHit = 0, lastScream = 0, shotT = 0, deaths0 = null, shots = 0;
    while (Date.now() - t0 < ms) {
      const s = await st();
      if (s.step !== step || s.sub !== "fight") break;
      if (deaths0 === null) deaths0 = s.svc && s.svc.checkpoint ? s.svc.checkpoint.tries : 0;
      if (s.playing || !s.player.enabled) { await up("KeyW"); await sleep(150); continue; }
      if (shots < 3 && Date.now() - shotT > 9000) { shotT = Date.now(); shots++; await shot(shotName + "-" + shots); }
      const F = await foesQ();
      if (!F.length) { await up("KeyW"); await sleep(120); continue; }
      const p = s.player;
      // danger: something winding up close, or a charging boar facing us
      const threat = F.find((e) => (e.st === "wind" || e.st === "act") && e.d < (e.k === "bramble" ? 3.3 : e.k === "boar" ? 12 : 2.3) && e.k !== "firefly" && e.k !== "bat");
      if (threat) {
        let a;
        if (threat.k === "boar") a = threat.yaw + Math.PI / 2;        // sidestep the lane
        else a = Math.atan2(p.x - threat.x, p.z - threat.z);         // back off
        await aimAt(p.x + Math.sin(a) * 3, p.z + Math.cos(a) * 3); await down("KeyW"); await sleep(90); continue;
      }
      const near2 = F.filter((e) => e.d < 2.0).length;
      if (near2 >= 3 && Date.now() - lastScream > 4500) { lastScream = Date.now(); await up("KeyW"); await press("KeyR"); await sleep(300); continue; }
      F.sort((a, b) => (a.st === "crash" || a.st === "stun" ? -10 : 0) + a.d - ((b.st === "crash" || b.st === "stun" ? -10 : 0) + b.d));
      const t = F[0];
      if (t.d > 1.25) { await aimAt(t.x, t.z); await down("KeyW"); }
      else {
        await up("KeyW"); await aimAt(t.x, t.z);
        if (Date.now() - lastHit > 450) { lastHit = Date.now(); await press(near2 >= 2 ? "KeyL" : "KeyJ"); }
      }
      await sleep(70);
    }
    await up("KeyW");
    const s = await st();
    log("  " + step + " fight: " + ((Date.now() - t0) / 1000).toFixed(0) + " s, hits " + s.hits + ", hurt " + s.hurt + ", tries " + (s.svc && s.svc.checkpoint ? s.svc.checkpoint.tries : "?") + ", step now " + s.step + "/" + s.sub);
  }

  // =========================================================================================== the beats
  async function playWake() {
    await waitFor((s) => s.step === "wake" || s.step === "intro", 30000, "title");
    await sleep(2500); await shot("title");
    await waitFor((s) => s.step === "wake", 30000, "wake");
    await sleep(5500); await shot("wake-eye");
    await sleep(4000); await shot("wake-hollow");
    await skipUntil(playable("wake"), 40000, "wake cutscene");
    await shot("wake-play");
    await pathTo("a", "critters");
  }
  async function playWave(name) {
    await waitFor((s) => s.step === name && s.sub === "fight", 20000, name);
    await sleep(800); await shot(name);
    await fight(name, 300000, name);
    const s = await st();
    if (s.waves.indexOf(name) < 0) throw new Error(name + " wave not cleared (" + s.step + "/" + s.sub + ")");
  }
  async function playOtter() {
    await waitFor((s) => s.step === "otter" && s.player.enabled, 20000, "otter");
    await shot("otter-walk");
    const Lg = await L18("return L.friends.LOG;");
    await go({ x: Lg.x - 1.2, z: Lg.z - 1.0 }, { stop: 0.6, timeout: 30000, until: (q) => q.action === "Tail Slap the log" }, "the log");
    await waitAct(/^Tail Slap the log$/, 5000);
    await shot("otter-log");
    for (let i = 0; i < 8; i++) { const s = await st(); if (s.log >= 3 || s.sub !== "free") break; await aimAt(Lg.x, Lg.z); await press("KeyL"); await sleep(950); }
    await sleep(1500); await shot("otter-free");
    await skipUntil((s) => s.step === "otter" && s.sub === "walk" && s.player.enabled && !s.playing, 30000, "otter freed");
    const s = await st(); if (s.friends < 1) fail("otter does not follow (" + s.friends + ")");
    await pathTo("b", "thorns");
  }
  async function playBird() {
    await waitFor((s) => s.step === "bird" && s.player.enabled, 20000, "bird");
    await shot("bird-walk");
    for (let i = 0; i < 6; i++) {
      const k = await L18("const p = d.player; let b = null, bd = 99; for (const k of L.friends.KNOTS) if (!k.cut) { const dd = Math.hypot(k.x - p.x, k.z - p.z); if (dd < bd) { bd = dd; b = k; } } return b ? { x: b.x, z: b.z } : null;");
      if (!k) break;
      await go(k, { stop: 0.9, timeout: 25000, until: (q) => q.action === "Sting the knot" }, "knot");
      await aimAt(k.x, k.z); await press("KeyJ"); await sleep(900);
      if (i === 0) await shot("bird-knot");
    }
    await sleep(1500); await shot("bird-free");
    await skipUntil((s) => s.step === "bird" && s.sub === "walk" && s.player.enabled && !s.playing, 30000, "bird freed");
    const s = await st(); if (s.friends < 2) fail("bird does not follow (" + s.friends + ")");
    await pathTo("c", "swarm");
  }
  async function playSwarm() {
    await waitFor((s) => s.step === "swarm" && s.sub === "fight" && s.player.enabled, 20000, "swarm");
    await shot("swarm");
    const t0 = Date.now(); let lastS = 0, lastJ = 0, lastHit = 0, shotsN = 0;
    while (Date.now() - t0 < 200000) {
      const s = await st();
      if (s.step !== "swarm" || s.sub !== "fight") break;
      if (s.playing || !s.player.enabled) { await up("KeyW"); await sleep(150); continue; }
      if (shotsN < 3 && s.swarmT < 50 - shotsN * 18) { shotsN++; await shot("swarm-" + Math.round(s.swarmT)); }
      const F = await foesQ(), p = s.player;
      const bat = F.find((e) => e.k === "bat" && e.d < 3.2 && e.y < 1.4);
      if (bat && Date.now() - lastJ > 600) { lastJ = Date.now(); await press("Space"); }
      const diver = F.find((e) => e.k === "firefly" && (e.st === "wind" || e.st === "act") && e.d < 6);
      if (diver) { const a = diver.yaw + Math.PI / 2; await aimAt(p.x + Math.sin(a) * 3, p.z + Math.cos(a) * 3); await down("KeyW"); await sleep(90); continue; }
      const low = F.filter((e) => e.k === "firefly" && e.y < 1.15).sort((a, b) => a.d - b.d)[0];
      const close = F.filter((e) => e.d < 5).length;
      if (close >= 3 && Date.now() - lastS > 4300) { lastS = Date.now(); await up("KeyW"); await press("KeyR"); await sleep(250); continue; }
      if (low && low.d < 6) { if (low.d > 1.2) { await aimAt(low.x, low.z); await down("KeyW"); } else { await up("KeyW"); await aimAt(low.x, low.z); if (Date.now() - lastHit > 450) { lastHit = Date.now(); await press("KeyJ"); } } }
      else {
        // drift round the clearing's middle
        const c = await L18("return L.forest.P.c;");
        const a = Date.now() / 2500;
        await aimAt(c.x + Math.sin(a) * 4, c.z + Math.cos(a) * 4); await down("KeyW");
      }
      await sleep(80);
    }
    await up("KeyW");
    const s = await st();
    log("  swarm: calmed " + (await L18("return L.R.swarmCalmed;")) + ", hurt " + s.hurt + ", step " + s.step + "/" + s.sub);
    if (s.waves.indexOf("swarm") < 0) throw new Error("swarm not survived");
    await sleep(2500); await shot("moonrise");
    await skipUntil((q) => q.step === "baby" && q.player.enabled && !q.playing, 40000, "moonrise");
  }
  async function playBaby() {
    await shot("baby-walk");
    const S = await L18("return L.friends.STUMP;");
    await go({ x: S.x - 1.2, z: S.z - 0.6 }, { stop: 0.6, timeout: 40000, until: (q) => q.action === "Comfort the little one" }, "stump");
    await waitAct(/^Comfort the little one$/, 5000);
    await shot("baby-stump");
    await press("KeyE");
    await sleep(3000); await shot("baby-comfort");
    await skipUntil((s) => s.step === "baby" && s.sub === "walk" && s.player.enabled && !s.playing, 30000, "baby comforted");
    const s = await st(); if (s.friends < 3) fail("baby does not follow (" + s.friends + ")");
    await pathTo("camp", "camp");
  }
  async function gather(kind, need) {
    for (let i = 0; i < need + 3; i++) {
      const s0 = await st();
      if ((kind === "stick" ? s0.camp.sticks : s0.camp.leaves) >= need) return;
      const it = await L18("const p = d.player, l = L.camp.left('" + kind + "'); let b = null, bd = 99; for (const q of l) { const dd = Math.hypot(q.x - p.x, q.z - p.z); if (dd < bd) { bd = dd; b = q; } } return b ? { x: b.x, z: b.z } : null;");
      if (!it) break;
      await go(it, { stop: 0.4, timeout: 25000 }, kind);
      await sleep(300);
    }
    const s = await st();
    if ((kind === "stick" ? s.camp.sticks : s.camp.leaves) < need) fail("camp: " + kind + "s " + JSON.stringify(s.camp));
  }
  async function playCamp() {
    await waitFor(playable("camp"), 20000, "camp");
    await sleep(1500); await shot("camp");
    await gather("stick", 5);
    const P = await L18("return { fire: L.camp.FIRE, flint: L.camp.FLINT, hut: L.camp.HUT, bush: L.camp.BUSH };");
    await go({ x: P.fire.x, z: P.fire.z - 1.4 }, { stop: 0.5, timeout: 25000, until: (q) => q.action === "Build the fire" }, "fire ring");
    await waitAct(/^Build the fire$/, 4000); await press("KeyE"); await sleep(900);
    await go({ x: P.flint.x, z: P.flint.z - 1.0 }, { stop: 0.5, timeout: 15000, until: (q) => q.action === "Sting the flint" }, "flint");
    await waitAct(/^Sting the flint$/, 4000);
    for (let i = 0; i < 4; i++) { const s = await st(); if (s.camp.lit) break; await aimAt(P.flint.x, P.flint.z); await press("KeyJ"); await sleep(800); }
    await sleep(800); await shot("camp-fire");
    if (!(await st()).camp.lit) fail("camp: the fire did not light");
    await gather("leaf", 4);
    await go({ x: P.hut.x + 1.5, z: P.hut.z - 1.5 }, { stop: 0.6, timeout: 25000, until: (q) => q.action === "Build the hut" }, "hut");
    for (let i = 0; i < 3; i++) { await waitAct(/^Build the hut$/, 6000); await press("KeyE"); await sleep(1400); }
    await shot("camp-hut");
    await skipUntil((s) => s.step === "camp" && s.sub === "berries" && s.player.enabled && !s.playing, 30000, "shy one appears");
    await go({ x: P.bush.x + 1.0, z: P.bush.z + 1.0 }, { stop: 0.5, timeout: 25000, until: (q) => q.action === "Pick berries" }, "bush");
    await waitAct(/^Pick berries$/, 4000); await press("KeyE"); await sleep(600);
    await walk(async () => L18("return { x: L.friends.shy.x, z: L.friends.shy.z };"), { stop: 1.0, timeout: 25000, until: (q) => q.action === "Give the berries" });
    await waitAct(/^Give the berries$/, 4000);
    await shot("camp-give");
    await press("KeyE");
    await sleep(2500); await shot("camp-moss");
    const s = await st(); log("  camp: " + JSON.stringify(s.camp) + " freed " + JSON.stringify(s.freed));
  }
  // the boss bot: sidestep charges, back off from stomps, jump the ring, scream at the rear, hit it when open
  const beastQ = () => L18("const B = L.beast, p = d.player; return { st: B.st, x: B.x, z: B.z, yaw: B.yaw, phase: B.phase, hits: B.hits, open: B.open, d: Math.hypot(B.x - p.x, B.z - p.z) };");
  async function playBeast(step) {
    await skipUntil((s) => s.step === step && s.sub === "fight" && s.player.enabled && !s.playing, 60000, step + " intro");
    await sleep(600); await shot(step);
    const t0 = Date.now(); let lastHit = 0, lastJump = 0, lastS = 0, stompT = 0, shotsN = 0;
    while (Date.now() - t0 < 240000) {
      const s = await st();
      if (s.step !== step) break;
      if (s.playing || !s.player.enabled) { await up("KeyW"); await sleep(150); continue; }
      const B = await beastQ(), p = s.player;
      if (B.st === "paw" || B.st === "charge") {
        // out of the lane: sideways relative to its facing, on the side we are already on
        const side = Math.sign((p.x - B.x) * Math.cos(B.yaw) - (p.z - B.z) * Math.sin(B.yaw)) || 1;
        const a = B.yaw + side * Math.PI / 2;
        await aimAt(p.x + Math.sin(a) * 3, p.z + Math.cos(a) * 3); await down("KeyW");
      } else if (B.st === "stomp" || B.st === "rear") {
        if (B.st === "rear" && Date.now() - lastS > 1500) { lastS = Date.now(); await press("KeyR"); }
        if (B.st === "stomp") stompT = Date.now();
        if (B.d < 5) { const a = Math.atan2(p.x - B.x, p.z - B.z); await aimAt(p.x + Math.sin(a) * 3, p.z + Math.cos(a) * 3); await down("KeyW"); } else await up("KeyW");
      } else if (B.open) {
        if (shotsN < 2) { shotsN++; await shot(step + "-open-" + shotsN); }
        if (B.d > 2.4) { await aimAt(B.x, B.z); await down("KeyW"); }
        else { await up("KeyW"); await aimAt(B.x, B.z); if (Date.now() - lastHit > 480) { lastHit = Date.now(); await press("KeyJ"); } }
      } else {
        // keep 6-8 m away, ideally with the beast's line leading toward the arena edge
        if (B.d < 6) { const a = Math.atan2(p.x - B.x, p.z - B.z); await aimAt(p.x + Math.sin(a) * 3, p.z + Math.cos(a) * 3); await down("KeyW"); } else await up("KeyW");
        // stray thornlings
        const F = await foesQ(); const t = F.find((e) => e.d < 1.4);
        if (t && Date.now() - lastHit > 450) { lastHit = Date.now(); await aimAt(t.x, t.z); await press("KeyJ"); }
      }
      // the rolling thorn ring: jump it as it reaches us (it rolls out 7 m/s from 3.2 m after the slam at 1.1 s)
      if (stompT && Date.now() - stompT < 3000) {
        const ringR = await L18("return null;");
        void ringR;
        const eta = 1100 + ((B.d - 3.2) / 7) * 1000;
        const since = Date.now() - stompT;
        if (B.d > 3 && since > eta - 330 && since < eta + 100 && Date.now() - lastJump > 900) { lastJump = Date.now(); await press("Space"); }
      }
      await sleep(60);
    }
    await up("KeyW");
    const s = await st();
    log("  " + step + ": " + ((Date.now() - t0) / 1000).toFixed(0) + " s, boss " + JSON.stringify(s.boss) + ", hurt " + s.hurt + ", step " + s.step + "/" + s.sub);
  }
  async function playEnd() {
    await waitFor((s) => s.step === "end" || s.step === "done" || s.mode === "menu", 60000, "end");
    let sh = 0;
    const t0 = Date.now();
    while (Date.now() - t0 < 60000) {
      const s = await st();
      if (s.mode !== "level" || s.step === "done") break;
      if (sh < 3 && Date.now() - t0 > 3000 + sh * 7000) { sh++; await shot("end-" + sh); }
      await sleep(300);
    }
    let card = { t: "", k: "" };
    for (let i = 0; i < 60 && card.t !== "A TRIBE HAS BEGUN."; i++) { card = await E(() => { const t = document.querySelector(".cine-card .title"), k = document.querySelector(".cine-card .kick"); return { t: t ? t.textContent : "", k: k ? k.textContent : "" }; }); if (card.t === "A TRIBE HAS BEGUN.") break; await sleep(250); }
    await sleep(800); await shot("end-card");
    log("  end card: " + JSON.stringify(card));
    if (card.t !== "A TRIBE HAS BEGUN.") fail("end card text: " + card.t);
    if (card.k !== "AREA 2 · LEVEL 1 COMPLETE") fail("end card sub: " + card.k);
    const s = await waitFor((q) => q.mode === "menu", 60000, "main screen");
    log("  back on the main screen; beaten[17] " + s.progress.beaten[17]);
    if (!s.progress.beaten[17]) fail("level 18 not recorded as beaten");
    await shot("menu");
  }
  const PLAYERS = {
    wake: playWake, critters: () => playWave("critters"), otter: playOtter, thorns: () => playWave("thorns"), bird: playBird, swarm: playSwarm, baby: playBaby, camp: playCamp,
    beast: () => playBeast("beast"), beast2: () => playBeast("beast2"), beast3: () => playBeast("beast3"), end: playEnd,
  };

  try {
    if (PLAY) {
      const t0 = Date.now();
      await startL18();
      const from = ONLY || FROM || "wake";
      if (from !== "wake") { await sleep(2500); await E((n) => window.__platy.level().skipTo(n), from); }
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
      if (s0.mode !== "level") await startL18();
      await sleep(2500);
      for (const h of HOOKS) {
        const t0 = Date.now();
        const e0 = errors.length;
        await E((n) => window.__platy.level().skipTo(n), h);
        let s;
        if (h === "end") {
          await sleep(5000);
          s = await st();
          let pc = 0, pt = 0;
          for (let k = 0; k < 12; k++) { s = await st(); pc = Math.max(pc, s.render.calls); pt = Math.max(pt, s.render.triangles); await sleep(250); }
          log("  " + h.padEnd(9) + " peak calls " + pc + " tris " + pt + " (cutscene) playing " + s.playing);
          if (pc > BUDGET.calls) fail("hook end draw calls " + pc);
          if (pt > BUDGET.tris) fail("hook end triangles " + pt);
          await shot("hook-end");
          continue;
        }
        try { s = await waitFor((q) => q.step === h && q.player.enabled && !q.playing && q.faded < 0.05, 15000, "hook " + h); }
        catch (e) {
          await skipCine(h);
          try { s = await waitFor((q) => q.player.enabled && !q.playing, 25000, "hook " + h); } catch (e2) { fail("hook " + h + ": " + e2.message); continue; }
        }
        const ms = Date.now() - t0;
        await sleep(1500);
        let pc = 0, pt = 0;
        for (let k = 0; k < 16; k++) { s = await st(); pc = Math.max(pc, s.render.calls); pt = Math.max(pt, s.render.triangles); await sleep(250); }
        log("  " + h.padEnd(9) + " " + String(ms).padStart(5) + " ms  peak calls " + pc + " tris " + pt + "  markers " + s.markers + "  step " + s.step + "/" + s.sub + "  obj: " + s.obj.replace(/\s+/g, " ").slice(0, 70));
        if (s.step !== h) fail("hook " + h + " landed on " + s.step);
        if (!s.obj) fail("hook " + h + " has no objective");
        if (!s.markers) fail("hook " + h + " shows no world marker");
        if (pc > BUDGET.calls) fail("hook " + h + " draw calls " + pc + " > " + BUDGET.calls);
        if (pt > BUDGET.tris) fail("hook " + h + " triangles " + pt + " > " + BUDGET.tris);
        if (errors.length > e0) fail("hook " + h + ": console errors");
        if (process.argv.includes("--tris") || pt > BUDGET.tris) log("    tris top: " + await trisTop().catch((e) => e.message));
        await shot("hook-" + h);
      }
      // win() from a mid hook -> end card -> main screen
      await E(() => window.__platy.level().skipTo("swarm"));
      await sleep(2500);
      await E(() => window.__platy.win());
      await E(() => window.__platy.win());   // idempotent
      let s = await waitFor((q) => q.mode === "menu", 30000, "menu after win()");
      log("  win() from swarm -> main screen; beaten[17] " + s.progress.beaten[17]);
      // A10: skip the final cutscene (beaten save: skippable) -> one end card -> main screen, progress written
      log("== A10 skip the final cutscene");
      const e0 = errors.length;
      await startL18();
      await sleep(2500);
      await E(() => window.__platy.level().skipTo("end"));
      await waitFor((q) => q.step === "end" && q.playing, 15000, "end cutscene");
      await sleep(2000);
      for (let i = 0; i < 4; i++) {
        const q = await st(); if (q.mode !== "level" || q.step !== "end") break;
        await down("Enter"); await sleep(1400); await up("Enter"); await sleep(500);
        log("  skip " + (i + 1) + ": step " + (await st()).step + " parts " + JSON.stringify((await st()).endParts));
      }
      await sleep(1500); await shot("a10-card");
      s = await waitFor((q) => q.mode === "menu", 30000, "main screen after skipping");
      const alive = await E(() => !!(window.__platy && window.__platy.state && window.__platy.state().mode));
      log("  mode " + s.mode + ", seam answers " + alive + ", beaten[17] " + s.progress.beaten[17]);
      if (s.mode !== "menu") fail("A10: not back on the main screen");
      if (!alive) fail("A10: __platy does not answer");
      if (!s.progress.beaten[17]) fail("A10: progress not written");
      if (errors.length > e0) fail("A10: console errors " + errors.slice(e0).join(" | ").slice(0, 300));
      await shot("a10-menu");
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
  log("fallbacks: " + report.fallbacks.length + ", seam teleports: " + report.seamTeleports.length + ", fails: " + report.fails.length);
  fs.writeFileSync(path.join(SHOTS, PRE + "report.json"), JSON.stringify(report, null, 1));
  await browser.close();
  srv.close();
  process.exit(errors.length || report.fails.length ? 1 : 0);
})();
