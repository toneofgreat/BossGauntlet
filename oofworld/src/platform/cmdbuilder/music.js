// src/platform/cmdbuilder/music.js — the CMD String Builder's four music modes: Jazz,
// Pop, Insane Rock and Chill Vibes. Every note is synthesized and every song is COMPOSED
// live from a seed — key, tempo, form, progressions, the head melody, the solos, the
// riffs and the drum fills — so it never loops a fixed track. When a song ends the next
// one is written (new key, new tempo, new tune). No audio files (ARCHITECTURE §2), no
// borrowed melodies: everything below is generated from music theory, not transcribed.
//
// Routing: every voice goes through this mode's own small mix (bus -> filter ->
// compressor) into the ENGINE's music bus (audio.getBus().music), so the player's music
// volume, master volume and mute apply exactly as they do to Place music. The engine's own
// track is stopped by the runtime while CMD music plays, so the two never fight.

import { rng } from "./config.js";

const LOOKAHEAD_S = 0.3;
const TICK_MS = 50;
const FADE_IN_S = 1.4;
const FADE_OUT_S = 0.9;

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

const Q = {
  maj: [0, 4, 7], min: [0, 3, 7], p5: [0, 7, 12],
  maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10], dom7: [0, 4, 7, 10], m7b5: [0, 3, 6, 10],
  alt: [0, 4, 10, 13, 15], maj9: [0, 4, 7, 11, 14], m9: [0, 3, 7, 10, 14], dom13: [0, 4, 10, 14, 21],
  m11: [0, 3, 7, 10, 14, 17], dom9: [0, 4, 7, 10, 14], add9: [0, 4, 7, 14], sus2: [0, 2, 7],
};
const SCALE = {
  maj: [0, 2, 4, 5, 7, 9, 11], min: [0, 2, 3, 5, 7, 8, 10], dor: [0, 2, 3, 5, 7, 9, 10],
  mix: [0, 2, 4, 5, 7, 9, 10], loc: [0, 1, 3, 5, 6, 8, 10], alt: [0, 1, 3, 4, 6, 8, 10],
  penta: [0, 2, 4, 7, 9], mpenta: [0, 3, 5, 7, 10], blues: [0, 3, 5, 6, 7, 10],
  hmin: [0, 2, 3, 5, 7, 8, 11], phr: [0, 1, 3, 5, 7, 8, 10],
};
function scaleFor(q) {
  if (q === "m7" || q === "m9" || q === "m11" || q === "min") return SCALE.dor;
  if (q === "dom7" || q === "dom9" || q === "dom13") return SCALE.mix;
  if (q === "m7b5") return SCALE.loc;
  if (q === "alt") return SCALE.alt;
  return SCALE.maj;
}
// Nearest midi note to `near` whose pitch class is in (root + set).
function nearestIn(root, set, near, dir = 0) {
  let best = near, bd = 1e9;
  for (let m = near - 12; m <= near + 12; m++) {
    const pc = ((m - root) % 12 + 12) % 12;
    if (!set.includes(pc)) continue;
    if (dir > 0 && m <= near) continue;
    if (dir < 0 && m >= near) continue;
    const d = Math.abs(m - near);
    if (d < bd) { bd = d; best = m; }
  }
  return best;
}
const pcs = (arr) => arr.map((x) => ((x % 12) + 12) % 12);
const pick = (r, arr) => arr[Math.floor(r() * arr.length) % arr.length];

// =====================================================================================
// The instrument rack. One per playing mode; every method schedules at an absolute time.
// =====================================================================================

