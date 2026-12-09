// a2vision.js - AREA 2 · LEVEL 3: what the red portal shows (AREA2.md Part C, level 20, beat 4).
// createVision(ctx, peak, tribe) -> vision (shared key "a2vision"). Everything lives in the peak world's group.
//   frame      a dream frame over the whole screen (a full-screen quad: dark red, breathing edges)      setFrame(k)
//   lapse(k)   time passing over the village: seasons flicker, days and nights, huts go up, the tribe grows (k 0..1)
//   original   THE ORIGINAL PLATYPUS (createPlatypus(THREE), no colour options = the hero of levels 1-17), walking,
//              sitting, screaming (orig.goto / sit / stand / screamCharge / scream)
//   collapse   time breaks round him (the level 17 look, our own copy so it can run BACKWARDS): the sky shatters into a
//              field of sky-coloured shards flying out, a double clock ring spins round him; setCollapse(k) / collapseTo(k, s)
//   delete     the original turns to static and pixels and is gone (bloodless): deleteStart(), deleted, deleteK
//   eyes       a red glint in the NEW platypus's eyes (parented to the player's eyes): eyeGlow(k), eyeFlicker()
// update(rawDt) drives all of it on real time. reset() puts everything away.
// Budget: frame 1, shards 1, clocks 1, static 1, pixels 1, the original 3 (+ shadow) = ~9 draw calls, ~32k triangles.
import { createPlatypus } from "./platypus.js";

const PI = Math.PI, TAU = PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const NSH = 520, NPX = 460;

