// arena-build.js - build mode in the arena: the palette, the ghost, place / rotate / raise / delete / undo, the
// rules, the edits on the network and the boss's cross-room catch-up (ARENA.md A11.5, A11.6, A11.3, A13.9).
// No DOM, no listeners: input arrives from arena.js (onAction / onTap / onPointerMove, forwarded FIRST) and from
// arenaui (build.cmd). No three.js import (ctx.THREE is not needed: pieces does the drawing).
//
//   const build = createArenaBuild({ ctx, map, pieces, net, aui, may, ...optional })
//     may() -> { build: bool, del: bool, reason }   (who may build / delete right now; arena.js knows the boss rule,
//                                                    the permission lists and the 5-minute rule)
//   optional deps: peerMay(peer) -> { build, score } (default: from net.leader() + the boss's state lists),
//     myBoss() -> my own boss block { b: [pid] } while I am the boss, isBoss() -> bool, say(text) (a toast),
//     sound(name) (arena-sound), tip() -> text | "" (the first-time tip, A11 / B2.5), link (default true: draw the
//     map's changes into the pieces), updatePieces (default false: arena-world.js update() calls pieces.update)
//   build.open() -> bool; build.close(why); build.active; build.update(dt)
//   build.onAction(name) -> bool; build.onTap(sx, sy, kind) -> bool; build.onPointerMove(sx, sy) -> bool
//   build.cmd(name, arg): "pick" (type), "cat" (index | "next"), "rotate", "up", "down", "place", "delete"
//                         (tool on / off; arg true / false forces it), "undo", "close"
//   build.receive(peer, ev) -> bool        an { k: "ed", s, pc } event from a peer (applied when allowed)
//   build.placeAt(type, x, z, r, y) -> { ok, id, reason }   build.deleteId(id) -> { ok, reason }   build.undo()
//   build.start() -> Promise (draw the cache, then load kv)  build.leave() -> Promise (close + save at once)
//   build.resync() (a gap in a peer's event ring: re-read kv soon)   build.state() -> debug snapshot
import { TYPES, TYPE_COUNT, CATS, MAX_PIECES } from "./arena-data.js";
import { recKind, pieceOk } from "./arena-map.js";

const R45 = Math.PI / 4;
// palette fallbacks when no icon could be rendered
const EMOJI = ["🌱", "🌾", "🌼", "🌳", "🌳", "🌲", "🪨", "🪨", "🧱", "⬜", "🟫", "🪵", "🏛", "📐", "⏫", "⏩", "🌀", "🔥", "↔", "🚩", "🔔", "⭕"];
const PLACE_PER_S = 2, DEL_GAP = 0.5, DEL_WINDOW = 300, DEL_MAX = 30, UNDO_MAX = 10;
const CATCHUP_S = 180, REPUB_GAP = 0.5, DELETE_AFTER = 300, FAR = 30;

export const BUILD_TEXT = {
  pad: "Too close to the spawn pad",
  pool: "Keep the Splash Pool free!",
  throne: "Keep the throne free!",
  dummy: "Keep the training dummies free!",
  spawn: "Keep the spawn pads free!",
  out: "That's outside the Arena",
  far: "Walk closer to build there",
  sectorFull: "This part of the Arena is full! Delete something first.",
  full: "The Arena is full! Delete something first.",
  high: "That's too high",
  offline: "Building needs the internet — try again soon",
  loading: "Getting the map…",
  perm: "Only the boss can do that",
  delWait: "You can delete after 5 minutes in the Arena",
  slow: "Slow down a little!",
  delSlow: "Too many deletes — wait a little",
  nothing: "Point at something to delete it",
  lost: "The new boss hasn't given you building yet.",
};
export function capText(type) { const t = TYPES[type]; return "No more " + t.plural + " — " + t.cap + " is the most"; }

// draw a map's changes into the pieces (setAll the first time, then pop-ins / poofs)
export function linkMapToPieces(map, pieces) {
  pieces.setAll(map.list());
  return map.onChange((added, removed) => {
    const fx = added.length + removed.length <= 8;
    for (const id of removed) pieces.remove(id, fx);
    for (const r of added) pieces.add(r, fx);
  });
}

