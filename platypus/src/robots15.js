// robots15.js - LEVEL 15: the robot babies as a boss fight (LEVELS4.md B2). createRobots15(ctx, babies, grove, s15).
// The three babies of level 13 (Pebble, Fern, Dot) in their robot form, scaled up, on the grove's stone court.
// Every robot has three glowing cores on its back (one instanced mesh, 9 instances). The front is armour: a hit in the
// front 140 degrees CLANKS (sparks, a push). A hit on the back while it OVERHEATS (2.5 s after every power: steam,
// orange cores) switches one core off. Three cores off = it powers down (sits, curls, dissolves into violet mist that
// drifts into the portal). The scream glitches every robot within 7 m for 2 s and turns its back (phases 0-1: a free
// 1.2 s back exposure). One power telegraphs at a time (a token), 1.5-2.5 s between powers.
//   phase 0  PEBBLE alone: a laser - 0.9 s charge + aim line, then a 70 degree sweep in 1.2 s at 0.35 m (jump it or
//            hide behind a stone). 1 heart.
//   phase 1  FERN + DOT. Fern: rocket hop (0.8 s crouch, a red circle r 2.2 tracks you until 0.3 s before launch;
//            the landing is a shock ring: 1 heart + knock 4; then stuck 2.5 s). Dot: a violet sparkle 0.6 s before it
//            blinks behind / beside you, then a 1.5 s MAGNET pulls you at 2.2 m/s (walking away holds ground;
//            touching it zaps 1 heart), then it overheats.
//   phase 2  THE TOWER: Dot on Fern on Pebble (1.4 m), walks at 1.8 m/s; rocket-hops (ground ring on landing: JUMP
//            it), then a HIGH sweep from the top (stay DOWN), then all overheat together for 3 s. Each window = one
//            core of the bottom robot. When the bottom one is out of cores it drops out and the tower is 15 % faster.
// API: start(phase, onPhaseDone), stop(), reset(phase), hitPlayerStrike(kind) -> "miss" | "clank" | "core" | "down",
//      scream(x, z, power), alive, cores (off in this phase), need (cores in this phase), onEvent(type, i), update(dt),
//      teleK (assist: telegraph length multiplier).
const PI = Math.PI, TAU = PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrapA = (a) => { while (a > PI) a -= TAU; while (a < -PI) a += TAU; return a; };
const SCALE = 2.3;          // the babies are 0.25 m tall; the robots are a little over half a metre
const H = 0.21 * SCALE;     // one robot's stacking height in the tower
const EYE = 0.155 * SCALE;  // the visor
const C = { x: 0, z: 60 }, COURT_R = 7.6;
const STONES = [{ x: -6, z: 60 }, { x: 0, z: 66 }, { x: 6, z: 60 }, { x: 0, z: 54 }];
const BEAM_LEN = 13;

