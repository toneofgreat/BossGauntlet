# PLATYPUS — LEVELS4.md (binding spec for levels 14–17: the engine round, four levels, two endings, THE END)

This is the only shared knowledge between the parallel builders of this round. Read, in this order:
STORY4.md (the owner's brief, binding: where this file and STORY4.md disagree, STORY4.md wins; tell the lead),
CONTRACT.md (budget, engine rules), LEVELS.md (level framework, `ctx`, player, worlds, input, UI, cinema,
clean-up), LEVELS2.md (health, checkpoints, vehicle, abilities, gear, army, HUD pieces, music, combat,
potions, tribe, dream, jungle, heli), LEVELS3.md (names, run timer, boards, the level 12–13 modules). ALL of
it still applies and is not repeated here. The two newest levels, `src/levels/level12.js` and
`src/levels/level13.js`, are the house style: copy their structure (STEPS list, `hardStop()` at the top of
every beat starter, `gen` guards on every timer, `objective/setHints/tickHints`, `fightKit`, `skipTo`
switch, `state()`).

Part A is the engine work (ONE engine builder, who starts only after the separate SAVE-FIX agent has
finished; tested by `node tools/playtest-engine4.cjs`). Part B is the contract of the new modules, each
owned by one level builder. Part C is the storyboard of levels 14–17, beat by beat. Part D is budget,
tests and release order.

Rules for everything (unchanged): plain ES modules, vendored three.js, no assets, no build step, no new
CDN, no SDK; no per-frame allocations, canvas redraws or geometry rebuilds; InstancedMesh for anything
repeated; every file passes `node --check`; modules never touch the DOM and never add input listeners;
metres, +Y up, characters face +Z locally. Levels feature-detect NOTHING: every function named in Part A
and Part B must exist. Never change the behaviour of anything levels 1–13 use.

Owner preferences (binding in every beat): **every scream fires on ONE tap** (`ab.scream.enable({ ...,
tap: true })`, exactly as level 13's `fightKit`); violence is bloodless (cartoon knock-outs with stars,
robots that spark and power down, toy-like tanks that stall and smoke grey; nobody bleeds, nobody is
shown hurt); no accounts, sign-ups or log-ins, ever; keyboard + mouse + touch for everything; **a child
must always know what to do next**: every playable beat has an objective line (`ui.setObjective`), a world
marker (`fx.beacon` / `ui.setPing`) and hints after 20 s and 45 s without progress. (One deliberate
exception, owner's brief: the hidden baby in level 16 is NOT signposted. Everything else is.)

Owner-brief interpretations made here (the lead confirms or corrects; builders build them as written):
1. The hidden baby behind the bed in level 16 is a **human** baby. The tribe raises it; it becomes a friend
   to a new platypus ("a new Pip for a new platypus"), grows old, dresses up as the wizard, and IS Wizard
   Wobble, who taught the platypus in level 1. The level 1 tutorial and the level 5 lessons are replayed
   from the wizard's side. Pip's death in that ending is the level 5 zoo-glass moment, seen from outside,
   with level 5's restraint.
2. The secret ending is NOT a "beaten" level 16 (no tick, no unlock); it is recorded as its own flag and
   shown as a small wizard-hat badge on circle 16.
3. In level 17 every path ends in THE END: losing the first fight, or winning it and then losing the
   impossible second. Level 17 is beaten either way. There is no retry inside the two fights.

## File ownership

| owner | files (NEW = created by that owner) | shared key(s) |
|---|---|---|
| ENGINE (Part A; one builder, after the save fix) | `index.html`, `src/main.js`, `src/ui.js`, `src/hud.js`, `src/progress.js`, `src/online.js` (only if A9 needs it), `src/services.js` (nothing planned), `src/music.js` (append `define` only, A7), `src/audio.js` (append `sfxBus` only, A7), `src/levels/level13.js` (add `export` to three functions, A8, nothing else), `supabase/schema.sql`, NEW stubs `src/levels/level14.js … level17.js` (placeholder, handed to the level builders), NEW `tools/playtest-engine4.cjs` | — |
| LEVEL 14 builder | `src/levels/level14.js`, NEW `src/day14.js`, NEW `src/sound14.js`, NEW `tools/playtest-l14.cjs` | `"day14"`, `"sound14"` |
| LEVEL 15 builder | `src/levels/level15.js`, NEW `src/robots15.js`, NEW `src/obby15.js`, NEW `src/sound15.js`, NEW `tools/playtest-l15.cjs` | `"robots15"`, `"obby15"`, `"sound15"` |
| LEVEL 16 builder | `src/levels/level16.js`, NEW `src/fort16.js`, NEW `src/tanks16.js`, NEW `src/baby16.js`, NEW `src/sound16.js`, NEW `tools/playtest-l16.cjs` | `"fort16"`, `"tanks16"`, `"baby16"`, `"sound16"` |
| LEVEL 17 builder | `src/levels/level17.js`, NEW `src/mirror17.js`, NEW `src/selfboss.js`, NEW `src/collapse17.js`, NEW `src/sound17.js`, NEW `tools/playtest-l17.cjs` | `"mirror17"`, `"selfboss"`, `"collapse17"`, `"sound17"` |

Level builders must NOT edit the shared engine files (`main.js`, `ui.js`, `hud.js`, `progress.js`,
`online.js`, `index.html`, `services.js`, `cinema.js`) and should not edit the shared modules (`audio.js`,
`music.js`, `fx.js`, `platypus.js`, `friend.js`, `tribe.js`, `jungle.js`, `combat.js`, `wizard.js`,
`actors.js`, `zoo.js`, `dream.js`, `cushions.js`, `kit3.js`, `level13.js`). If something truly cannot be done
without a change there, ask the lead; do not edit. New sounds, music and effects go in the builder's own
modules (A7 says how). The level stubs created by the engine builder belong to the level builders from the
moment they exist.

Reused READ-ONLY, always through `ctx.shared(key, factory)` with the SAME factory every level uses, so one
instance serves every level however they are visited:

| key | factory | used by |
|---|---|---|
| `"jungle"` | `createJungle(ctx)` (`src/jungle.js`) — camp, river, creek, field, `setTime("dawn"|"day"|"dusk"|"night"|"mist"|"storm")` | 14, 15, 16, 17 |
| `"tribe"` | `createTribe(ctx)` — Burra, Tika, Rok, Nib, Moss, the instanced many, food | 14, 15, 16 |
| `"friend"` | `createFriend(ctx)` — Pip | all four |
| `"farlands"` | `createGrove(ctx)` exported from `src/levels/level13.js` (A8) — the grove, the rock, the four stones, `portal.open/close/set/dim`, `letters`, `setLight` | 14, 15, 17 |
| `"babies"` | `createBabies(ctx)` exported from `level13.js` — Pebble, Fern, Dot, `setRobot`, `place`, `goTo`, `show/hide` | 15 |
| `"house"` | `createHouse(ctx, jungle)` exported from `level13.js` — the finished lodge, `interior(on)`, `skipToStage(6)` | 14, 15, 16, 17 |
| `"combat"` | `createCombat(ctx)` (`src/combat.js`) — soldiers, officers, vision, bullets, KOs | 16 |
| `"zoo"` | `createZoo(ctx)` (`src/zoo.js`) — the habitat of levels 2–5 | 16 (secret), 17 (the end) |
| `"wizard"`, `"dummy0..3"` | `getWizard(ctx)`, `getDummy(ctx, i)` (`src/levels/common.js`) | 16 (secret) |

Own instances (not shared, built inside your module) are fine for read-only factories:
`createCushionField(THREE, …)` (level 16 secret ending, level 17 arena), `createPlatypus(THREE, opts)` (the new
platypus of the secret ending, the two selves of level 17), `createHuman(THREE)` (`actors.js`).
`ctx.debug` handles: each level hangs `ctx.debug.levelN = { …its modules… }` as level 13 does.

--------------------------------------------------------------------------------------------------

# Part A — engine (one builder; starts after the save-fix agent is done)

## A0. Hand-over from the save fix

The SAVE-FIX agent fixes the owner's bug first (STORY4.md: skipping the final cutscene of level 7 sends
players home and can kill the page; progress and the name must survive crashes, closed tabs, reloads and
wiped storage, with an account-free way to get a save back) and releases it alone. The engine builder:
- Does not start before that work is in the tree. Reads `src/progress.js`, `src/online.js`, `src/main.js`,
  `src/ui.js` AS THEY THEN STAND and builds on them. Keeps every save-fix behaviour (mirrors, backups,
  checksums, save codes, migrations, whatever it added) and extends it: every new field of A1/A4/A5 must be
  in the same save, the same mirrors and the same transfer code, and must merge sanely when two copies are
  combined (`beaten`, `endings`: OR / union; `best`: the smaller non-zero; `spot`: the newer).
- Writes a 5–10 line note at the top of `tools/playtest-engine4.cjs` naming the save API the levels can rely
  on, and adds it to this file's A5 if it differs from what A5 assumes.
- Applies the lesson of the level 7 bug to every new end (A10).

## A1. Seventeen levels — `src/progress.js`, `src/main.js`

- `LEVEL_COUNT = 17`; `beaten[17]`, `best[17]`; saves of every older version (5, 11, 13 levels, and the
  save-fix format) load unchanged (missing entries false / 0).
- `main.js` `LOADERS`: append `() => import("./levels/level14.js")` … `level17.js`. The engine builder
  creates those four files as stubs from `placeholder.js` (`export const meta = { n, title }` +
  `createLevel(ctx) { return createPlaceholderLevel(ctx, { n, title, ground, rock }) }`) so the chain is
  playable before the levels land; the level builders replace the bodies.
- `meta.title`: 14 `"ANOTHER DAY"`, 15 `"THE FALL"`, 16 `"THE MILITARY BASE"` (level 10 is already
  "THE BASE"), 17 `"YOURSELF"`.
- **LIVE_RELEASED policy** (unchanged mechanism): local / any host other than `platyfy.com` shows all 17
  (`RELEASED = LEVEL_COUNT`). On platyfy.com `LIVE_RELEASED` stays **13** in the engine release (circles
  14–17 visible, locked, padlocked, "nope" shake) and is raised by the lead to 14, 15, 16, 17 one release at
  a time as each level passes its tests (D3). The existing load rule ("a level beaten before the next one
  was released still opens it once it is") stays; for 16 → 17 it counts only a NORMAL-ending win (A4: only
  the normal ending marks level 16 beaten, i.e. `beaten[15]` in the 0-based array).
- New progress fields (optional on load, saved in the same key and mirrors):
  `endings: { "16": ["normal"|"secret", …], "17": ["lost1"|"won1", …] }` (strings, unique, max 8 per level).
  API:
  ```js
  progress.setEnding(n, name)        // records it (idempotent), saves; returns true the first time
  progress.hasEnding(n, name) -> bool
  progress.endings(n) -> string[]    // a copy
  ```
  `reset()` clears them too.

## A2. The main screen — 17 circles (`index.html`, `src/ui.js`)

Colours of 14–17 (CSS classes in `index.html`, the same variable scheme as `.lvl.lava` / `.lvl.violet`):

| n | class | ring / fill | idea | CSS-only flourish (no JS, no per-frame work) |
|---|---|---|---|---|
| 14 | `dawn` | ring `#ffc2d4`, `--hi rgba(255,150,180,.96)`, `--lo rgba(196,70,110,.9)`, glow `rgba(255,143,177,.42)` | a sunrise pink: a normal happy day | a slow warm sweep across the fill (`background-position` keyframes, 9 s) |
| 15 | `cyan` | ring `#9ef4ff`, `--hi rgba(40,220,236,.96)`, `--lo rgba(8,104,128,.9)`, glow `rgba(24,200,216,.42)` | electric robot cyan, the fall | two faint horizontal scanlines drifting down (`::before`, repeating-linear-gradient, 6 s) |
| 16 | `camo` | ring `#c9d68c`, `--hi rgba(140,156,70,.96)`, `--lo rgba(62,74,28,.92)`, glow `rgba(127,143,58,.42)` | olive army | a faint diagonal camo blotch pattern (`::before`, 3 radial-gradients, opacity .18); the SECRET badge (below) |
| 17 | `mirror` | fill near-black `--hi #2a2a34`, `--lo #0c0c10`, ring `#e8e8f2`, glow `rgba(220,220,240,.30)`, `--txt #f4f4ff` | a black mirror: yourself | a silver sheen sweep every 7 s (`::before`) and a thin pale diagonal SCAR line across the circle (`::after`, 1.5 px, `rgba(255,255,255,.35)`) |

- As built: each flourish lives in an inner `<i class="fx">` of the button (`.fx`, and `.fx::after` for the scar), not
  in the button's own `::before` / `::after`: the save fix's "continue" chip is `.lvl.resume::before` and `::after` is
  the outer ring of every circle. Short screens (height <= 430) use 9 + 8 at 48-60 px.
- Badges (inside the circle button, like `.tick` and level 4's `.flame`): circle 16 gets `<i class="hat">`
  (a 22 px wizard-hat SVG, violet with a star) shown when `progress.hasEnding(16, "secret")`, top-left,
  `aria-label` on the button becomes "Level 16, secret ending found". Circle 17 gets `<i class="star">`
  (silver) when `hasEnding(17, "won1")` ("you beat yourself once"). Both pop in with the tick's animation.
- Layout (replace the 13-circle rules; keep every other rule):
  - **≥ 1280 wide (desktop): one row of 17.** `.lvl { width: clamp(50px, calc((100vw - 48px - 16 * var(--g)) / 17), 80px); aspect-ratio: 1 }`
    with `--g: clamp(8px, 1vw, 18px)`; label font scales with the circle (`.n` = 0.36 × width via
    `font-size: calc(var(--w) * .36)` using `--w` set to the same clamp). At 1280 px the circles are ≈ 58 px.
  - **Tablet / landscape (701–1279 wide, and any height ≤ 430): 9 + 8** — show `.brk.b9` only;
    `.lvl { width: clamp(52px, calc((100vw - 40px - 8 * 18px) / 9), 76px) }`, `#levels { max-width: 900px; gap: 26px 18px }`.
  - **Portrait phone (≤ 700 wide): 5 + 4 + 4 + 4** (1–5 / 6–9 / 10–13 / 14–17) — show `.brk.b5`, `.brk.b9`,
    `.brk.b13`; 62 px circles, `gap: 24px 11px`, `max-width: 380px`; on phones shorter than 640 px:
    54 px, `gap: 18px 10px`, wordmark moved up (`top: 4vh`).
  - Markup: add `<i class="brk b13"></i>` after circle 13; `.brk.b7` is no longer used by any layout (keep
    the element, `display: none` everywhere). The NAME and TROPHY buttons must still never cover a circle
    (test at 1280×720, 1024×768, 812×375, 390×844, 360×640).
- Unlock animation, padlock, tick, "nope" shake, keyboard focus order 1 → 17, `ui.menuGo(n)` swell: all
  work for 14–17 exactly as for 1–13 (`el.lvl` is built from the DOM, so it is markup + CSS).
- Leaderboards (`ui.js`): tabs `1 … 17` (loop bound and arrow-key clamp use `LEVEL_COUNT`, not 13);
  `TAB_COLOR` gains `"#ff8fb1", "#18c8d8", "#7f8f3a", "#c9c9d6"` (17 is a dark-text tab). Tab 16's board shows
  normal-ending times only; tab 17's board shows "won1" runs only (A4). The tab row scrolls on phones (it
  already does) and must show the selected tab.

## A3. Title cards and end cards

| level | title card | end card text (`cinema.endCard(text, { sub })`) |
|---|---|---|
| 14 | `LEVEL 14` / `ANOTHER DAY` | text **"THE FAR LANDS PORTAL OPENED… BY ITSELF."**, sub `LEVEL 14 COMPLETE` |
| 15 | `LEVEL 15` / `THE FALL` | text **"YOU CAME BACK FROM THE FAR LANDS."**, sub `LEVEL 15 COMPLETE` |
| 16 normal | `LEVEL 16` / `THE MILITARY BASE` | text **"PIP SLEPT ALL NIGHT."**, sub `LEVEL 16 COMPLETE` |
| 16 secret | — | text **"THE WIZARD WAS THE BABY ALL ALONG."**, sub `SECRET ENDING` |
| 17 | `LEVEL 17` / `YOURSELF` | text **"THE END"**, sub `""` (nothing else; hold 4 s) |

The run card on the main screen after a secret ending reads "Secret ending found!" (gold) instead of the
time, and after level 17 "THE END" with the time underneath (dim). All other run-card behaviour is unchanged.

## A4. Endings — `ctx.setEnding` (the Level 16 two-ending API, also used by 17)

```js
ctx.setEnding(name, { unlock = true, board = true, beat = true })
// call ONCE before the level's end card (win()). name: "normal" | "secret" | "lost1" | "won1" | any short id.
//   beat   false = the level is NOT marked beaten (no tick)           (16 secret)
//   unlock false = the next level is NOT unlocked                       (16 secret)
//   board  false = the run time is shown but not saved as PB, not submitted to the board
```

Engine behaviour:
- `setEnding` stores a pending ending on the active run (cleared on every `startLevel`, `quit`, `leave`).
- The `cinema.endCard` wrapper's `finishRun()` reads it: `board: false` → result marked `{ ending: name,
  noBoard: true }`; PB not set; nothing submitted; the run card shows the A3 text.
- `ctx.complete()` (unchanged signature) → `leave(true)` reads it: `progress.setEnding(n, name)` always;
  `progress.beat(n)` only when `beat !== false`; the unlock of `n + 1` only when `unlock !== false` (split
  `beat(n)` into "mark beaten" and "unlock next"; `beat(n)` alone keeps its old behaviour for levels 1–15).
  The menu's unlock animation plays only for a real unlock; a newly recorded secret plays the hat badge
  pop-in + `audio.levelUnlock` instead.
- No ending set → exactly today's behaviour (levels 1–15 and every old call path).
- Level 16: normal = `ctx.setEnding("normal")` (defaults: beaten, unlocks 17, on the board); secret =
  `ctx.setEnding("secret", { beat: false, unlock: false, board: false })`.
- Level 17: lost the first fight = `ctx.setEnding("lost1", { board: false })`; won the first, lost the
  second = `ctx.setEnding("won1")`. Both beat 17; there is no level 18 to unlock.
- Debug seam: `__platy.state().ending` (pending), `state().progress.endings`, `__platy.setEnding(...)`.
- As built: `ctx.setEnding` returns true when accepted (false outside a level, for a bad name, or after the win was
  already saved - then it only records the ending and warns). `ctx.ending` reads the pending name (or null), so a level
  can pick its end card text from it. `progress.beat(n, { beat, unlock })` is the split; `beat(n)` alone is unchanged.

## A5. Resume spots (crash / reload mid-level)

The owner's complaint is lost progress after a crash. For 14–17 (long levels), the engine gives levels:
```js
ctx.saveSpot(name)   // the level calls it at every checkpoint / beat start with its skipTo name
```
If the save fix already built mid-level resume, `ctx.saveSpot` is a thin wrapper over it. Otherwise:
`progress` stores `spot = { level, name, t }` (only for the level being played; cleared on complete/quit),
and on the main screen an unbeaten circle with a spot shows a small chip under it "▶ continue"
(48 px target). Clicking the circle with a spot opens the existing swell pick (like level 4's
NORMAL/HARD) with `CONTINUE` and `FROM THE START` (keys 1/2). CONTINUE = `startLevel(n)` then, once the
level is running, `level.skipTo(name)` (the run counts as assisted: no PB, no board — the timer note says
"(resumed — not on the board)"). Spots never point inside the level 17 fights (the level calls
`saveSpot` there only for `"wake"`), and never inside the secret-ending chain of 16 after `"raise"`.

**As built (engine round):** the save fix already had mid-level resume (`progress.setCurrent / current /
clearCurrent`, the doc's `cur`), so `ctx.saveSpot(name)` is a thin wrapper over it: it saves `{ lv, at: name }` at once
(name = a skipTo name, `/^[a-z0-9_]{1,24}$/i`; `saveSpot(null)` clears it), and from the first call on the engine stops
guessing the spot from `state().step` for the rest of that run (the old once-a-second guess stays for levels that never
call it). The circle shows the save fix's green ▶ chip (bottom-right) and its CONTINUE / START OVER pick (keys 1 / 2);
CONTINUE = `startLevel(n)` then `level.skipTo(name)`, marked assisted (no PB, no board; the run card says
"practice - not saved"). Beating the level, or any ending, clears the spot. Endings live in the same document as flags
`"16.end_secret"` (so every copy, the cloud record and the save link carry them; flags merge by max = a union); the
save CODE alone brings back the highest level beaten but not the endings (the cloud record / save link do).

## A6. Player physics opt-ins (for the level 15 obby; inert unless a world or level asks)

In `main.js`, all default to today's behaviour and are reset in `resetPlayer()`:
- `player.jumpV` (default 6.0) and `player.gravity` (default 17): read every frame instead of the
  constants.
- `player.kDampAir` (default 7): knock-back damping while airborne (`kx/kz *= exp(-kDampAir·dt)`); the
  grounded damping stays 7. Lets a rope release carry its momentum.
- `world.fallOff = true`: while grounded, if `floorAt(x, z) < player.y − 0.35` the player becomes airborne
  (`grounded = false`, `vy = 0`) and may still jump for `world.coyote` seconds (default 0.1) — walking
  off an edge falls instead of snapping down. `floorAt` must tolerate a world `heightAt` that returns a
  large negative number (−100) over the void (no `-Infinity`, no NaN).
- `world.killY` (number) + `world.onFall()`: when `player.y < killY` the engine calls `world.onFall()` once
  (re-armed by `teleport`); the obby calls `ctx.health.kill({ kind: "fall" })` → `checkpoint.respawn`.
- Jump buffer 0.12 s (LEVELS3 A8) applies here too; landing on a platform that moves (`world.carryAt(x,
  z, out) -> bool` writing `out.dx/dz/dy` per frame) moves the grounded player with it. Optional
  for the world; when absent nothing changes.
Tests (engine4): a world stub with a 1 m step off a ledge falls (not snaps), coyote jump works, killY
fires `onFall` once, `jumpV = 7` reaches 1.44 m, `kDampAir = 1` keeps 80 % of `kx` after 0.2 s,
`carryAt` moves the player, and levels 1–13's quick test is byte-for-byte unaffected (`--quick` passes).

## A7. Sound and music hooks for builders' own modules (append-only)

- `audio.sfxBus()` → `null` before `resume()`, else `{ ctx, input, verb, white, pink, setEar? }`: `input`
  is a GainNode feeding the SAME bus as every other sound effect (so mute, the master compressor, limiter,
  soft clip and the heart-drop duck apply), `verb` the shared reverb send. Same shape and lifetime rules as
  `musicBus()`. Nothing else in `audio.js` changes.
- `music.define(name, def)` (and the module-level export `defineMusicState(name, def)`): `def` is a state in
  the exact `DEFS` format of `music.js` plus `bpm` (and optional `phased: true` = `setPhase` drives it like
  `"boss"` / `"inferno"`). It compiles the forms once (`compileForm`), adds the entry to `DEFS` and
  `MUSIC_STATES`; re-defining an existing name is ignored (returns false). After it, `music.play(name)`,
  `setIntensity`, `setPhase` work as for built-in states, inside the same 28-voice budget.
- Builder modules `src/soundN.js` export `createSoundN(ctx)` (shared key `"soundN"`) that: (a) on build
  calls `ctx.music.define(...)` for the level's states (data only); (b) exposes one function per new sound,
  each synthesised lazily on `audio.sfxBus()` (a no-op while it is null), ≤ 12 voices, every node stopped
  and disconnected after use, beds with `{ stop() }` handles (the level 12/13 `bed()` convention);
  (c) never schedules anything per frame except beds' own `update(dt)` if they need one (≤ 0.05 ms).
  Existing sounds are reused by name from `ctx.audio` (`gunshot`, `aimWarn`, `bulletWhiz`, `ricochet`,
  `explosion`, `siren`, `truckEngine`, `guardVoice`, `punch`, `bodyFall`, `robotServo`, `robotLaser`,
  `robotBeep`, `rocketBurst`, `babyChirp`, `portalHum`, `portalOpen`, `portalKnock`, `stoneTurn`,
  `scream`, `screamCharge`, `glassShatter`, `heartDrop`, `sadTheme`, `wizardBlip`, `wizardMotif`,
  `lullaby`, `snore`, `campFire`, `eatCrunch`, `splash`, `ballBounce`, `crowd`, `tribeCheer`,
  `tribeChirp`, `morningBirds`, `cricketNight`, `firefly`, `clockTick`, …). Existing motifs (`platypus`,
  `pip`, `pipSad`, `wobble`, `king`, `magmor`, `home`) and stingers (`victory`, `defeat`, `checkpoint`,
  `discover`, `danger`, `phase`, `illusion`, `glitch`, `babies`, …) are reused; new stingers are one-shot
  sfx in `soundN.js` with `music.duck(0.5, len)` around them.

## A8. `src/levels/level13.js` — three exports (the only edit allowed in that file)

`function createGrove` → `export function createGrove`, same for `createBabies` and `createHouse`. No other
change (behaviour, names, order). Level 13's own `ctx.shared("farlands" | "babies" | "house", …)` calls stay,
so whichever level touches a key first creates the one instance. Levels 14–17 `import { createGrove,
createBabies, createHouse } from "./level13.js"`. Test: `playtest-l13.cjs --extras` still passes.

## A9. Boards and the server rules

- `supabase/schema.sql`: `level between 1 and 17` everywhere it says 13; `level_rules` rows
  `(14, 240000), (15, 420000), (16, 360000), (17, 180000)` (placeholders; each level builder measures its
  fastest bot run with cutscenes skipped and sets 70 % of it before release, D2). The relay / fallback
  (`platyfy-online.js`, boards `platypus-l14…l17`) needs no change; `online.js` needs none unless it
  clamps levels to 13 (check; if so, `LEVEL_COUNT`).
- `finishRun` never submits a `noBoard` result (A4) and never a resumed run (A5).

## A10. End-of-level safety (the level 7 lesson, binding on every level of this round)

The engine already routes the end through `leave()`. Levels must make it impossible to break:
- `win()` is idempotent: `if (step === "done" || step === "boot") return;` then `hardStop(); step = "done";`
  then exactly one `cinema.endCard(…, () => ctx.complete())`.
- A final cutscene's `onSkip` and `onDone` both lead to the SAME single function that calls `win()`
  (guarded by `gen`). Skipping never calls `ctx.complete()` / `ctx.quit()` directly, never navigates,
  reloads, opens a window, touches `location` / `history`, or clears storage.
- Long final sequences (16 secret, 17 collapse) are built as several short `cinema.play` sequences
  chained by `onDone`, each skippable once seen; a skip in the middle jumps to the next sequence, not
  past the save. `progress` is saved by the engine before the menu shows (A4) — a level never writes
  progress itself.
- `playtest-lN.cjs --extras` must include "skip the final cutscene" (hold Enter through it) and assert:
  mode returns to `"menu"`, the page is still alive (`__platy` answers), `progress` contains the result, no
  console error.

## A11. Engine test — `tools/playtest-engine4.cjs`

Menu at 5 viewports (screenshots `engine4-menu-<w>x<h>.png`, every circle fully visible, no overlap with
NAME / TROPHY, rows as A2), unlock chain 13 → 14 → … → 17 via `win()` (each unlock animation), the
endings API against the stub of 16 (`setEnding("secret", {beat:false, unlock:false, board:false})` →
not beaten, 17 still locked, hat badge visible, run card text; then `setEnding("normal")` → beaten, 17
unlocks), `setEnding` on 17 (`lost1` → beaten, no board submission in a mocked online; `won1` → submitted,
star badge), A5 resume (spot set, reload the page, chip shown, CONTINUE reaches the spot, run assisted),
A6 physics stubs, A7 (`define` a tiny state and play it; `sfxBus()` non-null after a gesture), A8 (level
13 still loads), LIVE_RELEASED gating with a faked `platyfy.com` hostname (14–17 locked), migration of
13-level and save-fix-format saves, the board tabs 1–17, and `node tools/playtest.cjs --quick` passing.

--------------------------------------------------------------------------------------------------

# Part B — new modules (contracts)

Every world follows the LEVELS.md A4b world interface (`name`, `group`, `colliders`, `confine`, `env`,
`heightAt`, `surfaceAt`, `waterAt`, `update(dt)`, `reset()`, `onFootstep`, `onJump`, `onLand`) and LEVELS2
conventions (`sight`, `hidden`, `lit`, `cover`, `coverPoints` where combat uses it). Points in `P` are
`{ x, y, z, yaw? }`. Every module: `reset()` returns it to its built state; `update(dt)` allocates nothing;
lights follow the LIGHT RULE (no new real lights; glows are emissive / additive).

## B1. `src/day14.js` — the games of a normal day (level 14)

`createDay14(ctx, jungle, tribe, friend) -> day` (key `"day14"`). Props live in one group added to the
jungle group by the level; all props merged / instanced (≤ 10 draw calls, ≤ 25k tris).
Each game: `day.games.<name>.start(onDone)`, `.stop()`, `.state()`, nothing can be lost, a counter on the
HUD (`ui.setQuests`), Pip and the tribe take part.
- `breakfast`: three food sources around the camp: CRAYFISH in the creek shallows (3 dark shapes under the
  water; dive (hold Space) and touch one = caught), BERRIES (a bush; Tail Slap it and 6 berries drop —
  pick one up with E), FIGS (the fig tree's low branch; jump under it twice and one falls). Carry each to
  the fire log (Hold / E carries one thing, `platypus.setCarry`). 3 delivered → `onDone`.
- `boats`: leaf-boat race on the creek: pick a big leaf at the palm (E), launch it at the creek head (E).
  Boats drift at 0.6 m/s along the creek's centre line (`jungle.creekX(z)`), 40 m to the plunge pool.
  Tail Slap (L) the water within 2.5 m behind YOUR boat = a splash push +1.4 m/s decaying over 1 s
  (cooldown 0.6 s). Hazards: one rock eddy (a boat in it spins in place until slapped free), a reed
  patch (−50 % speed). Pip's boat is AI (pushes every 1.2–1.8 s). Two races; race 1 Pip wins "by a bill"
  whatever happens (scripted catch-up, she cheers, you get a nuzzle), race 2 is honest but Pip's push
  rate drops 30 % if you are behind at the halfway reed. Winning or losing race 2 both end the game.
- `ball`: tribe ball on the riverbank field: one ball (r 0.22, own physics: gravity 9.8, bounce 0.55,
  rolling friction 1.2 /s, collides with players as circles), two log goals 3 m wide, 14 m apart.
  Running into the ball pushes it along your heading at `player.speed + 1.5` m/s; Tail Slap within 1.2 m
  = a shot at 7 m/s toward where you face (aim assist 12° toward the opponents' goal); a header = jump
  into a ball in the air (+2 m/s up). Teams: you + Pip vs Rok + Tika; Nib is the comic goalkeeper of the
  other side (dives late). First to 3; the other side is capped at 2 goals; after 90 s without a goal the
  keeper "trips". Tribe crowd cheers on goals (`tribeCheer`).
- `hunt`: Pip's treasure hunt: 4 SHELLS hidden at 4 places (by the waterfall pool, inside the hollow log,
  under the fig, on the stepping stones). Pip shows each clue as a PICTURE (a small sand drawing on the
  ground in front of her: a sprite card from one atlas — waterfall, log, fig leaf, stones; no words).
  A shell glints (sparkle every 2 s) within 4 m; walk over it = found; Pip runs ahead to the next clue.
- `dance`: the evening fire dance: a call-and-response rhythm on the level 4 note lane
  (`ui.setTricks([...])`, 4 tricks `spin backflip tailStand wave`, keys 1–4 / trick buttons), 32 notes
  over ~70 s on the `"tribe"` state at 96 bpm, generous windows (perfect ±80 ms, good ±160 ms); misses
  only make Pip giggle; the tribe dances in a ring (village `setMood("dance")` if present, else
  `"cheer"`). Cannot fail.
- `sunset`: the riverbank log seat (`day.P.seat`), sit prompt; returns when the seated cutscene ends.
Points: `day.P = { seat, palm, creekHead, pool, goals:[a,b], field, bush, fig, hunt:[4], fireLog }` (all
derived from `jungle.P` / `jungle.camp` / `jungle.field`, so they match the jungle exactly).

## B2. `src/robots15.js` — the robot babies, for real (level 15 fight)

`createRobots15(ctx, babies, grove) -> robots` (key `"robots15"`). Drives the SHARED babies (read-only API:
`babies.place`, `goTo`, `setRobot(1, s)`, `show`, `hide`, `list[i]`) and adds only what they lack: three
glowing back CORE lights (one instanced mesh, 9 instances: 3 per baby), laser beams (3 pooled, as level
13's `buildBeams`), magnet rings, rocket flames (instanced, 6), a stacked "tower" pose (`babies.place`
with heights).
```js
robots.start(phase 0|1|2, onPhaseDone)   // 0 = Pebble alone, 1 = Fern + Dot, 2 = THE TOWER (all three)
robots.stop(); robots.reset(phase)
robots.hitPlayerStrike(kind) -> "miss"|"clank"|"core"|"down"   // the level calls it from onAction (sting / slap)
robots.scream(x, z, power)              // the level's scream: every robot within 7 m glitches 2 s, turns its back
robots.alive; robots.cores (lit count); robots.onEvent = (type, i) => {}   // "telegraph","fire","overheat","core","down","allDown"
robots.update(dt)
```
- Each robot: 3 back CORES (`cores` lights). Its front is armoured: a hit from the front 140° = `"clank"`
  (sparks `fx.crashSparks`, `audio.metalScrape`, no damage, a small push back). A hit on the BACK while it
  OVERHEATS (after every power use: 2.5 s, steam puffs, its cores glow orange, eyes dim) = one core off
  (`"core"`). 3 cores off = POWER DOWN (`"down"`): eyes flicker, sparks, it sits, curls up, its robot
  shell dissolves into violet mist that streams back into the portal (`fx.dissolve` + a mist ribbon
  toward `grove.P.portal`), then `babies.list[i]` is hidden. Bloodless; they are never shown hurt.
- Powers (all telegraphed ≥ 0.8 s with `fx.telegraph` / `fx.dangerZone` + a sound + the eyes):
  - PEBBLE — LASER EYES: 0.9 s charge (red eye glow, aim line), then a beam that SWEEPS a 70° arc in
    1.2 s at 0.35 m height: jump over it or stand behind one of the four turn-stones (cover). 1 heart.
  - FERN — ROCKET HOP: crouch 0.8 s; a `dangerZone` r 2.2 tracks the player until 0.3 s before the
    launch, then locks; lands = `fx.shockRing` r 2.2, 1 heart + knock 4. Then stuck 2.5 s (overheat).
  - DOT — BLINK + MAGNET: a violet sparkle marks where it will appear (0.6 s), it blinks there (behind or
    beside you), then MAGNET 1.5 s: pulls the player toward it at 2.2 m/s (`player.kx/kz`); walking away
    at full speed holds your ground; touching it = a zap, 1 heart. Then overheat.
  - THE TOWER (phase 2): Dot on Fern on Pebble (1.4 m tall, moves at 1.8 m/s): a laser from the top while
    it rocket-hops (a ring AND a sweep — the sweep is high on landing, duck behind a stone or jump it),
    then all three overheat together for 3 s (the only window). Each window = 1 core of the CURRENT
    bottom robot; when the bottom one's 3 cores are off it drops out, powers down, and the tower is
    one shorter (and 15 % faster). Order: Pebble, Fern, Dot.
- Scream (one tap, cooldown 2.2 s): glitch 2 s + they turn their backs (free core hits if they were
  overheating; otherwise a free 1.2 s back exposure that a hit can use only in phase 0–1).
- AI spacing: never more than one power telegraphing at a time in phase 1 (a token, like combat's fire
  token); 1.5–2.5 s between powers; they keep 3–6 m away when not attacking.
- Budget: ≤ 10 extra draw calls over the babies' own, ≤ 8k tris extra.

## B3. `src/obby15.js` — THE FALL (the Far Lands obby world)

`createObby15(ctx) -> world` (key `"obby15"`, `name: "obby15"`, `fallOff: true`, `killY` per section,
`onFall`). The Far Lands seen for real: an endless violet-gold sky, a sea of slow clouds far below,
floating broken islands far off, a huge pale ring of light on the horizon (the way out). The course runs
from `P.start` along +Z (gentle bends, ≈ 620 m) through TEN sections, each with a checkpoint pad at its
start (`P.cp[0..9]`, flat 4×4 m islands, safe, never fall).

Rendering: every element kind is ONE InstancedMesh for the whole course (stone-glass tiles, blocks,
belts, pads, ladder rails, ladder rungs, rope tubes, timed tiles, the shard pool for crumbling), only the
current section ± 1 visible (`setSection(i)` toggles instance ranges via a per-instance `uOn` attribute,
no rebuilds). Conveyors scroll chevrons in the shader (one uniform per belt group via an instanced
attribute `aBelt` = speed). Crumbling = the tile instance shakes 0.25 s (vertex shader, `aShake` start
time), then drops with gravity and fades (`aFall` start time); 12 shard instances burst from the shard pool.

```js
world.heightAt(x, z)         // top of the solid element under (x,z) at this moment, else -100 (the void)
world.surfaceAt(x, z)        // "tile" | "belt" | "pad" | "boost" | "timed" | "void" ...
world.setSection(i); world.section
world.restore(i)             // every element of section i back in place (respawn); later sections reset too
world.ropes[i]  { x, y, z (anchor), len, a (angle), w (angular speed) }      // pendulum state
world.ladders[i] { x, z, y0, y1, face (yaw of the climbing face), next }
world.carryAt(x, z, out)     // (A6) moving platforms of sections 3 and 10
world.onElement = null       // (kind, i, ev) "step" | "leave" | "boost" | "grab" ... -> the level plays sfx/fx
world.update(dt)             // moves timed / moving / falling elements; ropes when free
```

The level owns the player-side mechanics (ropes, ladders, boosts, belts) in `level15.js` using these
data; the world owns geometry, state and visibility. Tuning (binding; the obby must be fair, then truly
hard). The level sets for the whole obby: `player.maxSpeed = 4.2`, `player.jumpV = 7.0`,
`player.gravity = 17` (apex 1.44 m, airtime 0.82 s, flat jump reach ≈ 3.4 m at full speed),
`player.kDampAir = 0.9`, `cam.wantDist = 5.2`, `cam.pitch = 0.5`. A safe max gap anywhere = 3.1 m flat.

| # | hook | section | elements | tuning | "fall behind" delay |
|---|---|---|---|---|---|
| 1 | `obby1` | EASY JUMPS | 14 tiles 2.6×2.6 m | gaps 1.2–2.0 m, height steps ±0.4 m, straight then a gentle zig-zag | 1.2 s |
| 2 | `obby2` | AROUND BLOCKS | 9 "wraparounds": a 1.0 m wide beam, a 1.6×1.6×2.4 m block standing on it; jump diagonally round the block's corner over the void (1.3–1.6 m diagonal) | L, R, L, R, then two in a row, the 8th block 1.8 m wide, the 9th rotates 0.4 rad/s on its beam | 1.0 s |
| 3 | `obby3` | ROPES | 6 ropes, length 4 m, anchors 5.5 m above the tiles | gaps 5–7 m; ropes 4–6 swing onto MOVING tiles (1.5 m/s, ±2 m) | 1.0 s |
| 4 | `obby4` | CONVEYORS | 8 belts 2.2 m wide, 6–10 m long | with you +3 m/s; against you −2.4 m/s (net 1.8 at full run); sideways 1.8 m/s toward the edge; a belt that flips direction every 2.0 s (arrows flip + click 0.3 s before); jumps between belts of different directions | 0.9 s |
| 5 | `obby5` | JUMP & SPEED BOOSTS | green JUMP PADS (`vy = 11` → apex 3.6 m) up to ledges 3 m higher; yellow SPEED PADS (`maxSpeed 6.5` for 2.2 s, FOV +8°, wind streaks) before 5.0–5.6 m gaps | combos: speed → jump pad → long high jump; last: a speed pad onto a belt running against you | 0.9 s |
| 6 | `obby6` | FLASHING LIGHTS | 12 jumps (gaps 1.8–2.4 m, 2 wraparounds) in the dark | sky and tiles go black; every 1.0 s (on the music beat) a 0.3 s white-violet FLASH lights everything (eased in/out, never a hard square, ≤ 1 flash per second — photosensitivity-safe); tile edges keep a faint 12 % rim glow, the NEXT tile 25 %. `prefers-reduced-motion` → soft 1.0 s pulses instead of flashes, same visibility | 0.8 s |
| 7 | `obby7` | FALLING PARTS | 10 tiles that fall 0.5 s after you touch them (0.25 s shake + crack sound first) | rhythm: never stop; gaps 1.6–2.4 m; two forks (a wrong fork ends on a falling tile over nothing) | 0.6 s |
| 8 | `obby8` | TIMED PARTS | 12 tiles on a clock: solid 1.4 s, gone 1.0 s; 3 groups phase-shifted so a steady jump rhythm works; last 4: 1.0 s on / 1.2 s off | warning: cyan → amber → red with 3 ticks (`clockTick`) over the last 0.6 s, a flicker the last 0.2 s; a tile that vanishes under you drops you | 0.6 s |
| 9 | `obby9` | LADDER FLICKS | 6 pillars with a ladder on one face; the next ledge / ladder is AROUND the pillar's corner, 1.2–1.8 m sideways, 0.5 m up | climb 2 m/s; FLICK (below) to get round; ladders 5–6 need two flicks in a row (ladder → mid-air grab of the next ladder → flick to the ledge) | 0.6 s |
| 10 | `obby10` | THE END | 45 m with one of everything (a rope, a belt against you, a speed pad, a timed pair, a falling run, a final ladder flick) | platforms fall 0.4 s behind you; then the EXIT: a ring of light on a last big island | 0.4 s |

Mechanics and controls (the level implements them; numbers binding):
- **Fall behind you:** when the player stands on a new element, every element they have left starts
  to crumble after the section's delay (above). Elements ahead never fall early (except section 7's
  falling parts). On checkpoint: the previous section's leftovers cascade away in 2 s (pure spectacle).
- **Ropes** (section 3, 10): auto-GRAB when airborne within 0.9 m of the rope's lower 2 m (`audio` rope
  creak, `player.scripted = true`, `platypus.pose("carried")` (the existing dangling-limbs pose) with
  `platypus.group` pitched nose-up along the rope by the level; the model hangs below the grab point).
  The model has no hang / climb / cuddle pose and `platypus.js` is not edited. Available: `pose()` names
  `sit sad limp still curl balance carried scared sneak struggle aim kneel proud wounded`, plus `sleep()`,
  `wakeStretch()`, `nuzzle()`, `tailSlap()`, `trick(name)`, `eat()`, `setCarry()`, `celebrate()`. Swing = pendulum (g 17, damping
  0.15 /s). PUMP: holding forward (W / ↑ / stick up) adds energy toward the swing direction (max
  amplitude 55°); back (S) brakes. RELEASE: Space / jump button → `scripted = false`, `vy = v_t·sinθ + 2`,
  `kx/kz = v_t·cosθ` along the swing plane (with `kDampAir 0.9` the flight carries). For ropes 1–3 a
  release arc indicator under the rope turns GREEN while a release now would land on the next tile
  (computed from the closed-form trajectory); ropes 4–6 show no indicator. Hint after 2 falls: "Let go
  at the FRONT of the swing!".
- **Conveyors:** grounded on a belt → the level adds `belt.speed · dt` along the belt each frame (before
  the engine's step; with `carryAt`). Belts carry the player only, not momentum in the air.
- **Jump pads:** touching a green pad (grounded) → `player.grounded = false; player.vy = 11`, a
  `fx.shockRing` + `boing`. **Speed pads:** yellow chevrons → `player.maxSpeed = 6.5` for 2.2 s, then
  back to 4.2 over 0.4 s; wind streaks (`fx.windStreaks`), FOV +8°.
- **Ladders:** walking or jumping into a ladder face within 0.5 m (facing it ±60°) grabs it
  (`scripted`, the model faces the ladder, `pose("balance")` with `platypus.group` pitched −65° so the
  belly is on the rungs, a small bob per rung, a creak per rung).
  W / ↑ / stick up climbs 2.0 m/s, S slides down 3 m/s; at the top rung you stop (no ledge on top).
  FLICK: hold LEFT or RIGHT (A/D, ←/→, stick sideways) and press Space (jump button) → kick off sideways
  and slightly back: side 4.2 m/s, back 1.2 m/s, up `vy = 5.8`; a ladder within 0.6 m in the air is
  grabbed again (mid-air grab). Space with no direction = hop off backward (2 m/s, `vy` 4). On touch the
  sideways direction is the stick's x at the moment of the tap (the stick stays usable while climbing).
  A ghost arrow shows the flick direction on the first two ladders.
- **Death:** below `world.killY` (6 m under the section's lowest top) → `world.onFall` → the camera stops
  following for 0.5 s (it watches you fall), then `ctx.checkpoint.respawn({ text: "Fell! Try again" })`;
  `restore` = `world.restore(section)` + teleport to the section pad + abilities/timers reset. Under a
  second from the fall to playing again (LEVELS2 A2). No hearts in the obby (`health` on with
  `hearts: false`, hidden), a death counter in `state()`.
- **Assist** (quiet, never announced; per section `tries`): ≥ 5: tiles +10 % size, timed tiles on +0.3 s,
  falling delay +0.2 s, belts −20 %; ≥ 10: also a faint ghost trail of a good path for the next 3
  elements; ≥ 15: one concrete `ui.hint` about the element that killed you last.
Budget: obby world ≤ 45 draw calls, ≤ 90k tris visible (two sections).

## B4. `src/fort16.js` — the military base (level 16)

`createFort16(ctx) -> world` (key `"fort16"`; NOT level 10's `base.js`, which stays untouched). A big
army base in a cleared valley at dusk turning to night: perimeter fence with towers and SEARCHLIGHTS
(additive cones, sweeping), a gate, a MOTOR POOL (tank sheds, fuel drums, a ramp), a long BARRACKS
(interior: 12 bunk beds in two rows, lockers, a corner with a hanging mobile), the YARD (parade ground,
sandbag walls, crates), and HQ (two storeys; upstairs the GENERAL'S OFFICE with a desk, a map wall, a
shelf with the TOY BEAR). Toy-like, chunky and readable, but credible: proper proportions, rivets, weathered
paint, vertex-coloured merges, a baked light map for the floodlights (the `base.js` technique is a good
model: no real lights).
- `P`: `{ edge, overlook, fenceGap, fence:[…], motor, sheds:[2], barracks:{door, beds:[12], gap, basket},
  yard, hq:{door, stairs, office, shelf}, gate, exit, camOverlook, camOffice, camGate }`;
  `P.barracks.gap` = the 0.5 m gap behind bed 12 (the hidden baby); `P.barracks.basket` = where the baby is.
- Interiors are cut-away: the roof of the barracks / HQ fades (`setRoofs(k)`) while the player is inside;
  `sight`, `hidden` (shadows of bunks, tall grass outside, crates), `lit` (searchlights, floodlights),
  `cover` (sandbags, crates, drums; tank shells can DESTROY sandbag cover: `cover[i].break()` — a part id,
  as in base.js), `coverPoints` for soldiers.
- `searchlights[i] { on, angle }` (a light that sees you = instant `seen` +1 for every soldier within 25 m,
  i.e. alert; `combat.seenRate` × 3 while inside a beam), `alarm(on)` (red beacons sweep, `siren`),
  `gate.open(k)`, `gate.blow()` (crumple + dust; no fire), `setNight(k)`.
- Budget: ≤ 45 draw calls, ≤ 120k tris (yard view).

## B5. `src/tanks16.js` — the tanks

`createTanks16(ctx, fort) -> tanks` (key `"tanks16"`). Up to 4 tanks, all INSTANCED by part (hull, turret,
barrel, tracks with scrolling tread shader, road wheels, details): 6 draw calls for all of them, ≤ 6k tris
each. Olive, chunky, friendly rivets, a big star on the side — powerful and loud, never gory.
```js
tanks.spawn(i, x, z, { yaw, route, mode: "patrol"|"guard"|"hunt", heavy: false }) -> tank
tanks.reset(); tanks.alive; tanks.onEvent = (type, tank) => {}  // "aim","fire","blast","mg","climbed","hatch","stalled"
tank = { x, z, yaw, turretYaw, alive, stalled, hatchHits, state, heavy }
tanks.climb(tank) -> bool         // the level calls it on "Climb on (E)" from behind
tanks.slapHatch(tank) -> 0..3     // a Tail Slap on the hatch while on the deck
tanks.screamHatch(tank) -> bool   // the scream into the OPEN hatch: crew out, tank stalls
tanks.update(dt)
```
- Moves along `route` at 2.2 m/s (heavy 1.6), turns 40°/s, never drives through buildings (route points +
  steering around `colliders`). TREADS: in front within 2.0 m while moving → 2 hearts + knock 6
  (`dangerZone` shown 0.6 s before when it starts toward you).
- MAIN GUN: turret turns 35°/s toward the player when in sight; aligned + line of sight → AIM 1.4 s (a
  thin laser sight line + rising whine; at 0.9 s it LOCKS and a `dangerZone` r 2.8 appears at the locked
  point) → FIRE: shell arc 0.5 s → blast r 2.8: 2 hearts + knock 6 (`explosion`, dust, a crater decal; NO
  fire), breaks sandbag cover in the radius. Recovery 2.5 s (barrel smoke). Heavy tank: 2 shells, 0.6 s apart.
- MACHINE GUN: 6 shots 0.1 s apart along a 0.7 s `fx.telegraph` line (1 heart per hit; mercy time means
  at most 1 per burst). Runs at most every 4 s.
- DEFEAT (bloodless): only from BEHIND (rear 120°, outside the turret line): "Climb on (E)" → the player
  is on the deck (`scripted`, follows the hull); the tank tries to shake you: every 2 s a rock with a
  0.5 s tell (the hull dips) — press Space on the tell or fall off (no damage, you land beside it).
  3 Tail Slaps on the HATCH (`slapHatch`) → it pops open, two dizzy crew heads pop up ("whoa…",
  `guardVoice`) → SCREAM (one tap) into the hatch → the crew are knocked out (stars, they slump out over
  the hatch rim and stay put), the engine coughs, grey smoke puffs, the turret droops: `stalled`.
- A shell that lands within 3 m of ANOTHER tank stalls it for 4 s (hatch exposed, a free climb) —
  luring is a valid tactic, never required.
- Assist (as LEVELS2 A2): `tries ≥ 3` aim 1.75 s and MG telegraph 0.9 s; `≥ 6` shells 1 heart.

## B6. `src/baby16.js` — the toy bear, the hidden baby, and the secret ending set pieces

`createBaby16(ctx) -> baby` (key `"baby16"`). Owns these meshes (procedural, ≤ 6 draw calls total in any
scene): the TOY BEAR (a worn plush bear, ≤ 3k tris, felt/plush shader with fuzz rim, a stitched smile, one
button eye slightly loose), the BABY (a human baby in a pale blue blanket, round cheeks, a tuft of white
hair, ≤ 4k tris, a few morph-free poses by bone transforms: lie, reach, giggle, sleep; carried in a
sling on the platypus's back), the BASKET + mobile, a CHILD (≈ 1.2 m, a boy in leaf-and-bark clothes, ≤ 6k
tris, walk/sit/laugh), plus small props for the montage (a wooden staff being carved, the hat being
sewn: a cloth cone).
```js
baby.bear.group; baby.bear.carry(on)                  // on the platypus's back
baby.infant.group; baby.infant.pose(name); baby.infant.giggle(); baby.infant.carry(on)
baby.basket.group; baby.child.group; baby.child.pose(name)
baby.montage = { start(onDone), skipTo(i), stop() }    // B6 montage, 6 shots (Part C 16-S3)
baby.wizardSide = { start(kind "tutorial"|"lessons", hooks, onDone), stop(), state() }  // B6 playable scenes
baby.reset(); baby.update(dt)
```
- `montage`: the tribe raises the baby (6 shots, ≈ 45 s, skippable once seen): (1) the camp at night,
  the baby asleep in a moss bed between Pip and the platypus; (2) the baby's first word to the tribe:
  "Wob… wob…" — Nib laughs: [Wobble!] (that is his name now); (3) the CHILD Wobble playing chase with a
  new, small platypus pup at the river — he is that pup's friend, "a new Pip for a new platypus"; (4) a
  young man's silhouette carving a staff by the fire (seasons pass: leaves fall, snow-white cushion moss,
  blossom); (5) an old man from behind, long white hair and beard — the WIZARD without his hat (the shared
  wizard with `getObjectByName("wizardHat").visible = false`, restored after); (6) he lifts the sewn hat
  and puts it on. Wizard Wobble turns to camera, smiles. (`wobble` motif.)
- `wizardSide.start("tutorial")`: Level 1 FROM THE WIZARD'S SIDE, on its own cushion field instance (white
  studio, as level 1) with 3 dummies (`getDummy(ctx, 0..2)`) and a NEW platypus (own `createPlatypus(THREE,
  { scale: 0.92 })` instance, slightly fluffier, the "new platypus"). The camera is over the wizard's
  shoulder; the player plays the WIZARD by speaking: each beat shows a prompt "Say it (E)" (tap the prompt
  on touch) with the line of level 1's `game.js` in the bubble (the exact level 1 lines: "Ah, there you
  are, little platypus! I am Wizard Wobble." … "Waddle up to that training dummy and give it an ANKLE
  STING. Three good ones!" … "Stand in the stream and fire an ELECTRO PULSE. Each pulse zaps one dummy.");
  after each line the new platypus does it (scripted AI: waddles, jumps twice, three stings, the water
  rises, three pulses). Optional: the player may `gesture` with keys 1–4 (wave, point, cast, cheer) —
  the platypus reacts (looks, hops). ≈ 2 min. `hooks.onLine(i)` for the level.
- `wizardSide.start("lessons")`: the level 5 lessons from the wizard's side, in the dark cavern look of
  level 5 (cushion field instance tinted dark, a faint red glow below, the "8 DAYS" timer prop as a red
  glowing number sprite): lines (wizard voice, typed): "There is still hope." … TAIL SLAP on a dummy
  ("Your tail is as hard as wood. SLAP!"), HOLD on a small cushion ("Pick it up. Carry it. Now throw!");
  the player speaks each line (E) and the platypus performs; the last line, alone, is the level 5 line
  **"There is still hope. The platypus will survive."** ≈ 1.5 min.
- Bloodless everywhere; the baby is always safe, warm and smiling; when soldiers are near it sleeps.

## B7. `src/mirror17.js` — the arena of yourself (level 17)

`createMirror17(ctx) -> world` (key `"mirror17"`). The Far Lands remember the beginning: a round island of
the level 1 cushion quilt (own `createCushionField` instance, cushions white-violet, r 16 playable, the
rim drooping into a void), under a CRACKED sky (a dome with glowing violet fracture lines that widen per
phase: `setCracks(k)`), the camp's portal rock standing at the north edge (a copy prop, split open,
swirling), a ring of shallow WATER that floods in phase 2 (`setFlood(k)`: a ring 0.2 m deep from r 6 to
r 11, `waterAt`; the cushions there sink), a pale moon. `heightAt` honours the cushion squish (as level 1).
- `P = { spawn, portal, centre, camIntro, camWide, camFace, heartFlowers:[6] }`.
- `setScene("night" | "fight" | "after" | "clear")` (behind black or blended): `after` = the cracks fading,
  violet dust drifting, total quiet; `clear` = the sky healed for the second fight, a warm pale dawn.
- `heartFlowers[i].grow()`, `.taken` (a heal pickup the level places: +2 hearts, 2 per phase in fight 1).
- Budget: ≤ 35 draw calls, ≤ 90k tris.

## B8. `src/selfboss.js` — YOURSELF (the scarred self and the new self)

`createSelfBoss(ctx, world) -> { scarred, clean }` (key `"selfboss"`). Two bosses, each an own
`createPlatypus(THREE)` (player variant, 3 draw calls, ≈ 15k tris), driven by its own locomotion (same
speed / jump / gravity numbers as the player, so it moves EXACTLY like you), plus up to 2 AFTERIMAGES
(the same skinned geometry drawn again with a translucent additive material: +2 calls each).
- **Scars** (scarred self only), done on ITS OWN per-instance materials with `onBeforeCompile` (no change
  to `platypus.js`): pale healed scar lines (grey-pink, never red, never wet) computed in the shader from
  the bind-pose position — three diagonal claw scars across the back, a notch out of the bill's edge (a
  darker crescent), a torn tail edge (alpha-tested notch), one eye glowing violet. Fur a shade darker and
  matted (roughness up), a faint violet rim. It is clearly you, clearly hurt long ago, clearly bloodless.
- **Clean self**: the unscarred new you — the player's exact look, a soft warm-white rim glow, calm eyes,
  and under it a faint CLOCK RING decal (12 ticks) that turns.
```js
boss.start(phase 0|1|2); boss.stop(); boss.reset(phase)
boss.phase, boss.hp (0..1 of the current phase), boss.total (0..1 overall), boss.stunned, boss.defeated
boss.hit(kind "sting"|"slap"|"pulse"|"scream", power) -> "miss"|"parry"|"hit"|"stagger"|"phase"|"down"
boss.onAttack = null    // (name, x, z, t) telegraphs for the level's fx / sounds / hint text
boss.onEvent = null     // "phase","parry","clash","rewind","lastScream","down"
boss.clash = { active, need, got, timeLeft }     // the scream clash (below)
boss.update(dt)
```
Fight 1 — the SCARRED self (INSANE but learnable; the boss bar `ui.boss.show("YOU?", 3 segments)`):
- Moves at 3.0 m/s (phase 3: 3.6), jumps like you, never leaves the island, keeps 1.5–5 m from you.
- Its attacks (each telegraphed ≥ 0.45 s and readable — the spur flashes, the tail coils, the bill glows):
  STING DASH (0.45 s tell, lunge 3 m, 1 heart); TAIL SLAP SPIN (0.6 s tell, r 1.6 ring, 1 heart + knock;
  jump it); ELECTRO PULSE (phase 2+, only when YOU stand in water: 0.8 s blue crackle across the water;
  get out or jump; 2 hearts); SCREAM (8 s cooldown, 1.0 s tell with its body bristling: a shockwave ring
  that expands to r 9 at 12 m/s — jump it; 1 heart).
- MIRROR (phase 1): a sting into its FRONT while it is idle is PARRIED 50 % of the time (bill block,
  sparks, it counter-slaps after 0.3 s: jump or back off). Hits from the side/back, or during its 0.7 s
  recovery after any attack, always land.
- SCREAM CLASH: if you scream while it is within 6 m and not stunned, it screams back: both waves meet
  (a bright standing ring between you); `clash` = press SCREAM (R / button, each tap counts) 6 times in
  2.0 s → you win: it is knocked flat and stunned 2.5 s; fail → you are knocked 2 m, 1 heart. Shown with a
  big button ring filling (works on touch).
- Damage to it (per phase hp 1.0): sting 0.06, slap 0.08 (+ stagger 0.8 s), pulse 0.15 (it must be in
  water), scream 0.10 + stun 1.2 s; any hit while stunned / staggered × 1.5.
- Phase 1 "MIRROR" (dry island). Phase 2 "ECHO": the water floods; it ECHOES your last 3 actions 1.0 s
  later (the queued echo is shown as a faint afterimage doing the move first — readable). Phase 3
  "SCARS": two flickering AFTERIMAGES join it (they do the same attacks at 50 % damage, a hit on one
  shatters it into violet glass for 4 s; the real one has the glowing scar eye); the sky cracks wide; it
  screams every 5 s.
- At 0: it kneels, cracks like glass along its scars, and blows away as violet dust (`"down"`).
Fight 2 — the CLEAN self (scripted to be unwinnable; it must FEEL like a real, fair fight):
- It does not mirror: it ANTICIPATES (it steps out of your stings 30 % of the time, more as the fight goes
  on), faster (3.6 m/s), hits for 1.5 hearts, every attack telegraphed exactly like fight 1 (no cheap shots).
- It takes REAL damage (flashes, staggers, numbers on the bar `ui.boss.show("YOU", 1 segment)`). When its hp
  reaches 0.40 it REWINDS: its clock ring blazes, the world shimmers, everything that broke un-breaks,
  sound runs backwards for 1.5 s, and its bar sweeps back to full (yours does not). It does this twice. The
  third time it reaches 0.40 it catches your next sting in its bill (a perfect parry, slow motion 0.6 s),
  looks at you — and does THE LAST SCREAM: an arena-wide white wave that cannot be dodged → the player
  falls. Fail-safe: 150 s into fight 2, it rewinds once more and goes straight to THE LAST SCREAM.
- The rules are shown, not hidden: after the first rewind a caption (the level's) [It… turned back time.]
- Budget: both bosses never on screen together; boss + 2 afterimages ≤ 9 draw calls, ≤ 40k tris.

## B9. `src/collapse17.js` — time and space collapse

`createCollapse17(ctx) -> collapse` (key `"collapse17"`). `collapse.play(world, onDone)` (≈ 9 s, real time,
skippable once seen), `collapse.stop()`, `collapse.reset()`.
- The look, all procedural, inside the budget: time scale ramps 1 → 0.05 over 2 s (`ctx.setTimeScale`),
  colour drains (`cinema.tint("grey", k)`), the sky dome shatters into a SHARD FIELD (one InstancedMesh
  of 600 triangles textured with the sky colour, flying outward and spinning, then imploding into a
  point of light), the cushion quilt peels upward in rings (world uniform), a double CLOCK RING (two
  thin additive rings with ticks, one turning each way, faster and faster) grows around the player, the
  horizon folds (a vertex-shader warp of the far cloud sea), sound: everything reverses (a reverse swell
  of the level's music via `music.duck` + `sound17.reverseSwell()`), then a tape stop to silence, one
  heartbeat (`heartDrop`), and white (`cinema.fade("white", 1.2)`).
- ≤ 6 draw calls, ≤ 20k tris, ≤ 0.6 ms CPU on UHD 620. No screen pass beyond the existing merged one.

--------------------------------------------------------------------------------------------------

# Part C — the storyboards (binding, beat by beat)

Each beat lists: **hook** (`skipTo(name)`: must exist, start that beat from a clean state with health,
abilities, gear and world as a fair playthrough would have them, call `ctx.saveSpot(name)` unless stated),
**objective**, **mechanics / controls**, **world**, **music**, **checkpoint**. Every cutscene is skippable
once seen (`skippable: progress.isBeaten(n)` by the engine) and A10 applies to every end. All four levels
start with `cinema.titleCard({ kicker: "LEVEL N", title: meta.title })` and a 2-line recap card. Abilities
available from level 13 on: Sting (J / left mouse / green), Tail Slap (L / slap button), Hold (H), Scream
(R / scream button, ONE TAP), Electro Pulse (K / right mouse / blue, only in water); the gear of level 10
(`ctx.gear.wear("body", "suit", { armor: 0.25 })`) and the blaster (`ab.shoot`, F / fire button) in 16.

## Level 14 — ANOTHER DAY (≈ 10–12 min; calm, nothing can be lost; no health, no enemies)

Recap card: "Everyone sleeps somewhere safe and cozy now. The portal is closed. Today is just… a day."
World: `jungle` camp with the finished `house` (`house.skipToStage(6)`, `house.interior` when inside),
`tribe` village calm, `friend` Pip. Light walks through the day: `dawn` → `day` → `dusk` → `night`
(`jungle.setTime(name, 20)` blends between beats). Music: `chill` / `tribe` / `lullaby`, plus a new
`"sunday"` state in `sound14.js` (D major, 92 bpm, ukulele-like pluck, marimba, soft claps, Pip's theme as a
whistle in the B section; layers pluck → + bass → + claps → + whistle → + strings) used for the games.

1. **`wake`** — dawn, inside the house (roof cut-away), everyone asleep, morning birds. You wake (eye
   blink, `platypus.wakeStretch()`). Objective **"Wake up Pip"**: walk to her bed, prompt "Nuzzle (E)" —
   she yawns, stretches, giggles, nuzzles back. Tribe stirs (Burra already at the fire). Music `lullaby`
   0.3 → `chill` 0.3.
2. **`breakfast`** — objective **"Get breakfast 0/3"** (B1 `breakfast`: crayfish, berries, fig; markers
   on all three sources; carried items show on your back). At the fire log: prompt "Eat with Pip (E)" →
   both eat (`platypus.eat()`, `friend.eat()`, `eatCrunch`). Music `sunday` 0.3.
3. **`boats`** — `setTime("day")`. Objective **"Race leaf boats with Pip!"** then **"Splash your boat
   along! (L)"**. B1 `boats`, 2 races. Music `sunday` 0.6.
4. **`ball`** — noon. Objective **"Play tribe ball: score 3 goals"** (HUD `Goals 0/3`). B1 `ball` with
   Rok, Tika, Nib. The tribe watches from the field edge and cheers. Music `tribe` 0.7.
5. **`hunt`** — afternoon. Objective **"Find Pip's 4 shells"** (`Shells 0/4`; Pip's picture clues). Music
   `sunday` 0.5.
6. **`feast`** — dusk (`setTime("dusk")`), the fires lit, the whole tribe eats together (the instanced
   many at the spots, food on leaves). Objective **"Dance at the fire!"** (B1 `dance`, keys 1–4 / trick
   buttons, cannot fail). Music `tribe` 1.
7. **`sunset`** — objective **"Watch the sunset with Pip"**: walk to the riverbank log, prompt "Sit (E)"
   → cutscene (≈ 30 s): the sun goes down over the river, the sky turns gold-pink-violet, stars, first
   fireflies; Pip leans on you; Pip [Can every day be like this?] — you answer with a nuzzle (`platypus.nuzzle()`); Pip's
   theme on the whistle, motif `pip`. `setTime("night")`.
8. **`bed`** — objective **"Go to bed"**: into the house, find your moss bed; Pip curls up beside you
   (both `sleep()`, placed side by side as level 13's `cozy` does), the lantern dims, snores, fade. Music `lullaby` → silence.
9. **`portal`** — the final cutscene (≈ 40 s, three short `cinema.play` sequences chained, A10):
   (a) the empty GROVE at night (`toGrove`, `grove.setLight("night")` if present, else `"dusk"` with a dark
   env), wind; the four stones TURN BY THEMSELVES one by one (`stones[i].setFace(ANSWER[i])`, `stoneTurn` ×4),
   the letters glow **FAR LANDS PORTAL** (`grove.letters(1, 2)`), the rock splits and the portal OPENS BY
   ITSELF (`grove.portal.open(4)`, `portalOpen`, `portalHum` rising); (b) violet light spills between the
   trees toward the camp; inside the house the platypus's eye opens (eye blink, `cinema` eye), violet
   light crawls over the wall; Pip sleeps on; (c) back at the portal: in the swirl, three SMALL shapes with
   glowing eyes, very still. Hard cut to black, one robot beep. → `ctx.setEnding` not used →
   `win()` → end card **"THE FAR LANDS PORTAL OPENED… BY ITSELF."** / `LEVEL 14 COMPLETE`.

Hooks: `wake breakfast boats ball hunt feast sunset bed portal`. Checkpoints: none needed (nothing can be
lost); `saveSpot` at each beat. Budget: camp + house + tribe + day props ≤ 110 draw calls (D1).

## Level 15 — THE FALL (≈ 20 min; a hard fight, then a long hard obby; checkpoints everywhere)

Recap card: "The Far Lands Portal opened by itself in the night. Something small is standing in it."
Kit: hearts 6 for the fight (`health.enable({ max: 6, hearts: true, regen: 0.2, regenDelay: 6 })`),
Sting, Tail Slap, Scream (one tap, cooldown 2.2 s); gear suit. Music: new states in `sound15.js`:
`"robots"` (bpm 156, D minor; toy-piano Pip theme glitching as in `chase`, 808s, bit-crushed arps, a
`phased` state: phase 0 lean, 1 + drums, 2 full + choir pads) and `"fall"` (bpm 132, F♯ lydian over D,
the Far Lands' detuned shimmer: airy plucks, a driving kick from section 4, a rising string line per
section; intensity = section / 10; section 6 strips to kick + flashes on the beat; section 10 full).

1. **`alarm`** — morning, the camp in alarm (`village.setMood("alarm")`), the portal's hum carries over
   the trees. Burra [It opened by itself. That has never happened.] Pip, scared, holds your side.
   Objective **"Go to the grove"** (marker). Walk with Pip and Burra. Music `farlands` 0.3.
2. **`arrive`** — cutscene: in the grove the portal swirls; three small figures step out — PEBBLE, FERN and
   DOT, robots now, eyes glowing (`babies.show`, `setRobot(1, 0)`, `robotServo`). Not an illusion this
   time: the ground cracks under their feet. Pip [Those aren't babies. They were never babies.] Burra
   pulls Pip back behind the stones. Title text "THE ROBOT BABIES". Checkpoint `fight1`.
3. **`fight1`** — objective **"Stop Pebble: hit its back when it overheats 0/3"**. B2 phase 0 (laser eyes,
   the four stones are cover). Hints: 20 s "Wait for it to OVERHEAT, then hit its glowing back!"; 45 s
   "Scream (R) to make it turn around!". Music `robots` phase 0. On `"down"`: Pebble powers down and
   streams back into the portal as mist.
4. **`fight2`** — objective **"Stop Fern and Dot 0/6"**. B2 phase 1 (rocket hop + blink/magnet, one power
   at a time). Music phase 1. Checkpoint `fight2`.
5. **`fight3`** — they climb on each other: THE TOWER (B2 phase 2). Objective **"Bring down the tower
   0/9"**. Music phase 2. Checkpoint `fight3`. Assist (A2 of LEVELS2): `tries ≥ 3` +2 hearts and
   telegraphs +25 %; `≥ 6` +50 %. On `"allDown"`: silence, the last mist enters the portal.
6. **`pull`** — cutscene: the portal roars and PULLS (wind toward it, leaves, `fx.windStreaks`); Pip
   grabs your tail — slips; Burra shouts [Hold on!]; you are dragged in. White. You fall through violet
   sky… and land on a floating stone. Card: **"THE FAR LANDS"**. `ctx.setWorld(obby15)`, the obby kit
   (B3 numbers), `health` hidden.
7. **`obby1` … `obby10`** — the obby (B3 table, in this exact order: easy jumps → around blocks → ropes →
   conveyors → jump boosts & speed boosts → flashing lights → falling parts → timed parts → ladder flicks →
   the end). Each section starts on its checkpoint pad (`checkpoint.set("obbyN", { label: "Checkpoint N/10" })`,
   `saveSpot("obbyN")`). Objective per section, always with the control in it:
   1 **"Jump across! (Space)"** · 2 **"Jump AROUND the blocks"** · 3 **"Swing on the ropes — let go with
   Space!"** · 4 **"Ride the conveyors"** · 5 **"Green pads jump, yellow pads run!"** · 6 **"Jump when
   the light flashes"** · 7 **"Don't stop — the floor falls!"** · 8 **"Wait for the tiles to come back"** ·
   9 **"Climb, then FLICK round the corner: hold ← or → and jump"** · 10 **"THE END — run!"**.
   Marker: the next element always carries a soft beacon; the exit ring glows on the horizon all the time.
   The level shows a small `Section N/10` and a fall counter in `ui.setQuests`.
8. **`out`** — the exit ring: you run in → white → you tumble OUT of the portal onto the grass of the
   grove at dawn (`portal.knock` style, but gentle). The portal is still open behind you, quiet now.
9. **`home`** — Pip runs to you, knocks you over with a hug; the tribe has waited all night around the
   court with lanterns. Burra, stunned: [You went to the Far Lands… and came back alive.] Rok: [Only a god
   can do that.] Burra looks at you a long moment. Music: silence → motif `pip`. → `win()` → end card
   **"YOU CAME BACK FROM THE FAR LANDS."** / `LEVEL 15 COMPLETE`.

Hooks: `alarm arrive fight1 fight2 fight3 pull obby1 obby2 obby3 obby4 obby5 obby6 obby7 obby8 obby9
obby10 out home`. Budget: fight (grove + babies + robots15 + tribe few) ≤ 100 calls; obby ≤ 70 (D1).

## Level 16 — THE MILITARY BASE (≈ 20–25 min; stealth + combat, two endings)

Recap card: "Pip hasn't slept since the Far Lands. She just stares at the portal."
Kit: hearts 6 (`regen 0.2, regenDelay 6`), suit (armor 0.25), Sting, Tail Slap, Hold, Scream (one tap,
cooldown 2.2 s; `combat.blast(x, z, 7, 1)` knocks out every soldier within 7 m but ALERTS the whole base),
Sneak (Shift / C / Sneak button), the BLASTER (`ab.shoot.enable({ ammo: 24, rate: 4, range: 20 })`, F /
fire button; `combat.playerShot` — a hit knocks a soldier out, stars, bloodless; ammo crates refill).
Combat (`combat`): `soldier` hp 120 ("strong, trained"), `officer` hp 120, `maxShooters = 3`,
`aimScale = 0.9` (they aim faster than level 10), `bulletDamage = 1` (one heart), `viewScale = 1`.
LEVELS2 A2 assist rule applies (tries ≥ 3 / ≥ 6). Music: `stealth` / `combat` with intensity from
`combat.alertState`; a new `"army"` state in `sound16.js` (bpm 128, C minor: snare rolls, low brass,
taiko under it, a march feel; `phased` 0..2 for the yard battle) and the bear / baby moments on motifs.

1. **`camp`** — dusk at the camp. Pip sits at the river staring toward the grove; she does not eat. Tika
   [She needs something to hold. Something soft.] Nib [The soldiers' base has a BEAR. A soft one! I saw it
   on a shelf, last time.] Burra gives the DIRECTIONS, clearly: [Go to the base. Bring Pip the bear. Only
   the bear. Nothing else. In and out.] Objective **"Go to the military base"** (marker).
2. **`approach`** — the jungle edge → the overlook: cutscene pan over the base (fence, searchlights, the
   motor pool with TANKS, the barracks, HQ with one lit window upstairs: the office; a caption [The bear
   is up there.]). Objective **"Sneak in through the fence"**. Checkpoint `approach`.
3. **`fence`** — stealth: 2 searchlights sweeping (a beam = spotted), 4 patrolling soldiers; the fence
   gap (`P.fenceGap`) to crawl through (E). Hints: "Stay out of the light", "Hold Shift (Sneak) to be
   quiet". Spotted → the section's soldiers alert (fight or run); caught by bullets → `respawn`.
   Checkpoint `fence`.
4. **`motorpool`** — objective **"Stop the tanks 0/2"** (they guard the only way to the yard; B5: climb on
   from behind (E), 3 Tail Slaps on the hatch (L), SCREAM into it (R)). 2 tanks + 4 soldiers. Hints:
   "Get BEHIND the tank and climb on (E)", "Slap the hatch 3 times, then SCREAM into it!". Music
   `combat` / `army` 0.6. Checkpoint `motorpool`.
5. **`barracks`** — objective **"Sneak through the barracks"** (to its far door; the yard beyond). Inside:
   12 bunks, 7 soldiers ASLEEP (`asleep: true`; running within 4 m, a blaster shot or a scream wakes the
   room), snores, a ticking clock, moonlight through the windows. **The hidden baby** (`P.barracks.basket`,
   behind bed 12 in the far corner, a mobile hanging over it): NOT signposted — no objective, no marker, no
   ping, no hint, no caption. It is discoverable: a soft baby GIGGLE every 6–10 s audible only within 7 m
   (panned, `sound16.babyGiggle()`), the corner bed pulled 0.5 m from the wall, a little rattle toy on the
   floor beside it, the mobile turning. Within 1.2 m of the gap and facing it, an action prompt appears:
   **"Look behind the bed (E)"** → close-up: the baby looks up at you and giggles, reaches out. Prompt
   **"Take the baby (E)"** (walking away = leaving it; it can be come back for until you leave the base).
   Taking it = the SECRET path (go to `babyEscape`). Checkpoint `barracks` (the normal path).
6. **`yard`** — the big fight: the alarm goes off when you open the far door (scripted), searchlights turn
   on the yard, 8 soldiers + an officer from the sides, then the HEAVY TANK ("BIG BERTHA", B5 `heavy`)
   rolls out of its shed. Objective **"Get across the yard to HQ"** then **"Stop Big Bertha"**. Sandbags
   break under shells; ammo crates. Music `army` phases 0 → 2. Checkpoints `yard` and `bertha`.
7. **`hq`** — inside HQ, up the stairs (2 officers in the corridor), the general's OFFICE: maps, a big
   desk, a framed photo, and on the shelf the TOY BEAR. Objective **"Take the toy bear (E)"** — it goes on
   your back (`baby.bear.carry(true)`). Caption [It's soft.] Checkpoint `hq`.
8. **`escape`** — objective **"Get the bear out! Run to the gate"**: the alarm, soldiers from the
   barracks (awake now), a tank blocking the gate road — or blow the gate (a fuel-free "gate charge"
   pickup: Hold it to the gate, E, run) (`fort.gate.blow()`). Out into the grass, the base's lights
   behind. Checkpoint `escape`. (If you go back into the barracks now, the baby is still there; taking it
   = you set the bear down: [Only one fits on your back.] and you are on the secret path.)
9. **`home`** (NORMAL ENDING) — night at the camp. Objective **"Bring the bear to Pip"** (marker on Pip at
   the river). Prompt "Give the bear (E)" → cutscene: Pip looks at the bear… hugs it tight, buries her bill
   in it; the tribe sighs; she lies down in the moss with it and, for the first time since the Far Lands,
   falls asleep; you curl up beside her. Motif `pip` (major), then `lullaby`. →
   `ctx.setEnding("normal")` → `win()` → **"PIP SLEPT ALL NIGHT."** / `LEVEL 16 COMPLETE` (unlocks 17).

SECRET PATH (taking the baby; does NOT unlock 17):
- **`babyEscape`** — the baby rides in a leaf sling on your back (`baby.infant.carry(true)`). Objective
  **"Take the baby home"** (marker to the exit you came in by). With the baby you cannot use the blaster or
  scream (a scream would scare it: the button is disabled with the label "Shh!"); Sting and Slap work.
  Every 12–20 s the baby giggles (noise radius 5 m → `combat.noise`); hold E 1 s to rock it quiet
  (prompt "Shh… (hold E)" appears 2 s before a giggle, with a little "!" over its head). Two patrols and a
  searchlight between you and the fence gap. Checkpoint `babyEscape`.
- **`raise`** — the camp at night: the tribe gathers round, amazed; Pip comes close, looks at the tiny
  human, and smiles for the first time in days. Then `baby.montage` (B6, 6 shots, ≈ 45 s): the tribe raises
  him; "Wob… wob…" → [Wobble!]; the child Wobble becomes the best friend of a new little platypus pup (a
  new Pip for a new platypus); the years; the old man; the hat. Music: motif `wobble`, `dream` 0.4. No
  `saveSpot` from here on (A5).
- **`wizard`** — card: **"Many years later."** The white cushion fields of level 1. You ARE Wizard Wobble.
  Objective **"Teach the new platypus: say each line (E)"**. `baby.wizardSide.start("tutorial")` (B6).
  Music `chill` 0.3 + the level 1 ambience (`audio.startAmbience`).
- **`loss`** — cutscene (≈ 35 s, restraint of level 5): Wobble alone in the dream dark, staff lowered.
  Wobble [For the platypus to grow strong… Pip must be lost.] He raises the staff; the crystal dims. Cut
  to the ZOO at night (`zoo`, red alarm light, the glass wall), seen from OUTSIDE the glass: people
  running, Pip's leap through the glass in slow motion, the shards, Pip lying still on the grass beyond.
  Sound drops away; `heartDrop`, `sadTheme`, motif `pipSad`. No blood, no injury shown. Back in the dark,
  a single tear runs into Wobble's beard.
- **`teach`** — the level 5 cavern look. Objective **"Teach the platypus more: say each line (E)"**.
  `baby.wizardSide.start("lessons")` (Tail Slap, Hold). The last line, alone in the dark: **"There is still
  hope. The platypus will survive."** →
  `ctx.setEnding("secret", { beat: false, unlock: false, board: false })` → `win()` → **"THE WIZARD WAS THE
  BABY ALL ALONG."** / `SECRET ENDING`. (Main screen: circle 16 not ticked, hat badge pops in, 17 stays
  locked unless already unlocked by an earlier normal ending.)

Hooks: `camp approach fence motorpool barracks yard bertha hq escape home babyEscape raise wizard loss
teach`. Test helpers in `state()`: `ending` ("" | "normal" | "secret"), `carrying` ("" | "bear" | "baby"),
`tanks` (alive/stalled), `alert`. Budget: yard + combat 12 humans + 3 tanks ≤ 125 calls (D1).

## Level 17 — YOURSELF (≈ 8–10 min; one INSANE boss, then the impossible one; THE END)

Recap card: "Pip sleeps with her bear. The Far Lands remember you. Someone came back with you."
Kit: hearts 8 (`health.enable({ max: 8, hearts: true, regen: 0, respawn: false })`), Sting, Tail Slap,
Electro Pulse (in water), Scream (one tap, cooldown 2.2 s), the suit. **No checkpoints in the fights**:
`ctx.checkpoint.clear()`; `ctx.health.onDeath = () => { startCollapse(); return true; }` — losing NEVER
triggers the respawn flow. Music: a new state `"self"` in `sound17.js` (`phased`, bpm 172, D phrygian
dominant: the PLATYPUS theme (motif `platypus`) twisted — inverted and in minor in the brass, taiko and
anvil, a choir that sings the theme backwards in phase 3; phase 2 adds a water-drop arp; key lift for the
last third of phase 3) and `"self2"` (bpm 96 half-time feel, D major/minor ambiguity, a clock ticking in
the percussion, the theme in its original happy form played slowly and sadly on strings — the clean self
is the you that never fell).

1. **`wake`** — night, the camp. Pip asleep with the bear. A violet glow from the grove. Objective **"Go to
   the portal"** (marker). In the grove, the portal is open and SILENT. Prompt at the portal "Step in
   (Space)". White → `mirror17` world (`setScene("night")`). `saveSpot("wake")` (the only spot in 17).
2. **`meet`** — cutscene: across the cushion island someone walks out of the portal rock's swirl: a
   platypus. Your size, your walk. It stops, tilts its head when you tilt yours. The moon comes out:
   SCARS — across its back, a notched bill, a torn tail, one eye glowing violet. It is you. Title text
   **"YOURSELF"**. It bristles — and screams.
3. **`fight1` / `fight2` / `fight3`** — the SCARRED self, B8 fight 1, phases MIRROR → ECHO (the flood) →
   SCARS. Objectives: **"Beat yourself"** with a sub-line per phase: "It copies you — hit it from the side
   or after it attacks", "It repeats what you do — watch the shadow", "Hit the real one: the one with
   the glowing scar". Hints at 20/45 s per phase (e.g. "Scream when it screams — tap tap tap!"). Heart
   flowers (2 per phase) grow at 45 % phase hp. Music `self` phases 0 → 2. (Hooks exist for tests; in
   play there is no checkpoint and the hooks are never saved as spots.)
   - LOSE (0 hearts in any phase) → `ending = "lost1"` → beat 6 (**`collapse`**).
   - WIN → beat 4.
4. **`wait`** — "wait a bit" (≈ 25 s, playable): the scarred self kneels and blows away as violet dust.
   `setScene("after")`: silence, dust drifting, your breathing, a heartbeat; the sky's cracks slowly heal
   (`setScene("clear")`), a pale warm dawn. No objective at first; after 8 s a small one: **"…"**; the
   music is just wind. You can walk, sit (E), look. At 25 s (or when you walk to the portal), footsteps:
5. **`self2`** — the CLEAN self walks out of the light: no scars, bright eyes, the clock ring turning under
   it. It looks at you kindly — and takes a fighting stance. Objective **"Beat yourself… again"**. B8
   fight 2 (the rewinds, the last scream; it cannot be won). Music `self2`. Any 0 hearts → `ending = "won1"`
   → beat 6. (The level never lets this fight end any other way; THE LAST SCREAM guarantees it.)
6. **`collapse`** — TIME AND SPACE COLLAPSE (`collapse17.play`, B9, ≈ 9 s): slow motion, colour drains,
   the sky shatters, the island peels into the void, the clocks spin both ways, the sound reverses into
   silence, one heartbeat, white.
7. **`pip`** — out of the white: the first-person EYE-BLINK of level 2 (`cinema` eye), MORNING in the ZOO
   habitat (`zoo` at morning light, the waterfall, the glass, the visitors not yet there) — and Pip
   peering at you, exactly as on the very first day. You are with Pip again. Objective **"Be with Pip"**:
   walk to her, prompt "Nuzzle (E)" (≈ 20 s; Pip play-bows, you chase each other once round the pool,
   then lie side by side in the sun). Motif `pip`, then `chill` very soft.
8. **`end`** — the camera rises slowly over the habitat into a white sky. Big text **"THE END"**.
   `ctx.setEnding(lost ? "lost1" : "won1", lost ? { board: false } : {})` → `win()` → end card **"THE
   END"** (hold 4 s) → main screen (17 ticked; the silver star on 17 when "won1").

Hooks: `wake meet fight1 fight2 fight3 wait self2 collapse pip end` (`skipTo("collapse")` defaults to
`lost1`; `skipTo("collapse:won1")` for the other path). Budget: arena + boss + afterimages + fx ≤ 80
calls; collapse ≤ 90; zoo ending as level 2 (D1).

--------------------------------------------------------------------------------------------------

# Part D — performance, testing and release

## D1. Budget per scene (UHD 620, 60 fps, < 150 draw calls, < 250k tris, no per-frame allocations)

| scene | draw calls | tris | notes |
|---|---|---|---|
| L14 camp + house + tribe + day14 props | ≤ 110 | ≤ 220k | tribe `maxFull 3` as level 13's `tribeLite`; ball and boats instanced |
| L14 grove portal cutscene | ≤ 80 | ≤ 160k | grove as level 13 |
| L15 grove fight (babies + robots15) | ≤ 100 | ≤ 190k | beams 3 pooled, cores 1 instanced mesh |
| L15 obby (two sections live) | ≤ 70 | ≤ 120k | one InstancedMesh per element kind; shards pooled (240) |
| L16 fence / motor pool | ≤ 110 | ≤ 210k | fort ≤ 45, combat ≤ 13, tanks 6 |
| L16 yard battle | ≤ 125 | ≤ 230k | 12 humans max on screen; searchlight cones additive |
| L16 secret: cushion tutorial / cavern | ≤ 70 | ≤ 140k | own cushion instance, wizard 13, dummies, new platypus 3 |
| L16 secret: zoo night | as level 5's | as level 5's | zoo world reused |
| L17 arena + self + afterimages | ≤ 80 | ≤ 150k | boss + 2 afterimages ≤ 9 calls |
| L17 collapse | ≤ 90 | ≤ 170k | shards 1 call, clocks 1 call |
| L17 zoo ending | as level 2's | as level 2's | zoo world reused |

Measured by each `playtest-lN.cjs --extras` (`renderer.info` at every hook, worst case logged); any
scene over budget blocks the release. CPU: level `update` ≤ 1.5 ms median on the test machine.

## D2. Tests (each builder writes `tools/playtest-lN.cjs`, modelled on `playtest-l13.cjs`)

Same harness: static server, puppeteer from `../node_modules`, 1280×720, `--mute-audio`, screenshots
`tools/shots/lN-NNN-name.png`, a watchdog, real keys (WASD, Space, E, J, L, R, F, Shift, 1–4, Enter to
skip), seam teleports only as a logged fallback. Modes:
- `--extras` — EVERY skipTo hook of the level in order: loads in < 2 s, has its objective (except the
  documented exceptions: L16's baby has none by design, L17 `wait` has "…"), marker, `state()` sane,
  draw calls / tris within D1, no console error; then `win()` from a mid hook; then the A10 "skip the final
  cutscene" check (mode back to `"menu"`, `__platy` alive, progress written).
- `--play` (and `--play1/2/3` splits like level 13) — the bot plays start to finish with real input.
- Level-specific musts:
  - L14: all five games complete with real input; the portal cutscene opens the portal (`grove.portal.k ≥
    0.99`); end card text.
  - L15: each robot phase beaten with real input (sting/slap/scream); EVERY obby section completed by the
    bot (`--only=obby3` etc.), plus for each section one deliberate fall → respawn < 1.2 s on that
    section's pad with its elements restored; flashing section respects ≤ 1 flash/s; rope release and
    ladder flick work with keyboard AND with synthetic touch (stick + jump button).
  - L16: tank defeat with real input; stealth through the barracks without waking anyone; BOTH endings
    end-to-end: normal → `progress.isBeaten(16)` and 17 unlocked; secret (`--secret`) → NOT beaten, 17
    still locked from a fresh save, `hasEnding(16, "secret")`, hat badge visible; then normal after secret
    → beaten + unlocked; the baby prompt appears only within 1.2 m facing the gap; no objective / marker
    ever points at it.
  - L17: lose fight 1 on purpose → no respawn, collapse, zoo, THE END, `hasEnding(17, "lost1")`, beaten,
    nothing submitted; win fight 1 (seam may weaken the boss: `ctx.debug.level17.boss.scarred.hp = 0.05`,
    logged), wait, fight 2: verify it takes damage, rewinds twice, last scream, collapse, `won1`; a
    150 s idle-dodge run of fight 2 still ends in the last scream; health never respawns in either fight.
- Fastest bot run with cutscenes skipped → `level_rules.min_ms` = 70 % of it, written into
  `supabase/schema.sql` (the engine builder's file: send the number to the lead, who applies it).
- Other agents may run browsers at the same time: keep runs targeted (`--only=`, `--from=`), never run two
  full plays at once, close the browser on every exit path.

## D3. Release order (one at a time to platyfy.com; the lead commits and pushes)

0. The SAVE FIX (separate agent) — alone, straight away.
1. Part A engine: 17 circles (14–17 locked live: `LIVE_RELEASED` stays 13), endings API, resume spots,
   physics opt-ins, `sfxBus`/`define`, level 13 exports, boards 1–17, schema.sql. Stubs for 14–17 ship
   locked. `playtest-engine4.cjs` + `playtest.cjs --quick` + `playtest-l13.cjs --extras` pass.
2. Level 14 (`LIVE_RELEASED = 14`). 3. Level 15 (`= 15`). 4. Level 16 (`= 16`; both endings tested).
5. Level 17 (`= 17`). Each release: `timetravel/history.json` entry as for earlier levels, and the
   `level_rules` minimum for that level updated.

## Status

### 2026-12-01 — final integration check (all of round 4 together)
**Shipped (in the working tree, not committed):** the save fix and the level 7 skip fix; the 17-level engine
(endings, resume spots, obby physics, sound hooks, 17-circle menu); levels 14 ANOTHER DAY, 15 THE FALL,
16 THE MILITARY BASE (normal + secret ending) and 17 YOURSELF. `LIVE_RELEASED` is still 13: raise it one level
per release (D3).

**Checked, all green:** `playtest.cjs --quick`; `playtest-save.cjs` (full, plus the new `seventeen` scenario:
16 beaten via secret then normal, 17 beaten, then reload, a tab killed mid-level 17 with no flush, localStorage
wiped, and the typed save code on a new device — progress, both level-16 endings, the name and all 17 open circles
come back, no name dialog); `playtest-l7.cjs --from=heli --play` (ending -> menu, 7 beaten, 8 unlocked);
`playtest-engine4.cjs` (every part: menu at 6 sizes, v1/v2 migration, live gate, chain 13->14->15->16->17,
secret leaves 17 locked, normal unlocks it, 17 lost1/won1 boards, resume, physics, sound);
`playtest-l14..l17.cjs --extras`, run one at a time. 0 console errors anywhere. No shared-module conflict: the
four builders defined distinct music states (sunday, robots, fall, army, self, self2), touched no fx.js /
platypus.js / cinema.js / wizard.js, and level13.js has only the three A8 `export`s.

**Fixed in this pass:**
- Level 15 ladder flicks: the B3-width ledges made a player who keeps holding the arrow / stick (as the hint tells
  them to) sail past the ledge and fall; the touch flick check failed every run. A flick is now a guided arc
  aimed at the next route node (ledge, or the mid-air ladder of a double flick), with the held input ignored
  until landing. `--extras` touch flick lands; obby 9 and 10 clear with 0 falls.
- Menu on phones: the PLATYPUS wordmark sat under the Name / Save buttons (390x844 overlap, 360x640 hidden behind
  "Pick a name"). It now sits below the buttons on narrow screens and is dropped on short narrow ones.
- `playtest-engine4.cjs` still assumed the stubs (step 'play', 16's "press E", saveSpot('play')): updated for the
  real levels (any non-boot step, `setEnding('normal')` + `level().win()`, spot 'boats', cutscenes skipped before
  the physics checks).
- `supabase/schema.sql` level_rules: 15 = 240000, 16 = 256000, 17 = 83000 (the builders' measured ~70 %), with an
  `update` for a database made with the old placeholders. 14 keeps 240000 (no cutscene-skipped bot run measured).
  The live relay does not enforce these (online.js only checks 1 s .. RUN_MAX_MS and the wall clock).

**Still weak (worth a human playtest before each release):**
- Budgets: L14 feast ~230–240k and ball ~244k tris, L16 camp/home up to ~246k (under 250k, over the 220k camp row);
  Pip's / props' shadows are trimmed in places to fit.
- L16 motor-pool tank chase was flaky for the bot (once timed out at 200 s); L16 escape is the hardest beat;
  the `raise` hook takes ~9 s to load (cutscene) and still shows the last objective under it.
- L17 balance is one knob (`SCAR_TAKES` 1.4 in selfboss.js): beatable by a perfect bot with ~3 hearts left —
  likely very hard for a child. Neither you nor the selves wear the suit in 17 (design change).
- L15: a playtester should judge section 10 and the guided flicks by feel; timed tiles are a travelling wave, not
  three phase groups.
- Phone: the bottom ability row still touches the movement stick on 390-wide screens (ui.js layout).
- The save code alone restores only the highest level; endings (hat / star badges) come back through the cloud
  record or the save link. Safari's 7-day purge needs the code.
- fx.screamWave leaf confetti in the L17 cushion arena; the wizard has no "staff lowered" pose (L16 loss).
