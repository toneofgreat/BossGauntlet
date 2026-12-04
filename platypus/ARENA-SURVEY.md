# ARENA-SURVEY.md: what the ARENA and the INVENTORY can build on (read-only survey, 2026-12-03)

Brief: STORY6.md. Nothing in the game was edited for this survey. Numbers marked (measured) come from a
node script that built `createPlatypus(THREE)` with a stub canvas. Everything else was read from the source.

---------------------------------------------------------------------------------------------------------

## 0. Things the builders must know first

1. **"Level 17.5" means two different things in the docs and the code. The owner should pick one.**
   STORY6.md and this job's brief say Level 17.5 is Level 16's SECRET ending (`progress.hasEnding(16, "secret")`).
   The code and STORY5.md say Level 17.5 is Level 17 won the secret way: ending `"won1"`, its own speedrun
   board 18 shown as "17.5" (`main.js` BOARD_17_5 = 18, `ui.js` tabName, BADGES[17] = "won1" with the star badge
   "Level 17.5 award earned"). Suggestion: follow STORY6 (binding for this job) and give the interdimensional
   aura for `hasEnding(16, "secret")`. Ask the owner whether `won1` should also give it. Do not rename board 18.
2. **Endings are stored only as flags (`fl["16.end_secret"]`).** The offline SAVE CODE carries no flags, so a
   player who restores with a code while offline loses secret-ending rewards until the cloud backup or a save
   link brings the flags back. The normal Level 16 ending is safe, because `isBeaten(16)` is set only by the
   normal ending (secret = `{ beat: false }`).
3. **The live relay's realtime rooms do most of what the arena needs, but not everything** (from the local relay source,
   `C:\Users\krist\Desktop\OofCubes\tools\protocol.js`, which the worker imports unchanged; the deployed build may
   differ, see `platypus/tools/relay-probe.cjs`, which another agent added during this run):
   - Messages `join / move / state / chat / build / name / pong` (and `invite`, which needs an account). A room
     holds `ROOM_MAX = 20` players, so 16 fits. `MSG_MAX_BYTES = 4096`.
   - `chat`: the server strips control characters, cuts to 140 characters, CENSORS (OofWorld `services/censor.js`),
     allows 4 messages per 5 s and echoes to the sender too. The name comes from the join (`cleanName(24)`), never
     from the message.
   - `build`: **only the room LEADER may build**. The leader is the member with the highest `state.score`
     (`leaderOf`; a tie keeps the current leader). Parts are clamped: shape `box|sphere|cylinder|wedge`, size,
     position, rotation, colour, material, effect, aura, `text` <= 40 characters (censored). There are
     <= 300 parts and <= 40 operations per 5 s. Builds live in Durable Object memory and are NEVER
     persisted: they are dropped when the room empties.
   - `move` (`pos[3]`, `yaw`, `anim` <= 16 characters) and `state` (any blob) are relayed to the rest of the room
     with no rate limit. Only BAD messages count toward the kick (40 per 10 s).
   - The server pings, and a client must answer `{t:"pong"}`, or it is evicted after about 50 s.
   - The arena plan that follows: `state.score` = arena time, so the relay's leader is the arena boss and only
     the boss's client sends `build`. Other players' build requests, the fly and build permissions and the
     jumpscare target travel in `state` blobs, and the boss's client carries them out. To keep the map, the boss's
     client also writes it to a platyfy-online.js record (`putItem` / `kvPut` through the published-games
     API) and replays it into an empty room. Rebuilding 300 parts at 40 operations per 5 s takes about 40 s.
     Pack pieces into few parts, or replay the nearest ones first.
   - Everything is trusted from the client, as platyfy-online.js already accepts.

---------------------------------------------------------------------------------------------------------

## 1. ABILITIES by level (what the player earns or uses), and an arena ability list

### 1a. How attacks are wired today
- Input (main.js `KEY_ACTION`, `bindButton`): `primary` = J / left mouse / Sting button;
  `secondary` = K / right mouse / Pulse button; `tailSlap` = L / Slap button; `hold` = H / Hold button;
  `potion` = hold Q / Potion button (drag to aim); `scream` = R / Scream button; `fire` = F / left mouse with the gun out / Fire
  button; `down` = Shift or C / Down ("Sneak") button; `trick1..8` = 1-8 / trick buttons (only while `ui.setTricks` shows them);
  `interact` = E / the action prompt; `jump` = Space / Jump button. M = mute. Enter = skip a cutscene or advance speech.
  **Free keys for the arena:** T, G, B, V, X, Z, Y, U, I, O, P, N, Tab, Escape.
