// src/platform/services/aura-music.js — the Insane Levitation aura's music (Oof's Mountains
// of Doom, Level 6 reward; spec 05 §5.15). While YOU wear the aura, the song you picked
// plays: "Amazing Pop" (original synth-pop), "Summit Chill" (a long, slow lo-fi piece that
// wanders through five keys for about 13 1/2 minutes before it comes round again), or nothing.
//
// Everything is generated here: no audio file, nothing downloaded, no sample of anything.
// The melodies, chords and drum parts below were written (or, for Summit Chill, composed by
// a seeded random walk) for this file.
//
// Routing: every voice goes song bus -> compressor -> the ENGINE's music bus
// (audio.getBus().music), so the player's music volume, master volume and mute apply as
// they do to Place music. Only the local player's own aura ever plays: the controller reads
// the LOCAL avatar state; a remote wearer's aura is lights only.
//
// scoreBar(mode, bar) is pure (no WebAudio) so tools/doomitems.test.mjs can check the songs.

import { setBeatSource } from "./avatar/beat.js";

export const AURA_ITEM_ID = "aura_insane_levitate";
export const SONGS = Object.freeze({
  pop: Object.freeze({ id: "pop", title: "Amazing Pop", bpm: 124, bars: 32 }),
  chill: Object.freeze({ id: "chill", title: "Summit Chill", bpm: 76, bars: 256 }),
});
export const MUSIC_CHOICES = Object.freeze([
  { id: "pop", label: "Amazing Pop", icon: "🎤" },
  { id: "chill", label: "Summit Chill", icon: "☁️" },
  { id: "none", label: "No music", icon: "🔇" },
]);

const LOOKAHEAD_S = 0.45;
const PUMP_MS = 60;
const FADE_IN_S = 0.9;
const FADE_OUT_S = 0.6;
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

// =====================================================================================
// The score. An event: { b: beat offset within the bar (0..4), i: instrument, ...args }.
// =====================================================================================

// ---- Amazing Pop: 124 BPM, A minor / C major, vi-IV-I-V, a 32-bar form ---------------
const POP_PROG = [
  { name: "Am", bass: 45, chord: [57, 60, 64] },
  { name: "F", bass: 41, chord: [57, 60, 65] },
  { name: "C", bass: 48, chord: [55, 60, 64] },
  { name: "G", bass: 43, chord: [55, 59, 62] },
];
// The chorus hook — [step16, midi, len16] per bar, one bar per chord.
const POP_HOOK = [
  [[0, 76, 2], [2, 76, 2], [4, 79, 2], [6, 76, 1], [7, 74, 1], [8, 72, 3], [12, 74, 2], [14, 76, 2]],
  [[0, 77, 2], [2, 76, 2], [4, 74, 2], [6, 72, 2], [8, 74, 4], [12, 69, 2], [14, 72, 2]],
  [[0, 76, 2], [2, 76, 2], [4, 79, 2], [6, 81, 2], [8, 79, 3], [11, 76, 1], [12, 74, 2], [14, 72, 2]],
  [[0, 74, 3], [3, 76, 1], [4, 74, 2], [6, 71, 2], [8, 67, 4], [12, 71, 2], [14, 74, 2]],
];
const POP_HOOK_END = [[0, 74, 2], [2, 76, 2], [4, 79, 2], [6, 83, 2], [8, 84, 8]];
const POP_VERSE = [
  [[0, 69, 2], [4, 72, 2], [6, 71, 1], [7, 69, 1], [8, 67, 4]],
  [[0, 65, 2], [2, 67, 2], [4, 69, 4], [10, 72, 2], [12, 69, 4]],
  [[0, 67, 2], [4, 72, 2], [6, 74, 2], [8, 76, 4], [12, 74, 2], [14, 72, 2]],
  [[0, 71, 4], [4, 74, 2], [8, 67, 6]],
];
// sections of 4 bars: intro, verse, verse+melody, pre-chorus, chorus, chorus 2, drop, final
const POP_SECTIONS = ["intro", "verse", "verse2", "pre", "chorus", "chorus2", "drop", "final"];

// The diatonic (C major) third above a note — the final chorus's harmony line.
const C_MAJOR = [0, 2, 4, 5, 7, 9, 11];
function thirdAbove(m) {
  const pc = ((m % 12) + 12) % 12;
  const deg = C_MAJOR.indexOf(pc);
  if (deg < 0) return m + 3;
  const up = C_MAJOR[(deg + 2) % 7] + (deg + 2 >= 7 ? 12 : 0);
  return m + (up - pc);
}

