# PLATYPUS: the MINIGAMES (owner's brief, binding)

This follows STORY.md to STORY4.md (levels 1–17, all shipped). The same rules apply:
- Everything is procedural.
- It must be as polished as the CONTRACT.md budget allows: UHD 620, 60 fps, < 150 draw calls, < 250k triangles.
- Keyboard, mouse and touch must all work.
- A child must always know what to do next.
- Violence stays bloodless. Nobody bleeds. Things "poof" into fluff, sparkles or plush, or are transformed.
- Every scream fires on one tap.
- No accounts, no sign-ups, no log-ins.

## The minigame section on the main screen
- On the main screen (the 17 level circles), the player can SCROLL DOWN below the circles and find a new
  section, MINIGAMES, with 10 minigame circles.
- While the player scrolls, none of the other buttons (settings, leaderboards, name, save, etc.) move. They stay
  fixed on screen; only the circles and the minigame section scroll.
- Scrolling must work with the mouse wheel, the keyboard (arrows / Page Down / Tab focus) and touch (swipe).
  There must be a clear hint that there is more below (e.g. a bouncing "MINIGAMES ▼" arrow).
- MINIGAME 1 unlocks only after beating Level 17 the NORMAL way: you lose to yourself, time and space collapse,
  THE END (ending "lost1"). Winning the secret way (Level 17.5, ending "won1") does NOT unlock it.
  Players who already have the lost1 ending get minigame 1 straight away.
- Each further minigame unlocks by beating the one before it.
- Minigame progress saves exactly as safely as the main game does (src/save.js: the redundant save, save code,
  and restoring after a crash).

## The 10 minigames
1. **Fight the military and turn them all into platypie** (the plural of platypus, the owner's word). A zap /
   transform power: every soldier and tank you hit becomes a platypus. Beaten when the whole base is platypie.
2. **Turn the world into platypusses.** Bigger scale: towns, cities and people all over the globe get turned.
3. **Make the world a platypus, and the moon.** The planet itself becomes a giant platypus, then the moon.
4. **Make every beast and god in the universe a platypus.** Dragons, giant space beasts and gods: turn them all.
5. **Turn the universe into a platypus.** The finale of the transform series: the whole universe becomes one
   platypus.
6. **You are a HUMAN in the military protecting the base from the platypie. Waves 1–10.** Different types of
   platypie. Defeating them gives coins, and tougher types give more coins. Spend coins on better weapons.
   (Bloodless: defeated platypie poof into plush or fluff.)
7. **Waves 11–20.** Starting at wave 20, every 5 waves there is a BOSS. Actually good weapons are available
   here. The platypusses now have POWER-UPS.
8. **Waves 21–30.** UNREAL platypusses and UNREAL weapons. Bosses on waves 25 and 30.
   - In 6–8, items cost money. COINS AND BOUGHT WEAPONS SAVE AND CARRY OVER from 6 to 7 to 8 (and across
     reloads).
9. **2D: platypus zombies come up from the ground** and walk towards your house. SMACK them before they get
   there. It is played in rounds ("levels"): every 10 rounds get 1 minute on the clock. The faster you go, the
   more and more spawn, and the harder ones spawn near the end.
10. **You are a platypus planting seeds.** They grow into CURSED PLATYPUS PLANTS that you sell for money. Each
    customer says something crazy about each plant. Buy more and more expensive seeds and plants, and eventually
    BUY YOUR WIN.

## Minigame leaderboards (one board for each of the 10)
- Minigames 1–5: fastest time (the run timer, lower is better).
- Minigames 6–8: how much money you ended with when you beat the level (higher is better).
- Minigame 9: how many platypusses you smacked before they got to your house (higher is better).
- Minigame 10: how many plants you ended with when you beat the level (higher is better).

The leaderboards screen gets a MINIGAMES section or row of tabs (M1–M10) next to the level boards; each board
says what it measures. Online boards use the same backend as the level boards (../platyfy-online.js fallback;
the relay answers 404).
