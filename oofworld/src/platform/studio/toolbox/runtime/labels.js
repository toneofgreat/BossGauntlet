// src/platform/studio/toolbox/runtime/labels.js — floating text signs (prices, tycoon
// owners, a parrot's speech bubble). A canvas texture on a sprite, redrawn only when the
// text changes. CPU canvases, never a second WebGL context.

const W = 512;
const H = 96;

export function createLabels(THREE, scene) {
  const live = new Set();

  function draw(entry, text) {
    const g = entry.canvas.getContext("2d");
    g.clearRect(0, 0, W, H);
    if (!text) { entry.tex.needsUpdate = true; entry.sprite.visible = false; return; }
    entry.sprite.visible = true;
    g.font = "bold 40px system-ui, sans-serif";
    const tw = Math.min(W - 24, g.measureText(text).width + 40);
    const x0 = (W - tw) / 2;
    g.fillStyle = entry.bubble ? "rgba(255,255,255,0.94)" : "rgba(12,14,20,0.78)";
    const r = 22;
    g.beginPath();
    g.moveTo(x0 + r, 8); g.lineTo(x0 + tw - r, 8); g.quadraticCurveTo(x0 + tw, 8, x0 + tw, 8 + r);
    g.lineTo(x0 + tw, H - 8 - r); g.quadraticCurveTo(x0 + tw, H - 8, x0 + tw - r, H - 8);
    g.lineTo(x0 + r, H - 8); g.quadraticCurveTo(x0, H - 8, x0, H - 8 - r);
    g.lineTo(x0, 8 + r); g.quadraticCurveTo(x0, 8, x0 + r, 8);
    g.fill();
    if (!entry.bubble) {
      g.fillStyle = entry.color;
      g.fillRect(x0 + 10, H - 14, tw - 20, 4);
    }
    g.fillStyle = entry.bubble ? "#16181f" : "#ffffff";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(text, W / 2, H / 2 + 1, W - 40);
    entry.tex.needsUpdate = true;
  }

  // create(worldPos | Object3D parent + local, text, { color, scale, bubble })
  function create(at, text, opts = {}) {
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const tex = new THREE.CanvasTexture(canvas);
    if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: !opts.overlay });
    const sprite = new THREE.Sprite(mat);
    const s = (opts.scale || 1) * 4.6;
    sprite.scale.set(s, (s * H) / W, 1);
    sprite.renderOrder = 950;
    if (opts.parent) {
      opts.parent.add(sprite);
      sprite.position.set(at[0], at[1], at[2]);
    } else {
      sprite.position.set(at[0], at[1], at[2]);
      scene.add(sprite);
    }
    const entry = { canvas, tex, mat, sprite, color: opts.color || "#4aa8ff", bubble: !!opts.bubble, text: null };
    live.add(entry);
    const api = {
      sprite,
      set(next) {
        const t = next == null ? "" : String(next);
        if (t === entry.text) return;
        entry.text = t;
        draw(entry, t);
      },
      dispose() {
        if (!live.has(entry)) return;
        live.delete(entry);
        if (sprite.parent) sprite.parent.remove(sprite);
        mat.dispose();
        tex.dispose();
      },
    };
    api.set(text);
    return api;
  }

  function disposeAll() {
    for (const entry of [...live]) {
      live.delete(entry);
      if (entry.sprite.parent) entry.sprite.parent.remove(entry.sprite);
      entry.mat.dispose();
      entry.tex.dispose();
    }
  }

  return { create, disposeAll, count: () => live.size };
}
