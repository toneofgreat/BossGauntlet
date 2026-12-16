// src/platform/cmdbuilder/ui.js — the in-game CMD String Builder HUD: the ⚡ CMD button,
// the BETA / WIP label, mode picker, weapon chips, big FIRE button, levitate and music
// toggles, the "choose your person" picker and (for the developer of a published map)
// the Players & bans panel. Plain DOM; every text is textContent. All DOM ids/classes
// start with "oof-cmd-" (the Studio's leak check owns "oof-studio*").

import { MODES, MODE_IDS, WEAPONS, WEAPON_IDS, CMD_BADGE, canUseWeapon } from "./config.js";
import { characterParams, describeCharacter, newSeed } from "./characters.js";

const CSS = `
#oof-cmd-hud{position:fixed;right:12px;bottom:96px;z-index:95;display:flex;flex-direction:column;align-items:flex-end;gap:8px;
  font-family:var(--oof-font-stack,system-ui,sans-serif);color:#fff;pointer-events:none;user-select:none;-webkit-user-select:none}
#oof-cmd-hud *{box-sizing:border-box}
#oof-cmd-hud button{pointer-events:auto;font:inherit;color:inherit;cursor:pointer;border:0}
.oof-cmd-toggle{display:flex;align-items:center;gap:8px;padding:8px 14px;border-radius:999px;font-weight:800;font-size:15px;
  background:linear-gradient(90deg,#ff4f4f,#ffb84f,#f5ff4f,#4fff8a,#4fd2ff,#9b5cff,#ff4fd8);background-size:300% 100%;
  animation:oof-cmd-rb 6s linear infinite;box-shadow:0 2px 10px rgba(0,0,0,.45);color:#111;min-height:44px}
.oof-cmd-toggle.is-off{background:#1b1e28;color:#fff;animation:none;border:2px solid #9b5cff}
@keyframes oof-cmd-rb{from{background-position:0 0}to{background-position:300% 0}}
.oof-cmd-badge{font-size:10px;font-weight:900;letter-spacing:.08em;padding:2px 6px;border-radius:6px;background:#111;color:#ffd84a}
.oof-cmd-panel{pointer-events:auto;width:300px;max-width:calc(100vw - 24px);background:rgba(14,16,24,.92);border:2px solid var(--cmd-c,#9b5cff);
  border-radius:16px;padding:10px;box-shadow:0 6px 24px rgba(0,0,0,.5),0 0 18px var(--cmd-g,#9b5cff55);display:flex;flex-direction:column;gap:8px}
.oof-cmd-wip{font-size:11px;font-weight:700;color:#ffd84a;background:rgba(255,216,74,.1);border:1px dashed #ffd84a88;border-radius:8px;padding:4px 8px;text-align:center}
.oof-cmd-row{display:flex;gap:6px;flex-wrap:wrap}
.oof-cmd-chip{flex:1 1 0;min-width:56px;min-height:44px;border-radius:10px;background:#232736;padding:4px 6px;display:flex;flex-direction:column;align-items:center;justify-content:center;font-size:11px;font-weight:700;line-height:1.1}
.oof-cmd-chip .i{font-size:18px}
.oof-cmd-chip.is-on{background:var(--cmd-c,#9b5cff);color:#111;box-shadow:0 0 10px var(--cmd-c,#9b5cff)}
.oof-cmd-chip:disabled{opacity:.35;cursor:not-allowed}
.oof-cmd-desc{font-size:11px;color:#c9cde0;min-height:28px}
.oof-cmd-fire{min-width:96px;min-height:96px;border-radius:50%;font-size:17px;font-weight:900;color:#111;pointer-events:auto;
  background:radial-gradient(circle at 35% 30%,#fff,var(--cmd-c,#ff3b1f) 45%,var(--cmd-d,#140606));box-shadow:0 4px 18px rgba(0,0,0,.55),0 0 22px var(--cmd-c,#ff3b1f);
  display:flex;flex-direction:column;align-items:center;justify-content:center;touch-action:manipulation;position:relative;overflow:hidden}
.oof-cmd-fire .i{font-size:30px}
.oof-cmd-fire .cd{position:absolute;left:0;right:0;bottom:0;background:rgba(0,0,0,.55)}
.oof-cmd-fire:active{transform:scale(.94)}
.oof-cmd-now{font-size:11px;color:#dfe3f5;display:flex;gap:6px;align-items:center}
.oof-cmd-now b{color:var(--cmd-c,#fff)}
.oof-cmd-eq{display:inline-flex;gap:2px;align-items:flex-end;height:12px}
.oof-cmd-eq i{display:block;width:3px;background:var(--cmd-c,#fff);animation:oof-cmd-eq .5s ease-in-out infinite alternate}
.oof-cmd-eq i:nth-child(2){animation-delay:.15s}.oof-cmd-eq i:nth-child(3){animation-delay:.3s}
@keyframes oof-cmd-eq{from{height:2px}to{height:12px}}
.oof-cmd-small{font-size:11px;padding:6px 10px;border-radius:8px;background:#232736;min-height:36px}
.oof-cmd-small.is-on{background:var(--cmd-c,#9b5cff);color:#111}
.oof-cmd-keys{font-size:10px;color:#8c91a8;text-align:center}
.oof-cmd-sheet{position:fixed;inset:0;z-index:96;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;pointer-events:auto}
.oof-cmd-card{width:min(640px,calc(100vw - 24px));max-height:calc(100vh - 40px);overflow:auto;background:#12141d;border:2px solid var(--cmd-c,#9b5cff);border-radius:18px;padding:14px;color:#fff;font-family:var(--oof-font-stack,system-ui,sans-serif)}
.oof-cmd-card h3{margin:0 0 4px;font-size:18px}
.oof-cmd-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:10px;margin:10px 0}
.oof-cmd-person{background:#1d2030;border-radius:12px;padding:8px;display:flex;flex-direction:column;align-items:center;gap:4px;border:2px solid transparent;cursor:pointer;color:#fff;font:inherit}
.oof-cmd-person.is-on{border-color:var(--cmd-c,#9b5cff);box-shadow:0 0 12px var(--cmd-c,#9b5cff)}
.oof-cmd-person canvas{width:120px;height:150px;border-radius:8px;background:radial-gradient(circle at 50% 30%,var(--cmd-g,#333),#0c0d12)}
.oof-cmd-person .n{font-weight:800;font-size:13px}.oof-cmd-person .d{font-size:10px;color:#aab;text-align:center}
.oof-cmd-actions{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap}
.oof-cmd-btn{min-height:40px;padding:8px 14px;border-radius:10px;background:#2a2f42;color:#fff;font-weight:700;border:0;cursor:pointer;font:inherit}
.oof-cmd-btn.primary{background:var(--cmd-c,#9b5cff);color:#111}
.oof-cmd-list{display:flex;flex-direction:column;gap:6px;margin:8px 0}
.oof-cmd-li{display:flex;align-items:center;gap:8px;background:#1d2030;border-radius:10px;padding:6px 10px;font-size:13px}
.oof-cmd-li span{flex:1}
@media (max-width:640px){#oof-cmd-hud{bottom:150px;right:8px}.oof-cmd-panel{width:240px}}
`;

