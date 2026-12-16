// src/platform/studio/toolbox/items/item-giver.js — Item Giver terminal: walk up to it and
// it hands you its item. Everything it gives behaves like the real thing against everything
// else in the world (runtime/world-props.js): balls bounce and roll and get shoved by cars,
// balloons float you and pop on blades and flames, a torch sets crates alight and the fire
// spreads, a bucket of water puts fires and torches out, a sword smashes crates.

import { TERMINAL_FOOTPRINT, TERMINAL_ZONES, terminalModel } from "../models/fixtures.js";
import { ITEM_TYPES, buildItem } from "../models/vehicles.js";

export default {
  kind: "itemGiver",
  label: "Item Giver",
  icon: "🎁",
  category: "Terminals",
  order: 20,
  blurb: "A terminal that gives you a ball, balloon, torch, water bucket, sword or crate.",
  footprint: TERMINAL_FOOTPRINT,
  color: "#2a9df4",
  fields: [
    { key: "item", label: "Gives", type: "enum", default: "ball", options: ITEM_TYPES.map((t) => ({ value: t.id, label: t.icon + " " + t.label })) },
    { key: "cost", label: "Price (0 = free)", type: "int", default: 0, min: 0, max: 1000000000 },
  ],
  settings: [
    { key: "swordHurts", label: "Swords hurt other players", default: false,
      help: "Off: a sword only hits things, never people" },
  ],
  model(config) {
    return {
      parts: terminalModel("item"),
      three: (THREE) => {
        const v = buildItem(THREE, config.item);
        v.root.scale.setScalar(config.item === "crate" ? 0.55 : config.item === "balloon" ? 0.5 : 1);
        return v;
      },
      threeAt: [3, config.item === "balloon" ? 1.3 : 2.4, -3.4],
    };
  },
  spinThree: true,
  play(api, item) {
    const cfg = item.config;
    const type = ITEM_TYPES.find((t) => t.id === cfg.item) || ITEM_TYPES[0];
    const price = cfg.cost > 0 ? " — $" + cfg.cost.toLocaleString("en-US") : "";
    const tag = api.label(TERMINAL_ZONES.label, type.icon + " " + type.label + price, { color: "#2a9df4" });
    return {
      update() {
        if (!api.near(TERMINAL_ZONES.use)) return;
        api.offer("give-" + item.part, "Take " + type.label + price, () => {
          if (cfg.cost > 0 && !api.cash.spend(cfg.cost, type.label)) return;
          api.give(type.id, api.toWorld(TERMINAL_ZONES.spot));
        });
      },
      dispose() { tag.dispose(); },
    };
  },
};