function popBar(bar) {
  const ev = [];
  const sec = POP_SECTIONS[Math.floor((bar % 32) / 4)];
  const inSec = bar % 4;
  const ch = POP_PROG[bar % 4];
  const big = sec === "chorus" || sec === "chorus2" || sec === "final";
  const push = (b, i, o) => ev.push(Object.assign({ b, i }, o || {}));

  // drums
  const fourOnFloor = sec !== "intro" && !(sec === "pre" && inSec === 3) && !(sec === "drop" && inSec < 2);
  if (fourOnFloor) for (let q = 0; q < 4; q++) push(q, "kick", { v: 1 });
  if (sec === "intro" && inSec >= 2) { push(0, "kick", { v: 0.8 }); push(2, "kick", { v: 0.8 }); }
  if (sec === "drop" && inSec < 2) { push(0, "kick", { v: 0.9 }); push(2.5, "kick", { v: 0.7 }); }
  if (sec !== "intro") { push(1, "clap", { v: big ? 1 : 0.75 }); push(3, "clap", { v: big ? 1 : 0.75 }); }
  if (big) { push(1, "snare", { v: 0.55 }); push(3, "snare", { v: 0.55 }); }
  for (let s = 0; s < 16; s++) {
    if (sec === "intro" && inSec < 1) break;
    if (s % 4 === 2 && big) push(s / 4, "hat", { v: 0.55, open: true });
    else if (s % 2 === 0 || sec !== "intro") push(s / 4, "hat", { v: s % 4 === 0 ? 0.32 : 0.2 });
  }
  if (sec === "pre") {
    const step = inSec < 2 ? 1 : inSec === 2 ? 0.5 : 0.25;
    for (let b = 0; b < 4; b += step) push(b, "snare", { v: 0.3 + 0.6 * ((inSec * 4 + b) / 16) });
    if (inSec === 3) push(0, "riser", { len: 4 });
  }
  if (inSec === 0 && (big || sec === "verse" || sec === "drop")) push(0, "crash", { v: big ? 0.8 : 0.5 });

  // pump: the chord bus ducks on every kick, the sidechain "breathing" of the genre
  if (fourOnFloor) for (let q = 0; q < 4; q++) push(q, "pump");

  // bass — offbeat octaves in verses, driving eighths in the choruses
  if (sec !== "intro" || inSec >= 2) {
    for (let e = 0; e < 8; e++) {
      const b = e / 2;
      if (big) push(b, "bass", { m: ch.bass + (e % 2 ? 12 : 0), len: 0.45, v: 0.9 });
      else if (e % 2) push(b, "bass", { m: ch.bass + (e % 4 === 3 ? 12 : 0), len: 0.4, v: 0.8 });
    }
  }

  // chords — filtered pad in the intro, stabs in the pre, full supersaw in the choruses
  if (sec === "intro") push(0, "pad", { notes: ch.chord, len: 4, cut: 500 + 600 * inSec, v: 0.7 });
  else if (sec === "pre") for (let e = 0; e < 8; e++) push(e / 2, "stab", { notes: ch.chord.map((n) => n + 12), len: 0.3, v: 0.7 });
  else if (big) push(0, "pad", { notes: [ch.bass + 12, ...ch.chord, ch.chord[0] + 12], len: 4, cut: 3200, v: 1 });
  else push(0, "pad", { notes: ch.chord, len: 4, cut: 1500, v: 0.7 });

  // arp — the sparkle on top
  if (sec === "verse" || sec === "verse2" || sec === "chorus2" || sec === "final" || sec === "drop") {
    const tones = [ch.chord[0] + 12, ch.chord[1] + 12, ch.chord[2] + 12, ch.chord[1] + 24];
    const order = [0, 1, 2, 3, 2, 1, 2, 3];
    for (let s = 0; s < 16; s++) push(s / 4, "arp", { m: tones[order[s % 8]], len: 0.2, v: s % 4 === 0 ? 0.8 : 0.55 });
  }

  // melody
  const lead = (line, opts) => { for (const [s, m, l] of line) push(s / 4, "lead", Object.assign({ m, len: l / 4 }, opts)); };
  if (sec === "verse2") lead(POP_VERSE[inSec], { v: 0.75 });
  if (sec === "intro" && inSec >= 2) lead(POP_HOOK[inSec], { v: 0.5, soft: true });
  if (sec === "chorus" || sec === "final") lead(POP_HOOK[inSec], { v: 1 });
  if (sec === "chorus2") lead(inSec === 3 ? POP_HOOK_END : POP_HOOK[inSec], { v: 1 });
  if (sec === "final") for (const [s, m, l] of POP_HOOK[inSec]) push(s / 4, "lead", { m: thirdAbove(m), len: l / 4, v: 0.45 });
  if (sec === "drop") lead(POP_HOOK[inSec], { v: 0.7, soft: true });
  return ev;
}

// ---- Summit Chill: 76 BPM, a 256-bar (about 13 1/2 minute) form that never loops early ----
// Sixteen 16-bar sections walk through five keys (D, G, C, F, A, then home to D), each with
// its own progression, feel and lead voice. The notes inside a section are composed by a
// seeded random walk (the same seed always writes the same song, so scoreBar stays pure):
// the melody steps through the scale and lands on chord tones on the strong beats, every
// second phrase answers the one before it with the same rhythm and new notes, and the bass,
// keys and drums each vary bar by bar. Nothing repeats note for note before the song ends.

const CHILL_BARS = 256;
const MAJOR = [0, 2, 4, 5, 7, 9, 11];

// mulberry32: a tiny seeded PRNG, so every bar is the same every time it is scored.
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Progressions as scale degrees (0 = I). Every chord is a diatonic 7th (maj7, m7, dom7).
const CHILL_PROGS = [
  [0, 2, 3, 4],   // Imaj7  iii7  IVmaj7 V7
  [1, 4, 0, 5],   // ii7    V7    Imaj7  vi7
  [3, 2, 1, 0],   // IVmaj7 iii7  ii7    Imaj7
  [5, 3, 0, 4],   // vi7    IVmaj7 Imaj7 V7
  [3, 4, 2, 5],   // IVmaj7 V7    iii7   vi7
  [5, 1, 4, 0],   // vi7    ii7   V7     Imaj7
  [0, 5, 3, 1],   // Imaj7  vi7   IVmaj7 ii7
  [1, 2, 3, 4],   // ii7    iii7  IVmaj7 V7
];

