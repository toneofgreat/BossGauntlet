// mg9.js - MINIGAME 9 "ZOMBIE SMACK" (MINIGAMES.md Part B M9, STORY5.md 9).
//
// 2D, side view. Your little platypus house is on the left behind a picket fence of 5 boards (= your 5 hearts). Plush
// platypus ZOMBIES dig up out of the yard in 3 lanes and shuffle left to the house. SMACK them with a cushion mallet:
// click / tap them, or pick a lane with Up/Down (W/S) and press Space (or J). 30 rounds on a 3:00 clock (three
// 1-minute segments: rounds 1-10 | 11-20 | 21-30); clearing a round's quota starts the next one at once, so the
// faster you smack the more come. Keep at least one board standing until 0:00 -> sunrise, the zombies yawn and go back
// to sleep, YOUR HOUSE IS SAFE. Board: platypusses smacked (higher is better). Bloodless: smacked zombies squash flat,
// poof into fluff and a flower sprouts where they stood.
//
// Beats (STEPS): intro (a skippable 8 s cutscene that SHOWS the goal) -> play -> sunrise -> done; play -> over (the
// zombies got in: THE ZOMBIES GOT IN! -> Try again = play, Back = the engine quits).
// Rules live in mg9-sim.js (also run headless by tools/playtest-mg9.cjs); pictures in mg9-atlas.js (one 1024 canvas);
// sounds + the "zombie" music state in mg9-sound.js. Rendering: a near-orthographic camera (fov 14, far back) looking
// at the plane z = 0; a sky quad and a ground quad with small shaders, and three instanced sprite batches (far
// backdrop, house + fence, everything that moves) -> 5 draw calls, a few hundred triangles.
// Test hooks (skipTo): intro, play (= tap),  round11, round21, last30, busy, sunrise, over, done.
import { createHints, createGen, fmtInt } from "./mgkit.js";
import { createAtlas } from "./mg9-atlas.js";
import { createSim, K, KINDS, TOTAL, YARD } from "./mg9-sim.js";
import { createSound9 } from "./mg9-sound.js";

export const meta = { n: 9, title: "ZOMBIE SMACK", kicker: "MINIGAME 9", board: "smacked" };

const STEPS = ["intro", "play", "sunrise", "over", "done"];
const PI = Math.PI;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ease = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const easeOut = (t) => { t = clamp(t, 0, 1); return 1 - (1 - t) * (1 - t); };

// ---- layout (world units; the plane z = 0; +y up) ----
const FOV = 14;
const HMIN = 9.6;            // the least visible height
const WMIN = 14;             // the least visible width (narrow screens get taller, up to HMIN * 1.95)
const LANE_Y0 = [0.3, 1.5, 2.65];       // the feet of the near, middle and far lane (a wide screen; a tall phone spreads them, layout())
const LANE_S = [1, 0.86, 0.74];         // drawn smaller with depth
const LANE_T = [1, 0.86, 0.72];         // ... and darker
const GROUND_TOP = 3.9;
const ZSIZE0 = 1.78;         // a zombie sprite (m) at scale 1 in the near lane (a little bigger on a tall phone)
const MALLET = 1.75;         // the mallet sprite (m)
const M_PIV = 0.469, M_HEAD = 0.211;    // atlas: the handle end / the head centre, as fractions of the sprite below / above its centre
const MUMBLES = ["braaains... I mean... HUGS", "hugs...", "is this the party?", "I lost a button", "mmm... cushions", "nap time?",
  "knock knock!", "who wants a hug?", "my tail is on backwards", "snacks?", "is it Tuesday?", "I smell cookies", "boop?", "hello neighbour!"];
const NEW_KIND = { 6: ["RUNNERS!", "They are fast: smack them first"], 9: ["HELMETS!", "Smack twice: the pan comes off"], 13: ["DIGGERS!", "They pop up near the fence"],
  18: ["BIG MAMA!", "4 smacks, then babies pop out"], 21: ["BALLOONS!", "Smack them in the air"], 28: ["THE KING!", "8 smacks!"] };

const SPRITE_VS = `
attribute vec4 aUV; attribute vec4 aTint; attribute float aFlash;
varying vec2 vUv; varying vec4 vTint; varying float vFlash;
void main() {
  vUv = mix(aUV.xy, aUV.zw, uv); vTint = aTint; vFlash = aFlash;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}`;
const SPRITE_FS = `
uniform sampler2D map;
varying vec2 vUv; varying vec4 vTint; varying float vFlash;
void main() {
  vec4 t = texture2D(map, vUv);
  vec3 c = mix(t.rgb * vTint.rgb, vec3(t.a), vFlash);
  float a = t.a * vTint.a;
  if (a < 0.002) discard;
  gl_FragColor = vec4(c * vTint.a, a);
}`;
const PLANE_VS = `
varying vec2 vW;
void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xy; gl_Position = projectionMatrix * viewMatrix * w; }`;
const NOISE = `
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }`;
const SKY_FS = `
uniform float uDawn, uTime, uHor, uTop;
varying vec2 vW;
${NOISE}
void main() {
  float h = clamp((vW.y - uHor) / max(1.0, uTop - uHor), 0.0, 1.0);
  vec3 night = mix(vec3(0.27, 0.2, 0.42), vec3(0.05, 0.06, 0.17), pow(h, 0.7));
  vec3 day = mix(vec3(1.0, 0.76, 0.52), vec3(0.47, 0.7, 0.98), pow(h, 0.8));
  vec3 c = mix(night, day, uDawn);
  vec2 g = vW * 2.6; vec2 cell = floor(g);
  float r = h21(cell);
  vec2 o = vec2(h21(cell + 7.1), h21(cell + 3.7)) * 0.6 + 0.2;
  float d = length(fract(g) - o);
  float tw = 0.6 + 0.4 * sin(uTime * (1.5 + r * 3.0) + r * 40.0);
  float s = step(0.93, r) * smoothstep(0.07, 0.0, d) * tw * smoothstep(0.05, 0.4, h) * (1.0 - uDawn);
  c += vec3(1.0, 0.97, 0.88) * s;
  gl_FragColor = vec4(c, 1.0);
}`;
const GROUND_FS = `
uniform float uDawn, uTime, uLane, uGlow, uTop;
uniform vec3 uLY;
varying vec2 vW;
${NOISE}
float band(float y, float c) { return smoothstep(0.62, 0.0, abs(y - c - 0.12)); }
void main() {
  float x = vW.x, y = vW.y;
  float edge = uTop + 0.1 * sin(x * 1.7) + 0.06 * sin(x * 4.3 + 1.0);
  float a = smoothstep(edge + 0.03, edge - 0.03, y);
  if (a < 0.002) discard;
  vec3 dirtN = vec3(0.25, 0.18, 0.22), dirtD = vec3(0.55, 0.4, 0.28);
  vec3 c = mix(dirtN, dirtD, uDawn);
  // farther = bluer and darker
  c = mix(c, c * vec3(0.62, 0.66, 0.92), smoothstep(-0.5, uTop, y) * 0.75);
  // the three lanes: soft tilled furrows
  float b0 = band(y, uLY.x), b1 = band(y, uLY.y), b2 = band(y, uLY.z);
  float lanes = max(b0, max(b1, b2));
  float fur = 0.5 + 0.5 * sin((y - 0.1) * 26.0 + vn(vec2(x * 0.7, y)) * 3.0);
  c *= 1.0 + lanes * (0.16 + 0.07 * fur);
  // pebbles and grain
  float n = vn(vec2(x * 3.0, y * 7.0)) * 0.6 + vn(vec2(x * 11.0, y * 23.0)) * 0.4;
  c *= 0.86 + 0.24 * n;
  float peb = step(0.86, h21(floor(vec2(x * 5.0, y * 9.0))));
  c = mix(c, c * 1.45, peb * smoothstep(0.35, 0.1, length(fract(vec2(x * 5.0, y * 9.0)) - 0.5)) * 0.6);
  // the lane the keyboard is on glows
  float sel = uLane < 0.5 ? b0 : uLane < 1.5 ? b1 : b2;
  c += vec3(0.32, 0.28, 0.45) * sel * uGlow * (0.75 + 0.25 * sin(uTime * 5.0));
  // grass along the top edge
  float gr = smoothstep(edge - 0.45, edge - 0.05, y);
  float blades = 0.5 + 0.5 * sin(x * 37.0 + sin(x * 3.1) * 4.0);
  vec3 grass = mix(vec3(0.13, 0.25, 0.2), vec3(0.32, 0.55, 0.28), uDawn) * (0.8 + 0.3 * blades);
  c = mix(c, grass, gr);
  // the front is a little darker (a vignette at the bottom)
  c *= mix(0.72, 1.0, smoothstep(uLY.x - 2.3, uLY.x + 0.3, y));
  gl_FragColor = vec4(c * a, a);
}`;

