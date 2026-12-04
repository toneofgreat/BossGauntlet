// arenaui.js - the ARENA's screens (ARENA.md A13): the top bar (💬 👥 🎒 ⚙ + 🔨 🕊 👑 when allowed), the room pill,
// name tags + chat bubbles (a pool of 10), the chat (log + input on desktop, a bottom sheet with quick-chat chips on
// touch), the player list / player card / boss panel, the kill feed and banners, the connection cards (A13.3),
// the first-time tips (B2), the jumpscares (A13.7, cartoon art drawn once into offscreen canvases), the build
// palette (A13.9), the Wig button and the arena's keyboard (ONE capture-phase keydown listener while bound, A13.4).
// A DOM module installed like saveui.js: installArenaUI(ui, deps). CSS in index.html ("ARENA"). Every setter is
// cached: nothing is written to the DOM when nothing changed. No three.js here.
//
// deps (install): { progress, tf (textfilter.js | null), inv (invui), click(), touch() -> bool }
// The level binds itself in enter() and unbinds in exit():
//   aui.bind({ act(name, arg) -> any, build? })   act names (the level answers):
//     "chat"(text) -> { ok } | { ok: false, reason }   "typing"(bool)   "fly"   "build"   "wig"   "catch"
//     "grant"({ pid, what: "build" | "fly", on })   "jumpscare"({ pids, kind })   "retry"   "practice"   "back"
//     "yes" (still playing)   "goback" (hidden-tab card: go back in)   "panel"(open: bool) (the level stops the
//     player while a panel / chat is open)   "mute"(pid) (a mute / block changed: redraw tags / shirts)
//   build: { cmd(name, arg) } (arena-build.js, A11.5)
// API (the level calls): show(on), setRoom({ roomNo, players, practice, reconnecting, moving }), setPowers({ build,
//   fly, boss, flying, building, chat }), tags.set(rows), chat.add(line), chat.open(), chat.close(), players.set(rows),
//   players.open(), players.close(), openCard(pid), boss.set({ isBoss, cooldown, b, f }), boss.open(), boss.close(),
//   kill(aName, aColor, bName, bColor), feed(html), banner(title, sub, secs), showCard(kind, o), hideCard(),
//   lost(on), tips(list), jumpscare(kind, fromName), wig.set({ state, text, cd }), build.show(cards, st),
//   build.set(st), build.hide(), setFlying(on), panelOpen, state()

const SCARES = [
  { id: 0, name: "Wizard Boo", word: "BOO!" }, { id: 1, name: "Robot Baby", word: "BEEP!" },
  { id: 2, name: "Magma Roar", word: "ROAAAR!" }, { id: 3, name: "Giant Platypus", word: "QUACK?!" },
];
const QUICK = ["Hi! 👋", "GG!", "Nice hat!", "Fight me!", "Truce?", "Follow me!", "Wow!", "Haha", "Look at my shirt!", "Can I build?"];
// A13.3: the connection cards
const CARDS = {
  connecting: { t: "Finding the Arena…", p: "Getting the other platypusses…", spin: true, b: [] },
  offline: { t: "The Arena can't be reached", p: "Maybe the internet is off, or the Arena is busy. You can practise alone, or try again.", b: [["retry", "Try again", 1], ["practice", "Practise alone"], ["back", "Back"]] },
  full: { t: "The Arena is full!", p: "Lots of platypusses are playing right now. Try again in a minute.", b: [["retry", "Try again", 1], ["practice", "Practise alone"], ["back", "Back"]] },
  busy: { t: "The Arena is busy", p: "Lots of platypusses are playing right now. Try again in a minute.", b: [["retry", "Try again", 1], ["practice", "Practise alone"], ["back", "Back"]] },
  off: { t: "The Arena is resting", p: "It's taking a nap. Back soon!", b: [["back", "Back", 1]] },
  dupe: { t: "The Arena is open in another tab", p: "You can only be in the Arena once. Close the other tab, then try again.", b: [["retry", "Try again", 1], ["back", "Back"]] },
  kicked: { t: "Oops!", p: "Something went wrong with the connection.", b: [["retry", "Try again", 1], ["back", "Back"]] },
  gaveup: { t: "Connection lost", p: "We couldn't get back to the Arena.", b: [["retry", "Try again", 1], ["practice", "Practise alone"], ["back", "Back"]] },
  idle: { t: "Still playing?", p: "", b: [["yes", "Yes!", 1]] },
  hidden: { t: "Welcome back!", p: "You left the Arena while the game was hidden.", b: [["goback", "Go back in", 1], ["back", "Back"]] },
};

