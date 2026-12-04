// cosmetics-art.js - every 2D picture the cosmetics need (ARENA.md A4.4 / A4.5 / A4.6). No THREE, no DOM except
// the offscreen canvases it makes. Drawn ONCE per key and cached by the caller (never per frame).
//   makeCanvas(w, h)                      a <canvas> (or OffscreenCanvas / a test stub)
//   drawAtlas(ctx)                        the shared 512 x 512 detail atlas (tiles below, lower half plain white)
//   ATLAS_TILES                           { clock, straw, silk, gold, curl, brass, white } -> [x, y, w, h] in px
//   SHIRT_W, SHIRT_H, SHIRT_ROW0, SHIRT_WHITE   the per-player shirt print layout (512 x 256)
//   drawShirt(ctx, spec)                  spec = { shirt, tx, txc, name } -> the print (text already masked if needed)
//   drawIcon(ctx, id, px)                 one inventory / toast icon (transparent background)
//   drawAuraDisc(ctx, px)                 the interdimensional clock ring (white on transparent; tinted in the shader)
import { SHIRT_COLORS, shotgunLines } from "./cosmetics-data.js";

const TAU = Math.PI * 2;

export function makeCanvas(w, h) {
  if (typeof document !== "undefined" && document.createElement) {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    return c;
  }
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(w, h);
  throw new Error("cosmetics-art: no canvas");
}

// a tiny deterministic random (art only)
function rng(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ------------------------------------------------------------------------------------------------ atlas
export const ATLAS = 512;
export const ATLAS_TILES = {
  clock: [0, 0, 128, 128],
  straw: [128, 0, 128, 128],
  silk: [256, 0, 128, 128],
  gold: [384, 0, 128, 128],
  curl: [0, 128, 128, 128],
  brass: [128, 128, 128, 128],
  grass: [256, 128, 128, 128],
  white: [0, 320, 512, 192],
};

export function drawAtlas(g) {
  const R = rng(77);
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, ATLAS, ATLAS);
  // ---- clock face (alarm hat): cream face, 12 ticks, numbers 12 3 6 9, two hands at 10:10, red centre
  {
    const [x, y, w] = ATLAS_TILES.clock, cx = x + w / 2, cy = y + w / 2;
    g.fillStyle = "#e2262e"; g.fillRect(x, y, w, w);
    g.fillStyle = "#fffaf0"; g.beginPath(); g.arc(cx, cy, w * 0.47, 0, TAU); g.fill();
    g.strokeStyle = "#d9cdb4"; g.lineWidth = 3; g.beginPath(); g.arc(cx, cy, w * 0.44, 0, TAU); g.stroke();
    g.fillStyle = "#222";
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU, big = i % 3 === 0, r0 = w * (big ? 0.33 : 0.37), r1 = w * 0.42;
      g.lineWidth = big ? 5 : 3; g.strokeStyle = "#222";
      g.beginPath(); g.moveTo(cx + Math.sin(a) * r0, cy - Math.cos(a) * r0); g.lineTo(cx + Math.sin(a) * r1, cy - Math.cos(a) * r1); g.stroke();
    }
    g.font = "bold 20px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText("12", cx, cy - w * 0.24); g.fillText("6", cx, cy + w * 0.25); g.fillText("3", cx + w * 0.25, cy); g.fillText("9", cx - w * 0.25, cy);
    g.lineCap = "round";
    g.lineWidth = 6; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx - w * 0.17, cy - w * 0.1); g.stroke();
    g.lineWidth = 4; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + w * 0.22, cy - w * 0.13); g.stroke();
    g.fillStyle = "#e2262e"; g.beginPath(); g.arc(cx, cy, 6, 0, TAU); g.fill();
    g.lineCap = "butt";
  }
  // ---- straw weave: light basket weave (multiplied by the straw vertex colour)
  {
    const [x, y, w] = ATLAS_TILES.straw;
    g.fillStyle = "#f4ead2"; g.fillRect(x, y, w, w);
    const n = 8, c = w / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const hor = (i + j) % 2 === 0, px = x + i * c, py = y + j * c;
      for (let k = 0; k < 4; k++) {
        g.fillStyle = k % 2 ? "#e9d9b2" : "#fff8e6";
        if (hor) g.fillRect(px + 1, py + 1 + k * (c / 4), c - 2, c / 4 - 1);
        else g.fillRect(px + 1 + k * (c / 4), py + 1, c / 4 - 1, c - 2);
      }
      g.strokeStyle = "rgba(120,90,40,0.35)"; g.lineWidth = 1; g.strokeRect(px + 0.5, py + 0.5, c - 1, c - 1);
    }
  }
  // ---- silk sheen: soft vertical highlight bands (u wraps around the hat)
  {
    const [x, y, w] = ATLAS_TILES.silk;
    const gr = g.createLinearGradient(x, 0, x + w, 0);
    gr.addColorStop(0, "#6d6d78"); gr.addColorStop(0.18, "#ffffff"); gr.addColorStop(0.3, "#8a8a95"); gr.addColorStop(0.55, "#5a5a63");
    gr.addColorStop(0.7, "#c9c9d3"); gr.addColorStop(0.85, "#62626b"); gr.addColorStop(1, "#6d6d78");
    g.fillStyle = gr; g.fillRect(x, y, w, w);
    g.globalAlpha = 0.08;
    for (let i = 0; i < 60; i++) { g.fillStyle = R() < 0.5 ? "#000" : "#fff"; g.fillRect(x + R() * w, y, 1, w); }
    g.globalAlpha = 1;
  }
  // ---- gold: warm gradient bottom (dark) to top (bright) with sparkle flecks
  {
    const [x, y, w] = ATLAS_TILES.gold;
    const gr = g.createLinearGradient(0, y + w, 0, y);
    gr.addColorStop(0, "#b8860b"); gr.addColorStop(0.45, "#f5c542"); gr.addColorStop(0.62, "#fff3b0"); gr.addColorStop(0.8, "#f5c542"); gr.addColorStop(1, "#d9a521");
    g.fillStyle = gr; g.fillRect(x, y, w, w);
    for (let i = 0; i < 90; i++) { g.fillStyle = R() < 0.5 ? "rgba(255,255,255,0.55)" : "rgba(140,90,0,0.3)"; g.fillRect(x + R() * w, y + R() * w, 2, 2); }
  }
  // ---- wig curls: overlapping ring curls, light centres
  {
    const [x, y, w] = ATLAS_TILES.curl;
    g.fillStyle = "#fff0c8"; g.fillRect(x, y, w, w);
    for (let i = 0; i < 170; i++) {
      const cx = x + R() * w, cy = y + R() * w, r = 3 + R() * 5;
      g.strokeStyle = "rgba(196,130,40,0.42)"; g.lineWidth = 2;
      g.beginPath(); g.arc(cx, cy, r, R() * TAU, R() * TAU + 4.5); g.stroke();
      g.strokeStyle = "rgba(255,248,220,0.8)"; g.lineWidth = 1.5;
      g.beginPath(); g.arc(cx + 1, cy - 1, r * 0.6, R() * TAU, R() * TAU + 3.5); g.stroke();
    }
  }
  // ---- brass: brushed metal with an engraved band
  {
    const [x, y, w] = ATLAS_TILES.brass;
    g.fillStyle = "#e9dcc0"; g.fillRect(x, y, w, w);
    for (let i = 0; i < w; i += 2) { g.fillStyle = "rgba(255,255,255," + (0.15 + R() * 0.3).toFixed(2) + ")"; g.fillRect(x, y + i, w, 1); }
    g.strokeStyle = "rgba(90,60,20,0.6)"; g.lineWidth = 2;
    for (let k = 0; k < 8; k++) { const xx = x + 8 + k * 15; g.beginPath(); g.moveTo(xx, y + 50); g.lineTo(xx + 7, y + 64); g.lineTo(xx, y + 78); g.stroke(); }
  }
  // ---- grass blade: dark base -> light tip with a midrib (u across the blade, v up)
  {
    const [x, y, w] = ATLAS_TILES.grass;
    const gr = g.createLinearGradient(0, y + w, 0, y);
    gr.addColorStop(0, "#8a9a88"); gr.addColorStop(1, "#ffffff");
    g.fillStyle = gr; g.fillRect(x, y, w, w);
    g.fillStyle = "rgba(255,255,255,0.6)"; g.fillRect(x + w / 2 - 2, y, 4, w);
  }
}