- `ctx.abilities` (services.js, LEVELS2.md A4) owns the potion, scream and fire slots: input, HUD buttons,
  cooldown, charge, ammo and aim assist (mouse = cursor ground point; keys or touch = cone in front + finger drag).
  A level wires the effects: `potion.onThrow(from,to,secs,apex,target)`, `scream.onRelease(power)`,
  `shoot.onFire(origin,dirX,dirZ,target,dist)`.
  `abilities.buttons({sting,zap,slap,hold,jump,down})` shows the old round buttons.
  `abilities.coneTarget(list,dirX,dirZ,cone,range)` and `nearTarget(list,x,z,r)` are generic target pickers
  that take any `{x,y,z,r?,alive?}` list, so **remote players can be the targets list as they are**.
- Melee is level code, all following one pattern. level17.js `attack(kind)` does this: face the nearest target,
  call `platypus.sting()` / `platypus.tailSlap()`, set `player.lock = hitTime + 0.12` and a cooldown
  (`CD = { sting: 0.45, slap: 0.75, pulse: 1.4 }` in L17; L11 `{0.45, 0.8, pulse 2.5}`; L12/13/15 sting 0.45, slap 0.75-0.8).
  At `platypus.stingHitTime` / `slapHitTime` (slap hit 0.28 s, slap duration 0.7 s) it resolves the hit.
  `pulse()`: needs `player.inWater`; `platypus.zap()` (duration 0.95 s, fires at 0.42 s), `audio.zapCharge/zapFire`,
  `fx.shockRing` / `fx.electroPulse`.
  The scream: `platypus.screamCharge(0)`, `platypus.scream(power, true)`, then after `platypus.screamTime` (0.12 s)
  `audio.scream`, `fx.screamWave(x,y,z,power)`, `cinema.shake`.
- Against enemies, `combat.strike(kind)` / `combat.blast(x,z,r,power)` / `combat.playerShot(...)` do the
  damage, using the numbers in LEVELS2.md B5. That code works only on combat.js enemies; the arena needs its own
  PvP hit resolution.
- The model's one-shot animations (platypus.js): `sting()`, `zap()`, `tailSlap()`, `finisher()` (0.85 s, hit 0.4),
  `potionThrow()` (0.55 s, release 0.2), `holdFlask(on)`, `screamCharge(f)`, `scream(p, controlled)`, `fire()` (0.18 s recoil),
  `trick(name)` with `spin backflip tailStand roll twirlLeap wave bow waterLeap diveFlip tailSplash`, `cheer()`,
  `hurt()`, `collapse("fall"|"shot")`, `revive()`, `sitUp()`, `pose(name)` (`sit sad limp still curl balance carried
  scared carry sneak struggle aim kneel proud wounded`), `setCarry`, `throwAnim`, `eat`, `sleep`, `lookAt`.
- fx that fit PvP (fx.js, pooled): `stingBurst, hitBurst, slapRing, shockRing, screamWave, electroPulse, venomGlob,
  potionTrail, potionSplash, transformSwirl, sparkle, hearts, confetti, bubbles, bubbleRing, dust, footDust,
  crownSpark, telegraph, dangerZone, tracer, muzzleFlash, beacon, ring, zzz`.

