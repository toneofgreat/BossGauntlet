// mg4.js - MINIGAME 4 "EVERY BEAST AND GOD" (MINIGAMES.md Part B M4, STORY5.md): make every beast and god in the
// universe a platypus. THE CLOUD ARENA (mg4-arena.js): a floating island of giant cushions in deep space. Five beings
// arrive one by one (mg4-beasts.js); each has a TRANSFORM METER (the boss bar filling UP to "turned") that only zap hits
// IN ITS OPEN WINDOW feed (the weak spot GLOWS, a sparkle marks it, a chime says "now"):
//   1 THE THUNDER DRAGON  circles, swoops along a red line (dodge), lands + roars: its belly glows 4 s. 30 hits.
//   2 THE STAR KRAKEN     in the pool: tentacles slam on red circles; a slammed tip sticks 3 s, glowing. 8 tips x 4.
//   3 GORBO               walks, STOMPS (shock ring: JUMP it); his toe gems glow 3 s. 4 stomps x 8.
//   4 THE SKY KING        drops lightning circles in patterns, then comes down with his crown sparking: a BURST next to
//                         him knocks him down for 4 s (zap him). 3 knockdowns x 10.
//   5 THE TIME GODDESS    slow-time bubbles (inside: 40 % speed and the zap is frozen); her hourglass flips every 6 s
//                         and glows 2.5 s. 6 flips x 6.
// Each one turned: swirls + a dissolve -> the shared king-variant platypus ("mgKing") puffs in, wearing its signature
// item, bows, floats up to its cloud seat (then sits there as a big crowd platypus with the item).
// Finale: THE PARADE - 60 little beasts stampede round the rim; BURST (cooldown 3 s) turns everything within 6.5 m.
// "EVERY BEAST AND GOD IS A PLATYPUS." Board: time (the run clock). Hearts 6; a checkpoint per being (its meter
// goes back to its last full quarter). Assist after 3 tries: longer tells, longer windows.
// House style: STEPS + skipTo, hardStop() at the top of every beat starter, gen guards (createGen) on every timer.
import { createTransformKit } from "./kit-transform.js";
import { createHints, createGen, sharedKing } from "./mgkit.js";
import { createArena, seatPos, ISLAND_R, POOL_R, SEAT_Y } from "./mg4-arena.js";
import { createBeasts } from "./mg4-beasts.js";
import { createMg4Sound } from "./mg4-sound.js";

export const meta = { n: 4, title: "EVERY BEAST AND GOD", kicker: "MINIGAME 4", board: "time" };

const STEPS = ["intro", "dragon", "kraken", "gorbo", "skyking", "goddess", "parade", "finale", "done"];
const PI = Math.PI, TAU = PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const wrap = (a) => { a = (a + PI) % TAU; if (a < 0) a += TAU; return a - PI; };
const START = { x: 0, z: -11.5, yaw: 0 };
const BEINGS = [
  { id: "dragon", name: "THE THUNDER DRAGON", total: 30, windows: 3, tint: 0x4a6fd0, paint: 0xffd75a, size: 4.3, glow: 0xffe066, r: 1.6,
    say: "ROOOAR! I am THUNDER itself!", who: "Thunder Dragon", sub: "Zap its belly when it GLOWS",
    turned: "THE THUNDER DRAGON IS A PLATYPUS!" },
  { id: "kraken", name: "THE STAR KRAKEN", total: 32, windows: 8, tint: 0x8a56d8, paint: 0xffe680, size: 4.0, glow: 0xfff2a0, r: 0.9,
    say: "Blub. BLUB! Eight arms. Eight SLAMS.", who: "Star Kraken", sub: "Zap the glowing tentacle tips",
    turned: "THE STAR KRAKEN IS A PLATYPUS!" },
  { id: "gorbo", name: "GORBO THE SPACE BEAST", total: 32, windows: 4, tint: 0x4fb08a, paint: 0x7ff4ff, size: 4.8, glow: 0x7ff4ff, r: 1.4,
    say: "GORBO STOMP! GORBO STOMP STOMP!", who: "Gorbo", sub: "Jump the stomp ring, zap the glowing toes",
    turned: "GORBO IS A PLATYPUS! (GORBO HAPPY)" },
  { id: "skyking", name: "THE SKY KING", total: 30, windows: 3, tint: 0xe9eeff, paint: 0xffd24a, size: 3.9, glow: 0x9ff6ff, r: 1.4,
    say: "WHO DARES CLIMB TO MY SKY? Feel my LIGHTNING!", who: "The Sky King", sub: "BURST next to him when his crown sparks",
    turned: "THE SKY KING IS A PLATYPUS!" },
  { id: "goddess", name: "THE TIME GODDESS", total: 36, windows: 6, tint: 0xb9a2ff, paint: 0xffc640, size: 3.9, glow: 0xffc640, r: 1.2,
    say: "Tick... tock... Time itself bends for me, little one.", who: "The Time Goddess", sub: "Zap the hourglass when it glows",
    turned: "THE TIME GODDESS IS A PLATYPUS!" },
];
const PARADE_N = 60;

