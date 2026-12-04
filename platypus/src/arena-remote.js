// arena-remote.js - THE ARENA's other players, drawn (ARENA.md A10). Owner: GAMEPLAY. createArenaRemote(ctx, o) -> remote.
//
// Every platypus here IS a live relay connection (owner rule 9): this module only draws what arena-net's peers say.
//   - A pool of 5 FULL bodies (createPlatypus, built once, ctx.shared("arenaBodies")), dressed with the cosmetics system
//     (cos.dress(body, look, { shadows: false }); swapping a body to another player = handle.set(look), uniforms and a
//     texture only). With SOFT_CAP 6 everybody in the room has a full body with the whole outfit.
//   - Overshoot / the 8-player gate / fakePeers(19): everyone else is ONE createPlatypusCrowd(THREE, 19) instance (tint =
//     the skin colour) + ONE InstancedMesh of hat tokens (8 shapes merged, an instance `shape` attribute) + the boss's
//     floating gold crown (1 call). Beyond 19 nothing more is drawn (and nothing breaks).
//   - Every 0.5 s the bodies go to the nearest live players in the camera frustum (or within 6 m), hysteresis 3 m.
//   - Bodies are driven like selfboss.js mkSelf: anim = { speed, maxSpeed, grounded, vy, turn, moving, time } from the
//     interpolated samples (net.sample) and the `anim` code (A8.3): locomotion, one-shots on a seq change, KO collapse,
//     sneak / plush / stunned / fly poses, invisible (faded to 0.1 within 3 m, hidden beyond; Electro-Sense reveals).
//   - Name tags: tagRows(rows) fills the reused row array for arenaui.tags.set(rows) (A10.2 / A13.2).
//   - targets: the reused list arena-combat aims at ({ pid, x, y, z, r, alive, targetable, peer }).
//
// o = { cos | null, group (the world group), net ({ peers: Map, sample(peer, out) -> bool, leader() -> { pid, me } | null }),
//       myPid(), me() -> { x, y, z }, sensing() -> bool (my Electro-Sense), perms(pid) -> { build, fly } | null,
//       hideCurse() -> bool (my "hide bad words" setting), fade (alpha fade seconds 0.5),
//       bodyCap() -> 1..5 full bodies, shadowCap() -> 0..2 shadow casters (the triangle budget, A10) }
// remote.update(dt, time), remote.targets, remote.posOf(pid, out) -> bool, remote.headOf(pid) -> Object3D | null,
// remote.handleOf(pid) -> cosmetics handle | null, remote.setWigOff(pid, off), remote.ring(pid), remote.say(pid, text),
// remote.tagRows(rows) -> rows, remote.stats() -> { calls, tris, bodies, crowd }, remote.reset(), remote.views (debug)
import { createPlatypus, createPlatypusCrowd } from "./platypus.js";
import { unpackAnim, FLAG, maxHalf } from "./arena-moves.js";

const TAG_COLORS = ["#ff6b8b", "#ffb347", "#ffe066", "#7bd389", "#3ec1d3", "#6c8cff", "#b388ff", "#ff8ad8"];
export function tagColor(pid) {
  let h = 2166136261;
  const s = typeof pid === "string" ? pid : "";
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return TAG_COLORS[(h >>> 0) % TAG_COLORS.length];
}
// hat token shape from a look when the cosmetics system is not there (A4.5 crowd-LOD tokens)
const TOKEN = { beach: [1, 0xe8c872], umbrella: [2, 0xff5a5a], alarm: [3, 0xe2262e], tophat: [4, 0x1b1b1f], tallhat: [5, 0x1b1b1f], crown: [6, 0xf5c542], hghat: [7, 0xc9a227] };
const SKIN_TINT = { green: 0x3fa34d, magma: 0x2a1a14 };
export function tokenOf(look) {
  if (look && TOKEN[look.hat]) return { shape: TOKEN[look.hat][0], color: TOKEN[look.hat][1] };
  if (look && (look.hair === "grass" || look.hair === "tallgrass")) return { shape: 1, color: 0x4f9d3a };
  return { shape: 0, color: 0xffffff };
}

