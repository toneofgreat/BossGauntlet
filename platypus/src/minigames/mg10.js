// mg10.js - MINIGAME 10: THE CURSED GARDEN (MINIGAMES.md Part B, M10; STORY5.md 10).
// You are a platypus in a straw hat with a garden. Plant seeds -> they grow into CURSED PLATYPUS PLANTS -> harvest
// -> sell them to the customers at the market stall (every customer says something crazy about every plant) -> buy
// more and more expensive seeds, plots and gadgets -> BUY YOUR WIN (40,000 coins, the golden case).
// Board: the plants you OWN when you buy the win (unsold stock + plants in the plots): cash vs. hoarding.
//
// Controls: tap mode (ctx.setPointerMode("tap")): tap / click a plot (walk there; plant, harvest, buy the plot), the
// SEED SHACK (the shop), the STALL or a customer (sell), the golden case (buy the win when you can), the lawn (walk).
// Keyboard: WASD / arrows walk, E or SPACE acts on what you stand at (Space always works, even while someone talks),
// 1-8 pick the seed to plant (trick buttons on touch show your seed packets). The camera is a fixed overview fitted
// to the screen; portrait phones get the "tall" garden layout (shack + case above the plots, the stall below).
//
// Beats (STEPS): intro (title card + a skippable tour that shows the goal) -> play (<-> shop) -> win (the case opens,
// the trophy lands, every plant sings) -> done (end card "YOU BOUGHT YOUR WIN."). "over" = the rare bankrupt case
// (no seeds, no plants, no coins): ui.showGameOver -> retry restarts the garden.
// Test hooks (skipTo): intro, play, plant, ripe, sell, shop, rich, busy, broke, win, done.
import { createHints, createGen, fmtInt } from "./mgkit.js";
import { createGarden, PLOTS, SOIL_Y, LAWN_Y } from "./mg10-garden.js";
import { createPeople } from "./mg10-people.js";
import { createSound10 } from "./mg10-sound.js";
import { PLANTS, WIN_PRICE, START, PLOT_PRICES, PLOT_ORDER, EXTRAS, CUSTOMER_EVERY, QUEUE_MAX, LINES, NO_STOCK_LINE } from "./mg10-data.js";

export const meta = { n: 10, title: "THE CURSED GARDEN", kicker: "MINIGAME 10", board: "plants" };

const STEPS = ["intro", "play", "shop", "win", "done"];
const PI = Math.PI;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const CHEAPEST = PLANTS[0].seed;
const CONF_RX = 8.85, CONF_RZ = 7.85;  // the walkable ellipse inside the picket fence (lawn 9.4 x 8.4, fence 0.35 in)

