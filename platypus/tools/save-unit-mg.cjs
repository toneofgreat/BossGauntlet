// save-unit-mg.cjs - the MINIGAMES part of the save (MINIGAMES.md A3) in node, no browser: the mg merge is idempotent and
// commutative, spent coins can never come back (the two-counter armory), weapons OR / upgrades per-digit max, the wave
// checkpoint "run" newer-wins, a reset epoch wipes the minigames, junk normalizes, the slim cookie keeps the armory,
// and the progress.mg API (unlock rules: lost1 only; buy is atomic; setBest by direction).
//   node tools/save-unit-mg.cjs
const path = require("path");
const { pathToFileURL } = require("url");
process.removeAllListeners("warning");
const fails = [];
const check = (ok, what) => { console.log((ok ? "  ok   " : "  FAIL ") + what); if (!ok) fails.push(what); };
const J = (x) => JSON.stringify(x);

// a fake browser for createSaveStore: localStorage + a cookie jar that refuses big cookies (forces the slim copy)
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
      if (s.indexOf("path=/platypus/") < 0) return; // (only the game folder's own cookies are kept in this jar)
      if (/max-age=0/.test(s)) { jar.delete(m[1]); return; }
      if (m[2].length > cookieMax) return; // too big: the browser drops it
      jar.set(m[1], m[2]);
    },
  });
  return { W, doc, ls, jar };
}

