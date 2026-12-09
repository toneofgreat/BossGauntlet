// a2hero.js - AREA 2's hero: "the new platypus" (STORY7.md, AREA2.md A3). Shared by levels 18, 19 and 20.
// Dark sooty fur, a pale belly, a slate bill and a small green leaf on his head, so he never reads as the
// Level 1-17 platypus. wearHero(ctx) dresses the PLAYER for the level; the engine's teardown undoes the colours
// (platypus.setLook(null)); the returned undo() also removes the leaf (call it from the level's exit()).
// ORIGINAL_LOOK = the Level 1-17 hero (no overrides) for when level 20 shows him as a separate actor.

export const HERO_LOOK = { fur: 0x2b2420, belly: 0xb9b2a3, bill: 0x3a3f4a };
export const HERO_NAME = "the new platypus";

// the leaf: one small double-sided mesh parented to the head bone (falls back to the group)
export function wearHero(ctx, target) {
  const THREE = ctx.THREE;
  const p = target || ctx.platypus;
  if (p.setLook) p.setLook(HERO_LOOK);
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.quadraticCurveTo(0.05, 0.035, 0, 0.11);
  shape.quadraticCurveTo(-0.05, 0.035, 0, 0);
  const geo = new THREE.ShapeGeometry(shape, 6);
  const mat = new THREE.MeshLambertMaterial({ color: 0x4fae3c, side: THREE.DoubleSide });
  const leaf = new THREE.Mesh(geo, mat);
  leaf.name = "a2leaf";
  // the crown anchor sits on top of the head bone (platypus.js); a hat cosmetic is never worn in Area 2
  const head = p.group.getObjectByName("crownAnchor") || p.group.getObjectByName("head");
  if (head) {
    leaf.position.set(0, 0.012, 0.0);
    leaf.rotation.set(-0.5, 0, 0.35);
    head.add(leaf);
  } else {
    leaf.position.set(0, 0.3, 0.25);
    leaf.rotation.set(-0.5, 0, 0.35);
    p.group.add(leaf);
  }
  return function undo() {
    if (leaf.parent) leaf.parent.remove(leaf);
    geo.dispose(); mat.dispose();
    if (!target && p.setLook) p.setLook(null);
  };
}
