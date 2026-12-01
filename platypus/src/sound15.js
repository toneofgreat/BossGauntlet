// sound15.js - LEVEL 15 "THE FALL": its music states and its new sounds (LEVELS4.md A7 / Part C level 15).
// createSound15(ctx) -> s15 (shared key "sound15"). Music is data (music.define); every sound is synthesised lazily on
// audio.sfxBus() (a no-op while it is null), uses at most a dozen voices, and stops + disconnects every node after use.
// Beds return { stop() } handles (the level 12/13 bed() convention). Nothing is scheduled per frame.

const R4 = "----------------";
const PIP_GLITCH = "5 3' 2' 1' | 6 5 3 . | 4 6 5 3 | 2 . 2' 2 | 5 3' 2' 1' | 6 5 3' 3 | 4 6 5 3 | 2 . . . | " +
  "5 3' 2' 1' | 6 5 3 . | 4 4' 6 5 | 3 . 3' . | 5 3' 2' 1' | 6 6' 5 3 | 4 6 5 2 | 1 . 1' 1";

// ------------------------------------------------------------------ "robots": D minor, 156, phased (0 lean, 1 + drums, 2 full + choir)
const ROBOTS = {
  bpm: 156, phased: true, layers: 4, swing: 0, hot: true,
  forms: [{
    root: 62, scale: "minor",
    prog: "1 | 1 | 6 | 7 | 1 | 1 | 4 | 5s,5 | 6 | 7 | 1 | 1 | 6 | 4 | 5s,5 | 1",
    tracks: [
      // the toy piano plays Pip's theme and glitches (octave flips mid-phrase)
      { type: "mel", inst: "glock", L: 0, g: 0.1, o: 1, dec: 0.22, verb: 0.28, dly: 0.18, pan: 0.15, lines: PIP_GLITCH },
      { type: "mel", inst: "box", L: 0, g: 0.06, o: 2, dec: 0.16, pan: -0.3, vel: 0.6, when: (fb) => fb % 4 === 3,
        lines: "- - - - - - 5 5 | - - - - 3' 3' 3' . | - - - - - - 2 2 | - - 1' 1' 1' 1' 1' ." },
      // an 808-ish bass
      { type: "bass", inst: "bass", L: 0, g: 0.3, o: -2, sc: 1, len: 0.55, pat: ["r - - r - - r -", "r - - r - r 8 a", "r - - r - - r -", "r r - r 8 - 5 a"] },
      // bit-crushed arps
      { type: "arp", inst: "pluck", L: 1, g: 0.075, o: 1, bright: 1, dec: 0.05, pan: -0.3, dly: 0.25, verb: 0.15, vel: 0.75, len: 0.5,
        pat: ["0 1 2 0' 2 1 0 1 2 0' 2 1 0 1 2 1", "0 2 1 0' 1 2 0 2 1 0' 1 2 0 2 1 2"] },
      // phase 0: a lean half-time kick and a rim
      { type: "drum", inst: "kick", L: 0, g: 0.44, duck: 0.35, ph: [0], pat: ["x---------x-----", "x---------x--x--", "x---------x-----", "x-----x---x-x---"] },
      { type: "drum", inst: "rim", L: 1, g: 0.09, pan: 0.2, room: 0.2, ph: [0], pat: ["--------x-------", "--------x-----x-"] },
      // phases 1-2: four on the floor, claps, hats
      { type: "drum", inst: "kick", L: 0, g: 0.52, duck: 0.5, ph: [1, 2], pat: ["x---x---x---x---", "x---x---x---x-x-", "x---x---x---x---", "x---x---x-x-xxxx"] },
      { type: "drum", inst: "clap", L: 1, g: 0.14, room: 0.3, ph: [1, 2], pat: ["----x-------x---", "----x-------x---", "----x-------x---", "----x---x-x-x-xx"] },
      { type: "drum", inst: "hat", L: 2, g: 0.05, pan: 0.3, ph: [1, 2], pat: "x-xxx-xxx-xxx-xx" },
      { type: "drum", inst: "anvil", L: 2, g: 0.06, pan: -0.3, verb: 0.25, ph: [2], pat: ["----x-------x---", "----x-------x-x-"] },
      // stabs, then the choir in phase 3
      { type: "pad", inst: "pad", L: 3, g: 0.065, o: 0, voices: 3, fat: 1, lp: 2400, cho: 0.5, verb: 0.3, stab: 0.3, ph: [0, 1],
        rhythm: ["x--x--x---x--x--", "x--x--x---x-x-x-"] },
      { type: "pad", inst: "choir", L: 2, g: 0.2, o: 0, ctr: 5, voices: 2, formant: 1, verb: 0.6, cho: 0.5, atk: 0.25, rel: 0.12, fill: 0, ph: [2] },
      { type: "pad", inst: "brass", L: 3, g: 0.11, o: 0, voices: 2, pan: 0.2, verb: 0.3, stab: 2.2, ph: [2],
        rhythm: ["x-----x---x-----", "x--x--x-----x-x-"] },
      { type: "drum", inst: "riser", L: 3, g: 0.05, verb: 0.4, when: (fb) => fb % 4 === 3, pat: ["x"] },
    ],
  }],
};

