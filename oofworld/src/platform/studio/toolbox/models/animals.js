// src/platform/studio/toolbox/models/animals.js — the four animal morphs: a tabby cat, a
// beagle-style dog, a scarlet macaw and an alligator. Each is a jointed THREE model with
// its own gait, idle and attack animation, built from primitive geometry (ARCHITECTURE §2:
// everything procedural). THREE arrives as an argument, so this file imports nothing.
//
// buildAnimal(THREE, species) -> { root, species, animate(state, dt), dispose() }
//   root     a Group: feet on y = 0, facing +Z (the way an OofRig root faces, so it can be
//            parented straight under one)
//   state    { speed: studs/s over the ground, air: bool, attack: 0..1 progress or -1,
//              talk: 0..1 (parrot beak), flap: bool (parrot flying) }
//
// Proportions: the cat stands ~3 studs at the ears, the dog ~3.6, the parrot ~3.4, and the
// alligator is 9.5 long and ~1.6 high — a capsule player is 5 tall and 2 wide, so every
// morph reads at a sensible size next to a real avatar.

const TAU = Math.PI * 2;

function kit(THREE) {
  const mats = new Map();
  const geos = [];
  const mat = (color, o = {}) => {
    const key = color + JSON.stringify(o);
    if (!mats.has(key)) {
      mats.set(key, new THREE.MeshStandardMaterial({
        color, roughness: o.rough != null ? o.rough : 0.75, metalness: o.metal || 0,
        emissive: o.glow || "#000000", emissiveIntensity: o.glow ? 0.6 : 0,
        flatShading: !!o.flat,
      }));
    }
    return mats.get(key);
  };
  const geo = (g) => { geos.push(g); return g; };
  const mesh = (g, m, pos, rot, scl) => {
    const o = new THREE.Mesh(geo(g), m);
    if (pos) o.position.set(pos[0], pos[1], pos[2]);
    if (rot) o.rotation.set(rot[0], rot[1], rot[2]);
    if (scl) o.scale.set(scl[0], scl[1], scl[2]);
    o.castShadow = true;
    return o;
  };
  const pivot = (parent, pos, name) => {
    const g = new THREE.Group();
    if (name) g.name = name;
    if (pos) g.position.set(pos[0], pos[1], pos[2]);
    parent.add(g);
    return g;
  };
  const sphere = (r, ws = 18, hs = 14) => new THREE.SphereGeometry(r, ws, hs);
  const capsule = (r, len, cs = 6, rs = 14) => new THREE.CapsuleGeometry(r, len, cs, rs);
  const cone = (r, h, s = 12) => new THREE.ConeGeometry(r, h, s);
  const cylinder = (rt, rb, h, s = 12) => new THREE.CylinderGeometry(rt, rb, h, s);
  const boxg = (x, y, z) => new THREE.BoxGeometry(x, y, z);
  const dispose = () => {
    for (const g of geos) g.dispose();
    for (const m of mats.values()) m.dispose();
  };
  return { mat, mesh, pivot, sphere, capsule, cone, cylinder, boxg, dispose };
}

// A leg of two segments: hip pivot -> thigh -> knee pivot -> shin -> paw.
function leg(k, parent, at, o) {
  const hip = k.pivot(parent, at);
  hip.add(k.mesh(k.capsule(o.r1, o.l1), o.m, [0, -o.l1 / 2 - o.r1 * 0.3, 0]));
  const knee = k.pivot(hip, [0, -o.l1 - o.r1 * 0.2, 0]);
  knee.add(k.mesh(k.capsule(o.r2, o.l2), o.m, [0, -o.l2 / 2 - o.r2 * 0.2, 0]));
  const paw = k.mesh(k.sphere(o.paw), o.pm || o.m, [0, -o.l2 - o.r2 * 0.4, o.paw * 0.35], null, [1, 0.62, 1.35]);
  knee.add(paw);
  return { hip, knee };
}

// A tail as a chain of segments; each link is a child of the last, so bending every joint a
// little curls the whole tail.
function tail(k, parent, at, o) {
  const links = [];
  let p = k.pivot(parent, at);
  p.rotation.x = o.lift || 0;
  for (let i = 0; i < o.n; i++) {
    const r = o.r * (1 - (i / o.n) * (o.taper || 0.5));
    const seg = k.mesh(k.capsule(r, o.len), i === o.n - 1 && o.tipM ? o.tipM : o.m, [0, 0, -o.len / 2], [Math.PI / 2, 0, 0]);
    p.add(seg);
    links.push(p);
    p = k.pivot(p, [0, 0, -o.len]);
  }
  return links;
}

