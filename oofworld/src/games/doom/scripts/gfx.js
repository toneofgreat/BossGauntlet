// src/games/doom/scripts/gfx.js — the Place's drawing kit: procedural canvas textures,
// jittered rock geometry, a tiny geometry merger, and instanced-mesh helpers. Everything
// drawn in a level goes through InstancedMeshes or merged geometry so a whole mountain is
// a couple of dozen draw calls on an integrated GPU (the owner's UHD 620), however many
// rocks it has. Colliders are separate, invisible engine parts.

export function createGfx(THREE) {
  const owned = [];            // textures/materials/geometries shared across levels
  const keep = (x) => { owned.push(x); return x; };

  function rng(seed) {
    let a = seed | 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // A tileable speckle/streak texture. `kind` picks the pattern.
  function noiseTex(kind, base, spots, seed, size = 128) {
    const c = document.createElement("canvas");
    c.width = c.height = size;
    const g = c.getContext("2d");
    g.fillStyle = base;
    g.fillRect(0, 0, size, size);
    const r = rng(seed);
    if (kind === "lava") {
      for (let i = 0; i < 26; i++) {
        g.strokeStyle = i % 3 ? "rgba(255,220,90,0.55)" : "rgba(120,10,0,0.6)";
        g.lineWidth = 2 + r() * 5;
        g.beginPath();
        let x = r() * size, y = r() * size;
        g.moveTo(x, y);
        for (let k = 0; k < 4; k++) { x += (r() - 0.5) * 50; y += (r() - 0.5) * 50; g.lineTo(x, y); }
        g.stroke();
      }
    } else if (kind === "ice") {
      for (let i = 0; i < 18; i++) {
        g.strokeStyle = `rgba(255,255,255,${0.25 + r() * 0.4})`;
        g.lineWidth = 1;
        g.beginPath();
        const x = r() * size, y = r() * size;
        g.moveTo(x, y);
        g.lineTo(x + (r() - 0.5) * 70, y + (r() - 0.5) * 70);
        g.stroke();
      }
    } else if (kind === "arrows") {
      g.fillStyle = spots[0];
      for (let k = 0; k < 2; k++) {
        const y = k * size / 2 + size / 8;
        g.beginPath();
        g.moveTo(size * 0.2, y + size * 0.25);
        g.lineTo(size * 0.5, y);
        g.lineTo(size * 0.8, y + size * 0.25);
        g.lineTo(size * 0.68, y + size * 0.25);
        g.lineTo(size * 0.5, y + size * 0.1);
        g.lineTo(size * 0.32, y + size * 0.25);
        g.closePath();
        g.fill();
      }
    } else if (kind === "bricks") {
      g.strokeStyle = spots[0];
      g.lineWidth = 2;
      for (let y = 0; y < size; y += size / 4) {
        g.beginPath(); g.moveTo(0, y); g.lineTo(size, y); g.stroke();
        const off = (y / (size / 4)) % 2 ? size / 4 : 0;
        for (let x = off; x < size; x += size / 2) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + size / 4); g.stroke(); }
      }
    }
    for (let i = 0; i < (kind === "arrows" ? 0 : 340); i++) {
      g.fillStyle = spots[Math.floor(r() * spots.length)];
      const s = 1 + r() * (kind === "sand" ? 1.5 : 3);
      g.globalAlpha = 0.35 + r() * 0.5;
      g.fillRect(r() * size, r() * size, s, s);
    }
    g.globalAlpha = 1;
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
    return keep(t);
  }

  const TEX = {
    rock: noiseTex("rock", "#8a8378", ["#6d665c", "#a39b8e", "#5b554d", "#b5ad9f"], 11),
    grass: noiseTex("grass", "#5aa845", ["#3f8a31", "#76c45a", "#4e9a3b", "#8fd36d"], 12),
    sand: noiseTex("sand", "#d9b26a", ["#c99f55", "#e8c886", "#b88f48", "#f1d9a2"], 13),
    sandstone: noiseTex("bricks", "#cfa45c", ["#a57d3b", "#e0bd7d", "#b48a45"], 14),
    ice: noiseTex("ice", "#a9e4ff", ["#d6f3ff", "#86cdef", "#ffffff"], 15),
    basalt: noiseTex("rock", "#3a302c", ["#241d1a", "#4d413b", "#5a2a1a", "#1a1412"], 16),
    snow: noiseTex("rock", "#f3f7fc", ["#dfe8f3", "#ffffff", "#cbd8e8"], 17),
    crystal: noiseTex("ice", "#3b1f63", ["#6a3fb0", "#9a6bff", "#22103d"], 18),
    lava: noiseTex("lava", "#ff5a14", ["#ffb02e", "#ff7a1a", "#c22a00"], 19),
    speed: noiseTex("arrows", "#0f3d22", ["#3dff8a"], 20),
    jump: noiseTex("arrows", "#4a0f3d", ["#ff4fd8"], 21),
    water: noiseTex("ice", "#2a6f9e", ["#3f8fc4", "#1d557d", "#79c3ea"], 22),
  };

  const MAT = {};
  function lambert(key, tex, opts = {}) {
    if (MAT[key]) return MAT[key];
    MAT[key] = keep(new THREE.MeshLambertMaterial({ map: tex || null, color: opts.color || "#ffffff", vertexColors: !!opts.vertexColors,
      emissive: opts.emissive || "#000000", emissiveMap: opts.emissiveMap || null, transparent: !!opts.transparent, opacity: opts.opacity == null ? 1 : opts.opacity }));
    return MAT[key];
  }
  function basic(key, opts) {
    if (MAT[key]) return MAT[key];
    MAT[key] = keep(new THREE.MeshBasicMaterial(opts));
    return MAT[key];
  }

  // Unit rock: a 9-sided cylinder of radius 1, height 1, sides jittered, top flat (so
  // what you see is where your feet are), centred on its middle.
  function rockGeometry(sides, seed, jitter) {
    const geo = new THREE.CylinderGeometry(1, 1.06, 1, sides, 2);
    const pos = geo.attributes.position;
    const r = rng(seed);
    const map = new Map();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const key = `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`;
      let j = map.get(key);
      if (j === undefined) { j = r(); map.set(key, j); }
      const rad = Math.hypot(x, z);
      if (rad > 0.5 && y < 0.49) {
        const k = 1 + (j - 0.5) * jitter;
        pos.setXYZ(i, x * k, y - (y < -0.4 ? j * 0.1 : 0), z * k);
      }
    }
    geo.computeVertexNormals();
    return keep(geo);
  }

  const GEO = {
    rock: rockGeometry(9, 5, 0.35),
    slab: rockGeometry(14, 6, 0.12),
    box: keep(new THREE.BoxGeometry(1, 1, 1)),
    cyl: keep(new THREE.CylinderGeometry(1, 1, 1, 12, 1)),
    cone: keep(new THREE.ConeGeometry(1, 1, 8, 1)),
    sphere: keep(new THREE.SphereGeometry(1, 10, 8)),
    ico: keep(new THREE.IcosahedronGeometry(1, 0)),
    plane: keep(new THREE.PlaneGeometry(1, 1)),
  };

  // Merge non-indexed copies of geometries (position/normal/uv/color) into one.
  function merge(list) {
    let n = 0;
    const flat = list.map((gm) => { const g2 = gm.index ? gm.toNonIndexed() : gm; n += g2.attributes.position.count; return g2; });
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), col = new Float32Array(n * 3);
    let o = 0;
    for (const g2 of flat) {
      const c = g2.attributes.position.count;
      pos.set(g2.attributes.position.array, o * 3);
      if (g2.attributes.normal) nor.set(g2.attributes.normal.array, o * 3);
      if (g2.attributes.uv) uv.set(g2.attributes.uv.array, o * 2);
      if (g2.attributes.color) col.set(g2.attributes.color.array, o * 3);
      else col.fill(1, o * 3, (o + c) * 3);
      o += c;
    }
    for (const g2 of flat) g2.dispose();
    for (const gm of list) gm.dispose();
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    out.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
    out.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    out.setAttribute("color", new THREE.BufferAttribute(col, 3));
    out.computeBoundingSphere();
    return out;
  }

  function paint(geo, fn) {
    const pos = geo.attributes.position;
    const col = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      fn(c, pos.getX(i), pos.getY(i), pos.getZ(i), i);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    return geo;
  }

  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();
  const s = new THREE.Vector3();
  function setInst(mesh, i, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) {
    e.set(rx, ry, rz);
    q.setFromEuler(e);
    v.set(x, y, z);
    s.set(sx, sy, sz);
    m4.compose(v, q, s);
    mesh.setMatrixAt(i, m4);
  }
  function setInstQ(mesh, i, pos, quat, scale) {
    m4.compose(pos, quat, scale);
    mesh.setMatrixAt(i, m4);
  }
  function hideInst(mesh, i) {
    m4.makeScale(0, 0, 0);
    mesh.setMatrixAt(i, m4);
  }
  function instanced(geo, mat, count, colors) {
    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, count));
    mesh.frustumCulled = false;
    if (colors) mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, count) * 3).fill(1), 3);
    for (let i = 0; i < count; i++) hideInst(mesh, i);
    return mesh;
  }

  // A soft round sprite texture for Points (snow, sand, sparks, smoke).
  function dotTex() {
    const c = document.createElement("canvas");
    c.width = c.height = 32;
    const g = c.getContext("2d");
    const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.4, "rgba(255,255,255,0.6)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 32, 32);
    return keep(new THREE.CanvasTexture(c));
  }
  const DOT = dotTex();

  // A pooled particle cloud: positions + velocities on the CPU, one draw call.
  function particles(count, color, size, opts = {}) {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3).fill(-99999);
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ color, size, map: DOT, transparent: true, depthWrite: false, opacity: opts.opacity == null ? 0.9 : opts.opacity,
      blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending, sizeAttenuation: true });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    const vel = new Float32Array(count * 3);
    const life = new Float32Array(count);
    let next = 0;
    return {
      object: pts,
      spawn(x, y, z, vx, vy, vz, l) {
        const i = next; next = (next + 1) % count;
        pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
        vel[i * 3] = vx; vel[i * 3 + 1] = vy; vel[i * 3 + 2] = vz;
        life[i] = l;
      },
      update(dt, gravity = 0, drag = 0) {
        const f = drag ? Math.exp(-drag * dt) : 1;
        for (let i = 0; i < count; i++) {
          if (life[i] <= 0) continue;
          life[i] -= dt;
          if (life[i] <= 0) { pos[i * 3 + 1] = -99999; continue; }
          vel[i * 3 + 1] -= gravity * dt;
          vel[i * 3] *= f; vel[i * 3 + 1] *= f; vel[i * 3 + 2] *= f;
          pos[i * 3] += vel[i * 3] * dt;
          pos[i * 3 + 1] += vel[i * 3 + 1] * dt;
          pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        }
        geo.attributes.position.needsUpdate = true;
      },
      clear() { life.fill(0); pos.fill(-99999); geo.attributes.position.needsUpdate = true; },
      dispose() { geo.dispose(); mat.dispose(); },
    };
  }

  // A canvas text plane (signs). Returns { mesh, dispose }.
  function sign(text, w, h, color = "#ffffff", bg = "rgba(0,0,0,0.55)", font = 56) {
    const c = document.createElement("canvas");
    c.width = 512; c.height = Math.round(512 * h / w);
    const g = c.getContext("2d");
    g.fillStyle = bg;
    g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = color;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = `bold ${font}px system-ui, sans-serif`;
    const lines = String(text).split("\n");
    const step = c.height / (lines.length + 1);
    lines.forEach((ln, i) => g.fillText(ln, c.width / 2, step * (i + 1), c.width * 0.92));
    const tex = new THREE.CanvasTexture(c);
    if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide });
    const geo = new THREE.PlaneGeometry(w, h);
    const mesh = new THREE.Mesh(geo, mat);
    return { mesh, dispose() { tex.dispose(); mat.dispose(); geo.dispose(); } };
  }

  return {
    THREE, TEX, GEO, lambert, basic, merge, paint, rng, setInst, setInstQ, hideInst, instanced, particles, sign, DOT,
    dispose() { for (const x of owned) { try { x.dispose(); } catch { /* fine */ } } owned.length = 0; },
  };
}