(async () => {
  const S = await import(pathToFileURL(path.join(__dirname, "..", "src", "save.js")).href);
  const { merge, blank, normalize, mergeMg, normalizeMg, blankMg, MG_LOW } = S;
  const mk = (f) => { const d = blank(); f(d); return normalize(JSON.parse(JSON.stringify(d))); };
  const strip = (d) => J({ ...d, rev: 0, t: 0 });

  // ---- normalize
  check(J(normalize(mk(() => {})).mg) === J(blankMg()), "an old doc without mg reads as blank minigames");
  { const o = blank(); delete o.mg; const n = normalize(o); check(n && n.mg && n.mg.arm.own === 1 && n.mg.bt === "", "a v2 doc from an older build (no mg field) normalizes with mg blank"); }
  const junk = normalizeMg({ bt: "01x1", best: [-5, "a", 3.7, 1e3, 1, 1, 1, 1, 1, 1, 1, 1], an: 99999, pl: -3, arm: { e: -10, s: 5e12, own: 6, up: "12a", run: { m: 9, w: 3 }, runT: "x" } });
  check(junk.bt === "", "normalize: a junk bt string is dropped (" + junk.bt + ")");
  check(junk.best.length === 10 && junk.best[0] === 0 && junk.best[2] === 3, "normalize: best = 10 non-negative ints " + J(junk.best));
  check(junk.an === 1023 && junk.pl === 0, "normalize: an / pl clamped to 0..1023 (" + junk.an + ", " + junk.pl + ")");
  check(junk.arm.e === 0 && junk.arm.s === 1e9, "normalize: e / s clamped to 0..1e9");
  check(junk.arm.own === 7, "normalize: own keeps bit 0 (the free Pea Shooter) set (" + junk.arm.own + ")");
  check(junk.arm.up === "" && junk.arm.run === null && junk.arm.runT === 0, "normalize: junk up / run / runT dropped");
  const okRun = normalizeMg({ bt: "0110000000", arm: { e: 500, s: 120, own: 5, up: "102", run: { m: 7, w: 12 }, runT: 77 } });
  check(okRun.bt === "011" && okRun.arm.run && okRun.arm.run.m === 7 && okRun.arm.run.w === 12 && okRun.arm.up === "102", "normalize: a good mg survives " + J(okRun));
  check(normalize(null) === null && normalize({ v: 2 }) === null, "normalize: not a save -> null (unchanged)");

  // ---- merge: field by field
  const A = mk((d) => { d.sec = "aaaaaaaaaa"; d.mg = { bt: "11", best: [9000, 0, 0, 0, 0, 500, 0, 0, 40, 3], an: 1, pl: 1, arm: { e: 900, s: 500, own: 3, up: "21", run: { m: 6, w: 4 }, runT: 100 } }; });
  const B = mk((d) => { d.sec = "bbbbbbbbbb"; d.mg = { bt: "101", best: [8000, 7000, 0, 0, 0, 400, 0, 0, 60, 1], an: 4, pl: 2, arm: { e: 700, s: 100, own: 5, up: "13", run: { m: 7, w: 2 }, runT: 200 } }; });
  const M = merge(A, B);
  check(M.mg.bt === "111", "merge: bt = OR per char (" + M.mg.bt + ")");
  check(J(M.mg.best) === J([8000, 7000, 0, 0, 0, 500, 0, 0, 60, 3]), "merge: bests by direction (M1-5 min non-zero, M6-10 max) " + J(M.mg.best));
  check(M.mg.an === 5 && M.mg.pl === 3, "merge: an / pl = OR");
  check(M.mg.arm.e === 900 && M.mg.arm.s === 500, "merge: earned / spent = max");
  check(M.mg.arm.own === 7, "merge: own = OR (" + M.mg.arm.own + ")");
  check(M.mg.arm.up === "23", "merge: up = per-digit max (" + M.mg.arm.up + ")");
  check(M.mg.arm.run.m === 7 && M.mg.arm.run.w === 2 && M.mg.arm.runT === 200, "merge: run = the newer runT wins");
  check(strip(merge(A, M)) === strip(M), "merge: idempotent merge(a, merge(a,b)) == merge(a,b)");
  check(J(mergeMg(A.mg, B.mg)) === J(mergeMg(B.mg, A.mg)), "merge: the mg part is commutative");
  check(J(mergeMg(M.mg, blankMg())) === J(M.mg), "merge: an empty copy never lowers anything");
  // a cleared run (null, newer stamp) beats an older run
  const C = mk((d) => { d.mg.arm.run = null; d.mg.arm.runT = 300; });
  check(merge(M, C).mg.arm.run === null && merge(C, M).mg.arm.run === null, "merge: a newer clearRun (null) wins over an older run, both ways");

  // ---- THE spend-resurrection case: one device, copy A written after spending, stale copy B before it
  const before = mk((d) => { d.sec = "aaaaaaaaaa"; d.mg.arm.e = 900; d.mg.arm.s = 0; d.mg.arm.own = 1; });
  const after = mk((d) => { d.sec = "aaaaaaaaaa"; d.mg.arm.e = 900; d.mg.arm.s = 500; d.mg.arm.own = 1 | 2; });
  const bal = (d) => Math.max(0, d.mg.arm.e - d.mg.arm.s);
  check(bal(merge(after, before)) === 400 && bal(merge(before, after)) === 400, "spent coins never come back: stale copy (900) + new copy (400 after a 500 buy) -> 400 both ways");
  check(merge(before, after).mg.arm.own === 3, "...and the bought weapon is kept");
  // a "plain balance" doc tampered higher without arm.s cannot raise the balance above e - s of the real history
  const tampered = mk((d) => { d.sec = "aaaaaaaaaa"; d.mg.arm.e = 900; d.mg.arm.s = 0; });
  check(bal(merge(after, tampered)) === 400, "a stale copy with no spending recorded cannot resurrect coins (400)");
  // two devices that played apart from one save: never more than the richer branch, never negative
  const base = { e: 1000, s: 200 };
  const dev1 = mk((d) => { d.mg.arm.e = base.e + 300; d.mg.arm.s = base.s + 900; });
  const dev2 = mk((d) => { d.mg.arm.e = base.e + 50; d.mg.arm.s = base.s + 10; });
  const both = merge(dev1, dev2);
  check(bal(both) <= Math.max(bal(dev1), bal(dev2)) && bal(both) >= 0, "two devices apart: merged balance " + bal(both) + " <= richer branch " + Math.max(bal(dev1), bal(dev2)) + ", >= 0");

  // ---- reset epoch wipes the minigames (progress.reset sets mg blank in the higher epoch)
  const reset = mk((d) => { d.ep = 1; d.sec = "aaaaaaaaaa"; });
  const mr = merge(reset, M), mr2 = merge(M, reset);
  check(mr.mg.bt === "" && mr.mg.arm.e === 0 && mr2.mg.bt === "" && mr2.mg.arm.e === 0, "reset epoch: the newer epoch's (blank) minigames win whole, both ways");

  // ---- the store: hasContent / the cookie slim copy keeps the armory; progress.mg API on top
  {
    const fb = fakeBrowser(640); // the full doc (with the level bests below) does not fit, the slim one must
    global.window = fb.W; global.document = fb.doc;
    const { createSaveStore } = S;
    const P = await import(pathToFileURL(path.join(__dirname, "..", "src", "progress.js")).href);
    const store = createSaveStore({ cloud: false });
    const prog = P.createProgress(store);
    const g = prog.mg;
    for (let n = 1; n <= 17; n++) prog.setBest(n, 61000 + n * 1111); // makes the full cookie copy too big
    for (let n = 1; n <= 6; n++) prog.setFlag(n, "seen_thing_" + n);
    check(g.state().unlocked.every((x) => !x), "progress.mg: fresh -> all 10 locked");
    prog.setEnding(17, "won1");
    check(g.isUnlocked(1) && !g.isUnlocked(2), "progress.mg: won1 alone (beat yourself) ALSO unlocks M1 (any Level 17 finish)");
    prog.setEnding(17, "lost1");
    check(g.isUnlocked(1) && !g.isUnlocked(2), "progress.mg: lost1 (the normal Level 17 ending) unlocks M1 only");
    check(g.state().isNew[0] === true, "progress.mg: M1 is NEW until played");
    g.markPlayed(1);
    check(g.state().isNew[0] === false && g.played(1) && g.announced(1), "progress.mg: markPlayed clears NEW (and counts as announced)");
    check(g.beat(1) === 2 && g.isBeaten(1) && g.isUnlocked(2), "progress.mg: beat(1) returns 2 and opens M2");
    check(g.beat(1) === 0, "progress.mg: beating it again opens nothing new");
    check(g.setBest(1, 90000) && !g.setBest(1, 95000) && g.setBest(1, 80000) && g.best(1) === 80000, "progress.mg: setBest M1 = lower is better");
    check(g.setBest(9, 50) && !g.setBest(9, 40) && g.setBest(9, 70) && g.best(9) === 70, "progress.mg: setBest M9 = higher is better");
    check(g.lowerIsBetter(3) && !g.lowerIsBetter(6) && MG_LOW.length === 10, "progress.mg: lowerIsBetter by MG_LOW");
    const a = g.armory;
    check(a.coins === 0 && a.owns(0) && !a.owns(1), "armory: starts at 0 coins with the free Pea Shooter (bit 0)");
    a.earn(120);
    check(a.coins === 120 && a.earned === 120, "armory: earn(120) -> 120");
    check(!a.buy(200, { bit: 2 }) && !a.owns(2) && a.coins === 120, "armory: can't afford -> nothing spent, nothing given");
    check(a.buy(100, { bit: 2 }) && a.owns(2) && a.coins === 20 && a.spent === 100, "armory: buy(100, bit 2) spends and gives in one update");
    check(a.buy(10, { slot: 1, lvl: 3 }) && a.up(1) === 3 && a.coins === 10, "armory: buy an upgrade level (slot 1 -> 3)");
    a.setUp(1, 2);
    check(a.up(1) === 3, "armory: setUp only raises");
    check(a.spend(10) && a.coins === 0 && !a.spend(1), "armory: spend only when affordable");
    a.setRun(7, 13);
    check(J(a.run) === J({ m: 7, w: 13 }), "armory: setRun(7, 13)");
    g.beat(2); g.beat(3); g.beat(4); g.beat(5); g.beat(6);
    check(g.beat(7) === 8 && a.run === null, "progress.mg: winning M7 drops its wave checkpoint (clearRun), coins + weapons stay");
    check(a.owns(2) && a.up(1) === 3, "...weapons and upgrades are still owned");
    check(store.hasContent(), "store.hasContent with minigame progress");
    // the slim cookie copy
    const raw = fb.jar.get("platy_s2");
    let ck = null;
    try { const env = JSON.parse(Buffer.from(decodeURIComponent(raw), "base64").toString("utf8")); ck = env.d; } catch (e) { /* try base64url */ }
    if (!ck) { try { const s = decodeURIComponent(raw).replace(/-/g, "+").replace(/_/g, "/"); const env = JSON.parse(decodeURIComponent(escape(Buffer.from(s, "base64").toString("binary")))); ck = env.d; } catch (e) { ck = null; } }
    check(!!ck, "cookie: a copy was written (slim, the full doc is too big for this jar)");
    if (ck) {
      check(ck.mg && ck.mg.arm && ck.mg.arm.e === 120 && ck.mg.arm.s === 120 && (ck.mg.arm.own & 4), "cookie slim copy keeps the armory " + J(ck.mg && ck.mg.arm));
      check(ck.mg.bt === store.doc.mg.bt && J(ck.mg.best) === "[]", "cookie slim copy keeps bt, drops mg.best");
    }
    // two TABS on one localStorage (no storage event in this fake: tab B is stale): the same coins never buy twice,
    // and a weapon tab A just bought is never charged again in tab B
    {
      a.earn(100);
      const storeB = createSaveStore({ cloud: false }), gB = P.createProgress(storeB).mg; // opened now: it sees 100
      const bBefore = gB.armory.coins;
      check(a.buy(100, { bit: 6 }) && a.coins === 0, "two tabs: tab A buys bit 6 with its 100 coins");
      check(bBefore === 100 && !gB.armory.buy(100, { bit: 7 }) && !gB.armory.owns(7) && gB.armory.coins === 0, "two tabs: stale tab B (showed 100) cannot buy with the same coins");
      check(!gB.armory.spend(50), "two tabs: stale tab B cannot spend them either");
      a.earn(100);
      storeB.update(() => {}); // (tab B catches up, as the storage event does in a browser)
      check(gB.armory.coins === 100 && !gB.armory.buy(100, { bit: 6 }) && gB.armory.coins === 100 && a.coins === 100, "two tabs: an owned weapon is never charged again");
      check(!a.buy(10, { slot: 1, lvl: 3 }) && a.coins === 100, "buying an upgrade level already owned charges nothing");
      a.spend(100);
    }
    // reset progress wipes minigames + armory
    prog.reset();
    check(store.doc.mg.bt === "" && store.doc.mg.arm.e === 0 && !g.isUnlocked(1), "progress.reset() wipes the minigames and the armory");
    delete global.window; delete global.document;
  }

  console.log(fails.length ? "\nFAILED: " + fails.length : "\nALL OK");
  process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
