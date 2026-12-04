// save-unit-cos.cjs - the INVENTORY / ARENA part of the save (ARENA.md A2) in node, no browser: the cos merge is
// idempotent and commutative; newer eq wins as a pair (eq + eqT); at max; seen OR; mute union capped at the newest
// 100; a reset keeps mute / blk / set / pid; junk normalizes; an unknown item id survives normalize but is not
// equipped by cleanEquip; the slim cookie keeps eq; the progress.inv / arena / cos API (owned items DERIVED from the
// levels beaten: existing players own everything they already earned; Level 17.5 = Level 16's secret ending, not
// 17 won1); a save link never brings its arena pid.
//   node tools/save-unit-cos.cjs
const path = require("path");
const { pathToFileURL } = require("url");
process.removeAllListeners("warning");
const fails = [];
const check = (ok, what) => { console.log((ok ? "  ok   " : "  FAIL ") + what); if (!ok) fails.push(what); };
const J = (x) => JSON.stringify(x);

function fakeBrowser(cookieMax) {
  const ls = new Map(), jar = new Map();
  const W = {
    localStorage: { getItem: (k) => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => ls.set(k, String(v)), removeItem: (k) => ls.delete(k) },
    location: { pathname: "/platypus/", protocol: "http:", hostname: "127.0.0.1" },
    addEventListener() {}, removeEventListener() {},
  };
  const doc = {};
  Object.defineProperty(doc, "cookie", {
    get() { return Array.from(jar.entries()).map(([k, v]) => k + "=" + v).join("; "); },
    set(s) {
      const m = /^([^=;]+)=([^;]*)/.exec(s);
      if (!m) return;
      if (s.indexOf("path=/platypus/") < 0) return;
      if (/max-age=0/.test(s)) { jar.delete(m[1]); return; }
      if (m[2].length > cookieMax) return;
      jar.set(m[1], m[2]);
    },
  });
  return { W, doc, ls, jar };
}
const hex = (n) => (n + 0x100000000000).toString(16).slice(-12);

