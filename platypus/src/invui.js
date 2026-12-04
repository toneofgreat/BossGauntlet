// invui.js - the INVENTORY (ARENA.md A1, A4.6, A13.1, A13.8): the main-screen side buttons (🎒 Inventory after Level 1,
// ⚔ Arena after Level 2) with NEW dots and a pop-in, the reward toasts after a level win, and the inventory screen
// itself: slot tabs + item cards (owned / equipped / NEW / locked), the 3D wardrobe preview pane (main.js renders the
// player's own platypus into #invPrev's rectangle; in the arena the preview is the world itself), the custom shirt
// editor, the Moves tab (the 4 arena move slots) and the ⚙ Settings tab (also opened from the arena).
// A DOM module installed like saveui.js: installInvUI(ui, deps). Its CSS is in index.html ("INVENTORY").
// Game modules never touch the DOM; this one never touches three.js.
//
// deps: { progress, data (cosmetics-data.js), moves (arena-moves.js | null), tf (textfilter.js | null),
//         getCos() -> the cosmetics instance | null (icons, the shirt print), name() -> the PLATYPUS name,
//         arenaOn() -> bool (arena-config ARENA_ON), click(),
//         onOpen(open, where)   main.js: wardrobe mode on / off ("menu" | "arena"),
//         onEquip(slot, id)     main.js: re-dress the player, the preview cheers,
//         onTurn(dx)            drag on the preview turns the platypus,
//         onArena()             the ⚔ Arena button, nameOf(pid) -> string (settings' muted list) }
// returns inv: { open(tab, where), close(), isOpen, tab, where, refresh(), rewards(list), previewRect(), state(),
//                sideButtons: { inv, arena } }

const TABS = [
  { id: "hat", label: "Hats", ico: "🎩" }, { id: "hair", label: "Hair", ico: "🌿" }, { id: "shirt", label: "Shirts", ico: "👕" },
  { id: "skin", label: "Body", ico: "🦆" }, { id: "feet", label: "Feet", ico: "🩴" }, { id: "aura", label: "Aura", ico: "✨" },
  { id: "held", label: "Wig", ico: "🪃" }, { id: "moves", label: "Moves", ico: "⚡" }, { id: "settings", label: "", ico: "⚙", aria: "Settings" },
];
const SLOT_ICO = { hat: "🎩", hair: "🌿", shirt: "👕", skin: "🦆", feet: "🩴", aura: "✨", held: "🪃" };
// A13.8: the settings bits (cos.set)
const SETTINGS = [
  { bit: 1, label: "Jumpscares", on: "The ARENA BOSS can give you a cartoon BOO! (once a minute at most).", inv: false },
  { bit: 2, label: "Hide bad words on shirts", on: "Rude words on other players' shirts show as ★★★.", inv: false },
  { bit: 4, label: "Chat", on: "See and send chat messages in the Arena.", inv: true },
  { bit: 8, label: "Reduce flashes", on: "No flashing lights, no screen shake.", inv: false },
];

