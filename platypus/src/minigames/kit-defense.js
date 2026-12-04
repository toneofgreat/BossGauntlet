// kit-defense.js - THE DEFENSE KIT (MINIGAMES.md A6.2): M6, M7 and M8 are built on it. Owned by the KIT-D builder.
// Tables: kit-defense-data.js (ENEMIES, POWERUPS, WEAPONS, UPGRADES, CONSUMABLES, BOSSES; bits / slots are SAVE FORMAT).
// Sounds: kit-defense-sound.js (shared key "kitDefSound"). Pure game module: no DOM, no listeners, no per-frame allocation.
//
// You are a HUMAN SOLDIER defending a base from platypie. The engine's player physics moves an invisible platypus
// (player.hidden = true); the kit's soldier avatar follows player.x / z / yaw. Defeated platypie spin, boing and poof
// into PLUSH TOYS of themselves (bloodless) and pay coins. Coins + bought weapons live in the persistent ARMORY
// (progress.mg.armory via ctx.mg.armory) and carry M6 -> M7 -> M8.
//
// ------------------------------------------------------------------------------------------------- API
//   const dk = createDefenseKit(ctx, {
//     world,                      // the world the fight is in (M6-M8: the shared "fort16"); used for heightAt / confine /
//                                 // colliders. dk.group must be added to world.group by the minigame (and removed in exit).
//     base: { x0, x1, z0, z1, hp, name: "HQ", door: { x, z, yaw } },  // the building to defend (axis-aligned rect)
//     spawns: [{ x, z, route: [{ x, z }, ...], face: "south" | "east" | "west" | "north", slot: [a, b] }, ...]
//                                 // entry points; enemies walk the route, then to an attack spot on the given face of the
//                                 // base (slot = the range along that face they spread over, metres)
//     pads: [{ x, z }, ...],      // turret pads (UPGRADES.turret count 1 -> pad 0, 2 -> pads 0 + 1)
//     tier: 6 | 7 | 8,            // shop shows weapons / upgrade levels with tier <= this
//     m: 6 | 7 | 8,               // the minigame (armory.setRun checkpoint)
//     maxAlive: 40,               // enemies on the field at once (the rest queue); bosses: dk.capAlive(28)
//     camYaw: Math.PI,            // the fixed chase-camera heading (PI: looking -Z)
//   })
//   dk.group                       // add to the world group
//   dk.enable() / dk.disable()     // arm / disarm: hidden platypus, soldier avatar, health (hearts), the gun (fire slot),
//                                  // grenades (potion slot, once bought), turrets, base meter, coin chip, weapon buttons,
//                                  // the high chase camera. disable() turns all of it off (call it from hardStop / exit).
//   dk.update(dt, t)               // every frame (also while the shop is open: plush settle, turrets idle)
//   dk.reset()                     // no enemies / plush / projectiles / boss; base full; pending coins dropped (commit first!)
//   dk.setBaseMax(hp, fill = true)
//   dk.startWave(def, onCleared)   // def: { n, groups: [{ type, count, every = 1.2, at = 0, from = "any" | spawn index,
//                                  //   powers: { shield: p, boots: p, jet: p, giant: p, heal: p, prism: p }, double: p }],
//                                  //   spawns: [allowed spawn indices for "any"], boss: BOSSES id | null, bonus: coins }
//                                  // onCleared(info) runs once every enemy (and the boss) is gone:
//                                  //   info = { n, bonus, perfect (base >= 80 %), coins (bonus + perfect paid) }; the kit has
//                                  //   already banked everything (commit) and called armory.setRun(m, n) (durable).
//   dk.stopWave()                  // stops spawning and clears the field (no coins)
//   dk.wave                        // { n, total, left, alive, running, boss }  (left = not yet defeated, incl. queued)
//   dk.openShop(onReady, o)        // ui.openShop with the catalog for dk.tier: owned weapons (tap = equip), weapons to buy,
//                                  // upgrades (next level), Base Repair. o: { title, readyLabel }. player.enabled = false
//                                  // while it is open; READY closes it, re-arms and calls onReady().
//   dk.closeShop()                 // close the sheet without READY (debug hooks / a cutscene taking over)
//   dk.shopOn                      // is the shop sheet open
//   dk.coins                       // live balance = armory.coins + pending (unbanked coins of the wave in progress)
//   dk.pending; dk.commit()        // bank pending coins (armory.earn, durable)
//   dk.baseHp, dk.baseMax; dk.repairBase(n)
//   dk.weapon (WEAPONS entry); dk.selectWeapon(id) -> bool; dk.owned() -> owned weapon entries of this tier, best five
//   dk.onAction(name) -> bool      // forward the level's onAction: "trick1".."trick5" pick weapons 1-5
//   dk.avatar                      // { group, muzzle, flinch(), cheer(on), salute(on) }
//   dk.spawn(type, x, z, o) -> e   // put one enemy on the field now (o: { power, route, face, slot }); for bosses / tests
//   dk.enemies                     // the pool (read only): { alive, type, x, z, hp, max, ... }
//   dk.killAll(withCoins, wholeWave) // tests / cutscenes: poof everything on the field (wholeWave: also drop the queue,
//                                  // so the wave clears normally: bonus, commit, checkpoint, onCleared)
//   dk.hitBase(n)                  // damage the base directly (tests: hitBase(1e6) = the base falls -> onBaseFell)
//   dk.capAlive(n)                 // change maxAlive (boss waves: 28)
//   dk.spawnBoss(id, onDefeated)   // a BOSSES entry on the field (the shared "mgKing" model); startWave(def.boss) calls it
//   dk.boss                        // null | { id, hp, max, phase }
//   dk.state() -> { wave, coins, pending, baseHp, baseMax, weapon, alive, plush, boss, down, turrets, grenades, ... }
//   callbacks (all optional): dk.onBaseFell(), dk.onPlayerDown(), dk.onDefeat(e, coins), dk.onBossDefeated(id),
//                             dk.onLeftChange(left)
// Budget (M6 plan): avatar 2 calls / ~4k tris (skinned, 9 bones), enemies 1 call (crowd 56), plush 1 call (crowd 30),
// props: one InstancedMesh per prop kind, each drawn only while used (0 calls in M6 except spit balls / mounds /
// grenades / power rings when they exist), turrets 2 calls / ~3k tris, base shield dome 1 call (only when bought).
// The boss model (shared "mgKing", ~30k tris, 12 calls) is in the scene only during a boss fight.
import { createPlatypusCrowd } from "../platypus.js";
import { ENEMIES, POWERUPS, WEAPONS, UPGRADES, CONSUMABLES, BOSSES, weaponById, upgradeById } from "./kit-defense-data.js";
import { createDefenseSound } from "./kit-defense-sound.js";
import { sharedKing, fmtInt } from "./mgkit.js";

const PI = Math.PI, TAU = PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrap = (a) => { a = (a + PI) % TAU; if (a < 0) a += TAU; return a - PI; };
const POOL = 56, PLUSH = 30;
const POWER_KEYS = ["shield", "boots", "jet", "giant", "heal", "prism"];

