// src/platform/services/aura-music.js — the Insane Levitation aura's music (Oof's Mountains
// of Doom, Level 6 reward; spec 05 §5.15). While YOU wear the aura, the song you picked
// plays: "Amazing Pop" (original synth-pop), "Swamp Rock" (an original rock instrumental
// with a gruff ogre chanting "What are you doing in my swamp?!", chopped into the beat), or
// nothing.
//
// Everything is generated here: no audio file, nothing downloaded, no sample of anything.
// The melodies, riffs and drum parts below were written for this file. The voice is the
// browser's own SpeechSynthesis (pitched right down) doubled by a small formant synth — a
// sawtooth "throat" through three vowel filters and a growl — which also stands in alone
// whenever speech is missing or has no voices. Feature-detected: no speech, no error.
//
// Routing: every voice goes song bus -> compressor -> the ENGINE's music bus
// (audio.getBus().music), so the player's music volume, master volume and mute apply as
// they do to Place music. SpeechSynthesis cannot be routed through WebAudio, so its volume
// is set from those same settings on every line, and nothing is said while muted or while
// the tab is hidden. Only the local player's own aura ever plays: the controller reads the
// LOCAL avatar state; a remote wearer's aura is lights only.
//
// scoreBar(mode, bar) is pure (no WebAudio) so tools/doomitems.test.mjs can check the songs.

import { setBeatSource } from "./avatar/beat.js";

