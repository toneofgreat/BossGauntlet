// src/platform/cmdbuilder/models.js — every 3D model the CMD String Builder draws: the four
// held weapons, the projectiles (rockets, orbs, bombs and two kinds of turkey), and the
// "choose your own person" costumes that dress an OofRig.
//
// HOLDING A WEAPON PROPERLY. The owner asked that nothing be "stuck in your arm". A rig's
// arm is a 1x2x1 box hanging from its shoulder pivot (spec 05 §5.1), so its volume in
// arm-local space is |x| <= 0.5, |z| <= 0.5, -2 <= y <= 0. Two-handed weapons are
// modelled in a WEAPON FRAME — origin at the grip, +Z down the barrel, +Y up — and mounted
// on the right arm's JOINT with a fixed basis (X->-X, Y->-Z, Z->-Y) at y = -2.2, just past
// the end of the hand. With the arm raised to aim (rotation.x = 90°), the barrel points
// where the avatar looks and the grip hangs below the fist. The clearance rule, checked by
// the smoke scenario `cmd` (tools/smoke.js) over every mesh's bounding box: anything BEHIND the grip
// (z < -0.3 in weapon frame, i.e. alongside the forearm, past the fist) sits ABOVE the
// arm (y >= 0.5, the arm box half-width).
// One-handed kit (the orb gauntlet, a held bomb) is modelled straight in arm space and is
// built to wrap OUTSIDE the arm box, never through it.

export const WEAPON_GRIP_Y = -2.2;

