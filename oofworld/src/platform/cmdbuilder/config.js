// src/platform/cmdbuilder/config.js — the CMD String Builder's rules, with nothing else in
// them. PURE MODULE: no THREE, no DOM, no services, so tools/cmdbuilder.test.mjs can import
// it in Node and check every permission and wire decision without a browser.
//
// What the CMD String Builder is (the owner's ask, decoded): a per-Place power kit the
// Place's developer always has and can hand to named players — a rainbow aura, levitation,
// exploding orbs, thrown bombs, a rocket launcher, and a dev-only Turkey Blaster whose hit
// bans the victim from that Place — with four music modes (Jazz, Pop, Insane Rock, Chill),
// each with its own attacks, aura and colours, and a character picker.
//
// Honesty (ARCHITECTURE §9): the relay is not authoritative and this changes nothing about
// that. Every effect on another player travels as a stamped event inside the shooter's
// published presence `state` (the Time Hammer's mechanism), and the TARGET's own client
// decides whether to apply it, using the rules below. A modified client can lie about what
// it fired; it cannot make a server do anything except the one author-only ban route.

export const CMD_ID = "cmd-string-builder";
export const CMD_NAME = "CMD String Bugger";
export const CMD_BADGE = "BETA";
export const CMD_WIP = "BETA — WIP, will be updated sometime in 2027";
export const CMD_STATE_VERSION = 1;

// The per-Place settings, as stored in a Studio creation's `extras.cmd` and carried inside
// its share code (pack.js element 9). Off by default: a Place gets none of this until its
// developer turns it on.
export const DEFAULT_CMD = Object.freeze({
  enabled: false,
  allowOthers: true,   // granted players may use it (the developer always can)
  allow: [],           // usernames the developer granted it to, lower-cased
  music: true,         // play the mode's music while CMD is active
  knockout: false,     // a big hit knocks the target out (they respawn) instead of a fling
});

export const ALLOW_MAX = 50;
export const NAME_MAX = 24;

export const MODES = Object.freeze({
  jazz: Object.freeze({
    id: "jazz", name: "Jazz", icon: "🎷",
    colors: Object.freeze({ primary: "#9b5cff", secondary: "#ffc94a", accent: "#43d9ff", dark: "#1a0f2e", glow: "#c8a2ff" }),
    aura: "Smoky purple swirl with floating music notes",
    attacks: Object.freeze({
      orb: "Blue Note Orb — swings left and right like a sax line",
      bomb: "Triplet Bomb — splits into three on the first bounce",
      rocket: "Trumpet Rocket — corkscrews to the target",
    }),
  }),
  pop: Object.freeze({
    id: "pop", name: "Pop", icon: "🎤",
    colors: Object.freeze({ primary: "#ff4fd8", secondary: "#3fe6ff", accent: "#fff35c", dark: "#2a0b28", glow: "#ffa6ee" }),
    aura: "Glitter hearts and stars in candy colours",
    attacks: Object.freeze({
      orb: "Bubblegum Orb — bounces off the floor and keeps going",
      bomb: "Confetti Bomb — a confetti cannon of a blast",
      rocket: "Starburst Rocket — rainbow trail, star-shaped boom",
    }),
  }),
  rock: Object.freeze({
    id: "rock", name: "Insane Rock", icon: "🎸",
    colors: Object.freeze({ primary: "#ff3b1f", secondary: "#ffae1a", accent: "#bff4ff", dark: "#140606", glow: "#ff7a3a" }),
    aura: "Flames at your feet and lightning crackling around you",
    attacks: Object.freeze({
      orb: "Riff Orb — fast, huge, trailing lightning",
      bomb: "Amp Bomb — the biggest blast in the kit",
      rocket: "Encore Rockets — a three-rocket burst",
    }),
  }),
  chill: Object.freeze({
    id: "chill", name: "Chill Vibes", icon: "🌙",
    colors: Object.freeze({ primary: "#4fe0c4", secondary: "#b39bff", accent: "#ffd7a3", dark: "#0b1a22", glow: "#a8fff0" }),
    aura: "Slow bubbles, drifting leaves and a moonlit glow",
    attacks: Object.freeze({
      orb: "Lo-Fi Orb — slow, big and it never stops following",
      bomb: "Bubble Bomb — lifts everyone nearby up in bubbles",
      rocket: "Drift Rocket — a lazy arc and a soft landing",
    }),
  }),
});
export const MODE_IDS = Object.freeze(["jazz", "pop", "rock", "chill"]);

