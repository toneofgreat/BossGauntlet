// mg10-sound.js - MINIGAME 10 "THE CURSED GARDEN": its music state and its own sounds (LEVELS4.md A7 / MINIGAMES.md M10).
// createSound10(ctx) (shared key "mg10sound"):
//   - on build: ctx.music.define("garden", ...) - G major, 96 bpm: a ukulele strum and a marimba (L0) -> + bass and a
//     soft kick (L1) -> + claps and a shaker (L2) -> + a whistled tune (L3) -> + strings (L4). The level walks the
//     intensity up with your coins (you hear the garden get richer).
//   - one function per sound, synthesised lazily on audio.sfxBus() (a no-op while it is null), at most 14 voices,
//     every node stopped and disconnected after use. Nothing here runs per frame.
const R4 = "----------------";
const TUNE = "1 . 3 5 | 6 . 5 . | 3 . 2 1 | 2 . . . | 1 . 3 5 | 6 . 5 3 | 2 . 3 2 | 1 . . . | " +
  "4 . 6 . | 5 . 3 . | 4 . 3 2 | 3 . . . | 1 . 3 5 | 6 . 1' 6 | 5 . 2 3 | 1 . . .";
export const GARDEN = {
  bpm: 96, layers: 5, swing: 0.18, calm: true,
  forms: [{
    root: 67, scale: "major",
    prog: "1 | 4 | 1 | 5 | 6 | 4 | 1/3 | 5s,5 | 4 | 1/3 | 2 | 5 | 1 | 4 | 4,5 | 1",
    tracks: [
      { type: "arp", inst: "pluck", L: 0, g: 0.1, o: -1, ctr: 5, dec: 0.14, pan: -0.2, dly: 0.2, verb: 0.2, vel: 0.75,
        pat: ["0 0 1 2 - 1 2 0'", "0 - 1 2 0 1 2 1", "0 0 1 2 - 1 2 0'", "0' 2 1 0 2 1 0 ."] },
      { type: "arp", inst: "logdrum", L: 0, g: 0.07, o: 0, ctr: 4, pan: 0.3, room: 0.25, verb: 0.2, vel: 0.7,
        pat: ["- - 0 - - 2 - -", "- 1 - 0 - - 2 -", "- - 0 - - 2 - 1", "0 - 1 - 2 - 0' -"] },
      { type: "bass", inst: "bass", L: 1, g: 0.24, o: -2, sc: 1, soft: 1, len: 0.7,
        pat: ["r . . 5 r . 5 .", "r . . 5 r . 8 a", "r . . 5 r . 5 .", "r . 5 . 8 . 5 a"] },
      { type: "drum", inst: "kick", L: 1, g: 0.24, soft: 1, duck: 0.12, pat: ["x-------x-------", "x-------x-----x-", "x-------x-------", "x-----x-x---x-x-"] },
      { type: "drum", inst: "clap", L: 2, g: 0.08, room: 0.35, pan: 0.12, pat: ["----x-------x---", "----x-------x---", "----x-------x---", "----x-------x-x-"] },
      { type: "drum", inst: "shaker", L: 2, g: 0.045, pan: -0.3, pat: ["o-x-o-xoo-x-o-x-", "o-x-o-xoo-x-o-xo"] },
      { type: "mel", inst: "flute", L: 3, g: 0.1, o: 1, pan: 0.1, verb: 0.4, dly: 0.22, len: 0.85, lines: TUNE },
      { type: "mel", inst: "glock", L: 3, g: 0.05, o: 2, pan: -0.2, verb: 0.4, dly: 0.3, when: (fb, cyc) => cyc % 2 === 1, lines: TUNE },
      { type: "pad", inst: "strings", L: 4, g: 0.05, o: 0, ctr: 5, voices: 3, fat: 1, atk: 0.9, rel: 0.5, lp: 2600, cho: 0.6, verb: 0.55, vel: 0.7 },
      { type: "drum", inst: "tom", L: 4, g: 0.1, pan: 0.1, room: 0.2, pat: [R4, R4, R4, "------------a-b-"] },
    ],
  }],
};

