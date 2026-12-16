// src/platform/studio/toolbox/items/house.js — Custom House: fifteen different buildings,
// each one walk-in. No behaviour of its own: the runtime builds it from `model`, and a
// tycoon Buy Button can link it to make it appear only once bought.

import { HOUSE_LOOKS, HOUSE_FOOTPRINT, houseModel } from "../models/houses.js";

export default {
  kind: "house",
  label: "Custom House",
  icon: "🏠",
  category: "Buildings",
  order: 10,
  blurb: "A whole house in one click — 15 looks, and you can walk inside.",
  footprint: HOUSE_FOOTPRINT,
  color: "#c97b4a",
  fields: [
    { key: "look", label: "Look", type: "enum", default: "cottage",
      options: HOUSE_LOOKS.map((l) => ({ value: l.id, label: l.label })) },
    { key: "usePaint", label: "Use my wall colour", type: "bool", default: false },
    { key: "paint", label: "Wall colour", type: "color", default: "#4aa8ff" },
  ],
  model(config) {
    return { parts: houseModel(config.look, config.usePaint ? config.paint : null) };
  },
};
