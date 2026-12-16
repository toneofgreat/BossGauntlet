// src/platform/studio/studio.js — Oof Studio's entry point: the closed → edit ⇄
// playtest state machine, the top and tool bars, the share dialog, and the playtest
// round trip. Spec 11 §5.1, §5.6.1, §5.7's dialogs, §5.8.
//
// The shell lazily import()s this module the first time the #/studio/... route fires,
// so none of Studio is on the boot path (§4).
//
// Style note: see palette.js's header for why every colour is var(name, fallback).

import * as placeApi from "../../engine/place.js";
import * as store from "./store.js";
import { createFlyCam } from "./flycam.js";
import { createEditor } from "./editor.js";
import { createPalette } from "./palette.js";
import { createPropPanel } from "./proppanel.js";
import { createWorldPanel, mergePlaceLighting } from "./worldpanel.js";
import * as THREE from "../../../assets/vendor/three.module.js";
import { createToolboxPanel } from "./toolbox/panel.js";
import { createToolboxPreview } from "./toolbox/preview.js";
import { splitPlaceForPlay, hasToolboxContent, itemForPart } from "./toolbox/data.js";
import { createToolboxGame } from "./toolbox/runtime/index.js";
import { CMD_TOOLBOX_ITEM, startCmdForPlace } from "./toolbox-cmd.js";

// ---- tuning constants, spec 11 §6 -------------------------------------------------
const AUTOSAVE_MS = 30000;
const NARROW_BREAKPOINT = 720;
const TOP_BAR_H = 48;
const NAME_MAX = 24;
const MAX_DIALOG_MESSAGES = 10; // §5.7: at most ten messages in an error dialog
const AVATAR_HALF_HEIGHT = 2.5; // physics positions are capsule centres (ARCHITECTURE §5: 5 studs tall)

const PANEL = "var(--oof-panel, rgba(20,24,34,.92))";
const PANEL2 = "var(--oof-panel-2, rgba(34,40,54,.92))";
const TEXT = "var(--oof-text, #fff)";
const MUTED = "var(--oof-muted, rgba(255,255,255,.55))";
const ACCENT = "var(--oof-accent, #4aa8ff)";
const LINE = "var(--oof-ui-line, rgba(255,255,255,.18))";
const ON_ACCENT = "#0c0e14";
const DANGER = "#e5484d";

const REQUIRED_DEPS = ["scene", "rendererApi", "physics", "partsApi", "audio", "input", "services", "events"];

function el(tag, style, text) {
  const node = document.createElement(tag);
  if (style) node.setAttribute("style", style);
  if (text !== undefined) node.textContent = text;
  return node;
}

const CHIP = "height:36px;padding:0 14px;border-radius:10px;border:1px solid " + LINE
  + ";background:" + PANEL2 + ";color:" + TEXT + ";font-family:inherit;font-size:13px;cursor:pointer;";
const SQUARE = "width:40px;height:40px;border-radius:10px;border:1px solid " + LINE
  + ";background:" + PANEL2 + ";color:" + TEXT + ";font-family:inherit;font-size:16px;cursor:pointer;padding:0;";
const TOOL = "width:48px;height:48px;border-radius:12px;border:1px solid " + LINE
  + ";background:" + PANEL2 + ";color:" + TEXT + ";font-family:inherit;font-size:18px;cursor:pointer;padding:0;";

// ---- module state ------------------------------------------------------------------
let state = "closed"; // closed | edit | playtest
let deps = null;
let doc = null;
let flycam = null;
let editor = null;
let palette = null;
let props = null;
let worldPanel = null;
let toolboxPanel = null; // spec 11 §11 — the Toolbox panel
let preview = null;      // spec 11 §11 — toolbox models drawn inside their anchor boxes
let root = null; // #oof-studio
let bars = null; // { top, tools, name, undo, redo, grid, counter, saved, playtest }
let playtest = null; // { handle, emitter, sandbox, frozen }
let lastSaveTime = 0;
let narrow = false;
let hudDisplayBefore = null;
let unsubscribes = [];
let saveFailed = false; // a save threw; suppresses the toast until one succeeds again

// The shelf can open the share dialog with Studio closed (§5.10), so the services it
// needs arrive as an argument in that case rather than from the open-Studio deps.
let fallbackServices = null;

function ui() {
  if (deps && deps.services && deps.services.ui) return deps.services.ui;
  return (fallbackServices && fallbackServices.ui) || null;
}

function toast(text) {
  const u = ui();
  if (u && u.toast) u.toast(text);
}

function sfx(name, opts) {
  if (deps && deps.audio) deps.audio.playSfx(name, opts);
}

// The platform HUD (spec 06) is a fixed 44 px strip at z 100, and §5.6's Studio root is
// z 90 — so the Oofbux pill would sit ON TOP of the Share and Test buttons. Studio is a
// full-screen tool with its own chrome, so the HUD is hidden for its lifetime and put
// back exactly as it was. JUDGEMENT CALL: reported so the shell owner can take it over.
function hideHud(hide) {
  const hud = document.getElementById("oof-hud");
  if (!hud) return;
  if (hide) {
    if (hudDisplayBefore === null) hudDisplayBefore = hud.style.display;
    hud.style.display = "none";
  } else if (hudDisplayBefore !== null) {
    hud.style.display = hudDisplayBefore;
    hudDisplayBefore = null;
  }
}

function saveNow() {
  if (!doc || !editor) return;
  // The fly cam pose is editor-only state (§3.1 doc.editor) and lives in flycam until
  // a save asks for it, so the next open drops you back where you were standing.
  if (flycam) {
    const pose = flycam.getPose();
    doc.editor.camPos = pose.pos;
    doc.editor.camYaw = Math.round(pose.yaw * 100) / 100;
    doc.editor.camPitch = Math.round(pose.pitch * 100) / 100;
  }
  try {
    store.saveCreation(doc);
    editor.clearDirty();
    lastSaveTime = performance.now();
    saveFailed = false;
    showSavedChip();
  } catch (err) {
    // lastSaveTime advances even on FAILURE, and it has to. Autosave is frame-driven
    // (`isDirty() && now - lastSaveTime > AUTOSAVE_MS`), the doc stays dirty when a save
    // throws, and the throw is not transient — saves.js refuses any Place envelope over
    // its own SAVE_MAX_BYTES, which a big creation is over permanently. Leaving
    // lastSaveTime behind therefore re-ran this whole path (two full JSON.stringify of
    // the doc, a console.error and a toast) on EVERY render frame, forever. Backing off
    // to the normal interval keeps the editor usable and still retries.
    lastSaveTime = performance.now();
    console.error("[oof] Oof Studio could not save", err);
    if (!saveFailed) {
      saveFailed = true;
      toast(describeSaveError(err));
    }
    showSaveFailedChip();
  }
}