// ------------------------------------------------------------------------------------------------ shirts
// Layout (the body shell maps it, cosmetics.js): x = ACROSS the back (x 0 = the wearer's LEFT flank, so a viewer
// behind the platypus reads it left to right), y = ALONG the body (row SHIRT_ROW0 = the shoulders, the last row =
// the hips). Rows above SHIRT_ROW0 are never on the shell: the white block there is what the suit's / armor's
// extra pieces sample (they are vertex-coloured). The outer margin is the plain shirt colour (the flanks and the
// belly clamp to the edge texels).
export const SHIRT_W = 512, SHIRT_H = 256, SHIRT_ROW0 = 24;
export const SHIRT_WHITE = [4 / SHIRT_W, 1 - 4 / SHIRT_H]; // uv of the white block (flipY texture)
export const SHIRT_BASE = { dj: "#141414", suit: "#1d2433", shotgun: "#4a5a2a", hgarmor: "#b08d57" };

function isLight(hex) {
  const v = parseInt(hex.slice(1), 16), r = (v >> 16) & 255, gg = (v >> 8) & 255, b = v & 255;
  return 0.299 * r + 0.587 * gg + 0.114 * b > 150;
}
export const FONT = "\"Arial Rounded MT Bold\", \"Nunito\", \"Trebuchet MS\", \"Segoe UI\", system-ui, sans-serif";

// a line of outlined text fitted to maxW (shrinks the font, never below minPx)
export function fitText(g, text, x, y, maxW, px, minPx, weight, fill, stroke, strokeW) {
  let size = px;
  for (; size > minPx; size -= 2) { g.font = weight + " " + size + "px " + FONT; if (g.measureText(text).width <= maxW) break; }
  g.font = weight + " " + size + "px " + FONT;
  let sx = 1;
  const w = g.measureText(text).width;
  if (w > maxW) sx = maxW / w; // still too wide at the smallest size: squeeze it horizontally
  g.save();
  g.translate(x, y); g.scale(sx, 1);
  if (stroke) { g.lineJoin = "round"; g.lineWidth = strokeW || Math.max(3, size * 0.16); g.strokeStyle = stroke; g.strokeText(text, 0, 0); }
  g.fillStyle = fill; g.fillText(text, 0, 0);
  g.restore();
  return size;
}

// greedy word wrap into at most `lines` lines that fit maxW at the given font
function wrap(g, text, maxW, lines) {
  const words = text.split(" ");
  const out = [];
  let cur = "";
  for (let i = 0; i < words.length; i++) {
    const t = cur ? cur + " " + words[i] : words[i];
    if (!cur || g.measureText(t).width <= maxW) cur = t;
    else { out.push(cur); cur = words[i]; }
  }
  if (cur) out.push(cur);
  if (out.length <= lines) return out;
  const head = out.slice(0, lines - 1);
  head.push(out.slice(lines - 1).join(" "));
  return head;
}

