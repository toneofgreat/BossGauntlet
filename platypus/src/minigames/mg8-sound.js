// mg8-sound.js - MINIGAME 8 "DEFEND THE BASE: WAVES 21-30": its music state and its own sounds (MINIGAMES.md M8,
// LEVELS4.md A7). createSound8(ctx) (shared key "mg8sound"):
//   - music.define("glitch", ...)  D minor, 148 bpm: the combat drums on a four-on-the-floor kick, a bit-crushed
//     pluck arp that stutters, a glassy pad, a square-ish lead; the intensity (the wave) adds layers.
//   - sounds, synthesised lazily on audio.sfxBus() (a no-op while it is null), at most 6 voices of their own, every node
//     stopped and disconnected after use: zap (a digital chirp), glitch (a stuttering bleep for the sky / a teleport),
//     warp (the boss blinks), squeak (the biggest plush toy in history lands), sparkle (unreal weapon bought).
// Nothing here runs per frame.

export const GLITCH = {
  bpm: 148, layers: 5, swing: 0, hot: true,
  forms: [{
    root: 62, scale: "minor",
    prog: "1 | 6 | 3 | 7 | 1 | 6 | 4 | 5M | 1 | 6 | 3 | 7 | 4 | 6 | 4,5M | 1",
    tracks: [
      { type: "drum", inst: "kick", L: 0, g: 0.48, duck: 0.45, pat: ["x---x---x---x---", "x---x---x---x---", "x---x---x---x---", "x---x---x-x-x-x-"] },
      { type: "drum", inst: "snare", L: 0, g: 0.27, room: 0.3, pat: ["----x-------x---", "----x-------x---", "----x-------x---", "----x---x-x-xxxx"] },
      { type: "drum", inst: "hat", L: 0, g: 0.06, pan: 0.3, pat: "x-o-x-o-x-o-x-o-" },
      { type: "drum", inst: "crash", L: 0, g: 0.12, verb: 0.3, pat: ["X", "", "", "", "", "", "", ""] },
      { type: "bass", inst: "bass", L: 1, g: 0.3, o: -2, sc: 1, len: 0.7, pat: ["r - r r 8 - r r - r 8 r r - 5 8", "r r - r 8 - r - r r 8 r 5 - 8 a"] },
      { type: "arp", inst: "pluck", L: 2, g: 0.09, o: 1, dec: 0.07, pan: -0.3, dly: 0.25, verb: 0.2, vel: 0.75,
        pat: ["0 1 2 1 0 1 2 3 0 1 2 1 0 0 0 0", "0 2 1 2 0 2 3 2 0 2 1 2 3 3 3 3"] },
      { type: "pad", inst: "glass", L: 2, g: 0.06, o: 1, voices: "top", atk: 0.6, rel: 0.3, verb: 0.55, pan: 0.3, vel: 0.7 },
      { type: "drum", inst: "tick", L: 3, g: 0.08, pan: 0.25, room: 0.2, pat: ["x-x-xxx-x-x-x-xx", "x-x-x-x-xxxxx-x-"] },
      { type: "pad", inst: "brass", L: 3, g: 0.11, o: 0, voices: 2, pan: 0.2, verb: 0.3, stab: 2.2, rhythm: ["x-----x---x-----", "x--x--x-----x-x-"] },
      { type: "mel", inst: "lead", L: 4, g: 0.13, o: 0, dbl: 12, verb: 0.35, dly: 0.2, len: 0.9,
        lines: "1 . 5 . | 3 . 1 . | 3 5 6 . | 5 . 7, . | 1 . 5 1' | 6 5 3 . | 1 . 2 3 | 5 . . . | " +
          "5 . 7 1' | 2' . 1' 7 | 6 . 5 3 | 5 . 7, . | 1' . 5 . | 6 5 3 2 | 1 2 2 #7, | 1 . . ." },
      { type: "drum", inst: "riser", L: 4, g: 0.08, verb: 0.3, pat: ["", "", "", "x"] },
    ],
  }],
};

export function createSound8(ctx) {
  const music = ctx.music;
  if (music && typeof music.define === "function") { try { music.define("glitch", GLITCH); } catch (e) { /* the combat state is the fallback */ } }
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
  function tone(B, t, type, f0, f1, dur, peak, atk, rel, pan, verb) {
    const o = B.ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + atk + dur);
    out(B, o, peak, atk, dur, rel, pan, verb, t);
  }
  const P = (pan) => Math.max(-0.9, Math.min(0.9, pan || 0));
  return {
    // a digital chirp (wave start, a new UNREAL type shows up)
    zap(pan) {
      const B = gate("zap", 0.08); if (!B) return;
      const t = B.ctx.currentTime + 0.005;
      tone(B, t, "square", 1800, 300, 0.09, 0.05, 0.002, 0.05, P(pan), 0.15);
      tone(B, t + 0.07, "square", 600, 2400, 0.06, 0.04, 0.002, 0.05, P(pan), 0.15);
    },
    // the stutter: four tiny random bleeps (the sky glitches, a callout)
    glitch(pan) {
      const B = gate("glitch8", 0.3); if (!B) return;
      const t = B.ctx.currentTime + 0.005;
      for (let k = 0; k < 4; k++) tone(B, t + k * 0.045, "square", rnd(300, 2400), rnd(300, 2400), 0.03, 0.035, 0.001, 0.02, P(pan), 0.1);
    },
    // the boss blinks away: a falling-then-rising whoosh
    warp(pan) {
      const B = gate("warp", 0.4); if (!B) return;
      const t = B.ctx.currentTime + 0.01;
      tone(B, t, "sawtooth", 900, 120, 0.22, 0.05, 0.01, 0.08, P(pan), 0.3);
      tone(B, t + 0.2, "sine", 160, 1400, 0.2, 0.08, 0.01, 0.15, P(pan), 0.4);
    },
    // the biggest plush toy in history lands: a huge soft squeak (two rubbery chirps) + a thump
    squeak() {
      const B = gate("squeak", 0.5); if (!B) return;
      const t = B.ctx.currentTime + 0.01;
      tone(B, t, "sine", 95, 40, 0.25, 0.4, 0.004, 0.25, 0, 0.2);
      tone(B, t + 0.02, "triangle", 700, 1250, 0.14, 0.16, 0.01, 0.1, 0, 0.35);
      tone(B, t + 0.2, "triangle", 1150, 620, 0.2, 0.14, 0.01, 0.15, 0, 0.4);
    },
    // a sparkly arpeggio (an UNREAL item, a boss poofs)
    sparkle() {
      const B = gate("sparkle8", 0.3); if (!B) return;
      const t = B.ctx.currentTime + 0.01, base = [880, 1109, 1319, 1760, 2217];
      for (let k = 0; k < base.length; k++) tone(B, t + k * 0.06, "sine", base[k], base[k], 0.08, 0.06, 0.003, 0.25, (k - 2) * 0.2, 0.45);
    },
  };
}
