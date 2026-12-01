// save-unit.cjs - the pure parts of src/save.js in node (no browser): merge never goes backwards and is idempotent,
// reset epochs, save codes (round trip, forgiving input, typo detection), save links, legacy migration.
//   node tools/save-unit.cjs
const path = require("path");
const { pathToFileURL } = require("url");
process.removeAllListeners("warning");
const fails = [];
const check = (ok, what) => { console.log((ok ? "  ok   " : "  FAIL ") + what); if (!ok) fails.push(what); };

(async () => {
  const S = await import(pathToFileURL(path.join(__dirname, "..", "src", "save.js")).href);
  const { merge, blank, normalize, encodeCode, decodeCode, encodeLong, decodeLong, fromLegacy, setBeaten, beatenAt } = S;
  const mk = (f) => { const d = blank(); f(d); return normalize(JSON.parse(JSON.stringify(d))); };

  // ---- merge
  const a = mk((d) => { d.sec = "aaaaaaaaaa"; d.o = "111111111111"; d.name = "Jack"; d.nameT = 5; setBeaten(d, 0); setBeaten(d, 1); d.p.un = 3; d.p.best = [9000, 0, 5000]; d.p.l4w = 2; d.fl["7.x"] = 1; });
  const b = mk((d) => { d.sec = "bbbbbbbbbb"; d.o = "222222222222"; d.name = "Jill"; d.nameT = 9; setBeaten(d, 0); setBeaten(d, 4); d.p.un = 6; d.p.best = [8000, 7000, 6000, 1]; d.p.l4w = 1; d.p.l4c = 50; d.fl["16.secret"] = 1; d.cur = { lv: 7, at: "lot", t: 3 }; d.curT = 3; });
  const m = merge(a, b);
  check(m.p.un === 6, "merge: unlocked = max (" + m.p.un + ")");
  check(beatenAt(m, 0) && beatenAt(m, 1) && beatenAt(m, 4) && !beatenAt(m, 2), "merge: beaten = OR (" + m.p.bt + ")");
  check(JSON.stringify(m.p.best) === "[8000,7000,5000,1]", "merge: bests = min non-zero " + JSON.stringify(m.p.best));
  check(m.p.l4w === 2 && m.p.l4c === 50, "merge: Level 4 counters = max");
  check(m.fl["7.x"] === 1 && m.fl["16.secret"] === 1, "merge: flags kept from both");
  check(m.name === "Jill", "merge: the newer name wins");
  check(m.sec === "aaaaaaaaaa" && m.o === "111111111111" && m.os.indexOf("222222222222") >= 0, "merge: this device's secret + id kept, the other id remembered");
  check(m.cur && m.cur.lv === 7, "merge: the newer current level wins");
  const mm = merge(a, m);
  check(JSON.stringify({ ...mm, rev: 0, t: 0 }) === JSON.stringify({ ...m, rev: 0, t: 0 }), "merge: idempotent (merge(a, merge(a,b)) == merge(a,b))");
  const empty = blank();
  const m2 = merge(m, empty);
  check(m2.p.un === m.p.un && m2.p.bt === m.p.bt && m2.name === m.name, "merge: an empty copy never lowers anything");
  // a reset (higher epoch) wins whole; an old copy cannot bring reset progress back
  const r = mk((d) => { d.ep = 1; d.sec = "aaaaaaaaaa"; d.name = "Jack"; d.nameT = 5; });
  const mr = merge(r, m);
  check(mr.p.un === 1 && mr.p.bt === "" && mr.ep === 1, "merge: reset epoch wins over older progress");
  check(mr.name === "Jill" || mr.name === "Jack", "merge: reset keeps a name");
  // a provisional secret (and the name / identity of that session) gives way to a real one, either side
  const prov = mk((d) => { d.sec = "cccccccccc"; d.sp = 1; d.o = "333333333333"; d.name = "Newbie"; d.nameT = 99; });
  const mp1 = merge(prov, a), mp2 = merge(a, prov);
  check(mp1.sec === "aaaaaaaaaa" && mp1.sp === 0 && mp1.o === "111111111111" && mp1.name === "Jack", "merge: a provisional secret gives way to the real one (" + mp1.sec + " " + mp1.name + ")");
  check(mp2.sec === "aaaaaaaaaa" && mp2.sp === 0 && mp2.name === "Jack", "merge: ... from either side");
  check(merge(prov, mk((d) => { setBeaten(d, 0); })).sp === 1, "merge: provisional stays provisional against a copy with no secret");
  // a later-adopted secret (a restored code) wins over this device's older one
  const rest = mk((d) => { d.sec = "dddddddddd"; d.secT = 50; d.o = "444444444444"; d.name = "Rest"; d.nameT = 3; });
  const mrs = merge(a, rest);
  check(mrs.sec === "dddddddddd" && mrs.o === "444444444444" && mrs.os.indexOf("111111111111") >= 0, "merge: a restored (newer secT) secret wins over a stale tab's");
  check(merge(rest, a).sec === "dddddddddd", "merge: ... and the stale one never wins back");
  // a deliberate clear (newer stamp) removes a name; an unstamped empty one never does
  const cl = mk((d) => { d.sec = "aaaaaaaaaa"; d.name = ""; d.nameT = 10; });
  check(merge(a, cl).name === "" && merge(cl, a).name === "", "merge: a newer clear removes a refused name");
  check(merge(a, mk((d) => { d.sec = "aaaaaaaaaa"; })).name === "Jack", "merge: an unstamped empty name never removes one");

  // ---- codes
  let allOk = true;
  for (let i = 0; i < 300; i++) {
    const sec = Array.from({ length: 10 }, () => "0123456789abcdef"[Math.floor(Math.random() * 16)]).join("");
    const hi = Math.floor(Math.random() * 32), hard = Math.random() < 0.5;
    const c = encodeCode(sec, hi, hard);
    const d = decodeCode(c);
    if (!/^PLATY-[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}$/.test(c) || !d || d.sec !== sec || d.hi !== hi || d.hard !== hard) { allOk = false; console.log("   bad", sec, hi, hard, c, d); break; }
  }
  check(allOk, "code: 300 random round trips");
  const c0 = encodeCode("00ff12ab34", 13, true);
  check(!!decodeCode(" platy " + c0.slice(6).toLowerCase().replace(/-/g, " ")), "code: forgiving input (case, spaces, prefix) " + c0);
  check(!!decodeCode(c0.replace(/0/g, "O").replace(/1/g, "I")), "code: O->0, I->1");
  let caught = 0, tries = 0;
  const B32 = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
  for (let i = 0; i < 12; i++) for (const ch of B32) {
    const raw = c0.slice(6).replace(/-/g, "");
    if (raw[i] === ch) continue;
    tries++;
    if (!decodeCode(raw.slice(0, i) + ch + raw.slice(i + 1))) caught++;
  }
  check(caught / tries > 0.99, "code: single-character typos caught " + caught + "/" + tries);
  check(!decodeCode("PLATY-1234"), "code: too short -> typo");

  // ---- save link
  const L = encodeLong(m);
  const back = decodeLong(L);
  check(!!back && back.name === m.name && back.p.bt === m.p.bt && back.sec === m.sec, "link: round trip (" + L.length + " chars)");
  check(!decodeLong(L.slice(0, -1) + (L.slice(-1) === "0" ? "1" : "0")), "link: a damaged link is refused");

  // ---- legacy migration
  const store = {
    "platypus.progress.v1": JSON.stringify({ unlocked: 5, beaten: [true, true, true, true, false], best: [61000, 0, 0, 0, 0] }),
    "platypus.name.v1": JSON.stringify("Otter Bob"),
    "platypus.online.v1": JSON.stringify({ token: "a".repeat(64), id: "u1", name: "Otter Bob" }),
    "platyfy.online.v1": JSON.stringify({ o: "abcdefabcdef", name: "Otter Bob", claimed: "Otter Bob" }),
  };
  const lg = fromLegacy((k) => (k in store ? store[k] : null));
  check(lg.p.un === 5 && lg.p.bt === "1111" && lg.p.best[0] === 61000, "legacy: progress v1 migrates");
  check(lg.p.l4w === 1, "legacy: Level 4 beaten before wins were counted = 1 win");
  check(lg.name === "Otter Bob" && lg.tok === "a".repeat(64) && lg.o === "abcdefabcdef" && lg.pcl === "Otter Bob", "legacy: name + both identities migrate");
  const lg2 = fromLegacy((k) => (k === "platypus.progress.v1" ? "{not json" : null));
  check(lg2.p.un === 1 && !lg2.name, "legacy: garbage reads as a fresh game (and is not trusted)");
  check(normalize({ v: 2, p: { un: 3, bt: "11x", best: [1, -5, "a"] }, name: "a", sec: "zz" }).p.bt === "110", "normalize: cleans every field");

  console.log(fails.length ? "\nFAILED: " + fails.length : "\nALL OK");
  process.exit(fails.length ? 1 : 0);
})();
