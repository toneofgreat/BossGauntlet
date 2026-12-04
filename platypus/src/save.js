// save.js - the PLATYPUS save system (STORY4.md, "Bug reported by the owner"). No accounts, ever.
//
// ONE DOCUMENT holds everything a player owns: progress, per-level flags, the level they were in the middle of, the
// name and the online identity that owns it. Shape (v2, about 400 bytes):
//   { v:2, ep, rev, t, sec, name, nameT, tok, rid, rname, o, pcl, os:[...],
//     p:{ un, bt:"0110...", best:[ms...], l4w, l4hw, l4c, l4hc }, fl:{ "16.secret": 1 }, cur:{ lv, at, t } | null, curT }
//   ep    reset epoch: a doc with a higher ep wins whole (that is how "reset progress" survives the merge)
//   sec   10 hex = the 40-bit secret inside the SAVE CODE (made on first launch, never changes unless a code is restored)
//   un    highest unlocked level, RAW (clamped to the released levels only when read, never when written)
//   bt    beaten levels as a "0"/"1" string; best = personal-best ms per level (0 = none). Both grow with the game.
//   fl    per-level extra flags (e.g. "16.secret": the Level 16 secret ending was seen), merged by max
//   cur   the level the player was in the middle of and the skipTo step to resume at (cleared when it is beaten)
//   tok/rid/rname  the relay identity (platypus.online.v1); o/pcl  the platyfy-online.js identity (platyfy.online.v1)
//   os    older platyfy ids of this same player (so a name they own is recognised as theirs, never "taken")
//   mg    the MINIGAMES (MINIGAMES.md A3): { bt:"0110000000", best:[10], an, pl, arm:{ e, s, own, up:"000000", run, runT } }
//         bt OR per char, best by direction (MG_LOW), an/pl OR, arm.e / arm.s max (coins = e - s: two monotonic
//         counters, so spent coins never come back in a merge), own OR, up per-digit max, run: the newer runT wins.
//         The SAVE CODE does not carry it (a code typed offline restores the levels; the cloud backup or a link the rest).
//   cos   the INVENTORY / COSMETICS / ARENA (ARENA.md A2): { eq:{hat,hair,shirt,skin,feet,aura,held}, eqT, tx, txc, txT,
//         seen, ui, at, mv:[4], mvT, mute:[pid], blk:[pid], set, setT, pid }. OWNED items are derived from the levels
//         beaten (cosmetics-data.js), never stored. eq+eqT / tx+txc+txT / mv+mvT / set+setT: the newer stamp wins as a
//         pair; seen / ui OR; at max; mute / blk union (newest 100); pid: the smaller non-empty one. A reset keeps
//         mute, blk, set and pid (safety settings and the arena id are not progress). Not in the SAVE CODE; a save
//         LINK carries it but never its pid. tx is re-checked with textfilter.js checkShirt on every load.
//
// REDUNDANT, WRITE-THROUGH COPIES (every update writes all of them; every load reads all of them):
//   1. localStorage "platypus.save.v2"  and  "platypus.save.v2.bak"   envelope { v, sum: fnv1a32(JSON(d)), d }
//   2. IndexedDB "platypus-save" / store "kv" / key "save"            same envelope (async; strict durability on wins)
//   3. cookie "platy_s2" (base64url envelope WITHOUT the relay token) + "platy_c" (the save code), scoped to the
//      game's folder and Secure on https. (http://platyfy.com moves to https at once and carries its save along:
//      carryOut / carryIn, guarded by a one-time nonce cookie, so a #carry= link from anyone else is ignored.)
//   4. the legacy keys of every older build (platypus.progress.v1, platypus.name.v1, platypus.online.v1 and, only
//      when it is missing, the platyfy-wide platyfy.online.v1 that other games share), so a rollback finds everything.
// OTHER TABS: before every write the copy another tab wrote is merged in (pull), and the "storage" event merges at
// once, so a stale tab can never write an older save over a newer one.
// A SECRET made because no synchronous copy had one is PROVISIONAL (sp: 1, saved as such in every copy; no code
// cookie, no cloud backup under it) until IndexedDB has really answered (a timeout is not an answer). Any real secret
// wins over it in a merge, with that session's name and identity, even on a later load, so the save code the player
// photographed stays valid. IndexedDB is never written before it has been read. A RESTORED secret is stamped (secT):
// between two real secrets the later-adopted one wins, so an older tab can never write the old code back.
// On load every copy that parses and passes its checksum is MERGED (never "last one wins"): unlocked = max,
// beaten = OR, bests = min non-zero, Level 4 counters = max, flags = max, name / current level = the newer stamp.
// So progress can never go backwards, and one broken or wiped copy costs nothing. A quota error drops the
// rebuildable platyfy-online cache and retries; if the save still cannot be written, status.local = "failed" and
// the main screen tells the player to keep their save code (it is never dropped silently).
//
// SAVE CODE "PLATY-XXXX-XXXX-XXXX": 12 Crockford base32 chars = 60 bits: the 40-bit secret, the highest level beaten
// (5 bits), Level 4 hard mode (1 bit), version (2 bits) and a 12-bit check (a typo is caught 4095 times in 4096).
// Typed on ANY device it restores the progress at once, offline. Online it also finds the CLOUD BACKUP: a private
// record on the relay (through platyfy-online.js kvGet/kvPut) named by PBKDF2(secret) and AES-GCM encrypted with a
// key from the same derivation, so the public record list shows nothing usable. That brings back the name, the
// identity that owns it (so it is never "taken") and the full progress. The SAVE LINK (#save=P2.<base64>.<sum>)
// carries the whole document (minus the relay token, which comes back from the cloud record), name included, with
// no network at all; opening one only prefills RESTORE. Restoring a link takes its secret, name and progress but
// NEVER its ids (o / os / token): anyone can build a link, and ids are public, so those come only from this device
// and from the cloud record of the secret. The cloud follows online-config.js PLATY_FALLBACK (empty =
// fully offline, no save traffic either).
//
// API: createSaveStore(opts) -> store
//   store.doc (read only)  store.update(fn(doc), { durable, cloud: "now" | "soon" | "none" })  store.flush({ beacon })
//   store.ready() -> Promise (IndexedDB merged + legacy keys rewritten; never rejects)  store.onChange(fn)
//   store.code  store.longCode()  store.restore(text) -> Promise<{ ok, reason, applied, name, highest }>
//   store.setIdentity({ name, tok, rid, rname, o, pcl })  store.formerIds()  store.status  store.persist()
//   pure helpers (node unit tests): merge, normalize, encodeCode, decodeCode, fromLegacy, blank
import { checkName } from "./names.js";
import * as CFG from "./online-config.js";
// ARENA.md A2 / A9: the custom shirt text is re-checked on every load with textfilter.js checkShirt (NETWORK owner).
// Loaded without a static import so a build without that module still loads every save (then only control
// characters are stripped and the text is cut to 40 until it is there).
const TF = await import("./textfilter.js").catch(() => null);

