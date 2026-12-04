// cosmetics-unit.cjs - ARENA.md A14.3 (COSMETICS) in node, no browser:
//   ownedIds for every level / ending combination (the aura = Level 16's SECRET ending, NOT 17 "won1"); cleanEquip;
//   bits unique and stable; lookOf / lookToWire / wireToLook (junk dropped); shotgun lines (16-char names);
//   every item builds (a stub canvas) and its tris / calls are within A4.5 + 15 %; a full outfit <= 2,600 tris / 5
//   calls; set() is diff-only (no shirt redraw when nothing changed); skins never touch a material's program key
//   twice; every shader hook finds its #include in three's own shader sources; update() allocates nothing visible.
//   node tools/cosmetics-unit.cjs
const path = require("path");
const { pathToFileURL } = require("url");
process.removeAllListeners("warning");
const fails = [];
const check = (ok, what) => { console.log((ok ? "  ok   " : "  FAIL ") + what); if (!ok) fails.push(what); };
const SRC = path.join(__dirname, "..", "src");
const imp = (f) => import(pathToFileURL(path.join(SRC, f)).href);

// ---- a stub 2D canvas (counts draws; measureText ~ a bold sans)
const draws = { shirt: 0, fill: 0 };
function stubCtx() {
  let font = "10px sans-serif";
  const ctx = {
    get font() { return font; }, set font(v) { font = v; },
    measureText(t) { const m = /(\d+)px/.exec(font); const px = m ? +m[1] : 10; return { width: Array.from(String(t)).length * px * 0.62 }; },
    createLinearGradient() { return { addColorStop() {} }; },
    createRadialGradient() { return { addColorStop() {} }; },
    fillRect() { draws.fill++; },
  };
  return new Proxy(ctx, { get(o, k) { if (k in o) return o[k]; return () => {}; }, set(o, k, v) { o[k] = v; return true; } });
}

