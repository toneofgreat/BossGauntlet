// selfboss.js - LEVEL 17 "YOURSELF": the scarred self and the new self (LEVELS4.md B8).
// createSelfBoss(ctx, world) -> { group, scarred, clean } (key "selfboss").
// Each boss is an own createPlatypus(THREE) (the player variant, no gear: 3 draw calls) driven by its
// own locomotion with the player's numbers (3 m/s walk, jump 6 m/s, gravity 17), so it moves exactly like you. The
// scarred self gets healed scars on ITS OWN materials (onBeforeCompile; platypus.js is not touched): three claw scars
// across the back, a notch out of the bill, a torn tail, one eye glowing violet, darker matted fur and a violet rim.
// The clean self is your exact look with a warm-white rim and a CLOCK RING under it that turns.
// Up to 2 AFTERIMAGES (the same skinned geometry drawn again with a translucent additive material: 2 calls each).
//
// boss.start(phase), stop(), reset(phase); phase, hp (0..1 of the current phase), total (0..1 overall), stunned, defeated
// boss.hit(kind "sting"|"slap"|"pulse"|"scream", power) -> "miss"|"parry"|"hit"|"stagger"|"phase"|"down"
// boss.strike(kind, x, z, reach) -> the same, against the nearest of the boss and its afterimages ("shatter" for one)
// boss.scream(x, z) -> "clash" | the hit result | "miss" (the player screamed), boss.clashTap() (each tap of SCREAM)
// boss.noteAction(kind) (ECHO: the player's sting / slap / scream / jump, repeated 1 s later)
// boss.onAttack = (name, x, z, t) telegraphs; boss.onEvent = (type, data): "phase", "parry", "clash", "clashWin",
//   "clashLose", "rewind", "lastStand", "lastParry", "lastScream", "down", "gone", "hitPlayer", "shatter"
// boss.clash = { active, need, got, timeLeft }
// Budget: the two bosses are never shown together; boss + its eye glow + 2 afterimages <= 9 draw calls, <= 40k tris.
import { createPlatypus } from "./platypus.js";

const PI = Math.PI, TAU = PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const wrap = (a) => { while (a > PI) a -= TAU; while (a < -PI) a += TAU; return a; };
const GRAV = 17, JUMP = 6;
const DMG = { sting: 0.06, slap: 0.08, pulse: 0.15, scream: 0.1 };
// the scarred self takes 1.4x: about 7-12 landed hits per phase (fewer while it is open after an attack), ~25-30 for the
// whole fight against 8 hearts + 4 from the flowers. INSANE, but a child who learns its tells can win it.
const SCAR_TAKES = 1.4;
const REACH = { sting: 1.35, slap: 1.75 };

