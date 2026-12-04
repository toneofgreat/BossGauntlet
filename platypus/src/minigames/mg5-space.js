// mg5-space.js - MINIGAME 5 "THE UNIVERSE": the world (MINIGAMES.md Part B M5). Shared key "mg5space" (only M5 uses it).
// Pure game module: no DOM except the canvases the textures are drawn on once, no input, no per-frame allocations.
//
// A RAIL through space: a closed spline loop (~700 m, 45 s a lap at base speed) the platypus surfs on a glowing cosmic
// cushion. Everything along it is placed in RAIL-LOCAL coordinates (s = metres along the loop, ox = right, oy = up).
//
//   const sp = createMg5Space(ctx)
//   sp.world                          the ctx.setWorld() object (space env: deep pastel nebula, far plane 2600)
//   sp.group                          everything (add your own things here)
//   sp.rail: { L, frameAt(s, o) -> o{x,y,z, tx,ty,tz (forward), rx,ry,rz (right), ux,uy,uz (up)}, point(s, ox, oy, out) }
//   sp.board                          the cushion surfboard (Mesh; its glow shell is a child)
//   sp.stars / sp.reticle             billboard sets { mesh, max, set(i, x, y, z, size, hex?, spin?), hide(i), commit() }
//   sp.galaxies                       { spiral, platy } two oriented sets { set(i, x, y, z, size, q, spin, hex?), hide(i), commit() }
//   sp.giants                         { hole, whale, quasar }: instanced sets { set(i, x, y, z, scale, q, hex?), hide(i), commit() }
//   sp.rings / sp.rocks               boost rings / asteroid pillows (same instanced-set API)
//   sp.lane                           the glowing lane under the window: uniforms { uHead, uT }
//   sp.setCamera(camera)              once per frame BEFORE any billboard set() (camera basis + the sky / dust follow it)
//   sp.setDim(k)                      0..1: the sky and the background stars dim (the finale: the stars leave the sky)
//   sp.update(dt)
// Budget: sky 1, starfield 1, dust 1, lane 1, board 2, stars 1, galaxies 2, giants 3, rings 1, rocks 1, reticle 1 = 15 calls,
// ~45k triangles with every giant on screen.