// Per weapon: cooldown (s), blast radius (studs), fling strength. `devOnly` is enforced by
// whoever RECEIVES a turkey too (see acceptHit), not only by the button that fires it.
export const WEAPONS = Object.freeze({
  orb: Object.freeze({ id: "orb", name: "Orb Blast", icon: "🔮", cooldown: 0.45, radius: 6, power: 1.0, devOnly: false }),
  bomb: Object.freeze({ id: "bomb", name: "Bombs", icon: "💣", cooldown: 0.95, radius: 9, power: 1.35, devOnly: false }),
  rocket: Object.freeze({ id: "rocket", name: "Rocket Launcher", icon: "🚀", cooldown: 1.1, radius: 10, power: 1.6, devOnly: false }),
  turkey: Object.freeze({ id: "turkey", name: "Turkey Blaster", icon: "🦃", cooldown: 0.75, radius: 5, power: 1.2, devOnly: true }),
});
export const WEAPON_IDS = Object.freeze(["orb", "bomb", "rocket", "turkey"]);
// One-letter wire codes, so a published state stays small (MSG_MAX_BYTES is 4096).
const W_CODE = { orb: "o", bomb: "b", rocket: "r", turkey: "t" };
const W_FROM_CODE = { o: "orb", b: "bomb", r: "rocket", t: "turkey" };

export const TURKEY_WARNING = Object.freeze({
  title: "🦃 Turkey Blaster — read this first",
  body: "Only you, the developer, can use the Turkey Blaster. In your own map it is a BAN "
    + "HAMMER: anybody a turkey hits is kicked out and BANNED from this map, and they "
    + "cannot come back until you unban them (CMD → Players & bans). Point it at someone "
    + "only if you mean it.",
});

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
export const lowerName = (s) => String(s == null ? "" : s).trim().toLowerCase().slice(0, NAME_MAX);

// normalizeCmd(raw) -> a complete, clamped settings object. Anything unknown is dropped:
// this object travels inside a share code that strangers paste.
export function normalizeCmd(raw) {
  const r = isObj(raw) ? raw : {};
  const allow = [];
  if (Array.isArray(r.allow)) {
    for (const n of r.allow) {
      const v = lowerName(n);
      if (v && /^[a-z0-9 _.-]+$/.test(v) && !allow.includes(v)) allow.push(v);
      if (allow.length >= ALLOW_MAX) break;
    }
  }
  return {
    enabled: r.enabled === true,
    allowOthers: r.allowOthers !== false,
    allow,
    music: r.music !== false,
    knockout: r.knockout === true,
  };
}

// The minimal form for a share code: nothing at all when CMD is off, so a Place that never
// touched it packs exactly as it did before this existed.
export function packCmd(cmd) {
  const c = normalizeCmd(cmd);
  if (!c.enabled) return null;
  return c;
}

// cmdRole(o) -> "dev" | "granted" | null — may THIS player use CMD in this Place?
//   o = { cmd, isLocal, accountId, name, authorId, grants }
// `isLocal` is an unpublished Place being tested in Studio: the person testing it is its
// developer by definition. A published game's developer is its author ACCOUNT — the relay
// assigns accountId from the session, so it cannot be claimed by a name.
export function cmdRole(o = {}) {
  const cmd = normalizeCmd(o.cmd);
  if (!cmd.enabled) return null;
  if (o.isLocal) return "dev";
  if (o.accountId && o.authorId && o.accountId === o.authorId) return "dev";
  if (!cmd.allowOthers || !o.accountId) return null; // a guest cannot be granted anything
  if (cmd.allow.includes(lowerName(o.name))) return "granted";
  if (Array.isArray(o.grants) && o.grants.includes(o.accountId)) return "granted";
  return null;
}

export function canUseWeapon(role, weaponId) {
  const w = WEAPONS[weaponId];
  if (!w || !role) return false;
  return w.devOnly ? role === "dev" : true;
}

// The live grants the developer publishes inside their own state (`g`). Only believed
// when the publishing peer IS the author account.
export function liveGrantsFrom(roster, authorId) {
  if (!authorId || !Array.isArray(roster)) return [];
  for (const p of roster) {
    if (!p || p.accountId !== authorId) continue;
    const s = p.state && p.state.cmd;
    if (s && Array.isArray(s.g)) return s.g.filter((x) => typeof x === "string").slice(0, ALLOW_MAX);
  }
  return [];
}

// ---- the wire ------------------------------------------------------------------------
//
// state.cmd = { v, on, m, w, c, lv, fx: [...], hit: [...], g?: [...] }
//   fx  entries: ["f", seq, wcode, ox, oy, oz, dx, dy, dz, aimPeerId|""]   a shot
//                ["x", seq, wcode, x, y, z]                              where shot `seq` blew up
//   hit entries: [seq, targetPeerId, wcode, x, y, z]
// Rings are capped, every number is rounded and clamped, every string is length-capped.

export const FX_RING = 8;
export const HIT_RING = 8;
const COORD_CAP = 100000;
const r2 = (n) => (Number.isFinite(n) ? Math.round(Math.max(-COORD_CAP, Math.min(COORD_CAP, n)) * 100) / 100 : 0);
const idStr = (s) => (typeof s === "string" ? s.slice(0, 24) : "");