export function createLevel(ctx) {
  const { THREE, player, platypus, ui, cinema } = ctx;
  const audio = ctx.audio, music = ctx.music, fx = ctx.fx, camera = ctx.camera;
  function A(name, a, b) { const f = audio && audio[name]; if (typeof f !== "function") return; try { f.call(audio, a, b); } catch (e) { /* a sound never breaks the game */ } }
  function FX(name, a, b, c, d, e) { const f = fx && fx[name]; if (typeof f !== "function") return undefined; try { return f.call(fx, a, b, c, d, e); } catch (err) { return undefined; } }
  function SND(name, a, b) { const f = snd && snd[name]; if (typeof f !== "function") return; try { f.call(snd, a, b); } catch (e) { /* fine */ } }
  function M(name, a, b) { const f = music && music[name]; if (typeof f !== "function") return; try { f.call(music, a, b); } catch (e) { /* fine */ } }

  const hints = createHints(ui, ctx), G = createGen(ctx);
  let garden = null, people = null, snd = null, world = null, lay = null;
  let step = "boot";
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3();
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), wantPos = new THREE.Vector3(), wantLook = new THREE.Vector3();
  const corner = new THREE.Vector3();
  let camMine = false, fitW = 0, fitH = 0, fitTouch = null, camSnap = true;

  // ---------------------------------------------------------------- the run state
  const S = {
    coins: 0, seeds: [0, 0, 0, 0, 0, 0, 0, 0], stock: [0, 0, 0, 0, 0, 0, 0, 0], sel: 0,
    plots: PLOTS.map(() => ({ open: false, type: -1, t: 0, ripe: false })),
    nPlots: 0, sprinkler: false, sign: false, can: 0,
    sold: 0, planted: 0, harvested: 0, earned: 0, final: null, brokeT: 0, toldWin: false,
  };
  const Q = [];            // customers in the queue, front first
  let custT = 0, lastLine = "", lastCust = -1, frontWant = -1, nearT = null, objKey = "";
  let beacon = null, beaconAt = { x: 0, y: 0, z: 0 }, walkGen = 0, statT = 0;
  let trickKey = "", armyN = -1, coinsShown = -1, musI = -1;
  // the win animation
  let winT = -1, dropT = -1, landed = false, ended = false;

  function resetRun() {
    S.coins = START.coins;
    for (let t = 0; t < 8; t++) { S.seeds[t] = START.seeds[t] || 0; S.stock[t] = 0; }
    S.sel = 0; S.sprinkler = false; S.sign = false; S.can = 0;
    S.sold = 0; S.planted = 0; S.harvested = 0; S.earned = 0; S.final = null; S.brokeT = 0; S.toldWin = false;
    S.nPlots = 0;
    for (let i = 0; i < 12; i++) { const p = S.plots[i]; p.open = false; p.type = -1; p.t = 0; p.ripe = false; }
    for (let k = 0; k < START.plots; k++) openPlot(PLOT_ORDER[k], true);
    Q.length = 0; custT = CUSTOMER_EVERY[0]; frontWant = -1; lastLine = ""; lastCust = -1;
    if (people) people.reset();
    winT = -1; dropT = -1; landed = false; ended = false;
    if (garden) { garden.trophy.visible = false; garden.setLid(0); }
    trickKey = ""; armyN = -1; coinsShown = -1; objKey = ""; nearT = null;
  }

  // ---------------------------------------------------------------- build / world
  function build() {
    garden = ctx.shared("mg10garden", () => createGarden(ctx));
    people = ctx.shared("mg10people", () => createPeople(ctx, garden));
    snd = ctx.shared("mg10sound", () => createSound10(ctx));
    if (!people.group.parent) garden.group.add(people.group);
    world = {
      name: "mg10garden", group: garden.group,
      env: { background: 0xcfe9ff, fog: [0xd9efff, 30, 80], hemi: [0xffffff, 0xb8d8a0, 1.35], sun: [0xfff2dc, 2.0], sunDir: [-0.4, 0.82, 0.42], far: 120 },
      heightAt: (x, z) => garden.heightAt(x, z),
      colliders: [],
      update(dt, t, fx0, fz0) { garden.update(dt, t, fx0, fz0); },
      onFootstep(wx, wz, strength, i, wet, pan) {
        if (garden.inLawn(wx, wz)) A("step", strength * 0.4, pan);
        else { garden.cushions.press(wx, wz, 0.3 + 0.4 * strength); A("cushionStep", strength * 0.5, pan); }
      },
      onLand(x, z, h, impact) { A("cushionLand", impact * 0.6); },
      // WASD must not walk the platypus out of the fixed overview (it used to waddle off to x = 24, off screen):
      // keep it inside the picket fence while playing
      confine(pl, r) {
        if (step !== "play" && step !== "shop") return;
        const RX = CONF_RX - r, RZ = CONF_RZ - r, e = Math.hypot(pl.x / RX, pl.z / RZ);
        if (e > 1) { pl.x /= e; pl.z /= e; }
        // ... and inside the box the overview camera is fitted to (the front of the lawn runs off the screen)
        if (lay) { const B = lay.bbox; pl.x = clamp(pl.x, B[0], B[1]); pl.z = clamp(pl.z, B[2], B[3]); }
      },
    };
    ctx.debug.mg10 = { garden, people, snd, S, Q, screenOf, pickAt, fitCamera, get lay() { return lay; } };
  }

  function enter() {
    step = "intro";
    resetRun();
    ctx.setWorld(world);
    lay = garden.layout(window.innerWidth / Math.max(1, window.innerHeight) < 0.95 ? "tall" : "wide");
    player.teleport(0, 1.0, PI);
    garden.attachHat(platypus);
  }

  // ---------------------------------------------------------------- camera: a fixed overview fitted to the screen
  function fits(d, cx, cz, pitch, top, bot, side, out) {
    camera.position.set(cx, Math.sin(pitch) * d, cz + Math.cos(pitch) * d);
    camera.lookAt(cx, 0, cz);
    camera.updateMatrixWorld(true);
    const B = lay.bbox;
    let ok = true, y0 = 9, y1 = -9;
    for (let k = 0; k < 8; k++) {
      corner.set(k & 1 ? B[1] : B[0], k & 2 ? 2.6 : 0, k & 4 ? B[3] : B[2]).project(camera);
      if (corner.z > 1 || Math.abs(corner.x) > side || corner.y > top || corner.y < bot) ok = false;
      if (corner.y < y0) y0 = corner.y;
      if (corner.y > y1) y1 = corner.y;
    }
    if (out) { out.y0 = y0; out.y1 = y1; }
    return ok;
  }
  const fitOut = { y0: 0, y1: 0 };
  function fitCamera() {
    const W = window.innerWidth, H = Math.max(1, window.innerHeight), a = W / H;
    fitW = W; fitH = H; fitTouch = ctx.touch;
    const kind = a < 0.95 ? "tall" : "wide";
    if (!lay || kind !== lay.kind) { lay = garden.layout(kind); relayout(); }
    const fov = kind === "tall" ? 50 : a < 1.45 ? 46 : 40;
    camera.fov = fov; camera.aspect = a; camera.updateProjectionMatrix();
    const pitch = kind === "tall" ? 1.02 : 0.9;
    // keep clear of the HUD: the objective + the win meter on top (two rows on narrow screens), the touch buttons below
    const top = 1 - (2 * (W <= 700 ? 235 : 146)) / H, bot = -1 + (2 * (kind === "tall" ? 100 : ctx.touch ? 60 : 44)) / H, side = 1 - (2 * 8) / W;
    const B = lay.bbox;
    const cx = (B[0] + B[1]) / 2;
    let cz = (B[2] + B[3]) / 2, d = 20;
    const k = Math.tan((fov * PI) / 360) / Math.sin(pitch);
    for (let it = 0; it < 5; it++) {
      let lo = 3, hi = 120;
      for (let s = 0; s < 22; s++) { const mid = (lo + hi) / 2; if (fits(mid, cx, cz, pitch, top, bot, side)) hi = mid; else lo = mid; }
      d = hi;
      fits(d, cx, cz, pitch, top, bot, side, fitOut);
      const have = (fitOut.y0 + fitOut.y1) / 2, want = (top + bot) / 2;
      cz -= (have - want) * d * k * 0.9;
    }
    wantPos.set(cx, Math.sin(pitch) * d, cz + Math.cos(pitch) * d);
    wantLook.set(cx, 0, cz);
    // the fog stays behind the garden
    ctx.setEnv({ ...world.env, fog: [0xd9efff, d + 8, d + 55], far: d + 90 }, 0);
    camSnap = true;
  }
  function takeCam() {
    ctx.takeCamera();
    camMine = true;
    fitCamera();
    camPos.copy(wantPos); camLook.copy(wantLook);
    applyCam();
  }
  function applyCam() {
    camera.position.copy(camPos);
    camera.lookAt(camLook);
    camera.updateMatrixWorld(true);
  }
  function updateCam(dt) {
    if (!camMine || cinema.playing) return;
    ctx.takeCamera(); // a finished / skipped cutscene hands the camera back to the engine: keep it ours
    if (window.innerWidth !== fitW || window.innerHeight !== fitH || ctx.touch !== fitTouch) fitCamera();
    if (camSnap) { camPos.copy(wantPos); camLook.copy(wantLook); camSnap = false; }
    else { const k = Math.min(1, dt * 4); camPos.lerp(wantPos, k); camLook.lerp(wantLook, k); }
    // keep the fov ours (a cutscene may have changed it)
    const fov = lay.kind === "tall" ? 50 : fitW / fitH < 1.45 ? 46 : 40;
    if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
    applyCam();
    // the cam yaw drives WASD: the camera looks down -Z, so "forward" is -Z
    ctx.cam.yaw = PI;
  }
  // the props moved (layout change): customers keep their queue order, the bench stock follows by itself
  function relayout() {
    for (let i = 0; i < Q.length; i++) { const c = Q[i], s = lay.queue[Math.min(i, lay.queue.length - 1)]; c.place(s.x, s.z, faceYaw()); c.slot = i; }
    for (const c of people.list) if (c.active && c.leaving) { c.active = false; c.carry = -1; }
    if (beacon) setBeaconFor(goalNow);
  }
  const faceYaw = () => lay.stall.ry + PI;   // customers look across the counter at the seller

  // ---------------------------------------------------------------- picking
  const proj = { x: 0, y: 0 };
  function toScreen(x, y, z, out) {
    v1.set(x, y, z).project(camera);
    out.x = ((v1.x + 1) / 2) * window.innerWidth;
    out.y = ((1 - v1.y) / 2) * window.innerHeight;
    return v1.z < 1;
  }
  const p2 = { x: 0, y: 0 };
  // pixels per metre at a world point (for tap radii)
  function pxPerM(x, y, z) {
    toScreen(x, y, z, proj);
    v2.setFromMatrixColumn(camera.matrixWorld, 0);
    toScreen(x + v2.x, y + v2.y, z + v2.z, p2);
    return Math.hypot(p2.x - proj.x, p2.y - proj.y);
  }
  const cand = { kind: "", i: -1, x: 0, z: 0 };
  function score(sx, sy, x, y, z, r) {
    const ppm = pxPerM(x, y, z);
    const rad = Math.max(30, r * ppm);
    return Math.hypot(sx - proj.x, sy - proj.y) / rad;
  }
  // what is under a screen point: { kind: "plot" | "shack" | "stall" | "case" | "ground" | "", i, x, z }
  function pickAt(sx, sy) {
    let best = 1, kind = "", idx = -1;
    const L = lay;
    const try1 = (k, i, x, y, z, r) => { const s = score(sx, sy, x, y, z, r); if (s < best) { best = s; kind = k; idx = i; } };
    try1("shack", -1, L.shack.x, 1.2, L.shack.z, 1.25);
    try1("case", -1, L.case.x, 1.1, L.case.z, 1.0);
    try1("stall", -1, L.stall.x, 0.9, L.stall.z, 1.0);
    try1("stall", -1, L.bench.x, 0.5, L.bench.z, 0.9);
    for (const c of Q) try1("stall", -1, c.x, c.head * 0.55, c.z, 0.55);
    // plots: tap the soil or the plant on it
    for (let i = 0; i < 12; i++) {
      const P = PLOTS[i], p = S.plots[i];
      try1("plot", i, P.x, 0.12, P.z, 0.62);
      if (p.type >= 0) try1("plot", i, P.x, 0.55, P.z, 0.5);
    }
    if (kind) { cand.kind = kind; cand.i = idx; return cand; }
    if (ctx.screenToPlane(sx, sy, 0, 1, 0, LAWN_Y, v3) && Math.hypot(v3.x / 9, v3.z / 8) < 1.02) {
      cand.kind = "ground"; cand.i = -1; const B = L.bbox; cand.x = clamp(v3.x, B[0], B[1]); cand.z = clamp(v3.z, B[2], B[3]); const e = Math.hypot(cand.x / (CONF_RX - 0.5), cand.z / (CONF_RZ - 0.5)); if (e > 1) { cand.x /= e; cand.z /= e; } return cand; // where confine() lets it walk
    }
    cand.kind = ""; return cand;
  }
  // bots: where on the screen a thing is (CSS px)
  function screenOf(kind, i) {
    const L = lay, o = { x: 0, y: 0 };
    if (kind === "plot") toScreen(PLOTS[i].x, 0.15, PLOTS[i].z, o);
    else if (kind === "shack") toScreen(L.shack.x, 1.2, L.shack.z, o);
    else if (kind === "case") toScreen(L.case.x, 1.1, L.case.z, o);
    else if (kind === "stall") toScreen(L.stall.x, 0.9, L.stall.z, o);
    else if (kind === "customer" && Q[0]) toScreen(Q[0].x, Q[0].head * 0.55, Q[0].z, o);
    return o;
  }

  // ---------------------------------------------------------------- stand spots + acting
  const spot = { x: 0, z: 0, yaw: 0 };
  function standFor(t) {
    const L = lay;
    if (t.kind === "plot") { const P = PLOTS[t.i]; spot.x = P.x; spot.z = P.z + 0.98; spot.yaw = PI; }
    else if (t.kind === "shack") { spot.x = L.shack.stand.x; spot.z = L.shack.stand.z; spot.yaw = L.shack.stand.yaw; }
    else if (t.kind === "case") { spot.x = L.case.stand.x; spot.z = L.case.stand.z; spot.yaw = L.case.stand.yaw; }
    else if (t.kind === "stall") { spot.x = L.stall.sell.x; spot.z = L.stall.sell.z; spot.yaw = L.stall.sell.yaw; }
    else { spot.x = t.x; spot.z = t.z; spot.yaw = player.yaw; }
    return spot;
  }
  const tgt = { kind: "", i: -1, x: 0, z: 0 };
  function goTo(t) {
    tgt.kind = t.kind; tgt.i = t.i; tgt.x = t.x; tgt.z = t.z;
    const k = ++walkGen;
    const s = standFor(tgt);
    hints.progressed();
    if (Math.hypot(player.x - s.x, player.z - s.z) < 0.3 && tgt.kind !== "ground") { player.stop(); doAt(tgt); return; }
    const kind = tgt.kind, i = tgt.i;
    player.walkTo(s.x, s.z, { speed: 1, face: kind === "ground" ? undefined : s.yaw, then: () => { if (k === walkGen && step === "play") { tgt.kind = kind; tgt.i = i; doAt(tgt); } } });
  }
  // the thing the player stands at (keyboard / the action button), or null
  const nearO = { kind: "", i: -1, x: 0, z: 0 };
  function nearAt() {
    const L = lay, px = player.x, pz = player.z;
    const d = (x, z) => Math.hypot(px - x, pz - z);
    if (d(L.stall.sell.x, L.stall.sell.z) < 1.0) { nearO.kind = "stall"; return nearO; }
    if (d(L.shack.stand.x, L.shack.stand.z) < 1.1) { nearO.kind = "shack"; return nearO; }
    if (d(L.case.stand.x, L.case.stand.z) < 1.1) { nearO.kind = "case"; return nearO; }
    let bi = -1, bd = 1.3;
    for (let i = 0; i < 12; i++) { const P = PLOTS[i], dd = Math.hypot(px - P.x, pz - (P.z + 0.5)); if (dd < bd) { bd = dd; bi = i; } }
    if (bi >= 0) { nearO.kind = "plot"; nearO.i = bi; return nearO; }
    return null;
  }
  function doAt(t) {
    if (step !== "play" || !t) return;
    if (t.kind === "plot") plotAct(t.i);
    else if (t.kind === "shack") openShop();
    else if (t.kind === "stall") sell();
    else if (t.kind === "case") caseAct();
  }

  // ---------------------------------------------------------------- the economy
  const owned = () => { let n = 0; for (let t = 0; t < 8; t++) n += S.stock[t]; for (const p of S.plots) if (p.type >= 0) n++; return n; };
  const stockN = () => { let n = 0; for (let t = 0; t < 8; t++) n += S.stock[t]; return n; };
  const seedN = () => { let n = 0; for (let t = 0; t < 8; t++) n += S.seeds[t]; return n; };
  const nextPlotIdx = () => { for (const i of PLOT_ORDER) if (!S.plots[i].open) return i; return -1; };
  const plotPrice = () => (S.nPlots - START.plots < PLOT_PRICES.length ? PLOT_PRICES[S.nPlots - START.plots] : 0);
  function coinsAdd(n) {
    S.coins += n;
    if (n > 0) S.earned += n;
  }
  function floatAt(text, x, y, z, kind) { if (toScreen(x, y, z, proj)) ui.floatText(text, proj.x, proj.y, kind); }
  function nope(text) { SND("nope"); ui.hint(text, 2.6); }

  function openPlot(i, quiet) {
    const p = S.plots[i];
    if (p.open) return;
    p.open = true; p.type = -1; p.t = 0; p.ripe = false;
    S.nPlots++;
    if (garden) garden.setPlot(i, true);
    if (!quiet) {
      const P = PLOTS[i];
      FX("dust", P.x, LAWN_Y + 0.1, P.z, 0.9);
      FX("sparkle", v1.set(P.x, 0.4, P.z), 0x9be07a, 12);
      SND("plot"); A("levelUnlock");
    }
  }
  function plotAct(i) {
    const p = S.plots[i], P = PLOTS[i], pl = PLANTS[p.type] || null;
    if (!p.open) {
      const price = plotPrice();
      if (S.coins < price) { nope("A new plot costs " + fmtInt(price) + " coins. You have " + fmtInt(S.coins) + "."); return; }
      coinsAdd(-price);
      openPlot(i, false);
      floatAt("-" + fmtInt(price), P.x, 0.8, P.z, "plain");
      ui.call("NEW PLOT!", "Plant something in it", "good");
      hints.progressed();
      return;
    }
    if (p.type < 0) {
      if (S.seeds[S.sel] <= 0) { // the chosen packet is empty: take the best one you have
        let best = -1;
        for (let t = 7; t >= 0; t--) if (S.seeds[t] > 0) { best = t; break; }
        if (best < 0) { nope(S.coins >= CHEAPEST ? "No seeds! Buy some at the SEED SHACK." : "No seeds left. Sell your plants to get coins!"); return; }
        S.sel = best;
      }
      const t = S.sel;
      S.seeds[t]--; p.type = t; p.t = 0; p.ripe = false;
      S.planted++;
      SND("plant", P.x / 8);
      A("eat");
      FX("dust", P.x, SOIL_Y, P.z, 0.5);
      floatAt(PLANTS[t].short + " planted!", P.x, 0.7, P.z, "plain");
      if (platypus.trick) { try { platypus.trick("bow"); } catch (e) { /* no such trick */ } }
      hints.progressed();
      return;
    }
    if (!p.ripe) {
      if (S.can > 0) {
        S.can--; p.t = pl.grow; ripen(i);
        SND("can");
        FX("sparkle", v1.set(P.x, 0.6, P.z), 0xffd84d, 18);
        floatAt("Golden Can! (" + S.can + " left)", P.x, 1.0, P.z, "plain");
        return;
      }
      const left = Math.ceil((pl.grow - p.t) / (S.sprinkler ? 1.5 : 1));
      floatAt("Growing… " + left + " s", P.x, 0.9, P.z, "plain");
      SND("nope");
      return;
    }
    // harvest
    S.stock[p.type]++; S.harvested++;
    floatAt("+1 " + pl.short, P.x, 1.0, P.z, "plain");
    p.type = -1; p.t = 0; p.ripe = false;
    SND("wheee", P.x / 8);
    FX("sparkle", v1.set(P.x, 0.5, P.z), 0xb8ff9a, 14);
    FX("confetti", v1.set(P.x, 0.4, P.z), v2.set(0, 1, 0), 18, SOIL_Y);
    if (S.harvested === 1) ui.call("HARVESTED!", "Now sell it at the stall", "good");
    hints.progressed();
  }
  function ripen(i) {
    const p = S.plots[i], P = PLOTS[i];
    p.ripe = true;
    SND("ripe", p.type, P.x / 8);
    FX("sparkle", v1.set(P.x, 0.8, P.z), 0xfff2a0, 10);
  }
  function pickWant() {
    // a plant you HAVE, weighted toward your cheapest (each step up the price list halves the chance)
    let tot = 0;
    for (let t = 0, w = 1; t < 8; t++) if (S.stock[t] > 0) { tot += w; w *= 0.5; }
    if (tot <= 0) return -1;
    let r = Math.random() * tot;
    for (let t = 0, w = 1; t < 8; t++) if (S.stock[t] > 0) { r -= w; if (r <= 0) return t; w *= 0.5; }
    for (let t = 7; t >= 0; t--) if (S.stock[t] > 0) return t;
    return -1;
  }
  function frontReady() { const c = Q[0]; return c && !c.moving && c.slot === 0 ? c : null; }
  function sell() {
    const c = frontReady();
    if (!c) { nope(stockN() > 0 ? "Wait a moment - a customer is coming!" : "Nothing to sell yet. Harvest a ripe plant first!"); return; }
    if (c.want < 0 || S.stock[c.want] <= 0) c.want = pickWant();
    if (c.want < 0) { nope("You have no plants to sell. Harvest a ripe one first!"); return; }
    const t = c.want, pl = PLANTS[t];
    S.stock[t]--; coinsAdd(pl.sell); S.sold++;
    c.carry = t; c.want = -1; c.leaving = true;
    Q.shift();
    for (let i = 0; i < Q.length; i++) moveToSlot(Q[i], i);
    c.hop();
    lastCust = c.i;
    c.go(lay.exit.x, lay.exit.z, undefined, (cc) => { cc.active = false; cc.carry = -1; cc.leaving = false; });
    // the crazy line (never the same line twice in a row)
    const L = LINES[t];
    let line = L[(Math.random() * L.length) | 0];
    if (line === lastLine) line = L[(L.indexOf(line) + 1) % L.length];
    lastLine = line;
    ctx.setSpeaker(null);
    ui.say(line, { who: c.name, passive: true }); // passive: never swallows the next E / action-button tap
    SND("sale", lay.stall.x / 8); A("payout", 3);
    floatAt("+" + fmtInt(pl.sell), c.x, c.head + 0.3, c.z, "coin");
    FX("coinSparkle", v1.set(c.x, c.head * 0.6, c.z));
    if (platypus.celebrate && S.sold % 4 === 1) { try { platypus.celebrate(); } catch (e) { /* fine */ } }
    hints.progressed();
  }
  function caseAct() {
    if (S.coins >= WIN_PRICE) { buyWin(); return; }
    nope("YOUR WIN costs " + fmtInt(WIN_PRICE) + " coins. You need " + fmtInt(WIN_PRICE - S.coins) + " more!");
    FX("sparkle", v1.set(lay.case.x, 1.4, lay.case.z), 0xffd84d, 8);
  }

  // ---------------------------------------------------------------- customers
  function moveToSlot(c, i) {
    c.slot = i;
    const s = lay.queue[Math.min(i, lay.queue.length - 1)];
    c.go(s.x, s.z, faceYaw());
  }
  function spawnCustomer() {
    const free = [];
    for (const c of people.list) if (!c.active) free.push(c);
    if (!free.length) return;
    let c = free[(Math.random() * free.length) | 0];
    if (c.i === lastCust && free.length > 1) c = free[(free.indexOf(c) + 1) % free.length];
    c.active = true; c.carry = -1; c.want = -1; c.leaving = false;
    c.place(lay.entry.x, lay.entry.z, Math.atan2(lay.queue[0].x - lay.entry.x, lay.queue[0].z - lay.entry.z));
    Q.push(c);
    moveToSlot(c, Q.length - 1);
    SND("arrive", lay.stall.x / 10);
  }
  function updateCustomers(dt) {
    const every = CUSTOMER_EVERY[S.sign ? 1 : 0], max = QUEUE_MAX[S.sign ? 1 : 0];
    if (stockN() > 0 && Q.length < max) {
      custT += dt;
      if (custT >= every) { custT = 0; spawnCustomer(); }
    } else custT = Math.min(every, custT + dt);
    const c = frontReady();
    if (c && c.want < 0 && stockN() > 0) c.want = pickWant();
    if (c && c.want >= 0 && S.stock[c.want] <= 0) c.want = pickWant();
  }

  // ---------------------------------------------------------------- the shop (the SEED SHACK)
  function shopItems() {
    const items = [];
    const can = S.coins >= WIN_PRICE;
    items.push({ id: "win", name: "BUY YOUR WIN", icon: "\u{1F3C6}", price: WIN_PRICE, state: can ? "buy" : "locked",
      desc: "Win the garden! Score = plants you keep", tag: can ? "YOU CAN BUY IT!" : "Need " + fmtInt(WIN_PRICE - S.coins) + " more" });
    for (let t = 0; t < 8; t++) {
      const P = PLANTS[t];
      items.push({ id: "seed" + t, name: P.name + " seed", icon: P.icon, price: P.seed, state: "buy",
        desc: "Grows in " + P.grow + " s, sells for " + fmtInt(P.sell), tag: S.seeds[t] > 0 ? "You have " + S.seeds[t] : "" });
    }
    if (S.nPlots < 12) items.push({ id: "plot", name: "New plot", icon: "\u{1F7EB}", price: plotPrice(), state: "buy", desc: "One more place to grow plants", tag: S.nPlots + " / 12 plots" });
    const E = EXTRAS;
    items.push({ id: "sprinkler", name: E.sprinkler.name, icon: E.sprinkler.icon, price: E.sprinkler.price, state: S.sprinkler ? "owned" : "buy", desc: E.sprinkler.desc });
    items.push({ id: "sign", name: E.sign.name, icon: E.sign.icon, price: E.sign.price, state: S.sign ? "owned" : "buy", desc: E.sign.desc });
    items.push({ id: "can", name: E.can.name, icon: E.can.icon, price: E.can.price, state: "buy", desc: E.can.desc, tag: S.can > 0 ? S.can + " uses left" : "" });
    return items;
  }
  function onBuy(id) {
    let ok = false;
    if (id === "win") {
      if (S.coins >= WIN_PRICE) { ok = true; G.after(0.35, () => { if (step === "shop") buyWin(); }); }
    } else if (id.startsWith("seed")) {
      const t = +id.slice(4), P = PLANTS[t];
      if (P && S.coins >= P.seed) { coinsAdd(-P.seed); S.seeds[t]++; S.sel = t; ok = true; }
    } else if (id === "plot") {
      const i = nextPlotIdx(), price = plotPrice();
      if (i >= 0 && S.coins >= price) { coinsAdd(-price); openPlot(i, false); ok = true; }
    } else if (id === "sprinkler") {
      if (!S.sprinkler && S.coins >= EXTRAS.sprinkler.price) { coinsAdd(-EXTRAS.sprinkler.price); S.sprinkler = true; ok = true; ui.call("SPRINKLER!", "Everything grows faster", "good"); }
    } else if (id === "sign") {
      if (!S.sign && S.coins >= EXTRAS.sign.price) { coinsAdd(-EXTRAS.sign.price); S.sign = true; ok = true; ui.call("FANCY SIGN!", "More customers!", "good"); }
    } else if (id === "can") {
      if (S.coins >= EXTRAS.can.price) { coinsAdd(-EXTRAS.can.price); S.can += 3; ok = true; }
    }
    if (ok) hints.progressed();
    syncHud();
    return { ok, coins: S.coins, items: shopItems() };
  }
  function openShop() {
    if (step !== "play") return;
    hardStop();
    step = "shop";
    player.enabled = false; player.stop();
    ui.setAction(null);
    A("doorOpen");
    ui.openShop({ title: "SEED SHACK", coins: S.coins, items: shopItems(), readyLabel: "Back to the garden", onBuy, onReady: () => { if (step === "shop") play(); } });
    // the shop's own line says "press READY", but this shop's button reads "Back to the garden"
    ui.setObjective("Buy seeds, plots and gadgets", ctx.touch ? "tap a card" : "1-9 buy · R = back");
  }

  // ---------------------------------------------------------------- HUD + goals
  let goalNow = "";
  const goalPt = { x: 0, y: 0, z: 0 };
  function setBeaconFor(key) {
    let x = 0, z = 0, y = 0.4, show = true;
    const L = lay;
    if (key === "case" || key === "save") { x = L.case.x; z = L.case.z; y = 1.9; show = key === "case"; }
    else if (key === "sell") { const c = Q[0]; x = c ? c.x : L.stall.x; z = c ? c.z : L.stall.z; y = (c ? c.head : 1) + 0.6; }
    else if (key === "shack") { x = L.shack.x; z = L.shack.z; y = 2.9; }
    else if (key === "harvest" || key === "plant" || key === "plot") {
      let i = -1;
      for (let k = 0; k < 12; k++) { const p = S.plots[k]; if (key === "harvest" ? p.type >= 0 && p.ripe : key === "plant" ? p.open && p.type < 0 : !p.open && k === nextPlotIdx()) { i = k; break; } }
      if (i < 0) show = false; else { x = PLOTS[i].x; z = PLOTS[i].z; y = key === "plot" ? 1.6 : 1.1; }
    } else show = false;
    if (!show) { if (beacon && beacon.remove) beacon.remove(); beacon = null; return; }
    if (beacon && beaconAt.x === x && beaconAt.y === y && beaconAt.z === z) return;
    beaconAt.x = x; beaconAt.y = y; beaconAt.z = z;
    if (beacon && beacon.set) beacon.set(x, y, z);
    else beacon = FX("beacon", x, y, z, key === "case" ? 0xffd84d : 0x9be07a) || null;
  }
  function goals() {
    const ripe = S.plots.some((p) => p.ripe), empty = S.plots.some((p) => p.open && p.type < 0), growing = S.plots.some((p) => p.type >= 0 && !p.ripe);
    const st = stockN(), seeds = seedN();
    const prog = fmtInt(S.coins) + " / " + fmtInt(WIN_PRICE) + " coins";
    let key, text, keys, a, b;
    const tap = ctx.touch ? "tap it" : "click it / E";
    if (S.coins >= WIN_PRICE) {
      key = "case"; text = "BUY YOUR WIN at the gold case!"; keys = tap;
      a = "Tap the golden case at the back of the garden to buy your win!"; b = "Your leaderboard score = the plants you still have when you buy your win. Grow more first, or win now!";
    } else if (st > 0 && Q.length > 0) {
      const c = frontReady();
      key = "sell"; text = c ? "Sell to " + c.name + (c.name.length > 13 ? "" : " at the stall") : "A customer is coming to the stall"; keys = tap;
      a = "Tap the customer at the MARKET stall to sell them a plant."; b = "Customers pay coins for your cursed plants. Tap the stall!";
    } else if (ripe) {
      key = "harvest"; text = "Harvest it! Tap the ripe plant"; keys = tap;
      a = "A plant is ripe - it wiggles and has a gold ring. Tap it to harvest!"; b = "Tap the wiggling plant with the gold ring.";
    } else if (empty && seeds > 0) {
      key = "plant"; text = S.planted === 0 ? "Tap a plot to plant a seed" : "Plant a seed in the empty plot"; keys = tap;
      a = "Tap a brown soil plot to plant a seed."; b = "Your seeds are on the buttons. Tap an empty plot to plant one!";
    } else if (empty && seeds === 0 && S.coins >= CHEAPEST && !growing) {
      key = "shack"; text = "Buy seeds at the SEED SHACK"; keys = tap;
      a = "Tap the SEED SHACK to buy more seeds."; b = "No seeds left! The SEED SHACK sells them.";
    } else if (st > 0) {
      key = "sell"; text = "Sell it to a customer at the stall"; keys = "";
      a = "Customers come to the MARKET stall when you have plants to sell."; b = "Wait at the stall - a customer is on the way.";
    } else if (growing && S.sold === 0) {
      key = "wait"; text = "Let it grow… or plant more!"; keys = "";
      a = "Plants grow by themselves. When the ring is full, harvest them!"; b = "Watch the green ring around the plant fill up.";
    } else if (empty && seeds === 0 && S.coins >= CHEAPEST) {
      key = "shack"; text = "Buy seeds at the SEED SHACK"; keys = tap;
      a = "Tap the SEED SHACK to buy more seeds."; b = "Empty plots! Buy seeds at the SEED SHACK.";
    } else {
      key = "save"; text = "Save up: " + prog; keys = "";
      a = "Grow, harvest, sell. Better seeds sell for much more!"; b = "Buy better seeds and more plots at the SEED SHACK to earn faster.";
    }
    return { key, text, keys, a, b };
  }
  let goalTextShown = "";
  function updateGoals() {
    const g = goals();
    const txt = g.text;
    if (g.key !== goalNow || txt !== goalTextShown) {
      if (g.key !== goalNow) {
        hints.set(g.a, g.b);
        // the first time the win is affordable: say so, and what the leaderboard counts (the plants you still have)
        if (g.key === "case" && !S.toldWin) { S.toldWin = true; ui.call("YOU CAN BUY YOUR WIN!", "Plants you still have then = your score", "good"); }
      }
      goalNow = g.key; goalTextShown = txt;
      objKey = g.key + "|" + txt;
      hints.objective(objKey, txt, g.keys);
    }
    setBeaconFor(g.key);
  }
  function syncHud() {
    if (S.coins !== coinsShown) {
      coinsShown = S.coins;
      ui.setCoins(S.coins);
      ui.setExcitement(clamp(S.coins / WIN_PRICE, 0, 1), "YOUR WIN " + fmtInt(S.coins) + " / " + fmtInt(WIN_PRICE));
      const mi = Math.round(clamp(0.15 + 0.85 * (S.coins / WIN_PRICE), 0, 1) * 10) / 10;
      if (mi !== musI) { musI = mi; M("setIntensity", mi); }
    }
    const np = nextPlotIdx(), pp = plotPrice();
    garden.setPriceTag(np, pp, S.coins >= pp);
    const n = owned();
    if (n !== armyN) { armyN = n; ui.setArmy(n, "Plants"); }
    // the seed packets on the trick buttons (keys 1-8)
    let key = "";
    for (let t = 0; t < 8; t++) key += S.seeds[t] + (t === S.sel ? "*" : "") + ",";
    if (key !== trickKey) {
      trickKey = key;
      const list = [];
      for (let t = 0; t < 8; t++) list.push(S.seeds[t] > 0 ? { label: PLANTS[t].short + " x" + S.seeds[t] } : null);
      const any = list.some((x) => x);
      ui.setTricks(any ? list : null);
      if (any) for (let t = 0; t < 8; t++) if (list[t]) ui.setTrickState(t, { want: t === S.sel });
    }
  }
  let actLabel = null;
  function updateAction() {
    const t = player.walking ? null : nearAt();
    let label = null;
    if (t) {
      if (t.kind === "plot") {
        const p = S.plots[t.i];
        if (!p.open) label = "Buy this plot (" + fmtInt(plotPrice()) + ")";
        else if (p.type < 0) label = seedN() > 0 ? "Plant " + PLANTS[S.seeds[S.sel] > 0 ? S.sel : bestSeed()].name : null;
        else if (p.ripe) label = "Harvest " + PLANTS[p.type].name;
        else if (S.can > 0) label = "Golden Can: grow it now!";
      } else if (t.kind === "shack") label = "Seed Shack";
      else if (t.kind === "stall") { const c = frontReady(); if (c && c.want >= 0) label = "Sell " + PLANTS[c.want].short + " to " + c.name; }
      else if (t.kind === "case") label = S.coins >= WIN_PRICE ? "BUY YOUR WIN!" : null;
    }
    if (label !== actLabel) { actLabel = label; ui.setAction(label, "E"); }
    nearT = t;
  }
  function bestSeed() { for (let t = 7; t >= 0; t--) if (S.seeds[t] > 0) return t; return 0; }

  // ---------------------------------------------------------------- plants on screen (instances, rings)
  function drawPlants(t) {
    const P = garden.plants;
    P.begin();
    const sing = winT >= 0 && landed;
    for (let i = 0; i < 12; i++) {
      const p = S.plots[i], X = PLOTS[i];
      if (p.type < 0) { garden.rings.set(i, p.open ? 0 : -1, 0xffffff); continue; }
      const dur = PLANTS[p.type].grow, f = clamp(p.t / dur, 0, 1);
      let s;
      if (p.ripe) s = 1 + Math.sin(t * 7 + i) * 0.04;
      else { const e = 1 - (1 - f) * (1 - f); s = 0.22 + 0.78 * e; }
      P.put(p.type, X.x, SOIL_Y, X.z, s * 1.3, 0, sing ? 1 : p.ripe ? 0.85 : 0.05);
      garden.rings.set(i, p.ripe ? 1 : Math.round(f * 60) / 60, p.ripe ? 0xffc83a : 0x58d68c);
    }
    // the stock on the bench, cheapest first
    let k = 0;
    const L = lay;
    for (let tt = 0; tt < 8 && k < 12; tt++) for (let n = 0; n < S.stock[tt] && k < 12; n++, k++) {
      const sl = L.slots[k];
      P.put(tt, sl.x, L.benchY, sl.z, 0.5, 0, sing ? 1 : 0.35);
    }
    // plants carried home, and the plant the front customer wants (floating over their head)
    for (const c of people.list) {
      if (!c.active) continue;
      if (c.carry >= 0) { c.carryAt(v1); P.put(c.carry, v1.x, v1.y, v1.z, 0.5, c.yaw, 1); }
      else if (c === Q[0] && c.want >= 0 && !c.moving) {
        const bob = Math.sin(t * 3) * 0.05;
        v1.set(0, c.head + 0.3 + bob, 0).applyQuaternion(c.group.quaternion).add(c.group.position); // over the (tilted) head
        P.put(c.want, v1.x, v1.y, v1.z, 0.45, Math.sin(t * 1.5) * 0.4, 0.6);
      }
    }
    P.end();
  }

  // ---------------------------------------------------------------- beats
  function hardStop() {
    G.bump();
    walkGen++;
    if (ui.shopOpen) ui.closeShop();
    ui.setAction(null); actLabel = null;
    if (beacon && beacon.remove) beacon.remove();
    beacon = null; beaconAt.x = beaconAt.y = beaconAt.z = NaN;
  }
  function start() {
    const g = G.gen;
    cinema.titleCard({ kicker: "MINIGAME 10", title: meta.title }, () => { if (G.alive(g) && step === "intro") intro(); });
  }
  function F(v) { const a = camera.aspect || 1.78; if (a >= 1.3) return v; return Math.min(80, (2 * Math.atan((Math.tan((v * PI) / 360) * 1.3) / a) * 180) / PI); }
  function intro() {
    hardStop();
    step = "intro";
    ui.showHud(false);
    player.enabled = false;
    camMine = false;
    lay = garden.layout(window.innerWidth / Math.max(1, window.innerHeight) < 0.95 ? "tall" : "wide");
    player.teleport(0, 1.0, PI);
    M("play", "garden", { intensity: 0.15 }); musI = 0.1;
    const L = lay, g = G.gen;
    const tall = L.kind === "tall";
    cinema.play([
      { shot: { pos: [L.case.x + (tall ? 1.5 : 2.6), 2.4, L.case.z + 4.6], look: [L.case.x, 1.3, L.case.z], fov: F(40), to: { pos: [L.case.x + (tall ? 0.6 : 1.2), 2.0, L.case.z + 3.6] }, dur: 4, ease: "inOut" }, hold: false },
      { fade: "clear", dur: 0.9 },
      { caption: "This golden case holds YOUR WIN. It costs 40,000 coins.", dur: 3.2, narr: true },
      { shot: { pos: [0, 4.6, 5.6], look: [0, 0.2, -1.2], fov: F(46), to: { pos: [0.8, 5.4, 6.4] }, dur: 3.6, ease: "inOut" }, hold: false },
      { call: () => { platypus.celebrate && platypus.celebrate(); } },
      { caption: "You have seeds. They grow into CURSED PLATYPUS PLANTS.", dur: 3.4, narr: true },
      { shot: { pos: [L.stall.sell.x + (tall ? 2.5 : -1.5), 3.2, L.stall.sell.z + 4.4], look: [L.stall.x, 0.9, L.stall.z], fov: F(44), dur: 3.2, ease: "inOut" }, hold: false },
      { caption: "Sell them at the market. Save up. BUY YOUR WIN!", dur: 3.2, narr: true },
    ], { skippable: true, release: 0, onDone: () => { if (G.alive(g) && step === "intro") play(); } });
  }
  function play() {
    hardStop();
    step = "play";
    if (cinema.faded > 0.5) cinema.fade("clear", 0.5);
    ui.hideVictory && ui.hideVictory();
    ui.showHud(true);
    ui.setAbilities({ jump: false });
    ctx.setPointerMode("tap");
    hideStick();
    ctx.setSpeaker(null);
    player.enabled = true;
    player.maxSpeed = 3.6;
    takeCam();
    if (music && music.state !== "garden" && music.pending !== "garden") M("play", "garden", { intensity: Math.max(0.15, musI) });
    hints.clear(); // the shop wrote the objective line itself: repaint ours
    coinsShown = -1; armyN = -1; trickKey = ""; goalNow = ""; goalTextShown = "";
    syncHud();
    updateGoals();
  }
  function buyWin() {
    if (S.coins < WIN_PRICE || (step !== "play" && step !== "shop")) return;
    coinsAdd(-WIN_PRICE);
    win();
  }
  function win() {
    if (step === "done" || step === "boot" || step === "win") return;
    hardStop();
    step = "win";
    S.final = owned();
    ctx.mg.setScore(S.final);
    player.enabled = false; player.stop();
    ui.setObjective(null); ui.setTricks(null);
    camMine = false;
    const L = lay, g = G.gen;
    // stand the platypus in front of the case to watch
    const T = L.trophy;
    player.teleport(T.x - 1.5, T.z + 1.05, PI * 0.8);
    winT = 0; dropT = -1; landed = false; garden.trophy.visible = false;
    garden.setPriceTag(-1); // the next plot's floating price tag must not sit in front of the trophy
    SND("caseOpen");
    M("setIntensity", 1);
    cinema.play([
      { shot: { pos: [T.x + 1.4, 2.6, T.z + 6.4], look: [(T.x + L.case.x) / 2, 1.3, T.z], fov: F(46), to: { pos: [T.x + 0.9, 3.2, T.z + 7.6] }, dur: 5.5, ease: "inOut" }, hold: false },
      { wait: 1.1 },
      { call: () => { if (G.alive(g)) { dropT = 0; garden.trophy.visible = true; } } },
      { until: () => landed, max: 3 },
      { wait: 0.6 },
      { caption: S.final > 0 ? "Every plant in the garden sings! You kept " + S.final + " plant" + (S.final === 1 ? "" : "s") + "." : "The whole garden cheers!", dur: 2.6, narr: true },
      { wait: 0.4 },
    ], { skippable: true, release: null, onSkip: () => { finishWinPose(); }, onDone: () => endCard() });
  }
  function finishWinPose() {
    garden.setLid(1); garden.trophy.visible = true; dropT = 99;
    if (!landed) land();
  }
  function land() {
    landed = true;
    const T = garden.trophy.position;
    garden.trophy.position.y = LAWN_Y;
    SND("whumpf"); SND("choir");
    A("victory");
    if (cinema.shake) cinema.shake(0.28, 0.6);
    FX("slam", T.x, T.z, 2.6, 0xffd84d, LAWN_Y);
    FX("confetti", v1.set(T.x, 2.2, T.z), v2.set(0, 1, 0), 70, LAWN_Y);
    FX("sparkle", v1.set(T.x, 2.0, T.z), 0xffd84d, 24);
    if (platypus.celebrate) { try { platypus.celebrate(); } catch (e) { /* fine */ } }
  }
  function endCard() {
    if (ended) return;
    ended = true;
    step = "done";
    const n = S.final === null ? owned() : S.final;
    cinema.endCard("YOU BOUGHT YOUR WIN.", { hold: 3, sub: "MINIGAME 10 COMPLETE — " + n + " plant" + (n === 1 ? "" : "s") }, () => ctx.complete());
  }
  function gameOver() {
    hardStop();
    step = "over";
    player.enabled = false; player.stop();
    ui.setAction(null);
    ui.showGameOver({ title: "OUT OF SEEDS AND COINS!", sub: "Nothing to plant and nothing to sell. Let's start the garden again!", retry: "Start again" }, (retry) => {
      if (!retry) return;
      ctx.mg.retry();
      resetRun();
      player.teleport(0, 1.0, PI);
      play();
    });
  }

  // ---------------------------------------------------------------- per frame
  // tap mode has no move stick, but the engine keeps its resting ring in the corner on touch: park it off screen
  // (ui.setStick, as M9 does; redone now and then because a resize / blur re-homes it)
  let stickT = 0;
  function hideStick() { if (ctx.touch) ui.setStick(false, -400, -400, 0, 0); stickT = 1; }
  function update(dt, t) {
    if (step === "boot") return;
    if (ctx.touch && (step === "play" || step === "shop")) { stickT -= dt; if (stickT <= 0) hideStick(); }
    hints.tick(dt);
    if (people) people.update(dt, t);
    if (step === "play" || step === "shop") {
      const grow = dt * (S.sprinkler ? 1.5 : 1);
      for (let i = 0; i < 12; i++) {
        const p = S.plots[i];
        if (p.type < 0 || p.ripe) continue;
        p.t += grow;
        if (p.t >= PLANTS[p.type].grow) ripen(i);
      }
      updateCustomers(dt);
      statT -= dt;
      if (statT <= 0) {
        statT = 0.2;
        syncHud();
        if (step === "play") updateGoals();
        if (ui.shopOpen) ui.updateShop({ coins: S.coins });
        // the bankrupt case: nothing to plant, grow, sell or buy
        if (S.coins < CHEAPEST && seedN() === 0 && owned() === 0) { S.brokeT += 0.2; if (S.brokeT > 1.6) gameOver(); }
        else S.brokeT = 0;
      }
      if (step === "play") updateAction();
    }
    if (step === "win" && winT >= 0) {
      winT += dt;
      garden.setLid(clamp(winT / 0.9, 0, 1));
      if (dropT >= 0 && dropT < 50 && !landed) {
        dropT += dt;
        const T = garden.trophy;
        const y = 11 - 0.5 * 26 * dropT * dropT;
        T.position.y = Math.max(LAWN_Y, y);
        T.rotation.y = dropT * 2.5;
        if (y <= LAWN_Y) { T.rotation.y = 0; land(); }
      }
    }
    drawPlants(t);
    updateCam(dt);
  }

  // ---------------------------------------------------------------- input
  function onTap(sx, sy) {
    if (step === "shop") { ui.closeShop(); play(); }
    if (step !== "play" || cinema.playing) return;
    const p = pickAt(sx, sy);
    if (!p.kind) return;
    if (p.kind === "ground") FX("sparkle", v1.set(p.x, LAWN_Y + 0.1, p.z), 0xffffff, 4);
    goTo(p);
  }
  function onAction(name) {
    if (step !== "play") return name === "jump";
    if (name === "interact" || name === "jump") {
      const t = nearAt();
      if (t) doAt(t);
      return true;
    }
    if (name.startsWith("trick")) {
      const i = +name.slice(5) - 1;
      if (i >= 0 && i < 8) {
        if (S.seeds[i] > 0) { S.sel = i; trickKey = ""; syncHud(); ui.flashTrick && ui.flashTrick(i, true); ui.hint(PLANTS[i].name + " seeds picked", 1.4); }
        else nope("You have no " + PLANTS[i].name + " seeds.");
      }
      return true;
    }
    return false;
  }

  // ---------------------------------------------------------------- exit + tests
  function exit() {
    hardStop();
    step = "boot";
    hints.clear();
    if (garden) { garden.detachHat(); garden.trophy.visible = false; garden.setLid(0); garden.plants.begin(); garden.plants.end(); }
    if (people) people.reset();
    Q.length = 0;
    camMine = false;
    ctx.setPointerMode(null);
    ctx.releaseCamera(0);
    ui.setTricks(null);
    ui.setExcitement(null);
    ui.setArmy(null);
    ui.setCoins(null);
  }
  function placeQueueNow(n) {
    for (let k = 0; k < n; k++) {
      spawnCustomer();
      const c = Q[Q.length - 1], s = lay.queue[Math.min(Q.length - 1, lay.queue.length - 1)];
      c.place(s.x, s.z, faceYaw());
    }
  }
  function skipTo(name) {
    if (step === "boot") return false;
    if (name === "intro") { if (cinema.playing) cinema.skip(); intro(); return true; }
    if (cinema.playing && step === "intro") { cinema.skip(); }
    if (name === "play") { if (step === "intro") { if (!cinema.playing) play(); } else play(); return true; }
    if (step === "intro" || step === "over") play();
    if (name === "plant") { for (let i = 0; i < 12; i++) { const p = S.plots[i]; if (p.open && p.type < 0) { p.type = Math.min(7, i % 3); p.t = 0; p.ripe = false; S.planted++; } } play(); return true; }
    if (name === "ripe") { for (let i = 0; i < 12; i++) { const p = S.plots[i]; if (p.type >= 0 && !p.ripe) { p.t = PLANTS[p.type].grow; ripen(i); } } play(); return true; }
    if (name === "sell") { S.stock[0] += 2; S.stock[2] += 1; play(); if (!Q.length) placeQueueNow(1); return true; }
    if (name === "shop") { if (step !== "play") play(); openShop(); return true; }
    if (name === "rich") { coinsAdd(Math.max(0, WIN_PRICE - S.coins) + 250); play(); return true; }
    if (name === "busy") {
      // the busiest garden: every plot open and full, 12 on the bench, five customers, one leaving with a plant
      S.sign = true;
      for (let i = 0; i < 12; i++) openPlot(i, true);
      for (let i = 0; i < 12; i++) { const p = S.plots[i]; p.type = 7 - (i % 4); p.t = i % 2 ? PLANTS[p.type].grow : PLANTS[p.type].grow * 0.6; p.ripe = i % 2 === 1; }
      for (let t = 4; t < 8; t++) S.stock[t] = 3;
      play();
      people.reset(); Q.length = 0;
      placeQueueNow(5);
      return true;
    }
    if (name === "broke") {
      for (let t = 0; t < 8; t++) { S.seeds[t] = 0; S.stock[t] = 0; }
      for (const p of S.plots) { p.type = -1; p.ripe = false; p.t = 0; }
      S.coins = 0; coinsShown = -1;
      play();
      return true;
    }
    if (name === "win") { if (S.coins < WIN_PRICE) coinsAdd(WIN_PRICE - S.coins); buyWin(); return true; }
    if (name === "done") { if (step !== "win" && step !== "done") win(); if (cinema.playing) cinema.skip(); else endCard(); return true; }
    return false;
  }
  function state() {
    const c = Q[0];
    return {
      step, coins: S.coins, seeds: S.seeds.slice(), stock: S.stock.slice(), sel: S.sel, owned: owned(), nPlots: S.nPlots,
      plots: S.plots.map((p) => (p.open ? (p.type < 0 ? "empty" : p.ripe ? "ripe" + p.type : "grow" + p.type) : "locked")),
      sprinkler: S.sprinkler, sign: S.sign, can: S.can, sold: S.sold, planted: S.planted, harvested: S.harvested, earned: S.earned,
      queue: Q.length, front: c ? { name: c.name, want: c.want, ready: !c.moving && c.slot === 0 } : null,
      goal: goalNow, near: nearT ? nearT.kind : null, layout: lay ? lay.kind : null, final: S.final, landed, ended,
      walking: player.walking, plotPrice: plotPrice(), hat: !!garden && !!garden.hat.parent, camMine,
    };
  }

  return {
    build, enter, start, update, exit, onAction, onTap, onPointerMove() {}, skipTo, win, state, STEPS,
  };
}