// custom-shirt text: auto-fitted, 1-3 lines, font 96 -> 36 px; the biggest size whose wrap fits wins
function customText(g, text, x0, y0, w, h, light) {
  const fill = light ? "#111111" : "#ffffff", stroke = light ? "#ffffff" : "#111111";
  let best = null;
  for (let px = 96; px >= 36; px -= 4) {
    g.font = "900 " + px + "px " + FONT;
    for (let n = 1; n <= 3; n++) {
      const L = wrap(g, text, w, n);
      if (L.length > n) continue;
      let ok = L.length * px * 1.05 <= h;
      for (const s of L) if (g.measureText(s).width > w) ok = false;
      if (ok) { best = { px, L }; break; }
    }
    if (best) break;
  }
  if (!best) { g.font = "900 36px " + FONT; best = { px: 36, L: wrap(g, text, w, 3) }; }
  const lh = best.px * 1.05, top = y0 + (h - lh * best.L.length) / 2 + lh / 2;
  g.textAlign = "center"; g.textBaseline = "middle";
  for (let i = 0; i < best.L.length; i++) fitText(g, best.L[i], x0 + w / 2, top + i * lh, w, best.px, 20, "900", fill, stroke, Math.max(4, best.px * 0.14));
  return best;
}

// a toy-like pump shotgun silhouette pointing right, length L (cartoon: rounded, orange tip, no target, no person)
function drawShotgun(g, x, y, L) {
  const k = L / 300;
  g.save(); g.translate(x, y); g.scale(k, k);
  g.lineJoin = "round";
  // stock
  g.fillStyle = "#8a5a2b"; g.strokeStyle = "#1c140c"; g.lineWidth = 5;
  g.beginPath(); g.moveTo(0, 10); g.lineTo(70, -2); g.lineTo(96, -2); g.lineTo(96, 22); g.lineTo(66, 24); g.lineTo(8, 42); g.quadraticCurveTo(-6, 34, 0, 10); g.closePath(); g.fill(); g.stroke();
  // receiver
  g.fillStyle = "#3b3f46"; g.beginPath(); g.moveTo(92, -6); g.lineTo(150, -6); g.lineTo(150, 18); g.lineTo(92, 20); g.closePath(); g.fill(); g.stroke();
  // trigger guard
  g.beginPath(); g.arc(118, 24, 9, 0, Math.PI); g.stroke();
  // barrel + magazine tube
  g.fillStyle = "#575c66"; g.beginPath(); g.rect(148, -6, 148, 11); g.fill(); g.stroke();
  g.fillStyle = "#454a52"; g.beginPath(); g.rect(148, 7, 112, 9); g.fill(); g.stroke();
  // pump grip
  g.fillStyle = "#a0692f"; g.beginPath(); g.rect(176, 3, 52, 17); g.fill(); g.stroke();
  g.strokeStyle = "rgba(0,0,0,0.45)"; g.lineWidth = 3;
  for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(186 + i * 10, 5); g.lineTo(186 + i * 10, 18); g.stroke(); }
  // a bright orange toy tip
  g.fillStyle = "#ff8c1a"; g.strokeStyle = "#1c140c"; g.lineWidth = 5; g.beginPath(); g.rect(290, -8, 14, 15); g.fill(); g.stroke();
  // shine
  g.strokeStyle = "rgba(255,255,255,0.5)"; g.lineWidth = 3; g.beginPath(); g.moveTo(154, -3); g.lineTo(286, -3); g.stroke();
  g.restore();
}

function hourglassGlyph(g, cx, cy, h, frame, glass, sand) {
  const w = h * 0.62;
  g.save(); g.translate(cx, cy);
  g.fillStyle = frame; g.fillRect(-w * 0.62, -h / 2 - h * 0.07, w * 1.24, h * 0.09); g.fillRect(-w * 0.62, h / 2 - h * 0.02, w * 1.24, h * 0.09);
  g.fillStyle = glass;
  g.beginPath(); g.moveTo(-w / 2, -h / 2 + h * 0.03); g.lineTo(w / 2, -h / 2 + h * 0.03); g.lineTo(w * 0.07, 0); g.lineTo(w / 2, h / 2 - h * 0.02); g.lineTo(-w / 2, h / 2 - h * 0.02); g.lineTo(-w * 0.07, 0); g.closePath(); g.fill();
  g.fillStyle = sand;
  g.beginPath(); g.moveTo(-w * 0.3, -h * 0.17); g.lineTo(w * 0.3, -h * 0.17); g.lineTo(0, -h * 0.02); g.closePath(); g.fill();
  g.beginPath(); g.moveTo(-w * 0.44, h / 2 - h * 0.03); g.quadraticCurveTo(0, h * 0.18, w * 0.44, h / 2 - h * 0.03); g.closePath(); g.fill();
  g.fillRect(-1.5, -h * 0.03, 3, h * 0.42);
  g.restore();
}

