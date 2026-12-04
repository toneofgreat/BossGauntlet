// mg2.js - MINIGAME 2 "PLATYPUS WORLD" (MINIGAMES.md Part B M2, STORY5.md): turn the WHOLE WORLD into platypusses.
// A huge cosy world map (src/minigames/mg2-world.js, shared key "mg2world"): six continents in a shallow sea, and the
// platypus is a GIANT. 30 places: 18 towns (1 zap), 9 cities (3 zaps), 3 MEGACITIES under a glass dome (a BURST next to it
// pops the dome, then 6 zaps). Each place is a transform-kit target (src/minigames/kit-transform.js) with its people as
// pawns: on TURN every person pops into a tiny platypus in a wave from the centre, the roofs become platypus bills, the
// land round it goes brown-and-cream, and a platypus mascot pops up and cheers. When a continent is done it fills up.
// Hazard: tiny jets circle the cities and drop NET BOMBS (a red ring for 1.2 s -> 1 heart; a bloodless net you shake
// off). Hearts 5; respawn at the last place you turned (turned places stay turned; the run clock keeps running).
// Flow: intro (Wizard Wobble zaps the first town to SHOW the goal) -> play (free route) -> finale (the camera pulls up over a
// completely brown-and-cream planet) -> "THE WHOLE WORLD IS PLATYPUSSES." Board: time.
// House style (level16 / mg1): STEPS + skipTo, hardStop() at the top of every beat starter, gen guards on every timer.
import { createTransformKit } from "./kit-transform.js";
import { createHints, createGen } from "./mgkit.js";
import { createMg2World } from "./mg2-world.js";
import { createMg2Sound } from "./mg2-sound.js";

export const meta = { n: 2, title: "PLATYPUS WORLD", kicker: "MINIGAME 2", board: "time" };

const STEPS = ["intro", "play", "city", "mega", "last", "finale", "done"];
const TOTAL = 30;
const PI = Math.PI, TAU = PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const CAM_DIST = 6.5, CAM_PITCH = 0.6, CAM_MAX = 10;
const HP = { town: 1, city: 3, mega: 9 };            // a mega's BURST pops the dome AND lands 3: 6 zaps after it
const SIZE = { town: 0.8, city: 1.2, mega: 2.6 };  // the mascot platypus each place becomes
const AIMY = { town: 0.3, city: 0.6, mega: 1.4 };
const TARGET_R = { town: 1.3, city: 1.9, mega: 3.0 };
const WEIGHT = { town: 1, city: 3, mega: 8 };        // each place's share of 8 billion people
const PAWN_SCALE = 0.115, PAWN_TURNED = 1.7;       // a turned person grows 1.7x: a little platypus you can SEE
const CLOTHES = [0xe05a5a, 0x4a7ad8, 0x5ab85a, 0xf0c040, 0xb05ad0, 0xf08a3a, 0x3ac0c0, 0xf07ab0, 0x8a8a9a, 0xffffff];
const SPAWN = { x: -6, z: -9.5 };
const DEMO = 0;                                      // Puddleton: the wizard turns it in the intro
const JETS = 6, BOMBS = 6;

