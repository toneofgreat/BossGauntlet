// sound17.js - LEVEL 17 "YOURSELF": the new sounds and the two music states (LEVELS4.md A7, Part B9, Part C level 17).
// createSound17(ctx) (shared key "sound17"):
//   - on build: ctx.music.define("self", ...)  D phrygian dominant, 172 bpm, phased: the PLATYPUS theme inverted and in
//     minor on brass, taiko and anvil (phase 0 MIRROR); + a water-drop arp (phase 1 ECHO); + a choir and the theme sung
//     BACKWARDS, with a key lift for the last third (phase 2 SCARS).
//     ctx.music.define("self2", ...) 96 bpm in a half-time feel, D major / minor: a clock ticks in the percussion and
//     the theme in its original happy form is played slowly and sadly on strings (the you that never fell).
//   - one function per new sound, synthesised lazily on audio.sfxBus() (a no-op while it is null), at most 12 voices,
//     every node stopped and disconnected after use. Beds return { stop() } (the level 12/13 bed() convention).
// Nothing here runs per frame.

const R4 = "----------------";
// the PLATYPUS theme (music.js PLATY) mirrored around the tonic: every step up becomes a step down (phrygian degrees)
const INV = "1 6, 4, . | 3, 4, 6, 7, | 1 . 7, 6, | 4, . . .";
// ... and sung backwards
const BACK = "5 . . . | 3 2 . 1 | 2 3 5 6 | 5 3 1 . ";

export const SELF = {
  bpm: 172, layers: 5, swing: 0, hot: true, phased: true,
  lift: (d, rel) => (d.phase >= 2 && rel >= 16 ? 1 : 0), // the last third: up a semitone after one full form of phase 3
  forms: [{
    root: 62, scale: "phryg",
    prog: "1M | 1M,b2M | 4m,1M | 1M | 1M | 1M,b2M | 4m,b7m | 1M | 6 | b2M | 4m | 5m,1M | 1M | 1M,b2M | 4m,b2M | 1M",
    tracks: [
      // drums: half-time in MIRROR, then the full drive
      { type: "drum", inst: "kick", L: 0, g: 0.5, duck: 0.45, ph: [0], pat: ["x---------x-----", "x-----x---x-----", "x---------x-----", "x-----x---x--x--"] },
      { type: "drum", inst: "kick", L: 0, g: 0.48, duck: 0.45, ph: [1, 2], pat: ["x---x---x---x---", "x---x---x--xx---", "x---x---x---x---", "x--xx---x-x-x---"] },
      { type: "drum", inst: "snare", L: 0, g: 0.3, room: 0.35, ph: [0], pat: ["--------x-------", "--------x-------", "--------x-------", "--------x---x-xx"] },
      { type: "drum", inst: "snare", L: 0, g: 0.28, room: 0.3, ph: [1, 2], pat: ["----x-------x---", "----x-------x---", "----x-------x--x", "----x---x-x-xxxx"] },
      { type: "drum", inst: "taiko", L: 0, g: 0.4, f: 66, room: 0.35, pan: -0.15, pat: ["a-----a---a--a--", "a-----a---a-----", "a-----a---a--a--", "a--a--a-a-a-bbcc"] },
      { type: "drum", inst: "anvil", L: 1, g: 0.08, pan: 0.32, verb: 0.3, pat: ["----x-------x---", "----x-------x-x-"] },
      { type: "drum", inst: "crash", L: 0, g: 0.13, verb: 0.3, pat: ["X", "", "", "", "", "", "", ""] },
      { type: "drum", inst: "hat", L: 3, g: 0.055, pan: 0.3, ph: [1, 2], pat: "xoxoxoxoxoxoxoxo" },
      // the twisted theme is the bass and the brass
      { type: "mel", inst: "bass", L: 1, g: 0.3, o: -2, sc: 1, len: 0.8,
        lines: "1 1 1 1 1 1 b2 b2 | 1 1 1 1 b2 b2 1 1 | 4 4 3 3 1 1 1 1 | 1 - 1 1 - 1 b2 7, | 1 1 1 1 1 1 b2 b2 | 1 1 1 1 b2 b2 1 1 | 4 4 3 3 7, 7, 7, 7, | 1 - 1 1 - 1 1 7, | " +
          "6, 6, 6 6, 6, 6 6, 6, | b2 b2 b2' b2 b2 b2' b2 b2 | 4 4 4' 4 4 4' 4 4 | 5 5 5' 5 1 1 1' 1 | 1 1 1 1 1 1 b2 b2 | 1 1 1 1 b2 b2 1 1 | 4 4 3 3 b2 b2 b2 b2 | 1 - 1 1 1 - - -" },
      { type: "mel", inst: "brass", L: 1, g: 0.19, o: -1, fat: 1, dark: 1, verb: 0.35, len: 0.92, pan: -0.1,
        lines: INV + " | " + INV.replace("4, . . .", "#3, . . -") + " | 6, . . . | b2 . . . | 4 . . 3 | 5 . #3 . | " + INV },
      { type: "pad", inst: "strings", L: 2, g: 0.085, o: 0, fat: 1, voices: "low", verb: 0.4, cho: 0.5, lp: 2400, ph: [0] },
      // ECHO: water drops running down the chord
      { type: "arp", inst: "glock", L: 2, g: 0.075, o: 1, pan: 0.28, verb: 0.45, dly: 0.35, vel: 0.7, ph: [1, 2],
        pat: ["3 - 2 - 1 - 0 - 2 - 1 - 0 - - -", "3' - 3 - 2 - 1 - 0 - - - 1 0 - -"] },
      { type: "arp", inst: "spic", L: 2, g: 0.09, o: 0, pan: -0.25, verb: 0.2, room: 0.2, lp: 3400, vel: 0.8, ph: [1],
        pat: ["0 0 1 0 2 0 1 0 0 0 1 0 2 0 3 2", "0 0 2 0 1 0 2 0 3 0 2 0 1 0 2 1"] },
      // SCARS: a choir, and the theme sung backwards above it
      { type: "pad", inst: "choir", L: 2, g: 0.22, o: 0, ctr: 5, voices: 2, formant: 1, verb: 0.6, cho: 0.5, atk: 0.25, rel: 0.12, fill: 0, ph: [2] },
      { type: "mel", inst: "lead", L: 3, g: 0.13, o: 1, dbl: -12, verb: 0.45, dly: 0.22, len: 0.96, ph: [2],
        lines: BACK + " | " + BACK + " | 6 . 5 6 | 7 . 6 4 | 4 . 5 6 | 6 . #7 . | " + BACK },
      { type: "pad", inst: "brass", L: 3, g: 0.12, o: 0, voices: 2, pan: 0.2, verb: 0.3, stab: 2.2, ph: [1, 2],
        rhythm: ["x-----x---x-----", "x--x--x-----x-x-", "x-----x---x-----", "X-----x---x---x-"] },
      { type: "drum", inst: "tom", L: 4, g: 0.16, pan: 0.1, room: 0.2, pat: [R4, R4, R4, "--------a-a-b-cc"] },
    ],
  }],
};

