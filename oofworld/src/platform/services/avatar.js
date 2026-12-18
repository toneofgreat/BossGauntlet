// src/platform/services/avatar.js — the avatar service facade (spec 05 §4, §5.6-§5.9):
// loads/validates the §3.1 avatar state, owns the player's OofRig, and is the single
// door to the Catalog (buy/equip/grant). Every dependency arrives through init(deps) —
// this module imports nothing from src/platform/ so it stays unit-testable, and never
// touches localStorage itself (spec 07 owns the key space; rule 07:V9).

import { buildRig } from "./avatar/rig.js";
import { DEFAULT_FACE_ID } from "./avatar/faces.js";
import { AVATAR_TUNING } from "./avatar/animator.js";
import { HAIR_STYLES, isHairId, hairPrice, getHairStyle } from "./avatar/hair.js";
import {
  BASE_SWATCHES, DEFAULT_BODY_COLORS, DEFAULT_OWNED, getItem, getItemsByType,
} from "./avatar/catalog-data.js";

// §3.1. Still 1 after hair (§5.12, 2026-11-12): hair is two OPTIONAL keys on
// `equipped`, so a v1 save without them loads as "no hair" and an older build reading a
// save with them simply ignores them. A bump would have made saves.js (spec 07 §5.1's
// newer-version guard) refuse every save this build writes on any older open tab.
const SCHEMA_VERSION = 1;
const DOMAIN = "avatar";                  // saves domain name (spec 07 §5.1)
const HEX_RE = /^#[0-9a-f]{6}$/i;
const LIMB_KEYS = Object.freeze(["head", "torso", "leftArm", "rightArm", "leftLeg", "rightLeg"]);
// §3.1's equipped slots. The slot name IS the item type (§3.2), which is what makes
// `equipped[item.type] = id` in equip() well-defined.
// shirt/pants joined 2026-09-05 — shirt existed as an item type since M11 but was
// missing HERE, so a saved shirt equip was silently dropped on every load.
// pet/back joined 2026-11-19 (§5.13: the Grass God and the Grass Wings). Like hair they
// are OPTIONAL keys on `equipped`, so the schema version stays 1: an older save loads
// with neither, and an older build ignores them.
const EQUIP_SLOTS = Object.freeze(["face", "hat", "gear", "aura", "trail", "shirt", "pants", "pet", "back"]);
const CLEARABLE_SLOTS = Object.freeze(["hat", "gear", "aura", "trail", "shirt", "pants", "pet", "back"]);
// §5.12: hair is free and never owned, so it is not a Catalog slot — these two keys live
// on `equipped` (which is what the room is sent) but only setHair/setHairColor write them.
function emptyEquipped() {
  return { face: DEFAULT_FACE_ID, hat: null, gear: null, aura: null, trail: null, shirt: null, pants: null, pet: null, back: null, hair: null, hairColor: null };
}
const BUY_REASON_PREFIX = "catalog:";     // spec 07 §5.5's source token for purchases
// §5.14: what the Insane Levitation aura plays while YOU wear it. Never sent to the room
// (it is not on `equipped`), because only the wearer ever hears it.
export const AURA_MUSIC_IDS = Object.freeze(["pop", "chill", "none"]);
export const AURA_MUSIC_DEFAULT = "pop";

// ---- module state (private) --------------------------------------------------------
let deps = {};
let state = null;          // the live saves-domain object, mutated in place
let playerRig = null;
let initialized = false;
let emitter = null;        // the current Place emitter (rebound per transition)
let unsubDied = null;
const changeSubs = new Set();

function requireInit() {
  if (!state) throw new Error("avatar service not initialized");
}

function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function deepFreeze(value) {
  if (value === null || typeof value !== "object" || Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const key of Object.keys(value)) deepFreeze(value[key]);
  return value;
}

// ---- §3.1 state: defaults, validation, persistence ---------------------------------

function defaultState() {
  const sources = {};
  for (const id of DEFAULT_OWNED) sources[id] = "default";
  return {
    schemaVersion: SCHEMA_VERSION,
    bodyColors: { ...DEFAULT_BODY_COLORS },
    equipped: emptyEquipped(),
    owned: [...DEFAULT_OWNED],
    sources,
    hairOwned: [],
  };
}