export function createVision(ctx, peak, tribe) {
  const THREE = ctx.THREE;
  const group = new THREE.Group(); group.name = "a2vision";
  let rnd = 0x2020c0;
  const R = () => { rnd = (rnd * 1664525 + 1013904223) >>> 0; return rnd / 4294967296; };

  // ---------------------------------------------------------------- the dream frame
  const frameU = { uK: { value: 0 }, uT: { value: 0 }, uAsp: { value: 1.78 } };
  const frame = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: frameU, transparent: true, depthTest: false, depthWrite: false, fog: false,
    vertexShader: "varying vec2 vP; void main(){ vP = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }",
    fragmentShader: `uniform float uK, uT, uAsp; varying vec2 vP;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main(){
        vec2 p = vP * vec2(1.0, 1.0 / max(uAsp, 0.6) * 1.55);
        float a = atan(p.y, p.x);
        float wob = sin(a * 5.0 + uT * 0.7) * 0.04 + sin(a * 11.0 - uT * 1.1) * 0.02;
        float r = length(p) + wob;
        float v = smoothstep(0.62, 1.28, r);
        float breathe = 0.85 + 0.15 * sin(uT * 1.2);
        vec3 c = mix(vec3(0.55, 0.02, 0.03), vec3(0.06, 0.0, 0.01), smoothstep(0.95, 1.45, r));
        float grain = (h(floor(vP * 260.0) + floor(uT * 24.0)) - 0.5) * 0.06;
        gl_FragColor = vec4(c + grain, clamp(v * breathe * uK, 0.0, 0.92));
      }`,
  }));
  frame.frustumCulled = false; frame.renderOrder = 1000; frame.visible = false; frame.name = "a2visionFrame";
  group.add(frame);

  // ---------------------------------------------------------------- the original platypus
  const orig = createPlatypus(THREE);
  orig.group.name = "a2original";
  orig.group.visible = false;
  for (const m of orig.meshes) if (m) m.castShadow = true;
  group.add(orig.group);
  const oState = { speed: 0, maxSpeed: 3, grounded: true, vy: 0, turn: 0, moving: false, time: 0 };
  const O = { x: 0, z: 0, yaw: 0, tx: 0, tz: 0, walking: false, speed: 1.1, sitting: false, charge: 0, chargeTo: 0, frozen: false, glitch: 0 };

  // ---------------------------------------------------------------- the collapse: shards of sky + the clock ring
  const shardU = { uK: { value: 0 }, uT: { value: 0 }, uA: { value: 0 }, uC: { value: new THREE.Vector3() }, uTop: { value: new THREE.Color(0x6a8ac8) }, uHor: { value: new THREE.Color(0xe8c8b0) } };
  {
    const g = new THREE.BufferGeometry();
    const corner = new Float32Array(NSH * 3 * 2), dir = new Float32Array(NSH * 3 * 3), sp = new Float32Array(NSH * 3 * 4), br = new Float32Array(NSH * 3);
    const C3 = [[-0.6, -0.4], [0.7, -0.5], [0.05, 0.75]];
    for (let i = 0; i < NSH; i++) {
      const y = 0.06 + 0.94 * R(), a = R() * TAU, r = Math.sqrt(1 - y * y);
      const s0 = R() - 0.5, s1 = R() - 0.5, s2 = R(), s3 = 0.6 + 2.4 * R(), b = 0.7 + 0.5 * R();
      const j0 = (R() - 0.5) * 0.4, j1 = (R() - 0.5) * 0.4;
      for (let k = 0; k < 3; k++) {
        const v = i * 3 + k;
        corner[v * 2] = C3[k][0] + (k === 2 ? j0 : 0); corner[v * 2 + 1] = C3[k][1] + (k === 2 ? j1 : 0);
        dir[v * 3] = Math.sin(a) * r; dir[v * 3 + 1] = y; dir[v * 3 + 2] = Math.cos(a) * r;
        sp[v * 4] = s0; sp[v * 4 + 1] = s1; sp[v * 4 + 2] = s2; sp[v * 4 + 3] = s3;
        br[v] = b;
      }
    }
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(NSH * 9), 3));
    g.setAttribute("aCorner", new THREE.BufferAttribute(corner, 2));
    g.setAttribute("aDir", new THREE.BufferAttribute(dir, 3));
    g.setAttribute("aSp", new THREE.BufferAttribute(sp, 4));
    g.setAttribute("aB", new THREE.BufferAttribute(br, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    var shards = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: shardU, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
      vertexShader: `uniform float uK, uT; uniform vec3 uC; attribute vec2 aCorner; attribute vec3 aDir; attribute vec4 aSp; attribute float aB;
        varying float vB; varying float vY;
        void main(){
          float r = 46.0 + 48.0 * uK * (0.5 + aSp.w * 0.3);
          vec3 c = uC + vec3(aDir.x * r, aDir.y * r * 0.8 - 6.0 * uK, aDir.z * r);
          float a1 = aSp.x * 6.0 + uT * aSp.w * 1.6, a2 = aSp.y * 6.0 + uT * aSp.w * 1.1;
          vec3 p = vec3(aCorner * (1.4 + 4.5 * aSp.z) * smoothstep(0.0, 0.15, uK), 0.0);
          float c1 = cos(a1), s1 = sin(a1); p = vec3(p.x, p.y * c1 - p.z * s1, p.y * s1 + p.z * c1);
          float c2 = cos(a2), s2 = sin(a2); p = vec3(p.x * c2 + p.z * s2, p.y, -p.x * s2 + p.z * c2);
          vB = aB; vY = aDir.y;
          gl_Position = projectionMatrix * viewMatrix * vec4(c + p, 1.0);
        }`,
      fragmentShader: `uniform float uA; uniform vec3 uTop, uHor; varying float vB; varying float vY;
        void main(){ vec3 c = mix(uHor, uTop, pow(vY, 0.6)) * vB; gl_FragColor = vec4(c, uA);
          #include <colorspace_fragment>
        }`,
    }));
    shards.frustumCulled = false; shards.visible = false; shards.name = "a2visionShards"; shards.renderOrder = 8;
    group.add(shards);
  }
  // the double clock ring (the level 17 clocks): two quads, one turning each way
  const clockU = { uRot: { value: 0 }, uK: { value: 0 } };
  const clocks = (() => {
    const cg = new THREE.BufferGeometry();
    const p = [], d = [], uv = [], idx = [];
    [[1, 1], [0.72, -1]].forEach(([s, dr], k) => {
      const b = k * 4;
      p.push(-s, 0, -s, s, 0, -s, s, 0, s, -s, 0, s);
      uv.push(-1, -1, 1, -1, 1, 1, -1, 1);
      d.push(dr, dr, dr, dr);
      idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
    });
    cg.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    cg.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    cg.setAttribute("aDir", new THREE.Float32BufferAttribute(d, 1));
    cg.setIndex(idx);
    const m = new THREE.Mesh(cg, new THREE.ShaderMaterial({
      uniforms: clockU, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      vertexShader: "attribute float aDir; varying vec2 vUv; varying float vDir; void main(){ vUv = uv; vDir = aDir; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `uniform float uRot, uK; varying vec2 vUv; varying float vDir;
        void main(){ float r = length(vUv); float a = atan(vUv.y, vUv.x) + uRot * vDir;
          float ring = 1.0 - smoothstep(0.008, 0.022, abs(r - 0.9));
          float f = fract(a * 12.0 / 6.2831853);
          float tick = (1.0 - smoothstep(0.02, 0.05, abs(f - 0.5))) * step(0.78, r) * step(r, 0.88);
          float fm = fract(a * 60.0 / 6.2831853);
          float minor = (1.0 - smoothstep(0.03, 0.08, abs(fm - 0.5))) * step(0.84, r) * step(r, 0.88) * 0.5;
          float hand = (1.0 - smoothstep(0.004, 0.012, abs(vUv.x * sin(uRot * vDir * 3.0) - vUv.y * cos(uRot * vDir * 3.0)))) * step(r, 0.75) * step(0.0, vUv.x * cos(uRot * vDir * 3.0) + vUv.y * sin(uRot * vDir * 3.0));
          float g = ring + tick + minor + hand * 0.7;
          vec3 c = mix(vec3(1.0, 0.86, 0.6), vec3(0.85, 0.8, 1.0), step(0.0, vDir)) * g * 1.6;
          gl_FragColor = vec4(c * uK, 1.0); }`,
    }));
    m.name = "a2visionClocks"; m.frustumCulled = false; m.visible = false; m.renderOrder = 9;
    group.add(m);
    return m;
  })();

  // ---------------------------------------------------------------- the deletion: static + pixels
  const statU = { uT: { value: 0 }, uA: { value: 0 } };
  const stat = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.8), new THREE.ShaderMaterial({
    uniforms: statU, transparent: true, depthWrite: false, fog: false,
    vertexShader: "varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `uniform float uT, uA; varying vec2 vP;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){
        vec2 q = vP / vec2(0.75, 0.4);
        float m = smoothstep(1.0, 0.55, length(q * vec2(0.85, 1.0)));
        float row = floor(vP.y * 60.0);
        float tear = step(0.86, h(vec2(row, floor(uT * 12.0)))) * 0.08;
        float n = h(floor((vP + vec2(tear, 0.0)) * vec2(90.0, 60.0)) + floor(uT * 30.0) * 1.7);
        float scan = 0.75 + 0.25 * sin(vP.y * 300.0 + uT * 40.0);
        vec3 c = vec3(n) * scan;
        c = mix(c, vec3(1.0, 0.1, 0.08) * n * 1.4, step(0.9, h(vec2(row * 3.1, floor(uT * 9.0)))));
        gl_FragColor = vec4(c, m * uA * (0.6 + 0.4 * n));
      }`,
  }));
  stat.visible = false; stat.name = "a2visionStatic"; stat.renderOrder = 9;
  group.add(stat);
  const pxU = { uP: { value: 0 }, uT: { value: 0 } };
  const pxGeo = new THREE.BoxGeometry(0.034, 0.034, 0.034);
  const pxSeed = new Float32Array(NPX * 4), pxCol = new Float32Array(NPX * 3);
  pxGeo.setAttribute("aSeed", new THREE.InstancedBufferAttribute(pxSeed, 4));
  pxGeo.setAttribute("aCol", new THREE.InstancedBufferAttribute(pxCol, 3));
  const pixels = new THREE.InstancedMesh(pxGeo, new THREE.ShaderMaterial({
    uniforms: pxU, fog: false,
    vertexShader: `uniform float uP, uT; attribute vec4 aSeed; attribute vec3 aCol; varying vec3 vC;
      float h(float x){ return fract(sin(x * 91.7) * 43758.5453); }
      void main(){
        vec3 base = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        float d = aSeed.x * 0.55;
        float q = clamp((uP - d) / 0.45, 0.0, 1.0);
        float jit = (1.0 - q) * step(0.02, uP) * 0.025;
        float f = floor(uT * 22.0);
        vec3 j = vec3(h(f + aSeed.y * 77.0) - 0.5, h(f * 1.3 + aSeed.z * 55.0) - 0.5, h(f * 0.7 + aSeed.w * 33.0) - 0.5) * jit * 2.0;
        vec3 off = vec3((aSeed.y - 0.5) * q * 1.4, q * q * 2.6 + q * 0.5, (aSeed.z - 0.5) * q * 1.4);
        float s = (1.0 - q * q) * (step(0.0, uP));
        vec3 p = base + j + off + position * s;
        float fl = h(f * 2.1 + aSeed.w * 13.0);
        vC = mix(aCol, fl > 0.66 ? vec3(1.0) : fl > 0.33 ? vec3(1.0, 0.12, 0.08) : vec3(0.02), smoothstep(0.0, 0.35, uP) * (0.3 + 0.7 * q));
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: "varying vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.0);\n#include <colorspace_fragment>\n}",
  }), NPX);
  pixels.frustumCulled = false; pixels.visible = false; pixels.name = "a2visionPixels";
  group.add(pixels);
  // the original's shape as points (his own frame: faces +z, 1 m long): body, belly, tail, bill
  const shape = [];
  {
    const furA = new THREE.Color(0x5a3c26), furB = new THREE.Color(0x7a5236), belly = new THREE.Color(0xd8c09a), bill = new THREE.Color(0x2c2c32), c = new THREE.Color();
    for (let i = 0; i < NPX; i++) {
      const u = R();
      let x, y, z;
      if (u < 0.66) { // body
        const a = R() * TAU, t = R() * 2 - 1, rr = Math.sqrt(R());
        z = t * 0.3; const w = Math.sqrt(1 - t * t * 0.85);
        x = Math.cos(a) * 0.15 * w * rr; y = 0.15 + Math.sin(a) * 0.12 * w * rr;
        if (y < 0.12) c.copy(belly); else c.copy(furA).lerp(furB, R());
      } else if (u < 0.86) { // tail
        z = -0.32 - R() * 0.24; x = (R() - 0.5) * 0.22 * (1 - (-z - 0.32) * 1.5); y = 0.07 + R() * 0.04; c.copy(furA).lerp(furB, R() * 0.5);
      } else { // bill
        z = 0.3 + R() * 0.2; x = (R() - 0.5) * 0.14; y = 0.09 + R() * 0.05; c.copy(bill);
      }
      shape.push(x, y, z);
      pxCol[i * 3] = c.r; pxCol[i * 3 + 1] = c.g; pxCol[i * 3 + 2] = c.b;
      pxSeed[i * 4] = R(); pxSeed[i * 4 + 1] = R(); pxSeed[i * 4 + 2] = R(); pxSeed[i * 4 + 3] = R();
    }
  }

  // ---------------------------------------------------------------- the red glint in the new platypus's eyes
  const glintMat = new THREE.SpriteMaterial({ color: 0xff2a1a, transparent: true, opacity: 0, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, fog: false });
  {
    const cv = document.createElement("canvas"); cv.width = cv.height = 64;
    const g = cv.getContext("2d"), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.2, "rgba(255,90,70,0.9)"); gr.addColorStop(1, "rgba(255,0,0,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    glintMat.map = new THREE.CanvasTexture(cv);
  }
  const glints = [new THREE.Sprite(glintMat), new THREE.Sprite(glintMat)];
  glints.forEach((s, i) => { s.name = "a2visionGlint" + i; s.renderOrder = 12; s.scale.setScalar(0.05); });
  let eyeX = -1;
  function attachGlints() {
    const eyes = ctx.platypus.meshes && ctx.platypus.meshes[2];
    if (!eyes) return;
    if (eyeX < 0) {
      const P = eyes.geometry.attributes.position;
      let sx = 0, n = 0;
      for (let i = 0; i < P.count; i++) { const x = P.getX(i); if (x > 0) { sx += x; n++; } }
      eyeX = n ? sx / n : 0.06;
    }
    glints[0].position.set(eyeX + 0.004, 0.002, 0.006); glints[1].position.set(-eyeX - 0.004, 0.002, 0.006);
    for (const s of glints) if (s.parent !== eyes) eyes.add(s);
  }
  function detachGlints() { for (const s of glints) if (s.parent) s.parent.remove(s); }

  // ---------------------------------------------------------------- state
  let t = 0, frameK = 0, frameTo = 0;
  let colK = 0, colFrom = 0, colTo = 0, colDur = 0, colT = 0, clockK = 0, clockTo = 0, spinT = 0, spinRate = 0;
  let delK = -1, delT = 0, deleted = false;
  let glowK = 0, glowTo = 0, flick = -1;
  let lapseK = -1, lapseDay = -1, lapseCount = -1;
  const v1 = new THREE.Vector3(), m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion();
  const ENV_DAY = { background: 0x5a86c8, fog: [0xd8d2c8, 60, 700], hemi: [0xf0f0ff, 0x5a5a48, 1.15], sun: [0xfff0d8, 2.0], sunDir: [-0.3, 0.75, -0.5], far: 1600 };
  const ENV_NIGHT = { background: 0x0a1028, fog: [0x2a2a48, 40, 520], hemi: [0x6a70b0, 0x141420, 0.55], sun: [0x9aa8ff, 0.5], sunDir: [0.4, 0.6, 0.3], far: 1600, dark: true };

  const vision = {
    group, orig, frame, shards, clocks, stat, pixels,
    get collapseK() { return colK; },
    get deleteK() { return delK; },
    get deleted() { return deleted; },
    get lapseK() { return lapseK; },
    get glow() { return glowK; },
    setFrame(k, instant) { frameTo = k; if (instant) frameK = k; frame.visible = frameK > 0.001 || frameTo > 0; frameU.uK.value = frameK; },

    // ---- time passing: k 0..1 (seasons x 3 years, 8 days and nights, huts 6 -> 20, the tribe 14 -> 36)
    lapse(k) {
      lapseK = k;
      peak.setSeason(1 + k * 12);
      peak.setHuts(Math.round(6 + 14 * smooth(k)));
      const n = Math.round(14 + 22 * smooth(clamp(k * 1.15, 0, 1)));
      if (n !== lapseCount && tribe) { lapseCount = n; tribe.village.setCount(n); }
      const day = k >= 1 ? 99 : Math.floor(k * 16);
      if (day !== lapseDay) { lapseDay = day; ctx.setEnv(day === 99 ? ENV_DAY : day % 2 ? ENV_NIGHT : ENV_DAY, day === 99 ? 0.6 : 0.42); }
      const winter = ((1 + k * 12) % 4) > 2.6 && ((1 + k * 12) % 4) < 3.9;
      peak.snowForce = winter && k < 1 ? 1 : 0;
    },
    lapseEnd() { lapseK = -1; lapseDay = -1; lapseCount = -1; peak.snowForce = 0; },

    // ---- the original platypus
    origShow(on, x, z, yaw) {
      orig.group.visible = !!on;
      if (on) {
        if (orig.group.parent !== group) group.add(orig.group);
        O.x = x; O.z = z; O.yaw = yaw || 0; O.walking = false; O.sitting = false; O.frozen = false; O.charge = O.chargeTo = 0; O.glitch = 0;
        orig.reset(); orig.pose(null);
        orig.group.position.set(x, peak.heightAt(x, z), z); orig.group.rotation.set(0, O.yaw, 0);
      }
    },
    origGoto(x, z, speed) { O.tx = x; O.tz = z; O.walking = true; O.speed = speed || 1.1; if (O.sitting) { O.sitting = false; orig.pose(null); } },
    origSit(on) { O.sitting = !!on; orig.pose(on ? "sit" : null, 0.8); },
    origFace(x, z) { O.yaw = Math.atan2(x - O.x, z - O.z); },
    origLook(target) { orig.lookAt(target || null); },
    origCharge(v) { O.chargeTo = v; },
    origScream() { if (orig.scream) orig.scream(1, false); O.chargeTo = 0; },
    origFreeze(on) { O.frozen = !!on; },
    get O() { return O; },

    // ---- the collapse (k 0..1), eased over `secs` (instant when 0)
    collapseTo(k, secs) { colFrom = colK; colTo = k; colDur = secs || 0; colT = 0; if (!colDur) { colK = k; } shards.visible = colK > 0.001 || colTo > 0; },
    clockTo(k, instant) { clockTo = k; if (instant) clockK = k; clocks.visible = clockK > 0.001 || k > 0; },
    spin(rate) { spinRate = rate; },
    centre(x, y, z) { shardU.uC.value.set(x, y, z); },
    skyColours(top, hor) { shardU.uTop.value.copy(top); shardU.uHor.value.copy(hor); },

    // ---- the deletion
    deleteStart() {
      delK = 0; delT = 0; deleted = false;
      orig.group.updateMatrixWorld(true);
      for (let i = 0; i < NPX; i++) {
        v1.set(shape[i * 3], shape[i * 3 + 1], shape[i * 3 + 2]).applyMatrix4(orig.group.matrixWorld);
        pixels.setMatrixAt(i, m4.makeTranslation(v1.x, v1.y, v1.z));
      }
      pixels.instanceMatrix.needsUpdate = true;
      pixels.visible = true; stat.visible = true;
      pxU.uP.value = 0.001;
    },
    deleteNow() { delK = 1; deleted = true; orig.group.visible = false; pixels.visible = false; stat.visible = false; },

    // ---- the glint in his eyes
    eyeGlow(k) { glowTo = k; if (k > 0) attachGlints(); },
    eyeFlicker() { attachGlints(); flick = 0; },

    update(raw) {
      const dt = Math.min(raw, 0.1);
      t += dt;
      // the frame
      if (frameK !== frameTo) { const d = frameTo - frameK, st = dt * 0.9; frameK = Math.abs(d) <= st ? frameTo : frameK + Math.sign(d) * st; }
      frame.visible = frameK > 0.001;
      frameU.uK.value = frameK; frameU.uT.value = t; frameU.uAsp.value = ctx.camera.aspect || 1.78;
      // the original
      if (orig.group.visible) {
        let sp = 0;
        if (!O.frozen) {
          if (O.walking) {
            const dx = O.tx - O.x, dz = O.tz - O.z, d = Math.hypot(dx, dz);
            if (d < 0.08) O.walking = false;
            else {
              const want = Math.atan2(dx, dz);
              let dy = want - O.yaw; while (dy > PI) dy -= TAU; while (dy < -PI) dy += TAU;
              O.yaw += clamp(dy, -4 * dt, 4 * dt);
              sp = Math.min(O.speed, d * 2);
              O.x += Math.sin(O.yaw) * sp * dt; O.z += Math.cos(O.yaw) * sp * dt;
            }
          }
          if (O.charge !== O.chargeTo) { const d = O.chargeTo - O.charge; O.charge += clamp(d, -dt * 2, dt * 0.7); if (orig.screamCharge) orig.screamCharge(O.charge); }
          oState.speed = sp; oState.moving = sp > 0.05; oState.time = t;
          orig.update(dt, oState);
        }
        orig.group.position.set(O.x, peak.heightAt(O.x, O.z), O.z);
        orig.group.rotation.set(0, O.yaw, 0);
        // glitch while being deleted: he jumps a little and blinks out of existence frame by frame
        if (delK >= 0 && !deleted) {
          const g = Math.sin(t * 91.0) * Math.sin(t * 37.0);
          orig.group.visible = delK < 0.55 && g > -0.55 + delK;
          orig.group.position.x += (Math.sin(t * 173.0) * 0.03) * (1 - delK);
          orig.group.scale.set(1 + (g > 0.6 ? 0.08 : 0), 1 - (g < -0.6 ? 0.1 : 0), 1);
        } else orig.group.scale.set(1, 1, 1);
      }
      // the collapse
      if (colDur > 0 && colT < colDur) { colT += dt; colK = colFrom + (colTo - colFrom) * smooth(colT / colDur); }
      shardU.uK.value = colK;
      shardU.uA.value = clamp(colK * 3, 0, 1);
      if (spinRate !== 0) spinT += dt * spinRate;
      shardU.uT.value = spinT;
      shards.visible = colK > 0.003;
      if (clockK !== clockTo) { const d = clockTo - clockK, st = dt * 0.5; clockK = Math.abs(d) <= st ? clockTo : clockK + Math.sign(d) * st; }
      clockU.uK.value = smooth(clockK);
      clockU.uRot.value += dt * spinRate * (0.3 + spinT * 0.05);
      clocks.visible = clockK > 0.002;
      if (clocks.visible) { clocks.position.set(O.x, peak.heightAt(O.x, O.z) + 0.25 + 0.5 * clockK, O.z); clocks.scale.setScalar(0.6 + 3.0 * smooth(clockK)); }
      // the deletion
      if (delK >= 0 && !deleted) {
        delT += dt; delK = clamp(delT / 3.2, 0, 1);
        pxU.uP.value = Math.max(0.001, delK);
        pxU.uT.value = t;
        statU.uT.value = t;
        statU.uA.value = Math.sin(PI * clamp(delK * 1.25, 0, 1));
        stat.position.set(O.x, peak.heightAt(O.x, O.z) + 0.18, O.z);
        stat.quaternion.copy(ctx.camera.quaternion);
        if (delK >= 1) { deleted = true; orig.group.visible = false; pixels.visible = false; stat.visible = false; }
      }
      // the glint
      if (glowK !== glowTo) { const d = glowTo - glowK, st = dt * 1.2; glowK = Math.abs(d) <= st ? glowTo : glowK + Math.sign(d) * st; }
      let gk = glowK, gs = 0.035 + 0.05 * glowK;
      if (flick >= 0) {
        flick += dt;
        const f = flick < 0.28 ? Math.sin(PI * flick / 0.28) : flick > 0.75 && flick < 0.9 ? 0.35 * Math.sin(PI * (flick - 0.75) / 0.15) : 0;
        gk = Math.max(gk, f); gs = Math.max(gs, 0.03 + 0.03 * f);
        if (flick > 1.0) flick = -1;
      }
      glintMat.opacity = gk;
      for (const s of glints) { s.visible = gk > 0.01; s.scale.setScalar(gs); }
      if (gk <= 0.001 && glowTo === 0 && flick < 0) detachGlints();
      void q4;
    },
    reset() {
      vision.setFrame(0, true); frame.visible = false;
      orig.group.visible = false; orig.reset(); orig.lookAt(null); if (orig.screamCharge) orig.screamCharge(0);
      O.walking = O.sitting = O.frozen = false; O.charge = O.chargeTo = 0;
      colK = colFrom = colTo = 0; colDur = 0; clockK = clockTo = 0; spinRate = 0; spinT = 0;
      shards.visible = false; clocks.visible = false;
      delK = -1; deleted = false; pixels.visible = false; stat.visible = false;
      glowK = glowTo = 0; flick = -1; glintMat.opacity = 0; detachGlints();
      vision.lapseEnd();
    },
  };
  // warm: compile the hidden pieces with the world
  vision.warm = () => {
    const was = [frame.visible, shards.visible, clocks.visible, stat.visible, pixels.visible, orig.group.visible];
    return () => { [frame.visible, shards.visible, clocks.visible, stat.visible, pixels.visible, orig.group.visible] = was; };
  };
  return vision;
}
