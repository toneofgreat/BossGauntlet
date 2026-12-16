// src/games/speed/scripts/bosses.js — Speed Simulator's two bosses (owner request
// 2026-12-15). The numbers are config.js's (BOSSES, titanPace, colossusPhase); the places
// are layout.js's (TITAN, COLOSSUS). This module owns the encounters themselves: the boss
// models, the race / the fight, the projectiles, and the boss bar on screen. Rewards are
// game.js's (api.onWin), because they touch the save, the economy and the avatar.
//
// Both bosses are HAZARDS like the Keepers (ARCHITECTURE §9): models in the world, never
// players, never in a roster, never on the wire. Each player fights their own copy.
//
// The models are THREE groups (ctx.engine.THREE) through parts.addCustom, so they can
// animate — legs that run, rings that spin, armour that breaks off — which anchored parts
// cannot. Everything is built once at init and pooled; nothing allocates per tick, and
// all timing is sim dt (no timers).

import { bossByKey, titanPace, colossusPhase, BOSS_REMATCH_S } from "./config.js";
import { FLOOR_TOP, TITAN, COLOSSUS, titanFinishX } from "./layout.js";

const T_BOSS = bossByKey("titan");
const C_BOSS = bossByKey("colossus");
const ORB_POOL = 8;
const WAVE_POOL = 3;
const BOLT_S = 0.35;

