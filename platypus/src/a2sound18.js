// a2sound18.js - AREA 2 · LEVEL 1 "ALONE IN THE FOREST": the new sounds and the "wildwood" music (LEVELS4.md A7).
// createSound18(ctx) (shared key "sound18"):
//   - on build: ctx.music.define("wildwood", ...) - D dorian, 88 bpm: a lonely flute over a plucked kalimba ->
//     + soft bass -> + frame drum -> + the melody doubled -> + strings (intensity 0..1 walks up the layers). Data only.
//   - one function per new sound, synthesised lazily on audio.sfxBus() (a no-op while it is null), at most 12 voices,
//     every node stopped and disconnected after use. Beds return { stop() }.
// Nothing here runs per frame.

const R4 = "----------------";
export const WILDWOOD = {
  bpm: 88, layers: 5, swing: 0.1, calm: true,
  forms: [{
    root: 62, scale: "dorian",
    prog: "1 | 7 | 4 | 1 | 1 | 7 | 4 | 5 | 6 | 4 | 1 | 7 | 6 | 4 | 5 | 5",
    tracks: [
      { type: "arp", inst: "kalimba", L: 0, g: 0.09, o: 1, ctr: 4, dec: 0.2, pan: -0.2, dly: 0.35, verb: 0.4, vel: 0.7,
        pat: ["0 - 2 - 1 - 2 0'", "0 - 1 - 2 - 0' 2", "0 - 2 1 - 2 - 0'", "2 - 1 - 0 - - ."] },
      { type: "pad", inst: "pad", L: 0, g: 0.06, o: 0, ctr: 4, voices: 3, fat: 1, atk: 1.2, rel: 0.8, lp: 1500, cho: 0.6, verb: 0.6, vel: 0.6 },
      { type: "bass", inst: "bass", L: 1, g: 0.22, o: -2, sc: 1, soft: 1, len: 0.9, pat: ["r . . . - . 5 .", "r . . . 5 . . .", "r . . 5 - . r .", "r . . . 8 . 5 ."] },
      { type: "drum", inst: "tom", L: 2, g: 0.12, room: 0.4, pan: 0.15, pat: ["a-------a---b---", "a-------a-b-----", "a-------a---b---", "a---a---a-b-b---"] },
      { type: "drum", inst: "shaker", L: 2, g: 0.04, pan: -0.3, pat: ["--x---x---x---x-", "--x---x---x-x-x-"] },
      { type: "mel", inst: "flute", L: 3, g: 0.11, o: 1, pan: 0.1, verb: 0.55, dly: 0.3, len: 1,
        lines: "5 . . 4 | 3 . 1 . | 2 . 3 4 | 5 . . . | 5 . 6 5 | 4 . 3 . | 2 . 1 2 | 3 . . . | 1 . 3 5 | 6 . 5 4 | 3 . 2 1 | 2 . . . | 5 . 4 3 | 2 . 1 . | 7, . 1 2 | 1 . . ." },
      { type: "pad", inst: "strings", L: 4, g: 0.06, o: 0, ctr: 5, voices: 3, fat: 1, atk: 0.9, rel: 0.6, lp: 2400, cho: 0.6, verb: 0.6, vel: 0.7 },
      { type: "drum", inst: "kick", L: 4, g: 0.2, soft: 1, duck: 0.12, pat: ["x-------x-------", R4, "x-------x-------", "x-------x---x---"] },
    ],
  }],
};

