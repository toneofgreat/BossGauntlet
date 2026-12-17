// src/platform/services/avatar-cloud.js — your CHARACTER follows your account
// (2026-12-17, spec 05 §5.14, ARCHITECTURE §8 item 5a).
//
// Make a character while signed in and it is saved to your account; sign out, then type
// the same username and password on any device or browser and you get exactly that
// character back — body colours, face, hair, clothes, accessories, what is equipped and
// every Catalog item and hairstyle you own.
//
// WHERE IT LIVES. The production relay cannot be redeployed, so there is no avatar route.
// What it does have is the published-games API, and a game published as "private" is
// visible to its author and NOBODY else: never in any Games list, and a 404 to everyone
// else's GET (spec 14 §5.8.1). So each account keeps ONE private record named
// `oofav:<account id>`, written and read with that account's own session token, whose
// "code" is the character as JSON. It needs no new endpoint and no password ever leaves
// account.js. services/games.js filters these records out of every list the player sees.
//
// THE RULES.
//   * Guests: nothing happens at all. No request, no record, no change to today.
//   * Signing in: the cloud character REPLACES the local one. With no cloud character
//     yet, the local one is uploaded and becomes it.
//   * One exception, so nothing is lost: if THIS device changed the character while
//     signed in to this account and the upload had not landed yet (closed the tab, went
//     offline), the local edit is the newer one and it is uploaded instead.
//   * Every change while signed in is uploaded, debounced; the last one is also sent
//     with keepalive when the page is hidden.
//
// This file never imports another platform module: everything arrives through deps.

export const AVATAR_RECORD_PREFIX = "oofav:";
const MARK_KEY = "oofcubes.v1.avatarcloud"; // { acct, id, dirty } — which record, and unsent edits
const RECORD_MAX = 8000;                    // bytes of JSON; a full wardrobe is ~2-3 KB
const DEBOUNCE_MS = 1500;
const RETRY_MS = 30000;

export function recordName(accountId) {
  return AVATAR_RECORD_PREFIX + String(accountId);
}

// The persisted avatar -> the compact record body. `sources` only keeps the entries
// that say something (a Place grant), which halves a big wardrobe.
export function packAvatar(st) {
  if (!st || typeof st !== "object") return null;
  const sources = {};
  for (const [id, src] of Object.entries(st.sources || {})) if (src && src !== "default") sources[id] = src;
  const body = {
    bodyColors: st.bodyColors || {},
    equipped: st.equipped || {},
    owned: Array.isArray(st.owned) ? st.owned : [],
    hairOwned: Array.isArray(st.hairOwned) ? st.hairOwned : [],
    sources,
  };
  if (JSON.stringify(body).length > RECORD_MAX - 100) body.sources = {};
  return body;
}

// A record body -> something avatar.replaceState accepts (it sanitizes again anyway).
export function unpackAvatar(rec) {
  const a = rec && typeof rec === "object" ? rec.avatar : null;
  if (!a || typeof a !== "object" || !Array.isArray(a.owned)) return null;
  const sources = {};
  for (const id of a.owned) sources[id] = (a.sources && typeof a.sources[id] === "string" && a.sources[id]) || "default";
  return { bodyColors: a.bodyColors, equipped: a.equipped, owned: a.owned, hairOwned: a.hairOwned, sources };
}

// Cloud state + anything this device owns that the cloud lacks -> { state, added }.
export function mergeOwned(cloud, local) {
  const owned = [...cloud.owned];
  const sources = { ...(cloud.sources || {}) };
  let added = 0;
  for (const id of Array.isArray(local && local.owned) ? local.owned : []) {
    if (owned.includes(id)) continue;
    owned.push(id);
    sources[id] = (local.sources && typeof local.sources[id] === "string" && local.sources[id]) || "default";
    added++;
  }
  const hairOwned = Array.isArray(cloud.hairOwned) ? [...cloud.hairOwned] : [];
  for (const h of Array.isArray(local && local.hairOwned) ? local.hairOwned : []) {
    if (!hairOwned.includes(h)) { hairOwned.push(h); added++; }
  }
  return { state: { ...cloud, owned, hairOwned, sources }, added };
}

// What counts as "the same character", for skipping no-op uploads.
function fingerprint(st) {
  const p = packAvatar(st);
  return p ? JSON.stringify(p) : "";
}

