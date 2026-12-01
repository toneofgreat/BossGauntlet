// baby16.js - the toy bear, the hidden baby and the secret-ending set pieces of level 16 (LEVELS4.md B6).
// createBaby16(ctx) -> baby (shared key "baby16").
//   baby.bear     { group, carry(on) }                       a worn plush bear (one mesh, a sheen "felt" material)
//   baby.infant   { group, pose(name), giggle(), carry(on), alert(on) }   poses: lie | reach | giggle | sleep
//   baby.basket   { group }                                  the basket + blanket + the rattle on the floor + the turning mobile
//   baby.child    { group, pose(name) }                      Wobble at ~6: leaf-and-bark clothes, white tuft (walk | sit | laugh | carve)
//   baby.props    { group, staff, hat, cushion }             the staff being carved, the sewn hat, a small cushion (one mesh)
//   baby.montage  { start(onDone), skipTo(i), stop() }        the 6 shots of the tribe raising him (needs baby.scene)
//   baby.wizardSide { start(kind, hooks, onDone), say(), gesture(name), stop(), state() }  the playable wizard scenes
// Poseable pieces are ONE mesh each: every vertex carries a part id (aPart) and the vertex shader moves it by that
// part's matrix (uP[]), so a pose is a few matrices, not a skeleton. Bloodless and gentle everywhere: the baby is
// always safe, warm and smiling; it sleeps when soldiers are near.
import { createMerger, lumpify, textTexture } from "./kit3.js";
import { createPlatypus } from "./platypus.js";
import { createCushionField } from "./cushions.js";
import { getWizard, getDummy } from "./levels/common.js";

const PI = Math.PI, TAU = PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrap = (a) => { a = (a + PI) % TAU; if (a < 0) a += TAU; return a - PI; };

// the exact level 1 lines (game.js), the wizard's side
export const TUTORIAL_LINES = [
  "Ah, there you are, little platypus! I am Wizard Wobble.",
  "Welcome to the Cushion Fields. Soft as clouds, and they go on forever.",
  "I shall teach you to defend yourself. First, let us stretch those webbed feet!",
  "Go on, have a waddle! Feel how the cushions squish under your feet.",
  "Splendid waddling! Now JUMP. The cushions are wonderfully bouncy.",
  "Now, a secret! Platypuses carry venom spurs on their back ankles.",
  "Waddle up to that training dummy and give it an ANKLE STING. Three good ones!",
  "Marvellous! Now for real magic. Behold: WATER!",
  "Your bill can feel electricity, and send it too. But only through water.",
  "Stand in the stream and fire an ELECTRO PULSE. Each pulse zaps one dummy.",
];
export const LESSON_LINES = [
  "There is still hope. Listen closely, little one.",
  "Your tail is as hard as wood. SLAP!",
  "Pick it up. Carry it. Now throw!",
  "There is still hope. The platypus will survive.",
];

