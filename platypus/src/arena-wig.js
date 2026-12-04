// arena-wig.js - THE BOOMERANG WIG (ARENA.md A7.4; STORY6: "it can be THROWN LIKE A BOOMERANG at people. It comes back,
// unless somebody catches/takes it"). Owner: GAMEPLAY. createArenaWig(ctx, o) -> wig.
//
// OWNER-AUTHORITATIVE. Everything travels as events in the state ring (A8.4) plus ONE persistent field of the owner:
//   throw   { k: "wig", of: ownerPid, p: [x, y, z], v: [dx, dz] }            (the thrower's seq `s` names the throw)
//   catch   { k: "catch", of: ownerPid, w: throwSeq, by: throwerPid }        (a claim; the OWNER judges)
//   owner's state.wig = { by: catcherPid, until } while someone else has it, else null
// EVERY client simulates the same path from the moment the throw arrives (flightStep, pure): out 9 m along v in 0.55 s
// (ease-out) curving 1.6 m to the thrower's right, then home toward the thrower's CURRENT position (my view of it) at
// 14 m/s, spinning 12 rad/s; max 3 s, then it poofs back onto the head. A flight that passes within 0.7 m of ME (not the
// thrower) hits me once per throw: my own simulation decides (o.onHitMe -> arena-combat's victim check, a: "wig").
// CATCH: a flying wig that is not mine within 1.3 m of me -> the CATCH! prompt (E / tap / the action button). The owner
// grants the FIRST claim it receives for a throw that has not arrived home on its screen: state.wig = { by, until: now +
// 30 s }. Everyone then draws the wig on the catcher's head. The catcher can throw it (it flies back to the catcher). The
// owner takes it back (state.wig = null) after 30 s, when the catcher is KO'd, or leaves / goes silent > 8 s.
//
// o = { cos (cosmetics: wigProp()) | null, group (parent for the flying props), sound,
//       myPid() -> pid, emit(ev) -> seq, dirty(), now() -> ms (Date.now: the owner's own clock),
//       me() -> { x, y, z, yaw, look, ko },           my current state (look.held === "wig" = I own a wig)
//       peers() -> iterable of { id, pid, live, ko, dupPid, look, state, lastHeard }    the remote players
//       posOf(pid, out) -> bool,  headOf(pid) -> Object3D | null (where a caught wig sits; null -> above posOf)
//       setWigOff(pid, off)                            the cosmetics handle of that player: hide / show the worn wig
//       canThrow() -> bool, markShot(ch), onHitMe(throwerPeer, x, z), hint(text), setPrompt(label | null) }
// wig.update(dt), wig.onEvent(peer, ev), wig.throwNow(dirX?, dirZ?) -> bool, wig.catchNow() -> bool,
// wig.wire() -> state.wig field (owner), wig.holding -> { of, until } | null (I hold someone's wig), wig.canThrow,
// wig.holdsWigOf(pid) -> bool (for checkHit), wig.flights (debug), wig.state(), wig.enter(), wig.exit()

export const WIG = { OUT: 9, OUT_T: 0.55, CURVE: 1.6, HOME_V: 14, MAX_T: 3, HIT_R: 0.7, CATCH_R: 1.3, HOLD_MS: 30000, CD: 2.5, SPIN: 12, SILENT_MS: 8000, CLAIM_MS: 1000 };

// one flight's position at time t of its OUTWARD phase (pure): writes out { x, y, z }
export function flightOut(f, t, out) {
  const s0 = Math.min(1, t / WIG.OUT_T), s = 1 - (1 - s0) * (1 - s0); // ease-out
  const rx = f.dz, rz = -f.dx;                                         // the thrower's right
  out.x = f.ox + f.dx * WIG.OUT * s + rx * WIG.CURVE * s * s;
  out.z = f.oz + f.dz * WIG.OUT * s + rz * WIG.CURVE * s * s;
  out.y = f.oy + 0.45 * Math.sin(Math.PI * s);
  return out;
}
// advance a flight by dt toward home (hx, hy, hz): returns "fly" | "home" | "timeout" (pure: mutates f only)
export function flightStep(f, dt, hx, hy, hz) {
  f.t += dt;
  if (f.t >= WIG.MAX_T) return "timeout";
  if (f.t < WIG.OUT_T) { flightOut(f, f.t, f); return "fly"; }
  if (!f.homing) { f.homing = true; flightOut(f, WIG.OUT_T, f); }
  const dx = hx - f.x, dy = hy - f.y, dz = hz - f.z, d = Math.hypot(dx, dy, dz);
  const step = WIG.HOME_V * dt;
  if (d <= Math.max(0.5, step)) { f.x = hx; f.y = hy; f.z = hz; return "home"; }
  f.x += (dx / d) * step; f.y += (dy / d) * step; f.z += (dz / d) * step;
  return "fly";
}