// createAvatarCloud(deps) -> { start, stop, syncNow, flush, status }
//   account  — services/account.js (signedIn/id/token/base/call/onChange)
//   avatar   — { getState, onChange, replaceState }
//   storage  — localStorage (or a stand-in), for MARK_KEY only
//   fetchImpl, setTimer, clearTimer, now — injectable for tests
//   onRestored(state) — called after a cloud character replaced the local one
export function createAvatarCloud(deps = {}) {
  const d = {
    account: null,
    avatar: null,
    storage: typeof localStorage === "undefined" ? null : localStorage,
    fetchImpl: typeof fetch === "undefined" ? null : fetch.bind(globalThis),
    setTimer: (fn, ms) => setTimeout(fn, ms),
    clearTimer: (h) => clearTimeout(h),
    now: () => Date.now(),
    debounceMs: DEBOUNCE_MS,
    retryMs: RETRY_MS,
    onRestored: () => {},
    ...deps,
  };

  let syncedFor = null;   // account id whose cloud state the local avatar matches
  let ready = false;      // initial sync done for syncedFor: changes may now upload
  let recordId = null;
  let lastSent = null;    // fingerprint of what the cloud holds
  let timer = null;
  let syncing = null;
  let applying = false;   // our own replaceState must not count as a local edit
  let lastError = null;
  const offs = [];

  const acc = () => d.account;
  const signedInId = () => {
    try { return acc() && acc().signedIn() ? acc().id() : null; } catch { return null; }
  };

  function readMark() {
    try {
      const raw = d.storage ? d.storage.getItem(MARK_KEY) : null;
      const m = raw ? JSON.parse(raw) : null;
      return m && typeof m === "object" ? m : {};
    } catch { return {}; }
  }
  function writeMark(m) {
    try { if (d.storage) d.storage.setItem(MARK_KEY, JSON.stringify(m)); } catch { /* private mode */ }
  }

  function currentState() {
    try { return d.avatar.getState(); } catch { return null; }
  }

  // -> { id, data } | { id: null } ; throws when the server cannot be reached
  async function findRecord(accountId) {
    const a = acc();
    const name = recordName(accountId);
    const mark = readMark();
    const ids = [];
    if (mark.acct === accountId && typeof mark.id === "string" && mark.id) ids.push({ id: mark.id, updated: Infinity });
    if (!ids.length) {
      const q = `/api/games?limit=100&q=${encodeURIComponent(name)}&token=${encodeURIComponent(a.token())}`;
      const out = await a.call(q, undefined, "GET");
      const mine = (out && Array.isArray(out.games) ? out.games : [])
        .filter((g) => g && g.name === name && g.authorId === accountId && g.visibility === "private")
        .sort((x, y) => (Number(y.updated) || 0) - (Number(x.updated) || 0));
      for (const g of mine) ids.push({ id: String(g.id), updated: Number(g.updated) || 0 });
      // Two devices that both uploaded "the first" character at once leave two records;
      // the newest is the character, the others go.
      for (const extra of mine.slice(1)) {
        a.call(`/api/games/${encodeURIComponent(extra.id)}`, { token: a.token() }, "DELETE").catch(() => {});
      }
    }
    for (const { id } of ids.slice(0, 1)) {
      try {
        const out = await a.call(`/api/games/${encodeURIComponent(id)}?token=${encodeURIComponent(a.token())}`, undefined, "GET");
        const g = out && out.game;
        if (!g || g.name !== name || g.authorId !== accountId) return { id: null };
        let data = null;
        try { data = JSON.parse(g.code); } catch { data = null; }
        return { id, data };
      } catch (err) {
        if (err && err.status === 404) {
          // The remembered record is gone: forget it and look it up by name instead.
          if (mark.acct === accountId && mark.id === id) { writeMark({ ...mark, id: null }); return findRecord(accountId); }
          return { id: null };
        }
        throw err;
      }
    }
    return { id: null };
  }

  async function upload(accountId) {
    const a = acc();
    const st = currentState();
    const body = packAvatar(st);
    if (!body) return false;
    const fp = JSON.stringify(body);
    const code = JSON.stringify({ v: 1, at: d.now(), avatar: body });
    if (code.length > RECORD_MAX) { lastError = "character too big to save"; return false; }
    const out = await a.call("/api/games", {
      token: a.token(), name: recordName(accountId), code, visibility: "private",
      ...(recordId ? { gameId: recordId } : {}),
    });
    if (signedInId() !== accountId) return false; // signed out (or switched) mid-flight
    if (out && out.id) recordId = String(out.id);
    lastSent = fp;
    // Dirty only clears if nothing changed while the upload was in flight.
    const still = fingerprint(currentState()) === fp;
    writeMark({ acct: accountId, id: recordId, dirty: !still });
    if (!still) schedule(d.debounceMs);
    return true;
  }

  async function sync() {
    const accountId = signedInId();
    if (!accountId) return;
    if (syncing) return syncing;
    syncing = (async () => {
      try {
        const found = await findRecord(accountId);
        if (signedInId() !== accountId) return;
        recordId = found.id || null;
        const mark = readMark();
        const unsentHere = mark.acct === accountId && mark.dirty === true;
        const cloud = found.id ? unpackAvatar(found.data) : null;
        if (cloud && !unsentHere) {
          const local = currentState() || {};
          const before = fingerprint(local);
          // The cloud's LOOK wins, but nothing this device OWNS is ever lost: items or hairs
          // won here (e.g. as a guest) are added to the account's collection and uploaded.
          const merged = mergeOwned(cloud, local);
          applying = true;
          try { d.avatar.replaceState(merged.state); } finally { applying = false; }
          lastSent = merged.added ? null : fingerprint(currentState());
          if (merged.added) schedule(0, false);
          writeMark({ acct: accountId, id: recordId, dirty: false });
          try { d.onRestored(currentState(), before !== lastSent); } catch { /* a toast is a nicety */ }
        } else {
          // No character in the cloud yet (or a newer unsent one here): upload local.
          lastSent = null;
          await upload(accountId);
        }
        syncedFor = accountId;
        ready = true;
        lastError = null;
      } catch (err) {
        lastError = (err && err.message) || String(err);
        if (err && err.status === 401) return; // the session is gone; account.js will notice
        schedule(d.retryMs, true);
      }
    })().finally(() => { syncing = null; });
    return syncing;
  }

  function schedule(ms, resync) {
    if (timer) d.clearTimer(timer);
    timer = d.setTimer(() => {
      timer = null;
      // returned so a caller (a test's fake timer) can await the work it started
      if (resync || !ready) return sync();
      return pushNow();
    }, ms);
  }

  async function pushNow() {
    const accountId = signedInId();
    if (!accountId || !ready || syncedFor !== accountId) return;
    if (fingerprint(currentState()) === lastSent) {
      writeMark({ acct: accountId, id: recordId, dirty: false });
      return;
    }
    try {
      await upload(accountId);
    } catch (err) {
      lastError = (err && err.message) || String(err);
      if (!(err && err.status === 401)) schedule(d.retryMs);
    }
  }

  function onAvatarChange() {
    if (applying) return;
    const accountId = signedInId();
    if (!accountId) return; // a guest's character stays exactly where it always was
    // Before the sign-in sync has landed, the cloud character is about to replace this
    // one anyway (the rule above), so only edits made AFTER it count as local edits.
    if (!ready || syncedFor !== accountId) return;
    if (fingerprint(currentState()) === lastSent) return;
    // Remember there is an unsent edit BEFORE the debounce, so a closed tab cannot lose it.
    writeMark({ acct: accountId, id: recordId, dirty: true });
    schedule(d.debounceMs);
  }

  function onAccountChange() {
    const accountId = signedInId();
    if (!accountId) {
      if (timer) { d.clearTimer(timer); timer = null; }
      syncedFor = null; ready = false; recordId = null; lastSent = null;
      return;
    }
    if (accountId !== syncedFor) {
      ready = false; recordId = null; lastSent = null;
      sync();
    }
  }

  // pagehide: an edit still inside its debounce goes out with keepalive. text/plain keeps
  // it a "simple" request (no preflight) so it survives the page going away; the relay
  // and the Worker both parse the body as JSON whatever its type.
  function flush() {
    const accountId = signedInId();
    if (!accountId || !ready || !recordId || !timer || !d.fetchImpl) return false;
    const body = packAvatar(currentState());
    const fp = body ? JSON.stringify(body) : "";
    if (!body || fp === lastSent) return false;
    const root = acc().base();
    if (!root) return false;
    const code = JSON.stringify({ v: 1, at: d.now(), avatar: body });
    if (code.length > RECORD_MAX) return false;
    try {
      d.fetchImpl(root + "/api/games", {
        method: "POST", keepalive: true, headers: { "content-type": "text/plain" },
        body: JSON.stringify({ token: acc().token(), name: recordName(accountId), code, visibility: "private", gameId: recordId }),
      }).catch(() => {});
      // Still marked dirty: if it did not land, the next sign-in on this device uploads it.
      return true;
    } catch { return false; }
  }

  return {
    start() {
      if (offs.length) return;
      if (acc() && typeof acc().onChange === "function") offs.push(acc().onChange(onAccountChange));
      if (d.avatar && typeof d.avatar.onChange === "function") offs.push(d.avatar.onChange(onAvatarChange));
      onAccountChange();
    },
    stop() {
      for (const off of offs.splice(0)) { try { off(); } catch { /* gone */ } }
      if (timer) { d.clearTimer(timer); timer = null; }
    },
    syncNow: () => sync(),
    pushNow: () => pushNow(),
    flush,
    whenIdle: async () => { while (syncing) await syncing; },
    status: () => ({ account: syncedFor, ready, recordId, pending: !!timer, lastError, dirty: !!readMark().dirty }),
  };
}
