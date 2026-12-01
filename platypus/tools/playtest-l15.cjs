// Level 15 "THE FALL": browser playthrough + checks (modelled on playtest-l13.cjs).
//   node tools/playtest-l15.cjs --play          the whole level: alarm .. home, then the main screen (progress written)
//   node tools/playtest-l15.cjs --play1         alarm .. pull (the camp, the grove, the robot fight)
//   node tools/playtest-l15.cjs --play2         obby1 .. home (the obby, out, home)
//   node tools/playtest-l15.cjs --only=obby4    one beat (any hook); --from=fight2 starts there and plays on
//   node tools/playtest-l15.cjs --extras        every skipTo hook (objective, budget), a deliberate fall per obby section
//                                               (respawn < 1.2 s on the pad, pieces restored), the flash rate (<= 1/s,
//                                               reduced motion), rope release + ladder flick by TOUCH, and the A10 check:
//                                               skip the final cutscene -> menu, __platy alive, progress saved, no errors
// Keys are real key events: the fight bot and the obby bot run inside the page on requestAnimationFrame (a puppeteer
// round trip is too slow to jump at an edge at 6.5 m/s) and dispatch keydown / keyup on window, which the game reads
// exactly like a keyboard. The bots only aim the camera (cam.yaw, like a mouse drag) and press W A S D, Space, J, R.
// Screenshots: tools/shots/l15-NNN-name.png; the report: tools/shots/l15-*report.json.
const http = require("http");
const fs = require("fs");
const path = require("path");
const puppeteer = require(path.join(__dirname, "..", "..", "node_modules", "puppeteer"));

const ROOT = path.join(__dirname, "..");
const SHOTS = path.join(__dirname, "shots");
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".json": "application/json" };
const arg = (k) => { const a = process.argv.find((x) => x.startsWith("--" + k + "=")); return a ? a.split("=")[1] : null; };
const PLAY1 = process.argv.includes("--play1"), PLAY2 = process.argv.includes("--play2");
const BEATS = ["alarm", "arrive", "fight1", "fight2", "fight3", "pull", "obby1", "obby2", "obby3", "obby4", "obby5", "obby6", "obby7", "obby8", "obby9", "obby10", "out", "home"];
const ONLY = arg("only"), FROM = arg("from") || (PLAY2 ? "obby1" : null), UNTIL = arg("until") || (PLAY1 ? "pull" : null);
const PLAY = process.argv.includes("--play") || PLAY1 || PLAY2 || !!ONLY || !!FROM, EXTRAS = process.argv.includes("--extras");
const HEAD = new Map((arg("head") || "").split(",").filter(Boolean).map((f) => ["/" + f, require("child_process").execSync("git show HEAD:platypus/" + f, { cwd: ROOT, maxBuffer: 64 << 20 })]));
const PRE = "l15-" + (PLAY1 ? "p1-" : PLAY2 ? "p2-" : ONLY ? ONLY + "-" : FROM ? FROM + "-" : EXTRAS ? "x-" : "");

function serve() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split("?")[0]);
      if (p.startsWith("/platypus/")) p = p.slice(9);
      if (p.endsWith("/")) p += "index.html";
      if (p === "/platyfy-online.js") { fs.readFile(path.join(ROOT, "..", "platyfy-online.js"), (err, buf) => { res.writeHead(err ? 404 : 200, { "Content-Type": "text/javascript" }); res.end(err ? "" : buf); }); return; }
      if (HEAD.has(p)) { res.writeHead(200, { "Content-Type": "text/javascript", "Cache-Control": "no-store" }); res.end(HEAD.get(p)); return; }
      const file = path.join(ROOT, p);
      if (!file.startsWith(ROOT)) { res.writeHead(403); res.end(); return; }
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