### 1b. Per level
| Lv | What the player does or earns | Functions / trigger | Visuals / sounds |
|---|---|---|---|
| 1 | ANKLE STING (melee), ELECTRO PULSE (in water, one target per pulse) | game.js; `platypus.sting()` / `zap()`; J / K, Sting / Pulse buttons | `fx.stingBurst` (green venom), `fx.electroPulse`, `audio.sting/stingHit/zapCharge/zapFire/zapHit` |
| 2 | Tricks Spin / Backflip / Tail stand, swim and DIVE (hold Space), catch fish, pass the ball, hide and seek | `platypus.trick()`, `ui.setTricks`, keys 1-3 | `fx.splash/bubbles`, `audio.splash` |
| 3 | Tricks + Roll, Twirl leap, Water leap; the bill's ELECTRO-SENSE (finds hidden things) | `fx.senseRing(x,y,z,dirX,dirZ)` (level3.js:530) | sense ring pointing at the target |
| 4 | Rhythm show tricks (land + water sets, hard mode up to 8 buttons) | `ui.beat`, `ui.setTricks` | flaming hoop, crowd |
| 5 | TAIL SLAP (L) and HOLD (H: pick up / drop / throw), learned in Part E | `platypus.tailSlap()`, `setCarry`, `throwAnim`; `ui.setAbilities({slap,hold})` | `fx.slapRing`, `audio.tailSlap` |
| 6 | FINISHER (any hit on a staggered foe), multi-target PULSE, brewing, the POTION throw (Q) that turns the fallen into platypuses | `platypus.finisher()`; `abilities.potion`; `potions.throw/transform` | `fx.potionTrail/potionSplash/transformSwirl`, `audio.transform` |
| 7 | SNEAK (Shift/C, "Sneak" button), stealth; steals and FLIES the HELICOPTER | `pose("sneak")`; `ctx.vehicle.enter(heli)` (heli.js) | flight HUD `ui.flight` |
| 8 | THE SCREAM, uncontrolled at first (`scream.force`); sting in the struggle | `platypus.scream(p,false)` | `fx.screamWave`, `audio.scream` |
| 9 | Fights with allies (sting / slap / pulse in the creek); crafts the LEAF ARMOR and an optional BONE HELM | `gear.wear("body","leaf",{armor:.3})`, `("head","boneHelm")` | gear meshes |
| 10 | Silent TAKEDOWNS from behind; SUIT, tactical GLASSES (visor HUD), BLASTER (F, auto aim) | `gear.wear("body","suit"/"eyes","glasses"/"weapon","blaster")`; `abilities.shoot` | `fx.tracer/muzzleFlash`, `ui.mark` visor brackets |
| 11 | Army of allies; potions; blaster; the SCREAM ON PURPOSE (one tap = full power) | `abilities.scream.enable({tap:true})`, `potion`, `shoot` | |
| 12 | Long-range potion and scream against MAGMOR; WIND-RIDING GLIDE (scripted flight `flightPose`); wind-duet tricks Spin / Flip / Dive / Wave | level12.js `flightPose`, `ui.setTricks` | `fx.windStreaks` |
| 13 | Sting, slap, scream (tap); survives the ROBOT BABIES' powers: LASER EYES, ROCKET HOP, MAGNET, BLINK (enemy powers, level13.js `POWERS`, ~1687); builds the platypus HOUSE | `ab.scream`, `ab.buttons({sting,slap})` | laser beams, `fx.dangerZone`, rocket bursts |
| 14 | Calm day: slap games, leaf-boat races, tribe ball, fire-dance rhythm tricks | day14.js | |
| 15 | Fights the robot babies (Pebble's LASER, Fern's ROCKET HOP, Dot's BLINK + MAGNET, the TOWER); obby moves: ropes, ladders, jump / speed pads | robots15.js, obby15.js; physics opt-ins `player.jumpV / gravity / kDampAir` | |
| 16 | Sneak; slap the tank hatch and SCREAM into it; a quiet "Shh!" scream (`label: "Shh!"`); blaster in the yard; normal / secret endings | `ab.scream.enable({label:"Shh!"})`, `ab.shoot` | |
| 17 | Sting / slap / pulse / scream against YOURSELF; the SCREAM CLASH (tap R six times in 2 s); the clean self REWINDS time | selfboss.js `clash`, rewind | `fx.screamWave`, the clock ring |

### 1c. Proposed arena abilities (unlocked by the highest level BEATEN; bloodless)
Health: 5 hearts (`ctx.health.enable({max:5, hearts:true, respawn:false})`, with `onDeath` handling the KO).
KO = the platypus `collapse()`s, then poofs into fluff and dizzy stars (`fx.confetti`, `fx.zzz`), and respawns
after 3 s at a random pad with 1.5 s of invulnerability (`player.invuln`). Nobody bleeds. A hit is confirmed by the
VICTIM's client: the attacker sends `{hit:{to, kind, seq, dir}}` in its state, and the victim applies it if the
victim's own view agrees within a tolerance.

| Ability | Unlock | Input | PvP effect | Cooldown |
|---|---|---|---|---|
| Ankle Sting | L1 | J / LMB / Sting | 1.2 m, front 120°, 1 heart, venom slow 40 % for 1.5 s | 0.45 s |
| Electro Pulse | L1 | K / RMB / Pulse | only in arena water: every player in the same pool within 6 m, 1 heart + stun 0.8 s | 2.5 s |
| Tricks (emotes) | L2 | 1-4 | Spin / Backflip / Tail stand; Backflip gives 0.35 s of dodge (invulnerable) | 3 s |
| Sense | L3 | trick slot | `fx.senseRing` + `ui.setPing` toward the 2 nearest players for 4 s (also shows sneakers) | 10 s |
| Roll dash | L4 | trick slot | 2.5 m dash, invulnerable while rolling | 3 s |
| Tail Slap | L5 | L / Slap | 1.5 m any direction, 1 heart + knock-back 4 m/s + knock-down 0.6 s | 0.8 s |
| Hold / Throw | L5 | H / Hold | pick up a knocked-down player or a dropped wig and throw it 4 m (no damage, comic) | 1 s |
| Finisher | L6 | automatic | a hit on a knocked-down or stunned player = +1 heart of damage and the spin animation | - |
| Fluff Potion | L6 | hold Q / Potion | arc throw 2-11 m, splash 1.6 m: hit players become a tiny plush platypus for 3 s (slow, cannot attack) | 8 s, 2 charges |
| Sneak | L7 | Shift / C / Sneak | quiet walk; the name tag hides beyond 6 m | - |
| Scream | L8 | R / Scream (one tap) | ring grows to r 6 at 12 m/s; jump it to dodge; 1 heart + knock-back 6 m/s | 6 s |
| Leaf armor | L9 | passive | +1 max heart (6) | - |
| Foam Blaster | L10 | F / Fire | 3 shots/s, 0.5 heart, 12 ammo that refills | reload 3 s |
| Heal (Living potion) | L11 | trick slot | +2 hearts, `fx.hearts` | 20 s |
| Glide | L12 | hold Space in the air | falls slowly, steers (the wind-ride pose) | - |
| Laser Eyes | L13 | trick slot | 8 m beam after a 0.4 s red telegraph; jump it; 1 heart | 5 s |
| Tag Sprint | L14 | trick slot | x1.5 speed for 2 s | 8 s |
| Rocket Hop | L15 | trick slot | jump to a ring 4 m ahead; the landing slam r 2 = 1 heart | 7 s |
| Magnet | L15 | trick slot | pulls players within 5 m 2 m toward you | 10 s |
| Shh! Vanish | L16 | trick slot | invisible for 3 s (dither fade, like the crowd shader `fade`) | 15 s |
| Rewind | L17 | trick slot | back to where you were 3 s ago and gets back the hearts lost since; clock-ring flash | 20 s |
| Scream Clash | L17 | R while a scream ring meets yours | tap race: the winner knocks the loser down | - |
| Wig Boomerang | inventory "held" slot (L9 wig) | G / Wig button | flies 9 m and comes back on a curve; 1 heart + knock; any player can CATCH it with E or a tap while it is near (<1 m) and keep it until they respawn; the owner gets it back after 20 s | 2.5 s |

There are more abilities than buttons, so the arena gives each player 4 trick slots (keys 1-4 and the existing
trick buttons). They pick which unlocked active abilities to put there in the INVENTORY's "Moves" tab. Sting,
Slap, Pulse, Scream, Potion and Fire keep their own round buttons.

---------------------------------------------------------------------------------------------------------

## 2. The platypus model and remote platypuses

### 2a. Structure (platypus.js, `createPlatypus(THREE, opts)`)
- `group` (origin on the ground, faces +Z) > `scaler` (per-instance size) > `rig` > bones. The skeleton has
  **22 bones** (measured): `hips spine1 spine2 chest neck head tail1 tail2 tail3`, then 12 leg bones `FL/FR/HL/HR_upper/lower/foot`
  (parented to the rig and IK-driven), and `jaw` (child of head). The bind joints are in `J` (exported as `PLATYPUS_JOINTS`).
- Meshes (measured): `platypusFur` SkinnedMesh 9,536 tris; `platypusLeather` SkinnedMesh 8,136; `platypusEyes`
  Mesh 896 (child of the head bone). **18,568 tris, 3 draw calls**, plus 2 shadow draws (fur and leather cast shadows).
  With every gear piece on: `platypusGear` SkinnedMesh +3,218 tris, +1 call (21,786 / 4).
- Geometry and textures are shared at module level (`ASSETS`); materials are PER INSTANCE (`U` uniforms:
  `furTint, bellyTint, billTint, billGlow, spurGlow, rimFur, wet, patch, mark, grey, paint, king...`).
- Anchors (Object3D, follow the skeleton):
  - head bone: `billTip`, `muzzle`, `ballAnchor`, **`crownAnchor`** (0, 0.058, -0.006): **the attachment point for hats, hair and the crown**
  - chest bone: `holdAnchor` (paws), **`capeAnchor`** (0, 0.081, 0, between the shoulders), **`armorAnchors.chest / shoulderL / shoulderR`**
  - tail1: `armorAnchors.tail`; tail3: `tailTip`
  - feet: `spurL` / `spurR` on the HL / HR foot bones; feet bones by name `skeleton.bones` (`HL_foot`, ...) for SANDALS.
- Recolouring: `opts.fur / belly / bill` (hex) at creation set the tint uniforms. There is no runtime setter; the
  values are `U.furTint` etc., reachable only through `meshes[0].material` after compile. The existing pattern for a
  look change WITHOUT editing platypus.js is selfboss.js: chain `mat.onBeforeCompile` (call the base, then add code) on
  the instance's own fur / leather materials, with a new `customProgramCacheKey`, and drive it with uniforms
  (`uScarK`). Install the patch ONCE with `uGreen`, `uMagma` uniforms so switching skins never recompiles.
- Gear (`setGear(slot,id)`, slots `body: leaf|suit, head: boneHelm, eyes: glasses, weapon: blaster, back: pack`) is ONE
  lazily built skinned mesh bound to the same skeleton. Parts are toggled by a `uGearShow` uniform array (no
  rebuilds). Story levels 9-16 use it through `ctx.gear`; `svc.reset()` clears it on every level exit.

### 2b. How to dress the platypus (recommendation)
- A new module (e.g. `src/cosmetics.js`) with `dress(platypusInstance, { hat, hair, shirt, skin, aura, held }, opts)`:
  - hats / hair / crown / hourglass hat: rigid meshes parented to `crownAnchor`, merged per instance into ONE mesh
    with a per-part show mask (as gear does), so all head items cost +1 call. Super-tall top hat: keep it < 1.2 m
    and use the same mesh (camera clipping is fine).
  - shirts (DJ, suit, shotgun, custom): a skinned shell bound to the instance's skeleton (weights from spine1-chest,
    like the gear suit; see `buildGear`). The print is a CanvasTexture drawn ONCE when the text or name changes
    (the contract forbids per-frame canvas redraws; a change on equip is fine). Shotgun shirt text:
    `I AM A SNIPER AND I LIKE SNIPING PLATYPUSSES THAT ARE SHAPED LIKE A ${name || "PLATYPUS"}`.
  - hourglass armor: plates on `armorAnchors` + sandals on the hind or front foot bones.
  - skins: green (fur ~0x3f9a4a, belly pale green) + `fx.bubbles` (pooled) emitted every ~0.4 s; magma = dark basalt
    fur with emissive cracks via the onBeforeCompile patch (kit3.js `lavaMaterial` / `GLSL_NOISE` for the crack
    noise), plus a few `fx.embers`.
  - aura (interdimensional): a ground quad with a turning clock and hourglass (shader, as selfboss `clock` 2.4 m plane
    / collapse17 double clock ring, 1 call, 2-4 tris), 2-3 blue rings (one additive mesh), green motes
    (`fx.sparkle` / a 24-point Points). About 2 calls.
