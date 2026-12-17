// src/platform/shell.js — boot, hash routing, the Place lifecycle and ctx assembly:
// everything that turns a folder of games into one platform. Owner: spec 06 §5.2
// (boot sequence, routing, error screen) implementing spec 04 §5.6 (the normative
// goTo state machine) and §5.7 (the canonical ctx surface every Place consumes).
//
// SLICE: spec 06 §4 splits the boot/travel/error overlays into `ui/loading.js` and the
// panel/dialog/settings/onboarding surfaces into `ui/panel.js`, `ui/dialog.js`,
// `ui/settings.js`, `ui/onboarding.js`, `ui/service.js`. This task owns shell.js plus
// tokens/kit/hud/toast only, so the minimal versions of those surfaces live in the
// marked sections below and move out — behaviour unchanged — when 06 §5.6.5-§5.6.9's
// own files land.

import { injectTokens, formatOofbux, TOKENS } from "./ui/tokens.js";
import { el, button, trapFocus, shopGrid } from "./ui/kit.js";
import { createToaster } from "./ui/toast.js";
import { createHud } from "./ui/hud.js";
import * as saves from "./services/saves.js";
import * as economy from "./services/economy.js";
import * as badges from "./services/badges.js";
import { createNet, resolveRelayUrl, isOfficialHost } from "./services/net.js";
import { createRemotePlayers } from "./services/remote-players.js";
import { createAccount } from "./services/account.js";
import { createGames } from "./services/games.js";
import { createAvatarCloud } from "./services/avatar-cloud.js";
import { openSignIn } from "./ui/signin.js";
import { createChat } from "./ui/chat.js";
import { mountGamesPanel } from "./ui/games-panel.js";
import { createFriends } from "./services/friends.js";
import { mountPlayerList } from "./ui/playerlist.js";
import { mountFriendsPanel, FRONT_ROOM } from "./ui/friends-panel.js";
import { createInviteToast } from "./ui/invite-toast.js";
import { createBoombox } from "./ui/boombox.js";
import { createCrate } from "./ui/crate.js";
import { createBuild } from "./services/build.js";
import { createGearActions } from "./services/gear-actions.js";
import { mountOofTools } from "./ui/ooftools.js";
import { getAllItems, getItem, DOOM_REWARD_IDS } from "./services/avatar/catalog-data.js";
import { mountSettingsRows } from "./ui/settings.js";
import { openAvatarEditor, closeAvatarEditor } from "./ui/avatar-editor.js";
// The namespace too: the front page mounts the editor inline when avatar-editor.js
// exports a mount function (spec 05 §5.10, 2026-11-12), and a named import of an export
// that is not there would fail this whole module at link time.
import * as avatarEditorMod from "./ui/avatar-editor.js";
import { createFrontPage } from "./ui/front-page.js";
import { createAuraMusicController } from "./services/aura-music.js";
import { createAuraMusicHud } from "./ui/aura-music-hud.js";

// ---------------------------------------------------------------------------
// tuning constants — spec 06 §6 (the single source for these numbers)
// ---------------------------------------------------------------------------

const BOOT_WEIGHTS = [0.30, 0.20, 0.10, 0.10, 0.15, 0.15]; // steps 2-7
const BOOT_STEP_COUNT = 7;
const BOOT_FADE_MS = 300;
const TRANSITION_FADE_MS = 300;
const TIP_INTERVAL_MS = 2500;
const SETTINGS_DEBOUNCE_MS = 250;
const PLAY_PING_MS = 30000; // spec 14 §5.9.1 — the play-clock ping cadence
const SHELL_VERSION = "0.1.0";

// Constants owned by sibling specs, cited by name and never re-derived.
const ERROR_SCREEN_MAX_ERRORS = 10;    // spec 04 §6
const AVATAR_HEIGHT = 5;               // ARCHITECTURE §5
const FEET_OFFSET = AVATAR_HEIGHT / 2; // physics positions are capsule CENTRES
const DEG = Math.PI / 180;
const EVENT_LOG_MAX = 500;             // debug ring buffer (spec 12 §3.7)
const SCRIPT_STEPS_MAX = 4000;

// Loading tips — spec 06 §5.2.3, exact strings and order.
const TIPS = [
  "Tip: Oofbux earned in any Place spend everywhere.",
  "Tip: Tap ☆ on a game on the front page to pin it to the very top.",
  "Tip: Saves live in this browser — export a save code from Settings before switching devices.",
  "Tip: Drag the right half of the screen to look around.",
  "Tip: Some Badges are secret. Keep exploring every Place…",
  "Tip: Scroll to the bottom of the front page to customize your character — hair included.",
  "Tip: Falling into the void just respawns you. Oof.",
  "Tip: Choppy? Lower the quality tier in Settings.",
  "Tip: Rebirths in Weight Lifting Simulator reset gains but multiply everything.",
  "Tip: Every obby stage has a checkpoint — progress never rolls back past one.",
];

// The single merged Place registry — spec 06 §5.2.1 / spec 04 §5.6 (validate 04:V5
// parses THIS literal). The front page (spec 06 §5.7, 2026-11-12) lists every row with
// hidden !== true as a game card; adding a Place is adding one row. `portalColor` is now
// the card's thumbnail colour (it was the Hub's portal arch, and the Hub is gone), and
// `description` is the card's blurb — a copy of the Place's own meta.description,
// because importing every game module just to read one string would load them all.
// There is no "hub" row any more: the front page is not a Place (spec 06 §5.7).
const PLACES = [
  { slug: "obby",    hidden: false, name: "Difficulty Chart Obby",    icon: "🗼", portalColor: "#e74c3c",
    description: "Climb the difficulty chart one stage at a time. Every checkpoint saves — the gold podium waits at the top!",
    module: "../games/obby/game.js",   data: "../games/obby/place.json" },
  { slug: "lifting", hidden: false, name: "Weight Lifting Simulator", icon: "🏋️", portalColor: "#f5c542",
    description: "Tap to lift. Get huge. Lift the Moon.",
    module: "../games/lifting/game.js", data: "../games/lifting/place.json" },
  { slug: "tycoon",  hidden: false, name: "Boss Tycoon",              icon: "🏭", portalColor: "#3ddc84",
    description: "Droppers, upgrades, secret codes — become the Boss.",
    module: "../games/tycoon/game.js", data: "../games/tycoon/place.json" },
  { slug: "overtime", hidden: false, name: "Overtime",                 icon: "⏱️", portalColor: "#f7c948",
    description: "A point a second for as long as you stay. Leave and you lose the lot.",
    module: "../games/overtime/game.js", data: "../games/overtime/place.json" },
  { slug: "trollobby", hidden: false, name: "Troll Obby",               icon: "😈", portalColor: "#ff36c8",
    description: "Long, hard, and cheating. No checkpoints — one death and you start again.",
    module: "../games/trollobby/game.js", data: "../games/trollobby/place.json" },
  { slug: "bossfight", hidden: false, name: "Boss Battles",             icon: "⚔️", portalColor: "#ff5a1f",
    description: "Three bosses, one valley: grass, wood, lava. First kills pay out.",
    module: "../games/bossfight/game.js", data: "../games/bossfight/place.json" },
  { slug: "speed",     hidden: false, name: "Speed Simulator",          icon: "🏃", portalColor: "#22d3ee",
    description: "Train, steal a crate, and out-run the Keepers back to safety. Buffs, abilities, 17 treadmills.",
    module: "../games/speed/game.js",   data: "../games/speed/place.json" },
  { slug: "battles",   hidden: false, name: "Battles",                  icon: "⚔️", portalColor: "#c0392b",
    description: "Lobby, sword, arena. Kills unlock blades up to the one-shot Meteorbrand — and four swords no kill can buy. Five rebirths grow you a grass god.",
    module: "../games/battles/game.js", data: "../games/battles/place.json" },
  // Spec 25 §18: landed hidden and flipped visible once validate was green (0 errors) and
  // scenario:showdown passed every check but this machine's load-budget gate.
  { slug: "showdown", hidden: false, name: "Showdown",                 icon: "🏆", portalColor: "#9b59b6",
    description: "Vote for a ground, fight until one fighter is left standing, and climb six stages of lobby obby while you wait.",
    module: "../games/showdown/game.js", data: "../games/showdown/place.json" },
  // Spec 27 §16: landed hidden while src/games/pighide/ was the registration stub, and
  // was flipped visible once validate was green and scenario:pighide passed.
  { slug: "pighide", hidden: false, name: "PIG HIDE",                icon: "🐷", portalColor: "#ff8fb1",
    description: "Pigs hide all over the city, one hunter seeks. Survive five minutes or catch every pig, then upgrade your pig or your hunter.",
    module: "../games/pighide/game.js", data: "../games/pighide/place.json" },
  // Find The Cats (added 2026-11-12): a find-the-X collectathon Place with its own spec.
  { slug: "cats",    hidden: false, name: "Find The Cats",            icon: "🐱", portalColor: "#f39c12",
    description: "Cats are hiding all over the world. Find every one — some take a puzzle to reach.",
    module: "../games/cats/game.js",   data: "../games/cats/place.json" },
  // Oof's Mountains of Doom (added 2026-12-17): six mountains climbed from a base camp.
  { slug: "doom",    hidden: false, name: "Oof's Mountains of Doom",  icon: "🌋", portalColor: "#ff5722",
    description: "Six mountains, from a gentle vine climb to the Unbelievable. Beat each summit for a reward — and a certain skeleton waits on top of Everest.",
    module: "../games/doom/game.js",   data: "../games/doom/place.json" },
  { slug: "demo",   hidden: true,  name: "Demo Yard",                icon: "🧪", portalColor: null,
    module: "../games/demo/game.js",   data: "../games/demo/place.json" }, // smoke fixture
];

// The front page's room key and route name. The front page joins this relay room so a
// friend sees you as online (and an invite can reach you) while you browse; it is not a
// Place, and friendWhereabouts() says so rather than offering Join into it. The value is
// "hub" so every saved "#/hub" link, and Studio's own route back, still land here.
const HOME = FRONT_ROOM;
const HOME_HASHES = new Set(["", "#", "#/", "#/hub", "#/home"]);

// Brick Legend — a sibling game on platyfy, not a Place (spec 06 §5.7). From an OofWorld
// page served on platyfy (platyfy.com/oofworld/) it is the relative ../brick-legend.html;
// anywhere else (a dev checkout, which has no such file) it is the live page on platyfy.
// Its popularity is counted on the server under the allow-listed key "bricklegend".
const BRICK_LEGEND = Object.freeze({
  key: "bricklegend",
  name: "Brick Legend",
  icon: "🧱",
  color: "#b5462f",
  author: "platyfy",
  description: "The brick adventure over on platyfy. Opens in a new tab — OofWorld stays where it is.",
});
const BRICK_LEGEND_REL = "../brick-legend.html";
const BRICK_LEGEND_ABS = "https://www.platyfy.com/brick-legend.html";

const smokeMode = new URLSearchParams(location.search).has("smoke");

// ---------------------------------------------------------------------------
// module state
// ---------------------------------------------------------------------------

// Engine singletons (spec 02 §5.5: each createX is called exactly once). Boot step 3
// populates them; everything below reaches them lazily.
let THREE = null;
let engineLoop = null;
let renderer = null;
let cameraCtl = null;
let input = null;
let audio = null;
let physics = null;
let parts = null;
let placeApi = null;      // the src/engine/place.js namespace
let physicsForParts = null;
let physicsForPlace = null;
let partsApi = null;

let avatarService = null; // services/avatar.js once it lands (spec 05 §4)
let playerRig = null;     // Rig (spec 05 §5.1) or the SLICE placeholder group
let rigRoot = null;       // its THREE.Group — what physics drives and ctx.player.avatar exposes

let platformBus = null;   // cross-Place emitter (per-Place emitters die on travel)
let events = null;        // the current Place emitter (ctx.events)
let hud = null;
let toaster = null;
let bootScreen = null;
let transitionOverlay = null;

// "hub" is the FRONT PAGE state (spec 06 §5.7): no Place is loaded and the front page is
// up. The name is kept from the retired Hub Place because spec 04 §5.6's state machine and
// every smoke scenario key on it; nothing about it is a 3D world any more.
let state = "loading";    // hub | loading | playing | disposing (spec 04 §5.6) | studio (spec 11 §5.9)
let currentSlug = null;
let frontPage = null;     // ui/front-page.js, built once in buildUi
let shelfMod = null;      // studio/shelf.js once the Oof Studio corner button has loaded it
// Spec 13. One net service for the whole session — it outlives Places, because the
// connection does: walking a portal changes room, not socket. `remotes` is per-Place,
// since the rigs it draws belong to the Place's scene.
let net = null;
let remotes = null;
// Spec 14. Like net, these outlive Places: who you are does not change when you walk
// through a portal. `chat` is per-session too, but its LOG is cleared per room.
let account = null;
let gamesSvc = null;
let avatarCloud = null; // spec 05 §5.14 — your character follows your account
let chatUi = null;
let signInShown = false;
let friendsSvc = null;
let inviteToast = null;
let unbindInvites = null;
let boombox = null;
let buildSvc = null;
let gearSvc = null;
let gearBound = false;
// The Time Hammer (catalog gear_timehammer, spec 25): a platform-wide "use" button that
// survives travel, plus a 45s cooldown ticked in stepOnce (module scope, so it does NOT
// reset when you change Place). `hammerSeen` dedupes incoming hits by peer:stamp.
let hammerBtn = null;
let hammerCd = 0;
let hammerLabelSec = -1;
const hammerSeen = new Set();
// Spec 05 §5.15: the Insane Levitation aura's music (only the LOCAL wearer's plays) and its
// HUD pill. Built in buildUi, ticked in stepOnce, both survive travel.
let auraMusic = null;
let auraMusicHud = null;
const HAMMER_ID = "gear_timehammer";
const HAMMER_CD_S = 45;
let pendingSlug = null;
let loadInFlight = false; // a transition is running (see goTo)
let suppressNextHash = false;
let placeHandle = null;
let serviceView = null; // per-transition service subscription view (see createServiceView)
let gameMod = null;
let ctx = null;
let simTime = 0;          // session sim seconds — monotonic, never wall clock
let updateHalted = false; // set when a game update throws (the error screen owns the run)
let booted = false;
let fadeBootOnNextFrame = false;

// ---------------------------------------------------------------------------
// debug handle — spec 12 §3.7 (ONE object under all three sibling names)
// ---------------------------------------------------------------------------