export function createSound10(ctx) {
  const music = ctx.music;
  if (music && typeof music.define === "function") { try { music.define("garden", GARDEN); } catch (e) { /* the built-in states still play */ } }
  const rnd = (a, b) => a + Math.random() * (b - a);
  let voices = 0;
  const last = Object.create(null);
  function bus() { const a = ctx.audio; return a && typeof a.sfxBus === "function" ? a.sfxBus() : null; }
  function gate(name, s) { const B = bus(); if (!B) return null; const t = B.ctx.currentTime; if (last[name] !== undefined && t - last[name] < s) return null; last[name] = t; return voices < 14 ? B : null; }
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
    return src;
  }
  function tone(B, t, type, f0, f1, dur, peak, atk, rel, pan, verb) {
    const o = B.ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + atk + dur);
    return out(B, o, peak, atk, dur, rel, pan, verb, t);
  }
  function noise(B, t, kind, f0, f1, q, dur, peak, atk, rel, pan, verb) {
    const c = B.ctx, s = c.createBufferSource();
    s.buffer = B.pink || B.white; s.loop = true;
    const f = c.createBiquadFilter(); f.type = kind; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + atk + dur);
    s.connect(f);
    out(B, { connect: (n) => f.connect(n), disconnect: () => f.disconnect(), start: (x) => s.start(x), stop: (x) => s.stop(x), set onended(fn) { s.onended = () => { try { s.disconnect(); } catch (_) { /* gone */ } fn(); }; } }, peak, atk, dur, rel, pan, verb, t);
  }
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const bar = (B, t, f, peak, pan, verb) => { tone(B, t, "sine", f, f, 0.02, peak, 0.002, 0.45, pan, verb); tone(B, t, "sine", f * 3.93, f * 3.93, 0.01, peak * 0.16, 0.002, 0.1, pan, verb); };
  const duck = (k, len) => { if (music && music.duck) { try { music.duck(k, len); } catch (e) { /* fine */ } } };

  return {
    // planting: a soft dig, a pat-pat and a little pop as the seed goes in
    plant(pan) {
      const B = gate("plant", 0.12); if (!B) return;
      const t = B.ctx.currentTime + 0.01;
      noise(B, t, "lowpass", 900, 300, 0.8, 0.12, 0.22, 0.01, 0.12, pan || 0, 0.05);
      noise(B, t + 0.16, "bandpass", 600, 400, 1, 0.03, 0.12, 0.003, 0.06, pan || 0, 0.05);
      tone(B, t + 0.24, "sine", 520, 900, 0.04, 0.16, 0.003, 0.08, pan || 0, 0.15);
    },
    // a plant became ripe: two bright marimba notes and a tiny hum
    ripe(i, pan) {
      const B = gate("ripe", 0.18); if (!B) return;
      const t = B.ctx.currentTime + 0.01, base = 79 + ((i | 0) % 4) * 2;
      bar(B, t, mtof(base), 0.11, pan || 0, 0.3); bar(B, t + 0.09, mtof(base + 5), 0.09, pan || 0, 0.3);
      tone(B, t + 0.1, "triangle", mtof(base - 12) * 1.003, mtof(base - 12), 0.35, 0.03, 0.08, 0.2, pan || 0, 0.2);
    },
    // harvest: the plant squeaks "wheee!" (a rising, wobbly whistle)
    wheee(pan) {
      const B = gate("wheee", 0.1); if (!B) return;
      const t = B.ctx.currentTime + 0.01, f = rnd(700, 900);
      const o = tone(B, t, "triangle", f, f * 2.4, 0.32, 0.14, 0.02, 0.12, pan || 0, 0.2);
      if (o && o.frequency) { const lfo = B.ctx.createOscillator(), lg = B.ctx.createGain(); lfo.frequency.value = 18; lg.gain.value = 40; lfo.connect(lg); lg.connect(o.frequency); lfo.start(t); lfo.stop(t + 0.5); lfo.onended = () => { try { lfo.disconnect(); lg.disconnect(); } catch (_) { /* gone */ } }; }
      noise(B, t + 0.02, "lowpass", 1200, 500, 0.8, 0.06, 0.08, 0.005, 0.08, pan || 0, 0.05);
    },
    // a sale: a happy two-note "ka-ching" bell on top of the engine's payout
    sale(pan) {
      const B = gate("sale", 0.08); if (!B) return;
      const t = B.ctx.currentTime + 0.01;
      bar(B, t, mtof(88), 0.1, pan || 0, 0.25); bar(B, t + 0.07, mtof(95), 0.09, pan || 0, 0.25);
    },
    // a customer walks up: a little door-chime
    arrive(pan) {
      const B = gate("arrive", 0.5); if (!B) return;
      const t = B.ctx.currentTime + 0.01;
      bar(B, t, mtof(84), 0.05, pan || 0, 0.4); bar(B, t + 0.12, mtof(79), 0.045, pan || 0, 0.4);
    },
    // a new plot: the soil shuffles up out of the lawn
    plot() {
      const B = gate("plot", 0.3); if (!B) return;
      const t = B.ctx.currentTime + 0.01;
      noise(B, t, "lowpass", 400, 1400, 0.7, 0.35, 0.2, 0.05, 0.2, 0, 0.1);
      [0, 4, 7, 12].forEach((s, k) => bar(B, t + 0.2 + k * 0.07, mtof(72 + s), 0.08, 0, 0.3));
    },
    // the golden watering can: a shimmering splash
    can() {
      const B = gate("can", 0.2); if (!B) return;
      const t = B.ctx.currentTime + 0.01;
      noise(B, t, "highpass", 3000, 5000, 0.6, 0.4, 0.08, 0.04, 0.3, 0, 0.3);
      for (let k = 0; k < 6; k++) bar(B, t + k * 0.05, mtof(84 + [0, 4, 7, 11, 14, 16][k]), 0.05, rnd(-0.3, 0.3), 0.4);
    },
    // the case opens, the trophy lands with a whumpf, every plant sings one chord
    caseOpen() {
      const B = gate("caseOpen", 0.5); if (!B) return;
      const t = B.ctx.currentTime + 0.01;
      tone(B, t, "sawtooth", 140, 120, 0.25, 0.04, 0.02, 0.1, 0, 0.1);
      for (let k = 0; k < 8; k++) bar(B, t + 0.15 + k * 0.06, mtof(79 + [0, 2, 4, 7, 9, 12, 14, 16][k]), 0.07, rnd(-0.4, 0.4), 0.45);
    },
    whumpf() {
      const B = gate("whumpf", 0.4); if (!B) return;
      const t = B.ctx.currentTime + 0.01;
      tone(B, t, "sine", 120, 38, 0.18, 0.55, 0.003, 0.35, 0, 0.1);
      noise(B, t, "lowpass", 600, 120, 0.6, 0.2, 0.35, 0.005, 0.35, 0, 0.2);
      duck(0.3, 0.6);
    },
    choir() {
      const B = gate("choir", 1); if (!B) return;
      const t = B.ctx.currentTime + 0.02;
      const notes = [55, 62, 67, 71, 74, 79];
      notes.forEach((n, k) => {
        for (const det of [-6, 5]) {
          const o = B.ctx.createOscillator(); o.type = "sawtooth"; o.frequency.value = mtof(n) * Math.pow(2, det / 1200);
          const f = B.ctx.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = [700, 1100, 2400][k % 3]; f.Q.value = 2.2;
          o.connect(f);
          out(B, { connect: (x) => f.connect(x), disconnect: () => { o.disconnect(); f.disconnect(); }, start: (x) => o.start(x), stop: (x) => o.stop(x), set onended(fn) { o.onended = fn; } },
            0.035, 0.35, 1.6, 1.2, (k - 2.5) * 0.15, 0.5, t + k * 0.04);
        }
      });
      duck(0.35, 2.5);
    },
    // a soft "no" when you tap something you can't do yet
    nope() {
      const B = gate("nope", 0.25); if (!B) return;
      const t = B.ctx.currentTime + 0.01;
      tone(B, t, "triangle", 330, 300, 0.07, 0.08, 0.005, 0.06, 0, 0.05);
      tone(B, t + 0.1, "triangle", 262, 240, 0.09, 0.08, 0.005, 0.08, 0, 0.05);
    },
  };
}