- In story levels, show cosmetics only where it makes sense: hide them while `ctx.gear` has a body or head piece
  (levels 9-16 dress you), during `player.hidden` first-person shots, and in L17 (the clean self is "your exact look").
  Suggested engine hook: `platypus.setCosmetics(...)` called by main.js on level enter, plus a
  `ctx.cosmetics.suppress(slot)` that a level can call.

### 2c. Remote platypuses (16 players, budget < 250k tris, < 150 calls)
- 16 full models = 16 x 18.6k = **297k tris: over the budget**, and 48 calls + 32 shadow calls.
- Plan (LOD by distance and visibility):
  - **Full detail for yourself + the 5 nearest remote players in view** (6 x 18.6k ~ 112k tris; remote players: no
    shadow, or fur only like selfboss `lea.castShadow = false`), + cosmetics (+1-2 calls each).
  - **Everyone else as `createPlatypusCrowd(THREE, 16)`**: 364 tris per instance (measured), ONE draw call for all,
    walk / run / idle / attack / cheer / down animated in the vertex shader, `set(i,x,y,z,yaw,scale,tint)` (tint = the
    skin colour), `fade(i,k)` (vanish / KO). Their hats as one InstancedMesh of simple shapes (1 call).
  - Keep a pool of 5-6 `createPlatypus` instances (models are expensive to create; geometry is shared) and
    swap which player each one shows. Template for a remote body with its own locomotion and animation state:
    selfboss.js `mkSelf()` (`steer / step / sync`, `anim = {speed,maxSpeed,grounded,vy,turn,moving,time}`, then
    `body.update(dt, anim)`).
  - Network: `move` at 10-15 Hz with `anim` (16 characters: "walk", "jump", "sting", "slap", "scream", "ko", ...);
    interpolate about 100 ms behind. `state` on change: cosmetics, hp, score (arena time), permissions, events.
  - Name tags and chat bubbles: DOM labels from `ctx.project(obj, out, yOff)` (cap about 8 on screen); ui.js / a
    new arenaui module owns the DOM.

