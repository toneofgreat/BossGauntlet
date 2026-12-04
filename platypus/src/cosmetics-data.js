// cosmetics-data.js - the ONE item table (ARENA.md A4.1). Pure: no THREE, no DOM, no network.
// Everybody reads this: progress.js (owned items are DERIVED from levels beaten, never stored), invui.js (cards,
// hints), arena-net.js (the `cos` wire field), cosmetics.js (what to draw).
//   SLOTS, SLOT_NAMES, ITEMS, ownedIds(p), itemById(id), cleanEquip(eq, owned), lookOf(cosDoc, owned, name),
//   SHIRT_COLORS, shotgunLines(name), lookToWire(look), wireToLook(obj, name), EMPTY_LOOK, blankLook(), HAT_LIFT,
//   TOKEN_SHAPES, tokenOf(look)
// `bit` values are FOREVER (they index the save's `cos.seen` bitmask): new items append, nothing is renumbered.

export const SLOTS = ["hat", "hair", "shirt", "skin", "feet", "aura", "held"];
export const SLOT_NAMES = { hat: "Hats", hair: "Hair", shirt: "Shirts", skin: "Body", feet: "Feet", aura: "Aura", held: "Wig" };
// the wire letters of the A8.4 state blob `cos: { h, r, s, k, f, a, w, tx, c }`
const WIRE = { hat: "h", hair: "r", shirt: "s", skin: "k", feet: "f", aura: "a", held: "w" };

const it = (id, slot, name, lv, bit, desc, color, ending) => ({
  id, slot, name, bit, lv, ending: ending || null,
  hint: ending === "secret" ? "Find Level 16's secret ending" : "Beat Level " + lv,
  desc, color,
});

// color: the item's main colour (crowd tokens, icon backgrounds)
export const ITEMS = [
  it("beach", "hat", "Beach Hat", 2, 0, "Sun's out, bill's out.", 0xe8c872),
  it("umbrella", "hat", "Umbrella Hat", 3, 1, "Never get rained on again.", 0xff5a5a),
  it("dj", "shirt", "DJ Shirt", 4, 2, "Drop the beat.", 0x141414),
  it("alarm", "hat", "Alarm Hat", 5, 3, "RING RING! (press the hat's button in the arena)", 0xe2262e),
  it("tophat", "hat", "Top Hat", 6, 4, "Very fancy.", 0x1b1b1f),
  it("tallhat", "hat", "Super Tall Top Hat", 7, 5, "Even fancier. Much taller.", 0x1b1b1f),
  it("suit", "shirt", "Suit", 8, 6, "Business platypus.", 0x1d2433),
  it("wig", "held", "Boomerang Wig", 9, 7, "Throw it in the Arena! It comes back\u2026 unless someone catches it.", 0xffcf5a),
  it("green", "skin", "Green Platypus", 10, 8, "Bubbly!", 0x3fa34d),
  it("crown", "hat", "Sparkly Crown", 11, 9, "Shiny gems for a shiny platypus.", 0xf5c542),
  it("magma", "skin", "Magma Platypus", 12, 10, "Hot hot hot.", 0xff5a10),
  it("hgarmor", "shirt", "Hourglass Armor", 13, 11, "Time is on your side.", 0xb08d57),
  it("hghat", "hat", "Hourglass Hat", 13, 12, "Time is on your side.", 0xc9a227),
  it("sandals", "feet", "Hourglass Sandals", 13, 13, "Time is on your side.", 0x7a4b2a),
  it("grass", "hair", "Grass Hair", 14, 14, "Fresh from the jungle.", 0x4fa83a),
  it("tallgrass", "hair", "Tall Grass Hair", 15, 15, "Needs a mow.", 0x5cbf45),
  it("shotgun", "shirt", "Shotgun Shirt", 16, 16, "I AM A SNIPER AND I LIKE SNIPING PLATYPUSSES THAT ARE SHAPED LIKE A \u2026you!", 0x4a5a2a),
  it("custom", "shirt", "Custom Shirt", 17, 17, "Write ANYTHING on it.", 0xffffff),
  // "Level 17.5" = Level 16's SECRET ending (ARENA.md interpretation 1). NOT hasEnding(17, "won1").
  it("idaura", "aura", "Interdimensional Aura", 16, 18, "From the place where time stops.", 0x4da6ff, "secret"),
];

const BY_ID = Object.create(null);
for (const x of ITEMS) BY_ID[x.id] = x;

export function itemById(id) { return (typeof id === "string" && BY_ID[id]) || null; }

// p: anything with isBeaten(n) / hasEnding(n, name) (progress.js). Owned = derived from what was beaten.
export function ownedIds(p) {
  const s = new Set();
  if (!p) return s;
  for (const x of ITEMS) {
    let ok = false;
    try { ok = x.ending ? !!p.hasEnding(x.lv, x.ending) : !!p.isBeaten(x.lv); } catch (e) { ok = false; }
    if (ok) s.add(x.id);
  }
  return s;
}

