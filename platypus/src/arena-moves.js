// arena-moves.js - THE ARENA: the fixed attacks, the 4 move slots, the passives and the `anim` code (ARENA.md A7.1,
// A7.2, A8.3). PURE: no three.js, no DOM. Read by the arena (arena-combat.js, arena-remote.js, levels/arena.js) and by
// the inventory's Moves tab (invui.js). Runs in node (tools/arena-harness.html imports it in the browser).
//
// Unlocks read the save's `bt` string ("1" = level n beaten at index n - 1; the same string travels in the arena state
// as `bt`, A8.4) and the worn look (the Alarm! move needs the alarm hat; the wig attack needs the wig on your head or a
// caught wig). Hit points travel and are counted in HALF-hearts (state.hp 0..12, A8.4).
//
// API
//   ATTACKS, MOVES, PASSIVES                       the tables (ids FOREVER; new ones append)
//   ALL[id] -> entry                               attacks + moves by id
//   beaten(bt, n) -> bool                          level n (1..17) beaten in that bt string
//   unlocked(id, bt, look, holdsWig) -> bool       attack / move available to a player with that bt + look
//   lockHint(id) -> "Beat Level 5" | "Wear the Alarm Hat" | ...
//   availableMoves(bt, look) -> [id]               the slot moves this player may pick, table order
//   defaultMoves(bt, look) -> [id ≤ 4]             the first four unlocked in table order (cos.mv empty)
//   cleanMoves(mv, bt, look) -> [id ≤ 4]           drops unknown / locked / duplicate ids; empty -> defaultMoves
//   wireMoves(mv) -> [id ≤ 4]                      receiver-side check of a state's `mv` (known ids only)
//   maxHalf(bt) -> 10 | 12                         5 hearts, 6 with Leaf Armor (Level 9)
//   cleanBt(s) -> string                           /^[01]{0,17}$/ or ""
//   ANIM_LOCO, ANIM_SHOT, FLAG                     the anim alphabet (A8.3)
//   packAnim(loco, shot, seq, flags, speed10) -> "LASTFVV"
//   unpackAnim(str, out) -> out { loco, shot, seq, flags, speed }   (unknown characters -> idle; no allocation)

export const ATTACKS = [
  { id: "sting", name: "Ankle Sting", lv: 1, key: "J", btn: "sting", cd: 0.45, range: 1.3, cone: 140, dmg: 2, venom: 1.5, shot: "S",
    desc: "Kick with your venom spurs. Slows them down." },
  { id: "pulse", name: "Electro Pulse", lv: 1, key: "K", btn: "zap", cd: 2.5, range: 7, dmg: 2, stun: 0.8, pool: true, shot: "Z",
    desc: "Only in the Splash Pool: zaps everyone in the water." },
  { id: "slap", name: "Tail Slap", lv: 5, key: "L", btn: "slap", cd: 0.8, range: 1.6, dmg: 2, knock: 5, down: 0.5, shot: "L",
    desc: "Whack everyone around you with your tail." },
  { id: "potion", name: "Plush Potion", lv: 6, key: "Q", btn: "potion", cd: 8, charges: 2, range: 1.8, throwRange: [2, 11], dmg: 0, plush: 3, shot: "P",
    desc: "Turns them into a squeaky plush toy for 3 seconds." },
  { id: "scream", name: "Scream", lv: 8, key: "R", btn: "scream", cd: 6, range: 6, dmg: 2, knock: 6, ring: 12, shot: "C",
    desc: "A ring of sound. JUMP over it to dodge!" },
  { id: "blaster", name: "Foam Blaster", lv: 10, key: "F", btn: "fire", cd: 0.33, range: 14, dmg: 1, rate: 3, ammo: 12, refill: 2.5, shot: "B",
    desc: "Foam darts! Half a heart each." },
  { id: "wig", name: "Boomerang Wig", lv: 0, item: "wig", key: "G", btn: "wig", cd: 2.5, range: 0.7, dmg: 2, knock: 4, shot: "W",
    desc: "Throw your wig! It comes back... unless someone catches it." },
];

