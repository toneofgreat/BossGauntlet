// mg7-sound.js - MINIGAME 7's own sounds (MINIGAMES.md Part B "M7", LEVELS4.md A7 conventions). Owned by the M7 builder.
// createSound7(ctx) (shared key "mg7Sound"): synthesised lazily on audio.sfxBus() (a no-op while it is null, e.g. before
// the first gesture), at most 6 voices of its own, every node stopped and disconnected after use, each sound rate-limited.
//   powerUp(kind)  a sparkly rising "power-up!" jingle when a power-up kind shows up for the first time (shield = glassy,
//                  boots = zippy, jet = whoosh, giant = low brassy, heal = soft chime)
//   bugle()        a toy bugle call: the General is coming (wave 20)
//   squeak()       the giant plush General's squeeze-toy squeak (the win)
//   gate()         a heavy gate clank (the west gate opens at wave 11)
// Nothing here runs per frame.

export function createSound7(ctx) {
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
  function noise(B, t, kind, f0, f1, q, dur, peak, atk, rel, pan, verb) {
    if (!B.white) return;
    const c = B.ctx, s = c.createBufferSource();
    s.buffer = B.white; s.loop = true;
    s.playbackRate.value = rnd(0.9, 1.1);
    const f = c.createBiquadFilter(); f.type = kind; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + atk + dur);
    s.connect(f);
    out(B, { connect: (n) => f.connect(n), disconnect: () => f.disconnect(), start: (x) => s.start(x), stop: (x) => s.stop(x), set onended(fn) { s.onended = () => { try { s.disconnect(); } catch (_) { /* gone */ } fn(); }; } },
      peak, atk, dur, rel, pan, verb, t);
  }

  return {
    powerUp(kind) {
      const B = gate("power", 0.6); if (!B) return;
      const t = B.ctx.currentTime + 0.01;
      const base = kind === "giant" ? 262 : kind === "heal" ? 523 : kind === "boots" ? 659 : 440;
      const wave = kind === "giant" ? "sawtooth" : kind === "shield" ? "triangle" : "square";
      const steps = [1, 1.26, 1.5, 2];
      for (let k = 0; k < 4; k++) tone(B, t + k * 0.075, wave, base * steps[k], base * steps[k] * 1.01, 0.06, kind === "giant" ? 0.035 : 0.03, 0.004, 0.08, 0, 0.25);
      if (kind === "jet") noise(B, t, "bandpass", 600, 3200, 1.4, 0.35, 0.06, 0.02, 0.15, 0, 0.1);
      if (kind === "boots") noise(B, t + 0.05, "highpass", 4000, 7000, 0.7, 0.18, 0.03, 0.005, 0.1, 0, 0.1);
      if (kind === "shield" || kind === "heal") tone(B, t + 0.3, "sine", base * 3, base * 3, 0.25, 0.03, 0.005, 0.4, 0, 0.5);
    },
    bugle() {
      const B = gate("bugle", 3); if (!B) return;
      const t = B.ctx.currentTime + 0.02;
      // G C E G - E G (a toy "charge!")
      const notes = [[392, 0.12], [523, 0.12], [659, 0.12], [784, 0.3], [659, 0.12], [784, 0.55]];
      let at = t;
      for (const [f, d] of notes) {
        tone(B, at, "sawtooth", f, f, d, 0.035, 0.012, 0.08, 0, 0.3);
        tone(B, at, "square", f * 0.5, f * 0.5, d, 0.012, 0.012, 0.08, 0, 0.2);
        at += d + 0.04;
      }
    },
    squeak() {
      const B = gate("squeak", 0.35); if (!B) return;
      const t = B.ctx.currentTime + 0.01;
      tone(B, t, "square", 900, 1500, 0.09, 0.03, 0.005, 0.05, 0, 0.1);
      tone(B, t + 0.11, "square", 1500, 820, 0.12, 0.028, 0.005, 0.08, 0, 0.15);
      noise(B, t, "bandpass", 1800, 1200, 4, 0.18, 0.02, 0.005, 0.08, 0, 0);
    },
    gate() {
      const B = gate("gate", 1.5); if (!B) return;
      const t = B.ctx.currentTime + 0.01;
      tone(B, t, "triangle", 140, 90, 0.18, 0.12, 0.003, 0.3, -0.5, 0.3);
      noise(B, t, "bandpass", 900, 400, 2, 0.25, 0.08, 0.002, 0.25, -0.5, 0.2);
      tone(B, t + 0.22, "triangle", 120, 80, 0.12, 0.09, 0.003, 0.3, -0.5, 0.3);
    },
  };
}
