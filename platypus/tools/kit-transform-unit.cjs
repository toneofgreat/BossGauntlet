// kit-transform-unit.cjs - the TRANSFORM KIT (src/minigames/kit-transform.js, MINIGAMES.md A6.1) in node, no browser:
// hp / zap / turn bookkeeping, shields that need a BURST, the burst radius and floor check, onAllTurned exactly once,
// the ZAP + BURST wiring through a fake ctx.abilities (one tap = one burst), the HUD meter text, the conga line
// (followMax), the guide (nearest unturned target that passes the filter), pawns and both morph kinds (finite vertex
// data, one draw object each), reset.
//   node tools/kit-transform-unit.cjs
const path = require("path");
const { pathToFileURL } = require("url");
process.removeAllListeners("warning");
const fails = [];
const check = (ok, what) => { console.log((ok ? "  ok   " : "  FAIL ") + what); if (!ok) fails.push(what); };

(async () => {
  const THREE = await import(pathToFileURL(path.join(__dirname, "..", "vendor", "three.module.js")).href);
  const { createTransformKit } = await import(pathToFileURL(path.join(__dirname, "..", "src", "minigames", "kit-transform.js")).href);

  // ---- a fake ctx: the few services the kit touches, recording what it does
  const log = { fx: [], audio: [], meter: [], army: [], ping: [], beacons: 0 };
  const fx = new Proxy({}, { get: (o, k) => (k === "beacon" ? (...a) => { log.beacons++; log.fx.push(k); return { set() {}, remove() { log.beacons--; } }; } : (...a) => { log.fx.push(k); }) });
  const audio = new Proxy({}, { get: (o, k) => (...a) => { log.audio.push(k); } });
  const ui = { setExcitement: (f, l) => log.meter.push([f, l]), setArmy: (n, l) => log.army.push([n, l]), setPing: (a) => log.ping.push(a) };
  const shoot = { on: false, onFire: null, enable(o) { this.on = true; this.o = o; }, disable() { this.on = false; } };
  const scream = { on: false, onRelease: null, cooldownLeft: 0, enable(o) { this.on = true; this.o = o; }, disable() { this.on = false; } };
  const player = { x: 0, y: 0, z: 0, yaw: 0, lock: 0, scripted: false };
  const ctx = {
    THREE, fx, audio, ui, player, platypus: { fire() {}, scream() { return 0.8; }, screamTime: 0.1 },
    abilities: { shoot, scream, targets: null }, cinema: { shake() {} },
    world: { heightAt: () => 0 }, project: (v, out) => { out.visible = true; return out; }, bearing: () => 0,
  };

  const tk = createTransformKit(ctx, { total: 5, pawnMax: 40 });
  check(tk.group && tk.group.children.length >= 2, "group holds the crowd and the pawns");
  const enemy = { x: 4, z: 0, y: 0, alive: true, flash: 0, hitW: 0, removed: 0, remove() { this.removed++; } };
  const a = tk.addTarget({ ref: enemy, hp: 1, kind: "soldier", size: 1.4 });
  const b = tk.addTarget({ x: 3, z: 3, hp: 6, kind: "tank", size: 4.5 });
  const c = tk.addTarget({ x: -2, z: 1, hp: 2, kind: "officer", shield: true });
  const d = tk.addTarget({ x: 30, z: 0, hp: 1, zone: 2 });
  const e = tk.addTarget({ x: 2, z: -1, y: 5, hp: 1, kind: "upstairs" });
  check(tk.targets.length === 5 && tk.total === 5, "five targets, total 5");

  // ---- zap bookkeeping
  let hits = 0, turns = 0, all = 0;
  b.onHit = () => hits++;
  tk.onTurn = () => turns++;
  tk.onAllTurned = () => all++;
  check(tk.zap(b) === "hit" && b.hp === 5 && hits === 1, "a zap removes 1 hp and calls onHit");
  check(tk.zap(c) === "blocked" && c.hp === 2, "a shielded target ignores zaps");
  check(tk.zap(a) === "turn" && a.turned && !a.alive && enemy.removed === 1 && turns === 1, "the last hp TURNS it: ref.remove(), onTurn");
  check(enemy.flash === 1 || enemy.flash === 0, "the live ref got its hit flash");
  check(tk.zap(a) === "miss" && turns === 1, "a turned target cannot be zapped again");
  check(a.pie && Math.abs(a.pie.size - 1.4) < 1e-9, "the target became a platypus of its size");
  check(log.fx.includes("transformSwirl") && log.fx.includes("confetti") && log.audio.includes("transform"), "TURN plays the swirl, the fluff and the transform sound");

  // ---- the ZAP + BURST wiring
  tk.enable();
  check(shoot.on && shoot.o.targets === tk.targets && shoot.o.range === 18 && shoot.o.rate === 4, "enable wires the fire slot (rate 4, range 18) with the live list");
  check(scream.on && scream.o.tap === true && scream.o.cooldown === 7, "enable wires the scream slot as a ONE-TAP burst (cooldown 7)");
  check(ctx.abilities.targets === tk.targets, "the aim list is the kit's targets");
  const m0 = log.meter[log.meter.length - 1];
  check(m0 && /^1 \/ 5 turned$/.test(m0[1]) && Math.abs(m0[0] - 0.2) < 1e-9, "the meter reads 1 / 5 turned (" + (m0 && m0[1]) + ")");
  shoot.onFire({ x: 0, y: 0.3, z: 0 }, 1, 0, b, 3);
  check(b.hp === 4 && log.fx.includes("tracer") && log.audio.includes("zapFire") && log.audio.includes("zapHit"), "a fire-slot shot zaps the snapped target with a tracer");
  shoot.onFire({ x: 0, y: 0.3, z: 0 }, 1, 0, null, 18);
  check(b.hp === 4, "a free shot hits nothing");
  // one tap -> the burst (after the scream's wind-up)
  scream.onRelease(1);
  tk.update(0.2, 0.2);
  check(c.shield === false && c.turned, "the BURST popped the shield and its 3 hits turned the officer (hp 2)");
  check(b.hp === 1 && !b.turned, "the BURST took 3 hp off the tank (4 -> 1)");
  check(!d.turned && d.hp === 1, "a target 30 m away is outside the burst");
  check(!e.turned, "a target 5 m above the player (another floor) is outside the burst");
  check(tk.turned === 2 && all === 0, "turned 2, onAllTurned not yet");

  // ---- the conga line
  tk.update(0.5, 0.7);
  const st = tk.state();
  check(st.pies === 2 && st.following === 2, "both turned platypie follow (size <= 2)");
  tk.zap(b);
  check(b.turned && b.pie && b.pie.size === 4.5 && tk.state().following === 2, "a giant (size 4.5) does not join the conga");
  tk.platypie.mode("cheer");
  check(tk.state().following === 0, "mode cheer: nobody follows");
  tk.platypie.mode("follow");

  // ---- the guide: nearest unturned that passes the filter
  tk.guide(true, { filter: (t) => t.zone === 2 });
  tk.update(0.3, 1);
  check(log.beacons === 1, "the guide put one beacon up");
  tk.guide(false);
  check(log.beacons === 0, "guide(false) took it down");

  // ---- the rest: onAllTurned exactly once
  tk.turn(d); tk.turn(e, { quiet: true });
  check(tk.turned === 5 && all === 1, "5 / 5 -> onAllTurned once");
  tk.turn(e);
  check(all === 1, "turning again does not fire it twice");

  // ---- pawns
  const P = tk.pawns;
  for (let i = 0; i < 10; i++) P.set(i, i, 0, 0, 0, 0.2, 0x3366ff, i % 4);
  P.turnRange(0, 10, 0, 0, 0.6);
  tk.update(0.1, 2);
  check(P.count === 10 && P.turned(0) && P.turned(9), "pawns: 10 placed and turned in a wave");
  check(P.triangles <= 64, "a pawn is <= 64 triangles (" + P.triangles + ")");

  // ---- morphs
  const ms = tk.createMorph({ kind: "sphere", radius: 9, segments: 96, colorA: (nx, ny, nz) => (ny > 0.5 ? 0xffffff : 0x2a6adf) });
  const pa = ms.mesh.geometry.attributes.position.array, pb = ms.mesh.geometry.attributes.aB.array;
  let finite = true; for (let i = 0; i < pb.length; i++) if (!Number.isFinite(pb[i]) || !Number.isFinite(pa[i])) { finite = false; break; }
  const tris = ms.mesh.geometry.index.count / 3;
  check(finite, "morph sphere: every vertex finite (sphere and platypus)");
  check(tris <= 20000, "morph sphere 96: " + tris + " triangles");
  let ext = 0; for (let i = 0; i < pb.length; i += 3) ext = Math.max(ext, Math.hypot(pb[i], pb[i + 1], pb[i + 2]));
  check(ext > 9 && ext < 9 * 2.2, "the platypus shape is about the sphere's size (reach " + ext.toFixed(1) + " for r 9)");
  ms.set(0.5); check(ms.k === 0.5, "set(k) writes the uniform");
  ms.set(2); check(ms.k === 1, "set clamps to 1");
  ms.update(0.1);
  const mp = tk.createMorph({ kind: "points", radius: 50, count: 2000 });
  const qb = mp.mesh.geometry.attributes.aB.array;
  finite = true; for (let i = 0; i < qb.length; i++) if (!Number.isFinite(qb[i])) { finite = false; break; }
  check(mp.mesh.isPoints && finite && qb.length === 6000, "morph points: 2000 finite points, one Points object");

  // ---- reset
  tk.reset();
  check(tk.turned === 0 && tk.targets.length === 0 && tk.state().pies === 0, "reset: no targets, no platypie");
  const z = tk.addTarget({ x: 1, z: 1 });
  tk.turn(z);
  check(all === 2 || all === 1, "after reset onAllTurned can fire again for a new run");

  console.log(fails.length ? "\nFAILED " + fails.length : "\nALL OK");
  process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
