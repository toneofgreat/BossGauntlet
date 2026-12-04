// mg5.js - MINIGAME 5 "THE UNIVERSE" (MINIGAMES.md Part B M5, STORY5.md): turn the universe into a platypus. The finale of
// the transform series. The platypus surfs a glowing cosmic cushion along a RAIL through space (a closed loop, ~45 s a
// lap): steer inside a 7 x 4 m window, ZAP (F / left mouse / Zap button: auto-aims at the light nearest the middle of the
// screen) and BURST (R / Burst button, ONE tap: everything within 10 m). Boost rings (+40 % speed for 3 s), asteroid
// pillows (bonk: -20 % speed for 1 s, never damage). No hearts: this finale cannot be lost. Board: time.
//
// Flow (STEPS): intro (Wizard Wobble + one star zapped to SHOW the goal) -> stars (40 along the loop, quota 30: each turns
// into a tiny star-platypus that flies to you and circles you) -> galaxies (24, 3 zaps each, quota 18: each swirls into a
// platypus-shaped galaxy) -> giants (12 cosmic giants: black holes that PULL you (steer away), nebula whales, quasars; 6 zaps,
// a BURST counts 3; quota 12 = all) -> universe (the camera pulls back forever; every star in the sky gathers into one
// gigantic platypus constellation that winks) -> done ("THE UNIVERSE IS A PLATYPUS."). The lap repeats until the stage's
// quota is met; the clock is the board, so fewer laps = faster.
// Uses the TRANSFORM kit (kit-transform.js): targets / hp / TURN / the platypie crowd / the points morph. The kit's ZAP and
// BURST callbacks are replaced by 3D ones here (the kit's are flat: on foot, on the ground), the kit itself is unchanged.
// House style: STEPS + skipTo, hardStop() at the top of every beat starter, gen guards (createGen) on every timer.
import { createTransformKit } from "./kit-transform.js";
import { createHints, createGen } from "./mgkit.js";
import { createMg5Space } from "./mg5-space.js";
import { createMg5Sound } from "./mg5-sound.js";
import { platypusSurface, platypusBodyRing } from "../platypus.js";

export const meta = { n: 5, title: "THE UNIVERSE", kicker: "MINIGAME 5", board: "time" };

const STEPS = ["intro", "stars", "galaxies", "giants", "blackhole", "universe", "done"];
const STAGES = ["stars", "galaxies", "giants"];
const QUOTA = [30, 18, 12];
const LABEL = ["stars", "galaxies", "giants"];
const OBJ = ["Zap the stars!", "Zap the galaxies!", "Turn the cosmic giants!"];
const RANGE = [44, 78, 96];
const LAP_SECS = 45, BOOST = 1.4, BONK = 0.8;
const WIN_X = 3.5, WIN_Y = 2.0;
const CONE = 0.25, BURST_R = 10, HALO_MAX = 12;
const START_BACK = 70;                     // the board starts this many metres before s = 0
const FIN_END = 9.5;                       // the finale's morph clock (s) at which everything is a platypus
const PI = Math.PI, TAU = PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const ease = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const wrapA = (a) => { a = (a + PI) % TAU; if (a < 0) a += TAU; return a - PI; };
const GIANT = {
  hole: { name: "THE BLACK HOLE", hp: 6, r: 5.2, size: 6, tint: 0x7a5ab8, paint: 0xffb04a },
  whale: { name: "THE NEBULA WHALE", hp: 6, r: 5.2, size: 6.5, tint: 0x5aa8e8, paint: 0xffd2e6 },
  quasar: { name: "THE QUASAR", hp: 6, r: 4.6, size: 5.5, tint: 0xe8f6ff, paint: 0x7fd8ff },
};
const STAR_TINT = 0xffe7a0, STAR_PAINT = 0x8fe8ff;