function createRack(ctx, dest, verbDest) {
  const nodes = [];
  const keep = (n) => { nodes.push(n); return n; };
  const out = keep(ctx.createGain());
  out.gain.value = 0.0001;
  const tone = keep(ctx.createBiquadFilter());
  tone.type = "lowpass";
  tone.frequency.value = 18000;
  const comp = keep(ctx.createDynamicsCompressor());
  comp.threshold.value = -16;
  comp.ratio.value = 4;
  comp.attack.value = 0.006;
  comp.release.value = 0.18;
  out.connect(tone); tone.connect(comp); comp.connect(dest);
  const verb = keep(ctx.createGain());
  verb.gain.value = 0.55;
  verb.connect(verbDest || dest);

  // Echo for leads.
  const echoIn = keep(ctx.createGain());
  const echo = keep(ctx.createDelay(2));
  const echoFb = keep(ctx.createGain());
  const echoLp = keep(ctx.createBiquadFilter());
  echoLp.type = "lowpass"; echoLp.frequency.value = 2600;
  echoIn.connect(echo); echo.connect(echoLp); echoLp.connect(echoFb); echoFb.connect(echo);
  const echoOut = keep(ctx.createGain());
  echoOut.gain.value = 0.32;
  echoLp.connect(echoOut); echoOut.connect(out);
  echo.delayTime.value = 0.375; echoFb.gain.value = 0.32;

  let noiseBuf = null;
  function noise() {
    if (!noiseBuf) {
      const len = ctx.sampleRate * 2;
      noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf;
    s.loop = true;
    return s;
  }
  function shaper(amount) {
    const n = 2048, curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1;
      curve[i] = Math.tanh(x * amount) / Math.tanh(amount);
    }
    const ws = keep(ctx.createWaveShaper());
    ws.curve = curve;
    ws.oversample = "4x";
    return ws;
  }
  const panners = new Map();
  function panBus(p) {
    const key = Math.round(p * 10);
    if (panners.has(key)) return panners.get(key);
    let node;
    if (typeof ctx.createStereoPanner === "function") {
      node = keep(ctx.createStereoPanner());
      node.pan.value = clamp(p, -1, 1);
    } else node = keep(ctx.createGain());
    node.connect(out);
    panners.set(key, node);
    return node;
  }
  // A guitar amp: drive -> cabinet. `side` pans it.
  function amp(drive, side, level) {
    const input = keep(ctx.createGain());
    const pre = keep(ctx.createBiquadFilter());
    pre.type = "highpass"; pre.frequency.value = 110;
    const ws = shaper(drive);
    const cab1 = keep(ctx.createBiquadFilter());
    cab1.type = "lowpass"; cab1.frequency.value = 4200; cab1.Q.value = 0.9;
    const cab2 = keep(ctx.createBiquadFilter());
    cab2.type = "peaking"; cab2.frequency.value = 1600; cab2.gain.value = 4; cab2.Q.value = 1.2;
    const lvl = keep(ctx.createGain());
    lvl.gain.value = level;
    input.connect(pre); pre.connect(ws); ws.connect(cab1); cab1.connect(cab2); cab2.connect(lvl);
    lvl.connect(panBus(side));
    return input;
  }

  function envGain(t, a, peak, d, sus, hold, r) {
    const g = ctx.createGain();
    const p = Math.max(0.0002, peak);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(p, t + Math.max(0.002, a));
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, p * sus), t + a + d);
    g.gain.setValueAtTime(Math.max(0.0002, p * sus), t + Math.max(a + d, hold));
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(a + d, hold) + r);
    return { g, end: t + Math.max(a + d, hold) + r + 0.02 };
  }
  function osc(type, f, t, end, detune) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (detune) o.detune.setValueAtTime(detune, t);
    o.start(t); o.stop(end);
    return o;
  }
  const send = (node, amt) => { if (amt > 0) { const s = ctx.createGain(); s.gain.value = amt; node.connect(s); s.connect(verb); } };

  // ---- drums --------------------------------------------------------------------------
  const drumBus = panBus(0);
  function kick(t, v = 1, punch = 1) {
    const { g, end } = envGain(t, 0.002, 0.95 * v, 0.32, 0.01, 0, 0.12);
    const o = osc("sine", 150 * punch, t, end);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.13);
    o.connect(g); g.connect(drumBus);
    const c = envGain(t, 0.001, 0.25 * v * punch, 0.012, 0.01, 0, 0.01);
    const n = noise(); const hp = ctx.createBiquadFilter();
    hp.type = "highpass"; hp.frequency.value = 1800;
    n.connect(hp); hp.connect(c.g); c.g.connect(drumBus); n.start(t); n.stop(c.end);
  }
  function snare(t, v = 1, o2 = {}) {
    const decay = o2.decay || 0.17;
    const n = noise();
    const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = o2.hp || 900;
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = o2.lp || 9000;
    const e = envGain(t, 0.001, 0.55 * v, decay, 0.01, 0, 0.05);
    n.connect(hp); hp.connect(lp); lp.connect(e.g); e.g.connect(drumBus);
    send(e.g, o2.verb == null ? 0.25 : o2.verb);
    n.start(t); n.stop(e.end);
    const b = envGain(t, 0.001, 0.4 * v, 0.09, 0.01, 0, 0.04);
    const ob = osc("triangle", o2.tone || 195, t, b.end);
    ob.frequency.exponentialRampToValueAtTime((o2.tone || 195) * 0.8, t + 0.08);
    ob.connect(b.g); b.g.connect(drumBus);
  }
  function hat(t, v = 1, open = false, pan = 0.25) {
    const n = noise();
    const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 7200;
    const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 10500; bp.Q.value = 0.8;
    const e = envGain(t, 0.001, 0.22 * v, open ? 0.28 : 0.035, 0.01, 0, open ? 0.08 : 0.02);
    n.connect(hp); hp.connect(bp); bp.connect(e.g); e.g.connect(panBus(pan));
    n.start(t); n.stop(e.end);
  }
  const METAL = [205.3, 304.4, 369.6, 522.7, 540, 800];
  function cymbal(t, v, decay, hpF, pan) {
    const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 9500; bp.Q.value = 0.6;
    const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = hpF;
    const e = envGain(t, 0.001, v, decay, 0.01, 0, 0.1);
    for (const f of METAL) { const o = osc("square", f * 1.72, t, e.end); o.connect(bp); }
    bp.connect(hp); hp.connect(e.g); e.g.connect(panBus(pan));
    const n = noise(); const nhp = ctx.createBiquadFilter(); nhp.type = "highpass"; nhp.frequency.value = 6000;
    const ne = envGain(t, 0.001, v * 0.5, decay * 0.7, 0.01, 0, 0.1);
    n.connect(nhp); nhp.connect(ne.g); ne.g.connect(panBus(pan)); n.start(t); n.stop(ne.end);
    return e.g;
  }
  const ride = (t, v = 1) => cymbal(t, 0.07 * v, 0.9, 6500, 0.35);
  const crash = (t, v = 1) => { const g = cymbal(t, 0.16 * v, 1.9, 3800, -0.3); send(g, 0.3); };
  function clap(t, v = 1) {
    const n = noise();
    const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 1250; bp.Q.value = 1.1;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    for (const off of [0, 0.011, 0.022]) {
      g.gain.setValueAtTime(0.5 * v, t + off);
      g.gain.exponentialRampToValueAtTime(0.06 * v, t + off + 0.009);
    }
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    n.connect(bp); bp.connect(g); g.connect(drumBus); send(g, 0.35);
    n.start(t); n.stop(t + 0.26);
  }
  function rim(t, v = 1) {
    const e = envGain(t, 0.001, 0.28 * v, 0.03, 0.01, 0, 0.02);
    const o = osc("triangle", 1720, t, e.end); o.connect(e.g);
    const o2 = osc("square", 520, t, e.end); const g2 = ctx.createGain(); g2.gain.value = 0.3; o2.connect(g2); g2.connect(e.g);
    e.g.connect(panBus(-0.15));
  }
  function shaker(t, v = 1) {
    const n = noise();
    const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 6500; bp.Q.value = 1.4;
    const e = envGain(t, 0.018, 0.12 * v, 0.05, 0.01, 0, 0.03);
    n.connect(bp); bp.connect(e.g); e.g.connect(panBus(0.45)); n.start(t); n.stop(e.end);
  }
  function brush(t, v = 1, len = 0.18) {
    const n = noise();
    const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 3200; bp.Q.value = 0.7;
    const e = envGain(t, len * 0.4, 0.16 * v, len * 0.6, 0.01, 0, 0.05);
    n.connect(bp); bp.connect(e.g); e.g.connect(panBus(-0.1)); n.start(t); n.stop(e.end);
  }
  function tom(t, v, f) {
    const e = envGain(t, 0.002, 0.6 * v, 0.32, 0.01, 0, 0.1);
    const o = osc("sine", f, t, e.end);
    o.frequency.exponentialRampToValueAtTime(f * 0.62, t + 0.3);
    o.connect(e.g); e.g.connect(drumBus); send(e.g, 0.2);
  }

  // ---- bass ---------------------------------------------------------------------------
  function upright(t, m, dur, v = 1) {
    const f = mtof(m);
    const e = envGain(t, 0.006, 0.5 * v, 0.22, 0.35, dur * 0.85, 0.09);
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass";
    lp.frequency.setValueAtTime(1100, t); lp.frequency.exponentialRampToValueAtTime(380, t + 0.25);
    const o1 = osc("triangle", f * 1.012, t, e.end); o1.frequency.exponentialRampToValueAtTime(f, t + 0.04);
    const o2 = osc("sine", f, t, e.end);
    o1.connect(lp); o2.connect(lp); lp.connect(e.g); e.g.connect(panBus(-0.05));
  }
  function synthBass(t, m, dur, v = 1) {
    const f = mtof(m);
    const e = envGain(t, 0.004, 0.4 * v, 0.12, 0.6, dur * 0.9, 0.05);
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.Q.value = 5;
    lp.frequency.setValueAtTime(2400, t); lp.frequency.exponentialRampToValueAtTime(320, t + 0.16);
    osc("sawtooth", f, t, e.end).connect(lp);
    osc("square", f / 2, t, e.end).connect(lp);
    lp.connect(e.g); e.g.connect(panBus(0));
  }
  let bassAmp = null;
  function rockBass(t, m, dur, v = 1) {
    if (!bassAmp) bassAmp = amp(2.2, 0, 0.55);
    const f = mtof(m);
    const e = envGain(t, 0.003, 0.55 * v, 0.1, 0.7, dur * 0.92, 0.04);
    osc("sawtooth", f, t, e.end).connect(e.g);
    osc("square", f, t, e.end, 4).connect(e.g);
    e.g.connect(bassAmp);
  }
  function sub(t, m, dur, v = 1, glideFrom = null) {
    const f = mtof(m);
    const e = envGain(t, 0.012, 0.55 * v, 0.2, 0.75, dur * 0.95, 0.12);
    const o = osc("sine", glideFrom ? mtof(glideFrom) : f, t, e.end);
    if (glideFrom) o.frequency.exponentialRampToValueAtTime(f, t + 0.09);
    o.connect(e.g);
    const o2 = osc("triangle", f * 2, t, e.end); const g2 = ctx.createGain(); g2.gain.value = 0.12; o2.connect(g2); g2.connect(e.g);
    e.g.connect(panBus(0));
  }

  // ---- keys / pads --------------------------------------------------------------------
  // Electric piano by FM: a sine carrier, a 1:1 modulator for the body and a 14:1 one for
  // the tine's "ping", both indices decaying — the classic tine-piano recipe.
  function epiano(t, m, dur, v = 1, pan = 0, wobble = 0) {
    const f = mtof(m);
    const e = envGain(t, 0.003, 0.2 * v, 1.1, 0.22, dur, 0.35);
    const car = osc("sine", f, t, e.end);
    const mod = osc("sine", f, t, e.end);
    const mg = ctx.createGain();
    mg.gain.setValueAtTime(f * 2.2 * v, t); mg.gain.exponentialRampToValueAtTime(f * 0.25 + 1, t + 0.9);
    mod.connect(mg); mg.connect(car.frequency);
    const tine = osc("sine", f * 14, t, t + 0.12);
    const tg = ctx.createGain();
    tg.gain.setValueAtTime(f * 1.4, t); tg.gain.exponentialRampToValueAtTime(1, t + 0.08);
    tine.connect(tg); tg.connect(car.frequency);
    if (wobble) {
      const lfo = osc("sine", 0.7 + (m % 3) * 0.13, t, e.end);
      const lg = ctx.createGain(); lg.gain.value = wobble;
      lfo.connect(lg); lg.connect(car.detune);
    }
    car.connect(e.g); e.g.connect(panBus(pan)); send(e.g, 0.25);
  }
  function chordWith(fn, t, notes, dur, v, spreadS = 0.012, extra = 0) {
    notes.forEach((m, i) => fn(t + i * spreadS, m, dur, v * (1 - i * 0.05), (i - notes.length / 2) * 0.18, extra));
  }
  function pad(t, notes, dur, v = 1, cut = 1400) {
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = cut; lp.Q.value = 0.6;
    const e = envGain(t, Math.min(0.7, dur * 0.3), 0.06 * v, 0.4, 0.85, dur, Math.min(1.2, dur * 0.4));
    for (const m of notes) {
      osc("sawtooth", mtof(m), t, e.end, -7).connect(lp);
      osc("sawtooth", mtof(m), t, e.end, 7).connect(lp);
    }
    lp.connect(e.g); e.g.connect(panBus(0)); send(e.g, 0.5);
  }
  function supersaw(t, notes, dur, v = 1) {
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.Q.value = 1.5;
    lp.frequency.setValueAtTime(5200, t); lp.frequency.exponentialRampToValueAtTime(1500, t + Math.max(0.12, dur));
    const e = envGain(t, 0.005, 0.055 * v, 0.15, 0.55, dur, 0.12);
    for (const m of notes) for (const dt of [-14, 0, 14]) osc("sawtooth", mtof(m), t, e.end, dt).connect(lp);
    lp.connect(e.g); e.g.connect(panBus(0)); send(e.g, 0.3);
  }
  function pluck(t, m, dur, v = 1, pan = 0) {
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.Q.value = 3;
    lp.frequency.setValueAtTime(5000, t); lp.frequency.exponentialRampToValueAtTime(500, t + 0.2);
    const e = envGain(t, 0.002, 0.16 * v, 0.22, 0.05, 0, 0.1);
    osc("square", mtof(m), t, e.end).connect(lp);
    lp.connect(e.g); e.g.connect(panBus(pan)); e.g.connect(echoIn);
  }
  function choir(t, notes, dur, v = 1) {
    const f1 = ctx.createBiquadFilter(); f1.type = "bandpass"; f1.frequency.value = 720; f1.Q.value = 3;
    const f2 = ctx.createBiquadFilter(); f2.type = "bandpass"; f2.frequency.value = 1180; f2.Q.value = 4;
    const e = envGain(t, 0.4, 0.18 * v, 0.3, 0.9, dur, 0.6);
    for (const m of notes) { const o = osc("sawtooth", mtof(m), t, e.end, (m % 2 ? 9 : -9)); o.connect(f1); o.connect(f2); }
    f1.connect(e.g); f2.connect(e.g); e.g.connect(panBus(0)); send(e.g, 0.6);
  }

  // ---- leads --------------------------------------------------------------------------
  // A saxophone: a sawtooth through two vocal-tract formants, a scoop into the pitch, a
  // delayed vibrato, and a little breath noise.
  function sax(t, m, dur, v = 1, o2 = {}) {
    const f = mtof(m);
    const e = envGain(t, 0.035, 0.26 * v, 0.08, 0.8, dur * 0.95, 0.07);
    const o = osc("sawtooth", f, t, e.end);
    o.detune.setValueAtTime(o2.scoop === false ? 0 : -70, t);
    o.detune.linearRampToValueAtTime(0, t + 0.05);
    if (dur > 0.28) {
      const lfo = osc("sine", 5.4, t + 0.16, e.end);
      const lg = ctx.createGain();
      lg.gain.setValueAtTime(0, t + 0.16); lg.gain.linearRampToValueAtTime(22, t + 0.45);
      lfo.connect(lg); lg.connect(o.detune);
    }
    const f1 = ctx.createBiquadFilter(); f1.type = "bandpass"; f1.frequency.value = 620; f1.Q.value = 2.2;
    const f2 = ctx.createBiquadFilter(); f2.type = "bandpass"; f2.frequency.value = 1450; f2.Q.value = 3.5;
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 3400;
    o.connect(f1); o.connect(f2); o.connect(lp);
    const lpg = ctx.createGain(); lpg.gain.value = 0.35; lp.connect(lpg);
    f1.connect(e.g); f2.connect(e.g); lpg.connect(e.g);
    const n = noise(); const nb = ctx.createBiquadFilter(); nb.type = "bandpass"; nb.frequency.value = 1900; nb.Q.value = 1.5;
    const ng = envGain(t, 0.02, 0.025 * v, 0.1, 0.5, dur, 0.05);
    n.connect(nb); nb.connect(ng.g); ng.g.connect(e.g); n.start(t); n.stop(ng.end);
    e.g.connect(panBus(0.12)); send(e.g, 0.35);
  }
  function popLead(t, m, dur, v = 1) {
    const f = mtof(m);
    const e = envGain(t, 0.006, 0.12 * v, 0.1, 0.65, dur * 0.9, 0.08);
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 3200; lp.Q.value = 2;
    osc("square", f, t, e.end).connect(lp);
    osc("sawtooth", f * 2, t, e.end, 6).connect(lp);
    lp.connect(e.g); e.g.connect(panBus(0)); e.g.connect(echoIn); send(e.g, 0.2);
  }
  let leadAmp = null;
  function guitarLead(t, m, dur, v = 1, bend = 0) {
    if (!leadAmp) leadAmp = amp(9, 0.1, 0.32);
    const f = mtof(m);
    const e = envGain(t, 0.004, 0.32 * v, 0.1, 0.8, dur * 0.97, 0.06);
    const o = osc("sawtooth", f, t, e.end);
    const o2 = osc("square", f, t, e.end, 7);
    if (bend) {
      o.detune.setValueAtTime(-bend * 100, t); o.detune.linearRampToValueAtTime(0, t + Math.min(0.12, dur * 0.5));
      o2.detune.setValueAtTime(-bend * 100 + 7, t); o2.detune.linearRampToValueAtTime(7, t + Math.min(0.12, dur * 0.5));
    }
    if (dur > 0.2) {
      const lfo = osc("sine", 6.2, t + 0.1, e.end);
      const lg = ctx.createGain(); lg.gain.setValueAtTime(0, t + 0.1); lg.gain.linearRampToValueAtTime(35, t + 0.3);
      lfo.connect(lg); lg.connect(o.detune); lg.connect(o2.detune);
    }
    o.connect(e.g); o2.connect(e.g); e.g.connect(leadAmp); e.g.connect(echoIn);
  }
  let rhythmL = null, rhythmR = null;
  function power(t, m, dur, v = 1, mute = false) {
    if (!rhythmL) { rhythmL = amp(14, -0.65, 0.2); rhythmR = amp(14, 0.65, 0.2); }
    const notes = [m, m + 7, m + 12];
    for (const [busNode, det] of [[rhythmL, -6], [rhythmR, 5]]) {
      const e = mute
        ? envGain(t, 0.002, 0.5 * v, 0.09, 0.12, 0, 0.05)
        : envGain(t, 0.003, 0.45 * v, 0.2, 0.75, dur * 0.95, 0.08);
      let tail = e.g;
      if (mute) {
        const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 1300;
        lp.connect(e.g); tail = lp;
      }
      for (const n of notes) osc("sawtooth", mtof(n), t, e.end, det).connect(tail);
      e.g.connect(busNode);
    }
  }
  function vibes(t, m, dur, v = 1, pan = 0) {
    const f = mtof(m);
    const e = envGain(t, 0.002, 0.16 * v, 1.6, 0.01, 0, 0.3);
    const o = osc("sine", f, t, e.end);
    const o4 = osc("sine", f * 4, t, t + 0.3); const g4 = ctx.createGain();
    g4.gain.setValueAtTime(0.25, t); g4.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    o4.connect(g4); g4.connect(e.g);
    const trem = ctx.createGain(); trem.gain.value = 1;
    const lfo = osc("sine", 5.2, t, e.end); const lg = ctx.createGain(); lg.gain.value = 0.3;
    lfo.connect(lg); lg.connect(trem.gain);
    o.connect(trem); trem.connect(e.g); e.g.connect(panBus(pan)); e.g.connect(echoIn); send(e.g, 0.45);
  }
  function flute(t, m, dur, v = 1) {
    const f = mtof(m);
    const e = envGain(t, 0.07, 0.14 * v, 0.1, 0.85, dur, 0.12);
    const o = osc("sine", f, t, e.end);
    const o2 = osc("triangle", f * 2, t, e.end); const g2 = ctx.createGain(); g2.gain.value = 0.12; o2.connect(g2); g2.connect(e.g);
    if (dur > 0.3) {
      const lfo = osc("sine", 4.8, t + 0.2, e.end); const lg = ctx.createGain();
      lg.gain.setValueAtTime(0, t + 0.2); lg.gain.linearRampToValueAtTime(14, t + 0.5);
      lfo.connect(lg); lg.connect(o.detune);
    }
    const n = noise(); const nb = ctx.createBiquadFilter(); nb.type = "bandpass"; nb.frequency.value = f * 2; nb.Q.value = 2;
    const ng = envGain(t, 0.05, 0.03 * v, 0.1, 0.6, dur, 0.1);
    n.connect(nb); nb.connect(ng.g); ng.g.connect(e.g); n.start(t); n.stop(ng.end);
    o.connect(e.g); e.g.connect(panBus(-0.1)); e.g.connect(echoIn); send(e.g, 0.5);
  }
  function riser(t, dur, v = 1) {
    const n = noise();
    const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.Q.value = 2.5;
    bp.frequency.setValueAtTime(400, t); bp.frequency.exponentialRampToValueAtTime(9000, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.16 * v, t + dur); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.05);
    n.connect(bp); bp.connect(g); g.connect(panBus(0)); send(g, 0.4);
    n.start(t); n.stop(t + dur + 0.1);
  }
  // Vinyl: a quiet hiss bed plus sparse crackles, a looping 4 s buffer made once.
  let vinyl = null;
  function startVinyl(t) {
    if (vinyl) return;
    const len = ctx.sampleRate * 4;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      d[i] = (Math.random() * 2 - 1) * 0.012;
      if (Math.random() < 0.0006) { const amp2 = 0.25 + Math.random() * 0.5; for (let k = 0; k < 40 && i + k < len; k++) d[i + k] += amp2 * Math.exp(-k / 6) * (k % 2 ? -1 : 1); }
    }
    const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true;
    const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 900;
    const g = keep(ctx.createGain()); g.gain.value = 0.5;
    s.connect(hp); hp.connect(g); g.connect(out);
    s.start(t);
    vinyl = s; keep(s);
  }

  function setEcho(sec, fb) { echo.delayTime.value = sec; echoFb.gain.value = fb; }

  function dispose() {
    for (const n of nodes) {
      try { if (typeof n.stop === "function") n.stop(); } catch { /* not started */ }
      try { n.disconnect(); } catch { /* gone */ }
    }
  }

  return {
    out, tone, comp, setEcho, startVinyl, dispose,
    kick, snare, hat, ride, crash, clap, rim, shaker, brush, tom,
    upright, synthBass, rockBass, sub,
    epiano, chordWith, pad, supersaw, pluck, choir,
    sax, popLead, guitarLead, power, vibes, flute, riser,
  };
}