export const MOVES = [
  { id: "flip", name: "Backflip Dodge", lv: 2, cd: 3, shot: "F", icon: "↶", desc: "Flip backwards. Nothing can hit you mid-flip." },
  { id: "sense", name: "Electro-Sense", lv: 3, cd: 10, shot: "-", icon: "◎", desc: "Feel where everyone is, even hidden players." },
  { id: "roll", name: "Roll Dash", lv: 4, cd: 3, shot: "R", icon: "➜", desc: "Roll forward fast. Nothing can hit you mid-roll." },
  { id: "ring", name: "Alarm!", lv: 0, item: "alarm", cd: 6, range: 5, dmg: 0, hop: true, shot: "A", icon: "⏰", desc: "Ring your alarm hat! Everyone near you jumps." },
  { id: "heal", name: "Living Potion Sip", lv: 11, cd: 20, heal: 4, shot: "H", icon: "♥", desc: "Get two hearts back." },
  { id: "laser", name: "Laser Eyes", lv: 13, cd: 5, range: 9, dmg: 2, tele: 0.4, shot: "E", icon: "◉", desc: "A laser beam! Jump over it to dodge." },
  { id: "sprint", name: "Tag Sprint", lv: 14, cd: 8, dur: 2.5, mul: 1.5, shot: "-", icon: "»", desc: "Run super fast for a moment." },
  { id: "rocket", name: "Rocket Hop", lv: 15, cd: 7, range: 2, leap: 5, air: 0.6, dmg: 2, knock: 3, shot: "K", icon: "▲", desc: "Leap forward and slam down." },
  { id: "magnet", name: "Magnet", lv: 15, cd: 10, range: 5, pull: 2, dmg: 0, shot: "M", icon: "∩", desc: "Pull everyone near you closer." },
  { id: "vanish", name: "Shh! Vanish", lv: 16, cd: 15, dur: 3, shot: "V", icon: "◌", desc: "Go invisible for 3 seconds." },
  { id: "rewind", name: "Rewind", lv: 17, cd: 20, back: 3, shot: "T", icon: "⟲", desc: "Jump back to where you were 3 seconds ago." },
];

export const PASSIVES = [
  { id: "sneak", name: "Sneak", lv: 7, desc: "Hold Shift (or Sneak): slow and quiet; hidden in tall grass." },
  { id: "armor", name: "Leaf Armor", lv: 9, desc: "You have 6 hearts instead of 5." },
  { id: "glide", name: "Wind Glide", lv: 12, desc: "Hold Jump while falling to glide." },
];

export const ALL = Object.create(null);
for (const a of ATTACKS) { a.kind = "attack"; ALL[a.id] = a; }
for (const m of MOVES) { m.kind = "move"; ALL[m.id] = m; }

export function cleanBt(s) { return typeof s === "string" && /^[01]{0,17}$/.test(s) ? s : ""; }
export function beaten(bt, n) { return typeof bt === "string" && n >= 1 && bt.charCodeAt(n - 1) === 49; }

