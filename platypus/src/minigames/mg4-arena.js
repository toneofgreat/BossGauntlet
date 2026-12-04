// mg4-arena.js - MINIGAME 4 "EVERY BEAST AND GOD": THE CLOUD ARENA (MINIGAMES.md Part B M4). createArena(ctx) -> arena
// (shared key "mg4arena"). Built once, everything procedural:
//   - a floating island of giant cushions (an own createCushionField, focused on the centre for good, gap floor off) on a
//     cloudy rock underside, ringed by cloud puffs that hide the field's square edge
//   - the starry central POOL (the Star Kraken's home): a glowing rim + an animated star-water disc; nobody walks in it
//   - five CLOUD SEATS on the far rim (the turned beasts and gods sit there) with a halo ring each (dim = empty, gold = full)
//   - a nebula sky dome (one shader: gradient + clouds + twinkling stars), a ringed planet and a little moon
// world shape (LEVELS.md A4b): name, group, env, heightAt, confine, colliders, update, onFootstep, onLand
import { createCushionField } from "../cushions.js";
import { createBuilder, M } from "./mg4-mesh.js";

const PI = Math.PI, TAU = PI * 2;
export const ISLAND_R = 18.2;      // where the player may walk
export const POOL_R = 4.2;         // ... and not (the pool)
export const SEAT_R = 25, SEAT_Y = 5.6;
export const PLAZA_R = 6.7, PLAZA_Y = 0.06;   // the stone plaza round the pool
// seat k (0..4) on the far rim (+z side, where the camera looks from the start)
export function seatPos(k, out) {
  const a = (k - 2) * 0.62;
  out.x = Math.sin(a) * SEAT_R; out.z = Math.cos(a) * SEAT_R; out.y = SEAT_Y; out.yaw = a + PI;
  return out;
}