// ------------------------------------------------------------------ "fall": F# lydian over D, 120 (two beats = the dark section's 1.0 s flash), phased (0 the climb, 1 = the dark section: stripped)
const FALL = {
  bpm: 120, phased: true, layers: 5, swing: 0, calm: false,
  forms: [{
    root: 66, scale: "lydian",
    prog: "19 | 2/1 | 19 | 37 | 19 | 2/1 | 67 | 2 | 5 | 67 | 37 | 2 | 19 | 2/1 | 37 | 2,5",
    tracks: [
      // the Far Lands' detuned shimmer: airy plucks over a pad (always)
      { type: "pad", inst: "pad", L: 0, g: 0.09, o: 0, fill: 0, fat: 1, atk: 0.8, rel: 0.5, lp: 1700, lpI: [1200, 3000], cho: 0.9, verb: 0.8, vel: 0.7 },
      { type: "arp", inst: "pluck", L: 0, g: 0.075, o: 0, ctr: 5, dec: 0.18, pan: -0.3, dly: 0.45, verb: 0.6, vel: 0.7, ph: [0],
        pat: ["0 2 1 2 3 2 1 2 0 2 1 2 3 2 1 2", "0 2 1 3 2 3 1 2 0 2 1 3 2 3 1 0'"] },
      { type: "pad", inst: "glass", L: 0, g: 0.05, o: 1, voices: "top", atk: 1.0, rel: 0.6, verb: 0.95, pan: 0.3, vel: 0.7 },
      // bass
      { type: "bass", inst: "bass", L: 1, g: 0.24, o: -2, sc: 1, soft: 1, len: 0.8, ph: [0], pat: ["r . r . 5 . r .", "r . r . 5 . 8 a", "r . r . 5 . r .", "r . 5 . 8 . 5 a"] },
      // the driving kick (from section 4 on)
      { type: "drum", inst: "kick", L: 2, g: 0.46, duck: 0.4, ph: [0], pat: ["x---x---x---x---", "x---x---x---x---", "x---x---x---x---", "x---x---x-x-x-x-"] },
      { type: "drum", inst: "rim", L: 2, g: 0.08, pan: 0.2, verb: 0.4, ph: [0], pat: ["----x-------x---", "----x-------x--x"] },
      // a rising string line, one more each section
      { type: "mel", inst: "strings", L: 3, g: 0.08, o: 0, verb: 0.6, len: 1, ph: [0],
        lines: "1 . . . | 2 . . . | 3 . . . | #4 . . . | 5 . . . | 6 . . . | 7 . . . | 1' . . . | 7 . . . | 1' . . . | 2' . . . | 3' . . . | 2' . . . | 1' . . . | 7 . . . | 5 . . ." },
      // hats and a celesta lead at the top
      { type: "drum", inst: "hat", L: 4, g: 0.045, pan: 0.3, ph: [0], pat: "x-xox-xox-xox-xo" },
      { type: "mel", inst: "celesta", L: 4, g: 0.1, o: 1, pan: 0.2, verb: 0.7, dly: 0.35, vel: 0.75, ph: [0],
        lines: "1 3 5 . | - - 6 5 | 3 . 2 . | - - - - | 1 3 5 . | 6 5 3 2 | 1 . 2 3 | 2 . . . | 6 . 5 3 | 5 . 3 2 | 3 . 2 1 | 2 . . 5, | 1 3 5 . | 6 5 3 2 | 1 . 2 3 | 5 . . ." },
      { type: "drum", inst: "riser", L: 4, g: 0.05, verb: 0.9, ph: [0], when: (fb, cyc, I) => I > 0.85 && fb % 8 === 7, pat: ["x"] },
      // phase 1 (the dark): a sub pedal only - the flashes are the beat
      { type: "mel", inst: "sub", L: 0, g: 0.2, o: -1, long: 1, len: 1, ph: [1], lines: "b6,, . . . | . . . . | . . . . | . . . ." },
    ],
  }],
};