// The saves layer's refusal reason matters to the builder: "too big" is something they
// can act on (delete parts), anything else is not.
function describeSaveError(err) {
  const message = err && err.message ? String(err.message) : "";
  if (/too large|too big/i.test(message)) return "This Place is too big to save — delete some parts";
  return "Could not save this Place";
}

function saveIfDirty() {
  if (editor && editor.isDirty()) saveNow();
}

function showSavedChip() {
  if (!bars || !bars.saved) return;
  bars.saved.textContent = "Saved";
  // A one-second fade with no timer: §7 criterion 21 bans scheduled callbacks in Studio,
  // and the Web Animations API is the timer-free way to run a fixed-duration effect.
  bars.saved.style.color = MUTED;
  bars.saved.style.opacity = "0";
  if (typeof bars.saved.animate === "function") {
    bars.saved.animate([{ opacity: 1 }, { opacity: 1 }, { opacity: 0 }], { duration: 1000, fill: "forwards" });
  }
}

// The failure counterpart: it does NOT fade, because "this Place is not being saved any
// more" is a state, not an event, and the builder has to be able to see it at any moment.
function showSaveFailedChip() {
  if (!bars || !bars.saved) return;
  if (typeof bars.saved.getAnimations === "function") {
    for (const animation of bars.saved.getAnimations()) animation.cancel();
  }
  bars.saved.textContent = "Not saved";
  bars.saved.style.color = DANGER;
  bars.saved.style.opacity = "1";
}

// ---- layout ------------------------------------------------------------------------

function isNarrow() {
  return window.innerWidth < NARROW_BREAKPOINT;
}

function onResize() {
  const next = isNarrow();
  if (next === narrow) return;
  narrow = next;
  if (palette) palette.setNarrow(narrow);
  if (props) props.setNarrow(narrow);
  if (worldPanel) worldPanel.setNarrow(narrow);
  if (toolboxPanel) toolboxPanel.setNarrow(narrow);
  layoutToolBar();
  if (flycam) flycam.resize();
}

// ---- top bar (§5.6.1) ---------------------------------------------------------------

function buildTopBar() {
  const top = el("div", "position:absolute;left:0;right:0;top:0;height:" + TOP_BAR_H + "px;"
    + "background:" + PANEL + ";border-bottom:1px solid " + LINE + ";display:flex;gap:8px;"
    + "align-items:center;padding:0 8px;pointer-events:auto;box-sizing:border-box;");
  top.id = "oof-studio-topbar";

  const back = el("button", SQUARE, "←");
  back.title = "Back to the Hub";
  back.addEventListener("click", () => {
    closeStudio();
  });

  const name = el("input", "width:150px;min-width:80px;flex-shrink:1;height:32px;border-radius:8px;"
    + "border:1px solid " + LINE + ";background:" + PANEL2 + ";color:" + TEXT + ";font-size:14px;"
    + "padding:0 8px;font-family:inherit;");
  name.value = doc.name;
  name.setAttribute("aria-label", "Place name");
  const commitName = () => {
    const text = name.value.trim().slice(0, NAME_MAX);
    if (text.length === 0) {
      name.value = doc.name; // empty reverts (§5.6.1)
      return;
    }
    if (text !== doc.name) editor.applyWorld("name", text);
    name.value = text;
  };
  name.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter") name.blur();
  });
  name.addEventListener("blur", commitName);

  const undo = el("button", SQUARE, "↶");
  undo.title = "Undo";
  undo.addEventListener("click", () => editor.undo());
  const redo = el("button", SQUARE, "↷");
  redo.title = "Redo";
  redo.addEventListener("click", () => editor.redo());

  const grid = el("button", SQUARE, "1");
  grid.title = "Grid size";
  grid.addEventListener("click", () => editor.cycleGrid());

  const counter = el("div", "font-size:12px;color:" + MUTED + ";white-space:nowrap;");
  const saved = el("div", "font-size:12px;color:" + MUTED + ";opacity:0;");

  const spacer = el("div", "flex:1;");

  const share = el("button", CHIP, "Share");
  share.addEventListener("click", () => openShareDialog());

  const test = el("button", CHIP + "background:" + ACCENT + ";color:" + ON_ACCENT + ";font-weight:700;",
    "▶ Test");
  test.addEventListener("click", () => enterPlaytest());

  top.append(back, name, undo, redo, grid, counter, saved, spacer, share, test);
  root.appendChild(top);
  return { top, name, undo, redo, grid, counter, saved, share, test };
}

const GRID_LABELS = { 1: "1", 0.5: "½", 0.25: "¼" };

function refreshTopBar() {
  if (!bars || state !== "edit") return;
  const canUndo = editor.stack.canUndo();
  const canRedo = editor.stack.canRedo();
  bars.undo.style.opacity = canUndo ? "1" : "0.35";
  bars.redo.style.opacity = canRedo ? "1" : "0.35";
  bars.undo.disabled = !canUndo;
  bars.redo.disabled = !canRedo;
  bars.grid.textContent = GRID_LABELS[editor.getGrid()] || "1";
  const count = editor.partCount();
  bars.counter.textContent = count + " / " + editor.maxParts;
  bars.counter.style.color = count >= 480 ? DANGER : MUTED;
  if (document.activeElement !== bars.name && bars.name.value !== doc.name) bars.name.value = doc.name;
}

// ---- tool bar (§5.6.1) ---------------------------------------------------------------

const TOOLS = [
  { id: "select", icon: "⬚", title: "Select (1)" },
  { id: "move", icon: "✥", title: "Move (2)" },
  { id: "rotate", icon: "⟳", title: "Rotate (3)" },
  { id: "scale", icon: "⤢", title: "Stretch (4)" },
];

