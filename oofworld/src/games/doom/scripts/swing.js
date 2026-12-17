// src/games/doom/scripts/swing.js — the vine pendulum. Pure math, shared by the Place
// (game.js drives the avatar with it) and rules:29 (which proves every vine can be
// crossed by simulating exactly this code). No DOM, no ctx, no THREE.
//
// A vine is an anchor, a rope length L (anchor to HAND), and the swing plane: the vertical
// plane through the anchor along unit `u` (the direction from the takeoff rock to the
// landing rock). The state is the rope angle phi from straight down (positive = toward
// the landing rock) and its rate w.

import { PHYS } from "./config.js";

export const SWING = Object.freeze({
  HAND: 4.4,            // feet -> hand height while hanging
  GRAB_R: 2.4,          // hand within this of the rope = grabbed
  MAX_START: 1.25,      // rad: a grab further out than ~72 degrees is clamped
  DAMP: 0.18,           // 1/s
  PUMP: 3.2,            // rad/s^2 while the stick is held (amplifies the current swing)
  RELEASE_UP: 22,       // studs/s added straight up on release — a little hop off the vine
  REGRAB_S: 0.45,       // no re-grab this soon after letting go
  FLING_DECAY: 0.35,    // 1/s, the release impulse fading in the air
});

// Closest distance from point p to the rope segment anchor -> anchor - (0, L, 0).
export function ropeDistance(v, p) {
  const ax = v.anchor[0], ay = v.anchor[1], az = v.anchor[2];
  const t = Math.max(0, Math.min(v.length, ay - p[1]));
  const cy = ay - t;
  return Math.hypot(p[0] - ax, p[1] - cy, p[2] - az);
}

// Attach from a hand position and velocity. Returns the swing state.
export function attach(v, hand, vel) {
  const u = v.u;
  const dx = hand[0] - v.anchor[0];
  const dz = hand[2] - v.anchor[2];
  const along = dx * u[0] + dz * u[2];
  const down = v.anchor[1] - hand[1];
  let phi = Math.atan2(along, Math.max(0.2, down));
  phi = Math.max(-SWING.MAX_START, Math.min(SWING.MAX_START, phi));
  // rate from the tangential part of the incoming velocity
  const tx = Math.cos(phi), ty = Math.sin(phi);
  const vAlong = vel[0] * u[0] + vel[2] * u[2];
  const vt = vAlong * tx + vel[1] * ty;
  return { phi, w: vt / v.length, t: 0 };
}

// One fixed step. `pump` in {-1, 0, 1}: held stick = +1 pumps WITH the swing.
export function step(v, s, dt, pump) {
  const g = PHYS.GRAVITY;
  let a = -(g / v.length) * Math.sin(s.phi) - SWING.DAMP * s.w;
  if (pump) a += SWING.PUMP * pump * (s.w >= 0 ? 1 : -1) * Math.cos(s.phi);
  s.w += a * dt;
  s.phi += s.w * dt;
  // the rope cannot wrap over the branch
  if (s.phi > 1.45) { s.phi = 1.45; if (s.w > 0) s.w = 0; }
  if (s.phi < -1.45) { s.phi = -1.45; if (s.w < 0) s.w = 0; }
  s.t += dt;
  return s;
}

export function handPos(v, s) {
  const sx = Math.sin(s.phi) * v.length;
  const sy = -Math.cos(s.phi) * v.length;
  return [v.anchor[0] + v.u[0] * sx, v.anchor[1] + sy, v.anchor[2] + v.u[2] * sx];
}

export function feetPos(v, s) {
  const h = handPos(v, s);
  return [h[0], h[1] - SWING.HAND, h[2]];
}

// The release velocity: tangential, plus the little upward hop.
export function releaseVelocity(v, s) {
  const sp = s.w * v.length;
  const along = Math.cos(s.phi) * sp;
  const up = Math.sin(s.phi) * sp + SWING.RELEASE_UP;
  return [v.u[0] * along, up, v.u[2] * along];
}

// ---- feasibility (rules:29 and the debug seam) --------------------------------------
// Run up to the front edge of the takeoff rock, jump at the vine, grab, hang with no
// pumping, and try every release tick in the first `maxS` seconds; a release counts if
// the ballistic flight (the fling decaying exactly as the engine decays it, no steering
// at all) comes down on the landing rock's top. Returns { ok, window } where window is
// how many release ticks land.
export function crossable(v, from, to, maxS = 3) {
  const dt = PHYS.DT;
  const u = v.u;
  const r0 = from.r;
  // standing at the front edge of the takeoff rock, facing the vine
  let p = [from.x + u[0] * (r0 - 0.4), from.top, from.z + u[2] * (r0 - 0.4)];
  let vel = [u[0] * PHYS.WALK, PHYS.JUMP_V, u[2] * PHYS.WALK];
  let s = null;
  for (let i = 0; i < 240 && !s; i++) {
    const vy0 = vel[1];
    vel[1] -= PHYS.GRAVITY * dt;
    p = [p[0] + vel[0] * dt, p[1] + (vy0 + vel[1]) / 2 * dt, p[2] + vel[2] * dt];
    const hand = [p[0], p[1] + SWING.HAND, p[2]];
    if (ropeDistance(v, hand) <= SWING.GRAB_R) s = attach(v, hand, vel);
    if (p[1] < from.top - 30) break;
  }
  if (!s) return { ok: false, window: 0, why: "never reaches the vine" };
  let window = 0;
  const ticks = Math.round(maxS / dt);
  for (let k = 0; k < ticks; k++) {
    step(v, s, dt, 0);
    if (lands(v, s, to)) window++;
  }
  return { ok: window > 0, window };
}

function lands(v, s, to) {
  const dt = PHYS.DT;
  let p = feetPos(v, s);
  const rv = releaseVelocity(v, s);
  let fx = rv[0], fz = rv[2], vy = rv[1];
  const f = Math.exp(-SWING.FLING_DECAY * dt);
  for (let i = 0; i < 240; i++) {
    const vy0 = vy;
    vy -= PHYS.GRAVITY * dt;
    const ny = p[1] + (vy0 + vy) / 2 * dt;
    const nx = p[0] + fx * dt, nz = p[2] + fz * dt;
    if (vy < 0 && p[1] >= to.top && ny <= to.top) {
      return Math.hypot(nx - to.x, nz - to.z) <= to.r - 0.3;
    }
    p = [nx, ny, nz];
    fx *= f; fz *= f;
    if (p[1] < to.top - 20) return false;
  }
  return false;
}
