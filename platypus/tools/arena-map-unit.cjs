// arena-map-unit.cjs - node tests for the arena BUILD modules (ARENA.md A11, A14.3 "tools/arena-map-unit.cjs").
//   node tools/arena-map-unit.cjs
// Covers: mergeSector commutative / idempotent / associative (2,000 random cases), tombstones beat older and equal
// pieces, a newer piece (undo) beats a tombstone, a delete from a device whose clock is 3 days behind still wins
// (Lamport u), a FULL sector <= 3,900 bytes, caps in a stable order, protected zones + the spawn-pad 6 m band,
// junk records, seeds when missing, a mocked kv with a racing second writer (and kvPut's blind re-put) -> both
// edits survive the verify-retry, the vandalism guard ({} / empty p / junk healed from the cache and re-put ONCE per
// 10 minutes), the seed layout itself, and (with the vendored three.js, no browser) arena-pieces.js heights /
// effects / spinner / mover / budget and arena-build.js rules (rates, caps, the 5-minute delete rule, undo, edits
// from peers: a forged edit from a non-permitted peer is ignored).
const path = require("path");
const { pathToFileURL } = require("url");
const SRC = path.join(__dirname, "..", "src");
const imp = (f) => import(pathToFileURL(path.join(SRC, f)).href);
const fails = [];
let passes = 0;
function check(ok, what) { if (ok) passes++; else { fails.push(what); console.log("  FAIL " + what); } }
function section(t) { console.log("-- " + t); }

function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }

function mockKv(opts = {}) {
  const store = new Map();
  const st = { gets: 0, puts: 0, putLog: [] };
  const delay = opts.delay || 0;
  const tick = () => new Promise((r) => setTimeout(r, delay));
  let down = false;
  const api = {
    async kvGet(sub) {
      await tick(); st.gets++;
      if (down) return { ok: false, reason: "network" };
      return { ok: true, data: store.has(sub) ? JSON.parse(store.get(sub)) : null, id: store.has(sub) ? "x" + sub : null };
    },
    async kvPut(sub, v) {
      await tick();
      if (down) return { ok: false, reason: "network" };
      const s = JSON.stringify(v);
      if (s.length > 4000) return { ok: false, reason: "big" };
      st.puts++; st.putLog.push(sub);
      store.set(sub, s);
      if (opts.afterPut) opts.afterPut(sub, v, api, store);
      return { ok: true };
    },
  };
  return { api, store, st, setDown: (d) => { down = d; }, raw: (sub) => (store.has(sub) ? JSON.parse(store.get(sub)) : null), set: (sub, v) => store.set(sub, JSON.stringify(v)) };
}
function memStorage() { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m }; }
const fastSleep = (ms) => new Promise((r) => setTimeout(r, Math.max(1, ms / 40)));

