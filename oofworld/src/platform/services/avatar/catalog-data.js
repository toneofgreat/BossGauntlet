// The Catalog tables — spec 05 §3 (item schema) and §5.8 (STARTER_CATALOG,
// PLACE_REWARDS) plus §5.7's free body swatches. Pure data and lookups: this file
// imports nothing, so spec 05 §8 can import it in Node and validate it field-by-field.

// §5.7 — the 24 free body colors, usable on any limb through setBodyColor.
export const BASE_SWATCHES = Object.freeze([
  "#f5cd30", "#e8a33d", "#e8641b", "#d94436", "#e0245e", "#b0305c", "#6b3fa0", "#4b56d2",
  "#2a67c9", "#35a3e0", "#35e0e0", "#2fbf9b", "#37a04c", "#7ac74f", "#c9d92e", "#f2f4fa",
  "#c7cdd9", "#9aa3b8", "#5c6478", "#2e3345", "#1b1b1b", "#8c5a3c", "#9b6a3f", "#d9b48f",
]);

// §5.7 — the "Classic Oof" palette: the default for every limb, and the preset the
// body_classic item applies. avatar.js reads it for §3.1's default state and for the
// "unowned premium swatch reverts to the default hex" rule.
export const DEFAULT_BODY_COLORS = Object.freeze({
  head: "#f5cd30",
  torso: "#2a67c9",
  leftArm: "#f5cd30",
  rightArm: "#f5cd30",
  leftLeg: "#37a04c",
  rightLeg: "#37a04c",
});

// §3.1 — the two items a fresh profile already owns (both price 0).
export const DEFAULT_OWNED = Object.freeze(["face_smile", "body_classic"]);