// =====================================================================================
// Composers. Each returns { bpm, swing, bars: [Bar] } for one whole song, where
// Bar = { section, chord: {root, q}, chord2?, energy, fill, events: fn(step16, t, sp) }.
// The sequencer walks the bars, and asks for a new song when it runs out.
// =====================================================================================

// A melodic line over a list of half-bar chords, as [{at (beats), dur, m, v}].
function improvise(r, chords, beatsPer, start, opts) {
  const out = [];
  let m = start;
  const total = chords.length * beatsPer;
  let b = 0;
  while (b < total) {
    const ch = chords[Math.min(chords.length - 1, Math.floor(b / beatsPer))];
    const tones = pcs(Q[ch.q] || Q.maj7);
    const scale = opts.scale ? opts.scale(ch) : scaleFor(ch.q);
    if (r() < opts.rest) { b += pick(r, opts.restLens); continue; }
    const len = pick(r, opts.lens);
    const strong = Math.abs(b - Math.round(b)) < 1e-6;
    const set = strong && r() < 0.7 ? tones : scale;
    const step = r() < 0.5 ? 1 : -1;
    let next = nearestIn(ch.root, set, m + (r() < opts.leap ? step * (3 + Math.floor(r() * 4)) : step), r() < 0.5 ? step : 0);
    if (next < opts.lo) next += 12;
    if (next > opts.hi) next -= 12;
    m = next;
    out.push({ at: b, dur: Math.min(len, total - b), m, v: 0.75 + r() * 0.25 });
    b += len;
  }
  return out;
}

