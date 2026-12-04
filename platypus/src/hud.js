// hud.js - HUD pieces for levels 6-11, added onto the object made by ui.js (ENGINE file, see LEVELS2.md A7).
// Health bar, ammo / potion chips, army counter, checkpoint toast, boss bar with phases, stealth "seen"
// meter, flight instruments, charge bar, direction ping, visor + target markers, and the extra round
// ability buttons (potion, scream, fire, down). The CSS lives in index.html ("story HUD 2").
// Every setter caches what it last wrote: calling one each frame with an unchanged value touches no DOM.

const SVG = {
  potion: '<svg class="ic" viewBox="0 0 32 32"><path d="M13 4h6v2l-1 1v5.200l6.200 10.600A3.500 3.500 0 0 1 21.200 28H10.800a3.500 3.500 0 0 1-3-5.200L14 12.200V7l-1-1V4z" fill="#fff" stroke="rgba(20,70,40,.4)" stroke-width="1" stroke-linejoin="round"/><path d="M10.600 21h10.800l1.500 2.600a1.600 1.600 0 0 1-1.400 2.400H10.500a1.600 1.600 0 0 1-1.400-2.400L10.600 21z" fill="rgba(60,200,120,.9)"/></svg>',
  scream: '<svg class="ic" viewBox="0 0 32 32"><path d="M5 13h5l7-6v18l-7-6H5v-6z" fill="#fff" stroke="rgba(90,20,90,.35)" stroke-width="1" stroke-linejoin="round"/><path d="M21 11c1.800 1.300 2.800 3 2.800 5s-1 3.700-2.800 5M24.500 7.500C27.300 9.600 29 12.600 29 16s-1.700 6.400-4.500 8.500" fill="none" stroke="#fff" stroke-width="2.200" stroke-linecap="round"/></svg>',
  fire: '<svg class="ic" viewBox="0 0 32 32"><circle cx="16" cy="16" r="8.500" fill="none" stroke="#fff" stroke-width="2.200"/><path d="M16 3v7M16 22v7M3 16h7M22 16h7" stroke="#fff" stroke-width="2.200" stroke-linecap="round"/><circle cx="16" cy="16" r="2" fill="#fff"/></svg>',
  down: '<svg class="ic" viewBox="0 0 32 32"><path d="M16 27 5 15h6.500V5h9v10H27L16 27z" fill="currentColor"/></svg>',
  eye: '<svg viewBox="0 0 32 20"><path d="M1.500 10C5 4 10 1.500 16 1.500S27 4 30.500 10C27 16 22 18.500 16 18.500S5 16 1.500 10z" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linejoin="round"/><circle class="pupil" cx="16" cy="10" r="4.200" fill="currentColor"/></svg>',
  paw: '<svg class="ico" viewBox="0 0 24 24"><ellipse cx="12" cy="15.500" rx="5.200" ry="4.300"/><circle cx="5.600" cy="10" r="2.300"/><circle cx="9.700" cy="6.300" r="2.300"/><circle cx="14.300" cy="6.300" r="2.300"/><circle cx="18.400" cy="10" r="2.300"/></svg>',
  flask: '<svg class="ico" viewBox="0 0 24 24"><path d="M9.500 2.500h5v1.600l-.8.800v4l5 8.600A2.800 2.800 0 0 1 16.300 21.500H7.700a2.800 2.800 0 0 1-2.400-4l5-8.600v-4l-.8-.8V2.500z"/></svg>',
  bullet: '<svg class="ico" viewBox="0 0 24 24"><path d="M9 21V9.500C9 6 10.500 3.500 12 2c1.500 1.500 3 4 3 7.500V21H9z"/></svg>',
};

