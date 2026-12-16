// src/platform/studio/toolbox/items/boost-pads.js — Speed Pad, Jump Pad and Size Pad. Step
// on one and pay its price: your walk speed, jump power or size changes. "Seconds it lasts"
// 0 means it is yours for good in this Place (saved with your cash when the place saves
// progress); anything else is a timed boost you can buy again.

import { PAD_FOOTPRINT, PAD_ZONES, boostPadModel } from "../models/fixtures.js";

function pad(kind, o) {
  return {
    kind: kind + "Pad",
    label: o.label,
    icon: o.icon,
    category: "Boosts",
    order: o.order,
    blurb: o.blurb,
    footprint: PAD_FOOTPRINT,
    color: o.color,
    fields: [
      { key: "amount", label: o.amountLabel, type: "number", default: o.def, min: o.min, max: o.max, step: o.step, help: o.help },
      { key: "cost", label: "Price (0 = free)", type: "int", default: 0, min: 0, max: 1000000000 },
      { key: "lasts", label: "Seconds it lasts (0 = forever)", type: "int", default: 0, min: 0, max: 3600 },
    ],
    model() {
      return { parts: boostPadModel(kind) };
    },
    play(api, item) {
      const cfg = item.config;
      const price = cfg.cost > 0 ? " — $" + cfg.cost.toLocaleString("en-US") : "";
      const tag = api.label(PAD_ZONES.label, o.tag(cfg.amount) + price, { color: o.color });
      let cool = 0;
      return {
        update(dt) {
          cool = Math.max(0, cool - dt);
          if (cool > 0 || !api.near(PAD_ZONES.touch)) return;
          cool = 1.5;
          api.buyBoost(kind, cfg.amount, cfg.cost, cfg.lasts, item.part);
        },
        dispose() { tag.dispose(); },
      };
    },
  };
}

export default [
  pad("speed", { label: "Speed Pad", icon: "⚡", order: 10, color: "#1d6cff", amountLabel: "Walk speed", def: 32, min: 16, max: 100, step: 1,
    help: "Normal is 16", blurb: "Pay to run faster.", tag: (n) => "Speed " + n }),
  pad("jump", { label: "Jump Pad", icon: "🦘", order: 20, color: "#36f06a", amountLabel: "Jump power", def: 90, min: 50, max: 200, step: 5,
    help: "Normal is 50", blurb: "Pay to jump higher.", tag: (n) => "Jump " + n }),
  pad("size", { label: "Size Pad", icon: "🍄", order: 30, color: "#c35bff", amountLabel: "Size (1 = normal)", def: 2, min: 0.5, max: 3, step: 0.25,
    help: "0.5 is tiny, 3 is a giant", blurb: "Pay to grow giant or shrink tiny.", tag: (n) => "Size ×" + n }),
];
