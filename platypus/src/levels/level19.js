// level19.js - AREA 2 · LEVEL 2 "THE TRIBE" (STORY7.md, AREA2.md). STUB until the level builder replaces it.
import { createPlaceholderLevel } from "./placeholder.js";
import { wearHero } from "../a2hero.js";

export const meta = { n: 19, title: "THE TRIBE", kicker: "AREA 2 · LEVEL 2" };

export function createLevel(ctx) {
  const L = createPlaceholderLevel(ctx, { n: meta.n, title: meta.title, kicker: meta.kicker, ground: 0x4a6a30, rock: 0x5a5148 });
  let undo = null;
  const enter0 = L.enter, exit0 = L.exit;
  L.enter = (...a) => { const r = enter0(...a); undo = wearHero(ctx); return r; };
  L.exit = (...a) => { if (undo) { undo(); undo = null; } return exit0(...a); };
  return L;
}
