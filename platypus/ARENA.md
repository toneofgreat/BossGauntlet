# PLATYPUS — ARENA.md (binding spec for the INVENTORY, the COSMETICS and the online ARENA)

This is the only shared knowledge between the parallel builders of this round. Read, in this order:
STORY6.md (the owner's brief, binding: where this file and STORY6.md disagree, STORY6.md wins; tell the lead),
CONTRACT.md (budget, engine rules), LEVELS.md (level interface, `ctx`, player, worlds, input, UI, cinema,
clean-up), LEVELS2.md (health A1, abilities A4, HUD pieces A7, platypus crowd B3), LEVELS3.md (names, run
timer, boards, save), LEVELS4.md (endings A4, physics opt-ins A6, sound hooks A7, end-of-level safety A10),
MINIGAMES.md (the scrolling menu A1, `launch(id)` + `isMg` branches A4, save `mg` A3, debug seam A7: this round
is built ON TOP of it, the same way), ARENA-SURVEY.md (what exists today, measured), `tools/relay-probe.cjs`
(what the LIVE relay really does). ALL of it still applies and is not repeated here. The house style for the
level file is `src/levels/level16.js` (STEPS list, `hardStop()` at the top of every beat starter, `gen` guards on
every timer, `objective / setHints / tickHints`, `skipTo` switch, `state()`).

Part A is the engine and every system (inventory, cosmetics, network, arena gameplay, building, UI). Part B is
the storyboard of the arena map and of the first-time flows. Part C is the build order and file ownership.
Part D is the status checklist.

Rules for everything (unchanged): plain ES modules, vendored three.js (`ctx.THREE`), no assets, no build step,
no CDN, no SDK, no npm package in the game; no per-frame allocations, canvas redraws or geometry rebuilds;
InstancedMesh for anything repeated; every file passes `node --check`; game modules never touch the DOM and never
add input listeners (only `main.js`, `ui.js`, `hud.js`, `saveui.js` and this round's NEW `invui.js` /
`arenaui.js` do); metres, +Y up, characters face +Z locally. Never change the behaviour of anything levels 1–17
or minigames 1–10 use: every engine change below is additive and inert unless the inventory or the arena uses it.

Owner rules (binding in every beat): **no accounts, sign-ups or log-ins** (the player's name is their existing
PLATYPUS name; the arena joins the relay as a GUEST); **bloodless** (a knocked-out platypus poofs into fluff and
dizzy stars and pops back; nobody bleeds, nobody is shown hurt; jumpscares are cartoon-scary, short, no gore);
**every scream fires on ONE tap**; **a child must always know what to do next** (every arena state has an
objective line, a marker or a clear card with a big button; every error says what happened in words a
7-year-old understands and offers one obvious button); **keyboard, mouse AND touch** all work (touch buttons
never under the move stick: the stick lives in the bottom-left 45 %, buttons go right / top);
**UHD 620 budget**: 60 fps at 1280×720, < 150 draw calls, < 250k triangles (arena plan: ≤ 110 calls,
≤ 225k tris with 6 players — or an 8-player overshoot — and a full map), one 1024 shadow map.

Safety rules (STORY6.md "Safety", binding): nothing personal is ever sent — only the PLATYPUS name, the random
public player id (`pid`, 12 hex) and game state. NEVER send `doc.tok`, `doc.sec`, the platyfy-online token, or
anything typed into the save dialogs. Chat goes through the relay's own filter AND the client filter (A9).
Custom-shirt text may contain curses; slurs, hate, sexual words and anything that looks like personal info
(phone numbers, emails, addresses, links) are always blocked. Everybody can MUTE / BLOCK anybody, can turn on
"hide bad words" for shirts (off by default), and can turn jumpscares off for themselves (on by default).

Owner-brief interpretations made here (the lead confirms or corrects; builders build them as written):
1. **"Level 17.5" = Level 16's SECRET ending** (`progress.hasEnding(16, "secret")`), exactly as STORY6.md says.
   The code's other "17.5" (`hasEnding(17, "won1")`, board 18) does NOT give the aura. The lead asks the owner
   whether `won1` should also give it (a one-line change in `cosmetics-data.js` `ITEMS.idaura.unlock`). Board 18
   keeps its name.
2. **Slots.** STORY6 lists hat, hair, shirt, body/skin, aura, held. Level 13 gives THREE things (armor, hat,
   sandals), so a 7th slot **`feet`** holds the sandals. The hourglass armor is a `shirt`-slot item (it is worn on
   the body like the suit). The wig is the `held` item: it is WORN on the head (it hides the hair slot while it
   is on your head) and in the arena it is the thing you THROW. A hat sits on top of hair (the hair item lifts it).
3. **"Played the longest in the arena"** = the player in the room with the most saved ARENA SECONDS: seconds you
   spent connected to an arena room, with at least one other live player in it, while you were active (any
   input in the last 60 s). It is cumulative across visits and devices (saved, max-merged). Ties go to whoever
   joined the room first (the relay's own leader rule). Alone in a room, you are the boss.
4. **"The map and its pieces persist for everyone"** = ONE shared arena map for every arena room, kept in the
   platyfy-online key-value store in 8 sector records (A11). Live edits reach your room at once; other rooms
   (only used when room 1 has 6 players) catch up within 3 minutes.
5. **Shotgun shirt text** uses the wearer's PLATYPUS name in capitals ("…SHAPED LIKE A PIPPA99"); without a name,
   "…SHAPED LIKE A PLATYPUS". Cartoon art only (a toy-like pump shotgun silhouette, no blood, no target on a
   person). It is printed on the platypus's BACK (a quadruped's back is what everyone sees).
6. **The custom shirt** holds up to 40 characters, 1–3 lines, on one of 6 shirt colours. "Even curses": yes.
   Slurs / hate / sexual words / personal info: refused with a kind message (A9).
7. **The wig boomerang**: anyone (not only wig owners) can CATCH a flying wig and keep it for 30 s or until they
   are bonked or leave; then it poofs back onto its owner's head. A caught wig can be thrown by its catcher.
8. **Jumpscares** are a boss power with a 60 s cooldown; the boss picks one or more players (or everyone) and one
   of four cartoon scares. A victim with jumpscares off, or who blocked the boss, never sees it.
9. **"Actual players, not AI"** (binding): every platypus in the arena that looks like a player IS a live relay
   connection. No bots, no filler players, no "ghost" replays, ever — not even when the room is empty. The only
   non-player things are the three straw TRAINING DUMMIES (they look like straw dummies on springs, have no name
   tag and never move on their own). `__platy.arena.fakePeers` exists only on `localhost` / `127.0.0.1` (A14).
10. **Room size.** The live relay cannot carry 16 fighting players in one room (A0: 16 players = 240 relayed frames
   per second for EVERY 1 Hz of updates, already at the relay's measured ceiling before any state). Rooms hold
   **6** players by default (`SOFT_CAP`, tunable to 8 only after the A0 measurement gate); when room 1 is full you
   go to room 2. Everyone in your room is always drawn in full detail with their whole outfit (A10).

--------------------------------------------------------------------------------------------------

# Part A — engine and systems

## A0. What the live relay does (measured by `tools/relay-probe.cjs`, 2026-12-03) — the ONLY transport

The arena uses ONLY what the deployed relay already answers. No redeploy is possible (wrangler login expired).
Deployed build: between OofCubes `91bc4a3` and `4cbe56c` (`GET /` says "OofCubes relay"). Facts builders rely on:

| fact | value (LIVE unless marked SRC) |
|---|---|
| URL | `wss://relay.platyfy.com` (root path). Browser origin `https://platyfy.com` works; CORS is `*` |
| join | `{t:"join", place:"<≤64>", name, avatar?, state?}` no token = guest → `{t:"welcome", id, room, peers:[record], build:[]}`; others get `{t:"peer", record}`. record = `{id, accountId:null, name, avatar, place, pos, yaw, anim, state}`. Join→welcome 47–150 ms, socket open 113–180 ms, a cold relay up to 4.3 s |
| room cap | 20; the 21st gets `{t:"full", cap:20}` + close 1013 |
| second join on one socket | ignored (counts as one bad frame) |
| peers order | join order (SRC) — the leader tie rule depends on it |
| ids | a 6-char counter, NEW on every connection, restarts when the relay idles: never an identity |
| move | `{t:"move", pos:[3 finite], yaw, anim?≤16}` → others `{t:"move", id, pos, yaw, anim}`; NO rate limit; last value cached for late joiners |
| state | `{t:"state", state:any}` → others `{t:"state", id, state}` verbatim; REPLACES the cached state late joiners get; NO rate limit; frames ≤ 8192 chars (8052 passed, 8352 dropped). An oversize frame is passed to the protocol as `null` (worker/src/hub.js:196), i.e. it COUNTS AS A BAD FRAME toward the 1008 kick. The Node `tools/relay.js` transport in the same source tree cuts at `MSG_MAX_BYTES = 4096`: a future redeploy is not guaranteed to keep 8192, so the arena keeps every frame ≤ 3,800 chars (A8.4) |
| chat | `{t:"chat", text}` → EVERYONE incl. sender `{t:"chat", id, name, text}`; control chars stripped, ≤ 140 chars, old whole-word censor ("crap"→"****", "helloshit" passes), 4 per 5 s (extra silently dropped) |
| name | not cleaned on the live relay (only cut to 24): never display `record.name` unchecked |
| build | leader-only, no "stone", 300 parts, 40 ops / 5 s, LOST when the room empties — **the arena does not use it** |
| ping | relay `{t:"ping"}` every ~20 s; answer `{t:"pong"}` or be closed (1001) after ~57–59 s |
| bye | `{t:"bye", id}` ~40 ms after a clean close; after an unclean drop only 50–70 s later |
| abuse | > 40 bad frames (unknown `t`, bad JSON) in 10 s → close 1008 |
| capacity | ONE Durable Object serves EVERY room (all arena rooms AND every OofWorld room) AND the HTTP API (saves, boards, the kv map). It queues instead of dropping. The probe's own measurement (relay-probe.cjs §9b comment, 2026-12-03, one home connection): above **~150–250 relayed frames/s** latency climbs into SECONDS. Relayed frames/s = N × (N − 1) × (frames each player sends per s). 8 × 10 Hz = 560: far too much; 4 × 10 Hz = 120: fine; **16 players at only 1 Hz = 240: already at the ceiling** — 16 in one room cannot work. Two arena rooms cost the SAME Durable Object twice: the budget is for ALL arena rooms together, not per room |
| quota | Cloudflare free plan (estimate): incoming WS messages bill ≈ 1/20 request; ≈ 100k requests/day shared by EVERY platyfy game (≈ 2M incoming WS messages/day). A full room of 6 at the A8.3 budget sends ≈ 6 × 5 = 30 messages/s ≈ 108k/hour ≈ 5.4k request-equivalents/hour, so one busy room for ~18 h, or two for ~9 h, uses the whole day. HTTP calls (map loads / saves) bill 1:1. Going over breaks the relay for everyone that day |

Consequences (binding): soft cap **6 players per room** (`SOFT_CAP`; it may go to 8 only after the lead runs
`node tools/relay-probe.cjs --load 8,3` on two different days with `load.8x3hz_p90_under_250ms` PASS, and then the
A8.3 frame budget still applies), at most **2 arena rooms** (`MAX_ROOMS`; a third room would only add load to the
same Durable Object); one shared **frame budget** for the room (A8.3) that moves AND state frames both spend;
moves only while moving; everything else in ONE `state` blob (A8.4); the arena never sends `build` or `name`; idle
and hidden-tab players are disconnected (A8.6); one kill switch (`ARENA_ON` in `src/arena-config.js`) turns the
arena off for everyone by a push to GitHub Pages. Before release the lead re-runs the probe's load test with the
release constants (`--load 6,4`) and records the p90 in Part D.

## A1. Unlocks, release gating, NEW dots (`src/progress.js`, `src/ui.js`)

- **Inventory** unlocks when `progress.isBeaten(1)`. **Arena** unlocks when `progress.isBeaten(2)`. Both are
  derived, never stored. A returning player who already beat them sees both buttons at once, with NEW dots.
- Release gating like the minigames: `export const INV_LIVE_RELEASED = false, ARENA_LIVE_RELEASED = false` in
  `progress.js`. On `platyfy.com` a button whose flag is false is not shown at all; everywhere else (local tests)
  both are released. The lead flips them (inventory first, arena after the live two-browser test passes).
  `ARENA_ON = false` in `arena-config.js` hides the arena button too and shows "The Arena is resting. Back soon!"
  to anyone already inside (checked at connect).
- New API: `progress.inv = { isOpen(), owned() -> Set<itemId>, isNew(id), seen(id), seenAll(), anyNew() }` and
  `progress.arena = { isOpen(), seconds, addSeconds(n), firstDone, setFirstDone() }` (thin wrappers on `cos`, A2).
- **Reward toast after a level win** (ui.js, the badge pop-in path `badgeHold` that already runs after the
  level-unlock animation, queued after it): Level 1 → "NEW! INVENTORY — wear the cool things you earn";
  Level 2 → "NEW! ARENA — play online with real players" + "NEW HAT: Beach Hat"; Level N ≥ 3 →
  "NEW: <item name>" (one toast per item; Level 13 shows three). Each toast has the item icon (A4.6) and pulses
  the #invBtn NEW dot. Only for items that were not owned before the win (compare `owned()` before/after).
  Level 16's secret ending (no "beaten") gets its toast from the end path that calls `setEnding(16, "secret")`
  (main.js `leave()` already knows `wonEnding`; add the same compare there).

## A2. Save schema (`src/save.js`, `src/progress.js`): `cos`

One new sub-object (v stays 2; an older doc without it reads as blank; older builds ignore unknown fields, so a
rollback is safe). **Owned items are DERIVED (A4.1), never stored**, so existing players own everything they
already beat the first time they load this update — there is nothing to migrate.

```js
cos: {
  eq: { hat: "", hair: "", shirt: "", skin: "", feet: "", aura: "", held: "" },  // equipped item ids ("" = none)
  eqT: 0,          // stamp of the last equip change                     merge: newer eqT wins (eq + eqT together)
  tx: "",          // custom shirt text, ≤ 40 chars, already passed checkShirt (A9)   merge: newer txT wins
  txc: 0,          // custom shirt colour index 0..5                     (travels with tx)
  txT: 0,
  seen: 0,         // bitmask, bit = ITEMS[i].bit: the item's NEW dot was cleared    merge: OR
  ui: 0,           // bitmask: 1 inventory opened, 2 arena opened, 4 arena tips done, 8 build tips done   merge: OR
  at: 0,           // arena seconds, all time (int)                      merge: max
  mv: [],          // the 4 arena move slots (move ids, A7.2)            merge: newer mvT wins
  mvT: 0,
  mute: [],        // pids muted (≤ 100, 12-hex)                         merge: union, newest 100
  blk: [],         // pids blocked (≤ 100)                               merge: union, newest 100
  set: 1,          // settings bits: 1 jumpscares ON (default on), 2 hide bad words on shirts, 4 chat OFF,
                   // 8 reduce flashes                                   merge: newer setT wins
  setT: 0,
  pid: ""          // THE arena id (A12): 12 hex, made once with crypto.getRandomValues, used ONLY in the arena
                   // merge: both non-empty → the lexicographically SMALLER wins (commutative, so two devices that
                   // each made one before syncing agree); else the non-empty one
}
```
`save.js` changes (small, targeted Edits; keep the header comment in sync): `blankCos()`, `normalizeCos(o)`
(ids must be strings `/^[a-z]{2,12}$/` — unknown ids are KEPT in the doc but ignored by `cleanEquip`, so a rollback
or a future item never loses an equip; `tx` re-checked with `checkShirt` on load, failing → ""; `at` int
0..1e9; `mv` ≤ 4 ids; `mute`/`blk` ≤ 100 `/^[0-9a-f]{12}$/`; `set` int 0..255; stamps `pos`), `mergeCos(a, b)`
as listed; `blank()` adds `cos: blankCos()`; `normalize()` validates it; `merge()` (same-epoch branch) merges
it; the reset-epoch branch takes the winner whole (reset progress resets `cos` too, but KEEPS `mute`, `blk` and
`set` — safety settings survive a progress reset); `content()` includes `d.cos`; `hasContent()` also true when
`cos.at > 0` or any `eq` is set. The cookie slim copy keeps `cos` except `mute`/`blk` beyond 20 entries. The
SAVE CODE does not carry `cos` (like `mg`): a code restored offline gets everything back when online / by link.
Durability: equip / text / settings / mute changes are `durable: true`; `at` is written every 30 s
non-durable and durable on leaving the arena.

Tests: `tools/save-unit-cos.cjs` (node): merge idempotent and commutative for `cos`; newer eq wins as a pair;
`at` max; `seen` OR; mute union capped; a reset keeps mute/blk/set; junk normalize; an unknown item id survives
normalize but is not equipped by `cleanEquip`; the slim cookie keeps `eq`.

## A3. The arena launch path (`src/main.js`), modelled on the minigames

```js
const ARENA_ID = 200, isArena = (id) => id === ARENA_ID;
const ARENA_LOADER = () => import("./levels/arena.js");
function startArena(o) { return launch(ARENA_ID, o); }   // o: { room?, relay?, mapNs?, practice? } (tests only, A14)
```
**MINIGAMES COLLISION (must fix first).** main.js today has `const isMg = (id) => id > MG_BASE;` (line ~55), so
`isMg(200)` is TRUE: the arena would get the minigame pause-on-blur (`applyMgPause`, time scale 0 — an online game
frozen in a background window), `ctx.mg.n === 100`, `finishRun` → `finishMgRun(100, …)`, the minigame leave text
and `runTimer.start(200)`. The UI owner changes it to the bounded form
`const isMg = (id) => id > MG_BASE && id <= MG_BASE + MG_COUNT;` (a no-op for ids 101–110) and, in every branch,
tests `isArena(id)` BEFORE `isMg(id)`. ui.js's `n > 100` board checks never see 200 (the arena opens no board), but
`validTab` / `tabEl` must stay bounded as they are. Test (`playtest-inventory.cjs` or a node check): `isMg(200)`
is false, the arena does not pause on blur, and minigame 1 still pauses on blur.
Every `launch` / `isMg` branch gets an explicit arena branch (the engine builder goes through ALL of them, as in
MINIGAMES.md A4): no `progress.setCurrent` / resume (`NO_RESUME`), no run timer and no board
(`ui.showRunClock(false)`, `runTimer` not started), no `recordWin` / `finishRun` ever (the arena cannot be
"won"; `ctx.complete()` is a no-op that logs a warning), **no pause on blur** (it is online; A8.6 handles hidden
tabs), leave dialog "LEAVE THE ARENA?" / "You go back to the main screen." with buttons "Leave" / "Stay",
`leave()` → `ui.showMenu(progress, { unlock: 0, badge: 0 })`, `dbg.state()` adds `s.arena = active.state()`.
`ctx.levelOpts.arena = { room, relay, mapNs, practice }` (all undefined in normal play), reset to `null` in the
same teardown line that resets `ctx.levelOpts.mg` (main.js ~1158), so a story level started after the arena never
sees it.

**New pointer mode `"build"` (engine, additive).** Today main.js calls `active.onTap` / `onPointerMove` ONLY in
`"tap"` mode, and `"tap"` turns the move stick and the camera orbit OFF; in normal mode a left click is `primary`
(Sting). Build mode needs both at once, so `ctx.setPointerMode("build")` (reset by teardown like `"tap"`):
- mouse: `pointermove` → `active.onPointerMove(x, y)` (the ghost follows the cursor); a LEFT click that moved
  < 6 px → `active.onTap(x, y, "mouse")` and NOT `primary`; right-drag orbits as today; the wheel zooms.
- touch: the left 45 % stays the move stick exactly as today; on the rest of the screen a touch that lifts within
  300 ms having moved < 12 px → `active.onTap(x, y, "touch")`; anything longer or further is the normal orbit drag.
- keyboard unchanged. The arena calls `setPointerMode("build")` on build-mode open and `setPointerMode(null)` on close.

**Gear in story levels (A4.2).** main.js reads `ctx.gear.worn.head` / `.body` each frame (two property reads, no
allocation) to decide which cosmetics to hide. It must NOT set `ctx.gear.onChange`: that single hook belongs to the
levels that use it.
New ctx (inert for every other level):
```js
ctx.arena = {
  ui,                 // the arenaui instance (A13), installed once by main.js
  online,             // { name, pid (= cos.pid, A12), store() -> Promise<{ kvGet, kvPut } | null> }
  save: progress.arena, inv: progress.inv,  // seconds, settings, mute/blk via progress.cos (below)
  look() -> look,     // this player's equipped look (A4.3), already cleaned against owned()
  cos: cosmeticsInstance,   // the shared cosmetics system (A4.4), the one main.js uses for the player
};
progress.cos = { get(), setEq(slot, id), setText(tx, txc), setMoves(mv), mute(pid, on), block(pid, on),
                 isMuted(pid), isBlocked(pid), setting(bit), setSetting(bit, on) }
```
`ctx.setPointerMode`, `ctx.screenToPlane`, `ctx.project`, `ctx.bearing` (existing) are what build mode and the
name tags use. The touch stick, camera orbit and every existing input stay as in levels.

## A4. Inventory and cosmetics

### A4.1 The items (`src/cosmetics-data.js`, pure, no THREE; the ONE table everybody reads)

`bit` values are FOREVER (they index `cos.seen`); new items append. `unlock(p)` uses only
`p.isBeaten(n)` / `p.hasEnding(n, name)`.

| id | slot | name (on screen) | unlock | bit |
|---|---|---|---|---|
| `beach` | hat | Beach Hat | beat Level 2 | 0 |
| `umbrella` | hat | Umbrella Hat | beat Level 3 | 1 |
| `dj` | shirt | DJ Shirt | beat Level 4 | 2 |
| `alarm` | hat | Alarm Hat | beat Level 5 | 3 |
| `tophat` | hat | Top Hat | beat Level 6 | 4 |
| `tallhat` | hat | Super Tall Top Hat | beat Level 7 | 5 |
| `suit` | shirt | Suit | beat Level 8 | 6 |
| `wig` | held | Boomerang Wig | beat Level 9 | 7 |
| `green` | skin | Green Platypus | beat Level 10 | 8 |
| `crown` | hat | Sparkly Crown | beat Level 11 | 9 |
| `magma` | skin | Magma Platypus | beat Level 12 | 10 |
| `hgarmor` | shirt | Hourglass Armor | beat Level 13 | 11 |
| `hghat` | hat | Hourglass Hat | beat Level 13 | 12 |
| `sandals` | feet | Hourglass Sandals | beat Level 13 | 13 |
| `grass` | hair | Grass Hair | beat Level 14 | 14 |
| `tallgrass` | hair | Tall Grass Hair | beat Level 15 | 15 |
| `shotgun` | shirt | Shotgun Shirt | beat Level 16 (normal ending: `isBeaten(16)`) | 16 |
| `custom` | shirt | Custom Shirt | beat Level 17 (`isBeaten(17)`, either ending) | 17 |
| `idaura` | aura | Interdimensional Aura | Level 17.5 = `hasEnding(16, "secret")` | 18 |

```js
export const SLOTS = ["hat", "hair", "shirt", "skin", "feet", "aura", "held"];
export const SLOT_NAMES = { hat: "Hats", hair: "Hair", shirt: "Shirts", skin: "Body", feet: "Feet", aura: "Aura", held: "Wig" };
export const ITEMS = [ { id, slot, name, bit, lv, ending: null | "secret", hint: "Beat Level 2", desc }, … ];
export function ownedIds(p) -> Set<string>
export function itemById(id) -> item | null
export function cleanEquip(eq, owned) -> { …7 slots }   // drops ids not owned or in the wrong slot
export function lookOf(cosDoc, owned, name) -> look      // A4.3
export const SHIRT_COLORS = ["#ffffff", "#ff5d73", "#ffd23f", "#3ec1d3", "#7bd389", "#9b5de5"];
export function shotgunLines(name) -> ["I AM A SNIPER", "AND I LIKE SNIPING", "PLATYPUSSES THAT ARE", "SHAPED LIKE A", NAME]
export function lookToWire(look) / wireToLook(obj, name) -> look | null   // A8.4 `cos` (validated: unknown ids dropped)
```
`desc` (one line, shown on the card): Beach Hat "Sun's out, bill's out."; Umbrella Hat "Never get rained on
again."; DJ Shirt "Drop the beat."; Alarm Hat "RING RING! (press the hat's button in the arena)"; Top Hat "Very
fancy."; Super Tall Top Hat "Even fancier. Much taller."; Suit "Business platypus."; Boomerang Wig "Throw it in
the Arena! It comes back… unless someone catches it."; Green Platypus "Bubbly!"; Sparkly Crown "Shiny gems for
a shiny platypus."; Magma Platypus "Hot hot hot."; Hourglass Armor / Hat / Sandals "Time is on your side.";
Grass Hair / Tall Grass Hair "Fresh from the jungle." / "Needs a mow."; Shotgun Shirt (shows its text);
Custom Shirt "Write ANYTHING on it."; Interdimensional Aura "From the place where time stops."

### A4.2 Where cosmetics show (STORY6: "in the levels where that makes sense, and ALWAYS in the arena")

`main.js` dresses the player's platypus (`cos.dress(platypus, look)`) when a level / minigame enters, using this
table, and undresses (`handle.set(EMPTY)`) on exit. A level can hide more with `ctx.cosmetics.suppress(slot |
"all")` / `restore()` (reset by teardown).

| where | hat / hair / wig | shirt | skin | feet | aura |
|---|---|---|---|---|---|
| Levels 1–8, 14, 15 | yes | yes | yes | yes | yes |
| Levels 9–13, 16 (story gear) | hidden while `ctx.gear` has a `head` piece | hidden while `ctx.gear` has a `body` piece | yes | yes | yes |
| Level 17 (the self is "your exact look") | hidden | hidden | hidden | hidden | hidden |
| Minigames M1–M5 (you are the platypus) | yes | yes | yes | yes | yes |
| M6–M10 (soldier / 2D / tap) | — | — | — | — | — |
| Cutscene / `player.hidden` / first-person shots | follow the model's visibility automatically (children of its anchors) | | | | |
| The arena | ALWAYS, for everyone | | | | |
| Wardrobe preview (A4.6) | yes | yes | yes | yes | yes |

The wig in levels is just worn (never thrown). Particles (bubbles, embers, aura motes) are suppressed while the
player is invisible or in a cinema shot that hides the HUD (`cinema.playing`).

### A4.3 The `look` object (what is drawn, locally and for remote players)

```js
look = { hat, hair, shirt, skin, feet, aura, held,   // item ids or ""
         tx, txc,           // custom shirt text + colour (only when shirt === "custom")
         name,              // the wearer's display name (shotgun shirt); validated by the caller
         hideCurse }        // the VIEWER's setting: mask curses on this shirt with ★ (A9)
```

### A4.4 The cosmetics system (`src/cosmetics.js`; THREE; no DOM except offscreen canvases)

```js
export function createCosmetics(THREE, { fx }) -> cos
cos.dress(platypus, look, { shadows = true, lod = "full" }) -> handle
handle.set(look)          // diff-only: toggles visibility masks, swaps the shirt texture, sets skin uniforms.
                          // Never rebuilds geometry after the first build of a part; redraws a shirt canvas only
                          // when (shirt, tx, txc, name, hideCurse) changed.
handle.update(dt, s)      // s = { time, moving, speed, inWater, hidden }: hat sway, umbrella spin, hourglass sand,
                          // alarm blink, emitters (bubbles / embers / motes), aura rotation. No allocation.
handle.wigOff(on)         // the wig left the head (thrown / caught): hide it, show the hair item
handle.ring()             // alarm hat: rings for 1.2 s (bells shake, red light flashes; the caller plays the sound)
handle.setVisible(slotOrAll, on)
handle.stats -> { calls, tris }
handle.dispose()
cos.wigProp() -> { group, setLook(look) }    // a free-flying wig (the boomerang), pooled by the caller (≤ 8)
cos.token(look) -> { shape: 0..7, color: 0xRRGGBB }   // crowd-LOD hat token + skin tint (A10.2)
cos.icon(id, px = 96) -> HTMLCanvasElement   // drawn once per id and cached (invui / toasts / arenaui append it)
cos.update(dt, time)      // the shared emitters' pools
```
Structure per dressed platypus (all geometry and the ONE atlas texture are built once at module level and shared):
- **Head group** (child of `platypus.crownAnchor`): every hat, hair and the wig are pre-merged into ONE
  BufferGeometry with a per-vertex `part` attribute; ONE `MeshStandardMaterial` per dressed platypus (shared atlas
  `map` 1024² drawn once, `vertexColors`) patched with `onBeforeCompile` so a `uShow` (vec4 of bitmasks) hides
  parts by collapsing their vertices, plus `uTime` sway, `uSpin` (umbrella), `uSand` (hourglass), `uBlink`
  (alarm). Switching hats = changing a uniform. **1 call** (+1 shadow). A hair item sets `hatLift` (grass 0.022,
  tall grass 0.05, wig 0.04) and the hat parts are lifted in the shader by `uLift`.
- **Body shell** (shirts and the hourglass armor): ONE `SkinnedMesh` bound to `platypus.skeleton` (the instance's
  own skeleton, `bind(skeleton, identityMatrix)`), built from a lofted tube that follows the body's spine1 →
  chest span 7 mm outside the fur (weights spine1 / spine2 / chest; the suit's tails weight to tail1), with the
  print area on the DORSAL side (UV v along the body, u around; the print rectangle covers the back from the
  shoulders to the hips). Armor plates are extra rigid islands weighted 100 % to chest / tail1. Material:
  `MeshStandardMaterial({ map: shirtTex })`, `polygonOffset` −1. **1 call** (+1 shadow).
- **Feet** (sandals): 4 soles + straps, rigid-weighted to `FL_foot FR_foot HL_foot HR_foot`, one SkinnedMesh,
  **1 call**, no shadow.
- **Skin**: chained `onBeforeCompile` on the instance's own fur and leather materials (`platypus.meshes[0..1]`),
  the selfboss.js pattern: call the previous hook, then add uniforms `uSkin` (0 none, 1 green, 2 magma) and
  `uTime`, with a NEW `customProgramCacheKey` ("cosSkin1") so it compiles ONCE per instance at dress time and
  switching skins never recompiles. 0 extra calls. On the PLAYER's own platypus the patch is installed lazily, the
  first time a skin is equipped (or a remote body is dressed), never at boot: a player with no skin runs every
  level on exactly today's shaders (no new program, no compile hitch). Regression: `playtest-l17.cjs` and one level
  with the green skin on must look as before apart from the skin.
- **Aura**: a ground group (child of `platypus.group`, y +0.02) = clock disc (1 quad, shader) + rings (1 mesh) =
  **2 calls**, motes from the shared pool.

Totals with everything on: ≤ **2,600 tris and 5 calls** per fully dressed platypus (+2 shadow calls). The test
measures each item (A14) and fails above the per-item numbers below by more than 15 %.

### A4.5 Every item, concretely (sizes in metres in the head-bone / body frame; the platypus is ~1 m long)

Shared atlas `cosAtlas` (1024×1024 canvas, drawn once): straw weave, umbrella panel stripes, clock face, silk
sheen gradient, gold gradient, gem facets, brass, wood grain, leather, grass blade gradient, curl noise, the DJ
print, the suit print, the hourglass engraving, the shotgun picture (no text; text goes in the per-player shirt
texture). Colours are exact; builders may tune ±10 % lightness after looking at the screenshots.

| item | build | colours | tris | animation / particles |
|---|---|---|---|---|
| Beach Hat | lathe crown (r 0.052, h 0.04, 16 seg) + wide floppy brim (r 0.115, 24 seg, 2 rings, outer ring dips 0.012 at front/back) + band + a 5-petal flower on the left | straw #e8c872 with atlas weave, band #d94b3d, flower #fff4f0 / centre #ffcf33 | 420 | brim wobbles with speed (`uTime`, ±4° on the outer ring) |
| Umbrella Hat | headband torus (0.05) + pole (r 0.004, h 0.12) + canopy 8 panels (r 0.17, scalloped edge, 2 rings) + top knob | panels alternate #ff5a5a #ffe14d #4dc3ff #ffffff, pole #dddddd, knob #ff5a5a | 380 | canopy spins at 0.6 rad/s idle, 3 rad/s while moving (`uSpin`) |
| Alarm Hat | twin-bell alarm clock on a headband: body cylinder r 0.045 depth 0.03, white face (atlas clock), 2 brass bells (half-spheres r 0.018), hammer, 2 little feet; a red light on top | body #e2262e, bells/hammer #d4a73a, face #fffaf0 hands #222, light #ff2a2a emissive | 520 | light blinks 1 Hz (`uBlink`); `ring()`: bells shake 30 Hz ±0.004 for 1.2 s, light strobes 4 Hz (2 Hz with "reduce flashes") |
| Top Hat | crown cylinder r 0.042→0.046, h 0.11, brim r 0.075 curled up at the sides, band | silk #1b1b1f (atlas sheen), band #7a1020, buckle #d4a73a | 220 | none |
| Super Tall Top Hat | same as Top Hat, crown h **0.85** in 4 stacked segments, band at the bottom + a second band at 2/3 | as Top Hat, 2nd band #d4a73a | 290 | the 3 upper segments lean with speed and turn (`uTime`, a pivot bend up to 8°, spring 1.5 Hz) — a floppy giant hat |
| Sparkly Crown | 5-point gold band (r 0.047, h 0.035, points +0.025), 5 octahedron gems (one per point) + 5 small round gems on the band | gold #f5c542 → #b8860b atlas gradient, emissive 0.15; gems ruby #ff2d55, sapphire #2d7dff, emerald #2ddf6a, amethyst #b44dff, diamond #e8fbff, emissive 0.35 | 460 | gems twinkle (`uTime`, emissive pulse offset per gem); `fx.crownSpark` at a random point every 0.7 s |
| Hourglass Hat | small hourglass (2 glass cones r 0.03, h 0.06 total) between 2 brass discs + 3 brass rods, on a brass skullcap | brass #c9a227, glass #bfe9ff alpha 0.35, sand #ffd27a | 400 | sand drains top→bottom over 10 s (`uSand`), then the hourglass flips (0.4 s rotation about its x) |
| Grass Hair | 28 blades (each 4 tris, 0.06–0.10 tall) in a 0.08 tuft on top of the head | base #2f7d1f → tip #7bd65a (vertex colour) | 112 | blades sway (`uTime`, phase per blade), stronger while moving |
| Tall Grass Hair | 36 blades 0.16–0.28 tall + 3 tiny daisies | as Grass, daisies #ffffff / #ffd23f | 230 | stronger sway; tips droop with speed |
| Boomerang Wig (worn) | big curly wig: 9 squashed low-poly blobs (each 48 tris) around the crown + 2 side curls | #ffcf5a with #e0a83a curls (atlas curl noise) | 470 | bounces with steps (`uTime` + speed) |
| DJ Shirt (back print) | body shell (A4.4) | shirt #141414; print: a turntable (#2b2b2b / #e0e0e0), headphones, "DJ PLATY" in magenta #ff2bd6 + cyan #22e6ff with a glow | 480 | neon emissive pulses 2 Hz (`emissiveIntensity` uniform, no redraw) |
| Suit | body shell + tail flaps (2 islands weighted to tail1) | jacket #1d2433, lapels #121826, white shirt collar #f4f4f4 + red tie #c41e3a visible at the neck, 3 gold buttons #d4a73a | 560 | tails swing with the tail bones |
| Hourglass Armor | body shell in brass + 4 rigid plates (chest plate with an engraved hourglass, 2 pauldrons, a tail guard) | brass #b08d57, dark bronze #6e5530, glass inset #bfe9ff emissive 0.3 | 640 | the inset glows brighter for 0.3 s every 3 s |
| Hourglass Sandals | 4 soles (0.06×0.035, 6 tris + rim) + 2 straps each + a tiny hourglass buckle on the hind pair | leather #7a4b2a, straps #5a3519, buckle #c9a227 | 170 | none |
| Shotgun Shirt | body shell; per-player 512×256 texture: the cartoon shotgun (atlas) along the top third, then the 5 text lines (A4.1 `shotgunLines`), name line in bold orange #ff8c1a, others white with a black outline | shirt olive #4a5a2a | 480 | none |
| Custom Shirt | body shell; per-player 512×256 texture: the text auto-fitted (1–3 lines, word-wrapped, font 96→36 px, bold rounded sans, black text with a white outline on light colours, white with black outline on dark) | `SHIRT_COLORS[txc]` | 480 | the text POPS UP (STORY6: "the text pops up on your shirt"): when the text changes (put on in the inventory, or a remote player's new text arrives) the print scales 0.6 → 1.08 → 1 over 0.35 s (a `uPop` uniform on the shell's UVs, no redraw) with an `fx.sparkle` burst over the back |
| Green Platypus | skin `uSkin = 1`: fur #3fa34d (back) → belly #c9f2b0, bill #2b5e2f, spurs #a8ff9e; a soft green rim light | — | 0 | `fx.bubbles` (pooled, shared): 1 bubble every 0.3 s from the back, rises 0.6 m wobbling, pops; ×3 in water |
| Magma Platypus | skin `uSkin = 2`: basalt fur #2a1a14 with emissive cracks (kit3.js `GLSL_NOISE`, threshold band → #ff5a10 → #ffd040), cracks crawl slowly (`uTime`); bill charcoal #1a1110 with a glowing rim; feet glow | — | 0 | embers (`fx` sparks, orange, 1 every 0.25 s, rise 0.8 m); orange `fx.footDust` on each footstep |
| Interdimensional Aura | clock disc 2.2 m (shader: roman numeral ring from the atlas, minute hand 1 rev / 6 s, hour hand 1 rev / 72 s, a glowing hourglass glyph in the centre whose sand drains and flips every 8 s) + 3 blue rings (#4da6ff → #9fdcff, additive, thin ribbons r 0.75 / 0.95 / 1.15, tilted 12° / −18° / 25°, turning at 0.7 / −1.1 / 0.4 rad/s, bobbing ±0.05) | disc #7fe0ff on transparent, alpha 0.55, depthWrite off | 2 + 384 | 24 green motes #6dff8a (shared Points pool) spiral up from the rings and fade (1.4 s life) |

Crowd-LOD tokens (`cos.token`): shape 0 none, 1 beach, 2 umbrella, 3 alarm, 4 top hat, 5 tall hat, 6 crown,
7 hourglass; colour = the item's main colour; the token for hair (when no hat) is a green tuft (shape 1 recoloured).

### A4.6 The inventory screen (`src/invui.js` + main.js "wardrobe" mode)

- `#invBtn` "🎒 Inventory" (A13.1) opens it from the main screen; in the arena the 🎒 button opens it over the
  game (the player is disabled while it is open, the network keeps running).
- **Layout.** Desktop / landscape: left 45 % = the 3D preview, right 55 % = slot tabs + item grid. Phone
  portrait: preview top 38 %, a bottom sheet with tabs + grid (scrolls inside). Tabs: Hats, Hair, Shirts, Body,
  Feet, Aura, Wig, **Moves** (A7.2), and a ⚙ Settings tab (A9 settings, also reachable in the arena).
- **3D preview** (menu only): main.js `mode = "wardrobe"` renders a tiny scene: the player's own `platypus`
  instance (dressed with the live look) standing on one cushion (`createCushionField` is too big: a single
  shared cushion mesh from `cushions.js`'s geometry or a simple lathe pillow made in invui's helper module, NOT a
  new cushions.js export), warm key light, the menu background colour, camera at 1.6 m orbiting slowly; drag
  (mouse / finger) turns it; idle animation `celebrate()` once when an item is equipped. ≤ 12 calls. Inside the
  arena the preview is the world itself: the camera swings to a 3/4 front view of you while the panel is open.
- **Item cards** (≥ 72×88 px, the `cos.icon` canvas + name): owned → tap/click equips (tap again = take off);
  equipped → green ring + ✓; NEW → pink dot (cleared when the card is seen on screen for 1 s); locked → greyed
  with a lock and the hint "Beat Level 6" (level 17.5: "Find Level 16's secret ending"). Keyboard: arrows move,
  Enter/Space equips, Tab / Shift+Tab across tabs, Esc closes. Every equip is saved at once (`durable`).
- **Custom shirt editor** (shown under the grid when `custom` is selected): a text input (maxlength 40), 6 colour
  swatches, a live 2D preview of the print (the same draw function as the 3D texture), a "Put it on" button.
  `checkShirt` (A9) runs on every keystroke; when it fails the button is disabled and a friendly line says why:
  "That word isn't allowed on shirts." / "No phone numbers, emails or addresses on shirts — keep yourself safe!".
  An empty text shows "Type something!".
- **Empty state** (only Level 1 beaten): every card locked; a banner "Beat Level 2 to get your first hat!"; the
  Moves tab shows Sting and Pulse.
- First open sets `cos.ui |= 1` (the #invBtn NEW dot goes) and shows one tip: "Tap something you earned to wear
  it. Everyone in the ARENA can see what you wear!" (or, before Level 2, "…what you wear in the levels!").

## A5. Shirt text and name rules (summary; the filter itself is A9)

- The shotgun shirt's name line is the wearer's display name as the VIEWER validated it (A8.5); a viewer never
  draws free text from the network on it except that validated name.
- The custom shirt's text travels in state (`cos.tx`, ≤ 40). The SENDER checks it with `checkShirt` before
  saving; EVERY RECEIVER checks it again (`checkShirt`); failing → the shirt is drawn blank (plain colour).
  A blocked or muted wearer's custom text is drawn blank for that viewer; with the viewer's "hide bad words" on,
  curses are masked with ★ (`maskCurses`). Text textures are cached per (pid, text, colour, mask) in an LRU of 10.

## A6. The arena level (`src/levels/arena.js`) and world (`src/arena-world.js`)

`arena.js` exports `meta = { id: 200, title: "THE ARENA", kicker: "ONLINE" }` and `createLevel(ctx)` with the
level contract (`build, enter, start, update, exit, onAction, onJump, onLand, onTap, onPointerMove, skipTo, win,
state, STEPS`). `win()` is a no-op. `STEPS = ["connect", "play", "practice", "build", "offline"]` (test hooks).

**World** `createArenaWorld(ctx)` (shared key `"arenaWorld"`) → `{ group, heightAt, waterAt, colliders, confine,
camBounds, env, onFootstep, fallOff: true, maxStep: 0.45, killY: -6, onFall, carryAt, spawnPads, throne, pool,
dummies, setBossName(name), PROTECT }`. `heightAt` = max(cushion height, `pieces.heightAt`) (A11.4); `carryAt`
delegates to the movers; `onFall` → respawn at your checkpoint flag or a pad, no heart lost ("Whoops!").
Layout and looks: Part B1. Budget: ≤ 14 calls, ≤ 35k tris for the fixed world (the pieces are A11).

**Beats.**
1. `connect`: title card ("ONLINE" / "THE ARENA", 1.6 s) runs while the socket connects; the player is already
   on a pad and can walk. The card "Finding the Arena…" (A13.3) shows only if not connected after 1.5 s.
2. `play`: connected. Objective lines and hints (Part B2). `update` runs, in order: `net.update`, remote sampling
   + LOD (A10), combat (A7), wig (A7.4), build (A11), boss / perms (A8.7), arena seconds (A8.8), name tags
   (A13.2), cosmetics update, then `net.sendMove`.
3. `practice`: the connection failed and the player chose "Practise alone": the same world from the cached map
   (A11.3), the three training dummies, no remote players, no build, no fly. A pill "PRACTICE (offline)" and a
   "Try online again" button.
4. `build`: build mode open (A11.5) — a sub-state of `play`.
5. `offline`: the failure card (A13.3).

**Health and knock-outs.** `ctx.health.enable({ max: 5 (6 with Level 9 beaten: leaf armor), hearts: true,
respawn: false, onDeath })`. Damage is only ever applied by THIS client to ITSELF (A7.3). KO:
`platypus.collapse("fall")`, 0.7 s later a fluff poof (`fx.confetti` white + `fx.zzz` stars) and the body hides;
after 3 s respawn at the pad farthest from the attacker with 2 s of invulnerability (the model blinks at 8 Hz, or
fades with "reduce flashes"); hearts refill. Spawn pads (r 3) are SAFE: no damage taken or dealt there (a soft
blue ring shows it). Falling off / lava = respawn, no KO counted. KOs per session are shown in the player list
("bonks"), never saved, never on a leaderboard.

**Camera** as in levels. Build mode: the camera rises to `wantDist 14, pitch 0.9` (smooth), orbit still works.
Wardrobe open in the arena: `ctx.takeCamera()` 3/4 front view, released on close.

**Training dummies** (south corner, `createDummy` × 3, local only): every move works on them exactly as on
players (same range / cone code, damage shown as a wobble + `fx.hitBurst`); they reset after 5 s.
They are the "what do I do when nobody is here" answer.

## A7. PvP combat, the moves, the wig

### A7.1 The fixed attacks (their own round buttons, unlocked by levels beaten)

| id | name | unlock | input | effect on the victim | cooldown |
|---|---|---|---|---|---|
| `sting` | Ankle Sting | L1 | J / left mouse / Sting | range 1.3 m, front 140°, 1 heart, venom: speed ×0.65 for 1.5 s (green tint) | 0.45 s |
| `pulse` | Electro Pulse | L1 | K / right mouse / Pulse | only while YOU stand in the Splash Pool: every other player in the pool within 7 m: 1 heart + stunned 0.8 s (blue jitter, can't move) | 2.5 s |
| `slap` | Tail Slap | L5 | L / Slap | 1.6 m all around, 1 heart, knock-back 5 m/s, knocked down 0.5 s | 0.8 s |
| `potion` | Plush Potion | L6 | hold Q / Potion (drag or cursor aims) | arc 2–11 m, splash r 1.8: victims become a small plush toy for 3 s (speed ×0.5, can't attack, squeaky steps) — no damage | 8 s, 2 charges |
| `scream` | Scream | L8 | R / Scream (ONE tap) | ring grows to r 6 at 12 m/s; a victim more than 0.35 m in the air when the ring passes dodges it; 1 heart + knock-back 6 m/s | 6 s |
| `blaster` | Foam Blaster | L10 | F / Fire | 3 shots/s, 14 m, aim-assist cone 0.2 rad; ½ heart; foam splat; 12 shots then a 2.5 s refill | — |
| `wig` | Boomerang Wig | wig worn (or caught) | G / Wig button | A7.4 | 2.5 s |

`ctx.abilities` provides potion / scream / shoot exactly as in levels (`enable`, `onThrow`, `onRelease`,
`onFire`, aiming); `abilities.buttons({ sting, zap: pulse, slap, jump, down })` shows the round buttons for what
is unlocked. Melee follows the level17.js `attack(kind)` pattern (face the nearest target in the cone, play
`sting()` / `tailSlap()` / `zap()`, `player.lock`, resolve at the model's hit time).

### A7.2 Moves: 4 slots (keys 1–4 / the trick buttons, `ui.setTricks(list, { layout: "right" })`)

Chosen in the inventory's **Moves** tab (`cos.mv`); default = the first four unlocked in table order. The data
table lives in `src/arena-moves.js` (pure; read by invui and the arena).

| id | name | unlock | effect | cooldown |
|---|---|---|---|---|
| `flip` | Backflip Dodge | L2 | backflip 2 m back, invulnerable 0.4 s | 3 s |
| `sense` | Electro-Sense | L3 | `fx.senseRing` + pings toward the 2 nearest players for 4 s; shows vanished / sneaking players | 10 s |
| `roll` | Roll Dash | L4 | 3 m dash forward, invulnerable 0.3 s | 3 s |
| `ring` | Alarm! | alarm hat worn | the hat rings (`handle.ring()` + alarm sound); players within 5 m hop in surprise (no damage) | 6 s |
| `heal` | Living Potion Sip | L11 | +2 hearts, `fx.hearts` | 20 s |
| `laser` | Laser Eyes | L13 | 0.4 s red telegraph line, then a 9 m beam at head height (0.3 m): 1 heart; jump over it | 5 s |
| `sprint` | Tag Sprint | L14 | speed ×1.5 for 2.5 s, dust trail | 8 s |
| `rocket` | Rocket Hop | L15 | leap to a ring 5 m ahead (0.6 s arc), landing slam r 2: 1 heart | 7 s |
| `magnet` | Magnet | L15 | players within 5 m are pulled 2 m toward you (applied by the victim as a knock toward you) | 10 s |
| `vanish` | Shh! Vanish | L16 | invisible 3 s (others see a faint shimmer within 3 m; name tag hidden; attacking ends it) | 15 s |
| `rewind` | Rewind | L17 | back to where you were 3 s ago; hearts lost in those 3 s come back; clock-ring flash | 20 s |

Passive (no slot): **Sneak** (L7: hold Shift / C / Sneak while not flying: speed ×0.6, name tag hidden beyond 6 m,
fully hidden inside Tall Grass pieces), **Leaf Armor** (L9: 6 hearts), **Wind Glide** (L12: hold Space / Jump while
falling: fall speed capped at 1.5 m/s, steerable, the level 12 `flightPose` tilt).

### A7.3 Hit authority: the VICTIM decides (trust-the-client, validated)

- The attacker's client plays its swing at once and, at the model's hit time, picks victims (cone / radius / ray,
  from its own interpolated view) and publishes ONE event `{ k: "hit", s, a: moveId, to: [pid…≤8], p: [x, z],
  d: [dx, dz] }` (A8.4). It shows a small "tap" spark on each target but NEVER changes their hearts.
- A victim's client accepts the hit only if ALL hold: the event is new (A8.4 dedupe); the attacker is live; the
  move is unlocked by the attacker's claimed `bt` (or worn item for `wig` / `ring`); the time since the last
  accepted hit of that move from that attacker is ≥ 0.8 × its cooldown; the victim is not invulnerable, not on a
  safe pad, not KO'd; the distance from the event's `p` to the victim's OWN current position ≤ the move's range
  + 1.2 m + 2.4 m (lag allowance 0.3 s × 8 m/s); for `pulse` the victim is in the pool; for `scream` the victim
  was grounded when the ring's front passed (simulated locally from the event's arrival).
- Accepted → the victim applies damage / knock-back / status to itself, flinches, plays the hit sound, and
  publishes `{ k: "ow", s, by: attackerPid, a }` with its new `hp`. At 0 hearts → `{ k: "ko", s, by }`. Everyone
  shows the KO poof and a kill-feed line "PIP bonked BOB!" (A13.6). The attacker sees the damage when the `ow`
  arrives (100–500 ms later). This is fair under lag, and nobody can hurt you more than your own game allows.
- Blaster: the shooter publishes `{ k: "shot", s, o: [x, y, z], d: [dx, dz], to: pid | "" }`; everybody draws the
  tracer + foam splat; the named victim validates (distance from the ray to its own position ≤ 0.8 m + lag).
- Visual-only events `{ k: "fx", s, a }` (a trick, alarm ring, scream ring, laser telegraph, rocket ring, bell
  ring) let others SEE moves that are not hits.
- Abuse limits on the victim's side: at most 6 accepted hits per second from everyone together; an attacker whose
  claims fail validation 10 times in 30 s is ignored for combat for 60 s on that victim's client (silently).
- Blocking a player does NOT stop combat with them (safe pads do). It hides their chat, bubbles, shirt text and
  scares (A13.5).

### A7.4 The Boomerang Wig (owner-authoritative)

- **Throw** (G / Wig button; wig on your head; 2.5 s cooldown): publish `{ k: "wig", s, of: ownerPid, p: [x, y, z],
  v: [dx, dz] }`. EVERY client simulates the same path from the moment the event arrives: outward 9 m along `v`
  in 0.55 s (ease-out), curving 1.6 m to the thrower's right, then home toward the thrower's CURRENT position
  (each client uses its own latest view of the thrower) at 14 m/s, spinning 12 rad/s about Y with a little dust
  trail. Max flight 3 s, then it poofs back onto the head. While it flies, `handle.wigOff(true)` shows the hair.
- **Hits**: the wig hits a player it passes within 0.7 m of (not the thrower): the VICTIM's client detects it in
  its own simulation and applies 1 heart + knock-back 4 m/s (A7.3 rules with `a: "wig"`; the range check is
  against its own simulated wig). One hit per victim per throw.
- **Catch**: while a wig is flying within 1.3 m of you (and it is not yours), a big **CATCH!** prompt appears
  (E / tap the prompt / the action button). Pressing it publishes `{ k: "catch", s, of: ownerPid, w: throwSeq }`.
  The OWNER's client judges: the first claim it receives for that throw, while the wig has not yet arrived home
  on the owner's screen, wins. The owner publishes the persistent field `wig: { by: pid, until: now + 30000 }`
  (its own clock) and later `wig: null`. Everybody renders the wig on the catcher's head from that field; the
  catcher plays a 0.3 s "grab" pose at once and sees "Got it!" when the owner's state confirms (or "Missed!" if
  the owner's state does not name them within 1 s). Late joiners see it from the owner's cached state.
- **A caught wig** can be thrown by its catcher (same button; the event carries `of: ownerPid`; it flies back to
  the catcher). The owner's client takes it back (publishes `wig: null`; the wig poofs from the catcher onto the
  owner) when 30 s pass, the catcher is KO'd, or the catcher leaves / goes silent > 8 s.
- The owner's Wig button shows "Taken by BOB — back in 24 s". If the owner leaves, the wig simply poofs.
- Wig props are pooled (≤ 8, `cos.wigProp()`).

## A8. The network layer (`src/arena-net.js`, `src/arena-config.js`)

### A8.1 Config

```js
// src/arena-config.js
export const ARENA_ON = true;                         // the kill switch (lead only)
export const ARENA_RELAY = "wss://relay.platyfy.com";
export const ROOM_PREFIX = "platypus-arena-";         // rooms platypus-arena-1, -2
export const SOFT_CAP = 6, MAX_ROOMS = 2;             // A0: raise SOFT_CAP to 8 only after the measurement gate
export const FRAME_BUDGET = 150;                      // relayed frames/s for ONE room, moves + state together (A8.3)
export const MAP_NS = "arena-v1";                     // A11.3 kv keys
export const ARENA_EPOCH = Date.UTC(2026, 11, 1);     // nobody's arena seconds can exceed (now - epoch) / 1000
```
Test overrides (A14) are accepted only on `localhost` / `127.0.0.1` hosts, except `room` and `mapNs`, which are
accepted anywhere but ONLY when they match `/^probe-[a-z0-9]{4,12}$/` (rooms) / `/^arenat-[a-z0-9]{4,12}$/`
(map ns) — so the live two-browser test can run without touching the real rooms or the real map.

### A8.2 API

```js
export function createArenaNet({ url, prefix, softCap, maxRooms, room /* forced test room */,
                                 name, pid, getState /* () -> full state object */,
                                 WebSocket: WS = globalThis.WebSocket, now = () => performance.now() }) -> net
net.connect() -> Promise<{ ok: true, room, roomNo } | { ok: false, reason: "off"|"offline"|"full"|"timeout"|"closed"|"dupe" }>
net.close(why)                 // closes 1000; sends nothing else
net.status                     // "idle" | "connecting" | "online" | "reconnecting" | "failed"
net.room, net.roomNo, net.myId // relay id (changes on every reconnect)
net.peers                      // Map relayId -> peer (A8.5)
net.sendMove(x, y, z, yaw, anim) -> bool   // the governor (A8.3) decides; true when a frame went out
net.event(ev) -> seq           // appends { s: seq, ...ev } to the ring and schedules a state flush (A8.4)
net.dirty()                    // something in getState() changed (look, hp, perms, wig…): flush soon
net.chat(text) -> { ok: true } | { ok: false, reason: "slow" | "hate" | "personal" | "empty" | "off" }
net.update(dt)                 // flushes, keepalive, liveness, reconnect, governor
net.sample(peer, out) -> bool  // interpolated { x, y, z, yaw, anim, vx, vz } at (now - delay) into `out` (no alloc)
net.leader() -> { pid, relayId, me } | null      // the arena boss (A8.7)
net.on(type, fn)   // "status"(s) "welcome"() "peer"(peer) "leave"(peer, why) "state"(peer, prev) "event"(peer, ev)
                   // "chat"({ peer | null, me, name, text }) "boss"(cur, prev) "move"(peer)
net.stats          // { hz, sent, recv, sentPerS, recvPerS, lagMs, roomsTried }
```
Everything resolves; nothing throws into the level. Every handler is wrapped in try/catch (a bad peer state can
never crash the arena). Every incoming frame is size-checked (≤ 9000 chars) and JSON-parsed in try/catch.
`arena-net.js` has NO three.js and NO DOM import, so it runs in node 22 (global WebSocket) for the unit and live
tests.

### A8.3 Connection, rooms, positions

- **Join**: open the socket (8 s timeout); send `{ t: "join", place: ROOM_PREFIX + n, name, avatar: { v: 1, pid },
  state: getState() }`. NEVER a `token`. On `welcome`: if `peers.length >= SOFT_CAP` (and no forced room), close
  and try `n + 1`; on `full` try `n + 1`; after `MAX_ROOMS` → `{ ok: false, reason: "full" }`.
- **Overshoot** (two players join at the same moment and both see 5 peers): every client counts the live players
  in `order`; a client whose own position in `order` is ≥ `SOFT_CAP` (it joined last) moves itself to the next room
  within 2 s (a small banner "Moving you to Arena 2…", same reconnect path, nothing lost); in the last room it stays
  and the governor simply tightens. So a room settles at ≤ 6 without anyone being told "full" by mistake.
- **Another tab** (`"dupe"`) is detected LOCALLY, never over the network: before connecting, the arena takes a
  `BroadcastChannel("platypus-arena")` / `localStorage` heartbeat lock (key `platypus.arena.lock`, refreshed every
  2 s, stale after 6 s). Another live tab holding it → the dupe card. A peer in the room that merely CLAIMS our pid
  is NOT a reason to refuse: anyone can copy a pid out of the state blob, and refusing would let a stranger lock a
  player out of the arena (see A8.5 for how duplicate pids are treated).
- **Ping**: answer every `{ t: "ping" }` with `{ t: "pong" }` at once. Never send an unknown `t`, never `build`,
  never `name`, never a second `join` on one socket.
- **Moves**: a frame goes out only when the position moved > 0.03 m, the yaw turned > 0.03 rad, or `anim`
  changed since the last sent frame, AND at least `1 / hz` s passed (an `anim` change may go 50 ms early so
  one-shots are not late). Standing still sends nothing (liveness comes from the state keepalive).
  `N` = live players in the room including me.
  **The frame budget (binding).** Each client may send at most `R = clamp(FRAME_BUDGET / (N × (N − 1)), 2, 14)`
  frames per second IN TOTAL (moves + state), as a token bucket (rate `R`, burst 3). State flushes that carry
  events go first; moves use what is left, at most 10 Hz. Resulting move rates (state ≈ 1/s average): N = 2 → 10 Hz,
  3 → 10, 4 → ~10, 5 → 6, 6 → 4 (R = 5, room total 150 frames/s); 7 → 2.6, 8 → 1.7 (overshoot only — that is why
  the cap is 6). There is NO fixed floor that can push the room over the budget: the old formula's floor of 3 Hz
  gave 12 players 396 move frames/s.
  **Back-pressure** (the budget is shared with the other arena room and every OofWorld room on the same Durable
  Object, which a client cannot see): if for 5 s the median move inter-arrival of most peers is over 2.5× what
  their rate implies, or a `state` keepalive arrives > 2 s late, `R` halves (min 1.5) for 20 s. While back-pressure
  is active a NEW joiner who sees it in its first 10 s does not stay: it shows "The Arena is busy" (the full card)
  instead of making it worse. Positions are rounded to 2 decimals, yaw to 3.
- **`anim`** (7 chars, ≤ 16 allowed): `L A S T F V V`
  `L` locomotion: `i` idle, `w` walk, `r` run, `j` jump, `f` fall, `s` swim, `d` dive, `g` glide, `y` fly,
  `k` KO / hidden, `x` sneak, `p` plush, `z` stunned, `t` typing; `A` one-shot: `-` none, `S` sting, `Z` zap,
  `L` slap, `C` scream, `P` potion throw, `B` blaster, `W` wig throw, `F` flip, `R` roll, `H` heal, `E` laser,
  `K` rocket, `M` magnet, `V` vanish, `T` rewind, `A` alarm, `G` grab / catch, `Q` cheer; `S` one-shot seq
  (base36, wraps; the receiver plays the one-shot when it changes); `T` reserved `0`; `F` flags (base32 bits:
  1 invulnerable, 2 invisible, 4 on a safe pad, 8 holding a caught wig, 16 in water); `VV` speed × 10 (base36).
  Unknown characters → idle.
- **Interpolation**: a preallocated ring of 10 snapshots per peer (receive time, pos, yaw, anim). Render time =
  now − `delay`, `delay = clamp(2.2 / hz, 0.15, 0.45)` s. Linear position, shortest-arc yaw. Past the newest
  snapshot: extrapolate with the last velocity for ≤ 0.25 s, then hold. A jump > 6 m between snapshots (respawn,
  rewind) snaps.
- **Liveness**: no frame from a peer for 8 s → `live = false` (fades out over 0.5 s, tag "…", not targetable, not
  counted in `N` or for the boss); after 25 s without a frame, or on `bye`, it is removed. A second relay id with
  the same `pid` replaces the older one only if the older one has been silent ≥ 3 s (a reconnecting ghost: its
  socket is dead, `bye` comes 50–70 s late). If BOTH are live, both stay and both are drawn; the LATER one in join
  order is marked `dupPid` and gets nothing that is keyed by pid (boss, build / fly permission, wig ownership claims)
  until one is gone — so copying someone's pid out of the state blob never steals their powers or dethrones them.
  (Integrator 2026-12-04: was "both marked"; a verifier showed a copier could dethrone the boss that way.)
- **Reconnect**: on an unexpected close: `reconnecting`, backoff 1, 2, 4, 8, 15, 15 s (≈ 45 s), rejoining the SAME
  room number first; on success the full state is resent and the event ring restarts (new relay id). The local
  game keeps running; remote players freeze and fade; a banner says "Connection lost — reconnecting…". After the
  last try → `failed` (A13.3). Close 1013 tries the next room once; close 1008 goes straight to the failure card.

### A8.4 The state blob (every frame is the FULL state; it replaces the relay's cached copy)

```js
state = {
  v: 1,
  pid: "1f3a…",          // 12 hex, stable public id (A12). The relay id is NOT an identity.
  n: "Pippa99",          // display name (passes checkName before it is ever sent)
  score: 123456,         // arena seconds (int). The relay's own leader rule reads this same field.
  bt: "11111111111111111",  // levels beaten (save p.bt, ≤ 17 chars): ability unlocks + validation
  sec: 1,                // 1 = has Level 16's secret ending (the aura)
  cos: { h, r, s, k, f, a, w, tx, c },   // hat hair shirt skin feet aura held (item ids), tx ≤ 40, c colour 0..5
  mv: ["flip", "sense", "roll", "heal"],
  hp: 10,                // half-hearts 0..12
  ko: 0, fly: 0, ty: 0,  // knocked out / flying / chat box open
  wig: null,             // A7.4: { by: pid, until } while my wig is with someone else
  boss: null,            // only while I am the boss: { b: [pid…≤12], f: [pid…≤12], js: lastScareMs }
  ev: [ … ≤ 12 … ]       // the event ring, newest last; each { s, k, … } (A7.3, A7.4, A8.7, A11.6)
}
```
- **Size**: the sender keeps `JSON.stringify(state).length ≤ 3,800` chars (A0: the live worker counts a frame over
  8,192 as a BAD frame toward the kick, and the source's other transport cuts at 4,096). It drops the oldest
  combat / fx events first, `ed` events last. Typical frames are ≤ 1,500 chars; the unit test measures a worst
  case (boss with 12 + 12 perms, a 40-char shirt, 12 events) and fails above 3,800. Receivers ignore frames over
  9,000 chars. Downstream for a phone in a full room ≈ 5 peers × ~1 state/s × 1.5 KB ≈ 8 KB/s plus moves.
- **When**: on `net.dirty()` / `net.event()`, flushed at most every 250 ms (events coalesce into one frame) AND
  only when the A8.3 token bucket has a token, plus a keepalive every 3 s (every 10 s when alone).
- **Gaps**: when a peer's `s` jumps past what its ring still holds (frames were skipped by the bucket or arrived
  coalesced), the lost combat / fx events are simply gone (they were momentary), but a possibly lost `ed` means the
  map may be stale: the receiver re-reads the sectors from kv 6 s later (after the editor's save, A11.3), at most
  once per 30 s. Builders are limited to 2 placements / s so a 12-event ring at ≥ 1 state/s normally holds them.
- **Dedupe**: per relay id the receiver keeps the highest `s` processed. The FIRST state it sees from a peer (the
  welcome's cached state, or the first state after a peer joins) only sets that mark to the ring's max and
  applies NO hits, scares, catches or fx — only edit events (`ed`, idempotent, A11.6) and the persistent fields
  (`wig`, `boss`, `cos`, `hp`, `ko`, `fly`). Old fights and jumpscares never replay.
- **Validation on receipt**: every field type-checked and clamped (`hp` 0..12; strings cut; arrays capped;
  unknown item ids dropped via `wireToLook`; `bt` `/^[01]{0,17}$/`; `score` int ≥ 0, ≤ (now − ARENA_EPOCH)/1000
  + 2 days). **Wrong device clocks are common on children's devices**: a receiver whose own `Date.now()` is before
  `ARENA_EPOCH` + 1 day skips the score cap entirely (otherwise a tablet set to 2025 would clamp everyone to 0 and
  see a random boss), and NO map rule uses the local clock (A11.2).

### A8.5 Peers and identity

`peer = { id, pid, name, order, live, lastHeard, state, look, score, hp, ko, flying, boss, flags, muted, blocked,
snaps, lastSeq, cheat }`.
- `name` = `checkName(state.n).ok` ? that : `"Platypus " + pid.slice(0, 4).toUpperCase()`. The relay record's
  `name` is NEVER displayed (the live relay does not clean it).
- `order`: the welcome's `peers` in their given order, then each new `peer` appended — the relay's join order. I
  am placed after the welcome's peers. The boss tie rule needs it.
- `muted` / `blocked` from `cos.mute` / `cos.blk` by pid.
- **Chat attribution**: a relay `chat` frame carries `{ id, name, text }`; the arena IGNORES its `name` (the live
  relay does not clean join names) and shows the line under the peer's validated `name` found by `id`. A chat line
  from an `id` whose first valid state has not arrived yet (no pid, so mute / block cannot be checked) is held for
  up to 2 s, then dropped — never shown unattributed.
- **Accepted trust-the-client risks** (documented, not fixable without a relay redeploy): a modified client can claim
  any pid, name, score, `bt` or look; it can write the kv map directly with the public platyfy-online token. The
  mitigations are: receivers validate everything, `dupPid` (A8.3), the score-jump rule (A8.7), the edit rules
  (A11.6) and the map vandalism guard (A11.3).

### A8.6 Being a good neighbour (the quota and the shared relay)

- Idle: no input for 3 minutes → a card "Still playing? [Yes!]"; 30 s more → leave the arena with the main-screen
  note "You left the Arena because you were away. Come back any time!".
- Hidden tab for 60 s → disconnect cleanly; coming back shows "You left the Arena while the game was hidden.
  [Go back in]".
- Alone in a room: no move frames (hz 0), keepalive every 10 s.
- Expected load: a full room of 6 ≈ 6 × 5 = 30 incoming frames/s ≈ 1.5 request-equivalents/s (≈ 5.4k per busy
  hour, A0) and ≤ 150 relayed frames/s; two full rooms double it on the same Durable Object. HTTP: a map load is 8
  kv GETs (16 the first time: search + fetch), a save 4–6 calls per dirty sector, the boss's catch-up 8 GETs per
  180 s. The lead watches it after release; `ARENA_ON = false` is the brake. A heavy arena also slows saves and
  leaderboards for every platyfy game (same Durable Object), which is one more reason the budget is binding.

### A8.7 The arena boss, permissions, fly, jumpscares

- **Boss rule** (every client computes the same answer): among the LIVE peers plus me, the highest `score`; ties
  → earliest in `order`; peers flagged `cheat` are skipped. **Hysteresis** (integrator 2026-12-04, stops the crown
  flickering between two close totals): a player whose own last state CLAIMS the crown (`state.boss` set) keeps it
  while its score is within `BOSS_MARGIN` = 10 s of the top; with several claimants the highest (then earliest)
  wins. It is computed only from the shared states, so late joiners agree. This is the relay's own `leaderOf` (strict `>` in join
  order) restricted to live players. The arena never sends relay `build`, so the relay's leader is not used.
- **Score plausibility**: `score` is clamped as in A8.4. A connection whose score rises by more than (the receiver's
  wall time between the two states + 30) between two of its consecutive states is flagged `cheat` for the session
  (every client present sees the same two states, so they agree). The sender never lets its own `score` jump: a
  cloud-save merge that raises `cos.at` during an arena session is NOT added to `score` until the next arena visit.
  A cheater who JOINS with a huge score is not caught by this (the documented trust-the-client risk; the boss's
  powers are bounded by the build rate limits, the protected zones and the vandalism guard).
- **Authority is per CONNECTION, not per pid.** The boss is a peer object (a relay id), found by the rule above.
  Edits, permission lists and jumpscares are honoured from the peer that IS the boss connection, never from "any
  connection whose state says the boss's pid". A `dupPid` peer (A8.3) is never boss and never in a permission list.
- **Boss change** (`net.on("boss")`): banner "👑 PIPPA99 is the ARENA BOSS!" + a chat system line; the throne
  banner shows the name (`world.setBossName`, one canvas redraw per change). The boss wears a floating gold crown
  token 0.35 m above the head (A10) and has a gold name tag.
- **Permissions** live ONLY in the current boss's own state: `boss.b` (may build / delete), `boss.f` (may fly),
  ≤ 12 pids each. The boss changes them in the boss panel (A13.5) or on a player card. A client honours an edit
  from pid X only if X is the boss or X ∈ `boss.b`; a client lets ITSELF fly only if it is the boss or ∈ `boss.f`.
  When the boss changes, the new boss's lists apply (empty for someone who just became boss). Losing fly while
  airborne = glide down gently; losing build closes build mode with "The new boss hasn't given you building yet."
  Others' powers are visible as 🔨 / 🕊 marks on their tags.
- **Jumpscares** (boss only): the boss panel lists the players (not the boss), each with a checkbox, plus
  "Everyone", and 4 scare buttons (A13.7). Pressing one publishes `{ k: "js", s, to: [pid…], kind: 0..3 }` and sets
  `boss.js = now`; the boss's client refuses another within 60 s (the buttons show the countdown). A victim's
  client shows it only if: the sender is the current boss; the victim is in `to`; the victim's jumpscares setting
  is ON; the victim has not blocked the boss; nothing scared this victim in the last 60 s; the victim has been in
  the room for at least 60 s (a child's first minute in the arena is never a scare); the victim's tab is visible
  and no card / panel / chat box is open (a scare that cannot be shown right now is dropped, never queued); and the
  victim is not KO'd. Otherwise nothing happens (the boss is not told). The scare sound is played through the sfx
  bus at a fixed level (never louder than the scream), and with "reduce flashes" the art fades in without a flash.
  "Everyone" expands to the pids present when the button is pressed (≤ 12), never to future joiners.
- **Flying** (V / 🕊 toggles; boss or permitted): `player.gravity = 0`; vertical speed from `ctx.input.held("jump")`
  (+5 m/s) / `held("down")` (−5 m/s); horizontal as walking ×1.3; ceiling y 30; the level 12 glide pose and wind
  streaks; `onAction("jump")` returns true while flying. Toggling off = glide down. Others see `fly: 1` + anim
  `y`. Flying players can still be hit. **Touch**: while flying, the round Jump button reads "Up" and the Down
  button is ALWAYS shown and reads "Down" (even for a player who has not unlocked Sneak, L7) via
  `abilities.buttons({ …, down: true })`; the 🕊 button toggles flying. A flying player cannot hover over a spawn pad
  or the throne lower than 3 m (no camping on safe zones from above), and the ceiling is y 30.

### A8.8 Arena seconds (`cos.at`)

+1 per real second while: connected (`online`), at least one OTHER live peer in the room, and this player gave
input in the last 60 s. Counted with `performance.now()` deltas. Saved every 30 s (non-durable) and durably on
leaving. Shown in the player list as "2 h 13 min". The state `score` = the saved total + the unsaved part.

## A9. Text filters (`src/textfilter.js`, pure; uses names.js `forms` / `fold` / `isRude`)

```js
export function checkShirt(raw) -> { ok: true, text } | { ok: false, reason: "empty" | "long" | "hate" | "personal" }
export function checkChat(raw)  -> { ok: true, text } | { ok: false, reason: "empty" | "hate" | "personal" }
export function maskCurses(text) -> text            // curses → ★★★ (per word / glued run, isRude-based)
export function looksPersonal(text) -> bool
export function isPlainCurse(word) -> bool
export function cleanRemoteText(text, kind /* "chat" | "shirt" */, hideCurse) -> string | null   // null = hide
```
- **The rule**: a word (or glued run) that names.js `isRude` flags is a **plain curse** when its folded form is on
  a short explicit list (ROT13 in source like names.js: the f-word, the s-word, "damn", "hell", "crap", "ass" /
  "arse", "bitch", "bastard", "piss", "bloody", "bugger", "wtf", "stfu", "omfg" and their -ing / -er / -ed / -s /
  -y forms); **everything else `isRude` flags is "hate"** (slurs, sexual terms, Nazi terms, self-harm,
  impersonating staff). No second word list to maintain: names.js stays the one list.
- **Personal info** (`looksPersonal`): 7+ digits after removing spaces / dots / dashes / brackets (phones);
  `\S+@\S+\.\w{2,}` or "at … dot …" spelled out (emails); a number followed within 3 words by a street word
  (street, st, road, rd, avenue, ave, lane, ln, drive, dr, way, court, ct, boulevard, blvd, close, crescent,
  calle, rue, strasse) (addresses); `https?://`, `www.`, `\w+\.(com|net|org|io|gg|tv|me|co|uk|xyz)\b` (links);
  "my address", "i live at", "my number", "snap me", "add me on" (moving kids elsewhere).
- **Shirts**: curses allowed; hate / personal blocked (A4.6 messages). Receivers re-check (A5). "Hide bad words"
  masks curses with ★.
- **Chat**: checked BEFORE sending: hate / personal → not sent; a kind hint in the chat box ("That word isn't
  allowed here." / "Never share phone numbers, addresses or emails online!"). Plain curses are sent (the relay's
  filter masks most) and every RECEIVER masks them with `maskCurses` (the relay misses glued words). Received chat
  that fails hate / personal becomes "(message hidden)". ≤ 140 chars; client rate limit 4 per 5 s ("Slow down!
  You can chat again in 3 s").
- `tools/textfilter-unit.cjs`: 150+ cases — curses pass on shirts and are masked in chat; every banned non-curse
  stem is blocked on shirts; glued, leet, spaced, repeated-letter forms; Scunthorpe words pass; 20 phone formats,
  emails, spelled-out emails, addresses in 4 languages, URLs; ordinary kid sentences ("my dad is at work",
  "I have 3 cats", "level 17 is hard", "lol 1234", "gg ez") pass.

## A10. Remote players (`src/arena-remote.js`)

### A10.1 LOD and bodies

- A pool of **5 full bodies** (`createPlatypus(THREE)` each, built once and kept in `ctx.shared("arenaBodies")`),
  dressed with `cos.dress(body, look, { shadows: false })` (fur casts a shadow only for the 2 nearest), driven
  like selfboss.js `mkSelf()`: `anim = { speed, maxSpeed, grounded, vy, turn, moving, time }` from the samples,
  `body.update(dt, anim)`, one-shots from the `anim` codes (`sting()`, `tailSlap()`, `zap()`, `scream()`,
  `potionThrow()`, `fire()`, `trick()`, `collapse()`, `revive()`, `pose("sneak")`, `cheer()`).
- With `SOFT_CAP = 6` there are at most 5 remote players, so in normal play EVERYONE in the room has a full body
  and is seen with their whole outfit (STORY6: "people can see you wearing it in the arena"). The crowd LOD below is
  only for overshoot (A8.3) and the 8-player gate.
- **Everyone else**: `createPlatypusCrowd(THREE, 19, { castShadow: false })` (capacity = the relay's room cap 20
  minus me, so a room that the relay lets fill can never overflow the instance buffer; 1 call, tint = skin colour)
  + ONE InstancedMesh of hat tokens (8 shapes merged, a `shape` instance attribute, 1 call) + the boss crown token.
  Beyond 19 nothing more is drawn (and never crashes).
- Every 0.5 s the 5 full bodies go to the nearest live players inside the camera frustum (hysteresis: a player
  keeps its body until another is 3 m nearer). Swapping = `handle.set(look)` (uniforms + texture only).
- Vanished players: body / crowd instance faded to 0.1 within 3 m of the viewer, hidden beyond.
- Budget for 5 remote players + me (normal full room): ≤ 128k tris, ≤ 48 calls; for 7 remote + me (overshoot /
  the 8-player gate): ≤ 118k tris, ≤ 44 calls (5 bodies + crowd); with 19 fake peers nothing breaks and the scene
  stays under A15 (measured with `fakePeers`, A14).

### A10.2 Name tags, bubbles, crowns

Each frame `arena-remote` projects (`ctx.project(obj, out, 0.55)`) up to 10 players nearest the camera (the boss
always) into a reused row array for `arenaui.tags.set(rows)` (A13.2). A tag shows: the name (colour from a pid
hash, 8 readable colours), 👑 for the boss, 🔨 / 🕊 marks, hearts (only within 12 m or hit in the last 5 s), "…"
while typing, and the latest chat line as a bubble for 5 s (muted / blocked: no bubble). Sneaking players' tags
hide beyond 6 m; vanished players have none.

## A11. Building: pieces, persistence, build mode

### A11.1 The palette (`src/arena-data.js`, pure; type index = position, FOREVER; new types append)

| # | id | name | size (w × d × h, m) | stands on / blocks | effect | tris | cap |
|---|---|---|---|---|---|---|---|
| 0 | `grass` | Grass Patch | 2×2×0.2 | walk over | — | 48 | 100 |
| 1 | `tallgrass` | Tall Grass | 2×2×0.9 | walk through | sneakers hidden inside | 96 | 60 |
| 2 | `flowers` | Flowers | 1.5×1.5×0.3 | walk over | — | 72 | 50 |
| 3 | `bush` | Bush | r 0.8, h 0.9 | blocks (circle) | — | 140 | 30 |
| 4 | `oak` | Oak Tree | trunk r 0.35, crown r 2.2, h 5 | trunk blocks | — | 260 | 30 |
| 5 | `pine` | Pine Tree | trunk r 0.3, h 6 | trunk blocks | — | 180 | 30 |
| 6 | `stone` | Stone | 0.9×0.9×0.5 | stand on | — | 60 | 50 |
| 7 | `boulder` | Boulder | 2.2×2.2×1.6 | stand on / blocks | — | 180 | 25 |
| 8 | `wall` | Stone Wall | 3×0.6×1.2 | stand on / blocks | — | 60 | 40 |
| 9 | `path` | Stone Path | 2×2×0.05 | walk over | — | 24 | 60 |
| 10 | `block` | Cushion Block | 1×1×1 | stand on | — | 44 | 100 |
| 11 | `plank` | Plank | 3×1×0.3 | stand on | — | 12 | 60 |
| 12 | `pillar` | Pillar | r 0.5, h 2 | stand on | — | 48 | 30 |
| 13 | `ramp` | Ramp | 2×2×1 wedge | walk up | — | 8 | 30 |
| 14 | `jump` | Jump Pad | r 0.8, h 0.15 | stand on | launches `vy 13` (~5 m), boing | 64 | 15 |
| 15 | `speed` | Speed Pad | 1.5×2×0.05 | walk over | speed ×1.8 for 1.5 s | 24 | 15 |
| 16 | `spinner` | Spinner | post r 0.2 + 3 m bar at h 0.45 | post blocks | the bar knocks you back 5 m/s unless you are 0.5 m up; 1.2 rad/s | 60 | 10 |
| 17 | `lava` | Lava Strip | 2×2×0.05 | walk over | "TOO HOT!" poof → your checkpoint / a pad, no heart lost | 8 | 25 |
| 18 | `mover` | Moving Platform | 2×2×0.3 | stand on (`carryAt`) | ±2 m along its facing, period 4 s, phase from `Date.now()` + id hash (the same on every client) | 12 | 10 |
| 19 | `flag` | Checkpoint Flag | r 0.3, h 1.6 | — | touch = your respawn point (local); the flag waves in your colour | 110 | 10 |
| 20 | `bell` | Finish Bell | 0.6×0.6×1.8 | blocks | E / tap = DING + confetti (an `fx` event, others see it) | 180 | 6 |
| 21 | `hoop` | Hoop | r 1.25 ring, upright | — | jump through = sparkle | 192 | 10 |

Total cap **400 pieces**; worst case ≤ **52k tris, ≤ 22 calls + 6 shadow calls** (trees, boulder, wall, block,
pillar, bell cast shadows). One shared atlas material for all types except `lava` and `speed` (emissive
shaders). Looks: cushion-world style — rounded, soft, slightly stylised; grass #6cc24a → #3e8f2b,
stone #9a9a95 / #7d7b75 with darker cracks, oak bark #6b4a2b / leaves #4f9d3a clumps, pine #2f6b3a, cushion blocks
white like the ground with piped seams, obby planks warm wood #c08a52, jump pad pink #ff6fae with a spring,
speed pad cyan #3ec1d3 arrows, lava #ff5a10 → #ffd040 animated noise, flag pole white with a cloth flag,
bell brass #d4a73a on a white post.

### A11.2 The piece record

`[id, type, x, y, z, r, u]` — `id` 5 chars base36 (random; seeds `s` + 4), `type` 0..21, `x y z` in decimetres
(ints; x, z inside the build circle r 40 m; y 0..120 = 0–12 m), `r` 0..7 (45° steps), `u` the edit stamp in
seconds since `ARENA_EPOCH` (seeds u 0). A tombstone is `[id, -1, 0, 0, 0, 0, u]`. Pieces may float (raised
with ▲): the heightfield takes the highest top.

**`u` is a LAMPORT stamp, not wall time** (device clocks are often wrong): a new edit gets
`u = max(floor((Date.now() − ARENA_EPOCH) / 1000), highest u this client has seen in that sector + 1)`, and a
tombstone always gets `u ≥ the deleted piece's u + 1`, so a delete always beats the piece it deletes even from a
device whose clock is days behind. Validation accepts any `u` in 0..2³¹ (A11.7); nothing compares `u` with the
local clock. Tombstones are dropped by COUNT only (the oldest beyond 40 per sector), never by age.

### A11.3 Persistence (`src/arena-map.js`; the platyfy-online kv store; NO change to `../platyfy-online.js`)

- The map = **8 sector records**, kv subs `MAP_NS + ":s0"` … `":s7"`; a piece's sector is the 45° wedge around
  the centre that holds its (x, z). Each record `{ v: 1, p: [pieces], d: [tombstones] }` is kept ≤ 3,900 bytes
  (kv limit 4,000): ≤ 60 pieces + ≤ 40 tombstones per sector (the oldest tombstones beyond 40 are dropped). A sector without a record uses its SEED pieces from `arena-data.js` `SEED[s]` (Part B1), u 0.
- **Load** (on arena start, in parallel with the socket): `kvGet` × 8 in parallel (60–150 ms each; the module
  caches record ids, so a second load is 1 GET each). Every record is validated (A11.7). The merged map is cached
  in localStorage (`platypus.arena.map.v1`) for practice mode and instant drawing next time (drawn first, then
  replaced by the fresh load).
- **Merge** (pure `mergeSector(a, b)`): union by id; the higher `u` wins; a tombstone beats a piece with lower or
  equal `u`. Commutative, idempotent, associative (tested).
- **Saving**: EVERY client that made edits saves ITS OWN edits (so nothing is lost when the boss leaves): 4 s after
  its last edit (at most every 10 s, and at once on leaving), per dirty sector: `kvGet` → `mergeSector(remote,
  local)` → trim → `kvPut` → 2 s later `kvGet` again and check its edits survived (a racing writer) → if not,
  merge + put again (≤ 3 tries). A sector save ≈ 4–6 HTTP calls. A full sector refuses new pieces: "This part of
  the Arena is full! Delete something first." Note: `kvPut` is a blind overwrite with its OWN internal retry loop
  (platyfy-online.js `writeKey` with `mutate: () => value`): on a race it re-writes the value it was given, which
  can clobber the other writer's merge. That is why the arena's own get → merge → put → re-get → re-merge loop above
  is binding — never call `kvPut` with a value that was not merged against a fresh `kvGet` a moment before, and
  never treat `kvPut`'s `{ ok: true }` as proof the other writer's edits survived.
- **Cross-room catch-up**: the boss's client re-reads all 8 sectors every 180 s while its room has ≥ 2 live players;
  anything newer than its local copy is re-published as edit events (A11.6), so its whole room gets it.
- **Vandalism guard** (the kv token is public, so anyone can overwrite a sector with junk or an empty record,
  bypassing every permission): every client keeps the last map it accepted in localStorage (the practice cache). On
  load, a sector whose fresh record LOST pieces that it has NO tombstone for (a legal delete always leaves a
  tombstone, A11.2 — except pieces dropped by the stable cap order, A11.7), or that fails validation, is treated as
  vandalised: the client draws `mergeSector(cached, fresh-with-its-bad-part-ignored)` and,
  if it is online and the cached copy has the missing pieces, puts the healed sector back (the normal save loop;
  at most once per sector per 10 minutes per client). The lead also gets `tools/arena-map-admin.cjs` (BUILD, node,
  never shipped): `snapshot` (all 8 sectors → `tools/arena-map-backup-<date>.json`), `restore <file>`, `reseed`
  (the SEED layout). The lead takes a snapshot after release and weekly.
- **Offline** (kv fails): building is disabled ("Building needs the internet — try again soon"); the cached map is
  shown.

### A11.4 Pieces in the world (`src/arena-pieces.js`)

```js
export function createArenaPieces(ctx, data) -> pieces
pieces.group; pieces.setAll(records); pieces.add(rec); pieces.remove(id)   // InstancedMesh per type, capacity = cap
pieces.heightAt(x, z) -> number      // 0.5 m grid over the 84 m square (Float32Array 168²), recomputed only under a
                                     // changed piece's footprint; -1000 where nothing (the cushions decide)
pieces.colliders                     // circle colliders (trunks, bushes, bell, spinner posts), one reused array
pieces.effectAt(x, y, z) -> 0 | JUMP | SPEED | LAVA | FLAG | BELL | HOOP | TALLGRASS   (+ pieces.lastId)
pieces.spinnerHit(x, y, z, out) -> bool   // a bar sweeps the point: out.kx / out.kz
pieces.carryAt(x, z, out) -> bool    // movers
pieces.ghost(type, x, y, z, r, ok)   // translucent preview (green ok / red not)
pieces.hideGhost(); pieces.pick(x, z, maxDist = 1.4) -> id | null; pieces.highlight(id | null)
pieces.update(dt, time)              // spinners, movers, flags (matrix updates, no allocation)
pieces.stats -> { count, calls, tris }
```

### A11.5 Build mode (`src/arena-build.js`)

```js
export function createArenaBuild({ ctx, map, pieces, net, aui, may /* () -> { build, del, reason } */ }) -> build
build.open(); build.close(); build.active; build.update(dt)
build.onAction(name) -> bool; build.onTap(sx, sy) -> bool; build.onPointerMove(sx, sy)   // arena.js forwards these first
build.cmd(name, arg)   // from arenaui: "pick" (type), "cat" (category), "rotate", "up", "down", "place",
                       // "delete" (tool on/off), "undo", "close"
```
- **Who**: the boss and anyone in `boss.b`. Deleting additionally needs ≥ 5 minutes (300 s) of arena seconds (a
  brand-new player alone in a room is the boss and can build, but cannot delete). Per builder: ≤ 2 placements / s
  (A8.4 ring), ≤ 1 delete per 0.5 s and ≤ 30 deletes per 5 minutes. Protected zones (never placeable or deletable):
  spawn pads (r 3), the Splash Pool (r 8), the throne (r 4), the Training Corner dummies (r 3), the fence ring
  (r > 40). **No spawn traps**: within 6 m of a spawn-pad centre only walk-over pieces may go (grass, flowers, stone
  path, tall grass); hazards and blockers (lava, spinner, jump / speed pads, walls, boulders, blocks, pillars, trees,
  bushes, bell, movers) are refused there ("Keep the spawn pads free!"), so nobody can be walled in or lava-looped
  at a spawn pad. Receivers enforce the same rule on every edit and on load (A11.7).
- **Open / close**: B / 🔨. The camera rises (A6). The palette (A13.9): NATURE / OBBY / TOOLS with icon cards.
- **Placing**: a ghost piece sits on the 1 m grid 3 m in front of you (keyboard / touch default); with a mouse it
  follows the cursor's ground point (`ctx.screenToPlane` on the plane y = `heightAt` near the player, refined once
  against the hit point's `heightAt`); on touch, tapping the ground moves the ghost there. It stacks on what is
  below. Place = left click / Enter / ✔. Rotate = R / ⟳ (45°). Raise / lower = PageUp / PageDown or ▲ / ▼ (0.5 m,
  0–12 m). 1–9 pick the cards of the open category; Tab switches category. Esc / B closes. While build mode is open
  the attack keys and buttons (J K L R F Q G and mouse attacks) do nothing.
- **Deleting**: TOOLS → 🗑 (or X / Delete): the piece under the cursor / in front of you / tapped is highlighted red;
  click / Enter / ✔ removes it with a poof.
- **Undo**: Ctrl+Z / ↶ undoes the builder's own last 10 actions (an undo is a normal edit).
- The reason line under the palette when the ghost is red: "Too close to the spawn pad" / "This part is full" /
  "No more trees — 30 is the most" / "Only the boss can do that" / "You can delete after 5 minutes in the Arena".

### A11.6 Edits on the network

An edit = event `{ k: "ed", s, pc: record }` (one piece or tombstone per event; ≤ 2 per second, A11.5, so a
12-event ring survives the budgeted state rate; a receiver that sees a gap re-reads kv, A8.4). A receiver applies it only if, at receipt, the sender is the boss or ∈ `boss.b`, the record
validates (A11.7), the spot is not protected, and — for a tombstone — the sender's `score` ≥ 300. Applying merges
by id + u, so repeats and late edits are safe. Applied edits are drawn at once (poof for deletes, a pop-in for
adds) and marked dirty only on the EDITOR's client (A11.3 saving).

### A11.7 Validation (on load and on receipt)

Types 0..21 only; a piece outside r 40 or inside a protected zone (or a hazard / blocker inside a spawn pad's 6 m
band, A11.5) is dropped; y 0..120; r 0..7; u 0..2³¹ (Lamport, A11.2); ids `/^[a-z0-9]{5}$/`; per-type caps and the 400 total enforced in a stable order (lowest
`u`, then id, kept first) so every client keeps the same set; a record over 4,000 bytes, bad JSON or a bad shape
is ignored (that sector falls back to its cached copy, then its seed).

## A12. Online identity for the arena (`src/online.js`)

- **The arena id is `cos.pid` ALWAYS** (A2: 12 random hex made once, saved, synced by the cloud save). It is NOT
  the platyfy-online public id (`fb.getId()`, `doc.o`): that id is the OWNER key of the player's leaderboard rows,
  name claim and published items in the shared store, so broadcasting it to strangers in every arena state would
  let a modified client act as that player there. The arena id is used for nothing but the arena (mute / block
  lists, hits, wig, permissions). No `online.publicId` getter is needed.
- `online.store()` (new) → `Promise<{ kvGet, kvPut } | null>`: lazily imports the platyfy-online module through the
  same `PLATY_FALLBACK` path `online.js` already uses and returns its `kvGet` / `kvPut`; null when not configured
  or the import fails. Used by `arena-map.js` only (injected through `ctx.arena.online.store`).
- The name: `online.name`. No name → before connecting, the existing name dialog opens with the line "Pick a name
  so the other players can see you!"; cancelled → a session-only random name from `names.randomName()` (never
  saved, never claimed).

## A13. The arena and menu UI (`index.html`, `src/ui.js`, NEW `src/arenaui.js`, NEW `src/invui.js`)

`arenaui.js` and `invui.js` are DOM modules installed like `saveui.js` (`installArenaUI(ui, deps)`,
`installInvUI(ui, deps)`), with their CSS appended to `index.html`'s style block. Every setter is cached (no DOM
write when nothing changed). While a text input has focus, main.js already ignores game keys (`typing(e)`).

### A13.1 Main-screen buttons

A right-hand column `#sideRow` under `#trophyBtn` (position absolute; `right` as the trophy; `top` = trophy + 58 px;
column; gap 8 px; z-index as the trophy): `#invBtn` "🎒 Inventory" (shown when `progress.inv.isOpen()` and
released) and `#arenaBtn` "⚔ Arena" (`progress.arena.isOpen()`, released, `ARENA_ON`). `.mbtn` style; on phones the
labels hide like `#trophyBtn .lab` (icons only, 44 px targets); on screens ≤ 430 px tall the column moves next to
the trophy (row). Each has a NEW dot (`#mgHint .dot` style) until first opened (`cos.ui` bits 1 / 2) or, for the
inventory, while `progress.inv.anyNew()`. Pop-in animation the first time each appears (the badge pop path).
They hide on `#start.go` like every `.mbtn`. The engine builder measures, at the five MINIGAMES.md viewports + 360×640
and 667×375, that they overlap no circle, no other button and the `#mgHint` pill (screenshots read by eye).
A locked button is never shown (the reward toast introduces it).

### A13.2 In-arena HUD (DOM, z-order above the canvas, below dialogs)

- **Top bar** (top-right, under the existing leave button area, right-aligned, wraps on phones; 44 px buttons):
  💬 Chat · 👥 Players · 🎒 Inventory · ⚙ Settings, then (only when allowed) 🔨 Build · 🕊 Fly · 👑 Boss.
  On screens < 480 px wide or < 430 px tall the bar is ONE row: 💬 · ☰ (a sheet with 👥 🎒 ⚙) plus 🔨 / 🕊 / 👑
  when they apply — never two rows over the play area. The engine measures, with EVERY level beaten (all fixed
  attack buttons + 4 move slots + the Wig button + the Down button visible), at 360×640, 390×844, 667×375 and
  1280×720, that no button overlaps another button, the stick zone, the hearts, the objective line or the room pill.
- **Room pill** (top-centre, small): "ARENA 1 · 5 players" (+ "· PRACTICE (offline)" / "· reconnecting…").
- **Name tags + bubbles** (`aui.tags.set(rows)`): a pool of 10 absolutely-positioned divs moved with
  `transform: translate3d` (no layout); rows = `{ key, x, y, show, name, color, boss, build, fly, hearts, typing,
  bubble }`; tapping / clicking a tag opens the player card (A13.5).
- **Wig button** (above the attack cluster on the right; G on keyboards) and the **CATCH!** prompt (the existing
  action prompt `ui.setAction("CATCH!", …)`, E / tap).
- **Kill feed** (A13.6) top-left under the name, 3 lines, 4 s each.
- **Objective line** as in levels (`ui.setObjective`), Part B2 texts.

### A13.3 Connection cards (words a child understands; one big obvious button)

| when | card title | text | buttons |
|---|---|---|---|
| connecting > 1.5 s | Finding the Arena… | (spinner) "Getting the other platypusses…" | — (after 8 s: "Practise alone") |
| failed / offline | The Arena can't be reached | "Maybe the internet is off, or the Arena is busy. You can practise alone, or try again." | **Try again** · Practise alone · Back |
| all rooms full | The Arena is full! | "Lots of platypusses are playing right now. Try again in a minute." | **Try again** · Practise alone · Back |
| arena off (`ARENA_ON` false) | The Arena is resting | "It's taking a nap. Back soon!" | **Back** |
| dupe tab | The Arena is open in another tab | "You can only be in the Arena once. Close the other tab, then try again." | **Try again** · Back |
| kicked 1008 | Oops! | "Something went wrong with the connection." | **Try again** · Back |
| lost mid-game | banner, not a card | "Connection lost — reconnecting…" (the game keeps going) | — |
| reconnect gave up | Connection lost | "We couldn't get back to the Arena." | **Try again** · Practise alone · Back |
| idle 3 min | Still playing? | — | **Yes!** (30 s countdown) |

Cards are centred, ≥ 48 px buttons, first button focused, Enter / Space / tap, Esc = Back.

### A13.4 Chat

- **Open**: T, Enter or / (keyboard), 💬 (touch / mouse).
- **Arena keys.** While the arena runs, `arenaui` installs ONE keydown listener in the CAPTURE phase (the
  MINIGAMES shop pattern). It calls `preventDefault + stopPropagation` ONLY for the keys it uses in the current
  state, and lets everything else through to main.js:
  - always (no panel / text box open): T, Enter, / → chat; Tab (held) → player list; P → boss panel (boss only);
    B → build mode (if allowed); V → fly (if allowed); G → wig. Esc → closes the top panel, else main.js's leave
    dialog as usual.
  - chat box open: the input owns the keys (main.js `typing(e)` already ignores them); Enter sends, Esc closes.
  - build mode open: Enter → place, R → rotate (NOT scream), 1–9 → pick a card, Tab → next category,
    PageUp / PageDown → raise / lower, X / Delete → delete tool, Ctrl+Z → undo, B / Esc → close; J K L F Q G are
    swallowed (no attacks while building). T still opens chat.
  - a panel (players, boss, card, settings, inventory) open: arrows / Enter / Space / Tab move inside it, Esc closes.
- **Desktop**: a log at the left middle (max 8 visible lines, fades after 10 s of no new lines, full on hover /
  when open; last 50 kept), the input at its bottom (maxlength 140, counter at 120+), Enter sends, Esc closes.
- **Touch**: a bottom sheet (input + Send + the log + quick-chat chips), closes after a send unless pinned; the
  stick and buttons are disabled while it is open. The sheet sits above the on-screen keyboard (positioned from
  `window.visualViewport` height / offsetTop, updated on its `resize`), and the input's font-size is ≥ 16 px so iOS
  does not zoom the page. While the sheet is open the player stands still and is marked typing (`ty`).
- **Quick chat** chips (for children who can't type): "Hi! 👋", "GG!", "Nice hat!", "Fight me!", "Truce?",
  "Follow me!", "Wow!", "Haha", "Look at my shirt!", "Can I build?". They send normal chat (same limits).
- **Lines**: `NAME: text` with the name in the player's tag colour (tap / click → player card); my own lines
  marked "(you)"; system lines grey italic: joins ("BOB joined"), leaves, boss changes, "BOB rang the bell!";
  "(message hidden)" for filtered lines; muted / blocked players' lines are not shown at all. Chat OFF
  (setting) hides the log and the button and shows nothing but system lines.
- **Typing indicator**: `ty: 1` in state while the box is open (one dirty flush on open / close).

### A13.5 Player list, player card, boss panel

- **👥 Players** (Tab held on keyboards, or the button): a panel with one row per player: colour dot, name, 👑,
  arena time ("2 h 13 min"), bonks this session, 🔨 / 🕊 marks, and buttons per row: **Mute**, **Block**, and for the
  boss: **Build ✓/✗**, **Fly ✓/✗**. "(you)" row first. Sorted by arena time (so a child sees why the boss is boss)
  with the line: "👑 The ARENA BOSS is whoever has played in the Arena the longest."
- **Player card** (tap a tag, a chat name or a row): big name, the look (item icons), their shirt text (as the
  viewer's filters allow), arena time; buttons Mute / Unmute, Block / Unblock ("Block hides their chat, their
  shirt words and their jumpscares."), and the boss's Build / Fly toggles.
- **👑 Boss panel** (boss only, P on keyboards or the 👑 button): "You're the ARENA BOSS!"; sections
  BUILDERS (checkbox per player), FLYERS (checkbox per player), JUMPSCARE (checkbox per player + Everyone, the 4
  scare buttons with icons, the cooldown "Ready in 0:42"), and the line "Bosses can build, fly and give powers.
  Be a good boss!". Changes publish at once (`net.dirty()`).

### A13.6 Kill feed and banners

"PIP bonked BOB!" with both names in their colours; "BOB fell off!" never shown (no shaming). Boss change banner
(A8.7), "You're the ARENA BOSS now! Press 👑 to see your powers." for the new boss, "PIP gave you BUILDING! Press
🔨 (B)" / "…FLYING! Press 🕊 (V)" to a player who got a power.

### A13.7 Jumpscares (`aui.jumpscare(kind, fromName)`; art drawn once into offscreen canvases on first use)

Full-screen overlay for 1.2 s: 0.15 s zoom-in from 30 % to 110 % with a quick shake (`cinema.shake` from the
level), hold, 0.3 s fade; the level plays the sound (`arena-sound.js`). A small line under it for 2 s: "BOO! from
PIPPA99 (the boss). Turn jumpscares off in ⚙". With "reduce flashes" on: no shake, no white flash, fade only.
1. **WIZARD BOO** — Wizard Wobble's face (big beard, wild eyebrows, glowing eyes) shouting "BOO!" (canvas art).
2. **ROBOT BABY** — a robot baby's face with two red laser eyes and "BEEP!" (level 13/15 look).
3. **MAGMA ROAR** — a lava monster face (Magmor-style), orange glow, "ROAAAR!".
4. **GIANT PLATYPUS** — a huge platypus bill snapping shut at the camera, "QUACK?!".
Cartoon only: no blood, no gore, no realistic faces, no strobe (one flash max).

### A13.8 Settings (⚙, also a tab in the inventory)

Toggles (saved in `cos.set`, `durable`): **Jumpscares** (ON by default) · **Hide bad words on shirts** (OFF by
default) · **Chat** (ON by default) · **Reduce flashes** (OFF by default). Plus "Muted & blocked players" (a
list with Unmute / Unblock). Each toggle has a one-line explanation in plain words.

### A13.9 The build palette (`aui.build`; shown while build mode is open)

- Desktop / landscape: a panel on the right (≤ 300 px wide) — category tabs NATURE · OBBY · TOOLS, then a grid of
  64×72 px cards (icon from `pieces`' own small render-to-canvas done ONCE per type at build time, or the atlas
  swatch + a drawn silhouette; the name under it; a count "12/30" when near its cap). Under the grid: ⟳ Rotate,
  ▲ Up, ▼ Down, ↶ Undo, ✔ Place (big, green), ✕ Close, and the red reason line (A11.5).
- Phone portrait: a bottom sheet 2 rows high that scrolls sideways; ✔ / ⟳ / ▲ / ▼ as a column of 52 px buttons on
  the right edge ABOVE the sheet; the move stick stays usable (the sheet starts right of the stick's 45 %
  zone on landscape; in portrait the stick moves up 120 px while the sheet is open, `ui.setStick` offset).
- TOOLS: 🗑 Delete (toggle; the ✔ button turns red "Delete"), ↶ Undo, and "Map: 213 / 400 pieces".
- API: `aui.build.show(cards, state)`, `aui.build.set(state)` with `state = { cat, pick, ok, reason, del, count,
  canDelete }`, `aui.build.hide()`; every button calls `deps.build.cmd(name, arg)`.

## A14. Debug seam and tests

### A14.1 `window.__platy` additions (every call that changes a result marks the session assisted, as today)

```js
__platy.startArena({ room: "probe-ab12cd", mapNs: "arenat-ab12cd", relay, practice })   // A8.1 rules for overrides
__platy.inv = {
  owned(), look(), equip(slot, id), unequip(slot), setText(tx, txc), setMoves(mv),
  open(tab), close(), state() -> { open, tab, owned, eq, isNew },
  dressStats() -> { calls, tris } per slot for the player
};
__platy.arena = {
  state() -> { step, status, room, roomNo, myId, pid, boss: { pid, me }, perms, peers: [{ pid, name, live, x, z, hp,
               ko, look }], hp, ko, flying, build: { open, count }, map: { count, sectors, dirty }, wig,
               score, net: net.stats, render: { calls, tris } },
  net() -> net.stats, peers(), boss(),
  setSeconds(s),                 // arena seconds (assisted)
  grant(pid, "build" | "fly", on), fly(on),
  place(type, x, z, r = 0, y = 0) -> id, del(id), undo(), mapReload(),
  attack(moveId, targetPid?),    // performs the move through the same code as input
  wigThrow(dirX, dirZ), wigCatch(),
  say(text) -> result, jumpscare(pids, kind), setting(bit, on),
  dropSocket(),                  // closes the socket uncleanly (reconnect test)
  fakePeers(n),                  // fake peers through the real peer pipeline (budget / LOD tests). Exists ONLY when
                                 // location.hostname is localhost / 127.0.0.1 (undefined on platyfy.com), never
                                 // sends anything to the relay, and its bodies carry a "TEST" tag (owner rule 9)
  visible() -> { glMean, glStd, cover }   // as __platy.mg.visible()
};
```

### A14.2 The local relay for tests: `tools/arena-relay-local.cjs`

Runs a `ws` server on `127.0.0.1:8799` (node, `../node_modules/ws`) that imports the relay logic itself
(`C:\Users\krist\Desktop\OofCubes\tools\protocol.js`, read-only, through a small adapter) and reproduces the
LIVE differences found by the probe: player names NOT run through `cleanName` (cut to 24), the old whole-word
censor, and the WORKER's frame rule (a text frame over 8,192 chars → `proto.onMessage(conn, null)`, a bad frame,
as worker/src/hub.js:196 — NOT `tools/relay.js`'s 4,096-byte framing). A flag `--lag 200,600` adds random delay; `--drop-after 30` kills sockets uncleanly. The page uses it via
`?relay=ws://127.0.0.1:8799` (localhost only).

### A14.3 Tests (each owner writes its own; node `--check` on every file; ONE browser at a time, closed after)

| file | owner | what it proves |
|---|---|---|
| `tools/save-unit-cos.cjs` | UI | A2 merge / normalize / reset / slim cookie |
| `tools/cosmetics-unit.cjs` | COSMETICS | `ownedIds` for every level / ending combination (incl. secret ending, not `won1`); `cleanEquip`; bits unique and stable; every item builds with a stub canvas (as the survey's node script did) and its tris / calls are within A4.5 + 15 %; shotgun lines fit at 16-char names; `wireToLook` drops junk |
| `tools/playtest-cosmetics.cjs` | COSMETICS | wardrobe preview + level 1 + level 14 + M1 + level 17 (hidden): screenshots of EVERY item alone and a full outfit at 1280×720 and 390×844 (`tools/shots/cos-<id>-<w>x<h>.png`), READ by eye; skins switch without a shader recompile (`renderer.info.programs` count stable); no per-frame canvas redraw (texture `version` stable over 60 frames) |
| `tools/textfilter-unit.cjs` | NETWORK | A9 cases |
| `tools/arena-net-unit.cjs` | NETWORK | against `arena-relay-local.cjs` with 2–9 node clients: room overflow to room 2 at 6, two simultaneous joiners into a room of 5 settle at 6 + 1 moved, `full` after `MAX_ROOMS`, a stranger copying my pid neither locks me out nor takes my permissions (`dupPid`), the local tab lock, ping / pong survives 70 s, the token bucket keeps the room ≤ `FRAME_BUDGET` relayed frames/s for N = 2..8 (counted on the relay), back-pressure halving with `--lag`, a worst-case state ≤ 3,800 chars, a client with its clock set to 2025 still agrees on the boss, interpolation (`sample`) smooth at 4 Hz, event dedupe and NO replay of the cached ring for a late joiner, silent peer hidden at 8 s / removed at 25 s, reconnect with a new id keeps pid, boss agreement on all clients incl. ties and a `cheat` jump, chat rate / filter, state ≤ 3,800 chars with 12 events |
| `tools/arena-net-live.cjs` | NETWORK | the same core against the LIVE relay with 2 node clients in room `probe-xxxxxx`, User-Agent "relay-probe/1.0", names "probe-xxxx" (≤ 60 s, ≤ 400 frames): join, see each other, move interpolates, chat both ways (incl. a glued curse masked client-side), state events dedupe, boss = higher score, clean bye |
| `tools/arena-map-unit.cjs` | BUILD | `mergeSector` commutative / idempotent / associative (random fuzz 2,000 cases), tombstones beat older pieces, a delete from a device whose clock is 3 days behind still wins (Lamport `u`), a FULL sector ≤ 3,900 bytes, caps in stable order, protected zones and the spawn-pad 6 m hazard band, junk records, seeds when missing; a mocked kv with a racing second writer (simulating `kvPut`'s blind retry) → both edits survive after the verify-retry; the vandalism guard: a sector overwritten with `{}` / an empty `p` / junk is healed from the cache and re-put once |
| `tools/playtest-arena-build.cjs` | BUILD | local relay + mocked kv: boss builds every type with keyboard, mouse and touch (390×844), stands on blocks / ramps / movers, jump pad / speed pad / spinner / lava / flag / bell effects, delete rules (5-minute rule, protected zones, rate), undo, reload → the map is back, a second page sees every edit live, a non-permitted page's forged `ed` event is ignored; full map (400 pieces worst case) ≤ 52k tris / ≤ 28 calls; screenshots read |
| `tools/playtest-inventory.cjs` | UI | menu buttons appear exactly when L1 / L2 are beaten (fresh → none; beat 1 → inventory + toast; beat 2 → arena + beach hat toast; secret ending → aura toast); NEW dots; equip by keyboard / mouse / touch; custom shirt editor rules (a curse is accepted, a slur and a phone number refused with the right line); reload keeps everything; the 7 viewports with no overlaps; screenshots read |
| `tools/playtest-arena.cjs` | GAMEPLAY | local relay, TWO pages (two browser contexts in ONE browser): both connect, see each other with their looks; every attack and move hits the other page and the VICTIM's hearts change only; KO poof + respawn + safe pads; wig throw / hit / catch / steal timer / KO returns it; scream dodged by jumping; boss = the page with more seconds (setSeconds) and the crown moves when the other passes it; grant fly / build → the other page flies / builds; jumpscare shows on the victim, blocked by its setting, by the 60 s rule and in the victim's first 60 s in the room; chat both ways + mute + block; `dropSocket` → reconnect banner → back with the same pid; practice mode when the relay is down; the arena does NOT pause when its window loses focus (isMg bounded); build mode with the mouse (hover ghost, click places, no sting) and touch (tap places, stick still walks, drag still orbits); `fakePeers(5)` → ≤ 110 calls / ≤ 225k tris and `fakePeers(19)` → no error and under A15; `visible()` not black at every hook; desktop 1280×720 and phone 390×844 (touch: chat sheet, wig button, catch prompt, build palette clear of the stick); screenshots read |
| `tools/playtest-arena-live.cjs` | lead (written by NETWORK) | **the two-browser proof against the LIVE relay**: two contexts open the game (served locally, or on platyfy.com after release) with `?arenaRoom=probe-<6>&arenaMap=arenat-<6>`, names "probe-xxxx"; within 5 s each sees the other; a move on A appears on B within 1 s (p90 < 600 ms logged); chat A→B and B→A; a sting from A changes B's hearts (victim-confirmed); boss agreement; a wig catch; B closes → A sees "left" within 2 s; a build edit by the boss reaches B and survives a reload of B (map ns `arenat-…`, deleted afterwards with platyfy-online `_raw.deleteKey` from node); total frames sent < 1,500; screenshots of both pages read. Exit 0 = the arena works online |

Regressions every owner runs before saying done: `node tools/playtest.cjs --quick`, `tools/playtest-save.cjs`,
`tools/save-unit.cjs`, `tools/save-unit-mg.cjs`, `tools/playtest-mgengine.cjs` (its known stub-specific failures
aside), and (UI owner) `playtest-l17.cjs` + one minigame test. No console errors anywhere.

## A15. Budget per scene (measured with `state().render`; UHD 620 plan)

| scene | calls | tris |
|---|---|---|
| Wardrobe preview (menu) | ≤ 12 | ≤ 30k |
| A level with a full outfit | the level's own + ≤ 7 | + ≤ 2.6k |
| Arena, alone, seed map | ≤ 45 | ≤ 80k |
| Arena, 6 players (me + 5 full bodies), full 400-piece map, everyone fully dressed, fx busy | ≤ 110 | ≤ 225k |
| Arena, overshoot 8 players (me + 5 full bodies + 2 crowd), same | ≤ 110 | ≤ 225k |
| Arena, 20 players (debug `fakePeers(19)`: 5 full + 14 crowd) | ≤ 115 | ≤ 235k |

The arena world, pieces, players and fx each report their own `stats`; `__platy.arena.state().render` must stay
under the numbers at every test hook.

--------------------------------------------------------------------------------------------------

# Part B — storyboards (binding)

## B1. The map: THE PILLOW PIT

A round island of big white cushions (`createCushionField`, the levels' own cushions), playable radius 40 m,
inside a ring fence of giant puffy pillows (1.6 m tall, 48 instanced pillows, slightly different pastel
cases: #ffe3ec #e3f2ff #fff4d6 #e6ffe9). Beyond the fence the cushions continue into a warm white fog. Sky: late
afternoon, peach horizon #ffd9b3 → soft blue #a8d4ff (the `env` of the world; one hemi + one sun as always).
Gentle music: the existing `chill` state, `combat` for 20 s after any hit near you.

Fixed (not deletable), clockwise from north (+Z):
- **N — the Boss Throne** (0, 0, 30): a three-step cushion dais (1.2 m), a velvet armchair-cushion #7a1fa2 with
  gold piping, a giant gold crown arch over it (2 calls), and a banner on the arch with the current boss's name
  (`setBossName`, one canvas redraw per change; "NO BOSS YET" never happens because someone is always boss). The
  boss does not have to sit there; sitting (E) plays a "proud" pose — just for fun.
- **Centre — the Splash Pool** (0, 0): r 7 shallow water (`fx.createWater`, the levels' water) with a little
  fountain spout (a pooled `fx.splash` every 1.5 s). The only place Electro Pulse works (a hint says so).
- **6 Spawn Pads** at r 18, every 60° starting at 30° (angles measured from +Z toward +X): soft glowing blue cushion circles r 3 (`fx.ring` look,
  instanced), SAFE zones.
- **S — Training Corner** (0, 0, −30): three straw dummies on springs, a sign "PRACTICE MOVES HERE".
Seed pieces (deletable, `SEED[s]` in `arena-data.js`; ids `s0001`…):
- **E — the Wobble Run** (an obby from (24, 0, −8) to (32, 0, 14)): cushion blocks stepping up, 2 planks, a ramp,
  a jump pad onto a pillar, a moving platform, a spinner, a lava strip with a block path over it, a checkpoint
  flag halfway, and at the top (on a 4 m pillar) the **Finish Bell**. ~34 pieces.
- **W — Hide & Sneak Woods** (around (−26, 0, 0)): 8 oaks, 6 pines, 10 tall grass patches, 8 grass patches,
  4 bushes, 3 boulders, a stone path winding through, 6 flower patches, spread over the W, NW and SW wedges
  (x −38 … −22). ~47 pieces.
- **NE / NW / SE / SW** sprinkles: a few grass patches, stones and flowers each (≈ 6 per sector) so every sector
  starts lived-in but well under its 60.
Every sector's seeds ≤ 40 pieces (room to build). The seed layout is drawn once as a top-down sketch in the
header comment of `arena-data.js`.

## B2. First-time flows

**After beating Level 1 (first time).** End card as today → menu → the INVENTORY button pops in under the trophy
with its NEW dot and the toast "NEW! INVENTORY — wear the cool things you earn". Opening it: the empty state
(A4.6) "Beat Level 2 to get your first hat!".

**After beating Level 2 (first time).** Menu → the ARENA button pops in (toast "NEW! ARENA — play online with real
players"), then the toast "NEW HAT: Beach Hat" with its icon; the inventory's NEW dot pulses. Opening the
inventory: the Beach Hat card has a NEW dot; tapping it puts it on (the preview platypus cheers).

**Existing players** (already past those levels) get both buttons with NEW dots and own every earned item at once
(derived); the first inventory open shows all earned items with NEW dots and the tip.

**First time in the Arena** (`cos.ui & 4` not set):
1. Click ARENA → no name? the name dialog ("Pick a name so the other players can see you!") → title card
   "ONLINE / THE ARENA" → you stand on a spawn pad, already able to walk.
2. Connected → the room pill "ARENA 1 · 3 players". Four tip cards, one after another, each closing by itself
   after 5 s or on tap (never blocking movement), bottom-centre above the HUD:
   (1) "Everyone here is a REAL player! 🦆" (2) "Press T (or 💬) to chat. Be nice!" (3) "Fight with your moves!
   Getting bonked just poofs you back. Blue circles are SAFE." (4) "👑 The ARENA BOSS has played here the longest.
   Bosses can build, fly and give powers!". Then `cos.ui |= 4`.
3. Objective lines (each with a marker; hints after 20 s / 45 s without progress, as in levels):
   - others present: "Say hi! Press T (or 💬)" (marker: none) → after a chat or 20 s: "Try your moves on someone —
     or on the dummies" (beacon on the Training Corner) → "Climb the Wobble Run and ring the bell!" (beacon on the
     bell) → then the standing line "Have fun! Play in the Arena to become the 👑 boss".
   - alone: "Nobody else is here right now. Practise on the dummies — players can join any time!" (beacon on the
     dummies) → "You're the 👑 boss while you're alone! Press 🔨 (B) to build something" (if online) → "Ring the
     bell at the top of the Wobble Run!".
   - in practice mode: "Practise your moves on the dummies!" + the "Try online again" button.
4. The first time someone becomes boss: the 👑 panel opens once by itself with its explanation.
5. The first time build mode opens (`cos.ui & 8`): a tip over the palette "Pick something, then click (or tap ✔)
   to put it down. R turns it. 🗑 deletes." Then `cos.ui |= 8`.

**Leaving**: the leave button / Esc → "LEAVE THE ARENA?" → Leave → the main screen with a toast "Arena time: +12
min (total 2 h 13 min)".

--------------------------------------------------------------------------------------------------

# Part C — build order and file ownership

**Phase 0 (gate).** The MINIGAMES round lands first: its Part D "Integration" box is ticked and its tests are
green. Until then NOBODY in this round edits any existing game file (MINIGAMES' engine files are in use).

**Phase 1 (in parallel, from the start; NEW files only, so no waiting):** COSMETICS, NETWORK, BUILD and GAMEPLAY
write their own new modules against this spec and test them with node unit tests and their own small harness
pages under `tools/` (e.g. `tools/arena-harness.html`, owned by GAMEPLAY), never by editing engine files.

**Phase 2 (after Phase 0):** the UI owner does A1–A3, A12, A13 and the stub `src/levels/arena.js` (title card,
cushions, "E = connect test", hands it to GAMEPLAY the moment it exists) and wires `cos.dress` into main.js.
GAMEPLAY then integrates `arena-net`, `arena-remote`, `arena-build`, `cosmetics` into `levels/arena.js`.

**Phase 3 (the lead):** all together; the budget run with `fakePeers(7)` and a full map; `playtest-arena-live.cjs`
against the live relay; screenshots at 1280×720 and 390×844 read by eye; release: `INV_LIVE_RELEASED = true`
first (inventory + cosmetics in levels), then `ARENA_LIVE_RELEASED = true` after the live test passes twice on
different days. The lead commits / pushes; nobody else touches git.

| owner | files (NEW = created by that owner) | shared keys |
|---|---|---|
| UI (engine) | `index.html`, `src/main.js`, `src/ui.js`, `src/hud.js`, `src/saveui.js`, `src/progress.js`, `src/save.js`, `src/online.js`, NEW `src/invui.js`, NEW `src/arenaui.js`, NEW stub `src/levels/arena.js` (handed to GAMEPLAY), NEW `tools/save-unit-cos.cjs`, NEW `tools/playtest-inventory.cjs` | — |
| COSMETICS | NEW `src/cosmetics.js`, NEW `src/cosmetics-data.js`, NEW `src/cosmetics-art.js` (the atlas, shirt prints, icons, jumpscare art helpers ONLY if the UI owner asks — default: the jumpscare art lives in `arenaui.js`), NEW `tools/cosmetics-unit.cjs`, NEW `tools/playtest-cosmetics.cjs` | — (one instance, made by main.js) |
| NETWORK | NEW `src/arena-net.js`, NEW `src/arena-config.js`, NEW `src/textfilter.js`, NEW `tools/arena-relay-local.cjs`, NEW `tools/arena-net-unit.cjs`, NEW `tools/arena-net-live.cjs`, NEW `tools/textfilter-unit.cjs`, NEW `tools/playtest-arena-live.cjs` | — |
| GAMEPLAY | `src/levels/arena.js` (from the stub on), NEW `src/arena-world.js`, NEW `src/arena-remote.js`, NEW `src/arena-combat.js`, NEW `src/arena-moves.js`, NEW `src/arena-wig.js`, NEW `src/arena-sound.js`, NEW `tools/arena-harness.html`, NEW `tools/playtest-arena.cjs` | `"arenaWorld"`, `"arenaBodies"`, `"arenaSound"` |
| BUILD | NEW `src/arena-data.js`, NEW `src/arena-map.js`, NEW `src/arena-pieces.js`, NEW `src/arena-build.js`, NEW `tools/arena-map-unit.cjs`, NEW `tools/playtest-arena-build.cjs`, NEW `tools/arena-map-admin.cjs` (lead's snapshot / restore / reseed, A11.3) | `"arenaPieces"` |

Engine changes the UI owner makes in Phase 2 that other owners depend on (each additive, each inert outside the
arena / inventory): the bounded `isMg` + arena-first branches (A3), `ctx.levelOpts.arena` teardown reset (A3), the
`"build"` pointer mode (A3), cosmetics dressing with gear polling (A3 / A4.2), `abilities.buttons({ down: true })`
honoured while flying (A8.7: if `services.js` cannot show Down without an edit, the arena shows its own Down
button through `arenaui` instead — services.js stays read-only). Until Phase 2 lands, GAMEPLAY's harness page
emulates the `"build"` pointer mode itself.

Rules: nobody edits another owner's file. Read-only shared modules (`platypus.js`, `fx.js`, `audio.js`,
`music.js`, `cushions.js`, `actors.js`, `kit3.js`, `services.js`, `cinema.js`, `names.js`, levels,
minigames, `../platyfy-online.js`, the OofCubes relay source) are NOT edited by anybody this round; new sounds go
in `arena-sound.js` via `audio.sfxBus()` / `music.define` (LEVELS4.md A7). Interfaces between owners are exactly
the APIs written here (A4.4, A8.2, A11.4, A11.5, A13); a change to one of them = a one-paragraph note to the lead
and the other owner, then the owner of the file makes it. GAMEPLAY wires `createArenaBuild` and forwards
`onAction / onTap / onPointerMove` to it first (A11.5); the UI owner's `arenaui` calls `build.cmd(...)` through the
`deps` the arena hands it (`aui.bind({ build, net, … })` in `enter`, `aui.unbind()` in `exit`).
If something truly cannot be done without a shared-file change, ask the lead; do not edit.

Each builder, before saying done: `node --check` on every file; their tests green; screenshots READ with the
Read tool; the regressions of A14.3; a short status line in Part D.

--------------------------------------------------------------------------------------------------

# Part D — Status

- [x] Phase 0 — MINIGAMES integration landed (integrator 2026-12-04: MINIGAMES engine live, mgengine / mgchain green)
- [x] A1 unlocks, release flags, reward toasts (UI)
- [x] A2 save `cos` + `tools/save-unit-cos.cjs` (UI)
- [x] A3 arena launch path, `ctx.arena`, no pause / no board / no resume (UI)
      UI 2026-12-04: `save-unit-cos.cjs` (2000-case merge fuzz) + `playtest-inventory.cjs` ALL OK (real L1 / L2 wins ->
      buttons + toasts, secret ending -> aura, equip by mouse / keys / touch, shirt filter, arena launch on the STUB
      with practice, no blur pause, Esc -> LEAVE THE ARENA?, 7 menu + 4 arena-HUD viewports, shots read). Regressions
      green: playtest --quick, engine4, mgengine (one `visible()` fade-timing flake in a full run, green alone),
      mgchain, l17, save-unit*; playtest-save: every section ok but the full run hit its own 600 s watchdog here.
      For GAMEPLAY: the stub calls `aui.bind({ level, ... })`; arenaui wants `bind({ act(name, arg), build })`;
      `aui.show(true)` now happens in bind. Optional `level.onLook()` is called after an equip. Room pill sits in #topmid.
- [x] A4.1 `cosmetics-data.js` items + derived ownership (COSMETICS)
- [x] A4.2–A4.5 `cosmetics.js`: every item as specified, skins without recompiles, shirts, aura, budget per item (COSMETICS)
      COSMETICS 2026-12-04: 19 items; full outfit <= 5 draw calls / ~1.6-2k tris; skins switch with 0 new programs; no
      per-frame canvas redraw. `cosmetics-unit.cjs` + `playtest-cosmetics.cjs` (studio/level/phone) ALL OK, every
      close-up read by eye. L17 hiding + main.js/invui wiring = UI. textfilter.js absent: shirt uses names.js fallback.
- [x] A4.6 inventory screen + wardrobe preview + custom shirt editor + Moves tab (UI) (Moves tab drawn, not click-tested)
      VERIFIER (inventory + cosmetics) 2026-12-04: checked 19/19 rewards per level and ending, including an old save
      with no `cos` or `mg`. Equip and unequip work by mouse, keyboard and touch (390x844), and the secret ending's
      real path gives the aura toast. Reload works. The long link restores everything. The short code restores
      items but not the equips or the aura (by design, A2). Close-ups were read for all 19 items in L1, plus the
      wardrobe, the phone view and the arena: the shotgun text reads "...SHAPED LIKE A TEST-K9ZQ", the custom text
      shows, and the aura has the clock, hourglass, blue rings and green motes. L17 none, L9 gear, L14 all, arena
      all. FIXED (invui.js): Esc did nothing once focus had left the screen (after a preview drag or a click on the
      info text). OPEN: the green-skin bubbles are pale blue-white (`fx.bubbles` has no colour), not "green bubbles";
      the arena alone measured 64 calls / 118k tris (A15: <= 45 / 80k).
- [x] A6 arena level + world (THE PILLOW PIT), KO / respawn / safe pads, practice mode (GAMEPLAY)
- [x] A7 combat: fixed attacks, 4 move slots, victim-confirmed hits, the boomerang wig with catches (GAMEPLAY)
- [x] A8 `arena-net.js`: rooms, governor, interpolation, state blob, dedupe, reconnect, boss rule, perms, jumpscares, seconds (NETWORK; A8.7 / A8.8 game side: GAMEPLAY)
      NETWORK 2026-12-04: `arena-net-unit.cjs` 114/114 against `arena-relay-local.cjs` (runs OofCubes 91bc4a3 = the
      deployed protocol, via read-only `git show`); `arena-net-live.cjs` green on the LIVE relay (2 node clients, p90
      49-129 ms, ~40 frames); `playtest-arena-live.cjs` phase N green in two real browsers on the live relay (p90 54 ms,
      37 frames); its phase G waits for `__platy.arena` (GAMEPLAY), exit 4 until then. Additions beyond A8.2 (all
      optional): `net.on("live"|"gap"|"moving"|"busy")`, `net.may / bossLists / isBoss / bossPeer / checkScare /
      scareWait / refreshFlags`, opts `isMuted isBlocked chatOff toLook wallNow lock`, exports `encodeAnim / parseAnim /
      createTabLock / validateState`; state field `bp` (sender is back-pressured: fresh joiners leave). The "two joiners
      both see 5" race cannot happen on the serialized relay; the overshoot rule is tested with a test-only `joinCap`.
- [x] A9 `textfilter.js` + unit test (NETWORK) — `textfilter-unit.cjs` 704 checks green
- [x] A10 remote bodies, LOD, crowd, tokens, tags (GAMEPLAY)
      GAMEPLAY stage 1, 2026-12-04: modules built (`arena-world / -remote / -combat / -moves / -wig / -sound.js`),
      NOT yet wired into `levels/arena.js` (A6 / A7 / A10 stay unticked until stage 2). `playtest-arena.cjs --harness`
      green: 123 unit checks (rules, checkHit, 2-3 simulated clients: victim-confirmed hits, KO / respawn, scream
      dodge, wig throw / catch / steal / KO return) + view at 1280×720 and 390×844: fixed world 14 calls / 34.8k
      tris, 5 fake peers ≤ 47 calls / 211k, 19 fake peers 49 calls / 222k. Untested: real net / cosmetics / pieces.
      GAMEPLAY stage 2, 2026-12-04: `levels/arena.js` wires world / remote / combat / wig / sound + arena-net + BUILD
      (map / build / pieces) + cosmetics + arenaui (bind { act, build.cmd }); flying, perms, boss news (3 s debounce),
      jumpscares, chat, idle / hidden-tab, failure cards, practice; `__platy.arena` seam (A14.1). Budget: a heavy built
      map lowers full remote bodies 5 -> 2 (crowd for the rest). `playtest-arena.cjs` (local relay, 2 contexts
      1280×720 + 390×844): 87/87 green, fakePeers(7) + 400-piece map 71 calls / 216k, fakePeers(19) 72 / 225k;
      `--live` (live relay, probe room, ~250 frames) green. A6 / A7 / A10 done pending the lead's review.
- [x] A11 pieces, map persistence in 8 kv sectors, build mode, edits, validation (BUILD)
      BUILD 2026-12-04: modules done, not yet wired. `arena-data / arena-map / arena-pieces / arena-build.js`, with
      22 types and 109 seed pieces. `arena-map-unit.cjs` passes 182/182. `playtest-arena-build.cjs` passes 57/57,
      using a harness page with a mocked kv and a fake relay. Covered: keyboard, mouse and touch at 390x844; every
      type; effects; delete rules; undo; reload; live edits on a second page; forged edits ignored. The full
      400-piece map measures 51,148 tris and 20 calls with shadows; screenshots were read. A tiny live kv smoke test
      on `arenat-*` passed (43 HTTP calls) and was cleaned up. Bell shadow was dropped to stay within 28 calls.
      Open for GAMEPLAY: wire `createArenaBuild` into `levels/arena.js`. That means: `world.setPieces(pieces)`;
      `build.onAction`, `onTap` and `onPointerMove` get first refusal; call `build.update(dt)`; route net `ed`
      events to `build.receive`; supply `may` and `myBoss`. Do not pass `updatePieces`, because the world already
      updates the pieces.
- [x] A12 arena id = `cos.pid`, `online.store()` (UI)
- [x] A13 arena HUD, connection cards, chat, player list / card, boss panel, jumpscares, settings (UI)
      UI 2026-12-04: all built (arenaui.js + CSS); bar, pill, player list, offline card, jumpscare, chat drawn and
      checked in a browser on the stub; boss panel, build palette, wig button, touch chat sheet untested until
      GAMEPLAY / BUILD wire them (leave unticked until then).
- [x] A14 debug seam + every test in A14.3 green, screenshots read
      VERIFIER (gameplay + child UX) 2026-12-04: fresh save -> no buttons; L1 -> Inventory; L2 -> Arena; real click -> name
      dialog -> online, objective + tips, W walks during tips; real keys J / G / B / V / Space / Shift / Esc; click places
      (pad spot refused with "Too close to the spawn pad"); wig comes back alone (G and phone button); fly Up/Down on
      keys and phone; palette NATURE / OBBY / TOOLS; offline card + retry; 7 fake peers + full map worst of 7 views
      72 calls / 216k. FIXED (index.html CSS only, arena-scoped): with every level beaten the HUD overlapped (phone: boss
      bar on the hearts, wig on moves 2-3, move 4 under Scream/Fire/Jump; desktop: Fire + wig + move 4 stacked; desktop
      build: wig over "Place"). Still open: landscape phones (844x390) overlap (bar on objective, moves on round
      buttons); Slap / Pulse sit on the move stick's ring when 6+ round buttons show (services.js layout, as in levels);
      TOOLS tab is empty for the first 5 min; the boss crown over your own head is huge on phones.
- [ ] A15 budgets measured at every hook (all rows met EXCEPT "alone, seed map": see INTEGRATOR below)
- [ ] Phase 3 — integration, `playtest-arena-live.cjs` green against the LIVE relay (two browsers), lead review (integration done and live test green once, 2026-12-04; lead review + second day pending)
      VERIFIER (online + safety) 2026-12-04: 3 real browsers + a raw griefer client on the LIVE relay (probe room, arenat-
      map, cleaned up): looks, moves, chat, fights, boss / grants / fly / build / delete, kv persistence after all left,
      jumpscare rules, mute / block / hide bad words, reconnect, 7-client overflow to room 2: green after fixes. Fixed:
      a griefer's move with yaw 1e300 FROZE every page (arena-net okPos / normYaw, arena-remote wrapA); dropSocket /
      dead socket left a page "online" alone forever (arena-net watchdog); hits from across the map with a claimed `p`
      (arena-combat farFromAttacker); wig catch claims from across the map (arena-wig). Open: a pid thief dethrones the
      boss (dupPid rule as written); "damn" / "hell" are not masked (names.js isRude misses them); phone HUD overlaps.
      INTEGRATOR (final pass) 2026-12-04 — FIXED:
      - boss flicker: arena-net now has hysteresis (A8.7 BOSS_MARGIN 10 s, computed only from the shared states, so
        a late joiner agrees); unit section `hyst` added. Arena.js still debounces the news 3 s.
      - pid thief: only the LATER connection with a copied pid is `dupPid` (A8.3 text changed), so the original
        keeps crown / build / fly. arena-net-unit `dupe` rewritten to test that.
      - "damn" / "hell" (+ goddamn, dammit, bloody, omfg) are now plain curses, whole tokens only (textfilter MILD
        list; "hello", "shell", "Amsterdam", "hellish" untouched); textfilter-unit 705/705.
      - green skin: `fx.bubbles` takes an optional colour (default unchanged for every level); the green platypus
        now gives green bubbles. Crown sparkle every 1.6 s (was 0.7). My own boss crown is drawn at 1.25x, not
        2.2x (it hid the view on phones; others still see it big).
      - `playtest-arena-live.cjs` phase G now RUNS: it looked for __platy.arena on the menu (the arena module loads
        on demand) and called a missing progress.setBeaten; it also equips the wig before entering, places on a
        free spot and warms up before timing moves. Received hate chat is greyed "(message hidden)", no bubble.
      - phone layout: menu INVENTORY / ARENA buttons show their word under the icon (tall phones; icons only
        below 700 px tall); arena landscape phones (844x390) get one row of round buttons, the moves above, the
        wig above them (no overlaps); portrait: the move stick rests higher in the arena so Slap / Pulse are clear,
        Jump no longer sits on the POTION label, the chat log stays left of the move cards and above the stick,
        and the CATCH! / Try online again prompt never sits under the moves or the wig (desktop too). The build
        TOOLS tab says what it is for instead of looking empty.
      TESTS (all green, this pass): playtest --quick; save-unit, save-unit-mg, save-unit-cos; playtest-save;
      playtest-engine4; playtest-mgengine (the earlier menu-scroll failure no longer reproduces); playtest-mgchain;
      playtest-l17; cosmetics-unit + playtest-cosmetics; playtest-inventory; arena-map-unit 182/182 +
      playtest-arena-build; arena-net-unit 114/114 (+4 hyst); textfilter-unit 705; playtest-arena (local relay, 87
      checks, 1280x720 mouse + 390x844 touch). LIVE: playtest-arena-live.cjs on wss://relay.platyfy.com, probe
      room + arenat- map (deleted 8/8): phase N p90 44 ms; phase G (first time it ran) ALL PASS: see each other,
      A -> B move p90 537 ms, chat both ways, victim-confirmed sting, boss agreement, wig caught, boss block reaches
      B live and survives B's reload, 76 frames total. A first live run that same session failed 4 checks; all 4
      were test-script problems (wig equipped too late, a blocked spot, one 2.2 s first move), fixed above.
      Screens read: menu (1280, 390, 360), inventory (390), arena with 2 players (1280 + 390), build palette (mouse +
      touch, landscape), jumpscare, chat sheet, practice at 390x844 / 360x640 / 844x390.
      BUDGETS: fakePeers(5) 78 calls / 184k; fakePeers(7) + 400-piece map 70 / 213k; fakePeers(19) + map 72 / 225k
      (all within A15). OPEN: "alone, seed map" measures ~64 calls / ~118k (A15 says 45 / 80k; world 14 calls /
      35k + pieces 22 / 8k + dummies 6 / 12k + the player, sky and fx). It is inside the CONTRACT 150 / 250k; the
      lead decides whether to relax that row or trim.
      STILL OPEN (honest): when the blaster is unlocked J / left click fire foam, so the sting is only on its own
      button (services.js, shared by every level); landscape menu keeps icon-only Inventory / Arena; on short
      portrait phones (< 760 px tall) the chat log and the "Try online again" prompt can touch while both show; the
      relay-side checks not exercised live (A8.3 back-pressure, idle / hidden-tab kicks, 1008 abuse kick); A15
      "alone" row above. A modified client that claims the crown (state.boss) can keep it while within 10 s of the
      top score (same trust-the-client class as claiming a score). The live test passed ONCE today: the release
      rule wants two passes on different days.
- [ ] Release — `INV_LIVE_RELEASED`, then `ARENA_LIVE_RELEASED` (lead) — flags left as they are
- [ ] A0 measurement gate: `relay-probe.cjs --load 6,4` p90 recorded here before `ARENA_LIVE_RELEASED` (lead)
- [ ] Owner questions open: (1) should Level 17 `won1` also give the Interdimensional Aura? (2) is the `feet` slot
      for the sandals OK? (3) chat curses: masked for everyone (as the relay already does) — OK? (4) a caught wig
      goes back to its owner after 30 s (STORY6 only says "unless somebody takes it") — OK, or should a catcher keep
      it until they are bonked? (5) rooms of 6 (the live relay cannot carry more fighting players; A0) — OK?
      (6) deleted SEED pieces never come back — or should the starting woods / Wobble Run regrow after a day so a
      bad boss cannot leave the map bare?