const PI = Math.PI, TAU = PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createMg5Space(ctx) {
  const THREE = ctx.THREE;
  const group = new THREE.Group();
  group.name = "mg5space";
  const rnd = rng(5005);

  // =====================================================================================================
  // the rail
  // =====================================================================================================
  const pts = [];
  const NP = 14;
  for (let i = 0; i < NP; i++) {
    const a = (i / NP) * TAU;
    const r = 100 + 22 * Math.sin(3 * a + 0.4);
    pts.push(new THREE.Vector3(Math.cos(a) * r * 1.2, 30 + 13 * Math.sin(2 * a) + 5 * Math.sin(5 * a + 1), Math.sin(a) * r));
  }
  const curve = new THREE.CatmullRomCurve3(pts, true, "centripetal");
  const L = curve.getLength();
  const N = 1024;
  const RP = new Float32Array(N * 3), RT = new Float32Array(N * 3), RR = new Float32Array(N * 3), RU = new Float32Array(N * 3);
  {
    const p = new THREE.Vector3(), t = new THREE.Vector3(), r = new THREE.Vector3(), u = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < N; i++) {
      curve.getPointAt(i / N, p); curve.getTangentAt(i / N, t).normalize();
      r.crossVectors(t, Y).normalize(); u.crossVectors(r, t).normalize();
      RP[i * 3] = p.x; RP[i * 3 + 1] = p.y; RP[i * 3 + 2] = p.z;
      RT[i * 3] = t.x; RT[i * 3 + 1] = t.y; RT[i * 3 + 2] = t.z;
      RR[i * 3] = r.x; RR[i * 3 + 1] = r.y; RR[i * 3 + 2] = r.z;
      RU[i * 3] = u.x; RU[i * 3 + 1] = u.y; RU[i * 3 + 2] = u.z;
    }
  }
  const wrapS = (s) => { s %= L; return s < 0 ? s + L : s; };
  function nrm(o, a, b, c) { const l = Math.hypot(o[a], o[b], o[c]) || 1; o[a] /= l; o[b] /= l; o[c] /= l; }
  const rail = {
    L,
    wrap: wrapS,
    // the rail frame at s (metres): position, forward, right, up
    frameAt(s, o) {
      const f = (wrapS(s) / L) * N;
      const i0 = Math.floor(f) % N, i1 = (i0 + 1) % N, k = f - Math.floor(f);
      const a = i0 * 3, b = i1 * 3;
      o.x = RP[a] + (RP[b] - RP[a]) * k; o.y = RP[a + 1] + (RP[b + 1] - RP[a + 1]) * k; o.z = RP[a + 2] + (RP[b + 2] - RP[a + 2]) * k;
      o.tx = RT[a] + (RT[b] - RT[a]) * k; o.ty = RT[a + 1] + (RT[b + 1] - RT[a + 1]) * k; o.tz = RT[a + 2] + (RT[b + 2] - RT[a + 2]) * k;
      o.rx = RR[a] + (RR[b] - RR[a]) * k; o.ry = RR[a + 1] + (RR[b + 1] - RR[a + 1]) * k; o.rz = RR[a + 2] + (RR[b + 2] - RR[a + 2]) * k;
      o.ux = RU[a] + (RU[b] - RU[a]) * k; o.uy = RU[a + 1] + (RU[b + 1] - RU[a + 1]) * k; o.uz = RU[a + 2] + (RU[b + 2] - RU[a + 2]) * k;
      nrm(o, "tx", "ty", "tz"); nrm(o, "rx", "ry", "rz"); nrm(o, "ux", "uy", "uz");
      return o;
    },
    point(s, ox, oy, out) {
      const f = rail.frameAt(s, tmpF);
      out.x = f.x + f.rx * ox + f.ux * oy; out.y = f.y + f.ry * ox + f.uy * oy; out.z = f.z + f.rz * ox + f.uz * oy;
      return out;
    },
  };
  const tmpF = { x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 1, rx: -1, ry: 0, rz: 0, ux: 0, uy: 1, uz: 0 };

  // =====================================================================================================
  // helpers
  // =====================================================================================================
  const col = new THREE.Color();
  function paint(geo, fn) {
    const p = geo.attributes.position, n = p.count, c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { fn(p.getX(i), p.getY(i), p.getZ(i), col, i); c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; }
    geo.setAttribute("color", new THREE.BufferAttribute(c, 3));
    return geo;
  }
  // merge indexed / non-indexed geometries that all have position + normal + color
  function merge(list) {
    let nv = 0, ni = 0;
    for (const g of list) { nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), cl = new Float32Array(nv * 3), idx = new Uint32Array(ni);
    let ov = 0, oi = 0;
    for (const g of list) {
      const n = g.attributes.position.count;
      pos.set(g.attributes.position.array.subarray(0, n * 3), ov * 3);
      nor.set(g.attributes.normal.array.subarray(0, n * 3), ov * 3);
      cl.set(g.attributes.color.array.subarray(0, n * 3), ov * 3);
      if (g.index) { const I = g.index.array; for (let i = 0; i < I.length; i++) idx[oi++] = I[i] + ov; }
      else for (let i = 0; i < n; i++) idx[oi++] = i + ov;
      ov += n;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(cl, 3));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeBoundingSphere();
    return geo;
  }
  function canvasTex(size, draw) {
    const cv = document.createElement("canvas");
    cv.width = cv.height = size;
    const g = cv.getContext("2d");
    draw(g, size);
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  // the camera basis for billboards (right, up, back), refreshed by setCamera()
  const CB = new Float32Array(9);
  CB[0] = 1; CB[4] = 1; CB[8] = 1;
  const camPos = new THREE.Vector3();

  // an instanced set of camera-facing quads
  function billboards(name, tex, max, o) {
    o = o || {};
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: o.depthTest !== false, fog: false, toneMapped: false });
    const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, max);
    mesh.name = name; mesh.frustumCulled = false; mesh.renderOrder = o.order || 2;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const M = mesh.instanceMatrix.array;
    for (let i = 0; i < max; i++) { M.fill(0, i * 16, i * 16 + 16); M[i * 16 + 15] = 1; mesh.setColorAt(i, col.set(0xffffff)); }
    let dM = false, dC = false;
    group.add(mesh);
    return {
      mesh, max,
      set(i, x, y, z, s, hex, spin) {
        const m = i * 16, c = spin ? Math.cos(spin) : 1, sn = spin ? Math.sin(spin) : 0;
        // right' = c*right + sn*up, up' = -sn*right + c*up
        M[m] = (CB[0] * c + CB[3] * sn) * s; M[m + 1] = (CB[1] * c + CB[4] * sn) * s; M[m + 2] = (CB[2] * c + CB[5] * sn) * s; M[m + 3] = 0;
        M[m + 4] = (CB[3] * c - CB[0] * sn) * s; M[m + 5] = (CB[4] * c - CB[1] * sn) * s; M[m + 6] = (CB[5] * c - CB[2] * sn) * s; M[m + 7] = 0;
        M[m + 8] = CB[6] * s; M[m + 9] = CB[7] * s; M[m + 10] = CB[8] * s; M[m + 11] = 0;
        M[m + 12] = x; M[m + 13] = y; M[m + 14] = z; M[m + 15] = 1;
        dM = true;
        if (hex !== undefined && hex !== null) { mesh.setColorAt(i, col.set(hex)); dC = true; }
      },
      hide(i) { M.fill(0, i * 16, i * 16 + 16); M[i * 16 + 15] = 1; dM = true; },
      commit() { if (dM) { mesh.instanceMatrix.needsUpdate = true; dM = false; } if (dC && mesh.instanceColor) { mesh.instanceColor.needsUpdate = true; dC = false; } },
    };
  }
  // an instanced set of oriented meshes
  const _m4 = new THREE.Matrix4(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _q = new THREE.Quaternion();
  function oriented(name, geo, mat, max) {
    const mesh = new THREE.InstancedMesh(geo, mat, max);
    mesh.name = name; mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const M = mesh.instanceMatrix.array;
    for (let i = 0; i < max; i++) { M.fill(0, i * 16, i * 16 + 16); M[i * 16 + 15] = 1; mesh.setColorAt(i, col.set(0xffffff)); }
    let dM = false, dC = false;
    group.add(mesh);
    return {
      mesh, max,
      set(i, x, y, z, s, q, hex) {
        _m4.compose(_p.set(x, y, z), q || _q.identity(), _s.set(s, s, s));
        _m4.toArray(M, i * 16);
        dM = true;
        if (hex !== undefined && hex !== null) { mesh.setColorAt(i, col.set(hex)); dC = true; }
      },
      hide(i) { M.fill(0, i * 16, i * 16 + 16); M[i * 16 + 15] = 1; dM = true; },
      commit() { if (dM) { mesh.instanceMatrix.needsUpdate = true; dM = false; } if (dC && mesh.instanceColor) { mesh.instanceColor.needsUpdate = true; dC = false; } },
    };
  }

  // =====================================================================================================
  // the sky: a pastel nebula dome that follows the camera (1 call)
  // =====================================================================================================
  const uSky = { uT: { value: 0 }, uDim: { value: 1 } };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1800, 40, 20), new THREE.ShaderMaterial({
    uniforms: uSky, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    vertexShader: "varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: [
      "varying vec3 vDir; uniform float uT; uniform float uDim;",
      "float h3(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }",
      "float n3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);",
      "  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),",
      "             mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }",
      "float fbm(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * n3(p); p = p * 2.03 + 1.7; a *= 0.5; } return s; }",
      "void main() {",
      "  vec3 d = normalize(vDir);",
      "  vec3 c = mix(vec3(0.11, 0.08, 0.27), vec3(0.20, 0.13, 0.38), d.y * 0.5 + 0.5);",
      "  float n1 = fbm(d * 2.1 + vec3(0.0, 0.0, uT * 0.004));",
      "  float n2 = fbm(d * 3.7 + vec3(5.2, 1.3, -uT * 0.003));",
      "  float n3v = fbm(d * 7.0 + 9.1);",
      "  c += vec3(0.80, 0.32, 0.66) * smoothstep(0.42, 0.82, n1) * 0.55;",
      "  c += vec3(0.18, 0.62, 0.86) * smoothstep(0.48, 0.86, n2) * 0.45;",
      "  c += vec3(0.98, 0.72, 0.42) * smoothstep(0.62, 0.95, n3v * n1 * 1.6) * 0.35;",
      "  float band = exp(-pow(dot(d, normalize(vec3(0.35, 1.0, 0.25))) * 3.2, 2.0));",
      "  c += vec3(0.55, 0.45, 0.75) * band * (0.18 + 0.25 * n3v);",
      "  gl_FragColor = vec4(c * mix(0.55, 1.0, uDim), 1.0);",
      "}",
    ].join("\n"),
  }));
  sky.name = "mg5Sky"; sky.renderOrder = -100; sky.frustumCulled = false;
  group.add(sky);

  // =====================================================================================================
  // the background stars (one Points draw, 20k) and the space dust that streams past (1 draw, wraps round the camera)
  // =====================================================================================================
  const uStars = { uT: { value: 0 }, uDim: { value: 1 }, uPx: { value: (typeof window !== "undefined" && window.devicePixelRatio) || 1 } };
  {
    const n = 20000, p = new Float32Array(n * 3), c = new Float32Array(n * 3), a = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      const u = rnd() * 2 - 1, t = rnd() * TAU, s = Math.sqrt(1 - u * u), r = 900 + rnd() * 750;
      p[i * 3] = Math.cos(t) * s * r; p[i * 3 + 1] = u * r; p[i * 3 + 2] = Math.sin(t) * s * r;
      const k = rnd();
      col.setRGB(k < 0.6 ? 1 : k < 0.8 ? 0.7 : 1, k < 0.6 ? 1 : k < 0.8 ? 0.82 : 0.86, k < 0.6 ? 1 : k < 0.8 ? 1 : 0.62);
      c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b;
      a[i * 2] = 1.2 + Math.pow(rnd(), 6) * 4.5; a[i * 2 + 1] = rnd() * 100;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(p, 3));
    g.setAttribute("aCol", new THREE.BufferAttribute(c, 3));
    g.setAttribute("aSz", new THREE.BufferAttribute(a, 2));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2000);
    const m = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: uStars, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      vertexShader: [
        "attribute vec3 aCol; attribute vec2 aSz; uniform float uT; uniform float uDim; uniform float uPx; varying vec3 vC;",
        "void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);",
        "  float tw = 0.7 + 0.3 * sin(uT * (1.0 + fract(aSz.y) * 2.5) + aSz.y);",
        "  gl_PointSize = aSz.x * uPx * (0.6 + 0.4 * uDim); vC = aCol * tw * (0.25 + 0.75 * uDim); }",
      ].join("\n"),
      fragmentShader: "varying vec3 vC; void main() { vec2 d = gl_PointCoord - 0.5; float r = dot(d, d); if (r > 0.25) discard; gl_FragColor = vec4(vC * (1.0 - r * 4.0), 1.0); }",
    }));
    m.name = "mg5Stars"; m.frustumCulled = false; m.renderOrder = -90;
    group.add(m);
  }
  const uDust = { uCam: { value: new THREE.Vector3() }, uPx: uStars.uPx };
  {
    const n = 700, p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { p[i * 3] = rnd() * 70; p[i * 3 + 1] = rnd() * 70; p[i * 3 + 2] = rnd() * 70; }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(p, 3));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    const m = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: uDust, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      vertexShader: [
        "uniform vec3 uCam; uniform float uPx; varying float vA;",
        "void main() { vec3 w = mod(position - uCam + 35.0, 70.0) - 35.0 + uCam;",
        "  vec4 mv = viewMatrix * vec4(w, 1.0); gl_Position = projectionMatrix * mv;",
        "  float d = -mv.z; vA = smoothstep(34.0, 18.0, d) * smoothstep(0.5, 3.0, d);",
        "  gl_PointSize = clamp(40.0 / max(d, 1.0), 1.0, 6.0) * uPx; }",
      ].join("\n"),
      fragmentShader: "varying float vA; void main() { vec2 d = gl_PointCoord - 0.5; float r = dot(d, d); if (r > 0.25) discard; gl_FragColor = vec4(vec3(0.75, 0.85, 1.0) * vA * (1.0 - r * 4.0), 1.0); }",
    }));
    m.name = "mg5Dust"; m.frustumCulled = false;
    group.add(m);
  }

  // =====================================================================================================
  // the lane: a glowing see-through road under the steering window (7 m wide), chevrons scrolling forward
  // =====================================================================================================
  const uLane = { uHead: { value: 0 }, uT: { value: 0 }, uL: { value: L } };
  {
    const SEG = 700, HW = 3.9, OY = -2.45;
    const p = new Float32Array((SEG + 1) * 2 * 3), uv = new Float32Array((SEG + 1) * 2 * 2), idx = [];
    const f = { x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0, rx: 0, ry: 0, rz: 0, ux: 0, uy: 0, uz: 0 };
    for (let i = 0; i <= SEG; i++) {
      const s = (i / SEG) * L;
      rail.frameAt(s, f);
      for (let j = 0; j < 2; j++) {
        const ox = j ? HW : -HW, v = (i * 2 + j);
        p[v * 3] = f.x + f.rx * ox + f.ux * OY; p[v * 3 + 1] = f.y + f.ry * ox + f.uy * OY; p[v * 3 + 2] = f.z + f.rz * ox + f.uz * OY;
        uv[v * 2] = j; uv[v * 2 + 1] = s;
      }
      if (i < SEG) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(p, 3));
    g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: uLane, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: [
        "varying vec2 vUv; uniform float uHead; uniform float uT; uniform float uL;",
        "void main() {",
        "  float ahead = mod(vUv.y - uHead + uL, uL);",
        "  float fade = ahead < uL - 14.0 ? smoothstep(300.0, 60.0, ahead) : smoothstep(uL - 14.0, uL, ahead);",
        "  float x = abs(vUv.x - 0.5) * 2.0;",
        "  float edge = smoothstep(0.86, 0.97, x) * (1.0 - smoothstep(0.985, 1.0, x));",
        "  float chev = fract((vUv.y - uT * 9.0) / 5.0 + x * 0.35);",
        "  float ch = smoothstep(0.0, 0.08, chev) * (1.0 - smoothstep(0.12, 0.22, chev)) * (1.0 - x * 0.6);",
        "  float hue = vUv.y / uL * 6.2831;",
        "  vec3 cA = vec3(0.45, 0.95, 1.0), cB = vec3(1.0, 0.55, 0.9);",
        "  vec3 c = mix(cA, cB, 0.5 + 0.5 * sin(hue * 3.0 + uT * 0.4));",
        "  float a = edge * 0.9 + ch * 0.28 + 0.05;",
        "  gl_FragColor = vec4(c * a * fade, 1.0);",
        "}",
      ].join("\n"),
    }));
    m.name = "mg5Lane"; m.frustumCulled = false; m.renderOrder = 1;
    group.add(m);
  }

  // =====================================================================================================
  // the board: a puffy cosmic cushion (+ a soft glow shell)
  // =====================================================================================================
  const boardGeo = new THREE.SphereGeometry(1, 28, 12);
  {
    const p = boardGeo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const sx = Math.sign(x) * Math.pow(Math.abs(x), 0.55), sz = Math.sign(z) * Math.pow(Math.abs(z), 0.55);
      p.setXYZ(i, sx * 0.44, y * 0.1, sz * 0.8);
    }
    boardGeo.computeVertexNormals();
  }
  const board = new THREE.Mesh(boardGeo, new THREE.MeshStandardMaterial({ color: 0xb9f0ff, emissive: 0x7a5cff, emissiveIntensity: 0.6, roughness: 0.45, metalness: 0 }));
  board.name = "mg5Board"; board.receiveShadow = true; board.castShadow = false;
  const glow = new THREE.Mesh(boardGeo, new THREE.MeshBasicMaterial({ color: 0x8ff7ff, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.BackSide, fog: false }));
  glow.scale.set(1.25, 1.9, 1.15);
  board.add(glow);
  group.add(board);

  // =====================================================================================================
  // textures
  // =====================================================================================================
  const starTex = canvasTex(128, (g, S) => {
    const c = S / 2;
    g.globalCompositeOperation = "lighter";
    let gr = g.createRadialGradient(c, c, 0, c, c, c);
    gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.12, "rgba(255,250,220,0.95)"); gr.addColorStop(0.35, "rgba(255,210,120,0.35)"); gr.addColorStop(1, "rgba(255,180,90,0)");
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
    for (const [w, h] of [[c * 0.95, c * 0.07], [c * 0.07, c * 0.95]]) {
      gr = g.createRadialGradient(c, c, 0, c, c, Math.max(w, h));
      gr.addColorStop(0, "rgba(255,255,240,0.9)"); gr.addColorStop(1, "rgba(255,230,160,0)");
      g.fillStyle = gr; g.beginPath(); g.ellipse(c, c, w, h, 0, 0, TAU); g.fill();
    }
  });
  const ringTex = canvasTex(128, (g, S) => {
    const c = S / 2;
    g.strokeStyle = "rgba(255,240,150,1)"; g.lineWidth = 7;
    g.beginPath(); g.arc(c, c, c - 12, 0.25, PI / 2 - 0.25); g.stroke();
    g.beginPath(); g.arc(c, c, c - 12, PI / 2 + 0.25, PI - 0.25); g.stroke();
    g.beginPath(); g.arc(c, c, c - 12, PI + 0.25, 1.5 * PI - 0.25); g.stroke();
    g.beginPath(); g.arc(c, c, c - 12, 1.5 * PI + 0.25, TAU - 0.25); g.stroke();
    g.fillStyle = "rgba(255,250,200,1)";
    for (let k = 0; k < 4; k++) { const a = k * PI / 2; g.beginPath(); g.moveTo(c + Math.cos(a) * (c - 4), c + Math.sin(a) * (c - 4)); g.lineTo(c + Math.cos(a + 0.12) * (c - 26), c + Math.sin(a + 0.12) * (c - 26)); g.lineTo(c + Math.cos(a - 0.12) * (c - 26), c + Math.sin(a - 0.12) * (c - 26)); g.fill(); }
  });
  const nextTex = canvasTex(128, (g, S) => {
    const c = S / 2;
    g.strokeStyle = "rgba(200,240,255,0.9)"; g.lineWidth = 4; g.setLineDash([10, 9]);
    g.beginPath(); g.arc(c, c, c - 8, 0, TAU); g.stroke();
  });
  // a spiral galaxy (two log-spiral arms of dots + a bright core)
  const spiralTex = canvasTex(256, (g, S) => {
    const c = S / 2, r0 = rng(77);
    g.globalCompositeOperation = "lighter";
    let gr = g.createRadialGradient(c, c, 0, c, c, c);
    gr.addColorStop(0, "rgba(255,245,220,1)"); gr.addColorStop(0.12, "rgba(255,220,170,0.75)"); gr.addColorStop(0.45, "rgba(170,140,255,0.18)"); gr.addColorStop(1, "rgba(120,100,255,0)");
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 2600; i++) {
      const arm = i % 2, t = Math.pow(r0(), 0.8), a = arm * PI + t * 4.6 + (r0() - 0.5) * 0.5 * (1 - t * 0.5);
      const rr = (0.08 + t * 0.86) * c, sc = (r0() - 0.5) * 10 * (0.3 + t);
      const x = c + Math.cos(a) * rr + sc, y = c + Math.sin(a) * rr + (r0() - 0.5) * 10 * (0.3 + t);
      const k = r0();
      g.fillStyle = k < 0.5 ? "rgba(255,255,255,0.55)" : k < 0.8 ? "rgba(170,200,255,0.5)" : "rgba(255,160,220,0.5)";
      const s = 0.8 + r0() * 1.6;
      g.fillRect(x - s / 2, y - s / 2, s, s);
    }
  });
  // the same galaxy after the swirl: its stars arranged as a platypus (body, tail, bill, eye, feet)
  const platyTex = canvasTex(256, (g, S) => {
    const r0 = rng(91);
    g.globalCompositeOperation = "lighter";
    let gr = g.createRadialGradient(128, 136, 0, 128, 136, 120);
    gr.addColorStop(0, "rgba(255,210,150,0.55)"); gr.addColorStop(0.5, "rgba(255,150,200,0.16)"); gr.addColorStop(1, "rgba(255,150,200,0)");
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
    const inEl = (x, y, cx, cy, rx, ry) => ((x - cx) * (x - cx)) / (rx * rx) + ((y - cy) * (y - cy)) / (ry * ry) <= 1;
    const shape = (x, y) => inEl(x, y, 122, 138, 64, 36) ? 1 : inEl(x, y, 50, 146, 34, 17) ? 2 : inEl(x, y, 206, 128, 34, 12) ? 3 : (inEl(x, y, 100, 178, 10, 9) || inEl(x, y, 150, 178, 10, 9)) ? 2 : 0;
    for (let i = 0; i < 4200; i++) {
      const x = 8 + r0() * 240, y = 70 + r0() * 130, k = shape(x, y);
      if (!k) continue;
      g.fillStyle = k === 3 ? "rgba(140,210,255,0.75)" : k === 2 ? "rgba(255,190,120,0.6)" : "rgba(255,225,160,0.6)";
      const s = 1 + r0() * 1.8;
      g.fillRect(x - s / 2, y - s / 2, s, s);
    }
    gr = g.createRadialGradient(170, 124, 0, 170, 124, 9);
    gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr; g.fillRect(150, 104, 40, 40);
  });

  // =====================================================================================================
  // targets: stars (billboards), galaxies (two oriented quad sets), the cosmic giants (three instanced meshes)
  // =====================================================================================================
  const stars = billboards("mg5StarT", starTex, 40, { order: 3 });
  const galMat = (tex) => new THREE.MeshBasicMaterial({ map: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false });
  const galaxies = {
    spiral: oriented("mg5GalaxyA", new THREE.PlaneGeometry(2, 2), galMat(spiralTex), 24),
    platy: oriented("mg5GalaxyB", new THREE.PlaneGeometry(2, 2), galMat(platyTex), 24),
  };
  galaxies.spiral.mesh.renderOrder = 2; galaxies.platy.mesh.renderOrder = 2;

  // ---- the black hole: an event horizon, a photon ring, a glowing accretion disc
  function holeGeo() {
    const core = paint(new THREE.SphereGeometry(2.2, 22, 14), (x, y, z, c) => c.set(0x0a0514));
    const disc = paint(new THREE.RingGeometry(2.6, 7.2, 56, 3).rotateX(-PI / 2), (x, y, z, c) => {
      const r = Math.hypot(x, z), k = clamp((r - 2.6) / 4.6, 0, 1);
      c.set(k < 0.25 ? 0xfff2c8 : k < 0.5 ? 0xffb04a : k < 0.78 ? 0xff5fae : 0x4a2a8a);
    });
    const ring = paint(new THREE.TorusGeometry(2.5, 0.13, 6, 48), (x, y, z, c) => c.set(0xfff6d8));
    return merge([core, disc, ring]);
  }
  // ---- the nebula whale: a big friendly star-speckled whale
  function whaleGeo() {
    const r0 = rng(31);
    const prof = [[0, -7], [0.55, -6.2], [1.25, -4.6], [2.15, -2.4], [2.7, 0], [2.75, 1.8], [2.4, 3.8], [1.7, 5.4], [0.8, 6.5], [0.01, 7]];
    const body = new THREE.LatheGeometry(prof.map((q) => new THREE.Vector2(q[0], q[1])), 20).rotateX(PI / 2).scale(1, 0.85, 1);
    paint(body, (x, y, z, c) => {
      if (y < -0.7) c.set(0xffd2e6); else c.set(r0() < 0.06 ? 0xffffff : y > 1.2 ? 0x3b6fd8 : 0x4f98e6);
    });
    const fl = (sx) => paint(new THREE.SphereGeometry(1, 12, 8).scale(3.2, 0.26, 1.4).rotateY(sx * 0.45).translate(sx * 1.9, 0, -7.3), (x, y, z, c) => c.set(0x3b6fd8));
    const fin = (sx) => paint(new THREE.SphereGeometry(1, 10, 6).scale(2.2, 0.22, 0.95).rotateZ(-sx * 0.4).translate(sx * 2.7, -0.9, 2.2), (x, y, z, c) => c.set(0x4f98e6));
    const eye = (sx) => paint(new THREE.SphereGeometry(0.3, 10, 8).translate(sx * 2.0, 0.35, 4.7), (x, y, z, c) => c.set(0x101018));
    const shine = (sx) => paint(new THREE.SphereGeometry(0.11, 6, 4).translate(sx * 2.22, 0.48, 4.86), (x, y, z, c) => c.set(0xffffff));
    return merge([body, fl(1), fl(-1), fin(1), fin(-1), eye(1), eye(-1), shine(1), shine(-1)]);
  }
  // ---- the quasar: a blazing core, a disc and two jets
  function quasarGeo() {
    const core = paint(new THREE.SphereGeometry(1.8, 20, 14), (x, y, z, c) => c.set(0xf2fbff));
    const disc = paint(new THREE.RingGeometry(2.2, 4.8, 40, 2).rotateX(-PI / 2), (x, y, z, c) => { const k = (Math.hypot(x, z) - 2.2) / 2.6; c.set(k < 0.4 ? 0xc8ecff : 0x8a72ff); });
    const jet = (sy) => {
      const g = new THREE.ConeGeometry(1.5, 12, 14, 2, true).rotateX(PI).translate(0, 6.9, 0);
      if (sy < 0) g.rotateX(PI);
      return paint(g, (x, y, z, c) => { const k = clamp(Math.abs(y) / 13, 0, 1); c.set(k < 0.3 ? 0xd8f6ff : k < 0.65 ? 0x7fd8ff : 0xa07cff); });
    };
    return merge([core, disc, jet(1), jet(-1)]);
  }
  const giantMat = (lit) => lit
    ? new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x1a2a55, side: THREE.FrontSide })
    : new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false, toneMapped: false });
  const giants = {
    hole: oriented("mg5Holes", holeGeo(), giantMat(false), 4),
    whale: oriented("mg5Whales", whaleGeo(), giantMat(true), 4),
    quasar: oriented("mg5Quasars", quasarGeo(), giantMat(false), 4),
  };

  // =====================================================================================================
  // boost rings, asteroid pillows, the aim reticle
  // =====================================================================================================
  const rings = oriented("mg5Rings", paint(new THREE.TorusGeometry(1.65, 0.16, 8, 40), (x, y, z, c) => c.set(Math.atan2(y, x) > 0 ? 0xffe27a : 0x8ff7ff)),
    new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false }), 6);
  const rockGeo = new THREE.IcosahedronGeometry(1, 2);
  {
    const p = rockGeo.attributes.position, r0 = rng(13);
    const bump = new Float32Array(42);
    for (let i = 0; i < 42; i++) bump[i] = r0();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const k = 1 + 0.08 * Math.sin(x * 5 + y * 3) * Math.cos(z * 4) ;
      p.setXYZ(i, Math.sign(x) * Math.pow(Math.abs(x), 0.75) * 1.15 * k, y * 0.6 * k, Math.sign(z) * Math.pow(Math.abs(z), 0.75) * 0.95 * k);
    }
    rockGeo.computeVertexNormals();
  }
  const rocks = oriented("mg5Rocks", rockGeo, new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x2a1840 }), 10);
  const reticle = billboards("mg5Reticle", ringTex, 1, { depthTest: false, order: 20 });
  const nextMark = billboards("mg5Next", nextTex, 1, { depthTest: false, order: 20 });

  // =====================================================================================================
  // per frame
  // =====================================================================================================
  function setCamera(camera) {
    camera.updateMatrixWorld();
    const e = camera.matrixWorld.elements;
    CB[0] = e[0]; CB[1] = e[1]; CB[2] = e[2]; CB[3] = e[4]; CB[4] = e[5]; CB[5] = e[6]; CB[6] = e[8]; CB[7] = e[9]; CB[8] = e[10];
    camPos.set(e[12], e[13], e[14]);
    sky.position.copy(camPos);
    uDust.uCam.value.copy(camPos);
  }
  function update(dt) {
    uSky.uT.value += dt; uStars.uT.value += dt; uLane.uT.value += dt;
  }
  function setDim(k) { uSky.uDim.value = clamp(k, 0, 1); uStars.uDim.value = clamp(k, 0, 1); }
  function commit() {
    stars.commit(); galaxies.spiral.commit(); galaxies.platy.commit();
    giants.hole.commit(); giants.whale.commit(); giants.quasar.commit();
    rings.commit(); rocks.commit(); reticle.commit(); nextMark.commit();
  }

  const world = {
    name: "mg5space", group,
    env: { background: 0x1d1442, fog: [0x1d1442, 900, 2400], hemi: [0xd6dcff, 0x6a4a9a, 1.7], sun: [0xfff2e6, 1.7], sunDir: [-0.4, 0.8, -0.45], far: 2600, dark: true },
    heightAt() { return -1000; },
    colliders: [],
  };

  return { world, group, rail, board, stars, galaxies, giants, rings, rocks, reticle, nextMark, lane: uLane, setCamera, setDim, update, commit, rng };
}