function chordTones(root, q, low, count) {
  const iv = Q[q] || Q.maj7;
  const out = [];
  for (const i of iv) {
    let m = root + i;
    while (m < low) m += 12;
    while (m > low + 14) m -= 12;
    out.push(m);
    if (out.length >= count) break;
  }
  return out.sort((a, b) => a - b);
}

// ---- JAZZ ----------------------------------------------------------------------------
function jazzSong(r) {
  const key = 48 + pick(r, [5, 10, 3, 0, 7, 8]); // F Bb Eb C G Ab (as C3 + n)
  const bpm = 128 + Math.floor(r() * 40);
  const forms = [
    [[2, "m7"], [7, "dom7"], [0, "maj7"], [9, "alt"], [2, "m7"], [7, "dom7"], [4, "m7"], [9, "dom7"]],
    [[0, "maj7"], [9, "m7"], [2, "m7"], [7, "dom7"], [4, "m7"], [9, "dom7"], [2, "m7"], [7, "dom7"]],
    [[4, "m7b5"], [9, "alt"], [2, "m7"], [7, "dom7"], [0, "maj7"], [5, "dom9"], [4, "m7"], [9, "alt"]],
    [[0, "dom7"], [5, "dom7"], [0, "dom7"], [0, "dom7"], [5, "dom7"], [5, "dom7"], [0, "dom7"], [9, "alt"],
      [2, "m7"], [7, "dom7"], [0, "dom7"], [7, "alt"]],
  ];
  const bridge = [[5, "maj7"], [5, "m7"], [4, "m7"], [9, "dom7"], [2, "m7"], [2, "m7"], [7, "dom7"], [7, "alt"]];
  const A = pick(r, forms);
  const toBars = (form, section, energy, solo) => form.map(([d, q]) => ({ section, chord: { root: key + d, q }, energy, solo }));
  // The head: one composed melody, replayed every time the A section comes round — that is
  // what makes it a TUNE rather than noodling.
  const headChords = A.flatMap(([d, q]) => [{ root: key + d, q }, { root: key + d, q }]);
  const head = improvise(r, headChords, 2, key + 19, {
    rest: 0.16, restLens: [0.5, 1, 1.5], lens: [0.5, 0.5, 1, 1, 1.5, 2], leap: 0.2, lo: key + 10, hi: key + 26,
  });
  const bars = [];
  bars.push(...toBars(A.slice(-4), "intro", 0.35, false));
  bars.push(...toBars(A, "head", 0.7, false), ...toBars(A, "head", 0.75, false));
  bars.push(...toBars(bridge, "bridge", 0.8, false));
  bars.push(...toBars(A, "head", 0.75, false));
  const choruses = 2 + Math.floor(r() * 2);
  for (let i = 0; i < choruses; i++) bars.push(...toBars(A, "solo", 0.85 + i * 0.05, true));
  // Trading fours: four bars of sax, four of drums.
  const trade = toBars(A, "trade", 0.9, true);
  trade.forEach((b, i) => { b.drumSolo = Math.floor(i / 4) % 2 === 1; });
  bars.push(...trade);
  bars.push(...toBars(A, "head", 0.8, false));
  bars.push({ section: "ending", chord: { root: key, q: "maj9" }, energy: 0.6, solo: false, ending: true });
  bars.push({ section: "ending", chord: { root: key, q: "maj9" }, energy: 0.3, solo: false, ending: true, last: true });
  bars.forEach((b, i) => { b.next = bars[i + 1] ? bars[i + 1].chord : b.chord; b.fill = (i + 1) % 8 === 0; });
  return { genre: "jazz", bpm, swing: 0.64, key, bars, head, barIndexInA: (i) => i, A };
}

