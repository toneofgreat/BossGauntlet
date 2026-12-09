// a2sound19.js - AREA 2 · LEVEL 2 "THE TRIBE": its own little sounds (LEVELS4.md A7 conventions).
// createSound19(ctx) -> s19 (shared key "a2sound19"). Every sound is synthesised lazily on audio.sfxBus() (a no-op while
// it is null), uses a handful of voices, and stops + disconnects every node after use. Nothing is scheduled per frame.
// The music is the engine's own states (chill, stealth, build, tribe, lullaby).

export function createSound19(ctx) {
  const audio = ctx.audio, music = ctx.music;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const bus = () => (audio && audio.sfxBus ? audio.sfxBus() : null);
  const last = Object.create(null);
  function gate(name, s) { const t = performance.now() / 1000; if (last[name] !== undefined && t - last[name] < s) return false; last[name] = t; return true; }
  const duck = (k, len) => { if (music && music.duck) { try { music.duck(k, len); } catch (e) { /* fine */ } } };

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
    const keep = (src, nodes) => { n++; src.onended = () => { try { src.disconnect(); } catch (_) {} if (nodes) for (const x of nodes) try { x.disconnect(); } catch (_) {} if (--n === 0) o.kill(); }; };
    fn(B, t, o.node, keep);
    if (n === 0) o.kill();
  }
  function tone(B, dest, keep, t, type, f0, f1, dur, peak, atk) {
    const c = B.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + (atk || 0.005)); g.gain.setTargetAtTime(0.0001, t + (atk || 0.005), Math.max(0.01, dur / 4.6));
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.08); keep(o, [g]);
  }
  function noise(B, dest, keep, t, kind, f0, f1, dur, peak, Q) {
    const c = B.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = B.white; s.loop = true;
    f.type = kind; f.frequency.setValueAtTime(f0, t); if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur); f.Q.value = Q || 1;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + 0.004); g.gain.setTargetAtTime(0.0001, t + 0.004, Math.max(0.01, dur / 4.6));
    s.connect(f); f.connect(g); g.connect(dest); s.start(t); s.stop(t + dur + 0.08); keep(s, [f, g]);
  }
  const NOTE = (m) => 440 * Math.pow(2, (m - 69) / 12);

  return {
    // a pebble clacks on stones (or plops in the water: the level plays splashSmall instead)
    pebble(pan) {
      if (!gate("pebble", 0.05)) return;
      one(0.5, pan || 0, 0.15, (B, t, d, k) => {
        noise(B, d, k, t, "bandpass", 3200, 2400, 0.05, 0.5, 6);
        noise(B, d, k, t + 0.09, "bandpass", 2800, 2200, 0.04, 0.3, 6);
        tone(B, d, k, t, "triangle", 1900, 1500, 0.06, 0.12);
      });
    },
    // "you were seen": a short low two-note sting
    spotted() {
      if (!gate("spotted", 0.4)) return;
      duck(0.5, 0.8);
      one(0.45, 0, 0.3, (B, t, d, k) => { tone(B, d, k, t, "sawtooth", NOTE(50), NOTE(50), 0.22, 0.18); tone(B, d, k, t + 0.16, "sawtooth", NOTE(56), NOTE(55), 0.5, 0.2); noise(B, d, k, t, "lowpass", 600, 200, 0.3, 0.25, 1); });
    },
    // a hut / building finished: a bright little rising arpeggio with a wooden knock
    built() {
      if (!gate("built", 0.3)) return;
      duck(0.6, 1.2);
      one(0.38, 0, 0.35, (B, t, d, k) => {
        [60, 64, 67, 72, 76].forEach((m, i) => tone(B, d, k, t + i * 0.075, "triangle", NOTE(m + 12), NOTE(m + 12), 0.5, 0.16));
        noise(B, d, k, t, "bandpass", 900, 700, 0.08, 0.4, 3);
      });
    },
    // an egg cracks: little ticks, then a pop
    eggCrack(i) {
      one(0.5, 0, 0.2, (B, t, d, k) => {
        for (let n = 0; n < 3; n++) noise(B, d, k, t + n * rnd(0.05, 0.09), "highpass", 4200 + (i || 0) * 300, 3800, 0.025, 0.35, 2);
        tone(B, d, k, t + 0.24, "sine", 1400, 700, 0.08, 0.15);
      });
    },
    // the pups are here: a soft music-box chord
    hatch() {
      duck(0.5, 2.5);
      one(0.35, 0, 0.5, (B, t, d, k) => { [72, 76, 79, 84, 88].forEach((m, i) => tone(B, d, k, t + i * 0.12, "sine", NOTE(m), NOTE(m), 1.4, 0.13, 0.01)); });
    },
    // a critter squeak (bloodless: it is just startled)
    squeak(pan) {
      if (!gate("squeak", 0.06)) return;
      one(0.35, pan || 0, 0.1, (B, t, d, k) => { const f = rnd(1500, 2100); tone(B, d, k, t, "square", f, f * 1.6, 0.09, 0.08); tone(B, d, k, t + 0.1, "square", f * 1.2, f * 0.8, 0.08, 0.06); });
    },
    // a meter dipped: a gentle two-note "hm?"
    attention() {
      if (!gate("attn", 2)) return;
      one(0.3, 0, 0.3, (B, t, d, k) => { tone(B, d, k, t, "triangle", NOTE(76), NOTE(76), 0.25, 0.14); tone(B, d, k, t + 0.2, "triangle", NOTE(72), NOTE(72), 0.4, 0.12); });
    },
    // the feast horn: a long warm horn call
    horn() {
      duck(0.4, 2.2);
      one(0.42, 0, 0.6, (B, t, d, k) => {
        tone(B, d, k, t, "sawtooth", NOTE(55), NOTE(55), 0.6, 0.12, 0.08);
        tone(B, d, k, t + 0.55, "sawtooth", NOTE(62), NOTE(62), 1.4, 0.14, 0.08);
        tone(B, d, k, t, "sine", NOTE(43), NOTE(43), 2.0, 0.12, 0.1);
      });
    },
  };
}
