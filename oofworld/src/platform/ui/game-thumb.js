// src/platform/ui/game-thumb.js — the procedural thumbnail on every front-page game card
// (spec 06 §5.7, the front page). ARCHITECTURE §2: no image assets, so a thumbnail is a
// small 2D canvas painted from the game's key — the same key always paints the same
// picture, so a card is recognisable from one visit to the next.
//
// The scene is a little isometric-ish "place": a sky gradient in the game's colour, a
// ground band, a few seeded cubes standing on it, and the game's icon big in front.

// FNV-1a over the key — a stable 32-bit seed. Not security, just "same key, same art".
function hashKey(key) {
  let h = 0x811c9dc5;
  const s = String(key || "");
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

// mulberry32 — a tiny seeded generator so the cube layout is deterministic per key.
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hexToHsl(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ""));
  if (!m) return null;
  const n = parseInt(m[1], 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return { h: h * 60, s, l };
}

const hsl = (h, s, l) => `hsl(${Math.round(((h % 360) + 360) % 360)},${Math.round(s)}%,${Math.round(l)}%)`;

// gameThumb({ key, icon, color, width, height }) -> HTMLCanvasElement
// `color` is optional (#rrggbb); without it the hue comes from the key.
export function gameThumb(opts = {}) {
  const width = opts.width || 128;
  const height = opts.height || 96;
  const canvas = document.createElement("canvas");
  const dpr = Math.min(2, (typeof devicePixelRatio === "number" && devicePixelRatio) || 1);
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  canvas.style.width = width + "px";
  canvas.style.height = height + "px";
  canvas.setAttribute("aria-hidden", "true");
  const g = canvas.getContext("2d");
  if (!g) return canvas;
  g.scale(dpr, dpr);

  const seed = hashKey(opts.key);
  const rand = seeded(seed);
  // Places with a painted scene of their own (2026-12-17: doom) skip the generic cubes
  if (opts.key === "doom") { paintDoom(g, width, height, rand); return canvas; }
  const base = hexToHsl(opts.color);
  const hue = base ? base.h : seed % 360;

  // sky
  const sky = g.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, hsl(hue + 20, 70, 62));
  sky.addColorStop(1, hsl(hue - 10, 65, 34));
  g.fillStyle = sky;
  g.fillRect(0, 0, width, height);

  // a soft sun / glow
  const sx = width * (0.2 + rand() * 0.6);
  const glow = g.createRadialGradient(sx, height * 0.18, 2, sx, height * 0.18, width * 0.45);
  glow.addColorStop(0, "rgba(255,255,255,0.55)");
  glow.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = glow;
  g.fillRect(0, 0, width, height);

  // ground band
  const groundY = height * 0.68;
  g.fillStyle = hsl(hue + 140, 38, 30);
  g.fillRect(0, groundY, width, height - groundY);
  g.fillStyle = "rgba(255,255,255,0.08)";
  for (let x = -height; x < width; x += 12) {
    g.beginPath();
    g.moveTo(x, height);
    g.lineTo(x + (height - groundY), groundY);
    g.lineTo(x + (height - groundY) + 4, groundY);
    g.lineTo(x + 4, height);
    g.closePath();
    g.fill();
  }

  // seeded cubes: a front face plus a lighter top and darker side, standing on the ground
  const cubes = 4 + Math.floor(rand() * 4);
  for (let i = 0; i < cubes; i++) {
    const s = 8 + rand() * 18;
    const x = rand() * (width - s);
    const lift = rand() < 0.3 ? rand() * 20 : 0;
    const y = groundY - s - lift + rand() * 6;
    const ch = hue + (rand() < 0.5 ? 180 : 40) + rand() * 40;
    const depth = s * 0.35;
    g.fillStyle = hsl(ch, 70, 58);
    g.fillRect(x, y, s, s);
    g.fillStyle = hsl(ch, 70, 72);
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + depth, y - depth);
    g.lineTo(x + s + depth, y - depth);
    g.lineTo(x + s, y);
    g.closePath();
    g.fill();
    g.fillStyle = hsl(ch, 70, 40);
    g.beginPath();
    g.moveTo(x + s, y);
    g.lineTo(x + s + depth, y - depth);
    g.lineTo(x + s + depth, y + s - depth);
    g.lineTo(x + s, y + s);
    g.closePath();
    g.fill();
  }

  // the icon, big, with a shadow so it reads on any palette
  if (opts.icon) {
    const size = Math.round(Math.min(width, height) * 0.46);
    g.font = `${size}px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",system-ui,sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.shadowColor = "rgba(0,0,0,0.45)";
    g.shadowBlur = 8;
    g.shadowOffsetY = 2;
    g.fillText(String(opts.icon), width / 2, height * 0.5);
    g.shadowColor = "transparent";
  }

  // vignette
  const vig = g.createLinearGradient(0, height * 0.6, 0, height);
  vig.addColorStop(0, "rgba(0,0,0,0)");
  vig.addColorStop(1, "rgba(0,0,0,0.35)");
  g.fillStyle = vig;
  g.fillRect(0, 0, width, height);
  return canvas;
}

// Oof's Mountains of Doom: a crying noob at the foot of an ERUPTING volcano — lava spray,
// smoke, glowing lava rivers. Pure 2D canvas like the rest of this file.
function paintDoom(g, w, h, rand) {
  const sky = g.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, "#1a0b12");
  sky.addColorStop(0.55, "#6b1a12");
  sky.addColorStop(1, "#ff7a2a");
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  const cx = w * 0.56, peakY = h * 0.3, baseY = h * 0.86;
  // smoke column
  for (let i = 0; i < 14; i++) {
    const t = i / 13;
    const r = w * (0.06 + t * 0.12);
    g.fillStyle = `rgba(${40 + i * 3},${30 + i * 2},${34 + i * 2},${0.75 - t * 0.35})`;
    g.beginPath();
    g.arc(cx + Math.sin(i * 1.7) * w * 0.05 + t * w * 0.1, peakY - t * h * 0.32, r, 0, Math.PI * 2);
    g.fill();
  }
  // eruption glow
  const glow = g.createRadialGradient(cx, peakY, 1, cx, peakY, w * 0.32);
  glow.addColorStop(0, "rgba(255,230,120,0.95)");
  glow.addColorStop(0.35, "rgba(255,110,30,0.55)");
  glow.addColorStop(1, "rgba(255,60,20,0)");
  g.fillStyle = glow;
  g.fillRect(0, 0, w, h);
  // the volcano
  g.fillStyle = "#2a1c1a";
  g.beginPath();
  g.moveTo(cx - w * 0.62, baseY);
  g.lineTo(cx - w * 0.07, peakY);
  g.lineTo(cx + w * 0.07, peakY);
  g.lineTo(cx + w * 0.62, baseY);
  g.closePath();
  g.fill();
  g.fillStyle = "#3a2723";
  g.beginPath();
  g.moveTo(cx + w * 0.07, peakY);
  g.lineTo(cx + w * 0.62, baseY);
  g.lineTo(cx + w * 0.2, baseY);
  g.closePath();
  g.fill();
  // glowing lava rivers down the slopes
  g.lineCap = "round";
  for (const [dx, bend, end] of [[-0.03, -0.12, -0.34], [0.02, 0.08, 0.06], [0.05, 0.16, 0.38]]) {
    for (const [lw, col] of [[w * 0.035, "rgba(255,80,20,0.45)"], [w * 0.016, "#ff8a1f"], [w * 0.006, "#ffe27a"]]) {
      g.strokeStyle = col;
      g.lineWidth = lw;
      g.beginPath();
      g.moveTo(cx + dx * w, peakY + 2);
      g.quadraticCurveTo(cx + bend * w, (peakY + baseY) / 2, cx + end * w, baseY);
      g.stroke();
    }
  }
  // lava spray: arcs of glowing blobs
  for (let i = 0; i < 26; i++) {
    const a = -Math.PI / 2 + (rand() - 0.5) * 2.2;
    const d = (0.08 + rand() * 0.3) * w;
    const x = cx + Math.cos(a) * d, y = peakY + Math.sin(a) * d * 0.8 + d * d / w * 0.6;
    const r = 1 + rand() * w * 0.018;
    g.fillStyle = rand() < 0.4 ? "#ffe27a" : "#ff6a1a";
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  // ground
  g.fillStyle = "#1c1210";
  g.fillRect(0, baseY, w, h - baseY);
  g.fillStyle = "#ff6a1a";
  g.fillRect(0, baseY, w, Math.max(1, h * 0.012));
  // the crying noob, bottom left, looking up at it
  const s = h * 0.075;        // one "stud" in pixels
  const nx = w * 0.2, ny = baseY;
  g.fillStyle = "#4caf50";   // legs
  g.fillRect(nx - s, ny - s * 2.2, s * 0.95, s * 2.2);
  g.fillRect(nx + s * 0.05, ny - s * 2.2, s * 0.95, s * 2.2);
  g.fillStyle = "#1e6fd9";   // torso
  g.fillRect(nx - s, ny - s * 4.4, s * 2, s * 2.2);
  g.fillStyle = "#f5cd30";   // arms + head
  g.fillRect(nx - s * 1.9, ny - s * 4.4, s * 0.85, s * 2.1);
  g.fillRect(nx + s * 1.05, ny - s * 4.4, s * 0.85, s * 2.1);
  g.fillRect(nx - s * 0.75, ny - s * 5.9, s * 1.5, s * 1.45);
  g.fillStyle = "#111";      // sad face
  g.fillRect(nx - s * 0.45, ny - s * 5.5, s * 0.22, s * 0.22);
  g.fillRect(nx + s * 0.23, ny - s * 5.5, s * 0.22, s * 0.22);
  g.lineWidth = Math.max(1, s * 0.12);
  g.strokeStyle = "#111";
  g.beginPath(); g.arc(nx, ny - s * 4.75, s * 0.32, Math.PI * 1.15, Math.PI * 1.85); g.stroke();
  g.fillStyle = "#6fd0ff";   // tears
  for (const sx of [-0.34, 0.34]) {
    g.beginPath(); g.ellipse(nx + sx * s, ny - s * 5.05, s * 0.11, s * 0.24, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.ellipse(nx + sx * s * 1.5, ny - s * 4.3, s * 0.09, s * 0.18, 0, 0, Math.PI * 2); g.fill();
  }
  // embers + vignette
  for (let i = 0; i < 18; i++) {
    g.fillStyle = `rgba(255,${120 + Math.floor(rand() * 100)},40,${0.5 + rand() * 0.5})`;
    g.fillRect(rand() * w, rand() * h * 0.8, 1.2, 1.2);
  }
  const vig = g.createLinearGradient(0, h * 0.6, 0, h);
  vig.addColorStop(0, "rgba(0,0,0,0)");
  vig.addColorStop(1, "rgba(0,0,0,0.35)");
  g.fillStyle = vig;
  g.fillRect(0, 0, w, h);
}
