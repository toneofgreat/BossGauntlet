// src/platform/studio/toolbox/data.js — the toolbox's data model: how toolbox items and
// the per-place toolbox settings live in a StudioDoc, how they ride inside a share code,
// and how a Place carrying them is split for the engine. Spec 11 §11.3–§11.5.
//
// PURE MODULE: imports nothing (no THREE, no DOM, no registry), so tools/validate.js and
// pack.js can use it under Node. Everything that needs to know WHICH kinds exist lives in
// registry.js; this file only knows the shape every item shares.
//
// THE SHAPE (StudioDoc.world.toolbox, optional — a doc without it is a doc with an empty
// toolbox, which is what every creation made before 2026-12-15 is):
//
//   { v: 1,
//     settings: { <key>: <bool|number|string>, ... },   // per-place toolbox settings
//     items: [ { part: "s12",           // the ANCHOR part — an ordinary doc part whose
//                                        // transform IS the item's transform, so select,
//                                        // move, rotate, delete, undo and duplicate all
//                                        // work with no new editor machinery
//                kind: "dropper",        // a registry kind (registry.js)
//                config: { ... },        // plain JSON scalars only, per the kind's fields
//                refs: { <key>: ["s3", "s9"] } } ] }   // links to OTHER parts, by id
//
// Every reference to another part lives in `refs` and nowhere else, as an array of part
// ids. That single rule is what lets the share-code packer remap them (part ids are not
// packed — rows are; spec 11 §3.4) without knowing any item kind.

export const TOOLBOX_VERSION = 1;
const PART_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const KIND_RE = /^[a-z][a-zA-Z0-9]{0,31}$/;
const KEY_RE = /^[a-zA-Z][a-zA-Z0-9]{0,31}$/;
const MAX_ITEMS = 120;
const MAX_REFS_PER_KEY = 64;
const MAX_STRING = 80;

function isPlainObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

export function emptyToolbox() {
  return { v: TOOLBOX_VERSION, settings: {}, items: [] };
}

function cleanScalar(value) {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
  if (typeof value === "string") return value.slice(0, MAX_STRING);
  return undefined;
}

function cleanScalarMap(raw) {
  const out = {};
  if (!isPlainObject(raw)) return out;
  for (const [key, value] of Object.entries(raw)) {
    if (!KEY_RE.test(key)) continue;
    const clean = cleanScalar(value);
    if (clean !== undefined) out[key] = clean;
  }
  return out;
}

function cleanRefs(raw) {
  const out = {};
  if (!isPlainObject(raw)) return out;
  for (const [key, list] of Object.entries(raw)) {
    if (!KEY_RE.test(key) || !Array.isArray(list)) continue;
    const ids = [];
    for (const id of list) {
      if (typeof id === "string" && PART_ID_RE.test(id) && !ids.includes(id)) ids.push(id);
      if (ids.length >= MAX_REFS_PER_KEY) break;
    }
    if (ids.length) out[key] = ids;
  }
  return out;
}

// normalizeToolbox(raw, partIds?) -> toolbox. The migration ladder and the repair pass in
// one: anything missing, malformed or from no version at all becomes an empty toolbox;
// unknown fields are dropped; with `partIds` (a Set of the doc's part ids) an item whose
// anchor is gone is dropped and a ref to a vanished part is pruned. Never throws, because
// a Place whose toolbox is damaged must still open with all of its parts.
export function normalizeToolbox(raw, partIds) {
  const out = emptyToolbox();
  if (!isPlainObject(raw)) return out;
  // Version 1 is the only version; a future one is read as far as the v1 shape goes,
  // because every v1 field is still meaningful and dropping the whole toolbox would lose
  // a builder's tycoon to a version bump.
  out.settings = cleanScalarMap(raw.settings);
  const seen = new Set();
  for (const item of Array.isArray(raw.items) ? raw.items : []) {
    if (!isPlainObject(item)) continue;
    if (typeof item.part !== "string" || !PART_ID_RE.test(item.part)) continue;
    if (typeof item.kind !== "string" || !KIND_RE.test(item.kind)) continue;
    if (seen.has(item.part)) continue; // one item per anchor
    if (partIds && !partIds.has(item.part)) continue;
    const refs = cleanRefs(item.refs);
    if (partIds) {
      for (const key of Object.keys(refs)) {
        refs[key] = refs[key].filter((id) => partIds.has(id) && id !== item.part);
        if (!refs[key].length) delete refs[key];
      }
    }
    seen.add(item.part);
    out.items.push({ part: item.part, kind: item.kind, config: cleanScalarMap(item.config), refs });
    if (out.items.length >= MAX_ITEMS) break;
  }
  return out;
}

export function hasToolboxContent(toolbox) {
  return !!toolbox && Array.isArray(toolbox.items) && toolbox.items.length > 0;
}

