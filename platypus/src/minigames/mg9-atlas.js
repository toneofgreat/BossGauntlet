// mg9-atlas.js - MINIGAME 9 "ZOMBIE SMACK": every picture in the minigame on ONE 1024 x 1024 canvas, drawn once at build
// (MINIGAMES.md M9). Nothing here runs per frame.
//   createAtlas(THREE) -> { texture, R: { name: [u0, v0, u1, v1] }, zombie(kind, frame) -> rect }
// Layout: rows 0..6 = the 7 zombie kinds (cells 128 px): frames 0-3 walk, 4 smacked (dizzy), 5 digging up.
// Row 7: mallet, star / sparkle / arrow / heart, flower, dirt puff, mound, saucepan, balloon, fluff.
// Right strip (x 768..1024): house, hills, fence board, mailbox, white, glow, shadow, moon, sun, cloud.
// All zombies face LEFT (they walk to the house on the left). Plush, stitched, button eyes, arms out, silly.

const S = 1024, C = 128;

export function createAtlas(THREE) {
  const cv = document.createElement("canvas");
  cv.width = cv.height = S;
  const g = cv.getContext("2d");
  g.clearRect(0, 0, S, S);
  const R = Object.create(null);
  const rect = (name, x, y, w, h) => { R[name] = [(x + 1) / S, 1 - (y + h - 1) / S, (x + w - 1) / S, 1 - (y + 1) / S]; };

  // ---------------------------------------------------------------- helpers
  const INK = "#2a2633";
  function ell(x, y, rx, ry, rot, fill, stroke, lw) {
    g.beginPath(); g.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot || 0, 0, Math.PI * 2);
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.lineWidth = lw || 3; g.strokeStyle = stroke; g.stroke(); }
  }
  function rr(x, y, w, h, r) {
    g.beginPath(); g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
    g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h); g.lineTo(x + r, y + h);
    g.quadraticCurveTo(x, y + h, x, y + h - r); g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath();
  }
  function line(pts, color, lw, cap) {
    g.beginPath(); g.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
    g.strokeStyle = color; g.lineWidth = lw; g.lineCap = cap || "round"; g.lineJoin = "round"; g.stroke();
  }
  function shade(c, k) { // "#rrggbb" lighter (k > 0) or darker (k < 0)
    const n = parseInt(c.slice(1), 16);
    let r = (n >> 16) & 255, gg = (n >> 8) & 255, b = n & 255;
    if (k > 0) { r += (255 - r) * k; gg += (255 - gg) * k; b += (255 - b) * k; } else { r *= 1 + k; gg *= 1 + k; b *= 1 + k; }
    return "rgb(" + (r | 0) + "," + (gg | 0) + "," + (b | 0) + ")";
  }
  function stitchLine(x0, y0, x1, y1, n, color) {
    g.strokeStyle = color; g.lineWidth = 2; g.lineCap = "round";
    const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1, px = -dy / L * 4, py = dx / L * 4;
    line([x0, y0, x1, y1], color, 1.5);
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = x0 + dx * t, y = y0 + dy * t;
      g.beginPath(); g.moveTo(x - px, y - py); g.lineTo(x + px, y + py); g.stroke();
    }
  }
  function button(x, y, r, color) {
    ell(x, y, r, r, 0, color, INK, 2);
    ell(x - r * 0.25, y - r * 0.3, r * 0.35, r * 0.22, -0.5, "rgba(255,255,255,.55)");
    g.fillStyle = INK;
    for (const [a, b] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]]) { g.beginPath(); g.arc(x + a * r, y + b * r, Math.max(0.8, r * 0.12), 0, 7); g.fill(); }
  }
  function star(x, y, r, fill, pts) {
    pts = pts || 5;
    g.beginPath();
    for (let i = 0; i < pts * 2; i++) {
      const a = -Math.PI / 2 + i * Math.PI / pts, rr2 = i % 2 ? r * 0.45 : r;
      g.lineTo(x + Math.cos(a) * rr2, y + Math.sin(a) * rr2);
    }
    g.closePath(); g.fillStyle = fill; g.fill();
    g.lineWidth = 2.5; g.strokeStyle = INK; g.lineJoin = "round"; g.stroke();
  }

  // ---------------------------------------------------------------- the zombies
  const KIND = [
    { body: "#8fae8a", belly: "#cfdcb9", bill: "#55665e", tail: "#6f8a6a" },             // shambler
    { body: "#7db9aa", belly: "#cfe6d8", bill: "#4f6a66", tail: "#5f9488" },             // runner
    { body: "#a497bd", belly: "#ddd5e8", bill: "#5b5570", tail: "#857aa0" },             // helmet
    { body: "#a3a06a", belly: "#dcd8a8", bill: "#5f5c43", tail: "#878452" },             // digger
    { body: "#cf9fae", belly: "#f1d6dc", bill: "#6d5560", tail: "#b27f90" },             // big mama
    { body: "#8eaad0", belly: "#d4e1f1", bill: "#4f5d74", tail: "#7290ba" },             // balloon
    { body: "#79a36c", belly: "#cfe0b4", bill: "#4b5e45", tail: "#5d8653" },             // king
  ];
  // one zombie in a 128 cell at (ox, oy). frame 0..3 walk, 4 smacked (dizzy), 5 digging up out of the dirt
  function zombie(ox, oy, kind, frame) {
    const P = KIND[kind];
    g.save();
    g.translate(ox, oy);
    g.beginPath(); g.rect(2, 2, C - 4, C - 4); g.clip();
    const dizzy = frame === 4, dig = frame === 5;
    const ph = (frame % 4) / 4 * Math.PI * 2;
    const runner = kind === 1, mama = kind === 4, balloon = kind === 5, king = kind === 6;
    let sw = dizzy || dig ? 0 : Math.sin(ph) * (runner ? 11 : 7);
    const bob = dizzy || dig ? 0 : -Math.abs(Math.cos(ph)) * 3;
    const sc = mama ? 1.0 : 0.94;
    // everything is drawn around the body centre, feet on y = 122
    g.translate(64, 122);
    g.scale(sc, sc);
    if (runner && !dizzy && !dig) g.rotate(-0.1);
    const by = -44 + bob; // body centre y
    if (dig) g.translate(0, 26); // only the top half is out of the ground

    // king's cape behind everything
    if (king) {
      g.beginPath(); g.moveTo(-6, by - 22); g.quadraticCurveTo(40, by - 10, 44, by + 30); g.lineTo(-2, by + 26); g.closePath();
      g.fillStyle = "#c8324a"; g.fill(); g.lineWidth = 3; g.strokeStyle = INK; g.stroke();
      g.beginPath(); g.moveTo(-6, by - 22); g.lineTo(20, by - 16); g.lineWidth = 6; g.strokeStyle = "#f4f0e6"; g.stroke();
    }
    // tail: the flat beaver paddle, sticking out behind (right), stitched
    if (!dig) {
      const tw = dizzy ? 0.1 : Math.sin(ph + 1) * 0.12;
      g.save(); g.translate(26, by + 14); g.rotate(-0.25 + tw);
      ell(16, 0, 20, 8, 0, P.tail, INK, 3);
      g.strokeStyle = shade(P.tail, -0.25); g.lineWidth = 1.2;
      for (let i = 0; i < 5; i++) line([2 + i * 7, -5, 6 + i * 7, 5], shade(P.tail, -0.25), 1.2);
      g.restore();
    }
    // legs (back pair darker, behind the body)
    function leg(x, swing, far) {
      if (dig) return;
      const c = far ? shade(P.body, -0.25) : shade(P.body, -0.08);
      const fx = x + swing, top = by + 16;
      if (balloon && !dizzy) { // dangling, kicking legs
        line([x, top, fx * 0.7 + x * 0.3, -4 + Math.abs(swing) * 0.5], c, 10);
        ell(fx * 0.7 + x * 0.3 - 4, -2 + Math.abs(swing) * 0.5, 8, 4, 0.2, far ? shade(P.bill, -0.2) : P.bill, INK, 2);
        return;
      }
      line([x, top, fx, -6], c, 11);
      g.lineWidth = 3; g.strokeStyle = INK;
      if (runner) { // red sneakers
        rr(fx - 11, -9, 18, 9, 4); g.fillStyle = far ? "#a3242f" : "#e23b48"; g.fill(); g.stroke();
        line([fx - 10, -2, fx + 6, -2], "#fff", 2);
      } else ell(fx - 4, -3, 10, 4.5, 0, far ? shade(P.bill, -0.2) : P.bill, INK, 2.5); // webbed foot
    }
    leg(10, -sw, true);
    leg(-10, sw * 0.9, true);
    // far arm (behind the body)
    function arm(far, lift) {
      const c = far ? shade(P.body, -0.22) : P.body;
      const sx = -2, sy = by - 4 + (far ? -4 : 2);
      let hx, hy;
      if (dizzy) { hx = -26; hy = by + 14 + (far ? -8 : 6); }
      else if (dig) { hx = -18 + (far ? 10 : -6); hy = by - 52 + (far ? 6 : 0); }
      else if (balloon) { hx = -6 + (far ? 6 : -4); hy = by - 50; }
      else { hx = -40; hy = by - 10 + lift; }
      line([sx, sy, hx, hy], INK, 15);
      line([sx, sy, hx, hy], c, 10);
      ell(hx, hy, 7, 6, 0, c, INK, 2.5); // paw
      if (!far && !balloon) for (let i = -1; i <= 1; i++) line([hx - 5, hy + i * 3, hx - 8, hy + i * 3.5], INK, 1.5); // claws
    }
    arm(true, Math.sin(ph + 2) * 4);
    // the body: a plump plush bean
    const grd = g.createLinearGradient(0, by - 30, 0, by + 30);
    grd.addColorStop(0, shade(P.body, 0.18)); grd.addColorStop(1, shade(P.body, -0.12));
    ell(6, by, mama ? 33 : 29, mama ? 30 : 26, -0.08, grd, INK, 3.5);
    ell(-2, by + 6, mama ? 20 : 16, mama ? 19 : 15, -0.1, P.belly); // belly patch
    stitchLine(-14, by + 6, 6, by + 6, 5, shade(P.belly, -0.45));
    // a sewn-on patch with cross stitches
    g.save(); g.translate(22, by - 8); g.rotate(0.2);
    g.fillStyle = shade(P.body, 0.35); g.fillRect(-7, -6, 14, 12);
    g.lineWidth = 1.5; g.strokeStyle = INK; g.strokeRect(-7, -6, 14, 12);
    for (const [a, b] of [[-7, -6], [7, -6], [-7, 6], [7, 6]]) { line([a - 2, b - 2, a + 2, b + 2], INK, 1.3); line([a + 2, b - 2, a - 2, b + 2], INK, 1.3); }
    g.restore();
    // a stitched seam over the back
    g.beginPath(); g.moveTo(0, by - 25); g.quadraticCurveTo(26, by - 20, 32, by + 4);
    g.setLineDash([3, 3]); g.lineWidth = 1.5; g.strokeStyle = shade(P.body, -0.4); g.stroke(); g.setLineDash([]);
    if (mama) { // pearls
      for (let i = 0; i < 6; i++) ell(-22 + i * 4.5, by - 12 + Math.sin(i * 0.6) * 3 + i * 1.2, 2.6, 2.6, 0, "#fff8ee", INK, 1);
    }
    // the head
    const hx = -20, hy = by - 24;
    const hg = g.createRadialGradient(hx - 6, hy - 8, 2, hx, hy, 22);
    hg.addColorStop(0, shade(P.body, 0.28)); hg.addColorStop(1, shade(P.body, -0.05));
    ell(hx, hy, 19, 17, 0, hg, INK, 3.5);
    // the bill: flat, leathery, a bit droopy, a sewn mouth line
    g.save(); g.translate(hx - 14, hy + 4); g.rotate(dizzy ? 0.35 : 0.12);
    rr(-24, -6, 30, 12, 6); g.fillStyle = P.bill; g.fill(); g.lineWidth = 3; g.strokeStyle = INK; g.stroke();
    line([-20, 1, 2, 1], shade(P.bill, -0.45), 1.5);
    ell(-17, -2.5, 1.6, 1, 0, shade(P.bill, -0.5)); // nostril
    if (dizzy) { rr(-14, 3, 8, 9, 4); g.fillStyle = "#ef7d98"; g.fill(); g.lineWidth = 2; g.strokeStyle = INK; g.stroke(); } // tongue
    g.restore();
    // eyes: a big button and an X-stitched one (dizzy: spirals)
    if (dizzy) {
      for (const [ex, ey, r] of [[hx - 4, hy - 4, 6], [hx + 8, hy - 7, 4.5]]) {
        g.beginPath();
        for (let a = 0; a < 12; a += 0.3) g.lineTo(ex + Math.cos(a) * a * r / 12, ey + Math.sin(a) * a * r / 12);
        g.lineWidth = 2; g.strokeStyle = INK; g.stroke();
      }
    } else {
      button(hx - 4, hy - 4, 6.2, kind === 6 ? "#f2c94c" : "#f6efe2");
      line([hx + 6, hy - 10, hx + 12, hy - 4], INK, 2.2); line([hx + 12, hy - 10, hx + 6, hy - 4], INK, 2.2);
      line([hx - 11, hy - 13, hx + 1, hy - 11], INK, 2.5); // a grumpy-sleepy brow
    }
    // cheek stitches
    stitchLine(hx + 4, hy + 8, hx + 14, hy + 4, 3, shade(P.body, -0.45));
    // hats
    if (runner) { // headband
      g.save(); g.translate(hx + 2, hy - 10); g.rotate(-0.15);
      rr(-17, -4, 34, 8, 3); g.fillStyle = "#e23b48"; g.fill(); g.lineWidth = 2; g.strokeStyle = INK; g.stroke();
      line([16, 0, 28, 6], "#e23b48", 4); line([16, 0, 27, -4], "#e23b48", 4);
      g.restore();
    }
    if (kind === 3) { // miner helmet with a lamp
      g.save(); g.translate(hx + 2, hy - 13);
      g.beginPath(); g.arc(0, 2, 17, Math.PI, 0); g.closePath(); g.fillStyle = "#f2c230"; g.fill(); g.lineWidth = 3; g.strokeStyle = INK; g.stroke();
      rr(-21, 0, 42, 5, 2); g.fill(); g.stroke();
      ell(-12, -6, 6, 6, 0, "#fff6b0", INK, 2);
      g.restore();
      // dirt smudges
      ell(14, by + 10, 5, 3, 0.3, "rgba(90,60,30,.45)"); ell(-4, by - 14, 4, 2.5, -0.2, "rgba(90,60,30,.4)");
    }
    if (mama) { // hair curlers
      for (let i = 0; i < 3; i++) {
        g.save(); g.translate(hx - 8 + i * 10, hy - 18 + Math.abs(i - 1) * 2); g.rotate(-0.2 + i * 0.2);
        rr(-4, -7, 8, 12, 3); g.fillStyle = ["#7cc3f0", "#f6a5c0", "#f7de6b"][i]; g.fill(); g.lineWidth = 2; g.strokeStyle = INK; g.stroke();
        g.restore();
      }
    }
    if (king) { // crown
      g.save(); g.translate(hx + 2, hy - 15);
      g.beginPath(); g.moveTo(-14, 4); g.lineTo(-16, -14); g.lineTo(-7, -5); g.lineTo(0, -18); g.lineTo(7, -5); g.lineTo(16, -14); g.lineTo(14, 4); g.closePath();
      g.fillStyle = "#f2c94c"; g.fill(); g.lineWidth = 3; g.strokeStyle = INK; g.stroke();
      ell(0, -2, 3, 3, 0, "#e23b48", INK, 1.5); ell(-9, 0, 2.2, 2.2, 0, "#3fa7f0"); ell(9, 0, 2.2, 2.2, 0, "#3fa7f0");
      g.restore();
    }
    // near legs and arm (in front)
    leg(16, sw, false);
    leg(-6, -sw * 0.9, false);
    arm(false, Math.sin(ph) * 4);
    // the dig frame: a pile of dirt over the bottom
    if (dig) {
      g.translate(0, -26);
      for (let i = 0; i < 7; i++) ell(-34 + i * 11, -6 - Math.sin(i * 1.7) * 4, 13, 9, 0, i % 2 ? "#6e4d33" : "#7d5a3c", INK, 2.5);
      for (let i = 0; i < 5; i++) ell(-30 + i * 15, -16 - (i % 2) * 5, 3.5, 3, 0, "#5a3d27");
    }
    g.restore();
  }
  for (let k = 0; k < 7; k++) {
    for (let f = 0; f < 6; f++) { zombie(f * C, k * C, k, f); rect("z" + k + "_" + f, f * C, k * C, C, C); }
  }

  // ---------------------------------------------------------------- row 7: props and effects
  const Y7 = 7 * C;
  // mallet: a cushion mallet (pivot = the handle's end, bottom centre; the head centre at (64, 37))
  {
    const x = 0, y = Y7;
    rr(x + 57, y + 52, 14, 72, 6); g.fillStyle = "#b07a4a"; g.fill(); g.lineWidth = 3; g.strokeStyle = INK; g.stroke();
    for (let i = 0; i < 4; i++) line([x + 58, y + 92 + i * 8, x + 70, y + 98 + i * 8], "#e9e2d2", 3); // grip tape
    const hg = g.createLinearGradient(0, y + 14, 0, y + 60);
    hg.addColorStop(0, "#ffd3e2"); hg.addColorStop(1, "#f08bb0");
    rr(x + 12, y + 14, 104, 46, 20); g.fillStyle = hg; g.fill(); g.lineWidth = 3.5; g.strokeStyle = INK; g.stroke();
    g.setLineDash([4, 4]); rr(x + 18, y + 20, 92, 34, 15); g.lineWidth = 1.6; g.strokeStyle = "#c05a82"; g.stroke(); g.setLineDash([]);
    for (const bx of [40, 64, 88]) { ell(x + bx, y + 37, 4, 4, 0, "#d9668f", INK, 1.5); }
    ell(x + 36, y + 24, 16, 5, -0.1, "rgba(255,255,255,.6)");
    rect("mallet", x, y, C, C);
  }
  // star, sparkle, arrow, heart (64 px each)
  {
    const x = C, y = Y7;
    star(x + 32, y + 33, 26, "#ffd84a");
    ell(x + 26, y + 26, 6, 3, -0.6, "rgba(255,255,255,.7)");
    rect("star", x, y, 64, 64);
    // sparkle: a 4-point twinkle
    g.save(); g.translate(x + 96, y + 32);
    g.beginPath();
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, r = i % 2 ? 6 : 28; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    g.closePath(); g.fillStyle = "#ffffff"; g.fill();
    g.restore();
    rect("sparkle", x + 64, y, 64, 64);
    // arrow (pointing down)
    g.beginPath(); g.moveTo(x + 32, y + 122); g.lineTo(x + 6, y + 92); g.lineTo(x + 20, y + 92); g.lineTo(x + 20, y + 68); g.lineTo(x + 44, y + 68); g.lineTo(x + 44, y + 92); g.lineTo(x + 58, y + 92); g.closePath();
    g.fillStyle = "#ffe14d"; g.fill(); g.lineWidth = 4; g.strokeStyle = INK; g.lineJoin = "round"; g.stroke();
    rect("arrow", x, y + 64, 64, 64);
    // heart
    g.save(); g.translate(x + 96, y + 98);
    g.beginPath(); g.moveTo(0, 20); g.bezierCurveTo(-30, 0, -22, -24, 0, -10); g.bezierCurveTo(22, -24, 30, 0, 0, 20); g.closePath();
    g.fillStyle = "#ff5f86"; g.fill(); g.lineWidth = 3; g.strokeStyle = INK; g.stroke();
    g.restore();
    rect("heart", x + 64, y + 64, 64, 64);
  }
  // flower (a daisy on a stem, stem bottom = cell bottom)
  {
    const x = 2 * C, y = Y7;
    line([x + 64, y + 126, x + 62, y + 60], "#3f8f4a", 6);
    ell(x + 50, y + 100, 12, 5, -0.6, "#56ad5c", INK, 2); ell(x + 77, y + 88, 12, 5, 0.6, "#56ad5c", INK, 2);
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; ell(x + 63 + Math.cos(a) * 18, y + 44 + Math.sin(a) * 18, 12, 7, a, "#ffb3d0", INK, 2); }
    ell(x + 63, y + 44, 11, 11, 0, "#ffd84a", INK, 2.5);
    rect("flower", x, y, C, C);
  }
  // dirt puff
  {
    const x = 3 * C, y = Y7;
    for (const [a, b, r] of [[40, 80, 26], [70, 70, 30], [92, 86, 22], [58, 96, 24], [30, 98, 16], [84, 102, 18]]) ell(x + a, y + b, r, r * 0.85, 0, "#8a6446", INK, 3);
    for (const [a, b, r] of [[40, 80, 26], [70, 70, 30], [92, 86, 22], [58, 96, 24]]) ell(x + a - 4, y + b - 6, r * 0.6, r * 0.45, 0, "#a37a58");
    rect("puff", x, y, C, C);
  }
  // mound: a dirt hump with cracks (bottom = ground line)
  {
    const x = 4 * C, y = Y7;
    g.beginPath(); g.moveTo(x + 6, y + 124); g.quadraticCurveTo(x + 20, y + 64, x + 64, y + 62); g.quadraticCurveTo(x + 108, y + 64, x + 122, y + 124); g.closePath();
    const mg = g.createLinearGradient(0, y + 62, 0, y + 124); mg.addColorStop(0, "#94694a"); mg.addColorStop(1, "#5d4029");
    g.fillStyle = mg; g.fill(); g.lineWidth = 3.5; g.strokeStyle = INK; g.stroke();
    line([x + 50, y + 70, x + 58, y + 84, x + 50, y + 96], "#3d2a1b", 2.5); line([x + 80, y + 74, x + 74, y + 90], "#3d2a1b", 2.5);
    for (const [a, b] of [[30, 104], [96, 110], [64, 112], [44, 84]]) ell(x + a, y + b, 4, 3, 0, "#4e3522");
    // a little paw poking out
    ell(x + 70, y + 64, 8, 6, 0, "#8fae8a", INK, 2);
    rect("mound", x, y, C, C);
  }
  // saucepan helmet (upside down, handle to the right)
  {
    const x = 5 * C, y = Y7;
    rr(x + 70, y + 64, 50, 10, 5); g.fillStyle = "#3b3b48"; g.fill(); g.lineWidth = 3; g.strokeStyle = INK; g.stroke();
    g.beginPath(); g.moveTo(x + 18, y + 86); g.lineTo(x + 24, y + 46); g.quadraticCurveTo(x + 50, y + 36, x + 76, y + 46); g.lineTo(x + 82, y + 86); g.closePath();
    const pg = g.createLinearGradient(x + 18, 0, x + 82, 0); pg.addColorStop(0, "#9aa3b4"); pg.addColorStop(0.4, "#eef2f8"); pg.addColorStop(1, "#7d8597");
    g.fillStyle = pg; g.fill(); g.lineWidth = 3.5; g.strokeStyle = INK; g.stroke();
    rr(x + 12, y + 82, 76, 10, 4); g.fillStyle = "#c6ccd8"; g.fill(); g.stroke();
    ell(x + 40, y + 56, 4, 12, 0.1, "rgba(255,255,255,.8)");
    rect("pan", x, y, C, C);
  }
  // balloon (string down to the bottom centre)
  {
    const x = 6 * C, y = Y7;
    g.beginPath(); g.moveTo(x + 64, y + 82); g.bezierCurveTo(x + 56, y + 96, x + 72, y + 108, x + 64, y + 126); g.lineWidth = 2; g.strokeStyle = "#f6f6f6"; g.stroke();
    const bg = g.createRadialGradient(x + 52, y + 30, 4, x + 64, y + 44, 40); bg.addColorStop(0, "#ff9aa8"); bg.addColorStop(1, "#e0304d");
    ell(x + 64, y + 44, 34, 40, 0, bg, INK, 3.5);
    g.beginPath(); g.moveTo(x + 58, y + 86); g.lineTo(x + 70, y + 86); g.lineTo(x + 64, y + 80); g.closePath(); g.fillStyle = "#c22640"; g.fill(); g.stroke();
    ell(x + 50, y + 28, 7, 12, 0.5, "rgba(255,255,255,.6)");
    rect("balloon", x, y, C, C);
  }
  // fluff: a soft white puff
  {
    const x = 7 * C, y = Y7;
    const fg = g.createRadialGradient(x + 64, y + 64, 6, x + 64, y + 64, 60);
    fg.addColorStop(0, "rgba(255,255,255,1)"); fg.addColorStop(0.55, "rgba(255,255,255,.95)"); fg.addColorStop(1, "rgba(255,255,255,0)");
    for (const [a, b, r] of [[64, 64, 40], [40, 56, 26], [88, 58, 26], [56, 86, 24], [80, 84, 24], [64, 40, 24]]) {
      const q = g.createRadialGradient(x + a - r * 0.3, y + b - r * 0.3, 2, x + a, y + b, r);
      q.addColorStop(0, "#ffffff"); q.addColorStop(0.75, "#f3f1fa"); q.addColorStop(1, "rgba(230,226,245,0)");
      ell(x + a, y + b, r, r, 0, q);
    }
    rect("fluff", x, y, C, C);
  }

  // ---------------------------------------------------------------- right strip
  const RX = 768;
  // the house: cream walls, a puffy white CUSHION roof, a round door, glowing windows, a chimney (bottom = ground)
  {
    const x = RX, y = 0;
    // chimney
    rr(x + 170, y + 34, 26, 56, 4); g.fillStyle = "#b5574d"; g.fill(); g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
    for (let i = 0; i < 3; i++) line([x + 170, y + 50 + i * 14, x + 196, y + 50 + i * 14], "#8e3f38", 2);
    // walls
    const wg = g.createLinearGradient(0, y + 110, 0, y + 252); wg.addColorStop(0, "#f8e7bb"); wg.addColorStop(1, "#e6cc92");
    rr(x + 30, y + 112, 196, 140, 10); g.fillStyle = wg; g.fill(); g.lineWidth = 4.5; g.strokeStyle = INK; g.stroke();
    for (let i = 0; i < 6; i++) line([x + 34, y + 134 + i * 20, x + 222, y + 134 + i * 20], "rgba(170,130,70,.35)", 2);
    // the cushion roof: a quilted pillow with piping and buttons
    g.beginPath();
    g.moveTo(x + 10, y + 124);
    g.quadraticCurveTo(x + 4, y + 104, x + 30, y + 92);
    g.quadraticCurveTo(x + 128, y + 6, x + 226, y + 92);
    g.quadraticCurveTo(x + 252, y + 104, x + 246, y + 124);
    g.quadraticCurveTo(x + 128, y + 138, x + 10, y + 124);
    g.closePath();
    const rg = g.createLinearGradient(0, y + 30, 0, y + 130); rg.addColorStop(0, "#ffffff"); rg.addColorStop(1, "#dcd8ee");
    g.fillStyle = rg; g.fill(); g.lineWidth = 5; g.strokeStyle = INK; g.stroke();
    g.beginPath(); g.moveTo(x + 18, y + 116); g.quadraticCurveTo(x + 128, y + 128, x + 238, y + 116);
    g.setLineDash([6, 5]); g.lineWidth = 2.5; g.strokeStyle = "#a59ccc"; g.stroke(); g.setLineDash([]);
    for (const [a, b] of [[70, 84], [128, 62], [186, 84], [100, 106], [156, 106]]) {
      ell(x + a, y + b, 5, 4, 0, "#b9b2dd", INK, 2);
      line([x + a - 14, y + b - 8, x + a, y + b], "rgba(150,140,200,.45)", 2); line([x + a + 14, y + b - 8, x + a, y + b], "rgba(150,140,200,.45)", 2);
    }
    ell(x + 92, y + 56, 30, 8, -0.4, "rgba(255,255,255,.8)");
    // round door
    g.beginPath(); g.arc(x + 128, y + 208, 30, Math.PI, 0); g.lineTo(x + 158, y + 252); g.lineTo(x + 98, y + 252); g.closePath();
    g.fillStyle = "#3f9e8f"; g.fill(); g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
    ell(x + 128, y + 204, 11, 11, 0, "#ffd884", INK, 3); // porthole
    line([x + 128, y + 193, x + 128, y + 215], INK, 2); line([x + 117, y + 204, x + 139, y + 204], INK, 2);
    ell(x + 148, y + 230, 4, 4, 0, "#f2c94c", INK, 1.5);
    // windows (warm light)
    for (const wx of [56, 168]) {
      const lg = g.createRadialGradient(x + wx + 16, y + 168, 2, x + wx + 16, y + 168, 26); lg.addColorStop(0, "#fff6c9"); lg.addColorStop(1, "#ffc95a");
      rr(x + wx, y + 150, 32, 36, 6); g.fillStyle = lg; g.fill(); g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
      line([x + wx + 16, y + 150, x + wx + 16, y + 186], INK, 3); line([x + wx, y + 168, x + wx + 32, y + 168], INK, 3);
      // a flower box
      rr(x + wx - 4, y + 186, 40, 9, 3); g.fillStyle = "#b07a4a"; g.fill(); g.lineWidth = 2.5; g.stroke();
      for (let i = 0; i < 4; i++) ell(x + wx + 3 + i * 9, y + 183, 4, 4, 0, ["#ff6f91", "#ffd84a", "#7ec8f2", "#ff6f91"][i], INK, 1.5);
    }
    // a doormat that says nothing at all
    rr(x + 104, y + 247, 48, 6, 3); g.fillStyle = "#c9544a"; g.fill();
    rect("house", x, y, 256, 256);
  }
  // hills: two rows of rolling silhouettes with lollipop trees; tiles left-right (whole periods across 256)
  {
    const x = RX, y = 256;
    const hill = (amp, base, f1, f2, ph, col) => {
      g.beginPath(); g.moveTo(x, y + 128);
      for (let i = 0; i <= 256; i += 4) {
        const t = i / 256 * Math.PI * 2;
        g.lineTo(x + i, y + base - amp * (0.6 * Math.sin(t * f1 + ph) + 0.4 * Math.sin(t * f2 + ph * 2)));
      }
      g.lineTo(x + 256, y + 128); g.closePath(); g.fillStyle = col; g.fill();
    };
    hill(22, 62, 1, 3, 0.5, "#3c3f78");
    // trees on the back hill
    for (const [tx, s] of [[30, 1], [96, 0.8], [180, 1.1], [222, 0.7]]) {
      const t = tx / 256 * Math.PI * 2, top = y + 62 - 22 * (0.6 * Math.sin(t + 0.5) + 0.4 * Math.sin(t * 3 + 1));
      line([x + tx, top + 4, x + tx, top - 14 * s], "#2b2c58", 3);
      ell(x + tx, top - 18 * s, 9 * s, 10 * s, 0, "#2f3266");
    }
    hill(16, 92, 2, 1, 2.1, "#2d2f5f");
    rect("hills", x, y, 256, 128);
  }
  // fence board: a white picket with a pointed top and two rail stubs
  {
    const x = RX, y = 384;
    g.beginPath(); g.moveTo(x + 18, y + 124); g.lineTo(x + 18, y + 22); g.lineTo(x + 32, y + 6); g.lineTo(x + 46, y + 22); g.lineTo(x + 46, y + 124); g.closePath();
    const fg = g.createLinearGradient(x + 18, 0, x + 46, 0); fg.addColorStop(0, "#ffffff"); fg.addColorStop(1, "#ddd6c8");
    g.fillStyle = fg; g.fill(); g.lineWidth = 3.5; g.strokeStyle = INK; g.stroke();
    line([x + 28, y + 40, x + 30, y + 110], "rgba(150,130,110,.35)", 1.5);
    ell(x + 32, y + 44, 2, 2, 0, "#7a7a86"); ell(x + 32, y + 96, 2, 2, 0, "#7a7a86");
    rect("board", x, y, 64, 128);
  }
  // mailbox shaped like a duck bill, on a post, with a red flag
  {
    const x = RX + 64, y = 384;
    rr(x + 28, y + 60, 8, 66, 3); g.fillStyle = "#9a6b42"; g.fill(); g.lineWidth = 3; g.strokeStyle = INK; g.stroke();
    rr(x + 4, y + 34, 54, 30, 14); g.fillStyle = "#4f5a63"; g.fill(); g.lineWidth = 3.5; g.stroke();
    ell(x + 12, y + 42, 2.5, 1.5, 0, "#2b3036"); line([x + 8, y + 52, x + 46, y + 52], "#353c43", 2);
    rr(x + 50, y + 20, 5, 26, 2); g.fillStyle = "#e23b48"; g.fill(); g.lineWidth = 2; g.stroke();
    rr(x + 50, y + 20, 13, 9, 2); g.fill(); g.stroke();
    rect("mailbox", x, y, 64, 128);
  }
  // white, glow, shadow
  {
    g.fillStyle = "#ffffff"; g.fillRect(RX + 132, 388, 56, 56); rect("white", RX + 136, 392, 48, 48);
    const gl = g.createRadialGradient(RX + 224, 416, 1, RX + 224, 416, 30); gl.addColorStop(0, "rgba(255,255,255,1)"); gl.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gl; g.fillRect(RX + 192, 384, 64, 64); rect("glow", RX + 192, 384, 64, 64);
    const sg = g.createRadialGradient(RX + 160, 480, 1, RX + 160, 480, 30); sg.addColorStop(0, "rgba(10,8,30,.7)"); sg.addColorStop(1, "rgba(10,8,30,0)");
    g.fillStyle = sg; g.fillRect(RX + 128, 448, 64, 64); rect("shadow", RX + 128, 448, 64, 64);
  }
  // moon (with craters) and the sleepy sun
  {
    const x = RX, y = 640;
    const mg = g.createRadialGradient(x + 54, y + 54, 4, x + 64, y + 64, 50); mg.addColorStop(0, "#fffbe6"); mg.addColorStop(1, "#f1e2a8");
    ell(x + 64, y + 64, 48, 48, 0, mg);
    for (const [a, b, r] of [[46, 50, 9], [80, 76, 12], [70, 40, 6], [50, 86, 6]]) ell(x + a, y + b, r, r, 0, "rgba(200,180,120,.45)");
    rect("moon", x, y, C, C);
    const sx = RX + C;
    for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; line([sx + 64 + Math.cos(a) * 46, y + 64 + Math.sin(a) * 46, sx + 64 + Math.cos(a) * 60, y + 64 + Math.sin(a) * 60], "#ffb340", 6); }
    const sg = g.createRadialGradient(sx + 56, y + 56, 4, sx + 64, y + 64, 42); sg.addColorStop(0, "#fff3a8"); sg.addColorStop(1, "#ffb53a");
    ell(sx + 64, y + 64, 40, 40, 0, sg, "#e88a1a", 3);
    g.beginPath(); g.arc(sx + 50, y + 60, 7, 0.2, Math.PI - 0.2); g.lineWidth = 3; g.strokeStyle = "#8a4a10"; g.stroke();
    g.beginPath(); g.arc(sx + 78, y + 60, 7, 0.2, Math.PI - 0.2); g.stroke();
    g.beginPath(); g.arc(sx + 64, y + 74, 10, 0.3, Math.PI - 0.3); g.stroke();
    ell(sx + 44, y + 76, 6, 3, 0, "rgba(255,120,100,.5)"); ell(sx + 84, y + 76, 6, 3, 0, "rgba(255,120,100,.5)");
    rect("sun", sx, y, C, C);
  }
  // cloud
  {
    const x = RX, y = 768;
    for (const [a, b, r] of [[70, 80, 34], [120, 62, 42], [176, 78, 34], [210, 92, 22], [40, 96, 22], [128, 96, 30]]) {
      const q = g.createRadialGradient(x + a, y + b - r * 0.4, 2, x + a, y + b, r);
      q.addColorStop(0, "rgba(255,255,255,1)"); q.addColorStop(0.8, "rgba(235,236,255,.95)"); q.addColorStop(1, "rgba(220,222,250,0)");
      ell(x + a, y + b, r, r * 0.85, 0, q);
    }
    rect("cloud", x, y, 256, 128);
  }

  const texture = new THREE.CanvasTexture(cv);
  texture.premultiplyAlpha = true;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = 1;
  texture.needsUpdate = true;
  return { texture, R, canvas: cv, zombie: (kind, frame) => R["z" + kind + "_" + frame] };
}
