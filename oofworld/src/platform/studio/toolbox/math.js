// src/platform/studio/toolbox/math.js — placing a model's local parts into the world.
// PURE (no imports), so the model tables can be checked under Node by tools/validate.js.
//
// A model is authored in its own frame: origin at the middle of its footprint on the
// floor, +Z is its front (the side a door or a button faces), Y up. An item's transform is
// its anchor part's: the anchor's floor-centre, its Y rotation, and a uniform scale taken
// from how far the builder stretched the anchor's width (spec 11 §11.4).

const DEG = Math.PI / 180;

function quatFromEulerXYZ(rx, ry, rz) {
  // three.js's Euler "XYZ" order, so a part the engine builds from the result matches.
  const c1 = Math.cos(rx / 2), c2 = Math.cos(ry / 2), c3 = Math.cos(rz / 2);
  const s1 = Math.sin(rx / 2), s2 = Math.sin(ry / 2), s3 = Math.sin(rz / 2);
  return [
    s1 * c2 * c3 + c1 * s2 * s3,
    c1 * s2 * c3 - s1 * c2 * s3,
    c1 * c2 * s3 + s1 * s2 * c3,
    c1 * c2 * c3 - s1 * s2 * s3,
  ];
}

function quatMul(a, b) {
  const [ax, ay, az, aw] = a;
  const [bx, by, bz, bw] = b;
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

function eulerXYZFromQuat(q) {
  const [x, y, z, w] = q;
  const m11 = 1 - 2 * (y * y + z * z), m12 = 2 * (x * y - z * w), m13 = 2 * (x * z + y * w);
  const m22 = 1 - 2 * (x * x + z * z), m23 = 2 * (y * z - x * w);
  const m32 = 2 * (y * z + x * w), m33 = 1 - 2 * (x * x + y * y);
  const ry = Math.asin(Math.max(-1, Math.min(1, m13)));
  let rx, rz;
  if (Math.abs(m13) < 0.9999999) {
    rx = Math.atan2(-m23, m33);
    rz = Math.atan2(-m12, m11);
  } else {
    rx = Math.atan2(m32, m22);
    rz = 0;
  }
  return [rx, ry, rz];
}

const r3 = (n) => {
  const v = Math.round(n * 1000) / 1000;
  return v === 0 ? 0 : v;
};

// rotateY([x,y,z], yawDeg) — the same turn an Object3D with rotation.y = yaw applies.
export function rotateY(v, yawDeg) {
  const a = yawDeg * DEG;
  const c = Math.cos(a), s = Math.sin(a);
  return [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c];
}

// itemFrame(anchorPart, footprint) -> { origin, yaw, scale }.
export function itemFrame(anchor, footprint) {
  const size = Array.isArray(anchor.size) ? anchor.size : footprint;
  const pos = Array.isArray(anchor.position) ? anchor.position : [0, 0, 0];
  const rot = Array.isArray(anchor.rotation) ? anchor.rotation : [0, 0, 0];
  const raw = footprint && footprint[0] > 0 ? size[0] / footprint[0] : 1;
  const scale = Math.max(0.5, Math.min(3, Number.isFinite(raw) ? raw : 1));
  return { origin: [pos[0], pos[1] - size[1] / 2, pos[2]], yaw: rot[1] || 0, scale };
}

// toWorld(frame, localPoint) -> world point.
export function toWorld(frame, p) {
  const v = rotateY([p[0] * frame.scale, p[1] * frame.scale, p[2] * frame.scale], frame.yaw);
  return [frame.origin[0] + v[0], frame.origin[1] + v[1], frame.origin[2] + v[2]];
}

// placeParts(frame, localDefs, idPrefix) -> engine part defs in world space. Directions
// inside behaviours (a conveyor's belt direction) turn with the model.
export function placeParts(frame, defs, idPrefix) {
  const yawQ = quatFromEulerXYZ(0, frame.yaw * DEG, 0);
  return defs.map((d, i) => {
    const rot = d.rotation || [0, 0, 0];
    let rotation = [0, frame.yaw, 0];
    if (rot[0] || rot[2]) {
      const q = quatMul(yawQ, quatFromEulerXYZ(rot[0] * DEG, rot[1] * DEG, rot[2] * DEG));
      rotation = eulerXYZFromQuat(q).map((a) => r3(a / DEG));
    } else {
      rotation = [0, r3(frame.yaw + rot[1]), 0];
    }
    const behaviors = (d.behaviors || []).map((b) => {
      if (b.type === "conveyor" && Array.isArray(b.direction)) {
        return { ...b, direction: rotateY(b.direction, frame.yaw).map(r3) };
      }
      return { ...b };
    });
    const out = {
      id: idPrefix + "-" + (d.key || i),
      shape: d.shape || "box",
      size: d.size.map((n) => r3(n * frame.scale)),
      position: toWorld(frame, d.position).map(r3),
      rotation,
      color: d.color || "#a3a2a5",
      material: d.material || "plastic",
      transparency: d.transparency || 0,
      anchored: true,
      canCollide: d.canCollide !== false,
      behaviors,
    };
    if (d.light) out.light = { ...d.light, range: Math.min(200, d.light.range * frame.scale) };
    return out;
  });
}

// localBounds(defs) -> { min, max } of the model's axis-aligned extent (rotation ignored:
// used for footprints and the validate check that a model sits inside its anchor box).
export function localBounds(defs) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const d of defs) {
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], d.position[k] - d.size[k] / 2);
      max[k] = Math.max(max[k], d.position[k] + d.size[k] / 2);
    }
  }
  return { min, max };
}

// worldToLocal(frame, worldPoint) — the inverse of toWorld, for "is the player standing on
// this item's pad" tests done in the model's own frame.
export function worldToLocal(frame, p) {
  const d = [p[0] - frame.origin[0], p[1] - frame.origin[1], p[2] - frame.origin[2]];
  const v = rotateY(d, -frame.yaw);
  return [v[0] / frame.scale, v[1] / frame.scale, v[2] / frame.scale];
}