export function createLevel(ctx) {
  const { THREE, player, platypus, cam, ui, cinema } = ctx;
  const audio = ctx.audio, music = ctx.music, ab = ctx.abilities, health = ctx.health, checkpoint = ctx.checkpoint;
  function A(name, a, b, c, d) { const f = audio && audio[name]; if (typeof f !== "function") return undefined; try { return f.call(audio, a, b, c, d); } catch (e) { return undefined; } }
  function FX(name, a, b, c, d, e, g) { const f = ctx.fx && ctx.fx[name]; if (typeof f !== "function") return undefined; try { return f.call(ctx.fx, a, b, c, d, e, g); } catch (err) { return undefined; } }
  function M(name, a, b) { const f = music && music[name]; if (typeof f !== "function") return undefined; try { return f.call(music, a, b); } catch (e) { return undefined; } }
  function S(name, a, b) { const f = snd && snd[name]; if (typeof f !== "function") return undefined; try { return f.call(snd, a, b); } catch (e) { return undefined; } }
  function F(v) { const a = ctx.camera.aspect || 1.78; if (a >= 1.3) return v; return Math.min(80, (2 * Math.atan((Math.tan((v * PI) / 360) * 1.3) / a) * 180) / PI); }
  const panOf = (x, z) => (ctx.bearing ? clamp(Math.sin(ctx.bearing(x, z)), -1, 1) : 0);

  let world = null, tk = null, snd = null;
  const root = new THREE.Group(); root.name = "mg2";
  const hints = createHints(ui, ctx), G = createGen(ctx);
  let step = "boot", musState = "", musT = 0, glowT = 0, contT = 0, curCont = -2, seenCont = -2, domeTipT = 0, lastTurned = -1;
  let quietSetup = false, finaleDone = false, demo = null, people = 0, saved = null, clock = 0, quietUntil = 0;
  // every big centre call goes through here, so the continent banner can wait for it to clear
  // (and a call that comes while the banner is up takes the stage: the banner goes, same text, so it just fades)
  let banner = null;
  function call(a, b, kind) {
    quietUntil = clock + 2.4;
    if (banner && clock < banner.t) ui.banner(banner.a, banner.b, 0.05);
    banner = null;
    ui.call(a, b, kind);
  }
  const T = [];             // place index -> kit target
  const pawnHome = [];      // [x, y, z, yaw] per pawn
  const animating = [];     // place index -> its pawns are moving
  const eeked = [];         // place index -> the "eek" was played
  const growT = [];         // place index -> the clock when it turned (its people grow into platypusses)
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), prj = { x: 0, y: 0, visible: false };

  // =====================================================================================================
  // jets, net bombs, the net
  // =====================================================================================================
  let jetMesh = null, bombMesh = null, net = null;
  const jets = [], bombs = [];
  let netT = 0, dropGapT = 0, jetCheckT = 0;
  const ZM = new THREE.Matrix4().makeScale(0, 0, 0), M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P3 = new THREE.Vector3(), S3 = new THREE.Vector3();
  function mergeColored(parts) {
    const pos = [], col = [], idx = [];
    const c = new THREE.Color();
    let base = 0;
    for (const [g, hex] of parts) {
      const pa = g.attributes.position;
      c.set(hex);
      for (let i = 0; i < pa.count; i++) { pos.push(pa.getX(i), pa.getY(i), pa.getZ(i)); col.push(c.r, c.g, c.b); }
      if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + base);
      else for (let i = 0; i < pa.count; i++) idx.push(i + base);
      base += pa.count;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  }
  function buildHazards() {
    // a tiny white jet with blue wings and a red tail (+Z = forward)
    const body = new THREE.CylinderGeometry(0.06, 0.05, 0.62, 6, 1).rotateX(PI / 2);
    const nose = new THREE.ConeGeometry(0.06, 0.16, 6, 1).rotateX(PI / 2).translate(0, 0, 0.39);
    const wing = new THREE.BoxGeometry(0.72, 0.02, 0.16).translate(0, 0, 0.02);
    const tail = new THREE.BoxGeometry(0.26, 0.02, 0.09).translate(0, 0, -0.27);
    const fin = new THREE.BoxGeometry(0.02, 0.16, 0.1).translate(0, 0.08, -0.27);
    const win = new THREE.BoxGeometry(0.07, 0.03, 0.12).translate(0, 0.05, 0.22);
    const geo = mergeColored([[body, 0xf4f6fa], [nose, 0xf4f6fa], [wing, 0x3a6ad0], [tail, 0x3a6ad0], [fin, 0xe04a4a], [win, 0x2a3a5a]]);
    jetMesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }), JETS);
    jetMesh.name = "mg2Jets"; jetMesh.frustumCulled = false; jetMesh.castShadow = true;
    jetMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < JETS; i++) { jetMesh.setMatrixAt(i, ZM); jets.push({ on: false, place: -1, mode: "", x: 0, y: 0, z: 0, yaw: 0, roll: 0, a: 0, t: 0, dropT: 0, dir: 1 }); }
    root.add(jetMesh);
    // the net bomb: a little bundled net ball
    const ball = new THREE.IcosahedronGeometry(0.13, 0);
    const knot = new THREE.CylinderGeometry(0.02, 0.03, 0.08, 4).translate(0, 0.14, 0);
    bombMesh = new THREE.InstancedMesh(mergeColored([[ball, 0xe8dcb0], [knot, 0x8a6a3a]]), new THREE.MeshLambertMaterial({ vertexColors: true }), BOMBS);
    bombMesh.name = "mg2Bombs"; bombMesh.frustumCulled = false;
    bombMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < BOMBS; i++) { bombMesh.setMatrixAt(i, ZM); bombs.push({ on: false, t: 0, dur: 1.2, x0: 0, y0: 0, z0: 0, x: 0, y: 0, z: 0, dz: -1 }); }
    root.add(bombMesh);
    // the net on the platypus (a soft rope dome)
    // thick ropes drawn in the shader (a hemisphere; everything between the ropes is discarded)
    const netGeo = new THREE.SphereGeometry(0.62, 20, 8, 0, TAU, 0, PI / 2);
    const netMat = new THREE.ShaderMaterial({
      uniforms: { uCol: { value: new THREE.Color(0xe0b468) } },
      vertexShader: "varying vec2 vUv; varying vec3 vN; void main() { vUv = uv; vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: [
        "uniform vec3 uCol; varying vec2 vUv; varying vec3 vN;",
        "void main() {",
        "  vec2 g = vec2(vUv.x * 14.0 + vUv.y * 3.0, vUv.x * 14.0 - vUv.y * 3.0 + vUv.y * 5.0);",
        "  vec2 f = abs(fract(g) - 0.5);",
        "  float rope = max(step(0.36, f.x), step(0.36, f.y));",
        "  if (rope < 0.5 || vUv.y < 0.02) discard;",
        "  float l = 0.55 + 0.45 * abs(vN.z) + 0.2 * vN.y;",
        "  gl_FragColor = vec4(uCol * l, 1.0);",
        "#include <colorspace_fragment>",
        "}",
      ].join("\n"),
      side: THREE.DoubleSide,
    });
    net = new THREE.Mesh(netGeo, netMat);
    net.name = "mg2Net"; net.visible = false;
    root.add(net);
  }
  function jetsOff() {
    for (let i = 0; i < JETS; i++) { jets[i].on = false; jets[i].place = -1; jetMesh.setMatrixAt(i, ZM); }
    jetMesh.instanceMatrix.needsUpdate = true;
  }
  function bombsOff() {
    for (let i = 0; i < BOMBS; i++) { const b = bombs[i]; if (b.on && b.dz >= 0) FX("dangerCancel", b.dz); b.on = false; bombMesh.setMatrixAt(i, ZM); }
    bombMesh.instanceMatrix.needsUpdate = true;
    netT = 0; if (net) net.visible = false;
  }
  function jetsLeave(placeI) {
    for (const j of jets) if (j.on && (placeI === undefined || j.place === placeI) && j.mode !== "out") { j.mode = "out"; j.t = 0; }
  }
  function spawnJet(pi) {
    const j = jets.find((q) => !q.on);
    if (!j) return;
    const p = world.PLACES[pi];
    const a = Math.atan2(player.x - p.x, player.z - p.z) + PI + (Math.random() - 0.5) * 1.2;   // come in from behind the city
    j.on = true; j.place = pi; j.mode = "in"; j.t = 0;
    j.x = p.x + Math.sin(a) * 26; j.z = p.z + Math.cos(a) * 26; j.y = p.y + 4.5;
    j.a = a; j.dir = Math.random() < 0.5 ? 1 : -1; j.yaw = a + PI; j.roll = 0;
    j.dropT = 1.6 + Math.random() * 1.2;
    S("jetBy", panOf(j.x, j.z));
  }
  function jetsWanted(pi) { const k = world.PLACES[pi].kind; return k === "mega" ? 2 : k === "city" ? 1 : 0; }
  function updateJets(dt, playing) {
    // new jets over the unturned cities near you
    jetCheckT -= dt;
    if (playing && jetCheckT <= 0) {
      jetCheckT = 0.5;
      for (const p of world.PLACES) {
        if (T[p.i].turned) continue;
        const want = jetsWanted(p.i);
        if (!want || Math.hypot(player.x - p.x, player.z - p.z) > 19) continue;
        let have = 0;
        for (const j of jets) if (j.on && j.place === p.i && j.mode !== "out") have++;
        if (have < want) spawnJet(p.i);
      }
    }
    let dirty = false;
    for (let i = 0; i < JETS; i++) {
      const j = jets[i];
      if (!j.on) continue;
      const p = world.PLACES[j.place];
      const ox = j.x, oz = j.z;
      j.t += dt;
      const R = p.kind === "mega" ? 4.4 : 3.4, alt = p.y + (p.kind === "mega" ? 2.7 : 2.0) + (i % 2) * 0.35;
      if (j.mode === "in" || j.mode === "loop") {
        j.a += j.dir * dt * (j.mode === "loop" ? 0.95 : 0.6);
        const tx = p.x + Math.sin(j.a) * R, tz = p.z + Math.cos(j.a) * R;
        if (j.mode === "in") {
          const dx = tx - j.x, dz = tz - j.z, d = Math.hypot(dx, dz), sp = 9 * dt;
          if (d <= sp + 0.3) { j.mode = "loop"; j.x = tx; j.z = tz; }
          else { j.x += (dx / d) * sp; j.z += (dz / d) * sp; }
          j.y += (alt - j.y) * Math.min(1, dt * 1.5);
        } else { j.x = tx; j.z = tz; j.y = alt + Math.sin(j.t * 1.3 + i) * 0.15; }
        // drop a net bomb on the platypus while it is near this city
        if (j.mode === "loop" && playing) {
          j.dropT -= dt;
          const near = Math.hypot(player.x - p.x, player.z - p.z) < R + 9;
          if (near && j.dropT <= 0 && dropGapT <= 0 && !health.dead && !checkpoint.respawning) {
            if (dropBomb(j)) { j.dropT = (3.4 + Math.random() * 1.4) * (assistLevel() >= 1 ? 1.45 : 1); dropGapT = assistLevel() >= 1 ? 1.8 : 1.1; }
          }
        }
      } else {
        // fly off home, climbing
        const sp = 10 * dt;
        j.x += Math.sin(j.yaw) * sp; j.z += Math.cos(j.yaw) * sp; j.y += dt * 2.2;
        if (j.t > 3.5) { j.on = false; j.place = -1; jetMesh.setMatrixAt(i, ZM); dirty = true; continue; }
      }
      const vx = j.x - ox, vz = j.z - oz;
      if (Math.abs(vx) + Math.abs(vz) > 1e-5) {
        const ny = Math.atan2(vx, vz);
        let dy = ny - j.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        j.yaw += dy;
        j.roll += (clamp(-dy / Math.max(dt, 1e-3) * 0.35, -0.7, 0.7) - j.roll) * Math.min(1, dt * 4);
      }
      E.set(0, j.yaw, j.roll, "YXZ"); Q.setFromEuler(E);
      M4.compose(P3.set(j.x, j.y, j.z), Q, S3.set(1, 1, 1));
      jetMesh.setMatrixAt(i, M4); dirty = true;
    }
    if (dirty) jetMesh.instanceMatrix.needsUpdate = true;
    if (dropGapT > 0) dropGapT -= dt;
  }
  function assistLevel() { const t = checkpoint.tries || 0; return t >= 6 ? 2 : t >= 3 ? 1 : 0; }
  function dropBomb(j) {
    const k = bombs.findIndex((b) => !b.on);
    if (k < 0) return false;
    const b = bombs[k];
    // aim where the platypus will be (a little lead), never on top of a dome
    const lead = player.moving ? 0.45 : 0;
    let x = player.x + Math.sin(player.yaw) * player.speed * lead, z = player.z + Math.cos(player.yaw) * player.speed * lead;
    x += (Math.random() - 0.5) * 0.8; z += (Math.random() - 0.5) * 0.8;
    const dur = assistLevel() >= 1 ? 1.6 : 1.2;
    b.on = true; b.t = 0; b.dur = dur; b.x0 = j.x; b.y0 = j.y - 0.1; b.z0 = j.z; b.x = x; b.z = z;
    b.y = Math.max(0, world.heightAt(x, z));
    b.dz = FX("dangerZone", { shape: "circle", x, z, y: b.y, r: 1.6, seconds: dur, colorHex: 0xff4030 });
    if (typeof b.dz !== "number") b.dz = -1;
    S("netDrop", panOf(x, z));
    return true;
  }
  function updateBombs(dt) {
    let dirty = false;
    for (let i = 0; i < BOMBS; i++) {
      const b = bombs[i];
      if (!b.on) continue;
      b.t += dt;
      const k = Math.min(1, b.t / b.dur);
      const x = b.x0 + (b.x - b.x0) * k, z = b.z0 + (b.z - b.z0) * k, y = b.y0 + (b.y - b.y0) * k * k + Math.sin(k * PI) * 0.4;
      E.set(b.t * 6, b.t * 4, 0); Q.setFromEuler(E);
      M4.compose(P3.set(x, y, z), Q, S3.set(1, 1, 1));
      bombMesh.setMatrixAt(i, M4); dirty = true;
      if (k >= 1) {
        b.on = false; b.dz = -1; bombMesh.setMatrixAt(i, ZM);
        const d = Math.hypot(player.x - b.x, player.z - b.z);
        let hit = false;
        if (d < 1.75 && player.enabled && !cinema.playing) hit = health.damage(1, { x: b.x, z: b.z, kind: "blast", knock: 2.4 });
        v1.set(b.x, b.y + 0.2, b.z);
        FX("dust", b.x, b.y, b.z, 0.6);
        FX("sparkle", v1, 0xfff2c8, 6);
        if (b.y <= 0.02) FX("splash", b.x, 0, b.z, 0.5);
        S("netHit", panOf(b.x, b.z), hit);
        if (hit) { netT = 1.3; player.lock = Math.max(player.lock || 0, 0.45); call("NETTED!", "shake it off and step out of the red rings", "bad"); }
      }
    }
    if (dirty) bombMesh.instanceMatrix.needsUpdate = true;
    // the net: on the platypus, wobbling, then shaken off
    if (netT > 0) {
      netT -= dt;
      net.visible = netT > 0;
      const s = netT > 0.35 ? 1 : Math.max(0.01, netT / 0.35);
      net.position.set(player.x, player.y + 0.02, player.z);
      net.rotation.set(Math.sin(clock * 22) * 0.12, clock * 2, Math.cos(clock * 19) * 0.12);
      net.scale.set(s * 1.05, s * (1 + Math.sin(clock * 16) * 0.08), s * 1.05);
      if (netT <= 0) { v1.set(player.x, player.y + 0.4, player.z); FX("sparkle", v1, 0xf0e4b8, 8); }
    }
  }

  // =====================================================================================================
  // people (the kit's pawns)
  // =====================================================================================================
  function setupPawns() {
    const P = tk.pawns;
    let i = 0;
    let seed = 12345;
    const rnd = () => { seed = (seed * 1103515245 + 12345) >>> 0; return (seed >>> 8) / 16777216; };
    for (const p of world.PLACES) {
      const spots = world.peopleSpots(p.i, p.people, rnd);
      const i0 = i;
      for (const s of spots) {
        const y = world.heightAt(s.x, s.z);
        P.set(i, s.x, y, s.z, s.yaw, PAWN_SCALE * (0.9 + rnd() * 0.2), CLOTHES[Math.floor(rnd() * CLOTHES.length)], 0);
        pawnHome[i] = pawnHome[i] || [0, 0, 0, 0];
        pawnHome[i][0] = s.x; pawnHome[i][1] = y; pawnHome[i][2] = s.z; pawnHome[i][3] = s.yaw;
        i++;
      }
      p.pawns = [i0, i];
      animating[p.i] = false; eeked[p.i] = false; growT[p.i] = -1e9;
    }
  }
  function updatePawns() {
    const P = tk.pawns;
    for (const p of world.PLACES) {
      const d = Math.hypot(player.x - p.x, player.z - p.z);
      const near = d < p.r + 8 && step !== "boot";
      const turned = T[p.i] && T[p.i].turned;
      // the turned people grow into chunky little platypusses (brown on the brown fur ground: tiny ones vanished)
      const grow = turned ? clamp((clock - growT[p.i]) / 0.9, 0, 1) : 0, sc = PAWN_SCALE * (1 + (PAWN_TURNED - 1) * grow);
      if (!near) {
        if (animating[p.i]) {
          animating[p.i] = false;
          for (let k = p.pawns[0]; k < p.pawns[1]; k++) { const h = pawnHome[k]; P.set(k, h[0], h[1], h[2], h[3], sc); }
        }
        continue;
      }
      animating[p.i] = true;
      const sp = turned ? 1.3 : 3.4, rr = turned ? 0.1 : 0.2;
      for (let k = p.pawns[0]; k < p.pawns[1]; k++) {
        const h = pawnHome[k], ph = k * 1.731, a = clock * sp + ph, b = clock * sp * 0.8 + ph * 1.3;
        const x = h[0] + Math.sin(a) * rr, z = h[2] + Math.cos(b) * rr;
        const vx = Math.cos(a) * sp, vz = -Math.sin(b) * sp * 0.8;
        const hop = turned ? Math.abs(Math.sin(clock * 5 + ph)) * 0.05 * grow : Math.abs(Math.sin(clock * 14 + ph)) * 0.015;
        P.set(k, x, h[1] + hop, z, Math.atan2(vx, vz), sc);
      }
    }
  }

  // =====================================================================================================
  // build / world
  // =====================================================================================================
  function build() {
    world = ctx.shared("mg2world", () => createMg2World(ctx));
    snd = ctx.shared("mg2sound", () => createMg2Sound(ctx));
    // (army: null - this level paints the chip itself, so it can say "1 Place" / "2 Places")
    tk = createTransformKit(ctx, { crowdMax: 32, pawnMax: 900, total: TOTAL, label: "places", army: null, meter: false, spectacle: 1,
      zap: { rate: 4, range: 18, assist: 0.35, color: 0x8ff7ff, label: "Zap" }, burst: { radius: 6, cooldown: 6, power: 3, label: "BURST" } });
    tk.setWorld(world);
    tk.onTurn = onTurned;
    tk.onZap = onZapped;
    tk.onBurst = (n) => { hints.progressed(); if (n >= 2) call("BURST x" + n + "!", "", "good"); };
    tk.onAllTurned = () => { if (quietSetup) return; const g = G.gen; G.after(1.2, () => { if (g === G.gen) startFinale(); }); };
    buildHazards();
    if (ctx.debug) ctx.debug.mg2 = { world, tk, snd, root, jets, bombs, get T() { return T; }, setup: (n) => skipTo(n), dropOnPlayer: () => { const j = jets.find((q) => q.on) || { x: player.x + 3, y: player.y + 3, z: player.z }; return dropBomb(j); } };
  }

  function hardStop() {
    G.bump();
    cinema.reset();
    cinema.fade("black", 0);
    cinema.tint(null);
    ctx.clearTimers();
    ctx.setTimeScale(1, 0);
    ui.clearSpeech();
    ui.showHud(false);
    ui.setObjective(null); hints.clear();
    ui.setAction(null);
    ui.boss.hide(); ui.setPing(null); ui.setTricks(null);
    ui.setExcitement(null); ui.setArmy(null);
    ctx.setSpeaker(null);
    if (tk) { tk.guide(false); tk.disable(); }
    if (jetMesh) { jetsOff(); bombsOff(); }
    A("stopAmbience");
    ab.cancel();
    ab.potion.disable(); ab.scream.disable(); ab.shoot.disable();
    ab.scream.onStart = ab.scream.onCharge = ab.scream.onRelease = ab.scream.onFizzle = ab.scream.onCancel = null;
    ab.shoot.onFire = null; ab.shoot.onEmpty = null;
    ab.targets = null;
    ab.buttons({});
    health.disable(); health.shield = false; health.onHurt = null; health.onDeath = null;
    checkpoint.clear();
    if (ctx.gear) ctx.gear.clear();
    platypus.reset();
    platypus.group.visible = true;
    player.scripted = false; player.hidden = false; player.enabled = false; player.carrying = false;
    player.maxSpeed = 5; player.lock = 0; player.face = null; player.canJump = true; player.canDive = true;
    player.kx = player.kz = 0; player.invuln = 0;
    player.stop();
    cam.wantDist = CAM_DIST; cam.pitch = CAM_PITCH; cam.maxDist = CAM_MAX;
  }
  function toWorld() {
    if (root.parent !== world.group) world.group.add(root);
    if (tk.group.parent !== world.group) world.group.add(tk.group);
    ctx.setWorld(world);
    ctx.setEnv(world.env, 0);
    FX("setGround", world.heightAt, world.waterAt);
  }
  // the planet as THIS run wants it: untouched, every place a target again
  function baseState() {
    tk.reset();
    world.reset();
    jetsOff(); bombsOff();
    T.length = 0;
    setupPawns();
    for (const p of world.PLACES) {
      const t = tk.addTarget({ x: p.x, y: p.y, z: p.z, r: TARGET_R[p.kind], hp: HP[p.kind], kind: p.kind, size: SIZE[p.kind],
        tint: p.kind === "mega" ? 0x8a6040 : 0x7a5436, paint: p.kind === "mega" ? 0xff8fc8 : p.kind === "city" ? 0xffd04a : null,
        aimY: AIMY[p.kind], pawns: p.pawns, shield: p.kind === "mega", follow: false, zone: p.cont, data: { i: p.i },
        onHit, onShield });
      T[p.i] = t;
    }
    tk.platypie.mode("cheer");
    people = 0; finaleDone = false; demo = T[DEMO]; lastTurned = -1; curCont = -2; seenCont = -2; domeTipT = 0;
    world.fillAll(0);
  }
  function quietTurn(i) { quietSetup = true; try { tk.turn(T[i], { quiet: true }); } finally { quietSetup = false; } }

  // =====================================================================================================
  // hits and turns
  // =====================================================================================================
  function screenAt(x, y, z) { v1.set(x, y, z); return ctx.project ? ctx.project(v1, prj, 0) : null; }
  function onHit(t, left, how) {
    hints.progressed();
    if (quietSetup) return;
    const p = world.PLACES[t.data.i];
    if (p.kind === "town") return;
    const max = p.kind === "mega" ? 6 : t.maxHp;
    const done = Math.min(max, max - left);
    S("cityHit", panOf(p.x, p.z), done / max);
    v2.set(p.x, p.y + AIMY[p.kind] + 0.4, p.z);
    FX("sparkle", v2, 0xff9ee8, 8);
    if (left > 0 && done > 0) {
      const pr = screenAt(p.x, p.y + AIMY[p.kind] + 1.2, p.z);
      if (pr && pr.visible) ui.floatText(done + " / " + max, pr.x, pr.y, "good");
    }
    if (p.kind === "mega") ui.boss.set(Math.max(0, left) / 6);
    void how;
  }
  function onShield(t) {
    if (quietSetup) { world.popDome(t.data.i, true); return; }
    const p = world.PLACES[t.data.i];
    world.popDome(p.i);
    S("domePop", panOf(p.x, p.z));
    A("glassShatter");
    FX("glassShards", p.x, p.y + 2.2, p.z, 0, 0, 70);
    v1.set(p.x, p.y + 2.6, p.z); FX("sparkle", v1, 0xbfefff, 20);
    cinema.shake(0.02, 0.4);
    call("DOME POPPED!", "now ZAP it! 6 zaps", "good");
    ui.boss.show(p.name, 1); ui.boss.set(Math.max(0, t.hp) / 6);
    hints.set(ctx.touch ? "Hold ZAP at the city! 6 zaps." : "Hold F (or click the city) to ZAP it! 6 zaps.", "Keep zapping the megacity. BURST again for 3 zaps at once!");
  }
  function onZapped(t) {
    if (!t || step !== "play" || !t.shield) return;
    world.domeFlash(t.data.i);
    if (clock - domeTipT > 3.5) {
      domeTipT = clock;
      call("THE DOME BLOCKS ZAPS!", ctx.touch ? "go close and tap BURST" : "go close and press R to BURST", "bad");
      hints.set(ctx.touch ? "Walk right up to the glass dome and tap the BURST button!" : "Walk right up to the glass dome and press R to BURST it open!", "A BURST pops the dome. Then ZAP the megacity.");
    }
  }
  function fmtPeople(n) {
    if (n >= 1e9) return (Math.floor(n / 1e8) / 10).toFixed(1) + " billion";
    return Math.max(1, Math.round(n / 1e6)) + " million";
  }
  function totalWeight() { let w = 0; for (const p of world.PLACES) w += WEIGHT[p.kind]; return w; }
  function paintMeter() {
    const n = tk.turned;
    ui.setExcitement(n / TOTAL, n >= TOTAL ? "8 billion people turned!" : fmtPeople(people) + " people turned");
    ui.setArmy(n, n === 1 ? "Place" : "Places");
  }
  function onTurned(t) {
    const p = world.PLACES[t.data.i];
    people += (8e9 * WEIGHT[p.kind]) / totalWeight();
    if (n8(people)) people = 8e9;
    world.turnPlace(p.i, quietSetup);
    growT[p.i] = quietSetup ? -1e9 : clock + 0.35;     // (after the kit's 0.6 s morph wave has started)
    jetsLeave(p.i);
    if (p.kind === "mega") { world.popDome(p.i, quietSetup); ui.boss.hide(); }
    lastTurned = p.i;
    const contDone = world.CONTS[p.cont].places.every((i) => T[i] && T[i].turned);
    if (contDone) world.fillCont(p.cont, quietSetup);
    if (quietSetup) return;
    hints.progressed();
    S("tinyCheer", panOf(p.x, p.z), p.kind === "town" ? 5 : 9);
    if (p.kind !== "town") A("crowd", "cheer", p.kind === "mega" ? 0.8 : 0.45, true);
    const share = fmtPeople((8e9 * WEIGHT[p.kind]) / totalWeight());
    if (contDone) {
      S("continent"); A("questDone");
      call(world.CONTS[p.cont].name + " IS PLATYPUS!", "the whole continent!", "good");
      cinema.shake(0.012, 0.5);
    } else call(p.name.toUpperCase() + "!", "+" + share + " platypusses", "good");
    // respawn here from now on (the turned stay turned)
    const a = Math.atan2(player.x - p.x, player.z - p.z), rr = p.col ? p.col.r + 1.4 : 2.6;
    const cx = p.x + Math.sin(a) * rr, cz = p.z + Math.cos(a) * rr;
    checkpoint.set("p" + p.i, { x: cx, z: cz, yaw: a + PI, label: p.name, silent: true, restore });
    paintMeter();
    refreshObjective(true);
  }
  function n8(v) { return v > 7.999e9; }

  // =====================================================================================================
  // the beats
  // =====================================================================================================
  function start() {
    const g = G.gen;
    cinema.titleCard({ kicker: "MINIGAME 2", title: meta.title }, () => { if (g === G.gen) startIntro(); });
  }
  function setupRun() {
    hardStop();
    toWorld();
    baseState();
  }
  function spawnYaw() { const p = world.PLACES[DEMO]; return Math.atan2(p.x - SPAWN.x, p.z - SPAWN.z); }
  function startIntro() {
    setupRun();
    step = "intro";
    player.teleport(SPAWN.x, SPAWN.z, spawnYaw());
    ui.showHud(true);
    paintMeter();
    const g = G.gen, D = demo, P0 = world.PLACES[DEMO];
    // over the platypus' right shoulder, looking at the town
    const yaw = spawnYaw(), bx = SPAWN.x - Math.sin(yaw) * 2.4 - Math.cos(yaw) * 1.1, bz = SPAWN.z - Math.cos(yaw) * 2.4 + Math.sin(yaw) * 1.1;
    const lx = SPAWN.x + Math.sin(yaw) * 4.5, lz = SPAWN.z + Math.cos(yaw) * 4.5;
    mus("flight", 0.35);
    cinema.play([
      { fade: "clear", dur: 0.8 },
      { shot: { pos: [-10, 34, -44], look: [0, 0, 0], fov: F(52), to: { pos: [4, 28, -36], look: [0, 0, 2] }, dur: 5.5, ease: "inOut" }, hold: false },
      { caption: "The army is all platypie now. Next... THE WHOLE WORLD!", who: "Wizard Wobble", dur: 3.2 },
      { caption: "Every glowing beam is a town or a city.", who: "Wizard Wobble", dur: 2.4 },
      { shot: { pos: [bx, 1.6, bz], look: [lx, 0.45, lz], fov: F(52), to: { pos: [bx + Math.sin(yaw) * 0.6, 1.5, bz + Math.cos(yaw) * 0.6] }, dur: 4.5, ease: "inOut" }, hold: false },
      { wait: 0.9 },
      { call: () => {
        if (!D || D.turned) return;
        if (platypus.fire) platypus.fire();
        v1.set(player.x, player.y + 0.35, player.z); v2.set(D.x, D.y + D.aimY, D.z);
        FX("tracer", v1, v2, 140, 0x8ff7ff); FX("sparkle", v2, 0x8ff7ff, 8); A("zapFire"); A("zapHit");
        tk.zap(D, 9);
      } },
      { wait: 1.6 },
      { caption: "ZAP! A whole town of platypusses! Now do it to EVERY town and city on Earth.", who: "Wizard Wobble", dur: 3.4 },
      { caption: "30 places. Follow the beams.", narr: true, dur: 2.2 },
    ], { skippable: true, onDone: () => { if (g === G.gen) { if (D && !D.turned) quietTurn(DEMO); startPlay(true); } } });
  }
  // after the intro the platypus faced the town the wizard had ALREADY turned: players walked straight to it and zapped
  // nothing. Turn round to the nearest place still to do (the camera cuts with it), so "forward" is the right way.
  function faceNext() {
    let best = null, bd = 1e9;
    for (const p of world.PLACES) { if (T[p.i].turned) continue; const d = Math.hypot(p.x - player.x, p.z - player.z); if (d < bd) { bd = d; best = p; } }
    if (best) player.teleport(player.x, player.z, Math.atan2(best.x - player.x, best.z - player.z));
  }
  function startPlay(face) {
    step = "play";
    if (face) faceNext();
    kit();
    checkpoint.set("start", { x: player.x, z: player.z, yaw: player.yaw, label: "Start", silent: true, restore });
    tk.guide(true);
    mus("flight", 0.45 + 0.5 * (tk.turned / TOTAL));
    paintMeter();
    refreshObjective(true);
    hints.set(ctx.touch ? "Follow the glowing beam to the next town. Hold the ZAP button near it!" : "Follow the glowing beam to the next town. Hold F (or click on it) to ZAP!",
      "Can't see one? Follow the arrow at the edge of the screen. You can wade through the sea!");
    ui.showHud(true);
    player.enabled = true;
    cinema.fade("clear", 0.6);
  }
  function kit() {
    health.enable({ max: 5, hearts: true, regen: 0.25, regenDelay: 5, label: "Health" });
    ab.buttons({ fireLabel: "Zap", screamLabel: "Burst" });
    tk.enable();
    ui.setAmmo("ammo", null);
  }
  function restore() {
    bombsOff();
    jetsLeave();
    netT = 0;
    return true;
  }
  // the objective: the count, and what to do at the nearest place (a dome needs a BURST first)
  let objNear = "";
  function refreshObjective(force) {
    if (step !== "play") return;
    const n = tk.turned;
    let near = "";
    let best = null, bd = 1e9;
    for (const p of world.PLACES) { if (T[p.i].turned) continue; const d = Math.hypot(player.x - p.x, player.z - p.z); if (d < bd) { bd = d; best = p; } }
    if (best && best.kind === "mega" && bd < 14) near = world.domeOn(best.i) ? "dome" : "mega";
    if (!force && near === objNear) return;
    objNear = near;
    let text;
    if (near === "dome") text = ctx.touch ? "BURST next to the dome to pop it!" : "Press R next to the dome to BURST it!";
    else if (near === "mega") text = "Now ZAP the megacity!";
    else text = "Zap every town and city on Earth!";
    const keys = ctx.touch ? "Hold ZAP · tap BURST" : "F / click: ZAP · R: BURST";
    hints.objective(near + n, text + " (places " + n + " / " + TOTAL + ")", keys);
  }

  // =====================================================================================================
  // the finale: the camera pulls up over a brown-and-cream planet
  // =====================================================================================================
  function startFinale() {
    if (step === "finale" || step === "done" || step === "boot") return;
    G.bump();
    step = "finale";
    player.enabled = false;
    tk.disable(); tk.guide(false);
    ui.boss.hide(); ui.setObjective(null); hints.clear(); ui.setPing(null);
    jetsLeave(); bombsOff();
    M("setIntensity", 1, 1);
    const g = G.gen;
    const a = ctx.camera.aspect || 1.78, k = clamp(1.7 / a, 1, 1.9);
    ctx.setEnv(Object.assign({}, world.env, { fog: [0xb6e2ff, 140 * k, 360 * k], far: 500 * k }), 1.5);
    const px = player.x, pz = player.z;
    cinema.play([
      { wait: 0.3 },
      { call: () => { for (let c = 0; c < world.CONTS.length; c++) world.fillCont(c); tk.platypie.cheer(9); } },
      { shot: { pos: [px - 3, 4, pz - 6], look: [px, 0.6, pz], fov: F(55), to: { pos: [0, 70 * k, -40 * k], look: [0, 0, 0] }, dur: 6.5, ease: "inOut" }, hold: false },
      { fade: "clear", dur: 0.5 },
      { wait: 2.6 },
      { call: () => { world.fillAll(1); S("continent"); A("tribeCheer", 1); A("crowd", "cheer", 1, false); if (platypus.cheer) platypus.cheer(); } },
      { caption: "Look at it. A whole planet of platypusses.", who: "Wizard Wobble", dur: 3.4 },
      { caption: "8 billion people. All platypus.", narr: true, dur: 2.4 },
    ], { skippable: true, onDone: () => { if (g === G.gen) finishFinale(); } });
  }
  function finishFinale() {
    if (finaleDone) return;
    finaleDone = true;
    win();
  }

  // =====================================================================================================
  // per frame
  // =====================================================================================================
  function mus(state, intensity) {
    if (musState !== state) { musState = state; M("play", state, { at: "bar", intensity }); }
    else if (intensity !== undefined) M("setIntensity", intensity, 1.2);
  }
  function updatePlay(dt) {
    // wading is 20 % slower
    player.maxSpeed = player.inWater ? 4 : 5;
    // which continent are you on (a banner the first time you walk onto a new one)
    contT -= dt;
    if (contT <= 0) {
      contT = 0.4;
      const c = world.contAt(player.x, player.z);
      // (never on top of a "CHILLY CITY!" call: the two big texts sat on each other - wait until it has gone)
      if (c >= 0 && c !== curCont && clock >= quietUntil) {
        curCont = c;
        if (c !== seenCont) {
          seenCont = c;
          const left = world.CONTS[c].places.filter((i) => !T[i].turned).length;
          const sub = left ? left + (left === 1 ? " place" : " places") + " to zap here" : "all platypus already!";
          // (a phone in portrait: the big banner would sit on the meter; the quick call instead)
          if ((ctx.camera.aspect || 1.78) < 1) call(world.CONTS[c].name, sub, "good");
          else { ui.banner(world.CONTS[c].name, sub, 2.2); banner = { t: clock + 2.2, a: world.CONTS[c].name, b: sub }; }
        }
      }
      refreshObjective(false);
      // tiny people see you coming
      for (const p of world.PLACES) {
        if (eeked[p.i] || T[p.i].turned || p.kind === "town") continue;
        if (Math.hypot(player.x - p.x, player.z - p.z) > p.r + 6) continue;
        eeked[p.i] = true;
        S("eek", panOf(p.x, p.z));
        A("crowd", "gasp", 0.3, true);
        const pr = screenAt(p.x, p.y + AIMY[p.kind] + 1.6, p.z);
        if (pr && pr.visible) ui.floatText("EEK! A GIANT PLATYPUS!", pr.x, pr.y);
      }
    }
    // the cyan glow round the zapping platypus
    glowT -= dt;
    if (glowT <= 0) { glowT = 0.32; v1.set(player.x + (Math.random() - 0.5) * 0.5, player.y + 0.25 + Math.random() * 0.3, player.z + (Math.random() - 0.5) * 0.5); FX("sparkle", v1, 0x8ff7ff, 2); }
    musT -= dt;
    if (musT <= 0) { musT = 1; mus("flight", 0.45 + 0.5 * (tk.turned / TOTAL)); }
  }
  function update(dt, time) {
    if (step === "boot" || step === "done") return;
    clock += dt;
    hints.tick(dt);
    const playing = step === "play" && !cinema.playing && !checkpoint.respawning && player.enabled;
    updateJets(dt, playing);
    updateBombs(dt);
    updatePawns();
    tk.update(dt, time);
    if (playing) updatePlay(dt);
    if (audio && audio.setEar) audio.setEar(player.x, player.z, cam.yaw);
  }
  function onAction(name) { void name; return false; }

  // =====================================================================================================
  // level interface
  // =====================================================================================================
  function enter() {
    saved = { wantDist: cam.wantDist, pitch: cam.pitch, maxDist: cam.maxDist };
    hardStop();
    toWorld();
    baseState();
    try { ctx.renderer.compile(ctx.scene, ctx.camera); } catch (e) { /* compiled on first sight instead */ }
    step = "intro";
  }
  function exit() {
    hardStop();
    step = "boot";
    try { tk.reset(); } catch (e) { /* fine */ }
    try { world.reset(); } catch (e) { /* fine */ }
    if (saved) { cam.wantDist = saved.wantDist; cam.pitch = saved.pitch; cam.maxDist = saved.maxDist; }
    player.maxSpeed = 3.4;
    for (const o of [root, tk.group]) if (o.parent) o.parent.remove(o);
    A("stopAll");
    if (ctx.world === world) ctx.setWorld(null);
    FX("setGround", null, null);
    hints.clear();
    musState = "";
  }
  function win() {
    if (step === "done" || step === "boot") return;
    hardStop();
    step = "done";
    M("stop", 2.5);
    for (let c = 0; c < world.CONTS.length; c++) world.fillCont(c, true);
    world.fillAll(1);
    // behind the card: the platypus planet from high up (not the ground under the platypus the reset cut back to)
    const k = clamp(1.7 / (ctx.camera.aspect || 1.78), 1, 1.9);
    ctx.setEnv(Object.assign({}, world.env, { fog: [0xb6e2ff, 140 * k, 360 * k], far: 500 * k }), 0);
    cinema.shot({ pos: [0, 70 * k, -40 * k], look: [0, 0, 0], fov: F(55), dur: 0 });
    cinema.endCard("THE WHOLE WORLD IS PLATYPUSSES.", { hold: 3, sub: "MINIGAME 2 COMPLETE" }, () => ctx.complete());
  }
  function turnAllBut(keep) {
    for (const p of world.PLACES) if (keep.indexOf(p.i) < 0 && !T[p.i].turned) quietTurn(p.i);
  }
  function placeNear(i, dist, fromX, fromZ) {
    const p = world.PLACES[i];
    const a = Math.atan2(fromX - p.x, fromZ - p.z), r = dist;
    const x = p.x + Math.sin(a) * r, z = p.z + Math.cos(a) * r;
    player.teleport(x, z, a + PI);
  }
  function skipTo(name) {
    if (step === "boot" || STEPS.indexOf(name) < 0) return false;
    switch (name) {
      case "intro": startIntro(); break;
      case "play": setupRun(); quietTurn(DEMO); player.teleport(SPAWN.x, SPAWN.z, spawnYaw()); startPlay(true); break;
      case "city": {
        // Meadowia's towns are done; Big Meadow City (and its jet) is next
        setupRun(); for (const i of [0, 1, 2]) quietTurn(i);
        placeNear(3, 7.5, 1, -9); startPlay(); break;
      }
      case "mega": {
        // Meadowia and the rest of Frostia are done: MEGA BRRRLIN under its dome
        setupRun(); for (const i of [0, 1, 2, 3, 4, 5, 6, 7, 8]) quietTurn(i);
        placeNear(9, 7.5, -11, 14); startPlay(); break;
      }
      case "last": {
        setupRun(); turnAllBut([27]);
        placeNear(27, 7, 54, 13); startPlay(); break;
      }
      case "finale": setupRun(); turnAllBut([]); step = "play"; player.teleport(SPAWN.x, SPAWN.z, spawnYaw()); startFinale(); break;
      default: win();
    }
    return true;
  }
  return {
    build, enter, start, update, exit, onAction, skipTo, win, STEPS,
    state() {
      const alive = [];
      if (world) for (const p of world.PLACES) { const t = T[p.i]; if (t && !t.turned) alive.push({ i: p.i, kind: p.kind, name: p.name, x: p.x, y: Math.round(p.y * 100) / 100, z: p.z, hp: t.hp, shield: !!t.shield, cont: p.cont, r: p.col ? p.col.r : 0 }); }
      const ks = tk ? tk.state() : null;
      let nj = 0, nb = 0;
      for (const j of jets) if (j.on) nj++;
      for (const b of bombs) if (b.on) nb++;
      return {
        step, turned: ks ? ks.turned : 0, total: TOTAL, burstReady: ks ? ks.burstReady : false, alive,
        people: Math.round(people), cont: world ? world.contAt(player.x, player.z) : -1, lastTurned,
        hp: health.on ? Math.round(health.hp * 10) / 10 : 0, tries: checkpoint.tries || 0, deaths: checkpoint.deaths || 0, cp: checkpoint.id,
        jets: nj, bombs: nb, netted: netT > 0, objective: hints.key || "", wading: !!player.inWater, maxSpeed: player.maxSpeed,
      };
    },
  };
}
