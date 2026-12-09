// a2peakPortal.js - the RED portal on the summit (AREA2.md Part C, level 20). Not the violet Far Lands ring: a tear in
// the air the colour of embers - a deep crimson whirlpool with a hot orange rim and a black eye with one red pinpoint in
// it, inside a circle of dark standing stones whose runes glow, embers spiralling in, and a faint red beam over the
// summit that you can see from the village far below (through the clouds).
// createRedPortal(THREE, { tN }) -> { group, stones (world offsets after place), place(x, y, z, yaw, scale), set(k)
//   (0 asleep .. 1 wide open), flare(f) (0..1 the swallow-you burst), beam(v), centre (Vector3, world), update(dt, t, cam),
//   reset() }.  9 draw calls, ~3k triangles. Nothing allocates in update().
const PI = Math.PI, TAU = PI * 2;

export function createRedPortal(THREE, o) {
  const tN = o.tN;
  const group = new THREE.Group(); group.name = "a2redPortal";
  const RY = 2.0, RR = 1.9; // ring centre height, radius
  const U = { uT: { value: 0 }, uK: { value: 0.35 }, uF: { value: 0 }, tN: { value: tN } };

  // the whirlpool
  const disc = new THREE.Mesh(new THREE.CircleGeometry(RR, 72), new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    vertexShader: "varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `uniform float uT, uK, uF; uniform sampler2D tN; varying vec2 vP;
      void main(){
        float r = length(vP) / ${RR.toFixed(2)}; float a = atan(vP.y, vP.x);
        float sw = a * 3.0 + log(r + 0.03) * 5.0 - uT * (1.8 + uF * 4.0);
        float arms = 0.5 + 0.5 * sin(sw);
        float n = texture2D(tN, vec2(a / 6.2831853 * 2.0 + uT * 0.03, r * 0.7 - uT * 0.22)).r;
        vec3 deep = vec3(0.22, 0.0, 0.015), mid = vec3(0.9, 0.04, 0.03), hot = vec3(1.0, 0.42, 0.16);
        vec3 c = mix(deep, mid, arms * (0.35 + 0.65 * n));
        c = mix(c, hot, smoothstep(0.72, 0.97, r) * (0.75 + 0.25 * n));
        float core = smoothstep(0.34, 0.02, r);
        c = mix(c, vec3(0.015, 0.0, 0.0), core * 0.9);
        c += vec3(1.0, 0.16, 0.08) * smoothstep(0.075, 0.0, r) * (0.7 + 0.3 * sin(uT * 5.0));
        c = mix(c, vec3(1.0, 0.7, 0.55), uF * smoothstep(0.9, 0.0, r) * 0.8);
        float alpha = smoothstep(1.0, 0.93, r) * clamp(uK * 1.4, 0.0, 1.0);
        gl_FragColor = vec4(c * (0.55 + 0.75 * uK + uF), alpha);
        #include <colorspace_fragment>
      }`,
  }));
  disc.position.y = RY; disc.name = "a2portalDisc"; disc.renderOrder = 6;
  group.add(disc);

  // the hot rim
  const rim = new THREE.Mesh(new THREE.TorusGeometry(RR + 0.03, 0.085, 8, 80), new THREE.ShaderMaterial({
    uniforms: U, fog: false,
    vertexShader: "varying float vA; void main(){ vA = atan(position.y, position.x); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `uniform float uT, uK, uF; varying float vA;
      void main(){ float f = 0.75 + 0.25 * sin(vA * 9.0 + uT * 7.0) * sin(vA * 4.0 - uT * 3.1);
        gl_FragColor = vec4(vec3(1.0, 0.22 + 0.25 * f, 0.08) * (0.5 + 1.3 * uK * f + uF), 1.0);
        #include <colorspace_fragment>
      }`,
  }));
  rim.position.y = RY; rim.name = "a2portalRim";
  group.add(rim);

  // the standing stones (one merged mesh) + their runes (one additive mesh)
  const stones = [];
  {
    const sp = [], sc = [], si = [], rp = [], ri = [];
    const v = new THREE.Vector3();
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const N = 7;
    for (let k = 0; k < N; k++) {
      const a = PI + (k - (N - 1) / 2) * (TAU / (N + 2)); // a horseshoe open toward +z (the way you come)
      const r = 4.6, x = Math.sin(a) * r, z = Math.cos(a) * r, h = 2.6 + rnd() * 1.6 - Math.abs(k - 3) * 0.15, w = 0.55 + rnd() * 0.2;
      stones.push({ lx: x, lz: z, r: w + 0.15, x: 0, z: 0 });
      const g = new THREE.BoxGeometry(w * 2, h, w * 1.4, 2, 4, 2);
      const P = g.attributes.position;
      for (let i = 0; i < P.count; i++) {
        v.fromBufferAttribute(P, i);
        const t = (v.y + h / 2) / h;
        v.x *= 1 - t * 0.35; v.z *= 1 - t * 0.3;
        v.x += Math.sin(v.y * 3.1 + k) * 0.05; v.y += t > 0.99 ? (Math.sin(v.x * 5 + k) * 0.25) : 0;
        P.setXYZ(i, v.x, v.y, v.z);
      }
      g.computeVertexNormals();
      g.rotateY(a + PI + (rnd() - 0.5) * 0.2).rotateZ((rnd() - 0.5) * 0.08).translate(x, h / 2 - 0.15, z);
      const base = sp.length / 3;
      const gp = g.attributes.position, gi = g.index;
      for (let i = 0; i < gp.count; i++) { sp.push(gp.getX(i), gp.getY(i), gp.getZ(i)); const d = 0.12 + rnd() * 0.05; sc.push(d, d * 0.85, d * 0.9); }
      for (let i = 0; i < gi.count; i++) si.push(base + gi.getX(i));
      g.dispose();
      // runes: three little glyph bars on the inner face
      const nx = -Math.sin(a), nz = -Math.cos(a), tx = Math.cos(a), tz = -Math.sin(a);
      for (let j = 0; j < 3; j++) {
        const cy = 0.7 + j * 0.55, cx = x + nx * (w * 0.72), cz = z + nz * (w * 0.72);
        const hw = 0.06 + rnd() * 0.12, hh = 0.14 + rnd() * 0.08, b = rp.length / 3;
        const ox = (rnd() - 0.5) * 0.2;
        rp.push(cx + tx * (ox - hw), cy - hh, cz + tz * (ox - hw), cx + tx * (ox + hw), cy - hh, cz + tz * (ox + hw), cx + tx * (ox + hw), cy + hh, cz + tz * (ox + hw), cx + tx * (ox - hw), cy + hh, cz + tz * (ox - hw));
        ri.push(b, b + 1, b + 2, b, b + 2, b + 3);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(sp, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(sc, 3));
    g.setIndex(si); g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.05, flatShading: true }));
    m.name = "a2portalStones"; m.castShadow = true; m.receiveShadow = true;
    group.add(m);
    const rg = new THREE.BufferGeometry();
    rg.setAttribute("position", new THREE.Float32BufferAttribute(rp, 3)); rg.setIndex(ri);
    const runes = new THREE.Mesh(rg, new THREE.ShaderMaterial({
      uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      vertexShader: "varying float vY; void main(){ vY = position.y + position.x * 0.7; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: "uniform float uT, uK; varying float vY; void main(){ float p = 0.55 + 0.45 * sin(uT * 2.2 - vY * 2.0); gl_FragColor = vec4(vec3(1.0, 0.18, 0.06) * (0.25 + uK * 1.2) * p, 1.0); }",
    }));
    runes.name = "a2portalRunes";
    group.add(runes);
  }

  // the scorched ground with glowing cracks
  const scorch = new THREE.Mesh(new THREE.CircleGeometry(4.2, 48).rotateX(-PI / 2), new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    vertexShader: "varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `uniform float uT, uK; uniform sampler2D tN; varying vec2 vP;
      void main(){ float r = length(vP) / 4.2; vec4 n = texture2D(tN, vP * 0.09 + 0.3);
        float crack = smoothstep(0.08, 0.0, n.b) * smoothstep(1.0, 0.3, r);
        float burn = smoothstep(1.0, 0.2, r) * 0.75;
        vec3 c = mix(vec3(0.05, 0.03, 0.03), vec3(1.0, 0.2, 0.05) * (0.6 + 0.4 * sin(uT * 3.0 + n.a * 6.28)), crack * (0.3 + uK));
        gl_FragColor = vec4(c, max(burn, crack));
        #include <colorspace_fragment>
      }`,
  }));
  scorch.position.y = 0.05; scorch.name = "a2portalScorch"; scorch.renderOrder = 2;
  group.add(scorch);

  // glow sprites: the near halo, and the far beacon (seen through the clouds from the village)
  function glowTex(stops) {
    const cv = document.createElement("canvas"); cv.width = cv.height = 128;
    const g = cv.getContext("2d"), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    stops.forEach(([o, c]) => gr.addColorStop(o, c));
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  const haloMat = new THREE.SpriteMaterial({ map: glowTex([[0, "rgba(255,120,80,1)"], [0.3, "rgba(230,30,20,0.55)"], [1, "rgba(120,0,0,0)"]]), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, opacity: 0.6 });
  const halo = new THREE.Sprite(haloMat); halo.position.y = RY; halo.scale.setScalar(9); halo.name = "a2portalHalo"; halo.renderOrder = 7;
  group.add(halo);
  const farMat = new THREE.SpriteMaterial({ map: glowTex([[0, "rgba(255,90,70,1)"], [0.25, "rgba(220,20,20,0.4)"], [1, "rgba(100,0,0,0)"]]), transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, fog: false, opacity: 0.3 });
  const farGlow = new THREE.Sprite(farMat); farGlow.position.y = RY + 4; farGlow.scale.setScalar(46); farGlow.name = "a2portalFar"; farGlow.renderOrder = 11;
  group.add(farGlow);
  // the faint beam
  const beamMat = new THREE.ShaderMaterial({
    uniforms: { uB: { value: 0.5 }, uT: U.uT }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    vertexShader: "varying float vH; varying vec3 vN; varying vec3 vV; void main(){ vH = position.y / 70.0 + 0.5; vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * mv; }",
    fragmentShader: "uniform float uB, uT; varying float vH; varying vec3 vN; varying vec3 vV; void main(){ float edge = pow(abs(dot(vN, vV)), 1.5); float a = (1.0 - vH) * (1.0 - vH) * edge * uB * (0.8 + 0.2 * sin(uT * 1.7 + vH * 9.0)); gl_FragColor = vec4(vec3(1.0, 0.15, 0.08) * a, 1.0); }",
  });
  const beamM = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 2.2, 70, 18, 1, true).translate(0, 35 + RY, 0), beamMat);
  beamM.name = "a2portalBeam"; beamM.renderOrder = 5;
  group.add(beamM);

  // embers spiralling into the eye
  const NE = 240;
  const eg = new THREE.BufferGeometry();
  const ePos = new Float32Array(NE * 3), eSeed = new Float32Array(NE);
  for (let i = 0; i < NE; i++) { eSeed[i] = (i * 0.6180339) % 1; ePos[i * 3] = i; }
  eg.setAttribute("position", new THREE.BufferAttribute(ePos, 3));
  eg.setAttribute("aSeed", new THREE.BufferAttribute(eSeed, 1));
  const embers = new THREE.Points(eg, new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    vertexShader: `uniform float uT, uK, uF; attribute float aSeed; varying float vA;
      void main(){
        float life = fract(uT * (0.18 + aSeed * 0.12) + aSeed * 7.3);
        float r = mix(6.5, 0.05, pow(life, 0.7));
        float a = aSeed * 40.0 + life * (6.0 + aSeed * 6.0) + uT * 0.2;
        vec3 p = vec3(cos(a) * r, ${RY.toFixed(2)} + sin(a) * r * 0.55 + (aSeed - 0.5) * 1.2 * (1.0 - life), (1.0 - life) * (aSeed - 0.5) * 3.0);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        vA = smoothstep(0.0, 0.15, life) * smoothstep(1.0, 0.8, life) * (0.3 + uK + uF);
        gl_PointSize = (2.0 + aSeed * 3.0) * 60.0 / max(-mv.z, 0.5);
      }`,
    fragmentShader: "varying float vA; void main(){ float r = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, r) * vA; if (a < 0.01) discard; gl_FragColor = vec4(vec3(1.0, 0.35 + 0.3 * (0.5 - r), 0.1) * a, 1.0); }",
  }));
  embers.frustumCulled = false; embers.name = "a2portalEmbers"; embers.renderOrder = 7;
  group.add(embers);

  const centre = new THREE.Vector3();
  let k = 0.35, kTo = 0.35, flareF = 0, farBase = 0.3;
  const api = {
    group, stones, RY, RR, centre,
    get k() { return k; },
    place(x, y, z, yaw, s) {
      group.position.set(x, y, z); group.rotation.set(0, yaw, 0); group.scale.setScalar(s || 1);
      const c = Math.cos(yaw), sn = Math.sin(yaw), sc = s || 1;
      for (const st of stones) { st.x = (st.lx * c + st.lz * sn) * sc; st.z = (-st.lx * sn + st.lz * c) * sc; }
      centre.set(x, y + RY * sc, z);
    },
    // open amount: eases there (instant = true snaps)
    set(v, instant) { kTo = v; if (instant) { k = v; U.uK.value = v; } },
    flare(f) { flareF = f; U.uF.value = f; },
    beam(v) { beamMat.uniforms.uB.value = v; farBase = 0.3 * Math.min(1, v * 2); },
    showRing(on) { for (const m of [disc, rim, halo, embers]) m.visible = on; },
    showStones(on) { group.children.forEach((m) => { if (m.name === "a2portalStones" || m.name === "a2portalRunes" || m.name === "a2portalScorch") m.visible = on; }); },
    update(dt, t, cam) {
      U.uT.value += dt;
      if (k !== kTo) { const d = kTo - k, st = dt * 0.6; k = Math.abs(d) <= st ? kTo : k + Math.sign(d) * st; U.uK.value = k; }
      const s = 0.25 + 0.75 * Math.min(1, k * 1.25) + flareF * 0.6;
      disc.scale.setScalar(s); rim.scale.setScalar(s);
      halo.scale.setScalar(5 + 8 * k + flareF * 20);
      haloMat.opacity = 0.25 + 0.5 * k + flareF * 0.5;
      // the rim's light flickers
      rim.rotation.z += dt * 0.2;
      // the far beacon only from far away (close up it would wash the screen red)
      if (cam) { const d = cam.position.distanceTo(centre); farMat.opacity = farBase * Math.min(1, Math.max(0, (d - 70) / 90)); }
      void t;
    },
    reset() { k = kTo = 0.35; flareF = 0; U.uK.value = k; U.uF.value = 0; api.beam(0.5); api.showRing(true); api.showStones(true); group.visible = true; },
  };
  return api;
}
