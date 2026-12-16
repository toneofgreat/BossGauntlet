// src/platform/cmdbuilder/sfx.js — every CMD String Builder sound, synthesized: the rocket's
// ignition and roar, explosions with a sub-bass thump, a rumble tail and crackling debris,
// the orb's charge and zap, a bomb's fuse sizzle and bounce, the Turkey Blaster's
// pneumatic FWOOMP, a gobble, a splat, levitation's airy rise. Recipes are layered the
// way a sound designer would layer them (transient + body + tail), from oscillators,
// filtered noise and a waveshaper — no samples (ARCHITECTURE §2).
//
// Positional: play(name, { at }) pans and attenuates by the sound's position relative to
// the camera, so a rocket going past on your left is heard on your left, and a blast
// across the map is quieter and duller than one at your feet.

const MAX_LIVE = 24;

export function createCmdSfx(getBus, getListener) {
  let live = 0;
  let noiseBuf = null;
  let crushCurve = null;

  function ctxOf() { const b = getBus(); return b ? b : null; }
  function noise(ctx) {
    if (!noiseBuf) {
      const len = ctx.sampleRate * 2;
      noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf;
    s.loop = true;
    s.loopStart = Math.random();
    return s;
  }
  function drive(ctx, amount) {
    if (!crushCurve) {
      crushCurve = new Float32Array(1024);
      for (let i = 0; i < 1024; i++) { const x = i / 511.5 - 1; crushCurve[i] = Math.tanh(x * 4) / Math.tanh(4); }
    }
    const ws = ctx.createWaveShaper();
    ws.curve = crushCurve;
    const pre = ctx.createGain();
    pre.gain.value = amount;
    pre.connect(ws);
    return { input: pre, output: ws };
  }
  function env(ctx, t, a, peak, d, r) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + Math.max(0.001, a));
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak * 0.3), t + a + d);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d + r);
    return g;
  }
  function filt(ctx, type, f, q) {
    const b = ctx.createBiquadFilter();
    b.type = type; b.frequency.value = f;
    if (q != null) b.Q.value = q;
    return b;
  }
  function osc(ctx, type, f, t, end) {
    const o = ctx.createOscillator();
    o.type = type; o.frequency.setValueAtTime(f, t);
    o.start(t); o.stop(end);
    return o;
  }

  // The spatial strip every sound ends in: distance gain, a distance low-pass (air eats
  // the highs), and a stereo pan from the listener's right-vector.
  function strip(bus, at, vol) {
    const ctx = bus.ctx;
    const g = ctx.createGain();
    let gain = vol;
    let pan = 0;
    let cutoff = 18000;
    const L = at && getListener ? getListener() : null;
    if (L && at) {
      const dx = at[0] - L.pos[0], dy = at[1] - L.pos[1], dz = at[2] - L.pos[2];
      const dist = Math.hypot(dx, dy, dz);
      gain *= 1 / (1 + Math.max(0, dist - 8) / 22);
      cutoff = 18000 / (1 + dist / 60);
      const len = Math.max(0.001, dist);
      pan = Math.max(-0.9, Math.min(0.9, (dx * L.right[0] + dz * L.right[2]) / len));
      if (dist > 260) return null;
    }
    g.gain.value = gain;
    const lp = filt(ctx, "lowpass", Math.max(900, cutoff));
    g.connect(lp);
    let tail = lp;
    if (typeof ctx.createStereoPanner === "function") {
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      lp.connect(p);
      tail = p;
    }
    tail.connect(bus.sfx);
    return g;
  }

  const recipes = {
    // Ignition crack, the motor's roar sweeping up, and a low push.
    rocketLaunch(ctx, out, t, s) {
      const n = noise(ctx);
      const bp = filt(ctx, "bandpass", 500, 0.8);
      bp.frequency.setValueAtTime(380, t); bp.frequency.exponentialRampToValueAtTime(2600, t + 0.55);
      const g = env(ctx, t, 0.02, 0.9 * s, 0.45, 0.5);
      n.connect(bp); bp.connect(g); g.connect(out); n.start(t); n.stop(t + 1.1);
      const thump = osc(ctx, "sine", 95, t, t + 0.4);
      thump.frequency.exponentialRampToValueAtTime(38, t + 0.3);
      const tg = env(ctx, t, 0.003, 1.0 * s, 0.18, 0.15);
      thump.connect(tg); tg.connect(out);
      const crack = noise(ctx); const hp = filt(ctx, "highpass", 2500);
      const cg = env(ctx, t, 0.001, 0.7 * s, 0.03, 0.04);
      crack.connect(hp); hp.connect(cg); cg.connect(out); crack.start(t); crack.stop(t + 0.1);
      const mech = osc(ctx, "square", 1800, t, t + 0.05); const mg = env(ctx, t, 0.001, 0.12 * s, 0.02, 0.02);
      mech.connect(mg); mg.connect(out);
      return 1.2;
    },
    // The bang: transient, a sub-bass drop, distorted mid "body", a rumble that rolls off,
    // and a scatter of crackles afterwards (debris landing).
    explosion(ctx, out, t, s) {
      const big = Math.max(0.5, Math.min(1.6, s));
      const tr = noise(ctx); const thp = filt(ctx, "highpass", 1200);
      const tg = env(ctx, t, 0.001, 0.9 * big, 0.05, 0.08);
      tr.connect(thp); thp.connect(tg); tg.connect(out); tr.start(t); tr.stop(t + 0.2);
      const sub = osc(ctx, "sine", 70 * (1.4 - big * 0.25), t, t + 1.4);
      sub.frequency.exponentialRampToValueAtTime(24, t + 0.9);
      const sg = env(ctx, t, 0.004, 1.2 * big, 0.5, 0.7);
      sub.connect(sg); sg.connect(out);
      const body = noise(ctx); const blp = filt(ctx, "lowpass", 1800, 0.7);
      blp.frequency.setValueAtTime(2600, t); blp.frequency.exponentialRampToValueAtTime(160, t + 1.6 * big);
      const dr = drive(ctx, 3);
      const bg = env(ctx, t, 0.003, 0.75 * big, 0.6 * big, 1.2 * big);
      body.connect(blp); blp.connect(dr.input); dr.output.connect(bg); bg.connect(out);
      body.start(t); body.stop(t + 2.4 * big + 0.3);
      for (let i = 0; i < Math.round(6 * big); i++) {
        const ct = t + 0.25 + Math.random() * 1.1 * big;
        const c = noise(ctx); const cb = filt(ctx, "bandpass", 1500 + Math.random() * 3500, 2.5);
        const cg = env(ctx, ct, 0.001, (0.08 + Math.random() * 0.12) * big, 0.015, 0.03);
        c.connect(cb); cb.connect(cg); cg.connect(out); c.start(ct); c.stop(ct + 0.08);
      }
      return 2.6 * big;
    },
    // Charge: a rising sine with a shimmering fifth above it.
    orbCharge(ctx, out, t, s) {
      const o = osc(ctx, "sine", 220, t, t + 0.35); o.frequency.exponentialRampToValueAtTime(880, t + 0.3);
      const o2 = osc(ctx, "triangle", 330, t, t + 0.35); o2.frequency.exponentialRampToValueAtTime(1320, t + 0.3);
      const g = env(ctx, t, 0.15, 0.22 * s, 0.1, 0.06);
      o.connect(g); o2.connect(g); g.connect(out);
      return 0.4;
    },
    // Release: a falling sawtooth zap through a resonant filter, and a puff of air.
    orbFire(ctx, out, t, s) {
      const o = osc(ctx, "sawtooth", 1400, t, t + 0.35); o.frequency.exponentialRampToValueAtTime(140, t + 0.3);
      const lp = filt(ctx, "lowpass", 3000, 9); lp.frequency.exponentialRampToValueAtTime(400, t + 0.3);
      const g = env(ctx, t, 0.002, 0.35 * s, 0.12, 0.15);
      o.connect(lp); lp.connect(g); g.connect(out);
      const n = noise(ctx); const bp = filt(ctx, "bandpass", 900, 1); const ng = env(ctx, t, 0.005, 0.25 * s, 0.08, 0.1);
      n.connect(bp); bp.connect(ng); ng.connect(out); n.start(t); n.stop(t + 0.3);
      return 0.45;
    },
    // A swoosh: noise swept down through a band-pass, as an arm whips past.
    throw(ctx, out, t, s) {
      const n = noise(ctx); const bp = filt(ctx, "bandpass", 2400, 1.6);
      bp.frequency.setValueAtTime(2400, t); bp.frequency.exponentialRampToValueAtTime(500, t + 0.22);
      const g = env(ctx, t, 0.05, 0.45 * s, 0.1, 0.1);
      n.connect(bp); bp.connect(g); g.connect(out); n.start(t); n.stop(t + 0.35);
      return 0.35;
    },
    // A lit fuse: high band-passed noise whose amplitude flickers.
    fuse(ctx, out, t, s, dur = 1.2) {
      const n = noise(ctx); const bp = filt(ctx, "bandpass", 5200, 3);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t);
      for (let k = 0; k < dur * 40; k++) g.gain.setValueAtTime((0.05 + Math.random() * 0.12) * s, t + k / 40);
      g.gain.setValueAtTime(0.0001, t + dur);
      n.connect(bp); bp.connect(g); g.connect(out); n.start(t); n.stop(t + dur + 0.05);
      return dur;
    },
    bounce(ctx, out, t, s) {
      const o = osc(ctx, "sine", 180, t, t + 0.2); o.frequency.exponentialRampToValueAtTime(70, t + 0.12);
      const g = env(ctx, t, 0.002, 0.45 * s, 0.06, 0.08);
      o.connect(g); g.connect(out);
      const n = noise(ctx); const lp = filt(ctx, "lowpass", 900); const ng = env(ctx, t, 0.001, 0.25 * s, 0.03, 0.04);
      n.connect(lp); lp.connect(ng); ng.connect(out); n.start(t); n.stop(t + 0.1);
      return 0.25;
    },
    // The Turkey Blaster: a pneumatic cannon — a valve's pop, a low FWOOMP and air rushing.
    turkeyFire(ctx, out, t, s) {
      const o = osc(ctx, "sine", 120, t, t + 0.5); o.frequency.exponentialRampToValueAtTime(45, t + 0.35);
      const g = env(ctx, t, 0.004, 1.0 * s, 0.2, 0.2);
      o.connect(g); g.connect(out);
      const n = noise(ctx); const bp = filt(ctx, "bandpass", 700, 0.7);
      bp.frequency.setValueAtTime(1600, t); bp.frequency.exponentialRampToValueAtTime(300, t + 0.4);
      const ng = env(ctx, t, 0.01, 0.6 * s, 0.25, 0.25);
      n.connect(bp); bp.connect(ng); ng.connect(out); n.start(t); n.stop(t + 0.7);
      const pop = osc(ctx, "square", 900, t, t + 0.04); const pg = env(ctx, t, 0.001, 0.2 * s, 0.015, 0.02);
      pop.connect(pg); pg.connect(out);
      return 0.75;
    },
    // A gobble: three or four rapid syllables — a nasal tone (band-passed sawtooth) whose
    // pitch and loudness are flapped at ~22 Hz, falling in pitch across the call.
    gobble(ctx, out, t, s) {
      const syl = 3 + Math.floor(Math.random() * 2);
      let tt = t;
      for (let i = 0; i < syl; i++) {
        const dur = 0.13 + Math.random() * 0.05;
        const f0 = 640 - i * 55 + Math.random() * 40;
        const o = osc(ctx, "sawtooth", f0, tt, tt + dur + 0.05);
        o.frequency.linearRampToValueAtTime(f0 * 0.8, tt + dur);
        const flap = osc(ctx, "square", 20 + Math.random() * 6, tt, tt + dur + 0.05);
        const fg = ctx.createGain(); fg.gain.value = 140; flap.connect(fg); fg.connect(o.frequency);
        const am = ctx.createGain(); am.gain.value = 0.5;
        const amo = osc(ctx, "sine", 23, tt, tt + dur + 0.05); const ag = ctx.createGain(); ag.gain.value = 0.45;
        amo.connect(ag); ag.connect(am.gain);
        const f1 = filt(ctx, "bandpass", 1100, 4); const f2 = filt(ctx, "bandpass", 2300, 6);
        const g = env(ctx, tt, 0.01, 0.3 * s, dur * 0.7, 0.04);
        o.connect(am); am.connect(f1); am.connect(f2); f1.connect(g); f2.connect(g); g.connect(out);
        tt += dur + 0.025;
      }
      return tt - t + 0.1;
    },
    // A splat: a wet, low thud, a squelch (a resonant filter sweeping down over noise) and
    // a few droplets.
    splat(ctx, out, t, s) {
      const o = osc(ctx, "sine", 140, t, t + 0.3); o.frequency.exponentialRampToValueAtTime(50, t + 0.18);
      const g = env(ctx, t, 0.002, 0.9 * s, 0.1, 0.12);
      o.connect(g); g.connect(out);
      const n = noise(ctx); const bp = filt(ctx, "bandpass", 1600, 5);
      bp.frequency.setValueAtTime(1800, t); bp.frequency.exponentialRampToValueAtTime(220, t + 0.25);
      const ng = env(ctx, t, 0.003, 0.7 * s, 0.14, 0.12);
      n.connect(bp); bp.connect(ng); ng.connect(out); n.start(t); n.stop(t + 0.45);
      for (let i = 0; i < 4; i++) {
        const dt = t + 0.12 + Math.random() * 0.35;
        const d = osc(ctx, "sine", 900 + Math.random() * 900, dt, dt + 0.06);
        d.frequency.exponentialRampToValueAtTime(300, dt + 0.05);
        const dg = env(ctx, dt, 0.001, 0.08 * s, 0.02, 0.02);
        d.connect(dg); dg.connect(out);
      }
      return 0.7;
    },
    // Levitation: an airy rising chord and a wind swell.
    levitate(ctx, out, t, s) {
      for (const [f, d] of [[392, 0], [494, 0.05], [587, 0.1], [784, 0.15]]) {
        const o = osc(ctx, "sine", f * 0.75, t + d, t + 1.4); o.frequency.exponentialRampToValueAtTime(f, t + d + 0.9);
        const g = env(ctx, t + d, 0.4, 0.07 * s, 0.4, 0.5);
        o.connect(g); g.connect(out);
      }
      const n = noise(ctx); const bp = filt(ctx, "bandpass", 600, 1.2);
      bp.frequency.exponentialRampToValueAtTime(2400, t + 1.0);
      const ng = env(ctx, t, 0.5, 0.18 * s, 0.4, 0.4);
      n.connect(bp); bp.connect(ng); ng.connect(out); n.start(t); n.stop(t + 1.4);
      return 1.4;
    },
    land(ctx, out, t, s) {
      const n = noise(ctx); const bp = filt(ctx, "bandpass", 1800, 1);
      bp.frequency.setValueAtTime(2200, t); bp.frequency.exponentialRampToValueAtTime(400, t + 0.5);
      const g = env(ctx, t, 0.08, 0.18 * s, 0.25, 0.25);
      n.connect(bp); bp.connect(g); g.connect(out); n.start(t); n.stop(t + 0.7);
      return 0.7;
    },
    // A metallic rack: two short clacks with a resonant ping.
    equip(ctx, out, t, s) {
      for (const d of [0, 0.09]) {
        const n = noise(ctx); const bp = filt(ctx, "bandpass", 3200 + d * 9000, 7);
        const g = env(ctx, t + d, 0.001, 0.4 * s, 0.025, 0.05);
        n.connect(bp); bp.connect(g); g.connect(out); n.start(t + d); n.stop(t + d + 0.1);
        const p = osc(ctx, "triangle", 2100 + d * 2000, t + d, t + d + 0.2);
        const pg = env(ctx, t + d, 0.001, 0.08 * s, 0.05, 0.12);
        p.connect(pg); pg.connect(out);
      }
      return 0.35;
    },
    // The aura switching on: a glittering arpeggio.
    aura(ctx, out, t, s) {
      [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => {
        const tt = t + i * 0.045;
        const o = osc(ctx, "triangle", f, tt, tt + 0.5);
        const g = env(ctx, tt, 0.004, 0.09 * s, 0.15, 0.3);
        o.connect(g); g.connect(out);
      });
      return 0.8;
    },
    click(ctx, out, t, s) {
      const o = osc(ctx, "square", 1500, t, t + 0.04);
      const g = env(ctx, t, 0.001, 0.08 * s, 0.015, 0.02);
      o.connect(g); g.connect(out);
      return 0.06;
    },
  };

  // play(name, { at, volume, dur }) — `at` is a world position (omit for "in your head").
  function play(name, opts = {}) {
    const bus = ctxOf();
    const recipe = recipes[name];
    if (!bus || !recipe || live >= MAX_LIVE) return false;
    const out = strip(bus, opts.at || null, opts.volume == null ? 1 : opts.volume);
    if (!out) return false;
    live++;
    let len = 0.5;
    try { len = recipe(bus.ctx, out, bus.ctx.currentTime + 0.005, 1, opts.dur) || 0.5; }
    catch (err) { console.warn("[cmd] sfx failed", name, err); }
    setTimeout(() => { live = Math.max(0, live - 1); try { out.disconnect(); } catch { /* gone */ } }, len * 1000 + 400);
    return true;
  }

  return { play, names: Object.keys(recipes) };
}