const debugHandle = {
  version: SHELL_VERSION,
  route: location.hash,
  currentSlug: null,
  placeReady: false,
  bootSteps: 0,
  lastError: null,
  hub: null,         // the retired Hub's facts; always null now (spec 06 §5.7)
  front: null,       // () => the front page's debug facts (ui/front-page.js debug())
  state,
  slug: null,
  time: 0,
  lastLeaks: null,
  lastHardLeaks: null,
  loop: null,
  renderer: null,
  camera: null,
  input: null,
  audio: null,
  ctx: null,
  counts: () => ({
    listeners: events ? events.count() : 0,
    sceneChildren: renderer ? renderer.scene.children.length : 0,
    geometries: renderer ? renderer.three.info.memory.geometries : 0,
    colliders: physics ? physics.getDebugState().colliderCount : 0,
  }),
  chatTyping: false, // spec 14 §5.4 — true while the chat input has focus
  // spec 18 §8: how many parts the shared build currently holds, so a scenario can assert
  // on the build itself rather than inferring it from a total part count that everything
  // else in the Place also contributes to.
  buildCount: () => 0,
  account: null,     // { signedIn, username } once the account service exists
  debug: { physics: () => (physics ? physics.getDebugState() : null), eventLog: [] },
};
// The single sanctioned window assignment in the codebase (spec 12 §5.7.3 rule 6),
// installed under all four sibling names (spec 12 §3.7 binding reconciliation) — the
// last one is the pre-rename alias, kept because the harness reads it (ARCHITECTURE §4).
window.__oof = window.__oofDebug = window.__oofworld = window.__oofcubes = debugHandle;

function setState(next) {
  state = next;
  debugHandle.state = next;
}

function reducedMotion() {
  return document.body.classList.contains("oof-reduced-motion");
}

// Spec 14 §5.6: a published game is a real Place with a real slug, it just is not in
// the fixed registry — its world came off the server. Registering it here rather than
// inventing a second load path means goTo, the room key, teardown, the leak check and
// the hash route all work on it unchanged.
const dynamicPlaces = new Map(); // slug -> entry with `placeData`

function placeEntry(slug) {
  return PLACES.find((p) => p.slug === slug) || dynamicPlaces.get(slug) || null;
}

// ---------------------------------------------------------------------------
// SECTION: boot screen, travel overlay, error screen
// SLICE: spec 06 §4 gives these three to `ui/loading.js`
// (bootScreen/miniLoading/showError) — same behaviour, different file.
// ---------------------------------------------------------------------------

// The boot markup is inline in index.html (§5.2.2: it must paint with no JS at all);
// this only drives it.
function createBootScreen() {
  const root = document.getElementById("oof-boot");
  const fill = document.getElementById("oof-boot-fill");
  const tip = document.getElementById("oof-boot-tip");
  let index = Math.floor(Math.random() * TIPS.length);
  if (tip) tip.textContent = TIPS[index];
  const timer = setInterval(() => {
    index = (index + 1) % TIPS.length;
    if (tip) tip.textContent = TIPS[index];
  }, TIP_INTERVAL_MS);
  let gone = false;

  return {
    setProgress(value) {
      const clamped = Math.max(0, Math.min(1, value));
      if (fill) fill.style.width = (clamped * 100).toFixed(1) + "%";
    },
    setLabel(text) {
      if (tip) tip.textContent = text;
    },
    hide() {
      if (gone) return;
      gone = true;
      clearInterval(timer);
      if (!root) return;
      root.classList.add("is-out");
      setTimeout(() => root.remove(), reducedMotion() ? 0 : BOOT_FADE_MS);
    },
  };
}

// miniLoading(text) — the travel overlay of §5.2.5 step 2.
function miniLoading(text) {
  const root = el("div", "oof-transition");
  root.id = "oof-transition";
  const cube = el("div", "oof-transition-cube");
  cube.appendChild(el("div"));
  root.append(cube, el("div", "oof-transition-label", text));
  document.body.appendChild(root);
  requestAnimationFrame(() => root.classList.add("is-in"));
  let hidden = false;
  return {
    el: root,
    hide() {
      if (hidden) return;
      hidden = true;
      root.classList.remove("is-in");
      setTimeout(() => root.remove(), reducedMotion() ? 0 : TRANSITION_FADE_MS);
    },
  };
}

function hideError() {
  const old = document.getElementById("oof-error");
  if (old) old.remove();
}

// showError(err, { onHub, details }) — spec 06 §5.2.6. Never stacks: a second error
// while the screen is up only refreshes its contents.
function showError(err, opts = {}) {
  const message = String((err && err.message) || err || "Unknown error");
  const stack = String(opts.details || (err && err.stack) || message);
  debugHandle.lastError = { message, stack };
  hideError();

  const root = el("div", "oof-error");
  root.id = "oof-error";
  root.setAttribute("data-oof", "error-screen");
  const card = el("div", "oof-error-card");
  card.append(
    el("div", "oof-error-title", "Oof! Something broke."),
    el("div", "oof-error-message", message)
  );
  const details = el("details");
  details.append(el("summary", null, "Details"), el("pre", "oof-error-stack", stack));
  card.appendChild(details);

  const row = el("div", "oof-error-buttons");
  row.append(
    button({ label: "Copy error", variant: "secondary", onClick: () => copyError(message, stack) }),
    button({
      label: "Back to OofWorld",
      variant: "primary",
      onClick: () => {
        // A full reload guarantees a clean engine (§5.2.6); it lands on the front page.
        location.replace(location.pathname + location.search + "#/");
        location.reload();
      },
    })
  );
  card.appendChild(row);
  root.appendChild(card);
  document.body.appendChild(root);
  trapFocus(card);
}

function copyError(message, stack) {
  const text = message + "\n" + stack;
  const clip = navigator.clipboard;
  if (clip && typeof clip.writeText === "function") {
    clip.writeText(text).catch(() => showCopyFallback(text));
    return;
  }
  showCopyFallback(text);
}

// §5.2.6's fallback when the clipboard API is unavailable: a selected textarea.
function showCopyFallback(text) {
  const host = document.getElementById("oof-error");
  if (!host) return;
  const area = el("textarea", "oof-error-copy");
  area.value = text;
  area.readOnly = true;
  host.querySelector(".oof-error-card").appendChild(area);
  area.focus();
  area.select();
}

// Load/init failures list up to ERROR_SCREEN_MAX_ERRORS loader messages (spec 04 §5.6
// step 5) under the same screen.
function showLoadError(entry, code, errorList) {
  const lines = errorList.slice(0, ERROR_SCREEN_MAX_ERRORS).map((e) =>
    typeof e === "string" ? e : `${e.code || code} ${e.path || ""} ${e.message || ""}`.trim()
  );
  showError(new Error(`Couldn't load ${entry.name}`), { details: lines.join("\n") });
  debugHandle.lastError.code = code; // showError owns message/stack; the code rides along
}

// ---------------------------------------------------------------------------
// SECTION: dialogs, panels, Catalog and Settings
// SLICE: minimal versions of 06 §5.6.5 (dialogs), §5.6.7 (panels), §5.6.9 (settings)
// and of the Catalog panel behind §5.6.8's registerCatalogOpener seam (spec 05 §5.10
// owns the real editor). Drag-to-close, orientation re-layout, the 18-row settings
// list, onboarding and the save-code UI are filled in from those sections.
// ---------------------------------------------------------------------------

const dialogQueue = [];
let dialogOpen = false;
let panelHandle = null;

function sfx(name) {
  if (audio) audio.playSfx(name);
}

// dialog(opts) -> Promise<buttonId>. Only one at a time; further calls queue FIFO
// (§5.6.5). Spec 04 §5.7 instead says a second call rejects with Error("dialog busy")
// — the two specs conflict; queueing is implemented because 06 §7 criterion 18 tests
// it, and a queued dialog can never lose a game's prompt. Reported as a spec gap.
function dialog(opts = {}) {
  return new Promise((resolve) => {
    dialogQueue.push({ opts, resolve });
    pumpDialogs();
  });
}

function pumpDialogs() {
  if (dialogOpen || dialogQueue.length === 0) return;
  dialogOpen = true;
  const { opts, resolve } = dialogQueue.shift();
  const cancelable = opts.cancelable !== false;
  const buttons = Array.isArray(opts.buttons) && opts.buttons.length
    ? opts.buttons
    : [{ id: "ok", label: "OK", variant: "primary" }];

  const overlay = el("div", "oof-dialog-overlay");
  const card = el("div", "oof-dialog");
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-modal", "true");
  card.appendChild(el("div", "oof-dialog-title", opts.title || ""));
  if (opts.body) card.appendChild(el("div", "oof-dialog-body", opts.body));
  if (opts.bodyEl) card.appendChild(opts.bodyEl);

  const row = el("div", "oof-dialog-buttons");
  let release = null;
  const finish = (id) => {
    document.removeEventListener("keydown", onKey, true);
    if (release) release();
    overlay.remove();
    dialogOpen = false;
    sfx("ui_close");
    resolve(id);
    pumpDialogs();
  };
  for (const spec of buttons) {
    row.appendChild(button({ label: spec.label, variant: spec.variant, onClick: () => finish(spec.id) }));
  }
  card.appendChild(row);
  overlay.appendChild(card);

  const onKey = (ev) => {
    if (ev.key === "Escape" && cancelable) {
      ev.preventDefault();
      finish("cancel");
    } else if (ev.key === "Enter") {
      ev.preventDefault();
      finish(buttons[buttons.length - 1].id);
    }
  };
  document.addEventListener("keydown", onKey, true);
  if (cancelable) {
    // A tap on the backdrop cancels — but only a tap that STARTED on it. A dialog opened
    // from a pointerup (a game's on-screen [E] button, a tapped keypad) appears under the
    // finger before the browser's trailing click, which then lands on this backdrop and
    // cancelled the dialog the same instant it opened, so on a phone the code box never
    // stayed up. preventDefault on that stray mousedown also keeps the focused field focused.
    let pressedHere = false;
    overlay.addEventListener("pointerdown", (ev) => { pressedHere = ev.target === overlay; });
    overlay.addEventListener("mousedown", (ev) => { if (ev.target === overlay && !pressedHere) ev.preventDefault(); });
    overlay.addEventListener("click", (ev) => {
      const fromHere = pressedHere;
      pressedHere = false;
      if (ev.target === overlay && fromHere) finish("cancel");
    });
  }
  document.body.appendChild(overlay);
  release = trapFocus(card); // focus starts on the last (default) button
  sfx("ui_open");
}

function confirmDialog(title, body) {
  return dialog({
    title,
    body,
    buttons: [
      { id: "cancel", label: "Cancel", variant: "secondary" },
      { id: "ok", label: "OK", variant: "primary" },
    ],
  }).then((id) => id === "ok");
}

// openExternal(url, opts) -> Promise<boolean> — spec 06 §5.6.5b. The one door out of
// OofWorld, and the reason it is here rather than in a Place: the player is told where
// they are going and chooses, in a platform dialog, before any tab opens.
//
// The URL is resolved against the page's own location, so a relative "../x.html" reaches
// the sibling game on whatever host this build is served from and an off-site absolute
// URL is refused outright — a Place cannot use this to send anyone anywhere it likes.
// `noopener` is not optional: the new tab must not get a handle on this window.
function openExternal(url, opts = {}) {
  let resolved;
  try {
    resolved = new URL(String(url), location.href);
  } catch (err) {
    console.warn("[oof] openExternal: not a URL", url, err);
    return Promise.resolve(false);
  }
  if (resolved.origin !== location.origin) {
    console.warn("[oof] openExternal refused an off-site URL:", resolved.href);
    return Promise.resolve(false);
  }
  return confirmAndOpen(resolved, opts);
}

// The dialog + new-tab half of openExternal, shared with the front page's Brick Legend
// card. That one caller may name the single absolute URL below (BRICK_LEGEND_ABS — a dev
// checkout has no ../brick-legend.html beside it); a Place never can, because a Place
// only reaches openExternal, which keeps its same-origin rule.
function confirmAndOpen(resolved, opts = {}) {
  return dialog({
    title: opts.title || "Leaving OofWorld",
    body: opts.body || `This opens ${resolved.pathname} in a new tab.`,
    buttons: [
      { id: "cancel", label: "Stay here", variant: "secondary" },
      { id: "go", label: opts.confirmLabel || "Open it", variant: "primary" },
    ],
  }).then((id) => {
    if (id !== "go") return false;
    if (typeof opts.onConfirm === "function") {
      try { opts.onConfirm(); } catch (err) { console.warn("[oof] openExternal onConfirm threw", err); }
    }
    // Not the "noopener" window feature: with it, window.open always returns null, so
    // every successful open was being reported as a blocked popup. Cutting `opener` on
    // the returned handle gives the new tab the same lack of a handle on this window.
    const win = window.open(resolved.href, "_blank");
    if (win) {
      try { win.opener = null; } catch { /* a cross-origin handle may refuse; it has none anyway */ }
    }
    if (!win) {
      // A blocked popup is the common case on a phone, and silence here reads as a
      // broken button — so say what happened and leave the door findable.
      ui.toast({ variant: "error", title: "Your browser blocked the new tab" });
      return false;
    }
    return true;
  });
}

// openPanel({ title, onClose }) -> { el, bodyEl, close() } — §5.6.7. Portrait bottom
// sheet vs landscape drawer is pure CSS (tokens.js); only one panel at a time.
function openPanel(opts = {}) {
  closeAvatarEditor(); // one full-screen surface at a time
  if (panelHandle) panelHandle.close();
  const scrim = el("div", "oof-panel-scrim");
  const panel = el("div", "oof-panel");
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", opts.title || "Panel");
  panel.appendChild(el("div", "oof-panel-handle"));

  const header = el("div", "oof-panel-header");
  const closeBtn = button({ icon: "✕", ariaLabel: "Close", className: "oof-btn-icon" });
  header.append(el("div", "oof-panel-title", opts.title || ""), closeBtn);
  const body = el("div", "oof-panel-body");
  panel.append(header, body);

  let closed = false;
  let release = null;
  const close = () => {
    if (closed) return;
    closed = true;
    document.removeEventListener("keydown", onKey, true);
    if (release) release();
    panel.remove();
    scrim.remove();
    if (panelHandle && panelHandle.el === panel) panelHandle = null;
    sfx("ui_close");
    if (typeof opts.onClose === "function") opts.onClose();
  };
  const onKey = (ev) => {
    if (ev.key === "Escape") {
      ev.preventDefault();
      close();
    }
  };
  closeBtn.addEventListener("click", close);
  scrim.addEventListener("click", close);
  document.addEventListener("keydown", onKey, true);
  document.body.append(scrim, panel);
  release = trapFocus(panel);
  // trapFocus lands on the last control (dialogs want their default button); a panel
  // instead takes focus on the container, so Tab starts at the top and no control
  // wears a focus ring the player did not ask for.
  panel.tabIndex = -1;
  panel.focus({ preventScroll: true });
  sfx("ui_open");
  panelHandle = { el: panel, bodyEl: body, close };
  return panelHandle;
}

// The Catalog IS the Avatar Editor (spec 05 §5.10): six tabs, a thumbnail grid and a
// live 3D preview. A 46-item catalogue is not browsable as the one flat list the
// slice shipped. The old shopGrid panel is kept below as the fallback for the case
// where the editor cannot open at all (no second WebGL context, mostly).
function openCatalog(tab) {
  if (!avatarService) {
    uiToast({ variant: "error", title: "Catalog not installed yet" });
    return Promise.resolve();
  }
  try {
    return openAvatarEditor({
      avatar: avatarService,
      economy,
      ui,
      confirmDialog,
      initialTab: tab,
    });
  } catch (err) {
    console.warn("[oof] avatar editor unavailable, falling back to the list", err);
    return openCatalogList();
  }
}

