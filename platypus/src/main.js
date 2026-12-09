// main.js - the engine: renderer, scene, lights, loop, follow camera, input, player physics,
// and the LEVEL MANAGER (level select -> level -> back to the level select). Levels are modules in
// src/levels/ that receive the `ctx` object built here. The contract is written down in LEVELS.md.
import * as THREE from "../vendor/three.module.js";
import { createPlatypus } from "./platypus.js";
import { createAudio } from "./audio.js";
import { createFx } from "./fx.js";
import { createUI } from "./ui.js";
import { createCinema } from "./cinema.js";
import { createProgress, LEVEL_COUNT, ITEMS as PITEMS, A2_FIRST, isA2 } from "./progress.js";
import { extendUI } from "./hud.js";
import { createServices } from "./services.js";
import { createMusic } from "./music.js";
import { createRunTimer, formatMs } from "./runtimer.js";
import { createOnline } from "./online.js";
import { checkName, nameHint, randomName } from "./names.js";
import { extendMenu } from "./ui.js";
import { createSaveStore } from "./save.js";
import { installSaveUI } from "./saveui.js";
import { installInvUI } from "./invui.js";
import { installArenaUI } from "./arenaui.js";
// ARENA.md (the INVENTORY, the COSMETICS and the ARENA): the other owners' modules are loaded without static imports,
// so a build without one of them still boots exactly as before (the inventory / arena then stay plain or hidden)
const [CD, AM, TF, AC, COSM] = await Promise.all([
  import("./cosmetics-data.js"), import("./arena-moves.js"), import("./textfilter.js"), import("./arena-config.js"), import("./cosmetics.js"),
].map((p) => p.catch(() => null)));

const LOADERS = [
  () => import("./levels/level1.js"),
  () => import("./levels/level2.js"),
  () => import("./levels/level3.js"),
  () => import("./levels/level4.js"),
  () => import("./levels/level5.js"),
  () => import("./levels/level6.js"),
  () => import("./levels/level7.js"),
  () => import("./levels/level8.js"),
  () => import("./levels/level9.js"),
  () => import("./levels/level10.js"),
  () => import("./levels/level11.js"),
  () => import("./levels/level12.js"),
  () => import("./levels/level13.js"),
  () => import("./levels/level14.js"),
  () => import("./levels/level15.js"),
  () => import("./levels/level16.js"),
  () => import("./levels/level17.js"),
  // AREA 2 (STORY7.md / AREA2.md): the new platypus's story; n 18-20 are shown as "AREA 2 · LEVEL 1-3"
  () => import("./levels/level18.js"),
  () => import("./levels/level19.js"),
  () => import("./levels/level20.js"),
];
// MINIGAMES.md A4: the ten minigames (src/minigames/mgN.js, the level contract). A minigame runs under the id
// MG_BASE + m (activeN, the run timer, the result board), so nothing indexed by a level number ever sees it.
const MG_LOADERS = [
  () => import("./minigames/mg1.js"),
  () => import("./minigames/mg2.js"),
  () => import("./minigames/mg3.js"),
  () => import("./minigames/mg4.js"),
  () => import("./minigames/mg5.js"),
  () => import("./minigames/mg6.js"),
  () => import("./minigames/mg7.js"),
  () => import("./minigames/mg8.js"),
  () => import("./minigames/mg9.js"),
  () => import("./minigames/mg10.js"),
];
const MG_BASE = 100, MG_COUNT = MG_LOADERS.length;
// TEST ONLY (tools/playtest-mgengine.cjs): __platy.mg.useStubs() swaps every minigame for the mgstub.js stand-in
// (E = WIN) so the engine loop can be tested without playing the real games. Never on platyfy.com.
const MG_STUB_BOARD = ["time", "time", "time", "time", "time", "coins", "coins", "coins", "smacked", "plants"];
let mgUseStubs = false;
const mgLoad = (m) => (mgUseStubs
  ? import("./minigames/mgstub.js").then((S) => { const meta = { n: m, title: "TEST MINIGAME " + m, kicker: "MINIGAME " + m, board: MG_STUB_BOARD[m - 1] }; return { meta, createLevel: (c) => S.createMgStub(c, meta) }; })
  : MG_LOADERS[m - 1]());
// bounded (ARENA.md A3): the arena's id 200 is NOT a minigame (no pause on blur, no minigame board / leave text)
const isMg = (id) => id > MG_BASE && id <= MG_BASE + MG_COUNT;
// THE ARENA (ARENA.md A3): one more launch id; every launch / isMg branch tests isArena(id) FIRST
const ARENA_ID = 200, isArena = (id) => id === ARENA_ID;
const ARENA_LOADER = () => import("./levels/arena.js");

const TAU = Math.PI * 2;
const wrap = (a) => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// the save (src/save.js): redundant copies merged on load, a cloud backup, a save code. Progress and the online
// identity (name, token, platyfy id) all live in it.
const save = createSaveStore();
const progress = createProgress(save);
const online = createOnline({ store: save });
// plain-http platyfy.com is another origin with its own storage: move to https and carry the save along in the hash
if (location.protocol === "http:" && /(^|\.)platyfy\.com$/.test(location.hostname)) {
  try { location.replace("https://" + location.host + location.pathname + location.search + save.carryOut()); } catch (e) { /* stay */ }
}
const runTimer = createRunTimer();
let menuClick = null; // the UI click sound, once the audio exists
const ui = extendMenu(extendUI(createUI()), { progress, online, checkName, nameHint, randomName, formatMs, click() { if (menuClick) menuClick(); } });
const sui = installSaveUI(ui, { save, progress, online, click() { if (menuClick) menuClick(); } });
// the inventory (invui.js) and the arena screens (arenaui.js); boot() fills the hooks (wardrobe, dressing, arena)
const hooks = { cos: null, open: null, equip: null, turn: null, arena: null, nameOf: null };
const inv = installInvUI(ui, {
  // without cosmetics-data.js the inventory still lists what you earned (plain names, no hints)
  progress, data: CD || { ITEMS: PITEMS.map((x) => Object.assign({ name: x.id, hint: "", desc: "" }, x)), itemById: (id) => PITEMS.find((x) => x.id === id) || null }, moves: AM, tf: TF, getCos: () => (hooks.cos ? hooks.cos() : null), name: () => online.name || "",
  arenaOn: () => !AC || AC.ARENA_ON !== false, click() { if (menuClick) menuClick(); },
  onOpen(open, where) { if (hooks.open) hooks.open(open, where); }, onEquip(slot, id) { if (hooks.equip) hooks.equip(slot, id); },
  onTurn(dx) { if (hooks.turn) hooks.turn(dx); }, onArena() { if (hooks.arena) hooks.arena(); }, nameOf: (pid) => (hooks.nameOf ? hooks.nameOf(pid) : ""),
});
const aui = installArenaUI(ui, { progress, tf: TF, inv, click() { if (menuClick) menuClick(); }, touch: () => !!ui.touch });
const showMenuInv = ui.showMenu;
ui.showMenu = (p, o) => { showMenuInv(p, o); inv.refresh(); };
const canvas = document.getElementById("scene");
const coarse = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
if (coarse) ui.enableTouch();
ui.showMenu(progress);

