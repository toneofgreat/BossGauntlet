// mg3-sound.js - MINIGAME 3 "PLANET PLATYPUS": its own sounds (MINIGAMES.md M3, LEVELS4.md A7 conventions).
// createMg3Sound(ctx) (shared key "mg3sound"). Everything is synthesised lazily on audio.sfxBus() (a no-op while it is
// null), at most 8 voices of its own, every node stopped and disconnected after use. Nothing runs per frame.
//   s.hum()              the deep PLANET HUM bed -> { stop(), level(k 0..1) } (louder as cores fill)
//   s.charge(frac)       one zap into a core: a rising crystal blip (the pitch climbs with the charge)
//   s.crack(pan)         the core cracks into a platypus crystal: crystal shards + a chime chord
//   s.groan()            the planet's whale-like groan as it morphs into a platypus
//   s.meteorFall(pan)    a meteor's whistle on the way down;  s.meteorThud(pan)  its soft pillow landing
//   s.pop(pan)           a meteor popped in the air by a BURST
//   s.roll(pan)          a moon boulder starts rolling (a low grumble);  s.boing()  you float off the Moon
//   s.sparkleUp()        a little rising arpeggio (a biome turned, the Moon's low gravity)

export function createMg3Sound(ctx) {
  const rnd = (a, b) => a + Math.random() * (b - a);
  let voices = 0;
  const last = Object.create(null);
  function bus() { const a = ctx.audio; return a && typeof a.sfxBus === "function" ? a.sfxBus() : null; }
  function gate(name, s) {
    const B = bus(); if (!B) return null;
    const t = B.ctx.currentTime;
    if (last[name] !== undefined && t - last[name] < s) return null;
    if (voices >= 8) return null;
    last[name] = t;
    return B;
  }
  function chain(B, src, peak, atk, dur, rel, pan, verb, t, filt) {
    const c = B.ctx, g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + Math.max(0.002, atk));
    g.gain.setTargetAtTime(0.0001, t + atk + dur, Math.max(0.005, rel / 4));
    let tail = g, p = null, v = null;
    if (pan && c.createStereoPanner) { p = c.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p); tail = p; }
    tail.connect(B.input);
    if (verb > 0 && B.verb) { v = c.createGain(); v.gain.value = verb; tail.connect(v); v.connect(B.verb); }
    if (filt) { src.connect(filt); filt.connect(g); } else src.connect(g);
    voices++;
    src.onended = () => { voices--; try { src.disconnect(); g.disconnect(); if (p) p.disconnect(); if (v) v.disconnect(); if (filt) filt.disconnect(); } catch (_) { /* gone */ } };
    src.start(t); src.stop(t + atk + dur + rel + 0.08);
  }
  function tone(B, t, type, f0, f1, dur, peak, atk, rel, pan, verb, vib) {
    const o = B.ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + atk + dur);
    if (vib) {
      const l = B.ctx.createOscillator(), lg = B.ctx.createGain(); l.frequency.value = vib[0]; lg.gain.value = vib[1];
      l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + atk + dur + rel + 0.08);
      l.onended = () => { try { l.disconnect(); lg.disconnect(); } catch (_) { /* gone */ } };
    }
    chain(B, o, peak, atk, dur, rel, pan, verb, t);
  }
  function noise(B, t, kind, f0, f1, q, dur, peak, atk, rel, pan, verb) {
    const c = B.ctx, s = c.createBufferSource();
    s.buffer = B.pink || B.white; if (!s.buffer) return;
    s.loop = true;
    const f = c.createBiquadFilter(); f.type = kind; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + atk + dur);
    chain(B, s, peak, atk, dur, rel, pan, verb, t, f);
  }

  return {
    hum() {
      const B = bus();
      if (!B) return { stop() {}, level() {} };
      const c = B.ctx, t = c.currentTime;
      const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.11, t + 2.5);
      const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 260; lp.Q.value = 2;
      const o1 = c.createOscillator(), o2 = c.createOscillator(), o3 = c.createOscillator();
      o1.type = "sawtooth"; o1.frequency.value = 55; o2.type = "sawtooth"; o2.frequency.value = 55.6; o3.type = "sine"; o3.frequency.value = 82.4;
      const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 0.13; lg.gain.value = 110;
      lfo.connect(lg); lg.connect(lp.frequency);
      o1.connect(lp); o2.connect(lp); o3.connect(lp); lp.connect(g); g.connect(B.input);
      for (const o of [o1, o2, o3, lfo]) o.start(t);
      let stopped = false;
      return {
        level(k) { if (stopped) return; const n = c.currentTime; g.gain.setTargetAtTime(0.08 + 0.1 * Math.max(0, Math.min(1, k)), n, 0.6); lp.frequency.setTargetAtTime(220 + 380 * k, n, 0.6); },
        stop() {
          if (stopped) return; stopped = true;
          const n = c.currentTime;
          g.gain.cancelScheduledValues(n); g.gain.setValueAtTime(g.gain.value, n); g.gain.linearRampToValueAtTime(0.0001, n + 0.8);
          for (const o of [o1, o2, o3, lfo]) o.stop(n + 0.9);
          o1.onended = () => { try { for (const x of [o1, o2, o3, lfo, lg, lp, g]) x.disconnect(); } catch (_) { /* gone */ } };
        },
      };
    },
    charge(frac) {
      const B = gate("charge", 0.05); if (!B) return;
      const t = B.ctx.currentTime + 0.003, f = 420 * Math.pow(2, Math.max(0, Math.min(1, frac)) * 1.6);
      tone(B, t, "triangle", f, f * 1.08, 0.06, 0.16, 0.004, 0.12, 0, 0.25);
      tone(B, t, "sine", f * 2, f * 2.02, 0.04, 0.06, 0.004, 0.1, 0, 0.3);
    },
    crack(pan) {
      const B = gate("crack", 0.2); if (!B) return;
      const t = B.ctx.currentTime + 0.005;
      noise(B, t, "highpass", 3200, 5200, 0.8, 0.12, 0.5, 0.002, 0.25, pan, 0.2);
      for (let i = 0; i < 5; i++) tone(B, t + i * 0.035, "sine", rnd(1800, 3400), rnd(1700, 3300), 0.03, 0.12, 0.002, 0.35, pan + rnd(-0.3, 0.3), 0.4);
      const N = [523.25, 659.25, 783.99, 1046.5];
      for (let i = 0; i < N.length; i++) tone(B, t + 0.12 + i * 0.07, "triangle", N[i], N[i], 0.3, 0.1, 0.01, 0.8, 0, 0.45);
    },
    groan() {
      const B = gate("groan", 1.5); if (!B) return;
      const t = B.ctx.currentTime + 0.01;
      tone(B, t, "sawtooth", 95, 62, 1.6, 0.16, 0.5, 1.2, -0.2, 0.6, [4.5, 6]);
      tone(B, t + 0.4, "sine", 170, 110, 1.4, 0.2, 0.4, 1.4, 0.2, 0.7, [3.2, 9]);
      tone(B, t + 1.6, "sine", 120, 240, 1.1, 0.18, 0.3, 1.2, 0, 0.7, [5, 7]);
      noise(B, t, "lowpass", 260, 120, 1, 2.6, 0.12, 0.6, 1, 0, 0.4);
    },
    meteorFall(pan) {
      const B = gate("mfall", 0.4); if (!B) return;
      const t = B.ctx.currentTime + 0.005;
      tone(B, t, "sine", 1500, 380, 1.05, 0.07, 0.25, 0.1, pan, 0.2);
      noise(B, t, "bandpass", 2600, 600, 2, 1.1, 0.1, 0.3, 0.1, pan, 0.15);
    },
    meteorThud(pan) {
      const B = gate("mthud", 0.12); if (!B) return;
      const t = B.ctx.currentTime + 0.003;
      tone(B, t, "sine", 140, 48, 0.25, 0.5, 0.004, 0.3, pan, 0.25);
      noise(B, t, "lowpass", 900, 180, 0.7, 0.2, 0.35, 0.004, 0.35, pan, 0.2);
      tone(B, t + 0.05, "triangle", 300, 520, 0.12, 0.08, 0.01, 0.2, pan, 0.2);
    },
    pop(pan) {
      const B = gate("pop", 0.06); if (!B) return;
      const t = B.ctx.currentTime + 0.003;
      tone(B, t, "sine", 500, 1400, 0.06, 0.25, 0.003, 0.12, pan, 0.2);
      noise(B, t, "highpass", 2500, 3000, 0.7, 0.05, 0.25, 0.002, 0.1, pan, 0.2);
    },
    roll(pan) {
      const B = gate("roll", 0.5); if (!B) return;
      const t = B.ctx.currentTime + 0.005;
      noise(B, t, "lowpass", 220, 160, 1.5, 2.2, 0.3, 0.3, 0.8, pan, 0.25);
      tone(B, t, "sine", 48, 40, 2.2, 0.18, 0.3, 0.8, pan, 0.1, [7, 4]);
    },
    boing() {
      const B = gate("boing", 0.6); if (!B) return;
      const t = B.ctx.currentTime + 0.005;
      tone(B, t, "sine", 300, 90, 0.7, 0.2, 0.01, 0.3, 0, 0.3, [9, 18]);
    },
    sparkleUp() {
      const B = gate("sparkle", 0.4); if (!B) return;
      const t = B.ctx.currentTime + 0.005;
      const N = [659.25, 783.99, 987.77, 1318.5, 1567.98];
      for (let i = 0; i < N.length; i++) tone(B, t + i * 0.06, "sine", N[i], N[i], 0.08, 0.1, 0.005, 0.4, -0.3 + i * 0.15, 0.5);
    },
  };
}