// The plan. key: tonic pitch class; prog/prog2: progression for bars 0-7 / 8-15; per: bars
// per chord; parts: pad, ep (electric-piano comping), bass, drums (pattern 1-3, 0 none),
// arp, lead ("bell" | "flute" | "pluck" | "keys"), sparse (fewer melody notes).
const CHILL_PLAN = [
  { key: 2, prog: 0, prog2: 0, per: 2, pad: 1, ep: 1, drums: 0, lead: null },               // first light
  { key: 2, prog: 0, prog2: 6, per: 2, pad: 1, ep: 1, bass: 1, drums: 0, lead: "bell", sparse: 1 },
  { key: 2, prog: 1, prog2: 5, per: 2, ep: 1, bass: 1, drums: 1, lead: "flute" },
  { key: 2, prog: 1, prog2: 3, per: 1, ep: 1, bass: 1, drums: 2, lead: "keys", arp: 1 },
  { key: 7, prog: 2, prog2: 7, per: 2, pad: 1, bass: 1, drums: 3, lead: "pluck" },           // up to G
  { key: 7, prog: 3, prog2: 4, per: 2, ep: 1, bass: 1, drums: 1, lead: "bell", arp: 1 },
  { key: 7, prog: 4, prog2: 2, per: 2, pad: 1, drums: 0, lead: "bell", sparse: 1 },          // a breath
  { key: 0, prog: 5, prog2: 1, per: 2, pad: 1, ep: 1, bass: 1, drums: 0, lead: "flute" },     // down to C
  { key: 0, prog: 6, prog2: 7, per: 1, ep: 1, bass: 1, drums: 2, lead: "pluck", arp: 1 },
  { key: 0, prog: 3, prog2: 0, per: 2, ep: 1, bass: 1, drums: 3, lead: "flute" },
  { key: 5, prog: 2, prog2: 5, per: 2, pad: 1, ep: 1, drums: 0, lead: "keys", sparse: 1 },    // F, quiet
  { key: 5, prog: 7, prog2: 1, per: 2, ep: 1, bass: 1, drums: 1, lead: "bell" },
  { key: 5, prog: 4, prog2: 6, per: 1, pad: 1, bass: 1, drums: 2, lead: "flute", arp: 1 },
  { key: 9, prog: 0, prog2: 3, per: 2, ep: 1, bass: 1, drums: 3, lead: "pluck" },            // lift to A
  { key: 2, prog: 5, prog2: 2, per: 2, pad: 1, ep: 1, bass: 1, drums: 1, lead: "flute" },     // home to D
  { key: 2, prog: 6, prog2: 0, per: 2, pad: 1, ep: 1, bass: 1, drums: 0, lead: "bell", sparse: 1, outro: 1 },
];

// midi of scale degree `deg` (any integer) in `key`, counted up from C4 (60)
const degMidi = (key, deg) => 60 + key + MAJOR[((deg % 7) + 7) % 7] + 12 * Math.floor(deg / 7);
// the scale degree in `key` nearest to midi m (for walking the melody from a note)
function midiDeg(key, m) {
  let best = 0, bd = 1e9;
  for (let d = -14; d <= 21; d++) { const x = Math.abs(degMidi(key, d) - m); if (x < bd) { bd = x; best = d; } }
  return best;
}

function chillChord(key, deg) {
  const tones = [0, 2, 4, 6].map((k) => degMidi(key, deg + k));
  // close voicing in a mellow window, the 9th added on top of the maj7 and m7 chords
  const notes = [];
  for (const n of tones) { let m = n; while (m < 55) m += 12; while (m > 69) m -= 12; if (!notes.includes(m)) notes.push(m); }
  if (deg !== 4) { let n9 = degMidi(key, deg + 8); while (n9 < 67) n9 += 12; while (n9 > 77) n9 -= 12; if (!notes.includes(n9)) notes.push(n9); }
  notes.sort((x, y) => x - y);
  let bass = degMidi(key, deg); while (bass >= 48) bass -= 12; while (bass < 36) bass += 12;
  return { deg, bass, notes, pcs: tones.map((m) => ((m % 12) + 12) % 12) };
}

function chillChordAt(bar) {
  const sec = Math.floor(bar / 16), inSec = bar % 16, P = CHILL_PLAN[sec];
  const prog = CHILL_PROGS[inSec < 8 ? P.prog : P.prog2];
  const idx = Math.floor((inSec % 8) / P.per) % 4;
  return chillChord(P.key, prog[idx]);
}

// swing the off-eighths a touch, the lazy lo-fi feel
const swing = (b) => (Math.abs((b % 1) - 0.5) < 1e-6 ? b + 0.07 : b);

// One 4-bar melody phrase -> [[bar 0 notes], [bar 1], [bar 2], [bar 3]], notes as
// { b, m, len }. Rhythm comes from the "call" seed (shared by a phrase and its answer);
// the notes come from the phrase's own seed.
function chillPhrase(sec, phrase) {
  const P = CHILL_PLAN[sec];
  const rhythmRng = seeded(9001 + sec * 7919 + Math.floor(phrase / 2) * 104729);
  const noteRng = seeded(17 + sec * 6151 + phrase * 3571);
  const lo = P.lead === "pluck" || P.lead === "keys" ? 0 : 4;   // lowest scale degree (C4 + key = 0)
  const hi = lo + 8;
  const out = [[], [], [], []];
  let deg = lo + 2 + Math.floor(noteRng() * 4);
  for (let k = 0; k < 4; k++) {
    const bar = sec * 16 + phrase * 4 + k;
    const ch = chillChordAt(bar);
    // rhythm on an eighth grid; the 4th bar of a phrase breathes (one long note, then rest)
    const onsets = [];
    if (k === 3) {
      onsets.push(rhythmRng() < 0.5 ? 0 : 1);
      if (rhythmRng() < 0.4) onsets.unshift(-1);   // a pickup lands on the last eighth of bar 3
    } else {
      const dens = P.sparse ? 0.22 : 0.42;
      for (let s = 0; s < 8; s++) {
        const strong = s === 0 || s === 4 ? 0.35 : s % 2 ? -0.08 : 0.12;
        if (rhythmRng() < dens + strong) onsets.push(s);
      }
      if (!onsets.length) onsets.push(Math.floor(rhythmRng() * 3) * 2);
    }
    const realOnsets = onsets.filter((s) => s >= 0);
    for (let n = 0; n < realOnsets.length; n++) {
      const s = realOnsets[n];
      // walk: mostly steps, sometimes a skip, now and then a leap back toward the middle
      const r = noteRng();
      let step = r < 0.34 ? -1 : r < 0.68 ? 1 : r < 0.8 ? -2 : r < 0.92 ? 2 : (deg > lo + 4 ? -4 : 4);
      deg += step;
      if (deg < lo) deg = lo + (lo - deg);
      if (deg > hi) deg = hi - (deg - hi);
      // strong beats land on a chord tone (the nearest one)
      if (s === 0 || s === 4 || k === 3) {
        let bestD = deg, bd = 99;
        for (let d = deg - 2; d <= deg + 2; d++) {
          const pc = ((degMidi(P.key, d) % 12) + 12) % 12;
          if (ch.pcs.includes(pc) && Math.abs(d - deg) < bd) { bd = Math.abs(d - deg); bestD = d; }
        }
        deg = bestD;
      }
      const next = n + 1 < realOnsets.length ? realOnsets[n + 1] : 8;
      const len = k === 3 ? Math.max(2, (8 - s) / 2) : Math.max(0.4, (next - s) / 2 * (noteRng() < 0.25 ? 0.6 : 0.95));
      out[k].push({ b: s / 2, m: degMidi(P.key, deg), len });
    }
    if (onsets[0] === -1 && k === 3) {
      // the pickup into the next phrase: a scale step above or below the first note to come
      out[k].push({ b: 3.5, m: degMidi(P.key, deg + (noteRng() < 0.5 ? 1 : -1)), len: 0.45 });
    }
  }
  return out;
}

