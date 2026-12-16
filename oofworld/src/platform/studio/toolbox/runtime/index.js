// src/platform/studio/toolbox/runtime/index.js — the toolbox at PLAY time. One Game-API
// module (ARCHITECTURE §7: meta/init/update/dispose) built per Place from its toolbox data,
// used identically by Studio's playtest and by a published game:
//
//   const split = splitPlaceForPlay(placeData, toolbox);          // data.js
//   loadPlaceData(split.placeData) ... then
//   const game = createToolboxGame({ toolbox: split.toolbox, held: split.held, parts: placeData.parts, host });
//   game.init(ctx); game.update(dt, ctx) every sim step; game.dispose(ctx) before disposePlace.
//
// `host` is what the shell lends beyond ctx: { launch(vel) } (the engine's player launch).
//
// THE API AN ITEM'S play(api, item) RECEIVES (registry.js points here):
//   api.frame                     { origin, yaw (deg), scale } of the item's anchor box
//   api.toWorld([x,y,z])          item-local point -> world
//   api.near({min,max})           is the local player's feet inside this local box?
//   api.build(localDefs, tag)     create parts from local defs; returns their ids
//   api.unbuild(ids)              remove them again
//   api.label(localPos, text, o)  floating sign -> { set(text), dispose() }
//   api.offer(key, label, fn)     "press E to ..." while the player stands here this step
//   api.cash                      { get(), add(n), spend(n, what) -> bool }  (this Place's own
//                                 play money, NOT Oofbux; saved when saveProgress is on)
//   api.purchased(partId, tycoonPartId|null), api.purchase(partId, cost, tycoonPartId|null, what)
//   api.tycoons                   { define(part, o), claim(part), inPlay(part), hasOwner(part) }
//   api.spawnOre({ ore, at, value, tycoon })
//   api.buyBoost(kind, amount, cost, lasts, partId)
//   api.spawnCar(cfg, worldPos, yawDeg), api.give(itemType, worldPos)
//   api.becomeAnimal(species, cost, partId)
//   api.settings                  resolved toolbox settings (read-only)
//   api.sfx(name, opts), api.toast(text)

import { getToolboxItem, resolveToolboxSettings } from "../registry.js";
import { itemFrame, toWorld, worldToLocal, placeParts } from "../math.js";
import { createLabels } from "./labels.js";
import { createHud } from "./hud.js";
import { createOres } from "./ore.js";
import { createWorldProps } from "./world-props.js";
import { createPlayer } from "./player.js";

const SAVE_EVERY_S = 2;
const PUBLISH_EVERY_S = 0.1;
const TOAST_GAP_S = 2.5;

function hasMoney(toolbox) {
  return toolbox.items.some((it) => it.kind === "tycoon" || it.kind === "dropper" || it.kind === "buyButton"
    || (it.config && Number(it.config.cost) > 0));
}