export const SAVE_V = 2;
const LS_KEY = "platypus.save.v2", LS_BAK = "platypus.save.v2.bak";
const IDB_NAME = "platypus-save", IDB_STORE = "kv", IDB_KEY = "save";
const CK_DOC = "platy_s2", CK_CODE = "platy_c", CK_AGE = 34560000; // 400 days
const L_PROGRESS = "platypus.progress.v1", L_NAME = "platypus.name.v1", L_ID = "platypus.online.v1", L_PFO = "platyfy.online.v1";
const PFO_CACHE = "platyfy.online.cache.v1"; // rebuildable: the first thing dropped when the origin is full
// the cloud backup goes through the same shared module as the boards' fallback (online-config.js PLATY_FALLBACK,
// relative to src/): an empty config means the game is fully offline, and then so is the save
const CLOUD_URL = typeof CFG.PLATY_FALLBACK === "string" ? CFG.PLATY_FALLBACK : "";
const CK_CARRY = "platy_carry"; // the one-time nonce of the http -> https move (see carryOut / carryIn)
const PEPPER = "platypus-code-v1|";

// ---------------------------------------------------------------- small pure helpers
const isNum = (v) => typeof v === "number" && isFinite(v);
const pos = (v) => (isNum(v) && v > 0 ? Math.floor(v) : 0);
const isHex = (s, n) => typeof s === "string" && s.length === n && /^[0-9a-f]+$/.test(s);
export function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}
const hex8 = (n) => ("0000000" + (n >>> 0).toString(16)).slice(-8);
function rndHex(n) {
  const b = new Uint8Array(Math.ceil(n / 2));
  try { crypto.getRandomValues(b); } catch (e) { for (let i = 0; i < b.length; i++) b[i] = (Math.random() * 256) | 0; }
  let s = ""; for (const x of b) s += (x < 16 ? "0" : "") + x.toString(16);
  return s.slice(0, n);
}
const okName = (n) => { const c = checkName(n); return c.ok ? c.name : ""; };