function boot() {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: (window.devicePixelRatio || 1) < 1.5, powerPreference: "high-performance", stencil: false });
  } catch (e) {
    ui.fatal("This game needs WebGL, and your browser could not start it.");
    return;
  }
  // pixel ratio is stepped down at runtime if the GPU cannot hold the frame rate (see frame())
  let pr = Math.min(window.devicePixelRatio || 1, 1.5);
  let slowT = 0, blindT = 0;
  renderer.setPixelRatio(pr);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.setClearColor(0xffffff, 1);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xffffff);
  scene.fog = new THREE.Fog(0xffffff, 11, 23.5);

  const camera = new THREE.PerspectiveCamera(52, window.innerWidth / window.innerHeight, 0.1, 60);
  camera.position.set(0, 2, -5);
  // portrait phones: widen the vertical field of view so the action stays in frame
  let baseFov = 52;
  const camCtl = { taken: false, blend: 0, blendDur: 0, pos: new THREE.Vector3(), quat: new THREE.Quaternion(), fov: 52 };
  function fitFov() {
    const a = window.innerWidth / window.innerHeight;
    baseFov = a < 1 ? Math.min(72, 52 + (1 - a) * 36) : 52;
    camera.aspect = a;
    if (!camCtl.taken) camera.fov = baseFov;
    camera.updateProjectionMatrix();
  }
  fitFov();

  // ---- lights: exactly one hemisphere + one shadow-casting sun, always. Worlds restyle them through an env. ----
  const hemi = new THREE.HemisphereLight(0xffffff, 0xd6daf0, 1.55);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfffaf2, 1.9);
  const SUN_DIR = new THREE.Vector3(-0.52, 0.72, -0.46).normalize();
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  const SH = 10;
  sun.shadow.camera.left = -SH; sun.shadow.camera.right = SH; sun.shadow.camera.top = SH; sun.shadow.camera.bottom = -SH;
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 50;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.035;
  sun.shadow.radius = 3;
  scene.add(sun, sun.target);
  // light-space basis for texel snapping (keeps the shadow edge from swimming as it follows)
  const UP = new THREE.Vector3(0, 1, 0);
  const lRight = new THREE.Vector3(), lUp = new THREE.Vector3();
  const TEXEL = (SH * 2) / 1024;
  const vT = new THREE.Vector3();
  function sunBasis() {
    lRight.crossVectors(UP, SUN_DIR).normalize();
    lUp.crossVectors(SUN_DIR, lRight).normalize();
  }
  sunBasis();
  function followSun(x, y, z) {
    vT.set(x, 0, z);
    const r = Math.round(vT.dot(lRight) / TEXEL) * TEXEL;
    const u = Math.round(vT.dot(lUp) / TEXEL) * TEXEL;
    const d = vT.dot(SUN_DIR);
    sun.target.position.set(0, 0, 0).addScaledVector(lRight, r).addScaledVector(lUp, u).addScaledVector(SUN_DIR, d);
    sun.position.copy(sun.target.position).addScaledVector(SUN_DIR, 25);
    sun.target.updateMatrixWorld();
  }

  // ---- shared actors and services (exist for every level) ----
  const platypus = createPlatypus(THREE);
  platypus.group.rotation.order = "YXZ";
  platypus.group.visible = false;
  scene.add(platypus.group);
  const fx = createFx(THREE);
  scene.add(fx.group);
  fx.setSun(SUN_DIR.x, SUN_DIR.y, SUN_DIR.z);
  const audio = createAudio();
  const music = createMusic(audio);

  // ---- environment (background, fog, light colours): set per world, blendable for time-of-day ----
  const ENV_DEFAULT = { background: 0xffffff, fog: [0xffffff, 11, 23.5], hemi: [0xffffff, 0xd6daf0, 1.55], sun: [0xfffaf2, 1.9], sunDir: [-0.52, 0.72, -0.46], far: 60, dark: false };
  const mkEnv = () => ({ bg: new THREE.Color(), fog: new THREE.Color(), near: 0, far: 0, sky: new THREE.Color(), ground: new THREE.Color(), hemi: 0, sunC: new THREE.Color(), sun: 0, dir: new THREE.Vector3(), camFar: 60 });
  const envA = mkEnv(), envB = mkEnv(), envC = mkEnv();
  let envT = 1, envDur = 0;
  function readEnv(e, o) {
    const d = ENV_DEFAULT;
    o.bg.set(e.background !== undefined ? e.background : d.background);
    const f = e.fog || d.fog, h = e.hemi || d.hemi, s = e.sun || d.sun, sd = e.sunDir || d.sunDir;
    o.fog.set(f[0]); o.near = f[1]; o.far = f[2];
    o.sky.set(h[0]); o.ground.set(h[1]); o.hemi = h[2];
    o.sunC.set(s[0]); o.sun = s[1];
    o.dir.set(sd[0], sd[1], sd[2]).normalize();
    o.camFar = e.far || d.far;
  }
  function applyEnv(o) {
    scene.background.copy(o.bg);
    scene.fog.color.copy(o.fog); scene.fog.near = o.near; scene.fog.far = o.far;
    hemi.color.copy(o.sky); hemi.groundColor.copy(o.ground); hemi.intensity = o.hemi;
    sun.color.copy(o.sunC); sun.intensity = o.sun;
    if (SUN_DIR.distanceToSquared(o.dir) > 1e-8) { SUN_DIR.copy(o.dir); sunBasis(); fx.setSun(SUN_DIR.x, SUN_DIR.y, SUN_DIR.z); }
    if (camera.far !== o.camFar) { camera.far = o.camFar; camera.updateProjectionMatrix(); }
    if (world && world.onEnv) world.onEnv(o);
  }
  // env: { background, fog: [color, near, far], hemi: [sky, ground, intensity], sun: [color, intensity], sunDir: [x,y,z], far, dark }
  // (every field optional; missing fields mean level 1's white studio). seconds > 0 blends from the current look.
  function setEnv(env, seconds) {
    env = env || ENV_DEFAULT;
    envA.bg.copy(envC.bg); envA.fog.copy(envC.fog); envA.near = envC.near; envA.far = envC.far; envA.sky.copy(envC.sky); envA.ground.copy(envC.ground);
    envA.hemi = envC.hemi; envA.sunC.copy(envC.sunC); envA.sun = envC.sun; envA.dir.copy(envC.dir); envA.camFar = envC.camFar;
    readEnv(env, envB);
    ui.setDark(!!env.dark);
    if (seconds > 0) { envT = 0; envDur = seconds; envC.camFar = Math.max(envA.camFar, envB.camFar); }
    else { envT = 1; readEnv(env, envC); applyEnv(envC); }
  }
  function blendEnv(dt) {
    if (envT >= 1) return;
    envT = Math.min(1, envT + dt / envDur);
    const k = envT * envT * (3 - 2 * envT), a = envA, b = envB, c = envC;
    c.bg.copy(a.bg).lerp(b.bg, k); c.fog.copy(a.fog).lerp(b.fog, k); c.near = a.near + (b.near - a.near) * k; c.far = a.far + (b.far - a.far) * k;
    c.sky.copy(a.sky).lerp(b.sky, k); c.ground.copy(a.ground).lerp(b.ground, k); c.hemi = a.hemi + (b.hemi - a.hemi) * k;
    c.sunC.copy(a.sunC).lerp(b.sunC, k); c.sun = a.sun + (b.sun - a.sun) * k;
    c.dir.copy(a.dir).lerp(b.dir, k).normalize();
    if (envT >= 1) c.camFar = b.camFar;
    applyEnv(c);
  }
  readEnv(ENV_DEFAULT, envC);

  // ---- the active world ----
  let world = null;
  function warm() {
    const vis = [];
    scene.traverse((o) => { vis.push(o, o.visible); o.visible = true; });
    const undo = world && world.warm ? world.warm() : null;
    followSun(0, 0, 0);
    try { renderer.compile(scene, camera); renderer.render(scene, camera); } catch (e) { console.warn(e); }
    if (undo) undo();
    for (let i = 0; i < vis.length; i += 2) vis[i].visible = vis[i + 1];
    fx.clear(false);
  }
  // Makes `w` the one world in the scene (null = none). Applies w.env, and compiles its shaders the first time.
  function setWorld(w) {
    if (w === world) return;
    if (world) { scene.remove(world.group); if (world.onLeave) world.onLeave(); }
    world = w || null;
    if (!world) return;
    scene.add(world.group);
    setEnv(world.env || null, 0);
    if (!world.warmed) { world.warmed = true; warm(); }
    if (world.onEnter) world.onEnter();
  }

  // ---- player ----
  const cam = { yaw: 0, pitch: 0.42, dist: 9, wantDist: 3.7, tx: 0, ty: 0.4, tz: 0, manualT: 0, minDist: 2.2, maxDist: 6.5 };
  function floorAt(x, z) {
    if (!world) return 0;
    let h = world.heightAt(x, z);
    // (LEVELS4.md A6) a world over the void may answer a large negative number; never -Infinity or NaN
    if (world.fallOff && !(h > -1000)) h = -1000;
    if (!world.waterAt) return h;
    const w = world.waterAt(x, z) - 0.1; // paddle with the back out of the water
    return w > h ? w : h;
  }
  const auto = { on: false, x: 0, z: 0, speed: 1, then: null, face: null };
  // A6: world.killY fires world.onFall() once until the next teleport; coyote time after walking off a ledge
  let fallArmed = true, coyoteT = 0;
  const carry = { dx: 0, dy: 0, dz: 0 };
  const player = {
    x: 0, y: 0, z: 0, yaw: 0, vy: 0, grounded: true, speed: 0, maxSpeed: 3.0, turn: 0, moving: false,
    lock: 0, face: null, kx: 0, kz: 0, invuln: 0, enabled: false, inWater: false, pitch: 0, roll: 0, airT: 0,
    hidden: false, scripted: false, flicker: false, canJump: true, canDive: true, swimming: false, diving: false, diveDepth: 0, carrying: false,
    // LEVELS4.md A6 opt-ins (reset by resetPlayer; the defaults are the old constants): jump speed, gravity, the
    // knock-back damping while airborne
    jumpV: 6.0, gravity: 17, kDampAir: 7,
    teleport(x, z, yaw) {
      this.x = x; this.z = z; if (yaw !== undefined) this.yaw = yaw;
      fallArmed = true; coyoteT = 0;
      this.vy = 0; this.grounded = true; this.speed = 0; this.kx = this.kz = 0; this.lock = 0;
      this.swimming = this.diving = false; auto.on = false;
      this.y = floorAt(x, z);
      cam.tx = x; cam.ty = this.y + 0.4; cam.tz = z; cam.yaw = this.yaw; cam.dist = cam.wantDist + 1.2;
      platypus.group.position.set(x, this.y, z);
      platypus.group.rotation.set(0, this.yaw, 0);
    },
    // walk by itself to a point (cutscenes, "come here" beats). o: { speed: 0..1 fraction of maxSpeed (0.7), then(), face: yaw at the end }
    walkTo(x, z, o) {
      auto.on = true; auto.x = x; auto.z = z;
      auto.speed = o && o.speed !== undefined ? o.speed : 0.7;
      auto.then = (o && o.then) || null;
      auto.face = o && o.face !== undefined ? o.face : null;
    },
    stop() { auto.on = false; this.speed = 0; },
    get walking() { return auto.on; },
  };
  function resetPlayer() {
    player.maxSpeed = 3; player.enabled = false; player.lock = 0; player.face = null; player.invuln = 0; player.kx = player.kz = 0;
    player.hidden = player.scripted = player.flicker = player.carrying = false; player.canJump = player.canDive = true;
    player.swimming = player.diving = player.inWater = false; player.pitch = player.roll = 0; player.vy = 0; player.grounded = true; player.speed = 0;
    player.jumpV = 6.0; player.gravity = 17; player.kDampAir = 7; fallArmed = true; coyoteT = 0;
    auto.on = false;
    cam.yaw = 0; cam.pitch = 0.42; cam.wantDist = 3.7; cam.dist = 9; cam.manualT = 0; cam.minDist = 2.2; cam.maxDist = 6.5;
  }

  // ---- time ----
  const time = { scale: 1, now: 0, real: 0, dt: 0, rawDt: 0 };
  let tsTo = 1, tsRate = 0;
  function setTimeScale(s, ramp) {
    tsTo = clamp(s, 0, 2);
    if (ramp > 0) tsRate = Math.abs(tsTo - time.scale) / ramp; else { time.scale = tsTo; tsRate = 0; }
  }
  const timers = [];
  let timerGen = 0;
  function after(t, fn) { timers.push({ t, fn, gen: timerGen }); }

  // ---- level manager state ----
  let mode = "menu"; // "menu" | "loading" | "level" | "leaving"
  let running = false; // world simulated + rendered
  let active = null, activeN = 0;
  const levels = new Array(LEVEL_COUNT).fill(null);
  const mods = new Array(LEVEL_COUNT).fill(null);
  const mgLevels = new Array(MG_COUNT).fill(null);
  const mgMods = new Array(MG_COUNT).fill(null);
  let mgScore = null; // the run's board value for M6-M10 (ctx.mg.setScore)
  let pointerMode = null; // ctx.setPointerMode: "tap" | "build" | null
  const bTap = { on: false, id: -1, x: 0, y: 0, t: 0, touch: false }; // "build": a press that may become a tap
  let arenaLevel = null, arenaMod = null, arenaSecs0 = 0;
  const sharedPool = Object.create(null);
  let muted = false;
  let sinceEnter = 0;

  // ---- camera ownership ----
  const rig = {
    take() { camCtl.taken = true; camCtl.blend = 0; },
    release(blend) {
      if (!camCtl.taken) return;
      camCtl.taken = false;
      camCtl.blendDur = blend || 0;
      camCtl.blend = blend > 0 ? 1 : 0;
      camCtl.pos.copy(camera.position); camCtl.quat.copy(camera.quaternion); camCtl.fov = camera.fov;
      if (!(blend > 0) && camera.fov !== baseFov) { camera.fov = baseFov; camera.updateProjectionMatrix(); }
    },
  };
  let hudBeforeCine = false;
  const cinema = createCinema(THREE, {
    camera, canvas, rig, audio, setTimeScale,
    onPlaying(on) {
      if (on) { hudBeforeCine = ui.el.hud.classList.contains("on"); ui.showHud(false); }
      else if (hudBeforeCine && mode === "level") ui.showHud(true);
    },
  });

  // ---- footsteps ----
  platypus.onFootstep = (i, lx, lz, strength) => {
    if (!world || !world.onFootstep || player.scripted) return;
    const s = Math.sin(player.yaw), c = Math.cos(player.yaw);
    const wx = player.x + lx * c + lz * s;
    const wz = player.z - lx * s + lz * c;
    // pan: the foot's offset along the camera's right vector
    const pan = clamp(((wx - cam.tx) * -Math.cos(cam.yaw) + (wz - cam.tz) * Math.sin(cam.yaw)) * 1.6, -1, 1);
    world.onFootstep(wx, wz, strength, i, player.inWater, pan);
  };

  // ---- picking (clickable world objects) ----
  const picks = [];
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const hits = [];
  let hoverPick = null, pickDirty = false, mouseX = 0, mouseY = 0;
  // touch: skip handles whose active() says the click would do nothing (so the touch can start the stick)
  function pickAt(cx, cy, touch) {
    if (!picks.length || !running) return null;
    ndc.set((cx / window.innerWidth) * 2 - 1, -(cy / window.innerHeight) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    let best = null, bd = Infinity;
    for (let i = 0; i < picks.length; i++) {
      const p = picks[i];
      if (!p.enabled || !p.object.visible) continue;
      if (touch && p.active && !p.active()) continue;
      hits.length = 0;
      raycaster.intersectObject(p.object, true, hits);
      if (hits.length && hits[0].distance < bd && hits[0].distance <= p.maxDist) { bd = hits[0].distance; best = p; }
    }
    hits.length = 0;
    return best;
  }
  function setHover(p) {
    if (p === hoverPick) return;
    if (hoverPick && hoverPick.onHover) hoverPick.onHover(false);
    hoverPick = p;
    document.body.classList.toggle("pickhover", !!p);
    if (p && p.onHover) p.onHover(true);
  }
  const pick = {
    // object: any Object3D (its meshes are ray-tested, so prefer one simple proxy mesh).
    // o: { onClick(handle), onHover(bool), maxDist: metres from the camera (default 60),
    //   active(): optional; on touch the handle is ignored while it returns false (the touch moves the stick instead) }
    // returns a handle: { object, enabled, remove() }
    add(object, o) {
      const h = { object, enabled: true, onClick: (o && o.onClick) || null, onHover: (o && o.onHover) || null, maxDist: (o && o.maxDist) || 60, active: (o && o.active) || null,
        remove() { const i = picks.indexOf(h); if (i >= 0) picks.splice(i, 1); if (hoverPick === h) setHover(null); } };
      picks.push(h);
      return h;
    },
    clear() { picks.length = 0; setHover(null); },
    // the handle under a screen point (CSS pixels), or null
    at: pickAt,
  };

  // ---- world -> screen ----
  const vP = new THREE.Vector3();
  // out: { x, y (CSS pixels), visible }. v: Vector3 or Object3D (world position; yOff added)
  function project(v, out, yOff) {
    if (v.isObject3D) v.getWorldPosition(vP); else vP.copy(v);
    vP.y += yOff || 0;
    vP.project(camera);
    out.x = (vP.x * 0.5 + 0.5) * window.innerWidth;
    out.y = (-vP.y * 0.5 + 0.5) * window.innerHeight;
    out.visible = vP.z < 1 && vP.x > -1.1 && vP.x < 1.1 && vP.y > -1.1 && vP.y < 1.2;
    return out;
  }
  let speaker = null, speakerH = 2.12;
  const spOut = { x: 0, y: 0, visible: false };

  // ---- the context handed to every level ----
  const colliders = [];
  const ctx = {
    THREE, renderer, scene, camera, canvas,
    platypus, player, cam, audio, fx, ui, cinema, progress, time, pick, colliders,
    setWorld, setEnv, setTimeScale, after, project,
    get world() { return world; },
    get touch() { return ui.touch; },
    floorAt,
    takeCamera() { rig.take(); },
    releaseCamera(blend) { rig.release(blend === undefined ? 0.8 : blend); },
    // whose head the speech bubble points at (null = pinned at the top of the screen)
    setSpeaker(obj, height) { speaker = obj || null; speakerH = height === undefined ? 2.12 : height; },
    // one shared instance per key across all levels (the wizard, the zoo world, the friend...)
    shared(key, make) { return key in sharedPool ? sharedPool[key] : (sharedPool[key] = make()); },
    clearTimers() { timerGen++; timers.length = 0; },
    // the level was beaten: save progress, fade out, back to the level select (which plays the unlock animation)
    // (the arena cannot be won: a no-op there)
    complete() { if (isArena(activeN)) { console.warn("ctx.complete() in the arena does nothing (it cannot be won)"); return; } leave(true); },
    // leave without beating it
    quit() { leave(false); },
    // camera-relative bearing of a world point for ui.setPing: 0 = ahead of the camera, + = to the right, PI = behind
    bearing(x, z) { return wrap(cam.yaw - Math.atan2(x - player.x, z - player.z)); },
    music,
    // the speedrun clock (src/runtimer.js) and the online services (src/online.js); see LEVELS3.md A2 / A4
    runTimer, online,
    // options the level was started with: { hard } (Level 4 hard mode); minigames: { mg: m, cont: null | { wave } }
    // the arena: { room, relay, mapNs, practice } (test overrides only, ARENA.md A8.1; all undefined in normal play)
    levelOpts: { hard: false, mg: 0, cont: null, arena: null },
    input: {
      // is this action's key / button down right now ("jump", "interact", "primary", "secondary", "tailSlap", "hold", "trick1".."trick4")
      held: (name) => !!held[name],
      // raw move input, -1..1 (keys + touch stick): x = right, y = forward. Readable even while player.enabled is false.
      get x() { return clamp((keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + inp.sx, -1, 1); },
      get y() { return clamp((keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) + inp.sy, -1, 1); },
    },
  };

  // ---- MINIGAMES.md A4: ctx additions (all inert in a story level) ----
  ctx.mg = {
    get n() { return isMg(activeN) ? activeN - MG_BASE : 0; },
    armory: progress.mg.armory,
    // the run's board value for M6-M10 (coins / smacked / plants): call BEFORE the end card
    setScore(v) { if (!isMg(activeN)) return; v = Math.max(0, Math.round(+v || 0)); mgScore = v; },
    get score() { return mgScore; },
    get best() { return isMg(activeN) ? progress.mg.best(activeN - MG_BASE) : 0; },
    // after a game over: the clock back to 0 and a fresh online run (the level resets itself)
    retry() {
      if (!isMg(activeN) || mode !== "level") return;
      const m = activeN - MG_BASE;
      if (runTimer.running) runTimer.restart();
      mgScore = null;
      online.startMg(m);
    },
  };
  // "tap": every pointerdown on the canvas goes to active.onTap(x, y, pointerType) and nothing else (M9, M10)
  // "build" (ARENA.md A3, the arena's build mode): the stick, the orbit and the wheel work as normal, but a left click
  // that moved < 6 px (mouse) or a touch right of the stick that lifts within 300 ms having moved < 12 px is
  // active.onTap(x, y, kind) and NOT primary; the mouse cursor goes to active.onPointerMove(x, y)
  ctx.setPointerMode = (m) => {
    pointerMode = m === "tap" || m === "build" ? m : null;
    bTap.on = false;
    if (pointerMode === "tap") { stickId = -1; inp.sx = inp.sy = 0; homeStick(); }
  };
  // the camera ray through a screen point (CSS px) meets the plane n.p = c -> out { x, y, z }; false when parallel / behind
  const sRay = { o: new THREE.Vector3(), n: new THREE.Vector3() };
  ctx.screenToPlane = (sx, sy, nx, ny, nz, c, out) => {
    ndc.set((sx / window.innerWidth) * 2 - 1, -(sy / window.innerHeight) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const o = raycaster.ray.origin, d = raycaster.ray.direction;
    sRay.n.set(nx, ny, nz);
    const den = sRay.n.dot(d);
    if (Math.abs(den) < 1e-6) return false;
    const t = (c - sRay.n.dot(o)) / den;
    if (!(t >= 0)) return false;
    out.x = o.x + d.x * t; out.y = o.y + d.y * t; out.z = o.z + d.z * t;
    return true;
  };
  Object.defineProperty(ctx, "paused", { get: () => mgPausedNow, enumerable: true });
  // while a minigame is paused, a level asking for another time scale gets it when the pause ends
  ctx.setTimeScale = (sc, ramp) => { if (mgPausedNow) { mgSavedScale = clamp(sc, 0, 2); return; } setTimeScale(sc, ramp); };

  // ---- input ----
  const keys = Object.create(null);
  const held = Object.create(null); // action name -> bool (for ctx.input.held)
  // pointer facts for the services (aiming): cursor position, when it last moved, a finger drag from the potion button
  const io = { mouseX: 0, mouseY: 0, mouseT: -10, mouseDown: false, dragOn: false, dragX: 0, dragY: 0 };
  // ---- services for levels 6-11: health, checkpoints, vehicle, abilities, gear, army (LEVELS2.md Part A) ----
  const svc = createServices({ THREE, scene, camera, ctx, player, platypus, cam, ui, cinema, audio, music, time, io, held, setTimeScale, floorAt, after });
  ctx.health = svc.health; ctx.checkpoint = svc.checkpoint; ctx.vehicle = svc.vehicle; ctx.abilities = svc.abilities; ctx.gear = svc.gear; ctx.army = svc.army;
  // the cursor on the plane y = planeY -> out { x, y, z, ok } (ok false on touch / when it points at the sky)
  ctx.input.aim = (out, planeY) => svc.abilities.mouseGround(out, planeY === undefined ? player.y : planeY);

  // ---- ARENA.md A3 / A4.2 / A4.6: the player's cosmetics, the wardrobe preview, ctx.arena (all inert unless the
  // player wears something, opens the inventory or enters the arena) ----
  let cosmetics = null;
  if (COSM && COSM.createCosmetics) { try { cosmetics = COSM.createCosmetics(THREE, { fx }); } catch (e) { console.error(e); cosmetics = null; } }
  hooks.cos = () => cosmetics;
  const COS_EMPTY = CD && CD.EMPTY_LOOK ? CD.EMPTY_LOOK : null;
  const SLOTS7 = ["hat", "hair", "shirt", "skin", "feet", "aura", "held"];
  const cosSup = { hat: false, hair: false, shirt: false, skin: false, feet: false, aura: false, held: false, all: false };
  const cosShown = [null, null, null, null, null, null, null];
  const cosAnim = { time: 0, moving: false, speed: 0, inWater: false, hidden: false };
  let cosHandle = null, cosWhere = "none", arenaSessionName = "";
  const myName = () => online.name || arenaSessionName || "";
  function myLook() { return CD && CD.lookOf ? CD.lookOf(progress.cos.get(), progress.inv.owned(), myName()) : null; }
  const lookEmpty = (L) => !L || !(L.hat || L.hair || L.shirt || L.skin || L.feet || L.aura || L.held);
  // A4.2: levels 1-8, 14, 15, M1-M5, the arena, the wardrobe: everything; 9-13 and 16: head / shirt hidden under
  // story gear (ctx.gear.worn, polled each frame); Level 17 (the self is "your exact look") and M6-M10: nothing
  function cosPolicy(id) {
    if (isArena(id)) return "all";
    if (isMg(id)) return id - MG_BASE <= 5 ? "all" : "none";
    if (id === 17 || isA2(id) || !(id >= 1)) return "none"; // AREA 2: you are a different platypus
    return (id >= 9 && id <= 13) || id === 16 ? "gear" : "all";
  }
  function applyLook(where) {
    cosWhere = where;
    if (!cosmetics || !COS_EMPTY) return;
    const L = where === "none" ? null : myLook();
    // nothing on: the dressing is never even built (the player runs every level on exactly today's shaders)
    if (lookEmpty(L)) { if (cosHandle) { try { cosHandle.set(COS_EMPTY); } catch (e) { console.error(e); } } return; }
    try {
      if (!cosHandle) cosHandle = cosmetics.dress(platypus, L, { shadows: true, lod: "full" });
      else cosHandle.set(L);
    } catch (e) { console.error(e); }
    for (let i = 0; i < 7; i++) cosShown[i] = null;
  }
  function updateCos(dt, t) {
    if (!cosHandle) return;
    const gw = cosWhere === "gear" ? svc.gear.worn : null;
    const head = !!(gw && gw.head), body = !!(gw && gw.body);
    for (let i = 0; i < 7; i++) {
      const s = SLOTS7[i];
      const on = !cosSup.all && !cosSup[s] && !(head && (i === 0 || i === 1 || i === 6)) && !(body && i === 2);
      if (cosShown[i] !== on) { cosShown[i] = on; try { cosHandle.setVisible(s, on); } catch (e) { /* ignore */ } }
    }
    cosAnim.time = t; cosAnim.moving = player.moving; cosAnim.speed = player.speed; cosAnim.inWater = player.inWater;
    cosAnim.hidden = !platypus.group.visible || player.hidden || cinema.playing;
    try { cosHandle.update(dt, cosAnim); if (cosmetics.update) cosmetics.update(dt, t); } catch (e) { /* a cosmetics problem never stops the game */ }
  }
  // a level can hide more: ctx.cosmetics.suppress("hat" | ... | "all") / restore() (reset by teardown)
  ctx.cosmetics = {
    suppress(slot) { if (slot in cosSup) cosSup[slot] = true; },
    restore() { for (const k in cosSup) cosSup[k] = false; },
    get handle() { return cosHandle; },
  };
  function cosReset() { ctx.cosmetics.restore(); applyLook("none"); }

  // ---- the wardrobe preview (A4.6): the player's own platypus on a pillow, rendered into the inventory's preview
  // pane while the inventory is open on the main screen (<= 12 calls)
  const wr = { on: false, scene: null, cam: null, yaw: 0.6, spin: 0.35, t: 0, cheer: 0, arenaCam: false, arenaYaw: 0 };
  function buildWardrobe() {
    if (wr.scene) return;
    const S = new THREE.Scene();
    S.background = new THREE.Color(0x151a29);
    S.add(new THREE.HemisphereLight(0xfff3e4, 0x2c3150, 1.35));
    const key = new THREE.DirectionalLight(0xffdcb4, 2.3); key.position.set(2.4, 3.4, 2.2); S.add(key);
    const rim = new THREE.DirectionalLight(0x9fb8ff, 0.9); rim.position.set(-2.5, 1.6, -2.4); S.add(rim);
    const pillow = new THREE.Mesh(new THREE.SphereGeometry(0.62, 32, 14), new THREE.MeshStandardMaterial({ color: 0xf3ece2, roughness: 0.92 }));
    pillow.scale.set(1.25, 0.28, 1.05); pillow.position.y = -0.17; S.add(pillow);
    wr.scene = S;
    wr.cam = new THREE.PerspectiveCamera(32, 1, 0.1, 30);
  }
  function wardrobeOpen(open, where) {
    if (where === "arena") {
      // in the arena the preview IS the world: the camera swings to a 3/4 front view of you
      if (open) { wr.arenaCam = true; wr.arenaYaw = 0; ctx.takeCamera(); }
      else if (wr.arenaCam) { wr.arenaCam = false; arenaWardrobeCamOff(); ctx.releaseCamera(0.6); applyLook(cosWhere === "none" ? "all" : cosWhere); if (active && active.onLook) { try { active.onLook(); } catch (e) { console.error(e); } } }
      if (aui.syncPanels) aui.syncPanels();
      return;
    }
    if (open) {
      if (mode !== "menu" || wr.on) return;
      buildWardrobe();
      wr.on = true; wr.t = 0;
      scene.remove(platypus.group);
      wr.scene.add(platypus.group);
      platypus.group.position.set(0, 0, 0);
      platypus.group.rotation.set(0, wr.yaw, 0);
      platypus.group.visible = true;
      applyLook("wardrobe");
    } else if (wr.on) {
      wr.on = false;
      wr.scene.remove(platypus.group);
      scene.add(platypus.group);
      platypus.group.visible = false;
      applyLook("none");
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, window.innerWidth, window.innerHeight);
    }
  }
  function renderWardrobe(raw) {
    const r = inv.previewRect();
    if (!r || !wr.on) return;
    wr.t += raw;
    if (wr.spin) wr.yaw += raw * wr.spin;
    platypus.group.rotation.set(0, wr.yaw, 0);
    anim.speed = 0; anim.maxSpeed = 3; anim.grounded = true; anim.vy = 0; anim.turn = 0; anim.moving = false; anim.time = wr.t;
    anim.swimming = anim.diving = anim.carrying = anim.inWater = false;
    platypus.update(raw, anim);
    updateCos(raw, wr.t);
    if (cosmetics && cosmetics.update && !cosHandle) { try { cosmetics.update(raw, wr.t); } catch (e) { /* ignore */ } }
    const c = wr.cam, a = 0.35;
    c.aspect = r.width / r.height;
    c.fov = c.aspect < 0.9 ? 42 : 32;
    c.updateProjectionMatrix();
    const d = c.aspect < 0.9 ? 2.6 : 2.3;
    c.position.set(Math.sin(a) * d, 0.95, Math.cos(a) * d);
    c.lookAt(0, 0.22, 0);
    const H = window.innerHeight;
    renderer.setScissorTest(true);
    renderer.setViewport(r.left, H - r.bottom, r.width, r.height);
    renderer.setScissor(r.left, H - r.bottom, r.width, r.height);
    renderer.render(wr.scene, c);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, window.innerWidth, window.innerHeight);
  }
  // in the arena with the inventory open: a 3/4 front view of the player (drag turns it)
  const vW = new THREE.Vector3();
  function arenaWardrobeCam(raw) {
    const a = player.yaw + 0.7 + wr.arenaYaw, d = 2.6;
    vW.set(player.x + Math.sin(a) * d, player.y + 1.05, player.z + Math.cos(a) * d);
    camera.position.lerp(vW, Math.min(1, raw * 6));
    camera.lookAt(player.x, player.y + 0.3, player.z);
    // centre the player in the free part of the screen (left of the inventory panel / above the phone sheet)
    const r = inv.previewRect(), W = window.innerWidth, H = window.innerHeight;
    if (r && r.width > 0 && r.height > 0) camera.setViewOffset(W, H, Math.round(W / 2 - (r.left + r.width / 2)), Math.round(H / 2 - (r.top + r.height / 2)), W, H);
  }
  function arenaWardrobeCamOff() { if (camera.view && camera.view.enabled) camera.clearViewOffset(); }
  hooks.open = wardrobeOpen;
  hooks.turn = (dx) => { if (wr.on) { wr.yaw += dx * 0.012; wr.spin = 0; } else if (wr.arenaCam) wr.arenaYaw += dx * 0.012; };
  hooks.equip = (slot, id) => {
    if (wr.on) applyLook("wardrobe");
    else if (mode === "level") applyLook(cosWhere === "none" ? cosPolicy(activeN) : cosWhere);
    if (id && (wr.on || wr.arenaCam) && platypus.celebrate) { try { platypus.celebrate(); } catch (e) { /* ignore */ } }
    if (mode === "level" && active && active.onLook) { try { active.onLook(); } catch (e) { console.error(e); } }
  };

  // ctx.arena (ARENA.md A3): what the arena level needs from the engine
  ctx.arena = {
    ui: aui, invui: inv,
    online: { get name() { return myName(); }, get pid() { return progress.cos.pid; }, store: () => online.store() },
    save: progress.arena, inv: progress.inv,
    look: myLook,
    get cos() { return cosmetics; },
  };
  const inp = { sx: 0, sy: 0, jumpT: 0, jumpHeld: false, skipHeld: false };
  const KEY_ACTION = { KeyJ: "primary", KeyK: "secondary", KeyL: "tailSlap", KeyH: "hold", KeyQ: "potion", KeyR: "scream", KeyF: "fire", Digit1: "trick1", Digit2: "trick2", Digit3: "trick3", Digit4: "trick4",
    Numpad1: "trick1", Numpad2: "trick2", Numpad3: "trick3", Numpad4: "trick4",
    Digit5: "trick5", Digit6: "trick6", Digit7: "trick7", Digit8: "trick8", Numpad5: "trick5", Numpad6: "trick6", Numpad7: "trick7", Numpad8: "trick8" };
  // typing in a text field (the name dialog) never drives the game; on the menu, keys on its buttons work as normal
  const typing = (e) => { const t = e.target; return !!(t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)); };
  const onMenuControl = (e) => !running && e.target && e.target.closest && !!e.target.closest("button, .modal, #l4pick");
  function gesture() { audio.resume(); }
  function canAct() { return running && mode === "level" && active && !cinema.playing; }
  // deliver a named action to the active level. Names: "primary" (J / left mouse / green button), "secondary"
  // (K / right mouse / blue button), "interact" (E / action prompt), "trick1".."trick4" (1-4 / trick buttons),
  // "tailSlap" (L / slap button), "hold" (H / hold button), "jump" (Space / jump button; return true to consume it).
  function act(name) {
    if (!canAct()) return false;
    if (name.charCodeAt(0) === 116 && name.charCodeAt(1) === 114 && !ui.tricksOn) return false; // "tr.." = trick keys only while a level shows them
    if (svc.press(name)) return true; // an enabled ability slot used it (potion / scream / fire)
    return active.onAction ? active.onAction(name) === true : false;
  }
  function doJump() {
    if (!canAct()) return;
    if (act("jump")) return;
    inp.jumpT = 0.16;
  }
  function doInteract() { if (!ui.advance()) act("interact"); }

  window.addEventListener("keydown", (e) => {
    if (typing(e)) return;
    if ((e.code === "Space" || e.code.startsWith("Arrow")) && !onMenuControl(e)) e.preventDefault();
    if (e.repeat) return;
    keys[e.code] = true;
    gesture();
    if (e.code === "Enter") inp.skipHeld = true;
    if (e.code === "ShiftLeft" || e.code === "ShiftRight" || e.code === "KeyC") held.down = true;
    if (!running) return;
    const a = KEY_ACTION[e.code];
    if (a) { held[a] = true; act(a); }
    else if (e.code === "Space") { inp.jumpHeld = held.jump = true; doJump(); }
    else if (e.code === "Enter") ui.advance();
    else if (e.code === "KeyE") { held.interact = true; doInteract(); }
    else if (e.code === "KeyM") { muted = !muted; audio.setListenerMuted(muted); ui.hint(muted ? "Sound off" : "Sound on", 1.2); }
    // the arena: Esc (no arena panel open: arenaui eats it otherwise) asks "LEAVE THE ARENA?"
    else if (e.code === "Escape" && mode === "level" && isArena(activeN) && !leaveOpen() && !menuHidden) openLeave();
  });
  window.addEventListener("keyup", (e) => {
    if (typing(e)) return;
    keys[e.code] = false;
    const a = KEY_ACTION[e.code];
    if (a) { held[a] = false; svc.release(a); }
    else if (e.code === "ShiftLeft" || e.code === "ShiftRight" || e.code === "KeyC") held.down = false;
    else if (e.code === "Space") inp.jumpHeld = held.jump = false;
    else if (e.code === "Enter") inp.skipHeld = false;
    else if (e.code === "KeyE") held.interact = false;
  });
  let stickId = -1, stickX = 0, stickY = 0, lookId = -1, lookX = 0, lookY = 0, mouseDrag = false;
  const STICK_R = 52;
  // in the arena on a portrait phone the round buttons take two rows: the stick rests higher so Slap / Pulse stay clear
  function homeStick() { const up = document.body.classList.contains("inarena") && window.innerHeight > window.innerWidth * 1.2 ? (window.innerHeight >= 760 ? 186 : 146) : 104; ui.setStick(false, Math.min(92, Math.max(64, window.innerWidth * 0.19)), window.innerHeight - up, 0, 0); }
  homeStick();
  function releaseInput() {
    for (const k in keys) keys[k] = false;
    for (const k in held) held[k] = false;
    inp.sx = inp.sy = 0; inp.jumpHeld = false; inp.skipHeld = false;
    io.mouseDown = io.dragOn = false; svc.abilities.cancel();
    mouseDrag = false; stickId = -1; lookId = -1;
    homeStick();
  }
  let pauseHidden = false, pauseBlur = false;
  function setRunPause(kind, on) {
    if (kind === "hidden") { if (on === pauseHidden) return; pauseHidden = on; } else { if (on === pauseBlur) return; pauseBlur = on; }
    if (on) runTimer.pause(); else runTimer.resume();
  }
  // MINIGAMES.md A4: a minigame PAUSES on blur / a hidden tab (a card: any key or tap goes on) and while the leave
  // dialog is open: time scale 0 + the run clock paused. Story levels keep the behaviour above exactly.
  let mgPauseCard = false, mgPauseLeave = false, mgPausedNow = false, mgSavedScale = 1;
  function applyMgPause() {
    const want = mode === "level" && isMg(activeN) && (mgPauseCard || mgPauseLeave);
    if (want === mgPausedNow) return;
    mgPausedNow = want;
    if (want) { mgSavedScale = tsTo; setTimeScale(0, 0); runTimer.pause(); }
    else { setTimeScale(mgSavedScale, 0); runTimer.resume(); }
  }
  function mgPauseCardOn() {
    if (mode !== "level" || !isMg(activeN) || mgPauseCard || wonN === activeN || ui.gameOverOpen) return;
    mgPauseCard = true;
    applyMgPause();
    ui.showPause(true, () => { mgPauseCard = false; applyMgPause(); gesture(); });
  }
  function mgPauseReset() { mgPauseCard = mgPauseLeave = false; mgPausedNow = false; ui.showPause(false); }
  window.addEventListener("blur", () => { releaseInput(); setRunPause("blur", true); mgPauseCardOn(); });
  window.addEventListener("focus", () => setRunPause("blur", false));
  document.addEventListener("visibilitychange", () => {
    audio.setListenerMuted(document.hidden || muted);
    if (document.hidden) { releaseInput(); mgPauseCardOn(); }
    setRunPause("hidden", !!document.hidden);
  });
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  function tryPick(e) {
    const p = pickAt(e.clientX, e.clientY, e.pointerType === "touch");
    if (!p) return false;
    if (p.onClick) p.onClick(p);
    return true;
  }
  canvas.addEventListener("pointerdown", (e) => {
    gesture();
    // tap mode (ctx.setPointerMode("tap")): the level gets the tap and nothing else happens (no stick, orbit, primary)
    if (pointerMode === "tap" && running) {
      if (e.pointerType === "touch") ui.enableTouch();
      if (e.pointerType !== "touch" && e.button !== 0) return;
      if (mode === "level" && active && active.onTap) { try { active.onTap(e.clientX, e.clientY, e.pointerType); } catch (err) { console.error(err); } }
      return;
    }
    if (e.pointerType === "touch") {
      ui.enableTouch();
      if (!running) return;
      if (tryPick(e)) return;
      if (e.clientX < window.innerWidth * 0.45 && stickId < 0) {
        stickId = e.pointerId; stickX = e.clientX; stickY = e.clientY;
        ui.setStick(true, stickX, stickY, 0, 0);
      } else if (lookId < 0) {
        lookId = e.pointerId; lookX = e.clientX; lookY = e.clientY;
        // build mode: this touch may be a TAP (lifted within 300 ms, moved < 12 px); otherwise it is the orbit drag
        if (pointerMode === "build") { bTap.on = true; bTap.id = e.pointerId; bTap.x = e.clientX; bTap.y = e.clientY; bTap.t = performance.now(); bTap.touch = true; }
      }
      return;
    }
    if (!running) return;
    if (pointerMode === "build") {
      // build mode, mouse: drags orbit as usual; a left click that moved < 6 px is a tap for the level (never primary)
      canvas.setPointerCapture(e.pointerId);
      mouseDrag = true; lookX = e.clientX; lookY = e.clientY;
      io.mouseX = e.clientX; io.mouseY = e.clientY;
      if (e.button === 0) { bTap.on = true; bTap.id = e.pointerId; bTap.x = e.clientX; bTap.y = e.clientY; bTap.t = performance.now(); bTap.touch = false; }
      return;
    }
    canvas.setPointerCapture(e.pointerId);
    // (with the gun out the left button aims and fires instead of orbiting; the right button still orbits)
    mouseDrag = !(e.button === 0 && svc.abilities.shoot.on); lookX = e.clientX; lookY = e.clientY;
    io.mouseX = e.clientX; io.mouseY = e.clientY;
    if (e.button === 0) { io.mouseDown = held.primary = true; if (!tryPick(e)) act("primary"); }
    else if (e.button === 2) act("secondary");
  });
  function orbit(dx, dy, k) {
    cam.yaw -= dx * k;
    cam.pitch = clamp(cam.pitch + dy * k * 0.8, 0.08, 1.15);
    cam.manualT = 2.5;
  }
  window.addEventListener("pointermove", (e) => {
    if (e.pointerType === "touch") {
      if (e.pointerId === stickId) {
        let dx = e.clientX - stickX, dy = e.clientY - stickY;
        const l = Math.hypot(dx, dy);
        if (l > STICK_R) { dx *= STICK_R / l; dy *= STICK_R / l; }
        inp.sx = dx / STICK_R; inp.sy = -dy / STICK_R;
        ui.setStick(true, stickX, stickY, dx, dy);
      } else if (e.pointerId === lookId) {
        orbit(e.clientX - lookX, e.clientY - lookY, 0.006);
        lookX = e.clientX; lookY = e.clientY;
      }
    } else {
      mouseX = io.mouseX = e.clientX; mouseY = io.mouseY = e.clientY; pickDirty = true; io.mouseT = time.real;
      if (pointerMode === "tap" && running) { if (mode === "level" && active && active.onPointerMove) active.onPointerMove(e.clientX, e.clientY); return; }
      if (pointerMode === "build" && running && mode === "level" && active && active.onPointerMove) { try { active.onPointerMove(e.clientX, e.clientY); } catch (err) { console.error(err); } }
      // a second mouse button pressed while one is held arrives as a pointermove (button 0 / 2), not a pointerdown
      if (running && pointerMode !== "build") {
        if (e.button === 0) act("primary");
        else if (e.button === 2) act("secondary");
      }
      if (!mouseDrag) return;
      if (e.buttons === 0) { mouseDrag = false; return; }
      orbit(e.clientX - lookX, e.clientY - lookY, 0.005);
      lookX = e.clientX; lookY = e.clientY;
    }
  });
  function pointerEnd(e) {
    if (bTap.on && e.pointerId === bTap.id) {
      bTap.on = false;
      const moved = Math.hypot(e.clientX - bTap.x, e.clientY - bTap.y);
      const ok = e.type === "pointerup" && (bTap.touch ? moved < 12 && performance.now() - bTap.t < 300 : moved < 6);
      if (ok && pointerMode === "build" && running && mode === "level" && active && active.onTap) {
        try { active.onTap(e.clientX, e.clientY, bTap.touch ? "touch" : "mouse"); } catch (err) { console.error(err); }
      }
    }
    if (e.pointerId === stickId) { stickId = -1; inp.sx = inp.sy = 0; homeStick(); }
    if (e.pointerId === lookId) lookId = -1;
    if (e.pointerType !== "touch" && !e.buttons) mouseDrag = false;
    if (e.pointerType !== "touch" && !(e.buttons & 1) && io.mouseDown) { io.mouseDown = held.primary = false; svc.release("primary"); }
  }
  window.addEventListener("pointerup", pointerEnd);
  window.addEventListener("pointercancel", pointerEnd);
  canvas.addEventListener("wheel", (e) => { e.preventDefault(); cam.wantDist = clamp(cam.wantDist + Math.sign(e.deltaY) * 0.4, cam.minDist, cam.maxDist); }, { passive: false });
  // No zoom from a double-click or a double-tap, anywhere (the owner: "double click zooms you in"). The deliberate
  // mouse wheel on the canvas above still moves the camera; nothing else does:
  //  - dblclick: nothing in the game uses it; cancel it (a browser may zoom / select / go full screen on it)
  //  - Safari's pinch and smart zoom arrive as gesture* events; Chrome's trackpad pinch as a ctrl+wheel (over the HUD
  //    too, where the canvas handler does not see it); iOS ignores user-scalable=no, so a quick second tap on the
  //    page is cancelled (not on buttons or fields: their own taps must still click)
  document.addEventListener("dblclick", (e) => { e.preventDefault(); }, { capture: true, passive: false });
  for (const g of ["gesturestart", "gesturechange", "gestureend"]) document.addEventListener(g, (e) => e.preventDefault(), { passive: false });
  window.addEventListener("wheel", (e) => { if (e.ctrlKey) e.preventDefault(); }, { capture: true, passive: false });
  let lastTapT = 0;
  document.addEventListener("touchend", (e) => {
    const t = e.timeStamp, tgt = e.target;
    const field = tgt && tgt.closest && tgt.closest("button, a, input, textarea, select, label, [contenteditable]");
    if (!field && t - lastTapT < 350 && e.cancelable) e.preventDefault();
    lastTapT = t;
  }, { passive: false });
  document.addEventListener("touchmove", (e) => { if (e.touches.length > 1 && e.cancelable) e.preventDefault(); }, { passive: false });

  // on-screen buttons: fn on press; optional heldName keeps ctx.input.held(name) true while the finger is down
  // ability: true = a hold-and-release slot (potion / scream / fire): the release is reported to the services, and a finger
  // dragged away from the button steers the potion aim (io.dragX / dragY)
  function bindButton(el, fn, heldName, always, ability) {
    let px = 0, py = 0, pid = -1;
    el.addEventListener("pointerdown", (e) => {
      e.preventDefault(); e.stopPropagation();
      gesture();
      el.classList.add("down");
      if (heldName) held[heldName] = true;
      if (ability) { pid = e.pointerId; px = e.clientX; py = e.clientY; io.dragOn = true; io.dragX = io.dragY = 0; try { el.setPointerCapture(pid); } catch (err) { /* old browsers */ } }
      if (running || always) fn();
    });
    if (ability) el.addEventListener("pointermove", (e) => { if (e.pointerId === pid) { io.dragX = e.clientX - px; io.dragY = e.clientY - py; } });
    const up = (e) => {
      if (ability && pid >= 0 && e && e.pointerId !== pid) return; // another finger: not the one holding this button
      el.classList.remove("down"); if (heldName) held[heldName] = false; if (heldName === "jump") inp.jumpHeld = false; if (heldName === "skip") inp.skipHeld = false;
      if (ability && pid >= 0) { pid = -1; svc.release(heldName); io.dragOn = false; }
    };
    el.addEventListener("pointerup", up);
    el.addEventListener("pointerleave", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("contextmenu", (e) => e.preventDefault());
  }
  bindButton(ui.el.btnSting, () => act("primary"), "primary");
  bindButton(ui.el.btnZap, () => act("secondary"), "secondary");
  bindButton(ui.el.btnSlap, () => act("tailSlap"), "tailSlap");
  bindButton(ui.el.btnHold, () => act("hold"), "hold");
  bindButton(ui.el.btnPotion, () => act("potion"), "potion", false, true);
  bindButton(ui.el.btnScream, () => act("scream"), "scream", false, true);
  bindButton(ui.el.btnFire, () => act("fire"), "fire", false, true);
  bindButton(ui.el.btnDown, () => {}, "down");
  bindButton(ui.el.btnJump, () => { inp.jumpHeld = true; doJump(); }, "jump");
  bindButton(ui.el.action, doInteract, "interact");
  for (let i = 0; i < ui.el.trk.length; i++) bindButton(ui.el.trk[i], () => act("trick" + (i + 1)), "trick" + (i + 1));
  bindButton(cinema.skipEl, () => { inp.skipHeld = true; }, "skip", true);
  // a short tap on the skip pill arms it ("tap again to skip"); holding still skips as before
  let skipDownT = -1;
  cinema.skipEl.addEventListener("pointerdown", () => { skipDownT = performance.now(); });
  cinema.skipEl.addEventListener("pointerup", () => { if (skipDownT >= 0 && performance.now() - skipDownT < 350) cinema.tapSkip(); skipDownT = -1; });
  // invisible under the black skip fade, the moment a cutscene ended: one more tap on "skip" quit the level unbeaten
  // (the owner's "skip sends you to the home screen"). A second tap on the same corner was not enough either: a child
  // who keeps tapping "skip" taps it twice. So now:
  //   - it is hidden during every cutscene, fade, end card, respawn, the 2 s after a cutscene and a won ending;
  //   - a tap on it NEVER leaves: it opens a "Leave this level?" card in the middle of the screen. "Keep playing"
  //     is the big button; "Leave level" sits away from the corner and only works 0.7 s after the card opened;
  //     a tap anywhere else (the corner again, too) closes the card. Mashing the corner can only open and close it.
  let menuQuietUntil = 0, menuHidden = false, wasCine = false, leaveOpenT = -1;
  const leaveDlg = document.createElement("div");
  leaveDlg.id = "leaveDlg"; leaveDlg.className = "modal"; leaveDlg.setAttribute("role", "dialog"); leaveDlg.setAttribute("aria-modal", "true"); leaveDlg.setAttribute("aria-labelledby", "leaveTtl");
  leaveDlg.innerHTML = '<div class="mcard"><h2 id="leaveTtl">LEAVE THIS LEVEL?</h2><p class="sub">You go back to the level circles. Your place is kept: tap this level again and press CONTINUE.</p>' +
    '<div class="mbtns"><button class="sec" id="leaveGo" type="button">Leave level</button><button class="pri" id="leaveStay" type="button">Keep playing</button></div></div>';
  document.body.appendChild(leaveDlg);
  const leaveGo = leaveDlg.querySelector("#leaveGo"), leaveStay = leaveDlg.querySelector("#leaveStay");
  const leaveOpen = () => leaveDlg.classList.contains("on");
  function closeLeave() {
    if (!leaveOpen()) return;
    leaveDlg.classList.remove("on"); leaveOpenT = -1;
    if (mgPauseLeave) { mgPauseLeave = false; applyMgPause(); }
    try { canvas.focus && canvas.focus(); } catch (e) { /* ignore */ }
  }
  function openLeave() {
    if (leaveOpen()) return;
    releaseInput();
    const c = progress.current, kept = !!c && c.lv === activeN && !NO_RESUME[activeN];
    leaveStay.textContent = "Keep playing";
    if (isArena(activeN)) {
      leaveDlg.querySelector("h2").textContent = "LEAVE THE ARENA?";
      leaveGo.textContent = "Leave";
      leaveStay.textContent = "Stay";
      leaveDlg.querySelector(".sub").textContent = "You go back to the main screen.";
    } else if (isMg(activeN)) {
      const m = activeN - MG_BASE, run = progress.mg.armory.run;
      leaveDlg.querySelector("h2").textContent = "LEAVE THIS MINIGAME?";
      leaveGo.textContent = "Leave minigame";
      leaveDlg.querySelector(".sub").textContent = m >= 6 && m <= 8 && run && run.m === m
        ? "Your coins and weapons are saved. Tap this minigame again and press CONTINUE to go on from wave " + (run.w + 1) + "."
        : "You go back to the minigames.";
      mgPauseLeave = true; applyMgPause();
    } else {
      leaveDlg.querySelector("h2").textContent = "LEAVE THIS LEVEL?";
      leaveGo.textContent = "Leave level";
      leaveDlg.querySelector(".sub").textContent = kept
        ? "You go back to the level circles. Your place is kept: tap this level again and press CONTINUE."
        : "You go back to the level circles. You can play this level again any time.";
    }
    leaveOpenT = performance.now();
    leaveGo.disabled = true;
    setTimeout(() => { leaveGo.disabled = false; }, 700);
    leaveDlg.classList.add("on");
    setTimeout(() => { try { leaveStay.focus(); } catch (e) { /* ignore */ } }, 30);
  }
  leaveStay.addEventListener("click", (e) => { e.stopPropagation(); audio.uiClick(); closeLeave(); });
  leaveGo.addEventListener("click", (e) => {
    e.stopPropagation();
    if (leaveOpenT < 0 || performance.now() - leaveOpenT < 700 || mode !== "level" || menuHidden) return;
    audio.uiClick(); closeLeave(); leave(false);
  });
  // the backdrop (and so the corner where "‹ levels" sits) closes the card
  leaveDlg.addEventListener("pointerdown", (e) => { if (e.target === leaveDlg) { e.preventDefault(); closeLeave(); } });
  leaveDlg.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Escape") { e.preventDefault(); closeLeave(); }
  });
  leaveDlg.addEventListener("keyup", (e) => e.stopPropagation());
  ui.el.menuBtn.addEventListener("click", () => {
    if (mode !== "level" || menuHidden) return;
    audio.uiClick();
    openLeave();
  });
  function guardMenu(raw) {
    const cine = cinema.playing;
    if (wasCine && !cine) menuQuietUntil = time.real + 2;
    wasCine = cine;
    // (wonN: the level's ending has started - it is already saved as beaten; leaving now would only skip the card)
    const hide = mode !== "level" || cine || cinema.faded > 0.02 || ui.el.victory.classList.contains("on") || time.real < menuQuietUntil || checkpointBusy() || wonN === activeN || ui.gameOverOpen || ui.pauseOpen;
    if (hide !== menuHidden) { menuHidden = hide; document.body.classList.toggle("nomenu", hide); }
    if (hide && leaveOpen()) closeLeave();
  }
  const checkpointBusy = () => !!svc.checkpoint.respawning;

  window.addEventListener("resize", () => {
    renderer.setPixelRatio(pr);
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    fitFov();
    if (stickId < 0) homeStick();
  });

  // ---- player physics ----
  const anim = { speed: 0, maxSpeed: 3, grounded: true, vy: 0, turn: 0, moving: false, time: 0, swimming: false, diving: false, carrying: false, inWater: false };
  let last = 0;
  let fps = 60, frames = 0;

  function updatePlayer(dt) {
    if (player.lock > 0) player.lock -= dt;
    if (player.invuln > 0) player.invuln -= dt;
    const g = platypus.group;
    if (player.scripted || !world) {
      // the level animates the model itself; keep the animation clock running
      g.visible = !player.hidden;
      anim.speed = player.speed; anim.maxSpeed = player.maxSpeed; anim.grounded = player.grounded; anim.vy = player.vy;
      anim.turn = player.turn; anim.moving = player.speed > 0.05; anim.time = time.now;
      anim.swimming = player.swimming; anim.diving = player.diving; anim.carrying = player.carrying; anim.inWater = player.inWater;
      platypus.update(dt, anim);
      return;
    }
    let wx = 0, wz = 0, mag = 0;
    const cine = cinema.playing;
    if (auto.on && player.lock <= 0) {
      const dx = auto.x - player.x, dz = auto.z - player.z, d = Math.hypot(dx, dz);
      if (d < 0.16) {
        auto.on = false;
        if (auto.face !== null) { player.face = auto.face; player.lock = Math.max(player.lock, 0.35); }
        const f = auto.then; auto.then = null;
        if (f) f();
      } else { wx = dx / d; wz = dz / d; mag = Math.min(auto.speed, 0.25 + d * 1.6); }
    } else if (player.enabled && player.lock <= 0 && !cine) {
      let ix = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + inp.sx;
      let iy = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) + inp.sy;
      mag = Math.hypot(ix, iy);
      if (mag > 1) { ix /= mag; iy /= mag; mag = 1; }
      if (mag > 0.08) {
        const fwx = Math.sin(cam.yaw), fwz = Math.cos(cam.yaw);
        wx = fwx * iy - fwz * ix; wz = fwz * iy + fwx * ix;
      }
    }
    const free = player.enabled && player.lock <= 0 && !cine;

    let target = 0, turned = 0;
    if (mag > 0.08) {
      const diff = wrap(Math.atan2(wx, wz) - player.yaw);
      const a = Math.abs(diff);
      turned = clamp(diff, -11 * dt, 11 * dt);
      target = player.maxSpeed * mag * (a > 1.7 ? 0.2 : a > 0.9 ? 0.6 : 1);
      if (player.swimming) target *= player.diving ? 1.3 : 1.12;
      else if (player.inWater) target *= 0.8;
    } else if (player.lock > 0 && player.face !== null) {
      turned = clamp(wrap(player.face - player.yaw), -9 * dt, 9 * dt);
    }
    player.yaw = wrap(player.yaw + turned);
    player.turn = dt > 0 ? turned / dt : 0;
    player.speed += clamp(target - player.speed, -20 * dt, (player.grounded ? 13 : 6) * dt);
    if (player.speed < 0.01 && target === 0) player.speed = 0;
    player.moving = player.speed > 0.05;

    const ox = player.x, oz = player.z;
    player.x += (Math.sin(player.yaw) * player.speed + player.kx) * dt;
    player.z += (Math.cos(player.yaw) * player.speed + player.kz) * dt;
    const damp = Math.exp(-(player.grounded ? 7 : player.kDampAir) * dt);
    player.kx *= damp; player.kz *= damp;
    // A6: a platform that moves carries the player standing on it (optional for the world)
    if (world.carryAt && player.grounded) {
      carry.dx = carry.dy = carry.dz = 0;
      if (world.carryAt(player.x, player.z, carry)) { player.x += carry.dx; player.z += carry.dz; player.y += carry.dy; }
    }

    for (let pass = 0; pass < 2; pass++) {
      const list = pass === 0 ? world.colliders : colliders;
      if (!list) continue;
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        if (!c.on) continue;
        const dx = player.x - c.x, dz = player.z - c.z;
        const r = c.r + platypus.radius;
        const d2 = dx * dx + dz * dz;
        if (d2 < r * r && d2 > 1e-6) {
          const d = Math.sqrt(d2);
          player.x = c.x + (dx / d) * r;
          player.z = c.z + (dz / d) * r;
        }
      }
    }
    if (world.confine) world.confine(player, platypus.radius);
    // ledges too tall to waddle up block the way (jump onto them instead)
    if (world.maxStep !== undefined && (player.x !== ox || player.z !== oz)) {
      // (a diver is measured from the float line, or the water surface above would count as a ledge and freeze it)
      const lim = (player.swimming ? Math.max(player.y, floorAt(ox, oz)) : player.y) + world.maxStep;
      if (floorAt(player.x, player.z) > lim) {
        if (floorAt(player.x, oz) <= lim) player.z = oz;
        else if (floorAt(ox, player.z) <= lim) player.x = ox;
        else { player.x = ox; player.z = oz; }
      }
    }

    const s = Math.sin(player.yaw), c = Math.cos(player.yaw);
    const h = floorAt(player.x, player.z);
    const bed = world.heightAt(player.x, player.z);
    const surf = world.waterAt ? world.waterAt(player.x, player.z) : -Infinity;
    if (!world.ownsWater) player.inWater = surf > bed + 0.02 && player.y < surf + 0.05;
    if (inp.jumpT > 0) inp.jumpT -= dt;
    const canSwim = !!world.swim && surf - 0.1 > bed + 0.1;
    if (canSwim && player.grounded) {
      // afloat: Space (held) dives, letting go floats back up
      if (!player.swimming) { player.swimming = true; if (world.onSwim) world.onSwim(true, player.x, player.z); if (active && active.onSwim) active.onSwim(true); }
      inp.jumpT = 0;
      const top = surf - 0.1;
      const down = free && player.canDive && inp.jumpHeld;
      const want = down ? Math.max(bed + 0.07, surf - 2.4) : top;
      player.y += clamp(want - player.y, -1.8 * dt, 2.3 * dt);
      if (player.y < bed + 0.05) player.y = bed + 0.05;
      const under = player.y < top - 0.14;
      if (under !== player.diving) {
        player.diving = under;
        if (under) player.diveDepth = 0;
        if (world.onDive) world.onDive(under, player.x, player.z);
        if (active && active.onDive) active.onDive(under, player.diveDepth);
      }
      if (under && surf - player.y > player.diveDepth) player.diveDepth = surf - player.y;
      const k = Math.min(1, dt * 6);
      player.pitch += ((Math.abs(want - player.y) > 0.05 ? (want < player.y ? 0.5 : -0.4) : 0) - player.pitch) * k;
      player.roll += (0 - player.roll) * k;
      player.vy = 0;
    } else if (player.grounded && world.fallOff && h < player.y - 0.35) {
      // A6: walked off an edge - fall (a jump still works for a moment: coyote time)
      player.grounded = false; player.vy = 0; player.airT = 0;
      coyoteT = world.coyote !== undefined ? world.coyote : 0.1;
    } else if (player.grounded) {
      if (player.swimming) { player.swimming = player.diving = false; if (world.onSwim) world.onSwim(false, player.x, player.z); if (active && active.onSwim) active.onSwim(false); }
      let hF = floorAt(player.x + s * 0.3, player.z + c * 0.3);
      let hB = floorAt(player.x - s * 0.3, player.z - c * 0.3);
      let hL = floorAt(player.x + c * 0.16, player.z - s * 0.16);
      let hR = floorAt(player.x - c * 0.16, player.z + s * 0.16);
      if (world.fallOff) { const lo = h - 0.35; if (hF < lo) hF = lo; if (hB < lo) hB = lo; if (hL < lo) hL = lo; if (hR < lo) hR = lo; } // the void beside a platform is not a slope
      const body = Math.max(h, (hF + hB) * 0.5);
      player.y += (body - player.y) * Math.min(1, dt * 22);
      const k = Math.min(1, dt * 10);
      player.pitch += (clamp(Math.atan2(hB - hF, 0.6), -0.55, 0.55) * 0.85 - player.pitch) * k;
      player.roll += (clamp(Math.atan2(hL - hR, 0.32), -0.45, 0.45) * 0.7 - player.roll) * k;
      player.vy = 0;
      if (inp.jumpT > 0 && free && player.canJump) {
        inp.jumpT = 0;
        player.grounded = false;
        player.vy = player.jumpV;
        player.airT = 0; coyoteT = 0;
        platypus.jump();
        audio.jump();
        if (world.onJump) world.onJump(player.x, player.z, h);
        if (active && active.onJump) active.onJump();
      }
    } else {
      player.airT += dt;
      if (coyoteT > 0) {
        coyoteT -= dt;
        if (inp.jumpT > 0 && free && player.canJump) {
          inp.jumpT = 0; coyoteT = 0;
          player.vy = player.jumpV; player.airT = 0;
          platypus.jump(); audio.jump();
          if (world.onJump) world.onJump(player.x, player.z, player.y);
          if (active && active.onJump) active.onJump();
        }
      }
      player.vy -= player.gravity * dt;
      player.y += player.vy * dt;
      const k = Math.min(1, dt * 6);
      player.pitch += (clamp(-player.vy * 0.035, -0.26, 0.16) - player.pitch) * k;
      player.roll += (0 - player.roll) * k;
      if (player.y <= h && player.vy <= 0) {
        const impact = clamp(-player.vy / 8, 0.15, 1);
        player.y = h;
        player.grounded = true;
        player.vy = 0;
        coyoteT = 0;
        platypus.land(impact);
        if (world.onLand) world.onLand(player.x, player.z, h, impact, player.inWater || canSwim);
        if (active && active.onLand) active.onLand(impact);
      }
    }

    // A6: below the world's kill height -> world.onFall() once (re-armed by teleport)
    if (world.killY !== undefined && fallArmed && player.y < world.killY) { fallArmed = false; if (world.onFall) world.onFall(); }
    g.position.set(player.x, player.y, player.z);
    g.rotation.set(player.pitch, player.yaw, player.roll);
    // blink while invulnerable after a hit
    g.visible = !player.hidden && !(player.flicker && player.invuln > 0 && player.invuln < 1.35 && ((time.now * 14) | 0) % 2 === 0);

    anim.speed = player.speed; anim.maxSpeed = player.maxSpeed; anim.grounded = player.grounded; anim.vy = player.vy;
    anim.turn = player.turn; anim.moving = player.moving; anim.time = time.now;
    anim.swimming = player.swimming; anim.diving = player.diving; anim.carrying = player.carrying; anim.inWater = player.inWater;
    platypus.update(dt, anim);
  }

  // ---- camera ----
  const qT = new THREE.Quaternion(), vC = new THREE.Vector3(), camFocus = { x: 0, y: 0, z: 0 };
  function updateCamera(dt, rawDt) {
    if (cam.manualT > 0) cam.manualT -= dt;
    else if (player.moving && lookId < 0 && !mouseDrag && !camCtl.taken && !svc.vehicle.active) {
      // drift gently behind the walking platypus
      cam.yaw += Math.sin(wrap(player.yaw - cam.yaw)) * 0.75 * dt * Math.min(1, player.speed / 2);
    }
    const kx = Math.min(1, dt * 11), ky = Math.min(1, dt * 5);
    if (svc.cameraFocus(camFocus, dt, cam.manualT > 0 || lookId >= 0 || mouseDrag || camCtl.taken)) {
      // a vehicle has the controls (ctx.vehicle): the rig follows it instead of the platypus
      cam.tx += (camFocus.x - cam.tx) * kx; cam.tz += (camFocus.z - cam.tz) * kx; cam.ty += (camFocus.y - cam.ty) * kx;
    } else {
      cam.tx += (player.x - cam.tx) * kx;
      cam.tz += (player.z - cam.tz) * kx;
      // follow the ground, and only a third of a jump, so the leap reads against a steady frame
      const gy = Math.max(floorAt(player.x, player.z), -0.3);
      cam.ty += ((player.diving ? player.y : gy + Math.max(0, player.y - gy) * 0.35) + 0.38 - cam.ty) * ky;
    }
    cam.dist += (cam.wantDist - cam.dist) * Math.min(1, dt * 1.6);
    if (camCtl.taken) return;
    const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    let cx = cam.tx - Math.sin(cam.yaw) * cp * cam.dist;
    let cz = cam.tz - Math.cos(cam.yaw) * cp * cam.dist;
    let cy = cam.ty + sp * cam.dist;
    if (world) {
      const b = world.camBounds;
      if (b) { cx = clamp(cx, b.minX, b.maxX); cz = clamp(cz, b.minZ, b.maxZ); if (b.maxY !== undefined && cy > b.maxY) cy = b.maxY; }
      // a world may list tall blockers (tree trunks, standing stones): the camera comes in in front of them
      // instead of filming the bark; cam.dist then eases back out by itself
      const B = world.camBlockers;
      if (B && B.length) {
        const dx = cx - cam.tx, dz = cz - cam.tz, L2 = dx * dx + dz * dz;
        let tMin = 1;
        if (L2 > 1e-4) {
          for (let i = 0; i < B.length; i++) {
            const o = B[i];
            if (o.col && !o.col.on) continue;
            const ox = o.x - cam.tx, oz = o.z - cam.tz, r = o.r + 0.25;
            const k = (ox * dx + oz * dz) / L2;
            if (k <= 0 || k >= tMin + r / Math.sqrt(L2)) continue;
            const px = ox - dx * k, pz = oz - dz * k, h2 = r * r - (px * px + pz * pz);
            if (h2 <= 0) continue;
            if (ox * ox + oz * oz < r * r) continue;             // standing against it: leave the camera be
            const t = k - Math.sqrt(h2 / L2);
            if (t > 0 && t < tMin) tMin = t;
          }
        }
        if (tMin < 1) {
          const keep = Math.max(0.9 / cam.dist, tMin - 0.05);
          cam.dist = Math.max(0.9, cam.dist * keep);
          cx = cam.tx + dx * keep; cz = cam.tz + dz * keep; cy = cam.ty + (cy - cam.ty) * keep;
          const floor = floorAt(cx, cz) + 0.3;
          if (cy < floor) cy = floor;
        }
      }
    }
    camera.position.set(cx, cy, cz);
    camera.lookAt(cam.tx, cam.ty + 0.22, cam.tz);
    if (camCtl.blend > 0) {
      // easing back from a cutscene pose
      camCtl.blend = Math.max(0, camCtl.blend - rawDt / camCtl.blendDur);
      const k = camCtl.blend * camCtl.blend * (3 - 2 * camCtl.blend);
      vC.copy(camera.position); qT.copy(camera.quaternion);
      camera.position.lerpVectors(vC, camCtl.pos, k);
      camera.quaternion.slerpQuaternions(qT, camCtl.quat, k);
      camera.fov = baseFov + (camCtl.fov - baseFov) * k;
      camera.updateProjectionMatrix();
    }
  }

  // ---- loop ----
  // a child must always know what to do next: standing still for a while with the controls on (no talk, no cutscene)
  // makes the objective card bounce, every 12 s, until the player moves again
  let idleT = 0, idleX = 0, idleZ = 0;
  function idleNudge(raw) {
    const obj = ui.el.objective;
    if (!obj || mode !== "level" || !player.enabled || cinema.playing || ui.speaking() || !obj.classList.contains("on") || obj.classList.contains("done")) { idleT = 0; return; }
    const dx = player.x - idleX, dz = player.z - idleZ;
    if (dx * dx + dz * dz > 0.25 || io.mouseDown) { idleX = player.x; idleZ = player.z; idleT = 0; return; }
    idleT += raw;
    if (idleT > 12) { idleT = 0; obj.classList.remove("nudge"); void obj.offsetWidth; obj.classList.add("nudge"); }
  }
  function frame(now) {
    requestAnimationFrame(frame);
    let raw = (now - last) / 1000;
    last = now;
    if (!(raw > 0)) raw = 0.016;
    if (running && mode === "level") { runTimer.tick(raw); ui.setRunClock(runTimer.ms); }
    if (raw < 0.5) fps += (1 / raw - fps) * 0.05;
    if (raw > 0.05) raw = 0.05;
    time.real += raw;
    time.rawDt = raw;
    ui.update(raw);
    if (!running) { cinema.update(raw, inp.skipHeld); if (wr.on) renderWardrobe(raw); return; }
    if (time.scale !== tsTo) time.scale += clamp(tsTo - time.scale, -tsRate * raw, tsRate * raw);
    const dt = raw * time.scale;
    time.dt = dt;
    time.now += dt;
    sinceEnter += raw;
    frames++;

    // dynamic resolution: if the frame rate stays low, render fewer pixels (never steps back up)
    if (fps < 50 && sinceEnter > 3 && pr > 0.75) {
      slowT += raw;
      if (slowT > 1.5) {
        slowT = 0;
        pr = pr > 1.25 ? 1.25 : pr > 1 ? 1 : pr > 0.85 ? 0.85 : 0.75;
        renderer.setPixelRatio(pr);
        renderer.setSize(window.innerWidth, window.innerHeight, false);
      }
    } else slowT = 0;

    svc.update(dt, raw);
    // safety net: the player is in control, no cutscene is playing, yet the screen has stayed black (a fade or a
    // shut eye left over from an interrupted / skipped cutscene) -> lift it, so no level can ever be played blind
    // (minigames: whenever one runs - M5, M9 and the shop keep the player disabled)
    if (mode === "level" && (player.enabled || isMg(activeN)) && !cinema.playing && !(ctx.checkpoint && ctx.checkpoint.respawning) &&
        (cinema.faded > 0.9 || (cinema.eye.active && cinema.eye.openness < 0.1))) {
      blindT += raw;
      // (a title / end card is black on purpose for ~4-6 s: lifting it at 2.5 s put the card's white text on the
      // bright world - every minigame's end card. 12 s still rescues a card whose cb never came.)
      if (blindT > (cinema.carding ? 12 : 2.5)) {
        blindT = 0;
        if (cinema.eye.active && cinema.eye.openness < 0.1) cinema.eye.clear();
        if (cinema.faded > 0.9) cinema.fade("clear", 0.6);
        try { console.warn("[platypus] lifted a stuck black screen in level " + activeN); } catch (e) { /* ignore */ }
      }
    } else blindT = 0;
    updatePlayer(dt);
    music.update(raw);
    for (let i = 0; i < timers.length; i++) {
      const e = timers[i];
      e.t -= dt;
      if (e.t <= 0) { timers.splice(i, 1); i--; if (e.gen === timerGen) e.fn(); }
    }
    if (active && mode !== "menu") active.update(dt, time.now);
    if (cosHandle) updateCos(dt, time.now);
    idleNudge(raw);
    guardMenu(raw);
    trackResume(raw);
    if (world && world.update) world.update(dt, time.now, player.x, player.z);
    fx.update(dt, time.now);
    updateCamera(dt, raw);
    if (wr.arenaCam && camCtl.taken && !cinema.playing) arenaWardrobeCam(raw);
    cinema.update(raw, inp.skipHeld);
    blendEnv(dt);
    followSun(player.x, player.y, player.z);

    if (pickDirty) { pickDirty = false; if (picks.length || hoverPick) setHover(mouseDrag ? null : pickAt(mouseX, mouseY)); }
    if (ui.speaking()) {
      if (speaker) {
        project(speaker, spOut, speakerH);
        ui.setBubbleAnchor(spOut.x, spOut.y, speaker.visible && spOut.visible && spOut.x > -0.05 * window.innerWidth && spOut.x < 1.05 * window.innerWidth && spOut.y > 0, window.innerWidth, window.innerHeight);
      } else ui.setBubbleAnchor(0, 0, false, window.innerWidth, window.innerHeight);
    }
    renderer.render(scene, camera);
  }

  // ---- level manager ----
  function fail(e) {
    console.error(e);
    try { if (active && active.exit) active.exit(); } catch (e2) { console.error(e2); }
    teardown();
    ui.showMenu(progress, { fade: true });
    ui.setBlack(false);
    ui.el.startTip.textContent = "that level could not load - please try again";
  }
  // everything transient goes; worlds and level objects are kept for the next visit
  function teardown() {
    running = false;
    mode = "menu";
    active = null; activeN = 0;
    pending = null; spotManual = false;
    pointerMode = null; mgPauseReset(); mgScore = null; ctx.levelOpts.mg = 0; ctx.levelOpts.cont = null; ctx.levelOpts.arena = null;
    bTap.on = false;
    if (inv.isOpen) inv.close();
    wr.arenaCam = false; arenaWardrobeCamOff();
    if (aui.bound) aui.unbind();
    cosReset();
    timerGen++; timers.length = 0;
    colliders.length = 0;
    pick.clear();
    speaker = null;
    releaseInput();
    svc.reset();
    resetPlayer();
    platypus.group.visible = false;
    if (platypus.setLook) platypus.setLook(null); // AREA 2 levels make the player a different platypus
    music.stop(0.6);
    fx.clear(true);
    if (audio.stopAll) audio.stopAll(); else audio.stopAmbience();
    ui.resetHud();
    ui.showRunClock(false);
    cinema.reset();
    setTimeScale(1, 0);
    camCtl.taken = false; camCtl.blend = 0;
    if (camera.fov !== baseFov) { camera.fov = baseFov; camera.updateProjectionMatrix(); }
    setWorld(null);
  }
  // ---- the run (LEVELS3.md A2): timer, personal best, leaderboard submission ----
  const A2_BOARD_OFF = 3; // AREA 2 level n (18-20) posts to board n + 3 (21-23): boards 18 / 19 are taken just below
  const BOARD_17 = 18, BOARD_17_5 = 19; // ui.js: board 18 is shown as "Level 17" (beat yourself, won1), 19 as "Level 17.5" (Level 16 secret: the hidden baby)
  let runBegan = false, resultOnCard = false, deferredSubmit = null, runResult = null;
  function submitRun(r) {
    const go = () => {
      const p = r.mg ? online.submitMg(r.mg, r.value) : r.l4 ? online.submitCoins(r.coins, r.hard) : online.submitTime(r.level, r.ms, r.board);
      return p.then((a) => {
        if (a.ok) { ui.invalidateBoards(r.board || r.level); ui.patchRunResult({ rank: a.rank || 0 }); return; }
        if (a.reason === "noname") { deferredSubmit = go; return; }
        ui.patchRunResult({ rank: 0 });
      });
    };
    if (online.claimed) { go(); return; }
    // no confirmed name yet: try the one saved on this device, else ask for one on the main screen
    const p = online.name ? online.claimName(online.name) : Promise.resolve({ ok: false });
    p.then((c) => { if (c.ok) go(); else deferredSubmit = go; });
  }
  function finishRun() {
    if (!runTimer.running || (mode !== "level" && mode !== "leaving") || runTimer.level !== activeN) return;
    const n = activeN, ms = runTimer.stop(), practice = runTimer.assisted, hard = runTimer.hard;
    if (isMg(n)) { finishMgRun(n - MG_BASE, ms, practice); return; }
    const live = online.enabled && !practice && online.hasRun(n);
    let r;
    if (n === 4) {
      let coins = 0;
      try { coins = (active && active.state ? active.state().coins : ui.coins) | 0; } catch (e) { coins = ui.coins | 0; }
      const unlockedNow = progress.addL4Win(hard);
      const best = !practice && progress.setL4Coins(coins, hard);
      r = { level: 4, l4: true, coins, hard, ms, pb: best, practice, rank: live ? undefined : 0, hardUnlocked: unlockedNow };
    } else if ((pending && pending.board === false) || (n === 17 && !(pending && pending.name === "won1"))) {
      // LEVELS4.md A4: an ending kept off the boards (17 lost1): the time is shown, never a PB, never sent
      r = { level: n, ms, pb: false, practice, rank: 0, ending: pending.name, noBoard: true };
    } else {
      // Level 17 (won1: the scarred self, then the clean one) is board 18; Level 16's secret ending (the hidden baby) is "17.5"
      const board = n === 17 ? BOARD_17 : n === 16 && pending && pending.name === "secret" ? BOARD_17_5 : isA2(n) ? n + A2_BOARD_OFF : n;
      const pb = !practice && progress.setBest(board, ms);
      r = { level: n, board, ms, pb, practice, rank: live ? undefined : 0 };
      if (pending) r.ending = pending.name;
    }
    runResult = r;
    ui.setRunResult(r);
    if (r.pb) { audio.coin(); if (music.stinger) music.stinger("discover"); }
    if (r.hardUnlocked) { setTimeout(() => { if (music.stinger) music.stinger("discover"); (audio.levelUnlock || audio.objective).call(audio); }, 1400); }
    if (live && !r.noBoard) submitRun(r);
  }
  // MINIGAMES.md A5: M1-M5 = the run time (lower better); M6-M10 = ctx.mg.setScore (0 / never set = not submitted)
  function finishMgRun(m, ms, practice) {
    const low = progress.mg.lowerIsBetter(m);
    const value = low ? ms : mgScore === null ? 0 : mgScore;
    const unit = m <= 5 ? "time" : m <= 8 ? "coins" : m === 9 ? "smacked" : "plants";
    const pb = !practice && value > 0 && progress.mg.setBest(m, value);
    const live = online.mgBoardsOn && !practice && online.hasMgRun(m) && (low || mgScore !== null);
    const r = { mg: m, board: MG_BASE + m, value, unit, ms, pb, practice, rank: live ? undefined : 0, noBoard: !low && mgScore === null };
    runResult = r;
    ui.setRunResult(r);
    if (r.pb) { audio.coin(); if (music.stinger) music.stinger("discover"); }
    if (live) submitRun(r);
  }
  // the stop points: the level's end card, or (levels without one) the moment it completes
  // THE WIN IS SAVED THE MOMENT IT HAPPENS: when a level's ending starts (ctx.markWon), its COMPLETE card or end card
  // appears - not when Continue is clicked. A crash, a closed tab or a stray tap during the ending can no longer
  // lose a beaten level. leave(true) later plays the unlock animation from the remembered result.
  let wonN = 0, wonUnlock = 0, wonBadge = 0;
  // LEVELS4.md A4: the ending the level declared for this run (ctx.setEnding), null = the plain old behaviour
  let pending = null;
  const BADGE = { "16": "secret", "17": "won1" }; // endings with a badge on their circle (a hat, a silver star)
  function recordWin() {
    if ((mode !== "level" && mode !== "leaving") || !activeN || wonN === activeN || isArena(activeN)) return; // the arena is never "won"
    if (isMg(activeN)) {
      // a minigame: its own beaten flag + the next one opens (never progress.beat); M6-M8 drop the wave checkpoint
      const m = activeN - MG_BASE;
      wonN = activeN; wonBadge = 0;
      wonUnlock = progress.mg.beat(m);
      if (m >= 6 && m <= 8) progress.mg.armory.clearRun();
      return;
    }
    const first = progress.beaten.indexOf(true) < 0;
    wonN = activeN;
    wonBadge = 0;
    const a2Was = progress.isUnlocked(A2_FIRST);
    if (pending) {
      if (progress.setEnding(activeN, pending.name) && BADGE[activeN] === pending.name) wonBadge = activeN;
      wonUnlock = progress.beat(activeN, { beat: pending.beat !== false, unlock: pending.unlock !== false });
    } else wonUnlock = progress.beat(activeN);
    // AREA 2 opens with Level 17.5 (Level 16's secret ending): its first circle plays the unlock animation
    if (!wonUnlock && !a2Was && progress.isUnlocked(A2_FIRST)) wonUnlock = A2_FIRST;
    if (first && progress.beaten.indexOf(true) >= 0) sui.firstWin();
  }
  // ctx.setEnding(name, { unlock = true, board = true, beat = true }): call once, before the level's end card
  function setEnding(name, o) {
    if (mode !== "level" || !activeN || typeof name !== "string" || !/^[a-z0-9_]{1,20}$/i.test(name)) return false;
    if (isArena(activeN) || isMg(activeN)) return false; // the arena and the minigames have no endings
    if (wonN === activeN) {
      // too late to change what the win did; still record which ending it was
      console.warn("ctx.setEnding(" + name + ") after the win was saved: call it before the end card");
      progress.setEnding(activeN, name);
      return false;
    }
    pending = { name, unlock: !(o && o.unlock === false), board: !(o && o.board === false), beat: !(o && o.beat === false) };
    return true;
  }
  ctx.setEnding = setEnding;
  Object.defineProperty(ctx, "ending", { get: () => (pending ? pending.name : null), enumerable: true }); // the pending ending's name
  // ctx.saveSpot(name): the level's own "continue from here" point (a skipTo name; LEVELS4.md A5). Once a level calls
  // it, the engine stops guessing the spot from state().step for the rest of the run. saveSpot(null) = no spot.
  let spotManual = false;
  ctx.saveSpot = (name) => {
    if (mode !== "level" || !activeN || wonN === activeN || NO_RESUME[activeN] || isArena(activeN) || isMg(activeN)) return false;
    spotManual = true;
    if (name === null) { progress.clearCurrent(); return true; }
    if (typeof name !== "string" || !/^[a-z0-9_]{1,24}$/i.test(name)) return false;
    progress.setCurrent(activeN, name);
    return true;
  };
  ctx.markWon = recordWin;
  const showComplete0 = ui.showComplete;
  ui.showComplete = (o, cb) => { if (mode === "level") { recordWin(); finishRun(); resultOnCard = !!runResult; } else ui.setRunResult(null); showComplete0(o, cb); };
  ui.showVictory = (cb) => ui.showComplete(null, cb);
  const endCard0 = cinema.endCard;
  cinema.endCard = (text, o, cb) => { if (mode === "level") { recordWin(); finishRun(); } return endCard0(text, o, cb); };
  // the level in progress, for "Continue" after a crash / reload: the level's current step (when it is one of its
  // skipTo names) is saved whenever it changes, polled once a second
  const NO_RESUME = { 1: true, 4: true }; // the tutorial and the coin show restart from the top
  let resumeT = 0;
  function trackResume(raw) {
    if (mode !== "level" || !active || wonN === activeN || NO_RESUME[activeN] || spotManual || isArena(activeN) || isMg(activeN)) return;
    resumeT -= raw;
    if (resumeT > 0) return;
    resumeT = 1;
    let st = null;
    try { st = active.state ? active.state().step : null; } catch (e) { st = null; }
    const at = resumeStep(active, st);
    if (at) progress.setCurrent(activeN, at);
  }
  function resumeStep(L, st) {
    const S = L && L.STEPS;
    if (!S || typeof st !== "string") return null;
    const i = S.indexOf(st);
    // not the opening (that is just a fresh start) and never the ending steps
    if (i < 1 || i >= S.length - 2 || /^(intro|title|end|ending|done|win|poster|bows)$/.test(st)) return null;
    return st;
  }
  function resumeLevel(n) {
    const c = progress.current;
    if (!c || c.lv !== n) return startLevel(n);
    return startLevel(n).then((ok) => {
      if (!ok || mode !== "level" || activeN !== n) return ok;
      runTimer.markAssisted(); // a resumed run is not a leaderboard run
      try { if (active.skipTo && active.skipTo(c.at)) ui.hint("Welcome back! You are where you left off.", 3.5); } catch (e) { console.error(e); }
      return ok;
    });
  }
  const titleCard0 = cinema.titleCard;
  // the clock (re)starts from 0 when the level's title card has finished and control is first given
  cinema.titleCard = (o, cb) => titleCard0(o, () => {
    if (mode === "level" && runTimer.running && !runBegan) { runBegan = true; runTimer.restart(); }
    if (cb) cb();
  });
  function afterMenu() {
    const r = runResult;
    if (r) ui.showRunCard(true, r.hardUnlocked ? 12 : 10);
    if (deferredSubmit) {
      const go = deferredSubmit;
      deferredSubmit = null;
      ui.after(0.9, () => ui.openNameDialog({ message: "Pick a name to go on the leaderboard", onDone(nm) { if (nm && online.claimed) go(); else ui.patchRunResult({ rank: 0 }); } }));
    }
  }

  // n: 1..LEVEL_COUNT. o: { hard } (Level 4 only). Returns a promise that resolves true once the level is running
  // (false if it was refused).
  function startLevel(n, o) {
    n |= 0;
    if (mode !== "menu" || n < 1 || n > LEVEL_COUNT || !progress.isUnlocked(n)) return Promise.resolve(false);
    return launch(n, o);
  }
  // MINIGAMES.md A4: m 1..10. o: { cont: true | { wave } } (M6-M8: go on from the armory run's next wave)
  function startMinigame(m, o) {
    m |= 0;
    if (mode !== "menu" || m < 1 || m > MG_COUNT || !progress.mg.isUnlocked(m) || !progress.mg.isReleased(m)) return Promise.resolve(false);
    return launch(MG_BASE + m, o);
  }
  // THE ARENA (ARENA.md A3). o: { room?, relay?, mapNs?, practice? } (tests only; filtered by arena-config's rules, A8.1:
  // relay / practice only on localhost, room / mapNs only as probe names). The page's ?arenaRoom= / ?arenaMap= too.
  function arenaOpts(o) {
    const out = { room: undefined, relay: undefined, mapNs: undefined, practice: undefined };
    if (!AC || !AC.arenaOverrides) return out;
    let q = {};
    try { q = AC.arenaOverrides(new URLSearchParams(location.search), location.hostname); } catch (e) { q = {}; }
    const a = o && typeof o === "object" ? AC.arenaOverrides(o, location.hostname) : {};
    return Object.assign(out, q, a);
  }
  function startArena(o) {
    if (mode !== "menu") return Promise.resolve(false);
    return launch(ARENA_ID, o);
  }
  // the ⚔ Arena button: no name yet -> the name dialog first; cancelled -> a session-only random name (never saved)
  function openArena() {
    if (mode !== "menu" || !progress.arena.isOpen()) return;
    audio.resume(); audio.uiClick();
    if (!online.name && !arenaSessionName) {
      ui.openNameDialog({ message: "Pick a name so the other players can see you!", onDone(nm) {
        if (!nm && !online.name) arenaSessionName = randomName();
        startArena();
      } });
      return;
    }
    startArena();
  }
  hooks.arena = openArena;
  // the one place a level, a minigame or the arena starts (id = level number, MG_BASE + m, or ARENA_ID)
  let ownedAtLaunch = null, invOpenAtLaunch = false, arenaOpenAtLaunch = false;
  function launch(id, o) {
    const arena = isArena(id), mg = !arena && isMg(id), m = mg ? id - MG_BASE : 0, n = id;
    const hard = !mg && !arena && n === 4 && !!(o && o.hard) && progress.l4hardUnlocked;
    ctx.levelOpts.hard = hard;
    ctx.levelOpts.mg = m;
    ctx.levelOpts.arena = arena ? arenaOpts(o) : null;
    if (inv.isOpen) inv.close();
    ownedAtLaunch = progress.inv.owned(); invOpenAtLaunch = progress.inv.isOpen(); arenaOpenAtLaunch = progress.arena.isOpen();
    let cont = null;
    if (mg && o && o.cont) {
      const run = progress.mg.armory.run;
      const w = typeof o.cont === "object" && o.cont.wave > 0 ? o.cont.wave | 0 : run && run.m === m ? run.w + 1 : 0;
      if (w > 0) cont = { wave: w };
    }
    ctx.levelOpts.cont = cont;
    ui.closeBoards(); ui.closeNameDialog(); ui.closePick(); ui.showRunCard(false);
    mode = "loading";
    audio.resume();
    audio.uiClick();
    if (arena || mg) ui.menuGoMg(m); else ui.menuGo(n);
    ui.setBlack(true);
    const covered = new Promise((res) => ui.after(0.55, res));
    const loaded = arena ? (arenaMod ? Promise.resolve(arenaMod) : ARENA_LOADER().then((x) => (arenaMod = x)))
      : mg ? (mgMods[m - 1] ? Promise.resolve(mgMods[m - 1]) : mgLoad(m).then((x) => (mgMods[m - 1] = x)))
      : (mods[n - 1] ? Promise.resolve(mods[n - 1]) : LOADERS[n - 1]().then((x) => (mods[n - 1] = x)));
    return Promise.all([loaded, covered]).then(([mod]) => {
      // behind the black cover: build (first time), warm the shaders, reset, enter
      ui.hideMenu();
      ui.resetHud();
      cinema.reset();
      cinema.fade("black", 0);
      ui.setBlack(false, true);
      svc.reset();
      resetPlayer();
      pointerMode = null; mgScore = null;
      let L = arena ? arenaLevel : mg ? mgLevels[m - 1] : levels[n - 1];
      if (!L) {
        L = mod.createLevel(ctx);
        if (arena) arenaLevel = L; else if (mg) mgLevels[m - 1] = L; else levels[n - 1] = L;
        if (L.build) L.build();
      }
      active = L; activeN = id;
      L.enter();
      if (!world) throw new Error((arena ? "the arena" : mg ? "minigame " + m : "level " + n) + " did not call ctx.setWorld() in enter()");
      applyLook(cosPolicy(id)); // A4.2: what the player wears here
      platypus.group.visible = !player.hidden;
      mode = "level";
      running = true;
      sinceEnter = 0; last = performance.now();
      canvas.focus();
      if (!arena) runTimer.start(id, { hard }); // the arena: no run clock, no board, no resume
      runBegan = false; resultOnCard = false; runResult = null; deferredSubmit = null;
      wonN = 0; wonUnlock = 0; wonBadge = 0; resumeT = 3; pending = null; spotManual = false;
      ui.setRunResult(null);
      if (pauseHidden) runTimer.pause();
      if (pauseBlur) runTimer.pause();
      if (arena) {
        progress.inv.setUiBit(2); // the arena button's NEW dot goes
        arenaSecs0 = progress.arena.seconds;
        ui.showRunClock(false);
      } else if (mg) {
        progress.mg.markPlayed(m);
        online.startMg(m);
        ui.showRunClock(m <= 5, progress.mg.best(m));
      } else {
        if (online.enabled) online.startRun(n, hard);
        ui.showRunClock(n !== 4, progress.best(n === 17 ? 18 : isA2(n) ? n + A2_BOARD_OFF : n));
      }
      ui.setRunClock(0);
      L.start();
      return true;
    }).catch((e) => { fail(e); return false; });
  }
  function fmtArena(s) { s = Math.max(0, s | 0); const h = Math.floor(s / 3600), mi = Math.floor((s % 3600) / 60); return h ? h + " h " + mi + " min" : mi ? mi + " min" : s + " s"; }
  // A1 / B2: the reward toasts on the main screen for what this run unlocked (compared with what was owned at launch)
  function rewardList() {
    const list = [];
    if (!invOpenAtLaunch && progress.inv.isOpen()) list.push({ kind: "inv", text: "NEW! INVENTORY — wear the cool things you earn" });
    if (!arenaOpenAtLaunch && progress.arena.isOpen() && (!AC || AC.ARENA_ON !== false)) list.push({ kind: "arena", text: "NEW! ARENA — play online with real players" });
    if (progress.inv.isOpen() && ownedAtLaunch && CD && CD.ITEMS) {
      const now = progress.inv.owned();
      for (const it of CD.ITEMS) if (now.has(it.id) && !ownedAtLaunch.has(it.id)) list.push({ item: it.id, text: (it.slot === "hat" ? "NEW HAT: " : "NEW: ") + it.name });
    }
    return list;
  }
  function leave(beaten) {
    if (mode !== "level") return;
    mode = "leaving";
    const n = activeN, arena = isArena(n), mg = !arena && isMg(n);
    if (arena) beaten = false; // the arena cannot be won
    if (beaten) finishRun(); else { runTimer.discard(); runResult = null; deferredSubmit = null; ui.setRunResult(null); }
    if (beaten) recordWin();
    const un = beaten && wonN === n ? wonUnlock : 0;
    const badge = beaten && wonN === n ? wonBadge : 0;
    // the first Level 5 win opens minigame 1 - announced on the way back
    const mgFirst = !mg && n === 5 && beaten && progress.mg.isUnlocked(1) && !progress.mg.announced(1);
    wonN = 0; wonUnlock = 0; wonBadge = 0;
    // Nothing else may own the fade from here: stop the respawn and any cutscene, then finish on a real-time
    // timer (a fade callback is replaced by any later fade call, which would strand the game in "leaving").
    const wasBlack = cinema.faded >= 1, d = wasBlack ? 0.05 : 0.7;
    svc.checkpoint.clear();
    cinema.reset();
    player.enabled = false;
    if (mgPausedNow) { mgPauseCard = mgPauseLeave = false; applyMgPause(); }
    cinema.fade("black", wasBlack ? 0 : d);
    ui.after(d + 0.02, () => {
      try { if (active && active.exit) active.exit(); } catch (e) { console.error(e); }
      ui.setBlack(true, true);
      teardown();
      const onUnlock = () => { (audio.levelUnlock || audio.objective).call(audio); };
      const rewards = arena ? [] : rewardList();
      // a minigame never plays the LEVEL circle unlock (unlock: 0); it goes back to the section, scrolled
      if (arena) {
        ui.showMenu(progress, { unlock: 0, badge: 0 });
        const got = progress.arena.seconds - arenaSecs0;
        if (got > 0) inv.rewards([{ kind: "time", text: "Arena time: +" + fmtArena(got) + " (total " + fmtArena(progress.arena.seconds) + ")" }], 0.6);
      } else if (mg) ui.showMenu(progress, { unlock: 0, badge: 0, mgUnlock: un, toMg: true, onUnlock });
      else if (mgFirst) ui.showMenu(progress, { unlock: un, badge, onUnlock, mgUnlock: 1, mgDelay: 2.2, mgTip: "NEW! MINIGAMES unlocked" });
      else ui.showMenu(progress, { unlock: un, badge, onUnlock });
      // AREA 2 (or the 17.5 win that just opened it): come back to the AREA 2 section, not the top of the page
      if (isA2(n) || un === A2_FIRST) {
        const a2 = document.getElementById("pageA2");
        if (a2) { try { a2.scrollIntoView({ block: "center", behavior: "auto" }); } catch (e) { /* ignore */ } }
      }
      // let the black cover paint once before it fades off the level select
      ui.after(0.12, () => ui.setBlack(false));
      if (beaten) afterMenu();
      if (rewards.length) inv.rewards(rewards, un ? 2.9 : badge ? 1.7 : 0.9);
    });
  }
  // a minigame circle (never progress.current / NO_RESUME): M6-M8 with a wave checkpoint ask CONTINUE / START OVER
  function onMinigame(m) {
    const run = progress.mg.armory.run;
    if (m >= 6 && m <= 8 && run && run.m === m) {
      audio.resume(); audio.uiClick();
      sui.chooseResume(m, (go) => {
        if (go) startMinigame(m, { cont: { wave: run.w + 1 } });
        else { progress.mg.armory.clearRun(); startMinigame(m); } // the coins and weapons stay: only the wave position resets
      }, ui.el.mg[m - 1]);
      return;
    }
    startMinigame(m);
  }
  ui.onMinigame(onMinigame);
  ui.onMgLocked(() => { audio.resume(); audio.uiClick(); });
  // circle 4 with hard mode unlocked asks NORMAL or HARD first
  // a level left in the middle (crash, closed tab, reload) asks CONTINUE or START OVER
  ui.onLevel((n) => {
    if (n === 4 && progress.l4hardUnlocked) { audio.resume(); audio.uiClick(); ui.chooseL4((hard) => startLevel(4, { hard })); return; }
    const c = progress.current;
    if (c && c.lv === n && !NO_RESUME[n]) { audio.resume(); audio.uiClick(); sui.chooseResume(n, (cont) => { if (cont) resumeLevel(n); else { progress.clearCurrent(); startLevel(n); } }); return; }
    startLevel(n);
  });
  ui.onLocked(() => { audio.resume(); audio.uiClick(); });
  ui.audio = audio; // the shop's payout / denied sounds (hud.js)
  // MINIGAMES.md A4: a game over never records a win; "leave" = the engine quits the minigame
  const showGameOver0 = ui.showGameOver;
  ui.showGameOver = (o, cb) => {
    if (mode !== "level") return;
    player.enabled = false;
    showGameOver0(o, (retry) => {
      if (mode !== "level") return;
      try { if (cb) cb(!!retry); } catch (e) { console.error(e); }
      if (!retry) leave(false);
    });
  };
  menuClick = () => { audio.resume(); audio.uiClick(); };
  // names / leaderboards: claim a name saved while offline, retry queued scores; a name that turned out to be
  // taken asks for a new one
  // never a bare "pick a new name" because of a crash: it first offers the save code that proves the name is theirs
  online.ready().then(() => {
    ui.refreshMenu();
    if (online.needsName === "taken" && mode === "menu") sui.openTaken(online.name);
  });

  // ---- saving on the way out, and when the GPU or the page is lost ----
  window.addEventListener("pagehide", () => save.flush({ beacon: true }));
  document.addEventListener("visibilitychange", () => { if (document.hidden) save.flush({ beacon: true }); });
  window.addEventListener("freeze", () => save.flush({ beacon: true }));
  window.addEventListener("error", () => { try { save.flush(); } catch (e) { /* ignore */ } });
  window.addEventListener("unhandledrejection", () => { try { save.flush(); } catch (e) { /* ignore */ } });
  // a lost WebGL context (phones under memory pressure, a GPU reset) is no longer a frozen screen: the save is
  // written, the game waits, and if the context does not come back a big button reloads into "Continue"
  let lostT = 0;
  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    save.flush({ beacon: true });
    releaseInput();
    runTimer.markAssisted();
    sui.contextLost(true);
    clearTimeout(lostT);
    lostT = setTimeout(() => sui.contextLost("reload"), 3500);
  }, false);
  canvas.addEventListener("webglcontextrestored", () => { clearTimeout(lostT); sui.contextLost(false); }, false);

  ui.setReady();
  requestAnimationFrame(frame);

  // ---- debug seam (tests, tools) ----
  // MINIGAMES.md A7: every call that changes a result marks the run assisted
  const glPx = new Uint8Array(4);
  const mgDbg = {
    state() {
      const g = progress.mg, st = g.state(), a = g.armory;
      return { n: isMg(activeN) ? activeN - MG_BASE : 0, unlocked: st.unlocked, beaten: st.beaten, best: st.best, isNew: st.isNew, released: st.released,
        announced: st.unlocked.map((x, i) => g.announced(i + 1)), played: st.unlocked.map((x, i) => g.played(i + 1)),
        armory: { coins: a.coins, e: a.earned, s: a.spent, own: a.ownMask, up: a.upgrades, run: a.run }, score: mgScore, paused: mgPausedNow, pointerMode };
    },
    unlockAll() { runTimer.markAssisted(); progress.beat(5); progress.store.update((d) => { d.mg.bt = "111111111"; }, { durable: true }); if (mode === "menu") ui.showMenu(progress); },
    lockAll() { progress.store.update((d) => { d.mg.bt = ""; d.p.bt = d.p.bt.slice(0, 4); }, { durable: true }); if (mode === "menu") ui.showMenu(progress); },
    beat(m) { runTimer.markAssisted(); const r = progress.mg.beat(m); if (mode === "menu") ui.showMenu(progress); return r; },
    setBest(m, v) { runTimer.markAssisted(); return progress.mg.setBest(m, v); },
    win() { runTimer.markAssisted(); if (active && isMg(activeN) && active.win) active.win(); },
    setScore(v) { runTimer.markAssisted(); ctx.mg.setScore(v); },
    skipTo(name) { runTimer.markAssisted(); return active && isMg(activeN) && active.skipTo ? active.skipTo(name) : false; },
    coins(n) { runTimer.markAssisted(); progress.mg.armory.earn(n, { durable: true }); return progress.mg.armory.coins; },
    resetArmory() { progress.store.update((d) => { d.mg.arm.s = d.mg.arm.e; d.mg.arm.run = null; d.mg.arm.runT = Date.now(); }, { durable: true }); },
    setArmory(o) {
      runTimer.markAssisted();
      progress.store.update((d) => {
        const A = d.mg.arm;
        if (o.e !== undefined) A.e = Math.max(0, o.e | 0);
        if (o.s !== undefined) A.s = Math.max(0, o.s | 0);
        if (o.own !== undefined) A.own = (o.own | 1) >>> 0;
        if (o.up !== undefined) A.up = String(o.up);
        if (o.run !== undefined) { A.run = o.run; A.runT = Date.now(); }
      }, { durable: true });
    },
    useStubs() {
      if (/(^|.)platyfy.com$/.test(location.hostname) || mode !== "menu") return false;
      mgUseStubs = true;
      for (let i = 0; i < MG_COUNT; i++) { mgMods[i] = null; mgLevels[i] = null; }
      return true;
    },
    tap(sx, sy) { if (active && active.onTap && mode === "level") { active.onTap(sx, sy, "mouse"); return true; } return false; },
    // render once and read a 16 x 16 grid of pixels (luma mean / std 0..1) + the most opaque cover over the canvas
    visible() {
      let sum = 0, sum2 = 0, n = 0;
      try {
        renderer.render(scene, camera);
        const gl = renderer.getContext(), W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
        for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) {
          gl.readPixels(Math.floor(((i + 0.5) / 16) * W), Math.floor(((j + 0.5) / 16) * H), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, glPx);
          const l = (0.2126 * glPx[0] + 0.7152 * glPx[1] + 0.0722 * glPx[2]) / 255;
          sum += l; sum2 += l * l; n++;
        }
      } catch (e) { /* no context */ }
      const mean = n ? sum / n : 0, std = n ? Math.sqrt(Math.max(0, sum2 / n - mean * mean)) : 0;
      let cover = 0;
      const op = (el) => { if (!el) return 0; const cs = getComputedStyle(el); if (cs.display === "none" || cs.visibility === "hidden") return 0; return +cs.opacity || 0; };
      cover = Math.max(op(document.getElementById("black")), op(document.getElementById("white")), op(document.querySelector(".cine-fade")));
      const eye = document.querySelector(".cine-eye");
      if (eye && eye.classList.contains("on") && cinema.eye.active) cover = Math.max(cover, 1 - cinema.eye.openness);
      return { glMean: mean, glStd: std, cover };
    },
  };
  const dbg = {
    state() {
      const s = active && active.state ? active.state() : {};
      s.mode = mode;
      s.levelN = activeN;
      s.running = running;
      s.progress = { unlocked: progress.unlocked, beaten: progress.beaten.slice(), current: progress.current, won: wonN, endings: { 16: progress.endings(16), 17: progress.endings(17) } };
      s.ending = pending ? { ...pending } : null;
      s.player = { x: player.x, y: player.y, z: player.z, yaw: player.yaw, grounded: player.grounded, inWater: player.inWater, speed: player.speed, enabled: player.enabled, swimming: player.swimming, diving: player.diving };
      s.cam = { yaw: cam.yaw, pitch: cam.pitch, dist: cam.dist, taken: camCtl.taken };
      s.cinema = { playing: cinema.playing, faded: cinema.faded, eye: cinema.eye.openness };
      s.svc = svc.state();
      s.music = { state: music.state, intensity: music.intensity, bpm: music.bpm };
      s.run = { ms: runTimer.ms, running: runTimer.running, stopped: runTimer.stopped, paused: runTimer.paused, assisted: runTimer.assisted, hard: runTimer.hard, level: runTimer.level, result: runResult };
      s.online = { enabled: online.enabled, name: online.name, id: online.id, claimed: online.claimed };
      s.levelOpts = { hard: ctx.levelOpts.hard, mg: ctx.levelOpts.mg, cont: ctx.levelOpts.cont, arena: ctx.levelOpts.arena };
      if (isArena(activeN) && active && active.state) { try { s.arena = active.state(); } catch (e) { s.arena = null; } }
      s.inv = inv.state();
      s.cos = { dressed: !!cosHandle, where: cosWhere, wardrobe: wr.on, arenaCam: wr.arenaCam, stats: cosHandle && cosHandle.stats ? cosHandle.stats : null, module: !!cosmetics };
      s.mg = mgDbg.state();
      s.timeScale = time.scale;
      s.fps = fps;
      s.pixelRatio = pr;
      s.frames = frames;
      s.render = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, programs: renderer.info.programs ? renderer.info.programs.length : 0 };
      return s;
    },
    skipTo(name) { runTimer.markAssisted(); return active && active.skipTo ? active.skipTo(name) : false; },
    win() { runTimer.markAssisted(); if (active && active.win) active.win(); },
    setEnding(name, o) { return setEnding(name, o); },
    startLevel,
    startMinigame(m, o) { return startMinigame(m, o); },
    mg: mgDbg,
    // ARENA.md A14.1
    startArena(o) { runTimer.markAssisted(); return startArena(o); },
    inv: {
      owned() { return Array.from(progress.inv.owned()); },
      look() { return myLook(); },
      equip(slot, id) { const ok = progress.cos.setEq(slot, id); if (ok) { hooks.equip(slot, id); inv.refresh(); } return ok; },
      unequip(slot) { const ok = progress.cos.setEq(slot, ""); if (ok) { hooks.equip(slot, ""); inv.refresh(); } return ok; },
      setText(tx, txc) { const r = progress.cos.setText(tx, txc); if (r.ok) { hooks.equip("shirt", ""); inv.refresh(); } return r; },
      setMoves(mv) { progress.cos.setMoves(mv); inv.refresh(); return progress.cos.get().mv.slice(); },
      open(tab) { inv.open(tab || null, mode === "level" && isArena(activeN) ? "arena" : "menu"); return inv.isOpen; },
      close() { inv.close(); },
      state() { return inv.state(); },
      dressStats() { return cosHandle && cosHandle.stats ? cosHandle.stats : { calls: 0, tris: 0 }; },
      rewards() { return rewardList(); },
    },
    aui,
    arenaOpts,
    isMg, isArena,
    unlock(n) { runTimer.markAssisted(); progress.unlock(n); if (mode === "menu") ui.showMenu(progress); },
    unlockAll() { runTimer.markAssisted(); progress.unlock(LEVEL_COUNT); progress.setFlag(A2_FIRST, "open", 1); if (mode === "menu") ui.showMenu(progress); },
    // AREA 2 only (tests): open Area 2 level 1 without the 17.5 ending; openA2(true) also ticks 18 and 19
    openA2(all) { runTimer.markAssisted(); progress.setFlag(A2_FIRST, "open", 1); if (all) { progress.beat(18); progress.beat(19); } if (mode === "menu") ui.showMenu(progress); },
    resetProgress() { progress.reset(); if (mode === "menu") ui.showMenu(progress); },
    level() { return active; },
    quit() { leave(false); },
    tp(x, z, yaw) { runTimer.markAssisted(); player.teleport(x, z, yaw === undefined ? player.yaw : yaw); },
    look(yaw, pitch, dist) { cam.yaw = yaw; if (pitch !== undefined) cam.pitch = pitch; if (dist !== undefined) cam.wantDist = cam.dist = dist; cam.manualT = 1e9; },
    ctx, player, cam, renderer, scene, camera, platypus, fx, audio, sun, hemi, ui, cinema, progress, music, svc, runTimer, online, save, sui, resumeLevel,
    get world() { return world; },
  };
  ctx.debug = dbg; // levels may hang their own handles here (level 1 adds game, cushions, wizard, human, dummies)
  window.__platy = dbg;
}

// let the level select paint before the (synchronous) engine start
requestAnimationFrame(() => setTimeout(boot, 30));
