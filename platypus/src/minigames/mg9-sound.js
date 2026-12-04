// mg9-sound.js - MINIGAME 9 "ZOMBIE SMACK": its music state and its own sounds (MINIGAMES.md M9, LEVELS4.md A7).
// createSound9(ctx) (shared key "mg9sound"):
//   - music.define("zombie", ...)  D minor, 132 bpm, bouncy and spooky-silly: an oom-pah bass, a toy-piano (music box)
//     tune, a plucked harpsichord-ish arp, a snare that gets busier with the intensity (the round).
//   - sounds, synthesised lazily on audio.sfxBus() (a no-op while it is null), at most 6 voices of their own, every node
//     stopped and disconnected after use: dig (the "schlorp" out of the dirt), groan (the "braaains... HUGS" mumble),
//     boing (the squash), poof (fluff), thump (a miss into the dirt), clang (the saucepan), pop (the balloon), knock
//     (a zombie bumps the fence, a board falls), mend.
// Nothing here runs per frame.

const MELODY = "5 . 4 3 | 2 . 1 . | 5 . 4 3 | b6 . 5 . | 1' . b7 6 | 5 . 4 . | 3 2 1 2 | 1 . . . | " +
  "5 5 b6 5 | 4 . 3 . | 2 2 3 4 | 5 . . . | b6 . 5 4 | 3 . 2 . | 1 2 3 #7, | 1 . . .";
export const ZOMBIE = {
  bpm: 132, layers: 4, swing: 0.08, hot: true,
  forms: [{
    root: 62, scale: "minor",
    prog: "1 | 1 | 1 | 6 | 4 | 1 | 5M | 1 | 1 | 4 | 7 | 3 | 6 | 4 | 5M | 1",
    tracks: [
      // the oom-pah (tuba-ish bass on 1, a dry stab on the off-beats)
      { type: "bass", inst: "bass", L: 0, g: 0.32, o: -2, sc: 1, len: 0.5, pat: ["r - 5 - r - 5 -", "r - 5 - r - 8 a"] },
      { type: "drum", inst: "kick", L: 0, g: 0.38, soft: 1, duck: 0.25, pat: ["x-------x-------", "x-------x-----x-", "x-------x-------", "x-------x---x-x-"] },
      { type: "pad", inst: "brass", L: 0, g: 0.06, o: 0, voices: 2, pan: 0.15, verb: 0.2, stab: 1.4, rhythm: ["----x-------x---", "----x-------x---"] },
      { type: "drum", inst: "rim", L: 1, g: 0.11, pan: 0.2, room: 0.25, pat: ["----x-------x---", "----x-------x---", "----x-------x---", "----x--x----x-xx"] },
      { type: "drum", inst: "shaker", L: 1, g: 0.05, pan: -0.25, pat: "o-x-o-x-o-x-o-x-" },
      // the tune on a music box, doubled by a pizzicato an octave down
      { type: "mel", inst: "box", L: 2, g: 0.12, o: 1, dec: 0.3, verb: 0.35, dly: 0.2, pan: -0.1, lines: MELODY },
      { type: "mel", inst: "pizz", L: 2, g: 0.08, o: 0, pan: 0.2, verb: 0.2, lines: MELODY },
      // later rounds: a creepy-silly arp and a busier snare
      { type: "arp", inst: "pluck", L: 3, g: 0.07, o: 1, dec: 0.08, pan: -0.3, dly: 0.25, verb: 0.2, vel: 0.75, pat: ["0 1 2 1 0 1 2 1", "0 2 1 2 0 2 3 2"] },
      { type: "drum", inst: "snare", L: 3, g: 0.13, room: 0.25, pat: ["----x-------x---", "----x-----x-x---", "----x-------x---", "----x---x-x-xxxx"] },
      { type: "drum", inst: "hat", L: 3, g: 0.04, pan: 0.3, pat: "x-xxx-xxx-xxx-xx" },
    ],
  }],
};

