// src/platform/studio/toolbox/models/vehicles.js — the cars the Car Spawner terminal
// pops up, the things the Item Giver hands out, and the fire a torch starts. THREE models
// built from primitives; THREE arrives as an argument so this file imports nothing.

function kit(THREE) {
  const mats = new Map();
  const geos = [];
  const mat = (color, o = {}) => {
    const key = color + JSON.stringify(o);
    if (!mats.has(key)) {
      mats.set(key, new THREE.MeshStandardMaterial({
        color, roughness: o.rough != null ? o.rough : 0.6, metalness: o.metal || 0,
        emissive: o.glow || "#000000", emissiveIntensity: o.glow ? (o.gi || 0.9) : 0,
        transparent: o.opacity != null, opacity: o.opacity != null ? o.opacity : 1,
        depthWrite: o.opacity == null,
      }));
    }
    return mats.get(key);
  };
  const mesh = (g, m, pos, rot, scl) => {
    geos.push(g);
    const o = new THREE.Mesh(g, m);
    if (pos) o.position.set(pos[0], pos[1], pos[2]);
    if (rot) o.rotation.set(rot[0], rot[1], rot[2]);
    if (scl) o.scale.set(scl[0], scl[1], scl[2]);
    o.castShadow = true;
    return o;
  };
  const dispose = () => {
    for (const g of geos) g.dispose();
    for (const m of mats.values()) m.dispose();
  };
  return { mat, mesh, dispose, B: (x, y, z) => new THREE.BoxGeometry(x, y, z) };
}

// ---- cars --------------------------------------------------------------------------
// CAR_LOOKS ids are stored in saves and share codes: APPEND-ONLY.
export const CAR_LOOKS = Object.freeze([
  { id: "sports", label: "Sports Car", color: "#d62828" },
  { id: "jeep", label: "Jungle Jeep", color: "#5b7a3a" },
  { id: "pickup", label: "Pickup Truck", color: "#2a67c9" },
  { id: "police", label: "Police Car", color: "#1b1d22" },
  { id: "taxi", label: "Taxi", color: "#f5c518" },
  { id: "icecream", label: "Ice Cream Van", color: "#f6c6d8" },
]);

export const CAR_SIZE = [4.4, 3.4, 8.4];

