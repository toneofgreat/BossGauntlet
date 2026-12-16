// src/platform/cmdbuilder/characters.js — "choose your own person": a seeded character
// generator. One (mode, seed) pair always gives the same person, so a character is sent to
// the room as ONE integer and every client rebuilds the identical outfit; a new seed gives
// somebody new. PURE MODULE (no THREE, no DOM): models.js dresses the 3D rig from these
// params and ui.js paints the 2D portrait from the same params, so the card you pick is
// the person you get.

import { rng, MODES } from "./config.js";

const SKINS = ["#ffdbac", "#f1c27d", "#e0ac69", "#c68642", "#8d5524", "#5c3a1e", "#f6d5c3", "#d9a066"];

const NAMES = {
  jazz: [["Velvet", "Smokey", "Blue", "Satin", "Midnight", "Duke", "Cool", "Swingin'", "Bebop", "Mellow"],
    ["Moe", "Lou", "Ella", "Bix", "Dizzy", "Sonny", "Nina", "Cat", "Billie", "Chet"]],
  pop: [["Glitter", "Neon", "Sugar", "Candy", "Star", "Disco", "Bubble", "Pixel", "Sparkle", "Laser"],
    ["Kiki", "Jay", "Remy", "Lulu", "Max", "Zara", "Nova", "Skye", "Coco", "Ziggy"]],
  rock: [["Thunder", "Razor", "Volt", "Riot", "Blaze", "Iron", "Wild", "Venom", "Chaos", "Rumble"],
    ["Rex", "Jett", "Axel", "Raven", "Slash", "Vex", "Stix", "Kat", "Fang", "Ozzy"]],
  chill: [["Sunny", "Misty", "Lazy", "Breezy", "Mellow", "Cloud", "Drift", "Hazy", "Moonlit", "Cozy"],
    ["Koa", "Juno", "Remi", "Sol", "Ivy", "Theo", "Luna", "Sage", "Milo", "Wren"]],
};

// Every slot has a few looks per mode; the seed picks one of each and the colours.
const LOOKS = {
  jazz: {
    hat: ["fedora", "porkpie", "beret", "none"],
    hair: ["slick", "afro", "bob"],
    face: ["shades", "round", "none", "shades"],
    top: ["suit", "vest", "turtleneck"],
    neck: ["tie", "bowtie", "scarf"],
    legs: ["slacks", "pinstripe"],
    feet: ["spectators", "loafers"],
    back: ["sax", "trumpet", "none"],
    colors: [["#2b1d4e", "#9b5cff", "#ffc94a"], ["#1d2a3e", "#43d9ff", "#f5f0e1"], ["#3a1420", "#c0392b", "#ffc94a"], ["#111111", "#9b5cff", "#e9e9e9"]],
  },
  pop: {
    hat: ["none", "cap", "none", "visor"],
    hair: ["pompadour", "buns", "spiky", "ponytail"],
    face: ["hearts", "stars", "visorshades", "none"],
    top: ["sequin", "crop", "bomber"],
    neck: ["headset", "chain", "none"],
    legs: ["leggings", "flared"],
    feet: ["platforms", "hightops"],
    back: ["wings", "keytar", "none"],
    colors: [["#ff4fd8", "#3fe6ff", "#fff35c"], ["#7a3cff", "#ff8ad8", "#ffffff"], ["#00d4b4", "#ff4fd8", "#fff35c"], ["#ff6a3d", "#fff35c", "#3fe6ff"]],
  },
  rock: {
    hat: ["none", "bandana", "none", "horns"],
    hair: ["mohawk", "long", "spikes", "shaggy"],
    face: ["paint", "shades", "none", "paint"],
    top: ["leather", "vestspikes", "torn"],
    neck: ["chain", "spikecollar", "none"],
    legs: ["ripped", "leatherpants"],
    feet: ["boots", "boots"],
    back: ["vguitar", "guitar", "none"],
    colors: [["#151515", "#ff3b1f", "#c7c7c7"], ["#1a1a1a", "#ffae1a", "#bff4ff"], ["#2a0a0a", "#ff3b1f", "#ffffff"], ["#101418", "#7cff4f", "#c7c7c7"]],
  },
  chill: {
    hat: ["beanie", "bucket", "none", "headphones"],
    hair: ["messy", "curly", "bun"],
    face: ["round", "none", "none", "sleepy"],
    top: ["hoodie", "cardigan", "tee"],
    neck: ["headphones", "none", "drawstrings"],
    legs: ["shorts", "joggers"],
    feet: ["slides", "sneakers"],
    back: ["skateboard", "plant", "none"],
    colors: [["#4fe0c4", "#b39bff", "#ffd7a3"], ["#7a8f6b", "#e9d8a6", "#ffffff"], ["#5b6c8f", "#ffd7a3", "#f4f1de"], ["#c98f6d", "#4fe0c4", "#fff8ee"]],
  },
};
const HAIR_COLORS = ["#1b1b1b", "#3b2414", "#7a4a1d", "#d9a441", "#c0392b", "#9b5cff", "#3fe6ff", "#ff4fd8", "#e9e9e9", "#2fbf71"];

function jitter(hex, r, amt) {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v) => Math.max(0, Math.min(255, Math.round(v + (r() * 2 - 1) * amt)));
  const out = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(ch);
  return "#" + out.map((v) => v.toString(16).padStart(2, "0")).join("");
}

// characterParams(mode, seed) -> the full description of one person.
export function characterParams(mode, seed) {
  const L = LOOKS[mode] || LOOKS.jazz;
  const r = rng(((seed >>> 0) ^ (mode.charCodeAt(0) * 2654435761)) >>> 0);
  const pick = (arr) => arr[Math.floor(r() * arr.length) % arr.length];
  const [first, last] = NAMES[mode] || NAMES.jazz;
  const pal = pick(L.colors);
  const hairColor = mode === "pop" || mode === "rock" ? pick(HAIR_COLORS) : pick(HAIR_COLORS.slice(0, 5));
  return {
    mode, seed: seed >>> 0,
    name: `${pick(first)} ${pick(last)}`,
    skin: pick(SKINS),
    hat: pick(L.hat), hair: pick(L.hair), face: pick(L.face), top: pick(L.top),
    neck: pick(L.neck), legs: pick(L.legs), feet: pick(L.feet), back: pick(L.back),
    colors: {
      top: jitter(pal[0], r, 18), trim: jitter(pal[1], r, 22), accent: jitter(pal[2], r, 12),
      legs: jitter(mode === "rock" ? "#1c2333" : mode === "chill" ? "#3d4a5c" : pal[0], r, 20),
      hair: hairColor, shoes: jitter(mode === "pop" ? pal[1] : "#1a1a1a", r, 20),
      mode: MODES[mode] ? MODES[mode].colors.primary : "#ffffff",
    },
    height: 0.96 + r() * 0.1,
    flair: r(), // a free number each look may use (sequin density, spike count, …)
  };
}

export function describeCharacter(p) {
  const bits = [p.hat !== "none" ? p.hat : null, p.hair + " hair", p.top, p.back !== "none" ? p.back + " on the back" : null]
    .filter(Boolean);
  return bits.join(" · ");
}

// A fresh seed that is never 0 (0 means "no character" on the wire).
export function newSeed() {
  return (Math.floor(Math.random() * 0xfffffffe) + 1) >>> 0;
}
