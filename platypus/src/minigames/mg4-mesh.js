// mg4-mesh.js - MINIGAME 4: a tiny merge kit for the procedural beasts, items and the arena (built once, never per frame).
//   const b = createBuilder(THREE);
//   b.add(geometry, matrix4 | null, colorHex, glow = 0)   any three geometry: transformed, coloured, merged (indexed or not)
//   b.sphere(x, y, z, rx, ry, rz, color, glow, ws, hs)   b.cyl(x0,y0,z0, x1,y1,z1, r0, r1, color, glow, seg)
//   b.cone(x, y, z, r, h, color, glow, rx, ry, rz, seg)  b.box(x, y, z, sx, sy, sz, color, glow, rx, ry, rz)
//   b.tri(points [[x,y,z]...] as a fan, color, both)     b.build() -> BufferGeometry (position, normal, color, aGlow)
// M(x, y, z, rx, ry, rz, sx, sy, sz) -> Matrix4 (a shared scratch: use it at once)
// createBeastMaterial(THREE, uniforms) -> a MeshStandardMaterial that reads aGlow: emissive = aGlow * uGlowCol * uGlow
//   (+ the hit flash: a rainbow tint, uFlash 0..1; + uTurn 0..1: a pink fluffy wash while it turns into a platypus)
const PI = Math.PI;

export function createBuilder(THREE) {
  initMesh(THREE);
  const pos = [], nor = [], col = [], glw = [], idx = [];
  const c = new THREE.Color(), v = new THREE.Vector3(), n = new THREE.Vector3(), nm = new THREE.Matrix3();
  const m4 = new THREE.Matrix4();
  function add(geo, mat, color, glow) {
    const g = geo.index ? geo : geo;
    const P = g.attributes.position, N = g.attributes.normal;
    const base = pos.length / 3;
    c.set(color === undefined ? 0xffffff : color);
    if (mat) nm.getNormalMatrix(mat);
    for (let i = 0; i < P.count; i++) {
      v.set(P.getX(i), P.getY(i), P.getZ(i));
      if (mat) v.applyMatrix4(mat);
      pos.push(v.x, v.y, v.z);
      if (N) { n.set(N.getX(i), N.getY(i), N.getZ(i)); if (mat) n.applyMatrix3(nm).normalize(); nor.push(n.x, n.y, n.z); } else nor.push(0, 1, 0);
      col.push(c.r, c.g, c.b);
      glw.push(glow || 0);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + base);
    else for (let i = 0; i < P.count; i++) idx.push(base + i);
    geo.dispose();
    return b;
  }
  function sphere(x, y, z, rx, ry, rz, color, glow, ws, hs, rotx, roty, rotz) {
    return add(new THREE.SphereGeometry(1, ws || 12, hs || 8), M(x, y, z, rotx || 0, roty || 0, rotz || 0, rx, ry === undefined ? rx : ry, rz === undefined ? rx : rz), color, glow);
  }
  // a tapered tube between two points
  const up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3(), q = new THREE.Quaternion(), p0 = new THREE.Vector3(), sc = new THREE.Vector3();
  function cyl(x0, y0, z0, x1, y1, z1, r0, r1, color, glow, seg) {
    dir.set(x1 - x0, y1 - y0, z1 - z0);
    const L = dir.length() || 1e-4;
    dir.multiplyScalar(1 / L);
    q.setFromUnitVectors(up, dir);
    p0.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    m4.compose(p0, q, sc.set(1, 1, 1));
    return add(new THREE.CylinderGeometry(r1, r0, L, seg || 10, 1), m4, color, glow);
  }
  function cone(x, y, z, r, h, color, glow, rx, ry, rz, seg) {
    return add(new THREE.ConeGeometry(r, h, seg || 8, 1), M(x, y, z, rx || 0, ry || 0, rz || 0, 1, 1, 1), color, glow);
  }
  function box(x, y, z, sx, sy, sz, color, glow, rx, ry, rz) {
    return add(new THREE.BoxGeometry(sx, sy, sz), M(x, y, z, rx || 0, ry || 0, rz || 0, 1, 1, 1), color, glow);
  }
  function torus(x, y, z, R, r, color, glow, rx, ry, rz, segR, segT, arc) {
    return add(new THREE.TorusGeometry(R, r, segR || 6, segT || 24, arc || PI * 2), M(x, y, z, rx || 0, ry || 0, rz || 0, 1, 1, 1), color, glow);
  }
  // a flat fan (wings): pts[0] the hub; both = also the back face
  function fan(pts, color, both, glow) {
    const g = new THREE.BufferGeometry();
    const a = [];
    for (let i = 1; i < pts.length - 1; i++) a.push(...pts[0], ...pts[i], ...pts[i + 1]);
    if (both) for (let i = 1; i < pts.length - 1; i++) a.push(...pts[0], ...pts[i + 1], ...pts[i]);
    g.setAttribute("position", new THREE.Float32BufferAttribute(a, 3));
    g.computeVertexNormals();
    return add(g, null, color, glow);
  }
  function build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute("aGlow", new THREE.Float32BufferAttribute(glw, 1));
    g.setIndex(pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
    g.computeBoundingSphere();
    return g;
  }
  const b = { add, sphere, cyl, cone, box, torus, fan, build, get tris() { return idx.length / 3; } };
  return b;
}