function mk(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = String(text);
  return n;
}

// paintPortrait(canvas, params) — a front-on 2D drawing of a generated person, made from
// the same params models.js dresses the rig with.
export function paintPortrait(cv, p) {
  const g = cv.getContext("2d");
  const W = cv.width, H = cv.height;
  g.clearRect(0, 0, W, H);
  const u = W / 12;
  const cx = W / 2;
  const C = p.colors;
  const R = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(cx + x * u, y * u, w * u, h * u); };
  const longSleeve = !["vestspikes", "tee", "vest", "crop"].includes(p.top);
  // back item peeking out
  if (p.back === "wings") { g.fillStyle = C.trim + "aa"; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(cx + s * 3.6 * u, 6.2 * u, 2.4 * u, 1.6 * u, s * 0.5, 0, 6.3); g.fill(); } }
  if (p.back === "guitar" || p.back === "vguitar" || p.back === "skateboard" || p.back === "keytar") { g.save(); g.translate(cx, 7 * u); g.rotate(0.6); g.fillStyle = C.trim; g.fillRect(-0.6 * u, -4.5 * u, 1.2 * u, 7 * u); g.restore(); }
  if (p.back === "sax" || p.back === "trumpet") { g.save(); g.translate(cx + 2.6 * u, 6 * u); g.rotate(0.4); g.fillStyle = "#d9b44a"; g.fillRect(-0.3 * u, -2.5 * u, 0.6 * u, 4 * u); g.beginPath(); g.arc(0, 1.6 * u, 0.7 * u, 0, 6.3); g.fill(); g.restore(); }
  // legs
  const shorts = p.legs === "shorts";
  R(-2, 9, 1.95, 3.2, shorts ? p.skin : C.legs); R(0.05, 9, 1.95, 3.2, shorts ? p.skin : C.legs);
  if (shorts) { R(-2, 9, 1.95, 1.4, C.legs); R(0.05, 9, 1.95, 1.4, C.legs); }
  if (p.legs === "pinstripe") for (const x of [-1.5, -0.6, 0.6, 1.5]) R(x, 9, 0.08, 3.2, "#bfbfbf");
  const shoe = p.feet === "boots" ? "#121212" : p.feet === "hightops" ? "#ffffff" : p.feet === "spectators" ? "#f4f1e8" : C.shoes;
  R(-2.1, 11.8, 2.1, p.feet === "platforms" ? 0.9 : 0.6, shoe); R(0, 11.8, 2.1, p.feet === "platforms" ? 0.9 : 0.6, shoe);
  // torso + arms
  R(-2, 5, 4, 4.1, C.top);
  R(-3, 5, 1, 4, longSleeve ? C.top : p.skin); R(2, 5, 1, 4, longSleeve ? C.top : p.skin);
  if (!longSleeve) { R(-3, 5, 1, 1.2, p.top === "vest" ? "#f2f2f2" : C.top); R(2, 5, 1, 1.2, p.top === "vest" ? "#f2f2f2" : C.top); }
  R(-3, 8.4, 1, 0.7, p.skin); R(2, 8.4, 1, 0.7, p.skin);
  if (p.top === "suit" || p.top === "bomber" || p.top === "leather" || p.top === "cardigan") { R(-0.6, 5, 1.2, 2, "#f4f4f4"); R(-1.1, 5, 0.5, 2.2, C.trim); R(0.6, 5, 0.5, 2.2, C.trim); }
  if (p.top === "crop") R(-2, 5, 4, 2, C.trim);
  if (p.top === "hoodie") { R(-1.2, 8, 2.4, 0.8, C.trim); }
  if (p.top === "sequin") { for (let i = 0; i < 24; i++) R(-1.8 + ((i * 7) % 18) / 5, 5.2 + ((i * 11) % 19) / 5, 0.18, 0.18, i % 2 ? C.trim : C.accent); }
  if (p.top === "vestspikes" || p.top === "leather") for (const s of [-1, 1]) { R(s < 0 ? -3.1 : 1.9, 4.8, 1.2, 0.5, "#121212"); }
  if (p.neck === "tie") R(-0.2, 5, 0.4, 2.2, C.trim);
  if (p.neck === "bowtie") { R(-0.7, 5, 0.5, 0.4, C.trim); R(0.2, 5, 0.5, 0.4, C.trim); }
  if (p.neck === "chain") { g.strokeStyle = "#d9b44a"; g.lineWidth = u * 0.15; g.beginPath(); g.arc(cx, 5 * u, 1 * u, 0.2, Math.PI - 0.2); g.stroke(); }
  if (p.neck === "scarf") R(-1.3, 4.7, 2.6, 0.6, C.trim);
  // head
  R(-1.5, 1.8, 3, 3, p.skin);
  const eyeY = 3;
  if (p.face === "shades" || p.face === "visorshades") R(-1.3, eyeY - 0.3, 2.6, 0.7, p.face === "visorshades" ? C.trim : "#0d0d0d");
  else if (p.face === "hearts" || p.face === "stars") { R(-1.2, eyeY - 0.3, 1, 0.7, C.trim); R(0.2, eyeY - 0.3, 1, 0.7, C.trim); }
  else if (p.face === "sleepy") { R(-1, eyeY, 0.7, 0.15, "#222"); R(0.3, eyeY, 0.7, 0.15, "#222"); }
  else { R(-0.9, eyeY - 0.2, 0.4, 0.5, "#1d1d1d"); R(0.5, eyeY - 0.2, 0.4, 0.5, "#1d1d1d"); }
  if (p.face === "round") { g.strokeStyle = "#d9b44a"; g.lineWidth = u * 0.1; for (const s of [-1, 1]) { g.beginPath(); g.arc(cx + s * 0.7 * u, eyeY * u + 0.05 * u, 0.4 * u, 0, 6.3); g.stroke(); } }
  if (p.face === "paint") { R(-1.2, 2.2, 0.3, 1.5, C.trim); }
  g.strokeStyle = "#5a2020"; g.lineWidth = u * 0.15; g.beginPath(); g.arc(cx, 3.6 * u, 0.6 * u, 0.2, Math.PI - 0.2); g.stroke();
  // hair
  const hc = C.hair;
  if (p.hair === "afro") { g.fillStyle = hc; g.beginPath(); g.ellipse(cx, 1.9 * u, 2.3 * u, 1.5 * u, 0, Math.PI, 0); g.fill(); }
  else if (p.hair === "mohawk") R(-0.25, 0.2, 0.5, 1.7, hc);
  else if (p.hair === "long") { R(-1.7, 1.5, 3.4, 0.6, hc); R(-1.8, 1.8, 0.4, 3.6, hc); R(1.4, 1.8, 0.4, 3.6, hc); }
  else if (p.hair === "spiky" || p.hair === "spikes") { g.fillStyle = hc; for (let i = 0; i < 5; i++) { g.beginPath(); const x = cx + (-1.4 + i * 0.7) * u; g.moveTo(x - 0.4 * u, 1.9 * u); g.lineTo(x, 0.4 * u); g.lineTo(x + 0.4 * u, 1.9 * u); g.fill(); } }
  else if (p.hair === "buns") { R(-1.6, 1.4, 3.2, 0.5, hc); g.fillStyle = hc; for (const s of [-1, 1]) { g.beginPath(); g.arc(cx + s * 1.4 * u, 1.2 * u, 0.6 * u, 0, 6.3); g.fill(); } }
  else if (p.hair === "pompadour") { g.fillStyle = hc; g.beginPath(); g.ellipse(cx, 1.5 * u, 1.6 * u, 0.8 * u, 0, 0, 6.3); g.fill(); }
  else if (p.hair === "curly") { g.fillStyle = hc; for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(cx + (-1.3 + i * 0.52) * u, 1.6 * u, 0.45 * u, 0, 6.3); g.fill(); } }
  else if (p.hair === "bob") { R(-1.7, 1.4, 3.4, 0.6, hc); R(-1.75, 1.8, 0.4, 2.2, hc); R(1.35, 1.8, 0.4, 2.2, hc); }
  else R(-1.6, 1.4, 3.2, 0.6, hc);
  // hat
  if (p.hat === "fedora" || p.hat === "porkpie") { R(-2.3, 1.3, 4.6, 0.35, C.top); R(-1.4, 0.2, 2.8, 1.15, C.top); R(-1.4, 0.9, 2.8, 0.3, C.trim); }
  else if (p.hat === "beret") { g.fillStyle = C.trim; g.beginPath(); g.ellipse(cx + 0.3 * u, 1.5 * u, 1.9 * u, 0.6 * u, 0.15, 0, 6.3); g.fill(); }
  else if (p.hat === "beanie") { R(-1.6, 0.7, 3.2, 1.2, C.trim); R(-1.6, 1.5, 3.2, 0.4, C.accent); g.fillStyle = C.accent; g.beginPath(); g.arc(cx, 0.6 * u, 0.4 * u, 0, 6.3); g.fill(); }
  else if (p.hat === "bucket") { R(-2, 1.4, 4, 0.4, C.trim); R(-1.3, 0.5, 2.6, 1, C.trim); }
  else if (p.hat === "cap" || p.hat === "visor") { R(-1.6, 1.0, 3.2, 0.8, C.trim); R(-1.8, 1.6, 3.6, 0.3, C.accent); }
  else if (p.hat === "bandana") R(-1.6, 1.6, 3.2, 0.6, C.trim);
  else if (p.hat === "horns") { g.fillStyle = "#efe6cf"; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(cx + s * 1.1 * u, 1.9 * u); g.lineTo(cx + s * 2 * u, 0.6 * u); g.lineTo(cx + s * 1.5 * u, 2 * u); g.fill(); } }
  if (p.hat === "headphones" || p.neck === "headphones") { R(-1.9, 2.4, 0.5, 1.2, C.trim); R(1.4, 2.4, 0.5, 1.2, C.trim); g.strokeStyle = "#121212"; g.lineWidth = u * 0.2; g.beginPath(); g.arc(cx, 2.6 * u, 1.65 * u, Math.PI, 0); g.stroke(); }
}

