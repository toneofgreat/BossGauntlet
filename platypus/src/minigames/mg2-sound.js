// mg2-sound.js - MINIGAME 2 "PLATYPUS WORLD": its own little sounds (MINIGAMES.md Part B M2, LEVELS4.md A7 conventions).
// createMg2Sound(ctx) -> s (shared key "mg2sound"). Every sound is synthesised lazily on audio.sfxBus() (a no-op while it
// is null), uses a handful of voices and stops + disconnects every node after use. Nothing runs per frame.
//   s.tinyCheer(pan, n)   a whole town of tiny people going "yaaay!" (squeaky, many voices) as they become platypusses
//   s.eek(pan)            tiny people seeing a GIANT platypus: "eek!"
//   s.jetBy(pan)          a tiny jet zooms over
//   s.netDrop(pan)        a net bomb falls: a descending whistle
//   s.netHit(pan, hit)    the net lands: a soft fwump (+ a rope-boing when it caught you)
//   s.domePop(pan)        a megacity's glass dome pops: a crystal plink cascade
//   s.continent()         a whole continent is platypus: a rising chime run
//   s.cityHit(pan, k)     a city takes a zap: a rising plink (k = 0..1 how far along)

export function createMg2Sound(ctx) {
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
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + Math.min(0.05, dur * 0.3)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(dest);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
    keep(s, [f, g]);
  }

  return {
    tinyCheer(pan, n) {
      if (!gate("cheer", 0.25)) return;
      const voices = Math.max(4, Math.min(10, n || 6));
      one(0.26, pan || 0, 0.18, (B, t, d, k) => {
        for (let i = 0; i < voices; i++) {
          const f = rnd(900, 1500), st = t + rnd(0, 0.35), L = rnd(0.35, 0.6);
          // "yaaa-ay": up, a wobble, up again
          tone(B, d, k, st, "triangle", f, f * 1.35, L, 0.06, 0.03, 0);
          tone(B, d, k, st + L * 0.6, "sine", f * 1.3, f * 1.7, L * 0.5, 0.05, 0.02, 0);
        }
        noise(B, d, k, t, 0.6, 0.06, "bandpass", 3000, 4200, 1.2);
      });
    },
    eek(pan) {
      if (!gate("eek", 1.2)) return;
      one(0.2, pan || 0, 0.1, (B, t, d, k) => {
        for (let i = 0; i < 4; i++) { const f = rnd(1400, 2000), st = t + rnd(0, 0.2); tone(B, d, k, st, "square", f, f * 1.4, 0.16, 0.04, 0.01, 6); }
      });
    },
    jetBy(pan) {
      if (!gate("jet", 1.4)) return;
      one(0.22, pan || 0, 0.15, (B, t, d, k) => {
        noise(B, d, k, t, 1.4, 0.5, "bandpass", 700, 2400, 1.4);
        noise(B, d, k, t + 0.4, 1.0, 0.3, "bandpass", 2400, 600, 1.0);
        tone(B, d, k, t, "sawtooth", 880, 620, 1.3, 0.025, 0.4, 8);
      });
    },
    netDrop(pan) {
      if (!gate("drop", 0.4)) return;
      one(0.2, pan || 0, 0.1, (B, t, d, k) => { tone(B, d, k, t, "sine", 1800, 520, 1.15, 0.16, 0.05); });
    },
    netHit(pan, hit) {
      one(0.34, pan || 0, 0.1, (B, t, d, k) => {
        noise(B, d, k, t, 0.28, 0.6, "lowpass", 900, 220, 0.7);
        tone(B, d, k, t, "sine", 160, 70, 0.28, 0.5, 0.005);
        if (hit) { tone(B, d, k, t + 0.05, "triangle", 220, 520, 0.3, 0.18, 0.01); tone(B, d, k, t + 0.35, "triangle", 520, 260, 0.3, 0.12, 0.01); }
      });
    },
    domePop(pan) {
      if (!gate("dome", 0.5)) return;
      one(0.3, pan || 0, 0.4, (B, t, d, k) => {
        noise(B, d, k, t, 0.5, 0.5, "highpass", 3200, 5200, 0.7);
        const N = [2093, 2637, 3136, 3951, 3136, 4186];
        for (let i = 0; i < N.length; i++) tone(B, d, k, t + i * 0.05 + rnd(0, 0.02), "sine", N[i], N[i] * 0.99, 0.5, 0.12, 0.004);
        tone(B, d, k, t, "sine", 300, 90, 0.4, 0.3, 0.005);
      });
    },
    continent() {
      if (!gate("cont", 1.5)) return;
      one(0.26, 0, 0.45, (B, t, d, k) => {
        const N = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568];
        for (let i = 0; i < N.length; i++) {
          tone(B, d, k, t + i * 0.09, "triangle", N[i], N[i], 0.7, 0.14, 0.01);
          tone(B, d, k, t + i * 0.09, "sine", N[i] * 2, N[i] * 2, 0.5, 0.04, 0.01);
        }
      });
    },
    cityHit(pan, kk) {
      if (!gate("cityhit", 0.08)) return;
      one(0.22, pan || 0, 0.1, (B, t, d, k) => {
        const f = 600 + (kk || 0) * 700;
        tone(B, d, k, t, "triangle", f, f * 1.5, 0.18, 0.2, 0.005);
      });
    },
  };
}
