// The OofRig — spec 05 §5.1: the six-box blocky avatar, its joint pivots, the head's
// six-material front-face canvas texture (§5.3), and the per-rig update that drives the
// animator (§5.2). Rig meshes are NOT Parts and never enter the collider set (§2).

import * as THREE from "../../../../assets/vendor/three.module.js";
// The engine material factory (spec 03 §5.1's plastic/neon/metal/glass/wood/lava
// looks), named as a dependency by spec 05 §2. Its materials are cached and shared
// engine-wide, so dispose() below never disposes them — only the geometry and the face
// texture/material this rig created.
import { getMaterial, getGeometry } from "../../../engine/parts.js";
import { paintFace, DEFAULT_FACE_ID } from "./faces.js";
import { createAnimator, AVATAR_TUNING } from "./animator.js";
import { getItem, DEFAULT_BODY_COLORS } from "./catalog-data.js";
import { createAura, createTrail } from "./effects.js";
import { buildHair, hairMode, isHairId, normalizeHairColor } from "./hair.js";

const FACE_CANVAS_SIZE = AVATAR_TUNING.FACE_CANVAS_SIZE;
const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const DEFAULT_MATERIAL = "plastic";
const DEG = Math.PI / 180;

// §5.1 — every limb: its joint pivot in rig-local space (origin = feet centre, +Y up,
// facing -Z), the mesh offset from that pivot, and the box size. Legs 2 + torso 2 +
// head 1 = RIG_HEIGHT (5.0): the head mesh top lands at 4 + 0.5 + 0.5 exactly.
const LIMBS = Object.freeze([
  { key: "leftLeg", pivot: [-0.5, 2, 0], offset: [0, -1, 0], size: [1, 2, 1] },
  { key: "rightLeg", pivot: [0.5, 2, 0], offset: [0, -1, 0], size: [1, 2, 1] },
  { key: "leftArm", pivot: [-1.5, 4, 0], offset: [0, -1, 0], size: [1, 2, 1] },
  { key: "rightArm", pivot: [1.5, 4, 0], offset: [0, -1, 0], size: [1, 2, 1] },
  { key: "head", pivot: [0, 4, 0], offset: [0, 0.5, 0], size: [1.2, 1, 1.2] },
]);
// The torso hangs off the rig root (§5.1's "root [0,3,0]" pivot with a zero mesh
// offset), so it has no entry in `joints` — nothing ever rotates it.
const TORSO = Object.freeze({ center: [0, 3, 0], size: [2, 2, 1] });

// §5.4 anchor points, created here because they are rig structure. attachments.js
// (§5.4, task M2-T12) hangs hat/gear prim groups off them.
const HAT_ANCHOR = [0, 0.5, 0];    // head-local: the top face of the 1-unit head
const GEAR_ANCHOR = [0, -2, 0];    // rightArm-pivot-local: the hand end of the arm
// torso-local. A shirt sits ON the torso, so its prims are sized a hair larger than
// the torso itself rather than co-planar with it, which would z-fight. The torso is
// 2 x 2 x 1, so a wrapping prim is ~2.06 wide and ~1.06 deep — a prim SMALLER than
// that is inside the opaque torso and invisible, which rule 20:G2 now rejects (both
// original shirts shipped that way and nobody ever saw one).
const SHIRT_ANCHOR = [0, 0, 0];
// Pants prims default to the same torso anchor (the hip band). A prim carrying
// `limb: "leftLeg" | "rightLeg"` is routed to that LEG'S JOINT instead — leg-pivot
// local, pivot at the hip, the leg mesh spanning y 0..-2 at x ±0.5 within a 1x2x1
// box — so pant legs swing with the walk cycle instead of standing rigid.
const PANTS_ANCHOR = [0, 0, 0];
// §5.13 (2026-11-19). A `back` item (wings) hangs off the torso like a shirt does: torso-
// local, and the rig faces -Z, so the back is the +Z side (prims sit at z >= 0.55).
const BACK_ANCHOR = [0, 0, 0];
// A `pet` does not ride a limb at all. Its anchor is a child of the rig ROOT (so it is
// removed with the rig and scales with it), but update() re-places it every step so the
// pet trails its own WORLD-space position toward this root-local spot — over the right
// shoulder and a step behind (the root faces +Z). That lag is what makes it follow you
// rather than being bolted to you.
const PET_OFFSET = [1.9, 4.5, -1.7];
const PET_FOLLOW = 5;        // 1/s — how hard the pet chases its spot (higher = stiffer)
const PET_SNAP = 30;         // studs — past this (a teleport) it simply arrives
const PET_BOB = 0.22;        // studs of idle hover, at PET_BOB_HZ
const PET_BOB_HZ = 0.55;

