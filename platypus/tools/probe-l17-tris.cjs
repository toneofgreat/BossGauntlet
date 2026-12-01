// probe: per-object triangle breakdown of level 17 scenes (frustum-culled by the camera, roughly as renderer.info sees it)
const http = require("http"), fs = require("fs"), path = require("path");
const puppeteer = require(path.join(__dirname, "..", "..", "node_modules", "puppeteer"));
const REPO = path.join(__dirname, "..", "..");
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".json": "application/json" };
const HOOKS = (process.argv[2] || "fight3").split(",");
(async () => {
  const srv = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split("?")[0]); if (p.endsWith("/")) p += "index.html"; fs.readFile(path.join(REPO, p), (e, b) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { "Content-Type": MIME[path.extname(p)] || "application/octet-stream" }); res.end(b); }); });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const browser = await puppeteer.launch({ headless: true, args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--mute-audio"], defaultViewport: { width: 1280, height: 720 } });
  const page = await browser.newPage();
  await page.setRequestInterception(true);
  page.on("request", (r) => (r.url().startsWith("https://relay") ? r.abort() : r.continue()));
  page.on("pageerror", (e) => console.log("pageerror", e.message));
  await page.goto("http://127.0.0.1:" + srv.address().port + "/platypus/index.html");
  await page.waitForFunction(() => window.__platy && !document.getElementById("levelBtn").disabled, { timeout: 60000 });
  await page.evaluate(() => { window.__platy.unlockAll(); window.__platy.startLevel(17); });
  await page.waitForFunction(() => window.__platy.state().step && window.__platy.state().step !== "boot", { timeout: 60000 });
  await new Promise((r) => setTimeout(r, 1500));
  for (const h of HOOKS) {
    await page.evaluate((h) => window.__platy.level().skipTo(h), h);
    await new Promise((r) => setTimeout(r, +(process.argv[3] || 6000)));
    if (process.env.GATE) { await page.evaluate(() => { const L = window.__platy.ctx.debug.level17, g = L.jungle.P.campGate; window.__platy.tp(g.x, g.z); }); await new Promise((r) => setTimeout(r, 4000)); }
    if (process.env.YAW) await page.evaluate((y) => { window.__platy.cam.yaw = +y; window.__platy.cam.manualT = 30; }, process.env.YAW), await new Promise((r) => setTimeout(r, 1500));
    const out = await page.evaluate((SH) => { globalThis.__SH = SH;
      const d = window.__platy, THREE = d.ctx.THREE, cam = d.camera;
      const fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
      const by = {}; let tot = 0;
      d.scene.traverseVisible((o) => {
        if (!o.isMesh && !o.isInstancedMesh) return;
        if (globalThis.__SH && !o.castShadow) return;
        if (!globalThis.__SH && o.frustumCulled && !o.isSkinnedMesh) { if (o.geometry.boundingSphere === null) o.geometry.computeBoundingSphere(); const s = o.geometry.boundingSphere.clone().applyMatrix4(o.matrixWorld); if (!fr.intersectsSphere(s)) return; }
        const g = o.geometry; let n = g.index ? g.index.count : g.attributes.position.count; if (g.drawRange && g.drawRange.count !== Infinity) n = Math.min(n, g.drawRange.count);
        let t = n / 3 * (o.isInstancedMesh ? o.count : 1);
        let top = o, chain = []; while (top.parent && top.parent !== d.scene) { chain.push(top.name || top.type); top = top.parent; }
        const k = (top.name || top.type) + " > " + (o.name || o.type) + (o.isSkinnedMesh ? " (skinned)" : "") + (o.isInstancedMesh ? " x" + o.count : "");
        by[k] = (by[k] || 0) + t; tot += t;
      });
      const arr = Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 30).map(([k, v]) => Math.round(v) + "  " + k);
      return { step: d.state().step, info: d.renderer.info.render, tot: Math.round(tot), arr };
    }, !!process.env.SH);
    console.log("== " + h + " step " + out.step + " calls " + out.info.calls + " tris " + out.info.triangles + " (sum " + out.tot + ", shadow passes add more)");
    for (const l of out.arr) console.log("  " + l);
  }
  await browser.close(); srv.close();
})();
