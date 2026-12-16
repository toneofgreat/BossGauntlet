// src/platform/studio/toolbox/preview.js — what a toolbox item looks like while you are
// BUILDING. Each item's anchor is an ordinary, see-through doc part (so selecting, moving,
// rotating, resizing, deleting and undo all work on it with no new editor machinery); this
// module draws the item's real model inside that box and keeps it in step with the doc.
//
// Preview parts go through the same partsApi the editor uses, with ids the doc can never
// hold ("tbv-..."), so the editor never selects them — a click lands on the anchor box
// around them, which is the item. THREE extras (a car on its bay, an animal statue) go
// straight into the scene and are removed by suspend()/dispose().

import { getToolboxItem } from "./registry.js";
import { itemFrame, placeParts, toWorld } from "./math.js";

export function createToolboxPreview(deps) {
  const { scene, partsApi, THREE } = deps;
  const live = new Map(); // anchor id -> { sig, ids, three }
  let suspended = false;

  function sigOf(item, anchor) {
    return JSON.stringify([item.kind, item.config, anchor.position, anchor.rotation, anchor.size]);
  }

  function drop(entry) {
    for (const id of entry.ids) {
      try { if (partsApi.getPart(id)) partsApi.removePart(id); } catch { /* already gone */ }
    }
    if (entry.three) {
      scene.remove(entry.three.root);
      try { entry.three.dispose(); } catch { /* best effort */ }
    }
  }

  function build(item, anchor, def) {
    const entry = { sig: sigOf(item, anchor), ids: [], three: null };
    let model;
    try { model = def.model(item.config); } catch (err) { console.warn("[oof] toolbox preview", item.kind, err); return entry; }
    const frame = itemFrame(anchor, def.footprint);
    const defs = placeParts(frame, model.parts || [], "tbv-" + item.part);
    for (const d of defs) {
      try {
        // no behaviours in edit mode: a conveyor must not run and a light pool slot is
        // not worth spending on a preview
        const clean = { ...d, behaviors: [] };
        delete clean.light;
        partsApi.addPart(clean);
        entry.ids.push(d.id);
      } catch (err) { console.warn("[oof] toolbox preview part", d.id, err); }
    }
    if (model.three && THREE) {
      try {
        const v = model.three(THREE);
        const at = toWorld(frame, model.threeAt || [0, 0, 0]);
        v.root.position.set(at[0], at[1], at[2]);
        v.root.rotation.y = (frame.yaw * Math.PI) / 180;
        v.root.scale.multiplyScalar(frame.scale);
        scene.add(v.root);
        entry.three = v;
      } catch (err) { console.warn("[oof] toolbox preview model", item.kind, err); }
    }
    return entry;
  }

  // sync(doc) — cheap when nothing changed: one JSON signature per item.
  function sync(doc) {
    if (suspended || !doc) return;
    const tb = doc.world.toolbox;
    const items = tb && Array.isArray(tb.items) ? tb.items : [];
    const seen = new Set();
    for (const item of items) {
      const anchor = doc.world.parts.find((p) => p.id === item.part);
      const def = getToolboxItem(item.kind);
      if (!anchor || !def) continue;
      seen.add(item.part);
      const cur = live.get(item.part);
      if (cur && cur.sig === sigOf(item, anchor)) continue;
      if (cur) drop(cur);
      live.set(item.part, build(item, anchor, def));
    }
    for (const [id, entry] of live) {
      if (!seen.has(id)) { drop(entry); live.delete(id); }
    }
  }

  function frame(dt) {
    for (const entry of live.values()) {
      if (entry.three) entry.three.root.rotation.y += dt * 0.6;
    }
  }

  // suspend() — playtest is about to clear every part; forget ours without touching them
  // (partsApi.clear owns their removal) and take the THREE extras out of the scene.
  function suspend() {
    suspended = true;
    for (const entry of live.values()) {
      if (entry.three) { scene.remove(entry.three.root); try { entry.three.dispose(); } catch { /* fine */ } }
    }
    live.clear();
  }

  function resume(doc) {
    suspended = false;
    sync(doc);
  }

  function dispose() {
    for (const entry of live.values()) drop(entry);
    live.clear();
  }

  return { sync, frame, suspend, resume, dispose, count: () => live.size };
}