---------------------------------------------------------------------------------------------------------

## 3. Controller, camera, input, touch; an "arena mode" level; flying

- The level contract (LEVELS.md A2): `createLevel(ctx) -> { build, enter, start, update, exit, onAction, onJump, onLand,
  state, skipTo, win, STEPS }`. `enter()` MUST `ctx.setWorld(world)`; worlds `{ group, heightAt, waterAt?, colliders,
  confine, camBounds, env, onFootstep, ... }` (A4b). Exactly one hemi + one shadow sun; worlds add no lights.
- main.js `launch(id, o)` is the one entry point: levels use ids 1..17, minigames `MG_BASE (100) + m` with `isMg(id)`
  branches (run timer, boards, pause on blur, leave dialog text, no resume). **Add an arena the same way:**
  `ARENA_ID = 200`, `isArena(id)`, a loader `() => import("./levels/arena.js")`, `startArena()` from a new
  `ui.onArena(cb)`. In arena mode: no run timer or board (`ui.showRunClock(false)`), no `progress.setCurrent`
  (treat it as NO_RESUME), do NOT pause on blur (it is online), leave dialog "LEAVE THE ARENA?", and `ctx.complete()` is never called.
  The arena module can have its own world builder (e.g. `src/arena-world.js` shared as `ctx.shared("arena", ...)`):
  aim for <= 30 calls and <= 40k tris for the map + build pieces (InstancedMesh per piece type: grass tufts, stones,
  trees, obby blocks, pads, ramps).