function buildToolBar() {
  const tools = el("div", "");
  tools.id = "oof-studio-tools";
  root.appendChild(tools);

  const buttons = new Map();
  for (const entry of TOOLS) {
    const btn = el("button", TOOL, entry.icon);
    btn.title = entry.title;
    btn.addEventListener("click", () => {
      editor.setTool(entry.id);
      if (palette) palette.setArmed(null);
    });
    tools.appendChild(btn);
    buttons.set(entry.id, btn);
  }
  const del = el("button", TOOL, "🗑");
  del.title = "Delete selection";
  del.addEventListener("click", () => editor.removeSelected());
  const dup = el("button", TOOL, "⧉");
  dup.title = "Duplicate selection";
  dup.addEventListener("click", () => editor.duplicateSelected());
  tools.append(del, dup);

  let multi = null;
  if (flycam.isTouchLayout()) {
    multi = el("button", TOOL, "＋");
    multi.title = "Select more than one";
    multi.addEventListener("click", () => {
      editor.setMultiSelectMode(!editor.getMultiSelectMode());
      refreshToolBar();
    });
    tools.appendChild(multi);
  }
  bars = Object.assign(bars || {}, { tools, toolButtons: buttons, multi });
  layoutToolBar();
}

function layoutToolBar() {
  if (!bars || !bars.tools) return;
  bars.tools.setAttribute("style", narrow
    ? "position:absolute;left:50%;transform:translateX(-50%);bottom:8px;display:flex;"
      + "flex-direction:row;gap:6px;pointer-events:auto;"
    : "position:absolute;right:8px;bottom:8px;display:flex;flex-direction:column;gap:6px;"
      + "pointer-events:auto;");
}

function refreshToolBar() {
  if (!bars || !bars.toolButtons) return;
  for (const [id, btn] of bars.toolButtons) {
    const on = editor.getTool() === id && !editor.getArmedShape();
    btn.style.background = on ? ACCENT : PANEL2;
    btn.style.color = on ? ON_ACCENT : TEXT;
  }
  if (bars.multi) {
    const on = editor.getMultiSelectMode();
    bars.multi.style.background = on ? ACCENT : PANEL2;
    bars.multi.style.color = on ? ON_ACCENT : TEXT;
    bars.multi.setAttribute("aria-pressed", on ? "true" : "false");
  }
}

// ---- share / error dialogs (§5.7) ----------------------------------------------------

function messageList(messages) {
  const body = el("div", "display:flex;flex-direction:column;gap:4px;max-height:200px;overflow-y:auto;");
  for (const message of messages.slice(0, MAX_DIALOG_MESSAGES)) {
    body.appendChild(el("div", "font-size:12px;color:" + DANGER + ";", message));
  }
  if (messages.length > MAX_DIALOG_MESSAGES) {
    body.appendChild(el("div", "font-size:11px;color:" + MUTED + ";",
      "…and " + (messages.length - MAX_DIALOG_MESSAGES) + " more"));
  }
  return body;
}

// creationId -> published game id, so sharing again UPDATES the same listing instead of
// making a second one and splitting its visit count. Kept in the studio's own
// localStorage key rather than a new one: it is a fact ABOUT a creation. (Lived in
// shelf.js while publishing was the shelf's own button; moved here when Share became
// the one publish path.)
const publishedIds = new Map();
const PUBLISHED_KEY = "oofcubes.v1.studio";
let publishedLoaded = false;

function loadPublished() {
  if (publishedLoaded) return;
  publishedLoaded = true;
  try {
    const raw = JSON.parse(localStorage.getItem(PUBLISHED_KEY) || "{}");
    const map = raw && raw.published;
    if (map && typeof map === "object") {
      for (const [k, v] of Object.entries(map)) publishedIds.set(k, v);
    }
  } catch { /* unreadable: sharing simply publishes fresh */ }
}

function rememberPublished() {
  try {
    const raw = JSON.parse(localStorage.getItem(PUBLISHED_KEY) || "{}");
    raw.published = Object.fromEntries(publishedIds);
    localStorage.setItem(PUBLISHED_KEY, JSON.stringify(raw));
  } catch { /* private mode: sharing again will create a new listing, which is survivable */ }
}

// openShareDialog() — the Share button and the shelf both land here (§5.7).
//
// Sharing IS publishing (spec 14 §5.8): one dialog, three buttons — Private, Friends,
// Public — and the Place lands on the Hub's Games list with that visibility. There is
// no code to copy any more; the shelf's paste-a-code import stays for codes that
// already exist out there, but nothing here mints new ones.
export async function openShareDialog(creationId, services) {
  if (services) fallbackServices = services;
  const u = ui();
  const id = creationId || (doc && doc.id);
  if (!id) return;
  if (editor && editor.isDirty()) saveNow();

  const svc = (deps && deps.services) || fallbackServices || {};
  const games = svc.games;
  const account = svc.account;
  if (!games || !games.available()) {
    if (u && u.dialog) {
      u.dialog({
        title: "Can't share yet",
        body: "No server is set up, so there is nowhere to publish to. Add one in Settings → MULTIPLAYER.",
      });
    }
    sfx("error");
    return;
  }
  if (!account || !account.signedIn()) {
    if (u && u.dialog) {
      u.dialog({
        title: "Sign in first",
        body: "A published game needs an author. Sign in from the Hub, then share again.",
      });
    }
    sfx("error");
    return;
  }

  const result = store.exportCode(id);
  if (result.error) {
    const messages = result.messages || [describeExportError(result)];
    if (u && u.dialog) u.dialog({ title: "Can't share yet", bodyEl: messageList(messages) });
    sfx("error");
    return;
  }
  if (!u || !u.dialog) return;

  const creation = store.getCreation(id);
  const name = (creation && creation.name) || (doc && doc.name) || "Untitled Place";

  // spec 14 §5.8.1: who can play it. Asked every time — sharing again is how you
  // CHANGE it, so the current answer must never be assumed.
  const choice = await u.dialog({
    title: `Who can play “${name}”?`,
    body: "Your Place goes on the Games list in the Hub. Private: only you see it. "
      + "Friends: you and your friends. Public: everyone. "
      + "Share again any time to change who sees it, or to push your latest build.",
    buttons: [
      { id: "cancel", label: "Cancel", variant: "secondary" },
      { id: "private", label: "🔒 Private" },
      { id: "friends", label: "🤝 Friends" },
      { id: "everyone", label: "🌍 Public", variant: "primary" },
    ],
  });
  if (!choice || choice === "cancel") return;

  loadPublished();
  let published;
  try {
    published = await games.publish({
      name,
      code: result.code,
      gameId: publishedIds.get(id) || null,
      visibility: choice,
    });
  } catch (err) {
    toast((err && err.message) || "Could not publish");
    sfx("error");
    return;
  }
  publishedIds.set(id, published.id);
  rememberPublished();
  const who = choice === "everyone" ? "everyone" : choice === "friends" ? "your friends" : "only you";
  toast((published.updated ? `Updated “${name}”` : `Published “${name}”`) + ` — visible to ${who}`);
  if (result.granted) {
    toast("＋200 Oofbux — published!");
    sfx("purchase");
  }
}

