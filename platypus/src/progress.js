// progress.js - which levels are unlocked / beaten, personal bests, the Level 4 show record, per-level flags and the
// level the player was in the middle of. The same API as every earlier build; the storage underneath is src/save.js
// (redundant localStorage + IndexedDB + cookie + cloud copies, merged so progress never goes backwards, a save code
// that restores everything on any device - see the top of save.js). Saves of every older version (5, 11, 13 levels,
// no bests, the v1 key) load unchanged: missing entries read as false / 0. The format is size-agnostic, so levels
// 14+ need nothing here except LEVEL_COUNT.
// ENDINGS (LEVELS4.md A4): setEnding(16, "secret") etc. are stored as per-level flags "16.end_secret" in the same
// document, so they travel in every copy, the cloud backup and the save link, and merge as a union (flags merge by
// max). beat(n, { beat: false, unlock: false }) finishes a level without ticking it or opening the next one.
import { createSaveStore, beatenAt, setBeaten } from "./save.js";

export const LEVEL_COUNT = 17;
// Levels go live on platyfy one at a time as each is finished; everywhere else (local testing) all are open.
// LEVELS4.md A1 / D3: stays 13 until the lead raises it to 14, 15, 16, 17, one release at a time.
const LIVE_RELEASED = 17;
const END_RE = /^[a-z0-9_]{1,20}$/i; // "end_" + this stays inside the save's 24-character flag names
const RELEASED = (typeof location !== "undefined" && /platyfy.com$/.test(location.hostname)) ? LIVE_RELEASED : LEVEL_COUNT;
export const L4_HARD_WINS = 5; // normal Level 4 wins that unlock hard mode