// BoxGeometry material slots run +X, -X, +Y, -Y, +Z, -Z; the rig faces -Z, so the face
// texture belongs to slot 5.
const HEAD_FACE_SLOT = 5;

const LIMB_KEYS = Object.freeze(["head", "torso", "leftArm", "rightArm", "leftLeg", "rightLeg"]);

// A limb color is either a hex literal or a bodycolor item id whose swatch also names
// the material to render it with (§3.1 / §3.5). Unknown values fall back to the
// "Classic Oof" default for that limb — §3.1's "never crash on unknown ids".
function resolveLimb(limbKey, value) {
  if (typeof value === "string" && HEX_RE.test(value)) {
    return { color: value.toLowerCase(), material: DEFAULT_MATERIAL };
  }
  const item = getItem(value);
  const swatch = item && item.type === "bodycolor" && item.appearance ? item.appearance.swatch : null;
  if (swatch) return { color: swatch, material: item.appearance.material || DEFAULT_MATERIAL };
  return { color: DEFAULT_BODY_COLORS[limbKey], material: DEFAULT_MATERIAL };
}

function readColors(state) {
  const src = (state && state.bodyColors) || {};
  const out = {};
  for (const key of LIMB_KEYS) out[key] = resolveLimb(key, src[key]);
  return out;
}

function readEquipped(state) {
  const eq = (state && state.equipped) || {};
  return {
    face: typeof eq.face === "string" && eq.face ? eq.face : DEFAULT_FACE_ID,
    hat: eq.hat || null,
    gear: eq.gear || null,
    aura: eq.aura || null,
    trail: eq.trail || null,
    // The slot list's THIRD copy (avatar.js EQUIP_SLOTS, applyAttachments, here) — this
    // one silently ate shirts: a slot missing here reads as null and never draws.
    shirt: eq.shirt || null,
    pants: eq.pants || null,
    pet: eq.pet || null,
    back: eq.back || null,
    // Hair (spec 05 §5.12) rides on `equipped` too, but is not a Catalog slot: a style
    // id from hair.js and a free "#rrggbb" colour.
    hair: isHairId(eq.hair) ? eq.hair : null,
    hairColor: typeof eq.hairColor === "string" ? eq.hairColor : null,
  };
}

