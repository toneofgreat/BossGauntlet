// kit-defense-sound.js - the DEFENSE KIT's own sounds (MINIGAMES.md A6.2, LEVELS4.md A7 conventions). Owned by KIT-D.
// createDefenseSound(ctx) (shared key "kitDefSound"): one function per sound, synthesised on audio.sfxBus() (a no-op
// while it is null, e.g. before the first gesture), at most 14 voices, every node stopped and disconnected after use,
// each sound rate-limited. Toy-like and bloodless: foam "pew"s, bubble "blip"s, pillow "fwump"s, plush "boing"s.
// Nothing here runs per frame.

export function createDefenseSound(ctx) {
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
    return g;
  }
  function tone(B, t, type, f0, f1, dur, peak, atk, rel, pan, verb) {
    const o = B.ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + atk + dur);
    out(B, o, peak, atk, dur, rel, pan, verb, t);
  }
  function noise(B, t, kind, f0, f1, q, dur, peak, atk, rel, pan, verb) {
    const c = B.ctx, s = c.createBufferSource();
    if (!B.white) return;
    s.buffer = B.white; s.loop = true;
    s.playbackRate.value = rnd(0.9, 1.1);
    const f = c.createBiquadFilter(); f.type = kind; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + atk + dur);
    s.connect(f);
    out(B, { connect: (n) => f.connect(n), disconnect: () => f.disconnect(), start: (x) => s.start(x), stop: (x) => s.stop(x), set onended(fn) { s.onended = () => { try { s.disconnect(); } catch (_) { /* gone */ } fn(); }; } },
      peak, atk, dur, rel, pan, verb, t);
  }

  const S = {
    // the soldier's blaster, by weapon sfx id
    shot(kind, pan) {
      const B = gate("shot", kind === "minigun" ? 0.035 : 0.05); if (!B) return;
      const t = B.ctx.currentTime + 0.005, p = pan || 0;
      if (kind === "pea") { tone(B, t, "square", 980, 420, 0.06, 0.05, 0.002, 0.05, p, 0.05); noise(B, t, "bandpass", 2400, 1200, 2, 0.03, 0.06, 0.001, 0.03, p, 0); }
      else if (kind === "foam") { tone(B, t, "triangle", 1400, 520, 0.05, 0.06, 0.002, 0.04, p, 0.05); noise(B, t, "highpass", 3000, 2000, 0.8, 0.03, 0.05, 0.001, 0.03, p, 0); }
      else if (kind === "bubble") { for (let k = 0; k < 4; k++) tone(B, t + k * 0.018, "sine", rnd(600, 900), rnd(1300, 1800), 0.05, 0.05, 0.003, 0.05, p + rnd(-0.2, 0.2), 0.15); noise(B, t, "lowpass", 900, 300, 0.7, 0.08, 0.12, 0.002, 0.08, p, 0.05); }
      else if (kind === "pillow") { noise(B, t, "lowpass", 1400, 200, 0.8, 0.12, 0.22, 0.004, 0.12, p, 0.1); tone(B, t, "sine", 180, 70, 0.12, 0.2, 0.004, 0.1, p, 0); }
      else if (kind === "laser") { tone(B, t, "sawtooth", 2200, 600, 0.09, 0.04, 0.002, 0.05, p, 0.15); tone(B, t, "sine", 3300, 900, 0.09, 0.03, 0.002, 0.05, p, 0.15); }
      else if (kind === "freeze") { noise(B, t, "bandpass", 5000, 7000, 3, 0.07, 0.05, 0.004, 0.06, p, 0.2); tone(B, t, "sine", 2600, 2900, 0.06, 0.025, 0.004, 0.08, p, 0.3); }
      else if (kind === "rocket") { noise(B, t, "bandpass", 500, 1800, 1.2, 0.3, 0.2, 0.01, 0.2, p, 0.1); tone(B, t, "sawtooth", 120, 260, 0.25, 0.06, 0.01, 0.15, p, 0); }
      else if (kind === "minigun") { tone(B, t, "square", rnd(1200, 1500), 600, 0.03, 0.035, 0.001, 0.03, p, 0.05); }
      else { tone(B, t, "sine", 1800, 1200, 0.08, 0.04, 0.003, 0.06, p, 0.3); noise(B, t, "highpass", 6000, 6000, 0.7, 0.08, 0.03, 0.003, 0.05, p, 0.2); }
    },
    // a soft hit on fur
    hit(pan) { const B = gate("hit", 0.045); if (!B) return; const t = B.ctx.currentTime + 0.003; noise(B, t, "lowpass", 1600, 500, 0.9, 0.03, 0.09, 0.001, 0.04, pan || 0, 0); tone(B, t, "sine", 320, 220, 0.03, 0.05, 0.001, 0.03, pan || 0, 0); },
    // the plush poof: a boing + a sparkle chime + a tiny squeak
    poof(pan, big) {
      const B = gate("poof", 0.06); if (!B) return;
      const t = B.ctx.currentTime + 0.005, p = pan || 0, k = big ? 0.55 : 1;
      tone(B, t, "sine", 240 * k, 620 * k, 0.16, 0.12, 0.004, 0.12, p, 0.1);
      tone(B, t + 0.02, "triangle", 520 * k, 1300 * k, 0.12, 0.05, 0.004, 0.1, p, 0.1);
      noise(B, t, "bandpass", 2200, 900, 1.2, 0.14, 0.09, 0.003, 0.14, p, 0.2);
      tone(B, t + 0.1, "sine", 1760, 1760, 0.02, 0.035, 0.002, 0.3, p, 0.5);
      tone(B, t + 0.15, "sine", 2637, 2637, 0.02, 0.03, 0.002, 0.35, p, 0.5);
    },
    // coins counted in
    coin(n) { const B = gate("coin", 0.07); if (!B) return; const t = B.ctx.currentTime + 0.005; const c = Math.min(3, 1 + ((n || 1) > 8 ? 2 : (n || 1) > 3 ? 1 : 0)); for (let k = 0; k < c; k++) { tone(B, t + k * 0.055, "square", 1568 + k * 220, 1568 + k * 220, 0.03, 0.025, 0.002, 0.12, 0.2, 0.2); tone(B, t + k * 0.055 + 0.03, "square", 2093 + k * 260, 2093 + k * 260, 0.04, 0.022, 0.002, 0.16, 0.2, 0.2); } },
    // the wave horn: a friendly bugle "da-da-DAAA"
    horn() {
      const B = gate("horn", 1); if (!B) return;
      const t = B.ctx.currentTime + 0.02;
      [[392, 0, 0.12], [523, 0.15, 0.12], [659, 0.3, 0.42]].forEach((n) => { tone(B, t + n[1], "sawtooth", n[0], n[0], n[2], 0.06, 0.02, 0.12, 0, 0.3); tone(B, t + n[1], "square", n[0] * 2, n[0] * 2, n[2], 0.015, 0.02, 0.1, 0, 0.3); });
    },
    // wave cleared: a rising chime run
    cleared() { const B = gate("cleared", 1); if (!B) return; const t = B.ctx.currentTime + 0.02; [523, 659, 784, 1047, 1319].forEach((f, k) => tone(B, t + k * 0.08, "triangle", f, f, 0.08, 0.07, 0.004, 0.4, (k - 2) * 0.15, 0.4)); },
    // a spitter winding up (hhhk) and the fluff ball leaving (ptoo)
    spitTell(pan) { const B = gate("spitTell", 0.3); if (!B) return; const t = B.ctx.currentTime + 0.005; noise(B, t, "bandpass", 700, 2200, 2.5, 0.6, 0.07, 0.4, 0.05, pan || 0, 0.1); },
    spit(pan) { const B = gate("spit", 0.15); if (!B) return; const t = B.ctx.currentTime + 0.003; tone(B, t, "sine", 420, 160, 0.08, 0.12, 0.002, 0.06, pan || 0, 0.05); noise(B, t, "lowpass", 2000, 400, 0.8, 0.06, 0.1, 0.001, 0.05, pan || 0, 0); },
    splat(pan) { const B = gate("splat", 0.15); if (!B) return; const t = B.ctx.currentTime + 0.003; noise(B, t, "lowpass", 1200, 300, 0.7, 0.1, 0.16, 0.002, 0.1, pan || 0, 0.1); },
    // a fluff grenade going off: a soft whump and a shower of fluff
    whump(pan, big) { const B = gate("whump", 0.08); if (!B) return; const t = B.ctx.currentTime + 0.003, k = big ? 1.4 : 1; noise(B, t, "lowpass", 900, 120, 0.8, 0.3 * k, 0.32, 0.004, 0.3, pan || 0, 0.25); tone(B, t, "sine", 110, 45, 0.25 * k, 0.3, 0.004, 0.25, 0, 0.1); noise(B, t + 0.05, "highpass", 4000, 6000, 0.7, 0.25, 0.04, 0.05, 0.3, pan || 0, 0.4); },
    // a sentry turret's little "tik"
    turret(pan) { const B = gate("turret", 0.08); if (!B) return; const t = B.ctx.currentTime + 0.003; tone(B, t, "square", 1900, 900, 0.025, 0.025, 0.001, 0.02, pan || 0, 0.05); },
    // the base being nibbled (rate limited hard)
    nibble(pan) { const B = gate("nibble", 0.32); if (!B) return; const t = B.ctx.currentTime + 0.003; for (let k = 0; k < 3; k++) noise(B, t + k * 0.06, "bandpass", rnd(1800, 2600), 1500, 3, 0.02, 0.05, 0.001, 0.03, pan || 0, 0); },
    // the base alarm: two-tone "boop-beep" when it is hurt badly
    baseAlarm() { const B = gate("baseAlarm", 2.2); if (!B) return; const t = B.ctx.currentTime + 0.01; tone(B, t, "square", 660, 660, 0.14, 0.035, 0.005, 0.05, 0, 0.1); tone(B, t + 0.18, "square", 880, 880, 0.14, 0.035, 0.005, 0.05, 0, 0.1); },
    // a digger popping up
    popUp(pan) { const B = gate("popUp", 0.12); if (!B) return; const t = B.ctx.currentTime + 0.003; noise(B, t, "lowpass", 600, 1800, 0.8, 0.12, 0.14, 0.01, 0.1, pan || 0, 0.05); tone(B, t + 0.06, "sine", 300, 900, 0.08, 0.06, 0.004, 0.06, pan || 0, 0.1); },
    // a medic's heal twinkle
    heal(pan) { const B = gate("heal", 0.7); if (!B) return; const t = B.ctx.currentTime + 0.003; tone(B, t, "sine", 1319, 1319, 0.05, 0.02, 0.004, 0.3, pan || 0, 0.5); tone(B, t + 0.07, "sine", 1760, 1760, 0.05, 0.018, 0.004, 0.3, pan || 0, 0.5); },
    // the soldier knocked over (comic "oof" + slide whistle down)
    down() { const B = gate("down", 1); if (!B) return; const t = B.ctx.currentTime + 0.01; tone(B, t, "sine", 900, 250, 0.5, 0.06, 0.01, 0.1, 0, 0.2); noise(B, t, "lowpass", 800, 200, 0.7, 0.15, 0.12, 0.005, 0.1, 0, 0); },
    // a buy that worked / a new weapon in your hands
    equip() { const B = gate("equip", 0.2); if (!B) return; const t = B.ctx.currentTime + 0.003; noise(B, t, "bandpass", 2500, 2500, 2, 0.03, 0.08, 0.001, 0.04, 0.1, 0); tone(B, t + 0.05, "square", 700, 1400, 0.05, 0.03, 0.002, 0.05, 0.1, 0.05); },
    // immune (prism) / blocked by a shield bubble
    block(pan) { const B = gate("block", 0.12); if (!B) return; const t = B.ctx.currentTime + 0.003; tone(B, t, "sine", 1200, 1500, 0.05, 0.03, 0.002, 0.15, pan || 0, 0.4); },
    // a glitch teleport (tiny digital chirp)
    glitch(pan) { const B = gate("glitch", 0.1); if (!B) return; const t = B.ctx.currentTime + 0.003; for (let k = 0; k < 4; k++) tone(B, t + k * 0.025, "square", rnd(400, 2400), rnd(400, 2400), 0.02, 0.02, 0.001, 0.01, pan || 0, 0); },
  };
  return S;
}