// A limb holds a hex string or a bodycolor item id (§3.1). An id the player does not
// own — or one the Catalog has never heard of — reverts to that limb's default hex.
// Any well-formed hex is kept: §3.1 only mandates the unowned-premium revert, and a
// save code written by a later version may legitimately carry colors setBodyColor
// itself would refuse (§5.6 restricts *writes* to BASE_SWATCHES, not loads).
function normalizeLimb(limb, value, ownedSet) {
  if (typeof value !== "string") return DEFAULT_BODY_COLORS[limb];
  if (HEX_RE.test(value)) return value.toLowerCase();
  const item = getItem(value);
  const swatch = item && item.type === "bodycolor" && item.appearance ? item.appearance.swatch : null;
  if (swatch && ownedSet.has(value)) return value;
  return DEFAULT_BODY_COLORS[limb];
}

function sanitize(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return defaultState();
  if (raw.schemaVersion !== SCHEMA_VERSION) return defaultState();
  // §3.1's "key missing" case reaches us as a bare envelope: the avatar domain's
  // interior is opaque to saves.js (spec 07 §3), so a never-written key comes back as
  // { schemaVersion: 1 } with no interior at all. `owned` is always persisted as an
  // array, so its absence means "nothing stored yet" -> the default state verbatim.
  if (!Array.isArray(raw.owned)) return defaultState();

  const owned = [];
  const ownedSet = new Set();
  for (const id of Array.isArray(raw.owned) ? raw.owned : []) {
    if (typeof id !== "string" || ownedSet.has(id) || !getItem(id)) continue;
    ownedSet.add(id);
    owned.push(id);
  }

  // sources is keyed by owned id; a lost entry falls back to "default", the one value
  // that never claims a Place granted the item.
  const rawSources = raw.sources && typeof raw.sources === "object" ? raw.sources : {};
  const sources = {};
  for (const id of owned) {
    sources[id] = typeof rawSources[id] === "string" && rawSources[id] ? rawSources[id] : "default";
  }

  const bodyColors = {};
  const rawColors = raw.bodyColors && typeof raw.bodyColors === "object" ? raw.bodyColors : {};
  for (const limb of LIMB_KEYS) bodyColors[limb] = normalizeLimb(limb, rawColors[limb], ownedSet);

  const equipped = emptyEquipped();
  const rawEquipped = raw.equipped && typeof raw.equipped === "object" ? raw.equipped : {};
  for (const slot of EQUIP_SLOTS) {
    const id = rawEquipped[slot];
    if (typeof id !== "string") continue;
    const item = getItem(id);
    if (!item || item.type !== slot) continue;   // §3.1: ids the Catalog lost are dropped
    equipped[slot] = id;
  }
  if (!equipped.face) equipped.face = DEFAULT_FACE_ID;
  if (isHairId(rawEquipped.hair)) equipped.hair = rawEquipped.hair;
  if (typeof rawEquipped.hairColor === "string" && HEX_RE.test(rawEquipped.hairColor)) {
    equipped.hairColor = rawEquipped.hairColor.toLowerCase();
  }

  // Hair is bought with Oofbux (2026-11-13). hairOwned is an optional key: a save from the
  // free-hair days has none, and the style it was wearing is kept as owned so nobody loses
  // the hair they already had on.
  const hairOwned = [];
  if (Array.isArray(raw.hairOwned)) {
    for (const id of raw.hairOwned) if (isHairId(id) && !hairOwned.includes(id)) hairOwned.push(id);
  } else if (equipped.hair) {
    hairOwned.push(equipped.hair);
  }
  if (equipped.hair && !hairOwned.includes(equipped.hair)) equipped.hair = null;

  const out = { schemaVersion: SCHEMA_VERSION, bodyColors, equipped, owned, sources, hairOwned };
  // §5.14 (2026-12-17): the Insane Levitation's music pick. Optional and additive like
  // hair, so the schema stays 1; anything unknown is simply not kept (= the default).
  if (AURA_MUSIC_IDS.includes(raw.auraMusic)) out.auraMusic = raw.auraMusic;
  else if (raw.auraMusic === "swamp") out.auraMusic = "chill";   // Swamp Rock was retired 2026-12-18
  return out;
}

// saves.js hands out the cached domain object and expects callers to mutate it in
// place, so the sanitized state replaces its contents rather than the reference.
function loadState() {
  const domainObj = deps.saves && typeof deps.saves.getDomain === "function"
    ? deps.saves.getDomain(DOMAIN)
    : null;
  const clean = sanitize(domainObj);
  if (domainObj && typeof domainObj === "object") {
    for (const key of Object.keys(domainObj)) delete domainObj[key];
    Object.assign(domainObj, clean);
    state = domainObj;
  } else {
    state = clean;   // no saves service wired (preview/unit use): in-memory only
  }
  save();            // §3.1: a missing or unparseable key is rewritten with the default
}