function jazzBar(R, song, bar, idx, t0, spb, r, st) {
  const sw = song.swing;
  const at = (beat, sub8 = 0) => t0 + (beat + (sub8 ? sw : 0)) * spb;
  const ch = bar.chord;
  const e = bar.energy;
  if (bar.ending) {
    R.upright(t0, nearestIn(ch.root, [0], 36), spb * 3.5, 0.9);
    R.chordWith(R.epiano, t0, chordTones(ch.root, ch.q, 55, 5), spb * 4, 0.8);
    R.ride(t0, 1.2); R.crash(t0, bar.last ? 1 : 0.5);
    if (bar.last) R.kick(t0, 0.9);
    return;
  }
  // Drums: the ride's "ding, ding-a-ding", hi-hat on 2 and 4, feathered kick, brush or
  // snare comping on the swung upbeats.
  if (!bar.drumSolo) {
    for (let b = 0; b < 4; b++) {
      R.ride(at(b), b % 2 ? 0.85 : 1);
      if (b % 2 === 1) { R.ride(at(b, 1), 0.6); R.hat(at(b), 0.5, false, 0.3); }
      R.kick(at(b), 0.16, 0.8);
      if (r() < 0.22 * e) R.snare(at(b, 1), 0.22, { decay: 0.08, verb: 0.15 });
      if (bar.section === "intro") R.brush(at(b), 0.6, spb * 0.8);
    }
    if (r() < 0.25 * e) R.kick(at(3, 1), 0.55);
  } else {
    // Drum solo bar: toms and snare in triplets.
    for (let b = 0; b < 4; b++) {
      for (let k = 0; k < 3; k++) {
        const tt = t0 + (b + k / 3) * spb;
        const roll = r();
        if (roll < 0.35) R.snare(tt, 0.35 + r() * 0.4, { decay: 0.1 });
        else if (roll < 0.6) R.tom(tt, 0.6, pick(r, [110, 140, 180]));
        else if (roll < 0.7) R.kick(tt, 0.7);
      }
      R.hat(at(b), 0.4, false, 0.3);
    }
    if (r() < 0.6) R.crash(at(3, 1), 0.6);
  }
  if (bar.fill && !bar.drumSolo) {
    R.snare(at(3), 0.4, { decay: 0.1 }); R.snare(at(3, 1), 0.55, { decay: 0.1 }); R.tom(at(3, 1) + spb * 0.2, 0.5, 130);
  }
  // Walking bass: root on 1, chord or scale tones on 2-3, a chromatic approach on 4.
  if (!bar.drumSolo || r() < 0.9) {
    const nextRoot = nearestIn(bar.next.root, [0], st.bass);
    let m = nearestIn(ch.root, [0], st.bass);
    if (m < 31) m += 12; if (m > 45) m -= 12;
    const line = [m];
    const tones = pcs(Q[ch.q] || Q.maj7);
    for (let b = 1; b < 3; b++) {
      const dir = nextRoot > line[b - 1] ? 1 : -1;
      line.push(nearestIn(ch.root, r() < 0.6 ? tones : scaleFor(ch.q), line[b - 1] + dir * 2, dir));
    }
    line.push(nextRoot + (line[2] > nextRoot ? 1 : -1));
    line.forEach((n, b) => R.upright(at(b), clamp(n, 28, 48), spb * 0.92, 0.85 + (b === 0 ? 0.15 : 0)));
    st.bass = line[3];
  }
  // Comping: rootless voicings on the Charleston (1, and-of-2) or an anticipation.
  if (bar.section !== "intro" || idx % 2 === 0) {
    const v = chordTones(ch.root, ch.q === "maj7" ? "maj9" : ch.q === "m7" ? "m9" : ch.q === "dom7" ? "dom13" : ch.q, 53, 4).slice(1);
    const rhythm = pick(r, [[[0, 0, 0.9], [1, 1, 0.5]], [[1, 1, 0.8], [3, 0, 0.5]], [[0, 0, 1.2]], [[2, 1, 0.6], [3, 1, 0.4]]]);
    for (const [b, s8, d] of rhythm) R.chordWith(R.epiano, at(b, s8), v, spb * d, 0.55 + 0.25 * e);
  }
  // The horn: the head as written, or an improvised solo.
  if (bar.section === "head") {
    const pos = (st.aBar % song.A.length) * 4;
    for (const n of song.head) {
      if (n.at < pos || n.at >= pos + 4) continue;
      const swOff = Math.abs((n.at % 1) - 0.5) < 1e-6 ? sw - 0.5 : 0;
      R.sax(t0 + (n.at - pos + swOff) * spb, n.m, n.dur * spb * 0.95, n.v);
    }
    st.aBar++;
  } else if (bar.section === "bridge" || (bar.solo && !bar.drumSolo)) {
    if (bar.section === "bridge") st.aBar = 0;
    const line = improvise(r, [ch, ch], 2, st.lead, {
      rest: bar.section === "bridge" ? 0.25 : 0.12, restLens: [0.5, 1], lens: bar.solo ? [0.5, 0.5, 0.5, 1, 1 / 3] : [0.5, 1, 1, 1.5],
      leap: 0.15, lo: song.key + 10, hi: song.key + 31,
    });
    for (const n of line) {
      const frac = n.at % 1;
      const swOff = Math.abs(frac - 0.5) < 1e-6 ? sw - 0.5 : 0;
      R.sax(t0 + (n.at + swOff) * spb, n.m, Math.max(0.12, n.dur * spb * 0.92), n.v * (0.8 + 0.2 * e));
      st.lead = n.m;
    }
  } else st.aBar = 0;
}

// ---- POP -----------------------------------------------------------------------------
function popSong(r) {
  const key = 57 + pick(r, [0, 2, 3, 5, 7, -2, -4]);
  const bpm = 112 + Math.floor(r() * 14);
  const progs = [
    [[0, "maj"], [7, "maj"], [9, "min"], [5, "maj"]],
    [[9, "min"], [5, "maj"], [0, "maj"], [7, "maj"]],
    [[0, "maj"], [9, "min"], [5, "maj"], [7, "maj"]],
    [[5, "maj"], [0, "maj"], [7, "maj"], [9, "min"]],
    [[0, "add9"], [4, "min"], [9, "min"], [5, "maj"]],
  ];
  const verse = pick(r, progs);
  let chorus = pick(r, progs);
  if (chorus === verse) chorus = progs[(progs.indexOf(verse) + 1) % progs.length];
  // The hook: a two-bar rhythm and contour, invented once, sung four times per chorus.
  const rhythms = [
    [0, 0.5, 1, 1.75, 2.5, 3, 4, 4.5, 5, 5.75, 6.5],
    [0, 0.75, 1.5, 2, 3, 4, 4.75, 5.5, 6, 7],
    [0.5, 1, 1.5, 2.5, 3, 4.5, 5, 5.5, 6.5],
  ];
  const hookR = pick(r, rhythms);
  const contour = hookR.map((_, i) => (i === 0 ? 0 : Math.round((r() - 0.45) * 3)));
  const verseR = pick(r, rhythms).map((x) => x);
  const verseC = verseR.map((_, i) => (i === 0 ? 0 : Math.round((r() - 0.5) * 2)));
  const bars = [];
  const mk = (prog, section, n, energy, extra = {}) => {
    for (let i = 0; i < n; i++) {
      const [d, q] = prog[i % prog.length];
      bars.push({ section, chord: { root: key + d, q }, energy, idx: i, n, ...extra });
    }
  };
  mk(chorus, "intro", 4, 0.35);
  mk(verse, "verse", 8, 0.55);
  mk(verse, "pre", 4, 0.7);
  mk(chorus, "chorus", 8, 1);
  mk(verse, "verse", 8, 0.6);
  mk(verse, "pre", 4, 0.75);
  mk(chorus, "chorus", 8, 1);
  mk([[5, "maj"], [7, "maj"], [4, "min"], [9, "min"]], "bridge", 8, 0.5);
  mk(verse, "pre", 4, 0.8);
  // The truck-driver key change: the last chorus goes up a step.
  const up = pick(r, [1, 2]);
  mk(chorus.map(([d, q]) => [d + up, q]), "chorus", 8, 1.1, { lift: up });
  mk(chorus.map(([d, q]) => [d + up, q]), "outro", 4, 0.5, { lift: up });
  return { genre: "pop", bpm, swing: 0.5, key, bars, hookR, contour, verseR, verseC };
}

