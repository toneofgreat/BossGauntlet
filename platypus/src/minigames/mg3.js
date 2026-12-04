// mg3.js - MINIGAME 3 "PLANET PLATYPUS (AND THE MOON)" (MINIGAMES.md Part B M3, STORY5.md): make the world a platypus,
// and the moon.
//
// PART 1 - THE EARTH (src/minigames/mg3-planet.js): a grassy plain ringed by six biomes (volcano, ice, jungle, desert,
// city, ocean shelf). In each stands a PLANET CORE, a tall crystal pylon. HOLD the ZAP on a core (F / left mouse / the
// Fire button, within 12 m) for 3 s: its ring of light fills (letting go keeps HALF), it shakes, cracks and becomes a
// giant crystal PLATYPUS, and its whole biome turns platypus brown in a wave. PLANET DEFENSE: every 2.5 s a glowing
// pillow-rock meteor aims at you (a red circle on the ground for 1.2 s: step out of it, or BURST it out of the sky).
// 5 hearts, a checkpoint at every core. 6 / 6 -> the camera flies up into space and the EARTH (the kit's morph sphere)
// melts into a giant curled platypus that blinks.
// PART 2 - THE MOON (src/minigames/mg3-moon.js): low gravity (gravity 5.5, jump 6.5: you FLOAT), a grey moon chunk in
// space with a crater rim, a mesa and floating rocks you can only reach because you float. Five MOON CORES (2 s each);
// rolling moon boulders telegraphed by a red lane + dust. Fall off into space -> back on the last safe ground, 1 heart.
// 5 / 5 -> the Moon morphs into a smaller platypus that swims round the Earth-platypus. End card
// "THE EARTH AND THE MOON ARE PLATYPUSSES." Board: time (the run clock; respawns do not stop it).
//
// House style (level16 / mg1): STEPS + skipTo, hardStop() at the top of every beat starter, gen guards on every timer,
// objective / hints (20 s / 45 s), win() per LEVELS4.md A10. Sounds in mg3-sound.js. Bloodless: meteors are pillows.
import { createTransformKit } from "./kit-transform.js";
import { createHints, createGen } from "./mgkit.js";
import { createEarth3, createChargeRing, createMeteors, vnoise, BIOME_NAMES } from "./mg3-planet.js";
import { createMoon3, createSpace3, MOON_START } from "./mg3-moon.js";
import { createMg3Sound } from "./mg3-sound.js";

export const meta = { n: 3, title: "PLANET PLATYPUS (AND THE MOON)", kicker: "MINIGAME 3", board: "time" };

const STEPS = ["intro", "earth", "core6", "earthmorph", "moonintro", "moon", "moon5", "moonmorph", "done"];
const EARTH_HITS = 12;        // 3 s of holding the ZAP (4 zaps a second)
const MOON_HITS = 8;          // 2 s
const EARTH_START = { x: 0, z: 2.5, yaw: 0 };
const PI = Math.PI;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const CORE_TINT = [0xffc8a8, 0xd8f6ff, 0xc8ffc0, 0xfff0b8, 0xeed8ff, 0xb8e0ff];
const MOON_TINT = [0xeef2ff, 0xe0d8ff, 0xd0f2ff, 0xfff0d0, 0xffd8ee];
const MOON_PAINT = [0xc8d0ff, 0xb8a0ff, 0x8fe0ff, 0xffd080, 0xff9ed0];
const EARTH_SKY = { x: -30, y: 45, z: 170 };

function earthColor(nx, ny, nz) {
  if (Math.abs(ny) > 0.86) return 0xf4f8ff;
  const n = 0.6 * vnoise(nx * 2.3 + nz * 1.1 + 5, ny * 2.6 - nz * 0.9 + 3) + 0.4 * vnoise(nx * 5.1 - 2, nz * 4.7 + ny * 3.3);
  if (n < 0.5) return n < 0.44 ? 0x2a64c8 : 0x3f86dc;
  const lat = Math.abs(ny);
  if (lat < 0.3 && n > 0.62) return 0xe2c27e;
  return n > 0.66 ? 0x2f7a35 : 0x4ea24a;
}
function moonColor(nx, ny, nz) {
  const n = vnoise(nx * 3.1 + 2, ny * 3.3 + nz * 2.1);
  return n > 0.62 ? 0x8a8884 : n > 0.3 ? 0xbab8b2 : 0xa6a49f;
}