// The whole of spec 05 §5.8: 12 hats, 10 faces, 5 gear, the bodycolor set, 6 auras and
// 5 trails. Two rows sit outside §5.8 — body_slushie and body_chrome are designed skins
// added for the playable slice, under ids §5.8 does not use, so they collide with nothing.
//
// Reading notes for §5.8. A prim names its material only when it is not plastic. Its
// shorthand "cone h1.2 r0.5" means size [0.5, 1.2, 0.5] — the radius letter is the size
// ACROSS that axis, not half of it; §5.8 fixes that mapping with its own worked example.
//
// Face rows carry `ops: null` rather than a copy of §5.3's op lists. faces.js owns those
// lists and paintFace resolves them by id, so nothing reads this field: a second copy here
// would be dead weight free to drift out of step with the ones that actually paint. That
// is a deliberate deviation from §5.8's "appearance = the op lists in §5.3, verbatim".
export const STARTER_CATALOG = [
  // ---- faces -------------------------------------------------------------------
  // The default face. Its ops are §5.3's face_smile row; faces.js keeps the same table
  // for painting, since it must paint face_oof on death whether or not that row ships.
  {
    id: "face_smile",
    name: "Classic Smile",
    type: "face",
    price: 0,
    rarity: "common",
    grantOnly: false,
    sourcePlace: null,
    appearance: { ops: null },
  },

  // ---- bodycolor: the three skins ----------------------------------------------
  // Each is a whole-body colourway (a §3.5 preset) and they read as a set: head and
  // arms share one color, the torso a second, the legs a third.
  {
    id: "body_classic",
    name: "Classic Oof",
    type: "bodycolor",
    price: 0,
    rarity: "common",
    grantOnly: false,
    sourcePlace: null,
    appearance: {
      swatch: null,
      material: null,
      preset: {
        head: "#f5cd30",
        torso: "#2a67c9",
        leftArm: "#f5cd30",
        rightArm: "#f5cd30",
        leftLeg: "#37a04c",
        rightLeg: "#37a04c",
      },
    },
  },
  // The loud one: frozen-drink cyan on raspberry with lime legs. Every color is a §5.7
  // base swatch, so the same look is reachable limb-by-limb with setBodyColor — buying
  // the skin buys the arrangement, not the pigment.
  {
    id: "body_slushie",
    name: "Slushie Rush",
    type: "bodycolor",
    price: 300,
    rarity: "uncommon",
    grantOnly: false,
    sourcePlace: null,
    appearance: {
      swatch: null,
      material: null,
      preset: {
        head: "#35e0e0",
        torso: "#e0245e",
        leftArm: "#35e0e0",
        rightArm: "#35e0e0",
        leftLeg: "#c9d92e",
        rightLeg: "#c9d92e",
      },
    },
  },
  // The goal one: a bright chrome head over midnight plating. §3.5 hangs `material` off
  // `swatch`, not `preset`, so a whole-body colourway can only ever render as plastic —
  // the palette does the metallic reading on its own (reported as a spec defect).
  {
    id: "body_chrome",
    name: "Chrome Dome",
    type: "bodycolor",
    price: 1500,
    rarity: "epic",
    grantOnly: false,
    sourcePlace: null,
    appearance: {
      swatch: null,
      material: null,
      preset: {
        head: "#f2f4fa",
        torso: "#2e3345",
        leftArm: "#c7cdd9",
        rightArm: "#c7cdd9",
        leftLeg: "#5c6478",
        rightLeg: "#5c6478",
      },
    },
  },

  // ---- accessories: two hats and one gear ---------------------------------------
  // §5.8's rows verbatim: a cone anyone affords in a few minutes of play, a sword that
  // shows off the gear-hold pose, and a halo priced as a real goal.
  {
    id: "hat_cone",
    name: "Traffic Cone",
    type: "hat",
    price: 75,
    rarity: "common",
    grantOnly: false,
    sourcePlace: null,
    appearance: {
      prims: [
        { shape: "box", size: [1.15, 0.09, 1.15], offset: [0, 0.045, 0], rotation: [0, 0, 0],
          color: "#e8641b", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [1.15, 0.03, 1.15], offset: [0, 0.1, 0], rotation: [0, 0, 0],
          color: "#c44f12", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.52, 1.25, 0.52], offset: [0, 0.7, 0], rotation: [0, 0, 0],
          color: "#e8641b", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.4, 0.16, 0.4], offset: [0, 0.62, 0], rotation: [0, 0, 0],
          color: "#ffffff", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.3, 0.12, 0.3], offset: [0, 0.95, 0], rotation: [0, 0, 0],
          color: "#ffffff", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.12, 0.12, 0.12], offset: [0, 1.3, 0], rotation: [0, 0, 0],
          color: "#c44f12", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "prism", size: [0.1, 0.07, 0.1], offset: [0.45, 0.12, 0], rotation: [0, 0, 0],
          color: "#9aa3b8", material: "metal", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "prism", size: [0.1, 0.07, 0.1], offset: [0, 0.12, 0.45], rotation: [0, 0, 0],
          color: "#9aa3b8", material: "metal", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "prism", size: [0.1, 0.07, 0.1], offset: [-0.45, 0.12, 0], rotation: [0, 0, 0],
          color: "#9aa3b8", material: "metal", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "prism", size: [0.1, 0.07, 0.1], offset: [0, 0.12, -0.45], rotation: [0, 0, 0],
          color: "#9aa3b8", material: "metal", transparency: 0,
          spin: 0, bob: null, flicker: null },
      ],
      particles: null,
    },
  },
  {
    id: "gear_sword",
    name: "Wooden Sword",
    type: "gear",
    price: 150,
    rarity: "uncommon",
    grantOnly: false,
    sourcePlace: null,
    appearance: {
      prims: [
        { shape: "sphere", size: [0.3, 0.3, 0.3], offset: [0, -0.2, 0], rotation: [0, 0, 0],
          color: "#8c6a3f", material: "metal", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.16, 0.56, 0.16], offset: [0, 0.14, 0], rotation: [0, 0, 0],
          color: "#6b4423", material: "wood", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.19, 0.12, 0.19], offset: [0, 0, 0], rotation: [0, 0, 0],
          color: "#4a2f18", material: "wood", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.19, 0.12, 0.19], offset: [0, 0.28, 0], rotation: [0, 0, 0],
          color: "#4a2f18", material: "wood", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.98, 0.15, 0.22], offset: [0, 0.46, 0], rotation: [0, 0, 0],
          color: "#b98a4e", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.21, 0.21, 0.21], offset: [-0.49, 0.46, 0], rotation: [0, 0, 0],
          color: "#b98a4e", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.21, 0.21, 0.21], offset: [0.49, 0.46, 0], rotation: [0, 0, 0],
          color: "#b98a4e", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.22, 0.22, 0.22], offset: [0, 0.58, 0], rotation: [0, 0, 0],
          color: "#40c8ff", material: "neon", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.3, 2.3, 0.1], offset: [0, 1.68, 0], rotation: [0, 0, 0],
          color: "#d9b48f", material: "wood", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.1, 2, 0.12], offset: [0, 1.62, 0], rotation: [0, 0, 0],
          color: "#b08d68", material: "wood", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.3, 0.5, 0.3], offset: [0, 3.08, 0], rotation: [0, 0, 0],
          color: "#d9b48f", material: "wood", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "ring", size: [0.18, 0.18, 0.05], offset: [0, -0.42, 0], rotation: [0, 0, 0],
          color: "#8d6a3f", material: "metal", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "diamond", size: [0.1, 0.12, 0.1], offset: [0, -0.3, 0.09], rotation: [0, 0, 0],
          color: "#35e0e0", material: "glass", transparency: 0.25,
          spin: 0, bob: null, flicker: null },
        { shape: "prism", size: [0.13, 0.08, 0.13], offset: [0, -0.56, 0], rotation: [0, 0, 0],
          color: "#5c4630", material: "wood", transparency: 0,
          spin: 0, bob: null, flicker: null },
      ],
      particles: null,
    },
  },
  {
    id: "hat_halo",
    name: "Halo",
    type: "hat",
    price: 1200,
    rarity: "rare",
    grantOnly: false,
    sourcePlace: null,
    appearance: {
      prims: [
        { shape: "torus", size: [0.5, 0.08, 0], offset: [0, 0.35, 0], rotation: [0, 0, 0],
          color: "#f7c948", material: "neon", transparency: 0,
          spin: 0, bob: { amp: 0.05, hz: 0.5 }, flicker: null },
        { shape: "ring", size: [0.84, 0.84, 0.05], offset: [0, 0.35, 0], rotation: [90, 0, 0],
          color: "#fff4c8", material: "neon", transparency: 0.55,
          spin: 0, bob: { amp: 0.05, hz: 0.5 }, flicker: null },
        { shape: "ring", size: [1.04, 1.04, 0.04], offset: [0, 0.35, 0], rotation: [90, 0, 0],
          color: "#f7c948", material: "neon", transparency: 0.75,
          spin: 40, bob: { amp: 0.05, hz: 0.5 }, flicker: null },
        { shape: "star", size: [0.16, 0.16, 0.04], offset: [0.62, 0.35, 0], rotation: [0, 0, 0],
          color: "#fff8d8", material: "neon", transparency: 0.25,
          spin: 120, bob: { amp: 0.05, hz: 0.5 }, flicker: null },
        { shape: "star", size: [0.16, 0.16, 0.04], offset: [0.192, 0.35, 0.59], rotation: [0, 72, 0],
          color: "#fff8d8", material: "neon", transparency: 0.25,
          spin: 120, bob: { amp: 0.05, hz: 0.5 }, flicker: null },
        { shape: "star", size: [0.16, 0.16, 0.04], offset: [-0.502, 0.35, 0.364], rotation: [0, 144, 0],
          color: "#fff8d8", material: "neon", transparency: 0.25,
          spin: 120, bob: { amp: 0.05, hz: 0.5 }, flicker: null },
        { shape: "star", size: [0.16, 0.16, 0.04], offset: [-0.502, 0.35, -0.364], rotation: [0, 216, 0],
          color: "#fff8d8", material: "neon", transparency: 0.25,
          spin: 120, bob: { amp: 0.05, hz: 0.5 }, flicker: null },
        { shape: "star", size: [0.16, 0.16, 0.04], offset: [0.192, 0.35, -0.59], rotation: [0, 288, 0],
          color: "#fff8d8", material: "neon", transparency: 0.25,
          spin: 120, bob: { amp: 0.05, hz: 0.5 }, flicker: null },
        { shape: "sphere", size: [0.7, 0.24, 0.7], offset: [0, 0.34, 0], rotation: [0, 0, 0],
          color: "#fff4c8", material: "neon", transparency: 0.88,
          spin: 0, bob: { amp: 0.05, hz: 0.5 }, flicker: null },
      ],
      particles: null,
    },
  },

  // ---- faces: the other nine of §5.3, priced by §5.8 ---------------------------------
  {
    id: "face_grin", name: "Big Grin", type: "face",
    price: 50, rarity: "common", grantOnly: false, sourcePlace: null,
    appearance: { ops: null },
  },
  {
    id: "face_wink", name: "Wink", type: "face",
    price: 75, rarity: "common", grantOnly: false, sourcePlace: null,
    appearance: { ops: null },
  },
  {
    id: "face_sleepy", name: "Sleepy Eyes", type: "face",
    price: 80, rarity: "common", grantOnly: false, sourcePlace: null,
    appearance: { ops: null },
  },
  {
    id: "face_stern", name: "Stern Look", type: "face",
    price: 90, rarity: "common", grantOnly: false, sourcePlace: null,
    appearance: { ops: null },
  },
  {
    id: "face_surprised", name: "Surprised!", type: "face",
    price: 100, rarity: "uncommon", grantOnly: false, sourcePlace: null,
    appearance: { ops: null },
  },
  {
    id: "face_tongue", name: "Tongue Out", type: "face",
    price: 120, rarity: "uncommon", grantOnly: false, sourcePlace: null,
    appearance: { ops: null },
  },
  {
    id: "face_oof", name: "Permanent Oof", type: "face",
    price: 199, rarity: "uncommon", grantOnly: false, sourcePlace: null,
    appearance: { ops: null },
  },
  {
    id: "face_hearts", name: "Heart Eyes", type: "face",
    price: 300, rarity: "uncommon", grantOnly: false, sourcePlace: null,
    appearance: { ops: null },
  },
  {
    id: "face_money", name: "Money Eyes", type: "face",
    price: 750, rarity: "rare", grantOnly: false, sourcePlace: null,
    appearance: { ops: null },
  },

  // ---- hats: §5.8's remaining ten ----------------------------------------------------
  {
    id: "hat_party", name: "Party Hat", type: "hat",
    price: 40, rarity: "common", grantOnly: false, sourcePlace: null,
    appearance: {
      prims: [
        { shape: "cone", size: [0.48, 1.05, 0.48], offset: [0, 0.52, 0], rotation: [0, 0, 0],
          color: "#e0245e", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.4, 0.05, 0.4], offset: [0, 0.3, 0], rotation: [0, 0, 0],
          color: "#f7c948", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.3, 0.05, 0.3], offset: [0, 0.58, 0], rotation: [0, 0, 0],
          color: "#35e0e0", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.2, 0.05, 0.2], offset: [0, 0.82, 0], rotation: [0, 0, 0],
          color: "#f7c948", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.16, 0.16, 0.16], offset: [0, 1.1, 0], rotation: [0, 0, 0],
          color: "#f7c948", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "torus", size: [0.3, 0.035, 0], offset: [0, 0.03, 0], rotation: [0, 0, 0],
          color: "#35e0e0", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "diamond", size: [0.1, 0.12, 0.1], offset: [0.34, 0.16, 0], rotation: [0, 0, 0],
          color: "#35e0e0", material: "plastic", transparency: 0,
          spin: 90, bob: null, flicker: null },
        { shape: "diamond", size: [0.1, 0.12, 0.1], offset: [-0.17, 0.16, 0.294], rotation: [0, 120, 0],
          color: "#f7c948", material: "plastic", transparency: 0,
          spin: 90, bob: null, flicker: null },
        { shape: "diamond", size: [0.1, 0.12, 0.1], offset: [-0.17, 0.16, -0.294], rotation: [0, 240, 0],
          color: "#7ac74f", material: "plastic", transparency: 0,
          spin: 90, bob: null, flicker: null },
      ],
      particles: null,
    },
  },
  {
    id: "hat_beanie", name: "Beanie", type: "hat",
    price: 60, rarity: "common", grantOnly: false, sourcePlace: null,
    appearance: {
      prims: [
        { shape: "dome", size: [0.74, 0.46, 0.74], offset: [0, 0.02, 0], rotation: [0, 0, 0],
          color: "#4b56d2", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "torus", size: [0.64, 0.11, 0], offset: [0, 0.03, 0], rotation: [0, 0, 0],
          color: "#2e3345", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "torus", size: [0.62, 0.05, 0], offset: [0, 0.16, 0], rotation: [0, 0, 0],
          color: "#3d46a8", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "torus", size: [0.5, 0.04, 0], offset: [0, 0.3, 0], rotation: [0, 0, 0],
          color: "#3d46a8", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.2, 0.2, 0.2], offset: [0, 0.56, 0], rotation: [0, 0, 0],
          color: "#f2f4fa", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.1, 0.1, 0.1], offset: [0.07, 0.62, 0.05], rotation: [0, 0, 0],
          color: "#dfe3ee", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "dome", size: [0.26, 0.2, 0.2], offset: [-0.35, -0.02, 0], rotation: [0, 0, 90],
          color: "#4b56d2", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "dome", size: [0.26, 0.2, 0.2], offset: [0.35, -0.02, 0], rotation: [0, 0, -90],
          color: "#4b56d2", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
      ],
      particles: null,
    },
  },
  {
    id: "hat_cap", name: "Baseball Cap", type: "hat",
    price: 100, rarity: "uncommon", grantOnly: false, sourcePlace: null,
    appearance: {
      prims: [
        { shape: "dome", size: [0.72, 0.4, 0.72], offset: [0, 0, 0], rotation: [0, 0, 0],
          color: "#2a67c9", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.92, 0.07, 0.52], offset: [0, 0.04, -0.76], rotation: [0, 0, 0],
          color: "#2a67c9", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.88, 0.03, 0.46], offset: [0, 0.005, -0.74], rotation: [0, 0, 0],
          color: "#1b4a95", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.11, 0.11, 0.11], offset: [0, 0.42, 0], rotation: [0, 0, 0],
          color: "#f7c948", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "star", size: [0.24, 0.24, 0.05], offset: [0, 0.2, -0.34], rotation: [0, 0, 0],
          color: "#f7c948", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.03, 0.4, 0.36], offset: [-0.2, 0.18, 0.1], rotation: [0, 30, 0],
          color: "#1b4a95", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.03, 0.4, 0.36], offset: [0.2, 0.18, 0.1], rotation: [0, -30, 0],
          color: "#1b4a95", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.03, 0.4, 0.4], offset: [0, 0.2, 0], rotation: [0, 0, 0],
          color: "#1b4a95", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "torus", size: [0.3, 0.04, 0], offset: [0, 0.04, 0.3], rotation: [0, 0, 0],
          color: "#1b4a95", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
      ],
      particles: null,
    },
  },
  {
    id: "hat_antenna", name: "Alien Antenna", type: "hat",
    price: 150, rarity: "uncommon", grantOnly: false, sourcePlace: null,
    appearance: {
      prims: [
        { shape: "torus", size: [0.36, 0.06, 0], offset: [0, 0.06, 0], rotation: [0, 0, 0],
          color: "#5c6478", material: "metal", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.14, 0.12, 0.14], offset: [-0.25, 0.1, 0], rotation: [0, 0, 0],
          color: "#5c6478", material: "metal", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.14, 0.12, 0.14], offset: [0.25, 0.1, 0], rotation: [0, 0, 0],
          color: "#5c6478", material: "metal", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.045, 0.52, 0.045], offset: [-0.25, 0.28, 0], rotation: [0, 0, 15],
          color: "#9aa3b8", material: "metal", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.045, 0.52, 0.045], offset: [0.25, 0.28, 0], rotation: [0, 0, -15],
          color: "#9aa3b8", material: "metal", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.13, 0.13, 0.13], offset: [-0.39, 0.55, 0], rotation: [0, 0, 0],
          color: "#39ff6e", material: "neon", transparency: 0,
          spin: 0, bob: null, flicker: { amp: 0.4, hz: 2.5 } },
        { shape: "sphere", size: [0.13, 0.13, 0.13], offset: [0.39, 0.55, 0], rotation: [0, 0, 0],
          color: "#39ff6e", material: "neon", transparency: 0,
          spin: 0, bob: null, flicker: { amp: 0.4, hz: 3.1 } },
        { shape: "ring", size: [0.24, 0.24, 0.03], offset: [-0.39, 0.55, 0], rotation: [90, 0, 0],
          color: "#9fffc4", material: "neon", transparency: 0.5,
          spin: 180, bob: null, flicker: null },
        { shape: "ring", size: [0.24, 0.24, 0.03], offset: [0.39, 0.55, 0], rotation: [90, 0, 0],
          color: "#9fffc4", material: "neon", transparency: 0.5,
          spin: -180, bob: null, flicker: null },
        { shape: "capsule", size: [0.08, 0.16, 0.08], offset: [0, 0.18, -0.16], rotation: [0, 0, 0],
          color: "#39ff6e", material: "neon", transparency: 0.3,
          spin: 0, bob: null, flicker: null },
      ],
      particles: null,
    },
  },
  {
    id: "hat_tophat", name: "Top Hat", type: "hat",
    price: 250, rarity: "uncommon", grantOnly: false, sourcePlace: null,
    appearance: {
      prims: [
        { shape: "cylinder", size: [0.9, 0.07, 0.9], offset: [0, 0.035, 0], rotation: [0, 0, 0],
          color: "#1b1b1b", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "torus", size: [0.44, 0.05, 0], offset: [0, 0.07, 0], rotation: [0, 0, 0],
          color: "#111111", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.56, 0.92, 0.56], offset: [0, 0.54, 0], rotation: [0, 0, 0],
          color: "#1b1b1b", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.58, 0.14, 0.58], offset: [0, 0.22, 0], rotation: [0, 0, 0],
          color: "#d94436", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.59, 0.03, 0.59], offset: [0, 0.3, 0], rotation: [0, 0, 0],
          color: "#f7c948", material: "gold", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.54, 0.04, 0.54], offset: [0, 1, 0], rotation: [0, 0, 0],
          color: "#2e2e2e", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.13, 0.13, 0.05], offset: [0, 0.22, -0.3], rotation: [0, 0, 0],
          color: "#f7c948", material: "gold", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "diamond", size: [0.09, 0.11, 0.09], offset: [0, 0.22, -0.33], rotation: [0, 0, 0],
          color: "#35e0e0", material: "glass", transparency: 0.25,
          spin: 0, bob: null, flicker: null },
        { shape: "wedge", size: [0.06, 0.34, 0.16], offset: [0.24, 0.72, 0.16], rotation: [0, 30, 12],
          color: "#f2f4fa", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
      ],
      particles: null,
    },
  },
  {
    id: "hat_propeller", name: "Propeller Cap", type: "hat",
    price: 400, rarity: "uncommon", grantOnly: false, sourcePlace: null,
    appearance: {
      prims: [
        { shape: "dome", size: [0.72, 0.4, 0.72], offset: [0, 0, 0], rotation: [0, 0, 0],
          color: "#d94436", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.03, 0.42, 0.42], offset: [0, 0.2, 0], rotation: [0, 45, 0],
          color: "#a82f25", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.03, 0.42, 0.42], offset: [0, 0.2, 0], rotation: [0, -45, 0],
          color: "#a82f25", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.14, 0.08, 0.14], offset: [0, 0.4, 0], rotation: [0, 0, 0],
          color: "#9aa3b8", material: "metal", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.055, 0.26, 0.055], offset: [0, 0.5, 0], rotation: [0, 0, 0],
          color: "#9aa3b8", material: "metal", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.12, 0.12, 0.12], offset: [0, 0.63, 0], rotation: [0, 0, 0],
          color: "#f7c948", material: "metal", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.95, 0.04, 0.16], offset: [0, 0.6, 0], rotation: [0, 0, 0],
          color: "#f7c948", material: "plastic", transparency: 0,
          spin: 360, bob: null, flicker: null },
        { shape: "box", size: [0.95, 0.04, 0.16], offset: [0, 0.6, 0], rotation: [0, 90, 0],
          color: "#f2f4fa", material: "plastic", transparency: 0,
          spin: 360, bob: null, flicker: null },
        { shape: "box", size: [0.7, 0.03, 0.12], offset: [0, 0.66, 0], rotation: [0, 45, 0],
          color: "#f7c948", material: "plastic", transparency: 0,
          spin: 360, bob: null, flicker: null },
        { shape: "box", size: [0.7, 0.03, 0.12], offset: [0, 0.66, 0], rotation: [0, 135, 0],
          color: "#f2f4fa", material: "plastic", transparency: 0,
          spin: 360, bob: null, flicker: null },
      ],
      particles: null,
    },
  },
  {
    id: "hat_wizard", name: "Wizard Hat", type: "hat",
    price: 500, rarity: "rare", grantOnly: false, sourcePlace: null,
    appearance: {
      prims: [
        { shape: "cylinder", size: [0.95, 0.06, 0.95], offset: [0, 0.03, 0], rotation: [0, 0, 0],
          color: "#6b3fa0", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "torus", size: [0.47, 0.05, 0], offset: [0, 0.06, 0], rotation: [0, 0, 0],
          color: "#54317f", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.62, 1.55, 0.62], offset: [0, 0.84, 0], rotation: [0, 0, 0],
          color: "#6b3fa0", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.2, 0.3, 0.2], offset: [0.1, 1.68, 0.02], rotation: [0, 0, -22],
          color: "#54317f", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.47, 0.11, 0.47], offset: [0, 0.27, 0], rotation: [0, 0, 0],
          color: "#f7c948", material: "gold", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "diamond", size: [0.13, 0.16, 0.13], offset: [0, 0.28, -0.26], rotation: [0, 0, 0],
          color: "#35e0e0", material: "glass", transparency: 0.2,
          spin: 0, bob: null, flicker: null },
        { shape: "star", size: [0.2, 0.2, 0.04], offset: [0.16, 0.7, -0.24], rotation: [0, 0, 0],
          color: "#f7c948", material: "neon", transparency: 0,
          spin: 60, bob: null, flicker: null },
        { shape: "star", size: [0.15, 0.15, 0.04], offset: [-0.2, 1.05, -0.14], rotation: [0, 0, 0],
          color: "#fff4c8", material: "neon", transparency: 0,
          spin: -80, bob: null, flicker: null },
        { shape: "star", size: [0.12, 0.12, 0.04], offset: [0.13, 1.3, 0.1], rotation: [0, 0, 0],
          color: "#f7c948", material: "neon", transparency: 0,
          spin: 100, bob: null, flicker: null },
        { shape: "ring", size: [0.3, 0.3, 0.04], offset: [-0.17, 0.5, -0.2], rotation: [0, 0, 0],
          color: "#fff4c8", material: "neon", transparency: 0.4,
          spin: 50, bob: null, flicker: null },
      ],
      particles: null,
    },
  },
  {
    id: "hat_viking", name: "Viking Helm", type: "hat",
    price: 800, rarity: "rare", grantOnly: false, sourcePlace: null,
    appearance: {
      prims: [
        { shape: "dome", size: [0.76, 0.5, 0.76], offset: [0, 0.02, 0], rotation: [0, 0, 0],
          color: "#c7cdd9", material: "metal", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "torus", size: [0.66, 0.07, 0], offset: [0, 0.06, 0], rotation: [0, 0, 0],
          color: "#8d94a3", material: "metal", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.1, 0.42, 0.12], offset: [0, -0.06, -0.36], rotation: [0, 0, 0],
          color: "#c7cdd9", material: "metal", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.07, 0.36, 0.1], offset: [0, 0.26, 0], rotation: [0, 0, 0],
          color: "#8d94a3", material: "metal", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.08, 0.08, 0.08], offset: [0.66, 0.06, 0], rotation: [0, 0, 0],
          color: "#f2f4fa", material: "metal", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.08, 0.08, 0.08], offset: [0.33, 0.06, 0.572], rotation: [0, 0, 0],
          color: "#f2f4fa", material: "metal", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.08, 0.08, 0.08], offset: [-0.33, 0.06, 0.572], rotation: [0, 0, 0],
          color: "#f2f4fa", material: "metal", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.08, 0.08, 0.08], offset: [-0.66, 0.06, 0], rotation: [0, 0, 0],
          color: "#f2f4fa", material: "metal", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.08, 0.08, 0.08], offset: [-0.33, 0.06, -0.572], rotation: [0, 0, 0],
          color: "#f2f4fa", material: "metal", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.08, 0.08, 0.08], offset: [0.33, 0.06, -0.572], rotation: [0, 0, 0],
          color: "#f2f4fa", material: "metal", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.17, 0.5, 0.17], offset: [-0.68, 0.38, 0], rotation: [0, 0, 35],
          color: "#f2f4fa", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.17, 0.5, 0.17], offset: [0.68, 0.38, 0], rotation: [0, 0, -35],
          color: "#f2f4fa", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "ring", size: [0.22, 0.22, 0.05], offset: [-0.6, 0.24, 0], rotation: [0, 0, 35],
          color: "#8d6a3f", material: "metal", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "ring", size: [0.22, 0.22, 0.05], offset: [0.6, 0.24, 0], rotation: [0, 0, -35],
          color: "#8d6a3f", material: "metal", transparency: 0,
          spin: 0, bob: null, flicker: null },
      ],
      particles: null,
    },
  },
  {
    id: "hat_horns", name: "Devil Horns", type: "hat",
    price: 900, rarity: "rare", grantOnly: false, sourcePlace: null,
    appearance: {
      prims: [
        { shape: "torus", size: [0.4, 0.07, 0], offset: [0, 0.06, 0], rotation: [0, 0, 0],
          color: "#2e3345", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.17, 0.5, 0.17], offset: [-0.35, 0.24, 0], rotation: [0, 0, 25],
          color: "#d94436", material: "neon", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.17, 0.5, 0.17], offset: [0.35, 0.24, 0], rotation: [0, 0, -25],
          color: "#d94436", material: "neon", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "ring", size: [0.2, 0.2, 0.04], offset: [-0.31, 0.16, 0], rotation: [0, 0, 25],
          color: "#8f1f14", material: "neon", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "ring", size: [0.17, 0.17, 0.04], offset: [-0.37, 0.3, 0], rotation: [0, 0, 25],
          color: "#8f1f14", material: "neon", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "ring", size: [0.2, 0.2, 0.04], offset: [0.31, 0.16, 0], rotation: [0, 0, -25],
          color: "#8f1f14", material: "neon", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "ring", size: [0.17, 0.17, 0.04], offset: [0.37, 0.3, 0], rotation: [0, 0, -25],
          color: "#8f1f14", material: "neon", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.09, 0.09, 0.09], offset: [-0.44, 0.45, 0], rotation: [0, 0, 0],
          color: "#ffb199", material: "neon", transparency: 0,
          spin: 0, bob: null, flicker: { amp: 0.5, hz: 3 } },
        { shape: "sphere", size: [0.09, 0.09, 0.09], offset: [0.44, 0.45, 0], rotation: [0, 0, 0],
          color: "#ffb199", material: "neon", transparency: 0,
          spin: 0, bob: null, flicker: { amp: 0.5, hz: 2.3 } },
        { shape: "capsule", size: [0.1, 0.3, 0.1], offset: [0, 0.12, 0.3], rotation: [0, 0, 0],
          color: "#d94436", material: "neon", transparency: 0.4,
          spin: 0, bob: null, flicker: null },
      ],
      particles: null,
    },
  },
  {
    id: "hat_crown", name: "Crown", type: "hat",
    price: 5000, rarity: "legendary", grantOnly: false, sourcePlace: null,
    appearance: {
      prims: [
        { shape: "cylinder", size: [0.58, 0.36, 0.58], offset: [0, 0.18, 0], rotation: [0, 0, 0],
          color: "#f7c948", material: "gold", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.54, 0.3, 0.54], offset: [0, 0.18, 0], rotation: [0, 0, 0],
          color: "#6b3fa0", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "torus", size: [0.3, 0.05, 0], offset: [0, 0.03, 0], rotation: [0, 0, 0],
          color: "#e0b53a", material: "gold", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "torus", size: [0.3, 0.05, 0], offset: [0, 0.34, 0], rotation: [0, 0, 0],
          color: "#e0b53a", material: "gold", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.14, 0.34, 0.14], offset: [0.42, 0.5, 0], rotation: [0, 0, 0],
          color: "#f7c948", material: "gold", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.14, 0.34, 0.14], offset: [0, 0.5, 0.42], rotation: [0, 0, 0],
          color: "#f7c948", material: "gold", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.14, 0.34, 0.14], offset: [-0.42, 0.5, 0], rotation: [0, 0, 0],
          color: "#f7c948", material: "gold", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.14, 0.34, 0.14], offset: [0, 0.5, -0.42], rotation: [0, 0, 0],
          color: "#f7c948", material: "gold", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.09, 0.09, 0.09], offset: [0.42, 0.62, 0], rotation: [0, 0, 0],
          color: "#f2f4fa", material: "metal", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.09, 0.09, 0.09], offset: [0, 0.62, 0.42], rotation: [0, 0, 0],
          color: "#f2f4fa", material: "metal", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.09, 0.09, 0.09], offset: [-0.42, 0.62, 0], rotation: [0, 0, 0],
          color: "#f2f4fa", material: "metal", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.09, 0.09, 0.09], offset: [0, 0.62, -0.42], rotation: [0, 0, 0],
          color: "#f2f4fa", material: "metal", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "diamond", size: [0.16, 0.2, 0.16], offset: [0, 0.22, -0.32], rotation: [0, 0, 0],
          color: "#e0245e", material: "glass", transparency: 0.2,
          spin: 0, bob: null, flicker: null },
        { shape: "diamond", size: [0.12, 0.15, 0.12], offset: [-0.3, 0.2, 0.2], rotation: [0, 0, 0],
          color: "#35e0e0", material: "glass", transparency: 0.2,
          spin: 0, bob: null, flicker: null },
        { shape: "diamond", size: [0.12, 0.15, 0.12], offset: [0.3, 0.2, 0.2], rotation: [0, 0, 0],
          color: "#4b56d2", material: "glass", transparency: 0.2,
          spin: 0, bob: null, flicker: null },
        { shape: "star", size: [0.18, 0.18, 0.05], offset: [0, 0.72, 0], rotation: [0, 0, 0],
          color: "#fff4c8", material: "neon", transparency: 0,
          spin: 70, bob: { amp: 0.03, hz: 0.7 }, flicker: null },
      ],
      particles: null,
    },
  },

  // ---- gear: §5.8's remaining four ---------------------------------------------------
  {
    id: "gear_balloon", name: "Balloon", type: "gear",
    price: 90, rarity: "common", grantOnly: false, sourcePlace: null,
    appearance: {
      prims: [
        { shape: "sphere", size: [1.9, 2.2, 1.9], offset: [0, 2.7, 0], rotation: [0, 0, 0],
          color: "#d94436", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.5, 0.55, 0.5], offset: [-0.42, 3.15, -0.36], rotation: [0, 0, 0],
          color: "#ffffff", material: "plastic", transparency: 0.45, spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.22, 0.24, 0.22], offset: [0.34, 3.3, -0.34], rotation: [0, 0, 0],
          color: "#ffffff", material: "plastic", transparency: 0.55, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.3, 0.34, 0.3], offset: [0, 1.5, 0], rotation: [180, 0, 0],
          color: "#b8382c", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.05, 0.56, 0.05], offset: [0, 1.12, 0], rotation: [0, 0, 0],
          color: "#e8ecf4", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.05, 0.56, 0.05], offset: [0.06, 0.58, 0], rotation: [0, 0, 8],
          color: "#e8ecf4", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.05, 0.5, 0.05], offset: [0.15, 0.08, 0], rotation: [0, 0, 15],
          color: "#e8ecf4", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.1, 0.42, 0.03], offset: [-0.11, 1.34, 0.06], rotation: [0, 0, -25],
          color: "#f7c948", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.1, 0.42, 0.03], offset: [0.13, 1.31, -0.06], rotation: [0, 0, 22],
          color: "#f7c948", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "star", size: [0.16, 0.16, 0.04], offset: [0.12, 0.95, 0.1], rotation: [0, 0, 0],
          color: "#fff4c8", material: "neon", transparency: 0.35,
          spin: 90, bob: null, flicker: null },
        { shape: "ring", size: [0.3, 0.3, 0.05], offset: [0, 0.62, 0], rotation: [90, 0, 0],
          color: "#ffffff", material: "neon", transparency: 0.7,
          spin: 0, bob: null, flicker: null },
      ],
      particles: null,
    },
  },
  {
    id: "gear_finger", name: "Foam Finger", type: "gear",
    price: 120, rarity: "uncommon", grantOnly: false, sourcePlace: null,
    appearance: {
      prims: [
        { shape: "box", size: [0.86, 0.92, 0.32], offset: [0, 0.52, 0], rotation: [0, 0, 0],
          color: "#d94436", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.34, 2.05, 0.3], offset: [-0.1, 2, 0], rotation: [0, 0, 0],
          color: "#d94436", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.35, 0.38, 0.31], offset: [-0.1, 3, 0], rotation: [0, 0, 0],
          color: "#d94436", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.3, 0.44, 0.3], offset: [0.3, 1.02, 0], rotation: [0, 0, 0],
          color: "#c33d31", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.3, 0.44, 0.3], offset: [0.3, 0.64, 0], rotation: [0, 0, 0],
          color: "#c33d31", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.28, 0.4, 0.28], offset: [0.3, 0.28, 0], rotation: [0, 0, 0],
          color: "#c33d31", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.26, 0.52, 0.26], offset: [-0.5, 0.56, 0], rotation: [0, 0, 25],
          color: "#c33d31", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.62, 0.44, 0.05], offset: [0, 0.64, 0.19], rotation: [0, 0, 0],
          color: "#ffffff", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.92, 0.17, 0.36], offset: [0, 0.06, 0], rotation: [0, 0, 0],
          color: "#1f3b8c", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "star", size: [0.3, 0.3, 0.06], offset: [0, 0.5, 0.12], rotation: [0, 0, 0],
          color: "#f7c948", material: "neon", transparency: 0,
          spin: 40, bob: null, flicker: null },
        { shape: "ring", size: [0.26, 0.26, 0.06], offset: [0, -0.24, 0], rotation: [0, 0, 0],
          color: "#f2f4fa", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
      ],
      particles: null,
    },
  },
  {
    id: "gear_torch", name: "Torch", type: "gear",
    price: 200, rarity: "uncommon", grantOnly: false, sourcePlace: null,
    appearance: {
      prims: [
        { shape: "cylinder", size: [0.2, 2, 0.2], offset: [0, 0.85, 0], rotation: [0, 0, 0],
          color: "#6b4423", material: "wood", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.24, 0.15, 0.24], offset: [0, 0.25, 0], rotation: [0, 0, 0],
          color: "#3b2412", material: "wood", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.24, 0.15, 0.24], offset: [0, 1.35, 0], rotation: [0, 0, 0],
          color: "#3b2412", material: "wood", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.27, 0.13, 0.27], offset: [0, -0.16, 0], rotation: [0, 0, 0],
          color: "#8c8c8c", material: "metal", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.64, 0.6, 0.64], offset: [0, 2.05, 0], rotation: [180, 0, 0],
          color: "#8c8c8c", material: "metal", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.6, 1.05, 0.6], offset: [0, 2.72, 0], rotation: [0, 0, 0],
          color: "#ff9a1f", material: "neon", transparency: 0, spin: 0, bob: null, flicker: {"min":0.7,"max":1,"hz":7} },
        { shape: "cone", size: [0.42, 0.78, 0.42], offset: [0, 2.88, 0], rotation: [0, 0, 0],
          color: "#ffd93d", material: "neon", transparency: 0, spin: 0, bob: null, flicker: {"min":0.6,"max":1,"hz":11} },
        { shape: "cone", size: [0.23, 0.46, 0.23], offset: [0, 3.08, 0], rotation: [0, 0, 0],
          color: "#ffffff", material: "neon", transparency: 0, spin: 0, bob: null, flicker: {"min":0.5,"max":1,"hz":15} },
        { shape: "sphere", size: [0.16, 0.16, 0.16], offset: [0, 3.5, 0], rotation: [0, 0, 0],
          color: "#ff6a1f", material: "neon", transparency: 0, spin: 0, bob: {"amp":0.12,"hz":1.6}, flicker: null },
        { shape: "ring", size: [0.26, 0.26, 0.06], offset: [0, 0.1, 0], rotation: [0, 0, 0],
          color: "#5c4630", material: "wood", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "capsule", size: [0.16, 0.3, 0.16], offset: [0, 0.56, 0], rotation: [0, 0, 0],
          color: "#ffd27f", material: "neon", transparency: 0.45,
          spin: 0, bob: null, flicker: { amp: 0.5, hz: 4 } },
        { shape: "prism", size: [0.2, 0.1, 0.2], offset: [0, 0.3, 0], rotation: [0, 0, 0],
          color: "#8d94a3", material: "metal", transparency: 0,
          spin: 0, bob: null, flicker: null },
      ],
      particles: {
        motion: "rise", rate: 3, colors: ["#ff8c1a","#d94436"], size: [0.1,0.02],
        lifetime: 0.6, radius: 0.05, speed: 0.8, height: 0.9,
      },
    },
  },
  {
    id: "gear_boombox", name: "Boombox", type: "gear",
    price: 2500, rarity: "epic", grantOnly: false, sourcePlace: null,
    appearance: {
      prims: [
        { shape: "box", size: [2.4, 1.3, 0.66], offset: [0, 0.9, 0], rotation: [0, 0, 0],
          color: "#2b2b30", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "box", size: [2.3, 1.12, 0.06], offset: [0, 0.9, 0.34], rotation: [0, 0, 0],
          color: "#3a3a42", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.76, 0.1, 0.76], offset: [-0.65, 0.85, 0.38], rotation: [90, 0, 0],
          color: "#17171b", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.76, 0.1, 0.76], offset: [0.65, 0.85, 0.38], rotation: [90, 0, 0],
          color: "#17171b", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.35, 0.13, 0.35], offset: [-0.65, 0.85, 0.43], rotation: [90, 0, 0],
          color: "#55555f", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.35, 0.13, 0.35], offset: [0.65, 0.85, 0.43], rotation: [90, 0, 0],
          color: "#55555f", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.64, 0.44, 0.06], offset: [0, 1.18, 0.37], rotation: [0, 0, 0],
          color: "#40c8ff", material: "glass", transparency: 0.35, spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.17, 0.17, 0.17], offset: [-0.19, 0.46, 0.39], rotation: [0, 0, 0],
          color: "#ff7a1a", material: "neon", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.17, 0.17, 0.17], offset: [0.19, 0.46, 0.39], rotation: [0, 0, 0],
          color: "#ff7a1a", material: "neon", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.1, 0.56, 0.1], offset: [-0.85, 1.76, 0], rotation: [0, 0, 0],
          color: "#9aa0a6", material: "metal", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.1, 0.56, 0.1], offset: [0.85, 1.76, 0], rotation: [0, 0, 0],
          color: "#9aa0a6", material: "metal", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "box", size: [1.86, 0.13, 0.13], offset: [0, 2.02, 0], rotation: [0, 0, 0],
          color: "#9aa0a6", material: "metal", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "ring", size: [0.26, 0.26, 0.06], offset: [-0.28, 0.02, 0.19], rotation: [0, 0, 0],
          color: "#1b1b1b", material: "metal", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "ring", size: [0.26, 0.26, 0.06], offset: [0.28, 0.02, 0.19], rotation: [0, 0, 0],
          color: "#1b1b1b", material: "metal", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "capsule", size: [0.07, 0.34, 0.07], offset: [0, 0.42, 0], rotation: [0, 0, 90],
          color: "#9aa3b8", material: "metal", transparency: 0,
          spin: 0, bob: null, flicker: null },
      ],
      particles: {
        motion: "rise", rate: 1, colors: ["#35e0e0"], size: [0.25,0.1],
        lifetime: 1.2, radius: 0.3, speed: 1, height: 0.8,
      },
    },
  },

  // ---- bodycolor: §5.8's five premium swatches ---------------------------------------
  {
    id: "body_ice", name: "Glacier", type: "bodycolor",
    price: 600, rarity: "rare", grantOnly: false, sourcePlace: null,
    appearance: { swatch: "#bfe8ff", material: "glass", preset: null },
  },
  {
    id: "body_neon", name: "Neon Slime", type: "bodycolor",
    price: 800, rarity: "rare", grantOnly: false, sourcePlace: null,
    appearance: { swatch: "#39ff6e", material: "neon", preset: null },
  },
  {
    id: "body_void", name: "Void Black", type: "bodycolor",
    price: 900, rarity: "rare", grantOnly: false, sourcePlace: null,
    appearance: { swatch: "#0c0c14", material: "metal", preset: null },
  },
  {
    id: "body_lava", name: "Magma", type: "bodycolor",
    price: 1200, rarity: "rare", grantOnly: false, sourcePlace: null,
    appearance: { swatch: "#ff5722", material: "lava", preset: null },
  },
  {
    id: "body_gold", name: "Golden Body", type: "bodycolor",
    price: 5000, rarity: "legendary", grantOnly: false, sourcePlace: null,
    appearance: { swatch: "#f7c948", material: "metal", preset: null },
  },
  {
    // Spec 26 §11: the Killstreak Garb — the shirt and the pants in one set. Shown in
    // the Catalog like everything else, but no price will ever buy it: only a 250 kill
    // streak on Battles' Killstreak blade grants it.
    id: "body_killstreak", name: "Killstreak Shirt & Pants", type: "bodycolor",
    price: 0, rarity: "legendary", grantOnly: true, sourcePlace: "Battles — a 250 killstreak",
    appearance: {
      swatch: null,
      material: "metal",
      preset: {
        head: "#f5cd30",
        torso: "#4a0f14",
        leftArm: "#1a1220",
        rightArm: "#1a1220",
        leftLeg: "#0a0710",
        rightLeg: "#0a0710",
      },
    },
  },

  // ---- auras (§3.6) — emitters that follow the avatar --------------------------------
  {
    id: "aura_ember", name: "Ember Aura", type: "aura",
    price: 600, rarity: "rare", grantOnly: false, sourcePlace: null,
    appearance: {
      motion: "rise", count: 0, rate: 8, colors: ["#ff8c1a","#d94436"], size: [0.15,0.05],
      lifetime: 1.4, radius: 1.2, speed: 1.2, height: 0.1, bob: 0, wobble: 0.1, sub: null,
    },
  },
  {
    id: "aura_frost", name: "Frost Ring", type: "aura",
    price: 600, rarity: "rare", grantOnly: false, sourcePlace: null,
    appearance: {
      motion: "orbit", count: 8, rate: 0, colors: ["#bfe8ff"], size: [0.18,0.18],
      lifetime: 0, radius: 1.6, speed: 90, height: 1.5, bob: 0.2, wobble: 0, sub: null,
    },
  },
  {
    id: "aura_toxic", name: "Toxic Bubbles", type: "aura",
    price: 800, rarity: "rare", grantOnly: false, sourcePlace: null,
    appearance: {
      motion: "rise", count: 0, rate: 6, colors: ["#39ff6e","#2fbf9b"], size: [0.2,0.08],
      lifetime: 1.6, radius: 1, speed: 0.9, height: 0.1, bob: 0, wobble: 0.25, sub: null,
    },
  },
  {
    id: "aura_sparkle", name: "Golden Sparkle", type: "aura",
    price: 2000, rarity: "epic", grantOnly: false, sourcePlace: null,
    appearance: {
      motion: "twinkle", count: 16, rate: 12, colors: ["#f7c948","#ffffff"], size: [0.14,0.14],
      lifetime: 0.6, radius: 1.4, speed: 0, height: 1.2, bob: 0, wobble: 0, sub: null,
    },
  },
  {
    id: "aura_void", name: "Void Wisps", type: "aura",
    price: 3500, rarity: "epic", grantOnly: false, sourcePlace: null,
    appearance: {
      motion: "orbit", count: 5, rate: 0, colors: ["#6b3fa0"], size: [0.35,0.35],
      lifetime: 0, radius: 1.5, speed: 140, height: 2.5, bob: 0.6, wobble: 0, sub: null,
    },
  },
  {
    id: "aura_storm", name: "Thunder Charge", type: "aura",
    price: 5000, rarity: "legendary", grantOnly: false, sourcePlace: null,
    appearance: {
      motion: "pulse", count: 10, rate: 0, colors: ["#9ad2ff"], size: [0.12,0.12],
      lifetime: 1.2, radius: 1.3, speed: 3, height: 0.3, bob: 0, wobble: 0,
      sub: {"motion":"orbit","count":6,"speed":240,"height":2.5,"radius":1.3,"size":[0.12,0.12],"bob":0},
    },
  },

  // ---- five "very cool" auras (added 2026-09-13 for Speed's Void/Flash crates). The
  // last, Supernova, is the best in the whole Catalog — a pulsing core wrapped in a fast
  // rainbow orbit of a dozen bright motes. ----------------------------------------------
  {
    id: "aura_comet", name: "Comet Halo", type: "aura",
    price: 0, rarity: "rare", grantOnly: true, sourcePlace: "The Void crate",
    appearance: {
      motion: "orbit", count: 7, rate: 0, colors: ["#7af0ff", "#ffffff"], size: [0.3,0.3],
      lifetime: 0, radius: 1.7, speed: 220, height: 2.4, bob: 0.4, wobble: 0, sub: null,
    },
  },
  {
    id: "aura_inferno", name: "Inferno", type: "aura",
    price: 0, rarity: "epic", grantOnly: true, sourcePlace: "The Void crate",
    appearance: {
      motion: "rise", count: 0, rate: 16, colors: ["#ff2a00", "#ff5a1f", "#ffd93d"], size: [0.32,0.32],
      lifetime: 1.1, radius: 1.2, speed: 4, height: 3.4, bob: 0, wobble: 0.35, sub: null,
    },
  },
  {
    id: "aura_galaxy", name: "Galaxy Swirl", type: "aura",
    price: 0, rarity: "legendary", grantOnly: true, sourcePlace: "The Void crate",
    appearance: {
      motion: "orbit", count: 11, rate: 0, colors: ["#6b3fa0", "#35a3e0", "#ff36c8"], size: [0.28,0.28],
      lifetime: 0, radius: 2.1, speed: 150, height: 2.6, bob: 0.7, wobble: 0, sub: null,
    },
  },
  {
    id: "aura_prism", name: "Prism Burst", type: "aura",
    price: 0, rarity: "legendary", grantOnly: true, sourcePlace: "The Flash crate",
    appearance: {
      motion: "twinkle", count: 16, rate: 14, colors: ["#ff0000", "#ff8c00", "#ffee00", "#3ddc84", "#35a3e0", "#6b3fa0", "#ff36c8"],
      size: [0.24,0.24], lifetime: 1.2, radius: 1.9, speed: 1.4, height: 2.5, bob: 0.3, wobble: 0, sub: null,
    },
  },
  {
    // The best aura in the game — a blinding many-coloured core inside a fast twin ring
    // of a dozen-plus bright motes. Crate-only (grantOnly): shown in the Catalog, never
    // for sale.
    id: "aura_supernova", name: "Supernova", type: "aura",
    price: 0, rarity: "legendary", grantOnly: true, sourcePlace: "The Flash crate",
    appearance: {
      motion: "pulse", count: 0, rate: 0, colors: ["#ffffff", "#ffd93d", "#ff8c00", "#7af0ff", "#ff36c8", "#3ddc84"],
      size: [0.18,0.18], lifetime: 1.3, radius: 2.1, speed: 3.2, height: 0.4, bob: 0, wobble: 0,
      rings: 3, core: true, coreSize: 1.5, coreHeight: 3.6, sub: null,
      subs: [
        {"motion":"orbit","spectrum":true,"count":16,"speed":260,"radius":2.4,"height":1.7,"size":[0.24,0.24],"bob":0.5},
        {"motion":"orbit","spectrum":true,"count":18,"speed":-330,"radius":2.15,"height":2.7,"size":[0.22,0.22],"bob":0.6},
        {"motion":"orbit","spectrum":true,"count":12,"speed":300,"radius":1.55,"height":3.5,"size":[0.26,0.26],"bob":0.5}
      ],
    },
  },
  {
    // Fireheart — a body wreathed in flame. Beating The Flash Zone Keeper drops it ~10%.
    id: "aura_fireheart", name: "Fireheart", type: "aura",
    price: 0, rarity: "epic", grantOnly: true, sourcePlace: "beating The Flash",
    appearance: {
      motion: "rise", count: 0, rate: 44, colors: ["#ff1e00", "#ffe24a"], size: [0.78, 0.04],
      lifetime: 1.1, radius: 1.6, speed: 7, height: 0.7, bob: 0, wobble: 0.65, sub: null,
    },
  },
  {
    // TIMEWARP — the rarest aura in the game (Flash Keeper, ~0.1%). A whole cosmos orbits
    // you: a shiny black hole wearing your character's face, a black disc breathing
    // forever, a thousand fast white motes, and a slow carousel of worlds, moons, suns,
    // black holes, homes, cars and mini-auras that ease into reversals. Rendered by the
    // bespoke `timewarp` motion in effects.js. Comes bundled with the Time Hammer.
    id: "aura_timewarp", name: "Timewarp", type: "aura",
    price: 0, rarity: "legendary", grantOnly: true, sourcePlace: "beating The Flash",
    appearance: {
      motion: "timewarp",
      colors: ["#ffffff", "#ffd93d", "#7af0ff", "#ff36c8", "#3ddc84", "#a05cff"],
    },
  },
  {
    // Spec 26 §11: the Killstreak Aura — the aura that outdoes every other aura in the
    // game COMBINED, rendered by the bespoke `killstreak` motion in effects.js: a tally
    // plaque that carves a new kill forever, a crown of six lunging obsidian blades,
    // twin counter-rotating ember rings, black shoulder smoke, a battle sigil underfoot
    // with rolling shockwaves, 1,200 motes, and red lightning on every surge. In the
    // Catalog for everyone to covet; granted only by holding a 250 kill streak on
    // Battles' Killstreak blade.
    id: "aura_killstreak", name: "Killstreak Aura", type: "aura",
    price: 0, rarity: "legendary", grantOnly: true, sourcePlace: "Battles — a 250 killstreak",
    appearance: {
      motion: "killstreak",
      colors: ["#ff2a2a", "#ff8c1a", "#ffd23a", "#fff1e8"],
    },
  },
  // ---- Speed Simulator's six BOSS auras (owner request 2026-12-15). Each boss awards
  // three, at its 1st, 3rd and 7th win: a classic crowd-favourite (a fire ring / a rainbow
  // ring), one as detailed as Killstreak, and one deliberately enormous (thousands of
  // streaks or stars, hundreds of instanced rocks) that trims itself on a slow machine.
  // All drawn by effects-boss.js; grant-only, never for sale. ------------------------------
  {
    id: "aura_nitroblaze", name: "Nitro Blaze", type: "aura",
    price: 0, rarity: "epic", grantOnly: true, sourcePlace: "Speed — beat Turbo Titan",
    appearance: { motion: "nitroblaze", colors: ["#ff6a1a", "#3aa0ff", "#ffe24a"] },
  },
  {
    id: "aura_grandprix", name: "Grand Prix", type: "aura",
    price: 0, rarity: "legendary", grantOnly: true, sourcePlace: "Speed — beat Turbo Titan 3 times",
    appearance: { motion: "grandprix", colors: ["#e02a2a", "#2f7fff", "#ffd93d", "#3ddc84"] },
  },
  {
    id: "aura_lightspeed", name: "Lightspeed Tunnel", type: "aura",
    price: 0, rarity: "legendary", grantOnly: true, sourcePlace: "Speed — beat Turbo Titan 7 times",
    appearance: { motion: "lightspeed", colors: ["#7af0ff", "#ffffff", "#ffb020"] },
  },
  {
    id: "aura_rainbowhalo", name: "Rainbow Halo", type: "aura",
    price: 0, rarity: "epic", grantOnly: true, sourcePlace: "Speed — beat Comet Colossus",
    appearance: { motion: "rainbowhalo", colors: ["#ff2a6d", "#ffe23a", "#3ddc84", "#35a3e0", "#a05cff"] },
  },
  {
    id: "aura_cometcrown", name: "Comet Crown", type: "aura",
    price: 0, rarity: "legendary", grantOnly: true, sourcePlace: "Speed — beat Comet Colossus 3 times",
    appearance: { motion: "cometcrown", colors: ["#7af0ff", "#ffffff", "#a05cff"] },
  },
  {
    id: "aura_cosmicstorm", name: "Cosmic Storm", type: "aura",
    price: 0, rarity: "legendary", grantOnly: true, sourcePlace: "Speed — beat Comet Colossus 7 times",
    appearance: { motion: "cosmicstorm", colors: ["#ff36c8", "#7af0ff", "#ffd93d", "#a05cff"] },
  },
  {
    // The Time Hammer — bundled with Timewarp (granted together by the 0.1% Flash drop).
    // A held gear item, plus a platform-wide "use" button (shell.js): swing it at the
    // nearest player in ANY Place to fling them into the void. 45-second cooldown.
    id: "gear_timehammer", name: "Time Hammer", type: "gear",
    price: 0, rarity: "legendary", grantOnly: true, sourcePlace: "beating The Flash",
    appearance: {
      prims: [
        { shape: "sphere", size: [0.3, 0.3, 0.3], offset: [0, -0.16, 0], rotation: [0, 0, 0], color: "#3a3f4a", material: "metal", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.17, 1.9, 0.17], offset: [0, 0.9, 0], rotation: [0, 0, 0], color: "#5a3a1a", material: "wood", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.22, 0.3, 0.22], offset: [0, 0.45, 0], rotation: [0, 0, 0], color: "#4a2f18", material: "wood", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.2, 0.42, 0.2], offset: [0, 1.9, 0], rotation: [0, 0, 0], color: "#6b7386", material: "metal", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.9, 0.72, 1.8], offset: [0, 2.2, 0], rotation: [0, 0, 0], color: "#8a93a6", material: "metal", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.38, 0.16, 0.38], offset: [0, 2.2, 0.9], rotation: [90, 0, 0], color: "#c7cdd9", material: "metal", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.38, 0.16, 0.38], offset: [0, 2.2, -0.9], rotation: [90, 0, 0], color: "#c7cdd9", material: "metal", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.5, 0.5, 0.14], offset: [0, 2.2, 0.95], rotation: [0, 0, 0], color: "#7af0ff", material: "neon", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.5, 0.5, 0.14], offset: [0, 2.2, -0.95], rotation: [0, 0, 0], color: "#7af0ff", material: "neon", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "ring", size: [0.44, 0.44, 0.07], offset: [0, 0.55, 0], rotation: [90, 0, 0],
          color: "#35e0e0", material: "neon", transparency: 0.4,
          spin: 70, bob: null, flicker: null },
        { shape: "star", size: [0.2, 0.2, 0.05], offset: [0, 0.55, 0.22], rotation: [0, 0, 0],
          color: "#fff4c8", material: "neon", transparency: 0,
          spin: -120, bob: null, flicker: null },
        { shape: "prism", size: [0.16, 0.12, 0.16], offset: [0, -0.5, 0], rotation: [0, 0, 0],
          color: "#5c6478", material: "metal", transparency: 0,
          spin: 0, bob: null, flicker: null },
      ],
      particles: null,
    },
  },

  // ---- trails (§3.7) — what you leave behind as you move -----------------------------
  {
    id: "trail_bubble", name: "Bubble Trail", type: "trail",
    price: 300, rarity: "uncommon", grantOnly: false, sourcePlace: null,
    appearance: {
      style: "particles", colors: ["#35a3e0"], width: 0, fade: 1, rate: 6, emberRate: 0,
    },
  },
  {
    id: "trail_neon", name: "Neon Streak", type: "trail",
    price: 450, rarity: "uncommon", grantOnly: false, sourcePlace: null,
    appearance: {
      style: "ribbon", colors: ["#35e0e0"], width: 0.6, fade: 0.5, rate: 0, emberRate: 0,
    },
  },
  {
    id: "trail_fire", name: "Fire Trail", type: "trail",
    price: 700, rarity: "rare", grantOnly: false, sourcePlace: null,
    appearance: {
      style: "ribbon", colors: ["#ff8c1a"], width: 0.7, fade: 0.5, rate: 0, emberRate: 4,
    },
  },
  {
    id: "trail_shadow", name: "Shadow Trail", type: "trail",
    price: 900, rarity: "rare", grantOnly: false, sourcePlace: null,
    appearance: {
      style: "ribbon", colors: ["#1b1b1b"], width: 1, fade: 0.8, rate: 0, emberRate: 0,
    },
  },
  {
    id: "trail_rainbow", name: "Rainbow Trail", type: "trail",
    price: 1000, rarity: "rare", grantOnly: false, sourcePlace: null,
    appearance: {
      style: "ribbon", colors: ["rainbow"], width: 0.8, fade: 0.7, rate: 0, emberRate: 0,
    },
  },
];