export function createLevel(ctx) {
  const { THREE, player, platypus, cam, ui, cinema } = ctx;
  const audio = ctx.audio, music = ctx.music, ab = ctx.abilities, health = ctx.health, checkpoint = ctx.checkpoint;
  function A(name, a, b, c, d) { const f = audio && audio[name]; if (typeof f !== "function") return undefined; try { return f.call(audio, a, b, c, d); } catch (e) { return undefined; } }
  function FX(name, a, b, c, d, e, g) { const f = ctx.fx && ctx.fx[name]; if (typeof f !== "function") return undefined; try { return f.call(ctx.fx, a, b, c, d, e, g); } catch (err) { return undefined; } }
  function M(name, a, b) { const f = music && music[name]; if (typeof f !== "function") return undefined; try { return f.call(music, a, b); } catch (e) { return undefined; } }
  function S(name, a, b) { const f = snd && snd[name]; if (typeof f !== "function") return undefined; try { return f.call(snd, a, b); } catch (e) { return undefined; } }
  function F(v) { const a = ctx.camera.aspect || 1.78; if (a >= 1.3) return v; return Math.min(82, (2 * Math.atan((Math.tan((v * PI) / 360) * 1.3) / a) * 180) / PI); }
  const panOf = (x, z) => (ctx.bearing ? clamp(Math.sin(ctx.bearing(x, z)), -1, 1) : 0);
  const d2 = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);

  let arena = null, beasts = null, snd = null, tk = null, king = null;
  const root = new THREE.Group(); root.name = "mg4";
  const hints = createHints(ui, ctx), G = createGen(ctx);
  let step = "boot", bi = -1, meter = 0, lastHp = 0, target = null, open = false, finaleDone = false, turnT = -1;
  let musState = "", hurtT = 0, callT = {}, glowK = 0, beacon = null, beaconAt = null, lockOn = true;
  const seated = [null, null, null, null, null];      // the seat pies
  const aim = { x: 0, y: 0, z: 0, alive: true };
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3();
  const SP = { x: 0, y: 0, z: 0, yaw: 0 };
  const prj = { x: 0, y: 0, visible: false };
  const KB = { speed: 0, maxSpeed: 3, grounded: true, moving: false, time: 0, vy: 0, turn: 0 };
  let kingSaved = null;

  // =====================================================================================================
  // build
  // =====================================================================================================
  function build() {
    arena = ctx.shared("mg4arena", () => createArena(ctx));
    beasts = ctx.shared("mg4beasts", () => createBeasts(ctx));
    snd = ctx.shared("mg4sound", () => createMg4Sound(ctx));
    tk = createTransformKit(ctx, { crowdMax: 12, pawnMax: 64, total: 5, label: "turned", army: null, meter: false, spectacle: 1.6,
      zap: { rate: 4, range: 22, assist: 0.35, color: 0x8ff7ff, label: "Zap" }, burst: { radius: 6.5, cooldown: 7, power: 3, label: "BURST" } });
    tk.setWorld(arena.world);
    tk.onBurst = onBurst;
    tk.onZap = onZap;
    root.add(beasts.halo, beasts.spark);
    for (const m of beasts.items) root.add(m);
    if (ctx.debug) ctx.debug.mg4 = { arena, beasts, tk, snd, root, get F() { return Fs; }, get bi() { return bi; }, get target() { return target; }, setup: (n) => skipTo(n), parade: P };
  }

  // Everything back to nothing, behind black. Every beat starter begins here.
  function hardStop() {
    G.bump();
    cinema.reset();
    releaseCam(0);
    cinema.fade("black", 0);
    cinema.tint(null);
    ctx.clearTimers();
    ctx.setTimeScale(1, 0);
    ui.clearSpeech();
    ui.showHud(false);
    ui.setObjective(null); hints.clear();
    ui.setAction(null);
    ui.boss.hide(); ui.setPing(null); ui.setTricks(null);
    ui.setExcitement(null); ui.setArmy(null);
    ctx.setSpeaker(null);
    clearBeacon();
    cancelHazards();
    if (tk) { tk.guide(false); tk.disable(); }
    ab.cancel();
    ab.potion.disable(); ab.scream.disable(); ab.shoot.disable();
    ab.scream.onStart = ab.scream.onCharge = ab.scream.onRelease = ab.scream.onFizzle = ab.scream.onCancel = null;
    ab.shoot.onFire = null; ab.shoot.onEmpty = null;
    ab.targets = null;
    ab.buttons({});
    health.disable(); health.shield = false; health.onHurt = null; health.onDeath = null;
    checkpoint.clear();
    if (ctx.gear) ctx.gear.clear();
    platypus.reset();
    platypus.group.visible = true;
    player.scripted = false; player.hidden = false; player.enabled = false; player.carrying = false;
    player.maxSpeed = 3.4; player.lock = 0; player.face = null; player.canJump = true; player.canDive = false;
    player.kx = player.kz = 0; player.invuln = 0;
    player.stop();
    cam.wantDist = 7.6; cam.pitch = 0.3; cam.maxDist = 11;
    open = false; turnT = -1; glowK = 0;
    if (beasts) { beasts.halo.visible = false; beasts.spark.visible = false; beasts.U.uGlow.value = 0; beasts.U.uFlash.value = 0; beasts.U.uTurn.value = 0; }
    hideKing();
  }

  // =====================================================================================================
  // the arena, the seats, the beings in the scene
  // =====================================================================================================
  function toArena() {
    if (ctx.world !== arena.world) ctx.setWorld(arena.world);
    if (root.parent !== arena.group) arena.group.add(root);
    if (tk.group.parent !== arena.group) arena.group.add(tk.group);
    FX("setGround", arena.heightAt, null);
  }
  const MODELS = () => [beasts.dragon, beasts.kraken, beasts.gorbo, beasts.king, beasts.goddess];
  function showBeing(i) {
    const ms = MODELS();
    for (let k = 0; k < ms.length; k++) {
      const r = ms[k].root;
      if (k === i) { if (r.parent !== root) root.add(r); r.visible = true; r.scale.setScalar(1); r.rotation.set(0, 0, 0); }
      else if (r.parent) r.parent.remove(r);
    }
    const bub = beasts.goddess.bubbles;
    if (i === 4) { if (bub.parent !== root) root.add(bub); bub.count = 0; } else if (bub.parent) bub.parent.remove(bub);
    if (i >= 0) beasts.U.uGlowCol.value.set(BEINGS[i].glow);
  }
  // a seat taken (quiet: no pop, e.g. a skipTo setup)
  function fillSeat(k, quiet) {
    if (seated[k]) return seated[k];
    seatPos(k, SP);
    const B = BEINGS[k];
    const p = tk.platypie.add(SP.x, SP.z, { size: B.size, tint: B.tint, paint: B.paint, follow: false, y: SP.y + 0.25, yaw: SP.yaw });
    if (!quiet) { p.age = 0; S("seat", k); v1.set(SP.x, SP.y + 1.5, SP.z); FX("confetti", v1, null, 50); FX("sparkle", v1, 0xffe28a, 20); }
    seated[k] = p;
    arena.setSeat(k, true);
    const it = beasts.items[k];
    it.visible = true;
    return p;
  }
  function placeItems() {
    for (let k = 0; k < 5; k++) {
      const p = seated[k], it = beasts.items[k];
      if (!p) { if (it.parent === root && !(kingItem === k)) it.visible = false; continue; }
      if (p.age < 0) { it.visible = false; continue; }
      it.visible = true;
      const s = p.size * (p.age < 0.4 ? clamp(p.age / 0.4, 0.05, 1) : 1);
      it.position.set(p.x, p.y + p.hop, p.z); it.rotation.set(0, p.yaw, 0); it.scale.setScalar(s);
    }
  }
  function setBeacon(x, y, z, hex) {
    beaconAt = beaconAt || { x: 0, y: 0, z: 0 }; beaconAt.x = x; beaconAt.y = y; beaconAt.z = z;
    if (beacon && beacon.set) { beacon.set(x, y, z); return; }
    beacon = FX("beacon", x, y, z, hex === undefined ? 0xffe08a : hex) || null;
  }
  function clearBeacon() { if (beacon && beacon.remove) beacon.remove(); beacon = null; beaconAt = null; }

  // =====================================================================================================
  // the shared king platypus: the "turned" moment (puffs in, bows, floats up to the seat)
  // =====================================================================================================
  let kingItem = -1;
  function furMat() { const m = king && king.meshes && king.meshes[0]; return m && m.material && m.material.emissive ? m.material : null; }
  function showKing(k, x, y, z, yaw) {
    if (!king) king = sharedKing(ctx);
    const g = king.group;
    if (!kingSaved) { const fm = furMat(); kingSaved = { em: fm ? fm.emissive.getHex() : 0, ei: fm ? fm.emissiveIntensity : 1 }; }
    const fm = furMat();
    if (fm) { fm.emissive.set(BEINGS[k].tint); fm.emissiveIntensity = 0.22; }
    root.add(g);
    g.visible = true;
    g.position.set(x, y, z); g.rotation.set(0, yaw, 0); g.scale.setScalar(0.05);
    if (king.reset) king.reset();
    const it = beasts.items[k];
    g.add(it); it.position.set(0, 0, 0); it.rotation.set(0, 0, 0); it.scale.setScalar(3.2); it.visible = true;
    kingItem = k;
  }
  function hideKing() {
    if (!king) return;
    if (kingItem >= 0) { const it = beasts.items[kingItem]; root.add(it); it.visible = !!seated[kingItem]; kingItem = -1; }
    const g = king.group;
    if (g.parent === root) root.remove(g);
    g.scale.setScalar(1); g.rotation.set(0, 0, 0); g.position.set(0, 0, 0); g.visible = true;
    const fm = furMat();
    if (fm && kingSaved) { fm.emissive.setHex(kingSaved.em); fm.emissiveIntensity = kingSaved.ei; }
  }

  // =====================================================================================================
  // hazards (danger zones are fx; we keep their geometry for hits + the bot)
  // =====================================================================================================
  const HZ = [];       // { kind: "circle" | "line", x, z, r, bx, bz, at (strike time), id, dmg, hit, done, fx }
  let clock = 0;
  function dz(kind, x, z, r, secs, color, o) {
    o = o || {};
    let id = -1;
    if (kind === "line") id = FX("dangerZone", { shape: "line", x, z, yaw: Math.atan2(o.bx - x, o.bz - z), len: Math.hypot(o.bx - x, o.bz - z), width: r * 2, seconds: secs, colorHex: color || 0xff3a5a });
    else id = FX("dangerZone", { shape: "circle", x, z, r, seconds: secs, colorHex: color || 0xff3a5a });
    const h = { kind, x, z, r, bx: o.bx || 0, bz: o.bz || 0, at: clock + secs, id: typeof id === "number" ? id : -1, dmg: o.dmg || 1, hit: false, done: false, strike: o.strike || null };
    HZ.push(h);
    return h;
  }
  function cancelHazards() {
    for (const h of HZ) if (h.id >= 0 && !h.done) FX("dangerCancel", h.id);
    HZ.length = 0;
  }
  function inHazard(h, x, z, pad) {
    if (h.kind === "line") {
      const ax = h.x, az = h.z, dx = h.bx - ax, dz2 = h.bz - az, L2 = dx * dx + dz2 * dz2 || 1;
      const t = clamp(((x - ax) * dx + (z - az) * dz2) / L2, 0, 1);
      return Math.hypot(ax + dx * t - x, az + dz2 * t - z) < h.r + (pad || 0);
    }
    return Math.hypot(h.x - x, h.z - z) < h.r + (pad || 0);
  }
  function hurt(n, x, z, knock) {
    if (step === "turn" || !player.enabled) return false;
    const ok = health.damage(n, { x, z, kind: "blast", knock: knock === undefined ? 5 : knock });
    if (ok) hintAbout = Fs ? Fs.mode : "";
    return ok;
  }
  let hintAbout = "";
  function updateHazards() {
    for (let i = HZ.length - 1; i >= 0; i--) {
      const h = HZ[i];
      if (!h.done && clock >= h.at) {
        h.done = true;
        if (h.strike) h.strike(h);
        if (h.dmg > 0 && live() && player.y - arena.heightAt(player.x, player.z) < 1.4 && inHazard(h, player.x, player.z, 0.25)) hurt(h.dmg, h.x, h.z);
      }
      if (h.done && clock > h.at + 0.6) HZ.splice(i, 1);
    }
  }
  // a bloodless impact: a quick shock ring, a puff of dust and a flash (no crack decals on the cushions)
  function impact(x, z, r, color) {
    const y = arena.heightAt(x, z);
    FX("shockRing", x, z, 12, r * 1.4, color, y + 0.06);
    FX("dust", x, y + 0.15, z, Math.min(1, 0.4 + r * 0.15));
    v2.set(x, y + 0.4, z); FX("hitBurst", v2, color);
    arena.cushions.press(x, z, 1.2);
  }
  function live() { return !cinema.playing && player.enabled && !checkpoint.respawning && step !== "turn"; }
  function say(key, text, sub, secs) { const t = clock; if (callT[key] !== undefined && t - callT[key] < (secs || 4)) return; callT[key] = t; ui.call(text, sub || "", "good"); }

  // =====================================================================================================
  // the weak spot window (open = zappable + glowing + the sparkle + the chime)
  // =====================================================================================================
  function setOpen(on, quiet) {
    if (open === !!on) return;
    open = !!on;
    if (target) target.targetable = open;
    if (open && !quiet) { S("glowOpen"); A("spellChime", 3); }
  }
  function syncAim(x, y, z) { aim.x = x; aim.y = y; aim.z = z; if (target && target.alive) { target.x = x; target.y = y; target.z = z; } }

  // =====================================================================================================
  // the five fights (one state object Fs; update(dt, live) moves the model always, hurts only when live)
  // =====================================================================================================
  let Fs = null;
  const assist = () => ((checkpoint.tries || 0) >= 3 ? 1 : 0);
  const winMul = () => (assist() ? 1.4 : 1);
  const tellMul = () => (assist() ? 1.3 : 1);
  // a spot ~dist from the player toward the arena's inside, clear of the pool
  function spotNear(dist, out) {
    let dx = -player.x, dz2 = -player.z, L = Math.hypot(dx, dz2) || 1;
    dx /= L; dz2 /= L;
    for (let k = 0; k < 8; k++) {
      const a = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.45;
      const cx = Math.cos(a), sx = Math.sin(a);
      const ux = dx * cx - dz2 * sx, uz = dx * sx + dz2 * cx;
      const x = player.x + ux * dist, z = player.z + uz * dist, r = Math.hypot(x, z);
      if (r > POOL_R + 3.2 && r < ISLAND_R - 2.5) { out.x = x; out.z = z; return out; }
    }
    const a = Math.atan2(player.x, player.z) + 1.2;
    out.x = Math.sin(a) * 10; out.z = Math.cos(a) * 10;
    return out;
  }
  const tmp = { x: 0, z: 0 };

  // ---------------------------------------------------------------------------------------------- 1. dragon
 function dragonInit(F) {
    const D = beasts.dragon;
    F.mode = "arrive"; F.t = 0; F.x = 30; F.y = 16; F.z = 38; F.yaw = PI * 1.2; F.ang = 0.8; F.swoops = 0; F.lands = 0; F.flap = 0; F.line = null;
    F.lx = 0; F.lz = 0; F.ax = 0; F.az = 0; F.bx = 0; F.bz = 0; F.fx = 0; F.fy = 0; F.fz = 0; F.pitch = 0; F.roll = 0;
 }
  function orbitPos(F, out) { out.x = Math.sin(F.ang) * 13; out.z = Math.cos(F.ang) * 13; out.y = 8 + Math.sin(F.ang * 2) * 1.2; return out; }
  const OP = { x: 0, y: 0, z: 0 };
  function dragonUpdate(F, dt, L) {
    const D = beasts.dragon;
    F.t += dt;
    let flapSpeed = 7, flapAmp = 0.55, wantYaw = F.yaw, headUp = 0, fold = 0;
    switch (F.mode) {
      case "arrive": {
        F.ang += dt * 0.5; orbitPos(F, OP);
        const k = 1 - Math.exp(-dt * 1.6);
        F.x = lerp(F.x, OP.x, k); F.y = lerp(F.y, OP.y, k); F.z = lerp(F.z, OP.z, k);
        wantYaw = F.ang + PI / 2; F.roll = -0.35;
        if (L) { F.mode = "circle"; F.t = 0; }
        break;
      }
      case "circle": {
        F.ang += dt * 0.5; orbitPos(F, OP);
        const k = 1 - Math.exp(-dt * 2.5);
        F.x = lerp(F.x, OP.x, k); F.y = lerp(F.y, OP.y, k); F.z = lerp(F.z, OP.z, k);
        wantYaw = F.ang + PI / 2; F.roll = lerp(F.roll, -0.35, k);
        if (L && F.t > (F.swoops + F.lands === 0 ? 1.6 : 2.2)) {
          if (F.swoops >= (F.lands === 0 ? 1 : 2)) dragonLand(F); else dragonAim(F);
        }
        break;
      }
      case "aim": {
        // fly to above the line's start; the red line fills
        const k = sstep(F.t / F.tell);
        F.x = lerp(F.fx, F.ax, k); F.z = lerp(F.fz, F.az, k); F.y = lerp(F.fy, 5.5, k);
        wantYaw = Math.atan2(F.bx - F.ax, F.bz - F.az); F.roll *= 0.9;
        if (F.t >= F.tell) { F.mode = "swoop"; F.t = 0; S("whoosh", panOf(F.x, F.z)); A("bossCharge"); }
        break;
      }
      case "swoop": {
        const k = F.t / 1.0;
        F.x = lerp(F.ax, F.bx, k); F.z = lerp(F.az, F.bz, k); F.y = 1.3 + Math.sin(k * PI) * -0.3 + (k > 0.85 ? (k - 0.85) * 20 : 0);
        wantYaw = Math.atan2(F.bx - F.ax, F.bz - F.az); flapSpeed = 3; flapAmp = 0.2;
        if (L && !F.hitDone && d2(player.x, player.z, F.x, F.z) < 2.8 && player.y < F.y + 2.4) { F.hitDone = hurt(1, F.x - (F.bx - F.ax) * 0.05, F.z - (F.bz - F.az) * 0.05, 7) || F.hitDone; }
        if (k >= 1) { F.mode = "climb"; F.t = 0; F.fx = F.x; F.fy = F.y; F.fz = F.z; F.swoops++; F.ang = Math.atan2(F.x, F.z); }
        break;
      }
      case "climb": {
        F.ang += dt * 0.5; orbitPos(F, OP);
        const k = sstep(F.t / 1.4);
        F.x = lerp(F.fx, OP.x, k); F.y = lerp(F.fy, OP.y, k); F.z = lerp(F.fz, OP.z, k);
        wantYaw = F.ang + PI / 2;
        if (F.t > 1.4) { F.mode = "circle"; F.t = 0; }
        break;
      }
      case "toLand": {
        const k = sstep(F.t / F.tell);
        F.x = lerp(F.fx, F.lx, k); F.z = lerp(F.fz, F.lz, k); F.y = lerp(F.fy, 0, k * k);
        wantYaw = Math.atan2(player.x - F.x, player.z - F.z); flapSpeed = 9; flapAmp = 0.7;
        if (F.t >= F.tell) {
          F.mode = "roar"; F.t = 0; F.y = 0;
          impact(F.lx, F.lz, 3.2, 0xbfd8ff); cinema.shake(0.05, 0.5); A("bossSlam");
          v1.set(F.lx, 0.4, F.lz); FX("dust", F.lx, 0.3, F.lz, 1);
          if (L && d2(player.x, player.z, F.lx, F.lz) < 3.2) hurt(1, F.lx, F.lz, 7);
        }
        break;
      }
      case "roar": {
        wantYaw = Math.atan2(player.x - F.x, player.z - F.z); headUp = sstep(F.t / 0.3) * (1 - sstep((F.t - 0.8) / 0.3)); fold = 1;
        if (F.t > 0.15 && !F.roared) { F.roared = true; A("bossRoar", 1); A("thunder", 0.3); cinema.shake(0.03, 0.8); }
        if (F.t > 1.0) { F.mode = "open"; F.t = 0; setOpen(true); say("belly", "ITS BELLY GLOWS!", ctx.touch ? "hold ZAP!" : "ZAP it now! (F / click)", 3); }
        break;
      }
      case "open": {
        wantYaw = Math.atan2(player.x - F.x, player.z - F.z); fold = 1; flapAmp = 0.06; flapSpeed = 3;
        if (F.t > 4 * winMul()) { setOpen(false); F.mode = "takeoff"; F.t = 0; F.fx = F.x; F.fy = F.y; F.fz = F.z; F.lands++; F.swoops = 0; F.ang = Math.atan2(F.x, F.z); A("bossWindup", "sweep"); }
        break;
      }
      case "takeoff": {
        F.ang += dt * 0.4; orbitPos(F, OP);
        const k = sstep(F.t / 1.6);
        F.x = lerp(F.fx, OP.x, k); F.y = lerp(F.fy, OP.y, k * k); F.z = lerp(F.fz, OP.z, k);
        wantYaw = F.ang + PI / 2; flapSpeed = 10; flapAmp = 0.75;
        if (F.t > 1.6) { F.mode = "circle"; F.t = 0; }
        break;
      }
      default: break;
    }
    F.yaw += clamp(wrap(wantYaw - F.yaw), -3.5 * dt, 3.5 * dt);
    F.flap += dt * flapSpeed;
    D.root.position.set(F.x, F.y + (fold ? 0 : 0.6), F.z);
    D.root.rotation.set(0, F.yaw, (F.mode === "circle" || F.mode === "arrive" || F.mode === "climb" || F.mode === "takeoff") ? F.roll : 0);
    const fl = Math.sin(F.flap) * flapAmp;
    const rest = fold ? 0.9 : 0.05;
    D.wingL.rotation.set(0, fold ? -0.5 : 0, -fl * (1 - fold) + rest * 0.6);
    D.wingR.rotation.set(0, fold ? 0.5 : 0, fl * (1 - fold) - rest * 0.6);
    D.head.rotation.set(-headUp * 0.7 + Math.sin(clock * 1.7) * 0.05, 0, 0);
    // the belly (the aim point)
    D.root.updateMatrixWorld(true);
    v1.set(0, 1.35, 0.3).applyMatrix4(D.root.matrixWorld);
    syncAim(v1.x, v1.y, v1.z);
    F.bodyX = F.x; F.bodyY = F.y + 2.6; F.bodyZ = F.z;
  }
  function dragonAim(F) {
    // a line from rim to rim through the player
    const a = Math.random() * TAU;
    const ux = Math.sin(a), uz = Math.cos(a);
    const px = player.x, pz = player.z, R = 18.5;
    // solve |p + u t| = R
    const bq = px * ux + pz * uz, cq = px * px + pz * pz - R * R, disc = Math.sqrt(Math.max(0, bq * bq - cq));
    const t0 = -bq - disc, t1 = -bq + disc;
    F.ax = px + ux * t0; F.az = pz + uz * t0; F.bx = px + ux * t1; F.bz = pz + uz * t1;
    F.fx = F.x; F.fy = F.y; F.fz = F.z;
    F.tell = 1.6 * tellMul();
    F.mode = "aim"; F.t = 0; F.hitDone = false;
    F.line = dz("line", F.ax, F.az, 1.6, F.tell + 1.0, 0xff3a5a, { bx: F.bx, bz: F.bz, dmg: 0 });
    say("dodge", "DODGE THE RED LINE!", "the dragon swoops along it", 6);
    A("bossWindup", "charge");
  }
  function dragonLand(F) {
    spotNear(7, tmp);
    F.lx = tmp.x; F.lz = tmp.z; F.fx = F.x; F.fy = F.y; F.fz = F.z;
    F.tell = 1.8 * tellMul();
    F.mode = "toLand"; F.t = 0; F.roared = false;
    dz("circle", F.lx, F.lz, 3.2, F.tell, 0xff3a5a, { dmg: 0 });
    say("land", "IT'S LANDING!", "get out of the red circle", 6);
  }

  // ---------------------------------------------------------------------------------------------- 2. kraken
  function krakenInit(F) {
    F.mode = "arrive"; F.t = 0; F.rise = 0; F.cool = 1.4; F.active = -1; F.yaw = 0; F.slams = 0;
    F.tips = [];
    for (let i = 0; i < 8; i++) F.tips.push({ i, a: (i / 8) * TAU + PI / 8, st: "idle", t: 0, hits: 0, done: false, tx: 0, tz: 0, x: 0, y: 0, z: 0, cx: 0, cy: 0, cz: 0, sway: Math.random() * TAU, doneOrder: -1 });
    F.doneN = 0;
  }
  const bz0 = new THREE.Vector3(), bz1 = new THREE.Vector3(), bz2 = new THREE.Vector3();
  const segM = new THREE.Matrix4(), segQ = new THREE.Quaternion(), segP = new THREE.Vector3(), segS = new THREE.Vector3();
  const tipC = new THREE.Color(), C_FUR = new THREE.Color(0x7a5436), C_FUR2 = new THREE.Color(0xc9a77a), C_PINK = new THREE.Color(0xff8ad8);
  const CP_LABEL = ["The dragon", "The kraken", "Gorbo", "The Sky King", "The Time Goddess"];
  function krakenUpdate(F, dt, L) {
    const K = beasts.kraken;
    F.t += dt;
    if (F.mode === "arrive") { F.rise = Math.min(1, F.rise + dt / 2.2); if (L && F.rise >= 1) { F.mode = "fight"; F.t = 0; } }
    const rise = sstep(F.rise);
    F.yaw += clamp(wrap(Math.atan2(player.x, player.z) - F.yaw), -1.2 * dt, 1.2 * dt);
    K.root.position.set(0, lerp(-7, -0.6, rise) + Math.sin(clock * 1.3) * 0.15, 0);
    K.root.rotation.set(0, F.yaw, 0);
    K.root.updateMatrixWorld(true);
    // pick the next slam
    if (F.mode === "fight" && L) {
      F.cool -= dt;
      if (F.active < 0 && F.cool <= 0) {
        const pa = Math.atan2(player.x, player.z);
        let best = -1, bd = 1e9;
        for (const tp of F.tips) { if (tp.done || tp.st !== "idle") continue; const d = Math.abs(wrap(tp.a - pa)); if (d < bd) { bd = d; best = tp.i; } }
        if (best >= 0) {
          const tp = F.tips[best];
          let r = Math.hypot(player.x, player.z);
          const a = Math.atan2(player.x, player.z);
          r = clamp(r, POOL_R + 1.6, 16.5);
          tp.tx = Math.sin(a) * r; tp.tz = Math.cos(a) * r;
          tp.st = "rise"; tp.t = 0; tp.tell = 1.1 * tellMul();
          dz("circle", tp.tx, tp.tz, 1.7, tp.tell + 0.12, 0xff3a5a, { dmg: 1, strike: () => { impact(tp.tx, tp.tz, 1.8, 0xd8b8ff); cinema.shake(0.035, 0.35); A("bossSlam"); } });
          F.active = best;
          say("circle", "STEP OUT OF THE RED CIRCLE!", "", 8);
        }
      }
    }
    const segs = K.segs, SEGS = K.SEGS;
    for (const tp of F.tips) {
      tp.t += dt;
      // base on the pool edge
      const ca = Math.sin(tp.a), cz = Math.cos(tp.a);
      const bx = ca * (POOL_R - 0.6), bzz = cz * (POOL_R - 0.6), by = lerp(-6, -0.6, rise);
      let tx, ty, tz, h;
      const idleX = ca * (POOL_R + 1.6) + Math.sin(clock * 0.9 + tp.sway) * 0.8, idleZ = cz * (POOL_R + 1.6) + Math.cos(clock * 0.8 + tp.sway) * 0.8;
      const idleY = tp.done ? 0.6 + Math.sin(clock * 2 + tp.sway) * 0.15 : lerp(-4, 6.2, rise) + Math.sin(clock * 1.4 + tp.sway) * 0.6;
      const gy = arena.heightAt(tp.tx, tp.tz);
      if (tp.st === "rise") {
        const k = sstep(tp.t / tp.tell);
        tx = lerp(idleX, tp.tx, k); tz = lerp(idleZ, tp.tz, k); ty = lerp(idleY, gy + 6.5, k); h = 3;
        if (tp.t >= tp.tell) { tp.st = "slam"; tp.t = 0; }
      } else if (tp.st === "slam") {
        const k = clamp(tp.t / 0.12, 0, 1);
        tx = tp.tx; tz = tp.tz; ty = lerp(gy + 6.5, gy + 0.35, k * k); h = 2.5;
        if (k >= 1) { tp.st = "stuck"; tp.t = 0; tp.need = 4 - tp.hits; setOpen(true); say("tip", "THE TIP GLOWS!", ctx.touch ? "hold ZAP!" : "ZAP it! (F / click)", 4); }
      } else if (tp.st === "stuck") {
        tx = tp.tx; tz = tp.tz; ty = gy + 0.35 + Math.sin(tp.t * 18) * 0.04; h = 2.2;
        if (tp.hits >= 4) { krakenTipDone(F, tp); }
        else if (tp.t > 3 * winMul()) { tp.st = "back"; tp.t = 0; setOpen(false); F.active = -1; F.cool = 0.9; }
      } else if (tp.st === "back") {
        const k = sstep(tp.t / 0.7);
        tx = lerp(tp.tx, idleX, k); tz = lerp(tp.tz, idleZ, k); ty = lerp(gy + 0.35, idleY, k); h = 3;
        if (tp.t > 0.7) tp.st = "idle";
      } else { tx = idleX; ty = idleY; tz = idleZ; h = tp.done ? 1.2 : 2.4; }
      tp.x = tx; tp.y = ty; tp.z = tz;
      // a quadratic curve base -> raised middle -> tip
      bz0.set(bx, by, bzz); bz2.set(tx, ty, tz);
      bz1.set((bx + tx) / 2, Math.max(by, ty) + h, (bzz + tz) / 2);
      for (let s = 0; s < SEGS; s++) {
        const u = s / (SEGS - 1), w0 = (1 - u) * (1 - u), w1 = 2 * u * (1 - u), w2 = u * u;
        segP.set(bz0.x * w0 + bz1.x * w1 + bz2.x * w2, bz0.y * w0 + bz1.y * w1 + bz2.y * w2, bz0.z * w0 + bz1.z * w1 + bz2.z * w2);
        const r = lerp(0.75, 0.24, u) * (tp.done ? 0.9 : 1);
        segM.compose(segP, segQ, segS.set(r, r, r));
        segs.setMatrixAt(tp.i * SEGS + s, segM);
      }
      // the tip star
      const glow = tp.st === "stuck";
      const sc = tp.done ? 0.001 : glow ? 0.6 + Math.sin(clock * 12) * 0.12 : 0.36;
      segQ.setFromAxisAngle(v3.set(0, 1, 0), clock * (glow ? 6 : 1.5) + tp.i);
      segM.compose(segP.set(tx, ty + 0.25, tz), segQ, segS.set(sc, sc * 1.4, sc));
      K.tips.setMatrixAt(tp.i, segM);
      segQ.identity();
      K.tips.setColorAt(tp.i, tipC.set(glow ? 0xffffff : 0xffe680));
    }
    segs.instanceMatrix.needsUpdate = true; K.tips.instanceMatrix.needsUpdate = true; if (K.tips.instanceColor) K.tips.instanceColor.needsUpdate = true;
    // the aim point: the stuck tip (else the dome)
    const at = F.active >= 0 ? F.tips[F.active] : null;
    if (at && at.st === "stuck") syncAim(at.x, at.y, at.z);
    else syncAim(Math.sin(F.yaw) * 2.6, 1.2, Math.cos(F.yaw) * 2.6);
    F.bodyX = 0; F.bodyY = 4.5; F.bodyZ = 0;
  }
  function krakenTipDone(F, tp) {
    tp.done = true; tp.doneOrder = F.doneN++; tp.st = "back"; tp.t = 0;
    setOpen(false); F.active = -1; F.cool = 0.8;
    v1.set(tp.x, tp.y + 0.4, tp.z); FX("confetti", v1, null, 30); FX("sparkle", v1, 0xffb6e6, 12); S("pop", panOf(tp.x, tp.z));
    paintKrakenTips(F);
    ui.call("TENTACLE " + F.doneN + " / 8", "it's a fluffy platypus tail now!", "good");
  }
  function paintKrakenTips(F) {
    const K = beasts.kraken, c = tipC;
    for (const tp of F.tips) for (let s = 0; s < K.SEGS; s++) {
      const k = s / (K.SEGS - 1);
      if (tp.done) c.copy(C_FUR).lerp(C_FUR2, k * 0.5);
      else c.set(K.PUR).lerp(C_PINK, k * 0.8);
      K.segs.setColorAt(tp.i * K.SEGS + s, c);
    }
    if (K.segs.instanceColor) K.segs.instanceColor.needsUpdate = true;
  }

  // ---------------------------------------------------------------------------------------------- 3. Gorbo
  function gorboInit(F) {
    F.mode = "arrive"; F.t = 0; F.x = 0; F.z = 9; F.y = 30; F.yaw = PI; F.walkP = 0; F.foot = 0; F.stomps = 0; F.ring = null; F.lean = 0; F.lift = 0;
    F.fx = 0; F.fz = 0;
  }
  function gorboFoot(F, foot, out) {
    // where a foot is when it is down (world)
    const sx = foot === 0 ? 1 : -1, lx = sx * 1.15, lz = 1.6;
    const c = Math.cos(F.yaw), s = Math.sin(F.yaw);
    out.x = F.x + lx * c + lz * s; out.z = F.z - lx * s + lz * c;
    return out;
  }
  const FT = { x: 0, z: 0 };
  function gorboUpdate(F, dt, L) {
    const Gb = beasts.gorbo;
    F.t += dt;
    let swing = 0, bob = 0;
    switch (F.mode) {
      case "arrive": {
        F.y = Math.max(0, 30 - F.t * F.t * 22);
        if (F.y <= 0 && !F.landed) { F.landed = true; impact(F.x, F.z, 5, 0xbfffe0); cinema.shake(0.08, 0.8); A("bossSlam"); A("bossStep", 1); }
        if (L && F.landed) { F.mode = "walk"; F.t = 0; }
        break;
      }
      case "walk": {
        // toward a spot ~7.5 m from the player
        const dx = player.x - F.x, dzz = player.z - F.z, d = Math.hypot(dx, dzz) || 1;
        const want = Math.atan2(dx, dzz);
        F.yaw += clamp(wrap(want - F.yaw), -1.4 * dt, 1.4 * dt);
        if (d > 7.5) {
          const sp = 1.7;
          F.x += Math.sin(F.yaw) * sp * dt; F.z += Math.cos(F.yaw) * sp * dt;
          const r = Math.hypot(F.x, F.z); if (r > 14) { F.x *= 14 / r; F.z *= 14 / r; }
          F.walkP += dt * 3.2;
        } else F.walkP += dt * 1.2;
        swing = Math.sin(F.walkP) * 0.42; bob = Math.abs(Math.cos(F.walkP)) * 0.18;
        if (L && F.t > (F.stomps === 0 ? 2.2 : 2.8)) {
          F.mode = "lift"; F.t = 0; F.foot = F.foot ? 0 : 1; F.tell = 1.1 * tellMul();
          gorboFoot(F, F.foot, FT); F.fx = FT.x; F.fz = FT.z;
          dz("circle", F.fx, F.fz, 3.0, F.tell, 0xff3a5a, { dmg: 1 });
          A("bossWindup", "slam");
          say("stomp", "STOMP COMING!", "JUMP the shock ring (Space / Jump)!", 8);
        }
        break;
      }
      case "lift": {
        F.lift = sstep(F.t / F.tell); F.lean = F.lift * 0.12;
        if (F.t >= F.tell) {
          F.mode = "stomp"; F.t = 0; F.lift = 0;
          impact(F.fx, F.fz, 3.0, 0x9ff6ff); cinema.shake(0.07, 0.6); A("bossSlam"); A("bossStep", 1);
          const ring = FX("shockRing", F.fx, F.fz, 6.5, 16, 0x9ff6ff, arena.heightAt(F.fx, F.fz) + 0.1);
          F.ring = { id: ring, x: F.fx, z: F.fz, t0: clock, sp: 6.5, max: 16, hit: false };
          F.stomps++;
        }
        break;
      }
      case "stomp": {
        F.lean = 0.12 * (1 - sstep(F.t / 0.3));
        if (F.t > 0.25) { F.mode = "gems"; F.t = 0; setOpen(true); say("gems", "HIS TOES GLOW!", ctx.touch ? "hold ZAP!" : "ZAP them! (F / click)", 3); }
        break;
      }
      case "gems": {
        F.lean = 0;
        F.yaw += clamp(wrap(Math.atan2(player.x - F.x, player.z - F.z) - F.yaw), -0.4 * dt, 0.4 * dt);
        if (F.t > 3 * winMul()) { setOpen(false); F.mode = "walk"; F.t = 0; }
        break;
      }
      default: break;
    }
    // the shock ring: jump it
    if (F.ring) {
      const r = (clock - F.ring.t0) * F.ring.sp;
      F.ring.r = r;
      if (r > F.ring.max) F.ring = null;
      else if (L && !F.ring.hit && r > 3.0) {
        const d = d2(player.x, player.z, F.ring.x, F.ring.z), air = player.y - arena.heightAt(player.x, player.z);
        if (Math.abs(d - r) < 0.55 && air < 0.3) { F.ring.hit = hurt(1, F.ring.x, F.ring.z, 6); if (!F.ring.hit) F.ring.hit = true; }
        else if (Math.abs(d - r) < 0.55 && air >= 0.3 && !F.ring.jumped) { F.ring.jumped = true; say("jumped", "NICE JUMP!", "", 3); }
      }
    }
    Gb.root.position.set(F.x, F.y + bob, F.z);
    Gb.root.rotation.set(F.lean, F.yaw, 0);
    const lf = F.mode === "lift" ? F.lift : 0;
    Gb.legL.rotation.set(swing - (F.foot === 0 ? lf * 0.95 : 0), 0, 0);
    Gb.legR.rotation.set(-swing - (F.foot === 1 ? lf * 0.95 : 0), 0, 0);
    Gb.legL.position.y = 3.1 + (F.foot === 0 ? lf * 0.8 : 0);
    Gb.legR.position.y = 3.1 + (F.foot === 1 ? lf * 0.8 : 0);
    // the aim: the toes of the foot that stomped
    gorboFoot(F, F.foot, FT);
    syncAim(FT.x, arena.heightAt(FT.x, FT.z) + 0.55, FT.z);
    F.bodyX = F.x; F.bodyY = F.y + 6; F.bodyZ = F.z;
  }

  // ---------------------------------------------------------------------------------------------- 4. the Sky King
  function skyInit(F) {
    F.mode = "arrive"; F.t = 0; F.x = 0; F.z = 7; F.y = 26; F.ang = 0; F.pat = 0; F.knocks = 0; F.tilt = 0; F.yaw = PI; F.fx = 0; F.fy = 0; F.fz = 0;
    F.strikes = 0; F.patEnd = 0;
  }
  function skyUpdate(F, dt, L) {
    const K = beasts.king;
    F.t += dt;
    let wantY = 4.2, wantTilt = 0;
    switch (F.mode) {
      case "arrive": {
        F.y = lerp(F.y, 4.2, 1 - Math.exp(-dt * 1.5));
        if (F.t > 0.3 && !F.boomed) { F.boomed = true; A("thunder", 0.1); FX("shockRing", F.x, F.z, 10, 12, 0xfff6a0, 0.2); }
        if (L && F.t > 1) { F.mode = "float"; F.t = 0; F.ang = Math.atan2(F.x, F.z); }
        wantY = F.y;
        break;
      }
      case "float": {
        F.ang += dt * 0.3;
        const tx = Math.sin(F.ang) * 9, tz = Math.cos(F.ang) * 9;
        F.x = lerp(F.x, tx, 1 - Math.exp(-dt * 1.2)); F.z = lerp(F.z, tz, 1 - Math.exp(-dt * 1.2));
        F.y = lerp(F.y, 4.2 + Math.sin(clock * 1.4) * 0.3, 1 - Math.exp(-dt * 2));
        if (L && F.t > 1.6) skyPattern(F);
        wantY = F.y;
        break;
      }
      case "pattern": {
        F.y = lerp(F.y, 4.6, 1 - Math.exp(-dt * 2));
        if (F.t > F.patEnd + 0.6) {
          F.mode = "descend"; F.t = 0; F.fx = F.x; F.fy = F.y; F.fz = F.z;
          spotNear(4.2, tmp); F.dx = tmp.x; F.dz = tmp.z;
        }
        wantY = F.y;
        break;
      }
      case "descend": {
        const k = sstep(F.t / 1.2);
        F.x = lerp(F.fx, F.dx, k); F.z = lerp(F.fz, F.dz, k); F.y = lerp(F.fy, 0.35, k);
        if (F.t > 1.2) {
          F.mode = "spark"; F.t = 0; F.sparkT = 0;
          beasts.U.uGlow.value = 1; S("glowOpen"); A("crownClatter");
          say("spark", "HIS CROWN SPARKS!", ctx.touch ? "run next to him and tap BURST!" : "run next to him and press R (BURST)!", 4);
        }
        wantY = F.y;
        break;
      }
      case "spark": {
        F.y = 0.35 + Math.sin(clock * 3) * 0.08;
        F.sparkT -= dt;
        if (F.sparkT <= 0) { F.sparkT = 0.25; v1.set(F.x, F.y + K.crownY + 0.3, F.z); FX("crownSpark", v1); }
        if (F.t > 6.5 * winMul()) { F.mode = "rise"; F.t = 0; F.fy = F.y; say("missed", "TOO SLOW!", "next time: get close and BURST", 5); }
        wantY = F.y;
        break;
      }
      case "down": {
        wantTilt = -1.25;
        F.y = 0.25;
        F.sparkT -= dt;
        if (F.sparkT <= 0) { F.sparkT = 0.35; v1.set(F.x + (Math.random() - 0.5) * 1.5, 1.6, F.z + (Math.random() - 0.5) * 1.5); FX("sparkle", v1, 0xfff2a8, 4); }
        if (F.t > 4 * winMul()) { setOpen(false); F.mode = "rise"; F.t = 0; F.fy = F.y; F.knocks++; A("bossPhase"); }
        wantY = F.y;
        break;
      }
      case "rise": {
        F.y = lerp(F.fy, 4.2, sstep(F.t / 1.2));
        if (F.t > 1.2) { F.mode = "float"; F.t = 0; F.ang = Math.atan2(F.x, F.z); }
        wantY = F.y;
        break;
      }
      default: break;
    }
    void wantY;
    if (F.mode !== "spark" && F.mode !== "down" && beasts.U.uGlow.value > 0 && !open) beasts.U.uGlow.value = Math.max(0, beasts.U.uGlow.value - dt * 2);
    F.tilt += clamp(wantTilt - F.tilt, -4 * dt, 4 * dt);
    F.yaw += clamp(wrap(Math.atan2(player.x - F.x, player.z - F.z) - F.yaw), -2 * dt, 2 * dt);
    K.root.position.set(F.x, F.y + (F.mode === "float" || F.mode === "pattern" ? Math.sin(clock * 1.2) * 0.2 : 0), F.z);
    K.root.rotation.set(F.tilt, F.yaw, 0, "YXZ");
    K.root.updateMatrixWorld(true);
    v1.set(0, 2.4, 0).applyMatrix4(K.root.matrixWorld);
    syncAim(v1.x, Math.max(0.4, v1.y), v1.z);
    // the BURST ring around him while his crown sparks
    const sp = beasts.spark;
    sp.visible = F.mode === "spark";
    if (sp.visible) { const s = 6.5 * (1 + Math.sin(clock * 6) * 0.03); sp.position.set(F.x, arena.heightAt(F.x, F.z) + 0.12, F.z); sp.scale.set(s, 1, s); sp.material.opacity = 0.55 + 0.3 * Math.sin(clock * 8); }
    F.bodyX = F.x; F.bodyY = F.y + 3.5; F.bodyZ = F.z;
  }
  function skyPattern(F) {
    F.mode = "pattern"; F.t = 0;
    const p = F.pat++ % 3, px = player.x, pz = player.z, list = [];
    if (p === 0) { list.push([px, pz]); for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU; list.push([px + Math.sin(a) * 3.2, pz + Math.cos(a) * 3.2]); } }
    else if (p === 1) { const a = Math.atan2(px - F.x, pz - F.z), ux = Math.sin(a), uz = Math.cos(a); for (let k = -3; k <= 3; k++) list.push([px + ux * k * 2.6, pz + uz * k * 2.6]); }
    else { list.push([px, pz]); for (let k = 0; k < 6; k++) { const a = Math.random() * TAU, r = 2.5 + Math.random() * 5; list.push([px + Math.sin(a) * r, pz + Math.cos(a) * r]); } }
    const tell = 1.3 * tellMul();
    let i = 0;
    for (const q of list) {
      let x = q[0], z = q[1];
      const r = Math.hypot(x, z);
      if (r > 17.5) { x *= 17.5 / r; z *= 17.5 / r; }
      if (r < POOL_R + 0.8) continue;
      const delay = p === 1 ? i * 0.16 : i * 0.06;
      dz("circle", x, z, 1.6, tell + delay, 0xffd84a, { dmg: 1, strike: (h) => {
        v1.set(h.x, 24, h.z); v2.set(h.x, arena.heightAt(h.x, h.z) + 0.1, h.z);
        FX("tracer", v1, v2, 600, 0xfff6a0); impact(h.x, h.z, 1.6, 0xfff6a0); FX("sparkle", v2, 0xfff6a0, 10);
        A("thunder", 0.05);
      } });
      i++;
    }
    F.patEnd = tell + (p === 1 ? i * 0.16 : i * 0.06);
    A("bossWindup", "sweep");
    say("lightning", "LIGHTNING!", "get out of the yellow circles", 8);
  }

  // ---------------------------------------------------------------------------------------------- 5. the Time Goddess
  function goddessInit(F) {
    F.mode = "arrive"; F.t = 0; F.x = 0; F.z = 8.5; F.y = 0.8; F.ang = 0; F.flipT = 3.5; F.flipping = -1; F.flips = 0; F.flipA = 0; F.openT = 0;
    F.bub = []; F.bubT = 2.5; F.inB = false; F.yaw = PI; F.appear = 0; F.tickT = 0;
  }
  function goddessUpdate(F, dt, L) {
    const Gd = beasts.goddess;
    F.t += dt;
    if (F.mode === "arrive") {
      F.appear = Math.min(1, F.appear + dt / 1.2);
      if (F.t > 0.2 && !F.flashed) { F.flashed = true; v1.set(F.x, 3, F.z); FX("sparkle", v1, 0xfff0c0, 30); FX("confetti", v1, null, 30); A("clockTick"); }
      if (L && F.appear >= 1) { F.mode = "fight"; F.t = 0; F.ang = Math.atan2(F.x, F.z); }
    }
    if (F.mode === "fight") {
      F.ang += dt * 0.16;
      const tx = Math.sin(F.ang) * 8.5, tz = Math.cos(F.ang) * 8.5;
      F.x = lerp(F.x, tx, 1 - Math.exp(-dt)); F.z = lerp(F.z, tz, 1 - Math.exp(-dt));
      if (L) {
        // the hourglass: flip every 6 s, then glow 2.5 s
        if (F.flipping < 0 && !F.openT) { F.flipT -= dt; if (F.flipT <= 0) { F.flipping = 0; A("clockTick"); } }
        if (F.flipping >= 0) {
          F.flipping += dt;
          if (F.flipping >= 0.6) { F.flipping = -1; F.flipA += PI; F.openT = 2.5 * winMul(); setOpen(true); say("glass", "THE HOURGLASS GLOWS!", ctx.touch ? "hold ZAP!" : "ZAP it! (F / click)", 3); }
        }
        if (F.openT > 0) {
          F.openT -= dt;
          if (F.openT <= 0) { F.openT = 0; setOpen(false); F.flips++; F.flipT = 6 - 0.6 - 2.5; }
        }
        // the bubbles
        F.bubT -= dt;
        if (F.bubT <= 0 && F.bub.length < 4 && !F.openT) {
          F.bubT = 2.6;
          // blown from her hands toward you (never on top of you, never where you are running): a slow obstacle to walk round
          const pd = Math.hypot(player.x - F.x, player.z - F.z) || 1;
          const k = Math.min(0.5, 3 / pd), side = (F.bub.length % 2 ? 1 : -1) * 1.6;
          let x = F.x + (player.x - F.x) * k + ((player.z - F.z) / pd) * side, z = F.z + (player.z - F.z) * k - ((player.x - F.x) / pd) * side;
          const r = Math.hypot(x, z); if (r > 16) { x *= 16 / r; z *= 16 / r; }
          F.bub.push({ x, z, r: 0, R: 3.0, t: 0, life: 8 });
          S("bubble", panOf(x, z));
          say("bubble", "SLOW-TIME BUBBLES!", "inside you are slow and your zap freezes", 10);
        }
      }
    }
    // bubbles drift toward the player and live 9 s
    let inB = false;
    const bub = Gd.bubbles;
    for (let i = F.bub.length - 1; i >= 0; i--) {
      const b = F.bub[i];
      b.t += dt;
      b.r = b.R * sstep(b.t / 0.5) * (1 - sstep((b.t - b.life + 0.5) / 0.5));
      const dx = player.x - b.x, dzz = player.z - b.z, d = Math.hypot(dx, dzz) || 1;
      if (d > 0.4) { b.x += (dx / d) * 0.7 * dt; b.z += (dzz / d) * 0.7 * dt; }
      if (b.t >= b.life) { F.bub.splice(i, 1); continue; }
      if (d < b.r - 0.2) inB = true;
    }
    bub.count = F.bub.length;
    for (let i = 0; i < F.bub.length; i++) {
      const b = F.bub[i];
      segM.compose(segP.set(b.x, arena.heightAt(b.x, b.z) + 0.3, b.z), segQ.identity(), segS.set(Math.max(0.01, b.r), Math.max(0.01, b.r * 0.85), Math.max(0.01, b.r)));
      bub.setMatrixAt(i, segM);
    }
    bub.instanceMatrix.needsUpdate = true;
    F.inB = inB && L;
    player.maxSpeed = F.inB ? 3.4 * 0.4 : 3.4;
    if (F.inB) {
      F.tickT -= dt;
      if (F.tickT <= 0) { F.tickT = 0.6; A("clockTick"); }
      if (open) say("inbubble", "STEP OUT OF THE BUBBLE!", "time is frozen in there: your zap too", 3);
    }
    if (target) target.targetable = open && !F.inB;
    // the body
    F.yaw += clamp(wrap(Math.atan2(player.x - F.x, player.z - F.z) - F.yaw), -1.5 * dt, 1.5 * dt);
    const s = F.mode === "arrive" ? sstep(F.appear) : 1;
    Gd.root.position.set(F.x, F.y + Math.sin(clock * 1.1) * 0.3, F.z);
    Gd.root.rotation.set(0, F.yaw, 0);
    Gd.root.scale.setScalar(Math.max(0.01, s));
    const fk = F.flipping >= 0 ? sstep(F.flipping / 0.6) : 0;
    Gd.glass.rotation.set(0, clock * 0.4, F.flipA + fk * PI);
    Gd.root.updateMatrixWorld(true);
    v1.set(0, 0, 0); Gd.glass.localToWorld(v1);
    syncAim(v1.x, v1.y, v1.z);
    F.bodyX = F.x; F.bodyY = F.y + 5; F.bodyZ = F.z;
  }

  const FIGHT = [
    { init: dragonInit, update: dragonUpdate },
    { init: krakenInit, update: krakenUpdate },
    { init: gorboInit, update: gorboUpdate },
    { init: skyInit, update: skyUpdate },
    { init: goddessInit, update: goddessUpdate },
  ];

  // =====================================================================================================
  // zaps, bursts, hits
  // =====================================================================================================
  function onHit(t, left) {
    const delta = Math.max(0, lastHp - left);
    lastHp = left;
    if (!delta || step === "turn") return;
    hints.progressed();
    const B = BEINGS[bi];
    meter = Math.min(B.total, meter + delta);
    beasts.U.uFlash.value = 1;
    ui.boss.set(meter / B.total);
    ui.boss.phase(Math.min(B.windows - 1, Math.floor((meter / B.total) * B.windows)));
    if (bi === 1 && Fs && Fs.active >= 0) { const tp = Fs.tips[Fs.active]; tp.hits += delta; }
    if (bi === 2 || bi === 0) A("bossHurt", true);
    v1.set(aim.x, aim.y, aim.z); FX("hitBurst", v1, 0xffa8e8);
    if (meter >= B.total) startTurn(bi);
  }
  let zapNoT = 0;
  function onZap(t) {
    if (t || bi < 0 || bi > 4 || open || step !== BEINGS[bi].id) return;
    if (clock - zapNoT > 4) {
      zapNoT = clock;
      ui.call("NOT YET!", bi === 3 ? "BURST him when his crown sparks" : "wait for the GLOW", "");
    }
  }
  function onBurst() {
    hints.progressed();
    if (step === "skyking" && Fs && Fs.mode === "spark") {
      if (d2(player.x, player.z, Fs.x, Fs.z) <= 7.2) {
        Fs.mode = "down"; Fs.t = 0; Fs.sparkT = 0;
        A("kingFall"); cinema.shake(0.05, 0.5);
        setOpen(true);
        say("down", "HE'S DOWN!", ctx.touch ? "hold ZAP now!" : "ZAP him now! (F / click)", 2);
        beasts.U.uGlow.value = 1;
      } else say("far", "TOO FAR!", "get inside the pink ring first", 3);
    }
    if (step === "parade") paradeBurst();
  }

  // =====================================================================================================
  // the beats
  // =====================================================================================================
  function start() {
    const g = G.gen;
    cinema.titleCard({ kicker: "MINIGAME 4", title: meta.title }, () => { if (g === G.gen) startIntro(); });
  }
  // a run set up with beings 0..n-1 already on their seats
  function setupRun(n) {
    hardStop();
    toArena();
    tk.reset();
    tk.platypie.mode("cheer");
    for (let k = 0; k < 5; k++) seated[k] = null;
    arena.resetSeats();
    for (const it of beasts.items) { if (it.parent !== root) root.add(it); it.visible = false; }
    for (let k = 0; k < Math.min(5, n); k++) fillSeat(k, true);
    showBeing(-1);
    P.reset();
    Fs = null; bi = -1; meter = 0; target = null; finaleDone = false;
    player.teleport(START.x, START.z, START.yaw);
    cam.yaw = START.yaw;
  }
  function startIntro() {
    setupRun(0);
    step = "intro";
    ui.showHud(false);
    const g = G.gen;
    seatPos(2, SP);
    M("play", "chill", { at: "now", intensity: 0.4 });
    cinema.play([
      { call: () => cinema.fade("clear", 1.0) }, // (not a blocking fade step: a skip of the cutscene before would clobber its unblock callback)
      // (inside the rim: from r > 18 the camera sat in the rim clouds and half the screen was a pink wall)
      { shot: { pos: [6.5, 2.6, -15.5], look: [0, 3, 4], fov: F(55), to: { pos: [4, 5.5, -13.5], look: [0, 4, 8] }, dur: 5.5, ease: "inOut" }, hold: false },
      { caption: "Welcome to the Cloud Arena. The very top of the universe.", who: "Wizard Wobble", dur: 3.0 },
      // all five seats in the picture (the old close shot showed one)
      { shot: { pos: [0, 9.5, -12], look: [0, SEAT_Y, 14], fov: F(68), to: { pos: [0, 11.5, -16.5] }, dur: 5, ease: "inOut" }, hold: false },
      { caption: "Up here live the biggest beasts... and real GODS. See the five empty cloud seats?", who: "Wizard Wobble", dur: 3.4 },
      { caption: "Turn EVERY one of them into a platypus. Zap them when they GLOW!", who: "Wizard Wobble", dur: 3.2 },
      { shot: { pos: [0, 2.2, -18], look: [0, 2.2, -8], fov: F(52), to: { pos: [0, 2.6, -16.5] }, dur: 3, ease: "inOut" }, hold: false },
      { caption: "5 beasts and gods. 5 cloud seats. Fill them ALL.", narr: true, dur: 2.6 },
    ], { skippable: true, onDone: () => { if (g === G.gen) startBeing(0); } });
  }
  // a being arrives (a short skippable cutscene) and the fight begins
  function startBeing(i, o) {
    o = o || {};
    G.bump();
    bi = i; step = BEINGS[i].id; meter = o.meter || 0;
    cancelHazards(); setOpen(false, true);
    showBeing(i);
    Fs = {}; FIGHT[i].init(Fs);
    // the target: its hp is a big pool; the meter counts what came off (onHit)
    if (target) { target.alive = false; target.targetable = false; }
    target = tk.addTarget({ ref: aim, hp: 99999, size: BEINGS[i].size, tint: BEINGS[i].tint, paint: BEINGS[i].paint, r: BEINGS[i].r, aimY: 0, follow: false, kind: BEINGS[i].id, onHit });
    lastHp = target.hp;
    target.targetable = false;
    if (i === 1) paintKrakenTips(Fs);
    if (i === 1 && o.meter) { const n = Math.floor(o.meter / 4); for (let k = 0; k < n; k++) { Fs.tips[k].done = true; Fs.tips[k].doneOrder = k; } Fs.doneN = n; paintKrakenTips(Fs); }
    ui.showHud(false);
    const B = BEINGS[i], g = G.gen;
    if (o.quick) { beginFight(i); return; }
    player.enabled = false;
    // where to look: the being's arrival
    const look = MODELS()[i].root;
    const yaw = Math.atan2(-player.x, -player.z);
    const bx = player.x - Math.sin(yaw) * 6, bzz = player.z - Math.cos(yaw) * 6;
    cinema.play([
      { call: () => cinema.fade("clear", 0.5) }, // (not a blocking fade step: a skip of the cutscene before would clobber its unblock callback)
      { call: () => { M("play", "boss", { at: "bar", intensity: 0.65 }); M("setPhase", i < 2 ? 0 : i < 4 ? 1 : 2); musState = "boss"; } },
      { shot: { pos: [bx, 3.2, bzz], look, lookY: i === 1 ? 3 : 3.5, fov: F(58), to: { pos: [bx * 0.92, 3.6, bzz * 0.92], look }, dur: 4.2, ease: "inOut" }, hold: false },
      { call: () => { ui.banner(B.name, B.sub, 3.2); if (i === 0 || i === 2) A("bossRoar", 1); else if (i === 3) A("thunder", 0.2); else if (i === 4) A("clockTick"); } },
      { wait: 1.6 },
      { caption: B.say, who: B.who, dur: 2.6 },
    ], { skippable: true, onDone: () => { if (g === G.gen) beginFight(i); } });
  }
  function beginFight(i) {
    const B = BEINGS[i];
    step = B.id;
    kit();
    checkpoint.set("b" + i, { x: player.x, z: player.z, yaw: player.yaw, label: CP_LABEL[i], silent: i === 0, restore });
    ui.boss.show(B.name, B.windows);
    ui.boss.set(meter / B.total);
    ui.boss.phase(Math.min(B.windows - 1, Math.floor((meter / B.total) * B.windows)));
    paintProgress();
    refreshObjective(true);
    setHints(i);
    ui.showHud(true);
    player.enabled = true;
    if (musState !== "boss") { M("play", "boss", { at: "bar", intensity: 0.65 }); musState = "boss"; }
    M("setPhase", i < 2 ? 0 : i < 4 ? 1 : 2);
    cinema.fade("clear", 0.4);
  }
  function kit() {
    health.enable({ max: 6, hearts: true, regen: 0.25, regenDelay: 5, label: "Health" });
    ab.buttons({ fireLabel: "Zap", screamLabel: "Burst" });
    tk.enable(step === "parade" ? { burst: { cooldown: 3, radius: 6.5, power: 3 } } : undefined);
    if (step === "parade") ab.shoot.disable();
    if (ui.setAmmo) ui.setAmmo("ammo", null);   // (the zap is endless magic: a bullet chip reading "∞" only puzzled)
  }
  // the checkpoint: the meter back to its last full quarter, the being starts its pattern again
  function restore() {
    if (bi < 0 || bi > 4) return true;
    const B = BEINGS[bi], q = B.total / 4;
    const m = Math.floor(meter / q + 1e-6) * q;
    const keep = Math.ceil(m - 1e-6);   // (7.5 -> 8: stays on the same quarter on the next restore)
    cancelHazards(); setOpen(false, true);
    if (bi === 1 && Fs) {
      // keep the tips done in order up to the kept meter
      const n = Math.floor(keep / 4);
      for (const tp of Fs.tips) { if (tp.doneOrder >= n) { tp.done = false; tp.doneOrder = -1; } if (!tp.done) tp.hits = 0; tp.st = "idle"; tp.t = 0; }
      Fs.doneN = n; Fs.active = -1; Fs.cool = 1.6;
      meter = keep; paintKrakenTips(Fs);
    } else {
      meter = keep;
      const keepF = Fs;
      Fs = {}; FIGHT[bi].init(Fs);
      void keepF;
      // skip the arrival
      if (bi === 0) { Fs.mode = "circle"; Fs.x = 0; Fs.y = 8; Fs.z = 13; }
      if (bi === 2) { Fs.mode = "walk"; Fs.y = 0; Fs.landed = true; Fs.z = 9; }
      if (bi === 3) { Fs.mode = "float"; Fs.y = 4.2; Fs.ang = 0; }
      if (bi === 4) { Fs.mode = "fight"; Fs.appear = 1; }
    }
    lastHp = target ? target.hp : 0;
    ui.boss.show(B.name, B.windows);
    ui.boss.set(meter / B.total);
    player.maxSpeed = 3.4;
    refreshObjective(true);
    return true;
  }
  function paintProgress() {
    let n = 0;
    for (let k = 0; k < 5; k++) if (seated[k]) n++;
    if (step === "parade") { ui.setExcitement(P.turned / PARADE_N, P.turned + " / " + PARADE_N + " little beasts"); ui.setArmy(n + P.turned, "Platypie"); return; }
    ui.setExcitement(n / 5, n + " / 5 beasts and gods");
    ui.setArmy(n, "Platypie");
  }
  function setHints(i) {
    const T = !!ctx.touch;
    const Z = T ? "hold the red ZAP button" : "hold F (or click)";
    const H = [
      ["Wait until the dragon LANDS. When its belly glows, " + Z + "!", "Red line = the dragon swoops there: step off it. Red circle = it lands there."],
      ["A tentacle slams on the red circle: step out! Then its tip glows: " + Z + ".", "Stand close to the pool, the tentacles slam right next to you."],
      [T ? "When Gorbo stomps, tap JUMP as the ring reaches you. Then zap his glowing toes!" : "When Gorbo stomps, press Space as the ring reaches you. Then zap his glowing toes!", "Stay near his feet: the toes glow for 3 seconds after every stomp."],
      [T ? "When his crown sparks he comes down: run INTO the pink ring and tap BURST. Then zap him!" : "When his crown sparks he comes down: run INTO the pink ring and press R. Then zap him!", "Yellow circles = lightning: step out of them."],
      ["Her hourglass glows after it flips: " + Z + ". Don't stand in a bubble!", "Inside a slow bubble your zap is frozen too. Walk out first, then zap."],
    ];
    const h = H[i];
    if (h) hints.set(h[0], h[1]);
  }
  // (the objective pill is at most 560 px wide on a desktop: text + keys must fit without the "..." cut, so the keys
  // name only what this being needs and the texts stay short)
  const SHORT = ["the dragon", "the kraken", "Gorbo", "the Sky King", "the Goddess"];
  const KEYS = () => {
    if (ctx.touch) return bi === 2 ? "Hold ZAP · Jump" : bi === 3 ? "Tap BURST · hold ZAP" : "Hold ZAP";
    return bi === 2 ? "F or click: ZAP · Space: jump" : bi === 3 ? "R: BURST · F or click: ZAP" : "F or click: ZAP";
  };
  function refreshObjective(force) {
    if (bi < 0 || bi > 4 || step !== BEINGS[bi].id) return;
    const B = BEINGS[bi];
    let text, key;
    const m = Fs ? Fs.mode : "";
    if (open) { text = bi === 0 ? "ZAP the glowing belly!" : bi === 1 ? "ZAP the glowing tentacle tip!" : bi === 2 ? "ZAP the glowing toes!" : bi === 3 ? "He's down: ZAP him!" : (Fs && Fs.inB ? "Step OUT of the bubble, then ZAP!" : "ZAP the glowing hourglass!"); key = "open" + bi + (Fs && Fs.inB ? "b" : ""); }
    else if (bi === 3 && m === "spark") { text = ctx.touch ? "Run into the pink ring, tap BURST!" : "Run into the pink ring, press R!"; key = "spark"; }
    else if (bi === 3) { text = "Dodge! Wait for his crown to SPARK"; key = "wait" + bi; }
    else { text = "Wait for the GLOW, then zap " + SHORT[bi]; key = "wait" + bi; }
    if (force) key += "!";
    const pct = Math.round((meter / B.total) * 100);
    // (the % is part of the key: hints.objective() ignores a repeated key, so the % used to freeze at its first value)
    hints.objective(key + ":" + pct, text + " (" + pct + "%)", KEYS());
  }
  let objT = 0;

  // ---------------------------------------------------------------------------------------------- the turn
  function startTurn(i) {
    if (step === "turn") return;
    G.bump();
    step = "turn"; turnT = 0;
    const B = BEINGS[i];
    setOpen(false, true);
    cancelHazards();
    tk.disable(); tk.guide(false);
    player.enabled = false; player.maxSpeed = 3.4;
    ab.cancel();
    ui.boss.set(1); ui.setObjective(null); hints.clear(); ui.setPing(null); clearBeacon();
    beasts.halo.visible = false; beasts.spark.visible = false;
    if (Fs && Fs.bub) Fs.bub.length = 0;
    const g = G.gen;
    const bx = Fs ? Fs.bodyX : aim.x, bzz = Fs ? Fs.bodyZ : aim.z;
    const gy = Math.max(-0.3, arena.heightAt(bx, bzz));
    const ky = i === 1 ? -0.3 : gy;
    // the camera: from the player's side, looking at the being
    let ux = player.x - bx, uz = player.z - bzz; const L = Math.hypot(ux, uz) || 1; ux /= L; uz /= L;
    // the whole being in the picture (Gorbo is tall: farther + higher), the camera kept inside the rim clouds (r 17)
    const big = i === 2 ? 1 : 0;
    const Dw = 12 + big * 4;
    let D = Dw;
    { const bb = bx * ux + bzz * uz, cc = bx * bx + bzz * bzz - 17 * 17, disc = bb * bb - cc; if (disc > 0) D = Math.max(6, Math.min(Dw, -bb + Math.sqrt(disc))); }
    const camY = 4.5 + big * 2.5 + (Dw - D) * 0.45, lookY = 3.2 + big * 1.6;
    const cx = bx + ux * D, cz = bzz + uz * D;
    const yawTo = Math.atan2(ux, uz);
    seatPos(i, SP);
    turnInfo = { i, bx, bz: bzz, ky, yaw: yawTo, sx: SP.x, sy: SP.y + 0.25, sz: SP.z, syaw: SP.yaw, t: 0, phase: 0 };
    // the close-up on the new platypus: in front of it, at its own height, so it is mid-picture above the caption
    const ks = B.size / 3.2, kd = 3.6 + ks * 2.4;
    const kx = bx + ux * kd, kz = bzz + uz * kd, kyy = ky + 0.9 + ks * 0.9;
    M("setIntensity", 0.4, 1);
    cinema.play([
      { call: () => { S("choir"); A("transform", 3); for (let k = 0; k < 3; k++) FX("transformSwirl", bx + Math.sin(k * 2.1) * 1.2, gy, bzz + Math.cos(k * 2.1) * 1.2, 2.4, 7); FX("dissolve", bx, gy, bzz, 7, 0xffb6e6, 100); } },
      { shot: { pos: [cx, camY, cz], look: [bx, lookY, bzz], fov: F(56), to: { pos: [bx + ux * (D - 2), camY - 0.5, bzz + uz * (D - 2)] }, dur: 2.6, ease: "inOut" }, hold: false },
      { wait: 1.9 },
      { call: () => { turnInfo.phase = 1; turnInfo.t = 0; showKing(i, bx, ky, bzz, yawTo); v1.set(bx, gy + 2, bzz); FX("confetti", v1, null, 120); FX("sparkle", v1, 0xffd0f0, 24); cinema.shake(0.04, 0.5); A("tribeCheer", 0.6); } },
      { shot: { pos: [kx + uz * 1.2, kyy + 0.8, kz - ux * 1.2], look: [bx, ky + ks * 0.75, bzz], fov: F(50), to: { pos: [kx - uz * 0.8, kyy + 0.4, kz + ux * 0.8] }, dur: 3.2, ease: "inOut" }, hold: false },
      { caption: B.turned, narr: true, dur: 2.2 },
      { call: () => { if (king && king.playBow) king.playBow(); } },
      { wait: 1.2 },
      { call: () => { turnInfo.phase = 2; turnInfo.t = 0; } },
      { shot: { pos: [0, 4.5, -3], look: [SP.x, SP.y + 1, SP.z], fov: F(55), dur: 2.4 }, hold: false },
      { wait: 2.2 },
      { call: () => finishTurnSeat(i) },
      { wait: 0.9 },
    ], { skippable: true, onDone: () => { if (g === G.gen) finishTurn(i); } });
  }
  let turnInfo = null;
  function finishTurnSeat(i) {
    if (seated[i]) return;
    hideKing();
    showBeing(-1);
    if (target) { try { tk.turn(target, { quiet: true }); } catch (e) { /* */ } if (target.pie) { target.pie.age = -1e9; } target = null; }
    fillSeat(i, false);
    paintProgress();
    ui.call(BEINGS[i].id === "gorbo" ? "GORBO IS SEATED" : "SEAT " + (i + 1) + " / 5", "", "good");
  }
  function finishTurn(i) {
    finishTurnSeat(i);
    turnInfo = null;
    beasts.U.uTurn.value = 0;
    if (i < 4) {
      cinema.fade("black", 0.25);
      const g = G.gen;
      G.after(0.3, () => { if (g === G.gen) { player.teleport(player.x, player.z, Math.atan2(-player.x, -player.z)); cam.yaw = player.yaw; startBeing(i + 1); } });
    } else startParade();
  }
  function updateTurn(dt) {
    const T = turnInfo;
    if (!T) return;
    T.t += dt;
    beasts.U.uTurn.value = T.phase === 0 ? sstep(T.t / 1.2) : 0;
    const being = bi >= 0 ? MODELS()[bi] : null;
    if (T.phase === 0 && being) { const s = 1 + Math.sin(T.t * 30) * 0.02 * T.t; being.root.scale.setScalar(s); }
    if (T.phase >= 1 && being && being.root.parent) {
      const s = Math.max(0, 1 - T.t / 0.35);
      being.root.scale.setScalar(Math.max(0.001, s));
      if (s <= 0) being.root.visible = false;
      if (Fs && Fs.bub) beasts.goddess.bubbles.count = 0;
    }
    if (!king || !king.group.parent) return;
    const g = king.group, B = BEINGS[T.i];
    const ks = B.size / 3.2;
    if (T.phase === 1) {
      const k = clamp(T.t / 0.45, 0, 1);
      const sc = k < 0.7 ? lerp(0.05, ks * 1.25, k / 0.7) : lerp(ks * 1.25, ks, (k - 0.7) / 0.3);
      g.scale.setScalar(sc);
      g.position.set(T.bx, T.ky, T.bz);
      g.rotation.set(0, T.yaw, 0);
    } else if (T.phase === 2) {
      const k = sstep(T.t / 2.0);
      g.position.set(lerp(T.bx, T.sx, k), lerp(T.ky, T.sy, k) + Math.sin(k * PI) * 5, lerp(T.bz, T.sz, k));
      g.rotation.set(0, T.yaw + wrap(T.syaw - T.yaw) * k + Math.sin(k * PI) * 0.6, Math.sin(k * PI * 2) * 0.2);
      g.scale.setScalar(ks);
      if ((T.sparkT = (T.sparkT || 0) - dt) <= 0) { T.sparkT = 0.08; v1.set(g.position.x, g.position.y + 0.5, g.position.z); FX("sparkle", v1, 0xffe8a8, 3); }
    }
    KB.time = clock; KB.moving = false; KB.speed = 0;
    king.update(dt, KB);
  }

  // ---------------------------------------------------------------------------------------------- the parade
  const SHAPES = [1, 1, 2, 3];   // unicorn, griffin, yeti, sea serpent
  const COLS = [0xf8f4ff, 0xe8b04a, 0xeef4ff, 0x3fc0a0];
  const P = {
    list: [], turned: 0, ang: 0, gatherN: 0,
    reset() { P.list.length = 0; P.turned = 0; P.ang = 0; P.gatherN = 0; },
    init() {
      P.reset();
      const pw = tk.pawns;
      for (let i = 0; i < PARADE_N; i++) {
        const grp = i % 4, kind = Math.floor(i / 15) % 4;
        const o = { i, grp, kind, off: (Math.floor(i / 4) / 15) * 0.9 - 0.45 + (Math.random() - 0.5) * 0.1, lane: 12.2 + (i % 3) * 1.6 + Math.random() * 0.6, x: 0, z: 0, y: 0, yaw: 0, turned: false, tT: 0, gx: 0, gz: 0, hop: Math.random() * TAU, sc: kind === 2 ? 1.45 : kind === 3 ? 1.9 : 1.6 };
        P.list.push(o);
        pw.set(i, 0, -50, 0, 0, o.sc, COLS[kind], SHAPES[kind]);
      }
    },
    groupAng(g) { return P.ang + g * (TAU / 4); },
  };
  function startParade() {
    hardStop();
    toArena();
    step = "parade"; bi = 5;
    showBeing(-1);
    for (let k = 0; k < 5; k++) fillSeat(k, true);
    P.init();
    updateParade(0, false);
    player.teleport(0, -11.5, 0); cam.yaw = 0;
    const g = G.gen;
    M("play", "tribe", { at: "bar", intensity: 0.9 }); musState = "tribe";
    cinema.play([
      { call: () => cinema.fade("clear", 0.5) }, // (not a blocking fade step: a skip of the cutscene before would clobber its unblock callback)
      { shot: { pos: [0, 9, -20], look: [0, 0, 0], fov: F(60), to: { pos: [6, 7, -16] }, dur: 4.2, ease: "inOut" }, hold: false },
      { call: () => { ui.banner("THE PARADE", "60 little beasts stampede! BURST them!", 3); A("tribeCheer", 1); } },
      { caption: "Unicorns! Griffins! Yetis! Sea serpents! Every little beast in the universe is coming!", who: "Wizard Wobble", dur: 3.2 },
    ], { skippable: true, onDone: () => { if (g === G.gen) beginParade(); } });
  }
  function beginParade() {
    step = "parade";
    kit();
    checkpoint.set("parade", { x: 0, z: -11.5, yaw: 0, label: "The parade", silent: true, restore: () => true });
    paintProgress();
    hints.set(ctx.touch ? "Run next to the stampede and tap BURST! Everything close becomes a platypus." : "Run next to the stampede and press R: BURST! Everything close becomes a platypus.",
      "Stand in their way: they run round the edge of the island.");
    paradeObjective(true);
    ui.showHud(true);
    // a higher, farther camera: the stampede reads as a herd (from 7.6 m the little beasts were odd shapes)
    cam.wantDist = 10.5; cam.pitch = 0.5; cam.maxDist = 13;
    player.enabled = true;
    cinema.fade("clear", 0.4);
  }
  function paradeObjective(force) {
    const t = (ctx.touch ? "Tap BURST next to the stampede!" : "Press R next to the stampede: BURST!") + " (" + P.turned + " / " + PARADE_N + ")";
    hints.objective("p" + P.turned + (force ? "!" : ""), t, ctx.touch ? "BURST: one tap · it recharges in 3 s" : "R: BURST (3 s to recharge)");
  }
  function paradeBurst() {
    let n = 0;
    for (const o of P.list) {
      if (o.turned) continue;
      if (Math.hypot(o.x - player.x, o.z - player.z) > 6.8) continue;
      o.turned = true; o.tT = 0; n++;
      tk.pawns.turn(o.i, Math.hypot(o.x - player.x, o.z - player.z) * 0.05);
      // a gathering spot round the pool
      const a = (P.gatherN++ / PARADE_N) * TAU * 3.0, r = POOL_R + 1.4 + (P.gatherN % 3) * 0.9;
      o.gx = Math.sin(a) * r; o.gz = Math.cos(a) * r;
      v1.set(o.x, o.y + 0.6, o.z); FX("sparkle", v1, 0xffb6e6, 6);
      if (n <= 8) FX("confetti", v1, null, 10);
    }
    if (n) {
      P.turned += n;
      S("pop", 0); A("transform", 1.2);
      ui.call(n >= 10 ? "MEGA BURST x" + n + "!" : "BURST x" + n + "!", "", "good");
      paintProgress(); paradeObjective();
      if (P.turned >= PARADE_N) { const g = G.gen; G.after(1.2, () => { if (g === G.gen) startFinale(); }); }
    } else say("pfar", "MISSED!", "get closer to the stampede first", 2.5);
  }
  function updateParade(dt, L) {
    const pw = tk.pawns;
    if (!pw || !P.list.length) return;
    // the herd runs round the rim, a little slower when the player is right there
    P.ang += dt * 0.15;
    let guideX = 0, guideZ = 0, best = 1e9;
    for (const o of P.list) {
      if (!o.turned) {
        const a = P.groupAng(o.grp) + o.off;
        const wob = Math.sin(clock * 0.7 + o.grp * 1.7) * 1.2;
        const r = o.lane + wob;
        const nx = Math.sin(a) * r, nz = Math.cos(a) * r;
        o.yaw = Math.atan2(nx - o.x, nz - o.z) || o.yaw;
        o.x = nx; o.z = nz;
        o.hop += dt * 11;
        o.y = arena.heightAt(o.x, o.z) + Math.abs(Math.sin(o.hop)) * 0.18;
        const d = Math.hypot(o.x - player.x, o.z - player.z);
        if (d < best) { best = d; guideX = o.x; guideZ = o.z; }
      } else {
        o.tT += dt;
        if (o.tT > 0.7) {
          const dx = o.gx - o.x, dz2 = o.gz - o.z, d = Math.hypot(dx, dz2);
          if (d > 0.2) { const sp = Math.min(d, 3.2 * dt); o.x += (dx / d) * sp; o.z += (dz2 / d) * sp; o.yaw = Math.atan2(dx, dz2); }
          else o.yaw = Math.atan2(-o.x, -o.z);
          o.hop += dt * (d > 0.2 ? 12 : 6);
        }
        o.y = arena.heightAt(o.x, o.z) + Math.abs(Math.sin(o.hop)) * 0.25;
      }
      pw.set(o.i, o.x, o.y, o.z, o.yaw, o.sc);
    }
    P.nearX = guideX; P.nearZ = guideZ; P.nearD = best;
    if (L && best < 1e8) {
      setBeacon(guideX, arena.heightAt(guideX, guideZ) + 3.2, guideZ, 0xff9ef0);
      if (beaconAt) { v1.set(beaconAt.x, beaconAt.y - 2, beaconAt.z); ctx.project(v1, prj, 0); if (!prj.visible && ctx.bearing) ui.setPing(ctx.bearing(beaconAt.x, beaconAt.z), 1); else ui.setPing(null); }
    }
  }

  // ---------------------------------------------------------------------------------------------- the finale + win
  function startFinale() {
    if (step === "finale" || step === "done" || step === "boot") return;
    G.bump();
    step = "finale";
    player.enabled = false;
    tk.disable(); ab.cancel();
    ui.setObjective(null); hints.clear(); ui.setPing(null); clearBeacon();
    ui.showHud(false); ui.boss.hide();
    M("stop", 1.2);
    const g = G.gen;
    // the pay-off: after the wide shot, a slow pan along the five seats, close enough to SEE the five god-platypuses
    // with their items (from the far shot they were specks)
    const s0 = seatPos(0, { x: 0, y: 0, z: 0, yaw: 0 }), s4 = seatPos(4, { x: 0, y: 0, z: 0, yaw: 0 });
    cinema.play([
      { call: () => cinema.fade("clear", 0.4) }, // (not a blocking fade step: a skip of the cutscene before would clobber its unblock callback)
      { shot: { pos: [0, 14, -26], look: [0, 3, 6], fov: F(62), to: { pos: [0, 10, -21] }, dur: 4.5, ease: "inOut" }, hold: false },
      { call: () => { tk.platypie.cheer(9); A("tribeCheer", 1); A("victory"); if (platypus.cheer) platypus.cheer(); for (let k = 0; k < 5; k++) { seatPos(k, SP); v1.set(SP.x, SP.y + 2, SP.z); FX("confetti", v1, null, 50); } v1.set(0, 2, 0); FX("confetti", v1, null, 120); } },
      { caption: "Dragons, krakens, Gorbo, kings of the sky, the keeper of time itself...", who: "Wizard Wobble", dur: 3.4 },
      { shot: { pos: [-3, 7.6, 9], look: [s0.x, s0.y + 1.6, s0.z], fov: F(46), to: { pos: [3, 7.6, 9], look: [s4.x, s4.y + 1.6, s4.z] }, dur: 6, ease: "inOut" }, hold: false },
      { call: () => { for (let k = 0; k < 5; k++) { seatPos(k, SP); v1.set(SP.x, SP.y + 2.5, SP.z); FX("sparkle", v1, 0xffe28a, 16); } } },
      { caption: "...all platypus. Every beast. Every god.", who: "Wizard Wobble", dur: 3.0 },
      { wait: 2.6 },
    ], { skippable: true, onDone: () => { if (g === G.gen) finishFinale(); } });
  }
  function finishFinale() { if (finaleDone) return; finaleDone = true; win(); }

  // =====================================================================================================
  // per frame
  // =====================================================================================================
  // THE BOSS CAMERA: behind the player on the line from the being, looking between the two, so a giant being and the
  // little platypus are both in the picture. Movement stays camera-relative (cam.yaw follows). A player who orbits the
  // camera himself (mouse drag / touch look) gets his own yaw for a moment (cam.manualT), then the lock comes back.
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), camWant = new THREE.Vector3(), lookWant = new THREE.Vector3();
  let camOn = false, camYaw = 0, camFov = 0;
  function bossCam(dt) {
    if (cinema.playing) { camOn = false; return; }
    const camera = ctx.camera;
    ctx.takeCamera();
    const fx = open ? aim.x : Fs.bodyX, fz = open ? aim.z : Fs.bodyZ;
    const fy = open ? aim.y : Math.min(Fs.bodyY, 6.5);
    const dx = fx - player.x, dz2 = fz - player.z, d = Math.hypot(dx, dz2);
    if (!camOn) { camYaw = cam.yaw; camPos.copy(camera.position); camera.getWorldDirection(camLook).multiplyScalar(8).add(camera.position); }
    let want = d > 1.5 ? Math.atan2(dx, dz2) : camYaw;
    if (cam.manualT > 0) want = cam.yaw;
    camYaw += wrap(want - camYaw) * Math.min(1, dt * 2.4);
    cam.yaw = camYaw;
    const near = clamp((9 - d) / 6, 0, 1);
    const D = 7.4 + near * 1.8 + (ctx.camera.aspect < 1 ? 1.5 : 0), Hh = 3.0 + clamp(fy - 2.5, 0, 4) * 0.22 + near * 0.6;
    camWant.set(player.x - Math.sin(camYaw) * D, player.y + Hh, player.z - Math.cos(camYaw) * D);
    const gy = arena.heightAt(camWant.x, camWant.z);
    if (camWant.y < gy + 1.2) camWant.y = gy + 1.2;
    const k = clamp(d / 14, 0.3, 0.55);
    lookWant.set(lerp(player.x, fx, k), lerp(player.y + 0.6, fy, k * 0.85), lerp(player.z, fz, k));
    const snap = !camOn || camPos.distanceTo(camWant) > 16;
    if (snap && camOn) { camPos.copy(camWant); camLook.copy(lookWant); }
    const kp = 1 - Math.exp(-dt * (camOn ? 5 : 3)), kl = 1 - Math.exp(-dt * (camOn ? 6 : 3));
    camPos.lerp(camWant, kp); camLook.lerp(lookWant, kl);
    camOn = true;
    camera.position.copy(camPos);
    camera.lookAt(camLook);
    const fov = F(60);
    if (Math.abs(fov - camFov) > 0.01 || Math.abs(camera.fov - fov) > 0.01) { camFov = fov; camera.fov = fov; camera.updateProjectionMatrix(); }
  }
  function releaseCam(blend) { camOn = false; try { ctx.releaseCamera(blend === undefined ? 0.5 : blend); } catch (e) { /* not taken */ } }
  function updateFightFrame(dt) {
    if (!Fs || bi < 0 || bi > 4) return;
    const L = live() && step === BEINGS[bi].id;
   FIGHT[bi].update(Fs, dt, L);
    // the glow
    glowK = clamp(glowK + (open ? dt * 6 : -dt * 3), 0, 1);
    if (bi !== 3 || Fs.mode !== "spark") beasts.U.uGlow.value = glowK;
    beasts.U.uFlash.value = Math.max(0, beasts.U.uFlash.value - dt * 4);
    const h = beasts.halo;
    h.visible = open && step !== "turn";
    if (h.visible) {
      const s = (bi === 0 ? 3.2 : bi === 2 ? 2.8 : 2.2) * (1 + Math.sin(clock * 10) * 0.12);
      h.position.set(aim.x, aim.y + 0.1, aim.z); h.scale.set(s, s, s);
      h.material.color.set(BEINGS[bi].glow);
      h.material.opacity = bi === 4 && Fs.inB ? 0.35 : 1;
    }
    if (step === BEINGS[bi].id && lockOn) bossCam(dt);
    if (!L) return;
    // the marker over the being, the arrow when it is off screen
    setBeacon(Fs.bodyX, Fs.bodyY + 2.4, Fs.bodyZ, open ? 0x9effc2 : 0xffe08a);
    v1.set(Fs.bodyX, Fs.bodyY, Fs.bodyZ); ctx.project(v1, prj, 0);
    if (!prj.visible && ctx.bearing) ui.setPing(ctx.bearing(Fs.bodyX, Fs.bodyZ), 1); else ui.setPing(null);
    objT -= dt;
    if (objT <= 0) { objT = 0.25; refreshObjective(); }
  }
  function update(dt, time) {
    if (step === "boot" || step === "done") return;
    clock += dt;
    hints.tick(dt);
    updateHazards();
    updateFightFrame(dt);
    if (step === "turn") updateTurn(dt);
    if (step === "parade" || step === "finale") updateParade(dt, live() && step === "parade");
    placeItems();
    tk.update(dt, time);
    if (audio && audio.setEar) audio.setEar(player.x, player.z, cam.yaw);
  }
  function onAction(name) { void name; return false; }

  // =====================================================================================================
  // level interface
  // =====================================================================================================
  function enter() {
    hardStop();
    toArena();
    setupRun(0);
    try { ctx.renderer.compile(ctx.scene, ctx.camera); } catch (e) { /* compiled on first sight instead */ }
    step = "intro";
  }
  function exit() {
    hardStop();
    step = "boot";
    try { tk.reset(); } catch (e) { /* fine */ }
    showBeing(-1);
    for (let k = 0; k < 5; k++) seated[k] = null;
    if (arena) arena.resetSeats();
    hideKing();
    if (root.parent) root.parent.remove(root);
    if (tk.group.parent) tk.group.parent.remove(tk.group);
    A("stopAll");
    if (ctx.world === arena.world) ctx.setWorld(null);
    FX("setGround", null, null);
    hints.clear();
    musState = "";
    player.maxSpeed = 3.4;
    Fs = null; target = null; bi = -1;
  }
  function win() {
    if (step === "done" || step === "boot") return;
    hardStop();
    step = "done";
    M("stop", 2.5);
    cinema.endCard("EVERY BEAST AND GOD IS A PLATYPUS.", { hold: 3, sub: "MINIGAME 4 COMPLETE" }, () => ctx.complete());
  }
  function skipTo(name) {
    if (step === "boot" || STEPS.indexOf(name) < 0) return false;
    const i = BEINGS.findIndex((b) => b.id === name);
    if (name === "intro") startIntro();
    else if (i >= 0) { setupRun(i); startBeing(i, { quick: true }); }
    else if (name === "parade") { setupRun(5); startParade(); }
    else if (name === "finale") { setupRun(5); startParade(); for (const o of P.list) { o.turned = true; tk.pawns.turn(o.i, 0); } P.turned = PARADE_N; startFinale(); }
    else win();
    return true;
  }
  return {
    build, enter, start, update, exit, onAction, skipTo, win, STEPS,
    state() {
      const B = bi >= 0 && bi < 5 ? BEINGS[bi] : null;
      const hz = HZ.filter((h) => !h.done).map((h) => ({ kind: h.kind, x: +h.x.toFixed(2), z: +h.z.toFixed(2), r: h.r, bx: +h.bx.toFixed(2), bz: +h.bz.toFixed(2), in: +(h.at - clock).toFixed(2), dmg: h.dmg }));
      const F = Fs;
      let seats = 0; for (let k = 0; k < 5; k++) if (seated[k]) seats++;
      return {
        step, being: B ? B.id : "", bi, meter, total: B ? B.total : 0, open, mode: F ? F.mode || "" : "",
        aim: { x: +aim.x.toFixed(2), y: +aim.y.toFixed(2), z: +aim.z.toFixed(2) }, targetable: !!(target && target.targetable && target.alive),
        body: F && F.bodyX !== undefined ? { x: +F.bodyX.toFixed(2), y: +F.bodyY.toFixed(2), z: +F.bodyZ.toFixed(2) } : null,
        hazards: hz, ring: F && F.ring ? { x: F.ring.x, z: F.ring.z, r: +(F.ring.r || 0).toFixed(2), hit: F.ring.hit } : null,
        bubbles: F && F.bub ? F.bub.map((b) => ({ x: +b.x.toFixed(2), z: +b.z.toFixed(2), r: +b.r.toFixed(2) })) : [], inBubble: !!(F && F.inB),
        king: bi === 3 && F ? { x: +F.x.toFixed(2), z: +F.z.toFixed(2), mode: F.mode } : null,
        seats, parade: { turned: P.turned, left: P.list.length ? PARADE_N - P.turned : 0, near: P.nearD !== undefined ? { x: +P.nearX.toFixed(2), z: +P.nearZ.toFixed(2), d: +P.nearD.toFixed(2) } : null },
        hp: health.on ? Math.round(health.hp * 10) / 10 : 0, tries: checkpoint.tries || 0, deaths: checkpoint.deaths || 0, cp: checkpoint.id,
        burstReady: tk ? tk.state().burstReady : false, objective: hints.key || "", hint: hintAbout,
      };
    },
  };
}
