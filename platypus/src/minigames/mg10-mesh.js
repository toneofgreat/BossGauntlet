// mg10-mesh.js - MINIGAME 10: a tiny procedural modelling kit shared by mg10-garden.js and mg10-people.js.
// createKit(THREE) -> { mb(), M(...), F(...) }:
//   mb() = a merge builder: sph / cyl / cone / box / tor / plane / face (a bill + googly eyes) / raw(geo, m, color, uvRect)
//          -> build() = ONE indexed BufferGeometry (position, normal, color, uv). Every part may sit under a parent frame
//          (b.push(m) / b.pop()), so a flower head or a hat can be built in its own tilted frame.
//   Every part's uv points at the white corner of the label atlas unless it is given a uv rect (u0, v0, u1, v1).
// Build-time only (allocates freely); nothing here runs per frame.

export const WHITE_UV = [0.75, 0.125];

export function createKit(THREE) {
  const e = new THREE.Euler(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
  // a transform: position, rotation (YXZ euler), scale
  function M(x, y, z, rx, ry, rz, sx, sy, sz) {
    const m = new THREE.Matrix4();
    e.set(rx || 0, ry || 0, rz || 0, "YXZ");
    q.setFromEuler(e);
    const X = sx === undefined ? 1 : sx;
    return m.compose(p.set(x || 0, y || 0, z || 0), q, s.set(X, sy === undefined ? X : sy, sz === undefined ? X : sz));
  }

  function mb() {
    const parts = [];
    const stack = [new THREE.Matrix4()];
    const top = () => stack[stack.length - 1];
    function raw(geo, m, color, uvRect) {
      const mm = top().clone();
      if (m) mm.multiply(m);
      parts.push({ g: geo, m: mm, c: color === undefined ? 0xffffff : color, uv: uvRect || null });
      return api;
    }
    const api = {
      push(m) { stack.push(top().clone().multiply(m)); return api; },
      pop() { if (stack.length > 1) stack.pop(); return api; },
      raw,
      // ellipsoid at (x, y, z), radii (rx, ry, rz), rotation (ax, ay, az)
      sph(x, y, z, rx, ry, rz, color, ax, ay, az, ws, hs) {
        return raw(new THREE.SphereGeometry(1, ws || 9, hs || 6), M(x, y, z, ax, ay, az, rx, ry, rz), color);
      },
      // a cylinder standing on its centre; rT / rB radii, h height
      cyl(x, y, z, rT, rB, h, color, ax, ay, az, seg, open) {
        return raw(new THREE.CylinderGeometry(rT, rB, h, seg || 8, 1, !!open), M(x, y, z, ax, ay, az), color);
      },
      cone(x, y, z, r, h, color, ax, ay, az, seg) {
        return raw(new THREE.ConeGeometry(r, h, seg || 6), M(x, y, z, ax, ay, az), color);
      },
      box(x, y, z, w, h, d, color, ax, ay, az) {
        return raw(new THREE.BoxGeometry(w, h, d), M(x, y, z, ax, ay, az), color);
      },
      tor(x, y, z, r, t, color, ax, ay, az, rs, ts, arc) {
        return raw(new THREE.TorusGeometry(r, t, rs || 5, ts || 14, arc || Math.PI * 2), M(x, y, z, ax, ay, az), color);
      },
      // a flat label: w x h plane facing +Z with its uv rect in the atlas
      plane(x, y, z, w, h, uvRect, color, ax, ay, az) {
        return raw(new THREE.PlaneGeometry(w, h), M(x, y, z, ax, ay, az), color === undefined ? 0xffffff : color, uvRect);
      },
      // the cursed-cute platypus face looking down +Z: a duck bill and two googly eyes (k = size)
      face(x, y, z, k, o) {
        o = o || {};
        const bill = o.bill === undefined ? 0x4a3f3a : o.bill;
        if (o.open) {
          api.sph(x, y + 0.012 * k, z + 0.085 * k, 0.1 * k, 0.026 * k, 0.095 * k, bill, -0.28, 0, 0);
          api.sph(x, y - 0.045 * k, z + 0.07 * k, 0.085 * k, 0.022 * k, 0.08 * k, bill, 0.32, 0, 0);
          api.sph(x, y - 0.016 * k, z + 0.04 * k, 0.055 * k, 0.045 * k, 0.03 * k, 0x3a1020);
        } else {
          api.sph(x, y - 0.015 * k, z + 0.085 * k, 0.105 * k, 0.03 * k, 0.1 * k, bill, -0.08, 0, 0);
          api.sph(x - 0.03 * k, y - 0.004 * k, z + 0.165 * k, 0.01 * k, 0.008 * k, 0.012 * k, 0x221c1a);
          api.sph(x + 0.03 * k, y - 0.004 * k, z + 0.165 * k, 0.01 * k, 0.008 * k, 0.012 * k, 0x221c1a);
        }
        const er = (o.eye || 0.048) * k, look = o.look || 0;
        for (let side = -1; side <= 1; side += 2) {
          const ex = x + side * 0.058 * k, ey = y + 0.055 * k, ez = z + 0.035 * k;
          const big = side === 1 ? 1.15 : 0.92;   // googly: one eye bigger
          api.sph(ex, ey, ez, er * big, er * big, er * big * 0.8, 0xffffff, 0, 0, 0, 8, 5);
          const px = ex + (side * 0.25 + look) * er * big, py = ey + (side === 1 ? -0.25 : 0.3) * er;
          api.sph(px, py, ez + er * big * 0.72, er * 0.48 * big, er * 0.48 * big, er * 0.2, 0x15121a, 0, 0, 0, 6, 4);
        }
        if (o.brows) {
          api.box(x - 0.06 * k, y + 0.11 * k, z + 0.05 * k, 0.07 * k, 0.014 * k, 0.02 * k, 0x2a2420, 0, 0, -0.45);
          api.box(x + 0.06 * k, y + 0.11 * k, z + 0.05 * k, 0.07 * k, 0.014 * k, 0.02 * k, 0x2a2420, 0, 0, 0.45);
        }
        return api;
      },
      get count() { return parts.length; },
      build() {
        let nv = 0, ni = 0;
        for (const P of parts) { nv += P.g.attributes.position.count; ni += P.g.index ? P.g.index.count : P.g.attributes.position.count; }
        const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), uv = new Float32Array(nv * 2);
        const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
        const v = new THREE.Vector3(), n = new THREE.Vector3(), m3 = new THREE.Matrix3(), c = new THREE.Color();
        let vo = 0, io = 0;
        for (const P of parts) {
          const A = P.g.attributes.position, N = P.g.attributes.normal, U = P.g.attributes.uv;
          m3.getNormalMatrix(P.m);
          c.set(P.c);
          for (let i = 0; i < A.count; i++) {
            v.fromBufferAttribute(A, i).applyMatrix4(P.m);
            n.fromBufferAttribute(N, i).applyMatrix3(m3).normalize();
            const o = (vo + i) * 3;
            pos[o] = v.x; pos[o + 1] = v.y; pos[o + 2] = v.z;
            nor[o] = n.x; nor[o + 1] = n.y; nor[o + 2] = n.z;
            col[o] = c.r; col[o + 1] = c.g; col[o + 2] = c.b;
            const u2 = (vo + i) * 2;
            if (P.uv && U) { uv[u2] = P.uv[0] + (P.uv[2] - P.uv[0]) * U.getX(i); uv[u2 + 1] = P.uv[1] + (P.uv[3] - P.uv[1]) * U.getY(i); }
            else { uv[u2] = WHITE_UV[0]; uv[u2 + 1] = WHITE_UV[1]; }
          }
          if (P.g.index) { const I = P.g.index; for (let i = 0; i < I.count; i++) idx[io + i] = I.getX(i) + vo; io += I.count; }
          else { for (let i = 0; i < A.count; i++) idx[io + i] = vo + i; io += A.count; }
          vo += A.count;
          P.g.dispose();
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
        g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
        g.setAttribute("color", new THREE.BufferAttribute(col, 3));
        g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
        g.setIndex(new THREE.BufferAttribute(idx, 1));
        g.computeBoundingSphere();
        g.computeBoundingBox();
        return g;
      },
    };
    return api;
  }
  return { mb, M };
}