// §5.9 — Place-granted rewards. Ships EMPTY; each granting Place's own task appends its
// rows inside the marked region below (grantOnly: true, price: null, sourcePlace: its
// slug). This array is the ONLY thing a Place task may edit outside its own folder.
export const PLACE_REWARDS = [
  // region:place-rewards:start
  // Weight Lifting Simulator's 4 grant-only auras (spec 09 §3.7/§5.10 — spec 09 §9's
  // task L1's other deliverable). Field values are transcribed verbatim from
  // src/games/lifting/scripts/config.js's REWARD_AURAS, whose own comment names this
  // exact append; `appearance` is §3.6's aura schema, same shape as the STARTER_CATALOG
  // aura rows above. `trigger` (mega100k / spaceUnlocked / dumbbellMulti /
  // lavaUnlocked+gdstar) is config.js's own field for state.js to read when to call
  // grantItem — not part of the §3.2 catalog-item schema, so it is not repeated here.
  {
    id: "aura_swole", name: "Swole Aura", type: "aura",
    price: null, rarity: "rare", grantOnly: true, sourcePlace: "lifting",
    appearance: {
      motion: "rise", rate: 10, colors: ["#ff8c1a", "#d94436"],
      size: [0.18, 0.06], lifetime: 1.2, radius: 1.1, speed: 1.6,
      height: 0.1, wobble: 0.15,
    },
  },
  {
    id: "aura_tide", name: "Riptide Aura", type: "aura",
    price: null, rarity: "epic", grantOnly: true, sourcePlace: "lifting",
    appearance: {
      motion: "orbit", count: 7, colors: ["#35a3e0"],
      size: [0.25, 0.25], radius: 1.7, speed: 120, height: 1.8, bob: 0.5,
    },
  },
  {
    id: "aura_gravity", name: "Gravity Well", type: "aura",
    price: null, rarity: "epic", grantOnly: true, sourcePlace: "lifting",
    appearance: {
      motion: "pulse", count: 8, colors: ["#6b3fa0", "#0c0c14"],
      size: [0.2, 0.05], lifetime: 1.4, radius: 1.5, speed: 2.2, height: 0.3,
    },
  },
  {
    id: "aura_ascended", name: "Ascended Aura", type: "aura",
    price: null, rarity: "legendary", grantOnly: true, sourcePlace: "lifting",
    appearance: {
      motion: "twinkle", count: 20, rate: 16, colors: ["#f7c948", "#ffffff"],
      size: [0.16, 0.16], lifetime: 0.7, radius: 1.6,
    },
  },
  // ---- 2026-09-02: the obby prize and the troll crate ------------------------------
  //
  // All `grantOnly` with no price: none is for sale. The bunny suit is what beating all
  // 93 obby stages gives you; the other two only come out of the troll crate, at the
  // odds spec 21 §4 pins.
  //
  // The crate's rarest drop is NOT a new party hat — `hat_party` and `aura_sparkle`
  // already exist and are buyable. Adding a second Party Hat would have been a
  // duplicate nobody could tell apart, so the 1-in-4500 is a distinct legendary that
  // ARRIVES WITH the sparkle aura and the balloon, which is what was asked for.
  {
    id: "hat_bunny", name: "Bunny Suit", type: "hat",
    price: 0, rarity: "legendary", grantOnly: true, sourcePlace: "obby",
    appearance: {
      prims: [
        { shape: "box", size: [1.06,0.34,1.06], offset: [0,0.14,0], rotation: [0,0,0],
          color: "#f7f2ee", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.34,0.34,0.34], offset: [0,0.22,-0.52], rotation: [0,0,0],
          color: "#fff6f2", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.26,1.5,0.26], offset: [-0.3,0.92,0.04], rotation: [0,0,-11],
          color: "#f7f2ee", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.26,1.5,0.26], offset: [0.3,0.92,0.04], rotation: [0,0,11],
          color: "#f7f2ee", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.15,1.14,0.15], offset: [-0.31,0.94,-0.02], rotation: [0,0,-11],
          color: "#ffb7c8", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.15,1.14,0.15], offset: [0.31,0.94,-0.02], rotation: [0,0,11],
          color: "#ffb7c8", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "dome", size: [1.1, 0.26, 1.1], offset: [0, 0.3, 0], rotation: [0, 0, 0],
          color: "#f7f2ee", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.2, 0.2, 0.2], offset: [0, 0.2, 0.56], rotation: [0, 0, 0],
          color: "#fff6f2", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "ring", size: [0.34, 0.34, 0.06], offset: [-0.3, 1.6, 0.04], rotation: [0, 0, -11],
          color: "#ffb7c8", material: "plastic", transparency: 0.3,
          spin: 0, bob: null, flicker: null },
        { shape: "ring", size: [0.34, 0.34, 0.06], offset: [0.3, 1.6, 0.04], rotation: [0, 0, 11],
          color: "#ffb7c8", material: "plastic", transparency: 0.3,
          spin: 0, bob: null, flicker: null },
        { shape: "star", size: [0.18, 0.18, 0.05], offset: [0, 0.44, -0.5], rotation: [0, 0, 0],
          color: "#ffb7c8", material: "neon", transparency: 0,
          spin: 60, bob: null, flicker: null },
        { shape: "capsule", size: [0.14, 0.26, 0.14], offset: [0, 0.22, -0.66], rotation: [0, 0, 0],
          color: "#ffb7c8", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
      ],
      particles: null,
    },
  },
  // Clothing geometry note (2026-09-05): the torso is 2 x 2 x 1 and the rig FACES -Z,
  // so a shirt wrap is ~2.06 x 1.9 x 1.06 and a chest decal sits at z <= -0.53. Both
  // original shirts were ~1.06 wide with +z decals — entirely INSIDE the torso, and so
  // invisible on every avatar that ever won one. Rule 20:G2 now rejects that.
  {
    id: "shirt_striped", name: "Striped Shirt", type: "shirt",
    price: 0, rarity: "common", grantOnly: true, sourcePlace: null,
    appearance: {
      prims: [
        { shape: "box", size: [2.06,0.48,1.06], offset: [0,0.66,0], rotation: [0,0,0],
          color: "#e9edf5", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [2.07,0.48,1.07], offset: [0,0.18,0], rotation: [0,0,0],
          color: "#1f3b8c", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [2.06,0.48,1.06], offset: [0,-0.3,0], rotation: [0,0,0],
          color: "#e9edf5", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [2.07,0.48,1.07], offset: [0,-0.78,0], rotation: [0,0,0],
          color: "#1f3b8c", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [2.1,0.14,1.1], offset: [0,0.92,0], rotation: [0,0,0],
          color: "#c9d2e4", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [2.06, 0.16, 1.06], offset: [0, 0.9, 0], rotation: [0, 0, 0],
          color: "#f2f4fa", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "torus", size: [0.5, 0.06, 0], offset: [0, 1, 0], rotation: [0, 0, 0],
          color: "#d94436", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.3, 0.3, 1.08], offset: [0.9, 0.2, 0], rotation: [0, 0, 0],
          color: "#d94436", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.3, 0.3, 1.08], offset: [-0.9, 0.2, 0], rotation: [0, 0, 0],
          color: "#d94436", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
      ],
      particles: null,
    },
  },
  {
    id: "shirt_trollface", name: "Trollface Shirt", type: "shirt",
    price: 0, rarity: "uncommon", grantOnly: true, sourcePlace: null,
    appearance: {
      prims: [
        { shape: "box", size: [2.06,1.9,1.06], offset: [0,0,0], rotation: [0,0,0],
          color: "#f2f2f2", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [1.4,0.24,0.06], offset: [0,-0.42,-0.56], rotation: [0,0,0],
          color: "#141414", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.24,0.44,0.06], offset: [-0.72,-0.22,-0.56], rotation: [0,0,28],
          color: "#141414", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.24,0.44,0.06], offset: [0.72,-0.22,-0.56], rotation: [0,0,-28],
          color: "#141414", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.36,0.36,0.36], offset: [-0.45,0.42,-0.53], rotation: [0,0,0],
          color: "#141414", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.36,0.36,0.36], offset: [0.45,0.42,-0.53], rotation: [0,0,0],
          color: "#141414", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.85,0.1,0.06], offset: [0,0.78,-0.56], rotation: [0,0,0],
          color: "#141414", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [2.06, 0.14, 1.06], offset: [0, 0.92, 0], rotation: [0, 0, 0],
          color: "#f2f4fa", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "star", size: [0.3, 0.3, 0.06], offset: [-0.6, 0.55, 0.55], rotation: [0, 0, 0],
          color: "#f7c948", material: "neon", transparency: 0,
          spin: 50, bob: null, flicker: null },
        { shape: "ring", size: [0.26, 0.26, 0.06], offset: [0.68, 0.5, 0.54], rotation: [0, 0, 0],
          color: "#1b1b1b", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
      ],
      particles: null,
    },
  },
  {
    id: "shirt_tee_red", name: "Red Tee", type: "shirt",
    price: 150, rarity: "common", grantOnly: false, sourcePlace: null,
    appearance: {
      prims: [
        { shape: "box", size: [2.06,1.9,1.06], offset: [0,0,0], rotation: [0,0,0],
          color: "#d23b2f", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [2.1,0.16,1.1], offset: [0,0.9,0], rotation: [0,0,0],
          color: "#ffffff", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [2.08,0.14,1.08], offset: [0,-0.88,0], rotation: [0,0,0],
          color: "#b52f24", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.4,0.4,0.4], offset: [0,0.3,-0.52], rotation: [0,0,0],
          color: "#ffd93d", material: "neon", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [2.06, 0.15, 1.06], offset: [0, 0.9, 0], rotation: [0, 0, 0],
          color: "#f2f4fa", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.34, 0.34, 1.08], offset: [0.92, 0.3, 0], rotation: [0, 0, 0],
          color: "#d94436", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.34, 0.34, 1.08], offset: [-0.92, 0.3, 0], rotation: [0, 0, 0],
          color: "#d94436", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "star", size: [0.36, 0.36, 0.06], offset: [0, 0.25, 0.54], rotation: [0, 0, 0],
          color: "#f7c948", material: "neon", transparency: 0,
          spin: 0, bob: null, flicker: null },
      ],
      particles: null,
    },
  },
  {
    id: "shirt_hoodie", name: "Cozy Hoodie", type: "shirt",
    price: 400, rarity: "uncommon", grantOnly: false, sourcePlace: null,
    appearance: {
      prims: [
        { shape: "box", size: [2.06,1.9,1.06], offset: [0,0,0], rotation: [0,0,0],
          color: "#8a93a6", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [1.2,0.5,0.1], offset: [0,-0.55,-0.57], rotation: [0,0,0],
          color: "#767f92", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [1.6,0.7,0.5], offset: [0,0.95,0.35], rotation: [12,0,0],
          color: "#767f92", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.08,0.5,0.08], offset: [-0.3,0.55,-0.56], rotation: [0,0,0],
          color: "#f2f4f6", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.08,0.5,0.08], offset: [0.3,0.55,-0.56], rotation: [0,0,0],
          color: "#f2f4f6", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.08,1.7,0.06], offset: [0,0,-0.565], rotation: [0,0,0],
          color: "#5b6373", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "dome", size: [1.3, 0.5, 0.9], offset: [0, 1, -0.15], rotation: [180, 0, 0],
          color: "#5c6478", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "torus", size: [0.52, 0.09, 0], offset: [0, 0.92, 0.06], rotation: [0, 0, 0],
          color: "#3f4554", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "capsule", size: [0.09, 0.5, 0.09], offset: [-0.18, 0.72, 0.56], rotation: [0, 0, 0],
          color: "#f2f4fa", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "capsule", size: [0.09, 0.5, 0.09], offset: [0.18, 0.72, 0.56], rotation: [0, 0, 0],
          color: "#f2f4fa", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.7, 0.4, 0.1], offset: [0, -0.5, 0.54], rotation: [0, 0, 0],
          color: "#3f4554", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
      ],
      particles: null,
    },
  },
  {
    id: "shirt_suit", name: "Fancy Suit Top", type: "shirt",
    price: 900, rarity: "rare", grantOnly: false, sourcePlace: null,
    appearance: {
      prims: [
        { shape: "box", size: [2.06,1.9,1.06], offset: [0,0,0], rotation: [0,0,0],
          color: "#23262e", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.9,1.75,0.08], offset: [0,0,-0.545], rotation: [0,0,0],
          color: "#f5f6f8", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.34,1.1,0.1], offset: [0,-0.1,-0.56], rotation: [0,0,0],
          color: "#c81e2e", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.44,0.28,0.12], offset: [0,0.62,-0.57], rotation: [0,0,0],
          color: "#c81e2e", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.5,0.9,0.08], offset: [-0.62,0.45,-0.55], rotation: [0,0,18],
          color: "#171a20", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.5,0.9,0.08], offset: [0.62,0.45,-0.55], rotation: [0,0,-18],
          color: "#171a20", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.12,0.12,0.12], offset: [-0.62,-0.2,-0.55], rotation: [0,0,0],
          color: "#d9b44a", material: "metal", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.12,0.12,0.12], offset: [-0.62,-0.6,-0.55], rotation: [0,0,0],
          color: "#d9b44a", material: "metal", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [2.08, 0.14, 1.08], offset: [0, 0.92, 0], rotation: [0, 0, 0],
          color: "#f2f4fa", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "wedge", size: [0.5, 0.7, 0.16], offset: [-0.34, 0.5, 0.56], rotation: [0, 0, 10],
          color: "#1b1b1b", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "wedge", size: [0.5, 0.7, 0.16], offset: [0.34, 0.5, 0.56], rotation: [0, 0, -10],
          color: "#1b1b1b", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "diamond", size: [0.14, 0.18, 0.14], offset: [-0.5, 0.62, 0.6], rotation: [0, 0, 0],
          color: "#f7c948", material: "gold", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.22, 0.5, 0.1], offset: [0, 0.42, 0.56], rotation: [0, 0, 0],
          color: "#d94436", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
      ],
      particles: null,
    },
  },
  // Pants: default prims are torso-local (the hip band); a prim with
  // `limb: "leftLeg" | "rightLeg"` is leg-PIVOT-local (pivot at the hip, the leg
  // spanning y 0..-2 in a 1 x 2 x 1 box) and swings with the walk cycle.
  {
    id: "pants_jeans", name: "Blue Jeans", type: "pants",
    price: 150, rarity: "common", grantOnly: false, sourcePlace: null,
    appearance: {
      prims: [
        { shape: "box", size: [2.06,0.72,1.06], offset: [0,-0.66,0], rotation: [0,0,0],
          color: "#2c4f9c", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [2.1,0.16,1.1], offset: [0,-0.28,0], rotation: [0,0,0],
          color: "#6b4a2f", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [1.06,1.92,1.06], offset: [0,-0.98,0], rotation: [0,0,0],
          color: "#2c4f9c", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null, limb: "leftLeg" },
        { shape: "box", size: [1.06,1.92,1.06], offset: [0,-0.98,0], rotation: [0,0,0],
          color: "#2c4f9c", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null, limb: "rightLeg" },
        { shape: "box", size: [1.1,0.22,1.1], offset: [0,-1.86,0], rotation: [0,0,0],
          color: "#c9d2e4", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null, limb: "leftLeg" },
        { shape: "box", size: [1.1,0.22,1.1], offset: [0,-1.86,0], rotation: [0,0,0],
          color: "#c9d2e4", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null, limb: "rightLeg" },
        { shape: "torus", size: [0.45, 0.08, 0], offset: [0, -0.06, 0], rotation: [0, 0, 0],
          color: "#8d6a3f", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null, limb: "leftLeg" },
        { shape: "torus", size: [0.45, 0.08, 0], offset: [0, -0.06, 0], rotation: [0, 0, 0],
          color: "#8d6a3f", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null, limb: "rightLeg" },
        { shape: "box", size: [0.18, 0.18, 0.12], offset: [0.3, -0.5, 0.52], rotation: [0, 0, 0],
          color: "#f7c948", material: "gold", transparency: 0,
          spin: 0, bob: null, flicker: null, limb: "rightLeg" },
        { shape: "box", size: [1.06, 0.3, 1.06], offset: [0, -1.9, 0], rotation: [0, 0, 0],
          color: "#2a67c9", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null, limb: "leftLeg" },
        { shape: "box", size: [1.06, 0.3, 1.06], offset: [0, -1.9, 0], rotation: [0, 0, 0],
          color: "#2a67c9", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null, limb: "rightLeg" },
      ],
      particles: null,
    },
  },
  {
    id: "pants_ninja", name: "Shadow Pants", type: "pants",
    price: 400, rarity: "uncommon", grantOnly: false, sourcePlace: null,
    appearance: {
      prims: [
        { shape: "box", size: [2.06,0.72,1.06], offset: [0,-0.66,0], rotation: [0,0,0],
          color: "#1b1d24", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [2.1,0.16,1.1], offset: [0,-0.28,0], rotation: [0,0,0],
          color: "#c81e2e", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [1.06,1.92,1.06], offset: [0,-0.98,0], rotation: [0,0,0],
          color: "#1b1d24", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null, limb: "leftLeg" },
        { shape: "box", size: [1.06,1.92,1.06], offset: [0,-0.98,0], rotation: [0,0,0],
          color: "#1b1d24", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null, limb: "rightLeg" },
        { shape: "box", size: [1.12,0.34,1.12], offset: [0,-1.7,0], rotation: [0,0,0],
          color: "#3a3f4d", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null, limb: "leftLeg" },
        { shape: "box", size: [1.12,0.34,1.12], offset: [0,-1.7,0], rotation: [0,0,0],
          color: "#3a3f4d", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null, limb: "rightLeg" },
        { shape: "torus", size: [0.46, 0.07, 0], offset: [0, -0.1, 0], rotation: [0, 0, 0],
          color: "#1b1b1b", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null, limb: "leftLeg" },
        { shape: "torus", size: [0.46, 0.07, 0], offset: [0, -0.1, 0], rotation: [0, 0, 0],
          color: "#1b1b1b", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null, limb: "rightLeg" },
        { shape: "capsule", size: [0.16, 0.7, 0.16], offset: [0, -1, 0.54], rotation: [0, 0, 0],
          color: "#d94436", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null, limb: "leftLeg" },
        { shape: "capsule", size: [0.16, 0.7, 0.16], offset: [0, -1, 0.54], rotation: [0, 0, 0],
          color: "#d94436", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null, limb: "rightLeg" },
        { shape: "box", size: [1.08, 0.24, 1.08], offset: [0, -1.92, 0], rotation: [0, 0, 0],
          color: "#2e3345", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null, limb: "leftLeg" },
        { shape: "box", size: [1.08, 0.24, 1.08], offset: [0, -1.92, 0], rotation: [0, 0, 0],
          color: "#2e3345", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null, limb: "rightLeg" },
      ],
      particles: null,
    },
  },
  {
    id: "pants_gold", name: "Golden Greaves", type: "pants",
    price: 900, rarity: "rare", grantOnly: false, sourcePlace: null,
    appearance: {
      prims: [
        { shape: "box", size: [2.08,0.74,1.08], offset: [0,-0.66,0], rotation: [0,0,0],
          color: "#d9a622", material: "metal", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [2.12,0.18,1.12], offset: [0,-0.28,0], rotation: [0,0,0],
          color: "#8c6a12", material: "metal", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [1.08,1.92,1.08], offset: [0,-0.98,0], rotation: [0,0,0],
          color: "#d9a622", material: "metal", transparency: 0,
          spin: 0, bob: null, flicker: null, limb: "leftLeg" },
        { shape: "box", size: [1.08,1.92,1.08], offset: [0,-0.98,0], rotation: [0,0,0],
          color: "#d9a622", material: "metal", transparency: 0,
          spin: 0, bob: null, flicker: null, limb: "rightLeg" },
        { shape: "sphere", size: [0.5,0.5,0.5], offset: [0,-0.95,-0.4], rotation: [0,0,0],
          color: "#f0c94a", material: "neon", transparency: 0,
          spin: 0, bob: null, flicker: null, limb: "leftLeg" },
        { shape: "sphere", size: [0.5,0.5,0.5], offset: [0,-0.95,-0.4], rotation: [0,0,0],
          color: "#f0c94a", material: "neon", transparency: 0,
          spin: 0, bob: null, flicker: null, limb: "rightLeg" },
        { shape: "box", size: [1.14,0.26,1.14], offset: [0,-1.84,0], rotation: [0,0,0],
          color: "#8c6a12", material: "metal", transparency: 0,
          spin: 0, bob: null, flicker: null, limb: "leftLeg" },
        { shape: "box", size: [1.14,0.26,1.14], offset: [0,-1.84,0], rotation: [0,0,0],
          color: "#8c6a12", material: "metal", transparency: 0,
          spin: 0, bob: null, flicker: null, limb: "rightLeg" },
        { shape: "torus", size: [0.48, 0.09, 0], offset: [0, -0.08, 0], rotation: [0, 0, 0],
          color: "#f7c948", material: "gold", transparency: 0,
          spin: 0, bob: null, flicker: null, limb: "leftLeg" },
        { shape: "torus", size: [0.48, 0.09, 0], offset: [0, -0.08, 0], rotation: [0, 0, 0],
          color: "#f7c948", material: "gold", transparency: 0,
          spin: 0, bob: null, flicker: null, limb: "rightLeg" },
        { shape: "star", size: [0.3, 0.3, 0.06], offset: [0, -0.7, 0.55], rotation: [0, 0, 0],
          color: "#fff4c8", material: "neon", transparency: 0,
          spin: 0, bob: null, flicker: null, limb: "leftLeg" },
        { shape: "star", size: [0.3, 0.3, 0.06], offset: [0, -0.7, 0.55], rotation: [0, 0, 0],
          color: "#fff4c8", material: "neon", transparency: 0,
          spin: 0, bob: null, flicker: null, limb: "rightLeg" },
        { shape: "prism", size: [1.1, 0.26, 1.1], offset: [0, -1.95, 0], rotation: [0, 0, 0],
          color: "#e0b53a", material: "gold", transparency: 0,
          spin: 0, bob: null, flicker: null, limb: "leftLeg" },
        { shape: "prism", size: [1.1, 0.26, 1.1], offset: [0, -1.95, 0], rotation: [0, 0, 0],
          color: "#e0b53a", material: "gold", transparency: 0,
          spin: 0, bob: null, flicker: null, limb: "rightLeg" },
      ],
      particles: null,
    },
  },
  {
    id: "hat_trollcrown", name: "Troll Crown", type: "hat",
    price: 0, rarity: "legendary", grantOnly: true, sourcePlace: null,
    appearance: {
      prims: [
        { shape: "cylinder", size: [1,0.3,1], offset: [0,0.16,0], rotation: [0,0,0],
          color: "#ffd93d", material: "neon", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.9,1.5,0.9], offset: [0,1,0], rotation: [0,0,0],
          color: "#ff36c8", material: "neon", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.72,0.16,0.72], offset: [0,0.55,0], rotation: [0,0,0],
          color: "#ffffff", material: "neon", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.5,0.16,0.5], offset: [0,1,0], rotation: [0,0,0],
          color: "#3ddc84", material: "neon", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.3,0.16,0.3], offset: [0,1.4,0], rotation: [0,0,0],
          color: "#0f5cc2", material: "neon", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.4,0.4,0.4], offset: [0,1.9,0], rotation: [0,0,0],
          color: "#ffffff", material: "neon", transparency: 0,
          spin: 0, bob: {"amp":0.08,"hz":1.2}, flicker: null },
        { shape: "diamond", size: [0.16, 0.22, 0.16], offset: [0.46, 0.34, 0], rotation: [0, 0, 0],
          color: "#ff36c8", material: "neon", transparency: 0,
          spin: 80, bob: null, flicker: null },
        { shape: "diamond", size: [0.16, 0.22, 0.16], offset: [0.23, 0.34, 0.398], rotation: [0, 0, 0],
          color: "#ff36c8", material: "neon", transparency: 0,
          spin: 80, bob: null, flicker: null },
        { shape: "diamond", size: [0.16, 0.22, 0.16], offset: [-0.23, 0.34, 0.398], rotation: [0, 0, 0],
          color: "#ff36c8", material: "neon", transparency: 0,
          spin: 80, bob: null, flicker: null },
        { shape: "diamond", size: [0.16, 0.22, 0.16], offset: [-0.46, 0.34, 0], rotation: [0, 0, 0],
          color: "#ff36c8", material: "neon", transparency: 0,
          spin: 80, bob: null, flicker: null },
        { shape: "diamond", size: [0.16, 0.22, 0.16], offset: [-0.23, 0.34, -0.398], rotation: [0, 0, 0],
          color: "#ff36c8", material: "neon", transparency: 0,
          spin: 80, bob: null, flicker: null },
        { shape: "diamond", size: [0.16, 0.22, 0.16], offset: [0.23, 0.34, -0.398], rotation: [0, 0, 0],
          color: "#ff36c8", material: "neon", transparency: 0,
          spin: 80, bob: null, flicker: null },
        { shape: "ring", size: [1.3, 1.3, 0.06], offset: [0, 0.16, 0], rotation: [90, 0, 0],
          color: "#3ddc84", material: "neon", transparency: 0.45,
          spin: 60, bob: null, flicker: null },
        { shape: "ring", size: [0.9, 0.9, 0.05], offset: [0, 1.4, 0], rotation: [90, 0, 0],
          color: "#ffd93d", material: "neon", transparency: 0.45,
          spin: -90, bob: null, flicker: null },
        { shape: "star", size: [0.5, 0.5, 0.08], offset: [0, 2.3, 0], rotation: [0, 0, 0],
          color: "#ffffff", material: "neon", transparency: 0,
          spin: 120, bob: { amp: 0.06, hz: 0.6 }, flicker: null },
        { shape: "tube", size: [0.4, 0.5, 0.4], offset: [0, 1.65, 0], rotation: [0, 0, 0],
          color: "#0f5cc2", material: "neon", transparency: 0.35,
          spin: 0, bob: null, flicker: null },
      ],
      particles: null,
    },
  },
  // ---- 2026-09-28: Showdown's two hats and the champion wings (spec 25 §10.1, §13.2) --
  //
  // All three are grantOnly with price null, per §3.2's pairing rule: nothing here is for
  // sale in the Catalog. The hats are sold by Showdown's own kiosk, which calls
  // economy.spend(1000 | 10000, "showdown:hat_...") and only then grants the row with
  // grantItem(id, "showdown"), so the price lives in that Place's config.js and this file
  // holds the appearance alone. That is also why the three rows have to exist HERE:
  // grantItem answers { ok:false, reason:"unknown" } for a row that is missing, and that
  // object IS TRUTHY, so without them a Place testing the result loosely would take
  // 10,000 Oofbux and record a fedora that nobody is wearing.
  //
  // Showdown also reads ownership back with avatar.owns(id) so that an owned row is never
  // a BUY target twice. These ids are therefore load-bearing and may never be renamed: a
  // granted id is stored in the profile of every player who earned it.
  {
    // Absurdly heavy and entirely gold, which is the whole joke: a fat brim, a dark band
    // and a tall crown, every prim in the `gold` material so it catches light from any
    // angle, with one slow ring so it reads as a trophy rather than as a yellow box.
    id: "hat_golden", name: "Golden Hat", type: "hat",
    price: null, rarity: "legendary", grantOnly: true, sourcePlace: "showdown",
    appearance: {
      prims: [
        { shape: "cylinder", size: [1, 0.08, 1], offset: [0, 0.04, 0], rotation: [0, 0, 0],
          color: "#e0b53a", material: "gold", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "torus", size: [0.5, 0.06, 0], offset: [0, 0.08, 0], rotation: [0, 0, 0],
          color: "#f7c948", material: "gold", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.64, 0.62, 0.64], offset: [0, 0.39, 0], rotation: [0, 0, 0],
          color: "#f7c948", material: "gold", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.67, 0.14, 0.67], offset: [0, 0.2, 0], rotation: [0, 0, 0],
          color: "#8c6a12", material: "gold", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "dome", size: [0.66, 0.24, 0.66], offset: [0, 0.68, 0], rotation: [0, 0, 0],
          color: "#f7c948", material: "gold", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.3, 0.05, 0.3], offset: [0, 0.86, 0], rotation: [0, 0, 0],
          color: "#e0b53a", material: "gold", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.16, 0.16, 0.06], offset: [0, 0.2, -0.34], rotation: [0, 0, 0],
          color: "#8c6a12", material: "gold", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "diamond", size: [0.13, 0.17, 0.13], offset: [0, 0.2, -0.38], rotation: [0, 0, 0],
          color: "#f2f4fa", material: "glass", transparency: 0.2,
          spin: 0, bob: null, flicker: null },
        { shape: "star", size: [0.2, 0.2, 0.05], offset: [0, 0.95, 0], rotation: [0, 0, 0],
          color: "#fff4c8", material: "neon", transparency: 0,
          spin: 45, bob: { amp: 0.04, hz: 0.5 }, flicker: null },
        { shape: "ring", size: [1.18, 1.18, 0.05], offset: [0, 0.08, 0], rotation: [90, 0, 0],
          color: "#f7c948", material: "gold", transparency: 0.4,
          spin: 20, bob: null, flicker: null },
      ],
      particles: null,
    },
  },
  {
    // "Every colour at once, cycling slowly" is what the kiosk promises, and §3.3 cannot
    // animate a colour: a prim gets `spin`, `bob` and `flicker` and nothing else, and
    // `color` is one hex read once when the rig builds the item. So the rainbow is
    // AUTHORED rather than animated - seven hatband segments, one per colour, evenly
    // spaced around the crown - and the slow cycle is two counter-spinning rings, which is
    // motion the schema can actually express. The felt stays near-white so the seven read
    // as colours instead of as a smudge.
    //
    // Each segment sits at radius 0.33 with its own yaw, so its face is tangent to the
    // crown rather than flat on. The yaws are normalised into +/-180 because a box is
    // symmetric under a half turn: 154.3 draws the same segment -205.7 would.
    id: "hat_rainbow_fedora", name: "Rainbow Fedora", type: "hat",
    price: null, rarity: "legendary", grantOnly: true, sourcePlace: "showdown",
    appearance: {
      prims: [
        { shape: "cylinder", size: [1.18, 0.06, 1.18], offset: [0, 0.03, 0], rotation: [0, 0, 0],
          color: "#f2f4fa", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "torus", size: [0.59, 0.05, 0], offset: [0, 0.06, 0], rotation: [0, 0, 0],
          color: "#c7cdd9", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.68, 0.54, 0.68], offset: [0, 0.33, 0], rotation: [0, 0, 0],
          color: "#f2f4fa", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "dome", size: [0.68, 0.2, 0.68], offset: [0, 0.58, 0], rotation: [0, 0, 0],
          color: "#e9edf5", material: "plastic", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.26, 0.15, 0.1], offset: [0.33, 0.15, 0], rotation: [0, 0, 0],
          color: "#d94436", material: "neon", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.26, 0.15, 0.1], offset: [0.206, 0.15, 0.258], rotation: [0, -51.4, 0],
          color: "#e8641b", material: "neon", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.26, 0.15, 0.1], offset: [-0.073, 0.15, 0.322], rotation: [0, -102.9, 0],
          color: "#f7c948", material: "neon", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.26, 0.15, 0.1], offset: [-0.297, 0.15, 0.143], rotation: [0, -154.3, 0],
          color: "#3ddc84", material: "neon", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.26, 0.15, 0.1], offset: [-0.297, 0.15, -0.143], rotation: [0, 154.3, 0],
          color: "#35a3e0", material: "neon", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.26, 0.15, 0.1], offset: [-0.073, 0.15, -0.322], rotation: [0, 102.9, 0],
          color: "#4b56d2", material: "neon", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.26, 0.15, 0.1], offset: [0.206, 0.15, -0.258], rotation: [0, 51.4, 0],
          color: "#ff36c8", material: "neon", transparency: 0,
          spin: 0, bob: null, flicker: null },
        { shape: "ring", size: [1.34, 1.34, 0.05], offset: [0, 0.07, 0], rotation: [90, 0, 0],
          color: "#ff36c8", material: "neon", transparency: 0.45,
          spin: 24, bob: null, flicker: null },
        { shape: "ring", size: [0.96, 0.96, 0.05], offset: [0, 0.62, 0], rotation: [90, 0, 0],
          color: "#35e0e0", material: "neon", transparency: 0.45,
          spin: -18, bob: null, flicker: null },
        { shape: "star", size: [0.22, 0.22, 0.05], offset: [0, 0.16, -0.4], rotation: [0, 0, 0],
          color: "#ffffff", material: "neon", transparency: 0,
          spin: 60, bob: null, flicker: null },
      ],
      particles: null,
    },
  },
  {
    // The 1,000-win reward, and the only half of "fly in any game" that survives a Place
    // boundary: flight itself is Place-local (spec 25 §13.2), and this is the part that is
    // worn everywhere.
    //
    // It is an `aura`, and that is forced rather than preferred. EQUIP_SLOTS is closed to
    // face/hat/gear/aura/trail/shirt/pants and the rig builds exactly four accessory
    // anchors - hat on the head, gear on the right ARM, shirt and pants on the torso.
    // There is no back anchor, so a `wings` type would never equip or render at all, and a
    // `gear` type would strap the wings to a hand. An aura is drawn by effects.js around
    // the whole avatar and needs no new anchor.
    //
    // The id keeps a `wings_` prefix rather than the `aura_` one §3.3's table lists,
    // because spec 25 §13.2 and that Place's frozen config.js both pin the exact string
    // "wings_champion", and a granted id lives in the profile of everyone who earned it:
    // this row may be re-skinned forever but never renamed. It still matches §3.2's id
    // regex, and it is the one row in this file whose prefix is not its type.
    //
    // Shape, given that an aura is sprites and not geometry: two counter-sweeping arcs of
    // gold-white motes at shoulder and head height, which is where a wing is looked for
    // and which reads as a wingbeat from behind, over two slow ground rings and one
    // breathing core above the head. 26 sprites plus the core, well under the Supernova
    // aura's 46.
    id: "wings_champion", name: "Champion Wings", type: "aura",
    price: null, rarity: "legendary", grantOnly: true, sourcePlace: "showdown",
    appearance: {
      motion: "pulse", count: 0, rate: 0, colors: ["#fff4c8", "#f7c948", "#ffffff"],
      size: [0.22,0.22], lifetime: 1.8, radius: 1.5, speed: 2.2, height: 0.12, bob: 0, wobble: 0,
      rings: 2, core: true, coreSize: 0.85, coreHeight: 3.2, sub: null,
      subs: [
        {"motion":"orbit","spectrum":true,"count":14,"speed":-95,"radius":2,"height":2.6,"size":[0.3,0.3],"bob":0.45},
        {"motion":"orbit","spectrum":true,"count":12,"speed":115,"radius":1.6,"height":3.2,"size":[0.24,0.24],"bob":0.35}
      ],
    },
  },
  {
    // Spec 26 §14: Battles' REBIRTH 3 reward — the Grass Armor, top half. A moss-green
    // cuirass with a living core gem, leaf pauldrons that sprout real blades, and a bark belt.
    // `secret` hides the row from the editor until it is owned; `set` files it under the
    // editor's Grass tab as well as Shirts (spec 05 §5.13).
    id: "shirt_grass", name: "Grass Armor Top", type: "shirt",
    price: null, rarity: "legendary", grantOnly: true, sourcePlace: "Battles — rebirth 3",
    secret: true, set: "grass",
    appearance: {
      prims: [
        { shape: "box", size: [2.1, 2.06, 1.1], offset: [0, 0, 0], rotation: [0, 0, 0], color: "#2f8f4a", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "box", size: [1.5, 1.1, 0.12], offset: [0, 0.25, -0.58], rotation: [0, 0, 0], color: "#3ddc84", material: "metal", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.5, 0.5, 0.5], offset: [0, 0.3, -0.62], rotation: [0, 0, 0], color: "#eaff8a", material: "neon", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "dome", size: [0.95, 0.5, 1.15], offset: [-1.05, 1, 0], rotation: [0, 0, 0], color: "#1f6b34", material: "metal", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.22, 0.6, 0.22], offset: [-0.95, 1.5, -0.22], rotation: [0, 0, 0], color: "#8be04a", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.2, 0.75, 0.2], offset: [-1.15, 1.55, 0.05], rotation: [0, 0, 0], color: "#b6f26a", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.2, 0.5, 0.2], offset: [-0.9, 1.45, 0.28], rotation: [0, 0, 0], color: "#3ddc84", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.5, 0.12, 0.1], offset: [-0.45, -0.3, -0.58], rotation: [0, 0, -28], color: "#b6f26a", material: "neon", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "dome", size: [0.95, 0.5, 1.15], offset: [1.05, 1, 0], rotation: [0, 0, 0], color: "#1f6b34", material: "metal", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.22, 0.6, 0.22], offset: [0.95, 1.5, -0.22], rotation: [0, 0, 0], color: "#8be04a", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.2, 0.75, 0.2], offset: [1.15, 1.55, 0.05], rotation: [0, 0, 0], color: "#b6f26a", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.2, 0.5, 0.2], offset: [0.9, 1.45, 0.28], rotation: [0, 0, 0], color: "#3ddc84", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.5, 0.12, 0.1], offset: [0.45, -0.3, -0.58], rotation: [0, 0, 28], color: "#b6f26a", material: "neon", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "box", size: [2.14, 0.22, 1.14], offset: [0, -0.85, 0], rotation: [0, 0, 0], color: "#6b4423", material: "wood", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.3, 0.3, 0.3], offset: [0, -0.85, -0.6], rotation: [0, 0, 0], color: "#eaff8a", material: "neon", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.16, 1.9, 0.16], offset: [0, 0, 0.62], rotation: [0, 0, 22], color: "#6b4423", material: "wood", transparency: 0, spin: 0, bob: null, flicker: null },
      ],
      particles: null,
    },
  },
  {
    // Spec 26 §14: the Grass Armor's greaves (rebirth 3, granted with the top). The leg
    // prims ride the leg joints (`limb`), so the armour walks instead of standing rigid.
    id: "pants_grass", name: "Grass Armor Legs", type: "pants",
    price: null, rarity: "legendary", grantOnly: true, sourcePlace: "Battles — rebirth 3",
    secret: true, set: "grass",
    appearance: {
      prims: [
        { shape: "box", size: [2.08, 0.74, 1.08], offset: [0, -0.66, 0], rotation: [0, 0, 0], color: "#2f8f4a", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "box", size: [2.12, 0.16, 1.12], offset: [0, -0.3, 0], rotation: [0, 0, 0], color: "#6b4423", material: "wood", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "box", size: [1.08, 1.92, 1.08], offset: [0, -0.98, 0], rotation: [0, 0, 0], color: "#2f8f4a", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null, limb: "leftLeg" },
        { shape: "sphere", size: [0.5, 0.5, 0.5], offset: [0, -0.95, -0.4], rotation: [0, 0, 0], color: "#8be04a", material: "neon", transparency: 0, spin: 0, bob: null, flicker: null, limb: "leftLeg" },
        { shape: "box", size: [1.14, 0.3, 1.14], offset: [0, -1.84, 0], rotation: [0, 0, 0], color: "#6b4423", material: "wood", transparency: 0, spin: 0, bob: null, flicker: null, limb: "leftLeg" },
        { shape: "box", size: [0.6, 0.7, 0.1], offset: [0, -1.4, -0.56], rotation: [0, 0, 0], color: "#3ddc84", material: "metal", transparency: 0, spin: 0, bob: null, flicker: null, limb: "leftLeg" },
        { shape: "cone", size: [0.2, 0.5, 0.2], offset: [0.34, -1.5, -0.6], rotation: [0, 0, 0], color: "#b6f26a", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null, limb: "leftLeg" },
        { shape: "cone", size: [0.2, 0.4, 0.2], offset: [-0.34, -1.55, -0.6], rotation: [0, 0, 0], color: "#8be04a", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null, limb: "leftLeg" },
        { shape: "box", size: [1.08, 1.92, 1.08], offset: [0, -0.98, 0], rotation: [0, 0, 0], color: "#2f8f4a", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null, limb: "rightLeg" },
        { shape: "sphere", size: [0.5, 0.5, 0.5], offset: [0, -0.95, -0.4], rotation: [0, 0, 0], color: "#8be04a", material: "neon", transparency: 0, spin: 0, bob: null, flicker: null, limb: "rightLeg" },
        { shape: "box", size: [1.14, 0.3, 1.14], offset: [0, -1.84, 0], rotation: [0, 0, 0], color: "#6b4423", material: "wood", transparency: 0, spin: 0, bob: null, flicker: null, limb: "rightLeg" },
        { shape: "box", size: [0.6, 0.7, 0.1], offset: [0, -1.4, -0.56], rotation: [0, 0, 0], color: "#3ddc84", material: "metal", transparency: 0, spin: 0, bob: null, flicker: null, limb: "rightLeg" },
        { shape: "cone", size: [0.2, 0.5, 0.2], offset: [0.34, -1.5, -0.6], rotation: [0, 0, 0], color: "#b6f26a", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null, limb: "rightLeg" },
        { shape: "cone", size: [0.2, 0.4, 0.2], offset: [-0.34, -1.55, -0.6], rotation: [0, 0, 0], color: "#8be04a", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null, limb: "rightLeg" },
      ],
      particles: null,
    },
  },
  {
    // Spec 26 §14: Battles' REBIRTH 4 reward — the Grass God, the Catalog's first PET (type
    // `pet`, spec 05 §5.13): rig.js floats it over your shoulder and lets it lag behind you
    // in world space, so it visibly FOLLOWS. Pet-local space, face on +Z (the way the rig
    // root faces). While it is equipped, Battles grows grass where you walk and offers the
    // GRASS AWAKEN mech — the powers are that Place's, the pet is worn everywhere.
    id: "pet_grassgod", name: "Grass God", type: "pet",
    price: null, rarity: "legendary", grantOnly: true, sourcePlace: "Battles — rebirth 4",
    secret: true, set: "grass",
    appearance: {
      prims: [
        { shape: "sphere", size: [1.3, 1.3, 1.3], offset: [0, 0, 0], rotation: [0, 0, 0], color: "#3ddc84", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.9, 0.9, 0.9], offset: [0, 0.3, -0.05], rotation: [0, 0, 0], color: "#2f8f4a", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.2, 0.55, 0.2], offset: [0.3, 0.86, -0.05], rotation: [0, 0, 0], color: "#b6f26a", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.2, 0.69, 0.2], offset: [0.15, 0.86, 0.21], rotation: [0, 0, 0], color: "#8be04a", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.2, 0.83, 0.2], offset: [-0.15, 0.86, 0.21], rotation: [0, 0, 0], color: "#b6f26a", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.2, 0.55, 0.2], offset: [-0.3, 0.86, -0.05], rotation: [0, 0, 0], color: "#8be04a", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.2, 0.69, 0.2], offset: [-0.15, 0.86, -0.31], rotation: [0, 0, 0], color: "#b6f26a", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.2, 0.83, 0.2], offset: [0.15, 0.86, -0.31], rotation: [0, 0, 0], color: "#8be04a", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.24, 0.95, 0.24], offset: [0, 1, -0.05], rotation: [0, 0, 0], color: "#eaff8a", material: "neon", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.26, 0.26, 0.26], offset: [-0.27, 0.1, 0.56], rotation: [0, 0, 0], color: "#12141c", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.1, 0.1, 0.1], offset: [-0.3, 0.17, 0.66], rotation: [0, 0, 0], color: "#ffffff", material: "neon", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.18, 0.18, 0.18], offset: [-0.46, -0.1, 0.48], rotation: [0, 0, 0], color: "#ff9ecb", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.7, 0.34, 0.07], offset: [-0.9, 0.12, -0.1], rotation: [0, 0, -28], color: "#b6f26a", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.3, 0.3, 0.3], offset: [-0.34, -0.66, 0.1], rotation: [0, 0, 0], color: "#2f8f4a", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.26, 0.26, 0.26], offset: [0.27, 0.1, 0.56], rotation: [0, 0, 0], color: "#12141c", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.1, 0.1, 0.1], offset: [0.3, 0.17, 0.66], rotation: [0, 0, 0], color: "#ffffff", material: "neon", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.18, 0.18, 0.18], offset: [0.46, -0.1, 0.48], rotation: [0, 0, 0], color: "#ff9ecb", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.7, 0.34, 0.07], offset: [0.9, 0.12, -0.1], rotation: [0, 0, 28], color: "#b6f26a", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.3, 0.3, 0.3], offset: [0.34, -0.66, 0.1], rotation: [0, 0, 0], color: "#2f8f4a", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.3, 0.07, 0.06], offset: [0, -0.17, 0.63], rotation: [0, 0, 0], color: "#12141c", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "torus", size: [0.62, 0.06, 0], offset: [0, 1.55, 0], rotation: [0, 0, 0], color: "#eaff8a", material: "neon", transparency: 0, spin: 60, bob: { amp: 0.06, hz: 0.6 }, flicker: null },
      ],
      particles: null,
    },
  },
  {
    // Spec 26 §14: Battles' REBIRTH 5 reward — the Grass Hammer. Worn as gear anywhere;
    // in Battles it adds the SLAM button (leap, land, and whoever is under you turns to
    // grass — an infection that spreads by touch). Clears 20:G1's gear floor on its own.
    id: "gear_grasshammer", name: "Grass Hammer", type: "gear",
    price: null, rarity: "legendary", grantOnly: true, sourcePlace: "Battles — rebirth 5",
    secret: true, set: "grass",
    appearance: {
      prims: [
        { shape: "sphere", size: [0.32, 0.32, 0.32], offset: [0, -0.16, 0], rotation: [0, 0, 0], color: "#1f6b34", material: "metal", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.18, 2, 0.18], offset: [0, 0.95, 0], rotation: [0, 0, 0], color: "#6b4423", material: "wood", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.24, 0.3, 0.24], offset: [0, 0.45, 0], rotation: [0, 0, 0], color: "#4a2f18", material: "wood", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "box", size: [1, 0.8, 1.9], offset: [0, 2.3, 0], rotation: [0, 0, 0], color: "#2f8f4a", material: "metal", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "box", size: [1.06, 0.3, 1.5], offset: [0, 2.3, 0], rotation: [0, 0, 0], color: "#6b4423", material: "wood", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.9, 0.16, 0.9], offset: [0, 2.3, -0.98], rotation: [90, 0, 0], color: "#3ddc84", material: "metal", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.5, 0.5, 0.12], offset: [0, 2.3, -1.06], rotation: [0, 0, 0], color: "#eaff8a", material: "neon", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cylinder", size: [0.9, 0.16, 0.9], offset: [0, 2.3, 0.98], rotation: [90, 0, 0], color: "#3ddc84", material: "metal", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "box", size: [0.5, 0.5, 0.12], offset: [0, 2.3, 1.06], rotation: [0, 0, 0], color: "#eaff8a", material: "neon", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.2, 0.5, 0.2], offset: [-0.25, 2.9, -0.7], rotation: [0, 0, 0], color: "#b6f26a", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.2, 0.7, 0.2], offset: [0.25, 2.98, -0.35], rotation: [0, 0, 0], color: "#8be04a", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.2, 0.5, 0.2], offset: [-0.25, 2.9, 0], rotation: [0, 0, 0], color: "#b6f26a", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.2, 0.7, 0.2], offset: [0.25, 2.98, 0.35], rotation: [0, 0, 0], color: "#8be04a", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.2, 0.5, 0.2], offset: [-0.25, 2.9, 0.7], rotation: [0, 0, 0], color: "#b6f26a", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "torus", size: [0.3, 0.05, 0], offset: [0, 1.5, 0], rotation: [0, 0, 0], color: "#8be04a", material: "neon", transparency: 0, spin: 80, bob: null, flicker: null },
        { shape: "sphere", size: [0.2, 0.2, 0.2], offset: [0.28, 1.2, 0], rotation: [0, 0, 0], color: "#b6f26a", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
      ],
      particles: null,
    },
  },
  {
    // Spec 26 §14: Battles' REBIRTH 5 reward — the Grass Wings, the first item of type
    // `back` (spec 05 §5.13: a BackAnchor on the torso, which is what `wings_champion`
    // above had to be an aura for want of). Two fans of five leaf-feathers with glowing
    // ribs. In Battles they add ten seconds of free flight every two minutes.
    id: "back_grasswings", name: "Grass Wings", type: "back",
    price: null, rarity: "legendary", grantOnly: true, sourcePlace: "Battles — rebirth 5",
    secret: true, set: "grass",
    appearance: {
      prims: [
        { shape: "box", size: [0.5, 1, 0.2], offset: [0, 0.3, 0.6], rotation: [0, 0, 0], color: "#6b4423", material: "wood", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.32, 0.32, 0.32], offset: [0, 0.55, 0.74], rotation: [0, 0, 0], color: "#eaff8a", material: "neon", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "box", size: [2.3, 0.46, 0.08], offset: [-0.91, 1.33, 0.66], rotation: [0, 0, -58], color: "#3ddc84", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "box", size: [1.84, 0.07, 0.1], offset: [-0.91, 1.33, 0.7], rotation: [0, 0, -58], color: "#eaff8a", material: "neon", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "box", size: [2.1, 0.43, 0.08], offset: [-1.17, 0.94, 0.69], rotation: [0, 0, -34], color: "#8be04a", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "box", size: [1.68, 0.07, 0.1], offset: [-1.17, 0.94, 0.73], rotation: [0, 0, -34], color: "#eaff8a", material: "neon", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "box", size: [1.8, 0.4, 0.08], offset: [-1.19, 0.51, 0.72], rotation: [0, 0, -10], color: "#2f8f4a", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "box", size: [1.44, 0.07, 0.1], offset: [-1.19, 0.51, 0.76], rotation: [0, 0, -10], color: "#eaff8a", material: "neon", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "box", size: [1.4, 0.37, 0.08], offset: [-0.98, 0.18, 0.75], rotation: [0, 0, 14], color: "#b6f26a", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "box", size: [1, 0.34, 0.08], offset: [-0.7, 0.06, 0.78], rotation: [0, 0, 36], color: "#3ddc84", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "box", size: [2.3, 0.46, 0.08], offset: [0.91, 1.33, 0.66], rotation: [0, 0, 58], color: "#3ddc84", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "box", size: [1.84, 0.07, 0.1], offset: [0.91, 1.33, 0.7], rotation: [0, 0, 58], color: "#eaff8a", material: "neon", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "box", size: [2.1, 0.43, 0.08], offset: [1.17, 0.94, 0.69], rotation: [0, 0, 34], color: "#8be04a", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "box", size: [1.68, 0.07, 0.1], offset: [1.17, 0.94, 0.73], rotation: [0, 0, 34], color: "#eaff8a", material: "neon", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "box", size: [1.8, 0.4, 0.08], offset: [1.19, 0.51, 0.72], rotation: [0, 0, 10], color: "#2f8f4a", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "box", size: [1.44, 0.07, 0.1], offset: [1.19, 0.51, 0.76], rotation: [0, 0, 10], color: "#eaff8a", material: "neon", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "box", size: [1.4, 0.37, 0.08], offset: [0.98, 0.18, 0.75], rotation: [0, 0, -14], color: "#b6f26a", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "box", size: [1, 0.34, 0.08], offset: [0.7, 0.06, 0.78], rotation: [0, 0, -36], color: "#3ddc84", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
      ],
      particles: null,
    },
  },
  {
    // Spec 26 §14: the Grass Crown — the Catalog's only MYTHICAL. Granted once the Grass
    // Hammer's owner has turned ten fighters to grass through their own hammer (their slam
    // victims plus everyone the infection then spreads to). A wide leaf circlet that sits
    // OVER hair (hair.js HATS_OVER_HAIR), under a slow magenta star.
    id: "hat_grasscrown", name: "Grass Crown", type: "hat",
    price: null, rarity: "mythical", grantOnly: true, sourcePlace: "Battles — 10 grass infections",
    secret: true, set: "grass",
    appearance: {
      prims: [
        { shape: "torus", size: [0.74, 0.09, 0], offset: [0, 0.1, 0], rotation: [0, 0, 0], color: "#2f8f4a", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "torus", size: [0.74, 0.05, 0], offset: [0, 0.26, 0], rotation: [0, 0, 0], color: "#f7c948", material: "gold", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.26, 0.85, 0.26], offset: [0.74, 0.66, 0], rotation: [0, 0, 0], color: "#3ddc84", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.2, 0.2, 0.2], offset: [0.84, 0.18, 0], rotation: [0, 0, 0], color: "#eaff8a", material: "neon", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.26, 0.55, 0.26], offset: [0.52, 0.52, 0.52], rotation: [0, 0, 0], color: "#8be04a", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.26, 0.85, 0.26], offset: [0, 0.66, 0.74], rotation: [0, 0, 0], color: "#3ddc84", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.2, 0.2, 0.2], offset: [0, 0.18, 0.84], rotation: [0, 0, 0], color: "#ff4fd8", material: "neon", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.26, 0.55, 0.26], offset: [-0.52, 0.52, 0.52], rotation: [0, 0, 0], color: "#8be04a", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.26, 0.85, 0.26], offset: [-0.74, 0.66, 0], rotation: [0, 0, 0], color: "#3ddc84", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.2, 0.2, 0.2], offset: [-0.84, 0.18, 0], rotation: [0, 0, 0], color: "#eaff8a", material: "neon", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.26, 0.55, 0.26], offset: [-0.52, 0.52, -0.52], rotation: [0, 0, 0], color: "#8be04a", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.26, 0.85, 0.26], offset: [0, 0.66, -0.74], rotation: [0, 0, 0], color: "#3ddc84", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.2, 0.2, 0.2], offset: [0, 0.18, -0.84], rotation: [0, 0, 0], color: "#ff4fd8", material: "neon", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.26, 0.55, 0.26], offset: [0.52, 0.52, -0.52], rotation: [0, 0, 0], color: "#8be04a", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "ring", size: [2, 2, 0.05], offset: [0, 0.12, 0], rotation: [90, 0, 0], color: "#eaff8a", material: "neon", transparency: 0.55, spin: 0, bob: null, flicker: null },
        { shape: "star", size: [0.46, 0.46, 0.12], offset: [0, 1.5, 0], rotation: [0, 0, 0], color: "#ff4fd8", material: "neon", transparency: 0, spin: 90, bob: { amp: 0.08, hz: 0.5 }, flicker: null },
      ],
      particles: null,
    },
  },
  // ---- 2026-12-17: Oof's Mountains of Doom — one reward per level ---------------------
  //
  // Granted by that Place through avatar.grantItem(<id>, slug) when a level is beaten; never
  // for sale (grantOnly, price null). `rewardLabel` is what a LOCKED tile says in the editor
  // (spec 05 §5.15), so a player can see where each one comes from. Not `secret`: they are
  // meant to be seen and chased. The three auras are drawn by effects-doom.js.
  {
    // Level 1 (the easy mountain): a shirt of living turf — a grass-textured body under
    // tufts of real blades that lean out of it, with little flowers growing through.
    id: "shirt_grassy", name: "Grassy Shirt", type: "shirt",
    price: null, rarity: "rare", grantOnly: true, sourcePlace: "Oof's Mountains of Doom",
    rewardLabel: "🏔️ Mountains of Doom – Level 1 reward",
    appearance: {
      prims: [
        { shape: "box", size: [2.06,2.02,1.08], offset: [0,0,0], rotation: [0,0,0], color: "#3d8f35", material: "grass", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "box", size: [2.1,0.16,1.12], offset: [0,0.93,0], rotation: [0,0,0], color: "#2a6b25", material: "grass", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "box", size: [2.1,0.14,1.12], offset: [0,-0.93,0], rotation: [0,0,0], color: "#2f7a2a", material: "grass", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.17,0.55,0.17], offset: [-0.82,-0.62,-0.6], rotation: [-16,0,-10], color: "#5fc84a", material: "grass", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.17,0.55,0.17], offset: [-0.492,-0.54,-0.6], rotation: [-16,0,10], color: "#3ea83a", material: "grass", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.17,0.55,0.17], offset: [-0.164,-0.62,-0.6], rotation: [-16,0,-10], color: "#8be04a", material: "grass", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.17,0.55,0.17], offset: [0.164,-0.54,-0.6], rotation: [-16,0,10], color: "#4cb840", material: "grass", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.17,0.55,0.17], offset: [0.492,-0.62,-0.6], rotation: [-16,0,-10], color: "#5fc84a", material: "grass", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.17,0.55,0.17], offset: [0.82,-0.54,-0.6], rotation: [-16,0,10], color: "#3ea83a", material: "grass", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.17,0.45,0.17], offset: [-0.82,0.08,-0.6], rotation: [-12,0,-10], color: "#8be04a", material: "grass", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.17,0.45,0.17], offset: [-0.41,0.16,-0.6], rotation: [-12,0,10], color: "#4cb840", material: "grass", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.17,0.45,0.17], offset: [0,0.08,-0.6], rotation: [-12,0,-10], color: "#5fc84a", material: "grass", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.17,0.45,0.17], offset: [0.41,0.16,-0.6], rotation: [-12,0,10], color: "#3ea83a", material: "grass", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.17,0.45,0.17], offset: [0.82,0.08,-0.6], rotation: [-12,0,-10], color: "#8be04a", material: "grass", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.17,0.55,0.17], offset: [-0.82,-0.62,0.6], rotation: [16,0,-10], color: "#4cb840", material: "grass", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.17,0.55,0.17], offset: [-0.41,-0.54,0.6], rotation: [16,0,10], color: "#5fc84a", material: "grass", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.17,0.55,0.17], offset: [0,-0.62,0.6], rotation: [16,0,-10], color: "#3ea83a", material: "grass", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.17,0.55,0.17], offset: [0.41,-0.54,0.6], rotation: [16,0,10], color: "#8be04a", material: "grass", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.17,0.55,0.17], offset: [0.82,-0.62,0.6], rotation: [16,0,-10], color: "#4cb840", material: "grass", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.17,0.5,0.17], offset: [-1.08,-0.6,-0.2], rotation: [0,0,18], color: "#5fc84a", material: "grass", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.15,0.42,0.15], offset: [-1.08,-0.45,0.25], rotation: [0,0,14], color: "#3ea83a", material: "grass", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.17,0.5,0.17], offset: [1.08,-0.6,-0.2], rotation: [0,0,-18], color: "#8be04a", material: "grass", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.15,0.42,0.15], offset: [1.08,-0.45,0.25], rotation: [0,0,-14], color: "#4cb840", material: "grass", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "star", size: [0.36,0.36,0.06], offset: [-0.55,0.5,-0.57], rotation: [0,0,18], color: "#ff8ad8", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.13,0.13,0.13], offset: [-0.55,0.5,-0.61], rotation: [0,0,0], color: "#ffd23f", material: "neon", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "star", size: [0.36,0.36,0.06], offset: [0.52,0.32,-0.57], rotation: [0,0,18], color: "#ffffff", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.13,0.13,0.13], offset: [0.52,0.32,-0.61], rotation: [0,0,0], color: "#ffd23f", material: "neon", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "star", size: [0.36,0.36,0.06], offset: [0.05,-0.32,-0.57], rotation: [0,0,18], color: "#8fd3ff", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.13,0.13,0.13], offset: [0.05,-0.32,-0.61], rotation: [0,0,0], color: "#ffd23f", material: "neon", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "star", size: [0.36,0.36,0.06], offset: [-0.7,-0.2,-0.57], rotation: [0,0,18], color: "#ffd93d", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.13,0.13,0.13], offset: [-0.7,-0.2,-0.61], rotation: [0,0,0], color: "#ffd23f", material: "neon", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "star", size: [0.36,0.36,0.06], offset: [0.3,0.45,0.57], rotation: [0,0,18], color: "#ff8ad8", material: "plastic", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "sphere", size: [0.13,0.13,0.13], offset: [0.3,0.45,0.61], rotation: [0,0,0], color: "#ffd23f", material: "neon", transparency: 0, spin: 0, bob: null, flicker: null },
      ],
      particles: null,
    },
  },
  {
    // Level 2 (the pyramid in the foggy desert wind).
    id: "aura_desert_fog", name: "Desert Fog", type: "aura",
    price: null, rarity: "epic", grantOnly: true, sourcePlace: "Oof's Mountains of Doom",
    rewardLabel: "🏔️ Mountains of Doom – Level 2 reward",
    appearance: { motion: "desertfog", colors: ["#d9b27a", "#ffd79a", "#a8794a"] },
  },
  {
    // Level 3 (the ice mountain): translucent ice legs with crystal spikes, a frost cuff,
    // icicles off the belt and glints that twinkle (prim `flicker`).
    id: "pants_ice", name: "Ice Pants", type: "pants",
    price: null, rarity: "epic", grantOnly: true, sourcePlace: "Oof's Mountains of Doom",
    rewardLabel: "🏔️ Mountains of Doom – Level 3 reward",
    appearance: {
      prims: [
        { shape: "box", size: [2.08,0.72,1.08], offset: [0,-0.66,0], rotation: [0,0,0], color: "#a9e6ff", material: "ice", transparency: 0.22, spin: 0, bob: null, flicker: null },
        { shape: "box", size: [2.12,0.14,1.12], offset: [0,-0.3,0], rotation: [0,0,0], color: "#e8fbff", material: "glass", transparency: 0, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.1,0.34,0.1], offset: [-0.75,-0.48,-0.57], rotation: [180,0,0], color: "#dff7ff", material: "ice", transparency: 0.15, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.1,0.34,0.1], offset: [-0.25,-0.48,-0.57], rotation: [180,0,0], color: "#dff7ff", material: "ice", transparency: 0.15, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.1,0.34,0.1], offset: [0.25,-0.48,-0.57], rotation: [180,0,0], color: "#dff7ff", material: "ice", transparency: 0.15, spin: 0, bob: null, flicker: null },
        { shape: "cone", size: [0.1,0.34,0.1], offset: [0.75,-0.48,-0.57], rotation: [180,0,0], color: "#dff7ff", material: "ice", transparency: 0.15, spin: 0, bob: null, flicker: null },
        { shape: "star", size: [0.2,0.2,0.04], offset: [-0.55,-0.62,-0.56], rotation: [0,0,0], color: "#ffffff", material: "neon", transparency: 0, spin: 0, bob: null, flicker: {amp: 0.85, hz: 1.7} },
        { shape: "star", size: [0.16,0.16,0.04], offset: [0.6,-0.8,-0.56], rotation: [0,0,0], color: "#c8f4ff", material: "neon", transparency: 0, spin: 0, bob: null, flicker: {amp: 0.85, hz: 2.3} },
        { shape: "box", size: [1.08,1.92,1.08], offset: [0,-0.98,0], rotation: [0,0,0], color: "#9fdcff", material: "ice", transparency: 0.25, spin: 0, bob: null, flicker: null, limb: "leftLeg" },
        { shape: "box", size: [1.14,0.28,1.14], offset: [0,-1.86,0], rotation: [0,0,0], color: "#f4fbff", material: "snow", transparency: 0, spin: 0, bob: null, flicker: null, limb: "leftLeg" },
        { shape: "diamond", size: [0.24,0.46,0.24], offset: [0.56,-0.7,0], rotation: [0,0,-25], color: "#dff7ff", material: "ice", transparency: 0.1, spin: 0, bob: null, flicker: null, limb: "leftLeg" },
        { shape: "diamond", size: [0.2,0.36,0.2], offset: [0.56,-1.3,0.2], rotation: [0,0,-30], color: "#c8f0ff", material: "ice", transparency: 0.1, spin: 0, bob: null, flicker: null, limb: "leftLeg" },
        { shape: "diamond", size: [0.2,0.34,0.2], offset: [0,-1.15,-0.56], rotation: [-20,0,0], color: "#e8fbff", material: "ice", transparency: 0.1, spin: 0, bob: null, flicker: null, limb: "leftLeg" },
        { shape: "star", size: [0.18,0.18,0.04], offset: [-0.25,-0.55,-0.56], rotation: [0,0,0], color: "#ffffff", material: "neon", transparency: 0, spin: 0, bob: null, flicker: {amp: 0.9, hz: 1.9}, limb: "leftLeg" },
        { shape: "star", size: [0.14,0.14,0.04], offset: [0.28,-1.45,-0.56], rotation: [0,0,0], color: "#c8f4ff", material: "neon", transparency: 0, spin: 0, bob: null, flicker: {amp: 0.9, hz: 1.3}, limb: "leftLeg" },
        { shape: "box", size: [1.08,1.92,1.08], offset: [0,-0.98,0], rotation: [0,0,0], color: "#9fdcff", material: "ice", transparency: 0.25, spin: 0, bob: null, flicker: null, limb: "rightLeg" },
        { shape: "box", size: [1.14,0.28,1.14], offset: [0,-1.86,0], rotation: [0,0,0], color: "#f4fbff", material: "snow", transparency: 0, spin: 0, bob: null, flicker: null, limb: "rightLeg" },
        { shape: "diamond", size: [0.24,0.46,0.24], offset: [-0.56,-0.7,0], rotation: [0,0,25], color: "#dff7ff", material: "ice", transparency: 0.1, spin: 0, bob: null, flicker: null, limb: "rightLeg" },
        { shape: "diamond", size: [0.2,0.36,0.2], offset: [-0.56,-1.3,0.2], rotation: [0,0,30], color: "#c8f0ff", material: "ice", transparency: 0.1, spin: 0, bob: null, flicker: null, limb: "rightLeg" },
        { shape: "diamond", size: [0.2,0.34,0.2], offset: [0,-1.15,-0.56], rotation: [-20,0,0], color: "#e8fbff", material: "ice", transparency: 0.1, spin: 0, bob: null, flicker: null, limb: "rightLeg" },
        { shape: "star", size: [0.18,0.18,0.04], offset: [0.25,-0.55,-0.56], rotation: [0,0,0], color: "#ffffff", material: "neon", transparency: 0, spin: 0, bob: null, flicker: {amp: 0.9, hz: 2.6}, limb: "rightLeg" },
        { shape: "star", size: [0.14,0.14,0.04], offset: [-0.28,-1.45,-0.56], rotation: [0,0,0], color: "#c8f4ff", material: "neon", transparency: 0, spin: 0, bob: null, flicker: {amp: 0.9, hz: 2.1}, limb: "rightLeg" },
      ],
      particles: null,
    },
  },
  {
    // Level 4 (the volcano).
    id: "aura_meteors", name: "Falling Meteors", type: "aura",
    price: null, rarity: "legendary", grantOnly: true, sourcePlace: "Oof's Mountains of Doom",
    rewardLabel: "🏔️ Mountains of Doom – Level 4 reward",
    appearance: { motion: "meteors", colors: ["#ff6a1a", "#ffe48a", "#4a2412"] },
  },
  {
    // Level 5 (Mount Everest): a black CENSORED bar over the eyes and a pixelated mosaic
    // where the mouth should be. faces.js paints it (FACE_OPS.face_censored).
    id: "face_censored", name: "Censored Face", type: "face",
    price: null, rarity: "legendary", grantOnly: true, sourcePlace: "Oof's Mountains of Doom",
    rewardLabel: "🏔️ Mountains of Doom – Level 5 reward",
    appearance: { ops: null },
  },
  {
    // Level 6 (the unbelievable mountain): you levitate inside a rainbow light show, with
    // music of your choice (services/aura-music.js; only YOUR copy ever plays sound).
    id: "aura_insane_levitate", name: "Insane Levitation", type: "aura",
    price: null, rarity: "mythical", grantOnly: true, sourcePlace: "Oof's Mountains of Doom",
    rewardLabel: "🏔️ Mountains of Doom – Level 6 reward",
    appearance: { motion: "insanelevitate", colors: ["#ff36c8", "#7af0ff", "#ffd93d", "#3ddc84"] },
  },
  // region:place-rewards:end
];

// The Mountains of Doom ids, in level order — what the Place grants and what the smoke
// scenario equips. Exported so neither has to retype them.
export const DOOM_REWARD_IDS = Object.freeze([
  "shirt_grassy", "aura_desert_fog", "pants_ice", "aura_meteors", "face_censored", "aura_insane_levitate",
]);

function deepFreeze(value) {
  if (value === null || typeof value !== "object" || Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const key of Object.keys(value)) deepFreeze(value[key]);
  return value;
}

deepFreeze(STARTER_CATALOG);
deepFreeze(PLACE_REWARDS);

const BY_ID = new Map();
for (const item of [...STARTER_CATALOG, ...PLACE_REWARDS]) BY_ID.set(item.id, item);

// Unknown ids answer null everywhere — §3.1's load rules drop them rather than crash.
export function getItem(id) {
  return BY_ID.get(id) || null;
}

export function getAllItems() {
  return [...STARTER_CATALOG, ...PLACE_REWARDS];
}

export function getItemsByType(type) {
  return getAllItems().filter((item) => item.type === type);
}
