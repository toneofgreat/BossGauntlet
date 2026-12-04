// arena-map.js - the ONE shared arena map: 8 sector records in the platyfy-online kv store (ARENA.md A11.2, A11.3,
// A11.6, A11.7). No THREE, no DOM (localStorage only through the injected `storage`), so it runs in node for the tests.
//
// A piece record is [id, type, x, y, z, r, u]: id 5 chars [a-z0-9], type 0..21, x y z DECIMETRES (ints), r 0..7,
// u a LAMPORT stamp (seconds since ARENA_EPOCH, but always above everything this client has seen in that sector).
// A tombstone is [id, -1, 0, 0, 0, 0, u]. A sector record is { v: 1, p: [pieces], d: [tombstones] } <= 3,900 bytes.
//
// Pure helpers (exported for the tests and the admin tool):
//   validateSector(raw, s) -> { ok, sec, bad }      mergeSector(a, b) -> sec      trimSector(sec) -> sec
//   capPieces(list) -> kept list (stable: lowest u, then id, first)      sectorBytes(sec)     newId()
// The map:
//   const map = createArenaMap({ store, ns, storage, epoch, now, sleep, log })
//   map.loadCache() -> bool (sync, draws the last map at once)    map.load() -> Promise<{ ok, offline, healed }>
//   map.list() -> visible records    map.get(id) -> record | null    map.count    map.online (null | true | false)
//   map.check(type, xm, ym, zm) -> "" | reason      map.make(type, xm, ym, zm, r) -> record    map.tomb(id) -> record
//   map.apply(rec, own) -> bool (merged; own = this client's edit: saved by this client)
//   map.onChange(fn(added[], removed[]))   map.update(dt)   map.flush() -> Promise   map.refresh() -> Promise<newer[]>
//   map.requestResync()   map.stats() -> { count, sectors, dirty, saving, online }
import {
  TYPES, TYPE_COUNT, SEED, SECTORS, MAX_PIECES, SECTOR_PIECES, SECTOR_TOMBS, SECTOR_BYTES, Y_MAX, BUILD_R,
  sectorOf, zoneRule,
} from "./arena-data.js";

export const ID_RE = /^[a-z0-9]{5}$/;
export const SEED_ID_RE = /^s\d{4}$/;
const U_MAX = 2147483648; // 2^31
const KV_LIMIT = 4000;
const SAVE_QUIET = 4000, SAVE_GAP = 10000, VERIFY_WAIT = 2000, SAVE_TRIES = 3, HEAL_GAP = 600000;
const RESYNC_DELAY = 6000, RESYNC_GAP = 30000, CACHE_GAP = 2000, OFFLINE_RETRY = 60000;
const isInt = (v) => typeof v === "number" && Number.isInteger(v);