// spec = { shirt, tx, txc, name }. Draws the whole 512 x 256 print.
export function drawShirt(g, spec) {
  const W = SHIRT_W, H = SHIRT_H, Y0 = SHIRT_ROW0, PH = H - Y0;
  const shirt = spec && spec.shirt;
  const base = shirt === "custom" ? SHIRT_COLORS[spec.txc | 0] || SHIRT_COLORS[0] : SHIRT_BASE[shirt] || "#ffffff";
  g.save();
  g.textAlign = "center"; g.textBaseline = "middle";
  g.fillStyle = base; g.fillRect(0, 0, W, H);
  if (shirt === "dj") {
    // a turntable on the shoulders, headphones over it, "DJ PLATY" in neon below
    const cx = W / 2, cy = Y0 + PH * 0.42;
    g.fillStyle = "#2b2b2b"; roundRect(g, cx - 120, cy - 62, 240, 124, 16); g.fill();
    g.strokeStyle = "#e0e0e0"; g.lineWidth = 4; roundRect(g, cx - 120, cy - 62, 240, 124, 16); g.stroke();
    g.fillStyle = "#0b0b0b"; g.beginPath(); g.arc(cx - 22, cy, 54, 0, TAU); g.fill();
    g.strokeStyle = "#3a3a3a"; g.lineWidth = 2;
    for (let r = 20; r < 52; r += 7) { g.beginPath(); g.arc(cx - 22, cy, r, 0, TAU); g.stroke(); }
    g.fillStyle = "#ff2bd6"; g.beginPath(); g.arc(cx - 22, cy, 15, 0, TAU); g.fill();
    g.fillStyle = "#e0e0e0"; g.beginPath(); g.arc(cx - 22, cy, 4, 0, TAU); g.fill();
    // tone arm
    g.strokeStyle = "#e0e0e0"; g.lineWidth = 6; g.lineCap = "round";
    g.beginPath(); g.moveTo(cx + 88, cy - 40); g.lineTo(cx + 70, cy + 20); g.lineTo(cx + 22, cy + 30); g.stroke();
    g.fillStyle = "#e0e0e0"; g.beginPath(); g.arc(cx + 88, cy - 40, 9, 0, TAU); g.fill();
    // sliders
    g.fillStyle = "#22e6ff"; g.fillRect(cx + 100, cy + 8, 8, 30); g.fillStyle = "#ff2bd6"; g.fillRect(cx + 84, cy + 18, 8, 20);
    // headphones arching over the deck
    g.strokeStyle = "#22e6ff"; g.lineWidth = 9;
    g.beginPath(); g.arc(cx, cy + 14, 138, Math.PI * 1.1, Math.PI * 1.9); g.stroke();
    g.fillStyle = "#22e6ff"; roundRect(g, cx - 152, cy - 14, 28, 50, 10); g.fill(); roundRect(g, cx + 124, cy - 14, 28, 50, 10); g.fill();
    g.lineCap = "butt";
    // neon text with a glow (drawn once; the shader pulses it)
    const ty = Y0 + PH * 0.84;
    g.shadowColor = "#ff2bd6"; g.shadowBlur = 18;
    fitText(g, "DJ", W / 2 - 112, ty, 96, 64, 36, "900", "#ff2bd6", "#ffffff", 3);
    g.shadowColor = "#22e6ff";
    fitText(g, "PLATY", W / 2 + 50, ty, 218, 64, 36, "900", "#22e6ff", "#ffffff", 3);
    g.shadowBlur = 0;
  } else if (shirt === "suit") {
    // a tailored back: centre seam, darker collar band at the shoulders, a half belt with buttons, two vents
    g.fillStyle = "#121826"; g.fillRect(0, Y0, W, 22);
        g.strokeStyle = "#141a28"; g.lineWidth = 4;
    g.beginPath(); g.moveTo(W / 2, Y0 + 22); g.lineTo(W / 2, H); g.stroke();
    g.strokeStyle = "rgba(255,255,255,0.05)"; g.lineWidth = 2;
    for (let x = 18; x < W; x += 22) { g.beginPath(); g.moveTo(x, Y0 + 22); g.lineTo(x, H); g.stroke(); }
    const by = Y0 + PH * 0.62;
    g.fillStyle = "#161c2a"; g.fillRect(W / 2 - 110, by, 220, 22);
    g.fillStyle = "#d4a73a"; g.beginPath(); g.arc(W / 2 - 92, by + 11, 8, 0, TAU); g.fill(); g.beginPath(); g.arc(W / 2 + 92, by + 11, 8, 0, TAU); g.fill();
    g.strokeStyle = "#0e131e"; g.lineWidth = 4;
    g.beginPath(); g.moveTo(W / 2 - 40, by + 22); g.lineTo(W / 2 - 40, H); g.stroke();
    g.beginPath(); g.moveTo(W / 2 + 40, by + 22); g.lineTo(W / 2 + 40, H); g.stroke();
    // shoulder seams
    g.strokeStyle = "#141a28"; g.lineWidth = 3;
    g.beginPath(); g.moveTo(70, Y0 + 22); g.quadraticCurveTo(110, Y0 + 90, 96, H); g.stroke();
    g.beginPath(); g.moveTo(W - 70, Y0 + 22); g.quadraticCurveTo(W - 110, Y0 + 90, W - 96, H); g.stroke();
  } else if (shirt === "shotgun") {
    // the cartoon shotgun along the top third, then the five lines
    drawShotgun(g, W / 2 - 150, Y0 + PH * 0.2, 300);
    const L = shotgunLines(spec.name);
    const top = Y0 + PH * 0.36, lh = (H - 6 - top) / 5;
    for (let i = 0; i < 5; i++) {
      const name = i === 4;
      fitText(g, L[i], W / 2, top + lh * (i + 0.5), W - 64, name ? 40 : 34, 14, "900", name ? "#ff8c1a" : "#ffffff", "#111111", name ? 6 : 5);
    }
  } else if (shirt === "custom") {
    const t = spec.tx || "";
    if (t) customText(g, t, 34, Y0 + PH * 0.08, W - 68, PH * 0.9, isLight(base));
  } else if (shirt === "hgarmor") {
    // brass plates with rivets, an engraved hourglass in the middle, a glass inset
    const gr = g.createLinearGradient(0, 0, W, 0);
    gr.addColorStop(0, "#8a6a3c"); gr.addColorStop(0.3, "#c9a46a"); gr.addColorStop(0.5, "#e2c48c"); gr.addColorStop(0.7, "#c9a46a"); gr.addColorStop(1, "#8a6a3c");
    g.fillStyle = gr; g.fillRect(0, Y0, W, PH);
    g.strokeStyle = "#6e5530"; g.lineWidth = 5;
    for (let k = 1; k < 4; k++) { const y = Y0 + (PH * k) / 4; g.beginPath(); g.moveTo(0, y); g.quadraticCurveTo(W / 2, y + 14, W, y); g.stroke(); }
    g.fillStyle = "#6e5530";
    for (let k = 0; k < 4; k++) for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(40 + i * 54, Y0 + 10 + (PH * k) / 4, 4.5, 0, TAU); g.fill(); }
    g.fillStyle = "#d8bb80"; g.beginPath(); g.arc(W / 2, Y0 + PH * 0.52, 66, 0, TAU); g.fill();
    g.strokeStyle = "#6e5530"; g.lineWidth = 6; g.beginPath(); g.arc(W / 2, Y0 + PH * 0.52, 66, 0, TAU); g.stroke();
    g.lineWidth = 2; g.beginPath(); g.arc(W / 2, Y0 + PH * 0.52, 56, 0, TAU); g.stroke();
    hourglassGlyph(g, W / 2, Y0 + PH * 0.52, 88, "#6e5530", "#bfe9ff", "#e0a83a");
  }
  g.restore();
  // the white block the extra pieces sample (above SHIRT_ROW0, never on the shell)
  g.fillStyle = "#ffffff"; g.fillRect(0, 0, 12, 12);
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
  g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r);
  g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y);
  g.closePath();
}

