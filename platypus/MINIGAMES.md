# PLATYPUS — MINIGAMES.md (binding spec for the MINIGAMES section and minigames M1–M10)

This is the only shared knowledge between the parallel builders of this round. Read, in this order:
STORY5.md (the owner's brief, binding: where this file and STORY5.md disagree, STORY5.md wins; tell the lead),
CONTRACT.md (budget, engine rules), LEVELS.md (level interface, `ctx`, player, worlds, input, UI, cinema,
clean-up), LEVELS2.md (health A1, checkpoints A2, abilities A4, HUD pieces A7, combat B5, platypus crowd B3),
LEVELS3.md (run timer A2, names, boards A4/A5, save E), LEVELS4.md (endings A4, resume A5, sound hooks A7,
end-of-level safety A10, fort16 B4, tanks16 B5). ALL of it still applies and is not repeated here. The house
style for a level/minigame file is `src/levels/level16.js` (STEPS list, `hardStop()` at the top of every beat
starter, `gen` guards on every timer, `objective / setHints / tickHints`, `skipTo` switch, `state()`).

Part A is the engine (ONE engine builder, built first). Part B is one storyboard per minigame. Part C is the
build order and file ownership. Part D is the status checklist.

Rules for everything (unchanged): plain ES modules, vendored three.js (`ctx.THREE`), no assets, no build step,
no CDN, no SDK; no per-frame allocations, canvas redraws or geometry rebuilds; InstancedMesh for anything
repeated; every file passes `node --check`; game modules never touch the DOM and never add input listeners
(only `main.js`, `ui.js`, `hud.js`, `saveui.js` do); metres, +Y up, characters face +Z locally. Never change
the behaviour of anything levels 1–17 use: every engine change below is additive and inert unless a minigame
(or the menu's new section) uses it.

Owner rules (binding in every beat): **no accounts, sign-ups or log-ins**; **bloodless** (things poof into
fluff, sparkles or plush, or are transformed; nobody bleeds, nobody is shown hurt); **every scream fires on ONE
tap** (`ab.scream.enable({ ..., tap: true })`); **a child must always know what to do next** (every playable
beat: `ui.setObjective` line + a world marker `fx.beacon(x, y, z, hex)` and/or `ui.setPing(ctx.bearing(x, z), 1)`
+ hints after 20 s and 45 s without progress); **keyboard, mouse AND touch** all work (on-screen buttons on
touch, never under the move stick: the stick lives in the left 45 % bottom corner, buttons go right / top);
**UHD 620 budget**: 60 fps at 1280×720, < 150 draw calls, < 250k triangles (aim < 220k), one 1024 shadow map.

Owner-brief interpretations made here (the lead confirms or corrects; builders build them as written):
1. "Platypie" is the owner's plural and is used in all on-screen text. "Platypusses" appears where the owner used it.
2. Minigame boards M6–M8 = the persistent coin balance at the moment the level is beaten (coins carry over 6→7→8,
   so replaying earlier minigames to earn coins is allowed by design).
3. M9 "1 minute per 10 levels": the game is 30 ROUNDS on a 3:00 clock shown as three 1-minute segments
   (rounds 1–10 | 11–20 | 21–30). Clearing a round's quota starts the next round at once (the faster you go, the
   more spawn); a slow player is moved up to round 11 at 2:00 left and round 21 at 1:00 left, so everyone meets
   the hard ones near the end. You BEAT it by keeping your house standing until 0:00. The board = platypusses
   smacked in a beaten run.
4. M10 board = plants you OWN at the moment you buy the win (harvested-and-unsold stock + plants growing in plots).
5. The player in M6–M8 is a HUMAN soldier (as the brief says); the defeated platypie poof into plush toys.

--------------------------------------------------------------------------------------------------

# Part A — engine (one builder; tested by `node tools/playtest-mgengine.cjs`)

## A1. The main screen scrolls: level circles + a MINIGAMES section below (`index.html`, `src/ui.js`)

**Today:** `#start` is `position: fixed; inset: 0; display: grid; place-items: center; overflow: hidden` and holds
`.wordmark`, `#levels` (17 `.lvl` buttons), `#startTip.tip`; JS appends NAME / TROPHY (`.mbtn`, absolute),
`#saveRow`, `#saveNote`, `#runCard` (all absolute, z-index 2–4). `html, body` are `overflow: hidden;
touch-action: none`. Keep all of that.

**New DOM** (static in `index.html`, so the section paints before `boot()`; the JS-made buttons keep being
appended to `#start` itself, OUTSIDE the scroller, which is exactly why they never move):

```html
<div id="start">
  <div id="menuScroll" tabindex="-1">                 <!-- the ONLY thing that scrolls -->
    <section id="pageLevels">                         <!-- min-height 100%: the circles sit exactly where they do today -->
      <div class="wordmark">Platypus</div>            <!-- moved in, unchanged -->
      <div id="levels"> … the 17 circles, unchanged … </div>
      <div class="tip" id="startTip">loading</div>    <!-- moved in, unchanged -->
    </section>
    <section id="pageMg" aria-labelledby="mgTtl">
      <h2 id="mgTtl" class="mgttl">MINIGAMES</h2>
      <p id="mgTip" class="mgsub">Beat Level 17 to unlock the minigames</p>
      <div id="mgs" role="group" aria-label="Minigames">
        <button class="lvl mgc m1" data-m="1" disabled aria-label="Minigame 1"><i class="fx"></i><span class="lv">MINI</span><span class="n">1</span>
          <i class="lock">(same svg)</i><i class="tick">(same svg)</i><i class="new">NEW</i><span class="why"></span></button>
        … m2 … m5, <i class="brk mb5"></i>, m6 … m10
      </div>
    </section>
  </div>
  <button id="mgHint" class="mbtn" type="button" aria-label="Scroll to the minigames"><span class="t">MINIGAMES</span> <span class="ar">&#9660;</span><i class="dot"></i></button>
  <!-- NAME / TROPHY / saveRow / saveNote / runCard are appended here by JS, as today -->
</div>
```

**CSS** (append to the start-screen block; exact values, adjust only to fix a measured overlap):
```css
#menuScroll { position: absolute; inset: 0; z-index: 1; overflow-x: hidden; overflow-y: auto; overscroll-behavior: contain;
  touch-action: pan-y; -webkit-overflow-scrolling: touch; scroll-behavior: smooth; scroll-padding: 118px 0 86px;
  scrollbar-width: thin; scrollbar-color: rgba(255,255,255,.22) transparent; outline: none; }
#pageLevels { position: relative; min-height: 100%; display: grid; place-items: center; }
#pageMg { position: relative; display: flex; flex-direction: column; align-items: center; gap: 10px;
  padding: 36px 16px calc(132px + env(safe-area-inset-bottom)); transition: opacity .4s; }
.mgttl { margin: 0; color: #fff; font-weight: 300; font-size: 15px; letter-spacing: .62em; text-indent: .62em; }
.mgsub { margin: 0 0 18px; color: rgba(255,255,255,.5); font-size: 12px; letter-spacing: .08em; text-align: center; min-height: 1.3em; }
#mgs { display: flex; flex-wrap: wrap; justify-content: center; gap: 46px 22px; max-width: 520px; }
#mgs .lvl { width: 72px; height: 72px; aspect-ratio: auto; touch-action: manipulation; }   /* beats every .lvl media rule */
#mgs .lvl .n { font-size: 26px; } #mgs .lvl .lv { font-size: 7.5px; }
.lvl .why { position: absolute; top: calc(100% + 16px); /* clears the padlock (.lock hangs 13 px below the circle) */ left: 50%; width: 96px; margin-left: -48px; font-size: 10px; line-height: 1.2;
  color: rgba(255,255,255,.62); text-align: center; pointer-events: none; font-style: normal; letter-spacing: .02em; }
.lvl.locked .why { color: rgba(255,214,150,.85); }
.lvl .new { position: absolute; top: -8px; right: -10px; padding: 2px 6px; border-radius: 999px; background: #ff3d7f; color: #fff; font-size: 9px;
  font-weight: 800; font-style: normal; letter-spacing: .06em; display: none; pointer-events: none; animation: breathe 1.6s ease-in-out infinite; }
.lvl.isnew .new { display: block; }
.brk.mb5 { display: block; flex-basis: 100%; height: 0; }
@media (max-width: 520px) { #mgs { gap: 56px 12px; }  /* a 3-line .why ("Beat Level 17 the normal way") must not touch row 2 */ #mgs .lvl { width: 58px; height: 58px; } #mgs .lvl .n { font-size: 22px; }
  .lvl .why { width: 70px; margin-left: -35px; font-size: 9.5px; } }
#mgHint { left: 50%; right: auto; top: auto; bottom: max(14px, env(safe-area-inset-bottom)); transform: translateX(-50%); z-index: 4;
  min-height: 44px; font-size: 13px; letter-spacing: .14em; }
#mgHint .ar { display: inline-block; animation: mgbob 1.2s ease-in-out infinite; }
#mgHint.up .ar { transform: rotate(180deg); animation: none; }
#mgHint .dot { display: none; width: 8px; height: 8px; border-radius: 50%; background: #ff3d7f; margin-left: 2px; }
#mgHint.new .dot { display: inline-block; }
@keyframes mgbob { 0%,100% { transform: translateY(-2px); } 50% { transform: translateY(3px); } }
#start:has(#runCard.on) #mgHint, #start.go #mgHint, #mgHint.off { display: none; }
/* #saveNote (bottom-left, up to 330 px wide) reaches the centre on every phone/tablet width, not only short ones */
@media (max-width: 760px) { #start:has(#saveNote.on) #mgHint { bottom: calc(max(6px, env(safe-area-inset-bottom)) + 86px); } }
/* landscape phones: #saveRow moves to the bottom-left (index.html max-height 430 rule) and can reach the centre:
   the hint goes bottom-RIGHT there */
@media (max-height: 430px) { #mgHint { left: auto; right: max(12px, env(safe-area-inset-right)); transform: none; } }
#start.go #pageMg { opacity: 0; }
#start.go .mgc.picked { transform: scale(2.6); opacity: 0; }
```
Circle colours: one class per minigame, built like `.lvl.camo` etc.: `.m1` camo, `.m2` green, `.m3` cyan,
`.m4` violet, `.m5` gold, `.m6` `.m7` `.m8` red (`.m8` adds the `.fx` rainbow sweep of `.dawn`), `.m9` a new
`.zomb` (moss green #6fbf4a ring, dark green fill), `.m10` a new `.garden` (pink #ff8fb1 ring, purple fill).
The 17 level circles do not change. Verify at 1280×720 that row 1 is unchanged pixel-for-pixel against
`tools/shots/engine4-menu-1280x720.png`.

**Behaviour (`src/ui.js`, inside `createUI` and `extendMenu`):**
- `el.lvl` must stay the 17 level circles: change the selector to `document.querySelectorAll("#levels .lvl")`.
  New `el.mg = [...document.querySelectorAll("#mgs .mgc")]`, `el.scroll = $("menuScroll")`, `el.pageMg = $("pageMg")`.
- Mouse wheel and trackpad: native (the scroller is above the canvas; main.js's wheel handlers are on the canvas
  and ctrl+wheel only — no change).
- Touch: native momentum scroll (`touch-action: pan-y` on the scroller; the body's `none` is outside the scroll
  container and does not apply). Test it with a REAL synthesized touch swipe (A7).
- `menuOpen` is a closure variable inside `createUI` today and is NOT visible from `extendMenu`: add a read-only
  `get menuOpen()` to the object `createUI` returns and use `ui.menuOpen`. The circles start `disabled` in the HTML:
  `setReady()` (and `paintMg`) must enable the released minigame circles too (`.lvl[disabled]` is opacity .35).
- Keyboard (one `keydown` listener added in `extendMenu`, active only while `ui.menuOpen` and no `.modal.on`,
  `#l4pick.on` or `#resumePick.on`): ArrowDown / ArrowUp → `scrollBy(0, ±90)`; PageDown / PageUp → `±0.85 ×
  clientHeight`; Space (Shift+Space up) the same ONLY when the focused element is not a button (Space on a focused
  circle/button must still press it); Home / End → top / bottom. `preventDefault()` on every key it handles
  (otherwise a focused button would also scroll natively and double the step). Note: main.js's window keydown
  already `preventDefault`s Space/Arrows unless the target is a menu button, so native arrow/space scrolling does
  NOT work today — this listener is what makes them scroll; do not rely on browser defaults. ArrowLeft / ArrowRight while a circle has focus
  move focus to the previous / next circle in DOM order (levels 1–17 then M1–M10), and `focus()` scrolls it into
  view (native; `scroll-padding` keeps it clear of the fixed buttons). Tab order is the DOM order, which is right.
- `#mgHint`: shows "MINIGAMES ▼" while the top of `#pageMg` is below 60 % of the viewport, else "LEVELS"
  with the arrow up (class `up`). Click / Enter: smooth-scroll to `#pageMg` (or to the top). Updated from a
  passive `scroll` listener on the scroller (rAF-throttled, cached class writes). `new` class (pink dot) while any
  minigame is unlocked and not yet played. `off` while the section is hidden (A2 release gating).
- Scrolling closes the floating pickers (`ui.closePick()`, `sui.closePick()`): they are positioned once from a
  circle's rect and must not drift away from it.
- `showMenu(p, o)` new options: `o.mgUnlock` (1–10: play the unlock animation on that minigame circle),
  `o.toMg` (true: show the menu scrolled to `#pageMg`, instantly — `#start` was `display: none`, so the scroll
  position is lost and is set again after painting). Story levels return to the top (as today: scrollTop 0).
  For `mgUnlock`: at 0.3 s smooth-scroll the circle to the centre, at 1.1 s run exactly the level unlock steps
  (`locked` off, `unlocking` on, `o.onUnlock(…)` sound, `#mgTip` text "Minigame N unlocked!"), at 2.8 s remove
  `unlocking`.
- Painting (`paintMg(state)`; `state` from `progress.mg`): each circle gets `locked` / `beaten` / `isnew`, its
  `.why` text, `aria-label` ("Minigame 3, locked: beat minigame 2 first"). `.why` texts:
  locked M1: "Beat Level 17" — but if `progress.hasEnding(17, "won1") && !hasEnding(17, "lost1")`: "Beat Level 17
  the normal way"; locked Mn (n ≥ 2): "Beat Mini N−1"; unlocked: the short name of B-part titles
  (M1 "Zap the Army", M2 "Platypus World", M3 "Planet + Moon", M4 "Gods & Beasts", M5 "The Universe",
  M6 "Defend 1–10", M7 "Defend 11–20", M8 "Defend 21–30", M9 "Zombie Smack", M10 "Cursed Garden").
- Click on a locked minigame: `nope` shake + `#mgTip` text, e.g. "Finish Level 17 the normal way (lose to
  yourself, THE END) to unlock Minigame 1" / "Beat Minigame 3 to unlock Minigame 4". Click on an open one:
  `ui.onMinigame(cb)` callback with `m`. New: `ui.onMinigame(cb)`, `ui.onMgLocked(cb)` (click sound).
- `menuGo` for a minigame: `menuGoMg(m)` adds `picked` to `el.mg[m-1]` and `go` to `#start` (same animation).

## A2. Unlock rules, release gating and the NEW badge (`src/progress.js`)

- **M1 is open iff `progress.hasEnding(17, "lost1")`** (the normal Level 17 ending: you lose to yourself, time
  and space collapse, THE END). `won1` (Level 17.5) alone does NOT open it. A player who already has `lost1` gets
  M1 at once on the next load (no replay needed): it shows open with the NEW badge (no animation).
- **Mn (n ≥ 2) is open iff Mn−1 is beaten.** Unlocks are derived, never stored, so no merge can get them wrong.
- Release gating like the levels: `export const MG_LIVE_RELEASED = 0` in `progress.js`; on `platyfy.com` a
  minigame above it is shown locked with the `.why` "Coming soon" and is not playable; while it is 0 on
  `platyfy.com` the whole `#pageMg` and `#mgHint` are hidden. Everywhere else (local testing) all 10 are released.
  The lead raises it one minigame at a time (Part C, release).
- Unlock animation: (a) after a minigame win, `leave(true)` passes `mgUnlock = progress.mg.beat(m)` (the newly
  opened one or 0) and `toMg: true`; (b) after a Level 17 run that set `lost1` while `!progress.mg.announced(1)`,
  the menu opens normally (top), shows the run card, and at 2.2 s smooth-scrolls to `#pageMg` and plays the M1
  unlock (`mgUnlock: 1` with a delay option `o.mgDelay = 2.2`); `#mgTip` says "NEW! MINIGAMES unlocked".
  If a modal is open at 2.2 s (the first-win save dialog `sui.firstWin`, the name dialog, the boards), the scroll +
  animation waits until it closes (never animate behind a dialog; never steal focus from it).
  `announce(n)` is recorded when the animation plays or when the player first sees/clicks an unlocked circle.
- The SAVE CODE carries no flags, so a code restored OFFLINE has Level 17 beaten but no `lost1`: M1 stays locked
  with "Beat Level 17 the normal way" until the cloud backup brings the flags back (A3). That is the accepted
  behaviour (STORY5.md: won1 alone must never unlock; a beaten bit cannot tell the two endings apart).
- NEW badge: unlocked and not yet played (`played(n)` false). `markPlayed(n)` when a run of it starts.

## A3. Save schema (`src/save.js`, `src/progress.js`): minigames + the PERSISTENT ARMORY

One new sub-object in the save document (v stays 2; an old doc without it reads as blank; every older build
ignores unknown fields, so a rollback is safe):

```js
mg: {
  bt: "0110000000",     // beaten flags M1..M10 ("0"/"1", ≤ 10 chars)               merge: OR per char
  best: [10 ints],      // personal bests: M1–5 ms (lower better, 0 = none); M6–10 values (higher better)
                        //                                                         merge: per index by direction (MG_LOW)
  an: 0,                // bitmask 1<<(n-1): unlock announced                        merge: OR
  pl: 0,                // bitmask: played at least once (NEW badge off)             merge: OR
  arm: {                // THE ARMORY (M6–M8), carries 6 → 7 → 8 and across reloads / devices
    e: 0,               // coins EARNED, all time  (monotonic, never lowered)       merge: max
    s: 0,               // coins SPENT, all time   (monotonic, never lowered)       merge: max
    own: 1,             // bitmask of owned weapons (bit = WEAPONS[i].bit; bit 0 = the free Pea Shooter)  merge: OR
    up: "000000",       // one digit per upgrade level (UPGRADES[i].slot)            merge: per digit max
    run: null,          // { m: 6|7|8, w: last wave CLEARED in the current run } | null  merge: newer runT wins (as cur/curT)
    runT: 0
  }
}
```
`export const MG_LOW = [1,1,1,1,1,0,0,0,0,0]` (1 = lower is better). **Coin balance = `max(0, e − s)`.**

Why counters and not a balance: the save merges every copy by max. A plain balance merged by max would bring
spent coins back (spend 500 on device copy A, an older copy B still says 900 → max = 900). With two monotonic
counters every copy on one device is a snapshot of the same history, so `max(e)` and `max(s)` are exactly the
newest values: **spent coins can never come back**, and a stale copy can never lower anything. Two devices that
played apart from the same save merge to `E0 + max(a, b) − S0 − max(s1, s2)`: never more than the richer
branch's balance, never negative; the purchases themselves are kept (OR). That is the documented, accepted
cross-device behaviour.

`save.js` changes (all small, targeted Edits; keep the file's comment header in sync):
- `blank()` adds `mg: blankMg()`; `normalize()` validates it: `bt` `/^[01]{0,10}$/`, `best` ≤ 10 non-negative
  ints (`pos`), `an`/`pl` ints 0..1023, `arm.e`/`arm.s` `pos` capped 1e9 and `s ≤ e` is NOT enforced (max-merge
  may produce s > e briefly; the balance clamps at 0), `own` int 0..2^30−1 (bit 0 always set), `up` `/^[0-9]{0,12}$/`,
  `run` `{ m ∈ 6..8, w ∈ 0..30 }` or null, `runT` `pos`.
- `merge()` (same-epoch branch) merges `mg` field by field as listed; the reset-epoch branch already takes the
  winner whole (so "reset progress" resets minigames and the armory too — `progress.reset()` sets `doc.mg = blankMg()`).
- `content()` includes `d.mg` (so the cloud backup and other tabs see armory changes); `hasContent()` also true
  when `mg.bt` has a "1" or `mg.arm.e > 0`.
- The cookie copy: the slim fallback also drops `mg.best` (keeps `bt`, `an`, `pl`, `arm`).
- The SAVE CODE stays 60 bits and does not carry minigames: a code typed OFFLINE restores the levels only; the
  minigames and the armory come back from the cloud backup (online) or with a SAVE LINK (whole doc). The save
  dialog's restore result line adds "(minigames come back when you are online)" when `applied === "offline"`.
- `tools/save-unit-mg.cjs` (new, node, no browser): merge idempotence `merge(a, merge(a,b)) == merge(a,b)`,
  commutativity of the mg part, the spend-resurrection case (copy A after spending vs stale copy B → balance =
  A's), own/up OR/max, run newer-wins, reset epoch wipes mg, normalize of junk, cookie slim keeps `arm`.

`progress.js` API (new namespace; the existing API is unchanged):
```js
progress.mg = {
  COUNT: 10,
  isReleased(n), isUnlocked(n), isBeaten(n), lowerIsBetter(n),
  beat(n) -> newly unlocked minigame number or 0       // durable, cloud "now"
  best(n) -> number (0 = none); setBest(n, v) -> true when it is a new personal best (direction from MG_LOW)
  announced(n), announce(n), played(n), markPlayed(n),
  state() -> { unlocked:[10 bool], beaten:[10], best:[10], isNew:[10] },
  armory: {
    get coins() /* e − s, ≥ 0 */, get earned(), get spent(),
    earn(n)            // e += n (int ≥ 0); durable: false (callers batch: wave end, purchase, leaving)
    spend(n) -> bool   // only if coins ≥ n: s += n; durable: true (consumables like Base Repair)
    buy(price, { bit } | { slot, lvl }) -> bool   // spend + own / setUp in ONE store.update (atomic); durable: true
    owns(bit) -> bool;  own(bit)                     // durable: true
    up(slot) -> 0..9;   setUp(slot, lvl)             // only raises; durable: true
    get run() -> { m, w } | null;  setRun(m, w);  clearRun()   // the wave checkpoint (newer stamp wins)
  },
};
```
Earning is batched by the defense kit: pending coins of the wave in progress are committed (`earn`) at every wave
clear, when the base falls, when buying (BEFORE the `spend` check, so pending coins can be spent), and in `exit()`.
`spend` and `own`/`setUp` of one purchase go in ONE `store.update` (a crash between them must never take the coins
without giving the item). Winning M6/M7/M8 calls `armory.clearRun()` (in `recordWin`'s minigame branch), so a
beaten minigame never offers CONTINUE from its last wave; the coins and weapons stay. A crash mid-wave loses only that wave's unbanked coins;
the wave restarts from its start on CONTINUE.

## A4. Loader, ctx additions, run timer, HUD, pause, quit, win/game-over (`src/main.js`, `src/hud.js`, `src/saveui.js`)

**Registry.** `src/minigames/mgN.js` (N = 1..10) export `meta = { n, title, kicker: "MINIGAME N", board: "time" |
"coins" | "smacked" | "plants" }` and `createLevel(ctx)` with EXACTLY the level contract (`build, enter, start,
update, exit, onAction, skipTo, win, state, STEPS`) plus optional `onTap(sx, sy, pointerType)` and
`onPointerMove(sx, sy)` (A4 tap mode). In `main.js`:
```js
const MG_LOADERS = [() => import("./minigames/mg1.js"), …, () => import("./minigames/mg10.js")];
const MG_BASE = 100;   // activeN for minigame m is 100 + m; isMg(id) = id > MG_BASE
```
Refactor the body of `startLevel(n, o)` into `launch(id, o)` used by both `startLevel(n, o)` (unchanged API) and
new `startMinigame(m, o)` (`o.cont`: continue the armory run, M6–8). Every place that indexes by `activeN`
gets an explicit minigame branch — the engine builder must go through ALL of them:
`launch` (gate `progress.mg.isUnlocked(m)`, separate `mgMods[]` / `mgLevels[]` caches, `ui.menuGoMg(m)`,
`progress.mg.markPlayed(m)`, `runTimer.start(id)`, `online.startMg(m)`, `ui.showRunClock(m <= 5, progress.mg.best(m))`),
`recordWin` (`wonUnlock = progress.mg.beat(m)`; never `progress.beat`), `finishRun` (A5 result), `setEnding`
(refuses for minigames, returns false), `ctx.saveSpot` / `trackResume` / `resumeLevel` (off for minigames: the
`cur` mechanism is levels-only; M6–8 use `armory.run`), `openLeave` (text: "You go back to the minigames." and for
M6–8 "Your coins and weapons are saved. Tap this minigame again and press CONTINUE to go on from wave N."),
`leave` (`ui.showMenu(progress, { unlock: 0, badge: 0, mgUnlock, toMg: true, … })` — `unlock` MUST be 0 for a
minigame: today `un = wonUnlock` would play the unlock animation on LEVEL circle N), `ui.onLevel` / the circle
click path (a minigame click goes through `ui.onMinigame`, never `progress.current` / `NO_RESUME`), `dbg.state()`
(adds `s.mg`).
`ctx.levelOpts` gains `mg: 0 | m` and `cont: null | { wave }`.

**Starting M6–M8 with an armory run** (`progress.mg.armory.run.m === m`): ask CONTINUE / START OVER with the
existing picker: `sui.chooseResume(n, cb, anchorEl)` gets an optional third argument (the circle to sit under;
default stays `ui.el.lvl[n-1]`). CONTINUE → `startMinigame(m, { cont: { wave: run.w + 1 } })`; START OVER →
`armory.clearRun()` then start fresh (the coins and weapons stay — only the wave position resets).
A continued run IS a board run (the coin board is about coins, not speed; no `markAssisted`).

**ctx additions (all inert for story levels):**
```js
ctx.mg = {
  get n(),                 // the running minigame (0 in a story level)
  armory,                  // progress.mg.armory
  setScore(v),             // the run's board value for M6–10 (coins / smacked / plants). Call BEFORE the end card.
  get best(),              // personal best of this minigame
  retry(),                 // after a game over: run timer back to 0 + a fresh online run (the level resets itself)
};
ctx.setPointerMode(mode)   // "tap" | null. "tap": every pointerdown on the canvas (mouse left button or any
                           // finger) calls active.onTap(clientX, clientY, pointerType) and NOTHING else (no stick,
                           // no orbit, no "primary"); mouse moves call active.onPointerMove(x, y). Reset by teardown.
ctx.screenToPlane(sx, sy, nx, ny, nz, c, out) -> bool  // the camera ray through a screen point hits plane n·p = c:
                           // out {x,y,z}; false when parallel / behind. (Reuses the pick raycaster; no allocation.)
```
**Pause (minigames only).** While a minigame runs, window blur / hidden tab and the open leave dialog pause it:
`setTimeScale(0, 0)` + `runTimer.pause()`, and (blur / hidden only) a centred card "PAUSED — Keep playing" (big
button, any key or tap resumes). `ctx.paused` (read-only). Story levels keep today's behaviour exactly.
**Black-screen safety net:** the existing "stuck fade" lift in `frame()` requires `player.enabled`; for minigames
it applies whenever `mode === "level"` and no cinema is playing and no checkpoint respawn runs (M5, M9 and the
shop keep the player disabled). Keep the 2.5 s delay.

**HUD additions (`src/hud.js`, all cached setters, no per-frame DOM writes when unchanged; CSS in index.html):**
```js
ui.setWave(text | null)                 // a pill under the objective: "WAVE 7 / 10", "ROUND 12", "DAY 3"
ui.setCountdown(seconds | null, label, segments?)  // big top-centre clock "2:41" counting DOWN; segments = [60,60,60]
                                        // draws thin segment ticks (M9). Red pulse under 10 s. Replaces the run clock slot.
ui.openShop(o) / ui.updateShop(patch) / ui.closeShop() / ui.shopOpen
  // o = { title, coins, items: [{ id, name, desc, price, icon, state: "buy"|"owned"|"equipped"|"locked"|"max", tag }],
  //       readyLabel: "READY! Start wave 8", onBuy(id) -> { ok, coins, items? } , onReady(), timer: seconds | null }
  // A panel: right side on desktop (field stays visible), bottom sheet ≤ 62vh on phones (scrolls inside), big
  // cards ≥ 48 px tall. Keys: 1–9 buy the Nth card, arrows + Enter, R / Enter on READY. Touch: tap a card.
  // Can't afford: the price shakes red + audio.denied(). Bought: card flashes green + audio.payout().
  // Coins shown top of the panel. While open the level keeps player.enabled = false (no stick under the sheet).
  // KEY CONFLICT: Digit1–8 are trick keys, R is the scream/BURST, Enter is ui.advance in main.js's window keydown.
  // While the shop is open its own keydown listener runs in the CAPTURE phase and, for every key it uses
  // (1–9, arrows, Enter, R, Escape), calls preventDefault + stopPropagation, so nothing reaches the level.
  // A child must see what to do: the READY button pulses after 10 s with nothing bought, and the objective
  // line reads "Buy something or press READY".
ui.showGameOver({ title, sub, retry = "Try again", leave = "Back to minigames" }, cb(retry: bool))
  // A card like the complete card that does NOT record a win (no recordWin / finishRun). retry → level resets
  // itself (+ ctx.mg.retry() where the clock matters); leave → the engine calls ctx.quit().
```
Reused HUD (existing, see LEVELS.md / LEVELS2.md A7): `setObjective`, `setHints` pattern, `setCoins/addCoins`,
`setExcitement(frac, label)` (the transform progress meter, A6), `setArmy(n, label)` (a counter chip:
"Platypie 12", "Smacked 87", "Plants 9"), `boss.show/set/phase/hide`, `setHealth`, hearts, `setPing`, `banner`,
`call`, `floatText`, `setTricks` (weapon slots), `setAction`, `say` (speech bubble with `who`), `showComplete`.

**Win screen.** Unchanged mechanism: `ui.showComplete({ kicker: "MINIGAME N", title: "COMPLETE", sub, button:
"Continue" }, () => ctx.complete())` or `cinema.endCard(text, { hold, sub: "MINIGAME N COMPLETE" }, () => ctx.complete())`
— both already call `recordWin()` + `finishRun()` (the minigame branch). `win()` follows LEVELS4.md A10 exactly
(idempotent, one end card, skip leads to the same function).

**Run timer.** Every minigame runs the clock (it is the board for M1–M5 and the fallback plausibility wall clock
for all). It (re)starts when the title card finishes (`cinema.titleCard` hook, unchanged). Checkpoint respawns do
not reset it. Leaving discards it. M6–M10 hide the clock (`showRunClock(false)`) and show their own HUD.

**2D rendering for M9 (decision).** No 2D canvas overlay (game modules never touch the DOM). M9 is a flat side
view inside three.js: `ctx.takeCamera()`, a PerspectiveCamera at fov 14° placed far back (near-orthographic),
all art on planes at z = 0 (instanced quads + one procedural atlas, A6 of B9). The level recomputes the camera
distance from `window.innerWidth / innerHeight` every frame it changes (the engine does not refit a taken
camera's fov). Pointer → world: `ctx.screenToPlane(sx, sy, 0, 0, 1, 0, out)`.

**Stubs.** The engine builder creates `src/minigames/mgstub.js` (like `levels/placeholder.js`: title card, a
lit ground, Finish on E / tap, `ctx.mg.setScore(meta-appropriate test value)`) and `mg1.js … mg10.js` that call
it; from that moment each stub belongs to its minigame builder. Also `src/minigames/mgkit.js` (engine-owned, small,
pure): `forTouch(text, touch)`, `createHints(ui, ctx)` → `{ objective(key, text, keys), set(a, b), tick(dt), clear() }`
(the level16 20 s / 45 s rule), `createGen()` → `{ gen, bump(), after(t, fn) }` (gen-guarded `ctx.after`),
`fmtInt(n)` ("12,345"), `fmtMs`, and `sharedKing(ctx)` = `ctx.shared("mgKing", () => createPlatypus(ctx.THREE,
{ variant: "king" }))` — the ONE factory for the `"mgKing"` key (M4 and KIT-D both import it from here, so M4 does
not depend on the defense kit and the factory can never differ). Whoever uses the shared king resets its tint,
scale, visibility and any gear it parented in `exit()`. Minigames import these instead of copying them.

**Shared worlds are shared with the STORY levels.** `ctx.shared` is one pool for the whole session: `"fort16"`,
`"combat"`, `"tanks16"` are the very objects Level 16 uses. M1 and M6–M8 must undo, in `exit()`, every change they
make to them (night level, searchlights, alarm, the HQ flag swap, hidden props, collider changes, tank modes,
`combat.bulletDamage / maxShooters / aimScale`), and the M-playtests must start Level 16 after the minigame and
check it still looks and plays as before (screenshot + `state()`).

## A5. Leaderboards (`src/online.js`, `src/ui.js`, `src/main.js`; `../platyfy-online.js` needs NO change)

Ten boards, ids **`"platypus-m1" … "platypus-m10"`** (valid `LIMITS.KEY`). Direction and limits:

| board | measures | lower better | min | max (plausibility) | unit on cards |
|---|---|---|---|---|---|
| M1–M5 | run time (ms) | yes | 1000 | 6 h and ≤ wall clock since `startMg` + 3 s | `TIME 4:12.30` |
| M6–M8 | coins ended with | no | 0 | 10,000,000 | `12,450 COINS` |
| M9 | platypusses smacked | no | 1 | 5,000 | `287 SMACKED` |
| M10 | plants ended with | no | 0 | 999 | `37 PLANTS` |

Higher-is-better boards reuse exactly the Level 4 coins path (`fb.submitScore(board, v, { lowerIsBetter: false,
min, max })`, `fb.getTop(board, 50, { lowerIsBetter: false })`). The relay has no minigame endpoints, so
minigame boards ALWAYS go through the fallback module: when `live === "fb"` use `fb`; when `live === "yes"`
(not the case today) lazily `import(fallback)` + `ping()` once for minigame boards only; offline / no fallback →
`{ ok: false, offline: true }` and the board shows "Leaderboards coming soon".
New online API: `startMg(m)` (`runs["m" + m] = { t0 }`), `hasMgRun(m)`, `submitMg(m, value)` (same "noname"
deferral and queue rules as `submitTime`), `topMg(m)` → `{ ok, rows: [{ rank, name, value }], me? }`.

`finishRun` minigame branch: `value = MG_LOW ? ms : the value from ctx.mg.setScore (0 if never set → not
submitted)`; `pb = !practice && progress.mg.setBest(m, value)`; `r = { mg: m, board: 100 + m, value, unit,
ms, pb, practice, rank }` (`board` stays a NUMBER like today's `r.board === 18` for 17.5: ui.js compares and
`openBoards(r.board)`s it); submit when `online` has the run and not practice. Note `finishRun` today returns early
unless `runTimer.level === activeN`: `runTimer.start(id)` must get the same `100 + m` id.
ui.js today: `openBoards(n)` clamps `n` to `1..TAB_COUNT` and focuses `tabs[curTab - 1]`; the tab-row keydown
clamps to `TAB_COUNT`; `myBest(n)` / the board title read level data. Each needs an explicit 101–110 branch (a
separate `mgTabs[]` array), or minigame boards silently open Level 1's.

**Leaderboards panel.** A second tab row under the level tabs: a small heading "MINIGAMES" then tabs `M1 … M10`
(same `.btab` style, colours = the circle colours; `aria-label="Minigame N"`). Internally tab ids 101–110
(`curTab`), arrow keys walk across both rows. Each board title says what it measures:
"Minigame 1: fastest times", … "Minigame 5: fastest times", "Minigame 6: most coins when you won",
"Minigame 7: …", "Minigame 8: …", "Minigame 9: most platypusses smacked", "Minigame 10: most plants when you
bought your win". Column header TIME / COINS / SMACKED / PLANTS; `myBest` uses `progress.mg.best(m)` with the
unit ("Your best: 287 smacked"). The result card (`resultHtml`, run card title "MINIGAME N") shows the value
with its unit, NEW BEST!, rank, "See leaderboard" → `openBoards(100 + m)`. Locked minigames' tabs still show their
board (people can look).

## A6. Shared kits (two kit builders; files and APIs are binding)

### A6.1 `src/minigames/kit-transform.js` — THE TRANSFORM KIT (M1–M5)

`createTransformKit(ctx, opts) -> tk`. Pure game module (no DOM). Uses `ctx.abilities.shoot` (the ZAP) and
`ctx.abilities.scream` (the one-tap BURST), `fx`, `audio`, `ui` HUD setters.

```js
opts = {
  crowdMax: 48,                 // turned platypie drawn with createPlatypusCrowd(THREE, crowdMax) (≤ 2 calls)
  pawnMax: 0,                   // tiny figures (M2, M4 parade): ONE InstancedMesh, ≤ 1200 instances, ~60 tris each,
                                // vertex-shader morph human-pawn → platypus-pawn per instance (aTurn 0..1)
  zap:   { rate: 4, range: 18, assist: 0.35, color: 0x8ff7ff, label: "Zap" },
  burst: { radius: 6, cooldown: 7, power: 3 },     // the scream slot, tap: true, label "BURST"
  total: 0, label: "turned",                        // HUD meter "12 / 38 turned"
  spectacle: 1,                                     // 0..3: scales poof fx size / count / camera shake
}
tk.group; tk.setWorld(world)                        // heightAt for placing turned platypie
tk.addTarget({ x, y, z, r = 0.5, hp = 1, kind, size = 1 /* result platypus scale */, tint, paint,
               ref /* optional live object with x,z,alive (combat enemy, tank) */, obj /* Object3D hidden on turn */,
               pawns /* [i0, i1) pawn range turned with it */, shield /* needs a BURST first */, onHit(t, left), onTurn(t) }) -> t
tk.targets                      // live list (also fed to ctx.abilities.targets; turned ones get alive = false)
tk.enable(o) / tk.disable()     // wire / unwire the zap + burst slots and the HUD meter
tk.zap(t, n = 1) / tk.turn(t, o)      // programmatic (cutscenes, tests)
tk.turned, tk.total; tk.onAllTurned = () => {}; tk.onTurn = (t) => {}
tk.platypie.mode(m)             // turned ones: "cheer" (in place) | "follow" (a conga behind the player, ≤ 24) | "wander"
tk.guide(on)                    // ping + fx.beacon on the nearest untouched target (the child always knows where)
tk.createMorph({ kind: "sphere" | "points", radius, segments = 96, count = 40000, colorA, colorB }) -> { mesh, set(k 0..1), update(dt) }
                                // a mesh (or Points) whose vertex shader blends a sphere (or random cloud) into a curled
                                // platypus built from platypus.js platypusSurface()/platypusBodyRing() (the real body shape);
                                // ONE draw call, built once; set(k) only writes a uniform. Used by M3 (Earth, Moon), M5 (universe).
tk.update(dt, t); tk.reset(); tk.state() -> { turned, total, burstReady, targets: n }
```
**The ZAP** (fire slot: F / left mouse held / red Fire button on touch; auto-target as LEVELS2.md A4): every shot
is a sparkly cyan-rainbow beam (`fx.tracer(from, to, 140, color)` + `fx.sparkle` at the hit) and `audio.zapFire`
/ `zapHit`. A hit removes 1 `hp`; the target flickers rainbow (`onHit`). At 0: **TURN**.
**The BURST** (scream slot, one tap): `platypus.scream(1)`, `audio.scream`, `fx.screamWave` ring, every target
within `radius` takes `power` hits at once and shields within it pop. Cooldown shown on the button.
**TURN (bloodless, the signature moment):** `fx.transformSwirl(x, y, z, 1.2, 1.9 × size)` (the real signature is `(x, y, z, seconds = 2.6, height = 1.9)`:
the 4th argument is a DURATION, clamped 0.3..12 s — never scale it by size) + pink fluff poof
(`fx.confetti` 24 × spectacle) + `audio.transform()`; the target's own mesh / instance shrinks to 0 in 0.25 s
(`obj.visible = false` / `ref.remove()` / pawn `aTurn` 0→1); a crowd platypus pops in at the same spot
(scale `size`, overshoot 1.25 → 1 in 0.4 s, tint/paint from the target) and does one happy hop (`anim "cheer"`).
`ui.setExcitement(turned / total, turned + " / " + total + " " + label)` and `ui.setArmy(turned, "Platypie")`.
Budget: crowd 48 ≤ 2 calls / 22k tris; pawns 1200 ≤ 1 call / 72k tris (only M2/M4 allocate them); beams/fx via
the shared `fx`. `tools/kit-transform-unit.cjs` (node): hp/burst/shield bookkeeping with a fake ctx.

### A6.2 `src/minigames/kit-defense.js` + `src/minigames/kit-defense-data.js` — THE DEFENSE KIT (M6–M8)

**Perspective (decision): third-person HIGH chase camera** (the engine follow camera with `cam.pitch = 0.92`,
`cam.wantDist = 9`, `cam.minDist = 6`, `cam.maxDist = 12`): the base, the soldier and the incoming platypie are all
on screen at once; on touch the Fire button auto-targets (LEVELS2.md A4 shoot: nearest in the cone, else nearest
within 60 % range), with a mouse the gun aims at the cursor; no camera skill needed. Movement is the engine's
player physics (WASD / stick), the platypus model is hidden (`player.hidden = true`) and the kit's HUMAN SOLDIER
avatar follows `player.x/z/yaw`.

`kit-defense-data.js` (pure data + pure functions, node-testable; ids and `bit`/`slot` numbers are SAVE FORMAT
and never change once shipped): `ENEMIES`, `POWERUPS`, `WEAPONS`, `UPGRADES`, `BOSSES`, `waveCoins(def)`,
`priceOf(id)`. (Wave tables are NOT here: they live in each mgN.js, Part B.)

`kit-defense.js`:
```js
createDefenseKit(ctx, {
  world,                           // the fort16 world (shared "fort16")
  base: { x, z, r, hp, name: "HQ" },   // the thing to defend (the fort's HQ building)
  spawns: [{ x, z }, …],           // entry points (gates / wall breaches) with route waypoints toward the base
  pads: [{ x, z }, …],             // turret pads (2)
  tier: 6 | 7 | 8,                 // which shop items show (≤ tier)
}) -> dk
dk.group; dk.update(dt, t); dk.reset(); dk.state()
dk.startWave(def, onCleared)       // def: { n, groups: [{ type, count, every (s between spawns), at (s offset), from: spawn index | "any",
                                   //        powers: { shield: p, boots: p, jet: p, giant: p, heal: p, … } }], boss: id | null, bonus }
dk.stopWave()
dk.openShop(onReady)               // ui.openShop with WEAPONS + UPGRADES of tier ≤ dk.tier, prices, owned state; buys via armory
dk.coins                           // live balance = armory.coins + pending; dk.commit() banks pending (armory.earn, durable)
dk.baseHp, dk.baseMax; dk.onBaseFell = () => {}; dk.onPlayerDown = () => {}
dk.weapon; dk.selectWeapon(id)     // trick buttons 1..5 = owned weapons (best five; keys 1–5)
dk.avatar                          // { group, muzzle, flinch(), cheer() }
```
- **Avatar:** a stylised-realistic soldier (helmet, vest, boots, a chunky toy-like foam blaster) built in the kit
  with `kit3.js` `createMerger`: ≤ 6k tris, ≤ 3 draw calls, 9 rigid parts posed by transforms (walk / run / aim /
  hurt / cheer). Casts shadow. Reads as a person, not a block.
- **Enemies:** `createPlatypusCrowd(THREE, 72)` (≤ 2 calls, 32k tris at 72) with per-type tint / paint / scale;
  power-ups as ONE instanced prop mesh (bubble shield, glowing boots, jetpack, crown for giants) + crowd `fade`
  for phantoms; enemy fluff-ball spit = one instanced sphere mesh. ≤ 40 alive at once (spawns queue).
  Steering: walk the spawn's waypoint route, then straight to the base; circle colliders (`world.colliders`) push;
  `jet` ignores walls. At the base: they nibble it (`dps`), wobble, `audio.cushionHit` ticks.
- **Shots:** `ctx.abilities.shoot.enable({ rate, range, auto: true, muzzle: dk.avatar.muzzle, targets: aliveList })`
  re-enabled on weapon change; `onFire` → the kit resolves hits (pierce / splash / spread), `fx.tracer` in the
  weapon colour, `fx.muzzleFlash`, `audio.gunshot` (pitched up and softened for foam weapons — use a
  `kit-defense` own sfx through `audio.sfxBus()` for "pew" sounds, LEVELS4.md A7 conventions).
  Grenades = the potion slot (`ctx.abilities.potion`: hold Q / Potion button, arc + landing ring), count from
  `UPGRADES.grenades`.
- **Bloodless defeat:** the platypus spins, goes "boing" (`audio.ballBounce`), poofs into a PLUSH TOY of itself
  (one instanced plush mesh, max 30, they bounce and fade after 6 s) + `fx.confetti` + coin sparkle
  (`fx.coinSparkle`) + `ui.floatText("+7", sx, sy)`; coins added to pending.
- **Player:** `ctx.health.enable({ max: 5 + armor, hearts: true, regen: 0.25, regenDelay: 5 })`; bites (1 heart)
  and spit (1 heart, 0.8 s telegraph). `onDeath` returns true: 3 s "Back to base!" then respawn at the HQ door
  with 2 s mercy. Never loses coins.
- **Base:** `ui.setExcitement(hp / max, "BASE " + hp)`; falls at 0 → `onBaseFell` (the minigame shows
  `ui.showGameOver({ title: "THE BASE FELL!", sub: "Your coins and weapons are safe.", retry: "Try wave N again" })`).
  Shield generator / repairs from UPGRADES.
- **Shop between waves:** `dk.openShop` — after every cleared wave (and before the first one): wave clear bonus
  banner, coins banked (`commit`), `armory.setRun(m, wave)` (durable), then the shop panel with READY.
- **Bosses:** a king-variant platypus from `mgkit.sharedKing(ctx)` (shared key `"mgKing"`, ≤ 30k tris, 12 calls)
  re-dressed per boss by tint + a small gear prop; attack timings use `platypus.attacks` (binding numbers in
  LEVELS2.md B3) with `fx.dangerZone` / `fx.telegraph` tells; `ui.boss.show(name, phases)`.
- `tools/kit-defense-unit.cjs` (node): prices, damage tables, wave coin totals per minigame (prints the economy
  table of B6–B8 and fails if a minigame cannot afford its tier's first weapon by wave 3 of that minigame with
  average play), armory spend/earn through a fake `progress.mg.armory`.

## A7. Debug seam and engine tests

`window.__platy` additions (every call that changes a result marks the run assisted, as today):
```js
__platy.startMinigame(m, o)
__platy.mg = {
  state() -> { n, unlocked, beaten, best, isNew, armory: { coins, e, s, own, up, run }, score },
  unlockAll(), lockAll(), beat(m), setBest(m, v),
  win(), setScore(v), skipTo(name),           // delegate to the running minigame
  coins(n),                                    // armory.earn(n) (assisted)
  resetArmory(), setArmory({ e, s, own, up, run }),
  tap(sx, sy),                                 // synthesize onTap at CSS pixels (bots for M9/M10)
  visible() -> { glMean, glStd, cover }        // render once + readPixels 16×16 grid (mean/std luma 0..1), and the
                                               // max opacity of #black, #white, .cine-fade, .cine-eye: "cover"
}
```
`tools/playtest-mgengine.cjs` (serve the repo root as `playtest-engine4.cjs` does; mock the fallback board module
like `playtest-fallback.cjs`): menu at 1280×720, 1920×1080, 768×1024, 390×844, 844×390 — screenshots at the top
and scrolled to the bottom (`mgengine-menu-<w>x<h>-top.png` / `-mg.png`), and the agent LOOKS at every one with
the Read tool; the 17 level circles unchanged; NAME / TROPHY / save buttons have identical `getBoundingClientRect()`
before and after scrolling; `#mgHint` visible and not overlapping any button or circle; wheel scroll
(`page.mouse.wheel`), keyboard (PageDown, ArrowDown, End, Tab to the M1 circle → in view), touch swipe via CDP
`Input.synthesizeScrollGesture({ x, y, yDistance: -500, gestureSourceType: "touch" })` on a touch-emulated page;
unlock rules (fresh → all locked; `setEnding(17,"won1")` only → M1 locked with "the normal way"; `lost1` → M1 open,
NEW badge, reload keeps it; M1 win → M2 unlock animation + scrolled to the section); locked click texts; save:
armory earn/spend → reload → same balance; tamper a stale localStorage copy with a higher `arm.s`-less balance →
no resurrection; reset progress wipes mg; boards: 10 tabs, titles, units, submit + order for a low and a high board
(mock), result card text; tap mode + `screenToPlane` on the stub; pause on blur (minigame) and NOT on a story
level; `showGameOver` does not record a win; `node tools/save-unit-mg.cjs` and `node tools/playtest.cjs --quick`
still pass. No console errors anywhere.

--------------------------------------------------------------------------------------------------

# Part B — the minigames (binding storyboards)

Common to all ten: title card `cinema.titleCard({ kicker: "MINIGAME N", title }, …)`; a 6–10 s skippable intro
(Enter / hold Skip) that SHOWS the goal; the objective line is always on; `ctx.debug.mgN = { …modules… }`;
`STEPS` + `skipTo(step)` for every beat (tests); `hardStop()` at the top of every beat starter; music via
`ctx.music` states (existing `combat`, `boss`, `flight`, `chill`, `tribe`, or own `music.define` in the
minigame's sound module); win per LEVELS4.md A10; sounds through `audio` (existing names) or the builder's own
`src/minigames/mgN-sound.js` on `audio.sfxBus()`. Per-scene budget is measured with `state().render` and must
stay < 150 calls / < 250k tris everywhere (target column below is the plan).

| | title | world | reuse | target time | calls / tris (plan) |
|---|---|---|---|---|---|
| M1 | ZAP THE ARMY | fort16 base, late afternoon | fort16, combat, tanks16, kit-T | 4–6 min | 95 / 215k |
| M2 | PLATYPUS WORLD | the world map (own) | kit-T (pawns), cushions-style sea | 4–6 min | 60 / 190k |
| M3 | PLANET PLATYPUS (AND THE MOON) | Earth biomes ring, then the Moon (own) | kit-T morph, engine A6 gravity | 5–7 min | 55 / 160k |
| M4 | EVERY BEAST AND GOD | the Cloud Arena in space (own) | kit-T, king-variant platypus | 6–8 min | 70 / 200k |
| M5 | THE UNIVERSE | a rail through space (own) | kit-T points morph | 4–6 min | 35 / 120k |
| M6 | DEFEND THE BASE: WAVES 1–10 | fort16 yard + HQ | kit-D | 6–8 min | 100 / 210k |
| M7 | DEFEND THE BASE: WAVES 11–20 | same | kit-D, boss | 7–8 min | 105 / 215k |
| M8 | DEFEND THE BASE: WAVES 21–30 | same, glitch sky | kit-D, bosses | 7–8 min | 110 / 218k |
| M9 | ZOMBIE SMACK (2D) | side view yard + house (own) | none | 3:00 + intro | 15 / 10k |
| M10 | THE CURSED GARDEN | garden + market stall (own) | cushions, tap mode, shop | 6–8 min | 70 / 170k |

## M1 — ZAP THE ARMY (fight the military; turn them ALL into platypie)

**Setting.** Level 16's base (`ctx.shared("fort16", () => createFort16(ctx))`, same factory as level 16),
`setNight(0.15)` (late golden afternoon, readable), searchlights off, alarm on after the first zap. The
platypus arrives at the torn fence gap glowing cyan: Wizard Wobble's voice (caption only, `ui.say` who "Wizard
Wobble"): "They kept chasing platypuses. Let's give them a taste of it. Turn EVERYONE into a platypus!"
**Controls.** Move WASD / stick; ZAP = F or left mouse (hold) / red Fire button (auto-aim); BURST = R / purple
Burst button (ONE tap); jump Space / button. Camera as usual.
**Goal text.** "Zap every soldier and tank into a platypus! (12 / 38 turned)" — the HUD meter label carries the
count; `tk.guide(true)` pings the nearest unturned target.
**Flow (zones; each zone = a checkpoint; turned targets stay turned on respawn):**
1. GATE (fence strip, towers): 8 soldiers (2 up the south towers — zap from below). `combat` soldiers, real
   bullets (`combat.bulletDamage = 1`, `maxShooters = 2`).
2. MOTOR POOL: 6 soldiers + 2 tanks (`tanks16.spawn`, mode "guard"; shells 2 hearts, telegraphs as B5). A tank
   needs 6 zaps (it shudders, its star glows pink each hit) — no climbing in this minigame.
3. BARRACKS: 6 soldiers waking up in pyjamas (soldier kind; they stumble out of the door: free, easy zaps).
4. YARD: 8 soldiers + 3 officers (2 zaps: the cap flies off first) + BIG BERTHA (heavy tank, 10 zaps, 2 shells).
5. HQ: 2 soldiers + 1 officer at the door; upstairs THE GENERAL (5 zaps; he runs around the desk shouting
   "Not my medals!"; turning him = the last one).
Totals: 30 soldiers + 4 officers + 3 tanks + 1 general = **38**. A soldier/officer that is turned is
`enemy.remove()`d (no body) and a platypus pops in (olive tint, size 1.4); a tank becomes a GIANT platypus
(size 4.5, it sits up and waves its tail; the tank group is hidden for good); the general becomes a platypus with
a tiny peaked cap (paint gold). Turned platypie `follow` you in a conga (≤ 24; extras cheer in place).
**Win.** 38/38 → the HQ flag swaps to a platypus flag, every platypie cheers (`tribeCheer`), end card
"THE WHOLE ARMY IS PLATYPIE." sub "MINIGAME 1 COMPLETE". Board: time.
**Difficulty.** Hearts 6, regen 0.25/s after 5 s; respawn at the zone start (the clock keeps running = the
speedrun penalty). BURST (radius 6, cooldown 7 s) turns groups at once: the skill route. Assist (tries ≥ 3 in a
zone): `combat.aimScale 1.2`, tank aim 1.75 s.
**Audio.** `music.play("combat")` intensity by alive count, `boss` phase for Bertha + the general; `siren` after
first zap; `zapFire/zapHit/transform/scream`; turned soldiers' voice: `guardVoice("hurt")` pitched up into a
squeak (own sfx "boing").
**Budget.** fort16 ≤ 45 calls/120k (yard view), combat ≤ 12/23k (≤ 12 humans alive per zone — spawn the next zone
on entry), tanks 6/18k, crowd 2/22k, player 12/30k, fx ≈ 10 → ≈ 95 calls / 215k.

## M2 — PLATYPUS WORLD (turn the world into platypusses)

**Setting.** A huge cosy WORLD MAP diorama (`src/minigames/mg2-world.js`): 6 continents (merged, noise-edged,
vertex-coloured: grass, desert, snow, forest) raised out of a shallow sea (`fx.createWater`-style water; wading
is allowed and 20 % slower), 120 × 70 m, land bridges between continents. The platypus is GIANT here: tiny houses
(0.25 m), tiny people (pawns 0.12 m). Camera `wantDist 6.5, maxDist 10, pitch 0.6`; `player.maxSpeed = 5`.
**Controls.** As M1 (ZAP, BURST, move, jump).
**Places.** 30: 18 TOWNS (8 houses + 16 people each; 1 zap), 9 CITIES (towers, 40 people; 3 zaps), 3 MEGACITIES
(skyscrapers in a glass DOME: first one BURST next to it pops the dome, then 6 zaps; 80 people). Each place is a
`tk.addTarget` with its pawn range; on turn every person in it pops into a little platypus (pawn morph, staggered
0.6 s wave from the centre) and the houses get platypus-bill roofs (instance colour + a roof-bill instance).
**Goal text.** "Zap every town and city on Earth! (places 12 / 30)"; HUD meter label "3.1 billion people turned"
(each place = its share of 8 billion; just a fun number). `tk.guide(true)` + a glowing dot on every unturned place.
**Hazards.** Tiny jets (instanced, 6 max) fly over cities and drop NET BOMBS: a ring telegraph r 1.6 for 1.2 s →
1 heart (bloodless net, you shake it off). Hearts 5; respawn at the last turned place.
**Flow.** Start in Europe-ish centre continent; route is free; continents fill with platypus brown as their places
turn (a per-continent uniform lerps the vertex colours). Last place → camera pulls up (cinema shot) over a
completely brown-and-cream planet map → end card "THE WHOLE WORLD IS PLATYPUSSES." Board: time.
**Budget.** world 12 calls/45k, houses (instanced 400 × 40 tris) 1/16k, pawns 1200 × 60 = 1/72k, jets 1/3k,
crowd platypie at megacities 2/22k, player 12/30k, water 1/2k → ≈ 60 calls / 190k.
**Audio.** `music.play("flight")` (bright), crowd murmur per city (`audio.crowd` soft), `transform` on each place,
a rising chime when a continent completes (`questDone`).

## M3 — PLANET PLATYPUS (make the world a platypus, and the moon)

**Part 1 — EARTH CORES.** A ring of six biomes around a central plain (`mg3-planet.js`, ⌀ 70 m): volcano, ice,
desert, jungle, city, ocean shelf. In each stands a PLANET CORE (a tall crystal pylon). ZAP-HOLD a core for
**3 s** within 12 m (a charge ring fills; letting go keeps 50 %); the core cracks into a platypus-shaped crystal.
PLANET DEFENSE: every 2.5 s a meteor (bloodless, a glowing pillow-rock) targets the player: ring telegraph r 2,
1.2 s → 1 heart. Hearts 5, checkpoint per core.
Goal: "Charge all 6 planet cores! (2 / 6)". After 6/6: the cutscene pulls the camera into space; the EARTH
(`tk.createMorph({ kind: "sphere", radius: 9 })`) morphs over 5 s into a giant curled platypus (oceans become the
bill's sheen, continents the fur), it blinks.
**Part 2 — THE MOON.** Low gravity (`player.gravity = 5.5, player.jumpV = 6.5`, engine A6 opt-ins), a grey crater
world (`maxStep`, `fallOff` platforms, `killY` → respawn). Five MOON CORES on crater rims and floating rocks
(jump puzzles that are only possible because you float); rolling moon boulders telegraphed by dust trails. Each
core: 2 s hold. Then the Moon morphs into a smaller platypus that swims around the Earth-platypus.
**Win.** End card "THE EARTH AND THE MOON ARE PLATYPUSSES." Board: time.
**Budget.** biome ring 20/90k, cores 1/4k, meteors 1/2k, morph sphere 1/40k (96 segments), player 12/30k →
≈ 55 / 160k. **Audio.** `music.play("flight")` then `boss` intensity on the last core; a deep planet "hum" bed
(own sfx), a whale-like groan + `transform` at each morph.

## M4 — EVERY BEAST AND GOD (make every beast and god in the universe a platypus)

**Setting.** THE CLOUD ARENA: a floating island of giant cushions (`createCushionField` own instance, radius
20 m clipped) in deep space with a nebula sky (`mg4-arena.js`). Five beings arrive one by one (`mg4-beasts.js`,
each ≤ 30k tris, ≤ 8 calls, built once, only one in the scene at a time); each has a TRANSFORM METER (the boss bar
`ui.boss.show(name, 1)` filling UP to "turned") fed by zap hits **only in its open window** (a glow shows when):
1. **THE THUNDER DRAGON** — circles the arena, swoops along a telegraphed line (dodge), lands and roars: the
   belly glows for 4 s (zap it). Meter 30 hits (3 landings).
2. **THE STAR KRAKEN** — in the central pool; 8 tentacles slam down on red circles (r 1.6, 1.0 s tell); a
   slammed tentacle sticks for 3 s with a glowing tip (zap). 8 tips × 4 hits.
3. **GORBO THE SPACE BEAST** — a giant walking beast; after each stomp (shock ring: JUMP it) its toe-gems glow
   for 3 s. 4 stomps × 8 hits.
4. **THE SKY KING (a god)** — floats, drops lightning circles in patterns; his crown sparks glow after each
   pattern: BURST next to him knocks him down for 4 s (zap). 3 knockdowns × 10.
5. **THE TIME GODDESS (a god)** — slow-time bubbles (inside: you move at 40 %); her hourglass glows each time it
   flips (every 6 s, for 2.5 s). 6 flips × 6.
Each being, when its meter fills: `fx.dissolve` + `transformSwirl` × 3 → the shared king-variant platypus
(`"mgKing"`) puffs in at 3–5× size wearing one signature item (dragon wings / star tentacle crown / gem toes /
the god's crown / the hourglass), bows, and floats up to sit on a cloud seat around the arena (5 seats).
**Finale: THE PARADE.** 60 small beasts (unicorns, griffins, yetis, sea serpents — pawn silhouettes from the
kit's pawn mesh in 4 shapes) stampede around the rim; BURST turns everything within 6 m: 3–4 bursts with the
cooldown shortened to 3 s here. "EVERY BEAST AND GOD IS A PLATYPUS." Board: time.
**Controls.** As M1. Hearts 6, checkpoint per being (its meter resets to its last full quarter).
**Budget.** cushions 3/40k, sky 2/2k, one being ≤ 8/30k, king platypus 12/30k (after the first turn), pawns 1/36k
(600), player 12/30k, fx ≈ 10 → ≈ 70 / 200k. **Audio.** `music.play("boss")` with `setPhase(i)` per being;
`bossRoar` (dragon, Gorbo), `thunder` (Sky King), `clockTick` (goddess), `tribeCheer` + `victory` at the end.

## M5 — THE UNIVERSE (turn the universe into a platypus)

**Setting.** A RAIL through space (`mg5-space.js`): the platypus surfs a glowing cosmic cushion along a closed
spline loop (≈ 45 s per lap at base speed), `player.scripted = true`, the level moves `platypus.group` and owns
the camera (`ctx.takeCamera()`, chase 4 m behind/above). Stars = one Points draw (20k), galaxies = instanced
sprites, giants = 3 custom meshes.
**Controls.** Steer inside a 7 × 4 m window around the rail: WASD / arrows / stick (touch: left stick as usual);
ZAP = F / left mouse / Fire button: auto-aims at the light nearest the screen centre within a 0.25 rad cone;
BURST (one tap) turns everything within 10 m. BOOST RINGS on the rail (fly through) = +40 % speed for 3 s.
**Stages** (the lap repeats until the stage quota is met; the clock is the board, so fewer laps = faster):
1. **STARS:** 40 stars along the loop (1 zap each), quota 30. Each turns into a tiny star-platypus that follows.
2. **GALAXIES:** 24 spiral galaxies (3 zaps), quota 18. Each swirls into a platypus-shaped galaxy.
3. **THE EDGE:** 12 cosmic giants — black holes (pull you toward them: steer away), nebula whales, quasars
   (6 zaps, BURST counts 3), quota 12 (all).
Then THE UNIVERSE: the camera pulls back forever; the star Points (`tk.createMorph({ kind: "points", count: 40000 })`)
gather from a random cloud into one gigantic platypus constellation that winks. "THE UNIVERSE IS A PLATYPUS."
Goal text: "Zap the stars! (21 / 30)", "Zap the galaxies! (4 / 18)", "Turn the cosmic giants! (3 / 12)".
Hazards: asteroid pillows on the rail (bonk: −20 % speed for 1 s, no damage). No hearts — this finale cannot be lost.
**Budget.** points 2 draws, galaxies 1/4k, giants 3/30k, rings 1/3k, player 12/30k, cushion board 1/2k →
≈ 35 / 120k. **Audio.** `music.play("flight")` max intensity, `windWhoosh` on boosts, `transform` chimes rising in
pitch with the count, a huge `victory` + `sadTheme`-free warm swell at the end (own stinger with `music.duck`).

## M6 — DEFEND THE BASE: WAVES 1–10 (you are the human)

**Setting.** The same base (fort16), seen from the other side: you are a HUMAN SOLDIER protecting HQ from the
platypie. The yard (z 63–96) is the arena; HQ (x 2..16, z 86..96) is THE BASE (100 HP). Spawns: the inner vehicle
gate (12, 52), the barracks door (−8, 63), and from wave 5 the east wall breach (36, 80). Turret pads at (−2, 84)
and (20, 84). Day light.
**Intro.** A sergeant (caption) — "Here they come! Shoot them with the foam blaster: they poof into plush toys.
Every one gives you coins. Spend coins on better weapons between waves!" The shop opens before wave 1.
**Controls.** Move WASD / stick; SHOOT = F or left mouse (hold; aims at the cursor) / red Fire button (auto-aim);
GRENADE = hold Q / green button, release (once bought); weapons 1–5 / trick buttons; jump Space.
**Goal text.** "Protect the base! Wave 3 / 10 — 14 platypie left", between waves "Shop: buy weapons, then READY!".
**Win.** Wave 10 cleared → the sergeant salutes, confetti, end card "THE BASE IS SAFE (FOR NOW)." Board value
`ctx.mg.setScore(armory.coins)` AFTER the wave-10 bonus is banked. Board: coins ended with.
**Waves** (counts; spawns spread over the wave: `every` 0.9–1.6 s, groups staggered; ≤ 40 alive):

| wave | waddler | sprinter | chonk | spitter | digger | medic | clear bonus |
|---|---|---|---|---|---|---|---|
| 1 | 8 | – | – | – | – | – | 10 |
| 2 | 10 | 4 | – | – | – | – | 20 |
| 3 | 14 | 6 | – | – | – | – | 30 |
| 4 | 12 | 6 | 2 | – | – | – | 40 |
| 5 | 14 | 6 | 3 | 3 | – | – | 50 |
| 6 | 16 | 8 | 4 | 4 | – | – | 60 |
| 7 | 14 | 8 | 4 | 4 | 4 | – | 70 |
| 8 | 18 | 10 | 5 | 5 | 5 | – | 80 |
| 9 | 18 | 10 | 6 | 6 | 5 | 3 | 90 |
| 10 | 22 | 12 | 8 | 6 | 6 | 4 | 100 |
+25 "Perfect defense" bonus per wave if the base ends it ≥ 80 % HP. Expected M6 income ≈ 1,900 coins.

**Enemy types** (`ENEMIES`, M6 set): | id | hp | speed m/s | base dps | coins | look |
`waddler` 20 / 1.6 / 2 / 2 / brown · `sprinter` 14 / 3.2 / 1 / 3 / sandy, red stripe, 0.85× · `chonk` 90 / 1.0 / 5 / 8 /
dark, 1.7× · `spitter` 30 / 1.4 / 1 / 6 / green stripe; stops 9 m from the player and spits a fluff ball (0.8 s tell,
1 heart) · `digger` 30 / 2.0 / 3 / 7 / burrows for the middle 70 % of its path (a dirt trail moves, untargetable),
pops up near the base · `medic` 40 / 1.4 / 1 / 10 / white with a pink cross-free heart patch; heals others 6 hp/s r 3.
**Weapons and upgrades for sale in M6** (`WEAPONS` / `UPGRADES`, tier 6; dmg per hit, rate /s, range m):
| id (bit/slot) | name | price | stats |
|---|---|---|---|
| `pea` (bit 0) | Pea Shooter | free (owned) | 10 dmg, 4/s, 14 m |
| `foam` (bit 1) | Foam Rifle | 60 | 14 dmg, 7/s, 18 m |
| `bubble` (bit 2) | Bubble Shotgun | 150 | 6 × 9 dmg, 1.4/s, 9 m, 30° spread |
| `pillow` (bit 3) | Pillow Blaster | 350 | 45 dmg, 1.6/s, 20 m, splash r 1.5 |
| `grenades` (slot 0) | Fluff Grenades (lvl 1–3) | 120 / 250 / 450 | potion slot: 2 / 3 / 4 grenades per wave, 60 dmg r 2.5 |
| `armor` (slot 1) | Helmet & Vest (lvl 1–2) | 120 / 300 | +1 heart each |
| `turret` (slot 2) | Sentry Turret (1 or 2) | 300 / 450 | auto 6 dmg 3/s r 12 on a pad |
| `repair` | Base Repair | 40 | +25 base HP now (consumable) |
| `magnet` (slot 4) | Coin Magnet | 100 | +10 % coins from every poof |
**Audio.** `music.play("combat")`, a `checkpoint` stinger + `payout` on wave clear; `alarm` short blast at wave
start; foam "pew" sfx (own); plush poof "boing". **Budget** fort16 45/120k, crowd 2/32k, props 2/6k, avatar 3/6k,
turrets 1/3k, plush 1/9k, fx ≈ 10 → ≈ 100 / 210k (the platypus model is hidden: not drawn).

## M7 — DEFEND THE BASE: WAVES 11–20 (actually good weapons; platypie with POWER-UPS; boss at 20)

Starts at wave 11 with everything bought before (armory). Base 150 HP (+ shield generator). Spawns add the west
gate (−36, 80). **Power-ups on enemies** from wave 11 (`POWERUPS`; chance per enemy in the table; ×coins):
`shield` bubble absorbs 40 % of max hp first (×1.5) · `boots` ×1.6 speed, glowing trail (×1.3) · `jet` jetpack,
flies 2 m up straight at the base over every wall, can be shot down (×1.4) · `giant` ×2 hp, 1.5× scale, a crown
(×1.8) · `heal` regen 4 hp/s on itself and r 3 (×1.5). A powered enemy wears its prop and a coloured ring.
New enemy types: `bruiser` 220 / 1.2 / 8 / 18 / 2.0×, headbutts sandbags · `hopper` 60 / 2.6 / 3 / 12 / hops over
cover · `bomber` 50 / 2.2 / 15 dmg once at the base (poofs into a fluff cloud) / 15 / carries a pillow bundle.

| wave | wad | spr | chonk | spit | dig | med | bruiser | hopper | bomber | power % | bonus |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 11 | 20 | 10 | 4 | 4 | – | – | 3 | – | – | 15 | 110 |
| 12 | 20 | 12 | 5 | 5 | 4 | – | 3 | – | – | 20 | 120 |
| 13 | 18 | 12 | 6 | 5 | 4 | 3 | 3 | 4 | – | 25 | 130 |
| 14 | 20 | 14 | 6 | 6 | 4 | 3 | 4 | 6 | 4 | 30 | 140 |
| 15 | 24 | 14 | 8 | 6 | 5 | 4 | 4 | 6 | 5 | 30 | 150 |
| 16 | 24 | 16 | 8 | 8 | 6 | 4 | 5 | 8 | 6 | 35 | 160 |
| 17 | 26 | 16 | 10 | 8 | 6 | 5 | 6 | 8 | 8 | 38 | 170 |
| 18 | 28 | 18 | 10 | 8 | 8 | 5 | 6 | 10 | 8 | 40 | 180 |
| 19 | 30 | 20 | 12 | 10 | 8 | 6 | 8 | 10 | 10 | 45 | 190 |
| 20 | 20 | 10 | 6 | – | – | – | 4 | – | – | 45 | BOSS 500 |

**BOSS (wave 20): GENERAL CHONKERS** — the king-variant platypus in an olive cap with medals, 3,000 hp, 2 phases:
`slam` (dangerZone r 3.5 at the landing, 2 hearts, binding timings), `charge` across the yard (a telegraph lane;
jump/step aside), summons 6 waddlers every 25 s; phase 2 at 50 %: `pound` shock rings + escorts with `shield`.
Defeat: he spins into a GIANT plush with a cap; 500 coins. Expected M7 income ≈ 6,000.
**Actually good weapons** (tier 7): `laser` (bit 4) Laser Rifle 900 — 22 dmg, 8/s, 24 m, pierces 2 ·
`freeze` (bit 5) Freeze Ray 1,200 — 8 dmg, 10/s, 16 m, slows 50 % 2 s, frozen platypie wear an ice-cube hat ·
`rocket` (bit 6) Cushion Rocket Launcher 1,500 — 120 dmg, 1/s, 26 m, splash r 3 · upgrades: `turret` lvl 3–4 Mega
Turrets 1,000 / 1,600 (×2.5 dmg) · `shieldgen` (slot 3) Base Shield 1,400 (base takes 50 % less) · `armor` lvl 3
800 · `grenades` lvl 4 900 (sticky). Win: wave 20 cleared → "THE GENERAL IS A PLUSHIE." Board: coins.
**Audio.** `combat` → `boss` (`setPhase`) for wave 20, `bossRoar`, `bossSlam`, `bossCharge`. **Budget** as M6 + boss
12/30k → ≈ 105 / 215k: the boss is +30k, so during boss waves cap alive enemies at 28 and plush at 20, and the fort16 yard view must come in ≤ 110k (CONTRACT aim < 220k; measure with `state().render` at the boss hook, the worst frame).

## M8 — DEFEND THE BASE: WAVES 21–30 (UNREAL platypusses, UNREAL weapons, bosses 25 and 30)

The sky over the base glitches into rainbow static (env + a scrolling-UV sky dome, no per-frame canvas). Base
200 HP. Power chance 60 % (20 % of those carry TWO). **UNREAL types:** `glitch` 120 / 2.0 / 4 / 30 — teleports 4 m
forward every 2 s with an RGB-split flicker · `splitter` 160 / 1.6 / 4 / 35 — poofs into 2 half-size (70 hp, 10 coins,
they don't split) · `phantom` 140 / 1.8 / 4 / 40 — faded and unhittable 1.5 s of every 3 s (crowd `fade`) ·
`mega` Rainbow Mega 900 / 1.0 / 20 / 120 — 2.6×, rainbow fur · `void` Void Waddler 300 / 1.5 / 6 / 60 — eats
grenades (immune to splash). UNREAL power-up: `prism` (immune to the last weapon that hit it for 2 s; ×1.6).

| wave | M7 mix × | glitch | splitter | phantom | mega | void | bonus |
|---|---|---|---|---|---|---|---|
| 21 | 0.6 | 6 | – | – | – | – | 300 |
| 22 | 0.6 | 6 | 6 | – | – | – | 320 |
| 23 | 0.6 | 6 | 6 | 6 | – | – | 340 |
| 24 | 0.6 | 8 | 6 | 6 | 2 | – | 360 |
| 25 | 0.3 | 12 | – | 8 | – | – | BOSS 1,500 |
| 26 | 0.5 | 6 | 6 | 6 | 2 | 4 | 400 |
| 27 | 0.5 | 8 | 8 | 8 | 3 | 4 | 420 |
| 28 | 0.5 | 10 | 10 | 10 | 4 | 5 | 440 |
| 29 | 0.5 | 12 | 12 | 12 | 5 | 6 | 460 |
| 30 | 0.3 | 8 | 8 | 8 | 2 | 2 | FINAL BOSS 5,000 |
("M7 mix ×" = wave 19's M7 counts scaled; rounded.)

**BOSS 25: THE UNREAL KING** — 6,000 hp; teleports (glitch), a rainbow BEAM sweep along a telegraph line (1.0 s
tell, 2 hearts; jump or step out), at 50 % splits into 3 clones of 1,000 hp each (all three must poof).
**BOSS 30: THE PLATYPUS OF EVERYTHING** — 12,000 hp, 3 phases: (1) giant 6×, slams + spawns unreal escorts;
(2) floats, rains glitch-cubes (danger circles); (3) shrinks to 2× and gets fast — charge + sweep combos.
Defeat: it poofs into the biggest plush toy in history, which lands on HQ with a squeak. End card "THE BASE IS
SAFE. FOREVER. PROBABLY." Board: coins ended with (after the 5,000 bonus). Expected M8 income ≈ 30,000.
**UNREAL weapons** (tier 8): `minigun` (bit 7) Rainbow Minigun 5,000 — 18 dmg, 20/s, 22 m · `eraser` (bit 8) Reality
Eraser 12,000 — a continuous beam 200 dps, 30 m, pierces all · `blackhole` (upgrade slot 5) Black-Hole Pillow
8,000 — grenades pull everything in r 5 then poof (80 dmg) · `armor` lvl 4–5 UNREAL Armor 6,000 / 9,000 (+1 heart
each, regen 0.5/s) · `turret` lvl 5 Rainbow Turrets 7,000 (pierce).
**Audio.** `combat` (a glitched variant via own `music.define("glitch", …)`), `boss` for 25 and 30, `robotBeep` +
own "glitch" zaps. **Budget** as M7; the Unreal King's three clones are crowd instances at 3× with the king tint
(cheap); only the real boss uses the 30k "mgKing" model → ≈ 110 / 218k (same caps as M7 during bosses; the glitch sky dome ≤ 2k tris).

## M9 — ZOMBIE SMACK (2D: platypus zombies come up from the ground)

**Setting (2D side view).** Left: your little platypus HOUSE (cushion roof, round door, a mailbox shaped like a
bill), a picket fence with 5 boards = your 5 HEARTS. To the right: a moonlit yard of soft dirt, 3 LANES (near,
middle, far — vertically stacked, drawn smaller and darker with depth). Zombie platypusses — plush, stitched,
green-grey, button eyes, arms out, very silly — DIG UP out of the dirt (dirt puff, flowers wobble) and shuffle
LEFT toward the house. Everything is ONE atlas (`mg9-atlas.js`, a 1024×1024 canvas drawn once at build:
7 zombie kinds × 4 walk frames + 1 smack frame + 1 dig frame, mallet, stars, flowers, dirt, house, fence,
hills, moon) on instanced quads with a per-instance frame/tint attribute: ≤ 15 draw calls, ≤ 10k tris.
Camera as A4 (near-orthographic, takes the camera); the yard's width = the visible width, so a portrait phone
sees a shorter yard and zombie speed is scaled by `width / 24` (same walk TIME on every screen).
**Controls.** `ctx.setPointerMode("tap")`. Mouse: click a zombie (a big cushion MALLET follows the cursor via
`onPointerMove` and slams). Touch: tap a zombie (hit radius = max(0.9 m, 44 CSS px)). Keyboard: W/S or ↑/↓ select a
lane (the lane glows; read `ctx.input.y` and act on its edges -1/0/+1 — these are movement keys, not actions),
Space or J = SMACK the zombie nearest the house in that lane (they reach the level as `onAction("jump")` /
`onAction("primary")`). NOT Enter (main.js sends Enter to `ui.advance`, never to the level) and NOT 1/2/3 (trick
keys reach the level only while `ui.setTricks` shows buttons). A key hint chip on desktop: "↑↓ lane · SPACE smack".
No stick, no camera control. The engine's touch buttons are hidden (`ab.buttons({})`, no jump).
**Goal text.** "SMACK the zombies before they reach your house! Keep your house safe until the clock hits 0:00."
HUD: `ui.setCountdown(sec, "", [60, 60, 60])` (3:00 → 0:00, segment ticks at 2:00 and 1:00), `ui.setWave("ROUND 7")`,
`ui.setArmy(smacked, "Smacked")`, hearts = fence boards (`ctx.health.enable({ max: 5, hearts: true, regen: 0,
respawn: false, invuln: 0 })` — `invuln: 0` or a second zombie reaching the fence within 0.9 s would be free;
damage with `quiet` so the hidden platypus does not flinch; `health.damage` is refused while `cinema.playing`, so
no cinema may run during play). At each minute boundary (2:00, 1:00) one lost fence board is mended (+1, banner
"FENCE FIXED!") so a child who survived a minute is never one bump from losing.
**Rounds and the clock (the "1 minute per 10 levels" design).** 30 rounds. Round r has a QUOTA `Q(r) = 4 + r`
smacks; meeting it starts round r+1 at once with a banner "ROUND 8!" (`audio.comboUp`) — the faster you smack,
the sooner the next round and the MORE spawn. A slow player is lifted: at 2:00 left the round becomes ≥ 11, at
1:00 left ≥ 21 (banner "NEXT MINUTE: ROUNDS 11–20"). After round 30 it stays at 30 ("ROUND 30+") until 0:00.
**Spawning.** Continuous: rate `λ(r) = 0.6 + 0.06·r` per second (0.66/s at round 1, 1.8/s at round 20, 2.4/s at
round 30; + a burst of `max(2, ⌊r/4⌋)` the moment a round starts), into a random lane at a random x in the right
60 % of the yard; walk speed `1.2 × (1 + 0.02·r)` m/s on a 24 m yard (≈ 16–20 s to the fence). Cap 20 on screen.
(The first draft's `0.8 + 0.12·r` = 4.4 zombies/s at round 30 ≈ 8 taps/s with the multi-hit kinds for a whole
minute: unbeatable on a phone, and M9 is the only way to unlock M10. Beating M9 must be possible for a child;
the board — how many you smacked — is where the skill shows.) Tuning gate in `tools/playtest-mg9.cjs`: a bot
that taps at most 2.5 times/s with 250 ms reaction and 85 % accuracy must survive to 0:00 in ≥ 4 of 5 seeded runs.
**Kinds** (hits to poof · from round · notes): Shambler 1 · 1 · basic. Runner 1 · 6 · 2× speed, sneakers.
Helmet 2 · 9 · a saucepan helmet flies off on hit 1. Digger 1 · 13 · walks UNDER the dirt (a moving mound),
pops up 6 m from the house — smack fast. Big Mama 4 · 18 · slow; on poof 2 baby zombies pop out. Balloon 1 · 21 ·
floats over the far lane on a balloon, drops down at the fence (smack it while floating). King Zombie 8 · 28, and
ALWAYS in the last 30 s · wears a crown, slow, 2 fence boards if it gets there. **Near the end** (last 30 s of the
clock, and rounds 8–10 / 18–20 / 28–30) the spawn table shifts toward the hard kinds (weights ×2.5).
**Smack.** A mallet BONK (`audio.punch` + `cushionHit`), cartoon stars, the zombie squashes flat, poofs into
fluff + a flower sprouts where it stood (2 s). Combo: smacks within 0.6 s chain "x5 COMBO!" (`ui.setCombo`).
Missed smacks just thump the dirt. Score = poofed zombies (multi-hit ones count once when they poof; babies count).
**Ending.** 0:00 with ≥ 1 fence board → the sun rises, the zombies yawn and sink back to sleep, "YOUR HOUSE IS
SAFE!" → `ctx.mg.setScore(smacked)` → `ui.showComplete({ kicker: "MINIGAME 9", title: "COMPLETE", sub: smacked +
" platypusses smacked" })`. Board: smacked. 0 boards → `ui.showGameOver({ title: "THE ZOMBIES GOT IN!", sub: "You
smacked " + n + ". (They just wanted a hug.)", retry: "Try again" })` → retry resets and calls `ctx.mg.retry()`.
**Audio.** Own spooky-silly `music.define("zombie", …)` (bouncy minor 132 bpm, intensity follows round), a dig
"schlorp" + groan "braaains... I mean... HUGS" mumble (own sfx, ≤ 6 voices), `timerTick` in the last 10 s,
`victory` at sunrise. **Pause** on blur (A4) is essential here.

## M10 — THE CURSED GARDEN (plant seeds, grow cursed platypus plants, sell them, BUY YOUR WIN)

**Setting.** A cosy fenced garden on the cushion fields (own `createCushionField` instance for the ground ring),
12 soil PLOTS in a 4 × 3 grid (4 open at the start, 8 behind "for sale" signs), the SEED SHACK (left), the MARKET
STALL with a counter (right) where customers queue, and a big golden case labelled "YOUR WIN — 40,000 coins".
The player is the shared player platypus wearing a small straw hat (a ≤ 400-tri mesh the minigame parents to
`platypus.crownAnchor` if present, else to `platypus.group` at the head; removed in `exit()`).
**Controls.** `ctx.setPointerMode("tap")`. Tap / click a PLOT → the platypus walks there (`player.walkTo`) and
plants the selected seed (empty plot) or harvests (ripe plant). Tap the SEED SHACK → shop panel (`ui.openShop`).
Tap a CUSTOMER at the counter → walk there and SELL. Keyboard: WASD walks; E or SPACE acts on what you stand at
(prompt via `ui.setAction`: "Plant Bill-Lily (E)", "Harvest (E)", "Sell to Grandma Velma (E)", "Seed Shack (E)").
CAUTION: main.js's E first calls `ui.advance()`, which only finishes/dismisses a `ui.say` bubble while one is
showing — with customers talking most of the time E would often "do nothing". So: Space (`onAction("jump")`, there
is no jumping here) ALWAYS acts, the customer lines are short (they end on their own in 2.5 s), and the bubble
must never sit over the plots/counter on a 390×844 phone (it also eats taps: `#bubble` stops pointerdown). Keys 1–8
select the seed type (trick buttons on touch show your seed packets with counts). Selected seed shows on the HUD.
**Goal text.** Changes with the state: "Tap a plot to plant a seed" → "Wait for it to grow… (or plant more!)" →
"Harvest it!" → "Sell it to a customer at the stall" → "Save up and BUY YOUR WIN (12,400 / 40,000)".
HUD: coins chip, `ui.setArmy(plantsOwned, "Plants")`, a growth ring over each plot (one instanced ring mesh,
per-instance progress attribute).
**Economy** (tuned with a greedy-bot simulation: 1.6 s per action → win ≈ 6.8 min; 1.9 s → ≈ 8 min):

| # | plant | seed | grow s | sells |
|---|---|---|---|---|
| 1 | Grumble Sprout | 5 | 6 | 12 |
| 2 | Shrieking Turnipus | 20 | 10 | 45 |
| 3 | Bill-Lily | 60 | 14 | 130 |
| 4 | Tail Cactus | 150 | 18 | 330 |
| 5 | Venom Rose | 400 | 24 | 850 |
| 6 | Moon Melonpus | 1,000 | 30 | 2,100 |
| 7 | Pumpkin King Platypus | 2,500 | 36 | 5,200 |
| 8 | The Golden Cursed Platyfig Tree | 6,000 | 42 | 12,500 |

Start: 10 coins, 4 plots, 3 Grumble Sprout seeds free. Plots 5–12: 40, 120, 300, 700, 1,500, 3,000, 6,000, 10,000.
Shop extras: Sprinkler 1,500 (everything grows 1.5× faster), Fancy Sign 600 (customers come every 1.5 s instead of
3 s, queue 5 instead of 3), Golden Watering Can 2,000 (tap-and-hold a plot: instantly ripe, 3 uses per purchase).
**BUY YOUR WIN: 40,000** (always in the shop; greyed with the missing amount until affordable).
Customers arrive while you have stock; each asks for one plant type you HAVE (weighted toward your cheapest),
pays its price, says a line (`ui.say(line, { who: name })`, 2.5 s) and waddles off happy carrying the plant
(which wiggles and sings). The board counts **plants owned at the moment you buy the win** = unsold stock +
plants growing in plots (`ctx.mg.setScore(n)` right before the end card): the trade-off is cash vs. hoarding.
**Win.** Buying the win: the golden case opens, a giant trophy (a golden platypus holding a smaller golden
platypus) lands with a whumpf, every plant in the garden sings one chord, end card "YOU BOUGHT YOUR WIN."
sub "MINIGAME 10 COMPLETE — n plants". Board: plants.
**Customers (6, built in `mg10-people.js`, ≤ 3k tris each, rigid bob/turn animation, one at a time at the counter,
≤ 5 visible):** Gary (with a pigeon on his head), Grandma Velma, Sir Reginald (a very small knight), Bort the
Robot, Lady Spoon (holds a giant spoon), A Very Small Horse.
**Customer lines (at least these; any customer may say any line of the plant they buy; never two the same in a row):**
1. Grumble Sprout — "It grumbled at me. I like it already." · "My cat makes the same face when I say no." · "Does it
   bite? … It bit. I'll take two." · "Is it grumbling in Italian?"
2. Shrieking Turnipus — "AAAAH! Oh, sorry, that was the turnip." · "Perfect for waking up my grandpa." · "It screams
   in tune! That's a B flat!" · "I'll call it Kevin. Kevin, please stop screaming."
3. Bill-Lily — "It quacked. Lilies don't quack. I love it." · "It smells like a pond and a birthday cake." · "It just
   winked at me with its bill." · "I'm putting it in my bath. For company."
4. Tail Cactus — "It slapped me with its tail. Ten out of ten." · "Prickly AND flappy? Take my money!" · "It's doing
   a little dance. Is that a dance?" · "My hamster is going to be SO jealous."
5. Venom Rose — "Roses are red, this one is purple and hissing." · "It has tiny ankle spurs! Cute and terrifying." ·
   "It sang me a lullaby. I'm scared and sleepy." · "I'll give it to my brother. He'll never see it coming."
6. Moon Melonpus — "It glows at night and whispers about cheese." · "Is it a melon? Is it a platypus? YES." · "It
   floated off my hand! Come back, Melonpus!" · "It says it's from the moon. I believe it."
7. Pumpkin King Platypus — "It wears a crown. I must bow. Yes, Your Squashiness." · "It told me to call it Your
   Majesty. So I did." · "It wants a tiny castle. I'm building it one." · "It laughed a big pumpkin laugh. HO HO SQUASH!"
8. Golden Cursed Platyfig Tree — "It's golden, it's cursed, it's PERFECT." · "Every fig has a little bill! Every!
   Single! One!" · "My house will be haunted, but fancy." · "It told me my future. My future is… platypus."
**Plants (bloodless, cursed-cute):** each is a flower/vegetable with a platypus bill, googly eyes and little
flapping tail-leaves; ripe plants hum; harvesting makes them squeak "wheee!" (one short sfx). Built as 8 merged
meshes (≤ 2k tris each) drawn as 8 InstancedMeshes (max 12 + stock display 12 each): ≤ 8 calls / ≤ 40k tris, growth
= per-instance scale + a wobble in the vertex shader.
**Audio.** `music.play("chill")` (or own `music.define("garden", …)` 96 bpm ukulele-ish), `eat`-like dig for planting,
`payout` on sale, `levelUnlock` on plot purchase, `victory` + choir chord (own) at the win.
**Budget.** cushions 3/40k, garden props (shack, stall, fence, case) 8/30k, plants 8/40k, customers 5/15k, player
12/30k, rings 1/1k, fx ≈ 8 → ≈ 70 / 170k.

--------------------------------------------------------------------------------------------------

# Part C — build order and file ownership

**Phase 1 (in parallel, from the start):** ENGINE builder (Part A); KIT-T builder (A6.1); KIT-D builder (A6.2);
M9 builder; M10 builder (M9 and M10 depend only on engine APIs: they code against this spec and test once the
engine lands; until then they may test with a local copy of the stub harness, never by editing engine files).
**Phase 2 (when the engine has landed and its test passes):** M1–M5 builders start after KIT-T publishes its API
(they may start their worlds earlier); M6–M8 builders after KIT-D. **Phase 3:** the lead integrates: all ten
in one session, budget probe per minigame, the screenshots at 1280×720 and 390×844 read by eye, release one
minigame at a time by raising `MG_LIVE_RELEASED` (the lead commits/pushes; nobody else touches git).

| owner | files (NEW = created by that owner) | shared keys |
|---|---|---|
| ENGINE | `index.html`, `src/main.js`, `src/ui.js`, `src/hud.js`, `src/progress.js`, `src/save.js`, `src/saveui.js`, `src/online.js`, (`../platyfy-online.js`: no change planned), NEW `src/minigames/mgstub.js`, NEW `src/minigames/mgkit.js`, NEW stubs `src/minigames/mg1.js … mg10.js` (handed to their builders the moment they exist), NEW `tools/playtest-mgengine.cjs`, NEW `tools/save-unit-mg.cjs` | — |
| KIT-T | NEW `src/minigames/kit-transform.js`, NEW `tools/kit-transform-unit.cjs` | — |
| KIT-D | NEW `src/minigames/kit-defense.js`, NEW `src/minigames/kit-defense-data.js`, NEW `tools/kit-defense-unit.cjs` | reads `"mgKing"` (factory: ENGINE's `mgkit.sharedKing`) |
| M1 | `src/minigames/mg1.js` (+ `mg1-*.js`), NEW `tools/playtest-mg1.cjs` | reads `"fort16"`, `"combat"`, `"tanks16"` |
| M2 | `mg2.js`, `mg2-world.js` (+ `mg2-*.js`), `tools/playtest-mg2.cjs` | `"mg2world"` |
| M3 | `mg3.js`, `mg3-planet.js` (+), `tools/playtest-mg3.cjs` | `"mg3planet"` |
| M4 | `mg4.js`, `mg4-arena.js`, `mg4-beasts.js` (+), `tools/playtest-mg4.cjs` | `"mg4arena"`, reads `"mgKing"` |
| M5 | `mg5.js`, `mg5-space.js` (+), `tools/playtest-mg5.cjs` | `"mg5space"` |
| M6 / M7 / M8 | `mgN.js` (+ `mgN-*.js` wave tables, sound), `tools/playtest-mgN.cjs` | reads `"fort16"`, `"mgKing"` |
| M9 | `mg9.js`, `mg9-atlas.js`, `mg9-sound.js` (+), `tools/playtest-mg9.cjs` | `"mg9"` |
| M10 | `mg10.js`, `mg10-garden.js`, `mg10-people.js`, `mg10-sound.js` (+), `tools/playtest-mg10.cjs` | `"mg10garden"` |

Nobody but the ENGINE edits the engine files; nobody edits the shared modules (`audio.js`, `music.js`, `fx.js`,
`platypus.js`, `combat.js`, `fort16.js`, `tanks16.js`, `cushions.js`, `kit3.js`, `actors.js`, levels) — read-only
reuse through `ctx.shared(key, sameFactory)`. A kit change a minigame needs = ask the kit owner (or the lead);
the WEAPONS/UPGRADES table is KIT-D's (save format). New sounds/music go in the builder's own module via
`audio.sfxBus()` / `music.define` (LEVELS4.md A7). If something truly cannot be done without a shared-file change,
ask the lead with a one-paragraph diff proposal; do not edit.

**Tests (each builder, before saying done):** `node --check` every file; `tools/playtest-mgN.cjs` modelled on
`playtest-l17.cjs` (serve the repo root, puppeteer from `../node_modules`, `--extras` = every `skipTo` hook with
objective/marker/`render` calls+tris logged, `--play` = a bot run start→win through real input where feasible,
seams elsewhere, logged), asserting: title card clears; `__platy.mg.visible()` not covered and `glMean > 0.06`
with `glStd > 0.02` at every hook (NO black screens); < 150 calls / < 250k tris at every hook; win → mode "menu",
`progress.mg.isBeaten(N)`, next one unlocked, board value set and of the right kind; skip the final cutscene
(hold Enter) still ends in the menu with the result (A10); no console errors. Screenshots at 1280×720 AND 390×844
(`tools/shots/mgN-<hook>-<w>x<h>.png`) — and the builder READS them with the Read tool and fixes anything black,
blank, cut off or overlapping (touch buttons vs. stick, HUD vs. shop sheet). One browser at a time; close it.

--------------------------------------------------------------------------------------------------

# Part D — Status

- [x] A1 main-screen scroller, MINIGAMES section, hint pill, keyboard/touch/wheel scrolling — `#menuScroll` (only it scrolls; NAME / TROPHY / save / back never move, checked at 5 viewports); wheel, PageUp/Down, arrows, Home/End, Tab 17 -> M1, ArrowLeft/Right across sections, CDP touch swipe. Verify pass: at the end of the scroll the whole section clears EVERY fixed button at 7 viewports (incl. 360x640, 667x375: compact landscape rules, 5 per row on narrow phones); scrolled off the top, `#menuScroll.sc` dims (mask, never hides) what slides under the fixed buttons; a swipe that starts ON a circle scrolls and starts nothing
- [x] A2 unlock rules (lost1 only), release gating, NEW badge, unlock animations — derived, never stored; won1 alone keeps M1 locked ("Beat Level 17 the normal way"); `MG_LIVE_RELEASED = 0` on platyfy.com, all 10 elsewhere; the L17 announce waits behind any open dialog (e.g. the first-win name prompt)
- [x] A3 save schema `mg` + armory counters, merge rules, `tools/save-unit-mg.cjs` green — coins = e - s (both monotonic, merged by max: spent coins never come back); the slim cookie copy keeps the armory. Verify pass: `spend` / `buy` re-check affordability (and `buy` re-checks "already owned / level already reached" -> false, nothing charged) INSIDE the store update, i.e. on the doc merged with what another tab just wrote
- [x] A4 loader + `startMinigame`, ctx.mg / tap mode / screenToPlane, pause, HUD (wave, countdown, shop, game over), stubs, mgkit.js — mg1..mg10.js are `createMgStub` placeholders (E = WIN) until each builder replaces its file; kit-transform.js / kit-defense.js are empty valid stubs for the kit agents
- [x] A5 ten boards, online API, leaderboard tabs + result cards — `platypus-m1..m10` via the fallback module (M1-5 time low, M6-8 coins high, M9 smacked high, M10 plants high); M1..M10 tab row under the level tabs
- [x] A6.1 kit-transform.js (+ unit test) — `createTransformKit(ctx, o)`: targets (hp / shield / onHit / onTurn), ZAP on the fire slot + one-tap BURST on the scream slot, TURN (swirl + fluff + pop-in platypus), the platypie crowd (conga / cheer / gather), guide (beacon + ping), pawns (60-tri morphing InstancedMesh), createMorph (sphere / points -> platypus shader morph); API at the top of the file. `tools/kit-transform-unit.cjs` green (37 checks)
- [x] A6.2 kit-defense.js + kit-defense-data.js + kit-defense-sound.js (API documented at the top of kit-defense.js: soldier, waves, enemy types M6-M8, shop, weapons, upgrades, power-ups, bosses, own high camera rig; unit test / economy table not written yet)
- [x] A7 debug seam + `tools/playtest-mgengine.cjs` green, screenshots read — `__platy.mg` (state, unlockAll, lockAll, beat, setBest, win, setScore, skipTo, coins, resetArmory, setArmory, tap, visible) + `__platy.startMinigame`. Regressions green: playtest --quick, playtest-save, save-unit, playtest-l17; playtest-engine4 green except its 2 host-gating checks, which still expect `LIVE_RELEASED = 13` while progress.js has 17 (pre-existing, not a minigame change)
- [x] M1 ZAP THE ARMY — mg1.js + mg1-sound.js on the shared fort16 / combat / tanks16 (all restored in exit()); 5 zones, 38 targets, flag finale + end card. `tools/playtest-mg1.cjs` green: menu start, every skipTo hook (not black, objective, budget), a real-input bot wins in ~80 s (busiest 69 calls / 196k tris) -> board platypus-m1 = run ms, unit time; fail / respawn / assist; finale skip; phone 390x844 touch; Level 16 afterwards. Screenshots read. Note: playtest-mgengine's stub checks on M1 (E = WIN) no longer apply
- [x] M2 PLATYPUS WORLD — mg2.js + mg2-world.js (own 6-continent toy Earth: 30 places, fur-spreading land shader, sea shader, instanced houses/towers/trees/clouds, beacon beams, 3 megacity domes) + mg2-sound.js, on kit-transform (unchanged). Towns 1 hit / cities 3 / megas 9 behind a dome (BURST pops it); jets drop net bombs (red ring, 1 heart); "X billion people turned" meter; continent banners; checkpoint at the last turned place; assist after 3 tries; world-from-space finale + end card. `tools/playtest-mg2.cjs` green: menu start, every skipTo hook (not black, objective, budget), net bomb, a real-input bot wins in ~70 s (busiest 35 calls / 206k tris) -> board platypus-m2 = run ms, unit time; fail / respawn / assist; finale skip = practice; phone 390x844 touch (buttons clear of the stick). Screenshots read. playtest-mgengine: no M2 failures; its M6-M8 / board-start failures were in other agents' in-progress areas during a concurrent run. Adversarial pass (keyboard-only from Tab on the menu to the win, mouse, touch 390x844, pause on blur, leave + re-enter, reload mid-run, end card, M3 unlock): fixed the platypus facing the intro's ALREADY-turned town at the start of play (stick / W walked players straight back to it: it now turns to the nearest place still to do), turned people being invisible (tiny brown platypusses on brown fur: a cream "belly" plaza under every turned place + the turned people grow 1.7x and hop), the continent banner drawn on top of a "CHILLY CITY!" call (the banner waits; a call takes over a banner), "1 PLACES", the end card's background (the planet from high up, not the ground), the sea plane's edge in the phone finale, the leave button saying "Leave level" in a minigame (engine one-liner), and two flaky test checks (mercy flicker; a slow screenshot outlasting the 1.3 s net)
- [x] M3 PLANET PLATYPUS (AND THE MOON) — `mg3.js` (intro -> earth -> core6 -> earthmorph -> moonintro -> moon -> moon5 -> moonmorph -> done) on kit-transform (unchanged), `mg3-planet.js` (Earth: plain + 6 biome sectors volcano / ice / jungle / desert / city / ocean, a fur wave rolls over each biome as its core turns; instanced props, cores with a bottom-up charge fill + charge ring, meteor pool), `mg3-moon.js` (Moon disc, crater rim, 2-tier mesa, floating-rock chains, rolling boulders in 3 lanes, low gravity 5.5 / float-jump, fall-off -> safe ground -1 heart; space scene with stars + nebula), `mg3-sound.js` (hum / charge / crack / groan / meteor / pop / roll / boing / sparkle). Cores charge by held ZAP (Earth 12 hits, Moon 8), letting go keeps half; meteors with red circles (BURST pops them in the air, slower after 3 tries); green stepping-stone beacon + "Float-jump up to X!" on the Moon; checkpoint per core; Earth -> platypus morph, Moon -> platypus morph orbiting it; end card "THE EARTH AND THE MOON ARE PLATYPUSSES.". `tools/playtest-mg3.cjs` green: menu start (locked -> seam unlock -> circle), every hook (not black, objective, budget), a real-input bot wins (~3:50) -> platypus-m3 = run ms, lower is better, M4 unlocked; fail / respawn / slower meteors / moon fall; finale skip = practice; phone 390x844 touch (ZAP charges, Jump floats). Busiest ~35 calls / ~87k tris. Screenshots read
- [x] M4 EVERY BEAST AND GOD — `mg4.js` (intro -> dragon / kraken / gorbo / skyking / goddess -> parade -> finale -> done) on kit-transform, `mg4-arena.js` (cloud island, star pool + plaza, 5 cloud seats, sky), `mg4-beasts.js` (5 procedural beings + items, glow / flash / turn shader), `mg4-mesh.js` (merge kit), `mg4-sound.js`. Each being: a meter fed only in its glowing weak-spot window, red/yellow danger tells, a lock-on boss camera, turn -> king-variant platypus with its item -> its seat; checkpoint per being (meter back to its last full quarter), assist after 3 tries. Parade: 60 little beasts, BURST turns them. Board = run time. `tools/playtest-mg4.cjs` green: menu start, every hook + open window (not black, objective, budget), turn, fail / respawn, finale skip (practice), a real-input bot wins (~4.5 min) -> platypus-m4 = run ms, lower is better, M5 unlocked; phone 390x844 touch zap. Busiest ~38 calls / ~182k tris (the turn). Screenshots read
- [x] M5 THE UNIVERSE — `mg5.js` (intro -> stars 30/40 -> galaxies 18/24 -> giants 12 (black holes pull, nebula whales, quasars) -> universe points-morph finale -> done; no hearts, cannot be lost), `mg5-space.js` (rail loop ~770 m / 45 s a lap, nebula dome, 20k starfield, lane ribbon, cushion board, instanced stars / galaxies / giants / rings / pillows), `mg5-sound.js`. Own 3D ZAP (cone 0.25 rad, giants +0.3) and 3D BURST (10 m) on top of kit-transform (kit unchanged); held ZAP survives a stage change. `tools/playtest-mg5.cjs` green: menu start, every hook (not black, objective, budget), mouse / keys / one-tap BURST, black-hole pull, a real-input bot wins (~2:30) -> board platypus-m5 = run ms, unit time, M6 unlocked; pillow bonk only slows; leave + restart = fresh run; finale skip; phone 390x844 touch; Level 16 afterwards. Busiest ~32 calls / ~77k tris. Screenshots read. Adversarial pass (keyboard-only incl. Tab to the circle / Tab to "‹ levels" + Leave, mouse-only, touch 390x844 full runs, pause on blur, reload, quit + restart): fixed a SOFT-LOCK for anyone who does not steer (mouse-only / a small child holding Zap): 8 galaxies on the outside of the bends never came inside the 0.25 rad auto-aim cone, so the galaxies stage stuck at 16-17 / 18 for ever -> LAP ASSIST: the cone widens +0.15 rad a lap from a stage's 2nd lap (max +0.45); fixed the finale "platypus" reading as a pink slipper (curled body seen from behind/above) -> straight body seen side-on from a little above, plus the two near webbed feet (bill blue) and one big glowing eye that winks (points re-assigned in mg5.js, the kit is unchanged); phone: "BONK!" / "BLACK HOLE!" / stage banners drawn over the objective / meter / wave pill -> index.html rules (upright touch + wave pill + meter, not the M6-M8 weapon-row layout: call 38vh / 44vh with a giant's bar, banner 48vh; wide screens with a giant's bar: call 34vh). New test part `--only=nosteer` (hold the mouse, never steer: finishes)
- [x] M6 DEFEND THE BASE 1–10 — `tools/playtest-mg6.cjs` ALL OK (menu launch, bot clears wave 1 + wave 10 with real input, game over -> retry, CONTINUE checkpoint, board platypus-m6 = coins, phone touch, L16 intact; max 45 calls / 135k tris)
- [x] M7 DEFEND THE BASE 11–20 — `mg7.js` (waves 11-20 per the table, base 150, WEST GATE spawn (-36.6, 80) -> the HQ west face, power-ups split shield .26 / boots .22 / jet .14 / giant .18 / heal .20 of the wave's power %, a tip + jingle the first time each power-up walks in, intro shows powered platypie + a bruiser; wave 20 = a short "the General marches in" cutscene, then GENERAL CHONKERS (kit boss) + escorts; when he poofs his escorts give up (poof, paid) -> victory: the giant plush General wears an officer cap (own 4-mesh prop); end card "THE GENERAL IS A PLUSHIE."). Wave-20 clear bonus 200 on top of the boss's 500 (economy ≈ 6,800 with average play). `mg7-sound.js` (powerUp / bugle / squeak / gate). `tools/playtest-mg7.cjs` green: menu launch with an M6 armory (coins + weapons carried over), bot clears wave 11 with real input, buy Laser (key 5 / tap), game over -> retry, CONTINUE at wave 20 -> the bot beats the General -> board platypus-m7 = coins, phone touch, L16 intact; max ~53 calls / ~146k tris (boss phase 2). Adversarial pass (keyboard-only / mouse / touch 390x844, pause, reload + CONTINUE, quit): fixed the phone weapon row sitting on the move stick (`setTricks(list, { layout: "right" })`, engine additive: `#tricks.right` wraps in the right 55 % on touch), the "Potion" label on the grenade button (`ab.buttons({ potionLabel })`, engine additive), wave-11 "WEST GATE OPEN!" drawn over the wave banner, "0 platypie left" after a clear, the phone "left" chip hidden under the objective, call-outs / banners over the phone HUD stack and the boss bar, the unlabelled phone base bar, the arrow-key shop pick invisible on the equipped card
- [x] M8 DEFEND THE BASE 21–30 — `mg8.js` (intro -> shop -> waves 21..30 -> victory -> done / over; wave table = M7 wave-19 mix × scale + the UNREAL types, 60 % powered, 20 % of those double; bosses via the kit: Unreal King 25 (clones), Platypus of Everything 30 (floats in phase 2, re-coloured violet / rainbow while worn, restored after); base 200, west gate spawn added), `mg8-sky.js` (glitch sky dome replacing fortSky while M8 runs, rainbow pixels, glitch tiles on the yard, the giant plush that lands on HQ), `mg8-sound.js` (`music.define("glitch")` + zap / glitch / warp / squeak / sparkle). The HQ upper storey + roof fade (fort `setRoofs`) while the soldier guards its front (the high camera hid him). Average-play economy ≈ 25.7k + kills of powered ones. Kit fix (small): weapon buttons use one-word labels (five long names put the phone's second row on the move stick). `tools/playtest-mg8.cjs` ALL OK (menu launch + intro + buy minigun by click + real-input bot clears wave 21 + game over/retry/leave; every hook incl. both bosses + phases; phone touch; CONTINUE wave 30 board run: bot beats the final boss -> platypus-m8 = coins 37,488; L16 intact; busiest 62 calls / 154k tris)
- [x] M9 ZOMBIE SMACK — `mg9.js` (beats intro -> play -> sunrise -> done / over), `mg9-sim.js` (the rules, pure: also run headless), `mg9-atlas.js` (one 1024 canvas), `mg9-sound.js` (`music.define("zombie")` + dig / groan / boing / poof / thump / clang / pop / knock / mend). 5 draw calls, < 300 tris at the busiest (20 zombies + effects). Mouse (the mallet follows the cursor), touch taps (radius max(0.9 m, 44 px)), keyboard Up/Down lane + Space/J; the arrow marks the zombie nearest the fence. TUNING (the gate forced it; lead please confirm): the draft `λ = 0.6 + 0.06·r` was beaten by 0/10 gate bots because the 1:00 lift puts everyone in round 21+, so spawns/s = `0.45 + 0.025·R`, R = the rounds reached by smacking + 0.3 × (the lift's extra rounds), +20 % for each zombie fewer than 4 on screen (the faster you go, the more come), ×0.6 while the fence has ≤ 2 boards; Big Mama weight 1. Gate bot 5/5 (30/30), a slower bot (2/s, 350 ms, 80 %) 27/30, a faster one smacks ~10 % more. Engine gap found: tap mode leaves the touch move-stick ring visible; M9 parks it off screen with `ui.setStick` (the engine could hide `#stick` while `pointerMode === "tap"`). `tools/playtest-mg9.cjs` green (gate, desktop menu click -> intro -> fail/retry -> full bot run -> board, phone taps, every hook at both sizes)
- [x] M10 THE CURSED GARDEN — `mg10.js` (beats intro -> play / shop -> win -> done / over), `mg10-data.js` (8 plants, prices, plots, lines), `mg10-garden.js` (lawn, 12 plots, shack, stall, golden case, trophy; wide + tall layouts), `mg10-people.js` (6 customers), `mg10-mesh.js` (merge kit), `mg10-sound.js` (`music.define("garden")` + sfx). Board = plants owned at the win. Tap/click to walk + act, E/Space at a spot, 1-8 seeds; the touch stick is parked off screen (as M9). Busiest ~62 calls / ~168k tris. NOTE: `playtest-mgengine.cjs` boards section still expects the M10 stub (E -> win 7). `tools/playtest-mg10.cjs` green (desk real-input + full honest bot win ~6 min, fail/retry, skip, every hook, phone 390x844 + landscape)
- [x] Integration (final pass, 2026-12-04) — every test green on its last run: `playtest.cjs --quick`, `playtest-save`, `save-unit`, `save-unit-mg`, `kit-transform-unit`, `playtest-engine4`, `playtest-l14/l15/l16/l17 --extras`, `playtest-l17 --play`, `playtest-mgengine`, `playtest-mg1..mg10`, and the new `tools/playtest-mgchain.cjs` (ALL OK). The chain test plays all ten REAL minigames in one session from a save with only Level 17 lost1: each started by a real click on its circle, intro left to end by itself, not black in play, won through the level's own win() (unassisted) -> the next one unlocks and nothing past it; M6 shop buys a weapon by key, M7 + M8 show the carried coins and still own it, it all survives a reload; the ten boards get the right value + direction (M1-5 run ms low, M6-8 coins high, M9 real mouse smacks, M10 plants) and the leaderboard tabs show the rows; a save with only won1 keeps M1 locked ("Beat Level 17 the normal way") and clicking it starts nothing. No console errors on the menu or in the chain. Menu screenshots read at 1280x720 / 390x844 (top + scrolled to MINIGAMES), and the run card at 6 viewports.
  Fixed in this pass:
  - REAL BUG: back from a minigame (menu scrolled to MINIGAMES) the result card sat on row 2 and covered the circle that had just unlocked (M6 -> M7: a click on M7 hit the card and nothing started). `ui.js placeRunCard()`: if the card covers any on-screen circle it moves up under the fixed buttons (`#runCard.top`), re-checked on scroll / resize; when nothing is free (landscape phones 844x390 / 667x375) it stays low but closes after 4 s, and a tap on the card itself now closes it. Story-level placement is unchanged unless the card covered a circle.
  - `playtest-mgengine.cjs` was written against the stubs and failed ~30-40 checks once the real games landed: new TEST-ONLY seam `__platy.mg.useStubs()` (main.js; refused on platyfy.com and outside the menu) swaps every minigame for mgstub.js, the test calls it after every page load; plus a wait for the title card's 1 s fade before its visible() check. Now ALL OK.
  - `playtest-engine4.cjs` GATE part still expected `LIVE_RELEASED = 13` (14-17 padlocked on platyfy.com); it is 17 (also at HEAD). The test was wrong: it now checks all 17 levels open there, no minigame released (`MG_LIVE_RELEASED = 0`), M1 locked even with lost1 and the MINIGAMES section hidden.
  - `playtest-mg9.cjs` hook "intro" waited a fixed 4.5 s and looked at the screen while the ~4.9 s title card was still up (it only ever passed because the engine's stuck-black lifter used to clear title cards early; M4's cinema.js fix stopped that). It now waits for the card to finish. The test was wrong, not the game.
  - Live-site loading: there is no service worker / cache manifest / asset list for the platypus (index.html loads `src/main.js`, which imports everything; the site root's `tt-sw.js` only serves /tt/ snapshots). All 239 relative imports under src/ resolve with exact filename case (GitHub Pages is case-sensitive); no `_`-prefixed files (no .nojekyll).
  Known issues (honest): `MG_LIVE_RELEASED = 0`, so on platyfy.com the whole MINIGAMES section is still HIDDEN until the lead raises it (next line). Flaky under parallel load: `playtest-mg3` (moon bot stalled once at a stepping stone while 3 browsers ran; passed solo) and `playtest-mg1` / barracks route (see M1). Engine-wide UX gaps the builders reported and nobody fixed: Escape does not open the leave dialog (keyboard players Tab to "‹ levels"); the M9 / M10 complete card's Continue has no key shortcut; on phones `#meter` labels are hidden (progress counts only in the goal line) and the 2-line objective box overlaps the "platypie left" chip / wave banner in M6-M8; NEW badges cover the green tick on beaten circles; the kit-transform 60-tri parade beasts (M4) read as crystals; the kit-defense camera leaves wave starts empty for ~10 s; a reload mid-run restarts M1-M5 / M9 / M10 from the start (by design). 60 fps on a real UHD 620 was never measured (headless only; worst measured 69 calls / ~206k tris, all under budget). A full touch-only run of M1 was never completed by a bot.
- [ ] Release (lead): `MG_LIVE_RELEASED` raised one minigame at a time