export function createBaby16(ctx) {
  const THREE = ctx.THREE, player = ctx.player, platypus = ctx.platypus, cinema = ctx.cinema, ui = ctx.ui;
  const audio = ctx.audio || {}, fx = ctx.fx || {}, music = ctx.music;
  const s16 = ctx.shared("sound16", () => null);
  const A = (name, a, b, c) => { const f = audio[name]; if (typeof f === "function") { try { return f.call(audio, a, b, c); } catch (e) { /* never fatal */ } } return undefined; };
  const S = (name, a, b) => { const f = s16 && s16[name]; if (typeof f === "function") { try { return f.call(s16, a, b); } catch (e) { /* never fatal */ } } return undefined; };
  const FX = (name, a, b, c, d, e, g) => { const f = fx[name]; if (typeof f === "function") { try { return f.call(fx, a, b, c, d, e, g); } catch (err) { /* never fatal */ } } return undefined; };
  const M = (name, a, b) => { const f = music && music[name]; if (typeof f === "function") { try { return f.call(music, a, b); } catch (e) { /* never fatal */ } } return undefined; };
  const F = (v) => { const a = ctx.camera.aspect || 1.78; if (a >= 1.3) return v; return Math.min(80, (2 * Math.atan((Math.tan((v * PI) / 360) * 1.3) / a) * 180) / PI); };

  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e4 = new THREE.Euler(), v4 = new THREE.Vector3(), s4 = new THREE.Vector3();
  const v1 = new THREE.Vector3();
  function put(mg, geo, x, y, z, rx, ry, rz, sx, sy, sz, col, part) {
    e4.set(rx || 0, ry || 0, rz || 0); q4.setFromEuler(e4); m4.compose(v4.set(x, y, z), q4, s4.set(sx, sy === undefined ? sx : sy, sz === undefined ? sx : sz));
    mg.add(geo, m4, col, part === undefined ? undefined : { aPart: part });
  }
  const sph = (r, w, h) => new THREE.SphereGeometry(r, w || 14, h || 10);

  // a material whose vertices move by their part's matrix (uP[aPart])
  function partMaterial(mat, n, key) {
    const mats = []; for (let i = 0; i < n; i++) mats.push(new THREE.Matrix4());
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uP = { value: mats };
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute float aPart; uniform mat4 uP[" + n + "];")
        .replace("#include <beginnormal_vertex>", "#include <beginnormal_vertex>\nmat4 pM = uP[int(aPart + 0.5)]; objectNormal = normalize(mat3(pM) * objectNormal);")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\ntransformed = (pM * vec4(transformed, 1.0)).xyz;");
    };
    mat.customProgramCacheKey = () => "baby16part" + key;
    return mats;
  }
  // matrix for a part: rotate (rx, ry, rz) about pivot (px, py, pz), then translate (tx, ty, tz), scale s
  function partAt(out, px, py, pz, rx, ry, rz, tx, ty, tz, s) {
    e4.set(rx || 0, ry || 0, rz || 0); q4.setFromEuler(e4);
    const k = s === undefined ? 1 : s;
    out.compose(v4.set(0, 0, 0), q4, s4.set(k, k, k));
    // T(pivot + t) * R * S * T(-pivot)
    m4.makeTranslation(-px, -py, -pz); out.multiply(m4);
    out.elements[12] += px + (tx || 0); out.elements[13] += py + (ty || 0); out.elements[14] += pz + (tz || 0);
    return out;
  }

  // =====================================================================================================
  // THE TOY BEAR: worn plush, a stitched smile, one button eye a little loose
  // =====================================================================================================
  const bear = (() => {
    const mg = createMerger(THREE, []);
    const FUR = 0xb07a4a, FUR2 = 0xc8946a, PAD = 0xe8c8a0;
    put(mg, lumpify(THREE, sph(0.13, 16, 12), 0.01, 9, 1), 0, 0.15, 0, 0, 0, 0, 1, 1.15, 0.9, FUR);           // body
    put(mg, sph(0.085, 12, 9), 0, 0.14, 0.07, 0, 0, 0, 1, 1.2, 0.5, PAD);                                       // tummy patch
    put(mg, lumpify(THREE, sph(0.11, 16, 12), 0.008, 9, 2), 0, 0.36, 0.01, 0, 0, 0, 1.05, 0.95, 0.95, FUR);    // head
    put(mg, sph(0.05, 12, 8), 0, 0.33, 0.1, 0, 0, 0, 1.1, 0.8, 0.8, FUR2);                                      // muzzle
    put(mg, sph(0.018, 8, 6), 0, 0.35, 0.145, 0, 0, 0, 1.2, 0.8, 1, 0x2a1a14);                                  // nose
    put(mg, new THREE.TorusGeometry(0.025, 0.004, 4, 10, PI), 0, 0.315, 0.135, PI, 0, 0, 1, 1, 1, 0x3a2418);   // the stitched smile
    put(mg, new THREE.CylinderGeometry(0.018, 0.018, 0.008, 10).rotateX(PI / 2), -0.04, 0.39, 0.1, 0, 0, 0, 1, 1, 1, 0x141010);   // eye
    put(mg, new THREE.CylinderGeometry(0.018, 0.018, 0.008, 10).rotateX(PI / 2), 0.045, 0.375, 0.102, 0, 0, 0.3, 1, 1, 1, 0x141010); // the loose eye
    put(mg, new THREE.CylinderGeometry(0.002, 0.002, 0.02, 4), 0.045, 0.387, 0.098, 0, 0, 0.4, 1, 1, 1, 0x302010);                   // its thread
    for (const s of [-1, 1]) {
      put(mg, sph(0.042, 10, 8), s * 0.085, 0.45, -0.005, 0, 0, 0, 1, 1, 0.6, FUR);                            // ears
      put(mg, sph(0.026, 8, 6), s * 0.085, 0.45, 0.015, 0, 0, 0, 1, 1, 0.4, PAD);
      put(mg, lumpify(THREE, sph(0.045, 10, 8), 0.005, 9, 3 + s), s * 0.13, 0.2, 0.03, 0, 0, s * 0.7, 0.9, 1.7, 0.9, FUR); // arms
      put(mg, lumpify(THREE, sph(0.055, 10, 8), 0.005, 9, 5 + s), s * 0.07, 0.04, 0.05, -0.9, 0, 0, 0.95, 1.5, 0.95, FUR); // legs
      put(mg, sph(0.035, 10, 6), s * 0.07, 0.0, 0.11, -0.2, 0, 0, 1, 1, 0.4, PAD);                             // foot pads
    }
    put(mg, new THREE.BoxGeometry(0.06, 0.012, 0.02), -0.05, 0.22, 0.11, 0, 0, 0.5, 1, 1, 1, 0xd8b088);          // a patch, sewn on
    const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.95, sheen: 1, sheenRoughness: 0.6, sheenColor: new THREE.Color(0xffe0c0) });
    const mesh = new THREE.Mesh(mg.build(), m); mesh.name = "toyBear"; mesh.castShadow = true;
    const g = new THREE.Group(); g.name = "toyBearG"; g.add(mesh);
    const o = {
      group: g, mesh, carried: false,
      carry(on) {
        o.carried = !!on;
        if (g.parent) g.parent.remove(g);
        if (on) { platypus.group.add(g); g.position.set(0, 0.3, -0.13); g.rotation.set(-0.5, PI, 0); g.scale.setScalar(0.85); }
        else { g.position.set(0, 0, 0); g.rotation.set(0, 0, 0); g.scale.setScalar(1); }
      },
    };
    return o;
  })();

  // =====================================================================================================
  // THE BABY: a pale blue blanket bundle, round cheeks, a white tuft; parts 0 body, 1 head, 2 arm L, 3 arm R, 4 eyes, 5 sling
  // =====================================================================================================
  const infant = (() => {
    const mg = createMerger(THREE, ["aPart"]);
    const BL = 0xa8c8e8, BL2 = 0xc8dcf0, SKIN = 0xf4cfb0, CHEEK = 0xf0a898;
    // the bundle lies along +z (the head at +z)
    put(mg, lumpify(THREE, new THREE.CapsuleGeometry(0.1, 0.2, 6, 14).rotateX(PI / 2), 0.012, 6, 11), 0, 0.1, -0.04, 0, 0, 0, 1.05, 0.9, 1, BL, 0);
    put(mg, new THREE.TorusGeometry(0.1, 0.03, 6, 14).rotateX(PI / 2), 0, 0.12, 0.1, 0.4, 0, 0, 1, 1, 0.6, BL2, 0);   // the folded hem
    put(mg, sph(0.03, 8, 6), 0.0, 0.05, -0.2, 0, 0, 0, 1.6, 1, 1, BL2, 0);                                       // the feet in the blanket
    // head (pivot 0, 0.12, 0.13)
    put(mg, sph(0.085, 16, 12), 0, 0.15, 0.2, 0, 0, 0, 1, 0.95, 1, SKIN, 1);
    for (const s of [-1, 1]) {
      put(mg, sph(0.03, 10, 8), s * 0.05, 0.13, 0.26, 0, 0, 0, 1, 0.8, 0.6, CHEEK, 1);                         // round cheeks
      put(mg, sph(0.02, 8, 6), s * 0.085, 0.15, 0.2, 0, 0, 0, 0.6, 1, 1, SKIN, 1);                              // ears
    }
    put(mg, sph(0.016, 8, 6), 0, 0.145, 0.284, 0, 0, 0, 1, 0.8, 0.8, 0xf0b8a0, 1);                              // nose
    put(mg, new THREE.TorusGeometry(0.018, 0.004, 4, 10, PI), 0, 0.118, 0.272, PI + 0.3, 0, 0, 1, 1, 1, 0xb85a50, 1); // the smile
    for (let k = 0; k < 5; k++) put(mg, new THREE.ConeGeometry(0.012, 0.05, 5), -0.02 + k * 0.01, 0.235, 0.2 - k * 0.006, 0.2 - k * 0.1, 0, (k - 2) * 0.25, 1, 1, 1, 0xf4f4f0, 1); // the white tuft
    // arms (little sleeves + hands), pivots at the shoulders (±0.08, 0.13, 0.08)
    for (const s of [-1, 1]) {
      put(mg, new THREE.CapsuleGeometry(0.026, 0.06, 4, 8), s * 0.1, 0.14, 0.1, PI / 2 - 0.3, 0, -s * 0.3, 1, 1, 1, BL2, s < 0 ? 2 : 3);
      put(mg, sph(0.024, 10, 8), s * 0.11, 0.16, 0.16, 0, 0, 0, 1, 1, 1, SKIN, s < 0 ? 2 : 3);
    }
    // eyes: shiny dark beads (part 4: closed = squashed flat)
    for (const s of [-1, 1]) { put(mg, sph(0.014, 8, 6), s * 0.03, 0.165, 0.275, 0, 0, 0, 1, 1, 0.6, 0x1c1410, 4); put(mg, sph(0.005, 6, 4), s * 0.03 + 0.004, 0.17, 0.284, 0, 0, 0, 1, 1, 1, 0xffffff, 4); }
    // the leaf sling (part 5: only when carried)
    put(mg, new THREE.TorusGeometry(0.15, 0.02, 4, 16, PI).rotateZ(PI), 0, 0.12, -0.02, 0, PI / 2, 0, 1.2, 1, 1, 0x5a8a3a, 5);
    put(mg, new THREE.TorusGeometry(0.15, 0.02, 4, 16, PI).rotateZ(PI), 0, 0.12, 0.14, 0, PI / 2, 0, 1.2, 1, 1, 0x4a7a30, 5);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
    const P = partMaterial(mat, 6, "inf");
    const mesh = new THREE.Mesh(mg.build(), mat); mesh.name = "baby"; mesh.frustumCulled = false;
    const g = new THREE.Group(); g.name = "babyG"; g.add(mesh);
    // the "!" over its head (before a giggle)
    const bangTex = textTexture(THREE, ["!"], { w: 128, h: 128, font: "bold 110px sans-serif", color: "#ffe14a" });
    const bang = new THREE.Sprite(new THREE.SpriteMaterial({ map: bangTex, transparent: true, depthTest: false, fog: false }));
    bang.scale.setScalar(0.18); bang.position.set(0, 0.42, 0.15); bang.visible = false; bang.renderOrder = 5; bang.name = "babyBang";
    g.add(bang);
    let pose = "lie", gigT = 0, t = 0, carried = false;
    const o = {
      group: g, mesh, get poseName() { return pose; }, get carried() { return carried; },
      pose(name) { pose = name || "lie"; },
      giggle() { gigT = 1.2; },
      alert(on) { bang.visible = !!on; },
      carry(on) {
        carried = !!on;
        if (g.parent) g.parent.remove(g);
        if (on) { platypus.group.add(g); g.position.set(0, 0.27, -0.12); g.rotation.set(-0.15, PI, 0); g.scale.setScalar(0.8); }
        else { g.position.set(0, 0, 0); g.rotation.set(0, 0, 0); g.scale.setScalar(1); bang.visible = false; }
      },
      update(dt) {
        t += dt;
        if (gigT > 0) gigT -= dt;
        const gg = gigT > 0 || pose === "giggle";
        const br = 1 + 0.025 * Math.sin(t * (pose === "sleep" ? 1.6 : 2.6));
        partAt(P[0], 0, 0.1, 0, 0, 0, 0, 0, 0, 0, 1); P[0].elements[5] *= br;
        const hb = gg ? Math.sin(t * 16) * 0.12 : 0;
        partAt(P[1], 0, 0.12, 0.13, (pose === "reach" ? -0.25 : 0) + hb * 0.4, Math.sin(t * 0.7) * 0.25 * (pose === "sleep" ? 0.1 : 1), hb, 0, 0, 0);
        const reach = pose === "reach" ? 1 : 0, wig = gg ? Math.sin(t * 14) * 0.5 : Math.sin(t * 1.3) * 0.12;
        partAt(P[2], -0.08, 0.13, 0.08, -1.3 * reach + wig, 0, 0.5 * reach, 0, 0, 0);
        partAt(P[3], 0.08, 0.13, 0.08, -1.3 * reach - wig, 0, -0.5 * reach, 0, 0, 0);
        // the eyes: closed asleep (and a slow blink)
        const blink = pose === "sleep" ? 0.12 : (t % 3.7 < 0.12 ? 0.15 : 1);
        P[4].copy(P[1]); m4.makeScale(1, blink, 1); m4.setPosition(0, 0.165 * (1 - blink), 0); P[4].multiply(m4);
        if (carried) P[5].identity(); else P[5].makeScale(0, 0, 0);
      },
    };
    o.update(0);
    return o;
  })();

  // =====================================================================================================
  // THE BASKET (+ blanket, the rattle on the floor) and THE MOBILE (turning)
  // =====================================================================================================
  const basket = (() => {
    const mg = createMerger(THREE, []);
    const W = 0xb08a56, W2 = 0x93703f;
    for (let k = 0; k < 5; k++) put(mg, new THREE.TorusGeometry(0.26, 0.022, 5, 20), 0, 0.03 + k * 0.045, 0, PI / 2, 0, 0, 0.62, 1.25, 1, k % 2 ? W : W2);
    put(mg, new THREE.CylinderGeometry(0.15, 0.15, 0.03, 16), 0, 0.02, 0, 0, 0, 0, 1, 1, 1.95, W2);
    put(mg, lumpify(THREE, sph(0.15, 12, 6), 0.02, 5, 4), 0, 0.09, 0, 0, 0, 0, 1, 0.35, 2.1, 0xe8e2f4);           // the soft blanket
    // the rattle (on the floor, 0.4 m away)
    put(mg, sph(0.035, 10, 8), 0.12, 0.035, 0.42, 0, 0, 0, 1, 1, 1, 0xf2c040);
    put(mg, new THREE.CylinderGeometry(0.01, 0.012, 0.11, 6).rotateZ(PI / 2), 0.05, 0.02, 0.43, 0, 0.4, 0, 1, 1, 1, 0xe85a5a);
    put(mg, new THREE.TorusGeometry(0.02, 0.006, 4, 10), -0.005, 0.02, 0.455, PI / 2, 0, 0, 1, 1, 1, 0x5ab0e8);
    // the mobile's stick, from the floor up the wall
    put(mg, new THREE.CylinderGeometry(0.012, 0.012, 1.3, 6), -0.16, 0.65, 0, 0, 0, 0, 1, 1, 1, 0x7a5a3a);
    put(mg, new THREE.CylinderGeometry(0.01, 0.01, 0.3, 6).rotateZ(PI / 2), -0.02, 1.3, 0, 0, 0, 0, 1, 1, 1, 0x7a5a3a);
    const mesh = new THREE.Mesh(mg.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }));
    mesh.name = "babyBasket"; mesh.receiveShadow = true;
    // the mobile: a ring with stars, a moon, a little platypus-ish fish, on threads
    const mm = createMerger(THREE, []);
    put(mm, new THREE.TorusGeometry(0.14, 0.006, 4, 20).rotateX(PI / 2), 0, 0, 0, 0, 0, 0, 1, 1, 1, 0xd8c8a0);
    const shapes = [[new THREE.OctahedronGeometry(0.035), 0xffe070], [sph(0.035, 8, 6), 0xf0f0ff], [new THREE.OctahedronGeometry(0.03), 0x9ad0ff], [new THREE.ConeGeometry(0.03, 0.07, 6), 0xff9ab0]];
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * TAU;
      put(mm, new THREE.CylinderGeometry(0.002, 0.002, 0.12, 3), Math.sin(a) * 0.14, -0.06, Math.cos(a) * 0.14, 0, 0, 0, 1, 1, 1, 0xeeeeee);
      put(mm, shapes[k][0], Math.sin(a) * 0.14, -0.14, Math.cos(a) * 0.14, 0, a, 0, 1, 1, 1, shapes[k][1]);
    }
    const mobile = new THREE.Mesh(mm.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, emissive: 0x302820, emissiveIntensity: 0.5 }));
    mobile.name = "babyMobile"; mobile.position.set(0.12, 1.26, 0);
    const g = new THREE.Group(); g.name = "babyBasketG"; g.add(mesh, mobile);
    return { group: g, mesh, mobile, update(dt) { mobile.rotation.y += dt * 0.5; } };
  })();

  // =====================================================================================================
  // THE CHILD: Wobble at ~6 (1.2 m). Parts: 0 body, 1 head, 2 arm L, 3 arm R, 4 leg L, 5 leg R
  // =====================================================================================================
  const child = (() => {
    const mg = createMerger(THREE, ["aPart"]);
    const SK = 0xf0c8a8, LEAF = 0x5f8a3a, LEAF2 = 0x77a04a, BARK = 0x7a5a3a, HAIR = 0xf4f2ea;
    put(mg, lumpify(THREE, new THREE.CylinderGeometry(0.13, 0.17, 0.42, 10), 0.015, 6, 3), 0, 0.78, 0, 0, 0, 0, 1, 1, 0.8, LEAF, 0);   // leaf tunic
    for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU; put(mg, new THREE.ConeGeometry(0.06, 0.16, 4), Math.sin(a) * 0.16, 0.56, Math.cos(a) * 0.13, PI, a, 0, 1, 1, 0.4, k % 2 ? LEAF : LEAF2, 0); }
    put(mg, new THREE.TorusGeometry(0.15, 0.025, 5, 14).rotateX(PI / 2), 0, 0.62, 0, 0, 0, 0, 1, 1, 0.8, BARK, 0);                       // bark belt
    put(mg, sph(0.13, 16, 12), 0, 1.1, 0.01, 0, 0, 0, 1, 1.05, 1, SK, 1);                                                                // head
    put(mg, lumpify(THREE, sph(0.135, 14, 10, ), 0.02, 7, 9), 0, 1.15, -0.02, 0, 0, 0, 1.03, 0.85, 1, HAIR, 1);                         // white tuft-hair
    for (const s of [-1, 1]) {
      put(mg, sph(0.018, 8, 6), s * 0.045, 1.11, 0.12, 0, 0, 0, 1, 1.2, 0.7, 0x2a1e18, 1);
      put(mg, sph(0.03, 8, 6), s * 0.075, 1.07, 0.1, 0, 0, 0, 1, 0.7, 0.5, 0xf0a090, 1);
      put(mg, new THREE.CapsuleGeometry(0.04, 0.32, 4, 8), s * 0.2, 0.78, 0, 0, 0, s * 0.12, 1, 1, 1, SK, s < 0 ? 2 : 3);
      put(mg, new THREE.CapsuleGeometry(0.05, 0.38, 4, 8), s * 0.07, 0.3, 0, 0, 0, 0, 1, 1, 1, BARK, s < 0 ? 4 : 5);
      put(mg, sph(0.055, 8, 6), s * 0.07, 0.04, 0.04, 0, 0, 0, 1, 0.6, 1.4, 0x5a4028, s < 0 ? 4 : 5);
    }
    put(mg, new THREE.TorusGeometry(0.03, 0.007, 4, 10, PI), 0, 1.06, 0.12, PI + 0.2, 0, 0, 1, 1, 1, 0xa04a40, 1);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
    const P = partMaterial(mat, 6, "child");
    const mesh = new THREE.Mesh(mg.build(), mat); mesh.name = "childWobble"; mesh.frustumCulled = false;
    const g = new THREE.Group(); g.name = "childG"; g.add(mesh); g.visible = false;
    let pose = "walk", t = 0;
    const o = {
      group: g, mesh, speed: 0, get poseName() { return pose; },
      pose(name) { pose = name || "walk"; },
      update(dt) {
        t += dt;
        const w = pose === "walk" ? Math.sin(t * 9) * 0.7 * clamp(o.speed / 1.5, 0.2, 1) : 0;
        const sit = pose === "sit" || pose === "carve" ? 1 : 0, laugh = pose === "laugh" ? 1 : 0;
        partAt(P[0], 0, 0.6, 0, laugh * Math.sin(t * 12) * 0.08, 0, 0, 0, -0.28 * sit + Math.abs(Math.sin(t * 9)) * 0.03 * (pose === "walk" ? 1 : 0), 0);
        partAt(P[1], 0, 0.98, 0, laugh * -0.3 + (pose === "carve" ? 0.4 : 0), 0, laugh * Math.sin(t * 10) * 0.15, 0, -0.28 * sit, 0);
        partAt(P[2], -0.2, 0.95, 0, -w * 0.8 - sit * 0.9 - laugh * 2.4, 0, laugh * -0.3, 0, -0.28 * sit, 0);
        partAt(P[3], 0.2, 0.95, 0, w * 0.8 - sit * 1.1 - laugh * 2.4, 0, laugh * 0.3, 0, -0.28 * sit, 0);
        partAt(P[4], -0.07, 0.5, 0, w - sit * 1.45, 0, 0, 0, -0.28 * sit, 0);
        partAt(P[5], 0.07, 0.5, 0, -w - sit * 1.45, 0, 0, 0, -0.28 * sit, 0);
      },
    };
    o.update(0);
    return o;
  })();

  // =====================================================================================================
  // PROPS: the staff (being carved), the sewn hat, a small cushion. Parts 0 staff, 1 hat, 2 cushion
  // =====================================================================================================
  const props = (() => {
    const mg = createMerger(THREE, ["aPart"]);
    put(mg, lumpify(THREE, new THREE.CylinderGeometry(0.025, 0.035, 1.6, 8, 6), 0.006, 8, 4), 0, 0.8, 0, 0, 0, 0, 1, 1, 1, 0x8a6440, 0);
    put(mg, new THREE.OctahedronGeometry(0.06), 0, 1.65, 0, 0, 0, 0, 1, 1.5, 1, 0xb8a0ff, 0);
    const hat = new THREE.ConeGeometry(0.2, 0.5, 14, 3, true);
    put(mg, hat, 0, 0.25, 0, 0, 0, 0, 1, 1, 1, 0x4a3a8a, 1);
    put(mg, new THREE.TorusGeometry(0.21, 0.03, 5, 18).rotateX(PI / 2), 0, 0.01, 0, 0, 0, 0, 1, 1, 1, 0x3a2a70, 1);
    for (let k = 0; k < 3; k++) put(mg, new THREE.OctahedronGeometry(0.025), Math.sin(k * 2.1) * 0.13, 0.12 + k * 0.1, Math.cos(k * 2.1) * 0.13, 0, 0, 0, 1, 1, 1, 0xffe070, 1);
    put(mg, lumpify(THREE, new THREE.BoxGeometry(0.34, 0.16, 0.34, 3, 2, 3), 0.03, 4, 7), 0, 0.08, 0, 0, 0, 0, 1, 1, 1, 0xe0d8ff, 2);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide });
    const P = partMaterial(mat, 3, "props");
    const mesh = new THREE.Mesh(mg.build(), mat); mesh.name = "wobbleProps"; mesh.frustumCulled = false;
    const g = new THREE.Group(); g.name = "wobblePropsG"; g.add(mesh); g.visible = false;
    const hide = new THREE.Matrix4().makeScale(0, 0, 0);
    const o = {
      group: g, mesh, P,
      // place(part, x, y, z, rx, ry, rz, s) in the group's space; visible(part, on)
      place(i, x, y, z, rx, ry, rz, s) { partAt(P[i], 0, 0, 0, rx, ry, rz, x, y, z, s === undefined ? 1 : s); },
      hide(i) { P[i].copy(hide); },
      hideAll() { for (const m of P) m.copy(hide); },
    };
    o.hideAll();
    return o;
  })();

  const group = new THREE.Group(); group.name = "baby16";
  group.add(basket.group, child.group, props.group);

  // =====================================================================================================
  // the new platypus (scale 0.92, a bit fluffier); also the montage's pup (scaled down)
  // =====================================================================================================
  let newP = null;
  const NP = { x: 0, z: 0, yaw: 0, vy: 0, y: 0, speed: 0, tx: 0, tz: 0, go: false, run: 1.5, then: null, hop: 0, ground: null, scale: 0.92 };
  const npAnim = { speed: 0, maxSpeed: 1.6, grounded: true, vy: 0, turn: 0, moving: false, time: 0, swimming: false, diving: false, carrying: false, inWater: false };
  function getNew() {
    if (!newP) {
      newP = createPlatypus(THREE, { scale: 0.92 });
      newP.group.name = "newPlatypus";
      newP.group.traverse((o2) => { if (o2.isMesh) o2.castShadow = true; });
    }
    return newP;
  }
  function npPlace(x, z, yaw) { NP.x = x; NP.z = z; NP.yaw = yaw || 0; NP.go = false; NP.speed = 0; NP.y = 0; NP.vy = 0; npSync(); }
  function npGo(x, z, run, then) { NP.tx = x; NP.tz = z; NP.go = true; NP.run = run || 1.5; NP.then = then || null; }
  function npHop() { if (NP.y <= 0.001) { NP.vy = 3.2; if (newP && newP.jump) newP.jump(); } }
  function npSync() {
    if (!newP) return;
    const gy = NP.ground ? NP.ground(NP.x, NP.z) : 0;
    newP.group.position.set(NP.x, gy + NP.y, NP.z);
    newP.group.rotation.y = NP.yaw;
  }
  function npUpdate(dt, time) {
    if (!newP || !newP.group.parent) return;
    let turn = 0;
    if (NP.go) {
      const dx = NP.tx - NP.x, dz = NP.tz - NP.z, d = Math.hypot(dx, dz);
      if (d < 0.12) { NP.go = false; const f = NP.then; NP.then = null; if (f) f(); }
      else {
        const a = wrap(Math.atan2(dx, dz) - NP.yaw); turn = clamp(a, -1, 1);
        NP.yaw = wrap(NP.yaw + clamp(a, -dt * 5, dt * 5));
        NP.speed += (Math.min(NP.run, d * 2) - NP.speed) * Math.min(1, dt * 6);
      }
    } else NP.speed *= Math.max(0, 1 - dt * 8);
    NP.x += Math.sin(NP.yaw) * NP.speed * dt; NP.z += Math.cos(NP.yaw) * NP.speed * dt;
    if (NP.y > 0 || NP.vy > 0) { NP.vy -= 12 * dt; NP.y = Math.max(0, NP.y + NP.vy * dt); if (NP.y === 0) { NP.vy = 0; if (newP.land) newP.land(0.6); } }
    npSync();
    npAnim.speed = NP.speed; npAnim.moving = NP.speed > 0.05; npAnim.grounded = NP.y <= 0.001; npAnim.vy = NP.vy; npAnim.turn = turn; npAnim.time = time;
    newP.update(dt, npAnim);
  }

  // =====================================================================================================
  // THE MONTAGE (6 shots, ~45 s). baby.scene = { jungle, tribe, friend, wizard, J } is set by the level first.
  // =====================================================================================================
  let mGen = 0, mOn = false, mShot = -1, mDone = null, mClock = 0, mPup = false;
  const hatObj = () => { const sc = baby.scene; return sc && sc.wizard ? sc.wizard.group.getObjectByName("wizardHat") : null; };
  function mShow(i) {
    const sc = baby.scene || {}, J = sc.J || { bed: { x: 14, z: 83 }, fire: { x: 20, z: 73 }, creekPool: { x: 29, z: 79 }, camp: { x: 20, z: 74 } };
    const jg = sc.jungle, gy = (x, z) => (jg ? jg.heightAt(x, z) : 0);
    const mem = sc.tribe ? sc.tribe.members : null, fr = sc.friend, wz = sc.wizard;
    mShot = i;
    // clean slate for each shot
    child.group.visible = false; props.group.visible = false; props.hideAll(); mPup = false;
    if (newP && newP.group.parent) newP.group.parent.remove(newP.group);
    if (wz && wz.group.parent) wz.group.parent.remove(wz.group);
    const h = hatObj(); if (h) h.visible = true;
    if (infant.carried) infant.carry(false);
    if (infant.group.parent) infant.group.parent.remove(infant.group);
    const root = jg ? jg.group : group;
    if (!group.parent || group.parent !== root) root.add(group);
    const B = J.bed, Fi = J.fire, C = J.creekPool;
    const steps = [];
    if (i === 0) {
      // (1) night: the baby asleep in a moss bed between Pip and the platypus
      if (jg) jg.setTime("night", 0);
      root.add(infant.group); infant.group.position.set(B.x, gy(B.x, B.z) + 0.05, B.z); infant.group.rotation.set(0, 2.4, 0); infant.pose("sleep");
      if (fr) { fr.visible = true; fr.place(B.x + 0.6, B.z - 0.5, 2.4); fr.do("sleep", { at: { x: B.x + 0.6, z: B.z - 0.5, yaw: 2.4 } }); }
      player.teleport(B.x - 0.6, B.z + 0.5, 2.4); if (platypus.sleep) platypus.sleep(true);
      A("snore", "pip");
      const y = gy(B.x, B.z);
      steps.push({ shot: { pos: [B.x - 2.2, y + 1.6, B.z + 1.6], look: [B.x, y + 0.2, B.z], fov: F(40), to: { pos: [B.x - 1.4, y + 1.1, B.z + 1.1] }, dur: 8, ease: "inOut" }, hold: false },
        { caption: "The tribe took him in.", dur: 3.4, narr: true }, { wait: 3.6 });
    } else if (i === 1) {
      // (2) "Wob... wob..." - Nib: [Wobble!]
      if (jg) jg.setTime("day", 0);
      if (platypus.sleep) platypus.sleep(false);
      root.add(infant.group); infant.group.position.set(Fi.x + 1.2, gy(Fi.x + 1.2, Fi.z + 1.5) + 0.05, Fi.z + 1.5); infant.group.rotation.set(0, PI, 0); infant.pose("giggle");
      player.teleport(Fi.x + 2.0, Fi.z + 2.3, -2.4);
      if (mem) for (const k of ["nib", "tika", "moss"]) if (mem[k]) mem[k].visible = true;
      if (mem && mem.nib) { mem.nib.place(Fi.x + 0.6, Fi.z + 0.2, 0.5); mem.nib.do("still"); }
      if (mem && mem.tika) { mem.tika.place(Fi.x + 2.0, Fi.z + 0.5, -0.5); mem.tika.do("still"); }
      const y = gy(Fi.x + 1.2, Fi.z + 1.5);
      steps.push({ shot: { pos: [Fi.x + 1.2, y + 0.7, Fi.z - 0.4], look: [Fi.x + 1.2, y + 0.15, Fi.z + 1.5], fov: F(34), to: { pos: [Fi.x + 1.2, y + 0.55, Fi.z + 0.1] }, dur: 7, ease: "inOut" }, hold: false },
        { call: () => { infant.giggle(); S("babyGiggle", 0, 0); } },
        { caption: "\"Wob… wob…\"", dur: 2.6, who: "Baby" },
        { call: () => { if (mem && mem.nib) mem.nib.emote("happy"); A("tribeCheer"); } },
        { caption: "[Wobble!]", dur: 2.4, who: "Nib" },
        { caption: "That was his name now.", dur: 2.6, narr: true });
    } else if (i === 2) {
      // (3) the child Wobble and a new little platypus pup at the river
      if (jg) jg.setTime("day", 0);
      root.add(child.group); child.group.visible = true; child.pose("walk"); child.speed = 1.6;
      const pup = getNew(); root.add(pup.group); pup.group.scale.setScalar(0.6 / 0.92); NP.ground = gy; NP.scale = 0.6; mPup = true; mClock = 0;
      npPlace(C.x - 2, C.z - 1, 0);
      player.teleport(Fi.x, Fi.z - 3, 0);
      player.hidden = true;
      const y = gy(C.x, C.z);
      steps.push({ shot: { pos: [C.x - 6, y + 2.2, C.z - 4.5], look: [C.x - 2, y + 0.4, C.z - 0.5], fov: F(42), to: { pos: [C.x - 5, y + 1.8, C.z - 3.5] }, dur: 9, ease: "inOut" }, hold: false },
        { caption: "A new Pip, for a new little platypus.", dur: 3.6, narr: true }, { wait: 4.5 });
    } else if (i === 3) {
      // (4) a young man carving a staff by the fire, the seasons pass
      if (jg) jg.setTime("dusk", 0);
      player.hidden = true;
      root.add(child.group); child.group.visible = true; child.pose("carve"); child.group.scale.setScalar(1.45);
      child.group.position.set(Fi.x - 1.4, gy(Fi.x - 1.4, Fi.z), Fi.z); child.group.rotation.set(0, PI / 2, 0);
      root.add(props.group); props.group.visible = true; props.group.position.copy(child.group.position); props.group.rotation.copy(child.group.rotation);
      props.place(0, 0.05, 0.62, 0.35, 1.15, 0, 0.2, 1); props.hide(1); props.hide(2);
      const y = gy(Fi.x, Fi.z);
      steps.push({ shot: { pos: [Fi.x + 2.5, y + 1.3, Fi.z + 2.2], look: [Fi.x - 1.4, y + 0.9, Fi.z], fov: F(40), dur: 0 }, hold: false },
        { caption: "The years went by.", dur: 2.6, narr: true },
        { call: () => { if (jg) jg.setTime("night", 3); A("thatchRustle"); } }, { wait: 2.6 },
        { call: () => { if (jg) jg.setTime("dawn", 3); cinema.tint("night", 0.15); } }, { wait: 2.6 },
        { call: () => { if (jg) jg.setTime("day", 3); cinema.tint(null); FX("sparkle", v1.set(Fi.x - 1.4, y + 1.4, Fi.z), 0xffffff, 18); } }, { wait: 2.6 });
    } else if (i === 4 || i === 5) {
      // (5) an old man from behind: the wizard without his hat; (6) he puts it on, turns, smiles
      if (jg) jg.setTime("dusk", 0);
      player.hidden = true;
      if (wz) {
        root.add(wz.group);
        wz.group.position.set(Fi.x - 1.6, gy(Fi.x - 1.6, Fi.z + 0.6), Fi.z + 0.6); wz.group.rotation.set(0, 0, 0);
        wz.lookAt(Fi.x, Fi.z - 6);
        const hh = hatObj(); if (hh) hh.visible = false;
      }
      root.add(props.group); props.group.visible = true; props.group.position.set(Fi.x - 1.6, gy(Fi.x - 1.6, Fi.z + 0.6), Fi.z + 0.6); props.group.rotation.set(0, 0, 0);
      props.hideAll(); props.place(1, 0.35, 1.05, 0.25, 0.4, 0, -0.6, 1.05);
      const y = gy(Fi.x - 1.6, Fi.z + 0.6), wx = Fi.x - 1.6, wz0 = Fi.z + 0.6;
      if (i === 4) {
        steps.push({ shot: { pos: [wx - 0.3, y + 1.9, wz0 + 3.2], look: [wx, y + 1.5, wz0], fov: F(38), to: { pos: [wx - 0.2, y + 1.8, wz0 + 2.4] }, dur: 7, ease: "inOut" }, hold: false },
          { caption: "His hair turned white. His beard grew long.", dur: 3.4, narr: true }, { wait: 3.6 });
      } else {
        steps.push({ shot: { pos: [wx + 0.4, y + 1.7, wz0 - 3.0], look: [wx, y + 1.6, wz0], fov: F(36), dur: 0 }, hold: false },
          { call: () => { if (wz) wz.gesture("cast"); } }, { wait: 1.4 },
          { call: () => { props.hide(1); const hh = hatObj(); if (hh) hh.visible = true; FX("sparkle", v1.set(wx, y + 2.1, wz0), 0xd8c8ff, 24); A("wizardAppear"); } },
          { call: () => { if (wz) { wz.lookAt(wx + 0.4, wz0 - 3); wz.gesture("wave"); } M("motif", "wobble", { gain: 0.9 }); } },
          { shot: { pos: [wx + 0.4, y + 1.7, wz0 - 3.0], look: [wx, y + 1.6, wz0], fov: F(36), to: { pos: [wx + 0.2, y + 1.75, wz0 - 2.0], fov: F(30) }, dur: 5, ease: "inOut" }, hold: false },
          { caption: "Wizard Wobble.", dur: 3, narr: true }, { wait: 2.4 });
      }
    }
    return steps;
  }
  function mRun(i) {
    const g = ++mGen;
    if (i > 5) { mFinish(); return; }
    const steps = mShow(i);
    cinema.play([{ fade: "clear", dur: 0.6 }].concat(steps, [{ fade: "black", dur: 0.6 }]), {
      skippable: true, release: null,
      // after a skip, wait out cinema's own skip fade (it would take over this cutscene's first fade)
      onDone: (skipped) => { if (g !== mGen) return; if (skipped) { cinema.fade("black", 0); ctx.after(0.25, () => { if (g === mGen) mRun(i + 1); }); } else mRun(i + 1); },
    });
  }
  function mFinish() {
    if (!mOn) return;
    mOn = false; mGen++;
    mCleanup();
    const f = mDone; mDone = null;
    if (f) f();
  }
  function mCleanup() {
    const h = hatObj(); if (h) h.visible = true;
    child.group.visible = false; child.group.scale.setScalar(1); props.group.visible = false; props.hideAll(); mPup = false;
    if (newP) { newP.group.scale.setScalar(1); if (newP.group.parent) newP.group.parent.remove(newP.group); }
    const sc = baby.scene; if (sc && sc.wizard && sc.wizard.group.parent && !ws.on) sc.wizard.group.parent.remove(sc.wizard.group);
    if (infant.group.parent && !infant.carried) infant.group.parent.remove(infant.group);
    player.hidden = false;
    if (platypus.sleep) platypus.sleep(false);
  }
  const montage = {
    get on() { return mOn; }, get shot() { return mShot; },
    start(onDone) { mOn = true; mDone = onDone || null; mRun(0); },
    skipTo(i) { if (!mOn) { mOn = true; } mRun(clamp(i | 0, 0, 6)); },
    stop() { if (!mOn) return; mOn = false; mGen++; mDone = null; mCleanup(); },
  };
  function mUpdate(dt, time) {
    if (!mOn) return;
    if (mPup && newP && newP.group.parent) {
      // chase round a small circle by the river: the child after the pup
      mClock += dt;
      const sc = baby.scene || {}, J = sc.J, C = J ? J.creekPool : { x: 29, z: 79 }, gy = sc.jungle ? (x, z) => sc.jungle.heightAt(x, z) : () => 0;
      const a = mClock * 0.9, r = 1.8, cx = C.x - 2.4, cz = C.z - 0.6;
      if (!NP.go) npGo(cx + Math.sin(a + 0.9) * r, cz + Math.cos(a + 0.9) * r, 1.9);
      else { NP.tx = cx + Math.sin(a + 0.9) * r; NP.tz = cz + Math.cos(a + 0.9) * r; }
      const chx = cx + Math.sin(a) * r, chz = cz + Math.cos(a) * r;
      child.group.position.set(chx, gy(chx, chz), chz); child.group.rotation.y = a + PI / 2; child.speed = 1.6;
      child.pose(Math.sin(mClock * 0.7) > 0.8 ? "laugh" : "walk");
      if (Math.random() < dt * 0.5) npHop();
      npUpdate(dt, time);
    }
  }

  // =====================================================================================================
  // THE WIZARD'S SIDE: the tutorial (level 1 lines) and the lessons (level 5's dark cavern)
  // =====================================================================================================
  let field = null, fieldWorld = null, water = null, days = null;
  const fieldRoot = new THREE.Group(); fieldRoot.name = "wizardSide";
  function getField() {
    if (field) return field;
    field = createCushionField(THREE, { renderer: ctx.renderer, gridSize: 9 });   // a small studio (LEVELS4 D1: 140k)
    fieldRoot.add(field.group);
    water = new THREE.Mesh(new THREE.CircleGeometry(2.2, 40).rotateX(-PI / 2), new THREE.MeshStandardMaterial({ color: 0x6ac0ff, roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.75, emissive: 0x2050a0, emissiveIntensity: 0.4 }));
    water.name = "wizardStream"; water.visible = false;
    fieldRoot.add(water);
    days = new THREE.Sprite(new THREE.SpriteMaterial({ map: textTexture(THREE, ["8 DAYS"], { w: 1024, h: 256, font: "bold 170px Georgia, serif", color: "#ff3a2a" }), transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
    days.name = "eightDays"; days.scale.set(4, 1, 1); days.position.set(0, 5.5, 9); days.visible = false;
    fieldRoot.add(days);
    fieldWorld = {
      name: "cushions16", group: fieldRoot, colliders: [], maxStep: 0.5,
      env: { background: 0xffffff, fog: [0xffffff, 18, 60], hemi: [0xffffff, 0xe8e4f4, 1.1], sun: [0xffffff, 1.0], sunDir: [0.4, 0.9, 0.3], far: 90 },
      heightAt: (x, z) => field.heightAt(x, z),
      waterAt: (x, z) => (water.visible && Math.hypot(x - water.position.x, z - water.position.z) < 2.2 ? water.position.y : -1e9),
      update(dt) { field.update(dt, FOCUS.x, FOCUS.z); },   // centred on the scene, not on the (hidden) player
      onFootstep(wx, wz, strength, i, wet, pan) { field.press(wx, wz, 0.32 + 0.4 * strength); A("cushionStep", strength, pan); },
      onLand(x, z, h, impact) { A("cushionLand", impact); field.press(x, z, 0.8 + 1.15 * impact); },
    };
    return field;
  }
  const FOCUS = { x: 0, z: 1.2 };
  // the wizard's and the dummies' shadows are dropped in these scenes (the budget); restored on stop
  function shadowsOff(g) { g.traverse((o) => { if (o.isMesh && o.userData.b16cs === undefined) { o.userData.b16cs = o.castShadow; o.castShadow = false; } }); }
  function shadowsBack(g) { g.traverse((o) => { if (o.isMesh && o.userData.b16cs !== undefined) { o.castShadow = o.userData.b16cs; delete o.userData.b16cs; } }); }
  const wsState = { on: false, kind: "", line: -1, ready: false, performing: false, finished: false, stings: 0, zaps: 0 };
  const ws = { on: false, kind: "", line: -1, ready: false, performing: false, hooks: null, done: null, gen: 0, dummies: [], stingN: 0, zapN: 0, finished: false };
  const WZ = { x: 0, z: -3.2 };
  function wsLines() { return ws.kind === "lessons" ? LESSON_LINES : TUTORIAL_LINES; }
  function wsStart(kind, hooks, onDone) {
    wsStop();
    const f = getField();
    ws.on = true; ws.kind = kind === "lessons" ? "lessons" : "tutorial"; ws.line = -1; ws.ready = false; ws.performing = false; ws.finished = false;
    ws.hooks = hooks || {}; ws.done = onDone || null; ws.gen++; ws.stingN = 0; ws.zapN = 0;
    const dark = ws.kind === "lessons";
    f.fadeColor.set(dark ? 0x120a10 : 0xffffff);
    f.material.color.set(dark ? 0x4a3a48 : 0xffffff);
    fieldWorld.env = dark
      ? { background: 0x0a0608, fog: [0x140a0c, 8, 34], hemi: [0x8a5a6a, 0x3a0a0a, 0.8], sun: [0xff8070, 0.55], sunDir: [0.2, 0.9, 0.4], far: 70, dark: true }
      : { background: 0xffffff, fog: [0xffffff, 18, 60], hemi: [0xffffff, 0xe8e4f4, 1.1], sun: [0xffffff, 1.0], sunDir: [0.4, 0.9, 0.3], far: 90 };
    days.visible = dark; water.visible = false;
    const sc = baby.scene || {};
    const wz = sc.wizard || getWizard(ctx);
    ws.wizard = wz;
    fieldRoot.add(wz.group); shadowsOff(wz.group);
    wz.group.position.set(WZ.x, f.heightAt(WZ.x, WZ.z), WZ.z); wz.group.rotation.set(0, 0, 0);
    const h = wz.group.getObjectByName("wizardHat"); if (h) h.visible = true;
    ws.dummies = [];
    const nd = dark ? 1 : 3;
    for (let i = 0; i < nd; i++) {
      const d = getDummy(ctx, i); d.reset(); fieldRoot.add(d.group); shadowsOff(d.group);
      const x = (i - (nd - 1) / 2) * 2.4, z = 5.2;
      d.group.position.set(x, f.heightAt(x, z), z); d.group.rotation.set(0, PI, 0);
      ws.dummies.push(d);
    }
    const np = getNew(); np.group.scale.setScalar(1); fieldRoot.add(np.group);
    NP.ground = (x, z) => f.heightAt(x, z); NP.scale = 0.92;
    npPlace(0, 0.2, PI);
    if (dark) { props.group.visible = true; fieldRoot.add(props.group); props.group.position.set(0, 0, 0); props.group.rotation.set(0, 0, 0); props.hideAll(); props.place(2, 1.6, f.heightAt(1.6, 2.6), 2.6, 0, 0.3, 0, 1); }
    ctx.setWorld(fieldWorld);
    ctx.setEnv(fieldWorld.env, 0);
    // you are the wizard: the (hidden) player stands in his place, the camera over his shoulder
    player.hidden = true; player.enabled = false; player.scripted = true;
    player.teleport(WZ.x, WZ.z - 0.4, 0);
    platypus.group.visible = false;
    ctx.setSpeaker(wz.group, 2.12);
    ui.setTricks([{ label: "Wave" }, { label: "Point" }, { label: "Cast" }, { label: "Cheer" }]);
    const g = ws.gen;
    ctx.after(0.8, () => { if (g === ws.gen && ws.on) wsNext(); });
  }
  function wsNext() {
    ws.line++;
    const L = wsLines();
    if (ws.line >= L.length) { wsFinish(); return; }
    ws.ready = true; ws.performing = false;
    ui.setAction("Say it (E)", "interact");
    if (ws.hooks.onReady) ws.hooks.onReady(ws.line, L[ws.line]);
  }
  function wsSay() {
    if (!ws.on || !ws.ready || ws.performing) return false;
    ws.ready = false; ws.performing = true;
    ui.setAction(null);
    const L = wsLines(), i = ws.line, wz = ws.wizard, g = ws.gen;
    wz.setTalking(true);
    const gest = ["wave", null, "point", "point", "cheer", "cast", "point", "cast", null, "point"];
    const gs = ws.kind === "lessons" ? ["point", "point", "point", null][i] : gest[i];
    if (gs) wz.gesture(gs);
    A("wizardBlip", 1);
    if (ws.hooks.onLine) ws.hooks.onLine(i, L[i]);
    let typed = false;
    const after = () => { if (typed || g !== ws.gen) return; typed = true; wz.setTalking(false); perform(i, () => { if (g === ws.gen && ws.on) wsNext(); }); };
    ui.say(L[i], { who: "Wizard Wobble", onBlip: () => A("wizardBlip", 1), onTyped: after, onDone: after });
    return true;
  }
  // the new platypus does what it was told
  function perform(i, next) {
    const g = ws.gen, f = field, P = getNew(), T = (s, fn) => ctx.after(s, () => { if (g === ws.gen && ws.on) fn(); });
    if (ws.kind === "lessons") {
      const d = ws.dummies[0];
      if (i === 0) { npHop(); P.lookAt && P.lookAt(null); T(1.4, next); }
      else if (i === 1) {
        npGo(d.group.position.x + 0.2, d.group.position.z - 1.2, 1.6, () => {
          NP.yaw = PI;          // turn its back (the tail) to the dummy
          T(0.4, () => { if (P.tailSlap) P.tailSlap(); A("tailSlapHit"); T(0.3, () => { d.hit(0, 1, 1.2); FX("slapRing", v1.set(d.group.position.x, 0.6, d.group.position.z)); }); T(1.4, next); });
        });
      } else if (i === 2) {
        const cx = 1.6, cz = 2.6;
        npGo(cx, cz - 0.6, 1.4, () => {
          NP.yaw = 0;
          T(0.4, () => {
            const p0 = props.P[2];
            let k = 0; const step = () => {
              if (g !== ws.gen || !ws.on) return;
              k++;
              if (k === 1) { if (P.setCarry) P.setCarry(true); props.place(2, NP.x, f.heightAt(NP.x, NP.z) + 0.42, NP.z, 0, 0, 0, 0.8); npGo(-1.6, 2.2, 1.0, () => step()); }
              else if (k === 2) { if (P.throwAnim) P.throwAnim(); if (P.setCarry) P.setCarry(false); props.place(2, -1.6, f.heightAt(-1.6, 4.6), 4.6, 0.4, 0.8, 0, 1); FX("cushionPuff", -1.6, f.heightAt(-1.6, 4.6), 4.6, 1); A("cushionLand", 0.8); T(1.2, next); }
            };
            void p0; step();
          });
        });
      } else { T(0.3, next); }
      return;
    }
    switch (i) {
      case 0: P.lookAt && P.lookAt(null); npHop(); T(1.2, next); break;
      case 1: npGo(0.8, 1.6, 0.9, () => { npGo(0, 1.2, 0.9, () => { NP.yaw = PI; T(0.4, next); }); }); break;
      case 2: if (P.pose) P.pose("sneak"); T(0.9, () => { if (P.pose) P.pose(null); npHop(); T(1.0, next); }); break;
      case 3: {
        let k = 0; const pts = [[1.6, 2.0], [0.6, 3.2], [-1.2, 2.4], [-0.6, 1.0], [0, 1.2]];
        const nx = () => { if (g !== ws.gen) return; if (k >= pts.length) { NP.yaw = PI; T(0.3, next); return; } const p = pts[k++]; npGo(p[0], p[1], 1.3, nx); };
        nx(); break;
      }
      case 4: npHop(); T(0.7, () => { npHop(); T(0.9, () => { FX("cushionPuff", NP.x, f.heightAt(NP.x, NP.z), NP.z, 1); T(0.6, next); }); }); break;
      case 5: if (P.celebrate) P.celebrate(); T(1.6, next); break;
      case 6: {
        const d = ws.dummies[1] || ws.dummies[0];
        npGo(d.group.position.x, d.group.position.z - 1.0, 1.5, () => {
          NP.yaw = 0; let n = 0;
          const sting = () => {
            if (g !== ws.gen) return;
            if (n >= 3) { T(0.6, next); return; }
            n++; ws.stingN = n;
            if (P.sting) P.sting(); A("sting");
            T(0.25, () => { d.hit(0, 1, 0.8); FX("stingBurst", v1.set(d.group.position.x, 0.6, d.group.position.z - 0.2)); });
            T(0.75, sting);
          };
          sting();
        });
        break;
      }
      case 7:
        water.visible = true; water.position.set(0, f.heightAt(0, 2.6) - 0.3, 2.6); water.scale.setScalar(0.05);
        A("splash", 0.6);
        { let k = 0; const grow = () => { if (g !== ws.gen) return; k++; water.scale.setScalar(Math.min(1, k / 12)); water.position.y = f.heightAt(0, 2.6) - 0.3 + 0.32 * Math.min(1, k / 12); if (k < 12) T(0.08, grow); else T(0.6, next); }; grow(); }
        break;
      case 8:
        // "your bill can feel electricity": it dips its bill to the water and a little spark answers
        npGo(0, 1.5, 1.1, () => {
          NP.yaw = 0;
          T(0.5, () => { FX("sparkle", v1.set(0, f.heightAt(0, 2.2) + 0.1, 2.2), 0x9fd8ff, 3); A("zapFire"); });
          T(1.4, next);
        });
        break;
      case 9:
        npGo(0, 2.6, 1.3, () => {
          NP.yaw = 0; let n = 0;
          const zap = () => {
            if (g !== ws.gen) return;
            if (n >= ws.dummies.length) { T(0.8, next); return; }
            const d = ws.dummies[n++]; ws.zapN = n;
            if (P.zap) P.zap(); A("zapFire");
            FX("hitBurst", v1.set(d.group.position.x, 0.8, d.group.position.z), 0x9fd8ff);
            T(0.25, () => { if (d.shock) d.shock(); if (n === ws.dummies.length && d.defeat) d.defeat(); });
            T(0.9, zap);
          };
          zap();
        });
        break;
      default: T(0.4, next);
    }
  }
  function wsGesture(name) {
    if (!ws.on || !ws.wizard) return false;
    ws.wizard.gesture(name);
    const P = getNew();
    if (P.lookAt) P.lookAt(ws.wizard.group.position);
    if (!ws.performing) npHop();
    return true;
  }
  function wsFinish() {
    ws.finished = true; ws.ready = false; ws.performing = false;
    ui.setAction(null);
    const f = ws.done; ws.done = null;
    if (f) f();
  }
  function wsStop() {
    if (!ws.on) return;
    ws.on = false; ws.gen++; ws.ready = false; ws.performing = false;
    ui.setAction(null); ui.setTricks(null); ui.clearSpeech();
    if (ws.wizard) { shadowsBack(ws.wizard.group); ws.wizard.setTalking(false); if (ws.wizard.group.parent === fieldRoot) fieldRoot.remove(ws.wizard.group); }
    for (const d of ws.dummies) { shadowsBack(d.group); d.reset(); if (d.group.parent) d.group.parent.remove(d.group); }
    ws.dummies = [];
    if (newP && newP.group.parent) newP.group.parent.remove(newP.group);
    if (newP && newP.setCarry) newP.setCarry(false);
    props.hideAll(); props.group.visible = false; if (props.group.parent === fieldRoot) group.add(props.group);
    if (water) water.visible = false; if (days) days.visible = false;
    if (ctx.world === fieldWorld) ctx.setWorld(null);
    ctx.setSpeaker(null);
    platypus.group.visible = true;
    player.hidden = false; player.scripted = false;
  }
  const wizardSide = {
    start: wsStart, say: wsSay, gesture: wsGesture, stop: wsStop,
    get world() { return fieldWorld; }, get dummies() { return ws.dummies; },
    // one object, refreshed in place (the level reads it every frame)
    state() { const o = wsState; o.on = ws.on; o.kind = ws.kind; o.line = ws.line; o.ready = ws.ready; o.performing = ws.performing; o.finished = ws.finished; o.stings = ws.stingN; o.zaps = ws.zapN; return o; },
    // the wizard's face is where the camera looks over (the level drives the camera)
    camera(out) { const w = ws.wizard; if (!w) return null; out.x = w.group.position.x; out.z = w.group.position.z; return out; },
    focus() { return newP ? NP : null; },
  };

  // =====================================================================================================
  const baby = {
    group, bear, infant, basket, child, props, montage, wizardSide, scene: null,
    get newPlatypus() { return newP; },
    reset() {
      montage.stop(); wsStop();
      bear.carry(false); if (bear.group.parent) bear.group.parent.remove(bear.group);
      infant.carry(false); infant.pose("lie"); infant.alert(false); if (infant.group.parent) infant.group.parent.remove(infant.group);
      child.group.visible = false; child.group.scale.setScalar(1); props.hideAll(); props.group.visible = false;
      if (newP && newP.group.parent) newP.group.parent.remove(newP.group);
      if (group.parent) group.parent.remove(group);
      if (props.group.parent !== group) group.add(props.group);
      if (child.group.parent !== group) group.add(child.group);
      if (basket.group.parent !== group) group.add(basket.group);
      basket.group.visible = false;
    },
    update(dt, time) {
      infant.update(dt);
      basket.update(dt);
      if (child.group.visible) child.update(dt);
      mUpdate(dt, time || 0);
      if (ws.on) {
        npUpdate(dt, time || 0);
        if (ws.wizard) { ws.wizard.update(dt, time || 0); if (newP) ws.wizard.lookAt(NP.x, NP.z); }
        for (const d of ws.dummies) d.update(dt, time || 0);
        if (newP && ws.wizard && !NP.go && !ws.performing) { const a = Math.atan2(ws.wizard.group.position.x - NP.x, ws.wizard.group.position.z - NP.z); NP.yaw = wrap(NP.yaw + clamp(wrap(a - NP.yaw), -dt * 3, dt * 3)); }
      } else if (mOn && baby.scene && baby.scene.wizard && baby.scene.wizard.group.parent) baby.scene.wizard.update(dt, time || 0);
    },
    dispose() { /* shared for the session: the level only hides it */ },
  };
  baby.reset();
  return baby;
}