function realize(root, startDeg, contour, scale) {
  let deg = startDeg;
  return contour.map((c) => { deg += c; const oct = Math.floor(deg / scale.length); const s = ((deg % scale.length) + scale.length) % scale.length; return root + scale[s] + oct * 12; });
}

function popBar(R, song, bar, idx, t0, spb, r, st) {
  const ch = bar.chord;
  const e = bar.energy;
  const at = (b) => t0 + b * spb;
  const triad = chordTones(ch.root, ch.q, 60, 3);
  const sec = bar.section;
  R.tone.frequency.setTargetAtTime(sec === "intro" ? 1400 : sec === "bridge" ? 5200 : 18000, t0, 0.4);
  // Drums.
  if (sec !== "bridge" || bar.idx >= 4) {
    for (let b = 0; b < 4; b++) {
      if (sec !== "intro" || b % 2 === 0) R.kick(at(b), sec === "verse" ? 0.8 : 1);
      if (b % 2 === 1) (sec === "verse" ? R.rim : R.clap)(at(b), 0.9);
      R.hat(at(b + 0.5), sec === "chorus" ? 0.8 : 0.5, sec === "chorus", 0.3);
      if (sec === "chorus" || sec === "pre") { R.hat(at(b + 0.25), 0.25); R.hat(at(b + 0.75), 0.3); }
    }
  } else if (bar.idx < 4) {
    R.kick(at(0), 0.7); R.clap(at(2), 0.6);
  }
  if (sec === "chorus" && bar.idx === 0) R.crash(at(0), 1);
  if (sec === "pre" && bar.idx === bar.n - 1) {
    for (let k = 0; k < 8; k++) R.snare(at(2 + k * 0.25), 0.2 + k * 0.08, { decay: 0.08, verb: 0.1 });
    R.riser(at(0), spb * 4, 1);
  }
  // Bass: octave-pumping eighths, ducked a little after every kick.
  const bassRoot = nearestIn(ch.root, [0], 40);
  for (let k = 0; k < 8; k++) {
    if (sec === "intro" && k % 2) continue;
    R.synthBass(at(k * 0.5), bassRoot + (k % 2 && sec === "chorus" ? 12 : 0), spb * 0.42, k % 2 ? 0.75 : 1);
  }
  // Harmony.
  if (sec === "chorus" || sec === "outro") {
    for (let k = 0; k < 4; k++) R.supersaw(at(k + 0.5), triad.concat([triad[0] + 12]), spb * 0.4, e);
    R.choir(at(0), triad.map((m) => m - 12), spb * 3.8, 0.8);
  } else if (sec === "bridge") {
    R.pad(at(0), triad, spb * 4, 1, 1800);
    R.chordWith(R.epiano, at(0), triad, spb * 2, 0.6);
  } else {
    const arp = [triad[0], triad[1], triad[2], triad[1], triad[0] + 12, triad[2], triad[1], triad[2] - 12];
    for (let k = 0; k < 16; k++) if (sec !== "intro" || k % 2 === 0) R.pluck(at(k * 0.25), arp[k % arp.length], spb * 0.2, sec === "pre" ? 0.9 : 0.7, k % 2 ? 0.3 : -0.3);
    if (sec === "pre") R.pad(at(0), triad, spb * 4, 0.9, 2400);
  }
  // Melody: the hook in choruses, the verse tune in verses.
  const scale = SCALE.maj;
  const keyRoot = song.key + (bar.lift || 0) + 12;
  if (sec === "chorus") {
    const half = bar.idx % 2;
    const notes = realize(keyRoot, (bar.idx % 4 === 2 ? 2 : 4), song.contour, scale);
    song.hookR.forEach((b, i) => {
      const beat = b - half * 4;
      if (beat < 0 || beat >= 4) return;
      const last = bar.idx === bar.n - 1 && i === song.hookR.length - 1;
      R.popLead(at(beat), last ? keyRoot : notes[i], spb * (last ? 1.8 : 0.45), 1);
    });
  } else if (sec === "verse") {
    const half = bar.idx % 2;
    const notes = realize(keyRoot - 12, 2 + (bar.idx >= 4 ? 1 : 0), song.verseC, scale);
    song.verseR.forEach((b, i) => {
      const beat = b - half * 4;
      if (beat >= 0 && beat < 4) R.popLead(at(beat), notes[i] + 12, spb * 0.4, 0.7);
    });
  }
}

// ---- INSANE ROCK ---------------------------------------------------------------------
function rockSong(r) {
  const key = pick(r, [40, 38, 42]); // E, D, F#  (low string)
  const bpm = 164 + Math.floor(r() * 24);
  const makeRiff = () => {
    // 16 slots: c = palm-muted chug on the root, a number = an open power chord on that
    // scale degree, "." = rest.
    const degs = [0, 3, 5, 7, 10, 6, 1, 12];
    const cells = [];
    for (let i = 0; i < 16; i++) {
      const x = r();
      if (i % 4 === 0) cells.push(x < 0.55 ? "c" : pick(r, degs.slice(0, 5)));
      else if (x < 0.45) cells.push("c");
      else if (x < 0.62) cells.push(pick(r, degs));
      else cells.push(".");
    }
    return cells;
  };
  const verseRiff = makeRiff();
  const chorusProg = pick(r, [[0, 8, 3, 10], [0, 5, 3, 7], [0, 10, 8, 7], [3, 10, 0, 5]]);
  const bars = [];
  const add = (section, n, extra = {}) => { for (let i = 0; i < n; i++) bars.push({ section, idx: i, n, chord: { root: key, q: "p5" }, ...extra }); };
  add("intro", 4); add("verse", 8); add("chorus", 8); add("verse", 8); add("chorus", 8);
  add("breakdown", 8); add("solo", 8); add("thrash", 8); add("chorus", 8); add("outro", 2);
  bars.forEach((b) => { if (b.section === "chorus") b.chord = { root: key + chorusProg[b.idx % 4], q: "p5" }; });
  return { genre: "rock", bpm, swing: 0.5, key, bars, verseRiff, altRiff: makeRiff(), chorusProg };
}

