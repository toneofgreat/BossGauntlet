# PLATYPUS: the ARENA and the INVENTORY (owner's brief, binding)

Comes AFTER the minigames update (STORY5.md / MINIGAMES.md). The same rules apply:
- It must stay inside the CONTRACT.md budget: UHD 620, 60 fps, < 150 draw calls, < 250k triangles.
- Keyboard, mouse and touch must all work.
- A child must always know what to do next.
- Violence stays bloodless.
- No accounts, sign-ups or log-ins for players. The player's name is their existing PLATYPUS name.

## Inventory (unlocks after beating Level 1)
- An INVENTORY button appears on the main screen after Level 1 is beaten.
- You equip cool things you earned by beating levels; one item per slot (hat, hair, shirt, body/skin, aura, held).
- What you wear shows on your platypus in the levels where that makes sense, and ALWAYS in the arena, where the
  other players can see it.
- Rewards (beat the level to earn it; existing players get everything they already beat):
  - Level 2: beach hat
  - Level 3: umbrella hat
  - Level 4: DJ shirt
  - Level 5: alarm hat
  - Level 6: top hat
  - Level 7: super tall top hat
  - Level 8: suit
  - Level 9: wig. In the arena it can be THROWN LIKE A BOOMERANG at people. It comes back, unless somebody
    catches/takes it.
  - Level 10: green platypus, with green bubble particles
  - Level 11: sparkly crown with shiny gems
  - Level 12: the magma platypus
  - Level 13: the platypus hourglass armor, the hourglass hat and sandals
  - Level 14: grass hair
  - Level 15: tall grass hair
  - Level 16 (normal ending): the shotgun shirt. It has a picture of a shotgun and the text
    "I AM A SNIPER AND I LIKE SNIPING PLATYPUSSES THAT ARE SHAPED LIKE A <player's username>".
  - Level 17: the custom shirt. You type anything on it, even curses, and the text pops up on your shirt.
  - Level 17.5 (now = Level 16's secret ending, the hidden baby): an INTERDIMENSIONAL AURA. A cool clock and
    hourglass under yourself, blue rings around you and some green particles.

## The Arena (unlocks after beating Level 2)
- An ARENA button appears on the main screen after Level 2 is beaten.
- The arena is ONLINE: the other platypusses there are ACTUAL PLAYERS on the server, not AI. Make the online
  system really work (the owner's relay at relay.platyfy.com; no redeploy is possible right now, because the
  wrangler login is expired, so use what the live relay already supports: its WebSocket rooms (join / move / state
  / chat / build) and the published-games records; prove it works with two real clients).
- CHAT with the other players.
- FIGHT each other with the abilities each of you has earned in the levels (bloodless knock-outs and respawns).
- The player who has PLAYED THE LONGEST in the arena (the arena boss, clearly marked, e.g. a crown) can:
  - add cool grass, stone, trees and obstacle-course pieces to the map, and delete pieces;
  - give other people permission to build/delete;
  - fly, and give other people permission to fly;
  - JUMPSCARE people, at most once a minute, if they choose to, and choose WHO.
- The map and its built pieces persist for everyone.

## Safety (Claude's additions; the owner can change them)
- Chat goes through the relay's own word filter. Custom-shirt text may contain curses, as the owner asked. Slurs and
  hate words, and things that look like personal info (phone numbers, addresses, emails), are always blocked.
- Every player can MUTE/BLOCK anyone (hide their chat and shirt text), and can turn on "hide bad words" for shirts.
  It is off by default, as the owner wants curses to show.
- Every player can turn jumpscares off for themselves in settings (on by default). Jumpscares are cartoon-scary and
  short. There is no gore.
- Nothing personal is ever sent: only the PLATYPUS name, the random player id and game state.
