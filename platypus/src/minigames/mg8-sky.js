// mg8-sky.js - MINIGAME 8's own scenery over the shared fort16 base (MINIGAMES.md M8): the GLITCH SKY and the
// BIGGEST PLUSH TOY IN HISTORY. createSky8(ctx) (shared key "mg8sky") -> { group, update(dt, t, camera), glitch(k),
// plush: { drop(x, y, z, onLand), hide(), state }, reset() }.
//   - the sky: one inverted sphere (32 x 16 = ~1k tris, 1 call) drawn at the far plane (gl_Position.xyww, like
//     kit3.skyDome): slow rainbow bands + soft blocky "static" + a few shifted glitch rows. Everything moves by a time
//     uniform (no canvas, no per-frame texture). Calm on purpose: the static only changes brightness by +-12 %, never
//     a flash (children play this). glitch(k) briefly shifts more rows (a boss blink), easing back on its own.
//   - the pixels: 28 rainbow cubes drifting above the yard (one InstancedMesh, 336 tris, 1 call, matrices written
//     only every other frame).
//   - the glitch tiles: 36 flat rainbow squares on the yard (one InstancedMesh, 72 tris, 1 call, transparent, no depth
//     write) that slowly cycle their colour: the ground glitches too, so the gameplay view (the high camera looks
//     down, the sky is rarely in it) still reads as M8. placeTiles(heightAt) puts them on the fort's ground.
//   - the giant plush: a platypus crowd of ONE (the same model as the kit's plush toys, ~450 tris, 1 call) that falls
//     out of the sky, squashes onto the HQ roof and wobbles.
// No per-frame allocation.
import { createPlatypusCrowd } from "../platypus.js";

const PI = Math.PI, TAU = PI * 2;