function chillBar(bar) {
  const ev = [];
  bar = ((bar % CHILL_BARS) + CHILL_BARS) % CHILL_BARS;
  const sec = Math.floor(bar / 16), inSec = bar % 16, P = CHILL_PLAN[sec];
  const rng = seeded(424242 + bar * 2654435761);
  const ch = chillChordAt(bar);
  const chordStart = inSec % P.per === 0;
  const push = (b, i, o) => ev.push(Object.assign({ b, i }, o || {}));
  const outroTail = P.outro && inSec >= 12;
  // a section fades its drums out over its last bar when the next one has none
  const nextP = CHILL_PLAN[(sec + 1) % CHILL_PLAN.length];
  const drums = P.drums && !(inSec === 15 && !nextP.drums && rng() < 0.6);

  // pad: one long chord per chord change; the outro holds a last Imaj9
  if (P.pad && chordStart && !outroTail) push(0, "warm", { notes: ch.notes, len: 4 * P.per, v: sec === 0 ? 0.6 + 0.4 * (inSec / 16) : 0.8 });
  if (outroTail && inSec === 12) push(0, "warm", { notes: chillChord(P.key, 0).notes, len: 15.9, v: 0.9 });

  // electric piano comping: a few different rhythms, chosen per bar
  if (P.ep && !outroTail) {
    const comp = [[[0, 1.6], [2.5, 1.2]], [[0, 3.6]], [[0.5, 1.2], [2, 0.9], [3.5, 0.45]], [[0, 1], [1.5, 0.9], [3, 0.9]], [[0, 2.4], [3.5, 0.45]]];
    const pick = comp[Math.floor(rng() * (P.drums ? comp.length : 2))];
    const roll = rng() < 0.5;
    for (const [b, l] of pick) push(swing(b), "ep", { notes: ch.notes, len: l, v: 0.75 + rng() * 0.2, roll });
  }
  if (outroTail && inSec === 12) push(0, "ep", { notes: chillChord(P.key, 0).notes, len: 6, v: 0.7, roll: true });

  // bass: roots with a passing note toward the next chord
  if (P.bass && !outroTail) {
    if (!P.drums) {
      if (chordStart) push(0, "sub", { m: ch.bass, len: 4 * P.per - 0.2, v: 0.5 });
    } else {
      push(0, "sub", { m: ch.bass, len: 1.4, v: 0.9 });
      const r = rng();
      if (r < 0.4) push(swing(2.5), "sub", { m: ch.bass + 7, len: 0.8, v: 0.7 });
      else if (r < 0.75) push(2, "sub", { m: ch.bass + 12, len: 0.4, v: 0.6 });
      const nextCh = chillChordAt(bar + 1);
      if (nextCh.bass !== ch.bass && rng() < 0.6) push(swing(3.5), "sub", { m: nextCh.bass + (nextCh.bass > ch.bass ? -1 : 1), len: 0.45, v: 0.65 });
      else if (rng() < 0.5) push(3, "sub", { m: ch.bass, len: 0.8, v: 0.6 });
    }
  }

  // drums: three lo-fi feels, with ghost notes and hat breaths that change every bar
  if (drums && !outroTail) {
    const kicks = P.drums === 1 ? [0, 2.5] : P.drums === 2 ? [0, 0.75, 2.25] : [0, 1.75];
    const snares = P.drums === 3 ? [2] : [1, 3];
    for (const k of kicks) push(swing(k), "lkick", { v: k === 0 ? 0.95 : 0.75 });
    if (rng() < 0.3) push(swing(3.5), "lkick", { v: 0.5 });
    for (const s of snares) push(s, "brush", { v: 0.85 + rng() * 0.15 });
    if (rng() < 0.35) push(swing(P.drums === 3 ? 3.5 : 2.75), "brush", { v: 0.3 });
    for (let e = 0; e < 8; e++) {
      if (rng() < 0.12) continue;                          // a dropped hat breathes
      push(swing(e / 2), "lhat", { v: e % 2 ? 0.55 + rng() * 0.2 : 0.8, open: e === 7 && rng() < 0.25 });
    }
    if (inSec === 15 && rng() < 0.7) { push(3, "brush", { v: 0.5 }); push(3.25, "brush", { v: 0.6 }); push(3.5, "brush", { v: 0.7 }); }
  }
  if (P.drums && inSec === 0) push(0, "swell", { v: 0.6 });

  // arp: soft plucked chord tones an octave up, gaps chosen by the dice
  if (P.arp && !outroTail) {
    const tones = ch.notes.map((n) => n + 12);
    const up = rng() < 0.5;
    for (let e = 0; e < 8; e++) {
      if (rng() < 0.25) continue;
      const i = up ? e % tones.length : (tones.length - 1 - (e % tones.length));
      push(swing(e / 2), "pluck", { m: tones[i], len: 0.45, v: 0.35 + rng() * 0.15, soft: true });
    }
  }

  // melody
  if (P.lead && !outroTail) {
    const ph = chillPhrase(sec, Math.floor(inSec / 4));
    const inst = P.lead === "keys" ? "ep" : P.lead;
    for (const n of ph[inSec % 4]) {
      if (inst === "ep") push(swing(n.b), "ep", { notes: [n.m + 12], len: n.len, v: 0.9, lead: true });
      else push(swing(n.b), inst, { m: n.m, len: n.len, v: 0.85 });
    }
  }
  // the outro's last notes: a slow falling bell line over the held chord
  if (outroTail) {
    const tonic = degMidi(P.key, 7);
    const line = { 12: [[0, 4], [2, 2]], 13: [[0, 1], [2, 0]], 14: [[0, -1]], 15: [] }[inSec] || [];
    for (const [b, d] of line) push(b, "bell", { m: degMidi(P.key, d + 7), len: 3, v: 0.6 });
    if (inSec === 14) push(2, "bell", { m: tonic, len: 6, v: 0.5 });
  }
  return ev;
}

