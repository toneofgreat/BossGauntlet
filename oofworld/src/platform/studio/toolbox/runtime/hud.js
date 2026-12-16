// src/platform/studio/toolbox/runtime/hud.js — the toolbox's own HUD layer while a Place
// that uses toolbox items is running: the cash chip, the health bar (only when this place
// lets anything hurt a player), the "press E" offer button, and the action buttons for
// whatever you are right now (an animal, a driver, somebody holding a torch). Big touch
// targets, because the owner plays on a phone. One DOM subtree, removed on dispose.

const Z = 55; // above a Place's own layer (50), under the platform HUD (100)
const TOP = 104;

function el(tag, style, text) {
  const n = document.createElement(tag);
  if (style) n.setAttribute("style", style);
  if (text !== undefined) n.textContent = text;
  return n;
}

const CHIP = "height:34px;padding:0 12px;border-radius:9px;background:rgba(0,0,0,0.6);color:#fff;"
  + "font-weight:700;font-size:14px;display:flex;align-items:center;gap:6px;white-space:nowrap;";
const BTN = "min-width:64px;height:52px;padding:0 14px;border-radius:14px;border:2px solid rgba(255,255,255,0.25);"
  + "background:rgba(14,16,24,0.78);color:#fff;font-weight:800;font-size:15px;cursor:pointer;"
  + "font-family:inherit;pointer-events:auto;touch-action:manipulation;";

export function createHud(handlers) {
  const root = el("div", `position:fixed;inset:0;pointer-events:none;z-index:${Z};font-family:system-ui,sans-serif;`);
  root.id = "oof-tb-hud";
  const top = el("div", `position:fixed;top:${TOP}px;left:12px;display:flex;flex-direction:column;gap:6px;align-items:flex-start;`);
  const cash = el("div", CHIP + "color:#7dff8a;display:none;");
  cash.id = "oof-tb-cash";
  const hpWrap = el("div", CHIP + "display:none;gap:8px;");
  hpWrap.id = "oof-tb-hp";
  const hpBar = el("div", "width:110px;height:12px;border-radius:6px;background:rgba(255,255,255,0.18);overflow:hidden;");
  const hpFill = el("div", "height:100%;width:100%;background:#ff4f5e;transition:width .15s;");
  hpBar.appendChild(hpFill);
  const hpText = el("span", "font-size:12px;min-width:28px;");
  hpWrap.append(el("span", "", "❤"), hpBar, hpText);
  const tycoon = el("div", CHIP + "display:none;color:#ffd23f;pointer-events:auto;");
  const tycoonText = el("span");
  const leave = el("button", "margin-left:6px;height:26px;border-radius:7px;border:none;background:#3a3d44;color:#fff;"
    + "font-weight:700;font-size:12px;cursor:pointer;", "Leave");
  leave.addEventListener("click", () => handlers.onLeaveTycoon && handlers.onLeaveTycoon());
  tycoon.append(tycoonText, leave);
  top.append(cash, hpWrap, tycoon);

  // offers sit centre-bottom above the touch controls; actions right-middle
  const offer = el("button", BTN + "position:fixed;left:50%;transform:translateX(-50%);bottom:178px;display:none;"
    + "background:rgba(42,103,201,0.92);");
  offer.id = "oof-tb-offer";
  offer.addEventListener("click", () => handlers.onOffer && handlers.onOffer());
  const actions = el("div", "position:fixed;right:12px;top:42%;display:flex;flex-direction:column;gap:8px;align-items:flex-end;");
  actions.id = "oof-tb-actions";
  const flash = el("div", "position:fixed;inset:0;background:radial-gradient(ellipse at center, rgba(255,0,0,0) 40%, rgba(255,0,0,0.55));"
    + "opacity:0;transition:opacity .35s;");
  root.append(flash, top, offer, actions);
  document.body.appendChild(root);

  let actionKey = "";
  return {
    setCash(n) {
      if (n == null) { cash.style.display = "none"; return; }
      cash.style.display = "flex";
      cash.textContent = "💵 $" + Math.floor(n).toLocaleString("en-US");
    },
    setHp(hp, max) {
      if (hp == null) { hpWrap.style.display = "none"; return; }
      hpWrap.style.display = "flex";
      hpFill.style.width = Math.max(0, Math.min(100, (hp / max) * 100)) + "%";
      hpText.textContent = String(Math.max(0, Math.ceil(hp)));
    },
    setTycoon(text) {
      tycoon.style.display = text ? "flex" : "none";
      tycoonText.textContent = text || "";
    },
    setOffer(label) {
      if (!label) { offer.style.display = "none"; return; }
      offer.style.display = "block";
      const t = "E · " + label;
      if (offer.textContent !== t) offer.textContent = t;
    },
    // [{ id, label, key }] — rebuilt only when the set changes
    setActions(list) {
      const key = list.map((a) => a.id + a.label).join("|");
      if (key === actionKey) return;
      actionKey = key;
      actions.textContent = "";
      for (const a of list) {
        const b = el("button", BTN, (a.key ? a.key + " · " : "") + a.label);
        b.dataset.action = a.id;
        b.addEventListener("click", () => handlers.onAction && handlers.onAction(a.id));
        actions.appendChild(b);
      }
    },
    hurt() {
      flash.style.transition = "none";
      flash.style.opacity = "1";
      // the fade back is a CSS transition on the next style flush, not a timer
      void flash.offsetWidth;
      flash.style.transition = "opacity .6s";
      flash.style.opacity = "0";
    },
    dispose() { root.remove(); },
  };
}