// ===================================================================================
// cat — a ginger tabby: striped back, white muzzle and chest, green slit eyes
// ===================================================================================
function buildCat(THREE) {
  const k = kit(THREE);
  const fur = k.mat("#e08a3c");
  const dark = k.mat("#a8551f");
  const cream = k.mat("#fbeedd");
  const pink = k.mat("#f29bb0");
  const eye = k.mat("#7ee06a", { glow: "#2f6f20", rough: 0.2 });
  const black = k.mat("#111111", { rough: 0.3 });
  const root = new THREE.Group();
  root.name = "OofMorphCat";
  const body = k.pivot(root, [0, 1.4, 0]);
  body.add(k.mesh(k.capsule(0.72, 2.1), fur, [0, 0, 0], [Math.PI / 2, 0, 0], [1, 1, 0.92]));
  body.add(k.mesh(k.sphere(0.66), cream, [0, -0.28, 0.75], null, [0.9, 0.8, 1.1]));
  for (let i = 0; i < 5; i++) {
    body.add(k.mesh(k.boxg(1.0, 0.08, 0.16), dark, [0, 0.66, -0.9 + i * 0.42], [0.08 * (i - 2), 0, 0], [1, 1, 1]));
  }
  const neck = k.pivot(body, [0, 0.45, 1.25]);
  const head = k.pivot(neck, [0, 0.42, 0.28]);
  head.add(k.mesh(k.sphere(0.74), fur, null, null, [1.08, 0.92, 0.95]));
  head.add(k.mesh(k.sphere(0.36), cream, [0, -0.2, 0.55], null, [1.25, 0.85, 0.9]));
  head.add(k.mesh(k.sphere(0.1), pink, [0, -0.05, 0.86], null, [1.2, 0.8, 0.8]));
  for (const s of [-1, 1]) {
    const earP = k.pivot(head, [s * 0.42, 0.55, -0.05]);
    earP.rotation.z = -s * 0.25;
    earP.add(k.mesh(k.cone(0.28, 0.62, 4), fur, [0, 0.25, 0], [0, Math.PI / 4, 0]));
    earP.add(k.mesh(k.cone(0.17, 0.42, 4), pink, [0, 0.2, 0.06], [0, Math.PI / 4, 0]));
    head.add(k.mesh(k.sphere(0.17), eye, [s * 0.3, 0.12, 0.62], null, [1, 1.1, 0.7]));
    head.add(k.mesh(k.sphere(0.12), black, [s * 0.3, 0.12, 0.71], null, [0.28, 1.05, 0.5]));
    for (let w = 0; w < 3; w++) {
      head.add(k.mesh(k.cylinder(0.012, 0.012, 0.9, 4), cream, [s * 0.55, -0.2 + (w - 1) * 0.07, 0.68],
        [0, 0, s * (Math.PI / 2 + (w - 1) * 0.15)]));
    }
    for (let st = 0; st < 3; st++) {
      head.add(k.mesh(k.boxg(0.06, 0.05, 0.3), dark, [s * (0.12 + st * 0.1), 0.62 - st * 0.04, 0.2], [0.4, 0, 0]));
    }
  }
  const legs = {};
  const lo = { r1: 0.2, l1: 0.55, r2: 0.16, l2: 0.5, paw: 0.2, m: fur, pm: cream };
  legs.fl = leg(k, body, [-0.38, -0.1, 0.95], lo);
  legs.fr = leg(k, body, [0.38, -0.1, 0.95], lo);
  legs.bl = leg(k, body, [-0.4, -0.05, -0.9], { ...lo, r1: 0.26 });
  legs.br = leg(k, body, [0.4, -0.05, -0.9], { ...lo, r1: 0.26 });
  const tailLinks = tail(k, body, [0, 0.25, -1.4], { n: 7, r: 0.14, len: 0.32, m: fur, tipM: dark, lift: 0.9, taper: 0.3 });
  let t = 0;
  function animate(s, dt) {
    t += dt;
    const sp = Math.min(1.6, (s.speed || 0) / 14);
    const f = 2.2 + sp * 5.5;
    const ph = t * f;
    const swing = 0.65 * Math.min(1, sp * 1.4);
    const legPose = (L, a, lift) => { L.hip.rotation.x = a; L.knee.rotation.x = Math.max(0, lift); };
    if (s.air) {
      legPose(legs.fl, -0.9, 0.6); legPose(legs.fr, -0.9, 0.6);
      legPose(legs.bl, 0.9, 0.2); legPose(legs.br, 0.9, 0.2);
    } else {
      legPose(legs.fl, Math.sin(ph) * swing, Math.sin(ph + 1.2) * swing * 0.8);
      legPose(legs.br, Math.sin(ph) * swing, Math.sin(ph + 1.2) * swing * 0.6);
      legPose(legs.fr, Math.sin(ph + Math.PI) * swing, Math.sin(ph + Math.PI + 1.2) * swing * 0.8);
      legPose(legs.bl, Math.sin(ph + Math.PI) * swing, Math.sin(ph + Math.PI + 1.2) * swing * 0.6);
    }
    body.position.y = 1.4 + Math.abs(Math.sin(ph)) * 0.08 * sp + Math.sin(t * 2) * 0.015;
    body.rotation.x = 0;
    neck.rotation.x = Math.sin(ph * 2) * 0.05 * sp;
    tailLinks.forEach((L, i) => {
      L.rotation.y = Math.sin(t * (1.6 + sp * 3) - i * 0.6) * (0.18 + 0.05 * i);
      if (i > 0) L.rotation.x = 0.12 + Math.sin(t * 1.3 - i) * 0.03;
    });
    head.rotation.y = Math.sin(t * 0.7) * 0.15 * (1 - sp);
    if (s.attack >= 0) {
      // the scratch: up on the hind legs, a wide swipe of the right forepaw, back down
      const a = s.attack;
      const rise = Math.sin(Math.min(1, a / 0.35) * Math.PI / 2) * (a < 0.75 ? 1 : 1 - (a - 0.75) / 0.25);
      body.rotation.x = -0.55 * rise;
      body.position.y += 0.5 * rise;
      const swipe = a < 0.3 ? -2.2 * (a / 0.3) : a < 0.55 ? -2.2 + 3.4 * ((a - 0.3) / 0.25) : 1.2 * (1 - (a - 0.55) / 0.45);
      legs.fr.hip.rotation.x = swipe;
      legs.fr.hip.rotation.z = -0.5 * rise;
      legs.fl.hip.rotation.x = -1.2 * rise;
      head.rotation.x = 0.3 * rise;
    } else {
      legs.fr.hip.rotation.z = 0;
      head.rotation.x = 0;
    }
  }
  return { root, species: "cat", animate, dispose: k.dispose, mouthAt: [0, 2.3, 2.3] };
}