export function installInvUI(ui, deps) {
  const { progress, data } = deps;
  const P = progress;
  const click = () => { try { if (deps.click) deps.click(); } catch (e) { /* ignore */ } };
  const $ = (id) => document.getElementById(id);
  const mk = (parent, tag, attrs, html) => {
    const d = document.createElement(tag);
    if (attrs) for (const k in attrs) { if (k === "cls") d.className = attrs[k]; else d.setAttribute(k, attrs[k]); }
    if (html !== undefined) d.innerHTML = html;
    if (parent) parent.appendChild(d);
    return d;
  };
  const ENT = { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ENT[c]);
  const ITEMS = (data && data.ITEMS) || [];
  const itemById = (id) => (data && data.itemById ? data.itemById(id) : null);
  const tf = () => deps.tf || null;

  // ================================================================ main-screen side buttons (A13.1)
  const start = $("start");
  const side = mk(start, "div", { id: "sideRow" });
  const invBtn = mk(side, "button", { id: "invBtn", cls: "mbtn side", type: "button", "aria-label": "Inventory" },
    '<span class="ico" aria-hidden="true">🎒</span><span class="lab">Inventory</span><i class="dot" aria-hidden="true"></i>');
  const arenaBtn = mk(side, "button", { id: "arenaBtn", cls: "mbtn side", type: "button", "aria-label": "Arena" },
    '<span class="ico" aria-hidden="true">⚔</span><span class="lab">Arena</span><i class="dot" aria-hidden="true"></i>');
  let invShown = null, arenaShown = null;
  const popIn = (b) => { b.classList.remove("pop"); void b.offsetWidth; b.classList.add("pop"); };
  // hold: a button introduced by a reward toast appears when its toast does (B2), not before
  let holdInv = false, holdArena = false;
  function refreshButtons() {
    const invOn = P.inv.isOpen() && !holdInv;
    const arenaOn = P.arena.isOpen() && (!deps.arenaOn || deps.arenaOn()) && !holdArena;
    if (invOn !== invShown) { if (invOn && invShown === false) popIn(invBtn); invShown = invOn; invBtn.hidden = !invOn; }
    if (arenaOn !== arenaShown) { if (arenaOn && arenaShown === false) popIn(arenaBtn); arenaShown = arenaOn; arenaBtn.hidden = !arenaOn; }
    invBtn.classList.toggle("new", invOn && (!P.inv.uiBit(1) || P.inv.anyNew()));
    arenaBtn.classList.toggle("new", arenaOn && !P.inv.uiBit(2));
    side.classList.toggle("empty", !invOn && !arenaOn);
  }
  invBtn.addEventListener("click", (e) => { e.stopPropagation(); click(); open(null, "menu"); });
  arenaBtn.addEventListener("click", (e) => { e.stopPropagation(); click(); if (deps.onArena) deps.onArena(); });

  // ================================================================ reward toasts (A1, B2)
  const toastBox = mk(document.body, "div", { id: "invToast", "aria-live": "polite" });
  const queue = [];
  let toastOn = false;
  // list: [{ text, item?: id, kind?: "inv" | "arena" }]; shown one after another, 2.8 s each
  function rewards(list, delay) {
    if (!list || !list.length) return;
    for (const r of list) { if (r.kind === "inv") holdInv = true; if (r.kind === "arena") holdArena = true; queue.push(r); }
    refreshButtons();
    setTimeout(nextToast, Math.max(0, (delay || 0) * 1000));
  }
  function nextToast() {
    if (toastOn) return;
    const r = queue.shift();
    if (!r) return;
    toastOn = true;
    if (r.kind === "inv") holdInv = false;
    if (r.kind === "arena") holdArena = false;
    refreshButtons();
    const t = mk(toastBox, "div", { cls: "itoast" });
    const ic = mk(t, "span", { cls: "ic" });
    if (r.item) ic.appendChild(iconFor(r.item, 40)); else ic.textContent = r.kind === "arena" ? "⚔" : "🎒";
    mk(t, "span", { cls: "tx" }, esc(r.text));
    const pulse = r.kind === "arena" ? arenaBtn : invBtn;
    if (!pulse.hidden) { pulse.classList.remove("pulse"); void pulse.offsetWidth; pulse.classList.add("pulse"); }
    requestAnimationFrame(() => t.classList.add("on"));
    setTimeout(() => { t.classList.remove("on"); setTimeout(() => { t.remove(); toastOn = false; nextToast(); }, 300); }, 2800);
  }

  // ================================================================ icons
  // cos.icon(id) is a cached canvas shared by everyone: copy it, never move it
  function iconFor(id, px) {
    const c = document.createElement("canvas");
    c.width = c.height = px; c.className = "icv";
    const g = c.getContext("2d");
    const cos = deps.getCos ? deps.getCos() : null;
    let src = null;
    if (cos && cos.icon) { try { src = cos.icon(id, 96); } catch (e) { src = null; } }
    if (src && g) { g.drawImage(src, 0, 0, px, px); return c; }
    const it = itemById(id);
    if (g) {
      const col = it && typeof it.color === "number" ? "#" + ("00000" + it.color.toString(16)).slice(-6) : "#bbb";
      g.fillStyle = col; g.beginPath(); g.arc(px / 2, px / 2, px * 0.44, 0, Math.PI * 2); g.fill();
      g.font = Math.round(px * 0.5) + "px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText(SLOT_ICO[it ? it.slot : "hat"] || "?", px / 2, px / 2 + px * 0.03);
    }
    return c;
  }

  // ================================================================ the inventory screen (A4.6)
  const scr = mk(document.body, "div", { id: "invScr", role: "dialog", "aria-modal": "true", "aria-label": "Inventory" });
  scr.innerHTML =
    '<div id="invPrev" aria-hidden="true"><div class="phint">drag to turn</div></div>' +
    '<div id="invPanel">' +
    '  <div class="ihead"><h2>INVENTORY</h2><button id="invClose" type="button" aria-label="Close">✕</button></div>' +
    '  <div id="invTabs" role="tablist"></div>' +
    '  <div id="invBody">' +
    '    <div id="invBanner"></div><div id="invTip"></div>' +
    '    <div id="invGrid" role="tabpanel"></div>' +
    '    <div id="invInfo" aria-live="polite"></div>' +
    '    <div id="invShirt">' +
    '      <canvas id="invShirtCv" width="256" height="128" aria-hidden="true"></canvas>' +
    '      <label for="invShirtIn">Your shirt text</label>' +
    '      <input id="invShirtIn" type="text" maxlength="40" autocomplete="off" spellcheck="false" placeholder="Type anything!">' +
    '      <div id="invSw" role="radiogroup" aria-label="Shirt colour"></div>' +
    '      <div id="invShirtMsg" aria-live="polite"></div>' +
    '      <button id="invShirtGo" class="pri" type="button">Put it on</button>' +
    '    </div>' +
    '    <div id="invMoves"></div>' +
    '    <div id="invSet"></div>' +
    '  </div>' +
    '</div>';
  const prev = $("invPrev"), tabsEl = $("invTabs"), grid = $("invGrid"), info = $("invInfo"), banner = $("invBanner"), tipEl = $("invTip");
  const shirtBox = $("invShirt"), shirtIn = $("invShirtIn"), shirtCv = $("invShirtCv"), sw = $("invSw"), shirtMsg = $("invShirtMsg"), shirtGo = $("invShirtGo");
  const movesBox = $("invMoves"), setBox = $("invSet"), body = $("invBody");
  const tabBtns = [];
  for (const T of TABS) {
    const b = mk(tabsEl, "button", { cls: "itab", type: "button", role: "tab", "data-tab": T.id, "aria-label": T.aria || T.label },
      '<span class="ti" aria-hidden="true">' + T.ico + "</span>" + (T.label ? '<span class="tl">' + T.label + "</span>" : "") + '<i class="dot" aria-hidden="true"></i>');
    b.addEventListener("click", () => { click(); showTab(T.id, true); });
    tabBtns.push(b);
  }
  const colors = (data && data.SHIRT_COLORS) || ["#ffffff", "#ff5d73", "#ffd23f", "#3ec1d3", "#7bd389", "#9b5de5"];
  const swBtns = colors.map((c, i) => {
    const b = mk(sw, "button", { cls: "sw", type: "button", role: "radio", "aria-label": "Colour " + (i + 1), "data-c": i });
    b.style.background = c;
    b.addEventListener("click", () => { click(); shirtC = i; paintSwatches(); drawShirt(); });
    return b;
  });

  let isOpen = false, where = "menu", tab = "hat", shirtC = 0, focusBack = null, seenTimer = 0, picked = "";
  const cosDoc = () => P.cos.get();
  const owned = () => P.inv.owned();

  function open(t, w) {
    if (isOpen) { if (t) showTab(t, true); return; }
    isOpen = true;
    where = w === "arena" ? "arena" : "menu";
    focusBack = document.activeElement;
    scr.classList.toggle("inarena", where === "arena");
    scr.classList.add("on");
    document.body.classList.add("invopen");
    if (where === "menu") document.body.classList.add("invmenu");
    const first = !P.inv.uiBit(1);
    P.inv.setUiBit(1);
    if (first) {
      tipEl.textContent = P.isBeaten(2) ? "Tap something you earned to wear it. Everyone in the ARENA can see what you wear!"
        : "Tap something you earned to wear it. Everyone can see what you wear in the levels!";
      tipEl.classList.add("on");
    } else tipEl.classList.remove("on");
    shirtC = cosDoc().txc | 0;
    shirtIn.value = cosDoc().tx || "";
    if (deps.onOpen) { try { deps.onOpen(true, where); } catch (e) { console.error(e); } }
    // the first tab with something NEW, else the first tab with something owned, else Hats
    let pick = t || null;
    if (!pick) for (const T of TABS) if (T.id.length && slotNew(T.id)) { pick = T.id; break; }
    if (!pick) for (const T of TABS) if (ownedIn(T.id)) { pick = T.id; break; }
    showTab(pick || "hat", false);
    refreshButtons();
    setTimeout(() => { if (isOpen) focusFirstCard(); }, 40);
  }
  function close() {
    if (!isOpen) return;
    isOpen = false;
    clearTimeout(seenTimer);
    scr.classList.remove("on", "inarena");
    document.body.classList.remove("invopen", "invmenu");
    if (deps.onOpen) { try { deps.onOpen(false, where); } catch (e) { console.error(e); } }
    refreshButtons();
    try { if (focusBack && focusBack.focus && document.contains(focusBack)) focusBack.focus(); } catch (e) { /* ignore */ }
    focusBack = null;
  }
  $("invClose").addEventListener("click", () => { click(); close(); });

  const slotItems = (slot) => ITEMS.filter((x) => x.slot === slot);
  const slotNew = (slot) => slotItems(slot).some((x) => P.inv.isNew(x.id));
  const ownedIn = (slot) => { const o = owned(); return slotItems(slot).some((x) => o.has(x.id)); };

  function showTab(t, focus) {
    tab = t;
    for (const b of tabBtns) {
      const on = b.dataset.tab === t;
      b.classList.toggle("on", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
      b.classList.toggle("new", b.dataset.tab.length > 0 && SLOT_ICO[b.dataset.tab] !== undefined && slotNew(b.dataset.tab));
    }
    const isSlot = !!SLOT_ICO[t];
    grid.hidden = !isSlot; info.hidden = !isSlot;
    movesBox.hidden = t !== "moves"; setBox.hidden = t !== "settings";
    banner.textContent = "";
    banner.classList.remove("on");
    if (isSlot) {
      if (!ITEMS.some((x) => owned().has(x.id))) { banner.textContent = "Beat Level 2 to get your first hat!"; banner.classList.add("on"); }
      paintGrid();
    } else shirtBox.classList.remove("on");
    if (t === "moves") paintMoves();
    if (t === "settings") paintSettings();
    body.scrollTop = 0;
    scheduleSeen();
    if (focus) setTimeout(() => { if (!isOpen) return; if (isSlot) focusFirstCard(); else { const b = tabBtns.find((x) => x.dataset.tab === t); if (b) b.focus(); } }, 20);
  }
  // NEW dots: a card counts as seen after it has been on screen for 1 s
  function scheduleSeen() {
    clearTimeout(seenTimer);
    seenTimer = setTimeout(() => {
      if (!isOpen || !SLOT_ICO[tab]) return;
      const br = body.getBoundingClientRect();
      let any = false;
      for (const c of grid.querySelectorAll(".icard.isnew")) {
        const r = c.getBoundingClientRect();
        if (r.bottom > br.top + 10 && r.top < br.bottom - 10 && r.width > 0) { P.inv.seen(c.dataset.id); c.classList.remove("isnew"); any = true; }
      }
      if (any) { for (const b of tabBtns) if (SLOT_ICO[b.dataset.tab]) b.classList.toggle("new", slotNew(b.dataset.tab)); refreshButtons(); }
    }, 1000);
  }
  body.addEventListener("scroll", () => { if (isOpen) scheduleSeen(); }, { passive: true });

  function paintGrid() {
    const o = owned(), eq = cosDoc().eq;
    grid.innerHTML = "";
    for (const it of slotItems(tab)) {
      const has = o.has(it.id), on = has && eq[it.slot] === it.id, nw = has && P.inv.isNew(it.id);
      const b = mk(grid, "button", { cls: "icard" + (has ? "" : " locked") + (on ? " on" : "") + (nw ? " isnew" : ""), type: "button", "data-id": it.id,
        "aria-pressed": on ? "true" : "false",
        "aria-label": it.name + (has ? (on ? ", wearing it. Tap to take it off" : ", tap to wear it") : ", locked: " + (it.hint || "")) });
      b.appendChild(iconFor(it.id, 56));
      mk(b, "span", { cls: "nm" }, esc(it.name));
      if (!has) mk(b, "span", { cls: "lk" }, '<i aria-hidden="true">🔒</i>' + esc(it.hint || ""));
      mk(b, "i", { cls: "ck", "aria-hidden": "true" }, "✓");
      mk(b, "i", { cls: "dot", "aria-hidden": "true" });
      b.addEventListener("click", () => tapCard(it, b));
      b.addEventListener("focus", () => showInfo(it));
      b.addEventListener("mouseenter", () => showInfo(it));
    }
    const cur = itemById(eq[tab]);
    showInfo(cur && o.has(cur.id) ? cur : null);
    shirtBox.classList.toggle("on", tab === "shirt" && (picked === "custom" || eq.shirt === "custom") && o.has("custom"));
    if (shirtBox.classList.contains("on")) { paintSwatches(); checkLive(); }
  }
  function showInfo(it) {
    if (!it) { info.innerHTML = '<span class="soft">' + (tab === "held" ? "The wig sits on your head. In the Arena you can THROW it!" : "Tap something you earned to wear it.") + "</span>"; return; }
    const has = owned().has(it.id);
    let d = it.desc || "";
    if (it.id === "shotgun" && data && data.shotgunLines) d = data.shotgunLines(deps.name ? deps.name() : "").join(" ");
    info.innerHTML = "<b>" + esc(it.name) + "</b> " + (has ? '<span class="soft">' + esc(d) + "</span>" : '<span class="lock">🔒 ' + esc(it.hint || "") + "</span>");
  }
  function tapCard(it, b) {
    const o = owned();
    picked = it.id;
    if (!o.has(it.id)) {
      b.classList.remove("nope"); void b.offsetWidth; b.classList.add("nope");
      showInfo(it);
      if (deps.onLocked) deps.onLocked();
      return;
    }
    click();
    const eq = cosDoc().eq;
    const off = eq[it.slot] === it.id;
    // the custom shirt: the first tap opens the editor; it goes on with "Put it on" (or at once when it has text)
    if (it.id === "custom" && !off && !cosDoc().tx) { paintGrid(); setTimeout(() => { try { shirtIn.focus(); } catch (e) { /* ignore */ } }, 30); return; }
    P.cos.setEq(it.slot, off ? "" : it.id);
    P.inv.seen(it.id);
    if (deps.onEquip) { try { deps.onEquip(it.slot, off ? "" : it.id); } catch (e) { console.error(e); } }
    paintGrid();
    const nb = grid.querySelector('[data-id="' + it.id + '"]');
    if (nb) nb.focus();
    refreshButtons();
  }
  function focusFirstCard() {
    const b = grid.querySelector(".icard.on") || grid.querySelector(".icard:not(.locked)") || grid.querySelector(".icard");
    if (b && !grid.hidden) b.focus(); else { const t = tabBtns.find((x) => x.classList.contains("on")); if (t) t.focus(); }
  }

  // ---------------------------------------------------------------- the custom shirt editor
  function paintSwatches() { swBtns.forEach((b, i) => { b.classList.toggle("on", i === shirtC); b.setAttribute("aria-checked", i === shirtC ? "true" : "false"); }); }
  function shirtHint(reason) {
    const T = tf();
    if (T && T.filterHint) { const h = T.filterHint(reason, "shirt"); if (h) return h; }
    return reason === "hate" ? "That word isn't allowed on shirts." : reason === "personal" ? "No phone numbers, emails or addresses on shirts — keep yourself safe!"
      : reason === "long" ? "That's too long! 40 letters at most." : "Type something!";
  }
  function checkShirt(v) {
    const T = tf();
    if (T && T.checkShirt) return T.checkShirt(v);
    const t = String(v || "").replace(/\s+/g, " ").trim();
    return t ? (t.length > 40 ? { ok: false, reason: "long" } : { ok: true, text: t }) : { ok: false, reason: "empty" };
  }
  function checkLive() {
    const c = checkShirt(shirtIn.value);
    shirtGo.disabled = !c.ok;
    shirtMsg.textContent = c.ok ? (shirtIn.value.length >= 30 ? (40 - shirtIn.value.length) + " letters left" : "") : shirtHint(c.reason);
    shirtMsg.className = c.ok ? "" : c.reason === "empty" ? "soft" : "bad";
    drawShirt();
    return c;
  }
  // the live 2D preview: the cosmetics module's own print function when it has one, else the same layout here
  function drawShirt() {
    const g = shirtCv.getContext("2d");
    if (!g) return;
    const c = checkShirt(shirtIn.value);
    const text = c.ok ? c.text : "";
    const cos = deps.getCos ? deps.getCos() : null;
    if (cos && typeof cos.drawShirt === "function") { try { cos.drawShirt(g, { shirt: "custom", tx: text, txc: shirtC }, 256, 128); return; } catch (e) { /* fall back */ } }
    drawShirtFallback(g, text, colors[shirtC] || "#fff", 256, 128);
  }
  shirtIn.addEventListener("input", checkLive);
  shirtIn.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Enter") { e.preventDefault(); putOn(); }
    else if (e.key === "Escape") { e.preventDefault(); close(); }
  });
  shirtIn.addEventListener("keyup", (e) => e.stopPropagation());
  function putOn() {
    const c = checkLive();
    if (!c.ok) return;
    const r = P.cos.setText(c.text, shirtC);
    if (!r.ok) { shirtMsg.textContent = shirtHint(r.reason); shirtMsg.className = "bad"; return; }
    click();
    P.cos.setEq("shirt", "custom");
    P.inv.seen("custom");
    if (deps.onEquip) { try { deps.onEquip("shirt", "custom"); } catch (e) { console.error(e); } }
    shirtMsg.textContent = "It's on! Look at your back.";
    shirtMsg.className = "good";
    picked = "custom";
    paintGrid();
  }
  shirtGo.addEventListener("click", putOn);

  // ---------------------------------------------------------------- Moves (A7.2)
  let moveSlot = 0;
  function paintMoves() {
    const M = deps.moves;
    movesBox.innerHTML = "";
    if (!M || !M.MOVES) { movesBox.innerHTML = '<p class="soft">Moves are coming with the Arena.</p>'; return; }
    const bt = (P.store && P.store.doc && P.store.doc.p.bt) || "";
    const look = data && data.lookOf ? data.lookOf(cosDoc(), owned(), "") : { hat: cosDoc().eq.hat, held: cosDoc().eq.held };
    const mv = M.cleanMoves ? M.cleanMoves(cosDoc().mv, bt, look) : cosDoc().mv.slice(0, 4);
    mk(movesBox, "h3", null, "Your attacks");
    const at = mk(movesBox, "div", { cls: "mrow" });
    for (const a of M.ATTACKS || []) {
      const un = M.unlocked ? M.unlocked(a.id, bt, look, false) : false;
      mk(at, "div", { cls: "mchip" + (un ? "" : " locked"), title: a.desc || "" },
        "<b>" + esc(a.name) + "</b>" + (un ? '<span class="k">' + esc(a.key || "") + "</span>" : '<span class="lk">🔒 ' + esc(M.lockHint ? M.lockHint(a.id) : "") + "</span>"));
    }
    mk(movesBox, "h3", null, "Your 4 moves (keys 1–4)");
    mk(movesBox, "p", { cls: "soft" }, "Pick a box, then pick a move to put in it.");
    const slots = mk(movesBox, "div", { cls: "mslots" });
    for (let i = 0; i < 4; i++) {
      const id = mv[i] || "", m = id && M.ALL ? M.ALL[id] : null;
      const b = mk(slots, "button", { cls: "mslot" + (i === moveSlot ? " sel" : ""), type: "button", "aria-label": "Move box " + (i + 1) + ": " + (m ? m.name : "empty") },
        '<span class="n">' + (i + 1) + "</span>" + (m ? '<span class="mi">' + esc(m.icon || "★") + "</span><b>" + esc(m.name) + "</b>" : '<span class="soft">empty</span>'));
      b.addEventListener("click", () => { click(); moveSlot = i; paintMoves(); const nb = movesBox.querySelectorAll(".mslot")[i]; if (nb) nb.focus(); });
    }
    mk(movesBox, "h3", null, "All moves");
    const list = mk(movesBox, "div", { cls: "mlist" });
    for (const m of M.MOVES) {
      const un = M.unlocked ? M.unlocked(m.id, bt, look, false) : false;
      const inSlot = mv.indexOf(m.id);
      const b = mk(list, "button", { cls: "mcard" + (un ? "" : " locked") + (inSlot >= 0 ? " on" : ""), type: "button",
        "aria-label": m.name + (un ? (inSlot >= 0 ? ", in box " + (inSlot + 1) : ", tap to put it in box " + (moveSlot + 1)) : ", locked: " + (M.lockHint ? M.lockHint(m.id) : "")) },
        '<span class="mi">' + esc(m.icon || "★") + "</span><b>" + esc(m.name) + "</b><span class=\"soft\">" + esc(un ? m.desc || "" : "🔒 " + (M.lockHint ? M.lockHint(m.id) : "")) + "</span>" +
        (inSlot >= 0 ? '<i class="slotn">' + (inSlot + 1) + "</i>" : ""));
      b.addEventListener("click", () => {
        if (!un) { b.classList.remove("nope"); void b.offsetWidth; b.classList.add("nope"); return; }
        click();
        const cur = mv.slice();
        while (cur.length < 4) cur.push("");
        const j = cur.indexOf(m.id);
        if (j >= 0) { cur[j] = cur[moveSlot]; } // already in a box: swap the two boxes
        cur[moveSlot] = m.id;
        P.cos.setMoves(cur.filter((x) => !!x));
        moveSlot = Math.min(3, moveSlot + 1);
        paintMoves();
      });
    }
    if (M.PASSIVES) {
      mk(movesBox, "h3", null, "Always on");
      const pr = mk(movesBox, "div", { cls: "mrow" });
      for (const p of M.PASSIVES) {
        const un = M.beaten ? M.beaten(bt, p.lv) : false;
        mk(pr, "div", { cls: "mchip" + (un ? "" : " locked"), title: p.desc || "" }, "<b>" + esc(p.name) + "</b>" + (un ? "" : '<span class="lk">🔒 Beat Level ' + p.lv + "</span>"));
      }
    }
  }

  // ---------------------------------------------------------------- Settings (A13.8)
  function paintSettings() {
    setBox.innerHTML = "";
    mk(setBox, "h3", null, "Settings");
    for (const S of SETTINGS) {
      const on = S.inv ? !P.cos.setting(S.bit) : P.cos.setting(S.bit);
      const row = mk(setBox, "label", { cls: "srow" });
      const cb = mk(row, "input", { type: "checkbox", role: "switch" });
      cb.checked = on;
      mk(row, "span", { cls: "sw2", "aria-hidden": "true" });
      mk(row, "span", { cls: "st" }, "<b>" + esc(S.label) + "</b><span class=\"soft\">" + esc(S.on) + "</span>");
      cb.addEventListener("change", () => { click(); P.cos.setSetting(S.bit, S.inv ? !cb.checked : cb.checked); if (deps.onSetting) deps.onSetting(S.bit); });
    }
    mk(setBox, "h3", null, "Muted & blocked players");
    const c = cosDoc(), pids = Array.from(new Set(c.mute.concat(c.blk)));
    if (!pids.length) { mk(setBox, "p", { cls: "soft" }, "Nobody. In the Arena, tap a player's name to mute or block them."); return; }
    for (const pid of pids) {
      const row = mk(setBox, "div", { cls: "prow" });
      const nm = deps.nameOf ? deps.nameOf(pid) : "";
      mk(row, "span", { cls: "pn" }, esc(nm || "Player " + pid.slice(0, 4).toUpperCase()));
      if (P.cos.isMuted(pid)) { const b = mk(row, "button", { type: "button", cls: "bbtn" }, "Unmute"); b.addEventListener("click", () => { click(); P.cos.mute(pid, false); paintSettings(); }); }
      if (P.cos.isBlocked(pid)) { const b = mk(row, "button", { type: "button", cls: "bbtn" }, "Unblock"); b.addEventListener("click", () => { click(); P.cos.block(pid, false); paintSettings(); }); }
    }
  }

  // ---------------------------------------------------------------- keyboard (A4.6): arrows, Enter/Space, Tab = tabs, Esc
  scr.addEventListener("keydown", (e) => {
    if (!isOpen) return;
    const t = e.target;
    const typingIn = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA");
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); return; }
    if (typingIn) return;
    e.stopPropagation(); // nothing here drives the game behind
    if (e.key === "Tab" && t && (t.classList.contains("icard") || t.classList.contains("itab"))) {
      e.preventDefault();
      const i = TABS.findIndex((x) => x.id === tab);
      const n = TABS[(i + (e.shiftKey ? TABS.length - 1 : 1)) % TABS.length];
      click(); showTab(n.id, true);
      return;
    }
    if (/^Arrow/.test(e.key) && t && t.classList) {
      const sel = t.classList.contains("icard") ? ".icard" : t.classList.contains("itab") ? ".itab" : t.classList.contains("mcard") ? ".mcard" : t.classList.contains("mslot") ? ".mslot" : null;
      if (!sel) return;
      e.preventDefault();
      const list = Array.from(t.parentElement.querySelectorAll(sel));
      const i = list.indexOf(t);
      let j = i;
      if (e.key === "ArrowRight") j = i + 1; else if (e.key === "ArrowLeft") j = i - 1;
      else {
        // up / down: the card in the next row nearest in x
        const r = t.getBoundingClientRect(), dir = e.key === "ArrowDown" ? 1 : -1;
        let best = -1, bd = Infinity;
        list.forEach((c, k) => {
          const q = c.getBoundingClientRect();
          if (dir > 0 ? q.top <= r.top + 4 : q.top >= r.top - 4) return;
          const d = Math.abs(q.top - r.top) * 4 + Math.abs(q.left - r.left);
          if (d < bd) { bd = d; best = k; }
        });
        if (best >= 0) j = best;
      }
      j = Math.max(0, Math.min(list.length - 1, j));
      if (list[j]) { list[j].focus(); if (sel === ".itab") { click(); showTab(list[j].dataset.tab, false); list[j].focus(); } }
    }
  });
  scr.addEventListener("keyup", (e) => { if (isOpen) e.stopPropagation(); });
  // Esc also closes when focus fell out of the screen (a click on the preview / info text / a repainted card -> body)
  document.addEventListener("keydown", (e) => {
    if (!isOpen || e.key !== "Escape" || e.defaultPrevented || scr.contains(e.target)) return;
    if (e.target && e.target.closest && e.target.closest(".modal.on, dialog[open]")) return;
    e.preventDefault(); e.stopPropagation(); close();
  });

  // ---------------------------------------------------------------- the preview pane: drag to turn
  let dragId = -1, dragX = 0;
  prev.addEventListener("pointerdown", (e) => { dragId = e.pointerId; dragX = e.clientX; try { prev.setPointerCapture(dragId); } catch (err) { /* ignore */ } e.preventDefault(); });
  prev.addEventListener("pointermove", (e) => { if (e.pointerId !== dragId) return; const dx = e.clientX - dragX; dragX = e.clientX; if (deps.onTurn) deps.onTurn(dx); });
  const endDrag = (e) => { if (e.pointerId === dragId) dragId = -1; };
  prev.addEventListener("pointerup", endDrag); prev.addEventListener("pointercancel", endDrag);
  // a tap on the dark backdrop around the panel (in the arena) closes it
  scr.addEventListener("pointerdown", (e) => { if (e.target === scr) { e.preventDefault(); close(); } });

  refreshButtons();
  const inv = {
    open, close, refresh: () => { refreshButtons(); if (isOpen) showTab(tab, false); }, rewards, iconFor,
    get isOpen() { return isOpen; }, get tab() { return tab; }, get where() { return where; },
    // CSS px, the preview pane (main.js renders the wardrobe there); null when it has no size
    previewRect() { const r = prev.getBoundingClientRect(); return r.width > 8 && r.height > 8 ? r : null; },
    sideButtons: { inv: invBtn, arena: arenaBtn },
    state() {
      return { open: isOpen, where, tab, owned: Array.from(owned()), eq: Object.assign({}, cosDoc().eq), tx: cosDoc().tx, txc: cosDoc().txc, mv: cosDoc().mv.slice(),
        isNew: ITEMS.filter((x) => P.inv.isNew(x.id)).map((x) => x.id), buttons: { inv: !invBtn.hidden, arena: !arenaBtn.hidden, invNew: invBtn.classList.contains("new"), arenaNew: arenaBtn.classList.contains("new") },
        toasts: queue.length + (toastOn ? 1 : 0) };
    },
  };
  // the screen keeps the shirt preview fresh when the colour or text arrive from another device (merge)
  if (P.store && P.store.onChange) P.store.onChange(() => { if (isOpen && SLOT_ICO[tab]) paintGrid(); refreshButtons(); });
  return inv;
}

