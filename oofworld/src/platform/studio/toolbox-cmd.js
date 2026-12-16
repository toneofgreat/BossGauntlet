// src/platform/studio/toolbox-cmd.js — the CMD String Builder as a Studio TOOLBOX ITEM.
//
// INTEGRATION SURFACE (all a toolbox registry needs; nothing else in here is API):
//
//   CMD_TOOLBOX_ITEM — the item definition object:
//     { id, name, icon, badge: "BETA", wip, description,
//       settings: [{ key, label, type: "toggle"|"names", default, help }],
//       defaults, read(doc) -> settings, write(doc, settings),
//       onPlace(doc) -> settings      (the item was added to a Place: switch it on),
//       onRemove(doc)                  (the item was taken out of a Place),
//       openSettings({ doc, ui, onChange }) -> Promise (the item's own settings dialog),
//       onPlay(host) -> runtime | null (see startCmdForPlace) }
//
//   startCmdForPlace(host) -> runtime | null — what the PLAY runtime calls once per play
//     session of a Place (Studio playtest, or a published game). Returns null when the
//     Place does not have CMD enabled; otherwise a runtime with
//       update(dt)  — call once per sim step AFTER the avatar animator,
//       frame(dt)   — call once per rendered frame (re-applies poses; needed in Studio
//                     playtest, where the shell's animator runs after simStep),
//       dispose()   — call when the Place goes away.
//     `host` is documented at the top of src/platform/cmdbuilder/runtime.js.
//
// Settings live in the Studio doc at doc.extras.cmd and travel in share codes as the
// optional 10th element of the packed array (pack.js / store.js docExtras), so a
// published game carries its CMD settings with it.

import * as THREE from "../../../assets/vendor/three.module.js";
import {
  CMD_ID, CMD_NAME, CMD_BADGE, CMD_WIP, DEFAULT_CMD, normalizeCmd, packCmd, lowerName, ALLOW_MAX, MODES, MODE_IDS,
} from "../cmdbuilder/config.js";
import { createCmdRuntime } from "../cmdbuilder/runtime.js";

export const CMD_TOOLBOX_ITEM = Object.freeze({
  id: CMD_ID,
  name: CMD_NAME,
  icon: "⚡",
  badge: CMD_BADGE,
  wip: CMD_WIP,
  description: `${CMD_WIP}. A rainbow aura, levitation, orbs, bombs and a rocket launcher in four `
    + "music modes (Jazz, Pop, Insane Rock, Chill), each with its own soundtrack, attacks and "
    + "colours, plus a character picker. Off by default; the developer always has it and can "
    + "give it to named players. Developer-only Turkey Blaster: a hit bans the player from the map.",
  settings: Object.freeze([
    { key: "enabled", label: "CMD String Bugger in this Place", type: "toggle", default: false, help: "Off by default. You (the developer) always have it when it is on." },
    { key: "allowOthers", label: "Let other players use it", type: "toggle", default: true, help: "Only the names below, plus anyone you give it to live in-game." },
    { key: "allow", label: "Players who always get it", type: "names", default: [], help: `Usernames, up to ${ALLOW_MAX}. Guests can never get it.` },
    { key: "music", label: "CMD music replaces the Place music", type: "toggle", default: true, help: "Each mode plays its own generated soundtrack while CMD is on." },
    { key: "knockout", label: "Big hits knock out (respawn)", type: "toggle", default: false, help: "Off: hits only fling people." },
  ]),
  defaults: DEFAULT_CMD,
  read(doc) { return normalizeCmd(doc && doc.extras ? doc.extras.cmd : null); },
  write(doc, settings) {
    const cmd = packCmd(settings);
    if (cmd) doc.extras = { ...(doc.extras || {}), cmd };
    else if (doc.extras) { delete doc.extras.cmd; if (!Object.keys(doc.extras).length) delete doc.extras; }
  },
  onPlace(doc) {
    const s = { ...this.read(doc), enabled: true };
    this.write(doc, s);
    return s;
  },
  onRemove(doc) { this.write(doc, { ...this.read(doc), enabled: false }); },
  openSettings(o) { return openCmdSettings(o); },
  onPlay(host) { return startCmdForPlace(host); },
});