export function createRobots15(ctx, babies, grove, s15) {
  const THREE = ctx.THREE, fx = ctx.fx, player = ctx.player;
  // fixed-arity wrappers (no rest-args array per call: some run every frame)
  const A = (n, a, b, c) => { const au = ctx.audio; if (au && typeof au[n] === "function") try { return au[n](a, b, c); } catch (e) { console.warn(e); } };
  const S = (n, a, b, c) => { if (s15 && typeof s15[n] === "function") try { return s15[n](a, b, c); } catch (e) { console.warn(e); } };
  const FX = (n, a, b, c, d, e2, f) => { if (fx && typeof fx[n] === "function") try { return fx[n](a, b, c, d, e2, f); } catch (e) { console.warn(e); } return -1; };
  const group = new THREE.Group(); group.name = "robots15";
  const list = babies.list;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), s3 = new THREE.Vector3(), e3 = new THREE.Euler();
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);

  // ---- beams (3, pooled): a thin red core + a soft glow (one mesh each, additive)
  const beamGeo = new THREE.CylinderGeometry(0.035, 0.035, 1, 6, 1, true).rotateX(PI / 2).translate(0, 0, 0.5);
  const beams = [];
  for (let i = 0; i < 3; i++) {
    const m = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: 0xff3020, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    m.name = "beam15_" + i; m.visible = false; m.frustumCulled = false; m.scale.set(2.2, 2.2, BEAM_LEN);
    beams.push(m); group.add(m);
  }
  // ---- cores: 9 small glowing domes on the backs
  const coreMat = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false });
  const cores = new THREE.InstancedMesh(new THREE.SphereGeometry(0.03 * SCALE, 10, 8), coreMat, 9);
  cores.name = "robotCores"; cores.frustumCulled = false;
  const tc = new THREE.Color();
  for (let i = 0; i < 9; i++) { cores.setMatrixAt(i, zero); cores.setColorAt(i, tc.set(0x40e8ff)); }
  group.add(cores);
  // ---- rocket flames (6: two per robot), instanced cones
  const flames = new THREE.InstancedMesh(new THREE.ConeGeometry(0.035 * SCALE, 0.16 * SCALE, 8).rotateX(PI).translate(0, -0.08 * SCALE, 0),
    new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), 6);
  flames.name = "robotFlames"; flames.frustumCulled = false;
  for (let i = 0; i < 6; i++) flames.setMatrixAt(i, zero);
  group.add(flames);
  // ---- magnet rings (3) shrinking into Dot
  const rings = new THREE.InstancedMesh(new THREE.TorusGeometry(1, 0.035, 6, 40).rotateX(PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xc070ff, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), 3);
  rings.name = "magnetRings"; rings.frustumCulled = false;
  for (let i = 0; i < 3; i++) rings.setMatrixAt(i, zero);
  group.add(rings);
  // ---- steam (points, 72) and the violet mist that drifts into the portal (shares the pool)
  const NP = 72;
  const pPos = new Float32Array(NP * 3), pVel = new Float32Array(NP * 3), pLife = new Float32Array(NP), pCol = new Float32Array(NP * 3);
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute("position", new THREE.BufferAttribute(pPos, 3).setUsage(THREE.DynamicDrawUsage));
  pGeo.setAttribute("color", new THREE.BufferAttribute(pCol, 3).setUsage(THREE.DynamicDrawUsage));
  const pTex = (() => { const cv = document.createElement("canvas"); cv.width = cv.height = 64; const g = cv.getContext("2d"); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(cv); return t; })();
  const puffs = new THREE.Points(pGeo, new THREE.PointsMaterial({ size: 0.55, map: pTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, sizeAttenuation: true }));
  puffs.name = "steam15"; puffs.frustumCulled = false;
  for (let i = 0; i < NP; i++) pPos[i * 3 + 1] = -999;
  group.add(puffs);
  let pCur = 0;
  function puff(x, y, z, vx, vy, vz, life, r, g, b) {
    const i = pCur; pCur = (pCur + 1) % NP;
    pPos[i * 3] = x; pPos[i * 3 + 1] = y; pPos[i * 3 + 2] = z; pVel[i * 3] = vx; pVel[i * 3 + 1] = vy; pVel[i * 3 + 2] = vz; pLife[i] = life;
    pCol[i * 3] = r; pCol[i * 3 + 1] = g; pCol[i * 3 + 2] = b;
  }

  // ---- robot state
  const R = list.map((b, i) => ({
    i, b, name: b.name, on: false, down: false, st: "idle", t: 0, dur: 0, yaw: 0, cores: 3, hotK: 0, glitch: 0, expose: 0, coreHit: false,
    tx: 0, tz: 0, sx: 0, sz: 0, lift: 0, flyT: 0, beam: -1, beamA0: 0, beamA1: 0, beamPrev: 0, tele: -1, dz: -1, dzT: 0, magnet: null, zapped: false,
    downT: 0, strafe: Math.random() < 0.5 ? 1 : -1, hit: false, hopH: 0,
  }));
  let phase = 0, active = false, onDone = null, token = -1, gap = 1.5, coresOff = 0, need = 3, flash = 0;
  // tower
  const T = { on: false, x: 0, z: 0, yaw: 0, st: "walk", t: 0, dur: 2, bottom: 0, speed: 1.8, ringR: -1, ringHit: false, lift: 0, sx: 0, sz: 0, tx: 0, tz: 0, dz: -1, beamA0: 0, beamA1: 0, beamPrev: 0, windowHit: false, coreIdx: 0, hopT: 0 };
  let mistT = 0, mistFrom = { x: 0, y: 0, z: 0 }, mistOn = false;
  const api = {
    group, beams, R, T,
    teleK: 1,
    onEvent: null,
    get phase() { return phase; },
    get active() { return active; },
    get cores() { return coresOff; },
    get need() { return need; },
    get alive() { let n = 0; for (const r of R) if (r.on && !r.down) n++; return n; },
    get busy() { return token >= 0; },
  };
  function ev(type, i) { if (api.onEvent) try { api.onEvent(type, i); } catch (e) { console.warn(e); } }
  const floorAt = (x, z) => ctx.floorAt(x, z);
  const pGround = () => player.y - Math.max(floorAt(player.x, player.z), -5);
  const bearing = (r, x, z) => Math.atan2(x - r.b.x, z - r.b.z);
  const dist = (r) => Math.hypot(player.x - r.b.x, player.z - r.b.z);
  function inCourt(r) {
    const dx = r.b.x - C.x, dz = r.b.z - C.z, d = Math.hypot(dx, dz);
    if (d > COURT_R) { r.b.x = C.x + dx / d * COURT_R; r.b.z = C.z + dz / d * COURT_R; }
  }
  function hurt(amount, x, z, kind, knock) {
    const h = ctx.health;
    if (!h || !h.on || h.dead) return;
    if (ctx.checkpoint && ctx.checkpoint.respawning) return;
    h.damage(amount, { x, z, kind: kind || "blast", knock: knock === undefined ? 3 : knock });
    ev("hurt", -1);
  }
  function stonesBlock(x0, z0, x1, z1) {
    const dx = x1 - x0, dz = z1 - z0, L2 = dx * dx + dz * dz;
    for (const s of STONES) {
      const t = ((s.x - x0) * dx + (s.z - z0) * dz) / (L2 || 1);
      if (t <= 0.02 || t >= 0.98) continue;
      const px = x0 + dx * t - s.x, pz = z0 + dz * t - s.z;
      if (px * px + pz * pz < 0.75 * 0.75) return true;
    }
    return false;
  }
  function setScale(r, k) { r.b.group.scale.set(SCALE, SCALE * k, SCALE); }

  // ---------------------------------------------------------------- phases
  function reset(ph) {
    phase = ph | 0; active = false; token = -1; gap = 1.8; coresOff = 0; flash = 0; mistOn = false;
    pendingDone = null; // a finished fight's callback never fires into a fresh one
    need = phase === 0 ? 3 : phase === 1 ? 6 : 9;
    T.on = false;
    babies.reset(); babies.show(true); babies.setRobot(1);
    // brushed steel, not a mirror (with no environment map a 0.65 metal reads as a black blob). The babies are
    // level 13's (shared): the original values are kept and put back by release() when level 15 exits.
    steelOn();
    for (const r of R) {
      r.on = phase === 0 ? r.i === 0 : phase === 1 ? r.i > 0 : true;
      r.down = false; r.st = "roam"; r.t = 0; r.cores = 3; r.hotK = 0; r.glitch = 0; r.expose = 0; r.coreHit = false; r.lift = 0; r.magnet = null; r.zapped = false;
      r.b.group.visible = r.on; r.b.fly = 0; setScale(r, 1); r.b.group.rotation.set(0, 0, 0);
      cancelTele(r);
    }
    for (const m of beams) m.visible = false;
    for (let i = 0; i < 6; i++) flames.setMatrixAt(i, zero); flames.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < 3; i++) rings.setMatrixAt(i, zero); rings.instanceMatrix.needsUpdate = true;
    // where they stand
    // (in front of the north rune stone, not against it: the robots must read clearly from where you start)
    if (phase === 0) { babies.place(list[0], 0, 62.4, PI); }
    else if (phase === 1) { babies.place(list[1], -2.4, 62.6, PI); babies.place(list[2], 2.4, 62.6, PI); list[0].group.visible = false; }
    else {
      T.on = true; T.x = 0; T.z = 62.6; T.yaw = PI; T.st = "walk"; T.t = 0; T.dur = 2.2; T.bottom = 0; T.speed = 1.8; T.ringR = -1; T.lift = 0; T.dz = -1; T.windowHit = false; T.hopT = 0;
      for (const r of R) { babies.place(r.b, T.x, T.z, PI); }
    }
    for (const r of R) { r.yaw = r.b.yaw; r.b.group.scale.set(SCALE, SCALE, SCALE); }
    writeCores();
  }
  let matSave = null;
  function steelOn() {
    if (!matSave) { matSave = []; for (const b of list) for (const o of b.mats) matSave.push(o.m, o.m.metalness, o.m.roughness); }
    for (const b of list) for (const o of b.mats) { o.m.metalness = 0.25; o.m.roughness = 0.45; }
  }
  // level 15 is leaving: the shared babies get their own materials back (level 13 must look exactly as before)
  function release() {
    stop();
    if (!matSave) return;
    for (let i = 0; i < matSave.length; i += 3) { matSave[i].metalness = matSave[i + 1]; matSave[i].roughness = matSave[i + 2]; }
    matSave = null;
  }
  function start(ph, cb) {
    reset(ph);
    onDone = cb || null;
    active = true;
  }
  function stop() {
    active = false;
    pendingDone = null;
    for (const r of R) { cancelTele(r); if (r.magnet) { r.magnet.stop(); r.magnet = null; } }
    for (const m of beams) m.visible = false;
    if (T.dz >= 0) { FX("dangerCancel", T.dz); T.dz = -1; }
    token = -1;
  }
  function cancelTele(r) {
    if (r.tele >= 0) { FX("telegraphCancel", r.tele); r.tele = -1; }
    if (r.dz >= 0) { FX("dangerCancel", r.dz); r.dz = -1; }
    if (r.beam >= 0) { beams[r.beam].visible = false; r.beam = -1; }
    if (r.magnet) { r.magnet.stop(); r.magnet = null; }
    if (token === r.i) token = -1;
  }

  // ---------------------------------------------------------------- powers (phases 0-1)
  function begin(r) {
    token = r.i;
    const k = api.teleK;
    if (r.i === 0) { // PEBBLE: the laser
      r.st = "charge"; r.t = 0; r.dur = 0.9 * k;
      const a = bearing(r, player.x, player.z);
      r.beamA0 = a; r.yaw = a;
      v1.set(r.b.x, r.b.y + EYE, r.b.z); v2.set(player.x, player.y + 0.35, player.z);
      r.tele = FX("telegraph", v1, v2, r.dur, 0xff3020);
      S("laserCharge"); A("robotBeep", 0);
    } else if (r.i === 1) { // FERN: the rocket hop
      r.st = "crouch"; r.t = 0; r.dur = 0.8 * k;
      r.tx = player.x; r.tz = player.z;
      r.dz = FX("dangerZone", { shape: "circle", x: r.tx, z: r.tz, r: 2.2, seconds: r.dur + 0.7, colorHex: 0xff4020 }); r.dzT = 0;
      A("robotServo"); A("robotBeep", 1);
    } else { // DOT: the blink
      r.st = "spark"; r.t = 0; r.dur = 0.6 * k;
      // behind or beside you, 1.8 m
      const side = Math.random() < 0.5 ? (Math.random() < 0.5 ? PI / 2 : -PI / 2) : PI;
      const a = player.yaw + side;
      r.tx = clamp(player.x + Math.sin(a) * 1.8, C.x - COURT_R, C.x + COURT_R); r.tz = clamp(player.z + Math.cos(a) * 1.8, C.z - COURT_R, C.z + COURT_R);
      FX("sparkle", v1.set(r.tx, floorAt(r.tx, r.tz) + 0.4, r.tz), 0xc070ff, 14);
      A("robotBeep", 2);
    }
    ev("telegraph", r.i);
  }
  function overheat(r, secs) {
    r.st = "hot"; r.t = 0; r.dur = secs || 2.5; r.coreHit = false;
    if (token === r.i) token = -1;
    gap = rnd(1.5, 2.5);
    S("steam", 0);
    ev("overheat", r.i);
  }
  function stepRobot(r, dt) {
    const b = r.b;
    r.t += dt;
    if (r.glitch > 0) {
      r.glitch -= dt; r.expose = Math.max(0, r.expose - dt);
      // turned away, twitching
      r.yaw = bearing(r, player.x, player.z) + PI + Math.sin(r.glitch * 40) * 0.12;
      b.tx = b.x; b.tz = b.z;
      if (Math.random() < dt * 8) FX("sparkle", v1.set(b.x, b.y + EYE, b.z), 0x80e0ff, 3);
      if (r.glitch <= 0) { r.st = "roam"; r.t = 0; r.expose = 0; }
      return;
    }
    const d = dist(r), toP = bearing(r, player.x, player.z);
    switch (r.st) {
      case "roam": {
        // keep 3-6 m away, circle round you
        let ax = 0, az = 0;
        const ux = (player.x - b.x) / (d || 1), uz = (player.z - b.z) / (d || 1);
        if (d < 3) { ax -= ux; az -= uz; } else if (d > 6) { ax += ux; az += uz; }
        ax += -uz * r.strafe * 0.6; az += ux * r.strafe * 0.6;
        if (Math.random() < dt * 0.3) r.strafe = -r.strafe;
        // (moved here, not by babies.goTo: the babies steer along their yaw, and the yaw here faces you)
        const al = Math.hypot(ax, az) || 1;
        b.x += ax / al * 1.4 * dt; b.z += az / al * 1.4 * dt; b.tx = b.x; b.tz = b.z;
        b.speed = 1.4;
        r.yaw += clamp(wrapA(toP - r.yaw), -4 * dt, 4 * dt);
        break;
      }
      case "charge": { // PEBBLE
        b.tx = b.x; b.tz = b.z;
        r.yaw = r.beamA0;
        if (r.tele >= 0) { v1.set(b.x, b.y + EYE, b.z); v2.set(b.x + Math.sin(r.beamA0) * 9, b.y + 0.35, b.z + Math.cos(r.beamA0) * 9); FX("telegraphMove", r.tele, v1, v2); }
        if (r.t >= r.dur) {
          r.st = "sweep"; r.t = 0; r.dur = 1.2;
          const dir = Math.random() < 0.5 ? 1 : -1;
          r.beamA1 = r.beamA0 + dir * 35 * PI / 180; r.beamA0 = r.beamA0 - dir * 35 * PI / 180; r.beamPrev = r.beamA0; r.hit = false;
          r.beam = 0; beams[0].visible = true;
          if (r.tele >= 0) { FX("telegraphCancel", r.tele); r.tele = -1; }
          S("laserBeam"); A("robotLaser");
          ev("fire", r.i);
        }
        break;
      }
      case "sweep": {
        b.tx = b.x; b.tz = b.z;
        const k = Math.min(1, r.t / r.dur), a = r.beamA0 + (r.beamA1 - r.beamA0) * k;
        r.yaw = a;
        const by = floorAt(b.x, b.z) + 0.35;
        beamAt(0, b.x, by, b.z, a, 0);
        if (!r.hit && d < BEAM_LEN) {
          // the beam crossed your bearing this frame?
          const pa = wrapA(toP - r.beamPrev), pb = wrapA(toP - a);
          if ((pa <= 0 && pb >= 0) || (pa >= 0 && pb <= 0) || Math.abs(pb) < 0.04) {
            if (pGround() < 0.3 && !stonesBlock(b.x, b.z, player.x, player.z)) { r.hit = true; hurt(1, b.x, b.z, "blast", 2); FX("hitBurst", v1.set(player.x, player.y + 0.3, player.z), 0xff4020); }
          }
        }
        r.beamPrev = a;
        if (r.t >= r.dur) { beams[0].visible = false; r.beam = -1; overheat(r); }
        break;
      }
      case "crouch": { // FERN
        b.tx = b.x; b.tz = b.z;
        r.yaw += clamp(wrapA(toP - r.yaw), -6 * dt, 6 * dt);
        setScale(r, 1 - 0.25 * Math.min(1, r.t / 0.3));
        // the circle tracks you until 0.3 s before launch
        if (r.t < r.dur - 0.3) {
          r.dzT += dt;
          if (r.dzT > 0.12) {
            r.dzT = 0; r.tx = player.x; r.tz = player.z;
            if (r.dz >= 0) FX("dangerCancel", r.dz);
            r.dz = FX("dangerZone", { shape: "circle", x: r.tx, z: r.tz, r: 2.2, seconds: Math.max(0.1, r.dur - r.t + 0.7), colorHex: 0xff4020 });
          }
        }
        if (r.t >= r.dur) {
          r.st = "hop"; r.t = 0; r.dur = 0.7; r.sx = b.x; r.sz = b.z; setScale(r, 1.1);
          const dd = Math.hypot(r.tx - C.x, r.tz - C.z); if (dd > COURT_R) { r.tx = C.x + (r.tx - C.x) / dd * COURT_R; r.tz = C.z + (r.tz - C.z) / dd * COURT_R; }
          A("rocketBurst"); ev("fire", r.i);
        }
        break;
      }
      case "hop": {
        const k = Math.min(1, r.t / r.dur);
        b.x = r.sx + (r.tx - r.sx) * k; b.z = r.sz + (r.tz - r.sz) * k; b.tx = b.x; b.tz = b.z;
        b.fly = Math.sin(k * PI) * 2.6;
        r.yaw = Math.atan2(r.tx - r.sx, r.tz - r.sz);
        if (Math.random() < dt * 30) puff(b.x, b.y + b.fly, b.z, rnd(-0.3, 0.3), -1.5, rnd(-0.3, 0.3), 0.5, 1, 0.6, 0.2);
        if (k >= 1) {
          b.fly = 0; setScale(r, 1);
          if (r.dz >= 0) { FX("dangerCancel", r.dz); r.dz = -1; }
          FX("shockRing", b.x, b.z, 8, 3.2, 0xffa060); FX("dust", v1.set(b.x, b.y, b.z), 1.2); S("slam");
          if (ctx.cinema && ctx.cinema.shake) ctx.cinema.shake(0.12, 0.3);
          if (Math.hypot(player.x - b.x, player.z - b.z) < 2.2 && pGround() < 0.6) hurt(1, b.x, b.z, "blast", 4);
          overheat(r);
        }
        break;
      }
      case "spark": { // DOT
        b.tx = b.x; b.tz = b.z;
        if (Math.random() < dt * 20) FX("sparkle", v1.set(r.tx, floorAt(r.tx, r.tz) + 0.4, r.tz), 0xc070ff, 2);
        if (r.t >= r.dur) {
          FX("sparkle", v1.set(b.x, b.y + 0.3, b.z), 0xc070ff, 10);
          babies.place(b, r.tx, r.tz, 0);
          r.yaw = bearing(r, player.x, player.z);
          S("blink"); A("robotServo");
          r.st = "magnet"; r.t = 0; r.dur = 1.5; r.zapped = false;
          r.magnet = S("magnet") || null;
          ev("fire", r.i);
        }
        break;
      }
      case "magnet": {
        b.tx = b.x; b.tz = b.z;
        r.yaw = toP;
        // pull at 2.2 m/s toward Dot (walking away at 3 m/s holds ground)
        if (d > 0.05 && !(ctx.checkpoint && ctx.checkpoint.respawning)) {
          const pull = 2.2 * dt;
          player.x -= (player.x - b.x) / d * pull; player.z -= (player.z - b.z) / d * pull;
        }
        if (!r.zapped && d < 0.85) { r.zapped = true; hurt(1, b.x, b.z, "blast", 3.5); FX("hitBurst", v1.set(player.x, player.y + 0.3, player.z), 0xc070ff); r.t = r.dur; }
        if (r.t >= r.dur) { if (r.magnet) { r.magnet.stop(); r.magnet = null; } overheat(r); }
        break;
      }
      case "hot": {
        b.tx = b.x; b.tz = b.z;
        if (r.t >= r.dur) { r.st = "roam"; r.t = 0; }
        break;
      }
      case "dying": {
        b.tx = b.x; b.tz = b.z;
        r.downT += dt;
        const k = Math.min(1, r.downT / 0.9);
        setScale(r, 1 - 0.45 * k);
        b.group.rotation.x = 0.4 * k;
        if (r.downT > 1.1 && !r.dis) {
          r.dis = true; FX("dissolve", b.x, b.y, b.z, 0.9, 0xb070ff, 28);
          mistOn = true; mistT = 0; mistFrom.x = b.x; mistFrom.y = b.y + 0.3; mistFrom.z = b.z;
        }
        if (r.downT > 1.5) { b.group.visible = false; r.st = "gone"; }
        break;
      }
      default: b.tx = b.x; b.tz = b.z;
    }
    inCourt(r);
  }
  function beamAt(i, x, y, z, a, pitch) {
    const m = beams[i];
    m.visible = true; m.position.set(x, y, z); m.rotation.set(pitch || 0, a, 0, "YXZ");
    m.material.opacity = 0.75 + 0.25 * Math.sin(performance.now() * 0.05);
  }
  function powerDown(r) {
    r.down = true; r.st = "dying"; r.downT = 0; r.dis = false;
    cancelTele(r);
    S("powerDown"); A("robotServo");
    ev("down", r.i);
  }

  // ---------------------------------------------------------------- the tower (phase 2)
  const TL = [];
  function towerList() { TL.length = 0; for (let k = T.bottom; k < 3; k++) if (!R[k].down) TL.push(R[k]); return TL; }
  const TOWER_TOP = 2 * H; // the high laser always fires from the height of a full tower (the ones left rocket up to it)
  function stepTower(dt) {
    T.t += dt;
    const tl = towerList();
    if (!tl.length) return;
    const bot = tl[0];
    const d = Math.hypot(player.x - T.x, player.z - T.z), toP = Math.atan2(player.x - T.x, player.z - T.z);
    let glitched = false;
    for (const r of tl) if (r.glitch > 0) { r.glitch -= dt; glitched = true; }
    switch (T.st) {
      case "walk": {
        if (glitched) { T.yaw = toP + PI; break; }
        T.yaw += clamp(wrapA(toP - T.yaw), -2.2 * dt, 2.2 * dt);
        if (d > 2.6) { T.x += Math.sin(T.yaw) * T.speed * dt; T.z += Math.cos(T.yaw) * T.speed * dt; }
        if (T.t >= T.dur) {
          T.st = "crouch"; T.t = 0; T.dur = 0.8 * api.teleK; T.tx = player.x; T.tz = player.z; T.dzT = 0;
          T.dz = FX("dangerZone", { shape: "circle", x: T.tx, z: T.tz, r: 2.2, seconds: T.dur + 0.8, colorHex: 0xff4020 });
          A("robotServo"); ev("telegraph", bot.i);
        }
        break;
      }
      case "crouch": {
        T.yaw += clamp(wrapA(toP - T.yaw), -5 * dt, 5 * dt);
        T.lift = -0.12 * Math.min(1, T.t / 0.3);
        if (T.t < T.dur - 0.3) { T.dzT += dt; if (T.dzT > 0.12) { T.dzT = 0; T.tx = player.x; T.tz = player.z; if (T.dz >= 0) FX("dangerCancel", T.dz); T.dz = FX("dangerZone", { shape: "circle", x: T.tx, z: T.tz, r: 2.2, seconds: Math.max(0.1, T.dur - T.t + 0.8), colorHex: 0xff4020 }); } }
        if (T.t >= T.dur) {
          T.st = "hop"; T.t = 0; T.dur = 0.8; T.sx = T.x; T.sz = T.z;
          const dd = Math.hypot(T.tx - C.x, T.tz - C.z); if (dd > COURT_R) { T.tx = C.x + (T.tx - C.x) / dd * COURT_R; T.tz = C.z + (T.tz - C.z) / dd * COURT_R; }
          A("rocketBurst"); ev("fire", bot.i);
        }
        break;
      }
      case "hop": {
        const k = Math.min(1, T.t / T.dur);
        T.x = T.sx + (T.tx - T.sx) * k; T.z = T.sz + (T.tz - T.sz) * k; T.lift = Math.sin(k * PI) * 2.4;
        if (k >= 1) {
          T.lift = 0;
          if (T.dz >= 0) { FX("dangerCancel", T.dz); T.dz = -1; }
          FX("shockRing", T.x, T.z, 6, 9, 0xffa060); FX("dust", v1.set(T.x, floorAt(T.x, T.z), T.z), 1.4); S("slam");
          if (ctx.cinema && ctx.cinema.shake) ctx.cinema.shake(0.14, 0.3);
          if (d < 2.2 && pGround() < 0.6) hurt(1, T.x, T.z, "blast", 4);
          T.st = "ring"; T.t = 0; T.ringR = 0; T.ringHit = d < 2.2;
        }
        break;
      }
      case "ring": {
        // the ground ring rolls out at 6 m/s: jump it
        const prev = T.ringR; T.ringR = T.t * 6;
        if (!T.ringHit && d > prev - 0.2 && d <= T.ringR + 0.2 && T.ringR < 9 && pGround() < 0.25) { T.ringHit = true; hurt(1, T.x, T.z, "blast", 3); }
        T.yaw += clamp(wrapA(toP - T.yaw), -3 * dt, 3 * dt);
        // the robots left rocket up to the height of a full tower for the high laser (it is never a low beam)
        T.lift = (TOWER_TOP - (tl.length - 1) * H) * Math.min(1, T.t / 0.6);
        if (T.t >= 0.75) {
          // the HIGH sweep from the top
          T.st = "sweep"; T.t = 0; T.dur = 1.2;
          const dir = Math.random() < 0.5 ? 1 : -1;
          T.beamA0 = toP - dir * 35 * PI / 180; T.beamA1 = toP + dir * 35 * PI / 180; T.beamPrev = T.beamA0; T.ringHit = false;
          S("laserBeam"); A("robotLaser"); ev("fire", tl[tl.length - 1].i);
        }
        break;
      }
      case "sweep": {
        const k = Math.min(1, T.t / T.dur), a = T.beamA0 + (T.beamA1 - T.beamA0) * k;
        T.yaw = a;
        T.lift = TOWER_TOP - (tl.length - 1) * H;
        const top = floorAt(T.x, T.z) + TOWER_TOP + EYE;
        // the beam tilts down a little: at your distance it is ~0.75 m up - over your head, unless you jump
        beamAt(0, T.x, top, T.z, a, 0.05);
        const hAt = top - Math.tan(0.05) * d - floorAt(player.x, player.z);
        const pa = wrapA(toP - T.beamPrev), pb = wrapA(toP - a);
        if (!T.ringHit && d < BEAM_LEN && ((pa <= 0 && pb >= 0) || (pa >= 0 && pb <= 0))) {
          const py = pGround();
          if (py + 0.45 > hAt && py < hAt + 0.2 && !stonesBlock(T.x, T.z, player.x, player.z)) { T.ringHit = true; hurt(1, T.x, T.z, "blast", 2); }
        }
        T.beamPrev = a;
        if (T.t >= T.dur) {
          beams[0].visible = false;
          T.st = "hot"; T.t = 0; T.dur = 3; T.windowHit = false; T.lift = 0;
          S("steam", 0); ev("overheat", bot.i);
        }
        break;
      }
      case "hot": {
        if (T.t >= T.dur) { T.st = "walk"; T.t = 0; T.dur = rnd(1.5, 2.5); }
        break;
      }
    }
    // keep it in the court
    const dd = Math.hypot(T.x - C.x, T.z - C.z); if (dd > COURT_R) { T.x = C.x + (T.x - C.x) / dd * COURT_R; T.z = C.z + (T.z - C.z) / dd * COURT_R; }
    // stack the babies
    for (let k = 0; k < tl.length; k++) {
      const r = tl[k], b = r.b;
      b.x = b.tx = T.x; b.z = b.tz = T.z; b.fly = k * H + T.lift + (k ? Math.sin(performance.now() * 0.004 + k) * 0.015 : 0);
      r.yaw = T.yaw + (r.glitch > 0 ? Math.sin(r.glitch * 40) * 0.12 : 0);
      r.st = T.st === "hot" ? "hot" : "tower";
    }
  }

  // ---------------------------------------------------------------- hits
  // the player's strike lands now: which robot, front or back, overheated or not
  function hitPlayerStrike(kind) {
    if (!active) return "miss";
    const reach = kind === "slap" ? 1.7 : 1.45;
    const px = player.x, pz = player.z, pyaw = player.yaw;
    let best = null, bd = Infinity;
    const tl = phase === 2 ? towerList() : null;
    for (const r of R) {
      if (!r.on || r.down) continue;
      if (tl && r !== tl[0]) continue; // the tower: only the bottom robot can be hit
      const b = r.b;
      if (phase !== 2 && r.st === "hop") continue;
      if (phase === 2 && (T.st === "hop" && T.lift > 0.6)) continue;
      const dx = b.x - px, dz = b.z - pz, d = Math.hypot(dx, dz);
      if (d > reach + 0.25 * SCALE) continue;
      const front = Math.abs(wrapA(Math.atan2(dx, dz) - pyaw));
      if (front > (kind === "slap" ? 1.6 : 1.1) && d > 0.6) continue;
      if (d < bd) { bd = d; best = r; }
    }
    if (!best) return "miss";
    const r = best, b = r.b;
    // where am I relative to its face?
    const fromR = Math.atan2(px - b.x, pz - b.z), rel = Math.abs(wrapA(fromR - r.yaw));
    const back = rel > 70 * PI / 180;
    const open = phase === 2 ? (T.st === "hot" && !T.windowHit) : ((r.st === "hot" && !r.coreHit) || (r.expose > 0 && !r.coreHit));
    v1.set(b.x, b.y + b.fly + EYE * 0.8, b.z);
    if (back && open) {
      r.cores--; coresOff++;
      if (phase === 2) T.windowHit = true; else r.coreHit = true;
      FX("crashSparks", v1, 18); FX("hitBurst", v1, 0xffa040);
      S("coreOff"); flash = 0.25;
      ev("core", r.i);
      writeCores();
      if (r.cores <= 0) {
        powerDown(r);
        if (phase === 2) {
          T.bottom = r.i + 1; T.speed *= 1.15; T.st = "walk"; T.t = 0; T.dur = 2.2; T.lift = 0;
          for (const o of towerList()) { o.b.fly = Math.max(0, o.b.fly - H); }
        } else if (r.st !== "dying") { /* */ }
        if (coresOff >= need) { finish(); return "down"; }
        return "down";
      }
      // a core off knocks it out of its overheat (phases 0-1): one core per window
      return "core";
    }
    // armour: sparks, a push
    FX("crashSparks", v1, 10); S("clank"); A("metalScrape", 0);
    const ux = (px - b.x) / (bd || 1), uz = (pz - b.z) / (bd || 1);
    player.kx += ux * 3.5; player.kz += uz * 3.5;
    ev("clank", r.i);
    return "clank";
  }
  function finish() {
    if (!active) return;
    active = false;
    token = -1;
    for (const m of beams) m.visible = false;
    if (T.dz >= 0) { FX("dangerCancel", T.dz); T.dz = -1; }
    ev("allDown", -1);
    const cb = onDone; onDone = null;
    if (cb) setTimeout0(cb);
  }
  // the level's timers are generation-guarded; this callback runs after the dying animation from update()
  let pendingDone = null, pendingT = 0;
  function setTimeout0(cb) { pendingDone = cb; pendingT = 1.8; }

  // the scream: everything within 7 m glitches for 2 s and turns its back
  function scream(x, z, power) {
    if (!active) return 0;
    let n = 0;
    const reach = 7 * (0.7 + 0.3 * (power === undefined ? 1 : power));
    for (const r of R) {
      if (!r.on || r.down || r.st === "dying" || r.st === "gone") continue;
      if (Math.hypot(r.b.x - x, r.b.z - z) > reach) continue;
      if (phase !== 2 && (r.st === "hop")) continue;
      cancelTele(r);
      r.glitch = 2; r.expose = phase === 2 ? 0 : 1.2; r.coreHit = false; r.st = "glitch"; r.b.fly = phase === 2 ? r.b.fly : 0; setScale(r, 1);
      n++;
    }
    if (phase === 2 && n && T.st !== "hop" && T.st !== "hot") {
      // the tower stops what it was doing and turns away
      if (T.dz >= 0) { FX("dangerCancel", T.dz); T.dz = -1; }
      beams[0].visible = false;
      T.st = "walk"; T.t = 0; T.dur = 2.2; T.lift = 0;
    }
    if (n) { S("glitch"); A("robotBeep", 2); ev("glitch", -1); if (token >= 0 && R[token].glitch > 0) token = -1; gap = Math.max(gap, 1.2); }
    return n;
  }

  // ---------------------------------------------------------------- visuals
  const coreCol = new THREE.Color(), CY = new THREE.Color(0x40e8ff), OR = new THREE.Color(0xff8a20), OFF = new THREE.Color(0x202028);
  function writeCores() {
    let t = performance.now() / 1000;
    for (const r of R) {
      const b = r.b;
      for (let k = 0; k < 3; k++) {
        const idx = r.i * 3 + k;
        if (!r.on || !b.group.visible || r.st === "gone") { cores.setMatrixAt(idx, zero); continue; }
        // on its back: three in a row across the shoulders (local -z), lifted onto the curve of the back
        const lx = (k - 1) * 0.045 * SCALE, ly = (0.15 + (k === 1 ? 0.01 : 0)) * SCALE * b.group.scale.y / SCALE, lz = -0.07 * SCALE;
        const cy = Math.cos(r.yaw), sy = Math.sin(r.yaw);
        const hot = (phase === 2 ? T.st === "hot" && !T.windowHit : r.st === "hot" && !r.coreHit) || (r.expose > 0 && !r.coreHit);
        const on = k < r.cores;
        m4.compose(v1.set(b.x + lx * cy + lz * sy, b.y + b.fly + ly + (b.hop ? Math.sin(b.hop * PI) * 0.18 : 0), b.z - lx * sy + lz * cy), q4.identity(), s3.setScalar(on ? (hot ? 1.25 + 0.2 * Math.sin(t * 14) : 1) : 0.8));
        cores.setMatrixAt(idx, m4);
        coreCol.copy(on ? (hot ? OR : CY) : OFF);
        if (on && !hot) coreCol.multiplyScalar(0.75 + 0.25 * Math.sin(t * 3 + idx));
        cores.setColorAt(idx, coreCol);
      }
    }
    cores.instanceMatrix.needsUpdate = true; if (cores.instanceColor) cores.instanceColor.needsUpdate = true;
  }
  // flames under a hopping robot / the tower
  function fl(b, on) {
    for (let k = 0; k < 2; k++) {
      const idx = b.i * 2 + k;
      if (!on) { flames.setMatrixAt(idx, zero); continue; }
      const lx = (k ? 1 : -1) * 0.05 * SCALE, cy = Math.cos(b.yaw), sy = Math.sin(b.yaw);
      m4.compose(v1.set(b.x + lx * cy, b.y + b.fly + 0.01, b.z - lx * sy), q4.identity(), s3.set(1, 0.8 + Math.random() * 0.8, 1));
      flames.setMatrixAt(idx, m4);
    }
  }
  function writeFx(dt) {
    const botI = phase === 2 ? (towerList()[0] || R[0]).i : -1, rocket = phase === 2 && (T.st === "hop" || T.lift > 0.05);
    for (const r of R) fl(r.b, r.on && r.b.group.visible && (phase === 2 ? (rocket && r.i === botI) : r.st === "hop"));
    flames.instanceMatrix.needsUpdate = true;
    // magnet rings into Dot
    const dot = R[2];
    for (let k = 0; k < 3; k++) {
      if (dot.st !== "magnet") { rings.setMatrixAt(k, zero); continue; }
      const f = ((dot.t * 1.4 + k / 3) % 1), rad = 2.6 * (1 - f) + 0.2;
      m4.compose(v1.set(dot.b.x, dot.b.y + 0.25, dot.b.z), q4.identity(), s3.set(rad, 1, rad));
      rings.setMatrixAt(k, m4);
    }
    rings.instanceMatrix.needsUpdate = true;
    rings.material.opacity = 0.55 + 0.3 * Math.sin(performance.now() * 0.02);
    // steam from overheated robots, violet mist to the portal
    for (const r of R) {
      if (!r.on || !r.b.group.visible) continue;
      const hot = phase === 2 ? T.st === "hot" && r.st === "hot" : r.st === "hot";
      if (hot && Math.random() < dt * 22) puff(r.b.x + rnd(-0.15, 0.15), r.b.y + r.b.fly + 0.4, r.b.z + rnd(-0.15, 0.15), rnd(-0.2, 0.2), rnd(0.8, 1.4), rnd(-0.2, 0.2), 0.9, 0.8, 0.8, 0.85);
    }
    if (mistOn) {
      mistT += dt;
      const P = grove && grove.P && grove.P.portal ? grove.P.portal : { x: 0, y: 1.6, z: 70.4 };
      const k = Math.min(1, mistT / 1.6);
      const py = (P.y || 0) + 1.4, x = mistFrom.x + (P.x - mistFrom.x) * k, z = mistFrom.z + ((P.z || 70.4) - mistFrom.z) * k, y = mistFrom.y + Math.sin(k * PI) * 1.2 + (py - mistFrom.y) * k;
      if (Math.random() < dt * 40) puff(x + rnd(-0.2, 0.2), y + rnd(-0.2, 0.2), z + rnd(-0.2, 0.2), rnd(-0.2, 0.2), rnd(-0.1, 0.3), rnd(-0.2, 0.2), 0.8, 0.7, 0.4, 1);
      if (k >= 1) { mistOn = false; if (grove && grove.portal && grove.portal.set) { /* the portal drinks it */ } }
    }
    let live = false;
    for (let i = 0; i < NP; i++) {
      if (pLife[i] <= 0) { pPos[i * 3 + 1] = -999; continue; }
      live = true;
      pLife[i] -= dt;
      pPos[i * 3] += pVel[i * 3] * dt; pPos[i * 3 + 1] += pVel[i * 3 + 1] * dt; pPos[i * 3 + 2] += pVel[i * 3 + 2] * dt;
      const f = Math.max(0, Math.min(1, pLife[i] / 0.5));
      pCol[i * 3] *= 0.995; pCol[i * 3 + 1] *= 0.995; pCol[i * 3 + 2] *= 0.995;
      if (f < 1) { pCol[i * 3] *= 0.9; pCol[i * 3 + 1] *= 0.9; pCol[i * 3 + 2] *= 0.9; }
    }
    if (live) { pGeo.attributes.position.needsUpdate = true; pGeo.attributes.color.needsUpdate = true; }
  }

  // ---------------------------------------------------------------- update
  function update(dt) {
    if (!babies.group.visible) return;
    if (pendingDone) { pendingT -= dt; if (pendingT <= 0) { const cb = pendingDone; pendingDone = null; cb(); } }
    if (active) {
      if (phase === 2) stepTower(dt);
      for (const r of R) {
        if (!r.on) continue;
        if (phase === 2 && r.st !== "dying" && r.st !== "gone") continue;
        if (r.st === "gone") continue;
        if (r.st === "glitch") r.st = "glitchy";
        stepRobot(r, dt);
      }
      // the token: the next power after a short gap
      if (phase !== 2 && token < 0) {
        gap -= dt;
        if (gap <= 0) {
          // the ready robot that went least recently (no array per frame)
          let r = null;
          for (const q of R) if (q.on && !q.down && q.st === "roam" && q.glitch <= 0 && (!r || (q.lastGo || 0) < (r.lastGo || 0))) r = q;
          if (r) { r.lastGo = performance.now(); begin(r); }
        }
      }
      if (token >= 0 && R[token].st === "roam") token = -1;
    } else {
      for (const r of R) if (r.st === "dying") stepRobot(r, dt);
    }
    // babies do the walking; the level owns the facing
    babies.update(dt);
    for (const r of R) {
      if (!r.on) continue;
      r.b.yaw = r.yaw; r.b.group.rotation.y = r.yaw;
      if (r.b.group.scale.x !== SCALE) r.b.group.scale.x = r.b.group.scale.z = SCALE;
    }
    writeCores();
    writeFx(dt);
    if (flash > 0) flash -= dt;
  }
  Object.assign(api, { start, stop, reset, release, hitPlayerStrike, scream, update });
  return api;
}
