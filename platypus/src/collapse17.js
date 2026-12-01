// collapse17.js - LEVEL 17: TIME AND SPACE COLLAPSE (LEVELS4.md B9). createCollapse17(ctx, sound) -> collapse (key "collapse17").
// collapse.play(world, onDone)  ~9 s on REAL time (ctx.time.rawDt; the world itself slows to 0.05):
//   0.0  time scale 1 -> 0.05 over 2 s, colour drains (cinema tint "sad"), the music swells backwards
//   0.8  the sky dome shatters into a SHARD FIELD (one InstancedMesh, 600 triangles, sky-coloured) flying outward, spinning
//   2.0  the cushion quilt peels upward in rings, the horizon folds (world.setPeel / setFold)
//   0.5  a double CLOCK RING (one mesh: two rings, one turning each way, faster and faster) grows round the player
//   5.4  the shards implode into a point of light; 6.0 tape stop to silence; 7.2 one heartbeat; 7.6 white (1.2 s)
// collapse.stop() (cancel, leaves the world as it is), collapse.reset() (world + time back), collapse.update(rawDt),
// collapse.playing, collapse.t. Budget: 3 draw calls (shards, clocks, the light), 600 + 4 + 2 triangles.
const PI = Math.PI, TAU = PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const seg = (t, a, b) => smooth((t - a) / (b - a));
const N = 600;
export const COLLAPSE_LEN = 8.9;