// startCmdForPlace(host) — see the header. host.place.cmd is the Place's settings.
export function startCmdForPlace(host) {
  if (!host || !host.place || !normalizeCmd(host.place.cmd).enabled) return null;
  return createCmdRuntime({ THREE, ...host });
}

// openCmdSettings({ doc, ui, onChange }) — the settings dialog. `onChange(settings)` is
// called once, on Save, after doc.extras has been written (the caller saves the doc).
export function openCmdSettings(o) {
  const { doc, ui } = o || {};
  if (!doc || !ui || typeof ui.dialog !== "function") return Promise.resolve(null);
  const cur = CMD_TOOLBOX_ITEM.read(doc);
  const body = document.createElement("div");
  body.style.cssText = "display:flex;flex-direction:column;gap:10px;max-width:440px;font-size:13px;";
  const wip = document.createElement("div");
  wip.textContent = `⚡ ${CMD_BADGE} · ${CMD_WIP}`;
  wip.style.cssText = "font-weight:800;color:#ffd84a;border:1px dashed #ffd84a88;border-radius:8px;padding:6px 8px;";
  body.appendChild(wip);
  const blurb = document.createElement("div");
  blurb.textContent = CMD_TOOLBOX_ITEM.description;
  blurb.style.opacity = "0.85";
  body.appendChild(blurb);
  const modes = document.createElement("div");
  modes.textContent = "Modes: " + MODE_IDS.map((m) => `${MODES[m].icon} ${MODES[m].name}`).join(" · ");
  modes.style.opacity = "0.85";
  body.appendChild(modes);

  const inputs = {};
  for (const s of CMD_TOOLBOX_ITEM.settings) {
    const row = document.createElement("label");
    row.style.cssText = "display:flex;flex-direction:column;gap:4px;";
    const top = document.createElement("span");
    top.style.cssText = "display:flex;gap:8px;align-items:center;font-weight:700;";
    if (s.type === "toggle") {
      const box = document.createElement("input");
      box.type = "checkbox";
      box.id = "oof-cmd-set-" + s.key;
      box.checked = !!cur[s.key];
      box.style.cssText = "width:20px;height:20px;";
      inputs[s.key] = box;
      top.append(box, document.createTextNode(s.label));
      row.appendChild(top);
    } else {
      top.textContent = s.label;
      const area = document.createElement("textarea");
      area.id = "oof-cmd-set-" + s.key;
      area.rows = 3;
      area.placeholder = "one username per line";
      area.value = (cur[s.key] || []).join("\n");
      area.style.cssText = "width:100%;box-sizing:border-box;border-radius:8px;padding:6px;font:inherit;background:rgba(0,0,0,.25);color:inherit;border:1px solid rgba(255,255,255,.2);";
      inputs[s.key] = area;
      row.append(top, area);
    }
    const help = document.createElement("span");
    help.textContent = s.help;
    help.style.cssText = "font-size:11px;opacity:.7;";
    row.appendChild(help);
    body.appendChild(row);
  }
  const bans = document.createElement("div");
  bans.textContent = "Bans: in a published map, open ⚡ CMD → 🛡️ Players & bans while playing it to see and undo bans.";
  bans.style.cssText = "font-size:11px;opacity:.7;";
  body.appendChild(bans);

  return Promise.resolve(ui.dialog({
    title: `⚡ ${CMD_NAME} (${CMD_BADGE})`,
    bodyEl: body,
    buttons: [{ id: "cancel", label: "Cancel", variant: "secondary" }, { id: "save", label: "Save", variant: "primary" }],
  })).then((id) => {
    if (id !== "save") return null;
    const next = {
      enabled: inputs.enabled.checked,
      allowOthers: inputs.allowOthers.checked,
      music: inputs.music.checked,
      knockout: inputs.knockout.checked,
      allow: inputs.allow.value.split(/[\n,]+/).map(lowerName).filter(Boolean),
    };
    CMD_TOOLBOX_ITEM.write(doc, next);
    const saved = CMD_TOOLBOX_ITEM.read(doc);
    if (typeof o.onChange === "function") o.onChange(saved);
    return saved;
  });
}