export function blank() {
  return { v: SAVE_V, ep: 0, rev: 0, t: 0, sec: "", sp: 0, secT: 0, name: "", nameT: 0, tok: "", rid: "", rname: "", o: "", pcl: "", os: [],
    p: { un: 1, bt: "", best: [], l4w: 0, l4hw: 0, l4c: 0, l4hc: 0 }, fl: {}, cur: null, curT: 0, mg: blankMg(), cos: blankCos() };
}
// ---------------------------------------------------------------- inventory / cosmetics / arena (ARENA.md A2)
export const COS_SLOTS = ["hat", "hair", "shirt", "skin", "feet", "aura", "held"];
export const COS_SET_DEFAULT = 1; // bit 1 = jumpscares ON
export function blankCos() {
  return { eq: { hat: "", hair: "", shirt: "", skin: "", feet: "", aura: "", held: "" }, eqT: 0, tx: "", txc: 0, txT: 0,
    seen: 0, ui: 0, at: 0, mv: [], mvT: 0, mute: [], blk: [], set: COS_SET_DEFAULT, setT: 0, pid: "" };
}
const COS_ID = /^[a-z]{2,12}$/;
const PID_RE = /^[0-9a-f]{12}$/;
export function checkShirtText(raw) {
  if (TF && typeof TF.checkShirt === "function") { try { return TF.checkShirt(raw); } catch (e) { return { ok: false, reason: "hate" }; } }
  const t = String(raw == null ? "" : raw).replace(/[\u0000-\u001f\u007f-\u009f]/g, " ").replace(/\s+/g, " ").trim();
  if (!t) return { ok: false, reason: "empty" };
  if (t.length > 40) return { ok: false, reason: "long" };
  return { ok: true, text: t };
}
const pidList = (v) => {
  const out = [];
  if (Array.isArray(v)) for (const x of v) if (typeof x === "string" && PID_RE.test(x) && out.indexOf(x) < 0) out.push(x);
  return out.slice(-100);
};
export function normalizeCos(o) {
  const c = blankCos();
  if (!o || typeof o !== "object") return c;
  const eq = o.eq && typeof o.eq === "object" ? o.eq : {};
  // unknown ids are KEPT (a rollback or a future item never loses an equip); cosmetics-data cleanEquip ignores them
  for (const k of COS_SLOTS) c.eq[k] = typeof eq[k] === "string" && COS_ID.test(eq[k]) ? eq[k] : "";
  c.eqT = pos(o.eqT);
  if (typeof o.tx === "string" && o.tx) { const r = checkShirtText(o.tx.slice(0, 60)); c.tx = r.ok ? r.text : ""; }
  c.txc = intIn(o.txc, 0, 5); c.txT = pos(o.txT);
  c.seen = intIn(o.seen, 0, 0x7fffffff); c.ui = intIn(o.ui, 0, 255);
  c.at = intIn(o.at, 0, 1e9);
  c.mv = Array.isArray(o.mv) ? o.mv.filter((x) => typeof x === "string" && COS_ID.test(x)).slice(0, 4) : [];
  c.mvT = pos(o.mvT);
  c.mute = pidList(o.mute); c.blk = pidList(o.blk);
  c.set = isNum(o.set) ? intIn(o.set, 0, 255) : COS_SET_DEFAULT; c.setT = pos(o.setT);
  c.pid = typeof o.pid === "string" && PID_RE.test(o.pid) ? o.pid : "";
  return c;
}
// mute / blk are SETS: a merge is their union in canonical (sorted) order, so it is idempotent, commutative and
// associative. Beyond 100 the ones added most recently in either list are kept (a pid ranks by its distance from the
// end of the list that holds it most recently: mute() appends), ties by the pid itself.
function mergePids(a, b) {
  const rank = new Map();
  for (const L of [a || [], b || []]) for (let i = 0; i < L.length; i++) {
    const d = L.length - 1 - i, x = L[i];
    if (!rank.has(x) || d < rank.get(x)) rank.set(x, d);
  }
  let all = Array.from(rank.keys());
  if (all.length > 100) all = all.sort((x, y) => rank.get(x) - rank.get(y) || (x < y ? -1 : x > y ? 1 : 0)).slice(0, 100);
  return all.sort();
}
// the newer stamp wins as a pair; an exact tie is broken by the content, so merge(a, b) == merge(b, a)
function newer(a, b, tKey, pick) {
  if (a[tKey] !== b[tKey]) return a[tKey] > b[tKey] ? a : b;
  return JSON.stringify(pick(a)) >= JSON.stringify(pick(b)) ? a : b;
}
export function mergePid(a, b) { return a && b ? (a < b ? a : b) : a || b || ""; }
export function mergeCos(a, b) {
  a = a || blankCos(); b = b || blankCos();
  const c = blankCos();
  const e = newer(a, b, "eqT", (x) => x.eq);
  for (const k of COS_SLOTS) c.eq[k] = e.eq[k] || "";
  c.eqT = e.eqT;
  const t = newer(a, b, "txT", (x) => [x.tx, x.txc]);
  c.tx = t.tx; c.txc = t.txc; c.txT = t.txT;
  c.seen = (a.seen | b.seen) & 0x7fffffff; c.ui = (a.ui | b.ui) & 255;
  c.at = Math.max(a.at, b.at);
  const m = newer(a, b, "mvT", (x) => x.mv);
  c.mv = m.mv.slice(0, 4); c.mvT = m.mvT;
  c.mute = mergePids(a.mute, b.mute); c.blk = mergePids(a.blk, b.blk);
  const s = newer(a, b, "setT", (x) => x.set);
  c.set = s.set; c.setT = s.setT;
  c.pid = mergePid(a.pid, b.pid);
  return c;
}
// the cookie's slim copy: only the fields that differ from a blank cos (normalizeCos reads the rest back as the
// defaults), mute / blk cut to the newest 20; null when nothing is set
export function slimCos(c) {
  const b = blankCos(), o = {};
  let any = false;
  for (const k in b) {
    if (k === "eq") { const e = {}; let has = false; for (const s of COS_SLOTS) if (c.eq[s]) { e[s] = c.eq[s]; has = true; } if (has) { o.eq = e; any = true; } continue; }
    const v = k === "mute" || k === "blk" ? c[k].slice(-20) : c[k];
    if (JSON.stringify(v) !== JSON.stringify(b[k])) { o[k] = v; any = true; }
  }
  return any ? o : null;
}
// a progress reset: everything goes except the safety settings and the arena id (ARENA.md A2)
export function resetCos(c) {
  const n = blankCos();
  if (c) { n.mute = c.mute.slice(); n.blk = c.blk.slice(); n.set = c.set; n.setT = c.setT; n.pid = c.pid; }
  return n;
}
// ---------------------------------------------------------------- minigames + the persistent armory (MINIGAMES.md A3)
export const MG_COUNT = 10;
export const MG_LOW = [1, 1, 1, 1, 1, 0, 0, 0, 0, 0]; // 1 = lower is better (M1-M5 times)
export function blankMg() { return { bt: "", best: [], an: 0, pl: 0, arm: { e: 0, s: 0, own: 1, up: "", run: null, runT: 0 } }; }
const intIn = (v, lo, hi) => (isNum(v) ? Math.max(lo, Math.min(hi, Math.floor(v))) : lo);
export function normalizeMg(o) {
  const g = blankMg();
  if (!o || typeof o !== "object") return g;
  g.bt = typeof o.bt === "string" && /^[01]{0,10}$/.test(o.bt) ? o.bt.replace(/0+$/, "") : "";
  g.best = Array.isArray(o.best) ? o.best.slice(0, MG_COUNT).map(pos) : [];
  g.an = intIn(o.an, 0, 1023); g.pl = intIn(o.pl, 0, 1023);
  const a = o.arm && typeof o.arm === "object" ? o.arm : {};
  g.arm.e = Math.min(1e9, pos(a.e)); g.arm.s = Math.min(1e9, pos(a.s)); // s > e may happen briefly; coins clamp at 0
  g.arm.own = (intIn(a.own, 0, 0x3fffffff) | 1) >>> 0; // bit 0 = the free Pea Shooter, always owned
  g.arm.up = typeof a.up === "string" && /^[0-9]{0,12}$/.test(a.up) ? a.up.replace(/0+$/, "") : "";
  const r = a.run;
  g.arm.run = r && typeof r === "object" && isNum(r.m) && r.m >= 6 && r.m <= 8 && isNum(r.w) && r.w >= 0 && r.w <= 30
    ? { m: Math.floor(r.m), w: Math.floor(r.w) } : null;
  g.arm.runT = pos(a.runT);
  return g;
}
// never lowers anything; merge(a, merge(a, b)) == merge(a, b); commutative except for an exact runT tie (a's run kept)
export function mergeMg(a, b) {
  a = a || blankMg(); b = b || blankMg();
  const g = blankMg();
  const n = Math.max(a.bt.length, b.bt.length);
  let bt = "";
  for (let i = 0; i < n; i++) bt += a.bt.charAt(i) === "1" || b.bt.charAt(i) === "1" ? "1" : "0";
  g.bt = bt.replace(/0+$/, "");
  const m = Math.max(a.best.length, b.best.length);
  for (let i = 0; i < m; i++) {
    const x = a.best[i] || 0, y = b.best[i] || 0;
    g.best[i] = x && y ? (MG_LOW[i] ? Math.min(x, y) : Math.max(x, y)) : x || y;
  }
  g.an = (a.an | b.an) & 1023; g.pl = (a.pl | b.pl) & 1023;
  const A = a.arm, B = b.arm;
  g.arm.e = Math.max(A.e, B.e); g.arm.s = Math.max(A.s, B.s);
  g.arm.own = ((A.own | B.own) | 1) >>> 0;
  const u = Math.max(A.up.length, B.up.length);
  let up = "";
  for (let i = 0; i < u; i++) up += String(Math.max(+(A.up.charAt(i) || 0), +(B.up.charAt(i) || 0)));
  g.arm.up = up.replace(/0+$/, "");
  const w = B.runT > A.runT ? B : A;
  g.arm.run = w.run ? { m: w.run.m, w: w.run.w } : null; g.arm.runT = w.runT;
  return g;
}
// anything parsed from anywhere -> a clean doc (or null when it is not a save at all)
export function normalize(o) {
  if (!o || typeof o !== "object" || o.v !== SAVE_V || !o.p || typeof o.p !== "object") return null;
  const d = blank();
  d.ep = pos(o.ep); d.rev = pos(o.rev); d.t = pos(o.t);
  d.sec = isHex(o.sec, 10) ? o.sec : "";
  d.sp = d.sec && o.sp ? 1 : 0; d.secT = d.sec ? pos(o.secT) : 0;
  d.name = okName(o.name); d.nameT = pos(o.nameT); // an empty name keeps its stamp: that is a deliberate clear
  d.tok = isHex(o.tok, 64) ? o.tok : "";
  d.rid = typeof o.rid === "string" ? o.rid.slice(0, 40) : "";
  d.rname = okName(o.rname);
  d.o = isHex(o.o, 12) ? o.o : "";
  d.pcl = okName(o.pcl);
  d.os = Array.isArray(o.os) ? o.os.filter((x) => isHex(x, 12) && x !== d.o).slice(0, 6) : [];
  const p = o.p;
  d.p.un = Math.max(1, Math.min(99, pos(p.un) || 1));
  d.p.bt = typeof p.bt === "string" ? p.bt.replace(/[^01]/g, "0").slice(0, 99) : "";
  d.p.best = Array.isArray(p.best) ? p.best.slice(0, 99).map(pos) : [];
  d.p.l4w = pos(p.l4w); d.p.l4hw = pos(p.l4hw); d.p.l4c = pos(p.l4c); d.p.l4hc = pos(p.l4hc);
  if (o.fl && typeof o.fl === "object") for (const k of Object.keys(o.fl).slice(0, 64)) if (/^[0-9]{1,2}\.[a-z0-9_]{1,24}$/i.test(k) && pos(o.fl[k])) d.fl[k] = pos(o.fl[k]);
  if (o.cur && typeof o.cur === "object" && pos(o.cur.lv) && typeof o.cur.at === "string" && /^[a-z0-9_]{1,24}$/i.test(o.cur.at)) d.cur = { lv: pos(o.cur.lv), at: o.cur.at, t: pos(o.cur.t) };
  d.curT = pos(o.curT);
  d.mg = normalizeMg(o.mg);
  d.cos = normalizeCos(o.cos);
  return d;
}
export const beatenAt = (d, i) => d.p.bt.charAt(i) === "1";
export function setBeaten(d, i) { let s = d.p.bt; while (s.length <= i) s += "0"; d.p.bt = s.slice(0, i) + "1" + s.slice(i + 1); }
export function highestBeaten(d) { const i = d.p.bt.lastIndexOf("1"); return i + 1; }
function hasContent(d) {
  return !!(d.name || d.p.bt.indexOf("1") >= 0 || d.p.un > 1 || d.p.l4w || d.cur || (d.mg && (d.mg.bt.indexOf("1") >= 0 || d.mg.arm.e > 0)) ||
    (d.cos && (d.cos.at > 0 || COS_SLOTS.some((k) => !!d.cos.eq[k]))));
}
// what the cloud cares about (no stamps) - for "did anything change"
function content(d) { return JSON.stringify([d.ep, d.sec, d.sp, d.name, d.tok, d.o, d.os, d.pcl, d.rname, d.p, d.fl, d.cur && d.cur.lv, d.cur && d.cur.at, d.mg, d.cos]); }

