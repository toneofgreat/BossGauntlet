// a2sound20.js - AREA 2 · LEVEL 3 "THE RED PORTAL": the level's own sounds (LEVELS4.md A7 conventions).
// createSound20(ctx) (shared key "a2sound20"): one function per sound, synthesised lazily on audio.sfxBus() (a no-op while
// it is null), at most 12 voices, every node stopped and disconnected after use. Beds return { stop(), level(v) }.
// The score reuses existing music states ("wind" on the climb, "dream" in the vision, "tribe" at home). Nothing per frame.

export function createSound20(ctx) {
  const music = ctx.music;
  const rnd = (a, b) => a + Math.random() * (b - a);
  let voices = 0;
  const last = Object.create(null);
  function bus() { const a = ctx.audio; return a && typeof a.sfxBus === "function" ? a.sfxBus() : null; }
  function gate(name, s) { const B = bus(); if (!B) return null; const t = B.ctx.currentTime; if (last[name] !== undefined && t - last[name] < s) return null; last[name] = t; return voices < 12 ? B : null; }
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
    return g;
  }
  function tone(B, t, type, f0, f1, dur, peak, atk, rel, pan, verb) {
    const o = B.ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + atk + dur);
    out(B, o, peak, atk, dur, rel, pan, verb, t);
    return o;
  }
  function noise(B, t, kind, f0, f1, q, dur, peak, atk, rel, pan, verb, pink) {
    const c = B.ctx, s = c.createBufferSource();
    s.buffer = pink ? B.pink : B.white; s.loop = true;
    s.playbackRate.value = rnd(0.9, 1.1);
    const f = c.createBiquadFilter(); f.type = kind; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + atk + dur);
    s.connect(f);
    return out(B, { connect: (n) => f.connect(n), disconnect: () => f.disconnect(), start: (x) => s.start(x), stop: (x) => s.stop(x), set onended(fn) { s.onended = () => { try { s.disconnect(); } catch (_) { /* gone */ } fn(); }; } },
      peak, atk, dur, rel, pan, verb, t);
  }
  // a looping bed: filtered noise (+ an optional low drone), slow tremolo; { stop(), level(v) }
  function loopBed(name, kind, f, q, level, pink, lfoHz, lfoAmt, drone) {
    const B = bus(); if (!B) return { stop() {}, level() {} };
    const c = B.ctx, t = c.currentTime + 0.02;
    const s = c.createBufferSource(); s.buffer = pink ? B.pink : B.white; s.loop = true;
    const fl = c.createBiquadFilter(); fl.type = kind; fl.frequency.value = f; fl.Q.value = q;
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(level, t + 1.5);
    s.connect(fl); fl.connect(g); g.connect(B.input);
    let lfo = null, lg = null;
    if (lfoHz) { lfo = c.createOscillator(); lfo.frequency.value = lfoHz; lg = c.createGain(); lg.gain.value = lfoAmt || f * 0.3; lfo.connect(lg); lg.connect(fl.frequency); lfo.start(t); }
    const dr = [];
    if (drone) for (const [fq, gv, type] of drone) {
      const o = c.createOscillator(); o.type = type || "sine"; o.frequency.value = fq;
      const og = c.createGain(); og.gain.value = gv; o.connect(og); og.connect(g); o.start(t); dr.push(o, og);
    }
    s.start(t);
    let done = false;
    return {
      name,
      level(v) { if (done) return; const n = c.currentTime; g.gain.cancelScheduledValues(n); g.gain.setTargetAtTime(Math.max(0.0001, v), n, 0.4); },
      stop() {
        if (done) return; done = true;
        const n = c.currentTime;
        g.gain.cancelScheduledValues(n); g.gain.setValueAtTime(g.gain.value, n); g.gain.linearRampToValueAtTime(0.0001, n + 0.9);
        s.stop(n + 1.0); if (lfo) lfo.stop(n + 1.0);
        for (let i = 0; i < dr.length; i += 2) dr[i].stop(n + 1.0);
        s.onended = () => { try { s.disconnect(); fl.disconnect(); g.disconnect(); if (lfo) { lfo.disconnect(); lg.disconnect(); } for (const d of dr) d.disconnect(); } catch (_) { /* gone */ } };
      },
    };
  }
  const duckFor = (a, s) => { if (music && music.duck) { music.duck(a, 0.08); setTimeout(() => { if (music && music.duck) music.duck(0, 0.6); }, s * 1000); } };

  const S = {
    // a rock breaking loose high above: a falling whistle (pan = where it will land)
    rockWhistle(pan, near) {
      const B = gate("rockWhistle", 0.25); if (!B) return;
      const t = B.ctx.currentTime + 0.01, k = near === undefined ? 1 : near;
      tone(B, t, "sine", 1400, 420, 1.3, 0.05 * k, 0.15, 0.1, pan || 0, 0.3);
      noise(B, t, "bandpass", 2600, 900, 3, 1.3, 0.05 * k, 0.2, 0.1, pan || 0, 0.2);
    },
    // ... and landing: a crack, a thud, grit
    rockImpact(near, pan) {
      const B = gate("rockImpact", 0.08); if (!B) return;
      const t = B.ctx.currentTime + 0.005, k = Math.max(0.15, near === undefined ? 1 : near);
      noise(B, t, "lowpass", 2600, 300, 0.7, 0.12, 0.35 * k, 0.002, 0.35, pan || 0, 0.25);
      tone(B, t, "sine", 120, 45, 0.25, 0.4 * k, 0.003, 0.3, pan || 0, 0.15);
      for (let i = 0; i < 4; i++) noise(B, t + 0.05 + i * rnd(0.04, 0.09), "bandpass", rnd(1800, 4200), 1500, 2, 0.02, 0.08 * k, 0.002, 0.06, (pan || 0) + rnd(-0.3, 0.3), 0.2);
    },
    // a step on ice: a crisp crunch and a glassy tick
    iceStep(strength, pan) {
      const B = gate("iceStep", 0.05); if (!B) return;
      const t = B.ctx.currentTime + 0.003, s = Math.max(0.2, Math.min(1.2, strength || 0.6));
      noise(B, t, "highpass", 3800, 2600, 0.9, 0.03, 0.08 * s, 0.002, 0.07, (pan || 0) * 0.6, 0.15);
      tone(B, t, "triangle", rnd(2400, 3100), 2200, 0.01, 0.025 * s, 0.001, 0.12, (pan || 0) * 0.6, 0.3);
    },
    // the rope bridge groans under you
    bridgeCreak(k) {
      const B = gate("bridgeCreak", 1.4); if (!B) return;
      const t = B.ctx.currentTime + 0.01, a = k || 0.6;
      tone(B, t, "sawtooth", rnd(150, 210), rnd(110, 160), 0.35, 0.025 * a, 0.08, 0.2, rnd(-0.4, 0.4), 0.3);
      noise(B, t, "bandpass", 600, 400, 6, 0.3, 0.05 * a, 0.06, 0.2, 0, 0.2);
    },
    // a gust coming: a rising howl (the warning)
    gustWarn(pan) {
      const B = gate("gustWarn", 1); if (!B) return;
      const t = B.ctx.currentTime + 0.01;
      noise(B, t, "bandpass", 260, 900, 4, 1.2, 0.12, 1.0, 0.4, pan || 0, 0.3, true);
      tone(B, t, "sine", 330, 520, 1.2, 0.025, 1.0, 0.4, pan || 0, 0.4);
    },
    // falling: the air rushing up past you
    fallWhoosh() { const B = gate("fallWhoosh", 0.6); if (!B) return; const t = B.ctx.currentTime + 0.01; noise(B, t, "bandpass", 1400, 300, 1.2, 0.7, 0.2, 0.05, 0.3, 0, 0.2); tone(B, t, "sine", 500, 160, 0.6, 0.04, 0.02, 0.2, 0, 0.2); },
    // the red portal: a low heartbeat-throb under a breathing roar (a bed)
    portalBed(level) {
      return loopBed("portalBed", "bandpass", 140, 3, level === undefined ? 0.08 : level, true, 0.9, 50, [[55, 0.05, "sine"], [82.4, 0.025, "triangle"], [110.3, 0.012, "sawtooth"]]);
    },
    // the portal opening wide for you
    portalWake() {
      const B = gate("portalWake", 2); if (!B) return;
      const t = B.ctx.currentTime + 0.02;
      noise(B, t, "lowpass", 200, 3000, 0.8, 1.8, 0.25, 1.6, 1.2, 0, 0.6, true);
      tone(B, t, "sawtooth", 55, 110, 1.8, 0.06, 1.5, 1.2, -0.2, 0.5);
      tone(B, t, "sine", 220, 440, 1.8, 0.04, 1.6, 1.4, 0.2, 0.6);
      duckFor(0.5, 2.5);
    },
    // stepping in: sucked through (a deep inward rush, then a pressure pop)
    portalSwallow() {
      const B = gate("portalSwallow", 2); if (!B) return;
      const t = B.ctx.currentTime + 0.02;
      noise(B, t, "bandpass", 4000, 120, 1, 1.4, 0.35, 0.3, 0.6, 0, 0.7, true);
      tone(B, t, "sine", 900, 40, 1.4, 0.08, 0.2, 0.5, 0, 0.5);
      tone(B, t + 1.3, "sine", 60, 30, 0.2, 0.4, 0.005, 0.8, 0, 0.6);
      duckFor(0.9, 2);
    },
    // stepping out at home: the same, backwards
    portalSpit() {
      const B = gate("portalSpit", 2); if (!B) return;
      const t = B.ctx.currentTime + 0.02;
      noise(B, t, "bandpass", 150, 3000, 1, 0.9, 0.22, 0.8, 0.5, 0, 0.6, true);
      tone(B, t, "sine", 50, 600, 0.9, 0.06, 0.8, 0.4, 0, 0.5);
    },
    // the vision: a wide, eerie pad (a bed)
    visionBed(level) {
      return loopBed("visionBed", "lowpass", 700, 0.7, level === undefined ? 0.05 : level, true, 0.07, 300, [[146.8, 0.03, "sine"], [155.6, 0.022, "sine"], [220, 0.018, "triangle"], [293.7, 0.01, "sine"]]);
    },
    // a year flicking past (a soft glassy tick, pitch by season)
    yearTick(k) { const B = gate("yearTick", 0.18); if (!B) return; const t = B.ctx.currentTime + 0.01, f = 880 * Math.pow(2, Math.round((k || 0) * 7) / 12); tone(B, t, "sine", f, f, 0.01, 0.035, 0.002, 0.6, rnd(-0.5, 0.5), 0.6); },
    // time and space breaking: the sky cracking
    skyCrack() { const B = gate("skyCrack", 0.8); if (!B) return; const t = B.ctx.currentTime + 0.01; noise(B, t, "highpass", 1200, 600, 0.6, 0.5, 0.2, 0.005, 1.6, rnd(-0.5, 0.5), 0.8); tone(B, t, "sine", 48, 32, 0.8, 0.32, 0.01, 1.2, 0, 0.4); },
    reverseSwell(len) {
      const B = gate("reverseSwell", 2); if (!B) return;
      const t = B.ctx.currentTime + 0.01, d = len || 3.5;
      noise(B, t, "bandpass", 180, 6000, 0.9, d, 0.32, d * 0.95, 0.04, 0, 0.7, true);
      tone(B, t, "sawtooth", 73.4, 146.8, d, 0.06, d * 0.95, 0.04, -0.3, 0.6);
      tone(B, t, "sawtooth", 110, 220, d, 0.045, d * 0.95, 0.04, 0.3, 0.6);
      tone(B, t, "sine", 587, 1175, d, 0.035, d * 0.9, 0.04, 0, 0.8);
    },
    tapeStop(len) {
      const B = gate("tapeStop", 2); if (!B) return;
      const t = B.ctx.currentTime + 0.01, d = len || 1.2;
      tone(B, t, "sawtooth", 294, 30, d, 0.07, 0.005, 0.1, 0, 0.2);
      tone(B, t, "sawtooth", 147, 20, d, 0.07, 0.005, 0.1, 0, 0.2);
      noise(B, t, "lowpass", 4000, 60, 0.7, d, 0.1, 0.005, 0.1, 0, 0.2);
    },
    // frozen time: one long high whine, very quiet (a bed)
    frozenBed(level) { return loopBed("frozenBed", "bandpass", 3200, 12, level === undefined ? 0.02 : level, false, 0.2, 200, [[1760, 0.004, "sine"]]); },
    // the deletion: static crackling louder and louder, then gone
    staticBurst(dur) {
      const B = gate("staticBurst", 1); if (!B) return;
      const t = B.ctx.currentTime + 0.01, d = dur || 3;
      noise(B, t, "highpass", 1500, 4000, 0.5, d, 0.16, d * 0.8, 0.05, 0, 0.2);
      for (let i = 0; i < 9; i++) noise(B, t + i * (d / 9) + rnd(0, 0.1), "bandpass", rnd(800, 5000), rnd(500, 3000), 3, 0.05, 0.12 + 0.02 * i, 0.002, 0.05, rnd(-0.6, 0.6), 0.1);
      tone(B, t, "square", 60, 30, d, 0.03, d * 0.9, 0.05, 0, 0);
    },
    // pixels coming loose: bright little blips scattering upward
    pixelScatter() {
      const B = gate("pixelScatter", 1); if (!B) return;
      const t = B.ctx.currentTime + 0.05;
      for (let i = 0; i < 10; i++) { const f = rnd(900, 2600) * (1 + i * 0.06); tone(B, t + i * 0.13 + rnd(0, 0.05), "square", f, f * 1.3, 0.03, 0.018, 0.002, 0.08, rnd(-0.7, 0.7), 0.4); }
    },
    // everything coming back: a fast reversed rush into a warm major chord
    snapBack() {
      const B = gate("snapBack", 2); if (!B) return;
      const t = B.ctx.currentTime + 0.01;
      noise(B, t, "bandpass", 5000, 200, 1, 1.0, 0.3, 0.9, 0.08, 0, 0.6, true);
      tone(B, t, "sawtooth", 880, 110, 1.0, 0.04, 0.9, 0.05, 0, 0.4);
      [62, 66, 69, 74].forEach((m, k) => { const f = 440 * Math.pow(2, (m - 69) / 12); tone(B, t + 1.0 + k * 0.05, "triangle", f, f, 0.5, 0.05, 0.02, 2.2, 0.2 * (k - 1.5), 0.7); });
      duckFor(0.7, 2.5);
    },
    // the tiny red flicker in his eye
    eyeFlicker() {
      const B = gate("eyeFlicker", 0.8); if (!B) return;
      const t = B.ctx.currentTime + 0.01;
      tone(B, t, "sine", 3520, 3400, 0.04, 0.03, 0.002, 0.5, 0.1, 0.6);
      tone(B, t, "sine", 41, 38, 0.3, 0.25, 0.005, 0.6, 0, 0.2);
    },
    // a deep sting under the eye glowing red (the new platypus acts)
    redSting() {
      const B = gate("redSting", 1.5); if (!B) return;
      const t = B.ctx.currentTime + 0.01;
      tone(B, t, "sawtooth", 73.4, 73.4, 1.2, 0.05, 0.4, 1.2, -0.2, 0.5);
      tone(B, t, "sawtooth", 77.8, 77.8, 1.2, 0.04, 0.4, 1.2, 0.2, 0.5);
      noise(B, t, "lowpass", 200, 900, 1, 1.0, 0.08, 0.6, 0.8, 0, 0.4, true);
    },
  };
  return S;
}
