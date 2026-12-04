// arena-config.js - the arena's network constants (ARENA.md A8.1). Pure: no DOM, no three.js.
// ARENA_ON is the kill switch (the lead only): false hides the arena button and shows "The Arena is resting" to anyone
// who tries to connect. Pushing this file to GitHub Pages turns the arena off for everyone.
export const ARENA_ON = true;
export const ARENA_RELAY = "wss://relay.platyfy.com";
export const ROOM_PREFIX = "platypus-arena-";         // rooms platypus-arena-1, -2
export const SOFT_CAP = 6, MAX_ROOMS = 2;             // A0: SOFT_CAP may go to 8 only after the measurement gate
export const FRAME_BUDGET = 150;                      // relayed frames/s for ONE room, moves + state together (A8.3)
export const MAP_NS = "arena-v1";                     // A11.3 kv keys
export const ARENA_EPOCH = Date.UTC(2026, 11, 1);     // nobody's arena seconds can exceed (now - epoch) / 1000

// Test overrides (A8.1 / A14): relay and practice only on localhost; a room / map namespace anywhere, but only when it
// is a throwaway probe name, so the live two-browser test never touches the real rooms or the real map.
export const TEST_ROOM_RE = /^probe-[a-z0-9]{4,12}$/;
export const TEST_MAP_RE = /^arenat-[a-z0-9]{4,12}$/;
const LOCAL_RE = /^(localhost|127\.0\.0\.1)$/;
export function isLocalHost(hostname) { return LOCAL_RE.test(String(hostname || "")); }

// arenaOverrides(search, hostname) -> { room?, mapNs?, relay?, practice? } - the accepted subset of the page's query
// (?arenaRoom=probe-ab12cd&arenaMap=arenat-ab12cd&relay=ws://127.0.0.1:8799&practice=1) or of startArena(o).
export function arenaOverrides(src, hostname) {
  const get = (k) => {
    if (!src) return null;
    if (typeof src.get === "function") return src.get(k);
    return src[k] === undefined || src[k] === null ? null : String(src[k]);
  };
  const out = {};
  const local = isLocalHost(hostname);
  const room = get("arenaRoom") || get("room");
  if (room && TEST_ROOM_RE.test(room)) out.room = room;
  const ns = get("arenaMap") || get("mapNs");
  if (ns && TEST_MAP_RE.test(ns)) out.mapNs = ns;
  const relay = get("relay");
  if (local && relay && /^wss?:\/\/[^\s]{3,200}$/.test(relay)) out.relay = relay;
  const pr = get("practice");
  if (local && (pr === "1" || pr === "true")) out.practice = true;
  return out;
}