function save() {
  if (deps.saves && typeof deps.saves.markDirty === "function") deps.saves.markDirty(DOMAIN);
}

function notify() {
  if (playerRig) playerRig.setState(state);
  const snapshot = getState();
  for (const fn of changeSubs) {
    try {
      fn(snapshot);
    } catch (err) {
      console.error("[oof] avatar onChange subscriber error", err);
    }
  }
}

// Every mutation is validate -> mutate -> save -> onChange (§5.6). No debouncing of
// our own: saves.js already trails the write.
function commit() {
  save();
  notify();
}

// ---- lifecycle ---------------------------------------------------------------------

// bindEvents(emitterArg, slug) — the platform's per-Place rebind hook (spec 07 §5.9
// step 4). §5.6 step 3 subscribes "player:died" at init, but the emitter is rebuilt on
// every Place transition (spec 06 §5.2.4 step 6), so the subscription has to move with
// it or the oof face stops flashing after the first Place change.
export function bindEvents(emitterArg) {
  if (unsubDied) {
    unsubDied();
    unsubDied = null;
  }
  emitter = emitterArg || null;
  if (emitter && typeof emitter.on === "function") {
    unsubDied = emitter.on("player:died", () => {
      if (playerRig) playerRig.flashFace("face_oof", AVATAR_TUNING.OOF_FACE_SECONDS);
    });
  }
}

// init({ saves, economy, ui, events, scene, physics }) — §5.6. `physics` is the
// character controller read every sim step by update() (§2's per-step dependency);
// without it the rig simply stays in the idle pose.
export function init(depsArg) {
  if (initialized) throw new Error("avatar already initialized");
  initialized = true;
  deps = depsArg || {};
  if (!deps.physics) {
    // Loud on purpose: with no controller to read, update() can only ever report idle,
    // so the walk/jump/fall cycles never play. §5.6's dep list omits `physics` while
    // §5.2 requires per-step controller state — see the task's spec-gap note.
    console.warn("[oof] avatar.init: no physics dep — the rig will not leave the idle pose");
  }
  loadState();
  if (deps.scene) playerRig = buildRig(deps.scene, state);
  bindEvents(deps.events || null);
}

// ---- reads --------------------------------------------------------------------------

export function getState() {
  requireInit();
  return deepFreeze(structuredClone(state));
}

// getConfig() — §4's HUD adapter, read by spec 06's avatar button.
export function getConfig() {
  requireInit();
  return Object.freeze({ headColor: state.bodyColors.head, face: state.equipped.face });
}

export function owns(itemId) {
  return Boolean(state) && state.owned.includes(itemId);
}

export function getPlayerRig() {
  return playerRig;
}

export function onChange(cb) {
  if (typeof cb !== "function") return () => {};
  changeSubs.add(cb);
  return () => changeSubs.delete(cb);
}

// ---- rigs ---------------------------------------------------------------------------

// §5.6: with no argument, a randomized ghost/NPC look — free swatches, a free or
// common face, and GHOST_HAT_CHANCE of a common/uncommon hat. Builds its own state
// object, so the persisted avatar is never touched.
function randomGhostState() {
  const bodyColors = {};
  for (const limb of LIMB_KEYS) bodyColors[limb] = pick(BASE_SWATCHES);
  const faces = getItemsByType("face").filter((i) => i.price === 0 || i.rarity === "common");
  const hats = getItemsByType("hat").filter((i) => i.rarity === "common" || i.rarity === "uncommon");
  const face = faces.length ? pick(faces).id : DEFAULT_FACE_ID;
  const hat = hats.length && Math.random() < AVATAR_TUNING.GHOST_HAT_CHANCE ? pick(hats).id : null;
  const owned = hat ? [face, hat] : [face];
  // a ghost never wears a grant-only style: that hair is somebody's trophy
  const hairStyle = !hat && Math.random() < 0.5 ? pick(HAIR_STYLES.filter((h) => !h.grantOnly)) : null;
  const sources = {};
  for (const id of owned) sources[id] = "default";
  return {
    schemaVersion: SCHEMA_VERSION,
    bodyColors,
    equipped: { ...emptyEquipped(), face, hat, hair: hairStyle ? hairStyle.id : null },
    owned,
    sources,
  };
}

