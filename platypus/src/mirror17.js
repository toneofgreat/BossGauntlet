// mirror17.js - LEVEL 17 "YOURSELF": the arena of yourself (LEVELS4.md B7). createMirror17(ctx) -> world (key "mirror17").
// The Far Lands remember the beginning: a round island of the level 1 cushion quilt (an own createCushionField instance,
// white-violet, r 16 playable, its rim drooping into the void) under a CRACKED sky (a dome whose glowing violet fracture
// lines widen per phase: setCracks(k)), the camp's portal rock at the north edge split open and swirling, a ring of shallow
// WATER that floods in phase 2 (setFlood(k): 0.2 m deep from r 6 to r 11; the cushions there sink), a pale moon, far
// broken islands over a sea of clouds. heightAt honours the cushion squish (as level 1), the flood and the drooping rim.
// For the collapse (collapse17.js): setPeel(k) peels the quilt upward in rings, setFold(k) folds the horizon,
// setShatter(k) empties the sky. Budget: <= 35 draw calls, <= 90k triangles (measured: ~14 calls).
import { createCushionField } from "./cushions.js";
import { lumpify, createMerger, mulberry, GLSL_NOISE } from "./kit3.js";

const PI = Math.PI, TAU = PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const R_PLAY = 15.2;               // the player is kept inside this radius
const RING0 = 5.2, RING1 = 11.6;   // cell-centre radii of the cushions that sink in the flood
const SINK = 0.34;                 // how far they sink
const WATER_Y = -0.14;             // the flood's surface (0.2 m over the sunk crowns)
const ROCK_Z = 14.6;