- Player physics (main.js `updatePlayer`): camera-relative WASD / arrows / left-side touch stick; jump 6 m/s, gravity 17
  (`player.jumpV / gravity / kDampAir` opt-ins); `player.kx / kz` knock-back (decays); `player.lock / face`; `invuln`;
  colliders = `world.colliders` + `ctx.colliders` (circles); `world.maxStep`, `fallOff`, `killY / onFall`, `carryAt`.
  Build pieces as `ctx.colliders` circles + a `heightAt` that includes the tops of the pieces (a grid lookup, no
  allocation) lets players stand on obby pieces.
- Camera: `cam = { yaw, pitch, wantDist, manualT, minDist, maxDist }`; mouse drag / right-side touch drag orbit;
  wheel zoom; `ctx.takeCamera()` / `cinema.shot` for scripted shots (a jumpscare close-up could use `cinema.shot`, but
  keep it under 1.5 s and never `cinema.play`, which locks input).
- Touch: the left 45 % of the screen = stick, the rest = orbit; round buttons Sting / Pulse / Slap / Hold / Potion /
  Scream / Fire / Down / Jump, the action prompt, 8 trick slots (`ui.setTricks(list, {layout:"right"})` keeps them off
  the stick). Chat / build / admin need new DOM (a new `src/arenaui.js` installed like `saveui.js`:
  `installArenaUI(ui, deps)`). The text input is safe, because main.js ignores keys while an INPUT or TEXTAREA has focus (`typing(e)`).