// scoreBar(mode, bar) -> events for bar `bar` (bars count from 0 and loop the form).
export function scoreBar(mode, bar) {
  if (mode === "pop") return popBar(bar);
  if (mode === "chill") return chillBar(bar);
  return [];
}

// =====================================================================================
// The instrument rack — one per playing song; every method schedules at an absolute time.
// =====================================================================================

function createRack(ctx, out, mode) {
  const nodes = [];
  const keep = (n) => { nodes.push(n); return n; };
  // one shared noise buffer
  const noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 1.5), ctx.sampleRate);
  const nd = noise.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

  // buses: drums / bass / chords (pumped) / lead (with delay) (Amazing Pop)
  const mk = (gain) => { const g = keep(ctx.createGain()); g.gain.value = gain; g.connect(out); return g; };
  const drums = mk(0.9), bass = mk(0.7), leadBus = mk(0.5), arpBus = mk(0.22);
  const chordBus = keep(ctx.createGain()); chordBus.gain.value = 0.28;
  const chordPump = keep(ctx.createGain()); chordPump.gain.value = 1;
  chordBus.connect(chordPump); chordPump.connect(out);
  // a ping-pong-ish feedback delay for the lead and arp
  const dly = keep(ctx.createDelay(1)); const fb = keep(ctx.createGain()); const dlyOut = keep(ctx.createGain());
  fb.gain.value = 0.32; dlyOut.gain.value = 0.35;
  const dlyLp = keep(ctx.createBiquadFilter()); dlyLp.type = "lowpass"; dlyLp.frequency.value = 3200;
  dly.connect(dlyLp); dlyLp.connect(fb); fb.connect(dly); dlyLp.connect(dlyOut); dlyOut.connect(out);
  leadBus.connect(dly); arpBus.connect(dly);
  // Summit Chill: a warm bus (low-passed like an old tape) with a soft generated room
  let chillDry = null, verbIn = null;
  if (mode === "chill") {
    const warmLp = keep(ctx.createBiquadFilter()); warmLp.type = "lowpass"; warmLp.frequency.value = 5200; warmLp.Q.value = 0.4;
    warmLp.connect(out);
    chillDry = keep(ctx.createGain()); chillDry.gain.value = 0.8; chillDry.connect(warmLp);
    const len = Math.floor(ctx.sampleRate * 2.6);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    }
    const verb = keep(ctx.createConvolver()); verb.buffer = ir;
    verbIn = keep(ctx.createGain()); verbIn.gain.value = 1;
    const verbOut = keep(ctx.createGain()); verbOut.gain.value = 0.26;
    verbIn.connect(verb); verb.connect(verbOut); verbOut.connect(warmLp);
  }
  // a note's own gain into the chill bus, with `send` of it into the room
  function chillGain(send) {
    const g = ctx.createGain(); g.connect(chillDry || out);
    if (send && verbIn) { const sg = ctx.createGain(); sg.gain.value = send; g.connect(sg); sg.connect(verbIn); }
    return g;
  }

  function env(g, t, peak, a, hold, rel) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.setValueAtTime(peak, t + a + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + hold + rel);
    return t + a + hold + rel + 0.05;
  }
  function osc(type, freq, t, stop, dest, detune) {
    const o = ctx.createOscillator();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (detune) o.detune.setValueAtTime(detune, t);
    o.connect(dest); o.start(t); o.stop(stop);
    return o;
  }
  function noiseSrc(t, stop, dest) {
    const s = ctx.createBufferSource();
    s.buffer = noise; s.loop = true;
    s.connect(dest); s.start(t, Math.random() * 1.2); s.stop(stop);
    return s;
  }
  function filt(type, f, q, dest) {
    const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; if (q != null) b.Q.value = q;
    b.connect(dest); return b;
  }
  function gainTo(dest) { const g = ctx.createGain(); g.connect(dest); return g; }

  const I = {
    kick(t, e) {
      const g = gainTo(drums);
      const end = env(g, t, (e.rock ? 0.95 : 1.1) * e.v, 0.002, 0.03, e.rock ? 0.22 : 0.32);
      const o = osc("sine", 160, t, end, g);
      o.frequency.exponentialRampToValueAtTime(e.rock ? 55 : 44, t + 0.11);
      const c = gainTo(drums); env(c, t, 0.35 * e.v, 0.001, 0.002, 0.02);
      noiseSrc(t, t + 0.04, filt("highpass", 2500, 0.7, c));
    },
    snare(t, e) {
      const g = gainTo(drums);
      const end = env(g, t, 0.55 * e.v, 0.001, 0.01, e.rock ? 0.2 : 0.14);
      noiseSrc(t, end, filt("bandpass", e.rock ? 2200 : 1800, 0.6, g));
      const b = gainTo(drums); const e2 = env(b, t, 0.35 * e.v, 0.001, 0.005, 0.09);
      const o = osc("triangle", e.rock ? 200 : 185, t, e2, b); o.frequency.exponentialRampToValueAtTime(140, t + 0.08);
    },
    clap(t, e) {
      const g = gainTo(drums);
      const bp = filt("bandpass", 1300, 0.9, g);
      g.gain.setValueAtTime(0.0001, t);
      for (let k = 0; k < 3; k++) { g.gain.linearRampToValueAtTime(0.5 * e.v, t + k * 0.011 + 0.001); g.gain.linearRampToValueAtTime(0.08, t + k * 0.011 + 0.009); }
      g.gain.linearRampToValueAtTime(0.42 * e.v, t + 0.035);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      noiseSrc(t, t + 0.25, bp);
    },
    hat(t, e) {
      const g = gainTo(drums);
      const end = env(g, t, 0.22 * e.v, 0.001, 0.002, e.open ? 0.22 : 0.04);
      noiseSrc(t, end, filt("highpass", 7500, 0.8, g));
    },
    crash(t, e) {
      const g = gainTo(drums);
      const end = env(g, t, 0.28 * e.v, 0.002, 0.02, 1.5);
      noiseSrc(t, end, filt("highpass", 4800, 0.5, g));
    },
    tom(t, e) {
      const g = gainTo(drums);
      const end = env(g, t, 0.7 * e.v, 0.002, 0.01, 0.25);
      const o = osc("sine", mtof(e.m), t, end, g); o.frequency.exponentialRampToValueAtTime(mtof(e.m) * 0.6, t + 0.2);
    },
    riser(t, e, spb) {
      const len = e.len * spb;
      const g = gainTo(drums);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.22, t + len); g.gain.linearRampToValueAtTime(0.0001, t + len + 0.05);
      const f = filt("bandpass", 400, 2, g); f.frequency.exponentialRampToValueAtTime(7000, t + len);
      noiseSrc(t, t + len + 0.1, f);
    },
    pump(t, e, spb) {
      chordPump.gain.setValueAtTime(0.25, t);
      chordPump.gain.linearRampToValueAtTime(1, t + spb * 0.55);
    },
    bass(t, e, spb) {
      const g = gainTo(bass);
      const end = env(g, t, 0.55 * e.v, 0.004, e.len * spb * 0.6, 0.08);
      const lp = filt("lowpass", 1200, 4, g);
      lp.frequency.setValueAtTime(1600, t); lp.frequency.exponentialRampToValueAtTime(320, t + 0.18);
      osc("sawtooth", mtof(e.m), t, end, lp);
      osc("square", mtof(e.m - 12), t, end, lp);
    },
    rbass(t, e, spb) {
      const g = gainTo(bass);
      const end = env(g, t, 0.6 * e.v, 0.003, e.len * spb * 0.7, 0.06);
      const lp = filt("lowpass", 900, 1.5, g);
      osc("sawtooth", mtof(e.m), t, end, lp);
      osc("triangle", mtof(e.m), t, end, g);
    },
    pad(t, e, spb) {
      const len = e.len * spb;
      const g = gainTo(chordBus);
      const end = env(g, t, 0.32 * e.v, 0.02, len - 0.12, 0.25);
      const lp = filt("lowpass", e.cut || 2400, 0.8, g);
      for (const m of e.notes) for (const d of [-14, 0, 14]) osc("sawtooth", mtof(m), t, end, lp, d);
    },
    stab(t, e, spb) {
      const g = gainTo(chordBus);
      const end = env(g, t, 0.4 * e.v, 0.003, e.len * spb * 0.4, 0.1);
      const lp = filt("lowpass", 2800, 1, g);
      for (const m of e.notes) for (const d of [-10, 10]) osc("sawtooth", mtof(m), t, end, lp, d);
    },
    arp(t, e, spb) {
      const g = gainTo(arpBus);
      const end = env(g, t, 0.5 * e.v, 0.002, 0.02, e.len * spb);
      const lp = filt("lowpass", 3000, 2, g);
      lp.frequency.setValueAtTime(4200, t); lp.frequency.exponentialRampToValueAtTime(900, t + 0.15);
      osc("square", mtof(e.m), t, end, lp);
    },
    lead(t, e, spb) {
      const len = e.len * spb;
      const g = gainTo(leadBus);
      const end = env(g, t, (e.soft ? 0.3 : 0.5) * e.v, 0.008, Math.max(0.02, len - 0.06), 0.12);
      const lp = filt("lowpass", e.soft ? 1600 : 3800, 1.2, g);
      const vib = ctx.createOscillator(); const vg = ctx.createGain();
      vib.frequency.value = 5.5; vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(e.soft ? 4 : 9, t + Math.min(0.3, len));
      vib.connect(vg); vib.start(t); vib.stop(end);
      for (const [type, d] of [["sawtooth", -7], ["square", 7]]) {
        const o = osc(type, mtof(e.m), t, end, lp, d);
        vg.connect(o.detune);
      }
    },
    // ---- Summit Chill's voices: all through a warm low-passed bus with a soft room ----
    lkick(t, e) {
      const g = chillGain(0);
      const end = env(g, t, 0.75 * e.v, 0.003, 0.03, 0.32);
      const o = osc("sine", 120, t, end, g);
      o.frequency.exponentialRampToValueAtTime(46, t + 0.13);
    },
    brush(t, e) {
      const g = chillGain(0.25);
      const end = env(g, t, 0.26 * e.v, 0.006, 0.02, 0.2);
      noiseSrc(t, end, filt("bandpass", 1900, 0.55, g));
      const b = chillGain(0); const e2 = env(b, t, 0.12 * e.v, 0.002, 0.005, 0.08);
      osc("triangle", 190, t, e2, b);
    },
    lhat(t, e) {
      const g = chillGain(0.15);
      const end = env(g, t, 0.09 * e.v, 0.002, 0.003, e.open ? 0.28 : 0.045);
      noiseSrc(t, end, filt("highpass", 6500, 0.7, g));
    },
    swell(t, e, spb) {
      // a soft breath of filtered noise leading into a section
      const g = chillGain(0.6);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.05 * e.v, t + 0.4);
      g.gain.exponentialRampToValueAtTime(0.0001, t + spb * 3);
      const f = filt("bandpass", 600, 1.2, g); f.frequency.exponentialRampToValueAtTime(2400, t + spb * 3);
      noiseSrc(t, t + spb * 3 + 0.1, f);
    },
    ep(t, e, spb) {
      // a Rhodes-ish tine: a sine carrier FM'd by a sine at the same pitch, its brightness
      // falling away fast, rolled a few ms per note when e.roll
      const len = e.len * spb;
      e.notes.forEach((m, k) => {
        const ts = t + (e.roll ? k * 0.022 : 0);
        const f = mtof(m);
        const g = chillGain(e.lead ? 0.35 : 0.22);
        const amp = (e.lead ? 0.2 : 0.085) * e.v;
        const end = env(g, ts, amp, 0.004, Math.max(0.02, len * 0.35), len * 0.75 + 0.35);
        const c = osc("sine", f, ts, end, g);
        const mod = ctx.createOscillator(); mod.type = "sine"; mod.frequency.setValueAtTime(f, ts);
        const mg = ctx.createGain();
        mg.gain.setValueAtTime(f * 1.4, ts); mg.gain.exponentialRampToValueAtTime(f * 0.08, ts + 0.5);
        mod.connect(mg); mg.connect(c.frequency); mod.start(ts); mod.stop(end);
      });
    },
    warm(t, e, spb) {
      const len = e.len * spb;
      const g = chillGain(0.5);
      const att = Math.min(1.6, len * 0.3);
      const end = env(g, t, 0.085 * e.v, att, Math.max(0.05, len - att - 0.2), 1.4);
      const lp = filt("lowpass", 950, 0.5, g);
      for (const m of e.notes) for (const d of [-9, 9]) osc("triangle", mtof(m), t, end, lp, d);
    },
    sub(t, e, spb) {
      const g = chillGain(0);
      const end = env(g, t, 0.42 * e.v, 0.012, Math.max(0.02, e.len * spb * 0.75), 0.18);
      const lp = filt("lowpass", 520, 0.7, g);
      osc("sine", mtof(e.m), t, end, g);
      osc("triangle", mtof(e.m), t, end, lp);
    },
    bell(t, e, spb) {
      const f = mtof(e.m);
      const g = chillGain(0.55);
      const end = env(g, t, 0.11 * e.v, 0.003, 0.02, Math.max(1.2, e.len * spb * 0.9));
      const c = osc("sine", f, t, end, g);
      const mod = ctx.createOscillator(); mod.type = "sine"; mod.frequency.setValueAtTime(f * 3.5, t);
      const mg = ctx.createGain();
      mg.gain.setValueAtTime(f * 2.2, t); mg.gain.exponentialRampToValueAtTime(f * 0.05, t + 0.9);
      mod.connect(mg); mg.connect(c.frequency); mod.start(t); mod.stop(end);
    },
    flute(t, e, spb) {
      const len = e.len * spb;
      const f = mtof(e.m);
      const g = chillGain(0.45);
      const end = env(g, t, 0.11 * e.v, 0.07, Math.max(0.02, len - 0.12), 0.25);
      const lp = filt("lowpass", 2600, 0.6, g);
      const vib = ctx.createOscillator(); const vg = ctx.createGain();
      vib.frequency.value = 4.8; vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(len > 0.5 ? 12 : 0, t + Math.min(0.5, len));
      vib.connect(vg); vib.start(t); vib.stop(end);
      const a = osc("sine", f, t, end, lp); vg.connect(a.detune);
      const b2 = ctx.createGain(); b2.gain.value = 0.18; b2.connect(lp);
      const h = osc("triangle", f * 2, t, end, b2); vg.connect(h.detune);
      // breath: a little band of noise at the note's start
      const br = chillGain(0.3); env(br, t, 0.025 * e.v, 0.03, 0.04, 0.12);
      noiseSrc(t, t + 0.3, filt("bandpass", Math.min(8000, f * 3), 2, br));
    },
    pluck(t, e, spb) {
      const g = chillGain(e.soft ? 0.4 : 0.35);
      const end = env(g, t, (e.soft ? 0.07 : 0.13) * e.v, 0.003, 0.02, Math.max(0.25, e.len * spb));
      const lp = filt("lowpass", 3000, 1.5, g);
      lp.frequency.setValueAtTime(3200, t); lp.frequency.exponentialRampToValueAtTime(500, t + 0.3);
      osc("triangle", mtof(e.m), t, end, lp);
      osc("sawtooth", mtof(e.m), t, end, lp, 5);
    },
  };

  return {
    I,
    dispose() {
      for (const n of nodes) { try { n.disconnect(); } catch { /* fine */ } }
      nodes.length = 0;
    },
  };
}

