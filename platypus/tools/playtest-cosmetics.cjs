// playtest-cosmetics.cjs - ARENA.md A14.3 (COSMETICS) in a real browser (headless Chrome, GPU via ANGLE).
//   node tools/playtest-cosmetics.cjs                 everything
//   node tools/playtest-cosmetics.cjs --only=studio   one part: studio, level, phone
// Parts:
//   studio  a close-up "photo studio" (its own small renderer over the page, the REAL createPlatypus + cosmetics +
//           fx): EVERY item alone, from the angle that shows it, + two full outfits -> tools/shots/cos-<id>-1280x720.png;
//           no shader errors; skins switch with NO new program (renderer.info.programs stable); no per-frame canvas
//           redraw (the shirt texture's version is stable over 60 frames); the head mesh's draw cost per item.
//   level   the game itself: Level 1, Level 14 and Minigame 1 with the player's platypus dressed (full outfit, then
//           the magma skin + crown + DJ shirt): the scene is not black, the budget (< 150 calls, < 250k tris), and
//           the outfit adds <= 7 calls; screenshots cos-l1 / cos-l14 / cos-m1.
//   phone   390 x 844: the studio shots of a few items + the level shot at phone size.
// (Level 17 "hidden" is main.js's dressing table (A4.2, UI owner); it is not testable before that wiring lands.)
// Screenshots: tools/shots/cos-*.png (READ them).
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
export async function ping() { return { ok: true }; }
export function getId() { return "abcdefabcdef"; }
export function isClaimed() { return false; }
export function getName() { return ""; }
export function setName() {}
export async function claimName(n) { return { ok: true, name: n }; }
export async function ensureName() { return { ok: false, name: "" }; }
export async function submitScore() { return { ok: true, rank: 1 }; }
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