function openCatalogList() {
  return new Promise((resolve) => {
    const panel = openPanel({ title: "Catalog", onClose: resolve });
    const render = () => {
      panel.bodyEl.textContent = "";
      const avatarState = avatarService.getState();
      const equipped = avatarState && avatarState.equipped ? avatarState.equipped : {};
      const items = getAllItems().map((item) => ({
        id: item.id,
        name: item.name,
        icon: CATALOG_GLYPHS[item.type] || "❓",
        iconCanvas: colorSwatch(item),
        price: item.price || 0,
        owned: avatarService.owns(item.id),
        equipped: Object.values(equipped).includes(item.id),
      }));
      panel.bodyEl.appendChild(shopGrid({ items, onSelect: (item) => onCatalogSelect(item, render) }));
    };
    render();
  });
}

const CATALOG_GLYPHS = { face: "🙂", bodycolor: "🎨", hat: "🎩", gear: "🗡️", aura: "✨", trail: "💫" };

// A body colourway reads as its colour, not as a paint-palette emoji. Everything else
// keeps its type glyph. SLICE: spec 05 §5.10.1's rendered item thumbnails replace both.
function colorSwatch(item) {
  if (item.type !== "bodycolor") return null;
  const look = item.appearance || {};
  const swatch = el("div", "oof-swatch");
  swatch.style.background = (look.preset && look.preset.torso) || look.swatch || "#f5cd30";
  return swatch;
}

function onCatalogSelect(item, render) {
  if (!avatarService) return;
  const result = item.owned ? avatarService.equip(item.id) : avatarService.buy(item.id);
  if (result && result.ok) {
    if (item.owned) {
      uiToast({ icon: "✅", title: "Equipped", body: item.name });
    } else {
      sfx("purchase");
      uiToast({ variant: "purchase", icon: "🛍️", title: "Bought " + item.name, body: formatOofbux(item.price) + " Oofbux" });
    }
    if (hud) hud.refreshAvatar();
  } else {
    const reason = result && result.reason === "broke" ? "Not enough Oofbux" : "Can't equip that yet";
    uiToast({ variant: "error", title: reason, body: item.name });
  }
  render();
}

// Settings — spec 06 §5.6.9's full 18-row body lives in ui/settings.js now (all of
// AUDIO/GRAPHICS/CONTROLS/ACCESSIBILITY/SAVE DATA/footer); this function is reduced to
// what only the shell can supply — the deps bag (its own module-scope services plus the
// two callbacks below) — and the one stopgap row that isn't a §5.6.9 row at all.
// Spec 14 §5.6. Opening a published game replaces the current Place with it, which is
// exactly what a portal does — the difference is only where the world came from.
// Spec 16. The boombox is a platform toy rather than a Place feature: you carry it
// between Places, so it lives here with the rest of the shell UI.
// Spec 18. One per session, re-attached each Place load — the parts belong to the
// room, so they are cleared and rebuilt from the server's `welcome` on every arrival.
// Spec 20 — gear you can use. Bound to `action1`, which is E on a keyboard and the
// engine's second touch button on a phone, so it works on both without a new control.
function gearService() {
  if (gearSvc) return gearSvc;
  gearSvc = createGearActions({
    avatar: avatarService,
    toast: uiToast,
    sfx,
    openBoombox: () => openBoombox(),
  });
  return gearSvc;
}

function bindGearButton() {
  if (gearBound) return;
  gearBound = true;
  input.onAction("action1", () => gearService().use());
}

function buildService() {
  if (!buildSvc) {
    buildSvc = createBuild({ net: netService() });
    debugHandle.buildCount = () => buildSvc.count();
  }
  return buildSvc;
}

function openOofTools() {
  const panel = openPanel({ title: "OofTools" });
  const tools = mountOofTools(panel.bodyEl, {
    build: buildService(),
    playerPos: () => feet(),
    toast: uiToast,
  });
  const close = panel.close;
  panel.close = () => { tools.dispose(); close(); };
}

const GEAR_BUTTON_LABEL = Object.freeze({
  gear_balloon: "🎈",
  gear_torch: "🔦",
  gear_sword: "⚔",
  gear_finger: "👉",
  gear_boombox: "🎵",
});

function refreshGearButton() {
  if (!input || typeof input.setActionButton !== "function") return;
  const st = avatarService && typeof avatarService.getState === "function"
    ? avatarService.getState() : null;
  const gear = st && st.equipped ? st.equipped.gear : null;
  // setActionButton takes just the label — the engine has one primary action button.
  try { input.setActionButton(gear ? (GEAR_BUTTON_LABEL[gear] || "✋") : null); }
  catch { /* an engine without the label API is not worth failing a Place load for */ }
}

// ---- The Time Hammer: a cross-Place usable item (catalog gear_timehammer). ----------
// Owned + equipped in the gear slot, it puts a button on screen in EVERY Place. Tapping
// it flings the nearest other player into the void (they fall past killY and die), over
// the same presence channel Speed's jinx uses — the TARGET launches its own avatar, since
// a client only ever moves itself. 45-second cooldown that survives travel.
function buildHammerButton() {
  if (hammerBtn || typeof document === "undefined") return;
  const b = document.createElement("button");
  b.type = "button";
  b.style.cssText =
    "position:fixed;left:50%;transform:translateX(-50%);bottom:150px;z-index:58;"
    + "font:700 16px system-ui,sans-serif;color:#fff;background:linear-gradient(180deg,#7c3aed,#4c1d95);"
    + "border:2px solid #c4b5fd;border-radius:14px;padding:12px 18px;cursor:pointer;"
    + "box-shadow:0 4px 14px rgba(0,0,0,.4);display:none;touch-action:manipulation;user-select:none;";
  b.textContent = "🔨 Time Hammer";
  b.addEventListener("click", useHammer);
  document.body.appendChild(b);
  hammerBtn = b;
  if (avatarService && typeof avatarService.onChange === "function") avatarService.onChange(refreshHammerButton);
  refreshHammerButton();
}

function buildAuraMusic() {
  if (auraMusic || !avatarService || !audio) return;
  try {
    auraMusic = createAuraMusicController({
      avatar: avatarService,
      audio,
      placeTrack: () => (placeHandle && placeHandle.data ? placeHandle.data.music || null : null),
    });
    auraMusicHud = createAuraMusicHud({ avatar: avatarService, controller: auraMusic });
    auraMusic.sync();
    // A Place that loads starts its own track (engine place.js); hand the floor back to the
    // aura's song straight away rather than at the next once-a-second tick.
    platformBus.on("place:loaded", () => { if (auraMusic) auraMusic.tick(1); });
  } catch (err) {
    console.warn("[oof] aura music unavailable", err && err.message);
  }
}

function refreshHammerButton() {
  if (!hammerBtn) return;
  const st = avatarService && typeof avatarService.getState === "function" ? avatarService.getState() : null;
  const owns = avatarService && typeof avatarService.owns === "function" && avatarService.owns(HAMMER_ID);
  const equipped = !!(st && st.equipped && st.equipped.gear === HAMMER_ID);
  hammerBtn.style.display = owns && equipped ? "block" : "none";
  hammerLabelSec = -1;
  updateHammerLabel();
}

function updateHammerLabel() {
  if (!hammerBtn) return;
  if (hammerCd > 0) { hammerBtn.textContent = "🔨 " + Math.ceil(hammerCd) + "s"; hammerBtn.style.opacity = "0.55"; }
  else { hammerBtn.textContent = "🔨 Time Hammer"; hammerBtn.style.opacity = "1"; }
}

function useHammer() {
  if (hammerCd > 0) { uiToast("Time Hammer recharging — " + Math.ceil(hammerCd) + "s", { icon: "🔨" }); return; }
  const me = feet();
  const roster = net && typeof net.roster === "function" ? (net.roster() || []) : [];
  let target = null, best = Infinity;
  for (const p of roster) {
    if (!p || !p.pos) continue;
    const d = (p.pos[0] - me[0]) ** 2 + (p.pos[2] - me[2]) ** 2;
    if (d < best) { best = d; target = p; }
  }
  if (!target) { uiToast("No one nearby to hammer!", { icon: "🔨" }); return; }
  try {
    // publishPart: the hammer joins whatever else this client publishes (a toolbox Place's
    // { tb }, the CMD String Builder's { cmd }) instead of wiping it.
    const blob = { t: simTime, target: target.id, x: me[0], z: me[2] };
    if (net && typeof net.publishPart === "function") net.publishPart("hammer", blob);
    else if (net && typeof net.publish === "function") net.publish({ hammer: blob });
  } catch { /* offline */ }
  hammerCd = HAMMER_CD_S;
  try { audio && audio.playSfx && audio.playSfx("oof"); } catch { /* optional */ }
  uiToast("WHAM! You hammered " + (target.name || "someone") + " into the void!", { icon: "🔨" });
  hammerLabelSec = -1; updateHammerLabel();
}

// Called every sim step (stepOnce): tick the cooldown, and fling us if a peer hammered us.
function tickHammer(dt) {
  if (hammerCd > 0) {
    hammerCd = Math.max(0, hammerCd - dt);
    const sec = Math.ceil(hammerCd);
    if (sec !== hammerLabelSec) { hammerLabelSec = sec; updateHammerLabel(); }
  }
  if (state !== "playing" && state !== "hub" && state !== "studio") return;
  if (!net || typeof net.roster !== "function" || typeof net.self !== "function") return;
  const self = net.self();
  const myId = self ? self.id : null;
  if (!myId) return;
  let roster = [];
  try { roster = net.roster() || []; } catch { roster = []; }
  for (const p of roster) {
    const h = p && p.state && p.state.hammer;
    if (!h || h.target !== myId) continue;
    const key = p.id + ":" + h.t;
    if (hammerSeen.has(key)) continue;
    hammerSeen.add(key);
    const me = feet();
    let dx = me[0] - (h.x || 0), dz = me[2] - (h.z || 0);
    let len = Math.hypot(dx, dz); if (len < 0.001) { dx = 1; dz = 0; len = 1; }
    dx /= len; dz /= len;
    try { physics.launch([dx * 220, 300, dz * 220]); } catch { /* no physics */ }
    try { audio && audio.playSfx && audio.playSfx("oof"); } catch { /* optional */ }
    uiToast("You got HAMMERED — say hi to the void! 👋", { icon: "🔨" });
  }
}

let crateSvc = null;

function openCrate(opts = {}) {
  // Rebuilt per call rather than cached: the getCrates/takeCrate pair belongs to the
  // Place that is running RIGHT NOW, and a cached service would keep answering with
  // the previous Place's counters after a navigation.
  crateSvc = createCrate({
    avatar: createAvatarCtxApi(),
    economy: { award: (n, why) => economy.award(n, why) },
    toast: uiToast,
    openPanel,
    sfx: (n) => audio.playSfx(n),
    itemName: (id) => { const it = getItem(id); return it ? it.name : id; },
    getCrates: opts.getCrates,
    takeCrate: opts.takeCrate,
  });
  return crateSvc.open();
}

function boomboxService() {
  if (boombox) return boombox;
  boombox = createBoombox({
    audio,
    toast: uiToast,
    openPanel,
    // What to hand back when the boombox stops: whatever this Place asked for.
    placeTrack: () => (placeHandle && placeHandle.data ? placeHandle.data.music || null : null),
    // Spec 16 §5.3: the boombox only works while it is the equipped gear. Read from the
    // avatar service, which is the same state the world draws the item from.
    isHolding: () => {
      if (!avatarService || typeof avatarService.getState !== "function") return false;
      const st = avatarService.getState();
      return !!(st && st.equipped && st.equipped.gear === "gear_boombox");
    },
  });
  // Spec 20 §6: taking it off stops the music. Without this the gate is only on the
  // Play button — you could start a track, unequip, and keep the sound, which is the
  // same "the item is decoration" problem the gate exists to fix.
  if (avatarService && typeof avatarService.onChange === "function") {
    avatarService.onChange(() => {
      if (!boombox || !boombox.playing()) return;
      const st = avatarService.getState();
      const held = !!(st && st.equipped && st.equipped.gear === "gear_boombox");
      if (held) return;
      boombox.stop(placeHandle && placeHandle.data ? placeHandle.data.music || null : null);
      uiToast("Boombox put away.", { icon: "🎵" });
    });
  }
  return boombox;
}

function openBoombox() {
  boomboxService().open();
}

function openPlayers() {
  const panel = openPanel({ title: "Players here" });
  const list = mountPlayerList(panel.bodyEl, {
    net: netService(),
    account: accountService(),
    friends: friendsService(),
    toast: uiToast,
    myAvatar: () => (avatarService ? avatarService.getState() : null),
  });
  const close = panel.close;
  panel.close = () => { list.dispose(); close(); };
}

function openFriends() {
  const panel = openPanel({ title: "Friends" });
  mountFriendsPanel(panel.bodyEl, {
    friends: friendsService(),
    account: accountService(),
    toast: uiToast,
    lookup: friendLookup(),
    onJoin: (friend, target) => {
      panel.close();
      joinFriend(friend, target);
    },
  });
}

// What a friend's `place` means, for friendWhereabouts (ui/friends-panel.js): a visible
// built-in Place by name, and — for a published game — no list here, so undefined ("we
// cannot tell"), and the server answers for whether it is open.
function friendLookup() {
  return {
    placeName: (slug) => {
      const row = PLACES.find((p) => p.slug === slug && !p.hidden);
      return row ? row.name : null;
    },
    publishedName: () => undefined,
  };
}

// Joining a friend is going where they are — through the same doors a card's PLAY uses,
// so the visit is recorded the same way.
function joinFriend(friend, target) {
  const who = (friend && friend.username) || "your friend";
  if (!target) { uiToast(`Could not join ${who}`); return; }
  if (target.kind === "place") {
    playPlace(target.slug);
    return;
  }
  if (target.kind === "published") {
    playPublishedGame({ id: target.id, name: target.name });
    return;
  }
  uiToast(`Could not join ${who}`);
}

// ---- the front page's doors (spec 06 §5.7) ------------------------------------------

// spec 14 §5.7.1: opening a built-in Place records a visit, fire-and-forget. A visit that
// cannot be counted (no server, a guest, an old server) must never stop the game opening.
function recordPlaceVisit(key) {
  const g = gamesService();
  try {
    if (!g.available() || typeof g.visitPlace !== "function") return;
    Promise.resolve(g.visitPlace(key)).catch(() => {});
  } catch { /* never in the way of playing */ }
}

function playPlace(slug) {
  const entry = placeEntry(slug);
  if (!entry || entry.hidden) { uiToast("That game is not available."); return; }
  recordPlaceVisit(slug);
  navigate(slug);
}

function brickLegendUrl() {
  return isOfficialHost(location.hostname)
    ? new URL(BRICK_LEGEND_REL, location.href)
    : new URL(BRICK_LEGEND_ABS);
}

