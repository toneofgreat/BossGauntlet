// src/platform/cmdbuilder/runtime.js — the CMD String Builder while a Place is being played.
//
// One runtime per play session of a Place whose settings have CMD enabled. EVERY client in
// that Place runs one, whether or not it may use CMD itself, because it is also what draws
// other people's auras, weapons, characters and projectiles and what applies their hits
// to you. Who may use what is decided by config.js's cmdRole/acceptHit, on both ends.
//
// What reaches other players (ARCHITECTURE §9 — the relay forwards, it decides nothing):
// your CMD state (on/off, mode, weapon, character seed, levitating) and a short ring of
// stamped events (shots, blasts, hits) ride inside your published presence `state`, the
// same channel the Time Hammer uses. Each other client redraws them from that; a hit only
// moves the player it names, and only on THAT player's own client, after that client has
// checked the shooter was allowed to fire that weapon. A Turkey Blaster hit from the
// author's account also makes the victim's client leave the Place, and the author's
// client asks the server (author-only route) to put that account on the game's ban list,
// which the server then enforces on every later join.
//
// host = {
//   THREE, scene, camera (THREE camera), renderer (WebGLRenderer | null), rig (local OofRig root),
//   physics: { launch, setGravity, getGravity, raycast, getVelocity, kill? },
//   feet() -> [x,y,z], yaw() -> radians, input: { isJumpHeld() },
//   audio: the engine audio facade (getBus, playSfx, stopMusic, playMusic, currentTrack),
//   net (or null), account (or null), games (or null),
//   ui: { toast, dialog, goHome }, shake(intensity, seconds),
//   place: { cmd, isLocal, gameId, authorId, name, music, saves },
//   domRoot (element the HUD is appended to),
// }

import {
  MODES, MODE_IDS, WEAPONS, WEAPON_IDS, CMD_WIP, CMD_NAME, TURKEY_WARNING,
  normalizeCmd, cmdRole, canUseWeapon, liveGrantsFrom, encodeState, decodeState, acceptHit,
  shotEvent, blastEvent, hitEvent, rng, FX_RING, HIT_RING,
} from "./config.js";
import { createFx, hexRgb, hsl, TILE } from "./fx.js";
import { createModels } from "./models.js";
import { createCmdMusic } from "./music.js";
import { createCmdSfx } from "./sfx.js";
import { characterParams } from "./characters.js";
import { createCmdHud } from "./ui.js";

const HOVER_H = 3.2;
const HOVER_MAX = 14;
const PUBLISH_MIN_S = 0.06;
const REPUBLISH_S = 2.5;
const ROLE_EVERY_S = 0.5;
const LOCK_RANGE = 140;
const LOCK_COS = Math.cos((50 * Math.PI) / 180);
const PROJ_CAP = 40;
const DEG = Math.PI / 180;