// the custom shirt print, 2D (the same layout cosmetics.js uses for the 3D texture: 1-3 lines, 96 -> 36 px, black text
// with a white outline on light colours, white with a black outline on dark ones)
export function drawShirtFallback(g, text, bg, W, H) {
  g.clearRect(0, 0, W, H);
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  if (!text) return;
  const k = W / 512;
  const light = (() => { const m = /^#?([0-9a-f]{6})$/i.exec(bg); if (!m) return true; const n = parseInt(m[1], 16); return ((n >> 16) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114) > 150; })();
  const words = text.split(" ");
  let size = 96, lines = [text];
  for (; size >= 36; size -= 6) {
    g.font = "800 " + Math.round(size * k) + "px 'Arial Rounded MT Bold', 'Segoe UI', sans-serif";
    lines = [];
    let cur = "";
    for (const w of words) {
      const t = cur ? cur + " " + w : w;
      if (g.measureText(t).width <= W * 0.9 || !cur) cur = t; else { lines.push(cur); cur = w; }
    }
    if (cur) lines.push(cur);
    if (lines.length <= 3 && lines.every((l) => g.measureText(l).width <= W * 0.92) && lines.length * size * k * 1.08 <= H * 0.92) break;
  }
  g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
  const lh = size * k * 1.08, y0 = H / 2 - ((lines.length - 1) * lh) / 2;
  g.lineWidth = Math.max(2, size * k * 0.14);
  g.strokeStyle = light ? "#ffffff" : "#000000"; g.fillStyle = light ? "#111111" : "#ffffff";
  lines.slice(0, 3).forEach((l, i) => { g.strokeText(l, W / 2, y0 + i * lh); g.fillText(l, W / 2, y0 + i * lh); });
}
