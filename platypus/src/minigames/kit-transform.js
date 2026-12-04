// kit-transform.js - THE TRANSFORM KIT (M1-M5), MINIGAMES.md A6.1. Pure game module: no DOM, no input listeners,
// no per-frame allocations, no geometry rebuilds after construction. Built ONCE per minigame (in build()).
//
// ============================================================================================================
// API (binding for the M1-M5 builders)
// ============================================================================================================
//   import { createTransformKit } from "./kit-transform.js";
//   const tk = createTransformKit(ctx, opts);          // in build(); add tk.group to your world root in enter()
//
// opts (all optional):
//   crowdMax: 48        turned platypie, drawn with createPlatypusCrowd (1 call + 1 shadow call, ~370 tris each)
//   crowdShadow: true   the platypie cast shadows
//   pawnMax: 0          tiny figures (M2 people, M4 parade): ONE InstancedMesh, <= 1200 instances, 60 tris each; each
//                       instance morphs (vertex shader) from its own shape into a little platypus
//   zap:   { rate: 4, range: 18, assist: 0.35, color: 0x8ff7ff, label: "Zap", muzzle: null }
//   burst: { radius: 6, cooldown: 7, power: 3, label: "BURST" }      the scream slot, ONE tap
//   total: 0            the meter's total (0 = the number of targets added so far)
//   label: "turned"     the meter reads "12 / 38 turned"
//   army:  "Platypie"   the counter chip (ui.setArmy); null = no chip
//   meter: true         drive ui.setExcitement(turned / total, label)
//   spectacle: 1        0..3: poof size / count / camera shake
//   followMax: 24       platypie in the conga line at most (the rest cheer where they turned)
//   gap: 1.15           metres between conga dancers (times their size)
//
// tk.group                         everything the kit draws (crowd, pawns); add it to your world root
// tk.setWorld(world)               heightAt / confine for placing and walking the turned platypie
// tk.addTarget(o) -> t             o: { x, y, z, r = 0.5, hp = 1, kind, size = 1 (the platypus it becomes),
//                                        tint (fur hex), paint (bill stripe hex), aimY (beam height above y; default 1),
//                                        ref  (a live object with x, z [, y, alive]: a combat enemy, a tank ...; the
//                                              target follows it; on TURN ref.remove() is called when it has one),
//                                        obj  (an Object3D that shrinks away on TURN),
//                                        pawns: [i0, i1) (pawn instances that morph with it, a 0.6 s wave),
//                                        shield (true: a BURST must pop it before zaps count), follow (default size <= 2),
//                                        zone (any tag: use it with guide({ filter })), data (yours),
//                                        onHit(t, hpLeft, how), onTurn(t), onShield(t) }
//                                  t also carries: alive, targetable (set false to make it un-zappable for now),
//                                  turned, hp, maxHp, pie (the platypus it became: { x, y, z, yaw, size } or null)
// tk.targets                       the live list (also handed to ctx.abilities as the aim list)
// tk.enable(o) / tk.disable()      wire / unwire the ZAP (fire slot) + BURST (scream slot, tap: true); o overrides
//                                  { zap: {...}, burst: {...} } for this enable (e.g. M4's 3 s burst cooldown)
// tk.zap(t, n = 1) -> "hit" | "turn" | "blocked" | "miss"     programmatic hits (cutscenes, tests)
// tk.turn(t, { quiet })            turn it now (quiet: no fx / sound: skipTo setups)
// tk.burst(x, z, power?)           a burst at a point without the scream (the parade, scripted moments)
// tk.turned, tk.total
// tk.onAllTurned = () => {}        when turned reaches total (once per reset)
// tk.onTurn = (t) => {}            after every turn;  tk.onZap = (t | null) => {}  every zap shot
// tk.onBurst = (hits) => {}        after every BURST
// tk.platypie.mode(m)              "cheer" (in place) | "follow" (a conga behind the player, <= followMax) | "wander"
// tk.platypie.cheer(seconds = 3)   everyone hops and cheers
// tk.platypie.gather(x, z, r)      everyone stands in rings around a point, facing it (finales)
// tk.platypie.add(x, z, o)         a platypus that was never a target: o { size, tint, paint, follow, y, yaw }
// tk.platypie.list                 the records { x, y, z, yaw, size, ... }
// tk.guide(on, { filter, color })  ping + beacon on the nearest unturned target that passes filter(t)
// tk.pawns                         (pawnMax > 0) { mesh, max, set(i, x, y, z, yaw, scale, colorHex, shape = 0),
//                                  hide(i), turn(i, delay = 0), turnRange(i0, i1, cx, cz, spread = 0.6), unturn(i), count }
//                                  shapes: 0 person, 1 four-legged beast, 2 big furry biped, 3 serpent
// tk.createMorph({ kind: "sphere" | "points", radius, segments = 96, count = 40000, colorA, colorB, curl = 1 })
//     -> { mesh, set(k 0..1), k, update(dt), blink() }   ONE draw call, built once; set(k) only writes a uniform.
//        "sphere": a sphere that blends into a curled platypus (the real body from platypusSurface); colorA is a hex
//        or (nx, ny, nz) -> hex (continents!), colorB the fur (default brown). "points": a random star cloud that
//        gathers into a platypus constellation (additive points). Add mesh to your scene / world root yourself.
// tk.update(dt, t)                 call every frame (after your enemies moved)
// tk.reset()                       everything back to nothing (targets dropped, platypie hidden, guide off)
// tk.state() -> { turned, total, burstReady, targets (alive), pies, following }
//
// TURN (bloodless): fx.transformSwirl + pink fluff confetti + audio.transform(); the target vanishes (ref.remove() /
// obj shrinks / pawns morph) and a platypus pops in on the same spot (overshoot 1.25 -> 1), hops and cheers.
// Budget: crowd 48 = 1 call (+1 shadow) / ~18k tris; pawns 1200 = 1 call / 72k tris; morph sphere 96 = 1 call / 18k tris.
import { createPlatypusCrowd, platypusSurface, platypusBodyRing } from "../platypus.js";

const PI = Math.PI, TAU = PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const wrap = (a) => { a = (a + PI) % TAU; if (a < 0) a += TAU; return a - PI; };
const BEAM = [0x8ff7ff, 0xb6a4ff, 0xff9ee8, 0xfff29a, 0x9effc2];