// -> a fresh { hat, hair, ..., held } with only ids that are owned AND belong in that slot ("" otherwise)
export function cleanEquip(eq, owned) {
  const out = { hat: "", hair: "", shirt: "", skin: "", feet: "", aura: "", held: "" };
  if (!eq || typeof eq !== "object") return out;
  for (const slot of SLOTS) {
    const x = itemById(eq[slot]);
    if (x && x.slot === slot && (!owned || owned.has(x.id))) out[slot] = x.id;
  }
  return out;
}

export const SHIRT_COLORS = ["#ffffff", "#ff5d73", "#ffd23f", "#3ec1d3", "#7bd389", "#9b5de5"];
export const SHIRT_TEXT_MAX = 40;

// A4.3: what is drawn (locally and for remote players)
export const EMPTY_LOOK = Object.freeze({ hat: "", hair: "", shirt: "", skin: "", feet: "", aura: "", held: "", tx: "", txc: 0, name: "", hideCurse: false });
export function blankLook() { return { hat: "", hair: "", shirt: "", skin: "", feet: "", aura: "", held: "", tx: "", txc: 0, name: "", hideCurse: false }; }

const clampC = (c) => { c = Math.floor(+c); return c >= 0 && c < SHIRT_COLORS.length ? c : 0; };
// strip control characters / line breaks; cut to 40 (code points, so an emoji is never split in half)
export function cleanShirtText(t) {
  if (typeof t !== "string") return "";
  const s = Array.from(t.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, " ").replace(/\s+/g, " ").trim());
  return s.slice(0, SHIRT_TEXT_MAX).join("").trim();
}

// cosDoc = the save's `cos` ({ eq, tx, txc, set, ... }); owned = ownedIds(progress); name = the PLATYPUS name.
// The text was already checked with checkShirt when it was saved (and again on load, A2).
export function lookOf(cosDoc, owned, name) {
  const c = cosDoc && typeof cosDoc === "object" ? cosDoc : {};
  const eq = cleanEquip(c.eq, owned);
  const L = blankLook();
  for (const s of SLOTS) L[s] = eq[s];
  if (L.shirt === "custom") { L.tx = cleanShirtText(c.tx); L.txc = clampC(c.txc); }
  L.name = typeof name === "string" ? name.slice(0, 24) : "";
  L.hideCurse = !!((c.set | 0) & 2);
  return L;
}

// The shotgun shirt's words (STORY6). The name line is the wearer's PLATYPUS name in capitals (A4.1 note 5).
export function shotgunLines(name) {
  let n = typeof name === "string" ? name.replace(/[\u0000-\u001f]/g, "").replace(/\s+/g, " ").trim() : "";
  n = Array.from(n).slice(0, 16).join("").toUpperCase();
  return ["I AM A SNIPER", "AND I LIKE SNIPING", "PLATYPUSSES THAT ARE", "SHAPED LIKE A", n || "PLATYPUS"];
}

// A8.4: look <-> the compact `cos` field of the state blob
export function lookToWire(look) {
  const o = {};
  const L = look || EMPTY_LOOK;
  for (const s of SLOTS) { const x = itemById(L[s]); if (x && x.slot === s) o[WIRE[s]] = x.id; }
  if (o.s === "custom") { const t = cleanShirtText(L.tx); if (t) o.tx = t; o.c = clampC(L.txc); }
  return o;
}
// obj: untrusted (from the network). Unknown / wrong-slot ids are dropped, the text cut and cleaned. The custom
// text must STILL go through checkShirt (textfilter.js) by the caller (A5). name: the VIEWER-validated name.
export function wireToLook(obj, name) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return null;
  const L = blankLook();
  for (const s of SLOTS) {
    const v = obj[WIRE[s]];
    const x = typeof v === "string" && v.length <= 12 ? itemById(v) : null;
    if (x && x.slot === s) L[s] = x.id;
  }
  if (L.shirt === "custom") { L.tx = cleanShirtText(obj.tx); L.txc = clampC(obj.c); }
  L.name = typeof name === "string" ? name.slice(0, 24) : "";
  return L;
}

// hair under a hat: how far the hat parts are lifted (metres, head frame)
export const HAT_LIFT = { grass: 0.022, tallgrass: 0.05, wig: 0.04 };

// crowd-LOD hat tokens (A4.5): shape 0 none, 1 beach, 2 umbrella, 3 alarm, 4 top hat, 5 tall hat, 6 crown, 7 hourglass
export const TOKEN_SHAPES = { beach: 1, umbrella: 2, alarm: 3, tophat: 4, tallhat: 5, crown: 6, hghat: 7 };
const SKIN_TINT = { green: 0x3fa34d, magma: 0x3a2018 };
export function tokenOf(look) {
  const L = look || EMPTY_LOOK;
  let shape = 0, color = 0x000000;
  const h = itemById(L.hat);
  if (h && TOKEN_SHAPES[h.id]) { shape = TOKEN_SHAPES[h.id]; color = h.color; }
  else if (L.held === "wig") { shape = 1; color = 0xffcf5a; }
  else if (L.hair) { shape = 1; color = 0x4fa83a; }
  return { shape, color, skin: SKIN_TINT[L.skin] || 0 };
}