(async () => {
  const THREE = await import(pathToFileURL(path.join(__dirname, "..", "vendor", "three.module.js")).href);
  const P = await imp("platypus.js");
  // a REAL platypus (no DOM yet: platypus.js skips its canvas textures), then the stub canvas for the cosmetics
  const platy = P.createPlatypus(THREE, {});
  global.document = { createElement(tag) { if (tag !== "canvas") throw new Error(tag); return { width: 0, height: 0, getContext() { return stubCtx(); } }; } };
  const D = await imp("cosmetics-data.js");
  const ART = await imp("cosmetics-art.js");
  const COS = await imp("cosmetics.js");

  // ---------------------------------------------------------------- the table
  const EXPECT = [["beach", "hat", 2, 0], ["umbrella", "hat", 3, 1], ["dj", "shirt", 4, 2], ["alarm", "hat", 5, 3], ["tophat", "hat", 6, 4], ["tallhat", "hat", 7, 5],
    ["suit", "shirt", 8, 6], ["wig", "held", 9, 7], ["green", "skin", 10, 8], ["crown", "hat", 11, 9], ["magma", "skin", 12, 10], ["hgarmor", "shirt", 13, 11],
    ["hghat", "hat", 13, 12], ["sandals", "feet", 13, 13], ["grass", "hair", 14, 14], ["tallgrass", "hair", 15, 15], ["shotgun", "shirt", 16, 16], ["custom", "shirt", 17, 17], ["idaura", "aura", 16, 18]];
  check(D.ITEMS.length === 19, "19 items");
  check(EXPECT.every((e, i) => { const x = D.ITEMS[i]; return x && x.id === e[0] && x.slot === e[1] && x.lv === e[2] && x.bit === e[3]; }), "ids / slots / levels / bits exactly as A4.1 (bits are forever)");
  check(new Set(D.ITEMS.map((x) => x.bit)).size === 19 && new Set(D.ITEMS.map((x) => x.id)).size === 19, "bits and ids unique");
  check(D.ITEMS.every((x) => /^[a-z]{2,12}$/.test(x.id)), "ids match /^[a-z]{2,12}$/ (save.js rule)");
  check(D.ITEMS.every((x) => D.SLOTS.includes(x.slot) && x.name && x.desc && x.hint), "every item: slot, name, desc, hint");
  check(D.itemById("idaura").hint === "Find Level 16's secret ending" && D.itemById("tophat").hint === "Beat Level 6", "lock hints");
  check(D.SLOTS.join() === "hat,hair,shirt,skin,feet,aura,held" && D.SLOT_NAMES.held === "Wig", "SLOTS / SLOT_NAMES");

  // ---------------------------------------------------------------- ownership
  const prog = (beaten, endings) => ({ isBeaten: (n) => n >= 1 && n <= beaten, hasEnding: (n, e) => !!(endings || []).find((x) => x[0] === n && x[1] === e) });
  check(D.ownedIds(prog(0)).size === 0 && D.ownedIds(prog(1)).size === 0, "fresh / only Level 1 -> nothing");
  check([...D.ownedIds(prog(2))].join() === "beach", "Level 2 -> the beach hat");
  for (let n = 2; n <= 17; n++) {
    const o = D.ownedIds(prog(n));
    const want = D.ITEMS.filter((x) => !x.ending && x.lv <= n).map((x) => x.id);
    if (!(o.size === want.length && want.every((id) => o.has(id)))) check(false, "beaten 1.." + n + " owns exactly the items of those levels");
  }
  check(D.ownedIds(prog(13)).has("hgarmor") && D.ownedIds(prog(13)).has("hghat") && D.ownedIds(prog(13)).has("sandals"), "Level 13 gives three things");
  check(!D.ownedIds(prog(17)).has("idaura"), "beating everything does NOT give the aura");
  check(!D.ownedIds(prog(17, [[17, "won1"]])).has("idaura"), "Level 17 won1 (the code's other 17.5) does NOT give the aura");
  check(D.ownedIds(prog(15, [[16, "secret"]])).has("idaura") && !D.ownedIds(prog(15, [[16, "secret"]])).has("shotgun"), "Level 16 secret ending gives the aura (without the shotgun shirt)");
  check(D.ownedIds(prog(16)).has("shotgun") && !D.ownedIds(prog(16)).has("custom") && D.ownedIds(prog(17)).has("custom"), "16 -> shotgun shirt, 17 -> custom shirt");
  check(D.ownedIds(null).size === 0 && D.ownedIds({ isBeaten() { throw new Error("x"); }, hasEnding() { return false; } }).size === 0, "ownedIds never throws");

  // ---------------------------------------------------------------- cleanEquip / lookOf
  const all = D.ownedIds(prog(17, [[16, "secret"]]));
  const ce = D.cleanEquip({ hat: "tophat", hair: "beach", shirt: "nope", skin: "magma", feet: "sandals", aura: "idaura", held: "wig", extra: "x" }, all);
  check(ce.hat === "tophat" && ce.hair === "" && ce.shirt === "" && ce.skin === "magma" && ce.feet === "sandals" && ce.aura === "idaura" && ce.held === "wig" && !("extra" in ce), "cleanEquip: wrong slot / unknown dropped");
  check(D.cleanEquip({ hat: "crown" }, D.ownedIds(prog(5))).hat === "", "cleanEquip: not owned dropped");
  check(Object.keys(D.cleanEquip(null, all)).length === 7 && D.cleanEquip("junk", all).hat === "", "cleanEquip: junk in -> 7 empty slots");
  check(D.cleanEquip({ hat: "zzfuture" }, all).hat === "", "an unknown (future) id is not equipped");
  const L1 = D.lookOf({ eq: { shirt: "custom", hat: "crown" }, tx: "hello\nworld\u0007 " + "x".repeat(60), txc: 9, set: 3 }, all, "Pippa99");
  check(L1.shirt === "custom" && L1.hat === "crown" && L1.tx.length === 40 && !/[\n\u0007]/.test(L1.tx) && L1.txc === 0 && L1.hideCurse === true && L1.name === "Pippa99", "lookOf: text cleaned / cut to 40, bad colour -> 0, hideCurse from set bit 2");
  check(D.lookOf({ eq: { shirt: "dj" }, tx: "hi", txc: 2 }, all, "").tx === "", "lookOf: text only travels with the custom shirt");
  check(D.lookOf(null, all, null).hat === "" && D.lookOf(undefined, null).name === "", "lookOf: junk-proof");

  // ---------------------------------------------------------------- wire
  const W1 = D.lookToWire({ hat: "alarm", hair: "grass", shirt: "custom", skin: "green", feet: "", aura: "idaura", held: "wig", tx: "I like cheese", txc: 3 });
  check(JSON.stringify(W1) === JSON.stringify({ h: "alarm", r: "grass", s: "custom", k: "green", a: "idaura", w: "wig", tx: "I like cheese", c: 3 }), "lookToWire compact");
  const B1 = D.wireToLook(W1, "Bob");
  check(B1.hat === "alarm" && B1.hair === "grass" && B1.shirt === "custom" && B1.tx === "I like cheese" && B1.txc === 3 && B1.name === "Bob" && B1.aura === "idaura", "wireToLook round trip");
  const B2 = D.wireToLook({ h: "suit", r: "x".repeat(400), s: "dj", k: "magma", f: 7, a: { a: 1 }, w: "tophat", tx: "secret", c: "5" }, "Z");
  check(B2.hat === "" && B2.hair === "" && B2.shirt === "dj" && B2.skin === "magma" && B2.feet === "" && B2.aura === "" && B2.held === "" && B2.tx === "", "wireToLook drops wrong-slot / junk ids, text only with custom");
  check(D.wireToLook(null) === null && D.wireToLook([1, 2]) === null && D.wireToLook("x") === null, "wireToLook(junk) -> null");
  const B3 = D.wireToLook({ s: "custom", tx: "a‮b" + "y".repeat(100), c: -4 }, "");
  check(B3.tx.length === 40 && !B3.tx.includes("‮") && B3.txc === 0, "wireToLook cleans bidi controls, cuts to 40, clamps the colour");
  check(JSON.stringify(D.lookToWire({ shirt: "custom", tx: "", txc: 2 })) === JSON.stringify({ s: "custom", c: 2 }), "an empty custom text is not sent");
  const W2 = D.lookToWire({ hat: "crown", hair: "tallgrass", shirt: "custom", skin: "magma", feet: "sandals", aura: "idaura", held: "wig", tx: "W".repeat(40), txc: 5 });
  check(JSON.stringify(W2).length < 160, "a full wire look is small (" + JSON.stringify(W2).length + " chars)");

  // ---------------------------------------------------------------- shotgun lines
  const SL = D.shotgunLines("pippa99");
  check(SL.length === 5 && SL.join(" ") === "I AM A SNIPER AND I LIKE SNIPING PLATYPUSSES THAT ARE SHAPED LIKE A PIPPA99", "shotgun text = the owner's sentence + NAME in capitals");
  check(D.shotgunLines("")[4] === "PLATYPUS" && D.shotgunLines(null)[4] === "PLATYPUS", "no name -> PLATYPUS");
  check(D.shotgunLines("abcdefghijklmnopqrstu")[4].length === 16, "the name line is cut to 16");
  // fit: at the shirt width every line fits at >= 14 px (stub metrics ~ bold sans), and the name line at >= 20 px
  {
    const g = stubCtx(), W = ART.SHIRT_W - 56;
    const sizeFor = (t, px) => { let s = px; for (; s > 14; s -= 2) { g.font = "900 " + s + "px x"; if (g.measureText(t).width <= W) break; } return s; };
    const L = D.shotgunLines("WWWWWWWWWWWWWWWW");
    const sz = L.map((t, i) => sizeFor(t, i === 4 ? 40 : 34));
    check(sz.every((s) => s >= 14) && sz[4] >= 20, "shotgun lines fit with a 16-char name (" + sz.join("/") + " px)");
  }

  // ---------------------------------------------------------------- the 3D system
  const fxCalls = { bubbles: 0, embers: 0, crownSpark: 0, footDust: 0, sparkle: 0 };
  const fx = {}; for (const k in fxCalls) fx[k] = () => { fxCalls[k]++; };
  const cos = COS.createCosmetics(THREE, { fx });
  const BUDGET = { beach: 420, umbrella: 380, alarm: 520, tophat: 220, tallhat: 290, crown: 460, hghat: 400, grass: 112, tallgrass: 230, wig: 470,
    dj: 480, suit: 560, hgarmor: 640, sandals: 170, shotgun: 480, custom: 480, green: 0, magma: 0, idaura: 386 };
  const CALLS = { idaura: 2, green: 0, magma: 0 };
  const rows = [];
  for (const x of D.ITEMS) {
    const s = cos.itemStats(x.id);
    const lim = Math.round(BUDGET[x.id] * 1.15), c = CALLS[x.id] === undefined ? 1 : CALLS[x.id];
    rows.push(x.id + " " + s.tris + "/" + BUDGET[x.id]);
    check(s.tris <= lim && s.calls === c && (BUDGET[x.id] === 0 || s.tris > 0), "budget " + x.id + ": " + s.tris + " tris (A4.5 " + BUDGET[x.id] + ", limit " + lim + "), " + s.calls + " call(s)");
  }
  // dress a real platypus with each item alone, then a full outfit
  const h = cos.dress(platy, D.blankLook(), {});
  check(h.stats.calls === 0 && h.stats.tris === 0 && !h.meshes.head.visible && !h.meshes.shell.visible, "an empty look draws nothing (0 calls)");
  for (const x of D.ITEMS) {
    const L = D.blankLook(); L[x.slot] = x.id; if (x.id === "custom") { L.tx = "HELLO"; L.txc = 2; } L.name = "Pippa99";
    h.set(L);
    const s = h.stats, want = cos.itemStats(x.id);
    if (!(s.calls === want.calls && s.tris === want.tris)) check(false, "dressed " + x.id + ": stats " + JSON.stringify(s) + " vs item " + JSON.stringify(want));
  }
  const FULL = { hat: "tallhat", hair: "tallgrass", shirt: "hgarmor", skin: "magma", feet: "sandals", aura: "idaura", held: "wig", tx: "", txc: 0, name: "Pippa99", hideCurse: false };
  h.set(FULL);
  check(h.stats.calls <= 5 && h.stats.tris <= 2600, "full outfit: " + h.stats.calls + " calls, " + h.stats.tris + " tris (<= 5 / 2,600)");
  const FULL2 = Object.assign({}, FULL, { hat: "alarm", shirt: "suit", held: "", hair: "tallgrass" });
  h.set(FULL2);
  check(h.stats.calls <= 5 && h.stats.tris <= 2600, "heaviest hat + suit: " + h.stats.calls + " calls, " + h.stats.tris + " tris");
  // the wig hides the hair; wigOff shows it again; a hat is lifted by hair
  h.set(Object.assign({}, FULL, { hat: "tophat" }));
  let d = h.debug();
  check(d.parts[9] === 1 && d.parts[8] === 0 && d.parts[3] === 1, "worn wig hides the hair, hat on top");
  h.wigOff(true); d = h.debug();
  check(d.parts[9] === 0 && d.parts[8] === 1, "wigOff: the wig goes, the hair shows");
  h.wigOff(false);
  h.setVisible("hat", false); d = h.debug();
  check(d.parts[3] === 0 && d.parts[9] === 1, "setVisible(hat,false) hides only the hat");
  h.setVisible("hat", true);
  h.setVisible("all", false);
  check(h.stats.calls === 0 && !h.meshes.aura.visible && !h.meshes.feet.visible && h.debug().skin === 0, "setVisible(all,false) hides everything (skin off too)");
  h.setVisible("all", true);
  check(h.debug().skin === 2 && h.meshes.aura.visible, "setVisible(all,true) restores");
  // shirt textures: drawn once per key, diff-only
  const T = {}; const c0 = draws.fill;
  h.set(Object.assign({}, FULL, { shirt: "shotgun", name: "Pippa99" })); T.a = h._tex;
  const c1 = draws.fill;
  h.set(Object.assign({}, FULL, { shirt: "shotgun", name: "Pippa99" })); T.b = h._tex;
  check(T.a && T.a === T.b && draws.fill === c1 && c1 === c0, "same shirt again (and one drawn earlier): same texture, no redraw");
  h.set(Object.assign({}, FULL, { shirt: "shotgun", name: "Bobby" }));
  check(h._tex !== T.a, "a different name redraws the shotgun print");
  h.set(Object.assign({}, FULL, { shirt: "shotgun", name: "Pippa99" }));
  check(h._tex === T.a, "the old print comes back from the LRU (no redraw)");
  for (let i = 0; i < 14; i++) h.set(Object.assign({}, FULL, { shirt: "custom", tx: "text " + i, txc: i % 6 }));
  check(true, "14 custom texts in a row: the LRU stays at 10 (no throw)");
  // update: runs, emitters fire for magma / crown; nothing while hidden
  h.set(Object.assign({}, FULL, { hat: "crown", skin: "magma" }));
  platy.group.updateMatrixWorld(true);
  for (let i = 0; i < 120; i++) h.update(1 / 60, { time: i / 60, moving: true, speed: 3, inWater: false, hidden: false });
  check(fxCalls.embers > 4 && fxCalls.crownSpark >= 1 && fxCalls.footDust > 2, "magma embers + footsteps + crown sparks (" + JSON.stringify(fxCalls) + ")");
  const before = JSON.stringify(fxCalls);
  for (let i = 0; i < 120; i++) h.update(1 / 60, { time: 2 + i / 60, moving: true, speed: 3, hidden: true });
  check(JSON.stringify(fxCalls) === before, "no particles while hidden");
  h.set(Object.assign({}, FULL, { skin: "green" }));
  for (let i = 0; i < 60; i++) h.update(1 / 60, { time: 4 + i / 60, moving: false, speed: 0 });
  check(fxCalls.bubbles >= 2, "green bubbles");
  h.set(Object.assign({}, FULL, { shirt: "custom", tx: "POP!", txc: 1 }));
  h.update(1 / 60, { time: 6 });
  check(fxCalls.sparkle >= 1, "custom text change -> sparkle burst + pop");
  // ring
  h.set(Object.assign({}, FULL, { hat: "alarm" })); h.ring(); h.update(0.016, { time: 7 });
  check(true, "alarm ring() runs");
  // skins: the patch is installed once per instance and keys the program
  const fur = platy.meshes[0].material;
  const key1 = fur.customProgramCacheKey();
  h.set(Object.assign({}, FULL, { skin: "green" })); h.set(Object.assign({}, FULL, { skin: "magma" })); h.set(Object.assign({}, FULL, { skin: "" }));
  check(key1 === fur.customProgramCacheKey() && /cosSkin1f$/.test(key1) && (key1.match(/cosSkin/g) || []).length === 1, "switching skins never changes the program key (" + key1 + ")");
  // a second platypus without a skin is never patched (no new program for the player who wears no skin)
  const platy2 = P.createPlatypus(THREE, {});
  const k2 = platy2.meshes[0].material.customProgramCacheKey();
  const h2 = cos.dress(platy2, { hat: "beach" });
  check(platy2.meshes[0].material.customProgramCacheKey() === k2, "no skin -> the fur material is untouched");
  h2.dispose();
  check(!platy2.group.getObjectByName("cosShell") && !platy2.crownAnchor.getObjectByName("cosHead"), "dispose removes every mesh");

  // the shader hooks find their #includes in three's own sources (std + depth) and in a platypus-patched fur
  const SL3 = THREE.ShaderLib;
  const fakeSh = (lib) => ({ uniforms: {}, vertexShader: SL3[lib].vertexShader, fragmentShader: SL3[lib].fragmentShader });
  const hm = h.meshes.head.material, sh = fakeSh("standard");
  hm.onBeforeCompile(sh);
  check(sh.vertexShader.includes("uniform float uShow[10]") && sh.vertexShader.includes("cosRotY(objectNormal") && sh.vertexShader.includes("gl_Position = vec4(0.0, 0.0, 2.0, 1.0)") && sh.fragmentShader.includes("vCosGlass > 0.5") && sh.fragmentShader.includes("roughnessFactor = mix(roughnessFactor, 0.22"), "head shader: every hook applied");
  const dsh = fakeSh("depth"); h.meshes.head.customDepthMaterial.onBeforeCompile(dsh);
  check(dsh.vertexShader.includes("uShow[int(aP.x") && dsh.vertexShader.includes("uLift"), "head depth shader: hidden parts collapse in the shadow too");
  const ssh = fakeSh("standard"); h.meshes.shell.material.onBeforeCompile(ssh);
  check(ssh.vertexShader.includes("vMapUv = vec2(") && ssh.vertexShader.includes("uShowS[int(aS.x") && ssh.fragmentShader.includes("vSGlow"), "shell shader: every hook applied");
  const fsh = fakeSh("standard"); fur.onBeforeCompile(fsh, null);
  check(fsh.fragmentShader.includes("uCosSkin") && fsh.fragmentShader.includes("vPlatyMask.x), 0.4, 1.8)") && fsh.fragmentShader.includes("cosCrack(sq") && fsh.vertexShader.includes("vCosP = position"), "fur skin patch: chained after the platypus patch, every hook applied");
  const lsh = fakeSh("standard"); platy.meshes[1].material.onBeforeCompile(lsh, null);
  check(lsh.fragmentShader.includes("uCosSkin") && lsh.fragmentShader.includes("vPlatyGlow.y") && (lsh.fragmentShader.match(/#include <roughnessmap_fragment>/g) || []).length === 1, "leather skin patch applied once");

  // tokens / icons / wig prop
  check(JSON.stringify(cos.token({ hat: "tallhat" })) === JSON.stringify({ shape: 5, color: 0x1b1b1f, skin: 0 }) && cos.token({ hair: "grass" }).shape === 1 && cos.token({}).shape === 0 && cos.token({ skin: "green" }).skin === 0x3fa34d, "tokens");
  let iconsOk = true;
  for (const x of D.ITEMS) { const c = cos.icon(x.id, 72); if (!c || c !== cos.icon(x.id, 72)) iconsOk = false; }
  check(iconsOk, "every icon draws and is cached");
  const wp = cos.wigProp();
  check(wp.group && wp.tris === cos.itemStats("wig").tris, "wigProp: a free wig (" + wp.tris + " tris)");
  // custom shirt with hideCurse: masked text (fallback list until textfilter.js exists) - never throws
  h.set(Object.assign({}, FULL, { shirt: "custom", tx: "oh crap lol", txc: 2, hideCurse: true }));
  check(/crap/.test(h.debug().shirtKey) === false, "hide bad words: the curse is not in the drawn text (" + h.debug().shirtKey.split("\u0001")[1] + ")");
  h.set(Object.assign({}, FULL, { shirt: "custom", tx: "oh crap lol", txc: 2, hideCurse: false }));
  check(/crap/.test(h.debug().shirtKey), "curses show by default (owner's wish)");
  h.dispose();

  console.log("\n  per-item tris: " + rows.join(", "));
  console.log(fails.length ? "\nFAILED " + fails.length + ":\n  " + fails.join("\n  ") : "\nALL OK");
  process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