function openBrickLegend() {
  return confirmAndOpen(brickLegendUrl(), {
    title: "Brick Legend",
    body: "Brick Legend opens in a new tab — OofWorld stays right here.",
    confirmLabel: "Play Brick Legend",
    onConfirm: () => recordPlaceVisit(BRICK_LEGEND.key),
  });
}

function goHome() {
  if (state === "hub") return;
  navigate(HOME);
}

// The Oof Studio corner button (spec 06 §5.7): from the front page it opens the My Places
// shelf straight away; from inside a Place it asks first, then leaves the Place through
// the normal teardown before the shelf opens — Studio and a running Place never overlap.
async function openStudioCorner() {
  if (state === "studio" || loadInFlight) return;
  if (state === "playing" && currentSlug) {
    const entry = placeEntry(currentSlug);
    const name = entry ? entry.name : "this game";
    const ok = await confirmDialog("Open Oof Studio?", `You'll leave ${name} first.`);
    if (!ok) return;
    await goTo(HOME).catch(reportFatal);
    if (state !== "hub") return;
  }
  try {
    shelfMod = await import("./studio/shelf.js");
    shelfMod.openMyPlacesShelf({ services: studioServices() });
  } catch (err) {
    console.warn("[oof] Oof Studio is not installed", err);
    uiToast({ variant: "error", title: "Oof Studio isn't available" });
  }
}

function closeShelf() {
  if (shelfMod && typeof shelfMod.closeMyPlacesShelf === "function") {
    try { shelfMod.closeMyPlacesShelf(); } catch { /* already closed */ }
  }
}

// Favorites (spec 06 §5.7): a list in the profile domain, oofcubes.v1.profile, through the
// saves service — so they persist like every other local fact and ride along in a save
// code. Each is { key, name, icon, by } so a starred published game that has fallen out
// of the top list still has a card.
const FAVORITES_MAX = 100;
const favoritesStore = {
  get() {
    const profile = saves.getDomain("profile");
    return profile && Array.isArray(profile.favorites) ? profile.favorites.slice() : [];
  },
  set(list) {
    const profile = saves.getDomain("profile");
    if (!profile) return;
    profile.favorites = (Array.isArray(list) ? list : [])
      .filter((f) => f && typeof f.key === "string")
      .slice(0, FAVORITES_MAX)
      .map((f) => ({
        key: String(f.key).slice(0, 48),
        name: String(f.name || "").slice(0, 60),
        icon: String(f.icon || "").slice(0, 8),
        by: f.by ? String(f.by).slice(0, 40) : null,
      }));
    saves.markDirty("profile");
  },
};

// The avatar editor inline at the foot of the front page. avatar-editor.js (spec 05
// §5.10) may export mountAvatarEditor(container, deps); without it, or if it throws, the
// front page shows its fallback card and the full-screen editor is one tap away.
function mountInlineEditor(container) {
  if (!avatarService) return null;
  const mount = avatarEditorMod.mountAvatarEditor;
  if (typeof mount !== "function") return null;
  const handle = mount(container, { avatar: avatarService, economy, ui, confirmDialog, initialTab: "hat" });
  if (handle && typeof handle.then === "function") {
    // An async mount: keep a disposer that works whenever it resolves.
    let late = null;
    let gone = false;
    handle.then((h) => { late = h; if (gone && h) disposeHandle(h); }, () => {});
    return { dispose() { gone = true; if (late) disposeHandle(late); } };
  }
  return handle || null;
}

function disposeHandle(h) {
  try {
    if (typeof h.dispose === "function") h.dispose();
    else if (typeof h.close === "function") h.close();
  } catch (err) {
    console.warn("[oof] avatar editor dispose threw", err);
  }
}

function buildFrontPage() {
  frontPage = createFrontPage({
    places: () => PLACES.filter((p) => !p.hidden),
    externals: () => [{ ...BRICK_LEGEND, open: () => openBrickLegend() }],
    games: gamesService(),
    account: accountService(),
    friends: friendsService(),
    avatar: avatarService,
    badges,
    favorites: favoritesStore,
    playPlace,
    playPublished: (game) => playPublishedGame(game),
    joinFriend,
    openCatalog: (tab) => openCatalog(tab),
    openSettings: () => openSettings(),
    openGamesBrowser: () => openGames(),
    openFriendsPanel: () => openFriends(),
    openSignIn: () => openSignInNow(),
    openPanel: (opts) => openPanel(opts),
    mountEditor: mountInlineEditor,
    toast: (msg) => uiToast(msg),
  });
  debugHandle.front = () => (frontPage ? frontPage.debug() : null);
}

function openGames() {
  const panel = openPanel({ title: "Games" });
  mountGamesPanel(panel.bodyEl, {
    games: gamesService(),
    account: accountService(),
    toast: uiToast,
    onPlay: async (game) => {
      panel.close();
      await playPublishedGame(game);
    },
  });
}

async function loadPublishedPlace(game, placeData, toolbox, extras) {
  const slug = `studio-${game.id}`;
  let entryData = placeData;
  let makeGame = null;
  // Spec 11 §11: a Place built with Toolbox items carries them beside its parts. Their
  // anchors and the parts a tycoon button reveals are held back from the engine load,
  // and the toolbox runtime is this Place's game module — so it plays published exactly
  // as it does in a Studio test. A Place without toolbox items loads as it always did.
  if (toolbox && Array.isArray(toolbox.items) && toolbox.items.length) {
    const [data, runtime] = await Promise.all([
      import("./studio/toolbox/data.js"),
      import("./studio/toolbox/runtime/index.js"),
    ]);
    const split = data.splitPlaceForPlay(placeData, toolbox);
    entryData = split.placeData;
    makeGame = () => runtime.createToolboxGame({
      toolbox: split.toolbox, held: split.held, parts: placeData.parts, host: toolboxHost(),
    });
  }
  dynamicPlaces.set(slug, {
    slug, hidden: true, name: game.name, icon: "🎮", portalColor: null,
    module: null, data: null, placeData: entryData, makeGame,
    // CMD String Builder (toolbox item): the game's settings from its share code, and the
    // author ACCOUNT, which is who counts as the developer in a published game.
    cmd: extras && extras.cmd ? extras.cmd : null, gameId: game.id, authorId: game.authorId || null,
  });
  await goTo(slug);
}

// What the toolbox runtime borrows beyond ctx (spec 11 §11): the engine's player launch,
// for knockback and a parrot's wing flap. Same seam in a published game and a test.
function toolboxHost() {
  return { launch: (v) => physics.launch(v) };
}

// spec 14 §5.9.1 — the play clock. While a published game is open, ping the server on a
// half-minute cadence so it can bank this player's time; five banked minutes is what
// unlocks the like/dislike buttons. A hidden tab does not ping — a game left open in
// the background is not being played. teardown() stops the clock, so ANY way out of the
// Place (the Hub, another game, Studio) stops the crediting with it.
let playClockTimer = null;
function startPlayClock(gameId) {
  stopPlayClock();
  const ping = () => { if (!document.hidden) gamesService().played(gameId); };
  ping(); // the first ping banks nothing; it starts the server's clock
  playClockTimer = setInterval(ping, PLAY_PING_MS);
}
function stopPlayClock() {
  if (playClockTimer) { clearInterval(playClockTimer); playClockTimer = null; }
}

async function playPublishedGame(game) {
  try {
    const full = await gamesService().get(game.id);
    // CMD String Builder bans: the server withholds the code from a banned account; a
    // guest hit by the developer's Turkey Blaster is remembered on this device for a day.
    if (full && full.banned) {
      uiToast({ title: "🚫 You are banned from this game by its developer.", icon: "🦃" });
      return;
    }
    if (guestCmdBanned(game.id)) {
      uiToast({ title: "🚫 You were banned from this game (Turkey Blaster). Try again tomorrow, or sign in and ask the developer.", icon: "🦃" });
      return;
    }
    const studio = await import("./studio/store.js");
    // codeToPlaceData, not importCode: playing someone's game must not clone it onto
    // this player's My Places shelf (or hit its 20-creation cap). The save namespace
    // is the SERVER's game id, so progress in a published game survives replays and
    // republished updates alike.
    const parsed = studio.codeToPlaceData(full.code, game.id);
    if (parsed.error) {
      console.warn("[oof] published game did not open:", parsed);
      uiToast("That game could not be opened.");
      return;
    }
    // Record the visit AFTER we know the world is good, and never block on it: a
    // visit that cannot be counted must not stop the game opening (spec 14 §5.7).
    gamesService().visit(game.id).catch(() => {});
    await loadPublishedPlace({ ...game, authorId: full.authorId || game.authorId }, parsed.placeData, parsed.toolbox, parsed.extras);
    // Start AFTER the load: goTo's teardown of the previous Place calls stopPlayClock,
    // and a clock started before it would be stopped before it ever ticked.
    startPlayClock(game.id);
  } catch (err) {
    uiToast((err && err.message) || "Could not reach the server.");
  }
}

const GUEST_CMD_BAN_MS = 24 * 60 * 60 * 1000;
function guestCmdBanned(gameId) {
  try {
    const s = saves.placeSaves(`studio-${gameId}`).load();
    return !!(s && s.cmdBan && Date.now() - Number(s.cmdBan.at) < GUEST_CMD_BAN_MS);
  } catch { return false; }
}

// composeGameModules(mods, name) -> one Game API module running several in order: a
// published Place with toolbox items AND the CMD String Builder needs both. init and
// update in order (CMD last, so its poses win over everything); dispose in reverse.
function composeGameModules(mods, name) {
  return {
    meta: { ...EMPTY_GAME_MODULE.meta, name: name || "Published game" },
    init(c) { for (const m of mods) m.init(c); },
    update(dt) { for (const m of mods) if (m.update) m.update(dt); },
    // The toolbox runtime's smoke probes (debug/act) stay reachable through the wrapper.
    debug: () => { const m = mods.find((x) => typeof x.debug === "function"); return m ? m.debug() : null; },
    get act() { const m = mods.find((x) => x.act); return m ? m.act : undefined; },
    dispose(c) {
      for (const m of mods.slice().reverse()) {
        try { if (m.dispose) m.dispose(c); } catch (err) { console.warn("[oof] composed module dispose", err); }
      }
    },
  };
}

// ---- CMD String Builder in a published game (toolbox item) ---------------------------
// The published-game counterpart of Studio's playtest hook: a Game API module wrapping
// the CMD runtime (src/platform/studio/toolbox-cmd.js → startCmdForPlace). update() runs
// after the avatar animator, which is what lets its poses win.
function cmdGameModule(entry, toolbox) {
  let runtime = null;
  let offBanned = null;
  return {
    meta: { ...EMPTY_GAME_MODULE.meta, name: entry.name || "Published game" },
    init(c) {
      const n = netService();
      runtime = toolbox.startCmdForPlace({
        scene: renderer.scene,
        camera: cameraCtl.three,
        renderer: renderer.three,
        rig: rigRoot,
        physics,
        feet,
        yaw: () => physics.getRenderTransform(1).yaw,
        input,
        audio,
        net: n,
        account: accountService(),
        games: gamesService(),
        ui: { toast: uiToast, dialog: ui.dialog, goHome: () => navigate(HOME) },
        shake: (i, s) => cameraCtl.shake(i, s),
        place: {
          cmd: entry.cmd, isLocal: false, gameId: entry.gameId, authorId: entry.authorId,
          name: entry.name, music: entry.placeData && entry.placeData.music, saves: c.services.saves,
        },
        domRoot: document.body,
      });
      if (n && typeof n.on === "function") {
        offBanned = n.on("banned", () => {
          uiToast({ title: "🚫 You are banned from this game by its developer.", icon: "🦃" });
          navigate(HOME);
        });
      }
    },
    update(dt) { if (runtime) runtime.update(dt); },
    dispose() {
      if (offBanned) { offBanned(); offBanned = null; }
      if (runtime) { runtime.dispose(); runtime = null; }
    },
  };
}

function openSettings() {
  const panel = openPanel({ title: "Settings" });
  const settings = profileSettings();
  mountSettingsRows(panel.bodyEl, {
    settings, writeSetting, applyAccessibility,
    audio, renderer, input, sfx,
    saves, confirmDialog, toast: uiToast,
    version: SHELL_VERSION,
    net: netService(), // spec 13 §5.1 — the relay + display-name rows
  });

  // Not a §5.6.9 row: a second way out of a Place beside the HUD's 🏠 button (spec 06
  // §5.7), for the player who looks for "leave" in Settings. Only while a Place is up.
  if (state === "playing" && currentSlug) {
    panel.bodyEl.appendChild(el("div", "oof-section-label", "PLACE"));
    panel.bodyEl.appendChild(button({
      label: "Leave this game", variant: "secondary",
      onClick: () => {
        panel.close();
        navigate(HOME);
      },
    }));
  }
}

let settingsTimer = null;
function writeSetting(key, value) {
  const profile = saves.getDomain("profile");
  profile.settings[key] = value;
  clearTimeout(settingsTimer);
  settingsTimer = setTimeout(() => {
    saves.markDirty("profile");
    emitPlatform("platform:settingsChanged", { settings: profile.settings });
  }, SETTINGS_DEBOUNCE_MS);
}

// Platform events go out on the live Place emitter, which republishes onto the
// cross-Place bus (instrumentEmitter) — emitting on both would deliver twice.
function emitPlatform(name, payload) {
  if (events) events.emit(name, payload);
  else if (platformBus) platformBus.emit(name, payload);
}

function profileSettings() {
  const profile = saves.getDomain("profile");
  return profile.settings;
}

// ---------------------------------------------------------------------------
// SECTION: the ctx.services.ui facade — spec 06 §5.6.8 / spec 04 §5.7
// Every method is wrapped: a UI failure must never crash the calling game.
// ---------------------------------------------------------------------------

function safely(fn, fallback) {
  try {
    return fn();
  } catch (err) {
    console.error("[oof] ui call failed", err);
    return fallback;
  }
}

// toast accepts both the §3.5 options object and spec 04 §5.7's (text, opts) form.
function uiToast(optsOrText, extra) {
  return safely(() => {
    if (!toaster) return 0;
    const opts = typeof optsOrText === "string"
      ? { title: optsOrText, duration: extra && extra.duration, icon: extra && extra.icon, variant: extra && extra.variant }
      : optsOrText || {};
    return toaster.toast(opts);
  }, 0);
}

