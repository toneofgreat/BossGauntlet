// src/platform/studio/toolbox/items/buy-button.js — Buy Button: the classic tycoon button.
// Link parts to it (walls, floors, a whole house, a dropper — anything) and they stay
// hidden until somebody steps on the button and pays its price. Linked to a Tycoon, only
// that tycoon's owner can press it, and everyone in the room sees what the owner built.

import { BUTTON_FOOTPRINT, BUTTON_ZONES, buttonModel } from "../models/fixtures.js";

export default {
  kind: "buyButton",
  label: "Buy Button",
  icon: "🟢",
  category: "Tycoon",
  order: 30,
  blurb: "Step on it and pay to build the parts you linked to it.",
  footprint: BUTTON_FOOTPRINT,
  color: "#36c25a",
  fields: [
    { key: "text", label: "Button text", type: "string", default: "Build", maxLength: 24 },
    { key: "cost", label: "Price", type: "int", default: 25, min: 0, max: 1000000000 },
    { key: "color", label: "Button colour", type: "color", default: "#36c25a" },
  ],
  links: [
    { key: "parts", label: "Parts it builds", kinds: null, max: 64,
      help: "These stay hidden until the button is bought" },
    { key: "tycoon", label: "Belongs to tycoon", kinds: ["tycoon"], max: 1 },
    { key: "after", label: "Shows up after buying", kinds: ["buyButton"], max: 1,
      help: "Hide this button until another one has been bought" },
  ],
  model(config) {
    return { parts: buttonModel(config.color) };
  },
  selfBuild: true,
  play(api, item) {
    const cfg = item.config;
    const tycoon = item.refs.tycoon ? item.refs.tycoon[0] : null;
    const after = item.refs.after ? item.refs.after[0] : null;
    const model = buttonModel(cfg.color);
    let ids = [];
    let tag = null;
    let shown = false;
    return {
      update() {
        const bought = api.purchased(item.part, tycoon);
        const ready = !after || api.purchased(after, tycoon);
        const show = !bought && ready && api.tycoons.inPlay(tycoon);
        if (show !== shown) {
          shown = show;
          if (show) {
            ids = api.build(model, "b");
            tag = api.label(BUTTON_ZONES.label, cfg.text + " — $" + cfg.cost.toLocaleString("en-US"), { color: cfg.color });
          } else {
            api.unbuild(ids); ids = [];
            if (tag) { tag.dispose(); tag = null; }
          }
        }
        if (show && api.near(BUTTON_ZONES.press)) api.purchase(item.part, cfg.cost, tycoon, cfg.text);
      },
      dispose() {
        api.unbuild(ids);
        if (tag) tag.dispose();
      },
    };
  },
};
