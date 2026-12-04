// arena-combat.js - THE ARENA's PvP: the fixed attacks, the 4 move slots, victim-confirmed hits, KO poofs and respawns,
// safe pads, the training dummies (ARENA.md A6 "Health and knock-outs", A7.1-A7.3). Owner: GAMEPLAY.
//
// HIT AUTHORITY: the VICTIM decides (A7.3). The attacker plays its swing at once and, at the model's hit time, picks the
// victims from its own view and publishes ONE event { k: "hit", a, to: [pid...<=8], p: [x, z], d: [dx, dz] } (or
// { k: "shot", o, d, to } for the foam blaster). It never changes anybody's hearts: it shows a small "tap" spark. Each
// victim's client checks the event (checkHit below, pure and unit-tested by tools/arena-harness.html), applies damage,
// knock-back and status TO ITSELF, and publishes { k: "ow", by, a } (its new hp travels in the state); at 0 hearts it
// publishes { k: "ko", by }. Hit points are counted in HALF-hearts (state.hp 0..12).
//
// createArenaCombat(ctx, o) -> combat. Uses ctx.player / platypus / health / abilities / ui / fx / audio / floorAt /
// input / music (all optional except player + platypus: the harness passes stubs). o = {
//   world,                  // arena-world (padAt, inPool, farthestPad, dummies, hitDummy) or a stub
//   sound,                  // arena-sound (or null)
//   emit(ev) -> seq,        // publish an event in my state (net.event); dirty() = hp / ko changed (net.dirty)
//   dirty(),
//   myPid() -> pid,
//   targets() -> [{ pid, x, y, z, alive, targetable, r }],     // the live remote players (arena-remote), my view
//   attacker(peerOrRelayId) -> { live, bt, look, holdsWig, pid, name } | null    // for checkHit (from the peer's state)
//   posOf(pid, out) -> bool  // a player's current position in my view (remote sample, or me)
//   nameOf(pid) -> string,  onFeed(byPid, victimPid) (kill feed),  ringHat() (my alarm hat rings: cosmetics handle.ring())
//   reduceFlashes() -> bool, flying() -> bool, busy() -> bool (build mode / a panel: no attacks), hint(text)
// }
// combat.enter({ bt, look, moves }), exit(), update(dt), onAction(name) -> bool, perform(id, targetPid?) -> bool,
// onEvent(peer, ev), onWigHit(throwerPid, x, z, dx, dz) (arena-wig: my own simulation saw the wig hit me),
// respawn(reason) (fell / lava: no KO counted), canAttack(), animString(locoChar, extraFlags) -> "LASTFVV",
// hp, max, ko, flags(), statuses, setMoves(ids), setLook(look), bonks (Map pid -> KOs this session), state()
import { ALL, ATTACKS, MOVES, unlocked, maxHalf, cleanMoves, beaten, packAnim, FLAG } from "./arena-moves.js";

export const LAG = 3.6;            // range allowance: 1.2 m + 0.3 s x 8 m/s (A7.3)
export const RANGE = { sting: 1.8, slap: 1.6, pulse: 7, potion: 1.8, scream: 6, blaster: 0.8, wig: 0.7, ring: 5, laser: 0.6, rocket: 2, magnet: 5 };
export const SCREAM_SPEED = 12;    // m/s, the ring's front
export const AIR_DODGE = 0.35;     // a victim this high above its floor when the ring / beam passes dodges it

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrap = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };

// distance from (px, pz) to the segment from (ax, az) along the unit (dx, dz) for len metres
export function segDist(px, pz, ax, az, dx, dz, len) {
  const l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l;
  const t = clamp((px - ax) * ux + (pz - az) * uz, 0, len);
  return Math.hypot(px - (ax + ux * t), pz - (az + uz * t));
}

// per-attacker (per CONNECTION) memory for checkHit
export function createHitMemo() { return { lastAt: Object.create(null), fails: [], ignoreUntil: 0 }; }
// the victim's global limit: at most 6 accepted hits per second from everyone together
export function createHitGate() { return { at: new Float64Array(6).fill(-1e12), i: 0 }; }

// A7.3 victim-side validation (PURE). ev = the event; att = { live, bt, look, holdsWig, ko }; me = { pid, x, z, air
// (metres above my floor), invuln, safe (I am on a pad), ko, inPool, safeAt(x, z) -> bool }; now = ms.
// Returns "ok" or the reason. Failures that count toward the 10-in-30-s ignore: locked, fast, far, dry, bad.
const COUNTS = { locked: 1, fast: 1, far: 1, dry: 1, bad: 1 };
export function checkHit(ev, att, me, now, memo, gate) {
  let r = checkHit0(ev, att, me, now, memo, gate);
  if (COUNTS[r] && memo) {
    const f = memo.fails; f.push(now); while (f.length && now - f[0] > 30000) f.shift();
    if (f.length >= 10) { memo.ignoreUntil = now + 60000; f.length = 0; }
  }
  if (r === "ok" && memo) {
    memo.lastAt[ev.a] = now;
    if (gate) { gate.at[gate.i] = now; gate.i = (gate.i + 1) % gate.at.length; }
  }
  return r;
}
function checkHit0(ev, att, me, now, memo, gate) {
  if (!ev || typeof ev.a !== "string" || !ALL[ev.a]) return "bad";
  const isShot = ev.k === "shot";
  if (isShot) { if (ev.to !== me.pid) return "notme"; }
  else if (!Array.isArray(ev.to) || ev.to.indexOf(me.pid) < 0) return "notme";
  if (memo && memo.ignoreUntil > now) return "ignored";
  if (!att || !att.live) return "dead";
  if (att.ko) return "dead";
  if (!unlocked(ev.a, att.bt, att.look, att.holdsWig)) return "locked";
  const cd = ALL[ev.a].cd || 0;
  if (memo && memo.lastAt[ev.a] !== undefined && now - memo.lastAt[ev.a] < 800 * cd) return "fast";
  if (me.ko) return "ko";
  if (me.invuln) return "invuln";
  if (me.safe) return "safe";
  const p = isShot ? ev.o : ev.p;
  if (!Array.isArray(p) || p.length < 2) return "bad";
  const px = +p[0], pz = isShot ? +p[2] : +p[1];
  if (!Number.isFinite(px) || !Number.isFinite(pz)) return "bad";
  if (!isShot && me.safeAt && ev.a !== "potion" && ev.a !== "rocket" && me.safeAt(px, pz)) return "safe";
  const range = RANGE[ev.a] === undefined ? 2 : RANGE[ev.a];
  let dist;
  if (isShot || ev.a === "laser") {
    const d = Array.isArray(ev.d) ? ev.d : null;
    if (!d || !Number.isFinite(+d[0]) || !Number.isFinite(+d[1])) return "bad";
    dist = segDist(me.x, me.z, px, pz, +d[0], +d[1], isShot ? ALL.blaster.range : ALL.laser.range);
  } else dist = Math.hypot(me.x - px, me.z - pz);
  if (dist > range + LAG) return "far";
  if (ev.a === "pulse" && !me.inPool) return "dry";
  if (gate) { let n = 0; for (let i = 0; i < gate.at.length; i++) if (now - gate.at[i] < 1000) n++; if (n >= gate.at.length) return "flood"; }
  return "ok";
}