export function buildCar(THREE, lookId, colorOverride) {
  const look = CAR_LOOKS.find((l) => l.id === lookId) || CAR_LOOKS[0];
  const k = kit(THREE);
  const paint = k.mat(colorOverride || look.color, { metal: 0.35, rough: 0.35 });
  const glass = k.mat("#9fd3ff", { opacity: 0.55, rough: 0.05, metal: 0.2 });
  const tyre = k.mat("#1a1a1a", { rough: 0.9 });
  const rim = k.mat("#c9d1db", { metal: 0.8, rough: 0.25 });
  const chrome = k.mat("#e6e9ee", { metal: 0.9, rough: 0.2 });
  const black = k.mat("#26282c");
  const head = k.mat("#fff6c8", { glow: "#fff2a0" });
  const tail = k.mat("#ff3030", { glow: "#ff2020" });
  const root = new THREE.Group();
  root.name = "OofCar";
  const body = new THREE.Group();
  root.add(body);
  const tall = look.id === "jeep" || look.id === "pickup" || look.id === "icecream";
  const ride = tall ? 1.25 : 0.95;
  const wheelR = tall ? 0.85 : 0.72;
  // chassis + lower body
  body.add(k.mesh(k.B(4.2, 1.0, 8.2), paint, [0, ride + 0.5, 0]));
  body.add(k.mesh(k.B(4.3, 0.35, 8.3), black, [0, ride + 0.05, 0]));
  body.add(k.mesh(k.B(4.0, 0.4, 0.4), chrome, [0, ride + 0.35, 4.2]));
  body.add(k.mesh(k.B(4.0, 0.4, 0.4), chrome, [0, ride + 0.35, -4.2]));
  for (const s of [-1, 1]) {
    body.add(k.mesh(k.B(0.8, 0.4, 0.15), head, [s * 1.45, ride + 0.75, 4.12]));
    body.add(k.mesh(k.B(0.8, 0.35, 0.15), tail, [s * 1.45, ride + 0.75, -4.12]));
    body.add(k.mesh(k.B(0.2, 0.25, 0.5), black, [s * 2.15, ride + 1.7, 1.1]));
  }
  if (look.id === "sports") {
    body.add(k.mesh(k.B(3.8, 0.9, 3.4), glass, [0, ride + 1.4, -0.4]));
    body.add(k.mesh(k.B(3.9, 0.12, 2.6), paint, [0, ride + 1.88, -0.6]));
    body.add(k.mesh(k.B(4.2, 0.12, 0.9), black, [0, ride + 1.45, -3.9]));
    for (const s of [-1, 1]) body.add(k.mesh(k.B(0.15, 0.5, 0.15), black, [s * 1.6, ride + 1.2, -3.9]));
    body.add(k.mesh(k.B(1.2, 0.05, 7.9), k.mat("#ffffff"), [0, ride + 1.02, 0]));
  } else if (look.id === "jeep") {
    body.add(k.mesh(k.B(4.0, 0.2, 0.2), black, [0, ride + 2.8, 0.9]));
    for (const s of [-1, 1]) {
      body.add(k.mesh(k.B(0.2, 1.8, 0.2), black, [s * 1.9, ride + 1.9, 0.9]));
      body.add(k.mesh(k.B(0.2, 1.8, 0.2), black, [s * 1.9, ride + 1.9, -2.6]));
    }
    body.add(k.mesh(k.B(4.0, 0.15, 3.7), k.mat("#c2b280"), [0, ride + 2.85, -0.85]));
    body.add(k.mesh(k.B(3.8, 1.0, 0.1), glass, [0, ride + 1.6, 1.0]));
    body.add(k.mesh(new THREE.CylinderGeometry(wheelR, wheelR, 0.5, 16), tyre, [0, ride + 1.4, -4.4], [Math.PI / 2, 0, 0]));
  } else if (look.id === "pickup") {
    body.add(k.mesh(k.B(4.0, 1.5, 3.0), paint, [0, ride + 1.75, 1.0]));
    body.add(k.mesh(k.B(3.7, 1.0, 0.1), glass, [0, ride + 1.9, 2.52]));
    for (const s of [-1, 1]) body.add(k.mesh(k.B(0.1, 0.9, 2.2), glass, [s * 2.01, ride + 1.95, 1.0]));
    for (const s of [-1, 1]) body.add(k.mesh(k.B(0.25, 0.7, 4.0), paint, [s * 2.0, ride + 1.35, -2.1]));
    body.add(k.mesh(k.B(4.2, 0.7, 0.25), paint, [0, ride + 1.35, -4.0]));
    body.add(k.mesh(k.B(1.5, 0.8, 1.2), k.mat("#8a5a30"), [0.6, ride + 1.4, -2.4]));
  } else if (look.id === "icecream") {
    body.add(k.mesh(k.B(4.1, 2.8, 6.0), paint, [0, ride + 2.4, -1.0]));
    body.add(k.mesh(k.B(3.9, 1.0, 0.1), glass, [0, ride + 2.6, 2.02]));
    body.add(k.mesh(k.B(0.1, 1.4, 3.0), black, [2.06, ride + 2.6, -1.2]));
    body.add(k.mesh(k.B(0.4, 0.15, 3.2), k.mat("#ffffff"), [2.2, ride + 1.85, -1.2]));
    body.add(k.mesh(new THREE.ConeGeometry(0.55, 1.4, 12), k.mat("#d9a05b"), [0, ride + 4.2, -1.5], [Math.PI, 0, 0]));
    body.add(k.mesh(new THREE.SphereGeometry(0.7, 14, 10), k.mat("#fff0f5"), [0, ride + 5.15, -1.5]));
    body.add(k.mesh(new THREE.SphereGeometry(0.5, 14, 10), k.mat("#ff8fb8"), [0, ride + 5.75, -1.5]));
    for (let i = 0; i < 5; i++) body.add(k.mesh(k.B(4.15, 0.25, 0.6), k.mat(i % 2 ? "#ffffff" : "#ff8fb8"), [0, ride + 3.85, -3.6 + i * 1.3]));
  } else {
    // police and taxi share a saloon cabin
    body.add(k.mesh(k.B(3.8, 1.2, 3.6), paint, [0, ride + 1.6, -0.5]));
    body.add(k.mesh(k.B(3.6, 0.9, 0.1), glass, [0, ride + 1.65, 1.32]));
    body.add(k.mesh(k.B(3.6, 0.8, 0.1), glass, [0, ride + 1.65, -2.32]));
    for (const s of [-1, 1]) body.add(k.mesh(k.B(0.1, 0.8, 3.0), glass, [s * 1.91, ride + 1.7, -0.5]));
    if (look.id === "police") {
      for (const s of [-1, 1]) body.add(k.mesh(k.B(0.06, 0.7, 7.6), k.mat("#ffffff"), [s * 2.11, ride + 0.6, 0]));
      body.add(k.mesh(k.B(2.2, 0.3, 0.6), black, [0, ride + 2.35, -0.5]));
      const red = k.mesh(k.B(0.9, 0.35, 0.55), k.mat("#ff2020", { glow: "#ff0000", gi: 1.4 }), [-0.55, ride + 2.6, -0.5]);
      const blue = k.mesh(k.B(0.9, 0.35, 0.55), k.mat("#2050ff", { glow: "#0030ff", gi: 1.4 }), [0.55, ride + 2.6, -0.5]);
      body.add(red, blue);
      root.userData.siren = [red, blue];
    } else {
      body.add(k.mesh(k.B(1.6, 0.5, 0.7), k.mat("#ffffff", { glow: "#ffe680", gi: 0.5 }), [0, ride + 2.45, -0.5]));
      for (let i = 0; i < 8; i++) for (const s of [-1, 1]) {
        body.add(k.mesh(k.B(0.06, 0.22, 0.45), k.mat(i % 2 ? "#111111" : "#ffffff"), [s * 2.11, ride + 0.9, -3.2 + i * 0.9]));
      }
    }
  }
  // wheels: a tyre, a chrome rim and five spokes so the spin is visible
  const wheels = [];
  for (const [x, z, front] of [[-2.05, 2.7, true], [2.05, 2.7, true], [-2.05, -2.7, false], [2.05, -2.7, false]]) {
    const steer = new THREE.Group();
    steer.position.set(x, wheelR, z);
    const spin = new THREE.Group();
    spin.add(k.mesh(new THREE.CylinderGeometry(wheelR, wheelR, 0.6, 20), tyre, null, [0, 0, Math.PI / 2]));
    spin.add(k.mesh(new THREE.CylinderGeometry(wheelR * 0.6, wheelR * 0.6, 0.64, 14), rim, null, [0, 0, Math.PI / 2]));
    for (let i = 0; i < 5; i++) {
      const sp = k.mesh(k.B(0.66, wheelR * 1.1, 0.12), rim, null, [(i / 5) * Math.PI * 2, 0, 0]);
      spin.add(sp);
    }
    steer.add(spin);
    root.add(steer);
    wheels.push({ steer, spin, front });
  }
  let t = 0;
  function animate(s, dt) {
    t += dt;
    const v = s.speed || 0;
    for (const w of wheels) {
      w.spin.rotation.x += (v / wheelR) * dt;
      if (w.front) w.steer.rotation.y = Math.max(-0.5, Math.min(0.5, s.steer || 0));
    }
    body.rotation.z = Math.max(-0.08, Math.min(0.08, -(s.steer || 0) * Math.min(1, Math.abs(v) / 30) * 0.12));
    body.position.y = Math.sin(t * 18) * 0.02 * Math.min(1, Math.abs(v) / 20);
    const siren = root.userData.siren;
    if (siren) {
      const on = Math.floor(t * 4) % 2 === 0;
      siren[0].visible = on;
      siren[1].visible = !on;
    }
  }
  return { root, animate, dispose: k.dispose, look: look.id };
}