const v3 = (x = 0, y = 0, z = 0) => [x, y, z];
const len3 = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => { const l = len3(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function createCmdRuntime(host) {
  const { THREE, scene } = host;
  const place = host.place || {};
  const cmd = normalizeCmd(place.cmd);
  const fx = createFx(THREE, scene);
  const models = createModels(THREE);
  const getBus = () => (host.audio && typeof host.audio.getBus === "function" ? host.audio.getBus() : null);
  const music = createCmdMusic(getBus);
  const camRight = [1, 0, 0];
  const camPos = [0, 0, 0];
  const sfx = createCmdSfx(getBus, () => ({ pos: camPos, right: camRight }));

  const S = {
    time: 0,
    role: null,
    roleT: 0,
    active: false,
    mode: "jazz",
    weapon: "orb",
    levitate: false,
    hoverH: HOVER_H,
    hoverY: null,
    character: 0,
    seq: 1,
    fx: [],
    hits: [],
    dirty: true,
    pubT: 0,
    lastPub: -1,
    cooldown: 0,
    action: null,        // the running fire animation: { kind, t, fired, ... }
    recoil: 0,
    recoilV: 0,
    burst: [],           // queued extra rockets (rock mode's encore)
    turkeyOk: false,     // the developer saw and accepted the Turkey Blaster warning
    savedGravity: null,
    banned: false,
    lastHitToast: -9,
    grants: [],          // live grants (developer only), account ids
    musicOn: cmd.music,
    musicWanted: null,
    musicRetry: 0,
    weaponMode: null,
  };

  // ---- local equipment ----------------------------------------------------------------
  const local = { holder: null, built: null, aura: null, costume: null, costumeKey: "", arms: null };
  const peers = new Map(); // peerId -> { root, holder, built, aura, costume, costumeKey, wkey, st, seenShot, seenBlast }
  const seenHits = new Set();
  const projectiles = [];
  let disposed = false;

  function joint(root, k) { return root ? root.getObjectByName("OofJoint_" + k) : null; }

  // ---- role -----------------------------------------------------------------------------
  function roster() {
    try { return host.net && typeof host.net.roster === "function" ? host.net.roster() || [] : []; } catch { return []; }
  }
  function selfId() {
    try { return host.net && host.net.self ? host.net.self().id : null; } catch { return null; }
  }
  function myAccount() {
    const a = host.account;
    if (!a || typeof a.signedIn !== "function" || !a.signedIn()) return { id: null, name: null };
    return { id: a.id(), name: a.username() };
  }
  function computeRole() {
    const me = myAccount();
    return cmdRole({
      cmd, isLocal: !!place.isLocal, accountId: me.id, name: me.name,
      authorId: place.authorId, grants: liveGrantsFrom(roster(), place.authorId),
    });
  }
  function peerRole(p) {
    return cmdRole({ cmd, isLocal: false, accountId: p.accountId, name: p.name, authorId: place.authorId, grants: liveGrantsFrom(roster(), place.authorId) });
  }

  // ---- HUD ------------------------------------------------------------------------------
  const hud = createCmdHud({
    root: host.domRoot || (typeof document !== "undefined" ? document.body : null),
    wip: CMD_WIP, name: CMD_NAME,
    onToggle: () => setActive(!S.active),
    onLevitate: () => setLevitate(!S.levitate),
    onMode: (m) => setMode(m),
    onWeapon: (w) => selectWeapon(w),
    onFire: () => fire(),
    onMusic: () => { S.musicOn = !S.musicOn; syncMusic(); refreshHud(); },
    onCharacter: (seed) => equipCharacter(seed),
    onGrant: (peerId, on) => setGrant(peerId, on),
    onUnban: (accountId) => unban(accountId),
    loadBans: () => loadBans(),
    peers: () => roster().filter((p) => p.accountId && p.accountId !== place.authorId).map((p) => ({ id: p.id, accountId: p.accountId, name: p.name, granted: S.grants.includes(p.accountId) || cmd.allow.includes(String(p.name || "").toLowerCase()) })),
    canManage: () => S.role === "dev" && !place.isLocal && !!place.gameId,
  });

  function refreshHud() {
    hud.render({
      role: S.role, active: S.active, mode: S.mode, weapon: S.weapon, levitate: S.levitate,
      character: S.character, music: S.musicOn ? music.nowPlaying() : null, musicOn: S.musicOn,
      cooldown: S.cooldown, isLocal: !!place.isLocal,
    });
  }

  // ---- state changes --------------------------------------------------------------------
  function markDirty() { S.dirty = true; }

  function setActive(on) {
    if (!S.role) return;
    if (on === S.active) return;
    S.active = on;
    if (on) {
      sfx.play("aura");
      buildLocalAura();
      equipWeapon();
      fx.burst(add3(host.feet(), [0, 2.5, 0]), 40, { t: TILE.sparkle, c: (i) => hsl(i / 40, 1, 0.6), life: 1.2, s: 0.8, s1: 0.2, speed: 12, drag: 1.5 });
    } else {
      setLevitate(false);
      unequipWeapon();
      dropAura(local);
    }
    syncMusic();
    markDirty();
    refreshHud();
  }

  function setMode(m) {
    if (!MODES[m] || !S.role) return;
    S.mode = m;
    if (S.active) { dropAura(local); buildLocalAura(); equipWeapon(true); }
    if (S.character) equipCharacter(null); // same person, restyled for the new mode
    syncMusic();
    sfx.play("click");
    markDirty();
    refreshHud();
  }

  function selectWeapon(w) {
    if (!WEAPONS[w] || !S.role) return;
    if (!canUseWeapon(S.role, w)) { host.ui.toast({ title: "🦃 The Turkey Blaster is for the developer only", icon: "🔒" }); return; }
    if (w === "turkey" && !S.turkeyOk) {
      Promise.resolve(host.ui.dialog({
        title: TURKEY_WARNING.title, body: TURKEY_WARNING.body,
        buttons: [{ id: "cancel", label: "Never mind", variant: "secondary" }, { id: "ok", label: "I understand — equip it", variant: "primary" }],
      })).then((id) => {
        if (id !== "ok" || disposed) return;
        S.turkeyOk = true;
        selectWeapon("turkey");
      });
      return;
    }
    S.weapon = w;
    if (!S.active) setActive(true);
    else equipWeapon(true);
    markDirty();
    refreshHud();
  }

  function setLevitate(on) {
    if (on && !S.active) setActive(true);
    if (on === S.levitate) return;
    S.levitate = on;
    const ph = host.physics;
    if (on) {
      S.savedGravity = ph.getGravity ? ph.getGravity() : 196.2;
      if (ph.setGravity) ph.setGravity(0);
      S.hoverH = HOVER_H;
      S.hoverY = null;
      sfx.play("levitate", { at: host.feet() });
      const f = host.feet();
      fx.ring(f, 7, hexRgb(MODES[S.mode].colors.primary), 0.9);
      fx.burst(f, 30, { t: TILE.glow, c: (i) => hsl(i / 30, 1, 0.65), life: 0.9, s: 1.2, s1: 0.2, speed: 9, flat: true, drag: 1.2 });
    } else {
      if (ph.setGravity && S.savedGravity != null) ph.setGravity(S.savedGravity);
      S.savedGravity = null;
      sfx.play("land", { at: host.feet() });
    }
    markDirty();
    refreshHud();
  }

  function equipCharacter(seed) {
    if (!S.role) return;
    if (seed === 0) { S.character = 0; }
    else if (seed != null) S.character = seed >>> 0;
    dressRig(local, host.rig, S.character, S.mode);
    markDirty();
    refreshHud();
  }

  function dressRig(slot, root, seed, mode) {
    const key = seed ? `${mode}:${seed}` : "";
    if (slot.costumeKey === key) return;
    if (slot.costume) { try { slot.costume(); } catch { /* rig already gone */ } slot.costume = null; }
    slot.costumeKey = key;
    if (!seed || !root) return;
    slot.costume = models.dress(root, characterParams(mode, seed));
  }

  // ---- weapons on arms ------------------------------------------------------------------
  function equipWeapon(force) {
    mountWeapon(local, host.rig, S.weapon, S.mode, force);
    sfx.play("equip");
    S.action = { kind: "draw", t: 0 };
  }
  function unequipWeapon() { unmount(local); }

  function mountWeapon(slot, root, weaponId, mode, force) {
    const key = weaponId + ":" + mode;
    if (!force && slot.wkey === key && slot.holder) return;
    unmount(slot);
    const arm = joint(root, "rightArm");
    if (!arm) return;
    slot.built = models.weapon(weaponId, mode, MODES[mode].colors);
    slot.holder = models.mountOnArm(arm, slot.built);
    slot.wkey = key;
    // Catalog gear in the same hand would poke through: hide it while a CMD weapon is out.
    const gear = root.getObjectByName("GearAnchor");
    if (gear && gear.visible) { gear.visible = false; slot.gearHidden = gear; }
  }
  function unmount(slot) {
    if (slot.holder && slot.holder.parent) slot.holder.parent.remove(slot.holder);
    slot.holder = null; slot.built = null; slot.wkey = "";
    if (slot.gearHidden) { slot.gearHidden.visible = true; slot.gearHidden = null; }
  }

  // ---- auras ----------------------------------------------------------------------------
  const ringGeo = (() => {
    const g = new THREE.TorusGeometry(2.2, 0.07, 6, 72);
    const pos = g.attributes.position;
    const col = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const a = Math.atan2(pos.getY(i), pos.getX(i));
      const c = hsl(a / (Math.PI * 2), 1, 0.6);
      col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2];
    }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    return g;
  })();
  const ringMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
  const discTex = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d");
    for (let i = 0; i < 360; i += 2) {
      const [r, gg, b] = hsl(i / 360, 1, 0.6);
      g.fillStyle = `rgb(${r * 255 | 0},${gg * 255 | 0},${b * 255 | 0})`;
      g.beginPath(); g.moveTo(64, 64); g.arc(64, 64, 64, (i * Math.PI) / 180, ((i + 2.5) * Math.PI) / 180); g.fill();
    }
    g.globalCompositeOperation = "destination-in";
    const gr = g.createRadialGradient(64, 64, 8, 64, 64, 64);
    gr.addColorStop(0, "rgba(0,0,0,0)"); gr.addColorStop(0.55, "rgba(0,0,0,0.9)"); gr.addColorStop(0.75, "rgba(0,0,0,0.5)"); gr.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c);
    return t;
  })();
  const discMat = new THREE.MeshBasicMaterial({ map: discTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const discGeo = new THREE.PlaneGeometry(1, 1);
  const beamGeo = new THREE.CylinderGeometry(0.9, 2.2, 1, 24, 1, true);
  beamGeo.translate(0, -0.5, 0);

  function makeAura(mode) {
    const g = new THREE.Group();
    g.name = "CmdAura";
    const r1 = new THREE.Mesh(ringGeo, ringMat); r1.position.y = 2.4; r1.rotation.x = Math.PI / 2 - 0.35;
    const r2 = new THREE.Mesh(ringGeo, ringMat); r2.position.y = 3.2; r2.rotation.x = Math.PI / 2 + 0.3; r2.scale.setScalar(0.82);
    const r3 = new THREE.Mesh(ringGeo, ringMat); r3.position.y = 1.2; r3.rotation.x = Math.PI / 2; r3.scale.setScalar(1.15);
    const disc = new THREE.Mesh(discGeo, discMat); disc.rotation.x = -Math.PI / 2; disc.scale.setScalar(6.5); disc.position.y = 0.08;
    const beamMat = new THREE.MeshBasicMaterial({ color: MODES[mode].colors.glow, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    g.add(r1, r2, r3, disc, beam);
    for (const m of [r1, r2, r3, disc, beam]) m.renderOrder = 18;
    scene.add(g);
    return { group: g, r1, r2, r3, disc, beam, beamMat, mode, emit: 0, boltT: 0, hue: Math.random() };
  }
  function buildLocalAura() { if (!local.aura) local.aura = makeAura(S.mode); }
  function dropAura(slot) {
    if (!slot.aura) return;
    scene.remove(slot.aura.group);
    slot.aura.beamMat.dispose();
    slot.aura = null;
  }

  // Aura per step: spin the rings, glow the floor, and emit the mode's particles around the
  // player. `feetY` / `groundY` come from the levitation probe so the floor glow stays ON
  // the floor while the player hovers above it.
  function stepAura(a, feet, groundY, dt, rate, lev) {
    const g = a.group;
    g.position.set(feet[0], feet[1], feet[2]);
    a.r1.rotation.z += dt * 1.6; a.r2.rotation.z -= dt * 2.1; a.r3.rotation.z += dt * 0.9;
    const t = S.time;
    a.r1.position.y = 2.4 + Math.sin(t * 2.2) * 0.25;
    a.r2.position.y = 3.3 + Math.sin(t * 1.7 + 1) * 0.25;
    const drop = Math.max(0, feet[1] - groundY);
    a.disc.position.y = 0.08 - drop;
    a.disc.rotation.z += dt * 0.8;
    a.disc.scale.setScalar(6 + Math.sin(t * 3) * 0.4 + (lev ? 1.2 : 0));
    a.beam.scale.set(1, Math.max(0.01, drop), 1);
    a.beamMat.opacity += ((lev && drop > 0.5 ? 0.22 : 0) - a.beamMat.opacity) * Math.min(1, dt * 4);
    a.emit += dt * rate;
    const C = MODES[a.mode].colors;
    const P = hexRgb(C.primary), SC = hexRgb(C.secondary), A = hexRgb(C.accent);
    while (a.emit >= 1) {
      a.emit -= 1;
      a.hue = (a.hue + 0.031) % 1;
      const ang = Math.random() * Math.PI * 2;
      const r = 1.6 + Math.random() * 0.9;
      const p = [feet[0] + Math.cos(ang) * r, feet[1] + Math.random() * 4.5, feet[2] + Math.sin(ang) * r];
      // the rainbow, always
      fx.add.emit({ p, v: [-Math.sin(ang) * 2.5, 1.6 + Math.random() * 1.5, Math.cos(ang) * 2.5], c: hsl(a.hue, 1, 0.62), life: 1.1 + Math.random() * 0.6, s: 0.55, s1: 0.1, t: Math.random() < 0.5 ? TILE.sparkle : TILE.glow, spin: 2 });
      const roll = Math.random();
      if (a.mode === "jazz") {
        if (roll < 0.25) fx.add.emit({ p, v: [0, 1.4, 0], c: Math.random() < 0.5 ? P : SC, life: 2, s: 0.9, s1: 0.7, t: Math.random() < 0.5 ? TILE.note : TILE.notes, r: 0, spin: 0.6, drag: 0.4 });
        else if (roll < 0.4) fx.mix.emit({ p: [feet[0] + (Math.random() - 0.5) * 2, groundY + 0.3, feet[2] + (Math.random() - 0.5) * 2], v: [0, 0.8, 0], c: [0.45, 0.3, 0.7], life: 2.4, s: 1.6, s1: 3.6, a: 0.35, t: TILE.smoke, spin: 0.4 });
      } else if (a.mode === "pop") {
        if (roll < 0.3) fx.add.emit({ p, v: [0, 1.2, 0], c: Math.random() < 0.5 ? P : A, life: 1.4, s: 0.7, s1: 0.2, t: Math.random() < 0.5 ? TILE.heart : TILE.star, r: 0, spin: 1.5 });
        else if (roll < 0.45) fx.mix.emit({ p, v: [(Math.random() - 0.5) * 2, 0.6, (Math.random() - 0.5) * 2], c: hsl(Math.random(), 0.9, 0.6), life: 1.8, s: 0.25, t: TILE.confetti, g: 2, spin: 8, drag: 0.8 });
      } else if (a.mode === "rock") {
        if (roll < 0.55) fx.add.emit({ p: [feet[0] + Math.cos(ang) * 1.3, groundY + 0.2, feet[2] + Math.sin(ang) * 1.3], v: [0, 3 + Math.random() * 3, 0], c: [1, 0.75, 0.3], c1: [0.9, 0.12, 0.02], life: 0.7, s: 1.5, s1: 0.4, t: TILE.flame, r: 0, drag: 0.5 });
        else if (roll < 0.65) fx.mix.emit({ p: [feet[0], groundY + 0.5, feet[2]], v: [(Math.random() - 0.5) * 1.5, 2, (Math.random() - 0.5) * 1.5], c: [0.18, 0.16, 0.16], life: 1.6, s: 1.2, s1: 3, a: 0.4, t: TILE.smoke });
      } else if (roll < 0.25) {
        fx.add.emit({ p, v: [0, 0.8, 0], c: A, life: 3, s: 0.8, s1: 1.1, t: TILE.bubble, drag: 0.3, spin: 0.3 });
      } else if (roll < 0.35) {
        fx.mix.emit({ p: [p[0], p[1] + 2, p[2]], v: [(Math.random() - 0.5) * 1.5, -0.6, (Math.random() - 0.5) * 1.5], c: Math.random() < 0.5 ? [0.45, 0.75, 0.4] : SC, life: 3, s: 0.6, t: TILE.leaf, spin: 2 });
      }
    }
    if (a.mode === "rock") {
      a.boltT -= dt;
      if (a.boltT <= 0) {
        a.boltT = 0.18 + Math.random() * 0.4;
        const an = Math.random() * Math.PI * 2;
        fx.bolt([feet[0] + Math.cos(an) * 1.8, feet[1] + 4.6, feet[2] + Math.sin(an) * 1.8], [feet[0] + Math.cos(an + 1) * 2.2, feet[1] + 0.5, feet[2] + Math.sin(an + 1) * 2.2], 0.45);
      }
    }
  }

  // ---- poses ----------------------------------------------------------------------------
  // Runs AFTER the avatar animator each step, so it owns the arms/legs it touches for this
  // frame. Arms are switched to YXZ order while posed (yaw toward the target after the aim
  // swing) and put back the moment they are not.
  function pose(root, o) {
    const ra = joint(root, "rightArm"), la = joint(root, "leftArm");
    const rl = joint(root, "rightLeg"), ll = joint(root, "leftLeg");
    if (!ra || !la) return;
    if (!o) {
      for (const j of [ra, la]) { if (j.rotation.order !== "XYZ" || j.rotation.y || j.rotation.z) { j.rotation.order = "XYZ"; j.rotation.y = 0; j.rotation.z = 0; } }
      if (root.rotation.x) root.rotation.x = 0;
      return;
    }
    ra.rotation.order = "YXZ"; la.rotation.order = "YXZ";
    const t = S.time;
    if (o.lev) {
      const sway = Math.sin(t * 1.8) * 0.06;
      if (ll) ll.rotation.x = 0.42 + sway;
      if (rl) rl.rotation.x = -0.12 - sway;
      root.rotation.order = "YXZ";
      root.rotation.x += ((o.lean || 0) - root.rotation.x) * 0.15;
    } else if (root.rotation.x) root.rotation.x *= 0.8;
    if (!o.weapon) {
      // No weapon: the arms float out to the sides, palms down, breathing.
      const w = Math.sin(t * 2) * 0.08;
      ra.rotation.set(0.25 + w, 0, 0.85 + w);
      la.rotation.set(0.25 - w, 0, -0.85 - w);
      return;
    }
    const aimX = Math.PI / 2 + (o.pitch || 0) + (o.recoil || 0);
    const yaw = clamp(o.yawOff || 0, -1, 1);
    const k = o.kind || "aim";
    if (k === "draw") {
      const e = 1 - Math.pow(1 - clamp(o.t / 0.3, 0, 1), 3);
      ra.rotation.set(aimX * e, yaw * e, 0);
    } else if (k === "windup") {
      const e = clamp(o.t / 0.18, 0, 1);
      ra.rotation.set(aimX + (-0.9 - aimX) * e, yaw, 0.15 * e);
    } else if (k === "throw") {
      const e = clamp(o.t / 0.16, 0, 1);
      ra.rotation.set(-0.9 + (2.7 + 0.9) * e, yaw, 0.15 * (1 - e));
    } else if (k === "follow") {
      const e = clamp(o.t / 0.25, 0, 1);
      ra.rotation.set(2.7 + (aimX - 2.7) * e, yaw, 0);
    } else if (k === "charge") {
      const e = clamp(o.t / 0.22, 0, 1);
      ra.rotation.set(aimX - 0.35 * e, yaw, 0);
    } else if (k === "thrust") {
      const e = clamp(o.t / 0.14, 0, 1);
      ra.rotation.set(aimX - 0.35 + 0.5 * Math.sin(e * Math.PI), yaw, 0);
    } else ra.rotation.set(aimX, yaw, 0);
    if (o.twoHanded) la.rotation.set(aimX - 0.05, yaw - 0.55, 0);
    else if (o.weaponId === "orb" && (k === "charge" || k === "thrust")) la.rotation.set(aimX - 0.2, yaw - 0.5, 0);
    else la.rotation.set(0.15 + Math.sin(t * 2) * 0.05, 0, -0.25);
  }

  // ---- aiming ---------------------------------------------------------------------------
  const tmpV = new THREE.Vector3();
  function chestOf(p) { return [p.pos[0], p.pos[1] + 2.6, p.pos[2]]; }
  function aim(from, yaw) {
    const fwd = [Math.sin(yaw), 0, Math.cos(yaw)];
    let pitch = 0;
    if (host.camera) {
      host.camera.getWorldDirection(tmpV);
      // The follow camera looks DOWN at the avatar (about -0.35 rad at rest), so that is
      // "level"; tilting the camera up or down from there aims up or down.
      pitch = clamp((Math.asin(clamp(tmpV.y, -1, 1)) + 0.35) * 0.9, -0.35, 0.6);
    }
    let best = null, bestD = Infinity;
    const me = selfId();
    for (const p of roster()) {
      if (!p.pos || p.id === me) continue;
      const c = chestOf(p);
      const d = [c[0] - from[0], c[1] - from[1], c[2] - from[2]];
      const dist = len3(d);
      if (dist > LOCK_RANGE || dist < 1) continue;
      const n = norm(d);
      const cosA = n[0] * fwd[0] + n[2] * fwd[2];
      if (cosA < LOCK_COS) continue;
      if (dist < bestD) { bestD = dist; best = { peer: p, dir: n }; }
    }
    if (best) {
      const hy = Math.atan2(best.dir[0], best.dir[2]);
      let yawOff = hy - yaw;
      while (yawOff > Math.PI) yawOff -= Math.PI * 2;
      while (yawOff < -Math.PI) yawOff += Math.PI * 2;
      return { dir: best.dir, pitch: Math.asin(clamp(best.dir[1], -1, 1)), yawOff, target: best.peer.id };
    }
    const cp = Math.cos(pitch);
    return { dir: [fwd[0] * cp, Math.sin(pitch), fwd[2] * cp], pitch, yawOff: 0, target: "" };
  }

  // ---- firing ---------------------------------------------------------------------------
  function muzzleWorld(slot, root) {
    if (!slot.built || !slot.built.muzzle) return add3(host.feet(), [0, 3, 0]);
    root.updateMatrixWorld(true);
    slot.built.muzzle.getWorldPosition(tmpV);
    return [tmpV.x, tmpV.y, tmpV.z];
  }

  function fire() {
    if (!S.role || S.banned) return;
    if (!S.active) { setActive(true); return; }
    if (S.cooldown > 0 || (S.action && S.action.kind !== "draw")) return;
    if (!canUseWeapon(S.role, S.weapon)) return;
    const w = WEAPONS[S.weapon];
    S.cooldown = w.cooldown * (S.mode === "chill" ? 1.15 : S.mode === "rock" ? 0.85 : 1);
    if (S.weapon === "orb") { S.action = { kind: "charge", t: 0 }; sfx.play("orbCharge", { at: host.feet() }); }
    else if (S.weapon === "bomb") { S.action = { kind: "windup", t: 0 }; }
    else { launchLocal(S.weapon); S.action = { kind: "aim", t: 0 }; }
    refreshHud();
  }

  function launchLocal(weapon) {
    const yaw = host.yaw();
    const from = muzzleWorld(local, host.rig);
    const a = aim(from, yaw);
    S.aim = a;
    const seq = S.seq++;
    spawnProjectile({ owner: "me", ownerPeer: null, weapon, mode: S.mode, origin: from, dir: a.dir, seq, aim: a.target });
    pushFx(shotEvent(seq, weapon, from, a.dir, a.target));
    muzzleFx(weapon, from, a.dir, S.mode, local);
    if (weapon === "rocket") { S.recoilV = 5.5; if (S.mode === "rock" && !S.inBurst) { S.burst.push(0.13, 0.26); } }
    if (weapon === "turkey") S.recoilV = 7.5;
    if (weapon === "orb") S.recoilV = 2;
    if (local.built && local.built.loaded && weapon !== "bomb") local.built.loaded.visible = false;
    host.shake && host.shake(weapon === "rocket" || weapon === "turkey" ? 0.35 : 0.12, 0.15);
  }

  function muzzleFx(weapon, from, dir, mode, slot) {
    const C = MODES[mode].colors;
    if (weapon === "rocket") {
      sfx.play("rocketLaunch", { at: from });
      fx.flash(add3(from, mul3(dir, 0.6)), 1.2, [1, 0.8, 0.4]);
      fx.burst(from, 14, { mix: true, t: TILE.smoke, c: [0.75, 0.73, 0.7], life: 1.5, s: 1, s1: 3.2, a: 0.55, speed: 3, drag: 1.5, up: 0.3 });
      if (slot.built && slot.built.rear) {
        slot.built.rear.getWorldPosition(tmpV);
        const r = [tmpV.x, tmpV.y, tmpV.z];
        for (let i = 0; i < 16; i++) fx.add.emit({ p: r, v: [-dir[0] * 14 + (Math.random() - 0.5) * 5, -dir[1] * 14 + (Math.random() - 0.5) * 5, -dir[2] * 14 + (Math.random() - 0.5) * 5], c: [1, 0.85, 0.5], c1: [0.8, 0.2, 0], life: 0.35, s: 1.4, s1: 2.2, t: TILE.flame, drag: 3 });
        fx.burst(r, 10, { mix: true, t: TILE.smoke, c: [0.6, 0.58, 0.55], life: 1.8, s: 1.5, s1: 4, a: 0.5, speed: 4, drag: 1.4 });
      }
    } else if (weapon === "turkey") {
      sfx.play("turkeyFire", { at: from });
      fx.burst(from, 16, { mix: true, t: TILE.smoke, c: [0.92, 0.9, 0.86], life: 1.2, s: 1, s1: 3, a: 0.6, speed: 5, drag: 2 });
      fx.burst(from, 8, { mix: true, t: TILE.feather, c: [0.6, 0.4, 0.25], life: 1.8, s: 0.6, speed: 6, g: 3, drag: 1.5, spin: 4 });
    } else if (weapon === "orb") {
      sfx.play("orbFire", { at: from });
      fx.burst(from, 18, { t: TILE.spark, c: hexRgb(C.primary), c1: hexRgb(C.accent), life: 0.4, s: 0.5, s1: 0.1, speed: 10, drag: 2 });
    } else if (weapon === "bomb") {
      sfx.play("throw", { at: from });
    }
  }

  // ---- projectiles ----------------------------------------------------------------------
  // One record per live projectile, local or remote. Remote ones are DRAWN only: they
  // never generate hits (only the shooter's client does), and an "x" event from the
  // shooter overrides wherever this client's copy thought it would blow up.
  const pools = new Map(); // key -> [model]
  function takeModel(weapon, mode, variant) {
    const key = weapon === "turkey" ? `turkey:${variant}` : `${weapon}:${mode}`;
    let list = pools.get(key);
    if (!list) { list = []; pools.set(key, list); }
    let m = list.find((x) => !x.busy);
    if (!m) {
      if (list.length >= 10) return null;
      const C = MODES[mode].colors;
      if (weapon === "rocket") m = models.rocketModel(C);
      else if (weapon === "orb") m = models.orbModel(C);
      else if (weapon === "bomb") m = models.bombModel(mode, C);
      else if (variant === "live") m = models.turkeyLive();
      else m = { group: models.turkeyRoast(1) };
      m.key = key;
      scene.add(m.group);
      list.push(m);
    }
    m.busy = true;
    m.group.visible = true;
    m.group.scale.setScalar(weapon === "orb" && mode === "rock" ? 1.5 : weapon === "orb" && mode === "chill" ? 1.3 : 1);
    return m;
  }
  function freeModel(m) { if (!m) return; m.busy = false; m.group.visible = false; }

  function spawnProjectile(o) {
    if (projectiles.length >= PROJ_CAP) return null;
    const r = rng((o.seq * 2654435761) >>> 0);
    const variant = o.weapon === "turkey" ? (o.seq % 2 ? "roast" : "live") : "";
    const model = takeModel(o.weapon, o.mode, variant);
    if (!model) return null;
    const d = norm(o.dir);
    const P = {
      ...o, variant, model, r,
      pos: o.origin.slice(), vel: [0, 0, 0], age: 0, life: 4, bounces: 0, fuse: 0,
      spin: [(r() - 0.5) * 10, (r() - 0.5) * 10, (r() - 0.5) * 10], rot: [0, 0, 0],
      base: d, split: false, dead: false, size: 1, trailT: 0,
    };
    const m = o.mode;
    if (o.weapon === "orb") {
      const sp = m === "rock" ? 62 : m === "chill" ? 20 : m === "jazz" ? 36 : 38;
      P.vel = mul3(d, sp); P.life = m === "chill" ? 6 : 3.5; P.home = m === "chill" ? 5 : 2.2;
    } else if (o.weapon === "bomb") {
      P.vel = add3(mul3(d, 30), [0, 13, 0]); P.g = 55; P.fuse = o.small ? 0.9 : 1.7; P.life = 6; P.size = o.small ? 0.6 : 1;
      if (m === "chill") { P.g = 32; P.vel = add3(mul3(d, 24), [0, 12, 0]); }
    } else if (o.weapon === "rocket") {
      P.vel = mul3(d, m === "chill" ? 24 : 32); P.accel = m === "chill" ? 14 : 75; P.max = m === "chill" ? 38 : 95; P.g = m === "chill" ? 6 : 0; P.life = 4.5;
    } else {
      P.vel = add3(mul3(d, 44), [0, 9, 0]); P.g = 38; P.life = 5;
      if (o.owner === "me" || Math.random() < 0.5) sfx.play("gobble", { at: o.origin });
    }
    if (P.model.group.scale.x !== 1 && o.small) P.model.group.scale.setScalar(0.6);
    else if (o.small) P.model.group.scale.setScalar(0.6);
    P.model.group.position.set(P.pos[0], P.pos[1], P.pos[2]);
    projectiles.push(P);
    return P;
  }

  const UP = new THREE.Vector3(0, 1, 0);
  const qTmp = new THREE.Quaternion();
  const vTmp = new THREE.Vector3();
  function orient(group, vel) {
    vTmp.set(vel[0], vel[1], vel[2]);
    if (vTmp.lengthSq() < 1e-6) return;
    vTmp.normalize();
    qTmp.setFromUnitVectors(new THREE.Vector3(0, 0, 1), vTmp);
    group.quaternion.copy(qTmp);
  }

  function peerById(id) { for (const p of roster()) if (p.id === id) return p; return null; }

  function stepProjectile(P, dt) {
    P.age += dt;
    const m = P.mode;
    const C = MODES[m].colors;
    // homing (orbs) toward the locked target, or the nearest peer ahead
    if (P.weapon === "orb" && P.aim) {
      const tp = P.aim === selfId() ? { pos: host.feet() } : peerById(P.aim);
      if (tp && tp.pos) {
        const want = norm(sub3(chestOf(tp), P.pos));
        const sp = len3(P.vel);
        const k = Math.min(1, P.home * dt);
        P.vel = mul3(norm(add3(mul3(norm(P.vel), 1 - k), mul3(want, k))), sp);
      }
    }
    if (P.g) P.vel[1] -= P.g * dt;
    if (P.weapon === "rocket" && P.accel) {
      const sp = Math.min(P.max, len3(P.vel) + P.accel * dt);
      P.vel = mul3(norm(P.vel), sp);
    }
    let step = mul3(P.vel, dt);
    // Jazz swings: orbs weave, rockets corkscrew — an offset added on top of the flight.
    if (m === "jazz" && (P.weapon === "orb" || P.weapon === "rocket")) {
      const side = norm([P.base[2], 0, -P.base[0]]);
      const amp = P.weapon === "orb" ? 2.2 : 0.9;
      const f = P.weapon === "orb" ? 7 : 14;
      const wNow = Math.sin(P.age * f) * amp, wPrev = Math.sin((P.age - dt) * f) * amp;
      step = add3(step, mul3(side, wNow - wPrev));
      if (P.weapon === "rocket") { const up = Math.cos(P.age * f) * amp - Math.cos((P.age - dt) * f) * amp; step[1] += up; }
    }
    const dist = len3(step);
    const hit = dist > 1e-4 && host.physics.raycast ? host.physics.raycast(P.pos, step, dist + 0.35) : null;
    if (hit) {
      if ((P.weapon === "bomb") || (P.weapon === "orb" && m === "pop" && P.bounces < 3 && hit.normal && hit.normal[1] > 0.5)) {
        const n = hit.normal || [0, 1, 0];
        const vn = P.vel[0] * n[0] + P.vel[1] * n[1] + P.vel[2] * n[2];
        const e = P.weapon === "bomb" ? 0.45 : 0.9;
        P.vel = sub3(P.vel, mul3(n, (1 + e) * vn));
        if (P.weapon === "bomb") { P.vel[0] *= 0.75; P.vel[2] *= 0.75; }
        P.pos = add3(hit.point, mul3(n, 0.5));
        P.bounces++;
        if (P.bounces < 6 && Math.abs(vn) > 4) sfx.play("bounce", { at: P.pos, volume: 0.7 });
        if (P.weapon === "bomb" && m === "jazz" && !P.split && !P.small) {
          P.split = true;
          if (P.owner === "me") {
            for (const off of [-0.5, 0.5]) {
              const seq = S.seq++;
              const dir = norm([P.vel[0] + Math.cos(off) * 6 * Math.sign(off), Math.abs(P.vel[1]) + 6, P.vel[2] + Math.sin(off) * 6]);
              spawnProjectile({ owner: "me", ownerPeer: null, weapon: "bomb", mode: m, origin: P.pos.slice(), dir, seq, aim: "", small: true });
              pushFx(shotEvent(seq, "bomb", P.pos, dir, "s"));
            }
          }
        }
      } else {
        P.pos = hit.point.slice();
        return explodeProjectile(P);
      }
    } else P.pos = add3(P.pos, step);
    // proximity to people (only for things this client fired: it decides its own hits)
    const near = P.weapon === "turkey" ? 2.6 : P.weapon === "orb" ? 2.2 + (P.model.group.scale.x - 1) : 2.0;
    if (P.owner === "me") {
      const me = selfId();
      for (const p of roster()) {
        if (!p.pos || p.id === me) continue;
        if (len3(sub3(chestOf(p), P.pos)) < near) return explodeProjectile(P);
      }
    } else if (len3(sub3(add3(host.feet(), [0, 2.6, 0]), P.pos)) < near) {
      // the shooter's client will report the hit; draw the impact here now so it lines up
      return explodeProjectile(P);
    }
    if (P.weapon === "bomb") { P.fuse -= dt; if (P.fuse <= 0) return explodeProjectile(P); }
    if (P.age >= P.life) return explodeProjectile(P);

    // pose + trail
    const g = P.model.group;
    g.position.set(P.pos[0], P.pos[1], P.pos[2]);
    P.trailT += dt;
    if (P.weapon === "rocket") {
      orient(g, P.vel);
      if (P.model.flame) P.model.flame.scale.set(1, 1, 0.7 + Math.random() * 0.6);
      const back = sub3(P.pos, mul3(norm(P.vel), 1.3));
      fx.add.emit({ p: back, v: mul3(norm(P.vel), -6), c: [1, 0.85, 0.45], c1: [0.9, 0.2, 0], life: 0.25, s: 0.9, s1: 1.6, t: TILE.flame, drag: 2 });
      if (m === "pop") fx.add.emit({ p: back, v: [0, 0.3, 0], c: hsl(P.age * 1.5, 1, 0.6), life: 1.3, s: 0.9, s1: 0.3, t: TILE.star, spin: 2 });
      else fx.mix.emit({ p: back, v: [(Math.random() - 0.5) * 1.2, 0.8, (Math.random() - 0.5) * 1.2], c: [0.82, 0.8, 0.78], c1: [0.6, 0.6, 0.6], life: 2.2, s: 0.8, s1: 2.8, a: 0.55, t: TILE.smoke, drag: 0.8, spin: 0.5 });
    } else if (P.weapon === "orb") {
      for (const sp of P.model.spinners || []) { sp.rotation.x += dt * 5; sp.rotation.y += dt * 7; }
      g.scale.setScalar(g.scale.x * (1 + Math.sin(P.age * 20) * 0.01));
      fx.add.emit({ p: P.pos.slice(), v: [0, 0, 0], c: hexRgb(C.primary), life: 0.45, s: 1.3 * g.scale.x, s1: 0.2, t: TILE.glow });
      if (m === "rock" && Math.random() < 0.5) fx.bolt(P.pos, add3(P.pos, [(Math.random() - 0.5) * 5, (Math.random() - 0.5) * 5, (Math.random() - 0.5) * 5]), 0.5);
      if (m === "pop" || m === "chill") fx.add.emit({ p: P.pos.slice(), v: [0, 0.5, 0], c: hexRgb(C.accent), life: 0.8, s: 0.5, t: m === "pop" ? TILE.heart : TILE.bubble });
    } else if (P.weapon === "bomb") {
      P.rot[0] += P.spin[0] * dt * 0.5; P.rot[2] += P.spin[2] * dt * 0.5;
      g.rotation.set(P.rot[0], 0, P.rot[2]);
      if (P.model.spark) {
        P.model.spark.getWorldPosition(vTmp);
        fx.add.emit({ p: [vTmp.x, vTmp.y, vTmp.z], v: [(Math.random() - 0.5) * 4, 2 + Math.random() * 3, (Math.random() - 0.5) * 4], c: [1, 0.85, 0.4], c1: [1, 0.3, 0], life: 0.3, s: 0.35, s1: 0.05, t: TILE.spark, g: 6 });
        P.model.spark.scale.setScalar(0.06 + Math.random() * 0.06);
      }
      if (P.trailT > 0.5) { P.trailT = 0; sfx.play("fuse", { at: P.pos, volume: 0.5, dur: 0.5 }); }
    } else {
      // Turkeys tumble end over end; the live ones flap like mad.
      P.rot[0] += P.spin[0] * dt; P.rot[1] += P.spin[1] * dt * 0.5; P.rot[2] += P.spin[2] * dt * 0.3;
      g.rotation.set(P.rot[0], P.rot[1], P.rot[2]);
      if (P.model.wings) P.model.wings.forEach((w, i) => { w.rotation.z = Math.sin(P.age * 28) * 0.9 * (i ? -1 : 1); });
      if (Math.random() < 0.25) fx.mix.emit({ p: P.pos.slice(), v: [(Math.random() - 0.5) * 2, 0.5, (Math.random() - 0.5) * 2], c: P.variant === "live" ? [0.45, 0.3, 0.18] : [0.95, 0.85, 0.7], life: 1.6, s: 0.5, t: TILE.feather, g: 2, drag: 1.4, spin: 4 });
      if (P.variant === "roast" && Math.random() < 0.4) fx.mix.emit({ p: P.pos.slice(), v: [0, -1, 0], c: [0.62, 0.36, 0.1], life: 0.7, s: 0.3, t: TILE.drop, g: 25 });
      if (P.variant === "roast" && Math.random() < 0.3) fx.mix.emit({ p: P.pos.slice(), v: [0, 1.5, 0], c: [0.95, 0.95, 0.95], life: 1.2, s: 0.6, s1: 1.8, a: 0.35, t: TILE.smoke });
    }
    return false;
  }

  function explodeProjectile(P, at) {
    if (P.dead) return true;
    P.dead = true;
    const where = at || P.pos;
    const w = WEAPONS[P.weapon];
    const C = MODES[P.mode].colors;
    const big = P.weapon === "bomb" ? (P.mode === "rock" ? 1.6 : P.mode === "chill" ? 0.9 : 1.15) * P.size
      : P.weapon === "rocket" ? (P.mode === "chill" ? 0.85 : 1.25) : P.weapon === "orb" ? (P.mode === "rock" ? 1.05 : 0.75) : 0.8;
    fx.explode(where, { size: big, mode: P.mode, palette: C, kind: P.weapon });
    if (P.weapon === "turkey") { sfx.play("splat", { at: where }); if (Math.random() < 0.7) sfx.play("gobble", { at: where, volume: 0.8 }); }
    else sfx.play("explosion", { at: where, volume: Math.min(1.3, big) });
    const me = add3(host.feet(), [0, 2.6, 0]);
    const dMe = len3(sub3(me, where));
    if (host.shake && dMe < 40) host.shake(clamp((1 - dMe / 40) * 1.2 * big, 0.05, 1.4), 0.35);
    if (P.owner === "me") {
      pushFx(blastEvent(P.seq, P.weapon, where));
      const radius = w.radius * (P.weapon === "bomb" && P.mode === "rock" ? 1.4 : 1) * (P.size || 1);
      const myId = selfId();
      for (const p of roster()) {
        if (!p.pos || p.id === myId) continue;
        if (len3(sub3(chestOf(p), where)) > radius) continue;
        const key = p.id + ":" + P.seq;
        if (seenHits.has(key)) continue;
        seenHits.add(key);
        S.hits.push(hitEvent(P.seq, p.id, P.weapon, where));
        if (S.hits.length > HIT_RING) S.hits.shift();
        markDirty();
        if (P.weapon === "turkey") banPeer(p);
      }
      // your own blast throws you too — rocket jumping is allowed (not by your own turkey)
      if (P.weapon !== "turkey" && dMe < radius * 0.8) fling(where, w.power * 0.55, P.mode, false);
    }
    freeModel(P.model);
    return true;
  }

  // ---- being hit ------------------------------------------------------------------------
  function fling(from, power, mode, ko) {
    const me = host.feet();
    let dx = me[0] - from[0], dz = me[2] - from[2];
    const l = Math.hypot(dx, dz) || 1;
    dx /= l; dz /= l;
    const up = mode === "chill" ? 95 : 70;
    if (S.levitate) setLevitate(false);
    if (ko && host.physics.kill) { host.physics.kill("cmd"); return; }
    try { host.physics.launch([dx * 55 * power, up * power, dz * 55 * power]); } catch { /* no physics */ }
  }

  function takeHit(hit, shooter, verdict) {
    fling(hit.at, verdict.fling, decodeState(shooter.state && shooter.state.cmd)?.mode || "rock", cmd.knockout && verdict.fling >= 1.3);
    host.shake && host.shake(1.2, 0.4);
    if (host.audio && host.audio.playSfx) host.audio.playSfx("oof");
    if (verdict.ban) { bannedMe(shooter); return; }
    if (S.time - S.lastHitToast > 1.5) {
      S.lastHitToast = S.time;
      host.ui.toast({ title: `💥 ${shooter.name || "Someone"} got you with ${WEAPONS[hit.weapon].name.toLowerCase()}!`, icon: WEAPONS[hit.weapon].icon });
    }
  }

  function bannedMe(shooter) {
    if (S.banned) return;
    S.banned = true;
    host.ui.toast({ title: `🦃 ${shooter.name || "The developer"} hit you with the Turkey Blaster — you are banned from this map.`, icon: "🚫", duration: 5000 });
    // A guest has no account the server could ban, so this device remembers it (24 h).
    try {
      if (place.saves && typeof place.saves.load === "function") {
        const old = place.saves.load() || {};
        place.saves.save({ ...old, cmdBan: { at: Date.now() } });
      }
    } catch { /* storage full: the server-side ban still holds for an account */ }
    setTimeout(() => { if (host.ui.goHome) host.ui.goHome(); }, 1800);
  }

  async function banPeer(p) {
    const who = p.name || "that player";
    if (place.isLocal || !place.gameId) { host.ui.toast({ title: `🦃 ${who} was turkeyed — publish your map to ban for real.`, icon: "🦃" }); return; }
    if (!p.accountId) { host.ui.toast({ title: `🦃 ${who} is a guest — kicked out (a guest has no account to ban).`, icon: "🚫" }); return; }
    try {
      await host.games.ban(place.gameId, p.accountId, p.name);
      host.ui.toast({ title: `🦃 ${who} is now BANNED from this map. Unban them in CMD → Players & bans.`, icon: "🚫", duration: 5000 });
    } catch (err) {
      host.ui.toast({ title: `Kicked ${who}, but the ban did not save: ${(err && err.message) || "server error"}`, icon: "⚠️" });
    }
  }
  async function loadBans() {
    if (!host.games || !place.gameId || typeof host.games.bans !== "function") return [];
    try { return await host.games.bans(place.gameId); } catch { return []; }
  }
  async function unban(accountId) {
    try { await host.games.unban(place.gameId, accountId); host.ui.toast({ title: "Unbanned — they can come back.", icon: "✅" }); }
    catch (err) { host.ui.toast({ title: (err && err.message) || "Could not unban", icon: "⚠️" }); }
  }
  function setGrant(peerId, on) {
    if (S.role !== "dev") return;
    const p = peerById(peerId);
    if (!p || !p.accountId) return;
    S.grants = S.grants.filter((x) => x !== p.accountId);
    if (on) S.grants.push(p.accountId);
    host.ui.toast({ title: on ? `⚡ ${p.name} can use CMD now` : `${p.name} can no longer use CMD`, icon: "⚡" });
    markDirty();
  }

  // ---- networking -----------------------------------------------------------------------
  function pushFx(e) { S.fx.push(e); if (S.fx.length > FX_RING) S.fx.shift(); markDirty(); }

  function publish(force) {
    if (!host.net || typeof host.net.publish !== "function") return;
    if (!force && (!S.dirty || S.time - S.lastPub < PUBLISH_MIN_S)) return;
    S.dirty = false;
    S.lastPub = S.time;
    const state = encodeState({
      on: S.active, mode: S.mode, weapon: S.weapon, character: S.character, levitate: S.levitate,
      fx: S.fx, hits: S.hits, grants: S.role === "dev" ? S.grants : null,
    });
    try { if (host.net.publishPart) host.net.publishPart("cmd", state); else host.net.publish({ cmd: state }); } catch { /* offline */ }
  }

  function stepPeers(dt) {
    const me = selfId();
    const live = new Set();
    for (const p of roster()) {
      const raw = p.state && p.state.cmd;
      const st = raw ? decodeState(raw) : null;
      const role = st ? peerRole(p) : null;
      let v = peers.get(p.id);
      if (!st || !role) { if (v) dropPeer(p.id, v); continue; }
      live.add(p.id);
      if (!v) {
        // First sight: everything already in their rings happened before we arrived.
        v = { costume: null, costumeKey: "", holder: null, built: null, wkey: "", aura: null, seenShot: new Set(), seenBlast: new Set(), first: true, root: null, action: null, recoil: 0, recoilV: 0 };
        peers.set(p.id, v);
      }
      if (!v.root || !v.root.parent) v.root = scene.children.find((o) => o.userData && o.userData.peerId === p.id) || null;
      v.st = st;
      if (v.first) {
        for (const s of st.shots) v.seenShot.add(s.seq);
        for (const b of st.blasts) v.seenBlast.add(b.seq);
        for (const h of st.hits) seenHits.add(p.id + ">" + h.seq);
        v.first = false;
      }
      // looks
      if (v.root) {
        dressRig(v, v.root, st.character, st.mode);
        if (st.on) {
          const w = canUseWeapon(role, st.weapon) ? st.weapon : "orb";
          if (v.wkey !== w + ":" + st.mode) { mountWeapon(v, v.root, w, st.mode, true); v.action = { kind: "draw", t: 0 }; }
          if (!v.aura || v.aura.mode !== st.mode) { dropAura(v); v.aura = makeAura(st.mode); }
        } else { unmount(v); dropAura(v); }
      }
      // shots
      for (const s of st.shots) {
        if (v.seenShot.has(s.seq)) continue;
        v.seenShot.add(s.seq);
        if (!canUseWeapon(role, s.weapon)) continue;
        spawnProjectile({ owner: "peer", ownerPeer: p.id, weapon: s.weapon, mode: st.mode, origin: s.origin, dir: s.dir, seq: s.seq, aim: s.aim === "s" ? "" : s.aim, small: s.aim === "s" });
        if (s.aim !== "s") {
          muzzleFx(s.weapon, s.origin, s.dir, st.mode, v);
          v.recoilV = s.weapon === "rocket" ? 5.5 : s.weapon === "turkey" ? 7.5 : 2;
          v.action = s.weapon === "bomb" ? { kind: "throw", t: 0 } : s.weapon === "orb" ? { kind: "thrust", t: 0 } : { kind: "aim", t: 0 };
          v.aimDir = s.dir;
        }
      }
      for (const b of st.blasts) {
        if (v.seenBlast.has(b.seq)) continue;
        v.seenBlast.add(b.seq);
        const P = projectiles.find((x) => x.ownerPeer === p.id && x.seq === b.seq && !x.dead);
        if (P) explodeProjectile(P, b.at);
      }
      // hits on ME — decided here, by me
      for (const h of st.hits) {
        const key = p.id + ">" + h.seq;
        if (seenHits.has(key)) continue;
        seenHits.add(key);
        const verdict = acceptHit({ hit: h, shooter: p, myId: me, cmd, authorId: place.authorId, grants: liveGrantsFrom(roster(), place.authorId) });
        if (verdict) takeHit(h, p, verdict);
      }
      // aura + pose
      if (v.root && st.on) {
        if (v.aura) stepAura(v.aura, [v.root.position.x, v.root.position.y, v.root.position.z], groundBelow([v.root.position.x, v.root.position.y, v.root.position.z]), dt, 22, st.levitate);
        v.recoil += v.recoilV * dt; v.recoilV -= (v.recoil * 120 + v.recoilV * 14) * dt;
        if (v.action) { v.action.t += dt; if (v.action.t > 0.6) v.action = null; }
        let pitch = 0, yawOff = 0;
        if (v.aimDir) {
          pitch = Math.asin(clamp(v.aimDir[1], -1, 1));
          let a = Math.atan2(v.aimDir[0], v.aimDir[2]) - v.root.rotation.y;
          while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2;
          yawOff = Math.abs(a) < 1.2 && v.action ? a : 0;
        }
        pose(v.root, { lev: st.levitate, weapon: !!v.holder, weaponId: st.weapon, twoHanded: v.built && v.built.twoHanded, pitch: v.action ? pitch : 0, yawOff, recoil: v.recoil * 0.06, kind: v.action ? v.action.kind : "aim", t: v.action ? v.action.t : 1 });
      } else if (v.root) pose(v.root, null);
    }
    for (const [id, v] of peers) if (!live.has(id)) dropPeer(id, v);
  }

  function dropPeer(id, v) {
    unmount(v);
    dropAura(v);
    if (v.costume) { try { v.costume(); } catch { /* rig gone */ } }
    if (v.root) pose(v.root, null);
    peers.delete(id);
  }

  // ---- levitation -----------------------------------------------------------------------
  function groundBelow(feet) {
    const hit = host.physics.raycast ? host.physics.raycast([feet[0], feet[1] + 0.2, feet[2]], [0, -1, 0], 80) : null;
    return hit ? hit.point[1] : feet[1] - 80;
  }

  function stepLevitation(dt, feet) {
    const ground = groundBelow(feet);
    if (!S.levitate) return ground;
    const jump = host.input && host.input.isJumpHeld && host.input.isJumpHeld();
    S.hoverH = clamp(S.hoverH + (jump ? 9 : -3.5) * dt, HOVER_H, HOVER_MAX);
    const bob = Math.sin(S.time * 2.1) * 0.28;
    let target = ground + S.hoverH + bob;
    if (ground < feet[1] - 60) target = feet[1]; // over the void: hold altitude, do not sink
    const v = host.physics.getVelocity ? host.physics.getVelocity() : [0, 0, 0];
    const vy = clamp((target - feet[1]) * 4.5, -16, 20);
    try { host.physics.launch([v[0], vy, v[2]]); } catch { /* fine */ }
    S.lean = clamp(Math.hypot(v[0], v[2]) / 16, 0, 1) * 0.28;
    return ground;
  }

  // ---- music ----------------------------------------------------------------------------
  function syncMusic() {
    const want = S.active && S.musicOn ? S.mode : null;
    S.musicWanted = want;
    if (!want) {
      if (music.current()) {
        music.stop();
        if (place.music && host.audio && host.audio.playMusic) host.audio.playMusic(place.music);
      }
      return;
    }
    if (music.current() === want) return;
    if (host.audio && host.audio.stopMusic && host.audio.currentTrack && host.audio.currentTrack()) host.audio.stopMusic({ fadeMs: 600 });
    music.play(want);
  }

  // ---- keyboard -------------------------------------------------------------------------
  const queued = [];
  const onKey = (ev) => {
    if (ev.repeat || !S.role) return;
    const t = ev.target;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
    if (document.querySelector(".oof-dialog-overlay, #oof-cmd-sheet")) return;
    const map = { KeyF: "fire", KeyG: "next", KeyL: "lev", Digit1: "w:orb", Digit2: "w:bomb", Digit3: "w:rocket", Digit4: "w:turkey", KeyM: "mode" };
    const a = map[ev.code];
    if (a) queued.push(a);
  };
  if (typeof window !== "undefined") window.addEventListener("keydown", onKey);

  function handleQueued() {
    while (queued.length) {
      const a = queued.shift();
      if (a === "fire") fire();
      else if (a === "lev") setLevitate(!S.levitate);
      else if (a === "mode") setMode(MODE_IDS[(MODE_IDS.indexOf(S.mode) + 1) % MODE_IDS.length]);
      else if (a === "next") {
        const avail = WEAPON_IDS.filter((w) => canUseWeapon(S.role, w));
        selectWeapon(avail[(avail.indexOf(S.weapon) + 1) % avail.length]);
      } else if (a.startsWith("w:")) selectWeapon(a.slice(2));
    }
  }

  // ---- the step -------------------------------------------------------------------------
  function update(dt) {
    if (disposed) return;
    S.time += dt;
    if (host.camera) {
      host.camera.getWorldPosition(tmpV); camPos[0] = tmpV.x; camPos[1] = tmpV.y; camPos[2] = tmpV.z;
      const e = host.camera.matrixWorld.elements; camRight[0] = e[0]; camRight[1] = e[1]; camRight[2] = e[2];
    }
    S.roleT -= dt;
    if (S.roleT <= 0) {
      S.roleT = ROLE_EVERY_S;
      const r = computeRole();
      if (r !== S.role) {
        const had = S.role;
        S.role = r;
        if (!r && S.active) setActive(false);
        if (!r && S.character) equipCharacter(0);
        if (r && !had && !place.isLocal) host.ui.toast({ title: `⚡ You have the ${CMD_NAME}! (${CMD_WIP})`, icon: "⚡", duration: 5000 });
        if (r !== "dev" && S.weapon === "turkey") S.weapon = "orb";
        hud.setVisible(!!r);
        refreshHud();
      }
    }
    handleQueued();
    const feet = host.feet();
    const ground = stepLevitation(dt, feet);

    // local action timeline
    if (S.cooldown > 0) {
      S.cooldown = Math.max(0, S.cooldown - dt);
      if (S.cooldown === 0) {
        if (local.built && local.built.loaded && !local.built.loaded.visible) { local.built.loaded.visible = true; local.built.loaded.scale.setScalar(0.01); S.reloadT = 0; }
        refreshHud();
      }
    }
    if (local.built && local.built.loaded && local.built.loaded.visible && local.built.loaded.scale.x < 0.999) {
      S.reloadT = (S.reloadT || 0) + dt;
      local.built.loaded.scale.setScalar(Math.min(1, S.reloadT / 0.25));
    }
    if (S.burst.length) {
      S.burst = S.burst.map((t) => t - dt);
      while (S.burst.length && S.burst[0] <= 0) { S.burst.shift(); S.inBurst = true; launchLocal("rocket"); S.inBurst = false; }
    }
    const act = S.action;
    if (act) {
      act.t += dt;
      if (act.kind === "charge") {
        if (local.built && local.built.charge) local.built.charge.scale.setScalar(Math.max(0.001, Math.min(1, act.t / 0.22)) * (S.mode === "rock" ? 1.4 : 1));
        if (local.built && local.built.muzzle && Math.random() < 0.6) {
          local.built.muzzle.getWorldPosition(tmpV);
          const c = [tmpV.x, tmpV.y, tmpV.z];
          const off = [(Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3];
          fx.add.emit({ p: add3(c, off), v: mul3(off, -4), c: hexRgb(MODES[S.mode].colors.primary), life: 0.25, s: 0.4, s1: 0.1, t: TILE.spark });
        }
        if (act.t >= 0.22) { launchLocal("orb"); if (local.built && local.built.charge) local.built.charge.scale.setScalar(0.001); S.action = { kind: "thrust", t: 0 }; }
      } else if (act.kind === "windup" && act.t >= 0.18) {
        S.action = { kind: "throw", t: 0 };
      } else if (act.kind === "throw") {
        if (!act.fired && act.t >= 0.1) {
          act.fired = true;
          launchLocal("bomb");
          if (local.built && local.built.loaded) local.built.loaded.visible = false;
        }
        if (act.t >= 0.16) S.action = { kind: "follow", t: 0 };
      } else if ((act.kind === "follow" && act.t >= 0.25) || (act.kind === "thrust" && act.t >= 0.14) || (act.kind === "draw" && act.t >= 0.3) || (act.kind === "aim" && act.t >= 0.5)) {
        S.action = null;
      }
    }
    S.recoil += S.recoilV * dt;
    S.recoilV -= (S.recoil * 120 + S.recoilV * 14) * dt;
    if (local.holder && local.built && local.built.frame === "weapon") local.holder.position.y = -2.2 + Math.max(0, S.recoil) * 0.05;

    // aura
    if (S.active && local.aura) stepAura(local.aura, feet, ground, dt, 60, S.levitate);

    // peers, projectiles
    stepPeers(dt);
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const P = projectiles[i];
      if (P.dead || stepProjectile(P, dt)) projectiles.splice(i, 1);
    }

    // network
    S.pubT += dt;
    if (S.role && S.pubT >= REPUBLISH_S) { S.pubT = 0; publish(true); }
    if (S.role) publish(false);

    // music retry (the bus only exists after the first gesture)
    if (S.musicWanted && !music.current()) {
      S.musicRetry -= dt;
      if (S.musicRetry <= 0) { S.musicRetry = 1; syncMusic(); }
    }
    S.hudT = (S.hudT || 0) + dt;
    if (S.hudT > 0.5) { S.hudT = 0; refreshHud(); }

    poseLocal();
    fx.update(dt, host.camera, host.renderer);
  }

  function poseLocal() {
    if (!host.rig) return;
    if (!S.active) { pose(host.rig, S.posedOnce ? null : null); return; }
    S.posedOnce = true;
    const a = S.action;
    const aimNow = S.aim && a && a.kind !== "draw" ? S.aim : null;
    pose(host.rig, {
      lev: S.levitate, lean: S.lean || 0, weapon: !!local.holder, weaponId: S.weapon,
      twoHanded: local.built && local.built.twoHanded,
      pitch: aimNow ? aimNow.pitch : 0, yawOff: aimNow ? aimNow.yawOff : 0,
      recoil: S.recoil * 0.06, kind: a ? a.kind : "aim", t: a ? a.t : 1,
    });
  }

  // frame(dt): for hosts whose avatar animator runs AFTER update (Studio's playtest), the
  // pose is re-applied once per rendered frame so the animator never gets the last word.
  function frame() { if (!disposed) { poseLocal(); for (const [, v] of peers) if (v.root && v.st && v.st.on) { /* posed in update */ } } }

  function dispose() {
    if (disposed) return;
    disposed = true;
    if (typeof window !== "undefined") window.removeEventListener("keydown", onKey);
    if (S.levitate && host.physics.setGravity && S.savedGravity != null) host.physics.setGravity(S.savedGravity);
    music.dispose();
    if (place.music && host.audio && host.audio.playMusic && S.musicWanted) { try { host.audio.playMusic(place.music); } catch { /* fine */ } }
    unmount(local);
    dropAura(local);
    if (local.costume) { try { local.costume(); } catch { /* fine */ } local.costume = null; }
    if (host.rig) { pose(host.rig, null); host.rig.rotation.x = 0; host.rig.rotation.order = "XYZ"; }
    for (const [id, v] of peers) dropPeer(id, v);
    for (const P of projectiles) freeModel(P.model);
    projectiles.length = 0;
    for (const list of pools.values()) for (const m of list) scene.remove(m.group);
    pools.clear();
    fx.dispose();
    models.dispose();
    ringGeo.dispose(); ringMat.dispose(); discTex.dispose(); discMat.dispose(); discGeo.dispose(); beamGeo.dispose();
    hud.dispose();
    // Leave nothing of ours in the published state either.
    try {
      if (host.net && host.net.publish && S.role) {
        if (host.net.publishPart) host.net.publishPart("cmd", null); else host.net.publish(null);
      }
    } catch { /* offline */ }
  }

  function debug() {
    return {
      role: S.role, active: S.active, mode: S.mode, weapon: S.weapon, levitate: S.levitate,
      character: S.character, cooldown: S.cooldown, banned: S.banned, turkeyOk: S.turkeyOk,
      projectiles: projectiles.length, particles: fx.add.count() + fx.mix.count(),
      music: music.nowPlaying(), musicWanted: S.musicWanted,
      weaponMounted: !!local.holder, auraOn: !!local.aura, costumeOn: !!local.costume,
      peers: peers.size, seq: S.seq, gravity: host.physics.getGravity ? host.physics.getGravity() : null,
      state: encodeState({ on: S.active, mode: S.mode, weapon: S.weapon, character: S.character, levitate: S.levitate, fx: S.fx, hits: S.hits, grants: S.grants }),
    };
  }

  // Debug / smoke surface (also what the toolbox's onPlay may drive).
  const api = {
    update, frame, dispose, debug,
    setActive, setMode, selectWeapon, setLevitate, fire, equipCharacter,
    acceptTurkeyWarning() { S.turkeyOk = true; },
  };
  hud.setVisible(false);
  return api;
}

function add3(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
function sub3(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function mul3(a, k) { return [a[0] * k, a[1] * k, a[2] * k]; }
export { v3 };