- **Flying, two ways:**
  1. `ctx.vehicle.enter(flyer, {dist, pitch})`: `flyer = { x,y,z,yaw, control(dt, {x,y,up,down,fire,alt}) }`. `up` =
     Space / Jump button, `down` = Shift/C / Down button (shown automatically). The engine sets
     `player.scripted = true`, copies the flyer's position into the player and hides the model unless a `seat` is
     given. For flying you want the model visible, so give `seat` = an Object3D the flyer moves, or set
     `platypus.group` yourself. `level.onAction` still gets actions, so attacks keep working.
  2. Simpler: in arena `update`, while flying set `player.gravity = 0`, and drive `player.vy` from
     `ctx.input.held("jump")` (up) / `held("down")` (down); the level's `onAction("jump")` returns true to stop the
     normal jump. The model's glide look: `pose` + the level 12 `flightPose` tilt. The engine snaps the player to the floor
     only when `player.y <= floor` and `vy <= 0`, so hovering works.
  Recommendation: option 2 (less code, keeps collisions). Fly permission is a boolean from the boss's state, so
  each client allows or refuses its own flying.

---------------------------------------------------------------------------------------------------------

## 4. Main screen buttons, saving cosmetics, endings

- Main screen (`#start`, index.html + ui.js / saveui.js). These buttons are FIXED and do not scroll (only
  `#menuScroll` scrolls, which holds `#pageLevels` and `#pageMg`):
  - top-left `#nameBtn` (ui.js extendMenu); below it `#saveRow` (`#saveBtn` Save code, `#restoreBtn` Restore save) at
    top + 58 px (moves to the BOTTOM on screens <= 430 px tall);
  - top-right `#back` "back to platyfy" link (fixed, z 60) and `#trophyBtn` Leaderboards at top + 42 px (on short
    screens: top, right 170 px);
  - bottom-centre `#mgHint` "MINIGAMES ▼" (the other workflow's); `#runCard` bottom-centre; `#saveNote` bottom-left.
  - Every `.mbtn` hides on `#start.go` (a circle was picked).
- **Where INVENTORY and ARENA fit:** a right-hand column under the trophy, e.g. `#sideRow` (position absolute; right
  as `#trophyBtn`; top: trophy + 58 px; flex-direction column; gap 8 px). It holds `#invBtn` "🎒 Inventory"
  (shown when `progress.isBeaten(1)`) and `#arenaBtn` "⚔ Arena" (shown when `isBeaten(2)`). On a phone the labels
  hide like `#trophyBtn .lab`; on screens <= 430 px tall it moves next to the trophy. Each button gets a NEW dot (as
  `#mgHint .dot`) until it is first opened (store `cos.seen` bits). When a button unlocks, play the same pop-in as the
  badges (`badgeHold` path) after the level's unlock animation, with a tip "NEW! INVENTORY" / "NEW! ARENA — play online".
  Mind the minigames workflow: it owns index.html / ui.js right now, so add the arena buttons after it lands.
- **Saving** (save.js): ONE document. `normalize()` DROPS unknown fields, so a new field must be added to `blank()`,
  `normalize()`, `merge()`, `content()` (cloud change detection) and `hasContent()`. Suggested field:
  `cos: { eq: { hat, hair, shirt, skin, aura, held }, eqT, txt (custom shirt <= 40 chars), txtT, seen (bits),
  at (arena seconds, max), mv: [4 move ids], mvT, mute: [ids], hideCurse: 0|1 }`.
  Merge rule: the newer stamp wins for `eq/txt/mv` (as `cur/curT`); max for `at`; OR for `seen`. The save code does not
  carry it; the cloud backup and save links do (as `mg`).
  **Owned items should be DERIVED, never stored** (as `mgOpen`), so existing players have everything they beat at once:
  L2 beach hat, L3 umbrella hat, L4 DJ shirt, L5 alarm hat, L6 top hat, L7 super tall top hat, L8 suit, L9 wig
  (held), L10 green skin + bubbles, L11 crown, L12 magma skin, L13 hourglass armor + hourglass hat + sandals,
  L14 grass hair, L15 tall grass hair, L16 (`isBeaten(16)` or `hasEnding(16,"normal")`) shotgun shirt, L17
  (`isBeaten(17)`) custom shirt, 17.5 (`hasEnding(16,"secret")`; see 0.1) interdimensional aura.
  Unlock checks: `progress.isBeaten(n)` (`p.bt`), `progress.hasEnding(n, name)`, `progress.endings(n)`.
- Endings API: `ctx.setEnding(name, {unlock, beat, board})` (LEVELS4.md A4). L16 normal = default; L16 secret =
  `{beat:false, unlock:false, board:false}`; L17 `"lost1"` (`board:false`) / `"won1"` (board 18 = "17.5"). Stored as
  `fl["N.end_name"] = 1`; at most 8 per level. Minigame 1 opens on `hasEnding(17,"lost1")` only.

---------------------------------------------------------------------------------------------------------

## 5. Names and online identity

- names.js (pure): `checkName(raw)` → 3-16 characters `[A-Za-z0-9 _-]`, >= 2 letters, not `isRude`. `isRude` folds the
  text 6 ways (lower case, no accents, leet map, non-letters stripped, repeats collapsed) and matches ONE banned list
  (ROT13 in the source: sexual terms, slurs, excrement, self-harm, Nazi terms, impersonation, in about 12 languages)
  with an allow-list of innocent words that cover a match (`Scunthorpe`). **It has no category split.**
  The custom shirt must ALLOW curses but BLOCK slurs, hate words and personal info, so it needs a NEW, smaller
  hate-only list (e.g. `src/shirtfilter.js` reusing `forms()` / `fold()` and the same covering logic) + PII regexes
  (phone numbers: 7+ digits after removing separators; emails `\S+@\S+\.\w+`; street addresses: number + street word;
  URLs). "Hide bad words" for shirts (off by default) can use `isRude` per word to mask with ★.
  Chat: the relay censors on the server (the OofWorld censor). The client should still run the slur and PII check
  before sending, and refuse with a kind hint.
- online.js identity:
  - The display name is `online.name` (= `save.doc.name`, checked by names.js); `online.claimed` = reserved online.
  - Today the relay answers 404 for `/api/platypus/*`, so online runs in FALLBACK mode ("fb"): identity =
    platyfy-online.js `getId()` = a random 12-hex public id kept in the save as `doc.o` (older ids in `doc.os`).
    `online.id` returns the relay id `ident.id` (`doc.rid`), which is EMPTY in fb mode. **There is no getter for
    the fb public id.** The arena needs one: e.g. `online.publicId` (fb ? `fb.getId()` : `ident.id`), or read
    `save.doc.o`.
  - Secrets that must NEVER be sent: `doc.tok` (the relay token, POST bodies only), `doc.sec` (the save-code secret),
    and the platyfy-online session token.
  - For the WebSocket arena: join as a GUEST (no `token` field), `name: online.name || randomName()`. The relay gives each
    connection its own 6-character id; put the stable public id in `state` (`{pid, name, cos, hp, score, perms}`) so
    MUTE/BLOCK lists can keep working across reconnects (a block list keyed by `pid`, stored in `cos.mute`).
  - Test names in probes: "probe-xxxx", user agent "relay-probe/1.0" (as tools/relay-probe.cjs does).

## Files read
platypus: STORY6.md, STORY5.md, CONTRACT.md, LEVELS.md (A), LEVELS2.md (A, B3, B5, B6), LEVELS3.md (B3, B7), LEVELS4.md (A4, A6, B8),
MINIGAMES.md (A2), src/main.js, services.js, hud.js, ui.js, saveui.js, progress.js, save.js, online.js, online-config.js,
names.js, platypus.js, combat.js, selfboss.js, collapse17.js, levels/level1-17.js (headers and ability wiring), index.html;
../platyfy-online.js (header); OofCubes/tools/protocol.js + worker/src/hub.js (the relay rules).
