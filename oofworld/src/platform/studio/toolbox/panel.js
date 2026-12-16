// src/platform/studio/toolbox/panel.js — the Toolbox panel in Oof Studio. Three views:
//   Items     — the catalogue, by category; tap one to drop it in front of the camera
//   Selected  — the settings form of the selected toolbox item (price, amount, look,
//               linked tycoon, linked parts, speed/jump/size...) built from its fields
//   Settings  — this place's toolbox settings (permission toggles) from every item
// Every change is ONE undoable command (spec 11 §5.4): placing is a compound of "add the
// anchor part" + "write world.toolbox"; editing writes world.toolbox through applyWorld.

import { listToolboxItems, getToolboxItem, listToolboxSettings, resolveToolboxSettings,
  defaultConfig, normalizeConfig, coerceField, TOOLBOX_CATEGORIES } from "./registry.js";
import { normalizeToolbox, itemForPart, emptyToolbox } from "./data.js";

const PANEL = "var(--oof-panel, rgba(20,24,34,.95))";
const PANEL2 = "var(--oof-panel-2, rgba(34,40,54,.92))";
const TEXT = "var(--oof-text, #fff)";
const MUTED = "var(--oof-muted, rgba(255,255,255,.55))";
const ACCENT = "var(--oof-accent, #4aa8ff)";
const LINE = "var(--oof-ui-line, rgba(255,255,255,.18))";
const FIELD = "height:32px;border-radius:8px;border:1px solid " + LINE + ";background:" + PANEL2
  + ";color:" + TEXT + ";padding:0 8px;font-family:inherit;font-size:13px;min-width:0;box-sizing:border-box;";
const BTN = "height:32px;border-radius:8px;border:1px solid " + LINE + ";background:" + PANEL2
  + ";color:" + TEXT + ";font-family:inherit;font-size:13px;cursor:pointer;padding:0 10px;";
const LABEL = "font-size:11px;color:" + MUTED + ";margin:10px 0 4px;letter-spacing:.04em;";

function el(tag, style, text) {
  const n = document.createElement(tag);
  if (style) n.setAttribute("style", style);
  if (text !== undefined) n.textContent = text;
  return n;
}

function copy(v) {
  return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
}

const r2 = (n) => Math.round(n * 100) / 100;