const ui = {
  toast: uiToast,
  dismissToast: (id) => safely(() => (toaster ? toaster.dismiss(id) : undefined), undefined),
  dialog: (opts) => safely(() => dialog(opts), Promise.resolve(null)),
  confirm: (title, body) => safely(() => confirmDialog(title, body), Promise.resolve(false)),
  openPanel: (opts) => safely(() => openPanel(opts), { el: null, bodyEl: null, close() {} }),
  shopGrid: (spec) => safely(() => shopGrid(spec), el("div")),
  openSettings: () => safely(() => openSettings(), undefined),
  openGames: () => safely(() => openGames(), undefined),
  openPlayers: () => safely(() => openPlayers(), undefined),
  openFriends: () => safely(() => openFriends(), undefined),
  openBoombox: () => safely(() => openBoombox(), undefined),
  // Spec 21 §4. The Place owns the crate COUNT (crates are what it pays out) and
  // passes it in; the platform owns the odds table and the granting, because those
  // touch the catalogue and the ledger.
  openCrate: (opts) => safely(() => openCrate(opts), undefined),
  openOofTools: () => safely(() => openOofTools(), undefined),
  // Spec 18: a Place decides who may build (Overtime hands it to whoever leads), and
  // the SERVER enforces it. This only says whether to show the button.
  setBuilder: (on) => safely(() => (hud ? hud.setBuilder(!!on) : undefined), undefined),
  openCatalog: (tab) => safely(() => openCatalog(tab), Promise.resolve()),
  // openExternal(url, { title, body, confirmLabel }) — spec 06 §5.6.5b, added 2026-09-25
  // for the Hub's Brick Legend door. A Place never opens a tab by itself: leaving the
  // site is a decision the player makes in a platform dialog, in the platform's own
  // voice, and the URL is resolved against the page so a Place cannot name a host. It
  // resolves true if the tab was opened, false if the player said no.
  openExternal: (url, opts) => safely(() => openExternal(url, opts), Promise.resolve(false)),
  // Spec 06 §5.7 (2026-11-12): the HUD's 🏠 button and the Oof Studio corner button.
  goHome: () => safely(() => goHome(), undefined),
  openStudio: () => safely(() => { openStudioCorner().catch(reportFatal); }, undefined),
  setHudTitle: (text) => safely(() => (hud ? hud.setTitle(text) : undefined), undefined),
  setHudStat: (key, chip) => safely(() => (hud ? hud.setStat(key, chip) : undefined), undefined),
  removeHudStat: (key) => safely(() => (hud ? hud.removeStat(key) : undefined), undefined),
  formatOofbux,
  tokens: TOKENS,
};

// ---------------------------------------------------------------------------
// SECTION: services
// ---------------------------------------------------------------------------

// Badges are spec 07 §5.7's own module now. The shell's job is to hand a Place its
// slug-scoped view and to re-bind the counters on every Place transition.
function createBadgesCtxApi(slug) {
  return badges.createCtxApi(slug);
}

// SLICE: services/avatar.js (spec 05 §4) lands with the avatar+Catalog task. Until it
// does, ctx.services.avatar answers with the defaults spec 05 §3.1 defines and
// grantItem reports why it could not run — no game flow crashes on its absence.
function createAvatarCtxApi() {
  if (avatarService) {
    return Object.freeze({
      getState: () => avatarService.getState(),
      getConfig: () => avatarService.getConfig(),
      owns: (itemId) => avatarService.owns(itemId),
      grantItem: (itemId, sourceSlug) => avatarService.grantItem(itemId, sourceSlug),
      createRig: (state) => avatarService.createRig(state),
    });
  }
  return Object.freeze({
    getState: () => Object.freeze({ schemaVersion: 1, owned: [], equipped: {} }),
    getConfig: () => Object.freeze({ headColor: "#f5cd30", face: "face_smile" }),
    owns: () => false,
    grantItem: () => ({ ok: false, reason: "avatar service not installed" }),
    createRig: () => buildPlaceholderRig(),
  });
}

// The HUD button reads the avatar through the adapter spec 05 §4 defines for it
// (getConfig) and repaints on the service's onChange when there is one.
function hudAvatarAdapter() {
  const api = createAvatarCtxApi();
  return {
    getConfig: api.getConfig,
    onChange: avatarService && typeof avatarService.onChange === "function" ? avatarService.onChange : null,
  };
}

// SLICE: the real OofRig (spec 05 §5.1) is built by services/avatar.js. This is the
// body the character controller drives until that module lands.
function buildPlaceholderRig() {
  const group = new THREE.Group();
  group.name = "OofRig";
  const add = (w, h, d, color, x, y, z) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color }));
    mesh.position.set(x, y, z);
    group.add(mesh);
  };
  add(1.2, 1, 1.2, 0xf5cd30, 0, 4.5, 0);   // head
  add(2, 2, 1, 0x2a67c9, 0, 3, 0);         // torso
  add(1, 2, 1, 0xf5cd30, -1.5, 3, 0);      // arms
  add(1, 2, 1, 0xf5cd30, 1.5, 3, 0);
  add(1, 2, 1, 0x37a04c, -0.5, 1, 0);      // legs
  add(1, 2, 1, 0x37a04c, 0.5, 1, 0);
  return { group };
}

// ---------------------------------------------------------------------------
// SECTION: engine bootstrap and the two engine-defect shims inherited from the M1
// dev harness (both reported with M1-T17/T18; deleted when the engine lands the fix).
// ---------------------------------------------------------------------------

// ENGINE DEFECT SHIM 1. physics.setContactHandler is a SINGLE slot and two engine
// modules both claim it: parts.js arms its behaviour touch dispatch on the first
// behaviour tick, and place.js's loadPlace installs its region/killY handler too,
// silently replacing whichever registered first. Both reach physics only through the
// dependency bag the shell hands them, so the shell hands each its own facade and
// fans the one real slot out to both — parts first (spec 02 §5.1 per-tick order).
const contactHandlers = { parts: null, place: null };

function fanOutContacts(entered, stayed, exited) {
  if (contactHandlers.parts) contactHandlers.parts(entered, stayed, exited);
  if (contactHandlers.place) contactHandlers.place(entered, stayed, exited);
}

function makePhysicsFacade(owner) {
  return {
    ...physics,
    setContactHandler(fn) {
      contactHandlers[owner] = typeof fn === "function" ? fn : null;
      physics.setContactHandler(contactHandlers.parts || contactHandlers.place ? fanOutContacts : null);
    },
  };
}

// ENGINE DEFECT SHIM 2. parts.js keeps the exact def object it is handed as its
// mutable record and writes through it at runtime, but spec 04 §7 criterion 4 requires
// place.js's applyPartDefaults to return a DEEP-FROZEN def — so the first moving
// platform tick or checkpoint flash would throw in strict mode. The loader gets a
// partsApi whose load() passes mutable copies until parts.js clones defs itself.
function makePartsApi() {
  return { ...parts, load: (defs) => parts.load(defs.map((d) => JSON.parse(JSON.stringify(d)))) };
}

// (ENGINE DEFECT SHIM 3 — the Hub's place.json fetch redirect — was deleted with the Hub
// on 2026-11-12: every remaining Place lives at src/games/<slug>/, where loadPlace looks.)

async function importEngine() {
  // Promise.all, not eight sequential awaits: the engine modules do not depend on each
  // other's evaluation order, and serialising them costs one network round trip each on
  // a real static host (ARCHITECTURE §2 — GitHub Pages, no bundler), where every module
  // is a separate request.
  const [rendererMod, loopMod, inputMod, physicsMod, partsMod, placeMod, audioMod, cameraMod] =
    await Promise.all([
      import("../engine/renderer.js"),
      import("../engine/loop.js"),
      import("../engine/input.js"),
      import("../engine/physics.js"),
      import("../engine/parts.js"),
      import("../engine/place.js"),
      import("../engine/audio.js"),
      import("../engine/camera.js"),
    ]);
  physics = physicsMod;
  parts = partsMod;
  placeApi = placeMod;

  const stage = document.getElementById("oof-stage");
  const canvas = document.getElementById("oof-canvas");
  renderer = rendererMod.createRenderer({ canvas });
  // spec 02 §5.4: input's `dom` is the gameplay CONTAINER (it appends the touch
  // overlay to it); spec 02 §5.3: the camera's `dom` is the canvas (pointer lock).
  input = inputMod.createInput({ dom: stage });
  cameraCtl = cameraMod.createCamera({ dom: canvas, input, physics });
  audio = audioMod.createAudio();
  physicsForParts = makePhysicsFacade("parts");
  physicsForPlace = makePhysicsFacade("place");
  partsApi = makePartsApi();
  platformBus = createBus();

  engineLoop = loopMod.createLoop({ step: stepOnce, render: renderFrame });
  Object.assign(debugHandle, { loop: engineLoop, renderer, camera: cameraCtl, input, audio });

  // renderer.js resizes its own drawing buffer; the follow camera's aspect is the
  // shell's to keep in sync (spec 02 §5.3 exposes setAspect and never listens itself),
  // and a phone rotating portrait<->landscape is the case that needs it.
  const applyAspect = () => cameraCtl.setAspect((canvas.clientWidth || 1) / (canvas.clientHeight || 1));
  window.addEventListener("resize", applyAspect);
  window.addEventListener("orientationchange", applyAspect);
  applyAspect();
}

// ---------------------------------------------------------------------------
// SECTION: ctx assembly — spec 04 §5.7 (exactly five keys, no additions)
// ---------------------------------------------------------------------------

function feet() {
  const c = physics.getPosition();
  return [c[0], c[1] - FEET_OFFSET, c[2]];
}

// Spec 13 §4.1. Created on first use rather than at boot so a build with no relay
// configured never even constructs it; `configured()` is false and every method is a
// no-op, so the Places below can call it unconditionally.
// Spec 14 §5.1/§5.2. Lazily built for the same reason netService is: a build with no
// server configured never constructs one, and every method answers honestly without a
// request.
function accountService() {
  if (account) return account;
  account = createAccount({
    onChange: (who) => {
      debugHandle.account = who;
      // Re-join the room so the SERVER learns the account id. The Place loads and joins
      // before the async session restore can finish, so without this the socket stays
      // signed-in-nowhere: chat would be attributed to a placeholder name and an invite
      // could not find you, because invites are addressed to an account rather than a
      // connection (spec 15 §3.3).
      const room = currentRoom();
      if (who.signedIn && net && room) { net.leave(); net.join(room); }
      // Who you are changes what the front page can show (friends, the sign-in chip).
      if (frontPage && frontPage.isShown()) frontPage.refresh();
    },
    getRelayUrl: () => {
      const resolved = resolveRelayUrl(location.search, profileSettings().relayUrl, location.protocol, location.hostname);
      return resolved.url;
    },
  });
  return account;
}

function gamesService() {
  if (gamesSvc) return gamesSvc;
  gamesSvc = createGames({ account: accountService() });
  return gamesSvc;
}

// Spec 15. Bound to the socket once, because an invite is pushed to a player who is
// already in a game and there is no other way to reach them.
function friendsService() {
  if (friendsSvc) return friendsSvc;
  friendsSvc = createFriends({ account: accountService(), net: netService() });
  if (!unbindInvites) unbindInvites = friendsSvc.bind(netService());
  if (!inviteToast) inviteToast = createInviteToast();
  friendsSvc.on("invite", (invite) => {
    inviteToast.show(invite, (yes) => {
      // Saying no sends nothing anywhere. There is no "they declined" message in this
      // protocol on purpose (spec 15 §5.4).
      if (!yes) return;
      if (invite.place) goTo(invite.place).catch(() => uiToast("Could not go there"));
    });
  });
  return friendsSvc;
}

// Spec 14 §5.4. One chat UI for the session; its log is cleared per room.
//
// `onFocusChange` is the safety interlock: the engine already ignores keys while an
// input has focus (input.js's isTypingTarget), and this makes the same fact explicit
// on the debug handle so a test can assert it rather than infer it.
// Spec 14 §5.3. Three rules live here, and all three are about not getting in the way:
//
//   1. NO SERVER, NO DIALOG. With nothing configured this makes no request and shows
//      nothing — signing in would be signing in to what?
//   2. It is not awaited by boot. The game is already playable behind it; making the
//      boot sequence wait on a network round trip would hold the whole platform hostage
//      to a server being up.
//   3. It only appears once per session, and never in front of somebody whose stored
//      token still works — restore() is asked first, and that is the whole "about once
//      a month" behaviour.
async function maybeSignIn() {
  const acc = accountService();
  if (!acc.available()) return;
  startAvatarCloud(); // before restore(), so the restored session's sync is not missed
  // Restore ALWAYS, including under ?smoke=1. Who you are is not a UI concern: chat
  // attribution, the player list, friends and visits all read it, and skipping this was
  // leaving a seeded session signed out — which is exactly how the first run of
  // scenario:friends failed.
  try { await acc.restore(); } catch { /* restore never throws, but belt and braces */ }
  if (acc.signedIn() || signInShown) return;
  // Only the DIALOG is suppressed under smoke: a modal nobody can answer would stall
  // every other scenario. `?signin` opts back in for the one that tests it.
  if (smokeMode && !new URLSearchParams(location.search).has("signin")) return;
  openSignInNow();
}

// spec 05 §5.14 (2026-12-17): the signed-in player's character is kept on their account
// (a private "oofav:<id>" record — see services/avatar-cloud.js). Started only when a
// server is configured; a guest never triggers a request.
function startAvatarCloud() {
  if (avatarCloud || !avatarService || typeof avatarService.replaceState !== "function") return;
  const acc = accountService();
  if (!acc.available()) return;
  avatarCloud = createAvatarCloud({
    account: acc,
    avatar: {
      getState: () => avatarService.getState(),
      onChange: (fn) => avatarService.onChange(fn),
      replaceState: (st) => avatarService.replaceState(st),
    },
    onRestored: (_st, changed) => {
      if (changed) uiToast("Welcome back — your character is here!", { icon: "🧍" });
    },
  });
  avatarCloud.start();
  window.addEventListener("pagehide", () => avatarCloud.flush());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") avatarCloud.flush();
  });
  debugHandle.avatarCloud = () => avatarCloud.status();
}

// The front page's "Sign in" chip and button come straight here: the player asked.
function openSignInNow() {
  const acc = accountService();
  if (!acc.available() || acc.signedIn() || signInShown) return;
  startAvatarCloud(); // a server set up after boot (Settings) starts it here
  signInShown = true;
  openSignIn({
    account: acc,
    // If a stored session exists but restore did not sign us in (a slow or briefly
    // unreachable server on a cold new tab), come up as "welcome back" with the name
    // filled in — so recovering the same account and its friends is the default and
    // accidentally making a new empty account is the deliberate off-path choice.
    returningName: acc.storedUsername ? acc.storedUsername() : null,
    onDone: (username) => {
      signInShown = false;
      if (username) {
        uiToast(`Welcome, ${username}`);
        // The room is told who we are now: re-join so presence and chat carry the
        // account name rather than the placeholder we joined with.
        const room = currentRoom();
        if (net && room) { net.leave(); net.join(room); }
        if (frontPage && frontPage.isShown()) frontPage.refresh();
        return;
      }
      // No name means the dialog was closed some other way (the shell can call close()).
      // Signing in is required now, so put it straight back up rather than leaving the
      // player nameless in a platform that needs a name for chat, friends and visits.
      maybeSignIn();
    },
  });
}

let chatHotkeyBound = false;

// Enter focuses the chat box, the way every game of this shape works. Bound once for
// the session, and it must never fire while something else already has focus — a
// dialog's own Enter belongs to that dialog.
function installChatHotkey() {
  if (chatHotkeyBound) return;
  chatHotkeyBound = true;
  window.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.repeat) return;
    const active = document.activeElement;
    const tag = active && active.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || (active && active.isContentEditable)) return;
    if (!chatUi) return;
    // The chat box sits under the front page (spec 06 §5.7); focusing a box nobody can
    // see would swallow the next keystrokes. Chat is a thing you do inside a game.
    if (state === "hub") return;
    e.preventDefault();
    chatUi.focus();
  });
}