// ===================================================================================
// dog — a tricolour hound: floppy ears, a jaw that opens, a collar with a tag
// ===================================================================================
function buildDog(THREE) {
  const k = kit(THREE);
  const tan = k.mat("#c98a4b");
  const white = k.mat("#f6f1e8");
  const black = k.mat("#2a221c");
  const nose = k.mat("#151515", { rough: 0.25 });
  const red = k.mat("#d6302a");
  const gold = k.mat("#f2c230", { metal: 0.6, rough: 0.35 });
  const eyeM = k.mat("#3b2412", { rough: 0.15 });
  const tongue = k.mat("#e86f86");
  const tooth = k.mat("#ffffff", { rough: 0.3 });
  const root = new THREE.Group();
  root.name = "OofMorphDog";
  const body = k.pivot(root, [0, 1.98, 0]);
  body.add(k.mesh(k.capsule(0.86, 2.3), tan, null, [Math.PI / 2, 0, 0], [1, 1, 0.95]));
  body.add(k.mesh(k.capsule(0.7, 1.6), black, [0, 0.42, -0.25], [Math.PI / 2, 0, 0], [1.05, 1, 0.62]));
  body.add(k.mesh(k.sphere(0.72), white, [0, -0.25, 1.0], null, [0.95, 0.9, 0.9]));
  const neck = k.pivot(body, [0, 0.5, 1.35]);
  neck.add(k.mesh(k.capsule(0.5, 0.5), tan, [0, 0.3, 0.1], [0.5, 0, 0]));
  neck.add(k.mesh(new THREE.TorusGeometry(0.55, 0.09, 8, 20), red, [0, 0.2, 0.05], [Math.PI / 2 - 0.4, 0, 0]));
  neck.add(k.mesh(k.cylinder(0.14, 0.14, 0.04, 12), gold, [0, -0.25, 0.55], [Math.PI / 2 - 0.4, 0, 0]));
  const head = k.pivot(neck, [0, 0.8, 0.35]);
  head.add(k.mesh(k.sphere(0.7), tan, null, null, [1, 0.95, 1.05]));
  head.add(k.mesh(k.boxg(0.18, 0.5, 0.7), white, [0, 0.25, 0.45], [0.35, 0, 0]));
  // the snout: upper half fixed to the head, lower jaw on its own hinge
  head.add(k.mesh(k.capsule(0.34, 0.5), white, [0, -0.08, 0.78], [Math.PI / 2, 0, 0], [1.05, 1, 0.8]));
  head.add(k.mesh(k.sphere(0.17), nose, [0, 0.03, 1.33], null, [1.2, 0.85, 0.9]));
  const jaw = k.pivot(head, [0, -0.3, 0.5]);
  jaw.add(k.mesh(k.capsule(0.24, 0.45), white, [0, -0.05, 0.38], [Math.PI / 2, 0, 0], [1, 1, 0.6]));
  jaw.add(k.mesh(k.boxg(0.24, 0.05, 0.45), tongue, [0, 0.07, 0.36]));
  for (const s of [-1, 1]) {
    jaw.add(k.mesh(k.cone(0.045, 0.14, 6), tooth, [s * 0.16, 0.12, 0.72]));
    head.add(k.mesh(k.cone(0.05, 0.16, 6), tooth, [s * 0.18, -0.3, 1.12], [Math.PI, 0, 0]));
    head.add(k.mesh(k.sphere(0.12), eyeM, [s * 0.3, 0.2, 0.55]));
    head.add(k.mesh(k.sphere(0.04), white, [s * 0.27, 0.25, 0.65]));
    const ear = k.pivot(head, [s * 0.62, 0.3, -0.05]);
    ear.add(k.mesh(k.capsule(0.22, 0.75), black, [s * 0.05, -0.5, 0], [0, 0, s * 0.15], [0.55, 1, 1.15]));
    head.userData["ear" + s] = ear;
  }
  const legs = {};
  const lo = { r1: 0.27, l1: 0.72, r2: 0.2, l2: 0.6, paw: 0.24, m: tan, pm: white };
  legs.fl = leg(k, body, [-0.48, -0.35, 1.0], lo);
  legs.fr = leg(k, body, [0.48, -0.35, 1.0], lo);
  legs.bl = leg(k, body, [-0.5, -0.3, -1.0], { ...lo, r1: 0.33 });
  legs.br = leg(k, body, [0.5, -0.3, -1.0], { ...lo, r1: 0.33 });
  const tailLinks = tail(k, body, [0, 0.45, -1.55], { n: 5, r: 0.13, len: 0.3, m: tan, tipM: white, lift: 0.7, taper: 0.4 });
  let t = 0;
  function animate(s, dt) {
    t += dt;
    const sp = Math.min(1.6, (s.speed || 0) / 16);
    const f = 2 + sp * 6;
    const ph = t * f;
    const swing = 0.7 * Math.min(1, sp * 1.4);
    const pose = (L, a, lift) => { L.hip.rotation.x = a; L.knee.rotation.x = Math.max(0, lift); };
    if (s.air) {
      pose(legs.fl, -1, 0.7); pose(legs.fr, -1, 0.7); pose(legs.bl, 1, 0.3); pose(legs.br, 1, 0.3);
    } else {
      // a trot: diagonal pairs move together
      pose(legs.fl, Math.sin(ph) * swing, Math.sin(ph + 1.2) * swing);
      pose(legs.br, Math.sin(ph) * swing, Math.sin(ph + 1.2) * swing * 0.6);
      pose(legs.fr, Math.sin(ph + Math.PI) * swing, Math.sin(ph + Math.PI + 1.2) * swing);
      pose(legs.bl, Math.sin(ph + Math.PI) * swing, Math.sin(ph + Math.PI + 1.2) * swing * 0.6);
    }
    body.position.y = 1.98 + Math.abs(Math.sin(ph)) * 0.1 * sp + Math.sin(t * 3) * 0.02;
    body.rotation.x = 0;
    // tail wags faster when the dog is happy (moving), lazily when it is not
    tailLinks.forEach((L, i) => { L.rotation.y = Math.sin(t * (6 + sp * 6) - i * 0.5) * (0.25 + 0.06 * i); });
    for (const sgn of [-1, 1]) {
      const ear = head.userData["ear" + sgn];
      if (ear) ear.rotation.x = Math.sin(ph * 2 + sgn) * 0.18 * sp - (s.air ? 0.6 : 0);
    }
    head.rotation.x = Math.sin(ph * 2) * 0.05 * sp;
    jaw.rotation.x = 0.12 + Math.max(0, Math.sin(t * 7)) * 0.08 * (1 - sp); // panting
    if (s.attack >= 0) {
      // the bite: crouch, lunge the head forward with the jaw wide, snap shut, recover
      const a = s.attack;
      const lunge = a < 0.4 ? a / 0.4 : a < 0.6 ? 1 : 1 - (a - 0.6) / 0.4;
      neck.rotation.x = 0.55 * lunge;
      neck.position.z = 1.35 + 0.35 * lunge;
      body.rotation.x = 0.12 * lunge;
      jaw.rotation.x = a < 0.42 ? 0.9 * (a / 0.42) : a < 0.5 ? 0.9 * (1 - (a - 0.42) / 0.08) : 0.05;
    } else {
      neck.rotation.x = 0;
      neck.position.z = 1.35;
    }
  }
  return { root, species: "dog", animate, dispose: k.dispose, mouthAt: [0, 2.8, 3.2] };
}