export function createCollapse17(ctx, sound) {
  const THREE = ctx.THREE;
  const group = new THREE.Group(); group.name = "collapse17";
  let snd = sound || null;
  function S(name, a, b) { const f = snd && snd[name]; return typeof f === "function" ? f.call(snd, a, b) : undefined; }
  function A(name, a, b) { const o = ctx.audio, f = o && o[name]; return typeof f === "function" ? f.call(o, a, b) : undefined; }
  function M(name, a, b) { const o = ctx.music, f = o && o[name]; return typeof f === "function" ? f.call(o, a, b) : undefined; }

  // ---- the shard field: one triangle per instance
  const tri = new THREE.BufferGeometry();
  tri.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-0.6, -0.4, 0, 0.7, -0.5, 0, 0.05, 0.75, 0]), 3));
  tri.computeVertexNormals();
  const shardMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, fog: false, transparent: true, opacity: 1, depthWrite: false });
  const shards = new THREE.InstancedMesh(tri, shardMat, N);
  shards.name = "collapseShards"; shards.frustumCulled = false; shards.visible = false;
  const col = new THREE.Color();
  const D = new Float32Array(N * 3), SP = new Float32Array(N * 4), SZ = new Float32Array(N);
  {
    let s = 0x1717c0;
    const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    for (let i = 0; i < N; i++) {
      const y = 0.08 + 0.92 * rnd(), a = rnd() * TAU, r = Math.sqrt(1 - y * y);
      D[i * 3] = Math.sin(a) * r; D[i * 3 + 1] = y; D[i * 3 + 2] = Math.cos(a) * r;
      SP[i * 4] = rnd() - 0.5; SP[i * 4 + 1] = rnd() - 0.5; SP[i * 4 + 2] = rnd() - 0.5; SP[i * 4 + 3] = 0.6 + 2.4 * rnd();
      SZ[i] = 1.4 + 4.5 * rnd();
      col.setScalar(0.7 + 0.5 * rnd()); if (rnd() < 0.18) col.setRGB(1.2, 1.0, 1.5);
      shards.setColorAt(i, col);
    }
  }
  group.add(shards);

  // ---- the double clock ring: two quads in one geometry, aDir = +1 / -1
  const cg = new THREE.BufferGeometry();
  {
    const p = [], d = [], uv = [], idx = [];
    [[1, 1], [0.72, -1]].forEach(([s, dir], k) => {
      const b = k * 4;
      p.push(-s, 0, -s, s, 0, -s, s, 0, s, -s, 0, s);
      uv.push(-1, -1, 1, -1, 1, 1, -1, 1);
      d.push(dir, dir, dir, dir);
      idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
    });
    cg.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    cg.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    cg.setAttribute("aDir", new THREE.Float32BufferAttribute(d, 1));
    cg.setIndex(idx);
  }
  const clockU = { uRot: { value: 0 }, uK: { value: 0 } };
  const clocks = new THREE.Mesh(cg, new THREE.ShaderMaterial({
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
  clocks.name = "collapseClocks"; clocks.frustumCulled = false; clocks.visible = false; clocks.renderOrder = 5;
  group.add(clocks);

  // ---- the point of light the shards implode into
  const lightMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, fog: false });
  {
    const cv = document.createElement("canvas"); cv.width = cv.height = 64;
    const g = cv.getContext("2d"), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.25, "rgba(255,248,235,0.7)"); gr.addColorStop(1, "rgba(255,240,220,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    lightMat.map = new THREE.CanvasTexture(cv);
  }
  const light = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), lightMat);
  light.name = "collapseLight"; light.frustumCulled = false; light.visible = false; light.renderOrder = 6;
  group.add(light);

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
  const C0 = new THREE.Vector3(), PT = new THREE.Vector3(), fwd = new THREE.Vector3();
  let world = null, done = null, t = 0, on = false;
  const fired = { crack: false, shards: false, tape: false, beat: false, white: false };

  const collapse = {
    group,
    get playing() { return on; },
    get t() { return t; },
    setSound(s) { snd = s; },
    play(w, onDone) {
      world = w; done = onDone || null; t = 0; on = true;
      fired.crack = fired.shards = fired.tape = fired.beat = fired.white = false;
      if (group.parent !== w.group) w.group.add(group);
      const cam = ctx.camera;
      C0.copy(cam ? cam.position : v.set(0, 2, 0));
      if (world.skyColor) world.skyColor(shardMat.color); else shardMat.color.set(0x8a70c0);
      shards.visible = false; clocks.visible = true; clockU.uK.value = 0; clockU.uRot.value = 0; light.visible = false; lightMat.opacity = 0;
      ctx.setTimeScale(0.05, 2);
      S("reverseSwell", 5.5); M("duck", 0.85, 1.5);
    },
    stop() { on = false; done = null; },
    reset() {
      on = false; done = null; t = 0;
      shards.visible = false; clocks.visible = false; light.visible = false;
      if (world) { if (world.setPeel) world.setPeel(0); if (world.setFold) world.setFold(0); if (world.setShatter) world.setShatter(0); }
      if (group.parent) group.parent.remove(group);
    },
    update(rawDt) {
      if (!on) return;
      t += Math.min(rawDt, 0.1);
      const P = ctx.player;
      ctx.cinema.tint("sad", 0.95 * seg(t, 0, 3));
      // (plain flag checks, no closures: nothing is allocated per frame)
      if (t >= 0.6 && !fired.crack) { fired.crack = true; if (world.setCracks) world.setCracks(1, 0.4); S("skyCrack"); ctx.cinema.shake(0.03, 0.8); }
      if (t >= 0.8 && !fired.shards) { fired.shards = true; shards.visible = true; }
      if (t >= 6.0 && !fired.tape) { fired.tape = true; S("tapeStop", 1.3); M("stop", 1.2); }
      if (t >= 7.2 && !fired.beat) { fired.beat = true; A("heartDrop"); }
      if (t >= 7.6 && !fired.white) { fired.white = true; ctx.cinema.fade("white", 1.2); }
      // the sky
      if (world.setShatter) world.setShatter(seg(t, 0.8, 2.0));
      if (world.setPeel) world.setPeel(seg(t, 2.0, 6.5));
      if (world.setFold) world.setFold(seg(t, 2.5, 6.8));
      // the clocks: grow round the player, spin faster and faster
      const ck = seg(t, 0.5, 4.5);
      clockU.uK.value = ck * (1 - seg(t, 7.0, 7.8));
      clockU.uRot.value += rawDt * (0.3 + t * t * 0.9);
      clocks.position.set(P.x, P.y + 0.25 + 0.6 * ck, P.z);
      clocks.scale.setScalar(0.6 + 3.2 * ck);
      // the shards
      if (shards.visible) {
        const cam = ctx.camera;
        if (cam) { fwd.set(0, 0, -1).applyQuaternion(cam.quaternion); PT.copy(cam.position).addScaledVector(fwd, 9); }
        else PT.set(P.x, P.y + 1, P.z);
        const out = seg(t, 0.8, 5.0), imp = seg(t, 5.2, 7.0);
        for (let i = 0; i < N; i++) {
          const dx = D[i * 3], dy = D[i * 3 + 1], dz = D[i * 3 + 2];
          const r = 46 + 50 * out * (0.5 + SP[i * 4 + 3] * 0.3);
          v.set(C0.x + dx * r, C0.y + dy * r * 0.8 - 6 * out, C0.z + dz * r);
          if (imp > 0) v.lerp(PT, imp);
          const spin = SP[i * 4 + 3] * t * 1.6;
          q.setFromEuler(e.set(SP[i * 4] * 6 + spin, SP[i * 4 + 1] * 6 + spin * 0.7, SP[i * 4 + 2] * 6));
          const s = SZ[i] * (1 - 0.97 * imp) * seg(t, 0.8, 1.2);
          m4.compose(v, q, sc.set(s, s, s));
          shards.setMatrixAt(i, m4);
        }
        shards.instanceMatrix.needsUpdate = true;
        shardMat.opacity = 1 - seg(t, 6.6, 7.2);
        // the point of light
        const lk = seg(t, 5.6, 7.0);
        if (lk > 0) {
          light.visible = true; light.position.copy(PT);
          if (cam) light.quaternion.copy(cam.quaternion);
          light.scale.setScalar(0.5 + 26 * lk * lk);
          lightMat.opacity = Math.min(1, lk * 1.4);
        }
      }
      if (t >= COLLAPSE_LEN) {
        on = false;
        const f = done; done = null;
        if (f) f();
      }
    },
    dispose() { tri.dispose(); shardMat.dispose(); cg.dispose(); lightMat.map.dispose(); lightMat.dispose(); },
  };
  return collapse;
}
