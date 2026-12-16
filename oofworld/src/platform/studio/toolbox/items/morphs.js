// src/platform/studio/toolbox/items/morphs.js — the four animal morph pads. Step on one to
// become that animal (step on the pad again, or press the HUD's "Be me again", to change
// back). Each animal moves its own way and has its own move:
//   cat       — quick and springy; SCRATCH (only if this place allows cats to scratch)
//   dog       — fast; BITE (only if allowed)
//   parrot    — flaps to fly while you hold jump; MIMIC (only if allowed): copies the
//               nearest player's look and repeats the last thing they said
//   alligator — very fast in a straight line but turns slowly; a one-shot BITE (only if
//               allowed)
// Every attack is a room message the VICTIM's own game checks against this place's
// settings before it does anything (runtime/attacks.js) — see ARCHITECTURE §9.

import { MORPH_FOOTPRINT, MORPH_ZONES, morphPadModel } from "../models/fixtures.js";
import { ANIMALS, buildAnimal } from "../models/animals.js";

const SETTING = { cat: "catScratch", dog: "dogBite", parrot: "parrotMimic", alligator: "gatorChomp" };
const SETTING_LABEL = {
  cat: ["Cats can scratch players", "A cat's scratch takes some health"],
  dog: ["Dogs can bite players", "A dog's bite takes more health than a scratch"],
  parrot: ["Parrots can mimic players", "A parrot copies someone's look and repeats what they said"],
  alligator: ["Alligators can one-shot bite", "An alligator's bite knocks a player out in one go"],
};

function morph(species, kind, order) {
  const a = ANIMALS[species];
  return {
    kind,
    label: a.label + " Morph",
    icon: a.icon,
    category: "Morphs",
    order,
    blurb: "Step on it to become a " + a.label.toLowerCase() + ".",
    footprint: MORPH_FOOTPRINT,
    color: a.color,
    fields: [
      { key: "cost", label: "Price (0 = free)", type: "int", default: 0, min: 0, max: 1000000000 },
      { key: "glow", label: "Pad glow", type: "color", default: a.color },
    ],
    settings: [{ key: SETTING[species], label: SETTING_LABEL[species][0], help: SETTING_LABEL[species][1], default: false }],
    model(config) {
      return {
        parts: morphPadModel(config.glow),
        three: (THREE) => {
          const v = buildAnimal(THREE, species);
          v.root.scale.setScalar(0.8);
          return v;
        },
        threeAt: MORPH_ZONES.statue,
      };
    },
    spinThree: true,
    play(api, item) {
      const cfg = item.config;
      const price = cfg.cost > 0 ? " — $" + cfg.cost.toLocaleString("en-US") : "";
      const tag = api.label(MORPH_ZONES.label, a.icon + " Become a " + a.label + price, { color: cfg.glow });
      let inside = false;
      return {
        update() {
          const now = api.near(MORPH_ZONES.touch);
          if (now && !inside) api.becomeAnimal(species, cfg.cost, item.part);
          inside = now;
        },
        dispose() { tag.dispose(); },
      };
    },
  };
}

export default [
  morph("cat", "catMorph", 10),
  morph("dog", "dogMorph", 20),
  morph("parrot", "parrotMorph", 30),
  morph("alligator", "gatorMorph", 40),
];

export { SETTING as MORPH_SETTINGS };