// A8.7 the victim's jumpscare rules (PURE). o = { fromIsBoss, toMe, settingOn, blockedBoss, lastScareMs, inRoomMs,
// visible, panelOpen, ko, now } -> bool
export function jumpscareOk(o) {
  if (!o || !o.fromIsBoss || !o.toMe || !o.settingOn || o.blockedBoss) return false;
  if (o.lastScareMs && o.now - o.lastScareMs < 60000) return false;
  if (!(o.inRoomMs >= 60000)) return false;
  if (!o.visible || o.panelOpen || o.ko) return false;
  return true;
}

// what a move does to its victim (half-hearts, m/s knock away from p, statuses in seconds)
export const EFFECT = {
  sting: { dmg: 2, venom: 1.5 }, pulse: { dmg: 2, stun: 0.8 }, slap: { dmg: 2, knock: 5, down: 0.5 },
  potion: { dmg: 0, plush: 3 }, scream: { dmg: 2, knock: 6 }, blaster: { dmg: 1, knock: 0.8 }, wig: { dmg: 2, knock: 4 },
  ring: { dmg: 0, hop: 4.2 }, laser: { dmg: 2, knock: 1.5 }, rocket: { dmg: 2, knock: 3 }, magnet: { dmg: 0, pull: 2 },
};