// ===================================================================================
// parrot — a scarlet macaw: red body, yellow and blue wings, long tail, hooked beak
// ===================================================================================
function buildParrot(THREE) {
  const k = kit(THREE);
  const red = k.mat("#e0261f");
  const yellow = k.mat("#ffcc1a");
  const blue = k.mat("#1f5fd6");
  const green = k.mat("#2aa04a");
  const face = k.mat("#fbf6ee");
  const beakTop = k.mat("#f2efe6", { rough: 0.35 });
  const beakLow = k.mat("#2a2a2a", { rough: 0.35 });
  const eyeM = k.mat("#ffd23f", { rough: 0.15 });
  const pupil = k.mat("#0d0d0d");
  const legM = k.mat("#5b5b66");
  const root = new THREE.Group();
  root.name = "OofMorphParrot";
  const body = k.pivot(root, [0, 1.75, 0]);
  body.rotation.x = 0.2;
  body.add(k.mesh(k.sphere(0.8), red, null, null, [0.92, 1.25, 0.9]));
  body.add(k.mesh(k.sphere(0.55), red, [0, -0.25, 0.3], null, [1, 1.1, 0.9]));
  const head = k.pivot(body, [0, 1.15, 0.2]);
  head.add(k.mesh(k.sphere(0.56), red));
  for (const s of [-1, 1]) {
    head.add(k.mesh(k.sphere(0.26), face, [s * 0.33, 0.02, 0.3], null, [0.5, 1, 1.1]));
    head.add(k.mesh(k.sphere(0.11), eyeM, [s * 0.4, 0.08, 0.32]));
    head.add(k.mesh(k.sphere(0.06), pupil, [s * 0.46, 0.08, 0.35]));
  }
  // the hooked upper beak (a cone bent down) and a lower beak on a hinge for talking
  const beak = k.pivot(head, [0, -0.05, 0.42]);
  beak.add(k.mesh(k.cone(0.2, 0.55, 12), beakTop, [0, -0.05, 0.18], [Math.PI / 2 + 0.75, 0, 0], [1, 1, 0.9]));
  const lower = k.pivot(head, [0, -0.2, 0.42]);
  lower.add(k.mesh(k.cone(0.14, 0.3, 10), beakLow, [0, -0.02, 0.1], [Math.PI / 2 - 0.3, 0, 0]));
  for (let i = 0; i < 3; i++) {
    head.add(k.mesh(k.cone(0.07, 0.4, 6), red, [0, 0.5, -0.1 - i * 0.12], [-0.7 - i * 0.2, 0, 0]));
  }
  const wings = [];
  for (const s of [-1, 1]) {
    const w = k.pivot(body, [s * 0.68, 0.45, -0.05]);
    w.add(k.mesh(k.sphere(0.5), red, [s * 0.12, -0.25, -0.05], null, [0.45, 1, 0.9]));
    w.add(k.mesh(k.sphere(0.5), yellow, [s * 0.16, -0.65, -0.15], null, [0.35, 0.9, 0.85]));
    for (let f = 0; f < 4; f++) {
      w.add(k.mesh(k.boxg(0.08, 1.0 - f * 0.08, 0.26), f < 2 ? blue : green,
        [s * 0.2, -1.0 - f * 0.05, -0.18 - f * 0.16], [0.18 + f * 0.08, 0, s * 0.05]));
    }
    wings.push({ w, s });
  }
  const tailP = k.pivot(body, [0, -0.85, -0.45]);
  tailP.rotation.x = 0.35;
  [["#1f5fd6", 0, 2.1], ["#e0261f", -0.13, 1.8], ["#e0261f", 0.13, 1.8], ["#1f5fd6", -0.24, 1.5], ["#1f5fd6", 0.24, 1.5]].forEach(([c, x, len]) => {
    tailP.add(k.mesh(k.boxg(0.15, len, 0.06), k.mat(c), [x, -len / 2, -0.05], [0, 0, x * 0.4]));
  });
  const feet = [];
  for (const s of [-1, 1]) {
    const lp = k.pivot(root, [s * 0.28, 0.85, 0.05]);
    lp.add(k.mesh(k.cylinder(0.07, 0.07, 0.75, 6), legM, [0, -0.38, 0]));
    for (const toe of [-0.5, 0.5, Math.PI - 0.4, Math.PI + 0.4]) {
      lp.add(k.mesh(k.capsule(0.05, 0.22), legM, [Math.sin(toe) * 0.14, -0.78, Math.cos(toe) * 0.14], [Math.PI / 2, toe, 0]));
    }
    feet.push(lp);
  }
  let t = 0;
  function animate(s, dt) {
    t += dt;
    const sp = Math.min(1.6, (s.speed || 0) / 14);
    const flying = !!s.air || !!s.flap;
    const flapF = flying ? 11 : 0;
    for (const { w, s: sg } of wings) {
      if (flying) {
        const a = Math.sin(t * flapF);
        w.rotation.z = sg * (1.1 + a * 0.9);
        w.rotation.x = 0.2;
      } else {
        w.rotation.z = sg * (0.06 + Math.sin(t * 1.5) * 0.02);
        w.rotation.x = 0;
      }
    }
    // a waddle on the ground: hop the feet alternately and rock the body
    feet[0].rotation.x = flying ? 0.8 : Math.sin(t * (3 + sp * 9)) * 0.45 * sp;
    feet[1].rotation.x = flying ? 0.8 : Math.sin(t * (3 + sp * 9) + Math.PI) * 0.45 * sp;
    body.rotation.z = flying ? 0 : Math.sin(t * (3 + sp * 9)) * 0.08 * sp;
    body.rotation.x = flying ? 1.2 : 0.2;
    body.position.y = 1.75 + (flying ? Math.sin(t * flapF) * 0.08 : Math.abs(Math.sin(t * (3 + sp * 9))) * 0.06 * sp);
    tailP.rotation.x = flying ? 0.9 : 0.35 + Math.sin(t * 1.2) * 0.05;
    head.rotation.y = Math.sin(t * 0.9) * 0.35 * (1 - sp);
    head.rotation.z = Math.sin(t * 0.55) * 0.18 * (1 - sp);
    head.rotation.x = flying ? -1.0 : 0;
    const talk = Math.max(0, Math.min(1, s.talk || 0));
    lower.rotation.x = talk > 0 ? Math.abs(Math.sin(t * 16)) * 0.45 * talk : 0;
    if (s.attack >= 0) {
      const a = s.attack;
      head.rotation.x = Math.sin(a * Math.PI) * 0.8;
      lower.rotation.x = Math.sin(a * Math.PI * 3) * 0.5;
      for (const { w, s: sg } of wings) w.rotation.z = sg * (0.6 + Math.sin(a * Math.PI * 6) * 0.6);
    }
  }
  return { root, species: "parrot", animate, dispose: k.dispose, mouthAt: [0, 3.0, 0.9] };
}

