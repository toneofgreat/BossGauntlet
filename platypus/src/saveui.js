// saveui.js - everything the player sees of the save system (src/save.js), on top of ui.js:
//   main screen: "Save code" and "Restore save" buttons, and a small note card (backup restored / cannot save here /
//   your first save code); the SAVE dialog (the code, copy code, copy save link, the backup state, RESTORE A SAVE);
//   a "Your save code / I have a save code" line inside the name dialog; the save code on the first COMPLETE card;
//   CONTINUE / START OVER for a level left in the middle; the "screen stopped" cover for a lost WebGL context.
// Keyboard, mouse and touch: every control is a real <button>/<input>; Escape closes, Enter restores, 1 / 2 pick.
const ENT = { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ENT[c]);

export function installSaveUI(ui, deps) {
  const { save, progress, online } = deps;
  const click = () => { try { if (deps.click) deps.click(); } catch (e) { /* ignore */ } };
  const $ = (id) => document.getElementById(id);
  const start = $("start");
  const mk = (parent, tag, attrs, html) => {
    const d = document.createElement(tag);
    if (attrs) for (const k in attrs) { if (k === "cls") d.className = attrs[k]; else d.setAttribute(k, attrs[k]); }
    if (html !== undefined) d.innerHTML = html;
    if (parent) parent.appendChild(d);
    return d;
  };
  const stop = (e) => e.stopPropagation();

  // ---------- main-screen buttons ----------
  const row = mk(start, "div", { id: "saveRow" });
  const saveBtn = mk(row, "button", { id: "saveBtn", cls: "mbtn", type: "button", "aria-label": "Your save code" }, '<span class="ico" aria-hidden="true">&#128190;</span><span class="lab">Save code</span>');
  const restoreBtn = mk(row, "button", { id: "restoreBtn", cls: "mbtn", type: "button", "aria-label": "Restore save" }, '<span class="ico" aria-hidden="true">&#8634;</span><span class="lab">Restore save</span>');
  saveBtn.addEventListener("click", (e) => { stop(e); click(); openSave(); });
  restoreBtn.addEventListener("click", (e) => { stop(e); click(); openSave({ focus: "restore" }); });

  // ---------- the note card on the main screen ----------
  const note = mk(start, "div", { id: "saveNote", role: "status" }, '<button class="x" type="button" aria-label="Close">&#10005;</button><div class="t"></div><button class="lnk" type="button">See my save code</button>');
  const noteT = note.querySelector(".t");
  note.querySelector(".x").addEventListener("click", (e) => { stop(e); click(); note.classList.remove("on"); });
  note.querySelector(".lnk").addEventListener("click", (e) => { stop(e); click(); note.classList.remove("on"); openSave(); });
  // (on a short phone the link is hidden to keep the card small: the card itself opens the save dialog)
  noteT.addEventListener("click", (e) => { stop(e); click(); note.classList.remove("on"); openSave(); });
  let noteKind = "";
  function showNote(kind, html) { noteKind = kind; noteT.innerHTML = html; note.classList.add("on"); note.classList.toggle("warn", kind === "fail"); }

  // ---------- the SAVE dialog ----------
  const dlg = mk(document.body, "div", { id: "saveDlg", cls: "modal", role: "dialog", "aria-modal": "true", "aria-labelledby": "saveTtl" },
    '<div class="mcard"><h2 id="saveTtl">YOUR SAVE CODE</h2>' +
    '<p class="sub">Your levels and your name are saved on this device. This code brings them back on <b>any</b> device - take a photo of it or write it down.</p>' +
    '<div class="scode" id="saveCode" aria-live="polite"></div>' +
    '<div class="srow"><button class="bbtn" id="saveCopy" type="button">Copy code</button><button class="bbtn" id="saveLink" type="button">Copy save link</button></div>' +
    '<div class="sstat" id="saveStat"></div>' +
    '<hr><h2>RESTORE A SAVE</h2><p class="sub" id="restoreSub">Played before, on this or another device? Type your save code.</p>' +
    '<div class="nrow"><input id="restoreIn" type="text" maxlength="400" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="go" placeholder="PLATY-XXXX-XXXX-XXXX" aria-describedby="restoreHint">' +
    '<button class="pri" id="restoreGo" type="button">Restore</button></div>' +
    '<div id="restoreHint" aria-live="polite"></div>' +
    '<div class="mbtns"><button class="sec" id="saveNewName" type="button">Pick a new name</button><button class="pri" id="saveClose" type="button">Done</button></div></div>');
  const codeEl = $("saveCode"), statEl = $("saveStat"), rIn = $("restoreIn"), rHint = $("restoreHint"), rGo = $("restoreGo"), rSub = $("restoreSub"), newNameBtn = $("saveNewName");
  let focusBack = null, busy = false;
  function paintCode() {
    codeEl.textContent = save.code;
    const st = save.status;
    let s;
    if (st.local === "failed") s = '<span class="bad">This device could not save your game. Keep this code safe!</span>';
    else if (st.cloud === "synced") s = '<span class="good">&#10003; Saved on this device and backed up online</span>';
    else s = '<span>&#10003; Saved on this device</span>';
    statEl.innerHTML = s;
    if (nsCode) nsCode.textContent = save.code;
  }
  function openSave(o) {
    o = o || {};
    focusBack = document.activeElement;
    paintCode();
    rHint.textContent = ""; rHint.className = "";
    rIn.value = o.prefill || "";
    rSub.innerHTML = o.message ? esc(o.message) : "Played before, on this or another device? Type your save code.";
    rSub.classList.toggle("bad", !!o.message);
    newNameBtn.style.display = o.newName ? "" : "none";
    dlg.classList.add("on");
    setTimeout(() => {
      try { if (o.focus === "restore" || o.prefill) { rIn.focus(); rIn.select(); } else $("saveClose").focus(); } catch (e) { /* ignore */ }
    }, 30);
    if (save.syncCloud) save.syncCloud().then(() => { if (dlg.classList.contains("on")) paintCode(); });
  }
  function closeSave() {
    if (!dlg.classList.contains("on")) return;
    dlg.classList.remove("on");
    try { if (focusBack && focusBack.focus) focusBack.focus(); } catch (e) { /* ignore */ }
  }
  function hintR(text, kind) { rHint.textContent = text; rHint.className = kind || ""; rIn.classList.toggle("bad", kind === "bad"); }
  async function doRestore() {
    if (busy) return;
    const v = rIn.value.trim();
    if (!v) { hintR("Type the code first: it starts with PLATY", "bad"); return; }
    click();
    busy = true; rGo.disabled = true;
    hintR("Looking for your save...", "");
    let r;
    try { r = await save.restore(v); } catch (e) { r = { ok: false, reason: "typo" }; }
    busy = false; rGo.disabled = false;
    if (!r.ok) { hintR("That code does not look right - check each letter and try again", "bad"); return; }
    const lv = progress.unlocked > 1 ? "You can play up to Level " + progress.unlocked + "." : "";
    let msg = (r.name ? "Welcome back, " + r.name + "! " : "Your save is back! ") + lv;
    if (r.applied !== "cloud" && !r.name && r.reason === "network") msg += " (Your name comes back next time you are online.)";
    if (r.applied === "offline") msg += " (Minigames come back when you are online.)";
    hintR(msg, "good");
    // start again with the restored identity everywhere (names, boards): the save is already written
    setTimeout(() => {
      try { history.replaceState(null, "", location.pathname + location.search); } catch (e) { /* ignore */ }
      try { location.reload(); } catch (e) { /* ignore */ }
    }, 1700);
  }
  rGo.addEventListener("click", (e) => { stop(e); doRestore(); });
  rIn.addEventListener("keydown", (e) => {
    stop(e);
    if (e.key === "Enter") { e.preventDefault(); doRestore(); }
    else if (e.key === "Escape") { e.preventDefault(); closeSave(); }
  });
  rIn.addEventListener("keyup", stop);
  rIn.addEventListener("input", () => { if (rIn.classList.contains("bad")) hintR("", ""); });
  $("saveClose").addEventListener("click", (e) => { stop(e); click(); closeSave(); });
  newNameBtn.addEventListener("click", (e) => { stop(e); click(); closeSave(); ui.openNameDialog({ message: "Pick a new name" }); });
  dlg.addEventListener("pointerdown", (e) => { if (e.target === dlg) closeSave(); });
  function copyText(text, btn) {
    const done = (ok) => { const t = btn.textContent; btn.textContent = ok ? "Copied!" : "Select and copy it"; setTimeout(() => { btn.textContent = t; }, 1600); };
    const fallback = () => {
      try {
        const ta = mk(document.body, "textarea", { readonly: "", "aria-hidden": "true" });
        ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0"; ta.select();
        const ok = document.execCommand("copy"); ta.remove(); done(ok);
      } catch (e) { done(false); }
    };
    try { if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text).then(() => done(true), fallback); return; } } catch (e) { /* fall back */ }
    fallback();
  }
  $("saveCopy").addEventListener("click", (e) => { stop(e); click(); copyText(save.code, e.currentTarget); });
  $("saveLink").addEventListener("click", (e) => { stop(e); click(); copyText(location.origin + location.pathname + "#save=" + save.longCode(), e.currentTarget); });

  // ---------- the name dialog: the code, and "I have a save code" ----------
  let nsCode = null;
  const nameHintEl = $("nameHint");
  if (nameHintEl && nameHintEl.parentNode) {
    const ns = mk(null, "div", { id: "nameSave" + "Row", cls: "nsave" }, 'Your save code: <b class="c"></b> <button class="lnk" type="button">I have a save code</button>');
    nameHintEl.parentNode.insertBefore(ns, nameHintEl.nextSibling);
    nsCode = ns.querySelector(".c");
    ns.querySelector(".lnk").addEventListener("click", (e) => { stop(e); click(); ui.closeNameDialog(); openSave({ focus: "restore" }); });
  }

  // ---------- the first COMPLETE card: the code, once ----------
  const vicRun = $("vicRun") || $("vicSub");
  const vicCode = mk(null, "div", { id: "vicCode" });
  if (vicRun && vicRun.parentNode) vicRun.parentNode.insertBefore(vicCode, vicRun.nextSibling);
  function firstWin() {
    vicCode.innerHTML = 'Your save code: <b>' + esc(save.code) + '</b><br><span>take a photo of it - it brings your game back on any device</span>';
    vicCode.classList.add("on");
    showNote("first", 'Your save code: <b>' + esc(save.code) + '</b> - take a photo of it!');
  }

  // ---------- CONTINUE or START OVER ----------
  const pick = mk(document.body, "div", { id: "resumePick", role: "group", "aria-label": "Continue or start over" },
    '<button class="cnt" type="button"><span class="k">1</span>&#9654; CONTINUE</button><button class="ovr" type="button"><span class="k">2</span>START OVER</button>');
  let pickCb = null;
  function closePick() { pick.classList.remove("on"); pickCb = null; }
  function choose(cont) { const cb = pickCb; closePick(); if (cb) { click(); cb(cont); } }
  pick.firstChild.addEventListener("click", (e) => { stop(e); choose(true); });
  pick.lastChild.addEventListener("click", (e) => { stop(e); choose(false); });
  // anchorEl (optional, MINIGAMES.md A4): the circle to sit under (a minigame circle); default the level circle n
  function chooseResume(n, cb, anchorEl) {
    const b = anchorEl || ui.el.lvl[n - 1];
    const r = b ? b.getBoundingClientRect() : { left: window.innerWidth / 2, width: 0, bottom: window.innerHeight / 2, top: window.innerHeight / 2 };
    pickCb = cb;
    pick.classList.add("on");
    const w = pick.offsetWidth || 260;
    const x = Math.max(w / 2 + 8, Math.min(window.innerWidth - w / 2 - 8, r.left + r.width / 2));
    let y = r.bottom + 18;
    if (y + 56 > window.innerHeight) y = r.top - 66;
    pick.style.left = x + "px"; pick.style.top = y + "px";
    setTimeout(() => { try { pick.firstChild.focus(); } catch (e) { /* ignore */ } }, 30);
  }
  window.addEventListener("keydown", (e) => {
    if (pick.classList.contains("on")) {
      if (e.code === "Digit1" || e.code === "Numpad1") { e.preventDefault(); e.stopPropagation(); choose(true); }
      else if (e.code === "Digit2" || e.code === "Numpad2") { e.preventDefault(); e.stopPropagation(); choose(false); }
      else if (e.key === "Escape") { e.preventDefault(); closePick(); }
    } else if (e.key === "Escape" && dlg.classList.contains("on")) { e.preventDefault(); closeSave(); }
  }, true);
  if (ui.onMenuScroll) ui.onMenuScroll(() => { if (pick.classList.contains("on")) closePick(); }); // never drifts away from its circle
  window.addEventListener("pointerdown", (e) => { if (pick.classList.contains("on") && !pick.contains(e.target) && !(e.target.closest && e.target.closest(".lvl"))) closePick(); }, true);
  // a level circle with a game in the middle wears a small "continue" badge
  function paintBadges() {
    const c = progress.current;
    for (let i = 0; i < ui.el.lvl.length; i++) ui.el.lvl[i].classList.toggle("resume", !!c && c.lv === i + 1);
  }

  // ---------- a lost WebGL context ----------
  const lost = mk(document.body, "div", { id: "glLost", role: "alertdialog", "aria-live": "assertive" }, '<div class="mcard"><h2>ONE MOMENT</h2><p class="sub">The screen is coming back...</p><button class="pri" type="button">Tap to continue</button></div>');
  lost.querySelector("button").addEventListener("click", () => {
    try { save.flush(); } catch (e) { /* ignore */ }
    try { history.replaceState(null, "", location.pathname + location.search); } catch (e) { /* ignore */ }
    location.reload();
  });
  // on: true (waiting) | "reload" (it did not come back: offer the reload, the game is saved) | false
  function contextLost(on) {
    lost.classList.toggle("on", !!on);
    lost.classList.toggle("reload", on === "reload");
    lost.querySelector("h2").textContent = on === "reload" ? "THE SCREEN STOPPED" : "ONE MOMENT";
    lost.querySelector(".sub").textContent = on === "reload" ? "Don't worry - your game is saved. Tap the button and you go on where you were." : "The screen is coming back...";
  }

  // ---------- the name is taken: is it you? ----------
  function openTaken(name) {
    openSave({ focus: "restore", newName: true, message: 'Someone else has the name "' + (name || "") + '" now. If it was you on another device, type your save code here to get it back.' });
  }

  // ---------- keep everything in step with the save ----------
  const showMenu0 = ui.showMenu;
  const sig = () => progress.unlocked + ":" + progress.beaten.join("");
  let shownSig = "";
  ui.showMenu = (p, o) => { showMenu0(p, o); shownSig = sig(); paintBadges(); closePick(); vicCode.classList.remove("on"); };
  function onSave() {
    paintCode();
    paintBadges();
    try { ui.refreshMenu(); } catch (e) { /* ignore */ }
    const st = save.status;
    if (st.local === "failed" && noteKind !== "fail") showNote("fail", '<b>This device could not save your game!</b> Keep your save code: <b>' + esc(save.code) + '</b>');
  }
  save.onChange(() => {
    // the IndexedDB / cloud copy brought more back: the menu shows it at once
    onSave();
    try {
      if (!document.body.classList.contains("playing") && !start.classList.contains("go") && sig() !== shownSig) ui.showMenu(progress);
    } catch (e) { /* ignore */ }
  });
  paintCode();
  paintBadges();
  {
    const st = save.status;
    if (st.local === "failed") showNote("fail", '<b>This device could not save your game!</b> Keep your save code: <b>' + esc(save.code) + '</b>');
    else if (st.restoredFrom) showNote("back", "Your game was brought back from a backup copy.");
  }
  save.ready().then(() => {
    const st = save.status;
    if (st.restoredFrom && noteKind !== "fail" && noteKind !== "back") showNote("back", "Your game was brought back from a backup copy.");
  });
  // links: #save=<code or save link> opens RESTORE prefilled (the player presses Restore); #carry= (the http -> https
  // move) merges at once, but only when this browser started that move (save.carryIn checks its one-time nonce)
  try {
    const h = location.hash || "";
    if (/^#carry=/.test(h)) {
      save.carryIn(h);
      history.replaceState(null, "", location.pathname + location.search);
      onSave();
    } else if (/^#save=/.test(h)) {
      const v = decodeURIComponent(h.slice(6));
      setTimeout(() => openSave({ focus: "restore", prefill: v, message: "Restore this save? Press Restore to bring it back on this device." }), 60);
    }
  } catch (e) { /* ignore */ }

  const api = { openSave, closeSave, chooseResume, closePick, firstWin, contextLost, openTaken, paintBadges, showNote };
  Object.defineProperty(api, "saveOpen", { get: () => dlg.classList.contains("on") });
  Object.defineProperty(api, "resumeOpen", { get: () => pick.classList.contains("on") });
  return api;
}