// ---- held items and props ------------------------------------------------------------
// ITEM_TYPES ids are stored in saves and share codes: APPEND-ONLY.
export const ITEM_TYPES = Object.freeze([
  { id: "ball", label: "Bouncy Ball", icon: "⚽", help: "Throw it, kick it, ram it with a car" },
  { id: "balloon", label: "Balloon", icon: "🎈", help: "Hold it to float; sharp things and fire pop it" },
  { id: "torch", label: "Torch", icon: "🔥", help: "Sets crates alight; water puts it out" },
  { id: "bucket", label: "Water Bucket", icon: "🪣", help: "Splash: puts out fires and torches" },
  { id: "sword", label: "Sword", icon: "🗡️", help: "Breaks crates, pops balloons, knocks balls" },
  { id: "crate", label: "Wooden Crate", icon: "📦", help: "Drops a crate: push it, burn it, smash it" },
]);

export function buildItem(THREE, type) {
  const k = kit(THREE);
  const root = new THREE.Group();
  root.name = "OofToolboxItem";
  let flame = null;
  let water = null;
  if (type === "ball") {
    root.add(k.mesh(new THREE.SphereGeometry(0.7, 20, 14), k.mat("#ffffff", { rough: 0.45 })));
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const b = i % 2 ? 0.5 : -0.5;
      const patch = k.mesh(new THREE.CircleGeometry(0.22, 5), k.mat("#151515"),
        [Math.cos(a) * Math.cos(b) * 0.705, Math.sin(b) * 0.705, Math.sin(a) * Math.cos(b) * 0.705]);
      patch.lookAt(patch.position.x * 2, patch.position.y * 2, patch.position.z * 2);
      root.add(patch);
    }
    root.add(k.mesh(new THREE.CircleGeometry(0.22, 5), k.mat("#151515"), [0, 0.705, 0], [-Math.PI / 2, 0, 0]));
    root.add(k.mesh(new THREE.CircleGeometry(0.22, 5), k.mat("#151515"), [0, -0.705, 0], [Math.PI / 2, 0, 0]));
  } else if (type === "balloon") {
    const color = ["#d94436", "#3d8bff", "#f5c542", "#3ddc84", "#ff36c8"][Math.floor(Math.random() * 5)];
    root.add(k.mesh(new THREE.SphereGeometry(0.9, 18, 14), k.mat(color, { rough: 0.25, metal: 0.1 }), [0, 3.4, 0], null, [1, 1.18, 1]));
    root.add(k.mesh(new THREE.SphereGeometry(0.22, 10, 8), k.mat("#ffffff", { opacity: 0.5 }), [-0.32, 3.75, 0.55]));
    root.add(k.mesh(new THREE.ConeGeometry(0.16, 0.25, 8), k.mat(color), [0, 2.3, 0], [Math.PI, 0, 0]));
    root.add(k.mesh(new THREE.CylinderGeometry(0.02, 0.02, 2.3, 4), k.mat("#e8ecf4"), [0, 1.1, 0]));
  } else if (type === "torch") {
    root.add(k.mesh(new THREE.CylinderGeometry(0.1, 0.13, 1.6, 8), k.mat("#6b4423"), [0, 0.2, 0]));
    root.add(k.mesh(new THREE.CylinderGeometry(0.2, 0.15, 0.35, 8), k.mat("#3a3a3a", { metal: 0.6 }), [0, 1.05, 0]));
    flame = buildFire(THREE, 0.55);
    flame.root.position.y = 1.25;
    root.add(flame.root);
  } else if (type === "bucket") {
    root.add(k.mesh(new THREE.CylinderGeometry(0.5, 0.38, 0.8, 16, 1, true), k.mat("#8f969c", { metal: 0.6, rough: 0.35 })));
    root.add(k.mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.05, 16), k.mat("#8f969c", { metal: 0.6 }), [0, -0.4, 0]));
    water = k.mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.05, 16), k.mat("#3d9bff", { opacity: 0.8, rough: 0.05 }), [0, 0.25, 0]);
    root.add(water);
    root.add(k.mesh(new THREE.TorusGeometry(0.5, 0.03, 6, 16, Math.PI), k.mat("#5d6670", { metal: 0.6 }), [0, 0.4, 0]));
  } else if (type === "sword") {
    root.add(k.mesh(k.B(0.16, 2.6, 0.05), k.mat("#dfe6ee", { metal: 0.9, rough: 0.15 }), [0, 1.75, 0]));
    root.add(k.mesh(new THREE.ConeGeometry(0.115, 0.3, 4), k.mat("#dfe6ee", { metal: 0.9, rough: 0.15 }), [0, 3.2, 0], [0, Math.PI / 4, 0], [1, 1, 0.3]));
    root.add(k.mesh(k.B(0.9, 0.14, 0.2), k.mat("#c9a227", { metal: 0.8, rough: 0.3 }), [0, 0.42, 0]));
    root.add(k.mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.7, 8), k.mat("#5a2a1a"), [0, 0, 0]));
    root.add(k.mesh(new THREE.SphereGeometry(0.11, 10, 8), k.mat("#c9a227", { metal: 0.8 }), [0, -0.38, 0]));
  } else {
    // crate: a plank box with darker edge battens and a cross brace
    const wood = k.mat("#b5824a", { rough: 0.85 });
    const dark = k.mat("#7a5230", { rough: 0.9 });
    root.add(k.mesh(k.B(2, 2, 2), wood));
    for (const [x, y, z, sx, sy, sz] of [
      [0, 0.95, 0.95, 2.05, 0.18, 0.18], [0, -0.95, 0.95, 2.05, 0.18, 0.18], [0, 0.95, -0.95, 2.05, 0.18, 0.18], [0, -0.95, -0.95, 2.05, 0.18, 0.18],
      [0.95, 0, 0.95, 0.18, 2.05, 0.18], [-0.95, 0, 0.95, 0.18, 2.05, 0.18], [0.95, 0, -0.95, 0.18, 2.05, 0.18], [-0.95, 0, -0.95, 0.18, 2.05, 0.18],
      [0.95, 0.95, 0, 0.18, 0.18, 2.05], [-0.95, 0.95, 0, 0.18, 0.18, 2.05], [0.95, -0.95, 0, 0.18, 0.18, 2.05], [-0.95, -0.95, 0, 0.18, 0.18, 2.05],
    ]) root.add(k.mesh(k.B(sx, sy, sz), dark, [x, y, z]));
    for (const z of [1.01, -1.01]) root.add(k.mesh(k.B(0.16, 2.5, 0.06), dark, [0, 0, z], [0, 0, Math.PI / 4]));
  }
  let t = 0;
  function animate(dt, s = {}) {
    t += dt;
    if (flame) {
      flame.root.visible = s.lit !== false;
      flame.animate(dt);
    }
    if (water) water.visible = s.full !== false;
  }
  return { root, animate, dispose() { if (flame) flame.dispose(); k.dispose(); } };
}

