// mg1-sound.js - MINIGAME 1 "ZAP THE ARMY": its own little sounds (MINIGAMES.md Part B M1, LEVELS4.md A7 conventions).
// createMg1Sound(ctx) -> s (shared key "mg1sound"). Every sound is synthesised lazily on audio.sfxBus() (a no-op while
// it is null), uses a handful of voices and stops + disconnects every node after use. Nothing runs per frame.
//   s.squeak(pan)      a soldier turned: his "hey!" pitched up into a rubber-toy squeak + a boing
//   s.capPop(pan)      an officer's cap flies off
//   s.tankBwomp(pan)   a tank puffs into a GIANT platypus: a deep comic bwomp + a rising whistle
//   s.flagUp()         the platypus flag goes up: a bright little brass-ish fanfare

export function createMg1Sound(ctx) {
  const audio = ctx.audio;
  const bus = () => (audio && audio.sfxBus ? audio.sfxBus() : null);
  const last = Object.create(null);
  function gate(name, s) { const t = performance.now() / 1000; if (last[name] !== undefined && t - last[name] < s) return false; last[name] = t; return true; }
  const rnd = (a, b) => a + Math.random() * (b - a);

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
  // a gliding tone with an attack / decay envelope (optionally through a band-pass)
  function tone(B, dest, keep, t, type, f0, f1, dur, peak, atk, q) {
    const c = B.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + (atk || 0.01)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let f = null;
    if (q) { f = c.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = (f0 + f1) / 2; f.Q.value = q; o.connect(f); f.connect(g); } else o.connect(g);
    g.connect(dest);
    o.start(t); o.stop(t + dur + 0.05);
    keep(o, f ? [g, f] : [g]);
    return o;
  }
  function noise(B, dest, keep, t, dur, peak, type, f0, f1, q) {
    const c = B.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = B.white || B.pink; if (!s.buffer) return;
    f.type = type || "bandpass"; f.frequency.setValueAtTime(f0, t); if (f1 && f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t + dur); f.Q.value = q || 1;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(dest);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
    keep(s, [f, g]);
  }

  return {
    squeak(pan) {
      if (!gate("squeak", 0.07)) return;
      one(0.32, pan || 0, 0.12, (B, t, d, k) => {
        const f = rnd(780, 980);
        // "hey-EEK": a quick voice-ish formant that shoots up into a toy squeak
        tone(B, d, k, t, "sawtooth", f * 0.45, f * 1.6, 0.12, 0.18, 0.008, 3);
        tone(B, d, k, t + 0.08, "square", f * 1.5, f * 2.3, 0.16, 0.12, 0.01, 6);
        tone(B, d, k, t + 0.1, "sine", f * 2.2, f * 1.7, 0.14, 0.2, 0.01);
        // the boing
        tone(B, d, k, t + 0.16, "sine", 170, 420, 0.22, 0.28, 0.01);
        tone(B, d, k, t + 0.16, "triangle", 340, 820, 0.18, 0.08, 0.01);
      });
    },
    capPop(pan) {
      if (!gate("cap", 0.1)) return;
      one(0.3, pan || 0, 0.08, (B, t, d, k) => {
        noise(B, d, k, t, 0.06, 0.6, "highpass", 2400, 2400, 0.7);
        tone(B, d, k, t, "sine", 600, 1500, 0.09, 0.3, 0.004);
        tone(B, d, k, t + 0.05, "triangle", 1300, 2600, 0.25, 0.08, 0.02);
      });
    },
    tankBwomp(pan) {
      if (!gate("bwomp", 0.3)) return;
      one(0.42, pan || 0, 0.3, (B, t, d, k) => {
        tone(B, d, k, t, "sine", 120, 42, 0.55, 0.7, 0.01);
        tone(B, d, k, t, "triangle", 240, 70, 0.4, 0.25, 0.01);
        noise(B, d, k, t, 0.5, 0.35, "lowpass", 900, 200, 0.7);
        // the whistle as it puffs up
        tone(B, d, k, t + 0.3, "sine", 500, 1400, 0.5, 0.12, 0.08);
        tone(B, d, k, t + 0.75, "sine", 1400, 1700, 0.25, 0.1, 0.02);
      });
    },
    flagUp() {
      if (!gate("flag", 2)) return;
      one(0.28, 0, 0.35, (B, t, d, k) => {
        const N = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5];
        const T = [0, 0.14, 0.28, 0.42, 0.7, 0.84], L = [0.13, 0.13, 0.13, 0.26, 0.13, 0.7];
        for (let i = 0; i < N.length; i++) {
          tone(B, d, k, t + T[i], "sawtooth", N[i], N[i], L[i], 0.12, 0.02, 2);
          tone(B, d, k, t + T[i], "square", N[i] * 0.5, N[i] * 0.5, L[i], 0.05, 0.02);
        }
      });
    },
  };
}
