// src/platform/studio/toolbox/items/tycoon.js — Tycoon: the claim gate and the cash
// collector that droppers and buy buttons link to. Owning one is presence, not authority
// (ARCHITECTURE §9): you claim it by walking through its gate, the room hears that from
// you, and if two people claim the same one at once the lower player id keeps it.

import { TYCOON_FOOTPRINT, TYCOON_ZONES, tycoonModel } from "../models/fixtures.js";

export default {
  kind: "tycoon",
  label: "Tycoon",
  icon: "💰",
  category: "Tycoon",
  order: 10,
  blurb: "A tycoon to own: walk through the gate to claim it. Link droppers and buttons to it.",
  footprint: TYCOON_FOOTPRINT,
  color: "#2a67c9",
  fields: [
    { key: "name", label: "Tycoon name", type: "string", default: "My Tycoon", maxLength: 24 },
    { key: "color", label: "Team colour", type: "color", default: "#2a67c9" },
    { key: "startCash", label: "Starting cash", type: "int", default: 50, min: 0, max: 1000000,
      help: "Given once, the first time somebody claims it" },
  ],
  model(config) {
    return { parts: tycoonModel(config.color) };
  },
  play(api, item) {
    const cfg = item.config;
    const ty = api.tycoons.define(item.part, {
      name: cfg.name, startCash: cfg.startCash, color: cfg.color,
      collector: TYCOON_ZONES.collector,
    });
    const board = api.label(TYCOON_ZONES.board, cfg.name, { color: cfg.color, scale: 1.25 });
    const cashTag = api.label(TYCOON_ZONES.cashLabel, "", { color: "#36f06a", scale: 0.9 });
    let shown = "";
    return {
      update() {
        if (api.near(TYCOON_ZONES.claim)) api.tycoons.claim(item.part);
        const owner = ty.ownerName();
        const text = owner ? cfg.name + " — " + owner : cfg.name + " — walk in to claim!";
        if (text !== shown) { board.set(text); shown = text; }
        cashTag.set(ty.isMine() ? "$" + api.cash.get().toLocaleString("en-US") : owner ? "" : "COLLECTOR");
      },
      dispose() { board.dispose(); cashTag.dispose(); },
    };
  },
};
