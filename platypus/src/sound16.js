// sound16.js - LEVEL 16 "THE MILITARY BASE": its music state and its new sounds (LEVELS4.md A7 / Part C level 16).
// createSound16(ctx) -> s16 (shared key "sound16"). Music is data (music.define); every sound is synthesised lazily on
// audio.sfxBus() (a no-op while it is null), uses at most a dozen voices, and stops + disconnects every node after use.
// Beds return { stop(), set(k) } handles. Nothing is scheduled per frame.

const R4 = "----------------";

// ------------------------------------------------------------------ "army": C minor, 128, a march; phased 0..2 (the yard battle)
const ARMY = {
  bpm: 128, phased: true, layers: 4, swing: 0, hot: true,
  forms: [{
    root: 60, scale: "minor",
    prog: "1 | 1 | 6 | 7 | 1 | 4 | 5s,5M | 5 | 1 | 1 | 6 | 7 | 4 | 6 | 5s,5M | 1",
    tracks: [
      // the march: a snare with rolls, a low taiko under it
      { type: "drum", inst: "snare", L: 0, g: 0.26, room: 0.3, pan: 0.05,
        pat: ["x--x--x-x-x-x---", "x--x--x-x-xxxxxx", "x--x--x-x-x-x---", "x-x-x-x-xxxxxxxx"] },
      { type: "drum", inst: "taiko", L: 0, g: 0.34, f: 66, room: 0.3, pan: -0.15, pat: ["a-------a-------", "a-------a---a---", "a-------a-------", "a---a---a-a-bbcc"] },
      { type: "bass", inst: "bass", L: 0, g: 0.26, o: -2, sc: 1, len: 0.5, pat: ["r - - r r - - -", "r - - r r - 5 -", "r - - r r - - -", "r - r r 5 - 8 a"] },
      // low brass: the army's call
      { type: "pad", inst: "brass", L: 1, g: 0.1, o: -1, voices: 2, pan: 0.15, verb: 0.3, stab: 1.6,
        rhythm: ["x-----x---x-----", "x--x--x-----x---"] },
      { type: "mel", inst: "brass", L: 1, g: 0.07, o: 0, verb: 0.35, len: 0.9, ph: [1, 2],
        lines: "1 . . 1 | 3 . 2 . | 1 . . 5, | 7, . . . | 1 . . 1 | 4 . 3 . | 2 . . . | 5, . . . | " +
          "1 . . 1 | 3 . 2 . | 1 . . 5, | 7, . . . | 4 . 3 2 | 3 . 2 1 | 7, . 2 . | 1 . . ." },
      // phase 1: the kick and hats join; phase 2: strings and a crash on the turn
      { type: "drum", inst: "kick", L: 2, g: 0.44, duck: 0.35, ph: [1, 2], pat: ["x-------x-------", "x-------x---x---", "x-------x-------", "x---x---x-x-x---"] },
      { type: "drum", inst: "hat", L: 2, g: 0.045, pan: 0.3, ph: [1, 2], pat: "x-x-x-x-x-x-x-x-" },
      { type: "mel", inst: "strings", L: 3, g: 0.07, o: 1, verb: 0.5, len: 1, ph: [2],
        lines: "5 . . . | 6 . . . | 5 . . . | 4 . . . | 5 . . . | 6 . . . | 7 . . . | 7 . . . | 1' . . . | 7 . . . | 6 . . . | 5 . . . | 6 . . . | 4 . . . | 7 . . . | 1' . . ." },
      { type: "drum", inst: "crash", L: 3, g: 0.08, verb: 0.3, ph: [2], when: (fb) => fb % 8 === 0, pat: ["x"] },
      { type: "drum", inst: "riser", L: 3, g: 0.05, verb: 0.4, when: (fb) => fb % 8 === 7, pat: ["x"] },
      { type: "drum", inst: "tom", L: 3, g: 0.14, pan: 0.1, room: 0.2, ph: [2], pat: [R4, R4, R4, "------------a-b-"] },
    ],
  }],
};

