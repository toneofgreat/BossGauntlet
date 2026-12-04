// mg5-sound.js - MINIGAME 5 "THE UNIVERSE": its own sounds (MINIGAMES.md Part B M5, LEVELS4.md A7 conventions).
// createMg5Sound(ctx) -> s (shared key "mg5sound"). Every sound is synthesised lazily on audio.sfxBus() (a no-op while it
// is null), uses a handful of voices and stops + disconnects every node after use. Nothing runs per frame.
//   s.chime(n, pan)    a star / galaxy turned: a bell that climbs a pentatonic ladder with the count n
//   s.galaxy(pan)      a galaxy swirls into a platypus: a shimmering glide down then up
//   s.giant(pan)       a cosmic giant becomes a giant platypus: a deep comic bwomp + a rising whistle
//   s.bonk(pan)        an asteroid pillow: a soft whump + a little boing
//   s.boost()          a boost ring: a bright rising whoosh
//   s.lap()            a new lap: two happy notes
//   s.stage()          a new stage: a short fanfare
//   s.hole(pan)        a black hole pulls: a low wobbling wub
//   s.swell()          THE UNIVERSE: a warm major swell (the own stinger; the level ducks the music under it)

export function createMg5Sound(ctx) {
  const audio = ctx.audio;
  const bus = () => (audio && audio.sfxBus ? audio.sfxBus() : null);
  const last = Object.create(null);
  function gate(name, s) { const t = performance.now() / 1000; if (last[name] !== undefined && t - last[name] < s) return false; last[name] = t; return true; }

  function out(B, gain, pan, verb) {
    const g = B.ctx.createGain(); g.gain.value = gain;
    let head = g;
    if (pan) { const p = B.ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p); head = p; }
    head.connect(B.input);
    let vs = null;
    if (verb && B.verb) { vs = B.ctx.createGain(); vs.gain.value = verb; head.connect(vs); vs.connect(B.verb); }
    return { node: g, kill() { try { g.disconnect(); } catch (_) {} if (head !== g) try { head.disconnect(); } catch (_) {} if (vs) try { vs.disconnect(); } catch (_) {} } };
  }
  function one(gain, pan, verb, fn) {
    const B = bus(); if (!B) return;
    const o = out(B, gain, pan, verb), t = B.ctx.currentTime + 0.005;
    let n = 0;
    const keep = (src, nodes) => {
      n++;
      src.onended = () => { try { src.disconnect(); } catch (_) {} if (nodes) for (const x of nodes) try { x.disconnect(); } catch (_) {} if (--n === 0) o.kill(); };
    };
    try { fn(B, t, o.node, keep); } catch (e) { /* never fatal */ }
    if (n === 0) o.kill();
  }
  function tone(B, dest, keep, t, type, f0, f1, dur, peak, atk, q, lp) {
    const c = B.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + (atk || 0.01)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let f = null;
    if (q) { f = c.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = (f0 + f1) / 2; f.Q.value = q; o.connect(f); f.connect(g); }
    else if (lp) { f = c.createBiquadFilter(); f.type = "lowpass"; f.frequency.setValueAtTime(lp[0], t); f.frequency.exponentialRampToValueAtTime(lp[1], t + dur * 0.6); f.Q.value = 0.8; o.connect(f); f.connect(g); }
    else o.connect(g);
    g.connect(dest);
    o.start(t); o.stop(t + dur + 0.05);
    keep(o, f ? [g, f] : [g]);
    return o;
  }
  function noise(B, dest, keep, t, dur, peak, type, f0, f1, q) {
    const c = B.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = B.white || B.pink; if (!s.buffer) return;
    f.type = type || "bandpass"; f.frequency.setValueAtTime(f0, t); if (f1 && f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t + dur); f.Q.value = q || 1;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + Math.min(0.08, dur * 0.3)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(dest);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
    keep(s, [f, g]);
  }
  // C major pentatonic, two octaves and a bit
  const PENTA = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51, 1567.98, 1760, 2093];

  return {
    chime(n, pan) {
      if (!gate("chime", 0.05)) return;
      const f = PENTA[Math.max(0, n | 0) % PENTA.length];
      one(0.2, pan || 0, 0.35, (B, t, d, k) => {
        tone(B, d, k, t, "sine", f, f, 0.9, 0.35, 0.004);
        tone(B, d, k, t, "sine", f * 2.01, f * 2.01, 0.5, 0.1, 0.004);
        tone(B, d, k, t, "triangle", f * 3, f * 3, 0.25, 0.05, 0.004);
      });
    },
    galaxy(pan) {
      if (!gate("galaxy", 0.15)) return;
      one(0.24, pan || 0, 0.5, (B, t, d, k) => {
        tone(B, d, k, t, "sine", 1600, 500, 0.45, 0.2, 0.02);
        tone(B, d, k, t + 0.35, "sine", 500, 2000, 0.6, 0.18, 0.03);
        tone(B, d, k, t + 0.35, "triangle", 750, 3000, 0.55, 0.06, 0.03);
        noise(B, d, k, t, 1.0, 0.12, "bandpass", 6000, 2500, 2);
      });
    },
    giant(pan) {
      if (!gate("giant", 0.3)) return;
      one(0.42, pan || 0, 0.4, (B, t, d, k) => {
        tone(B, d, k, t, "sine", 110, 38, 0.7, 0.7, 0.01);
        tone(B, d, k, t, "triangle", 220, 66, 0.5, 0.25, 0.01);
        noise(B, d, k, t, 0.6, 0.3, "lowpass", 900, 180, 0.7);
        tone(B, d, k, t + 0.35, "sine", 420, 1400, 0.6, 0.14, 0.08);
        tone(B, d, k, t + 0.9, "sine", 1400, 1760, 0.3, 0.12, 0.02);
      });
    },
    bonk(pan) {
      if (!gate("bonk", 0.25)) return;
      one(0.36, pan || 0, 0.12, (B, t, d, k) => {
        noise(B, d, k, t, 0.25, 0.5, "lowpass", 600, 150, 0.8);
        tone(B, d, k, t, "sine", 160, 70, 0.25, 0.6, 0.004);
        tone(B, d, k, t + 0.06, "sine", 200, 520, 0.28, 0.22, 0.01);
      });
    },
    boost() {
      if (!gate("boost", 0.3)) return;
      one(0.3, 0, 0.3, (B, t, d, k) => {
        noise(B, d, k, t, 0.9, 0.4, "bandpass", 500, 4200, 1.4);
        tone(B, d, k, t, "sawtooth", 220, 880, 0.6, 0.06, 0.05, 0, [600, 4000]);
        tone(B, d, k, t + 0.1, "sine", 660, 1320, 0.5, 0.14, 0.03);
      });
    },
    lap() {
      if (!gate("lap", 1)) return;
      one(0.24, 0, 0.3, (B, t, d, k) => {
        tone(B, d, k, t, "triangle", 783.99, 783.99, 0.18, 0.3, 0.005);
        tone(B, d, k, t + 0.14, "triangle", 1046.5, 1046.5, 0.4, 0.3, 0.005);
      });
    },
    stage() {
      if (!gate("stage", 1)) return;
      one(0.26, 0, 0.4, (B, t, d, k) => {
        const N = [523.25, 659.25, 783.99, 1046.5], T = [0, 0.12, 0.24, 0.38], Lh = [0.12, 0.12, 0.14, 0.7];
        for (let i = 0; i < N.length; i++) {
          tone(B, d, k, t + T[i], "sawtooth", N[i], N[i], Lh[i], 0.1, 0.02, 0, [1800, 900]);
          tone(B, d, k, t + T[i], "sine", N[i] * 2, N[i] * 2, Lh[i], 0.1, 0.01);
        }
      });
    },
    hole(pan) {
      if (!gate("hole", 1.6)) return;
      one(0.3, pan || 0, 0.25, (B, t, d, k) => {
        const o = tone(B, d, k, t, "sawtooth", 55, 42, 1.4, 0.4, 0.15, 0, [300, 120]);
        const lfo = B.ctx.createOscillator(), lg = B.ctx.createGain();
        lfo.frequency.value = 6; lg.gain.value = 14; lfo.connect(lg); lg.connect(o.frequency);
        lfo.start(t); lfo.stop(t + 1.45); keep(lfo, [lg]);
        tone(B, d, k, t, "sine", 70, 50, 1.3, 0.4, 0.2);
      });
    },
    swell() {
      if (!gate("swell", 4)) return;
      one(0.32, 0, 0.6, (B, t, d, k) => {
        // a warm C major add9 bloom: detuned saws through an opening low-pass, a bell on top
        const C = [130.81, 196, 261.63, 329.63, 392, 587.33];
        for (let i = 0; i < C.length; i++) {
          for (const det of [0.997, 1.003]) tone(B, d, k, t + i * 0.06, "sawtooth", C[i] * det, C[i] * det, 5.5, 0.05, 1.6, 0, [300, 2600]);
        }
        tone(B, d, k, t + 1.6, "sine", 1046.5, 1046.5, 3.2, 0.12, 0.01);
        tone(B, d, k, t + 1.9, "sine", 1567.98, 1567.98, 2.8, 0.08, 0.01);
        tone(B, d, k, t + 2.2, "sine", 2093, 2093, 2.4, 0.06, 0.01);
      });
    },
  };
}
