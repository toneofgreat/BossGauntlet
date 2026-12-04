// mg10-people.js - MINIGAME 10 "THE CURSED GARDEN": the six customers (MINIGAMES.md Part B, M10).
// createPeople(ctx, garden) -> { group, list, update(dt, t), reset() }. Each customer is ONE merged vertex-coloured
// mesh (<= 3k triangles) under a group that bobs, waddles and turns (rigid animation, no skinning):
//   Gary (a pigeon on his head), Grandma Velma, Sir Reginald (a very small knight), Bort the Robot, Lady Spoon (with a
//   giant spoon), A Very Small Horse.
// A customer: place(x, z, yaw), go(x, z, faceYaw), hop(), carryAt(out) (where a bought plant sits, world space),
// fields x, z, yaw, active, moving, carry (plant type or -1), head (height of the head for the bubble / floaters).
// mg10.js owns the queue logic; this file only moves and animates them. No per-frame allocation.
import { createKit } from "./mg10-mesh.js";
import { CUSTOMERS } from "./mg10-data.js";

const PI = Math.PI;
const wrap = (a) => { a = (a + PI) % (PI * 2); if (a < 0) a += PI * 2; return a - PI; };

export function createPeople(ctx, garden) {
  const THREE = ctx.THREE;
  const { mb } = createKit(THREE);
  const group = new THREE.Group(); group.name = "mg10people";
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0 });
  const metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.6 });
  const SKIN = 0xf2c29a, SKIN2 = 0xc98a5e;
  // "stand up straight on screen": the high overview camera makes upright people near the screen edges lean so far
  // (up to ~40 deg) that they look like they fell over. Each customer is tilted sideways (only about the axis across
  // the camera ray) so their up points along the screen's vertical at that spot. Preallocated, no per-frame garbage.
  const UP = new THREE.Vector3(0, 1, 0), camY = new THREE.Vector3(), ray = new THREE.Vector3(), nrm = new THREE.Vector3();
  const upW = new THREE.Vector3(), qTilt = new THREE.Quaternion(), qYaw = new THREE.Quaternion();
  function standUp(g, yaw, midY) {
    const cam = ctx.camera;
    qYaw.setFromAxisAngle(UP, yaw);
    if (!cam) { g.quaternion.copy(qYaw); return; }
    camY.setFromMatrixColumn(cam.matrixWorld, 1);
    ray.set(g.position.x - cam.position.x, g.position.y + midY - cam.position.y, g.position.z - cam.position.z).normalize();
    nrm.crossVectors(camY, ray);
    if (nrm.lengthSq() < 1e-6) { g.quaternion.copy(qYaw); return; }
    nrm.normalize();
    upW.copy(UP).addScaledVector(nrm, -nrm.y).normalize();
    if (upW.y < 0.8) { const k = Math.sqrt(1 - 0.64) / Math.max(1e-6, Math.hypot(upW.x, upW.z)); upW.x *= k; upW.z *= k; upW.y = 0.8; } // <= ~37 deg
    qTilt.setFromUnitVectors(UP, upW);
    g.quaternion.multiplyQuaternions(qTilt, qYaw);
  }

  // two eyes, a smile and a nose on a head of radius r centred at (0, y, 0)
  function faceH(b, y, r, o) {
    o = o || {};
    for (const s of [-1, 1]) {
      b.sph(s * r * 0.36, y + r * 0.12, r * 0.88, r * 0.15, r * 0.19, r * 0.1, 0xffffff, 0, 0, 0, 7, 5);
      b.sph(s * r * 0.34, y + r * 0.1, r * 0.96, r * 0.08, r * 0.1, r * 0.05, 0x2a2230, 0, 0, 0, 6, 4);
    }
    b.sph(0, y - r * 0.1, r * 0.98, r * 0.13, r * 0.11, r * 0.12, o.nose || 0xe8a882, 0, 0, 0, 6, 4);
    b.tor(0, y - r * 0.36, r * 0.86, r * 0.22, r * 0.035, 0x8a3a3a, 0.35, 0, PI, 3, 8, PI);
    if (o.cheeks) for (const s of [-1, 1]) b.sph(s * r * 0.55, y - r * 0.2, r * 0.8, r * 0.14, r * 0.09, r * 0.05, 0xff9aa8, 0, 0, 0, 6, 4);
  }
  function arms(b, y, sx, len, col, hand, fwd) {
    for (const s of [-1, 1]) {
      b.cyl(s * sx, y - len * 0.42, 0.12 * fwd, 0.05, 0.045, len, col, -0.6 * fwd, 0, s * 0.12, 6);
      b.sph(s * (sx - 0.02), y - len * 0.78, 0.33 * fwd, 0.06, 0.06, 0.06, hand, 0, 0, 0, 6, 5);
    }
  }

  const DEF = [
    { // Gary (with a pigeon on his head)
      head: 1.72, carry: [0, 1.02, 0.42], build(b) {
        for (const s of [-1, 1]) { b.cyl(s * 0.11, 0.42, 0, 0.07, 0.065, 0.8, 0x3a5a9a, 0, 0, 0, 7); b.sph(s * 0.11, 0.05, 0.05, 0.08, 0.05, 0.13, 0x3a2a20, 0, 0, 0, 7, 5); }
        b.cyl(0, 1.08, 0, 0.21, 0.19, 0.6, 0xc83a3a, 0, 0, 0, 10);
        for (let k = 0; k < 4; k++) b.cyl(0, 0.85 + k * 0.14, 0, 0.212, 0.212, 0.03, 0x6a1a1a, 0, 0, 0, 10, true);
        b.sph(0, 1.38, 0, 0.21, 0.08, 0.17, 0xc83a3a);
        arms(b, 1.32, 0.25, 0.5, 0xc83a3a, SKIN, 1);
        b.cyl(0, 1.44, 0, 0.05, 0.06, 0.08, SKIN, 0, 0, 0, 6);
        b.sph(0, 1.6, 0, 0.17, 0.18, 0.17, SKIN);
        faceH(b, 1.6, 0.17);
        b.sph(0, 1.72, -0.02, 0.175, 0.09, 0.17, 0x5a3a1e);
        // the pigeon
        b.sph(0, 1.85, -0.02, 0.09, 0.07, 0.13, 0x9aa0b0);
        b.sph(0, 1.93, 0.09, 0.055, 0.055, 0.055, 0xa8aec0);
        b.cone(0, 1.92, 0.155, 0.015, 0.05, 0xf0a030, PI / 2, 0, 0, 4);
        for (const s of [-1, 1]) { b.sph(s * 0.025, 1.945, 0.135, 0.01, 0.01, 0.01, 0x111111, 0, 0, 0, 4, 3); b.sph(s * 0.08, 1.86, -0.04, 0.025, 0.05, 0.1, 0x7a8090, 0, 0, s * 0.3); }
        b.sph(0, 1.88, -0.15, 0.05, 0.015, 0.07, 0x6a7080, -0.4, 0, 0);
        b.sph(0, 1.92, 0.07, 0.058, 0.03, 0.04, 0x6aa89a, 0, 0, 0, 6, 4);
      },
    },
    { // Grandma Velma
      head: 1.55, carry: [0, 0.95, 0.4], build(b) {
        b.cone(0, 0.55, 0, 0.36, 1.0, 0x8a4ab0, 0, 0, 0, 12);
        b.cyl(0, 0.08, 0, 0.36, 0.36, 0.05, 0x6a2a90, 0, 0, 0, 12);
        b.sph(0, 1.08, 0, 0.2, 0.22, 0.17, 0xb07ad0);
        b.tor(0, 1.24, 0.06, 0.1, 0.018, 0xffffff, 1.2, 0, 0, 4, 12);
        arms(b, 1.2, 0.22, 0.46, 0xb07ad0, SKIN, 1);
        b.sph(0, 1.44, 0, 0.16, 0.17, 0.16, SKIN);
        faceH(b, 1.44, 0.16, { cheeks: true });
        for (const s of [-1, 1]) b.tor(s * 0.058, 1.465, 0.155, 0.045, 0.008, 0x3a3a50, 0, 0, 0, 3, 10);
        b.box(0, 1.465, 0.16, 0.03, 0.01, 0.01, 0x3a3a50);
        b.sph(0, 1.53, -0.03, 0.17, 0.11, 0.16, 0xe8e8f0);
        b.sph(0, 1.66, -0.07, 0.08, 0.08, 0.08, 0xe8e8f0);
        b.cyl(0.33, 0.45, 0.18, 0.02, 0.02, 0.9, 0x6a4a2a, 0, 0, 0.05, 5);
        b.tor(0.31, 0.92, 0.18, 0.05, 0.02, 0x6a4a2a, 0, PI / 2, 0, 3, 8, PI);
      },
    },
    { // Sir Reginald, a very small knight
      head: 1.05, carry: [0, 0.6, 0.36], build(b) {
        for (const s of [-1, 1]) { b.cyl(s * 0.08, 0.2, 0, 0.055, 0.05, 0.4, 0xb8c0c8, 0, 0, 0, 7); b.sph(s * 0.08, 0.03, 0.04, 0.06, 0.04, 0.1, 0x8a9098, 0, 0, 0, 6, 4); }
        b.sph(0, 0.55, 0, 0.18, 0.2, 0.15, 0xc8d0d8);
        b.cone(0, 0.44, 0.05, 0.19, 0.14, 0x3a4ab8, PI, 0, 0, 8);
        arms(b, 0.66, 0.2, 0.32, 0xb8c0c8, 0x8a9098, 1);
        b.cyl(0, 0.86, 0, 0.13, 0.14, 0.24, 0xd0d8e0, 0, 0, 0, 10);
        b.sph(0, 0.98, 0, 0.13, 0.1, 0.13, 0xd0d8e0);
        b.box(0, 0.88, 0.13, 0.18, 0.03, 0.02, 0x1a1a22);
        b.box(0, 0.82, 0.13, 0.02, 0.09, 0.02, 0x1a1a22);
        b.sph(0, 1.13, -0.04, 0.05, 0.14, 0.1, 0xe03a4a, -0.5, 0, 0);
        // a tiny sword at the hip
        b.box(-0.2, 0.36, 0.08, 0.025, 0.36, 0.01, 0xe8eef2, 0.2, 0, 0);
        b.box(-0.2, 0.55, 0.05, 0.12, 0.025, 0.03, 0xc8a040, 0.2, 0, 0);
      },
    },
    { // Bort the Robot
      head: 1.48, carry: [0, 0.92, 0.42], build(b) {
        b.cyl(0, 0.13, 0, 0.17, 0.17, 0.12, 0x3a3a44, PI / 2, 0, 0, 12);
        b.box(0, 0.32, 0, 0.3, 0.16, 0.24, 0x5a6a7a);
        b.box(0, 0.75, 0, 0.5, 0.62, 0.36, 0x58b8c8);
        b.box(0, 0.8, 0.185, 0.3, 0.2, 0.02, 0x2a3a4a);
        for (let k = 0; k < 3; k++) b.sph(-0.08 + k * 0.08, 0.8, 0.2, 0.025, 0.025, 0.015, [0xff5a5a, 0xffe066, 0x5aff8a][k], 0, 0, 0, 5, 4);
        for (const s of [-1, 1]) {
          b.cyl(s * 0.3, 0.72, 0.12, 0.04, 0.04, 0.42, 0x8a9aa8, -0.8, 0, 0, 6);
          b.box(s * 0.3, 0.62, 0.32, 0.1, 0.06, 0.1, 0x5a6a7a);
        }
        b.cyl(0, 1.1, 0, 0.06, 0.06, 0.1, 0x8a9aa8, 0, 0, 0, 6);
        b.box(0, 1.3, 0, 0.42, 0.32, 0.32, 0x7ac8d8);
        for (const s of [-1, 1]) { b.sph(s * 0.1, 1.34, 0.16, 0.06, 0.06, 0.03, 0x1affff, 0, 0, 0, 8, 5); b.cyl(s * 0.23, 1.3, 0, 0.05, 0.05, 0.05, 0x5a6a7a, 0, 0, PI / 2, 8); }
        for (let k = 0; k < 4; k++) b.box(-0.09 + k * 0.06, 1.21, 0.165, 0.035, 0.05, 0.01, 0x2a3a4a);
        b.cyl(0, 1.54, 0, 0.012, 0.012, 0.18, 0x8a9aa8, 0, 0, 0, 4);
        b.sph(0, 1.64, 0, 0.04, 0.04, 0.04, 0xff4a6a, 0, 0, 0, 6, 4);
      },
    },
    { // Lady Spoon (holds a giant spoon)
      head: 1.68, carry: [-0.05, 1.0, 0.4], build(b) {
        b.cone(0, 0.58, 0, 0.4, 1.12, 0xff8ab8, 0, 0, 0, 12);
        for (let k = 0; k < 3; k++) b.tor(0, 0.15 + k * 0.28, 0, 0.36 - k * 0.09, 0.02, 0xffffff, PI / 2, 0, 0, 3, 14);
        b.sph(0, 1.18, 0, 0.19, 0.2, 0.16, 0xff9ac8);
        arms(b, 1.32, 0.23, 0.48, 0xff9ac8, SKIN2, 1);
        b.sph(0, 1.55, 0, 0.16, 0.17, 0.16, SKIN2);
        faceH(b, 1.55, 0.16, { nose: 0xb07a50, cheeks: true });
        b.sph(0, 1.62, -0.04, 0.17, 0.12, 0.17, 0x2a1a1a);
        b.cyl(0, 1.73, -0.02, 0.36, 0.36, 0.02, 0xfff0f6, -0.15, 0, 0, 18);
        b.cyl(0, 1.8, -0.02, 0.14, 0.16, 0.14, 0xfff0f6, -0.15, 0, 0, 12);
        for (let k = 0; k < 4; k++) b.sph(-0.2 + k * 0.1, 1.79, 0.12, 0.04, 0.04, 0.04, [0xff5a8a, 0xffe066, 0x8ad0ff, 0xb08cff][k], 0, 0, 0, 6, 4);
        // the giant spoon, held upright in her right hand
        b.cyl(0.34, 1.02, 0.28, 0.025, 0.025, 1.3, 0xd8dee6, 0, 0, 0, 6);
        b.sph(0.34, 1.82, 0.28, 0.16, 0.24, 0.05, 0xe8eef6, 0, 0, 0, 10, 7);
      },
    },
    { // A Very Small Horse
      head: 0.95, carry: [0, 0.72, -0.12], build(b) {
        b.sph(0, 0.5, 0, 0.2, 0.19, 0.34, 0xa8703a);
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
          b.cyl(sx * 0.11, 0.2, sz * 0.2, 0.04, 0.035, 0.4, 0xa8703a, 0, 0, 0, 6);
          b.cyl(sx * 0.11, 0.02, sz * 0.2, 0.045, 0.045, 0.05, 0x2a1a10, 0, 0, 0, 6);
        }
        b.cyl(0, 0.72, 0.26, 0.08, 0.1, 0.36, 0xa8703a, 0.6, 0, 0, 7);
        b.sph(0, 0.88, 0.38, 0.1, 0.1, 0.18, 0xb8803e, 0.35, 0, 0);
        b.sph(0, 0.83, 0.52, 0.075, 0.07, 0.07, 0xd8a878);
        for (const s of [-1, 1]) {
          b.sph(s * 0.07, 0.93, 0.42, 0.035, 0.04, 0.03, 0xffffff, 0, 0, 0, 6, 4);
          b.sph(s * 0.08, 0.93, 0.445, 0.018, 0.022, 0.012, 0x111111, 0, 0, 0, 5, 4);
          b.cone(s * 0.05, 1.0, 0.32, 0.03, 0.08, 0xa8703a, -0.2, 0, s * 0.3, 4);
          b.sph(s * 0.025, 0.84, 0.585, 0.012, 0.012, 0.01, 0x3a2010, 0, 0, 0, 4, 3);
        }
        for (let k = 0; k < 5; k++) b.box(0, 0.98 - k * 0.07, 0.3 - k * 0.06, 0.04, 0.1, 0.06, 0x4a2a14, 0.6, 0, 0);
        b.sph(0, 0.5, -0.38, 0.05, 0.2, 0.05, 0x4a2a14, -0.6, 0, 0);
        b.sph(0, 0.68, -0.05, 0.16, 0.03, 0.18, 0xe8455a);
      },
    },
  ];

  const list = [];
  DEF.forEach((d, i) => {
    const b = mb();
    d.build(b);
    const m = new THREE.Mesh(b.build(), i === 3 ? metal : mat);
    m.castShadow = true; m.receiveShadow = false;
    m.name = "customer" + i;
    const g = new THREE.Group(); g.name = CUSTOMERS[i]; g.visible = false;
    g.add(m);
    group.add(g);
    list.push({
      i, name: CUSTOMERS[i], group: g, mesh: m, head: d.head, carryL: d.carry,
      active: false, x: 0, z: 0, yaw: 0, tx: 0, tz: 0, face: 0, moving: false, speed: 1.7, then: null,
      carry: -1, hopT: 0, ph: i * 1.7, slot: -1, want: -1, said: false, leaving: false,
      place(x, z, yaw) { this.x = this.tx = x; this.z = this.tz = z; this.yaw = this.face = yaw || 0; this.moving = false; this.then = null; },
      go(x, z, face, then) { this.tx = x; this.tz = z; if (face !== undefined) this.face = face; this.moving = true; this.then = then || null; },
      hop() { this.hopT = 0.55; },
      carryAt(out) {
        // the carry point in the customer's (yawed + stand-up tilted) frame
        const L = this.carryL;
        if (out.set && out.applyQuaternion) return out.set(L[0], L[1], L[2]).applyQuaternion(this.group.quaternion).add(this.group.position);
        const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
        out.x = this.x + c * L[0] + s * L[2];
        out.z = this.z - s * L[0] + c * L[2];
        out.y = this.group.position.y + L[1];
        return out;
      },
    });
  });

  function update(dt, t) {
    for (const c of list) {
      if (!c.active) { if (c.group.visible) c.group.visible = false; continue; }
      c.group.visible = true;
      let walk = 0;
      if (c.moving) {
        const dx = c.tx - c.x, dz = c.tz - c.z, d = Math.hypot(dx, dz);
        const step = c.speed * dt;
        if (d <= step || d < 0.02) {
          c.x = c.tx; c.z = c.tz; c.moving = false;
          const f = c.then; c.then = null;
          if (f) f(c);
        } else {
          c.x += (dx / d) * step; c.z += (dz / d) * step;
          const want = Math.atan2(dx, dz);
          c.yaw = wrap(c.yaw + Math.max(-9 * dt, Math.min(9 * dt, wrap(want - c.yaw))));
          walk = 1;
        }
      }
      if (!c.moving) c.yaw = wrap(c.yaw + Math.max(-6 * dt, Math.min(6 * dt, wrap(c.face - c.yaw))));
      if (c.hopT > 0) c.hopT = Math.max(0, c.hopT - dt);
      const hop = c.hopT > 0 ? Math.sin((1 - c.hopT / 0.55) * PI) * 0.28 : 0;
      const y = garden.heightAt(c.x, c.z);
      const bob = walk ? Math.abs(Math.sin(t * 9 + c.ph)) * 0.07 : Math.sin(t * 2.2 + c.ph) * 0.012;
      c.group.position.set(c.x, y + bob + hop, c.z);
      standUp(c.group, c.yaw, c.head * 0.5);
      c.mesh.rotation.z = walk ? Math.sin(t * 9 + c.ph) * 0.09 : Math.sin(t * 1.3 + c.ph) * 0.025;
      c.mesh.rotation.x = c.carry >= 0 && walk ? -0.05 : 0;
    }
  }
  function reset() {
    for (const c of list) { c.active = false; c.group.visible = false; c.carry = -1; c.slot = -1; c.want = -1; c.moving = false; c.then = null; c.leaving = false; c.hopT = 0; }
  }
  return { group, list, update, reset };
}