export function createDefenseKit(ctx, opts) {
  const { THREE, player, ui, fx, cam } = ctx;
  const ab = ctx.abilities, health = ctx.health, A = ctx.mg.armory;
  const S = ctx.shared("kitDefSound", () => createDefenseSound(ctx));
  const world = opts.world;
  const BASE = Object.assign({ x0: -2, x1: 2, z0: -2, z1: 2, hp: 100, name: "HQ" }, opts.base || {});
  BASE.cx = (BASE.x0 + BASE.x1) / 2; BASE.cz = (BASE.z0 + BASE.z1) / 2;
  BASE.door = BASE.door || { x: BASE.cx, z: BASE.z0 - 1.5, yaw: PI };
  const SPAWNS = opts.spawns || [];
  const PADS = opts.pads || [];
  const TIER = opts.tier || 6, M = opts.m || TIER;
  const CAM_YAW = opts.camYaw === undefined ? PI : opts.camYaw;
  let maxAlive = opts.maxAlive || 40;
  function audioCall(name, a, b) { const f = ctx.audio && ctx.audio[name]; if (typeof f === "function") { try { return f.call(ctx.audio, a, b); } catch (e) { /* never fatal */ } } return undefined; }
  function FX(name, a, b, c, d, e, g) { const f = fx && fx[name]; if (typeof f !== "function") return undefined; try { return f.call(fx, a, b, c, d, e, g); } catch (err) { return undefined; } }
  const panOf = (x, z) => (ctx.bearing ? clamp(Math.sin(ctx.bearing(x, z)), -1, 1) * 0.7 : 0);
  const gy = (x, z) => (world && world.heightAt ? world.heightAt(x, z) : 0);

  const group = new THREE.Group();
  group.name = "defenseKit";
  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), v4 = new THREE.Vector3(), s4 = new THREE.Vector3(), e4 = new THREE.Euler();
  const col = new THREE.Color();
  const P3 = { x: 0, y: 0, z: 0 }, P3b = { x: 0, y: 0, z: 0 }, SCR = { x: 0, y: 0, visible: false };
  const vW = new THREE.Vector3();

  // =====================================================================================================
  // the SOLDIER: one SkinnedMesh, 9 bones, 2 material groups (body / blaster), posed by transforms
  // =====================================================================================================
  const avatar = buildSoldier();
  group.add(avatar.mesh);
  function buildSoldier() {
    const B = { root: 0, hips: 1, chest: 2, head: 3, armL: 4, armR: 5, legL: 6, legR: 7, gun: 8 };
    const bindPos = [[0, 0, 0], [0, 0.95, 0], [0, 1.08, 0], [0, 1.5, 0], [0.235, 1.42, 0], [-0.235, 1.42, 0], [0.105, 0.93, 0], [-0.105, 0.93, 0], [-0.07, 1.14, 0.2]];
    const parent = [-1, 0, 1, 2, 2, 2, 1, 1, 2];
    const bones = [];
    for (let i = 0; i < 9; i++) {
      const b = new THREE.Bone(); b.name = "sold" + i;
      const p = bindPos[i], pp = parent[i] >= 0 ? bindPos[parent[i]] : [0, 0, 0];
      b.position.set(p[0] - pp[0], p[1] - pp[1], p[2] - pp[2]);
      if (parent[i] >= 0) bones[parent[i]].add(b);
      bones.push(b);
    }
    const pos = [], nor = [], colA = [], si = [], sw = [], idxBody = [], idxGun = [];
    const mm = new THREE.Matrix4(), nm = new THREE.Matrix3(), v = new THREE.Vector3(), n = new THREE.Vector3(), c = new THREE.Color();
    // geo: a BufferGeometry; at: [x, y, z]; rot: [rx, ry, rz]; sc: [sx, sy, sz]; hex: colour; bone: index; gun: material group 1
    function add(geo, at, rot, sc, hex, bone, gun) {
      e4.set(rot ? rot[0] : 0, rot ? rot[1] : 0, rot ? rot[2] : 0);
      mm.compose(v4.set(at[0], at[1], at[2]), q4.setFromEuler(e4), s4.set(sc ? sc[0] : 1, sc ? sc[1] : 1, sc ? sc[2] : 1));
      nm.getNormalMatrix(mm);
      c.set(hex);
      const P = geo.attributes.position, N = geo.attributes.normal, base = pos.length / 3;
      for (let i = 0; i < P.count; i++) {
        v.fromBufferAttribute(P, i).applyMatrix4(mm); n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
        pos.push(v.x, v.y, v.z); nor.push(n.x, n.y, n.z); colA.push(c.r, c.g, c.b);
        si.push(bone, 0, 0, 0); sw.push(1, 0, 0, 0);
      }
      const I = geo.index, out = gun ? idxGun : idxBody;
      if (I) for (let i = 0; i < I.count; i++) out.push(I.getX(i) + base); else for (let i = 0; i < P.count; i++) out.push(base + i);
      geo.dispose();
    }
    const PANTS = 0x56603b, SHIRT = 0x6c7b47, VEST = 0xb39a68, SKIN = 0xe6b088, HELM = 0x4d5a2d, BOOT = 0x2b241f, BELT = 0x3b3024;
    const cyl = (r0, r1, h, seg) => new THREE.CylinderGeometry(r0, r1, h, seg || 12, 1);
    const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
    const sph = (r, ws, hs) => new THREE.SphereGeometry(r, ws || 14, hs || 10);
    for (const sd of [1, -1]) {
      const bone = sd > 0 ? B.legL : B.legR, x = 0.105 * sd;
      add(cyl(0.088, 0.075, 0.8, 12), [x, 0.53, 0], null, null, PANTS, bone);
      add(sph(0.06, 10, 6), [x, 0.5, 0.06], null, [1.1, 0.9, 0.6], 0x48512f, bone);          // knee pad
      add(box(0.14, 0.13, 0.28), [x, 0.065, 0.045], null, null, BOOT, bone);
      add(box(0.15, 0.04, 0.3), [x, 0.015, 0.045], null, null, 0x1a1512, bone);              // sole
      // arms (hanging in the bind pose; the aim pose swings them forward)
      const arm = sd > 0 ? B.armL : B.armR, ax = 0.235 * sd;
      add(sph(0.075, 12, 8), [ax, 1.42, 0], null, null, SHIRT, arm);
      add(cyl(0.062, 0.052, 0.56, 10), [ax, 1.15, 0], null, null, SHIRT, arm);
      add(cyl(0.056, 0.056, 0.06, 10), [ax, 0.89, 0], null, null, 0x4a5530, arm);            // cuff
      add(sph(0.052, 10, 8), [ax, 0.84, 0], null, [1, 1.15, 1], SKIN, arm);
    }
    add(box(0.36, 0.2, 0.23), [0, 0.95, 0], null, null, PANTS, B.hips);
    add(box(0.38, 0.06, 0.25), [0, 1.04, 0], null, null, BELT, B.hips);
    add(box(0.06, 0.05, 0.02), [0, 1.04, 0.13], null, null, 0xc9b26a, B.hips);              // buckle
    add(new THREE.CapsuleGeometry(0.17, 0.24, 4, 12), [0, 1.24, 0], null, [1, 1, 0.74], SHIRT, B.chest);
    add(box(0.42, 0.34, 0.29), [0, 1.25, 0.005], null, null, VEST, B.chest);
    add(box(0.12, 0.1, 0.05), [0.1, 1.2, 0.16], null, null, 0x9c845a, B.chest);              // pockets
    add(box(0.12, 0.1, 0.05), [-0.1, 1.2, 0.16], null, null, 0x9c845a, B.chest);
    add(box(0.07, 0.05, 0.02), [0.1, 1.33, 0.155], null, null, 0xd8d0b0, B.chest);           // name tag
    add(box(0.3, 0.34, 0.15), [0, 1.27, -0.21], null, null, 0x59663a, B.chest);              // backpack
    add(cyl(0.11, 0.11, 0.1, 10), [0, 1.08, -0.27], [0, 0, PI / 2], [1, 2.4, 1], 0x4c5732, B.chest); // bedroll
    add(cyl(0.055, 0.06, 0.1, 10), [0, 1.47, 0], null, null, SKIN, B.chest);                 // neck
    // head + helmet
    add(sph(0.118, 16, 12), [0, 1.61, 0.005], null, [1, 1.05, 1.05], SKIN, B.head);
    add(sph(0.026, 8, 6), [0, 1.6, 0.122], null, null, 0xd9987a, B.head);                    // nose
    add(sph(0.017, 8, 6), [0.042, 1.635, 0.105], null, null, 0x1b1410, B.head);              // eyes
    add(sph(0.017, 8, 6), [-0.042, 1.635, 0.105], null, null, 0x1b1410, B.head);
    add(box(0.05, 0.012, 0.01), [0.042, 1.665, 0.107], null, null, 0x5a3a22, B.head);        // brows
    add(box(0.05, 0.012, 0.01), [-0.042, 1.665, 0.107], null, null, 0x5a3a22, B.head);
    add(box(0.06, 0.012, 0.01), [0, 1.565, 0.115], null, null, 0x9a4f40, B.head);            // a grin
    add(sph(0.03, 8, 6), [0.118, 1.61, 0], null, [0.6, 1, 1], SKIN, B.head);                // ears
    add(sph(0.03, 8, 6), [-0.118, 1.61, 0], null, [0.6, 1, 1], SKIN, B.head);
    add(new THREE.SphereGeometry(0.148, 18, 9, 0, TAU, 0, PI / 2), [0, 1.645, 0], null, [1, 0.92, 1.08], HELM, B.head);
    add(cyl(0.165, 0.168, 0.025, 18), [0, 1.645, 0.01], null, [1, 1, 1.1], 0x434e27, B.head);
    add(box(0.2, 0.025, 0.01), [0, 1.66, 0.155], null, null, 0x2f3720, B.head);              // helmet band
    // the blaster (material group 1: tinted by the weapon colour; dark parts stay dark)
    const gx = -0.07, gyy = 1.14;
    add(box(0.11, 0.13, 0.42), [gx, gyy, 0.36], null, null, 0xffffff, B.gun, true);
    add(cyl(0.04, 0.04, 0.22, 12), [gx, gyy + 0.02, 0.66], [PI / 2, 0, 0], null, 0xe8e8e8, B.gun, true);
    add(cyl(0.052, 0.052, 0.03, 12), [gx, gyy + 0.02, 0.77], [PI / 2, 0, 0], null, 0x333333, B.gun, true);
    add(cyl(0.05, 0.05, 0.22, 12), [gx, gyy + 0.105, 0.33], [PI / 2, 0, 0], null, 0xfff3b8, B.gun, true); // foam tank
    add(box(0.08, 0.1, 0.16), [gx, gyy - 0.02, 0.1], null, null, 0x3a3a3a, B.gun, true);    // stock
    add(box(0.05, 0.13, 0.06), [gx, gyy - 0.11, 0.26], [0.25, 0, 0], null, 0x2e2e2e, B.gun, true); // grip
    add(box(0.04, 0.06, 0.08), [gx, gyy + 0.085, 0.53], null, null, 0x2e2e2e, B.gun, true); // sight
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(colA, 3));
    geo.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(si, 4));
    geo.setAttribute("skinWeight", new THREE.Float32BufferAttribute(sw, 4));
    const all = idxBody.concat(idxGun);
    geo.setIndex(all);
    geo.addGroup(0, idxBody.length, 0);
    geo.addGroup(idxBody.length, idxGun.length, 1);
    const bodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0 });
    const gunMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.05, color: 0xff8a1f, emissive: 0x000000 });
    const mesh = new THREE.SkinnedMesh(geo, [bodyMat, gunMat]);
    mesh.name = "soldier"; mesh.castShadow = true; mesh.receiveShadow = false; mesh.frustumCulled = false;
    mesh.add(bones[0]);
    mesh.updateMatrixWorld(true);
    mesh.bind(new THREE.Skeleton(bones));
    const muzzle = new THREE.Object3D(); muzzle.name = "soldierMuzzle";
    muzzle.position.set(0, 0.02, 0.6); bones[B.gun].add(muzzle);
    // aim pose: shoulder quaternions that point each arm at its grip on the blaster (chest space)
    const down = new THREE.Vector3(0, -1, 0);
    const aimL = new THREE.Quaternion().setFromUnitVectors(down, new THREE.Vector3(-0.31, -0.3, 0.46).normalize());
    const aimR = new THREE.Quaternion().setFromUnitVectors(down, new THREE.Vector3(0.14, -0.42, 0.2).normalize());
    const upL = new THREE.Quaternion().setFromUnitVectors(down, new THREE.Vector3(0.35, 1, 0.1).normalize());
    const upR = new THREE.Quaternion().setFromUnitVectors(down, new THREE.Vector3(-0.35, 1, 0.1).normalize());
    const salR = new THREE.Quaternion().setFromUnitVectors(down, new THREE.Vector3(0.55, 0.55, 0.35).normalize());
    const tq = new THREE.Quaternion();
    const st = { phase: 0, fireK: 0, flinchK: 0, cheer: 0, cheerOn: false, salute: 0, saluteOn: false, down: 0, downOn: false, aimYaw: 0, aimT: 0, bodyYaw: 0, lean: 0, lx: 0, lz: 0 };
    function pose(dt, x, y, z, yaw, speed) {
      const b = bones;
      const moved = Math.hypot(x - st.lx, z - st.lz);
      st.lx = x; st.lz = z;
      if (moved < 1) st.phase += moved * 3.6;
      st.bodyYaw = yaw;
      b[0].position.set(x, y, z);
      b[0].rotation.set(-st.down * 1.35, yaw, 0, "YXZ");
      const walk = clamp(speed / 3, 0, 1) * (1 - st.down);
      const sw = Math.sin(st.phase) * 0.62 * walk;
      b[B.hips].position.y = 0.95 + Math.abs(Math.cos(st.phase)) * 0.045 * walk - st.down * 0.2;
      b[B.legL].rotation.set(sw, 0, 0.03);
      b[B.legR].rotation.set(-sw, 0, -0.03);
      st.fireK = Math.max(0, st.fireK - dt * 9);
      st.flinchK = Math.max(0, st.flinchK - dt * 3);
      st.cheer += ((st.cheerOn ? 1 : 0) - st.cheer) * Math.min(1, dt * 6);
      st.salute += ((st.saluteOn ? 1 : 0) - st.salute) * Math.min(1, dt * 6);
      st.down += ((st.downOn ? 1 : 0) - st.down) * Math.min(1, dt * 5);
      st.aimT -= dt;
      const twist = st.aimT > 0 ? clamp(wrap(st.aimYaw - yaw), -1.25, 1.25) : 0;
      st.lean += (twist - st.lean) * Math.min(1, dt * 14);
      b[B.chest].rotation.set(0.06 * walk - st.fireK * 0.12 - st.flinchK * 0.35, st.lean + Math.sin(st.phase) * 0.08 * walk, 0, "YXZ");
      b[B.head].rotation.set(-0.08 + st.flinchK * 0.2, -st.lean * 0.3, 0);
      // arms: aim <-> cheer (both up) <-> salute (right hand at the brim)
      tq.copy(aimL).slerp(upL, st.cheer); b[B.armL].quaternion.copy(tq);
      tq.copy(aimR).slerp(upR, st.cheer).slerp(salR, st.salute); b[B.armR].quaternion.copy(tq);
      b[B.gun].position.set(-0.07, 0.06 - st.cheer * 0.25, 0.2 - st.fireK * 0.06);
      b[B.gun].rotation.set(st.cheer * -0.9 - st.fireK * 0.08, 0, 0);
    }
    return {
      mesh, bones, muzzle, gunMat, pose, st,
      group: mesh,
      flinch() { st.flinchK = 1; },
      fired(yaw) { st.fireK = 1; st.aimYaw = yaw; st.aimT = 0.7; },
      cheer(on) { st.cheerOn = on !== false; },
      salute(on) { st.saluteOn = on !== false; },
      downed(on) { st.downOn = !!on; },
      setGun(hex) { gunMat.color.setHex(hex); gunMat.emissive.setHex(hex).multiplyScalar(0.12); },
    };
  }

  // =====================================================================================================
  // enemies: one platypus crowd; plush toys: a second crowd (pastel, sitting)
  // =====================================================================================================
  const crowd = createPlatypusCrowd(THREE, POOL, { castShadow: false });
  crowd.group.name = "defEnemies";
  const plushCrowd = createPlatypusCrowd(THREE, PLUSH, { castShadow: false });
  plushCrowd.group.name = "defPlush";
  group.add(crowd.group, plushCrowd.group);
  const enemies = [];
  for (let i = 0; i < POOL; i++) {
    enemies.push({ i, alive: false, active: false, targetable: false, x: 0, y: 0, z: 0, r: 0.5, yaw: 0, type: "", D: null, hp: 0, max: 1, speed: 1, scale: 1, tint: 0, paint: null,
      power: null, power2: null, shield: 0, route: null, ri: 0, tx: 0, tz: 0, state: "", t: 0, biteCd: 0, spitT: 0, spitTell: -1, slowT: 0, slowK: 1, hopT: 0, hopY: 0,
      dying: 0, spinV: 0, travelled: 0, pathLen: 1, buried: false, phT: 0, tpT: 0, flash: 0, lastW: null, immuneT: 0, anim: "", coins: 0, healT: 0, cloneOf: null, stuck: 0, px: 0, pz: 0, isBoss: false });
    crowd.hide(i);
  }
  const plush = [];
  for (let i = 0; i < PLUSH; i++) { plush.push({ on: false, x: 0, y: 0, z: 0, vy: 0, yaw: 0, spin: 0, scale: 1, t: 0, life: 6, tint: 0, settled: false }); plushCrowd.hide(i); }
  let plushNext = 0, plushMax = PLUSH;
  const targets = enemies.slice(); // the gun's target list (the boss is pushed on when it is on the field)

  // =====================================================================================================
  // props: one InstancedMesh per kind, drawn only while used
  // =====================================================================================================
  function pool(name, geo, mat, max) {
    const m = new THREE.InstancedMesh(geo, mat, max);
    m.name = name; m.frustumCulled = false; m.count = 0; m.visible = false;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.add(m);
    return { mesh: m, n: 0, max };
  }
  function poolPut(p, x, y, z, sx, sy, sz, ry, hex) {
    if (p.n >= p.max) return;
    e4.set(0, ry || 0, 0);
    m4.compose(v4.set(x, y, z), q4.setFromEuler(e4), s4.set(sx, sy, sz));
    p.mesh.setMatrixAt(p.n, m4);
    if (hex !== undefined && p.mesh.instanceColor !== undefined) p.mesh.setColorAt(p.n, col.setHex(hex));
    p.n++;
  }
  function poolEnd(p) {
    p.mesh.count = p.n; p.mesh.visible = p.n > 0;
    if (p.n > 0) { p.mesh.instanceMatrix.needsUpdate = true; if (p.mesh.instanceColor) p.mesh.instanceColor.needsUpdate = true; }
    p.n = 0;
  }
  const softMat = (hex, o) => new THREE.MeshStandardMaterial(Object.assign({ color: hex, roughness: 0.9, metalness: 0 }, o || {}));
  const pBall = pool("defSpit", new THREE.IcosahedronGeometry(0.2, 1), softMat(0xeaffd8, { emissive: 0x2a5a20, emissiveIntensity: 0.6 }), 16);
  const pMound = pool("defMound", new THREE.SphereGeometry(0.5, 10, 5, 0, TAU, 0, PI / 2), softMat(0x6e4e30, { flatShading: true }), 12);
  const pNade = pool("defGrenade", new THREE.SphereGeometry(0.16, 12, 8), softMat(0xff9ad5, { emissive: 0x80304f, emissiveIntensity: 0.5 }), 10);
  const pBubble = pool("defBubble", new THREE.SphereGeometry(1, 16, 10), new THREE.MeshBasicMaterial({ color: 0x8fe9ff, transparent: true, opacity: 0.28, depthWrite: false, blending: THREE.AdditiveBlending }), 40);
  const pCrown = pool("defCrown", new THREE.CylinderGeometry(0.16, 0.12, 0.14, 7, 1, true), softMat(0xffc83a, { metalness: 0.6, roughness: 0.3, emissive: 0x553300, side: THREE.DoubleSide }), 40);
  const pJet = pool("defJet", new THREE.BoxGeometry(0.28, 0.24, 0.14), softMat(0x8a8f9a, { metalness: 0.4, roughness: 0.5, emissive: 0x401800 }), 40);
  const pRing = pool("defRing", new THREE.RingGeometry(0.42, 0.55, 24).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75, depthWrite: false, side: THREE.DoubleSide }), 48);
  const pIce = pool("defIce", new THREE.BoxGeometry(0.26, 0.22, 0.26), new THREE.MeshStandardMaterial({ color: 0xcff6ff, transparent: true, opacity: 0.7, roughness: 0.1, metalness: 0.1, emissive: 0x225566 }), 40);
  // per-instance colour for the rings
  pRing.mesh.setColorAt(0, col.setHex(0xffffff)); pRing.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
  const POOLS = [pBall, pMound, pNade, pBubble, pCrown, pJet, pRing, pIce];

  // turrets: a sandbag ring + post (base) and a swivelling head with a barrel, 2 instances each
  const turret = buildTurrets();
  function buildTurrets() {
    const baseG = new THREE.CylinderGeometry(0.55, 0.65, 0.5, 14);
    baseG.translate(0, 0.25, 0);
    const post = new THREE.CylinderGeometry(0.1, 0.12, 0.6, 8); post.translate(0, 0.75, 0);
    const bg = mergeSimple([baseG, post], [0x7a6a48, 0x4d4d4d]);
    const head = new THREE.BoxGeometry(0.42, 0.3, 0.5); head.translate(0, 1.15, 0);
    const barrel = new THREE.CylinderGeometry(0.06, 0.06, 0.55, 10); barrel.rotateX(PI / 2); barrel.translate(0, 1.17, 0.45);
    const tank = new THREE.SphereGeometry(0.13, 10, 8); tank.translate(0, 1.36, -0.05);
    const hg = mergeSimple([head, barrel, tank], [0xdfe6ee, 0x3a3a3a, 0xff8a1f]);
    const bm = new THREE.InstancedMesh(bg, softMat(0xffffff, { vertexColors: true }), 2);
    const hm = new THREE.InstancedMesh(hg, softMat(0xffffff, { vertexColors: true, roughness: 0.5 }), 2);
    bm.name = "defTurretBase"; hm.name = "defTurretHead";
    bm.castShadow = hm.castShadow = true; bm.frustumCulled = hm.frustumCulled = false;
    bm.count = hm.count = 0; bm.visible = hm.visible = false;
    group.add(bm, hm);
    const list = [0, 1].map((k) => ({ k, on: false, x: 0, z: 0, y: 0, yaw: CAM_YAW + PI, cd: 0, mega: false }));
    return { bm, hm, list };
  }
  function mergeSimple(geos, hexes) {
    let nv = 0, ni = 0;
    for (const g of geos) { nv += g.attributes.position.count; ni += g.index.count; }
    const p = new Float32Array(nv * 3), n = new Float32Array(nv * 3), c = new Float32Array(nv * 3), idx = [];
    let o = 0;
    geos.forEach((g, k) => {
      col.setHex(hexes[k]);
      const P = g.attributes.position, N = g.attributes.normal;
      for (let i = 0; i < P.count; i++) { p.set([P.getX(i), P.getY(i), P.getZ(i)], (o + i) * 3); n.set([N.getX(i), N.getY(i), N.getZ(i)], (o + i) * 3); c.set([col.r, col.g, col.b], (o + i) * 3); }
      for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + o);
      o += P.count; g.dispose();
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(p, 3)); g.setAttribute("normal", new THREE.BufferAttribute(n, 3)); g.setAttribute("color", new THREE.BufferAttribute(c, 3));
    g.setIndex(idx);
    return g;
  }
  // the base shield dome (UPGRADES.shieldgen)
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 10, 0, TAU, 0, PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x7fd8ff, transparent: true, opacity: 0.14, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  dome.name = "defDome"; dome.visible = false;
  dome.position.set(BASE.cx, 0, BASE.cz);
  dome.scale.set((BASE.x1 - BASE.x0) * 0.62, 7.5, (BASE.z1 - BASE.z0) * 0.72);
  group.add(dome);
  let domeFlash = 0;

  // =====================================================================================================
  // armory helpers
  // =====================================================================================================
  const upLvl = (id) => { const u = upgradeById(id); return u ? A.up(u.slot) : 0; };
  const upStats = (id) => { const u = upgradeById(id), l = u ? A.up(u.slot) : 0; return u && l > 0 ? u.levels[Math.min(l, u.levels.length) - 1] : null; };
  function owned() {
    const list = [];
    for (let i = 0; i < WEAPONS.length; i++) { const w = WEAPONS[i]; if (w.tier <= TIER && A.owns(w.bit)) list.push(w); }
    while (list.length > 5) list.shift(); // the best five (the catalog is ordered weakest -> strongest)
    return list;
  }
  let pending = 0;
  function commit() { if (pending > 0) { A.earn(pending, { durable: true }); pending = 0; } }

  // =====================================================================================================
  // HUD (cached: setters only touch the DOM on change)
  // =====================================================================================================
  let hudCoins = -1, hudBase = -1, hudLeft = -1, armed = false;
  function paintCoins() { const c = A.coins + pending; if (c !== hudCoins) { const up = hudCoins >= 0 && c > hudCoins; hudCoins = c; ui.setCoins(c); if (up && ui.addCoins) ui.addCoins(0); } }
  function paintBase() {
    const h = Math.ceil(baseHp);
    if (h === hudBase) return;
    hudBase = h;
    ui.setExcitement(baseHp / baseMax, BASE.name + " " + h + " / " + baseMax);
  }
  // (touch: no "left" chip; on a phone it sat under the objective line, which already says "N platypie left")
  function paintLeft() { const l = wave.left; if (l !== hudLeft) { hudLeft = l; ui.setArmy(wave.running && !ctx.touch ? l : null, "Platypie left"); if (dk.onLeftChange) dk.onLeftChange(l); } }
  function paintTricks() {
    const list = owned();
    if (!armed) { ui.setTricks(null); return; }
    // one short word per button (five long names like "Cushion Rocket" + "Rainbow Minigun" pushed the phone's second
    // row of weapon buttons onto the move stick): "Pea", "Laser", "Freeze", "Rocket", "Minigun", "Eraser"
    // layout "right": on touch the row wraps inside the right 55 % of the screen (a 4-5 button row reached over the stick)
    ui.setTricks(list.map((w) => ({ label: w.name.replace(/ (Shooter|Rifle|Shotgun|Blaster|Launcher|Ray)$/, "").replace(/^.* /, "") })), { layout: "right" });
    for (let i = 0; i < list.length; i++) ui.setTrickState(i, { want: list[i] === weapon });
  }

  // =====================================================================================================
  // weapons + firing
  // =====================================================================================================
  let weapon = WEAPONS[0], wantWeapon = null;
  function selectWeapon(id, quiet) {
    const w = weaponById(id);
    if (!w || w.tier > TIER || !A.owns(w.bit)) return false;
    weapon = w; wantWeapon = w.id;
    avatar.setGun(w.color);
    if (armed) {
      ab.shoot.enable({ rate: w.rate, range: w.range, auto: true, muzzle: avatar.muzzle, targets });
      ab.shoot.onFire = onFire;
      paintTricks();
      if (!quiet) { S.equip(); ui.hint(w.name + "!", 1.2); }
    }
    return true;
  }
  function bestWeapon() { const l = owned(); return l.length ? l[l.length - 1] : WEAPONS[0]; }
  // ray hits, sorted by distance (no allocation: fixed arrays)
  const HIT_E = new Array(64), HIT_D = new Float32Array(64);
  let hitN = 0;
  function rayHits(ox, oz, dx, dz, range, pad) {
    hitN = 0;
    for (let i = 0; i < targets.length; i++) {
      const e = targets[i];
      if (!e.alive || e.targetable === false) continue;
      const rx = e.x - ox, rz = e.z - oz, proj = rx * dx + rz * dz;
      if (proj < -e.r || proj > range + e.r) continue;
      const perp2 = rx * rx + rz * rz - proj * proj, rr = e.r + pad;
      if (perp2 > rr * rr) continue;
      // insertion sort by distance
      let k = hitN;
      while (k > 0 && HIT_D[k - 1] > proj) { HIT_E[k] = HIT_E[k - 1]; HIT_D[k] = HIT_D[k - 1]; k--; }
      HIT_E[k] = e; HIT_D[k] = proj;
      if (hitN < 63) hitN++;
    }
    return hitN;
  }
  const RAINBOW = [0xff4d4d, 0xffa23a, 0xffe14a, 0x5dff7a, 0x4ad8ff, 0x8a6bff, 0xff5ad2];
  let rainbowI = 0, fxBudget = 0;
  function onFire(org, dx, dz, target, dist) {
    const w = weapon;
    const yaw = Math.atan2(dx, dz);
    avatar.fired(yaw);
    FX("muzzleFlash", org, dx, dz, w.splash || w.pellets ? 1.2 : 0.8);
    S.shot(w.sfx, 0);
    const ox = player.x, oz = player.z;
    const pellets = w.pellets || 1;
    for (let p = 0; p < pellets; p++) {
      let ddx = dx, ddz = dz;
      if (pellets > 1) { const a = yaw + (p / (pellets - 1) - 0.5) * (w.spread || 0.5) + (Math.random() - 0.5) * 0.06; ddx = Math.sin(a); ddz = Math.cos(a); }
      const n = rayHits(ox, oz, ddx, ddz, w.range, pellets > 1 ? 0.15 : 0.35);
      const maxHits = 1 + (w.pierce || 0);
      let endD = w.range, hits = 0;
      for (let k = 0; k < n && hits < maxHits; k++) {
        const e = HIT_E[k];
        if (!e.alive) continue;
        hits++;
        endD = HIT_D[k];
        if (w.splash) { splash(ox + ddx * endD, oz + ddz * endD, w.splash, w.dmg, w, e); break; }
        damage(e, w.dmg, w);
      }
      if (!hits && w.splash) { endD = Math.min(w.range, dist || w.range); splash(ox + ddx * endD, oz + ddz * endD, w.splash, w.dmg, w, null); }
      P3.x = ox + ddx * endD; P3.z = oz + ddz * endD; P3.y = gy(P3.x, P3.z) + 0.45;
      const c = w.rainbow ? RAINBOW[(rainbowI++) % RAINBOW.length] : w.color;
      FX("tracer", org, P3, w.beam ? 400 : w.splash ? 45 : 110, c);
      if (w.beam) { FX("tracer", org, P3, 380, 0xff9af0); }
      if (hits && fxBudget < 6) { fxBudget++; FX("sparkle", P3, c, 4); }
    }
  }
  function splash(x, z, r, dmg, w, direct) {
    FX("cushionPuff", x, gy(x, z) + 0.3, z, Math.min(1.2, r / 2));
    FX("ring", x, z, w ? w.color : 0xffffff, gy(x, z) + 0.05);
    S.whump(panOf(x, z), r > 2);
    for (let i = 0; i < targets.length; i++) {
      const e = targets[i];
      if (!e.alive || (e.D && e.D.noSplash)) continue;
      const d = Math.hypot(e.x - x, e.z - z);
      if (d > r + e.r) continue;
      damage(e, e === direct ? dmg : dmg * (d < r * 0.5 ? 1 : 0.6), w);
    }
  }
  // the one place an enemy (or the boss) takes damage
  function damage(e, dmg, w) {
    if (!e.alive || dmg <= 0) return;
    if (e.isBoss) { bossDamage(dmg, w); return; }
    if (e.power === "prism" || e.power2 === "prism") {
      if (w && e.lastW === w && e.immuneT > 0) { S.block(panOf(e.x, e.z)); e.flash = 0.08; return; }
      if (w && e.lastW !== w) { e.lastW = w; e.immuneT = POWERUPS.prism.immune; }
    }
    if (e.shield > 0) { const s = Math.min(e.shield, dmg); e.shield -= s; dmg -= s; S.block(panOf(e.x, e.z)); if (e.shield <= 0) { P3.x = e.x; P3.y = e.y + 0.5 * e.scale; P3.z = e.z; FX("sparkle", P3, 0x8fe9ff, 10); } if (dmg <= 0) { e.flash = 0.06; return; } }
    e.hp -= dmg;
    e.flash = 0.09;
    if (w && w.slow) { e.slowT = w.slow.t; e.slowK = w.slow.k; }
    S.hit(panOf(e.x, e.z));
    if (e.hp <= 0) defeat(e, true);
  }
  function defeat(e, pay) {
    if (!e.alive) return;
    e.alive = false; e.targetable = false;
    e.state = "dying"; e.dying = 0; e.spinV = 14;
    let c = 0;
    if (pay) {
      let mult = 1;
      if (e.power) mult *= POWERUPS[e.power].mult;
      if (e.power2) mult *= POWERUPS[e.power2].mult;
      const mg = upStats("magnet");
      c = Math.max(1, Math.round(e.D.coins * mult * (1 + (mg ? mg.bonus : 0))));
      e.coins = c;
      pending += c;
      wave.earned += c;
    } else e.coins = 0;
    if (e.D.split && pay) {
      for (let k = 0; k < e.D.split.n; k++) {
        const h = spawnAt(e.D.split.into, e.x + (k ? 0.6 : -0.6), e.z + 0.3, { route: null, tx: e.tx, tz: e.tz, quiet: true });
        if (h) { wave.left++; wave.total++; }
      }
    }
    if (e.cloneOf) { cloneDown(); }
    if (dk.onDefeat) dk.onDefeat(e, c);
  }
  function poofNow(e) {
    crowd.hide(e.i);
    e.active = false; e.anim = "";
    P3.x = e.x; P3.y = e.y + 0.35 * e.scale; P3.z = e.z;
    FX("confetti", P3, null, Math.round(14 + 6 * e.scale));
    if (e.coins > 0) {
      FX("coinSparkle", P3);
      ctx.project(v4.set(e.x, e.y + 0.9 * e.scale, e.z), SCR);
      if (SCR.visible) ui.floatText("+" + e.coins, SCR.x, SCR.y);
      S.coin(e.coins);
    }
    S.poof(panOf(e.x, e.z), e.scale > 1.6);
    addPlush(e.x, e.y, e.z, e.yaw, e.scale, e.tint, e.paint);
    if (wave.running) { wave.left = Math.max(0, wave.left - 1); }
  }
  function addPlush(x, y, z, yaw, scale, tint, paint) {
    let p = null, k = -1;
    for (let n = 0; n < plushMax; n++) { const j = (plushNext + n) % plushMax; if (!plush[j].on) { k = j; break; } }
    if (k < 0) { k = plushNext % plushMax; }
    plushNext = (k + 1) % plushMax;
    p = plush[k];
    p.on = true; p.x = x; p.y = y + 0.2; p.z = z; p.vy = 3.2 + Math.random(); p.yaw = yaw; p.spin = (Math.random() - 0.5) * 8;
    p.scale = scale * 0.85; p.t = 0; p.life = 6; p.settled = false; // 0.62 read as grey crumbs from the high camera
    // pastel: the platypus's own colour, lightened, with white "stitch" stripes
    col.setHex(tint).lerp(C_WHITE, 0.45); p.tint = col.getHex();
    plushCrowd.paint(k, paint === null || paint === undefined ? 0xffffff : col.setHex(paint).lerp(C_WHITE, 0.35).getHex());
    plushCrowd.anim(k, "sit", 0);
    plushCrowd.fade(k, 1);
  }
  const C_WHITE = new THREE.Color(0xffffff);

  // =====================================================================================================
  // spawning + the enemy brain
  // =====================================================================================================
  let spawnRR = 0;
  function freeEnemy() { for (let i = 0; i < POOL; i++) if (!enemies[i].active) return enemies[i]; return null; }
  function aliveCount() { let n = 0; for (let i = 0; i < POOL; i++) if (enemies[i].alive) n++; return n; }
  function attackSpot(e, face, slot) {
    const f = face || "south", a = slot ? slot[0] : null, b = slot ? slot[1] : null;
    const R = Math.random();
    if (f === "south") { e.tx = (a === null ? BASE.x0 + 0.6 : a) + R * ((b === null ? BASE.x1 - 0.6 : b) - (a === null ? BASE.x0 + 0.6 : a)); e.tz = BASE.z0 - 0.75; }
    else if (f === "north") { e.tx = (a === null ? BASE.x0 + 0.6 : a) + R * ((b === null ? BASE.x1 - 0.6 : b) - (a === null ? BASE.x0 + 0.6 : a)); e.tz = BASE.z1 + 0.75; }
    else if (f === "east") { e.tz = (a === null ? BASE.z0 + 0.6 : a) + R * ((b === null ? BASE.z1 - 0.6 : b) - (a === null ? BASE.z0 + 0.6 : a)); e.tx = BASE.x1 + 0.75; }
    else { e.tz = (a === null ? BASE.z0 + 0.6 : a) + R * ((b === null ? BASE.z1 - 0.6 : b) - (a === null ? BASE.z0 + 0.6 : a)); e.tx = BASE.x0 - 0.75; }
  }
  // o: { power, power2, route (array | null), face, slot, tx, tz, quiet }
  function spawnAt(type, x, z, o) {
    const D = ENEMIES[type];
    if (!D) return null;
    const e = freeEnemy();
    if (!e) return null;
    o = o || {};
    e.active = true; e.alive = true; e.type = type; e.D = D;
    e.power = o.power || null; e.power2 = o.power2 || null;
    const giant = e.power === "giant" || e.power2 === "giant";
    e.max = e.hp = D.hp * (giant ? POWERUPS.giant.hp : 1);
    e.shield = (e.power === "shield" || e.power2 === "shield") ? e.max * POWERUPS.shield.absorb : 0;
    e.scale = D.scale * (giant ? POWERUPS.giant.scale : 1);
    e.r = 0.42 * e.scale + 0.08;
    e.speed = D.speed * ((e.power === "boots" || e.power2 === "boots") ? POWERUPS.boots.speed : 1) * (0.92 + Math.random() * 0.16);
    e.tint = D.tint; e.paint = D.paint;
    e.x = x + (Math.random() - 0.5) * 0.8; e.z = z + (Math.random() - 0.5) * 0.8; e.y = gy(e.x, e.z);
    e.px = e.x; e.pz = e.z; e.stuck = 0;
    e.route = o.route === undefined ? null : o.route; e.ri = 0;
    if (o.tx !== undefined) { e.tx = o.tx; e.tz = o.tz; } else attackSpot(e, o.face, o.slot);
    e.yaw = Math.atan2(e.tx - e.x, e.tz - e.z);
    e.state = "walk"; e.t = 0; e.biteCd = 0.6; e.spitT = 1 + Math.random() * 1.5; e.spitTell = -1;
    e.slowT = 0; e.slowK = 1; e.hopT = Math.random(); e.hopY = 0; e.dying = 0; e.spinV = 0; e.flash = 0; e.lastW = null; e.immuneT = 0;
    e.phT = Math.random() * 3; e.tpT = (D.teleport ? D.teleport.every : 0) * (0.5 + Math.random() * 0.5); e.healT = Math.random();
    e.coins = 0; e.cloneOf = o.cloneOf || null; e.anim = "";
    e.targetable = true; e.buried = false;
    // path length for the digger's burrow window
    let L = 0, px = e.x, pz = e.z;
    if (e.route) for (let k = 0; k < e.route.length; k++) { L += Math.hypot(e.route[k].x - px, e.route[k].z - pz); px = e.route[k].x; pz = e.route[k].z; }
    L += Math.hypot(e.tx - px, e.tz - pz);
    e.pathLen = Math.max(1, L); e.travelled = 0;
    crowd.paint(e.i, e.paint);
    crowd.fade(e.i, 1);
    setAnim(e, D.run || e.power === "boots" ? "run" : "walk");
    crowd.set(e.i, e.x, e.y, e.z, e.yaw, 0.01, e.tint);
    e.popIn = 0;
    if (!o.quiet) { FX("dust", e.x, e.y + 0.05, e.z, 0.5); }
    return e;
  }
  function spawn(type, x, z, o) { return spawnAt(type, x, z, o); }
  function spawnFrom(type, si, power, power2) {
    const sp = SPAWNS[si] || SPAWNS[0];
    if (!sp) return null;
    return spawnAt(type, sp.x, sp.z, { route: sp.route || null, face: sp.face, slot: sp.slot, power, power2 });
  }
  function setAnim(e, name) { if (e.anim !== name) { e.anim = name; crowd.anim(e.i, name); } }
  function baseDist(x, z) {
    const dx = Math.max(BASE.x0 - x, 0, x - BASE.x1), dz = Math.max(BASE.z0 - z, 0, z - BASE.z1);
    return Math.hypot(dx, dz);
  }
  let soldierDown = false, downT = 0;
  const playerOk = () => health.on && !health.dead && !soldierDown && player.enabled;
  function stepEnemy(e, dt, t) {
    const D = e.D;
    if (e.flash > 0) e.flash -= dt;
    if (e.immuneT > 0) e.immuneT -= dt;
    if (e.popIn < 1) e.popIn = Math.min(1, e.popIn + dt * 4);
    let sp = e.speed;
    if (e.slowT > 0) { e.slowT -= dt; sp *= e.slowK; }
    // regen / heal auras
    if ((e.power === "heal" || e.power2 === "heal") && e.hp < e.max) e.hp = Math.min(e.max, e.hp + POWERUPS.heal.regen * dt);
    if (D.heal || e.power === "heal" || e.power2 === "heal") {
      const rate = D.heal ? D.heal.rate : POWERUPS.heal.regen, R = D.heal ? D.heal.r : POWERUPS.heal.r;
      e.healT -= dt;
      let healed = false;
      for (let k = 0; k < POOL; k++) {
        const o = enemies[k];
        if (o === e || !o.alive || o.hp >= o.max) continue;
        if ((o.x - e.x) * (o.x - e.x) + (o.z - e.z) * (o.z - e.z) > R * R) continue;
        o.hp = Math.min(o.max, o.hp + rate * dt); healed = true;
      }
      if (healed && e.healT <= 0) { e.healT = 1.4; P3.x = e.x; P3.y = e.y + 0.6; P3.z = e.z; FX("hearts", P3, 2); S.heal(panOf(e.x, e.z)); }
    }
    // phantom: unhittable part of every period
    if (D.phase) {
      e.phT += dt;
      const ph = e.phT % D.phase.period, faded = ph > D.phase.period - D.phase.off;
      e.targetable = !faded && !e.buried;
      crowd.fade(e.i, faded ? 0.3 : 1);
    }
    // glitch teleport forward
    if (D.teleport) {
      e.tpT -= dt;
      if (e.tpT <= 0) {
        e.tpT = D.teleport.every;
        const dx = (e.route && e.ri < e.route.length ? e.route[e.ri].x : e.tx) - e.x, dz = (e.route && e.ri < e.route.length ? e.route[e.ri].z : e.tz) - e.z, d = Math.hypot(dx, dz);
        if (d > 1.5) { const k = Math.min(D.teleport.dist, d - 1) / d; P3.x = e.x; P3.y = e.y + 0.4; P3.z = e.z; FX("sparkle", P3, 0xff2bd6, 6); e.x += dx * k; e.z += dz * k; e.flash = 0.15; S.glitch(panOf(e.x, e.z)); }
      }
    }
    // ---- where to go
    let gx = e.tx, gz = e.tz, mode = "base";
    const jet = e.power === "jet" || e.power2 === "jet";
    if (!jet && e.route && e.ri < e.route.length) { gx = e.route[e.ri].x; gz = e.route[e.ri].z; mode = "route"; }
    const pdx = player.x - e.x, pdz = player.z - e.z, pd = Math.hypot(pdx, pdz);
    const canSee = playerOk() && !e.buried;
    if (D.spit && canSee && pd < D.spit.notice) mode = "spit";
    else if (D.bite && canSee && pd < 2.3 + e.r && !jet) mode = "bite";
    const atBase = baseDist(e.x, e.z) < e.r + 0.45;
    if (mode === "base" && atBase) mode = "nibble";
    // ---- act
    let mvx = 0, mvz = 0;
    if (mode === "spit") {
      e.yaw += wrap(Math.atan2(pdx, pdz) - e.yaw) * Math.min(1, dt * 6);
      if (pd > D.spit.range) { mvx = pdx / pd; mvz = pdz / pd; }
      if (e.spitTell >= 0) {
        e.spitTell -= dt;
        setAnim(e, "attack");
        if (e.spitTell < 0) { launchSpit(e, player.x, player.z); e.spitT = D.spit.every; }
      } else {
        e.spitT -= dt;
        if (e.spitT <= 0 && pd <= D.spit.range + 1.5) { e.spitTell = D.spit.tell; S.spitTell(panOf(e.x, e.z)); P3.x = e.x; P3.y = e.y + 0.5; P3.z = e.z; P3b.x = player.x; P3b.y = player.y + 0.6; P3b.z = player.z; FX("telegraph", P3, P3b, D.spit.tell, 0x7dff6a); }
        else setAnim(e, mvx || mvz ? "walk" : "idle");
      }
    } else if (mode === "bite") {
      e.yaw += wrap(Math.atan2(pdx, pdz) - e.yaw) * Math.min(1, dt * 8);
      if (pd > e.r + 0.5) { mvx = pdx / pd; mvz = pdz / pd; setAnim(e, D.run ? "run" : "walk"); }
      e.biteCd -= dt;
      if (pd < e.r + 0.75 && e.biteCd <= 0) {
        e.biteCd = 1.4; setAnim(e, "attack");
        if (health.damage(D.bite || 1, { x: e.x, z: e.z, kind: "melee", knock: 3.5 })) { avatar.flinch(); P3.x = player.x; P3.y = player.y + 1.1; P3.z = player.z; FX("sparkle", P3, 0xffffff, 6); }
      }
    } else if (mode === "nibble") {
      e.yaw += wrap(Math.atan2(BASE.cx - e.x, BASE.cz - e.z) - e.yaw) * Math.min(1, dt * 4);
      if (D.boom) { baseHit(D.boom, e.x, e.z); P3.x = e.x; P3.y = e.y + 0.5; P3.z = e.z; FX("cushionPuff", e.x, e.y + 0.5, e.z, 1); S.whump(panOf(e.x, e.z), true); e.coins = 0; e.alive = false; e.targetable = false; e.state = "dying"; e.dying = 0.3; e.spinV = 0; return; }
      setAnim(e, "eat");
      baseHit(D.dps * dt, e.x, e.z);
      if (Math.random() < dt * 2) S.nibble(panOf(e.x, e.z));
    } else {
      const dx = gx - e.x, dz = gz - e.z, d = Math.hypot(dx, dz);
      if (mode === "route" && d < 1.2) e.ri++;
      if (d > 0.05) { mvx = dx / d; mvz = dz / d; }
      setAnim(e, D.run || e.power === "boots" ? "run" : "walk");
    }
    if (mvx || mvz) {
      const step = sp * dt;
      e.x += mvx * step; e.z += mvz * step;
      e.travelled += step;
      if (mode !== "spit" && mode !== "bite") e.yaw += wrap(Math.atan2(mvx, mvz) - e.yaw) * Math.min(1, dt * 7);
    }
    // ---- separation + the world
    for (let k = 0; k < POOL; k++) {
      const o = enemies[k];
      if (o === e || !o.active || o.buried) continue;
      const dx = e.x - o.x, dz = e.z - o.z, rr = (e.r + o.r) * 0.85, d2 = dx * dx + dz * dz;
      if (d2 >= rr * rr || d2 < 1e-6) continue;
      const d = Math.sqrt(d2), push = (rr - d) * 0.5;
      e.x += (dx / d) * push; e.z += (dz / d) * push;
    }
    if (!jet) {
      const C = world && world.colliders;
      if (C) for (let k = 0; k < C.length; k++) {
        const c = C[k];
        if (c.on === false) continue;
        const dx = e.x - c.x, dz = e.z - c.z, rr = c.r + e.r * 0.8, d2 = dx * dx + dz * dz;
        if (d2 >= rr * rr || d2 < 1e-6) continue;
        const d = Math.sqrt(d2);
        // slide round it (sideways along the way it wants to go)
        e.x = c.x + (dx / d) * rr; e.z = c.z + (dz / d) * rr;
      }
      if (world && world.confine) world.confine(e, Math.max(0.42, e.r * 0.8));
    }
    // stuck (pushed back by a wall or a crowd at a corner): try the next waypoint, then slide sideways
    if (mode === "route" || mode === "base") {
      const moved = Math.hypot(e.x - e.px, e.z - e.pz);
      e.stuck = moved < sp * dt * 0.25 ? e.stuck + dt : Math.max(0, e.stuck - dt);
      if (e.stuck > 1.2) { e.stuck = 0; if (mode === "route") e.ri++; else { e.x += Math.cos(e.yaw) * 0.6; e.z -= Math.sin(e.yaw) * 0.6; } }
    }
    e.px = e.x; e.pz = e.z;
    // ---- height: ground, hop, jet
    const ground = gy(e.x, e.z);
    let y = ground;
    if (D.hop) { e.hopT += dt / D.hop.every; const k = e.hopT % 1; y += Math.sin(k * PI) * D.hop.h * (mvx || mvz ? 1 : 0.2); }
    if (jet) y += POWERUPS.jet.fly + Math.sin(t * 3 + e.i) * 0.15;
    e.y = y;
    // ---- the digger: under the ground for the middle of its path
    if (D.dig) {
      const f = e.travelled / e.pathLen, under = f > D.dig[0] && f < D.dig[1] && mode !== "nibble";
      if (under !== e.buried) {
        e.buried = under; e.targetable = !under;
        P3.x = e.x; P3.y = ground + 0.1; P3.z = e.z;
        FX("dust", e.x, ground + 0.05, e.z, 0.9);
        if (!under) S.popUp(panOf(e.x, e.z));
      }
      if (e.buried) { crowd.hide(e.i); e.anim = ""; poolPut(pMound, e.x, ground - 0.05, e.z, 0.7 + 0.08 * Math.sin(t * 9 + e.i), 0.5, 0.7, 0); if (Math.random() < dt * 5) FX("dust", e.x, ground + 0.05, e.z, 0.3); return; }
    }
    drawEnemy(e, t);
  }
  function drawEnemy(e, t) {
    let tint = e.tint;
    if (e.D.rainbow) tint = col.setHSL((t * 0.25 + e.i * 0.1) % 1, 0.85, 0.55).getHex();
    if (e.flash > 0) tint = 0xffffff;
    else if (e.slowT > 0) tint = col.setHex(tint).lerp(C_ICE, 0.55).getHex();
    const wob = e.state === "dying" ? e.dying * e.spinV : (e.anim === "eat" ? Math.sin(t * 18 + e.i) * 0.12 : 0);
    const sc = e.scale * (e.state === "dying" ? 1 + Math.sin(e.dying * 20) * 0.08 : e.popIn * (1.15 - 0.15 * e.popIn));
    crowd.set(e.i, e.x, e.y, e.z, e.yaw + wob, sc, tint);
    if (e.state === "dying") return;
    // power props
    const p1 = e.power, p2 = e.power2;
    if (p1 || p2) poolPut(pRing, e.x, gy(e.x, e.z) + 0.04, e.z, e.scale * 1.1, 1, e.scale * 1.1, 0, POWERUPS[p1 || p2].color);
    if (e.shield > 0) poolPut(pBubble, e.x, e.y + 0.32 * e.scale, e.z, 0.72 * e.scale, 0.62 * e.scale, 0.85 * e.scale, 0);
    if (p1 === "giant" || p2 === "giant") poolPut(pCrown, e.x + Math.sin(e.yaw) * 0.3 * e.scale, e.y + 0.42 * e.scale, e.z + Math.cos(e.yaw) * 0.3 * e.scale, e.scale * 0.8, e.scale * 0.8, e.scale * 0.8, e.yaw);
    if (p1 === "jet" || p2 === "jet") poolPut(pJet, e.x - Math.sin(e.yaw) * 0.12 * e.scale, e.y + 0.33 * e.scale, e.z - Math.cos(e.yaw) * 0.12 * e.scale, e.scale, e.scale, e.scale, e.yaw);
    if (e.slowT > 0) poolPut(pIce, e.x + Math.sin(e.yaw) * 0.3 * e.scale, e.y + 0.36 * e.scale, e.z + Math.cos(e.yaw) * 0.3 * e.scale, e.scale, e.scale, e.scale, e.yaw);
    if ((p1 === "jet" || p2 === "jet") && Math.random() < 0.3) FX("smoke", e.x, e.y + 0.2, e.z, 0.3, 0.6);
    if ((p1 === "boots" || p2 === "boots") && Math.random() < 0.15) { P3.x = e.x; P3.y = e.y + 0.05; P3.z = e.z; FX("sparkle", P3, 0xffe04a, 2); }
  }
  const C_ICE = new THREE.Color(0xbff4ff);
  // spit: a fluff ball flies to where the soldier was; 1 heart if he is still there
  const spits = [];
  for (let i = 0; i < 16; i++) spits.push({ on: false, x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: 0, tx: 0, tz: 0, t: 0, dur: 1 });
  function launchSpit(e, tx, tz) {
    let s = null;
    for (let i = 0; i < spits.length; i++) if (!spits[i].on) { s = spits[i]; break; }
    if (!s) return;
    s.on = true; s.fx = e.x + Math.sin(e.yaw) * 0.45 * e.scale; s.fz = e.z + Math.cos(e.yaw) * 0.45 * e.scale; s.fy = e.y + 0.35 * e.scale;
    s.tx = tx; s.tz = tz; s.t = 0;
    s.dur = Math.max(0.35, Math.hypot(tx - s.fx, tz - s.fz) / (e.D.spit ? e.D.spit.speed : 11));
    S.spit(panOf(e.x, e.z));
  }
  function stepSpits(dt) {
    for (let i = 0; i < spits.length; i++) {
      const s = spits[i];
      if (!s.on) continue;
      s.t += dt;
      const k = Math.min(1, s.t / s.dur);
      s.x = s.fx + (s.tx - s.fx) * k; s.z = s.fz + (s.tz - s.fz) * k;
      s.y = s.fy + (gy(s.tx, s.tz) + 0.6 - s.fy) * k + 1.2 * 4 * k * (1 - k);
      poolPut(pBall, s.x, s.y, s.z, 1, 1, 1, s.t * 6);
      if (k >= 1) {
        s.on = false;
        P3.x = s.x; P3.y = s.y; P3.z = s.z;
        FX("cushionPuff", s.x, s.y, s.z, 0.5);
        S.splat(panOf(s.x, s.z));
        if (Math.hypot(player.x - s.x, player.z - s.z) < 0.95 && player.y < s.y + 0.6) {
          if (health.damage(1, { x: s.fx, z: s.fz, kind: "bullet", knock: 2 })) avatar.flinch();
        }
      }
    }
  }

  // =====================================================================================================
  // grenades (the potion slot)
  // =====================================================================================================
  const nades = [];
  for (let i = 0; i < 10; i++) nades.push({ on: false, x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: 0, tx: 0, ty: 0, tz: 0, t: 0, dur: 1, apex: 1.5, target: null });
  function onThrow(from, to, flight, apex, target) {
    let n = null;
    for (let i = 0; i < nades.length; i++) if (!nades[i].on) { n = nades[i]; break; }
    if (!n) return;
    n.on = true; n.fx = from.x; n.fy = from.y; n.fz = from.z; n.tx = to.x; n.ty = to.y; n.tz = to.z; n.t = 0; n.dur = flight; n.apex = apex;
    const st = upStats("grenades");
    n.target = st && st.sticky && target && target.alive ? target : null;
    audioCall("throwWhoosh");
    avatar.fired(Math.atan2(to.x - player.x, to.z - player.z));
  }
  function stepNades(dt) {
    for (let i = 0; i < nades.length; i++) {
      const n = nades[i];
      if (!n.on) continue;
      n.t += dt;
      const k = Math.min(1, n.t / n.dur);
      if (n.target && n.target.alive) { n.tx = n.target.x; n.tz = n.target.z; n.ty = n.target.y + 0.3; }
      n.x = n.fx + (n.tx - n.fx) * k; n.z = n.fz + (n.tz - n.fz) * k; n.y = ab.arcY(n.fy, n.ty, n.apex, k);
      poolPut(pNade, n.x, n.y, n.z, 1, 1, 1, n.t * 9);
      if (k >= 1) { n.on = false; boomNade(n.tx, n.tz); }
    }
  }
  function boomNade(x, z) {
    const st = upStats("grenades") || UPGRADES[0].levels[0];
    const bh = upLvl("blackhole") > 0 ? upgradeById("blackhole").levels[0] : null;
    if (bh) {
      // pull everything in, then poof
      for (let i = 0; i < POOL; i++) {
        const e = enemies[i];
        if (!e.alive || e.D.noSplash) continue;
        const d = Math.hypot(e.x - x, e.z - z);
        if (d > bh.pull || d < 0.01) continue;
        const k = Math.min(1, 0.7 * (bh.pull - d) / bh.pull + 0.3);
        e.x += (x - e.x) * k; e.z += (z - e.z) * k;
      }
      FX("shockRing", x, z, 8, bh.pull, 0x7a3cff);
    }
    splash(x, z, bh ? 2.8 : st.r, bh ? bh.dmg : st.dmg, WG, null);
    P3.x = x; P3.y = gy(x, z) + 0.3; P3.z = z;
    FX("confetti", P3, null, 30);
    ctx.cinema.shake(0.01, 0.25);
  }
  const WG = { id: "grenade", color: 0xff9ad5 }; // the "weapon" splash damage is credited to (prism)
  function grenadeCount() { const s = upStats("grenades"); return s ? s.count : 0; }
  function armGrenades() {
    const n = grenadeCount();
    if (!armed || n <= 0) { ab.potion.disable(); ab.potion.onThrow = null; return; }
    ab.potion.enable({ count: n, max: n, cooldown: 0.5, range: [2, 13], flight: [0.5, 0.9], splash: (upStats("grenades") || {}).r || 2.5, targets });
    ab.potion.onThrow = onThrow;
    ab.potion.onEmpty = () => ui.hint("No grenades left! You get more next wave.", 1.6);
  }

  // =====================================================================================================
  // turrets
  // =====================================================================================================
  function armTurrets() {
    const st = upStats("turret");
    const n = st ? Math.min(st.count, PADS.length) : 0;
    for (let k = 0; k < 2; k++) {
      const T = turret.list[k];
      T.on = k < n;
      if (T.on) { T.x = PADS[k].x; T.z = PADS[k].z; T.y = gy(T.x, T.z); T.mega = !!(st.mega && k < st.mega); }
    }
    turret.bm.count = turret.hm.count = n;
    turret.bm.visible = turret.hm.visible = n > 0;
    placeTurrets();
  }
  function placeTurrets() {
    for (let k = 0; k < 2; k++) {
      const T = turret.list[k];
      if (!T.on) continue;
      m4.compose(v4.set(T.x, T.y, T.z), q4.identity(), s4.set(1, 1, 1)); turret.bm.setMatrixAt(k, m4);
      e4.set(0, T.yaw, 0);
      const s = T.mega ? 1.25 : 1;
      m4.compose(v4.set(T.x, T.y, T.z), q4.setFromEuler(e4), s4.set(s, s, s)); turret.hm.setMatrixAt(k, m4);
    }
    turret.bm.instanceMatrix.needsUpdate = true; turret.hm.instanceMatrix.needsUpdate = true;
  }
  function stepTurrets(dt) {
    const st = upStats("turret");
    if (!st) return;
    let moved = false;
    for (let k = 0; k < 2; k++) {
      const T = turret.list[k];
      if (!T.on) continue;
      T.cd -= dt;
      // the nearest platypus in range (prefer ones close to the base)
      let best = null, bs = 1e9;
      for (let i = 0; i < targets.length; i++) {
        const e = targets[i];
        if (!e.alive || e.targetable === false) continue;
        const d = Math.hypot(e.x - T.x, e.z - T.z);
        if (d > st.range) continue;
        const s = d + baseDist(e.x, e.z) * 0.5;
        if (s < bs) { bs = s; best = e; }
      }
      if (!best) continue;
      const want = Math.atan2(best.x - T.x, best.z - T.z);
      T.yaw += wrap(want - T.yaw) * Math.min(1, dt * 10); moved = true;
      if (T.cd <= 0 && Math.abs(wrap(want - T.yaw)) < 0.35) {
        T.cd = 1 / st.rate;
        const dmg = st.dmg * (T.mega ? 2.5 : 1) * (st.mega ? 1 : 1);
        P3.x = T.x + Math.sin(T.yaw) * 0.75; P3.y = T.y + 1.17; P3.z = T.z + Math.cos(T.yaw) * 0.75;
        P3b.x = best.x; P3b.y = best.y + 0.35 * best.scale; P3b.z = best.z;
        FX("tracer", P3, P3b, 120, st.pierce ? RAINBOW[(rainbowI++) % 7] : T.mega ? 0xffc83a : 0x9cf0ff);
        S.turret(panOf(T.x, T.z));
        if (st.pierce) {
          const d = Math.hypot(best.x - T.x, best.z - T.z) || 1;
          const n = rayHits(T.x, T.z, (best.x - T.x) / d, (best.z - T.z) / d, st.range, 0.3);
          for (let j = 0; j < n && j <= st.pierce; j++) damage(HIT_E[j], dmg, WT);
        } else damage(best, dmg, WT);
      }
    }
    if (moved) placeTurrets();
  }
  const WT = { id: "turret", color: 0x9cf0ff };

  // =====================================================================================================
  // the base
  // =====================================================================================================
  let baseMax = BASE.hp, baseHp = BASE.hp, baseFell = false, baseHurtT = 0;
  function baseHit(n, x, z) {
    if (baseFell || !(n > 0)) return;
    const sh = upStats("shieldgen");
    if (sh) { n *= 1 - sh.cut; domeFlash = 1; }
    baseHp = Math.max(0, baseHp - n);
    baseHurtT = 0.4;
    if (baseHp / baseMax < 0.35) S.baseAlarm();
    if (baseHp <= 0) {
      baseFell = true;
      commit();
      stopWave(true);
      if (dk.onBaseFell) dk.onBaseFell();
    }
  }
  function repairBase(n) { baseHp = Math.min(baseMax, baseHp + n); baseFell = false; paintBase(); }

  // =====================================================================================================
  // the soldier: health, down + back to base
  // =====================================================================================================
  function armHealth() {
    const st = upStats("armor");
    const max = 5 + (st ? st.hearts : 0);
    health.enable({ max, hearts: true, regen: st && st.regen ? st.regen : 0.25, regenDelay: 5, invuln: 1.0 });
    health.onDeath = () => { goDown(); return true; };
    health.onHurt = () => { avatar.flinch(); };
  }
  function goDown() {
    soldierDown = true; downT = 3;
    avatar.downed(true);
    S.down();
    ab.cancel();
    ui.call("OOF!", "Back to base!", "miss");
    if (dk.onPlayerDown) dk.onPlayerDown();
  }
  function stepDown(dt) {
    if (!soldierDown) return;
    downT -= dt;
    player.enabled = false;
    if (downT <= 0) {
      soldierDown = false;
      avatar.downed(false);
      armHealth();
      const d = BASE.door;
      player.teleport(d.x, d.z, d.yaw === undefined ? CAM_YAW : d.yaw);
      player.invuln = 2;
      FX("sparkle", (P3.x = d.x, P3.y = gy(d.x, d.z) + 1, P3.z = d.z, P3), 0xffffff, 12);
      player.enabled = !shopOn;
      ui.hint("You're back! Keep shooting!", 1.8);
    }
  }

  // =====================================================================================================
  // waves
  // =====================================================================================================
  const wave = { n: 0, total: 0, left: 0, running: false, t: 0, queue: [], qi: 0, def: null, onCleared: null, earned: 0, boss: null, bossOn: false };
  function startWave(def, onCleared) {
    stopWave(true);
    wave.def = def; wave.n = def.n | 0; wave.onCleared = onCleared || null; wave.t = 0; wave.qi = 0; wave.earned = 0;
    const q = [];
    const allowed = def.spawns && def.spawns.length ? def.spawns : SPAWNS.map((s, i) => i);
    const gs = def.groups || [];
    for (let g = 0; g < gs.length; g++) {
      const G = gs[g];
      const every = G.every || 1.2, at = G.at || 0;
      for (let k = 0; k < (G.count | 0); k++) {
        let from = G.from;
        if (from === undefined || from === "any") { from = allowed[spawnRR % allowed.length]; spawnRR++; }
        let power = null, power2 = null;
        if (G.powers) {
          power = rollPower(G.powers);
          if (power && G.double && Math.random() < G.double) { power2 = rollPower(G.powers); if (power2 === power) power2 = null; }
        }
        q.push({ t: at + k * every + Math.random() * 0.3, type: G.type, from, power, power2 });
      }
    }
    q.sort((a, b) => a.t - b.t);
    wave.queue = q; wave.total = q.length; wave.left = q.length;
    wave.running = true;
    wave.boss = def.boss || null; wave.bossOn = false;
    if (wave.boss && BOSSES[wave.boss]) { wave.total++; wave.left++; spawnBoss(wave.boss, null); }
    hudLeft = -1;
    armGrenades();
    S.horn();
  }
  function rollPower(powers) {
    let r = Math.random();
    for (let i = 0; i < POWER_KEYS.length; i++) { const k = POWER_KEYS[i], p = powers[k] || 0; if (r < p) return k; r -= p; }
    return null;
  }
  function stopWave(clear) {
    wave.running = false; wave.queue = []; wave.qi = 0;
    if (clear) clearField();
  }
  function clearField() {
    for (let i = 0; i < POOL; i++) { const e = enemies[i]; if (e.active) { e.active = false; e.alive = false; e.targetable = false; crowd.hide(i); e.anim = ""; } }
    for (let i = 0; i < spits.length; i++) spits[i].on = false;
    for (let i = 0; i < nades.length; i++) nades[i].on = false;
    bossRemove();
  }
  function stepWave(dt) {
    if (!wave.running) return;
    wave.t += dt;
    let alive = aliveCount();
    while (wave.qi < wave.queue.length && wave.queue[wave.qi].t <= wave.t && alive < maxAlive) {
      const s = wave.queue[wave.qi++];
      if (spawnFrom(s.type, s.from, s.power, s.power2)) alive++;
      else { wave.left = Math.max(0, wave.left - 1); }
    }
    // the queue waits while the field is full (its clock does not run ahead)
    if (wave.qi < wave.queue.length && alive >= maxAlive && wave.queue[wave.qi].t < wave.t) wave.t = wave.queue[wave.qi].t;
    let busy = false;
    for (let i = 0; i < POOL; i++) if (enemies[i].active) { busy = true; break; }
    if (!busy && wave.qi >= wave.queue.length && !bossBusy()) cleared();
  }
  function cleared() {
    wave.running = false;
    const def = wave.def || {};
    const perfect = baseHp >= baseMax * 0.8;
    const pay = (def.bonus | 0) + (perfect ? 25 : 0);
    pending += pay;
    commit();
    A.setRun(M, wave.n);
    S.cleared();
    audioCall("payout", 8);
    paintCoins();
    const cb = wave.onCleared; wave.onCleared = null;
    if (cb) cb({ n: wave.n, bonus: def.bonus | 0, perfect, coins: pay, earned: wave.earned + pay });
  }

  // =====================================================================================================
  // bosses (BOSSES table; the shared "mgKing" model, re-dressed by tint + a little gear prop)
  // =====================================================================================================
  let bossM = null, bossGear = null, bossCb = null;
  const boss = { alive: false, active: false, isBoss: true, targetable: true, x: 0, y: 0, z: 0, r: 1.6, yaw: 0, scale: 1, hp: 0, max: 1, phase: 0, id: "", D: null,
    state: "", t: 0, atkI: 0, cd: 0, summonT: 0, vx: 0, vz: 0, aim: 0, lane: 0, ax: 0, az: 0, fx: 0, fz: 0, dying: 0, hidden: false, clones: 0, tint: 0, speed: 1, flash: 0 };
  const BS = { speed: 0, maxSpeed: 3, grounded: true, moving: false, time: 0, vy: 0, turn: 0 };
  function bossBusy() { return boss.active; }
  function spawnBoss(id, onDefeated) {
    const D = BOSSES[id];
    if (!D) return false;
    if (!bossM) bossM = sharedKing(ctx);
    bossCb = onDefeated || null;
    boss.id = id; boss.D = D; boss.alive = true; boss.active = true; boss.targetable = true; boss.hidden = false;
    boss.max = boss.hp = D.hp; boss.phase = 0; boss.scale = D.phaseScale ? D.phaseScale[0] : D.scale;
    boss.r = 1.0 * boss.scale + 0.3; boss.speed = D.speed;
    const sp = SPAWNS[0] || { x: BASE.cx, z: BASE.z0 - 25 };
    boss.x = sp.x; boss.z = sp.z; boss.y = gy(sp.x, sp.z); boss.yaw = Math.atan2(BASE.cx - boss.x, BASE.cz - boss.z);
    boss.state = "walk"; boss.t = 0; boss.atkI = 0; boss.cd = 4; boss.summonT = D.summon ? D.summon.every * 0.6 : 0; boss.dying = 0; boss.clones = 0; boss.flash = 0;
    bossM.group.visible = true;
    bossM.group.scale.setScalar(boss.scale);
    group.add(bossM.group);
    dressBoss(D);
    if (targets.indexOf(boss) < 0) targets.push(boss);
    ui.boss.show(D.name, D.phases);
    wave.bossOn = true;
    audioCall("bossRoar", 1.2);
    if (ctx.music && ctx.music.play) { try { ctx.music.play("boss", { at: "bar" }); } catch (e) { /* ok */ } }
    capAlive(28); plushMax = 20;
    return true;
  }
  function dressBoss(D) {
    if (bossGear) { if (bossGear.parent) bossGear.parent.remove(bossGear); bossGear = null; }
    const g = new THREE.Group(); g.name = "bossGear";
    const mat = softMat(D.gear === "cap" ? 0x4f5a2a : D.gear === "glitch" ? 0x24f0ff : 0xff4fd8, { emissive: D.gear === "cap" ? 0x000000 : 0x331133 });
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.08, 14), mat); cap.position.y = 0.04;
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.012, 14, 1, false, -PI / 2, PI), mat); brim.position.set(0, 0.005, 0.05);
    g.add(cap, brim);
    if (D.gear === "cap") { const med = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), softMat(0xffd23a, { metalness: 0.7, roughness: 0.3 })); med.position.set(0, 0.04, 0.14); g.add(med); }
    const anchor = bossM.crownAnchor || bossM.group;
    anchor.add(g);
    if (!bossM.crownAnchor) g.position.set(0, 0.32, 0.25);
    bossGear = g;
  }
  function bossRemove() {
    if (!boss.active && !(bossM && bossM.group.parent === group)) return;
    boss.active = false; boss.alive = false; boss.targetable = false;
    const k = targets.indexOf(boss); if (k >= 0) targets.splice(k, 1);
    if (bossM) { group.remove(bossM.group); bossM.group.scale.setScalar(1); bossM.group.rotation.set(0, 0, 0); bossM.group.visible = true; }
    if (bossGear) { if (bossGear.parent) bossGear.parent.remove(bossGear); bossGear = null; }
    ui.boss.hide();
    capAlive(opts.maxAlive || 40); plushMax = PLUSH;
  }
  function bossDamage(dmg, w) {
    if (!boss.alive || boss.hidden) return;
    void w;
    boss.hp -= dmg; boss.flash = 0.08;
    S.hit(panOf(boss.x, boss.z));
    const D = boss.D;
    const ph = Math.min(D.phases - 1, Math.floor((1 - boss.hp / boss.max) * D.phases));
    if (ph > boss.phase) bossPhase(ph);
    ui.boss.set(Math.max(0, boss.hp / boss.max));
    if (boss.hp <= 0) bossDefeat();
  }
  function bossPhase(ph) {
    const D = boss.D;
    boss.phase = ph; boss.atkI = 0; boss.cd = 1.5;
    ui.boss.phase(ph);
    ui.call("PHASE " + (ph + 1) + "!", D.name, "good");
    audioCall("bossRoar", 1.3);
    if (D.phaseScale) { boss.scale = D.phaseScale[ph]; boss.r = boss.scale + 0.3; bossM.group.scale.setScalar(boss.scale); }
    if (D.phaseSpeed) boss.speed = D.phaseSpeed[ph];
    if (D.attacks[ph] && D.attacks[ph][0] === "clones" && D.clones) {
      boss.hidden = true; boss.targetable = false; boss.clones = 0;
      FX("confetti", (P3.x = boss.x, P3.y = boss.y + 1.5, P3.z = boss.z, P3), null, 60);
      for (let k = 0; k < D.clones.n; k++) {
        const a = (k / D.clones.n) * TAU;
        const c = spawnAt(D.clones.type, boss.x + Math.sin(a) * 3, boss.z + Math.cos(a) * 3, { route: null, cloneOf: boss, face: "south" });
        if (c) { boss.clones++; wave.total++; wave.left++; }
      }
      bossM.group.visible = false;
    }
  }
  function cloneDown() { boss.clones = Math.max(0, boss.clones - 1); if (boss.hidden && boss.clones === 0) { boss.hidden = false; boss.hp = 0; bossDefeat(); } }
  function bossDefeat() {
    if (!boss.alive) return;
    boss.alive = false; boss.targetable = false;
    boss.state = "dying"; boss.dying = 0;
    bossM.group.visible = true;
    ui.boss.set(0);
    const c = boss.D.coins;
    pending += c; wave.earned += c;
    audioCall("bossRoar", 0.8);
  }
  function bossFinish() {
    const D = boss.D;
    P3.x = boss.x; P3.y = boss.y + 1.5; P3.z = boss.z;
    FX("confetti", P3, null, 120); FX("coinSparkle", P3); FX("cushionPuff", boss.x, boss.y + 1, boss.z, 2);
    ctx.cinema.shake(0.02, 0.5);
    S.poof(0, true); S.coin(20);
    ctx.project(v4.set(boss.x, boss.y + 3, boss.z), SCR);
    if (SCR.visible) ui.floatText("+" + fmtInt(D.coins), SCR.x, SCR.y);
    addPlush(boss.x, boss.y, boss.z, boss.yaw, 3.2 * boss.scale / 0.62 * 0.62, D.plush || 0x9aa86a, 0xffffff);
    plush[(plushNext + plushMax - 1) % plushMax].life = 30;
    const id = boss.id;
    bossRemove();
    wave.left = Math.max(0, wave.left - 1);
    if (ctx.music && ctx.music.play) { try { ctx.music.play("combat", { at: "bar" }); } catch (e) { /* ok */ } }
    const cb = bossCb; bossCb = null;
    if (cb) cb(id);
    if (dk.onBossDefeated) dk.onBossDefeated(id);
  }
  function bossAttackPoint(out) {
    if (playerOk() && Math.hypot(player.x - boss.x, player.z - boss.z) < 18) { out.x = player.x; out.z = player.z; }
    else { out.x = clamp(boss.x, BASE.x0, BASE.x1); out.z = BASE.z0 - 2.5; }
    return out;
  }
  function stepBoss(dt, t) {
    if (!boss.active) return;
    const D = boss.D;
    BS.time = t;
    if (boss.flash > 0) boss.flash -= dt;
    if (boss.state === "dying") {
      boss.dying += dt;
      bossM.group.rotation.y = boss.yaw + boss.dying * boss.dying * 12;
      bossM.group.scale.setScalar(boss.scale * (1 + Math.sin(boss.dying * 18) * 0.06));
      BS.moving = false; BS.speed = 0; bossM.update(dt, BS);
      if (boss.dying > 1.3) bossFinish();
      return;
    }
    if (boss.hidden) return;
    // summons on a timer
    if (D.summon) {
      boss.summonT -= dt;
      if (boss.summonT <= 0) { boss.summonT = D.summon.every; bossSummon(); }
    }
    let moving = false;
    if (boss.state === "walk") {
      // walk toward the base front (or the soldier if he is close), attack when the cooldown ends
      bossAttackPoint(P3b);
      const dx = P3b.x - boss.x, dz = P3b.z - boss.z, d = Math.hypot(dx, dz);
      if (d > 3) { boss.x += (dx / d) * boss.speed * dt; boss.z += (dz / d) * boss.speed * dt; moving = true; boss.yaw += wrap(Math.atan2(dx, dz) - boss.yaw) * Math.min(1, dt * 3); }
      if (baseDist(boss.x, boss.z) < boss.r + 0.8) baseHit(D.dps * dt, boss.x, boss.z);
      boss.cd -= dt;
      if (boss.cd <= 0) {
        const list = D.attacks[boss.phase] || D.attacks[0];
        const a = list[boss.atkI % list.length]; boss.atkI++;
        bossStart(a);
      }
    } else {
      boss.t += dt;
      moving = bossAttackStep(dt);
    }
    if (world && world.confine && boss.state !== "slam") world.confine(boss, Math.max(0.45, boss.r * 0.7));
    boss.y = gy(boss.x, boss.z) + (boss.state === "slam" ? Math.sin(clamp(boss.t / 1.1, 0, 1) * PI) * 4 : 0);
    bossM.group.position.set(boss.x, boss.y, boss.z);
    bossM.group.rotation.set(0, boss.yaw, 0);
    BS.moving = moving; BS.speed = moving ? (boss.state === "charge" ? 6 : boss.speed * 1.5) : 0; BS.grounded = boss.state !== "slam";
    bossM.update(dt, BS);
  }
  function bossStart(a) {
    boss.state = a; boss.t = 0;
    const D = boss.D;
    if (a === "slam") {
      bossAttackPoint(P3b); boss.fx = boss.x; boss.fz = boss.z; boss.ax = P3b.x; boss.az = P3b.z;
      FX("dangerZone", { shape: "circle", x: boss.ax, z: boss.az, r: 3.5, seconds: 1.1, colorHex: 0xff4030 });
      audioCall("bossCharge", true);
    } else if (a === "charge") {
      bossAttackPoint(P3b);
      boss.lane = Math.atan2(P3b.x - boss.x, P3b.z - boss.z); boss.yaw = boss.lane;
      FX("dangerZone", { shape: "line", x: boss.x, z: boss.z, yaw: boss.lane, len: 16, width: 2.6, seconds: 0.9, colorHex: 0xff4030 });
      audioCall("bossCharge", true);
    } else if (a === "beam") {
      bossAttackPoint(P3b);
      boss.lane = Math.atan2(P3b.x - boss.x, P3b.z - boss.z); boss.yaw = boss.lane;
      FX("dangerZone", { shape: "line", x: boss.x, z: boss.z, yaw: boss.lane, len: 22, width: 1.8, seconds: 1.0, colorHex: 0xff40ff });
    } else if (a === "pound") {
      FX("dangerZone", { shape: "circle", x: boss.x, z: boss.z, r: 2.5, seconds: 0.8, colorHex: 0xff4030 });
    } else if (a === "rain") {
      for (let k = 0; k < 5; k++) {
        const x = player.x + (Math.random() - 0.5) * 7, z = player.z + (Math.random() - 0.5) * 7;
        rainPts[k * 2] = x; rainPts[k * 2 + 1] = z;
        FX("dangerZone", { shape: "circle", x, z, r: 1.6, seconds: 1.0 + k * 0.12, colorHex: 0xff40ff });
      }
    } else if (a === "teleport") {
      FX("confetti", (P3.x = boss.x, P3.y = boss.y + 1, P3.z = boss.z, P3), null, 40); S.glitch(0);
    } else if (a === "summon") { bossSummon(); boss.state = "walk"; boss.cd = 3; }
    else if (a === "clones") { boss.state = "walk"; boss.cd = 4; }
    void D;
  }
  const rainPts = new Float32Array(10);
  function hurtIfIn(x, z, r, hearts) { if (Math.hypot(player.x - x, player.z - z) < r && player.y - gy(player.x, player.z) < 0.8) { if (health.damage(hearts, { x, z, kind: "blast", knock: 6 })) avatar.flinch(); } }
  function hurtIfLane(x, z, yaw, len, width, hearts) {
    const dx = player.x - x, dz = player.z - z, along = dx * Math.sin(yaw) + dz * Math.cos(yaw), side = dx * Math.cos(yaw) - dz * Math.sin(yaw);
    if (along > 0 && along < len && Math.abs(side) < width / 2 && player.y - gy(player.x, player.z) < 0.8) { if (health.damage(hearts, { x, z, kind: "blast", knock: 5 })) avatar.flinch(); }
  }
  function bossAttackStep(dt) {
    const a = boss.state, t = boss.t;
    if (a === "slam") {
      const k = clamp(t / 1.1, 0, 1);
      boss.x = boss.fx + (boss.ax - boss.fx) * k; boss.z = boss.fz + (boss.az - boss.fz) * k;
      if (t >= 1.1) {
        FX("slam", boss.ax, boss.az, 3.5, 0xffd9a0); ctx.cinema.shake(0.025, 0.4); audioCall("bossSlam"); audioCall("bossCharge", false);
        hurtIfIn(boss.ax, boss.az, 3.5, 2);
        if (baseDist(boss.ax, boss.az) < 4) baseHit(10, boss.ax, boss.az);
        boss.state = "walk"; boss.cd = 2.6;
      }
      return false;
    }
    if (a === "charge") {
      if (t < 0.9) return false;
      const sp = 11 * dt;
      boss.x += Math.sin(boss.lane) * sp; boss.z += Math.cos(boss.lane) * sp;
      if (Math.hypot(player.x - boss.x, player.z - boss.z) < boss.r + 0.5) hurtIfIn(boss.x, boss.z, boss.r + 0.6, 2);
      if (t > 0.9 + 16 / 11 || baseDist(boss.x, boss.z) < boss.r) { boss.state = "walk"; boss.cd = 2.4; audioCall("bossCharge", false); }
      return true;
    }
    if (a === "beam") {
      if (t >= 1.0 && t - dt < 1.0) {
        for (let k = 0; k < 4; k++) { P3.x = boss.x; P3.y = boss.y + 1.2 * boss.scale; P3.z = boss.z; P3b.x = boss.x + Math.sin(boss.lane) * 22; P3b.y = 0.6; P3b.z = boss.z + Math.cos(boss.lane) * 22; FX("tracer", P3, P3b, 300 + k * 40, RAINBOW[k * 2 % 7]); }
        hurtIfLane(boss.x, boss.z, boss.lane, 22, 1.8, 2);
      }
      if (t > 1.4) { boss.state = "walk"; boss.cd = 2.2; }
      return false;
    }
    if (a === "pound") {
      if (t >= 0.8 && t - dt < 0.8) { FX("shockRing", boss.x, boss.z, 8, 11, 0xffd9a0); ctx.cinema.shake(0.02, 0.35); audioCall("bossSlam"); boss.ringT = 0; }
      if (t >= 0.8) {
        boss.ringT = (boss.ringT || 0) + dt;
        const R = boss.ringT * 8, d = Math.hypot(player.x - boss.x, player.z - boss.z);
        if (Math.abs(d - R) < 0.6 && player.y - gy(player.x, player.z) < 0.35) { if (health.damage(1, { x: boss.x, z: boss.z, kind: "blast", knock: 4 })) avatar.flinch(); }
      }
      if (t > 2.2) { boss.state = "walk"; boss.cd = 2; }
      return false;
    }
    if (a === "rain") {
      for (let k = 0; k < 5; k++) { const at = 1.0 + k * 0.12; if (t >= at && t - dt < at) { const x = rainPts[k * 2], z = rainPts[k * 2 + 1]; FX("cushionPuff", x, gy(x, z) + 0.4, z, 1); P3.x = x; P3.y = gy(x, z) + 0.2; P3.z = z; FX("crashSparks", P3, 20); hurtIfIn(x, z, 1.6, 1); } }
      if (t > 1.8) { boss.state = "walk"; boss.cd = 2; }
      return false;
    }
    if (a === "teleport") {
      if (t >= 0.5 && t - dt < 0.5) {
        bossAttackPoint(P3b);
        const ang = Math.random() * TAU;
        boss.x = P3b.x + Math.sin(ang) * 6; boss.z = P3b.z + Math.cos(ang) * 6;
        FX("confetti", (P3.x = boss.x, P3.y = boss.y + 1, P3.z = boss.z, P3), null, 40); S.glitch(0);
      }
      if (t > 0.9) { boss.state = "walk"; boss.cd = 1.2; }
      return false;
    }
    boss.state = "walk";
    return false;
  }
  function bossSummon() {
    const D = boss.D;
    if (!D.summon) return;
    const pw = D.escortPower ? D.escortPower[boss.phase] : null;
    for (let k = 0; k < D.summon.n; k++) {
      const a = (k / D.summon.n) * TAU + Math.random() * 0.3;
      const e = spawnAt(D.summon.type, boss.x + Math.sin(a) * 2.5, boss.z + Math.cos(a) * 2.5, { route: null, face: "south", power: pw });
      if (e) { wave.total++; wave.left++; }
    }
    audioCall("bossRoar", 0.7);
  }

  // =====================================================================================================
  // the shop
  // =====================================================================================================
  let shopOn = false;
  function shopItems() {
    const items = [];
    for (let i = 0; i < WEAPONS.length; i++) {
      const w = WEAPONS[i];
      if (w.tier > TIER) continue;
      const own = A.owns(w.bit);
      items.push({ id: "w:" + w.id, name: w.name, desc: w.desc + " (" + w.dmg + (w.pellets ? " x" + w.pellets : "") + " dmg, " + w.rate + "/s)", price: w.price, icon: w.icon,
        state: own ? (w === weapon ? "equipped" : "owned") : "buy", tag: own ? (w === weapon ? "IN YOUR HANDS" : "TAP TO USE") : "WEAPON" });
    }
    for (let i = 0; i < UPGRADES.length; i++) {
      const u = UPGRADES[i], lv = A.up(u.slot);
      const next = u.levels[lv];
      if (!next && lv === 0) continue;
      if (lv === 0 && next.tier > TIER) continue;
      if (next && next.tier <= TIER) items.push({ id: "u:" + u.id, name: u.name + (u.levels.length > 1 ? " " + (lv + 1) : ""), desc: next.desc, price: next.price, icon: u.icon, state: "buy", tag: lv ? "LEVEL " + lv + " -> " + (lv + 1) : "UPGRADE" });
      else items.push({ id: "u:" + u.id, name: u.name, desc: u.levels[lv - 1].desc, price: 0, icon: u.icon, state: "max", tag: "LEVEL " + lv });
    }
    for (let i = 0; i < CONSUMABLES.length; i++) {
      const c = CONSUMABLES[i];
      if (c.tier > TIER) continue;
      const full = baseHp >= baseMax;
      items.push({ id: "c:" + c.id, name: c.name, desc: c.desc, price: c.price, icon: c.icon, state: full ? "max" : "buy", tag: BASE.name + " " + Math.ceil(baseHp) + " / " + baseMax });
    }
    return items;
  }
  function shopBuy(id) {
    commit();
    let ok = false;
    const k = id.indexOf(":"), kind = id.slice(0, k), name = id.slice(k + 1);
    if (kind === "w") {
      const w = weaponById(name);
      if (w && A.owns(w.bit)) { ok = selectWeapon(w.id, true); if (ok) S.equip(); }
      else if (w && A.buy(w.price, { bit: w.bit })) { ok = true; selectWeapon(w.id, true); ui.call("NEW WEAPON!", w.name, "perfect"); avatar.cheer(true); cheerT = 1.2; }
    } else if (kind === "u") {
      const u = upgradeById(name), lv = u ? A.up(u.slot) : 0, next = u ? u.levels[lv] : null;
      if (next && next.tier <= TIER && A.buy(next.price, { slot: u.slot, lvl: lv + 1 })) {
        ok = true;
        if (u.id === "armor") armHealth();
        if (u.id === "turret") { armTurrets(); FX("sparkle", (P3.x = PADS[0] ? PADS[0].x : 0, P3.y = 1.2, P3.z = PADS[0] ? PADS[0].z : 0, P3), 0xffffff, 14); }
        if (u.id === "grenades" || u.id === "blackhole") armGrenades();
        if (u.id === "shieldgen") dome.visible = true;
        ui.call("UPGRADE!", u.name + (u.levels.length > 1 ? " level " + (lv + 1) : ""), "good");
      }
    } else if (kind === "c" && name === "repair") {
      const c = CONSUMABLES[0];
      if (baseHp < baseMax && A.spend(c.price)) { ok = true; repairBase(c.base); FX("sparkle", (P3.x = BASE.door.x, P3.y = 2, P3.z = BASE.door.z, P3), 0x9cff9c, 16); }
    }
    paintCoins();
    return { ok, coins: dk.coins, items: shopItems() };
  }
  // close the shop sheet without READY (debug hooks, a cutscene taking over); the soldier can move again
  function closeShop() {
    if (!shopOn) return;
    shopOn = false; ui.closeShop();
    player.enabled = !soldierDown;
    armGrenades(); paintCoins();
  }
  let cheerT = 0;
  function openShop(onReady, o) {
    o = o || {};
    commit();
    shopOn = true;
    player.enabled = false; player.stop();
    ab.cancel();
    ui.openShop({
      title: o.title || "SHOP", coins: dk.coins, items: shopItems(), readyLabel: o.readyLabel || "READY!",
      onBuy: shopBuy,
      onReady() {
        shopOn = false;
        player.enabled = !soldierDown;
        armGrenades();
        paintCoins();
        if (onReady) onReady();
      },
    });
  }

  // =====================================================================================================
  // enable / disable / update / reset / state
  // =====================================================================================================
  function enable() {
    armed = true;
    player.hidden = true;
    player.maxSpeed = 4.2;
    avatar.mesh.visible = true;
    avatar.downed(false); avatar.cheer(false); avatar.salute(false);
    soldierDown = false;
    ab.buttons({ potionLabel: "Grenade" }); // the potion slot throws fluff grenades here
    ab.targets = targets;
    selectWeapon(wantWeapon && A.owns((weaponById(wantWeapon) || WEAPONS[0]).bit) ? wantWeapon : bestWeapon().id, true);
    armHealth();
    armGrenades();
    armTurrets();
    dome.visible = upLvl("shieldgen") > 0;
    hudCoins = hudBase = hudLeft = -1;
    paintCoins(); paintBase(); paintLeft(); paintTricks();
    cam.pitch = 0.92; cam.wantDist = 12; cam.minDist = 8; cam.maxDist = 15; cam.yaw = CAM_YAW; cam.manualT = 1e9;
    rig.on = false;
  }
  function disable() {
    armed = false;
    ab.cancel();
    ab.shoot.disable(); ab.shoot.onFire = null;
    ab.potion.disable(); ab.potion.onThrow = null; ab.potion.onEmpty = null;
    ab.targets = null;
    health.disable(); health.onDeath = null; health.onHurt = null;
    ui.setTricks(null); ui.setArmy(null); ui.setExcitement(null); ui.setCoins(null);
    shopOn = false; ui.closeShop();
    soldierDown = false;
    avatar.downed(false); avatar.cheer(false); avatar.salute(false);
    hudCoins = hudBase = hudLeft = -1;
    if (rig.on && !ctx.cinema.playing) ctx.releaseCamera(0);
    rig.on = false;
  }
  function reset() {
    stopWave(true);
    for (let i = 0; i < PLUSH; i++) { plush[i].on = false; plushCrowd.hide(i); }
    pending = 0;
    baseMax = BASE.hp; baseHp = baseMax; baseFell = false; domeFlash = 0;
    soldierDown = false; downT = 0;
    wave.n = 0; wave.total = 0; wave.left = 0; wave.earned = 0;
    for (const T of turret.list) T.yaw = CAM_YAW + PI;
    crowd.commit(); plushCrowd.commit();
    for (const p of POOLS) { p.n = 0; poolEnd(p); }
  }
  // ---- the HIGH CHASE CAMERA (the kit's own rig: the engine follow camera would sit over the HQ roof whenever the
  // soldier stands at the base, so the roof filled the screen). Fixed heading CAM_YAW (the enemies come from the top of
  // the screen), pitch 0.92, distance cam.wantDist (default 12, mouse wheel 8..15), and a LOOK-AHEAD toward the enemy side, so the
  // soldier sits in the lower part of the picture with the yard ahead of him. Taken back by cinema while a cutscene
  // plays; it glides from wherever the camera is. Movement keys stay relative to cam.yaw (= CAM_YAW).
  const rig = { on: false, x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0 };
  const vLook = new THREE.Vector3();
  function stepCamera(dt, snap) {
    if (ctx.cinema.playing) { rig.on = false; return; }
    const camera = ctx.camera;
    cam.yaw = CAM_YAW; cam.pitch = 0.92; cam.manualT = 1e9;
    const aspect = camera.aspect || 1.78;
    const dist = clamp(cam.wantDist || 12, 8, 15) * (aspect < 0.8 ? 1.1 : 1);
    // phone upright: 3.5 (was 6.5, which put the soldier at the very bottom between the move stick and Fire, and the
    // platypie eating the base below the screen)
    const ahead = aspect < 0.8 ? 3.5 : 4;
    const fx0 = Math.sin(CAM_YAW), fz0 = Math.cos(CAM_YAW);
    const wx = player.x + fx0 * ahead, wz = player.z + fz0 * ahead, wy = gy(player.x, player.z) + 0.5;
    const pitch = aspect < 0.8 ? 1.15 : 0.92; // a phone held upright looks down steeper (the HQ roof never hides the soldier)
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const px = wx - fx0 * cp * dist, pz = wz - fz0 * cp * dist, py = wy + sp * dist;
    ctx.takeCamera(); // every frame: a cinema.reset() in between hands the camera back to the engine
    if (!rig.on || snap) {
      if (!rig.on && !snap) { rig.x = camera.position.x; rig.y = camera.position.y; rig.z = camera.position.z; rig.tx = wx; rig.ty = wy; rig.tz = wz; }
      else { rig.x = px; rig.y = py; rig.z = pz; rig.tx = wx; rig.ty = wy; rig.tz = wz; }
      rig.on = true;
    }
    const k = Math.min(1, dt * 7), kp = Math.min(1, dt * 5);
    rig.tx += (wx - rig.tx) * k; rig.ty += (wy - rig.ty) * k; rig.tz += (wz - rig.tz) * k;
    rig.x += (px - rig.x) * kp; rig.y += (py - rig.y) * kp; rig.z += (pz - rig.z) * kp;
    camera.position.set(rig.x, rig.y, rig.z);
    camera.lookAt(vLook.set(rig.tx, rig.ty, rig.tz));
  }

  let lastT = 0;
  function update(dt, t) {
    lastT = t;
    fxBudget = 0;
    if (armed) {
      stepCamera(dt, false);
      stepDown(dt);
    }
    stepWave(dt);
    for (let i = 0; i < POOL; i++) {
      const e = enemies[i];
      if (!e.active) continue;
      if (e.state === "dying") { e.dying += dt; drawEnemy(e, t); if (e.dying > 0.38) poofNow(e); continue; }
      stepEnemy(e, dt, t);
    }
    stepSpits(dt);
    stepNades(dt);
    if (armed) stepTurrets(dt);
    stepBoss(dt, t);
    // plush toys: bounce, settle, fade
    for (let i = 0; i < PLUSH; i++) {
      const p = plush[i];
      if (!p.on) continue;
      p.t += dt;
      if (!p.settled) {
        p.vy -= 14 * dt; p.y += p.vy * dt; p.yaw += p.spin * dt; p.spin *= 1 - dt * 2;
        const g = gy(p.x, p.z);
        if (p.y <= g) { p.y = g; if (p.vy < -1.5) { p.vy *= -0.38; audioCall("ballBounce", 0.2); } else { p.vy = 0; p.settled = true; } }
        plushCrowd.set(i, p.x, p.y, p.z, p.yaw, p.scale, p.tint);
      }
      if (p.t > p.life - 1) plushCrowd.fade(i, clamp(p.life - p.t, 0, 1));
      if (p.t > p.life) { p.on = false; plushCrowd.hide(i); }
    }
    crowd.update(dt, t); crowd.commit();
    plushCrowd.update(dt, t); plushCrowd.commit();
    for (let i = 0; i < POOLS.length; i++) poolEnd(POOLS[i]);
    // the soldier
    if (armed) {
      if (cheerT > 0) { cheerT -= dt; if (cheerT <= 0) avatar.cheer(false); }
      avatar.mesh.visible = true;
      const flick = player.invuln > 0 && !soldierDown && ((t * 14) | 0) % 2 === 0 && player.invuln < 1.8;
      avatar.mesh.visible = !flick;
      avatar.pose(dt, player.x, player.y, player.z, player.yaw, player.speed || 0);
      paintCoins(); paintBase(); paintLeft();
    }
    if (dome.visible) { domeFlash = Math.max(0, domeFlash - dt * 2); dome.material.opacity = 0.1 + 0.25 * domeFlash + 0.03 * Math.sin(t * 2); }
    if (baseHurtT > 0) baseHurtT -= dt;
  }
  function capAlive(n) { maxAlive = Math.max(1, n | 0); }
  function killAll(withCoins, wholeWave) {
    if (wholeWave && wave.running) { wave.left = Math.max(0, wave.left - (wave.queue.length - wave.qi)); wave.qi = wave.queue.length; }
    for (let i = 0; i < POOL; i++) { const e = enemies[i]; if (e.alive) defeat(e, !!withCoins); }
    if (boss.alive && !boss.hidden) { boss.hp = 0; bossDefeat(); }
  }

  const dk = {
    group, avatar, enemies, targets,
    enable, disable, update, reset, startWave, stopWave, openShop, closeShop, commit, selectWeapon, spawn, spawnBoss, killAll, capAlive, repairBase,
    hitBase(n) { baseHit(n, BASE.cx, BASE.z0); },
    owned, armGrenades, armTurrets,
    get tier() { return TIER; },
    get coins() { return A.coins + pending; },
    get pending() { return pending; },
    get baseHp() { return baseHp; },
    get baseMax() { return baseMax; },
    get baseFell() { return baseFell; },
    get baseHurt() { return baseHurtT > 0; },
    get weapon() { return weapon; },
    get down() { return soldierDown; },
    get shopOn() { return shopOn; },
    get wave() { return { n: wave.n, total: wave.total, left: wave.left, alive: aliveCount(), running: wave.running, boss: wave.boss }; },
    get boss() { return boss.active ? { id: boss.id, hp: boss.hp, max: boss.max, phase: boss.phase, x: boss.x, z: boss.z, hidden: boss.hidden } : null; },
    setBaseMax(hp, fill) { baseMax = hp; if (fill !== false) baseHp = hp; else baseHp = Math.min(baseHp, hp); hudBase = -1; paintBase(); },
    // the enemy most dangerous to the base (closest to it), or null: the minigame marks it / pings it
    threat() {
      let best = null, bd = 1e9;
      for (let i = 0; i < POOL; i++) { const e = enemies[i]; if (!e.alive) continue; const d = baseDist(e.x, e.z); if (d < bd) { bd = d; best = e; } }
      if (boss.alive && !boss.hidden && baseDist(boss.x, boss.z) < bd) best = boss;
      return best;
    },
    nearest(x, z) {
      let best = null, bd = 1e9;
      for (let i = 0; i < targets.length; i++) { const e = targets[i]; if (!e.alive || e.targetable === false) continue; const d = Math.hypot(e.x - x, e.z - z); if (d < bd) { bd = d; best = e; } }
      return best;
    },
    onAction(name) {
      if (!armed || name.charCodeAt(0) !== 116 || name.indexOf("trick") !== 0) return false;
      const i = (+name.slice(5)) - 1, list = owned();
      if (i >= 0 && i < list.length) { selectWeapon(list[i].id); ui.flashTrick(i, true); return true; }
      return false;
    },
    state() {
      return {
        wave: dk.wave, coins: dk.coins, pending, baseHp: Math.round(baseHp * 10) / 10, baseMax, baseFell, weapon: weapon.id, owned: owned().map((w) => w.id),
        alive: aliveCount(), plush: plush.filter((p) => p.on).length, down: soldierDown, shopOn, boss: dk.boss,
        turrets: turret.list.filter((T) => T.on).length, grenades: ab.potion.on ? ab.potion.count : 0, armed, t: lastT,
      };
    },
    onBaseFell: null, onPlayerDown: null, onDefeat: null, onBossDefeated: null, onLeftChange: null,
  };
  return dk;
}