export function createArena(ctx) {
  const THREE = ctx.THREE;
  const group = new THREE.Group();
  group.name = "mg4arena";
  const U = { uTime: { value: 0 } };
  let seed = 0x4b1d;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

  // ------------------------------------------------------------------ the cushion island
  const cushions = createCushionField(THREE, { renderer: ctx.renderer, gridSize: 15 });
  cushions.material.color.set(0xf6ecff);
  cushions.fadeColor.set(0x3a2560);
  cushions.setFade(16.5, 22.5);
  cushions.update(0.016, 0, 0);
  // the gap floor goes (we float in space), and so do the 3 x 3 finest cushions in the middle: the plaza + pool sit there
  cushions.group.traverse((o) => { if (o.name === "cushionGapFloor" || o.name === "cushions-lod0") o.visible = false; });
  group.add(cushions.group);

  // the island's underside + the dark bed between the cushions + the pool rim, one mesh
  {
    const b = createBuilder(THREE);
    // the bed under the cushions (shows in the gaps): a plum disc
    b.add(new THREE.CylinderGeometry(23.5, 23.5, 0.1, 64, 1), M(0, -0.78, 0), 0x2a1844);
    // the underside: a lumpy cloud-rock cone
    const cone = new THREE.ConeGeometry(23.5, 16, 40, 6, true);
    cone.rotateX(PI);
    const P = cone.attributes.position;
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i), a = Math.atan2(z, x);
      const k = 1 + 0.08 * Math.sin(a * 7 + y * 0.6) + 0.05 * Math.sin(a * 13 - y);
      P.setXYZ(i, x * k, y, z * k);
    }
    cone.computeVertexNormals();
    b.add(cone, M(0, -8.8, 0), 0x6a4f9a);
    // the plaza round the pool: rings of pale stone, a golden edge, a pink rim on the water
    const RINGS = [[POOL_R, 4.9, 0xf7d6ee], [4.9, 5.5, 0xfbe6f4], [5.5, 6.1, 0xf2cbe6], [6.1, PLAZA_R, 0xfbe6f4]];
    for (const [r0, r1, c] of RINGS) b.add(new THREE.RingGeometry(r0, r1, 64, 1).rotateX(-PI / 2), M(0, PLAZA_Y, 0), c);
    for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU; b.box(Math.sin(a) * 5.5, PLAZA_Y + 0.005, Math.cos(a) * 5.5, 0.12, 0.01, 1.15, 0xffd98a, 0.2, 0, a, 0); }
    b.add(new THREE.CylinderGeometry(PLAZA_R, PLAZA_R, 0.9, 64, 1, true), M(0, PLAZA_Y - 0.45, 0), 0xe0b0d8);
    b.torus(0, PLAZA_Y, 0, PLAZA_R, 0.09, 0xffd98a, 0.3, PI / 2, 0, 0, 6, 72);
    b.torus(0, PLAZA_Y, 0, POOL_R, 0.22, 0xff9ed8, 0.25, PI / 2, 0, 0, 8, 64);
    b.add(new THREE.CylinderGeometry(POOL_R, POOL_R, 0.5, 56, 1, true), M(0, PLAZA_Y - 0.25, 0), 0x6a3f9a);
    const g = b.build();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, emissive: 0x1a0a2a, side: THREE.DoubleSide }));
    m.name = "mg4Island"; m.receiveShadow = true;
    group.add(m);
  }

  // the pool: a disc of star-water
  const poolMat = new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime },
    vertexShader: "varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
    fragmentShader: [
      "uniform float uTime; varying vec2 vP;",
      "float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }",
      "void main(){",
      "  float r = length(vP); float a = atan(vP.y, vP.x);",
      "  vec2 q = vec2(a * 3.0 + uTime * 0.25 + r * 0.6, r * 2.2 - uTime * 0.3);",
      "  float sw = 0.5 + 0.5 * sin(q.x * 2.0 + sin(q.y * 3.0));",
      "  vec3 c = mix(vec3(0.05, 0.03, 0.2), vec3(0.25, 0.12, 0.55), sw * (1.0 - r / 4.6));",
      "  c += vec3(0.1, 0.45, 0.8) * pow(max(0.0, sin(r * 5.0 - uTime * 2.0)), 12.0) * 0.35;",
      "  vec2 g = floor(vP * 6.0); float s = h(g); vec2 f = fract(vP * 6.0) - 0.5;",
      "  float st = step(0.86, s) * smoothstep(0.12, 0.0, length(f)) * (0.6 + 0.4 * sin(uTime * 3.0 + s * 40.0));",
      "  c += vec3(1.0, 0.95, 0.8) * st;",
      "  gl_FragColor = vec4(c, 1.0);",
      "}",
    ].join("\n"),
  });
  const pool = new THREE.Mesh(new THREE.CircleGeometry(POOL_R, 48).rotateX(-PI / 2), poolMat);
  pool.position.y = PLAZA_Y - 0.12; pool.name = "mg4Pool";
  group.add(pool);

  // ------------------------------------------------------------------ clouds: the rim + the five seats (one instanced mesh)
  const SEAT = { x: 0, y: 0, z: 0, yaw: 0 };
  const puffs = [];
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * TAU + rnd() * 0.08, r = 21.2 + rnd() * 2.6;
    puffs.push([Math.sin(a) * r, -0.6 + rnd() * 1.4, Math.cos(a) * r, 2.2 + rnd() * 1.8, 1.2 + rnd() * 0.9]);
  }
  for (let k = 0; k < 5; k++) {
    seatPos(k, SEAT);
    const tx = -Math.sin(SEAT.yaw + PI) * 0, tz = 0; void tx; void tz;
    for (let j = 0; j < 7; j++) {
      const a = (j / 7) * TAU, rr = j === 0 ? 0 : 1.9;
      puffs.push([SEAT.x + Math.sin(a) * rr, SEAT.y - 0.9 - (j === 0 ? 0.1 : 0.2), SEAT.z + Math.cos(a) * rr, j === 0 ? 2.4 : 1.6, j === 0 ? 1.0 : 0.85]);
    }
    // a column of puffs down to the rim
    puffs.push([SEAT.x * 0.96, SEAT.y - 3.2, SEAT.z * 0.96, 1.7, 1.6]);
  }
  const cloudGeo = new THREE.IcosahedronGeometry(1, 2);
  const cloudMat = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x2a1840 });
  const clouds = new THREE.InstancedMesh(cloudGeo, cloudMat, puffs.length);
  clouds.name = "mg4Clouds"; clouds.frustumCulled = false; clouds.receiveShadow = false; clouds.castShadow = false;
  const cc = new THREE.Color();
  puffs.forEach((p, i) => {
    clouds.setMatrixAt(i, M(p[0], p[1], p[2], 0, rnd() * TAU, 0, p[3], p[4] * p[3] * 0.55, p[3]));
    cc.setHSL(0.78 + rnd() * 0.12, 0.55, 0.86 + rnd() * 0.08);
    clouds.setColorAt(i, cc);
  });
  group.add(clouds);

  // the seat halos: dim violet = empty, gold = taken
  const haloGeo = new THREE.TorusGeometry(2.1, 0.09, 6, 40).rotateX(PI / 2);
  const haloMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false, fog: false });
  const halos = new THREE.InstancedMesh(haloGeo, haloMat, 5);
  halos.name = "mg4Halos"; halos.frustumCulled = false;
  const haloOn = [false, false, false, false, false];
  function paintHalo(k, t) {
    seatPos(k, SEAT);
    const s = haloOn[k] ? 1 + 0.06 * Math.sin(t * 3 + k) : 0.85;
    halos.setMatrixAt(k, M(SEAT.x, SEAT.y + (haloOn[k] ? 3.0 : 0.4) + Math.sin(t * 1.3 + k) * 0.15, SEAT.z, 0, 0, 0, s, s, s));
    halos.setColorAt(k, cc.set(haloOn[k] ? 0xffd75a : 0x9a7cff));
  }
  for (let k = 0; k < 5; k++) paintHalo(k, 0);
  group.add(halos);

  // ------------------------------------------------------------------ the sky
  const skyMat = new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime },
    side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: "varying vec3 vD; void main(){ vD = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }",
    fragmentShader: [
      "uniform float uTime; varying vec3 vD;",
      "float h3(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }",
      "float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);",
      "  return mix(mix(mix(h3(i), h3(i+vec3(1,0,0)), f.x), mix(h3(i+vec3(0,1,0)), h3(i+vec3(1,1,0)), f.x), f.y),",
      "             mix(mix(h3(i+vec3(0,0,1)), h3(i+vec3(1,0,1)), f.x), mix(h3(i+vec3(0,1,1)), h3(i+vec3(1,1,1)), f.x), f.y), f.z); }",
      "float fbm(vec3 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * n3(p); p *= 2.07; a *= 0.5; } return s; }",
      "void main(){",
      "  vec3 d = normalize(vD);",
      "  float y = d.y;",
      "  vec3 c = mix(vec3(0.16, 0.08, 0.3), vec3(0.04, 0.03, 0.12), smoothstep(-0.2, 0.8, y));",
      "  c = mix(c, vec3(0.32, 0.12, 0.38), smoothstep(0.1, -0.5, y));",
      "  float n = fbm(d * 2.6 + vec3(0.0, 0.0, uTime * 0.01));",
      "  float n2 = fbm(d * 5.0 + 7.3);",
      "  c += vec3(0.55, 0.16, 0.55) * smoothstep(0.45, 0.85, n) * 0.55;",
      "  c += vec3(0.15, 0.3, 0.75) * smoothstep(0.5, 0.9, n2) * 0.45;",
      "  vec3 g = floor(d * 220.0); float s = h3(g); vec3 f = fract(d * 220.0) - 0.5;",
      "  float st = step(0.985, s) * smoothstep(0.35, 0.0, length(f)) * (0.55 + 0.45 * sin(uTime * (1.0 + s * 3.0) + s * 60.0));",
      "  vec3 g2 = floor(d * 70.0); float s2 = h3(g2 + 3.1); vec3 f2 = fract(d * 70.0) - 0.5;",
      "  st += step(0.993, s2) * smoothstep(0.3, 0.0, length(f2)) * 1.4;",
      "  c += vec3(1.0, 0.94, 0.85) * st;",
      "  gl_FragColor = vec4(c, 1.0);",
      "}",
    ].join("\n"),
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(180, 32, 16), skyMat);
  sky.name = "mg4Sky"; sky.frustumCulled = false; sky.renderOrder = -10;
  group.add(sky);
  // a ringed planet + a little moon, one mesh
  {
    const b = createBuilder(THREE);
    const px = -70, py = 46, pz = 120;
    const pg = new THREE.SphereGeometry(16, 28, 18);
    const P = pg.attributes.position;
    const tmp = [];
    for (let i = 0; i < P.count; i++) tmp.push(P.getY(i));
    b.add(pg, M(px, py, pz, 0.3, 0, 0.25), 0xffb070);
    // bands: thin squashed spheres slightly bigger, two colours
    b.sphere(px, py + 3, pz, 16.15, 2.2, 16.15, 0xe07a5a, 0, 28, 6, 0.3, 0, 0.25);
    b.sphere(px, py - 5, pz, 15.4, 1.6, 15.4, 0xffd8a0, 0, 28, 6, 0.3, 0, 0.25);
    b.torus(px, py, pz, 27, 3.2, 0xf6d9ff, 0, PI / 2 + 0.3, 0, 0.25, 2, 64);
    b.torus(px, py, pz, 33, 1.6, 0xc8a8ff, 0, PI / 2 + 0.3, 0, 0.25, 2, 64);
    b.sphere(92, 30, 70, 7, 7, 7, 0xd8dcf0, 0, 20, 14);
    b.sphere(90.6, 32, 64.5, 1.4, 1.4, 0.6, 0xa8acc8, 0, 8, 6);
    b.sphere(94, 27, 64.8, 1.0, 1.0, 0.5, 0xa8acc8, 0, 8, 6);
    const m = new THREE.Mesh(b.build(), new THREE.MeshLambertMaterial({ vertexColors: true, fog: false, emissive: 0x3a2a48 }));
    m.name = "mg4Planet"; m.frustumCulled = false;
    group.add(m);
  }

  // ------------------------------------------------------------------ the world
  function inPool(x, z) { return x * x + z * z < POOL_R * POOL_R; }
  function heightAt(x, z) {
    const r2 = x * x + z * z;
    if (r2 < POOL_R * POOL_R) return PLAZA_Y - 0.12;
    if (r2 < PLAZA_R * PLAZA_R) return PLAZA_Y;
    if (r2 > 24 * 24) return -30;
    return cushions.heightAt(x, z);
  }
  function confine(o, r) {
    r = r || 0.3;
    const d = Math.hypot(o.x, o.z);
    const max = ISLAND_R - r, min = POOL_R + 0.35 + r;
    if (d > max) { o.x *= max / d; o.z *= max / d; }
    else if (d < min) {
      if (d < 1e-3) { o.x = min; o.z = 0; } else { o.x *= min / d; o.z *= min / d; }
    }
  }
  let t0 = 0;
  const world = {
    name: "mg4arena", group,
    env: { background: 0x120a26, fog: [0x241540, 70, 210], hemi: [0xd8c8ff, 0x4a3478, 1.3], sun: [0xfff0e0, 2.2], sunDir: [-0.35, 0.82, 0.42], far: 260, dark: true },
    heightAt, confine, colliders: [], maxStep: 0.6,
    update(dt) {
      t0 += dt;
      U.uTime.value = t0;
      cushions.update(dt, 0, 0);
      for (let k = 0; k < 5; k++) paintHalo(k, t0);
      halos.instanceMatrix.needsUpdate = true;
      if (halos.instanceColor) halos.instanceColor.needsUpdate = true;
    },
    onFootstep(wx, wz, strength, i, wet, pan) {
      cushions.press(wx, wz, 0.3 + 0.4 * strength);
      const a = ctx.audio; if (a && a.cushionStep) try { a.cushionStep(strength * 0.5, pan); } catch (e) { /* */ }
    },
    onLand(x, z, h, impact) { const a = ctx.audio; if (a && a.cushionLand) try { a.cushionLand(impact * 0.6); } catch (e) { /* */ } cushions.press(x, z, 0.6 + impact); },
  };
  return {
    world, group, cushions, pool, clouds, halos, inPool, heightAt, confine,
    setSeat(k, on) { haloOn[k] = !!on; },
    resetSeats() { for (let k = 0; k < 5; k++) haloOn[k] = false; },
    get time() { return t0; },
  };
}