export function createSound15(ctx) {
  const audio = ctx.audio, music = ctx.music;
  if (music && music.define) { music.define("robots", ROBOTS); music.define("fall", FALL); }
  const rnd = (a, b) => a + Math.random() * (b - a);
  const bus = () => (audio && audio.sfxBus ? audio.sfxBus() : null);
  const last = Object.create(null);
  function gate(name, s) { const t = performance.now() / 1000; if (last[name] !== undefined && t - last[name] < s) return false; last[name] = t; return true; }

  // ---- tiny synth kit (every node is stopped and disconnected when its source ends)
  function out(B, gain, pan, verb) {
    const g = B.ctx.createGain(); g.gain.value = gain;
    let head = g;
    if (pan) { const p = B.ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p); head = p; }
    head.connect(B.input);
    let vs = null;
    if (verb && B.verb) { vs = B.ctx.createGain(); vs.gain.value = verb; head.connect(vs); vs.connect(B.verb); }
    return { node: g, kill() { try { g.disconnect(); } catch (_) {} if (head !== g) try { head.disconnect(); } catch (_) {} if (vs) try { vs.disconnect(); } catch (_) {} } };
  }
  // run fn(B, t, dest, keep) for one sound: keep(src) registers each source; the strip goes when all have ended
  function one(gain, pan, verb, fn) {
    const B = bus(); if (!B) return;
    const o = out(B, gain, pan, verb), t = B.ctx.currentTime + 0.005;
    let n = 0;
    const keep = (src, nodes) => {
      n++;
      src.onended = () => { try { src.disconnect(); } catch (_) {} if (nodes) for (const x of nodes) try { x.disconnect(); } catch (_) {} if (--n === 0) o.kill(); };
    };
    fn(B, t, o.node, keep);
    if (n === 0) o.kill();
  }
  // a tone: type, f0 -> f1 over dur, attack / decay envelope
  function tone(B, dest, keep, t, type, f0, f1, dur, peak, atk, q) {
    const c = B.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + (atk || 0.005));
    g.gain.setTargetAtTime(0.0001, t + (atk || 0.005), Math.max(0.01, (q || dur) / 4.6));
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + Math.max(dur, (q || dur)) + 0.05);
    keep(o, [g]);
  }
  // filtered noise: type "bandpass" | "lowpass" | "highpass", f0 -> f1
  function noise(B, dest, keep, t, kind, f0, f1, dur, peak, atk, Q, pink) {
    const c = B.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = pink ? B.pink : B.white; s.loop = true;
    f.type = kind; f.frequency.setValueAtTime(f0, t); if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur); f.Q.value = Q || 1;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + (atk || 0.005)); g.gain.setTargetAtTime(0.0001, t + (atk || 0.005), Math.max(0.01, dur / 4.6));
    s.connect(f); f.connect(g); g.connect(dest);
    s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
    keep(s, [f, g]);
  }
  // a looping bed: build(B, dest) -> { nodes, srcs, set(level) }; returns { stop(), set(level) }
  function bed(name, gain, pan, verb, build) {
    const B = bus();
    if (!B) return { stop() {}, set() {} };
    const o = out(B, 0.0001, pan, verb), c = B.ctx, t = c.currentTime;
    const parts = build(B, o.node);
    o.node.gain.setValueAtTime(0.0001, t); o.node.gain.linearRampToValueAtTime(gain, t + 0.6);
    let dead = false;
    return {
      set(k) { if (dead) return; const n = c.currentTime; o.node.gain.cancelScheduledValues(n); o.node.gain.setTargetAtTime(Math.max(0.0001, gain * k), n, 0.15); if (parts.set) parts.set(k, n); },
      stop() {
        if (dead) return; dead = true;
        const n = c.currentTime;
        o.node.gain.cancelScheduledValues(n); o.node.gain.setValueAtTime(o.node.gain.value, n); o.node.gain.linearRampToValueAtTime(0.0001, n + 0.5);
        for (const s of parts.srcs) { try { s.stop(n + 0.6); } catch (_) {} }
        setTimeout(() => { for (const s of parts.srcs) try { s.disconnect(); } catch (_) {} for (const x of parts.nodes) try { x.disconnect(); } catch (_) {} o.kill(); }, 900);
      },
    };
  }

  const s15 = {
    // ---------------------------------------------------------------- the obby
    // rope: the grab (a fibre creak + a soft thud of the catch)
    ropeGrab() {
      if (!gate("ropeGrab", 0.15)) return;
      one(0.5, 0, 0.12, (B, t, d, k) => {
        noise(B, d, k, t, "bandpass", 900, 400, 0.25, 0.5, 0.004, 3);
        tone(B, d, k, t, "triangle", 140, 90, 0.12, 0.5, 0.003);
        tone(B, d, k, t + 0.05, "sawtooth", 240, 180, 0.18, 0.06, 0.02);
      });
    },
    // rope creak at a swing extreme (strength 0..1)
    ropeCreak(k) {
      if (!gate("ropeCreak", 0.35)) return;
      const s = Math.max(0.2, Math.min(1, k || 0.6));
      one(0.35 * s, rnd(-0.3, 0.3), 0.15, (B, t, d, kp) => {
        const f = rnd(320, 420);
        for (let i = 0; i < 3; i++) tone(B, d, kp, t + i * 0.045, "sawtooth", f * (1 + i * 0.07), f * 0.82, 0.06, 0.12, 0.004);
        noise(B, d, kp, t, "bandpass", 1600, 900, 0.16, 0.18, 0.01, 4);
      });
    },
    ropeRelease() {
      one(0.45, 0, 0.1, (B, t, d, k) => { noise(B, d, k, t, "bandpass", 700, 2600, 0.3, 0.4, 0.02, 1.2); tone(B, d, k, t, "sine", 300, 520, 0.12, 0.12, 0.004); });
    },
    // the green jump pad: a springy BOING
    boing() {
      if (!gate("boing", 0.1)) return;
      one(0.55, 0, 0.18, (B, t, d, k) => {
        tone(B, d, k, t, "sine", 180, 720, 0.32, 0.6, 0.004, 0.4);
        tone(B, d, k, t, "triangle", 360, 1100, 0.28, 0.18, 0.004, 0.3);
        tone(B, d, k, t + 0.02, "sine", 90, 60, 0.15, 0.5, 0.003);
      });
    },
    // the yellow speed pad: a rising whoosh + a bright zip
    speedUp() {
      if (!gate("speedUp", 0.2)) return;
      one(0.5, 0, 0.15, (B, t, d, k) => {
        noise(B, d, k, t, "bandpass", 500, 4200, 0.55, 0.55, 0.05, 1.4);
        tone(B, d, k, t, "square", 440, 1320, 0.22, 0.05, 0.004);
        tone(B, d, k, t + 0.08, "square", 660, 1760, 0.2, 0.04, 0.004);
      });
    },
    // a tile starts to shake: a stony crack
    crack(pan) {
      if (!gate("crack", 0.06)) return;
      one(0.55, pan || 0, 0.15, (B, t, d, k) => {
        noise(B, d, k, t, "highpass", 2500, 1800, 0.08, 0.7, 0.001, 0.7);
        noise(B, d, k, t + 0.03, "bandpass", 900, 600, 0.22, 0.35, 0.002, 2, true);
        tone(B, d, k, t, "triangle", 160, 90, 0.1, 0.35, 0.002);
      });
    },
    // a tile drops away: a low crumbling rumble that falls in pitch
    tileFall(pan, far) {
      if (!gate("tileFall", 0.08)) return;
      const g = far ? 0.22 : 0.45;
      one(g, pan || 0, 0.3, (B, t, d, k) => {
        noise(B, d, k, t, "lowpass", 900, 160, 0.9, 0.6, 0.01, 0.8, true);
        for (let i = 0; i < 4; i++) noise(B, d, k, t + 0.05 + i * rnd(0.05, 0.12), "bandpass", rnd(1500, 3500), rnd(800, 1500), 0.06, 0.25, 0.001, 5);
        tone(B, d, k, t, "sine", 70, 38, 0.8, 0.4, 0.02);
      });
    },
    // a conveyor about to flip: a mechanical click-clack
    beltClick() {
      if (!gate("beltClick", 0.12)) return;
      one(0.4, rnd(-0.2, 0.2), 0.08, (B, t, d, k) => {
        noise(B, d, k, t, "bandpass", 3200, 3000, 0.03, 0.6, 0.001, 6);
        noise(B, d, k, t + 0.09, "bandpass", 2400, 2200, 0.04, 0.5, 0.001, 6);
        tone(B, d, k, t + 0.09, "square", 220, 160, 0.05, 0.08, 0.002);
      });
    },
    // the belt hum while standing on one (bed)
    beltBed() {
      return bed("belt", 0.12, 0, 0.05, (B, dest) => {
        const c = B.ctx, o = c.createOscillator(), g = c.createGain(), n = c.createBufferSource(), f = c.createBiquadFilter();
        o.type = "sawtooth"; o.frequency.value = 55; g.gain.value = 0.25; o.connect(g); g.connect(dest);
        n.buffer = B.pink; n.loop = true; f.type = "bandpass"; f.frequency.value = 420; f.Q.value = 2; n.connect(f); f.connect(dest);
        o.start(); n.start();
        return { srcs: [o, n], nodes: [g, f] };
      });
    },
    // the dark section: each flash is a soft whoomp + a glassy shimmer (it is the beat there)
    flash() {
      one(0.42, 0, 0.35, (B, t, d, k) => {
        tone(B, d, k, t, "sine", 110, 48, 0.42, 0.75, 0.004);
        noise(B, d, k, t, "lowpass", 300, 120, 0.18, 0.25, 0.002, 1);
        tone(B, d, k, t + 0.01, "triangle", 1480, 1460, 0.45, 0.05, 0.02);
        tone(B, d, k, t + 0.01, "triangle", 2217, 2200, 0.4, 0.03, 0.02);
      });
    },
    // a timed tile's warning tick (n = 0, 1, 2: rising) and its vanish
    timedTick(n) {
      one(0.3, 0, 0.1, (B, t, d, k) => { const f = [1200, 1500, 1900][n | 0] || 1200; tone(B, d, k, t, "square", f, f, 0.04, 0.12, 0.002); });
    },
    vanish() {
      if (!gate("vanish", 0.08)) return;
      one(0.3, 0, 0.3, (B, t, d, k) => { tone(B, d, k, t, "sine", 900, 300, 0.25, 0.25, 0.004); noise(B, d, k, t, "highpass", 5000, 3000, 0.2, 0.12, 0.01, 0.7); });
    },
    // a ladder rung under the hand / foot
    rung() {
      if (!gate("rung", 0.12)) return;
      one(0.3, rnd(-0.15, 0.15), 0.08, (B, t, d, k) => {
        tone(B, d, k, t, "triangle", rnd(520, 600), 400, 0.06, 0.3, 0.002);
        noise(B, d, k, t, "bandpass", 1800, 1400, 0.05, 0.12, 0.002, 3);
      });
    },
    // the flick off a ladder
    flick() {
      one(0.45, 0, 0.12, (B, t, d, k) => { noise(B, d, k, t, "bandpass", 600, 3000, 0.25, 0.5, 0.01, 1.5); tone(B, d, k, t, "triangle", 420, 820, 0.1, 0.12, 0.003); });
    },
    // falling into the void: a long sinking wind
    fallWhoosh() {
      if (!gate("fallWhoosh", 0.5)) return;
      one(0.42, 0, 0.3, (B, t, d, k) => { noise(B, d, k, t, "bandpass", 1800, 220, 1.2, 0.6, 0.05, 1.2); tone(B, d, k, t, "sine", 520, 140, 1.0, 0.08, 0.05); });
    },
    // landing on stone-glass
    land(impact) {
      const s = Math.max(0.2, Math.min(1, impact || 0.5));
      one(0.38 * s, 0, 0.12, (B, t, d, k) => {
        tone(B, d, k, t, "sine", 120, 60, 0.12, 0.6, 0.002);
        noise(B, d, k, t, "bandpass", 2400, 1600, 0.08, 0.25, 0.001, 2);
        tone(B, d, k, t + 0.005, "triangle", rnd(1700, 2100), 1600, 0.25, 0.05, 0.002);
      });
    },
    // the Far Lands' wind (bed) and the shimmer of the way out
    windBed() {
      return bed("wind", 0.22, 0, 0.3, (B, dest) => {
        const c = B.ctx, n = c.createBufferSource(), f = c.createBiquadFilter(), lfo = c.createOscillator(), lg = c.createGain();
        n.buffer = B.pink; n.loop = true; f.type = "bandpass"; f.frequency.value = 500; f.Q.value = 0.7;
        lfo.frequency.value = 0.09; lg.gain.value = 260; lfo.connect(lg); lg.connect(f.frequency);
        n.connect(f); f.connect(dest); n.start(); lfo.start();
        return { srcs: [n, lfo], nodes: [f, lg] };
      });
    },
    ringBed() {
      return bed("ring", 0.1, 0, 0.6, (B, dest) => {
        const c = B.ctx, srcs = [], nodes = [];
        [440, 554.4, 659.3, 880].forEach((f, i) => {
          const o = c.createOscillator(), g = c.createGain(), l = c.createOscillator(), lg = c.createGain();
          o.type = "sine"; o.frequency.value = f; o.detune.value = i * 4 - 6; g.gain.value = 0.2 / (i + 1);
          l.frequency.value = 0.2 + i * 0.07; lg.gain.value = 0.08 / (i + 1); l.connect(lg); lg.connect(g.gain);
          o.connect(g); g.connect(dest); o.start(); l.start(); srcs.push(o, l); nodes.push(g, lg);
        });
        return { srcs, nodes };
      });
    },
    // into the exit ring: a rising swell into white
    exitSwell() {
      one(0.5, 0, 0.6, (B, t, d, k) => {
        noise(B, d, k, t, "bandpass", 300, 6000, 2.2, 0.5, 1.4, 0.8);
        [1, 1.25, 1.5, 2].forEach((m, i) => tone(B, d, k, t + i * 0.12, "sine", 220 * m, 440 * m, 2.0, 0.09, 0.6));
      });
    },
    // ---------------------------------------------------------------- the robots
    // a back core switches off: a glassy pop and a falling blip
    coreOff(pan) {
      one(0.55, pan || 0, 0.2, (B, t, d, k) => {
        tone(B, d, k, t, "square", 1760, 220, 0.25, 0.12, 0.002);
        tone(B, d, k, t, "sine", 880, 110, 0.35, 0.35, 0.002);
        noise(B, d, k, t, "highpass", 4000, 2500, 0.12, 0.35, 0.001, 0.7);
      });
    },
    // a robot powers down: a long falling whine, sparks, a last beep
    powerDown(pan) {
      one(0.55, pan || 0, 0.3, (B, t, d, k) => {
        tone(B, d, k, t, "sawtooth", 900, 60, 1.6, 0.12, 0.01);
        tone(B, d, k, t, "sine", 440, 40, 1.8, 0.25, 0.01);
        for (let i = 0; i < 5; i++) noise(B, d, k, t + 0.1 + i * rnd(0.08, 0.2), "bandpass", rnd(2500, 5000), 2000, 0.05, 0.3, 0.001, 6);
        tone(B, d, k, t + 1.7, "square", 1320, 1320, 0.07, 0.06, 0.002);
      });
    },
    // the overheat: steam hiss + a ticking cool-down
    steam(pan) {
      if (!gate("steam", 0.2)) return;
      one(0.38, pan || 0, 0.15, (B, t, d, k) => {
        noise(B, d, k, t, "highpass", 3000, 5000, 1.4, 0.55, 0.05, 0.7);
        for (let i = 0; i < 4; i++) tone(B, d, k, t + 0.3 + i * 0.45, "triangle", 2600, 2600, 0.03, 0.05, 0.002);
      });
    },
    // the laser charging (0.9 s, a rising whine)
    laserCharge(pan) {
      one(0.38, pan || 0, 0.1, (B, t, d, k) => { tone(B, d, k, t, "sawtooth", 300, 2400, 0.9, 0.1, 0.3); tone(B, d, k, t, "sine", 600, 4800, 0.9, 0.08, 0.3); });
    },
    // the laser beam (1.2 s sweep: a buzzing sizzle)
    laserBeam(pan) {
      one(0.4, pan || 0, 0.12, (B, t, d, k) => {
        tone(B, d, k, t, "square", 1100, 900, 1.25, 0.06, 0.02, 1.25);
        tone(B, d, k, t, "sawtooth", 553, 449, 1.25, 0.05, 0.02, 1.25);
        noise(B, d, k, t, "bandpass", 5200, 4200, 1.25, 0.12, 0.02, 3);
      });
    },
    // a rocket hop: the launch roar is audio.rocketBurst; the landing slam:
    slam() {
      one(0.6, 0, 0.25, (B, t, d, k) => { tone(B, d, k, t, "sine", 90, 35, 0.6, 0.9, 0.003); noise(B, d, k, t, "lowpass", 1400, 200, 0.5, 0.6, 0.002, 0.8, true); });
    },
    // the blink: a reversed zap
    blink(pan) {
      one(0.42, pan || 0, 0.25, (B, t, d, k) => { tone(B, d, k, t, "sine", 200, 2400, 0.22, 0.25, 0.18); noise(B, d, k, t, "highpass", 2000, 7000, 0.22, 0.2, 0.18, 0.7); });
    },
    // the magnet hum (bed, 1.5 s)
    magnet() {
      return bed("magnet", 0.22, 0, 0.1, (B, dest) => {
        const c = B.ctx, o = c.createOscillator(), o2 = c.createOscillator(), g = c.createGain(), l = c.createOscillator(), lg = c.createGain();
        o.type = "sawtooth"; o.frequency.value = 98; o2.type = "square"; o2.frequency.value = 147; g.gain.value = 0.35;
        l.frequency.value = 9; lg.gain.value = 0.2; l.connect(lg); lg.connect(g.gain);
        o.connect(g); o2.connect(g); g.connect(dest); o.start(); o2.start(); l.start();
        return { srcs: [o, o2, l], nodes: [g, lg] };
      });
    },
    // a metal clank off the armoured front (sparks)
    clank(pan) {
      if (!gate("clank", 0.08)) return;
      one(0.5, pan || 0, 0.18, (B, t, d, k) => {
        tone(B, d, k, t, "triangle", 1240, 1180, 0.35, 0.3, 0.001);
        tone(B, d, k, t, "triangle", 1873, 1850, 0.25, 0.18, 0.001);
        noise(B, d, k, t, "highpass", 5000, 4000, 0.06, 0.4, 0.001, 0.7);
      });
    },
    // the scream glitches them: a stutter of beeps
    glitch() {
      if (!gate("glitch", 0.3)) return;
      one(0.35, 0, 0.1, (B, t, d, k) => { for (let i = 0; i < 6; i++) tone(B, d, k, t + i * 0.06, "square", rnd(400, 2000), rnd(200, 1200), 0.05, 0.12, 0.002); });
    },
    // the portal's pull (a bed that roars)
    pullBed() {
      return bed("pull", 0.4, 0, 0.4, (B, dest) => {
        const c = B.ctx, n = c.createBufferSource(), f = c.createBiquadFilter(), o = c.createOscillator(), g = c.createGain();
        n.buffer = B.pink; n.loop = true; f.type = "lowpass"; f.frequency.value = 900; f.Q.value = 0.8;
        o.type = "sawtooth"; o.frequency.value = 46; g.gain.value = 0.2; o.connect(g); g.connect(dest);
        n.connect(f); f.connect(dest); n.start(); o.start();
        f.frequency.setTargetAtTime(2400, c.currentTime + 0.5, 1.5);
        return { srcs: [n, o], nodes: [f, g] };
      });
    },
  };
  return s15;
}