// the clean self: the PLATYPUS theme as it was, slow and sad, a clock that never stops
const PLATY = "1 3 5 . | 6 5 3 2 | 1 . 2 3 | 5 . . .";
export const SELF2 = {
  bpm: 96, layers: 4, swing: 0,
  forms: [{
    root: 62, scale: "major",
    prog: "1 | 6m | 4 | 5s,5 | 1 | 6m | 4m | 1 | 4 | 1/3 | 2m | 5 | 1 | 6m | 4m,5 | 1",
    tracks: [
      { type: "drum", inst: "tick", L: 0, g: 0.16, pan: 0.15, room: 0.25, pat: "x---x---x---x---" },
      { type: "drum", inst: "heart", L: 0, g: 0.3, duck: 0.1, pat: ["x---------------", "x---------------", "x---------------", "x-------x-------"] },
      { type: "mel", inst: "sub", L: 0, g: 0.2, o: -1, long: 1, len: 1, lines: "1 . . . | . . . . | . . . . | . . . ." },
      { type: "pad", inst: "strings", L: 1, g: 0.09, o: 0, fat: 1, voices: 3, atk: 1.2, rel: 0.6, lp: 1800, lpI: [1300, 2600], cho: 0.6, verb: 0.6, vel: 0.7 },
      { type: "mel", inst: "cello", L: 1, g: 0.16, o: 0, verb: 0.55, pan: -0.1, len: 1,
        lines: PLATY + " | " + PLATY.replace("5 . . .", "1 . . .") + " | 6 . 5 . | 3 . 2 1 | 4 . 3 2 | 2 . . . | " + PLATY.replace("5 . . .", "1 . . .") },
      { type: "drum", inst: "taiko", L: 2, g: 0.2, f: 54, room: 0.35, verb: 0.3, pat: ["x---------------", "--------x-------", "x---------------", "x-------x---x---"] },
      { type: "arp", inst: "box", L: 2, g: 0.06, o: 1, dec: 0.3, wow: 1, verb: 0.5, pan: 0.3, vel: 0.6, pat: ["0 - 2 - 1 - 2 -", "0 - 1 - 2 - 0' -"] },
      { type: "mel", inst: "flute", L: 3, g: 0.08, o: 1, pan: 0.25, verb: 0.6, len: 1, when: (fb) => fb >= 8,
        lines: "5 . . . | 3 . . 2 | 1 . . . | 2 . . . | 5 . . . | 3 . . 2 | 1 . 7, . | 1 . . ." },
    ],
  }],
};