function rockBar(R, song, bar, idx, t0, spb, r, st) {
  const at = (b) => t0 + b * spb;
  const sec = bar.section;
  const key = song.key;
  const s16 = spb / 4;
  if (sec === "outro") {
    if (bar.idx === 0) {
      R.power(at(0), key, spb * 7, 1); R.crash(at(0), 1.2); R.rockBass(at(0), key - 12, spb * 7, 1);
      for (let k = 0; k < 12; k++) R.tom(at(k / 3), 0.6, 200 - k * 9);
      for (let k = 0; k < 4; k++) R.snare(at(2 + k * 0.5), 0.6);
    } else { R.kick(at(0), 1); R.crash(at(0), 1.3); R.power(at(0), key, spb * 3, 1); }
    return;
  }
  const riff = sec === "verse" || sec === "intro" ? song.verseRiff : song.altRiff;
  const variation = bar.idx % 4 === 3;
  // Guitars.
  if (sec === "chorus" || sec === "solo") {
    R.power(at(0), bar.chord.root, spb * 1.9, 1);
    R.power(at(2), bar.chord.root + (variation ? 2 : 0), spb * 1.9, 0.95);
    for (let k = 0; k < 8; k++) R.rockBass(at(k * 0.5), bar.chord.root - 12, spb * 0.45, 0.9);
  } else if (sec === "breakdown") {
    const pat = [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0, 0, 0, 1, 1];
    pat.forEach((on, k) => { if (on) { R.power(t0 + k * s16, key + (k === 14 ? 1 : 0), s16 * 1.6, 1, k % 3 !== 0); R.rockBass(t0 + k * s16, key - 12, s16 * 1.6, 1); } });
  } else if (sec !== "intro" || bar.idx >= 2) {
    riff.forEach((c, k) => {
      if (c === ".") return;
      const tt = t0 + k * s16;
      if (c === "c") { R.power(tt, key, s16 * 0.9, 0.9, true); R.rockBass(tt, key - 12, s16 * 0.9, 0.9); }
      else { const d = variation && r() < 0.3 ? c + 2 : c; R.power(tt, key + d, s16 * 1.8, 1); R.rockBass(tt, key + d - 12, s16 * 1.8, 1); }
    });
  } else {
    // Intro: the riff alone, guitar only, before the band crashes in.
    riff.forEach((c, k) => { if (c !== ".") R.power(t0 + k * s16, key + (c === "c" ? 0 : c), s16 * (c === "c" ? 0.9 : 1.7), 0.9, c === "c"); });
  }
  // Drums.
  if (sec === "thrash") {
    for (let k = 0; k < 16; k++) R.kick(t0 + k * s16, 0.75, 1.1);
    for (let k = 0; k < 8; k++) { R.snare(at(k * 0.5 + 0.25), 0.7, { decay: 0.12 }); R.hat(at(k * 0.5), 0.45, false, 0.3); }
    if (bar.idx % 2 === 0) R.crash(at(0), 0.8);
  } else if (sec === "breakdown") {
    R.kick(at(0), 1); R.kick(at(1.5), 1); R.snare(at(2), 1, { decay: 0.25, verb: 0.45 }); R.kick(at(3), 1); R.kick(at(3.25), 1);
    for (let b = 0; b < 4; b++) R.hat(at(b), 0.6, b % 2 === 1, -0.3);
    if (bar.idx >= 6) for (let k = 0; k < 16; k++) R.kick(t0 + k * s16, 0.7, 1.1);
  } else if (sec !== "intro" || bar.idx >= 2) {
    for (let b = 0; b < 4; b++) {
      R.kick(at(b), 1, 1.1);
      if (b % 2 === 1) R.snare(at(b), 1, { decay: 0.2, verb: 0.35 });
      if (sec === "chorus" || sec === "solo") R.ride(at(b + 0.5), 1.2); else { R.hat(at(b), 0.7); R.hat(at(b + 0.5), 0.5); }
      if (r() < 0.3) R.kick(at(b + 0.75), 0.8);
    }
    if (bar.idx % 4 === 0) R.crash(at(0), 1);
  } else if (bar.idx === 1) {
    for (let k = 0; k < 8; k++) R.tom(at(2 + k * 0.25), 0.7, 220 - k * 15);
  }
  if (bar.idx === bar.n - 1 && sec !== "intro") {
    for (let k = 0; k < 6; k++) R.tom(at(2.5 + k * 0.25), 0.75, 210 - k * 18);
  }
  // The lead guitar shreds over the solo and the last chorus.
  if (sec === "solo" || (sec === "chorus" && st.chorusSeen > 1 && bar.idx >= 4)) {
    const scale = r() < 0.5 ? SCALE.mpenta : SCALE.hmin;
    const fast = r() < 0.55;
    const lenBeats = fast ? 0.25 : 0.5;
    let m = st.lead || key + 24;
    for (let b = 0; b < 4; b += lenBeats) {
      if (r() < 0.1) continue;
      const dir = r() < 0.55 ? 1 : -1;
      m = nearestIn(key, scale, m + dir * (fast ? 1 : 2), dir);
      if (m > key + 40) m -= 12; if (m < key + 19) m += 12;
      const sustain = !fast && r() < 0.25;
      R.guitarLead(at(b), m, spb * (sustain ? 1 : lenBeats * 0.95), 0.9, sustain || r() < 0.15 ? 2 : 0);
      if (sustain) b += 0.5;
    }
    st.lead = m;
  }
  if (sec === "chorus" && bar.idx === 0) st.chorusSeen = (st.chorusSeen || 0) + 1;
}

// ---- CHILL VIBES ---------------------------------------------------------------------
function chillSong(r) {
  const key = 50 + pick(r, [0, 3, 5, 7, 10, -2]);
  const bpm = 72 + Math.floor(r() * 14);
  const progs = [
    [[2, "m9"], [7, "dom13"], [0, "maj9"], [9, "m9"]],
    [[0, "maj9"], [4, "m7"], [9, "m9"], [5, "maj9"]],
    [[5, "maj9"], [4, "m7"], [2, "m9"], [0, "maj9"]],
    [[9, "m9"], [2, "m9"], [5, "maj9"], [4, "m7"]],
    [[0, "maj9"], [10, "dom9"], [5, "maj9"], [5, "m9"]],
  ];
  const a = pick(r, progs);
  let b = pick(r, progs);
  if (b === a) b = progs[(progs.indexOf(a) + 2) % progs.length];
  const bars = [];
  const add = (prog, section, n, extra = {}) => { for (let i = 0; i < n; i++) { const [d, q] = prog[i % prog.length]; bars.push({ section, idx: i, n, chord: { root: key + d, q }, ...extra }); } };
  add(a, "intro", 4); add(a, "A", 8); add(b, "B", 8); add(a, "A2", 8); add(b, "break", 4); add(b, "B", 8); add(a, "A", 8); add(a, "outro", 4);
  const motifR = pick(r, [[0, 0.75, 1.5, 3], [0.5, 1, 2.5], [0, 1.5, 2, 2.75, 3.5], [1, 1.75, 2.5]]);
  return { genre: "chill", bpm, swing: 0.58, key, bars, motifR, lead: pick(r, ["vibes", "flute"]) };
}

function chillBar(R, song, bar, idx, t0, spb, r, st) {
  const sw = song.swing;
  // 16th swing: the 2nd and 4th sixteenth of each beat lean late.
  const at = (b) => { const beat = Math.floor(b); const f = b - beat; const ff = f === 0.25 ? sw / 2 : f === 0.75 ? 0.5 + sw / 2 : f; return t0 + (beat + ff) * spb; };
  const ch = bar.chord;
  const sec = bar.section;
  R.tone.frequency.setTargetAtTime(sec === "intro" || sec === "outro" ? 1100 : sec === "break" ? 1800 : 4800, t0, 0.6);
  if (idx === 0) R.startVinyl(t0);
  const late = 0.018; // laid-back snare
  if (sec !== "break") {
    const kp = pick(r, [[0, 1.75, 2.5], [0, 2.25, 2.75], [0, 0.75, 2.5]]);
    for (const k of kp) R.kick(at(k), 0.85, 0.85);
    R.snare(at(1) + late, 0.6, { decay: 0.14, lp: 3800, hp: 600, verb: 0.3 });
    R.snare(at(3) + late, 0.65, { decay: 0.14, lp: 3800, hp: 600, verb: 0.3 });
    for (let k = 0; k < 16; k++) if (k % 2 === 0 || r() < 0.35) R.hat(at(k * 0.25), (k % 4 === 0 ? 0.45 : 0.25) * (0.8 + r() * 0.3), false, 0.35);
    for (let k = 0; k < 8; k++) R.shaker(at(k * 0.5 + 0.25), 0.6);
    if (r() < 0.3) R.rim(at(3.75), 0.5);
  }
  // Chords on the electric piano with tape wobble, a sub bass that slides.
  const voicing = chordTones(ch.root, ch.q, 52, 5);
  const hit = pick(r, [[0, 2.5], [0], [0, 1.75], [0.5, 3]]);
  for (const h of hit) R.chordWith(R.epiano, at(h), voicing, spb * (h === 0 ? 2.2 : 1.2), sec === "intro" ? 0.6 : 0.8, 0.02, 9);
  if (sec === "break") R.pad(at(0), voicing.map((m) => m + 12), spb * 4, 1.1, 1500);
  if (sec !== "intro") {
    const root = nearestIn(ch.root, [0], 38);
    R.sub(at(0), root, spb * 1.6, 0.9, st.bass && st.bass !== root ? st.bass : null);
    R.sub(at(2.5), r() < 0.5 ? root : root + 7, spb * 1.2, 0.7);
    st.bass = root;
  }
  // A sparse lead: one short motif, answered, with lots of air between.
  if ((sec === "B" || sec === "A2") && bar.idx % 2 === 0) {
    const scale = scaleFor(ch.q);
    let m = st.lead || ch.root + 24;
    for (const b of song.motifR) {
      m = nearestIn(ch.root, r() < 0.6 ? pcs(Q[ch.q] || Q.maj9) : scale, m + (r() < 0.5 ? 2 : -2));
      if (m > song.key + 34) m -= 12; if (m < song.key + 17) m += 12;
      if (song.lead === "vibes") R.vibes(at(b), m, spb * 0.8, 0.9, 0.2);
      else R.flute(at(b), m, spb * 0.7, 0.9);
    }
    st.lead = m;
  }
}