// ------------------------------------------------------------------------------------------------ aura
// the clock ring: an outer band, minute ticks, roman numerals, an inner band (white; the shader tints and animates)
export function drawAuraDisc(g, px) {
  const c = px / 2;
  g.clearRect(0, 0, px, px);
  g.save(); g.translate(c, c);
  g.strokeStyle = "#ffffff"; g.fillStyle = "#ffffff";
  g.lineWidth = px * 0.018; g.beginPath(); g.arc(0, 0, px * 0.475, 0, TAU); g.stroke();
  g.lineWidth = px * 0.006; g.beginPath(); g.arc(0, 0, px * 0.448, 0, TAU); g.stroke();
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * TAU, big = i % 5 === 0, r0 = px * (big ? 0.405 : 0.425), r1 = px * 0.445;
    g.lineWidth = px * (big ? 0.01 : 0.004);
    g.beginPath(); g.moveTo(Math.sin(a) * r0, -Math.cos(a) * r0); g.lineTo(Math.sin(a) * r1, -Math.cos(a) * r1); g.stroke();
  }
  const NUM = ["XII", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI"];
  g.font = "bold " + Math.round(px * 0.055) + "px Georgia, \"Times New Roman\", serif";
  g.textAlign = "center"; g.textBaseline = "middle";
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU, r = px * 0.355;
    g.save(); g.translate(Math.sin(a) * r, -Math.cos(a) * r); g.rotate(a); g.fillText(NUM[i], 0, 0); g.restore();
  }
  g.lineWidth = px * 0.008; g.beginPath(); g.arc(0, 0, px * 0.3, 0, TAU); g.stroke();
  g.lineWidth = px * 0.003; g.beginPath(); g.arc(0, 0, px * 0.285, 0, TAU); g.stroke();
  // a soft glow inside the ring (alpha only; tinted)
  const gr = g.createRadialGradient(0, 0, px * 0.05, 0, 0, px * 0.5);
  gr.addColorStop(0, "rgba(255,255,255,0.0)"); gr.addColorStop(0.55, "rgba(255,255,255,0.10)"); gr.addColorStop(0.92, "rgba(255,255,255,0.22)"); gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr; g.beginPath(); g.arc(0, 0, px * 0.5, 0, TAU); g.fill();
  g.restore();
}

// ------------------------------------------------------------------------------------------------ icons
// drawn in a 96-unit box (scaled to px); transparent background; a soft ground shadow under every item
function shadow(g, y, w) { g.fillStyle = "rgba(0,0,0,0.18)"; g.beginPath(); g.ellipse(48, y, w, w * 0.22, 0, 0, TAU); g.fill(); }
function ink(g, w) { g.strokeStyle = "#2a1d14"; g.lineWidth = w || 2.5; g.lineJoin = "round"; g.lineCap = "round"; }

function iconTopHat(g, tall) {
  const top = tall ? 6 : 26;
  shadow(g, 84, 34);
  ink(g);
  g.fillStyle = "#1b1b1f";
  g.beginPath(); g.ellipse(48, 76, 36, 9, 0, 0, TAU); g.fill(); g.stroke();
  const w0 = tall ? 15 : 22, w1 = tall ? 17 : 24;
  g.beginPath(); g.moveTo(48 - w1, 74); g.lineTo(48 - w0, top + 4); g.quadraticCurveTo(48, top - 2, 48 + w0, top + 4); g.lineTo(48 + w1, 74); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = "#7a1020"; g.fillRect(48 - w1 + 1, 62, (w1 - 1) * 2, 9);
  if (tall) { g.fillStyle = "#d4a73a"; g.fillRect(48 - 15.5, 26, 31, 6); }
  else { g.fillStyle = "#d4a73a"; g.fillRect(44, 63, 8, 7); }
  g.fillStyle = "rgba(255,255,255,0.22)"; g.fillRect(48 - w0 + 4, top + 8, 4, 70 - top - 12);
}

function iconHourglass(g, x, y, h) { hourglassGlyph(g, x, y, h, "#c9a227", "#bfe9ff", "#ffd27a"); }

