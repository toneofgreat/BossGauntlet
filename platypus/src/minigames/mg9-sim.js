// mg9-sim.js - MINIGAME 9 "ZOMBIE SMACK": the rules, with no rendering, no DOM and no three.js (MINIGAMES.md Part B M9).
// mg9.js draws it; tools/playtest-mg9.cjs runs it headless (the tuning gate: a child-speed bot must survive).
//
//   const sim = createSim();  sim.reset(seed);  sim.step(dt);  sim.smack(z) -> "hit" | "poof" | null
//   sim.zombies (a fixed pool; z.on = alive), sim.timeLeft, sim.round, sim.smacked, sim.boards, sim.over, sim.won
//   sim.onEvent = (type, z, a) => {}   types: "spawn", "dig" (a digger pops up), "hit", "poof", "helmet", "babies",
//     "fence" (a = boards lost), "sink", "round" (a = new round), "lift" (a = new round, a new minute), "mend",
//     "king", "drop" (a balloon zombie lets go at the fence), "over", "won", "tick" (a = whole seconds left, last 10)
//
// A zombie: { on, id, kind, lane, u (0 = at the fence .. 1 = the far right of the yard), hp, max, st, t, sp (yard
// fractions per second), scale, baby, phase (walk cycle), flash, hurtT, seen (seconds it has been smackable) }
// states: "rise" (digging up), "walk", "under" (a digger's mound), "pop" (the digger coming up), "squash" (smacked flat,
// about to poof), "hug" (at the fence), "sink" (going back to sleep), "sleep" (gone at sunrise)

export const TOTAL = 180;              // 3:00 on the clock, three 1-minute segments
export const YARD = 24;                // the reference yard (m): walk speeds are in m/s on it
export const POOL = 32;                // + babies
export const QUOTA = (r) => 4 + r;     // smacks to clear round r
// Tuned with the bot below (MINIGAMES.md M9 tuning gate; 30 seeded runs each): the spec draft 0.6 + 0.06 r was beaten by
// 0/10 child-speed bots, because the 1:00 lift drops EVERY player into round 21+. So: spawns/s = base + slope * R where R
// leans on the rounds you reached by smacking (pace) more than on the lift (blend 0.3) - "the faster you go, the more
// spawn" -, a nearly empty yard spawns sooner (eager), a fence down to 2 boards spawns slower (mercy), Big Mama weight 1.
// Result: the gate bot (2.5 taps/s, 0.25 s, 85 %) 30/30, a slower one (2/s, 0.35 s, 80 %) 27/30, a fast one scores more.
export const TUNE = { base: 0.45, slope: 0.025, hard: 2.5, cap: 20, blend: 0.3, eager: 0.2, mercy: 0.6 };
export const RATE = (r) => TUNE.base + TUNE.slope * r; // spawns per second at rate-round r
export const SPEED = (r) => 1.2 * (1 + 0.02 * r);    // m/s on the 24 m yard

// hits to poof, first round, walk speed factor, spawn weight, sprite scale, fence boards it knocks off
export const KINDS = [
  { id: "shambler", name: "Shambler", hp: 1, from: 1, speed: 1.0, w: 10, scale: 1.0, dmg: 1 },
  { id: "runner", name: "Runner", hp: 1, from: 6, speed: 2.0, w: 4, scale: 0.95, dmg: 1 },
  { id: "helmet", name: "Helmet", hp: 2, from: 9, speed: 0.9, w: 4, scale: 1.0, dmg: 1 },
  { id: "digger", name: "Digger", hp: 1, from: 13, speed: 1.1, w: 3, scale: 1.0, dmg: 1 },
  { id: "mama", name: "Big Mama", hp: 4, from: 18, speed: 0.6, w: 1, scale: 1.32, dmg: 1 },
  { id: "balloon", name: "Balloon", hp: 1, from: 21, speed: 0.8, w: 3, scale: 0.95, dmg: 1 },
  { id: "king", name: "King Zombie", hp: 8, from: 28, speed: 0.55, w: 1, scale: 1.36, dmg: 2 },
];
export const K = { SHAMBLER: 0, RUNNER: 1, HELMET: 2, DIGGER: 3, MAMA: 4, BALLOON: 5, KING: 6 };
const BABY_SPEED = 1.3, BABY_SCALE = 0.6;
const RISE = 0.7, POP = 0.45, SQUASH = 0.28, HUG = 0.9, SINK = 0.7;
const DIG_AT = 6 / YARD;               // a digger comes up 6 m from the house
const NEAR_END = 30;                   // the last 30 s: hard kinds x2.5, and the king comes