const GENRES = {
  jazz: { song: jazzSong, bar: jazzBar, level: 0.9 },
  pop: { song: popSong, bar: popBar, level: 0.75 },
  rock: { song: rockSong, bar: rockBar, level: 0.62 },
  chill: { song: chillSong, bar: chillBar, level: 0.95 },
};

// scoreSong(genre, seed, rack) -> { bars, bpm, key, seconds } — composes one whole song
// and plays every bar into `rack` (any object with the instrument methods). The Node test
// hands it a recording rack, so each composer is exercised end to end without WebAudio.
export function scoreSong(genre, seed, rack) {
  const g = GENRES[genre];
  if (!g) return null;
  const r = rng(seed);
  const song = g.song(r);
  const st = { bass: 38, lead: null, aBar: 0 };
  const spb = 60 / song.bpm;
  let t = 0;
  song.bars.forEach((bar, i) => { g.bar(rack, song, bar, i, t, spb, r, st); t += spb * 4; });
  return { bars: song.bars.length, bpm: song.bpm, key: song.key, seconds: t };
}

// songTitle(genre, rnd) — every generated song gets a made-up name for the HUD.
const TITLE_WORDS = {
  jazz: [["Blue", "Midnight", "Velvet", "Smoky", "Uptown", "Satin", "Last Call", "Moonlit"], ["Avenue", "Shuffle", "Strut", "Serenade", "Bop", "Lounge", "Groove", "Blues"]],
  pop: [["Neon", "Sugar", "Starlight", "Candy", "Disco", "Glitter", "Heartbeat", "Summer"], ["Crush", "Fever", "Party", "Dream", "Rush", "Sparks", "Kiss", "Love"]],
  rock: [["Thunder", "Iron", "Riot", "Voltage", "Inferno", "Chaos", "Steel", "Wild"], ["Machine", "Highway", "Overdrive", "Storm", "Engine", "Anthem", "Breaker", "Fire"]],
  chill: [["Rainy", "Sleepy", "Cloud", "Late", "Sunday", "Cozy", "Window", "Moon"], ["Afternoon", "Tape", "Drift", "Study", "Tea", "Glow", "Walk", "Haze"]],
};
function songTitle(genre, rnd) {
  const [a, b] = TITLE_WORDS[genre] || TITLE_WORDS.chill;
  return a[Math.floor(rnd() * a.length) % a.length] + " " + b[Math.floor(rnd() * b.length) % b.length];
}

// createCmdMusic(getBus) -> { play(mode), stop(), current(), nowPlaying(), dispose() }
// `getBus` is audio.getBus — asked on every play(), since the bus does not exist until the
// first gesture. play() before that returns false and the runtime asks again later.
export function createCmdMusic(getBus) {
  let mode = null;
  let rack = null;
  let song = null;
  let barIdx = 0;
  let nextBarT = 0;
  let timer = null;
  let r = null;
  let st = null;
  let songNo = 0;
  let title = "";
  let hidden = false;

  function tick() {
    const bus = getBus();
    if (!bus || !rack || !song || hidden) return;
    const ctx = bus.ctx;
    const g = GENRES[mode];
    let guard = 0;
    while (nextBarT < ctx.currentTime + LOOKAHEAD_S && guard++ < 4) {
      if (barIdx >= song.bars.length) {
        songNo++;
        song = g.song(r);
        title = songTitle(mode, r);
        barIdx = 0;
        st = { bass: 38, lead: null, aBar: 0 };
        rack.setEcho((60 / song.bpm) * 0.75, mode === "rock" ? 0.28 : 0.34);
        nextBarT += 60 / song.bpm; // a beat of breath between songs
      }
      const spb = 60 / song.bpm;
      const bar = song.bars[barIdx];
      try { g.bar(rack, song, bar, barIdx, nextBarT, spb, r, st); } catch (err) { console.warn("[cmd] music bar failed", err); }
      nextBarT += spb * 4;
      barIdx++;
    }
  }

  const onVis = () => {
    if (typeof document === "undefined") return;
    const bus = getBus();
    if (!bus || !rack) return;
    const t = bus.ctx.currentTime;
    hidden = document.hidden;
    rack.out.gain.cancelScheduledValues(t);
    rack.out.gain.setTargetAtTime(hidden ? 0.0001 : GENRES[mode].level, t, hidden ? 0.08 : 0.25);
    if (!hidden) nextBarT = Math.max(nextBarT, t + 0.1);
  };

  function stopRack(fade) {
    const bus = getBus();
    const old = rack;
    rack = null;
    if (!old) return;
    if (bus) {
      const t = bus.ctx.currentTime;
      old.out.gain.cancelScheduledValues(t);
      old.out.gain.setValueAtTime(Math.max(0.0001, old.out.gain.value), t);
      old.out.gain.exponentialRampToValueAtTime(0.0001, t + (fade ? FADE_OUT_S : 0.05));
    }
    setTimeout(() => old.dispose(), (fade ? FADE_OUT_S : 0.05) * 1000 + 3000);
  }

  return {
    play(nextMode, seed) {
      if (!GENRES[nextMode]) return false;
      const bus = getBus();
      if (!bus) return false;
      if (mode === nextMode && rack) return true;
      stopRack(true);
      mode = nextMode;
      r = rng((seed >>> 0) || ((Date.now() ^ 0x5bd1e995) >>> 0));
      rack = createRack(bus.ctx, bus.music, bus.verb);
      const t = bus.ctx.currentTime;
      rack.out.gain.setValueAtTime(0.0001, t);
      rack.out.gain.exponentialRampToValueAtTime(GENRES[mode].level, t + FADE_IN_S);
      songNo = 1;
      song = GENRES[mode].song(r);
      title = songTitle(mode, r);
      st = { bass: 38, lead: null, aBar: 0 };
      rack.setEcho((60 / song.bpm) * 0.75, 0.32);
      barIdx = 0;
      nextBarT = t + 0.15;
      hidden = typeof document !== "undefined" && document.hidden;
      if (!timer) {
        timer = setInterval(tick, TICK_MS);
        if (typeof document !== "undefined") document.addEventListener("visibilitychange", onVis);
      }
      tick();
      return true;
    },
    stop() {
      stopRack(true);
      mode = null;
      song = null;
      if (timer) {
        clearInterval(timer);
        timer = null;
        if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onVis);
      }
    },
    current: () => (rack ? mode : null),
    // What the in-game panel shows: the mode, the song number in this session, its key and
    // tempo, and the section playing now.
    nowPlaying() {
      if (!rack || !song) return null;
      const bar = song.bars[Math.max(0, Math.min(song.bars.length - 1, barIdx - 1))];
      const names = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
      return { mode, song: title, number: songNo, bpm: song.bpm, key: names[song.key % 12], section: bar ? bar.section : "" };
    },
    dispose() { this.stop(); },
  };
}