export function createSound18(ctx) {
  const music = ctx.music;
  if (music && typeof music.define === "function") { try { music.define("wildwood", WILDWOOD); } catch (e) { console.warn("wildwood", e); } }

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
    let tail = g, p = null;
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
  function noise(B, t, kind, f0, f1, q, dur, peak, atk, rel, pan, verb, pink) {
    const c = B.ctx, s = c.createBufferSource();
    s.buffer = pink ? B.pink : B.white; s.loop = true;
    s.playbackRate.value = rnd(0.9, 1.1);
    const f = c.createBiquadFilter(); f.type = kind; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + atk + dur);
    s.connect(f);
    return out(B, { connect: (n) => f.connect(n), disconnect: () => f.disconnect(), start: (x) => s.start(x), stop: (x) => s.stop(x), set onended(fn) { s.onended = () => { try { s.disconnect(); } catch (_) { /* gone */ } fn(); }; } }, peak, atk, dur, rel, pan, verb, t);
  }
  function bar(B, t, f, peak, pan, verb) {
    tone(B, t, "sine", f, f, 0.02, peak, 0.002, 0.5, pan, verb);
    tone(B, t, "sine", f * 3.93, f * 3.93, 0.01, peak * 0.18, 0.002, 0.12, pan, verb);
  }
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const duck = (k, s) => { if (music && music.duck) music.duck(k, s); };

  const S = {
    // ---- critters
    beetleClick() { const B = gate("beetle", 0.12); if (!B) return; const t = B.ctx.currentTime + 0.005; for (let k = 0; k < 3; k++) noise(B, t + k * 0.05, "bandpass", rnd(2800, 4200), 2000, 6, 0.01, 0.14, 0.001, 0.03, rnd(-0.3, 0.3), 0.05); },
    crabSnap() { const B = gate("crab", 0.1); if (!B) return; const t = B.ctx.currentTime + 0.005; noise(B, t, "highpass", 3000, 2000, 1, 0.01, 0.22, 0.001, 0.04, 0, 0.1); tone(B, t, "square", 900, 300, 0.02, 0.05, 0.001, 0.04, 0, 0.05); },
    boarPaw() { const B = gate("boarPaw", 0.5); if (!B) return; const t = B.ctx.currentTime + 0.01; for (let k = 0; k < 3; k++) noise(B, t + k * 0.22, "lowpass", 500, 200, 1, 0.08, 0.2, 0.01, 0.1, 0, 0.1, true); tone(B, t + 0.1, "sawtooth", 140, 90, 0.5, 0.08, 0.05, 0.3, 0, 0.2); },
    boarCharge() { const B = gate("boarCharge", 0.6); if (!B) return; const t = B.ctx.currentTime + 0.01; tone(B, t, "sawtooth", 520, 900, 0.35, 0.08, 0.02, 0.2, 0, 0.2); tone(B, t, "sawtooth", 260, 420, 0.4, 0.06, 0.02, 0.2, 0, 0.2); noise(B, t, "lowpass", 300, 300, 0.7, 0.8, 0.15, 0.05, 0.3, 0, 0.1, true); },
    boarCrash() { const B = gate("boarCrash", 0.3); if (!B) return; const t = B.ctx.currentTime + 0.005; tone(B, t, "sine", 120, 40, 0.15, 0.45, 0.002, 0.3, 0, 0.2); noise(B, t, "lowpass", 1800, 300, 0.8, 0.12, 0.3, 0.002, 0.3, 0, 0.3); for (let k = 0; k < 4; k++) tone(B, t + 0.2 + k * 0.12, "sine", 1800 + k * 300, 2400 + k * 300, 0.04, 0.03, 0.005, 0.1, rnd(-0.5, 0.5), 0.5); },
    critterPoof(size) { const B = gate("poof", 0.06); if (!B) return; const t = B.ctx.currentTime + 0.005, s = size || 0.6; noise(B, t, "bandpass", 1400, 600, 1.2, 0.12, 0.2 * s + 0.05, 0.005, 0.2, 0, 0.2); tone(B, t + 0.08, "sine", 700, 1400, 0.08, 0.06, 0.005, 0.1, 0, 0.3); tone(B, t + 0.2, "triangle", 1200, 1800, 0.05, 0.04, 0.005, 0.1, 0.2, 0.4); },
    // ---- thorns
    thornCreak() { const B = gate("creak", 0.2); if (!B) return; const t = B.ctx.currentTime + 0.01; tone(B, t, "sawtooth", rnd(110, 150), rnd(70, 90), 0.5, 0.05, 0.08, 0.2, rnd(-0.3, 0.3), 0.2); noise(B, t, "bandpass", 2400, 1200, 3, 0.4, 0.06, 0.05, 0.2, 0, 0.2); },
    thornBurst() { const B = gate("burst", 0.1); if (!B) return; const t = B.ctx.currentTime + 0.005; noise(B, t, "lowpass", 1200, 300, 0.8, 0.15, 0.28, 0.003, 0.25, 0, 0.2, true); for (let k = 0; k < 5; k++) noise(B, t + k * 0.03, "bandpass", rnd(2000, 4000), 1500, 5, 0.02, 0.08, 0.001, 0.05, rnd(-0.4, 0.4), 0.1); },
    thornWhip() { const B = gate("whip", 0.1); if (!B) return; const t = B.ctx.currentTime + 0.005; noise(B, t, "bandpass", 800, 4000, 2, 0.12, 0.18, 0.01, 0.05, 0, 0.1); noise(B, t + 0.13, "highpass", 4000, 3000, 1, 0.01, 0.2, 0.001, 0.05, 0, 0.15); },
    thornScratch() { const B = gate("scratch", 0.15); if (!B) return; const t = B.ctx.currentTime + 0.005; noise(B, t, "bandpass", 3500, 2500, 4, 0.08, 0.12, 0.002, 0.08, 0, 0.1); tone(B, t, "triangle", 300, 260, 0.05, 0.05, 0.002, 0.06, 0, 0.05); },
    // ---- the swarm
    flyWhine() { const B = gate("whine", 0.25); if (!B) return; const t = B.ctx.currentTime + 0.005; const o = tone(B, t, "sawtooth", 620, 980, 0.6, 0.03, 0.05, 0.15, rnd(-0.5, 0.5), 0.2); void o; },
    batScreech() { const B = gate("bat", 0.3); if (!B) return; const t = B.ctx.currentTime + 0.005; for (let k = 0; k < 3; k++) tone(B, t + k * 0.07, "square", 3200 + k * 300, 2600, 0.03, 0.025, 0.002, 0.04, rnd(-0.6, 0.6), 0.3); },
    swarmCalm() { const B = gate("calm", 0.08); if (!B) return; const t = B.ctx.currentTime + 0.005, b = [74, 78, 81, 86][(Math.random() * 4) | 0]; bar(B, t, mtof(b + 12), 0.06, rnd(-0.4, 0.4), 0.6); bar(B, t + 0.07, mtof(b + 19), 0.04, rnd(-0.4, 0.4), 0.6); },
    swarmBed(level) {
      const B = bus(); if (!B) return { stop() {} };
      const c = B.ctx, t = c.currentTime + 0.02, g = c.createGain();
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.045 * (level === undefined ? 1 : level), t + 1.5);
      const f = c.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = 900; f.Q.value = 2;
      const oscs = [];
      for (let k = 0; k < 3; k++) { const o = c.createOscillator(); o.type = "sawtooth"; o.frequency.value = 180 + k * 37; const lf = c.createOscillator(), lg = c.createGain(); lf.frequency.value = 5 + k * 2.3; lg.gain.value = 25; lf.connect(lg); lg.connect(o.frequency); o.connect(f); o.start(t); lf.start(t); oscs.push(o, lf, lg); }
      f.connect(g); g.connect(B.input);
      let stopped = false;
      return { stop(sec) { if (stopped) return; stopped = true; const n = c.currentTime, d = sec === undefined ? 1 : sec; g.gain.cancelScheduledValues(n); g.gain.setValueAtTime(g.gain.value, n); g.gain.linearRampToValueAtTime(0.0001, n + d); for (const o of oscs) if (o.stop) o.stop(n + d + 0.1); oscs[0].onended = () => { try { for (const o of oscs) o.disconnect(); f.disconnect(); g.disconnect(); } catch (_) { /* gone */ } }; } };
    },
    moonRise() { const B = gate("moon", 3); if (!B) return; const t = B.ctx.currentTime + 0.02; [62, 69, 74, 76, 81].forEach((m, k) => tone(B, t + k * 0.35, "sine", mtof(m + 12), mtof(m + 12), 2.5, 0.035, 0.6, 1.5, (k - 2) * 0.25, 0.8)); duck(0.4, 3); },
    // ---- the beast
    beastGrowl() { const B = gate("growl", 0.8); if (!B) return; const t = B.ctx.currentTime + 0.01; tone(B, t, "sawtooth", 70, 55, 0.9, 0.12, 0.1, 0.4, 0, 0.3); tone(B, t, "sawtooth", 104, 82, 0.9, 0.06, 0.1, 0.4, 0, 0.3); noise(B, t, "lowpass", 400, 250, 1, 0.9, 0.12, 0.1, 0.4, 0, 0.2, true); },
    beastRoar() { const B = gate("roar", 1); if (!B) return; const t = B.ctx.currentTime + 0.01; tone(B, t, "sawtooth", 90, 150, 0.5, 0.18, 0.15, 0.8, 0, 0.5); tone(B, t + 0.5, "sawtooth", 150, 70, 0.6, 0.16, 0.01, 0.8, 0, 0.5); noise(B, t, "bandpass", 500, 1200, 0.8, 1.0, 0.25, 0.15, 0.8, 0, 0.5, true); duck(0.4, 1.6); },
    beastSqueal() { const B = gate("squeal", 0.6); if (!B) return; const t = B.ctx.currentTime + 0.01; tone(B, t, "sawtooth", 500, 1100, 0.25, 0.08, 0.02, 0.2, 0, 0.3); tone(B, t + 0.28, "sawtooth", 900, 500, 0.3, 0.07, 0.01, 0.2, 0, 0.3); },
    beastHurt() { const B = gate("bhurt", 0.15); if (!B) return; const t = B.ctx.currentTime + 0.005; tone(B, t, "sawtooth", 300, 180, 0.15, 0.1, 0.005, 0.15, 0, 0.2); noise(B, t, "bandpass", 1500, 800, 1, 0.08, 0.15, 0.002, 0.1, 0, 0.1); },
    // ---- friends
    otterChirp() { const B = gate("otter", 0.2); if (!B) return; const t = B.ctx.currentTime + 0.005; for (let k = 0; k < 4; k++) tone(B, t + k * 0.09, "triangle", rnd(1400, 1900), rnd(2200, 2600), 0.04, 0.06, 0.005, 0.05, 0.1, 0.2); },
    birdTweet() { const B = gate("tweet", 0.2); if (!B) return; const t = B.ctx.currentTime + 0.005; for (let k = 0; k < 3; k++) { const f = rnd(2800, 3600); tone(B, t + k * 0.11, "sine", f, f * 1.35, 0.05, 0.05, 0.005, 0.05, -0.2, 0.3); } },
    babyPeep(sad) { const B = gate("peep", 0.25); if (!B) return; const t = B.ctx.currentTime + 0.005; if (sad) { tone(B, t, "triangle", 1300, 900, 0.35, 0.07, 0.02, 0.2, 0, 0.3); tone(B, t + 0.45, "triangle", 1200, 800, 0.4, 0.06, 0.02, 0.2, 0, 0.3); } else for (let k = 0; k < 3; k++) tone(B, t + k * 0.1, "triangle", 1500 + k * 200, 1900 + k * 200, 0.05, 0.06, 0.005, 0.05, 0, 0.2); },
    friendJoin() { const B = gate("join", 1); if (!B) return; const t = B.ctx.currentTime + 0.02; [62, 66, 69, 74, 78].forEach((m, k) => bar(B, t + k * 0.09, mtof(m + 12), 0.1, (k - 2) * 0.2, 0.45)); duck(0.5, 1.2); },
    // ---- the camp
    pickStick() { const B = gate("stick", 0.08); if (!B) return; const t = B.ctx.currentTime + 0.005; tone(B, t, "triangle", 420, 380, 0.03, 0.12, 0.002, 0.08, 0, 0.1); bar(B, t + 0.05, mtof(81 + ((Math.random() * 3) | 0) * 2), 0.06, 0, 0.3); },
    pickLeaf() { const B = gate("leafp", 0.08); if (!B) return; const t = B.ctx.currentTime + 0.005; noise(B, t, "bandpass", 3500, 2200, 1.5, 0.12, 0.1, 0.01, 0.1, 0, 0.1); bar(B, t + 0.06, mtof(86), 0.05, 0, 0.3); },
    flintSpark() { const B = gate("flint", 0.15); if (!B) return; const t = B.ctx.currentTime + 0.005; noise(B, t, "highpass", 5000, 4000, 1, 0.02, 0.25, 0.001, 0.06, 0, 0.2); tone(B, t, "square", 2400, 1800, 0.01, 0.04, 0.001, 0.03, 0, 0.1); },
    fireCatch() { const B = gate("catch", 1); if (!B) return; const t = B.ctx.currentTime + 0.01; noise(B, t, "lowpass", 300, 2200, 0.8, 0.6, 0.25, 0.2, 0.6, 0, 0.3, true); tone(B, t + 0.3, "sine", 90, 70, 0.8, 0.12, 0.2, 0.6, 0, 0.3); },
    hutBuild(stage) { const B = gate("hut", 0.3); if (!B) return; const t = B.ctx.currentTime + 0.01; for (let k = 0; k < 3; k++) { tone(B, t + k * 0.14, "sine", 220 - k * 10, 160, 0.03, 0.18, 0.002, 0.1, rnd(-0.3, 0.3), 0.15); noise(B, t + k * 0.14, "bandpass", 1200, 900, 1, 0.03, 0.1, 0.002, 0.06, 0, 0.1); } bar(B, t + 0.45, mtof(74 + (stage | 0) * 4), 0.08, 0, 0.4); },
    // ---- the waves
    waveStart() { const B = gate("wstart", 1); if (!B) return; const t = B.ctx.currentTime + 0.01; tone(B, t, "sawtooth", 146.8, 146.8, 0.5, 0.06, 0.02, 0.5, -0.2, 0.4); tone(B, t, "sawtooth", 155.6, 155.6, 0.5, 0.05, 0.02, 0.5, 0.2, 0.4); tone(B, t + 0.02, "sine", 73.4, 60, 0.4, 0.2, 0.005, 0.4, 0, 0.2); },
    waveClear() { const B = gate("wclear", 1); if (!B) return; const t = B.ctx.currentTime + 0.02; [[62, 0], [65, 0.12], [69, 0.24], [74, 0.4]].forEach((n) => bar(B, t + n[1], mtof(n[0] + 12), 0.11, 0, 0.45)); duck(0.5, 1); },
    get voices() { return voices; },
  };
  return S;
}