// buildFire(THREE, size) — layered flickering flame cones and rising embers, additive.
export function buildFire(THREE, size) {
  const root = new THREE.Group();
  root.name = "OofFire";
  const geos = [];
  const mats = [];
  const layer = (color, r, h, y) => {
    const g = new THREE.ConeGeometry(r * size, h * size, 10, 1, true);
    const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    geos.push(g); mats.push(m);
    const o = new THREE.Mesh(g, m);
    o.position.y = y * size;
    root.add(o);
    return o;
  };
  const cones = [layer("#ff3a00", 0.55, 1.5, 0.7), layer("#ff8c1a", 0.42, 1.2, 0.6), layer("#ffe14d", 0.26, 0.8, 0.45)];
  const emberG = new THREE.SphereGeometry(0.06 * size + 0.03, 6, 4);
  const emberM = new THREE.MeshBasicMaterial({ color: "#ffb347", transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  geos.push(emberG); mats.push(emberM);
  const embers = [];
  for (let i = 0; i < 6; i++) {
    const e = new THREE.Mesh(emberG, emberM);
    e.userData.p = Math.random();
    root.add(e);
    embers.push(e);
  }
  let t = Math.random() * 10;
  function animate(dt) {
    t += dt;
    cones.forEach((c, i) => {
      const f = 1 + Math.sin(t * (11 + i * 3) + i) * 0.12 + Math.sin(t * 23 + i * 2) * 0.06;
      c.scale.set(1 + Math.sin(t * 9 + i) * 0.08, f, 1 + Math.cos(t * 8 + i) * 0.08);
      c.rotation.y = t * (1 + i * 0.6);
    });
    for (const e of embers) {
      e.userData.p = (e.userData.p + dt * 0.9) % 1;
      const p = e.userData.p;
      e.position.set(Math.sin(p * 13 + e.id) * 0.3 * size, p * 2.2 * size, Math.cos(p * 11 + e.id) * 0.3 * size);
      e.scale.setScalar(1 - p);
    }
  }
  return { root, animate, dispose() { for (const g of geos) g.dispose(); for (const m of mats) m.dispose(); } };
}