export function itemForPart(toolbox, partId) {
  if (!toolbox || !Array.isArray(toolbox.items)) return null;
  return toolbox.items.find((it) => it.part === partId) || null;
}

// ---- share-code packing (spec 11 §3.4 element 9, added 2026-12-15) -------------------
// [TOOLBOX_VERSION, settings, [[kind, anchorRow, config, refsAsRows], ...]]. Kinds travel
// as strings, not indices: the registry is open (other toolbox items register themselves
// later), so an index table would be a second append-only vocabulary to keep in step.

export function packToolbox(toolbox, rowOfId) {
  const tb = normalizeToolbox(toolbox);
  const rows = [];
  for (const item of tb.items) {
    if (!rowOfId.has(item.part)) continue; // anchor not in this Place: nothing to carry
    const refs = {};
    for (const [key, ids] of Object.entries(item.refs)) {
      const mapped = ids.filter((id) => rowOfId.has(id)).map((id) => rowOfId.get(id));
      if (mapped.length) refs[key] = mapped;
    }
    rows.push([item.kind, rowOfId.get(item.part), item.config, refs]);
  }
  if (!rows.length && !Object.keys(tb.settings).length) return 0;
  return [TOOLBOX_VERSION, tb.settings, rows];
}

// unpackToolbox(packed, rowCount) -> toolbox | null. Row indices come back as the
// regenerated "s<row+1>" ids unpackPlace hands out (pack.js), so links survive the trip.
export function unpackToolbox(packed, rowCount) {
  if (packed === 0 || packed === null || packed === undefined) return null;
  if (!Array.isArray(packed) || packed.length !== 3) throw new Error("E_UNPACK: toolbox must be [v, settings, items]");
  const [version, settings, rows] = packed;
  if (typeof version !== "number" || version < 1) throw new Error("E_UNPACK: bad toolbox version");
  if (!Array.isArray(rows)) throw new Error("E_UNPACK: toolbox items must be an array");
  const rowId = (row) => (Number.isInteger(row) && row >= 0 && row < rowCount ? "s" + (row + 1) : null);
  const items = [];
  for (const entry of rows) {
    if (!Array.isArray(entry) || entry.length !== 4) continue;
    const [kind, row, config, refs] = entry;
    const part = rowId(row);
    if (!part) continue;
    const outRefs = {};
    if (isPlainObject(refs)) {
      for (const [key, list] of Object.entries(refs)) {
        if (!Array.isArray(list)) continue;
        const ids = list.map(rowId).filter(Boolean);
        if (ids.length) outRefs[key] = ids;
      }
    }
    items.push({ part, kind, config, refs: outRefs });
  }
  return normalizeToolbox({ v: version, settings, items });
}

// ---- splitting a Place for play (spec 11 §11.5) ---------------------------------------
// The engine instances every anchored, behaviourless part into a shared batch that is
// then IMMUTABLE (ARCHITECTURE §6, spec 03 §5.3). A toolbox anchor has to vanish and be
// replaced by its model, and a part a tycoon button reveals has to start hidden — so both
// are held back from the engine load and handed to the toolbox runtime, which builds them
// as individual parts it can show, hide and move.
//
// Two kinds of part are never held back, because the engine's own cross-checks need them
// present at load: a part carrying a `button` behaviour (a door's channel must have one)
// and a teleport target. A builder who links one of those to a tycoon button simply sees
// it from the start.

export function splitPlaceForPlay(placeData, toolbox) {
  const tb = normalizeToolbox(toolbox, new Set(placeData.parts.map((p) => p.id)));
  if (!hasToolboxContent(tb)) return { placeData, toolbox: tb, held: new Map() };
  const pinned = new Set();
  for (const part of placeData.parts) {
    for (const b of part.behaviors || []) {
      if (b && b.type === "button") pinned.add(part.id);
      if (b && b.type === "teleport" && typeof b.target === "string") pinned.add(b.target);
    }
  }
  const holdIds = new Set();
  for (const item of tb.items) {
    holdIds.add(item.part);
    for (const ids of Object.values(item.refs)) for (const id of ids) holdIds.add(id);
  }
  for (const id of pinned) holdIds.delete(id);
  const held = new Map();
  const keep = [];
  for (const part of placeData.parts) {
    if (holdIds.has(part.id)) held.set(part.id, part);
    else keep.push(part);
  }
  // spec 04 needs at least one part; a Place made of nothing but toolbox items keeps an
  // invisible, non-colliding floor marker rather than failing to load.
  if (!keep.length) {
    keep.push({ id: "tb-keel", shape: "box", size: [1, 1, 1], position: [0, -500, 0],
      rotation: [0, 0, 0], color: "#000000", material: "plastic", transparency: 1,
      anchored: true, canCollide: false, behaviors: [] });
  }
  return { placeData: { ...placeData, parts: keep }, toolbox: tb, held };
}