export function createArenaRemote(ctx, o) {
  o = o || {};
  const THREE = ctx.THREE;
  const group = new THREE.Group(); group.name = "arenaRemote";
  if (o.group) o.group.add(group);
  const BODIES = 5, CROWD = 19;
  const cos = o.cos || null;
  const net = o.net;
  const myPid = () => (o.myPid ? o.myPid() : "");

  // ---------------------------------------------------------------- the 5 full bodies (shared)
  const bodies = ctx.shared ? ctx.shared("arenaBodies", () => mkBodies()) : mkBodies();
  function mkBodies() {
    const out = [];
    for (let i = 0; i < BODIES; i++) {
      const b = createPlatypus(THREE);
      const [fur, lea] = b.meshes;
      if (lea) lea.castShadow = false;
      if (fur) fur.castShadow = false;
      b.group.name = "arenaBody" + i;
      b.group.visible = false;
      out.push(b);
    }
    return out;
  }
  const slots = bodies.map((body, i) => ({
    i, body, peer: null, handle: null, lookRef: null, lookUsed: null, view: null,
    anim: { speed: 0, maxSpeed: 3, grounded: true, vy: 0, turn: 0, moving: false, time: 0, swimming: false, inWater: false },
    cosS: { time: 0, moving: false, speed: 0, inWater: false, hidden: false },
    lastYaw: 0, lastSeq: -1, koOn: false, pose: null, plush: false, alpha: 1, shadow: false, faded: false, fadeA: 1,
  }));
  for (const s of slots) group.add(s.body.group);

  // ---------------------------------------------------------------- the crowd (overflow) + hat tokens + the boss crown
  const crowd = createPlatypusCrowd(THREE, CROWD, { castShadow: false });
  crowd.group.name = "arenaCrowd";
  group.add(crowd.group);
  const tokenMesh = mkTokens();
  group.add(tokenMesh);
  const crownMesh = mkCrown();
  group.add(crownMesh);
  function mkTokens() {
    // 8 shapes merged (0 = none: a degenerate point), each vertex knows its shape; the instance picks one
    const parts = [];
    const add = (geo, shape, y) => { geo.translate(0, y || 0, 0); parts.push([geo.toNonIndexed(), shape]); };
    add(new THREE.CylinderGeometry(0.17, 0.17, 0.015, 12), 1, 0); add(new THREE.SphereGeometry(0.075, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), 1, 0);
    add(new THREE.ConeGeometry(0.24, 0.1, 8, 1, true), 2, 0.17); add(new THREE.CylinderGeometry(0.006, 0.006, 0.17, 4), 2, 0.08);
    add(new THREE.CylinderGeometry(0.06, 0.06, 0.04, 10).rotateX(Math.PI / 2), 3, 0.06);
    add(new THREE.CylinderGeometry(0.06, 0.065, 0.15, 10), 4, 0.075); add(new THREE.CylinderGeometry(0.11, 0.11, 0.01, 12), 4, 0);
    add(new THREE.CylinderGeometry(0.06, 0.065, 0.5, 8), 5, 0.25); add(new THREE.CylinderGeometry(0.11, 0.11, 0.01, 12), 5, 0);
    add(new THREE.CylinderGeometry(0.07, 0.07, 0.06, 10, 1, true), 6, 0.03);
    for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; const g = new THREE.ConeGeometry(0.02, 0.05, 4); g.translate(Math.cos(a) * 0.07, 0.085, Math.sin(a) * 0.07); parts.push([g.toNonIndexed(), 6]); }
    add(new THREE.ConeGeometry(0.045, 0.06, 8), 7, 0.09); add(new THREE.ConeGeometry(0.045, 0.06, 8).rotateX(Math.PI), 7, 0.03);
    let n = 0; for (const [g] of parts) n += g.attributes.position.count;
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), shp = new Float32Array(n);
    let k = 0;
    for (const [g, s] of parts) {
      g.computeVertexNormals();
      const P = g.attributes.position, N = g.attributes.normal;
      for (let i = 0; i < P.count; i++, k++) { pos[k * 3] = P.getX(i); pos[k * 3 + 1] = P.getY(i); pos[k * 3 + 2] = P.getZ(i); nor[k * 3] = N.getX(i); nor[k * 3 + 1] = N.getY(i); nor[k * 3 + 2] = N.getZ(i); shp[k] = s; }
      g.dispose();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3)); geo.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
    geo.setAttribute("aShape", new THREE.BufferAttribute(shp, 1));
    const iShape = new THREE.InstancedBufferAttribute(new Float32Array(CROWD), 1); iShape.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute("iShape", iShape);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, metalness: 0.1 });
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute float aShape;\nattribute float iShape;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nif (abs(aShape - iShape) > 0.5) transformed *= 0.0;");
    };
    mat.customProgramCacheKey = () => "arena-tokens-1";
    const m = new THREE.InstancedMesh(geo, mat, CROWD);
    m.name = "arenaTokens"; m.count = 0; m.frustumCulled = false;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.setColorAt(0, new THREE.Color(1, 1, 1));
    m.userData.iShape = iShape;
    return m;
  }
  function mkCrown() {
    const g = new THREE.CylinderGeometry(0.1, 0.1, 0.07, 14, 1, true);
    const pts = [];
    for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; const c = new THREE.ConeGeometry(0.03, 0.08, 4); c.translate(Math.cos(a) * 0.1, 0.07, Math.sin(a) * 0.1); pts.push(c); const b = new THREE.SphereGeometry(0.018, 6, 4); b.translate(Math.cos(a) * 0.1, 0.115, Math.sin(a) * 0.1); pts.push(b); }
    const all = [g, ...pts].map((x) => x.toNonIndexed());
    let n = 0; for (const x of all) n += x.attributes.position.count;
    const pos = new Float32Array(n * 3); let k = 0;
    for (const x of all) { pos.set(x.attributes.position.array, k * 3); k += x.attributes.position.count; x.dispose(); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(pos, 3)); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xf5c542, emissive: 0x6a4a00, emissiveIntensity: 0.6, roughness: 0.3, metalness: 0.7, side: THREE.DoubleSide }));
    m.name = "arenaBossCrown"; m.visible = false; m.scale.setScalar(2.2);
    return m;
  }

  // ---------------------------------------------------------------- per-peer views
  const views = new Map();     // pid key (relay id) -> view
  const targets = [];          // reused for arena-combat
  const tmpV = new THREE.Vector3(), frustum = new THREE.Frustum(), pv = new THREE.Matrix4(), sph = new THREE.Sphere(new THREE.Vector3(), 0.6);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), col = new THREE.Color();
  function viewOf(peer) {
    let v = views.get(peer.id);
    if (!v) {
      v = { peer, key: peer.id, x: 0, y: 0, z: 0, yaw: 0, anim: "", vx: 0, vz: 0, ok: false, a: unpackAnim(""), slot: -1, crowd: -1,
        alpha: 0, seen: false, dist: 1e9, inView: false, koT: 0, chat: "", chatT: 0, hpT: 0, lastHp: -1, tgt: null, lookPlain: null, lookSrc: null, lookMode: "" };
      v.tgt = { pid: "", x: 0, y: 0, z: 0, r: 0.35, alive: true, targetable: true, peer };
      views.set(peer.id, v);
    }
    v.peer = peer;
    return v;
  }
  // the look this viewer draws (blocked / muted: no custom text; my "hide bad words" travels as look.hideCurse)
  function lookFor(v) {
    const p = v.peer, L = p.look || null;
    if (!L) return null;
    const mode = (p.blocked || p.muted ? "b" : "") + (o.hideCurse && o.hideCurse() ? "h" : "");
    if (L === v.lookSrc && mode === v.lookMode) return v.lookPlain;
    v.lookSrc = L; v.lookMode = mode;
    v.lookPlain = mode ? Object.assign({}, L, mode.includes("b") ? { tx: "" } : null, { hideCurse: mode.includes("h") }) : L;
    return v.lookPlain;
  }

  let assignT = 0, clock = 0;
  const cand = [];
  function update(dt, time) {
    if (!(dt > 0)) dt = 0;
    clock += dt;
    const cam = ctx.camera;
    if (cam) { cam.updateMatrixWorld(); pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); frustum.setFromProjectionMatrix(pv); }
    const me = o.me ? o.me() : null;
    const sensing = o.sensing ? o.sensing() : false;
    // drop views of peers that left
    for (const [k, v] of views) if (!net.peers.has(k)) { releaseView(v); views.delete(k); }
    // sample everyone
    targets.length = 0;
    for (const peer of net.peers.values()) {
      const v = viewOf(peer);
      v.ok = net.sample(peer, v);
      if (!v.ok) { v.alpha = Math.max(0, v.alpha - dt * 2); continue; }
      unpackAnim(v.anim, v.a);
      const live = peer.live !== false;
      const invis = (v.a.flags & FLAG.INVIS) !== 0;
      const ko = v.a.loco === "k" || !!peer.ko;
      v.dist = me ? Math.hypot(v.x - me.x, v.z - me.z) : 0;
      // alpha: fades out when silent (8 s, A8.3), vanish (A7.2)
      let want = live ? 1 : 0;
      if (invis && !sensing) want = live ? (v.dist < 3 ? 0.1 : 0) : 0;
      else if (invis && sensing) want = 0.5;
      v.alpha += Math.max(-dt * 2, Math.min(dt * 2, want - v.alpha));
      if (ko) v.koT += dt; else v.koT = 0;
      sph.center.set(v.x, v.y + 0.2, v.z);
      v.inView = !cam || frustum.intersectsSphere(sph) || v.dist < 6;
      if (peer.hp !== v.lastHp) { if (v.lastHp >= 0 && peer.hp < v.lastHp) v.hpT = 5; v.lastHp = peer.hp; }
      if (v.hpT > 0) v.hpT -= dt;
      if (v.chatT > 0) v.chatT -= dt;
      const t = v.tgt;
      t.pid = peer.pid || ""; t.x = v.x; t.y = v.y; t.z = v.z; t.peer = peer;
      t.alive = live && !ko && !peer.dupPid;
      t.targetable = t.alive && (v.a.flags & (FLAG.PAD | FLAG.INVULN)) === 0;
      if (t.pid) targets.push(t);
    }
    // body assignment every 0.5 s: the 5 nearest live players in view, 3 m hysteresis
    assignT -= dt;
    if (assignT <= 0) { assignT = 0.5; assign(); }
    // drive bodies
    for (const s of slots) driveSlot(s, dt, time);
    // the crowd: everyone with a view but no body
    let ci = 0;
    for (const v of views.values()) {
      v.crowd = -1;
      if (v.slot >= 0 || !v.ok || v.alpha <= 0.01 || ci >= CROWD) continue;
      const L = lookFor(v), tk = cos && cos.token ? cos.token(L || {}) : tokenOf(L);
      const tint = L && SKIN_TINT[L.skin] ? SKIN_TINT[L.skin] : null;
      v.crowd = ci;
      crowd.set(ci, v.x, v.y, v.z, v.yaw, v.a.loco === "p" ? 0.62 : 1, tint === null ? 0x5a3a22 : tint);
      const lc = v.a.loco;
      crowd.anim(ci, lc === "k" ? "down" : lc === "w" || lc === "x" ? "walk" : lc === "r" ? "run" : v.a.shot !== "-" && v.a.seq !== v.crowdSeq ? "attack" : "idle");
      v.crowdSeq = v.a.seq;
      crowd.fade(ci, v.alpha);
      // the hat token over the crowd head
      tokenMesh.userData.iShape.array[ci] = tk.shape;
      const s = tk.shape ? 1 : 0.0001;
      m4.compose(tmpV.set(v.x + Math.sin(v.yaw) * 0.36, v.y + 0.3, v.z + Math.cos(v.yaw) * 0.36), q.setFromEuler(e.set(0, v.yaw, 0)), sc.set(s, s, s));
      tokenMesh.setMatrixAt(ci, m4);
      tokenMesh.setColorAt(ci, col.setHex(tk.color));
      ci++;
    }
    for (let i = ci; i < CROWD; i++) crowd.hide(i);
    crowd.update(dt, time); crowd.commit();
    tokenMesh.count = ci;
    tokenMesh.instanceMatrix.needsUpdate = true; if (tokenMesh.instanceColor) tokenMesh.instanceColor.needsUpdate = true; tokenMesh.userData.iShape.needsUpdate = true;
    tokenMesh.visible = ci > 0;
    // the boss's floating crown
    const L = net.leader ? net.leader() : null;
    crownMesh.visible = false;
    if (L) {
      let x = 0, y = 0, z = 0, ok = false;
      if (L.me && me) { x = me.x; y = me.y; z = me.z; ok = !(me.hidden); }
      else for (const v of views.values()) if (v.peer.pid === L.pid && v.ok && v.alpha > 0.3 && v.koT < 0.7) { x = v.x; y = v.y; z = v.z; ok = true; break; }
      // my own crown is smaller and a little lower: the camera sits right behind me, and at 2.2x it hid the view on phones
      const mine = !!L.me;
      if (ok) { crownMesh.visible = true; crownMesh.scale.setScalar(mine ? 1.25 : 2.2); crownMesh.position.set(x, y + (mine ? 0.5 : 0.62) + 0.04 * Math.sin(clock * 2.4), z); crownMesh.rotation.y = clock * 1.2; }
    }
  }
  function assign() {
    cand.length = 0;
    for (const v of views.values()) if (v.ok && v.alpha > 0.02 && v.peer.live !== false && v.inView) cand.push(v);
    for (const v of cand) v.score = v.dist - (v.slot >= 0 ? 3 : 0);
    cand.sort((a, b) => a.score - b.score);
    // o.bodyCap() / o.shadowCap(): the arena lowers them when a big built map eats the triangle budget (A10)
    const cap = Math.max(1, Math.min(BODIES, o.bodyCap ? o.bodyCap() | 0 : BODIES));
    const shCap = Math.max(0, Math.min(2, o.shadowCap ? o.shadowCap() | 0 : 2));
    const keep = new Set(cand.slice(0, cap));
    // free bodies of views no longer chosen
    for (const s of slots) if (s.view && !keep.has(s.view)) freeSlot(s);
    for (const v of keep) if (v.slot < 0) { const s = slots.find((k) => !k.view); if (s) takeSlot(s, v); }
    // the two nearest bodies cast a (fur) shadow
    const near = slots.filter((s) => s.view).sort((a, b) => a.view.dist - b.view.dist);
    near.forEach((s, i) => { const sh = i < shCap; if (s.shadow !== sh) { s.shadow = sh; const fur = s.body.meshes[0]; if (fur) fur.castShadow = sh; } });
  }
  function takeSlot(s, v) {
    s.view = v; v.slot = s.i; s.peer = v.peer;
    const b = s.body;
    if (b.revive) b.revive(); if (b.pose) b.pose(null);
    s.koOn = false; s.pose = null; s.plush = false; s.lastSeq = v.a.seq; s.lastYaw = v.yaw;
    b.group.position.set(v.x, v.y, v.z); b.group.rotation.set(0, v.yaw, 0); b.group.scale.setScalar(1);
    b.group.visible = true;
    const L = lookFor(v);
    if (cos && cos.dress) {
      try {
        if (!s.handle) s.handle = cos.dress(b, L || {}, { shadows: false });
        else s.handle.set(L || {});
        s.lookUsed = L;
      } catch (e) { console.warn("arena-remote dress", e); }
    }
  }
  function freeSlot(s) {
    if (s.view) s.view.slot = -1;
    s.view = null; s.peer = null;
    s.body.group.visible = false;
  }
  function releaseView(v) { if (v.slot >= 0) freeSlot(slots[v.slot]); }
  const SHOT = {
    S: (b) => b.sting && b.sting(), Z: (b) => b.zap && b.zap(), L: (b) => b.tailSlap && b.tailSlap(),
    C: (b) => b.scream && b.scream(0.7, true), P: (b) => b.potionThrow && b.potionThrow(), B: (b) => b.fire && b.fire(),
    W: (b) => b.throwAnim && b.throwAnim(), F: (b) => b.trick && b.trick("backflip"), R: (b) => b.trick && b.trick("roll"),
    H: (b) => b.cheer && b.cheer(), K: (b) => b.jump && b.jump(), M: (b) => b.zap && b.zap(), G: (b) => b.cheer && b.cheer(),
    Q: (b) => b.cheer && b.cheer(), E: (b) => b.lookAt && b.lookAt(null),
  };
  function driveSlot(s, dt, time) {
    const v = s.view; if (!v) return;
    const b = s.body, a = v.a;
    // look changes
    const L = lookFor(v);
    if (s.handle && L !== s.lookUsed) { try { s.handle.set(L || {}); } catch (e) { /* bad look */ } s.lookUsed = L; }
    // transform
    const yawRate = dt > 0 ? wrapA(v.yaw - s.lastYaw) / dt : 0; s.lastYaw = v.yaw;
    b.group.position.set(v.x, v.y, v.z);
    b.group.rotation.y = v.yaw;
    const loco = a.loco;
    const flying = loco === "y" || loco === "g";
    b.group.rotation.x = flying ? -0.12 : 0;
    b.group.rotation.z = loco === "z" ? Math.sin(clock * 47) * 0.05 : 0; // stunned jitter
    const plush = loco === "p";
    if (plush !== s.plush) { s.plush = plush; b.group.scale.setScalar(plush ? 0.62 : 1); }
    // KO: collapse, then hidden after the poof
    const ko = loco === "k" || !!v.peer.ko;
    if (ko && !s.koOn) { s.koOn = true; if (b.collapse) b.collapse("fall"); }
    if (!ko && s.koOn) { s.koOn = false; if (b.revive) b.revive(); }
    const hidden = (ko && v.koT > 0.7) || v.alpha <= 0.02;
    b.group.visible = !hidden;
    setAlpha(s, hidden ? 0 : v.alpha);
    // poses
    const pose = loco === "x" ? "sneak" : null;
    if (pose !== s.pose && b.pose) { s.pose = pose; b.pose(pose); }
    // one-shots on a seq change
    if (a.seq !== s.lastSeq) { s.lastSeq = a.seq; const fn = SHOT[a.shot]; if (fn && !ko) { try { fn(b); } catch (e) { /* model without it */ } } if (a.shot === "A" && s.handle && s.handle.ring) s.handle.ring(); }
    const an = s.anim;
    const sp = Math.hypot(v.vx || 0, v.vz || 0);
    an.speed = Math.max(sp, a.speed * (loco === "i" ? 0 : 1)); an.maxSpeed = 3; an.moving = an.speed > 0.15;
    an.grounded = !(loco === "j" || loco === "f" || flying); an.vy = loco === "j" ? 2.5 : loco === "f" ? -3 : 0;
    an.turn = yawRate; an.time = time || clock;
    an.swimming = loco === "s" || loco === "d"; an.inWater = (a.flags & FLAG.WATER) !== 0;
    b.update(dt, an);
    if (s.handle && s.handle.update) { const cs = s.cosS; cs.time = an.time; cs.moving = an.moving; cs.speed = an.speed; cs.inWater = an.inWater; cs.hidden = hidden; s.handle.update(dt, cs); }
  }
  // fade a body (invisible move, a silent peer): its OWN materials (every createPlatypus instance has its own) turn
  // transparent while faded; the program for that is compiled once and cached, so later fades do not hitch
  function setAlpha(s, a) {
    const want = a < 0.98;
    if (want === !!s.faded && (!want || s.fadeA === a)) return;
    for (const m of s.body.meshes) {
      const mt = m.material; if (!mt) continue;
      if (want) { if (!mt.transparent) { mt.transparent = true; mt.depthWrite = false; mt.needsUpdate = true; } mt.opacity = a; }
      else if (mt.transparent) { mt.transparent = false; mt.depthWrite = true; mt.opacity = 1; mt.needsUpdate = true; }
    }
    s.faded = want; s.fadeA = a;
  }
  const wrapA = (x) => (Number.isFinite(x) ? ((x % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2) - Math.PI : 0);   // no loop: a huge yaw must never hang the frame

  // ---------------------------------------------------------------- lookups for combat / wig / UI
  function viewByPid(pid) { if (!pid) return null; for (const v of views.values()) if (v.peer.pid === pid && !v.peer.dupPid) return v; return null; }
  function posOf(pid, out) {
    if (pid && pid === myPid() && o.me) { const m = o.me(); out.x = m.x; out.y = m.y; out.z = m.z; return true; }
    const v = viewByPid(pid); if (!v || !v.ok) return false;
    out.x = v.x; out.y = v.y; out.z = v.z; return true;
  }
  function headOf(pid) {
    if (pid && pid === myPid()) return ctx.platypus && ctx.platypus.crownAnchor ? ctx.platypus.crownAnchor : null;
    const v = viewByPid(pid); if (!v || v.slot < 0) return null;
    return slots[v.slot].body.crownAnchor || null;
  }
  function handleOf(pid) { const v = viewByPid(pid); return v && v.slot >= 0 ? slots[v.slot].handle : null; }

  // ---------------------------------------------------------------- name tags (A10.2): up to 10 nearest the camera, the boss always
  const scr = { x: 0, y: 0, visible: false };
  const tagList = [];
  function tagRows(rows) {
    rows = rows || [];
    const cam = ctx.camera, L = net.leader ? net.leader() : null;
    tagList.length = 0;
    for (const v of views.values()) {
      if (!v.ok || v.alpha < 0.3 || (v.a.flags & FLAG.INVIS)) continue;
      if (v.a.loco === "k" && v.koT > 0.7) continue;
      const boss = !!(L && !L.me && L.pid === v.peer.pid);
      const sneak = v.a.loco === "x";
      if (sneak && v.dist > 6 && !boss) continue;
      v.camD = cam ? Math.hypot(v.x - cam.position.x, v.z - cam.position.z) : v.dist;
      v.tagBoss = boss;
      tagList.push(v);
    }
    tagList.sort((a, b) => (b.tagBoss - a.tagBoss) || a.camD - b.camD);
    let n = 0;
    for (const v of tagList) {
      if (n >= 10) break;
      let r = rows[n]; if (!r) r = rows[n] = { key: "", x: 0, y: 0, show: false, name: "", color: "", boss: false, build: false, fly: false, hearts: -1, max: 10, typing: false, bubble: "" };
      tmpV.set(v.x, v.y, v.z);
      if (ctx.project) ctx.project(tmpV, scr, 0.62); else { scr.visible = false; }
      const p = v.peer, pm = o.perms ? o.perms(p.pid) : null;
      r.key = p.pid || String(p.id); r.x = scr.x; r.y = scr.y; r.show = !!scr.visible;
      r.name = p.name || "Platypus"; r.color = tagColor(p.pid); r.boss = v.tagBoss;
      r.build = !!(pm && pm.build); r.fly = !!(pm && pm.fly) || !!p.flying;
      r.hearts = v.dist < 12 || v.hpT > 0 ? (p.hp | 0) : -1; r.max = maxHalf(p.state && p.state.bt);
      r.typing = v.a.loco === "t" || !!(p.state && p.state.ty);
      r.bubble = v.chatT > 0 && !p.muted && !p.blocked ? v.chat : "";
      r.live = p.live !== false; r.test = !!p.fake;
      n++;
    }
    for (let i = n; i < rows.length; i++) if (rows[i]) rows[i].show = false;
    rows.count = n;
    return rows;
  }

  function stats() {
    let calls = 0, tris = 0, nb = 0;
    for (const s of slots) {
      if (!s.view || !s.body.group.visible) continue;
      nb++;
      for (const m of s.body.meshes) if (m.visible !== false) { calls++; const g = m.geometry; tris += g.index ? g.index.count / 3 : g.attributes.position.count / 3; }
      if (s.handle && s.handle.stats) { const st = s.handle.stats; calls += st.calls || 0; tris += st.tris || 0; }
    }
    let nc = 0; for (const v of views.values()) if (v.crowd >= 0) nc++;
    if (nc) { calls++; tris += nc * (crowd.triangles || 364); }
    if (tokenMesh.visible) { calls++; tris += nc * 40; }
    if (crownMesh.visible) { calls++; tris += crownMesh.geometry.attributes.position.count / 3; }
    return { calls, tris: Math.round(tris), bodies: nb, crowd: nc };
  }

  const remote = {
    group, targets, views, slots, crowd, update, posOf, headOf, handleOf, tagRows, stats, tagColor,
    viewByPid,
    setWigOff(pid, off) { const h = handleOf(pid); if (h && h.wigOff) h.wigOff(!!off); },
    ring(pid) { const h = handleOf(pid); if (h && h.ring) h.ring(); },
    say(pid, text) { const v = viewByPid(pid); if (!v) return false; v.chat = String(text || "").slice(0, 140); v.chatT = 5; return true; },
    reset() {
      for (const s of slots) freeSlot(s);
      for (const v of views.values()) v.slot = -1;
      views.clear(); targets.length = 0;
      for (let i = 0; i < CROWD; i++) crowd.hide(i); crowd.commit();
      tokenMesh.count = 0; crownMesh.visible = false; assignT = 0;
    },
  };
  return remote;
}