export function drawIcon(g, id, px) {
  const s = (px || 96) / 96;
  g.save();
  g.clearRect(0, 0, 96 * s, 96 * s);
  g.scale(s, s);
  g.lineJoin = "round"; g.lineCap = "round";
  switch (id) {
    case "beach": {
      shadow(g, 82, 40); ink(g);
      g.fillStyle = "#e8c872"; g.beginPath(); g.ellipse(48, 66, 42, 13, 0, 0, TAU); g.fill(); g.stroke();
      g.beginPath(); g.moveTo(26, 64); g.quadraticCurveTo(26, 30, 48, 30); g.quadraticCurveTo(70, 30, 70, 64); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = "#d94b3d"; g.beginPath(); g.moveTo(26, 64); g.lineTo(70, 64); g.lineTo(69, 54); g.lineTo(27, 54); g.closePath(); g.fill();
      g.fillStyle = "#fff4f0"; for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; g.beginPath(); g.arc(32 + Math.cos(a) * 6, 55 + Math.sin(a) * 6, 5, 0, TAU); g.fill(); }
      g.fillStyle = "#ffcf33"; g.beginPath(); g.arc(32, 55, 4, 0, TAU); g.fill();
      g.strokeStyle = "rgba(120,80,20,0.4)"; g.lineWidth = 1.5; for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(36 + i * 6, 34); g.lineTo(36 + i * 6, 52); g.stroke(); }
      break;
    }
    case "umbrella": {
      shadow(g, 86, 30); ink(g);
      const C = ["#ff5a5a", "#ffe14d", "#4dc3ff", "#ffffff"];
      for (let i = 0; i < 8; i++) {
        const a0 = Math.PI + (i / 8) * Math.PI, a1 = Math.PI + ((i + 1) / 8) * Math.PI;
        g.fillStyle = C[i % 4]; g.beginPath(); g.moveTo(48, 20); g.lineTo(48 + Math.cos(a0) * 42, 48 + Math.sin(a0) * 6); g.quadraticCurveTo(48 + Math.cos((a0 + a1) / 2) * 38, 54, 48 + Math.cos(a1) * 42, 48 + Math.sin(a1) * 6); g.closePath(); g.fill(); g.stroke();
      }
      g.fillStyle = "#ff5a5a"; g.beginPath(); g.arc(48, 17, 4, 0, TAU); g.fill(); g.stroke();
      g.strokeStyle = "#bbbbbb"; g.lineWidth = 3; g.beginPath(); g.moveTo(48, 52); g.lineTo(48, 72); g.stroke(); ink(g);
      g.fillStyle = "#6a6a6a"; g.beginPath(); g.ellipse(48, 76, 22, 6, 0, 0, TAU); g.fill(); g.stroke();
      break;
    }
    case "dj": {
      shadow(g, 88, 34); ink(g);
      g.fillStyle = "#141414"; tshirt(g); g.fill(); g.stroke();
      g.fillStyle = "#2b2b2b"; g.beginPath(); g.arc(48, 48, 15, 0, TAU); g.fill();
      g.strokeStyle = "#555"; g.lineWidth = 1; for (let r = 6; r < 15; r += 3) { g.beginPath(); g.arc(48, 48, r, 0, TAU); g.stroke(); }
      g.fillStyle = "#ff2bd6"; g.beginPath(); g.arc(48, 48, 4, 0, TAU); g.fill();
      g.strokeStyle = "#22e6ff"; g.lineWidth = 3.5; g.beginPath(); g.arc(48, 50, 21, Math.PI * 1.1, Math.PI * 1.9); g.stroke();
      g.font = "900 13px " + FONT; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillStyle = "#ff2bd6"; g.fillText("DJ", 37, 74); g.fillStyle = "#22e6ff"; g.fillText("PLATY", 57, 74);
      break;
    }
    case "alarm": {
      shadow(g, 86, 30); ink(g);
      g.fillStyle = "#d4a73a"; g.beginPath(); g.arc(28, 28, 11, Math.PI, 0); g.closePath(); g.fill(); g.stroke(); g.beginPath(); g.arc(68, 28, 11, Math.PI, 0); g.closePath(); g.fill(); g.stroke();
      g.strokeStyle = "#2a1d14"; g.beginPath(); g.moveTo(40, 20); g.lineTo(56, 20); g.stroke();
      g.fillStyle = "#ff2a2a"; g.beginPath(); g.arc(48, 18, 4.5, 0, TAU); g.fill(); g.stroke();
      g.fillStyle = "rgba(255,42,42,0.35)"; g.beginPath(); g.arc(48, 18, 9, 0, TAU); g.fill();
      ink(g); g.fillStyle = "#e2262e"; g.beginPath(); g.arc(48, 52, 27, 0, TAU); g.fill(); g.stroke();
      g.fillStyle = "#fffaf0"; g.beginPath(); g.arc(48, 52, 20, 0, TAU); g.fill();
      g.strokeStyle = "#222"; g.lineWidth = 3; g.beginPath(); g.moveTo(48, 52); g.lineTo(48, 38); g.moveTo(48, 52); g.lineTo(58, 56); g.stroke();
      ink(g); g.beginPath(); g.moveTo(32, 74); g.lineTo(26, 82); g.moveTo(64, 74); g.lineTo(70, 82); g.stroke();
      break;
    }
    case "tophat": iconTopHat(g, false); break;
    case "tallhat": iconTopHat(g, true); break;
    case "suit": {
      shadow(g, 88, 34); ink(g);
      g.fillStyle = "#1d2433"; tshirt(g); g.fill(); g.stroke();
      g.fillStyle = "#f4f4f4"; g.beginPath(); g.moveTo(38, 22); g.lineTo(48, 40); g.lineTo(58, 22); g.closePath(); g.fill();
      g.fillStyle = "#121826"; g.beginPath(); g.moveTo(36, 22); g.lineTo(48, 50); g.lineTo(40, 58); g.lineTo(30, 30); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(60, 22); g.lineTo(48, 50); g.lineTo(56, 58); g.lineTo(66, 30); g.closePath(); g.fill();
      g.fillStyle = "#c41e3a"; g.beginPath(); g.moveTo(45, 28); g.lineTo(51, 28); g.lineTo(53, 50); g.lineTo(48, 56); g.lineTo(43, 50); g.closePath(); g.fill();
      g.fillStyle = "#d4a73a"; for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(48, 62 + i * 8, 2.6, 0, TAU); g.fill(); }
      break;
    }
    case "wig": {
      shadow(g, 84, 34); ink(g, 2);
      const B = [[30, 58, 14], [66, 58, 14], [36, 40, 14], [60, 40, 14], [48, 30, 15], [48, 50, 16], [24, 72, 10], [72, 72, 10]];
      for (const b of B) { g.fillStyle = "#e0a83a"; g.beginPath(); g.arc(b[0], b[1], b[2], 0, TAU); g.fill(); g.stroke(); }
      for (const b of B) { g.fillStyle = "#ffcf5a"; g.beginPath(); g.arc(b[0] - 2, b[1] - 2, b[2] * 0.72, 0, TAU); g.fill(); g.strokeStyle = "rgba(160,100,20,0.6)"; g.beginPath(); g.arc(b[0], b[1], b[2] * 0.4, 0.5, 4.5); g.stroke(); }
      // a little "throw" swoosh
      g.strokeStyle = "rgba(77,195,255,0.9)"; g.lineWidth = 3; g.beginPath(); g.arc(48, 52, 44, -0.5, 0.4); g.stroke();
      break;
    }
    case "green": case "magma": {
      platyIcon(g, id === "green" ? "#3fa34d" : "#2a1a14", id === "green" ? "#c9f2b0" : "#3a2418", id === "green" ? "#2b5e2f" : "#1a1110");
      if (id === "green") {
        g.strokeStyle = "rgba(120,255,140,0.9)"; g.fillStyle = "rgba(200,255,210,0.35)"; g.lineWidth = 2;
        for (const b of [[30, 22, 6], [42, 12, 4], [56, 20, 5], [66, 8, 3.5]]) { g.beginPath(); g.arc(b[0], b[1], b[2], 0, TAU); g.fill(); g.stroke(); }
      } else {
        g.strokeStyle = "#ff7a1a"; g.lineWidth = 2.5;
        g.beginPath(); g.moveTo(26, 52); g.lineTo(34, 48); g.lineTo(40, 54); g.lineTo(48, 46); g.moveTo(52, 58); g.lineTo(58, 52); g.lineTo(64, 56); g.stroke();
        g.strokeStyle = "#ffd040"; g.lineWidth = 1.2; g.stroke();
        g.fillStyle = "#ff9a2a"; for (const e of [[30, 26], [44, 16], [60, 24]]) { g.beginPath(); g.arc(e[0], e[1], 2.6, 0, TAU); g.fill(); }
      }
      break;
    }
    case "crown": {
      shadow(g, 84, 32); ink(g);
      const gr = g.createLinearGradient(0, 72, 0, 24); gr.addColorStop(0, "#b8860b"); gr.addColorStop(0.6, "#f5c542"); gr.addColorStop(1, "#fff3b0");
      g.fillStyle = gr;
      g.beginPath(); g.moveTo(18, 74); g.lineTo(14, 30); g.lineTo(31, 50); g.lineTo(48, 22); g.lineTo(65, 50); g.lineTo(82, 30); g.lineTo(78, 74); g.closePath(); g.fill(); g.stroke();
      const G = ["#ff2d55", "#2d7dff", "#2ddf6a", "#b44dff", "#e8fbff"];
      const P = [[14, 28], [31, 48], [48, 20], [65, 48], [82, 28]];
      for (let i = 0; i < 5; i++) { g.fillStyle = G[i]; g.beginPath(); g.moveTo(P[i][0], P[i][1] - 7); g.lineTo(P[i][0] + 5, P[i][1]); g.lineTo(P[i][0], P[i][1] + 5); g.lineTo(P[i][0] - 5, P[i][1]); g.closePath(); g.fill(); g.stroke(); }
      for (let i = 0; i < 5; i++) { g.fillStyle = G[(i + 2) % 5]; g.beginPath(); g.arc(24 + i * 12, 64, 3.6, 0, TAU); g.fill(); }
      g.fillStyle = "#ffffff"; for (const p of [[48, 14], [20, 22], [84, 40]]) star(g, p[0], p[1], 4);
      break;
    }
    case "hgarmor": {
      shadow(g, 88, 34); ink(g);
      g.fillStyle = "#b08d57"; tshirt(g); g.fill(); g.stroke();
      g.fillStyle = "#6e5530"; g.beginPath(); g.ellipse(26, 26, 11, 7, -0.4, 0, TAU); g.fill(); g.beginPath(); g.ellipse(70, 26, 11, 7, 0.4, 0, TAU); g.fill();
      g.fillStyle = "#d8bb80"; g.beginPath(); g.arc(48, 52, 15, 0, TAU); g.fill(); g.stroke();
      iconHourglass(g, 48, 52, 20);
      g.fillStyle = "#6e5530"; for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(32 + i * 10.6, 78, 1.8, 0, TAU); g.fill(); }
      break;
    }
    case "hghat": {
      shadow(g, 86, 28); ink(g);
      g.fillStyle = "#c9a227"; g.beginPath(); g.moveTo(24, 78); g.quadraticCurveTo(48, 58, 72, 78); g.closePath(); g.fill(); g.stroke();
      g.fillRect(30, 62, 36, 5); g.fillRect(30, 18, 36, 5);
      g.strokeStyle = "#8a6d15"; g.lineWidth = 3; for (const x of [33, 48, 63]) { g.beginPath(); g.moveTo(x, 22); g.lineTo(x, 62); g.stroke(); }
      iconHourglass(g, 48, 42, 40);
      break;
    }
    case "sandals": {
      shadow(g, 84, 38); ink(g);
      for (const x of [30, 66]) {
        g.fillStyle = "#7a4b2a"; g.beginPath(); g.ellipse(x, 60, 13, 24, x < 48 ? -0.15 : 0.15, 0, TAU); g.fill(); g.stroke();
        g.strokeStyle = "#5a3519"; g.lineWidth = 5; g.beginPath(); g.moveTo(x - 12, 52); g.quadraticCurveTo(x, 42, x + 12, 52); g.stroke();
        g.beginPath(); g.moveTo(x - 12, 68); g.quadraticCurveTo(x, 58, x + 12, 68); g.stroke(); ink(g);
        iconHourglass(g, x, 52, 10);
      }
      break;
    }
    case "grass": case "tallgrass": {
      shadow(g, 84, 28);
      const tall = id === "tallgrass", R = rng(tall ? 9 : 5), n = tall ? 16 : 13;
      for (let i = 0; i < n; i++) {
        const x = 26 + (i / (n - 1)) * 44 + (R() - 0.5) * 4, h = (tall ? 52 : 30) + R() * (tall ? 22 : 12), lean = (x - 48) * 0.5 + (R() - 0.5) * 10;
        const gr = g.createLinearGradient(0, 80, 0, 80 - h); gr.addColorStop(0, "#2f7d1f"); gr.addColorStop(1, "#7bd65a");
        g.fillStyle = gr; g.strokeStyle = "#1d4f12"; g.lineWidth = 1.2;
        g.beginPath(); g.moveTo(x - 3.5, 80); g.quadraticCurveTo(x + lean * 0.3, 80 - h * 0.6, x + lean, 80 - h); g.quadraticCurveTo(x + lean * 0.3 + 2, 80 - h * 0.6, x + 3.5, 80); g.closePath(); g.fill(); g.stroke();
      }
      if (tall) for (const d of [[34, 22], [62, 16], [50, 30]]) { g.fillStyle = "#ffffff"; for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU; g.beginPath(); g.arc(d[0] + Math.cos(a) * 3.6, d[1] + Math.sin(a) * 3.6, 2.6, 0, TAU); g.fill(); } g.fillStyle = "#ffd23f"; g.beginPath(); g.arc(d[0], d[1], 2.4, 0, TAU); g.fill(); }
      break;
    }
    case "shotgun": {
      shadow(g, 88, 34); ink(g);
      g.fillStyle = "#4a5a2a"; tshirt(g); g.fill(); g.stroke();
      drawShotgun(g, 26, 36, 44);
      g.fillStyle = "#ffffff"; for (let i = 0; i < 3; i++) g.fillRect(30, 50 + i * 7, 36 - i * 6, 3);
      g.fillStyle = "#ff8c1a"; g.fillRect(34, 71, 28, 4);
      break;
    }
    case "custom": {
      shadow(g, 88, 34); ink(g);
      g.fillStyle = "#ffd23f"; tshirt(g); g.fill(); g.stroke();
      g.font = "900 17px " + FONT; g.textAlign = "center"; g.textBaseline = "middle";
      g.lineWidth = 3; g.strokeStyle = "#ffffff"; g.strokeText("ABC", 48, 54); g.fillStyle = "#111"; g.fillText("ABC", 48, 54);
      // a pencil
      g.save(); g.translate(70, 70); g.rotate(-0.8);
      g.fillStyle = "#ff8c1a"; g.fillRect(-3, -16, 6, 22); g.fillStyle = "#f3d6a4"; g.beginPath(); g.moveTo(-3, 6); g.lineTo(3, 6); g.lineTo(0, 12); g.closePath(); g.fill();
      g.restore();
      break;
    }
    case "idaura": {
      g.fillStyle = "rgba(77,166,255,0.18)"; g.beginPath(); g.ellipse(48, 66, 44, 18, 0, 0, TAU); g.fill();
      g.strokeStyle = "#7fe0ff"; g.lineWidth = 2.5; g.beginPath(); g.ellipse(48, 66, 40, 15, 0, 0, TAU); g.stroke();
      g.lineWidth = 1.4; for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; g.beginPath(); g.moveTo(48 + Math.cos(a) * 33, 66 + Math.sin(a) * 12.4); g.lineTo(48 + Math.cos(a) * 38, 66 + Math.sin(a) * 14.3); g.stroke(); }
      g.strokeStyle = "#4da6ff"; g.lineWidth = 3; g.beginPath(); g.ellipse(48, 44, 30, 9, -0.25, 0, TAU); g.stroke();
      g.strokeStyle = "#9fdcff"; g.lineWidth = 2.5; g.beginPath(); g.ellipse(48, 34, 22, 7, 0.3, 0, TAU); g.stroke();
      iconHourglass(g, 48, 50, 30);
      g.fillStyle = "#6dff8a"; for (const p of [[20, 30, 2.5], [76, 22, 2], [66, 46, 2.6], [30, 14, 1.8], [56, 10, 2.2]]) { g.beginPath(); g.arc(p[0], p[1], p[2], 0, TAU); g.fill(); }
      break;
    }
    default: {
      g.fillStyle = "#ccc"; g.beginPath(); g.arc(48, 48, 30, 0, TAU); g.fill();
    }
  }
  g.restore();
}