export function installArenaUI(ui, deps) {
  const P = deps.progress;
  const click = () => { try { if (deps.click) deps.click(); } catch (e) { /* ignore */ } };
  const touch = () => (deps.touch ? !!deps.touch() : !!ui.touch);
  const mk = (parent, tag, attrs, html) => {
    const d = document.createElement(tag);
    if (attrs) for (const k in attrs) { if (k === "cls") d.className = attrs[k]; else d.setAttribute(k, attrs[k]); }
    if (html !== undefined) d.innerHTML = html;
    if (parent) parent.appendChild(d);
    return d;
  };
  const ENT = { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" };
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ENT[c]);
  const setText = (el, t) => { if (el.__t !== t) { el.__t = t; el.textContent = t; } };
  const setCls = (el, c, on) => { on = !!on; const k = "__c_" + c; if (el[k] !== on) { el[k] = on; el.classList.toggle(c, on); } };
  const setHidden = (el, h) => { h = !!h; if (el.__h !== h) { el.__h = h; el.hidden = h; } };

  let B = null; // the bound level: { act, build }
  const act = (name, arg) => { if (!B || !B.act) return undefined; try { return B.act(name, arg); } catch (e) { console.error(e); return undefined; } };

  // ================================================================ root + top bar (A13.2)
  const root = mk(document.body, "div", { id: "aHud" });
  const bar = mk(root, "div", { id: "aBar" });
  const btn = (id, ico, label, key) => {
    const b = mk(bar, "button", { id, cls: "abtn", type: "button", "aria-label": label + (key ? " (" + key + ")" : "") },
      '<span aria-hidden="true">' + ico + "</span>" + (key ? '<i class="k" aria-hidden="true">' + key + "</i>" : ""));
    return b;
  };
  const bChat = btn("aChatB", "💬", "Chat", "T");
  const bMore = btn("aMoreB", "☰", "More");
  const bPlayers = btn("aPlayersB", "👥", "Players", "Tab");
  const bInv = btn("aInvB", "🎒", "Inventory");
  const bSet = btn("aSetB", "⚙", "Settings");
  const bBuild = btn("aBuildB", "🔨", "Build", "B");
  const bFly = btn("aFlyB", "🕊", "Fly", "V");
  const bBoss = btn("aBossB", "👑", "Boss powers", "P");
  const sheet = mk(root, "div", { id: "aMore", cls: "apanel" });
  const sP = mk(sheet, "button", { type: "button", cls: "srowb" }, "👥 Players");
  const sI = mk(sheet, "button", { type: "button", cls: "srowb" }, "🎒 Inventory");
  const sS = mk(sheet, "button", { type: "button", cls: "srowb" }, "⚙ Settings");
  // the room pill flows UNDER the level's objective (inside #topmid when the HUD has one), so they never overlap
  const pill = mk(document.getElementById("topmid") || root, "div", { id: "aPill" });
  const feedEl = mk(root, "div", { id: "aFeed", "aria-live": "polite" });
  const lostEl = mk(root, "div", { id: "aLost" }, "Connection lost — reconnecting…");
  const tipEl = mk(root, "div", { id: "aTip", role: "status" });
  const wigB = mk(root, "button", { id: "aWig", cls: "abil", type: "button", "aria-label": "Throw your wig (G)" },
    '<span class="lab">Wig</span><i class="cd"></i><span class="ic" aria-hidden="true">🪃</span><span class="key">G</span>');
  const wigTx = mk(root, "div", { id: "aWigTx" });
  let compact = null;
  function layout() {
    const c = window.innerWidth < 480 || window.innerHeight < 430;
    if (c === compact) return;
    compact = c;
    setCls(root, "compact", c);
    if (!c) closeSheet();
  }
  window.addEventListener("resize", layout);
  layout();
  bChat.addEventListener("click", () => { click(); chat.toggle(); });
  bPlayers.addEventListener("click", () => { click(); players.toggle(); });
  bInv.addEventListener("click", () => { click(); openInv(); });
  bSet.addEventListener("click", () => { click(); openSettings(); });
  bBuild.addEventListener("click", () => { click(); act("build"); });
  bFly.addEventListener("click", () => { click(); act("fly"); });
  bBoss.addEventListener("click", () => { click(); boss.toggle(); });
  bMore.addEventListener("click", () => { click(); if (sheet.classList.contains("on")) closeSheet(); else openPanel(sheet); });
  sP.addEventListener("click", () => { click(); closeSheet(); players.open(); });
  sI.addEventListener("click", () => { click(); closeSheet(); openInv(); });
  sS.addEventListener("click", () => { click(); closeSheet(); openSettings(); });
  function closeSheet() { closePanel(sheet); }
  function openInv() { closeAll(); if (deps.inv) deps.inv.open(null, "arena"); }
  function openSettings() { closeAll(); if (deps.inv) deps.inv.open("settings", "arena"); }
  wigB.addEventListener("pointerdown", (e) => { e.preventDefault(); e.stopPropagation(); click(); act("wig"); });

  // ---- panels: one open at a time on top of the game; the level stops the player while one is open
  const panels = [];
  function openPanel(p) {
    for (const q of panels) if (q !== p) q.classList.remove("on");
    p.classList.add("on");
    if (panels.indexOf(p) < 0) panels.push(p);
    notifyPanel();
  }
  function closePanel(p) { if (!p.classList.contains("on")) return; p.classList.remove("on"); notifyPanel(); }
  function closeAll() { for (const p of panels) p.classList.remove("on"); chat.close(); notifyPanel(); }
  let panelWas = false;
  function anyPanel() { return panels.some((p) => p.classList.contains("on")) || chat.isOpen || cardOn || (deps.inv && deps.inv.isOpen); }
  function notifyPanel() { const on = anyPanel(); if (on !== panelWas) { panelWas = on; act("panel", on); } }

  // ================================================================ room pill, powers
  let room = { roomNo: 0, players: 0, practice: false, reconnecting: false, moving: false };
  function setRoom(o) {
    room = Object.assign(room, o || {});
    let t = room.practice ? "PRACTICE (offline)" : room.roomNo ? "ARENA " + room.roomNo + " · " + room.players + (room.players === 1 ? " player" : " players") : "ARENA";
    if (room.reconnecting) t += " · reconnecting…";
    if (room.moving) t = "Moving you to Arena " + (room.roomNo + 1) + "…";
    setText(pill, t);
    setCls(pill, "practice", room.practice);
  }
  let powers = { build: false, fly: false, boss: false, flying: false, building: false, chat: true };
  function setPowers(o) {
    powers = Object.assign(powers, o || {});
    const chatOn = !P.cos.setting(4);
    setHidden(bChat, !chatOn);
    setHidden(bBuild, !powers.build || room.practice);
    setHidden(bFly, !powers.fly || room.practice);
    setHidden(bBoss, !powers.boss || room.practice);
    setCls(bBuild, "on", powers.building);
    setCls(bFly, "on", powers.flying);
    if (!chatOn && chat.isOpen) chat.close();
  }
  function setFlying(on) { setCls(document.body, "aflying", on); }

  // ================================================================ name tags + bubbles (A10.2 / A13.2)
  const tagBox = mk(root, "div", { id: "aTags" });
  const tagPool = [];
  for (let i = 0; i < 10; i++) {
    const d = mk(tagBox, "div", { cls: "atag" });
    d.style.display = "none"; // unused until tags.set shows it
    const nm = mk(d, "button", { cls: "an", type: "button", tabindex: "-1" });
    const hp = mk(d, "div", { cls: "ah" });
    const bub = mk(d, "div", { cls: "ab" });
    const t = { el: d, nm, hp, bub, key: "", show: false, x: -1, y: -1 };
    nm.addEventListener("click", (e) => { e.stopPropagation(); if (t.key) { click(); openCard(t.key); } });
    tagPool.push(t);
  }
  // rows: [{ key (pid), x, y, show, name, color, boss, build, fly, hearts (half-hearts | -1), typing, bubble }]
  const tags = {
    set(rows) {
      const n = rows ? Math.min(rows.length, 10) : 0;
      for (let i = 0; i < 10; i++) {
        const t = tagPool[i], r = i < n ? rows[i] : null;
        const show = !!(r && r.show);
        if (show !== t.show) { t.show = show; t.el.style.display = show ? "" : "none"; }
        if (!show) continue;
        t.key = r.key || "";
        const label = (r.boss ? "👑 " : "") + (r.name || "") + (r.build ? " 🔨" : "") + (r.fly ? " 🕊" : "") + (r.typing ? " …" : "");
        setText(t.nm, label);
        if (t.col !== r.color) { t.col = r.color; t.nm.style.color = r.color || ""; }
        setCls(t.el, "boss", r.boss);
        const h = r.hearts >= 0 ? hearts(r.hearts) : "";
        setText(t.hp, h);
        setText(t.bub, r.bubble || "");
        setCls(t.bub, "on", !!r.bubble);
        const x = Math.round(r.x), y = Math.round(r.y);
        if (x !== t.x || y !== t.y) { t.x = x; t.y = y; t.el.style.transform = "translate3d(" + x + "px," + y + "px,0) translate(-50%,-100%)"; }
      }
    },
  };
  function hearts(half) { const f = Math.floor(half / 2), h = half % 2; return "♥".repeat(f) + (h ? "♡" : ""); }

  // ================================================================ chat (A13.4)
  const chatBox = mk(root, "div", { id: "aChat" });
  const logEl = mk(chatBox, "div", { id: "aLog", "aria-live": "polite" });
  const chips = mk(chatBox, "div", { id: "aChips" });
  const inRow = mk(chatBox, "div", { id: "aIn" });
  const input = mk(inRow, "input", { id: "aChatIn", type: "text", maxlength: "140", autocomplete: "off", spellcheck: "false", enterkeyhint: "send", placeholder: "Say something nice…", "aria-label": "Chat message" });
  const sendB = mk(inRow, "button", { id: "aSend", type: "button" }, "Send");
  const countEl = mk(inRow, "span", { id: "aCount" });
  const pinB = mk(inRow, "button", { id: "aPin", type: "button", "aria-label": "Keep the chat open" }, "📌");
  const closeB = mk(inRow, "button", { id: "aChatX", type: "button", "aria-label": "Close the chat" }, "✕");
  const chatMsg = mk(chatBox, "div", { id: "aChatMsg", "aria-live": "polite" });
  for (const q of QUICK) {
    const b = mk(chips, "button", { type: "button", cls: "chip" }, esc(q));
    b.addEventListener("click", () => { click(); send(q); });
  }
  const lines = [];
  let chatOpen = false, pinned = false, lastLineT = 0;
  function chatHint(reason) {
    const T = deps.tf;
    if (reason === "slow") return "Slow down! You can chat again in a moment.";
    if (reason === "off") return "Chat is off. Turn it on in ⚙ Settings.";
    if (T && T.filterHint) { const h = T.filterHint(reason, "chat"); if (h) return h; }
    return reason === "hate" ? "That word isn't allowed here." : reason === "personal" ? "Never share phone numbers, addresses or emails online!" : "";
  }
  function send(text) {
    const t = String(text || "").trim();
    if (!t) return;
    const T = deps.tf;
    if (T && T.checkChat) {
      const c = T.checkChat(t);
      if (!c.ok) { setText(chatMsg, chatHint(c.reason)); setCls(chatMsg, "on", true); return; }
    }
    const r = act("chat", t);
    if (r && r.ok === false) { setText(chatMsg, chatHint(r.reason)); setCls(chatMsg, "on", true); return; }
    setText(chatMsg, ""); setCls(chatMsg, "on", false);
    input.value = ""; updCount();
    if (touch() && !pinned) chat.close();
  }
  function updCount() { const n = input.value.length; setText(countEl, n >= 120 ? String(140 - n) : ""); }
  input.addEventListener("input", updCount);
  input.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Enter") { e.preventDefault(); if (input.value.trim()) send(input.value); else chat.close(); }
    else if (e.key === "Escape") { e.preventDefault(); chat.close(); }
  });
  input.addEventListener("keyup", (e) => e.stopPropagation());
  sendB.addEventListener("click", () => { click(); send(input.value); });
  pinB.addEventListener("click", () => { click(); pinned = !pinned; setCls(pinB, "on", pinned); });
  closeB.addEventListener("click", () => { click(); chat.close(); });
  // the touch sheet sits above the on-screen keyboard
  function placeSheet() {
    if (!chatOpen || !touch() || !window.visualViewport) { chatBox.style.bottom = ""; return; }
    const vv = window.visualViewport;
    const kb = Math.max(0, window.innerHeight - (vv.height + vv.offsetTop));
    chatBox.style.bottom = kb + "px";
  }
  if (window.visualViewport) window.visualViewport.addEventListener("resize", placeSheet);
  const chat = {
    get isOpen() { return chatOpen; },
    open() {
      if (P.cos.setting(4) || !B) return;
      if (chatOpen) { input.focus(); return; }
      for (const p of panels) p.classList.remove("on");
      chatOpen = true;
      setCls(chatBox, "open", true); setCls(chatBox, "touch", touch());
      placeSheet();
      act("typing", true);
      notifyPanel();
      setTimeout(() => { try { input.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }, 20);
    },
    close() {
      if (!chatOpen) return;
      chatOpen = false;
      setCls(chatBox, "open", false);
      setText(chatMsg, ""); setCls(chatMsg, "on", false);
      try { input.blur(); } catch (e) { /* ignore */ }
      chatBox.style.bottom = "";
      act("typing", false);
      lastLineT = performance.now();
      notifyPanel();
    },
    toggle() { if (chatOpen) chat.close(); else chat.open(); },
    // line: { name, color, text, me, system, pid, hidden }
    add(line) {
      if (!line) return;
      if (!line.system && P.cos.setting(4)) return; // chat OFF: system lines only
      if (line.pid && (P.cos.isMuted(line.pid) || P.cos.isBlocked(line.pid))) return; // muted / blocked: not shown at all
      const d = document.createElement("div");
      d.className = "aline" + (line.system ? " sys" : "");
      if (line.system) d.textContent = line.text;
      else {
        const n = mk(d, "button", { type: "button", cls: "lnm" });
        n.textContent = line.name + (line.me ? " (you)" : "");
        if (line.color) n.style.color = line.color;
        if (line.pid) n.addEventListener("click", (e) => { e.stopPropagation(); click(); openCard(line.pid); });
        const tx = mk(d, "span", { cls: line.hidden ? "hid" : "" });
        tx.textContent = ": " + (line.hidden ? "(message hidden)" : line.text);
      }
      logEl.appendChild(d);
      lines.push(d);
      while (lines.length > 50) { const o = lines.shift(); o.remove(); }
      logEl.scrollTop = logEl.scrollHeight;
      lastLineT = performance.now();
      setCls(chatBox, "fresh", true);
    },
    clear() { for (const d of lines) d.remove(); lines.length = 0; },
  };
  // the log fades after 10 s without a new line (kept while open / hovered)
  setInterval(() => { if (!chatOpen && performance.now() - lastLineT > 10000) setCls(chatBox, "fresh", false); }, 1000);

  // ================================================================ players, card, boss (A13.5)
  const plPanel = mk(root, "div", { id: "aPlayers", cls: "apanel", role: "dialog", "aria-label": "Players" });
  const cardPanel = mk(root, "div", { id: "aCard", cls: "apanel", role: "dialog", "aria-label": "Player" });
  const bossPanel = mk(root, "div", { id: "aBoss", cls: "apanel", role: "dialog", "aria-label": "Boss powers" });
  let rows = [], bossSt = { isBoss: false, cooldown: 0, b: [], f: [] }, cardPid = "";
  const fmtTime = (s) => { s = Math.max(0, s | 0); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return h ? h + " h " + m + " min" : m ? m + " min" : s + " s"; };
  const rowOf = (pid) => rows.find((r) => r.pid === pid) || null;
  function paintPlayers() {
    if (!plPanel.classList.contains("on")) return;
    const sorted = rows.slice().sort((a, b) => (b.me ? 1 : 0) - (a.me ? 1 : 0) || b.seconds - a.seconds);
    let h = '<div class="ph"><h2>PLAYERS</h2><button type="button" class="px" aria-label="Close">✕</button></div>' +
      '<p class="soft">👑 The ARENA BOSS is whoever has played in the Arena the longest.</p><div class="plist">';
    for (const r of sorted) {
      h += '<div class="prow" data-pid="' + esc(r.pid) + '"><i class="cd" style="background:' + esc(r.color || "#999") + '"></i>' +
        '<button type="button" class="pn" data-act="card" style="color:' + esc(r.color || "") + '">' + (r.boss ? "👑 " : "") + esc(r.name) + (r.me ? " (you)" : "") + "</button>" +
        '<span class="pt">' + fmtTime(r.seconds) + " · " + (r.bonks | 0) + " bonks" + (r.build ? " · 🔨" : "") + (r.fly ? " · 🕊" : "") + "</span>";
      if (!r.me) {
        h += '<span class="pb"><button type="button" class="bbtn" data-act="mute">' + (P.cos.isMuted(r.pid) ? "Unmute" : "Mute") + "</button>" +
          '<button type="button" class="bbtn" data-act="block">' + (P.cos.isBlocked(r.pid) ? "Unblock" : "Block") + "</button>";
        if (bossSt.isBoss) h += '<button type="button" class="bbtn' + (r.build ? " yes" : "") + '" data-act="gb">Build ' + (r.build ? "✓" : "✗") + "</button>" +
          '<button type="button" class="bbtn' + (r.fly ? " yes" : "") + '" data-act="gf">Fly ' + (r.fly ? "✓" : "✗") + "</button>";
        h += "</span>";
      }
      h += "</div>";
    }
    plPanel.innerHTML = h + "</div>";
  }
  function rowAction(pid, a) {
    const r = rowOf(pid);
    if (!r) return;
    click();
    if (a === "card") { openCard(pid); return; }
    if (a === "mute") { P.cos.mute(pid, !P.cos.isMuted(pid)); act("mute", pid); }
    else if (a === "block") { P.cos.block(pid, !P.cos.isBlocked(pid)); act("mute", pid); }
    else if (a === "gb") act("grant", { pid, what: "build", on: !r.build });
    else if (a === "gf") act("grant", { pid, what: "fly", on: !r.fly });
    paintPlayers(); paintCard(); paintBoss();
  }
  for (const p of [plPanel, cardPanel, bossPanel]) {
    p.addEventListener("click", (e) => {
      const t = e.target.closest ? e.target.closest("button") : null;
      if (!t) return;
      if (t.classList.contains("px")) { click(); closePanel(p); return; }
      const pr = t.closest("[data-pid]");
      if (t.dataset.act && pr) rowAction(pr.dataset.pid, t.dataset.act);
    });
  }
  const players = {
    set(list) { rows = Array.isArray(list) ? list : []; paintPlayers(); paintCard(); paintBoss(); },
    open() { if (!B) return; openPanel(plPanel); paintPlayers(); const b = plPanel.querySelector("button"); if (b) b.focus(); },
    close() { closePanel(plPanel); },
    toggle() { if (plPanel.classList.contains("on")) players.close(); else players.open(); },
    get isOpen() { return plPanel.classList.contains("on"); },
  };
  function openCard(pid) { if (!rowOf(pid)) return; cardPid = pid; openPanel(cardPanel); paintCard(); const b = cardPanel.querySelector(".bbtn") || cardPanel.querySelector("button"); if (b) b.focus(); }
  function paintCard() {
    if (!cardPanel.classList.contains("on")) return;
    const r = rowOf(cardPid);
    if (!r) { closePanel(cardPanel); return; }
    let h = '<div class="ph"><h2 style="color:' + esc(r.color || "") + '">' + (r.boss ? "👑 " : "") + esc(r.name) + (r.me ? " (you)" : "") + '</h2><button type="button" class="px" aria-label="Close">✕</button></div>' +
      '<div class="clook" data-pid="' + esc(r.pid) + '"></div>';
    const blocked = P.cos.isBlocked(r.pid);
    if (r.tx && !blocked && !P.cos.isMuted(r.pid)) h += '<p class="ctx">👕 “' + esc(r.tx) + "”</p>";
    h += '<p class="soft">Arena time: ' + fmtTime(r.seconds) + "</p>";
    if (!r.me) {
      h += '<div class="cb" data-pid="' + esc(r.pid) + '"><button type="button" class="bbtn" data-act="mute">' + (P.cos.isMuted(r.pid) ? "Unmute" : "Mute") + "</button>" +
        '<button type="button" class="bbtn" data-act="block">' + (blocked ? "Unblock" : "Block") + "</button>";
      if (bossSt.isBoss) h += '<button type="button" class="bbtn' + (r.build ? " yes" : "") + '" data-act="gb">Building ' + (r.build ? "✓" : "✗") + "</button>" +
        '<button type="button" class="bbtn' + (r.fly ? " yes" : "") + '" data-act="gf">Flying ' + (r.fly ? "✓" : "✗") + "</button>";
      h += '</div><p class="soft small">Block hides their chat, their shirt words and their jumpscares.</p>';
    }
    cardPanel.innerHTML = h;
    const lk = cardPanel.querySelector(".clook");
    if (lk && r.look && deps.inv && deps.inv.iconFor) for (const s of ["hat", "hair", "shirt", "skin", "feet", "aura", "held"]) if (r.look[s]) lk.appendChild(deps.inv.iconFor(r.look[s], 40));
  }
  // ---- 👑 boss panel
  let jsPick = new Set();
  function paintBoss() {
    if (!bossPanel.classList.contains("on")) return;
    if (!bossSt.isBoss) { closePanel(bossPanel); return; }
    const others = rows.filter((r) => !r.me);
    let h = '<div class="ph"><h2>👑 YOU\'RE THE ARENA BOSS!</h2><button type="button" class="px" aria-label="Close">✕</button></div>' +
      '<p class="soft">Bosses can build, fly and give powers. Be a good boss!</p>';
    if (!others.length) h += '<p class="soft">Nobody else is here yet. When players join, you can give them powers here.</p>';
    else {
      h += "<h3>BUILDERS</h3>";
      for (const r of others) h += '<label class="bk" data-pid="' + esc(r.pid) + '"><input type="checkbox" data-k="b"' + (r.build ? " checked" : "") + "> " + esc(r.name) + "</label>";
      h += "<h3>FLYERS</h3>";
      for (const r of others) h += '<label class="bk" data-pid="' + esc(r.pid) + '"><input type="checkbox" data-k="f"' + (r.fly ? " checked" : "") + "> " + esc(r.name) + "</label>";
      h += "<h3>JUMPSCARE</h3>";
      h += '<label class="bk"><input type="checkbox" data-k="all"' + (jsPick.size && others.every((r) => jsPick.has(r.pid)) ? " checked" : "") + "> Everyone</label>";
      for (const r of others) h += '<label class="bk" data-pid="' + esc(r.pid) + '"><input type="checkbox" data-k="j"' + (jsPick.has(r.pid) ? " checked" : "") + "> " + esc(r.name) + "</label>";
      const cd = Math.max(0, Math.ceil(bossSt.cooldown || 0));
      h += '<div class="scares">';
      for (const S of SCARES) h += '<button type="button" class="scare" data-kind="' + S.id + '"' + (cd || !jsPick.size ? " disabled" : "") + "><span>" + ["🧙", "🤖", "🌋", "🦆"][S.id] + "</span>" + esc(S.name) + "</button>";
      h += "</div><p class=\"soft\">" + (cd ? "Ready in " + Math.floor(cd / 60) + ":" + ("0" + (cd % 60)).slice(-2) : jsPick.size ? "Pick a scare!" : "Tick who to scare, then pick a scare.") + "</p>";
    }
    bossPanel.innerHTML = h;
  }
  bossPanel.addEventListener("change", (e) => {
    const cb = e.target;
    if (!cb || cb.tagName !== "INPUT") return;
    const pr = cb.closest("[data-pid]"), pid = pr ? pr.dataset.pid : "";
    click();
    if (cb.dataset.k === "b") act("grant", { pid, what: "build", on: cb.checked });
    else if (cb.dataset.k === "f") act("grant", { pid, what: "fly", on: cb.checked });
    else if (cb.dataset.k === "j") { if (cb.checked) jsPick.add(pid); else jsPick.delete(pid); }
    else if (cb.dataset.k === "all") { jsPick = new Set(cb.checked ? rows.filter((r) => !r.me).map((r) => r.pid).slice(0, 12) : []); }
    paintBoss();
  });
  bossPanel.addEventListener("click", (e) => {
    const t = e.target.closest ? e.target.closest(".scare") : null;
    if (!t || t.disabled) return;
    click();
    const pids = Array.from(jsPick).filter((p) => !!rowOf(p)).slice(0, 12);
    if (pids.length) act("jumpscare", { pids, kind: +t.dataset.kind });
  });
  let bossTick = 0;
  const boss = {
    set(o) {
      const was = bossSt.isBoss;
      bossSt = Object.assign(bossSt, o || {});
      setPowers({ boss: bossSt.isBoss });
      if (was !== bossSt.isBoss || bossPanel.classList.contains("on")) {
        // repaint at most every 0.5 s for the countdown
        const now = performance.now();
        if (was !== bossSt.isBoss || now - bossTick > 500) { bossTick = now; paintBoss(); }
      }
    },
    open() { if (!bossSt.isBoss) return; openPanel(bossPanel); paintBoss(); const b = bossPanel.querySelector("button"); if (b) b.focus(); },
    close() { closePanel(bossPanel); },
    toggle() { if (bossPanel.classList.contains("on")) boss.close(); else boss.open(); },
    get isOpen() { return bossPanel.classList.contains("on"); },
  };

  // ================================================================ kill feed, banners (A13.6)
  const feedLines = [];
  function feed(html) {
    const d = mk(feedEl, "div", { cls: "fl" }, html);
    feedLines.push(d);
    while (feedLines.length > 3) feedLines.shift().remove();
    setTimeout(() => { d.classList.add("out"); setTimeout(() => { d.remove(); const i = feedLines.indexOf(d); if (i >= 0) feedLines.splice(i, 1); }, 400); }, 4000);
  }
  function kill(a, ac, b, bc) { feed('<b style="color:' + esc(ac || "") + '">' + esc(a) + '</b> bonked <b style="color:' + esc(bc || "") + '">' + esc(b) + "</b>!"); }
  function banner(t, s, secs) { if (ui.banner) ui.banner(t, s || "", secs || 3); }
  function lost(on) { setCls(lostEl, "on", on); }

  // ================================================================ connection cards (A13.3)
  const cardEl = mk(document.body, "div", { id: "aCardDlg", cls: "modal", role: "dialog", "aria-modal": "true", "aria-labelledby": "aCardT" },
    '<div class="mcard"><h2 id="aCardT"></h2><div class="spin" aria-hidden="true"></div><p class="sub" id="aCardP"></p><div class="mbtns" id="aCardB"></div></div>');
  const cardT = cardEl.querySelector("#aCardT"), cardP = cardEl.querySelector("#aCardP"), cardB = cardEl.querySelector("#aCardB"), spin = cardEl.querySelector(".spin");
  let cardOn = false, cardKind = "", cardTimer = 0, cardCount = 0;
  function showCard(kind, o) {
    const C = CARDS[kind];
    if (!C) return;
    closeAll();
    cardKind = kind; cardOn = true;
    clearInterval(cardTimer);
    cardT.textContent = C.t;
    cardP.textContent = C.p;
    spin.style.display = C.spin ? "" : "none";
    cardB.innerHTML = "";
    const btns = C.b.slice();
    // "Finding the Arena…": after 8 s a "Practise alone" button
    if (kind === "connecting" && o && o.practice) btns.push(["practice", "Practise alone", 1]);
    for (const b of btns) {
      const x = mk(cardB, "button", { type: "button", cls: b[2] ? "pri" : "sec", "data-a": b[0] }, esc(b[1]));
      x.addEventListener("click", (e) => { e.stopPropagation(); click(); hideCard(); act(b[0]); });
    }
    if (kind === "idle") {
      cardCount = (o && o.secs) || 30;
      cardP.textContent = "Leaving in " + cardCount + " s";
      cardTimer = setInterval(() => { cardCount--; cardP.textContent = "Leaving in " + Math.max(0, cardCount) + " s"; if (cardCount <= 0) clearInterval(cardTimer); }, 1000);
    }
    cardEl.classList.add("on");
    notifyPanel();
    setTimeout(() => { const f = cardB.querySelector(".pri") || cardB.querySelector("button"); if (f && cardOn) f.focus(); }, 30);
  }
  function hideCard() { if (!cardOn) return; cardOn = false; cardKind = ""; clearInterval(cardTimer); cardEl.classList.remove("on"); notifyPanel(); }
  cardEl.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Escape") {
      e.preventDefault();
      const back = cardB.querySelector('[data-a="back"]');
      if (back) back.click(); else if (cardKind === "idle") { hideCard(); act("yes"); }
    }
  });
  cardEl.addEventListener("keyup", (e) => e.stopPropagation());

  // ================================================================ first-time tips (B2): bottom-centre, 5 s each or a tap
  let tipQ = [], tipT = 0;
  function tips(list) { tipQ = tipQ.concat(list || []); if (!tipEl.classList.contains("on")) nextTip(); }
  function nextTip() {
    clearTimeout(tipT);
    const t = tipQ.shift();
    if (!t) { setCls(tipEl, "on", false); return; }
    tipEl.textContent = t;
    tipEl.classList.remove("on"); void tipEl.offsetWidth; tipEl.classList.add("on"); tipEl.__c_on = true;
    tipT = setTimeout(nextTip, 5000);
  }
  tipEl.addEventListener("pointerdown", (e) => { e.stopPropagation(); nextTip(); });

  // ================================================================ the wig button (A7.4 / A13.2)
  // o: { state: "none" | "ready" | "flying" | "taken" | "cooldown", text, cd (0..1) }
  const wig = {
    set(o) {
      const st = (o && o.state) || "none";
      setHidden(wigB, st === "none");
      setCls(wigB, "off", st !== "ready");
      const cd = o && o.cd > 0 ? Math.round(o.cd * 50) / 50 : 0;
      if (wigB.__cd !== cd) { wigB.__cd = cd; wigB.style.setProperty("--cd", cd); }
      setText(wigTx, (o && o.text) || "");
      setCls(wigTx, "on", !!(o && o.text));
    },
  };

  // ================================================================ jumpscares (A13.7)
  const jsEl = mk(document.body, "div", { id: "aScare", "aria-hidden": "true" });
  const jsCv = mk(jsEl, "canvas", { width: "512", height: "512" });
  const jsLine = mk(document.body, "div", { id: "aScareLine", role: "status" });
  const art = [];
  function scareArt(kind) {
    if (art[kind]) return art[kind];
    const c = document.createElement("canvas");
    c.width = c.height = 512;
    const g = c.getContext("2d");
    if (g) drawScare(g, kind);
    art[kind] = c;
    return c;
  }
  let jsTimer = 0;
  function jumpscare(kind, fromName) {
    kind = Math.max(0, Math.min(3, kind | 0));
    const g = jsCv.getContext("2d");
    if (g) { g.clearRect(0, 0, 512, 512); g.drawImage(scareArt(kind), 0, 0); }
    const calm = P.cos.setting(8);
    jsEl.className = "on " + (calm ? "calm" : "loud");
    void jsEl.offsetWidth;
    jsEl.classList.add("go");
    clearTimeout(jsTimer);
    jsTimer = setTimeout(() => { jsEl.className = ""; }, 1200);
    jsLine.textContent = SCARES[kind].word + " from " + (fromName || "the boss") + " (the boss). Turn jumpscares off in ⚙";
    jsLine.classList.remove("on"); void jsLine.offsetWidth; jsLine.classList.add("on");
    setTimeout(() => jsLine.classList.remove("on"), 3200);
  }

  // ================================================================ the build palette (A13.9)
  const pal = mk(root, "div", { id: "aPal", role: "dialog", "aria-label": "Build" });
  const palTabs = mk(pal, "div", { cls: "ptabs" });
  const palGrid = mk(pal, "div", { cls: "pgrid" });
  const palTools = mk(pal, "div", { cls: "ptools" });
  const palReason = mk(pal, "div", { cls: "preason", "aria-live": "polite" });
  const palCount = mk(pal, "div", { cls: "pcount" });
  const palTip = mk(pal, "div", { cls: "ptip" });
  const side2 = mk(root, "div", { id: "aPalSide" });
  const CATS = [["nature", "NATURE"], ["obby", "OBBY"], ["tools", "TOOLS"]];
  const catBtns = CATS.map(([id, label]) => {
    const b = mk(palTabs, "button", { type: "button", cls: "pcat", "data-cat": id }, label);
    b.addEventListener("click", () => { click(); bcmd("cat", id); });
    return b;
  });
  const tool = (parent, a, label, cls) => { const b = mk(parent, "button", { type: "button", cls: "ptool " + (cls || ""), "data-a": a, "aria-label": label }, label); b.addEventListener("click", () => { click(); bcmd(a); }); return b; };
  tool(palTools, "rotate", "⟳ Rotate"); tool(palTools, "up", "▲ Up"); tool(palTools, "down", "▼ Down"); tool(palTools, "undo", "↶ Undo");
  const delB = tool(palTools, "delete", "🗑 Delete");
  const placeB = tool(palTools, "place", "✔ Place", "big");
  tool(palTools, "close", "✕ Close");
  // phone portrait: ✔ / ⟳ / ▲ / ▼ as a column of 52 px buttons on the right edge above the sheet
  const sPlace = tool(side2, "place", "✔"); tool(side2, "rotate", "⟳"); tool(side2, "up", "▲"); tool(side2, "down", "▼");
  function bcmd(name, arg) { if (B && B.build && B.build.cmd) { try { B.build.cmd(name, arg); } catch (e) { console.error(e); } } }
  let palCards = [], palSt = {};
  const build = {
    // cards: [{ type, name, cat, icon (canvas | null), cap, count }]
    show(cards, st) {
      palCards = cards || [];
      setCls(pal, "on", true); setCls(side2, "on", true);
      setCls(document.body, "abuilding", true);
      paintCards();
      build.set(st || {});
      if (!P.inv.uiBit(8)) { palTip.textContent = "Pick something, then click (or tap ✔) to put it down. R turns it. 🗑 deletes."; setCls(palTip, "on", true); P.inv.setUiBit(8); setTimeout(() => setCls(palTip, "on", false), 9000); }
    },
    // st: { cat, pick, ok, reason, del, count, total, canDelete }
    set(st) {
      const prevCat = palSt.cat;
      palSt = Object.assign(palSt, st || {});
      if (palSt.cat !== prevCat) paintCards();
      toolsNote();
      for (const b of catBtns) setCls(b, "on", b.dataset.cat === palSt.cat);
      for (const c of palGrid.children) setCls(c, "on", c.dataset.type === String(palSt.pick));
      setText(palReason, palSt.ok === false && palSt.reason ? palSt.reason : "");
      setCls(delB, "on", !!palSt.del);
      setHidden(delB, palSt.canDelete === false);
      setText(placeB, palSt.del ? "🗑 Delete" : "✔ Place");
      setCls(placeB, "red", !!palSt.del); setCls(sPlace, "red", !!palSt.del);
      setCls(placeB, "no", palSt.ok === false); setCls(sPlace, "no", palSt.ok === false);
      setText(palCount, palSt.cat === "tools" || palSt.count !== undefined ? "Map: " + (palSt.count | 0) + " / " + (palSt.total || 400) + " pieces" : "");
    },
    hide() { setCls(pal, "on", false); setCls(side2, "on", false); setCls(document.body, "abuilding", false); },
    get isOpen() { return pal.classList.contains("on"); },
    cardCount() { return palGrid.children.length; },
  };
  // the TOOLS tab has no piece cards: one plain sentence says what it is for, so it never looks broken
  let noteEl = null;
  function toolsNote() {
    const want = palSt.cat === "tools";
    if (!want) { if (noteEl) { noteEl.remove(); noteEl = null; } return; }
    if (!noteEl || noteEl.parentNode !== palGrid) { noteEl = mk(palGrid, "div", { cls: "pnote" }); }
    setText(noteEl, palSt.canDelete === false
      ? "🗑 Deleting opens after 5 minutes in the Arena. Until then, build with NATURE or OBBY!"
      : "Press 🗑 Delete, then click or tap a piece to take it away. ↶ Undo puts it back.");
  }
  function paintCards() {
    palGrid.innerHTML = ""; noteEl = null;
    const list = palCards.filter((c) => !palSt.cat || c.cat === palSt.cat);
    list.forEach((c, i) => {
      const b = mk(palGrid, "button", { type: "button", cls: "pcard", "data-type": String(c.type), "aria-label": c.name + (i < 9 ? " (" + (i + 1) + ")" : "") });
      if (c.icon && c.icon.tagName === "CANVAS") { const cv = document.createElement("canvas"); cv.width = cv.height = 44; const g = cv.getContext("2d"); if (g) g.drawImage(c.icon, 0, 0, 44, 44); b.appendChild(cv); }
      else mk(b, "span", { cls: "pi" }, esc(c.emoji || "▢"));
      mk(b, "span", { cls: "pn" }, esc(c.name));
      if (c.cap && c.count >= c.cap * 0.6) mk(b, "span", { cls: "pc" }, (c.count | 0) + "/" + c.cap);
      if (i < 9) mk(b, "i", { cls: "pk" }, String(i + 1));
      b.addEventListener("click", () => { click(); bcmd("pick", c.type); });
    });
  }

  // ================================================================ the arena keyboard (A13.4): ONE capture listener
  const typingTarget = (t) => !!(t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable));
  const eat = (e) => { e.preventDefault(); e.stopPropagation(); };
  let tabHeld = false;
  function onKey(e) {
    if (!B) return;
    if (typingTarget(e.target)) return; // the input owns its keys (main.js ignores them too)
    if (deps.inv && deps.inv.isOpen) return; // invui handles its own keys (Esc closes it)
    if (cardOn) return; // the card's own handler
    const k = e.code;
    if (e.repeat && k !== "PageUp" && k !== "PageDown") { if (k === "Tab") eat(e); return; }
    const top = panels.slice().reverse().find((p) => p.classList.contains("on"));
    if (top) {
      if (k === "Escape") { eat(e); closePanel(top); return; }
      if (k === "Tab" && top === plPanel && tabHeld) { eat(e); return; }
      return; // arrows / Enter / Space / Tab move inside it as usual
    }
    if (build.isOpen) {
      const ctrlZ = (e.ctrlKey || e.metaKey) && k === "KeyZ";
      if (k === "Enter" || k === "NumpadEnter") { eat(e); bcmd("place"); return; }
      if (k === "KeyR") { eat(e); bcmd("rotate"); return; }
      if (/^Digit[1-9]$/.test(k) || /^Numpad[1-9]$/.test(k)) {
        eat(e); const i = +k.slice(-1) - 1; const c = palGrid.children[i]; if (c) bcmd("pick", isNaN(+c.dataset.type) ? c.dataset.type : +c.dataset.type); return;
      }
      if (k === "Tab") { eat(e); const i = CATS.findIndex((c) => c[0] === palSt.cat); bcmd("cat", CATS[(i + (e.shiftKey ? 2 : 1)) % 3][0]); return; }
      if (k === "PageUp") { eat(e); bcmd("up"); return; }
      if (k === "PageDown") { eat(e); bcmd("down"); return; }
      if (k === "KeyX" || k === "Delete") { eat(e); bcmd("delete"); return; }
      if (ctrlZ) { eat(e); bcmd("undo"); return; }
      if (k === "KeyB" || k === "Escape") { eat(e); bcmd("close"); return; }
      if (k === "KeyT") { eat(e); chat.open(); return; }
      if (k === "KeyJ" || k === "KeyK" || k === "KeyL" || k === "KeyF" || k === "KeyQ" || k === "KeyG") { eat(e); return; }
      return;
    }
    if (chat.isOpen) return;
    if (k === "KeyT" || k === "Enter" || k === "NumpadEnter" || k === "Slash") { if (!P.cos.setting(4)) { eat(e); chat.open(); } return; }
    if (k === "Tab") { eat(e); tabHeld = true; players.open(); return; }
    if (k === "KeyP") { if (bossSt.isBoss) { eat(e); boss.toggle(); } return; }
    if (k === "KeyB") { if (powers.build && !room.practice) { eat(e); act("build"); } return; }
    if (k === "KeyV") { if (powers.fly && !room.practice) { eat(e); act("fly"); } return; }
    if (k === "KeyG") { if (!wigB.hidden) { eat(e); act("wig"); } return; }
  }
  function onKeyUp(e) {
    if (!B) return;
    if (e.code === "Tab" && tabHeld) { tabHeld = false; e.preventDefault(); e.stopPropagation(); players.close(); }
  }

  // ================================================================ bind / show
  let shown = false;
  function bind(b) {
    unbind();
    B = b || {};
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("keyup", onKeyUp, true);
    setRoom({ roomNo: 0, players: 0, practice: false, reconnecting: false, moving: false });
    setPowers({ build: false, fly: false, boss: false, flying: false, building: false });
    wig.set({ state: "none" });
    show(true); // bound = shown (the bar hides itself under cinematics: body.nomenu / body.cine)
  }
  function unbind() {
    if (!B) return;
    window.removeEventListener("keydown", onKey, true);
    window.removeEventListener("keyup", onKeyUp, true);
    closeAll(); hideCard(); build.hide(); lost(false);
    tags.set(null); chat.clear(); rows = []; jsPick = new Set();
    tipQ = []; nextTip();
    show(false);
    setFlying(false);
    B = null;
    panelWas = false;
  }
  function show(on) {
    const was = document.body.classList.contains("inarena");
    shown = !!on; setCls(root, "on", shown); setCls(document.body, "inarena", shown);
    if (was !== shown) { try { window.dispatchEvent(new Event("resize")); } catch (e) { /* old browser */ } }   // main.js re-homes the stick
  }
  const aui = {
    // the inventory (opened from the bar) counts as a panel: main.js calls this when it opens / closes in the arena
    syncPanels() { if (B) notifyPanel(); },
    bind, unbind, show, setRoom, setPowers, setFlying, tags, chat, players, openCard, boss, kill, feed, banner,
    showCard, hideCard, lost, tips, jumpscare, wig, build, closeAll,
    get panelOpen() { return anyPanel(); },
    get bound() { return !!B; },
    state() {
      return { bound: !!B, shown, room: Object.assign({}, room), powers: Object.assign({}, powers), chatOpen: chat.isOpen, lines: lines.length,
        card: cardOn ? cardKind : "", panels: panels.filter((p) => p.classList.contains("on")).map((p) => p.id), build: build.isOpen,
        tags: tagPool.filter((t) => t.show).length, compact };
    },
  };
  return aui;
}