export function createSound16(ctx) {
  const audio = ctx.audio, music = ctx.music;
  if (music && music.define) { try { music.define("army", ARMY); } catch (e) { /* the built-in states still play */ } }
  const rnd = (a, b) => a + Math.random() * (b - a);
  const bus = () => (audio && audio.sfxBus ? audio.sfxBus() : null);
  const last = Object.create(null);
  function gate(name, s) { const t = performance.now() / 1000; if (last[name] !== undefined && t - last[name] < s) return false; last[name] = t; return true; }
  const duck = (k, len) => { if (music && music.duck) { try { music.duck(k, len); } catch (e) { /* fine */ } } };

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
  function tone(B, dest, keep, t, type, f0, f1, dur, peak, atk, q) {
    const c = B.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + (atk || 0.005));
    g.gain.setTargetAtTime(0.0001, t + (atk || 0.005), Math.max(0.01, (q || dur) / 4.6));
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + Math.max(dur, (q || dur)) + 0.05);
    keep(o, [g]);
  }
  function noise(B, dest, keep, t, kind, f0, f1, dur, peak, atk, Q, pink) {
    const c = B.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = pink ? B.pink : B.white; s.loop = true;
    f.type = kind; f.frequency.setValueAtTime(f0, t); if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur); f.Q.value = Q || 1;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + (atk || 0.005)); g.gain.setTargetAtTime(0.0001, t + (atk || 0.005), Math.max(0.01, dur / 4.6));
    s.connect(f); f.connect(g); g.connect(dest);
    s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
    keep(s, [f, g]);
  }
  function bed(gain, pan, verb, build) {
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

  const s16 = {
    // ---------------------------------------------------------------- the hidden baby
    // a soft baby giggle (panned; dist 0..7 m: silent beyond 7 m)
    babyGiggle(pan, dist) {
      const d = dist === undefined ? 0 : dist;
      if (d > 7 || !gate("giggle", 0.6)) return;
      const k = Math.max(0, 1 - d / 7);
      one(0.34 * (0.25 + 0.75 * k * k), pan || 0, 0.15, (B, t, dst, kp) => {
        const n = 3 + ((Math.random() * 3) | 0), f = rnd(560, 680);
        for (let i = 0; i < n; i++) {
          const tt = t + i * rnd(0.11, 0.15), ff = f * (1 + 0.12 * Math.sin(i * 1.9)) * (1 - i * 0.03);
          tone(B, dst, kp, tt, "sine", ff, ff * 1.25, 0.09, 0.5, 0.012);
          tone(B, dst, kp, tt, "triangle", ff * 2.02, ff * 2.4, 0.07, 0.08, 0.012);
          noise(B, dst, kp, tt, "bandpass", 2400, 3200, 0.05, 0.08, 0.004, 3);
        }
      });
    },
    // a tiny coo when picked up / when it reaches out
    babyCoo(pan) {
      one(0.32, pan || 0, 0.2, (B, t, d, k) => {
        tone(B, d, k, t, "sine", 420, 620, 0.32, 0.45, 0.03, 0.4);
        tone(B, d, k, t + 0.3, "sine", 600, 470, 0.3, 0.32, 0.03, 0.35);
      });
    },
    // "shh…" (rocking it quiet)
    shh() {
      if (!gate("shh", 0.4)) return;
      one(0.3, 0, 0.1, (B, t, d, k) => noise(B, d, k, t, "bandpass", 3200, 2800, 0.9, 0.5, 0.18, 1.3));
    },
    // the rattle on the floor / the mobile tinkle
    rattle(pan) {
      if (!gate("rattle", 0.25)) return;
      one(0.25, pan || 0, 0.1, (B, t, d, k) => { for (let i = 0; i < 4; i++) noise(B, d, k, t + i * 0.05, "highpass", 5000, 4200, 0.04, 0.35, 0.002, 1); });
    },
    mobileTinkle(pan, dist) {
      if ((dist || 0) > 7 || !gate("mobile", 1.5)) return;
      const k = Math.max(0, 1 - (dist || 0) / 7);
      one(0.14 * k, pan || 0, 0.5, (B, t, d, kp) => {
        const notes = [1047, 1319, 1568, 1319, 1175];
        for (let i = 0; i < notes.length; i++) tone(B, d, kp, t + i * 0.22, "sine", notes[i], notes[i], 0.6, 0.25, 0.004, 0.9);
      });
    },
    // ---------------------------------------------------------------- the tanks
    // the engine bed (one per nearby tank): set(k) 0..1 with distance / speed
    tankEngine() {
      return bed(0.32, 0, 0.05, (B, dest) => {
        const c = B.ctx, o = c.createOscillator(), o2 = c.createOscillator(), g2 = c.createGain(), n = c.createBufferSource(), f = c.createBiquadFilter(), lfo = c.createOscillator(), lg = c.createGain();
        o.type = "sawtooth"; o.frequency.value = 38; o2.type = "square"; o2.frequency.value = 19.5; g2.gain.value = 0.35;
        n.buffer = B.pink; n.loop = true; f.type = "lowpass"; f.frequency.value = 320; f.Q.value = 1.4;
        lfo.frequency.value = 9; lg.gain.value = 0.2;
        const amp = c.createGain(); amp.gain.value = 0.6;
        lfo.connect(lg); lg.connect(amp.gain);
        o.connect(f); o2.connect(g2); g2.connect(f); n.connect(f); f.connect(amp); amp.connect(dest);
        o.start(); o2.start(); n.start(); lfo.start();
        return {
          srcs: [o, o2, n, lfo], nodes: [g2, f, lg, amp],
          set(k, now) { o.frequency.setTargetAtTime(34 + 18 * k, now, 0.3); f.frequency.setTargetAtTime(240 + 380 * k, now, 0.3); lfo.frequency.setTargetAtTime(7 + 6 * k, now, 0.3); },
        };
      });
    },
    // a shell in the air: a falling whistle
    shellWhistle(pan) {
      if (!gate("whistle", 0.15)) return;
      one(0.28, pan || 0, 0.2, (B, t, d, k) => { tone(B, d, k, t, "sine", 2100, 700, 0.5, 0.4, 0.03); noise(B, d, k, t, "bandpass", 2600, 900, 0.5, 0.12, 0.05, 4); });
    },
    // the turret's rising aim whine (secs = how long to rise)
    aimWhine(pan, secs) {
      if (!gate("whine", 0.4)) return;
      const s = secs || 1.4;
      one(0.16, pan || 0, 0.05, (B, t, d, k) => { tone(B, d, k, t, "sawtooth", 300, 1400, s, 0.3, s * 0.8, 0.12); tone(B, d, k, t, "sine", 600, 2800, s, 0.2, s * 0.8, 0.1); });
    },
    // the hatch: metal clank (open = true: a heavier creak + clang)
    hatchClank(pan, open) {
      one(0.5, pan || 0, 0.15, (B, t, d, k) => {
        tone(B, d, k, t, "square", open ? 220 : 320, open ? 160 : 260, 0.18, 0.25, 0.002);
        tone(B, d, k, t, "triangle", 840, 790, 0.4, 0.3, 0.002, 0.6);
        noise(B, d, k, t, "bandpass", 2600, 1800, 0.12, 0.4, 0.002, 2);
        if (open) noise(B, d, k, t + 0.08, "bandpass", 600, 380, 0.45, 0.25, 0.05, 6);
      });
    },
    // the engine coughs and dies (stalled)
    stallCough(pan) {
      one(0.5, pan || 0, 0.12, (B, t, d, k) => {
        for (let i = 0; i < 4; i++) {
          const tt = t + i * (0.22 + i * 0.05);
          tone(B, d, k, tt, "sawtooth", 70 - i * 10, 40 - i * 6, 0.18, 0.45 - i * 0.08, 0.005);
          noise(B, d, k, tt, "lowpass", 600, 200, 0.2, 0.35 - i * 0.06, 0.004, 1, true);
        }
        tone(B, d, k, t + 1.1, "sine", 55, 28, 0.9, 0.2, 0.05);
      });
    },
    // the tank machine gun (one shot)
    mgShot(pan, dist) {
      const k = Math.max(0.25, 1 - (dist || 0) / 40);
      one(0.42 * k, pan || 0, 0.12, (B, t, d, kp) => { noise(B, d, kp, t, "bandpass", 1800, 700, 0.07, 0.8, 0.001, 0.9); tone(B, d, kp, t, "square", 140, 70, 0.05, 0.35, 0.001); });
    },
    // the main gun's boom (the blast is audio.explosion)
    cannon(pan, dist) {
      const k = Math.max(0.3, 1 - (dist || 0) / 60);
      one(0.75 * k, pan || 0, 0.3, (B, t, d, kp) => { tone(B, d, kp, t, "sine", 90, 30, 0.6, 0.9, 0.002); noise(B, d, kp, t, "lowpass", 2400, 160, 0.7, 0.9, 0.002, 0.7, true); });
    },
    // the deck shakes (the rock tell)
    rockTell() {
      if (!gate("rockTell", 0.3)) return;
      one(0.4, 0, 0.05, (B, t, d, k) => { tone(B, d, k, t, "square", 60, 45, 0.3, 0.3, 0.02); noise(B, d, k, t, "lowpass", 400, 200, 0.35, 0.3, 0.02, 1, true); });
    },
    // ---------------------------------------------------------------- stingers (one-shot sfx; the music ducks under them)
    bearFound() {
      duck(0.5, 3.2);
      one(0.32, 0, 0.5, (B, t, d, k) => {
        const notes = [523, 659, 784, 1047, 988, 784];
        for (let i = 0; i < notes.length; i++) tone(B, d, k, t + i * 0.28, "sine", notes[i], notes[i], 0.9, 0.35, 0.006, 1.4);
        tone(B, d, k, t, "triangle", 262, 262, 2.4, 0.15, 0.2, 2.4);
      });
    },
    babyFound() {
      duck(0.5, 3.5);
      one(0.28, 0, 0.6, (B, t, d, k) => {
        const notes = [784, 988, 1175, 1568, 1319];
        for (let i = 0; i < notes.length; i++) tone(B, d, k, t + i * 0.34, "sine", notes[i], notes[i], 1.1, 0.3, 0.01, 1.6);
        tone(B, d, k, t + 0.1, "triangle", 392, 392, 2.6, 0.12, 0.4, 2.6);
      });
    },
    tankDown() {
      duck(0.5, 1.6);
      one(0.35, 0, 0.3, (B, t, d, k) => { [392, 523, 659, 784].forEach((f, i) => tone(B, d, k, t + i * 0.09, "square", f, f, 0.18, 0.12, 0.004, 0.4)); });
    },
    manyYears() {
      duck(0.4, 4);
      one(0.25, 0, 0.8, (B, t, d, k) => { [262, 330, 392, 494, 587].forEach((f, i) => tone(B, d, k, t + i * 0.5, "sine", f, f, 2, 0.22, 0.2, 2.5)); });
    },
  };
  return s16;
}
