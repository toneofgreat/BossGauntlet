// arena-sound.js - THE ARENA's new sounds (ARENA.md A6, A7, A13.7, Part B1; LEVELS4.md A7 conventions).
// createArenaSound(ctx) (shared key "arenaSound"). Owner: GAMEPLAY.
//   - Music: the arena reuses the existing states (`chill` while calm, `combat` for 20 s after a hit near you: Part B1),
//     so nothing is defined here.
//   - One function per new sound, synthesised lazily on audio.sfxBus() (a no-op while it is null, e.g. before the first
//     user gesture or in node), at most 12 voices at a time, every node stopped and disconnected after use. Nothing runs
//     per frame. Cartoon and bloodless: bonks, boings, poofs and squeaks; the jumpscares are short cartoon stings played
//     at a FIXED level, never louder than the scream (A8.7).
//   - Existing sounds are reused by name from ctx.audio by the callers (sting, stingHit, zapCharge, zapFire, tailSlap,
//     tailSlapHit, scream, potionThrow, potionSmash, trickWhoosh, trickLand, livingPotion, sensePulse, playerHurt, ...).
// Every function takes an optional `pan` (-1..1) and, where it makes sense, a distance gain `g` (0..1) so remote players'
// moves sound quieter far away: arenaSound.gainAt(dist) -> 0..1.