function ensureChat(n) {
  if (chatUi) return chatUi;
  chatUi = createChat({
    net: n,
    onFocusChange: (typing) => { debugHandle.chatTyping = !!typing; },
  });
  chatUi.mount();
  return chatUi;
}

// The relay room this client should be in right now: the Place's slug, or the front
// page's room while the front page is up, or none (Studio, mid-load).
function currentRoom() {
  if (state === "hub") return HOME;
  return currentSlug;
}

function netService() {
  if (net) return net;
  net = createNet({
    getSearch: () => location.search,
    getProtocol: () => location.protocol,
    getSavedUrl: () => profileSettings().relayUrl || null,
    // A signed-in player's display name IS their account name — the server enforces
    // that too (spec 14 §5.4), so chat can never be misattributed.
    getName: () => accountService().username() || profileSettings().displayName || null,
    getToken: () => accountService().token(),
    // The FULL look, not getConfig() — that HUD adapter is only { headColor, face },
    // and broadcasting it meant every remote player was drawn as a default rig no
    // matter what they wore (found 2026-09-05, while testing the new clothes). A rig
    // needs bodyColors + equipped and nothing else; owned/sources stay private.
    getAvatar: () => {
      if (!avatarService) return null;
      const s = avatarService.getState();
      return { schemaVersion: s.schemaVersion, bodyColors: s.bodyColors, equipped: s.equipped };
    },
  });
  return net;
}

// What we tell the room our avatar is doing. Deliberately the same four modes spec 05
// §5.2 derives for the local rig, so a remote avatar animates the way its owner's does.
function netAnimState() {
  const v = physics.getVelocity();
  const speed = Math.hypot(v[0], v[2]);
  const grounded = typeof physics.isGrounded === "function" ? physics.isGrounded() : true;
  if (!grounded) return v[1] > 0 ? "jump" : "fall";
  return speed >= 0.5 ? "walk" : "idle";
}

// A Place that covers the whole stage with its own opaque screen (a film player) says so, and
// the stage is not drawn underneath it. Cleared whenever a Place context is built.
let stageCovered = false;

function buildCtx(emitter, slug) {
  stageCovered = false;
  return {
    engine: {
      THREE,
      scene: renderer.scene,
      camera: {
        setDistance: (d) => cameraCtl.setDistance(d),
        setPitch: (deg) => cameraCtl.setPitch(deg * DEG), // ctx takes DEGREES, camera.js radians
        setOffset: (v) => cameraCtl.setOffset(v),
        shake: (intensity, durationS) => cameraCtl.shake(intensity, durationS),
        reset: () => cameraCtl.reset(),
        // DEGREES, same convention as teleport/spawnYaw: point the camera behind an avatar
        // that a Place just teleported to face somewhere (added for doom, 2026-12-17).
        setYaw: (deg) => cameraCtl.setYaw(deg * DEG),
        worldToScreen: (pos) => cameraCtl.worldToScreen(pos),
      },
      // The renderer seam (spec 04 §5.7, added 2026-09-25). Two methods, both of which a
      // Place already had a worse way of reaching: applyLighting is how a Place changes
      // its own sky/sun/fog after load — the Hub's ambience presets used to write the
      // scene's light objects by hand, which could not honour a sun DIRECTION at all
      // (the renderer re-derives the sun's position from its own stored vector every
      // frame) and lost its fog the moment the quality tier changed. `lights` is
      // read-only reporting for a Place that wants to say how many of its lamps are lit.
      renderer: {
        applyLighting: (cfg) => renderer.applyLighting(cfg),
        setCovered: (on) => { stageCovered = !!on; },
        lights: {
          poolSize: () => renderer.lights.poolSize(),
          activeCount: () => renderer.lights.activeCount(),
        },
      },
      physics: {
        raycast: (origin, dir, maxDist) => physics.raycast(origin, dir, maxDist),
        getContacts: () => physics.getContacts(),
        getStandingOn: () => physics.getStandingOn(),
        isGrounded: () => physics.isGrounded(),
        setGravity: (v) => physics.setGravity(v),
        getGravity: () => physics.getGravity(),
        setPartVelocity: (partId, v) => physics.setPartVelocity(partId, v),
      },
      parts: {
        create: (def) => parts.create(def),
        createMany: (defs) => parts.createMany(defs),
        get: (id) => parts.getPart(id),
        setPosition: (id, p) => parts.setPosition(id, p),
        setRotation: (id, r) => parts.setRotation(id, r),
        setColor: (id, hex) => parts.setColor(id, hex),
        setTransparency: (id, t) => parts.setTransparency(id, t),
        setCanCollide: (id, b) => parts.setCanCollide(id, b),
        // spec 03 §5.1b: make a part a lamp, retune it, or (with null) stop it being
        // one. The Hub's lamp posts use it to burn brighter at night.
        setLight: (id, light) => parts.setLight(id, light),
        remove: (id) => parts.remove(id),
        addCustom: (object3D) => parts.addCustom(object3D),
        count: () => parts.getStats().partCount,
      },
      audio: {
        playSfx: (name, opts) => audio.playSfx(name, opts),
        playMusic: (trackId, opts) => audio.playMusic(trackId, opts),
        stopMusic: (opts) => audio.stopMusic(opts),
        currentTrack: () => audio.currentTrack(),
        setSfxVolume: (v) => audio.setSfxVolume(v),
        setMusicVolume: (v) => audio.setMusicVolume(v),
      },
      input: {
        getMoveVector: () => input.getMoveVector(),
        isJumpHeld: () => input.isJumpHeld(),
        isDown: (action) => input.isDown(action),
        onAction: (action, fn) => input.onAction(action, fn),
      },
    },
    player: {
      avatar: rigRoot,
      position: () => feet(),
      velocity: () => physics.getVelocity(),
      respawn: () => physics.respawn(),
      teleport: (pos, yaw) => physics.teleport(pos, yaw),
      kill: (cause) => physics.kill(cause),
      setWalkSpeed: (n) => physics.setWalkSpeed(n),
      getWalkSpeed: () => physics.getWalkSpeed(),
      setJumpPower: (n) => physics.setJumpPower(n),
      getJumpPower: () => physics.getJumpPower(),
      setCheckpoint: (pos) => physics.setCheckpoint(pos),
      // The motion seam (ARCHITECTURE §7, amended 2026-12-17): ice, wind and vine swings.
      // Every one is reset by the engine on the next Place load.
      setTraction: (t) => physics.setTraction(t),
      getTraction: () => physics.getTraction(),
      setDrift: (x, z) => physics.setDrift(x, z),
      fling: (v, decayPerS) => physics.flingBy(v, decayPerS),
      hold: (feetPos, yawDeg) => physics.setHeld(feetPos, yawDeg),
      release: () => physics.setHeld(null),
      isHeld: () => physics.isHeld(),
    },
    services: {
      economy: economy.createCtxApi(),
      saves: saves.placeSaves(slug),
      badges: createBadgesCtxApi(slug),
      avatar: createAvatarCtxApi(),
      ui,
      net: netService(),
      account: accountService(),
      games: gamesService(),
    },
    time: 0,
    events: emitter,
  };
}

// ---------------------------------------------------------------------------
// SECTION: Place lifecycle — spec 04 §5.6 (normative control flow) with spec 06
// §5.2.5's UI detail.
// ---------------------------------------------------------------------------

// The cross-Place bus. Deliberately NOT createEmitter(): every event republished here
// is already a platform event, and spec 04 §5.1's reserved-prefix guard would log its
// "game emitted reserved event" warning a second time for each one. Same on/once/off/
// emit/count/clear surface, minus that policing.
function createBus() {
  const map = new Map();
  const listeners = (name) => map.get(name) || [];
  const remove = (name, fn) => {
    const list = listeners(name).filter((f) => f !== fn);
    if (list.length) map.set(name, list);
    else map.delete(name);
  };
  const bus = {
    on(name, fn) {
      map.set(name, listeners(name).concat(fn));
      return () => remove(name, fn);
    },
    once(name, fn) {
      const wrapped = (payload) => {
        remove(name, wrapped);
        fn(payload);
      };
      return bus.on(name, wrapped);
    },
    off: remove,
    emit(name, payload) {
      for (const fn of listeners(name)) {
        try {
          fn(payload);
        } catch (err) {
          console.error("[oof] listener error", name, err);
        }
      }
    },
    count: () => [...map.values()].reduce((n, list) => n + list.length, 0),
    clear: () => map.clear(),
  };
  return bus;
}

// Services subscribe for the lifetime of the PLATFORM, not of one Place. Spec 07 §5.9
// step 4 hands them the fresh Place emitter on every transition, but spec 04 §5.5 step
// 4 then counts whatever is still registered on that emitter after game.dispose as a
// leak — and the shell console.errors leaks, which fails every smoke scenario. Both
// specs hold if services get a per-transition VIEW instead: `on` registers on the
// cross-Place bus (which republishes every Place event, see instrumentEmitter), `emit`
// reaches the live Place emitter, and teardown drops the whole view so subscriptions
// never stack across travels. Reported as a spec conflict.
function createServiceView() {
  const offs = [];
  const track = (off) => {
    offs.push(off);
    return off;
  };
  return {
    on: (name, fn) => track(platformBus.on(name, fn)),
    once: (name, fn) => track(platformBus.once(name, fn)),
    off: (name, fn) => platformBus.off(name, fn),
    emit: (name, payload) => (events ? events.emit(name, payload) : platformBus.emit(name, payload)),
    count: () => offs.length,
    clear() {
      for (const off of offs) off();
      offs.length = 0;
    },
  };
}

function instrumentEmitter(emitter) {
  const raw = emitter.emit;
  emitter.emit = (name, payload) => {
    const log = debugHandle.debug.eventLog;
    log.push({ name, payload, time: simTime });
    if (log.length > EVENT_LOG_MAX) log.shift();
    raw(name, payload);
    // Platform-level listeners (HUD, shell) outlive Places, so every Place event is
    // republished on the cross-Place bus (§5.2.5 step 6's "re-bridged" requirement).
    if (platformBus) platformBus.emit(name, payload);
  };
  return emitter;
}

function teardown() {
  stopPlayClock(); // spec 14 §5.9.1 — leaving the Place stops the play clock
  if (!placeHandle) return;
  setState("disposing");
  events.emit("place:disposing", { slug: currentSlug });
  // Spec 13: leave the room and drop every remote rig BEFORE disposePlace counts what
  // is left in the scene. A remote avatar still parented when the leak check runs is
  // indistinguishable from a Place that forgot to clean up after itself.
  if (remotes) { remotes.dispose(); remotes = null; }
  if (buildSvc) buildSvc.detach();
  if (gearSvc) gearSvc.detach();
  if (hud) hud.setBuilder(false);
  if (net) net.leave();
  try {
    if (gameMod && typeof gameMod.dispose === "function") gameMod.dispose(ctx || debugHandle.ctx);
  } catch (err) {
    console.warn("[oof] game.dispose threw", currentSlug, err); // never blocks travel
  }
  const result = placeApi.disposePlace(placeHandle);
  // After the Place's own listeners are gone: the platform-level service view goes too
  // (its subscriptions live on the cross-Place bus, so disposePlace never sees them).
  if (serviceView) {
    serviceView.clear();
    serviceView = null;
  }
  debugHandle.lastLeaks = result.leaks;
  // A `geometries:` entry is not a leak: spec 03 §5.2's geometry cache deliberately
  // shares one BufferGeometry per shape ACROSS Places, and three.info.memory.geometries
  // only counts one once rendered — so the first dispose can never return to a baseline
  // taken before the first frame. Every other class is a real error (spec 04 §5.5).
  const hardLeaks = result.leaks.filter((s) => !String(s).startsWith("geometries:"));
  debugHandle.lastHardLeaks = hardLeaks;
  if (hardLeaks.length) console.error("[oof] dispose leaks", currentSlug, hardLeaks);
  placeHandle = null;
  gameMod = null;
  ctx = null;
  events = null;
  debugHandle.ctx = null;
  debugHandle.currentSlug = null;
  debugHandle.slug = null;
  currentSlug = null;
  if (hud) {
    hud.clearStats(); // HUD chips auto-clear on dispose (spec 04 §5.7)
    hud.setTitle(null);
  }
  physics.setEnabled(false);
  if (rigRoot) rigRoot.visible = false;
}

// A Place made of nothing but data still has to satisfy the Game API contract
// (ARCHITECTURE §7), so here it is, satisfied.
const EMPTY_GAME_MODULE = Object.freeze({
  meta: { slug: "studio", name: "Published game", icon: "🎮", description: "", version: "1.0.0" },
  init() {},
  update() {},
  dispose() {},
});

// goTo(slug) — spec 04 §5.6's transition algorithm.
async function goTo(slug) {
  // §5.6 step 1 keys "a load is in flight" off state === "loading"; a dedicated latch
  // is used instead because `state` is ALSO "loading" before the very first Place and
  // after a failed load (step 5 keeps it there until the error screen routes) — both
  // states where a transition must start, not queue.
  if (loadInFlight) {
    pendingSlug = slug;
    return;
  }
  if (slug === HOME) {
    if (state === "hub") return;
  } else if (slug === currentSlug && state === "playing") {
    return;
  }
  const entry = slug === HOME ? null : placeEntry(slug);
  if (slug !== HOME && !entry) throw new Error("Unknown Place: " + slug);
  loadInFlight = true;
  try {
    if (slug === HOME) enterFrontPage();
    else await loadPlaceInto(entry, slug);
  } finally {
    loadInFlight = false;
  }
  const next = pendingSlug;
  pendingSlug = null;
  if (next !== null && next !== slug) await goTo(next);
}

// The front page (spec 06 §5.7) — where boot lands and every Place returns to. It is
// not a Place: nothing is loaded into the scene, physics is off, the avatar is hidden,
// and the render loop skips drawing (renderFrame) while the opaque page covers it. The
// state is "hub" (see `state` above) and the relay room is HOME, so friends see you
// online and invites still reach you.
function enterFrontPage() {
  hideError();
  updateHalted = false;
  debugHandle.placeReady = false;
  teardown();
  closeShelf();
  physics.setEnabled(false);
  if (rigRoot) rigRoot.visible = false;
  setState("hub");
  currentSlug = null;
  debugHandle.currentSlug = null;
  debugHandle.slug = HOME;
  // The same per-transition service view a Place gets, keyed HOME: economy's per-source
  // caps and badges' place-enter counter both already treat "hub" as not-a-Place.
  if (serviceView) serviceView.clear();
  serviceView = createServiceView();
  saves.bindEvents(serviceView, HOME);
  economy.bindEvents(serviceView, HOME);
  badges.bindEvents(serviceView, HOME);
  if (avatarService && typeof avatarService.bindEvents === "function") avatarService.bindEvents(serviceView, HOME);
  // The Hub Place's load used to emit place:loaded (slug "hub"), and badges re-test their
  // thresholds on it (no place-enter is counted for "hub"). Keep that: without it a badge
  // already earned on paper (oof.first-oofbux after a daily claim) would only pay out on
  // the next unrelated economy change, inside someone else's award.
  platformBus.emit("place:loaded", { slug: HOME, partCount: 0, loadMs: 0 });

  const n = netService();
  n.join(HOME);
  friendsService(); // built here too: an invite can arrive while you browse
  if (chatUi) chatUi.clear();
  // No music of its own: the front page is a page, not a world, and the Place that was
  // just left stopped its track in disposePlace. (The boombox still plays here.)

  if (hud) {
    hud.setTitle(null);
    hud.setHome(false);
    hud.setStudioCorner(true);
  }
  if (frontPage) frontPage.show();
  writeHash(HOME);
  debugHandle.placeReady = true;
}