let _M = null, _E = null, _Q = null, _P = null, _S = null;
export function M(x, y, z, rx, ry, rz, sx, sy, sz) {
  return _M.compose(_P.set(x, y, z), _Q.setFromEuler(_E.set(rx || 0, ry || 0, rz || 0)), _S.set(sx === undefined ? 1 : sx, sy === undefined ? (sx === undefined ? 1 : sx) : sy, sz === undefined ? (sx === undefined ? 1 : sx) : sz));
}
export function initMesh(THREE) {
  if (_M) return;
  _M = new THREE.Matrix4(); _E = new THREE.Euler(); _Q = new THREE.Quaternion(); _P = new THREE.Vector3(); _S = new THREE.Vector3();
}

// the beasts' material: vertex colours + the glow (weak spots) + the hit flash + the turn wash
export function createBeastMaterial(THREE, U, o) {
  o = o || {};
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: o.roughness === undefined ? 0.62 : o.roughness, metalness: o.metalness || 0, side: o.side || THREE.FrontSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uGlow = U.uGlow; sh.uniforms.uGlowCol = U.uGlowCol; sh.uniforms.uFlash = U.uFlash; sh.uniforms.uTurn = U.uTurn; sh.uniforms.uTime = U.uTime;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aGlow; varying float vGlow; varying vec3 vWPos;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvGlow = aGlow;")
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uGlow; uniform vec3 uGlowCol; uniform float uFlash; uniform float uTurn; uniform float uTime; varying float vGlow; varying vec3 vWPos;")
      .replace("#include <emissivemap_fragment>", [
        "#include <emissivemap_fragment>",
        "float gp = 0.75 + 0.25 * sin(uTime * 9.0);",
        "totalEmissiveRadiance += vGlow * uGlowCol * (0.18 + uGlow * 1.6 * gp);",
        "vec3 rb = 0.5 + 0.5 * cos(6.2831 * (vec3(0.0, 0.33, 0.67) + uTime * 2.0 + vWPos.y * 0.15));",
        "totalEmissiveRadiance += rb * uFlash * 0.75;",
        "totalEmissiveRadiance += vec3(1.0, 0.55, 0.85) * uTurn * (0.6 + 0.4 * sin(uTime * 20.0 + vWPos.y * 3.0));",
      ].join("\n"));
  };
  m.customProgramCacheKey = () => "mg4-beast-" + (o.side === THREE.DoubleSide ? "d" : "f");
  return m;
}