function star(g, x, y, r) {
  g.beginPath();
  for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU, rr = i % 2 ? r * 0.35 : r; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  g.closePath(); g.fill();
}

function tshirt(g) {
  g.beginPath();
  g.moveTo(34, 18); g.quadraticCurveTo(48, 28, 62, 18);
  g.lineTo(84, 30); g.lineTo(76, 44); g.lineTo(68, 40);
  g.lineTo(68, 84); g.lineTo(28, 84); g.lineTo(28, 40);
  g.lineTo(20, 44); g.lineTo(12, 30); g.closePath();
}

function platyIcon(g, fur, belly, bill) {
  shadow(g, 82, 38); ink(g);
  g.fillStyle = fur;
  g.beginPath(); g.ellipse(18, 66, 13, 8, -0.3, 0, TAU); g.fill(); g.stroke(); // tail
  g.beginPath(); g.ellipse(46, 60, 28, 17, 0, 0, TAU); g.fill(); g.stroke();   // body
  g.fillStyle = belly; g.beginPath(); g.ellipse(48, 70, 20, 6, 0, 0, Math.PI); g.fill();
  g.fillStyle = fur; g.beginPath(); g.ellipse(68, 52, 13, 11, 0, 0, TAU); g.fill(); g.stroke();      // head
  g.fillStyle = bill; g.beginPath(); g.ellipse(84, 56, 11, 5, 0.1, 0, TAU); g.fill(); g.stroke();   // bill
  g.fillStyle = "#111"; g.beginPath(); g.arc(70, 49, 2, 0, TAU); g.fill();
  g.fillStyle = bill; for (const x of [32, 58]) { g.beginPath(); g.ellipse(x, 77, 6, 3, 0, 0, TAU); g.fill(); }
}