// MERGE: a = this device (its own secret and identity win), b = another copy. Never lowers any progress field;
// merge(a, merge(a, b)) == merge(a, b).
export function merge(a, b) {
  if (!b) return a;
  if (!a) return b;
  if (a.ep !== b.ep) {
    // a reset: the newer epoch's progress wins whole; identity is not progress, keep the device's own
    const w = a.ep > b.ep ? a : b, l = w === a ? b : a;
    const out = JSON.parse(JSON.stringify(w));
    // ARENA.md A2: the reset takes cos with it, but the safety settings (mute / block / settings) and the arena id
    // of BOTH sides survive
    const ca = a.cos || blankCos(), cb = b.cos || blankCos(), wc = out.cos || blankCos();
    wc.mute = mergePids(ca.mute, cb.mute); wc.blk = mergePids(ca.blk, cb.blk);
    const st = newer(ca, cb, "setT", (x) => x.set); wc.set = st.set; wc.setT = st.setT;
    wc.pid = mergePid(ca.pid, cb.pid);
    out.cos = wc;
    mergeIdent(out, a, b);
    out.rev = Math.max(a.rev, b.rev); out.t = Math.max(a.t, b.t);
    return out;
  }
  const d = blank();
  d.ep = a.ep; d.rev = Math.max(a.rev, b.rev); d.t = Math.max(a.t, b.t);
  const n = Math.max(a.p.bt.length, b.p.bt.length);
  let bt = "";
  for (let i = 0; i < n; i++) bt += beatenAt(a, i) || beatenAt(b, i) ? "1" : "0";
  d.p.bt = bt.replace(/0+$/, "");
  d.p.un = Math.max(a.p.un, b.p.un);
  const m = Math.max(a.p.best.length, b.p.best.length);
  for (let i = 0; i < m; i++) { const x = a.p.best[i] || 0, y = b.p.best[i] || 0; d.p.best[i] = x && y ? Math.min(x, y) : x || y; }
  for (const k of ["l4w", "l4hw", "l4c", "l4hc"]) d.p[k] = Math.max(a.p[k], b.p[k]);
  for (const src of [a.fl, b.fl]) for (const k in src) d.fl[k] = Math.max(d.fl[k] || 0, src[k]);
  // the current level: the newer stamp wins (a clear is a stamp too)
  if (b.curT > a.curT) { d.cur = b.cur ? { ...b.cur } : null; d.curT = b.curT; } else { d.cur = a.cur ? { ...a.cur } : null; d.curT = a.curT; }
  d.mg = mergeMg(a.mg, b.mg);
  d.cos = mergeCos(a.cos, b.cos);
  mergeIdent(d, a, b);
  return d;
}
// IDENTITY (secret, relay token, platyfy id): normally this device's (a). Two exceptions, so a code is never lost:
//  - a PROVISIONAL secret (sp: made because no copy could be read yet) always gives way to a real one, and so does
//    the whole identity and the name of that provisional session (the real player's name is never replaced by one
//    typed while the save could not be read);
//  - between two different real secrets, the one adopted LATER (secT: a restored code) wins, so a stale tab or an
//    older copy can never put back the code the player just replaced.
function mergeIdent(d, a, b) {
  const aReal = !!a.sec && !a.sp, bReal = !!b.sec && !b.sp;
  let p = a, q = b;
  if ((!a.sec && b.sec) || (bReal && !aReal) || (aReal && bReal && a.sec !== b.sec && (b.secT || 0) > (a.secT || 0))) { p = b; q = a; }
  // name: the newer stamp (a tie keeps a's); an empty name wins only with a newer stamp (a deliberate clear)
  if (aReal !== bReal && p.name) { d.name = p.name; d.nameT = p.nameT; }
  else if (b.nameT > a.nameT || (b.name && !a.name && b.nameT === a.nameT)) { d.name = b.name; d.nameT = b.nameT; }
  else { d.name = a.name; d.nameT = a.nameT; }
  const s = p.sec ? p : q;
  d.sec = s.sec; d.sp = s.sec ? s.sp || 0 : 0; d.secT = s.sec ? s.secT || 0 : 0;
  d.tok = p.tok || q.tok; d.rid = p.tok ? p.rid : q.rid; d.rname = p.tok ? p.rname : q.rname;
  d.o = p.o || q.o; d.pcl = p.o ? p.pcl : q.pcl;
  const os = [];
  for (const x of [].concat(a.os || [], b.os || [], [a.o, b.o])) if (x && x !== d.o && os.indexOf(x) < 0) os.push(x);
  d.os = os.slice(-6);
}

// ---------------------------------------------------------------- legacy (every older build) -> a v2 doc
// get(key) -> raw string | null
export function fromLegacy(get) {
  const d = blank();
  const parse = (k) => { try { const v = get(k); return v ? JSON.parse(v) : null; } catch (e) { return null; } };
  const o = parse(L_PROGRESS);
  if (o && typeof o.unlocked === "number") {
    d.p.un = Math.max(1, pos(o.unlocked) || 1);
    if (Array.isArray(o.beaten)) o.beaten.forEach((b, i) => { if (b) setBeaten(d, i); });
    if (Array.isArray(o.best)) d.p.best = o.best.slice(0, 99).map(pos);
    d.p.l4w = pos(o.l4wins);
    if (o.l4wins === undefined && beatenAt(d, 3)) d.p.l4w = 1; // wins from before they were counted
    d.p.l4hw = pos(o.l4hardWins); d.p.l4c = pos(o.l4bestCoins); d.p.l4hc = pos(o.l4bestHardCoins);
  }
  const n1 = parse(L_NAME), id = parse(L_ID), pf = parse(L_PFO);
  const name = okName(n1) || okName(id && id.name) || okName(pf && pf.name);
  if (name) { d.name = name; d.nameT = 1; }
  if (id && isHex(id.token, 64)) { d.tok = id.token; d.rid = typeof id.id === "string" ? id.id : ""; d.rname = okName(id.name); }
  if (pf && isHex(pf.o, 12)) { d.o = pf.o; d.pcl = okName(pf.claimed); }
  return d;
}