// =====================================================================================
// createAuraMusic({ getBus, startBar? }) -> the song player
//   getBus: audio.getBus (null until the AudioContext exists — asked on every play/pump)
//   startBar: the bar a song starts on (default 0; the offline WAV renderer starts mid-song)
// =====================================================================================

export function createAuraMusic(deps = {}) {
  let mode = null, bus = null, rack = null, songGain = null, comp = null;
  let timer = null, nextBar = 0, nextBarTime = 0, songStart = 0, spb = 0.5, bars = 0;

  function pump() {
    if (!mode || !bus) return;
    const ctx = bus.ctx;
    const now = ctx.currentTime;
    // fell behind (a hidden tab's throttled timer): skip ahead rather than burst-schedule
    if (nextBarTime < now - 0.05) {
      const skip = Math.ceil((now - nextBarTime) / (spb * 4));
      nextBar += skip; nextBarTime += skip * spb * 4;
    }
    let guard = 0;
    while (nextBarTime < now + LOOKAHEAD_S && guard++ < 4) {
      const events = scoreBar(mode, nextBar % bars);
      for (const e of events) {
        const t = nextBarTime + e.b * spb;
        if (t < now - 0.01) continue;
        const fn = rack.I[e.i];
        if (!fn) continue;
        try { fn(t, e, spb); } catch { /* one bad voice never stops the song */ }
      }
      nextBar++;
      nextBarTime += spb * 4;
    }
  }

  function play(next) {
    if (!SONGS[next]) { stop(); return false; }
    if (mode === next && bus) return true;
    const b = typeof deps.getBus === "function" ? deps.getBus() : null;
    if (!b || !b.ctx || !b.music) return false;      // no AudioContext yet: ask again later
    stop(true);
    bus = b;
    const ctx = b.ctx;
    mode = next;
    const song = SONGS[next];
    spb = 60 / song.bpm;
    bars = song.bars;
    songGain = ctx.createGain();
    songGain.gain.setValueAtTime(0.0001, ctx.currentTime);
    // a song started mid-way (the offline renderer) comes in at full level, no fade
    if (deps.startBar > 0) songGain.gain.setValueAtTime(0.9, ctx.currentTime);
    else songGain.gain.exponentialRampToValueAtTime(0.9, ctx.currentTime + FADE_IN_S);
    comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -12; comp.ratio.value = 4; comp.attack.value = 0.005; comp.release.value = 0.2;
    songGain.connect(comp); comp.connect(b.music);
    rack = createRack(ctx, songGain, next);
    songStart = ctx.currentTime + 0.12;
    nextBar = Math.max(0, deps.startBar | 0);
    nextBarTime = songStart;
    setBeatSource(() => (mode && bus ? { beat: Math.max(0, (bus.ctx.currentTime - songStart) / spb), bpm: song.bpm } : null));
    pump();
    timer = setInterval(pump, PUMP_MS);
    return true;
  }

  function stop(immediate) {
    if (timer) { clearInterval(timer); timer = null; }
    setBeatSource(null);
    if (!mode) return;
    const ctx = bus.ctx, g = songGain, r = rack, c = comp;
    mode = null;
    const now = ctx.currentTime;
    const fade = immediate ? 0.05 : FADE_OUT_S;
    try {
      g.gain.cancelScheduledValues(now);
      g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + fade);
    } catch { /* fine */ }
    setTimeout(() => { try { g.disconnect(); c.disconnect(); } catch { /* fine */ } r.dispose(); }, fade * 1000 + 400);
    rack = null; songGain = null; comp = null;
  }

  return {
    play,
    stop: () => stop(false),
    current: () => mode,
    beat: () => (mode && bus ? (bus.ctx.currentTime - songStart) / spb : null),
    dispose: () => stop(true),
  };
}

