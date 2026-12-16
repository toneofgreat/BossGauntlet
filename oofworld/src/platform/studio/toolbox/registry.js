// src/platform/studio/toolbox/registry.js — the Oof Studio TOOLBOX registry. Spec 11 §11.
//
// ===================================================================================
// HOW TO ADD A TOOLBOX ITEM (the whole procedure)
// ===================================================================================
//  1. Write src/platform/studio/toolbox/items/<your-item>.js. It default-exports ONE item
//     definition (or an array of them) — shape below. Keep it PURE: import nothing that
//     needs a DOM or THREE at module scope (THREE and the DOM reach you as arguments), so
//     tools/validate.js can load every item under Node.
//  2. Add ONE line to src/platform/studio/toolbox/items/index.js:
//        export { default as yourItem } from "./your-item.js";
//     That is the registration. The Toolbox panel, the property form, the edit-mode
//     preview, saving, share codes and play all pick it up from here.
//
// ItemDef = {
//   kind:      "yourItem"          unique, /^[a-z][a-zA-Z0-9]{0,31}$/, STORED IN SAVES AND
//                                  SHARE CODES — never rename one that has shipped
//   label:     "Your Item"         shown in the Toolbox and on the property form
//   icon:      "🧰"                one emoji
//   category:  "Tycoon" | "Buildings" | "Boosts" | "Terminals" | "Morphs" | any new string
//   order?:    number              sort key inside its category (default 100)
//   blurb:     "one line"          what it does, in a child's words
//   footprint: [w, h, d]           studs; the size of the anchor box it is placed as
//   color:     "#rrggbb"           the anchor box tint in edit mode
//   fields:    [Field...]          its settings form (types below)
//   links?:    [Link...]           connections to OTHER parts (stored by part id in `refs`)
//   settings?: [Setting...]        per-place toolbox settings this item adds (below)
//   model(config) -> { parts: [localPartDef...], three?: (THREE) => Visual, threeAt?: [x,y,z] }
//              what it looks like, in its own frame (+Z front, floor at y 0). Used for the
//              edit-mode preview AND as the default play-time build.
//   play?(api, item) -> { update?(dt), dispose?() }
//              its behaviour when the Place runs (runtime/index.js documents `api`). An
//              item with no `play` is built from `model` and is otherwise inert.
// }
// Field   = { key, label, type: "int"|"number"|"bool"|"enum"|"string"|"color",
//             default, min?, max?, step?, options?: [{ value, label }], help?, maxLength? }
// Link    = { key, label, kinds?: ["tycoon", ...] (null = any part), max, help? }
// Setting = { key, label, help?, default: bool }  (see registerToolboxSetting)
//
// TOOLBOX SETTINGS (per-place permission toggles, saved with the place in
// StudioDoc.world.toolbox.settings and carried in share codes):
//   registerToolboxSetting({ key, label, help, default })   — or list them in an item's
//   `settings` and they register with it. Keys share one namespace across all items, so
//   prefix new ones with your item's kind if there is any doubt. resolveToolboxSettings()
//   fills in every default; the Toolbox panel's ⚙ Settings tab renders every toggle.
// ===================================================================================

import * as BUILT_IN from "./items/index.js";

const KIND_RE = /^[a-z][a-zA-Z0-9]{0,31}$/;
const KEY_RE = /^[a-zA-Z][a-zA-Z0-9]{0,31}$/;
const FIELD_TYPES = new Set(["int", "number", "bool", "enum", "string", "color"]);
const HEX_RE = /^#[0-9a-f]{6}$/;

export const TOOLBOX_CATEGORIES = Object.freeze(["Tycoon", "Buildings", "Boosts", "Terminals", "Morphs"]);

const items = new Map();
const settings = new Map();

function fail(what) {
  throw new Error("toolbox registry: " + what);
}

// registerToolboxSetting(def) — adds one per-place toggle. Registering the same key twice
// with the same default is allowed (two items can share a permission); a clash is not.
export function registerToolboxSetting(def) {
  if (!def || !KEY_RE.test(String(def.key))) fail("setting key " + JSON.stringify(def && def.key) + " is not valid");
  if (typeof def.label !== "string" || !def.label) fail("setting " + def.key + " needs a label");
  const existing = settings.get(def.key);
  if (existing) {
    if (existing.default !== !!def.default) fail("setting " + def.key + " registered twice with different defaults");
    return existing;
  }
  const entry = Object.freeze({ key: def.key, label: def.label, help: def.help || "", default: !!def.default, owner: def.owner || null });
  settings.set(def.key, entry);
  return entry;
}

function checkField(kind, f) {
  if (!f || !KEY_RE.test(String(f.key))) fail(kind + ": field key " + JSON.stringify(f && f.key));
  if (!FIELD_TYPES.has(f.type)) fail(kind + "." + f.key + ": unknown field type " + JSON.stringify(f.type));
  if (f.type === "enum" && (!Array.isArray(f.options) || !f.options.length)) fail(kind + "." + f.key + ": enum needs options");
}