export function createArenaWig(ctx, o) {
  o = o || {};
  const THREE = ctx.THREE;
  const snd = o.sound || null;
  const now = o.now || (() => Date.now());
  const myPid = () => (o.myPid ? o.myPid() : "");
  function asnd(name, a, b) { const fn = snd && snd[name]; return typeof fn === "function" ? fn.call(snd, a, b) : undefined; }
  function vfx(name, a, b, c, d, f) { const x = ctx.fx, fn = x && x[name]; return typeof fn === "function" ? fn.call(x, a, b, c, d, f) : undefined; }
  const hint = (t) => { if (o.hint) o.hint(t); else if (ctx.ui && ctx.ui.hint) ctx.ui.hint(t, 2); };
  const vA = THREE ? new THREE.Vector3() : { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } };

  // ---------------------------------------------------------------- props: <= 8 pooled wigs (cos.wigProp, or our own)
  let fallbackGeo = null, fallbackMat = null;
  function makeProp() {
    if (o.cos && typeof o.cos.wigProp === "function") { try { const p = o.cos.wigProp(); if (p && p.group) return p; } catch (e) { /* fall back */ } }
    if (!THREE) return { group: { visible: false, position: { set() {} }, rotation: {}, parent: null }, setLook() {} };
    if (!fallbackGeo) { // a big curly wig: 9 squashed blobs + 2 side curls (the A4.5 look, plain colours)
      const parts = [];
      for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; const g = new THREE.IcosahedronGeometry(0.06, 1); g.scale(1, 0.8, 1); g.translate(Math.cos(a) * 0.065, 0.03 + (i % 2) * 0.015, Math.sin(a) * 0.065); parts.push(g); }
      for (const s of [-1, 1]) { const g = new THREE.IcosahedronGeometry(0.045, 1); g.translate(s * 0.1, -0.03, 0.01); parts.push(g); }
      const top = new THREE.IcosahedronGeometry(0.075, 1); top.scale(1, 0.7, 1); top.translate(0, 0.06, 0); parts.push(top);
      fallbackGeo = mergeGeos(parts);
      fallbackMat = new THREE.MeshStandardMaterial({ color: 0xffcf5a, roughness: 0.8, flatShading: false });
    }
    const m = new THREE.Mesh(fallbackGeo, fallbackMat); m.castShadow = false;
    const g = new THREE.Group(); g.add(m); g.name = "arenaWigProp";
    return { group: g, setLook() {} };
  }
  function mergeGeos(list) {
    let nv = 0, ni = 0; for (const g of list) { nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), idx = []; let vo = 0;
    for (const g of list) {
      const P = g.attributes.position, N = g.attributes.normal;
      for (let i = 0; i < P.count; i++) { pos[(vo + i) * 3] = P.getX(i); pos[(vo + i) * 3 + 1] = P.getY(i); pos[(vo + i) * 3 + 2] = P.getZ(i); nor[(vo + i) * 3] = N.getX(i); nor[(vo + i) * 3 + 1] = N.getY(i); nor[(vo + i) * 3 + 2] = N.getZ(i); }
      if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + vo); else for (let i = 0; i < P.count; i++) idx.push(vo + i);
      vo += P.count; g.dispose();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", new THREE.BufferAttribute(pos, 3)); out.setAttribute("normal", new THREE.BufferAttribute(nor, 3)); out.setIndex(idx);
    return out;
  }
  const props = [];
  for (let i = 0; i < 8; i++) { const p = makeProp(); p.group.visible = false; p.used = false; p.lookKey = ""; props.push(p); if (o.group && p.group.isObject3D) o.group.add(p.group); }
  function propFor(i, look) { const p = props[i]; if (!p) return null; const k = look ? look.held + (look.skin || "") : ""; if (p.lookKey !== k) { p.lookKey = k; try { p.setLook(look || { held: "wig" }); } catch (e) { /* ignore */ } } return p; }

  // ---------------------------------------------------------------- flights (pool of 8)
  const flights = [];
  for (let i = 0; i < 8; i++) flights.push({ on: false, of: "", by: "", seq: -1, ox: 0, oy: 0, oz: 0, dx: 0, dz: 1, x: 0, y: 0, z: 0, t: 0, homing: false, hitMe: false, claimed: false, spin: 0, whirrT: 0, mine: false });
  function startFlight(of, by, seq, p, v, mine) {
    let f = flights.find((k) => !k.on);
    if (!f) { f = flights[0]; for (const k of flights) if (k.t > f.t) f = k; } // reuse the oldest
    const dl = Math.hypot(+v[0] || 0, +v[1] || 0) || 1;
    f.on = true; f.of = of; f.by = by; f.seq = seq; f.mine = !!mine;
    f.ox = +p[0]; f.oy = +p[1]; f.oz = +p[2]; f.dx = (+v[0] || 0) / dl; f.dz = (+v[1] || 1) / dl;
    f.x = f.ox; f.y = f.oy; f.z = f.oz; f.t = 0; f.homing = false; f.hitMe = false; f.claimed = false; f.spin = 0; f.whirrT = 0;
    return f;
  }
  function endFlight(f, how) {
    if (!f.on) return;
    f.on = false;
    if (how !== "silent") { vA.set(f.x, f.y, f.z); vfx("sparkle", vA, 0xffcf5a, 8); asnd("wigHome", 0, gainAt(f.x, f.z)); }
  }

  // ---------------------------------------------------------------- ownership state
  let held = null;          // I am the owner and someone else has my wig: { by, until }
  let holding = null;       // I hold someone's wig: { of, until } (from that owner's state)
  let claim = null;         // my pending catch claim: { of, by, w, until }
  let cd = 0;
  const tmp = { x: 0, y: 0, z: 0 }, tmp2 = { x: 0, y: 0, z: 0 };
  const gainAt = (x, z) => { const m = o.me ? o.me() : null; return m && snd && snd.gainAt ? snd.gainAt(Math.hypot(x - m.x, z - m.z)) : 1; };
  function peerByPid(pid) { if (!o.peers || !pid) return null; for (const p of o.peers()) if (p.pid === pid && !p.dupPid) return p; return null; }
  function validWig(w) { return w && typeof w === "object" && typeof w.by === "string" && /^[0-9a-f]{12}$/.test(w.by) ? w : null; }
  // where is owner X's wig right now? "head" | "fly" | catcher pid
  function holderOf(ownerPid) {
    const me = myPid();
    if (ownerPid === me) return held && held.by ? held.by : "";
    const p = peerByPid(ownerPid);
    const w = p && p.state ? validWig(p.state.wig) : null;
    if (!w) return "";
    if (w.by === me) return me;
    const c = peerByPid(w.by);
    return c && c.live ? w.by : "";
  }
  function holdsWigOf(pid) {
    // pid wears its own wig on its head, or holds a caught one
    const me = myPid();
    if (pid === me) { const m = o.me ? o.me() : null; return !!(holding || (m && m.look && m.look.held === "wig" && !held)); }
    if (o.peers) for (const p of o.peers()) if (p.pid !== pid && p.state && validWig(p.state.wig) && p.state.wig.by === pid) return true;
    const p = peerByPid(pid);
    return !!(p && p.look && p.look.held === "wig");
  }

  function canThrowNow() {
    if (cd > 0) return false;
    const m = o.me ? o.me() : null;
    if (!m || m.ko) return false;
    const me = myPid();
    if (holding) { for (const f of flights) if (f.on && f.by === me) return false; return true; }
    if (!(m.look && m.look.held === "wig") || held) return false;
    for (const f of flights) if (f.on && f.of === me) return false;
    return true;
  }
  function throwNow(dirX, dirZ) {
    if (!canThrowNow()) {
      if (held) { const c = peerByPid(held.by); hint("Taken by " + (c && c.name ? c.name : "someone") + " — back in " + Math.max(1, Math.ceil((held.until - now()) / 1000)) + " s"); }
      return false;
    }
    if (o.canThrow && !o.canThrow()) return false;
    const m = o.me();
    let dx = dirX, dz = dirZ;
    if (!(Number.isFinite(dx) && Number.isFinite(dz)) || (dx === 0 && dz === 0)) { dx = Math.sin(m.yaw); dz = Math.cos(m.yaw); }
    const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
    const of = holding ? holding.of : myPid();
    const p = [Math.round(m.x * 100) / 100, Math.round((m.y + 0.35) * 100) / 100, Math.round(m.z * 100) / 100];
    const v = [Math.round(dx * 1000) / 1000, Math.round(dz * 1000) / 1000];
    const seq = o.emit ? o.emit({ k: "wig", of, p, v }) : 0;
    startFlight(of, myPid(), seq, p, v, true);
    cd = WIG.CD;
    if (o.markShot) o.markShot("W");
    if (ctx.platypus && ctx.platypus.throwAnim) ctx.platypus.throwAnim();
    asnd("wigThrow");
    return true;
  }
  // the nearest catchable flight within 1.3 m (not mine to own, not thrown by me)
  function catchable() {
    const m = o.me ? o.me() : null; if (!m || m.ko) return null;
    const me = myPid(); let best = null, bd = WIG.CATCH_R;
    for (const f of flights) {
      if (!f.on || f.of === me || f.by === me || f.claimed) continue;
      const d = Math.hypot(f.x - m.x, f.z - m.z);
      if (d < bd && Math.abs(f.y - (m.y + 0.3)) < 1.6) { bd = d; best = f; }
    }
    return best;
  }
  function catchNow() {
    const f = catchable(); if (!f || holding) return false;
    if (o.emit) o.emit({ k: "catch", of: f.of, w: f.seq, by: f.by });
    f.claimed = true;
    claim = { of: f.of, by: f.by, w: f.seq, until: now() + WIG.CLAIM_MS };
    if (o.markShot) o.markShot("G");
    if (ctx.platypus && ctx.platypus.cheer) ctx.platypus.cheer();
    return true;
  }

  // ---------------------------------------------------------------- events
  function onEvent(peer, ev) { try { onEvent0(peer, ev); } catch (e) { console.warn("arena-wig event", e); } }
  function onEvent0(peer, ev) {
    if (!peer || !ev || peer.dupPid) return;
    const me = myPid();
    if (ev.k === "wig") {
      if (typeof ev.of !== "string" || !Array.isArray(ev.p) || !Array.isArray(ev.v) || ev.p.length < 3) return;
      if (![0, 1, 2].every((i) => Number.isFinite(+ev.p[i])) || !Number.isFinite(+ev.v[0]) || !Number.isFinite(+ev.v[1])) return;
      // the thrower must hold that wig: its own (worn, not taken) or one the owner's state names it for
      const ownerIsThrower = ev.of === peer.pid;
      if (ownerIsThrower) { if (!(peer.look && peer.look.held === "wig")) return; if (holderOf(peer.pid)) return; }
      else { if (holderOf(ev.of) !== peer.pid) return; }
      for (const f of flights) if (f.on && f.by === peer.pid) endFlight(f, "silent"); // one wig per thrower
      startFlight(ev.of, peer.pid, ev.s | 0, ev.p, ev.v, false);
      asnd("wigThrow", 0, gainAt(+ev.p[0], +ev.p[2]));
    } else if (ev.k === "catch") {
      if (ev.of !== me) return;           // only the owner judges
      if (held) return;                    // already with someone
      const by = typeof ev.by === "string" ? ev.by : me;
      const f = flights.find((k) => k.on && k.of === me && k.by === by && k.seq === (ev.w | 0));
      if (!f) return;                      // already home on my screen (or unknown): the claim loses
      // the claimant must be anywhere near the wig on my screen (view lag + wig speed allowed): no theft from across the map
      if (o.posOf && o.posOf(peer.pid, tmp2) && Math.hypot(tmp2.x - f.x, tmp2.z - f.z) > 12) return;
      held ={ by: peer.pid, until: now() + WIG.HOLD_MS };
      endFlight(f, "silent");
      if (o.dirty) o.dirty();
    }
  }

  // ---------------------------------------------------------------- per frame
  function update(dt) {
    if (!(dt > 0)) dt = 0;
    if (cd > 0) cd = Math.max(0, cd - dt);
    const me = myPid(), m = o.me ? o.me() : null;
    // owner side: take my wig back (30 s, catcher KO'd / gone / silent > 8 s)
    if (held) {
      const c = peerByPid(held.by), t = now();
      // o.silent(peer): the arena asks arena-net (its lastHeard is in SECONDS; `live` drops after 8 s = SILENT_MS)
      const silent = c && (o.silent ? !!o.silent(c)
        : c.lastHeard !== undefined && c.lastHeard > 0 && (typeof performance !== "undefined" ? performance.now() : t) - c.lastHeard > WIG.SILENT_MS);
      if (t >= held.until || !c || !c.live || c.ko || silent) {
        held = null; if (o.dirty) o.dirty();
        if (m) { vA.set(m.x, m.y + 0.4, m.z); vfx("sparkle", vA, 0xffcf5a, 10); }
        asnd("wigHome");
        for (const f of flights) if (f.on && f.of === me) endFlight(f, "silent");
      }
    }
    // catcher side: do I hold someone's wig (the owner's state says so)?
    let h = null;
    if (o.peers) for (const p of o.peers()) {
      if (p.dupPid || !p.live || !p.state) continue;
      const w = validWig(p.state.wig);
      if (w && w.by === me) { h = { of: p.pid, until: +w.until || 0 }; break; }
    }
    if (h && !holding) { asnd("wigCatch"); hint("Got it! Press G to throw it!"); }
    if (!h && holding) { for (const f of flights) if (f.on && f.by === me) endFlight(f, "silent"); }
    holding = h;
    if (claim) {
      if (holding && holding.of === claim.of) claim = null;
      else if (now() > claim.until) { claim = null; hint("Missed!"); asnd("wigMiss"); }
    }
    // flights: step, hits on ME, home / timeout
    let whirr = false;
    for (const f of flights) {
      if (!f.on) continue;
      // home = the thrower's current position (my view of it)
      let hx = f.ox, hy = f.oy, hz = f.oz;
      if (f.by === me && m) { hx = m.x; hy = m.y + 0.35; hz = m.z; }
      else if (o.posOf && o.posOf(f.by, tmp)) { hx = tmp.x; hy = tmp.y + 0.35; hz = tmp.z; }
      else if (f.t > WIG.OUT_T) { endFlight(f); continue; } // the thrower is gone: it simply poofs
      const r = flightStep(f, dt, hx, hy, hz);
      f.spin += WIG.SPIN * dt;
      if (r !== "fly") { endFlight(f); continue; }
      // the owner gave it to someone meanwhile (a catch): flights of that owner thrown by others stop
      if (m && f.by !== me && !f.hitMe && !(m.ko)) {
        const d = Math.hypot(f.x - m.x, f.z - m.z);
        if (d < WIG.HIT_R && Math.abs(f.y - (m.y + 0.25)) < 1.0) {
          f.hitMe = true;
          const tp = peerByPid(f.by);
          if (o.onHitMe && tp) o.onHitMe(tp, Math.round(f.x * 100) / 100, Math.round(f.z * 100) / 100);
        }
      }
      if (m && Math.hypot(f.x - m.x, f.z - m.z) < 8) whirr = true;
      f.whirrT -= dt;
      if (f.whirrT <= 0) { f.whirrT = 0.3; if (Math.random() < 0.5) { vA.set(f.x, f.y - 0.1, f.z); vfx("dust", f.x, f.y - 0.2, f.z, 0.15); } }
    }
    if (whirr) asnd("wigWhirr", 0, 0.8);
    // the CATCH! prompt
    const c = !holding ? catchable() : null;
    const want = c ? "CATCH!" : null;
    if (want !== promptShown) { promptShown = want; if (o.setPrompt) o.setPrompt(want); }
    // where every wig is: worn wigs hide while away from their owner's head; props for flights + caught wigs
    placeProps();
  }
  let promptShown = null;
  const offState = new Map();  // pid -> last wigOff value sent
  function setOff(pid, off) { if (offState.get(pid) === off) return; offState.set(pid, off); if (o.setWigOff) o.setWigOff(pid, off); }
  function placeProps() {
    let n = 0;
    const me = myPid(), m = o.me ? o.me() : null;
    const away = awaySet; away.clear();
    for (const f of flights) {
      if (!f.on) continue;
      away.add(f.of);
      if (f.by !== f.of) away.add(f.by); // the catcher's head is empty while it flies
      const p = propFor(n++, lookOf(f.of)); if (!p) continue;
      p.group.visible = true;
      if (p.group.parent !== o.group && o.group) o.group.add(p.group);
      p.group.position.set(f.x, f.y, f.z); p.group.rotation.set(0.25, f.spin, 0); p.group.scale.setScalar(2.2);
    }
    // caught wigs on their catcher's head
    const owners = ownersList; owners.length = 0;
    if (m && m.look && m.look.held === "wig") owners.push(me);
    if (o.peers) for (const p of o.peers()) if (p.look && p.look.held === "wig" && !p.dupPid) owners.push(p.pid);
    for (const ow of owners) {
      const by = holderOf(ow);
      if (!by) { if (!away.has(ow)) setOff(ow, false); else setOff(ow, true); continue; }
      setOff(ow, true);
      if (away.has(by)) continue; // the catcher is throwing it right now
      const pr = propFor(n++, lookOf(ow)); if (!pr) continue;
      const head = o.headOf ? o.headOf(by) : null;
      if (head && head.isObject3D) {
        if (pr.group.parent !== head) head.add(pr.group);
        pr.group.position.set(0, 0.035, 0); pr.group.rotation.set(0, 0, 0); pr.group.scale.setScalar(1);
      } else if (o.posOf && o.posOf(by, tmp2)) {
        if (pr.group.parent !== o.group && o.group) o.group.add(pr.group);
        pr.group.position.set(tmp2.x, tmp2.y + 0.36, tmp2.z); pr.group.rotation.set(0, 0, 0); pr.group.scale.setScalar(2);
      } else continue;
      pr.group.visible = true;
    }
    // a wig thrown by its own owner while I watch: its head shows the hair
    for (const f of flights) if (f.on) setOff(f.of, true);
    for (; n < props.length; n++) props[n].group.visible = false;
  }
  const awaySet = new Set(), ownersList = [];
  function lookOf(pid) {
    if (pid === myPid()) { const m = o.me ? o.me() : null; return m && m.look; }
    const p = peerByPid(pid); return p ? p.look : null;
  }

  const wig = {
    WIG, update, onEvent, throwNow, catchNow, holdsWigOf, holderOf,
    get holding() { return holding; }, get held() { return held; }, get cooldown() { return cd; },
    get canThrow() { return canThrowNow(); },
    get catchableNow() { return !!catchable(); },
    flights,
    // my state's `wig` field (A8.4): only while my wig is with someone else
    wire() { return held ? { by: held.by, until: Math.round(held.until) } : null; },
    // the Wig button's label (A7.4): "Wig" / "Taken by BOB — back in 24 s"
    label(nameOf) {
      if (held) { const s = Math.max(0, Math.ceil((held.until - now()) / 1000)); return "Taken by " + (nameOf ? nameOf(held.by) : "someone") + " — back in " + s + " s"; }
      return holding ? "Throw it back!" : "Wig";
    },
    enter() { held = null; holding = null; claim = null; cd = 0; for (const f of flights) f.on = false; offState.clear(); promptShown = null; for (const p of props) p.group.visible = false; },
    exit() {
      for (const f of flights) f.on = false;
      for (const p of props) { p.group.visible = false; if (o.group && p.group.parent !== o.group) o.group.add(p.group); }
      for (const [pid, off] of offState) if (off && o.setWigOff) o.setWigOff(pid, false);
      offState.clear(); held = null; holding = null; claim = null;
      if (promptShown && o.setPrompt) o.setPrompt(null); promptShown = null;
    },
    state() { return { held: held ? { by: held.by, left: Math.round((held.until - now()) / 1000) } : null, holding: holding ? { of: holding.of } : null, flying: flights.filter((f) => f.on).map((f) => ({ of: f.of, by: f.by, s: f.seq, x: +f.x.toFixed(2), z: +f.z.toFixed(2), t: +f.t.toFixed(2) })), cd: +cd.toFixed(2), claim: claim ? { of: claim.of } : null, prompt: promptShown }; },
  };
  return wig;
}