function describeExportError(result) {
  if (result.error === "toobig") return "This Place is too big to share (" + result.length + " characters).";
  if (result.error === "missing") return "That Place could not be found.";
  return result.message || "Something went wrong building the code.";
}

// ---- playtest (§5.8) -----------------------------------------------------------------

// Sandbox services. Playtest must not touch real progression (§5.8 step 4, binding):
// collecting a hundred Oofbux in your own test world would be a money printer.
function buildSandbox(emitter) {
  let balance = 0;
  const memory = {};
  const economy = {
    balance: () => balance,
    getBalance: () => balance,
    canAfford: (n) => balance >= n,
    award(amount) {
      balance += Math.max(0, Math.trunc(amount) || 0);
      emitter.emit("economy:changed", { balance, delta: amount });
      return balance;
    },
    spend(amount) {
      if (balance < amount) return false;
      balance -= amount;
      emitter.emit("economy:changed", { balance, delta: -amount });
      return true;
    },
    onChange: () => () => {},
  };
  const badges = { award: () => false, has: () => false, list: () => [] };
  const saves = {
    load: () => (memory.data === undefined ? null : JSON.parse(JSON.stringify(memory.data))),
    save(obj) { memory.data = JSON.parse(JSON.stringify(obj)); },
    clear() { delete memory.data; },
  };
  return { economy, badges, saves, getBalance: () => balance };
}

function buildPlaytestBar(name, sandbox) {
  const bar = el("div", "position:absolute;left:50%;transform:translateX(-50%);top:8px;"
    + "background:" + PANEL + ";border:1px solid " + LINE + ";border-radius:12px;height:40px;"
    + "display:flex;align-items:center;gap:10px;padding:0 10px;pointer-events:auto;");
  bar.id = "oof-studio-playbar";
  bar.appendChild(el("div", "font-size:12px;color:" + MUTED + ";", "Testing — " + name));
  const readout = el("div", "font-size:13px;color:" + TEXT + ";", "⬡ 0");
  bar.appendChild(readout);
  const stop = el("button", CHIP + "background:" + ACCENT + ";color:" + ON_ACCENT + ";font-weight:700;",
    "◼ Stop");
  stop.addEventListener("click", () => exitPlaytest());
  bar.appendChild(stop);
  root.appendChild(bar);
  return { bar, readout, sandbox };
}

// enterPlaytest() -> bool — §5.8's six steps.
export function enterPlaytest() {
  if (state !== "edit") return false;
  saveIfDirty();

  const check = store.validateForPlay(doc);
  if (!check.ok) {
    const u = ui();
    if (u && u.dialog) u.dialog({ title: "Can't test yet", bodyEl: messageList(check.messages) });
    sfx("error");
    return false;
  }
  if (typeof placeApi.loadPlaceData !== "function") {
    // §2/§5.8 require an additive `loadPlaceData(data, deps)` export on
    // src/engine/place.js, landed by the spec-04 amendment. Until it does, editing and
    // sharing work and only Test is unavailable — with an honest message rather than a
    // thrown error. Reported with this task.
    toast("Testing needs the engine update (loadPlaceData)");
    sfx("error");
    return false;
  }

  // Freeze the editor rather than tearing it down: selection, tool, camera pose and the
  // whole undo stack survive the round trip (§5.8 step 2).
  const frozen = {
    selection: editor.selection(),
    tool: editor.getTool(),
    pose: flycam.getPose(),
  };
  editor.teardownVisuals();
  if (preview) preview.suspend();
  deps.partsApi.clear();
  setEditUiVisible(false);
  flycam.setEnabled(false);
  if (worldPanel) worldPanel.stopPreview();

  const emitter = placeApi.createEmitter();
  const sandbox = buildSandbox(emitter);
  // parts.js dispatches behaviour events into whatever emitter it was inited with, so
  // it is re-pointed at the playtest emitter here and restored on exit — that is what
  // keeps a test collectible out of the real ledger.
  deps.partsApi.init({ scene: deps.scene, physics: deps.physics, audio: deps.audio, events: emitter });
  if (deps.camera) {
    deps.physics.init({ audio: deps.audio, events: emitter, input: deps.input, camera: deps.camera });
  }

  // Toolbox items are not engine parts: their anchors (and the parts a tycoon button
  // reveals) are held back from the load and built by the toolbox runtime (spec 11 §11).
  const split = splitPlaceForPlay(check.placeData, check.toolbox);
  const result = placeApi.loadPlaceData(split.placeData, {
    scene: deps.scene,
    rendererApi: deps.rendererApi,
    partsApi: deps.partsApi,
    physics: deps.physics,
    audio: deps.audio,
    events: emitter,
    services: sandbox,
  });
  if (!result || !result.ok) {
    toast("Could not start the test");
    restoreEditAfterPlaytest(frozen, emitter);
    return false;
  }

  deps.physics.setEnabled(true);
  if (deps.avatar) deps.avatar.visible = true;
  // §5.8 step 6 says to start the music, but loadPlaceData already did it one line
  // above (spec 04 §5.3 step 10, with a 500ms fade). Repeating it restarts the track
  // without the fade — audible, and the kind of thing that reads as a glitch. Only
  // start it here when the Place load would not have.
  if (!check.placeData.music) deps.audio.playMusic(null);

  playtest = { handle: result.handle, emitter, frozen, sandbox, game: null, ctx: null, cmd: null };
  if (hasToolboxContent(split.toolbox)) {
    if (typeof deps.makePlayCtx === "function") {
      try {
        playtest.ctx = deps.makePlayCtx(emitter, sandbox);
        playtest.game = createToolboxGame({ toolbox: split.toolbox, held: split.held, parts: check.placeData.parts, host: deps.toolboxHost });
        playtest.game.init(playtest.ctx);
      } catch (err) {
        console.error("[oof] toolbox playtest init", err);
        try { if (playtest.game) playtest.game.dispose(playtest.ctx); } catch { /* already broken */ }
        playtest.game = null;
        toast("The toolbox items could not start");
      }
    } else {
      toast("Toolbox items need the shell update to run in a test");
    }
  }
  // CMD String Builder (toolbox item; null unless this Place switched it on). In a local
  // playtest the tester is the developer, and nothing is published to any room. It
  // starts AFTER the toolbox runtime so its poses are applied last.
  playtest.cmd = startCmdPlaytest(check.placeData);
  const bar = buildPlaytestBar(doc.name, sandbox);
  playtest.bar = bar;
  // Both of these unsubs are captured, because disposePlace counts live listeners
  // BEFORE the emitter is cleared and reports any survivor as a leak (§5.8 exit 1
  // asserts []). A listener registered here and torn down later is still a leak at
  // the moment it is measured.
  playtest.unsubs = [
    emitter.on("economy:changed", () => {
      bar.readout.textContent = "⬡ " + sandbox.getBalance();
    }),
    // The collectible payout bridge. The engine deliberately never pays out itself
    // (spec 04 §3.2: "the engine never imports platform code"), and the real path is
    // spec 07's economy.bindEvents, which the shell calls for real Places and nobody
    // was calling for the sandbox — so a collectible picked up in playtest emitted and
    // the bar stayed on 0. This is the sandbox's stand-in for that bridge.
    emitter.on("collectible:collected", (p) => {
      if (p && p.kind === "oofbux") sandbox.economy.award(p.value);
    }),
  ];
  state = "playtest";
  return true;
}