function makeMesh(size, position) {
  const geo = new THREE.BoxGeometry(size[0], size[1], size[2]);
  const mesh = new THREE.Mesh(geo, getMaterial(DEFAULT_MATERIAL, DEFAULT_BODY_COLORS.torso, 0));
  mesh.position.set(position[0], position[1], position[2]);
  // Harmless when the quality tier has shadows off — the renderer owns that switch.
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function makeAnchor(name, at) {
  const anchor = new THREE.Object3D();
  anchor.name = name;
  anchor.position.set(at[0], at[1], at[2]);
  return anchor;
}

// The six boxes and the five joint pivots of §5.1's table.
function buildSkeleton() {
  const group = new THREE.Group();
  group.name = "OofRig";
  // §5.1's mount adapter. Rig-local space faces -Z, but spec 03 §5.6.14 mounts the
  // avatar with `object3D.rotation.y = yaw`, and a yaw of t aims an Object3D's local
  // +Z along the heading (sin t, cos t). Mounting the -Z-facing rig straight onto that
  // drew the face on the BACK of the head: the follow camera sits correctly behind the
  // avatar and was looking at a smile. `body` carries the half-turn between the two
  // frames, so everything under it keeps §5.1's -Z-facing coordinates - the limb table,
  // §5.3's -Z face slot, the positive-X-swings-forward joint rule, §5.4's anchors -
  // while the "OofRig" root presents the +Z front the engine mounts.
  const body = new THREE.Group();
  body.name = "OofRigBody";
  body.rotation.y = Math.PI;
  group.add(body);
  const joints = {};
  const meshes = { torso: makeMesh(TORSO.size, TORSO.center) };
  body.add(meshes.torso);
  for (const limb of LIMBS) {
    const pivot = new THREE.Group();
    pivot.name = "OofJoint_" + limb.key;
    pivot.position.set(limb.pivot[0], limb.pivot[1], limb.pivot[2]);
    const mesh = makeMesh(limb.size, limb.offset);
    pivot.add(mesh);
    body.add(pivot);
    joints[limb.key] = pivot;
    meshes[limb.key] = mesh;
  }
  return { group, body, joints, meshes };
}

// §5.3 — the head's front face is a canvas texture; the other five slots share the head
// color, so a head recolor repaints this canvas's background too.
function buildFace() {
  const canvas = document.createElement("canvas");
  canvas.width = FACE_CANVAS_SIZE;
  canvas.height = FACE_CANVAS_SIZE;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return { ctx: canvas.getContext("2d"), texture, material: new THREE.MeshLambertMaterial({ map: texture }) };
}

// buildRig(scene, state) -> Rig (§5.1). `scene` may be null for an off-scene rig (the
// Avatar Editor preview builds its own scene and adds the group itself).
export function buildRig(scene, state) {
  const { group, joints, meshes } = buildSkeleton();
  const { ctx: faceCtx, texture: faceTexture, material: faceMaterial } = buildFace();

  const anchors = {
    hat: makeAnchor("HatAnchor", HAT_ANCHOR),
    gear: makeAnchor("GearAnchor", GEAR_ANCHOR),
    shirt: makeAnchor("ShirtAnchor", SHIRT_ANCHOR),
    pants: makeAnchor("PantsAnchor", PANTS_ANCHOR),
    // Head-mesh-local, at the head's centre: hair.js builds in head space. Its own anchor
    // (not the HatAnchor) so hats and hair never share a child list.
    hair: makeAnchor("HairAnchor", [0, 0, 0]),
    back: makeAnchor("BackAnchor", BACK_ANCHOR),
    pet: makeAnchor("PetAnchor", PET_OFFSET),
  };
  // Per-limb anchors for `limb`-routed clothing prims (pant legs). On the JOINTS, not
  // the meshes, so they inherit the walk swing.
  const limbAnchors = {
    leftLeg: makeAnchor("PantsLeftLegAnchor", [0, 0, 0]),
    rightLeg: makeAnchor("PantsRightLegAnchor", [0, 0, 0]),
  };
  meshes.head.add(anchors.hat);
  meshes.head.add(anchors.hair);
  joints.rightArm.add(anchors.gear);
  meshes.torso.add(anchors.shirt);
  meshes.torso.add(anchors.pants);
  meshes.torso.add(anchors.back);
  group.add(anchors.pet);
  joints.leftLeg.add(limbAnchors.leftLeg);
  joints.rightLeg.add(limbAnchors.rightLeg);

  const rig = {
    group, joints, meshes, anchors,
    faceId: DEFAULT_FACE_ID,     // the id currently PAINTED (spec 05 §8's probe field)
    gearEquipped: false,         // read by the animator for §5.2 step 5's hold pose
    hairId: null,                // the hair style currently built (null = bald)
    hairTucked: false,           // true while a hat hides the crown of the hair
  };
  const animator = createAnimator(rig);

  let colors = null;             // last applied resolved limb colors
  let equipped = null;           // last applied equipped ids
  let flash = null;              // { faceId, remaining } while flashFace is running
  let attachTime = 0;            // sim seconds, drives §5.4 prim spin/bob/flicker

  function paint() {
    const wanted = flash ? flash.faceId : equipped.face;
    rig.faceId = paintFace(faceCtx, wanted, colors.head.color);
    faceTexture.needsUpdate = true;
  }

  function headMaterials(sideMaterial) {
    const slots = [sideMaterial, sideMaterial, sideMaterial, sideMaterial, sideMaterial, sideMaterial];
    slots[HEAD_FACE_SLOT] = faceMaterial;
    return slots;
  }

  function applyColors(next) {
    const headChanged = !colors || colors.head.color !== next.head.color
      || colors.head.material !== next.head.material;
    for (const key of LIMB_KEYS) {
      const prev = colors ? colors[key] : null;
      if (prev && prev.color === next[key].color && prev.material === next[key].material) continue;
      const mat = getMaterial(next[key].material, next[key].color, 0);
      meshes[key].material = key === "head" ? headMaterials(mat) : mat;
    }
    colors = next;
    return headChanged;
  }

  // §5.4 attachments. Lives here rather than in attachments.js (M2-T12's file) because
  // that module does not exist and the Catalog's three accessories are inside SLICE.md's
  // scope — without this, buying the Traffic Cone spends 75 of a starting 100 Oofbux and
  // changes nothing on the avatar. Moving these three functions into attachments.js
  // later is a file move, not a rewrite: they touch only `anchors`, never the rig
  // skeleton, the state or the item schema.
  const attached = { hat: null, gear: null, shirt: null, pants: null, back: null, pet: null }; // { group, prims: [{ mesh, base, spin, bob, flicker }] }
  // shirt/pants joined 2026-12-17 so the Ice Pants' frost glints can twinkle (flicker) —
  // a prim with no spin/bob/flicker costs one property check per step, nothing more.
  const ANIMATED_SLOTS = ["hat", "gear", "back", "pet", "shirt", "pants"]; // the slots whose prims spin/bob
  const petWorld = { x: 0, y: 0, z: 0, has: false };     // where the pet actually is

  // §5.5's two effect slots. An aura is parented to the rig, so it rides along; a trail
  // is world-space, because the whole point of a trail is that it stays where you were.
  const effects = { aura: null, trail: null };
  // The trail asks how fast we are going rather than reaching into physics for it —
  // measured off the rig root, which the controller has already moved this tick.
  const lastPos = { x: 0, y: 0, z: 0, has: false };
  let planarSpeed = 0;

  // The nine shapes of the 2026-09-25 engine pack (spec 03 §5.2a), reachable by an avatar
  // prim through the engine's own geometry cache. This is the fix for the trap that shipped
  // a `cone` in a hat before anyone noticed the two shape lists differed: there is ONE list
  // of shapes now, and an item naming any of these gets what an engine part of that name
  // gets. The engine builds them normalised to the unit box, so they are scaled by `size`
  // here, and the cache's geometry is CLONED first — buildAttachment disposes every prim
  // geometry it makes.
  const PACK_SHAPES = new Set([
    "wedge", "pyramid", "prism", "dome", "capsule", "ring", "star", "diamond", "tube",
  ]);

  function primGeometry(prim) {
    const size = Array.isArray(prim.size) ? prim.size : [1, 1, 1];
    const sx = size[0] || 0, sy = size[1] || 0, sz = size[2] || 0;
    if (PACK_SHAPES.has(prim.shape)) {
      const geom = getGeometry(prim.shape).clone();
      geom.scale(sx || 1, sy || 1, sz || 1);
      return geom;
    }
    switch (prim.shape) {
      // Segment counts are §5.4's: cylinder/cone 16 radial, sphere 12x8, torus 24x8.
      case "cylinder": return new THREE.CylinderGeometry(sx / 2, sx / 2, sy, 16);
      // `cone` predates the pack and keeps its own 16-segment builder, so every item that
      // already used it renders exactly as it did before.
      case "cone": return new THREE.ConeGeometry(sx / 2, sy, 16);
      case "sphere": return new THREE.SphereGeometry(sx / 2, 12, 8);
      // `torus` is the pre-pack name for a ring, and its size means [radius, tube, -]
      // rather than a box. Kept because avatars already wear it (hat_halo); a new item
      // should use `ring`, which follows the engine's size convention.
      case "torus": return new THREE.TorusGeometry(sx, sy, 8, 24);
      default: return new THREE.BoxGeometry(sx, sy, sz);
    }
  }

  function buildAttachment(item) {
    const prims = item && item.appearance && Array.isArray(item.appearance.prims)
      ? item.appearance.prims : null;
    if (!prims || !prims.length) return null;
    const group = new THREE.Group();
    group.name = "OofAttach_" + item.id;
    const legGroups = {}; // limbKey -> Group, created only when a prim routes there
    const records = [];
    for (const prim of prims) {
      const mesh = new THREE.Mesh(
        primGeometry(prim),
        getMaterial(prim.material || DEFAULT_MATERIAL, prim.color || "#ffffff", prim.transparency || 0)
      );
      const off = Array.isArray(prim.offset) ? prim.offset : [0, 0, 0];
      const rot = Array.isArray(prim.rotation) ? prim.rotation : [0, 0, 0];
      mesh.position.set(off[0] || 0, off[1] || 0, off[2] || 0);
      // §5.4: "torus lies flat, i.e. rotated so the ring is horizontal before
      // `rotation` applies" — THREE builds it in the XY plane, so tip it onto XZ first.
      const baseX = prim.shape === "torus" ? -Math.PI / 2 : 0;
      mesh.rotation.set(baseX + rot[0] * DEG, rot[1] * DEG, rot[2] * DEG);
      // `limb` routing (pants): the prim rides that leg's joint instead of the torso.
      if (prim.limb === "leftLeg" || prim.limb === "rightLeg") {
        if (!legGroups[prim.limb]) {
          legGroups[prim.limb] = new THREE.Group();
          legGroups[prim.limb].name = "OofAttach_" + item.id + "_" + prim.limb;
        }
        legGroups[prim.limb].add(mesh);
      } else {
        group.add(mesh);
      }
      records.push({
        mesh,
        baseY: mesh.position.y,
        spin: Number(prim.spin) || 0,
        bob: prim.bob && Number.isFinite(prim.bob.amp) ? prim.bob : null,
        flicker: prim.flicker && Number.isFinite(prim.flicker.amp) ? prim.flicker : null,
      });
    }
    return { group, legGroups, prims: records };
  }

  function clearAttachment(slot) {
    const current = attached[slot];
    if (!current) return;
    if (current.group.parent) current.group.parent.remove(current.group);
    for (const g of Object.values(current.legGroups || {})) {
      if (g.parent) g.parent.remove(g);
    }
    // Materials come from the engine's shared cache (see the getMaterial import) and
    // are never this rig's to dispose; the geometries are.
    for (const record of current.prims) record.mesh.geometry.dispose();
    attached[slot] = null;
  }

  function applySlot(slot, itemId) {
    const prevId = equipped ? equipped[slot] : null;
    if (attached[slot] && prevId === itemId) return;
    clearAttachment(slot);
    if (!itemId) return;
    const built = buildAttachment(getItem(itemId));
    if (!built) return;
    anchors[slot].add(built.group);
    for (const [limb, g] of Object.entries(built.legGroups || {})) {
      if (limbAnchors[limb]) limbAnchors[limb].add(g);
    }
    attached[slot] = built;
  }

  function applyAttachments(next) {
    applySlot("hat", next.hat);
    applySlot("gear", next.gear);
    applySlot("shirt", next.shirt);
    applySlot("pants", next.pants);
    applySlot("back", next.back);
    const hadPet = Boolean(attached.pet);
    applySlot("pet", next.pet);
    if (!hadPet) petWorld.has = false; // a pet just put on appears AT its spot, not from afar
    rig.gearEquipped = Boolean(next.gear);
  }

  // §5.4's prim animation, advanced on SIM time only (never wall clock).
  function stepAttachments(step) {
    if (!attached.hat && !attached.gear && !attached.back && !attached.pet && !attached.shirt && !attached.pants) return;
    attachTime += step;
    for (const slot of ANIMATED_SLOTS) {
      const current = attached[slot];
      if (!current) continue;
      for (const record of current.prims) {
        if (record.spin) record.mesh.rotation.y += record.spin * DEG * step;
        if (record.bob) {
          record.mesh.position.y = record.baseY
            + record.bob.amp * Math.sin(2 * Math.PI * (record.bob.hz || 0) * attachTime);
        }
        if (record.flicker) {
          record.mesh.scale.y = 1
            + record.flicker.amp * Math.sin(2 * Math.PI * (record.flicker.hz || 0) * attachTime);
        }
      }
    }
  }

  // §5.13 — the pet follows. Its world position chases the shoulder spot exponentially
  // (frame-rate independent), then is written back in ROOT-local terms, because the
  // anchor is the root's child. Scalars only: this runs for every rig every step.
  function stepPet(step) {
    if (!attached.pet) return;
    const yaw = group.rotation.y, s = group.scale.x || 1;
    const c = Math.cos(yaw), sn = Math.sin(yaw);
    const tx = group.position.x + (PET_OFFSET[0] * c + PET_OFFSET[2] * sn) * s;
    const ty = group.position.y + PET_OFFSET[1] * s;
    const tz = group.position.z + (-PET_OFFSET[0] * sn + PET_OFFSET[2] * c) * s;
    const dx = tx - petWorld.x, dy = ty - petWorld.y, dz = tz - petWorld.z;
    if (!petWorld.has || dx * dx + dy * dy + dz * dz > PET_SNAP * PET_SNAP) {
      petWorld.x = tx; petWorld.y = ty; petWorld.z = tz; petWorld.has = true;
    } else {
      const k = 1 - Math.exp(-PET_FOLLOW * step);
      petWorld.x += dx * k; petWorld.y += dy * k; petWorld.z += dz * k;
    }
    const wx = (petWorld.x - group.position.x) / s, wz = (petWorld.z - group.position.z) / s;
    anchors.pet.position.set(
      wx * c - wz * sn,
      (petWorld.y - group.position.y) / s + PET_BOB * Math.sin(2 * Math.PI * PET_BOB_HZ * attachTime),
      wx * sn + wz * c
    );
  }

  // §5.5 — swap one effect slot. Effects are disposed and rebuilt on change rather than
  // reconfigured: the pools are sized from the spec, so a new spec is a new pool.
  function applyEffect(slot, itemId) {
    if (effects[slot]) {
      effects[slot].dispose();
      effects[slot] = null;
    }
    if (!itemId) return;
    const item = getItem(itemId);
    if (!item || !item.appearance) return;
    if (slot === "aura") {
      effects.aura = createAura(group, item.appearance);
      return;
    }
    // A trail needs a world-space parent. An off-scene rig (the Editor preview builds
    // its own scene) simply has nowhere to put one, and goes without.
    const world = group.parent;
    if (!world) return;
    effects.trail = createTrail(world, item.appearance, () => ({
      pos: [group.position.x, group.position.y, group.position.z],
      yaw: group.rotation.y,
      speed: planarSpeed,
    }));
  }

  // §5.12 hair: rebuilt only when the STYLE changes; a colour change recolours the
  // materials in place (the editor's hue slider fires on every drag step), and a hat
  // change only toggles the crown.
  let hair = null;
  function applyHair(next) {
    if (!next.hair) {
      if (hair) { hair.dispose(); hair = null; }
    } else if (!hair || hair.id !== next.hair) {
      if (hair) hair.dispose();
      hair = buildHair(next.hair, next.hairColor);
      if (hair) anchors.hair.add(hair.group);
    } else {
      hair.setColor(normalizeHairColor(next.hair, next.hairColor));
    }
    rig.hairId = hair ? hair.id : null;
    // Only a hat that actually DRAWS tucks the hair: a remote peer's unknown hat id
    // builds nothing, and must not shave the crown off a head with no hat on it.
    const hatItem = next.hat ? getItem(next.hat) : null;
    const hatShown = Boolean(hatItem && hatItem.type === "hat");
    rig.hairTucked = Boolean(hair) && hatShown && hairMode(next.hat) === "tucked";
    if (hair) hair.setTucked(rig.hairTucked);
  }

  // setState(avatarState) — §5.1: re-apply colors/face/hat/gear/aura/trail; idempotent,
  // and only what actually changed is rebuilt.
  function setState(avatarState) {
    const nextColors = readColors(avatarState);
    const nextEquipped = readEquipped(avatarState);
    const headChanged = applyColors(nextColors);
    const faceChanged = !equipped || equipped.face !== nextEquipped.face;
    const auraChanged = !equipped || equipped.aura !== nextEquipped.aura;
    const trailChanged = !equipped || equipped.trail !== nextEquipped.trail;
    // applyAttachments must run BEFORE `equipped` is replaced. applySlot decides whether
    // to rebuild by comparing the requested id against `equipped[slot]` — what is
    // currently ON the rig — so assigning first made every comparison "same id, already
    // attached" and it returned without doing anything. The visible bug (shipped until
    // 2026-09-25): the first hat you equipped appeared, and after that you could neither
    // SWAP it for another hat nor TAKE IT OFF without reloading the page — the same for
    // gear, shirts and pants. Found by equipping all 28 items in a row and counting the
    // meshes that actually reached the scene; scenario:avatar now does that too.
    applyAttachments(nextEquipped);
    applyHair(nextEquipped);
    equipped = nextEquipped;
    if (auraChanged) applyEffect("aura", nextEquipped.aura);
    if (trailChanged) applyEffect("trail", nextEquipped.trail);
    if (headChanged || faceChanged) paint();
  }

  function setAnimState(next) {
    animator.setAnimState(next);
  }

  function playEmote(name) {
    animator.playEmote(name);
  }

  // flashFace(faceId, seconds) — §5.3: paint now, revert to the equipped face after
  // `seconds` of SIM time (counted down in update); a second flash restarts the timer.
  function flashFace(faceId, seconds) {
    const s = Number.isFinite(seconds) && seconds > 0 ? seconds : AVATAR_TUNING.OOF_FACE_SECONDS;
    flash = { faceId, remaining: s };
    paint();
  }

  function update(dt) {
    const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
    animator.update(step);
    if (flash) {
      flash.remaining -= step;
      if (flash.remaining <= 0) {
        flash = null;
        paint();
      }
    }
    stepAttachments(step);
    stepPet(step);
    if (hair) hair.update(step);
    if (step > 0) {
      const dx = group.position.x - lastPos.x;
      const dz = group.position.z - lastPos.z;
      planarSpeed = lastPos.has ? Math.hypot(dx, dz) / step : 0;
      lastPos.x = group.position.x;
      lastPos.y = group.position.y;
      lastPos.z = group.position.z;
      lastPos.has = true;
    }
    if (effects.aura) effects.aura.update(step);
    if (effects.trail) effects.trail.update(step);
  }

  function dispose() {
    clearAttachment("hat");
    clearAttachment("gear");
    clearAttachment("shirt");
    clearAttachment("pants");
    clearAttachment("back");
    clearAttachment("pet");
    if (hair) { hair.dispose(); hair = null; }
    applyEffect("aura", null);
    applyEffect("trail", null);
    if (group.parent) group.parent.remove(group);
    for (const key of LIMB_KEYS) {
      const mesh = meshes[key];
      if (mesh && mesh.geometry) mesh.geometry.dispose();
    }
    faceTexture.dispose();
    faceMaterial.dispose();
  }

  rig.setState = setState;
  rig.setAnimState = setAnimState;
  rig.playEmote = playEmote;
  rig.flashFace = flashFace;
  rig.update = update;
  rig.dispose = dispose;

  // Joints are left at zero rotation: §5.1's table is the REST pose, and §7 criterion 1
  // measures the six mesh centres against it straight after buildRig. The first
  // update(dt) writes the live pose.
  setState(state);
  if (scene) scene.add(group);
  return rig;
}