// ---------------------------------------------------------------- the four cartoon scares (512 x 512, drawn once)
function drawScare(g, kind) {
  const W = 512;
  g.clearRect(0, 0, W, W);
  const word = (t, col) => {
    g.font = "900 92px 'Arial Black', 'Segoe UI', sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
    g.lineWidth = 16; g.strokeStyle = "#1a1020"; g.strokeText(t, W / 2, 448); g.fillStyle = col; g.fillText(t, W / 2, 448);
  };
  const eye = (x, y, r, col, glow) => {
    g.save(); g.shadowColor = glow; g.shadowBlur = 30; g.fillStyle = col; g.beginPath(); g.ellipse(x, y, r, r * 0.8, 0, 0, Math.PI * 2); g.fill(); g.restore();
    g.fillStyle = "#fff"; g.beginPath(); g.arc(x - r * 0.3, y - r * 0.3, r * 0.22, 0, Math.PI * 2); g.fill();
  };
  if (kind === 0) {
    // WIZARD BOO: purple hat, wild eyebrows, glowing eyes, a huge white beard, mouth wide open
    g.fillStyle = "#f2c9a0"; g.beginPath(); g.ellipse(256, 230, 150, 160, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#5b2a9e"; g.beginPath(); g.moveTo(80, 150); g.lineTo(256, -10); g.lineTo(432, 150); g.closePath(); g.fill();
    g.fillStyle = "#ffd23f"; for (const [x, y] of [[220, 80], [290, 110], [250, 130]]) { g.beginPath(); g.arc(x, y, 9, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = "#4a1f86"; g.fillRect(60, 140, 392, 30);
    g.fillStyle = "#ffffff"; g.beginPath(); g.moveTo(110, 250); g.quadraticCurveTo(70, 470, 256, 420); g.quadraticCurveTo(442, 470, 402, 250); g.quadraticCurveTo(256, 330, 110, 250); g.fill();
    g.strokeStyle = "#e9e3f3"; g.lineWidth = 6; for (let i = 0; i < 7; i++) { g.beginPath(); g.moveTo(150 + i * 35, 300); g.quadraticCurveTo(140 + i * 37, 370, 160 + i * 32, 420); g.stroke(); }
    g.fillStyle = "#2a1b0a"; g.save(); g.translate(185, 190); g.rotate(-0.4); g.fillRect(-45, -10, 90, 20); g.restore(); g.save(); g.translate(327, 190); g.rotate(0.4); g.fillRect(-45, -10, 90, 20); g.restore();
    eye(190, 228, 26, "#fff36b", "#fff36b"); eye(322, 228, 26, "#fff36b", "#fff36b");
    g.fillStyle = "#3a0f1a"; g.beginPath(); g.ellipse(256, 330, 52, 44, 0, 0, Math.PI * 2); g.fill();
    word("BOO!", "#c9a3ff");
  } else if (kind === 1) {
    // ROBOT BABY: a round metal head with a bonnet antenna and two red laser eyes
    g.fillStyle = "#c9ced8"; g.beginPath(); g.arc(256, 230, 165, 0, Math.PI * 2); g.fill();
    g.strokeStyle = "#8d94a3"; g.lineWidth = 8; g.beginPath(); g.arc(256, 230, 165, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = "#8d94a3"; g.lineWidth = 6; g.beginPath(); g.moveTo(256, 66); g.lineTo(256, 20); g.stroke();
    g.fillStyle = "#ff3b3b"; g.beginPath(); g.arc(256, 18, 14, 0, Math.PI * 2); g.fill();
    for (const s of [-1, 1]) { g.fillStyle = "#9aa1ae"; g.beginPath(); g.arc(256 + s * 170, 230, 30, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = "#2b2f3a"; g.fillRect(140, 170, 232, 90);
    eye(200, 215, 30, "#ff2a2a", "#ff0000"); eye(312, 215, 30, "#ff2a2a", "#ff0000");
    g.save(); g.globalAlpha = 0.5; g.strokeStyle = "#ff2a2a"; g.lineWidth = 14; g.beginPath(); g.moveTo(200, 215); g.lineTo(60, 512); g.moveTo(312, 215); g.lineTo(452, 512); g.stroke(); g.restore();
    g.fillStyle = "#ff9ec2"; g.beginPath(); g.arc(256, 320, 28, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#fff"; g.fillRect(244, 300, 24, 40);
    word("BEEP!", "#ff5a5a");
  } else if (kind === 2) {
    // MAGMA ROAR: a dark lava-rock face with glowing cracks and a roaring mouth
    const gr = g.createRadialGradient(256, 240, 40, 256, 240, 260); gr.addColorStop(0, "#ff9d2a"); gr.addColorStop(1, "rgba(255,90,16,0)");
    g.fillStyle = gr; g.fillRect(0, 0, W, W);
    g.fillStyle = "#2a1a14"; g.beginPath(); g.moveTo(100, 120); g.lineTo(190, 40); g.lineTo(320, 50); g.lineTo(420, 130); g.lineTo(440, 300); g.lineTo(360, 400); g.lineTo(150, 400); g.lineTo(70, 290); g.closePath(); g.fill();
    g.strokeStyle = "#ff7a1a"; g.lineWidth = 6; g.lineCap = "round";
    for (const L of [[130, 150, 180, 210, 160, 260], [380, 140, 340, 200, 370, 250], [200, 90, 240, 130, 290, 100], [120, 320, 170, 350, 150, 380]]) { g.beginPath(); g.moveTo(L[0], L[1]); g.lineTo(L[2], L[3]); g.lineTo(L[4], L[5]); g.stroke(); }
    eye(190, 200, 28, "#ffd040", "#ff8a00"); eye(322, 200, 28, "#ffd040", "#ff8a00");
    g.fillStyle = "#ffcf40"; g.beginPath(); g.moveTo(170, 280); g.quadraticCurveTo(256, 430, 342, 280); g.quadraticCurveTo(256, 310, 170, 280); g.fill();
    g.fillStyle = "#fff4d6"; for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(190 + i * 33, 286); g.lineTo(205 + i * 33, 312); g.lineTo(220 + i * 33, 288); g.fill(); }
    word("ROAAAR!", "#ffb020");
  } else {
    // GIANT PLATYPUS: a huge bill snapping shut at the camera
    g.fillStyle = "#8a5a35"; g.beginPath(); g.ellipse(256, 120, 220, 120, 0, 0, Math.PI * 2); g.fill();
    eye(150, 90, 22, "#1a1a1a", "rgba(0,0,0,0)"); eye(362, 90, 22, "#1a1a1a", "rgba(0,0,0,0)");
    g.fillStyle = "#3b3b45"; g.beginPath(); g.moveTo(40, 170); g.quadraticCurveTo(256, 120, 472, 170); g.quadraticCurveTo(500, 260, 430, 270); g.lineTo(82, 270); g.quadraticCurveTo(12, 260, 40, 170); g.fill();
    g.fillStyle = "#26262e"; for (const x of [210, 302]) { g.beginPath(); g.ellipse(x, 190, 14, 8, 0, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = "#5c1f2e"; g.fillRect(82, 270, 348, 50);
    g.fillStyle = "#3b3b45"; g.beginPath(); g.moveTo(82, 320); g.lineTo(430, 320); g.quadraticCurveTo(480, 330, 440, 380); g.quadraticCurveTo(256, 410, 72, 380); g.quadraticCurveTo(32, 330, 82, 320); g.fill();
    word("QUACK?!", "#7ee0ff");
  }
}
