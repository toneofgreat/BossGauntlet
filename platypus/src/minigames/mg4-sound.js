// mg4-sound.js - MINIGAME 4 "EVERY BEAST AND GOD": its own little sounds (LEVELS4.md A7 conventions). createMg4Sound(ctx)
// -> s (shared key "mg4sound"). Synthesised lazily on audio.sfxBus() (a no-op while it is null); every node is stopped and
// disconnected after use; nothing runs per frame.
//   s.glowOpen()      a weak spot opens: a bright rising "NOW!" chime
//   s.whoosh(pan)     the dragon's swoop rushes past
//   s.bubble(pan)     a slow-time bubble blooms (a low wobbling whoom)
//   s.pop(pan)        a little parade beast turns: a squeaky pop
//   s.seat(k)         a new platypus sits down on its cloud seat: a sparkly harp run (higher each seat)
//   s.choir()         a beast / god becomes a platypus: a warm "aaah" chord swell
export function createMg4Sound(ctx) {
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
  function noise(B, dest, keep, t, dur, peak, type, f0, f1, q, atk) {
    const c = B.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = B.white || B.pink; if (!s.buffer) return;
    f.type = type || "bandpass"; f.frequency.setValueAtTime(f0, t); if (f1 && f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t + dur); f.Q.value = q || 1;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + (atk || 0.01)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(dest);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
    keep(s, [f, g]);
  }

  return {
    glowOpen() {
      if (!gate("glow", 0.5)) return;
      one(0.26, 0, 0.3, (B, t, d, k) => {
        const N = [784, 988, 1175, 1568];
        N.forEach((f, i) => { tone(B, d, k, t + i * 0.06, "triangle", f, f, 0.32, 0.22, 0.01); tone(B, d, k, t + i * 0.06, "sine", f * 2, f * 2, 0.2, 0.06, 0.01); });
      });
    },
    whoosh(pan) {
      if (!gate("whoosh", 0.4)) return;
      one(0.5, pan || 0, 0.2, (B, t, d, k) => {
        noise(B, d, k, t, 1.1, 0.7, "bandpass", 300, 1800, 0.9, 0.45);
        noise(B, d, k, t + 0.2, 0.9, 0.4, "lowpass", 500, 140, 0.7, 0.3);
      });
    },
    bubble(pan) {
      if (!gate("bubble", 0.25)) return;
      one(0.3, pan || 0, 0.35, (B, t, d, k) => {
        const o = tone(B, d, k, t, "sine", 140, 320, 0.7, 0.5, 0.06);
        void o;
        tone(B, d, k, t + 0.05, "triangle", 520, 260, 0.6, 0.12, 0.05);
        tone(B, d, k, t + 0.3, "sine", 1046, 1046, 0.4, 0.06, 0.02);
      });
    },
    pop(pan) {
      if (!gate("pop", 0.05)) return;
      one(0.28, pan || 0, 0.1, (B, t, d, k) => {
        const f = rnd(700, 1100);
        noise(B, d, k, t, 0.05, 0.5, "highpass", 2200, 2200, 0.7);
        tone(B, d, k, t, "sine", f, f * 2.2, 0.12, 0.3, 0.004);
        tone(B, d, k, t + 0.07, "square", f * 1.6, f * 2.4, 0.1, 0.06, 0.01, 5);
      });
    },
    seat(i) {
      if (!gate("seat", 0.6)) return;
      one(0.24, 0, 0.45, (B, t, d, k) => {
        const base = 523.25 * Math.pow(2, (i || 0) / 12 * 2);
        for (let j = 0; j < 6; j++) { const f = base * Math.pow(2, [0, 4, 7, 12, 16, 19][j] / 12); tone(B, d, k, t + j * 0.07, "triangle", f, f, 0.6, 0.16, 0.005); }
      });
    },
    choir() {
      if (!gate("choir", 1.5)) return;
      one(0.22, 0, 0.6, (B, t, d, k) => {
        for (const f of [261.6, 329.6, 392, 523.3]) {
          tone(B, d, k, t, "sawtooth", f, f * 1.003, 2.2, 0.1, 0.5, 4);
          tone(B, d, k, t, "sawtooth", f * 0.997, f, 2.2, 0.08, 0.6, 7);
        }
      });
    },
  };
}