export function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createSim() {
  const zombies = [];
  for (let i = 0; i < POOL; i++) zombies.push({ on: false, id: 0, kind: 0, lane: 0, u: 0, hp: 0, max: 0, st: "", t: 0, sp: 0, scale: 1, baby: false, phase: 0, flash: 0, hurtT: 0, seen: 0, helmet: false, x0: 0 });
  let rnd = Math.random, nextId = 1, spawnAcc = 0, lastTick = -1, kingDone = false;
  const W = new Array(KINDS.length).fill(0);

  const sim = {
    zombies, onEvent: null,
    timeLeft: TOTAL, round: 1, roundSmacks: 0, smacked: 0, boards: 5, maxBoards: 5, over: false, won: false, running: false,
    demo: false, // the intro: zombies move, nothing spawns, no clock
    plus: false, // past round 30 ("ROUND 30+")
    misses: 0, lost: 0,
    pace: 1, // rounds reached by smacking (a lift does not count): the spawn rate follows it
    get rateRound() { return sim.pace + (sim.round - sim.pace) * TUNE.blend; },
    get alive() { let n = 0; for (const z of zombies) if (z.on && z.st !== "sleep") n++; return n; },
    get minuteIdx() { return sim.timeLeft > 120 ? 0 : sim.timeLeft > 60 ? 1 : 2; },
    get nearEnd() { const r = sim.round % 10; return sim.timeLeft <= NEAR_END || r === 8 || r === 9 || r === 0; },
    reset(seed) {
      rnd = seed === undefined || seed === null ? Math.random : mulberry(seed);
      for (const z of zombies) z.on = false;
      sim.timeLeft = TOTAL; sim.round = 1; sim.pace = 1; sim.roundSmacks = 0; sim.smacked = 0; sim.boards = sim.maxBoards = 5;
      sim.over = sim.won = false; sim.running = false; sim.demo = false; sim.plus = false; sim.misses = 0; sim.lost = 0;
      spawnAcc = 0.6; lastTick = -1; kingDone = false; nextId = 1; sim.pace = 1;
    },
    rnd: () => rnd(),
    smackable(z) { return !!z && z.on && (z.st === "walk" || z.st === "rise" || z.st === "pop"); },
    // one mallet blow on zombie z. "hit" (still standing), "poof" (smacked flat: it counts), null (not smackable)
    smack(z) {
      if (!sim.running || !sim.smackable(z)) { sim.misses++; return null; }
      z.hp--; z.flash = 1; z.hurtT = 0.16;
      if (z.hp > 0) {
        if (z.kind === K.HELMET && z.helmet) { z.helmet = false; emit("helmet", z); }
        z.u = Math.min(1, z.u + 0.012);
        emit("hit", z);
        return "hit";
      }
      z.st = "squash"; z.t = 0;
      sim.smacked++;
      emit("poof", z);
      if (z.kind === K.MAMA && !z.baby) {
        const a = spawn(K.SHAMBLER, z.lane, Math.max(0.03, z.u - 0.035), true), b = spawn(K.SHAMBLER, z.lane, Math.min(1, z.u + 0.04), true);
        emit("babies", z, a && b ? 2 : a || b ? 1 : 0);
      }
      sim.roundSmacks++;
      if (sim.roundSmacks >= QUOTA(sim.round)) {
        sim.roundSmacks = 0;
        sim.pace++;
        if (sim.round < 30) { sim.round++; emit("round", null, sim.round); burst(); }
        else if (!sim.plus) { sim.plus = true; emit("round", null, 30); }
      }
      return "poof";
    },
    step(dt) {
      if (!sim.running || sim.over || sim.won) { animOnly(dt); return; }
      if (sim.demo) { move(dt); return; }
      const before = sim.timeLeft;
      sim.timeLeft = Math.max(0, sim.timeLeft - dt);
      // the minute boundaries: a slow player is lifted to the next ten rounds; one lost fence board is mended
      if (before > 120 && sim.timeLeft <= 120) minute(11, 0);
      if (before > 60 && sim.timeLeft <= 60) minute(21, 1);
      if (before > NEAR_END && sim.timeLeft <= NEAR_END && !kingDone) { kingDone = true; const z = spawn(K.KING, (rnd() * 3) | 0, 0.82 + rnd() * 0.15, false); if (z) emit("king", z); }
      const s = Math.ceil(sim.timeLeft - 1e-6);
      if (s <= 10 && s !== lastTick && sim.timeLeft > 0) { lastTick = s; emit("tick", null, s); }
      // spawning: continuous, faster every round
      const al = sim.alive;
      spawnAcc += RATE(sim.rateRound) * (1 + Math.max(0, 4 - al) * TUNE.eager) * (sim.boards <= 2 ? TUNE.mercy : 1) * dt;
      while (spawnAcc >= 1) {
        spawnAcc -= 1;
        if (sim.alive < TUNE.cap) spawnRandom();
      }
      move(dt);
      if (sim.over) return;
      if (sim.timeLeft <= 0) { sim.won = true; emit("won"); }
    },
    // sunrise: everybody still out yawns and goes back to sleep
    sleepAll() { for (const z of zombies) if (z.on && z.st !== "sleep" && z.st !== "sink") { z.st = "sink"; z.t = 0; emit("sink", z, 1); } },
    // test hook: put a zombie of a kind somewhere
    spawn(kind, lane, u) { return spawn(kind, lane, u, false); },
    clear() { for (const z of zombies) z.on = false; },
  };
  function emit(type, z, a) { if (sim.onEvent) sim.onEvent(type, z || null, a); }
  function minute(r, i) {
    if (sim.round < r) { sim.round = r; sim.roundSmacks = 0; emit("lift", null, r); burst(); }
    if (sim.boards < sim.maxBoards) { sim.boards++; emit("mend", null, i); }
  }
  function burst() { const n = Math.max(2, Math.floor(sim.round / 4)); for (let i = 0; i < n; i++) if (sim.alive < TUNE.cap) spawnRandom(); }
  function pickKind() {
    let tot = 0;
    const hard = sim.nearEnd ? TUNE.hard : 1;
    for (let i = 0; i < KINDS.length; i++) {
      const k = KINDS[i];
      W[i] = sim.round >= k.from ? k.w * (i === 0 ? 1 : hard) : 0;
      tot += W[i];
    }
    let x = rnd() * tot;
    for (let i = 0; i < W.length; i++) { x -= W[i]; if (x <= 0 && W[i] > 0) return i; }
    return 0;
  }
  function spawnRandom() {
    const kind = pickKind();
    const lane = kind === K.BALLOON ? 2 : (rnd() * 3) | 0;
    const z = spawn(kind, lane, 0.4 + rnd() * 0.6, false);
    if (z) emit("spawn", z);
  }
  function spawn(kind, lane, u, baby) {
    let z = null;
    for (const c of zombies) if (!c.on) { z = c; break; }
    if (!z) return null;
    const k = KINDS[kind];
    z.on = true; z.id = nextId++; z.kind = kind; z.lane = lane; z.u = u; z.x0 = u;
    z.baby = !!baby;
    z.hp = z.max = baby ? 1 : k.hp;
    z.scale = baby ? BABY_SCALE : k.scale;
    z.sp = (SPEED(sim.round) * (baby ? BABY_SPEED : k.speed)) / YARD;
    z.st = kind === K.DIGGER && u > DIG_AT + 0.05 ? "under" : "rise";
    z.t = baby ? RISE * 0.5 : 0;
    z.phase = rnd(); z.flash = 0; z.hurtT = 0; z.seen = 0;
    z.helmet = kind === K.HELMET;
    if (baby) emit("spawn", z, 1);
    return z;
  }
  function animOnly(dt) {
    for (const z of zombies) {
      if (!z.on) continue;
      z.t += dt;
      if (z.flash > 0) z.flash = Math.max(0, z.flash - dt * 6);
      if (z.hurtT > 0) z.hurtT -= dt;
      if (z.st === "squash" && z.t >= SQUASH) z.on = false;
      else if (z.st === "sink" && z.t >= SINK) { z.st = "sleep"; z.on = false; }
    }
  }
  function move(dt) {
    for (const z of zombies) {
      if (!z.on) continue;
      z.t += dt;
      if (z.flash > 0) z.flash = Math.max(0, z.flash - dt * 6);
      if (z.hurtT > 0) z.hurtT -= dt;
      if (sim.smackable(z)) z.seen += dt; else z.seen = 0;
      switch (z.st) {
        case "rise": if (z.t >= RISE) { z.st = "walk"; z.t = 0; } break;
        case "pop": if (z.t >= POP) { z.st = "walk"; z.t = 0; } break;
        case "squash": if (z.t >= SQUASH) z.on = false; continue;
        case "hug": if (z.t >= HUG) { z.st = "sink"; z.t = 0; emit("sink", z, 0); } continue;
        case "sink": if (z.t >= SINK) { z.st = "sleep"; z.on = false; } continue;
        default: break;
      }
      if (z.st === "rise" || z.st === "pop") continue;
      const slow = z.hurtT > 0 ? 0.15 : 1;
      z.u -= z.sp * dt * slow;
      z.phase += dt * (1.6 + z.sp * YARD * 0.9);
      if (z.st === "under" && z.u <= DIG_AT) { z.st = "pop"; z.t = 0; emit("dig", z); continue; }
      if (z.u <= 0) {
        z.u = 0;
        z.st = "hug"; z.t = 0;
        const d = z.baby ? 1 : KINDS[z.kind].dmg;
        if (z.kind === K.BALLOON) emit("drop", z);
        sim.boards = Math.max(0, sim.boards - d);
        sim.lost += d;
        emit("fence", z, d);
        if (sim.boards <= 0) { sim.over = true; emit("over"); return; }
      }
    }
  }
  return sim;
}