(async () => {
  const S = await import(pathToFileURL(path.join(__dirname, "..", "src", "save.js")).href);
  const { merge, blank, normalize, mergeCos, normalizeCos, blankCos, slimCos } = S;
  const rnd = (seed) => { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); };

  // ---- normalize: blank / missing / junk
  check(J(normalizeCos(undefined)) === J(blankCos()), "normalize: missing cos -> blank");
  const oldDoc = blank(); delete oldDoc.cos;
  check(J(normalize(JSON.parse(J(oldDoc))).cos) === J(blankCos()), "an older doc without cos reads as blank (set = 1, jumpscares on)");
  const junk = normalizeCos({ eq: { hat: "BEACH!", hair: 5, shirt: "dj", skin: "futureskin", bogus: "x" }, eqT: -4, tx: "hello\u0007 there", txc: 99, txT: "x",
    seen: -1, ui: 9999, at: 5e12, mv: ["flip", "BAD", 3, "roll", "sense", "heal", "laser"], mute: ["abc", "0123456789ab", "0123456789ab", "ZZZZZZZZZZZZ"],
    blk: "nope", set: "x", setT: 5, pid: "xyz" });
  check(junk.eq.hat === "" && junk.eq.hair === "" && junk.eq.shirt === "dj", "normalize: bad equip ids dropped, good kept");
  check(junk.eq.skin === "futureskin" && !("bogus" in junk.eq), "normalize: an unknown (future) item id survives; unknown slots do not");
  check(junk.tx === "hello there" && junk.txc === 5 && junk.txT === 0, "normalize: text cleaned, colour clamped, bad stamp 0");
  check(junk.seen === 0 && junk.ui === 255 && junk.at === 1e9, "normalize: seen/ui/at clamped");
  check(J(junk.mv) === J(["flip", "roll", "sense", "heal"]), "normalize: mv <= 4 valid ids");
  check(J(junk.mute) === J(["0123456789ab"]) && J(junk.blk) === "[]", "normalize: mute/blk only 12-hex, unique");
  check(junk.set === 1 && junk.setT === 5 && junk.pid === "", "normalize: set defaults to 1, bad pid empty");
  check(normalizeCos({ tx: "x".repeat(41) }).tx === "", "normalize: a 41-char shirt text is refused (blank)");
  check(normalizeCos({ set: 0 }).set === 0, "normalize: set 0 (everything off) is kept");

  // ---- merge: idempotent + commutative (random fuzz)
  const ids = ["beach", "tophat", "dj", "suit", "", "crown", "wig", "green"];
  function randCos(r) {
    const c = blankCos();
    for (const k of Object.keys(c.eq)) c.eq[k] = r() < 0.4 ? ids[(r() * ids.length) | 0] : "";
    c.eqT = (r() * 5) | 0; c.tx = r() < 0.5 ? "hi " + ((r() * 9) | 0) : ""; c.txc = (r() * 6) | 0; c.txT = (r() * 5) | 0;
    c.seen = (r() * 0x7ffff) | 0; c.ui = (r() * 16) | 0; c.at = (r() * 1000) | 0;
    c.mv = r() < 0.5 ? ["flip", "roll"] : ["sense"]; c.mvT = (r() * 4) | 0;
    const n = (r() * 8) | 0; for (let i = 0; i < n; i++) c.mute.push(hex((r() * 12) | 0));
    c.mute = Array.from(new Set(c.mute));
    c.blk = r() < 0.5 ? [hex(77)] : [];
    c.set = (r() * 16) | 0; c.setT = (r() * 4) | 0; c.pid = r() < 0.7 ? hex((r() * 1e9) | 0) : "";
    return normalizeCos(c);
  }
  let idem = true, comm = true, assoc = true;
  const r = rnd(7);
  for (let i = 0; i < 2000; i++) {
    const a = randCos(r), b = randCos(r), c = randCos(r);
    const ab = mergeCos(a, b);
    const aa = mergeCos(a, a);
    if (J(mergeCos(ab, b)) !== J(ab) || J(mergeCos(aa, a)) !== J(aa) || J(aa.mute.slice().sort()) !== J(a.mute.slice().sort()) || J(mergeCos(ab, a)) !== J(ab)) idem = false;
    if (J(ab) !== J(mergeCos(b, a))) comm = false;
    if (J(mergeCos(mergeCos(a, b), c)) !== J(mergeCos(a, mergeCos(b, c)))) assoc = false;
  }
  check(idem, "merge cos: idempotent (2000 random pairs)");
  check(comm, "merge cos: commutative (2000 random pairs)");
  check(assoc, "merge cos: associative (2000 random triples)");

  // ---- the rules
  const A = blankCos(), B = blankCos();
  A.eq.hat = "beach"; A.eq.shirt = "dj"; A.eqT = 100;
  B.eq.hat = "tophat"; B.eqT = 200;
  let m = mergeCos(A, B);
  check(m.eq.hat === "tophat" && m.eq.shirt === "" && m.eqT === 200, "newer eq wins as a PAIR (the older outfit's shirt does not leak in)");
  A.at = 500; B.at = 300; A.seen = 5; B.seen = 10; A.ui = 1; B.ui = 4;
  m = mergeCos(A, B);
  check(m.at === 500 && m.seen === 15 && m.ui === 5, "at = max, seen OR, ui OR");
  A.tx = "OLD"; A.txc = 2; A.txT = 9; B.tx = "NEW"; B.txc = 3; B.txT = 10;
  m = mergeCos(A, B);
  check(m.tx === "NEW" && m.txc === 3, "newer shirt text wins with its colour");
  A.pid = "bbbbbbbbbbbb"; B.pid = "aaaaaaaaaaaa";
  check(mergeCos(A, B).pid === "aaaaaaaaaaaa" && mergeCos(B, A).pid === "aaaaaaaaaaaa", "pid: both set -> the smaller wins (two devices agree)");
  B.pid = "";
  check(mergeCos(A, B).pid === "bbbbbbbbbbbb", "pid: the non-empty one wins");
  A.set = 1; A.setT = 5; B.set = 3; B.setT = 6;
  check(mergeCos(A, B).set === 3, "settings: newer setT wins");
  // mute union capped at the newest 100
  const M1 = blankCos(), M2 = blankCos();
  for (let i = 0; i < 100; i++) M1.mute.push(hex(i));
  for (let i = 100; i < 160; i++) M2.mute.push(hex(i));
  m = mergeCos(M1, M2);
  check(m.mute.length === 100, "mute: union capped at 100 (" + m.mute.length + ")");
  check(m.mute.indexOf(hex(159)) >= 0 && m.mute.indexOf(hex(99)) >= 0 && m.mute.indexOf(hex(0)) < 0, "mute: the newest of each list are kept, the oldest dropped");
  check(J(mergeCos(M1, M2).mute) === J(mergeCos(M2, M1).mute), "mute: union order commutative");

  // ---- whole-doc merge: same epoch merges cos, a reset keeps mute/blk/set/pid
  const d1 = blank(), d2 = blank();
  d1.cos.eq.hat = "beach"; d1.cos.eqT = 10; d1.cos.at = 120; d1.cos.mute = [hex(1)]; d1.cos.pid = "cccccccccccc";
  d2.cos.at = 50; d2.cos.mute = [hex(2)];
  const dm = merge(normalize(J(d1) && JSON.parse(J(d1))), normalize(JSON.parse(J(d2))));
  check(dm.cos.eq.hat === "beach" && dm.cos.at === 120 && dm.cos.mute.length === 2, "doc merge (same epoch) merges cos");
  const r1 = normalize(JSON.parse(J(d1))), r2 = normalize(JSON.parse(J(d2)));
  r2.ep = 1; r2.cos.set = 9; r2.cos.setT = 99; r2.cos.blk = [hex(3)];
  const dr = merge(r1, r2);
  check(dr.ep === 1 && dr.cos.eq.hat === "" && dr.cos.at === 50, "a reset (higher epoch) wins whole: equips and arena seconds go");
  check(dr.cos.mute.indexOf(hex(1)) >= 0 && dr.cos.mute.indexOf(hex(2)) >= 0 && J(dr.cos.blk) === J([hex(3)]), "a reset KEEPS mute and blk from both sides");
  check(dr.cos.set === 9 && dr.cos.pid === "cccccccccccc", "a reset keeps the settings and the arena id");
  check(J(merge(r2, r1).cos) === J(dr.cos), "the reset merge is commutative for cos");

  // ---- slim cookie
  const sc = slimCos(normalizeCos({ eq: { hat: "beach" }, eqT: 4, mute: Array.from({ length: 50 }, (x, i) => hex(i)) }));
  check(sc && sc.eq && sc.eq.hat === "beach" && sc.mute.length === 20 && sc.mute[19] === hex(49), "slim cookie copy keeps eq, mute cut to the newest 20");
  check(slimCos(blankCos()) === null, "slim: a blank cos costs nothing");
  check(J(normalizeCos(slimCos(normalizeCos({ eq: { hat: "beach", aura: "idaura" }, eqT: 4, at: 33, set: 3, setT: 2 })))) === J(normalizeCos({ eq: { hat: "beach", aura: "idaura" }, eqT: 4, at: 33, set: 3, setT: 2 })),
    "slim -> normalize round-trips");

  // ---- the store + progress API
  const fb = fakeBrowser(4000);
  global.window = fb.W; global.document = fb.doc;
  const store = S.createSaveStore({ cloud: false });
  const P = await import(pathToFileURL(path.join(__dirname, "..", "src", "progress.js")).href);
  const p = P.createProgress(store);
  check(P.INV_LIVE_RELEASED === true && P.ARENA_LIVE_RELEASED === true, "release flags on (released 2026-12-04)");
  check(!p.inv.isOpen() && !p.arena.isOpen() && p.inv.owned().size === 0, "fresh: inventory and arena closed, nothing owned");
  p.beat(1);
  check(p.inv.isOpen() && !p.arena.isOpen() && p.inv.owned().size === 0, "beat 1: inventory open, nothing owned yet");
  p.beat(2);
  check(p.arena.isOpen() && p.inv.owns("beach") && p.inv.isNew("beach") && p.inv.anyNew(), "beat 2: arena open, Beach Hat owned + NEW");
  p.inv.seen("beach");
  check(!p.inv.isNew("beach") && !p.inv.anyNew(), "seen clears the NEW dot");
  // existing player: everything already beaten is owned at once (nothing to migrate)
  store.update((d) => { d.p.bt = "11111111111111111"; d.p.un = 18; }, { durable: true });
  const own = p.inv.owned();
  check(own.size === 18 && own.has("custom") && own.has("shotgun") && own.has("sandals") && !own.has("idaura"), "all 17 beaten: 18 items owned (no aura without the secret ending) [" + own.size + "]");
  p.setEnding(17, "won1");
  check(!p.inv.owns("idaura"), "Level 17 won1 does NOT give the aura");
  p.setEnding(16, "secret");
  check(p.inv.owns("idaura"), "Level 16's secret ending (17.5) gives the Interdimensional Aura");
  check(p.cos.setEq("hat", "beach") && p.cos.get().eq.hat === "beach", "setEq equips an owned item");
  check(!p.cos.setEq("hat", "dj") && !p.cos.setEq("nope", "beach") && p.cos.get().eq.hat === "beach", "setEq refuses the wrong slot / unknown slot");
  check(p.cos.setEq("hat", "") && p.cos.get().eq.hat === "", "setEq '' takes it off");
  check(p.cos.setText("hello", 2).ok && p.cos.get().tx === "hello" && p.cos.get().txc === 2, "setText saves text + colour");
  check(!p.cos.setText("", 1).ok, "setText refuses empty");
  const pid = p.cos.pid;
  check(/^[0-9a-f]{12}$/.test(pid) && p.cos.pid === pid, "pid made once (12 hex) and stable");
  p.cos.mute(hex(5), true); p.cos.block(hex(6), true);
  check(p.cos.isMuted(hex(5)) && p.cos.isBlocked(hex(6)) && !p.cos.isMuted(hex(6)), "mute / block lists");
  p.cos.mute(hex(5), false);
  check(!p.cos.isMuted(hex(5)), "unmute");
  check(p.cos.setting(1) && !p.cos.setting(2), "settings default: jumpscares on, hide bad words off");
  p.cos.setSetting(2, true); p.cos.setSetting(1, false);
  check(p.cos.setting(2) && !p.cos.setting(1), "settings toggles");
  p.arena.addSeconds(42);
  check(p.arena.seconds === 42, "arena seconds add");
  p.inv.setUiBit(1);
  check(p.inv.uiBit(1) && !p.arena.firstDone, "ui bits");
  p.reset();
  check(!p.inv.isOpen() && p.cos.get().at === 0 && p.cos.isBlocked(hex(6)) && p.cos.setting(2) && p.cos.pid === pid, "progress.reset(): cos wiped except block / settings / pid");
  // the save link never brings a foreign pid
  const other = blank(); other.sec = "0123456789"; other.cos.pid = "000000000000"; other.p.bt = "1";
  const link = S.encodeLong(S.shareable(normalize(JSON.parse(J(other)))));
  const res = await store.restore(link);
  check(res.ok && store.doc.cos.pid === pid, "restoring a save link keeps this player's own arena pid (" + store.doc.cos.pid + ")");

  console.log(fails.length ? "\nFAILED: " + fails.length : "\nALL OK");
  process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
