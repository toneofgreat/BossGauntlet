// cosmetics.js - drawing what a platypus wears (ARENA.md A4.4 / A4.5). THREE; no DOM except offscreen canvases.
//
//   const cos = createCosmetics(THREE, { fx })
//   const h = cos.dress(platypus, look, { shadows = true, lod = "full", prepSkin = false })
//   h.set(look)              diff-only: uniforms, visibility, the shirt texture (redrawn ONLY when its key changes)
//   h.update(dt, s)          s = { time, moving, speed, inWater, hidden }: sway, spin, sand, blink, emitters. No allocation.
//   h.wigOff(on)             the wig left the head (thrown / caught): hide it, show the hair item
//   h.ring()                 alarm hat rings for 1.2 s (the caller plays the sound)
//   h.setVisible(slot | "all", on)   suppress slots (story gear, A4.2)
//   h.stats -> { calls, tris }, h.dispose()
//   cos.wigProp() -> { group, setLook(look), dispose() }   a free-flying wig (the boomerang; pooled by the caller)
//   cos.token(look) -> { shape, color, skin }              crowd-LOD hat token + skin tint
//   cos.icon(id, px = 96) -> canvas                        drawn once per (id, px) and cached
//   cos.update(dt, time)     shared bookkeeping (cheap); cos.reduceFlashes = true halves the alarm strobe
//   cos.itemStats(id) -> { calls, tris }                   the budget of one item alone (tests)
//
// Per dressed platypus (all geometry and the atlas are built ONCE at first use and shared by every instance):
//   head  ONE Mesh on platypus.crownAnchor: every hat, hair and the wig merged, a per-vertex part id; a uniform
//         array hides parts (vertices collapse), so switching hats is a uniform change. 1 call (+1 shadow).
//   shell ONE SkinnedMesh bound to the instance's own skeleton (shirts, suit, armor); the print is a per-look
//         CanvasTexture from a 10-entry LRU. 1 call, no shadow (it hugs the fur, which already casts one).
//   feet  ONE SkinnedMesh (sandals) rigid on the four foot bones. 1 call.
//   skin  chained onBeforeCompile on the instance's fur + leather materials (uniforms only after the one compile).
//   aura  a clock disc + one additive mesh of rings and motes. 2 calls.
import { platypusSurface, PLATYPUS_JOINTS as J } from "./platypus.js";
import { ITEMS, SLOTS, itemById, blankLook, EMPTY_LOOK, HAT_LIFT, tokenOf, cleanShirtText } from "./cosmetics-data.js";
import { makeCanvas, drawAtlas, ATLAS, ATLAS_TILES, drawShirt, SHIRT_W, SHIRT_H, SHIRT_ROW0, SHIRT_WHITE, drawIcon, drawAuraDisc } from "./cosmetics-art.js";
import { isRude } from "./names.js";

const PI = Math.PI, TAU = PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// the head parts (ids into the uShow array); 0..6 are hats (lifted by hair)
const PART = { beach: 0, umbrella: 1, alarm: 2, tophat: 3, tallhat: 4, crown: 5, hghat: 6, grass: 7, tallgrass: 8, wig: 9 };
const N_PARTS = 10;
// shell parts: 0 the shirt itself, 1 suit extras, 2 armor extras
const SH_SUIT = 1, SH_ARMOR = 2;
const SHIRT_IDS = { dj: 1, suit: 1, shotgun: 1, custom: 1, hgarmor: 1 };

// crownAnchor in bind (group) space: the head joint + (0, 0.058, -0.006)
const HO = [0, J.head[1] + 0.058, J.head[2] - 0.006];
const HAT_TILT = 0.22;           // hats lean forward to sit on the sloping head
const HAT_Y = 0.004, HAT_Z = -0.006;
const TALL_H = 0.85, BEND_Y0 = 0.1;
const HG_PIV_L = [0, 0.06, 0], HG_BASE_L = [0, 0.031, 0];

// shell (A4.4): a lofted tube from the hips to the neck, 7 mm outside the fur
const SH_Z0 = -0.172, SH_Z1 = 0.232, SH_NZ = 12, SH_NTH = 20, SH_A = 1.2;
// skin weights for the body (a copy of platypus.js bodySkin, which is private)
const B_HIPS = 0, B_CHEST = 3, B_TAIL1 = 6;
const FWD = [[1, J.spine1[2]], [2, J.spine2[2]], [3, J.chest[2]], [4, J.neck[2]], [5, J.head[2]]];
const BACK = [[6, J.tail1[2]], [7, J.tail2[2]], [8, J.tail3[2]]];
const WTS = new Float32Array(9);
function bodySkin(z, outI, outW) {
  WTS.fill(0);
  let rem = 1, cur = B_HIPS;
  if (z >= J.hips[2]) {
    for (let k = 0; k < FWD.length; k++) { const jz = FWD[k][1], s = smooth(jz - 0.03, jz + 0.03, z); WTS[cur] += rem * (1 - s); rem *= s; cur = FWD[k][0]; }
  } else {
    for (let k = 0; k < BACK.length; k++) { const jz = BACK[k][1], s = 1 - smooth(jz - 0.042, jz + 0.042, z); WTS[cur] += rem * (1 - s); rem *= s; cur = BACK[k][0]; }
  }
  WTS[cur] += rem;
  let n = 0, total = 0;
  outI[0] = outI[1] = outI[2] = outI[3] = 0; outW[0] = outW[1] = outW[2] = outW[3] = 0;
  for (let pass = 0; pass < 4; pass++) {
    let bi = -1, bw = 1e-5;
    for (let k = 0; k < 9; k++) if (WTS[k] > bw) { bw = WTS[k]; bi = k; }
    if (bi < 0) break;
    outI[n] = bi; outW[n] = bw; total += bw; WTS[bi] = 0; n++;
  }
  if (total <= 0) { outI[0] = B_HIPS; outW[0] = 1; total = 1; }
  for (let k = 0; k < 4; k++) outW[k] /= total;
}