export function weaponCode(id) { return W_CODE[id] || null; }
export function weaponFromCode(c) { return W_FROM_CODE[c] || null; }

export function encodeState(s) {
  const out = {
    v: CMD_STATE_VERSION,
    on: s.on ? 1 : 0,
    m: MODE_IDS.includes(s.mode) ? s.mode : "jazz",
    w: weaponCode(s.weapon) || "o",
    c: Number.isInteger(s.character) ? (s.character >>> 0) : 0,
    lv: s.levitate ? 1 : 0,
    fx: (s.fx || []).slice(-FX_RING),
    hit: (s.hits || []).slice(-HIT_RING),
  };
  if (Array.isArray(s.grants) && s.grants.length) out.g = s.grants.slice(0, ALLOW_MAX).map(idStr);
  return out;
}

export function shotEvent(seq, weapon, origin, dir, aimId) {
  return ["f", seq | 0, weaponCode(weapon), r2(origin[0]), r2(origin[1]), r2(origin[2]),
    r2(dir[0]), r2(dir[1]), r2(dir[2]), idStr(aimId || "")];
}
export function blastEvent(seq, weapon, at) {
  return ["x", seq | 0, weaponCode(weapon), r2(at[0]), r2(at[1]), r2(at[2])];
}
export function hitEvent(seq, targetId, weapon, at) {
  return [seq | 0, idStr(targetId), weaponCode(weapon), r2(at[0]), r2(at[1]), r2(at[2])];
}

const fin = (n) => (Number.isFinite(n) ? n : null);

// decodeState(raw) -> a safe view of a peer's state.cmd, or null. Everything a remote sent
// is untrusted: malformed entries are dropped one by one, never thrown on.
export function decodeState(raw) {
  if (!isObj(raw)) return null;
  const mode = MODE_IDS.includes(raw.m) ? raw.m : "jazz";
  const weapon = weaponFromCode(raw.w) || "orb";
  const shots = [];
  const blasts = [];
  for (const e of Array.isArray(raw.fx) ? raw.fx.slice(-FX_RING) : []) {
    if (!Array.isArray(e)) continue;
    if (e[0] === "f" && e.length >= 9) {
      const w = weaponFromCode(e[2]);
      const v = e.slice(3, 9).map(fin);
      if (!w || !Number.isInteger(e[1]) || v.some((n) => n === null)) continue;
      shots.push({ seq: e[1], weapon: w, origin: v.slice(0, 3), dir: v.slice(3, 6), aim: idStr(e[9]) });
    } else if (e[0] === "x" && e.length >= 6) {
      const w = weaponFromCode(e[2]);
      const v = e.slice(3, 6).map(fin);
      if (!w || !Number.isInteger(e[1]) || v.some((n) => n === null)) continue;
      blasts.push({ seq: e[1], weapon: w, at: v });
    }
  }
  const hits = [];
  for (const e of Array.isArray(raw.hit) ? raw.hit.slice(-HIT_RING) : []) {
    if (!Array.isArray(e) || e.length < 6 || !Number.isInteger(e[0])) continue;
    const w = weaponFromCode(e[2]);
    const v = e.slice(3, 6).map(fin);
    if (!w || typeof e[1] !== "string" || v.some((n) => n === null)) continue;
    hits.push({ seq: e[0], target: e[1], weapon: w, at: v });
  }
  return {
    on: raw.on === 1,
    mode, weapon,
    character: Number.isInteger(raw.c) ? raw.c >>> 0 : 0,
    levitate: raw.lv === 1,
    shots, blasts, hits,
    grants: Array.isArray(raw.g) ? raw.g.filter((x) => typeof x === "string").slice(0, ALLOW_MAX) : [],
  };
}

// acceptHit(o) -> null | { fling, ban } — the TARGET's decision about one incoming hit.
//   o = { hit, shooter (roster record), myId, cmd, authorId, grants, isLocal }
// A hit counts only if it names me, the shooter is allowed CMD in this Place by the SAME
// rules this client would apply to itself, and a turkey only from the author account.
export function acceptHit(o) {
  const h = o && o.hit;
  if (!h || !o.myId || h.target !== o.myId) return null;
  const shooter = o.shooter;
  if (!shooter) return null;
  const role = cmdRole({
    cmd: o.cmd, isLocal: false, accountId: shooter.accountId, name: shooter.name,
    authorId: o.authorId, grants: o.grants,
  });
  if (!canUseWeapon(role, h.weapon)) return null;
  const w = WEAPONS[h.weapon];
  return { fling: w.power, ban: h.weapon === "turkey" && role === "dev" };
}

// A tiny deterministic PRNG (mulberry32) — characters, music and remote projectiles are all
// regenerated from a seed, so two clients draw the same thing without sending it.
export function rng(seed) {
  let a = (seed >>> 0) || 0x9e3779b9;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