export function createSky8(ctx) {
  const { THREE } = ctx;
  const group = new THREE.Group();
  group.name = "mg8sky";

  // ---- the glitch sky
  const U = { uTime: { value: 0 }, uGlitch: { value: 0 } };
  const skyMat = new THREE.ShaderMaterial({
    uniforms: U, depthWrite: false, side: THREE.BackSide, fog: false,
    vertexShader: `varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: `
      uniform float uTime, uGlitch; varying vec3 vD;
      float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      vec3 hue(float x){ return 0.5 + 0.5 * cos(6.28318 * (x + vec3(0.0, 0.33, 0.67))); }
      void main(){
        vec3 d = normalize(vD);
        float y = d.y, az = atan(d.x, d.z);
        float row = floor(y * 26.0);
        float tq = floor(uTime * 6.0);
        float on = step(0.9 - uGlitch * 0.35, h21(vec2(row, floor(uTime * 1.7))));
        float shift = on * (h21(vec2(row, tq)) - 0.5) * (0.5 + uGlitch);
        float band = y * 1.15 + sin(az * 2.0 + uTime * 0.15) * 0.08 + uTime * 0.035 + shift;
        vec3 col = mix(vec3(0.42, 0.3, 0.62), hue(band), 0.62);
        float n = h21(floor(vec2((az + shift) * 46.0, y * 70.0)) + tq * 1.37);
        col *= 0.88 + 0.24 * n;
        col += on * 0.06;
        // a soft bright horizon and a dark purple floor
        col = mix(col, vec3(1.0, 0.86, 1.0), exp(-abs(y) * 11.0) * 0.45);
        if (y < 0.0) col = mix(col, vec3(0.16, 0.1, 0.24), clamp(-y * 4.0, 0.0, 1.0));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), skyMat);
  sky.name = "mg8GlitchSky"; sky.frustumCulled = false; sky.renderOrder = -10; sky.scale.setScalar(60);
  group.add(sky);

  // ---- the pixels: rainbow cubes drifting high over the yard
  const NPX = 28;
  const px = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }), NPX);
  px.name = "mg8Pixels"; px.frustumCulled = false; px.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const pxs = [];
  const col = new THREE.Color();
  for (let i = 0; i < NPX; i++) {
    const a = (i / NPX) * TAU;
    pxs.push({ x: 9 + Math.sin(a * 3.1) * 34, y: 16 + (i % 5) * 3.5, z: 70 + Math.cos(a * 2.3) * 30, s: 0.7 + (i % 4) * 0.35, ph: i * 1.7, sp: 0.6 + (i % 3) * 0.35 });
    col.setHSL((i / NPX) % 1, 0.9, 0.62);
    px.setColorAt(i, col);
  }
  group.add(px);
  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e4 = new THREE.Euler(), v4 = new THREE.Vector3(), s4 = new THREE.Vector3();
  let frame = 0;

  // ---- the glitch tiles on the yard (x -24..34, z 62..84; never on HQ or the paths the bosses walk in from)
  const NT = 36;
  const tileMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.32, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const tiles = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2), tileMat, NT);
  tiles.name = "mg8Tiles"; tiles.frustumCulled = false; tiles.renderOrder = 1;
  const tl = [];
  for (let i = 0; i < NT; i++) {
    const a = i * 2.39996;
    tl.push({ x: -24 + ((i * 37) % 58) + Math.sin(a) * 1.5, z: 62 + ((i * 13) % 22) + Math.cos(a) * 1.2, s: 1 + (i % 3) * 0.6, h: (i * 0.137) % 1 });
    tiles.setColorAt(i, col.setHSL(tl[i].h, 0.95, 0.6));
  }
  tiles.instanceColor.setUsage(THREE.DynamicDrawUsage);
  group.add(tiles);
  function placeTiles(heightAt) {
    for (let i = 0; i < NT; i++) {
      const t = tl[i], y = (heightAt ? heightAt(t.x, t.z) : 0) + 0.04;
      m4.compose(v4.set(t.x, y, t.z), q4.set(0, 0, 0, 1), s4.set(t.s, 1, t.s));
      tiles.setMatrixAt(i, m4);
    }
    tiles.instanceMatrix.needsUpdate = true;
  }

  // ---- the biggest plush toy in history
  const plushCrowd = createPlatypusCrowd(THREE, 1, { castShadow: false });
  plushCrowd.group.name = "mg8GiantPlush";
  plushCrowd.hide(0);
  group.add(plushCrowd.group);
  const plush = { on: false, x: 0, y: 0, z: 0, floor: 0, vy: 0, yaw: 0, scale: 9, t: 0, landed: false, onLand: null, squash: 0 };

  function update(dt, t, camera) {
    U.uTime.value = t;
    if (U.uGlitch.value > 0) U.uGlitch.value = Math.max(0, U.uGlitch.value - dt * 1.2);
    if (camera) sky.position.copy(camera.position);
    frame++;
    if (px.visible && (frame & 1) === 0) {
      for (let i = 0; i < NPX; i++) {
        const p = pxs[i], k = t * p.sp + p.ph;
        e4.set(k * 0.7, k, k * 0.4);
        m4.compose(v4.set(p.x + Math.sin(k * 0.3) * 3, p.y + Math.sin(k) * 1.2, p.z + Math.cos(k * 0.25) * 3), q4.setFromEuler(e4), s4.set(p.s, p.s, p.s));
        px.setMatrixAt(i, m4);
      }
      px.instanceMatrix.needsUpdate = true;
    }
    if (frame % 6 === 0) {
      for (let i = 0; i < NT; i++) tiles.setColorAt(i, col.setHSL((tl[i].h + t * 0.06) % 1, 0.95, 0.6));
      tiles.instanceColor.needsUpdate = true;
    }
    if (plush.on) {
      plush.t += dt;
      if (!plush.landed) {
        plush.vy -= 30 * dt; plush.y += plush.vy * dt; plush.yaw += dt * 0.8;
        if (plush.y <= plush.floor) {
          plush.y = plush.floor;
          if (plush.vy < -6) { plush.vy *= -0.3; plush.squash = 1; if (plush.onLand) { const f = plush.onLand; plush.onLand = null; f(); } }
          else { plush.vy = 0; plush.landed = true; }
        }
      }
      plush.squash = Math.max(0, plush.squash - dt * 2.2);
      const wob = 1 + Math.sin(plush.t * 14) * 0.08 * plush.squash;
      plushCrowd.set(0, plush.x, plush.y, plush.z, plush.yaw, plush.scale * wob, 0xffb0f0);
      plushCrowd.update(dt, t); plushCrowd.commit();
    }
  }
  return {
    group, sky, pixels: px, tiles, U,
    update, placeTiles,
    glitch(k) { U.uGlitch.value = Math.max(U.uGlitch.value, k === undefined ? 1 : k); },
    plush: {
      // falls from y + 40 onto `floor` y (the HQ roof); onLand runs at the first touch
      drop(x, y, z, onLand) {
        plush.on = true; plush.landed = false; plush.x = x; plush.z = z; plush.floor = y; plush.y = y + 40; plush.vy = -4; plush.t = 0; plush.yaw = PI + 0.4; plush.onLand = onLand || null; plush.squash = 0;
        plushCrowd.paint(0, 0xffffff); plushCrowd.anim(0, "sit", 0); plushCrowd.fade(0, 1);
        plushCrowd.set(0, x, plush.y, z, plush.yaw, plush.scale, 0xffb0f0); plushCrowd.commit();
      },
      hide() { plush.on = false; plush.onLand = null; plushCrowd.hide(0); plushCrowd.commit(); },
      get state() { return { on: plush.on, landed: plush.landed, y: plush.y }; },
    },
    reset() { U.uGlitch.value = 0; plush.on = false; plush.onLand = null; plushCrowd.hide(0); plushCrowd.commit(); },
  };
}