export function createSelfBoss(ctx, world) {
  const THREE = ctx.THREE;
  const P = ctx.player;
  const group = new THREE.Group(); group.name = "selfboss";
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
  const now = () => (ctx.time ? ctx.time.now : 0);
  function A(name, a, b, c) { const o = ctx.audio, f = o && o[name]; return typeof f === "function" ? f.call(o, a, b, c) : undefined; }
  function FX(name, a, b, c, d, e, g) { const o = ctx.fx, f = o && o[name]; return typeof f === "function" ? f.call(o, a, b, c, d, e, g) : undefined; }
  let snd = null; // sound17, handed in by the level (boss.setSound)
  function S(name, a, b) { const f = snd && snd[name]; return typeof f === "function" ? f.call(snd, a, b) : undefined; }
  const pan = (x, z) => { const cy = ctx.cam ? ctx.cam.yaw : 0, a = Math.atan2(x - P.x, z - P.z) - cy; return clamp(-Math.sin(a), -0.8, 0.8); };
  const floorAt = (x, z) => { const h = world.heightAt(x, z), w = world.waterAt(x, z) - 0.1; return h > w ? h : w; };
  const playerAir = () => P.y - floorAt(P.x, P.z);

  // ---------------------------------------------------------------- materials
  const uScar = { value: 0 }, uEye = { value: 0 }, uClean = { value: 1 };
  function scarFur(mat) {
    const base = mat.onBeforeCompile;
    mat.roughness = 0.82;
    mat.onBeforeCompile = (sh) => {
      base(sh);
      sh.uniforms.uScarK = uScar;
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vScP;\nvarying vec3 vScN;")
        .replace("#include <beginnormal_vertex>", "#include <beginnormal_vertex>\nvScN = objectNormal;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvScP = position;");
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vScP;\nvarying vec3 vScN;\nuniform float uScarK;")
        .replace("#include <color_fragment>", `#include <color_fragment>
{ vec3 sp = vScP;
  // the torn tail: a ragged notch out of the paddle's tip
  float tz = -0.425 - sp.z;
  if (uScarK > 0.5 && tz > 0.0 && abs(sp.x - 0.032 - 0.006 * sin(sp.z * 160.0)) < tz * 0.85) discard;
  // three claw scars across the back (pale, healed, raised; never red)
  float up = smoothstep(0.25, 0.75, normalize(vScN).y);
  float u = sp.z * 0.95 + sp.x * 1.25;
  float inZ = smoothstep(-0.27, -0.2, sp.z) * (1.0 - smoothstep(0.12, 0.2, sp.z));
  float sc = 0.0, edge = 0.0;
  for (int k = 0; k < 3; k++) {
    float c = -0.12 + float(k) * 0.065 + 0.004 * sin(sp.x * 90.0 + float(k) * 2.0);
    float d = abs(u - c);
    sc = max(sc, 1.0 - smoothstep(0.004, 0.009, d));
    edge = max(edge, (1.0 - smoothstep(0.009, 0.016, d)) * smoothstep(0.004, 0.009, d));
  }
  float m = up * inZ * uScarK;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.6, 0.47, 0.49), sc * m);
  diffuseColor.rgb *= 1.0 + 0.35 * edge * m;
  // matted: darker clumps
  diffuseColor.rgb *= 1.0 - 0.18 * uScarK * smoothstep(0.55, 0.8, fract(sin(dot(floor(sp * 140.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453));
}`)
        .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n{ float sR = 1.0 - saturate(dot(normalize(vViewPosition), normal)); totalEmissiveRadiance += vec3(0.42, 0.2, 0.85) * sR * sR * sR * 0.9 * uScarK; }");
    };
    mat.customProgramCacheKey = () => "l17-scar-fur-1";
  }
  function scarLeather(mat) {
    const base = mat.onBeforeCompile;
    mat.onBeforeCompile = (sh) => {
      base(sh);
      sh.uniforms.uScarK = uScar;
      sh.fragmentShader = sh.fragmentShader
        .replace("uniform float uFreckle;", "uniform float uFreckle;\nuniform float uScarK;")
        .replace("#include <color_fragment>", `#include <color_fragment>
{ // a notch bitten out of the bill's left edge, a darker healed crescent around it
  float nd = length(vPlatyPos.xz - vec2(0.064, 0.43));
  if (uScarK > 0.5 && vPlatyGlow.x > 0.01 && nd < 0.016) discard;
  diffuseColor.rgb *= 1.0 - 0.5 * uScarK * (1.0 - smoothstep(0.016, 0.03, nd)) * step(0.01, vPlatyGlow.x);
}`);
    };
    mat.customProgramCacheKey = () => "l17-scar-leather-1";
  }
  function cleanFur(mat) {
    const base = mat.onBeforeCompile;
    mat.onBeforeCompile = (sh) => {
      base(sh);
      sh.uniforms.uCleanK = uClean;
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform float uCleanK;")
        .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n{ float cR = 1.0 - saturate(dot(normalize(vViewPosition), normal)); totalEmissiveRadiance += vec3(1.0, 0.9, 0.72) * cR * cR * 0.55 * uCleanK; }");
    };
    mat.customProgramCacheKey = () => "l17-clean-fur-1";
  }
  function eyeMat(glowSide) {
    const m = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true });
    if (glowSide) {
      m.onBeforeCompile = (sh) => {
        sh.uniforms.uEyeK = uEye;
        sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying float vEyeX;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvEyeX = position.x;");
        sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vEyeX;\nuniform float uEyeK;")
          .replace("#include <dithering_fragment>", "#include <dithering_fragment>\nif (vEyeX > 0.0) gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.85, 0.55, 1.4) + gl_FragColor.rgb * 0.5, uEyeK);");
      };
      m.customProgramCacheKey = () => "l17-scar-eye-1";
    }
    return m;
  }

  // ---------------------------------------------------------------- a self: model + locomotion
  function mkSelf(kind) {
    const scar = kind === "scarred", ghost = kind === "ghost";
    const body = createPlatypus(THREE, scar ? { fur: 0x47301e } : undefined);
    const [fur, lea, eyes] = body.meshes;
    if (ghost) {
      const gm = new THREE.MeshBasicMaterial({ color: 0x9a6aff, transparent: true, opacity: 0.38, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
      fur.material = gm; lea.material = gm; eyes.visible = false;
      fur.castShadow = lea.castShadow = false;
      body.ghostMat = gm;
    } else {
      // neither self wears gear (nor do you, in this level): its scars show, and the new one is your exact look
      lea.castShadow = false; // (budget) the fur alone casts the shadow
      if (scar) { scarFur(fur.material); scarLeather(lea.material); eyes.material = eyeMat(true); }
      else cleanFur(fur.material);
    }
    const self = {
      kind, body, group: body.group, x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0, vy: 0, grounded: true, speed: 0, turn: 0, maxSpeed: 3, face: null,
      anim: { speed: 0, maxSpeed: 3, grounded: true, vy: 0, turn: 0, moving: false, time: 0 }, visible: true,
      place(x, z, yaw) { self.x = x; self.z = z; self.y = floorAt(x, z); self.yaw = yaw || 0; self.vx = self.vz = self.vy = 0; self.grounded = true; self.sync(); },
      jump() { if (self.grounded) { self.vy = JUMP; self.grounded = false; body.jump(); } },
      // steer toward (tx, tz) at up to `spd`, stop within `stop` m; face = a yaw to keep (or null: face the velocity)
      steer(dt, tx, tz, spd, stop) {
        const dx = tx - self.x, dz = tz - self.z, d = Math.hypot(dx, dz);
        let wx = 0, wz = 0;
        if (d > (stop || 0.1)) { const k = Math.min(1, (d - (stop || 0.1)) / 0.6); wx = (dx / d) * spd * k; wz = (dz / d) * spd * k; }
        const a = Math.min(1, dt * 9);
        self.vx += (wx - self.vx) * a; self.vz += (wz - self.vz) * a;
      },
      step(dt) {
        self.x += self.vx * dt; self.z += self.vz * dt;
        // never through the player
        const px = self.x - P.x, pz = self.z - P.z, pd = Math.hypot(px, pz);
        if (pd < 0.62 && pd > 1e-4) { self.x = P.x + (px / pd) * 0.62; self.z = P.z + (pz / pd) * 0.62; }
        world.confine(self, 0.3);
        for (const c of world.colliders) { const cx = self.x - c.x, cz = self.z - c.z, cd = Math.hypot(cx, cz); if (c.on && cd < c.r + 0.3 && cd > 1e-4) { self.x = c.x + (cx / cd) * (c.r + 0.3); self.z = c.z + (cz / cd) * (c.r + 0.3); } }
        const f = floorAt(self.x, self.z);
        if (!self.grounded) { self.vy -= GRAV * dt; self.y += self.vy * dt; if (self.y <= f) { self.y = f; self.vy = 0; self.grounded = true; body.land(0.5); } }
        else self.y += (f - self.y) * Math.min(1, dt * 18);
        self.speed = Math.hypot(self.vx, self.vz);
        const want = self.face !== null ? self.face : self.speed > 0.25 ? Math.atan2(self.vx, self.vz) : self.yaw;
        const dy = wrap(want - self.yaw), mx = 9 * dt;
        self.turn = clamp(dy, -mx, mx) / Math.max(dt, 1e-4);
        self.yaw = wrap(self.yaw + clamp(dy, -mx, mx));
        self.sync();
        const an = self.anim;
        an.speed = self.speed; an.maxSpeed = Math.max(3, self.maxSpeed); an.grounded = self.grounded; an.vy = self.vy; an.turn = self.turn; an.moving = self.speed > 0.1; an.time = now();
        body.update(dt, an);
      },
      sync() { body.group.position.set(self.x, self.y, self.z); body.group.rotation.y = self.yaw; },
      show(on) { self.visible = !!on; body.group.visible = !!on; },
    };
    group.add(body.group);
    return self;
  }

  // ---------------------------------------------------------------- props: the scar eye's glow, the clock ring, the clash ring
  const scarS = mkSelf("scarred"), cleanS = mkSelf("clean");
  const ghosts = [mkSelf("ghost"), mkSelf("ghost")];
  { // a soft violet glow over the scarred self's left eye (a child of its eye mesh)
    const eg = scarS.body.meshes[2].geometry, p = eg.attributes.position; let cx = 0, cy = 0, cz = 0, n = 0;
    for (let i = 0; i < p.count; i++) if (p.getX(i) > 0) { cx += p.getX(i); cy += p.getY(i); cz += p.getZ(i); n++; }
    const glow = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), new THREE.MeshBasicMaterial({ color: 0xb07aff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    glow.position.set(cx / Math.max(1, n), cy / Math.max(1, n), cz / Math.max(1, n) + 0.006); glow.name = "scarEyeGlow";
    scarS.body.meshes[2].add(glow);
    scarS.eyeGlow = glow;
  }
  const clockU = { uRot: { value: 0 }, uBlaze: { value: 0 }, uK: { value: 0 } };
  const clock = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.4).rotateX(-PI / 2), new THREE.ShaderMaterial({
    uniforms: clockU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `uniform float uRot, uBlaze, uK; varying vec2 vUv;
      void main(){ float r = length(vUv); float a = atan(vUv.y, vUv.x) + uRot;
        float ring = 1.0 - smoothstep(0.012, 0.03, abs(r - 0.78));
        float ring2 = (1.0 - smoothstep(0.006, 0.02, abs(r - 0.62))) * 0.5;
        float tk = step(0.5, fract(a * 12.0 / 6.2831853 + 0.5) * 0.0 + 1.0) * (1.0 - smoothstep(0.0, 0.07, abs(fract(a * 12.0 / 6.2831853) - 0.5) * 2.0 * 3.14 * 0.3)) * step(0.64, r) * step(r, 0.76);
        float hand = (1.0 - smoothstep(0.0, 0.02, abs(sin(a * 0.5 + uRot * 2.0) * r))) * step(r, 0.6) * step(0.0, cos(a * 0.5 + uRot * 2.0));
        float g = ring + ring2 + tk * 0.9 + hand * 0.5;
        vec3 c = mix(vec3(1.0, 0.86, 0.62), vec3(1.0, 1.0, 0.95), uBlaze) * g * (0.55 + 1.6 * uBlaze);
        c += vec3(1.0, 0.8, 0.5) * (1.0 - smoothstep(0.0, 1.0, r)) * 0.25 * uBlaze;
        gl_FragColor = vec4(c * uK, 1.0); }`,
  }));
  clock.name = "cleanClock"; clock.visible = false; clock.renderOrder = 2;
  group.add(clock);
  const clashU = { uK: { value: 0 }, uT: { value: 0 } };
  const clashRing = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.8), new THREE.ShaderMaterial({
    uniforms: clashU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `uniform float uK, uT; varying vec2 vUv;
      void main(){ float r = length(vUv); float w = 0.05 + 0.04 * sin(uT * 40.0);
        float ring = 1.0 - smoothstep(0.0, w, abs(r - 0.62 - 0.05 * sin(uT * 25.0 + atan(vUv.y, vUv.x) * 6.0)));
        float core = (1.0 - smoothstep(0.0, 0.62, r)) * 0.22;
        vec3 c = vec3(1.0, 0.95, 1.0) * ring * 1.6 + vec3(0.8, 0.7, 1.0) * core;
        gl_FragColor = vec4(c * uK, 1.0); }`,
  }));
  clashRing.name = "clashRing"; clashRing.visible = false; clashRing.frustumCulled = false;
  group.add(clashRing);

  // ---------------------------------------------------------------- a boss (shared logic; kind "scarred" | "clean")
  function mkBoss(kind) {
    const scarred = kind === "scarred";
    const me = scarred ? scarS : cleanS;
    const B = {
      kind, self: me, body: me.body, group: me.group,
      get x() { return me.x; }, get y() { return me.y; }, get z() { return me.z; }, get yaw() { return me.yaw; },
      phase: 0, hp: 1, active: false, defeated: false, mode: "off", t: 0, nextT: 1.2,
      stunT: 0, staggerT: 0, screamCd: 4, pulseCd: 4, strafe: 1, strafeT: 0, want: 2.6,
      atk: null, atkDir: 0, atkHit: false, atkT: 0, ringR: -1, zone: -1,
      echo: [], fightT: 0, rewinds: 0, lastT: 0, dodgeT: 0, dmgMul: scarred ? 0.75 : 1.125, takes: scarred ? SCAR_TAKES : 1,
      clash: { active: false, need: 6, got: 0, timeLeft: 0 },
      onAttack: null, onEvent: null,
      get stunned() { return B.stunT > 0 || B.mode === "stun"; },
      get total() { return scarred ? clamp((3 - B.phase - (1 - B.hp)) / 3, 0, 1) : clamp(B.hp, 0, 1); },
      get busy() { return B.mode !== "move"; },
      get dist() { return Math.hypot(P.x - me.x, P.z - me.z); },
      show(on) { me.show(on); if (!scarred) clock.visible = !!on; if (!on) for (const g of ghosts) g.show(false); },
      place(x, z, yaw) { me.place(x, z, yaw); },
      reset(phase) {
        B.stop();
        B.phase = phase || 0; B.hp = 1; B.defeated = false; B.rewinds = 0; B.fightT = 0; B.screamCd = 4; B.pulseCd = 5; B.echo.length = 0;
        me.body.reset(); if (me.body.revive) me.body.revive(); me.body.pose(null); me.body.group.scale.setScalar(1);
        B.cracked = B.dusted = false; B.toLast = false; B.walk = null; B.stunT = B.staggerT = 0; clockU.uBlaze.value = 0;
        me.maxSpeed = scarred ? (B.phase >= 2 ? 3.6 : 3.0) : 3.6;
        if (scarred) { uScar.value = 1; uEye.value = 1; me.eyeGlow.material.opacity = 0.9; }
        for (const g of ghosts) { g.show(false); g.st = "off"; }
      },
      // a scripted entrance (cutscenes): stands, faces you; walkTo(x, z, speed) walks there
      intro() { B.stop(); B.mode = "intro"; },
      walkTo(x, z, spd) { B.walk = { x, z, spd: spd || 1.4 }; },
      start(phase) {
        B.reset(phase);
        B.active = true; B.mode = "move"; B.nextT = 1.0; B.t = 0;
        if (scarred && B.phase === 2) ghostsOn(true);
      },
      stop() {
        B.active = false; B.mode = "off"; B.atk = null; B.stunT = B.staggerT = 0; me.face = null; me.vx = me.vz = 0;
        if (B.zone >= 0) FX("dangerCancel", B.zone); B.zone = -1;
        endClash(); if (me.body.screamCharge) me.body.screamCharge(0);
        if (world.zap) world.zap(0);
      },
      setSound(s) { snd = s; },
      // ---------------------------------------------------------- the player hits it
      hit(kind2, power) {
        if (!B.active || B.mode === "down" || B.mode === "phaseShift" || B.mode === "rewind" || B.mode === "lastParry" || B.mode === "lastScream" || B.mode === "intro") return "miss";
        const pw = power === undefined ? 1 : power;
        // the last stand of the clean self: it catches your sting in its bill
        if (B.mode === "lastStand") { lastParry(); return "parry"; }
        const front = inFront(140);
        // B8: MIRROR blocks a STING into its front; the new self steps out of your STINGS (a tail slap always lands)
        if (kind2 === "sting") {
          if (scarred && B.phase === 0 && B.mode === "move" && front && Math.random() < 0.5) { parry(); return "parry"; }
          if (!scarred && B.mode === "move" && Math.random() < dodgeChance()) { dodge(); return "miss"; }
        }
        let dmg = (DMG[kind2] || 0.06) * pw * B.takes;
        if (B.stunned || B.staggerT > 0 || B.mode === "recover") dmg *= 1.5;
        B.hp -= dmg;
        me.body.hurt();
        FX("hitBurst", v1.set(me.x, me.y + 0.25, me.z), scarred ? 0xd6a8ff : 0xfff0d0);
        A("stingHit");
        let res = "hit";
        if (kind2 === "slap") { B.staggerT = 0.8; cancelAttack(); B.mode = "stagger"; B.t = 0.8; res = "stagger"; me.vx += Math.sin(P.yaw) * 2.5; me.vz += Math.cos(P.yaw) * 2.5; }
        if (kind2 === "scream") { B.stunT = 1.2; cancelAttack(); B.mode = "stun"; B.t = 1.2; res = "stagger"; }
        if (kind2 === "pulse") { B.stunT = Math.max(B.stunT, 0.8); cancelAttack(); B.mode = "stun"; B.t = 0.8; res = "stagger"; }
        if (scarred) {
          if (B.hp <= 0) { B.hp = 0; if (B.phase < 2) { phaseShift(); return "phase"; } down(); return "down"; }
        } else if (B.hp <= 0.4) {
          if (B.rewinds < 2) { rewind(); return "hit"; }
          lastStand(); return "hit";
        }
        return res;
      },
      // the nearest of the boss and its afterimages within reach of (x, z)
      strike(kind2, x, z, reach) {
        const r = reach || REACH[kind2] || 1.4;
        let best = -1, bd = Math.hypot(me.x - x, me.z - z) <= r ? Math.hypot(me.x - x, me.z - z) : Infinity;
        for (let i = 0; i < 2; i++) { const g = ghosts[i]; if (g.st !== "on") continue; const d = Math.hypot(g.x - x, g.z - z); if (d <= r && d < bd) { bd = d; best = i; } }
        if (best >= 0) { shatter(best); return "shatter"; }
        if (bd === Infinity) return "miss";
        return B.hit(kind2);
      },
      // the nearest target point (for auto-facing): returns a self or null
      nearest(x, z, r) {
        let b = null, bd = r || 3.4;
        if (B.active && me.visible) { const d = Math.hypot(me.x - x, me.z - z); if (d < bd) { bd = d; b = me; } }
        for (const g of ghosts) if (g.st === "on") { const d = Math.hypot(g.x - x, g.z - z); if (d < bd) { bd = d; b = g; } }
        return b;
      },
      // the player screamed at (x, z)
      scream(x, z) {
        if (!B.active) return "miss";
        if (B.clash.active) { B.clashTap(); return "clash"; }
        for (let i = 0; i < 2; i++) if (ghosts[i].st === "on" && Math.hypot(ghosts[i].x - x, ghosts[i].z - z) < 7) shatter(i);
        const d = Math.hypot(me.x - x, me.z - z);
        if (d < 6 && !B.stunned && (B.mode === "move" || B.mode === "tell" || B.mode === "recover")) { startClash(); return "clash"; }
        if (d < 9) return B.hit("scream");
        return "miss";
      },
      clashTap() {
        const c = B.clash; if (!c.active) return;
        c.got++;
        S("clashTone", c.got / c.need);
        ev("clashTap", c.got);
        if (c.got >= c.need) {
          endClash();
          S("clashWin"); FX("screamWave", me.x, me.y + 0.3, me.z, 0.5);
          B.hp -= DMG.scream * 1.5 * B.takes; me.body.collapse(); B.mode = "stun"; B.t = 2.5; B.stunT = 2.5;
          me.vx = (me.x - P.x) * 2; me.vz = (me.z - P.z) * 2;
          ev("clashWin");
          if (scarred) { if (B.hp <= 0) B.hp = 0.001; } // a phase always ends on a sting or a slap
          else if (B.hp <= 0.4) {
            // the new self obeys its rules here too: at 0.40 it rewinds (twice), then its last stand
            if (me.body.collapsed && me.body.revive) me.body.revive();
            B.stunT = 0;
            if (B.rewinds < 2) rewind(); else lastStand();
          }
        }
      },
      noteAction(k) {
        if (!scarred || B.phase !== 1 || !B.active) return;
        if (B.echo.length >= 3) B.echo.shift();
        B.echo.push({ kind: k, t: 1.0, shown: false });
      },
      update(dt) { if (B.mode !== "off" || me.visible) tick(dt); },
      ghosts,
    };
    function ev(type, data) { if (B.onEvent) B.onEvent(type, data); }
    function tell(name, t) { if (B.onAttack) B.onAttack(name, me.x, me.z, t); }
    function inFront(deg) { const a = Math.atan2(P.x - me.x, P.z - me.z); return Math.abs(wrap(a - me.yaw)) < (deg * PI) / 360; }
    function dodgeChance() { return 0.3 + 0.3 * clamp(B.fightT / 110, 0, 1); }
    function faceP() { me.face = Math.atan2(P.x - me.x, P.z - me.z); }
    function cancelAttack() { B.atk = null; if (B.zone >= 0) FX("dangerCancel", B.zone); B.zone = -1; if (me.body.screamCharge) me.body.screamCharge(0); if (world.zap) world.zap(0); }
    function hurtPlayer(dmg, x, z, knock, kind2) {
      const amt = dmg * B.dmgMul;
      const ok = ctx.health.damage(amt, { x, z, kind: kind2 || "melee", knock: knock === undefined ? 3 : knock });
      if (ok) ev("hitPlayer", amt);
      return ok;
    }
    function parry() {
      S("parry", pan(me.x, me.z));
      FX("crashSparks", v1.set(me.x + Math.sin(me.yaw) * 0.45, me.y + 0.15, me.z + Math.cos(me.yaw) * 0.45), 14);
      faceP(); me.vx = me.vz = 0;
      B.mode = "parryCounter"; B.t = 0.3;
      ev("parry");
    }
    function dodge() {
      // it steps out of the sting: sideways, quick
      const a = Math.atan2(P.x - me.x, P.z - me.z) + (Math.random() < 0.5 ? 1 : -1) * PI / 2;
      me.vx = Math.sin(a) * 6; me.vz = Math.cos(a) * 6;
      B.dodgeT = 0.25;
      FX("footDust", me.x, me.y + 0.03, me.z, 0.5, 0xffe8d0);
      ev("dodge");
    }
    function phaseShift() {
      cancelAttack(); endClash();
      B.mode = "phaseShift"; B.t = 2.2; me.vx = me.vz = 0;
      me.body.scream(1); S("selfScream", 1, pan(me.x, me.z));
      FX("screamWave", me.x, me.y + 0.3, me.z, 0.35);
      ev("phase", B.phase + 1);
    }
    function down() {
      cancelAttack(); endClash();
      B.defeated = true; B.mode = "down"; B.t = 0; me.vx = me.vz = 0; me.face = null;
      ghostsOn(false);
      me.body.pose("kneel");
      ev("down");
    }
    // ---- the clean self's rules: REWIND twice, then the last stand
    function rewind() {
      cancelAttack(); endClash();
      B.rewinds++;
      B.mode = "rewind"; B.t = 1.5; B.rwFrom = clamp(B.hp, 0, 1); me.vx = me.vz = 0; faceP();
      S("rewind"); world.shimmer && world.shimmer();
      ev("rewind", B.rewinds);
    }
    function lastStand() {
      cancelAttack(); endClash();
      B.hp = 0.4; B.mode = "lastStand"; B.t = 6; me.vx = me.vz = 0; faceP();
      ev("lastStand");
    }
    function lastParry() {
      B.mode = "lastParry"; B.t = 0.9; me.vx = me.vz = 0; faceP();
      S("parry", 0); FX("crashSparks", v1.set(me.x + Math.sin(me.yaw) * 0.45, me.y + 0.18, me.z + Math.cos(me.yaw) * 0.45), 24);
      ev("lastParry");
    }
    function goLastScream() {
      B.mode = "lastScream"; B.t = 1.2; faceP();
      me.body.screamCharge(1); S("bristle", 1.0, 0);
      ev("lastScreamTell");
    }
    // ---- the scream clash
    function startClash() {
      cancelAttack();
      const c = B.clash; c.active = true; c.got = 0; c.need = 6; c.timeLeft = 2.0;
      B.mode = "clash"; me.vx = me.vz = 0; faceP();
      me.body.scream(1); S("selfScream", 1, pan(me.x, me.z));
      clashRing.visible = true; clashU.uK.value = 0.5;
      ev("clash");
    }
    function endClash() { const c = B.clash; if (!c.active) return; c.active = false; clashRing.visible = false; clashU.uK.value = 0; }
    // ---- the afterimages (ECHO previews, SCARS fighters)
    function ghostsOn(on) {
      ghosts.forEach((g, i) => {
        if (!on) { g.show(false); g.st = "off"; return; }
        const a = Math.atan2(me.x - P.x, me.z - P.z) + (i ? 2.1 : -2.1);
        g.place(P.x + Math.sin(a) * 4, P.z + Math.cos(a) * 4, a + PI);
        g.st = "on"; g.show(true); g.t = 0; g.next = 2 + i * 1.5; g.ang = i ? 2.1 : -2.1; g.atk = null; g.body.ghostMat.opacity = 0.34;
      });
    }
    function shatter(i) {
      const g = ghosts[i];
      if (g.st !== "on") return;
      if (g.atk && g.atk.zone >= 0) FX("dangerCancel", g.atk.zone);
      g.st = "gone"; g.t = 4; g.show(false); g.atk = null;
      FX("glassShards", g.x, g.y + 0.2, g.z, Math.sin(P.yaw), Math.cos(P.yaw), 40);
      S("glassCrack", pan(g.x, g.z));
      ev("shatter", i);
    }
    // ---- attacks (me or a ghost). a = { name, t, dir, hit, ... }
    function beginAttack(s, name, ghost) {
      const dx = P.x - s.x, dz = P.z - s.z, d = Math.hypot(dx, dz) || 1;
      const a = { name, t: 0, tell: 0, dir: Math.atan2(dx, dz), hit: false, ghost: !!ghost, act: false, dash: 0, r: -1 };
      s.vx = s.vz = 0; s.face = a.dir;
      const p = pan(s.x, s.z);
      if (name === "sting") {
        a.tell = 0.45;
        a.zone = FX("dangerZone", { shape: "line", x: s.x, z: s.z, yaw: a.dir, len: 3.4, width: 0.95, seconds: a.tell, colorHex: ghost ? 0xb080ff : 0xff3a50 });
        S("tellSting", p);
        FX("sparkle", v2.set(s.x - Math.sin(s.yaw) * 0.15, s.y + 0.08, s.z - Math.cos(s.yaw) * 0.15), 0xd0ff90, 6);
      } else if (name === "spin") {
        a.tell = 0.6;
        a.zone = FX("dangerZone", { shape: "circle", x: s.x, z: s.z, r: 1.6, seconds: a.tell, colorHex: ghost ? 0xb080ff : 0xff3a50 });
        S("tellSpin", p);
      } else if (name === "scream") {
        a.tell = 1.0;
        a.zone = FX("dangerZone", { shape: "ring", x: s.x, z: s.z, r: 2.2, width: 0.5, seconds: a.tell, colorHex: 0xd0b0ff });
        S("bristle", 1.0, p);
      } else if (name === "pulse") {
        a.tell = 0.8;
        a.zone = FX("dangerZone", { shape: "ring", x: 0, z: 0, r: (world.RING0 + world.RING1) / 2, width: world.RING1 - world.RING0 + 0.6, seconds: a.tell, colorHex: 0x60b0ff });
        S("waterCrackle", a.tell); world.zap(1);
      } else if (name === "counter") {
        a.tell = 0.3; a.name = "spin";
        a.zone = FX("dangerZone", { shape: "circle", x: s.x, z: s.z, r: 1.6, seconds: a.tell, colorHex: 0xff3a50 });
        S("tellSpin", p);
      }
      if (!ghost) tell(a.name, a.tell);
      s.atk = a;
      if (!ghost) { B.atk = a; B.zone = a.zone === undefined ? -1 : a.zone; }
      return a;
    }
    // per frame: returns true when the attack is over
    function runAttack(s, a, dt) {
      a.t += dt;
      const mul = a.ghost ? 0.5 : 1;
      if (a.name === "scream" && !a.act) s.body.screamCharge(clamp(a.t / a.tell, 0, 1));
      if (!a.act) {
        if (a.t < a.tell) { s.face = a.name === "sting" ? a.dir : Math.atan2(P.x - s.x, P.z - s.z); return false; }
        a.act = true; a.t = 0;
        if (a.name === "sting") { s.body.sting(); A("sting"); a.dash = 0.24; }
        else if (a.name === "spin") { s.body.tailSlap(); A("tailSlap"); }
        else if (a.name === "scream") { s.body.screamCharge(0); s.body.scream(1); S("selfScream", 0.9, pan(s.x, s.z)); FX("shockRing", s.x, s.z, 12, 9, 0xc8a0ff); FX("hitBurst", v1.set(s.x, s.y + 0.3, s.z), 0xe0c8ff); ctx.cinema.shake(0.02, 0.35); a.r = 0; }
        else if (a.name === "pulse") { s.body.zap(); world.zapFlash(); A("zapFire"); }
      }
      // acting
      if (a.name === "sting") {
        if (a.dash > 0) {
          const k = Math.min(dt, a.dash); a.dash -= k;
          s.vx = Math.sin(a.dir) * 12.5; s.vz = Math.cos(a.dir) * 12.5;
          if (!a.hit && Math.hypot(P.x - s.x, P.z - s.z) < 0.85 && playerAir() < 0.5) { a.hit = true; hurtPlayer(1 * mul, s.x, s.z, 3.5); }
          if (a.dash <= 0) { s.vx *= 0.2; s.vz *= 0.2; }
        }
        return a.t >= 0.6;
      }
      if (a.name === "spin") {
        if (!a.hit && a.t >= (s.body.slapHitTime || 0.28)) {
          a.hit = true;
          FX("slapRing", s.x, s.y + 0.05, s.z, s.yaw);
          if (Math.hypot(P.x - s.x, P.z - s.z) < 1.9 && playerAir() < 0.3) hurtPlayer(1 * mul, s.x, s.z, 4.5);
        }
        return a.t >= 0.7;
      }
      if (a.name === "scream") {
        a.r = 12 * a.t;
        if (!a.hit && a.r <= 9.2) { const d = Math.hypot(P.x - s.x, P.z - s.z); if (Math.abs(d - a.r) < 0.55 && playerAir() < 0.35) { a.hit = true; hurtPlayer(1 * mul, s.x, s.z, 3); } }
        return a.t >= 0.9;
      }
      if (a.name === "pulse") {
        if (!a.hit) { a.hit = true; if (P.inWater && playerAir() < 0.3) hurtPlayer(2, s.x, s.z, 2, "blast"); }
        if (a.t > 0.3) world.zap(0);
        return a.t >= 0.6;
      }
      return true;
    }
    function chooseAttack(d) {
      const r = Math.random();
      if (B.screamCd <= 0 && d < 8.5) { B.screamCd = scarred && B.phase >= 2 ? 5 : 8; return "scream"; }
      if (scarred && B.phase >= 1 && P.inWater && B.pulseCd <= 0) { B.pulseCd = 6.5; return "pulse"; }
      if (d < 2.3) return r < 0.55 ? "spin" : "sting";
      if (d < 4.6) return "sting";
      return null;
    }
    // ---- the frame
    function tick(dt) {
      B.t -= dt;
      if (B.active) B.fightT += dt;
      if (B.screamCd > 0) B.screamCd -= dt;
      if (B.pulseCd > 0) B.pulseCd -= dt;
      if (B.stunT > 0) B.stunT -= dt;
      if (B.staggerT > 0) B.staggerT -= dt;
      if (B.dodgeT > 0) { B.dodgeT -= dt; if (B.dodgeT <= 0) { me.vx *= 0.2; me.vz *= 0.2; } }
      const d = Math.hypot(P.x - me.x, P.z - me.z);
      me.face = null;
      switch (B.mode) {
        case "off": case "intro":
          if (B.walk) { me.steer(dt, B.walk.x, B.walk.z, B.walk.spd, 0.08); if (Math.hypot(B.walk.x - me.x, B.walk.z - me.z) < 0.12) B.walk = null; }
          else { me.vx *= 0.8; me.vz *= 0.8; if (B.mode === "intro") faceP(); }
          break;
        case "move": {
          // keep 1.5 - 5 m from you, circling; then an attack
          B.strafeT -= dt; if (B.strafeT <= 0) { B.strafeT = 1.6 + Math.random() * 1.6; B.strafe = Math.random() < 0.5 ? -1 : 1; B.want = 1.8 + Math.random() * 2.4; }
          const a = Math.atan2(me.x - P.x, me.z - P.z) + B.strafe * 0.45;
          const tx = P.x + Math.sin(a) * B.want, tz = P.z + Math.cos(a) * B.want;
          if (B.dodgeT <= 0) me.steer(dt, tx, tz, me.maxSpeed, 0.2);
          if (d < 7) faceP();
          // ECHO: your last actions, 1 s later (the afterimage shows each one first)
          if (scarred && B.phase === 1) echoTick(dt);
          if (B.nextT > 0) B.nextT -= dt;
          else if (B.dodgeT <= 0) {
            const k = chooseAttack(d);
            if (k) { beginAttack(me, k, false); B.mode = "tell"; }
            else B.nextT = 0.3;
          }
          // the clean self's fail-safe: 150 s in, it ends it
          if (!scarred && B.fightT >= 150) { if (B.rewinds < 3) { B.rewinds = 3; rewind(); B.toLast = true; } }
          break;
        }
        case "tell": case "act":
          if (!B.atk) { B.mode = "move"; break; }
          me.vx *= 0.85; me.vz *= 0.85;
          if (runAttack(me, B.atk, dt)) { B.atk = null; B.zone = -1; B.mode = "recover"; B.t = 0.7; }
          break;
        case "recover": me.vx *= 0.9; me.vz *= 0.9; if (d < 7) faceP(); if (B.t <= 0) { B.mode = "move"; B.nextT = (scarred ? 0.6 + Math.random() * 0.8 : 0.4 + Math.random() * 0.6) * (scarred && B.phase === 2 ? 0.8 : 1); } break;
        case "stagger": me.vx *= 0.9; me.vz *= 0.9; if (B.t <= 0) { B.mode = "move"; B.nextT = 0.5; } break;
        case "stun": me.vx *= 0.85; me.vz *= 0.85; if (B.t <= 0) { B.mode = "move"; B.nextT = 0.6; if (me.body.collapsed && me.body.revive) { me.body.revive(); } } break;
        case "parryCounter": faceP(); if (B.t <= 0) { beginAttack(me, "counter", false); B.mode = "tell"; } break;
        case "clash": {
          faceP(); me.vx = me.vz = 0;
          const c = B.clash; c.timeLeft -= dt;
          clashU.uT.value += dt; clashU.uK.value = 0.45 + 0.4 * (c.got / c.need);
          const k = 0.35 + 0.3 * (c.got / c.need);
          clashRing.position.set(me.x + (P.x - me.x) * k, Math.max(me.y, P.y) + 0.3, me.z + (P.z - me.z) * k);
          clashRing.lookAt(P.x, clashRing.position.y, P.z);
          if (c.timeLeft <= 0 && c.active) {
            endClash();
            hurtPlayer(1, me.x, me.z, 6.5);
            B.mode = "recover"; B.t = 0.8;
            ev("clashLose");
          }
          break;
        }
        case "phaseShift":
          me.vx = me.vz = 0; faceP();
          if (B.t <= 0) {
            B.phase++; B.hp = 1; B.mode = "move"; B.nextT = 1.2; B.screamCd = 3; B.echo.length = 0;
            me.maxSpeed = B.phase >= 2 ? 3.6 : 3.0;
            if (B.phase === 2) ghostsOn(true);
          }
          break;
        case "down": {
          // it kneels, cracks like glass along its scars, and blows away as violet dust
          me.vx = me.vz = 0;
          const T = -B.t;
          if (T > 0.8 && !B.cracked) { B.cracked = true; S("glassCrack", 0); FX("sparkle", v1.set(me.x, me.y + 0.25, me.z), 0xd6b0ff, 16); }
          if (T > 2.2 && !B.dusted) { B.dusted = true; S("dustAway"); FX("dissolve", me.x, me.y, me.z, 0.5, 0xb58aff, 60); FX("glassShards", me.x, me.y + 0.2, me.z, 0, 1, 30); }
          if (T > 2.2) { const k = clamp((T - 2.2) / 1.2, 0, 1); me.body.group.scale.setScalar(1 - 0.9 * smooth(k)); me.eyeGlow && (me.eyeGlow.material.opacity = 0.9 * (1 - k)); if (k >= 1 && me.visible) { me.show(false); me.body.group.scale.setScalar(1); ev("gone"); B.active = false; B.mode = "off"; } }
          break;
        }
        case "rewind": {
          me.vx = me.vz = 0; faceP();
          const k = clamp(1 - B.t / 1.5, 0, 1);
          B.hp = B.rwFrom + (1 - B.rwFrom) * smooth(k);
          clockU.uBlaze.value = Math.max(clockU.uBlaze.value, 1 - k * 0.5);
          if (B.t <= 0) {
            B.hp = 1;
            if (B.toLast) { B.toLast = false; goLastScream(); }
            else { B.mode = "move"; B.nextT = 0.8; }
          }
          break;
        }
        case "lastStand": me.vx = me.vz = 0; faceP(); if (B.t <= 0) goLastScream(); break;
        case "lastParry": me.vx = me.vz = 0; faceP(); if (B.t <= 0) goLastScream(); break;
        case "lastScream":
          me.vx = me.vz = 0; faceP();
          if (B.t <= 0) { me.body.screamCharge(0); me.body.scream(1); B.mode = "after"; B.t = 2; S("lastScream"); ev("lastScream"); }
          break;
        case "after": me.vx = me.vz = 0; break;
      }
      me.step(dt);
      // ghosts
      if (scarred) ghostTick(dt);
      // the clean self's clock ring
      if (!scarred) {
        clock.position.set(me.x, me.y + 0.03, me.z);
        clockU.uRot.value += dt * (0.4 + 2.5 * clockU.uBlaze.value);
        clockU.uBlaze.value = Math.max(0, clockU.uBlaze.value - dt * 0.6);
        clockU.uK.value += ((me.visible ? 1 : 0) - clockU.uK.value) * Math.min(1, dt * 2);
      }
      if (scarred && me.eyeGlow && B.mode !== "down") me.eyeGlow.material.opacity = 0.75 * uEye.value + 0.15 * Math.sin(now() * 6);
    }
    function echoTick(dt) {
      for (let i = 0; i < B.echo.length; i++) {
        const e = B.echo[i];
        e.t -= dt;
        const g = ghosts[0];
        if (!e.shown && e.t <= 0.85) {
          // the preview: a faint afterimage does it first, where the boss stands
          e.shown = true;
          g.place(me.x, me.z, Math.atan2(P.x - me.x, P.z - me.z)); g.show(true); g.st = "echo"; g.t = 0.9; g.body.ghostMat.opacity = 0.3;
          if (e.kind === "sting") g.body.sting(); else if (e.kind === "slap") g.body.tailSlap(); else if (e.kind === "scream") g.body.scream(1); else if (e.kind === "jump") g.jump();
          if (e.kind === "sting") FX("dangerZone", { shape: "line", x: me.x, z: me.z, yaw: Math.atan2(P.x - me.x, P.z - me.z), len: 3.4, width: 0.95, seconds: 0.85, colorHex: 0xb080ff });
          if (e.kind === "slap") FX("dangerZone", { shape: "circle", x: me.x, z: me.z, r: 1.6, seconds: 0.85, colorHex: 0xb080ff });
          if (B.onAttack) B.onAttack("echo-" + e.kind, me.x, me.z, 0.85);
        }
        if (e.t <= 0) {
          B.echo.splice(i, 1); i--;
          if (B.mode !== "move") continue;
          if (e.kind === "jump") { me.jump(); continue; }
          const k = e.kind === "sting" ? "sting" : e.kind === "slap" ? "spin" : "scream";
          const a = beginAttack(me, k, false);
          a.tell = 0.001; if (a.zone >= 0) FX("dangerCancel", a.zone); a.zone = -1; B.zone = -1; // the afterimage was the tell
          B.mode = "tell";
        }
      }
    }
    function ghostTick(dt) {
      for (let i = 0; i < 2; i++) {
        const g = ghosts[i];
        if (g.st === "off") continue;
        if (g.st === "echo") { g.t -= dt; g.vx = g.vz = 0; g.face = Math.atan2(P.x - g.x, P.z - g.z); g.step(dt); g.body.ghostMat.opacity = 0.3 * clamp(g.t / 0.3, 0, 1); if (g.t <= 0) { g.show(false); g.st = "off"; } continue; }
        if (g.st === "gone") { g.t -= dt; if (g.t <= 0 && B.phase === 2 && B.active && !B.defeated) { const a = Math.random() * TAU; g.place(P.x + Math.sin(a) * 5, P.z + Math.cos(a) * 5, a + PI); world.confine(g, 0.4); g.st = "on"; g.show(true); g.body.ghostMat.opacity = 0; g.atk = null; g.next = 2; } continue; }
        // "on": circle the player and strike now and then (50 % damage)
        g.body.ghostMat.opacity = Math.min(0.34, g.body.ghostMat.opacity + dt * 0.5);
        g.face = null;
        if (g.atk) { g.vx *= 0.85; g.vz *= 0.85; if (runAttack(g, g.atk, dt)) { g.atk = null; g.next = 2.4 + Math.random() * 2.2; } }
        else {
          g.ang += dt * 0.35 * (i ? 1 : -1);
          const a = Math.atan2(g.x - P.x, g.z - P.z) * 0.9 + g.ang * 0.1;
          g.steer(dt, P.x + Math.sin(a) * 3, P.z + Math.cos(a) * 3, 2.8, 0.3);
          g.face = Math.atan2(P.x - g.x, P.z - g.z);
          g.next -= dt;
          const d = Math.hypot(P.x - g.x, P.z - g.z);
          if (g.next <= 0 && d < 4.2 && B.mode !== "phaseShift") beginAttack(g, d < 2 ? "spin" : "sting", true);
        }
        g.step(dt);
      }
    }
    return B;
  }

  const scarred = mkBoss("scarred"), clean = mkBoss("clean");
  scarS.show(false); cleanS.show(false); ghosts.forEach((g) => { g.show(false); g.st = "off"; });
  return {
    group, scarred, clean, ghosts, uScar, uEye,
    setSound(s) { snd = s; },
    // the scars as the moon comes out (0 = it looks just like you)
    setScars(k) { uScar.value = k; uEye.value = k; if (scarS.eyeGlow) scarS.eyeGlow.material.opacity = 0.9 * k; },
    reset() { scarred.reset(0); clean.reset(0); scarred.show(false); clean.show(false); clashRing.visible = false; clock.visible = false; },
    dispose() { for (const s of [scarS, cleanS, ...ghosts]) if (s.body.dispose) s.body.dispose(); },
  };
}
