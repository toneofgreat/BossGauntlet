// a2forest-camp.js - the camp by the stream in "ALONE IN THE FOREST" (AREA2.md Part C level 18, beat 4):
//   createForestCamp(ctx, world) -> camp   (shared key "a2camp")
// The fire pit (a stone ring; sticks stacked into a teepee; lit by stinging the flint: the flames are fx.campfire, owned
// by the level), the first hut (three build stages: frame -> woven walls -> leaf roof), the sticks and big leaves to
// gather (glowing, bobbing pickups: walk over them), a berry bush for the shy one, and the sitting logs round the fire.
// No per-frame allocations.

import { clamp, TAU, lumpify, createMerger, mat4, mulberry } from "./kit3.js";

const PI = Math.PI;

export function createForestCamp(ctx, world) {
  const THREE = ctx.THREE;
  const group = new THREE.Group(); group.name = "a2camp";
  const lam = new THREE.MeshLambertMaterial({ vertexColors: true });
  const lamD = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const R = mulberry(0xca4b);
  const rr = (a, b) => a + (b - a) * R();
  const gy = (x, z) => world.heightAt(x, z);
  const C = world.P.camp;
  const FIRE = { x: C.x - 3, z: C.z - 1.2 };
  const FLINT = { x: FIRE.x + 1.35, z: FIRE.z - 0.6 };
  const HUT = { x: C.x - 8, z: C.z + 3.2, yaw: 2.2 };
  const BUSH = { x: C.x - 5.5, z: C.z - 8.6 };
  const SHY = { x: C.x - 9.6, z: C.z - 5.2 };
  // the sitting ring round the fire (end): angle, radius
  const SEATS = [0.6, 1.5, 2.5, 3.6, 4.5, 5.4].map((a) => ({ x: FIRE.x + Math.sin(a) * 1.9, z: FIRE.z + Math.cos(a) * 1.9, yaw: a + PI }));

  // ------------------------------------------------------------------------------------------ the fire pit
  const pitGeo = (() => {
    const mg = createMerger(THREE, []);
    for (let i = 0; i < 11; i++) { const a = (i / 11) * TAU; mg.add(lumpify(THREE, new THREE.IcosahedronGeometry(0.17, 1), 0.3, 6, i), mat4(THREE, Math.sin(a) * 0.62, 0.08, Math.cos(a) * 0.62, 0, a, 0, 1.2, 0.8, 1), 0x7a7a72); }
    mg.add(new THREE.CircleGeometry(0.55, 14).rotateX(-PI / 2), mat4(THREE, 0, 0.02, 0), 0x2a2420);
    // flint
    mg.add(lumpify(THREE, new THREE.IcosahedronGeometry(0.16, 1), 0.25, 7, 3), mat4(THREE, FLINT.x - FIRE.x, 0.08, FLINT.z - FIRE.z, 0, 0, 0, 1.2, 0.7, 1), 0x4a5260);
    return mg.build();
  })();
  const pit = new THREE.Mesh(pitGeo, lam); pit.receiveShadow = true; pit.name = "firePit";
  const teepeeGeo = (() => {
    const mg = createMerger(THREE, []);
    for (let i = 0; i < 7; i++) { const a = (i / 7) * TAU; mg.add(new THREE.CylinderGeometry(0.035, 0.045, 0.85, 5), mat4(THREE, Math.sin(a) * 0.2, 0.33, Math.cos(a) * 0.2, Math.cos(a) * 0.45, 0, -Math.sin(a) * 0.45), 0x5a4230); }
    for (let i = 0; i < 3; i++) mg.add(new THREE.CylinderGeometry(0.06, 0.07, 0.9, 6).rotateZ(PI / 2), mat4(THREE, 0, 0.08, 0, 0, (i / 3) * PI, 0), 0x4a3424);
    return mg.build();
  })();
  const teepee = new THREE.Mesh(teepeeGeo, lam); teepee.castShadow = true; teepee.name = "fireSticks";
  const charMat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x000000 });
  teepee.material = charMat;

  // ------------------------------------------------------------------------------------------ the hut (3 stages)
  const frameGeo = (() => {
    const mg = createMerger(THREE, []);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      if (Math.abs(((a + PI) % TAU) - PI) < 0.3) continue;   // the door gap faces +z (local)
      const pts = []; for (let k = 0; k <= 6; k++) { const t = k / 6, r = 1.5 * Math.cos(t * PI * 0.5); pts.push(new THREE.Vector3(Math.sin(a) * r, Math.sin(t * PI * 0.5) * 1.6, Math.cos(a) * r)); }
      mg.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 8, 0.05, 5, false), null, 0x6a4c32);
    }
    return mg.build();
  })();
  const wallGeo = (() => {
    const mg = createMerger(THREE, []);
    for (let h = 0; h < 5; h++) {
      const y = 0.15 + h * 0.22, r = 1.5 * Math.cos(Math.asin(Math.min(1, y / 1.6)) ) + 0.02, pts = [];
      for (let k = 0; k <= 20; k++) { const a = 0.45 + (k / 20) * (TAU - 0.9); pts.push(new THREE.Vector3(Math.sin(a) * r, y + Math.sin(k * 1.7 + h) * 0.03, Math.cos(a) * r)); }
      mg.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 30, 0.045, 4, false), null, h % 2 ? 0x7a5a3a : 0x5e442c);
    }
    return mg.build();
  })();
  const roofGeo = (() => {
    const mg = createMerger(THREE, []);
    const Rr = mulberry(3);
    for (let ring = 0; ring < 4; ring++) {
      const y = 0.85 + ring * 0.24, n = 14 - ring * 3;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + ring * 0.3;
        if (ring < 2 && Math.abs(((a + PI) % TAU) - PI) < 0.42) continue;
        const r = 1.5 * Math.cos(Math.asin(Math.min(1, (y + 0.1) / 1.6))) + 0.1;
        const leaf = new THREE.PlaneGeometry(0.55, 0.75, 1, 2);
        const p = leaf.attributes.position; for (let k = 0; k < p.count; k++) { const yy = p.getY(k); p.setX(k, p.getX(k) * (1 - Math.abs(yy) * 0.9)); p.setZ(k, -Math.abs(yy - 0.1) * 0.15); }
        mg.add(leaf, mat4(THREE, Math.sin(a) * r, y, Math.cos(a) * r, -0.9 + ring * 0.12, a, 0), Rr() < 0.5 ? 0x3e6a26 : 0x5a8a32);
      }
    }
    mg.add(new THREE.ConeGeometry(0.35, 0.4, 8), mat4(THREE, 0, 1.75, 0), 0x4e7a2c);
    return mg.build();
  })();
  const hut = new THREE.Group(); hut.name = "hut";
  const hutFrame = new THREE.Mesh(frameGeo, lam), hutWall = new THREE.Mesh(wallGeo, lam), hutRoof = new THREE.Mesh(roofGeo, lamD);
  for (const m of [hutFrame, hutWall, hutRoof]) { m.castShadow = true; m.receiveShadow = true; hut.add(m); }

  // ------------------------------------------------------------------------------------------ pickups
  const stickGeo = (() => { const mg = createMerger(THREE, []); mg.add(new THREE.CylinderGeometry(0.035, 0.045, 0.9, 5).rotateZ(PI / 2), null, 0x6a4c32); mg.add(new THREE.CylinderGeometry(0.02, 0.03, 0.3, 4), mat4(THREE, 0.2, 0.08, 0, 0, 0, -0.8), 0x6a4c32); return mg.build(); })();
  const leafGeo = (() => {
    const sh = new THREE.Shape(); sh.moveTo(0, -0.35); sh.quadraticCurveTo(0.28, -0.1, 0, 0.4); sh.quadraticCurveTo(-0.28, -0.1, 0, -0.35);
    const g = new THREE.ShapeGeometry(sh, 6).rotateX(-PI / 2);
    const p = g.attributes.position, c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { p.setY(i, Math.abs(p.getX(i)) * 0.25); const k = Math.abs(p.getX(i)) < 0.015 ? 0.6 : 1; c[i * 3] = 0.25 * k; c[i * 3 + 1] = 0.55 * k; c[i * 3 + 2] = 0.16 * k; }
    g.setAttribute("color", new THREE.BufferAttribute(c, 3)); g.computeVertexNormals();
    return g;
  })();
  const STICKS = [], LEAVES = [];
  const glowMat = (hex) => new THREE.MeshLambertMaterial({ vertexColors: true, emissive: hex, side: THREE.DoubleSide });
  const sticksIM = new THREE.InstancedMesh(stickGeo, glowMat(0x3a2410), 8); sticksIM.name = "campSticks"; sticksIM.castShadow = true;
  const leavesIM = new THREE.InstancedMesh(leafGeo, glowMat(0x183a10), 6); leavesIM.name = "campLeaves";
  {
    const spots = [[2.5, -6.5], [6.5, -3], [5, 4.5], [-1, 7.5], [-6, 7], [1.5, 1.5], [-9.5, 0.5], [8.5, 1]];
    for (let i = 0; i < 5; i++) STICKS.push({ x: C.x + spots[i][0], z: C.z + spots[i][1], yaw: rr(0, TAU), got: false });
    const ls = [[4, -8], [-3.5, 9], [8.5, -5.5], [-10.5, 3.5]];
    for (let i = 0; i < 4; i++) LEAVES.push({ x: C.x + ls[i][0], z: C.z + ls[i][1], yaw: rr(0, TAU), got: false });
  }
  // ------------------------------------------------------------------------------------------ the berry bush, seats
  const bushGeo = (() => {
    const mg = createMerger(THREE, []);
    for (let i = 0; i < 5; i++) { const a = i * 1.3; mg.add(lumpify(THREE, new THREE.IcosahedronGeometry(0.45, 1), 0.3, 3, i), mat4(THREE, Math.sin(a) * 0.35, 0.45 + (i % 2) * 0.2, Math.cos(a) * 0.35), 0x2e5a22); }
    return mg.build();
  })();
  const bush = new THREE.Mesh(bushGeo, lam); bush.castShadow = true; bush.name = "berryBush";
  const berryGeo = new THREE.SphereGeometry(0.06, 8, 6);
  const berries = new THREE.InstancedMesh(berryGeo, new THREE.MeshLambertMaterial({ color: 0x5a2a8a, emissive: 0x1a0828 }), 12); berries.name = "berries";
  const BERRY_PTS = [];
  for (let i = 0; i < 12; i++) { const a = i * 2.4, h = 0.35 + (i % 4) * 0.17; BERRY_PTS.push([Math.sin(a) * 0.62, h, Math.cos(a) * 0.62]); }
  const handBerries = new THREE.InstancedMesh(berryGeo, berries.material, 3); handBerries.name = "giftBerries"; handBerries.count = 0;
  const seatGeo = (() => { const mg = createMerger(THREE, []); mg.add(new THREE.CylinderGeometry(0.2, 0.22, 1.3, 9).rotateZ(PI / 2), null, (x, y) => (y > 0.12 ? 0x4e6a2c : 0x5a4230)); return mg.build(); })();
  const seats = new THREE.InstancedMesh(seatGeo, lam, 3); seats.name = "campSeats"; seats.receiveShadow = true;
  const tm = new THREE.Matrix4(), tq = new THREE.Quaternion(), te = new THREE.Euler(), tv = new THREE.Vector3(), ts = new THREE.Vector3();
  [[3.0, 2.3], [4.9, 2.3], [1.2, 2.4]].forEach((s, i) => {
    const x = FIRE.x + Math.sin(s[0]) * s[1], z = FIRE.z + Math.cos(s[0]) * s[1];
    tm.compose(tv.set(x, gy(x, z) + 0.12, z), tq.setFromEuler(te.set(0, s[0] + PI / 2, 0)), ts.set(1, 1, 1)); seats.setMatrixAt(i, tm);
  });
  seats.computeBoundingSphere();
  group.add(pit, teepee, hut, sticksIM, leavesIM, bush, berries, handBerries, seats);

  // ------------------------------------------------------------------------------------------ state
  const camp = {
    group, FIRE, FLINT, HUT, BUSH, SHY, SEATS, STICKS, LEAVES,
    teepee: false, lit: false, hut: 0, hutK: 0, berries: 12, gift: false, giftK: 0,
    reset() {
      camp.teepee = false; camp.lit = false; camp.hut = 0; camp.hutK = 0; camp.berries = 12; camp.gift = false;
      for (const s of STICKS) s.got = false;
      for (const l of LEAVES) l.got = false;
      seats.visible = false;
      layout();
    },
    // finished camp (skipTo): everything built
    finish() { for (const s of STICKS) s.got = true; for (const l of LEAVES) l.got = true; camp.teepee = true; camp.lit = true; camp.hut = 3; camp.hutK = 3; layout(); },
    // walk over a pickup: returns "stick" | "leaf" | null ("want" limits what can be picked now)
    collect(px, pz, want) {
      if (want === "stick" || want === "both") for (const s of STICKS) if (!s.got && Math.hypot(s.x - px, s.z - pz) < 0.85) { s.got = true; layout(); return "stick"; }
      if (want === "leaf" || want === "both") for (const l of LEAVES) if (!l.got && Math.hypot(l.x - px, l.z - pz) < 0.85) { l.got = true; layout(); return "leaf"; }
      return null;
    },
    got(kind) { let n = 0; for (const s of kind === "stick" ? STICKS : LEAVES) if (s.got) n++; return n; },
    left(kind) { const L = kind === "stick" ? STICKS : LEAVES, out = []; for (const s of L) if (!s.got) out.push(s); return out; },
    setSeats(on) { seats.visible = !!on; },
    update, layout,
    colliders: [{ x: FIRE.x, z: FIRE.z, r: 0.75, on: true }, { x: HUT.x, z: HUT.z, r: 1.55, on: true }, { x: BUSH.x, z: BUSH.z, r: 0.75, on: true }],
  };
  let clock = 0;
  function layout() {
    pit.position.set(FIRE.x, gy(FIRE.x, FIRE.z), FIRE.z);
    teepee.position.set(FIRE.x, gy(FIRE.x, FIRE.z) + 0.02, FIRE.z);
    teepee.visible = camp.teepee;
    charMat.color.setScalar(camp.lit ? 0.45 : 1);
    hut.position.set(HUT.x, gy(HUT.x, HUT.z) - 0.02, HUT.z); hut.rotation.y = HUT.yaw;
    bush.position.set(BUSH.x, gy(BUSH.x, BUSH.z), BUSH.z);
    for (let i = 0; i < 12; i++) {
      const p = BERRY_PTS[i];
      tm.compose(tv.set(BUSH.x + p[0], gy(BUSH.x, BUSH.z) + p[1], BUSH.z + p[2]), tq.identity(), ts.setScalar(i < camp.berries ? 1 : 0));
      berries.setMatrixAt(i, tm);
    }
    berries.instanceMatrix.needsUpdate = true;
  }
  function update(dt) {
    clock += dt;
    // pickups bob and spin (only the ones still lying there)
    let n = 0;
    for (const s of STICKS) {
      if (s.got) continue;
      tm.compose(tv.set(s.x, gy(s.x, s.z) + 0.18 + Math.sin(clock * 2.5 + s.yaw) * 0.06, s.z), tq.setFromEuler(te.set(0, s.yaw + clock * 0.8, 0.15)), ts.set(1, 1, 1));
      sticksIM.setMatrixAt(n++, tm);
    }
    sticksIM.count = n; sticksIM.visible = n > 0; sticksIM.instanceMatrix.needsUpdate = true;
    n = 0;
    for (const l of LEAVES) {
      if (l.got) continue;
      tm.compose(tv.set(l.x, gy(l.x, l.z) + 0.2 + Math.sin(clock * 2.2 + l.yaw) * 0.07, l.z), tq.setFromEuler(te.set(0.2, l.yaw + clock * 0.7, 0)), ts.set(1.4, 1.4, 1.4));
      leavesIM.setMatrixAt(n++, tm);
    }
    leavesIM.count = n; leavesIM.visible = n > 0; leavesIM.instanceMatrix.needsUpdate = true;
    // the hut grows stage by stage
    if (camp.hutK < camp.hut) camp.hutK = Math.min(camp.hut, camp.hutK + dt * 1.5);
    const k = camp.hutK;
    hutFrame.visible = k > 0.01; hutFrame.scale.set(1, clamp(k, 0.01, 1), 1);
    hutWall.visible = k > 1.01; hutWall.scale.set(1, clamp(k - 1, 0.01, 1), 1);
    hutRoof.visible = k > 2.01; { const r = clamp(k - 2, 0.01, 1); hutRoof.scale.set(r, r, r); hutRoof.position.y = (1 - r) * 0.8; }
    // berries carried as a gift (the level places them)
    handBerries.visible = handBerries.count > 0;
  }
  camp.handBerries = handBerries;
  camp.reset();
  return camp;
}