// Leaving the front page for a Place or for Studio: hide it, and drop its service view
// (teardown() only clears a Place's, and the front page is not one).
function leaveFrontPage() {
  if (frontPage) frontPage.hide();
  if (state !== "hub") return;
  if (serviceView) {
    serviceView.clear();
    serviceView = null;
  }
  // net.join() opens a fresh socket without closing the old one, so the front page's
  // room has to be left here, exactly as teardown() leaves a Place's.
  if (net) net.leave();
}

// The body of one transition (§5.6 steps 2-7 / §5.2.5 steps 1-10). Returns after the
// Place is live, or after the error screen is up.
async function loadPlaceInto(entry, slug) {
  hideError();
  updateHalted = false;
  debugHandle.placeReady = false;
  transitionOverlay = miniLoading("Teleporting to " + entry.name + "…");
  sfx("teleport");
  leaveFrontPage();
  closeShelf();
  if (hud) hud.setStudioCorner(false);
  teardown();
  setState("loading");

  events = instrumentEmitter(placeApi.createEmitter());
  // spec 07 §5.9 step 4: services are handed a fresh emitter on every transition.
  serviceView = createServiceView();
  saves.bindEvents(serviceView, slug);
  economy.bindEvents(serviceView, slug);
  badges.bindEvents(serviceView, slug);
  if (avatarService && typeof avatarService.bindEvents === "function") {
    avatarService.bindEvents(serviceView, slug);
  }
  physics.init({ audio, events, input, camera: cameraCtl });
  // `lights` is the renderer's point-light pool seam (spec 02 §5.2a): parts.js pushes a
  // provider into it so lamp parts can borrow the pool. Wired here because the shell is
  // the only place that holds both modules.
  parts.init({ scene: renderer.scene, physics: physicsForParts, audio, events, lights: renderer.lights });
  physics.setEnabled(true);
  if (rigRoot) rigRoot.visible = true;

  const loadDeps = {
    scene: renderer.scene,
    rendererApi: renderer,
    partsApi,
    physics: physicsForPlace,
    audio,
    events,
  };
  const result = entry.placeData
    ? placeApi.loadPlaceData(entry.placeData, loadDeps)
    : await placeApi.loadPlace(slug, loadDeps);
  if (!result.ok) {
    finishTransition();
    showLoadError(entry, "E_LOAD", result.errors);
    return;
  }
  placeHandle = result.handle;
  currentSlug = slug;
  debugHandle.currentSlug = slug;
  debugHandle.slug = slug;

  // Spec 13 §5.5: the room key IS the Place slug, so walking a portal leaves one room
  // and joins another on the same socket. Both calls are no-ops with no relay set.
  const n = netService();
  n.join(slug);
  ensureChat(n);
  installChatHotkey();
  // Built here, not lazily on first panel open: an invite has to be able to arrive
  // while you are simply playing, which is the whole point of it.
  friendsService();
  // The log is per-room: chat is forwarded and forgotten (spec 14 §2), so carrying the
  // last Place's conversation into this one would be inventing context that nobody
  // else in this room can see.
  if (chatUi) chatUi.clear();
  remotes = createRemotePlayers({
    THREE,
    scene: renderer.scene,
    net: n,
    createRig: (config) => avatarService.createRig(config),
  });

  // The follow camera adopts the Place's spawnYaw so it starts BEHIND the avatar.
  cameraCtl.setYaw((placeHandle.data.spawnYaw || 0) * DEG);

  const nextCtx = buildCtx(events, slug);
  debugHandle.ctx = nextCtx;
  let mod = null;
  try {
    // A published creation is world data with no code of its own — spec 11 worlds are
    // parts and behaviours, and behaviours are the engine's. The empty module keeps the
    // rest of this function (and dispose) from having to care which kind it loaded.
    // A toolbox Place (spec 11 §11) brings a fresh runtime module per load instead, and a
    // Place with the CMD String Builder switched on runs it beside its toolbox items.
    if (entry.placeData) {
      const mods = [];
      if (entry.makeGame) mods.push(entry.makeGame());
      if (entry.cmd) mods.push(cmdGameModule(entry, await import("./studio/toolbox-cmd.js")));
      mod = mods.length === 0 ? EMPTY_GAME_MODULE : mods.length === 1 ? mods[0] : composeGameModules(mods, entry.name);
    } else {
      mod = await import(entry.module);
    }
    mod.init(nextCtx);
  } catch (err) {
    // spec 04 §5.6 step 7: an init throw runs the dispose steps before the screen.
    const code = mod ? "E_INIT" : "E_IMPORT";
    try {
      placeApi.disposePlace(placeHandle);
    } catch (disposeErr) {
      console.warn("[oof] dispose after failed init", slug, disposeErr);
    }
    placeHandle = null;
    ctx = null;
    debugHandle.ctx = null;
    finishTransition();
    showLoadError(entry, code, [String((err && err.stack) || err)]);
    return;
  }
  gameMod = mod;
  ctx = nextCtx;
  // Spec 18: after ctx exists, because the build needs the engine to draw into. The
  // room's parts arrive with the socket's welcome and are rebuilt from scratch on every
  // arrival, so this is also what clears the last Place's build.
  buildService().attach(ctx);
  gearService().attach(ctx);
  bindGearButton();
  // Label the action button with whatever is in hand, so the control says what it does
  // rather than being a mystery key.
  refreshGearButton();
  refreshHammerButton(); // re-assert the hammer button for the Place we just entered
  setState("playing");

  writeHash(slug);
  markVisited(slug);
  // The registry never reaches a Place by import (validate forbids it), so the shell
  // publishes it on the Place emitter right after init. The Hub built its portals from
  // it; no Place reads it today, and it is kept because the bridge is documented API
  // (spec 06 §5.2.5) and costs one emit. `settings` rides along: a Place's
  // ctx.services.saves is place-scoped and has no door to profile.settings.
  events.emit("platform:places", { places: getPlaces(), visited: visitedPlaces().slice(), settings: profileSettings() });
  // §5.2.5 step 10's payload is `{ slug }`; `name` rides along because §5.6.3 hangs
  // the HUD title on this same event and the HUD has no registry access.
  events.emit("platform:placeLoaded", { slug, name: entry.name });
  if (hud) {
    hud.setHome(true);
    hud.setStudioCorner(true);
  }
  finishTransition();
  debugHandle.placeReady = true;
}

function finishTransition() {
  if (transitionOverlay) transitionOverlay.hide();
  transitionOverlay = null;
}

function visitedPlaces() {
  const profile = saves.getDomain("profile");
  if (!Array.isArray(profile.visitedPlaces)) profile.visitedPlaces = [];
  return profile.visitedPlaces;
}

function markVisited(slug) {
  const visited = visitedPlaces();
  if (visited.includes(slug)) return;
  visited.push(slug);
  saves.markDirty("profile");
}

// ===== studio hooks (spec 11, M5) =====
// The whole of spec 11 §5.9's shell integration lives in this fence: the route
// pattern, the deps bag §5.1 step 1 requires, and goToStudio() itself. The other three
// §5.9 points are one line each and have to live where the machinery they hook already
// is (applyRoute/onHashChange below, and stepOnce/renderFrame in the loop section) —
// each of those call sites is commented back to this fence. Studio is still never
// imported at module scope; `studioMod` is only ever assigned inside goToStudio's own
// lazy `import()`, so Studio costs nothing on the boot path (§5.9 point 1 / §4).

let studioMod = null;     // src/platform/studio/studio.js, set on the first #/studio/... route
let studioEmitter = null; // stands in for "the Place's live emitter" in the deps bag below —
                           // Studio opens with no Place loaded, so there is no such emitter to
                           // hand it; a fresh placeApi.createEmitter() per open is what a real
                           // Place load would get too (loadPlaceInto's own `events`), it is just
                           // never bridged onto platformBus the way a Place's is, because nothing
                           // needs a Studio edit-mode event visible platform-wide.

const STUDIO_HASH_RE = /^#\/studio\/([a-z0-9]{8}|new)$/;

function studioRouteId(hash) {
  const m = STUDIO_HASH_RE.exec(hash || "");
  return m ? m[1] : null;
}

// The eight §5.1 step 1 keys — the SAME live objects loadPlaceInto hands a Place
// (`physics`/`partsApi` are the physicsForPlace/partsApi facades, not the raw engine
// modules) — plus two extras beyond that list (reported by src/platform/studio/**'s own
// task): `avatar` (rigRoot, so edit mode can hide it) and `camera` (cameraCtl, so
// physics can read a camera yaw during playtest and playtest's own contact events stay
// on its private sandbox emitter instead of a platform one).
// Also what the Oof Studio corner button hands the My Places shelf (shelf.js reads only
// `ui` today; the rest is the same shape a Place's ctx.services has).
function studioServices() {
  return {
    economy: economy.createCtxApi(),
    // Unused today — store.js persists creations through saves.js directly, per its
    // own task's report — carried only for shape parity with a Place's ctx.services.
    saves: saves.placeSaves("studio"),
    badges: createBadgesCtxApi("studio"),
    avatar: createAvatarCtxApi(),
    ui,
    net: netService(),
    account: accountService(),
    games: gamesService(), // spec 23: the AI block endpoint rides the games service
  };
}

function studioDeps() {
  return {
    scene: renderer.scene,
    rendererApi: renderer,
    physics: physicsForPlace,
    partsApi,
    audio,
    input,
    services: studioServices(),
    events: studioEmitter,
    avatar: rigRoot,
    camera: cameraCtl,
    // Spec 11 §11: a Studio test of a Place with Toolbox items runs the toolbox runtime,
    // which needs a Place ctx. It is the real ctx with the playtest SANDBOX's economy,
    // saves and badges swapped in, so testing never touches real progress (§5.8 step 4).
    makePlayCtx: (emitter, sandbox) => {
      const c = buildCtx(emitter, "studio-playtest");
      c.services = { ...c.services, economy: sandbox.economy, saves: sandbox.saves, badges: sandbox.badges };
      return c;
    },
    toolboxHost: toolboxHost(),
  };
}

// goToStudio(id) — §5.9 point 1: dispose any active Place (the normal spec-04 §5.6
// path), enter state "studio", lazily import studio.js, open it. Mirrors goTo's own
// loadInFlight guard and pendingSlug drain so a Place nav and a Studio nav can never
// run their engine mutations (teardown, physics.init, scene builds) concurrently.
async function goToStudio(id) {
  if (loadInFlight) {
    // A Studio nav has nowhere to queue itself the way goTo's pendingSlug does (that
    // queue holds a Place slug, not a Studio id) — dropped rather than stranded. The
    // route stays in the address bar, so a manual retry (or browser back/forward)
    // still reaches it once the in-flight transition finishes.
    return;
  }
  loadInFlight = true;
  try {
    leaveFrontPage();
    closeShelf();
    if (hud) { hud.setHome(false); hud.setStudioCorner(false); }
    teardown(); // dispose any active Place — the same path goTo takes (spec 04 §5.6)
    setState("studio");
    debugHandle.currentSlug = null;
    debugHandle.slug = "studio";
    studioEmitter = placeApi.createEmitter();
    // The editor builds its scene through parts.js, which needs physics + parts inited.
    // A Place load is what used to do that, and the retired Hub Place always loaded
    // first; from the front page nothing has, so init both here exactly as
    // loadPlaceInto does (Studio re-points them at its playtest emitter itself).
    physics.init({ audio, events: studioEmitter, input, camera: cameraCtl });
    parts.init({ scene: renderer.scene, physics: physicsForParts, audio, events: studioEmitter, lights: renderer.lights });
    physics.setEnabled(false);
    studioMod = await import("./studio/studio.js");
    await studioMod.openStudio({ id, deps: studioDeps() });
  } finally {
    loadInFlight = false;
  }
  // Drain anything a concurrent goTo() queued into pendingSlug while this ran (mirrors
  // goTo's own tail — see there for why the recursion happens outside the try/finally).
  const next = pendingSlug;
  pendingSlug = null;
  if (next !== null) await goTo(next);
}
// ===== end studio hooks =====

// ---------------------------------------------------------------------------
// SECTION: hash routing — spec 06 §5.2.4
// ---------------------------------------------------------------------------

const PLACE_HASH_RE = /^#\/place\/([a-z][a-z0-9-]{1,23})$/;

// Returns a known slug (HOME for the front page), or null for an unknown route/slug.
// "", "#/", "#/hub" and "#/home" all mean the front page (spec 06 §5.7): "#/hub" because
// every link and bookmark made before the Hub was retired says it, and Studio's own
// route back is still "#/hub".
function routeSlug(hash) {
  const h = hash || "";
  if (HOME_HASHES.has(h)) return HOME;
  const m = PLACE_HASH_RE.exec(h);
  if (m && placeEntry(m[1])) return m[1];
  return null;
}

function writeHash(slug) {
  if (slug === HOME) {
    // Any front-page alias already in the bar is left alone (rewriting "#/hub" to "#/"
    // would only add a history entry); anything else becomes the canonical "#/".
    if (!HOME_HASHES.has(location.hash)) {
      suppressNextHash = true;
      location.hash = "#/";
    }
    debugHandle.route = location.hash;
    return;
  }
  const want = "#/place/" + slug;
  if (location.hash !== want) {
    suppressNextHash = true;
    location.hash = want;
  }
  debugHandle.route = want;
}

function applyRoute() {
  const hash = location.hash;
  // studio hooks (spec 11 §5.9 point 1): a #/studio/<id> route never reaches
  // routeSlug/goTo — Studio is not a PLACES row, it is its own lifecycle.
  const studioId = studioRouteId(hash);
  if (studioId) {
    debugHandle.route = hash;
    return goToStudio(studioId);
  }
  const slug = routeSlug(hash);
  if (slug === null) {
    uiToast({ variant: "error", title: "Unknown place", body: hash });
    suppressNextHash = true;
    location.replace(location.pathname + location.search + "#/");
    debugHandle.route = "#/";
    return goTo(HOME);
  }
  debugHandle.route = hash;
  return goTo(slug);
}