// exitPlaytest() -> bool — §5.8's exit steps.
export function exitPlaytest() {
  if (state !== "playtest" || !playtest) return false;
  const { handle, emitter, frozen } = playtest;
  // Before disposePlace, not after: it reads events.count() as its leak measurement,
  // so anything still subscribed at that instant is reported as a leak even though
  // restoreEditAfterPlaytest clears the emitter moments later.
  for (const off of playtest.unsubs || []) {
    if (typeof off === "function") off();
  }
  if (playtest.cmd) {
    try { playtest.cmd.dispose(); } catch (err) { console.warn("[oof] CMD dispose", err); }
    playtest.cmd = null;
  }
  if (playtest.game) {
    try { playtest.game.dispose(playtest.ctx); } catch (err) { console.warn("[oof] toolbox playtest dispose", err); }
    playtest.game = null;
  }
  const result = placeApi.disposePlace(handle);
  if (result && result.leaks && result.leaks.length) {
    console.warn("[oof] studio playtest dispose leaks", result.leaks);
  }
  if (playtest.bar) playtest.bar.bar.remove();
  playtest = null;
  restoreEditAfterPlaytest(frozen, emitter);
  return true;
}

// renderCmdSection(body, kit) — the CMD String Builder's block in the Toolbox panel (the
// ⚙ Settings tab, and the kiosk item's ✏️ Selected form). Its settings stay in
// doc.extras.cmd (toolbox-cmd.js); the button opens CMD's own dialog, which has the
// username allowlist a toolbox on/off toggle cannot hold.
function renderCmdSection(body, kit) {
  const { el: mk, LABEL, MUTED, LINE, BTN } = kit;
  const cur = CMD_TOOLBOX_ITEM.read(doc);
  const box = mk("div", "margin-top:12px;padding:8px 0;border-top:1px solid " + LINE + ";");
  box.id = "oof-tb-cmd";
  box.appendChild(mk("div", LABEL, "⚡ " + CMD_TOOLBOX_ITEM.name.toUpperCase() + " (" + CMD_TOOLBOX_ITEM.badge + ")"));
  box.appendChild(mk("div", "font-size:12px;font-weight:700;color:#ffd84a;margin-bottom:4px;", CMD_TOOLBOX_ITEM.wip));
  const who = cur.enabled
    ? "On. You always have it" + (cur.allowOthers && cur.allow.length ? ", plus " + cur.allow.length + " named player" + (cur.allow.length === 1 ? "" : "s") : "") + "."
    : "Off in this place.";
  box.appendChild(mk("div", "font-size:12px;color:" + MUTED + ";margin-bottom:6px;", who));
  const btn = mk("button", BTN + "width:100%;", "⚡ CMD settings…");
  btn.id = "oof-tb-cmd-settings";
  btn.addEventListener("click", () => {
    CMD_TOOLBOX_ITEM.openSettings({ doc, ui: ui(), onChange: () => { saveNow(); if (toolboxPanel) toolboxPanel.refresh(); } });
  });
  box.appendChild(btn);
  body.appendChild(box);
}

// The play host for the CMD String Builder in a Studio playtest (see toolbox-cmd.js).
function startCmdPlaytest(placeData) {
  const cmd = CMD_TOOLBOX_ITEM.read(doc);
  if (!cmd.enabled || !deps.camera || !deps.avatar) return null;
  const services = deps.services || {};
  const ph = deps.physics;
  try {
    return startCmdForPlace({
      scene: deps.scene,
      camera: deps.camera.three,
      renderer: deps.rendererApi && deps.rendererApi.three,
      rig: deps.avatar,
      physics: ph,
      feet: () => { const c = ph.getPosition(); return [c[0], c[1] - AVATAR_HALF_HEIGHT, c[2]]; },
      yaw: () => ph.getRenderTransform(1).yaw,
      input: deps.input,
      audio: deps.audio,
      net: null,
      account: services.account || null,
      games: services.games || null,
      ui: { toast: (o) => toast(typeof o === "string" ? o : o.title), dialog: (o) => ui().dialog(o), goHome: () => exitPlaytest() },
      shake: (i, s) => deps.camera.shake && deps.camera.shake(i, s),
      place: { cmd, isLocal: true, gameId: null, authorId: null, name: doc.name, music: placeData.music || null, saves: null },
      domRoot: document.body,
    });
  } catch (err) {
    console.warn("[oof] CMD String Bugger did not start", err);
    return null;
  }
}

