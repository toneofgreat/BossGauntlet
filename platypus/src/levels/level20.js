// level20.js - AREA 2 · LEVEL 3 "THE RED PORTAL" (STORY7.md, AREA2.md). STUB until the level builder replaces it.
import { createPlaceholderLevel } from "./placeholder.js";
import { wearHero } from "../a2hero.js";

export const meta = { n: 20, title: "THE RED PORTAL", kicker: "AREA 2 · LEVEL 3" };

export function createLevel(ctx) {
  const L = createPlaceholderLevel(ctx, { n: meta.n, title: meta.title, kicker: meta.kicker, ground: 0x5a3a3a, rock: 0x5a5148 });
  let undo = null;
  const enter0 = L.enter, exit0 = L.exit;
  L.enter = (...a) => { const r = enter0(...a); undo = wearHero(ctx); return r; };
  L.exit = (...a) => { if (undo) { undo(); undo = null; } return exit0(...a); };
  return L;
}