export function createArenaSound(ctx) {
  const music = ctx.music;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
  let voices = 0;
  const last = Object.create(null);
  function bus() { const a = ctx.audio; return a && typeof a.sfxBus === "function" ? a.sfxBus() : null; }
  function gate(name, s) { const B = bus(); if (!B) return null; const t = B.ctx.currentTime; if (last[name] !== undefined && t - last[name] < s) return null; last[name] = t; return voices < 12 ? B : null; }
  function out(B, src, peak, atk, dur, rel, pan, verb, t) {
    const c = B.ctx, g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(Math.max(0.0002, peak), t + Math.max(0.002, atk));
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
  const duckFor = (a, s) => { if (music && music.duck) { music.duck(a, 0.06); setTimeout(() => music.duck(0, 0.5), s * 1000); } };
  const G = (g) => (g === undefined ? 1 : Math.max(0, Math.min(1, g)));

  const S = {
    // distance falloff for other players' sounds: full within 4 m, silent past 30 m
    gainAt(d) { return d <= 4 ? 1 : d >= 30 ? 0 : Math.pow(1 - (d - 4) / 26, 1.6); },

    // ---- hits and knock-outs (bloodless: cartoon bonks)
    bonk(pan, g) { // a player got hit: a hollow cartoon bonk
      const B = gate("bonk", 0.06); if (!B) return; const k = G(g); if (k <= 0) return;
      const t = B.ctx.currentTime + 0.005;
      tone(B, t, "sine", 520, 180, 0.08, 0.28 * k, 0.002, 0.18, pan || 0, 0.15);
      tone(B, t, "triangle", 1040, 400, 0.05, 0.08 * k, 0.002, 0.1, pan || 0, 0.1);
      noise(B, t, "bandpass", 1500, 700, 2, 0.03, 0.12 * k, 0.001, 0.06, pan || 0, 0.1);
    },
    tap(pan, g) { // the attacker's "tap" spark: the hit is not confirmed yet (A7.3)
      const B = gate("tap", 0.05); if (!B) return; const k = G(g); if (k <= 0) return;
      const t = B.ctx.currentTime + 0.005;
      noise(B, t, "highpass", 2500, 2000, 0.7, 0.015, 0.1 * k, 0.001, 0.04, pan || 0, 0.05);
    },
    koPoof(pan, g) { // a knocked-out platypus poofs into fluff and dizzy stars
      const B = gate("koPoof", 0.2); if (!B) return; const k = G(g); if (k <= 0) return;
      const t = B.ctx.currentTime + 0.01;
      noise(B, t, "lowpass", 2600, 300, 0.7, 0.25, 0.35 * k, 0.01, 0.35, pan || 0, 0.3, true);
      tone(B, t + 0.02, "sine", 900, 300, 0.45, 0.12 * k, 0.02, 0.2, pan || 0, 0.3); // slide whistle down
      [88, 91, 95].forEach((m, i) => tone(B, t + 0.32 + i * 0.09, "sine", mtof(m), mtof(m), 0.02, 0.05 * k, 0.002, 0.3, (pan || 0) + 0.2 * (i - 1), 0.5)); // stars
    },
    respawnPop(pan) { // popping back onto a pad
      const B = gate("respawnPop", 0.3); if (!B) return;
      const t = B.ctx.currentTime + 0.01;
      tone(B, t, "sine", 300, 900, 0.12, 0.2, 0.005, 0.1, pan || 0, 0.2);
      noise(B, t, "bandpass", 1200, 3000, 1.5, 0.08, 0.12, 0.005, 0.1, pan || 0, 0.2);
      [76, 81, 86].forEach((m, i) => tone(B, t + 0.1 + i * 0.06, "triangle", mtof(m), mtof(m), 0.02, 0.06, 0.003, 0.25, 0, 0.4));
    },
    // ---- the boomerang wig
    wigThrow(pan, g) {
      const B = gate("wigThrow", 0.15); if (!B) return; const k = G(g); if (k <= 0) return;
      const t = B.ctx.currentTime + 0.005;
      for (let i = 0; i < 4; i++) noise(B, t + i * 0.11, "bandpass", 700 + i * 90, 1500, 3, 0.08, 0.13 * k * (1 - i * 0.18), 0.03, 0.06, pan || 0, 0.15);
    },
    wigWhirr(pan, g) { // one pass of the spinning wig (call every ~0.3 s while one flies near you)
      const B = gate("wigWhirr", 0.25); if (!B) return; const k = G(g); if (k <= 0.05) return;
      const t = B.ctx.currentTime + 0.005;
      noise(B, t, "bandpass", 900, 1300, 4, 0.12, 0.07 * k, 0.05, 0.08, pan || 0, 0.1);
    },
    wigCatch(pan) { // GOT IT: a grab and a happy chime
      const B = gate("wigCatch", 0.3); if (!B) return;
      const t = B.ctx.currentTime + 0.005;
      noise(B, t, "lowpass", 1800, 400, 0.7, 0.06, 0.2, 0.002, 0.1, pan || 0, 0.1);
      [79, 84, 88].forEach((m, i) => tone(B, t + 0.05 + i * 0.07, "triangle", mtof(m), mtof(m), 0.03, 0.08, 0.003, 0.3, 0, 0.4));
    },
    wigMiss(pan) { const B = gate("wigMiss", 0.3); if (!B) return; const t = B.ctx.currentTime + 0.005; tone(B, t, "triangle", 400, 250, 0.18, 0.08, 0.01, 0.12, pan || 0, 0.2); },
    wigHome(pan, g) { // the wig poofs back onto its owner's head
      const B = gate("wigHome", 0.2); if (!B) return; const k = G(g); if (k <= 0) return;
      const t = B.ctx.currentTime + 0.005;
      noise(B, t, "bandpass", 2000, 900, 1.2, 0.06, 0.1 * k, 0.003, 0.1, pan || 0, 0.2);
      tone(B, t, "sine", 600, 1200, 0.07, 0.07 * k, 0.003, 0.1, pan || 0, 0.2);
    },
    // ---- the moves
    alarmRing(pan, g) { // the alarm hat rings for 1.2 s: two bells hammered fast
      const B = gate("alarmRing", 0.8); if (!B) return; const k = G(g); if (k <= 0) return;
      const t = B.ctx.currentTime + 0.005;
      for (let i = 0; i < 18; i++) { const f = i % 2 ? 2350 : 2650; tone(B, t + i * 0.066, "square", f, f, 0.02, 0.035 * k, 0.001, 0.05, (pan || 0) + (i % 2 ? 0.15 : -0.15), 0.15); }
      tone(B, t, "sine", 1325, 1325, 1.15, 0.05 * k, 0.01, 0.2, pan || 0, 0.2);
    },
    hop(pan, g) { const B = gate("hop", 0.15); if (!B) return; const k = G(g); if (k <= 0) return; const t = B.ctx.currentTime + 0.005; tone(B, t, "sine", 330, 760, 0.1, 0.12 * k, 0.003, 0.08, pan || 0, 0.15); },
    laserCharge(pan, g) {
      const B = gate("laserCharge", 0.3); if (!B) return; const k = G(g); if (k <= 0) return;
      const t = B.ctx.currentTime + 0.005;
      tone(B, t, "sawtooth", 200, 1400, 0.38, 0.05 * k, 0.35, 0.02, pan || 0, 0.1);
      tone(B, t, "sine", 400, 2800, 0.38, 0.04 * k, 0.35, 0.02, pan || 0, 0.1);
    },
    laserBeam(pan, g) {
      const B = gate("laserBeam", 0.3); if (!B) return; const k = G(g); if (k <= 0) return;
      const t = B.ctx.currentTime + 0.005;
      tone(B, t, "sawtooth", 1600, 500, 0.25, 0.09 * k, 0.003, 0.15, pan || 0, 0.25);
      tone(B, t, "square", 800, 260, 0.25, 0.04 * k, 0.003, 0.12, pan || 0, 0.2);
      noise(B, t, "highpass", 4000, 2000, 0.7, 0.2, 0.06 * k, 0.003, 0.1, pan || 0, 0.2);
    },
    rocketHop(pan, g) {
      const B = gate("rocketHop", 0.4); if (!B) return; const k = G(g); if (k <= 0) return;
      const t = B.ctx.currentTime + 0.005;
      noise(B, t, "bandpass", 500, 2500, 1, 0.35, 0.22 * k, 0.01, 0.2, pan || 0, 0.2);
      tone(B, t, "sawtooth", 90, 260, 0.3, 0.06 * k, 0.01, 0.1, pan || 0, 0.1);
    },
    slam(pan, g) {
      const B = gate("slam", 0.2); if (!B) return; const k = G(g); if (k <= 0) return;
      const t = B.ctx.currentTime + 0.005;
      tone(B, t, "sine", 120, 40, 0.25, 0.4 * k, 0.003, 0.3, pan || 0, 0.25);
      noise(B, t, "lowpass", 1400, 200, 0.7, 0.2, 0.3 * k, 0.003, 0.3, pan || 0, 0.3, true);
    },
    magnet(pan, g) {
      const B = gate("magnet", 0.4); if (!B) return; const k = G(g); if (k <= 0) return;
      const t = B.ctx.currentTime + 0.005;
      const o = tone(B, t, "sine", 180, 520, 0.6, 0.12 * k, 0.05, 0.2, pan || 0, 0.3);
      const lfo = B.ctx.createOscillator(), lg = B.ctx.createGain(); lfo.frequency.value = 18; lg.gain.value = 60; lfo.connect(lg); lg.connect(o.frequency);
      lfo.start(t); lfo.stop(t + 0.9); lfo.onended = () => { try { lfo.disconnect(); lg.disconnect(); } catch (_) { /* gone */ } };
    },
    vanish(pan, g) {
      const B = gate("vanish", 0.4); if (!B) return; const k = G(g); if (k <= 0) return;
      const t = B.ctx.currentTime + 0.005;
      [84, 88, 91, 96].forEach((m, i) => tone(B, t + i * 0.05, "sine", mtof(m), mtof(m + 7), 0.15, 0.04 * k, 0.01, 0.3, (pan || 0) + 0.2 * (i - 1.5), 0.6));
      noise(B, t, "highpass", 5000, 9000, 0.7, 0.4, 0.05 * k, 0.05, 0.3, pan || 0, 0.5);
    },
    reappear(pan, g) { const B = gate("reappear", 0.4); if (!B) return; const k = G(g); if (k <= 0) return; const t = B.ctx.currentTime + 0.005; [96, 91, 88].forEach((m, i) => tone(B, t + i * 0.05, "sine", mtof(m), mtof(m), 0.05, 0.035 * k, 0.005, 0.2, pan || 0, 0.5)); },
    rewind(pan) {
      const B = gate("rewind", 0.8); if (!B) return;
      const t = B.ctx.currentTime + 0.01;
      noise(B, t, "bandpass", 400, 4000, 1.2, 0.6, 0.18, 0.55, 0.05, pan || 0, 0.4);
      for (let i = 0; i < 6; i++) tone(B, t + i * 0.09, "square", 1800, 1800, 0.01, 0.025, 0.001, 0.03, i % 2 ? 0.3 : -0.3, 0.2); // ticks backwards
      tone(B, t + 0.6, "sine", 1319, 1319, 0.02, 0.07, 0.003, 0.6, pan || 0, 0.6);
    },
    sprint(pan) { const B = gate("sprint", 0.4); if (!B) return; const t = B.ctx.currentTime + 0.005; noise(B, t, "bandpass", 800, 3000, 1.5, 0.25, 0.12, 0.01, 0.15, pan || 0, 0.15); tone(B, t, "triangle", 440, 880, 0.15, 0.05, 0.005, 0.1, pan || 0, 0.2); },
    // ---- the foam blaster (a toy)
    foamShot(pan, g) {
      const B = gate("foamShot", 0.07); if (!B) return; const k = G(g); if (k <= 0) return;
      const t = B.ctx.currentTime + 0.003;
      noise(B, t, "bandpass", 1800, 600, 1.5, 0.04, 0.16 * k, 0.001, 0.05, pan || 0, 0.1);
      tone(B, t, "sine", 700, 300, 0.04, 0.08 * k, 0.001, 0.04, pan || 0, 0.05);
    },
    foamSplat(pan, g) { const B = gate("foamSplat", 0.06); if (!B) return; const k = G(g); if (k <= 0) return; const t = B.ctx.currentTime + 0.003; noise(B, t, "lowpass", 1600, 500, 0.8, 0.05, 0.12 * k, 0.002, 0.08, pan || 0, 0.1, true); },
    foamEmpty() { const B = gate("foamEmpty", 0.3); if (!B) return; const t = B.ctx.currentTime + 0.003; tone(B, t, "square", 1200, 900, 0.02, 0.04, 0.001, 0.04, 0, 0); },
    foamReload() { const B = gate("foamReload", 0.5); if (!B) return; const t = B.ctx.currentTime + 0.003; [0, 0.12].forEach((d, i) => noise(B, t + d, "bandpass", 1200 + i * 600, 1000, 3, 0.03, 0.1, 0.002, 0.04, 0, 0)); },
    // ---- the plush potion victim
    squeak(pan, g) {
      const B = gate("squeak", 0.12); if (!B) return; const k = G(g); if (k <= 0) return;
      const t = B.ctx.currentTime + 0.003;
      tone(B, t, "triangle", rnd(1100, 1400), rnd(1700, 2100), 0.08, 0.07 * k, 0.005, 0.06, pan || 0, 0.1);
    },
    plushPoof(pan, g) { const B = gate("plushPoof", 0.3); if (!B) return; const k = G(g); if (k <= 0) return; const t = B.ctx.currentTime + 0.005; noise(B, t, "bandpass", 1500, 600, 1, 0.2, 0.2 * k, 0.01, 0.2, pan || 0, 0.3, true); S.squeak(pan, g); },
    // ---- the map and the social bits (BUILD and the UI may call these too)
    boing(pan, g) { // the jump pad
      const B = gate("boing", 0.1); if (!B) return; const k = G(g); if (k <= 0) return;
      const t = B.ctx.currentTime + 0.003;
      const o = tone(B, t, "sine", 160, 520, 0.28, 0.25 * k, 0.003, 0.15, pan || 0, 0.2);
      const lfo = B.ctx.createOscillator(), lg = B.ctx.createGain(); lfo.frequency.value = 22; lg.gain.value = 40; lfo.connect(lg); lg.connect(o.frequency);
      lfo.start(t); lfo.stop(t + 0.45); lfo.onended = () => { try { lfo.disconnect(); lg.disconnect(); } catch (_) { /* gone */ } };
    },
    zip(pan, g) { const B = gate("zip", 0.2); if (!B) return; const k = G(g); if (k <= 0) return; const t = B.ctx.currentTime + 0.003; noise(B, t, "bandpass", 1500, 5000, 3, 0.2, 0.1 * k, 0.005, 0.1, pan || 0, 0.15); },
    tooHot(pan) { const B = gate("tooHot", 0.4); if (!B) return; const t = B.ctx.currentTime + 0.005; noise(B, t, "highpass", 2000, 5000, 0.7, 0.35, 0.18, 0.005, 0.3, pan || 0, 0.2); tone(B, t, "sine", 700, 1400, 0.2, 0.08, 0.01, 0.1, pan || 0, 0.2); },
    bellDing(pan, g) { // the Finish Bell
      const B = gate("bellDing", 0.4); if (!B) return; const k = G(g); if (k <= 0) return;
      const t = B.ctx.currentTime + 0.005;
      [[1046, 0.14], [2093, 0.06], [2637, 0.04], [3136, 0.03]].forEach(([f, a]) => tone(B, t, "sine", f, f, 0.02, a * k, 0.001, 2.2, pan || 0, 0.5));
    },
    sparkle(pan, g) { const B = gate("sparkle", 0.2); if (!B) return; const k = G(g); if (k <= 0) return; const t = B.ctx.currentTime + 0.005; [91, 95, 98, 103].forEach((m, i) => tone(B, t + i * 0.04, "sine", mtof(m), mtof(m), 0.01, 0.035 * k, 0.002, 0.25, pan || 0, 0.5)); },
    flagUp(pan) { const B = gate("flagUp", 0.5); if (!B) return; const t = B.ctx.currentTime + 0.005; [72, 76, 79, 84].forEach((m, i) => tone(B, t + i * 0.07, "triangle", mtof(m), mtof(m), 0.04, 0.07, 0.003, 0.25, pan || 0, 0.3)); },
    place(pan) { const B = gate("place", 0.08); if (!B) return; const t = B.ctx.currentTime + 0.003; noise(B, t, "lowpass", 900, 300, 0.7, 0.05, 0.25, 0.002, 0.12, pan || 0, 0.15, true); tone(B, t, "sine", 180, 90, 0.06, 0.2, 0.002, 0.08, pan || 0, 0.1); },
    remove(pan) { const B = gate("remove", 0.08); if (!B) return; const t = B.ctx.currentTime + 0.003; noise(B, t, "bandpass", 1600, 500, 1, 0.12, 0.2, 0.003, 0.12, pan || 0, 0.2, true); },
    chatBlip() { const B = gate("chatBlip", 0.12); if (!B) return; const t = B.ctx.currentTime + 0.003; tone(B, t, "sine", 1320, 1320, 0.03, 0.035, 0.002, 0.08, 0, 0.1); tone(B, t + 0.05, "sine", 1760, 1760, 0.03, 0.03, 0.002, 0.1, 0, 0.1); },
    join() { const B = gate("join", 0.5); if (!B) return; const t = B.ctx.currentTime + 0.005; [74, 78, 81].forEach((m, i) => tone(B, t + i * 0.08, "triangle", mtof(m), mtof(m), 0.05, 0.06, 0.004, 0.3, 0, 0.3)); },
    leave() { const B = gate("leave", 0.5); if (!B) return; const t = B.ctx.currentTime + 0.005; [81, 78, 74].forEach((m, i) => tone(B, t + i * 0.08, "triangle", mtof(m), mtof(m), 0.05, 0.045, 0.004, 0.3, 0, 0.3)); },
    bossFanfare() { // a new arena boss: a short brassy flourish
      const B = gate("bossFanfare", 2); if (!B) return;
      const t = B.ctx.currentTime + 0.01;
      [[62, 0], [66, 0.12], [69, 0.24], [74, 0.36], [74, 0.5]].forEach(([m, d], i) => {
        const len = i === 4 ? 0.5 : 0.1;
        tone(B, t + d, "sawtooth", mtof(m), mtof(m), len, 0.05, 0.01, 0.15, 0, 0.35);
        tone(B, t + d, "square", mtof(m + 12), mtof(m + 12), len, 0.015, 0.01, 0.12, 0, 0.35);
      });
      duckFor(0.4, 1.1);
    },
    gotPower() { const B = gate("gotPower", 0.8); if (!B) return; const t = B.ctx.currentTime + 0.01; [69, 74, 78, 81, 86].forEach((m, i) => tone(B, t + i * 0.06, "triangle", mtof(m), mtof(m), 0.04, 0.06, 0.003, 0.35, 0, 0.4)); },
    throneSit() { const B = gate("throneSit", 0.8); if (!B) return; const t = B.ctx.currentTime + 0.01; noise(B, t, "lowpass", 700, 200, 0.7, 0.2, 0.25, 0.01, 0.3, 0, 0.2, true); [62, 69, 74].forEach((m, i) => tone(B, t + 0.15 + i * 0.1, "triangle", mtof(m), mtof(m), 0.1, 0.05, 0.01, 0.3, 0, 0.4)); },
    // ---- JUMPSCARES (A13.7): kind 0 WIZARD BOO, 1 ROBOT BABY, 2 MAGMA ROAR, 3 GIANT PLATYPUS. 1.2 s, fixed level.
    jumpscare(kind) {
      const B = gate("jumpscare", 1.0); if (!B) return;
      const t = B.ctx.currentTime + 0.005, k = (kind | 0) & 3;
      // the shared hit: a soft orchestral stab (never a harsh noise blast)
      noise(B, t, "lowpass", 3500, 500, 0.7, 0.18, 0.22, 0.004, 0.4, 0, 0.4);
      tone(B, t, "sine", 70, 45, 0.4, 0.3, 0.004, 0.4, 0, 0.2);
      if (k === 0) { // BOO! a big wobbly old-wizard voice
        const o = tone(B, t + 0.03, "sawtooth", 160, 110, 0.7, 0.09, 0.03, 0.3, 0, 0.5);
        tone(B, t + 0.03, "sine", 320, 220, 0.7, 0.06, 0.03, 0.3, 0, 0.5);
        noise(B, t + 0.03, "bandpass", 700, 500, 3, 0.7, 0.12, 0.03, 0.3, 0, 0.4);
        const lfo = B.ctx.createOscillator(), lg = B.ctx.createGain(); lfo.frequency.value = 7; lg.gain.value = 9; lfo.connect(lg); lg.connect(o.frequency);
        lfo.start(t); lfo.stop(t + 1.1); lfo.onended = () => { try { lfo.disconnect(); lg.disconnect(); } catch (_) { /* gone */ } };
      } else if (k === 1) { // BEEP! robot baby
        for (let i = 0; i < 4; i++) tone(B, t + 0.03 + i * 0.16, "square", i % 2 ? 1320 : 990, i % 2 ? 1320 : 990, 0.1, 0.05, 0.003, 0.03, 0, 0.2);
        tone(B, t + 0.05, "sawtooth", 600, 2400, 0.5, 0.04, 0.02, 0.1, 0, 0.3);
      } else if (k === 2) { // ROAAAR! a lava monster (cartoon: a growl, no scream)
        noise(B, t + 0.02, "bandpass", 300, 180, 2, 0.8, 0.28, 0.05, 0.3, 0, 0.4, true);
        tone(B, t + 0.02, "sawtooth", 90, 60, 0.8, 0.1, 0.05, 0.3, 0, 0.3);
      } else { // QUACK?! a giant bill snapping shut
        tone(B, t + 0.03, "sawtooth", 520, 380, 0.16, 0.08, 0.01, 0.06, 0, 0.3);
        noise(B, t + 0.03, "bandpass", 1100, 900, 4, 0.16, 0.14, 0.01, 0.06, 0, 0.3);
        noise(B, t + 0.32, "highpass", 1500, 1500, 0.7, 0.02, 0.35, 0.001, 0.08, 0, 0.3); // SNAP
        tone(B, t + 0.32, "sine", 180, 60, 0.08, 0.3, 0.001, 0.15, 0, 0.2);
      }
      duckFor(0.6, 1.3);
    },
  };
  return S;
}
