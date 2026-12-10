// progress.js - which levels are unlocked / beaten, personal bests, the Level 4 show record, per-level flags and the
// level the player was in the middle of. The same API as every earlier build; the storage underneath is src/save.js
// (redundant localStorage + IndexedDB + cookie + cloud copies, merged so progress never goes backwards, a save code
// that restores everything on any device - see the top of save.js). Saves of every older version (5, 11, 13 levels,
// no bests, the v1 key) load unchanged: missing entries read as false / 0. The format is size-agnostic, so levels
// 14+ need nothing here except LEVEL_COUNT.
// ENDINGS (LEVELS4.md A4): setEnding(16, "secret") etc. are stored as per-level flags "16.end_secret" in the same
// document, so they travel in every copy, the cloud backup and the save link, and merge as a union (flags merge by
// max). beat(n, { beat: false, unlock: false }) finishes a level without ticking it or opening the next one.
// INVENTORY + ARENA (ARENA.md A1 / A2): progress.inv (owned items are DERIVED from the levels beaten through
// cosmetics-data.js, never stored, so existing players own everything they already earned), progress.arena (arena
// seconds, first-time flags) and progress.cos (equip, shirt text, moves, mute / block, settings, the arena id).
import { createSaveStore, beatenAt, setBeaten, blankMg, MG_LOW, MG_COUNT, COS_SLOTS, resetCos, checkShirtText } from "./save.js";
export { MG_LOW, MG_COUNT };
// cosmetics-data.js (COSMETICS owner) is THE item table; loaded without a static import so the game still boots on a
// build without it. Until it is there, this copy of its unlock columns (ARENA.md A4.1; bits are FOREVER) answers.
const CD = await import("./cosmetics-data.js").catch(() => null);
const FALLBACK_ITEMS = [
  ["beach", "hat", 2], ["umbrella", "hat", 3], ["dj", "shirt", 4], ["alarm", "hat", 5], ["tophat", "hat", 6], ["tallhat", "hat", 7],
  ["suit", "shirt", 8], ["wig", "held", 9], ["green", "skin", 10], ["crown", "hat", 11], ["magma", "skin", 12], ["hgarmor", "shirt", 13],
  ["hghat", "hat", 13], ["sandals", "feet", 13], ["grass", "hair", 14], ["tallgrass", "hair", 15], ["shotgun", "shirt", 16],
  ["custom", "shirt", 17], ["idaura", "aura", 0],
].map((r, i) => ({ id: r[0], slot: r[1], bit: i, lv: r[2] || 16, ending: r[2] ? null : "secret" }));
export const ITEMS = CD && Array.isArray(CD.ITEMS) ? CD.ITEMS : FALLBACK_ITEMS;
export const itemById = (id) => (CD && CD.itemById ? CD.itemById(id) : ITEMS.find((x) => x.id === id) || null);
function ownedOf(p) {
  if (CD && CD.ownedIds) { try { return CD.ownedIds(p); } catch (e) { /* fall through */ } }
  const s = new Set();
  for (const it of ITEMS) if (it.ending ? p.hasEnding(it.lv, it.ending) : p.isBeaten(it.lv)) s.add(it.id);
  return s;
}
// release gating (ARENA.md A1): on platyfy.com a button whose flag is false is not shown at all; elsewhere both are
export const INV_LIVE_RELEASED = true, ARENA_LIVE_RELEASED = true;
const ON_LIVE = typeof location !== "undefined" && /platyfy.com$/.test(location.hostname);
const INV_RELEASED = ON_LIVE ? INV_LIVE_RELEASED : true, ARENA_RELEASED = ON_LIVE ? ARENA_LIVE_RELEASED : true;