export function createSound17(ctx) {
  const music = ctx.music;
  if (music && typeof music.define === "function") { music.define("self", SELF); music.define("self2", SELF2); }

  const rnd = (a, b) => a + Math.random() * (b - a);
  let voices = 0;
  const last = Object.create(null);
  function bus() { const a = ctx.audio; return a && typeof a.sfxBus === "function" ? a.sfxBus() : null; }
  function gate(name, s) { const B = bus(); if (!B) return null; const t = B.ctx.currentTime; if (last[name] !== undefined && t - last[name] < s) return null; last[name] = t; return voices < 12 ? B : null; }
  // src -> gain (envelope) -> optional pan -> bus (+ reverb send). Torn down when the source ends.
  function out(B, src, peak, atk, dur, rel, pan, verb, t) {
    const c = B.ctx, g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + Math.max(0.002, atk));
    g.gain.setTargetAtTime(0.0001, t + atk + dur, Math.max(0.005, rel / 4));
    let tail = g, p = null, v = null;
    if (pan && c.createStereoPanner) { p = c.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p); tail = p; }
    tail.connect(B.input);
    if (verb > 0 && B.verb) { v = c.createGain(); v.gain.value = verb; tail.connect(v); v.connect(B.verb); }
    src.connect(g);
    const end = t + atk + dur + rel + 0.05;
    voices++;
    src.onended = () => { voices--; try { src.disconnect(); g.disconnect(); if (p) p.disconnect(); if (v) v.disconnect(); } catch (_) { /* gone */ } };
    src.start(t); src.stop(end);
    return g;
  }
  function tone(B, t, type, f0, f1, dur, peak, atk, rel, pan, verb) {
    const o = B.ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + atk + dur);
    out(B, o, peak, atk, dur, rel, pan, verb, t);
    return o;
  }
  // filtered noise; kind "bandpass" | "lowpass" | "highpass"
  function noise(B, t, kind, f0, f1, q, dur, peak, atk, rel, pan, verb, pink) {
    const c = B.ctx, s = c.createBufferSource();
    s.buffer = pink ? B.pink : B.white; s.loop = true;
    s.playbackRate.value = rnd(0.9, 1.1);
    const f = c.createBiquadFilter(); f.type = kind; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + atk + dur);
    s.connect(f);
    return out(B, { connect: (n) => f.connect(n), disconnect: () => f.disconnect(), start: (x) => s.start(x), stop: (x) => s.stop(x), set onended(fn) { s.onended = () => { try { s.disconnect(); } catch (_) { /* gone */ } fn(); }; } },
      peak, atk, dur, rel, pan, verb, t);
  }
  // a looping bed (noise through a filter, optional slow tremolo); returns { stop(), level(v) }
  function loopBed(name, kind, f, q, level, pink, lfoHz, lfoAmt) {
    const B = bus(); if (!B) return { stop() {}, level() {} };
    const c = B.ctx, t = c.currentTime + 0.02;
    const s = c.createBufferSource(); s.buffer = pink ? B.pink : B.white; s.loop = true;
    const fl = c.createBiquadFilter(); fl.type = kind; fl.frequency.value = f; fl.Q.value = q;
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(level, t + 1.5);
    s.connect(fl); fl.connect(g); g.connect(B.input);
    let lfo = null, lg = null;
    if (lfoHz) { lfo = c.createOscillator(); lfo.frequency.value = lfoHz; lg = c.createGain(); lg.gain.value = lfoAmt || f * 0.3; lfo.connect(lg); lg.connect(fl.frequency); lfo.start(t); }
    s.start(t);
    let done = false;
    return {
      level(v) { if (done) return; const n = c.currentTime; g.gain.cancelScheduledValues(n); g.gain.setTargetAtTime(Math.max(0.0001, v), n, 0.3); },
      stop() {
        if (done) return; done = true;
        const n = c.currentTime;
        g.gain.cancelScheduledValues(n); g.gain.setValueAtTime(g.gain.value, n); g.gain.linearRampToValueAtTime(0.0001, n + 0.8);
        s.stop(n + 0.9); if (lfo) lfo.stop(n + 0.9);
        s.onended = () => { try { s.disconnect(); fl.disconnect(); g.disconnect(); if (lfo) { lfo.disconnect(); lg.disconnect(); } } catch (_) { /* gone */ } };
      },
      name,
    };
  }
  // duck the score under a big one-shot and let it come back (music.duck holds until released)
  const duckFor = (a, s) => { if (music && music.duck) { music.duck(a, 0.08); setTimeout(() => music.duck(0, 0.6), s * 1000); } };

  const S = {
    // the other you screams: your own voice, a little lower and rougher (no world duck, unlike audio.scream)
    selfScream(power, pan) {
      const B = gate("selfScream", 0.3); if (!B) return;
      const p = power === undefined ? 1 : power, t = B.ctx.currentTime + 0.01, d = 0.45 + 0.35 * p;
      tone(B, t, "sawtooth", 520, 300, d, 0.075 * p, 0.03, 0.25, pan || 0, 0.35);
      tone(B, t, "square", 780, 460, d, 0.03 * p, 0.03, 0.2, pan || 0, 0.3);
      noise(B, t, "bandpass", 1800, 900, 1.4, d, 0.16 * p, 0.02, 0.3, pan || 0, 0.4);
      tone(B, t, "sine", 90, 50, d * 0.8, 0.22 * p, 0.01, 0.3, 0, 0.1);
    },
    // a sting caught in a bill: a hard clack and a ring
    parry(pan) {
      const B = gate("parry", 0.1); if (!B) return;
      const t = B.ctx.currentTime + 0.005;
      noise(B, t, "highpass", 3200, 2600, 0.7, 0.02, 0.35, 0.001, 0.06, pan || 0, 0.2);
      tone(B, t, "triangle", 1760, 1700, 0.02, 0.12, 0.001, 0.5, pan || 0, 0.4);
      tone(B, t, "sine", 2637, 2600, 0.01, 0.06, 0.001, 0.35, pan || 0, 0.4);
    },
    // the tells: a spur flash (ting), a tail coil (creak), the body bristling (rising static)
    tellSting(pan) { const B = gate("tellSting", 0.15); if (!B) return; const t = B.ctx.currentTime + 0.005; tone(B, t, "sine", 2400, 3600, 0.25, 0.07, 0.01, 0.12, pan || 0, 0.3); noise(B, t, "highpass", 6000, 8000, 0.7, 0.3, 0.04, 0.05, 0.1, pan || 0, 0.1); },
    tellSpin(pan) { const B = gate("tellSpin", 0.2); if (!B) return; const t = B.ctx.currentTime + 0.005; noise(B, t, "bandpass", 400, 1400, 3, 0.5, 0.12, 0.05, 0.1, pan || 0, 0.15); },
    bristle(dur, pan) { const B = gate("bristle", 0.4); if (!B) return; const t = B.ctx.currentTime + 0.005, d = dur || 1; noise(B, t, "bandpass", 900, 4200, 2.5, d, 0.14, d * 0.8, 0.08, pan || 0, 0.2); tone(B, t, "sawtooth", 60, 140, d, 0.05, d * 0.7, 0.05, pan || 0, 0); },
    // electricity crackling across the water (the tell for the electro pulse)
    waterCrackle(dur) {
      const B = gate("waterCrackle", 0.5); if (!B) return;
      const t = B.ctx.currentTime + 0.01, d = dur || 0.8;
      for (let k = 0; k < 7; k++) noise(B, t + k * (d / 7) + rnd(0, 0.05), "bandpass", rnd(2500, 6000), rnd(1500, 3000), 4, 0.04, 0.12 + 0.04 * k, 0.002, 0.05, rnd(-0.6, 0.6), 0.15);
      tone(B, t, "sawtooth", 55, 110, d, 0.05, d * 0.9, 0.05, 0, 0);
    },
    // the scream clash: the standing ring between you, rising with every tap (k 0..1)
    clashTone(k) {
      const B = gate("clashTone", 0.06); if (!B) return;
      const t = B.ctx.currentTime + 0.005, f = 220 * Math.pow(2, (k || 0) * 1.5);
      tone(B, t, "sawtooth", f, f * 1.01, 0.18, 0.05, 0.01, 0.12, 0, 0.3);
      tone(B, t, "sine", f * 2, f * 2, 0.2, 0.06, 0.01, 0.2, 0, 0.4);
      noise(B, t, "bandpass", 2000 + 3000 * (k || 0), 2000, 2, 0.12, 0.1, 0.005, 0.1, 0, 0.2);
    },
    clashWin() { const B = gate("clashWin", 0.5); if (!B) return; const t = B.ctx.currentTime + 0.01; noise(B, t, "lowpass", 3000, 200, 0.7, 0.4, 0.4, 0.005, 0.6, 0, 0.4); tone(B, t, "sine", 110, 40, 0.4, 0.4, 0.005, 0.5, 0, 0.2); },
    // glass cracking along the scars / an afterimage shattering
    glassCrack(pan) {
      const B = gate("glassCrack", 0.12); if (!B) return;
      const t = B.ctx.currentTime + 0.005;
      for (let k = 0; k < 4; k++) noise(B, t + k * rnd(0.03, 0.07), "highpass", rnd(3000, 7000), rnd(2000, 4000), 1, 0.01, 0.22 - k * 0.04, 0.001, 0.08, (pan || 0) + rnd(-0.2, 0.2), 0.3);
      tone(B, t, "sine", rnd(2800, 3400), 2600, 0.02, 0.05, 0.001, 0.4, pan || 0, 0.5);
    },
    // a body blowing away as violet dust: a long soft breath of sand
    dustAway() { const B = gate("dustAway", 1); if (!B) return; const t = B.ctx.currentTime + 0.02; noise(B, t, "bandpass", 600, 3800, 0.8, 3.2, 0.14, 1.2, 1.8, 0, 0.5, true); tone(B, t, "sine", 330, 660, 3, 0.03, 1.5, 1.5, 0, 0.7); },
    // the clean self's clock ring: a soft chime at its turn
    clockChime() { const B = gate("clockChime", 0.6); if (!B) return; const t = B.ctx.currentTime + 0.01; [988, 1319, 1976].forEach((f, k) => tone(B, t + k * 0.06, "sine", f, f, 0.01, 0.07 - k * 0.015, 0.002, 1.2, 0.1 * (k - 1), 0.6)); },
    // REWIND: sound runs backwards for 1.5 s (a reversed swell, chirps sucked back, a gulp at the end)
    rewind() {
      const B = gate("rewind", 1.2); if (!B) return;
      const t = B.ctx.currentTime + 0.01;
      noise(B, t, "bandpass", 300, 5000, 1.2, 1.4, 0.3, 1.35, 0.06, 0, 0.5);
      tone(B, t, "sawtooth", 80, 640, 1.4, 0.06, 1.35, 0.05, 0, 0.3);
      for (let k = 0; k < 6; k++) tone(B, t + 0.2 * k, "sine", 1400 + 300 * k, 700, 0.12, 0.05, 0.1, 0.01, k % 2 ? 0.4 : -0.4, 0.4);
      noise(B, t + 1.45, "lowpass", 1200, 200, 0.7, 0.05, 0.3, 0.002, 0.25, 0, 0.3);
      duckFor(0.85, 1.5);
    },
    // THE LAST SCREAM: an arena-wide white roar, then nothing
    lastScream() {
      const B = gate("lastScream", 2); if (!B) return;
      const t = B.ctx.currentTime + 0.01;
      noise(B, t, "lowpass", 9000, 1500, 0.6, 1.6, 0.5, 0.05, 1.4, 0, 0.7);
      tone(B, t, "sawtooth", 440, 220, 1.4, 0.08, 0.05, 1, 0, 0.6);
      tone(B, t, "sine", 70, 30, 1.6, 0.4, 0.02, 1.2, 0, 0.3);
      tone(B, t, "square", 660, 330, 1.2, 0.03, 0.05, 0.8, 0, 0.5);
      duckFor(1, 3);
    },
    // time and space collapse: everything sucked backwards into a swell (B9)
    reverseSwell(len) {
      const B = gate("reverseSwell", 2); if (!B) return;
      const t = B.ctx.currentTime + 0.01, d = len || 3.5;
      noise(B, t, "bandpass", 180, 6000, 0.9, d, 0.34, d * 0.95, 0.04, 0, 0.7, true);
      tone(B, t, "sawtooth", 73.4, 146.8, d, 0.07, d * 0.95, 0.04, -0.3, 0.6);
      tone(B, t, "sawtooth", 110, 220, d, 0.05, d * 0.95, 0.04, 0.3, 0.6);
      tone(B, t, "sine", 587, 1175, d, 0.04, d * 0.9, 0.04, 0, 0.8);
    },
    // ... then a tape stop to silence
    tapeStop(len) {
      const B = gate("tapeStop", 2); if (!B) return;
      const t = B.ctx.currentTime + 0.01, d = len || 1.2;
      tone(B, t, "sawtooth", 294, 30, d, 0.08, 0.005, 0.1, 0, 0.2);
      tone(B, t, "sawtooth", 147, 20, d, 0.08, 0.005, 0.1, 0, 0.2);
      noise(B, t, "lowpass", 4000, 60, 0.7, d, 0.12, 0.005, 0.1, 0, 0.2);
    },
    // a quiet breath (the wait after fight 1)
    breath() { const B = gate("breath", 2); if (!B) return; const t = B.ctx.currentTime + 0.01; noise(B, t, "bandpass", 700, 500, 0.8, 0.9, 0.05, 0.6, 0.6, 0, 0.2, true); noise(B, t + 1.7, "bandpass", 500, 400, 0.8, 1.1, 0.04, 0.2, 0.9, 0, 0.2, true); },
    // footsteps out of the light (soft, on cushions, from the portal side)
    stepFar(k) { const B = gate("stepFar", 0.2); if (!B) return; const t = B.ctx.currentTime + 0.01; noise(B, t, "lowpass", 600, 300, 0.7, 0.05, 0.08 + 0.1 * (k || 0), 0.005, 0.12, 0.1, 0.3, true); tone(B, t, "sine", 90, 60, 0.04, 0.06 + 0.06 * (k || 0), 0.003, 0.08, 0, 0.1); },
    // the sky's cracks widening
    skyCrack() { const B = gate("skyCrack", 0.8); if (!B) return; const t = B.ctx.currentTime + 0.01; noise(B, t, "highpass", 1200, 600, 0.6, 0.5, 0.18, 0.005, 1.6, rnd(-0.5, 0.5), 0.8); tone(B, t, "sine", 48, 32, 0.8, 0.3, 0.01, 1.2, 0, 0.4); },
    // a heart flower opening
    bloom() { const B = gate("bloom", 0.3); if (!B) return; const t = B.ctx.currentTime + 0.01; [74, 78, 81, 86].forEach((m, k) => tone(B, t + k * 0.07, "sine", 440 * Math.pow(2, (m - 69) / 12), 440 * Math.pow(2, (m - 69) / 12), 0.01, 0.06, 0.003, 0.6, 0.1, 0.5)); },
    // the silent portal of the Far Lands: a hum with no voice in it (a bed)
    silentPortal(level) { return loopBed("silentPortal", "bandpass", 180, 6, level === undefined ? 0.06 : level, true, 0.13, 40); },
    // the wind of the island after the fight (a bed)
    wind(level) { return loopBed("wind", "bandpass", 500, 0.6, level === undefined ? 0.1 : level, true, 0.07, 260); },
    // the island humming under the cracked sky during the fights (a bed)
    voidHum(level) { return loopBed("voidHum", "lowpass", 120, 0.8, level === undefined ? 0.08 : level, true, 0.05, 30); },
    // THE END: one warm chord that rings out (the end card)
    theEnd() {
      const B = gate("theEnd", 3); if (!B) return;
      const t = B.ctx.currentTime + 0.05;
      [62, 66, 69, 74, 78].forEach((m, k) => tone(B, t + k * 0.12, "triangle", 440 * Math.pow(2, (m - 69) / 12), 440 * Math.pow(2, (m - 69) / 12), 0.2, 0.05, 0.4, 3.5, 0.15 * (k - 2), 0.7));
    },
  };
  return S;
}