function rng(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ---------------------------------------------------------------------------------------------------- shaders
const HEAD_VERT_DECL = `#include <common>
attribute vec2 aP;
attribute vec4 aAnim;
uniform float uShow[${N_PARTS}];
uniform float uT;
uniform float uSpd;
uniform float uSpin;
uniform float uSand;
uniform float uFlip;
uniform float uRing;
uniform float uLift;
uniform float uSquash;
uniform float uBounce;
uniform float uBlink;
uniform vec2 uBend;
uniform vec3 uHgPiv;
uniform vec3 uHgBase;
varying float vCosGlow;
varying float vCosShiny;
varying float vCosGlass;
vec3 cosRotY(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c); }
vec3 cosRotX(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x, p.y * c - p.z * s, p.y * s + p.z * c); }`;
const HEAD_VERT_NORMAL = `#include <beginnormal_vertex>
if (abs(aAnim.x - 2.0) < 0.5) objectNormal = cosRotY(objectNormal, uSpin);
if (abs(aAnim.x - 7.0) < 0.5) objectNormal = cosRotX(objectNormal, uFlip);`;
const HEAD_VERT_BEGIN = `#include <begin_vertex>
{
  float k = aAnim.x, w = aAnim.y, ph = aAnim.z;
  vCosGlow = aAnim.w; vCosShiny = aP.y; vCosGlass = 0.0;
  if (k > 0.5 && k < 1.5) {               // beach brim wobble
    transformed.y += w * sin(ph * 2.0 + uT * 3.2) * (0.003 + 0.009 * uSpd);
  } else if (k > 1.5 && k < 2.5) {        // umbrella canopy spin
    transformed = cosRotY(transformed, uSpin);
  } else if (k > 2.5 && k < 3.5) {        // alarm bells shake
    transformed.x += w * sin(uT * 188.5) * 0.004 * uRing;
    transformed.y += w * abs(sin(uT * 94.2)) * 0.002 * uRing;
  } else if (k > 3.5 && k < 4.5) {        // alarm light
    vCosGlow *= uBlink;
  } else if (k > 4.5 && k < 5.5) {        // the super tall hat bends
    float hh = max(transformed.y - ${BEND_Y0.toFixed(3)}, 0.0);
    transformed.xz += uBend * (hh * hh);
  } else if (k > 5.5 && k < 6.5) {        // gems twinkle
    vCosGlow *= 0.45 + 0.55 * max(0.0, sin(uT * 3.1 + ph));
  } else if (k > 6.5 && k < 7.5) {        // the hourglass: sand drains, then it flips
    if (w > 0.5 && w < 1.5) transformed = uHgPiv + (transformed - uHgPiv) * pow(max(1.0 - uSand, 0.0001), 0.3333);
    else if (w > 1.5 && w < 2.5) transformed = uHgBase + (transformed - uHgBase) * pow(max(uSand, 0.0001), 0.3333);
    else if (w > 2.5 && w < 3.5) transformed.xz = (transformed.xz - uHgPiv.xz) * (step(0.02, uSand) * step(uSand, 0.97)) + uHgPiv.xz;
    if (w > 3.5) vCosGlass = 1.0;
    transformed = uHgPiv + cosRotX(transformed - uHgPiv, uFlip);
  } else if (k > 7.5 && k < 8.5) {        // grass blades sway, droop with speed, squash under a hat
    float w2 = w * w;
    transformed.x += w2 * (sin(uT * 2.3 + ph) * 0.010 + sin(uT * 5.3 + ph * 1.7) * 0.006 * uSpd);
    transformed.z += w2 * (cos(uT * 1.9 + ph) * 0.006 - 0.035 * uSpd);
    transformed.y -= w2 * 0.014 * uSpd;
    transformed.y *= 1.0 - 0.7 * uSquash * w;
    transformed.xz *= 1.0 + 1.1 * uSquash * w;
  } else if (k > 8.5 && k < 9.5) {        // the wig bounces with the steps
    transformed.y += w * uBounce;
    transformed.xz *= 1.0 - w * uBounce * 1.5;
  }
  if (aP.x < 6.5) transformed.y += uLift;
}`;
const HEAD_VERT_PROJECT = `#include <project_vertex>
if (uShow[int(aP.x + 0.5)] < 0.5) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);`;
const HEAD_FRAG_DECL = `#include <common>
varying float vCosGlow;
varying float vCosShiny;
varying float vCosGlass;`;
const HEAD_FRAG_ROUGH = `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, 0.22, vCosShiny);`;
const HEAD_FRAG_EMISSIVE = `#include <emissivemap_fragment>
totalEmissiveRadiance += diffuseColor.rgb * vCosGlow;
if (vCosGlass > 0.5) {
  float cosF = abs(dot(normalize(vViewPosition), normal));
  if (cosF > 0.55) discard;
  totalEmissiveRadiance += vec3(0.55, 0.85, 1.0) * (1.0 - cosF) * 0.9;
}`;

const SH_C = [0.5, 1 - (SHIRT_ROW0 + SHIRT_H) / 2 / SHIRT_H];
const SHELL_VERT_DECL = `#include <common>
attribute vec4 aS;
uniform float uShowS[3];
uniform float uPop;
uniform float uGlowA;
varying float vSGlow;
varying float vSNoMap;`;
const SHELL_VERT_UV = `#include <uv_vertex>
#ifdef USE_MAP
if (aS.z > 0.5) vMapUv = vec2(${SH_C[0].toFixed(4)}, ${SH_C[1].toFixed(4)}) + (vMapUv - vec2(${SH_C[0].toFixed(4)}, ${SH_C[1].toFixed(4)})) / uPop;
#endif
#ifdef USE_EMISSIVEMAP
if (aS.z > 0.5) vEmissiveMapUv = vec2(${SH_C[0].toFixed(4)}, ${SH_C[1].toFixed(4)}) + (vEmissiveMapUv - vec2(${SH_C[0].toFixed(4)}, ${SH_C[1].toFixed(4)})) / uPop;
#endif
vSGlow = aS.y * uGlowA;
vSNoMap = aS.w;`;
const SHELL_VERT_PROJECT = `#include <project_vertex>
if (uShowS[int(aS.x + 0.5)] < 0.5) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);`;
const SHELL_FRAG_DECL = "#include <common>\nvarying float vSGlow;\nvarying float vSNoMap;";
const SHELL_FRAG_MAP = "#include <map_fragment>\nif (vSNoMap > 0.5) diffuseColor.rgb = diffuse;";
const SHELL_FRAG_EMISSIVE = "#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(0.7, 0.92, 1.0) * vSGlow;";

// skins (A4.5): one patch per instance, uCosSkin 0 none, 1 green, 2 magma; only uniforms change afterwards
const SKIN_NOISE = `
float cosH2(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float cosN2(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(cosH2(i), cosH2(i + vec2(1.0, 0.0)), u.x), mix(cosH2(i + vec2(0.0, 1.0)), cosH2(i + vec2(1.0, 1.0)), u.x), u.y); }
float cosCrack(vec2 p) { vec2 i = floor(p), f = fract(p); float d1 = 8.0, d2 = 8.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(float(x), float(y));
    vec2 o = vec2(cosH2(i + g), cosH2(i + g + 17.0)); float d = length(g + o - f);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; }
  return d2 - d1; }`;
const lin3 = (hex) => { const r = ((hex >> 16) & 255) / 255, g = ((hex >> 8) & 255) / 255, b = (hex & 255) / 255; return [r, g, b].map((c) => Math.pow(c, 2.2).toFixed(4)).join(", "); };
const FUR_SKIN_DECL = "#include <common>\nuniform float uCosSkin;\nuniform float uCosT;\nvarying vec3 vCosP;" + SKIN_NOISE;
const FUR_SKIN_COLOR = `{ if (uCosSkin > 0.5) {
  float sLum = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  float sDet = clamp(sLum / mix(0.40, 0.024, vPlatyMask.x), 0.4, 1.8);
  vec3 sCol = uCosSkin < 1.5 ? mix(vec3(${lin3(0xc9f2b0)}), vec3(${lin3(0x3fa34d)}), vPlatyMask.x)
                             : mix(vec3(${lin3(0x4a3328)}), vec3(${lin3(0x2a1a14)}), vPlatyMask.x);
  diffuseColor.rgb = sCol * sDet;
} }
#include <roughnessmap_fragment>`;
const FUR_SKIN_EMISSIVE = `#include <emissivemap_fragment>
if (uCosSkin > 1.5) {
  vec2 sq = vec2(vCosP.x * 1.2 + vCosP.y * 0.8, vCosP.z) * 15.0;
  float sN = cosN2(sq * 0.33 + vec2(uCosT * 0.07, -uCosT * 0.05));
  float sE = cosCrack(sq + vec2(0.0, uCosT * 0.12) + sN * 0.9);
  float sCr = 1.0 - smoothstep(0.02, 0.075, sE);
  float sHot = smoothstep(0.55, 0.95, sN + 0.2 * sin(uCosT * 1.6 + sq.x * 0.4));
  vec3 sGlow = mix(vec3(1.0, 0.28, 0.03), vec3(1.0, 0.8, 0.22), sHot);
  totalEmissiveRadiance += sGlow * sCr * (1.1 + 0.45 * sin(uCosT * 2.2 + sq.y * 0.5));
  totalEmissiveRadiance += vec3(0.35, 0.06, 0.0) * smoothstep(0.55, 0.9, sN) * 0.25;
} else if (uCosSkin > 0.5) {
  float sR = 1.0 - saturate(dot(normalize(vViewPosition), normal));
  totalEmissiveRadiance += vec3(0.25, 1.0, 0.4) * (sR * sR * 0.5);
}`;
const LEA_SKIN_DECL = "#include <common>\nuniform float uCosSkin;\nuniform float uCosT;";
const LEA_SKIN_COLOR = `{ if (uCosSkin > 0.5) {
  float sBill = step(0.01, vPlatyGlow.x), sSpur = step(0.01, vPlatyGlow.y) * (1.0 - sBill);
  float sLum = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  float sDet = clamp(sLum / 0.022, 0.45, 1.7);
  vec3 sCol = uCosSkin < 1.5
    ? mix(mix(vec3(${lin3(0x24502a)}), vec3(${lin3(0x2b5e2f)}), sBill), vec3(${lin3(0xa8ff9e)}), sSpur)
    : mix(mix(vec3(${lin3(0x2a1a14)}), vec3(${lin3(0x1a1110)}), sBill), vec3(${lin3(0xffb040)}), sSpur);
  diffuseColor.rgb = sCol * sDet;
} }
#include <roughnessmap_fragment>`;
const LEA_SKIN_EMISSIVE = `#include <emissivemap_fragment>
if (uCosSkin > 0.5) {
  float sBill = step(0.01, vPlatyGlow.x), sSpur = step(0.01, vPlatyGlow.y) * (1.0 - sBill);
  float sR = 1.0 - saturate(dot(normalize(vViewPosition), normal));
  if (uCosSkin > 1.5) {
    totalEmissiveRadiance += vec3(1.0, 0.38, 0.06) * ((1.0 - sBill) * (1.0 - sSpur) * (0.35 + 0.25 * sin(uCosT * 2.5)) + sBill * sR * sR * sR * sR * 0.9 + sSpur * 0.8);
  } else {
    totalEmissiveRadiance += vec3(0.4, 1.0, 0.45) * (sSpur * 0.5 + sR * sR * sR * 0.3);
  }
}`;

const DISC_VERT = `varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const DISC_FRAG = `uniform sampler2D uTex;
uniform float uT;
uniform float uSand;
uniform float uGly;
varying vec2 vUv;
float segD(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;
  float ring = texture2D(uTex, vUv).a;
  float am = -uT * 6.2831853 / 6.0, ah = -uT * 6.2831853 / 72.0;
  float hands = max(1.0 - smoothstep(0.007, 0.016, segD(p, vec2(0.0), vec2(sin(am), cos(am)) * 0.66)),
                    1.0 - smoothstep(0.012, 0.024, segD(p, vec2(0.0), vec2(sin(ah), cos(ah)) * 0.46)));
  // the hourglass glyph lies ACROSS the platypus (its bulbs show on both sides of the body); it flips every 8 s
  float cg = cos(uGly), sg = sin(uGly);
  vec2 q = vec2(p.x * cg - p.y * sg, p.x * sg + p.y * cg);
  float L = 0.36, Wd = 0.2, Nk = 0.025;
  float ax = abs(q.x);
  float wq = mix(Nk, Wd, smoothstep(0.0, 1.0, ax / L) * 0.35 + (ax / L) * 0.65);
  float inside = step(ax, L) * step(abs(q.y), wq);
  float outl = step(ax, L) * (1.0 - smoothstep(0.006, 0.016, abs(abs(q.y) - wq)));
  outl = max(outl, step(abs(q.y), Wd * 1.2) * (1.0 - smoothstep(0.008, 0.02, abs(ax - L))));
  float sandA = inside * step(0.0, q.x) * step(L * (1.0 - 0.85 * (1.0 - uSand)), q.x);
  float sandB = inside * step(q.x, 0.0) * step(-q.x, L) * step(L - 0.85 * L * uSand, -q.x);
  float stream = step(abs(q.y), 0.008) * step(ax, L * 0.9) * step(0.02, uSand) * step(uSand, 0.97) * step(q.x, 0.0);
  float sand = max(max(sandA, sandB), stream);
  vec3 cyan = vec3(0.5, 0.88, 1.0);
  vec3 col = mix(cyan, vec3(1.0, 0.82, 0.45), sand);
  float a = max(max(ring * 0.95, hands * 0.9), max(outl, sand * 0.9));
  a = max(a, inside * 0.16);
  a *= 0.78;
  gl_FragColor = vec4(col * (1.0 + 0.35 * outl), a);
}`;
const RING_VERT = `attribute vec4 aR;
uniform float uT;
varying vec3 vC;
varying float vA;
varying vec2 vQ;
varying float vMote;
void main() {
  float ri = aR.x;
  if (ri < 2.5) {
    float R = ri < 0.5 ? 0.75 : (ri < 1.5 ? 0.95 : 1.15);
    float tilt = ri < 0.5 ? 0.2094 : (ri < 1.5 ? -0.3142 : 0.4363);
    float spd = ri < 0.5 ? 0.7 : (ri < 1.5 ? -1.1 : 0.4);
    float a = aR.y + uT * spd;
    vec3 p = vec3(cos(a) * R, (aR.z - 0.5) * 0.05, sin(a) * R);
    p = vec3(p.x, p.y * cos(tilt) - p.z * sin(tilt), p.y * sin(tilt) + p.z * cos(tilt));
    float y0 = ri * 2.1 + uT * 0.15, cy = cos(y0), sy = sin(y0);
    p = vec3(p.x * cy + p.z * sy, p.y, -p.x * sy + p.z * cy);
    p.y += 0.34 + 0.05 * sin(uT * 1.3 + ri * 2.0);
    vC = vec3(0.3, 0.65, 1.0);
    vA = 0.95; vQ = vec2(0.0, aR.z * 2.0 - 1.0); vMote = 0.0;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  } else {
    float ph = aR.y;
    float t = fract(uT / 1.4 + ph);
    float ang = ph * 37.0 + t * 2.4;
    float R = 0.72 + 0.48 * fract(ph * 7.31);
    vec3 c = vec3(cos(ang) * R, 0.06 + t * 1.0, sin(ang) * R);
    vec4 mv = modelViewMatrix * vec4(c, 1.0);
    mv.xy += aR.zw * 0.035 * (1.0 - t * 0.4);
    vA = sin(t * 3.14159); vC = vec3(0.36, 1.0, 0.5); vQ = aR.zw; vMote = 1.0;
    gl_Position = projectionMatrix * mv;
  }
}`;
const RING_FRAG = `varying vec3 vC;
varying float vA;
varying vec2 vQ;
varying float vMote;
void main() {
  float d = vMote > 0.5 ? length(vQ) : abs(vQ.y);
  float a = vA * (1.0 - smoothstep(vMote > 0.5 ? 0.3 : 0.45, 1.0, d));
  vec3 core = vMote > 0.5 ? vec3(0.85, 1.0, 0.88) : vec3(0.82, 0.94, 1.0);
  gl_FragColor = vec4(mix(vC, core, (1.0 - smoothstep(0.0, 0.5, d)) * 0.8), a);
}`;

// ---------------------------------------------------------------------------------------------------- builders
function makeHeadBuilder(THREE) {
  const B = { pos: [], col: [], uv: [], ap: [], an: [], idx: [], part: 0, shiny: 0, kind: 0, w: 0, ph: 0, glow: 0, tris: new Array(N_PARTS).fill(0) };
  const v3 = new THREE.Vector3(), cc = new THREE.Color();
  B.color = (hex, k) => { cc.setHex(hex); const m = k === undefined ? 1 : k; return [cc.r * m, cc.g * m, cc.b * m]; };
  B.vtx = (x, y, z, c, u, v, m) => {
    if (m) { v3.set(x, y, z).applyMatrix4(m); x = v3.x; y = v3.y; z = v3.z; }
    B.pos.push(x, y, z); B.col.push(c[0], c[1], c[2]); B.uv.push(u, v);
    B.ap.push(B.part, B.shiny); B.an.push(B.kind, B.w, B.ph, B.glow);
    return B.pos.length / 3 - 1;
  };
  B.tri = (a, b, c) => { B.idx.push(a, b, c); B.tris[B.part]++; };
  B.grid = (base, ni, nj) => {
    const row = nj + 1;
    for (let i = 0; i < ni; i++) for (let j = 0; j < nj; j++) { const a = base + i * row + j, b = a + 1, c = a + row, d = c + 1; B.tri(a, c, b); B.tri(b, c, d); }
  };
  return B;
}
// atlas uv of a tile at (s, t) in 0..1 (t = 1 the top of the tile on the canvas)
function tuv(tile, s, t) { const T = ATLAS_TILES[tile]; return [(T[0] + 2 + s * (T[2] - 4)) / ATLAS, 1 - (T[1] + 2 + (1 - t) * (T[3] - 4)) / ATLAS]; }
const WHITE_UV = tuv("white", 0.5, 0.5);

// a lathe around +Y: prof = [[r, y], ...]; o = { segs, m, tile, col(i, j) -> [r,g,b], a0, a1, anim(i, j, ang), radius(i, ang, r) }
function lathe(B, prof, o) {
  const segs = o.segs, n = prof.length, base = B.pos.length / 3;
  const a0 = o.a0 || 0, a1 = o.a1 === undefined ? TAU : o.a1;
  for (let i = 0; i < n; i++) for (let j = 0; j <= segs; j++) {
    const ang = lerp(a0, a1, j / segs);
    let r = prof[i][0], y = prof[i][1];
    if (o.shape) { const s = o.shape(i, ang, r, y); r = s[0]; y = s[1]; }
    if (o.anim) o.anim(i, j, ang);
    const c = typeof o.col === "function" ? o.col(i, j, ang) : o.col;
    const uv = o.tile ? tuv(o.tile, j / segs, n > 1 ? 1 - i / (n - 1) : 0.5) : WHITE_UV;
    B.vtx(Math.cos(ang) * r, y, Math.sin(ang) * r, c, uv[0], uv[1], o.m);
  }
  B.grid(base, n - 1, segs);
}
// a tube along points (rigid)
function tube(B, pts, rad, segs, c, m, tile) {
  const base = B.pos.length / 3, n = pts.length;
  for (let i = 0; i < n; i++) {
    const p = pts[i], a = pts[i > 0 ? i - 1 : 0], b = pts[i < n - 1 ? i + 1 : n - 1];
    let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2];
    const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
    let rx = 0, ry = 1, rz = 0;
    if (Math.abs(ty) > 0.9) { rx = 0; ry = 0; rz = 1; }
    let sx = ty * rz - tz * ry, sy = tz * rx - tx * rz, sz = tx * ry - ty * rx;
    const sl = Math.hypot(sx, sy, sz) || 1; sx /= sl; sy /= sl; sz /= sl;
    const ux = sy * tz - sz * ty, uy = sz * tx - sx * tz, uz = sx * ty - sy * tx;
    const r = typeof rad === "function" ? rad(i / Math.max(1, n - 1)) : rad;
    for (let j = 0; j <= segs; j++) {
      const an = (j / segs) * TAU, ca = Math.cos(an) * r, sa = Math.sin(an) * r;
      const uv = tile ? tuv(tile, j / segs, i / Math.max(1, n - 1)) : WHITE_UV;
      B.vtx(p[0] + sx * ca + ux * sa, p[1] + sy * ca + uy * sa, p[2] + sz * ca + uz * sa, typeof c === "function" ? c(i, j) : c, uv[0], uv[1], m);
    }
  }
  B.grid(base, n - 1, segs);
}
// an octahedron gem (8 tris)
function gem(B, x, y, z, r, h, c, m) {
  const P = [[x, y + h, z], [x + r, y, z], [x, y, z + r], [x - r, y, z], [x, y, z - r], [x, y - h * 0.7, z]];
  const F = [[0, 2, 1], [0, 3, 2], [0, 4, 3], [0, 1, 4], [5, 1, 2], [5, 2, 3], [5, 3, 4], [5, 4, 1]];
  for (const f of F) {
    // flat-shaded: own vertices per face
    const a = B.vtx(P[f[0]][0], P[f[0]][1], P[f[0]][2], c, WHITE_UV[0], WHITE_UV[1], m);
    const b = B.vtx(P[f[1]][0], P[f[1]][1], P[f[1]][2], c, WHITE_UV[0], WHITE_UV[1], m);
    const d = B.vtx(P[f[2]][0], P[f[2]][1], P[f[2]][2], c, WHITE_UV[0], WHITE_UV[1], m);
    B.tri(a, b, d);
  }
}
// a low ellipsoid (ws x hs) with a lumpy radius
function blob(B, x, y, z, rx, ry, rz, ws, hs, cFn, m, tile, R) {
  const base = B.pos.length / 3;
  for (let i = 0; i <= hs; i++) {
    const th = (i / hs) * PI, sy = Math.cos(th), sr = Math.sin(th);
    for (let j = 0; j <= ws; j++) {
      const ph = (j / ws) * TAU, k = i === 0 || i === hs || j === ws ? 1 : 0.9 + R() * 0.2;
      const uv = tile ? tuv(tile, j / ws, 1 - i / hs) : WHITE_UV;
      B.vtx(x + Math.cos(ph) * sr * rx * k, y + sy * ry * k, z + Math.sin(ph) * sr * rz * k, cFn(sy), uv[0], uv[1], m);
    }
  }
  const row = ws + 1;
  for (let i = 0; i < hs; i++) for (let j = 0; j < ws; j++) {
    const a = base + i * row + j, b = a + 1, c = a + row, d = c + 1;
    if (i !== 0) B.tri(a, c, b);
    if (i !== hs - 1) B.tri(b, c, d);
  }
}
// a flat disc fan (n tris) facing along the matrix's +Y
function fan(B, r, n, c, m, cc, uvFn) {
  const base = B.pos.length / 3;
  const u0 = uvFn ? uvFn(0, 0) : WHITE_UV;
  B.vtx(0, 0, 0, cc || c, u0[0], u0[1], m);
  for (let j = 0; j <= n; j++) { const a = (j / n) * TAU, uv = uvFn ? uvFn(Math.cos(a), Math.sin(a)) : WHITE_UV; B.vtx(Math.cos(a) * r, 0, Math.sin(a) * r, c, uv[0], uv[1], m); }
  for (let j = 0; j < n; j++) B.tri(base, base + 2 + j, base + 1 + j);
}
// head surface point in crownAnchor space
const S5 = [0, 0, 0, 0, 0];
function headPt(z, th, off) { platypusSurface(z, th, off, S5); return [S5[0] - HO[0], S5[1] - HO[1], S5[2] - HO[2], S5[3], S5[4]]; }

function buildHead(THREE, onlyWig) {
  const B = makeHeadBuilder(THREE);
  const M = THREE.Matrix4;
  const hatM = new M().makeTranslation(0, HAT_Y, HAT_Z).multiply(new M().makeRotationX(HAT_TILT));
  const hatM0 = hatM, tallM = new M().makeTranslation(0, HAT_Y, HAT_Z - 0.004).multiply(new M().makeRotationX(0.07));
  const at = (m, x, y, z) => new M().copy(m).multiply(new M().makeTranslation(x, y, z));
  const C = (hex, k) => B.color(hex, k);
  const reset = () => { B.kind = 0; B.w = 0; B.ph = 0; B.glow = 0; B.shiny = 0; };
  // the band over the head from cheek to cheek (alarm / umbrella "headband")
  const headband = (hex) => {
    const pts = [];
    for (let i = 0; i <= 8; i++) { const p = headPt(0.292, lerp(PI / 2 - 1.25, PI / 2 + 1.25, i / 8), 0.004); pts.push([p[0], p[1], p[2]]); }
    tube(B, pts, 0.0055, 3, C(hex));
  };

  if (!onlyWig) {
    // ---- Beach Hat (straw, floppy brim, red band, a flower on the left)
    B.part = PART.beach; reset();
    const STRAW = C(0xe8c872);
    lathe(B, [[0.052, 0], [0.054, 0.018], [0.048, 0.034], [0.03, 0.043], [0, 0.046]], { segs: 20, m: hatM, tile: "straw", col: STRAW });
    B.kind = 1;
    lathe(B, [[0.05, 0.003], [0.085, -0.002], [0.116, -0.012]], {
      segs: 24, m: hatM, tile: "straw", col: (i) => C(0xe8c872, i === 2 ? 0.9 : 1),
      shape: (i, a, r, y) => [r, y - (i / 2) * 0.012 * Math.pow(Math.sin(a), 2)],
      anim: (i, j, a) => { B.w = i / 2; B.ph = a; },
    });
    B.kind = 0;
    lathe(B, [[0.0545, 0.005], [0.0552, 0.017]], { segs: 20, m: hatM, col: C(0xd94b3d) });
    {
      const fm = at(hatM, 0.057, 0.011, 0.0).multiply(new M().makeRotationZ(-PI / 2));
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * TAU;
        fan(B, 0.0075, 5, C(0xfff4f0), at(fm, Math.cos(a) * 0.008, 0.0005, Math.sin(a) * 0.008));
      }
      fan(B, 0.005, 5, C(0xffcf33), at(fm, 0, 0.0015, 0));
    }

    // ---- Umbrella Hat (spins)
    B.part = PART.umbrella; reset();
    headband(0xdddddd);
    B.shiny = 1; lathe(B, [[0.018, 0], [0.016, 0.01], [0, 0.014]], { segs: 8, col: C(0xdddddd) }); B.shiny = 0;
    tube(B, [[0, 0.01, 0], [0, 0.135, 0]], 0.004, 6, C(0xdddddd));
    B.kind = 2;
    const PAN = [0xff5a5a, 0xffe14d, 0x4dc3ff, 0xffffff];
    for (let p = 0; p < 8; p++) {
      lathe(B, [[0.004, 0.172], [0.09, 0.158], [0.17, 0.122]], {
        segs: 4, a0: (p / 8) * TAU, a1: ((p + 1) / 8) * TAU, col: (i) => C(PAN[p % 4], i === 0 ? 1.05 : 1),
        shape: (i, a, r, y) => { if (i < 2) return [r, y]; const u = ((a / TAU) * 8) % 1, sag = Math.sin(PI * u); return [r * (1 - 0.05 * sag), y + 0.01 * sag]; },
      });
    }
    blob(B, 0, 0.178, 0, 0.009, 0.009, 0.009, 6, 4, () => C(0xff5a5a), null, null, () => 0.5);

    // ---- Alarm Hat (a twin-bell alarm clock on a headband; the light blinks, ring() shakes the bells)
    B.part = PART.alarm; reset();
    headband(0xd4a73a);
    {
      const cy = 0.066, cm = new M().makeTranslation(0, cy, 0).multiply(new M().makeRotationX(PI / 2));
      const RED = C(0xe2262e);
      // body: back plate, side, front bezel (lathe around the clock's axis, z forward)
      lathe(B, [[0, -0.016], [0.04, -0.016], [0.045, -0.01], [0.046, 0.01], [0.044, 0.016], [0.038, 0.016]], { segs: 16, m: cm, col: (i) => (i === 0 ? C(0xb81d24) : RED) });
      // the face (atlas clock), facing forward
      const fm = new M().makeTranslation(0, cy, 0.0135).multiply(new M().makeRotationX(PI / 2));
      const base = B.pos.length / 3;
      const clk = (x, y) => tuv("clock", 0.5 + x * 0.48, 0.5 + y * 0.48);
      { const uv = clk(0, 0); B.vtx(0, 0, 0, C(0xffffff), uv[0], uv[1], fm); }
      for (let j = 0; j <= 16; j++) {
        const a = (j / 16) * TAU, x = Math.cos(a), y = Math.sin(a);
        // fm maps local (x, 0, z) -> (x, -z, 0): local z = -(clock up)
        const uv = clk(x, -y);
        B.vtx(x * 0.039, 0, y * 0.039, C(0xffffff), uv[0], uv[1], fm);
      }
      for (let j = 0; j < 16; j++) B.tri(base, base + 1 + j, base + 2 + j);
      // bells (shake), hammer
      B.kind = 3; B.w = 1; B.shiny = 1;
      for (const sd of [-1, 1]) {
        const bm = new M().makeTranslation(sd * 0.03, cy + 0.04, -0.002).multiply(new M().makeRotationZ(-sd * 0.5));
        lathe(B, [[0.0185, 0], [0.017, 0.008], [0.011, 0.015], [0, 0.0185]], { segs: 8, m: bm, col: C(0xd4a73a) });
      }
      tube(B, [[0, cy + 0.044, -0.008], [0, cy + 0.058, -0.008]], 0.002, 4, C(0xd4a73a));
      blob(B, 0, cy + 0.06, -0.008, 0.006, 0.004, 0.004, 5, 3, () => C(0xd4a73a), null, null, () => 0.5);
      reset();
      // the red light on top (blinks)
      B.kind = 4; B.glow = 2.2;
      blob(B, 0, cy + 0.05, 0.012, 0.0075, 0.0075, 0.0075, 6, 4, () => C(0xff2a2a), null, null, () => 0.5);
      reset();
      // feet + a wind-up key on the back
      for (const sd of [-1, 1]) tube(B, [[sd * 0.026, cy - 0.04, 0], [sd * 0.034, cy - 0.06, 0]], 0.004, 4, C(0xd4a73a));
      tube(B, [[0, cy, -0.017], [0, cy, -0.026]], 0.0025, 4, C(0xd4a73a));
      tube(B, [[-0.012, cy, -0.028], [0.012, cy, -0.028]], 0.004, 4, C(0xd4a73a));
    }

    // ---- Top Hat / Super Tall Top Hat
    const topHat = (tall) => {
      reset();
      const hatM = tall ? tallM : hatM0;
      const H = tall ? TALL_H : 0.11;
      const silk = C(0x1b1b1f);
      if (tall) B.kind = 5;
      const prof = tall ? [[0.046, 0.004], [0.045, 0.21], [0.044, 0.42], [0.043, 0.64], [0.042, H], [0, H]] : [[0.046, 0.004], [0.042, H], [0, H]];
      lathe(B, prof, { segs: tall ? 14 : 16, m: hatM, tile: "silk", col: silk });
      B.kind = 0;
      lathe(B, [[0.046, 0.0], [0.075, 0.003], [0.077, 0.008], [0.046, 0.006]], {
        segs: 16, m: hatM, tile: "silk", col: silk,
        shape: (i, a, r, y) => [r, y + 0.016 * Math.pow(Math.cos(a), 2) * clamp((r - 0.046) / 0.031, 0, 1)],
      });
      lathe(B, [[0.0468, 0.008], [0.0462, 0.026]], { segs: tall ? 14 : 16, m: hatM, col: C(0x7a1020) });
      if (tall) { if (tall) B.kind = 5; lathe(B, [[0.0438, H * 0.66], [0.0435, H * 0.66 + 0.022]], { segs: 14, m: hatM, col: C(0xd4a73a) }); B.kind = 0; }
      else { B.shiny = 1; tube(B, [[0, 0.017, 0.046], [0, 0.017, 0.049]], 0.008, 4, C(0xd4a73a), hatM); B.shiny = 0; }
    };
    B.part = PART.tophat; topHat(false);
    B.part = PART.tallhat; topHat(true);

    // ---- Sparkly Crown (5 points, 5 big gems on the points, 5 small gems on the band, a velvet cap)
    B.part = PART.crown; reset();
    {
      const N = 30, R0 = 0.047, R1 = 0.043, base = B.pos.length / 3;
      B.glow = 0.15; B.shiny = 1;
      const top = (j) => { const u = ((j / N) * 5) % 1; return 0.035 + 0.025 * (1 - Math.abs(2 * u - 1)) * (1 - Math.abs(2 * u - 1)); };
      for (let ring = 0; ring < 4; ring++) for (let j = 0; j <= N; j++) {
        const a = (j / N) * TAU + PI / 2, ty = top(j);
        const r = ring === 0 || ring === 1 ? R0 : R1, y = ring === 0 || ring === 3 ? 0 : ty;
        const uv = tuv("gold", j / N, y / 0.06);
        B.vtx(Math.cos(a) * r, y, Math.sin(a) * r, C(0xffffff), uv[0], uv[1], hatM);
      }
      B.grid(base, 3, N);
      const GEM = [0xff2d55, 0x2d7dff, 0x2ddf6a, 0xb44dff, 0xe8fbff];
      B.kind = 6; B.glow = 0.35;
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * TAU + PI / 2 + (0.5 / 5) * TAU;
        B.ph = k * 1.7;
        gem(B, Math.cos(a) * (R0 + 0.002), 0.06 + 0.004, Math.sin(a) * (R0 + 0.002), 0.0085, 0.012, C(GEM[k]), hatM);
        const a2 = a + PI / 5;
        B.ph = k * 2.3 + 1;
        gem(B, Math.cos(a2) * (R0 + 0.004), 0.016, Math.sin(a2) * (R0 + 0.004), 0.006, 0.006, C(GEM[(k + 2) % 5]), hatM);
      }
      reset();
      lathe(B, [[0, 0.046], [0.03, 0.04], [0.044, 0.012]], { segs: 12, m: hatM, col: C(0x9b1030) });
    }

    // ---- Hourglass Hat (a brass skullcap, two discs, three rods, glass bulbs; the sand drains and it flips)
    B.part = PART.hghat; reset();
    {
      const BR = C(0xc9a227);
      B.shiny = 1;
      lathe(B, [[0, 0.022], [0.035, 0.017], [0.05, 0.002]], { segs: 14, m: hatM, tile: "brass", col: BR });
      B.kind = 7; B.w = 0;
      for (const y of [0.027, 0.093]) lathe(B, [[0, y + 0.004], [0.035, y + 0.004], [0.036, y - 0.004], [0, y - 0.004]], { segs: 10, m: hatM, tile: "brass", col: BR });
      for (let k = 0; k < 3; k++) { const a = PI / 2 + (k / 3) * TAU; tube(B, [[Math.cos(a) * 0.031, 0.026, Math.sin(a) * 0.031], [Math.cos(a) * 0.031, 0.094, Math.sin(a) * 0.031]], 0.0022, 4, BR, hatM); }
      B.shiny = 0;
      // sand: top cone (w 1), bottom mound (w 2), stream (w 3)
      B.w = 1; lathe(B, [[0, 0.061], [0.021, 0.077], [0, 0.0775]], { segs: 8, m: hatM, col: C(0xffd27a) });
      B.w = 2; lathe(B, [[0.025, 0.031], [0.012, 0.038], [0, 0.042]], { segs: 8, m: hatM, col: C(0xffd27a) });
      B.w = 3; tube(B, [[0, 0.033], [0, 0.06]].map((p) => [0, p[1], 0]), 0.0012, 3, C(0xffd27a), hatM);
      // glass (rim-lit, see-through)
      B.w = 4; B.shiny = 1;
      lathe(B, [[0.004, 0.06], [0.022, 0.07], [0.029, 0.08], [0.023, 0.09]], { segs: 10, m: hatM, col: C(0xbfe9ff) });
      lathe(B, [[0.023, 0.03], [0.029, 0.04], [0.022, 0.05], [0.004, 0.06]], { segs: 10, m: hatM, col: C(0xbfe9ff) });
      reset();
    }

    // ---- Grass Hair / Tall Grass Hair (blades rooted on the head; sway; squashed out sideways under a hat)
    const grassTuft = (n, h0, h1, seed, daisies) => {
      const R = rng(seed);
      reset(); B.kind = 8;
      const tips = [];
      for (let i = 0; i < n; i++) {
        const rr = Math.sqrt((i + 0.5) / n), ga = i * 2.39996;
        const z = 0.292 + Math.cos(ga) * rr * 0.04, th = PI / 2 + Math.sin(ga) * rr * 0.62;
        const p = headPt(z, th, 0.001);
        const h = lerp(h0, h1, R());
        // grows along a mix of the head normal and up, leaning out
        let dx = p[3] * 0.5 + (R() - 0.5) * 0.25, dy = 1, dz = (z - 0.292) * 6 + (R() - 0.5) * 0.3 - 0.15;
        const dl = Math.hypot(dx, dy, dz); dx /= dl; dy /= dl; dz /= dl;
        const yaw = R() * PI, wx = Math.cos(yaw), wz = Math.sin(yaw);
        const wid = daisies ? 0.013 : 0.011, base = B.pos.length / 3;
        B.ph = R() * TAU;
        const T = [0, 0.55, 1], Wd = [1, 0.7, 0.12];
        for (let r = 0; r < 3; r++) {
          const t = T[r], bend = t * t * 0.25 * h;
          const cx = p[0] + dx * h * t + dx * bend * 0.6, cy = p[1] + dy * h * t - bend * 0.5, cz = p[2] + dz * h * t + dz * bend * 0.6;
          B.w = t;
          const col = [lerp(0.03, 0.2, t), lerp(0.2, 0.67, t), lerp(0.012, 0.1, t)];
          for (let s = -1; s <= 1; s += 2) { const uv = tuv("grass", s < 0 ? 0 : 1, t); B.vtx(cx + wx * s * wid * Wd[r] * 0.5, cy, cz + wz * s * wid * Wd[r] * 0.5, col, uv[0], uv[1]); }
          if (r === 2) tips.push([cx, cy, cz, B.ph]);
        }
        B.grid(base, 2, 1);
      }
      if (daisies) {
        for (let d = 0; d < 3; d++) {
          const tp = tips[Math.floor((d + 0.5) * tips.length / 3)];
          B.w = 1; B.ph = tp[3]; B.glow = 0.45;
          const dm = new M().makeTranslation(tp[0], tp[1] + 0.002, tp[2]).multiply(new M().makeRotationX(-0.6));
          const base = B.pos.length / 3;
          B.vtx(0, 0.002, 0, C(0xffffff), WHITE_UV[0], WHITE_UV[1], dm);
          for (let j = 0; j <= 12; j++) { const a = (j / 12) * TAU, r = j % 2 ? 0.006 : 0.016; B.vtx(Math.cos(a) * r, 0, Math.sin(a) * r, C(0xffffff), WHITE_UV[0], WHITE_UV[1], dm); }
          for (let j = 0; j < 12; j++) B.tri(base, base + 2 + j, base + 1 + j);
          fan(B, 0.0055, 5, C(0xffd23f), new M().copy(dm).multiply(new M().makeTranslation(0, 0.0025, 0)));
          B.glow = 0;
        }
      }
      reset();
    };
    B.part = PART.grass; grassTuft(28, 0.06, 0.1, 14, false);
    B.part = PART.tallgrass; grassTuft(36, 0.16, 0.28, 15, true);
  }

  // ---- Boomerang Wig (9 curly blobs over the head + 2 ringlets at the sides; bounces)
  B.part = PART.wig; reset(); B.kind = 9;
  {
    const R = rng(9);
    const BL = [[0.31, PI / 2, 0.02, 0.046], [0.272, PI / 2, 0.026, 0.054], [0.232, PI / 2, 0.02, 0.05], [0.248, PI / 2 - 0.78, 0.014, 0.047], [0.248, PI / 2 + 0.78, 0.014, 0.047],
      [0.288, PI / 2 - 1.08, 0.008, 0.042], [0.288, PI / 2 + 1.08, 0.008, 0.042], [0.326, PI / 2 - 0.5, 0.008, 0.036], [0.326, PI / 2 + 0.5, 0.008, 0.036]];
    for (const b of BL) {
      const p = headPt(b[0], b[1], b[2]);
      const wy = clamp((p[1] + 0.05) / 0.09, 0, 1);
      B.w = wy * 0.9 + 0.1;
      blob(B, p[0], p[1], p[2], b[3], b[3] * 0.82, b[3], 6, 5, (sy) => C(sy > -0.35 ? 0xffd866 : 0xf0b84a, 0.92 + 0.12 * sy), null, "curl", () => 0.3 + R() * 0.4);
    }
    // ringlets: helixes hanging down at the cheeks
    B.w = 0.05;
    for (const sd of [-1, 1]) {
      const p = headPt(0.278, PI / 2 + sd * 1.25, 0.02), pts = [];
      for (let i = 0; i < 6; i++) { const t = i / 5, a = t * TAU * 1.25; pts.push([p[0] + sd * (0.006 + Math.cos(a) * 0.008), p[1] - t * 0.065, p[2] + Math.sin(a) * 0.008]); }
      tube(B, pts, (t) => 0.0115 * (1 - t * 0.35), 4, (i) => C(i % 2 ? 0xffd866 : 0xf0b84a), null, "curl");
    }
    reset();
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(B.pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(B.col, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(B.uv, 2));
  g.setAttribute("aP", new THREE.Float32BufferAttribute(B.ap, 2));
  g.setAttribute("aAnim", new THREE.Float32BufferAttribute(B.an, 4));
  g.setIndex(B.idx);
  g.computeVertexNormals();
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.35, 0), 0.7);
  const piv = new THREE.Vector3(HG_PIV_L[0], HG_PIV_L[1], HG_PIV_L[2]).applyMatrix4(hatM);
  const hb = new THREE.Vector3(HG_BASE_L[0], HG_BASE_L[1], HG_BASE_L[2]).applyMatrix4(hatM);
  return { geo: g, tris: B.tris.slice(), hgPiv: piv, hgBase: hb };
}

// ---- the body shell (shirts) + suit / armor extras: a SkinnedMesh
function buildShell(THREE) {
  const pos = [], col = [], uv = [], si = [], sw = [], as = [], idx = [];
  const SI = [0, 0, 0, 0], SW = [1, 0, 0, 0], S = [0, 0, 0, 0, 0];
  const cc = new THREE.Color();
  const C = (hex, k) => { cc.setHex(hex); const m = k === undefined ? 1 : k; return [cc.r * m, cc.g * m, cc.b * m]; };
  const tris = [0, 0, 0];
  let part = 0, glow = 0, pop = 0, bone = -1, noMap = 0;
  const vtx = (x, y, z, c, u, v, zSkin) => {
    if (bone >= 0) { SI[0] = bone; SI[1] = SI[2] = SI[3] = 0; SW[0] = 1; SW[1] = SW[2] = SW[3] = 0; }
    else bodySkin(clamp(zSkin === undefined ? z : zSkin, -0.5, 0.37), SI, SW);
    pos.push(x, y, z); col.push(c[0], c[1], c[2]); uv.push(u, v);
    si.push(SI[0], SI[1], SI[2], SI[3]); sw.push(SW[0], SW[1], SW[2], SW[3]); as.push(part, glow, pop, noMap);
    return pos.length / 3 - 1;
  };
  const tri = (a, b, c) => { idx.push(a, b, c); tris[part]++; };
  const grid = (base, ni, nj) => { const row = nj + 1; for (let i = 0; i < ni; i++) for (let j = 0; j < nj; j++) { const a = base + i * row + j, b = a + 1, c = a + row, d = c + 1; tri(a, b, c); tri(b, d, c); } };
  // the print's uv at body (z, th)
  const printUV = (z, th) => {
    const u = (th - (PI / 2 - SH_A)) / (2 * SH_A);
    const row = SHIRT_ROW0 + ((SH_Z1 - z) / (SH_Z1 - SH_Z0)) * (SHIRT_H - SHIRT_ROW0);
    return [u, 1 - row / SHIRT_H];
  };
  // a patch on the body: z0..z1 x th0..th1; off(u, v); colour; uvMode "print" | "white"
  const patch = (z0, z1, nz, th0, th1, nth, offFn, c, uvMode, zSkinFn) => {
    const base = pos.length / 3;
    for (let i = 0; i <= nz; i++) for (let j = 0; j <= nth; j++) {
      const u = i / nz, v = j / nth, z = lerp(z0, z1, u), th = lerp(th0, th1, v);
      platypusSurface(z, th, offFn(u, v), S);
      const t = uvMode === "print" ? printUV(z, th) : SHIRT_WHITE;
      vtx(S[0], S[1], S[2], typeof c === "function" ? c(u, v) : c, t[0], t[1], zSkinFn ? zSkinFn(z) : undefined);
    }
    grid(base, nz, nth);
  };

  // the shirt itself: all the way round, tucked in at both ends
  part = 0; pop = 1;
  patch(SH_Z0, SH_Z1, SH_NZ, -PI / 2, PI * 1.5, SH_NTH, (u) => 0.0078 - 0.0058 * Math.pow(Math.abs(2 * u - 1), 6),
    (u, v) => { const k = 0.86 + 0.14 * Math.sin(lerp(-PI / 2, PI * 1.5, v)) * 0.5 + 0.07; return [k, k, k]; }, "print");
  pop = 0;

  // ---- suit extras: tails over the tail (rigid on tail1), a white collar, lapels, a red tie, 3 gold buttons
  part = SH_SUIT; noMap = 1;
  const LAPEL = C(0x121826);
  // swallow tails: two tapering flaps lying on the rump and the tail (rigid on tail1)
  bone = B_TAIL1;
  for (const sd of [-1, 1]) {
    const base = pos.length / 3;
    for (let i = 0; i <= 3; i++) for (let j = 0; j <= 2; j++) {
      const u = i / 3, v = j / 2, z = lerp(-0.15, -0.335, u);
      const th = PI / 2 + sd * lerp(0.035, lerp(0.62, 0.2, u * u), v);
      platypusSurface(z, th, 0.0085 + 0.004 * u, S);
      vtx(S[0], S[1], S[2], C(0x1d2433, (0.95 - 0.2 * u) * (j === 0 ? 0.8 : 1)), 0, 0);
    }
    grid(base, 3, 2);
  }
  bone = -1;
  // the white shirt collar right round the neck, the jacket collar folded over it
  patch(0.224, 0.247, 1, -PI / 2, PI * 1.5, 16, (u) => 0.011 + 0.004 * u, (u, v) => C(0xf4f4f4, 0.85 + 0.15 * Math.sin(lerp(-PI / 2, PI * 1.5, v)) * 0.5 + 0.08), "white");
  patch(0.205, 0.226, 1, PI / 2 - 1.3, PI / 2 + 1.3, 8, () => 0.0125, LAPEL, "white");
  // a red pocket square on the left chest
  {
    platypusSurface(0.135, 0.42, 0.012, S);
    const x = S[0], y = S[1], z = S[2];
    const a = vtx(x, y + 0.013, z - 0.012, C(0xe0405a), 0, 0), b = vtx(x + 0.002, y - 0.002, z - 0.016, C(0xc41e3a), 0, 0), c = vtx(x + 0.002, y - 0.002, z + 0.012, C(0xc41e3a), 0, 0), d = vtx(x, y + 0.009, z + 0.004, C(0xf4f4f4), 0, 0);
    tri(a, b, c); tri(a, c, d);
  }
  for (const sd of [-1, 1]) {
    patch(0.15, 0.214, 2, -PI / 2 + sd * 0.22, -PI / 2 + sd * 0.95, 2, (u) => 0.012 + 0.002 * u, LAPEL, "white");
  }
  {
    // the tie: a kite down the chest
    const base = pos.length / 3, Z = [0.222, 0.2, 0.17, 0.14, 0.118], Wt = [0.07, 0.05, 0.13, 0.18, 0.01];
    for (let i = 0; i < 5; i++) for (let s = -1; s <= 1; s += 2) {
      platypusSurface(Z[i], -PI / 2 + s * Wt[i], 0.0135, S);
      vtx(S[0], S[1], S[2], C(0xc41e3a, i === 0 ? 0.8 : 1), SHIRT_WHITE[0], SHIRT_WHITE[1]);
    }
    for (let i = 0; i < 4; i++) { const a = base + i * 2; tri(a, a + 1, a + 2); tri(a + 1, a + 3, a + 2); }
  }
  for (let k = 0; k < 2; k++) {
    platypusSurface(0.19 - k * 0.032, -PI / 2 + 0.5, 0.013, S);
    const x = S[0], y = S[1], z = S[2], nx = S[3], ny = S[4], r = 0.0055;
    const P = [[x + nx * 0.004, y + ny * 0.004, z], [x + r, y, z], [x, y, z + r], [x - r, y, z], [x, y, z - r], [x, y - r * 0.5, z]];
    const F = [[0, 1, 2], [0, 2, 3], [0, 3, 4], [0, 4, 1]];
    for (const f of F) { const a = vtx(P[f[0]][0], P[f[0]][1], P[f[0]][2], C(0xd4a73a), SHIRT_WHITE[0], SHIRT_WHITE[1]); const b = vtx(P[f[1]][0], P[f[1]][1], P[f[1]][2], C(0xd4a73a, 0.8), SHIRT_WHITE[0], SHIRT_WHITE[1]); const c = vtx(P[f[2]][0], P[f[2]][1], P[f[2]][2], C(0xd4a73a, 0.8), SHIRT_WHITE[0], SHIRT_WHITE[1]); tri(a, c, b); }
  }

  // ---- armor extras: a raised back plate (shows the engraving), two pauldrons, a tail guard, a glowing glass inset
  part = SH_ARMOR; noMap = 0;
  const tuck = (u, v, lo, hi) => lo + (hi - lo) * Math.sin(PI * u) * Math.sin(PI * v);
  patch(0.07, 0.205, 3, PI / 2 - 0.8, PI / 2 + 0.8, 4, (u, v) => tuck(u, v, 0.011, 0.02), [1.05, 1.05, 1.05], "print");
  for (const sd of [-1, 1]) {
    const th0 = sd < 0 ? PI / 2 - 1.65 : PI / 2 + 0.85, th1 = sd < 0 ? PI / 2 - 0.85 : PI / 2 + 1.65;
    patch(0.105, 0.225, 3, th0, th1, 3, (u, v) => tuck(u, v, 0.012, 0.024), (u, v) => { const k = 0.75 + 0.2 * Math.sin(PI * v); return [k * 0.9, k * 0.8, k * 0.66]; }, "print", () => J.chest[2]);
  }
  bone = B_TAIL1;
  patch(-0.185, -0.31, 3, PI / 2 - 0.75, PI / 2 + 0.75, 3, (u, v) => tuck(u, v, 0.01, 0.017), [0.85, 0.78, 0.66], "print");
  bone = -1;
  {
    glow = 1; noMap = 1;
    platypusSurface(0.205, PI / 2, 0.024, S);
    const x = S[0], y = S[1], z = S[2], r = 0.016;
    const P = [[x, y + 0.004, z], [x + r * 0.7, y, z], [x, y, z + r], [x - r * 0.7, y, z], [x, y, z - r]];
    for (let k = 1; k <= 4; k++) { const a = vtx(P[0][0], P[0][1], P[0][2], C(0xbfe9ff), SHIRT_WHITE[0], SHIRT_WHITE[1]); const b = vtx(P[k][0], P[k][1], P[k][2], C(0x8ad0ff), SHIRT_WHITE[0], SHIRT_WHITE[1]); const n = P[k === 4 ? 1 : k + 1]; const c = vtx(n[0], n[1], n[2], C(0x8ad0ff), SHIRT_WHITE[0], SHIRT_WHITE[1]); tri(a, c, b); }
    glow = 0; noMap = 0;
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute("skinWeight", new THREE.Float32BufferAttribute(sw, 4));
  g.setAttribute("aS", new THREE.Float32BufferAttribute(as, 4));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.15, 0), 0.9);
  return { geo: g, tris };
}

// ---- sandals: 4 soles + 2 straps each + a tiny hourglass buckle on the hind pair (rigid on the foot bones)
function buildFeet(THREE) {
  const pos = [], col = [], si = [], sw = [], idx = [];
  const cc = new THREE.Color();
  const C = (hex, k) => { cc.setHex(hex); const m = k === undefined ? 1 : k; return [cc.r * m, cc.g * m, cc.b * m]; };
  let tris = 0, bone = 0;
  const vtx = (x, y, z, c) => { pos.push(x, y, z); col.push(c[0], c[1], c[2]); si.push(bone, 0, 0, 0); sw.push(1, 0, 0, 0); return pos.length / 3 - 1; };
  const tri = (a, b, c) => { idx.push(a, b, c); tris++; };
  const ANK = 0.022;
  for (let f = 0; f < 4; f++) {
    bone = 9 + f * 3 + 2;
    const front = f < 2, hw = front ? 0.052 : 0.044, hl = front ? 0.058 : 0.05, cz = front ? 0.026 : 0.022;
    const yTop = -ANK - 0.0005, yBot = -ANK - 0.0055;
    // sole: top fan + rim
    const N = 8, base = pos.length / 3;
    // the outline follows the webbed fan (platypus.js addFoot: radius R around (0, -0.014), +-A rad): a heel + 7 arc points
    const FR = (front ? 0.084 : 0.068) * 1.06, FA = (front ? 0.64 : 0.5) + 0.16;
    const OX = [], OZ = [];
    OX.push(0); OZ.push(-0.024);
    for (let j = 0; j < N - 1; j++) { const a = lerp(FA, -FA, j / (N - 2)); OX.push(Math.sin(a) * FR * (j === 0 || j === N - 2 ? 0.75 : 1)); OZ.push(Math.cos(a) * FR - 0.014); }
    vtx(0, yTop, cz, C(0x7a4b2a, 1.1));
    for (let j = 0; j < N; j++) vtx(OX[j], yTop, OZ[j], C(0x7a4b2a));
    for (let j = 0; j < N; j++) vtx(OX[j] * 1.03, yBot, OZ[j] * 1.03, C(0x5a3519));
    for (let j = 0; j < N; j++) { const n = (j + 1) % N; tri(base, base + 1 + j, base + 1 + n); tri(base + 1 + j, base + 1 + N + j, base + 1 + n); tri(base + 1 + n, base + 1 + N + j, base + 1 + N + n); }
    // two straps arching over the foot
    for (const sz of [cz - 0.012, cz + 0.022]) {
      const b0 = pos.length / 3, K = 4;
      for (let i = 0; i <= K; i++) {
        const t = i / K, x = lerp(-hw * 0.9, hw * 0.9, t), y = yTop + Math.sin(PI * t) * (front ? 0.02 : 0.024) + 0.001;
        vtx(x, y, sz - 0.006, C(0x5a3519)); vtx(x, y, sz + 0.006, C(0x5a3519, 1.15));
      }
      for (let i = 0; i < K; i++) { const a = b0 + i * 2; tri(a, a + 2, a + 1); tri(a + 1, a + 2, a + 3); }
    }
    if (!front) {
      // a tiny brass hourglass buckle on top of the front strap (2 little pyramids tip to tip)
      const y = yTop + 0.026, z = cz + 0.022;
      const P = [[0, y + 0.007, z], [0.005, y + 0.012, z], [-0.005, y + 0.012, z], [0, y + 0.012, z + 0.004], [0.005, y + 0.002, z], [-0.005, y + 0.002, z], [0, y + 0.002, z + 0.004]];
      const b = pos.length / 3;
      for (const p of P) vtx(p[0], p[1], p[2], C(0xc9a227, 1.2));
      tri(b, b + 1, b + 3); tri(b, b + 3, b + 2); tri(b, b + 2, b + 1); tri(b, b + 6, b + 4); tri(b, b + 5, b + 6); tri(b, b + 4, b + 5);
      tri(b + 1, b + 2, b + 3); tri(b + 4, b + 6, b + 5);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute("skinWeight", new THREE.Float32BufferAttribute(sw, 4));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.1, 0), 0.8);
  return { geo: g, tris };
}

// ---- the aura: the clock disc (2 tris) + rings and motes (one additive mesh)
function buildAura(THREE) {
  const disc = new THREE.PlaneGeometry(2.2, 2.2, 1, 1);
  disc.rotateX(-PI / 2); disc.rotateY(PI);
  const aR = [], pos = [], idx = [];
  const SEG = 60;
  for (let r = 0; r < 3; r++) {
    const base = aR.length / 4;
    for (let j = 0; j <= SEG; j++) for (let e = 0; e < 2; e++) { aR.push(r, (j / SEG) * TAU, e, 0); pos.push(0, 0, 0); }
    for (let j = 0; j < SEG; j++) { const a = base + j * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const R = rng(18);
  for (let m = 0; m < 24; m++) {
    const base = aR.length / 4, ph = R();
    for (const q of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { aR.push(3, ph, q[0], q[1]); pos.push(0, 0, 0); }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("aR", new THREE.Float32BufferAttribute(aR, 4));
  g.setIndex(idx);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.5, 0), 1.8);
  return { disc, rings: g, tris: 2 + idx.length / 3, ringTris: idx.length / 3 };
}

// ---------------------------------------------------------------------------------------------------- system
export function createCosmetics(THREE, opts) {
  const fx = (opts && opts.fx) || null;
  let A = null; // shared assets, built at first dress
  const iconCache = new Map();
  const texCache = new Map(); // shirt key -> CanvasTexture (LRU of 10)
  const live = new Set();     // live handles (a texture in use is never disposed)
  let maskFn = null, maskLoading = false;
  const sys = { reduceFlashes: false, time: 0 };

  function assets() {
    if (A) return A;
    const head = buildHead(THREE, false), shell = buildShell(THREE), feet = buildFeet(THREE), aura = buildAura(THREE);
    const ac = makeCanvas(ATLAS, ATLAS);
    drawAtlas(ac.getContext("2d"));
    const atlas = new THREE.CanvasTexture(ac);
    atlas.colorSpace = THREE.SRGBColorSpace; atlas.anisotropy = 4;
    const dc = makeCanvas(512, 512);
    drawAuraDisc(dc.getContext("2d"), 512);
    const discTex = new THREE.CanvasTexture(dc);
    const feetMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0, side: THREE.DoubleSide });
    feetMat.name = "cosFeet";
    A = { head, shell, feet, aura, atlas, discTex, feetMat };
    return A;
  }

  // ---------------------------------------------------------------- shirt textures
  function maskText(t) {
    if (maskFn) { try { return maskFn(t); } catch (e) { /* fall through */ } }
    // fallback until textfilter.js is in: whole words names.js calls rude -> stars
    return t.split(" ").map((w) => (w && isRude(w) ? "\u2605".repeat(Math.max(3, Math.min(6, Array.from(w).length))) : w)).join(" ");
  }
  function wantMask() {
    if (maskFn || maskLoading) return;
    maskLoading = true;
    import("./textfilter.js").then((m) => {
      if (m && typeof m.maskCurses === "function") {
        maskFn = m.maskCurses;
        for (const h of live) h._refreshShirt();
      }
    }).catch(() => { /* not there: the fallback stays */ });
  }
  function shirtSpec(L) {
    const shirt = L.shirt;
    let tx = "", name = "";
    if (shirt === "custom") { tx = cleanShirtText(L.tx); if (tx && L.hideCurse) { wantMask(); tx = maskText(tx); } }
    if (shirt === "shotgun") name = typeof L.name === "string" ? L.name : "";
    const txc = shirt === "custom" ? clamp(L.txc | 0, 0, 5) : 0;
    return { shirt, tx, txc, name, key: shirt + "\u0001" + tx + "\u0001" + txc + "\u0001" + (shirt === "shotgun" ? name.toUpperCase() : "") };
  }
  function shirtTexture(spec) {
    let t = texCache.get(spec.key);
    if (t) { texCache.delete(spec.key); texCache.set(spec.key, t); return t; }
    const c = makeCanvas(SHIRT_W, SHIRT_H);
    drawShirt(c.getContext("2d"), spec);
    t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    texCache.set(spec.key, t);
    while (texCache.size > 10) {
      const k = texCache.keys().next().value, old = texCache.get(k);
      texCache.delete(k);
      let used = false;
      for (const h of live) if (h._tex === old) used = true;
      if (!used) old.dispose();
    }
    return t;
  }
  let blankTex = null;
  function blankShirt() {
    if (blankTex) return blankTex;
    const c = makeCanvas(4, 4); const g = c.getContext("2d"); g.fillStyle = "#ffffff"; g.fillRect(0, 0, 4, 4);
    blankTex = new THREE.CanvasTexture(c); blankTex.colorSpace = THREE.SRGBColorSpace;
    return blankTex;
  }

  // ---------------------------------------------------------------- skins (chained patch, once per instance)
  const skinOf = new WeakMap();
  function skinPatch(platypus) {
    let U = skinOf.get(platypus);
    if (U) return U;
    U = { uCosSkin: { value: 0 }, uCosT: { value: 0 } };
    skinOf.set(platypus, U);
    const fur = platypus.meshes && platypus.meshes[0] && platypus.meshes[0].material;
    const lea = platypus.meshes && platypus.meshes[1] && platypus.meshes[1].material;
    const chain = (mat, tag, fn) => {
      if (!mat) return;
      const base = mat.onBeforeCompile, key = mat.customProgramCacheKey;
      mat.onBeforeCompile = function (sh, r) { if (base) base.call(this, sh, r); sh.uniforms.uCosSkin = U.uCosSkin; sh.uniforms.uCosT = U.uCosT; fn(sh); };
      mat.customProgramCacheKey = function () { return (key ? key.call(this) : "") + "|" + tag; };
      mat.needsUpdate = true;
    };
    chain(fur, "cosSkin1f", (sh) => {
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vCosP;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvCosP = position;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", FUR_SKIN_DECL).replace("#include <roughnessmap_fragment>", FUR_SKIN_COLOR).replace("#include <emissivemap_fragment>", FUR_SKIN_EMISSIVE);
    });
    chain(lea, "cosSkin1l", (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", LEA_SKIN_DECL).replace("#include <roughnessmap_fragment>", LEA_SKIN_COLOR).replace("#include <emissivemap_fragment>", LEA_SKIN_EMISSIVE);
    });
    return U;
  }

  // ---------------------------------------------------------------- dress
  function dress(platypus, look, o) {
    o = o || {};
    const AS = assets();
    const shadows = o.shadows !== false;
    // head
    const HU = {
      uShow: { value: new Float32Array(N_PARTS) }, uT: { value: 0 }, uSpd: { value: 0 }, uSpin: { value: 0 }, uSand: { value: 0 }, uFlip: { value: 0 },
      uRing: { value: 0 }, uLift: { value: 0 }, uSquash: { value: 0 }, uBounce: { value: 0 }, uBlink: { value: 1 }, uBend: { value: new THREE.Vector2() },
      uHgPiv: { value: AS.head.hgPiv }, uHgBase: { value: AS.head.hgBase },
    };
    const bindHead = (sh, std) => {
      for (const k in HU) sh.uniforms[k] = HU[k];
      sh.vertexShader = sh.vertexShader.replace("#include <common>", HEAD_VERT_DECL).replace("#include <begin_vertex>", HEAD_VERT_BEGIN).replace("#include <project_vertex>", HEAD_VERT_PROJECT);
      if (std) {
        sh.vertexShader = sh.vertexShader.replace("#include <beginnormal_vertex>", HEAD_VERT_NORMAL);
        sh.fragmentShader = sh.fragmentShader.replace("#include <common>", HEAD_FRAG_DECL).replace("#include <roughnessmap_fragment>", HEAD_FRAG_ROUGH).replace("#include <emissivemap_fragment>", HEAD_FRAG_EMISSIVE);
      }
    };
    const headMat = new THREE.MeshStandardMaterial({ map: AS.atlas, vertexColors: true, roughness: 0.62, metalness: 0.05, side: THREE.DoubleSide });
    headMat.name = "cosHead";
    headMat.onBeforeCompile = (sh) => bindHead(sh, true);
    headMat.customProgramCacheKey = () => "cosHead1";
    const headDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
    headDepth.onBeforeCompile = (sh) => bindHead(sh, false);
    headDepth.customProgramCacheKey = () => "cosHeadDepth1";
    const head = new THREE.Mesh(AS.head.geo, headMat);
    head.name = "cosHead";
    head.customDepthMaterial = headDepth;
    head.castShadow = shadows; head.receiveShadow = false;
    head.visible = false;
    (platypus.crownAnchor || platypus.group).add(head);

    // shell
    const SU = { uShowS: { value: new Float32Array(3) }, uPop: { value: 1 }, uGlowA: { value: 0 } };
    const shellMat = new THREE.MeshStandardMaterial({ map: blankShirt(), emissiveMap: blankShirt(), emissive: 0xffffff, emissiveIntensity: 0, vertexColors: true, roughness: 0.78, metalness: 0, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    shellMat.name = "cosShell";
    shellMat.onBeforeCompile = (sh) => {
      for (const k in SU) sh.uniforms[k] = SU[k];
      sh.vertexShader = sh.vertexShader.replace("#include <common>", SHELL_VERT_DECL).replace("#include <uv_vertex>", SHELL_VERT_UV).replace("#include <project_vertex>", SHELL_VERT_PROJECT);
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", SHELL_FRAG_DECL).replace("#include <map_fragment>", SHELL_FRAG_MAP).replace("#include <emissivemap_fragment>", SHELL_FRAG_EMISSIVE);
    };
    shellMat.customProgramCacheKey = () => "cosShell1";
    const shell = new THREE.SkinnedMesh(AS.shell.geo, shellMat);
    shell.name = "cosShell"; shell.frustumCulled = false; shell.castShadow = false; shell.receiveShadow = false; shell.visible = false;
    platypus.group.add(shell);
    shell.bind(platypus.skeleton, new THREE.Matrix4());

    // feet
    const feet = new THREE.SkinnedMesh(AS.feet.geo, AS.feetMat);
    feet.name = "cosFeet"; feet.frustumCulled = false; feet.castShadow = false; feet.visible = false;
    platypus.group.add(feet);
    feet.bind(platypus.skeleton, new THREE.Matrix4());

    // aura
    const AU = { uT: { value: 0 }, uSand: { value: 0 }, uGly: { value: 0 }, uTex: { value: AS.discTex } };
    const discMat = new THREE.ShaderMaterial({ uniforms: { uT: AU.uT, uSand: AU.uSand, uGly: AU.uGly, uTex: AU.uTex }, vertexShader: DISC_VERT, fragmentShader: DISC_FRAG, transparent: true, depthWrite: false });
    discMat.name = "cosAuraDisc";
    const ringMat = new THREE.ShaderMaterial({ uniforms: { uT: AU.uT }, vertexShader: RING_VERT, fragmentShader: RING_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    ringMat.name = "cosAuraRings";
    const aura = new THREE.Group(); aura.name = "cosAura"; aura.position.y = 0.025; aura.visible = false;
    const disc = new THREE.Mesh(AS.aura.disc, discMat); disc.renderOrder = 1; disc.name = "cosAuraDisc";
    const rings = new THREE.Mesh(AS.aura.rings, ringMat); rings.frustumCulled = false; rings.renderOrder = 2; rings.name = "cosAuraRings";
    aura.add(disc, rings);
    platypus.group.add(aura);

    let SK = o.prepSkin ? skinPatch(platypus) : null;

    // ---- state
    const L = blankLook();
    const sup = { hat: false, hair: false, shirt: false, skin: false, feet: false, aura: false, held: false };
    let allOff = false, wigAway = false, disposed = false;
    let shirtKey = "", popT = -1, popPending = false;
    let spin = 0, sandT = 0, flipT = -1, ringT = 0, glyT = 0, glyFlip = -1;
    let bendX = 0, bendZ = 0, bvX = 0, bvZ = 0, pvx = 0, pvz = 0, ppx = NaN, ppz = 0, pyaw = 0;
    let tBub = 0, tEmb = 0, tStep = 0, tSpark = 0, tArmor = 0, stepSide = 0;
    const tv = { x: 0, y: 0, z: 0 };
    const stats = { calls: 0, tris: 0 };
    const tmpV = new THREE.Vector3();
    const show = (slot) => !allOff && !sup[slot];

    const h = {
      _tex: null,
      get stats() { return stats; },
      get look() { return L; },
      set,
      update,
      wigOff(on) { wigAway = !!on; apply(); },
      ring() { ringT = 1.2; },
      setVisible(slot, on) {
        if (slot === "all") { allOff = !on; }
        else if (slot in sup) sup[slot] = !on;
        apply();
      },
      dispose,
      // debug (tests): what is drawn right now
      debug() { return { head: head.visible, shell: shell.visible, feet: feet.visible, aura: aura.visible, shirtKey, tex: h._tex, skin: SK ? SK.uCosSkin.value : 0, parts: Array.from(HU.uShow.value) }; },
      _refreshShirt() { shirtKey = ""; apply(); },
      meshes: { head, shell, feet, aura },
    };

    function set(look) {
      const N = look || EMPTY_LOOK;
      const prevTx = L.tx, prevShirt = L.shirt;
      for (const s of SLOTS) { const x = itemById(N[s]); L[s] = x && x.slot === s ? x.id : ""; }
      L.tx = typeof N.tx === "string" ? N.tx : ""; L.txc = N.txc | 0; L.name = typeof N.name === "string" ? N.name : ""; L.hideCurse = !!N.hideCurse;
      if (L.shirt === "custom" && (prevShirt !== "custom" || prevTx !== L.tx) && L.tx) popPending = true;
      if (L.held !== "wig") wigAway = false;
      apply();
    }

    function apply() {
      if (disposed) return;
      const S = HU.uShow.value;
      S.fill(0);
      let calls = 0, tris = 0;
      const hatOn = show("hat") && L.hat ? PART[L.hat] : -1;
      const wigOn = show("held") && L.held === "wig" && !wigAway;
      const hairOn = show("hair") && L.hair && !wigOn ? PART[L.hair] : -1;
      if (hatOn >= 0) { S[hatOn] = 1; tris += AS.head.tris[hatOn]; }
      if (wigOn) { S[PART.wig] = 1; tris += AS.head.tris[PART.wig]; }
      if (hairOn >= 0) { S[hairOn] = 1; tris += AS.head.tris[hairOn]; }
      HU.uLift.value = hatOn >= 0 ? (wigOn ? HAT_LIFT.wig : hairOn >= 0 ? HAT_LIFT[L.hair] : 0) : 0;
      HU.uSquash.value = hatOn >= 0 && hairOn >= 0 ? 1 : 0;
      head.visible = hatOn >= 0 || wigOn || hairOn >= 0;
      if (head.visible) calls++;
      // shirt
      const shirtOn = show("shirt") && SHIRT_IDS[L.shirt] === 1;
      shell.visible = shirtOn;
      if (shirtOn) {
        const spec = shirtSpec(L);
        if (spec.key !== shirtKey) {
          shirtKey = spec.key;
          const t = shirtTexture(spec);
          h._tex = t; shellMat.map = t; shellMat.emissiveMap = t;
        }
        const SS = SU.uShowS.value;
        SS[0] = 1; SS[SH_SUIT] = L.shirt === "suit" ? 1 : 0; SS[SH_ARMOR] = L.shirt === "hgarmor" ? 1 : 0;
        shellMat.roughness = L.shirt === "hgarmor" ? 0.42 : L.shirt === "suit" ? 0.7 : 0.82;
        shellMat.metalness = L.shirt === "hgarmor" ? 0.3 : 0;
        calls++;
        tris += AS.shell.tris[0] + (L.shirt === "suit" ? AS.shell.tris[SH_SUIT] : 0) + (L.shirt === "hgarmor" ? AS.shell.tris[SH_ARMOR] : 0);
        if (popPending) { popPending = false; popT = 0; SU.uPop.value = 0.6; }
      } else { shirtKey = ""; h._tex = null; popPending = false; }
      // feet
      feet.visible = show("feet") && L.feet === "sandals";
      if (feet.visible) { calls++; tris += AS.feet.tris; }
      // skin
      const sk = show("skin") ? (L.skin === "green" ? 1 : L.skin === "magma" ? 2 : 0) : 0;
      if (sk && !SK) SK = skinPatch(platypus);
      if (SK) SK.uCosSkin.value = sk;
      // aura
      aura.visible = show("aura") && L.aura === "idaura";
      if (aura.visible) { calls += 2; tris += AS.aura.tris; }
      stats.calls = calls; stats.tris = tris;
    }

    function worldOf(obj, ox, oy, oz) {
      const e = obj.matrixWorld.elements;
      tv.x = e[0] * ox + e[4] * oy + e[8] * oz + e[12];
      tv.y = e[1] * ox + e[5] * oy + e[9] * oz + e[13];
      tv.z = e[2] * ox + e[6] * oy + e[10] * oz + e[14];
      return tv;
    }

    function update(dt, s) {
      if (disposed) return;
      if (!(dt > 0)) dt = 0;
      if (dt > 0.1) dt = 0.1;
      const time = s && typeof s.time === "number" ? s.time : sys.time;
      const speed = s && s.speed > 0 ? s.speed : 0, moving = !!(s && s.moving), hidden = !!(s && s.hidden) || allOff;
      const spd = clamp(speed / 5, 0, 1);
      // head uniforms
      HU.uT.value = time; HU.uSpd.value = spd;
      spin = (spin + dt * (moving ? 3 : 0.6)) % TAU; HU.uSpin.value = spin;
      // hourglass: 10 s of sand, then a 0.4 s flip
      if (flipT >= 0) { flipT += dt; HU.uFlip.value = PI * smooth(0, 1, flipT / 0.4); if (flipT >= 0.4) { flipT = -1; sandT = 0; HU.uFlip.value = 0; } HU.uSand.value = 1; }
      else { sandT += dt; HU.uSand.value = clamp(sandT / 10, 0, 1); if (sandT >= 10) flipT = 0; }
      // alarm: blink 1 Hz; ringing strobes 4 Hz (2 Hz with reduce flashes)
      if (ringT > 0) { ringT -= dt; HU.uRing.value = 1; const hz = sys.reduceFlashes ? 2 : 4; HU.uBlink.value = (time * hz) % 1 < 0.5 ? 1.6 : 0.1; }
      else { HU.uRing.value = 0; HU.uBlink.value = time % 1 < 0.5 ? 1 : 0.12; }
      // the super tall hat: a spring driven by the body's acceleration (local frame) and turning
      const g = platypus.group, e = g.matrixWorld.elements;
      const px = e[12], pz = e[14], yaw = Math.atan2(e[8], e[10]);
      if (ppx !== ppx || dt <= 0) { ppx = px; ppz = pz; pyaw = yaw; }
      else {
        const vx = (px - ppx) / dt, vz = (pz - ppz) / dt;
        let dy = yaw - pyaw; if (dy > PI) dy -= TAU; if (dy < -PI) dy += TAU;
        const turn = dy / dt;
        const ax = (vx - pvx) / dt, az = (vz - pvz) / dt;
        const c = Math.cos(yaw), sn = Math.sin(yaw);
        const fwdA = clamp(ax * sn + az * c, -30, 30), sideA = clamp(ax * c - az * sn, -30, 30);
        const fwdV = vx * sn + vz * c;
        const tx = clamp(-sideA * 0.004 - turn * fwdV * 0.01, -0.14, 0.14), tz = clamp(-fwdA * 0.004 - fwdV * 0.01, -0.14, 0.14);
        const w0 = TAU * 1.5;
        bvX += (w0 * w0 * (tx - bendX) - 2 * 0.25 * w0 * bvX) * dt; bendX += bvX * dt;
        bvZ += (w0 * w0 * (tz - bendZ) - 2 * 0.25 * w0 * bvZ) * dt; bendZ += bvZ * dt;
        bendX = clamp(bendX, -0.14, 0.14); bendZ = clamp(bendZ, -0.14, 0.14);
        pvx = vx; pvz = vz; ppx = px; ppz = pz; pyaw = yaw;
        // into the head's frame (x = the animal's left, z = forward)
        const k = 0.5 / (TALL_H - BEND_Y0);
        HU.uBend.value.set(bendX * k, bendZ * k);
      }
      HU.uBounce.value = moving ? Math.abs(Math.sin(time * 9)) * 0.006 * clamp(speed / 3, 0, 1) : 0.0015 * Math.sin(time * 2);
      // shirt: DJ neon pulse 2 Hz, armor glass glow, the custom text pop
      shellMat.emissiveIntensity = L.shirt === "dj" && shell.visible ? 0.25 + 0.45 * Math.pow(Math.sin(time * PI * 2), 2) : 0;
      tArmor += dt; if (tArmor > 3) tArmor -= 3;
      SU.uGlowA.value = L.shirt === "hgarmor" ? (tArmor < 0.3 ? 1.6 : 0.5) : 0;
      if (popT >= 0) {
        popT += dt;
        const t = popT / 0.35;
        SU.uPop.value = t < 0.6 ? lerp(0.6, 1.08, smooth(0, 1, t / 0.6)) : t < 1 ? lerp(1.08, 1, smooth(0, 1, (t - 0.6) / 0.4)) : 1;
        if (popT < dt + 1e-6 && fx && fx.sparkle && !hidden && shell.visible) { const p = worldOf(platypus.skeleton.bones[2], 0, 0.12, 0); tmpV.set(p.x, p.y, p.z); fx.sparkle(tmpV, 0xfff2a8, 14); }
        if (t >= 1) { popT = -1; SU.uPop.value = 1; }
      }
      // skin time
      if (SK) SK.uCosT.value = time;
      // aura: hands, the glyph's sand and its flip every 8 s
      if (aura.visible) {
        AU.uT.value = time;
        glyT += dt;
        if (glyFlip >= 0) { glyFlip += dt; AU.uGly.value = PI * smooth(0, 1, glyFlip / 0.6); AU.uSand.value = 1; if (glyFlip >= 0.6) { glyFlip = -1; glyT = 0; AU.uGly.value = 0; } }
        else { AU.uSand.value = clamp(glyT / 8, 0, 1); if (glyT >= 8) glyFlip = 0; }
      }
      // emitters (the shared fx pools): never while hidden
      if (hidden || !fx) return;
      const bones = platypus.skeleton.bones;
      if (SK && SK.uCosSkin.value === 1 && fx.bubbles) {
        tBub -= dt;
        if (tBub <= 0) { tBub = s && s.inWater ? 0.1 : 0.3; const p = worldOf(bones[2], (Math.random() - 0.5) * 0.08, 0.12, (Math.random() - 0.5) * 0.15); fx.bubbles(p.x, p.y, p.z, s && s.inWater ? 3 : 1, undefined, 0x2fd447); }   // green bubbles (STORY6)
      }
      if (SK && SK.uCosSkin.value === 2) {
        tEmb -= dt;
        if (tEmb <= 0 && fx.embers) { tEmb = 0.25; const p = worldOf(bones[1 + ((Math.random() * 3) | 0)], 0, 0.1, 0); fx.embers(p.x, p.y, p.z, 0.08, 1); }
        if (moving && speed > 0.6 && fx.footDust) {
          tStep -= dt * clamp(speed / 3, 0.5, 2.2);
          if (tStep <= 0) { tStep = 0.3; stepSide = (stepSide + 1) & 3; const p = worldOf(bones[9 + stepSide * 3 + 2], 0, -0.02, 0.02); fx.footDust(p.x, p.y, p.z, 0.35, 0xff7a1a); }
        }
      }
      if (head.visible && L.hat === "crown" && show("hat") && fx.crownSpark) {
        tSpark -= dt;
        if (tSpark <= 0) { tSpark = 1.6; /* was 0.7: the halo covered the head too often */ const a = Math.random() * TAU; const p = worldOf(head, Math.cos(a) * 0.05, 0.05 + HU.uLift.value, Math.sin(a) * 0.05); tmpV.set(p.x, p.y, p.z); fx.crownSpark(tmpV); }
      }
    }

    function dispose() {
      if (disposed) return;
      disposed = true;
      live.delete(h);
      if (SK) SK.uCosSkin.value = 0;
      head.removeFromParent(); shell.removeFromParent(); feet.removeFromParent(); aura.removeFromParent();
      headMat.dispose(); headDepth.dispose(); shellMat.dispose(); discMat.dispose(); ringMat.dispose();
    }

    live.add(h);
    set(look);
    return h;
  }

  // ---------------------------------------------------------------- the free-flying wig (boomerang)
  let WIG = null;
  function wigProp() {
    if (!WIG) {
      const W = buildHead(THREE, true);
      const g = W.geo;
      g.computeBoundingBox();
      const c = new THREE.Vector3(); g.boundingBox.getCenter(c);
      const pos = g.getAttribute("position");
      for (let i = 0; i < pos.count; i++) pos.setXYZ(i, pos.getX(i) - c.x, pos.getY(i) - c.y, pos.getZ(i) - c.z);
      g.deleteAttribute("aP"); g.deleteAttribute("aAnim");
      g.computeBoundingSphere();
      const AS = assets();
      const mat = new THREE.MeshStandardMaterial({ map: AS.atlas, vertexColors: true, roughness: 0.62, side: THREE.DoubleSide });
      mat.name = "cosWigProp";
      WIG = { geo: g, mat, tris: W.tris[PART.wig] };
    }
    const group = new THREE.Group(); group.name = "cosWigProp";
    const mesh = new THREE.Mesh(WIG.geo, WIG.mat); mesh.castShadow = true; mesh.scale.setScalar(1.25);
    group.add(mesh);
    return { group, mesh, tris: WIG.tris, setLook(look) { group.visible = !look || look.held === "wig" || look.held === undefined; }, dispose() { group.removeFromParent(); } };
  }

  function icon(id, px) {
    px = px > 0 ? Math.round(px) : 96;
    const k = id + "@" + px;
    let c = iconCache.get(k);
    if (c) return c;
    c = makeCanvas(px, px);
    drawIcon(c.getContext("2d"), id, px);
    iconCache.set(k, c);
    return c;
  }

  // the budget of one item worn alone (tests / A14 dressStats)
  function itemStats(id) {
    const AS = assets(), x = itemById(id);
    if (!x) return { calls: 0, tris: 0 };
    if (x.slot === "hat" || x.slot === "hair" || x.slot === "held") return { calls: 1, tris: AS.head.tris[PART[id]] };
    if (x.slot === "shirt") return { calls: 1, tris: AS.shell.tris[0] + (id === "suit" ? AS.shell.tris[SH_SUIT] : id === "hgarmor" ? AS.shell.tris[SH_ARMOR] : 0) };
    if (x.slot === "feet") return { calls: 1, tris: AS.feet.tris };
    if (x.slot === "aura") return { calls: 2, tris: AS.aura.tris };
    return { calls: 0, tris: 0 }; // skins: 0 extra
  }

  return {
    dress,
    wigProp,
    token: tokenOf,
    icon,
    itemStats,
    update(dt, time) { sys.time = typeof time === "number" ? time : sys.time + (dt || 0); },
    get reduceFlashes() { return sys.reduceFlashes; },
    set reduceFlashes(v) { sys.reduceFlashes = !!v; },
    items: ITEMS,
    shirtCanvas(spec) { const c = makeCanvas(SHIRT_W, SHIRT_H); drawShirt(c.getContext("2d"), shirtSpec(Object.assign(blankLook(), spec || {}))); return c; },
  };
}

// invui's custom shirt editor draws the same print with this (the 3D texture's own function)
export { drawShirt, SHIRT_W, SHIRT_H } from "./cosmetics-art.js";
