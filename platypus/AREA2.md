# PLATYPUS — AREA2.md (binding spec for AREA 2: the new platypus's story, levels 18-20)

Brief: `STORY7.md` (the owner's words, decoded). Earlier specs still apply where this one is silent:
`CONTRACT.md` (modules, budgets), `LEVELS.md` (the level API, ctx), `LEVELS4.md` A3-A10 (title / end cards,
endings, `ctx.saveSpot`, end-of-level safety) and D1-D2 (budget, tests). Read them before writing code.

Owner rules (every round): everything procedural; as real and polished as the budget allows (UHD 620, 60 fps,
< 150 draw calls, < 250k triangles, no per-frame allocations); keyboard, mouse AND touch; a child must always know
what to do next (objective line + a world marker on the target + hints after ~20 s idle); violence bloodless
(knock-outs, poofs, creatures run off); every scream fires on one tap (`ab.scream.enable({ ..., tap: true })`).

# Part A — engine (DONE, commit 56942e0; do not edit these files)

- Internal level ids **18, 19, 20** = shown as **AREA 2 · LEVEL 1, 2, 3**. `src/main.js` LOADERS load
  `src/levels/level18.js` .. `level20.js`. `meta = { n, title, kicker: "AREA 2 · LEVEL k" }`.
- Unlock (derived, `src/progress.js`): 18 opens when LEVEL 17 is beaten (owner 2026-12-09; first built as 17.5); 19 needs 18 beaten;
  20 needs 19. Beating 17 never opens 18; beating 20 opens nothing (Level 4 = a SOON disc on the menu).
- Boards: level n posts to board n + 3 (21-23). The menu's AREA 2 section sits between the 17 circles and MINIGAMES.
- Cosmetics are OFF in Area 2 (you are a different platypus).
- THE HERO: `src/a2hero.js` → `const undo = wearHero(ctx)` in `enter()` (dark sooty fur, pale belly, slate bill, a
  green leaf on his head), `undo()` in `exit()`. The engine also resets the colours on teardown. `HERO_LOOK` is
  exported if you need the same look on another actor. The ORIGINAL platypus (levels 1-17) = `createPlatypus(THREE)`
  with no colour options (level 20 needs him as an actor).
- `platypus.setLook({ fur, belly, bill } | null)` exists on every platypus instance (uniform-only recolour).
- Debug seam: `__platy.openA2()` opens 18; `__platy.openA2(true)` also ticks 18 and 19 (so 20 opens);
  `__platy.unlockAll()` opens everything. `tools/playtest-a2engine.cjs` is the engine test.

# Part B — file ownership (three builders work AT THE SAME TIME in the same folder)

| builder | owns (create / replace only these) |
|---|---|
| L18 | `src/levels/level18.js`, `src/a2forest*.js`, `src/a2sound18.js`, `tools/playtest-l18.cjs` |
| L19 | `src/levels/level19.js`, `src/a2tribe*.js`, `src/a2sound19.js`, `tools/playtest-l19.cjs` |
| L20 | `src/levels/level20.js`, `src/a2peak*.js`, `src/a2vision*.js`, `src/a2sound20.js`, `tools/playtest-l20.cjs` |

Everything else is READ-ONLY: import and reuse existing modules freely (woods.js wolves, jungle.js, tribe.js
village + members, friend.js, combat.js, crowd, volcano.js, collapse17.js, mirror17.js, kit3.js, fx, audio, music,
cinema …) but never edit them. If you truly need an engine / shared-module change, do NOT make it: describe the
exact change in your final report and work around it meanwhile. Never run git (the lead commits).

# Part C — storyboards (binding beats; the details are the builder's craft)

Audience: kids. Each level ≈ 10-15 min. Cutscenes are skippable once the level has been beaten (as levels 14-17).
`ctx.saveSpot(name)` at each beat. Title card `cinema.titleCard({ kicker: meta.kicker, title: meta.title })`.

## Level 18 — AREA 2 · LEVEL 1 — "ALONE IN THE FOREST"
A deep, wild forest (daylight → dusk → night), YOU ALONE, a new platypus nobody knows.
1. **wake**: a short cutscene — the new platypus wakes alone in a mossy hollow; nobody around. Learn to move,
   jump, sting (the basic moves are there from the start; a quick reminder, not a tutorial).
2. **things come your way** — three escalating waves, each its own clearing on a forest path:
   a) angry forest critters (beetles / snapping crabs / a boar charge — telegraphed, bloodless);
   b) THORN CREATURES (walking bramble things that grow out of the ground; sting / slap them apart);
   c) a night swarm (fireflies turned mean / bats) — survive till the moon is up.
   Hearts + checkpoints at each clearing. Hints if you take hits.