export function createArenaCombat(ctx, o) {
  o = o || {};
  const THREE = ctx.THREE;
  const player = ctx.player, platypus = ctx.platypus, ui = ctx.ui || null, fx = ctx.fx || null, audio = ctx.audio || null;
  const W = o.world || {};
  const snd = o.sound || null;
  const nowMs = o.now || (() => (typeof performance !== "undefined" ? performance.now() : Date.now()));
  function sfx(name, a, b, c) { const fn = audio && audio[name]; return typeof fn === "function" ? fn.call(audio, a, b, c) : undefined; }
  function asnd(name, a, b) { const fn = snd && snd[name]; return typeof fn === "function" ? fn.call(snd, a, b) : undefined; }
  function vfx(name, a, b, c, d, f, g) { const fn = fx && fx[name]; return typeof fn === "function" ? fn.call(fx, a, b, c, d, f, g) : undefined; }
  const hint = (t, s) => { if (o.hint) o.hint(t); else if (ui && ui.hint) ui.hint(t, s || 2.2); };
  const floorAt = (x, z) => (typeof ctx.floorAt === "function" ? ctx.floorAt(x, z) : W.heightAt ? W.heightAt(x, z) : 0);
  const myPid = () => (o.myPid ? o.myPid() : "");
  const emit = (ev) => (o.emit ? o.emit(ev) : 0);
  const dirty = () => { if (o.dirty) o.dirty(); };
  const T = (x, y, z) => { v0.set(x, y, z); return v0; };
  const v0 = THREE ? new THREE.Vector3() : { set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } };
  const v1 = THREE ? new THREE.Vector3() : { set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } };
  const tmpP = { x: 0, y: 0, z: 0 };

  // ---------------------------------------------------------------- my state
  let bt = "", look = {}, moves = [], hp = 10, max = 10, ko = false, koT = 0, koBy = "", koPhase = 0, enabled = false;
  let invT = 0, venomT = 0, stunT = 0, downT = 0, plushT = 0, sprintT = 0, vanishT = 0, senseT = 0, heat = 0;
  let shotChar = "-", shotSeq = 0, potionRecharge = 0, ammoRefill = 0, lastPadHint = -10, plushScaled = false;
  let rocketT = 0, rocketX = 0, rocketZ = 0, savedDampAir = 7, baseSpeed = 3, stepSqueakT = 0;
  const cds = Object.create(null);
  const memos = new Map();            // attacker relay id -> memo
  const gate = createHitGate();
  const bonks = new Map();            // pid -> KOs this session (shown as "bonks", never saved)
  const timers = [];                  // { t, fn } on the combat clock (cleared on exit)
  let clock = 0;
  const later = (s, fn) => { timers.push({ t: clock + s, fn }); };
  // rewind history: 40 samples at 10 Hz (4 s)
  const HN = 40, hist = []; for (let i = 0; i < HN; i++) hist.push({ t: -99, x: 0, y: 0, z: 0, yaw: 0, hp: 0 });
  let histI = 0, histT = 0;
  // pending scream rings (victim side): { at, attPid, px, pz, relay }
  const screams = [];
  // the plush-potion flasks in flight (visual, 2)
  const flaskGroup = THREE ? new THREE.Group() : null;
  const flasks = [];
  if (THREE) {
    flaskGroup.name = "arenaFlasks";
    const fg = new THREE.SphereGeometry(0.11, 10, 8), fm = new THREE.MeshStandardMaterial({ color: 0x8dffc0, emissive: 0x2a9a60, emissiveIntensity: 0.6, roughness: 0.3, transparent: true, opacity: 0.9 });
    for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(fg, fm); m.visible = false; m.name = "arenaFlask" + i; flaskGroup.add(m); flasks.push({ m, on: false, t: 0, dur: 1, ax: 0, ay: 0, az: 0, bx: 0, by: 0, bz: 0, apex: 1, mine: false, pids: null }); }
  }
  // targets for ctx.abilities (aim assist): remote players + dummies, reused objects
  const abTargets = [];
  const dummyT = (W.dummies || []).map((d, i) => ({ dummy: i, pid: "", x: d.x, y: 0, z: d.z, r: d.r || 0.35, alive: true, targetable: true }));

  // ---------------------------------------------------------------- helpers
  const onPad = (x, z) => (W.padAt ? W.padAt(x, z) >= 0 : false);
  const inPool = (x, z) => (W.inPool ? W.inPool(x, z) : false);
  const air = () => Math.max(0, player.y - floorAt(player.x, player.z));
  function canAttack(quiet) {
    if (!enabled || ko || plushT > 0 || stunT > 0 || downT > 0 || !player.enabled) return false;
    if (o.busy && o.busy()) return false;
    if (onPad(player.x, player.z)) {
      if (!quiet && clock - lastPadHint > 3) { lastPadHint = clock; hint("No fighting on the blue SAFE circles!"); }
      return false;
    }
    return true;
  }
  function shot(ch) { shotChar = ch; shotSeq = (shotSeq + 1) % 36; }
  function endVanish() { if (vanishT > 0) { vanishT = 0; asnd("reappear"); } }
  function remote() { const t = o.targets ? o.targets() : null; return t || []; }
  // the players (and dummies) in a cone in front of me / around me / in the pool
  function pick(range, coneDeg, from, out) {
    out.length = 0;
    const cx = player.x + Math.sin(player.yaw) * from, cz = player.z + Math.cos(player.yaw) * from;
    const half = (coneDeg * Math.PI / 180) / 2;
    const add = (t) => {
      if (t.alive === false || t.targetable === false) return;
      const dx = t.x - cx, dz = t.z - cz, d = Math.hypot(dx, dz);
      if (d > range + (t.r || 0.35)) return;
      if (coneDeg < 360 && d > 0.25 && Math.abs(wrap(Math.atan2(dx, dz) - player.yaw)) > half) return;
      out.push(t);
    };
    for (const t of remote()) add(t);
    for (const t of dummyT) add(t);
    return out;
  }
  const picked = [];
  function nearestInCone(range, coneDeg) {
    pick(range, coneDeg, 0, picked);
    let best = null, bd = Infinity;
    for (const t of picked) { const d = Math.hypot(t.x - player.x, t.z - player.z); if (d < bd) { bd = d; best = t; } }
    return best;
  }
  const pidsOf = (list) => { const a = []; for (const t of list) if (t.pid && a.length < 8) a.push(t.pid); return a; };
  const r2 = (v) => Math.round(v * 100) / 100;
  function hitEvent(a, list, px, pz, dx, dz) {
    const to = pidsOf(list);
    if (to.length) {
      emit({ k: "hit", a, to, p: [r2(px), r2(pz)], d: [r2(dx), r2(dz)] });
      for (const t of list) if (t.pid) { vfx("sparkle", T(t.x, t.y + 0.35, t.z), 0xffffff, 6); asnd("tap"); }
      heat = 20;
    } else if (a === "scream" || a === "pulse" || a === "ring" || a === "magnet" || a === "rocket" || a === "laser" || a === "potion") {
      emit({ k: "fx", a, p: [r2(px), r2(pz)], d: [r2(dx), r2(dz)] }); // others still SEE it
    }
    for (const t of list) if (t.dummy !== undefined) {
      const ddx = t.x - px, ddz = t.z - pz, dd = Math.hypot(ddx, ddz) || 1;
      if (W.hitDummy) W.hitDummy(t.dummy, ddx / dd, ddz / dd, a === "slap" || a === "rocket" ? 1.3 : 0.9, a === "pulse" ? "zap" : a);
      vfx("hitBurst", T(t.x, 0.8, t.z), a === "sting" ? 0x7dff7a : a === "potion" ? 0x8dffc0 : 0xffffff);
      sfx("dummyHit");
    }
  }

  // ---------------------------------------------------------------- the fixed attacks
  function doSting(targetPid) {
    if (!canAttack() || (cds.sting || 0) > 0) return false;
    endVanish();
    const tgt = targetPid ? findPid(targetPid) : nearestInCone(2.6, 160);
    if (tgt) { player.yaw = Math.atan2(tgt.x - player.x, tgt.z - player.z); player.face = player.yaw; }
    const ht = platypus.stingHitTime || 0.25;
    if (platypus.sting) platypus.sting();
    sfx("sting"); shot("S");
    cds.sting = ALL.sting.cd;
    player.lock = Math.max(player.lock || 0, ht + 0.12);
    later(ht, () => {
      player.face = null;
      if (ko) return;
      pick(ALL.sting.range, ALL.sting.cone, 0.45, picked);
      if (picked.length) sfx("stingHit");
      const sp = platypus.spurL; if (sp && sp.getWorldPosition && picked.length) { sp.getWorldPosition(v1); vfx("stingBurst", v1); }
      hitEvent("sting", picked, player.x, player.z, Math.sin(player.yaw), Math.cos(player.yaw));
    });
    return true;
  }
  function doPulse() {
    if (!canAttack() || (cds.pulse || 0) > 0) return false;
    if (!inPool(player.x, player.z) || player.inWater === false) { hint(ctx.touch ? "Zap only works in the Splash Pool!" : "Electro Pulse (K) only works in the Splash Pool!"); return false; }
    endVanish();
    cds.pulse = ALL.pulse.cd;
    if (platypus.zap) platypus.zap();
    sfx("zapCharge"); shot("Z");
    player.lock = Math.max(player.lock || 0, 0.5);
    later(platypus.zapFireTime || 0.42, () => {
      if (ko) return;
      sfx("zapFire");
      vfx("shockRing", player.x, player.z, 14, ALL.pulse.range, 0x60b0ff);
      if (fx && fx.rippleAt) fx.rippleAt(player.x, player.z, 1);
      pick(ALL.pulse.range, 360, 0, picked);
      for (let i = picked.length - 1; i >= 0; i--) if (!inPool(picked[i].x, picked[i].z)) picked.splice(i, 1);
      hitEvent("pulse", picked, player.x, player.z, 0, 0);
    });
    return true;
  }
  function doSlap() {
    if (!unlocked("slap", bt, look) || !canAttack() || (cds.slap || 0) > 0) return false;
    endVanish();
    cds.slap = ALL.slap.cd;
    const ht = platypus.slapHitTime || 0.28;
    if (platypus.tailSlap) platypus.tailSlap();
    shot("L");
    player.lock = Math.max(player.lock || 0, ht + 0.1);
    later(ht, () => {
      if (ko) return;
      pick(ALL.slap.range, 360, 0, picked);
      sfx(picked.length ? "tailSlapHit" : "tailSlap");
      vfx("slapRing", player.x, player.y + 0.05, player.z, player.yaw);
      hitEvent("slap", picked, player.x, player.z, 0, 0);
    });
    return true;
  }
  // potion (ctx.abilities): the flask flies, splashes; victims in 1.8 m become plush
  function onPotionThrow(from, to, flight, apex) {
    endVanish(); shot("P");
    const f = flasks.find((k) => !k.on); if (!f) return;
    f.on = true; f.t = 0; f.dur = flight || 0.7; f.apex = apex || 1.2; f.mine = true;
    f.ax = from.x; f.ay = from.y; f.az = from.z; f.bx = to.x; f.by = to.y; f.bz = to.z;
    f.m.visible = true;
    sfx("potionThrow");
  }
  function potionLand(f) {
    f.on = false; f.m.visible = false;
    vfx("potionSplash", f.bx, f.by + 0.05, f.bz, 0xff9ad8);
    sfx("potionSmash");
    if (!f.mine) return;
    const save = { x: player.x, z: player.z };
    // targets around the landing point
    picked.length = 0;
    const R0 = ALL.potion.range;
    for (const t of remote()) if (t.alive !== false && t.targetable !== false && Math.hypot(t.x - f.bx, t.z - f.bz) <= R0 + (t.r || 0.35)) picked.push(t);
    for (const t of dummyT) if (Math.hypot(t.x - f.bx, t.z - f.bz) <= R0 + t.r) picked.push(t);
    for (const t of picked) if (t.dummy !== undefined) vfx("transformSwirl", t.x, 0, t.z, 1.2, 1.4);
    hitEvent("potion", picked, f.bx, f.bz, 0, 0);
    void save;
  }
  // scream (ctx.abilities): ONE tap; a ring to r 6 at 12 m/s; airborne victims dodge it
  function onScream() {
    if (!canAttack()) return;
    endVanish();
    if (platypus.screamCharge) platypus.screamCharge(0);
    if (platypus.scream) platypus.scream(0.7, true);
    sfx("scream", 0.7, true); shot("C");
    vfx("screamWave", player.x, player.y + 0.3, player.z, 0.15);
    pick(ALL.scream.range + 0.5, 360, 0, picked);
    hitEvent("scream", picked, player.x, player.z, 0, 0);
    if (ctx.abilities && ctx.abilities.scream) ctx.abilities.scream.cooldownLeft = Math.max(ctx.abilities.scream.cooldownLeft || 0, ALL.scream.cd);
  }
  // foam blaster (ctx.abilities): 3 shots/s, 14 m, half a heart; 12 then a 2.5 s refill
  function onFire(origin, dx, dz, target, dist) {
    if (!canAttack(true)) return;
    endVanish();
    if (platypus.fire) platypus.fire();
    shot("B");
    const len = target ? Math.min(dist, ALL.blaster.range) : ALL.blaster.range;
    v1.set(origin.x + dx * len, origin.y - 0.1, origin.z + dz * len);
    vfx("tracer", origin, v1, 40, 0xbff4ff);
    vfx("hitBurst", v1, 0xe8fbff);
    asnd("foamShot");
    const pid = target && target.pid ? target.pid : "";
    if (target && target.dummy !== undefined && W.hitDummy) { W.hitDummy(target.dummy, dx, dz, 0.5, "blaster"); sfx("dummyHit"); }
    emit({ k: "shot", a: "blaster", o: [r2(origin.x), r2(origin.y), r2(origin.z)], d: [Math.round(dx * 1000) / 1000, Math.round(dz * 1000) / 1000], to: pid });
    if (pid) { asnd("tap"); heat = 20; }
  }
  function onFireEmpty() {
    if (ammoRefill > 0) return;
    ammoRefill = ALL.blaster.refill; asnd("foamEmpty");
    hint("Reloading foam...", 1.4);
  }

  // ---------------------------------------------------------------- the 4 move slots
  function doMove(id, targetPid) {
    const m = ALL[id];
    if (!m || m.kind !== "move") return false;
    if (!unlocked(id, bt, look)) { hint(id === "ring" ? "Wear the Alarm Hat to use Alarm!" : "Locked"); return false; }
    if (!canAttack(id === "heal" || id === "sense" || id === "rewind")) return false;
    if ((cds[id] || 0) > 0) return false;
    cds[id] = m.cd;
    const sx = Math.sin(player.yaw), sz = Math.cos(player.yaw);
    switch (id) {
      case "flip":
        if (platypus.trick) player.lock = Math.max(player.lock || 0, Math.min(0.9, platypus.trick("backflip") || 0.9));
        player.kx = (player.kx || 0) - sx * 14; player.kz = (player.kz || 0) - sz * 14;
        invT = Math.max(invT, 0.4); sfx("trickWhoosh"); shot("F");
        break;
      case "roll":
        if (platypus.trick) player.lock = Math.max(player.lock || 0, Math.min(0.6, platypus.trick("roll") || 0.6));
        player.kx = (player.kx || 0) + sx * 21; player.kz = (player.kz || 0) + sz * 21;
        invT = Math.max(invT, 0.3); sfx("trickWhoosh"); shot("R");
        break;
      case "sense": {
        senseT = 4; sfx("sensePulse");
        const list = remote().slice().filter((t) => t.alive !== false).sort((a, b) => Math.hypot(a.x - player.x, a.z - player.z) - Math.hypot(b.x - player.x, b.z - player.z));
        if (!list.length) vfx("senseRing", player.x, player.y + 0.05, player.z, sx, sz);
        for (let i = 0; i < Math.min(2, list.length); i++) { const t = list[i], d = Math.hypot(t.x - player.x, t.z - player.z) || 1; vfx("senseRing", player.x, player.y + 0.05, player.z, (t.x - player.x) / d, (t.z - player.z) / d); }
        break;
      }
      case "ring":
        endVanish(); shot("A");
        if (o.ringHat) o.ringHat();
        asnd("alarmRing");
        pick(ALL.ring.range, 360, 0, picked);
        hitEvent("ring", picked, player.x, player.z, 0, 0);
        break;
      case "heal":
        hp = Math.min(max, hp + (m.heal || 4)); syncHealth(); dirty();
        sfx("livingPotion"); shot("H");
        vfx("hearts", T(player.x, player.y + 0.5, player.z), 5);
        break;
      case "laser": {
        endVanish(); shot("E");
        const ax = player.x, az = player.z, hy = player.y + 0.3;
        v0.set(ax + sx * 0.4, hy, az + sz * 0.4); v1.set(ax + sx * m.range, hy, az + sz * m.range);
        vfx("telegraph", v0, v1, m.tele, 0xff3020);
        asnd("laserCharge");
        emit({ k: "fx", a: "laser", p: [r2(ax), r2(az)], d: [r2(sx), r2(sz)] });
        player.lock = Math.max(player.lock || 0, m.tele);
        later(m.tele, () => {
          if (ko) return;
          v0.set(ax + sx * 0.4, hy, az + sz * 0.4); v1.set(ax + sx * m.range, hy, az + sz * m.range);
          vfx("tracer", v0, v1, 120, 0xff2a2a);
          asnd("laserBeam");
          picked.length = 0;
          for (const t of remote()) if (t.alive !== false && t.targetable !== false && segDist(t.x, t.z, ax, az, sx, sz, m.range) <= RANGE.laser + (t.r || 0.35)) picked.push(t);
          for (const t of dummyT) if (segDist(t.x, t.z, ax, az, sx, sz, m.range) <= RANGE.laser + t.r) picked.push(t);
          hitEvent("laser", picked, ax, az, sx, sz);
        });
        break;
      }
      case "sprint":
        sprintT = m.dur; asnd("sprint");
        break;
      case "rocket": {
        endVanish(); shot("K");
        const g = player.gravity || 17;
        player.vy = g * m.air * 0.5; player.grounded = false;
        const v = m.leap / m.air;
        player.kx = sx * v; player.kz = sz * v;
        savedDampAir = player.kDampAir === undefined ? 7 : player.kDampAir;
        player.kDampAir = 0.001;
        rocketT = m.air; rocketX = player.x + sx * m.leap; rocketZ = player.z + sz * m.leap;
        if (W.heightAt) vfx("ring", rocketX, rocketZ, 0xffb030);
        asnd("rocketHop");
        if (platypus.jump) platypus.jump();
        break;
      }
      case "magnet":
        endVanish(); shot("M");
        asnd("magnet");
        vfx("shockRing", player.x, player.z, -6, m.range, 0xc070ff);
        pick(m.range, 360, 0, picked);
        hitEvent("magnet", picked, player.x, player.z, 0, 0);
        break;
      case "vanish":
        vanishT = m.dur; shot("V"); asnd("vanish");
        vfx("sparkle", T(player.x, player.y + 0.3, player.z), 0xcfe8ff, 16);
        break;
      case "rewind": {
        const want = clock - m.back;
        let best = null;
        for (const h of hist) if (h.t > -90 && h.t <= want + 0.06 && (!best || h.t > best.t)) best = h;
        if (!best) { for (const h of hist) if (h.t > -90 && (!best || h.t < best.t)) best = h; }
        if (best) {
          vfx("sparkle", T(player.x, player.y + 0.3, player.z), 0x9fdcff, 14);
          if (player.teleport) player.teleport(best.x, best.z, best.yaw); else { player.x = best.x; player.z = best.z; }
          if (best.hp > hp) { hp = best.hp; syncHealth(); dirty(); }
          vfx("ring", best.x, best.z, 0x9fdcff);
        }
        asnd("rewind"); shot("T");
        break;
      }
    }
    return true;
  }

  // ---------------------------------------------------------------- being hit (victim side)
  function meFor(ev) {
    const m = meFor.o || (meFor.o = { pid: "", x: 0, z: 0, air: 0, invuln: false, safe: false, ko: false, inPool: false, safeAt: null });
    m.pid = myPid(); m.x = player.x; m.z = player.z; m.air = air();
    m.invuln = invT > 0 || (player.invuln || 0) > 0.05; m.safe = onPad(player.x, player.z); m.ko = ko;
    m.inPool = inPool(player.x, player.z) && player.inWater !== false; m.safeAt = onPad;
    void ev; return m;
  }
  function memoOf(key) { let m = memos.get(key); if (!m) { m = createHitMemo(); memos.set(key, m); } return m; }
  // apply an accepted hit to myself
  function takeHit(a, byPid, px, pz) {
    const e = EFFECT[a]; if (!e) return;
    const dx = player.x - px, dz = player.z - pz, d = Math.hypot(dx, dz) || 1;
    if (e.knock) { player.kx = (player.kx || 0) + (dx / d) * e.knock; player.kz = (player.kz || 0) + (dz / d) * e.knock; }
    if (e.pull) { const k = e.pull * 7; player.kx = (player.kx || 0) - (dx / d) * k; player.kz = (player.kz || 0) - (dz / d) * k; }
    if (e.hop && player.grounded !== false) { player.vy = e.hop; player.grounded = false; asnd("hop"); }
    if (e.venom) venomT = Math.max(venomT, e.venom);
    if (e.stun) { stunT = Math.max(stunT, e.stun); player.lock = Math.max(player.lock || 0, e.stun); }
    if (e.down) { downT = Math.max(downT, e.down); player.lock = Math.max(player.lock || 0, e.down); }
    if (e.plush) { if (plushT <= 0) asnd("plushPoof"); plushT = Math.max(plushT, e.plush); }
    heat = 20;
    if (e.dmg > 0) {
      hp = Math.max(0, hp - e.dmg);
      if (platypus.hurt) platypus.hurt();
      sfx("playerHurt"); asnd("bonk");
      vfx("hitBurst", T(player.x, player.y + 0.35, player.z), a === "sting" ? 0x7dff7a : a === "blaster" ? 0xe8fbff : 0xffe08a);
      if (ctx.cinema && ctx.cinema.shake) ctx.cinema.shake(0.012, 0.18);
      syncHealth();
    }
    emit({ k: "ow", by: byPid || "", a });
    dirty();
    if (hp <= 0 && !ko) knockOut(byPid, px, pz);
  }
  function knockOut(byPid, px, pz) {
    ko = true; koT = 0; koPhase = 0; koBy = byPid || "";
    enabled = true;
    vanishT = 0; plushT = 0; sprintT = 0; venomT = 0;
    player.enabled = false; if (player.stop) player.stop();
    if (platypus.collapse) platypus.collapse("fall");
    sfx("bodyFall");
    emit({ k: "ko", by: koBy });
    dirty();
    if (koBy) bonks.set(koBy, (bonks.get(koBy) || 0) + 1);
    if (o.onFeed) o.onFeed(koBy, myPid());
    koFrom.x = px; koFrom.z = pz;
  }
  const koFrom = { x: 0, z: 0 };
  function respawnAt(pad, invuln) {
    ko = false; koPhase = 0;
    hp = max; syncHealth();
    if (platypus.revive) platypus.revive();
    player.hidden = false;
    if (pad && player.teleport) player.teleport(pad.x, pad.z, pad.yaw);
    player.enabled = true;
    if (invuln) { invT = invuln; player.invuln = o.reduceFlashes && o.reduceFlashes() ? 0 : invuln; }
    asnd("respawnPop");
    vfx("sparkle", T(player.x, player.y + 0.4, player.z), 0x9fdcff, 14);
    dirty();
  }
  function syncHealth() {
    const h = ctx.health;
    if (h && h.on) { if (typeof h.set === "function") h.set(hp / 2); }
  }

  // ---------------------------------------------------------------- per frame
  function update(dt) {
    if (!(dt > 0)) dt = 0;
    clock += dt;
    // timers
    for (let i = 0; i < timers.length; i++) { const tm = timers[i]; if (tm.t <= clock) { timers.splice(i, 1); i--; try { tm.fn(); } catch (e) { console.warn("arena-combat timer", e); } } }
    for (const k in cds) if (cds[k] > 0) cds[k] = Math.max(0, cds[k] - dt);
    if (invT > 0) invT = Math.max(0, invT - dt);
    if (venomT > 0) { venomT = Math.max(0, venomT - dt); if (Math.random() < dt * 4) vfx("sparkle", T(player.x, player.y + 0.3, player.z), 0x7dff7a, 2); }
    if (stunT > 0) { stunT = Math.max(0, stunT - dt); if (Math.random() < dt * 8) vfx("sparkle", T(player.x, player.y + 0.3, player.z), 0x70c0ff, 2); }
    if (downT > 0) downT = Math.max(0, downT - dt);
    if (sprintT > 0) { sprintT = Math.max(0, sprintT - dt); if (player.speed > 1 && Math.random() < dt * 12) vfx("footDust", player.x, player.y + 0.02, player.z, 0.6, 0xf3e6d6); }
    if (senseT > 0) senseT = Math.max(0, senseT - dt);
    if (heat > 0) heat = Math.max(0, heat - dt);
    if (vanishT > 0) { vanishT = Math.max(0, vanishT - dt); if (vanishT === 0) asnd("reappear"); }
    if (plushT > 0) {
      plushT = Math.max(0, plushT - dt);
      if (player.speed > 0.6) { stepSqueakT -= dt; if (stepSqueakT <= 0) { stepSqueakT = 0.28; asnd("squeak"); } }
    }
    const wantPlush = plushT > 0 && !ko;
    if (wantPlush !== plushScaled && platypus.group) { plushScaled = wantPlush; platypus.group.scale.setScalar(wantPlush ? 0.62 : 1); if (!wantPlush) vfx("sparkle", T(player.x, player.y + 0.3, player.z), 0xff9ad8, 10); }
    // speed: base x sprint x venom x plush x sneak
    if (enabled && !ko) {
      let mul = 1;
      if (sprintT > 0) mul *= ALL.sprint.mul;
      if (venomT > 0) mul *= 0.65;
      if (plushT > 0) mul *= 0.5;
      const flying = o.flying && o.flying();
      const sneak = !flying && beaten(bt, 7) && ctx.input && ctx.input.held && ctx.input.held("down");
      if (sneak) mul *= 0.6;
      player.maxSpeed = baseSpeed * mul;
      sneaking = !!sneak;
      if (platypus.pose && sneak !== poseSneak) { poseSneak = sneak; platypus.pose(sneak ? "sneak" : null); }
      // Wind Glide (L12): hold Jump while falling
      if (!flying && beaten(bt, 12) && player.grounded === false && ctx.input && ctx.input.held && ctx.input.held("jump") && player.vy < -1.5) { player.vy = -1.5; gliding = true; } else gliding = false;
    }
    // the rocket hop lands
    if (rocketT > 0) {
      rocketT -= dt;
      if (rocketT <= 0 || (player.grounded && rocketT < ALL.rocket.air - 0.15)) {
        rocketT = 0;
        player.kDampAir = savedDampAir; player.kx = (player.kx || 0) * 0.2; player.kz = (player.kz || 0) * 0.2;
        if (!ko) {
          vfx("slam", player.x, player.z, ALL.rocket.range, 0xffd9a0); asnd("slam");
          pick(ALL.rocket.range, 360, 0, picked);
          hitEvent("rocket", picked, player.x, player.z, 0, 0);
        }
      }
    }
    // potion recharge (2 charges, one every 8 s) and the blaster refill
    const ab = ctx.abilities;
    if (ab && ab.potion && unlocked("potion", bt, look)) {
      if ((ab.potion.count || 0) < ALL.potion.charges) { potionRecharge += dt; if (potionRecharge >= ALL.potion.cd) { potionRecharge = 0; ab.potion.add(1); } } else potionRecharge = 0;
    }
    if (ammoRefill > 0) { ammoRefill -= dt; if (ammoRefill <= 0) { ammoRefill = 0; if (ab && ab.shoot) ab.shoot.ammo = ALL.blaster.ammo; asnd("foamReload"); } }
    // flasks in flight
    for (const f of flasks) if (f.on) {
      f.t += dt; const k = Math.min(1, f.t / f.dur);
      const y = f.ay + (f.by - f.ay) * k + f.apex * 4 * k * (1 - k);
      f.m.position.set(f.ax + (f.bx - f.ax) * k, y, f.az + (f.bz - f.az) * k);
      f.m.rotation.x += dt * 9;
      if (Math.random() < dt * 20) vfx("potionTrail", f.m.position);
      if (k >= 1) potionLand(f);
    }
    // pending scream rings (victim side): the front reaches me
    for (let i = 0; i < screams.length; i++) {
      const s = screams[i];
      if (clock < s.at) continue;
      screams.splice(i, 1); i--;
      if (ko) continue;
      if (air() > AIR_DODGE) { hint("Dodged the scream!", 1.4); continue; }
      if (invT > 0 || onPad(player.x, player.z)) continue;
      takeHit("scream", s.by, s.px, s.pz);
    }
    // KO: collapse (0.7 s) -> poof + hide -> respawn 3 s after the KO, at the pad farthest from the attacker
    if (ko) {
      koT += dt;
      if (koPhase === 0 && koT >= 0.7) {
        koPhase = 1;
        vfx("confetti", T(player.x, player.y + 0.3, player.z), null, 26);
        vfx("zzz", T(player.x, player.y + 0.6, player.z));
        vfx("cushionPuff", player.x, player.y + 0.05, player.z, 1.4);
        asnd("koPoof");
        player.hidden = true;
      }
      if (koT >= 3) respawnAt(W.farthestPad ? W.farthestPad(koFrom.x, koFrom.z) : null, 2);
    }
    // rewind history (10 Hz)
    histT += dt;
    if (histT >= 0.1 && !ko) {
      histT = 0;
      const h = hist[histI]; histI = (histI + 1) % HN;
      h.t = clock; h.x = player.x; h.y = player.y; h.z = player.z; h.yaw = player.yaw; h.hp = hp;
    }
    // aim-assist targets for ctx.abilities (remote players + dummies; reused objects)
    abTargets.length = 0;
    for (const t of remote()) abTargets.push(t);
    for (const t of dummyT) abTargets.push(t);
    // trick buttons: cooldown greying (only on change)
    refreshTricks();
  }
  let sneaking = false, poseSneak = false, gliding = false;
  const trickEn = [true, true, true, true];
  let tricksShown = "";
  function refreshTricks() {
    if (!ui || !ui.setTricks) return;
    const key = moves.join(",");
    if (key !== tricksShown) {
      tricksShown = key;
      ui.setTricks(moves.length ? moves.map((id) => ({ label: (ALL[id].icon ? ALL[id].icon + " " : "") + ALL[id].name, enabled: true })) : null, { layout: "right" });
      trickEn.fill(true);
    }
    for (let i = 0; i < moves.length; i++) {
      const en = !((cds[moves[i]] || 0) > 0) && !ko;
      if (en !== trickEn[i]) { trickEn[i] = en; if (ui.setTrickState) ui.setTrickState(i, { enabled: en }); }
    }
  }

  // ---------------------------------------------------------------- incoming events from other players
  const pos = { x: 0, y: 0, z: 0 };
  function onEvent(peer, ev) {
    try { onEvent0(peer, ev); } catch (e) { console.warn("arena-combat event", e); }
  }
  // a modified client can claim p = MY position from across the map: the claimed origin must be near where I see the
  // attacker (view lag + a rocket leap / potion throw allowed). Unknown view position -> no check (as before).
  const spoofP = { x: 0, y: 0, z: 0 };
  function farFromAttacker(att, a, px, pz) {
    if (!o.posOf || !att || !att.pid || !o.posOf(att.pid, spoofP)) return false;
    const slack = 7 + (a === "potion" ? 11 : 0) + (a === "rocket" ? 6 : 0);
    return Math.hypot(spoofP.x - px, spoofP.z - pz) > slack;
  }
  function onEvent0(peer, ev) {
    if (!ev || typeof ev.k !== "string" || !peer) return;
    const relay = peer.id !== undefined ? peer.id : peer.pid;
    const att = o.attacker ? o.attacker(peer) : peer;
    const me = myPid();
    const near = (x, z) => Math.hypot(x - player.x, z - player.z);
    const gAt = (x, z) => (snd && snd.gainAt ? snd.gainAt(near(x, z)) : 1);
    if (ev.k === "hit" || ev.k === "fx") {
      const a = ev.a, p = Array.isArray(ev.p) ? ev.p : null;
      const px = p ? +p[0] : NaN, pz = p ? +p[1] : NaN;
      if (Number.isFinite(px) && Number.isFinite(pz)) showMoveFx(a, px, pz, ev.d, gAt(px, pz), peer);
      if (ev.k !== "hit" || !Array.isArray(ev.to) || ev.to.indexOf(me) < 0) return;
      if (farFromAttacker(att, a, px, pz) && checkHit0(ev, att, meFor(ev), nowMs(), memoOf(relay), null) === "ok") { lastCheck = "spoof"; return; }
      const r = checkHit(ev, att, meFor(ev), nowMs(), memoOf(relay), gate);
      lastCheck = r;
      if (r !== "ok") return;
      if (a === "scream") { // simulate the ring: it reaches me after dist / 12 s
        const d = Math.hypot(player.x - px, player.z - pz);
        screams.push({ at: clock + Math.max(0, d / SCREAM_SPEED - 0.1), by: att && att.pid ? att.pid : "", px, pz });
        return;
      }
      if (a === "laser" && air() > AIR_DODGE) { hint("Jumped the laser!", 1.4); return; }
      takeHit(a, att && att.pid ? att.pid : "", px, pz);
    } else if (ev.k === "shot") {
      const oo = Array.isArray(ev.o) ? ev.o : null, d = Array.isArray(ev.d) ? ev.d : null;
      if (oo && d && [0, 1, 2].every((i) => Number.isFinite(+oo[i])) && Number.isFinite(+d[0]) && Number.isFinite(+d[1])) {
        v0.set(+oo[0], +oo[1], +oo[2]);
        const tx = typeof ev.to === "string" && ev.to && o.posOf && o.posOf(ev.to, tmpP) ? tmpP : null;
        const len = tx ? Math.min(ALL.blaster.range, Math.hypot(tx.x - v0.x, tx.z - v0.z)) : ALL.blaster.range;
        v1.set(v0.x + d[0] * len, v0.y - 0.1, v0.z + d[1] * len);
        vfx("tracer", v0, v1, 40, 0xbff4ff); vfx("hitBurst", v1, 0xe8fbff);
        asnd("foamShot", 0, gAt(v0.x, v0.z));
      }
      if (ev.to !== me) return;
      if (oo && farFromAttacker(att, "blaster", +oo[0], +oo[2]) && checkHit0(ev, att, meFor(ev), nowMs(), memoOf(relay), null) === "ok") { lastCheck = "spoof"; return; }
      const r = checkHit(ev, att, meFor(ev), nowMs(), memoOf(relay), gate);
      lastCheck = r;
      if (r !== "ok") return;
      takeHit("blaster", att && att.pid ? att.pid : "", +oo[0], +oo[2]);
    } else if (ev.k === "ow") {
      // a victim confirmed a hit: everybody sees the bonk on the victim
      if (o.posOf && o.posOf(peer.pid, pos)) { vfx("hitBurst", T(pos.x, pos.y + 0.35, pos.z), 0xffe08a); asnd("bonk", 0, gAt(pos.x, pos.z)); }
      if (ev.by === me) heat = 20;
    } else if (ev.k === "ko") {
      if (o.posOf && o.posOf(peer.pid, pos)) {
        later(0.7, () => { vfx("confetti", T(pos.x, pos.y + 0.3, pos.z), null, 26); vfx("zzz", T(pos.x, pos.y + 0.6, pos.z)); asnd("koPoof", 0, gAt(pos.x, pos.z)); });
      }
      const by = typeof ev.by === "string" ? ev.by : "";
      if (by) bonks.set(by, (bonks.get(by) || 0) + 1);
      if (o.onFeed) o.onFeed(by, peer.pid);
      if (by === me) heat = 20;
    }
  }
  let lastCheck = "";
  // what other players SEE of a move (also for hits that did not name me)
  function showMoveFx(a, px, pz, d, g, peer) {
    if (g <= 0.02) return;
    const dx = Array.isArray(d) ? +d[0] || 0 : 0, dz = Array.isArray(d) ? +d[1] || 0 : 0;
    switch (a) {
      case "scream": vfx("screamWave", px, floorAt(px, pz) + 0.3, pz, 0.15); break;
      case "pulse": vfx("shockRing", px, pz, 14, ALL.pulse.range, 0x60b0ff); break;
      case "slap": vfx("slapRing", px, floorAt(px, pz) + 0.05, pz, 0); break;
      case "rocket": vfx("slam", px, pz, ALL.rocket.range, 0xffd9a0); asnd("slam", 0, g); break;
      case "magnet": vfx("shockRing", px, pz, -6, ALL.magnet.range, 0xc070ff); asnd("magnet", 0, g); break;
      case "ring": asnd("alarmRing", 0, g); if (o.ringPeer) o.ringPeer(peer); break;
      case "potion": vfx("potionSplash", px, floorAt(px, pz) + 0.05, pz, 0xff9ad8); break;
      case "laser": {
        const y = floorAt(px, pz) + 0.3;
        v0.set(px + dx * 0.4, y, pz + dz * 0.4); v1.set(px + dx * ALL.laser.range, y, pz + dz * ALL.laser.range);
        if (peer && peer._laserT !== undefined && clock - peer._laserT < 0.2) { vfx("tracer", v0, v1, 120, 0xff2a2a); asnd("laserBeam", 0, g); }
        else { vfx("telegraph", v0, v1, ALL.laser.tele, 0xff3020); asnd("laserCharge", 0, g); if (peer) peer._laserT = clock; }
        break;
      }
    }
  }

  // ---------------------------------------------------------------- input
  function onAction(name) {
    if (!enabled) return false;
    switch (name) {
      case "primary": doSting(); return true;
      case "secondary": doPulse(); return true;
      case "tailSlap": doSlap(); return true;
      case "trick1": case "trick2": case "trick3": case "trick4": {
        const id = moves[name.charCodeAt(5) - 49];
        if (id) doMove(id);
        return true;
      }
    }
    return false;
  }
  function findPid(pid) { for (const t of remote()) if (t.pid === pid) return t; return null; }
  // debug seam / bots: perform a move through the same code as input
  function perform(id, targetPid) {
    if (targetPid) { const t = findPid(targetPid); if (t) { player.yaw = Math.atan2(t.x - player.x, t.z - player.z); } }
    switch (id) {
      case "sting": return doSting(targetPid);
      case "pulse": return doPulse();
      case "slap": return doSlap();
      case "scream": if (!unlocked("scream", bt, look) || !canAttack() || (cds.scream || 0) > 0) return false; cds.scream = ALL.scream.cd; onScream(); return true;
      case "potion": {
        if (!unlocked("potion", bt, look) || !canAttack() || (cds.potionT || 0) > 0) return false;
        const t = targetPid ? findPid(targetPid) : null;
        const tx = t ? t.x : player.x + Math.sin(player.yaw) * 5, tz = t ? t.z : player.z + Math.cos(player.yaw) * 5;
        cds.potionT = 0.8;
        const ab = ctx.abilities; if (ab && ab.potion && ab.potion.count > 0) ab.potion.count--;
        onPotionThrow({ x: player.x, y: player.y + 0.4, z: player.z }, { x: tx, y: floorAt(tx, tz), z: tz }, 0.7, 1.4);
        return true;
      }
      case "blaster": {
        if (!unlocked("blaster", bt, look) || !canAttack(true)) return false;
        const t = targetPid ? findPid(targetPid) : null;
        const dx = t ? t.x - player.x : Math.sin(player.yaw), dz = t ? t.z - player.z : Math.cos(player.yaw), dl = Math.hypot(dx, dz) || 1;
        onFire({ x: player.x, y: player.y + 0.3, z: player.z }, dx / dl, dz / dl, t, t ? dl : 14);
        return true;
      }
      default: return doMove(id, targetPid);
    }
  }

  // ---------------------------------------------------------------- enter / exit
  function setLook(l) { look = l || {}; }
  function setMoves(mv) { moves = cleanMoves(mv, bt, look); tricksShown = ""; return moves; }
  function enter(opts) {
    opts = opts || {};
    bt = typeof opts.bt === "string" ? opts.bt : ""; look = opts.look || {};
    moves = cleanMoves(opts.moves, bt, look);
    max = maxHalf(bt); hp = max; ko = false; koT = 0; koPhase = 0; enabled = true;
    invT = venomT = stunT = downT = plushT = sprintT = vanishT = senseT = heat = 0; rocketT = 0;
    for (const k in cds) delete cds[k];
    memos.clear(); bonks.clear(); timers.length = 0; screams.length = 0; gate.at.fill(-1e12);
    for (const h of hist) h.t = -99;
    for (const f of flasks) { f.on = false; f.m.visible = false; }
    shotChar = "-"; tricksShown = ""; trickEn.fill(true); plushScaled = false; poseSneak = false;
    baseSpeed = player.maxSpeed > 0 ? player.maxSpeed : 3;
    if (platypus.group) platypus.group.scale.setScalar(1);
    const h = ctx.health;
    if (h && h.enable) { h.enable({ max: max / 2, hearts: true, respawn: false, invuln: 0 }); h.onDeath = () => true; h.onHurt = null; }
    const ab = ctx.abilities;
    if (ab) {
      if (ab.potion) { if (unlocked("potion", bt, look)) { ab.potion.enable({ count: 2, max: 2, cooldown: 0.8, range: ALL.potion.throwRange, splash: ALL.potion.range, targets: abTargets }); ab.potion.onThrow = onPotionThrow; ab.potion.onEmpty = () => hint("No potions yet. One comes back every 8 seconds!"); } else ab.potion.disable(); }
      if (ab.scream) { if (unlocked("scream", bt, look)) { ab.scream.enable({ chargeTime: 0.01, minCharge: 0, cooldown: ALL.scream.cd, label: "SCREAM" }); ab.scream.onRelease = () => onScream(); ab.scream.onFizzle = () => {}; ab.scream.onStart = null; ab.scream.onCharge = null; } else ab.scream.disable(); }
      if (ab.shoot) { if (unlocked("blaster", bt, look)) { ab.shoot.enable({ ammo: ALL.blaster.ammo, rate: ALL.blaster.rate, range: ALL.blaster.range, auto: true, assist: 0.2, muzzle: platypus.muzzle || null, targets: abTargets }); ab.shoot.onFire = onFire; ab.shoot.onEmpty = onFireEmpty; } else ab.shoot.disable(); }
      ab.targets = abTargets;
      buttons({});
    }
    refreshTricks();
  }
  // the round buttons for what is unlocked (+ the arena's extras: { down, jump })
  function buttons(extra) {
    const ab = ctx.abilities; if (!ab || !ab.buttons) return;
    ab.buttons(Object.assign({ sting: true, zap: true, slap: unlocked("slap", bt, look), jump: true, down: beaten(bt, 7) ? "Sneak" : false }, extra || {}));
  }
  function exit() {
    enabled = false;
    timers.length = 0; screams.length = 0;
    for (const f of flasks) { f.on = false; f.m.visible = false; }
    if (rocketT > 0) { rocketT = 0; player.kDampAir = savedDampAir; }
    if (platypus.group) platypus.group.scale.setScalar(1);
    if (poseSneak && platypus.pose) platypus.pose(null);
    poseSneak = false; plushScaled = false;
    if (ko && platypus.revive) platypus.revive();
    ko = false; player.hidden = false;
    player.maxSpeed = baseSpeed;
    const ab = ctx.abilities;
    if (ab) { if (ab.potion) ab.potion.disable(); if (ab.scream) ab.scream.disable(); if (ab.shoot) ab.shoot.disable(); ab.targets = null; }
    if (ui && ui.setTricks) ui.setTricks(null);
    tricksShown = "";
  }

  // the arena-wig module saw ITS OWN simulation of a flying wig pass me (A7.4): a normal victim check, a: "wig"
  function onWigHit(throwerPeer, x, z) {
    const att = o.attacker ? o.attacker(throwerPeer) : throwerPeer;
    const ev = { k: "hit", a: "wig", to: [myPid()], p: [x, z], d: [0, 0] };
    const relay = throwerPeer && throwerPeer.id !== undefined ? throwerPeer.id : throwerPeer && throwerPeer.pid;
    const r = checkHit(ev, att, meFor(ev), nowMs(), memoOf(relay || "?"), gate);
    lastCheck = r;
    if (r === "ok") takeHit("wig", att && att.pid ? att.pid : "", x, z);
    return r;
  }
  // fell off / lava: back to the nearest pad (or the given point), no heart lost, no KO counted
  function respawn(reason, at) {
    if (ko) return;
    const pad = at || (W.nearestPad ? W.nearestPad(player.x, player.z) : null);
    if (pad && player.teleport) player.teleport(pad.x, pad.z, pad.yaw || 0);
    vfx("cushionPuff", player.x, player.y + 0.05, player.z, 1.2);
    if (reason === "lava") asnd("tooHot");
    invT = Math.max(invT, 1);
  }

  let animCache = "", animKey = "";
  const combat = {
    group: flaskGroup,
    enter, exit, update, onAction, perform, onEvent, onWigHit, respawn, canAttack, setMoves, setLook, buttons,
    takeHit, // (tests) apply a hit as if accepted
    markShot(ch) { shot(ch); },   // another module's one-shot (the wig throw "W", the catch "G")
    get hp() { return hp; }, set hp(v) { hp = clamp(Math.round(v), 0, max); syncHealth(); },
    get max() { return max; }, get ko() { return ko; }, get moves() { return moves; }, get bt() { return bt; },
    get invuln() { return invT > 0; }, get vanished() { return vanishT > 0; }, get sensing() { return senseT > 0; },
    get plush() { return plushT > 0; }, get stunned() { return stunT > 0; }, get sneaking() { return sneaking; }, get gliding() { return gliding; },
    get heat() { return heat; }, get lastCheck() { return lastCheck; },
    get shot() { return shotChar; }, get seq() { return shotSeq; },
    bonks, cds,
    statuses() { return { venom: venomT, stun: stunT, down: downT, plush: plushT, sprint: sprintT, vanish: vanishT, sense: senseT, inv: invT }; },
    // anim flags (A8.3): 1 invulnerable, 2 invisible, 4 on a safe pad, 8 holding a caught wig (the wig module adds it), 16 in water
    flags() { let f = 0; if (invT > 0 || (player.invuln || 0) > 0) f |= FLAG.INVULN; if (vanishT > 0) f |= FLAG.INVIS; if (onPad(player.x, player.z)) f |= FLAG.PAD; if (player.inWater) f |= FLAG.WATER; return f; },
    // the locomotion char the arena should send, given the engine's own (walk / run / jump / ...): combat states win
    loco(base) { if (ko) return "k"; if (plushT > 0) return "p"; if (stunT > 0) return "z"; if (sneaking) return "x"; if (gliding) return "g"; return base || "i"; },
    animString(baseLoco, extraFlags) {
      const L = combat.loco(baseLoco), F = combat.flags() | (extraFlags | 0), sp = Math.round((player.speed || 0) * 10);
      const key = L + shotChar + shotSeq + "|" + F + "|" + sp;
      if (key !== animKey) { animKey = key; animCache = packAnim(L, shotChar, shotSeq, F, sp); }
      return animCache;
    },
    state() {
      return { hp, max, ko, moves: moves.slice(), cds: Object.assign({}, cds), statuses: combat.statuses(), lastCheck, bonks: Object.fromEntries(bonks), heat: Math.round(heat) };
    },
  };
  return combat;
}
// re-exported for the harness / invui convenience
export { ATTACKS, MOVES };