export function createToolboxPanel(container, opts) {
  const { editor } = opts;
  let narrow = !!opts.narrow;
  let view = "items";
  let open = false;

  const root = el("div");
  root.id = "oof-studio-toolbox";
  const layout = () => root.setAttribute("style", "position:absolute;pointer-events:auto;background:" + PANEL
    + ";border:1px solid " + LINE + ";border-radius:14px;display:none;flex-direction:column;overflow:hidden;"
    + (narrow ? "left:8px;right:8px;bottom:132px;max-height:52vh;" : "left:92px;top:56px;width:310px;max-height:calc(100vh - 120px);"));
  layout();
  const head = el("div", "display:flex;gap:6px;padding:8px;border-bottom:1px solid " + LINE + ";align-items:center;");
  const tabs = {};
  for (const [id, label] of [["items", "🧰 Items"], ["item", "✏️ Selected"], ["settings", "⚙ Settings"]]) {
    const b = el("button", BTN + "flex:1;padding:0 6px;", label);
    b.dataset.tab = id;
    b.addEventListener("click", () => { view = id; render(); });
    tabs[id] = b;
    head.appendChild(b);
  }
  const close = el("button", BTN + "width:32px;padding:0;", "✕");
  close.setAttribute("aria-label", "Close toolbox");
  close.addEventListener("click", () => setOpen(false));
  head.appendChild(close);
  const body = el("div", "overflow-y:auto;padding:8px 10px 12px;flex:1;");
  root.append(head, body);
  container.appendChild(root);

  // ---- doc access ----------------------------------------------------------------------
  function toolbox() {
    const doc = editor.doc;
    return normalizeToolbox(doc.world.toolbox || emptyToolbox());
  }

  function commit(next) {
    editor.applyWorld("toolbox", next);
  }

  function selectedItem() {
    const sel = editor.selection();
    if (sel.length !== 1) return null;
    return itemForPart(toolbox(), sel[0]);
  }

  // ---- placing -------------------------------------------------------------------------
  function placeItem(kind, at) {
    const def = getToolboxItem(kind);
    if (!def) return null;
    const doc = editor.doc;
    if (doc.world.parts.length + 1 > editor.maxParts) {
      if (opts.toast) opts.toast("Part limit reached (" + editor.maxParts + ")");
      return null;
    }
    const p = at || (opts.getDropPoint ? opts.getDropPoint() : [0, 0, 0]);
    const fp = def.footprint;
    const id = "s" + doc.editor.nextPartNum++;
    const anchor = {
      id, shape: "box", size: fp.slice(),
      position: [Math.round(p[0]), r2(p[1] + fp[1] / 2), Math.round(p[2])],
      rotation: [0, 0, 0], color: def.color, material: "glass", transparency: 0.85,
      anchored: true, canCollide: false, behaviors: [],
    };
    const before = copy(doc.world.toolbox);
    const tb = toolbox();
    tb.items.push({ part: id, kind, config: defaultConfig(kind), refs: {} });
    const after = copy(tb);
    editor.stack.push({
      label: "Add " + def.label,
      do() {
        editor.insertPart(copy(anchor), editor.doc.world.parts.length);
        editor.writeWorld("toolbox", copy(after));
        editor.setSelection([id]);
      },
      undo() {
        editor.deletePart(id);
        editor.writeWorld("toolbox", copy(before));
        editor.setSelection([]);
      },
    });
    if (opts.audio) opts.audio.playSfx("pop", { volume: 0.6 });
    if (typeof opts.onPlaced === "function") opts.onPlaced(kind, id);
    view = "item";
    render();
    return id;
  }

  function setConfig(partId, key, value) {
    const tb = toolbox();
    const item = itemForPart(tb, partId);
    if (!item) return false;
    const def = getToolboxItem(item.kind);
    const field = def && def.fields.find((f) => f.key === key);
    if (!field) return false;
    const cfg = normalizeConfig(item.kind, item.config);
    cfg[key] = coerceField(field, value);
    item.config = cfg;
    commit(tb);
    return true;
  }

  function setRefs(partId, key, ids) {
    const tb = toolbox();
    const item = itemForPart(tb, partId);
    if (!item) return false;
    if (ids.length) item.refs[key] = ids.slice(); else delete item.refs[key];
    commit(tb);
    return true;
  }

  function setSetting(key, value) {
    const tb = toolbox();
    tb.settings[key] = !!value;
    commit(tb);
  }

  // A link may only point at the kinds it names (a dropper's tycoon must be a Tycoon).
  function linkAllowed(link, partId, selfId) {
    if (partId === selfId || partId === editor.spawnId) return false;
    if (!editor.partOf(partId)) return false;
    if (!link.kinds) return true;
    const it = itemForPart(toolbox(), partId);
    return !!it && link.kinds.includes(it.kind);
  }

  async function pickLink(item, link) {
    if (opts.toast) opts.toast("Tap the part to link (tap empty space to cancel)");
    const picked = await editor.beginPickPart();
    if (!picked) return;
    if (!linkAllowed(link, picked, item.part)) {
      if (opts.toast) opts.toast(link.kinds ? "That isn't a " + link.kinds.map((k) => getToolboxItem(k)?.label || k).join(" or ") : "Can't link that");
      if (opts.audio) opts.audio.playSfx("error", { volume: 0.5 });
      return;
    }
    const cur = (itemForPart(toolbox(), item.part).refs[link.key] || []).filter((x) => x !== picked);
    cur.push(picked);
    setRefs(item.part, link.key, cur.slice(-link.max));
    editor.setSelection([item.part]);
  }

  // ---- views ---------------------------------------------------------------------------
  function renderItems() {
    body.appendChild(el("div", "font-size:12px;color:" + MUTED + ";margin-bottom:6px;",
      "Tap an item to drop it in front of you. Move, turn and resize it like any part."));
    const defs = listToolboxItems();
    const cats = [...new Set(defs.map((d) => d.category))];
    cats.sort((a, b) => (TOOLBOX_CATEGORIES.indexOf(a) + 99) % 99 - (TOOLBOX_CATEGORIES.indexOf(b) + 99) % 99);
    for (const cat of cats) {
      body.appendChild(el("div", LABEL, cat.toUpperCase()));
      const grid = el("div", "display:grid;grid-template-columns:1fr 1fr;gap:6px;");
      for (const d of defs.filter((x) => x.category === cat)) {
        const b = el("button", BTN + "height:auto;min-height:56px;text-align:left;padding:6px 8px;display:flex;gap:8px;align-items:center;");
        b.dataset.kind = d.kind;
        b.title = d.blurb;
        b.append(el("span", "font-size:22px;", d.icon), el("span", "font-size:12px;line-height:1.2;", d.label));
        b.addEventListener("click", () => placeItem(d.kind));
        grid.appendChild(b);
      }
      body.appendChild(grid);
    }
  }

  function fieldControl(item, f) {
    const value = normalizeConfig(item.kind, item.config)[f.key];
    const wrap = el("div");
    wrap.appendChild(el("div", LABEL, f.label));
    let input;
    if (f.type === "enum") {
      input = el("select", FIELD + "width:100%;");
      for (const o of f.options) {
        const opt = el("option", "", o.label);
        opt.value = o.value;
        if (o.value === value) opt.selected = true;
        input.appendChild(opt);
      }
      input.addEventListener("change", () => setConfig(item.part, f.key, input.value));
      // arrows to flip through looks quickly — the kid wants to SEE all fifteen
      const row = el("div", "display:flex;gap:6px;");
      const step = (d) => {
        const i = f.options.findIndex((o) => o.value === input.value);
        const next = f.options[(i + d + f.options.length) % f.options.length];
        setConfig(item.part, f.key, next.value);
      };
      const prev = el("button", BTN + "width:34px;padding:0;", "◀");
      prev.addEventListener("click", () => step(-1));
      const nxt = el("button", BTN + "width:34px;padding:0;", "▶");
      nxt.addEventListener("click", () => step(1));
      row.append(prev, input, nxt);
      wrap.appendChild(row);
    } else if (f.type === "bool") {
      input = el("input");
      input.type = "checkbox";
      input.checked = !!value;
      input.addEventListener("change", () => setConfig(item.part, f.key, input.checked));
      const lab = el("label", "display:flex;gap:8px;align-items:center;font-size:13px;cursor:pointer;");
      lab.append(input, el("span", "", value ? "On" : "Off"));
      wrap.appendChild(lab);
    } else if (f.type === "color") {
      input = el("input", "width:100%;height:34px;border:none;background:none;padding:0;");
      input.type = "color";
      input.value = value;
      input.addEventListener("change", () => setConfig(item.part, f.key, input.value));
      wrap.appendChild(input);
    } else {
      input = el("input", FIELD + "width:100%;");
      input.type = f.type === "string" ? "text" : "number";
      if (f.type !== "string") {
        if (f.min !== undefined) input.min = String(f.min);
        if (f.max !== undefined) input.max = String(f.max);
        input.step = String(f.step || (f.type === "int" ? 1 : 0.1));
      } else input.maxLength = f.maxLength || 40;
      input.value = String(value);
      const commitField = () => {
        const v = f.type === "string" ? input.value : Number(input.value);
        if (String(v) !== String(value)) setConfig(item.part, f.key, v);
      };
      input.addEventListener("change", commitField);
      input.addEventListener("keydown", (e) => { if (e.key === "Enter") input.blur(); });
      wrap.appendChild(input);
    }
    input.dataset.field = f.key;
    if (f.help) wrap.appendChild(el("div", "font-size:11px;color:" + MUTED + ";margin-top:3px;", f.help));
    return wrap;
  }

  function linkControl(item, link) {
    const wrap = el("div");
    wrap.appendChild(el("div", LABEL, link.label + (link.max > 1 ? " (" + (item.refs[link.key] || []).length + ")" : "")));
    const ids = item.refs[link.key] || [];
    const list = el("div", "display:flex;flex-wrap:wrap;gap:4px;");
    for (const id of ids) {
      const it = itemForPart(toolbox(), id);
      const chip = el("span", "display:inline-flex;align-items:center;gap:4px;padding:3px 6px;border-radius:7px;background:" + PANEL2
        + ";font-size:12px;border:1px solid " + LINE + ";");
      const name = it ? (getToolboxItem(it.kind)?.icon || "🧰") + " " + id : "▦ " + id;
      const goto = el("button", "background:none;border:none;color:" + TEXT + ";cursor:pointer;font:inherit;padding:0;", name);
      goto.addEventListener("click", () => editor.setSelection([id]));
      const x = el("button", "background:none;border:none;color:" + MUTED + ";cursor:pointer;font:inherit;padding:0;", "✕");
      x.setAttribute("aria-label", "Unlink " + id);
      x.addEventListener("click", () => setRefs(item.part, link.key, ids.filter((q) => q !== id)));
      chip.append(goto, x);
      list.appendChild(chip);
    }
    wrap.appendChild(list);
    if (ids.length < link.max) {
      const add = el("button", BTN + "margin-top:4px;width:100%;", ids.length && link.max === 1 ? "Change…" : "🔗 Link a part…");
      add.dataset.link = link.key;
      add.addEventListener("click", () => pickLink(item, link));
      wrap.appendChild(add);
    } else if (link.max === 1) {
      const add = el("button", BTN + "margin-top:4px;width:100%;", "Change…");
      add.addEventListener("click", () => pickLink(item, link));
      wrap.appendChild(add);
    }
    if (link.help) wrap.appendChild(el("div", "font-size:11px;color:" + MUTED + ";margin-top:3px;", link.help));
    return wrap;
  }

  function renderItem() {
    const item = selectedItem();
    if (!item) {
      body.appendChild(el("div", "font-size:13px;color:" + MUTED + ";padding:8px 0;",
        "Select a toolbox item in your world (tap its see-through box) to change it."));
      return;
    }
    const def = getToolboxItem(item.kind);
    if (!def) {
      body.appendChild(el("div", "font-size:13px;", "This item (" + item.kind + ") comes from a newer Oof Studio."));
      return;
    }
    body.appendChild(el("div", "font-size:16px;font-weight:700;margin-bottom:2px;", def.icon + " " + def.label));
    body.appendChild(el("div", "font-size:12px;color:" + MUTED + ";", def.blurb));
    for (const f of def.fields) body.appendChild(fieldControl(item, f));
    for (const l of def.links) body.appendChild(linkControl(item, l));
    // who links TO this part (a button that builds it) — so the builder can see why a
    // part will start hidden
    const tb = toolbox();
    const by = tb.items.filter((it) => Object.values(it.refs).some((ids) => ids.includes(item.part)));
    if (by.length) {
      body.appendChild(el("div", LABEL, "LINKED FROM"));
      for (const it of by) {
        const b = el("button", BTN + "margin:2px 4px 0 0;", (getToolboxItem(it.kind)?.icon || "🧰") + " " + it.part);
        b.addEventListener("click", () => editor.setSelection([it.part]));
        body.appendChild(b);
      }
    }
    if (def.panelSection && opts.sections && typeof opts.sections[def.panelSection] === "function") {
      opts.sections[def.panelSection](body, { el, LABEL, MUTED, LINE, BTN });
    }
    const own = def.settings || [];
    if (own.length) {
      body.appendChild(el("div", LABEL, "PLACE SETTINGS FOR THIS ITEM"));
      renderToggles(own.map((s) => s.key));
    }
  }

  function renderToggles(keys) {
    const values = resolveToolboxSettings(toolbox().settings);
    for (const s of listToolboxSettings()) {
      if (keys && !keys.includes(s.key)) continue;
      const row = el("label", "display:flex;gap:10px;align-items:flex-start;padding:6px 0;cursor:pointer;border-bottom:1px solid " + LINE + ";");
      const cb = el("input", "margin-top:3px;width:18px;height:18px;flex:none;");
      cb.type = "checkbox";
      cb.checked = !!values[s.key];
      cb.dataset.setting = s.key;
      cb.addEventListener("change", () => setSetting(s.key, cb.checked));
      const txt = el("div");
      txt.append(el("div", "font-size:13px;", s.label));
      if (s.help) txt.append(el("div", "font-size:11px;color:" + MUTED + ";", s.help));
      row.append(cb, txt);
      body.appendChild(row);
    }
  }

  function renderSettings() {
    body.appendChild(el("div", "font-size:12px;color:" + MUTED + ";margin-bottom:6px;",
      "What players in THIS place are allowed to do. Saved with the place and shared with it."));
    renderToggles(null);
    // Items whose permissions are richer than on/off toggles (the CMD String Builder's
    // username allowlist) add their own block below the toggles (opts.sections).
    for (const fn of Object.values(opts.sections || {})) {
      if (typeof fn === "function") fn(body, { el, LABEL, MUTED, LINE, BTN });
    }
  }

  function render() {
    if (!open) return;
    for (const [id, b] of Object.entries(tabs)) {
      b.style.background = id === view ? ACCENT : PANEL2;
      b.style.color = id === view ? "#0c0e14" : TEXT;
    }
    const keepScroll = body.scrollTop;
    body.textContent = "";
    if (view === "items") renderItems();
    else if (view === "item") renderItem();
    else renderSettings();
    body.scrollTop = keepScroll;
  }

  function setOpen(on) {
    open = !!on;
    root.style.display = open ? "flex" : "none";
    render();
  }

  // Selecting a toolbox item opens its form; the panel follows the selection.
  let lastSel = "";
  function onEditorChange() {
    const sel = editor.selection().join(",");
    if (sel !== lastSel) {
      lastSel = sel;
      if (selectedItem()) { if (!open) setOpen(true); view = "item"; }
    }
    if (open && document.activeElement && body.contains(document.activeElement)
      && document.activeElement.tagName === "INPUT" && document.activeElement.type !== "checkbox") return;
    render();
  }
  const offs = [editor.onChange(onEditorChange), editor.stack.onChange(onEditorChange)];

  return {
    el: root,
    toggle: () => setOpen(!open),
    open: (v) => { if (v) view = v; setOpen(true); },
    close: () => setOpen(false),
    isOpen: () => open,
    setNarrow(v) { narrow = !!v; layout(); root.style.display = open ? "flex" : "none"; },
    setVisible(v) { root.style.display = v && open ? "flex" : "none"; },
    placeItem,
    refresh: () => render(),
    setConfig,
    setRefs,
    setSetting,
    dispose() {
      for (const off of offs) off();
      root.remove();
    },
  };
}
