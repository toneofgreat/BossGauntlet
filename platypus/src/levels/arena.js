// arena.js - THE ARENA (ARENA.md A6, A7, A8.6-A8.8, A10, A11, A13, A14.1, Part B). Owner: GAMEPLAY (from the UI owner's
// stub on). Everything the arena is, wired together:
//   world   arena-world.js   THE PILLOW PIT (shared "arenaWorld"), + arena-pieces.js (BUILD, shared "arenaPieces")
//   net     arena-net.js     the LIVE relay (rooms, governor, state blob, boss rule, chat, jumpscares)   (NETWORK)
//   remote  arena-remote.js  the other players' bodies, crowd LOD, crown, name tags
//   combat  arena-combat.js  fixed attacks + 4 move slots, victim-confirmed hits, KO poof / respawn, safe pads, dummies
//   wig     arena-wig.js     the boomerang wig (owner-authoritative catches)
//   build   arena-map.js + arena-build.js   the shared map in 8 kv sectors + build mode                (BUILD)
//   sound   arena-sound.js   (shared "arenaSound")
//   ui      ctx.arena.ui     arenaui.js: aui.bind({ act, build }) in enter, aui.unbind() in exit            (UI)
// Owner rule 9: every platypus that looks like a player IS a live relay connection. The only non-players are the three
// straw training dummies. __platy.arena.fakePeers exists only on localhost / 127.0.0.1 and its bodies say "TEST".
//
// Contract (LEVELS.md + A6): meta { id: 200 }, createLevel(ctx) -> { build, enter, start, update, exit, onAction, onJump,
// onLand, onTap, onPointerMove, onLook, skipTo, win, state, STEPS }. win() is a no-op (the arena cannot be won).
// STEPS: "connect" (title card, socket connecting, already walking), "play" (online), "practice" (offline, dummies only),
// "build" (build mode open: a sub-state of play), "offline" (a failure card is up).
import { createArenaWorld } from "../arena-world.js";
import { createArenaRemote, tagColor } from "../arena-remote.js";
import { createArenaCombat } from "../arena-combat.js";
import { createArenaWig } from "../arena-wig.js";
import { createArenaSound } from "../arena-sound.js";
import { createArenaNet } from "../arena-net.js";
import { ARENA_ON, ARENA_RELAY, ROOM_PREFIX, SOFT_CAP, MAX_ROOMS, MAP_NS, isLocalHost } from "../arena-config.js";
import { createArenaPieces } from "../arena-pieces.js";
import { createArenaMap } from "../arena-map.js";
import { createArenaBuild, BUILD_TEXT } from "../arena-build.js";
import { TYPES } from "../arena-data.js";
import { FLAG, packAnim } from "../arena-moves.js";
import { lookToWire, wireToLook } from "../cosmetics-data.js";
import { cleanRemoteText } from "../textfilter.js";

export const meta = { id: 200, title: "THE ARENA", kicker: "ONLINE" };
const STEPS = ["connect", "play", "practice", "build", "offline"];

const IDLE_S = 180, IDLE_GRACE_S = 30, HIDDEN_S = 60, ACTIVE_S = 60, SAVE_EVERY = 30, FLY_V = 5, FLY_CEIL = 30;
const BELL = TYPES.findIndex((t) => t.id === "bell");
const nowS = () => (typeof performance !== "undefined" ? performance.now() : Date.now()) / 1000;
const isHidden = () => { try { return typeof document !== "undefined" && !!document.hidden; } catch (e) { return false; } };
const localHost = () => { try { return isLocalHost(location.hostname); } catch (e) { return false; } };
const PID_RE = /^[0-9a-f]{12}$/;

