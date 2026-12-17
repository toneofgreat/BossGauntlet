// src/games/doom/scripts/ui.js — the Place's DOM: the level bar and level-select panel,
// touch buttons (Grab / Reflect — input.setActionButtons is not on ctx), hazard warning
// banners, the boss bar with hearts and his speech bubble, the warp flash, and the big
// reward popup. One subtree (#doom-ui), removed on dispose. No timers: every fade is
// driven by tick(dt) on the sim clock (validate 04:V6).

import { LEVELS, ITEMS, BADGES, BOSS } from "./config.js";

const Z = 50;
const HUD_STRIP_PX = 56;

function el(tag, style, text, id) {
  const n = document.createElement(tag);
  if (style) n.setAttribute("style", style);
  if (text !== undefined && text !== null) n.textContent = text;
  if (id) n.id = id;
  return n;
}

const BTN = "border:none;border-radius:10px;background:rgba(0,0,0,0.6);color:#fff;font:700 14px system-ui,sans-serif;"
  + "padding:0 14px;height:44px;cursor:pointer;pointer-events:auto;";

export function createUI(hooks) {
  const root = el("div", `position:fixed;inset:0;pointer-events:none;z-index:${Z};font-family:system-ui,sans-serif;`, null, "doom-ui");

  // ---- top bar ----------------------------------------------------------------------------
  const bar = el("div", `position:fixed;top:${HUD_STRIP_PX}px;left:50%;transform:translateX(-50%);display:flex;gap:8px;align-items:center;`);
  const pill = el("div", "height:44px;line-height:44px;padding:0 14px;border-radius:10px;background:rgba(0,0,0,0.6);color:#fff;font-weight:700;font-size:14px;white-space:nowrap;max-width:62vw;overflow:hidden;text-overflow:ellipsis;", "", "doom-pill");
  const levelsBtn = el("button", BTN, "🗺️ Levels", "doom-levels-btn");
  const campBtn = el("button", BTN, "🏕️ Base Camp", "doom-camp-btn");
  bar.append(pill, levelsBtn, campBtn);
  levelsBtn.addEventListener("click", () => togglePanel());
  campBtn.addEventListener("click", () => hooks.home());

  // ---- level select ---------------------------------------------------------------------
  const panel = el("div", "position:fixed;top:110px;left:50%;transform:translateX(-50%);width:min(560px,94vw);max-height:72vh;overflow-y:auto;"
    + "-webkit-overflow-scrolling:touch;background:rgba(14,10,20,0.95);border-radius:14px;padding:10px;display:none;pointer-events:auto;"
    + "box-shadow:0 10px 40px rgba(0,0,0,0.5);", null, "doom-panel");
  const title = el("div", "text-align:center;color:#ffb347;font-weight:900;font-size:18px;margin:4px 0 10px;letter-spacing:0.5px;", "🌋 OOF'S MOUNTAINS OF DOOM");
  const list = el("div", "display:flex;flex-direction:column;gap:8px;");
  const close = el("button", BTN + "width:100%;margin-top:10px;background:#2a2a36;", "Close");
  close.addEventListener("click", () => togglePanel(false));
  panel.append(title, list, close);

  const cards = LEVELS.map((lv) => {
    const card = el("div", "display:flex;gap:10px;align-items:center;padding:10px;border-radius:10px;background:#1e1a28;cursor:pointer;");
    card.className = "doom-card";
    card.dataset.n = String(lv.n);
    const ic = el("div", `width:52px;height:52px;flex:none;border-radius:10px;display:flex;align-items:center;justify-content:center;font-size:30px;background:${lv.color}33;border:2px solid ${lv.color};`, lv.icon);
    const mid = el("div", "flex:1;min-width:0;");
    const nm = el("div", "color:#fff;font-weight:800;font-size:15px;", `${lv.n}. ${lv.name}`);
    const bl = el("div", "color:#b9b3c9;font-size:12px;margin-top:2px;", lv.blurb);
    const st = el("div", "color:#ffd54a;font-size:12px;margin-top:4px;font-weight:700;");
    mid.append(nm, bl, st);
    card.append(ic, mid);
    card.addEventListener("click", () => {
      if (card.dataset.locked === "1") { hooks.locked(lv.n); return; }
      togglePanel(false);
      hooks.enter(lv.n);
    });
    list.append(card);
    return { lv, card, st, nm };
  });

  // ---- touch buttons --------------------------------------------------------------------
  const actBtn = el("button", "position:fixed;right:18px;bottom:250px;width:76px;height:76px;border-radius:50%;border:3px solid #fff;"
    + "background:rgba(60,160,60,0.8);color:#fff;font:800 13px system-ui,sans-serif;display:none;pointer-events:auto;", "", "doom-act-btn");
  actBtn.addEventListener("pointerdown", (e) => { e.preventDefault(); hooks.action(); });

  // ---- warning banner -------------------------------------------------------------------
  const banner = el("div", "position:fixed;top:34%;left:50%;transform:translate(-50%,-50%);font:900 34px system-ui,sans-serif;color:#fff;"
    + "text-shadow:0 3px 0 #000,0 0 22px rgba(255,60,40,0.9);opacity:0;white-space:nowrap;", "", "doom-banner");
  let bannerT = 0;

  // ---- boss bar + speech ----------------------------------------------------------------
  const bossBox = el("div", "position:fixed;top:112px;left:50%;transform:translateX(-50%);width:min(460px,90vw);display:none;text-align:center;", null, "doom-boss");
  const bossName = el("div", "color:#bff4ff;font:900 18px system-ui,sans-serif;text-shadow:0 2px 0 #000;", BOSS.NAME.toUpperCase());
  const bossTrack = el("div", "height:14px;border-radius:7px;background:#20202a;border:2px solid #fff;overflow:hidden;margin-top:4px;");
  const bossFill = el("div", "height:100%;width:100%;background:linear-gradient(90deg,#59e1ff,#ffffff);transition:width 0.25s;");
  bossTrack.append(bossFill);
  const bossInfo = el("div", "color:#fff;font:700 13px system-ui,sans-serif;margin-top:4px;text-shadow:0 1px 0 #000;");
  const hearts = el("div", "font-size:22px;margin-top:2px;", "", "doom-hearts");
  bossBox.append(bossName, bossTrack, bossInfo, hearts);
  const bubble = el("div", "position:fixed;top:200px;left:50%;transform:translateX(-50%);max-width:min(520px,90vw);padding:10px 16px;border-radius:14px;"
    + "background:#fff;color:#111;font:700 16px 'Comic Sans MS','Comic Sans',system-ui,sans-serif;box-shadow:0 4px 0 #000;display:none;text-align:center;", "", "doom-bubble");
  let lines = [];
  let lineT = 0;

  // ---- warp flash -------------------------------------------------------------------------
  const flash = el("div", "position:fixed;inset:0;background:radial-gradient(circle,#ffffff 0%,#b47cff 40%,#05000f 100%);opacity:0;");
  let flashT = 0;

  // ---- reward popup -----------------------------------------------------------------------
  const pop = el("div", "position:fixed;inset:0;display:none;align-items:center;justify-content:center;background:rgba(0,0,0,0.55);pointer-events:auto;", null, "doom-reward");
  const card = el("div", "width:min(440px,92vw);padding:22px;border-radius:18px;text-align:center;color:#fff;"
    + "background:linear-gradient(160deg,#ff7a18,#af002d 60%,#319197);box-shadow:0 18px 60px rgba(0,0,0,0.6);");
  const popTitle = el("div", "font:900 28px system-ui,sans-serif;text-shadow:0 3px 0 rgba(0,0,0,0.4);");
  const popIcon = el("div", "font-size:84px;margin:10px 0;filter:drop-shadow(0 6px 0 rgba(0,0,0,0.3));");
  const popItem = el("div", "font:800 20px system-ui,sans-serif;");
  const popSub = el("div", "font:600 14px system-ui,sans-serif;opacity:0.92;margin-top:8px;line-height:1.4;");
  const popBtns = el("div", "display:flex;gap:10px;justify-content:center;margin-top:16px;");
  const popCamp = el("button", BTN + "background:#fff;color:#a0002a;", "🏕️ Base Camp", "doom-reward-camp");
  const popNext = el("button", BTN + "background:#ffd54a;color:#3a2000;", "Next mountain ▶", "doom-reward-next");
  const popStay = el("button", BTN, "Stay", "doom-reward-close");
  popBtns.append(popCamp, popNext, popStay);
  card.append(popTitle, popIcon, popItem, popSub, popBtns);
  pop.append(card);
  let popLevel = 0;
  popCamp.addEventListener("click", () => { closeReward(); hooks.home(); });
  popNext.addEventListener("click", () => { closeReward(); hooks.enter(popLevel + 1); });
  popStay.addEventListener("click", () => closeReward());

  root.append(bar, panel, actBtn, banner, bossBox, bubble, flash, pop);
  document.body.appendChild(root);

  let panelOpen = false;
  function togglePanel(on) {
    panelOpen = on === undefined ? !panelOpen : !!on;
    panel.style.display = panelOpen ? "block" : "none";
    if (panelOpen) hooks.refresh();
  }
  function closeReward() { pop.style.display = "none"; }

  return {
    isPanelOpen: () => panelOpen,
    isRewardOpen: () => pop.style.display !== "none",
    openPanel: () => togglePanel(true),
    closePanel: () => togglePanel(false),
    closeReward,

    // state: { level (0 = camp), cp, cps, beaten[6], best[6] }
    refresh(s) {
      const lv = s.level ? LEVELS[s.level - 1] : null;
      pill.textContent = lv ? `${lv.icon} ${lv.n}. ${lv.short} — 🚩 ${s.cp}/${s.cps}` : "🏕️ Base Camp — pick a mountain";
      campBtn.style.display = lv ? "" : "none";
      for (const c of cards) {
        const n = c.lv.n;
        const locked = n > 1 && !s.beaten[n - 2];
        c.card.dataset.locked = locked ? "1" : "0";
        c.card.style.opacity = locked ? "0.5" : "1";
        const badge = BADGES[n - 1];
        const item = ITEMS[badge.grants];
        c.st.textContent = locked ? `🔒 Beat level ${n - 1} to unlock`
          : s.beaten[n - 1] ? `✅ Beaten — ${item.icon} ${item.name}` : `🎁 Reward: ${item.icon} ${item.name}${s.best[n - 1] ? ` — best 🚩 ${s.best[n - 1]}` : ""}`;
        c.card.style.background = s.level === n ? "#2c2540" : "#1e1a28";
      }
    },

    action(label, color) {
      if (!label) { actBtn.style.display = "none"; return; }
      actBtn.style.display = "block";
      actBtn.textContent = label;
      actBtn.style.background = color || "rgba(60,160,60,0.8)";
    },

    warn(text) { banner.textContent = text; bannerT = 1.4; },

    boss(st) {
      if (!st) { bossBox.style.display = "none"; return; }
      bossBox.style.display = "block";
      bossFill.style.width = `${Math.max(0, (st.stamina / st.max) * 100)}%`;
      bossInfo.textContent = `Phase ${st.phase}/3 — ${st.phaseName} · dodge to tire him out · E reflects snowballs`;
      hearts.textContent = "❤️".repeat(Math.max(0, st.hearts)) + "🖤".repeat(Math.max(0, BOSS.HEARTS - st.hearts));
    },

    say(list) { lines = lines.concat(list); if (!lineT) lineT = 0.001; },

    flash() { flashT = 0.7; },

    reward(o) {
      // o: { n, item: {name, icon} | null, granted, missing, had, oofbux, first }
      popLevel = o.n;
      const lv = LEVELS[o.n - 1];
      popTitle.textContent = `🏆 ${lv.name.toUpperCase()} BEATEN!`;
      popIcon.textContent = o.item ? o.item.icon : "🏆";
      popItem.textContent = o.item ? `You got the ${o.item.name}!` : "Summit reached!";
      const bits = [];
      if (o.first && o.oofbux) bits.push(`+${o.oofbux} Oofbux`);
      if (o.first) bits.push("Badge earned");
      if (o.missing) bits.push("(the item arrives with the next Catalog update — it is saved to you already)");
      else if (o.item && o.had) bits.push("You already own this one. Show-off.");
      else if (o.item) bits.push("Wear it from the Catalog!");
      if (o.n < 6) bits.push(`Level ${o.n + 1} is unlocked!`);
      else bits.push("You beat EVERY mountain. Unbelievable.");
      popSub.textContent = bits.join(" · ");
      popNext.style.display = o.n < 6 ? "" : "none";
      pop.style.display = "flex";
    },

    tick(dt) {
      if (bannerT > 0) {
        bannerT -= dt;
        banner.style.opacity = String(Math.min(1, bannerT * 3) * (0.75 + 0.25 * Math.sin(bannerT * 30)));
      } else banner.style.opacity = "0";
      if (flashT > 0) { flashT -= dt; flash.style.opacity = String(Math.max(0, flashT / 0.7)); } else flash.style.opacity = "0";
      if (lineT > 0) {
        if (!bubble.dataset.on && lines.length) { bubble.textContent = lines[0]; bubble.style.display = "block"; bubble.dataset.on = "1"; lineT = 3.0; }
        lineT -= dt;
        if (lineT <= 0) {
          lines.shift();
          bubble.dataset.on = "";
          if (lines.length) lineT = 0.001; else { bubble.style.display = "none"; lineT = 0; }
        }
      }
    },

    dispose() { if (root.parentNode) root.parentNode.removeChild(root); },
  };
}