export function createToolboxGame(opts) {
  const toolbox = opts.toolbox;
  const held = opts.held || new Map();
  const host = opts.host || {};
  const allDefs = new Map();
  for (const p of opts.parts || []) allDefs.set(p.id, p);
  for (const [id, p] of held) allDefs.set(id, p);

  let ctx = null;
  let THREE = null;
  let scene = null;
  let settings = {};
  let labels = null;
  let hud = null;
  let ores = null;
  let props = null;
  let me = null;
  let save = null;
  let saveDirty = false;
  let saveTimer = 0;
  let publishTimer = 0;
  let myPlot = null;
  let offer = null;
  let offerShown = null;
  const toastAt = new Map();
  const units = [];         // one per toolbox item
  const gatedParts = [];    // plain parts a Buy Button reveals
  const tycoons = new Map();
  const owners = new Map(); // tycoon part -> { who: "me"|peerId, name, bought:Set }
  const pops = [];
  const statues = [];
  const builtDefs = new Map(); // parts the toolbox built, by id (a dropper belt is one)
  const unsubs = [];
  let simTime = 0;

  // ---- small services -----------------------------------------------------------------
  function sfx(name, o) {
    try { ctx.engine.audio.playSfx(name, o); } catch { /* audio optional */ }
  }

  function toast(text, key) {
    const k = key || text;
    const last = toastAt.get(k);
    if (last !== undefined && simTime - last < TOAST_GAP_S) return;
    toastAt.set(k, simTime);
    const ui = ctx.services.ui;
    if (ui && typeof ui.toast === "function") ui.toast(text);
  }

  function pop(at, text, color) {
    if (pops.length > 24) { pops[0].label.dispose(); pops.shift(); }
    const label = labels.create(at, text, { color, scale: 0.7 });
    pops.push({ label, t: 0, y: at[1] });
  }

  function emptySave() {
    return { tb: 1, cash: 0, started: {}, bought: {}, perks: {}, morphs: {} };
  }

  function loadSave() {
    if (!settings.saveProgress) return emptySave();
    let raw = null;
    try { raw = ctx.services.saves.load(); } catch { raw = null; }
    const s = emptySave();
    if (raw && typeof raw === "object" && raw.tb === 1) {
      if (Number.isFinite(raw.cash) && raw.cash >= 0) s.cash = Math.floor(raw.cash);
      for (const k of ["started", "morphs"]) if (raw[k] && typeof raw[k] === "object") for (const [a, b] of Object.entries(raw[k])) if (b === true) s[k][a] = true;
      if (raw.bought && typeof raw.bought === "object") {
        for (const [ty, list] of Object.entries(raw.bought)) if (Array.isArray(list)) s.bought[ty] = list.filter((x) => typeof x === "string").slice(0, 500);
      }
      if (raw.perks && typeof raw.perks === "object") {
        for (const k of ["speed", "jump", "size"]) if (Number.isFinite(raw.perks[k])) s.perks[k] = raw.perks[k];
      }
    }
    return s;
  }

  function saveSoon() {
    saveDirty = true;
  }

  function flushSave() {
    if (!saveDirty || !settings.saveProgress) return;
    saveDirty = false;
    try { ctx.services.saves.save(save); } catch (err) { console.warn("[oof] toolbox save", err); }
  }

  const cash = {
    get: () => save.cash,
    add(n) {
      save.cash += Math.max(0, Math.floor(n) || 0);
      saveSoon();
    },
    spend(n, what) {
      const cost = Math.max(0, Math.floor(n) || 0);
      if (save.cash < cost) {
        toast("Need $" + (cost - save.cash).toLocaleString("en-US") + " more for " + (what || "that"), "need" + what);
        sfx("denied", { volume: 0.6 });
        return false;
      }
      save.cash -= cost;
      saveSoon();
      if (cost > 0) sfx("purchase");
      return true;
    },
  };

  // ---- net -----------------------------------------------------------------------------
  function net() {
    return ctx.services.net;
  }

  function myId() {
    const n = net();
    const s = n && typeof n.self === "function" ? n.self() : null;
    return s && s.id ? s.id : null;
  }

  function roster() {
    const n = net();
    return n && typeof n.roster === "function" ? n.roster() || [] : [];
  }

  function boughtSet(tycoonId) {
    const key = tycoonId || "_";
    if (!save.bought[key]) save.bought[key] = [];
    return save.bought[key];
  }

  // Who owns each tycoon right now: us (if we claimed it and nobody with a lower id did
  // too), or the peer whose published state claims it.
  function resolveOwners() {
    owners.clear();
    const mine = myId();
    for (const p of roster()) {
      const st = p && p.state && p.state.tb;
      if (!st || typeof st.p !== "string" || !tycoons.has(st.p)) continue;
      const cur = owners.get(st.p);
      if (cur && cur.who < p.id) continue;
      owners.set(st.p, { who: p.id, name: p.name || "Someone", bought: new Set(Array.isArray(st.b) ? st.b.filter((x) => typeof x === "string") : []) });
    }
    if (myPlot) {
      const other = owners.get(myPlot);
      if (other && mine && other.who < mine) {
        toast("💰 " + other.name + " claimed " + tycoons.get(myPlot).name + " first!");
        myPlot = null;
      } else {
        owners.set(myPlot, { who: "me", name: "You", bought: new Set(boughtSet(myPlot)) });
      }
    }
  }

  const tycoonApi = {
    define(part, o) {
      const unit = units.find((u) => u.item.part === part);
      const f = unit.frame;
      const corners = [];
      for (const x of [o.collector.min[0], o.collector.max[0]]) for (const y of [o.collector.min[1], o.collector.max[1]]) for (const z of [o.collector.min[2], o.collector.max[2]]) corners.push(toWorld(f, [x, y, z]));
      const box = { min: [0, 1, 2].map((i) => Math.min(...corners.map((c) => c[i]))), max: [0, 1, 2].map((i) => Math.max(...corners.map((c) => c[i]))) };
      const ty = { name: o.name, startCash: o.startCash, collector: box, part };
      tycoons.set(part, ty);
      return {
        ownerName: () => { const ow = owners.get(part); return ow ? ow.name : null; },
        isMine: () => myPlot === part,
      };
    },
    claim(part) {
      if (myPlot === part) return;
      const ty = tycoons.get(part);
      if (!ty) return;
      if (myPlot) { toast("You already own " + tycoons.get(myPlot).name, "own"); return; }
      const ow = owners.get(part);
      if (ow && ow.who !== "me") { toast("💰 " + ow.name + " owns this tycoon", "taken" + part); return; }
      myPlot = part;
      if (!save.started[part]) {
        save.started[part] = true;
        if (ty.startCash > 0) cash.add(ty.startCash);
      }
      saveSoon();
      resolveOwners();
      sfx("fanfare", { volume: 0.8 });
      toast("💰 " + ty.name + " is yours! Buy buttons and droppers to grow it.");
    },
    inPlay(part) {
      return !part || myPlot === part;
    },
    hasOwner(part) {
      return !part || owners.has(part);
    },
  };

  function purchased(partId, tycoonId) {
    if (!tycoonId) return boughtSet(null).includes(partId);
    const ow = owners.get(tycoonId);
    return !!ow && ow.bought.has(partId);
  }

  function purchase(partId, cost, tycoonId, what) {
    if (tycoonId && myPlot !== tycoonId) {
      toast("Claim this tycoon first — walk through its gate", "claimfirst");
      return false;
    }
    if (purchased(partId, tycoonId)) return true;
    if (!cash.spend(cost, what)) return false;
    boughtSet(tycoonId).push(partId);
    saveSoon();
    resolveOwners();
    sfx("buy", { volume: 0.9 });
    return true;
  }

  // ---- per-item units ------------------------------------------------------------------
  function gateFor(partId) {
    for (const u of units) {
      if (u.item.kind !== "buyButton") continue;
      if ((u.item.refs.parts || []).includes(partId)) return { button: u.item.part, tycoon: u.item.refs.tycoon ? u.item.refs.tycoon[0] : null };
    }
    return null;
  }

  function isOpen(gate) {
    return !gate || purchased(gate.button, gate.tycoon);
  }

  function buildDefs(unit, localDefs, tag) {
    const defs = placeParts(unit.frame, localDefs, "tb-" + unit.item.part + "-" + tag);
    for (const d of defs) builtDefs.set(d.id, d);
    return ctx.engine.parts.createMany(defs);
  }

  function unbuild(ids) {
    for (const id of ids || []) {
      builtDefs.delete(id);
      try { ctx.engine.parts.remove(id); } catch { /* already gone */ }
    }
  }

  function makeApi(unit) {
    const f = unit.frame;
    return {
      frame: f,
      settings,
      toWorld: (p) => toWorld(f, p),
      near(box) {
        const l = worldToLocal(f, ctx.player.position());
        return l[0] >= box.min[0] && l[0] <= box.max[0] && l[1] >= box.min[1] && l[1] <= box.max[1]
          && l[2] >= box.min[2] && l[2] <= box.max[2];
      },
      build: (defs, tag) => buildDefs(unit, defs, tag || "x"),
      unbuild,
      label: (pos, text, o) => labels.create(toWorld(f, pos), text, { ...(o || {}), scale: ((o && o.scale) || 1) * Math.min(1.6, f.scale) }),
      offer(key, label, fn) {
        if (!offer) offer = { key, label, fn };
      },
      cash,
      purchased,
      purchase,
      tycoons: tycoonApi,
      spawnOre(o) {
        if (!tycoonApi.hasOwner(o.tycoon)) return;
        ores.spawn({ ...o, pays: !o.tycoon || myPlot === o.tycoon });
      },
      buyBoost(kind, amount, cost, lasts, partId) {
        const have = save.perks[kind];
        if (lasts <= 0 && have === amount) { toast("You already have this " + kind + "!", "have" + partId); return; }
        if (cost > 0 && !cash.spend(cost, kind + " " + amount)) return;
        me.boost(kind, amount, lasts);
        toast((kind === "speed" ? "⚡ Speed " : kind === "jump" ? "🦘 Jump " : "🍄 Size ×") + amount + (lasts > 0 ? " for " + lasts + "s" : "!"));
      },
      spawnCar: (cfg, pos, yawDeg) => me.spawnCar(cfg, pos, yawDeg),
      give: (type, pos) => me.give(type, pos),
      becomeAnimal(species, cost, partId) {
        if (cost > 0 && !save.morphs[partId]) {
          if (!cash.spend(cost, "the " + species)) return;
          save.morphs[partId] = true;
          saveSoon();
        }
        me.becomeAnimal(species);
      },
      sfx,
      toast: (t) => toast(t),
    };
  }

  function activate(unit) {
    const { def, item } = unit;
    unit.active = true;
    unit.ids = [];
    let model = null;
    try { model = def.model(item.config); } catch (err) { console.warn("[oof] toolbox model", item.kind, err); }
    if (model && !def.selfBuild) unit.ids = buildDefs(unit, model.parts, "m");
    if (model && model.three && def.showThreeInPlay !== false) {
      const v = model.three(THREE);
      const at = toWorld(unit.frame, model.threeAt || [0, 0, 0]);
      v.root.position.set(at[0], at[1], at[2]);
      v.root.rotation.y = (unit.frame.yaw * Math.PI) / 180;
      v.root.scale.multiplyScalar(unit.frame.scale);
      scene.add(v.root);
      unit.statue = { v, spin: !!def.spinThree };
      statues.push(unit.statue);
    }
    if (typeof def.play === "function") {
      try { unit.inst = def.play(makeApi(unit), item) || null; } catch (err) { console.warn("[oof] toolbox play", item.kind, err); unit.inst = null; }
    }
  }

  function deactivate(unit) {
    unit.active = false;
    if (unit.inst && typeof unit.inst.dispose === "function") {
      try { unit.inst.dispose(); } catch (err) { console.warn("[oof] toolbox dispose", unit.item.kind, err); }
    }
    unit.inst = null;
    unbuild(unit.ids);
    unit.ids = [];
    if (unit.statue) {
      scene.remove(unit.statue.v.root);
      unit.statue.v.dispose();
      statues.splice(statues.indexOf(unit.statue), 1);
      unit.statue = null;
    }
  }

  function conveyorFor(partId) {
    const d = allDefs.get(partId) || builtDefs.get(partId);
    if (!d) return null;
    const b = (d.behaviors || []).find((x) => x && x.type === "conveyor");
    if (!b || !Array.isArray(b.direction)) return null;
    const len = Math.hypot(b.direction[0], b.direction[2]) || 1;
    return { dir: [b.direction[0] / len, 0, b.direction[2] / len], speed: Number(b.speed) || 0 };
  }
  function isWater(partId) {
    const d = allDefs.get(partId);
    return !!d && d.material === "water";
  }

  // ---- E / F / X ------------------------------------------------------------------------
  function onKey(e) {
    const t = e.target;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
    if (e.repeat) return;
    if (e.code === "KeyF") me.primary();
    else if (e.code === "KeyX") me.secondary();
  }

  function takeOffer() {
    if (offerShown && offerShown.fn) offerShown.fn();
  }

  // ---- Game API --------------------------------------------------------------------------
  return {
    meta: { slug: "studio", name: "Toolbox Place", icon: "🧰", description: "", version: "1.0.0" },

    init(c) {
      ctx = c;
      THREE = c.engine.THREE;
      scene = c.engine.scene;
      settings = Object.freeze(resolveToolboxSettings(toolbox.settings));
      save = loadSave();
      labels = createLabels(THREE, scene);
      hud = createHud({
        onOffer: takeOffer,
        onAction: (id) => me.onAction(id),
        onLeaveTycoon: () => { if (myPlot) { toast("You left " + tycoons.get(myPlot).name); myPlot = null; resolveOwners(); } },
      });
      ores = createOres({
        THREE, scene,
        raycast: (o, d, m) => c.engine.physics.raycast(o, d, m),
        conveyorFor,
        collectors: () => [...tycoons.values()].map((t) => t.collector),
        onCash(value, at) {
          cash.add(value);
          sfx("cash", { volume: 0.35 });
          pop([at[0], at[1] + 1.2, at[2]], "+$" + value.toLocaleString("en-US"), "#36f06a");
        },
      });
      props = createWorldProps({
        THREE, scene,
        raycast: (o, d, m) => c.engine.physics.raycast(o, d, m),
        parts: c.engine.parts,
        sfx,
        pop: (at, text, color) => pop(at, text, color),
      });
      me = createPlayer({
        ctx: c, THREE, scene, settings, host, hud, labels, props, sfx,
        toast: (t) => toast(t), saveSoon, perks: save.perks, isWater,
      });
      hud.setCash(hasMoney(toolbox) ? save.cash : null);
      unsubs.push(c.engine.input.onAction("action1", takeOffer));
      window.addEventListener("keydown", onKey);
      unsubs.push(() => window.removeEventListener("keydown", onKey));

      for (const item of toolbox.items) {
        const def = getToolboxItem(item.kind);
        const anchor = allDefs.get(item.part);
        if (!def || !anchor) continue; // an item from a newer build: its anchor stays hidden
        units.push({ item, def, frame: itemFrame(anchor, def.footprint), active: false, inst: null, ids: [], statue: null, gate: null });
      }
      for (const u of units) u.gate = gateFor(u.item.part);
      // plain parts a Buy Button reveals (anchors of items are units, handled above)
      const anchorIds = new Set(units.map((u) => u.item.part));
      for (const [id, part] of held) {
        if (anchorIds.has(id) || toolbox.items.some((it) => it.part === id)) continue;
        const gate = gateFor(id);
        if (gate) gatedParts.push({ part, gate, built: false });
        else gatedParts.push({ part, gate: null, built: false });
      }
      // tycoons define themselves on activation; they are never gated, so do them first
      for (const u of units) if (u.item.kind === "tycoon" && isOpen(u.gate)) activate(u);
    },

    update(dt) {
      simTime += dt;
      resolveOwners();
      offer = null;
      for (const u of units) {
        const open = isOpen(u.gate);
        if (open && !u.active) {
          activate(u);
          if (u.gate && u.gate.tycoon === myPlot) pop(toWorld(u.frame, [0, 3, 0]), "✨ Built!", "#ffd23f");
        } else if (!open && u.active) deactivate(u);
        if (u.active && u.inst && typeof u.inst.update === "function") {
          try { u.inst.update(dt); } catch (err) { console.warn("[oof] toolbox update", u.item.kind, err); }
        }
      }
      for (const g of gatedParts) {
        const open = isOpen(g.gate);
        if (open && !g.built) {
          try { ctx.engine.parts.create({ ...g.part }); g.built = true; } catch (err) { console.warn("[oof] toolbox part", g.part.id, err); g.built = true; g.failed = true; }
        } else if (!open && g.built) {
          if (!g.failed) unbuild([g.part.id]);
          g.built = false;
        }
      }
      const playerOffer = me.update(dt);
      if (!offer && playerOffer) offer = playerOffer;
      offerShown = offer;
      hud.setOffer(offer ? offer.label : null);
      hud.setActions(me.actions());
      ores.update(dt);
      props.update(dt, me.actors());
      for (const s of statues) {
        if (s.spin) s.v.root.rotation.y += dt * 0.8;
      }
      for (const p of pops.slice()) {
        p.t += dt;
        p.label.sprite.position.y = p.y + p.t * 2.5;
        if (p.t > 1.1) { p.label.dispose(); pops.splice(pops.indexOf(p), 1); }
      }
      hud.setCash(hasMoney(toolbox) ? save.cash : null);
      hud.setTycoon(myPlot ? "🏭 " + tycoons.get(myPlot).name : null);
      saveTimer += dt;
      if (saveTimer >= SAVE_EVERY_S) { saveTimer = 0; flushSave(); }
      publishTimer += dt;
      if (publishTimer >= PUBLISH_EVERY_S) {
        publishTimer = 0;
        const n = net();
        if (n && typeof n.publish === "function") {
          const tb = me.published();
          if (myPlot) { tb.p = myPlot; tb.b = boughtSet(myPlot).slice(0, 200); }
          try { if (n.publishPart) n.publishPart("tb", tb); else n.publish({ tb }); } catch { /* offline */ }
        }
      }
    },

    dispose() {
      if (!ctx) return;
      flushSave();
      for (const off of unsubs.splice(0)) { try { off(); } catch { /* already gone */ } }
      for (const u of units) if (u.active) deactivate(u);
      for (const g of gatedParts) if (g.built && !g.failed) unbuild([g.part.id]);
      if (me) me.dispose();
      if (props) props.dispose();
      if (ores) ores.dispose();
      for (const p of pops) p.label.dispose();
      pops.length = 0;
      if (labels) labels.disposeAll();
      if (hud) hud.dispose();
      const n = net();
      if (n && typeof n.publish === "function") { try { if (n.publishPart) n.publishPart("tb", null); else n.publish(null); } catch { /* offline */ } }
      ctx = null;
    },

    // smoke/debug: a read-only view of the runtime
    debug() {
      return {
        cash: save ? save.cash : 0,
        plot: myPlot,
        bought: save ? JSON.parse(JSON.stringify(save.bought)) : {},
        perks: save ? { ...save.perks } : {},
        settings: { ...settings },
        units: units.map((u) => ({ part: u.item.part, kind: u.item.kind, active: u.active, ids: u.ids.length })),
        gated: gatedParts.map((g) => ({ id: g.part.id, built: g.built })),
        ores: ores ? ores.count() : 0,
        props: props ? props.list() : [],
        player: me ? me.state() : null,
        offer: offerShown ? offerShown.label : null,
        actions: me ? me.actions().map((a) => a.id) : [],
        owners: [...owners.entries()].map(([k, v]) => [k, v.who]),
      };
    },
    act: {
      offer: () => takeOffer(),
      primary: () => me.primary(),
      secondary: () => me.secondary(),
      action: (id) => me.onAction(id),
      addCash: (n) => cash.add(n),
      speak: (t) => me.speak(t),
      hit: (target, kind) => me.debugHit(target, kind),
    },
  };
}
