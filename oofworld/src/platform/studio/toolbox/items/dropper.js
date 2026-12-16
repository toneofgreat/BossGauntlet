// src/platform/studio/toolbox/items/dropper.js — Tycoon Dropper: fifteen looks, each
// dropping its own ore onto a belt. Link it to a Tycoon and only that tycoon's owner earns
// from it; leave it unlinked and it pays whoever is playing. A cost above 0 shows a ghost
// of the dropper and a buy pad until it is bought.

import { DROPPER_LOOKS, DROPPER_FOOTPRINT, dropperLook, dropperModel } from "../models/droppers.js";
import { buttonModel } from "../models/fixtures.js";

const PAD_AT = [-4.2, 0, 3];
const PAD_ZONE = { min: [-6, -1, 1.2], max: [-2.4, 4, 4.8] };

export default {
  kind: "dropper",
  label: "Tycoon Dropper",
  icon: "🏭",
  category: "Tycoon",
  order: 20,
  blurb: "Drops ore that turns into cash. 15 looks. Set its price and how much each drop pays.",
  footprint: DROPPER_FOOTPRINT,
  color: "#e8862a",
  fields: [
    { key: "look", label: "Look", type: "enum", default: "classic",
      options: DROPPER_LOOKS.map((l) => ({ value: l.id, label: l.label })) },
    { key: "cost", label: "Price to buy (0 = free)", type: "int", default: 0, min: 0, max: 1000000000 },
    { key: "amount", label: "Cash per drop", type: "int", default: 5, min: 1, max: 1000000 },
    { key: "every", label: "Seconds between drops", type: "number", default: 2, min: 0.5, max: 30, step: 0.5 },
  ],
  links: [
    { key: "tycoon", label: "Belongs to tycoon", kinds: ["tycoon"], max: 1,
      help: "Only that tycoon's owner can buy it and earn from it" },
  ],
  model(config) {
    const parts = dropperModel(config.look);
    if (config.cost > 0) {
      for (const p of buttonModel("#ffd23f")) parts.push({ ...p, position: [p.position[0] + PAD_AT[0], p.position[1], p.position[2] + PAD_AT[2]] });
    }
    return { parts };
  },
  selfBuild: true,
  play(api, item) {
    const cfg = item.config;
    const look = dropperLook(cfg.look);
    const tycoon = item.refs.tycoon ? item.refs.tycoon[0] : null;
    const model = dropperModel(cfg.look);
    const ghost = model.map((p) => ({ ...p, transparency: 0.75, canCollide: false, behaviors: [] }));
    const pad = buttonModel("#ffd23f").map((p) => ({ ...p, position: [p.position[0] + PAD_AT[0], p.position[1], p.position[2] + PAD_AT[2]] }));
    let state = "";
    let ids = [];
    let padIds = [];
    let tag = null;
    let timer = 0;
    const clear = () => {
      api.unbuild(ids); ids = [];
      api.unbuild(padIds); padIds = [];
      if (tag) { tag.dispose(); tag = null; }
    };
    return {
      update(dt) {
        const owned = cfg.cost <= 0 || api.purchased(item.part, tycoon);
        const live = api.tycoons.inPlay(tycoon);
        const next = owned ? "real" : live ? "forsale" : "ghost";
        if (next !== state) {
          clear();
          state = next;
          if (owned) ids = api.build(model, "m");
          else {
            ids = api.build(ghost, "g");
            if (live) {
              padIds = api.build(pad, "pad");
              tag = api.label([PAD_AT[0], 3.4, PAD_AT[2]], look.label + " — $" + cfg.cost.toLocaleString("en-US"), { color: "#ffd23f" });
            }
          }
        }
        if (state === "forsale" && api.near(PAD_ZONE)) {
          api.purchase(item.part, cfg.cost, tycoon, look.label);
        }
        if (state === "real") {
          timer += dt;
          if (timer >= cfg.every) {
            timer = 0;
            // ore only falls while somebody owns the tycoon; it pays only its owner
            api.spawnOre({ ore: look.ore, at: api.toWorld(look.spout), value: cfg.amount, tycoon });
          }
        }
      },
      dispose: clear,
    };
  },
};