// id unlocked for a player with this bt and look. holdsWig: a caught wig is in this player's paws (A7.4)
export function unlocked(id, bt, look, holdsWig) {
  const e = ALL[id];
  if (!e) return false;
  if (e.item === "wig") return !!holdsWig || !!(look && look.held === "wig");
  if (e.item === "alarm") return !!(look && look.hat === "alarm");
  return beaten(bt, e.lv);
}
export function lockHint(id) {
  const e = ALL[id];
  if (!e) return "";
  if (e.item === "alarm") return "Wear the Alarm Hat";
  if (e.item === "wig") return "Wear the Boomerang Wig";
  return "Beat Level " + e.lv;
}
export function availableMoves(bt, look) {
  const out = [];
  for (const m of MOVES) if (unlocked(m.id, bt, look, false)) out.push(m.id);
  return out;
}
export function defaultMoves(bt, look) { return availableMoves(bt, look).slice(0, 4); }
export function cleanMoves(mv, bt, look) {
  const out = [];
  if (Array.isArray(mv)) for (const id of mv) {
    if (out.length >= 4) break;
    if (typeof id !== "string" || !ALL[id] || ALL[id].kind !== "move" || out.indexOf(id) >= 0) continue;
    if (unlocked(id, bt, look, false)) out.push(id);
  }
  return out.length ? out : defaultMoves(bt, look);
}
export function wireMoves(mv) {
  const out = [];
  if (Array.isArray(mv)) for (let i = 0; i < mv.length && out.length < 4; i++) {
    const id = mv[i];
    if (typeof id === "string" && ALL[id] && ALL[id].kind === "move" && out.indexOf(id) < 0) out.push(id);
  }
  return out;
}
export function maxHalf(bt) { return beaten(bt, 9) ? 12 : 10; }

// ---------------------------------------------------------------- the anim code (A8.3): L A S T F V V
export const ANIM_LOCO = "iwrjfsdgykxpzt";             // idle walk run jump fall swim dive glide fly KO sneak plush stunned typing
export const ANIM_SHOT = "-SZLCPBWFRHEKMVTAGQ";        // none sting zap slap scream potion blaster wig flip roll heal laser rocket magnet vanish rewind alarm grab cheer
export const FLAG = { INVULN: 1, INVIS: 2, PAD: 4, WIG: 8, WATER: 16 };
const B36 = "0123456789abcdefghijklmnopqrstuvwxyz";
const B32 = "0123456789abcdefghijklmnopqrstuv";

export function packAnim(loco, shot, seq, flags, speed10) {
  const L = ANIM_LOCO.indexOf(loco) >= 0 && loco.length === 1 ? loco : "i";
  const A = ANIM_SHOT.indexOf(shot) >= 0 && shot.length === 1 ? shot : "-";
  const s = B36[((seq | 0) % 36 + 36) % 36];
  const f = B32[(flags | 0) & 31];
  let v = Math.round(speed10 || 0); if (v < 0) v = 0; if (v > 1295) v = 1295;
  return L + A + s + "0" + f + B36[(v / 36) | 0] + B36[v % 36];
}
export function unpackAnim(str, out) {
  out = out || { loco: "i", shot: "-", seq: 0, flags: 0, speed: 0 };
  if (typeof str !== "string" || str.length < 1) { out.loco = "i"; out.shot = "-"; out.seq = 0; out.flags = 0; out.speed = 0; return out; }
  const L = str[0];
  out.loco = ANIM_LOCO.indexOf(L) >= 0 ? L : "i";
  const A = str.length > 1 ? str[1] : "-";
  out.shot = ANIM_SHOT.indexOf(A) >= 0 ? A : "-";
  const s = str.length > 2 ? B36.indexOf(str[2]) : 0;
  out.seq = s >= 0 ? s : 0;
  const f = str.length > 4 ? B32.indexOf(str[4]) : 0;
  out.flags = f >= 0 ? f : 0;
  const v1 = str.length > 6 ? B36.indexOf(str[5]) : -1, v0 = str.length > 6 ? B36.indexOf(str[6]) : -1;
  out.speed = v1 >= 0 && v0 >= 0 ? (v1 * 36 + v0) / 10 : 0;
  return out;
}
// the move id an anim one-shot letter stands for (remote bodies play it)
export const SHOT_NAME = { S: "sting", Z: "pulse", L: "slap", C: "scream", P: "potion", B: "blaster", W: "wig", F: "flip", R: "roll",
  H: "heal", E: "laser", K: "rocket", M: "magnet", V: "vanish", T: "rewind", A: "ring", G: "grab", Q: "cheer" };