// ---------------------------------------------------------------------------------------------------------------
// record shape (A11.7). -> 1 piece, -1 tombstone, 0 junk. Zones are checked separately (pieceOk).
export function recKind(r) {
  if (!Array.isArray(r) || r.length !== 7) return 0;
  const [id, type, x, y, z, rot, u] = r;
  if (typeof id !== "string" || !ID_RE.test(id)) return 0;
  if (!isInt(u) || u < 0 || u > U_MAX) return 0;
  if (type === -1) return x === 0 && y === 0 && z === 0 && rot === 0 ? -1 : 0;
  if (!isInt(type) || type < 0 || type >= TYPE_COUNT) return 0;
  if (!isInt(x) || !isInt(y) || !isInt(z) || !isInt(rot)) return 0;
  if (y < 0 || y > Y_MAX || rot < 0 || rot > 7) return 0;
  if (Math.hypot(x, z) > BUILD_R * 10) return 0;
  return 1;
}
// a piece that may exist at all: good shape, not in a protected zone / a spawn band, in its own sector (s optional)
export function pieceOk(r, s) {
  if (recKind(r) !== 1) return false;
  if (zoneRule(r[1], r[2] / 10, r[4] / 10)) return false;
  if (s !== undefined && sectorOf(r[2], r[4]) !== s) return false;
  return true;
}
// the deterministic order of the stable caps: lowest u first, then id
const capOrder = (a, b) => (a[6] - b[6]) || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
const byId = (a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
const recStr = (r) => JSON.stringify(r);
// a total order on records of one id: higher u wins; on equal u a tombstone beats a piece; else the larger text
function beats(a, b) {
  if (a[6] !== b[6]) return a[6] > b[6];
  const ta = a[1] === -1, tb = b[1] === -1;
  if (ta !== tb) return ta;
  return recStr(a) > recStr(b);
}
export const emptySector = () => ({ v: 1, p: [], d: [] });
export const seedSector = (s) => ({ v: 1, p: SEED[s].map((r) => r.slice()), d: [] });
export function sectorBytes(sec) { return JSON.stringify(sec).length; }

// -> { ok, sec, bad }: ok false = not a usable record at all (junk / too big / bad shape); bad = entries dropped
export function validateSector(raw, s) {
  if (raw === null || raw === undefined) return { ok: false, sec: null, bad: 0, missing: true };
  let text;
  try { text = typeof raw === "string" ? raw : JSON.stringify(raw); } catch (e) { return { ok: false, sec: null, bad: 0 }; }
  if (typeof text !== "string" || text.length > KV_LIMIT) return { ok: false, sec: null, bad: 0 };
  let o = raw;
  if (typeof raw === "string") { try { o = JSON.parse(raw); } catch (e) { return { ok: false, sec: null, bad: 0 }; } }
  if (!o || typeof o !== "object" || Array.isArray(o) || o.v !== 1 || !Array.isArray(o.p) || (o.d !== undefined && !Array.isArray(o.d))) {
    return { ok: false, sec: null, bad: 0 };
  }
  const sec = emptySector();
  let bad = 0;
  const seen = new Map();
  const take = (r) => { const cur = seen.get(r[0]); if (!cur || beats(r, cur)) seen.set(r[0], r); };
  for (const r of o.p) { if (pieceOk(r, s)) take(r.slice()); else bad++; }
  for (const r of o.d || []) { if (recKind(r) === -1) take(r.slice()); else bad++; }
  for (const r of seen.values()) (r[1] === -1 ? sec.d : sec.p).push(r);
  sec.p.sort(byId); sec.d.sort(byId);
  return { ok: true, sec, bad };
}

// union by id; the higher u wins; a tombstone beats a piece with lower or equal u. Commutative, idempotent,
// associative (a max over a total order). No trimming here (trimSector does that before a save).
export function mergeSector(a, b) {
  const win = new Map();
  const put = (r) => { const cur = win.get(r[0]); if (!cur || beats(r, cur)) win.set(r[0], r); };
  for (const x of [a, b]) {
    if (!x) continue;
    for (const r of x.p || []) put(r);
    for (const r of x.d || []) put(r);
  }
  const out = emptySector();
  for (const r of win.values()) (r[1] === -1 ? out.d : out.p).push(r.slice());
  out.p.sort(byId); out.d.sort(byId);
  return out;
}

// the record as it is stored: <= 60 pieces (stable cap order), <= 40 tombstones (the oldest dropped), <= 3,900 bytes
export function trimSector(sec) {
  const out = { v: 1, p: sec.p.slice().sort(capOrder).slice(0, SECTOR_PIECES).sort(byId), d: sec.d.slice() };
  // newest tombstones kept (highest u, then id) - dropped by COUNT only, never by age
  out.d.sort((a, b) => (b[6] - a[6]) || (a[0] < b[0] ? -1 : 1));
  if (out.d.length > SECTOR_TOMBS) out.d.length = SECTOR_TOMBS;
  while (out.d.length && sectorBytes(out) > SECTOR_BYTES) out.d.pop();
  while (out.p.length && sectorBytes(out) > SECTOR_BYTES) { out.p.sort(capOrder); out.p.pop(); out.p.sort(byId); }
  out.d.sort(byId);
  return out;
}

// the visible set: per-type caps, 60 per sector and 400 in total, in the stable order (every client keeps the same)
export function capPieces(list) {
  const sorted = list.slice().sort(capOrder);
  const perType = new Array(TYPE_COUNT).fill(0), perSec = new Array(SECTORS).fill(0);
  const kept = [];
  for (const r of sorted) {
    if (kept.length >= MAX_PIECES) break;
    const s = sectorOf(r[2], r[4]);
    if (perType[r[1]] >= TYPES[r[1]].cap || perSec[s] >= SECTOR_PIECES) continue;
    perType[r[1]]++; perSec[s]++;
    kept.push(r);
  }
  return kept;
}

const ID_CH = "abcdefghijklmnopqrstuvwxyz0123456789";
export function newId(rand) {
  const rnd = rand || (() => {
    try { const b = new Uint32Array(1); globalThis.crypto.getRandomValues(b); return b[0] / 4294967296; } catch (e) { return Math.random(); }
  });
  for (;;) {
    let s = "";
    for (let i = 0; i < 5; i++) s += ID_CH[Math.floor(rnd() * 36) % 36];
    if (!SEED_ID_RE.test(s)) return s;
  }
}

// ---------------------------------------------------------------------------------------------------------------
export function createArenaMap(o = {}) {
  const store = o.store || null;                       // () -> Promise<{ kvGet, kvPut } | null>
  const ns = o.ns || "arena-v1";
  const epoch = o.epoch || Date.UTC(2026, 11, 1);
  const now = o.now || (() => Date.now());
  const sleep = o.sleep || ((ms) => new Promise((r) => setTimeout(r, ms)));
  const log = o.log || (() => {});
  const cacheKey = o.cacheKey || "platypus.arena.map.v1";
  let storage = o.storage;
  if (storage === undefined) { try { storage = globalThis.localStorage || null; } catch (e) { storage = null; } }
  const sub = (s) => ns + ":s" + s;

  const sec = [];                  // the merged local copy of every sector (seeds until something better arrives)
  const src = [];                  // "seed" | "cache" | "kv"
  const maxU = new Array(SECTORS).fill(0);
  const pending = [];              // own edits not yet confirmed in kv: Map id -> rec, per sector
  const heal = [];                 // records the vandalism guard wants back in kv: Map id -> rec, per sector
  const dirty = new Set();
  const lastHeal = new Array(SECTORS).fill(-1e12);
  for (let s = 0; s < SECTORS; s++) { sec.push(seedSector(s)); src.push("seed"); pending.push(new Map()); heal.push(new Map()); }
  let visible = new Map();         // id -> rec (after the caps)
  let visList = [];
  const listeners = [];
  let kv = null;
  let online = null;               // null = not tried, true = kv answered, false = kv failed
  let lastEdit = -1e12, lastSave = -1e12, saving = false, saveFailT = -1e12;
  let resyncAt = 0, lastResync = -1e12, cacheDirty = false, lastCache = -1e12;
  let loads = 0;

  function noteU(s, r) { if (r[6] > maxU[s]) maxU[s] = r[6]; }
  function noteAll(s) { for (const r of sec[s].p) noteU(s, r); for (const r of sec[s].d) noteU(s, r); }
  for (let s = 0; s < SECTORS; s++) noteAll(s);

  // where a record lives: a piece by its position; a tombstone in the sector that holds the piece it deletes
  function findSector(id) {
    for (let s = 0; s < SECTORS; s++) {
      for (const r of sec[s].p) if (r[0] === id) return s;
      for (const r of sec[s].d) if (r[0] === id) return s;
    }
    return -1;
  }
  function findRec(id) {
    for (let s = 0; s < SECTORS; s++) {
      for (const r of sec[s].p) if (r[0] === id) return r;
      for (const r of sec[s].d) if (r[0] === id) return r;
    }
    return null;
  }
  const orphans = new Map();       // tombstones for pieces we have not seen yet (a racing add), id -> rec (<= 100)

  function recompute() {
    const all = [];
    for (let s = 0; s < SECTORS; s++) for (const r of sec[s].p) all.push(r);
    const kept = capPieces(all);
    const next = new Map();
    for (const r of kept) next.set(r[0], r);
    const added = [], removed = [];
    for (const [id, r] of visible) { const n = next.get(id); if (!n || recStr(n) !== recStr(r)) removed.push(id); }
    for (const [id, r] of next) { const p = visible.get(id); if (!p || recStr(p) !== recStr(r)) added.push(r); }
    visible = next; visList = kept;
    if (added.length || removed.length) {
      cacheDirty = true;
      for (const fn of listeners) { try { fn(added, removed); } catch (e) { log("onChange", e); } }
    }
    return { added, removed };
  }

  function writeCache() {
    cacheDirty = false; lastCache = now();
    if (!storage) return;
    try { storage.setItem(cacheKey, JSON.stringify({ v: 1, ns, s: sec.map((x) => trimSector(x)) })); } catch (e) { /* full / blocked */ }
  }
  function readCache() {
    if (!storage) return null;
    try {
      const o2 = JSON.parse(storage.getItem(cacheKey) || "null");
      if (!o2 || o2.v !== 1 || o2.ns !== ns || !Array.isArray(o2.s) || o2.s.length !== SECTORS) return null;
      return o2.s.map((x, s) => { const v = validateSector(x, s); return v.ok ? v.sec : null; });
    } catch (e) { return null; }
  }

  function loadCache() {
    const c = readCache();
    if (!c) return false;
    for (let s = 0; s < SECTORS; s++) {
      if (!c[s]) continue;
      sec[s] = mergeSector(c[s], ownPart(s)); src[s] = "cache"; noteAll(s);
    }
    recompute();
    return true;
  }
  // this client's unconfirmed edits for a sector as a sector (merged on top of whatever arrives)
  function ownPart(s) {
    const x = emptySector();
    for (const r of pending[s].values()) (r[1] === -1 ? x.d : x.p).push(r);
    for (const r of heal[s].values()) (r[1] === -1 ? x.d : x.p).push(r);
    return x;
  }

  async function getKv() {
    if (kv) return kv;
    if (!store) return null;
    try { kv = await store(); } catch (e) { kv = null; }
    return kv && typeof kv.kvGet === "function" && typeof kv.kvPut === "function" ? kv : (kv = null);
  }
  async function kvGet(s) {
    const k = await getKv();
    if (!k) return { ok: false };
    try { const r = await k.kvGet(sub(s)); return r && r.ok ? r : { ok: false }; } catch (e) { return { ok: false }; }
  }
  async function kvPut(s, value) {
    const k = await getKv();
    if (!k) return { ok: false };
    try { const r = await k.kvPut(sub(s), value); return r && r.ok ? r : { ok: false, reason: r && r.reason }; } catch (e) { return { ok: false }; }
  }

  // the vandalism guard (A11.3): pieces the cache has that the fresh record lost WITHOUT a tombstone
  function lostPieces(cached, fresh) {
    if (!cached) return [];
    const have = new Map();
    for (const r of fresh.p) have.set(r[0], r);
    for (const r of fresh.d) have.set(r[0], r);
    const full = fresh.p.length >= SECTOR_PIECES;
    const lastKept = full ? fresh.p.slice().sort(capOrder)[SECTOR_PIECES - 1] : null;
    const tombFull = fresh.d.length >= SECTOR_TOMBS;
    let minTomb = Infinity;
    for (const r of fresh.d) if (r[6] < minTomb) minTomb = r[6];
    const lost = [];
    for (const r of cached.p) {
      const f = have.get(r[0]);
      if (f && f[6] >= r[6]) continue;                       // still there, or a newer edit (incl. a tombstone)
      if (full && capOrder(r, lastKept) > 0) continue;        // dropped by the stable cap order
      if (tombFull && r[6] < minTomb) continue;               // its tombstone may have been trimmed by count
      lost.push(r);
    }
    return lost;
  }

  // -> { ok, offline, healed: [s] }
  async function load() {
    loads++;
    const cached = readCache();
    const k = await getKv();
    if (!k) { online = false; recompute(); return { ok: false, offline: true, healed: [] }; }
    const res = await Promise.all(Array.from({ length: SECTORS }, (_, s) => kvGet(s)));
    if (res.every((r) => !r.ok)) { online = false; recompute(); return { ok: false, offline: true, healed: [] }; }
    online = true;
    const healed = [];
    for (let s = 0; s < SECTORS; s++) {
      const r = res[s];
      if (!r.ok) continue;                                    // that one GET failed: keep what we have
      const v = validateSector(r.data, s);
      const cachedS = cached && cached[s];
      const junk = !v.ok && !v.missing;
      let base = v.missing ? seedSector(s) : junk ? (cachedS || seedSector(s)) : v.sec;
      const lost = lostPieces(cachedS, base);
      if (lost.length) base = mergeSector(base, { v: 1, p: lost, d: [] });
      if ((junk || v.bad > 0 || lost.length) && now() - lastHeal[s] >= HEAL_GAP) {
        lastHeal[s] = now();
        for (const p of lost) heal[s].set(p[0], p);
        dirty.add(s);
        healed.push(s);
        log("arena-map: sector " + s + " looked vandalised (" + lost.length + " lost, " + v.bad + " bad" + (junk ? ", junk" : "") + "): healing");
      }
      sec[s] = mergeSector(base, ownPart(s));
      src[s] = v.ok ? "kv" : v.missing ? "seed" : "cache";
      noteAll(s);
    }
    resolveOrphans();
    recompute();
    writeCache();
    if (healed.length) lastEdit = now() - SAVE_QUIET;         // heal saves go out on the next update
    return { ok: true, offline: false, healed };
  }

  function resolveOrphans() {
    if (!orphans.size) return;
    for (const [id, t] of orphans) {
      const s = findSector(id);
      if (s < 0) continue;
      orphans.delete(id);
      sec[s] = mergeSector(sec[s], { v: 1, p: [], d: [t] }); noteU(s, t);
    }
  }

  // ---- edits ----
  function stampFor(s, atLeast) {
    const wall = Math.floor((now() - epoch) / 1000);
    return Math.min(U_MAX, Math.max(wall, maxU[s] + 1, atLeast || 0, 1));
  }
  // why a new piece cannot go here (counts are of the merged map), "" = fine
  function check(type, xm, ym, zm) {
    if (!TYPES[type]) return "out";
    const z = zoneRule(type, xm, zm);
    if (z) return z;
    const s = sectorOf(xm, zm);
    if (sec[s].p.length >= SECTOR_PIECES) return "sectorFull";
    let n = 0;
    for (const r of visList) if (r[1] === type) n++;
    if (n >= TYPES[type].cap) return "cap";
    if (visList.length >= MAX_PIECES) return "full";
    if (ym < 0 || ym * 10 > Y_MAX + 0.01) return "high";
    return "";
  }
  function make(type, xm, ym, zm, r, id) {
    const x = Math.round(xm * 10), y = Math.max(0, Math.min(Y_MAX, Math.round(ym * 10))), z = Math.round(zm * 10);
    const s = sectorOf(x, z);
    let pid = id || newId(o.rand);
    while (!id && findRec(pid)) pid = newId(o.rand);
    const prev = id ? findRec(id) : null;
    return [pid, type, x, y, z, ((r | 0) % 8 + 8) % 8, stampFor(s, prev ? prev[6] + 1 : 0)];
  }
  function tomb(id) {
    const s = findSector(id);
    const prev = findRec(id);
    return [id, -1, 0, 0, 0, 0, stampFor(s < 0 ? 0 : s, prev ? prev[6] + 1 : 0)];
  }
  // merge one record (a network edit, or this client's own). -> true when the map changed
  function apply(rec, own) {
    const k = recKind(rec);
    if (!k) return false;
    let s;
    if (k === 1) {
      if (!pieceOk(rec)) return false;
      s = sectorOf(rec[2], rec[4]);
      const other = findSector(rec[0]);
      if (other >= 0 && other !== s) {
        // the same id in another sector: only a newer record may move it (drop the old copy there)
        const old = findRec(rec[0]);
        if (old && !beats(rec, old)) return false;
        sec[other] = { v: 1, p: sec[other].p.filter((r) => r[0] !== rec[0]), d: sec[other].d.filter((r) => r[0] !== rec[0]) };
      }
    } else {
      s = findSector(rec[0]);
      if (s < 0) {
        const o2 = orphans.get(rec[0]);
        if (!o2 || beats(rec, o2)) orphans.set(rec[0], rec.slice());
        if (orphans.size > 100) orphans.delete(orphans.keys().next().value);
        return false;
      }
    }
    const before = findRec(rec[0]);
    if (before && !beats(rec, before) && recStr(before) !== recStr(rec)) return false;
    if (before && recStr(before) === recStr(rec)) { if (own) markOwn(s, rec); return false; }
    sec[s] = mergeSector(sec[s], { v: 1, p: k === 1 ? [rec] : [], d: k === -1 ? [rec] : [] });
    noteU(s, rec);
    if (k === 1 && orphans.has(rec[0])) { const t = orphans.get(rec[0]); orphans.delete(rec[0]); if (beats(t, rec)) sec[s] = mergeSector(sec[s], { v: 1, p: [], d: [t] }); }
    if (own) markOwn(s, rec);
    recompute();
    return true;
  }
  function markOwn(s, rec) {
    pending[s].set(rec[0], rec.slice());
    dirty.add(s);
    lastEdit = now();
  }

  // ---- saving (A11.3): get -> merge -> trim -> put -> wait -> get -> my edits survived? else again (<= 3 tries)
  function survived(back, want) {
    const m = new Map();
    for (const r of back.p) m.set(r[0], r);
    for (const r of back.d) m.set(r[0], r);
    for (const r of want.values()) {
      const b = m.get(r[0]);
      if (!b || b[6] < r[6]) return false;
    }
    return true;
  }
  async function saveSector(s) {
    const want = new Map([...pending[s], ...heal[s]]);
    for (let attempt = 0; attempt < SAVE_TRIES; attempt++) {
      const g = await kvGet(s);
      if (!g.ok) { online = false; return false; }
      online = true;
      const v = validateSector(g.data, s);
      const remote = v.ok ? v.sec : seedSector(s);
      const merged = trimSector(mergeSector(mergeSector(remote, sec[s]), ownPart(s)));
      if (sectorBytes(merged) > SECTOR_BYTES) return false;
      // an own piece the stable cap order dropped (a full sector after a race) can never survive: stop wanting it
      const inRec = new Set();
      for (const r of merged.p) inRec.add(r[0]);
      for (const r of merged.d) inRec.add(r[0]);
      for (const [id, r] of want) if (r[1] !== -1 && !inRec.has(id)) { want.delete(id); pending[s].delete(id); heal[s].delete(id); }
      const p = await kvPut(s, merged);
      absorb(s, merged);
      if (!p.ok) { if (p.reason === "big") return false; continue; }
      await sleep(VERIFY_WAIT);
      const b = await kvGet(s);
      if (!b.ok) { online = false; return false; }
      const bv = validateSector(b.data, s);
      if (bv.ok) absorb(s, bv.sec);
      if (bv.ok && survived(bv.sec, want)) {
        for (const [id, r] of want) {
          const cur = pending[s].get(id); if (cur && cur[6] === r[6]) pending[s].delete(id);
          const h = heal[s].get(id); if (h && h[6] === r[6]) heal[s].delete(id);
        }
        if (!pending[s].size && !heal[s].size) dirty.delete(s);
        return true;
      }
      log("arena-map: sector " + s + " lost a race (try " + (attempt + 1) + "), merging again");
    }
    return false;
  }
  function absorb(s, incoming) {
    sec[s] = mergeSector(sec[s], incoming);
    noteAll(s);
    recompute();
  }
  async function saveAll() {
    if (saving) return false;
    saving = true;
    lastSave = now();
    let ok = true;
    try {
      for (const s of [...dirty]) { if (!(await saveSector(s))) ok = false; }
    } catch (e) { ok = false; log("arena-map save", e); }
    saving = false;
    if (!ok) saveFailT = now();
    if (cacheDirty) writeCache();
    return ok;
  }

  // ---- catch-up / resync ----
  // re-read every sector; -> the records that are newer than the local copy (the boss re-publishes them, A11.3)
  async function refresh() {
    const before = new Map();
    for (let s = 0; s < SECTORS; s++) { for (const r of sec[s].p) before.set(r[0], r); for (const r of sec[s].d) before.set(r[0], r); }
    const r = await load();
    if (!r.ok) return [];
    const newer = [];
    for (let s = 0; s < SECTORS; s++) {
      for (const x of [...sec[s].p, ...sec[s].d]) {
        const b = before.get(x[0]);
        if (!b ? x[6] > 0 : beats(x, b)) newer.push(x);
      }
    }
    return newer;
  }
  function requestResync() {
    const t = now();
    if (resyncAt || t - lastResync < RESYNC_GAP) return false;
    resyncAt = t + RESYNC_DELAY;
    return true;
  }

  function update() {
    const t = now();
    if (resyncAt && t >= resyncAt && !saving) { resyncAt = 0; lastResync = t; load(); }
    else if (online === false && !saving && t - lastResync >= OFFLINE_RETRY) { lastResync = t; load(); }
    if (dirty.size && !saving && t - lastEdit >= SAVE_QUIET && t - lastSave >= SAVE_GAP && t - saveFailT >= SAVE_GAP) saveAll();
    if (cacheDirty && t - lastCache >= CACHE_GAP) writeCache();
  }
  async function flush() {
    while (saving) await sleep(50);
    if (dirty.size) await saveAll();
    if (cacheDirty) writeCache();
    return !dirty.size;
  }

  recompute();
  return {
    ns, loadCache, load, refresh, requestResync, update, flush, check, make, tomb, apply,
    list: () => visList,
    get: (id) => visible.get(id) || null,
    find: findRec,
    sectorOf,
    sector: (s) => sec[s],
    pendingCount: () => pending.reduce((n, m) => n + m.size, 0),
    onChange(fn) { listeners.push(fn); return () => { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); }; },
    get count() { return visList.length; },
    get online() { return online; },
    set online(v) { online = v; },
    get dirty() { return dirty.size; },
    get saving() { return saving; },
    get loads() { return loads; },
    stats() { return { count: visList.length, sectors: sec.map((x, s) => ({ n: x.p.length, d: x.d.length, src: src[s], bytes: sectorBytes(trimSector(x)) })), dirty: dirty.size, saving, online }; },
    toRecords: () => sec.map((x) => trimSector(x)),
  };
}
