// src/games/doom/scripts/mech.js — the per-level MECHANICS: the pyramid's wind, the ice
// traction, speed pads, lava over the pads, sweeping lava walls, and the black holes.
// Hazards that fall on you (meteors, whales, avalanches...) are hazards.js.
//
// Every timer runs on the sim clock passed in; nothing here reads the wall clock.

import { HAZ, PHYS } from "./config.js";
import { levelOrigin } from "./layout.js";

const TAU = Math.PI * 2;

// ---- black hole visuals ----------------------------------------------------------------

const DISK_VS = `
varying vec2 vP;
void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const DISK_FS = `
uniform float uTime;
uniform float uOpen;
varying vec2 vP;
void main() {
  float r = length(vP);
  float a = atan(vP.y, vP.x);
  float t = clamp((r - 1.5) / 4.2, 0.0, 1.0);
  float bands = 0.55 + 0.45 * sin(a * 3.0 - uTime * 4.0 / (0.4 + t) + r * 3.2);
  float bands2 = 0.6 + 0.4 * sin(a * 11.0 + uTime * 2.3 - r * 7.0);
  vec3 hot = vec3(1.0, 0.97, 0.9);
  vec3 warm = vec3(1.0, 0.55, 0.15);
  vec3 cool = vec3(0.55, 0.25, 1.0);
  vec3 c = mix(hot, warm, smoothstep(0.0, 0.45, t));
  c = mix(c, cool, smoothstep(0.55, 1.0, t));
  float fall = (1.0 - t) * smoothstep(0.0, 0.08, t);
  float alpha = fall * bands * bands2 * uOpen;
  gl_FragColor = vec4(c * (1.2 + 0.8 * bands), alpha);
}`;
const LENS_VS = DISK_VS;
const LENS_FS = `
uniform float uTime;
uniform float uOpen;
varying vec2 vP;
void main() {
  float d = length(vP) / 7.0;
  float a = atan(vP.y, vP.x);
  float ring = exp(-pow((d - 0.3) * 26.0, 2.0));
  float ring2 = exp(-pow((d - 0.36) * 60.0, 2.0)) * 0.6;
  float swirl = max(0.0, sin(a * 6.0 + log(max(d, 0.02)) * 9.0 - uTime * 2.5)) * smoothstep(1.0, 0.35, d) * smoothstep(0.24, 0.4, d) * 0.35;
  float shadow = smoothstep(0.3, 0.2, d);
  vec3 c = vec3(0.75, 0.85, 1.0) * (ring + ring2) + vec3(0.6, 0.4, 1.0) * swirl;
  float alpha = clamp(ring + ring2 + swirl + shadow * 0.95, 0.0, 1.0) * uOpen;
  gl_FragColor = vec4(mix(c, vec3(0.0), shadow * (1.0 - ring)), alpha);
}`;

function makeBlackHole(gfx) {
  const THREE = gfx.THREE;
  const group = new THREE.Group();
  const uni = { uTime: { value: 0 }, uOpen: { value: 0 } };
  const diskGeo = new THREE.RingGeometry(1.5, 5.7, 72, 1);
  const diskMat = new THREE.ShaderMaterial({ uniforms: uni, vertexShader: DISK_VS, fragmentShader: DISK_FS, transparent: true,
    depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const disk = new THREE.Mesh(diskGeo, diskMat);
  disk.rotation.x = -Math.PI / 2 + 0.35;
  const lensGeo = new THREE.PlaneGeometry(14, 14);
  const lensMat = new THREE.ShaderMaterial({ uniforms: uni, vertexShader: LENS_VS, fragmentShader: LENS_FS, transparent: true, depthWrite: false });
  const lens = new THREE.Mesh(lensGeo, lensMat);
  lens.onBeforeRender = (r, s, cam) => { lens.quaternion.copy(cam.quaternion); };
  const coreGeo = new THREE.SphereGeometry(1.45, 24, 16);
  const coreMat = new THREE.MeshBasicMaterial({ color: "#000000" });
  const core = new THREE.Mesh(coreGeo, coreMat);
  const N = 170;
  const pGeo = new THREE.BufferGeometry();
  const pPos = new Float32Array(N * 3);
  pGeo.setAttribute("position", new THREE.BufferAttribute(pPos, 3));
  const pMat = new THREE.PointsMaterial({ color: "#ffc27a", size: 0.35, map: gfx.DOT, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const pts = new THREE.Points(pGeo, pMat);
  pts.frustumCulled = false;
  const pr = new Float32Array(N), pa = new Float32Array(N), py = new Float32Array(N);
  const rnd = gfx.rng(4242);
  for (let i = 0; i < N; i++) { pr[i] = 1.6 + rnd() * 6; pa[i] = rnd() * TAU; py[i] = (rnd() - 0.5) * 0.8; }
  group.add(lens, disk, core, pts);
  group.visible = false;
  return {
    group,
    tick(dt, t, open) {
      uni.uTime.value = t;
      uni.uOpen.value = open;
      group.visible = open > 0.01;
      const s = 0.2 + 0.8 * open;
      group.scale.set(s, s, s);
      if (!group.visible) return;
      for (let i = 0; i < N; i++) {
        pr[i] -= dt * (1.2 + 6 / pr[i]);
        pa[i] += dt * 9 / Math.pow(pr[i], 1.3);
        if (pr[i] < 1.5) { pr[i] = 6 + rnd() * 2; pa[i] = rnd() * TAU; py[i] = (rnd() - 0.5) * 1.2; }
        const tilt = Math.sin(0.35);
        const x = Math.cos(pa[i]) * pr[i], z = Math.sin(pa[i]) * pr[i];
        pPos[i * 3] = x; pPos[i * 3 + 1] = py[i] * (pr[i] / 6) - z * tilt; pPos[i * 3 + 2] = z;
      }
      pGeo.attributes.position.needsUpdate = true;
    },
    dispose() { for (const x of [diskGeo, diskMat, lensGeo, lensMat, coreGeo, coreMat, pGeo, pMat]) x.dispose(); },
  };
}

// ---- the mechanics ---------------------------------------------------------------------

export function createMech(ctx, gfx, level, hooks) {
  const THREE = gfx.THREE;
  const O = levelOrigin(level.n);
  const parts = ctx.engine.parts;
  const ids = [];
  const own = [];
  const add = (obj) => { ids.push(parts.addCustom(obj)); return obj; };
  const rnd = gfx.rng(level.n * 31337);
  const top = level.summit.top;

  // wind (level 2)
  const W = HAZ.WIND;
  const wind = { phase: "calm", t: 0, vec: [0, 0, 0], strength: 0, gusts: 0 };
  const windOn = level.n === 2;

  // speed pads
  let boosted = false;

  // lava over pads
  const covered = level.nodes.filter((nd) => nd.lavaCover);
  const coverMesh = covered.length ? gfx.instanced(gfx.GEO.cyl, gfx.basic("lava-cover", { map: gfx.TEX.lava, color: "#ffffff" }), covered.length, false) : null;
  if (coverMesh) add(coverMesh);
  const coverPhase = covered.map((nd) => (nd.i * 0.61) % 1);
  const coverCycle = HAZ.LAVAPAD.onS + HAZ.LAVAPAD.offS;
  const coverOn = (k, t) => ((t / coverCycle + coverPhase[k]) % 1) * coverCycle < HAZ.LAVAPAD.onS;

  // lava walls
  const LW = HAZ.LAVAWALL;
  const walls = level.lavaWalls.map((w) => {
    const mesh = new THREE.Mesh(gfx.GEO.box, gfx.basic("lava-wall", { map: gfx.TEX.lava, color: "#ffffff", transparent: true, opacity: 0.93 }));
    mesh.scale.set(LW.width, LW.height, LW.thick);
    mesh.rotation.y = -Math.atan2(w.along[2], w.along[0]);
    add(mesh);
    return { w, mesh, pos: [0, 0, 0] };
  });
  const wallPos = (w, t) => {
    const s = Math.sin(TAU * (t / w.period + w.phase)) * w.amp;
    return [O[0] + w.center[0] + w.perp[0] * s, w.center[1], O[2] + w.center[2] + w.perp[2] * s];
  };

  // black holes, one per gate, hopping between that gate's three spots
  const BH = HAZ.BLACKHOLE;
  const holes = level.gates.map((g, k) => {
    const vis = makeBlackHole(gfx);
    add(vis.group);
    own.push(vis);
    return { g, vis, spot: 0, t: -k * 1.1, open: 0, warps: 0 };
  });

  function nodeAt(i) { return level.nodes[i]; }

  function killIf(cond, cause) { if (cond && hooks.kill) hooks.kill(cause); }

  return {
    wind: () => wind.vec,
    windPhase: () => wind.phase,
    gusts: () => wind.gusts,
    holes: () => holes.map((h) => ({ open: h.open > 0.5, spot: h.spot, pos: h.g.spots[h.spot].map((v, j) => v + (j === 0 ? O[0] : j === 2 ? O[2] : 0)), target: h.g.target, warps: h.warps })),
    walls: () => walls.map((x) => x.pos.slice()),
    covers: (t) => covered.map((nd, k) => ({ i: nd.i, on: coverOn(k, t) })),
    boosted: () => boosted,

    // standing: node index the avatar stands on, or -1
    update(dt, t, p, grounded, standing, dead) {
      // --- traction: slipperier the higher you are (levels 3 and 5)
      if (level.traction) {
        const f = Math.max(0, Math.min(1, (p[1] - 2) / Math.max(1, top - 2)));
        const tr0 = level.traction[0], tr1 = level.traction[level.traction.length - 1];
        // the boss arena is packed snow: still slick, but a fight you can steer in
        const onArena = level.prof.arena && p[1] > top - 1.5 && Math.hypot(p[0] - O[0], p[2] - O[2]) < level.summit.r + 1;
        ctx.player.setTraction(onArena ? 0.3 : tr0 + (tr1 - tr0) * f);
      }

      // --- wind: calm -> warn (the sand picks up) -> gust, pushing you OFF the faces
      if (windOn) {
        wind.t += dt;
        const len = wind.phase === "calm" ? W.calmS : wind.phase === "warn" ? W.warnS : W.gustS;
        if (wind.t >= len) {
          wind.t = 0;
          wind.phase = wind.phase === "calm" ? "warn" : wind.phase === "warn" ? "gust" : "calm";
          if (wind.phase === "warn" && hooks.warn) hooks.warn("wind");
          if (wind.phase === "gust") wind.gusts++;
        }
        const lx = p[0] - O[0], lz = p[2] - O[2];
        const ax = Math.abs(lx), az = Math.abs(lz);
        // the outward normal of the pyramid face you are on, plus a little swirl
        let nx = ax >= az ? Math.sign(lx) : 0, nz = ax >= az ? 0 : Math.sign(lz);
        if (!nx && !nz) nx = 1;
        const hf = Math.max(0, Math.min(1, p[1] / top));
        const gustMax = W.max * (0.65 + 0.35 * hf);
        let s;
        if (wind.phase === "calm") s = W.calm;
        else if (wind.phase === "warn") s = W.calm + (gustMax * 0.35 - W.calm) * (wind.t / W.warnS);
        else s = gustMax * (0.75 + 0.25 * Math.sin(wind.t * 9));
        const sx = -nz * 0.35, sz = nx * 0.35;
        wind.vec = [(nx + sx) * s, 0, (nz + sz) * s];
        wind.strength = s;
        ctx.player.setDrift(dead ? 0 : wind.vec[0], dead ? 0 : wind.vec[2]);
      }

      // --- speed pads: standing on one sets your run speed until you land somewhere else
      const nd = standing >= 0 ? nodeAt(standing) : null;
      if (nd && nd.pad && nd.pad.speed) {
        if (!boosted || ctx.player.getWalkSpeed() !== nd.pad.speed) {
          ctx.player.setWalkSpeed(nd.pad.speed);
          if (!boosted) ctx.engine.audio.playSfx("whoosh");
          boosted = true;
        }
      } else if (boosted && grounded && standing >= 0) {
        ctx.player.setWalkSpeed(PHYS.WALK);
        boosted = false;
      }

      // --- lava over pads
      if (coverMesh) {
        covered.forEach((c, k) => {
          const on = coverOn(k, t);
          if (on) gfx.setInst(coverMesh, k, O[0] + c.x, c.top + 1.9 + Math.sin(t * 8 + k) * 0.08, O[2] + c.z, c.r + 0.6, 0.5, c.r + 0.6);
          else gfx.hideInst(coverMesh, k);
          if (on && !dead) {
            const dh = Math.hypot(p[0] - O[0] - c.x, p[2] - O[2] - c.z);
            killIf(dh < c.r + 1.4 && p[1] > c.top - 0.6 && p[1] < c.top + 2.6, "lava");
          }
        });
        coverMesh.instanceMatrix.needsUpdate = true;
      }

      // --- lava walls
      for (const x of walls) {
        const q = wallPos(x.w, t);
        x.pos = q;
        x.mesh.position.set(q[0], q[1], q[2]);
        if (dead) continue;
        const dx = p[0] - q[0], dy = p[1] + 2.5 - q[1], dz = p[2] - q[2];
        const across = Math.abs(dx * x.w.perp[0] + dz * x.w.perp[2]);
        const along = Math.abs(dx * x.w.along[0] + dz * x.w.along[2]);
        killIf(across < LW.thick / 2 + 1 && along < LW.width / 2 + 0.6 && Math.abs(dy) < LW.height / 2 + 2.5, "lava wall");
      }

      // --- black holes
      for (const h of holes) {
        h.t += dt;
        const cycle = BH.openS + BH.closedS;
        if (h.t >= cycle) {
          h.t -= cycle;
          // a new random spot each time it opens
          h.spot = Math.floor(rnd() * h.g.spots.length);
        }
        const openNow = h.t >= 0 && h.t < BH.openS;
        const target = openNow ? 1 : 0;
        h.open += (target - h.open) * Math.min(1, dt * 6);
        const sp = h.g.spots[h.spot];
        const wp = [O[0] + sp[0], sp[1], O[2] + sp[2]];
        h.vis.group.position.set(wp[0], wp[1], wp[2]);
        h.vis.tick(dt, t, h.open);
        if (!dead && openNow && h.open > 0.6) {
          const d = Math.hypot(p[0] - wp[0], p[1] + 2.5 - wp[1], p[2] - wp[2]);
          if (d < BH.touchR && hooks.warp) {
            h.warps++;
            hooks.warp([O[0] + h.g.target[0], h.g.target[1], O[2] + h.g.target[2]], h.g.to);
          }
        }
      }
    },

    // after a respawn: drop the boost, settle the wind
    reset() {
      if (boosted) { ctx.player.setWalkSpeed(PHYS.WALK); boosted = false; }
      wind.phase = "calm"; wind.t = 0;
      if (windOn) ctx.player.setDrift(0, 0);
    },

    destroy() {
      for (const id of ids) { try { parts.remove(id); } catch { /* gone */ } }
      ids.length = 0;
      for (const o of own) { try { o.dispose(); } catch { /* fine */ } }
      if (coverMesh) coverMesh.dispose();
      ctx.player.setDrift(0, 0);
      ctx.player.setTraction(1);
      if (boosted) ctx.player.setWalkSpeed(PHYS.WALK);
    },
  };
}