function restoreEditAfterPlaytest(frozen, emitter) {
  if (emitter) emitter.clear();
  // Hand parts.js and physics.js their real emitter back before anything else can fire.
  deps.partsApi.init({
    scene: deps.scene, physics: deps.physics, audio: deps.audio, events: deps.events,
  });
  if (deps.camera) {
    deps.physics.init({ audio: deps.audio, events: deps.events, input: deps.input, camera: deps.camera });
  }
  deps.physics.setEnabled(false);
  if (deps.avatar) deps.avatar.visible = false;
  deps.audio.playMusic(null);

  editor.rebuildScene();
  if (preview) preview.resume(doc);
  if (frozen) {
    editor.setTool(frozen.tool);
    editor.setSelection(frozen.selection);
    flycam.setPose(frozen.pose);
  }
  // disposePlace restores the engine's default lighting, so the doc's own lighting is
  // re-applied to keep edit mode looking like the Place it is building (§5.8 exit 5).
  deps.rendererApi.applyLighting(mergePlaceLighting(doc.world.lighting));
  flycam.setEnabled(true);
  setEditUiVisible(true);
  state = "edit";
  refreshAll();
}

function setEditUiVisible(visible) {
  for (const node of [bars && bars.top, bars && bars.tools, palette && palette.el,
    document.getElementById("oof-studio-world-btn")]) {
    if (node) node.style.display = visible ? "" : "none";
  }
  // The property and world panels own their own visibility (a panel with nothing
  // selected, or a world panel nobody opened, must stay hidden). Hide them directly on
  // the way out, and let them re-decide on the way back in.
  if (toolboxPanel) toolboxPanel.setVisible(visible);
  if (!visible) {
    if (props) props.el.style.display = "none";
    if (worldPanel) worldPanel.el.style.display = "none";
  } else {
    if (props) props.refresh(true);
    if (worldPanel) worldPanel.refresh();
  }
}

// ---- the per-frame and per-step hooks the shell calls (§5.9) -------------------------

// frame(frameDt) — render-frame work: fly cam integration, gizmo scaling, autosave.
export function frame(frameDt) {
  if (state === "closed") return;
  // CMD poses win over the avatar animator, which the shell steps after simStep.
  if (state === "playtest" && playtest && playtest.cmd) playtest.cmd.frame(frameDt || 0);
  if (state === "edit") {
    flycam.frame(frameDt || 0);
    editor.frame();
    if (preview) preview.frame(frameDt || 0);
    // Autosave is frame-driven, never a timer (§5.1 step 6, §7 criterion 21).
    if (editor.isDirty() && performance.now() - lastSaveTime > AUTOSAVE_MS) saveNow();
  }
}

// simStep(dt) — no-op in edit mode; runs the Place's behaviour tick in playtest. The
// character controller is stepped by the shell's own physics.step(dt), as always.
export function simStep(dt) {
  if (state === "playtest" && playtest && playtest.handle
      && typeof playtest.handle.step === "function") {
    playtest.handle.step(dt);
    if (playtest.game && playtest.ctx) {
      playtest.ctx.time += dt;
      try {
        playtest.game.update(dt, playtest.ctx);
      } catch (err) {
        console.error("[oof] toolbox playtest update", err);
        try { playtest.game.dispose(playtest.ctx); } catch { /* already broken */ }
        playtest.game = null;
        toast("A toolbox item broke — the test keeps running without them");
      }
    }
  }
  if (state === "playtest" && playtest && playtest.cmd) playtest.cmd.update(dt);
}

// getActiveCamera() — the shell renders through this while its state is "studio".
export function getActiveCamera() {
  return state === "edit" && flycam ? flycam.three : null;
}

export function isOpen() {
  return state !== "closed";
}

export function getState() {
  return state;
}

// ---- open / close (§5.1) --------------------------------------------------------------

function refreshAll() {
  refreshTopBar();
  refreshToolBar();
  if (props) props.refresh();
  if (palette) palette.setArmed(editor.getArmedShape());
}

// Only steer back to the Hub when the browser is still sitting on a Studio route. The
// shell calls closeStudio() on its way to WHATEVER route the player asked for (§5.9
// point 3), and an unconditional hash write here would drag them to the Hub instead.
function routeToHub() {
  if (!location.hash.startsWith("#/studio/")) return;
  location.hash = "#/hub";
}

// openStudio({ id, deps }) -> Promise<void>
export async function openStudio(options) {
  const nextDeps = options && options.deps;
  if (!nextDeps || REQUIRED_DEPS.some((key) => !nextDeps[key])) {
    throw new TypeError("studio: incomplete deps");
  }
  if (state !== "closed") await closeStudio();
  deps = nextDeps;

  const id = options.id;
  const loaded = id === "new" ? store.createCreation() : store.getCreation(id);
  if (!loaded || loaded.error) {
    toast(loaded && loaded.error === "limit"
      ? "Place limit reached (" + store.STUDIO_LIMITS.maxCreations + ")"
      : "Place not found");
    deps = null;
    routeToHub();
    return;
  }
  doc = loaded;

  // Everything below mutates the page — a full-viewport stage layer, a hidden HUD,
  // disabled physics — before `state` ever becomes "edit". A throw partway through used
  // to strand all of it with no way back, because closeStudio() refuses to run while
  // state is still "closed" and the z-60 stage swallows every pointer on the page.
  // teardownAll() puts things back from whatever stage the build reached.
  try {
    buildStudio(id);
  } catch (err) {
    console.error("[oof] Oof Studio failed to open", err);
    teardownAll();
    toast("Could not open this Place");
    routeToHub();
  }
}