3. **friends**: between the waves you HELP forest friends (free a trapped otter / bird / lost baby platypus,
   find food for a shy one…) — each helped friend follows you to your camp spot.
4. **the camp**: pick a clearing by a stream, gather sticks + leaves (a few pickups), build a FIRE and a first hut.
5. **the big one**: a big forest beast (a giant bramble-boar / stag-beast) charges the camp at night: a real boss
   with 2-3 phases, the friends help (cheer / distract), bloodless finish (it runs off into the dark).
6. **end**: the friends sit round your fire — the start of a tribe. End card **"A TRIBE HAS BEGUN."**,
   sub **"AREA 2 · LEVEL 1 COMPLETE"**.

## Level 19 — AREA 2 · LEVEL 2 — "THE TRIBE"
Same forest camp (bigger), across several days and nights.
1. **meet**: at a river you meet another platypus from a DIFFERENT tribe (a strict tribe across the water, with
   guards). You become friends; they want to join you, but their tribe won't let them leave.
2. **sneak**: at night, sneak your new friend past the other tribe's guards (vision cones / lanterns, hiding in
   reeds and under water, a distraction you can throw). Caught = back to the last checkpoint, no punishment.
3. **build the tribe**: back home, a building + management loop: gather food / sticks / stones, build huts, a
   storehouse, a fishing spot. New members ARRIVE as you build (instanced village crowd, like level 9's tribe).
4. **babies**: your friend and you have babies (a sweet, child-friendly nest + egg hatch cutscene; platypuses lay
   eggs!). Little pups follow you around.
5. **keep the tribe running**: a few days in fast time: keep everyone fed, fix a hut the storm broke, chase off
   a raid of critters, settle a squabble. A tribe meter (food / homes / happy) must stay up; it is forgiving.
6. **end**: a big tribe feast, the whole village cheering. End card **"THE TRIBE KEEPS GROWING."**,
   sub **"AREA 2 · LEVEL 2 COMPLETE"**.

## Level 20 — AREA 2 · LEVEL 3 — "THE RED PORTAL"
1. **set off**: the tribe sees you off at dawn; far away, the highest mountain with a faint RED glow at the top.
2. **the climb**: a long, hard climb (cliff ledges, rope bridges, ice near the top, wind gusts that push you,
   falling rocks with shadows to read). Checkpoints often. It must feel high: clouds below you, the forest tiny.
3. **the red portal** at the summit: a swirling RED portal (not the violet Far Lands one). Go in.
4. **the vision** (cutscenes, several short skippable sequences chained, LEVELS4.md A10):
   a) time passes fast: you watch YOUR WHOLE TRIBE slowly getting bigger — seasons flicker, huts multiply, pups
      grow up, the village spreads;
   b) then, finally, you see the ORIGINAL PLATYPUS (the hero of levels 1-17, the normal look) — you WAIT and watch
      (a calm, eerie beat where the player can only look around);
   c) the original platypus DESTROYS TIME — the level 17 collapse (reuse `collapse17.js` look: shards, clocks,
      the world tearing);
   d) so the new platypus acts: he reaches into the collapse and DELETES the original platypus (a bloodless
      un-making: the figure turns to static / pixels / falling shards and is gone) and everything else comes
      BACK — the world snaps back together, time flows again;
   e) he comes home through the portal; the tribe greets him, NOBODY knows what he did. Last shot: his face, a tiny
      red flicker in his eye.
5. **end**: end card **"NOBODY KNOWS WHAT HE DID…"**, sub **"UNTIL LEVEL 4"** (hold 4 s). Board on.
   (Optional: `ctx.setEnding("deleted")` is NOT needed — a plain win.)

# Part D — performance and tests

- Budget per scene: ≤ 120 draw calls, ≤ 230k tris (measure `renderer.info` at every skipTo hook in `--extras`).
- `level.update` ≤ 1.5 ms median; no allocations per frame.
- Each builder writes `tools/playtest-lN.cjs` modelled on `tools/playtest-l14.cjs`: `--play` (a real playthrough
  with keys, fallback teleports logged), `--extras` (every skipTo hook: objective, marker, budget; the A10 final-skip
  check), screenshots to `tools/shots/lN-*.png`. Look at the screenshots yourself (a black-screen bug once passed
  every bot run). Start a level in tests with `__platy.openA2(true)` then `__platy.startLevel(N)`.
- **ONE headless browser at a time on this machine**: always run tests through the lock:
  `node tools/a2lock.cjs tools/playtest-l18.cjs --extras` (it waits while another builder's test runs).
  Keep runs short; close the browser at the end.
- `node --check` every file you touch. Finish with `node tools/a2lock.cjs tools/playtest-a2engine.cjs` passing.