// registerToolboxItem(def) — adds one item kind. Throws on a malformed def or a duplicate
// kind, at module load, so a broken item fails loudly in validate rather than in play.
export function registerToolboxItem(def) {
  if (!def || !KIND_RE.test(String(def.kind))) fail("item kind " + JSON.stringify(def && def.kind) + " is not valid");
  if (items.has(def.kind)) fail("item kind " + def.kind + " registered twice");
  if (typeof def.label !== "string" || !def.label) fail(def.kind + " needs a label");
  if (!Array.isArray(def.footprint) || def.footprint.length !== 3 || !def.footprint.every((n) => n > 0)) {
    fail(def.kind + " needs a [w,h,d] footprint");
  }
  if (typeof def.model !== "function") fail(def.kind + " needs a model(config) function");
  const fields = Array.isArray(def.fields) ? def.fields : [];
  fields.forEach((f) => checkField(def.kind, f));
  const links = Array.isArray(def.links) ? def.links : [];
  for (const l of links) if (!KEY_RE.test(String(l.key))) fail(def.kind + ": link key " + JSON.stringify(l.key));
  for (const s of def.settings || []) registerToolboxSetting({ ...s, owner: def.kind });
  const entry = Object.freeze({
    order: 100, category: "Buildings", icon: "🧰", blurb: "", color: "#4aa8ff",
    ...def, fields: Object.freeze(fields.slice()), links: Object.freeze(links.slice()),
  });
  items.set(def.kind, entry);
  return entry;
}

export function getToolboxItem(kind) {
  return items.get(kind) || null;
}

// listToolboxItems() -> defs sorted by category (TOOLBOX_CATEGORIES first, then any new
// category alphabetically), then `order`, then label.
export function listToolboxItems() {
  const catRank = (c) => {
    const i = TOOLBOX_CATEGORIES.indexOf(c);
    return i === -1 ? TOOLBOX_CATEGORIES.length : i;
  };
  return [...items.values()].sort((a, b) => catRank(a.category) - catRank(b.category)
    || (catRank(a.category) === TOOLBOX_CATEGORIES.length ? a.category.localeCompare(b.category) : 0)
    || a.order - b.order || a.label.localeCompare(b.label));
}

export function listToolboxSettings() {
  return [...settings.values()];
}

// resolveToolboxSettings(saved) -> { key: value } for EVERY registered setting, the saved
// value where it is a boolean and the default otherwise. Unknown saved keys are kept, so
// a place made with an item this build does not have keeps that item's toggles intact.
export function resolveToolboxSettings(saved) {
  const out = {};
  const src = saved && typeof saved === "object" ? saved : {};
  for (const [k, v] of Object.entries(src)) out[k] = v;
  for (const s of settings.values()) out[s.key] = typeof src[s.key] === "boolean" ? src[s.key] : s.default;
  return out;
}

function coerce(field, value) {
  switch (field.type) {
    case "int":
    case "number": {
      let n = typeof value === "number" && Number.isFinite(value) ? value : Number(value);
      if (!Number.isFinite(n)) return field.default;
      if (field.type === "int") n = Math.round(n);
      if (field.min !== undefined) n = Math.max(field.min, n);
      if (field.max !== undefined) n = Math.min(field.max, n);
      return n;
    }
    case "bool":
      return typeof value === "boolean" ? value : field.default;
    case "enum":
      return field.options.some((o) => o.value === value) ? value : field.default;
    case "color":
      return typeof value === "string" && HEX_RE.test(value.toLowerCase()) ? value.toLowerCase() : field.default;
    case "string": {
      if (typeof value !== "string") return field.default;
      const text = value.replace(/[\u0000-\u001f]/g, "").slice(0, field.maxLength || 40);
      return text.trim() ? text : field.default;
    }
    default:
      return field.default;
  }
}

export function defaultConfig(kind) {
  const def = getToolboxItem(kind);
  const out = {};
  if (!def) return out;
  for (const f of def.fields) out[f.key] = f.default;
  return out;
}

// normalizeConfig(kind, config) -> a complete, in-range config: every field present,
// every value coerced to its field's type and range. Unknown kinds pass through as-is
// (a place made with an item this build does not know must not lose that item's data).
export function normalizeConfig(kind, config) {
  const def = getToolboxItem(kind);
  if (!def) return config && typeof config === "object" ? { ...config } : {};
  const src = config && typeof config === "object" ? config : {};
  const out = {};
  for (const f of def.fields) out[f.key] = coerce(f, src[f.key]);
  return out;
}

export function coerceField(field, value) {
  return coerce(field, value);
}

for (const value of Object.values(BUILT_IN)) {
  for (const def of Array.isArray(value) ? value : [value]) registerToolboxItem(def);
}
// The general toggles no single item owns.
registerToolboxSetting({ key: "saveProgress", label: "Save cash and purchases between visits",
  help: "Off: everyone starts fresh each time they open this Place.", default: true });