export function createModels(THREE) {
  const geos = new Map();
  const mats = new Map();
  const texs = [];
  const own = new Set();

  const geo = (key, make) => { if (!geos.has(key)) geos.set(key, make()); return geos.get(key); };
  const mat = (key, make) => { if (!mats.has(key)) mats.set(key, make()); return mats.get(key); };
  const std = (color, o = {}) => mat(`s:${color}:${o.r}:${o.m}:${o.e}:${o.op}:${o.map ? o.map.uuid : ""}:${o.side}`, () => new THREE.MeshStandardMaterial({
    color, roughness: o.r == null ? 0.6 : o.r, metalness: o.m == null ? 0.05 : o.m,
    emissive: o.e || "#000000", emissiveIntensity: o.ei == null ? 1 : o.ei, map: o.map || null,
    transparent: o.op != null, opacity: o.op == null ? 1 : o.op, side: o.side || THREE.FrontSide,
  }));
  const glow = (color, op = 0.7) => mat(`g:${color}:${op}`, () => new THREE.MeshBasicMaterial({
    color, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  const box = (w, h, d) => geo(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d));
  const sph = (seg = 16) => geo(`sp${seg}`, () => new THREE.SphereGeometry(1, seg, Math.max(8, seg * 0.75)));
  const cyl = (rt, rb, h, seg = 16, open = false) => geo(`c${rt},${rb},${h},${seg},${open}`, () => new THREE.CylinderGeometry(rt, rb, h, seg, 1, open));
  const cone = (r, h, seg = 16) => geo(`k${r},${h},${seg}`, () => new THREE.ConeGeometry(r, h, seg));
  const torus = (R, r, a = Math.PI * 2, s1 = 10, s2 = 24) => geo(`t${R},${r},${a}`, () => new THREE.TorusGeometry(R, r, s1, s2, a));

  function mesh(g, m, p = [0, 0, 0], r = [0, 0, 0], s = null) {
    const o = new THREE.Mesh(g, m);
    o.position.set(p[0], p[1], p[2]);
    o.rotation.set(r[0], r[1], r[2]);
    if (s) { if (typeof s === "number") o.scale.setScalar(s); else o.scale.set(s[0], s[1], s[2]); }
    return o;
  }
  const Z = Math.PI / 2;

  function canvasTex(w, h, paint) {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    paint(c.getContext("2d"), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    texs.push(t);
    return t;
  }

  // ---- textures --------------------------------------------------------------------------
  let roastTex = null;
  function roast() {
    if (roastTex) return roastTex;
    roastTex = canvasTex(256, 256, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, "#e9a04c"); gr.addColorStop(0.45, "#c56f25"); gr.addColorStop(1, "#7b3d12");
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 900; i++) {
        const x = Math.random() * w, y = Math.random() * h, r = 1 + Math.random() * 6;
        g.fillStyle = Math.random() < 0.6 ? `rgba(90,40,10,${0.15 + Math.random() * 0.3})` : `rgba(255,210,140,${0.12 + Math.random() * 0.2})`;
        g.beginPath(); g.ellipse(x, y, r * 1.6, r, Math.random() * 3, 0, Math.PI * 2); g.fill();
      }
      g.strokeStyle = "rgba(255,240,200,0.25)"; g.lineWidth = 3;
      for (let i = 0; i < 18; i++) { g.beginPath(); const y = Math.random() * h; g.moveTo(0, y); g.bezierCurveTo(w * 0.3, y - 20, w * 0.6, y + 20, w, y - 5); g.stroke(); }
    });
    return roastTex;
  }
  let featherTex = null;
  function feathers() {
    if (featherTex) return featherTex;
    featherTex = canvasTex(64, 256, (g, w, h) => {
      g.fillStyle = "#5a3a22"; g.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 22) { g.fillStyle = "#2a1a10"; g.fillRect(0, y, w, 7); g.fillStyle = "#8a6038"; g.fillRect(0, y + 7, w, 3); }
      g.fillStyle = "#e9dcc5"; g.fillRect(0, h - 26, w, 26);
      g.fillStyle = "#1a120b"; g.fillRect(0, h - 34, w, 8);
      g.strokeStyle = "rgba(0,0,0,0.35)"; g.lineWidth = 2; g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.stroke();
    });
    return featherTex;
  }
  let stripeTex = null;
  function hazard() {
    if (stripeTex) return stripeTex;
    stripeTex = canvasTex(128, 32, (g, w, h) => {
      g.fillStyle = "#f2c230"; g.fillRect(0, 0, w, h);
      g.fillStyle = "#1a1a1a";
      for (let x = -32; x < w + 32; x += 24) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + 12, h); g.lineTo(x + 24, 0); g.lineTo(x + 12, 0); g.fill(); }
    });
    stripeTex.wrapS = THREE.RepeatWrapping;
    return stripeTex;
  }
  let gaugeTex = null;
  function gauge() {
    if (gaugeTex) return gaugeTex;
    gaugeTex = canvasTex(64, 64, (g) => {
      g.fillStyle = "#f6f2e6"; g.beginPath(); g.arc(32, 32, 30, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "#222"; g.lineWidth = 2;
      for (let i = 0; i <= 8; i++) { const a = Math.PI * 0.75 + (i / 8) * Math.PI * 1.5; g.beginPath(); g.moveTo(32 + Math.cos(a) * 22, 32 + Math.sin(a) * 22); g.lineTo(32 + Math.cos(a) * 28, 32 + Math.sin(a) * 28); g.stroke(); }
      g.strokeStyle = "#d22"; g.lineWidth = 3; g.beginPath(); g.moveTo(32, 32); g.lineTo(32 + Math.cos(0.3) * 24, 32 + Math.sin(0.3) * 24); g.stroke();
      g.fillStyle = "#222"; g.font = "bold 9px sans-serif"; g.textAlign = "center"; g.fillText("PSI", 32, 50);
    });
    return gaugeTex;
  }
  let woodTex = null;
  function wood() {
    if (woodTex) return woodTex;
    woodTex = canvasTex(128, 64, (g, w, h) => {
      g.fillStyle = "#7a4a22"; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 26; i++) { g.strokeStyle = `rgba(${40 + Math.random() * 30},${20 + Math.random() * 10},5,0.45)`; g.lineWidth = 1 + Math.random() * 2; g.beginPath(); const y = Math.random() * h; g.moveTo(0, y); g.bezierCurveTo(w * 0.3, y + 6, w * 0.7, y - 6, w, y + 2); g.stroke(); }
    });
    return woodTex;
  }

  // ---- held weapons ----------------------------------------------------------------------

  function rocketLauncher(c) {
    const g = new THREE.Group();
    const olive = std("#4b5531", { r: 0.55, m: 0.2 });
    const dark = std("#22262a", { r: 0.4, m: 0.6 });
    const band = std(c.primary, { r: 0.35, m: 0.3, e: c.primary, ei: 0.25 });
    // The tube, its liner, and the flared rear blast cone.
    g.add(mesh(cyl(0.34, 0.34, 4.2, 22, true), olive, [0, 0.95, 0.5], [Z, 0, 0]));
    g.add(mesh(cyl(0.3, 0.3, 4.2, 18, true), std("#111214", { r: 0.9, side: THREE.BackSide }), [0, 0.95, 0.5], [Z, 0, 0]));
    g.add(mesh(cyl(0.34, 0.42, 0.5, 22, true), dark, [0, 0.95, -1.85], [Z, 0, 0]));
    g.add(mesh(torus(0.36, 0.06), dark, [0, 0.95, 2.6]));
    g.add(mesh(torus(0.36, 0.05), dark, [0, 0.95, -1.6]));
    for (const z of [-0.9, 1.1, 2.15]) g.add(mesh(torus(0.355, 0.045), band, [0, 0.95, z]));
    const strip = mesh(cyl(0.348, 0.348, 0.5, 22, true), std("#ffffff", { map: hazard(), r: 0.5 }), [0, 0.95, 1.65], [Z, 0, 0]);
    g.add(strip);
    // The mount between tube and grip, the pistol grip, the trigger and its guard.
    g.add(mesh(box(0.3, 0.42, 0.8), dark, [0, 0.52, 0.25]));
    g.add(mesh(box(0.22, 0.8, 0.34), std("#1c1d1f", { r: 0.8 }), [0, 0.05, 0.02], [0.22, 0, 0]));
    g.add(mesh(torus(0.17, 0.028, Math.PI), dark, [0, 0.28, 0.36], [0, Z, Math.PI]));
    g.add(mesh(box(0.05, 0.16, 0.06), std("#888", { m: 0.8, r: 0.3 }), [0, 0.25, 0.3], [0.3, 0, 0]));
    // Foregrip (the support hand's), side-mounted optic with a glowing lens.
    g.add(mesh(box(0.2, 0.55, 0.24), std("#1c1d1f", { r: 0.8 }), [0, 0.45, 1.5], [-0.15, 0, 0]));
    g.add(mesh(box(0.18, 0.24, 0.62), dark, [-0.36, 1.28, 0.35]));
    g.add(mesh(cyl(0.1, 0.1, 0.12, 14), glow(c.accent, 0.9), [-0.36, 1.28, 0.7], [Z, 0, 0]));
    g.add(mesh(box(0.06, 0.06, 0.4), dark, [-0.22, 1.18, 0.35]));
    // The loaded rocket's warhead, peeking out of the front (hidden while it reloads).
    const loaded = new THREE.Group();
    loaded.add(mesh(cone(0.27, 0.75, 18), std(c.secondary, { r: 0.35, m: 0.3 }), [0, 0.95, 2.95], [Z, 0, 0]));
    loaded.add(mesh(cyl(0.27, 0.27, 0.3, 18), std("#d8d8d8", { m: 0.5, r: 0.35 }), [0, 0.95, 2.45], [Z, 0, 0]));
    g.add(loaded);
    const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.95, 2.9); g.add(muzzle);
    const rear = new THREE.Object3D(); rear.position.set(0, 0.95, -2.1); g.add(rear);
    const support = new THREE.Object3D(); support.position.set(0, 0.25, 1.5); g.add(support);
    return { group: g, frame: "weapon", muzzle, rear, loaded, twoHanded: true, support };
  }

  function turkeyBlaster(c) {
    const g = new THREE.Group();
    const brass = std("#c9a03a", { r: 0.3, m: 0.85 });
    const copper = std("#b5653a", { r: 0.35, m: 0.8 });
    const woodM = std("#ffffff", { map: wood(), r: 0.7 });
    const dark = std("#2a2420", { r: 0.5, m: 0.4 });
    // The blunderbuss barrel: a lathed brass bell that flares to a wide mouth.
    const prof = [];
    for (let i = 0; i <= 14; i++) { const k = i / 14; prof.push(new THREE.Vector2(0.24 + Math.pow(k, 3.2) * 0.42, k * 3.4)); }
    const bell = geo("bell", () => new THREE.LatheGeometry(prof, 26));
    const barrel = mesh(bell, std("#c9a03a", { r: 0.3, m: 0.85, side: THREE.DoubleSide }), [0, 0.9, -0.4], [Z, 0, 0]);
    g.add(barrel);
    g.add(mesh(cyl(0.62, 0.62, 0.02, 26), std("#120d0a", { r: 1 }), [0, 0.9, 2.95], [Z, 0, 0]));
    for (const z of [0.2, 1.1, 2.0]) g.add(mesh(torus(z < 1 ? 0.27 : z < 2 ? 0.31 : 0.43, 0.05), copper, [0, 0.9, z]));
    g.add(mesh(torus(0.67, 0.07), brass, [0, 0.9, 3.0]));
    // Wooden stock along the top of the forearm (clear of the arm, see header).
    g.add(mesh(box(0.34, 0.38, 1.5), woodM, [0, 0.76, -1.15]));
    g.add(mesh(box(0.4, 0.5, 0.12), dark, [0, 0.8, -1.95]));
    // Pressure tank slung under the barrel, with its gauge and a hose.
    g.add(mesh(cyl(0.3, 0.3, 1.0, 20), copper, [0, 0.36, 1.25], [Z, 0, 0]));
    g.add(mesh(sph(16), copper, [0, 0.36, 1.75], [0, 0, 0], [0.3, 0.3, 0.12]));
    g.add(mesh(sph(16), copper, [0, 0.36, 0.75], [0, 0, 0], [0.3, 0.3, 0.12]));
    g.add(mesh(cyl(0.13, 0.13, 0.05, 20), std("#ffffff", { map: gauge(), r: 0.4 }), [0.31, 0.42, 1.25], [0, 0, Z]));
    g.add(mesh(torus(0.13, 0.025), brass, [0.33, 0.42, 1.25], [0, Z, 0]));
    const hose = geo("hose", () => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.6, 0.8), new THREE.Vector3(-0.25, 0.75, 0.55), new THREE.Vector3(-0.2, 0.9, 0.2)]), 12, 0.05, 8));
    g.add(mesh(hose, dark));
    // Grip, trigger, guard.
    g.add(mesh(box(0.24, 0.8, 0.34), woodM, [0, 0.05, 0.05], [0.22, 0, 0]));
    g.add(mesh(torus(0.17, 0.03, Math.PI), brass, [0, 0.3, 0.38], [0, Z, Math.PI]));
    g.add(mesh(box(0.05, 0.16, 0.06), brass, [0, 0.27, 0.32], [0.3, 0, 0]));
    g.add(mesh(box(0.3, 0.3, 0.7), brass, [0, 0.62, 0.3]));
    // A little roast turkey sitting in the bell, ready to go.
    const loaded = turkeyRoast(0.32);
    loaded.position.set(0, 0.92, 2.55);
    g.add(loaded);
    // The badge on the side: an amber lamp in the mode colour.
    g.add(mesh(sph(12), glow(c.primary, 0.85), [0.2, 0.97, -0.6], [0, 0, 0], 0.07));
    const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.9, 3.0); g.add(muzzle);
    const support = new THREE.Object3D(); support.position.set(0, 0.1, 1.3); g.add(support);
    return { group: g, frame: "weapon", muzzle, loaded, twoHanded: true, support };
  }

  // The orb gauntlet: an armoured bracer around the forearm, a glowing gem, and the charge
  // point in front of the palm. Arm-space, wrapping outside the 1x1 arm section.
  function orbGauntlet(c) {
    const g = new THREE.Group();
    const plate = std(c.dark || "#222", { r: 0.35, m: 0.7 });
    const trim = std(c.secondary, { r: 0.3, m: 0.8 });
    g.add(mesh(box(1.14, 0.75, 1.14), plate, [0, -1.5, 0]));
    g.add(mesh(box(1.2, 0.1, 1.2), trim, [0, -1.12, 0]));
    g.add(mesh(box(1.2, 0.1, 1.2), trim, [0, -1.88, 0]));
    g.add(mesh(geo("oct", () => new THREE.OctahedronGeometry(0.24, 0)), std(c.primary, { e: c.primary, ei: 0.9, r: 0.2, m: 0.3 }), [0, -1.5, -0.62], [0, 0, 0], [1, 1.3, 0.6]));
    for (const x of [-0.58, 0.58]) g.add(mesh(box(0.06, 0.5, 0.5), trim, [x, -1.5, 0]));
    const charge = new THREE.Group();
    charge.position.set(0, -2.7, 0);
    charge.add(mesh(sph(16), glow("#ffffff", 0.95), [0, 0, 0], [0, 0, 0], 0.22));
    charge.add(mesh(sph(16), glow(c.primary, 0.55), [0, 0, 0], [0, 0, 0], 0.42));
    charge.scale.setScalar(0.001);
    g.add(charge);
    const muzzle = new THREE.Object3D(); muzzle.position.set(0, -2.7, 0); g.add(muzzle);
    return { group: g, frame: "arm", muzzle, charge, twoHanded: false };
  }

  function bombHand(c, mode) {
    const g = new THREE.Group();
    const held = bombModel(mode, c);
    // Gripped under the fist with the fuse pointing forward, out of the hand.
    held.group.position.set(0, -2.6, 0);
    held.group.rotation.x = -Math.PI / 2;
    held.group.scale.setScalar(0.85);
    g.add(held.group);
    // A bandolier of spare bombs on the forearm: three little ones on a strap.
    g.add(mesh(box(1.1, 0.18, 1.1), std("#3a2a1a", { r: 0.8 }), [0, -0.9, 0]));
    for (const z of [-0.3, 0, 0.3]) g.add(mesh(sph(12), std("#1b1b1e", { r: 0.3, m: 0.6 }), [0.62, -0.9, z], [0, 0, 0], 0.16));
    const muzzle = new THREE.Object3D(); muzzle.position.set(0, -2.6, 0); g.add(muzzle);
    return { group: g, frame: "arm", muzzle, loaded: held.group, twoHanded: false };
  }

  // ---- projectiles -----------------------------------------------------------------------

  function rocketModel(c) {
    const g = new THREE.Group();
    g.add(mesh(cyl(0.2, 0.2, 1.3, 18), std("#e6e6e6", { r: 0.35, m: 0.4 }), [0, 0, 0], [Z, 0, 0]));
    g.add(mesh(cyl(0.205, 0.205, 0.22, 18), std(c.primary, { r: 0.3, m: 0.3 }), [0, 0, 0.25], [Z, 0, 0]));
    g.add(mesh(cone(0.2, 0.5, 18), std(c.secondary, { r: 0.3, m: 0.3 }), [0, 0, 0.9], [Z, 0, 0]));
    g.add(mesh(cyl(0.18, 0.13, 0.22, 16), std("#2a2a2a", { m: 0.8, r: 0.3 }), [0, 0, -0.75], [Z, 0, 0]));
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      g.add(mesh(box(0.04, 0.38, 0.36), std(c.primary, { r: 0.4 }), [Math.cos(a) * 0.3, Math.sin(a) * 0.3, -0.5], [0, 0, a + Z]));
    }
    const flame = new THREE.Group();
    flame.add(mesh(cone(0.16, 0.9, 12), glow("#ffd27a", 0.9), [0, 0, -1.25], [-Z, 0, 0]));
    flame.add(mesh(cone(0.24, 0.6, 12), glow("#ff6a1a", 0.6), [0, 0, -1.05], [-Z, 0, 0]));
    g.add(flame);
    return { group: g, flame };
  }

  function orbModel(c) {
    const g = new THREE.Group();
    g.add(mesh(sph(16), glow("#ffffff", 0.95), [0, 0, 0], [0, 0, 0], 0.32));
    g.add(mesh(sph(16), glow(c.primary, 0.55), [0, 0, 0], [0, 0, 0], 0.62));
    g.add(mesh(sph(12), glow(c.accent, 0.18), [0, 0, 0], [0, 0, 0], 1.0));
    const r1 = mesh(torus(0.8, 0.035), glow(c.secondary, 0.85));
    const r2 = mesh(torus(0.72, 0.03), glow(c.accent, 0.85), [0, 0, 0], [Z, 0, 0]);
    g.add(r1, r2);
    return { group: g, spinners: [r1, r2] };
  }

  const BOMB_LOOK = {
    jazz: { body: "#2a1a44", band: "#ffc94a" },
    pop: { body: "#ff4fd8", band: "#ffffff" },
    rock: { body: "#151515", band: "#ff3b1f" },
    chill: { body: "#2f8f86", band: "#b39bff" },
  };
  function bombModel(mode, c) {
    const L = BOMB_LOOK[mode] || BOMB_LOOK.rock;
    const g = new THREE.Group();
    g.add(mesh(sph(20), std(L.body, { r: 0.28, m: 0.55 }), [0, 0, 0], [0, 0, 0], 0.5));
    g.add(mesh(torus(0.5, 0.045, Math.PI * 2, 8, 32), std(L.band, { r: 0.3, m: 0.6 }), [0, 0, 0], [Z, 0, 0]));
    g.add(mesh(sph(12), std("#ffffff", { op: 0.35, r: 0.1 }), [-0.17, 0.2, -0.2], [0, 0, 0], [0.12, 0.08, 0.06]));
    g.add(mesh(cyl(0.17, 0.2, 0.16, 16), std("#3a3a3a", { m: 0.8, r: 0.35 }), [0, 0.52, 0]));
    const fuse = geo("fuse", () => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.58, 0), new THREE.Vector3(0.06, 0.75, 0.02), new THREE.Vector3(0.16, 0.86, -0.02), new THREE.Vector3(0.26, 0.9, 0)]), 10, 0.035, 6));
    g.add(mesh(fuse, std("#d8c79a", { r: 0.9 })));
    const spark = mesh(sph(8), glow("#ffd36a", 0.95), [0.27, 0.91, 0], [0, 0, 0], 0.08);
    g.add(spark);
    return { group: g, spark, fuseTip: [0.27, 0.91, 0] };
  }

  // A whole roast turkey: glazed body, breast, tucked wings, two drumsticks with bone ends
  // and paper frills, and the tail. Built facing +Z, about 2.2 studs long at scale 1.
  function turkeyRoast(scale = 1) {
    const g = new THREE.Group();
    const skin = std("#ffffff", { map: roast(), r: 0.32, m: 0.05 });
    const skinDark = std("#a8571c", { r: 0.4 });
    const bone = std("#f3ead6", { r: 0.6 });
    const paper = std("#ffffff", { r: 0.9 });
    g.add(mesh(sph(24), skin, [0, 0, 0], [0, 0, 0], [0.95, 0.68, 1.15]));
    g.add(mesh(sph(20), skin, [0, 0.3, 0.15], [0.2, 0, 0], [0.62, 0.42, 0.85]));
    for (const s of [-1, 1]) {
      g.add(mesh(sph(16), skin, [s * 0.82, 0.05, -0.1], [0, s * 0.25, s * 0.3], [0.28, 0.42, 0.62]));
      const thigh = mesh(sph(16), skin, [s * 0.58, -0.12, 0.62], [0.5, s * 0.35, 0], [0.38, 0.36, 0.55]);
      g.add(thigh);
      const shin = mesh(cyl(0.11, 0.2, 0.65, 12), skinDark, [s * 0.5, 0.1, 1.08], [1.05, 0, s * -0.25]);
      g.add(shin);
      g.add(mesh(cyl(0.06, 0.06, 0.28, 8), bone, [s * 0.45, 0.32, 1.38], [1.05, 0, s * -0.25]));
      g.add(mesh(sph(8), bone, [s * 0.47, 0.4, 1.5], [0, 0, 0], 0.085));
      g.add(mesh(sph(8), bone, [s * 0.41, 0.4, 1.5], [0, 0, 0], 0.085));
      g.add(mesh(geo("frill", () => {
        const f = new THREE.CylinderGeometry(0.16, 0.09, 0.2, 18, 1, true);
        const p = f.attributes.position;
        for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) { const k = i % 2 ? 1.25 : 0.95; p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
        f.computeVertexNormals();
        return f;
      }), paper, [s * 0.44, 0.35, 1.44], [1.05, 0, s * -0.25]));
    }
    g.add(mesh(sph(12), skinDark, [0, 0.12, -1.08], [0, 0, 0], [0.2, 0.16, 0.18]));
    g.add(mesh(cyl(0.3, 0.32, 0.06, 18), std("#4a1e08", { r: 0.9 }), [0, 0.0, 1.1], [Z, 0, 0]));
    g.scale.setScalar(scale);
    return g;
  }

  // A live turkey mid-flight: bronze feathered body, a fanned banded tail, flapping wings,
  // a bare blue-and-white head, the red snood and wattle, beak, beard and dangling legs.
  function turkeyLive() {
    const g = new THREE.Group();
    const fT = std("#ffffff", { map: feathers(), r: 0.7 });
    const bronze = std("#4a2e1a", { r: 0.55, m: 0.25 });
    const red = std("#c8162b", { r: 0.5 });
    const headM = std("#b9d4ea", { r: 0.5 });
    const leg = std("#c77d5a", { r: 0.6 });
    g.add(mesh(sph(20), bronze, [0, 0, 0], [0, 0, 0], [0.75, 0.72, 1.0]));
    // Tail fan: eleven feathers on an arc behind and above.
    const tail = new THREE.Group();
    tail.position.set(0, 0.35, -0.75);
    for (let i = 0; i < 11; i++) {
      const a = -1.25 + (i / 10) * 2.5;
      const f = mesh(geo("tailf", () => new THREE.PlaneGeometry(0.42, 1.5)), std("#ffffff", { map: feathers(), r: 0.7, side: THREE.DoubleSide }), [Math.sin(a) * 0.7, Math.cos(a) * 0.7, 0], [0, 0, -a]);
      tail.add(f);
    }
    tail.rotation.x = -0.35;
    g.add(tail);
    const wings = [];
    for (const s of [-1, 1]) {
      const w = new THREE.Group();
      w.position.set(s * 0.6, 0.2, 0.05);
      w.add(mesh(sph(14), fT, [s * 0.45, 0, -0.1], [0, 0, 0], [0.55, 0.12, 0.6]));
      g.add(w);
      wings.push(w);
      g.add(mesh(cyl(0.05, 0.05, 0.6, 8), leg, [s * 0.22, -0.8, -0.1], [0.5, 0, 0]));
      for (const t of [-0.3, 0, 0.3]) g.add(mesh(box(0.05, 0.04, 0.25), leg, [s * 0.22 + t * 0.15, -1.08, 0.05], [0, t, 0]));
    }
    g.add(mesh(cyl(0.12, 0.17, 0.7, 12), headM, [0, 0.62, 0.72], [0.6, 0, 0]));
    g.add(mesh(sph(14), headM, [0, 0.98, 0.95], [0, 0, 0], 0.2));
    g.add(mesh(cone(0.07, 0.2, 10), std("#e8c25a", { r: 0.5 }), [0, 0.96, 1.18], [Z, 0, 0]));
    g.add(mesh(cyl(0.035, 0.05, 0.32, 8), red, [0.02, 0.97, 1.18], [0.4, 0, 0.25]));
    g.add(mesh(sph(10), red, [0, 0.74, 1.0], [0, 0, 0], [0.11, 0.2, 0.1]));
    for (const s of [-1, 1]) g.add(mesh(sph(8), std("#111111", { r: 0.2 }), [s * 0.13, 1.03, 1.05], [0, 0, 0], 0.035));
    g.add(mesh(cone(0.06, 0.4, 8), std("#111111", { r: 0.8 }), [0, 0.2, 0.92], [Math.PI, 0, 0]));
    return { group: g, wings, tail };
  }

  // ---- characters ------------------------------------------------------------------------

  function faceTexture(p) {
    return canvasTex(128, 128, (g, w) => {
      g.fillStyle = p.skin; g.fillRect(0, 0, w, w);
      const eyeY = 52;
      if (p.face === "sleepy") {
        g.strokeStyle = "#222"; g.lineWidth = 5; g.lineCap = "round";
        for (const x of [42, 86]) { g.beginPath(); g.arc(x, eyeY, 9, 0.1 * Math.PI, 0.9 * Math.PI); g.stroke(); }
      } else {
        for (const x of [42, 86]) {
          g.fillStyle = "#fff"; g.beginPath(); g.ellipse(x, eyeY, 10, 12, 0, 0, Math.PI * 2); g.fill();
          g.fillStyle = "#1d1d1d"; g.beginPath(); g.arc(x + 1, eyeY + 2, 6, 0, Math.PI * 2); g.fill();
          g.fillStyle = "#fff"; g.beginPath(); g.arc(x + 3, eyeY - 1, 2, 0, Math.PI * 2); g.fill();
        }
      }
      g.strokeStyle = "rgba(0,0,0,0.6)"; g.lineWidth = 4; g.lineCap = "round";
      for (const x of [42, 86]) { g.beginPath(); g.moveTo(x - 10, eyeY - 18); g.lineTo(x + 9, eyeY - 20 + (p.mode === "rock" ? (x < 64 ? 6 : -6) : 0)); g.stroke(); }
      g.fillStyle = "rgba(255,120,120,0.35)";
      for (const x of [30, 98]) { g.beginPath(); g.ellipse(x, 78, 9, 6, 0, 0, Math.PI * 2); g.fill(); }
      g.strokeStyle = "#5a2020"; g.lineWidth = 5;
      g.beginPath();
      if (p.mode === "rock") { g.moveTo(46, 90); g.quadraticCurveTo(64, 104, 84, 88); g.stroke(); g.fillStyle = "#fff"; g.fillRect(56, 90, 16, 6); }
      else if (p.mode === "chill") { g.moveTo(52, 92); g.quadraticCurveTo(64, 98, 76, 92); g.stroke(); }
      else { g.moveTo(44, 88); g.quadraticCurveTo(64, 108, 84, 88); g.stroke(); }
      if (p.face === "paint") {
        g.fillStyle = p.colors.trim;
        g.beginPath(); g.moveTo(30, 20); g.lineTo(46, 44); g.lineTo(38, 46); g.lineTo(52, 74); g.lineTo(30, 48); g.lineTo(38, 46); g.closePath(); g.fill();
        g.fillStyle = "rgba(0,0,0,0.75)"; g.fillRect(76, 40, 22, 4);
      }
    });
  }

  // dress(rigRoot, params) -> undo() — puts the costume on a rig and returns the function
  // that takes it off again, restoring every material and every anchor it touched.
  function dress(rigRoot, p) {
    const body = rigRoot.getObjectByName("OofRigBody");
    if (!body) return () => {};
    const J = {};
    for (const k of ["head", "leftArm", "rightArm", "leftLeg", "rightLeg"]) J[k] = rigRoot.getObjectByName("OofJoint_" + k);
    const limbMesh = (j) => (j ? j.children.find((c) => c.isMesh) : null);
    const torsoMesh = body.children.find((c) => c.isMesh);
    const swapped = [];
    const added = [];
    const hidden = [];
    const C = p.colors;
    const skin = std(p.skin, { r: 0.65 });
    const top = std(C.top, { r: p.top === "leather" ? 0.25 : 0.7, m: p.top === "leather" ? 0.3 : 0.02 });
    const trim = std(C.trim, { r: 0.5 });
    const accent = std(C.accent, { r: 0.5 });
    const legsM = std(C.legs, { r: 0.75 });
    const shoes = std(C.shoes, { r: 0.45 });
    const hairM = std(C.hair, { r: 0.75 });
    const metal = std("#c9c9c9", { r: 0.25, m: 0.9 });
    const gold = std("#d9b44a", { r: 0.25, m: 0.9 });
    const black = std("#121212", { r: 0.35 });
    const face = faceTexture(p);
    const faceMat = new THREE.MeshStandardMaterial({ map: face, roughness: 0.65 });
    own.add(faceMat);

    const swap = (m, material) => { if (!m) return; swapped.push([m, m.material]); m.material = material; };
    const put = (parent, o) => { if (!parent) return; parent.add(o); added.push(o); return o; };
    for (const name of ["HatAnchor", "HairAnchor", "ShirtAnchor", "PantsAnchor", "BackAnchor", "PantsLeftLegAnchor", "PantsRightLegAnchor"]) {
      const a = rigRoot.getObjectByName(name);
      if (a && a.visible) { hidden.push(a); a.visible = false; }
    }

    const head = limbMesh(J.head);
    if (head) {
      const mats6 = [skin, skin, skin, skin, skin, faceMat];
      swap(head, mats6);
    }
    swap(torsoMesh, p.top === "tee" || p.top === "turtleneck" ? top : top);
    const longSleeve = p.top !== "vestspikes" && p.top !== "tee" && p.top !== "vest" && p.top !== "crop";
    for (const k of ["leftArm", "rightArm"]) {
      swap(limbMesh(J[k]), longSleeve ? top : skin);
      if (!longSleeve) put(J[k], mesh(box(1.06, 0.6, 1.06), p.top === "vest" ? std("#f2f2f2", { r: 0.8 }) : top, [0, -0.3, 0]));
      put(J[k], mesh(box(1.04, 0.32, 1.04), skin, [0, -1.86, 0]));
      if (longSleeve) put(J[k], mesh(box(1.08, 0.12, 1.08), trim, [0, -1.66, 0]));
    }
    const shorts = p.legs === "shorts";
    for (const k of ["leftLeg", "rightLeg"]) {
      const s = k === "leftLeg" ? -1 : 1;
      swap(limbMesh(J[k]), shorts ? skin : legsM);
      if (shorts) put(J[k], mesh(box(1.06, 1.0, 1.06), legsM, [0, -0.5, 0]));
      if (p.legs === "ripped") for (const y of [-0.7, -1.3]) put(J[k], mesh(box(0.5, 0.12, 0.02), skin, [s * 0.1, y, -0.51]));
      if (p.legs === "pinstripe") for (const x of [-0.3, 0, 0.3]) put(J[k], mesh(box(0.03, 1.9, 1.02), std("#bfbfbf", { r: 0.8 }), [x, -1, 0]));
      if (p.legs === "flared") put(J[k], mesh(cyl(0.62, 0.72, 0.6, 12), legsM, [0, -1.72, 0]));
      if (p.legs === "leatherpants") put(J[k], mesh(box(1.04, 0.1, 1.04), metal, [0, -0.15, 0]));
      // Footwear.
      const f = p.feet;
      if (f === "boots") { put(J[k], mesh(box(1.1, 0.7, 1.16), black, [0, -1.66, -0.04])); put(J[k], mesh(box(1.12, 0.1, 1.2), metal, [0, -1.4, -0.04])); }
      else if (f === "platforms") { put(J[k], mesh(box(1.08, 0.35, 1.3), shoes, [0, -1.88, -0.12])); put(J[k], mesh(box(1.1, 0.25, 1.32), std("#ffffff", { r: 0.5 }), [0, -2.12, -0.12])); }
      else if (f === "hightops") { put(J[k], mesh(box(1.08, 0.55, 1.26), std("#ffffff", { r: 0.6 }), [0, -1.75, -0.1])); put(J[k], mesh(box(1.1, 0.1, 1.28), shoes, [0, -2.0, -0.1])); }
      else if (f === "slides") { put(J[k], mesh(box(1.04, 0.1, 1.3), shoes, [0, -2.02, -0.12])); put(J[k], mesh(box(1.06, 0.18, 0.5), accent, [0, -1.92, -0.3])); }
      else if (f === "spectators") { put(J[k], mesh(box(1.06, 0.3, 1.3), std("#f4f1e8", { r: 0.5 }), [0, -1.88, -0.12])); put(J[k], mesh(box(1.08, 0.31, 0.42), std("#4a2a14", { r: 0.4 }), [0, -1.88, -0.6])); }
      else { put(J[k], mesh(box(1.06, 0.32, 1.28), shoes, [0, -1.87, -0.11])); }
    }

    // Torso pieces (body space: torso spans y 2..4, x ±1, z ±0.5, front is -Z).
    const T = (o) => put(body, o);
    const front = -0.53;
    if (p.top === "suit" || p.top === "bomber" || p.top === "leather" || p.top === "cardigan") {
      T(mesh(box(0.7, 1.1, 0.02), std("#f4f4f4", { r: 0.8 }), [0, 3.4, front - 0.005]));
      for (const s of [-1, 1]) T(mesh(box(0.34, 1.2, 0.06), p.top === "leather" ? black : trim, [s * 0.42, 3.35, front - 0.02], [0, 0, s * 0.32]));
      for (const y of [2.5, 2.9]) T(mesh(sph(8), p.top === "leather" ? metal : gold, [0.18, y, front - 0.04], [0, 0, 0], 0.06));
    }
    if (p.top === "vest") { T(mesh(box(2.04, 1.6, 1.04), top, [0, 3.1, 0])); for (const y of [2.6, 3.0, 3.4]) T(mesh(sph(8), gold, [0, y, front - 0.03], [0, 0, 0], 0.06)); }
    if (p.top === "turtleneck") T(mesh(cyl(0.48, 0.5, 0.35, 16), top, [0, 4.1, 0]));
    if (p.top === "hoodie") {
      T(mesh(box(1.5, 0.9, 0.7), top, [0, 4.0, 0.45]));
      T(mesh(box(1.1, 0.5, 0.05), trim, [0, 2.45, front - 0.01]));
      for (const s of [-1, 1]) T(mesh(cyl(0.03, 0.03, 0.6, 6), std("#ffffff", { r: 0.8 }), [s * 0.2, 3.55, front - 0.03]));
    }
    if (p.top === "sequin") {
      for (let i = 0; i < 26 + Math.round(p.flair * 20); i++) {
        const x = (Math.random() * 2 - 1) * 0.95, y = 2.1 + Math.random() * 1.85;
        T(mesh(sph(6), std(Math.random() < 0.5 ? C.trim : C.accent, { r: 0.15, m: 0.9, e: C.trim, ei: 0.35 }), [x, y, front - 0.02], [0, 0, 0], [0.07, 0.07, 0.02]));
      }
    }
    if (p.top === "crop") T(mesh(box(2.06, 0.9, 1.06), trim, [0, 3.55, 0]));
    if (p.top === "torn") for (let i = 0; i < 5; i++) T(mesh(box(0.18, 0.08, 0.02), skin, [-0.6 + i * 0.3, 2.3 + (i % 2) * 0.3, front - 0.01], [0, 0, i]));
    if (p.top === "vestspikes" || p.top === "leather") {
      for (const s of [-1, 1]) {
        const arm = J[s < 0 ? "leftArm" : "rightArm"];
        put(arm, mesh(box(1.2, 0.35, 1.2), black, [0, -0.08, 0]));
        for (let i = 0; i < 3; i++) put(arm, mesh(cone(0.11, 0.42, 8), metal, [-0.35 + i * 0.35, 0.25, 0]));
      }
    }
    if (p.neck === "tie") { T(mesh(box(0.22, 0.95, 0.04), trim, [0, 3.35, front - 0.03])); T(mesh(box(0.26, 0.2, 0.06), trim, [0, 3.88, front - 0.03])); }
    if (p.neck === "bowtie") for (const s of [-1, 1]) T(mesh(cone(0.16, 0.34, 4), trim, [s * 0.17, 3.85, front - 0.05], [0, 0, s * Z]));
    if (p.neck === "scarf") T(mesh(torus(0.55, 0.13), trim, [0, 3.95, 0], [Z, 0, 0]));
    if (p.neck === "chain") T(mesh(torus(0.45, 0.04, Math.PI), gold, [0, 3.75, front - 0.03], [0, 0, Math.PI]));
    if (p.neck === "spikecollar") { T(mesh(torus(0.5, 0.08), black, [0, 4.02, 0], [Z, 0, 0])); for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; T(mesh(cone(0.06, 0.22, 6), metal, [Math.cos(a) * 0.58, 4.02, Math.sin(a) * 0.58], [0, -a, -Z])); } }
    if (p.neck === "drawstrings") T(mesh(box(0.5, 0.06, 0.04), std("#ffffff", {}), [0, 3.9, front - 0.03]));
    if (p.top === "suit") T(mesh(box(0.22, 0.12, 0.03), accent, [-0.62, 3.55, front - 0.03]));

    // Head pieces (head-joint space: the head spans y 0..1, x/z ±0.6, face at -Z).
    const H = (o) => put(J.head, o);
    const hairTop = 1.0;
    if (p.hair === "afro") H(mesh(sph(18), hairM, [0, 0.95, 0.1], [0, 0, 0], [0.95, 0.75, 0.9]));
    else if (p.hair === "slick") { H(mesh(box(1.26, 0.18, 1.26), hairM, [0, hairTop, 0.02])); H(mesh(box(1.26, 0.7, 0.14), hairM, [0, 0.62, 0.62])); }
    else if (p.hair === "bob") { H(mesh(box(1.32, 0.22, 1.3), hairM, [0, hairTop, 0])); for (const s of [-1, 1]) H(mesh(box(0.14, 0.8, 1.2), hairM, [s * 0.66, 0.55, 0.05])); H(mesh(box(1.3, 0.85, 0.14), hairM, [0, 0.55, 0.66])); }
    else if (p.hair === "pompadour") { H(mesh(sph(16), hairM, [0, 1.12, -0.2], [0.5, 0, 0], [0.62, 0.42, 0.7])); H(mesh(box(1.26, 0.2, 1.1), hairM, [0, 0.98, 0.08])); }
    else if (p.hair === "buns") { H(mesh(box(1.26, 0.16, 1.26), hairM, [0, 1.0, 0])); for (const s of [-1, 1]) H(mesh(sph(14), hairM, [s * 0.55, 1.2, 0.1], [0, 0, 0], 0.32)); }
    else if (p.hair === "spiky" || p.hair === "spikes") { const n = p.hair === "spikes" ? 9 : 7; for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; H(mesh(cone(0.17, 0.75, 8), hairM, [Math.cos(a) * 0.38, 1.2, Math.sin(a) * 0.38], [Math.sin(a) * 0.6, 0, -Math.cos(a) * 0.6])); } H(mesh(box(1.24, 0.14, 1.24), hairM, [0, 1.0, 0])); }
    else if (p.hair === "ponytail") { H(mesh(box(1.26, 0.18, 1.26), hairM, [0, 1.0, 0])); H(mesh(cyl(0.14, 0.24, 1.2, 10), hairM, [0, 0.55, 0.78], [0.35, 0, 0])); }
    else if (p.hair === "mohawk") { for (let i = 0; i < 7; i++) H(mesh(box(0.16, 0.45 + Math.sin((i / 6) * Math.PI) * 0.4, 0.2), hairM, [0, 1.15 + Math.sin((i / 6) * Math.PI) * 0.18, -0.55 + i * 0.19], [0.25 - i * 0.08, 0, 0])); }
    else if (p.hair === "long") { H(mesh(box(1.3, 0.2, 1.3), hairM, [0, 1.0, 0])); H(mesh(box(1.3, 1.6, 0.2), hairM, [0, 0.25, 0.68])); for (const s of [-1, 1]) H(mesh(box(0.16, 1.2, 0.9), hairM, [s * 0.68, 0.4, 0.2])); }
    else if (p.hair === "shaggy" || p.hair === "messy") { for (let i = 0; i < 9; i++) H(mesh(box(0.45, 0.25, 0.45), hairM, [(i % 3 - 1) * 0.4, 1.02 + (i % 2) * 0.06, (Math.floor(i / 3) - 1) * 0.4], [0.1 * (i % 3 - 1), 0, 0.12 * (i % 2 ? 1 : -1)])); }
    else if (p.hair === "curly") { for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; H(mesh(sph(10), hairM, [Math.cos(a) * 0.5, 1.0 + (i % 2) * 0.08, Math.sin(a) * 0.5], [0, 0, 0], 0.24)); } H(mesh(sph(12), hairM, [0, 1.08, 0], [0, 0, 0], 0.4)); }
    else if (p.hair === "bun") { H(mesh(box(1.26, 0.16, 1.26), hairM, [0, 1.0, 0])); H(mesh(sph(14), hairM, [0, 1.28, 0.25], [0, 0, 0], 0.3)); }

    if (p.hat === "fedora" || p.hat === "porkpie") {
      H(mesh(cyl(0.98, 1.0, 0.06, 28), top, [0, 1.06, 0]));
      H(mesh(cyl(p.hat === "porkpie" ? 0.66 : 0.58, 0.68, p.hat === "porkpie" ? 0.38 : 0.55, 24), top, [0, 1.3 + (p.hat === "porkpie" ? 0 : 0.08), 0]));
      H(mesh(cyl(0.69, 0.69, 0.12, 24), trim, [0, 1.15, 0]));
    } else if (p.hat === "beret") H(mesh(sph(18), trim, [0.1, 1.08, 0.05], [0, 0, 0.25], [0.82, 0.22, 0.8]));
    else if (p.hat === "cap" || p.hat === "visor") {
      if (p.hat === "cap") H(mesh(sph(18), trim, [0, 1.0, 0], [0, 0, 0], [0.66, 0.4, 0.66]));
      H(mesh(box(1.1, 0.06, 0.7), accent, [0, 1.0, -0.8]));
      if (p.hat === "visor") H(mesh(box(1.28, 0.22, 1.28), trim, [0, 0.95, 0]));
    } else if (p.hat === "bandana") { H(mesh(box(1.28, 0.3, 1.28), trim, [0, 0.9, 0])); H(mesh(box(0.3, 0.4, 0.1), trim, [0.3, 0.75, 0.68], [0, 0, 0.5])); }
    else if (p.hat === "horns") { for (const s of [-1, 1]) H(mesh(cone(0.14, 0.6, 10), std("#efe6cf", { r: 0.5 }), [s * 0.55, 1.15, 0], [0, 0, -s * 0.6])); }
    else if (p.hat === "beanie") { H(mesh(sph(18), trim, [0, 0.98, 0], [0, 0, 0], [0.68, 0.5, 0.68])); H(mesh(cyl(0.68, 0.68, 0.22, 20), accent, [0, 0.98, 0])); H(mesh(sph(12), accent, [0, 1.5, 0], [0, 0, 0], 0.17)); }
    else if (p.hat === "bucket") { H(mesh(cyl(0.6, 0.7, 0.45, 20), trim, [0, 1.2, 0])); H(mesh(cyl(0.72, 0.95, 0.12, 22), trim, [0, 0.98, 0])); }
    if (p.hat === "headphones" || p.neck === "headphones") {
      H(mesh(torus(0.72, 0.06, Math.PI), black, [0, 0.55, 0], [0, Z, 0]));
      for (const s of [-1, 1]) { H(mesh(cyl(0.3, 0.3, 0.2, 18), std(C.trim, { r: 0.4 }), [s * 0.7, 0.5, 0], [0, 0, Z])); H(mesh(cyl(0.22, 0.22, 0.04, 16), accent, [s * 0.81, 0.5, 0], [0, 0, Z])); }
    }
    if (p.neck === "headset") { H(mesh(torus(0.7, 0.03, Math.PI), black, [0, 0.55, 0], [0, Z, 0])); H(mesh(cyl(0.02, 0.02, 0.6, 6), black, [-0.5, 0.25, -0.45], [Z, 0.5, 0])); H(mesh(sph(8), black, [-0.3, 0.2, -0.68], [0, 0, 0], 0.07)); }
    // Eyewear sits on the face (-Z).
    const fz = -0.62;
    if (p.face === "shades" || p.face === "visorshades") {
      if (p.face === "visorshades") H(mesh(box(1.2, 0.25, 0.06), std(C.trim, { r: 0.1, m: 0.6, op: 0.85 }), [0, 0.55, fz]));
      else { for (const s of [-1, 1]) H(mesh(box(0.42, 0.24, 0.05), std("#0d0d0d", { r: 0.1, m: 0.5 }), [s * 0.26, 0.56, fz])); H(mesh(box(0.2, 0.05, 0.04), black, [0, 0.62, fz])); }
    } else if (p.face === "round") { for (const s of [-1, 1]) H(mesh(torus(0.15, 0.025), gold, [s * 0.26, 0.56, fz])); }
    else if (p.face === "hearts" || p.face === "stars") {
      for (const s of [-1, 1]) H(mesh(cyl(0.2, 0.2, 0.05, p.face === "stars" ? 5 : 3), std(C.trim, { r: 0.2, e: C.trim, ei: 0.3 }), [s * 0.27, 0.56, fz], [Z, 0, p.face === "hearts" ? Math.PI : 0]));
    }

    // On the back (body space +Z).
    const B = (o) => put(body, o);
    const back = 0.62;
    if (p.back === "sax") {
      const sax = new THREE.Group(); sax.position.set(0.3, 3.1, back + 0.15); sax.rotation.z = 0.5;
      sax.add(mesh(cyl(0.1, 0.16, 1.5, 12), gold, [0, 0, 0]));
      sax.add(mesh(cyl(0.16, 0.32, 0.4, 14), gold, [0.15, -0.85, 0], [0, 0, 0.8]));
      sax.add(mesh(cyl(0.05, 0.05, 0.5, 8), gold, [-0.08, 0.95, 0], [0, 0, -0.5]));
      for (let i = 0; i < 5; i++) sax.add(mesh(cyl(0.05, 0.05, 0.03, 8), std("#f4efe0", {}), [0.1, 0.5 - i * 0.22, -0.1], [Z, 0, 0]));
      B(sax);
    } else if (p.back === "trumpet") {
      const tr = new THREE.Group(); tr.position.set(0, 3.2, back + 0.15); tr.rotation.z = -0.6;
      tr.add(mesh(cyl(0.06, 0.06, 1.4, 8), gold, [0, 0, 0]));
      tr.add(mesh(cyl(0.06, 0.32, 0.45, 16, true), gold, [0, 0.9, 0]));
      for (const y of [-0.15, 0.05, 0.25]) tr.add(mesh(cyl(0.05, 0.05, 0.3, 8), gold, [0.12, y, 0], [0, 0, Z]));
      B(tr);
    } else if (p.back === "guitar" || p.back === "vguitar") {
      const gt = new THREE.Group(); gt.position.set(0, 3.0, back + 0.12); gt.rotation.z = 0.7;
      if (p.back === "vguitar") { for (const s of [-1, 1]) gt.add(mesh(box(0.35, 1.2, 0.12), std(C.trim, { r: 0.25, m: 0.3 }), [s * 0.22, -0.6, 0], [0, 0, s * 0.35])); }
      else { gt.add(mesh(sph(16), std(C.trim, { r: 0.25, m: 0.3 }), [0, -0.55, 0], [0, 0, 0], [0.55, 0.62, 0.1])); gt.add(mesh(sph(16), std(C.trim, { r: 0.25, m: 0.3 }), [0, -0.05, 0], [0, 0, 0], [0.42, 0.42, 0.1])); }
      gt.add(mesh(box(0.14, 1.5, 0.08), wood ? std("#ffffff", { map: wood(), r: 0.6 }) : black, [0, 0.75, 0]));
      gt.add(mesh(box(0.24, 0.3, 0.08), black, [0, 1.6, 0]));
      gt.add(mesh(box(0.3, 0.08, 0.05), metal, [0, -0.5, -0.07]));
      B(gt);
    } else if (p.back === "wings") {
      for (const s of [-1, 1]) B(mesh(sph(16), std(C.trim, { op: 0.65, r: 0.2, e: C.trim, ei: 0.25, side: THREE.DoubleSide }), [s * 0.9, 3.4, back + 0.15], [0, s * 0.5, s * 0.4], [0.9, 0.7, 0.05]));
    } else if (p.back === "keytar") {
      const k = new THREE.Group(); k.position.set(0, 3.0, back + 0.12); k.rotation.z = 0.6;
      k.add(mesh(box(0.5, 1.7, 0.12), std(C.trim, { r: 0.3 }), [0, 0, 0]));
      for (let i = 0; i < 8; i++) k.add(mesh(box(0.3, 0.14, 0.04), std(i % 2 ? "#111" : "#fafafa", {}), [0.05, -0.6 + i * 0.16, -0.07]));
      B(k);
    } else if (p.back === "skateboard") {
      const sk = new THREE.Group(); sk.position.set(0, 3.0, back + 0.1); sk.rotation.z = 0.15;
      sk.add(mesh(box(0.75, 2.2, 0.08), std(C.trim, { r: 0.5 }), [0, 0, 0]));
      for (const y of [-0.75, 0.75]) for (const s of [-1, 1]) sk.add(mesh(cyl(0.1, 0.1, 0.1, 10), std(C.accent, {}), [s * 0.3, y, 0.12], [0, 0, Z]));
      B(sk);
    } else if (p.back === "plant") {
      B(mesh(box(1.3, 1.4, 0.5), std(C.trim, { r: 0.8 }), [0, 3.0, back + 0.2]));
      for (let i = 0; i < 5; i++) B(mesh(sph(8), std("#3fa34d", { r: 0.7 }), [(i - 2) * 0.18, 3.95 + (i % 2) * 0.15, back + 0.25], [0, 0, (i - 2) * 0.4], [0.12, 0.35, 0.05]));
    }
    for (const o of added) o.traverse((m) => { if (m.isMesh) m.castShadow = true; });

    return function undo() {
      for (const o of added) if (o.parent) o.parent.remove(o);
      for (const [m, old] of swapped) m.material = old;
      for (const a of hidden) a.visible = true;
      face.dispose();
      faceMat.dispose();
      own.delete(faceMat);
    };
  }

  // mountOnArm(armJoint, built) — attaches a weapon to the right arm joint in its frame.
  const basis = new THREE.Matrix4().makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, -1, 0));
  const basisQ = new THREE.Quaternion().setFromRotationMatrix(basis);
  function mountOnArm(armJoint, built) {
    const holder = new THREE.Group();
    holder.name = "CmdWeapon";
    if (built.frame === "weapon") { holder.quaternion.copy(basisQ); holder.position.set(0, WEAPON_GRIP_Y, 0); }
    holder.add(built.group);
    armJoint.add(holder);
    holder.traverse((m) => { if (m.isMesh) m.castShadow = true; });
    return holder;
  }

  function weapon(id, mode, colors) {
    if (id === "rocket") return rocketLauncher(colors);
    if (id === "turkey") return turkeyBlaster(colors);
    if (id === "bomb") return bombHand(colors, mode);
    return orbGauntlet(colors);
  }

  return {
    weapon, mountOnArm, rocketModel, orbModel, bombModel, turkeyRoast, turkeyLive, dress,
    glow, std, mesh, sph, box, cyl, torus, basisQ,
    dispose() {
      for (const g of geos.values()) g.dispose();
      for (const m of mats.values()) m.dispose();
      for (const m of own) m.dispose();
      for (const t of texs) t.dispose();
      geos.clear(); mats.clear(); own.clear(); texs.length = 0;
    },
  };
}