export function createLevel(ctx) {
  const { THREE, player, platypus, cam, ui, cinema } = ctx;
  const audio = ctx.audio, music = ctx.music, ab = ctx.abilities, health = ctx.health, checkpoint = ctx.checkpoint;
  function A(name, a, b, c, d) { const f = audio && audio[name]; if (typeof f !== "function") return undefined; try { return f.call(audio, a, b, c, d); } catch (e) { return undefined; } }
  function FX(name, a, b, c, d, e, g) { const f = ctx.fx && ctx.fx[name]; if (typeof f !== "function") return undefined; try { return f.call(ctx.fx, a, b, c, d, e, g); } catch (err) { return undefined; } }
  function M(name, a, b) { const f = music && music[name]; if (typeof f !== "function") return undefined; try { return f.call(music, a, b); } catch (e) { return undefined; } }
  function S(name, a, b) { const f = snd && snd[name]; if (typeof f !== "function") return undefined; try { return f.call(snd, a, b); } catch (e) { return undefined; } }
  function F(v) { const a = ctx.camera.aspect || 1.78; if (a >= 1.3) return v; return Math.min(80, (2 * Math.atan((Math.tan((v * PI) / 360) * 1.3) / a) * 180) / PI); }
  const panOf = (x, z) => (ctx.bearing ? clamp(Math.sin(ctx.bearing(x, z)), -1, 1) : 0);

  let earth = null, moon = null, space = null, snd = null, tk = null, ring = null, meteors = null, earthMorph = null, moonMorph = null;
  const hints = createHints(ui, ctx), G = createGen(ctx);
  let step = "boot", part = "", clock = 0, musState = "", hum = null, quietSetup = false, toldHalf = false, toldMeteor = false;
  let meteorT = 0, smokeT = 0, safeT = 0, demoK = -1, morph = null, orbitOn = false, orbitA = 0, finaleDone = false, moonTarget = -1, bursts = 0, popped = 0;
  const coreT = [];
  const safe = { x: 0, z: 0, yaw: 0 };
  const v1 = new THREE.Vector3(), prj = { x: 0, y: 0, visible: false };
  let stoneH = null, stoneAt = null, nextStone = -1, lastUp = false;

  // ===================================================================================================================
  // build
  // ===================================================================================================================
  function build() {
    earth = ctx.shared("mg3planet", () => createEarth3(ctx));
    moon = ctx.shared("mg3moon", () => createMoon3(ctx));
    space = ctx.shared("mg3space", () => createSpace3(ctx));
    snd = ctx.shared("mg3sound", () => createMg3Sound(ctx));
    tk = createTransformKit(ctx, { crowdMax: 16, total: 6, label: "planet cores", army: null, spectacle: 1.6, followMax: 0,
      zap: { rate: 4, range: 12, assist: 0.6, color: 0x8ff7ff, label: "Zap" }, burst: { radius: 6, cooldown: 6, power: 3, label: "BURST" } });
    tk.onBurst = onBurst;
    tk.onAllTurned = () => { const g = G.gen; G.after(1.5, () => { if (g === G.gen) { if (part === "earth") startEarthMorph(); else if (part === "moon") startMoonMorph(); } }); };
    ring = createChargeRing(THREE);
    meteors = createMeteors(THREE, 5);
    earthMorph = tk.createMorph({ kind: "sphere", radius: 9, segments: 96, colorA: earthColor, curl: 0.35 });
    moonMorph = tk.createMorph({ kind: "sphere", radius: 3.6, segments: 64, colorA: moonColor, colorB: 0xb3a596, curl: 0.35 });
    earthMorph.mesh.material.fog = false; moonMorph.mesh.material.fog = false;
    earthMorph.mesh.name = "mg3EarthMorph"; moonMorph.mesh.name = "mg3MoonMorph";
    moon.onFall = onMoonFall;
    if (ctx.debug) ctx.debug.mg3 = { earth, moon, space, tk, snd, ring, meteors, earthMorph, moonMorph, coreT, MET, BOU, get step() { return step; }, setup: (n) => skipTo(n), toSpace: (w) => toSpace(w) };
  }

  // Everything back to nothing, behind black. Every beat starter begins here.
  function hardStop() {
    G.bump();
    cinema.reset();
    cinema.fade("black", 0);
    cinema.tint(null);
    ctx.clearTimers();
    ctx.setTimeScale(1, 0);
    ui.clearSpeech();
    ui.showHud(false);
    ui.setObjective(null); hints.clear();
    ui.setAction(null); ui.setCharge(null);
    ui.boss.hide(); ui.setPing(null); ui.setTricks(null);
    ctx.setSpeaker(null);
    if (tk) { tk.guide(false); tk.disable(); }
    clearMeteors(); clearBoulders(); clearStone();
    if (ring) ring.hide();
    if (hum) { hum.stop(); hum = null; }
    A("stopAmbience");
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
    player.maxSpeed = 4; player.lock = 0; player.face = null; player.canJump = true; player.canDive = true;
    player.kx = player.kz = 0; player.invuln = 0;
    player.gravity = 17; player.jumpV = 6.0;
    player.stop();
    cam.wantDist = 7.6; cam.pitch = 0.38; cam.maxDist = 10; // low enough that a 4 m core ahead stays under the HUD pills
    morph = null; orbitOn = false; demoK = -1; moonTarget = -1;
  }

  // ===================================================================================================================
  // worlds
  // ===================================================================================================================
  function attach(w) {
    for (const o of [tk.group, ring.mesh]) if (o.parent !== w.group) w.group.add(o);
    if (w === earth && meteors.mesh.parent !== earth.group) earth.group.add(meteors.mesh);
  }
  function toEarth() {
    part = "earth";
    attach(earth);
    if (ctx.world !== earth) ctx.setWorld(earth);
    tk.setWorld(earth);
    FX("setGround", earth.heightAt, null);
  }
  function toMoon() {
    part = "moon";
    attach(moon);
    earthMorph.set(1);
    earthMorph.mesh.position.set(EARTH_SKY.x, EARTH_SKY.y, EARTH_SKY.z);
    earthMorph.mesh.rotation.set(0.35, 2.4, 0.15);
    earthMorph.mesh.scale.setScalar(1);
    if (earthMorph.mesh.parent !== moon.sky) moon.sky.add(earthMorph.mesh);
    if (ctx.world !== moon) ctx.setWorld(moon);
    tk.setWorld(moon);
    FX("setGround", moon.heightAt, null);
  }
  function toSpace(which) {
    part = "space";
    player.enabled = false; player.hidden = true;
    for (const m of [earthMorph.mesh, moonMorph.mesh]) if (m.parent !== space.group) space.group.add(m);
    earthMorph.mesh.position.set(0, 0, 0); earthMorph.mesh.rotation.set(0, PI * 0.75, 0); earthMorph.mesh.scale.setScalar(1);
    moonMorph.mesh.position.set(17, 2.5, 14); moonMorph.mesh.rotation.set(0, 2.6, 0); moonMorph.mesh.scale.setScalar(1);
    earthMorph.set(which === "earth" ? 0 : 1);
    moonMorph.set(0);
    if (ctx.world !== space) ctx.setWorld(space);
    FX("setGround", -60, null);
    player.teleport(0, 0, 0);
  }

  // ===================================================================================================================
  // the cores (kit targets that need a long HOLD; letting go keeps half)
  // ===================================================================================================================
  function W() { return part === "moon" ? moon : earth; }
  function setupCores(which) {
    tk.reset();
    coreT.length = 0;
    const w = which === "moon" ? moon : earth, hits = which === "moon" ? MOON_HITS : EARTH_HITS, S0 = which === "moon" ? 0.72 : 1;
    tk.total = w.CORES.length;
    tk.opts.label = which === "moon" ? "moon cores" : "planet cores";
    w.CORES.forEach((c, i) => {
      w.cores.scale(i, 1); w.cores.charge(i, 0); w.cores.shake(i, 0);
      const t = tk.addTarget({ x: c.x, z: c.z, y: c.y + 0.47 * S0, r: 1.0, hp: hits + 1, kind: "core", size: which === "moon" ? 2.0 : 3.0,
        tint: which === "moon" ? MOON_TINT[i] : CORE_TINT[i], paint: which === "moon" ? MOON_PAINT[i] : c.color, aimY: which === "moon" ? 1.0 : 1.4, follow: false, zone: i,
        data: { i, lastHit: -9, decayed: true, disp: 0, crack: -1, shrink: -1, keep: 0, half: false }, onHit: onCoreHit, onTurn: onCoreTurn });
      coreT.push(t);
    });
    for (const c of w.colliders) c.on = true;
  }
  const chargeOf = (t) => (t.turned ? 1 : clamp((t.maxHp - t.hp) / (t.maxHp - 1), 0, 1));
  function onCoreHit(t, left) {
    const d = t.data;
    d.lastHit = clock; d.decayed = false;
    if (left <= 1) { t.hp = 1; if (d.crack < 0) { d.crack = 0; t.targetable = false; S("crack", panOf(t.x, t.z)); v1.set(t.x, t.y + 2, t.z); FX("sparkle", v1, 0xffffff, 14); ui.call("FULL!", "", "good"); } }
    const f = chargeOf(t);
    S("charge", f);
    if (f >= 0.5 && !d.half) { d.half = true; v1.set(t.x, t.y + 1.5, t.z); FX("sparkle", v1, 0xfff2a8, 8); }
    hints.progressed();
  }
  function onCoreTurn(t) {
    const d = t.data, i = d.i;
    W().cores.charge(i, 1);
    if (quietSetup) { W().cores.scale(i, 0); if (part === "earth") earth.turnBiome(i, true); return; }
    d.shrink = 0;
    hints.progressed();
    A("objective");
    cinema.shake(0.03, 0.5);
    v1.set(t.x, t.y + 2.4, t.z); FX("confetti", v1, null, 70); FX("sparkle", v1, 0xffb6e6, 18);
    const n = tk.turned, tot = tk.total;
    if (part === "earth") {
      earth.turnBiome(i, false);
      S("sparkleUp");
      ui.call(BIOME_NAMES[i] + " IS A PLATYPUS!", n < tot ? (tot - n) + " cores to go" : "", "good");
      const C = earth.CORES[i], r = Math.hypot(C.x, C.z), k = (r - 4) / r;
      if (n < tot) checkpoint.set("e" + n, { x: C.x * k, z: C.z * k, yaw: Math.atan2(-C.x, -C.z), label: BIOME_NAMES[i].replace("THE ", "The ").toLowerCase().replace(/^the /, "The "), restore: restoreEarth });
      if (hum) hum.level(n / tot);
    } else {
      S("sparkleUp");
      ui.call("MOON CORE " + n + " / " + tot + "!", n < tot ? "" : "", "good");
      const R = moon.ROUTES[i][0];
      if (n < tot) checkpoint.set("m" + n, { x: R.x, z: R.z, yaw: Math.atan2(-R.x, -R.z), label: "Moon core " + n, restore: restoreMoon });
      if (hum) hum.level(n / tot);
      moonTarget = -1;
    }
    if (n === tot - 1) { mus("boss", 0.85); cinema.caption("Just ONE core left!", 2.2, { who: "Wizard Wobble" }); }
    else mus("flight", 0.45 + 0.1 * n);
    refreshObjective(true);
  }
  function quietTurn(i) { quietSetup = true; try { tk.turn(coreT[i], { quiet: true }); } finally { quietSetup = false; } }
  function updateCores(dt) {
    const w = W();
    if (part !== "earth" && part !== "moon") return;
    let best = null, bd = 1e9;
    for (let k = 0; k < coreT.length; k++) {
      const t = coreT[k], d = t.data, i = d.i;
      // the crack: shake, then the turn
      if (d.crack >= 0 && !t.turned) {
        d.crack += dt;
        w.cores.shake(i, Math.min(1, d.crack * 3));
        if (d.crack >= 0.55) { w.cores.shake(i, 0); tk.turn(t); }
        continue;
      }
      if (d.shrink >= 0) { d.shrink += dt / 0.3; w.cores.scale(i, Math.max(0, 1 - d.shrink)); if (d.shrink >= 1) d.shrink = -1; }
      if (t.turned) continue;
      // letting go keeps HALF
      if (!d.decayed && clock - d.lastHit > 0.55) {
        d.decayed = true;
        const c = t.maxHp - t.hp, keep = Math.floor(c * 0.5);
        t.hp = t.maxHp - keep; d.keep = keep / (t.maxHp - 1);
        if (keep > 0 && !toldHalf && step !== "intro") { toldHalf = true; ui.hint(ctx.touch ? "You let go: the core keeps HALF. Hold ZAP until the ring is full!" : "You let go: the core keeps HALF. Hold F until the ring is full!", 4); }
      }
      const f = chargeOf(t);
      d.disp += (f - d.disp) * Math.min(1, dt * 10);
      if (demoK < 0 || k !== 0) w.cores.charge(i, d.disp);
      // who may be zapped right now
      const dist = Math.hypot(t.x - player.x, t.z - player.z), dy = Math.abs(player.y - t.y);
      t.targetable = part === "moon" ? dist < 7.5 && dy < 1.9 : dy < 4;
      const score = dist + dy * 3 - d.disp * 6;
      if (score < bd) { bd = score; best = t; }
    }
    // the ring (and the charge bar) on the core you are closest to / charging
    if (demoK >= 0) return;
    const playing = player.enabled && !cinema.playing;
    if (best && bd < 16 && playing) {
      const d = best.data, S0 = part === "moon" ? 0.72 : 1;
      ring.set(best.x, best.y - 0.47 * S0, best.z, d.disp, w.CORES[d.i].color || 0x8ff7ff, S0 * 1.05);
      ring.keep(d.decayed ? d.keep : 0);
      if (d.disp > 0.01) ui.setCharge(d.disp, "CORE CHARGE " + Math.round(d.disp * 100) + "%", 0); else ui.setCharge(null);
    } else { ring.hide(); ui.setCharge(null); }
  }

  // ===================================================================================================================
  // the meteors (Earth): a red circle for 1.2 s, then a glowing pillow-rock lands. BURST pops them in the air.
  // ===================================================================================================================
  const MET = [];
  for (let i = 0; i < 5; i++) MET.push({ on: false, t: 0, dur: 1.2, x: 0, z: 0, gy: 0, sx: 0, sy: 0, sz: 0, zone: -1, land: -1, rot: 0, trail: 0 });
  function clearMeteors() {
    for (let i = 0; i < MET.length; i++) { const m = MET[i]; if (m.on && m.land < 0 && m.zone >= 0) FX("dangerCancel", m.zone); m.on = false; m.zone = -1; if (meteors) meteors.hide(i); }
    if (meteors) meteors.commit();
  }
  function meteorEvery() { const t = checkpoint.tries || 0; return t >= 6 ? 5 : t >= 3 ? 3.6 : 2.5; }
  function spawnMeteor() {
    let m = null, mi = -1;
    for (let i = 0; i < MET.length; i++) if (!MET[i].on) { m = MET[i]; mi = i; break; }
    if (!m) return;
    const lead = Math.min(1.2, player.speed * 0.3);
    let x = player.x + Math.sin(player.yaw) * lead, z = player.z + Math.cos(player.yaw) * lead;
    const r = Math.hypot(x, z); if (r > 34) { x *= 34 / r; z *= 34 / r; }
    m.on = true; m.t = 0; m.dur = 1.2; m.x = x; m.z = z; m.gy = ctx.floorAt(x, z); m.land = -1; m.trail = 0; m.rot = Math.random() * 6;
    m.sx = x + 9; m.sy = m.gy + 30; m.sz = z - 7;
    const wy = earth.waterAt ? earth.waterAt(x, z) : -Infinity;
    m.zone = FX("dangerZone", { shape: "circle", x, z, y: wy > m.gy ? wy + 0.04 : m.gy, r: 2, seconds: 1.2, colorHex: 0xff2a1a });
    if (typeof m.zone !== "number") m.zone = -1;
    S("meteorFall", panOf(x, z));
    if (!toldMeteor) { toldMeteor = true; ui.hint("A METEOR! Walk out of the red circle!", 2.8); }
    void mi;
  }
  function updateMeteors(dt, live) {
    if (live) { meteorT -= dt; if (meteorT <= 0) { meteorT = meteorEvery(); spawnMeteor(); } }
    let any = false;
    for (let i = 0; i < MET.length; i++) {
      const m = MET[i];
      if (!m.on) continue;
      any = true;
      m.t += dt;
      if (m.land < 0) {
        const k = Math.min(1, m.t / m.dur), e = k * k;
        const x = m.sx + (m.x - m.sx) * e, y = m.sy + (m.gy + 0.7 - m.sy) * e, z = m.sz + (m.z - m.sz) * e;
        m.rot += dt * 5;
        meteors.set(i, x, y, z, m.rot, m.rot * 0.7, 0, 1);
        m.trail -= dt;
        if (m.trail <= 0) { m.trail = 0.05; FX("embers", x, y + 0.4, z, 0.35, 2); }
        if (k >= 1) {
          m.land = 0; m.zone = -1;
          // in the sea: a splash (the slam's dark crack decal looked like an ink blot on the water)
          const wy = earth.waterAt ? earth.waterAt(m.x, m.z) : -Infinity;
          if (wy > m.gy - 0.2) FX("splash", m.x, wy, m.z, 1.4); else FX("slam", m.x, m.z, 2.2, 0xffc49a, m.gy);
          v1.set(m.x, m.gy + 0.6, m.z); FX("sparkle", v1, 0xffb0d0, 10); FX("dust", m.x, m.gy + 0.2, m.z, 0.9);
          S("meteorThud", panOf(m.x, m.z));
          const d = Math.hypot(player.x - m.x, player.z - m.z);
          if (d < 9) cinema.shake(0.012 * (1 - d / 9), 0.25);
          if (d < 2.25 && player.y < m.gy + 1.8 && health.on && !health.dead) health.damage(1, { x: m.x, z: m.z, kind: "blast", knock: 4 });
        }
      } else {
        m.land += dt;
        const s = m.land < 0.15 ? 1 : Math.max(0, 1 - (m.land - 0.15) / 0.45);
        meteors.set(i, m.x, m.gy + 0.45 * s, m.z, m.rot, m.rot * 0.7, 0, s * 1.15, s * 0.65, s * 1.15);
        if (s <= 0) { m.on = false; meteors.hide(i); v1.set(m.x, m.gy + 0.3, m.z); FX("sparkle", v1, 0xffd0e8, 5); }
      }
    }
    if (any || live) meteors.commit();
  }
  function onBurst(hits) {
    bursts++;
    hints.progressed();
    let n = 0;
    for (let i = 0; i < MET.length; i++) {
      const m = MET[i];
      if (!m.on || m.land >= 0) continue;
      const k = Math.min(1, m.t / m.dur), e = k * k;
      const x = m.sx + (m.x - m.sx) * e, y = m.sy + (m.gy + 0.7 - m.sy) * e, z = m.sz + (m.z - m.sz) * e;
      if (Math.hypot(x - player.x, z - player.z) > 10 && Math.hypot(m.x - player.x, m.z - player.z) > 6) continue;
      if (m.zone >= 0) FX("dangerCancel", m.zone);
      m.on = false; m.zone = -1; meteors.hide(i);
      v1.set(x, y, z); FX("confetti", v1, null, 30); FX("sparkle", v1, 0xffe0f0, 12);
      S("pop", panOf(x, z));
      n++;
    }
    if (n) { popped += n; meteors.commit(); ui.call(n > 1 ? "POP x" + n + "!" : "METEOR POPPED!", "", "good"); }
    else if (hits > 0) ui.call("BURST!", "", "good");
  }

  // ===================================================================================================================
  // the moon boulders: a red lane for 1.4 s (and dust at its start), then a grey boulder rolls along it
  // ===================================================================================================================
  const BOU = [];
  function clearBoulders() {
    for (let i = 0; i < BOU.length; i++) { const b = BOU[i]; if (b.zone >= 0) FX("dangerCancel", b.zone); b.zone = -1; b.state = "wait"; b.t = 1.5 + i * 1.7; if (moon) moon.boulders.hide(i); }
    if (moon) moon.boulders.commit();
  }
  function boulderWait() { const t = checkpoint.tries || 0; return (2.6 + Math.random() * 3.4) * (t >= 6 ? 2.2 : t >= 3 ? 1.6 : 1); }
  function updateBoulders(dt, live) {
    const L = moon.LANES, R = moon.boulders.radius;
    let dirty = false;
    for (let i = 0; i < BOU.length; i++) {
      const b = BOU[i], lane = L[i];
      if (b.state === "wait") { if (!live) continue; b.t -= dt; if (b.t > 0) continue;
        // roll one way or the other
        const fw = Math.random() < 0.5;
        b.x0 = fw ? lane.x0 : lane.x1; b.z0 = fw ? lane.z0 : lane.z1; b.x1 = fw ? lane.x1 : lane.x0; b.z1 = fw ? lane.z1 : lane.z0;
        b.len = Math.hypot(b.x1 - b.x0, b.z1 - b.z0); b.dx = (b.x1 - b.x0) / b.len; b.dz = (b.z1 - b.z0) / b.len;
        b.zone = FX("dangerZone", { shape: "line", x: b.x0, z: b.z0, yaw: Math.atan2(b.dx, b.dz), len: b.len, width: 2.6, seconds: 1.4, colorHex: 0xff5a3a });
        if (typeof b.zone !== "number") b.zone = -1;
        FX("dust", b.x0, moon.baseH(b.x0, b.z0) + 0.3, b.z0, 1);
        S("roll", panOf(b.x0, b.z0));
        b.state = "warn"; b.t = 1.4; b.s = 0; b.rot = 0;
        continue;
      }
      if (b.state === "warn") { b.t -= dt; if (b.t <= 0) { b.state = "roll"; b.zone = -1; b.dustT = 0; } continue; }
      // roll
      b.s += 6.5 * dt; b.rot += (6.5 / R) * dt;
      const x = b.x0 + b.dx * b.s, z = b.z0 + b.dz * b.s, y = moon.baseH(x, z) + R * 0.92;
      moon.boulders.set(i, x, y, z, b.rot, Math.atan2(b.dx, b.dz), 0, 1);
      dirty = true;
      b.dustT -= dt;
      if (b.dustT <= 0) { b.dustT = 0.1; FX("footDust", x - b.dx * R, y - R * 0.8, z - b.dz * R, 0.9, 0x9c9a95); }
      if (Math.hypot(player.x - x, player.z - z) < R + 0.45 && player.y < y + R * 0.7 && health.on && !health.dead) health.damage(1, { x: x - b.dx, z: z - b.dz, kind: "blast", knock: 5 });
      if (b.s >= b.len) { b.state = "wait"; b.t = boulderWait(); moon.boulders.hide(i); FX("dust", x, y - 0.5, z, 1); }
    }
    if (dirty || !live) moon.boulders.commit();
  }

  // ===================================================================================================================
  // the Moon: falling off, the stepping-stone guide
  // ===================================================================================================================
  function onMoonFall() {
    if (part !== "moon" || cinema.playing || checkpoint.respawning || !health.on || health.dead) return;
    S("boing");
    ui.call("WHOOPS!", "you floated off the Moon", "miss");
    if (health.hp <= 1.01) { health.kill({ kind: "fall" }); return; }
    player.invuln = 0;
    health.damage(1, { kind: "fall", quiet: true });
    player.enabled = false;
    const g = G.gen;
    cinema.fade("black", 0.25, () => {
      if (g !== G.gen) return;
      player.teleport(safe.x, safe.z, safe.yaw);
      player.enabled = true;
      cinema.fade("clear", 0.35);
    });
  }
  function trackSafe(dt) {
    safeT -= dt;
    if (safeT > 0 || !player.grounded) return;
    safeT = 0.25;
    const w = ctx.world;
    if (!w || !w.heightAt) return;
    for (let k = 0; k < 4; k++) { const a = k * PI / 2; if (Math.abs(w.heightAt(player.x + Math.sin(a) * 0.9, player.z + Math.cos(a) * 0.9) - player.y) > 0.35) return; }
    safe.x = player.x; safe.z = player.z; safe.yaw = player.yaw;
  }
  function clearStone() { if (stoneH && stoneH.remove) stoneH.remove(); stoneH = null; stoneAt = null; nextStone = -1; }
  function pickMoonTarget() {
    if (moonTarget >= 0 && coreT[moonTarget] && !coreT[moonTarget].turned) return moonTarget;
    let best = -1, bd = 1e9;
    for (let i = 0; i < coreT.length; i++) {
      if (coreT[i].turned) continue;
      const R0 = moon.ROUTES[i][0];
      const d = Math.hypot(R0.x - player.x, R0.z - player.z);
      if (d < bd) { bd = d; best = i; }
    }
    moonTarget = best;
    tk.guide(best >= 0, { filter: (t) => t.data && t.data.i === moonTarget, color: 0xffe08a });
    return best;
  }
  function updateStones() {
    const ti = pickMoonTarget();
    if (ti < 0) { clearStone(); return; }
    const route = moon.ROUTES[ti];
    // where on the route am I? the highest stone I stand on
    let on = -1;
    const p = moon.platAt(player.x, player.z, player.y);
    for (let k = route.length - 1; k >= 1; k--) {
      const s = route[k];
      if (player.grounded && Math.abs(player.y - s.top) < 0.45 && (p >= 0 ? Math.abs(moon.PLATS[p].top - s.top) < 0.3 && Math.hypot(moon.PLATS[p].x - s.x, moon.PLATS[p].z - s.z) <= moon.PLATS[p].r + 0.3 : p === -2 && k === route.length - 1 && ti === 0)) { on = k; break; }
    }
    if (on < 0 && !player.grounded) return; // in the air: keep the marker where it is
    let next;
    if (on < 0) next = Math.hypot(route[0].x - player.x, route[0].z - player.z) < 3.5 ? 1 : 0;
    else next = on + 1;
    if (next >= route.length) { clearStone(); return; }
    if (next === nextStone && stoneH) return;
    nextStone = next;
    const s = route[next];
    if (stoneH && stoneH.set) stoneH.set(s.x, s.top + 0.05, s.z);
    else stoneH = FX("beacon", s.x, s.top + 0.05, s.z, 0x9fffb0) || null;
    stoneAt = s;
  }

  // ===================================================================================================================
  // objective, hints, music
  // ===================================================================================================================
  function mus(state, intensity) {
    if (musState !== state) { musState = state; M("play", state, { at: "bar", intensity }); }
    else if (intensity !== undefined) M("setIntensity", intensity, 1.2);
  }
  function refreshObjective(force) {
    const n = tk.turned, tot = tk.total;
    if (part === "earth") {
      const text = n === tot - 1 ? "Charge the LAST planet core!" : "Charge all 6 planet cores!";
      const keys = ctx.touch ? "Hold ZAP near a core · tap BURST" : "Hold F / mouse near a core · R: BURST";
      hints.objective("e" + n + (force ? "" : ""), text + " (" + n + " / " + tot + ")", keys);
    } else if (part === "moon") {
      const ti = moonTarget;
      const c = ti >= 0 ? moon.CORES[ti] : null;
      if (player.grounded) lastUp = !!(c && c.y > player.y + 0.8);
      const up = lastUp;
      const name = c ? c.name.toLowerCase().replace(/^the /, "the ") : "";
      const text = !c ? "Charge all 5 moon cores!" : up ? "Float-jump up to " + name + "!" : "Charge the core on " + name + "!";
      const keys = ctx.touch ? "Jump: float · hold ZAP" : "Space: float-jump · hold F: ZAP";
      hints.objective("m" + n + "-" + ti + (up ? "u" : ""), text + " (" + n + " / " + tot + ")", keys);
    }
  }
  function setHints() {
    const T = !!ctx.touch;
    if (part === "earth") hints.set(
      T ? "Follow the glowing marker to a core. Stand close and HOLD the red ZAP button until the ring is full!" : "Follow the glowing marker to a core. Stand close and HOLD F (or the mouse button) until the ring is full!",
      T ? "Red circle on the ground? A meteor! Walk out of it, or tap BURST to pop it." : "Red circle on the ground? A meteor! Walk out of it, or press R to BURST it.");
    else hints.set(
      T ? "Tap Jump: on the Moon you FLOAT for a long time. Follow the green marker from rock to rock." : "Press Space: on the Moon you FLOAT for a long time. Follow the green marker from rock to rock.",
      "Steer while you float. Land on the green marker, then jump to the next one. The core is at the top.");
  }
  function kit(which) {
    health.enable({ max: 5, hearts: true, regen: 0.25, regenDelay: 6, label: "Health" });
    ab.buttons({ fireLabel: "Zap", screamLabel: "Burst", jump: true });
    tk.enable(which === "moon" ? { zap: { range: 9 } } : {});
    tk.showMeter(true);
  }

  // ===================================================================================================================
  // the beats
  // ===================================================================================================================
  function start() {
    const g = G.gen;
    cinema.titleCard({ kicker: "MINIGAME 3", title: meta.title }, () => { if (g === G.gen) startIntro(); });
  }
  function setupEarth(turned) {
    hardStop();
    toEarth();
    earth.reset();
    setupCores("earth");
    for (let i = 0; i < turned; i++) quietTurn(i);
    clearMeteors();
    finaleDone = false;
    player.teleport(EARTH_START.x, EARTH_START.z, EARTH_START.yaw);
    safe.x = EARTH_START.x; safe.z = EARTH_START.z; safe.yaw = EARTH_START.yaw;
  }
  function startIntro() {
    setupEarth(0);
    step = "intro";
    tk.showMeter(true);
    ui.showHud(true);
    mus("flight", 0.35);
    const g = G.gen, c0 = earth.CORES[0];
    cinema.play([
      { fade: "clear", dur: 0.8 },
      { shot: { pos: [0, 34, -42], look: [0, 0, 4], fov: F(50), to: { pos: [30, 27, -26], look: [0, 0, 4] }, dur: 6, ease: "inOut" }, hold: false },
      { caption: "This is the whole wide Earth. And it is NOT a platypus. Yet.", who: "Wizard Wobble", dur: 3.2 },
      { caption: "Six biomes. And in each one, a PLANET CORE.", who: "Wizard Wobble", dur: 2.6 },
      { shot: { pos: [c0.x + 6, c0.y + 2.2, c0.z - 7.5], look: [c0.x, c0.y + 2.2, c0.z], fov: F(46), to: { pos: [c0.x + 3.8, c0.y + 3.2, c0.z - 6.4] }, dur: 4.4, ease: "inOut" }, hold: false },
      { call: () => { demoK = 0; } },
      { caption: "HOLD the ZAP on a core until its ring is full!", who: "Wizard Wobble", dur: 3.4 },
      { caption: "Charge all six... and the Earth becomes a PLATYPUS.", narr: true, dur: 2.6 },
    ], { skippable: true, onSkip: () => { demoK = -1; }, onDone: () => { if (g === G.gen) { demoK = -1; earth.cores.charge(0, 0); ring.hide(); startEarth(); } } });
  }
  function startEarth() {
    G.bump();
    step = tk.total - tk.turned === 1 ? "core6" : "earth";
    part = "earth";
    demoK = -1;
    kit("earth");
    checkpoint.set("e" + tk.turned, { x: player.x, z: player.z, yaw: player.yaw, label: "The plain", silent: true, restore: restoreEarth });
    tk.guide(true);
    meteorT = 4;
    smokeT = 0;
    setHints();
    refreshObjective();
    mus(step === "core6" ? "boss" : "flight", step === "core6" ? 0.85 : 0.45 + 0.1 * tk.turned);
    if (!hum) { hum = snd.hum(); hum.level(tk.turned / 6); }
    ui.showHud(true);
    player.enabled = true;
    cinema.fade("clear", 0.6);
  }
  function restoreEarth() {
    clearMeteors(); meteorT = 3.5;
    for (const t of coreT) if (!t.turned) { t.data.decayed = true; }
    return true;
  }
  // the last core can turn while a respawn is under way (a meteor / boulder in the 1.5 s before the finale)
  function unDie() {
    // (called after health.disable / checkpoint.clear have already wiped the "dying" flags, so always do it: harmless)
    if (platypus.revive) platypus.revive();
    platypus.group.visible = true; player.hidden = false; ctx.setTimeScale(1, 0);
  }
  function startEarthMorph() {
    if (step === "earthmorph" || step === "done" || step === "boot") return;
    G.bump();
    step = "earthmorph";
    player.enabled = false;
    tk.disable(); tk.guide(false);
    ui.setObjective(null); hints.clear(); ui.setPing(null); ui.setCharge(null); ring.hide();
    clearMeteors();
    health.disable(); checkpoint.clear();
    if (hum) { hum.stop(); hum = null; }
    M("stop", 2);
    musState = "";
    const g = G.gen, px = player.x, py = player.y, pz = player.z;
    unDie();
    cinema.play([
      { fade: "clear", dur: 0.3 },
      { call: () => { tk.platypie.cheer(6); A("tribeCheer", 0.7); if (platypus.cheer) platypus.cheer(); } },
      { shot: { pos: [px - 4.5, py + 2.6, pz - 5.5], look: [px, py + 1, pz], fov: F(55), to: { pos: [0, 78, -34], look: [0, 0, 0], fov: F(62) }, dur: 3.8, ease: "in" }, hold: false },
      { caption: "Listen... the whole Earth is humming.", who: "Wizard Wobble", dur: 2.6 },
      { wait: 1.0 },
      { fade: "white", dur: 0.6 },
      { call: () => toSpace("earth") },
      { shot: { pos: [6, 12, -30], look: [0, 0.5, 0], fov: F(44), to: { pos: [17, 11, -21] }, dur: 8.5, ease: "inOut" }, hold: false },
      { fade: "clear", dur: 0.9 },
      { call: () => { morph = { m: earthMorph, t: 0, dur: 5 }; S("groan"); A("transform", 5); } },
      { wait: 5.3 },
      { call: () => { earthMorph.blink(); v1.set(0, 10, 0); FX("confetti", v1, null, 120); S("sparkleUp"); A("tribeCheer", 0.6); } },
      { caption: "THE EARTH IS A PLATYPUS!", who: "Wizard Wobble", dur: 2.6 },
      { shot: { pos: [17, 11, -21], look: [17, 2.5, 14], fov: F(40), to: { pos: [22, 7, -8], look: [17, 2.5, 14] }, dur: 3.2, ease: "inOut" }, hold: false },
      { caption: "...but look. The Moon is still just a rock.", who: "Wizard Wobble", dur: 3 },
      { fade: "black", dur: 0.6 },
    ], { skippable: true, onSkip: () => { morph = null; earthMorph.set(1); }, onDone: () => { if (g === G.gen) startMoonIntro(); } });
  }
  function setupMoon(turned) {
    hardStop();
    toMoon();
    moon.reset();
    setupCores("moon");
    for (let i = 0; i < turned; i++) quietTurn(i);
    clearBoulders();
    lowGravity();
    finaleDone = false;
    let yaw0 = MOON_START.yaw, bd = 1e9;
    for (let i = turned; i < moon.ROUTES.length; i++) { const R0 = moon.ROUTES[i][0], d = Math.hypot(R0.x - MOON_START.x, R0.z - MOON_START.z); if (d < bd) { bd = d; yaw0 = Math.atan2(R0.x - MOON_START.x, R0.z - MOON_START.z); } }
    player.teleport(MOON_START.x, MOON_START.z, yaw0);
    safe.x = MOON_START.x; safe.z = MOON_START.z; safe.yaw = yaw0;
  }
  function lowGravity() { player.gravity = 5.5; player.jumpV = 6.5; player.maxSpeed = 4; cam.wantDist = 8.2; cam.pitch = 0.4; }
  function startMoonIntro() {
    setupMoon(0);
    step = "moonintro";
    ui.showHud(true);
    tk.showMeter(true);
    mus("flight", 0.4);
    const g = G.gen;
    cinema.play([
      { fade: "clear", dur: 0.8 },
      { shot: { pos: [0, 15, -46], look: [0, 3, 8], fov: F(50), to: { pos: [26, 17, -30], look: [6, 4, 16] }, dur: 6.5, ease: "inOut" }, hold: false },
      { caption: "THE MOON! Low gravity: you can jump SO high.", who: "Wizard Wobble", dur: 3.2 },
      { caption: "Five moon cores. Float up to them and charge them!", who: "Wizard Wobble", dur: 3.2 },
    ], { skippable: true, onDone: () => { if (g === G.gen) startMoon(); } });
  }
  function startMoon() {
    G.bump();
    part = "moon";
    step = tk.total - tk.turned === 1 ? "moon5" : "moon";
    lowGravity();
    kit("moon");
    checkpoint.set("m" + tk.turned, { x: player.x, z: player.z, yaw: player.yaw, label: "The Moon", silent: true, restore: restoreMoon });
    moonTarget = -1;
    pickMoonTarget();
    clearStone();
    setHints();
    refreshObjective();
    mus(step === "moon5" ? "boss" : "flight", step === "moon5" ? 0.85 : 0.5 + 0.08 * tk.turned);
    if (!hum) { hum = snd.hum(); hum.level(0.3 + tk.turned / 8); }
    if (!BOU.length) for (let i = 0; i < moon.LANES.length; i++) BOU.push({ state: "wait", t: 0, zone: -1, s: 0, len: 1, dx: 0, dz: 1, x0: 0, z0: 0, x1: 0, z1: 0, rot: 0, dustT: 0 });
    clearBoulders();
    ui.showHud(true);
    player.enabled = true;
    cinema.fade("clear", 0.6);
  }
  function restoreMoon(id) {
    clearBoulders();
    lowGravity();
    const C = checkpoint;
    void id; void C;
    for (const t of coreT) if (!t.turned) t.data.decayed = true;
    return true;
  }
  function startMoonMorph() {
    if (step === "moonmorph" || step === "done" || step === "boot") return;
    G.bump();
    step = "moonmorph";
    player.enabled = false;
    tk.disable(); tk.guide(false);
    ui.setObjective(null); hints.clear(); ui.setPing(null); ui.setCharge(null); ring.hide(); clearStone();
    clearBoulders();
    health.disable(); checkpoint.clear();
    if (hum) { hum.stop(); hum = null; }
    M("stop", 2);
    musState = "";
    const g = G.gen, px = player.x, py = player.y, pz = player.z;
    unDie();
    cinema.play([
      { fade: "clear", dur: 0.3 },
      { call: () => { tk.platypie.cheer(6); if (platypus.cheer) platypus.cheer(); A("tribeCheer", 0.6); } },
      { shot: { pos: [px - 4, py + 2.4, pz - 5], look: [px, py + 1, pz], fov: F(55), to: { pos: [px * 0.3, 60, pz * 0.3 - 40], look: [0, 0, 0], fov: F(62) }, dur: 3.4, ease: "in" }, hold: false },
      { caption: "The Moon is humming too...", who: "Wizard Wobble", dur: 2.4 },
      { wait: 0.9 },
      { fade: "white", dur: 0.6 },
      { call: () => toSpace("moon") },
      { shot: { pos: [24, 7, 0], look: [17, 2.5, 14], fov: F(42), to: { pos: [27, 8, 5], look: [17, 2.5, 14] }, dur: 6, ease: "inOut" }, hold: false },
      { fade: "clear", dur: 0.9 },
      { call: () => { morph = { m: moonMorph, t: 0, dur: 4 }; S("groan"); A("transform", 4); } },
      { wait: 4.3 },
      { call: () => { moonMorph.blink(); orbitOn = true; orbitA = Math.atan2(14, 17); v1.set(17, 4, 14); FX("confetti", v1, null, 90); S("sparkleUp"); } },
      { shot: { pos: [10, 22, -40], look: [0, 0, 0], fov: F(50), to: { pos: [26, 20, -30], look: [0, 0, 0] }, dur: 7, ease: "inOut" }, hold: false },
      { caption: "The Moon swims round its Earth-platypus. Forever.", who: "Wizard Wobble", dur: 3.2 },
      { caption: "THE EARTH AND THE MOON ARE PLATYPUSSES!", narr: true, dur: 2.8 },
    ], { skippable: true, onSkip: () => { morph = null; earthMorph.set(1); moonMorph.set(1); orbitOn = true; }, onDone: () => { if (g === G.gen) finishFinale(); } });
  }
  function finishFinale() {
    if (finaleDone) return;
    finaleDone = true;
    win();
  }

  // ===================================================================================================================
  // per frame
  // ===================================================================================================================
  function updateMorph(dt) {
    if (morph) {
      morph.t += dt;
      const k = clamp(morph.t / morph.dur, 0, 1);
      morph.m.set(k * k * (3 - 2 * k));
      if (k >= 1) morph = null;
    }
    if (earthMorph) earthMorph.update(dt);
    if (moonMorph) moonMorph.update(dt);
    if (part === "space") {
      earthMorph.mesh.rotation.y += dt * 0.02;
      if (orbitOn) {
        orbitA += dt * 0.35;
        const R = 22;
        moonMorph.mesh.position.set(Math.sin(orbitA) * R, 2.5 + Math.sin(orbitA * 2) * 1.6, Math.cos(orbitA) * R);
        moonMorph.mesh.rotation.set(0, orbitA + PI / 2, Math.sin(orbitA * 3) * 0.15);
      }
    } else if (part === "moon") earthMorph.mesh.rotation.y += dt * 0.03;
  }
  function updateDemo(dt) {
    if (demoK < 0) return;
    demoK = Math.min(1.25, demoK + dt / 2.6);
    const k = Math.min(1, demoK), c = earth.CORES[0];
    earth.cores.charge(0, k);
    ring.set(c.x, c.y, c.z, k, c.color, 1.05);
    if (demoK >= 1.25) demoK = 0;
  }
  function update(dt, time) {
    if (step === "boot") return;
    clock += dt;
    hints.tick(dt);
    ring.update(dt);
    tk.update(dt, time);
    updateCores(dt);
    updateDemo(dt);
    updateMorph(dt);
    const live = !cinema.playing && !checkpoint.respawning && player.enabled && (step === "earth" || step === "core6" || step === "moon" || step === "moon5");
    if (part === "earth") {
      updateMeteors(dt, live);
      smokeT -= dt;
      if (smokeT <= 0) { smokeT = 1.6; const L = earth.lavaPos; if (Math.hypot(L.x - player.x, L.z - player.z) < 45) { FX("smoke", L.x, L.y + 0.6, L.z, 2.2, 6); FX("embers", L.x, L.y + 0.3, L.z, 1.2, 4); } }
    }
    if (part === "moon" && BOU.length) updateBoulders(dt, live);
    if (live) {
      if (part === "moon") { trackSafe(dt); updateStones(); }
      if (tk.turned < tk.total) refreshObjective();
      if (step === "earth" && tk.total - tk.turned === 1) step = "core6";
      if (step === "moon" && tk.total - tk.turned === 1) step = "moon5";
    }
    if (audio && audio.setEar) audio.setEar(player.x, player.z, cam.yaw);
  }
  function onAction(name) { void name; return false; }

  // ===================================================================================================================
  // level interface
  // ===================================================================================================================
  function enter() {
    hardStop();
    toEarth();
    earth.reset();
    setupCores("earth");
    player.teleport(EARTH_START.x, EARTH_START.z, EARTH_START.yaw);
    try { ctx.renderer.compile(ctx.scene, ctx.camera); } catch (e) { /* compiled on first sight instead */ }
    step = "intro";
    clock = 0; toldHalf = false; toldMeteor = false; bursts = 0; popped = 0; musState = "";
  }
  function exit() {
    hardStop();
    step = "boot";
    try { tk.reset(); } catch (e) { /* fine */ }
    try { earth.reset(); moon.reset(); } catch (e) { /* fine */ }
    for (const o of [tk.group, ring.mesh, meteors.mesh, earthMorph.mesh, moonMorph.mesh]) if (o.parent) o.parent.remove(o);
    earthMorph.set(0); moonMorph.set(0);
    A("stopAll");
    if (ctx.world === earth || ctx.world === moon || ctx.world === space) ctx.setWorld(null);
    FX("setGround", null, null);
    hints.clear();
    musState = ""; part = "";
  }
  function win() {
    if (step === "done" || step === "boot") return;
    hardStop();
    step = "done";
    M("stop", 2.5);
    cinema.endCard("THE EARTH AND THE MOON ARE PLATYPUSSES.", { hold: 3, sub: "MINIGAME 3 COMPLETE" }, () => ctx.complete());
  }
  function skipTo(name) {
    if (step === "boot" || STEPS.indexOf(name) < 0) return false;
    switch (name) {
      case "intro": startIntro(); break;
      case "earth": setupEarth(0); startEarth(); break;
      case "core6": {
        setupEarth(5);
        const C = earth.CORES[5], r = Math.hypot(C.x, C.z), k = (r - 7) / r;
        player.teleport(C.x * k, C.z * k, Math.atan2(C.x, C.z));
        startEarth();
        break;
      }
      case "earthmorph": setupEarth(6); step = "core6"; startEarthMorph(); break;
      case "moonintro": startMoonIntro(); break;
      case "moon": setupMoon(0); startMoon(); break;
      case "moon5": {
        setupMoon(4);
        const R0 = moon.ROUTES[4][0];
        player.teleport(R0.x + 2.5, R0.z, -PI / 2);
        safe.x = player.x; safe.z = player.z; safe.yaw = player.yaw;
        startMoon();
        break;
      }
      case "moonmorph": setupMoon(5); step = "moon5"; startMoonMorph(); break;
      default: win();
    }
    return true;
  }
  return {
    build, enter, start, update, exit, onAction, skipTo, win, STEPS,
    state() {
      const cores = coreT.map((t) => ({ i: t.data.i, x: Math.round(t.x * 10) / 10, y: Math.round(t.y * 10) / 10, z: Math.round(t.z * 10) / 10, charge: Math.round(chargeOf(t) * 100) / 100, alive: t.alive, targetable: t.targetable !== false }));
      const met = [];
      for (const m of MET) if (m.on && m.land < 0) met.push({ x: Math.round(m.x * 10) / 10, z: Math.round(m.z * 10) / 10, t: Math.round((m.dur - m.t) * 100) / 100 });
      const bou = [];
      for (const b of BOU) if (b.state !== "wait") bou.push({ state: b.state, x0: b.x0, z0: b.z0, x1: b.x1, z1: b.z1, s: Math.round(b.s * 10) / 10 });
      const ks = tk ? tk.state() : null;
      return {
        step, part, turned: ks ? ks.turned : 0, total: ks ? ks.total : 0, burstReady: ks ? ks.burstReady : false, cores, meteors: met, boulders: bou,
        hp: health.on ? Math.round(health.hp * 10) / 10 : 0, tries: checkpoint.tries || 0, deaths: checkpoint.deaths || 0, cp: checkpoint.id,
        safe: { x: Math.round(safe.x * 10) / 10, z: Math.round(safe.z * 10) / 10 }, target: moonTarget, stone: stoneAt ? { x: stoneAt.x, z: stoneAt.z, top: stoneAt.top, k: nextStone } : null,
        plat: part === "moon" && moon ? moon.platAt(player.x, player.z, player.y) : null,
        gravity: player.gravity, morph: { earth: earthMorph ? earthMorph.k : 0, moon: moonMorph ? moonMorph.k : 0 }, biomes: earth ? earth.turnState.map((v) => (v > 0 ? 1 : 0)) : [],
        objective: hints.key || "", bursts, popped, world: ctx.world ? ctx.world.name : "", meteorEvery: meteorEvery(),
      };
    },
  };
}
