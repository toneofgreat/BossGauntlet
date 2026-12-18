// src/platform/ui/aura-music-hud.js — the small HUD toggle for the Insane Levitation's
// music (spec 05 §5.15). Shown only while YOU wear the aura; each tap steps the saved
// choice Amazing Pop -> Summit Chill -> No music -> ... through avatar.setAuraMusic, so the
// wardrobe picker and this pill are the same setting. Touch-sized, under the Studio corner.

import { MUSIC_CHOICES } from "../services/aura-music.js";

export function createAuraMusicHud({ avatar, controller }) {
  if (typeof document === "undefined") return { dispose() {} };
  const btn = document.createElement("button");
  btn.type = "button";
  btn.id = "oof-aura-music";
  btn.setAttribute("aria-label", "Insane Levitation music");
  btn.setAttribute("style",
    "position:fixed;top:calc(104px + env(safe-area-inset-top));right:8px;z-index:58;display:none;"
    + "min-height:40px;padding:0 14px;border-radius:999px;border:2px solid #ff4fd8;cursor:pointer;"
    + "font:700 13px system-ui,sans-serif;color:#fff;touch-action:manipulation;user-select:none;"
    + "background:linear-gradient(90deg,#7c3aed,#db2777,#f59e0b);box-shadow:0 3px 12px rgba(0,0,0,.4);");
  btn.addEventListener("click", (ev) => {
    ev.stopPropagation();
    const cur = typeof avatar.getAuraMusic === "function" ? avatar.getAuraMusic() : "pop";
    const i = MUSIC_CHOICES.findIndex((c) => c.id === cur);
    const next = MUSIC_CHOICES[(i + 1) % MUSIC_CHOICES.length];
    if (typeof avatar.setAuraMusic === "function") avatar.setAuraMusic(next.id);
  });
  document.body.appendChild(btn);

  function refresh() {
    const st = controller.state();
    btn.style.display = st.wearing ? "block" : "none";
    const c = MUSIC_CHOICES.find((x) => x.id === st.choice) || MUSIC_CHOICES[0];
    btn.textContent = c.icon + " " + c.label + " ▸";
    btn.dataset.choice = c.id;
  }
  const off = controller.onState(refresh);
  refresh();
  return {
    refresh,
    dispose() { off(); btn.remove(); },
  };
}