export function createLevel(ctx) {
  const { THREE, ui, cinema, player } = ctx;
  const audio = ctx.audio, music = ctx.music, health = ctx.health, ab = ctx.abilities;
  function A(name, a, b) { const f = audio && audio[name]; if (typeof f !== "function") return undefined; try { return f.call(audio, a, b); } catch (e) { return undefined; } }
  function M(name, a, b) { const f = music && music[name]; if (typeof f !== "function") return undefined; try { return f.call(music, a, b); } catch (e) { return undefined; } }
  function S(name, a, b) { const f = snd && snd[name]; if (typeof f !== "function") return undefined; try { return f.call(snd, a, b); } catch (e) { return undefined; } }

  const hints = createHints(ui, ctx), G = createGen(ctx);
  // the lanes, the zombie size and the fence follow the screen's shape (layout()): a portrait phone sees a narrow,
  // tall view, so the lanes spread down into the yard (bigger tap targets, no empty dirt at the bottom)
  const LANE_Y = LANE_Y0.slice();
  let ZSIZE = ZSIZE0;
  const sim = createSim();
  let W = null, snd = null, world = null;
  let step = "boot";
  // view
  const view = { tall: 0, fb0: 3.0, fbStep: 0.7, fbH: 1, houseY: 1.05, w: 16, h: HMIN, bottom: -0.7, cx: 8, cy: 4, sw: 0, sh: 0, dist: 40, yardL: 4, yardR: 15, houseW: 3, fenceX: 3.4 };
  let shakeT = 0, shakeA = 0, dawn = 0, dawnTo = 0, clock = 0;
  // input
  let lane = 1, laneGlow = 0, kbUsed = false, prevY = 0, mouseSeen = false;
  const mallet = { x: 0, y: 0, ang: 0.35, slamT: 0, show: 0, hold: 0, mode: "none" };
  // feel
  let combo = 0, comboT = 0, mumbleT = 0, firstDig = true, digHint = false, smackHintT = 0;
  const boardsUp = [true, true, true, true, true];
  const flowers = []; // the yard's own flowers: { x (yard fraction), lane, wob, s }
  const parts = [];
  const tmp = { x: 0, y: 0, z: 0 };
  let birds = null, overShown = false, demo = null, waveShown = 0;
  const lastTap = { sx: null, sy: 0, pointerType: "", ok: false, x: 0, y: 0, z: 0 }, gTap = { x: 0, y: 0, z: 0 };

  // =================================================================================================== rendering
  function makeBatch(n, order, tex) {
    const geo = new THREE.PlaneGeometry(1, 1);
    const aUV = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    const aTint = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    const aFlash = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
    for (const a of [aUV, aTint, aFlash]) a.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute("aUV", aUV); geo.setAttribute("aTint", aTint); geo.setAttribute("aFlash", aFlash);
    const mat = new THREE.ShaderMaterial({ uniforms: { map: { value: tex } }, vertexShader: SPRITE_VS, fragmentShader: SPRITE_FS,
      transparent: true, depthTest: false, depthWrite: false, premultipliedAlpha: true });
    const mesh = new THREE.InstancedMesh(geo, mat, n);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    mesh.count = 0;
    const Mx = mesh.instanceMatrix.array, U = aUV.array, T = aTint.array, F = aFlash.array;
    let i = 0;
    const b = {
      mesh,
      begin() { i = 0; },
      // a sprite centred at (x, y), w x h (negative w mirrors it), turned by rot, tinted (premultiplied below), flashed white
      put(r, x, y, w, h, rot, cr, cg, cb, ca, fl) {
        if (i >= n || !r || ca <= 0.003) return;
        const c = rot ? Math.cos(rot) : 1, s = rot ? Math.sin(rot) : 0, o = i * 16;
        Mx[o] = c * w; Mx[o + 1] = s * w; Mx[o + 2] = 0; Mx[o + 3] = 0;
        Mx[o + 4] = -s * h; Mx[o + 5] = c * h; Mx[o + 6] = 0; Mx[o + 7] = 0;
        Mx[o + 8] = 0; Mx[o + 9] = 0; Mx[o + 10] = 1; Mx[o + 11] = 0;
        Mx[o + 12] = x; Mx[o + 13] = y; Mx[o + 14] = 0; Mx[o + 15] = 1;
        const q = i * 4;
        U[q] = r[0]; U[q + 1] = r[1]; U[q + 2] = r[2]; U[q + 3] = r[3];
        T[q] = cr; T[q + 1] = cg; T[q + 2] = cb; T[q + 3] = ca;
        F[i] = fl || 0;
        i++;
      },
      end() {
        mesh.count = i;
        mesh.instanceMatrix.needsUpdate = true;
        aUV.needsUpdate = true; aTint.needsUpdate = true; aFlash.needsUpdate = true;
      },
      get n() { return i; },
    };
    return b;
  }

  let skyMesh = null, groundMesh = null, far = null, near = null, fxb = null;
  const skyU = { uDawn: { value: 0 }, uTime: { value: 0 }, uHor: { value: GROUND_TOP }, uTop: { value: 12 } };
  const groundU = { uDawn: { value: 0 }, uTime: { value: 0 }, uLane: { value: 1 }, uGlow: { value: 0 }, uTop: { value: GROUND_TOP }, uLY: { value: null } };
  function buildWorld() {
    W = createAtlas(THREE);
    const root = new THREE.Group();
    root.name = "mg9";
    groundU.uLY.value = new THREE.Vector3(LANE_Y[0], LANE_Y[1], LANE_Y[2]);
    skyMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ uniforms: skyU, vertexShader: PLANE_VS, fragmentShader: SKY_FS, depthTest: false, depthWrite: false }));
    skyMesh.renderOrder = -20; skyMesh.frustumCulled = false;
    groundMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ uniforms: groundU, vertexShader: PLANE_VS, fragmentShader: GROUND_FS,
      transparent: true, premultipliedAlpha: true, depthTest: false, depthWrite: false }));
    groundMesh.renderOrder = -5; groundMesh.frustumCulled = false;
    far = makeBatch(40, -10, W.texture);
    near = makeBatch(24, 0, W.texture);
    fxb = makeBatch(320, 10, W.texture);
    root.add(skyMesh, far.mesh, groundMesh, near.mesh, fxb.mesh);
    return {
      name: "mg9", group: root,
      env: { background: 0x10142c, fog: [0x10142c, 800, 1000], hemi: [0xffffff, 0xffffff, 1], sun: [0xffffff, 0.1], far: 400, dark: true },
      heightAt() { return 0; },
      colliders: [],
      // the shaders compile behind the black cover (main.js warm()): give the batches one sprite each
      warm() { far.begin(); far.put(W.R.white, 0, 0, 1, 1, 0, 1, 1, 1, 1, 0); far.end(); return () => { far.begin(); far.end(); }; },
    };
  }

  // the camera and every position that depends on the screen's shape
  function layout() {
    const sw = window.innerWidth, sh = window.innerHeight;
    if (sw === view.sw && sh === view.sh) return;
    view.sw = sw; view.sh = sh;
    const a = Math.max(0.2, sw / Math.max(1, sh));
    let h = HMIN;
    if (a * HMIN < WMIN) h = Math.min(WMIN / a, HMIN * 1.95);
    view.h = h; view.w = h * a;
    view.bottom = -0.7 - (h - HMIN) * 0.4;
    view.cx = view.w / 2; view.cy = view.bottom + h / 2;
    view.dist = (h / 2) / Math.tan((FOV * PI) / 360);
    view.houseW = clamp(view.w * 0.2, 2.3, 3.6);
    view.fenceX = view.houseW + 0.35;
    view.yardL = view.fenceX + 0.85;
    view.yardR = view.w - 0.75;
    const p = clamp((h - HMIN) / (HMIN * 0.95), 0, 1);
    view.tall = p;
    LANE_Y[0] = LANE_Y0[0] - 2.2 * p; LANE_Y[1] = LANE_Y0[1] - 1.1 * p; LANE_Y[2] = LANE_Y0[2] - 0.1 * p;
    ZSIZE = ZSIZE0 * (1 + 0.12 * p);
    groundU.uLY.value.set(LANE_Y[0], LANE_Y[1], LANE_Y[2]);
    // the five boards run from just above the far lane down to the near lane (wide screen: 3.0 .. 0.2)
    view.fb0 = LANE_Y[2] + 0.35; view.fbStep = (view.fb0 - (LANE_Y[0] - 0.1)) / 4; view.fbH = view.fbStep / 0.7;
    view.houseY = LANE_Y[0] + 0.625 * (LANE_Y[1] - LANE_Y[0]);
    const cam = ctx.camera;
    cam.fov = FOV; cam.aspect = a; cam.near = 1; cam.far = view.dist + 100;
    cam.updateProjectionMatrix();
    // planes: the sky fills the view; the ground covers everything below its wavy top edge
    skyMesh.scale.set(view.w + 4, h + 4, 1); skyMesh.position.set(view.cx, view.cy, -0.01);
    skyU.uTop.value = view.bottom + h;
    const gb = view.bottom - 2;
    groundMesh.scale.set(view.w + 4, GROUND_TOP + 0.4 - gb, 1); groundMesh.position.set(view.cx, (GROUND_TOP + 0.4 + gb) / 2, 0);
  }
  function placeCamera() {
    const cam = ctx.camera;
    ctx.takeCamera(); // (a cinema reset hands the camera back to the engine: keep it)
    if (cam.fov !== FOV) { cam.fov = FOV; cam.updateProjectionMatrix(); }
    let ox = 0, oy = 0;
    if (shakeT > 0) { const k = shakeA * (shakeT / 0.3); ox = Math.sin(clock * 73) * k; oy = Math.sin(clock * 61 + 1) * k; }
    cam.position.set(view.cx + ox, view.cy + oy, view.dist);
    cam.lookAt(view.cx + ox, view.cy + oy, 0);
    cam.updateMatrixWorld();
  }
  const X = (u) => view.yardL + u * (view.yardR - view.yardL);
  const toScreenX = (x) => ((x - view.cx) / view.w + 0.5) * view.sw;
  const toScreenY = (y) => (0.5 - (y - view.cy) / view.h) * view.sh;
  const panOf = (x) => clamp(((x - view.cx) / view.w) * 1.4, -0.8, 0.8);

  // night light on every sprite: moonlit blue -> white at sunrise; and the lane depth
  const NT = [0.78, 0.82, 1.0];
  function tint(depthK, out) {
    out[0] = (NT[0] + (1 - NT[0]) * dawn) * depthK;
    out[1] = (NT[1] + (1 - NT[1]) * dawn) * depthK;
    out[2] = (NT[2] + (1 - NT[2]) * dawn) * (depthK * 0.85 + 0.15);
    return out;
  }
  const TC = [1, 1, 1];

  // ---- the far backdrop: moon, sun, clouds, hills (sprites, before the ground)
  const CLOUDS = [{ x: 0.15, y: 0.72, s: 1.0, v: 0.05 }, { x: 0.62, y: 0.84, s: 0.8, v: 0.035 }, { x: 1.05, y: 0.62, s: 0.7, v: 0.06 }];
  function drawFar() {
    const R = W.R, top = view.bottom + view.h, skyH = top - GROUND_TOP;
    far.begin();
    // moon: high on the right, sinks at sunrise; the sun rises behind the hills
    const ms = clamp(view.h * 0.17, 1.4, 2.4);
    far.put(R.glow, view.w * 0.8, GROUND_TOP + skyH * 0.62 - dawn * skyH * 0.9, ms * 2.4, ms * 2.4, 0, 1, 0.97, 0.8, 0.35 * (1 - dawn), 0);
    far.put(R.moon, view.w * 0.8, GROUND_TOP + skyH * 0.62 - dawn * skyH * 0.9, ms, ms, 0, 1, 1, 1, 1 - dawn * 0.6, 0);
    if (dawn > 0) {
      const sy = GROUND_TOP - 1.2 + ease(dawn) * (skyH * (0.45 - 0.33 * view.tall) + 1.2); // (a tall phone: low, peeking over the hills, below the centred "YOUR HOUSE IS SAFE!" text)
      far.put(R.glow, view.w * 0.3, sy, ms * 4, ms * 4, 0, 1, 0.85, 0.5, 0.6 * dawn, 0);
      far.put(R.sun, view.w * 0.3, sy, ms * 1.3, ms * 1.3, Math.sin(clock * 1.2) * 0.08, 1, 1, 1, 1, 0);
    }
    for (const c of CLOUDS) {
      const span = view.w + 8, x = ((c.x * span + clock * c.v * 3) % span) - 4;
      const w = 4.2 * c.s * clamp(view.h / HMIN, 1, 1.4);
      far.put(R.cloud, x, GROUND_TOP + skyH * c.y, w, w * 0.5, 0, 0.55 + 0.45 * dawn, 0.58 + 0.42 * dawn, 0.8 + 0.2 * dawn, 0.35 + 0.4 * dawn, 0);
    }
    // hills, tiled; lit up at sunrise
    const hh = 2.4, hw = hh * 2;
    const hr = 0.85 + 1.0 * dawn, hg = 0.85 + 1.15 * dawn, hb = 1 + 0.3 * dawn;
    for (let x = hw / 2 - 0.3; x - hw / 2 < view.w + 1; x += hw - 0.02) far.put(R.hills, x, GROUND_TOP - 0.45 + hh / 2, hw, hh, 0, hr, hg, hb, 1, 0);
    far.end();
  }
  // ---- the house, the mailbox and the fence (after the ground)
  function drawNear(dt) {
    const R = W.R;
    near.begin();
    tint(1, TC);
    const hw = view.houseW, hs = hw * 1.18;
    near.put(R.house, hw * 0.5 + 0.05, view.houseY + hs / 2, hs, hs, 0, TC[0], TC[1], TC[2], 1, 0);
    near.put(R.mailbox, hw * 0.92, LANE_Y[0] - 0.4 + 0.6, 0.6, 1.2, 0, TC[0], TC[1], TC[2], 1, 0);
    // five boards going back in depth (0 = far .. 4 = near); a missing board is a gap
    for (let i = 0; i < 5; i++) {
      if (!boardsUp[i]) continue;
      const k = 0.74 + i * 0.065, by = boardY(i), bx = view.fenceX + (4 - i) * 0.06, kh = k * view.fbH;
      tint(0.78 + i * 0.055, TC);
      const wob = boardWob[i] > 0 ? Math.sin(clock * 40) * boardWob[i] * 0.12 : 0;
      near.put(R.board, bx, by + 0.6 * kh, 0.6 * k, 1.2 * kh, wob, TC[0], TC[1], TC[2], 1, boardFlash[i]);
      if (boardWob[i] > 0) boardWob[i] = Math.max(0, boardWob[i] - dt * 2.5);
      if (boardFlash[i] > 0) boardFlash[i] = Math.max(0, boardFlash[i] - dt * 2);
    }
    near.end();
  }
  const boardWob = [0, 0, 0, 0, 0], boardFlash = [0, 0, 0, 0, 0];
  const boardY = (i) => view.fb0 - i * view.fbStep; // the foot of board i (0 = far .. 4 = near)

  // ---- everything that moves
  function zPos(z, out) {
    const s = ZSIZE * z.scale * LANE_S[z.lane];
    let fy = LANE_Y[z.lane];
    if (z.kind === K.BALLOON && !z.baby) {
      const fl = 1.9 * LANE_S[z.lane] + Math.sin(clock * 2 + z.id) * 0.12;
      if (z.st === "hug" || z.st === "sink") fy += fl * (1 - easeOut(z.t / 0.3));
      else if (z.st === "rise") fy += fl * ease((z.t - 0.35) / 0.6); // digs up, then the balloon lifts it
      else fy += fl;
    }
    out.x = X(z.u); out.y = fy; out.z = s;
    return out;
  }
  const zp = { x: 0, y: 0, z: 0 };
  function drawZombie(z) {
    const R = W.R;
    zPos(z, zp);
    const s = zp.z, x = zp.x, fy = zp.y;
    tint(LANE_T[z.lane] * (z.baby ? 1.1 : 1), TC);
    if (z.st === "under") { // a moving mound with a paw
      const wob = Math.sin(clock * 9 + z.id) * 0.06;
      fxb.put(R.mound, x, LANE_Y[z.lane] + s * 0.2, s * 0.68, s * 0.45 * (1 + wob), wob, TC[0], TC[1], TC[2], 1, 0);
      return;
    }
    let frame = (Math.floor(z.phase * 2.2) & 3), sx = 1, sy = 1, dy = 0, rot = 0;
    const bob = Math.abs(Math.sin(z.phase * PI * 2.2)) * 0.05 * s;
    switch (z.st) {
      case "rise": case "pop": {
        const k = easeOut(z.t / (z.st === "rise" ? 0.7 : 0.45));
        frame = 5; sy = 0.35 + 0.65 * k; dy = -s * 0.2 * (1 - k); break;
      }
      case "squash": { const k = easeOut(z.t / 0.12); frame = 4; sy = 1 - 0.68 * k; sx = 1 + 0.4 * k; break; }
      case "hug": frame = 0; rot = Math.sin(z.t * 18) * 0.05; sx = 1 - 0.08 * Math.sin(z.t * 9); break;
      case "sink": { const k = ease(z.t / 0.7); frame = 5; sy = 1 - 0.85 * k; dy = -s * 0.25 * k; break; }
      default: if (z.hurtT > 0) { frame = 4; sy = 0.82; sx = 1.14; } else dy = bob; break;
    }
    // shadow
    const shy = LANE_Y[z.lane] + 0.04;
    const fl = fy - LANE_Y[z.lane];
    fxb.put(R.shadow, x + s * 0.04, shy, s * 0.75 * sx / (1 + fl * 0.4), s * 0.16, 0, 1, 1, 1, 0.75 / (1 + fl * 0.6), 0);
    const h = s * sy, w = s * sx;
    const cy = fy + dy + h / 2 - s * 0.02;
    fxb.put(W.zombie(z.kind, frame), x, cy, w, h, rot, TC[0], TC[1], TC[2], 1, z.flash * 0.85);
    // the saucepan helmet on the head
    if (z.helmet && z.st !== "squash") fxb.put(R.pan, x - s * 0.15 * sx, fy + dy + h * 0.78, s * 0.62, s * 0.62 * Math.min(1, sy * 1.1), -0.1, TC[0], TC[1], TC[2], 1, z.flash * 0.6);
    // the balloon above its hands
    if (z.kind === K.BALLOON && !z.baby && (z.st === "walk" || z.st === "rise")) {
      const bs = s * 0.95;
      fxb.put(R.balloon, x + s * 0.02, fy + dy + h * 0.85 + bs * 0.45, bs, bs, Math.sin(clock * 1.7 + z.id) * 0.08, TC[0], TC[1], TC[2], 1, 0);
    }
    // the smacks it still needs (multi-hit kinds)
    if (z.max > 1 && (z.st === "walk" || z.st === "pop") && z.hp > 0) {
      const ps = 0.2 * LANE_S[z.lane] * (z.max > 4 ? 0.8 : 1), gap = ps * 1.05;
      const top = fy + dy + h + (z.helmet ? s * 0.18 : 0.04) + ps * 0.5;
      for (let i = 0; i < z.hp; i++) fxb.put(R.heart, x + (i - (z.hp - 1) / 2) * gap, top, ps, ps, 0, 1, 1, 1, 0.95, 0);
    }
  }

  // ---- particles (one pool; layer 0..2 = after that lane, 3 = on top of everything)
  for (let i = 0; i < 90; i++) parts.push({ on: false, r: null, x: 0, y: 0, vx: 0, vy: 0, g: 0, t: 0, life: 1, w: 1, h: 1, rot: 0, vr: 0, grow: 0, layer: 3, cr: 1, cg: 1, cb: 1, a: 1, kind: 0 });
  function part(r, x, y, o) {
    let p = null;
    for (const q of parts) if (!q.on) { p = q; break; }
    if (!p) { p = parts[(Math.random() * parts.length) | 0]; }
    p.on = true; p.r = r; p.x = x; p.y = y; p.t = 0;
    p.vx = o.vx || 0; p.vy = o.vy || 0; p.g = o.g || 0; p.life = o.life || 0.8;
    p.w = o.w || 0.5; p.h = o.h || p.w; p.rot = o.rot || 0; p.vr = o.vr || 0; p.grow = o.grow || 0;
    p.layer = o.layer === undefined ? 3 : o.layer; p.cr = o.cr || 1; p.cg = o.cg || 1; p.cb = o.cb || 1; p.a = o.a || 1; p.kind = o.kind || 0;
    return p;
  }
  const rnd = (a, b) => a + Math.random() * (b - a);
  function dirt(x, y, n, layer, big) {
    for (let i = 0; i < n; i++) part(W.R.puff, x + rnd(-0.3, 0.3), y + rnd(0, 0.2), { vx: rnd(-1.4, 1.4), vy: rnd(1.5, 3.2) * (big ? 1.2 : 1), g: 9, life: rnd(0.45, 0.7), w: rnd(0.25, 0.45) * (big ? 1.3 : 1), vr: rnd(-6, 6), layer, cr: 0.9, cg: 0.85, cb: 0.85 });
  }
  function fluff(x, y, n, s) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * PI * 2 + rnd(-0.3, 0.3), v = rnd(1.2, 2.6) * s;
      part(W.R.fluff, x, y, { vx: Math.cos(a) * v, vy: Math.sin(a) * v + 0.6, g: -0.6, life: rnd(0.5, 0.8), w: rnd(0.35, 0.6) * s, grow: 1.2, vr: rnd(-2, 2) });
    }
  }
  function stars(x, y, n, s) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * PI * 2 + rnd(-0.2, 0.2) + PI / 2, v = rnd(2.2, 3.4) * s;
      part(i % 2 ? W.R.star : W.R.sparkle, x, y, { vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 4, life: rnd(0.4, 0.6), w: rnd(0.22, 0.34) * s, vr: rnd(-8, 8), cr: 1, cg: 1, cb: i % 2 ? 1 : 0.85 });
    }
  }
  function ring(x, y, s) { part(W.R.glow, x, y, { life: 0.25, w: s, grow: 3, a: 0.9, cr: 1, cg: 0.95, cb: 0.8 }); }
  function stepParts(dt) {
    for (const p of parts) {
      if (!p.on) continue;
      p.t += dt;
      if (p.t >= p.life) { p.on = false; continue; }
      p.vy -= p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      if (p.kind === 1 && p.y < p.h * 0.5 + floorOf(p)) { p.y = p.h * 0.5 + floorOf(p); p.vy = 0; p.vx *= 0.8; p.vr = 0; } // boards land
    }
  }
  function floorOf(p) { return p.layer < 3 ? LANE_Y[p.layer] : LANE_Y[0] - 0.5; }
  function drawParts(layer) {
    for (const p of parts) {
      if (!p.on || p.layer !== layer) continue;
      const k = p.t / p.life;
      let s = 1 + p.grow * k, a = p.a * (k > 0.6 ? 1 - (k - 0.6) / 0.4 : 1);
      if (p.kind === 2) { // a flower: pops up, stays, shrinks away
        s = k < 0.12 ? easeOut(k / 0.12) * 1.15 : k < 0.2 ? 1.15 - (k - 0.12) / 0.08 * 0.15 : k > 0.85 ? 1 - (k - 0.85) / 0.15 : 1;
        a = 1;
        tint(LANE_T[p.layer] || 1, TC);
        fxb.put(p.r, p.x, p.y + p.h * s * 0.5, p.w * s, p.h * s, Math.sin(clock * 3 + p.x) * 0.08, TC[0], TC[1], TC[2], a, 0);
        continue;
      }
      fxb.put(p.r, p.x, p.y, p.w * s, p.h * s, p.rot, p.cr, p.cg, p.cb, a, 0);
    }
  }

  function drawFx(dt) {
    const R = W.R;
    fxb.begin();
    for (let L = 2; L >= 0; L--) {
      // the yard's flowers in this lane (they wobble when somebody digs up next to them)
      tint(LANE_T[L], TC);
      for (const f of flowers) {
        if (f.lane !== L) continue;
        const fs = 0.55 * LANE_S[L] * f.s, wob = Math.sin(clock * 14 + f.x * 20) * f.wob * 0.5 + Math.sin(clock * 1.3 + f.x * 9) * 0.05;
        fxb.put(R.flower, X(f.x), LANE_Y[L] - 0.32 + fs * 0.5, fs, fs, wob, TC[0], TC[1], TC[2], 1, 0);
        if (f.wob > 0) f.wob = Math.max(0, f.wob - dt * 1.5);
      }
      for (const z of sim.zombies) if (z.on && z.lane === L) drawZombie(z);
      drawParts(L);
    }
    drawParts(3);
    // the arrow over whoever reaches the fence first (a child always knows which one to smack)
    const tgt = urgent();
    if (tgt && (step === "play" || step === "intro") && (tgt.u < 0.45 || step === "intro")) {
      zPos(tgt, zp);
      const bob = Math.abs(Math.sin(clock * 5)) * 0.25, as = 0.55;
      const top = zp.y + zp.z * (tgt.kind === K.BALLOON ? 1.85 : 1.02) + (tgt.max > 1 ? 0.25 : 0) + as * 0.5 + bob;
      fxb.put(R.arrow, zp.x, top, as, as, 0, 1, 1, 1, 0.95, 0);
    }
    // the mallet
    if (mallet.show > 0.01) {
      const S2 = MALLET, D = (M_PIV + M_HEAD) * S2;
      const hx = mallet.x + D * 0.993, hy = mallet.y + D * 0.12;
      const th = mallet.ang, c = Math.cos(th), s = Math.sin(th), a = M_PIV * S2;
      const cx = hx - a * s, cy = hy + a * c;
      tint(1, TC);
      fxb.put(R.mallet, cx, cy, S2, S2, th, 1, 1, 1, mallet.show, 0);
    }
    fxb.end();
  }

  // =================================================================================================== the rules' events
  function urgent() {
    let best = null, bt = Infinity;
    for (const z of sim.zombies) {
      if (!sim.smackable(z)) continue;
      const eta = z.u / Math.max(1e-3, z.sp);
      if (eta < bt) { bt = eta; best = z; }
    }
    return best;
  }
  // (a long mumble near the right edge of a narrow phone must not run off the screen: keep the whole line on it)
  function floatAt(text, x, y, kind) {
    const half = Math.min(view.sw / 2 - 8, String(text).length * 6 + 6);
    ui.floatText(text, clamp(toScreenX(x), half + 8, view.sw - half - 8), toScreenY(y), kind);
  }
  function onEvent(type, z, a) {
    if (z) zPos(z, tmp);
    switch (type) {
      case "spawn": {
        if (z.st === "under") { S("dig", panOf(tmp.x)); break; }
        dirt(tmp.x, LANE_Y[z.lane], a ? 3 : 6, z.lane, false);
        S("dig", panOf(tmp.x));
        for (const f of flowers) if (f.lane === z.lane && Math.abs(X(f.x) - tmp.x) < 2) f.wob = 1;
        if (!a && mumbleT <= 0 && Math.random() < 0.4) {
          mumbleT = 3.2;
          S("groan", panOf(tmp.x), z.kind === K.KING ? 0.6 : z.kind === K.MAMA ? 1.3 : 1);
          floatAt(MUMBLES[(Math.random() * MUMBLES.length) | 0], tmp.x, tmp.y + tmp.z * 1.3, "plain");
        }
        break;
      }
      case "dig":
        dirt(tmp.x, LANE_Y[z.lane], 7, z.lane, true);
        S("dig", panOf(tmp.x));
        if (firstDig) { firstDig = false; ui.call("A DIGGER!", "Smack it fast!"); }
        break;
      case "hit": {
        const cy = tmp.y + tmp.z * 0.55;
        stars(tmp.x, cy, 4, 0.8);
        ring(tmp.x, cy, 0.6);
        S("boing", panOf(tmp.x), z.kind === K.KING || z.kind === K.MAMA);
        A("cushionHit");
        shake(0.04);
        break;
      }
      case "helmet": {
        const cy = tmp.y + tmp.z * 0.9;
        part(W.R.pan, tmp.x - tmp.z * 0.15, cy, { vx: rnd(1.5, 3), vy: rnd(4, 5.5), g: 12, life: 1.1, w: tmp.z * 0.62, vr: rnd(-12, -8) });
        S("clang", panOf(tmp.x));
        floatAt("CLANG!", tmp.x, cy + 0.6, "plain");
        break;
      }
      case "poof": {
        const cy = tmp.y + tmp.z * 0.45;
        S("boing", panOf(tmp.x), z.kind === K.KING);
        A("punch");
        if (z.kind === K.BALLOON && !z.baby && tmp.y > LANE_Y[z.lane] + 0.5) {
          S("pop", panOf(tmp.x));
          for (let i = 0; i < 6; i++) part(W.R.sparkle, tmp.x, cy + tmp.z * 1.2, { vx: rnd(-3, 3), vy: rnd(-1, 3), g: 3, life: 0.5, w: 0.3, cr: 1, cg: 0.4, cb: 0.5, vr: rnd(-6, 6) });
        }
        ring(tmp.x, cy, 0.9);
        stars(tmp.x, cy, 5, z.kind === K.KING ? 1.4 : 1);
        G.after(0.22, () => { S("poof", panOf(tmp.x)); });
        const fx0 = tmp.x, fy0 = cy, fs = z.kind === K.KING || z.kind === K.MAMA ? 1.4 : 1, lane0 = z.lane;
        G.after(0.24, () => {
          fluff(fx0, fy0, 7, fs);
          part(W.R.flower, fx0, LANE_Y[lane0] - 0.32, { kind: 2, life: 2.2, w: 0.7 * LANE_S[lane0], h: 0.7 * LANE_S[lane0], layer: lane0 });
        });
        floatAt("+1", tmp.x, tmp.y + tmp.z * 1.1, "coin");
        shake(z.kind === K.KING ? 0.18 : z.kind === K.MAMA ? 0.1 : 0.05);
        // combo: smacks within 0.6 s chain
        combo = comboT > 0 ? combo + 1 : 1;
        comboT = 0.6;
        if (combo >= 2) ui.setCombo(combo, "COMBO");
        if (combo >= 5 && combo % 5 === 0) { ui.call("x" + combo + " COMBO!"); A("comboUp", Math.min(4, combo / 5)); }
        if (z.kind === K.KING) { ui.call("THE KING IS DOWN!", "What a smack!"); M("stinger", "victory"); }
        ui.setArmy(sim.smacked, "Smacked");
        hints.progressed();
        break;
      }
      case "babies":
        dirt(tmp.x, LANE_Y[z.lane], 5, z.lane, false);
        floatAt("BABIES!", tmp.x, tmp.y + tmp.z * 1.2, "plain");
        break;
      case "fence": {
        S("knock", panOf(tmp.x));
        knockBoard(z.lane, a);
        health.damage(a, { quiet: true, pierce: true });
        shake(0.12);
        // (the two words must not print over each other: the board loss low by the fence, the hug above the zombie)
        floatAt(a > 1 ? "-2 boards!" : "-1 board", view.fenceX + 0.6, tmp.y + tmp.z * 0.35, "heart");
        if (!z.baby) floatAt(z.kind === K.KING ? "ROYAL HUG!" : "hug!", tmp.x + 0.4, tmp.y + tmp.z * 1.25, "plain");
        if (sim.boards > 0 && sim.boards <= 2) ui.hint(sim.boards === 1 ? "Last board! Smack the ones near the fence first!" : "Only 2 boards left: smack the ones near the fence!", 3);
        break;
      }
      case "drop": S("pop", panOf(tmp.x)); break;
      case "sink":
        dirt(tmp.x, LANE_Y[z.lane], 3, z.lane, false);
        if (a && Math.random() < 0.5) floatAt(Math.random() < 0.5 ? "*yawn*" : "Zzz...", tmp.x, tmp.y + tmp.z, "plain");
        break;
      case "round": {
        const r = a, nk = NEW_KIND[r];
        if (sim.plus) { ui.call("ROUND 30+!", "Keep smacking!"); A("comboUp", 3); }
        else { ui.call("ROUND " + r + "!", nk ? nk[0] + " " + nk[1] : "More zombies!"); A("comboUp", 2); }
        M("setIntensity", 0.25 + 0.75 * (r / 30), 2);
        break;
      }
      case "lift": {
        const r = a, nk = NEW_KIND[r];
        ui.banner(r >= 21 ? "NEXT MINUTE: ROUNDS 21-30" : "NEXT MINUTE: ROUNDS 11-20", nk ? nk[0] + " " + nk[1] : "Here come the harder ones!", 3);
        A("comboUp", 3);
        M("setIntensity", 0.25 + 0.75 * (r / 30), 2);
        break;
      }
      case "mend": {
        const i = mendBoard();
        S("mend");
        ui.call("FENCE FIXED!", "+1 board");
        health.heal(1);
        if (i >= 0) {
          const k = 0.74 + i * 0.065, by = boardY(i) + 0.6 * k * view.fbH, bx = view.fenceX + (4 - i) * 0.06;
          for (let j = 0; j < 4; j++) part(W.R.heart, bx, by, { vx: rnd(-1, 1), vy: rnd(1.5, 2.5), life: 0.9, w: 0.3, vr: rnd(-2, 2) });
        }
        break;
      }
      case "king":
        ui.call("THE KING ZOMBIE!", "8 smacks - don't let him hug the fence!");
        S("groan", panOf(tmp.x), 0.6);
        dirt(tmp.x, LANE_Y[z.lane], 9, z.lane, true);
        break;
      case "tick": A("timerTick"); break;
      case "over": onOver(); break;
      case "won": sunrise(); break;
      default: break;
    }
  }
  function shake(a) { if (a > shakeA * (shakeT / 0.3)) { shakeA = a; shakeT = 0.3; } }
  // a zombie at the fence in this lane knocks off the nearest board(s)
  const LANE_BOARDS = [[4, 3, 2, 1, 0], [2, 1, 3, 0, 4], [0, 1, 2, 3, 4]];
  function knockBoard(L, n) {
    for (let k = 0; k < n; k++) {
      let i = -1;
      for (const j of LANE_BOARDS[L]) if (boardsUp[j]) { i = j; break; }
      if (i < 0) return;
      boardsUp[i] = false;
      const kk = 0.74 + i * 0.065, by = boardY(i) + 0.6 * kk * view.fbH, bx = view.fenceX + (4 - i) * 0.06;
      part(W.R.board, bx, by, { kind: 1, vx: rnd(-1.6, -0.6), vy: rnd(1.5, 2.5), g: 10, life: 1.4, w: 0.6 * kk, h: 1.2 * kk * view.fbH, vr: rnd(2, 5), layer: i <= 1 ? 2 : i === 2 ? 1 : 0 });
      dirt(bx, boardY(i), 3, 3, false);
    }
    for (let i = 0; i < 5; i++) if (boardsUp[i]) boardWob[i] = 1;
  }
  function mendBoard() {
    for (const i of [4, 3, 2, 1, 0]) if (!boardsUp[i]) { boardsUp[i] = true; boardFlash[i] = 1; boardWob[i] = 0.6; return i; }
    return -1;
  }
  function syncBoards() { // the picture follows the rules (after a reset or a test hook)
    let up = 0; for (const b of boardsUp) if (b) up++;
    while (up < sim.boards) { mendBoard(); up++; }
    while (up > sim.boards) { for (const i of [0, 1, 2, 3, 4]) if (boardsUp[i]) { boardsUp[i] = false; break; } up--; }
  }

  // =================================================================================================== smacking
  function smackZombie(z) {
    zPos(z, tmp);
    mallet.x = tmp.x; mallet.y = tmp.y + tmp.z * (z.st === "rise" || z.st === "pop" ? 0.3 : 0.55);
    swing();
    return sim.smack(z);
  }
  function swing() { mallet.slamT = 0.2; mallet.show = 1; if (mallet.mode === "touch" || mallet.mode === "key") mallet.hold = 0.7; }
  function miss(x, y) {
    mallet.x = x; mallet.y = y;
    swing();
    sim.misses++;
    S("thump", panOf(x));
    if (y < GROUND_TOP + 0.2) dirt(x, y, 3, 3, false);
  }
  // the zombie a tap at world point (x, y) means: within max(0.9 m, 44 CSS px) of its body, nearest the fence wins ties
  function pickAt(x, y) {
    const R = Math.max(0.9, (44 * view.h) / Math.max(1, view.sh));
    let best = null, bd = Infinity;
    for (const z of sim.zombies) {
      if (!sim.smackable(z)) continue;
      zPos(z, zp);
      const cy = zp.y + zp.z * 0.45;
      const dx = x - zp.x, dy = y - cy;
      const d = Math.max(0, Math.hypot(dx / 0.8, dy) - zp.z * 0.35);
      if (d > R) continue;
      const score = d + z.u * 0.3;
      if (score < bd) { bd = score; best = z; }
    }
    return best;
  }
  function keySmack() {
    if (step === "sunrise") { win(); return; }
    if (step !== "play" || ctx.paused) return;
    kbUsed = true; laneGlow = 1; mallet.mode = "key";
    let best = null;
    for (const z of sim.zombies) if (sim.smackable(z) && z.lane === lane && (!best || z.u < best.u)) best = z;
    if (best) smackZombie(best);
    else miss(X(0.15), LANE_Y[lane] + 0.4);
  }

  // =================================================================================================== beats
  // tap mode has no move stick, but the engine parks its resting ring in the corner on touch: move it off screen
  // (ui.setStick, no DOM of our own; re-done after a resize / blur, which re-home it)
  let stickT = 0;
  function hideStick() { if (ctx.touch) ui.setStick(false, -400, -400, 0, 0); stickT = 1; }
  function hardStop() {
    G.bump();
    ctx.setPointerMode(null);
    ui.setCombo(0);
    combo = 0; comboT = 0;
    if (birds && birds.stop) { try { birds.stop(); } catch (e) { /* gone */ } }
    birds = null;
    demo = null;
  }
  function resetWorld() {
    sim.reset();
    sim.onEvent = onEvent;
    for (const p of parts) p.on = false;
    for (let i = 0; i < 5; i++) { boardsUp[i] = true; boardWob[i] = 0; boardFlash[i] = 0; }
    dawn = dawnTo = 0;
    lane = 1; laneGlow = 0; mumbleT = 0; firstDig = true; digHint = false; smackHintT = 0;
    mallet.show = 0; mallet.slamT = 0; mallet.ang = 0.35;
    overShown = false;
    // the yard's flowers (a new garden every visit)
    flowers.length = 0;
    for (let i = 0; i < 14; i++) flowers.push({ x: 0.05 + Math.random() * 0.95, lane: i % 3, wob: 0, s: rnd(0.75, 1.1) });
  }

  function enter() {
    step = "intro";
    resetWorld();
    view.sw = view.sh = 0;
    player.hidden = true;
    player.enabled = false;
    ctx.setWorld(world);
    player.teleport(0, 0, 0);
    ctx.takeCamera();
    layout(); placeCamera();
    drawFar(); drawNear(0); drawFx(0);
  }

  function start() {
    cinema.titleCard({ kicker: "MINIGAME 9", title: meta.title }, () => {
      cinema.fade("clear", 1.0);
      intro();
    });
  }

  // a short cutscene that SHOWS the goal: zombies dig up, one gets smacked, the clock is explained
  function intro() {
    hardStop();
    step = "intro";
    resetWorld();
    ui.showHud(false);
    ctx.setPointerMode("tap"); // (taps do nothing until play; no move stick under the cutscene)
    hideStick();
    M("play", "zombie", { intensity: 0.15 });
    const g = G.gen;
    demo = { a: null, b: null, c: null };
    const T = ctx.touch;
    cinema.play([
      () => { if (!G.alive(g)) return; sim.running = true; sim.demo = true; demo.a = sim.spawn(K.SHAMBLER, 1, 0.42); demo.b = sim.spawn(K.SHAMBLER, 0, 0.75); onEvent("spawn", demo.a, 0); onEvent("spawn", demo.b, 0); },
      { caption: "Uh oh... PLATYPUS ZOMBIES are digging up the yard!", dur: 2.6 },
      () => { if (!G.alive(g)) return; demo.c = sim.spawn(K.SHAMBLER, 2, 0.9); onEvent("spawn", demo.c, 0); S("groan", 0.3); if (demo.b) { zPos(demo.b, tmp); floatAt("braaains... I mean... HUGS", tmp.x, tmp.y + tmp.z * 1.3, "plain"); } },
      { caption: T ? "They want to hug your house. TAP them to SMACK them with the cushion mallet!" : "They want to hug your house. CLICK them to SMACK them with the cushion mallet!", dur: 3.0, hold: false },
      1.3,
      () => { if (!G.alive(g)) return; mallet.mode = "key"; if (demo.a && sim.smackable(demo.a)) smackZombie(demo.a); },
      1.8,
      { caption: "Keep your house safe until the clock hits 0:00!", dur: 2.4 },
    ], {
      skippable: true, bars: false, release: null,
      onSkip() { /* play() resets the yard */ },
      onDone() { if (G.alive(g)) play(); },
    });
  }

  function play() {
    hardStop();
    step = "play";
    resetWorld();
    sim.running = true;
    ctx.takeCamera();
    ui.hideVictory();
    ui.showHud(true);
    player.enabled = false;
    ab.buttons({ jump: false });
    ui.setAction(null);
    health.enable({ max: 5, hearts: true, regen: 0, respawn: false, invuln: 0 });
    health.onDeath = () => { if (step === "play") onOver(); return true; };
    ctx.setPointerMode("tap");
    hideStick();
    ui.setArmy(0, "Smacked");
    ui.setWave("ROUND 1"); waveShown = 1;
    ui.setCountdown(TOTAL, "", [60, 60, 60]);
    M("play", "zombie", { intensity: 0.25 });
    hints.clear();
    // (short: the desktop objective pill is one line, 560 px wide, and must not cut the goal off with "...")
    hints.objective("play", ctx.touch ? "SMACK the zombies! Keep your house safe until 0:00." : "SMACK the zombies! Keep your house safe to 0:00",
      ctx.touch ? "tap them" : "click · ↑↓ + SPACE");
    hints.set(ctx.touch ? "TAP a zombie to SMACK it with your mallet!" : "CLICK a zombie to SMACK it with your mallet!", "Smack the zombie with the yellow arrow first: it is nearest to your fence!");
    if (!ctx.touch) mallet.mode = mouseSeen ? "mouse" : "none";
  }

  function onOver() {
    if (step !== "play") return;
    hardStop();
    step = "over";
    sim.running = false;
    M("stop", 0.8);
    M("stinger", "defeat");
    ui.setCountdown(null);
    ui.setObjective(null);
    const n = sim.smacked, g = G.gen;
    // the zombies cheer and hug the house
    for (const z of sim.zombies) if (z.on && (z.st === "walk" || z.st === "rise")) { zPos(z, tmp); if (Math.random() < 0.4) floatAt("hug!", tmp.x, tmp.y + tmp.z * 1.2, "plain"); }
    G.after(1.4, () => {
      if (!G.alive(g)) return;
      overShown = true;
      ui.showGameOver({ title: "THE ZOMBIES GOT IN!", sub: "You smacked " + fmtInt(n) + ". (They just wanted a hug.)", retry: "Try again" }, (retry) => {
        if (retry && step === "over") { ctx.mg.retry(); play(); }
      });
    });
  }

  function sunrise() {
    if (step !== "play") return;
    hardStop();
    step = "sunrise";
    sim.running = false;
    ctx.mg.setScore(sim.smacked);
    sim.sleepAll();
    dawnTo = 1;
    ui.setCountdown(0, "", [60, 60, 60]);
    ui.setObjective(null);
    ui.setWave(null);
    M("stop", 1.2);
    A("victory");
    birds = A("morningBirds", 0.5) || null;
    ui.banner("YOUR HOUSE IS SAFE!", fmtInt(sim.smacked) + " platypusses smacked. The zombies yawn and go back to sleep.", 4.2);
    ctx.setPointerMode("tap"); // a tap (or Space) skips the sunrise
    const g = G.gen;
    G.after(4.6, () => { if (G.alive(g)) win(); });
  }

  function win() {
    if (step === "done" || step === "boot") return;
    const was = step;
    hardStop();
    step = "done";
    sim.running = false;
    if (was !== "sunrise") { sim.sleepAll(); dawnTo = 1; }
    if (ctx.mg.score === null) ctx.mg.setScore(sim.smacked);
    player.enabled = false;
    ui.setAction(null);
    ui.setObjective(null);
    ui.setCountdown(null);
    ui.setWave(null);
    ui.setCombo(0);
    health.disable();
    ui.showComplete({ kicker: "MINIGAME 9", title: "COMPLETE", sub: fmtInt(sim.smacked) + " platypusses smacked", button: "Continue" }, () => ctx.complete());
  }

  // =================================================================================================== per frame
  function update(dt) {
    if (step === "boot") return;
    clock += dt;
    layout();
    hints.tick(dt);
    if (mumbleT > 0) mumbleT -= dt;
    if (comboT > 0) { comboT -= dt; if (comboT <= 0) { combo = 0; ui.setCombo(0); } }
    if (shakeT > 0) shakeT = Math.max(0, shakeT - dt);
    // the keyboard picks a lane on the edges of Up / Down (W / S)
    const iy = ctx.input.y;
    if (step === "play" && !ctx.paused) {
      if (iy > 0.5 && prevY <= 0.5) { lane = Math.min(2, lane + 1); kbUsed = true; laneGlow = 1; mallet.mode = "key"; }
      else if (iy < -0.5 && prevY >= -0.5) { lane = Math.max(0, lane - 1); kbUsed = true; laneGlow = 1; mallet.mode = "key"; }
    }
    prevY = iy;
    if ((step === "play" || step === "sunrise" || step === "intro") && ctx.touch) { stickT -= dt; if (stickT <= 0) hideStick(); }
    // the rules
    sim.step(dt);
    if (step === "play") {
      ui.setCountdown(sim.timeLeft, "", [60, 60, 60]);
      const rk = sim.plus ? 31 : sim.round;
      if (rk !== waveShown) { waveShown = rk; ui.setWave(sim.plus ? "ROUND 30+" : "ROUND " + sim.round); }
      if (sim.smacked === 0 && sim.timeLeft < TOTAL - 6) { smackHintT -= dt; if (smackHintT <= 0) { smackHintT = 9; ui.hint(ctx.touch ? "TAP a zombie to smack it!" : "CLICK a zombie to smack it! (or Up/Down + Space)", 3.5); } }
      if (!digHint && sim.round >= 13) digHint = true;
    }
    // sunrise
    if (dawn !== dawnTo) dawn = dawnTo > dawn ? Math.min(dawnTo, dawn + dt / 3.2) : Math.max(dawnTo, dawn - dt / 1.5);
    skyU.uDawn.value = dawn; skyU.uTime.value = clock;
    groundU.uDawn.value = dawn; groundU.uTime.value = clock; groundU.uLane.value = lane;
    const glowTo = step === "play" && (kbUsed || !ctx.touch) ? (kbUsed ? 0.45 : 0.18) : 0;
    laneGlow += ((laneGlow > glowTo ? Math.max(glowTo, laneGlow - dt * 1.2) : glowTo) - laneGlow);
    groundU.uGlow.value = laneGlow;
    // the mallet: raised, slams down, comes back up
    if (mallet.slamT > 0) {
      mallet.slamT = Math.max(0, mallet.slamT - dt);
      const k = 1 - mallet.slamT / 0.2;
      mallet.ang = k < 0.25 ? 0.35 + (1.69 - 0.35) * easeOut(k / 0.25) : 1.69 - (1.69 - 0.35) * ease((k - 0.25) / 0.75);
    } else mallet.ang = 0.35 + Math.sin(clock * 3) * 0.04;
    if (mallet.mode === "key" && step === "play" && mallet.slamT <= 0) {
      let best = null;
      for (const z of sim.zombies) if (sim.smackable(z) && z.lane === lane && (!best || z.u < best.u)) best = z;
      const tx = best ? X(best.u) : X(0.15), ty = best ? (zPos(best, zp), zp.y + zp.z * 0.55) : LANE_Y[lane] + 0.4;
      mallet.x += (tx - mallet.x) * Math.min(1, dt * 14); mallet.y += (ty - mallet.y) * Math.min(1, dt * 14);
      mallet.show = Math.min(1, mallet.show + dt * 5);
    } else if (mallet.mode === "mouse" && (step === "play" || step === "intro")) mallet.show = Math.min(1, mallet.show + dt * 6);
    else if (mallet.hold > 0) mallet.hold -= dt;
    else if (mallet.slamT <= 0) mallet.show = Math.max(0, mallet.show - dt * 3);
    if (step === "over" || step === "done") mallet.show = Math.max(0, mallet.show - dt * 4);
    stepParts(dt);
    placeCamera();
    drawFar();
    drawNear(dt);
    drawFx(dt);
  }

  function build() {
    world = ctx.shared("mg9", buildWorld);
    snd = ctx.shared("mg9sound", () => createSound9(ctx));
    sim.onEvent = onEvent;
    ctx.debug.mg9 = { sim, atlas: W, view, parts, mallet, get lane() { return lane; } };
  }

  function exit() {
    hardStop();
    step = "boot";
    hints.clear();
    sim.running = false;
    sim.clear();
    health.onDeath = null;
    health.disable();
    player.hidden = false;
    ui.setCountdown(null);
    ui.setWave(null);
  }

  // bots (tools/playtest-mg9.cjs): every smackable zombie with its screen point (CSS px)
  function targets() {
    const out = [];
    for (const z of sim.zombies) {
      if (!sim.smackable(z)) continue;
      zPos(z, zp);
      out.push({ id: z.id, kind: KINDS[z.kind].id, lane: z.lane, u: z.u, hp: z.hp, sp: z.sp, seen: z.seen, sx: toScreenX(zp.x), sy: toScreenY(zp.y + zp.z * 0.45) });
    }
    return out;
  }

  return {
    build, enter, start, update, exit, win, STEPS,
    onAction(name) {
      if (name === "jump" || name === "primary" || name === "interact") { if (step === "play" || step === "sunrise") { keySmack(); return true; } }
      return false;
    },
    onTap(sx, sy, pointerType) {
      // the engine test (playtest-mgengine.cjs "modes") reads the last tap, projected on the ground plane y = 0
      const gok = ctx.screenToPlane(sx, sy, 0, 1, 0, 0, gTap);
      lastTap.sx = sx; lastTap.sy = sy; lastTap.pointerType = pointerType; lastTap.ok = gok; lastTap.x = gTap.x; lastTap.y = gTap.y; lastTap.z = gTap.z;
      if (ctx.paused) return;
      if (step === "sunrise") { win(); return; }
      // the intro says "TAP them": a child who taps a demo zombie right away gets the smack (only a hit, never a
      // miss thump; play() resets the yard and the count anyway)
      if (step === "intro" && sim.demo && sim.running) {
        if (!ctx.screenToPlane(sx, sy, 0, 0, 1, 0, tmp)) return;
        const z = pickAt(tmp.x, tmp.y);
        if (z) { mallet.mode = pointerType === "touch" ? "touch" : "mouse"; smackZombie(z); }
        return;
      }
      if (step !== "play") return;
      mallet.mode = pointerType === "touch" ? "touch" : "mouse";
      if (pointerType !== "touch") mouseSeen = true;
      if (!ctx.screenToPlane(sx, sy, 0, 0, 1, 0, tmp)) return;
      const z = pickAt(tmp.x, tmp.y);
      if (z) smackZombie(z); else miss(tmp.x, tmp.y);
    },
    onPointerMove(sx, sy) {
      if (step !== "play" && step !== "intro") return;
      mouseSeen = true;
      if (mallet.mode !== "mouse") mallet.mode = "mouse";
      if (mallet.slamT > 0) return;
      if (ctx.screenToPlane(sx, sy, 0, 0, 1, 0, tmp)) { mallet.x = tmp.x; mallet.y = tmp.y; }
    },
    state() {
      return { step, round: sim.round, plus: sim.plus, timeLeft: sim.timeLeft, smacked: sim.smacked, boards: sim.boards, alive: sim.alive, lane,
        over: sim.over, won: sim.won, dawn, lastTap: lastTap.sx === null ? null : lastTap, misses: sim.misses, view: { w: view.w, h: view.h, laneSY: LANE_Y.map(toScreenY) }, hp: health.on ? health.hp : null, overShown, combo };
    },
    targets,
    skipTo(name) {
      if (step === "boot") return false;
      if (cinema.playing && name !== "intro") cinema.reset();
      switch (name) {
        case "intro": intro(); return true;
        case "play": case "tap": play(); return true;
        case "round11": play(); sim.timeLeft = 121; return true;
        case "round21": play(); sim.timeLeft = 61; return true;
        case "last30": play(); sim.round = 25; sim.pace = 20; sim.timeLeft = 31; return true;
        case "busy": { // the busiest moment for the budget probe: every kind on screen at once + effects
          play(); sim.round = 28; sim.pace = 26; sim.timeLeft = 40;
          for (let i = 0; i < 20; i++) { const k = i % 7, z = sim.spawn(k, k === K.BALLOON ? 2 : i % 3, 0.25 + (i / 20) * 0.7); if (z) { z.st = k === K.DIGGER && i % 2 ? "under" : "walk"; z.t = 0; } }
          for (let i = 0; i < 6; i++) { fluff(X(0.3 + i * 0.1), 2, 6, 1); stars(X(0.3 + i * 0.1), 2.5, 5, 1); }
          return true;
        }
        case "sunrise": play(); sim.timeLeft = 0.5; return true;
        case "over": play(); sim.boards = 1; health.set(1); syncBoards(); { const z = sim.spawn(K.SHAMBLER, 1, 0.02); if (z) { z.st = "walk"; } } return true;
        case "done": win(); return true;
        default: return false;
      }
    },
  };
}