// ---------------------------------------------------------------- the save code
const B32 = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"; // Crockford
function checkOf(v48) { return fnv1a(PEPPER + v48.toString(16)) & 0xfff; }
// sec: 10 hex; hi: highest level beaten 0..31; hard: Level 4 hard mode -> "PLATY-XXXX-XXXX-XXXX"
export function encodeCode(sec, hi, hard) {
  const S = parseInt(sec, 16);
  const v48 = S * 256 + (Math.max(0, Math.min(31, hi | 0)) << 3) + ((hard ? 1 : 0) << 2) + 1; // version 1
  const ck = checkOf(v48);
  const hi24 = Math.floor(v48 / 16777216), lo24 = v48 % 16777216;
  const A = hi24 * 64 + Math.floor(lo24 / 262144), B = (lo24 % 262144) * 4096 + ck;
  let s = "";
  for (const x of [A, B]) for (let i = 5; i >= 0; i--) s += B32[Math.floor(x / Math.pow(32, i)) % 32];
  return "PLATY-" + s.slice(0, 4) + "-" + s.slice(4, 8) + "-" + s.slice(8, 12);
}
// forgiving: any case, spaces / dashes, the PLATY prefix, O->0, I/L->1, U->V. -> { sec, hi, hard } | null (typo)
export function decodeCode(text) {
  let s = String(text || "").toUpperCase().replace(/[\s\-_.]/g, "");
  if (s.startsWith("PLATY")) s = s.slice(5);
  s = s.replace(/O/g, "0").replace(/[IL]/g, "1").replace(/U/g, "V");
  if (s.length !== 12) return null;
  let A = 0, B = 0;
  for (let i = 0; i < 12; i++) {
    const k = B32.indexOf(s[i]);
    if (k < 0) return null;
    if (i < 6) A = A * 32 + k; else B = B * 32 + k;
  }
  const ck = B % 4096;
  const lo24 = (A % 64) * 262144 + Math.floor(B / 4096), hi24 = Math.floor(A / 64);
  const v48 = hi24 * 16777216 + lo24;
  if (checkOf(v48) !== ck || (v48 % 4) !== 1) return null;
  const S = Math.floor(v48 / 256);
  return { sec: ("0000000000" + S.toString(16)).slice(-10), hi: (v48 >> 3) & 31, hard: !!((v48 >> 2) & 1) };
}
// the whole doc as a link-safe string: "P2.<base64url JSON>.<fnv hex>"
function b64e(str) {
  const u = unescape(encodeURIComponent(str));
  return btoa(u).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function b64d(s) {
  s = s.replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  return decodeURIComponent(escape(atob(s)));
}
export function encodeLong(d) { const j = JSON.stringify(d); return "P2." + b64e(j) + "." + hex8(fnv1a(j)); }
// what may leave this device in a link or a cookie: everything except the relay token (online.js: the token travels
// only inside POST bodies). The cloud backup, found through the secret, brings the token back on a restore.
export function shareable(d) { const c = JSON.parse(JSON.stringify(d)); c.tok = ""; c.rid = ""; c.rname = ""; return c; }
export function decodeLong(text) {
  try {
    const m = /^P2\.([A-Za-z0-9_-]+)\.([0-9a-f]{8})$/.exec(String(text || "").trim());
    if (!m) return null;
    const j = b64d(m[1]);
    if (hex8(fnv1a(j)) !== m[2]) return null;
    return normalize(JSON.parse(j));
  } catch (e) { return null; }
}

// ---------------------------------------------------------------- the store (browser)
export function createSaveStore(opts) {
  opts = opts || {};
  const W = typeof window !== "undefined" ? window : null;
  const status = { local: "ok", cookie: "ok", idb: "pending", cloud: "off", lastCloudAt: 0, restoredFrom: "", persisted: false };
  const listeners = [];
  let doc = blank();

  // ---- raw storage access, each in its own try
  function lsGet(k) { try { return W.localStorage.getItem(k); } catch (e) { return null; } }
  function lsSetRaw(k, v) {
    try { W.localStorage.setItem(k, v); return true; } catch (e) {
      // a full origin: drop the rebuildable cache of platyfy-online.js and try once more
      try { W.localStorage.removeItem(PFO_CACHE); W.localStorage.setItem(k, v); return true; } catch (e2) { return false; }
    }
  }
  function cookieGet(name) {
    try {
      const m = document.cookie.match(new RegExp("(?:^|;\\s*)" + name + "=([^;]*)"));
      return m ? decodeURIComponent(m[1]) : null;
    } catch (e) { return null; }
  }
  // scoped to the game's own folder (never sent with the other platyfy games' requests) and Secure on https (never
  // sent in clear text). An older build's path=/ copy is read once by loadSync and then removed.
  const ckPath = (() => { try { return W.location.pathname.replace(/[^/]*$/, "") || "/"; } catch (e) { return "/"; } })();
  const ckSecure = (() => { try { return W.location.protocol === "https:" ? "; Secure" : ""; } catch (e) { return ""; } })();
  function cookieSet(name, val, age) {
    try {
      document.cookie = name + "=" + encodeURIComponent(val) + "; path=" + ckPath + "; max-age=" + (age === undefined ? CK_AGE : age) + "; SameSite=Lax" + ckSecure;
      if (ckPath !== "/") document.cookie = name + "=; path=/; max-age=0";
      return age === 0 || cookieGet(name) === val;
    } catch (e) { return false; }
  }
  const envelope = (d) => { const j = JSON.stringify(d); return { v: SAVE_V, sum: hex8(fnv1a(j)), d: JSON.parse(j) }; };
  function openEnv(e) {
    try {
      if (typeof e === "string") e = JSON.parse(e);
      if (!e || e.v !== SAVE_V || !e.d) return null;
      if (hex8(fnv1a(JSON.stringify(e.d))) !== e.sum) return null; // damaged copy: ignored, never trusted
      return normalize(e.d);
    } catch (err) { return null; }
  }

  // ---- IndexedDB (async)
  // idbAnswered: IndexedDB really answered (opened, failed, or does not exist). A timeout is NOT an answer: the
  // copy in it may hold the player's secret, so a provisional secret stays provisional (and if IndexedDB opens late
  // after all, it is read and merged then).
  let idbP = null, idbAnswered = false;
  function idb() {
    if (idbP) return idbP;
    idbP = new Promise((res) => {
      let done = false;
      const fin = (db, answered) => { if (done) return; done = true; idbAnswered = answered; res(db); };
      try {
        if (!W || !W.indexedDB) { fin(null, true); return; }
        const rq = W.indexedDB.open(IDB_NAME, 1);
        rq.onupgradeneeded = () => { try { rq.result.createObjectStore(IDB_STORE); } catch (e) { /* exists */ } };
        rq.onsuccess = () => { if (done) { if (!idbAnswered) lateIdb(rq.result); return; } fin(rq.result, true); };
        rq.onerror = () => fin(null, true);
        // onblocked: keep waiting (a success usually follows); the timeout decides
        setTimeout(() => fin(null, false), opts.idbTimeout === undefined ? 4000 : opts.idbTimeout);
      } catch (e) { fin(null, true); }
    });
    return idbP;
  }
  function lateIdb(db) {
    idbP = Promise.resolve(db); idbAnswered = true;
    idbLoadP = null;
    loadIdb().then(() => { if (cloudOn() && !doc.sp) schedulePush(1500); });
  }
  async function idbGet() {
    const db = await idb();
    if (!db) return null;
    return new Promise((res) => {
      try {
        const rq = db.transaction(IDB_STORE, "readonly").objectStore(IDB_STORE).get(IDB_KEY);
        rq.onsuccess = () => res(rq.result || null);
        rq.onerror = () => res(null);
      } catch (e) { res(null); }
    });
  }
  // every write waits until IndexedDB has been READ and merged (loadIdb), then writes the doc as it is THEN: a copy
  // made before the read (a wiped localStorage, a provisional secret) never overwrites the one in IndexedDB.
  let idbChain = Promise.resolve();
  function idbPut(durable) {
    idbChain = idbChain.then(async () => {
      await loadIdb();
      const db = await idb();
      if (!db) { status.idb = "failed"; return; }
      await new Promise((res) => {
        try {
          const tx = db.transaction(IDB_STORE, "readwrite", { durability: durable ? "strict" : "relaxed" });
          tx.objectStore(IDB_STORE).put(envelope(doc), IDB_KEY);
          tx.oncomplete = () => { status.idb = "ok"; res(); };
          tx.onerror = tx.onabort = () => { status.idb = "failed"; res(); };
        } catch (e) { status.idb = "failed"; res(); }
      });
    }).catch(() => {});
    return idbChain;
  }

  // ---- write every copy
  function legacyWrite(d) {
    const beaten = [];
    for (let i = 0; i < Math.max(13, d.p.bt.length); i++) beaten.push(beatenAt(d, i));
    lsSetRaw(L_PROGRESS, JSON.stringify({ unlocked: d.p.un, beaten, best: d.p.best, l4wins: d.p.l4w, l4hardWins: d.p.l4hw, l4bestCoins: d.p.l4c, l4bestHardCoins: d.p.l4hc }));
    if (d.name) lsSetRaw(L_NAME, JSON.stringify(d.name));
    if (d.tok) lsSetRaw(L_ID, JSON.stringify({ token: d.tok, id: d.rid, name: d.rname }));
    if (d.o) {
      // shared with the other platyfy games (Adventure Cube, ...): only written back when it is GONE. When it holds
      // another id (another game made one, or this save was restored from another device) it is left alone:
      // online.js reports platyfy-online.js's id here, the old one goes to d.os, and claimName({ mine: os }) takes
      // the name back without taking anything from the other games.
      let pf = null; try { pf = JSON.parse(lsGet(L_PFO) || "null"); } catch (e) { pf = null; }
      if (!pf || !isHex(pf.o, 12)) lsSetRaw(L_PFO, JSON.stringify({ o: d.o, name: d.name, claimed: d.pcl }));
    }
  }
  // OTHER TABS: every tab holds the doc in memory. Before any write the copy another tab may have written meanwhile
  // is merged in (merge never lowers anything), so a stale tab - switched away from, closed, crashed - can never
  // write an older save over a newer one. The "storage" event merges another tab's writes at once, too.
  let lastLs = null;
  function pull() {
    const raw = lsGet(LS_KEY);
    if (!raw || raw === lastLs) return false;
    lastLs = raw;
    const o = openEnv(raw);
    if (!o) return false;
    const before = content(doc);
    doc = merge(doc, o); // a provisional secret gives way to the other tab's real one; a newer restore wins
    return content(doc) !== before;
  }
  function writeAll(durable) {
    pull();
    const env = envelope(doc);
    const s = JSON.stringify(env);
    const a = lsSetRaw(LS_KEY, s), b = lsSetRaw(LS_BAK, s);
    if (a) lastLs = s;
    legacyWrite(doc);
    const wasLocal = status.local;
    status.local = a || b ? "ok" : "failed";
    const cdoc = shareable(doc); // never the relay token in a cookie
    let c = cookieSet(CK_DOC, b64e(JSON.stringify(envelope(cdoc))));
    if (!c) { // too big for a cookie: drop the bests and flags from the cookie copy only
      const slim = cdoc; slim.p.best = []; slim.fl = {}; if (slim.mg) slim.mg.best = []; // the armory (mg.arm) stays
      if (slim.cos) { const sc = slimCos(slim.cos); if (sc) slim.cos = sc; else delete slim.cos; } // cos stays (A2), compact
      c = cookieSet(CK_DOC, b64e(JSON.stringify(envelope(slim))));
    }
    if (!doc.sp) cookieSet(CK_CODE, codeOf(doc)); // a provisional code never poses as the real one
    status.cookie = c ? "ok" : "failed";
    idbPut(durable);
    if (status.local !== wasLocal) emit();
  }
  function emit() { for (const f of listeners.slice()) { try { f(doc, status); } catch (e) { /* a listener's problem */ } } }

  function codeOf(d) {
    const hard = d.p.l4w >= 5;
    return encodeCode(d.sec, Math.min(31, highestBeaten(d)), hard);
  }

  // ---- load: every synchronous copy now
  let lsWasEmpty = false;
  function loadSync() {
    const copies = [];
    copies.push(["ls", openEnv(lsGet(LS_KEY))]);
    copies.push(["bak", openEnv(lsGet(LS_BAK))]);
    let ck = null; try { const c = cookieGet(CK_DOC); if (c) ck = openEnv(b64d(c)); } catch (e) { ck = null; }
    copies.push(["cookie", ck]);
    const leg = fromLegacy(lsGet);
    copies.push(["legacy", leg]);
    // a save that is not JSON at all is kept aside, never overwritten without a copy
    try { const raw = lsGet(LS_KEY); if (raw && !copies[0][1]) lsSetRaw("platypus.save.v2.corrupt", raw); } catch (e) { /* ignore */ }
    let d = null;
    for (const [, c] of copies) if (c) d = d ? merge(d, c) : c;
    doc = d || blank();
    lsWasEmpty = !lsGet(LS_KEY) && !lsGet(L_PROGRESS);
    if (!copies[0][1] && (copies[1][1] || ck) && hasContent(doc)) status.restoredFrom = ck && !copies[1][1] ? "cookie" : "backup";
    // no real secret in any synchronous copy: the save code cookie, else a PROVISIONAL one (sp: 1, saved as such in
    // every copy) - IndexedDB may still hold the real one, and then that one is kept (mergeIdent), so the code the
    // player photographed stays theirs even when this tab is closed before IndexedDB answers
    if (!doc.sec || doc.sp) { const cc = decodeCode(cookieGet(CK_CODE)); if (cc) { doc.sec = cc.sec; doc.sp = 0; } }
    if (!doc.sec) { doc.sec = rndHex(10); doc.sp = 1; doc.secT = 0; }
    writeAll(false);
  }

  // ---- ready: IndexedDB too, then (later) the cloud
  let idbLoadP = null;
  function loadIdb() {
    if (idbLoadP) return idbLoadP;
    idbLoadP = (async () => {
      let changed = false;
      try {
        const e = await idbGet();
        const d = openEnv(e);
        if (d) {
          const before = content(doc);
          doc = merge(doc, d); // a provisional secret gives way to IndexedDB's real one here
          if (content(doc) !== before) { changed = true; if (!status.restoredFrom && lsWasEmpty) status.restoredFrom = "idb"; }
        }
        if (status.idb === "pending") status.idb = d || e === null ? "ok" : "failed";
      } catch (err) { /* never rejects */ }
      // every copy has really been read: a secret still provisional is this player's now. (A timeout is not a read:
      // it stays provisional, no cloud backup is made under it, and the next load tries again.)
      if (idbAnswered && doc.sp) { doc.sp = 0; changed = true; }
      if (changed) { writeAll(false); emit(); } else if (hasContent(doc)) idbPut(false);
    })();
    return idbLoadP;
  }
  let readyP = null;
  function ready() {
    if (readyP) return readyP;
    readyP = (async () => {
      await loadIdb();
      if (cloudOn()) setTimeout(() => syncCloud(), opts.cloudDelay === undefined ? 2500 : opts.cloudDelay);
    })();
    return readyP;
  }

  // ---- updates
  let lastCloudPush = 0, pushTimer = 0, cipher = null, cloudRev = -1;
  function update(fn, o) {
    o = o || {};
    if (pull()) emit();
    const before = content(doc);
    try { fn(doc); } catch (e) { console.error(e); }
    doc.rev++; doc.t = Date.now();
    writeAll(!!o.durable);
    if (content(doc) !== before) emit();
    const c = o.cloud || (o.durable ? "now" : "soon");
    if (c !== "none" && cloudOn() && hasContent(doc)) {
      const wait = c === "now" ? 1500 : Math.max(4000, 30000 - (Date.now() - lastCloudPush));
      schedulePush(wait);
      precipher();
    }
  }
  function schedulePush(ms) {
    if (pushTimer) { if (ms >= 4000) return; clearTimeout(pushTimer); }
    pushTimer = setTimeout(() => { pushTimer = 0; syncCloud(); }, ms);
  }
  // pagehide / hidden / crash: everything synchronous now; the cloud by a keepalive request
  function flush(o) {
    try { writeAll(true); } catch (e) { /* ignore */ }
    if (o && o.beacon && !doc.sp && cloudOn() && cipher && cipher.rev > cloudRev && cloudMod && cloudMod.kvBeacon) {
      try { if (cloudMod.kvBeacon("s:" + cipher.rec, cipher.value)) cloudRev = cipher.rev; } catch (e) { /* ignore */ }
    }
  }

  // ---- identity (online.js reports every change here)
  function setIdentity(x) {
    const before = content(doc);
    let named = false;
    if (x.name !== undefined) {
      const n = okName(x.name);
      if (n && n !== doc.name) { doc.name = n; doc.nameT = Date.now(); named = true; }
      else if (!n && x.clear && doc.name) { doc.name = ""; doc.nameT = Date.now(); named = true; } // a typed name the server refused
    }
    if (x.tok !== undefined && isHex(x.tok, 64)) doc.tok = x.tok;
    if (x.rid !== undefined && typeof x.rid === "string") doc.rid = x.rid.slice(0, 40);
    if (x.rname !== undefined) doc.rname = okName(x.rname);
    if (x.o !== undefined && isHex(x.o, 12) && x.o !== doc.o) { if (doc.o && doc.os.indexOf(doc.o) < 0) doc.os = doc.os.concat([doc.o]).slice(-6); doc.o = x.o; }
    if (x.pcl !== undefined) doc.pcl = okName(x.pcl);
    if (content(doc) !== before) update(() => {}, { durable: named, cloud: named ? "now" : "soon" });
  }

  // ---- cloud backup (platyfy-online.js kvGet / kvPut on the relay)
  const subtle = (typeof crypto !== "undefined" && crypto.subtle) || null;
  function cloudOn() {
    if (opts.cloud === false || !subtle || !W || !(opts.cloudUrl || CLOUD_URL)) return false;
    if (opts.cloud === true || W.__PLATY_SAVE_CLOUD) return true;
    return /(^|\.)platyfy\.com$/.test(W.location.hostname);
  }
  let cloudMod = null, cloudModP = null;
  function loadCloud() {
    if (cloudMod) return Promise.resolve(cloudMod);
    if (!cloudModP) cloudModP = import(new URL(opts.cloudUrl || CLOUD_URL, import.meta.url).href).then((m) => (cloudMod = m.kvGet ? m : null)).catch(() => null);
    return cloudModP;
  }
  const keyCache = Object.create(null);
  function binB64(b) { let s = ""; for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return btoa(s); }
  function b64Bin(t) { const s = atob(t); const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; }
  function hexBytes(h) { const b = new Uint8Array(h.length / 2); for (let i = 0; i < b.length; i++) b[i] = parseInt(h.substr(i * 2, 2), 16); return b; }
  function bytesHex(b) { let s = ""; for (const x of b) s += (x < 16 ? "0" : "") + x.toString(16); return s; }
  function keysFor(sec) {
    if (keyCache[sec]) return keyCache[sec];
    keyCache[sec] = (async () => {
      const base = await subtle.importKey("raw", hexBytes(sec), "PBKDF2", false, ["deriveBits"]);
      const bits = new Uint8Array(await subtle.deriveBits({ name: "PBKDF2", salt: new TextEncoder().encode("platypus-save-v1"), iterations: 60000, hash: "SHA-256" }, base, 384));
      const key = await subtle.importKey("raw", bits.slice(16, 48), "AES-GCM", false, ["encrypt", "decrypt"]);
      return { rec: bytesHex(bits.slice(0, 10)), key };
    })().catch(() => { delete keyCache[sec]; return null; });
    return keyCache[sec];
  }
  async function seal(k, d) {
    const iv = new Uint8Array(12); crypto.getRandomValues(iv);
    const ct = new Uint8Array(await subtle.encrypt({ name: "AES-GCM", iv }, k.key, new TextEncoder().encode(JSON.stringify(d))));
    return { v: 1, iv: binB64(iv), ct: binB64(ct) };
  }
  async function open(k, rec) {
    try {
      if (!rec || rec.v !== 1 || typeof rec.iv !== "string" || typeof rec.ct !== "string") return null;
      const iv = b64Bin(rec.iv), ct = b64Bin(rec.ct);
      const pt = await subtle.decrypt({ name: "AES-GCM", iv }, k.key, ct);
      return normalize(JSON.parse(new TextDecoder().decode(pt)));
    } catch (e) { return null; } // tampered or someone else's: ignored
  }
  async function precipher() {
    try {
      if (doc.sp) return;
      const k = await keysFor(doc.sec);
      if (!k) return;
      const rev = doc.rev;
      const value = await seal(k, doc);
      if (!cipher || rev >= cipher.rev) cipher = { rev, rec: k.rec, value };
    } catch (e) { /* ignore */ }
  }
  let syncing = null, again = false;
  function syncCloud() {
    if (!cloudOn()) return Promise.resolve(false);
    if (syncing) { again = true; return syncing; }
    syncing = (async () => {
      try {
        await ready();
        if (doc.sp) { status.cloud = "offline"; return false; } // never under a provisional secret
        const m = await loadCloud();
        const k = await keysFor(doc.sec);
        if (!m || !k) { status.cloud = "offline"; return false; }
        const g = await m.kvGet("s:" + k.rec);
        if (!g || !g.ok) { status.cloud = "offline"; return false; }
        const remote = g.data ? await open(k, g.data) : null;
        if (remote) {
          const before = content(doc);
          doc = merge(doc, remote);
          if (content(doc) !== before) { writeAll(false); emit(); }
          if (content(remote) === content(doc)) { status.cloud = "synced"; status.lastCloudAt = Date.now(); cloudRev = doc.rev; return true; }
        }
        if (!hasContent(doc)) { status.cloud = "synced"; return true; }
        const rev = doc.rev;
        const value = await seal(k, doc);
        const p = await m.kvPut("s:" + k.rec, value);
        lastCloudPush = Date.now();
        if (p && p.ok) { status.cloud = "synced"; status.lastCloudAt = Date.now(); cloudRev = rev; cipher = { rev, rec: k.rec, value }; return true; }
        status.cloud = "offline";
        return false;
      } catch (e) { status.cloud = "offline"; return false; }
    })().then((r) => { syncing = null; if (again) { again = false; schedulePush(3000); } return r; });
    return syncing;
  }

  // ---- restore from a save code / save link
  // The cloud record of the restored secret (when online) brings back what a code or a link does not carry: the
  // relay token (never in a link), and for a code the name, the identity and the full progress.
  async function cloudOf(sec) {
    if (!cloudOn()) return { reason: "network" };
    try {
      const m = await loadCloud();
      const k = await keysFor(sec);
      const g = m && k ? await m.kvGet("s:" + k.rec) : null;
      if (!g || !g.ok) return { reason: "network" };
      const remote = g.data ? await open(k, g.data) : null;
      return remote ? { remote } : { reason: "notfound" };
    } catch (e) { return { reason: "network" }; }
  }
  async function restore(text) {
    const t = String(text || "").trim();
    const long = decodeLong(t.replace(/^.*#(save|carry)=/, ""));
    const c = long ? null : decodeCode(t);
    if (!long && !c) return { ok: false, reason: "typo" };
    if (pull()) emit();
    const mine = JSON.parse(JSON.stringify(doc));
    let next;
    if (long) {
      // the whole doc: adopt its secret and name, merge the progress. NOT its ids: anyone can build a link (the
      // platyfy ids are public: every name record holds one), so a link's o / os / relay token would let a stranger
      // take any name ("mine" in claimName) or act as that player. The ids come only from this device and from the
      // CLOUD RECORD of the secret (step 2, or the next cloud sync), which only the player's own devices write.
      const adopted = JSON.parse(JSON.stringify(long));
      adopted.o = ""; adopted.pcl = ""; adopted.os = []; adopted.tok = ""; adopted.rid = ""; adopted.rname = "";
      if (adopted.cos) adopted.cos.pid = ""; // the arena id is this player's own, never taken from a link (A12)
      adopted.sp = 0; adopted.secT = Date.now();
      adopted.ep = mine.ep = Math.max(mine.ep, long.ep);
      next = merge(adopted, mine);
      next.tok = mine.tok; next.rid = mine.rid; next.rname = mine.rname;
      next.sec = long.sec || mine.sec;
    } else {
      // 1. the offline payload, at once
      const off = blank();
      off.ep = mine.ep;
      for (let i = 0; i < c.hi; i++) setBeaten(off, i);
      off.p.un = c.hi + 1;
      if (c.hard) off.p.l4w = 5;
      off.sec = c.sec; off.sp = 0; off.secT = Date.now();
      next = merge(off, mine);
      next.sec = c.sec;
    }
    // 2. the cloud record of that secret
    let applied = "offline";
    const cl = await cloudOf(next.sec);
    const reason = cl.reason || "";
    if (cl.remote) {
      const remote = cl.remote;
      const r2 = JSON.parse(JSON.stringify(remote));
      r2.sec = next.sec; r2.sp = 0; r2.secT = next.secT;
      r2.ep = next.ep = Math.max(next.ep, remote.ep);
      const sec = next.sec;
      next = merge(r2, next); // the restored identity wins; nothing of this device's progress is lost
      next.sec = sec;
      applied = "cloud";
    }
    // the restored name wins over this device's own (even a newer one): restoring is how a player says "this is me"
    const rn = long ? long.name : cl.remote ? cl.remote.name : "";
    if (rn) { next.name = rn; next.nameT = Date.now(); }
    if (mine.o && mine.o !== next.o && next.os.indexOf(mine.o) < 0) next.os = next.os.concat([mine.o]).slice(-6);
    // the restored secret is stamped NOW: every other copy and every other open tab gives way to it (mergeIdent)
    next.sp = 0; next.secT = Date.now();
    doc = next;
    update(() => {}, { durable: true, cloud: "now" });
    return { ok: true, applied, reason, name: doc.name, highest: highestBeaten(doc) };
  }

  function persist() {
    try {
      if (status.persisted || !navigator.storage || !navigator.storage.persist) return;
      if (/Firefox\//.test(navigator.userAgent)) return; // Firefox asks the player with a permission prompt
      navigator.storage.persist().then((ok) => { status.persisted = !!ok; }).catch(() => {});
      status.persisted = true;
    } catch (e) { /* ignore */ }
  }

  loadSync();
  // another tab wrote the save: merge it in at once (the menu shows it; this tab never writes the older one back)
  try {
    W.addEventListener("storage", (e) => {
      if (e.key !== LS_KEY && e.key !== null) return;
      if (pull()) { writeAll(false); emit(); }
    });
  } catch (e) { /* no window */ }

  // THE HTTP -> HTTPS MOVE (main.js): http://platyfy.com is another origin with its own storage, so its save rides
  // along in the hash. Only a carry this very browser started is accepted: carryOut sets a one-time nonce cookie
  // (not Secure, so the https page can read it) and the hash must name it. A #carry= link from anyone else - a
  // crafted one, a stranger's save link - is ignored, never merged silently.
  function carryOut() {
    if (!hasContent(doc)) return "";
    const n = rndHex(16);
    try { document.cookie = CK_CARRY + "=" + n + "; path=/; max-age=120; SameSite=Lax"; } catch (e) { return ""; }
    return "#carry=" + n + "." + encodeLong(shareable(doc));
  }
  function carryIn(hash) {
    const m = /^#carry=([0-9a-f]{16})\.(P2\.[A-Za-z0-9_-]+\.[0-9a-f]{8})$/.exec(String(hash || ""));
    const want = cookieGet(CK_CARRY);
    try { document.cookie = CK_CARRY + "=; path=/; max-age=0"; } catch (e) { /* ignore */ }
    if (!m || !want || want !== m[1]) return false;
    const d = decodeLong(m[2]);
    if (!d) return false;
    if (pull()) emit();
    // the same player's other copy: progress merged; this device's identity kept unless it has none
    const keepIdent = !!(doc.name || doc.o || doc.tok);
    const both = keepIdent ? merge(doc, d) : merge(d, doc);
    if (!keepIdent && d.sec) both.sec = d.sec;
    if (!both.tok && doc.tok) { both.tok = doc.tok; both.rid = doc.rid; both.rname = doc.rname; }
    doc = both;
    update(() => {}, { durable: true, cloud: "now" });
    return true;
  }

  return {
    get doc() { return doc; },
    get status() { return status; },
    get code() { return codeOf(doc); },
    longCode() { return encodeLong(shareable(doc)); }, // the save link: never the relay token
    carryOut, carryIn,
    hasContent() { return hasContent(doc); },
    update, flush, ready, restore, setIdentity, persist, syncCloud,
    formerIds() { return doc.os.slice(); },
    onChange(fn) { listeners.push(fn); return () => { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); }; },
  };
}