export function createMirror17(ctx) {
  const THREE = ctx.THREE;
  const group = new THREE.Group(); group.name = "mirror17";
  const R = mulberry(0x1717);
  const rr = (a, b) => a + (b - a) * R();
  const U = { uTime: { value: 0 } };
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();

  // ---------------------------------------------------------------- the cushion quilt (4 draw calls)
  const cushions = createCushionField(THREE, { renderer: ctx.renderer, gridSize: 11 });
  const S = cushions.SPACING;
  cushions.material.color.set(0xf1edff);
  cushions.fadeColor.set(0x1c1630);
  cushions.setFade(14.8, 18.5);
  const uM17 = { value: new THREE.Vector4(0, 0, 1, 0) }; // x flood, y peel, z droop, w time
  {
    const base = cushions.material.onBeforeCompile;
    cushions.material.onBeforeCompile = (sh) => {
      base(sh);
      sh.uniforms.uM17 = uM17;
      sh.vertexShader = sh.vertexShader
        .replace("uniform vec4 uSq;", "uniform vec4 uSq;\nuniform vec4 uM17;")
        .replace("transformed.y -= sqD * aFT.x * aFT.y;", `transformed.y -= sqD * aFT.x * aFT.y;
#ifdef USE_INSTANCING
{ vec3 icP = instanceMatrix[3].xyz;
  float icR = length(icP.xz);
  float dro = max(0.0, icR - 15.6) * uM17.z;
  transformed.y -= dro * dro * 0.55 + dro * 0.5;
  transformed.y -= uM17.x * ${SINK.toFixed(3)} * step(${RING0.toFixed(2)}, icR) * step(icR, ${RING1.toFixed(2)});
  float pk = clamp((uM17.y * 30.0 - (30.0 - icR)) / 5.0, 0.0, 1.0);
  if (pk > 0.0) {
    float hs = fract(sin(dot(icP.xz, vec2(12.9898, 78.233))) * 43758.5453);
    float a = pk * (1.4 + 2.2 * hs);
    float ca = cos(a), sa = sin(a);
    transformed.yz = mat2(ca, sa, -sa, ca) * transformed.yz;
    transformed.y += pk * pk * (10.0 + 14.0 * hs) + sin(uM17.w * 2.0 + hs * 6.28) * 0.3 * pk;
    transformed *= 1.0 - 0.45 * pk * pk;
  }
}
#endif`);
    };
    cushions.material.customProgramCacheKey = () => "l17-cushion-1";
  }
  const gapFloor = cushions.group.getObjectByName("cushionGapFloor");
  if (gapFloor) gapFloor.visible = false;
  // (budget, LEVELS4 D1 "arena + self + afterimages <= 150k"): the field's LOD tiers are fixed round the arena centre,
  // not the camera, so its 9 full-detail centre cushions (3.9k tris each) are drawn with the middle tier's mesh (736;
  // the tufts are painted in its texture). The centre tier keeps its own per-instance squish attribute, so stepping
  // on them still squishes them. Saves ~28k tris in every arena shot.
  let lod0Geo = null;
  {
    const l0 = cushions.group.getObjectByName("cushions-lod0"), l1 = cushions.group.getObjectByName("cushions-lod1");
    if (l0 && l1 && l0.geometry.attributes.aSquish) {
      const g1 = l1.geometry, g = new THREE.BufferGeometry();
      g.setIndex(g1.index);
      for (const k in g1.attributes) if (k !== "aSquish") g.setAttribute(k, g1.attributes[k]);
      g.setAttribute("aSquish", l0.geometry.attributes.aSquish);
      g.userData = Object.assign({}, g1.userData);
      l0.geometry = g; lod0Geo = g;
    }
  }
  group.add(cushions.group);
  // our own floor under the quilt: dark violet, dissolving at the rim (the gaps show it)
  const floorMat = new THREE.ShaderMaterial({
    uniforms: { uCol: { value: new THREE.Color(0x2a2140) }, uPeel: { value: 0 } }, transparent: true, depthWrite: false,
    vertexShader: "varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "uniform vec3 uCol; uniform float uPeel; varying vec2 vP; void main(){ float r = length(vP); float a = 1.0 - smoothstep(14.5, 17.0, r); a *= 1.0 - smoothstep(0.0, 0.6, uPeel); gl_FragColor = vec4(uCol, a); }",
  });
  const floor = new THREE.Mesh(new THREE.CircleGeometry(17.2, 56).rotateX(-PI / 2), floorMat);
  floor.position.y = -0.72; floor.name = "m17Floor"; floor.renderOrder = -1;
  group.add(floor);

  // ---------------------------------------------------------------- the cracked sky (1 call)
  const SKY = {
    night: { top: 0x0e0b1e, hor: 0x3a2a5e, bot: 0x1c1630, crack: 0xc49aff },
    fight: { top: 0x150f2a, hor: 0x4a3270, bot: 0x221838, crack: 0xd6a8ff },
    after: { top: 0x2c2840, hor: 0x8a7ca8, bot: 0x3a3450, crack: 0xd8c8ff },
    clear: { top: 0x9cb4d8, hor: 0xffd9b8, bot: 0xe8c8b0, crack: 0xffffff },
  };
  const skyU = {
    uTime: U.uTime, uTop: { value: new THREE.Color(SKY.night.top) }, uHor: { value: new THREE.Color(SKY.night.hor) }, uBot: { value: new THREE.Color(SKY.night.bot) },
    uCrackCol: { value: new THREE.Color(SKY.night.crack) }, uCracks: { value: 0.1 }, uMoon: { value: 0 }, uMoonDir: { value: new THREE.Vector3(0.18, 0.42, 0.89).normalize() },
    uShim: { value: 0 }, uShatter: { value: 0 }, uSun: { value: 0 },
  };
  const skyMat = new THREE.ShaderMaterial({
    uniforms: skyU, depthWrite: false, side: THREE.BackSide, fog: false,
    vertexShader: "varying vec3 vD; void main(){ vD = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }",
    fragmentShader: `uniform vec3 uTop, uHor, uBot, uCrackCol, uMoonDir; uniform float uTime, uCracks, uMoon, uShim, uShatter, uSun; varying vec3 vD;
      ${GLSL_NOISE}
      vec2 h2(vec2 p){ return vec2(k3h(p), k3h(p + 19.19)); }
      void main(){
        vec3 d = normalize(vD); float h = d.y;
        vec3 col = h > 0.0 ? mix(uHor, uTop, pow(clamp(h, 0.0, 1.0), 0.6)) : mix(uHor, uBot, clamp(-h * 4.0, 0.0, 1.0));
        // a band of violet-gold light on the horizon (the way out)
        col += vec3(0.55, 0.38, 0.8) * exp(-abs(h) * 14.0) * 0.35 * (1.0 - uSun) + vec3(1.0, 0.8, 0.55) * exp(-abs(h - 0.02) * 10.0) * 0.4 * uSun;
        // faint stars
        if (h > 0.0) { vec2 sp = d.xz / (d.y + 0.35) * 150.0; float s = k3h(floor(sp)); col += vec3(smoothstep(0.986, 1.0, s) * smoothstep(0.35, 0.0, length(fract(sp) - 0.5))) * (0.6 + 0.4 * sin(uTime * 2.0 + s * 50.0)) * smoothstep(0.0, 0.3, h) * (1.0 - uSun) * 0.8; }
        // the moon, pale and huge
        float m = dot(d, uMoonDir);
        col += vec3(0.92, 0.9, 1.0) * smoothstep(0.9965, 0.9972, m) * uMoon * (0.75 + 0.25 * k3n(d.xy * 90.0));
        col += vec3(0.45, 0.4, 0.7) * pow(max(m, 0.0), 40.0) * uMoon * 0.6;
        // the cracks: voronoi edges in direction space, the coverage grows with uCracks
        if (uCracks > 0.001 && h > -0.15) {
          vec2 uv = vec2(atan(d.x, d.z) * 1.9, h * 4.2) * 1.7;
          vec2 ci = floor(uv), cf = fract(uv); float F1 = 8.0, F2 = 8.0;
          for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(float(x), float(y)); vec2 o = h2(ci + g); float dd = length(g + o - cf); if (dd < F1) { F2 = F1; F1 = dd; } else if (dd < F2) F2 = dd; }
          float edge = F2 - F1;
          float cov = smoothstep(1.0 - uCracks * 1.15, 1.0 - uCracks * 1.15 + 0.3, k3n(uv * 0.45 + 7.0) * 0.7 + 0.3 * (1.0 - abs(h)));
          float line = 1.0 - smoothstep(0.0, 0.018 + 0.05 * uCracks, edge);
          float glow = 1.0 - smoothstep(0.0, 0.22 + 0.2 * uCracks, edge);
          float pulse = 0.8 + 0.2 * sin(uTime * 2.3 + F1 * 9.0);
          col = mix(col, uCrackCol * 1.4, line * cov * pulse);
          col += uCrackCol * glow * cov * 0.28 * pulse;
          col = mix(col, vec3(0.02, 0.01, 0.04), smoothstep(0.0, 0.004, 0.012 * uCracks - edge) * cov * 0.6);
        }
        // a rewind shimmer: everything washes warm-white for a moment, with rings in the air
        col = mix(col, vec3(1.0, 0.95, 0.85), uShim * (0.45 + 0.25 * sin(h * 60.0 - uTime * 20.0)));
        // shattered: the dome is gone, only the void
        col = mix(col, vec3(0.03, 0.02, 0.06), uShatter);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 20), skyMat);
  sky.scale.setScalar(150); sky.name = "m17Sky"; sky.frustumCulled = false; sky.renderOrder = -2;
  group.add(sky);

  // ---------------------------------------------------------------- the sea of clouds far below (1 call)
  const cloudU = { uTime: U.uTime, uCol: { value: new THREE.Color(0x4a3a70) }, uHi: { value: new THREE.Color(0xa890d8) }, uFold: { value: 0 }, uFade: { value: new THREE.Color(0x1c1630) } };
  const clouds = new THREE.Mesh(new THREE.CircleGeometry(130, 64, 0, TAU).rotateX(-PI / 2), new THREE.ShaderMaterial({
    uniforms: cloudU, transparent: true, depthWrite: false, fog: false,
    vertexShader: `uniform float uFold; varying vec2 vP; varying float vR;
      void main(){ vec3 p = position; vP = p.xz; vR = length(p.xz) / 130.0; p.y += uFold * vR * vR * 160.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `uniform vec3 uCol, uHi, uFade; uniform float uTime; varying vec2 vP; varying float vR; ${GLSL_NOISE}
      void main(){ vec2 p = vP * 0.035 + vec2(uTime * 0.006, uTime * 0.004); float n = k3f(p) * 0.7 + k3f(p * 2.7 + 3.1) * 0.3;
        vec3 c = mix(uCol, uHi, smoothstep(0.35, 0.8, n)); c = mix(c, uFade, smoothstep(0.45, 1.0, vR));
        float a = smoothstep(0.1, 0.24, vR) * (1.0 - smoothstep(0.92, 1.0, vR)); gl_FragColor = vec4(c, a); }`,
  }));
  clouds.position.y = -18; clouds.name = "m17Clouds"; clouds.renderOrder = -1; clouds.frustumCulled = false;
  group.add(clouds);

  // ---------------------------------------------------------------- far broken islands (1 call)
  const isleGeo = lumpify(THREE, new THREE.DodecahedronGeometry(1, 1), 0.35, 1.3, 7);
  { // flat grassy-quilt top, rocky hanging bottom
    const p = isleGeo.attributes.position, c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { let y = p.getY(i); if (y > 0.2) { y = 0.2 + (y - 0.2) * 0.25; } else y = y * 1.8; p.setY(i, y); const top = y > 0.15; c[i * 3] = top ? 0.86 : 0.34; c[i * 3 + 1] = top ? 0.83 : 0.3; c[i * 3 + 2] = top ? 0.95 : 0.42; }
    isleGeo.setAttribute("color", new THREE.BufferAttribute(c, 3)); isleGeo.computeVertexNormals();
  }
  const isles = new THREE.InstancedMesh(isleGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true }), 11);
  isles.name = "m17Isles";
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * TAU + rr(-0.2, 0.2), r = rr(48, 90), s = rr(2.5, 7);
    m4.compose(v.set(Math.sin(a) * r, rr(-10, 9), Math.cos(a) * r), q.setFromEuler(e.set(rr(-0.15, 0.15), rr(0, TAU), rr(-0.15, 0.15))), sc.set(s, s * rr(0.7, 1.1), s));
    isles.setMatrixAt(i, m4);
  }
  const isleG = new THREE.Group(); isleG.add(isles); group.add(isleG);

  // ---------------------------------------------------------------- the portal rock, split open (1 call) + its swirl (1 call)
  const mg = createMerger(THREE, []);
  const halfGeo = lumpify(THREE, new THREE.BoxGeometry(1.25, 4.2, 1.3, 4, 8, 4).translate(0, 2.1, 0), 0.08, 1.6, 21);
  const put = (geo, x, y, z, rx, ry, rz, sx, sy, sz, col) => { e.set(rx, ry, rz, "YXZ"); q.setFromEuler(e); m4.compose(v.set(x, y, z), q, sc.set(sx, sy, sz)); mg.add(geo, m4, col); };
  put(halfGeo, -1.75, -0.6, ROCK_Z, 0, 0.12, 0.16, 1, 1, 1, 0x8a8698);
  put(halfGeo, 1.75, -0.6, ROCK_Z, 0, -0.12, -0.16, -1, 1, 1, 0x8a8698);
  for (let i = 0; i < 7; i++) put(lumpify(THREE, new THREE.IcosahedronGeometry(0.35, 1), 0.1, 3, i), rr(-2.8, 2.8), -0.45, ROCK_Z + rr(-1, 1.2), rr(0, 3), rr(0, 3), 0, rr(0.6, 1.4), rr(0.5, 0.9), rr(0.6, 1.4), 0x77738a);
  const rock = new THREE.Mesh(mg.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }));
  rock.name = "m17Rock"; rock.castShadow = true; rock.receiveShadow = true;
  group.add(rock);
  const portU = { uTime: U.uTime, uK: { value: 0.85 }, uCol: { value: new THREE.Color(0xa070ff) }, uWarm: { value: 0 } };
  const swirl = new THREE.Mesh(new THREE.CircleGeometry(1.7, 48), new THREE.ShaderMaterial({
    uniforms: portU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
    fragmentShader: `uniform float uTime, uK, uWarm; uniform vec3 uCol; varying vec2 vUv; ${GLSL_NOISE}
      void main(){ vec2 p = vUv * 2.0 - 1.0; float r = length(p), a = atan(p.y, p.x);
        float sw = k3f(vec2(a * 2.0 + r * 6.0 - uTime * 2.2, r * 3.0 - uTime * 0.6));
        float rim = smoothstep(0.75, 0.97, r) * (1.0 - smoothstep(0.97, 1.0, r));
        float body = (1.0 - smoothstep(0.0, 1.0, r)) * (0.35 + 0.65 * sw);
        vec3 base = mix(uCol, vec3(1.0, 0.92, 0.78), uWarm);
        vec3 c = mix(base, vec3(1.0, 0.95, 1.0), sw * (1.0 - r)) * (body * 1.4 + rim * 1.6) + vec3(1.0, 0.95, 0.85) * uWarm * (1.0 - r) * 0.8;
        gl_FragColor = vec4(c * uK, 1.0); }`,
  }));
  swirl.name = "m17Swirl"; swirl.position.set(0, 1.55, ROCK_Z - 0.1); swirl.rotation.y = PI;
  group.add(swirl);

  // ---------------------------------------------------------------- the flood ring (1 call)
  const waterU = { uTime: U.uTime, uK: { value: 0 }, uZap: { value: 0 }, uCol: { value: new THREE.Color(0x5a4a90) }, uSky: { value: new THREE.Color(0xb8a0ff) } };
  const water = new THREE.Mesh(new THREE.RingGeometry(RING0 - 0.9, RING1 + 0.9, 96, 3).rotateX(-PI / 2), new THREE.ShaderMaterial({
    uniforms: waterU, transparent: true, depthWrite: false,
    vertexShader: "varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `uniform float uTime, uK, uZap; uniform vec3 uCol, uSky; varying vec2 vP; ${GLSL_NOISE}
      void main(){ float r = length(vP);
        float edge = smoothstep(${(RING0 - 0.9).toFixed(2)}, ${(RING0 - 0.2).toFixed(2)}, r) * (1.0 - smoothstep(${(RING1 + 0.2).toFixed(2)}, ${(RING1 + 0.9).toFixed(2)}, r));
        float rip = k3n(vP * 1.6 + vec2(uTime * 0.4, -uTime * 0.3)) * 0.6 + k3n(vP * 3.7 - uTime * 0.5) * 0.4;
        float glint = smoothstep(0.72, 0.9, rip);
        vec3 c = mix(uCol, uSky, 0.25 + 0.35 * rip) + vec3(glint * 0.18);
        // the electro tell: blue forks crawling over the surface
        float a = atan(vP.y, vP.x);
        float bolt = 1.0 - smoothstep(0.0, 0.06, abs(k3n(vec2(a * 9.0, r * 1.3 - uTime * 7.0)) - 0.5));
        c += vec3(0.4, 0.75, 1.0) * bolt * uZap * (0.6 + 0.4 * sin(uTime * 60.0)) * 2.2 + vec3(0.2, 0.45, 1.0) * uZap * 0.25;
        gl_FragColor = vec4(c, (0.62 + 0.2 * rip) * edge * uK); }`,
  }));
  water.position.y = WATER_Y; water.name = "m17Water"; water.visible = false;
  group.add(water);

  // ---------------------------------------------------------------- heart flowers (2 calls: the flowers, their glow)
  const fm = createMerger(THREE, []);
  const fp = (geo, x, y, z, rx, ry, rz, sx, sy, sz, col) => { e.set(rx, ry, rz, "YXZ"); q.setFromEuler(e); m4.compose(v.set(x, y, z), q, sc.set(sx, sy, sz)); fm.add(geo, m4, col); };
  fp(new THREE.CylinderGeometry(0.012, 0.016, 0.32, 5).translate(0, 0.16, 0), 0, 0, 0, 0, 0, 0, 1, 1, 1, 0x5aa060);
  fp(new THREE.SphereGeometry(0.05, 8, 6), -0.06, 0.12, 0, 0, 0, 0.9, 1.4, 0.4, 0.8, 0x6ab870);
  for (let k = 0; k < 5; k++) { const a = (k / 5) * TAU; fp(new THREE.SphereGeometry(0.06, 8, 6), Math.sin(a) * 0.06, 0.34, Math.cos(a) * 0.06, 0.5, a, 0, 1, 0.5, 1.4, 0xff7aa8); }
  fp(new THREE.SphereGeometry(0.035, 8, 6), 0, 0.355, 0, 0, 0, 0, 1, 0.8, 1, 0xffe08a);
  const flowerMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, emissive: 0x501830, emissiveIntensity: 1 });
  const flowers = new THREE.InstancedMesh(fm.build(), flowerMat, 6);
  flowers.name = "m17Flowers"; flowers.castShadow = false; // (budget: their glow disc already grounds them)
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xff6aa0, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  {
    const cv = document.createElement("canvas"); cv.width = cv.height = 64;
    const g = cv.getContext("2d"), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.35, "rgba(255,255,255,0.45)"); gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    glowMat.map = new THREE.CanvasTexture(cv);
  }
  const glows = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.9, 0.9), glowMat, 6);
  glows.name = "m17FlowerGlow"; glows.frustumCulled = false; flowers.frustumCulled = false;
  group.add(flowers, glows);
  const FLOWER_P = [];
  for (let i = 0; i < 6; i++) { const a = 0.4 + i * (TAU / 6) + (i % 2 ? 0.35 : -0.2), r = i % 2 ? 8.6 : 12.6; FLOWER_P.push({ x: Math.sin(a) * r, z: Math.cos(a) * r }); }
  const heartFlowers = FLOWER_P.map((p, i) => {
    const f = {
      i, x: p.x, z: p.z, k: 0, to: 0, taken: false, live: false,
      grow() { if (f.live || f.taken) return; f.live = true; f.to = 1; sfx("sparkle"); },
      take() { if (!f.live || f.taken) return false; f.taken = true; f.live = false; f.to = 0; return true; },
      reset() { f.k = f.to = 0; f.taken = false; f.live = false; },
    };
    return f;
  });

  function sfx(name, a, b, c) { const o = ctx.audio, fn = o && o[name]; return typeof fn === "function" ? fn.call(o, a, b, c) : undefined; }
  function vfx(name, a, b, c, d, f) { const o = ctx.fx, fn = o && o[name]; return typeof fn === "function" ? fn.call(o, a, b, c, d, f) : undefined; }

  // ---------------------------------------------------------------- state
  let flood = 0, floodTo = 0, floodRate = 1, cracks = 0.1, cracksTo = 0.1, peel = 0, fold = 0, shatter = 0;
  let zap = 0, zapTo = 0, shim = 0, moon = 0, moonTo = 0, warm = 0, warmTo = 0, sunK = 0, sunTo = 0;
  let scene = "night", blendT = 1, blendDur = 0;
  const from = { top: new THREE.Color(), hor: new THREE.Color(), bot: new THREE.Color(), crack: new THREE.Color() };
  const to = { top: new THREE.Color(), hor: new THREE.Color(), bot: new THREE.Color(), crack: new THREE.Color() };
  const ENV = {
    night: { background: 0x1c1630, fog: [0x1c1630, 26, 120], hemi: [0x8c80d0, 0x1a1428, 0.72], sun: [0xd0c4ff, 0.85], sunDir: [0.18, 0.62, 0.78], far: 200, dark: true },
    fight: { background: 0x221838, fog: [0x221838, 26, 120], hemi: [0x9a88e0, 0x221838, 0.86], sun: [0xe2d4ff, 1.1], sunDir: [0.18, 0.62, 0.78], far: 200, dark: true },
    after: { background: 0x3a3450, fog: [0x3a3450, 24, 110], hemi: [0xb0a4d0, 0x2c2840, 0.86], sun: [0xece4ff, 0.85], sunDir: [0.2, 0.6, 0.78], far: 200, dark: true },
    clear: { background: 0xe8c8b0, fog: [0xecd0bc, 30, 140], hemi: [0xfff0e2, 0x6a5a62, 1.12], sun: [0xffe2c0, 1.6], sunDir: [-0.3, 0.38, 0.87], far: 200, dark: false },
  };
  const FADE = { night: 0x1c1630, fight: 0x221838, after: 0x3a3450, clear: 0xe8c8b0 };
  const CLOUD = { night: [0x3a2c5c, 0x8a74c0], fight: [0x40305e, 0x9a7ad0], after: [0x5a5070, 0xb0a4c8], clear: [0xd8b8a8, 0xfff0e6] };
  const fadeFrom = new THREE.Color(), fadeTo = new THREE.Color(), cA = new THREE.Color(), cB = new THREE.Color(), cA0 = new THREE.Color(), cB0 = new THREE.Color();

  function cellR(x, z) { const cx = Math.round(x / S) * S, cz = Math.round(z / S) * S; return Math.sqrt(cx * cx + cz * cz); }
  function inRing(x, z) { const r = cellR(x, z); return r >= RING0 && r <= RING1; }
  function heightAt(x, z) {
    let h = cushions.heightAt(x, z);
    const r = cellR(x, z);
    if (r > 15.6) { const d = r - 15.6; h -= d * d * 0.55 + d * 0.5; }
    if (flood > 0 && r >= RING0 && r <= RING1) h -= flood * SINK;
    if (peel > 0) { const pk = clamp((peel * 30 - (30 - r)) / 5, 0, 1); if (pk > 0) h += pk * pk * 10; }
    return h;
  }
  function waterAt(x, z) { return flood > 0.5 && inRing(x, z) ? WATER_Y : -Infinity; }
  function surfaceAt(x, z) { return flood > 0.5 && inRing(x, z) ? "water" : "cushion"; }

  const world = {
    name: "mirror17", group, maxStep: 0.5, swim: false, env: ENV.night, ENV, colliders: [
      { x: -1.75, z: ROCK_Z, r: 0.95, on: true }, { x: 1.75, z: ROCK_Z, r: 0.95, on: true },
    ],
    cushions, heartFlowers, R_PLAY, RING0, RING1, WATER_Y,
    heightAt, waterAt, surfaceAt, inRing,
    sight() { return true; }, hidden() { return false; }, lit() { return 0.5; }, cover: [],
    camBounds: { minX: -22, maxX: 22, minZ: -22, maxZ: 22, maxY: 16 },
    confine(o, r) { const d = Math.hypot(o.x, o.z), m = R_PLAY - (r || 0); if (d > m) { o.x *= m / d; o.z *= m / d; } },
    get scene() { return scene; },
    get flood() { return flood; },
    get cracks() { return cracks; },
    // "night" | "fight" | "after" | "clear", blended over `seconds` (0 = at once)
    setScene(name, seconds) {
      const s = SKY[name] ? name : "night";
      scene = s;
      from.top.copy(skyU.uTop.value); from.hor.copy(skyU.uHor.value); from.bot.copy(skyU.uBot.value); from.crack.copy(skyU.uCrackCol.value);
      to.top.set(SKY[s].top); to.hor.set(SKY[s].hor); to.bot.set(SKY[s].bot); to.crack.set(SKY[s].crack);
      fadeFrom.copy(cushions.fadeColor); fadeTo.set(FADE[s]);
      cA0.copy(cloudU.uCol.value); cB0.copy(cloudU.uHi.value); cA.set(CLOUD[s][0]); cB.set(CLOUD[s][1]);
      blendDur = Math.max(0, seconds || 0); blendT = blendDur > 0 ? 0 : 1;
      if (blendT >= 1) applyBlend(1);
      sunTo = s === "clear" ? 1 : 0; if (!blendDur) sunK = sunTo;
      warmTo = s === "clear" ? 1 : 0; if (!blendDur) warm = warmTo;
      if (s === "after" || s === "clear") cracksTo = s === "clear" ? 0 : Math.min(cracksTo, 0.25);
      world.env = ENV[s];
      if (ctx.world === world) ctx.setEnv(ENV[s], blendDur);
    },
    setCracks(k, seconds) { cracksTo = clamp(k, 0, 1); if (!seconds) cracks = cracksTo; else world._crackRate = 1 / seconds; },
    setFlood(k, seconds) { floodTo = clamp(k, 0, 1); floodRate = 1 / Math.max(0.05, seconds || 0.05); if (!seconds) { flood = floodTo; } water.visible = flood > 0.001 || floodTo > 0; },
    setMoon(k, seconds) { moonTo = clamp(k, 0, 1); if (!seconds) moon = moonTo; world._moonRate = seconds ? 1 / seconds : 99; },
    zap(k) { zapTo = clamp(k, 0, 1); if (k > zap) zap = Math.max(zap, k * 0.3); },
    zapFlash() { zap = 1; zapTo = 0; },
    shimmer() { shim = 1; },
    portalWarm(k) { warmTo = clamp(k, 0, 1); },
    portalK(k) { portU.uK.value = k; },
    // the collapse (collapse17.js)
    setPeel(k) { peel = clamp(k, 0, 1); uM17.value.y = peel; floorMat.uniforms.uPeel.value = peel; },
    setFold(k) { fold = clamp(k, 0, 1); cloudU.uFold.value = fold; isleG.position.y = fold * 30; },
    setShatter(k) { shatter = clamp(k, 0, 1); skyU.uShatter.value = shatter; },
    skyColor(out) { return out.copy(skyU.uHor.value).lerp(skyU.uCrackCol.value, 0.25); },
    P: null,
    reset() {
      flood = floodTo = 0; uM17.value.x = 0; water.visible = false; cracks = cracksTo = 0.1; peel = 0; fold = 0; shatter = 0;
      uM17.value.y = 0; floorMat.uniforms.uPeel.value = 0; cloudU.uFold.value = 0; skyU.uShatter.value = 0; isleG.position.y = 0;
      zap = zapTo = 0; shim = 0; moon = moonTo = 0; warm = warmTo = 0; portU.uK.value = 0.85;
      for (const f of heartFlowers) f.reset();
      world.setScene("night", 0);
    },
    onFootstep(wx, wz, strength, foot, wet, pan) {
      cushions.press(wx, wz, 0.32 + 0.4 * strength);
      if (wet || (flood > 0.5 && inRing(wx, wz))) { sfx("step", "water", strength, pan); if (foot < 2) vfx("splash", wx, WATER_Y, wz, 0.12); }
      else { sfx("cushionStep", strength, pan); if (foot < 2 || strength > 0.7) vfx("cushionPuff", wx, heightAt(wx, wz) + 0.02, wz, strength * 0.45); }
    },
    onJump(x, z, h) { cushions.press(x, z, 1.3); vfx("cushionPuff", x, h + 0.03, z, 0.9); },
    onLand(x, z, h, impact, wet) {
      cushions.press(x, z, 0.8 + 1.15 * impact);
      if (wet || (flood > 0.5 && inRing(x, z))) { sfx("splashSmall"); vfx("splash", x, WATER_Y, z, 0.25 + 0.3 * impact); }
      else { sfx("cushionLand", impact); vfx("cushionPuff", x, h + 0.03, z, 0.8 + 1.4 * impact); }
    },
    update(dt, time) {
      U.uTime.value += dt;
      uM17.value.w = U.uTime.value;
      cushions.update(dt, 0, 0);
      const cp = ctx.camera; if (cp) sky.position.copy(cp.position);
      if (blendT < 1) { blendT = Math.min(1, blendT + dt / Math.max(0.01, blendDur)); applyBlend(smooth(blendT)); }
      if (flood !== floodTo) { const d = floodTo - flood, st = dt * floodRate; flood = Math.abs(d) <= st ? floodTo : flood + Math.sign(d) * st; }
      uM17.value.x = flood; waterU.uK.value = smooth(flood); water.visible = flood > 0.001;
      cracks += (cracksTo - cracks) * Math.min(1, dt * (world._crackRate || 1.2));
      skyU.uCracks.value = cracks;
      moon += clamp(moonTo - moon, -dt * (world._moonRate || 99), dt * (world._moonRate || 99)); skyU.uMoon.value = moon;
      zap += (zapTo - zap) * Math.min(1, dt * 6); waterU.uZap.value = zap;
      if (shim > 0) shim = Math.max(0, shim - dt / 1.5); skyU.uShim.value = smooth(shim);
      warm += (warmTo - warm) * Math.min(1, dt * 0.8); portU.uWarm.value = warm;
      sunK += (sunTo - sunK) * Math.min(1, dt * 0.6); skyU.uSun.value = sunK;
      isleG.rotation.y += dt * 0.004;
      swirl.rotation.z += dt * 0.5;
      // the heart flowers: grow, bob, glow
      for (let i = 0; i < 6; i++) {
        const f = heartFlowers[i];
        f.k += clamp(f.to - f.k, -dt * 2.5, dt * 1.4);
        const k = smooth(f.k), y = heightAt(f.x, f.z) - 0.02;
        m4.compose(v.set(f.x, y, f.z), q.setFromEuler(e.set(0, U.uTime.value * 0.4 + i, Math.sin(U.uTime.value * 1.7 + i) * 0.08)), sc.setScalar(Math.max(0.001, k * 1.6)));
        flowers.setMatrixAt(i, m4);
        const gk = f.live ? k * (0.75 + 0.25 * Math.sin(U.uTime.value * 4 + i)) : 0.001;
        if (cp) q.copy(cp.quaternion); else q.identity();
        m4.compose(v.set(f.x, y + 0.55, f.z), q, sc.setScalar(Math.max(0.001, gk)));
        glows.setMatrixAt(i, m4);
      }
      let anyF = false; for (let i = 0; i < 6; i++) if (heartFlowers[i].k > 0.001) anyF = true;
      flowers.visible = glows.visible = anyF;
      flowers.instanceMatrix.needsUpdate = true; glows.instanceMatrix.needsUpdate = true;
      void time;
    },
    // the floating dust of "after", and the portal swirl as a world point
    dispose() { cushions.dispose(); if (lod0Geo) lod0Geo.dispose(); },
  };
  function applyBlend(k) {
    skyU.uTop.value.copy(from.top).lerp(to.top, k); skyU.uHor.value.copy(from.hor).lerp(to.hor, k);
    skyU.uBot.value.copy(from.bot).lerp(to.bot, k); skyU.uCrackCol.value.copy(from.crack).lerp(to.crack, k);
    cushions.fadeColor.copy(fadeFrom).lerp(fadeTo, k); cloudU.uFade.value.copy(cushions.fadeColor);
    floorMat.uniforms.uCol.value.copy(cushions.fadeColor).multiplyScalar(0.8);
    cloudU.uCol.value.copy(cA0).lerp(cA, k); cloudU.uHi.value.copy(cB0).lerp(cB, k);
    sunK = lerp(sunK, sunTo, k); warm = lerp(warm, warmTo, k);
  }
  const pt = (x, z, yaw) => ({ x, y: heightAt(x, z), z, yaw: yaw || 0 });
  world.P = {
    spawn: pt(0, -8.5, 0), portal: pt(0, ROCK_Z - 1.4, PI), centre: pt(0, 0), rock: pt(0, ROCK_Z),
    meet: pt(0, 6.2, PI), // where the other you stops
    camIntro: { pos: { x: -5.5, y: 2.6, z: -14 }, look: { x: 0, y: 1.2, z: 6 } },
    camWide: { pos: { x: 10, y: 6.5, z: -12 }, look: { x: 0, y: 0.4, z: 2 } },
    camFace: { pos: { x: 0.9, y: 0.55, z: 3.6 }, look: { x: 0, y: 0.28, z: 6.2 } },
    heartFlowers: FLOWER_P.map((p) => pt(p.x, p.z)),
  };
  world.reset();
  return world;
}