// buildStudio(id) — the edit scene, the fly cam, the panels and the listeners. Split out
// of openStudio only so all of it sits inside that one try/catch.
function buildStudio(id) {
  // Edit mode is not simulation and it is silent: no character stepping, no avatar,
  // no music (§5.1 step 3, binding).
  deps.physics.setEnabled(false);
  if (deps.avatar) deps.avatar.visible = false;
  deps.audio.playMusic(null);
  // SPEC AMENDMENT (§5.1 step 4, amended in this change): step 4 said
  // `applyLighting(doc.world.lighting ?? {})`, which resolves every missing field
  // against renderer.js's engine defaults (skyTop #4aa8ff) while a real Place load
  // merges spec 04 §3.3's table (#87ceeb) first. Edit mode and playtest lit the same
  // world differently, and the world panel's Day card matched only the playtest one.
  deps.rendererApi.applyLighting(mergePlaceLighting(doc.world.lighting));
  hideHud(true);

  narrow = isNarrow();
  root = el("div", "position:absolute;inset:0;z-index:90;pointer-events:none;"
    + "font-family:var(--oof-font-stack, system-ui, sans-serif);color:" + TEXT + ";");
  root.id = "oof-studio";
  document.body.appendChild(root);

  flycam = createFlyCam({
    dom: document.body,
    renderer: deps.rendererApi,
    isTouch: deps.input && deps.input.isTouch ? () => deps.input.isTouch() : undefined,
  });
  flycam.setPose({ pos: doc.editor.camPos, yaw: doc.editor.camYaw, pitch: doc.editor.camPitch });
  // A brand-new creation opens looking at its own baseplate — see flycam.lookAt for
  // why the stored §3.1 yaw cannot do that itself. Every later open uses the pose the
  // last save recorded, which is a real one.
  if (id === "new") flycam.lookAt([0, 0, 0]);

  editor = createEditor(doc, {
    scene: deps.scene,
    rendererApi: deps.rendererApi,
    partsApi: deps.partsApi,
    audio: deps.audio,
    ui: ui(),
    flycam,
    onDirty: () => {
      // A frame-driven check still needs a nudge on the very first edit after a save,
      // so the "Saved" chip and the 30 s window both start from a real event.
      if (performance.now() - lastSaveTime > AUTOSAVE_MS) saveNow();
    },
    getPlaceDefaults: () => palette.getDefaults(),
    getPlaceSize: (shape) => palette.defaultSizeFor(shape),
    duplicateWorld: (pairs) => duplicateToolboxItems(pairs),
  });
  preview = createToolboxPreview({ scene: deps.scene, partsApi: deps.partsApi, THREE });
  preview.sync(doc);

  bars = buildTopBar();
  palette = createPalette(root, {
    partsApi: deps.partsApi,
    narrow,
    onArm: (shape) => {
      editor.armPlace(shape);
      refreshToolBar();
    },
    onApplyColor: (hex) => editor.applyProps(editor.selection(), "color", hex),
    onApplyMaterial: (name) => editor.applyProps(editor.selection(), "material", name),
    getSelectionCount: () => editor.selection().filter((sid) => sid !== editor.spawnId).length,
    onAiBlock: () => openAiBlockDialog(),
    onToolbox: () => toolboxPanel && toolboxPanel.toggle(),
  });
  props = createPropPanel(root, { editor, partsApi: deps.partsApi, narrow });

  // ---- the AI block (spec 23) ------------------------------------------------------
  // The server owns the once-a-day latch and every clamp; this is a prompt box and
  // honest messages for the ways it can say no.
  async function openAiBlockDialog() {
    const u = ui();
    const games = deps && deps.services && deps.services.games;
    const account = deps && deps.services && deps.services.account;
    if (!u || !u.dialog) return;
    if (!games || !games.available()) { toast("No server is set up — the AI block needs one."); return; }
    if (!account || !account.signedIn()) { toast("Sign in first — your daily AI block belongs to your account."); return; }
    const input = document.createElement("input");
    input.maxLength = 200;
    input.placeholder = "a spinning golden star that says WOW";
    input.setAttribute("style", "width:100%;box-sizing:border-box;margin-top:8px;padding:8px 10px;"
      + "border-radius:8px;border:1px solid var(--oof-line, #333a48);background:var(--oof-panel2, #1a1f2b);"
      + "color:var(--oof-text, #f2f4fa);font-family:inherit;font-size:14px;");
    const wrap = document.createElement("div");
    wrap.appendChild(input);
    setTimeout(() => { try { input.focus(); } catch { /* fine */ } }, 50);
    const choice = await u.dialog({
      title: "✨ AI Block — one a day",
      body: "Describe the block you want. The AI builds ONE part from the shapes and behaviors the Studio already has.",
      bodyEl: wrap,
      buttons: [
        { id: "make", label: "Make it", variant: "primary" },
        { id: "cancel", label: "Cancel", variant: "secondary" },
      ],
    });
    if (choice !== "make") return;
    const prompt = input.value.trim();
    if (!prompt) { toast("Describe the block first."); return; }
    toast("Asking the AI…");
    let out;
    try {
      out = await games.aiBlock(prompt);
    } catch (err) {
      toast((err && err.message) || "The AI could not be reached");
      return;
    }
    if (!out || !out.part) { toast("The AI answered nothing usable — your daily use was not spent."); return; }
    const id = editor.addAiPart(out.part);
    if (id) {
      if (deps.audio) deps.audio.playSfx("sparkle", { volume: 0.6 });
      toast("Your AI block landed next to the spawn pad. That was today’s one!");
    }
  }

  worldPanel = createWorldPanel(root, { editor, audio: deps.audio, narrow });
  toolboxPanel = createToolboxPanel(root, {
    editor, narrow, audio: deps.audio, toast,
    getDropPoint: () => toolboxDropPoint(),
    // The CMD String Builder (BETA) toolbox item: placing its kiosk switches CMD on, and
    // its permissions (who gets it, the allowlist) render in ⚙ Settings and on its form.
    onPlaced: (kind) => {
      if (kind === "cmdBuilder" && !CMD_TOOLBOX_ITEM.read(doc).enabled) {
        CMD_TOOLBOX_ITEM.onPlace(doc);
        saveNow();
      }
    },
    sections: { cmd: (body, k) => renderCmdSection(body, k) },
  });
  buildToolBar();

  unsubscribes.push(editor.onChange(() => { if (preview && state === "edit") preview.sync(doc); }));
  unsubscribes.push(editor.onChange(refreshAll));
  unsubscribes.push(editor.stack.onChange(refreshAll));
  const onResizeBound = () => onResize();
  window.addEventListener("resize", onResizeBound);
  unsubscribes.push(() => window.removeEventListener("resize", onResizeBound));
  const onHide = () => {
    if (document.visibilityState === "hidden") saveIfDirty();
  };
  document.addEventListener("visibilitychange", onHide);
  unsubscribes.push(() => document.removeEventListener("visibilitychange", onHide));

  lastSaveTime = performance.now();
  state = "edit";
  refreshAll();

  // The `new` route resolves to a real id here; replaceState so Back does not walk
  // through "#/studio/new" again (§5.1 step 7).
  const want = "#/studio/" + doc.id;
  if (location.hash !== want && window.history && window.history.replaceState) {
    window.history.replaceState(null, "", location.pathname + location.search + want);
  }
  installDebugHandle();
}