export function createCmdHud(o) {
  if (!o.root || typeof document === "undefined") {
    return { render() {}, setVisible() {}, dispose() {}, el: null };
  }
  let style = document.getElementById("oof-cmd-style");
  if (!style) { style = mk("style"); style.id = "oof-cmd-style"; style.textContent = CSS; document.head.appendChild(style); }
  const root = mk("div");
  root.id = "oof-cmd-hud";
  // Taps on the HUD must not reach the camera / tap-to-move layers underneath.
  for (const ev of ["pointerdown", "touchstart", "mousedown", "wheel"]) root.addEventListener(ev, (e) => { if (e.target !== root) e.stopPropagation(); }, { passive: true });

  const panel = mk("div", "oof-cmd-panel");
  const head = mk("div", "oof-cmd-row");
  head.style.alignItems = "center";
  const title = mk("div", null, "⚡ " + o.name);
  title.style.cssText = "font-weight:900;font-size:14px;flex:1";
  head.appendChild(title);
  head.appendChild(mk("span", "oof-cmd-badge", CMD_BADGE));
  panel.appendChild(head);
  const wip = mk("div", "oof-cmd-wip", o.wip);
  panel.appendChild(wip);

  const modeRow = mk("div", "oof-cmd-row");
  const modeBtns = {};
  for (const id of MODE_IDS) {
    const b = mk("button", "oof-cmd-chip");
    b.appendChild(mk("span", "i", MODES[id].icon));
    b.appendChild(mk("span", null, MODES[id].name));
    b.setAttribute("aria-label", "Mode: " + MODES[id].name);
    b.addEventListener("click", () => o.onMode(id));
    modeRow.appendChild(b);
    modeBtns[id] = b;
  }
  panel.appendChild(modeRow);
  const weaponRow = mk("div", "oof-cmd-row");
  const weaponBtns = {};
  WEAPON_IDS.forEach((id, i) => {
    const b = mk("button", "oof-cmd-chip");
    b.appendChild(mk("span", "i", WEAPONS[id].icon));
    b.appendChild(mk("span", null, `${i + 1} ${WEAPONS[id].name.split(" ")[0]}`));
    b.setAttribute("aria-label", "Weapon: " + WEAPONS[id].name);
    b.addEventListener("click", () => o.onWeapon(id));
    weaponRow.appendChild(b);
    weaponBtns[id] = b;
  });
  panel.appendChild(weaponRow);
  const desc = mk("div", "oof-cmd-desc");
  panel.appendChild(desc);
  const tools = mk("div", "oof-cmd-row");
  const levBtn = mk("button", "oof-cmd-small", "🪽 Levitate (L)");
  levBtn.addEventListener("click", () => o.onLevitate());
  const musBtn = mk("button", "oof-cmd-small", "🎵 Music");
  musBtn.addEventListener("click", () => o.onMusic());
  const charBtn = mk("button", "oof-cmd-small", "🧑‍🎤 Person");
  charBtn.addEventListener("click", () => openPicker());
  const devBtn = mk("button", "oof-cmd-small", "🛡️ Players & bans");
  devBtn.addEventListener("click", () => openPlayers());
  tools.append(levBtn, musBtn, charBtn, devBtn);
  panel.appendChild(tools);
  const now = mk("div", "oof-cmd-now");
  panel.appendChild(now);
  panel.appendChild(mk("div", "oof-cmd-keys", "F fire · 1-4 / G weapon · M mode · L levitate · Space rises"));

  const bottom = mk("div", "oof-cmd-row");
  bottom.style.cssText = "align-items:flex-end;gap:10px;flex-wrap:nowrap";
  const toggle = mk("button", "oof-cmd-toggle is-off");
  toggle.setAttribute("aria-label", "Toggle CMD String Bugger");
  const toggleLabel = mk("span", null, "⚡ CMD");
  toggle.append(toggleLabel, mk("span", "oof-cmd-badge", CMD_BADGE));
  toggle.addEventListener("click", () => o.onToggle());
  const fireBtn = mk("button", "oof-cmd-fire");
  fireBtn.setAttribute("aria-label", "Fire");
  const fireIcon = mk("span", "i", "🔮");
  const fireCd = mk("div", "cd");
  fireBtn.append(fireIcon, mk("span", null, "FIRE"), fireCd);
  fireBtn.addEventListener("pointerdown", (e) => { e.preventDefault(); o.onFire(); });
  bottom.append(toggle, fireBtn);
  root.append(panel, bottom);
  o.root.appendChild(root);

  let last = {};
  let sheet = null;

  function render(s) {
    last = s;
    const M = MODES[s.mode] || MODES.jazz;
    root.style.setProperty("--cmd-c", M.colors.primary);
    root.style.setProperty("--cmd-g", M.colors.glow + "66");
    root.style.setProperty("--cmd-d", M.colors.dark);
    if (sheet) { sheet.style.setProperty("--cmd-c", M.colors.primary); sheet.style.setProperty("--cmd-g", M.colors.glow + "66"); }
    toggle.classList.toggle("is-off", !s.active);
    toggleLabel.textContent = s.active ? "⚡ CMD ON" : "⚡ CMD";
    panel.style.display = s.active ? "" : "none";
    fireBtn.style.display = s.active ? "" : "none";
    for (const id of MODE_IDS) modeBtns[id].classList.toggle("is-on", id === s.mode);
    for (const id of WEAPON_IDS) {
      weaponBtns[id].classList.toggle("is-on", id === s.weapon);
      const ok = canUseWeapon(s.role, id);
      weaponBtns[id].disabled = !ok;
      weaponBtns[id].style.display = !ok && WEAPONS[id].devOnly ? "none" : "";
    }
    desc.textContent = s.weapon === "turkey"
      ? "Turkey Blaster — roast and live turkeys. Developer only: a hit BANS the player from this map."
      : `${M.attacks[s.weapon]}. Aura: ${M.aura}.`;
    levBtn.classList.toggle("is-on", !!s.levitate);
    musBtn.classList.toggle("is-on", !!s.musicOn);
    charBtn.classList.toggle("is-on", !!s.character);
    devBtn.style.display = o.canManage() ? "" : "none";
    fireIcon.textContent = WEAPONS[s.weapon] ? WEAPONS[s.weapon].icon : "🔮";
    const cdMax = WEAPONS[s.weapon] ? WEAPONS[s.weapon].cooldown * 1.15 : 1;
    fireCd.style.height = `${Math.min(100, Math.round((s.cooldown / cdMax) * 100))}%`;
    now.textContent = "";
    if (s.music) {
      const eq = mk("span", "oof-cmd-eq");
      eq.append(mk("i"), mk("i"), mk("i"));
      now.append(eq, mk("span", null, "Now playing "), mk("b", null, s.music.song), mk("span", null, ` · ${s.music.section || ""} · ${s.music.bpm} bpm`));
    } else if (s.musicOn) now.append(mk("span", null, "🎵 Music starts after your first tap or key press"));
    else now.append(mk("span", null, "🎵 CMD music is off"));
  }

  function closeSheet() { if (sheet) { sheet.remove(); sheet = null; } }
  function openSheet(build) {
    closeSheet();
    sheet = mk("div", "oof-cmd-sheet");
    sheet.id = "oof-cmd-sheet";
    const M = MODES[last.mode] || MODES.jazz;
    sheet.style.setProperty("--cmd-c", M.colors.primary);
    sheet.style.setProperty("--cmd-g", M.colors.glow + "66");
    const card = mk("div", "oof-cmd-card");
    sheet.appendChild(card);
    sheet.addEventListener("pointerdown", (e) => { if (e.target === sheet) closeSheet(); e.stopPropagation(); });
    sheet.addEventListener("keydown", (e) => { if (e.key === "Escape") closeSheet(); e.stopPropagation(); });
    build(card);
    document.body.appendChild(sheet);
  }

  // The character picker: six generated people in the current mode's style. Reroll deals
  // six new ones; Equip puts the chosen one on (and on everyone else's screen).
  function openPicker() {
    let seeds = [];
    let chosen = last.character || 0;
    const deal = () => { seeds = [1, 2, 3, 4, 5, 6].map(() => newSeed()); if (last.character) seeds[0] = last.character; };
    deal();
    openSheet((card) => {
      const M = MODES[last.mode] || MODES.jazz;
      card.appendChild(mk("h3", null, `${M.icon} Choose your person — ${M.name} style`));
      card.appendChild(mk("div", "oof-cmd-wip", o.wip));
      const grid = mk("div", "oof-cmd-grid");
      card.appendChild(grid);
      const draw = () => {
        grid.textContent = "";
        for (const seed of seeds) {
          const p = characterParams(last.mode, seed);
          const b = mk("button", "oof-cmd-person" + (seed === chosen ? " is-on" : ""));
          const cv = document.createElement("canvas");
          cv.width = 120; cv.height = 150;
          paintPortrait(cv, p);
          b.append(cv, mk("span", "n", p.name), mk("span", "d", describeCharacter(p)));
          b.addEventListener("click", () => { chosen = seed; draw(); });
          grid.appendChild(b);
        }
      };
      draw();
      const act = mk("div", "oof-cmd-actions");
      const reroll = mk("button", "oof-cmd-btn", "🎲 New people");
      reroll.addEventListener("click", () => { deal(); draw(); });
      const off = mk("button", "oof-cmd-btn", "Be myself");
      off.addEventListener("click", () => { o.onCharacter(0); closeSheet(); });
      const close = mk("button", "oof-cmd-btn", "Close");
      close.addEventListener("click", closeSheet);
      const eq = mk("button", "oof-cmd-btn primary", "Equip");
      eq.id = "oof-cmd-equip";
      eq.addEventListener("click", () => { if (chosen) o.onCharacter(chosen); closeSheet(); });
      act.append(reroll, off, close, eq);
      card.appendChild(act);
    });
  }

  // The developer's Players & bans panel (published maps only): grant/revoke CMD for the
  // players present right now (a live grant, carried in the developer's presence) and
  // the map's ban list, read from and written to the server.
  function openPlayers() {
    openSheet((card) => {
      card.appendChild(mk("h3", null, "🛡️ Players & bans"));
      card.appendChild(mk("div", "oof-cmd-desc", "Live grants last while you are in the map. To always allow someone, add their name in the CMD String Bugger settings in Studio."));
      const list = mk("div", "oof-cmd-list");
      const peers = o.peers();
      if (!peers.length) list.appendChild(mk("div", "oof-cmd-desc", "Nobody signed in is here right now (guests cannot be given CMD)."));
      for (const p of peers) {
        const li = mk("div", "oof-cmd-li");
        li.appendChild(mk("span", null, p.name));
        const b = mk("button", "oof-cmd-btn" + (p.granted ? " primary" : ""), p.granted ? "Has CMD — revoke" : "Give CMD");
        b.addEventListener("click", () => { o.onGrant(p.id, !p.granted); closeSheet(); openPlayers(); });
        li.appendChild(b);
        list.appendChild(li);
      }
      card.appendChild(list);
      card.appendChild(mk("h3", null, "🚫 Banned from this map"));
      const bans = mk("div", "oof-cmd-list");
      bans.appendChild(mk("div", "oof-cmd-desc", "Loading…"));
      card.appendChild(bans);
      Promise.resolve(o.loadBans()).then((rows) => {
        bans.textContent = "";
        if (!rows || !rows.length) { bans.appendChild(mk("div", "oof-cmd-desc", "Nobody is banned.")); return; }
        for (const r of rows) {
          const li = mk("div", "oof-cmd-li");
          li.appendChild(mk("span", null, r.name || r.id));
          const b = mk("button", "oof-cmd-btn", "Unban");
          b.addEventListener("click", async () => { b.disabled = true; await o.onUnban(r.id); li.remove(); });
          li.appendChild(b);
          bans.appendChild(li);
        }
      });
      const act = mk("div", "oof-cmd-actions");
      const close = mk("button", "oof-cmd-btn primary", "Done");
      close.addEventListener("click", closeSheet);
      act.appendChild(close);
      card.appendChild(act);
    });
  }

  return {
    el: root,
    render,
    setVisible(v) { root.style.display = v ? "" : "none"; if (!v) closeSheet(); },
    openPicker,
    dispose() { closeSheet(); root.remove(); },
  };
}
