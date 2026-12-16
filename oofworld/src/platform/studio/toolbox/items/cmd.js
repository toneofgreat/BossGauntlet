// src/platform/studio/toolbox/items/cmd.js — the CMD String Builder (BETA) as a Toolbox item.
//
// The CMD String Builder itself lives in src/platform/cmdbuilder/ with its Studio adapter in
// src/platform/studio/toolbox-cmd.js (CMD_TOOLBOX_ITEM / startCmdForPlace). This file is the
// Toolbox's entry for it. Placing it drops a small glowing kiosk and switches CMD on for the
// Place. Who may use it (on/off, other players, the username allowlist, music, knockouts)
// is set in the Toolbox's ⚙ Settings tab, or on this item's ✏️ Selected form (both open
// the same CMD settings dialog). Those settings are stored in StudioDoc.extras.cmd and
// travel as the share code's 11th element (pack.js), NOT in toolbox.settings, because
// one of them is a list of names and toolbox settings are on/off toggles only.
//
// PURE like every item: only the constants module is imported (no THREE, no DOM), so
// tools/validate.js can load it under Node. The runtime is started by the play host (Studio
// playtest / shell published play) from the Place's CMD settings, not from this item's
// `play`, so CMD works the same whether or not the kiosk is still in the Place.

import { CMD_NAME, CMD_BADGE, CMD_WIP } from "../../../cmdbuilder/config.js";
import { box, cyl, ball, deco } from "../models/kit.js";

export const CMD_KIND = "cmdBuilder";

export default {
  kind: CMD_KIND,
  label: CMD_NAME + " (" + CMD_BADGE + ")",
  icon: "⚡",
  category: "Admin",
  order: 10,
  blurb: CMD_WIP + ". You can still use it while it's in beta: a rainbow aura, levitation, orbs, bombs, "
    + "rockets and four music modes. You get it, plus the players you choose in ⚙ Settings.",
  footprint: [4, 5, 4],
  color: "#ffd84a",
  fields: [],
  // The panel renders the CMD settings block (studio.js) on this item's form.
  panelSection: "cmd",
  model() {
    return {
      parts: [
        box([4, 0.6, 4], [0, 0.3, 0], "#1b1d26", "metal"),
        cyl(2.4, 2.6, [0, 1.9, 0], "#2a2d3a", "metal"),
        box([2.8, 0.3, 2.8], [0, 3.35, 0], "#ffd84a", "neon", deco),
        ball(1.4, [0, 4.2, 0], "#ff4fd8", "neon", deco),
        box([0.3, 1.4, 0.3], [1.3, 4.0, 1.3], "#4af0ff", "neon", deco),
        box([0.3, 1.4, 0.3], [-1.3, 4.0, -1.3], "#7dff4a", "neon", deco),
      ],
    };
  },
  play(api) {
    const tag = api.label([0, 5.6, 0], "⚡ " + CMD_NAME + " · " + CMD_BADGE + " (WIP, 2027)", { color: "#ffd84a" });
    return { dispose() { tag.dispose(); } };
  },
};