// =====================================================================================
// The controller: follows the LOCAL avatar. Wearing the aura with a song picked -> that
// song plays and the Place's own track is paused; anything else -> silence and the
// Place's track comes back.
//   deps: { avatar (the service module), audio (engine facade), placeTrack: () => id|null }
// =====================================================================================

export function createAuraMusicController(deps) {
  const { avatar, audio } = deps;
  const player = createAuraMusic({
    getBus: () => (audio && typeof audio.getBus === "function" ? audio.getBus() : null),
  });
  let pausedPlaceMusic = false, acc = 0;
  const listeners = new Set();

  function wanted() {
    if (!avatar || typeof avatar.getState !== "function") return null;
    let st = null;
    try { st = avatar.getState(); } catch { return null; }
    if (!st || !st.equipped || st.equipped.aura !== AURA_ITEM_ID) return null;
    const pick = typeof avatar.getAuraMusic === "function" ? avatar.getAuraMusic() : "pop";
    return SONGS[pick] ? pick : null;
  }
  function wearing() {
    try { const st = avatar.getState(); return Boolean(st && st.equipped && st.equipped.aura === AURA_ITEM_ID); } catch { return false; }
  }
  function silencePlace() {
    if (audio && typeof audio.currentTrack === "function" && audio.currentTrack()) {
      try { audio.stopMusic({ fadeMs: 600 }); } catch { /* fine */ }
      pausedPlaceMusic = true;
    }
  }
  function sync() {
    const want = wanted();
    if (want) {
      if (player.current() !== want) {
        const started = player.play(want);
        if (started) silencePlace();
      }
    } else if (player.current()) {
      player.stop();
      if (pausedPlaceMusic && audio && typeof audio.playMusic === "function") {
        const track = typeof deps.placeTrack === "function" ? deps.placeTrack() : null;
        if (track) { try { audio.playMusic(track); } catch { /* fine */ } }
      }
      pausedPlaceMusic = false;
    }
    for (const fn of listeners) { try { fn(state()); } catch { /* fine */ } }
  }
  function state() {
    return { wearing: wearing(), choice: typeof avatar.getAuraMusic === "function" ? avatar.getAuraMusic() : "pop", playing: player.current() };
  }
  const off = avatar && typeof avatar.onChange === "function" ? avatar.onChange(sync) : null;

  return {
    sync,
    // tick(dt) — once a sim step from the shell. Once a second: start the song if the
    // AudioContext only now exists, and re-silence a Place that restarted its own track.
    tick(dt) {
      acc += dt;
      if (acc < 1) return;
      acc = 0;
      const want = wanted();
      if (want && player.current() !== want) sync();
      else if (player.current()) silencePlace();
    },
    onState(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    state,
    player,
    dispose() { if (off) off(); player.dispose(); listeners.clear(); },
  };
}
