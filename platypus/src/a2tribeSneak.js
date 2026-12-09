// a2tribeSneak.js - AREA 2 · LEVEL 2 "THE TRIBE": the night sneak through the Stone tribe's camp.
// Five guards (grey Stone-tribe platypuses with red stripes, lanterns on poles): they walk routes, stop and look about,
// and see along a lantern cone drawn on the ground. Huts block the view; reed beds and bushes hide you, and so does the
// water when you dive. Being seen fills a meter (fast up close, slow at the edge of the light); full = caught.
// A pebble (the Pebble button) lands with a clack: guards nearby walk over to look and forget about their route.
// Draw calls: cones 1, lantern rigs 1, glows 1, icons 1, pebble 1 (the guards are slots in the camp crowd).
// Nothing allocates per frame.
import { clamp, TAU, angDiff, createMerger, mat4 } from "./kit3.js";

export const GUARD0 = 18;

export function createTribeSneak(ctx, world, crowd) {
  const THREE = ctx.THREE;
  const P = world.P, player = ctx.player;
  const group = new THREE.Group(); group.name = "a2tribeSneak";
  const gy = (x, z) => world.heightAt(x, z);

  // ------------------------------------------------------------------------------------ the guards
  const rz = P.riverZ;
  const DEFS = [
    // the bank path between the reeds and the fence
    { name: "bank", route: [[-19, 10.6, 2.2, 1.0], [-6.5, 10.8, 1.5, -2.2], [4, 10.8, 0.5, 0], [21, 11.2, 2.4, -1.4]], speed: 1.15, range: 6.5, half: 0.62 },
    // the west lane inside the fence
    { name: "lane", route: [[-17, 28.2, 2.0, 1.4], [5, 28.2, 2.0, -1.6]], speed: 1.0, range: 6.2, half: 0.62 },
    // round the totem
    { name: "totem", circle: { x: P.S.x, z: P.S.z, r: 5.2 }, speed: 0.75, range: 6.2, half: 0.6 },
    // the east side, by the gap
    { name: "east", route: [[17.5, 17.5, 2.5, Math.PI], [12.5, 24.5, 2.5, 0.6]], speed: 0.9, range: 6.0, half: 0.6 },
    // the jetty: stands still, sweeps his lantern over the water
    { name: "jetty", post: { x: P.JETTY.x, z: P.JETTY.z1 + 0.35, yaw: Math.PI, sweep: 1.0, rate: 0.42 }, speed: 0, range: 9.5, half: 0.42 },
  ];
  const NG = DEFS.length;
  const G = DEFS.map((d, i) => ({
    i, d, name: d.name, x: 0, y: 0, z: 0, yaw: 0, ri: 0, dir: 1, wait: 0, mode: "patrol", sus: 0, look: 0, ang: 0,
    tx: 0, tz: 0, invT: 0, seen: false, anim: "", range: d.range, half: d.half, hidden: false,
  }));
  function place(g, t) {
    const d = g.d;
    g.mode = "patrol"; g.sus = 0; g.wait = 0; g.invT = 0; g.seen = false; g.anim = "";
    if (d.post) { g.x = d.post.x; g.z = d.post.z; g.yaw = d.post.yaw; g.ang = t || 0; }
    else if (d.circle) { g.ang = (t || 0) * TAU; g.x = d.circle.x + Math.sin(g.ang) * d.circle.r; g.z = d.circle.z + Math.cos(g.ang) * d.circle.r; g.yaw = g.ang + Math.PI / 2; }
    else { const n = d.route.length, k = Math.floor((t || 0) * n) % n; g.ri = k; g.dir = 1; g.x = d.route[k][0]; g.z = d.route[k][1]; g.yaw = d.route[k][3]; g.wait = d.route[k][2] * 0.5; }
    g.y = gy(g.x, g.z);
  }
  // starting phases (0..1 along each route): chosen so the first look at the camp is readable
  const START = [0.0, 0.5, 0.25, 0.0, 0.0];
  function resetGuards() { for (let i = 0; i < NG; i++) place(G[i], START[i]); }

  // ------------------------------------------------------------------------------------ visuals
  const CH = 0.62;
  const coneGeo = (() => {
    const SEG = 14, RINGS = [0.05, 0.5, 0.85, 1.0], BR = [0.85, 0.55, 0.35, 0.0];
    const pos = [], col = [], idx = [];
    for (let r = 0; r < RINGS.length; r++) for (let s = 0; s <= SEG; s++) {
      const a = -CH + (s / SEG) * CH * 2, edge = 1 - 0.6 * Math.pow(Math.abs((s / SEG) * 2 - 1), 3);
      pos.push(Math.sin(a) * RINGS[r], 0, Math.cos(a) * RINGS[r]); const b = BR[r] * edge; col.push(b, b, b);
    }
    for (let r = 0; r < RINGS.length - 1; r++) for (let s = 0; s < SEG; s++) { const a = r * (SEG + 1) + s, b = a + 1, c = a + SEG + 1, e = c + 1; idx.push(a, c, b, b, c, e); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
    return g;
  })();
  const coneMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const cones = new THREE.InstancedMesh(coneGeo, coneMat, NG);
  cones.name = "a2tCones"; cones.frustumCulled = false; cones.renderOrder = 3; cones.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const cCol = new THREE.Color();
  for (let i = 0; i < NG; i++) cones.setColorAt(i, cCol.setHex(0xffd890));
  group.add(cones);
  const rigGeo = (() => {
    const mg = createMerger(THREE, []);
    mg.add(new THREE.CylinderGeometry(0.018, 0.022, 1.05, 5), mat4(THREE, 0, 0.62, -0.1, -0.25, 0, 0), 0x5a4330);
    mg.add(new THREE.CylinderGeometry(0.012, 0.012, 0.3, 4), mat4(THREE, 0, 1.12, 0.05, 0, 0, Math.PI / 2 + 0.0), 0x5a4330);
    mg.add(new THREE.CylinderGeometry(0.06, 0.07, 0.12, 6), mat4(THREE, 0, 0.98, 0.22), 0x2a2420);
    mg.add(new THREE.CylinderGeometry(0.05, 0.05, 0.1, 6), mat4(THREE, 0, 0.9, 0.22), 0xffc46a);
    mg.add(new THREE.BoxGeometry(0.34, 0.06, 0.05), mat4(THREE, 0, 0.17, 0.0), 0xb3261e);
    return mg.build();
  })();
  const rigMat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x000000 });
  const rigs = new THREE.InstancedMesh(rigGeo, rigMat, NG);
  rigs.name = "a2tLanternRigs"; rigs.frustumCulled = false; rigs.instanceMatrix.setUsage(THREE.DynamicDrawUsage); rigs.castShadow = true;
  group.add(rigs);
  // camera-facing quads: lantern glows (additive) and "?" / "!" icons
  function billboards(n, tex, additive, name) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const iP = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4), iC = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    iP.setUsage(THREE.DynamicDrawUsage); iC.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("iP", iP); g.setAttribute("iC", iC); g.instanceCount = n;
    const m = new THREE.ShaderMaterial({
      uniforms: { uTex: { value: tex } }, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, fog: false, depthTest: !!additive,
      vertexShader: `attribute vec4 iP; attribute vec4 iC; varying vec2 vUv; varying vec4 vC;
        void main(){ vec4 mv = viewMatrix * vec4(iP.xyz, 1.0); mv.xy += position.xy * iP.w; gl_Position = projectionMatrix * mv;
          vUv = position.xy + 0.5; vC = iC; if (iP.w <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`,
      fragmentShader: tex
        ? `uniform sampler2D uTex; varying vec2 vUv; varying vec4 vC; void main(){ vec4 t = texture2D(uTex, vec2(vUv.x * 0.5 + vC.r * 0.5, vUv.y)); if (t.a < 0.05) discard; gl_FragColor = vec4(t.rgb, t.a * vC.a); }`
        : `varying vec2 vUv; varying vec4 vC; void main(){ float r = length(vUv - 0.5) * 2.0; float a = pow(max(0.0, 1.0 - r), 2.2) * vC.a; if (a < 0.004) discard; gl_FragColor = vec4(vC.rgb * a, a); }`,
    });
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.name = name; mesh.renderOrder = 6;
    return { mesh, iP, iC };
  }
  const iconTex = (() => {
    if (typeof document === "undefined") return null;
    const cv = document.createElement("canvas"); cv.width = 256; cv.height = 128;
    const g = cv.getContext("2d");
    const draw = (cx, ch, fill) => { g.font = "900 104px Arial Black, Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.lineWidth = 14; g.strokeStyle = "rgba(20,14,10,0.95)"; g.strokeText(ch, cx, 70); g.fillStyle = fill; g.fillText(ch, cx, 70); };
    draw(64, "?", "#ffd84a"); draw(192, "!", "#ff4030");
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const glows = billboards(NG + 1, null, true, "a2tGlows");
  const icons = billboards(NG, iconTex, false, "a2tIcons");
  group.add(glows.mesh, icons.mesh);
  // the pebble
  const pebble = new THREE.Mesh(new THREE.DodecahedronGeometry(0.07, 0), new THREE.MeshLambertMaterial({ color: 0x9a968e }));
  pebble.name = "a2tPebble"; pebble.visible = false; pebble.castShadow = true;
  group.add(pebble);
  const peb = { on: false, t: 0, dur: 0.7, apex: 1.5, fx: 0, fy: 0, fz: 0, tx: 0, ty: 0, tz: 0 };

  // ------------------------------------------------------------------------------------ state
  let night = false, active = false, ease = 1, sus = 0, caught = false, caughtBy = -1, clock = 0;
  const sneak = {
    group, guards: G, onCaught: null, onNoise: null,
    get sus() { return sus; },
    get caught() { return caught; },
    get caughtBy() { return caughtBy; },
    get active() { return active; },
    set ease(v) { ease = clamp(v, 0.4, 1); },
    get ease() { return ease; },
    hidden: false,
  };
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);

  function setAnim(g, a) { if (g.anim !== a) { g.anim = a; crowd.anim(GUARD0 + g.i, a); } }
  function blocked(ax, az, bx, bz) {
    const H = P.STONE_HUTS, dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
    for (let i = 0; i < H.length; i++) {
      const h = H[i];
      let t = ((h.x - ax) * dx + (h.z - az) * dz) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const qx = ax + dx * t - h.x, qz = az + dz * t - h.z;
      if (qx * qx + qz * qz < h.r * h.r * 0.9) return true;
    }
    return false;
  }
  // walk toward (tx, tz); returns true on arrival
  function walk(g, tx, tz, sp, dt) {
    const dx = tx - g.x, dz = tz - g.z, d = Math.hypot(dx, dz);
    if (d < 0.08) { setAnim(g, "idle"); return true; }
    g.yaw += clamp(angDiff(Math.atan2(dx, dz), g.yaw), -3 * dt, 3 * dt);
    const st = Math.min(d, sp * dt * Math.max(0.2, Math.cos(angDiff(Math.atan2(dx, dz), g.yaw))));
    g.x += Math.sin(g.yaw) * st; g.z += Math.cos(g.yaw) * st;
    setAnim(g, "walk");
    return false;
  }
  function turnTo(g, yaw, rate, dt) { g.yaw += clamp(angDiff(yaw, g.yaw), -rate * dt, rate * dt); }
  function patrol(g, dt) {
    const d = g.d;
    if (d.post) { g.ang += dt * d.post.rate; turnTo(g, d.post.yaw + Math.sin(g.ang) * d.post.sweep, 2, dt); setAnim(g, "idle"); return; }
    if (d.circle) {
      g.ang += (dt * d.speed) / d.circle.r;
      const tx = d.circle.x + Math.sin(g.ang) * d.circle.r, tz = d.circle.z + Math.cos(g.ang) * d.circle.r;
      walk(g, tx, tz, d.speed * 1.6, dt); return;
    }
    const pt = d.route[g.ri];
    if (g.wait > 0) {
      g.wait -= dt; setAnim(g, "idle");
      // look one way, then the other
      turnTo(g, pt[3] + Math.sin(g.wait * 1.8) * 0.7, 2.2, dt);
      if (g.wait <= 0) { let n = g.ri + g.dir; if (n >= d.route.length || n < 0) { g.dir = -g.dir; n = g.ri + g.dir; } g.ri = n; }
      return;
    }
    if (walk(g, pt[0], pt[1], d.speed, dt)) g.wait = pt[2];
  }
  function noise(x, z) {
    for (const g of G) {
      if (g.mode === "alert") continue;
      const d = Math.hypot(g.x - x, g.z - z);
      if (d > 11) continue;
      if (g.d.post) { g.mode = "look"; g.look = 3; g.tx = x; g.tz = z; continue; }
      g.mode = "investigate"; g.tx = x; g.tz = z; g.invT = 0;
    }
    if (sneak.onNoise) sneak.onNoise(x, z);
  }
  function resumeAt(g) {
    // back to the nearest route point
    const d = g.d;
    if (d.circle) { g.ang = Math.atan2(g.x - d.circle.x, g.z - d.circle.z); g.mode = "return"; g.tx = d.circle.x + Math.sin(g.ang) * d.circle.r; g.tz = d.circle.z + Math.cos(g.ang) * d.circle.r; return; }
    if (d.post) { g.mode = "return"; g.tx = d.post.x; g.tz = d.post.z; return; }
    let best = 0, bd = 1e9;
    d.route.forEach((p, i) => { const q = Math.hypot(p[0] - g.x, p[1] - g.z); if (q < bd) { bd = q; best = i; } });
    g.ri = best; g.mode = "return"; g.tx = d.route[best][0]; g.tz = d.route[best][1];
  }

  function update(dt) {
    clock += dt;
    let worst = 0;
    const px = player.x, pz = player.z;
    const hideZone = world.inHide(px, pz);
    const hid = !!hideZone || player.diving || player.hidden;
    sneak.hidden = hid;
    for (const g of G) {
      // ---- behaviour
      if (g.mode === "patrol") patrol(g, dt);
      else if (g.mode === "investigate") {
        if (Math.hypot(g.tx - g.x, g.tz - g.z) > 1.3) walk(g, g.tx, g.tz, g.d.speed * 1.35, dt);
        else { setAnim(g, "idle"); g.invT += dt; turnTo(g, Math.atan2(g.tx - g.x, g.tz - g.z) + Math.sin(g.invT * 2.2) * 1.2, 2.5, dt); if (g.invT > 4.5) resumeAt(g); }
      } else if (g.mode === "return") { if (walk(g, g.tx, g.tz, g.d.speed, dt)) g.mode = "patrol"; }
      else if (g.mode === "look") {
        setAnim(g, "idle"); g.look -= dt;
        turnTo(g, Math.atan2(g.tx - g.x, g.tz - g.z), 3, dt);
        if (g.look <= 0) { if (g.d.post) g.mode = "patrol"; else resumeAt(g); }
      } else if (g.mode === "alert") { setAnim(g, "attack"); turnTo(g, Math.atan2(px - g.x, pz - g.z), 6, dt); }
      g.y = gy(g.x, g.z);
      // ---- senses
      g.seen = false;
      if (night && active && !caught && player.enabled) {
        const dx = px - g.x, dz = pz - g.z, d = Math.hypot(dx, dz);
        const reach = g.range + (g.mode === "look" || g.sus > 0.3 ? 1 : 0);
        if (!hid && d < reach && Math.abs(angDiff(Math.atan2(dx, dz), g.yaw)) < g.half + 0.25 / Math.max(d, 0.5) && !blocked(g.x, g.z, px, pz)) g.seen = true;
        if (!hid && d < 1.1) g.seen = true;      // bumped into him
        if (g.seen) {
          g.sus += dt * (0.5 + 1.7 * (1 - d / reach)) * ease;
          if (g.sus > 0.3 && g.mode !== "alert" && !g.d.post) { g.mode = "look"; g.look = 2.2; }
          if (g.mode === "look" || g.d.post) { g.tx = px; g.tz = pz; if (g.d.post) { g.mode = "look"; g.look = 2.2; } }
        } else g.sus = Math.max(0, g.sus - dt * 0.55);
        if (g.sus >= 1 && !caught) {
          caught = true; caughtBy = g.i; g.mode = "alert"; g.sus = 1;
          if (sneak.onCaught) sneak.onCaught(g);
        }
      }
      if (g.sus > worst) worst = g.sus;
    }
    sus = worst;
    // ---- write the visuals
    const showC = night;
    for (const g of G) {
      crowd.set(GUARD0 + g.i, g.x, g.y, g.z, g.yaw, 1.08, 0x7d7f84);
      _m.compose(_p.set(g.x, g.y, g.z), _q.setFromAxisAngle(Y, g.yaw), _s.set(1, 1, 1)); rigs.setMatrixAt(g.i, _m);
      const over = world.waterAt(g.x + Math.sin(g.yaw) * 2, g.z + Math.cos(g.yaw) * 2) > -1e6 && g.d.post;
      const cy = (over ? P.WY : g.y) + 0.12, rs = g.range + (g.mode === "look" || g.sus > 0.3 ? 1 : 0), hs = Math.tan(g.half) / Math.tan(CH);
      if (showC) { _m.compose(_p.set(g.x, cy, g.z), _q.setFromAxisAngle(Y, g.yaw), _s.set(rs * hs, 1, rs)); cones.setMatrixAt(g.i, _m); }
      else cones.setMatrixAt(g.i, _m.makeScale(0, 0, 0));
      cCol.setHex(g.mode === "alert" ? 0xff3020 : g.sus > 0.05 ? 0xffa040 : 0xfff0b0);
      if (g.sus > 0.05 && g.mode !== "alert") cCol.lerp(_c2.setHex(0xff3020), g.sus * 0.7);
      cones.setColorAt(g.i, cCol);
      // lantern glow at the lantern (local (0, 0.95, 0.22))
      const lx = g.x + Math.sin(g.yaw) * 0.22, lz = g.z + Math.cos(g.yaw) * 0.22;
      glows.iP.setXYZW(g.i, lx, g.y + 0.95, lz, night ? 1.3 + 0.08 * Math.sin(clock * 9 + g.i) : 0);
      glows.iC.setXYZW(g.i, 1.0, 0.72, 0.32, 0.9);
      // icon
      const ic = g.mode === "alert" ? 1 : (g.sus > 0.2 || g.mode === "investigate" || (g.mode === "look" && !g.d.post)) ? 0 : -1;
      icons.iP.setXYZW(g.i, g.x, g.y + 1.55 + 0.05 * Math.sin(clock * 6), g.z, night && ic >= 0 ? 0.55 : 0);
      icons.iC.setXYZW(g.i, ic === 1 ? 1 : 0, 0, 0, 1);
    }
    // the pebble in flight
    if (peb.on) {
      peb.t += dt;
      const k = Math.min(1, peb.t / peb.dur);
      pebble.position.set(peb.fx + (peb.tx - peb.fx) * k, peb.fy + (peb.ty - peb.fy) * k + peb.apex * 4 * k * (1 - k), peb.fz + (peb.tz - peb.fz) * k);
      pebble.rotation.x += dt * 12;
      if (k >= 1) {
        peb.on = false; pebble.visible = false;
        const a = ctx.audio, f = ctx.fx;
        const wet = world.waterAt(peb.tx, peb.tz) > gy(peb.tx, peb.tz);
        if (wet) { if (a && a.splashSmall) a.splashSmall(); if (f && f.splash) f.splash(peb.tx, P.WY, peb.tz, 0.25); }
        else if (f && f.dust) f.dust(peb.tx, peb.ty + 0.03, peb.tz, 0.35);
        noise(peb.tx, peb.tz);
      }
    }
    rigMat.emissive.setHex(night ? 0x2a1a08 : 0);
    cones.visible = showC; glows.mesh.visible = night; icons.mesh.visible = night;
    rigs.instanceMatrix.needsUpdate = true; cones.instanceMatrix.needsUpdate = true; if (cones.instanceColor) cones.instanceColor.needsUpdate = true;
    glows.iP.needsUpdate = true; glows.iC.needsUpdate = true; icons.iP.needsUpdate = true; icons.iC.needsUpdate = true;
  }
  const _c2 = new THREE.Color();

  Object.assign(sneak, {
    // night = lanterns lit, cones on, senses on; active = the guards can catch you
    setNight(on) { night = !!on; },
    start() { active = true; caught = false; caughtBy = -1; },
    stop() { active = false; },
    // back to the starting phases (a checkpoint restart). phases: optional per-guard 0..1 overrides
    reset(phases) {
      caught = false; caughtBy = -1; sus = 0; peb.on = false; pebble.visible = false;
      for (let i = 0; i < NG; i++) place(G[i], phases && phases[i] !== undefined ? phases[i] : START[i]);
      for (let i = 0; i < NG; i++) { crowd.set(GUARD0 + i, G[i].x, G[i].y, G[i].z, G[i].yaw, 1.08, 0x7d7f84); crowd.paint(GUARD0 + i, 0xb3261e); crowd.fade(GUARD0 + i, 1); G[i].anim = ""; setAnim(G[i], "idle"); }
    },
    show(on) {
      group.visible = !!on;
      for (let i = 0; i < NG; i++) { if (on) { crowd.paint(GUARD0 + i, 0xb3261e); crowd.fade(GUARD0 + i, 1); crowd.set(GUARD0 + i, G[i].x, G[i].y, G[i].z, G[i].yaw, 1.08, 0x7d7f84); } else crowd.hide(GUARD0 + i); }
    },
    // the jetty glow (a lantern post the level lights) and others: slot NG
    throwPebble(from, to, flight, apex) {
      peb.on = true; peb.t = 0; peb.dur = Math.max(0.3, flight || 0.7); peb.apex = apex || 1.5;
      peb.fx = from.x; peb.fy = from.y; peb.fz = from.z; peb.tx = to.x; peb.ty = gy(to.x, to.z); peb.tz = to.z;
      pebble.position.set(from.x, from.y, from.z); pebble.visible = true;
    },
    noise,
    // a guard the player stands near (for hints) / the nearest guard's distance
    nearest(x, z) { let b = null, bd = 1e9; for (const g of G) { const d = Math.hypot(g.x - x, g.z - z); if (d < bd) { bd = d; b = g; } } return b; },
    update,
    targets: G,
  });
  // glow slot NG: unused (kept hidden)
  glows.iP.setXYZW(NG, 0, -100, 0, 0);
  resetGuards();
  sneak.reset();
  sneak.show(false);
  return sneak;
}