async function onHashChange() {
  if (suppressNextHash) {
    suppressNextHash = false;
    debugHandle.route = location.hash;
    return;
  }
  // studio hooks (spec 11 §5.9 point 3): leaving a Studio route for anything else
  // closes Studio first. By now `location.hash` already holds the NEW route (the
  // browser updates it before this event fires), so closeStudio()'s own routeToHub()
  // sees a non-Studio hash and no-ops — applyRoute() below is what actually routes.
  // closeStudio() itself no-ops if Studio is already closed, so this is safe to call
  // on every non-Studio hashchange rather than tracking "was Studio open" separately.
  if (studioMod && studioMod.isOpen() && !studioRouteId(location.hash)) {
    try {
      await studioMod.closeStudio();
    } catch (err) {
      console.warn("[oof] closeStudio failed", err);
    }
    studioEmitter = null;
  }
  applyRoute().catch(reportFatal);
}

// ---------------------------------------------------------------------------
// SECTION: the loop — spec 02 §5.1's canonical per-tick sequence
// ---------------------------------------------------------------------------

function stepOnce(dt) {
  physics.step(dt); // movers -> dynamics -> character -> contacts -> place routing
  simTime += dt;
  // studio hooks (spec 11 §5.9 point 2): no-op in edit mode; runs the Place's
  // behaviour tick in playtest. Character stepping is physics.step(dt) above, same as
  // any other Place — studio.js's own comment on simStep says as much.
  if (state === "studio" && studioMod) studioMod.simStep(dt);
  if (avatarService && typeof avatarService.update === "function") avatarService.update(dt);
  // Spec 13: presence is a sim-step concern (it is throttled against sim time, like
  // everything else here), and remote rigs are posed from it. Both are no-ops offline.
  if (net) net.update(dt, feet(), physics.getRenderTransform(1).yaw, netAnimState());
  if (remotes) remotes.update(dt);
  if (buildSvc) buildSvc.update(dt);
  if (gearSvc) gearSvc.update(dt);
  tickHammer(dt); // Time Hammer: cooldown + "did a peer fling me into the void?"
  if (auraMusic) auraMusic.tick(dt);
  if (ctx && gameMod && !updateHalted) {
    ctx.time += dt;
    try {
      gameMod.update(dt, ctx);
    } catch (err) {
      // §7 criterion 24: a throwing update lands on the error screen, and the Place
      // stops updating so the screen is not rewritten 60 times a second.
      updateHalted = true;
      reportFatal(err);
    }
  }
  badges.tick(dt); // §5.7.4 playtime, accrued in sim seconds and flushed in chunks
  input.endStep();
  debugHandle.time = simTime;
}

function renderFrame(alpha, frameDt) {
  const t = physics.getRenderTransform(alpha);
  if (rigRoot) {
    rigRoot.position.set(t.position[0], t.position[1] - FEET_OFFSET, t.position[2]);
    rigRoot.rotation.y = t.yaw;
  }
  parts.applyInterpolation(alpha);
  cameraCtl.update(frameDt, t.position);
  if (rigRoot) renderer.setShadowTarget(rigRoot.position);
  // studio hooks (spec 11 §5.9 point 2): fly-cam integration/gizmo scaling/autosave
  // are frame-driven, never a timer (§5.1 step 6) — studio.frame() is what ticks them.
  // getActiveCamera() answers the fly cam in edit mode and null in playtest (and
  // always null when Studio is closed), where the shell's own follow camera renders —
  // exactly the "studio.getActiveCamera() ?? engineCamera" §5.9 point 2 asks for.
  if (state === "studio" && studioMod) studioMod.frame(frameDt);
  const activeCamera = (state === "studio" && studioMod && studioMod.getActiveCamera()) || cameraCtl.three;
  // The front page is an opaque page over an empty stage (spec 06 §5.7): drawing that
  // stage at display rate would only spend a phone's battery on pixels nobody sees.
  if (state !== "hub" && !stageCovered) renderer.render(activeCamera);
  renderer.notifyFps(engineLoop.getStats().fps);
  if (fadeBootOnNextFrame) {
    fadeBootOnNextFrame = false;
    if (bootScreen) bootScreen.hide();
  }
}

function reportFatal(err) {
  showError(err);
}

// ---------------------------------------------------------------------------
// SECTION: boot — spec 06 §5.2.2 (7 steps, weights .30/.20/.10/.10/.15/.15)
// ---------------------------------------------------------------------------

function installErrorHandlers() {
  window.addEventListener("error", (ev) => {
    if (!ev || !ev.error) return; // resource-load failures are not app errors
    showError(ev.error);
  });
  window.addEventListener("unhandledrejection", (ev) => {
    showError(ev && ev.reason ? ev.reason : new Error("Unhandled promise rejection"));
  });
}

// WebAudio needs a user gesture before it will start; unlock on the first one.
function installAudioUnlock() {
  const unlock = () => {
    window.removeEventListener("pointerdown", unlock);
    window.removeEventListener("keydown", unlock);
    try {
      audio.init();
    } catch (err) {
      console.warn("[oof] audio unavailable", err);
    }
  };
  window.addEventListener("pointerdown", unlock);
  window.addEventListener("keydown", unlock);
}

function applyAccessibility(settings) {
  const prefers = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const reduce = settings.reducedMotion === null || settings.reducedMotion === undefined
    ? prefers
    : !!settings.reducedMotion;
  document.body.classList.toggle("oof-reduced-motion", reduce);
  document.body.classList.toggle("oof-large-text", !!settings.largeText);
  document.body.classList.toggle("oof-left-handed", !!settings.leftHanded);
}

async function initServices() {
  const { warnings } = saves.initSaves();
  economy.initEconomy({ ui });
  badges.initBadges({ ui, economy });
  try {
    avatarService = await import("./services/avatar.js");
  } catch (err) {
    // SLICE: spec 05 §4's avatar service lands with the Catalog task; the placeholder
    // rig and the default-config ctx API above keep the platform playable until then.
    console.warn("[oof] avatar service not installed yet", err && err.message);
    avatarService = null;
  }

  const settings = profileSettings();
  renderer.setQuality(settings.quality);
  audio.setMusicVolume(settings.musicVol / 100);
  audio.setSfxVolume(settings.sfxVol / 100);

  if (avatarService && typeof avatarService.init === "function") {
    avatarService.init({ saves, economy, ui, events: platformBus, scene: renderer.scene, physics });
    playerRig = avatarService.getPlayerRig();
  } else {
    playerRig = buildPlaceholderRig();
    renderer.scene.add(playerRig.group);
  }
  rigRoot = playerRig.group || playerRig;
  physics.attachAvatar(rigRoot);
  physics.setEnabled(false); // nothing to stand on until a Place loads
  return warnings;
}

function buildUi(warnings) {
  injectTokens();
  applyAccessibility(profileSettings());
  toaster = createToaster();
  // §5.2.2 step 5's economy:changed -> pill wiring lives in the HUD itself, through
  // economy.onChange (the platform-side subscription that survives travel). The other
  // half of that step is badge:awarded -> the `badge` sfx, and ONLY the sfx: badges.js
  // owns the toast, so playing one here as well would double it.
  hud = createHud({ economy, avatar: hudAvatarAdapter(), audio, ui }, platformBus);
  buildFrontPage(); // spec 06 §5.7 — hidden until the first route lands on it
  buildHammerButton(); // the cross-Place Time Hammer button (shown only when owned + equipped)
  buildAuraMusic();
  platformBus.on("platform:navigate", (payload) => {
    if (payload && payload.slug) navigate(payload.slug);
  });
  // The loop spec's per-frame catch reports through this event; the shell routes it
  // to the same error screen uncaught errors use (spec 06 §5.2.6).
  platformBus.on("platform:fatalError", (payload) => showError(payload && payload.error));
  for (const warning of warnings || []) uiToast({ variant: "error", title: "Save problem", body: warning });
  // spec 07 §5.9 step 5: the daily claim re-runs when the tab comes back.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") claimDailyReward();
  });
}

// spec 07 §5.9 step 5. The shell is what joins economy to badges here, deliberately:
// §5.7.3 keeps the dependency one-way, so economy never learns that badges exist.
function claimDailyReward() {
  const daily = economy.claimDaily();
  if (daily && daily.claimed) {
    uiToast({ icon: "🎁", title: `Daily reward +${daily.amount} Oofbux`, body: `Day ${daily.streak}` });
    badges.checkStreak(daily.streak);
  }
}

function bootStep(index) {
  debugHandle.bootSteps = index;
  if (!bootScreen) return;
  const weight = BOOT_WEIGHTS.slice(0, Math.max(0, index - 1)).reduce((a, b) => a + b, 0);
  bootScreen.setProgress(weight);
}

export async function boot() {
  if (booted) return;
  booted = true;
  let stepName = "startup";
  try {
    installErrorHandlers();
    bootScreen = createBootScreen();
    bootStep(1);

    stepName = "three.js";
    THREE = await import("../../assets/vendor/three.module.js");
    bootStep(2);

    stepName = "engine";
    await importEngine();
    installAudioUnlock();
    bootStep(3);

    stepName = "services";
    const warnings = await initServices();
    bootStep(4);

    stepName = "interface";
    buildUi(warnings);
    bootStep(5);

    // SLICE: first-run onboarding (username card + reroll, 06 §5.6.6) is deferred; a
    // fresh profile already carries the generated "Oofer####" name (spec 07 §3.1), so
    // the boot simply continues into the route.
    stepName = "onboarding";
    bootStep(6);

    stepName = "first place";
    window.addEventListener("hashchange", onHashChange);
    try {
      await applyRoute();
    } finally {
      // The render loop deliberately does not run while the opaque boot screen covers
      // the canvas: rendering a near-empty scene at rAF rate while the first Place is
      // still being built steals the main thread from the build itself — measured
      // ~1.7 s of a cold boot where rasterization is software (a phone with no GPU
      // rasterizer, or SwiftShader under tools/smoke.js). Started from the finally so a
      // failed first route still leaves a live loop behind the error screen.
      engineLoop.start();
    }
    claimDailyReward(); // spec 07 §5.9 step 5, after the first Place finishes loading
    maybeSignIn(); // spec 14 §5.3 — deliberately NOT awaited; see the function
    bootStep(BOOT_STEP_COUNT);
    if (bootScreen) bootScreen.setProgress(1);
    fadeBootOnNextFrame = true; // faded on the loop's next rendered frame (§5.2.2)
  } catch (err) {
    if (bootScreen) bootScreen.hide();
    showError(new Error(`Boot failed at step "${stepName}": ${(err && err.message) || err}`), {
      details: String((err && err.stack) || err),
    });
  }
}

// ---------------------------------------------------------------------------
// SECTION: public API — spec 06 §4
// ---------------------------------------------------------------------------

export function getPlaces() {
  return PLACES.map((p) => Object.freeze({ ...p }));
}

export function getCurrentSlug() {
  return currentSlug;
}

export function navigate(slug) {
  return goTo(slug).catch(reportFatal);
}

// ---------------------------------------------------------------------------
// SECTION: smoke-only hooks — spec 12 §3.7 (state-mutating hooks gated on ?smoke=1)
// ---------------------------------------------------------------------------

if (smokeMode) {
  debugHandle.teleport = (pos, yaw) => {
    physics.teleport(pos, yaw);
    return feet();
  };
  debugHandle.grant = (n) => economy.award(n, "smoke:grant");
  debugHandle.balance = () => economy.getBalance();
  // Spec 05 §5.15: Oof's Mountains of Doom's six rewards, for scenario:doomitems — grant
  // them all through the real grant door, and read the aura-music controller's state.
  debugHandle.doomItems = {
    ids: () => DOOM_REWARD_IDS.slice(),
    grantAll: () => DOOM_REWARD_IDS.map((id) => ({ id, r: avatarService.grantItem(id, "smoke") })),
    equip: (id) => avatarService.equip(id),
    music: () => (auraMusic ? Object.assign(auraMusic.state(), {
      beat: auraMusic.player.beat(), speech: auraMusic.player.speechUsable(),
      hud: (() => { const b = document.getElementById("oof-aura-music"); return b ? { shown: b.style.display !== "none", text: b.textContent } : null; })(),
    }) : null),
  };
  debugHandle.hasBadge = (id) => (ctx ? ctx.services.badges.has(id) : false);
  // The front page has no ctx, so a scenario that left a Place asks the net service here
  // whether anybody is still hidden (spec 13 §5.4: hiding never outlives its Place).
  debugHandle.isPeerHidden = (id) => (net ? net.isPeerHidden(id) : false);
  debugHandle.clearEvents = () => {
    debugHandle.debug.eventLog.length = 0;
  };
  // Spec 11 §11: play a Studio share code exactly the way the Games panel plays a
  // published game (codeToPlaceData -> loadPublishedPlace), without needing a server.
  debugHandle.playStudioCode = async (code, id = "smoke") => {
    const studio = await import("./studio/store.js");
    const parsed = studio.codeToPlaceData(code, id);
    if (parsed.error) return parsed;
    await loadPublishedPlace({ id, name: parsed.name }, parsed.placeData, parsed.toolbox, parsed.extras);
    return { ok: true, items: parsed.toolbox ? parsed.toolbox.items.length : 0, cmd: !!(parsed.extras && parsed.extras.cmd) };
  };
  debugHandle.toolbox = () => (gameMod && typeof gameMod.debug === "function" ? gameMod.debug() : null);
  debugHandle.toolboxAct = (name, ...args) => (gameMod && gameMod.act && gameMod.act[name] ? gameMod.act[name](...args) : undefined);
  debugHandle.exportCode = () => saves.exportSaveCode();
  debugHandle.importCode = (code) => saves.importSaveCode(code);
  // Exact-tick stepping. Spec 03 §8's probes are specified in SIM TICKS, which a
  // rAF-driven loop cannot deliver: waiting on the sim clock always overshoots by a
  // frame's worth of steps. This pauses the loop, runs exactly `steps` iterations of
  // the same per-tick sequence the loop calls (real input included), then resumes.
  debugHandle.script = (steps) => {
    const n = Math.max(1, Math.min(SCRIPT_STEPS_MAX, Math.floor(steps) || 0));
    const wasPaused = engineLoop.isPaused();
    engineLoop.pause();
    const start = feet();
    let maxY = start[1];
    let minY = start[1];
    let leftGround = -1;
    let regroundStep = -1;
    const t0 = performance.now();
    for (let i = 0; i < n; i++) {
      stepOnce(1 / 60);
      const p = feet();
      if (p[1] > maxY) maxY = p[1];
      if (p[1] < minY) minY = p[1];
      const grounded = physics.isGrounded();
      if (!grounded && leftGround < 0) leftGround = i;
      if (grounded && leftGround >= 0 && regroundStep < 0) regroundStep = i;
    }
    const elapsedMs = performance.now() - t0;
    if (!wasPaused) engineLoop.resume();
    const end = feet();
    return {
      steps: n,
      start,
      end,
      maxY,
      minY,
      rise: maxY - start[1],
      planar: Math.hypot(end[0] - start[0], end[2] - start[2]),
      leftGround,
      regroundStep,
      grounded: physics.isGrounded(),
      velocity: physics.getVelocity(),
      time: simTime,
      avgStepMs: elapsedMs / n,
    };
  };
}

boot();