// replaceState(raw) — the whole character at once (2026-12-17, spec 05 §5.14): what the
// account cloud (avatar-cloud.js) restores on sign-in. It goes through the SAME sanitize
// as a load, so a record from another build or another device can only ever produce a
// valid state (unknown items dropped, an unowned premium colour reverted). It mutates
// the saves-domain object in place and then saves + notifies like every other write.
export function replaceState(raw) {
  requireInit();
  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : null;
  if (!src) return { ok: false, reason: "invalid" };
  // The Insane Levitation music pick (spec 05 §5.15) is a per-device preference the
  // cloud record does not carry: keep this device's choice unless the record names one.
  const keepMusic = state.auraMusic;
  const clean = sanitize({ ...src, schemaVersion: SCHEMA_VERSION });
  if (clean.auraMusic === undefined && AURA_MUSIC_IDS.includes(keepMusic)) clean.auraMusic = keepMusic;
  for (const key of Object.keys(state)) delete state[key];
  Object.assign(state, clean);
  commit();
  return { ok: true };
}

export function createRig(customState) {
  return buildRig(deps.scene || null, customState || randomGhostState());
}

// ---- per-sim-step update -------------------------------------------------------------

// §5.2's mode derivation, in the spec's own order: jump, fall, walk, idle.
function deriveAnimState() {
  const physics = deps.physics;
  if (!physics || typeof physics.getVelocity !== "function") return { mode: "idle", speed: 0 };
  const v = physics.getVelocity();
  const speed = Math.hypot(v[0], v[2]);
  const grounded = typeof physics.isGrounded === "function" ? physics.isGrounded() : true;
  if (!grounded) {
    return { mode: v[1] > AVATAR_TUNING.JUMP_VY_THRESHOLD ? "jump" : "fall", speed };
  }
  if (speed >= AVATAR_TUNING.WALK_MODE_MIN_SPEED) return { mode: "walk", speed };
  return { mode: "idle", speed: 0 };
}

export function update(dt) {
  if (!playerRig) return;
  playerRig.setAnimState(deriveAnimState());
  playerRig.update(dt);
}

// ---- mutations (§5.6) ----------------------------------------------------------------

export function setBodyColor(limb, value) {
  requireInit();
  if (!LIMB_KEYS.includes(limb) || typeof value !== "string") return { ok: false, reason: "invalid" };
  if (BASE_SWATCHES.includes(value)) {
    state.bodyColors[limb] = value;
    commit();
    return { ok: true };
  }
  const item = getItem(value);
  const swatch = item && item.type === "bodycolor" && item.appearance ? item.appearance.swatch : null;
  if (!swatch) return { ok: false, reason: "invalid" };
  if (!owns(value)) return { ok: false, reason: "unowned" };
  state.bodyColors[limb] = value;
  commit();
  return { ok: true };
}

export function equip(itemId) {
  requireInit();
  const item = getItem(itemId);
  if (!item || !owns(itemId)) return { ok: false, reason: "unowned" };
  if (item.type === "bodycolor") {
    const preset = item.appearance ? item.appearance.preset : null;
    if (!preset) return { ok: false, reason: "use_setBodyColor" };
    for (const limb of LIMB_KEYS) {
      if (typeof preset[limb] === "string") state.bodyColors[limb] = preset[limb];
    }
    commit();
    return { ok: true };
  }
  state.equipped[item.type] = itemId;
  commit();
  return { ok: true };
}

export function unequip(type) {
  requireInit();
  if (type === "face") {
    state.equipped.face = DEFAULT_FACE_ID;   // §5.6: the face slot is never null
    commit();
    return { ok: true };
  }
  if (type === "hair") return setHair(null);
  if (!CLEARABLE_SLOTS.includes(type)) return { ok: false };
  state.equipped[type] = null;
  commit();
  return { ok: true };
}

export function buy(itemId) {
  requireInit();
  const item = getItem(itemId);
  if (!item || item.grantOnly || item.price === null) return { ok: false, reason: "invalid" };
  if (owns(itemId)) return { ok: false, reason: "owned" };
  // spec 05 §3.2 allows price 0 while spec 07 §5.5's economy.spend throws on any
  // amount below 1, so a free row is handed over instead of logged as a 0 Oofbux sale.
  if (item.price > 0) {
    const paid = Boolean(deps.economy) && deps.economy.spend(item.price, BUY_REASON_PREFIX + itemId);
    if (!paid) return { ok: false, reason: "broke" };
  }
  state.owned.push(itemId);
  state.sources[itemId] = "catalog";
  commit();                                  // buy never auto-equips (§5.6)
  return { ok: true };
}

