// mgkit.js - small shared helpers for the minigames (ENGINE file, MINIGAMES.md A4 "Stubs"). Pure: no DOM, no
// listeners. Minigames import these instead of copying them.
//   forTouch(text, touch)          keyboard words -> touch words ("press E" -> "tap the button", "Space" -> "Jump")
//   createHints(ui, ctx)           { objective(key, text, keys), set(a, b), progressed(), tick(dt), clear() }
//                                  the level16 rule: hint a after 20 s without progress, hint b after 45 s (repeating)
//   createGen(ctx)                 { gen, bump(), after(t, fn), alive(g) }: ctx.after guarded by a generation number
//   fmtInt(n) -> "12,345"          fmtMs(ms) -> "4:12.30"
//   sharedKing(ctx)                THE factory for ctx.shared("mgKing") (M4 and the defense kit's bosses); whoever
//                                  uses it resets its tint, scale, visibility and any gear it parented in exit()
import { createPlatypus } from "../platypus.js";
import { formatMs } from "../runtimer.js";

const TOUCH_WORDS = [
  [/\bpress E\b/gi, "tap the button"],
  [/\bE to\b/g, "tap to"],
  [/\bhold Enter\b/gi, "hold Skip"],
  [/\bF: /g, "Fire: "],
  [/\bR: /g, "Burst: "],
  [/\bclick\b/gi, "tap"],
  [/\bSpace\b/g, "Jump"],
];
export function forTouch(text, touch) {
  if (!touch || typeof text !== "string") return text;
  let s = text;
  for (const r of TOUCH_WORDS) s = s.replace(r[0], r[1]);
  return s;
}

export function createHints(ui, ctx) {
  let objKey = null, hints = null, t = 0, lv = 0;
  const ft = (s) => forTouch(s, ctx && ctx.touch);
  return {
    // the objective line only changes when the key changes (no DOM writes per frame)
    objective(key, text, keys) {
      if (key === objKey) return;
      objKey = key;
      ui.setObjective(text ? ft(text) : null, ft(keys || ""));
    },
    set(a, b) { a = ft(a); b = ft(b); hints = a ? [a, b || a] : null; t = 0; lv = 0; },
    progressed() { t = 0; lv = 0; },
    tick(dt) {
      if (!hints || (ctx && ctx.cinema && ctx.cinema.playing)) return;
      t += dt;
      if (lv === 0 && t > 20) { lv = 1; ui.hint(hints[0], 4.5); }
      else if (lv === 1 && t > 45) { ui.hint(hints[1], 6); t = 20; }
    },
    clear() { objKey = null; hints = null; t = 0; lv = 0; },
    get key() { return objKey; },
  };
}

export function createGen(ctx) {
  const g = {
    gen: 0,
    bump() { return ++g.gen; },
    // fn runs after t seconds of game time unless bump() was called meanwhile
    after(t, fn) { const k = g.gen; ctx.after(t, () => { if (k === g.gen) fn(); }); },
    alive(k) { return k === g.gen; },
  };
  return g;
}

export function fmtInt(n) { return String(Math.max(0, Math.floor(+n || 0))).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
export function fmtMs(ms) { return formatMs(ms); }

export function sharedKing(ctx) {
  return ctx.shared("mgKing", () => createPlatypus(ctx.THREE, { variant: "king" }));
}