// ---- the studio (runs in the page): its own renderer + scene over everything
const STUDIO = async () => {
  const THREE = await import("/platypus/vendor/three.module.js");
  const { createPlatypus } = await import("/platypus/src/platypus.js");
  const { createCosmetics } = await import("/platypus/src/cosmetics.js");
  const { createFx } = await import("/platypus/src/fx.js");
  const D = await import("/platypus/src/cosmetics-data.js");
  const cv = document.createElement("canvas");
  cv.id = "cosStudio";
  cv.style.cssText = "position:fixed;left:0;top:0;width:100vw;height:100vh;z-index:2147483000;display:block";
  document.body.appendChild(cv);
  const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true });
  renderer.setPixelRatio(1);
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xf3dfc1);
  const cam = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.02, 60);
  const hemi = new THREE.HemisphereLight(0xfff4e2, 0x9a7c5c, 1.25); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 2.4); sun.position.set(1.6, 3.2, 2.2); sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024); sun.shadow.camera.left = -2; sun.shadow.camera.right = 2; sun.shadow.camera.top = 2; sun.shadow.camera.bottom = -2; sun.shadow.bias = -0.0005;
  scene.add(sun);
  // a pillow to stand on (a squashed lathe) and a floor
  const floor = new THREE.Mesh(new THREE.CircleGeometry(8, 48), new THREE.MeshStandardMaterial({ color: 0x8fbf6a, roughness: 0.95 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  const pts = []; for (let i = 0; i <= 12; i++) { const t = i / 12; pts.push(new THREE.Vector2(Math.sin(t * Math.PI * 0.5) * 0.9, (1 - Math.pow(t, 3)) * 0.08)); }
  const pillow = new THREE.Mesh(new THREE.LatheGeometry(pts.reverse(), 40), new THREE.MeshStandardMaterial({ color: 0xff9fbf, roughness: 0.85 }));
  pillow.receiveShadow = true; scene.add(pillow);
  const fx = createFx(THREE); scene.add(fx.group);
  const platy = createPlatypus(THREE, {});
  platy.group.position.y = 0.08;
  scene.add(platy.group);
  const cos = createCosmetics(THREE, { fx });
  const h = cos.dress(platy, D.blankLook(), {});
  const anim = { speed: 0, maxSpeed: 3, grounded: true, vy: 0, turn: 0, moving: false, time: 0 };
  let t = 0, errors = [];
  const st = { renderer, scene, cam, platy, cos, h, D, THREE, fx, anim, errors };
  st.step = (n, dt) => {
    for (let i = 0; i < n; i++) {
      t += dt; anim.time = t;
      platy.update(dt, anim);
      fx.update(dt, t);
      h.update(dt, { time: t, moving: anim.moving, speed: anim.speed, inWater: false, hidden: false });
      renderer.render(scene, cam);
    }
  };
  // camera: look at target from (yaw, pitch, dist); yaw 0 = in front of the platypus (+Z), PI = behind
  st.view = (tx, ty, tz, yaw, pitch, dist) => {
    cam.position.set(tx + Math.sin(yaw) * Math.cos(pitch) * dist, ty + Math.sin(pitch) * dist, tz + Math.cos(yaw) * Math.cos(pitch) * dist);
    cam.lookAt(tx, ty, tz);
  };
  window.__cosStudio = st;
  st.step(3, 1 / 60);
  return true;
};

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  if (!ONLY) for (const f of fs.readdirSync(SHOTS)) if (f.startsWith("cos-")) fs.unlinkSync(path.join(SHOTS, f));
  const srv = await serve();
  const PORT = srv.address().port, URL0 = "http://127.0.0.1:" + PORT + "/platypus/";
  const browser = await puppeteer.launch({ headless: true, defaultViewport: { width: 1280, height: 720 },
    args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required", "--mute-audio"] });
  const wd = setTimeout(async () => { log("WATCHDOG"); try { await browser.close(); } catch (_) {} process.exit(2); }, 900000);
  const errors = [];
const warned = new Set();
  let W = 1280, H = 720;
  const shot = async (page, name) => { try { await page.screenshot({ path: path.join(SHOTS, "cos-" + name + "-" + W + "x" + H + ".png") }); } catch (e) { /* closed */ } };

  async function device(tag, viewport) {
    const bctx = browser.createBrowserContext ? await browser.createBrowserContext() : await browser.createIncognitoBrowserContext();
    const page = await bctx.newPage();
    W = viewport ? viewport.width : 1280; H = viewport ? viewport.height : 720;
    if (viewport) await page.setViewport(viewport);
    await page.setRequestInterception(true);
    page.on("request", (r) => {
      const u = r.url();
      if (u.startsWith("https://relay.platyfy.com")) { if (u.includes("/api/platypus/")) r.respond({ status: 404, headers: { "Access-Control-Allow-Origin": "*" }, body: "{}" }); else r.abort("internetdisconnected"); }
      else r.continue();
    });
    page.on("pageerror", (e) => errors.push(tag + " pageerror: " + (e.stack || e.message || e)));
    page.on("error", (e) => errors.push(tag + " PAGE CRASHED: " + (e.message || e)));
    page.on("console", (m) => { const t = m.text();
      // ANGLE/D3D compiler NOTES ("warning X4000 ...", no error) are not shader errors: logged, not failed
      if (/Program Info Log/.test(t) && /warning X[0-9]+/.test(t) && !/error/i.test(t)) { if (!warned.has(t)) { warned.add(t); log("  note " + tag + ": " + t.slice(0, 160)); } return; }
      if ((m.type() === "error" || /THREE\.WebGLProgram|Shader Error|shader/i.test(t)) && !/Failed to load resource|ERR_INTERNET_DISCONNECTED|net::|CORS/.test(t)) errors.push(tag + " console: " + t); });
    await page.goto(URL0, { waitUntil: "load" });
    await page.waitForFunction(() => window.__platy && !document.getElementById("levelBtn").disabled, { timeout: 60000 });
    await page.evaluate(() => window.__platy.save.ready());
    await sleep(300);
    return { bctx, page };
  }
  const waitFor = async (page, pred, ms, label, arg) => {
    const t0 = Date.now();
    for (;;) {
      let v = null;
      try { v = await page.evaluate(pred, arg); } catch (e) { v = null; }
      if (v) return v;
      if (Date.now() - t0 > ms) { log("  (timeout: " + label + ")"); return null; }
      await sleep(150);
    }
  };

  // per item: what to wear and where to look from [tx, ty, tz, yaw, pitch, dist]
  const HEADV = (ty, d, yaw) => [0, ty, 0.27, yaw === undefined ? 0.75 : yaw, 0.28, d];
  const VIEWS = {
    beach: HEADV(0.19, 0.62), umbrella: HEADV(0.22, 0.85), alarm: HEADV(0.22, 0.55, 0.45), tophat: HEADV(0.21, 0.6), tallhat: [0, 0.55, 0.2, 0.9, 0.18, 2.0],
    crown: HEADV(0.19, 0.5), hghat: HEADV(0.21, 0.55), grass: HEADV(0.19, 0.55), tallgrass: HEADV(0.23, 0.7), wig: HEADV(0.16, 0.55, 0.9),
    dj: [0, 0.17, -0.02, Math.PI + 0.35, 0.55, 1.05], suit: [0, 0.16, 0.0, Math.PI + 0.5, 0.42, 1.15], hgarmor: [0, 0.17, 0.0, Math.PI + 0.45, 0.5, 1.15],
    shotgun: [0, 0.17, -0.02, Math.PI + 0.12, 0.62, 0.95], custom: [0, 0.17, -0.02, Math.PI + 0.12, 0.6, 0.95],
    sandals: [0, 0.06, 0.05, 0.9, 0.3, 0.75], green: [0, 0.2, 0, 1.0, 0.3, 1.6], magma: [0, 0.2, 0, 1.0, 0.3, 1.6], idaura: [0, 0.2, 0, 0.8, 0.62, 3.6],
  };
  const FRONT = { suit: [0, 0.13, 0.22, 0.25, 0.08, 0.6], hgarmor: [0, 0.18, 0.1, 1.2, 0.35, 0.9], dj: [0, 0.18, 0.05, 1.3, 0.3, 1.0] };

  // ============================================================== studio
  if (run("studio") || run("phone")) {
    for (const vp of run("studio") ? [null, { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 1 }] : [{ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 1 }]) {
      if (vp && !run("phone") && ONLY) continue;
      const { bctx, page } = await device(vp ? "phone" : "studio", vp);
      log("studio " + W + "x" + H);
      const ok = await page.evaluate(STUDIO).catch((e) => { errors.push("studio: " + e.message); return false; });
      check(ok, "studio up (" + W + "x" + H + ")");
      const items = await page.evaluate(() => window.__cosStudio.D.ITEMS.map((x) => [x.id, x.slot]));
      const list = vp ? items.filter((x) => ["tallhat", "crown", "shotgun", "custom", "idaura", "wig"].includes(x[0])) : items;
      for (const [id, slot] of list) {
        const r = await page.evaluate((id, slot, view) => {
          const S = window.__cosStudio, L = S.D.blankLook();
          L[slot] = id; L.name = "Pippa99";
          if (id === "custom") { L.tx = "I LOVE PANCAKES"; L.txc = 2; }
          S.h.set(L);
          S.view(view[0], view[1], view[2], view[3], view[4], view[5]);
          S.step(40, 1 / 60);
          return { calls: S.renderer.info.render.calls, tris: S.renderer.info.render.triangles, stats: S.h.stats };
        }, id, slot, VIEWS[id]);
        log("  " + id + ": calls " + r.calls + " tris " + r.tris + " | item " + JSON.stringify(r.stats));
        await shot(page, id);
        if (!vp && FRONT[id]) {
          await page.evaluate((v) => { const S = window.__cosStudio; S.view(v[0], v[1], v[2], v[3], v[4], v[5]); S.step(4, 1 / 60); }, FRONT[id]);
          await shot(page, id + "-front");
        }
      }
      // a shotgun shirt with a long name, a custom shirt with a long text and a dark colour
      if (!vp) {
        await page.evaluate((v) => { const S = window.__cosStudio, L = S.D.blankLook(); L.shirt = "shotgun"; L.name = "WWWWWWWWWWWWWWWW"; S.h.set(L); S.view(v[0], v[1], v[2], v[3], v[4], v[5]); S.step(10, 1 / 60); }, VIEWS.shotgun);
        await shot(page, "shotgun-longname");
        await page.evaluate((v) => { const S = window.__cosStudio, L = S.D.blankLook(); L.shirt = "custom"; L.tx = "this text is exactly forty chars long!!!"; L.txc = 5; S.h.set(L); S.view(v[0], v[1], v[2], v[3], v[4], v[5]); S.step(30, 1 / 60); }, VIEWS.custom);
        await shot(page, "custom-long");
        // the camera a player really has: behind and above, ~3 m
        await page.evaluate(() => { const S = window.__cosStudio, L = S.D.blankLook(); L.shirt = "shotgun"; L.name = "Pippa99"; L.hat = "tophat"; S.h.set(L); S.view(0, 0.3, 0, Math.PI, 0.38, 2.6); S.step(10, 1 / 60); });
        await shot(page, "shotgun-gamecam");
      }
      // full outfits
      const outfits = [["full1", { hat: "tallhat", hair: "tallgrass", shirt: "hgarmor", skin: "magma", feet: "sandals", aura: "idaura", held: "" }],
        ["full2", { hat: "crown", hair: "", shirt: "suit", skin: "green", feet: "sandals", aura: "", held: "wig" }],
        ["full3", { hat: "beach", hair: "grass", shirt: "dj", skin: "", feet: "", aura: "", held: "" }]];
      for (const [nm, o] of outfits) {
        const r = await page.evaluate((o) => {
          const S = window.__cosStudio, L = Object.assign(S.D.blankLook(), o, { name: "Pippa99" });
          S.h.set(L); S.view(0, 0.3, 0.05, 0.95, 0.35, o.aura ? 3.0 : 2.0); S.step(40, 1 / 60);
          return { calls: S.renderer.info.render.calls, tris: S.renderer.info.render.triangles, stats: S.h.stats };
        }, o);
        log("  " + nm + ": " + JSON.stringify(r));
        check(r.stats.calls <= 5 && r.stats.tris <= 2600, nm + ": the outfit costs " + r.stats.calls + " calls / " + r.stats.tris + " tris (<= 5 / 2,600)");
        await shot(page, nm);
      }
      if (!vp) {
        // skins switch without a new program; the shirt canvas is not redrawn per frame
        const pr = await page.evaluate(() => {
          const S = window.__cosStudio, L = S.D.blankLook();
          L.skin = "green"; L.shirt = "custom"; L.tx = "HI"; S.h.set(L); S.step(5, 1 / 60);
          const p0 = S.renderer.info.programs.length;
          const seq = ["magma", "", "green", "magma", "green", ""];
          for (const k of seq) { L.skin = k; S.h.set(L); S.step(3, 1 / 60); }
          const p1 = S.renderer.info.programs.length;
          const tex = S.h._tex, v0 = tex.version;
          S.step(60, 1 / 60);
          return { p0, p1, v0, v1: tex.version };
        });
        check(pr.p0 === pr.p1, "skins switch with no new shader program (" + pr.p0 + " -> " + pr.p1 + ")");
        check(pr.v0 === pr.v1, "no per-frame canvas redraw (texture version " + pr.v0 + " -> " + pr.v1 + " over 60 frames)");
        // wig thrown: hair shows; alarm ring; the free wig prop renders
        await page.evaluate(() => { const S = window.__cosStudio, L = S.D.blankLook(); L.held = "wig"; L.hair = "tallgrass"; L.hat = "alarm"; S.h.set(L); S.h.wigOff(true); S.h.ring();
          const w = S.cos.wigProp(); w.group.position.set(0.55, 0.45, 0.25); w.group.rotation.set(0.4, 0.8, 0); S.scene.add(w.group);
          S.view(0.15, 0.25, 0.25, 0.8, 0.25, 1.2); S.step(20, 1 / 60); });
        await shot(page, "wig-thrown");
      }
      const errs = await page.evaluate(() => window.__cosStudio.errors);
      check(errs.length === 0, "studio: no errors");
      await bctx.close();
    }
  }

  // ============================================================== in the game
  if (run("level") || run("phone")) {
    for (const vp of run("level") ? [null].concat(run("phone") ? [{ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 1 }] : []) : [{ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 1 }]) {
      const { bctx, page } = await device(vp ? "lvlphone" : "level", vp);
      const sfx = vp ? "-phone" : "";
      // the cosmetics dressed on the REAL player platypus, driven by a rAF loop (main.js does this after Phase 2)
      await page.evaluate(async () => {
        const P = window.__platy;
        const { createCosmetics } = await import("/platypus/src/cosmetics.js");
        const D = await import("/platypus/src/cosmetics-data.js");
        const cos = createCosmetics(P.ctx.THREE || (await import("/platypus/vendor/three.module.js")), { fx: P.fx });
        const h = cos.dress(P.platypus, D.blankLook(), {});
        let last = performance.now(), t = 0;
        const loop = (now) => { const dt = Math.min(0.1, (now - last) / 1000); last = now; t += dt;
          const pl = P.player; h.update(dt, { time: t, moving: pl.speed > 0.1, speed: pl.speed, inWater: pl.inWater, hidden: P.cinema.playing });
          requestAnimationFrame(loop); };
        requestAnimationFrame(loop);
        window.__cosGame = { cos, h, D };
      });
      const dressGame = (o) => page.evaluate((o) => { const G = window.__cosGame; G.h.set(Object.assign(G.D.blankLook(), o, { name: "Pippa99" })); return G.h.stats; }, o);
      const levels = [["l1", () => page.evaluate(() => window.__platy.startLevel(1)), (s) => s.mode === "level" && s.levelN === 1],
        ["l14", () => page.evaluate(() => { window.__platy.unlock(14); window.__platy.startLevel(14); }), (s) => s.mode === "level" && s.levelN === 14],
        ["m1", () => page.evaluate(() => { window.__platy.mg.unlockAll(); window.__platy.startMinigame(1); }), (s) => s.mode === "level" && s.levelN === 101]];
      for (const [nm, start, isOn] of (vp ? levels.slice(0, 1) : levels)) {
        await start();
        const up = await waitFor(page, (src) => { const s = window.__platy.state(); return (new Function("s", "return " + src))(s) && s.running !== false; }, 90000, nm + " running", "(" + isOn.toString() + ")(s)");
        check(!!up, nm + ": running");
        // let the intro play out, then skip any cinema with Enter held
        await sleep(2500);
        for (let k = 0; k < 6; k++) {
          const s = await page.evaluate(() => window.__platy.state());
          if (!s.cinema.playing) break;
          await page.keyboard.down("Enter"); await sleep(1600); await page.keyboard.up("Enter"); await sleep(600);
        }
        const bare = await page.evaluate(async () => { await new Promise((r) => setTimeout(r, 400)); const s = window.__platy.state(); return s.render; });
        const st1 = await dressGame({ hat: "tallhat", hair: "tallgrass", shirt: "shotgun", skin: "magma", feet: "sandals", aura: "idaura", held: "" });
        await page.evaluate(() => { const P = window.__platy; P.look(P.player.yaw + Math.PI * 0.82, 0.35, 3.2); });
        await sleep(1200);
        const r1 = await page.evaluate(() => ({ s: window.__platy.state().render, v: window.__platy.mg.visible() }));
        log("  " + nm + ": bare " + JSON.stringify(bare) + " dressed " + JSON.stringify(r1.s) + " outfit " + JSON.stringify(st1) + " luma " + r1.v.glMean.toFixed(3));
        check(r1.v.glMean > 0.06 && r1.v.glStd > 0.02, nm + ": not black");
        check(r1.s.calls < 150 && r1.s.triangles < 250000, nm + ": budget " + r1.s.calls + " calls / " + r1.s.triangles + " tris");
        check(st1.calls <= 7 && st1.tris <= 2600, nm + ": the outfit adds " + st1.calls + " calls / " + st1.tris + " tris (<= 7 / 2.6k)");
        await shot(page, nm + sfx);
        await dressGame({ hat: "crown", shirt: "dj", skin: "green", held: "wig" });
        await page.evaluate(() => { const P = window.__platy; P.look(P.player.yaw + 0.6, 0.25, 2.2); });
        await sleep(1400);
        await shot(page, nm + "-b" + sfx);
        await dressGame({});
        await page.evaluate(() => window.__platy.quit());
        await waitFor(page, () => window.__platy.state().mode === "menu", 30000, "menu");
        await sleep(800);
      }
      await bctx.close();
    }
  }

  clearTimeout(wd);
  await browser.close();
  srv.close();
  for (const e of errors) log("  ERROR " + e);
  check(errors.length === 0, "no page / console / shader errors (" + errors.length + ")");
  console.log(fails.length ? "\nFAILED " + fails.length + ":\n  " + fails.join("\n  ") : "\nALL OK");
  process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