// ============================================================================================ the in-page bot
// window.__bot15: { on, mode ("fight" | "obby" | "off"), log[], stats }. Started once; it idles while mode is "off".
const BOT = function () {
  if (window.__bot15) return;
  const d = window.__platy, L = d.ctx.debug.level15, O = L.obby, P = d.player, cam = d.cam;
  const held = Object.create(null);
  function key(code, on) {
    if (!!held[code] === on) return;
    held[code] = on;
    window.dispatchEvent(new KeyboardEvent(on ? "keydown" : "keyup", { code, key: code === "Space" ? " " : code.replace("Key", "").toLowerCase(), bubbles: true }));
  }
  const taps = [];
  function tap(code, ms) { key(code, false); key(code, true); taps.push({ code, t: performance.now() + (ms || 70) }); }
  function releaseAll() { for (const k in held) key(k, false); }
  const B = window.__bot15 = { mode: "off", log: [], stats: { jumps: 0, grabs: 0, flicks: 0, releases: 0 }, ni: 0, sec: -1, note: "", lastProg: performance.now(), sideT: 0, side: 0, releaseAll };
  const say = (m) => { B.log.push(((performance.now() / 1000) | 0) + " " + m); if (B.log.length > 400) B.log.shift(); };
  function aim(x, z) { cam.yaw = Math.atan2(x - P.x, z - P.z); cam.manualT = 0.4; }
  let jumpCd = 0, attackCd = 0, screamCd = 0, waitSince = 0, lastT = performance.now(), lastRope = -1;
  // ---------------------------------------------------------------- the obby
  function voidAhead(la) {
    const s = Math.sin(P.yaw), c = Math.cos(P.yaw);
    for (let k = 1; k <= 3; k++) {
      const x = P.x + s * la * k / 3, z = P.z + c * la * k / 3;
      if (O.heightAt(x, z) < P.y - 0.6) return true;
    }
    return false;
  }
  function nodeReached(n) {
    const dx = n.x - P.x, dz = n.z - P.z, dh = Math.hypot(dx, dz);
    if (n.ladder !== undefined) return L.lad.on && L.lad.l && L.lad.l.i === n.ladder;
    if (n.rope !== undefined) return lastRope === n.rope && !L.rope.on;
    if (n.air || n.padJump) return dh < 1.1;
    if (n.el >= 0 && P.grounded && O.standing === n.el && dh < 1.2) return true;
    return dh < 0.7 && P.grounded;
  }
  function obby(dt) {
    const sec = L.section;
    if (sec !== B.sec) { B.sec = sec; B.ni = 0; B.lastProg = performance.now(); say("section " + (sec + 1)); }
    if (B.pend && performance.now() - B.pend.t > 60 && (P.grounded || L.falling || L.rope.on || L.lad.on)) { say("  after: " + (L.falling ? "FELL" : L.rope.on ? "rope " + L.rope.r.i : "on e" + O.standing) + " at " + P.x.toFixed(1) + "," + P.y.toFixed(1) + "," + P.z.toFixed(1) + " t" + ((performance.now() - B.pend.t) / 1000).toFixed(2)); B.pend = null; }
    if (L.falling && !B.wasFalling) say("FELL ni=" + B.ni + " " + B.lastJump + " now " + (performance.now() / 1000).toFixed(2) + " last " + B.trace.slice(0, 120));
    B.wasFalling = L.falling;
    if (L.falling || d.ctx.checkpoint.respawning || !P.enabled) { releaseAll(); B.ni = 0; B.side = 0; return; }
    { const tr = P.x.toFixed(1) + "," + P.y.toFixed(1) + "," + P.z.toFixed(1) + (P.grounded ? "g" : "a") + " sp" + P.speed.toFixed(1) + " e" + O.standing + " ni" + B.ni + " " + (B.tdbg || "");
      B.hist = B.hist || []; B.hist.push(tr); if (B.hist.length > 12) B.hist.shift(); B.trace = B.hist.filter((_, i) => i % 3 === 0).join(" | "); }
    const route = O.SEC[sec].route;
    // skip what is behind
    while (B.ni < route.length - 1 && route[B.ni].ladder === undefined && route[B.ni].rope === undefined && route[B.ni].z < P.z - 1.2) B.ni++;
    while (B.ni < route.length && nodeReached(route[B.ni])) { B.ni++; B.lastProg = performance.now(); }
    let t = route[Math.min(B.ni, route.length - 1)];
    if (B.ni >= route.length) {
      // the next section's pad (or the exit ring)
      if (sec < 9) t = O.SEC[sec + 1].route[0]; else t = { x: O.P.exit.x, y: O.P.exit.y, z: O.P.exit.z + 0.5, el: -1 };
    }
    B.note = JSON.stringify({ ni: B.ni, t: { x: +t.x.toFixed(1), z: +t.z.toFixed(1) } });
    // ---- on a rope: pump, let go when the landing is good and the swing goes forward
    if (L.rope.on) {
      key("KeyW", true);
      const r = L.rope.r;
      if (L.rope.good && r && r.w > 0.2) { tap("Space"); B.stats.releases++; lastRope = r.i; B.pend = { t: performance.now() }; say("rope " + r.i + " release a=" + r.a.toFixed(2) + " w=" + r.w.toFixed(2) + " L=" + L.rope.L.toFixed(2) + " at " + P.x.toFixed(1) + "," + P.y.toFixed(1) + "," + P.z.toFixed(1) + " -> pred " + (L.rope.landX || 0).toFixed(1) + "," + (L.rope.landZ || 0).toFixed(1) + " e" + L.rope.landE + " t" + (L.rope.landT || 0).toFixed(2)); }
      return;
    }
    // ---- on a ladder: climb, then flick toward the next piece
    if (L.lad.on) {
      const l = L.lad.l;
      key("KeyA", false); key("KeyD", false);
      if (!L.lad.atTop) { key("KeyW", true); return; }
      key("KeyW", false);
      cam.yaw = 0; cam.manualT = 0.5;
      const side = l.side;
      // the arrow keys are camera-relative: screen-right is world (-cos yaw, sin yaw)
      const k = -Math.cos(cam.yaw) * side > 0 ? "KeyD" : "KeyA";
      key(k, true);
      if (B.flickL === l && performance.now() - B.flickT < 700) return; // one flick per grab
      B.flickL = l; B.flickT = performance.now();
      // keep the arrow held through the air only toward a second ladder (a mid-air grab)
      B.side = k; B.sideT = performance.now() + (l.next >= 0 ? 900 : 120);
      setTimeout(() => { tap("Space"); B.stats.flicks++; say("flick ladder " + l.i + " side " + side); }, 40);
      return;
    }
    if (B.side && performance.now() < B.sideT && !P.grounded) { key(B.side, true); key("KeyW", false); return; }
    if (B.side) { key(B.side, false); B.side = 0; }
    // ---- walking: aim at the node (on a belt, lead against its push)
    let tx = t.x, tz = t.z;
    const si = O.standing;
    if (P.grounded && si >= 0) {
      const e = O.EL[si];
      if (e.k === "belt") { const dist = Math.hypot(tx - P.x, tz - P.z), tt = dist / 4.2; const sp = e.sp * (O.assist >= 5 ? 0.8 : 1); tx -= e.dx * sp * tt; tz -= e.dz * sp * tt * 0.4; }
    }
    aim(tx, tz);
    // timed pieces: wait at the edge for the next one to appear
    let go = true;
    if (t.timed && t.el >= 0) {
      const e = O.EL[t.el];
      // go when the next tile will be there for the landing: on with time to spare, or about to appear
      const on = e.on + (O.assist >= 5 ? 0.3 : 0);
      const cur = O.standing >= 0 ? O.EL[O.standing] : null;
      const curLeft = cur && cur.k === "timed" ? cur.on + (O.assist >= 5 ? 0.3 : 0) - cur.tOn : 9;
      // the hop from the edge takes ~0.55 s: land while it is on, with a little to spare
      const TR = 0.55;
      const ok = (e.onNow ? e.tOn + TR < on - 0.12 : e.per - e.tOn < TR - 0.05) || curLeft < 0.3;
      if (O.standing !== t.el && !ok && P.grounded && voidAhead(0.55)) go = false;
      B.tdbg = "next e" + t.el + (e.onNow ? " on" : " off") + e.tOn.toFixed(2) + (ok ? " ok" : " wait");
    }
    if (t.ladder !== undefined) go = true;
    key("KeyW", go);
    if (!go) { if (!waitSince) waitSince = performance.now(); return; }
    waitSince = 0;
    // jump at the edge
    jumpCd -= dt;
    if (P.grounded && jumpCd <= 0 && t.ladder === undefined) {
      const la = 0.22 + P.speed * 0.025;
      if (voidAhead(la)) { tap("Space"); B.stats.jumps++; jumpCd = 0.25; B.lastJump = "jump@" + P.z.toFixed(1) + " e" + O.standing + " " + (B.tdbg || "") + " t" + (performance.now() / 1000).toFixed(2); }
    }
  }
  // ---------------------------------------------------------------- the fight
  function fight(dt) {
    const R = L.robots;
    if (!R.active || !P.enabled || d.ctx.checkpoint.respawning) { releaseAll(); return; }
    attackCd -= dt; screamCd -= dt; jumpCd -= dt;
    const ph = R.phase, T = R.T;
    let tgt = null, near = null, nd = 1e9;
    for (const r of R.R) {
      if (!r.on || r.down || !r.b.group.visible || r.st === "dying" || r.st === "gone") continue;
      const dd = Math.hypot(r.b.x - P.x, r.b.z - P.z);
      if (dd < nd) { nd = dd; near = r; }
      if (ph < 2 && ((r.st === "hot" && !r.coreHit && r.t < r.dur - 0.5) || (r.expose > 0.25 && !r.coreHit))) tgt = r;
    }
    if (ph === 2 && T.st === "hot" && !T.windowHit && T.t < T.dur - 0.5) tgt = R.R.find((r) => !r.down);
    // dodges first
    let flee = null;
    for (const r of R.R) {
      if (!r.on || r.down) continue;
      if (r.st === "crouch" && Math.hypot(P.x - r.tx, P.z - r.tz) < 3.0) flee = { x: r.tx, z: r.tz };
      if (r.st === "magnet") flee = { x: r.b.x, z: r.b.z };
      if (r.st === "sweep" && P.grounded && jumpCd <= 0) {
        const brg = Math.atan2(P.x - r.b.x, P.z - r.b.z), k = Math.min(1, r.t / r.dur), a = r.beamA0 + (r.beamA1 - r.beamA0) * k;
        let da = brg - a; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
        const dir = Math.sign(r.beamA1 - r.beamA0);
        if (da * dir > 0 && da * dir < 0.42) { tap("Space"); jumpCd = 0.6; }
      }
    }
    if (ph === 2) {
      if ((T.st === "crouch" || (T.st === "hop" && T.t < T.dur * 0.6)) && Math.hypot(P.x - T.tx, P.z - T.tz) < 3.0) flee = { x: T.tx, z: T.tz };
      const dT = Math.hypot(P.x - T.x, P.z - T.z);
      if (T.st === "ring" && P.grounded && jumpCd <= 0 && T.ringR < dT && dT - T.ringR < 1.0) { tap("Space"); jumpCd = 0.7; }
    }
    if (flee && !tgt) {
      const dx = P.x - flee.x, dz = P.z - flee.z, l = Math.hypot(dx, dz) || 1;
      let ax = P.x + dx / l * 3, az = P.z + dz / l * 3;
      const cx = ax, cz = az - 60, cl = Math.hypot(cx, cz);
      if (cl > 6.5) { ax = cx / cl * 6.5; az = 60 + cz / cl * 6.5; }
      aim(ax, az); key("KeyW", true);
      return;
    }
    if (tgt) {
      const b = tgt.b, yaw = tgt.yaw;
      let bx = b.x - Math.sin(yaw) * 1.5, bz = b.z - Math.cos(yaw) * 1.5;
      // in front of it: walk round its side first (the body blocks a straight line to the back)
      const fromR = Math.atan2(P.x - b.x, P.z - b.z);
      let rel = fromR - yaw; while (rel > Math.PI) rel -= 2 * Math.PI; while (rel < -Math.PI) rel += 2 * Math.PI;
      if (Math.abs(rel) < 1.45) { const sa = yaw + (rel >= 0 ? 1 : -1) * 1.75; bx = b.x + Math.sin(sa) * 1.6; bz = b.z + Math.cos(sa) * 1.6; }
      const dd = Math.hypot(bx - P.x, bz - P.z);
      if (dd > 0.4) { aim(bx, bz); key("KeyW", true); }
      else key("KeyW", false);
      if (Math.hypot(b.x - P.x, b.z - P.z) < 1.8 && Math.abs(rel) > 1.35 && attackCd <= 0) { key("KeyW", false); tap("KeyJ"); attackCd = 0.5; }
      if (performance.now() - (B.tgtLog || 0) > 400) { B.tgtLog = performance.now(); say("tgt " + tgt.name + " " + tgt.st + " t" + tgt.t.toFixed(1) + " back " + dd.toFixed(2) + " body " + Math.hypot(b.x - P.x, b.z - P.z).toFixed(2) + " p " + P.x.toFixed(1) + "," + P.z.toFixed(1) + " sp" + P.speed.toFixed(1)); }
      return;
    }
    // scream when one is close (phases 0-1: a free look at its back)
    if (near && nd < 3.2 && ph < 2 && screamCd <= 0 && d.ctx.abilities.scream.cooldownLeft <= 0 && near.st === "roam") { tap("KeyR", 90); screamCd = 2.6; return; }
    // otherwise circle at ~4 m round the nearest
    if (near) {
      const dx = P.x - near.b.x, dz = P.z - near.b.z, l = Math.hypot(dx, dz) || 1;
      const want = ph === 2 ? 4.5 : 3.0;
      let ax = near.b.x + dx / l * want + (-dz / l) * 1.5, az = near.b.z + dz / l * want + (dx / l) * 1.5;
      const cx = ax, cz = az - 60, cl = Math.hypot(cx, cz);
      if (cl > 6.5) { ax = cx / cl * 6.5; az = 60 + cz / cl * 6.5; }
      aim(ax, az); key("KeyW", Math.hypot(ax - P.x, az - P.z) > 0.5);
    }
  }
  function frame(now) {
    const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
    for (let i = taps.length - 1; i >= 0; i--) if (now >= taps[i].t) { key(taps[i].code, false); taps.splice(i, 1); }
    try {
      if (B.mode === "obby" && L.step.startsWith("obby")) obby(dt);
      else if (B.mode === "fight" && L.step.startsWith("fight")) fight(dt);
      else if (B.mode !== "off") releaseAll();
    } catch (e) { say("bot error " + e.message); }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
};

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
  const report = { steps: [], errors, fallbacks: [], budget: {}, fails: [], sections: {}, falls: {}, timings: {} };
  let n = 0;
  page = await browser.newPage();
  page.on("pageerror", (e) => errors.push("pageerror: " + (e.stack || e.message || e)));
  page.on("console", (m) => { if (((m.location && m.location()) || {}).url && m.location().url.includes("/api/platypus/")) return; if (m.type() === "error" || m.type() === "warning") errors.push(m.type() + ": " + m.text()); });
  page.on("requestfailed", (r) => { if (!r.url().includes("/api/")) errors.push("requestfailed: " + r.url()); });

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
      s.respawning = !!d.ctx.checkpoint.respawning;
      s.playing = d.cinema.playing;
      s.faded = d.cinema.faded;
      s.grounded = d.player.grounded; s.py = d.player.y;
      s.worldName = d.world ? d.world.name : "";
      const L = d.ctx.debug.level15;
      if (L && s.levelN === 15) s.l = d.level().state();
      return s;
    });
    if (s && s.render && s.mode === "level" && s.l) {
      const k = s.l.step;
      if (s.render.calls > maxCalls) { maxCalls = s.render.calls; maxWhere = k; }
      if (s.render.triangles > maxTris) maxTris = s.render.triangles;
      const b = report.budget[k] || (report.budget[k] = { calls: 0, tris: 0 });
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
      if (Date.now() - t0 > ms) throw new Error("timeout waiting for " + label + " (step=" + (s && s.l && s.l.step) + " obj=" + (s && s.obj) + ")");
      await sleep(100);
    }
  };
  const E = (fn, ...a) => page.evaluate(fn, ...a);
  const keysDown = new Set();
  const down = async (k) => { if (!keysDown.has(k)) { keysDown.add(k); await page.keyboard.down(k); } };
  const up = async (k) => { if (keysDown.has(k)) { keysDown.delete(k); await page.keyboard.up(k); } };
  const aimAt = (x, z) => E((x, z) => { const d = window.__platy, p = d.player; d.cam.yaw = Math.atan2(x - p.x, z - p.z); d.cam.manualT = 1.5; }, x, z);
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
    for (;;) { const s = await st(); if (pred(s)) return s; if (s.playing) await skipCine(label); else await sleep(200); if (Date.now() - t0 > (ms || 30000)) throw new Error("timeout: " + label + " (step " + (s.l && s.l.step) + ")"); }
  }
  const bot = (mode) => E((m) => { window.__bot15.mode = m; if (m === "off") window.__bot15.releaseAll(); }, mode);
  const botLog = () => E(() => window.__bot15.log.splice(0));
  const fpsOnce = () => page.evaluate(() => new Promise((res) => {
    const gaps = []; let last = performance.now(); const t0 = last;
    function f(t) { gaps.push(t - last); last = t; if (t - t0 < 2500) requestAnimationFrame(f); else { gaps.sort((a, b) => a - b); res({ fps: gaps.length / ((t - t0) / 1000), p95: gaps[(gaps.length * 0.95) | 0] }); } }
    requestAnimationFrame(f);
  }));
  const skipTo = async (h) => { await E((n) => window.__platy.level().skipTo(n), h); await sleep(300); };
  const playable = (h) => waitFor((q) => q.l && q.l.step === h && q.player.enabled && !q.playing && q.faded < 0.05, 20000, h + " playable");

  // =========================================================================================== start
  await page.goto(url, { waitUntil: "load" });
  await page.waitForFunction(() => window.__platy && !document.getElementById("levelBtn").disabled, { timeout: 60000 });
  await E(() => { window.__platy.unlockAll(); });
  const beatenBefore = await E(() => window.__platy.ctx.progress.isBeaten(15));
  const startL15 = async () => {
    await E(() => window.__platy.startLevel(15));
    await page.waitForFunction(() => { const s = window.__platy.state(); return s.mode === "level" && s.levelN === 15; }, { timeout: 60000 });
    await E(BOT);
  };

  // ------------------------------------------------------------------------------- the beats
  async function playAlarm() {
    await waitFor((s) => s.l && s.l.step === "alarm", 30000, "alarm");
    await sleep(3000); await shot("alarm-recap");
    await skipUntil((s) => s.player.enabled && !s.playing, 30000, "alarm recap");
    await shot("alarm-camp");
    const g = await E(() => { const p = window.__platy.ctx.debug.level15.jungle.P.campGate; return { x: p.x, z: p.z }; });
    const t0 = Date.now();
    await down("KeyW");
    while (Date.now() - t0 < 40000) {
      const s = await st();
      if (s.l.step !== "alarm") break;
      await aimAt(g.x, g.z);
      await sleep(80);
    }
    await up("KeyW");
    const s = await st();
    if (s.l.step === "alarm") { fallback("alarm walk stuck at " + s.player.x.toFixed(1) + "," + s.player.z.toFixed(1)); await shot("alarm-stuck"); await skipTo("arrive"); }
    else log("  walked to the grove path (" + ((Date.now() - t0) / 1000).toFixed(1) + " s)");
  }
  async function playArrive() {
    await waitFor((s) => s.l && s.l.step === "arrive" && s.playing, 20000, "arrive cutscene");
    await sleep(5000); await shot("arrive-portal");
    await sleep(7000); await shot("arrive-robots");
    await skipUntil((s) => s.l.step === "fight1" && s.player.enabled && !s.playing, 60000, "arrive");
  }
  async function playFight(n) {
    const h = "fight" + (n + 1);
    await skipUntil((s) => s.l.step === h && s.player.enabled && !s.playing, 40000, h);
    const t0 = Date.now();
    await bot("fight");
    let shots = 0, lastDeaths = 0;
    for (;;) {
      const s = await st();
      if (s.l.step !== h) break;
      if (Date.now() - t0 > (+arg("fightLimit") || 240000)) { await bot("off"); for (const l of (await botLog()).slice(-30)) log("  bot: " + l); fail(h + " not won in 240 s (cores " + s.l.cores + ")"); await shot("fail-" + h); throw new Error(h + " timeout"); }
      if (Date.now() - t0 > shots * 9000 + 4000 && shots < 4) { shots++; await shot(h + "-" + shots); }
      if (s.l.tries !== lastDeaths) { lastDeaths = s.l.tries; log("  " + h + " restart " + s.l.tries); }
      if (Date.now() - (playFight.tLog || 0) > 15000) {
        playFight.tLog = Date.now();
        log("  robots: " + await E(() => { const R = window.__platy.ctx.debug.level15.robots, P = window.__platy.player; return JSON.stringify({ token: R.busy, T: R.phase === 2 ? R.T.st : "", p: [+P.x.toFixed(1), +P.z.toFixed(1)], r: R.R.filter((r) => r.on).map((r) => [r.name, r.st, +r.t.toFixed(1), r.cores, r.down, +r.b.x.toFixed(1), +r.b.z.toFixed(1), +r.glitch.toFixed(1)]) }); }));
      }
      await sleep(250);
    }
    await bot("off");
    const ms = Date.now() - t0;
    report.timings[h] = ms;
    log("  " + h + " won in " + (ms / 1000).toFixed(1) + " s, restarts " + lastDeaths);
    for (const l of await botLog()) if (/error/.test(l)) log("  bot: " + l);
  }
  async function playPull() {
    await waitFor((s) => s.l && s.l.step === "pull", 30000, "pull");
    await sleep(6500); await shot("pull-drag");
    await sleep(4500); await shot("pull-in");
    await waitFor((s) => s.worldName === "obby15", 30000, "into the obby");
    await sleep(1800); await shot("pull-falling");
    await skipUntil((s) => s.l.step === "obby1" && s.player.enabled && !s.playing, 40000, "the far lands");
  }
  async function playObby(i) {
    const h = "obby" + (i + 1);
    await skipUntil((s) => s.l.step === h && s.player.enabled && !s.playing, 30000, h);
    const t0 = Date.now(), d0 = (await st()).l.deaths;
    await bot("obby");
    let shots = 0, lastD = d0;
    for (;;) {
      const s = await st();
      if (s.l.step !== h) break;
      if (s.l.deaths !== lastD) { lastD = s.l.deaths; log("  " + h + " fell (" + (s.l.deaths - d0) + ")"); if (s.l.deaths - d0 === 1) await shot(h + "-fell"); }
      if (Date.now() - t0 > shots * 12000 + 2500 && shots < 3) { shots++; await shot(h + "-" + shots); }
      if (Date.now() - t0 > 150000 || s.l.deaths - d0 >= 14) {
        await bot("off");
        const bl = await botLog();
        for (const l of bl.filter((x) => /FELL/.test(x)).slice(-8).concat(bl.filter((x) => !/FELL/.test(x)).slice(-10))) log("  bot: " + l);
        fail(h + " not cleared (" + ((Date.now() - t0) / 1000).toFixed(0) + " s, falls " + (s.l.deaths - d0) + ")");
        await shot("fail-" + h);
        throw new Error(h + " not cleared");
      }
      await sleep(200);
    }
    await bot("off");
    const ms = Date.now() - t0, s = await st();
    report.sections[h] = { ms, falls: s.l.deaths - d0 };
    log("  " + h + " cleared in " + (ms / 1000).toFixed(1) + " s, falls " + (s.l.deaths - d0));
    for (const l of (await botLog()).filter((x) => /error|release|flick/.test(x)).slice(-6)) log("  bot: " + l);
  }
  async function playOut() {
    await waitFor((s) => s.l && s.l.step === "out", 20000, "out");
    await sleep(3500); await shot("out-tumble");
    await waitFor((s) => s.l.step === "home", 40000, "home");
  }
  async function playHome() {
    await waitFor((s) => s.l && s.l.step === "home", 20000, "home");
    await sleep(4000); await shot("home-hug");
    await sleep(6000); await shot("home-tribe");
    await waitFor((s) => s.l.step === "done", 60000, "end card");
    await sleep(1500); await shot("end-card");
    await waitFor((s) => s.mode === "menu", 60000, "main screen");
    const prog = await E(() => window.__platy.ctx.progress.isBeaten(15));
    log("  back on the main screen; level 15 beaten: " + prog + " (before: " + beatenBefore + ")");
    if (!prog) fail("level 15 not marked beaten");
  }
  const PLAYERS = { alarm: playAlarm, arrive: playArrive, fight1: () => playFight(0), fight2: () => playFight(1), fight3: () => playFight(2), pull: playPull, out: playOut, home: playHome };
  for (let i = 0; i < 10; i++) PLAYERS["obby" + (i + 1)] = () => playObby(i);

  try {
    if (PLAY) {
      await startL15();
      const from = ONLY || FROM || "alarm";
      if (from !== "alarm") { await sleep(1500); await skipTo(from); }
      const i0 = BEATS.indexOf(from), i1 = ONLY ? i0 : UNTIL ? BEATS.indexOf(UNTIL) : BEATS.length - 1;
      const tPlay = Date.now();
      for (let i = i0; i <= i1; i++) {
        const b = BEATS[i];
        log("== " + b);
        try { await PLAYERS[b](); }
        catch (e) { fail(b + ": " + e.message); await shot("fail-" + b).catch(() => {}); break; }
      }
      report.timings.total = Date.now() - tPlay;
      const f = await fpsOnce().catch(() => null);
      if (f) log("fps at the end " + f.fps.toFixed(1) + " (p95 frame " + f.p95.toFixed(1) + " ms)");
    }
    if (EXTRAS) await extras();
  } catch (e) {
    fail("harness: " + (e.stack || e.message));
    try { await shot("harness-fail"); } catch (_) {}
  }

  // ================================================================================================ extras
  async function extras() {
    log("== extras");
    const s0 = await st();
    if (s0.mode !== "level") await startL15();
    await sleep(1500);
    // ---- every hook
    for (const h of BEATS) {
      const t0 = Date.now();
      await skipTo(h);
      let s;
      try { s = await waitFor((q) => q.l && q.l.step === h && ((q.player.enabled && !q.playing && q.faded < 0.05) || q.playing), 15000, "hook " + h); }
      catch (e) { fail("hook " + h + ": " + e.message); continue; }
      const ms = Date.now() - t0;
      await sleep(s.playing ? 2500 : 900);
      s = await st();
      log("  " + h.padEnd(8) + " " + String(ms).padStart(5) + " ms  calls " + String(s.render.calls).padStart(3) + " tris " + String(s.render.triangles).padStart(6) + (s.playing ? "  (cutscene)" : "  obj: " + s.obj.replace(/\s+/g, " ").slice(0, 70)));
      if (!s.playing && !s.obj) fail("hook " + h + " has no objective");
      const lim = h.startsWith("obby") ? 70 : h.startsWith("fight") ? 100 : 150;
      if (s.render.calls > lim) fail("hook " + h + " draw calls " + s.render.calls + " > " + lim);
      if (s.render.triangles >= (h.startsWith("obby") ? 120000 : 250000)) fail("hook " + h + " triangles " + s.render.triangles);
      await shot("hook-" + h);
    }
    // ---- one deliberate fall per obby section: respawn < 1.2 s on that pad, the pieces restored
    for (let i = 0; i < 10; i++) {
      const h = "obby" + (i + 1);
      await skipTo(h);
      await playable(h).catch(() => null);
      await sleep(400);
      // walk off the side of the pad
      const r = await E(async () => {
        const d = window.__platy, L = d.ctx.debug.level15, O = L.obby, P = d.player;
        const sec = L.section, pad = O.EL[O.SEC[sec].pad];
        // step onto the first piece (so something behind would start to crumble), then off the side
        d.cam.yaw = Math.PI / 2; d.cam.manualT = 5;
        const ev = (t, c) => window.dispatchEvent(new KeyboardEvent(t, { code: c, bubbles: true }));
        ev("keydown", "KeyW");
        const t0 = performance.now();
        let tFall = -1, tBack = -1;
        await new Promise((res) => {
          (function f() {
            const now = performance.now();
            if (tFall < 0 && L.falling) { tFall = now; ev("keyup", "KeyW"); }
            if (tFall >= 0 && !L.falling && P.enabled && !d.ctx.checkpoint.respawning) { tBack = now; return res(); }
            if (now - t0 > 8000) return res();
            requestAnimationFrame(f);
          })();
        });
        ev("keyup", "KeyW");
        const els = O.SEC[sec].els.map((j) => O.EL[j]);
        const restored = els.every((e) => e.st === 0 || e.k === "block" && e.st === 0 || false);
        return { sec, tFall: tFall >= 0, ms: tBack >= 0 ? tBack - tFall : -1, dx: P.x - pad.x, dz: P.z - (pad.z - 0.8), y: P.y - pad.y, restored, notRestored: els.filter((e) => e.st !== 0).length };
      });
      report.falls[h] = r;
      // the respawn time counts from the moment the world fired onFall (killY) to control back
      log("  fall " + h + ": " + JSON.stringify(r));
      if (!r.tFall) fail(h + " deliberate fall never fired");
      else if (r.ms > 1200 || r.ms < 0) fail(h + " respawn took " + r.ms.toFixed(0) + " ms");
      if (Math.hypot(r.dx, r.dz) > 0.6 || Math.abs(r.y) > 0.3) fail(h + " respawned off the pad " + JSON.stringify(r));
      if (!r.restored) fail(h + " pieces not restored (" + r.notRestored + ")");
      if (i === 2 || i === 6) await shot("fall-" + h);
    }
    // ---- the flashing section: <= 1 flash per second; reduced motion = soft pulses
    {
      await skipTo("obby6");
      await playable("obby6").catch(() => null);
      await sleep(2500);
      await shot("obby6-dark");
      // flashes on the beat: count the rising edges over 8 s, the shortest gap between two must be >= 0.95 s
      const fr = await E(() => new Promise((res) => {
        const L = window.__platy.ctx.debug.level15; let n = 0, prev = 0, max = 0, last = -1, minGap = 99; const t0 = performance.now(), ts = [];
        (function f() { const now = performance.now(), k = L.flashK; if (k > 0.5 && prev <= 0.5) { n++; if (last >= 0) minGap = Math.min(minGap, (now - last) / 1000); last = now; ts.push(now); } prev = k; max = Math.max(max, k); if (now - t0 < 8000) requestAnimationFrame(f); else res({ flashes: n, perSec: ts.length > 1 ? (ts.length - 1) / ((ts[ts.length - 1] - ts[0]) / 1000) : 0, minGap: +minGap.toFixed(3), max, dark: L.darkK }); })();
      }));
      log("  flashes: " + JSON.stringify(fr));
      if (fr.perSec > 1.03) fail("flash rate " + fr.perSec);
      if (fr.minGap < 0.95) fail("two flashes " + fr.minGap + " s apart");
      if (fr.flashes < 5) fail("too few flashes " + fr.flashes);
      // reduced motion: a soft pulse with the same visibility (peak near a flash's), but slow (no fast change)
      const rr = await E(() => new Promise((res) => {
        const L = window.__platy.ctx.debug.level15; L.setReduced(true); let max = 0, slope = 0, prev = -1, pt = 0; const t0 = performance.now();
        // the slope over >= 80 ms windows (a stalled frame then two quick ones would fake a steep change)
        (function f() { const now = performance.now(), k = L.flashK; if (now - t0 > 150) { max = Math.max(max, k); if (prev < 0) { prev = k; pt = now; } else if (now - pt >= 80) { slope = Math.max(slope, Math.abs(k - prev) / ((now - pt) / 1000)); prev = k; pt = now; } } if (now - t0 < 3000) requestAnimationFrame(f); else { L.setReduced(false); res({ max, slope }); } })();
      }));
      log("  reduced motion: max " + rr.max.toFixed(2) + ", max change " + rr.slope.toFixed(2) + "/s");
      if (rr.max < 0.6) fail("reduced-motion pulse too dark " + rr.max);
      if (rr.slope > 4.5) fail("reduced-motion pulse changes too fast " + rr.slope);
    }
    // ---- touch: rope release with the on-screen jump button, ladder flick with the stick + jump button
    await E(() => { window.__platy.ctx.ui && window.__platy.ctx.ui.enableTouch && window.__platy.ctx.ui.enableTouch(); });
    {
      await skipTo("obby3");
      await playable("obby3").catch(() => null);
      await sleep(500);
      // the keyboard bot walks out and grabs rope 1; the release is a TOUCH on the jump button
      await E(() => { window.__bot15.mode = "obby"; });
      const grabbed = await waitFor((q) => q.l.rope, 15000, "rope grab").then(() => true).catch(() => false);
      await E(() => { window.__bot15.mode = "off"; window.__bot15.releaseAll(); window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyW", bubbles: true })); });
      let ok = false, landedOn = -1;
      if (grabbed) {
        const r = await E(() => new Promise((res) => {
          const d = window.__platy, L = d.ctx.debug.level15, btn = document.getElementById("btnJump");
          const t0 = performance.now();
          (function f() {
            const r = L.rope.r;
            if (L.rope.on && L.rope.good && r && r.w > 0.2) {
              btn.dispatchEvent(new PointerEvent("pointerdown", { pointerType: "touch", pointerId: 7, bubbles: true, cancelable: true }));
              setTimeout(() => btn.dispatchEvent(new PointerEvent("pointerup", { pointerType: "touch", pointerId: 7, bubbles: true })), 80);
              const wait = () => { if (d.player.grounded || L.falling) { window.dispatchEvent(new KeyboardEvent("keyup", { code: "KeyW", bubbles: true })); res({ released: !L.rope.on, landed: d.player.grounded && !L.falling, el: L.obby.standing, kind: L.obby.standing >= 0 ? L.obby.EL[L.obby.standing].k : "" }); } else requestAnimationFrame(wait); };
              return setTimeout(wait, 100);
            }
            if (performance.now() - t0 > 12000) { window.dispatchEvent(new KeyboardEvent("keyup", { code: "KeyW", bubbles: true })); return res({ released: false }); }
            requestAnimationFrame(f);
          })();
        }));
        ok = r.released && r.landed; landedOn = r.el;
        log("  touch rope release: " + JSON.stringify(r));
      }
      await shot("touch-rope");
      if (!grabbed) fail("touch test: the rope was never grabbed");
      else if (!ok) fail("touch rope release did not land (" + landedOn + ")");
    }
    {
      await skipTo("obby9");
      await playable("obby9").catch(() => null);
      await sleep(500);
      await E(() => { window.__bot15.mode = "obby"; });
      const onLad = await waitFor((q) => q.l.ladder, 15000, "ladder grab").then(() => true).catch(() => false);
      await E(() => { window.__bot15.mode = "off"; window.__bot15.releaseAll(); });
      if (!onLad) fail("touch test: the ladder was never grabbed");
      else {
        const r = await E(() => new Promise((res) => {
          const d = window.__platy, L = d.ctx.debug.level15, btn = document.getElementById("btnJump"), cv = d.ctx.canvas || document.querySelector("canvas");
          const W = window.innerWidth, H = window.innerHeight, sx = W * 0.15, sy = H * 0.7;
          const pe = (el, type, x, y, id) => el.dispatchEvent(new PointerEvent(type, { pointerType: "touch", pointerId: id, clientX: x, clientY: y, bubbles: true, cancelable: true }));
          // climb: stick up
          pe(cv, "pointerdown", sx, sy, 3); pe(window, "pointermove", sx, sy - 60, 3);
          const t0 = performance.now();
          (function f() {
            if (L.lad.atTop) {
              d.cam.yaw = 0; d.cam.manualT = 3;
              const l = L.lad.l, side = l.side; // screen-right is world -x when the camera looks along +z
              pe(window, "pointermove", sx + (side > 0 ? -70 : 70), sy, 3);
              setTimeout(() => {
                pe(btn, "pointerdown", 0, 0, 8); setTimeout(() => pe(btn, "pointerup", 0, 0, 8), 80);
                const wait = () => { if ((d.player.grounded && !L.lad.on) || L.falling || performance.now() - t0 > 9000) { pe(window, "pointerup", sx, sy, 3); pe(cv, "pointerup", sx, sy, 3); res({ flicked: !L.lad.on, landed: d.player.grounded && !L.falling, kind: L.obby.standing >= 0 ? L.obby.EL[L.obby.standing].k : "", falling: L.falling }); } else requestAnimationFrame(wait); };
                setTimeout(wait, 150);
              }, 120);
              return;
            }
            if (performance.now() - t0 > 8000) { pe(window, "pointerup", sx, sy, 3); return res({ flicked: false, top: false }); }
            requestAnimationFrame(f);
          })();
        }));
        log("  touch ladder flick: " + JSON.stringify(r));
        await shot("touch-ladder");
        if (!(r.flicked && r.landed && r.kind === "ledge")) fail("touch ladder flick failed " + JSON.stringify(r));
      }
    }
    // ---- A10: skip the FINAL cutscene -> the end card -> the main screen; the page lives, progress is saved
    {
      const errsBefore = errors.length;
      await skipTo("home");
      await waitFor((q) => q.l && q.l.step === "home" && q.playing, 10000, "home cutscene");
      await sleep(1500);
      await page.keyboard.down("Enter"); await sleep(1400); await page.keyboard.up("Enter");
      // mash Enter and click the corner like a child would
      for (let k = 0; k < 4; k++) { await page.keyboard.press("Enter"); await page.mouse.click(40, 40); await sleep(250); }
      const s = await waitFor((q) => q.mode === "menu", 30000, "menu after skipping the final cutscene").catch((e) => { fail("A10: " + e.message); return null; });
      const alive = await E(() => !!(window.__platy && window.__platy.state)).catch(() => false);
      const beaten = await E(() => window.__platy.ctx.progress.isBeaten(15)).catch(() => false);
      const saved = await E(() => { try { return Object.keys(localStorage).filter((k) => /platy/i.test(k)).map((k) => k + ":" + (localStorage.getItem(k) || "").length); } catch (e) { return ["no storage " + e.message]; } });
      log("  A10: menu " + !!s + ", __platy alive " + alive + ", beaten " + beaten + ", storage " + JSON.stringify(saved).slice(0, 160) + ", new errors " + (errors.length - errsBefore));
      await shot("a10-menu");
      if (!alive) fail("A10: __platy is gone");
      if (!beaten) fail("A10: level 15 not saved as beaten");
      if (errors.length > errsBefore) fail("A10: console errors after the skip");
    }
  }

  await E(() => window.__bot15 && window.__bot15.releaseAll()).catch(() => {});
  log("max draw calls " + maxCalls + " (" + maxWhere + "), max tris " + maxTris);
  log("budget per step: " + JSON.stringify(report.budget));
  log("timings: " + JSON.stringify(report.timings));
  log("errors: " + errors.length);
  for (const e of errors.slice(0, 30)) console.log("  " + e.slice(0, 400));
  log("fallbacks: " + report.fallbacks.length + ", fails: " + report.fails.length);
  fs.writeFileSync(path.join(SHOTS, PRE + "report.json"), JSON.stringify(report, null, 1));
  await browser.close();
  srv.close();
  process.exit(errors.length || report.fails.length ? 1 : 0);
})();