export const LEVEL_COUNT = 20;
// AREA 2 (STORY7.md / AREA2.md): levels 18-20 are the new platypus's story. They are NOT part of the 1-17 chain:
// Area 2 Level 1 (n 18) opens when Level 17 is beaten (owner 2026-12-09; was 17.5), each Area 2 level opens the next.
// MAIN_COUNT caps the old chain so beating 17 never opens 18. On platyfy.com A2_LIVE_RELEASED = how many are out.
export const MAIN_COUNT = 17, A2_FIRST = 18, A2_COUNT = 3;
export const A2_LIVE_RELEASED = 3;
export const isA2 = (n) => n >= A2_FIRST && n < A2_FIRST + A2_COUNT;
export const a2Name = (n) => "AREA 2 · LEVEL " + (n - MAIN_COUNT);
// Levels go live on platyfy one at a time as each is finished; everywhere else (local testing) all are open.
// LEVELS4.md A1 / D3: stays 13 until the lead raises it to 14, 15, 16, 17, one release at a time.
const LIVE_RELEASED = 17;
const END_RE = /^[a-z0-9_]{1,20}$/i; // "end_" + this stays inside the save's 24-character flag names
const RELEASED = (typeof location !== "undefined" && /platyfy.com$/.test(location.hostname)) ? LIVE_RELEASED : MAIN_COUNT;
const A2_RELEASED = (typeof location !== "undefined" && /platyfy.com$/.test(location.hostname)) ? A2_LIVE_RELEASED : A2_COUNT;
export const L4_HARD_WINS = 5;
// MINIGAMES (MINIGAMES.md A2): released on platyfy one at a time by the lead; 0 = the whole section is hidden there.
export const MG_LIVE_RELEASED = 10;
const MG_RELEASED = (typeof location !== "undefined" && /platyfy.com$/.test(location.hostname)) ? MG_LIVE_RELEASED : MG_COUNT; // normal Level 4 wins that unlock hard mode

