// src/platform/services/avatar/beat.js — the one shared beat clock the Insane Levitation
// aura (effects-doom.js) pulses its lights to. The aura-music service registers a source
// while one of its songs is playing; with none registered the aura keeps its own steady
// clock, so a remote wearer (whose music is never played to you) still pulses in time.
// Pure: no DOM, no three, so it imports cleanly in Node.

let source = null;

// setBeatSource(fn | null) — fn() -> { beat: float beats since the song began, bpm } | null
export function setBeatSource(fn) {
  source = typeof fn === "function" ? fn : null;
}

// getBeat() -> { beat, bpm } | null
export function getBeat() {
  if (!source) return null;
  try {
    const b = source();
    return b && Number.isFinite(b.beat) ? b : null;
  } catch {
    return null;
  }
}
