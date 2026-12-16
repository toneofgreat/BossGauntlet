// src/platform/studio/toolbox/items/car-spawner.js — Car Spawner terminal: stand at the
// screen, press E (or tap the button) and a car pops up in the parking bay. Get in, drive,
// get out and it stays parked where you left it. A car is solid to everything in the world
// and shoves loose things (balls, crates, balloons) out of its way; whether it may knock
// other PLAYERS over is a toolbox setting the place's builder decides.

import { TERMINAL_FOOTPRINT, TERMINAL_ZONES, terminalModel } from "../models/fixtures.js";
import { CAR_LOOKS, buildCar } from "../models/vehicles.js";

export default {
  kind: "carSpawner",
  label: "Car Spawner",
  icon: "🚗",
  category: "Terminals",
  order: 10,
  blurb: "A terminal that pops up a car you can drive.",
  footprint: TERMINAL_FOOTPRINT,
  color: "#ff7a1a",
  fields: [
    { key: "car", label: "Car", type: "enum", default: "sports", options: CAR_LOOKS.map((c) => ({ value: c.id, label: c.label })) },
    { key: "useColor", label: "Use my paint colour", type: "bool", default: false },
    { key: "paint", label: "Paint colour", type: "color", default: "#d62828" },
    { key: "topSpeed", label: "Top speed", type: "int", default: 48, min: 20, max: 100 },
    { key: "cost", label: "Price (0 = free)", type: "int", default: 0, min: 0, max: 1000000000 },
  ],
  settings: [
    { key: "carsKnock", label: "Cars knock players over", default: false,
      help: "A car driven into another player takes some of their health" },
  ],
  model(config) {
    return {
      parts: terminalModel("car"),
      three: (THREE) => {
        const car = buildCar(THREE, config.car, config.useColor ? config.paint : null);
        return car;
      },
      threeAt: TERMINAL_ZONES.spot,
    };
  },
  showThreeInPlay: false,
  play(api, item) {
    const cfg = item.config;
    const look = CAR_LOOKS.find((c) => c.id === cfg.car) || CAR_LOOKS[0];
    const price = cfg.cost > 0 ? " — $" + cfg.cost.toLocaleString("en-US") : "";
    const tag = api.label(TERMINAL_ZONES.label, "🚗 " + look.label + price, { color: "#ff7a1a" });
    return {
      update() {
        if (!api.near(TERMINAL_ZONES.use)) return;
        api.offer("spawn-" + item.part, "Spawn " + look.label + price, () => {
          if (cfg.cost > 0 && !api.cash.spend(cfg.cost, look.label)) return;
          api.spawnCar({ look: look.id, color: cfg.useColor ? cfg.paint : null, topSpeed: cfg.topSpeed },
            api.toWorld(TERMINAL_ZONES.spot), api.frame.yaw);
        });
      },
      dispose() { tag.dispose(); },
    };
  },
};