// store: a save store (main.js makes one and shares it with online.js); omitted = a private one
export function createProgress(store) {
  const S = store || createSaveStore();
  const d = () => S.doc;
  const beatenArr = new Array(LEVEL_COUNT).fill(false);
  function effUnlocked() {
    const doc = d();
    let un = doc.p.un;
    // a level beaten before the next one was released still opens it once it is
    const hb = doc.p.bt.lastIndexOf("1") + 1;
    if (hb + 1 > un) un = hb + 1;
    return Math.max(1, Math.min(RELEASED, un));
  }
  function endingsOf(n) {
    const out = [], pre = n + ".end_", fl = d().fl;
    for (const k in fl) if (fl[k] && k.indexOf(pre) === 0) out.push(k.slice(pre.length));
    return out.sort();
  }
  return {
    store: S,
    get unlocked() { return effUnlocked(); },
    get beaten() { for (let i = 0; i < LEVEL_COUNT; i++) beatenArr[i] = beatenAt(d(), i); return beatenArr; },
    isUnlocked(n) { return n >= 1 && n <= effUnlocked(); },
    isBeaten(n) { return n >= 1 && beatenAt(d(), n - 1); },
    // marks level n beaten; returns the level number that this newly unlocked (0 if none).
    // o (LEVELS4.md A4, optional): { beat: false } = not marked beaten (no tick); { unlock: false } = the next level is
    // not opened. Either way the level counts as finished (its "continue" place is cleared). No o = the old behaviour.
    beat(n, o) {
      const mark = !(o && o.beat === false), open = !(o && o.unlock === false);
      const before = effUnlocked();
      const first = d().p.bt.indexOf("1") < 0;
      S.update((doc) => {
        if (mark) setBeaten(doc, n - 1);
        if (open) doc.p.un = Math.max(doc.p.un, n + 1); // raw: Level 14 opens by itself the day it is released
        if (doc.cur && doc.cur.lv === n) { doc.cur = null; doc.curT = Date.now(); }
      }, { durable: true, cloud: "now" });
      if (first && mark) S.persist();
      const after = effUnlocked();
      return after > before && after === n + 1 ? n + 1 : 0;
    },
    unlock(n) { S.update((doc) => { doc.p.un = Math.max(doc.p.un, n | 0); }, { durable: true }); },
    reset() {
      S.update((doc) => {
        doc.ep++;
        doc.p = { un: 1, bt: "", best: [], l4w: 0, l4hw: 0, l4c: 0, l4hc: 0 };
        doc.fl = {}; doc.cur = null; doc.curT = Date.now();
      }, { durable: true, cloud: "now" });
    },
    // ---- personal bests (ms, 0 = none) ----
    best(n) { return d().p.best[n - 1] || 0; },
    // true when ms is a new personal best (it is then saved)
    setBest(n, ms) {
      ms = Math.round(ms);
      if (!(n >= 1 && n <= 99) || !(ms > 0)) return false;
      const b = d().p.best[n - 1] || 0;
      if (b && b <= ms) return false;
      S.update((doc) => { while (doc.p.best.length < n) doc.p.best.push(0); doc.p.best[n - 1] = ms; }, { durable: true });
      return true;
    },
    // ---- Level 4 ----
    get l4wins() { return d().p.l4w; },
    get l4hardWins() { return d().p.l4hw; },
    get l4hardUnlocked() { return d().p.l4w >= L4_HARD_WINS; },
    get l4bestCoins() { return d().p.l4c; },
    get l4bestHardCoins() { return d().p.l4hc; },
    // returns true when this win is the one that unlocked hard mode
    addL4Win(hard) {
      const was = d().p.l4w >= L4_HARD_WINS;
      S.update((doc) => { if (hard) doc.p.l4hw++; else doc.p.l4w++; }, { durable: true });
      return !was && d().p.l4w >= L4_HARD_WINS;
    },
    // returns true when it is a new best for that mode
    setL4Coins(c, hard) {
      c = Math.max(0, Math.floor(c || 0));
      const k = hard ? "l4hc" : "l4c";
      if (c <= d().p[k]) return false;
      S.update((doc) => { doc.p[k] = c; }, { durable: true });
      return true;
    },
    // ---- per-level flags (e.g. flag(16, "secret")): small non-negative integers, never lowered ----
    flag(n, name) { return d().fl[(n | 0) + "." + name] || 0; },
    setFlag(n, name, v) {
      const k = (n | 0) + "." + name, val = v === undefined ? 1 : Math.max(0, Math.floor(v));
      if (!/^[0-9]{1,2}\.[a-z0-9_]{1,24}$/i.test(k) || (d().fl[k] || 0) >= val) return;
      S.update((doc) => { doc.fl[k] = val; }, { durable: true });
    },
    // ---- endings (LEVELS4.md A4): short ids per level, e.g. 16: "normal" | "secret", 17: "lost1" | "won1" ----
    // records it (idempotent, at most 8 per level) and saves; true the first time
    setEnding(n, name) {
      n |= 0;
      if (!(n >= 1 && n <= 99) || typeof name !== "string" || !END_RE.test(name)) return false;
      const k = n + ".end_" + name;
      if (d().fl[k] || endingsOf(n).length >= 8) return false;
      S.update((doc) => { doc.fl[k] = 1; }, { durable: true, cloud: "now" });
      return true;
    },
    hasEnding(n, name) { return typeof name === "string" && !!d().fl[(n | 0) + ".end_" + name]; },
    // a copy, sorted
    endings(n) { return endingsOf(n | 0); },
    // ---- the level the player is in the middle of: { lv, at (a skipTo step), t } | null ----
    get current() { const c = d().cur; return c && c.lv >= 1 && c.lv <= LEVEL_COUNT ? c : null; },
    setCurrent(lv, at) {
      const c = d().cur;
      if (c && c.lv === lv && c.at === at) return;
      S.update((doc) => { const t = Date.now(); doc.cur = { lv, at, t }; doc.curT = t; }, { cloud: "soon" });
    },
    clearCurrent() { if (!d().cur) return; S.update((doc) => { doc.cur = null; doc.curT = Date.now(); }, { cloud: "soon" }); },
  };
}