(async () => {
  const D = await imp("arena-data.js");
  const M = await imp("arena-map.js");
  const { mergeSector, validateSector, trimSector, capPieces, sectorBytes, createArenaMap, recKind, pieceOk, newId } = M;
  const EPOCH = Date.UTC(2026, 11, 1);

  // ------------------------------------------------------------------------------------------------------------
  section("data: palette + seeds");
  check(D.TYPES.length === 22, "22 types");
  check(D.TYPES.map((t) => t.id).join(",") === "grass,tallgrass,flowers,bush,oak,pine,stone,boulder,wall,path,block,plank,pillar,ramp,jump,speed,spinner,lava,mover,flag,bell,hoop", "type order is the A11.1 table (index = position, forever)");
  check(D.TYPES.reduce((n, t) => n + t.cap, 0) >= 400, "caps sum past the 400 total");
  check(D.SEED.every((s) => s.length <= 40), "every sector's seeds <= 40 (" + D.SEED.map((s) => s.length).join(",") + ")");
  check(D.SEED_COUNT >= 90 && D.SEED_COUNT <= 130, "seed count sensible: " + D.SEED_COUNT);
  let seedOk = true;
  D.SEED.forEach((sec, s) => sec.forEach((r) => { if (!pieceOk(r, s) || r[6] !== 0 || !/^s\d{4}$/.test(r[0])) { seedOk = false; console.log("   bad seed", r); } }));
  check(seedOk, "every seed is valid, u 0, id s####, in its own sector, clear of every protected zone / spawn band");
  const seedIds = new Set(D.SEED.flat().map((r) => r[0]));
  check(seedIds.size === D.SEED_COUNT, "seed ids unique");
  const wob = D.SEED.flat().filter((r) => r[2] > 0 && Math.abs(r[4]) < 160);
  check(wob.some((r) => D.TYPES[r[1]].id === "bell") && wob.some((r) => D.TYPES[r[1]].id === "jump") && wob.some((r) => D.TYPES[r[1]].id === "mover") &&
    wob.some((r) => D.TYPES[r[1]].id === "spinner") && wob.some((r) => D.TYPES[r[1]].id === "lava") && wob.some((r) => D.TYPES[r[1]].id === "flag"), "the Wobble Run has bell, jump pad, mover, spinner, lava, flag");
  const woods = D.SEED.flat().filter((r) => r[2] < -200);
  check(woods.filter((r) => D.TYPES[r[1]].id === "oak").length === 8 && woods.filter((r) => D.TYPES[r[1]].id === "pine").length === 6 && woods.filter((r) => D.TYPES[r[1]].id === "tallgrass").length === 10, "the woods: 8 oaks, 6 pines, 10 tall grass");
  check(D.sectorOf(0, 10) === 0 && D.sectorOf(10, 0.01) === 1 && D.sectorOf(10, -0.01) === 2 && D.sectorOf(-0.01, -10) === 4 && D.sectorOf(-10, 0.01) === 6 && D.sectorOf(-0.01, 10) === 7, "sector wedges measured from +Z toward +X");

  // ------------------------------------------------------------------------------------------------------------
  section("zones + validation (A11.5 / A11.7)");
  const T = D.TYPE_INDEX;
  const P = (type, x, z, y = 0, r = 0, u = 1, id = "abcde") => [id, T[type], Math.round(x * 10), Math.round(y * 10), Math.round(z * 10), r, u];
  check(!pieceOk(P("block", 18, 0)), "block on a spawn pad refused");
  check(!pieceOk(P("grass", 18, 1)), "grass ON a spawn pad refused");
  check(pieceOk(P("grass", 18, 5)), "grass in the 6 m band allowed (walk-over)");
  check(pieceOk(P("tallgrass", 18, 5)) && pieceOk(P("flowers", 18, 5)) && pieceOk(P("path", 18, 5)), "tall grass / flowers / stone path allowed in the band");
  for (const t of ["lava", "spinner", "jump", "speed", "wall", "boulder", "block", "pillar", "oak", "pine", "bush", "bell", "mover"]) {
    check(!pieceOk(P(t, 18, 5)), t + " refused in the spawn band");
  }
  check(!pieceOk(P("block", 3, 3)), "block in the Splash Pool refused");
  check(!pieceOk(P("grass", 0, 28)), "grass on the throne refused");
  check(!pieceOk(P("grass", 0, -30)), "grass on the training dummies refused");
  check(!pieceOk(P("grass", 0, 40.5)), "outside r 40 refused");
  check(pieceOk(P("block", 12, 26)), "block in open ground ok");
  check(!pieceOk(P("block", 12, 26, 12.5)), "y over 12 m refused");
  check(!pieceOk(["ABCDE", 10, 120, 0, 260, 0, 1]) && !pieceOk(["abcd", 10, 120, 0, 260, 0, 1]) && !pieceOk(["abcde", 22, 120, 0, 260, 0, 1]) &&
    !pieceOk(["abcde", 10, 120, 0, 260, 8, 1]) && !pieceOk(["abcde", 10, 120.5, 0, 260, 0, 1]) && !pieceOk(["abcde", 10, 120, 0, 260, 0, -1]) &&
    !pieceOk(["abcde", 10, 120, 0, 260, 0, 2 ** 31 + 1]) && !pieceOk(["abcde", 10, 120, 0, 260, 0]) && !pieceOk(null), "bad shapes refused");
  check(recKind(["abcde", -1, 0, 0, 0, 0, 5]) === -1 && recKind(["abcde", -1, 1, 0, 0, 0, 5]) === 0, "tombstone shape");
  check(pieceOk(["abcde", 10, 120, 0, 260, 0, 2 ** 31]), "u up to 2^31 accepted (Lamport, never compared with the clock)");

  // ------------------------------------------------------------------------------------------------------------
  section("mergeSector algebra (2,000 random cases)");
  const R = rng(42);
  const ids = Array.from({ length: 14 }, (_, i) => "p" + String(i).padStart(4, "0").replace(/\d/g, (d) => "abcdefghij"[d]));
  function randSec() {
    const sec = { v: 1, p: [], d: [] };
    for (const id of ids) {
      const k = R();
      if (k < 0.45) continue;
      const u = Math.floor(R() * 6);
      if (k < 0.7) sec.d.push([id, -1, 0, 0, 0, 0, u]);
      else sec.p.push([id, Math.floor(R() * 22), 100 + Math.floor(R() * 3) * 10, Math.floor(R() * 3) * 5, 260, Math.floor(R() * 8), u]);
    }
    return sec;
  }
  const J = (x) => JSON.stringify(x);
  let comm = true, idem = true, assoc = true;
  for (let i = 0; i < 2000; i++) {
    const a = randSec(), b = randSec(), c = randSec();
    if (J(mergeSector(a, b)) !== J(mergeSector(b, a))) comm = false;
    if (J(mergeSector(mergeSector(a, b), b)) !== J(mergeSector(a, b)) || J(mergeSector(a, a)) !== J(mergeSector(a, null))) idem = false;
    if (J(mergeSector(mergeSector(a, b), c)) !== J(mergeSector(a, mergeSector(b, c)))) assoc = false;
  }
  check(comm, "commutative"); check(idem, "idempotent"); check(assoc, "associative");
  const pc = ["aaaaa", 10, 120, 0, 260, 0, 7];
  check(mergeSector({ v: 1, p: [pc], d: [] }, { v: 1, p: [], d: [["aaaaa", -1, 0, 0, 0, 0, 7]] }).p.length === 0, "a tombstone beats a piece with EQUAL u");
  check(mergeSector({ v: 1, p: [pc], d: [] }, { v: 1, p: [], d: [["aaaaa", -1, 0, 0, 0, 0, 6]] }).p.length === 1, "a newer piece beats an older tombstone");
  check(mergeSector({ v: 1, p: [["aaaaa", 10, 120, 0, 260, 0, 9]], d: [] }, { v: 1, p: [], d: [["aaaaa", -1, 0, 0, 0, 0, 8]] }).p.length === 1, "re-adding with a higher u (undo of a delete) wins");

  // ------------------------------------------------------------------------------------------------------------
  section("full sector, trim, caps");
  const full = { v: 1, p: [], d: [] };
  for (let i = 0; i < 70; i++) full.p.push([newId(rng(i + 1)), 21, -280 - (i % 9), 120, -280 - (i % 7), 7, 2147483000 + i]);
  for (let i = 0; i < 50; i++) full.d.push([newId(rng(i + 500)), -1, 0, 0, 0, 0, 2147480000 + i]);
  const tr = trimSector(full);
  check(sectorBytes(tr) <= 3900, "a full worst-case sector trims to <= 3,900 bytes (" + sectorBytes(tr) + ")");
  check(tr.p.length === 60 && tr.d.length === 40, "60 pieces + 40 tombstones kept (" + tr.p.length + "/" + tr.d.length + ")");
  check(tr.p.every((r) => r[6] <= 2147483059), "the stable cap order keeps the LOWEST u pieces");
  check(Math.min(...tr.d.map((r) => r[6])) === 2147480010, "the OLDEST tombstones beyond 40 are dropped");
  const many = [];
  const r2 = rng(9);
  for (let i = 0; i < 700; i++) {
    const ang = r2() * Math.PI * 2, rad = 12 + r2() * 26;
    const rec = [newId(r2), Math.floor(r2() * 22), Math.round(Math.sin(ang) * rad * 10), 0, Math.round(Math.cos(ang) * rad * 10), 0, Math.floor(r2() * 50)];
    if (pieceOk(rec)) many.push(rec);
  }
  const k1 = capPieces(many), k2 = capPieces(many.slice().reverse()), k3 = capPieces(many.slice().sort(() => r2() - 0.5));
  check(J(k1.map((r) => r[0]).sort()) === J(k2.map((r) => r[0]).sort()) && J(k1.map((r) => r[0]).sort()) === J(k3.map((r) => r[0]).sort()), "caps: the same kept set whatever the order");
  check(k1.length <= 400, "<= 400 total (" + k1.length + ")");
  const perT = new Array(22).fill(0); k1.forEach((r) => perT[r[1]]++);
  check(perT.every((n, i) => n <= D.TYPES[i].cap), "per-type caps held");
  const perS = new Array(8).fill(0); k1.forEach((r) => perS[D.sectorOf(r[2], r[4])]++);
  check(perS.every((n) => n <= 60), "<= 60 per sector");

  // ------------------------------------------------------------------------------------------------------------
  section("junk records");
  check(validateSector(null, 0).missing === true, "null = missing (-> seeds)");
  for (const [j, what] of [[{}, "{}"], [{ v: 2, p: [] }, "v 2"], [{ v: 1, p: "x" }, "p not an array"], [[1, 2], "an array"], [12345, "a number"], ["junk", "a string"],
    [{ v: 1, p: [], d: 5 }, "d not an array"], [{ v: 1, p: Array.from({ length: 200 }, () => ["aaaaa", 1, 1, 1, 1, 1, 1]) }, "over 4,000 bytes"]]) {
    check(!validateSector(j, 0).ok, "junk refused: " + what);
  }
  const part = validateSector({ v: 1, p: [["zzzzz", 0, 40, 0, 240, 0, 3], ["bad!!", 0, 40, 0, 240, 0, 3], ["yyyyy", 10, 400, 0, 10, 0, 3]], d: [["xxxxx", -1, 0, 0, 0, 0, 1], "nope"] }, 0);
  check(part.ok && part.sec.p.length === 1 && part.sec.d.length === 1 && part.bad === 3, "bad entries dropped one by one (a wrong-sector piece too)");

  // ------------------------------------------------------------------------------------------------------------
  section("map: seeds, load, save, Lamport");
  {
    const kv = mockKv();
    const m = createArenaMap({ store: async () => kv.api, ns: "arenat-unit", storage: memStorage(), sleep: fastSleep });
    check(m.count === D.SEED_COUNT, "before any load: the seed map (" + m.count + ")");
    const r = await m.load();
    check(r.ok && m.online === true && m.count === D.SEED_COUNT, "load with no records: seeds");
    check(kv.st.gets === 8, "a load is 8 kv GETs (" + kv.st.gets + ")");
    const off = createArenaMap({ store: async () => null, storage: memStorage() });
    const ro = await off.load();
    check(!ro.ok && ro.offline && off.online === false && off.count === D.SEED_COUNT, "no kv: offline, seeds drawn");
  }
  {
    const kv = mockKv();
    const now0 = Date.now();
    const A = createArenaMap({ store: async () => kv.api, ns: "arenat-u", storage: memStorage(), sleep: fastSleep, now: () => now0 });
    const B = createArenaMap({ store: async () => kv.api, ns: "arenat-u", storage: memStorage(), sleep: fastSleep, now: () => now0 - 3 * 86400000 });
    await A.load(); await B.load();
    const rec = A.make(T.block, 12, 0, 26, 0);
    check(rec[6] >= Math.floor((now0 - EPOCH) / 1000), "u = wall seconds since the epoch on a right clock");
    A.apply(rec, true);
    check(A.dirty === 1, "own edit marks its sector dirty");
    await A.flush();
    check(A.dirty === 0 && kv.raw("arenat-u:s0").p.some((x) => x[0] === rec[0]), "flush saved it to kv");
    await B.load();
    check(!!B.get(rec[0]), "the other device sees it after a load");
    const t = B.tomb(rec[0]);
    check(t[6] >= rec[6] + 1, "a tombstone from a clock 3 days behind still gets u > the piece's u (" + t[6] + " > " + rec[6] + ")");
    B.apply(t, true); await B.flush();
    await A.load();
    check(!A.get(rec[0]), "...and the delete wins everywhere");
    // undo of a delete: same id, higher u
    const back = A.make(T.block, 12, 0, 26, 0, rec[0]);
    check(back[0] === rec[0] && back[6] > t[6], "re-add with the same id gets u above the tombstone");
    A.apply(back, true); await A.flush(); await B.load();
    check(!!B.get(rec[0]), "the undo reaches the other device");
  }

  section("map: a racing second writer (kvPut's blind re-put) -> both edits survive");
  {
    let rePut = null;
    const kv = mockKv({ delay: 3, afterPut: (sub, v, api, store) => {
      // the first put of writer B is blindly written AGAIN a moment later (platyfy-online writeKey's own retry with
      // mutate: () => value) - it clobbers whatever writer A merged in between
      if (rePut === "armed" && sub === "arenat-race:s0") { rePut = "done"; const stale = JSON.stringify(v); setTimeout(() => store.set(sub, stale), 20); }
    } });
    const logs = [];
    const A = createArenaMap({ store: async () => kv.api, ns: "arenat-race", storage: memStorage(), sleep: fastSleep, log: (m) => logs.push("A " + m) });
    const B = createArenaMap({ store: async () => kv.api, ns: "arenat-race", storage: memStorage(), sleep: fastSleep, log: (m) => logs.push("B " + m) });
    await A.load(); await B.load();
    const ra = A.make(T.block, 11, 0, 26, 0), rb = B.make(T.pillar, 14, 0, 30, 0);
    A.apply(ra, true); B.apply(rb, true);
    rePut = "armed";
    const pb = B.flush();
    await new Promise((r) => setTimeout(r, 8));
    const pa = A.flush();
    await Promise.all([pa, pb]);
    await A.flush(); await B.flush();
    const fin = kv.raw("arenat-race:s0");
    check(fin && fin.p.some((x) => x[0] === ra[0]) && fin.p.some((x) => x[0] === rb[0]), "both edits are in kv after the verify-retry");
    check(logs.some((l) => /lost a race/.test(l)), "a race was detected and merged again (" + logs.length + " log lines)");
    check(A.dirty === 0 && B.dirty === 0, "nothing left dirty");
  }

  section("map: the vandalism guard");
  {
    let t = Date.now();
    const kv = mockKv();
    const disk = memStorage();
    const m1 = createArenaMap({ store: async () => kv.api, ns: "arenat-van", storage: disk, sleep: fastSleep, now: () => t });
    await m1.load();
    const a = m1.make(T.block, 12, 0, 26, 0), b = m1.make(T.oak, 22, 0, 28, 0);
    m1.apply(a, true); m1.apply(b, true);
    await m1.flush();
    const good = kv.raw("arenat-van:s0");
    check(good.p.length === D.SEED[0].length + 2, "sector saved with 2 new pieces");
    for (const [junk, what] of [[{}, "{}"], [{ v: 1, p: [], d: [] }, "an empty p"], ["garbage", "junk text"], [{ v: 1, p: [["zzzzz", 99, 0, 0, 0, 0, 0]], d: [] }, "bad entries only"]]) {
      t += 11 * 60000;
      kv.set("arenat-van:s0", junk);
      const puts0 = kv.st.puts;
      const m2 = createArenaMap({ store: async () => kv.api, ns: "arenat-van", storage: disk, sleep: fastSleep, now: () => t });
      const r = await m2.load();
      check(!!m2.get(a[0]) && !!m2.get(b[0]), "overwritten with " + what + ": the pieces are still drawn (from the cache)");
      check(r.healed.includes(0), "...sector 0 flagged for healing");
      await m2.flush();
      const healed = kv.raw("arenat-van:s0");
      check(healed && healed.v === 1 && healed.p.some((x) => x[0] === a[0]) && healed.p.some((x) => x[0] === b[0]), "...and put back into kv");
      check(kv.st.puts - puts0 >= 1 && kv.st.puts - puts0 <= 3, "...with 1-3 puts (" + (kv.st.puts - puts0) + ")");
      // the same client within 10 minutes: draws from the cache but does not re-put again
      kv.set("arenat-van:s0", junk);
      const puts1 = kv.st.puts;
      const r2b = await m2.load();
      await m2.flush();
      check(!r2b.healed.includes(0) && kv.st.puts === puts1 && !!m2.get(a[0]), "...a second attack within 10 minutes: still drawn, NOT re-put (once per 10 min)");
      kv.set("arenat-van:s0", healed);
    }
    // a LEGAL delete leaves a tombstone: that is not vandalism
    t += 11 * 60000;
    const m3 = createArenaMap({ store: async () => kv.api, ns: "arenat-van", storage: disk, sleep: fastSleep, now: () => t });
    await m3.load();
    m3.apply(m3.tomb(a[0]), true); await m3.flush();
    const disk2 = memStorage(); disk2.setItem("platypus.arena.map.v1", disk.getItem("platypus.arena.map.v1"));
    const m4 = createArenaMap({ store: async () => kv.api, ns: "arenat-van", storage: disk, sleep: fastSleep, now: () => t + 1000 });
    const r4 = await m4.load();
    check(!m4.get(a[0]) && !r4.healed.length, "a legal delete (tombstone) is not treated as vandalism");
  }

  section("map: per-type cap + sector full + check() reasons");
  {
    const kv = mockKv();
    const m = createArenaMap({ store: async () => kv.api, ns: "arenat-cap", storage: memStorage(), sleep: fastSleep });
    await m.load();
    check(m.check(T.block, 18, 0, 0) === "pad" && m.check(T.block, 18, 0, 5) === "spawn" && m.check(T.block, 2, 0, 2) === "pool" &&
      m.check(T.block, 0, 0, 29) === "throne" && m.check(T.block, 0, 0, -30) === "dummy" && m.check(T.block, 0, 0, 41) === "out", "check() reasons for every zone");
    let placed = 0;
    for (let i = 0; i < 8 && placed < 5; i++) { const r = m.make(T.bell, 6 + i * 2, 0, 33, 0); if (!m.check(T.bell, 6 + i * 2, 0, 33)) { m.apply(r, true); placed++; } }
    check(m.check(T.bell, 4, 0, 36) === "cap", "the 7th bell (cap 6) refused");
    let n = 0;
    for (let i = 0; i < 80 && !m.check(T.grass, 5, 0, 36) ; i++) { /* noop */ }
    for (let x = -14; x <= 14 && m.sector(7).p.length < 60; x += 1) for (let z = 20; z <= 38 && m.sector(7).p.length < 60; z += 3) {
      if (D.sectorOf(x - 0.01, z) !== 7 || m.check(T.path, x - 0.01, 0, z)) continue; m.apply(m.make(T.path, x - 0.01, 0, z, 0), true); n++;
    }
    check(m.sector(7).p.length === 60 && m.check(T.stone, -6, 0, 30) === "sectorFull", "a full sector (60) refuses new pieces");
    const s7 = trimSector(m.sector(7));
    check(sectorBytes(s7) <= 3900, "that full sector is <= 3,900 bytes (" + sectorBytes(s7) + ")");
  }

  // ------------------------------------------------------------------------------------------------------------
  section("arena-pieces (node, vendored three.js)");
  const THREE = await import(pathToFileURL(path.join(__dirname, "..", "vendor", "three.module.js")).href);
  const PC = await imp("arena-pieces.js");
  let clockMs = 1700000000000;
  const pieces = PC.createArenaPieces({ THREE }, { now: () => clockMs });
  let triOk = true;
  for (let i = 0; i < 22; i++) if (pieces.triOne(i) > D.TYPES[i].tris) { triOk = false; console.log("   over budget", D.TYPES[i].id, pieces.triOne(i), ">", D.TYPES[i].tris); }
  check(triOk, "every type within its A11.1 triangle budget");
  pieces.add(["blk01", T.block, 50, 0, 50, 0, 1]);
  check(Math.abs(pieces.heightAt(5, 5) - 1) < 1e-6 && Math.abs(pieces.heightAt(5.4, 4.6) - 1) < 1e-6 && pieces.heightAt(6.2, 5) === -1000, "block: top 1 m over its 1x1 footprint, nothing beside it");
  pieces.add(["blk02", T.block, 50, 10, 50, 0, 2]);
  check(Math.abs(pieces.heightAt(5, 5) - 2) < 1e-6, "a stacked block: top 2 m");
  pieces.remove("blk02");
  check(Math.abs(pieces.heightAt(5, 5) - 1) < 1e-6, "removing it recomputes the cells under it");
  check(Math.abs(pieces.footprintTop(T.block, 5, 5, 0) - 1) < 1e-6 && pieces.footprintTop(T.block, 9, 9, 0) === 0, "footprintTop: stacks on the block, 0 on open ground");
  pieces.add(["ramp1", T.ramp, 100, 0, 100, 0, 1]);
  const h0 = pieces.heightAt(10, 9.2), h1 = pieces.heightAt(10, 10.8);
  check(h0 < 0.3 && h1 > 0.7 && h1 <= 1, "ramp rises toward +Z (" + h0.toFixed(2) + " -> " + h1.toFixed(2) + ")");
  pieces.add(["ramp2", T.ramp, 140, 0, 100, 2, 1]);
  check(pieces.heightAt(13.2, 10) < 0.3 && pieces.heightAt(14.8, 10) > 0.7, "a ramp turned 90 deg rises toward +X");
  let stepOk = true;
  for (let z = 9.0; z < 11; z += 0.1) { const a = Math.max(0, pieces.heightAt(10, z)), b = Math.max(0, pieces.heightAt(10, z + 0.1)); if (b - a > 0.45) stepOk = false; }
  check(stepOk, "the ramp has no step taller than maxStep 0.45 (walkable)");
  pieces.add(["pill1", T.pillar, -100, 0, 100, 0, 1]);
  check(Math.abs(pieces.heightAt(-10, 10) - 2) < 1e-6 && pieces.heightAt(-10.7, 10) === -1000, "pillar: round top at 2 m");
  pieces.add(["bush1", T.bush, -100, 0, -100, 0, 1]);
  pieces.add(["oak01", T.oak, -150, 0, -100, 0, 1]);
  check(pieces.colliders.length === 2 && pieces.colliders.every((c) => c.on && c.r > 0.2), "bush + oak trunk give circle colliders");
  check(pieces.heightAt(-10, -10) === -1000, "a bush is not standable");
  // effects
  pieces.add(["jump1", T.jump, 200, 0, 0, 0, 1]);
  pieces.add(["lava1", T.lava, 200, 0, 40, 0, 1]);
  pieces.add(["spd01", T.speed, 200, 0, 80, 0, 1]);
  pieces.add(["flag1", T.flag, 240, 0, 0, 0, 1]);
  pieces.add(["bell1", T.bell, 240, 0, 40, 0, 1]);
  pieces.add(["hoop1", T.hoop, 240, 0, 80, 0, 1]);
  pieces.add(["tgr01", T.tallgrass, 280, 0, 0, 0, 1]);
  check(pieces.effectAt(20, 0.15, 0) === PC.FX_JUMP && pieces.lastId === "jump1", "jump pad effect on its top");
  check(pieces.effectAt(20, 2, 0) === PC.FX_NONE, "no jump effect high above it");
  check(pieces.effectAt(20, 0.05, 4) === PC.FX_LAVA, "lava effect");
  check(pieces.effectAt(20, 0.05, 8) === PC.FX_SPEED, "speed pad effect");
  check(pieces.effectAt(24, 0, 0.5) === PC.FX_FLAG, "checkpoint flag effect");
  check(pieces.effectAt(24, 0, 4.8) === PC.FX_BELL, "bell in reach");
  check(pieces.effectAt(24, 1.1, 8) === PC.FX_HOOP && pieces.effectAt(24, 1.1, 9) !== PC.FX_HOOP, "hoop: inside the ring plane only");
  check(pieces.effectAt(28, 0, 0) === PC.FX_TALLGRASS && pieces.effectAt(28, 1.5, 0) === PC.FX_NONE, "tall grass hides you inside it");
  // the standard player effects
  const player = { x: 20, y: 0.15, z: 0, vy: 0, grounded: true, maxSpeed: 3, speed: 0, kx: 0, kz: 0, airT: 0 };
  let hooks = { j: 0, l: 0, s: 0, f: 0, sp: 0 };
  const H = { onJump: () => hooks.j++, onLava: () => hooks.l++, onSpeed: () => hooks.s++, onFlag: () => hooks.f++, onSpin: () => hooks.sp++ };
  pieces.play(0.016, player, H);
  check(player.vy === 13 && !player.grounded && hooks.j === 1, "jump pad launches vy 13");
  Object.assign(player, { x: 20, y: 0.05, z: 8, vy: 0, grounded: true });
  pieces.play(0.016, player, H);
  check(Math.abs(player.maxSpeed - 5.4) < 1e-9 && hooks.s === 1, "speed pad: x1.8");
  Object.assign(player, { x: 50, z: 50, y: 1 });
  for (let i = 0; i < 100; i++) pieces.play(0.016, player, H);
  check(player.maxSpeed === 3, "speed boost ends after 1.5 s");
  Object.assign(player, { x: 20, y: 0.05, z: 4 });
  pieces.play(0.016, player, H); pieces.play(0.016, player, H);
  check(hooks.l === 1, "lava fires once (then a short guard)");
  Object.assign(player, { x: 24, y: 0, z: 0.4 });
  pieces.play(0.016, player, H); pieces.play(0.016, player, H);
  check(hooks.f === 1, "a flag fires once until another flag");
  // spinner
  pieces.add(["spin1", T.spinner, -300, 0, 0, 0, 1]);
  pieces.update(0.016);
  const ent = pieces.entry("spin1");
  const ang = ent.ang;
  const bx = -30 + Math.cos(ang) * 1.0, bz = 0 - Math.sin(ang) * 1.0;   // a point ON the bar (local X)
  const so = { kx: 0, kz: 0 };
  check(pieces.spinnerHit(bx, 0, bz, so) && Math.hypot(so.kx, so.kz) > 4, "spinner bar knocks you back (" + Math.hypot(so.kx, so.kz).toFixed(1) + " m/s)");
  check(!pieces.spinnerHit(bx, 1.0, bz, so), "...unless you are 0.5 m above it");
  const px2 = -30 + Math.cos(ang + Math.PI / 2) * 1.0, pz2 = 0 - Math.sin(ang + Math.PI / 2) * 1.0;
  check(!pieces.spinnerHit(px2, 0, pz2, so), "...and not where the bar is not");
  clockMs += 1000; pieces.update(1);
  check(Math.abs(((pieces.entry("spin1").ang - ang + Math.PI * 4) % (Math.PI * 2)) - 1.2) < 1e-6, "spins 1.2 rad/s from the shared clock");
  // mover
  pieces.add(["mov01", T.mover, 0, 15, -300, 2, 1]);  // faces +X
  clockMs += 16; pieces.update(0.016);
  const me = pieces.entry("mov01");
  const cx0 = me.cx;
  clockMs += 100; pieces.update(0.1);
  const co = { dx: 0, dy: 0, dz: 0 };
  check(pieces.carryAt(me.cx, me.cz, co) && Math.abs(co.dx - (me.cx - cx0)) < 1e-9 && co.dz === 0 && Math.abs(co.dx) > 0, "mover: carryAt gives this frame's delta along its facing");
  check(Math.abs(pieces.heightAt(me.cx, me.cz) - 1.8) < 1e-6, "mover: standable top follows it (1.8 m)");
  check(Math.abs(me.cx) <= 2.0001, "mover stays within +-2 m");
  // pick + highlight
  check(pieces.pick(5.1, 5.0) === "blk01" && pieces.pick(7, 7) === null, "pick finds the block, nothing far away");
  pieces.highlight("blk01"); check(pieces.highlighted === "blk01", "highlight");
  pieces.remove("blk01", true); check(pieces.highlighted === null, "removing the highlighted piece clears it");
  // the full map budget
  const fullP = PC.createArenaPieces({ THREE }, { now: () => clockMs });
  const order = [4, 21, 20, 5, 7, 3, 19, 1, 2, 14, 16, 6, 8, 12, 0, 10, 9, 11, 13, 15, 17, 18];
  const worst = [];
  let k = 0;
  for (const ty of order) for (let i = 0; i < D.TYPES[ty].cap && worst.length < 400; i++) worst.push(["w" + (k++).toString(36).padStart(4, "0"), ty, (k % 60) * 10 - 300, 0, Math.floor(k / 60) * 10 - 300, 0, 1]);
  fullP.setAll(worst);
  const stFull = fullP.stats;
  check(stFull.count === 400, "worst-case map: 400 pieces drawn");
  check(stFull.tris <= 52000, "worst-case map <= 52k tris (" + stFull.tris + ")");
  check(stFull.calls + stFull.shadowCalls <= 28, "worst-case map <= 28 calls incl. shadow (" + stFull.calls + " + " + stFull.shadowCalls + ")");
  const allTypes = [];
  for (let ty = 0; ty < 22; ty++) allTypes.push(["t" + ty.toString(36).padStart(4, "0"), ty, ty * 20 - 200, 0, 100, 0, 1]);
  fullP.setAll(allTypes);
  check(fullP.stats.calls === 23 && fullP.stats.shadowCalls === 5, "every type present: 23 calls (22 + flag cloth) + 5 shadow");

  // ------------------------------------------------------------------------------------------------------------
  section("arena-build rules (node, stub ctx / net)");
  const B = await imp("arena-build.js");
  {
    const kv = mockKv();
    const map = createArenaMap({ store: async () => kv.api, ns: "arenat-bld", storage: memStorage(), sleep: fastSleep });
    const pz = PC.createArenaPieces({ THREE }, { now: () => clockMs });
    const player = { x: 10, y: 0, z: 26, yaw: 0, maxSpeed: 3, speed: 0, grounded: true, vy: 0, kx: 0, kz: 0 };
    let pmode = "none";
    const ctx = { THREE, player, cam: { wantDist: 3.7, maxDist: 6.5, pitch: 0.42, manualT: 0 }, setPointerMode: (m) => { pmode = m; },
      screenToPlane: (sx, sy, nx, ny, nz, c, out) => { out.x = sx / 10 - 50; out.y = c; out.z = sy / 10 - 50; return true; } };
    let perms = { build: true, del: false, reason: "" };
    const sent = [];
    const net = { status: "online", event: (ev) => { sent.push(ev); return sent.length; }, peers: new Map(), leader: () => ({ pid: "aaaaaaaaaaaa", relayId: "me", me: true }) };
    const auiLog = [];
    const aui = { build: { show: (cards, s) => auiLog.push(["show", cards.length, Object.assign({}, s)]), set: (s) => auiLog.push(["set", Object.assign({}, s)]), hide: () => auiLog.push(["hide"]) } };
    let myBoss = { b: ["cccccccccccc"], f: [] };
    const b = B.createArenaBuild({ ctx, map, pieces: pz, net, aui, may: () => perms, myBoss: () => myBoss, updatePieces: true });
    await b.start();
    check(pz.count === D.SEED_COUNT, "start(): the map is drawn into the pieces (" + pz.count + ")");
    check(b.open() === true && b.active && pmode === "build", "open(): build mode + the build pointer mode");
    check(auiLog[0] && auiLog[0][0] === "show" && auiLog[0][1] === 22, "palette shown with 22 cards");
    for (let i = 0; i < 30; i++) b.update(0.05);
    check(ctx.cam.wantDist > 10 && ctx.cam.maxDist >= 16, "the camera rises (wantDist " + ctx.cam.wantDist.toFixed(1) + ")");
    const s0 = b.state();
    check(s0.ghost.x === 10 && s0.ghost.z === 29 && s0.ok, "the ghost sits 3 m in front on the 1 m grid, green");
    b.cmd("pick", T.block);
    b.cmd("place");
    check(map.count === D.SEED_COUNT + 1 && sent.length === 1 && sent[0].k === "ed" && sent[0].pc[1] === T.block, "Enter / tick places a block and publishes an ed event");
    b.cmd("place");
    const stacked = map.list().filter((r) => r[1] === T.block && r[2] === 100 && r[4] === 290);
    check(stacked.length === 2 && stacked.some((r) => r[3] === 10), "the second one stacks on the first (y 1 m)");
    b.cmd("place");
    check(map.count === D.SEED_COUNT + 2 && /Slow down/.test(b.state().reason), "a third placement in the same second is refused (2 / s)");
    b.update(1.05);
    b.cmd("rotate"); b.cmd("rotate");
    b.cmd("up"); b.cmd("up");
    check(b.state().rot === 2 && b.state().lift === 10, "R rotates 45 deg, PageUp raises 0.5 m");
    b.cmd("pick", T.plank); b.cmd("place");
    const pl = map.list().find((r) => r[1] === T.plank && r[2] === 100);
    check(pl && pl[5] === 2 && pl[3] === 30, "the plank went down turned 90 deg on top of the stack + 1 m lift (y " + (pl && pl[3]) + ")");
    b.cmd("down"); b.cmd("down");
    // zones
    player.x = 18; player.z = 6; player.yaw = Math.PI; b.update(1.05);
    b.cmd("pick", T.lava); b.update(0.05);
    check(!b.state().ok && b.state().reason === B.BUILD_TEXT.pad, "a ghost on a spawn pad is red: \"" + b.state().reason + "\"");
    player.z = 9.5; b.update(0.05);
    check(!b.state().ok && b.state().reason === B.BUILD_TEXT.spawn, "lava in the pad's 6 m band: \"" + b.state().reason + "\"");
    b.cmd("pick", T.grass); b.update(0.05);
    check(b.state().ok, "grass in the band is fine");
    // caps
    player.x = 10; player.z = 26; player.yaw = 0;
    let bells = 0;
    for (let i = 0; i < 8; i++) { b.update(1.05); const r = b.placeAt(T.bell, 4 + i * 2.5, 34, 0); if (r.ok) bells++; else { check(r.reason === "No more bells — 6 is the most", "the cap message: \"" + r.reason + "\""); break; } }
    check(bells === 5, "5 more bells fit next to the seed one (cap 6)");
    // delete rules
    b.update(1.05);
    const victim = map.list().find((r) => r[1] === T.plank && r[2] === 100);
    let rd = b.deleteId(victim[0]);
    check(!rd.ok && rd.reason === B.BUILD_TEXT.delWait, "delete refused before 5 minutes: \"" + rd.reason + "\"");
    perms = { build: true, del: true, reason: "" };
    rd = b.deleteId(victim[0]);
    check(rd.ok && !map.get(victim[0]) && sent[sent.length - 1].pc[1] === -1, "delete with 5+ minutes: gone, a tombstone published");
    const another = map.list().find((r) => r[1] === T.bell && r[0] !== "s0018");
    rd = b.deleteId(another[0]);
    check(!rd.ok && /Slow down/.test(rd.reason), "a second delete within 0.5 s refused");
    // undo
    b.update(0.6);
    const u1 = b.undo();
    check(u1.ok && !!map.get(victim[0]) && map.get(victim[0])[6] > 0, "undo brings the deleted plank back (same id, newer u)");
    b.update(1.05);
    const lastBefore = map.count;
    b.cmd("pick", T.stone); b.cmd("place");
    b.update(0.6);
    const u2 = b.undo();
    check(u2.ok && map.count === lastBefore, "undo removes the stone just placed");
    // the delete tool by pointing
    b.update(1.05);
    b.cmd("delete", true);
    player.x = 10; player.z = 27.4; player.yaw = 0; b.update(0.05);
    check(b.state().del && b.state().target, "delete tool: the piece in front is highlighted (" + b.state().target + ")");
    const tgt = b.state().target;
    b.cmd("place");
    check(!map.get(tgt), "...and Enter / tick removes it");
    b.cmd("delete", false);
    // mouse + touch
    b.update(1.05);
    b.cmd("pick", T.block);
    b.onPointerMove(620, 860); b.update(0.05);
    check(b.state().ghost.x === 12 && b.state().ghost.z === 36 && b.state().ghost.mode === "mouse", "mouse: the ghost follows the cursor's ground point");
    const nB = map.count;
    b.onTap(620, 860, "mouse");
    check(map.count === nB + 1, "mouse: a click places");
    b.update(1.05);
    b.onTap(560, 820, "touch");
    check(map.count === nB + 1 && b.state().ghost.x === 6 && b.state().ghost.z === 32 && b.state().ghost.mode === "touch", "touch: a tap moves the ghost there, places nothing");
    b.cmd("place");
    check(map.count === nB + 2, "touch: the tick button places it");
    // swallowed attacks
    check(b.onAction("primary") === true && b.onAction("tailSlap") === true && b.onAction("jump") === false, "attacks swallowed while building; jump still works");
    b.cmd("cat", 0);
    check(b.onAction("trick2") === true && b.state().pick === "tallgrass", "1-9 pick the cards of the open category (2 = Tall Grass in NATURE)");
    b.cmd("cat", "next");
    check(b.state().cat === "obby", "Tab: next category");
    // receive
    const peerB = { id: "rB", pid: "bbbbbbbbbbbb", live: true, score: 9999, state: { boss: { b: ["cccccccccccc"] } } };
    const peerC = { id: "rC", pid: "cccccccccccc", live: true, score: 100, state: {} };
    const peerD = { id: "rD", pid: "dddddddddddd", live: true, score: 9999, state: {} };
    net.peers.set("rB", peerB); net.peers.set("rC", peerC); net.peers.set("rD", peerD);
    net.leader = () => ({ pid: "bbbbbbbbbbbb", relayId: "rB", me: false });
    const ed = (rec) => ({ k: "ed", s: 1, pc: rec });
    check(!b.receive(peerD, ed(["dddd1", T.block, -60, 0, 260, 0, 5000000])), "a forged edit from a peer without permission is ignored");
    check(!b.receive(peerD, ed(["s0001", -1, 0, 0, 0, 0, 999999999])), "a forged delete of a seed piece is ignored");
    check(!!map.get("s0001"), "...the seed piece is still there");
    check(b.receive(peerC, ed(["cccc1", T.block, -60, 0, 260, 0, 5000000])) && !!map.get("cccc1"), "an edit from a peer in the boss's build list is applied");
    check(!b.receive(peerC, ed(["cccc1", -1, 0, 0, 0, 0, 5000001])), "...but its delete with < 300 arena seconds is ignored");
    peerC.score = 400;
    check(b.receive(peerC, ed(["cccc1", -1, 0, 0, 0, 0, 5000001])) && !map.get("cccc1"), "...and accepted with 300+");
    check(b.receive(peerB, ed(["bbbb1", T.pillar, -80, 0, 260, 0, 5000002])), "the boss's own edit is applied");
    check(!b.receive(peerB, ed(["bbbb2", T.block, 180, 0, 0, 0, 5000003])), "an edit into a protected zone is ignored even from the boss");
    peerD.dupPid = true; peerD.pid = "bbbbbbbbbbbb";
    check(!b.receive(peerD, ed(["dddd2", T.block, -60, 0, 280, 0, 5000004])), "a copied pid (dupPid) gets no build power");
    check(map.dirty >= 1 && map.pendingCount() > 0, "own edits are dirty");
    const before = map.pendingCount();
    b.receive(peerB, ed(["bbbb3", T.pillar, -80, 0, 280, 0, 5000005]));
    check(map.pendingCount() === before, "a received edit is NOT marked dirty here (the editor saves its own)");
    // losing the power closes build mode
    perms = { build: false, del: false, reason: "" };
    b.update(0.3);
    check(!b.active && pmode === null, "losing build permission closes build mode and the pointer mode");
    await b.leave();
    check(map.dirty === 0, "leave(): saved at once");
    const reload = createArenaMap({ store: async () => kv.api, ns: "arenat-bld", storage: memStorage(), sleep: fastSleep });
    await reload.load();
    const onlyLocal = map.list().filter((r) => !reload.get(r[0])).map((r) => r[0]).sort();
    check(reload.list().every((r) => !!map.get(r[0])) && J(onlyLocal) === J(["bbbb1", "bbbb3"]), "a fresh load from kv has every own edit; only the boss's two edits in an untouched sector are missing (their editor saves them)");
  }

  console.log("\n" + passes + " passed, " + fails.length + " failed");
  process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