export function extendUI(ui) {
  const hud = document.getElementById("hud");
  const topleft = document.getElementById("topleft");
  const topmid = document.getElementById("topmid");
  const abilities = document.getElementById("abilities");
  const mk = (parent, tag, id, cls, html, before) => {
    const d = document.createElement(tag);
    if (id) d.id = id;
    if (cls) d.className = cls;
    if (html) d.innerHTML = html;
    parent.insertBefore(d, before || null);
    return d;
  };
  const restart = (node, cls) => { node.classList.remove(cls); void node.offsetWidth; node.classList.add(cls); };
  const q = (v, n) => Math.round(Math.max(0, Math.min(1, v)) * n) / n;
  const el = ui.el;

  // ---------- health bar (top-left, right under the hearts) ----------
  const health = mk(topleft, "div", "health", "meter", '<svg class="ico" viewBox="0 0 24 24"><path d="M12 21s-7.500-4.700-9.600-9.300C.9 8.200 2.800 4.500 6.500 4.500c2.200 0 3.900 1.100 5.500 3.200 1.600-2.100 3.300-3.200 5.500-3.200 3.700 0 5.600 3.700 4.100 7.200C19.500 16.300 12 21 12 21z"/></svg><div class="bar"><div class="fill"></div></div><span class="lab">Health</span>', el.coins);
  const healthFill = health.querySelector(".fill"), healthLab = health.querySelector(".lab");
  let healthLast = -1, healthLabel = "Health";
  // frac 0..1 (null hides). The bar flashes and the red vignette pulses when it drops.
  function setHealth(frac, label) {
    if (frac === null || frac === undefined) { if (healthLast !== -1 || health.classList.contains("on")) { health.classList.remove("on", "low"); healthLast = -1; flow(); } return; }
    const f = q(frac, 100);
    if (label !== undefined && label !== null && label !== healthLabel) { healthLabel = label; healthLab.textContent = label; }
    if (!health.classList.contains("on")) { health.classList.add("on"); flow(); }
    if (f === healthLast) return;
    if (f < healthLast) { restart(health, "hit"); hurtFlash(); }
    healthLast = f;
    healthFill.style.transform = "scaleX(" + f + ")";
    health.classList.toggle("low", f <= 0.3);
  }
  let hurtT = 0;
  function hurtFlash() { el.hurt.classList.add("on"); hurtT = 0.12; }

  // ---------- counters: potions, ammo, army ----------
  function chip(id, icon) {
    const c = mk(topleft, "div", id, "chip chip2", icon + '<span class="v">0</span><span class="mx"></span>', document.getElementById("friend"));
    const v = c.querySelector(".v"), mx = c.querySelector(".mx");
    let last = null, lastMax = null;
    return (n, max) => {
      if (n === null || n === undefined) { if (c.classList.contains("on")) { c.classList.remove("on", "empty"); flow(); } last = null; return; }
      if (!c.classList.contains("on")) { c.classList.add("on"); flow(); }
      const m = max === undefined || max === null ? "" : "/" + max;
      if (m !== lastMax) { lastMax = m; mx.textContent = m; }
      const t = n === Infinity ? "∞" : String(n | 0);
      if (t === last) return;
      const pop = last !== null;
      last = t;
      v.textContent = t;
      c.classList.toggle("empty", n <= 0);
      if (pop) restart(c, "pop");
    };
  }
  const setPotions = chip("potions", SVG.flask);
  const setBullets = chip("ammo", SVG.bullet);
  // kind: "potion" | "ammo"; n null hides; n may be Infinity; max optional ("3/5")
  function setAmmo(kind, n, max) { (kind === "potion" ? setPotions : setBullets)(n, max); }

  const army = mk(topleft, "div", "army", "chip chip2", SVG.paw + '<span class="v">0</span><span class="lab">Army</span>', document.getElementById("friend"));
  const armyV = army.querySelector(".v"), armyLab = army.querySelector(".lab");
  let armyLast = null, armyLabel = "Army";
  // n null hides. Pops green when it grows, shakes red when it shrinks.
  function setArmy(n, label) {
    if (n === null || n === undefined) { if (army.classList.contains("on")) { army.classList.remove("on"); flow(); } armyLast = null; return; }
    if (label !== undefined && label !== null && label !== armyLabel) { armyLabel = label; armyLab.textContent = label; }
    if (!army.classList.contains("on")) { army.classList.add("on"); flow(); }
    n |= 0;
    if (n === armyLast) return;
    if (armyLast !== null) restart(army, n > armyLast ? "pop" : "lose");
    armyLast = n;
    armyV.textContent = n;
  }

  // body.hud2 = the health bar or a counter is showing (phones re-flow the top of the HUD, see index.html)
  let hud2 = false;
  function flow() {
    const on = health.classList.contains("on") || army.classList.contains("on") || !!document.querySelector("#potions.on, #ammo.on");
    if (on !== hud2) { hud2 = on; document.body.classList.toggle("hud2", on); }
  }

  // ---------- checkpoint toast ----------
  const cp = mk(hud, "div", "cpToast", "", '<i></i><span></span>');
  const cpTxt = cp.lastChild;
  let cpT = 0;
  function checkpoint(label, secs) {
    cpTxt.textContent = label || "Checkpoint";
    restart(cp, "on");
    cpT = secs || 2.2;
  }

  // ---------- boss bar ----------
  const bossEl = mk(topmid, "div", "boss", "", '<div class="name"></div><div class="bar"><div class="lag"></div><div class="fill"></div><div class="ticks"></div></div><div class="pips"></div>');
  const bossName = bossEl.querySelector(".name"), bossFill = bossEl.querySelector(".fill"), bossLag = bossEl.querySelector(".lag"),
    bossTicks = bossEl.querySelector(".ticks"), bossPips = bossEl.querySelector(".pips");
  let bossFrac = -1, bossPhases = 0, bossPhase = -1;
  const boss = {
    // name: text over the bar; phases: how many phases (tick marks split the bar evenly, one pip per phase)
    show(name, phases) {
      bossName.textContent = name || "";
      phases = Math.max(1, phases | 0 || 1);
      if (phases !== bossPhases) {
        bossPhases = phases;
        let t = "", p = "";
        for (let i = 1; i < phases; i++) t += '<i style="left:' + ((i / phases) * 100).toFixed(2) + '%"></i>';
        for (let i = 0; i < phases; i++) p += "<i></i>";
        bossTicks.innerHTML = t;
        bossPips.innerHTML = p;
      }
      bossFrac = -1; bossPhase = -1;
      boss.set(1); boss.phase(0);
      bossEl.classList.add("on");
    },
    // frac of TOTAL health 0..1
    set(frac) {
      const f = q(frac, 400);
      if (f === bossFrac) return;
      if (f < bossFrac) restart(bossEl, "hit");
      bossFrac = f;
      bossFill.style.transform = bossLag.style.transform = "scaleX(" + f + ")";
    },
    // i = 0-based phase now running (earlier pips go dark, the bar changes colour, a flash)
    phase(i) {
      i |= 0;
      if (i === bossPhase) return;
      const first = bossPhase < 0;
      bossPhase = i;
      bossEl.dataset.phase = String(Math.min(3, i));
      const kids = bossPips.children;
      for (let k = 0; k < kids.length; k++) kids[k].className = k < i ? "gone" : k === i ? "cur" : "";
      if (!first) restart(bossEl, "phase");
    },
    hide() { bossEl.classList.remove("on", "hit", "phase"); },
    get on() { return bossEl.classList.contains("on"); },
  };

  // ---------- stealth "seen" meter ----------
  const seen = mk(topmid, "div", "seen", "", SVG.eye + '<div class="bar"><div class="fill"></div></div><span class="lab"></span>');
  const seenFill = seen.querySelector(".fill"), seenLab = seen.querySelector(".lab");
  let seenLast = -1, seenState = "";
  const SEEN_TXT = { hidden: "Hidden", suspicious: "Careful...", spotted: "SPOTTED!" };
  // frac 0..1 = how close the most alert watcher is to spotting you (null hides); state "hidden" | "suspicious" | "spotted"
  function setSeen(frac, state) {
    if (frac === null || frac === undefined) { seen.className = ""; seenLast = -1; seenState = ""; return; }
    const f = q(frac, 50);
    state = state || (f >= 1 ? "spotted" : f > 0.02 ? "suspicious" : "hidden");
    if (state !== seenState) { seenState = state; seen.className = "on " + state; seenLab.textContent = SEEN_TXT[state] || ""; }
    if (f !== seenLast) { seenLast = f; seenFill.style.transform = "scaleX(" + f + ")"; }
  }

  // ---------- flight instruments ----------
  const fl = mk(hud, "div", "flight", "", '<div class="alt"><div class="tape"><i class="gnd"></i><i class="mk"></i></div><div class="num"><b class="av">0</b><span>ALT m</span></div></div>' +
    '<div class="col"><div class="num"><b class="sv">0</b><span>SPEED</span></div><div class="vs"><i></i></div><div class="hull"><div class="fill"></div></div><span class="hl">HULL</span></div><div class="warn"></div>');
  const flAv = fl.querySelector(".av"), flSv = fl.querySelector(".sv"), flMk = fl.querySelector(".mk"), flVs = fl.querySelector(".vs i"),
    flHull = fl.querySelector(".hull .fill"), flWarn = fl.querySelector(".warn");
  const flLast = { alt: -1, spd: -1, mk: -1, vs: -99, hull: -1, warn: "" };
  const flight = {
    show(on) { fl.classList.toggle("on", !!on); if (!on) { flLast.warn = ""; flWarn.textContent = ""; fl.classList.remove("warning"); } },
    // alt: metres above the ground; speed m/s; vs: vertical speed m/s (+ up); hull 0..1; warn: short text or null ("PULL UP", "WIRES", "TOO FAST")
    // ceiling: the altitude at the top of the tape (default 40)
    set(alt, speed, vs, hull, warn, ceiling) {
      const a = Math.max(0, Math.round(alt)), s = Math.max(0, Math.round(speed));
      if (a !== flLast.alt) { flLast.alt = a; flAv.textContent = a; }
      if (s !== flLast.spd) { flLast.spd = s; flSv.textContent = s; }
      const m = q(alt / (ceiling || 40), 60);
      if (m !== flLast.mk) { flLast.mk = m; flMk.style.transform = "translate3d(0," + (-m * 96).toFixed(1) + "px,0)"; fl.classList.toggle("low", alt < 2.5); }
      const v = Math.round(Math.max(-1, Math.min(1, vs / 6)) * 12) / 12;
      if (v !== flLast.vs) { flLast.vs = v; flVs.style.transform = "translate3d(0," + (-v * 15).toFixed(1) + "px,0)"; }
      const h = q(hull === undefined ? 1 : hull, 50);
      if (h !== flLast.hull) { flLast.hull = h; flHull.style.transform = "scaleX(" + h + ")"; fl.classList.toggle("hurt", h <= 0.35); }
      warn = warn || "";
      if (warn !== flLast.warn) { flLast.warn = warn; flWarn.textContent = warn; fl.classList.toggle("warning", !!warn); }
    },
  };

  // ---------- charge bar (scream) ----------
  const charge = mk(hud, "div", "charge", "", '<span class="lab"></span><div class="bar"><div class="fill"></div><i class="min"></i></div>');
  const chargeFill = charge.querySelector(".fill"), chargeLab = charge.querySelector(".lab"), chargeMin = charge.querySelector(".min");
  let chargeLast = -1, chargeLabel = null, chargeMinLast = -1;
  // frac 0..1 (null hides); min = the fraction from which a release counts (a tick on the bar)
  function setCharge(frac, label, min) {
    if (frac === null || frac === undefined) { if (chargeLast !== -1) { charge.className = ""; chargeLast = -1; document.body.classList.remove("charge-on"); } return; }
    if (chargeLast === -1) document.body.classList.add("charge-on");     // (index.html: the hint toast moves above the bar)
    const f = q(frac, 60);
    if (label !== undefined && label !== chargeLabel) { chargeLabel = label; chargeLab.textContent = label || ""; }
    if (min !== undefined && min !== chargeMinLast) { chargeMinLast = min; chargeMin.style.left = (min * 100).toFixed(1) + "%"; }
    if (f === chargeLast) return;
    chargeLast = f;
    chargeFill.style.transform = "scaleX(" + f + ")";
    charge.className = "on" + (f >= 1 ? " full" : f >= (chargeMinLast > 0 ? chargeMinLast : 0) ? " ok" : "");
  }

  // ---------- direction ping (sound tracking, "shot from over there") ----------
  const ping = mk(hud, "div", "ping", "", "<i></i>");
  let pingA = 1e9, pingS = -1, pingKind = "";
  // angle: radians, 0 = straight ahead of the CAMERA, + = to the right, PI = behind (null hides);
  // strength 0..1 (opacity / size); kind "sound" (soft teal, default) | "danger" (red)
  function setPing(angle, strength, kind) {
    if (angle === null || angle === undefined) { if (pingS !== -1) { ping.className = ""; pingS = -1; pingA = 1e9; } return; }
    const a = Math.round(angle * 40) / 40, s = q(strength === undefined ? 1 : strength, 20);
    kind = kind || "sound";
    if (kind !== pingKind || pingS === -1) { pingKind = kind; ping.className = "on " + kind; }
    if (a !== pingA) { pingA = a; ping.style.transform = "rotate(" + a.toFixed(3) + "rad)"; }
    if (s !== pingS) { pingS = s; ping.style.opacity = (0.15 + 0.85 * s).toFixed(2); }
  }

  // ---------- visor (the glasses) + target markers ----------
  const visor = mk(hud, "div", "visor", "", '<i class="tl"></i><i class="tr"></i><i class="bl"></i><i class="br"></i><span class="vt">TACTICAL</span>');
  const MK = [];
  for (let i = 0; i < 12; i++) MK.push({ d: mk(visor, "div", "", "tm"), on: false, x: -1, y: -1, kind: "" });
  let visorOn = false;
  function setVisor(on) {
    on = !!on;
    if (on === visorOn) return;
    visorOn = on;
    visor.classList.toggle("on", on);
    document.body.classList.toggle("visor", on);
    if (!on) for (const m of MK) if (m.on) { m.on = false; m.d.className = "tm"; }
  }
  // marker i (0..11) at a screen point from ctx.project; kind "foe" | "ally" | "goal" | "loot"; null / false hides it.
  // Markers only show while the visor is on.
  function mark(i, sx, sy, kind) {
    const m = MK[i];
    if (!m) return;
    if (!kind) { if (m.on) { m.on = false; m.d.className = "tm"; } return; }
    if (!m.on || kind !== m.kind) { m.on = true; m.kind = kind; m.d.className = "tm on " + kind; }
    const x = Math.round(sx), y = Math.round(sy);
    if (x !== m.x || y !== m.y) { m.x = x; m.y = y; m.d.style.transform = "translate3d(" + x + "px," + y + "px,0)"; }
  }

  // ---------- extra round buttons ----------
  function abil(id, cls, lab, key, svg) {
    return mk(abilities, "button", id, "abil abil2 " + cls, '<span class="lab">' + lab + '</span><i class="cd"></i>' + svg + '<span class="key">' + key + "</span>", el.btnJump);
  }
  el.btnDown = abil("btnDown", "", "Down", "Shift", SVG.down);
  el.btnPotion = abil("btnPotion", "", "Potion", "Q", SVG.potion);
  el.btnScream = abil("btnScream", "", "Scream", "R", SVG.scream);
  el.btnFire = abil("btnFire", "", "Fire", "F", SVG.fire);
  const EXTRA = { potion: el.btnPotion, scream: el.btnScream, fire: el.btnFire, down: el.btnDown };
  const cdLast = { potion: -1, scream: -1, fire: -1 };
  const baseAbilities = ui.setAbilities, baseCooldown = ui.setCooldown;
  // adds { potion, scream, fire, down } to the flags of ui.js (missing = hidden). `down` may be a string: the button's label
  // ("Sneak" on foot; the default "Down" is the helicopter's descend).
  const downLab = el.btnDown.querySelector(".lab");
  let downText = "Down";
  const screamLab = el.btnScream.querySelector(".lab"), fireLab = el.btnFire.querySelector(".lab");
  let screamText = "Scream", fireText = "Fire";
  const potionLab = el.btnPotion.querySelector(".lab");
  let potionText = "Potion";
  function setAbilities(a) {
    baseAbilities(a);
    a = a || {};
    for (const k in EXTRA) EXTRA[k].classList.toggle("show", !!a[k]);
    const t = typeof a.down === "string" ? a.down : "Down";
    if (t !== downText) { downText = t; downLab.textContent = t; }
    // optional labels for the Scream / Fire buttons (minigame 1: "Burst" / "Zap"); missing = the usual words
    const sl = typeof a.screamLabel === "string" ? a.screamLabel : "Scream", fl = typeof a.fireLabel === "string" ? a.fireLabel : "Fire";
    if (sl !== screamText) { screamText = sl; screamLab.textContent = sl; el.btnScream.setAttribute("aria-label", sl); }
    if (fl !== fireText) { fireText = fl; fireLab.textContent = fl; el.btnFire.setAttribute("aria-label", fl); }
    // optional label for the Potion button (the defense minigames: "Grenade"); missing = "Potion"
    const pl = typeof a.potionLabel === "string" ? a.potionLabel : "Potion";
    if (pl !== potionText) { potionText = pl; potionLab.textContent = pl; el.btnPotion.setAttribute("aria-label", pl); }
  }
  function setCooldown(which, frac) {
    if (!(which in cdLast)) { baseCooldown(which, frac); return; }
    const v = q(frac, 40);
    if (cdLast[which] === v) return;
    cdLast[which] = v;
    EXTRA[which].style.setProperty("--cd", v);
  }
  // glow on a round button: "potion" | "scream" | "fire" (aiming / charging / firing)
  function setArmed(which, on) { if (EXTRA[which]) EXTRA[which].classList.toggle("armed", !!on); }

  // =================================================================================== MINIGAMES (MINIGAMES.md A4)
  const sfx = (name) => { try { const a = ui.audio; if (a && a[name]) a[name](); } catch (e) { /* ignore */ } };
  const ENT = { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" };
  const esc = (s) => String(s === undefined || s === null ? "" : s).replace(/[&<>"']/g, (c) => ENT[c]);
  const fmtInt = (n) => String(Math.max(0, Math.floor(n || 0))).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

  // ---------- wave pill (under the objective): "WAVE 7 / 10", "ROUND 12", "DAY 3" ----------
  const wave = mk(topmid, "div", "wavePill", "", "");
  let waveText = null;
  function setWave(text) {
    if (text === null || text === undefined || text === "") { if (waveText !== null) { wave.classList.remove("on"); waveText = null; } return; }
    text = String(text);
    if (text === waveText) return;
    const was = waveText !== null;
    waveText = text;
    wave.textContent = text;
    wave.classList.add("on");
    if (was) restart(wave, "pop");
  }

  // ---------- countdown (top centre, replaces the run clock slot): "2:41" counting DOWN ----------
  const cdown = mk(topmid, "div", "countdown", "", '<span class="lab"></span><span class="t">0:00</span><div class="segs"><div class="fill"></div><div class="ticks"></div></div>', topmid.firstChild);
  const cdLab = cdown.querySelector(".lab"), cdT = cdown.querySelector(".t"), cdFill = cdown.querySelector(".fill"), cdTicks = cdown.querySelector(".ticks");
  let cdSec = -1, cdLabel = null, cdSegSig = "", cdTotal = 0, cdFrac = -1, cdLow = false, cdOn = false;
  // seconds null hides it; label optional ("TIME LEFT"); segments e.g. [60, 60, 60] draws a bar split into them
  function setCountdown(seconds, label, segments) {
    if (seconds === null || seconds === undefined) {
      if (cdOn) { cdOn = false; cdown.classList.remove("on", "low", "segon"); document.body.classList.remove("cdOn"); cdSec = -1; cdFrac = -1; cdLow = false; }
      return;
    }
    if (!cdOn) { cdOn = true; cdown.classList.add("on"); document.body.classList.add("cdOn"); }
    const lab = label || "";
    if (lab !== cdLabel) { cdLabel = lab; cdLab.textContent = lab; }
    if (segments !== undefined) {
      const sig = Array.isArray(segments) ? segments.join(",") : "";
      if (sig !== cdSegSig) {
        cdSegSig = sig;
        cdTotal = 0;
        let t = "";
        if (Array.isArray(segments) && segments.length) {
          for (const s of segments) cdTotal += Math.max(0, +s || 0);
          let acc = 0;
          for (let i = 0; i < segments.length - 1; i++) { acc += +segments[i] || 0; t += '<i style="left:' + ((acc / cdTotal) * 100).toFixed(2) + '%"></i>'; }
        }
        cdTicks.innerHTML = t;
        cdown.classList.toggle("segon", cdTotal > 0);
        cdFrac = -1;
      }
    }
    const s = Math.max(0, Math.ceil(seconds - 1e-6));
    if (s !== cdSec) {
      cdSec = s;
      const m = Math.floor(s / 60), r = s % 60;
      cdT.textContent = m + ":" + (r < 10 ? "0" : "") + r;
    }
    const low = seconds < 10;
    if (low !== cdLow) { cdLow = low; cdown.classList.toggle("low", low); }
    if (cdTotal > 0) {
      const f = q(seconds / cdTotal, 300);
      if (f !== cdFrac) { cdFrac = f; cdFill.style.transform = "scaleX(" + f + ")"; }
    }
  }

  // ---------- the shop (M6-M8 between waves, M10's market): right panel on desktop, bottom sheet on phones ----------
  const shop = mk(document.body, "div", "shop", "", '<div class="shd"><div class="stt"></div><div class="scoins"><span class="coin"></span><b>0</b></div></div>' +
    '<div class="slist" role="list"></div><button class="sready" type="button"><span class="k">R</span><span class="t">READY</span></button>');
  shop.setAttribute("role", "dialog"); shop.setAttribute("aria-label", "Shop");
  const shopTtl = shop.querySelector(".stt"), shopCoins = shop.querySelector(".scoins b"), shopList = shop.querySelector(".slist"), shopReady = shop.querySelector(".sready"), shopReadyT = shopReady.querySelector(".t");
  let shopO = null, shopItems = [], shopCards = [], shopSel = -1, shopIdle = 0, shopBought = false, shopTimer = null, shopReadyLabel = "", shopShownT = -1;
  const ST_TXT = { owned: "OWNED", equipped: "EQUIPPED", locked: "LOCKED", max: "MAX" };
  function cardHtml(it, i) {
    const st = it.state || "buy";
    const right = st === "buy" ? '<span class="pr"><span class="coin"></span>' + fmtInt(it.price) + "</span>" : '<span class="pr st">' + (ST_TXT[st] || esc(st).toUpperCase()) + "</span>";
    return (i < 9 ? '<span class="k">' + (i + 1) + "</span>" : "") + '<span class="ic">' + esc(it.icon || "") + '</span><span class="tx"><b class="nm">' + esc(it.name) + "</b>" +
      (it.tag ? '<span class="tg">' + esc(it.tag) + "</span>" : "") + '<span class="ds">' + esc(it.desc || "") + "</span></span>" + right;
  }
  function paintShop() {
    shopList.innerHTML = "";
    shopCards = [];
    shopItems.forEach((it, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "scard s-" + (it.state || "buy") + (i === shopSel ? " sel" : "");
      b.setAttribute("role", "listitem");
      b.setAttribute("aria-label", it.name + ((it.state || "buy") === "buy" ? ", " + it.price + " coins" : ", " + (ST_TXT[it.state] || it.state)));
      b.innerHTML = cardHtml(it, i);
      b.addEventListener("pointerdown", (e) => { e.stopPropagation(); });
      b.addEventListener("click", (e) => { e.stopPropagation(); e.preventDefault(); shopSel = i; markSel(); buyAt(i); });
      shopList.appendChild(b);
      shopCards.push(b);
    });
  }
  function setShopCoins(c) { if (c !== undefined && c !== null) shopCoins.textContent = fmtInt(c); }
  function markSel() {
    for (let i = 0; i < shopCards.length; i++) shopCards[i].classList.toggle("sel", i === shopSel);
    shopReady.classList.toggle("sel", shopSel === shopItems.length);
    const c = shopCards[shopSel];
    if (c) { try { c.scrollIntoView({ block: "nearest" }); } catch (e) { /* ignore */ } }
  }
  function buyAt(i) {
    if (!shopO) return;
    const it = shopItems[i], card = shopCards[i];
    if (!it || !card) return;
    let r = null;
    try { r = shopO.onBuy ? shopO.onBuy(it.id) : null; } catch (e) { console.error(e); r = null; }
    if (r && r.ok) {
      shopBought = true; shopReady.classList.remove("pulse");
      setShopCoins(r.coins);
      if (r.items) { shopItems = r.items.slice(); paintShop(); markSel(); }
      const c2 = shopCards[i] || card;
      restart(c2, "bought");
      sfx("payout");
    } else {
      const pr = card.querySelector(".pr");
      restart(card, "nope");
      if (pr) restart(pr, "nope");
      sfx("denied");
      if (r && r.coins !== undefined) setShopCoins(r.coins);
    }
  }
  function readyShop() {
    if (!shopO) return;
    const cb = shopO.onReady;
    closeShop();
    sfx("uiClick");
    if (cb) cb();
  }
  shopReady.addEventListener("pointerdown", (e) => e.stopPropagation());
  shopReady.addEventListener("click", (e) => { e.stopPropagation(); e.preventDefault(); readyShop(); });
  shop.addEventListener("pointerdown", (e) => e.stopPropagation());
  function paintReady() {
    const t = shopTimer !== null ? " (" + Math.max(0, Math.ceil(shopTimer)) + ")" : "";
    const txt = shopReadyLabel + t;
    if (shopReadyT.textContent !== txt) shopReadyT.textContent = txt;
  }
  // o = { title, coins, items: [{ id, name, desc, price, icon, state, tag }], readyLabel, onBuy(id) -> { ok, coins, items? }, onReady(), timer }
  function openShop(o) {
    shopO = o || {};
    shopItems = (shopO.items || []).slice();
    shopSel = -1; shopIdle = 0; shopBought = false; shopShownT = performance.now();
    shopTimer = typeof shopO.timer === "number" && shopO.timer > 0 ? shopO.timer : null;
    shopTtl.textContent = shopO.title || "SHOP";
    setShopCoins(shopO.coins || 0);
    shopReadyLabel = shopO.readyLabel || "READY!";
    paintReady();
    shopReady.classList.remove("pulse", "sel");
    paintShop();
    shop.classList.add("on");
    document.body.classList.add("shopOn");
    ui.setObjective("Buy something or press READY", ui.touch ? "tap a card" : "1-" + Math.min(9, Math.max(1, shopItems.length)) + " / R");
  }
  function updateShop(p) {
    if (!shopO || !p) return;
    if (p.coins !== undefined) setShopCoins(p.coins);
    if (p.items) { shopItems = p.items.slice(); if (shopSel > shopItems.length) shopSel = -1; paintShop(); markSel(); }
    if (p.title !== undefined) shopTtl.textContent = p.title;
    if (p.readyLabel !== undefined) { shopReadyLabel = p.readyLabel; paintReady(); }
    if (p.timer !== undefined) { shopTimer = typeof p.timer === "number" && p.timer > 0 ? p.timer : null; paintReady(); }
  }
  function closeShop() {
    if (!shopO && !shop.classList.contains("on")) return;
    shopO = null; shopTimer = null;
    shop.classList.remove("on");
    document.body.classList.remove("shopOn");
    shopReady.classList.remove("pulse");
  }
  // the shop's own keys, in the CAPTURE phase so nothing reaches the level (Digit1-8 are tricks, R the scream, Enter ui.advance)
  window.addEventListener("keydown", (e) => {
    if (!shopO || !shop.classList.contains("on")) return;
    const c = e.code;
    let used = true;
    const dm = /^(Digit|Numpad)([1-9])$/.exec(c);
    if (dm) { if (!e.repeat && performance.now() - shopShownT > 250) { const i = +dm[2] - 1; if (i < shopItems.length) { shopSel = i; markSel(); buyAt(i); } } }
    else if (c === "ArrowDown" || c === "ArrowRight") { shopSel = Math.min(shopItems.length, shopSel + 1); markSel(); }
    else if (c === "ArrowUp" || c === "ArrowLeft") { shopSel = Math.max(0, shopSel - 1); markSel(); }
    else if (c === "Enter" || c === "NumpadEnter") { if (!e.repeat && performance.now() - shopShownT > 400) { if (shopSel >= 0 && shopSel < shopItems.length) buyAt(shopSel); else readyShop(); } }
    else if (c === "KeyR") { if (!e.repeat && performance.now() - shopShownT > 400) readyShop(); }
    else if (c === "Escape" || c === "Space") { /* swallowed */ }
    else used = false;
    if (used) { e.preventDefault(); e.stopPropagation(); }
  }, true);

  // ---------- game over (does NOT record a win): retry or back to the minigames ----------
  const over = mk(document.body, "div", "mgOver", "modal", '<div class="mcard"><h2 class="okick">GAME OVER</h2><div class="otitle"></div><p class="sub"></p>' +
    '<div class="mbtns"><button class="sec oleave" type="button"></button><button class="pri oretry" type="button"></button></div></div>');
  over.setAttribute("role", "alertdialog"); over.setAttribute("aria-modal", "true");
  const overTitle = over.querySelector(".otitle"), overSub = over.querySelector(".sub"), overRetry = over.querySelector(".oretry"), overLeave = over.querySelector(".oleave");
  let overCb = null, overAt = 0;
  function overChoose(retry) {
    if (!overCb || performance.now() < overAt) return;
    const cb = overCb; overCb = null;
    over.classList.remove("on");
    sfx("uiClick");
    cb(!!retry);
  }
  overRetry.addEventListener("click", (e) => { e.stopPropagation(); overChoose(true); });
  overLeave.addEventListener("click", (e) => { e.stopPropagation(); overChoose(false); });
  over.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Escape") { e.preventDefault(); overChoose(false); } });
  over.addEventListener("keyup", (e) => e.stopPropagation());
  // o: { title, sub, retry = "Try again", leave = "Back to minigames" }; cb(retry: bool)
  function showGameOver(o, cb) {
    o = o || {};
    closeShop();
    overTitle.textContent = o.title || "GAME OVER";
    overSub.textContent = o.sub || "";
    overRetry.textContent = o.retry || "Try again";
    overLeave.textContent = o.leave || "Back to minigames";
    overCb = cb || (() => {});
    overAt = performance.now() + 700;
    overRetry.style.opacity = ".4"; setTimeout(() => { overRetry.style.opacity = ""; }, 700);
    over.classList.add("on");
    setTimeout(() => { try { overRetry.focus(); } catch (e) { /* ignore */ } }, 720);
  }
  function hideGameOver() { over.classList.remove("on"); overCb = null; }

  // ---------- PAUSED (minigames: window blur / hidden tab); any key or tap resumes ----------
  const pause = mk(document.body, "div", "mgPause", "modal", '<div class="mcard"><h2>PAUSED</h2><p class="sub">Press any key or tap to go on.</p><div class="mbtns"><button class="pri" type="button">Keep playing</button></div></div>');
  pause.setAttribute("role", "dialog"); pause.setAttribute("aria-modal", "true");
  let pauseCb = null, pauseAt = 0;
  function pauseResume() {
    if (!pause.classList.contains("on") || performance.now() < pauseAt) return;
    pause.classList.remove("on");
    const cb = pauseCb; pauseCb = null;
    if (cb) cb();
  }
  pause.addEventListener("pointerdown", (e) => { e.preventDefault(); e.stopPropagation(); pauseResume(); });
  window.addEventListener("keydown", (e) => {
    if (!pause.classList.contains("on")) return;
    e.preventDefault(); e.stopPropagation();
    if (!e.repeat) pauseResume();
  }, true);
  // on: true shows the card (onResume runs when the player taps / presses a key); false hides it without calling it
  function showPause(on, onResume) {
    if (on) { pauseCb = onResume || null; pauseAt = performance.now() + 250; pause.classList.add("on"); }
    else { pause.classList.remove("on"); pauseCb = null; }
  }

  // ---------- reset + per-frame ----------
  const baseReset = ui.resetHud, baseUpdate = ui.update;
  function resetHud() {
    baseReset();
    setHealth(null); setAmmo("potion", null); setAmmo("ammo", null); setArmy(null);
    cp.classList.remove("on"); cpT = 0;
    boss.hide(); setSeen(null); flight.show(false); setCharge(null); setPing(null); setVisor(false);
    for (const k in EXTRA) { EXTRA[k].classList.remove("show", "armed", "down"); }
    setCooldown("potion", 0); setCooldown("scream", 0); setCooldown("fire", 0);
    hurtT = 0;
    setWave(null); setCountdown(null); closeShop(); hideGameOver(); showPause(false);
  }
  function update(dt) {
    baseUpdate(dt);
    if (cpT > 0) { cpT -= dt; if (cpT <= 0) cp.classList.remove("on"); }
    if (hurtT > 0) { hurtT -= dt; if (hurtT <= 0) el.hurt.classList.remove("on"); }
    if (shopO) {
      if (!shopBought) { shopIdle += dt; if (shopIdle > 10 && !shopReady.classList.contains("pulse")) shopReady.classList.add("pulse"); }
      if (shopTimer !== null) {
        shopTimer -= dt;
        paintReady();
        if (shopTimer <= 0) { shopTimer = null; readyShop(); }
      }
    }
  }

  Object.assign(ui, {
    setHealth, hurtFlash, setAmmo, setArmy, checkpoint, boss, setSeen, flight, setCharge, setPing, setVisor, mark,
    setAbilities, setCooldown, setArmed, resetHud, update,
    setWave, setCountdown, openShop, updateShop, closeShop, showGameOver, hideGameOver, showPause,
  });
  Object.defineProperty(ui, "shopOpen", { get: () => !!shopO && shop.classList.contains("on") });
  Object.defineProperty(ui, "gameOverOpen", { get: () => over.classList.contains("on") });
  Object.defineProperty(ui, "pauseOpen", { get: () => pause.classList.contains("on") });
  return ui;
}
