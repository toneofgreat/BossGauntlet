// sound14.js - LEVEL 14 "ANOTHER DAY": the new sounds and the "sunday" music state (LEVELS4.md A7, Part C).
// createSound14(ctx) (shared key "sound14"):
//   - on build: ctx.music.define("sunday", ...) - D major, 92 bpm: ukulele pluck -> + bass -> + claps -> + Pip's
//     theme on a whistle (B section) -> + strings (intensity 0..1 walks up the five layers). Data only.
//   - one function per new sound, synthesised lazily on audio.sfxBus() (a no-op while it is null), at most 12 voices,
//     every node stopped and disconnected after use. Beds return { stop() } (the level 12/13 bed() convention).
// Nothing here runs per frame.

const R4 = "----------------";
const PIP_WHISTLE = "5 3' 2' 1' | 6 5 3 . | 4 6 5 3 | 2 . . .";

// "sunday": a lazy, sunny D major day. Layers: 0 ukulele pluck + log marimba, 1 bass, 2 soft claps + shaker,
// 3 the whistle (Pip's theme in the B section), 4 warm strings.
export const SUNDAY = {
  bpm: 92, layers: 5, swing: 0.16, calm: true,
  forms: [{
    root: 62, scale: "major",
    prog: "1 | 4 | 1/3 | 5s,5 | 6 | 4 | 2 | 5 | 4 | 1/3 | 6 | 5s,5 | 1 | 4 | 4,5 | 1",
    tracks: [
      { type: "arp", inst: "pluck", L: 0, g: 0.1, o: 0, ctr: 5, dec: 0.16, pan: -0.25, dly: 0.25, verb: 0.25, vel: 0.75,
        pat: ["0 - 2 1 - 2 0' 2", "0 - 1 2 - 1 2 0'", "0 - 2 1 - 2 0' 2", "0' 2 1 0 - 2 1 ."] },
      { type: "arp", inst: "logdrum", L: 0, g: 0.08, o: 1, ctr: 4, pan: 0.3, room: 0.25, verb: 0.2, vel: 0.7,
        pat: ["- - 0 - - - 2 -", "- - 1 - - - 0' -", "- - 0 - - 2 - 1", "- 0 - 1 - 2 - 0'"] },
      { type: "bass", inst: "bass", L: 1, g: 0.26, o: -2, sc: 1, soft: 1, len: 0.75,
        pat: ["r . . r - 5 . .", "r . . r - 5 8 a", "r . . r - 5 . .", "r . 5 . 8 . 5 a"] },
      { type: "drum", inst: "kick", L: 1, g: 0.26, soft: 1, duck: 0.15, pat: ["x-------x-------", "x-------x-----x-", "x-------x-------", "x-------x---x-x-"] },
      { type: "drum", inst: "clap", L: 2, g: 0.09, room: 0.35, pan: 0.12, pat: ["----x-------x---", "----x-------x---", "----x-------x---", "----x-------x-x-"] },
      { type: "drum", inst: "shaker", L: 2, g: 0.05, pan: -0.3, pat: ["o-x-o-xoo-x-o-x-", "o-x-o-xoo-x-o-xo"] },
      { type: "mel", inst: "flute", L: 3, g: 0.12, o: 1, pan: 0.1, verb: 0.4, dly: 0.22, len: 0.9,
        lines: "1 . 3 5 | 6 . 5 . | 3 . 2 1 | 2 . . . | 1 . 3 5 | 6 . 5 3 | 2 . 3 2 | 1 . . . | " +
          PIP_WHISTLE + " | " + PIP_WHISTLE.replace("2 . . .", "1 . . .") },
      { type: "pad", inst: "strings", L: 4, g: 0.06, o: 0, ctr: 5, voices: 3, fat: 1, atk: 0.9, rel: 0.5, lp: 2600, cho: 0.6, verb: 0.55, vel: 0.7 },
      { type: "drum", inst: "tom", L: 4, g: 0.1, pan: 0.1, room: 0.2, pat: [R4, R4, R4, "------------a-b-"] },
    ],
  }],
};