export function createLevel(ctx) {
  const { THREE, player, platypus, ui, cinema } = ctx;
  const audio = ctx.audio, music = ctx.music, ab = ctx.abilities;
  function A(name, a, b, c, d) { const f = audio && audio[name]; if (typeof f !== "function") return undefined; try { return f.call(audio, a, b, c, d); } catch (e) { return undefined; } }
  function FX(name, a, b, c, d, e, g) { const f = ctx.fx && ctx.fx[name]; if (typeof f !== "function") return undefined; try { return f.call(ctx.fx, a, b, c, d, e, g); } catch (err) { return undefined; } }
  function M(name, a, b) { const f = music && music[name]; if (typeof f !== "function") return undefined; try { return f.call(music, a, b); } catch (e) { return undefined; } }
  function S(name, a, b) { const f = snd && snd[name]; if (typeof f !== "function") return undefined; try { return f.call(snd, a, b); } catch (e) { return undefined; } }

  let space = null, rail = null, snd = null, tk = null, morph = null;
  const hints = createHints(ui, ctx), G = createGen(ctx);
  let step = "boot", stage = -1, totalTurned = 0, stageStartS = 0, lastLap = 0, musState = "";
  // the board on the rail
  let sAbs = 0, prevS = 0, ox = 0, oy = 0, vx = 0, vy = 0, speed = 0, boostT = 0, bonkT = 0, clock = 0, bob = 0;
  let shakeA = 0, shakeT = 0, fovNow = 0, firedT = 9, trailT = 0, holeWarned = false, bossOn = null, bossT = 0;
  let introT = 0, finT = 0, demo = null, lock = null, next = null;
  const F = { x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 1, rx: -1, ry: 0, rz: 0, ux: 0, uy: 1, uz: 0 };
  const FC = { x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 1, rx: -1, ry: 0, rz: 0, ux: 0, uy: 1, uz: 0 };
  const FT = { x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 1, rx: -1, ry: 0, rz: 0, ux: 0, uy: 1, uz: 0 };
  const bp = new THREE.Vector3(), bT = new THREE.Vector3(), bU = new THREE.Vector3(), bL = new THREE.Vector3();
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), camWant = new THREE.Vector3(), lookWant = new THREE.Vector3();
  const finFrom = new THREE.Vector3(), finLook = new THREE.Vector3();
  const mB = new THREE.Matrix4(), qB = new THREE.Quaternion(), qT = new THREE.Quaternion(), qS = new THREE.Quaternion();
  const AX = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
  const pt = { x: 0, y: 0, z: 0 }, prj = { x: 0, y: 0, visible: false };
  const MORPH_C = new THREE.Vector3(0, 28, 0);
  // the finale camera: where it ends up relative to the constellation (world axes) and the body curl (tests tune these)
  // side-on and a little above, so the constellation reads as a PLATYPUS (bill left, tail right, feet, eye) and not a blob
  const FINCAM = { x: 205, y: 120, z: -55, curl: 0, rotY: 0.5 };

  // =====================================================================================================
  // the layout (rail-local, deterministic): stars, galaxies, giants, boost rings, asteroid pillows
  // =====================================================================================================
  let STAR = null, GAL = null, GNT = null, RING = null, ROCK = null;
  function layout() {
    const r = space.rng(55), L = rail.L;
    STAR = [];
    for (let c = 0; c < 10; c++) {
      const base = ((c + 0.5) / 10) * L + 18, side = c % 2 ? 1 : -1;
      for (let j = 0; j < 4; j++) {
        const s = base + j * 7.5 + r() * 2;
        const ox0 = side * (j % 2 ? -1 : 1) * (0.4 + r() * 4.6), oy0 = -1.2 + r() * 3.4;
        STAR.push({ s, ox: ox0, oy: oy0, x: 0, y: 0, z: 0, t: null, app: 1, out: 1, ph: r() * TAU });
      }
    }
    GAL = [];
    for (let i = 0; i < 24; i++) {
      const s = ((i + 0.5) / 24) * L + r() * 6, side = i % 2 ? 1 : -1;
      GAL.push({ s, ox: side * (10 + r() * 4), oy: -1 + r() * 7, rad: 4.4 + r() * 2.2, x: 0, y: 0, z: 0, q: new THREE.Quaternion(), spin: r() * TAU, dir: r() < 0.5 ? 1 : -1, t: null, app: 1, out: 1, morph: 0, hex: [0xffffff, 0xd8e4ff, 0xffe0f0][i % 3] });
    }
    GNT = [];
    const KINDS = ["hole", "whale", "quasar"], cnt = { hole: 0, whale: 0, quasar: 0 };
    for (let i = 0; i < 12; i++) {
      const kind = KINDS[i % 3], s0 = ((i + 0.5) / 12) * L + 10;
      // whales and quasars swim on the INSIDE of the bend (on the outside the camera turns away from them)
      rail.frameAt(s0 - 25, FT); const tx = FT.tx, ty = FT.ty, tz = FT.tz; rail.frameAt(s0 + 5, FT);
      const bend = (FT.tx - tx) * FT.rx + (FT.ty - ty) * FT.ry + (FT.tz - tz) * FT.rz;
      const side = kind === "hole" ? ((i >> 1) % 2 ? 1 : -1) : bend >= 0 ? -1 : 1;
      const g = { kind, k: cnt[kind]++, s: s0, ox: 0, oy: 0, x: 0, y: 0, z: 0, q: new THREE.Quaternion(), q0: new THREE.Quaternion(), t: null, app: 1, out: 1, ph: r() * TAU, warned: false, bonked: false };
      if (kind === "hole") { g.ox = side * (9.2 + r() * 0.8); g.oy = -0.5 + r() * 1.2; }
      else if (kind === "whale") { g.ox = side * (11 + r() * 1.5); g.oy = 2 + r() * 2; }
      else { g.ox = side * (11.5 + r() * 1.5); g.oy = 2.5 + r() * 2.5; }
      GNT.push(g);
    }
    RING = [];
    for (const u of [0.1, 0.27, 0.43, 0.6, 0.76, 0.92]) RING.push({ s: u * L, ox: (r() - 0.5) * 5, oy: (r() - 0.5) * 2.4, x: 0, y: 0, z: 0, q: new THREE.Quaternion(), flash: 0 });
    ROCK = [];
    for (let i = 0; i < 10; i++) {
      let s = ((i + 0.5) / 10) * L + 33;
      for (const g of RING) if (Math.abs(s - g.s) < 16) s += 24;
      ROCK.push({ s, ox: (r() - 0.5) * 5.6, oy: (r() - 0.5) * 3, x: 0, y: 0, z: 0, ph: r() * TAU, cool: 0, wob: 0, sc: 1.0 + r() * 0.35, hex: [0xf3c6e8, 0xd9c8ff, 0xffd8c0][i % 3] });
    }
    // world positions and orientations
    for (const a of STAR) placeAt(a);
    for (const a of GAL) {
      placeAt(a);
      rail.frameAt(a.s, FT);
      // the disc faces the rail, tipped up a little so you look into the spiral
      v1.set(FT.x - a.x + FT.ux * 6, FT.y - a.y + FT.uy * 6, FT.z - a.z + FT.uz * 6).normalize();
      v1.addScaledVector(v2.set(FT.tx, FT.ty, FT.tz), -0.35).normalize();
      a.q.setFromUnitVectors(AX.z, v1);
    }
    for (const g of GNT) {
      placeAt(g);
      rail.frameAt(g.s, FT);
      if (g.kind === "hole") { v1.set(FT.ux, FT.uy, FT.uz).multiplyScalar(1).addScaledVector(v2.set(FT.x - g.x, FT.y - g.y, FT.z - g.z).normalize(), 0.75).normalize(); g.q0.setFromUnitVectors(AX.y, v1); }
      else if (g.kind === "quasar") { v1.set(FT.ux * 0.55 + FT.tx * 0.7 + FT.rx * 0.3, FT.uy * 0.55 + FT.ty * 0.7 + FT.ry * 0.3, FT.uz * 0.55 + FT.tz * 0.7 + FT.rz * 0.3).normalize(); g.q0.setFromUnitVectors(AX.y, v1); }
      g.q.copy(g.q0);
    }
    for (const g of RING) {
      placeAt(g);
      rail.frameAt(g.s, FT);
      mB.makeBasis(v1.set(-FT.rx, -FT.ry, -FT.rz), v2.set(FT.ux, FT.uy, FT.uz), v3.set(FT.tx, FT.ty, FT.tz));
      g.q.setFromRotationMatrix(mB);
    }
    for (const a of ROCK) placeAt(a);
  }
  function placeAt(a) { rail.point(a.s, a.ox, a.oy, pt); a.x = pt.x; a.y = pt.y; a.z = pt.z; }
  // metres from the board to s along the loop: (-L/2, L/2]
  function aheadOf(s) { const L = rail.L; let d = (((s - sAbs) % L) + L) % L; if (d > L / 2) d -= L; return d; }

  // =====================================================================================================
  // build / the stage spawner
  // =====================================================================================================
  function build() {
    space = ctx.shared("mg5space", () => createMg5Space(ctx));
    rail = space.rail;
    snd = ctx.shared("mg5sound", () => createMg5Sound(ctx));
    tk = createTransformKit(ctx, { crowdMax: 48, crowdShadow: false, total: QUOTA[0], label: "stars", army: null, spectacle: 1.3,
      zap: { rate: 4, range: 60, assist: 0.25, color: 0x8ff7ff, label: "Zap" }, burst: { radius: BURST_R, cooldown: 7, power: 3, label: "BURST" } });
    tk.setWorld(space.world);
    tk.onTurn = onTurned;
    tk.onAllTurned = onStageDone;
    morph = tk.createMorph({ kind: "points", radius: 95, count: 40000, size: 55, colorA: 0x8fb6d6, colorB: 0xd99cc4, curl: FINCAM.curl });
    decorateMorph(morph, 95, FINCAM.curl);
    morph.mesh.position.copy(MORPH_C);
    morph.mesh.rotation.y = FINCAM.rotY;
    morph.mesh.visible = false;
    space.group.add(morph.mesh);
    layout();
    if (ctx.debug) ctx.debug.mg5 = { space, tk, snd, morph, get stage() { return stage; }, get board() { return { s: rail.wrap(sAbs), sAbs, ox, oy, speed }; }, STAR, GAL, GNT, RING, ROCK, FINCAM, setup: (n) => skipTo(n), pick: () => pickTarget(coneNow()), cone: () => coneNow() };
  }

  // the kit draws the body + bill; here a share of its points become four webbed feet (the bill colour) and two big
  // glowing eyes, the left one winking (aR < 0 = blinks with morph.blink()). Only the gathered shape changes.
  function decorateMorph(m, R, curl) {
    const g = m.mesh.geometry, aB = g.attributes.aB, aCB = g.attributes.aCB, aR = g.attributes.aR;
    if (!aB || !aCB || !aR || curl > 1e-3) return;
    const N = aB.count, scale = (R * 2.5) / 1.06, rnd = space.rng(4242);
    const RG = [0, 0, 0, 0, 0], SF = [0, 0, 0, 0, 0];
    const FOOT = 0x8fc8ff, EYE = 0xffffff;
    const c = new THREE.Color();
    let i = N - 1;
    const put = (x, y, z, hex, r) => {
      if (i < 0) return;
      aB.setXYZ(i, x * scale, (y - 0.12) * scale, (z - 0.03) * scale);
      c.set(hex); aCB.setXYZ(i, c.r, c.g, c.b); aR.setX(i, r);
      i--;
    };
    // feet: a short leg out of the flank, then a flat webbed paddle splayed outwards
    for (const fz of [0.2, -0.19]) {
      platypusBodyRing(fz, RG);
      const w = RG[1], cy = RG[2], hb = RG[4] || RG[3];
      // only the legs on the side the camera sees: additive points on the far side would shine through the body
      for (const side of [1]) {
        for (let k = 0; k < 900; k++) {
          const t = rnd();
          const lx = side * lerp(w * 0.8, w + 0.05, t), ly = lerp(cy - hb * 0.4, cy - hb - 0.03, t);
          put(lx + (rnd() - 0.5) * 0.03, ly + (rnd() - 0.5) * 0.02, fz + (rnd() - 0.5) * 0.03, FOOT, 0.2 + rnd() * 0.8);
        }
        for (let k = 0; k < 1500; k++) {
          // the paddle: a half disc in x/z with 5 toes (denser rays)
          const a = (rnd() - 0.5) * PI * 0.9, rr = Math.sqrt(rnd()) * 0.075 * (0.75 + 0.25 * Math.abs(Math.cos(a * 5)));
          put(side * (w + 0.05 + Math.cos(a) * rr), cy - hb - 0.035 + (rnd() - 0.5) * 0.01, fz + 0.015 + Math.sin(a) * rr, FOOT, 0.2 + rnd() * 0.8);
        }
      }
    }
    // the eye: a bright ball on the side the camera sees (it winks); the far eye would shine through the head
    for (const side of [1]) {
      platypusSurface(0.3, PI / 2 - side * 0.72, 0.012, SF);
      for (let k = 0; k < 650; k++) {
        const u = rnd() * 2 - 1, a = rnd() * TAU, r = 0.024 * Math.cbrt(rnd()), q = Math.sqrt(1 - u * u);
        put(SF[0] + Math.cos(a) * q * r, SF[1] + u * r, 0.3 + Math.sin(a) * q * r, EYE, -1);
      }
    }
    aB.needsUpdate = aCB.needsUpdate = aR.needsUpdate = true;
  }

  function spawnStage(si, live) {
    // the halo (star-platypie circling the board) survives the kit reset
    const halo = haloList.map((p) => ({ x: p.x, y: p.y, z: p.z, yaw: p.yaw }));
    tk.reset();
    tk.platypie.mode("cheer");
    haloList.length = 0; flyers.length = 0;
    for (const h of halo) addHalo(h.x, h.y, h.z, h.yaw);
    const r = space.rng(900 + si);
    if (si === 0) {
      for (let i = 0; i < STAR.length; i++) {
        const a = STAR[i];
        a.t = tk.addTarget({ x: a.x, y: a.y, z: a.z, r: 1.1, hp: 1, kind: "star", size: 0.45, tint: STAR_TINT, paint: STAR_PAINT, aimY: 0, follow: false, data: { slot: a, kind: "star", si: 0 }, onHit });
        a.app = live ? -r() * 0.6 : 1; a.out = 0;
      }
    } else if (si === 1) {
      for (const a of STAR) if (a.out < 1 && !(a.t && a.t.turned)) a.t = null;     // the leftover stars twinkle away
      for (let i = 0; i < GAL.length; i++) {
        const a = GAL[i];
        a.t = tk.addTarget({ x: a.x, y: a.y, z: a.z, r: a.rad * 0.85, hp: 3, kind: "galaxy", size: 4, aimY: 0, follow: false, data: { slot: a, kind: "galaxy", si: 1 }, onHit });
        a.app = live ? -r() * 0.8 : 1; a.out = 0; a.morph = 0;
      }
    } else {
      for (const a of GAL) if (a.t && !a.t.turned) a.t = null;
      for (let i = 0; i < GNT.length; i++) {
        const g = GNT[i], D = GIANT[g.kind];
        g.t = tk.addTarget({ x: g.x, y: g.y, z: g.z, r: D.r, hp: D.hp, kind: g.kind, size: D.size, tint: D.tint, paint: D.paint, aimY: 0, follow: false, data: { slot: g, kind: g.kind, si: 2 }, onHit });
        g.app = live ? -r() * 0.8 : 1; g.out = 0; g.warned = false; g.bonked = false;
      }
    }
    tk.opts.label = LABEL[si];
    tk.total = QUOTA[si];
    stage = si;
    stageStartS = sAbs; lastLap = 1;
  }

  // =====================================================================================================
  // the halo: turned stars fly to the board and circle it (<= 12); the rest zoom off to tell the universe
  // =====================================================================================================
  const haloList = [], flyers = [];
  function addHalo(x, y, z, yaw) {
    const p = tk.platypie.add(x, z, { y, size: 0.42, tint: STAR_TINT, paint: STAR_PAINT, follow: false, yaw: yaw || 0 });
    if (p) { p.mg5Fly = false; haloList.push(p); }
    return p;
  }
  function haloPos(k, n, out) {
    const a = clock * 1.25 + (k * TAU) / Math.max(6, n), rad = 1.6;
    const c = Math.cos(a), s = Math.sin(a), h = 0.7 + 0.18 * Math.sin(clock * 2.4 + k);
    out.x = bp.x - bL.x * c * rad + bT.x * s * rad + bU.x * h;
    out.y = bp.y - bL.y * c * rad + bT.y * s * rad + bU.y * h;
    out.z = bp.z - bL.z * c * rad + bT.z * s * rad + bU.z * h;
    // facing along the circle
    const dx = bL.x * s + bT.x * c, dz = bL.z * s + bT.z * c;
    out.yaw = Math.atan2(dx, dz);
    return out;
  }
  const hp0 = { x: 0, y: 0, z: 0, yaw: 0 };
  function updateHalo(dt) {
    const n = haloList.length;
    for (let k = 0; k < n; k++) {
      const p = haloList[k];
      if (p.mg5Fly) continue;
      haloPos(k, n, hp0);
      p.x = hp0.x; p.y = hp0.y; p.z = hp0.z; p.yaw = hp0.yaw;
    }
    for (let i = flyers.length - 1; i >= 0; i--) {
      const f = flyers[i], p = f.p;
      f.t += dt;
      if (f.mode === 0) {
        if (f.t > 0.55) {
          f.t = 0; f.x0 = p.x; f.y0 = p.y; f.z0 = p.z;
          if (haloList.length < HALO_MAX) { f.mode = 1; p.mg5Fly = true; f.k = haloList.length; haloList.push(p); }
          else f.mode = 2;
        }
      } else if (f.mode === 1) {
        const k = ease(f.t / 0.9);
        haloPos(f.k, haloList.length, hp0);
        p.x = lerp(f.x0, hp0.x, k); p.y = lerp(f.y0, hp0.y, k) + Math.sin(k * PI) * 1.5; p.z = lerp(f.z0, hp0.z, k);
        p.yaw = Math.atan2(hp0.x - f.x0, hp0.z - f.z0);
        if (f.t >= 0.9) { p.mg5Fly = false; flyers.splice(i, 1); }
      } else {
        // zoom off ahead and up, shrinking into a sparkle
        p.x += (bT.x * speed * 1.7 + bU.x * 3) * dt; p.y += (bT.y * speed * 1.7 + bU.y * 3) * dt; p.z += (bT.z * speed * 1.7 + bU.z * 3) * dt;
        p.yaw = Math.atan2(bT.x, bT.z);
        p.size = Math.max(0.0001, 0.45 * (1 - f.t / 1.2));
        if (f.t >= 1.2) { v1.set(p.x, p.y, p.z); FX("sparkle", v1, 0xffe7a0, 5); p.size = 0.0001; flyers.splice(i, 1); }
      }
    }
  }

  // =====================================================================================================
  // ZAP (3D: the light nearest the middle of the screen) and BURST (everything within 10 m)
  // =====================================================================================================
  const camF = new THREE.Vector3(), camP = new THREE.Vector3();
  function pickTarget(cone) {
    const e = ctx.camera.matrixWorld.elements;
    camF.set(-e[8], -e[9], -e[10]).normalize(); camP.set(e[12], e[13], e[14]);
    let best = null, bestA = 1e9;
    const T = tk.targets;
    for (let i = 0; i < T.length; i++) {
      const t = T[i];
      if (!t.alive || t.targetable === false || !t.data || t.data.slot.app < 0.6) continue;
      const dx = t.x - camP.x, dy = t.y - camP.y, dz = t.z - camP.z, d = Math.hypot(dx, dy, dz);
      if (d > RANGE[t.data.si] || d < 1) continue;
      const c = (dx * camF.x + dy * camF.y + dz * camF.z) / d;
      if (c <= 0.2) continue;
      const a = Math.acos(Math.min(1, c)) - Math.atan(t.r / d) - (t.data.si === 2 ? 0.3 : 0);   // the giants are big: a wider cone (like the engine's keyboard cone)
      if (a < bestA) { bestA = a; best = t; }
    }
    return bestA <= cone ? best : null;
  }
  // LAP ASSIST: a child who never steers (or a mouse-only player) still finishes: from the 2nd lap of a stage the auto-aim
  // cone widens (+0.15 rad a lap, up to +0.45), so the galaxies / giants far out on the outside of a bend come into reach
  function coneNow() { return CONE + Math.min(0.45, 0.15 * Math.max(0, lastLap - 1)); }
  const BEAM = [0x8ff7ff, 0xb6a4ff, 0xff9ee8, 0xfff29a, 0x9effc2];
  let hue = 0;
  const from = new THREE.Vector3(), to = new THREE.Vector3();
  function onFire() {
    if (step !== "stars" && step !== "galaxies" && step !== "giants") return;
    if (platypus.fire) platypus.fire();
    A("zapFire");
    hue = (hue + 1) % BEAM.length;
    const colr = BEAM[hue];
    if (platypus.billTip) platypus.billTip.getWorldPosition(from); else from.set(bp.x, bp.y + 0.4, bp.z);
    const t = pickTarget(coneNow());
    firedT = 0;
    if (t) {
      to.set(t.x, t.y, t.z);
      FX("tracer", from, to, 260, colr);
      FX("sparkle", to, colr, 6);
      A("zapHit");
      const yaw = Math.atan2(t.x - bp.x, t.z - bp.z);
      if (platypus.setAim) platypus.setAim(clamp(wrapA(yaw - player.yaw), -1.2, 1.2));
      tk.zap(t, 1, "zap");
      hints.progressed();
    } else {
      to.set(from.x + bT.x * 30, from.y + bT.y * 30, from.z + bT.z * 30);
      FX("tracer", from, to, 260, colr);
      if (platypus.setAim) platypus.setAim(0);
    }
  }
  function onBurst() {
    if (step !== "stars" && step !== "galaxies" && step !== "giants") return;
    const dur = (platypus.scream ? platypus.scream(1, true) : 0) || 0.8;
    void dur;
    const g = G.gen;
    G.after((platypus.screamTime || 0.12), () => {
      if (g !== G.gen) return;
      A("scream", 1, true);
      FX("screamWave", bp.x, bp.y + 0.3, bp.z, 1);
      FX("shockRing", bp.x, bp.z, 18, BURST_R, 0xff9ef0, bp.y + 0.1);
      v1.set(bp.x, bp.y + 0.5, bp.z); FX("sparkle", v1, 0xff9ef0, 14);
      shake(0.12, 0.45);
      let hits = 0;
      const T = tk.targets;
      for (let i = T.length - 1; i >= 0; i--) {
        const t = T[i];
        if (!t || !t.alive || t.targetable === false || !t.data || t.data.slot.app < 0.6) continue;
        const d = Math.hypot(t.x - bp.x, t.y - bp.y, t.z - bp.z) - t.r;
        if (d > BURST_R) continue;
        hits++;
        tk.zap(t, 3, "burst");
      }
      hints.progressed();
      if (hits >= 3) ui.call("BURST x" + hits + "!", "", "good");
      else if (hits === 0) ui.hint(ctx.touch ? "BURST hits everything close to you. Wait until you are right next to the lights!" : "BURST (R) hits everything close to you. Use it when you fly right past the lights!", 2.6);
    });
  }
  function onHit(t, left, how) {
    void how;
    const a = t.data.slot;
    if (t.data.si === 2 && left > 0) {
      const D = GIANT[t.kind];
      if (bossOn !== t) { bossOn = t; ui.boss.show(D.name, 1); }
      ui.boss.set(left / t.maxHp);
      bossT = 2.5;
    }
    void a;
  }
  function onTurned(t) {
    totalTurned++;
    ui.setArmy(totalTurned, "Platypie");
    const a = t.data.slot, pan = clamp(Math.sin(bearingOf(t.x, t.y, t.z)), -1, 1);
    hints.progressed();
    if (t.data.si === 0) {
      S("chime", tk.turned, pan);
      if (t.pie) flyers.push({ p: t.pie, mode: 0, t: 0, x0: 0, y0: 0, z0: 0, k: 0 });
    } else if (t.data.si === 1) {
      S("galaxy", pan); S("chime", tk.turned + 3, pan);
      if (t.pie) t.pie.size = 0.0001;
      a.morph = 0.0001;
      to.set(t.x, t.y, t.z); FX("sparkle", to, 0xffd0f0, 18);
    } else {
      S("giant", pan);
      shake(0.25, 0.6);
      ui.call({ hole: "PLATY-HOLE!", whale: "PLATY-WHALE!", quasar: "PLATY-QUASAR!" }[t.kind], "A cosmic giant is a platypus now", "perfect");
      if (bossOn === t) { ui.boss.hide(); bossOn = null; }
      to.set(t.x, t.y, t.z); FX("sparkle", to, 0xffffff, 24); FX("hitBurst", to, 0xffd0f0);
    }
    refreshObjective();
  }
  function bearingOf(x, y, z) {
    const e = ctx.camera.matrixWorld.elements;
    const dx = x - e[12], dy = y - e[13], dz = z - e[14];
    const fwd = -(dx * e[8] + dy * e[9] + dz * e[10]), right = dx * e[0] + dy * e[1] + dz * e[2];
    return Math.atan2(right, fwd);
  }

  // =====================================================================================================
  // beats
  // =====================================================================================================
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
    ui.setAction(null);
    ui.boss.hide(); bossOn = null; ui.setPing(null); ui.setTricks(null); ui.setWave(null);
    ctx.setSpeaker(null);
    if (tk) { tk.guide(false); tk.disable(); }
    ab.cancel();
    ab.potion.disable(); ab.scream.disable(); ab.shoot.disable();
    ab.scream.onStart = ab.scream.onCharge = ab.scream.onRelease = ab.scream.onFizzle = ab.scream.onCancel = null;
    ab.shoot.onFire = null; ab.shoot.onEmpty = null;
    ab.targets = null;
    ab.buttons({});
    if (ctx.health) { ctx.health.disable(); ctx.health.onHurt = null; ctx.health.onDeath = null; }
    if (ctx.checkpoint) ctx.checkpoint.clear();
    platypus.reset();
    platypus.group.visible = true;
    if (platypus.setAim) platypus.setAim(null);
    player.scripted = true; player.hidden = false; player.enabled = false; player.carrying = false;
    player.lock = 0; player.face = null; player.canJump = false; player.speed = 0; player.moving = true; player.grounded = true;
    if (space) space.setDim(1);
    if (morph) { morph.mesh.visible = false; morph.set(0); morph.mesh.scale.setScalar(1); }
  }
  // a fresh run state at the start of stage si (the stages before it already done)
  function resetRun(si) {
    sAbs = rail.L * 4 - START_BACK; prevS = sAbs;
    ox = oy = vx = vy = 0; boostT = bonkT = 0; speed = rail.L / LAP_SECS; shakeT = 0;
    holeWarned = false; lock = next = null; demo = null; finT = 0; introT = 0;
    tk.reset(); tk.platypie.mode("cheer");
    haloList.length = 0; flyers.length = 0;
    for (const a of STAR) { a.t = null; a.out = 1; a.app = 1; }
    for (const a of GAL) { a.t = null; a.out = 1; a.app = 1; a.morph = 0; }
    for (const g of GNT) { g.t = null; g.out = 1; g.app = 1; }
    for (const g of ROCK) { g.cool = 0; g.wob = 0; }
    totalTurned = 0;
    stage = -1;
    frameBoard(0);
    // the stages before si are done: the halo is full of star-platypie, the turned galaxies are platypus galaxies
    if (si >= 1) {
      for (let k = 0; k < HALO_MAX; k++) { haloPos(k, HALO_MAX, hp0); addHalo(hp0.x, hp0.y, hp0.z, hp0.yaw); }
      totalTurned += QUOTA[0];
    }
    if (si >= 2) {
      for (let i = 0; i < GAL.length; i++) if (i % 4 !== 3) { GAL[i].morph = 1; GAL[i].out = 0; GAL[i].app = 1; }
      totalTurned += QUOTA[1];
    }
    spawnStage(si, false);
    ui.setArmy(totalTurned, "Platypie");
  }
  function setupRun(si) {
    hardStop();
    ctx.setWorld(space.world);
    resetRun(si);
  }
  function enableControls() {
    ab.buttons({ fireLabel: "Zap", screamLabel: "Burst", jump: false });
    tk.enable();
    ab.shoot.onFire = onFire;
    ab.scream.onRelease = onBurst;
  }
  const keys = () => (ctx.touch ? "Stick: steer · hold ZAP · tap BURST" : "WASD: steer · F: ZAP · R: BURST");
  function refreshObjective() {
    if (stage < 0 || (step !== "stars" && step !== "galaxies" && step !== "giants")) return;
    const n = Math.min(tk.turned, QUOTA[stage]);
    hints.objective(stage + ":" + n, OBJ[stage] + " (" + n + " / " + QUOTA[stage] + ")", keys());
  }
  function setStageHints(si) {
    const T = !!ctx.touch;
    const H = [
      [T ? "Hold the ZAP button to zap the stars in front of you!" : "Hold F (or the left mouse button) to zap the stars in front of you!",
        T ? "Steer with the stick so the stars are in the middle of the screen. The gold ring shows what you will zap." : "Steer with WASD so the stars are in the middle of the screen. The gold ring shows what you will zap."],
      ["A galaxy takes 3 zaps. Keep zapping! Steer towards the side it is on.", T ? "Tap BURST when you fly close: it turns everything near you!" : "Press R for a BURST when you fly close: it turns everything near you!"],
      ["A cosmic giant takes 6 zaps. A BURST counts as 3!", "Black holes pull you in: steer AWAY from them, then zap them."],
    ];
    hints.set(H[si][0], H[si][1]);
  }
  function waveText() { return "STAGE " + (stage + 1) + " / 3 · LAP " + lastLap; }
  function beginStage(si) {
    step = STAGES[si];
    enableControls();
    player.enabled = true;
    player.scripted = true;
    platypus.pose("balance", 0.4);
    tk.showMeter(true);
    ui.showHud(true);
    ui.setArmy(totalTurned, "Platypie");
    ui.setWave(waveText());
    hints.clear();
    refreshObjective();
    setStageHints(si);
    mus(si);
    if (cinema.faded > 0.01) cinema.fade("clear", 0.6);
  }
  function mus(si) {
    if (musState !== "flight") { musState = "flight"; M("play", "flight", { at: "bar", intensity: 0.65 + si * 0.17 }); }
    else M("setIntensity", 0.65 + si * 0.17, 1.5);
    M("setPhase", si);
  }
  function onStageDone() {
    const g = G.gen, si = stage;
    if (si < 0) return;
    ui.objectiveDone && ui.objectiveDone();
    A("objective");
    G.after(1.0, () => {
      if (g !== G.gen) return;
      if (si < 2) nextStage(si + 1);
      else startUniverse();
    });
  }
  function nextStage(si) {
    if (step === "universe" || step === "done" || step === "boot") return;
    // a child still holding ZAP through the stage change keeps zapping (re-enabling the gun clears its "held" flag)
    const held = !!ab.shoot.firing;
    spawnStage(si, true);
    beginStage(si);
    if (held && ab.shoot.on) { ab.shoot.firing = true; ui.setArmed("fire", true); }
    S("stage");
    if (si === 1) { ui.banner("GALAXIES!", "Each galaxy takes 3 zaps", 2.8); cinema.caption("The stars are platypie! Now... the GALAXIES!", 3.2, { who: "Wizard Wobble" }); }
    else { ui.banner("COSMIC GIANTS!", "Black holes · nebula whales · quasars", 3); cinema.caption("Now the biggest things in the universe. 6 zaps each!", 3.4, { who: "Wizard Wobble" }); }
  }

  function start() {
    const g = G.gen;
    cinema.titleCard({ kicker: "MINIGAME 5", title: meta.title }, () => { if (g === G.gen) startIntro(); });
  }
  function startIntro() {
    setupRun(0);
    step = "intro";
    introT = 0;
    platypus.pose("balance", 0.1);
    tk.showMeter(true);
    ui.setArmy(0, "Platypie");
    M("play", "flight", { at: "bar", intensity: 0.45 }); musState = "flight";
    // the demo star: the first one of the first cluster
    let best = null, bd = 1e9;
    for (const a of STAR) { const d = aheadOf(a.s); if (d > 0 && d < bd) { bd = d; best = a; } }
    demo = best && best.t;
    const g = G.gen, D = demo;
    cinema.play([
      { fade: "clear", dur: 0.8 },
      { caption: "The army. The world. The moon. Every beast and god. All platypus now.", who: "Wizard Wobble", dur: 3.2 },
      { until: () => !D || D.turned || (aheadOf(D.data.slot.s) < 30), max: 7 },
      { call: () => {
        if (!D || D.turned) return;
        if (platypus.fire) platypus.fire();
        if (platypus.billTip) platypus.billTip.getWorldPosition(from); else from.set(bp.x, bp.y + 0.4, bp.z);
        to.set(D.x, D.y, D.z);
        FX("tracer", from, to, 260, 0x8ff7ff); FX("sparkle", to, 0x8ff7ff, 8); A("zapFire"); A("zapHit");
        tk.zap(D, 1, "zap");
      } },
      { wait: 1.0 },
      { caption: "Only ONE thing is left... the whole UNIVERSE! Zap the stars!", who: "Wizard Wobble", dur: 3.2 },
      { caption: ctx.touch ? "Steer with the stick. Hold ZAP. Tap BURST." : "Steer: WASD. Zap: hold F. BURST: R.", narr: true, dur: 2.4 },
    ], { skippable: true, onSkip: () => { if (D && !D.turned) { tk.turn(D, { quiet: true }); } }, onDone: () => { if (g === G.gen) beginStage(0); } });
  }

  // =====================================================================================================
  // THE UNIVERSE: the camera pulls back forever; every star gathers into one gigantic platypus that winks
  // =====================================================================================================
  function startUniverse() {
    if (step === "universe" || step === "done" || step === "boot") return;
    G.bump();
    step = "universe";
    finT = 0;
    player.enabled = false;
    tk.disable(); ab.buttons({});
    ui.setObjective(null); hints.clear(); ui.boss.hide(); bossOn = null; ui.setPing(null); ui.setWave(null);
    tk.showMeter(false);
    finFrom.copy(ctx.camera.position);
    finLook.copy(bp);
    morph.mesh.visible = true; morph.set(0); morph.mesh.scale.setScalar(0.02);
    M("duck", 0.7, 0.8);
    S("swell");
    const g = G.gen;
    cinema.play([
      { wait: 2.4 },
      { caption: "Wait... where are all the stars going?", who: "Wizard Wobble", dur: 3.0 },
      { wait: 2.6 },
      { call: () => { morph.blink(); A("tribeCheer", 1); tk.platypie.cheer(6); A("victory"); M("duck", 0, 2); M("stinger", "victory"); } },
      { caption: "THE UNIVERSE IS A PLATYPUS.", narr: true, dur: 3.4 },
      { wait: 0.4 },
    ], { skippable: true, onSkip: () => { finT = Math.max(finT, FIN_END); }, onDone: () => { if (g === G.gen) win(); } });
  }
  function updateFinale(dt) {
    finT += dt;
    // the stars leave the sky...
    space.setDim(1 - 0.72 * sstep(1.5, 6.5, finT));
    // ...burst out of one point and gather into the constellation
    const sc = finT < 0.4 ? 0.02 : finT < 2.6 ? lerp(0.02, 1, 1 - Math.pow(1 - (finT - 0.4) / 2.2, 3)) : 1;
    morph.mesh.scale.setScalar(sc);
    // portrait screens: the camera comes closer and the stars get finer (or the constellation blows out white)
    const tall = (ctx.camera.aspect || 1.78) < 1.1;
    const mu = morph.mesh.material && morph.mesh.material.uniforms;
    if (mu && mu.uSize) mu.uSize.value = tall ? 18 : 50;
    morph.set(sstep(2.4, FIN_END - 0.6, finT));
    morph.update(dt);
    // the camera: from the chase pose back, up and away, then on backing off slowly for ever
    const k = ease(finT / 5.5);
    camWant.set(lerp(finFrom.x, MORPH_C.x + FINCAM.x, k), lerp(finFrom.y, MORPH_C.y + FINCAM.y, k), lerp(finFrom.z, MORPH_C.z + FINCAM.z, k));
    if (finT > 5.5) { const m = 1 + (finT - 5.5) * 0.025; camWant.sub(MORPH_C).multiplyScalar(m).add(MORPH_C); }
    if (tall) camWant.sub(MORPH_C).multiplyScalar(lerp(1, 1.15, k)).add(MORPH_C);   // (the side view is wide: back off on a phone)
    lookWant.set(lerp(finLook.x, MORPH_C.x, ease(finT / 3)), lerp(finLook.y, MORPH_C.y, ease(finT / 3)), lerp(finLook.z, MORPH_C.z, ease(finT / 3)));
    ctx.camera.position.copy(camWant);
    ctx.camera.lookAt(lookWant);
    setFov(fovBase() + 4 * sstep(0, 4, finT));
  }

  function win() {
    if (step === "done" || step === "boot") return;
    G.bump();
    step = "done";
    player.enabled = false;
    tk.disable(); ab.buttons({});
    ui.setObjective(null); hints.clear(); ui.boss.hide(); bossOn = null; ui.setPing(null); ui.setWave(null); ui.setAction(null);
    tk.showMeter(false);
    if (morph) { morph.mesh.visible = true; morph.set(1); morph.mesh.scale.setScalar(1); finT = Math.max(finT, FIN_END); }
    M("stop", 2.5);
    cinema.endCard("THE UNIVERSE IS A PLATYPUS.", { hold: 3, sub: "MINIGAME 5 COMPLETE" }, () => ctx.complete());
  }

  // =====================================================================================================
  // per frame: the board, the camera, the things along the rail
  // =====================================================================================================
  function frameBoard(dt) {
    rail.frameAt(sAbs, F);
    bob += dt;
    const by = oy + Math.sin(bob * 2.2) * 0.08;
    bp.set(F.x + F.rx * ox + F.ux * by, F.y + F.ry * ox + F.uy * by, F.z + F.rz * ox + F.uz * by);
    // lean into the steering (roll) and nose up / down with it (pitch)
    const roll = clamp(vx * 0.055, -0.38, 0.38), pitch = clamp(-vy * 0.05, -0.25, 0.25);
    bT.set(F.tx, F.ty, F.tz); bU.set(F.ux, F.uy, F.uz); bL.set(-F.rx, -F.ry, -F.rz);
    // pitch: T' = T cos + U sin (nose up for pitch < 0 here means climbing)
    const cp = Math.cos(-pitch), sp = Math.sin(-pitch);
    v1.copy(bT).multiplyScalar(cp).addScaledVector(bU, sp);
    v2.copy(bU).multiplyScalar(cp).addScaledVector(bT, -sp);
    bT.copy(v1); bU.copy(v2);
    const cr = Math.cos(roll), sr = Math.sin(roll);
    v1.copy(bL).multiplyScalar(cr).addScaledVector(bU, sr);
    v2.copy(bU).multiplyScalar(cr).addScaledVector(bL, -sr);
    bL.copy(v1); bU.copy(v2);
    mB.makeBasis(bL, bU, bT);
    qB.setFromRotationMatrix(mB);
    const g = platypus.group;
    g.position.copy(bp); g.quaternion.copy(qB);
    space.board.position.set(bp.x - bU.x * 0.06, bp.y - bU.y * 0.06, bp.z - bU.z * 0.06);
    space.board.quaternion.copy(qB);
    player.x = bp.x; player.y = bp.y; player.z = bp.z; player.yaw = Math.atan2(F.tx, F.tz);
    if (ctx.cam) ctx.cam.yaw = player.yaw;
  }
  function fovBase() {
    const a = ctx.camera.aspect || 1.78, v = 62;
    if (a >= 1.3) return v;
    return Math.min(96, (2 * Math.atan((Math.tan((v * PI) / 360) * 1.3) / a) * 180) / PI);
  }
  function setFov(f) {
    const cam = ctx.camera;
    if (Math.abs(cam.fov - f) > 0.05) { cam.fov = f; cam.updateProjectionMatrix(); }
  }
  function shake(a, t) { if (a >= shakeA * (shakeT > 0 ? 1 : 0)) { shakeA = a; shakeT = t; } }
  function chaseCamera(dt, w) {
    // w: 0..1 how much of the chase pose (the intro swings round from the front)
    rail.frameAt(sAbs - 4.6, FC);
    const cx = FC.x + FC.rx * ox * 0.7 + FC.ux * (oy * 0.62 + 1.75);
    const cy = FC.y + FC.ry * ox * 0.7 + FC.uy * (oy * 0.62 + 1.75);
    const cz = FC.z + FC.rz * ox * 0.7 + FC.uz * (oy * 0.62 + 1.75);
    camWant.set(cx, cy, cz);
    lookWant.set(bp.x + F.tx * 7 + F.ux * 0.45, bp.y + F.ty * 7 + F.uy * 0.45, bp.z + F.tz * 7 + F.uz * 0.45);
    if (w < 1) {
      // the intro: an orbit from in front of the platypus (its face) round to behind
      const a = lerp(PI * 0.82, 0, w), d = lerp(3.4, 4.6, w), h = lerp(0.55, 1.75, w);
      const ca = Math.cos(a), sa = Math.sin(a);
      v1.set(bp.x - F.tx * ca * d + F.rx * sa * d * 0.9 + F.ux * h, bp.y - F.ty * ca * d + F.ry * sa * d * 0.9 + F.uy * h, bp.z - F.tz * ca * d + F.rz * sa * d * 0.9 + F.uz * h);
      v2.set(bp.x + F.ux * 0.35, bp.y + F.uy * 0.35, bp.z + F.uz * 0.35);
      const k = ease(w);
      camWant.lerpVectors(v1, camWant, k);
      lookWant.lerpVectors(v2, lookWant, k);
    }
    const cam = ctx.camera;
    cam.position.copy(camWant);
    cam.lookAt(lookWant);
    cam.rotateZ(clamp(-vx * 0.012, -0.08, 0.08));
    if (shakeT > 0) {
      shakeT -= dt;
      const a = shakeA * clamp(shakeT / 0.4, 0, 1);
      cam.position.x += Math.sin(clock * 71) * a; cam.position.y += Math.sin(clock * 83 + 1) * a;
    }
    const want = fovBase() + (boostT > 0 ? 9 : 0) - (bonkT > 0 ? 3 : 0);
    fovNow = fovNow ? fovNow + (want - fovNow) * Math.min(1, dt * 4) : want;
    setFov(fovNow);
  }
  function steer(dt, controlled) {
    const ix = controlled ? ctx.input.x : 0, iy = controlled ? ctx.input.y : 0;
    vx += (ix * 7 - vx) * Math.min(1, dt * 8);
    vy += (iy * 5 - vy) * Math.min(1, dt * 8);
    let px = 0, py = 0;
    // black holes pull you towards them
    if (stage === 2) {
      for (const g of GNT) {
        if (g.kind !== "hole" || !g.t || g.t.turned || g.app < 0.5) continue;
        const a = aheadOf(g.s);
        if (a < -14 || a > 70) continue;
        const k = 1 - Math.abs(a) / 70, dx = g.ox - ox, dy = g.oy - oy, d = Math.hypot(dx, dy) || 1;
        px += (dx / d) * 3.4 * k; py += (dy / d) * 3.4 * k;
        if (!g.warned && a < 66 && a > 0 && controlled) {
          g.warned = true;
          S("hole", clamp(g.ox / 10, -1, 1));
          if (!holeWarned) { holeWarned = true; ui.call("BLACK HOLE!", "It pulls you in: steer away!", "miss"); }
        }
        // touching the disc: bonk and spat back out
        if (Math.abs(a) < 3 && Math.hypot(g.ox - ox, g.oy - oy) < 6.6 && !g.bonked) {
          g.bonked = true; bonk(Math.sign(ox - g.ox) || 1);
          ui.call("WHOOSH!", "The black hole spat you out", "miss");
        }
        if (Math.abs(a) > 6) g.bonked = false;
      }
    }
    ox += (vx + px) * dt; oy += (vy + py) * dt;
    if (ox > WIN_X) { ox = WIN_X; if (vx > 0) vx = 0; } else if (ox < -WIN_X) { ox = -WIN_X; if (vx < 0) vx = 0; }
    if (oy > WIN_Y) { oy = WIN_Y; if (vy > 0) vy = 0; } else if (oy < -WIN_Y) { oy = -WIN_Y; if (vy < 0) vy = 0; }
  }
  function bonk(side) {
    bonkT = 1;
    vx += side * 6;
    S("bonk", clamp(ox / 3.5, -1, 1));
    shake(0.1, 0.35);
    v1.set(bp.x, bp.y + 0.3, bp.z); FX("sparkle", v1, 0xffd2f0, 10);
  }
  function moveBoard(dt) {
    const base = rail.L / LAP_SECS;
    let mul = 1;
    if (boostT > 0) { boostT -= dt; mul *= BOOST; }
    if (bonkT > 0) { bonkT -= dt; mul *= BONK; }
    const want = base * mul;
    speed += (want - speed) * Math.min(1, dt * (want < speed ? 6 : 3));
    prevS = sAbs;
    sAbs += speed * dt;
  }
  function stageLapTick() {
    if (stage < 0) return;
    const lap = 1 + Math.floor((sAbs - stageStartS) / rail.L);
    if (lap !== lastLap) {
      lastLap = lap;
      ui.setWave(waveText());
      if (step === "stars" || step === "galaxies" || step === "giants") {
        S("lap");
        ui.call("LAP " + lap, "Zap the ones you missed!", "good");
      }
    }
  }
  function ringsAndRocks(dt, controlled) {
    const moved = sAbs - prevS;
    for (let i = 0; i < RING.length; i++) {
      const g = RING[i];
      if (g.flash > 0) g.flash -= dt;
      const a = (((g.s - prevS) % rail.L) + rail.L) % rail.L;
      if (controlled && a <= moved && Math.hypot(ox - g.ox, oy - g.oy) < 1.6) {
        boostT = 3; g.flash = 0.6;
        S("boost"); A("windWhoosh", 0);
        ui.call("BOOST!", "", "perfect");
        v1.set(g.x, g.y, g.z); FX("sparkle", v1, 0xffe27a, 16);
      }
    }
    for (let i = 0; i < ROCK.length; i++) {
      const g = ROCK[i];
      if (g.cool > 0) g.cool -= dt;
      if (g.wob > 0) g.wob -= dt;
      if (!controlled || g.cool > 0) continue;
      const a = aheadOf(g.s);
      if (Math.abs(a) < 1.4 && Math.hypot(ox - g.ox, oy - g.oy) < 1.4 * g.sc) {
        g.cool = 2; g.wob = 0.6;
        bonk(Math.sign(ox - g.ox) || 1);
        ui.call("BONK!", "A space pillow", "miss");
      }
    }
  }

  // ---- the visuals of everything along the rail
  const vq = new THREE.Quaternion();
  function visuals(dt) {
    const sp = space;
    // stars
    for (let i = 0; i < STAR.length; i++) {
      const a = STAR[i];
      if (a.app < 1) a.app = Math.min(1, a.app + dt / 0.8);
      const gone = !a.t || a.t.turned;
      if (gone && a.out < 1) a.out = Math.min(1, a.out + dt / (a.t ? 0.3 : 0.6));
      const k = ease(clamp(a.app, 0, 1)) * (1 - a.out);
      if (k <= 0.001) { sp.stars.hide(i); continue; }
      const fl = a.t ? a.t.flash : 0;
      sp.stars.set(i, a.x, a.y, a.z, 2.6 * k * (1 + 0.12 * Math.sin(clock * 4 + a.ph) + fl * 0.6), fl > 0.05 ? 0xff9ee8 : 0xffffff, clock * 0.3 + a.ph);
    }
    // galaxies: the spiral spins faster and shrinks while the platypus galaxy swirls in
    for (let i = 0; i < GAL.length; i++) {
      const a = GAL[i];
      if (a.app < 1) a.app = Math.min(1, a.app + dt / 1.0);
      if (a.morph > 0 && a.morph < 1) a.morph = Math.min(1, a.morph + dt / 1.4);
      const gone = !a.t && a.morph <= 0;
      if (gone && a.out < 1) a.out = Math.min(1, a.out + dt / 0.8);
      const k = ease(clamp(a.app, 0, 1)) * (1 - a.out);
      const m = ease(a.morph);
      a.spin += dt * a.dir * (0.25 + (a.morph > 0 && a.morph < 1 ? 7 * (1 - a.morph) : 0));
      vq.setFromAxisAngle(AX.z, a.spin);
      qT.multiplyQuaternions(a.q, vq);
      const fl = a.t && !a.t.turned ? a.t.flash : 0;
      if (k * (1 - m) > 0.001) sp.galaxies.spiral.set(i, a.x, a.y, a.z, a.rad * k * (1 - m) * (1 + fl * 0.15), qT, fl > 0.05 ? 0xff9ee8 : a.hex); else sp.galaxies.spiral.hide(i);
      if (m > 0.001 && a.out < 1) {
        qS.setFromAxisAngle(AX.z, (1 - m) * 5 * a.dir);
        qT.multiplyQuaternions(a.q, qS);
        sp.galaxies.platy.set(i, a.x, a.y, a.z, a.rad * 1.2 * m * (1 - a.out) * (1 + 0.04 * Math.sin(clock * 2 + i)), qT);
      } else sp.galaxies.platy.hide(i);
    }
    // the cosmic giants
    for (let i = 0; i < GNT.length; i++) {
      const g = GNT[i], set = sp.giants[g.kind];
      if (g.app < 1) g.app = Math.min(1, g.app + dt / 1.0);
      const gone = !g.t || g.t.turned;
      if (gone && g.out < 1) g.out = Math.min(1, g.out + dt / (g.t ? 0.35 : 0.8));
      if (g.kind === "whale") {
        // a whale swims alongside, bobbing
        const s = g.s + Math.sin(clock * 0.35 + g.ph) * 6;
        rail.point(s, g.ox, g.oy + Math.sin(clock * 0.8 + g.ph) * 0.8, pt);
        g.x = pt.x; g.y = pt.y; g.z = pt.z;
        rail.frameAt(s, FT);
        mB.makeBasis(v1.set(-FT.rx, -FT.ry, -FT.rz), v2.set(FT.ux, FT.uy, FT.uz), v3.set(FT.tx, FT.ty, FT.tz));
        g.q.setFromRotationMatrix(mB);
        vq.setFromAxisAngle(AX.z, Math.sin(clock * 0.8 + g.ph) * 0.12);
        g.q.multiply(vq);
        if (g.t && !g.t.turned) { g.t.x = g.x; g.t.y = g.y; g.t.z = g.z; }
      } else {
        vq.setFromAxisAngle(AX.y, clock * (g.kind === "hole" ? 0.5 : 1.4) + g.ph);
        g.q.multiplyQuaternions(g.q0, vq);
      }
      const k = ease(clamp(g.app, 0, 1)) * (1 - g.out);
      if (k <= 0.001) { set.hide(g.k); continue; }
      const fl = g.t && !g.t.turned ? g.t.flash : 0;
      const sc = k * (1 + fl * 0.08) * (g.kind === "hole" ? 1 + 0.03 * Math.sin(clock * 3 + g.ph) : 1);
      set.set(g.k, g.x, g.y, g.z, sc, g.q, fl > 0.05 ? 0xff9ee8 : 0xffffff);
    }
    // boost rings and asteroid pillows
    for (let i = 0; i < RING.length; i++) {
      const g = RING[i];
      sp.rings.set(i, g.x, g.y, g.z, 1 + 0.06 * Math.sin(clock * 5 + i) + (g.flash > 0 ? g.flash * 0.6 : 0), g.q, g.flash > 0 ? 0xffffff : 0xffffff);
    }
    for (let i = 0; i < ROCK.length; i++) {
      const g = ROCK[i];
      vq.setFromAxisAngle(AX.x, clock * 0.4 + g.ph); qT.setFromAxisAngle(AX.y, clock * 0.25 + g.ph * 2); qT.multiply(vq);
      // a pillow you flew past shrinks away before the chase camera can fly through it
      const past = clamp((aheadOf(g.s) + 3.2) / 3.6, 0, 1);
      if (past <= 0.01) { sp.rocks.hide(i); continue; }
      sp.rocks.set(i, g.x, g.y, g.z, past * g.sc * (1 + (g.wob > 0 ? Math.sin(g.wob * 30) * 0.12 * g.wob : 0)), qT, g.hex);
    }
  }
  // the gold lock ring on what the ZAP would hit now, a dashed ring on the next one ahead (+ the edge arrow)
  function aimMarkers(dt, playing) {
    const sp = space;
    lock = playing ? pickTarget(coneNow()) : null;
    next = null;
    if (playing && !lock) {
      let bd = 1e9;
      const T = tk.targets;
      for (let i = 0; i < T.length; i++) {
        const t = T[i];
        if (!t.alive || !t.data || t.data.slot.app < 0.6) continue;
        const a = aheadOf(t.data.slot.s);
        if (a < 4 || a > 170) continue;
        if (a < bd) { bd = a; next = t; }
      }
    }
    if (lock) sp.reticle.set(0, lock.x, lock.y, lock.z, Math.max(2.6, lock.r * 2.5) * (1 + 0.06 * Math.sin(clock * 9)), 0xffffff, clock * 1.5);
    else sp.reticle.hide(0);
    if (next) sp.nextMark.set(0, next.x, next.y, next.z, Math.max(2.6, next.r * 2.5) * (1 + 0.1 * Math.sin(clock * 5)), 0xffffff, -clock * 0.8);
    else sp.nextMark.hide(0);
    // the edge arrow when the next one is off screen
    const tgt = lock || next;
    if (playing && tgt && !lock) {
      v1.set(tgt.x, tgt.y, tgt.z);
      ctx.project(v1, prj, 0);
      if (!prj.visible) ui.setPing(bearingOf(tgt.x, tgt.y, tgt.z), 1); else ui.setPing(null);
    } else ui.setPing(null);
    // a giant's bar fades when you have flown past it
    if (bossOn) { bossT -= dt; if (bossT <= 0 || !bossOn.alive) { ui.boss.hide(); bossOn = null; } }
  }

  function update(dt, time) {
    if (step === "boot") return;
    clock += dt;
    ctx.takeCamera();
    const playing = (step === "stars" || step === "galaxies" || step === "giants") && player.enabled && !cinema.playing;
    if (step !== "done" || finT < FIN_END + 30) moveBoard(dt);
    if (step === "intro") introT += dt;
    steer(dt, playing);
    frameBoard(dt);
    stageLapTick();
    ringsAndRocks(dt, playing);
    updateHalo(dt);
    if (step === "universe" || step === "done") updateFinale(dt);
    else chaseCamera(dt, step === "intro" ? clamp((introT - 0.6) / 5.5, 0, 1) : 1);
    space.setCamera(ctx.camera);
    space.lane.uHead.value = rail.wrap(sAbs);
    space.update(dt);
    visuals(dt);
    aimMarkers(dt, playing);
    tk.update(dt, time);
    space.commit();
    // the cushion's sparkle trail
    trailT -= dt;
    if (trailT <= 0 && step !== "done") {
      trailT = boostT > 0 ? 0.035 : 0.08;
      v1.set(bp.x - bT.x * 0.8 + (Math.random() - 0.5) * 0.5, bp.y - bU.y * 0.1, bp.z - bT.z * 0.8 + (Math.random() - 0.5) * 0.5);
      FX("sparkle", v1, boostT > 0 ? 0xffe27a : 0x8ff7ff, 1);
    }
    // the zap pose relaxes when the trigger is let go
    if (firedT < 9) { firedT += dt; if (firedT > 0.45 && platypus.setAim) { platypus.setAim(null); firedT = 9; } }
    if (playing) { hints.tick(dt); refreshObjective(); }
    if (audio && audio.setEar) audio.setEar(player.x, player.z, player.yaw);
  }
  function onAction(name) { return name === "jump"; }

  // =====================================================================================================
  // level interface
  // =====================================================================================================
  function enter() {
    hardStop();
    if (tk.group.parent !== space.group) space.group.add(tk.group);
    ctx.setWorld(space.world);
    resetRun(0);
    chaseCamera(0, 1);
    try { ctx.renderer.compile(ctx.scene, ctx.camera); } catch (e) { /* compiled on first sight instead */ }
    step = "intro";
  }
  function exit() {
    hardStop();
    step = "boot";
    try { tk.reset(); } catch (e) { /* fine */ }
    haloList.length = 0; flyers.length = 0;
    if (tk.group.parent) tk.group.parent.remove(tk.group);
    if (morph) morph.mesh.visible = false;
    space.setDim(1);
    platypus.pose(null);
    platypus.group.quaternion.identity();
    player.scripted = false; player.moving = false; player.canJump = true;
    if (ctx.world === space.world) ctx.setWorld(null);
    A("stopAll");
    hints.clear();
    musState = "";
  }
  function skipTo(name) {
    if (step === "boot" || STEPS.indexOf(name) < 0) return false;
    switch (name) {
      case "intro": startIntro(); break;
      case "stars": setupRun(0); beginStage(0); break;
      case "galaxies": setupRun(1); beginStage(1); break;
      case "giants": setupRun(2); beginStage(2); break;
      case "blackhole": {
        setupRun(2);
        const h = GNT.find((g) => g.kind === "hole");
        sAbs = h.s + rail.L * 4 - 46; prevS = sAbs; stageStartS = sAbs;
        frameBoard(0);
        beginStage(2);
        break;
      }
      case "universe": {
        setupRun(2); beginStage(2);
        for (const g of GNT) if (g.t && !g.t.turned) tk.turn(g.t, { quiet: true });
        break;
      }
      default: win();
    }
    return true;
  }
  return {
    build, enter, start, update, exit, onAction, skipTo, win, STEPS,
    state() {
      const T = tk ? tk.targets : [];
      const ahead = [];
      if (rail && stage >= 0) {
        for (const t of T) {
          if (!t.alive || !t.data) continue;
          const a = aheadOf(t.data.slot.s);
          if (a < -6 || a > 160) continue;
          ahead.push({ kind: t.kind, a: Math.round(a * 10) / 10, ox: Math.round(t.data.slot.ox * 10) / 10, oy: Math.round(t.data.slot.oy * 10) / 10, hp: t.hp, r: t.r });
        }
        ahead.sort((p, q) => p.a - q.a);
      }
      const rocks = [], rings = [], holes = [];
      if (ROCK && rail) {
        for (const g of ROCK) { const a = aheadOf(g.s); if (a > -2 && a < 45) rocks.push({ a: Math.round(a * 10) / 10, ox: g.ox, oy: g.oy, r: 1.4 * g.sc }); }
        for (const g of RING) { const a = aheadOf(g.s); if (a > 0 && a < 60) rings.push({ a: Math.round(a * 10) / 10, ox: g.ox, oy: g.oy }); }
        for (const g of GNT) { if (g.kind !== "hole" || !g.t || g.t.turned) continue; const a = aheadOf(g.s); if (a > -14 && a < 70) holes.push({ a: Math.round(a * 10) / 10, ox: g.ox, oy: g.oy }); }
      }
      const ks = tk ? tk.state() : null;
      return {
        step, stage, stageName: STAGES[stage] || "", turned: ks ? ks.turned : 0, quota: stage >= 0 ? QUOTA[stage] : 0, totalTurned,
        lap: lastLap, burstReady: ks ? ks.burstReady : false, halo: haloList.length, pies: ks ? ks.pies : 0,
        board: rail ? { s: Math.round(rail.wrap(sAbs) * 10) / 10, ox: Math.round(ox * 100) / 100, oy: Math.round(oy * 100) / 100, speed: Math.round(speed * 10) / 10, boost: boostT > 0, bonk: bonkT > 0, L: rail.L } : null,
        lock: lock ? lock.kind : null, next: next ? next.kind : null, ahead, rocks, rings, holes,
        finT: Math.round(finT * 10) / 10, morphK: morph ? Math.round(morph.k * 100) / 100 : 0, objective: hints.key || "",
      };
    },
  };
}