// grantItem(itemId, sourceSlug) — §5.9's grant contract: idempotent, never auto-equips,
// so a Place may safely re-call it on every load.
// A grant-only HAIR style (§5.13: hair.js rows with `grantOnly`) is granted through this
// same door — hair is not a Catalog item, but a Place should not have to know that.
export function grantItem(itemId, sourceSlug) {
  requireInit();
  if (isHairId(itemId)) return grantHair(itemId, sourceSlug);
  const item = getItem(itemId);
  if (!item) {
    console.warn("[oof] avatar.grantItem: unknown item", itemId);
    return { ok: false, reason: "unknown" };
  }
  if (owns(itemId)) return { ok: true, alreadyOwned: true };
  state.owned.push(itemId);
  state.sources[itemId] = typeof sourceSlug === "string" && sourceSlug ? sourceSlug : "default";
  commit();
  if (emitter && typeof emitter.emit === "function") {
    emitter.emit("avatar:itemGranted", { itemId, sourceSlug });
  }
  if (deps.ui && typeof deps.ui.toast === "function") deps.ui.toast("Unlocked: " + item.name + "!");
  return { ok: true, alreadyOwned: false };
}

// ---- §5.14: the Insane Levitation's music pick ------------------------------------------

export function getAuraMusic() {
  return state && AURA_MUSIC_IDS.includes(state.auraMusic) ? state.auraMusic : AURA_MUSIC_DEFAULT;
}

// setAuraMusic("pop" | "chill" | "none") — saved with the avatar; onChange fires so the
// music controller and any open editor follow at once.
export function setAuraMusic(id) {
  requireInit();
  if (!AURA_MUSIC_IDS.includes(id)) return { ok: false, reason: "invalid" };
  if (state.auraMusic === id) return { ok: true };
  state.auraMusic = id;
  commit();
  return { ok: true };
}

// ---- hair (§5.12) -------------------------------------------------------------------
// Styles cost Oofbux (hairPrice) and are tracked in state.hairOwned, not the Catalog's
// `owned` list (hair is not a Catalog item). Writes go through the same validate -> save -> onChange path.

// The hair half of grantItem: same contract (idempotent, never auto-wears, one toast),
// but the ownership record is `hairOwned`, which has no `sources` map to write.
function grantHair(styleId, sourceSlug) {
  if (ownsHair(styleId)) return { ok: true, alreadyOwned: true };
  if (!Array.isArray(state.hairOwned)) state.hairOwned = [];
  state.hairOwned.push(styleId);
  commit();
  if (emitter && typeof emitter.emit === "function") {
    emitter.emit("avatar:itemGranted", { itemId: styleId, sourceSlug });
  }
  const style = getHairStyle(styleId);
  if (deps.ui && typeof deps.ui.toast === "function") deps.ui.toast("Unlocked: " + (style ? style.name : "new hair") + "!");
  return { ok: true, alreadyOwned: false };
}

export function ownsHair(styleId) {
  return Boolean(state) && Array.isArray(state.hairOwned) && state.hairOwned.includes(styleId);
}

// buyHair(styleId) — spends the style's Oofbux price and owns it forever. Never auto-wears.
export function buyHair(styleId) {
  requireInit();
  const price = hairPrice(styleId);
  if (!isHairId(styleId) || price === null) return { ok: false, reason: "invalid" };
  if (ownsHair(styleId)) return { ok: false, reason: "owned" };
  const paid = Boolean(deps.economy) && deps.economy.spend(price, "hair:" + styleId);
  if (!paid) return { ok: false, reason: "broke" };
  if (!Array.isArray(state.hairOwned)) state.hairOwned = [];
  state.hairOwned.push(styleId);
  commit();
  return { ok: true };
}

// setHair(styleId | null) — null takes the hair off. Only an owned style can be worn.
export function setHair(styleId) {
  requireInit();
  if (styleId !== null && !isHairId(styleId)) return { ok: false, reason: "invalid" };
  if (styleId !== null && !ownsHair(styleId)) return { ok: false, reason: "unowned" };
  if (state.equipped.hair === styleId) return { ok: true };
  state.equipped.hair = styleId;
  commit();
  return { ok: true };
}

// setHairColor("#rrggbb" | null) — any colour at all; null returns to the style default.
export function setHairColor(hex) {
  requireInit();
  if (hex !== null && (typeof hex !== "string" || !HEX_RE.test(hex))) return { ok: false, reason: "invalid" };
  const next = hex === null ? null : hex.toLowerCase();
  if (state.equipped.hairColor === next) return { ok: true };
  state.equipped.hairColor = next;
  commit();
  return { ok: true };
}