export function createArenaBuild(deps) {
  const { ctx, map, pieces } = deps;
  const net = deps.net || null;
  let aui = deps.aui || null;
  const may = deps.may || (() => ({ build: true, del: true, reason: "" }));
  const say = (t) => { try { if (deps.say) deps.say(t); } catch (e) { /* optional */ } };
  const sound = (n) => {
    try {
      if (deps.sound) { deps.sound(n); return; }
      const a = ctx.audio;
      if (!a) return;
      if (n === "place" && a.drop) a.drop(); else if (n === "delete" && a.cushionHit) a.cushionHit(); else if (n === "denied" && a.denied) a.denied();
      else if (n === "click" && a.uiClick) a.uiClick();
    } catch (e) { /* sounds are optional */ }
  };
  const unlink = deps.link === false ? null : linkMapToPieces(map, pieces);

  const st = {
    active: false, cat: 0, pick: 0, rot: 0, lift: 0, del: false,
    mode: "front", sx: 0, sy: 0, gx: 0, gy: 0, gz: 0, pinX: 0, pinZ: 0, pinPX: 0, pinPZ: 0,
    ok: false, reason: "", target: null, flashT: 0, flash: "",
  };
  const undoStack = [];
  const placeTimes = [-1e9, -1e9];
  const delTimes = [];
  let lastDel = -1e9;
  let clockS = 0;                     // seconds since this build controller was made (rate limits; never the wall clock)
  let permT = 0, perm = { build: false, del: false, reason: "" };
  const cam = { saved: false, wantDist: 0, maxDist: 0, pitch: 0, t: 0 };
  let catchT = 0, repub = [], repubT = 0;
  const out3 = { x: 0, y: 0, z: 0 };
  const counts = new Array(TYPE_COUNT).fill(0);
  let countsN = -1;
  const ui = { cat: -1, pick: -1, ok: null, reason: null, del: null, count: -1, canDelete: null, rot: -1, lift: -1 };
  const uiState = { cat: 0, pick: 0, ok: false, reason: "", del: false, count: 0, canDelete: false, rot: 0, lift: 0, counts, total: MAX_PIECES, tip: "" };
  let cards = null;

  function refreshPerm(force) {
    if (!force && permT > 0) return perm;
    permT = 0.25;
    try { const p = may() || {}; perm = { build: !!p.build, del: !!p.del, reason: p.reason || "" }; } catch (e) { perm = { build: false, del: false, reason: "" }; }
    return perm;
  }
  function recount() {
    const list = map.list();
    if (list.length === countsN && !st.countDirty) return;
    counts.fill(0);
    for (const r of list) counts[r[1]]++;
    countsN = list.length; st.countDirty = false;
    if (cards) for (const c of cards) c.count = counts[c.type];
  }
  map.onChange(() => { st.countDirty = true; });

  function catTypes() { return CATS[st.cat].types; }
  function makeCards() {
    if (cards) return cards;
    let icons = null;
    try { icons = pieces.icons(ctx.renderer); } catch (e) { icons = null; }
    cards = TYPES.map((t, i) => ({ type: i, id: t.id, name: t.name, cat: t.cat, cap: t.cap, count: counts[i], emoji: EMOJI[i] || "", icon: icons ? icons[i] : null }));
    return cards;
  }
  function pushUi(force) {
    if (!aui || !aui.build) return;
    recount();
    uiState.cat = CATS[st.cat].id; uiState.pick = st.pick; uiState.ok = st.ok; uiState.reason = st.flashT > 0 ? st.flash : st.reason;
    uiState.del = st.del; uiState.count = map.count; uiState.canDelete = perm.del; uiState.rot = st.rot; uiState.lift = st.lift;
    if (!force && ui.cat === uiState.cat && ui.pick === uiState.pick && ui.ok === uiState.ok && ui.reason === uiState.reason &&
      ui.del === uiState.del && ui.count === uiState.count && ui.canDelete === uiState.canDelete && ui.rot === uiState.rot && ui.lift === uiState.lift) return;
    ui.cat = uiState.cat; ui.pick = uiState.pick; ui.ok = uiState.ok; ui.reason = uiState.reason; ui.del = uiState.del;
    ui.count = uiState.count; ui.canDelete = uiState.canDelete; ui.rot = uiState.rot; ui.lift = uiState.lift;
    try { aui.build.set(uiState); } catch (e) { /* the UI is optional */ }
  }
  function flash(text) { st.flash = text; st.flashT = 2.2; sound("denied"); pushUi(true); }

  // ---- open / close ----
  function open() {
    if (st.active) return true;
    refreshPerm(true);
    if (!perm.build) { flash(perm.reason || BUILD_TEXT.perm); say(perm.reason || BUILD_TEXT.perm); return false; }
    st.active = true; st.del = false; st.target = null; st.mode = "front"; st.flashT = 0;
    if (st.pick < 0 || st.pick >= TYPE_COUNT) st.pick = 0;
    try { if (ctx.setPointerMode) ctx.setPointerMode("build"); } catch (e) { /* older engine */ }
    if (ctx.cam && !cam.saved) {
      cam.saved = true; cam.wantDist = ctx.cam.wantDist; cam.maxDist = ctx.cam.maxDist; cam.pitch = ctx.cam.pitch; cam.t = 0;
      ctx.cam.maxDist = Math.max(ctx.cam.maxDist, 16);
    }
    uiState.tip = "";
    try { if (deps.tip) uiState.tip = deps.tip() || ""; } catch (e) { uiState.tip = ""; }
    if (aui && aui.build) { try { aui.build.show(makeCards(), uiState); } catch (e) { /* optional */ } }
    ui.cat = -1;
    sound("click");
    computeGhost();
    pushUi(true);
    return true;
  }
  function close(why) {
    if (!st.active) return;
    st.active = false;
    pieces.hideGhost(); pieces.highlight(null);
    try { if (ctx.setPointerMode) ctx.setPointerMode(null); } catch (e) { /* older engine */ }
    if (ctx.cam && cam.saved) { ctx.cam.wantDist = cam.wantDist; ctx.cam.maxDist = cam.maxDist; ctx.cam.pitch = cam.pitch; cam.saved = false; }
    if (aui && aui.build) { try { aui.build.hide(); } catch (e) { /* optional */ } }
    if (why === "lost") say(BUILD_TEXT.lost);
  }

  // ---- the ghost ----
  function frontPoint() {
    const p = ctx.player;
    const d = st.del ? 1.6 : 3;
    st.gx = Math.round(p.x + Math.sin(p.yaw) * d);
    st.gz = Math.round(p.z + Math.cos(p.yaw) * d);
  }
  // the screen point on the ground (stacked pieces counted): -> true when it hit
  function screenGround(sx, sy) {
    if (!ctx.screenToPlane) return false;
    const py = ctx.player ? ctx.player.y : 0;
    if (!ctx.screenToPlane(sx, sy, 0, 1, 0, py, out3)) return false;
    const top = pieces.heightAt(out3.x, out3.z);
    if (top > py + 0.05 && ctx.screenToPlane(sx, sy, 0, 1, 0, top, out3)) { /* refined once onto the top */ }
    return isFinite(out3.x) && isFinite(out3.z);
  }
  function computeGhost() {
    const p = ctx.player;
    if (st.mode === "mouse") {
      if (screenGround(st.sx, st.sy)) { st.gx = Math.round(out3.x); st.gz = Math.round(out3.z); } else frontPoint();
    } else if (st.mode === "touch") {
      if (Math.hypot(p.x - st.pinPX, p.z - st.pinPZ) > 4) st.mode = "front";
      st.gx = st.pinX; st.gz = st.pinZ;
      if (st.mode === "front") frontPoint();
    } else frontPoint();
    if (st.flashT > 0 && (st.gx !== st.fx || st.gz !== st.fz)) st.flashT = 0;   // the ghost moved: a fresh reason
    st.fx = st.gx; st.fz = st.gz;
    const type = st.pick;
    st.gy = Math.min(12, Math.max(0, Math.round((pieces.footprintTop(type, st.gx, st.gz, st.rot) + st.lift / 10) * 10) / 10));
    if (st.del) {
      const id = pieces.pick(st.gx, st.gz, 1.4, st.mode === "front" ? p.y : undefined);
      st.target = id;
      pieces.hideGhost();
      pieces.highlight(id);
      st.ok = !!id && perm.del;
      st.reason = !perm.build ? (perm.reason || BUILD_TEXT.perm) : !perm.del ? (perm.reason || BUILD_TEXT.delWait) : !id ? BUILD_TEXT.nothing : "";
      return;
    }
    pieces.highlight(null);
    st.reason = placeReason(type, st.gx, st.gy, st.gz);
    st.ok = !st.reason;
    pieces.ghost(type, st.gx, st.gy, st.gz, st.rot, st.ok);
  }
  function placeReason(type, x, y, z) {
    if (!perm.build) return perm.reason || BUILD_TEXT.perm;
    if (map.online === false) return BUILD_TEXT.offline;
    if (map.online === null) return BUILD_TEXT.loading;
    const p = ctx.player;
    if (p && Math.hypot(x - p.x, z - p.z) > FAR) return BUILD_TEXT.far;
    const r = map.check(type, x, y, z);
    if (!r) return "";
    if (r === "cap") return capText(type);
    return BUILD_TEXT[r] || BUILD_TEXT.out;
  }

  // ---- actions ----
  function publish(rec) {
    try { if (net && net.event && (!net.status || net.status === "online")) net.event({ k: "ed", pc: rec }); } catch (e) { /* offline */ }
  }
  function placeAt(type, x, z, r, y, fromUndo) {
    refreshPerm(true);
    type = type | 0;
    if (!TYPES[type]) return { ok: false, reason: BUILD_TEXT.out };
    const rot = ((r | 0) % 8 + 8) % 8;
    const yy = y === undefined || y === null ? pieces.footprintTop(type, x, z, rot) : y;
    const reason = placeReason(type, x, yy, z);
    if (reason) return { ok: false, reason };
    if (clockS - placeTimes[0] < 1 / PLACE_PER_S * 2) return { ok: false, reason: BUILD_TEXT.slow };
    const rec = fromUndo ? map.make(type, x, yy, z, rot, fromUndo) : map.make(type, x, yy, z, rot);
    if (!map.apply(rec, true)) return { ok: false, reason: BUILD_TEXT.full };
    placeTimes[0] = placeTimes[1]; placeTimes[1] = clockS;
    publish(rec);
    if (!fromUndo) { undoStack.push({ k: "place", id: rec[0], u: rec[6] }); if (undoStack.length > UNDO_MAX) undoStack.shift(); }
    sound("place");
    return { ok: true, id: rec[0], rec };
  }
  function deleteId(id, fromUndo) {
    refreshPerm(true);
    if (!perm.build) return { ok: false, reason: perm.reason || BUILD_TEXT.perm };
    if (!perm.del) return { ok: false, reason: perm.reason || BUILD_TEXT.delWait };
    if (map.online === false) return { ok: false, reason: BUILD_TEXT.offline };
    const before = map.find(id);
    if (!before || before[1] < 0) return { ok: false, reason: BUILD_TEXT.nothing };
    if (!pieceOk(before)) return { ok: false, reason: BUILD_TEXT.pad };
    while (delTimes.length && clockS - delTimes[0] > DEL_WINDOW) delTimes.shift();
    if (clockS - lastDel < DEL_GAP) return { ok: false, reason: BUILD_TEXT.slow };
    if (delTimes.length >= DEL_MAX) return { ok: false, reason: BUILD_TEXT.delSlow };
    const t = map.tomb(id);
    if (!map.apply(t, true)) return { ok: false, reason: BUILD_TEXT.nothing };
    lastDel = clockS; delTimes.push(clockS);
    publish(t);
    if (!fromUndo) { undoStack.push({ k: "del", rec: before.slice() }); if (undoStack.length > UNDO_MAX) undoStack.shift(); }
    sound("delete");
    return { ok: true, id };
  }
  function undo() {
    const a = undoStack[undoStack.length - 1];
    if (!a) return { ok: false, reason: "Nothing to undo" };
    let r;
    if (a.k === "place") {
      const cur = map.find(a.id);
      if (!cur || cur[1] < 0) { undoStack.pop(); return { ok: true, id: a.id, gone: true }; }   // already gone
      r = deleteId(a.id, true);
    } else {
      const p = a.rec;
      r = placeAt(p[1], p[2] / 10, p[4] / 10, p[5], p[3] / 10, p[0]);
    }
    if (r.ok) undoStack.pop();
    return r;
  }

  function doPlace() {
    computeGhost();
    if (st.del) {
      if (!st.target) { flash(st.reason || BUILD_TEXT.nothing); return false; }
      const r = deleteId(st.target);
      if (!r.ok) { flash(r.reason); return false; }
      st.target = null; computeGhost(); pushUi();
      return true;
    }
    if (!st.ok) { flash(st.reason); return false; }
    const r = placeAt(st.pick, st.gx, st.gz, st.rot, st.gy);
    if (!r.ok) { flash(r.reason); return false; }
    computeGhost(); pushUi();
    return true;
  }
  function pickType(type) {
    if (!TYPES[type]) return;
    st.pick = type; st.del = false;
    const ci = CATS.findIndex((c) => c.types.includes(type));
    if (ci >= 0) st.cat = ci;
    sound("click");
  }
  function cmd(name, arg) {
    if (name === "close") { close(); return true; }
    if (!st.active) return false;
    if (name !== "place" && name !== "undo") st.flashT = 0;
    switch (name) {
      case "pick": pickType(arg | 0); break;
      case "cat": {
        const byName = typeof arg === "string" ? CATS.findIndex((c) => c.id === arg) : -1;
        st.cat = byName >= 0 ? byName : arg === "next" || arg === undefined ? (st.cat + 1) % CATS.length : arg === "prev" ? (st.cat + CATS.length - 1) % CATS.length : Math.max(0, Math.min(CATS.length - 1, arg | 0));
        const ts = catTypes();
        if (ts.length && !ts.includes(st.pick)) st.pick = ts[0];
        if (CATS[st.cat].id === "tools") st.del = true; else st.del = false;
        sound("click");
        break;
      }
      case "card": { const ts = catTypes(); const i = arg | 0; if (ts[i] !== undefined) pickType(ts[i]); else if (CATS[st.cat].id === "tools" && i === 0) st.del = !st.del; break; }
      case "rotate": st.rot = (st.rot + (arg === -1 ? 7 : 1)) % 8; sound("click"); break;
      case "up": st.lift = Math.min(120, st.lift + 5); break;
      case "down": st.lift = Math.max(-120, st.lift - 5); break;
      case "delete": st.del = arg === undefined ? !st.del : !!arg; if (st.del) st.cat = CATS.findIndex((c) => c.id === "tools"); else if (CATS[st.cat].id === "tools") st.cat = 0; sound("click"); break;
      case "undo": { const r = undo(); if (!r.ok) flash(r.reason); break; }
      case "place": doPlace(); break;
      default: return false;
    }
    computeGhost();
    pushUi();
    return true;
  }

  // ---- input forwarded by arena.js (FIRST, before its own handling) ----
  const SWALLOW = { primary: 1, secondary: 1, tailSlap: 1, hold: 1, potion: 1, fire: 1, wig: 1 };
  function onAction(name) {
    if (!st.active) return false;
    if (name === "scream") { cmd("rotate"); return true; }
    if (SWALLOW[name]) return true;
    if (name.length === 6 && name.startsWith("trick")) { cmd("card", (name.charCodeAt(5) - 49)); return true; }
    return false;                    // jump, interact... still work while building
  }
  function onTap(sx, sy, kind) {
    if (!st.active) return false;
    const k = kind || (ctx.touch ? "touch" : "mouse");
    if (k === "mouse") {
      st.mode = "mouse"; st.sx = sx; st.sy = sy;
      doPlace();
      return true;
    }
    // touch: the tap moves the ghost there (or picks the piece to delete); the ✔ button places
    if (screenGround(sx, sy)) {
      st.mode = "touch"; st.pinX = Math.round(out3.x); st.pinZ = Math.round(out3.z);
      st.pinPX = ctx.player.x; st.pinPZ = ctx.player.z;
      computeGhost(); pushUi();
    }
    return true;
  }
  function onPointerMove(sx, sy) {
    if (!st.active) return false;
    st.mode = "mouse"; st.sx = sx; st.sy = sy;
    return true;
  }

  // ---- edits from the network (A11.6) ----
  function defaultPeerMay(peer) {
    const no = { build: false, score: 0 };
    if (!peer || peer.dupPid || peer.cheat) return no;
    const score = typeof peer.score === "number" ? peer.score : (peer.state && +peer.state.score) || 0;
    if (!net || !net.leader) return no;
    let L = null;
    try { L = net.leader(); } catch (e) { L = null; }
    if (!L) return no;
    if (!L.me && L.relayId === peer.id) return { build: true, score };
    let lists = null;
    if (L.me) { try { lists = deps.myBoss ? deps.myBoss() : null; } catch (e) { lists = null; } }
    else { const b = net.peers && net.peers.get ? net.peers.get(L.relayId) : null; lists = b && b.state ? b.state.boss : null; }
    const allowed = !!(lists && Array.isArray(lists.b) && peer.pid && lists.b.includes(peer.pid));
    return { build: allowed, score };
  }
  function receive(peer, ev) {
    if (!ev || ev.k !== "ed") return false;
    const rec = ev.pc;
    const kind = recKind(rec);
    if (!kind) return false;
    let p;
    try { p = deps.peerMay ? deps.peerMay(peer) : defaultPeerMay(peer); } catch (e) { p = null; }
    if (!p || !p.build) return false;
    if (kind === 1 && !pieceOk(rec)) return false;
    if (kind === -1) {
      if (!((p.score | 0) >= DELETE_AFTER)) return false;
      const target = map.find(rec[0]);
      if (target && target[1] >= 0 && !pieceOk(target)) return false;
    }
    const changed = map.apply(rec, false);
    if (changed && st.active) computeGhost();
    return changed;
  }

  // ---- per frame ----
  function update(dt) {
    clockS += dt;
    if (permT > 0) permT -= dt;
    if (st.flashT > 0) { st.flashT -= dt; if (st.flashT <= 0) pushUi(true); }
    try { map.update(dt); } catch (e) { /* never crash the arena */ }
    if (deps.updatePieces) pieces.update(dt);       // normally the world does it (arena-world.js update)
    catchUp(dt);
    if (!st.active) return;
    refreshPerm(false);
    if (!perm.build) { close("lost"); return; }
    if (ctx.cam && cam.saved && cam.t < 1) {
      cam.t = Math.min(1, cam.t + dt * 1.6);
      ctx.cam.wantDist += (14 - ctx.cam.wantDist) * Math.min(1, dt * 4);
      if (!(ctx.cam.manualT > 0)) ctx.cam.pitch += (0.9 - ctx.cam.pitch) * Math.min(1, dt * 4);
    }
    computeGhost();
    pushUi();
  }
  // the boss re-reads all 8 sectors every 180 s while 2+ players are live, and re-publishes what is newer (A11.3)
  function isBossNow() {
    try { if (deps.isBoss) return !!deps.isBoss(); const L = net && net.leader ? net.leader() : null; return !!(L && L.me); } catch (e) { return false; }
  }
  function livePlayers() {
    let n = 1;
    if (net && net.peers) for (const p of net.peers.values()) if (p.live !== false) n++;
    return n;
  }
  function catchUp(dt) {
    if (repub.length) {
      repubT -= dt;
      if (repubT <= 0) { repubT = REPUB_GAP; publish(repub.shift()); }
    }
    if (!net || map.online !== true) { catchT = 0; return; }
    if (!isBossNow() || livePlayers() < 2) { catchT = 0; return; }
    catchT += dt;
    if (catchT < CATCHUP_S) return;
    catchT = 0;
    map.refresh().then((newer) => { for (const r of newer) if (repub.length < 60) repub.push(r); }).catch(() => {});
  }

  async function start() {
    try { map.loadCache(); } catch (e) { /* no cache */ }
    const r = await map.load();
    if (st.active) computeGhost();
    return r;
  }
  async function leave() {
    close();
    try { await map.flush(); } catch (e) { /* offline */ }
  }

  return {
    open, close, update, onAction, onTap, onPointerMove, cmd, receive, placeAt, deleteId, undo, start, leave,
    resync: () => map.requestResync(),
    bind(a) { aui = a || null; },
    get active() { return st.active; },
    get undoCount() { return undoStack.length; },
    state() {
      return { open: st.active, count: map.count, cat: CATS[st.cat].id, pick: TYPES[st.pick].id, rot: st.rot, lift: st.lift, del: st.del,
        ok: st.ok, reason: st.flashT > 0 ? st.flash : st.reason, ghost: { x: st.gx, y: st.gy, z: st.gz, mode: st.mode }, target: st.target,
        undo: undoStack.length, online: map.online, dirty: map.dirty };
    },
    dispose() { close(); if (unlink) unlink(); },
  };
}