export const AURA_ITEM_ID = "aura_insane_levitate";
export const SONGS = Object.freeze({
  pop: Object.freeze({ id: "pop", title: "Amazing Pop", bpm: 124, bars: 32 }),
  swamp: Object.freeze({ id: "swamp", title: "Swamp Rock", bpm: 150, bars: 16 }),
});
export const MUSIC_CHOICES = Object.freeze([
  { id: "pop", label: "Amazing Pop", icon: "🎤" },
  { id: "swamp", label: "Swamp Rock", icon: "🎸" },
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

// ---- Swamp Rock: 150 BPM, E minor, drop-D riffs, a 16-bar form -----------------------
// riff bars: [step16, root midi, len16, palm-muted?]
const SWAMP_RIFF = [
  [[0, 40, 2, 1], [2, 40, 2, 1], [4, 43, 2, 0], [6, 40, 2, 1], [8, 45, 2, 0], [10, 40, 2, 1], [12, 46, 1, 0], [13, 45, 3, 0]],
  [[0, 40, 2, 1], [2, 40, 2, 1], [4, 38, 2, 0], [6, 40, 2, 1], [8, 43, 3, 0], [11, 42, 1, 0], [12, 43, 4, 0]],
];
const SWAMP_CHORUS = [40, 48, 50, 47];   // E5 C5 D5 B5 power chords, one per bar
// The chant: syllables { s: text, v: vowel, pre/post consonant, b: beat, len: beats }.
const FULL_LINE = "What are you doing in my swamp?!";
const LINE_SYL = [
  { s: "what", pre: "w", v: "a", post: "t", b: 0, len: 0.5 },
  { s: "are", v: "o", post: "r", b: 0.75, len: 0.25 },
  { s: "you", pre: "y", v: "u", b: 1, len: 0.5 },
  { s: "do", pre: "d", v: "u", b: 1.5, len: 0.5 },
  { s: "ing", v: "i", post: "n", b: 2, len: 0.5 },
  { s: "in", v: "ih", post: "n", b: 2.5, len: 0.5 },
  { s: "my", pre: "m", v: "ai", b: 3, len: 0.5 },
  { s: "swamp", pre: "s", v: "a", post: "m", b: 3.5, len: 2.2, accent: true },
];
const CHOPS = {
  swamp: { text: "Swamp!", syl: [{ s: "swamp", pre: "s", v: "a", post: "m", b: 0, len: 0.45, accent: true }] },
  myswamp: { text: "My swamp!", syl: [{ s: "my", pre: "m", v: "ai", b: 0, len: 0.4 }, { s: "swamp", pre: "s", v: "a", post: "m", b: 0.5, len: 0.8, accent: true }] },
  whatareyou: { text: "What are you", syl: [{ s: "what", pre: "w", v: "a", post: "t", b: 0, len: 0.3 }, { s: "are", v: "o", b: 0.33, len: 0.25 }, { s: "you", pre: "y", v: "u", b: 0.66, len: 0.3 }] },
  doing: { text: "DOING", syl: [{ s: "do", pre: "d", v: "u", b: 0, len: 0.45, accent: true }, { s: "ing", v: "i", post: "n", b: 0.5, len: 0.45 }] },
  inmyswamp: { text: "in my SWAMP!", syl: [{ s: "in", v: "ih", post: "n", b: 0, len: 0.3 }, { s: "my", pre: "m", v: "ai", b: 0.33, len: 0.3 }, { s: "swamp", pre: "s", v: "a", post: "m", b: 0.66, len: 1, accent: true }] },
  what: { text: "What?!", syl: [{ s: "what", pre: "w", v: "a", post: "t", b: 0, len: 0.4, accent: true }] },
};
export const SWAMP_LINE = FULL_LINE;

function swampBar(bar) {
  const ev = [];
  const sec = Math.floor((bar % 16) / 4); // 0 intro, 1 verse, 2 chorus, 3 breakdown
  const inSec = bar % 4;
  const push = (b, i, o) => ev.push(Object.assign({ b, i }, o || {}));
  const vox = (b, key) => {
    if (key === "line") push(b, "vox", { text: FULL_LINE, syl: LINE_SYL, rate: 1.0 });
    else push(b, "vox", { text: CHOPS[key].text, syl: CHOPS[key].syl, rate: 1.15 });
  };

  // guitars + bass
  if (sec === 2) {
    const root = SWAMP_CHORUS[inSec];
    push(0, "gtr", { m: root, len: 2.4, v: 1 });
    push(2.5, "gtr", { m: root, len: 0.45, v: 0.8, mute: true });
    push(3, "gtr", { m: root, len: 1, v: 0.95 });
    for (let e = 0; e < 8; e++) push(e / 2, "rbass", { m: root - 12 + (root < 44 ? 12 : 0), len: 0.45, v: 0.9 });
  } else if (sec === 3) {
    for (let s = 0; s < 16; s++) {
      const acc = s === 0 || s === 3 || s === 6 || s === 10 || s === 12;
      if (inSec === 3 && s >= 12) break;
      push(s / 4, "gtr", { m: acc && s === 10 ? 46 : 40, len: acc ? 0.3 : 0.18, v: acc ? 1 : 0.7, mute: !acc });
      if (s % 2 === 0) push(s / 4, "rbass", { m: 28, len: 0.22, v: 0.9 });
    }
  } else {
    const riff = SWAMP_RIFF[inSec % 2];
    for (const [s, m, l, mute] of riff) {
      push(s / 4, "gtr", { m, len: l / 4 * 0.95, v: mute ? 0.75 : 1, mute: !!mute });
      if (!(sec === 0 && inSec < 2)) push(s / 4, "rbass", { m: m - 12, len: l / 4 * 0.9, v: 0.85 });
    }
  }

  // drums
  const drums = !(sec === 0 && inSec < 2);
  if (drums) {
    if (sec === 3) {
      for (let s = 0; s < 16; s++) push(s / 4, "kick", { v: s % 2 ? 0.7 : 1, rock: true });
      push(1, "snare", { v: 1, rock: true }); push(3, "snare", { v: 1, rock: true });
      for (let q = 0; q < 4; q++) push(q, "hat", { v: 0.4, open: true });
      if (inSec === 3) for (let s = 12; s < 16; s++) push(s / 4, "tom", { m: 50 - (s - 12) * 4, v: 0.9 });
    } else {
      const kicks = sec === 2 ? [0, 0.75, 2, 2.5] : [0, 1.5, 2, 2.75];
      for (const k of kicks) push(k, "kick", { v: 1, rock: true });
      push(1, "snare", { v: 1, rock: true }); push(3, "snare", { v: 1, rock: true });
      for (let e = 0; e < 8; e++) push(e / 2, "hat", { v: sec === 2 ? 0.45 : 0.32, open: sec === 2 && e % 2 === 1 });
      if (sec === 1 && inSec === 3) { push(3.5, "tom", { m: 48, v: 0.8 }); push(3.75, "tom", { m: 43, v: 0.8 }); }
    }
    if (inSec === 0 || sec === 2 || (sec === 0 && inSec === 2)) push(0, "crash", { v: 0.85 });
  }

  // the ogre
  if (sec === 0 && inSec === 2) vox(0, "line");
  if (sec === 1) {
    if (inSec === 0) vox(0, "line");
    if (inSec === 2) { vox(0, "swamp"); vox(1, "swamp"); vox(2.5, "myswamp"); }
    if (inSec === 3) { vox(0, "whatareyou"); vox(1.5, "whatareyou"); vox(3, "doing"); }
  }
  if (sec === 2 && (inSec === 0 || inSec === 2)) vox(0, "line");
  if (sec === 3) {
    if (inSec === 0) for (let q = 0; q < 4; q++) vox(q, "swamp");
    if (inSec === 1) { vox(0, "what"); vox(0.5, "what"); vox(1, "whatareyou"); vox(2.5, "doing"); }
    if (inSec === 2) { vox(0, "inmyswamp"); vox(2, "inmyswamp"); }
    if (inSec === 3) vox(0, "myswamp");
  }
  return ev;
}

// scoreBar(mode, bar) -> events for bar `bar` (bars count from 0 and loop the form).
export function scoreBar(mode, bar) {
  if (mode === "pop") return popBar(bar);
  if (mode === "swamp") return swampBar(bar);
  return [];
}

// =====================================================================================
// The instrument rack — one per playing song; every method schedules at an absolute time.
// =====================================================================================

const VOWELS = {
  a: [730, 1090, 2440], o: [570, 840, 2410], u: [300, 870, 2240], i: [270, 2290, 3010],
  ih: [390, 1990, 2550], ai: [660, 1200, 2500], r: [490, 1350, 1690],
};

function distCurve(k, n = 1024) {
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    c[i] = ((1 + k) * x) / (1 + k * Math.abs(x));
  }
  return c;
}

function createRack(ctx, out) {
  const nodes = [];
  const keep = (n) => { nodes.push(n); return n; };
  // one shared noise buffer
  const noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 1.5), ctx.sampleRate);
  const nd = noise.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

  // buses: drums / bass / chords (pumped) / lead (with delay) / guitar (distorted) / vox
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
  // the guitar amp: drive -> waveshaper -> cab filters
  const gtrIn = keep(ctx.createGain()); gtrIn.gain.value = 1.6;
  const gtrShape = keep(ctx.createWaveShaper()); gtrShape.curve = distCurve(60); gtrShape.oversample = "2x";
  const gtrHp = keep(ctx.createBiquadFilter()); gtrHp.type = "highpass"; gtrHp.frequency.value = 90;
  const gtrMid = keep(ctx.createBiquadFilter()); gtrMid.type = "peaking"; gtrMid.frequency.value = 900; gtrMid.gain.value = 4; gtrMid.Q.value = 0.8;
  const gtrLp = keep(ctx.createBiquadFilter()); gtrLp.type = "lowpass"; gtrLp.frequency.value = 4200;
  const gtrOut = keep(ctx.createGain()); gtrOut.gain.value = 0.16;
  gtrIn.connect(gtrShape); gtrShape.connect(gtrHp); gtrHp.connect(gtrMid); gtrMid.connect(gtrLp); gtrLp.connect(gtrOut); gtrOut.connect(out);
  // the ogre's throat: formants -> growl -> out
  const voxIn = keep(ctx.createGain()); voxIn.gain.value = 1;
  const voxShape = keep(ctx.createWaveShaper()); voxShape.curve = distCurve(8);
  const voxLp = keep(ctx.createBiquadFilter()); voxLp.type = "lowpass"; voxLp.frequency.value = 3800;
  const voxOut = keep(ctx.createGain()); voxOut.gain.value = 0.5;
  voxIn.connect(voxShape); voxShape.connect(voxLp); voxLp.connect(voxOut); voxOut.connect(out);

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
    gtr(t, e, spb) {
      const len = e.len * spb;
      const g = gainTo(gtrIn);
      const end = env(g, t, 0.5 * e.v, 0.003, Math.max(0.01, len - (e.mute ? 0.04 : 0.1)), e.mute ? 0.04 : 0.15);
      const lp = filt("lowpass", e.mute ? 700 : 2600, 0.7, g);
      // open chords: root-fifth-octave, double-tracked; palm mutes: a single root-fifth
      if (e.mute) for (const iv of [0, 7]) osc("sawtooth", mtof(e.m + iv), t, end, lp, 0);
      else for (const iv of [0, 7, 12]) for (const d of [-6, 6]) osc("sawtooth", mtof(e.m + iv), t, end, lp, d);
    },
    vox(t, e, spb, voxLevel) {
      // the formant throat: a low sawtooth chanting on E2 with a pitch lift on accents
      if (!(voxLevel > 0)) return;
      const first = e.syl[0], last = e.syl[e.syl.length - 1];
      const t0 = t + first.b * spb, t1 = t + (last.b + last.len) * spb + 0.15;
      const src = ctx.createOscillator(); src.type = "sawtooth";
      const sub = ctx.createOscillator(); sub.type = "square";
      const gate = ctx.createGain(); gate.gain.value = 0.0001;
      const fs = [0, 1, 2].map((k) => { const b = ctx.createBiquadFilter(); b.type = "bandpass"; b.Q.value = [6, 9, 11][k]; return b; });
      const fg = [1, 0.55, 0.3].map((v) => { const g = ctx.createGain(); g.gain.value = v; return g; });
      const lvl = ctx.createGain(); lvl.gain.value = voxLevel;
      src.connect(gate); sub.connect(gate);
      for (let k = 0; k < 3; k++) { gate.connect(fs[k]); fs[k].connect(fg[k]); fg[k].connect(lvl); }
      lvl.connect(voxIn);
      const hiss = ctx.createGain(); hiss.gain.value = 0.0001; hiss.connect(lvl);
      const hissF = filt("highpass", 3500, 0.7, hiss);
      noiseSrc(t0 - 0.08, t1, hissF);
      for (const s of e.syl) {
        const ts = t + s.b * spb, td = s.len * spb;
        const f0 = mtof(s.accent ? 47 : 40) * (1 + 0.02 * Math.random());
        src.frequency.setValueAtTime(f0 * (s.accent ? 1.12 : 1.04), ts);
        src.frequency.exponentialRampToValueAtTime(f0 * 0.92, ts + td);
        sub.frequency.setValueAtTime(f0 / 2, ts);
        const vw = VOWELS[s.v] || VOWELS.a;
        const start = s.pre === "w" || s.pre === "y" ? (s.pre === "w" ? VOWELS.u : VOWELS.i) : s.pre === "m" ? [250, 1000, 2200] : vw;
        for (let k = 0; k < 3; k++) {
          fs[k].frequency.setValueAtTime(start[k], ts);
          fs[k].frequency.linearRampToValueAtTime(vw[k], ts + Math.min(0.08, td * 0.4));
          if (s.v === "ai") fs[k].frequency.linearRampToValueAtTime(VOWELS.i[k], ts + td * 0.9);
          if (s.post === "m" || s.post === "n") fs[k].frequency.linearRampToValueAtTime([260, 1100, 2300][k], ts + td * 0.95);
        }
        const peak = s.accent ? 0.9 : 0.7;
        gate.gain.setValueAtTime(0.0001, ts);
        gate.gain.linearRampToValueAtTime(peak, ts + (s.pre === "s" ? 0.07 : 0.025));
        gate.gain.setValueAtTime(peak, ts + td * 0.8);
        gate.gain.linearRampToValueAtTime(0.0001, ts + td * 0.98);
        if (s.pre === "s") { hiss.gain.setValueAtTime(0.5, ts - 0.06); hiss.gain.linearRampToValueAtTime(0.0001, ts + 0.04); }
        if (s.pre === "d" || s.post === "t") {
          const at = s.post === "t" ? ts + td * 0.9 : ts;
          hiss.gain.setValueAtTime(0.35, at); hiss.gain.exponentialRampToValueAtTime(0.0001, at + 0.03);
        }
      }
      src.start(t0 - 0.01); sub.start(t0 - 0.01); src.stop(t1); sub.stop(t1);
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
// The voice: SpeechSynthesis, feature-detected, pitched down and timed to the beat.
// =====================================================================================

function createSpeech(deps) {
  const synth = deps.speech !== undefined ? deps.speech
    : (typeof window !== "undefined" && window.speechSynthesis ? window.speechSynthesis : null);
  const Utter = deps.Utterance !== undefined ? deps.Utterance
    : (typeof window !== "undefined" && typeof window.SpeechSynthesisUtterance === "function" ? window.SpeechSynthesisUtterance : null);
  const timers = new Set();
  let voice = null, said = 0;
  function pickVoice() {
    if (!synth || typeof synth.getVoices !== "function") return null;
    let voices = [];
    try { voices = synth.getVoices() || []; } catch { voices = []; }
    if (!voices.length) return null;
    const en = voices.filter((v) => /^en/i.test(v.lang || ""));
    const pool = en.length ? en : voices;
    const deep = pool.find((v) => /male|david|daniel|fred|alex|george|mark|guy|ralph|bruce|james/i.test(v.name || "") && !/female/i.test(v.name || ""));
    return deep || pool[0];
  }
  return {
    // usable() — a speech engine with at least one voice. Without one, the formant synth
    // carries the words alone (louder).
    usable() {
      if (!synth || !Utter) return false;
      if (!voice) voice = pickVoice();
      return Boolean(voice);
    },
    sayAt(text, delayS, rate, volume) {
      if (!this.usable() || !(volume > 0)) return;
      const id = setTimeout(() => {
        timers.delete(id);
        if (typeof document !== "undefined" && document.hidden) return;
        try {
          if (synth.speaking) synth.cancel();   // a chop cuts the last one off — that is the point
          const u = new Utter(text);
          u.voice = voice;
          u.pitch = 0.05;
          u.rate = rate;
          u.volume = Math.max(0, Math.min(1, volume));
          synth.speak(u);
          said++;
        } catch { /* a speech engine that refuses is the same as none */ }
      }, Math.max(0, delayS * 1000));
      timers.add(id);
    },
    stop() {
      for (const id of timers) clearTimeout(id);
      timers.clear();
      try { if (synth && (synth.speaking || synth.pending)) synth.cancel(); } catch { /* fine */ }
    },
    said: () => said,
  };
}

// =====================================================================================
// createAuraMusic({ getBus, volume, speech?, Utterance? }) -> the song player
//   getBus: audio.getBus (null until the AudioContext exists — asked on every play/pump)
//   volume: () => 0..1, master x music with mute applied (for the SPEECH, which cannot be
//           routed through the bus)
// =====================================================================================

export function createAuraMusic(deps = {}) {
  const speech = createSpeech(deps);
  let mode = null, bus = null, rack = null, songGain = null, comp = null;
  let timer = null, nextBar = 0, nextBarTime = 0, songStart = 0, spb = 0.5, bars = 0;

  function volume() {
    try { return typeof deps.volume === "function" ? deps.volume() : 1; } catch { return 1; }
  }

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
      const speechOk = mode === "swamp" && speech.usable();
      const voxLevel = mode === "swamp" ? (speechOk ? 0.32 : 0.95) : 0;
      for (const e of events) {
        const t = nextBarTime + e.b * spb;
        if (t < now - 0.01) continue;
        const fn = rack.I[e.i];
        if (!fn) continue;
        try { fn(t, e, spb, voxLevel); } catch { /* one bad voice never stops the song */ }
        if (e.i === "vox" && speechOk) speech.sayAt(e.text, t - now, e.rate || 1, volume());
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
    songGain.gain.exponentialRampToValueAtTime(0.9, ctx.currentTime + FADE_IN_S);
    comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -12; comp.ratio.value = 4; comp.attack.value = 0.005; comp.release.value = 0.2;
    songGain.connect(comp); comp.connect(b.music);
    rack = createRack(ctx, songGain);
    songStart = ctx.currentTime + 0.12;
    nextBar = 0;
    nextBarTime = songStart;
    setBeatSource(() => (mode && bus ? { beat: Math.max(0, (bus.ctx.currentTime - songStart) / spb), bpm: song.bpm } : null));
    pump();
    timer = setInterval(pump, PUMP_MS);
    return true;
  }

  function stop(immediate) {
    if (timer) { clearInterval(timer); timer = null; }
    speech.stop();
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
    speechUsable: () => speech.usable(),
    spoken: () => speech.said(),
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
    volume: () => {
      if (!audio) return 0;
      if (typeof audio.isMuted === "function" && audio.isMuted()) return 0;
      const v = (k) => (typeof audio.getVolume === "function" ? audio.getVolume(k) : 1);
      return v("master") * v("music");
    },
    speech: deps.speech, Utterance: deps.Utterance,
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