// The tuning gate's bot (MINIGAMES.md M9): taps at most `rate` times a second, reacts after `react` seconds, and
// `acc` of its taps land. It goes for whoever reaches the fence first. Returns { survived, smacked, boards, round }.
export function runBot(seed, o) {
  o = o || {};
  const rate = o.rate || 2.5, react = o.react === undefined ? 0.25 : o.react, acc = o.acc === undefined ? 0.85 : o.acc, dt = 1 / 60;
  const sim = createSim();
  sim.reset(seed);
  sim.running = true;
  const r2 = mulberry((seed * 7919 + 17) >>> 0);
  let cd = 0;
  while (!sim.over && !sim.won) {
    sim.step(dt);
    cd -= dt;
    if (cd > 0) continue;
    let best = null, bt = Infinity;
    for (const z of sim.zombies) {
      if (!sim.smackable(z) || z.seen < react) continue;
      const eta = z.u / Math.max(1e-3, z.sp);
      if (eta < bt) { bt = eta; best = z; }
    }
    if (!best) continue;
    cd = 1 / rate;
    if (r2() < acc) sim.smack(best); else sim.misses++;
  }
  return { survived: sim.won, smacked: sim.smacked, boards: sim.boards, round: sim.round, lost: sim.lost, timeLeft: sim.timeLeft };
}
