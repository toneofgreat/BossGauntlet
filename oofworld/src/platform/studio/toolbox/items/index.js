// src/platform/studio/toolbox/items/index.js — the toolbox's registration list. ONE line
// per item module; registry.js registers every export below (registry.js's header is the
// full procedure). Order here does not matter: the Toolbox panel sorts by category/order.

export { default as house } from "./house.js";
export { default as tycoon } from "./tycoon.js";
export { default as dropper } from "./dropper.js";
export { default as buyButton } from "./buy-button.js";
export { default as boostPads } from "./boost-pads.js";
export { default as carSpawner } from "./car-spawner.js";
export { default as itemGiver } from "./item-giver.js";
export { default as morphs } from "./morphs.js";
export { default as cmd } from "./cmd.js";