export function createSound14(ctx) {
  const music = ctx.music;
  if (music && typeof music.define === "function") music.define("sunday", SUNDAY);

  const rnd = (a, b) => a + Math.random() * (b - a);
  let voices = 0;
  const last = Object.create(null);
  function bus() { const a = ctx.audio; return a && typeof a.sfxBus === "function" ? a.sfxBus() : null; }
  function gate(name, s) { const B = bus(); if (!B) return null; const t = B.ctx.currentTime; if (last[name] !== undefined && t - last[name] < s) return null; last[name] = t; return voices < 12 ? B : null; }
  // a source -> gain -> (pan) -> bus (+ verb); everything torn down when the source ends
  function out(B, src, peak, atk, dur, rel, pan, verb, t) {
    const c = B.ctx, g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + Math.max(0.002, atk));
    g.gain.setTargetAtTime(0.0001, t + atk + dur, Math.max(0.005, rel / 4));
    let tail = g;
    let p = null;
    if (pan && c.createStereoPanner) { p = c.createStereoPanner(); p.pan.value = pan; g.connect(p); tail = p; }
    tail.connect(B.input);
    let v = null;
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
  // filtered noise: kind "bandpass" | "lowpass" | "highpass"
  function noise(B, t, kind, f0, f1, q, dur, peak, atk, rel, pan, verb, pink) {
    const c = B.ctx, s = c.createBufferSource();
    s.buffer = pink ? B.pink : B.white; s.loop = true;
    s.playbackRate.value = rnd(0.9, 1.1);
    const f = c.createBiquadFilter(); f.type = kind; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + atk + dur);
    s.connect(f);
    // the filter is the "source" for the envelope; stop / disconnect via the buffer source
    const g = out(B, { connect: (n) => f.connect(n), disconnect: () => f.disconnect(), start: (x) => s.start(x), stop: (x) => s.stop(x), set onended(fn) { s.onended = () => { try { s.disconnect(); } catch (_) { /* gone */ } fn(); }; } }, peak, atk, dur, rel, pan, verb, t);
    return g;
  }
  // a struck, marimba-ish bar: fundamental + a quiet 4th partial, fast decay
  function bar(B, t, f, peak, pan, verb) {
    tone(B, t, "sine", f, f, 0.02, peak, 0.002, 0.5, pan, verb);
    tone(B, t, "sine", f * 3.93, f * 3.93, 0.01, peak * 0.18, 0.002, 0.12, pan, verb);
  }
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

  const S = {
    // the leaf boat set on the water: a leafy rustle, then a small plop
    leafPlop() {
      const B = gate("leafPlop", 0.2); if (!B) return;
      const t = B.ctx.currentTime + 0.01;
      noise(B, t, "bandpass", 3200, 1800, 1.2, 0.12, 0.12, 0.01, 0.12, -0.1, 0.1);
      tone(B, t + 0.18, "sine", 620, 240, 0.06, 0.22, 0.003, 0.08, 0, 0.15);
      noise(B, t + 0.18, "lowpass", 2600, 900, 0.7, 0.05, 0.1, 0.003, 0.12, 0, 0.1);
    },
    // a tail slap that pushes a boat along: a watery whoosh under the engine's splash
    boatPush(pan) {
      const B = gate("boatPush", 0.12); if (!B) return;
      const t = B.ctx.currentTime + 0.01;
      noise(B, t, "bandpass", 900, 2400, 0.9, 0.18, 0.16, 0.02, 0.25, pan || 0, 0.15, true);
    },
    // a shell found: a rising marimba run in D major (i = which shell, each one a step higher)
    shellChime(i) {
      const B = gate("shellChime", 0.3); if (!B) return;
      const t = B.ctx.currentTime + 0.02, base = [74, 76, 78, 81][(i | 0) & 3];
      [0, 4, 7, 12].forEach((s, k) => bar(B, t + k * 0.075, mtof(base + s), 0.13 - k * 0.015, 0.2 - k * 0.1, 0.35));
      if (music && music.duck) music.duck(0.4, 0.5);
    },
    // Pip draws a picture in the sand with her bill
    sandScribble() {
      const B = gate("sandScribble", 0.5); if (!B) return;
      const t = B.ctx.currentTime + 0.01;
      for (let k = 0; k < 4; k++) noise(B, t + k * 0.16 + rnd(0, 0.04), "bandpass", rnd(2400, 3600), rnd(1600, 2200), 2, 0.09, 0.09, 0.02, 0.06, rnd(-0.2, 0.2), 0.05);
    },
    // berries patter down out of the bush
    berryDrop() {
      const B = gate("berryDrop", 0.4); if (!B) return;
      const t = B.ctx.currentTime + 0.02;
      noise(B, t, "bandpass", 2800, 1600, 1, 0.25, 0.1, 0.01, 0.2, 0, 0.1);
      for (let k = 0; k < 6; k++) tone(B, t + 0.12 + k * rnd(0.05, 0.09), "sine", rnd(380, 520), rnd(160, 220), 0.02, 0.1, 0.002, 0.05, rnd(-0.3, 0.3), 0.05);
    },
    // a ripe fig thuds on the ground
    figDrop() {
      const B = gate("figDrop", 0.3); if (!B) return;
      const t = B.ctx.currentTime + 0.01;
      noise(B, t, "bandpass", 2000, 1400, 1.2, 0.1, 0.08, 0.01, 0.15, 0, 0.1);
      tone(B, t + 0.22, "sine", 180, 80, 0.04, 0.35, 0.002, 0.12, 0, 0.05);
    },
    // a crayfish caught under water: a muffled snap and two bubbles
    crayfishSnap() {
      const B = gate("crayfishSnap", 0.3); if (!B) return;
      const t = B.ctx.currentTime + 0.01;
      noise(B, t, "lowpass", 1400, 700, 1, 0.02, 0.2, 0.001, 0.05, 0, 0.1);
      tone(B, t + 0.06, "sine", 500, 900, 0.05, 0.12, 0.005, 0.05, 0.1, 0.2);
      tone(B, t + 0.16, "sine", 640, 1150, 0.05, 0.1, 0.005, 0.05, -0.1, 0.2);
    },
    // the referee's little bone whistle (two pips; long = the end of the game)
    refWhistle(long) {
      const B = gate("refWhistle", 0.3); if (!B) return;
      const t = B.ctx.currentTime + 0.01;
      const n = long ? 3 : 2;
      for (let k = 0; k < n; k++) {
        const d = k === n - 1 && long ? 0.5 : 0.11;
        const o = tone(B, t + k * 0.16, "triangle", 2350, 2250, d, 0.09, 0.01, 0.06, 0, 0.15);
        const lf = B.ctx.createOscillator(), lg = B.ctx.createGain();
        lf.frequency.value = 38; lg.gain.value = 60; lf.connect(lg); lg.connect(o.frequency);
        lf.start(t + k * 0.16); lf.stop(t + k * 0.16 + d + 0.2);
        lf.onended = () => { try { lf.disconnect(); lg.disconnect(); } catch (_) { /* gone */ } };
      }
    },
    // a kick of the woven ball
    kick(power) {
      const B = gate("kick14", 0.08); if (!B) return;
      const t = B.ctx.currentTime + 0.005, p = Math.min(1, Math.max(0.2, power || 0.6));
      tone(B, t, "sine", 210, 90, 0.03, 0.35 * p, 0.001, 0.08, 0, 0.05);
      noise(B, t, "bandpass", 1500, 900, 1.5, 0.02, 0.12 * p, 0.001, 0.05, 0, 0.05);
    },
    // GOAL: a bright marimba fanfare (the tribe's cheer comes from ctx.audio.tribeCheer)
    goal() {
      const B = gate("goal14", 1); if (!B) return;
      const t = B.ctx.currentTime + 0.02;
      [62, 66, 69, 74, 78, 81].forEach((m, k) => bar(B, t + k * 0.08, mtof(m + 12), 0.12, k % 2 ? 0.25 : -0.25, 0.35));
      if (music && music.duck) music.duck(0.5, 0.9);
    },
    // a game of the day is done: a short warm stinger
    dayDone() {
      const B = gate("dayDone", 1); if (!B) return;
      const t = B.ctx.currentTime + 0.03;
      [[62, 0], [66, 0.12], [69, 0.24], [74, 0.36], [78, 0.62]].forEach((n) => bar(B, t + n[1], mtof(n[0] + 12), 0.12, 0, 0.45));
      tone(B, t + 0.62, "triangle", mtof(62), mtof(62), 0.8, 0.05, 0.05, 0.6, 0, 0.4);
      if (music && music.duck) music.duck(0.5, 1.4);
    },
    // a dance note judged (good = a bright tick, else a soft wooden tok)
    noteHit(good) {
      const B = gate("noteHit", 0.05); if (!B) return;
      const t = B.ctx.currentTime + 0.005;
      if (good) bar(B, t, mtof(good === 2 ? 93 : 88), 0.1, 0, 0.2);
      else tone(B, t, "sine", 330, 300, 0.01, 0.07, 0.002, 0.06, 0, 0.05);
    },
    // a star appears in the evening sky
    starTwinkle() {
      const B = gate("starTwinkle", 0.25); if (!B) return;
      const t = B.ctx.currentTime + 0.01, f = rnd(2200, 3400);
      tone(B, t, "sine", f, f, 0.01, 0.035, 0.002, 0.6, rnd(-0.6, 0.6), 0.7);
      tone(B, t + 0.05, "sine", f * 1.5, f * 1.5, 0.01, 0.02, 0.002, 0.5, rnd(-0.6, 0.6), 0.7);
    },
    // the empty grove at night: a low wind bed (returns { stop() })
    nightWind(level) {
      const B = bus(); if (!B) return { stop() {} };
      const c = B.ctx, t = c.currentTime + 0.02;
      const s = c.createBufferSource(); s.buffer = B.pink; s.loop = true;
      const f = c.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = 420; f.Q.value = 0.6;
      const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.12 * (level === undefined ? 1 : level), t + 2);
      const lf = c.createOscillator(), lg = c.createGain(); lf.frequency.value = 0.09; lg.gain.value = 180; lf.connect(lg); lg.connect(f.frequency);
      s.connect(f); f.connect(g); g.connect(B.input);
      const v = c.createGain(); v.gain.value = 0.3; g.connect(v); v.connect(B.verb);
      s.start(t); lf.start(t);
      let stopped = false;
      return {
        stop(sec) {
          if (stopped) return; stopped = true;
          const n = c.currentTime, d = sec === undefined ? 1.2 : sec;
          g.gain.cancelScheduledValues(n); g.gain.setValueAtTime(g.gain.value, n); g.gain.linearRampToValueAtTime(0.0001, n + d + 0.01);
          s.stop(n + d + 0.1); lf.stop(n + d + 0.1);
          s.onended = () => { try { s.disconnect(); f.disconnect(); g.disconnect(); v.disconnect(); lf.disconnect(); lg.disconnect(); } catch (_) { /* gone */ } };
        },
      };
    },
    // the violet light crawls over the wall: a slow detuned swell
    violetSwell() {
      const B = gate("violetSwell", 2); if (!B) return;
      const t = B.ctx.currentTime + 0.02;
      tone(B, t, "sawtooth", 110, 112, 3.5, 0.025, 2.2, 1.5, -0.3, 0.8);
      tone(B, t, "sawtooth", 165.6, 163, 3.5, 0.02, 2.2, 1.5, 0.3, 0.8);
      tone(B, t + 0.4, "sine", 880, 830, 3, 0.02, 2, 1.5, 0, 0.9);
    },
    get voices() { return voices; },
  };
  return S;
}