export function createSound9(ctx) {
  const music = ctx.music;
  if (music && typeof music.define === "function") music.define("zombie", ZOMBIE);
  const rnd = (a, b) => a + Math.random() * (b - a);
  let voices = 0;
  const last = Object.create(null);
  function bus() { const a = ctx.audio; return a && typeof a.sfxBus === "function" ? a.sfxBus() : null; }
  function gate(name, s) {
    const B = bus(); if (!B) return null;
    const t = B.ctx.currentTime;
    if (last[name] !== undefined && t - last[name] < s) return null;
    if (voices >= 6) return null;
    last[name] = t;
    return B;
  }
  // one voice: src -> gain envelope -> pan -> bus (+ reverb). Torn down when the source ends.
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
    voices++;
    src.onended = () => { voices--; try { src.disconnect(); g.disconnect(); if (p) p.disconnect(); if (v) v.disconnect(); } catch (_) { /* gone */ } };
    src.start(t); src.stop(t + atk + dur + rel + 0.05);
  }
  function tone(B, t, type, f0, f1, dur, peak, atk, rel, pan, verb, vib) {
    const o = B.ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + atk + dur);
    let lfo = null, lg = null;
    if (vib) { lfo = B.ctx.createOscillator(); lfo.frequency.value = vib[0]; lg = B.ctx.createGain(); lg.gain.value = vib[1]; lfo.connect(lg); lg.connect(o.frequency); lfo.start(t); lfo.stop(t + atk + dur + rel + 0.05); lfo.onended = () => { try { lfo.disconnect(); lg.disconnect(); } catch (_) { /* gone */ } }; }
    out(B, o, peak, atk, dur, rel, pan, verb, t);
  }
  function noise(B, t, kind, f0, f1, q, dur, peak, atk, rel, pan, verb, pink) {
    const c = B.ctx, s = c.createBufferSource();
    s.buffer = pink ? B.pink : B.white; s.loop = true;
    s.playbackRate.value = rnd(0.9, 1.1);
    const f = c.createBiquadFilter(); f.type = kind; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + atk + dur);
    s.connect(f);
    out(B, { connect: (n) => f.connect(n), disconnect: () => f.disconnect(), start: (x) => s.start(x), stop: (x) => s.stop(x), set onended(fn) { s.onended = () => { try { s.disconnect(); } catch (_) { /* gone */ } fn(); }; } },
      peak, atk, dur, rel, pan, verb, t);
  }
  const P = (pan) => Math.max(-0.9, Math.min(0.9, pan || 0));

  return {
    // out of the dirt: a wet "schlorp" (a falling filter sweep and a bubbly blorp)
    dig(pan) {
      const B = gate("dig", 0.12); if (!B) return;
      const t = B.ctx.currentTime + 0.01;
      noise(B, t, "lowpass", 1400, 260, 3, 0.22, 0.22, 0.01, 0.12, P(pan), 0.1, true);
      tone(B, t + 0.05, "sine", rnd(260, 320), rnd(90, 120), 0.14, 0.2, 0.005, 0.08, P(pan), 0.1);
    },
    // the mumble: "braaains... I mean... HUGS" - a low wobbly formant voice
    groan(pan, pitch) {
      const B = gate("groan", 0.9); if (!B) return;
      const t = B.ctx.currentTime + 0.01, f = (pitch || 1) * rnd(95, 125);
      tone(B, t, "sawtooth", f, f * 0.82, 0.75, 0.035, 0.08, 0.25, P(pan), 0.25, [5.5, 6]);
      noise(B, t, "bandpass", 700, 420, 5, 0.75, 0.09, 0.1, 0.25, P(pan), 0.2);
      tone(B, t + 0.82, "sawtooth", f * 1.25, f * 1.4, 0.22, 0.03, 0.03, 0.12, P(pan), 0.25, [7, 8]);
    },
    // the squash: a springy cartoon boing
    boing(pan, big) {
      const B = gate("boing", 0.05); if (!B) return;
      const t = B.ctx.currentTime + 0.005, f = big ? 160 : rnd(230, 290);
      tone(B, t, "triangle", f * 2.2, f, 0.18, 0.12, 0.003, 0.15, P(pan), 0.15, [22, f * 0.18]);
    },
    // fluff and sparkles
    poof(pan) {
      const B = gate("poof", 0.05); if (!B) return;
      const t = B.ctx.currentTime + 0.01;
      noise(B, t, "bandpass", 900, 3200, 1.2, 0.16, 0.16, 0.02, 0.12, P(pan), 0.25, true);
      tone(B, t + 0.06, "sine", rnd(1500, 1800), rnd(2300, 2600), 0.08, 0.05, 0.003, 0.25, P(pan), 0.4);
    },
    // a miss: the mallet thumps the soft dirt
    thump(pan) {
      const B = gate("thump", 0.08); if (!B) return;
      const t = B.ctx.currentTime + 0.005;
      tone(B, t, "sine", 120, 55, 0.08, 0.3, 0.002, 0.1, P(pan), 0.05);
      noise(B, t, "lowpass", 600, 200, 1, 0.08, 0.16, 0.002, 0.08, P(pan), 0.05, true);
    },
    // the saucepan flies off: a metal clang
    clang(pan) {
      const B = gate("clang", 0.08); if (!B) return;
      const t = B.ctx.currentTime + 0.005;
      for (const [f, a] of [[523, 0.07], [1187, 0.05], [1840, 0.035]]) tone(B, t, "triangle", f, f * 0.99, 0.02, a, 0.001, 0.6, P(pan), 0.3);
      noise(B, t, "highpass", 3000, 2500, 0.7, 0.03, 0.12, 0.001, 0.06, P(pan), 0.2);
    },
    // a balloon pops
    pop(pan) {
      const B = gate("pop", 0.08); if (!B) return;
      const t = B.ctx.currentTime + 0.005;
      noise(B, t, "highpass", 1800, 900, 0.8, 0.02, 0.4, 0.001, 0.07, P(pan), 0.2);
      tone(B, t, "sine", 500, 140, 0.04, 0.15, 0.001, 0.05, P(pan), 0.1);
    },
    // a zombie bumps the fence and a board clatters down
    knock(pan) {
      const B = gate("knock", 0.15); if (!B) return;
      const t = B.ctx.currentTime + 0.005;
      tone(B, t, "triangle", 210, 170, 0.04, 0.25, 0.002, 0.15, P(pan), 0.15);
      tone(B, t + 0.12, "triangle", 260, 200, 0.03, 0.16, 0.002, 0.12, P(pan), 0.15);
      noise(B, t + 0.18, "bandpass", 1200, 700, 2, 0.18, 0.12, 0.005, 0.15, P(pan), 0.2);
    },
    // a board nailed back on: tap tap TAP and a sparkle
    mend() {
      const B = gate("mend", 0.5); if (!B) return;
      const t = B.ctx.currentTime + 0.01;
      for (let i = 0; i < 3; i++) tone(B, t + i * 0.14, "triangle", 900 + i * 120, 820, 0.02, 0.1 + i * 0.03, 0.001, 0.12, -0.5, 0.15);
      tone(B, t + 0.45, "sine", 1568, 2093, 0.15, 0.06, 0.005, 0.4, -0.5, 0.5);
    },
  };
}