export function createLevel(ctx) {
  const { THREE, player, platypus, ui, cinema, audio, fx } = ctx;
  const A = () => ctx.arena || {};
  const aui = () => (ctx.arena && ctx.arena.ui) || null;
  const P = () => ctx.progress;
  const cosApi = () => (ctx.progress && ctx.progress.cos) || null;
  const setting = (bit) => { const c = cosApi(); return c ? c.setting(bit) : bit === 1; };
  const FX = (name, a, b, c, d, e, f) => { const fn = fx && fx[name]; return typeof fn === "function" ? fn.call(fx, a, b, c, d, e, f) : undefined; };
  const snd = (name, a, b) => { const fn = sound && sound[name]; if (typeof fn === "function") { try { return fn.call(sound, a, b); } catch (e) { /* sounds are optional */ } } return undefined; };
  const isTouch = () => !!(ui && ui.touch) || !!ctx.touch;
  // touch players see the buttons, not the keys: "Press T (or 💬)" -> "Tap 💬", "Press 🔨 (B)" -> "Tap 🔨", "press E (or tap)" -> "tap"
  const TOUCH_TEXT = [
    [/Press T \(or 💬\)/g, "Tap 💬"], [/press E \(or tap\)/gi, "tap"], [/J stings, L slaps, 1-4 are your moves\./g, "Tap your move buttons to fight."],
    [/then click \(or tap ✔\)/g, "then tap ✔"], [/Press G to throw it/g, "Tap the wig button to throw it"], [/\bPress G\b/g, "Tap the wig button"], [/Press ([^\s()]+) \([A-Z]\)/g, "Tap $1"], [/ \([A-Z]\)/g, ""], [/\s{2,}/g, " "],
  ];
  const forTouch = (s) => { if (!isTouch() || typeof s !== "string") return s; for (const [re, to] of TOUCH_TEXT) s = s.replace(re, to); return s.trim(); };

  // ---------------------------------------------------------------- long-lived parts (built once)
  let world = null, sound = null, pieces = null, remote = null, combat = null, wig = null;
  // per visit
  let net = null, map = null, buildCtl = null, offNet = [];
  let step = "connect", gen = 0, opts = {}, practice = false, connecting = false, connectT = 0, cardKind = "", titleDone = false, pendingCard = "";
  let panelOpen = false, typing = false, flying = false, glideDown = false, ever = false;
  let myLists = { b: [], f: [] }, curLists = { b: [], f: [] }, bossWas = false, mayBuild = false, mayFly = false;
  let base0 = 0, sess = 0, unsaved = 0, saveT = 0, lastInput = 0, idleCard = false, idleAt = 0;
  let hiddenFor = 0, hiddenOut = false, hideTimer = 0, scareAt = 0, sessionName = "";
  let checkpoint = null, objKey = "", obj = 0, objT = 0, hintT = 0, hintLv = 0, hints = null, goal = null, goalAt = null;
  let attackSeq = -1, attacked = false, chatted = false, rang = false, placed = false, actLabel = null, musState = "", heatWas = 0;
  let powersKey = "", playersKey = "", playersT = 0, bossT = 0, wigKey = "", roomKey = "", tipsShown = false, bossPanelT = -1;
  const tagRowsArr = [];
  let bossNews = null, bossSaid = "";
  const fakes = new Map();
  const mergedPeers = new Map();
  const tmp = { x: 0, y: 0, z: 0, yaw: 0, anim: "", vx: 0, vz: 0 };
  const meObj = { x: 0, y: 0, z: 0, yaw: 0, look: null, ko: false, hidden: false };
  const EMPTY_MAP = new Map();

  // the network as the other modules see it: the live net + (localhost tests only) fake peers. Never sends for fakes.
  const NP = {
    get peers() {
      const live = net ? net.peers : EMPTY_MAP;
      if (!fakes.size) return live;
      mergedPeers.clear();
      for (const [k, v] of live) mergedPeers.set(k, v);
      for (const [k, v] of fakes) mergedPeers.set(k, v);
      return mergedPeers;
    },
    sample(p, out) { return p && p.fake ? fakeSample(p, out) : net ? net.sample(p, out) : false; },
    leader() { return net ? net.leader() : null; },
    event(ev) { return net && net.status === "online" ? net.event(ev) : 0; },
    get status() { return net ? net.status : "idle"; },
  };
  const myPid = () => (net && net.pid) || (A().online && A().online.pid) || "";
  const myName = () => (net && net.name) || (A().online && A().online.name) || sessionName || "Platypus";
  const myLook = () => { try { return A().look ? A().look() : null; } catch (e) { return null; } };
  const online = () => !!net && net.status === "online";
  const score = () => Math.max(0, Math.floor(base0 + sess));
  function btString() {
    const p = P(); let s = "";
    for (let i = 1; i <= 17; i++) s += p && p.isBeaten && p.isBeaten(i) ? "1" : "0";
    return s;
  }
  function hasSecret() { const p = P(); try { return p && p.hasEnding && p.hasEnding(16, "secret") ? 1 : 0; } catch (e) { return 0; } }
  let btCache = "", lookCache = null, mvCache = [];
  function refreshMe() {
    btCache = btString();
    lookCache = myLook() || {};
    const c = cosApi(); mvCache = c && c.get && Array.isArray(c.get().mv) ? c.get().mv.slice(0, 4) : [];
  }

  // ---------------------------------------------------------------- the state blob (A8.4): net adds v, pid, n, ev
  function getState() {
    const s = {
      score: score(), bt: btCache, sec: hasSecret(),
      cos: lookToWire(lookCache), mv: combat ? combat.moves.slice(0, 4) : mvCache,
      hp: combat ? combat.hp : 10, ko: combat && combat.ko ? 1 : 0, fly: flying ? 1 : 0, ty: typing ? 1 : 0,
      wig: wig ? wig.wire() : null,
      boss: net && net.isBoss() ? { b: myLists.b.slice(0, 12), f: myLists.f.slice(0, 12), js: 0 } : null,
    };
    return s;
  }

  // ---------------------------------------------------------------- helpers: objective, hints, marker, action prompt
  function objective(key, text, keys) { if (key !== objKey) { objKey = key; ui.setObjective(forTouch(text), forTouch(keys || "")); } }
  function setHints(a, b) { hints = a ? [forTouch(a), forTouch(b || a)] : null; hintT = 0; hintLv = 0; }
  function tickHints(dt) {
    if (!hints || panelOpen || cinema.playing) return;
    hintT += dt;
    if (hintLv === 0 && hintT > 20) { hintLv = 1; ui.hint(hints[0], 4.5); }
    else if (hintLv === 1 && hintT > 45) { ui.hint(hints[1], 6); hintT = 20; }
  }
  function setGoal(x, y, z, hex) {
    if (goalAt && goalAt.x === x && goalAt.z === z) return;
    goalAt = { x, y, z };
    if (goal && goal.set) { goal.set(x, y, z); return; }
    goal = FX("beacon", x, y, z, hex === undefined ? 0xffe08a : hex) || null;
  }
  function clearGoal() { if (goal && goal.remove) goal.remove(); goal = null; goalAt = null; }
  function hint(t, s) { ui.hint(forTouch(t), s || 2.6); }
  function say(t) { const u = aui(); if (u && u.chat) u.chat.add({ system: true, text: t }); }
  function banner(t, s, secs) { const u = aui(); if (u && u.banner) u.banner(t, s || "", secs || 3); else if (ui.banner) ui.banner(t, s || "", secs || 3); }
  function input() { lastInput = nowS(); if (idleCard) { idleCard = false; } }
  function bellSpot() {
    if (!map) return null;
    let best = null;
    for (const r of map.list()) if (r[1] === BELL) { if (!best || r[3] > best[3]) best = r; }
    return best ? { id: best[0], x: best[2] / 10, y: best[3] / 10, z: best[4] / 10 } : null;
  }
  function nameOf(pid) {
    if (!pid) return "Someone";
    if (pid === myPid()) return myName();
    for (const p of NP.peers.values()) if (p.pid === pid) return p.name || "Platypus";
    return "Platypus " + pid.slice(0, 4).toUpperCase();
  }
  function peerByPid(pid) { for (const p of NP.peers.values()) if (p.pid === pid && !p.dupPid) return p; return null; }
  function livePeers() { let n = 0; if (net) for (const p of net.peers.values()) if (p.live && p.pid) n++; return n; }
  function isBossPid(pid) { const L = NP.leader(); return !!(L && L.pid === pid && (L.me || (L.peer && !L.peer.dupPid))); }
  function permsOf(pid) {
    if (!pid) return null;
    const boss = isBossPid(pid);
    const b = boss || curLists.b.indexOf(pid) >= 0, f = boss || curLists.f.indexOf(pid) >= 0;
    return b || f ? { build: b, fly: f } : null;
  }

  // ---------------------------------------------------------------- build
  function build() {
    world = ctx.shared("arenaWorld", () => createArenaWorld(ctx));
    sound = ctx.shared("arenaSound", () => createArenaSound(ctx));
    pieces = ctx.shared("arenaPieces", () => createArenaPieces(ctx, { now: () => Date.now() }));
    world.setPieces(pieces);
    remote = createArenaRemote(ctx, {
      cos: A().cos || null, group: world.group, net: NP, myPid, me: () => meNow(),
      sensing: () => !!(combat && combat.sensing), perms: permsOf, hideCurse: () => setting(2),
      bodyCap, shadowCap,
    });
    combat = createArenaCombat(ctx, {
      world, sound,
      emit: (ev) => NP.event(ev), dirty: () => { if (net) net.dirty(); },
      myPid, targets: () => remote.targets,
      attacker(peer) {
        if (!peer) return null;
        return { live: peer.live !== false && !peer.dupPid, bt: peer.bt || (peer.state && peer.state.bt) || "", look: peer.look, holdsWig: wig ? wig.holdsWigOf(peer.pid) : false, pid: peer.pid, name: peer.name, ko: !!peer.ko };
      },
      posOf: (pid, out) => remote.posOf(pid, out),
      nameOf,
      onFeed(by, victim) {
        const u = aui(); if (!u || !u.kill) return;
        if (!by) return; // "fell off" is never shown (no shaming)
        u.kill(nameOf(by), tagColor(by), nameOf(victim), tagColor(victim));
      },
      ringHat() { const h = ctx.cosmetics && ctx.cosmetics.handle; if (h && h.ring) h.ring(); },
      ringPeer(peer) { if (peer && peer.pid) remote.ring(peer.pid); },
      reduceFlashes: () => setting(8),
      flying: () => flying,
      busy: () => !!(buildCtl && buildCtl.active) || panelOpen,
      hint: (t) => hint(t),
    });
    if (combat.group) world.group.add(combat.group);
    wig = createArenaWig(ctx, {
      cos: A().cos || null, group: world.group, sound, myPid,
      emit: (ev) => NP.event(ev), dirty: () => { if (net) net.dirty(); },
      me: () => meNow(),
      peers: () => NP.peers.values(),
      silent: (p) => p.live === false,
      posOf: (pid, out) => remote.posOf(pid, out),
      headOf: (pid) => remote.headOf(pid),
      setWigOff(pid, off) {
        if (pid === myPid()) { const h = ctx.cosmetics && ctx.cosmetics.handle; if (h && h.wigOff) h.wigOff(!!off); }
        else remote.setWigOff(pid, off);
      },
      canThrow: () => combat.canAttack(true) && !(buildCtl && buildCtl.active),
      markShot: (ch) => combat.markShot(ch),
      onHitMe: (peer, x, z) => combat.onWigHit(peer, x, z),
      hint: (t) => hint(t, 2.4),
      setPrompt: () => { /* the arena arbitrates the one action prompt (catch > bell > throne > retry) */ },
    });
    world.fallHandler = () => {
      if (!combat || combat.ko) return;
      combat.respawn("fell", checkpoint);
      hint("Whoops!", 1.4);
    };
  }
  // A10 budget (UHD 620: <= 225k tris): a full remote body is ~20k tris (+ its shadow), the built map up to ~36k.
  // A heavy map trades full bodies for the cheap crowd (everyone is still drawn, tagged and hittable).
  function mapTris() { const st = pieces && pieces.stats; return st ? st.tris | 0 : 0; }
  function bodyCap() { const t = mapTris(); return t > 24000 ? 2 : t > 12000 ? 3 : 5; }
  function shadowCap() { return mapTris() > 24000 ? 1 : 2; }
  function meNow() {
    meObj.x = player.x; meObj.y = player.y; meObj.z = player.z; meObj.yaw = player.yaw;
    meObj.look = lookCache; meObj.ko = !!(combat && combat.ko); meObj.hidden = !!player.hidden || !platypus.group.visible;
    return meObj;
  }
  function hardStop() { gen++; ctx.clearTimers(); }

  // ---------------------------------------------------------------- enter / start / exit
  function enter() {
    hardStop();
    opts = ctx.levelOpts.arena || {};
    practice = false; step = "connect"; cardKind = ""; connecting = false; connectT = 0; titleDone = false; pendingCard = "";
    panelOpen = false; typing = false; flying = false; glideDown = false; ever = false;
    myLists = { b: [], f: [] }; curLists = { b: [], f: [] }; bossWas = false; mayBuild = false; mayFly = false;
    sess = 0; unsaved = 0; saveT = 0; lastInput = nowS(); idleCard = false; idleAt = 0; hiddenFor = 0; hiddenOut = false; scareAt = 0;
    checkpoint = null; objKey = ""; obj = 0; objT = 0; hints = null; attacked = false; chatted = false; rang = false; placed = false;
    actLabel = null; musState = ""; heatWas = 0; powersKey = playersKey = wigKey = roomKey = ""; playersT = bossT = 0; tipsShown = false; bossPanelT = -1;
    fakes.clear(); bossNews = null; bossSaid = "";
    const S = A().save;
    base0 = S ? S.seconds | 0 : 0;
    sessionName = A().online && A().online.name ? "" : "Platypus " + String(myPid()).slice(0, 4).toUpperCase();
    refreshMe();
    ctx.setWorld(world);
    world.reset();
    world.setBossName("");
    // a spawn pad (random), facing the centre; the player can walk at once (the title card runs over the connection)
    const pad = world.spawnPads[(Math.random() * world.spawnPads.length) | 0];
    player.teleport(pad.x, pad.z, pad.yaw);
    player.enabled = true;
    remote.reset();
    combat.enter({ bt: btCache, look: lookCache, moves: mvCache });
    attackSeq = combat.seq;
    wig.enter();
    // the shared map: drawn from the cache at once, then the kv load (A11.3)
    map = createArenaMap({ store: A().online && A().online.store ? A().online.store : null, ns: opts.mapNs || MAP_NS });
    buildCtl = createArenaBuild({
      ctx, map, pieces, net: NP, aui: aui(), may: buildMay,
      myBoss: () => ({ b: myLists.b, f: myLists.f }), isBoss: () => !!(net && net.isBoss()),
      say: (t) => hint(t), sound: buildSound, tip: () => "",
    });
    buildCtl.start().catch(() => {});
    const u = aui();
    if (u && u.bind) u.bind({ act, build: { cmd: (n, a) => (buildCtl ? buildCtl.cmd(n, a) : false) } });
    if (u && u.setRoom) u.setRoom({ roomNo: 0, players: 1, practice: false });
    // A8.6: a hidden tab is noticed by a 1 s timer (requestAnimationFrame stops in a hidden tab)
    clearInterval(hideTimer);
    hideTimer = setInterval(watchHidden, 1000);
    if (opts.practice) goPractice(true);
    else connect();
    music("chill");
  }

  function start() {
    const g = gen;
    cinema.titleCard({ kicker: meta.kicker, title: meta.title }, () => {
      if (g !== gen) return;
      cinema.fade("clear", 1.0);
      play();
    });
  }
  // the title card is over: show the right state
  function play() {
    if (titleDone) return;
    titleDone = true;
    ui.showHud(true);
    if (pendingCard) { const k = pendingCard; pendingCard = ""; showCard(k); }
    else if (step !== "connect") { /* practice (a test override) or already decided */ }
    else if (online()) { step = "play"; onOnline(); }
    else if (connecting && !cardKind) {
      // still connecting: "Finding the Arena…" only after 1.5 s (A6 beat 1)
      const g = gen;
      ctx.after(1.5, () => { if (g === gen && step === "connect" && connecting && !cardKind) showCard("connecting"); });
      ctx.after(8, () => { if (g === gen && step === "connect" && connecting && cardKind === "connecting") showCard("connecting", { practice: true }); });
    }
    refreshObjective(true);
  }

  function exit() {
    hardStop();
    clearInterval(hideTimer); hideTimer = 0;
    stopFlying(true);
    if (buildCtl) { const b = buildCtl; try { b.leave().catch(() => {}); } catch (e) { /* offline */ } setTimeout(() => { try { b.dispose(); } catch (e) { /* gone */ } }, 0); }
    buildCtl = null; map = null;
    closeNet("leave");
    saveSeconds(true);
    fakes.clear();
    try { combat.exit(); } catch (e) { console.error(e); }
    try { wig.exit(); } catch (e) { console.error(e); }
    remote.reset();
    clearGoal();
    const u = aui();
    if (u && u.unbind) u.unbind();
    ui.setAction(null);
    ui.setObjective(null);
    step = "connect"; practice = false; panelOpen = false; typing = false;
    if (pieces) { pieces.hideGhost(); pieces.highlight(null); }
  }

  // ---------------------------------------------------------------- the connection
  function makeNet() {
    const c = cosApi();
    const n = createArenaNet({
      url: opts.relay || ARENA_RELAY, prefix: ROOM_PREFIX, softCap: SOFT_CAP, maxRooms: MAX_ROOMS, room: opts.room || undefined,
      name: (A().online && A().online.name) || sessionName, pid: (A().online && A().online.pid) || undefined,
      getState,
      isMuted: (pid) => !!(c && c.isMuted(pid)), isBlocked: (pid) => !!(c && c.isBlocked(pid)), chatOff: () => setting(4),
      toLook: (cos, name) => wireToLook(cos, name),
      log: (m) => { try { console.warn("[arena-net] " + m); } catch (e) { /* ignore */ } },
    });
    offNet = [
      n.on("status", onStatus),
      n.on("event", onNetEvent),
      n.on("state", (peer, prev) => { if (!prev && peer.name) { say(peer.name + " joined"); snd("join"); } }),
      n.on("leave", (peer, why) => { if (why !== "replaced" && peer.name && peer.seenState) { say(peer.name + " left"); snd("leave"); } }),
      n.on("chat", onChat),
      n.on("boss", onBoss),
      n.on("gap", () => { if (buildCtl) buildCtl.resync(); }),
      n.on("moving", () => { const u = aui(); if (u && u.setRoom) u.setRoom({ moving: true }); }),
      n.on("busy", () => { closeNet("busy"); failTo("busy"); }),
    ];
    return n;
  }
  function closeNet(why) {
    for (const off of offNet) { try { off(); } catch (e) { /* ignore */ } }
    offNet = [];
    if (net) { try { net.close(why || "leave"); } catch (e) { /* ignore */ } }
    net = null; connecting = false;
  }
  function connect() {
    closeNet("retry");
    if (!ARENA_ON) { failTo("off"); return; }
    practice = false;
    const g = gen;
    net = makeNet();
    connecting = true; connectT = 0;
    const u = aui(); if (u && u.setRoom) u.setRoom({ practice: false, reconnecting: false, moving: false });
    const n = net;
    n.connect().then((r) => {
      if (g !== gen || n !== net) return;
      connecting = false;
      if (r && r.ok) {
        hideCard();
        if (step === "connect" || step === "offline" || step === "practice") {
          // still under the title card? play() picks it up; otherwise go straight in
          if (titleDone) { step = "play"; onOnline(); }
        }
      } else failTo((r && r.reason) || "offline");
    }).catch(() => { if (g === gen && n === net) { connecting = false; failTo("offline"); } });
  }
  function onOnline() {
    ever = true;
    practice = false;
    hideCard();
    const u = aui();
    if (u && u.lost) u.lost(false);
    roomKey = "";
    // B2.2: the four first-time tips (once ever)
    const S = A().save;
    if (!tipsShown && S && !S.firstDone && u && u.tips) {
      tipsShown = true;
      u.tips(["Everyone here is a REAL player! 🦆", forTouch("Press T (or 💬) to chat. Be nice!"),
        "Fight with your moves! Getting bonked just poofs you back. Blue circles are SAFE.",
        "👑 The ARENA BOSS has played here the longest. Bosses can build, fly and give powers!"]);
      S.setFirstDone();
    }
    obj = 0; objT = 0; objKey = "";
    refreshObjective(true);
  }
  function onStatus(s) {
    const u = aui();
    if (s === "reconnecting") { if (u) { u.lost(true); u.setRoom({ reconnecting: true }); } stopFlying(false); }
    else if (s === "online") { if (u) { u.lost(false); u.setRoom({ reconnecting: false, moving: false }); } if (step === "play") roomKey = ""; }
    else if (s === "failed" && net && ever) {
      const r = net.reason || "";
      const n = net;
      setTimeout(() => { if (n === net && net.status === "failed") { closeNet("failed"); failTo(ever ? (r === "kicked" ? "kicked" : r === "dupe" ? "dupe" : "gaveup") : r); } }, 0);
    }
  }
  const CARD_OF = { off: "off", offline: "offline", timeout: "offline", closed: "offline", full: "full", dupe: "dupe", kicked: "kicked", gaveup: "gaveup", busy: "busy" };
  function failTo(reason) {
    const kind = CARD_OF[reason] || "offline";
    step = "offline";
    stopFlying(true);
    if (buildCtl && buildCtl.active) buildCtl.close("offline");
    const u = aui(); if (u && u.lost) u.lost(false);
    if (titleDone) showCard(kind); else pendingCard = kind;
    refreshObjective(true);
  }
  function showCard(kind, o) { cardKind = kind; const u = aui(); if (u && u.showCard) u.showCard(kind, o); }
  function hideCard() { if (!cardKind) return; cardKind = ""; const u = aui(); if (u && u.hideCard) u.hideCard(); }
  function goPractice(fromOpts) {
    closeNet("practice");
    hideCard();
    practice = true;
    step = "practice";
    stopFlying(true);
    if (buildCtl && buildCtl.active) buildCtl.close("offline");
    const u = aui(); if (u) { u.setRoom({ practice: true, reconnecting: false, moving: false, roomNo: 0, players: 1 }); u.lost(false); }
    void fromOpts;
    objKey = "";
    refreshObjective(true);
  }

  // ---------------------------------------------------------------- the net's events
  function onNetEvent(peer, ev, first) {
    if (!ev) return;
    if (ev.k === "ed") { if (buildCtl) buildCtl.receive(peer, ev); return; }
    if (first) return;
    combat.onEvent(peer, ev);
    wig.onEvent(peer, ev);
    if (ev.k === "js") {
      const ok = net && net.checkScare(peer, ev, { enabled: setting(1), visible: !isHidden(), busy: panelOpen || !!(buildCtl && buildCtl.active) || !!cardKind, ko: combat.ko });
      if (ok) jumpscareMe(ev.kind | 0, peer.name);
    } else if (ev.k === "fx" && ev.a === "bell") {
      const x = Array.isArray(ev.p) ? +ev.p[0] : NaN, z = Array.isArray(ev.p) ? +ev.p[1] : NaN;
      if (typeof ev.id === "string" && ev.id.length <= 8) pieces.ring(ev.id);
      const d = Number.isFinite(x) && Number.isFinite(z) ? Math.hypot(x - player.x, z - player.z) : 20;
      snd("bellDing", 0, sound && sound.gainAt ? sound.gainAt(d) : 0.5);
      if (peer.name && !peer.muted && !peer.blocked) say(peer.name + " rang the bell!");
    } else if (ev.k === "ow" && ev.by === myPid()) attacked = true;
  }
  function jumpscareMe(kind, fromName) {
    const u = aui();
    if (u && u.jumpscare) u.jumpscare(kind, fromName);
    snd("jumpscare", kind);
    if (!setting(8) && cinema.shake) cinema.shake(0.03, 0.35);
    scareAt = nowS();
  }
  function onChat(m) {
    if (!m) return;
    const u = aui();
    if (m.me) chatted = true;
    const hid = m.text === "(message hidden)";   // a received line that failed hate / personal (textfilter A9): greyed, no bubble
    if (u && u.chat) u.chat.add({ name: m.me ? myName() : m.name, color: tagColor(m.pid), text: m.text, me: !!m.me, pid: m.me ? "" : m.pid, hidden: hid });
    if (!m.me && m.pid && !hid) remote.say(m.pid, m.text);
    if (!m.me) snd("chatBlip");
  }
  function onBoss(cur, prev) {
    if (!cur) { world.setBossName(""); return; }
    const name = cur.me ? myName() : (cur.peer && cur.peer.name) || nameOf(cur.pid);
    world.setBossName(name);
    if (cur.me && !(prev && prev.me)) {
      myLists = { b: [], f: [] };   // a brand-new boss starts with empty lists (A8.7)
      if (net) net.dirty();
      const iv = P() && P().inv;
      if (iv && iv.uiBit && !iv.uiBit(16)) bossPanelT = 6;
    }
    // the banner + chat line wait until the crown has stayed put for 3 s: two close totals can swap it back and forth
    // (the net has no hysteresis), and a child should see ONE "X is the boss", not a stream of them
    bossNews = { relayId: cur.relayId, at: nowS() };
  }
  function tickBossNews() {
    if (!bossNews || nowS() - bossNews.at < 3) return;
    const L = net ? net.leader() : null;
    const n = bossNews; bossNews = null;
    if (!L || L.relayId !== n.relayId || L.relayId === bossSaid || step !== "play" && step !== "build") return;
    const first = !bossSaid;
    bossSaid = L.relayId;
    const name = L.me ? myName() : (L.peer && L.peer.name) || nameOf(L.pid);
    if (L.me) { if (livePeers() > 0) { banner("👑 You're the ARENA BOSS now!", forTouch("Press 👑 (P) to see your powers."), 3.5); snd("bossFanfare"); } }
    else if (!first) banner("👑 " + name + " is the ARENA BOSS!", "", 3);
    say("👑 " + name + " is the ARENA BOSS!");
  }

  // ---------------------------------------------------------------- arenaui's actions (A13)
  function act(name, arg) {
    input();
    switch (name) {
      case "chat": {
        if (!net || !online()) return { ok: false, reason: practice ? "off" : "slow" };
        const r = net.chat(arg);
        if (r && r.ok) chatted = true;
        return r;
      }
      case "typing": typing = !!arg; if (net) net.dirty(); return true;
      case "panel": panelOpen = !!arg; return true;
      case "fly": toggleFly(); return true;
      case "build": toggleBuild(); return true;
      case "wig": return wig.throwNow();
      case "catch": return wig.catchNow();
      case "grant": return grant(arg && arg.pid, arg && arg.what, !!(arg && arg.on));
      case "jumpscare": {
        if (!net) return false;
        const r = net.jumpscare(arg && Array.isArray(arg.pids) ? arg.pids : [], arg ? arg.kind | 0 : 0);
        if (r.ok) hint("BOO! Sent to " + r.to.length + (r.to.length === 1 ? " player." : " players."), 2);
        else if (r.reason === "cooldown") hint("Wait " + r.wait + " s for the next scare.", 2);
        else if (r.reason === "nobody") hint("Pick someone to scare first.", 2);
        return r;
      }
      case "retry": hideCard(); step = practice ? "practice" : "connect"; connect(); if (!online()) showCard("connecting"); return true;
      case "practice": goPractice(false); return true;
      case "back": ctx.quit(); return true;
      case "yes": idleCard = false; lastInput = nowS(); hideCard(); return true;
      case "goback": hiddenOut = false; hideCard(); step = "connect"; connect(); showCard("connecting"); return true;
      case "mute": if (net) net.refreshFlags(); playersKey = ""; return true;
    }
    return undefined;
  }
  function grant(pid, what, on) {
    if (!net || !net.isBoss() || typeof pid !== "string" || !PID_RE.test(pid) || pid === myPid()) return false;
    const k = what === "fly" ? "f" : "b";
    const L = myLists[k].filter((x) => x !== pid);
    if (on) { if (L.length >= 12) { hint("12 is the most!", 2); return false; } L.push(pid); }
    myLists[k] = L;
    net.dirty();
    playersKey = "";
    return true;
  }
  function buildMay() {
    if (practice || !online()) return { build: false, del: false, reason: BUILD_TEXT.offline };
    if (map && map.online === false) return { build: false, del: false, reason: BUILD_TEXT.offline };
    if (!mayBuild) return { build: false, del: false, reason: bossWas ? BUILD_TEXT.lost : BUILD_TEXT.perm };
    const del = score() >= 300;
    return { build: true, del, reason: del ? "" : BUILD_TEXT.delWait };
  }
  function buildSound(n) {
    if (n === "place") { snd("place"); placed = true; }
    else if (n === "delete") snd("remove");
    else if (n === "denied") { if (audio && audio.denied) audio.denied(); }
    else if (n === "click") { if (audio && audio.uiClick) audio.uiClick(); }
  }
  function toggleBuild() {
    if (!buildCtl) return false;
    if (buildCtl.active) { buildCtl.close(); return true; }
    if (flying) { /* building while flying is fine */ }
    const ok = buildCtl.open();
    if (ok) step = "build";
    return ok;
  }
  function toggleFly(want) {
    const on = want === undefined ? !flying : !!want;
    if (on === flying) return flying;
    if (on) {
      if (!mayFly || !online()) { hint("Only the boss can let you fly.", 2); return false; }
      if (combat.ko) return false;
      flying = true; glideDown = false;
      player.gravity = 0;
      if (player.grounded) { player.grounded = false; player.vy = 3; }
      combat.buttons({ down: "Down" });
      FX("windStreaks", true, Math.sin(player.yaw), Math.cos(player.yaw), 0.45);
      snd("gotPower");
    } else stopFlying(false);
    return flying;
  }
  function stopFlying(hard) {
    if (!flying && !glideDown) return;
    flying = false;
    player.gravity = 17;
    glideDown = !hard && !player.grounded;
    if (combat) combat.buttons({});
    FX("windStreaks", false);
  }

  // ---------------------------------------------------------------- per frame (A6 beat 2 order)
  function update(dt) {
    if (!(dt > 0)) dt = 0;
    const t = nowS();
    // the player's own input marks them active (A8.6 / A8.8)
    if (ctx.input && (Math.abs(ctx.input.x) > 0.1 || Math.abs(ctx.input.y) > 0.1)) lastInput = t;
    // 1. the network
    if (net) net.update(dt);
    if (hiddenOut && !isHidden() && cardKind !== "hidden") { showCard("hidden"); step = "offline"; }
    // boss + permissions as I see them right now (one read per frame, no getState())
    readPowers();
    // 2. remote players: sampling + LOD
    remote.update(dt, ctx.time ? ctx.time.now : t);
    // pieces: jump / speed / lava / spinner / flag / bell / hoop / tall grass
    let fxNow = 0;
    if (pieces && !combat.ko) fxNow = pieces.play(dt, player, pieceHooks);
    // 3. combat (sets the speed from its statuses), then the arena's own speed multipliers
    combat.update(dt);
    const ps = pieces ? pieces.playState : null;
    if (ps && ps.speedT > 0) player.maxSpeed *= 1.8;
    if (flying) player.maxSpeed *= 1.3;
    if (combat.seq !== attackSeq) { attackSeq = combat.seq; if (combat.shot !== "-" && combat.shot !== "H") attacked = true; }
    // 4. the wig
    wig.update(dt);
    // flying (A8.7)
    updateFly(dt);
    // panels / chat stop the player (A13.4); a KO'd player stays down
    if (!combat.ko) player.enabled = !panelOpen;
    // 5. build (its own rules; the world updates the pieces)
    if (buildCtl) { buildCtl.update(dt); if (step === "build" && !buildCtl.active) step = practice ? "practice" : online() ? "play" : "connect"; }
    // 6. arena seconds (A8.8) + idle / hidden (A8.6)
    tickSeconds(dt, t);
    tickIdle(t);
    // 7. name tags, HUD bits
    const u = aui();
    if (u && u.tags) u.tags.set(remote.tagRows(tagRowsArr));
    updateHud(dt, u, fxNow);
    // objective, hints, marker, music
    tickObjective(dt);
    tickHints(dt);
    tickMusic();
    tickBossNews();
    if (bossPanelT > 0) {
      bossPanelT -= dt;
      if (bossPanelT <= 0) {
        bossPanelT = -1;
        const iv = P() && P().inv;
        // first time as boss: a hint, never a panel that pops up over a fight (panels stop the player, A13.4)
        if (net && net.isBoss() && u && !u.panelOpen && !cardKind && step === "play" && combat.heat <= 0) { if (iv && iv.setUiBit) iv.setUiBit(16); hint("👑 You're the boss! Press 👑 (P) to give powers and build.", 5); }
        else if (net && net.isBoss()) bossPanelT = 4;
      }
    }
    // 8. my move frame (the governor decides)
    if (net && net.status === "online") net.sendMove(player.x, player.y, player.z, player.yaw, myAnim(fxNow));
  }
  const pieceHooks = {
    onJump() { snd("boing"); },
    onSpeed() { snd("zip"); },
    onLava() { if (!combat.ko) { combat.respawn("lava", checkpoint); hint("TOO HOT!", 1.4); } },
    onFlag(id, x, y, z) {
      checkpoint = { x: x / 10, z: z / 10, yaw: player.yaw };
      pieces.flagColor(id, parseInt(tagColor(myPid()).slice(1), 16));
      snd("flagUp"); hint("Checkpoint!", 1.4);
    },
    onHoop() { snd("sparkle"); FX("sparkle", new THREE.Vector3(player.x, player.y + 0.5, player.z), 0xfff0a0, 14); },
    onSpin() { snd("bonk"); },
  };
  function readPowers() {
    const L = net ? net.leader() : null;
    const iAmBoss = !!(L && L.me) && online();
    if (iAmBoss) { curLists.b = myLists.b; curLists.f = myLists.f; }
    else {
      const bp = L && L.peer && L.peer.state ? L.peer.state.boss : null;
      curLists.b = bp && Array.isArray(bp.b) ? bp.b : []; curLists.f = bp && Array.isArray(bp.f) ? bp.f : [];
    }
    const pid = myPid();
    const dup = !!(net && net.meDup);
    const b = online() && !dup && (iAmBoss || curLists.b.indexOf(pid) >= 0);
    const f = online() && !dup && (iAmBoss || curLists.f.indexOf(pid) >= 0);
    if (step === "play" || step === "build") {
      if (b && !mayBuild && !iAmBoss && ever) { banner(nameOf(L && L.pid) + " gave you BUILDING!", forTouch("Press 🔨 (B)"), 3.2); snd("gotPower"); }
      if (f && !mayFly && !iAmBoss && ever) { banner(nameOf(L && L.pid) + " gave you FLYING!", forTouch("Press 🕊 (V)"), 3.2); snd("gotPower"); }
    }
    if (!f && mayFly && flying) { stopFlying(false); hint("No more flying — gliding down!", 2); }
    if (!b && mayBuild && buildCtl && buildCtl.active) buildCtl.close("lost");
    bossWas = bossWas || iAmBoss;
    mayBuild = b; mayFly = f;
  }
  function updateFly(dt) {
    if (flying) {
      if (combat.ko || !online()) { stopFlying(!online()); return; }
      const held = ctx.input && ctx.input.held;
      const up = held && held("jump"), down = held && held("down");
      player.gravity = 0;
      const wantV = up ? FLY_V : down ? -FLY_V : 0;
      if (player.grounded) { if (up) { player.grounded = false; player.vy = FLY_V; } }
      else player.vy += (wantV - player.vy) * Math.min(1, dt * 8);
      if (player.y > FLY_CEIL) { player.y = FLY_CEIL; if (player.vy > 0) player.vy = 0; }
      // no hovering low over a spawn pad or the throne (A8.7)
      const nearThrone = Math.hypot(player.x - world.throne.x, player.z - world.throne.z) < world.throne.r;
      if (!player.grounded && (world.padAt(player.x, player.z) >= 0 || nearThrone)) {
        const floor = world.heightAt(player.x, player.z) + 3;
        if (player.y < floor) { player.y += Math.min(floor - player.y, dt * 6); if (player.vy < 0) player.vy = 0; }
      }
    } else if (glideDown) {
      if (player.grounded || combat.ko) glideDown = false;
      else if (player.vy < -1.5) player.vy = -1.5;
    }
  }
  function myAnim(fxNow) {
    let base = "i";
    if (typing && !player.moving) base = "t";
    else if (flying) base = "y";
    else if (player.diving) base = "d";
    else if (player.swimming) base = "s";
    else if (!player.grounded) base = player.vy > 0 ? "j" : "f";
    else if (player.moving) base = player.speed > 2.2 ? "r" : "w";
    let extra = 0;
    if (wig.holding) extra |= FLAG.WIG;
    if (combat.sneaking && fxNow === 7 /* FX_TALLGRASS */) extra |= FLAG.INVIS;
    return combat.animString(base, extra);
  }
  function tickSeconds(dt, t) {
    const others = net && online() ? livePeers() : 0;
    if (others > 0 && t - lastInput < ACTIVE_S) { sess += dt; unsaved += dt; }
    saveT += dt;
    if (saveT >= SAVE_EVERY) { saveT = 0; saveSeconds(false); }
  }
  function saveSeconds(durable) {
    const S = A().save;
    const n = Math.floor(unsaved);
    if (!S || !S.addSeconds) return;
    if (n > 0) { unsaved -= n; S.addSeconds(n, { durable: !!durable }); }
    else if (durable) S.addSeconds(0, { durable: true });
  }
  function watchHidden() {
    if (!net || practice) { hiddenFor = 0; return; }
    if (isHidden()) {
      hiddenFor += 1;
      if (hiddenFor >= HIDDEN_S && !hiddenOut) { hiddenOut = true; saveSeconds(true); closeNet("hidden"); }
    } else hiddenFor = 0;
  }
  function tickIdle(t) {
    if (practice || !net || step === "offline") { idleCard = false; return; }
    if (!idleCard && t - lastInput > IDLE_S && !cardKind) { idleCard = true; idleAt = t; showCard("idle", { secs: IDLE_GRACE_S }); return; }
    if (idleCard && cardKind !== "idle") { idleCard = false; lastInput = t; return; }
    if (idleCard && t - idleAt > IDLE_GRACE_S) {
      idleCard = false; hideCard();
      ui.hint("You left the Arena because you were away. Come back any time!", 5);
      ctx.quit();
    }
  }

  // the HUD bits arenaui shows: room pill, powers, wig button, players list, boss panel, the action prompt
  function updateHud(dt, u, fxNow) {
    if (!u) return;
    const N = net && online() ? livePeers() + 1 + fakes.size : 1;
    const rk = (practice ? "p" : "") + (net ? net.roomNo : 0) + "|" + N + "|" + (net ? net.status : "");
    if (rk !== roomKey) { roomKey = rk; u.setRoom({ roomNo: net && net.roomNo ? net.roomNo : 0, players: N, practice, reconnecting: !!net && net.status === "reconnecting", moving: false }); }
    const isBoss = !!(net && net.isBoss() && online());
    const pk = (mayBuild ? 1 : 0) + "" + (mayFly ? 1 : 0) + (isBoss ? 1 : 0) + (flying ? 1 : 0) + (buildCtl && buildCtl.active ? 1 : 0);
    if (pk !== powersKey) { powersKey = pk; u.setPowers({ build: mayBuild, fly: mayFly, boss: isBoss, flying, building: !!(buildCtl && buildCtl.active) }); u.setFlying(flying); }
    // the wig button
    const L = lookCache || {};
    let ws = "none", wt = "", wcd = 0;
    if (wig.holding || L.held === "wig") {
      if (wig.held) { ws = "taken"; wt = wig.label(nameOf); }
      else if (wig.canThrow) ws = "ready";
      else if (wig.cooldown > 0) { ws = "cooldown"; wcd = wig.cooldown / 2.5; }
      else ws = "flying";
      if (wig.holding) wt = wt || "Throw it back! (G)";
    }
    const wk = ws + "|" + wt + "|" + Math.round(wcd * 20);
    if (wk !== wigKey) { wigKey = wk; u.wig.set({ state: ws, text: forTouch(wt), cd: wcd }); }
    // the action prompt: CATCH! > ring the bell > sit on the throne > try online again (practice)
    let want = null;
    if (wig.catchableNow) want = "CATCH!";
    else if (pieces && pieces.playState && pieces.playState.bellNear) want = "Ring the bell";
    else if (Math.hypot(player.x - world.throne.seat.x, player.z - world.throne.seat.z) < 1.3 && player.grounded) want = "Sit";
    else if (practice) want = "Try online again";
    if (want !== actLabel) { actLabel = want; ui.setAction(want ? forTouch(want) : null, "interact"); }
    // the player list + card (2 Hz, only on change) and the boss panel countdown
    playersT -= dt;
    if (playersT <= 0) {
      playersT = 0.5;
      const rows = playerRows();
      let key = "";
      for (const r of rows) key += r.pid + r.name + r.boss + r.seconds + r.bonks + r.build + r.fly + (r.tx || "") + "|";
      if (key !== playersKey) { playersKey = key; u.players.set(rows); }
      u.boss.set({ isBoss, cooldown: net ? net.scareWait() : 0, b: myLists.b, f: myLists.f });
    }
    void fxNow;
  }
  function playerRows() {
    const rows = [];
    const me = myPid();
    rows.push({ pid: me, name: myName(), color: tagColor(me), boss: isBossPid(me), me: true, seconds: score(), bonks: combat.bonks.get(me) | 0,
      build: mayBuild, fly: mayFly, tx: lookCache && lookCache.tx ? lookCache.tx : "", look: lookCache });
    for (const p of NP.peers.values()) {
      if (!p.pid || p.live === false || !p.seenState && !p.fake) continue;
      const pm = permsOf(p.pid);
      const tx = p.look && p.look.tx ? cleanRemoteText(p.look.tx, "shirt", setting(2)) || "" : "";
      rows.push({ pid: p.pid, name: p.name || "Platypus", color: tagColor(p.pid), boss: isBossPid(p.pid), me: false,
        seconds: p.score | 0, bonks: combat.bonks.get(p.pid) | 0, build: !!(pm && pm.build), fly: !!(pm && pm.fly), tx, look: p.look });
    }
    return rows;
  }

  // ---------------------------------------------------------------- objectives (Part B2.3)
  function refreshObjective(force) { if (force) objKey = ""; tickObjective(0); }
  function tickObjective(dt) {
    objT += dt;
    if (step === "offline") { objective("off", "The Arena can't be reached right now.", ""); clearGoal(); setHints(null); return; }
    if (practice) {
      objective("pr", "Practise your moves on the dummies!", isTouch() ? "tap Try online again" : "E = try online again");
      setGoal(world.training.x, 1.6, world.training.z, 0xffe08a);
      if (hints === null) setHints("The straw dummies are at the far end, by the sign.", "Walk to the glowing marker and try your moves!");
      return;
    }
    if (step === "connect" && !online()) { objective("cn", "Finding the other platypusses…", ""); return; }
    const alone = livePeers() + fakes.size === 0;
    const bell = bellSpot();
    if (alone) {
      if (obj < 10) { obj = 10; objT = 0; }
      if (obj === 10 && attacked) { obj = 11; objT = 0; }
      if (obj === 11 && (placed || objT > 40)) { obj = 12; objT = 0; }
      if (obj === 12 && rang) { obj = 13; objT = 0; }
      if (obj === 10) { objective("a0", "Nobody else is here right now. Practise on the dummies — players can join any time!"); setGoal(world.training.x, 1.6, world.training.z); setHintsOnce("a0", "The straw dummies are by the PRACTICE sign.", "Follow the glowing marker to the dummies."); }
      else if (obj === 11) { objective("a1", "You're the 👑 boss while you're alone! Press 🔨 (B) to build something"); clearGoal(); setHintsOnce("a1", forTouch("Press 🔨 (B), pick a piece, then click (or tap ✔)."), "Bosses can build: grass, trees, jump pads…"); }
      else if (obj === 12) { objective("a2", "Ring the bell at the top of the Wobble Run!"); if (bell) setGoal(bell.x, bell.y + 2.2, bell.z); else clearGoal(); setHintsOnce("a2", "Climb the Wobble Run: jump pads, planks, then the bell.", "Walk to the glowing marker and press E (or tap) at the bell."); }
      else { objective("a3", "Have fun! Play in the Arena to become the 👑 boss"); clearGoal(); setHintsOnce("a3", null); }
      return;
    }
    if (obj >= 10 || obj < 0) { obj = 0; objT = 0; }
    if (obj === 0 && (chatted || objT > 20)) { obj = 1; objT = 0; }
    if (obj === 1 && attacked) { obj = 2; objT = 0; }
    if (obj === 2 && rang) { obj = 3; objT = 0; }
    if (obj === 0) { objective("o0", "Say hi! Press T (or 💬)"); clearGoal(); setHintsOnce("o0", null); }
    else if (obj === 1) { objective("o1", "Try your moves on someone — or on the dummies"); setGoal(world.training.x, 1.6, world.training.z); setHintsOnce("o1", forTouch("J stings, L slaps, 1-4 are your moves. Blue circles are SAFE."), "The straw dummies are by the PRACTICE sign."); }
    else if (obj === 2) { objective("o2", "Climb the Wobble Run and ring the bell!"); if (bell) setGoal(bell.x, bell.y + 2.2, bell.z); else clearGoal(); setHintsOnce("o2", "Jump pads, planks and a spinner: the bell is at the top.", "Walk to the glowing marker and press E (or tap) at the bell."); }
    else { objective("o3", "Have fun! Play in the Arena to become the 👑 boss"); clearGoal(); setHintsOnce("o3", null); }
  }
  let hintsFor = "";
  function setHintsOnce(key, a, b) { if (hintsFor === key) return; hintsFor = key; setHints(a, b); }
  function tickMusic() {
    const heat = combat.heat > 0;
    if (heat && !heatWas) music("combat"); else if (!heat && heatWas) music("chill");
    heatWas = heat;
  }
  function music(state) {
    if (musState === state) return;
    musState = state;
    const m = ctx.music; if (m && m.play) { try { m.play(state, { intensity: state === "combat" ? 0.55 : 0.3, at: "bar" }); } catch (e) { /* ignore */ } }
  }

  // ---------------------------------------------------------------- input
  function onAction(name) {
    input();
    if (buildCtl && buildCtl.onAction(name)) return true;
    if (flying && name === "jump") return true;
    if (name === "interact") {
      if (wig.catchableNow) { wig.catchNow(); return true; }
      const bn = pieces && pieces.playState ? pieces.playState.bellNear : null;
      if (bn) { ringBell(bn); return true; }
      if (actLabel === "Sit") { sitThrone(); return true; }
      if (practice) { connect(); showCard("connecting"); step = "connect"; return true; }
      return false;
    }
    if (name === "wig") return wig.throwNow();
    if (step === "offline" && cardKind) return false;
    return combat.onAction(name);
  }
  function ringBell(id) {
    pieces.ring(id);
    snd("bellDing");
    FX("confetti", new THREE.Vector3(player.x, player.y + 1.4, player.z), null, 40);
    if (platypus.cheer) platypus.cheer();
    rang = true;
    NP.event({ k: "fx", a: "bell", id, p: [Math.round(player.x * 100) / 100, Math.round(player.z * 100) / 100] });
    hint("DING! You rang the bell!", 2);
  }
  function sitThrone() {
    const s = world.throne.seat;
    player.teleport(s.x, s.z, s.yaw);
    if (platypus.cheer) platypus.cheer();
    snd("throneSit");
  }

  // ---------------------------------------------------------------- the debug seam (A14.1)
  function fakeSample(p, out) {
    const t = nowS() - p.t0, a = p.ph + t * p.w;
    out.x = p.cx + Math.sin(a) * p.r; out.z = p.cz + Math.cos(a) * p.r;
    out.y = world.heightAt(out.x, out.z);
    out.vx = Math.cos(a) * p.r * p.w; out.vz = -Math.sin(a) * p.r * p.w;
    out.yaw = Math.atan2(out.vx, out.vz);
    const sp = Math.abs(p.w) * p.r;
    out.anim = packAnim(sp > 2.2 ? "r" : "w", "-", 0, 0, Math.round(sp * 10));
    return true;
  }
  const HATS = ["beach", "umbrella", "alarm", "tophat", "tallhat", "crown", "hghat", ""];
  const SHIRTS = ["dj", "suit", "shotgun", "custom", "", "armor"];
  function fakePeers(n) {
    fakes.clear();
    n = Math.max(0, Math.min(19, n | 0));
    const t0 = nowS();
    for (let i = 0; i < n; i++) {
      const pid = (0xf0000000000 + i * 0x1111111).toString(16).padStart(12, "0").slice(-12);
      const ring = i < 5 ? 4 + i * 1.4 : 8 + (i % 7) * 2.4;
      const look = Object.assign(wireToLook({}, "TEST " + (i + 1)) || {}, { hat: HATS[i % HATS.length], held: i === 1 ? "wig" : "", skin: i % 5 === 3 ? "green" : i % 5 === 4 ? "magma" : "",
        shirt: SHIRTS[i % SHIRTS.length], aura: i === 0 ? "idaura" : "", feet: i % 3 === 0 ? "sandals" : "", hair: i % 4 === 2 ? "tallgrass" : "" });
      if (look.shirt === "custom") { look.tx = "TEST SHIRT " + (i + 1); look.txc = i % 6; }
      fakes.set("fake" + i, {
        id: "fake" + i, pid, name: "TEST " + (i + 1), order: 1000 + i, live: true, fake: true, seenState: true, dupPid: false, cheat: false,
        muted: false, blocked: false, look, score: 0, hp: 10 - (i % 4), ko: false, flying: false, typing: false, bt: "11111111111111111",
        state: { bt: "11111111111111111", ty: 0, wig: null, boss: null, hp: 10 - (i % 4) }, lastHeard: t0,
        cx: player.x * 0.6, cz: player.z * 0.6, r: ring, w: (i % 2 ? 1 : -1) * (0.22 + 0.05 * (i % 3)), ph: i * 1.7, t0,
      });
    }
    return n;
  }
  function worstMap() {
    const order = [4, 21, 20, 5, 7, 3, 19, 1, 2, 14, 16, 6, 8, 12, 0, 10, 9, 11, 13, 15, 17, 18];
    const recs = []; let k = 0;
    for (const ty of order) for (let i = 0; i < TYPES[ty].cap && recs.length < 400; i++) {
      const a = (k * 2.399) % (Math.PI * 2), r = 9 + (k % 29);
      recs.push(["w" + (k++).toString(36).padStart(4, "0"), ty, Math.round(Math.sin(a) * r * 10), 0, Math.round(Math.cos(a) * r * 10), k % 8, 1]);
    }
    pieces.setAll(recs);
    return recs.length;
  }
  const dbg = {
    state() {
      const L = net ? net.leader() : null;
      const peers = [];
      for (const p of NP.peers.values()) {
        const v = remote.views.get(p.id);
        let x = NaN, z = NaN;
        if (v && v.ok) { x = v.x; z = v.z; } else if (NP.sample(p, tmp)) { x = tmp.x; z = tmp.z; }
        peers.push({ id: p.id, pid: p.pid, name: p.name, live: p.live !== false, fake: !!p.fake, x: +(+x).toFixed(2), z: +(+z).toFixed(2), hp: p.hp | 0, ko: !!p.ko, flying: !!p.flying, look: p.look, score: p.score | 0, dupPid: !!p.dupPid });
      }
      const info = ctx.renderer && ctx.renderer.info ? ctx.renderer.info.render : { calls: 0, triangles: 0 };
      return {
        step, status: net ? net.status : practice ? "practice" : "idle", room: net ? net.room : "", roomNo: net ? net.roomNo : 0, myId: net ? net.myId : "",
        pid: myPid(), name: myName(), boss: L ? { pid: L.pid, me: !!L.me } : null, perms: { build: mayBuild, fly: mayFly, lists: { b: curLists.b.slice(), f: curLists.f.slice() } },
        peers, hp: combat.hp, max: combat.max, ko: combat.ko, flying, x: +player.x.toFixed(2), z: +player.z.toFixed(2), y: +player.y.toFixed(2),
        build: buildCtl ? Object.assign({ count: map ? map.count : 0 }, buildCtl.state()) : { open: false, count: 0 },
        map: map ? map.stats() : { count: 0 }, wig: wig.wire(), wigState: wig.state(), score: score(), card: cardKind, panel: panelOpen, typing,
        objective: objKey, combat: combat.state(), net: net ? Object.assign({}, net.stats) : null,
        render: { calls: info.calls, tris: info.triangles }, parts: { world: world.stats(), remote: remote.stats(), pieces: pieces ? Object.assign({}, pieces.stats) : null },
        aui: aui() && aui().state ? aui().state() : null,
      };
    },
    net: () => (net ? Object.assign({}, net.stats) : { sent: 0 }),
    peers: () => dbg.state().peers,
    boss: () => (net ? net.leader() && { pid: net.leader().pid, me: net.leader().me } : null),
    setSeconds(s) { s = Math.max(0, +s || 0); base0 = s - sess; const S = A().save; if (S && S.seconds < s) S.addSeconds(s - S.seconds); if (net) net.dirty(); return score(); },
    grant: (pid, what, on) => grant(pid, what, on !== false),
    fly: (on) => toggleFly(on === undefined ? true : !!on),
    place(type, x, z, r, y) { const res = buildCtl ? buildCtl.placeAt(type | 0, +x, +z, r | 0, y === undefined ? undefined : +y) : { ok: false, reason: "no build" }; dbg.lastPlace = res; if (res.ok) placed = true; return res.ok ? res.id : null; },
    del(id) { return buildCtl ? buildCtl.deleteId(id) : { ok: false }; },
    undo() { return buildCtl ? buildCtl.undo() : { ok: false }; },
    mapReload() { return map ? map.load() : null; },
    openBuild: () => toggleBuild(),
    attack(id, targetPid) { input(); if (id === "wig") { const p = targetPid ? peerByPid(targetPid) : null; if (p && remote.posOf(targetPid, tmp)) return wig.throwNow(tmp.x - player.x, tmp.z - player.z); return wig.throwNow(); } return combat.perform(id, targetPid); },
    wigThrow: (dx, dz) => { input(); return wig.throwNow(dx, dz); },
    wigCatch: () => { input(); return wig.catchNow(); },
    say: (text) => act("chat", text),
    jumpscare: (pids, kind) => act("jumpscare", { pids: pids === "all" ? Array.from(NP.peers.values()).filter((p) => p.live && p.pid && !p.fake).map((p) => p.pid) : pids, kind }),
    setting(bit, on) { const c = cosApi(); if (c) c.setSetting(bit, !!on); if (net) net.refreshFlags(); return setting(bit); },
    dropSocket: () => (net ? net.dropSocket() : false),
    practice: () => { goPractice(false); return true; },
    retry: () => act("retry"),
    visible: () => (ctx.debug && ctx.debug.mg && ctx.debug.mg.visible ? ctx.debug.mg.visible() : null),
    idleNow() { lastInput = nowS() - IDLE_S - 1; return true; },
    hiddenNow() { if (net) { hiddenOut = true; closeNet("hidden"); } return true; },
    get wig() { return wig; }, get combat() { return combat; }, get remote() { return remote; }, get world() { return world; }, get pieces() { return pieces; },
    get netObj() { return net; }, get buildCtl() { return buildCtl; }, get map() { return map; },
  };
  if (localHost()) {
    dbg.fakePeers = fakePeers;
    dbg.fullMap = worstMap;
    dbg.restoreMap = () => { if (map) pieces.setAll(map.list()); return true; };
  }
  if (ctx.debug) ctx.debug.arena = dbg;

  const api = {
    build, enter, start, exit, update,
    onAction,
    onJump() { input(); }, onLand() {},
    onTap(sx, sy, kind) { input(); return buildCtl ? buildCtl.onTap(sx, sy, kind) : false; },
    onPointerMove(sx, sy) { if (buildCtl) buildCtl.onPointerMove(sx, sy); },
    // main.js calls this after an equip (the inventory is open over the arena): new look -> moves, wig, the state
    onLook() {
      refreshMe();
      combat.setLook(lookCache);
      combat.setMoves(mvCache);
      if (net) net.dirty();
      wigKey = "";
    },
    skipTo(name) {
      if (name === "play") { if (cinema.skip) cinema.skip(); cinema.fade("clear", 0.3); play(); return true; }
      if (name === "practice") { if (cinema.skip) cinema.skip(); cinema.fade("clear", 0.3); play(); goPractice(false); return true; }
      if (name === "build") { if (cinema.skip) cinema.skip(); return toggleBuild(); }
      if (name === "offline") { if (cinema.skip) cinema.skip(); closeNet("test"); failTo("offline"); return true; }
      return name === "connect";
    },
    win() { /* the arena cannot be won */ },
    state() {
      return { step, status: net ? net.status : practice ? "practice" : "idle", room: net ? net.room : "", hp: combat ? combat.hp : 0, flying, card: cardKind, objective: objKey };
    },
    STEPS,
  };
  return api;
}