export function createBosses(ctx, api) {
  const THREE = ctx.engine.THREE;
  const parts = ctx.engine.parts;
  const held = { geos: [], mats: [], tex: [] };
  const customIds = [];
  let hud = null;
  let disposed = false;

  // ---- tiny builders ---------------------------------------------------------------
  const std = (color, o) => { const m = new THREE.MeshStandardMaterial(Object.assign({ color: new THREE.Color(color), roughness: 0.45, metalness: 0.55 }, o || {})); held.mats.push(m); return m; };
  const glow = (color, opacity) => { const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(color), transparent: true, opacity: opacity == null ? 1 : opacity, depthWrite: false, blending: THREE.AdditiveBlending }); held.mats.push(m); return m; };
  const geo = (g) => { held.geos.push(g); return g; };
  const box = (w, h, d) => geo(new THREE.BoxGeometry(w, h, d));
  const cyl = (rt, rb, h, s) => geo(new THREE.CylinderGeometry(rt, rb, h, s || 16));
  const sph = (r, ws, hs) => geo(new THREE.SphereGeometry(r, ws || 16, hs || 12));
  const add = (parent, g, m, x, y, z) => { const o = new THREE.Mesh(g, m); o.position.set(x || 0, y || 0, z || 0); parent.add(o); return o; };
  let glowTexture = null;
  function glowTex() {
    if (glowTexture) return glowTexture;
    const c = document.createElement("canvas"); c.width = 64; c.height = 64;
    const g = c.getContext("2d");
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, "rgba(255,255,255,1)"); grad.addColorStop(0.4, "rgba(255,255,255,0.6)"); grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
    glowTexture = new THREE.CanvasTexture(c); held.tex.push(glowTexture);
    return glowTexture;
  }
  function spr(parent, color, scale, opacity) {
    const m = new THREE.SpriteMaterial({ map: glowTex(), color: new THREE.Color(color), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: opacity == null ? 1 : opacity });
    held.mats.push(m);
    const s = new THREE.Sprite(m); s.scale.set(scale, scale, 1); parent.add(s);
    return s;
  }
  function mount(group) { try { customIds.push(parts.addCustom(group)); } catch { ctx.engine.scene.add(group); customIds.push(group); } }
  function sfx(name, opts) { try { ctx.engine.audio.playSfx(name, opts); } catch { /* audio optional */ } }
  // pads re-fire while you stand on them: never repeat the same line within 2 s
  let lastToast = "", lastToastT = -1e9;
  function toast(text, icon, duration) {
    if (text === lastToast && runT - lastToastT < 2) return;
    lastToast = text; lastToastT = runT;
    try { ctx.services.ui.toast(text, { icon, duration: duration || 3 }); } catch { /* optional */ }
  }

  // =================================================================================
  // TURBO TITAN — a 12-stud racing robot: helmet with a spoiler and a single visor eye,
  // a numbered chest, piston legs and arms that pump, twin jet boosters that roar on nitro,
  // and an engine that smokes and sparks more with every heat he loses.
  // =================================================================================
  function buildTitan() {
    const root = new THREE.Group(); root.name = "SpeedTurboTitan";
    const body = new THREE.Group(); root.add(body);
    const orange = std(T_BOSS.color), dark = std(T_BOSS.trim), steel = std("#c7cdd9", { metalness: 0.8, roughness: 0.3 });
    const visor = std("#0e1018", { metalness: 0.9, roughness: 0.15 });
    add(body, box(3.6, 1.4, 2.4), dark, 0, 6.2, 0);                       // pelvis
    const torso = add(body, box(4.2, 3.6, 2.8), orange, 0, 8.6, 0);        // torso
    // chest number plate, painted
    const c = document.createElement("canvas"); c.width = 128; c.height = 128;
    const g2 = c.getContext("2d");
    g2.fillStyle = "#f2f4fa"; g2.beginPath(); g2.arc(64, 64, 58, 0, Math.PI * 2); g2.fill();
    g2.fillStyle = "#111"; g2.font = "bold 84px sans-serif"; g2.textAlign = "center"; g2.textBaseline = "middle"; g2.fillText("1", 64, 70);
    const numTex = new THREE.CanvasTexture(c); held.tex.push(numTex);
    const numMat = new THREE.MeshBasicMaterial({ map: numTex, transparent: true }); held.mats.push(numMat);
    add(torso, geo(new THREE.PlaneGeometry(1.6, 1.6)), numMat, 1.41, 0.2, 0).rotation.y = Math.PI / 2;
    for (const z of [-1, 1]) add(torso, box(4.3, 0.3, 0.3), dark, 0, -1.0, z * 1.1);  // racing stripes
    add(torso, box(0.3, 3.0, 2.9), steel, -2.15, 0, 0);                    // back plate
    // head: helmet, visor, eye, spoiler wing
    const head = new THREE.Group(); head.position.set(0, 11.4, 0); body.add(head);
    add(head, box(2.6, 2.0, 2.4), orange, 0, 0, 0);
    add(head, box(0.2, 0.9, 2.2), visor, 1.31, 0.1, 0);
    const eye = add(head, box(0.15, 0.32, 1.6), glow("#ffd93d"), 1.42, 0.12, 0);
    add(head, box(0.9, 0.12, 3.2), dark, -1.0, 1.45, 0);                    // spoiler
    for (const z of [-1, 1]) add(head, box(0.5, 0.6, 0.12), dark, -1.0, 1.1, z * 1.4);
    // shoulders + arms (pivot groups)
    const arms = [];
    for (const z of [-1, 1]) {
      add(body, sph(0.95), dark, 0, 9.8, z * 2.5);
      const pivot = new THREE.Group(); pivot.position.set(0, 9.8, z * 2.5); body.add(pivot);
      add(pivot, cyl(0.45, 0.4, 2.8), orange, 0, -1.5, 0);
      add(pivot, sph(0.62), steel, 0, -3.1, 0);
      arms.push(pivot);
    }
    // legs (hip pivot -> thigh, knee pivot -> shin, foot)
    const legs = [];
    for (const z of [-1, 1]) {
      const hip = new THREE.Group(); hip.position.set(0, 6.0, z * 1.1); body.add(hip);
      add(hip, cyl(0.6, 0.5, 2.8), dark, 0, -1.4, 0);
      const knee = new THREE.Group(); knee.position.set(0, -2.9, 0); hip.add(knee);
      add(knee, sph(0.6), steel, 0, 0, 0);
      add(knee, cyl(0.5, 0.42, 2.6), orange, 0, -1.4, 0);
      add(knee, box(1.8, 0.5, 1.0), dark, 0.35, -2.85, 0);
      legs.push({ hip, knee });
    }
    // twin jet boosters on the back with nitro flames
    const flames = [];
    for (const z of [-0.8, 0.8]) {
      const b = add(body, cyl(0.55, 0.7, 2.4), steel, -2.4, 8.2, z);
      b.rotation.z = Math.PI / 2 * 0.25;
      const cone = add(body, geo(new THREE.ConeGeometry(0.6, 2.4, 12)), glow("#ff8c1a", 0.85), -3.6, 7.6, z);
      cone.rotation.z = Math.PI / 2 + 0.25;
      const core = spr(body, "#ffd93d", 1.6, 0.9); core.position.set(-3.3, 7.7, z);
      flames.push({ cone, core });
    }
    // engine smoke and sparks (damage)
    const smoke = [];
    for (let i = 0; i < 10; i++) { const s = spr(root, "#555a66", 1, 0); s.material.blending = THREE.NormalBlending; s.visible = false; smoke.push({ s, t: 0, live: false }); }
    const sparks = [];
    for (let i = 0; i < 8; i++) { const s = spr(root, "#ffe24a", 0.35, 0); s.visible = false; sparks.push({ s, t: 0, live: false, vx: 0, vy: 0, vz: 0 }); }
    root.position.set(TITAN.startX, FLOOR_TOP, TITAN.bossLaneZ);
    mount(root);
    return { root, body, head, eye, arms, legs, flames, smoke, sparks, torso };
  }

  // =================================================================================
  // COMET COLOSSUS — a floating star-giant: a blazing core behind eight armour plates,
  // three eyes, a crown of spikes, two counter-spinning rings, two great hands, and a
  // comet tail. Each phase blows plates off and turns it angrier.
  // =================================================================================
  function buildColossus() {
    const root = new THREE.Group(); root.name = "SpeedCometColossus";
    const coreMat = glow(C_BOSS.color, 0.95);
    const core = add(root, sph(3.2, 24, 18), coreMat, 0, 0, 0);
    const coreGlow = spr(root, C_BOSS.color, 12, 0.55);
    const plateMat = std("#2a2350", { metalness: 0.7, roughness: 0.35 });
    const plates = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const p = add(root, box(2.6, 3.4, 0.6), plateMat, Math.cos(a) * 3.5, (i % 2 ? 1 : -1) * 0.6, Math.sin(a) * 3.5);
      p.lookAt(0, p.position.y, 0);
      plates.push({ mesh: p, home: p.position.clone(), vel: new THREE.Vector3(), off: false });
    }
    const eyes = [];
    for (const [y, z, s] of [[0.9, 0, 0.75], [-0.3, -1.1, 0.5], [-0.3, 1.1, 0.5]]) eyes.push(add(root, sph(s, 14, 10), glow("#ffffff"), 3.05, y, z));
    const crown = new THREE.Group(); crown.position.y = 3.4; root.add(crown);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const sp = add(crown, geo(new THREE.ConeGeometry(0.5, 2.4, 8)), std("#ffd93d", { emissive: new THREE.Color("#a07a10") }), Math.cos(a) * 2, 0.8, Math.sin(a) * 2);
      sp.rotation.z = -Math.cos(a) * 0.3; sp.rotation.x = Math.sin(a) * 0.3;
    }
    const ring1 = add(root, geo(new THREE.TorusGeometry(5.2, 0.22, 8, 64)), glow("#7af0ff", 0.85));
    const ring2 = add(root, geo(new THREE.TorusGeometry(6.4, 0.16, 8, 64)), glow("#a05cff", 0.75));
    const hands = [];
    for (const side of [-1, 1]) {
      const h = new THREE.Group(); root.add(h);
      add(h, box(1.6, 1.8, 1.2), plateMat, 0, 0, 0);
      for (let f = 0; f < 3; f++) add(h, box(0.35, 1.1, 0.35), std("#7af0ff", { emissive: new THREE.Color("#2a8090") }), 0.3, -1.2, -0.45 + f * 0.45);
      hands.push({ h, side });
    }
    const tail = [];
    for (let i = 0; i < 18; i++) tail.push(spr(root, i % 2 ? "#7af0ff" : "#ffffff", 3.2 * (1 - i / 20), 0.6 * (1 - i / 18)));
    root.position.set(COLOSSUS.cx, FLOOR_TOP + 13, COLOSSUS.cz);
    mount(root);
    return { root, core, coreMat, coreGlow, plates, eyes, crown, ring1, ring2, hands, tail };
  }

  // ---- fight props: orbs, waves, charge rings, the bolt ------------------------------
  function buildProps() {
    const g = new THREE.Group(); g.name = "SpeedBossProps";
    const orbGeo = sph(0.9, 14, 10);
    const orbs = [];
    for (let i = 0; i < ORB_POOL; i++) {
      const o = new THREE.Group(); o.visible = false; g.add(o);
      add(o, orbGeo, glow("#ff8c40"));
      spr(o, "#ff5a1f", 3.2, 0.7);
      orbs.push({ o, live: false, x: 0, y: 0, z: 0, hx: 1, hz: 0, age: 0 });
    }
    // a shockwave is an open glowing band of unit radius scaled out in x/z only, so its
    // wall stays one thin height (waveJumpY tall) however wide it grows
    const waveGeo = geo(new THREE.CylinderGeometry(1, 1, 1.2, 72, 1, true));
    const waves = [];
    for (let i = 0; i < WAVE_POOL; i++) {
      const mat = glow("#ff36c8", 0.9); mat.side = THREE.DoubleSide;
      const m = new THREE.Mesh(waveGeo, mat); m.visible = false; g.add(m);
      waves.push({ m, live: false, r: 0, hitDone: false });
    }
    const ring = new THREE.Group(); ring.visible = false; g.add(ring);
    const ringMesh = add(ring, geo(new THREE.TorusGeometry(C_BOSS.ringR, 0.28, 10, 48)), glow("#3ddc84"), 0, 2.4, 0);
    ringMesh.rotation.y = Math.PI / 2;
    const pillar = add(ring, cyl(C_BOSS.ringR * 0.9, C_BOSS.ringR * 0.9, 14, 24), glow("#3ddc84", 0.18), 0, 7, 0);
    const floorDisc = add(ring, cyl(C_BOSS.ringR, C_BOSS.ringR, 0.1, 24), glow("#3ddc84", 0.5), 0, 0.12, 0);
    const bolt = add(g, cyl(0.35, 0.35, 1, 10), glow("#aaffcc", 0.95));
    bolt.visible = false;
    mount(g);
    return { g, orbs, waves, ring, ringMesh, pillar, floorDisc, bolt };
  }

  const titan = buildTitan();
  const colossus = buildColossus();
  const props = buildProps();

  // =================================================================================
  // The boss bar (DOM). One element, shown in an arena, filled from state each tick.
  // =================================================================================
  function buildHud() {
    const wrap = document.createElement("div");
    wrap.setAttribute("style", "position:fixed;left:50%;top:64px;transform:translateX(-50%);z-index:41;display:none;"
      + "width:min(420px,86vw);padding:8px 12px;border-radius:14px;pointer-events:none;text-align:center;"
      + "background:rgba(14,16,24,.8);border:1px solid rgba(255,255,255,.14);color:#f2f4fa;font-weight:800;"
      + "text-shadow:0 1px 2px rgba(0,0,0,.6);");
    const name = document.createElement("div"); name.style.fontSize = "16px";
    const barBg = document.createElement("div");
    barBg.setAttribute("style", "height:14px;margin:6px 0 4px;border-radius:7px;background:rgba(255,255,255,.12);overflow:hidden;");
    const bar = document.createElement("div"); bar.setAttribute("style", "height:100%;width:100%;border-radius:7px;transition:width .2s;");
    barBg.appendChild(bar);
    const sub = document.createElement("div"); sub.style.fontSize = "13px"; sub.style.fontWeight = "700";
    wrap.append(name, barBg, sub);
    document.body.appendChild(wrap);
    return { wrap, name, bar, sub, last: "" };
  }
  hud = buildHud();
  function paintHud(key, frac, color, subText) {
    if (!hud) return;
    const sig = key + "|" + frac.toFixed(3) + "|" + subText;
    if (sig === hud.last) return;
    hud.last = sig;
    const b = bossByKey(key);
    hud.wrap.style.display = "block";
    // sit under the platform's stat-chip row, which wraps onto more lines on a phone
    try {
      const row = document.getElementById("oof-hud-stats");
      const r = row ? row.getBoundingClientRect() : null;
      hud.wrap.style.top = Math.max(64, r && r.height > 0 ? Math.ceil(r.bottom + 8) : 64) + "px";
    } catch { /* keep the default */ }
    hud.name.textContent = b.icon + " " + b.name.toUpperCase();
    hud.bar.style.width = Math.max(0, Math.min(1, frac)) * 100 + "%";
    hud.bar.style.background = "linear-gradient(90deg," + color + ",#ffd93d)";
    hud.sub.textContent = subText;
  }
  function hideHud() { if (hud) { hud.wrap.style.display = "none"; hud.last = ""; } }

  // =================================================================================
  // State
  // =================================================================================
  const S = {
    where: null,             // "titan" | "colossus" | null — which arena you stand in
    rematchUntil: { titan: 0, colossus: 0 },
    // titan
    tPhase: "idle",          // idle | countdown | race | between | won
    heat: 0, heatsWon: 0, tT: 0, titanX: TITAN.startX, boostT: 0, tAnim: 0, endT: 0, lastCount: -1,
    // colossus
    cPhase: "idle",          // idle | intro | fight | won
    hp: C_BOSS.hp, hearts: C_BOSS.hearts, cPhaseIdx: 0, invuln: 0, orbT: 2, waveT: 0, ringLife: 0, ringGap: 0,
    ringX: 0, ringZ: 0, boltT: 0, cT: 0, cAnim: 0, flash: 0, deadT: 0,
  };
  let runT = 0;

  function inTitanArena(p) { return Math.abs(p[2] - TITAN.z0) < TITAN.halfW + 8 && p[0] > -40 && p[0] < titanFinishX() + 110; }
  function inColossusArena(p) { return Math.hypot(p[0] - COLOSSUS.cx, p[2] - COLOSSUS.cz) < C_BOSS.arenaR + 8; }

  // ---- Titan ------------------------------------------------------------------------
  function titanReset() {
    S.tPhase = "idle"; S.heat = 0; S.heatsWon = 0; S.tT = 0; S.titanX = TITAN.startX; S.boostT = 0; S.lastCount = -1;
    titan.root.position.set(TITAN.startX, FLOOR_TOP, TITAN.bossLaneZ);
    titan.root.visible = true; titan.root.rotation.set(0, 0, 0); titan.body.position.set(0, 0, 0);
  }
  function titanStartHeat() {
    S.tPhase = "countdown"; S.tT = 0; S.titanX = TITAN.startX; S.boostT = 0; S.lastCount = -1;
    titan.root.position.set(TITAN.startX, FLOOR_TOP, TITAN.bossLaneZ);
    try { ctx.player.teleport([TITAN.startX - 1.5, FLOOR_TOP + 0.2, TITAN.laneZ], 90); } catch { /* fine */ }
  }
  function startTitan() {
    if (S.tPhase === "countdown" || S.tPhase === "race" || S.tPhase === "between") return false;
    if (runT < S.rematchUntil.titan) { toast("Turbo Titan is refuelling — back in a few seconds", "⛽"); return false; }
    if (S.tPhase === "won") titanReset();
    titanStartHeat();
    toast("HEAT " + (S.heat + 1) + " of 3 — beat Turbo Titan to the yellow finish line! Hit the green strips for a boost.", "🏁", 4);
    return true;
  }
  function boost() {
    if (S.tPhase !== "race") return;
    S.boostT = T_BOSS.boost.durS;
    sfx("whoosh", { volume: 0.9 });
  }
  function titanFinish(playerWon) {
    const fin = titanFinishX();
    if (playerWon) {
      S.heatsWon++;
      sfx("oof", { volume: 0.8, detune: -600 });
      titanBurst(10);
      if (S.heatsWon >= T_BOSS.heats.length) {
        S.tPhase = "won"; S.endT = 0;
        S.rematchUntil.titan = runT + BOSS_REMATCH_S;
        sfx("fanfare");
        api.onWin("titan");
        return;
      }
      S.heat++;
      toast("You won heat " + S.heatsWon + "! His engine is smoking — heat " + (S.heat + 1) + " starts in 3…", "💥", 3);
    } else {
      sfx("denied");
      toast("Turbo Titan crossed the line first! Heat " + (S.heat + 1) + " again in 3… (hit every green strip!)", "🤖", 4);
    }
    // either way the next start is automatic; walk out through the grey pad to give up
    S.tPhase = "between";
    S.endT = 0;
    S.titanX = Math.min(S.titanX, fin);
  }
  function titanBurst(n) {
    for (let i = 0, k = 0; i < titan.sparks.length && k < n; i++) {
      const sp = titan.sparks[i];
      if (sp.live) continue;
      sp.live = true; sp.t = 0; sp.s.visible = true;
      sp.s.position.set(-1, 9, 0);
      sp.vx = (Math.random() - 0.5) * 10; sp.vy = 4 + Math.random() * 6; sp.vz = (Math.random() - 0.5) * 10;
      k++;
    }
  }
  function tickTitan(dt, p, near) {
    const fin = titanFinishX();
    if (S.tPhase === "countdown") {
      S.tT += dt;
      const left = Math.ceil(T_BOSS.startDelayS - S.tT);
      if (left !== S.lastCount && left > 0) { S.lastCount = left; sfx("click", { volume: 1 }); toast(String(left), "🚦", 0.8); }
      if (S.tT >= T_BOSS.startDelayS) { S.tPhase = "race"; S.tT = 0; sfx("chime", { volume: 1 }); toast("GO!", "🟢", 1); }
    } else if (S.tPhase === "race") {
      S.tT += dt;
      if (S.boostT > 0) S.boostT = Math.max(0, S.boostT - dt);
      S.titanX += titanPace(T_BOSS, S.heat, S.tT) * dt;
      if (!inTitanArena(p)) { S.tPhase = "idle"; titanReset(); return; }
      const youIn = p[0] >= fin, himIn = S.titanX >= fin;
      if (youIn && (!himIn || p[0] >= S.titanX)) titanFinish(true);
      else if (himIn) titanFinish(false);
    } else if (S.tPhase === "between") {
      S.endT += dt;
      if (S.endT >= 3) titanStartHeat();
    } else if (S.tPhase === "won") {
      S.endT += dt;
    }
    // ---- animation ----
    if (!near) return;
    const racing = S.tPhase === "race";
    const pace = racing ? titanPace(T_BOSS, S.heat, S.tT) : 0;
    const nitro = racing && pace > T_BOSS.heats[S.heat].pace + 0.01;
    S.tAnim += dt * (racing ? 2 + pace / 9 : 1.2);
    const swing = racing ? 0.9 : 0.12;
    titan.root.position.x = S.tPhase === "won" ? titan.root.position.x : S.titanX;
    titan.legs.forEach((l, i) => {
      const ph = S.tAnim + i * Math.PI;
      l.hip.rotation.z = Math.sin(ph) * swing;
      l.knee.rotation.z = -Math.max(0, Math.sin(ph + 0.9)) * swing * 1.3;
    });
    titan.arms.forEach((a, i) => { a.rotation.z = -Math.sin(S.tAnim + i * Math.PI) * swing * 0.9; });
    titan.body.position.y = racing ? Math.abs(Math.sin(S.tAnim)) * 0.5 : Math.sin(runT * 1.5) * 0.08;
    titan.body.rotation.z = racing ? -0.18 : 0;
    for (const f of titan.flames) {
      const k = nitro ? 1.8 : racing ? 0.8 : 0.25;
      f.cone.scale.set(1, k + Math.random() * 0.3, 1);
      f.core.material.opacity = nitro ? 1 : 0.45;
    }
    titan.eye.material.color.set(nitro ? "#ff3a2a" : "#ffd93d");
    // smoke and sparks grow with damage
    const dmg = S.heatsWon;
    for (const sm of titan.smoke) {
      if (sm.live) {
        sm.t += dt;
        if (sm.t >= 1.6) { sm.live = false; sm.s.visible = false; continue; }
        const k = sm.t / 1.6;
        sm.s.position.set(-2 - k * 3, 10 + k * 4, (sm.s.position.z || 0));
        const sc = 1 + k * 3; sm.s.scale.set(sc, sc, 1);
        sm.s.material.opacity = 0.55 * (1 - k);
      } else if (dmg > 0 && Math.random() < dt * dmg * 2.5) {
        sm.live = true; sm.t = 0; sm.s.visible = true; sm.s.position.z = (Math.random() - 0.5) * 2;
      }
    }
    for (const sp of titan.sparks) {
      if (!sp.live) {
        if (dmg >= 2 && Math.random() < dt * 0.8) { sp.live = true; sp.t = 0; sp.s.visible = true; sp.s.position.set(0, 9, 0); sp.vx = (Math.random() - 0.5) * 6; sp.vy = 3 + Math.random() * 4; sp.vz = (Math.random() - 0.5) * 6; }
        continue;
      }
      sp.t += dt;
      if (sp.t >= 0.9) { sp.live = false; sp.s.visible = false; continue; }
      sp.vy -= 18 * dt;
      sp.s.position.x += sp.vx * dt; sp.s.position.y += sp.vy * dt; sp.s.position.z += sp.vz * dt;
      sp.s.material.opacity = 1 - sp.t / 0.9;
    }
    if (S.tPhase === "won") {
      // blown engine: he slumps to one knee, smoking, until you leave or rematch
      titan.body.rotation.z = Math.min(0.5, S.endT * 0.8);
      titan.body.position.y = -Math.min(2.2, S.endT * 3);
    }
  }

  // ---- Colossus ---------------------------------------------------------------------
  function colossusReset() {
    S.cPhase = "idle"; S.hp = C_BOSS.hp; S.hearts = C_BOSS.hearts; S.cPhaseIdx = 0; S.invuln = 0;
    S.orbT = 2; S.waveT = 0; S.ringLife = 0; S.ringGap = 0; S.boltT = 0; S.cT = 0; S.flash = 0; S.deadT = 0;
    for (const o of props.orbs) { o.live = false; o.o.visible = false; }
    for (const w of props.waves) { w.live = false; w.m.visible = false; }
    props.ring.visible = false; props.bolt.visible = false;
    for (const pl of colossus.plates) { pl.off = false; pl.mesh.visible = true; pl.mesh.position.copy(pl.home); pl.mesh.lookAt(0, pl.home.y, 0); }
    colossus.root.visible = true; colossus.root.scale.setScalar(1);
    colossus.root.position.set(COLOSSUS.cx, FLOOR_TOP + 13, COLOSSUS.cz);
  }
  function startColossus() {
    if (S.cPhase === "intro" || S.cPhase === "fight") return false;
    if (runT < S.rematchUntil.colossus) { toast("Comet Colossus is reforming — back in a few seconds", "☄️"); return false; }
    colossusReset();
    S.cPhase = "intro"; S.cT = 0;
    sfx("warp", { volume: 1 });
    toast("COMET COLOSSUS awakens! Run through the GREEN rings to blast it. Out-run the comets. JUMP the pink shockwaves.", "☄️", 5);
    return true;
  }
  function spawnRing(p) {
    const R = C_BOSS.arenaR - 8;
    for (let tries = 0; tries < 12; tries++) {
      const a = Math.random() * Math.PI * 2, r = 10 + Math.random() * (R - 10);
      const x = COLOSSUS.cx + Math.cos(a) * r, z = COLOSSUS.cz + Math.sin(a) * r;
      const d = Math.hypot(x - p[0], z - p[2]);
      if (d >= 12 && d <= 40) { S.ringX = x; S.ringZ = z; break; }
      S.ringX = x; S.ringZ = z;
    }
    S.ringLife = C_BOSS.phases[S.cPhaseIdx].ringLifeS;
    props.ring.position.set(S.ringX, FLOOR_TOP, S.ringZ);
    props.ring.visible = true;
  }
  function loseHeart(why) {
    if (S.invuln > 0) return;
    S.hearts--;
    S.invuln = C_BOSS.invulnS;
    sfx("oof");
    try { ctx.engine.camera && ctx.engine.camera.shake && ctx.engine.camera.shake(0.5); } catch { /* optional */ }
    if (S.hearts <= 0) {
      toast("The Colossus got you (" + why + "). Step on the blue pad to try again!", "💔", 4);
      colossusReset();
      return;
    }
    toast("Ouch — " + why + "! " + S.hearts + " ❤️ left", "💔", 2);
  }
  function damageColossus(n) {
    S.hp = Math.max(0, S.hp - n);
    S.flash = 0.25;
    sfx("pop", { volume: 1 });
    const idx = colossusPhase(C_BOSS, S.hp / C_BOSS.hp);
    if (idx !== S.cPhaseIdx) {
      S.cPhaseIdx = idx;
      sfx("warp", { volume: 1, detune: -500 });
      toast(idx === 1 ? "PHASE 2 — its armour cracks! Shockwaves incoming: JUMP them!" : "FINAL PHASE — it's furious! Faster comets, faster waves!", "☄️", 3);
      // blow off plates
      let n2 = idx === 1 ? 4 : 8;
      for (const pl of colossus.plates) {
        if (pl.off || n2 <= 0) continue;
        if (idx === 1 && colossus.plates.indexOf(pl) % 2 === 1) continue;
        pl.off = true; n2--;
        pl.vel.set(pl.home.x * 3, 6 + Math.random() * 6, pl.home.z * 3);
      }
    }
    if (S.hp <= 0) {
      S.cPhase = "won"; S.deadT = 0;
      S.rematchUntil.colossus = runT + BOSS_REMATCH_S;
      for (const o of props.orbs) { o.live = false; o.o.visible = false; }
      for (const w of props.waves) { w.live = false; w.m.visible = false; }
      props.ring.visible = false;
      sfx("fanfare");
      api.onWin("colossus");
    }
  }
  function tickColossus(dt, p, near) {
    const B = C_BOSS;
    const cx = COLOSSUS.cx, cz = COLOSSUS.cz;
    const by = FLOOR_TOP + 13;
    if (S.cPhase === "intro") {
      S.cT += dt;
      if (S.cT >= 2) { S.cPhase = "fight"; S.cT = 0; spawnRing(p); }
    } else if (S.cPhase === "fight") {
      S.cT += dt;
      if (!inColossusArena(p)) { colossusReset(); return; }
      if (S.invuln > 0) S.invuln = Math.max(0, S.invuln - dt);
      const ph = B.phases[S.cPhaseIdx];
      // charge ring
      if (props.ring.visible) {
        S.ringLife -= dt;
        const k = Math.max(0, S.ringLife / ph.ringLifeS);
        props.pillar.material.opacity = 0.12 + 0.12 * Math.sin(runT * 10);
        props.ringMesh.rotation.x += dt * 3;
        props.floorDisc.scale.set(k, 1, k);
        if (Math.hypot(p[0] - S.ringX, p[2] - S.ringZ) <= B.ringR && p[1] < FLOOR_TOP + 6) {
          props.ring.visible = false;
          S.ringGap = 0.5;
          S.boltT = BOLT_S;
          sfx("sparkle", { volume: 1 });
          damageColossus(B.ringDmg * Math.max(1, api.bossDamage()));
        } else if (S.ringLife <= 0) {
          props.ring.visible = false; S.ringGap = 0.3;
        }
      } else if (S.cPhase === "fight") {
        S.ringGap -= dt;
        if (S.ringGap <= 0) spawnRing(p);
      }
      if (S.cPhase !== "fight") return tickColossusAnim(dt, p, near);
      // comets (homing orbs, turn-rate limited so a juke shakes them)
      S.orbT -= dt;
      const live = props.orbs.filter((o) => o.live).length;
      if (S.orbT <= 0 && live < ph.orbs) {
        S.orbT = ph.orbEveryS;
        const o = props.orbs.find((q) => !q.live);
        if (o) {
          o.live = true; o.age = 0; o.o.visible = true;
          o.x = cx; o.y = by - 2; o.z = cz;
          const dx = p[0] - cx, dz = p[2] - cz, d = Math.hypot(dx, dz) || 1;
          o.hx = dx / d; o.hz = dz / d;
          sfx("whoosh", { volume: 0.6, detune: -300 });
        }
      }
      for (const o of props.orbs) {
        if (!o.live) continue;
        o.age += dt;
        const dx = p[0] - o.x, dz = p[2] - o.z, d = Math.hypot(dx, dz) || 1;
        const want = Math.atan2(dz / d, dx / d), have = Math.atan2(o.hz, o.hx);
        let diff = want - have;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const turn = Math.max(-1.6 * dt, Math.min(1.6 * dt, diff));
        const na = have + turn;
        o.hx = Math.cos(na); o.hz = Math.sin(na);
        o.x += o.hx * ph.orbSpeed * dt; o.z += o.hz * ph.orbSpeed * dt;
        o.y += ((FLOOR_TOP + 2.5) - o.y) * Math.min(1, dt * 2);
        o.o.position.set(o.x, o.y, o.z);
        if (Math.hypot(p[0] - o.x, (p[1] + 2.5) - o.y, p[2] - o.z) < B.hitR + 0.9) {
          o.live = false; o.o.visible = false;
          loseHeart("a comet hit you");
          if (S.cPhase !== "fight") return tickColossusAnim(dt, p, near);
        } else if (o.age >= B.orbLifeS || Math.hypot(o.x - cx, o.z - cz) > B.arenaR) {
          o.live = false; o.o.visible = false;
        }
      }
      // shockwaves (phase 2+): jump them
      if (ph.waveEveryS > 0) {
        S.waveT += dt;
        if (S.waveT >= ph.waveEveryS) {
          S.waveT = 0;
          const w = props.waves.find((q) => !q.live);
          if (w) { w.live = true; w.r = 2; w.hitDone = false; w.m.visible = true; sfx("boing", { volume: 0.8, detune: -900 }); }
        }
      }
      const pd = Math.hypot(p[0] - cx, p[2] - cz);
      for (const w of props.waves) {
        if (!w.live) continue;
        w.r += ph.waveSpeed * dt;
        w.m.position.set(cx, FLOOR_TOP + 0.6, cz);
        w.m.scale.set(w.r, 1, w.r);
        w.m.material.opacity = 0.9 * (1 - w.r / B.arenaR);
        if (!w.hitDone && Math.abs(w.r - pd) < 1.0) {
          if (p[1] < FLOOR_TOP + B.waveJumpY) { w.hitDone = true; loseHeart("the shockwave knocked you"); if (S.cPhase !== "fight") return tickColossusAnim(dt, p, near); }
        }
        if (w.r >= B.arenaR) { w.live = false; w.m.visible = false; }
      }
    } else if (S.cPhase === "won") {
      S.deadT += dt;
    }
    tickColossusAnim(dt, p, near);
  }
  const vFrom = new THREE.Vector3(), vTo = new THREE.Vector3(), vUp = new THREE.Vector3(0, 1, 0);
  function tickColossusAnim(dt, p, near) {
    // the bolt from ring to boss
    const cx = COLOSSUS.cx, cz = COLOSSUS.cz, by = FLOOR_TOP + 13;
    if (S.boltT > 0) {
      S.boltT = Math.max(0, S.boltT - dt);
      vFrom.set(S.ringX, FLOOR_TOP + 2.4, S.ringZ);
      vTo.set(cx, by, cz);
      const len = vFrom.distanceTo(vTo);
      props.bolt.visible = true;
      props.bolt.position.copy(vFrom).add(vTo).multiplyScalar(0.5);
      props.bolt.scale.set(1 + Math.random() * 0.4, len, 1 + Math.random() * 0.4);
      props.bolt.quaternion.setFromUnitVectors(vUp, vTo.sub(vFrom).normalize());
      props.bolt.material.opacity = S.boltT / BOLT_S;
    } else props.bolt.visible = false;
    if (!near) return;
    S.cAnim += dt;
    const c = colossus;
    const angry = S.cPhaseIdx;
    const t = S.cAnim;
    if (S.cPhase === "won") {
      const k = Math.min(1, S.deadT / 1.5);
      c.root.scale.setScalar(Math.max(0.05, 1 - k));
      c.root.rotation.y += dt * (2 + k * 10);
      c.coreGlow.scale.set(12 + k * 30, 12 + k * 30, 1);
      c.coreGlow.material.opacity = 0.55 * (1 - k) + 0.4 * Math.sin(k * Math.PI);
      if (S.deadT > 1.6) c.root.visible = false;
      return;
    }
    c.root.visible = true;
    c.root.position.y = by + Math.sin(t * 0.9) * 0.8;
    // face the player
    const fx = p[0] - c.root.position.x, fz = p[2] - c.root.position.z;
    c.root.rotation.y = -Math.atan2(fz, fx);
    c.ring1.rotation.x = t * (0.6 + angry * 0.4); c.ring1.rotation.y = t * 0.3;
    c.ring2.rotation.z = -t * (0.5 + angry * 0.4); c.ring2.rotation.x = 1.1;
    c.crown.rotation.y = t * 0.4;
    const col = angry === 0 ? "#7af0ff" : angry === 1 ? "#ff8fd0" : "#ff3a2a";
    c.coreMat.color.set(S.flash > 0 ? "#ffffff" : col);
    if (S.flash > 0) S.flash = Math.max(0, S.flash - dt);
    c.coreGlow.material.color.set(col);
    c.coreGlow.material.opacity = 0.45 + 0.15 * Math.sin(t * (3 + angry * 3));
    for (const e of c.eyes) e.material.color.set(angry === 2 ? "#ff3a2a" : "#ffffff");
    c.hands.forEach((h) => {
      const a = t * 0.8 + (h.side > 0 ? 0 : Math.PI);
      h.h.position.set(Math.cos(a) * 1.5 + 1, Math.sin(t * 1.6 + h.side) * 1.2 - 1, h.side * 7);
      h.h.rotation.x = Math.sin(t * 2 + h.side) * 0.4;
    });
    for (const pl of c.plates) {
      if (!pl.off || !pl.mesh.visible) continue;
      pl.vel.y -= 20 * dt;
      pl.mesh.position.addScaledVector(pl.vel, dt);
      pl.mesh.rotation.x += dt * 4; pl.mesh.rotation.z += dt * 3;
      if (pl.mesh.position.y < -20) pl.mesh.visible = false;
    }
    c.tail.forEach((s, i) => {
      s.position.set(-1.5 - i * 0.9, -2 - i * 0.55 + Math.sin(t * 3 + i * 0.5) * 0.3, Math.sin(t * 2 + i * 0.4) * 0.6);
    });
  }

  // =================================================================================
  // Public surface for game.js
  // =================================================================================
  function update(dt, p) {
    if (disposed) return;
    runT += dt;
    const inT = inTitanArena(p), inC = inColossusArena(p);
    S.where = inT ? "titan" : inC ? "colossus" : null;
    // a player who walked out (or was teleported) mid-encounter abandons it
    if (!inT && (S.tPhase === "countdown" || S.tPhase === "race" || S.tPhase === "between")) titanReset();
    if (!inC && (S.cPhase === "intro" || S.cPhase === "fight")) colossusReset();
    tickTitan(dt, p, Math.abs(p[2] - TITAN.z0) < 200);
    tickColossus(dt, p, Math.abs(p[2] - COLOSSUS.cz) < 200);
    if (S.where === "titan") {
      const frac = 1 - S.heatsWon / T_BOSS.heats.length;
      let sub;
      if (S.tPhase === "idle") sub = "Step on the green START pad · heat " + (S.heat + 1) + " of 3";
      else if (S.tPhase === "countdown") sub = "Get ready… " + Math.max(1, Math.ceil(T_BOSS.startDelayS - S.tT));
      else if (S.tPhase === "race") {
        const fin = titanFinishX();
        const you = Math.max(0, fin - p[0]), him = Math.max(0, fin - S.titanX);
        sub = "HEAT " + (S.heat + 1) + " · you " + Math.round(you) + " studs to go · Titan " + Math.round(him) + (S.boostT > 0 ? " · 🟢 BOOST!" : "");
      } else if (S.tPhase === "between") sub = "Heat won! Next heat in " + Math.max(1, Math.ceil(3 - S.endT)) + "…";
      else sub = runT < S.rematchUntil.titan ? "DEFEATED! Rematch in " + Math.ceil(S.rematchUntil.titan - runT) + "s" : "DEFEATED! Step on START for a rematch";
      paintHud("titan", frac, "#ff5a1f", sub);
    } else if (S.where === "colossus") {
      let sub;
      if (S.cPhase === "idle") sub = runT < S.rematchUntil.colossus ? "Reforming… " + Math.ceil(S.rematchUntil.colossus - runT) + "s" : "Step on the blue START pad";
      else if (S.cPhase === "won") sub = "DEFEATED!";
      else sub = "❤️".repeat(Math.max(0, S.hearts)) + "  · phase " + (S.cPhaseIdx + 1) + " of 3 · " + Math.ceil(S.hp) + " HP";
      paintHud("colossus", S.hp / C_BOSS.hp, "#7af0ff", sub);
    } else hideHud();
  }

  function dispose() {
    disposed = true;
    for (const id of customIds) {
      if (typeof id === "string" || typeof id === "number") { try { parts.removePart(id); } catch { /* gone */ } }
      else if (id && id.parent) id.parent.remove(id);
    }
    customIds.length = 0;
    for (const g of held.geos) g.dispose();
    for (const m of held.mats) m.dispose();
    for (const t of held.tex) t.dispose();
    held.geos.length = 0; held.mats.length = 0; held.tex.length = 0;
    if (hud && hud.wrap.parentNode) hud.wrap.parentNode.removeChild(hud.wrap);
    hud = null;
  }

  return {
    update,
    startTitan,
    startColossus,
    boost,
    dispose,
    where: () => S.where,
    busy: () => S.tPhase === "countdown" || S.tPhase === "race" || S.tPhase === "between" || S.cPhase === "intro" || S.cPhase === "fight",
    frozen: () => S.tPhase === "countdown" || S.tPhase === "between",
    paceMult: () => (S.tPhase === "race" && S.boostT > 0 ? T_BOSS.boost.mult : 1),
    state: () => ({
      where: S.where, tPhase: S.tPhase, heat: S.heat, heatsWon: S.heatsWon, titanX: S.titanX, boostT: S.boostT,
      cPhase: S.cPhase, hp: S.hp, hearts: S.hearts, phase: S.cPhaseIdx,
      ring: props.ring.visible ? [S.ringX, S.ringZ] : null,
      orbs: props.orbs.filter((o) => o.live).length, waves: props.waves.filter((w) => w.live).length,
    }),
  };
}