export function createTransformKit(ctx, opts) {
  const THREE = ctx.THREE;
  opts = opts || {};
  const O = {
    crowdMax: opts.crowdMax || 48,
    pawnMax: Math.min(1200, opts.pawnMax | 0),
    zap: Object.assign({ rate: 4, range: 18, assist: 0.35, color: 0x8ff7ff, label: "Zap", muzzle: null }, opts.zap || {}),
    burst: Object.assign({ radius: 6, cooldown: 7, power: 3, label: "BURST" }, opts.burst || {}),
    total: opts.total || 0,
    label: opts.label || "turned",
    army: opts.army === undefined ? "Platypie" : opts.army,
    meter: opts.meter !== false,
    spectacle: clamp(opts.spectacle === undefined ? 1 : +opts.spectacle, 0, 3),
    followMax: opts.followMax === undefined ? 24 : opts.followMax | 0,
    gap: opts.gap || 1.15,
  };
  const fxObj = ctx.fx || {}, audioObj = ctx.audio || {};
  function A(name, a, b, c) { const f = audioObj[name]; if (typeof f !== "function") return undefined; try { return f.call(audioObj, a, b, c); } catch (e) { return undefined; } }
  function FX(name, a, b, c, d, e, g) { const f = fxObj[name]; if (typeof f !== "function") return undefined; try { return f.call(fxObj, a, b, c, d, e, g); } catch (err) { return undefined; } }
  const ui = ctx.ui, player = ctx.player;

  const group = new THREE.Group();
  group.name = "transformKit";
  const crowd = createPlatypusCrowd(THREE, O.crowdMax, { castShadow: opts.crowdShadow !== false });
  group.add(crowd.group);

  let world = null;
  const targets = [];
  const pies = [];
  const freeCi = [];
  for (let i = O.crowdMax - 1; i >= 0; i--) freeCi.push(i);
  const queue = [];                       // the kit's own timers: { t, fn, a } (cleared by reset)
  const shrink = [];                      // obj targets shrinking away: { obj, t, s0 }
  let turned = 0, allFired = false, enabled = false, seq = 0, hue = 0, enOpt = null;
  let guideOn = false, guideFilter = null, guideColor = 0xffe08a, guideT = 0, guideH = null, guideTo = null, pingOn = false;
  let mode = "follow", cheerT = 0, clock = 0, lastMeter = "";
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), pr = { x: 0, y: 0, visible: false };
  const pt = { x: 0, z: 0 };

  function hAt(x, z) { const w = world || ctx.world; return w && w.heightAt ? w.heightAt(x, z) : 0; }
  function later(s, fn) { queue.push({ t: s, fn }); }

  // =====================================================================================================
  // targets
  // =====================================================================================================
  function addTarget(o) {
    o = o || {};
    const ref = o.ref || null;
    const t = {
      id: ++seq, x: ref ? ref.x : +o.x || 0, y: 0, z: ref ? ref.z : +o.z || 0, r: o.r === undefined ? 0.5 : o.r,
      hp: o.hp || 1, maxHp: o.hp || 1, kind: o.kind || "", size: o.size || 1, tint: o.tint, paint: o.paint,
      aimY: o.aimY === undefined ? 1 : o.aimY, ref, obj: o.obj || null, pawns: o.pawns || null, shield: !!o.shield,
      follow: o.follow === undefined ? (o.size || 1) <= 2 : !!o.follow, zone: o.zone, data: o.data,
      onHit: o.onHit || null, onTurn: o.onTurn || null, onShield: o.onShield || null,
      alive: true, targetable: true, turned: false, pie: null, flash: 0, hasY: o.y !== undefined,
    };
    t.y = t.hasY ? +o.y : ref && typeof ref.y === "number" ? ref.y : hAt(t.x, t.z);
    targets.push(t);
    paintHud();
    return t;
  }
  function liveCount() { let n = 0; for (let i = 0; i < targets.length; i++) if (targets[i].alive) n++; return n; }
  function total() { return O.total || targets.length; }

  function zap(t, n, how) {
    if (!t || !t.alive || t.turned) return "miss";
    n = n === undefined ? 1 : n;
    if (t.shield) {
      if (how !== "burst") { v1.set(t.x, t.y + t.aimY, t.z); FX("sparkle", v1, 0xc8d4e8, 4); A("armorClank", 0.25); return "blocked"; }
      t.shield = false;
      v1.set(t.x, t.y + t.aimY, t.z); FX("sparkle", v1, 0xffffff, 14); FX("hitBurst", v1, 0xbfefff);
      if (t.onShield) t.onShield(t);
    }
    t.hp -= n;
    t.flash = 1;
    const r = t.ref;
    if (r) { if (typeof r.flash === "number") r.flash = 1; if (typeof r.hitW === "number") r.hitW = 1; }
    if (t.onHit) { try { t.onHit(t, Math.max(0, t.hp), how || "zap"); } catch (e) { console.error(e); } }
    if (t.hp <= 0) { turn(t); return "turn"; }
    return "hit";
  }

  function turn(t, o) {
    if (!t || t.turned) return;
    const quiet = !!(o && o.quiet);
    t.turned = true; t.alive = false; t.targetable = false; t.hp = 0; t.shield = false;
    turned++;
    const x = t.x, y = t.y, z = t.z, s = t.size;
    if (!quiet) {
      const sp = O.spectacle;
      FX("transformSwirl", x, y, z, 1.2, clamp(1.9 * s, 0.6, 8));
      v1.set(x, y + 0.5 * s, z);
      FX("confetti", v1, null, Math.round(clamp(24 * Math.max(0.5, sp) * Math.sqrt(s), 8, 120)));
      FX("sparkle", v1, 0xffb6e6, Math.round(10 * Math.max(0.5, sp)));
      A("transform", 1.2);
      if (ctx.cinema && sp > 0 && s > 2) ctx.cinema.shake(0.012 * sp * Math.min(2, s / 3), 0.4);
    }
    if (t.obj) { shrink.push({ obj: t.obj, t: quiet ? 1 : 0, s0: t.obj.scale.x }); if (quiet) t.obj.visible = false; }
    if (t.ref && typeof t.ref.remove === "function") { try { t.ref.remove(); } catch (e) { /* gone */ } }
    if (t.pawns && pawns) pawns.turnRange(t.pawns[0], t.pawns[1], x, z, quiet ? 0 : 0.6);
    const yaw = t.ref && typeof t.ref.yaw === "number" ? t.ref.yaw : Math.atan2(player.x - x, player.z - z);
    const pie = addPie(x, z, { size: s, tint: t.tint, paint: t.paint, follow: t.follow, y: t.hasY ? y : undefined, yaw, quiet, delay: quiet ? 0 : 0.14 });
    t.pie = pie;
    if (t.onTurn) { try { t.onTurn(t); } catch (e) { console.error(e); } }
    if (tk.onTurn) { try { tk.onTurn(t); } catch (e) { console.error(e); } }
    paintHud();
    if (!allFired && turned >= total() && total() > 0) {
      allFired = true;
      if (tk.onAllTurned) { try { tk.onAllTurned(); } catch (e) { console.error(e); } }
    }
  }

  function paintHud() {
    if (!enabled && !hudOn) return;
    const tt = total();
    const lab = turned + " / " + tt + " " + O.label;
    if (lab === lastMeter) return;
    lastMeter = lab;
    if (O.meter) ui.setExcitement(tt > 0 ? turned / tt : 0, lab);
    if (O.army) ui.setArmy(turned, O.army);
  }
  let hudOn = false;

  // =====================================================================================================
  // the ZAP and the BURST
  // =====================================================================================================
  const from = new THREE.Vector3(), to = new THREE.Vector3();
  function onFire(origin, dx, dz, t, dist) {
    const pl = ctx.platypus;
    if (pl && pl.fire) pl.fire();
    A("zapFire");
    hue = (hue + 1) % BEAM.length;
    const col = hue === 0 ? O.zap.color : BEAM[hue];
    from.set(origin.x, origin.y, origin.z);
    if (t && t.alive) {
      to.set(t.x, t.y + t.aimY, t.z);
      FX("tracer", from, to, 140, col);
      FX("sparkle", to, col, 6);
      A("zapHit");
      zap(t, 1, "zap");
    } else {
      to.set(origin.x + dx * O.zap.range * 0.8, origin.y, origin.z + dz * O.zap.range * 0.8);
      FX("tracer", from, to, 140, col);
    }
    if (tk.onZap) { try { tk.onZap(t && t.turned !== undefined ? t : null); } catch (e) { console.error(e); } }
  }
  function burst(x, z, power, y) {
    const R = O.burst.radius, P = power === undefined ? O.burst.power : power;
    const py = y === undefined ? player.y : y;
    let hits = 0;
    for (let i = 0; i < targets.length; i++) {
      const t = targets[i];
      if (!t.alive || t.targetable === false) continue;
      if (Math.abs(t.y - py) > 2.6) continue;
      if (Math.hypot(t.x - x, t.z - z) > R + t.r) continue;
      hits++;
      zap(t, P, "burst");
    }
    return hits;
  }
  function onBurst() {
    const pl = ctx.platypus;
    const dur = (pl && pl.scream ? pl.scream(1, true) : 0) || 0.8;
    if (!player.scripted) player.lock = Math.max(player.lock || 0, Math.min(dur, 0.6));
    later((pl && pl.screamTime) || 0.12, () => {
      A("scream", 1, true);
      FX("screamWave", player.x, player.y + 0.3, player.z, 1);
      FX("shockRing", player.x, player.z, 14, O.burst.radius, 0xff9ef0, player.y + 0.1);
      if (ctx.cinema) ctx.cinema.shake(0.03 + 0.02 * O.spectacle, 0.5);
      const hits = burst(player.x, player.z);
      if (tk.onBurst) { try { tk.onBurst(hits); } catch (e) { console.error(e); } }
    });
  }
  function enable(o) {
    o = o || {};
    const Z = Object.assign({}, O.zap, o.zap || {}), B = Object.assign({}, O.burst, o.burst || {});
    enOpt = { zap: Z, burst: B };
    O.burst.radius = B.radius; O.burst.power = B.power;
    const ab = ctx.abilities;
    ab.shoot.enable({ rate: Z.rate, range: Z.range, assist: Z.assist, muzzle: Z.muzzle || null, targets, auto: true });
    ab.shoot.onFire = onFire; ab.shoot.onEmpty = null;
    ab.scream.onStart = ab.scream.onCharge = ab.scream.onCancel = ab.scream.onFizzle = null;
    ab.scream.enable({ chargeTime: 0.2, minCharge: 0.05, cooldown: B.cooldown, tap: true, label: B.label });
    ab.scream.onRelease = onBurst;
    ab.targets = targets;
    enabled = true; hudOn = true; lastMeter = "";
    paintHud();
  }
  function disable() {
    const ab = ctx.abilities;
    if (enabled) {
      ab.shoot.disable(); ab.shoot.onFire = null;
      ab.scream.disable(); ab.scream.onRelease = null;
      if (ab.targets === targets) ab.targets = null;
    }
    enabled = false;
  }

  // =====================================================================================================
  // the turned platypie
  // =====================================================================================================
  function addPie(x, z, o) {
    o = o || {};
    const ci = freeCi.length ? freeCi.pop() : -1;
    const p = {
      ci, x, z, y: o.y !== undefined ? o.y : hAt(x, z), fixedY: o.y !== undefined, yaw: o.yaw || 0, size: o.size || 1,
      tint: o.tint === undefined ? null : o.tint, paint: o.paint === undefined ? null : o.paint,
      follow: o.follow === undefined ? (o.size || 1) <= 2 : !!o.follow, slot: -1, hx: x, hz: z,
      age: o.quiet ? 1 : -(o.delay || 0), hop: 0, hopV: 0, speed: 0, anim: "", cheerT: o.quiet ? 0 : 2.2 + Math.random(), wx: x, wz: z, wanderT: 0,
    };
    if (ci >= 0) { crowd.paint(ci, p.paint); crowd.hide(ci); }
    pies.push(p);
    assignSlots();
    return p;
  }
  function assignSlots() {
    let k = 0;
    for (let i = 0; i < pies.length; i++) { const p = pies[i]; p.slot = mode === "follow" && p.follow && k < O.followMax ? k++ : -1; }
  }
  function setAnim(p, name) { if (p.anim !== name && p.ci >= 0) { p.anim = name; crowd.anim(p.ci, name); } }
  function updatePies(dt) {
    let lead = null;
    const ordered = followers;
    ordered.length = 0;
    for (let i = 0; i < pies.length; i++) if (pies[i].slot >= 0) ordered.push(pies[i]);
    for (let i = 0; i < pies.length; i++) {
      const p = pies[i];
      p.age += dt;
      if (p.age < 0) continue;
      let sc = 1;
      if (p.age < 0.4) { const k = p.age / 0.4; sc = k < 0.6 ? lerp(0.05, 1.25, k / 0.6) : lerp(1.25, 1, (k - 0.6) / 0.4); if (p.age - dt < 0) { p.hopV = 3.2; setAnim(p, "cheer"); } }
      // the hop
      if (p.hopV !== 0 || p.hop > 0) { p.hop += p.hopV * dt; p.hopV -= 14 * dt; if (p.hop <= 0) { p.hop = 0; p.hopV = 0; } }
      if (cheerT > 0 || p.cheerT > 0) {
        if (p.cheerT > 0) p.cheerT -= dt;
        setAnim(p, "cheer");
        if (p.hop <= 0 && Math.random() < dt * 1.6) p.hopV = 2.6 + Math.random();
      } else if (p.slot >= 0) {
        // the conga: follow the one ahead (the first follows the player)
        const ahead = p.slot === 0 ? null : ordered[p.slot - 1];
        const lx = ahead ? ahead.x : player.x, lz = ahead ? ahead.z : player.z;
        const want = O.gap * (ahead ? (ahead.size + p.size) * 0.5 : 0.6 + p.size * 0.55);
        const dx = lx - p.x, dz = lz - p.z, d = Math.hypot(dx, dz);
        if (d > 28) { // left far behind (a respawn, a teleport): pop back in behind the leader
          p.x = lx - Math.sin(player.yaw) * want; p.z = lz - Math.cos(player.yaw) * want;
        } else if (d > want) {
          const sp = Math.min((d - want) * 4, 7.5);
          p.speed = sp;
          p.x += (dx / d) * sp * dt; p.z += (dz / d) * sp * dt;
          p.yaw += clamp(wrap(Math.atan2(dx, dz) - p.yaw), -8 * dt, 8 * dt);
        } else p.speed = 0;
        const w = world || ctx.world;
        if (w && w.confine) { pt.x = p.x; pt.z = p.z; w.confine(pt, 0.25 * p.size); p.x = pt.x; p.z = pt.z; }
        setAnim(p, p.speed > 3.4 ? "run" : p.speed > 0.25 ? "walk" : "idle");
      } else if (mode === "wander") {
        p.wanderT -= dt;
        if (p.wanderT <= 0) { p.wanderT = 2 + Math.random() * 3; const a = Math.random() * TAU, r = Math.random() * 3; p.wx = p.hx + Math.sin(a) * r; p.wz = p.hz + Math.cos(a) * r; }
        const dx = p.wx - p.x, dz = p.wz - p.z, d = Math.hypot(dx, dz);
        if (d > 0.2) { p.x += (dx / d) * 0.8 * dt; p.z += (dz / d) * 0.8 * dt; p.yaw += clamp(wrap(Math.atan2(dx, dz) - p.yaw), -4 * dt, 4 * dt); setAnim(p, "walk"); } else setAnim(p, "idle");
      } else {
        // cheer in place, facing the player now and then
        p.yaw += clamp(wrap(Math.atan2(player.x - p.x, player.z - p.z) - p.yaw), -1.5 * dt, 1.5 * dt);
        setAnim(p, (i + Math.floor(clock / 4)) % 3 === 0 ? "cheer" : "idle");
      }
      if (!p.fixedY) p.y = hAt(p.x, p.z);
      lead = p;
      if (p.ci >= 0) crowd.set(p.ci, p.x, p.y + p.hop, p.z, p.yaw, p.size * sc, p.tint);
    }
    void lead;
  }
  const followers = [];
  const platypie = {
    get list() { return pies; },
    mode(m) { if (m === "cheer" || m === "follow" || m === "wander") { mode = m; for (const p of pies) { p.hx = p.x; p.hz = p.z; } assignSlots(); } },
    get modeName() { return mode; },
    cheer(seconds) { cheerT = seconds === undefined ? 3 : seconds; for (const p of pies) p.hopV = 2 + Math.random() * 2; },
    gather(x, z, r) {
      r = r || 3;
      let ring = 0, inRing = 0, cap = 6;
      for (let i = 0; i < pies.length; i++) {
        const p = pies[i];
        if (p.size > 2.5) continue;           // the giants stay where they are
        const rr = r + ring * 1.7, a = (inRing / cap) * TAU + ring * 0.4;
        p.x = x + Math.sin(a) * rr; p.z = z + Math.cos(a) * rr; p.yaw = Math.atan2(x - p.x, z - p.z); p.hx = p.x; p.hz = p.z;
        if (++inRing >= cap) { inRing = 0; ring++; cap = Math.round(TAU * (r + ring * 1.7) / 1.5); }
      }
    },
    add(x, z, o) { return addPie(x, z, Object.assign({ quiet: true }, o || {})); },
  };

  // =====================================================================================================
  // the guide (the child always knows where the next one is)
  // =====================================================================================================
  function guide(on, o) {
    guideOn = !!on;
    guideFilter = (o && o.filter) || null;
    guideColor = (o && o.color) || 0xffe08a;
    guideT = 0;
    if (!guideOn) clearGuide();
  }
  function clearGuide() {
    if (guideH && guideH.remove) guideH.remove();
    guideH = null; guideTo = null;
    if (pingOn) { ui.setPing(null); pingOn = false; }
  }
  function updateGuide(dt) {
    if (!guideOn) return;
    guideT -= dt;
    if (guideT <= 0) {
      guideT = 0.25;
      let best = null, bd = 1e9;
      for (let i = 0; i < targets.length; i++) {
        const t = targets[i];
        if (!t.alive) continue;
        if (guideFilter && !guideFilter(t)) continue;
        const d = Math.hypot(t.x - player.x, t.z - player.z) + Math.abs(t.y - player.y) * 3;
        if (d < bd) { bd = d; best = t; }
      }
      guideTo = best;
      if (!best) { clearGuide(); return; }
    }
    const t = guideTo;
    if (!t) return;
    const by = t.y + t.aimY + 0.9 * t.size + 0.6;
    if (guideH && guideH.set) guideH.set(t.x, by, t.z);
    else guideH = FX("beacon", t.x, by, t.z, guideColor) || null;
    // the arrow only while it is off screen
    v2.set(t.x, t.y + t.aimY, t.z);
    if (ctx.project) ctx.project(v2, pr, 0);
    const off = !pr.visible;
    if (off && ctx.bearing) { ui.setPing(ctx.bearing(t.x, t.z), 1); pingOn = true; }
    else if (pingOn) { ui.setPing(null); pingOn = false; }
  }

  // =====================================================================================================
  // pawns: tiny figures that morph into tiny platypuses (one InstancedMesh, the morph in the vertex shader)
  // =====================================================================================================
  let pawns = null;
  const uTime = { value: 0 };
  if (O.pawnMax > 0) pawns = createPawns(O.pawnMax);
  function createPawns(max) {
    const RINGS = 7, SIDES = 5, ROW = SIDES + 1;
    // ring specs: [cx, cy, cz, rx, ry, colourSlot] for each shape, all along the same parameter s = 0..1.
    // colour slots: 0 = instance colour, 1 = instance colour darker (legs), 2 = skin / face, 3 = fixed dark
    const SHAPES = [
      // 0 person: feet -> head (vertical)
      [[0, 0.0, 0, 0.0, 0.0, 1], [0, 0.03, 0, 0.11, 0.07, 1], [0, 0.46, 0, 0.13, 0.08, 1], [0, 0.8, 0, 0.17, 0.1, 0], [0, 0.88, 0, 0.07, 0.06, 2], [0, 1.0, 0, 0.11, 0.1, 2], [0, 1.14, 0, 0.0, 0.0, 3]],
      // 1 beast on four legs: tail -> head, a hump of a body with a raised neck
      [[0, 0.45, -0.55, 0.0, 0.0, 1], [0, 0.5, -0.42, 0.12, 0.12, 0], [0, 0.55, -0.1, 0.2, 0.22, 0], [0, 0.6, 0.18, 0.17, 0.2, 0], [0, 0.8, 0.36, 0.08, 0.09, 0], [0, 0.98, 0.46, 0.1, 0.09, 2], [0, 0.98, 0.62, 0.0, 0.0, 3]],
      // 2 big furry biped (a yeti)
      [[0, 0.0, 0, 0.0, 0.0, 1], [0, 0.04, 0, 0.2, 0.15, 1], [0, 0.5, 0, 0.27, 0.2, 0], [0, 0.95, 0, 0.3, 0.2, 0], [0, 1.08, 0, 0.16, 0.14, 0], [0, 1.24, 0, 0.15, 0.14, 2], [0, 1.4, 0, 0.0, 0.0, 3]],
      // 3 serpent: a long low S
      [[0.15, 0.08, -0.9, 0.0, 0.0, 1], [-0.12, 0.1, -0.6, 0.07, 0.07, 0], [0.12, 0.12, -0.25, 0.09, 0.09, 0], [-0.1, 0.16, 0.1, 0.09, 0.09, 0], [0.08, 0.32, 0.35, 0.08, 0.08, 0], [0, 0.5, 0.48, 0.09, 0.08, 2], [0, 0.5, 0.66, 0.0, 0.0, 3]],
    ];
    // the little platypus they all become: tail -> bill (horizontal, low and flat)
    const PLAT = [[0, 0.1, -0.56, 0.0, 0.0, 0], [0, 0.11, -0.44, 0.15, 0.04, 0], [0, 0.15, -0.16, 0.17, 0.12, 0], [0, 0.15, 0.12, 0.15, 0.11, 0], [0, 0.16, 0.3, 0.1, 0.08, 0], [0, 0.14, 0.4, 0.09, 0.025, 3], [0, 0.14, 0.56, 0.06, 0.015, 3]];
    const nV = RINGS * ROW;
    const posA = [new Float32Array(nV * 3), new Float32Array(nV * 3), new Float32Array(nV * 3), new Float32Array(nV * 3)];
    const posB = new Float32Array(nV * 3), slotA = new Float32Array(nV), colB = new Float32Array(nV * 3);
    const cFur = new THREE.Color(0x6b4a30), cBelly = new THREE.Color(0xc9a77a), cBill = new THREE.Color(0x2c2a2e);
    const vertical = (sh) => sh === 0 || sh === 2;
    for (let r = 0; r < RINGS; r++) {
      for (let j = 0; j < ROW; j++) {
        const a = ((j % SIDES) / SIDES) * TAU, ca = Math.cos(a), sa = Math.sin(a), vi = r * ROW + j;
        for (let sh = 0; sh < 4; sh++) {
          const R = SHAPES[sh][r], P = posA[sh];
          if (vertical(sh)) { P[vi * 3] = R[0] + ca * R[3]; P[vi * 3 + 1] = R[1]; P[vi * 3 + 2] = R[2] + sa * R[4]; }
          else { P[vi * 3] = R[0] + ca * R[3]; P[vi * 3 + 1] = R[1] + sa * R[4]; P[vi * 3 + 2] = R[2]; }
        }
        slotA[vi] = SHAPES[0][r][5];
        const B = PLAT[r];
        posB[vi * 3] = B[0] + ca * B[3]; posB[vi * 3 + 1] = B[1] + sa * B[4]; posB[vi * 3 + 2] = B[2];
        const c = B[5] === 3 ? cBill : sa < -0.3 ? cBelly : cFur;
        colB[vi * 3] = c.r; colB[vi * 3 + 1] = c.g; colB[vi * 3 + 2] = c.b;
      }
    }
    const idx = [];
    for (let r = 0; r < RINGS - 1; r++) for (let j = 0; j < SIDES; j++) {
      const a = r * ROW + j, b = a + 1, c = a + ROW, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    const geo = new THREE.BufferGeometry();
    geo.setIndex(idx);
    geo.setAttribute("position", new THREE.BufferAttribute(posB, 3));
    geo.computeVertexNormals();
    geo.setAttribute("aNB", new THREE.BufferAttribute(geo.attributes.normal.array.slice(), 3));
    geo.setAttribute("position", new THREE.BufferAttribute(posA[0], 3));
    geo.setAttribute("aP1", new THREE.BufferAttribute(posA[1], 3));
    geo.setAttribute("aP2", new THREE.BufferAttribute(posA[2], 3));
    geo.setAttribute("aP3", new THREE.BufferAttribute(posA[3], 3));
    geo.setAttribute("aB", new THREE.BufferAttribute(posB, 3));
    geo.setAttribute("aSlot", new THREE.BufferAttribute(slotA, 1));
    geo.setAttribute("aColB", new THREE.BufferAttribute(colB, 3));
    geo.computeVertexNormals();
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    // per instance: x = turn start time (-1 never), y = shape
    const inst = new Float32Array(max * 2);
    for (let i = 0; i < max; i++) { inst[i * 2] = -1; inst[i * 2 + 1] = 0; }
    const aInst = new THREE.InstancedBufferAttribute(inst, 2);
    aInst.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute("aPawn", aInst);
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uPTime = uTime;
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nattribute vec3 aP1; attribute vec3 aP2; attribute vec3 aP3; attribute vec3 aB; attribute vec3 aNB; attribute float aSlot; attribute vec3 aColB; attribute vec2 aPawn;\nuniform float uPTime; varying vec3 vPCol;")
        // three's Lambert vertex shader runs color_vertex before beginnormal_vertex / begin_vertex: pk is made here
        .replace("#include <color_vertex>", [
          "#include <color_vertex>",
          "float pk = aPawn.x < 0.0 ? 0.0 : clamp((uPTime - aPawn.x) / 0.55, 0.0, 1.0);",
          "pk = pk * pk * (3.0 - 2.0 * pk);",
          "vec3 ic = vec3(1.0);",
          "#ifdef USE_INSTANCING_COLOR\n ic = instanceColor.rgb;\n#endif",
          "vec3 ca = aSlot < 0.5 ? ic : aSlot < 1.5 ? ic * 0.45 : aSlot < 2.5 ? vec3(0.86, 0.66, 0.5) : vec3(0.15);",
          "vPCol = mix(ca, aColB, pk);",
        ].join("\n"))
        .replace("#include <beginnormal_vertex>", "vec3 objectNormal = normalize(mix(normal, aNB, pk));\n#ifdef USE_TANGENT\nvec3 objectTangent = vec3(tangent.xyz);\n#endif")
        .replace("#include <begin_vertex>", [
          "vec3 pa = aPawn.y < 0.5 ? position : aPawn.y < 1.5 ? aP1 : aPawn.y < 2.5 ? aP2 : aP3;",
          "vec3 transformed = mix(pa, aB, pk) * (1.0 + 0.55 * sin(pk * 3.14159));",
          "transformed.y += 0.35 * sin(pk * 3.14159);",
        ].join("\n"));
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vPCol;")
        .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb = vPCol;\n");
    };
    mat.customProgramCacheKey = () => "tk-pawns-1";
    const mesh = new THREE.InstancedMesh(geo, mat, max);
    mesh.name = "tkPawns";
    mesh.frustumCulled = false;
    mesh.castShadow = false; mesh.receiveShadow = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const M = mesh.instanceMatrix.array;
    for (let i = 0; i < max; i++) { M.fill(0, i * 16, i * 16 + 16); M[i * 16 + 15] = 1; }
    const col = new THREE.Color();
    for (let i = 0; i < max; i++) mesh.setColorAt(i, col.set(0x6aa0e0));
    mesh.count = 0;
    group.add(mesh);
    let hi = 0, dM = false, dI = false, dC = false;
    const P = {
      mesh, max,
      get count() { return hi; },
      set(i, x, y, z, yaw, scale, colorHex, shape) {
        if (i < 0 || i >= max) return;
        const o = i * 16, s = scale === undefined ? 1 : scale, c = Math.cos(yaw || 0) * s, sn = Math.sin(yaw || 0) * s;
        M[o] = c; M[o + 1] = 0; M[o + 2] = -sn; M[o + 3] = 0; M[o + 4] = 0; M[o + 5] = s; M[o + 6] = 0; M[o + 7] = 0;
        M[o + 8] = sn; M[o + 9] = 0; M[o + 10] = c; M[o + 11] = 0; M[o + 12] = x; M[o + 13] = y; M[o + 14] = z; M[o + 15] = 1;
        dM = true;
        if (colorHex !== undefined && colorHex !== null) { mesh.setColorAt(i, col.set(colorHex)); dC = true; }
        if (shape !== undefined) { inst[i * 2 + 1] = shape | 0; dI = true; }
        if (i >= hi) hi = i + 1;
      },
      hide(i) { if (i < 0 || i >= max) return; M.fill(0, i * 16, i * 16 + 16); M[i * 16 + 15] = 1; dM = true; },
      turn(i, delay) { if (i < 0 || i >= max || inst[i * 2] >= 0) return; inst[i * 2] = uTime.value + (delay || 0); dI = true; },
      unturn(i) { if (i < 0 || i >= max) return; inst[i * 2] = -1; dI = true; },
      turned(i) { return i >= 0 && i < max && inst[i * 2] >= 0; },
      // a wave from (cx, cz) outward over `spread` seconds
      turnRange(i0, i1, cx, cz, spread) {
        let far = 0.001;
        for (let i = i0; i < i1; i++) { const o = i * 16; far = Math.max(far, Math.hypot(M[o + 12] - cx, M[o + 14] - cz)); }
        for (let i = i0; i < i1; i++) { const o = i * 16; P.turn(i, (spread || 0) * (Math.hypot(M[o + 12] - cx, M[o + 14] - cz) / far)); }
      },
      commit() {
        if (dM) { mesh.instanceMatrix.needsUpdate = true; dM = false; }
        if (dI) { aInst.needsUpdate = true; dI = false; }
        if (dC && mesh.instanceColor) { mesh.instanceColor.needsUpdate = true; dC = false; }
        mesh.count = hi;
      },
      reset() { for (let i = 0; i < max; i++) { M.fill(0, i * 16, i * 16 + 16); M[i * 16 + 15] = 1; inst[i * 2] = -1; } hi = 0; dM = dI = true; },
      triangles: idx.length / 3,
    };
    return P;
  }

  // =====================================================================================================
  // morphs: a sphere (or a star cloud) that becomes a platypus (M3 Earth + Moon, M5 the universe)
  // =====================================================================================================
  const RING = [0, 0, 0, 0, 0], SURF = [0, 0, 0, 0, 0];
  // a point on a platypus of length ~1.06 (tail -0.5 .. bill 0.56), th around the body (PI/2 = the spine)
  function platPoint(z, th, out) {
    if (z <= 0.374) { platypusSurface(z, th, 0, SURF); out[0] = SURF[0]; out[1] = SURF[1]; out[2] = z; return out; }
    platypusBodyRing(0.374, RING);
    const s = (z - 0.374) / (0.56 - 0.374);
    let w = lerp(RING[1] * 0.85, 0.1, sstep(0, 0.4, s));
    if (s > 0.7) w *= Math.sqrt(Math.max(0, 1 - Math.pow((s - 0.7) / 0.3, 2)));
    const h = lerp(RING[3] * 0.5, 0.022, sstep(0, 0.35, s)) * (s > 0.85 ? Math.sqrt(Math.max(0, 1 - Math.pow((s - 0.85) / 0.15, 2))) : 1);
    const cy = lerp(RING[2], RING[2] - 0.02, s);
    const c = Math.cos(th), sn = Math.sin(th);
    out[0] = w * Math.sign(c) * Math.pow(Math.abs(c), 0.6); out[1] = cy + h * Math.sign(sn) * Math.pow(Math.abs(sn), 0.6); out[2] = z;
    return out;
  }
  // curl the body around +Y (a sleeping cat), centre it, scale it
  function curlPoint(p, scale, curl, out) {
    const z = p[2] - 0.03, x = p[0], y = p[1] - 0.12;
    if (curl > 1e-3) {
      const Rc = 0.53 / curl, a = z / Rc;
      out[0] = ((Rc + x) * Math.cos(a) - Rc) * scale; out[2] = (Rc + x) * Math.sin(a) * scale;
    } else { out[0] = x * scale; out[2] = z * scale; }
    out[1] = y * scale;
    return out;
  }
  function createMorph(o) {
    o = o || {};
    const kind = o.kind === "points" ? "points" : "sphere";
    const R = o.radius || 5, curl = o.curl === undefined ? 1 : o.curl;
    const scale = (R * 2.5) / 1.06;
    const cA = new THREE.Color(), cB = new THREE.Color();
    const furHex = o.colorB === undefined ? 0x6b4a30 : o.colorB;
    const uK = { value: 0 }, uT = { value: 0 }, uBlink = { value: 0 };
    const P0 = [0, 0, 0], P1 = [0, 0, 0];
    let mesh;
    if (kind === "sphere") {
      const S = Math.max(16, o.segments || 96), NU = S, NV = Math.max(8, S >> 1), ROW = NU + 1;
      const n = (NV + 1) * ROW;
      const pa = new Float32Array(n * 3), pb = new Float32Array(n * 3), ca = new Float32Array(n * 3), cb = new Float32Array(n * 3), eye = new Float32Array(n);
      for (let v = 0; v <= NV; v++) {
        const phi = (v / NV) * PI, sp = Math.sin(phi), cp = Math.cos(phi);
        for (let u = 0; u <= NU; u++) {
          const lon = (u / NU) * TAU, i = v * ROW + u;
          const nx = sp * Math.sin(lon), ny = cp, nz = sp * Math.cos(lon);
          pa[i * 3] = nx * R; pa[i * 3 + 1] = ny * R; pa[i * 3 + 2] = nz * R;
          cA.set(typeof o.colorA === "function" ? o.colorA(nx, ny, nz) : o.colorA === undefined ? 0x4a8adf : o.colorA);
          ca[i * 3] = cA.r; ca[i * 3 + 1] = cA.g; ca[i * 3 + 2] = cA.b;
          // the same vertex on the platypus: v runs bill tip (north pole) -> tail tip (south pole), lon around the body
          const z = lerp(0.56, -0.5, v / NV), th = -PI / 2 + (u / NU) * TAU;
          platPoint(z, th, P0); curlPoint(P0, scale, curl, P1);
          pb[i * 3] = P1[0]; pb[i * 3 + 1] = P1[1]; pb[i * 3 + 2] = P1[2];
          const belly = Math.sin(th) < -0.35 && z < 0.37;
          cB.set(z > 0.374 ? 0x2c2a2e : belly ? 0xc9a77a : z < -0.26 ? 0x4a3222 : furHex);
          // the eyes: two dark spots on the head
          const eyeOn = z > 0.27 && z < 0.325 && Math.abs(Math.abs(wrap(th - PI / 2)) - 0.72) < 0.17;
          if (eyeOn) cB.set(0x101010);
          eye[i] = eyeOn ? 1 : 0;
          cb[i * 3] = cB.r; cb[i * 3 + 1] = cB.g; cb[i * 3 + 2] = cB.b;
        }
      }
      const idx = [];
      for (let v = 0; v < NV; v++) for (let u = 0; u < NU; u++) { const a = v * ROW + u, b = a + 1, c = a + ROW, d = c + 1; idx.push(a, c, b, b, c, d); }
      const geo = new THREE.BufferGeometry();
      geo.setIndex(idx);
      geo.setAttribute("position", new THREE.BufferAttribute(pb, 3));
      geo.computeVertexNormals();
      const nb = geo.attributes.normal.array.slice();
      geo.setAttribute("position", new THREE.BufferAttribute(pa, 3));
      geo.computeVertexNormals();
      geo.setAttribute("aB", new THREE.BufferAttribute(pb, 3));
      geo.setAttribute("aNB", new THREE.BufferAttribute(nb, 3));
      geo.setAttribute("color", new THREE.BufferAttribute(ca, 3));
      geo.setAttribute("aColB", new THREE.BufferAttribute(cb, 3));
      geo.setAttribute("aEye", new THREE.BufferAttribute(eye, 1));
      geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), R * 3);
      const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0 });
      cB.set(furHex);
      const fur = new THREE.Vector3(cB.r, cB.g, cB.b);
      mat.onBeforeCompile = (sh) => {
        sh.uniforms.uMK = uK; sh.uniforms.uMT = uT; sh.uniforms.uBlink = uBlink; sh.uniforms.uFur = { value: fur };
        sh.vertexShader = sh.vertexShader
          .replace("#include <common>", "#include <common>\nattribute vec3 aB; attribute vec3 aNB; attribute vec3 aColB; attribute float aEye; uniform float uMK; uniform float uMT; uniform float uBlink; uniform vec3 uFur;")
          .replace("#include <beginnormal_vertex>", "vec3 objectNormal = normalize(mix(normal, aNB, uMK));\n#ifdef USE_TANGENT\nvec3 objectTangent = vec3(tangent.xyz);\n#endif")
          .replace("#include <begin_vertex>", [
            "float mw = 4.0 * uMK * (1.0 - uMK);",
            "vec3 transformed = mix(position, aB, uMK);",
            "transformed += normalize(position + 1e-4) * mw * " + (R * 0.08).toFixed(4) + " * sin(position.y * 2.1 / " + R.toFixed(3) + " * 3.0 + uMT * 3.0) * sin(position.x * 1.7 / " + R.toFixed(3) + " * 3.0 - uMT * 2.0);",
          ].join("\n"))
          .replace("#include <color_vertex>", "#include <color_vertex>\nvColor.rgb = mix(vColor.rgb, mix(aColB, uFur, uBlink * aEye), uMK);");
      };
      mat.customProgramCacheKey = () => "tk-morph-sphere-1";
      mesh = new THREE.Mesh(geo, mat);
      // no shadow casting: the depth pass would draw the un-morphed sphere
      mesh.castShadow = false; mesh.receiveShadow = true;
    } else {
      const N = Math.max(100, o.count || 40000);
      const pa = new Float32Array(N * 3), pb = new Float32Array(N * 3), ca = new Float32Array(N * 3), cb = new Float32Array(N * 3), rnd = new Float32Array(N);
      for (let i = 0; i < N; i++) {
        // A: a fat random cloud (more in the middle)
        const u = Math.random() * 2 - 1, a = Math.random() * TAU, rr = R * Math.pow(Math.random(), 0.6), s = Math.sqrt(1 - u * u);
        pa[i * 3] = Math.cos(a) * s * rr * 1.6; pa[i * 3 + 1] = u * rr * 0.9; pa[i * 3 + 2] = Math.sin(a) * s * rr * 1.6;
        // B: a point on the platypus' skin (area-ish weighting: the bill and the tail get fewer)
        const z = lerp(-0.5, 0.56, Math.pow(Math.random(), 0.92)), th = Math.random() * TAU;
        platPoint(z, th, P0); curlPoint(P0, scale, curl, P1);
        const jit = R * 0.012;
        pb[i * 3] = P1[0] + (Math.random() - 0.5) * jit; pb[i * 3 + 1] = P1[1] + (Math.random() - 0.5) * jit; pb[i * 3 + 2] = P1[2] + (Math.random() - 0.5) * jit;
        const t = Math.random();
        cA.set(typeof o.colorA === "function" ? o.colorA(t) : o.colorA === undefined ? (t < 0.6 ? 0xffffff : t < 0.8 ? 0xaccaff : 0xffe0a8) : o.colorA);
        ca[i * 3] = cA.r; ca[i * 3 + 1] = cA.g; ca[i * 3 + 2] = cA.b;
        const eyeOn = z > 0.27 && z < 0.33 && Math.abs(Math.abs(wrap(th - PI / 2)) - 0.72) < 0.2;
        cB.set(eyeOn ? 0xffffff : z > 0.374 ? 0x8fc8ff : o.colorB === undefined ? 0xffc070 : o.colorB);
        cb[i * 3] = cB.r; cb[i * 3 + 1] = cB.g; cb[i * 3 + 2] = cB.b;
        rnd[i] = eyeOn ? -1 : Math.random();
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(pa, 3));
      geo.setAttribute("aB", new THREE.BufferAttribute(pb, 3));
      geo.setAttribute("aCA", new THREE.BufferAttribute(ca, 3));
      geo.setAttribute("aCB", new THREE.BufferAttribute(cb, 3));
      geo.setAttribute("aR", new THREE.BufferAttribute(rnd, 1));
      geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), R * 4);
      const mat = new THREE.ShaderMaterial({
        uniforms: { uMK: uK, uMT: uT, uBlink, uSize: { value: o.size || Math.max(1.5, R * 0.012) * 60 }, uPx: { value: (typeof window !== "undefined" && window.devicePixelRatio) || 1 } },
        vertexShader: [
          "attribute vec3 aB; attribute vec3 aCA; attribute vec3 aCB; attribute float aR;",
          "uniform float uMK; uniform float uMT; uniform float uBlink; uniform float uSize; uniform float uPx;",
          "varying vec3 vC; varying float vA;",
          "void main() {",
          "  float k = clamp(uMK * 1.25 - abs(aR) * 0.25, 0.0, 1.0); k = k * k * (3.0 - 2.0 * k);",
          "  vec3 p = mix(position, aB, k);",
          "  float sw = (1.0 - k) * 0.25;",
          "  p.xz = mat2(cos(sw), -sin(sw), sin(sw), cos(sw)) * p.xz;",
          "  vec4 mv = modelViewMatrix * vec4(p, 1.0);",
          "  gl_Position = projectionMatrix * mv;",
          "  float tw = 0.65 + 0.35 * sin(uMT * (1.5 + abs(aR) * 3.0) + abs(aR) * 40.0);",
          "  float eye = aR < 0.0 ? (1.0 - uBlink) : 1.0;",
          "  gl_PointSize = clamp(uSize * uPx * (0.6 + 0.4 * k) / max(1.0, -mv.z) * 10.0, 1.0, 12.0 * uPx);",
          "  vC = mix(aCA, aCB, k) * tw; vA = eye * (0.55 + 0.45 * k);",
          "}",
        ].join("\n"),
        fragmentShader: [
          "varying vec3 vC; varying float vA;",
          "void main() { vec2 d = gl_PointCoord - 0.5; float r = dot(d, d); if (r > 0.25) discard; gl_FragColor = vec4(vC, vA * (1.0 - r * 4.0)); }",
        ].join("\n"),
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      });
      mesh = new THREE.Points(geo, mat);
    }
    mesh.frustumCulled = false;
    mesh.name = "tkMorph-" + kind;
    let blinkT = 2.5 + Math.random() * 2, bT = 0;
    return {
      mesh,
      get k() { return uK.value; },
      set(k) { uK.value = clamp(+k || 0, 0, 1); },
      blink() { bT = 0.2; },
      update(dt) {
        uT.value += dt;
        if (uK.value > 0.95) { blinkT -= dt; if (blinkT <= 0) { blinkT = 2.5 + Math.random() * 3; bT = 0.2; } }
        if (bT > 0) { bT -= dt; uBlink.value = Math.sin(clamp(1 - bT / 0.2, 0, 1) * PI); } else uBlink.value = 0;
      },
      dispose() { mesh.geometry.dispose(); mesh.material.dispose(); },
    };
  }

  // =====================================================================================================
  // per frame / reset / state
  // =====================================================================================================
  function update(dt, time) {
    clock += dt;
    uTime.value += dt;
    for (let i = 0; i < queue.length; i++) { const q = queue[i]; q.t -= dt; if (q.t <= 0) { queue.splice(i, 1); i--; q.fn(); } }
    for (let i = 0; i < targets.length; i++) {
      const t = targets[i];
      if (t.ref && t.alive) { t.x = t.ref.x; t.z = t.ref.z; if (typeof t.ref.y === "number") t.y = t.ref.y; }
      if (t.flash > 0) t.flash = Math.max(0, t.flash - dt * 5);
    }
    for (let i = shrink.length - 1; i >= 0; i--) {
      const s = shrink[i];
      s.t += dt / 0.25;
      if (s.t >= 1) { s.obj.visible = false; s.obj.scale.setScalar(s.s0); shrink.splice(i, 1); continue; }
      s.obj.scale.setScalar(s.s0 * (1 - s.t));
    }
    if (cheerT > 0) cheerT -= dt;
    updatePies(dt);
    crowd.update(dt, time);
    crowd.commit();
    if (pawns) pawns.commit();
    updateGuide(dt);
  }
  function reset() {
    queue.length = 0;
    for (const s of shrink) { s.obj.scale.setScalar(s.s0); }
    shrink.length = 0;
    for (const t of targets) if (t.obj) { t.obj.visible = true; }
    targets.length = 0;
    for (const p of pies) if (p.ci >= 0) { crowd.hide(p.ci); freeCi.push(p.ci); }
    pies.length = 0; followers.length = 0;
    crowd.commit();
    if (pawns) { pawns.reset(); pawns.commit(); }
    turned = 0; allFired = false; cheerT = 0; mode = "follow"; lastMeter = ""; hudOn = false;
    O.burst.radius = (opts.burst && opts.burst.radius) || 6; O.burst.power = (opts.burst && opts.burst.power) || 3;
    guide(false);
  }
  function state() {
    let f = 0;
    for (const p of pies) if (p.slot >= 0) f++;
    const sc = ctx.abilities && ctx.abilities.scream;
    return { turned, total: total(), burstReady: !!(sc && sc.on && sc.cooldownLeft <= 0), targets: liveCount(), pies: pies.length, following: f, enabled };
  }

  const tk = {
    group, crowd, platypie, pawns,
    get targets() { return targets; },
    get turned() { return turned; },
    get total() { return total(); },
    set total(v) { O.total = Math.max(0, v | 0); lastMeter = ""; paintHud(); },
    get opts() { return O; },
    setWorld(w) { world = w || null; },
    addTarget, enable, disable, zap, turn, guide, createMorph, update, reset, state,
    burst(x, z, power, y) { return burst(x, z, power, y); },
    // the meter on screen without the weapons (cutscenes): true / false
    showMeter(on) { hudOn = !!on; lastMeter = ""; if (hudOn) paintHud(); else { if (O.meter) ui.setExcitement(null); if (O.army) ui.setArmy(null); } },
    onAllTurned: null, onTurn: null, onZap: null, onBurst: null,
  };
  return tk;
}