// store: a save store (main.js makes one and shares it with online.js); omitted = a private one
function setDigit(str, i, v) {
  let s = str || ""; while (s.length <= i) s += "0";
  const cur = +s.charAt(i) || 0, nv = Math.max(cur, Math.max(0, Math.min(9, v | 0)));
  return (s.slice(0, i) + nv + s.slice(i + 1)).replace(/0+$/, "");
}
export function createProgress(store) {
  const S = store || createSaveStore();
  const d = () => S.doc;
  const beatenArr = new Array(LEVEL_COUNT).fill(false);
  function effUnlocked() {
    const doc = d();
    let un = doc.p.un;
    // a level beaten before the next one was released still opens it once it is
    const hb = doc.p.bt.slice(0, MAIN_COUNT).lastIndexOf("1") + 1;
    if (hb + 1 > un) un = hb + 1;
    return Math.max(1, Math.min(RELEASED, un));
  }
  // AREA 2: derived, never stored (so every old save, copy and save link just works)
  function a2Open(n) {
    if (!isA2(n) || n - MAIN_COUNT > A2_RELEASED) return false;
    if (beatenAt(d(), n - 1)) return true;
    // owner 2026-12-09: Area 2 opens by beating LEVEL 17 (either ending), not 17.5. "18.open" = the debug seam (tests)
    return n === A2_FIRST ? !!(beatenAt(d(), MAIN_COUNT - 1) || d().fl["18.open"]) : beatenAt(d(), n - 2);
  }
  function endingsOf(n) {
    const out = [], pre = n + ".end_", fl = d().fl;
    for (const k in fl) if (fl[k] && k.indexOf(pre) === 0) out.push(k.slice(pre.length));
    return out.sort();
  }
  // ---------------------------------------------------------------- MINIGAMES (MINIGAMES.md A2 / A3)
  const g = () => d().mg;
  const okM = (n) => n >= 1 && n <= MG_COUNT;
  const bit = (n) => 1 << (n - 1);
  const mgBeaten = (n) => okM(n) && g().bt.charAt(n - 1) === "1";
  const mgReleased = (n) => okM(n) && n <= MG_RELEASED;
  // derived, never stored: M1 needs Level 5 beaten; Mn needs Mn-1 beaten
  const l5Done = () => d().p.bt.charAt(4) === "1"; // the minigames open once Level 5 is beaten (owner, 2026-12-04)
  const mgOpen = (n) => mgReleased(n) && (n === 1 ? l5Done() : mgBeaten(n - 1));
  const armory = {
    get coins() { const a = g().arm; return Math.max(0, a.e - a.s); },
    get earned() { return g().arm.e; },
    get spent() { return g().arm.s; },
    get ownMask() { return g().arm.own; },
    get upgrades() { return g().arm.up; },
    // e += n; not durable (callers batch: wave end, purchase, leaving)
    earn(n, o) {
      n = Math.max(0, Math.floor(n || 0));
      if (!n) return;
      S.update((doc) => { doc.mg.arm.e = Math.min(1e9, doc.mg.arm.e + n); }, { durable: !!(o && o.durable), cloud: "soon" });
    },
    spend(n) {
      n = Math.max(0, Math.floor(n || 0));
      if (armory.coins < n) return false;
      if (!n) return true;
      // checked again INSIDE the update: it runs after the copy another tab wrote has been merged in (pull), so a
      // purchase another tab just made is seen and the same coins are never spent twice
      let ok = false;
      S.update((doc) => { const a = doc.mg.arm; if (a.e - a.s < n) return; a.s = Math.min(1e9, a.s + n); ok = true; }, { durable: true, cloud: "soon" });
      return ok;
    },
    // spend + own / setUp in ONE update (a crash between them can never take the coins without giving the item)
    buy(price, what) {
      price = Math.max(0, Math.floor(price || 0));
      if (armory.coins < price || !what) return false;
      const hasBit = typeof what.bit === "number" && what.bit >= 0 && what.bit < 30;
      const hasSlot = typeof what.slot === "number" && what.slot >= 0 && what.slot < 12;
      if (!hasBit && !hasSlot) return false;
      // affordability and "already owned" are checked again on the merged doc (see spend): an item bought in
      // another tab a moment ago is never charged twice, and the same coins never buy two things
      let ok = false;
      S.update((doc) => {
        const a = doc.mg.arm;
        if (a.e - a.s < price) return;
        const ownsIt = hasBit && !!(a.own & (1 << what.bit)), hasLvl = hasSlot && +(a.up.charAt(what.slot) || 0) >= Math.min(9, what.lvl | 0);
        if ((!hasBit || ownsIt) && (!hasSlot || hasLvl)) return;
        a.s = Math.min(1e9, a.s + price);
        if (hasBit) a.own = (a.own | (1 << what.bit) | 1) >>> 0;
        if (hasSlot) a.up = setDigit(a.up, what.slot, what.lvl);
        ok = true;
      }, { durable: true, cloud: "soon" });
      return ok;
    },
    owns(b) { return b >= 0 && b < 30 && !!(g().arm.own & (1 << b)); },
    own(b) { if (!(b >= 0 && b < 30) || armory.owns(b)) return; S.update((doc) => { doc.mg.arm.own = (doc.mg.arm.own | (1 << b) | 1) >>> 0; }, { durable: true, cloud: "soon" }); },
    up(slot) { return +(g().arm.up.charAt(slot) || 0); },
    setUp(slot, lvl) {
      if (!(slot >= 0 && slot < 12) || armory.up(slot) >= Math.min(9, lvl | 0)) return;
      S.update((doc) => { doc.mg.arm.up = setDigit(doc.mg.arm.up, slot, lvl); }, { durable: true, cloud: "soon" });
    },
    get run() { const r = g().arm.run; return r ? { m: r.m, w: r.w } : null; },
    setRun(m, w) {
      if (!(m >= 6 && m <= 8)) return;
      w = Math.max(0, Math.min(30, w | 0));
      S.update((doc) => { doc.mg.arm.run = { m, w }; doc.mg.arm.runT = Math.max(Date.now(), doc.mg.arm.runT + 1); }, { durable: true, cloud: "soon" });
    },
    clearRun() {
      if (!g().arm.run) return;
      S.update((doc) => { doc.mg.arm.run = null; doc.mg.arm.runT = Math.max(Date.now(), doc.mg.arm.runT + 1); }, { durable: true, cloud: "soon" });
    },
  };
  const mgApi = {
    COUNT: MG_COUNT,
    get released() { return MG_RELEASED; },
    isReleased: mgReleased,
    isUnlocked: mgOpen,
    isBeaten: mgBeaten,
    lowerIsBetter(n) { return !!MG_LOW[n - 1]; },
    // durable, cloud "now"; returns the minigame number this newly opened (0 if none)
    beat(n) {
      if (!okM(n)) return 0;
      const nextWas = n < MG_COUNT && mgOpen(n + 1);
      S.update((doc) => {
        let s = doc.mg.bt; while (s.length < n) s += "0";
        doc.mg.bt = s.slice(0, n - 1) + "1" + s.slice(n);
        if (n >= 6 && n <= 8 && doc.mg.arm.run && doc.mg.arm.run.m === n) { doc.mg.arm.run = null; doc.mg.arm.runT = Math.max(Date.now(), doc.mg.arm.runT + 1); }
      }, { durable: true, cloud: "now" });
      return n < MG_COUNT && !nextWas && mgOpen(n + 1) ? n + 1 : 0;
    },
    best(n) { return (okM(n) && g().best[n - 1]) || 0; },
    // true when v is a new personal best (direction from MG_LOW); it is then saved
    setBest(n, v) {
      v = Math.round(v);
      if (!okM(n) || !(v > 0)) return false;
      const b = g().best[n - 1] || 0;
      if (b && (MG_LOW[n - 1] ? b <= v : b >= v)) return false;
      S.update((doc) => { while (doc.mg.best.length < n) doc.mg.best.push(0); doc.mg.best[n - 1] = v; }, { durable: true, cloud: "soon" });
      return true;
    },
    announced(n) { return okM(n) && !!(g().an & bit(n)); },
    announce(n) { if (!okM(n) || mgApi.announced(n)) return; S.update((doc) => { doc.mg.an = (doc.mg.an | bit(n)) & 1023; }, { durable: false, cloud: "soon" }); },
    played(n) { return okM(n) && !!(g().pl & bit(n)); },
    markPlayed(n) { if (!okM(n) || mgApi.played(n)) return; S.update((doc) => { doc.mg.pl = (doc.mg.pl | bit(n)) & 1023; doc.mg.an = (doc.mg.an | bit(n)) & 1023; }, { durable: false, cloud: "soon" }); },
    state() {
      const o = { unlocked: [], beaten: [], best: [], isNew: [], released: [] };
      for (let n = 1; n <= MG_COUNT; n++) {
        const un = mgOpen(n);
        o.unlocked.push(un); o.beaten.push(mgBeaten(n)); o.best.push(mgApi.best(n));
        o.isNew.push(un && !mgApi.played(n)); o.released.push(mgReleased(n));
      }
      return o;
    },
    armory,
  };
  // ---------------------------------------------------------------- INVENTORY / COSMETICS / ARENA (ARENA.md A1 / A2)
  const C = () => d().cos;
  const stamp = (t) => Math.max(Date.now(), (t || 0) + 1);
  let ownKey = "", ownSet = new Set();
  let self = null; // the API object below (ownedOf reads its isBeaten / hasEnding)
  function owned() {
    const doc = d(), k = doc.p.bt + "|" + (doc.fl["16.end_secret"] ? 1 : 0) + "|" + (doc.fl["17.end_won1"] ? 1 : 0) + "|" + (doc.fl["17.end_lost1"] ? 1 : 0);
    if (k !== ownKey) { ownKey = k; ownSet = ownedOf(self); }
    return ownSet;
  }
  const bitOf = (id) => { const it = itemById(id); return it && it.bit >= 0 && it.bit < 31 ? it.bit : -1; };
  const inv = {
    get released() { return INV_RELEASED; },
    isOpen() { return INV_RELEASED && self.isBeaten(1); },
    owned() { return new Set(owned()); },
    owns(id) { return owned().has(id); },
    isNew(id) { const b = bitOf(id); return b >= 0 && owned().has(id) && !(C().seen & (1 << b)); },
    seen(id) {
      const b = bitOf(id);
      if (b < 0 || C().seen & (1 << b)) return;
      S.update((doc) => { doc.cos.seen = (doc.cos.seen | (1 << b)) & 0x7fffffff; }, { durable: false, cloud: "soon" });
    },
    seenAll() {
      let m = 0;
      for (const id of owned()) { const b = bitOf(id); if (b >= 0) m |= 1 << b; }
      if ((C().seen & m) === m) return;
      S.update((doc) => { doc.cos.seen = (doc.cos.seen | m) & 0x7fffffff; }, { durable: false, cloud: "soon" });
    },
    anyNew() { for (const id of owned()) if (inv.isNew(id)) return true; return false; },
    // cos.ui bits: 1 inventory opened, 2 arena opened, 4 arena tips done, 8 build tips done
    uiBit(bit) { return !!(C().ui & bit); },
    setUiBit(bit) { if (C().ui & bit) return; S.update((doc) => { doc.cos.ui = (doc.cos.ui | bit) & 255; }, { durable: false, cloud: "soon" }); },
  };
  const arena = {
    get released() { return ARENA_RELEASED; },
    isOpen() { return ARENA_RELEASED && self.isBeaten(2); },
    get seconds() { return C().at; },
    // +n arena seconds (A8.8): non-durable every 30 s, durable on leaving
    addSeconds(n, o) {
      n = Math.max(0, Math.floor(n || 0));
      if (!n) return;
      S.update((doc) => { doc.cos.at = Math.min(1e9, doc.cos.at + n); }, { durable: !!(o && o.durable), cloud: "soon" });
    },
    get firstDone() { return !!(C().ui & 4); },
    setFirstDone() { inv.setUiBit(4); },
  };
  const cosApi = {
    get() { return C(); },
    SLOTS: COS_SLOTS,
    // THE arena id (A12): 12 hex, made once with crypto.getRandomValues, saved and synced; used only in the arena
    get pid() {
      if (C().pid) return C().pid;
      const b = new Uint8Array(6);
      try { crypto.getRandomValues(b); } catch (e) { for (let i = 0; i < 6; i++) b[i] = (Math.random() * 256) | 0; }
      let h = ""; for (const x of b) h += (x < 16 ? "0" : "") + x.toString(16);
      S.update((doc) => { if (!doc.cos.pid) doc.cos.pid = h; }, { durable: true, cloud: "soon" });
      return C().pid || h;
    },
    // equip (id "" = take off). Refused for an unknown slot, an item not owned or in another slot. Durable.
    setEq(slot, id) {
      id = id || "";
      if (COS_SLOTS.indexOf(slot) < 0) return false;
      if (id) { const it = itemById(id); if (!it || it.slot !== slot || !owned().has(id)) return false; }
      if (C().eq[slot] === id) return true;
      S.update((doc) => { doc.cos.eq[slot] = id; doc.cos.eqT = stamp(doc.cos.eqT); }, { durable: true, cloud: "soon" });
      return true;
    },
    // the custom shirt: tx must pass checkShirt (A9); txc 0..5. Durable. -> { ok, reason }
    setText(tx, txc) {
      const r = checkShirtText(tx);
      if (!r.ok) return r;
      const c = Math.max(0, Math.min(5, txc | 0));
      if (C().tx === r.text && C().txc === c) return { ok: true, text: r.text };
      S.update((doc) => { doc.cos.tx = r.text; doc.cos.txc = c; doc.cos.txT = stamp(doc.cos.txT); }, { durable: true, cloud: "soon" });
      return { ok: true, text: r.text };
    },
    setMoves(mv) {
      const list = (Array.isArray(mv) ? mv : []).filter((x) => typeof x === "string" && /^[a-z]{2,12}$/.test(x)).slice(0, 4);
      if (JSON.stringify(list) === JSON.stringify(C().mv)) return;
      S.update((doc) => { doc.cos.mv = list; doc.cos.mvT = stamp(doc.cos.mvT); }, { durable: true, cloud: "soon" });
    },
    mute(pid, on) { setList("mute", pid, on); },
    block(pid, on) { setList("blk", pid, on); },
    isMuted(pid) { return C().mute.indexOf(pid) >= 0; },
    isBlocked(pid) { return C().blk.indexOf(pid) >= 0; },
    // settings bits: 1 jumpscares ON (default), 2 hide bad words on shirts, 4 chat OFF, 8 reduce flashes. Durable.
    setting(bit) { return !!(C().set & bit); },
    setSetting(bit, on) {
      bit &= 255;
      const want = on ? (C().set | bit) : (C().set & ~bit);
      if (want === C().set) return;
      S.update((doc) => { doc.cos.set = on ? (doc.cos.set | bit) & 255 : doc.cos.set & ~bit & 255; doc.cos.setT = stamp(doc.cos.setT); }, { durable: true, cloud: "soon" });
    },
  };
  function setList(k, pid, on) {
    if (typeof pid !== "string" || !/^[0-9a-f]{12}$/.test(pid)) return;
    const has = C()[k].indexOf(pid) >= 0;
    if (!!on === has) return;
    S.update((doc) => {
      const L = doc.cos[k].filter((x) => x !== pid);
      if (on) L.push(pid);
      doc.cos[k] = L.slice(-100);
    }, { durable: true, cloud: "soon" });
  }
  self = {
    inv, arena, cos: cosApi,
    mg: mgApi,
    store: S,
    get unlocked() { return effUnlocked(); },
    get beaten() { for (let i = 0; i < LEVEL_COUNT; i++) beatenArr[i] = beatenAt(d(), i); return beatenArr; },
    isUnlocked(n) { return isA2(n) ? a2Open(n) : n >= 1 && n <= effUnlocked(); },
    isA2,
    isBeaten(n) { return n >= 1 && beatenAt(d(), n - 1); },
    // marks level n beaten; returns the level number that this newly unlocked (0 if none).
    // o (LEVELS4.md A4, optional): { beat: false } = not marked beaten (no tick); { unlock: false } = the next level is
    // not opened. Either way the level counts as finished (its "continue" place is cleared). No o = the old behaviour.
    beat(n, o) {
      const mark = !(o && o.beat === false), open = !(o && o.unlock === false);
      const before = effUnlocked(), a2Before = isA2(n + 1) && a2Open(n + 1);
      const first = d().p.bt.indexOf("1") < 0;
      S.update((doc) => {
        if (mark) setBeaten(doc, n - 1);
        // raw: Level 14 opens by itself the day it is released. Area 2 levels never touch un (their unlock is derived)
        if (open && !isA2(n)) doc.p.un = Math.max(doc.p.un, Math.min(MAIN_COUNT, n + 1));
        if (doc.cur && doc.cur.lv === n) { doc.cur = null; doc.curT = Date.now(); }
      }, { durable: true, cloud: "now" });
      if (first && mark) S.persist();
      if (isA2(n)) return !a2Before && isA2(n + 1) && a2Open(n + 1) ? n + 1 : 0;
      const after = effUnlocked();
      return after > before && after === n + 1 ? n + 1 : 0;
    },
    unlock(n) { S.update((doc) => { doc.p.un = Math.max(doc.p.un, n | 0); }, { durable: true }); },
    reset() {
      S.update((doc) => {
        doc.ep++;
        doc.p = { un: 1, bt: "", best: [], l4w: 0, l4hw: 0, l4c: 0, l4hc: 0 };
        doc.fl = {}; doc.cur = null; doc.curT = Date.now();
        doc.mg = blankMg(); // minigames and the armory reset too
        doc.cos = resetCos(doc.cos); // the inventory / arena reset too, but NOT mute, block, settings or the arena id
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
  return self;
}