// ===================================================================================
// alligator — long, low and armoured: two jaws of teeth, scutes down the back, a tail
// that swings the whole body in an S as it walks
// ===================================================================================
function buildAlligator(THREE) {
  const k = kit(THREE);
  const hide = k.mat("#3f5a2a", { rough: 0.9 });
  const scute = k.mat("#2c4020", { rough: 0.95, flat: true });
  const belly = k.mat("#cfc79a");
  const tooth = k.mat("#fbfbf2", { rough: 0.3 });
  const mouth = k.mat("#d87a7a");
  const eyeM = k.mat("#e8d21a", { glow: "#5a4a00", rough: 0.2 });
  const pupil = k.mat("#0d0d0d");
  const root = new THREE.Group();
  root.name = "OofMorphAlligator";
  const body = k.pivot(root, [0, 0.95, 0]);
  body.add(k.mesh(k.capsule(0.75, 3.0), hide, null, [Math.PI / 2, 0, 0], [1.25, 1, 0.72]));
  body.add(k.mesh(k.capsule(0.62, 2.8), belly, [0, -0.22, 0], [Math.PI / 2, 0, 0], [1.25, 1, 0.5]));
  for (let i = 0; i < 9; i++) {
    for (const x of [-0.32, 0.32]) {
      body.add(k.mesh(k.cone(0.13, 0.22, 4), scute, [x, 0.55, -1.7 + i * 0.42], null, [1, 1, 1.6]));
    }
  }
  const neck = k.pivot(body, [0, 0.05, 2.0]);
  neck.add(k.mesh(k.capsule(0.62, 0.5), hide, [0, 0, 0.2], [Math.PI / 2, 0, 0], [1.15, 1, 0.7]));
  const head = k.pivot(neck, [0, 0.05, 0.55]);
  head.add(k.mesh(k.boxg(1.2, 0.55, 0.9), hide, [0, 0.1, 0.25]));
  // upper jaw: a long tapered snout with a row of teeth along each side
  const upper = k.pivot(head, [0, 0.15, 0.6]);
  const snout = new THREE.CylinderGeometry(0.32, 0.6, 1.9, 10, 1);
  upper.add(k.mesh(snout, hide, [0, 0, 0.95], [Math.PI / 2, 0, 0], [1, 1, 0.42]));
  upper.add(k.mesh(k.sphere(0.12), scute, [-0.15, 0.13, 1.8]));
  upper.add(k.mesh(k.sphere(0.12), scute, [0.15, 0.13, 1.8]));
  const lower = k.pivot(head, [0, -0.08, 0.55]);
  lower.add(k.mesh(new THREE.CylinderGeometry(0.28, 0.55, 1.85, 10, 1), belly, [0, -0.06, 0.95], [Math.PI / 2, 0, 0], [1, 1, 0.3]));
  lower.add(k.mesh(k.boxg(0.7, 0.04, 1.5), mouth, [0, 0.04, 0.9]));
  for (let i = 0; i < 7; i++) {
    for (const s of [-1, 1]) {
      const z = 0.25 + i * 0.24;
      const half = 0.52 - i * 0.035;
      upper.add(k.mesh(k.cone(0.045, 0.18, 5), tooth, [s * half, -0.15, z], [Math.PI, 0, 0]));
      lower.add(k.mesh(k.cone(0.04, 0.15, 5), tooth, [s * (half - 0.04), 0.1, z + 0.08]));
    }
  }
  for (const s of [-1, 1]) {
    head.add(k.mesh(k.sphere(0.2), hide, [s * 0.34, 0.42, 0.15], null, [1, 0.8, 1.1]));
    head.add(k.mesh(k.sphere(0.13), eyeM, [s * 0.36, 0.5, 0.24]));
    head.add(k.mesh(k.sphere(0.1), pupil, [s * 0.36, 0.5, 0.31], null, [0.25, 1, 0.5]));
  }
  // four splayed, elbowed legs
  const legs = [];
  for (const [x, z, front] of [[-0.85, 1.25, true], [0.85, 1.25, true], [-0.85, -1.2, false], [0.85, -1.2, false]]) {
    const s = Math.sign(x);
    const hip = k.pivot(body, [x, -0.1, z]);
    hip.rotation.z = s * 1.15;
    hip.add(k.mesh(k.capsule(0.2, 0.45), hide, [0, -0.35, 0]));
    const knee = k.pivot(hip, [0, -0.62, 0]);
    knee.rotation.z = -s * 1.4;
    knee.add(k.mesh(k.capsule(0.16, 0.4), hide, [0, -0.3, 0]));
    const foot = k.mesh(k.sphere(0.22), hide, [0, -0.6, 0.12], null, [1.3, 0.45, 1.6]);
    knee.add(foot);
    legs.push({ hip, knee, s, front });
  }
  const tailLinks = tail(k, body, [0, 0.0, -1.95], { n: 8, r: 0.55, len: 0.6, m: hide, lift: 0.04, taper: 0.8 });
  tailLinks.forEach((L, i) => {
    for (const x of [-0.18, 0.18]) L.add(k.mesh(k.cone(0.1, 0.24, 4), scute, [x * (1 - i / 9), 0.42 * (1 - i / 10), -0.3], null, [1, 1, 1.5]));
  });
  let t = 0;
  function animate(s, dt) {
    t += dt;
    const sp = Math.min(2, (s.speed || 0) / 16);
    const f = 1.4 + sp * 5;
    const ph = t * f;
    const amp = 0.2 + 0.25 * Math.min(1, sp);
    // the S-wave: body yaws one way while the tail and head counter-swing
    body.rotation.y = Math.sin(ph) * 0.1 * Math.min(1, sp);
    neck.rotation.y = -Math.sin(ph) * 0.12 * Math.min(1, sp);
    tailLinks.forEach((L, i) => { L.rotation.y = Math.sin(ph - i * 0.55) * amp * 0.35 * (sp > 0.05 ? 1 : 0.4); });
    for (const L of legs) {
      const p = (L.front ? 0 : Math.PI) + (L.s > 0 ? Math.PI : 0);
      L.hip.rotation.x = Math.sin(ph + p) * 0.6 * Math.min(1, sp * 1.5);
      L.hip.rotation.y = Math.max(0, Math.cos(ph + p)) * 0.25 * Math.min(1, sp * 1.5) * L.s;
    }
    body.position.y = 0.95 + Math.sin(t * 1.7) * 0.012;
    upper.rotation.x = 0;
    lower.rotation.x = 0.03 + Math.max(0, Math.sin(t * 0.6)) * 0.03;
    if (s.attack >= 0) {
      // the death snap: a wide gape, a lunge, the jaws slam shut with a head shake
      const a = s.attack;
      const open = a < 0.35 ? a / 0.35 : a < 0.45 ? 1 - (a - 0.35) / 0.1 : 0;
      upper.rotation.x = -0.75 * open;
      lower.rotation.x = 0.45 * open;
      const lunge = a < 0.45 ? a / 0.45 : 1 - (a - 0.45) / 0.55;
      neck.position.z = 2.0 + 0.5 * lunge;
      head.rotation.z = a > 0.45 && a < 0.8 ? Math.sin((a - 0.45) * 60) * 0.25 : 0;
    } else {
      neck.position.z = 2.0;
      head.rotation.z = 0;
    }
  }
  return { root, species: "alligator", animate, dispose: k.dispose, mouthAt: [0, 1.0, 5.2] };
}

export const ANIMALS = Object.freeze({
  cat: { label: "Cat", icon: "🐱", build: buildCat, walk: 20, jump: 62, attack: "scratch", reach: 6, color: "#e08a3c" },
  dog: { label: "Dog", icon: "🐶", build: buildDog, walk: 24, jump: 52, attack: "bite", reach: 6.5, color: "#c98a4b" },
  parrot: { label: "Parrot", icon: "🦜", build: buildParrot, walk: 14, jump: 46, attack: "mimic", reach: 14, color: "#e0261f" },
  alligator: { label: "Alligator", icon: "🐊", build: buildAlligator, walk: 30, jump: 30, attack: "chomp", reach: 7.5, color: "#3f5a2a" },
});

export function buildAnimal(THREE, species) {
  const def = ANIMALS[species] || ANIMALS.cat;
  return def.build(THREE);
}

export { TAU };