// closeStudio() -> Promise<void> — §5.1. Must leave the scene, the collider count and
// the DOM exactly as they were before openStudio (§7 criterion 19).
export async function closeStudio() {
  if (state === "closed") return;
  if (state === "playtest") exitPlaytest();
  saveIfDirty();
  teardownAll();
  routeToHub();
}

// teardownAll() — the whole of closeStudio's cleanup, reachable from a HALF-BUILT
// Studio as well as a fully open one. openStudio builds a full-viewport interaction
// layer (flycam's z-60 stage), hides the HUD and disables physics before the editor and
// the panels exist; if any of that construction threw, the old code left every one of
// those in place with `state` still "closed", so closeStudio's own guard made the mess
// permanently unremovable — a dead page. Every step is individually guarded for the same
// reason: one failing dispose must not strand the ones after it.
function teardownAll() {
  const safe = (label, fn) => {
    try {
      fn();
    } catch (err) {
      console.warn("[oof] studio teardown:", label, "failed", err);
    }
  };

  for (const off of unsubscribes.splice(0)) safe("listener", off);
  if (props) safe("props", () => props.dispose());
  if (worldPanel) safe("world panel", () => worldPanel.dispose());
  if (toolboxPanel) safe("toolbox panel", () => toolboxPanel.dispose());
  if (preview) safe("toolbox preview", () => preview.dispose());
  if (palette) safe("palette", () => palette.dispose());
  if (editor) safe("editor", () => editor.dispose());
  if (flycam) safe("fly cam", () => flycam.dispose());
  if (root) safe("root", () => root.remove());

  if (deps) {
    safe("parts", () => deps.partsApi.clear());
    if (deps.avatar) safe("avatar", () => { deps.avatar.visible = true; });
    safe("physics", () => deps.physics.setEnabled(true));
    safe("lighting", () => deps.rendererApi.applyLighting({}));
  }
  safe("hud", () => hideHud(false));
  if (window.__oofStudio) delete window.__oofStudio;

  props = null;
  worldPanel = null;
  toolboxPanel = null;
  preview = null;
  palette = null;
  editor = null;
  flycam = null;
  root = null;
  bars = null;
  doc = null;
  playtest = null;
  saveFailed = false;
  state = "closed";
  deps = null;
}

// ---- debug handle (§8) -----------------------------------------------------------------
// Installed only under debug=1 (or alongside the shell's own debug handle, which is what
// the smoke harness actually has once the route has replaced the boot hash).

function debugEnabled() {
  return location.hash.includes("debug=1")
    || location.search.includes("debug=1")
    || typeof window.__oofDebug !== "undefined";
}

function installDebugHandle() {
  if (!debugEnabled()) return;
  window.__oofStudio = {
    state: () => state,
    doc: () => JSON.parse(JSON.stringify(doc)),
    pose: () => flycam.getPose(),
    setPose: (next) => flycam.setPose(next),
    counts: () => ({
      sceneChildren: deps.scene.children.length,
      colliders: deps.physics.getDebugState ? deps.physics.getDebugState().colliderCount : 0,
      domNodes: document.querySelectorAll("[id^=oof-studio]").length,
    }),
    select: (ids) => editor.setSelection(ids),
    addAiPart: (spec) => editor.addAiPart(spec), // spec 23 — scenario probe
    selection: () => editor.selection(),
    setTool: (mode) => editor.setTool(mode),
    setGrid: (g) => editor.setGrid(g),
    placeAt: (shape, x, y) => editor.debugPlaceAt(shape, x, y),
    tapAt: (x, y) => editor.debugTapAt(x, y),
    gizmoDrag: (handle, dx, dy) => editor.debugGizmoDrag(handle, dx, dy),
    undo: () => editor.stack.undo(),
    redo: () => editor.stack.redo(),
    save: () => saveNow(),
    exportCode: () => {
      const result = store.exportCode(doc.id);
      return result.code || null;
    },
    importCode: (code) => store.importCode(code),
    enterPlaytest,
    exitPlaytest,
    // spec 11 §11 — toolbox probes for the smoke scenario
    toolbox: {
      place: (kind, at) => toolboxPanel.placeItem(kind, at),
      setConfig: (part, key, value) => toolboxPanel.setConfig(part, key, value),
      setRefs: (part, key, ids) => toolboxPanel.setRefs(part, key, ids),
      setSetting: (key, value) => toolboxPanel.setSetting(key, value),
      open: (view) => toolboxPanel.open(view),
      previewCount: () => (preview ? preview.count() : 0),
      runtime: () => (playtest && playtest.game ? playtest.game.debug() : null),
      act: (name, ...args) => (playtest && playtest.game ? playtest.game.act[name](...args) : undefined),
      duplicate: () => editor.duplicateSelected(),
    },
    // CMD String Builder runtime of the running playtest (smoke probe), or null.
    cmd: () => (playtest && playtest.cmd ? playtest.cmd : null),
  };
}

// ---- toolbox helpers (spec 11 §11) -----------------------------------------------------

// Where a toolbox item lands: on the ground (y 0 plane) where the camera is looking,
// 10..60 studs out; straight ahead at 20 studs when the camera looks at the sky.
function toolboxDropPoint() {
  const cam = flycam && flycam.three;
  if (!cam) return doc.world.spawn.slice();
  const dir = new THREE.Vector3();
  cam.getWorldDirection(dir);
  const p = cam.position;
  let t = dir.y < -0.05 ? -p.y / dir.y : 20;
  t = Math.max(10, Math.min(60, t));
  return [p.x + dir.x * t, 0, p.z + dir.z * t];
}

// The editor asks this when it duplicates parts: every duplicated anchor gets a copy of
// its item; a link to another part duplicated in the same go follows to that copy.
function duplicateToolboxItems(pairs) {
  const tb = store.toolboxOf(doc);
  const map = new Map(pairs);
  let added = 0;
  for (const [from, to] of pairs) {
    const item = itemForPart(tb, from);
    if (!item) continue;
    const refs = {};
    for (const [key, ids] of Object.entries(item.refs)) refs[key] = ids.map((id) => map.get(id) || id);
    tb.items.push({ part: to, kind: item.kind, config: JSON.parse(JSON.stringify(item.config)), refs });
    added++;
  }
  return added ? { key: "toolbox", value: tb } : null;
}
