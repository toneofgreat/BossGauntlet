// level16.js - LEVEL 16 "THE MILITARY BASE" (LEVELS4.md Part C level 16, STORY4.md).
//
// NORMAL: camp (Pip can't sleep; Burra: "Bring Pip the bear. Only the bear.") -> approach (the overlook) -> fence
// (searchlights, patrols, the torn gap) -> motorpool (stop two tanks: climb on from behind, slap the hatch, SCREAM
// into it) -> barracks (sneak past seven sleepers) -> yard (the alarm, eight soldiers and an officer) -> bertha (the
// heavy tank) -> hq (the general's office, the TOY BEAR) -> escape (the gate, or the gate charge) -> home (Pip
// hugs the bear and sleeps) -> "PIP SLEPT ALL NIGHT."
// SECRET (never signposted): behind bed 12 in the barracks a baby giggles. Taking it -> babyEscape -> raise (the
// tribe raises him: WOBBLE) -> wizard (you ARE Wizard Wobble teaching the new platypus) -> loss -> teach ->
// "THE WIZARD WAS THE BABY ALL ALONG." (not beaten, 17 stays locked, the hat badge).
//
// Structure as level 10: fortSetup(stage, respawn) builds the exact state of a fort stage; the natural flow calls the
// small reachX() functions; checkpoint restore() and skipTo() call fortSetup(). Deaths are ctx.checkpoint.respawn().
import { createJungle } from "../jungle.js";
import { createTribe } from "../tribe.js";
import { createFriend } from "../friend.js";
import { createCombat } from "../combat.js";
import { createZoo } from "../zoo.js";
import { createFort16 } from "../fort16.js";
import { createTanks16 } from "../tanks16.js";
import { createBaby16 } from "../baby16.js";
import { createSound16 } from "../sound16.js";
import { getWizard } from "./common.js";

export const meta = { n: 16, title: "THE MILITARY BASE" };

const STEPS = ["camp", "approach", "fence", "motorpool", "barracks", "yard", "bertha", "hq", "escape", "home", "babyEscape", "raise", "wizard", "loss", "teach", "done"];
const FORT = ["approach", "fence", "motorpool", "barracks", "yard", "bertha", "hq", "escape", "babyEscape"];
const SECRET = ["babyEscape", "raise", "wizard", "loss", "teach"];
const PI = Math.PI;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrap = (a) => { a = (a + PI) % (PI * 2); if (a < 0) a += PI * 2; return a - PI; };
const NIGHT = { approach: 0.12, fence: 0.3, motorpool: 0.5, barracks: 0.7, yard: 0.9, bertha: 1, hq: 1, escape: 1, babyEscape: 0.85 };

export function createLevel(ctx) {
  const { THREE, player, platypus, cam, ui, cinema, fx } = ctx;
  const audio = ctx.audio, music = ctx.music, ab = ctx.abilities, health = ctx.health, checkpoint = ctx.checkpoint, gear = ctx.gear;
  function A(name, a, b, c, d) { const f = audio && audio[name]; if (typeof f !== "function") return undefined; try { return f.call(audio, a, b, c, d); } catch (e) { return undefined; } }
  function FX(name, a, b, c, d, e, g) { const f = fx[name]; if (typeof f !== "function") return undefined; try { return f.call(fx, a, b, c, d, e, g); } catch (err) { return undefined; } }
  function M(name, a, b) { const f = music && music[name]; if (typeof f !== "function") return undefined; try { return f.call(music, a, b); } catch (e) { return undefined; } }
  function S(name, a, b) { const f = s16 && s16[name]; if (typeof f !== "function") return undefined; try { return f.call(s16, a, b); } catch (e) { return undefined; } }
  function F(v) { const a = ctx.camera.aspect || 1.78; if (a >= 1.3) return v; return Math.min(80, (2 * Math.atan((Math.tan((v * PI) / 360) * 1.3) / a) * 180) / PI); }

  let jungle = null, tribe = null, friend = null, combat = null, zoo = null, fort = null, tanks = null, baby = null, s16 = null, wizard = null;
  let J = null, P = null, mem = null;
  let step = "boot", stage = "", gen = 0, place = "";
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
  const beds = [];
  const aimList = [];
  const tankDown = [false, false, false];
  const deckP = { x: 0, y: 0, z: 0, yaw: 0 };
  // ---- beat state
  let goal = null, goalAt = null, actName = null, actKind = "", objKey = "";
  let hints = null, hintT = 0, hintLv = 0;
  let carrying = "", sneakOn = false, stingCd = 0, slapCd = 0, musState = "", musI = 0, musT = 0;
  let stopped = 0, roomAwake = false, babyLooked = false, babyPromptSeen = false, babyPromptBad = false;
  let gigT = 8, shhT = 0, shhHold = 0, shhWarn = false, mobileT = 2, clockT = 1, humT = 0;
  let lightCd = 0, lightHeld = [0, 0, 0, 0], gotCharge = false, chargeSet = false, berthaOut = false, homeGiven = false, gapCrawl = false;
  let alarmOn = false, alertHint = false, doorHint = 0, pipT = 0, goalPtsBaby = 0, bearDropped = null, yardOut = false;
  // the scream button says "Shh!" while the baby rides on your back (restored by hardStop)
  let screamLab = null, screamLab0 = "";
  function shhButton(on) {
    const el = ui.el && ui.el.btnScream;
    if (!el) return;
    if (!screamLab) { screamLab = el.querySelector(".lab"); screamLab0 = screamLab ? screamLab.textContent : "Scream"; }
    if (screamLab) screamLab.textContent = on ? "Shh!" : screamLab0;
    el.style.opacity = on ? "0.6" : "";
  }
  const dist2 = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);
  const nearP = (p, r) => dist2(player.x, player.z, p.x, p.z) <= r;
  const later = (s, fn) => { const g = gen; ctx.after(s, () => { if (g === gen) fn(); }); };
  // a cutscene that starts another one from its onDone: after a skip, wait out cinema's own skip fade first
  // (its 0.15 s "fade clear" would otherwise take over the new cutscene's first fade and stall it)
  const chain = (fn) => { const g = gen; return (skipped) => { if (g !== gen) return; if (skipped) { cinema.fade("black", 0); later(0.25, fn); } else fn(); }; };
  const panOf = (x, z) => (ctx.bearing ? clamp(Math.sin(ctx.bearing(x, z)), -1, 1) : 0);
  // on a phone there are no keys: every key name becomes the name on its button (the action button shows its own
  // label, so "(E)" just goes)
  const TOUCH_WORDS = [
    [/ ?\((?:E|Space|R|J|L|F)\)/g, ""],
    [/\(hold E\)/g, "(hold the button)"],
    [/\bhold E\b/g, "hold the Shh button"],
    [/Hold Shift \(Sneak\)/g, "Hold the Sneak button"],
    [/Hold Shift/g, "Hold Sneak"],
    [/Shift: sneak/g, "hold Sneak"],
    [/E: crawl through/g, "tap Crawl through"],
    [/E climb · L slap x3 · R scream/g, "Climb on · Slap x3 · Scream"],
    [/F: blaster · R: scream · L \/ J/g, "Fire · Scream · Slap · Sting"],
    [/E take · E set/g, "take it · set it"],
    [/Shoot with F\./g, "Shoot with Fire."],
    [/from behind: J\./g, "from behind: Sting."],
    [/1-4: gestures/g, "Wave · Point · Cast · Cheer"],
    [/Press E to say the next line\./g, "Tap \"Say it\" for the next line."],
    [/Press E when "Say it" shows\./g, "Tap \"Say it\" when it shows."],
    [/and press E\./g, "and tap Give the bear."],
    [/\bSpace\b/g, "Jump"],
  ];
  const forTouch = (s) => { if (!ctx.touch || typeof s !== "string") return s; for (const r of TOUCH_WORDS) s = s.replace(r[0], r[1]); return s; };

  // the objective marker (never on the baby: LEVELS4 C16 - the baby has none by design)
  function setGoal(x, y, z, hex) {
    goalAt = goalAt || { x: 0, y: 0, z: 0 }; goalAt.x = x; goalAt.y = y; goalAt.z = z;
    if (goal && goal.set) { goal.set(x, y, z); return; }
    goal = FX("beacon", x, y, z, hex === undefined ? 0xffe08a : hex) || null;
  }
  function clearGoal() { if (goal && goal.remove) goal.remove(); goal = null; goalAt = null; }
  function setAct(label, kind) { if (label !== actName) { actName = label; ui.setAction(label ? forTouch(label) : null, "interact"); } actKind = label ? kind || "" : ""; }
  function objective(key, text, keys) { if (key !== objKey) { objKey = key; ui.setObjective(forTouch(text), forTouch(keys || "")); } }
  function setHints(a, b) { a = forTouch(a); b = forTouch(b); hints = a ? [a, b || a] : null; hintT = 0; hintLv = 0; }
  function progressed() { hintT = 0; hintLv = 0; }
  function tickHints(dt) {
    if (!hints || !player.enabled || cinema.playing) return;
    hintT += dt;
    if (hintLv === 0 && hintT > 20) { hintLv = 1; ui.hint(hints[0], 4.5); }
    else if (hintLv === 1 && hintT > 45) { ui.hint(hints[1], 6); hintT = 20; }
  }
  function hint(text, secs) { ui.hint(forTouch(text), secs || 3); }
  function line(who, text, secs) { cinema.caption(text, secs || 3, { who }); }
  function bed(h) { if (h && typeof h.stop === "function") beds.push(h); return h; }
  function stopBeds() { for (let i = 0; i < beds.length; i++) { try { beds[i].stop(); } catch (_) { /* gone */ } } beds.length = 0; }
  function gy(x, z) { const w = ctx.world; if (!w) return 0; const h = w.heightAt(x, z), wa = w.waterAt ? w.waterAt(x, z) - 0.1 : -1e9; return h > wa ? h : wa; }
  function mus(state, o) { if (musState !== state) { musState = state; musI = (o && o.intensity) || 0.3; M("play", state, Object.assign({ at: "bar" }, o || {})); } else if (o && o.intensity !== undefined) { musI = o.intensity; M("setIntensity", o.intensity, 1); } }

  // =====================================================================================================
  // build / worlds
  // =====================================================================================================
  function build() {
    s16 = ctx.shared("sound16", () => createSound16(ctx));
    jungle = ctx.shared("jungle", () => createJungle(ctx));
    tribe = ctx.shared("tribe", () => createTribe(ctx));
    friend = ctx.shared("friend", () => createFriend(ctx));
    combat = ctx.shared("combat", () => createCombat(ctx));
    zoo = ctx.shared("zoo", () => createZoo(ctx));
    fort = ctx.shared("fort16", () => createFort16(ctx));
    tanks = ctx.shared("tanks16", () => createTanks16(ctx, fort));
    baby = ctx.shared("baby16", () => createBaby16(ctx));
    wizard = getWizard(ctx);
    J = jungle.P; P = fort.P; mem = tribe.members;
    if (typeof tribe.warm === "function") { try { tribe.warm(); } catch (e) { /* built lazily then */ } }
    // the tanks are solid; the barracks door and the HQ door can be shut by the level
    if (!fort.l16) {
      fort.l16 = true;
      for (const c of tanks.colliders) fort.colliders.push(c);
      fort.walls.push(fort.l16Bar = { x0: -8.7, x1: -7.3, z0: 40.9, z1: 41.25, on: false, small: false, sight: true, name: "barDoorL16" });
      fort.walls.push(fort.l16Hq = { x0: 3, x1: 5, z0: 85.9, z1: 86.25, on: false, small: false, sight: true, name: "hqDoorL16" });
    }
    // compile the fort with its tanks and the baby props in it (no hitch on the first step into the base)
    try { fort.group.add(tanks.group, baby.group); ctx.renderer.compile(fort.group, ctx.camera); } catch (e) { /* compiled on first sight instead */ }
    fort.group.remove(tanks.group, baby.group);
    if (ctx.debug) ctx.debug.level16 = { fort, tanks, combat, baby, jungle, tribe, friend, zoo, s16, wizard, setup: (n) => jump(n), get goal() { return goalAt; } };
  }
  function tribeLite(on) {
    tribe.maxFull = on ? 2 : 4;
    for (const k in mem) {
      const g = mem[k] && mem[k].body && mem[k].body.group;
      if (!g) continue;
      g.traverse((o) => { if (o.isMesh) { if (o.userData.l16Shadow === undefined) o.userData.l16Shadow = o.castShadow; o.castShadow = on ? false : o.userData.l16Shadow; } });
    }
  }
  function leaveWorld(w) { if (w && ctx.world === w) ctx.setWorld(null); }
  function toFort() {
    leaveWorld(jungle); leaveWorld(zoo);
    tribeLite(false);
    fort.group.add(combat.group, tanks.group, baby.group);
    combat.setWorld(fort);
    ctx.setWorld(fort);
    FX("setGround", fort.heightAt, null);
    place = "fort";
  }
  function groundWater(x, z) { const w = jungle.waterAt(x, z); return w > -1e6 ? w : null; }
  function toJungle(time) {
    leaveWorld(fort); leaveWorld(zoo);
    jungle.reset();
    jungle.group.add(tribe.group, friend.group, baby.group);
    tribe.setWorld(jungle); friend.setWorld(jungle);
    jungle.setTime(time, 0);
    ctx.setWorld(jungle);
    jungle.setTime(time, 0);
    FX("setGround", jungle.heightAt, groundWater);
    if (jungle.setZone) jungle.setZone("camp", true);
    tribeLite(true);
    place = "jungle";
  }
  function toZoo() {
    leaveWorld(fort); leaveWorld(jungle);
    zoo.reset();
    zoo.group.add(friend.group, combat.group);
    friend.setWorld(zoo); combat.setWorld(zoo);
    ctx.setWorld(zoo);
    FX("setGround", zoo.heightAt, (x, z) => { const w = zoo.waterAt(x, z); return w > -1e6 ? w : null; });
    place = "zoo";
  }
  function camp(mood) {
    if (tribe.village) { tribe.village.populate(J.spots.slice(0, 10)); tribe.village.setMood(mood || "calm", 0); }
    for (const k in mem) mem[k].visible = false;
  }

  // Everything back to nothing, behind black. Every starter begins here.
  function hardStop() {
    gen++;
    cinema.reset();
    cinema.fade("black", 0);
    cinema.tint(null);
    ctx.clearTimers();
    ctx.setTimeScale(1, 0);
    ui.clearSpeech();
    ui.showHud(false);
    ui.setObjective(null); objKey = "";
    ui.setAction(null); actName = null; actKind = "";
    ui.boss.hide(); ui.setQuests(null); ui.setPing(null); ui.setSeen(null); ui.setTricks(null);
    ctx.setSpeaker(null);
    clearGoal(); setHints(null); stopBeds();
    A("siren", false, "base"); A("searchlightHum", 0); A("jungleAmbience", false); A("lullaby", false); A("sadTheme", false); A("snore", false);
    A("stopAmbience"); A("screamCharge", 0); A("muffle", 0, 0.1); A("warnBeep", false);
    if (ctx.vehicle && ctx.vehicle.active) ctx.vehicle.exit();
    ab.cancel();
    ab.potion.disable(); ab.scream.disable(); ab.shoot.disable();
    ab.scream.onStart = ab.scream.onCharge = ab.scream.onRelease = ab.scream.onFizzle = ab.scream.onCancel = null;
    ab.shoot.onFire = null; ab.shoot.onEmpty = null;
    ab.targets = null;
    ab.buttons({});
    health.disable(); health.shield = false; health.onHurt = null; health.onDeath = null;
    checkpoint.clear();
    gear.clear();
    combat.reset(); combat.onEvent = null; combat.frozen = false;
    combat.maxShooters = 2; combat.aimScale = 1; combat.damageScale = 1; combat.viewScale = 1; combat.bulletDamage = 34; combat.seenRate = 1; combat.bodyTTL = 12;
    tanks.reset(); tanks.onEvent = null;
    baby.reset(); baby.scene = null;
    tribe.reset();
    friend.reset(); friend.onEvent = null;
    platypus.reset();
    platypus.group.visible = true;
    if (platypus.pose) platypus.pose(null);
    if (platypus.setCarry) platypus.setCarry(false);
    if (platypus.sleep) platypus.sleep(false);
    player.scripted = false; player.hidden = false; player.enabled = false; player.carrying = false;
    player.maxSpeed = 3; player.lock = 0; player.face = null; player.canJump = true; player.canDive = true;
    player.kx = player.kz = 0; player.invuln = 0;
    player.stop();
    cam.wantDist = 3.7; cam.pitch = 0.42;
    carrying = ""; sneakOn = false; stingCd = slapCd = 0; musI = 0; musT = 0;
    stopped = 0; tankDown[0] = tankDown[1] = tankDown[2] = false; roomAwake = false; shhT = 0; shhHold = 0; shhWarn = false; gigT = 8;
    lightCd = 0; lightHeld[0] = lightHeld[1] = lightHeld[2] = lightHeld[3] = 0; gotCharge = false; chargeSet = false; berthaOut = false; homeGiven = false; gapCrawl = false;
    alarmOn = false; alertHint = false; doorHint = 0; bearDropped = null; yardOut = false;
    shhButton(false); restoreCrystal();
    ui.setCooldown("sting", 0); ui.setCooldown("slap", 0); ui.setCharge(null);
    stage = "";
  }

  // =====================================================================================================
  // the kit
  // =====================================================================================================
  function applyAssist() {
    const t = checkpoint.tries || 0;
    combat.aimScale = t >= 6 ? 1.35 : t >= 3 ? 1.12 : 0.9;
    combat.damageScale = t >= 6 ? 0.5 : t >= 3 ? 0.75 : 1;
    combat.viewScale = t >= 6 ? 0.7 : t >= 3 ? 0.85 : 1;
    tanks.assist = t >= 6 ? 2 : t >= 3 ? 1 : 0;
  }
  function kit(noLoud) {
    gear.clear();
    gear.wear("body", "suit", { armor: 0.25 });
    health.enable({ max: 6, hearts: true, regen: 0.2, regenDelay: 6, label: "Health" });
    health.onDeath = () => false;
    ab.buttons({ sting: true, slap: true, down: "Sneak" });
    if (noLoud) {
      // the scream button stays, quiet: "Shh!" (STORYBOARD 16-S1: a scream would scare the baby)
      ab.shoot.disable(); ab.shoot.onFire = null; ab.targets = null;
      ab.scream.onStart = ab.scream.onCharge = ab.scream.onCancel = ab.scream.onFizzle = null;
      ab.scream.enable({ chargeTime: 0.2, minCharge: 0.05, cooldown: 0.8, tap: true, label: "Shh!" });
      ab.scream.onRelease = () => { hint("Shh! A scream would scare the baby.", 2); };
      shhButton(true);
    } else {
      shhButton(false);
      ab.scream.enable({ chargeTime: 0.8, minCharge: 0.2, cooldown: 2.2, tap: true }); // owner: one tap = a full scream
      ab.scream.onStart = () => { if (platypus.screamCharge) platypus.screamCharge(0.02); };
      ab.scream.onCharge = (f) => { if (platypus.screamCharge) platypus.screamCharge(f); A("screamCharge", f); };
      ab.scream.onCancel = ab.scream.onFizzle = () => { if (platypus.screamCharge) platypus.screamCharge(0); A("screamCharge", 0); };
      ab.scream.onRelease = onScream;
      gear.wear("weapon", "blaster");
      ab.shoot.enable({ ammo: 24, rate: 4, range: 20, muzzle: platypus.muzzle || null, targets: aimList });
      ab.shoot.onFire = onFire;
      ab.shoot.onEmpty = () => {
        A("emptyClick");
        hint(step === "yard" || step === "bertha" || step === "escape" ? "Out of ammo! Grab an ammo crate (E), or just RUN for the marker!" : "Out of ammo! Find an ammo crate (E).", 2.6);
      };
      ab.targets = aimList;
    }
  }
  function restore() { fortSetup(stage, true); return true; }
  function cp(id, x, z, yaw, label) { checkpoint.set(id, { x, z, yaw, label: label || "Checkpoint", silent: false, restore }); }

  // =====================================================================================================
  // fortSetup: the exact state of a fort stage (respawn = from the checkpoint; keep = do not move the player)
  // =====================================================================================================
  function fortSetup(name, respawn, keep) {
    gen++;
    if (FORT.indexOf(name) < 0) return;
    if (ctx.world !== fort) keep = false;
    stage = name; step = name;
    if (ctx.world !== fort) toFort();
    const px = player.x, pz = player.z, pyaw = player.yaw;
    clearGoal(); setAct(null); ui.boss.hide();
    if (!respawn && !keep) fort.reset();
    fort.setNight(NIGHT[name] || 0.5, keep ? 3 : 0);
    // the doors and gates of this stage
    fort.l16Bar.on = name === "motorpool";
    fort.l16Hq.on = name === "yard" || name === "bertha";
    const after = FORT.indexOf(name);
    if (after >= FORT.indexOf("yard") && name !== "babyEscape") fort.farDoor.open(true); else if (!keep) { fort.farDoor.k = 0; fort.farDoor.open(false); }
    if (name === "escape") fort.innerGate.open(1); else if (!keep) { fort.innerGate.open(0); fort.innerGate.k = 0; }
    // the alarm rings from the yard on; once it rings it keeps ringing (HQ, the baby) until you are out
    alarmOn = name === "yard" || name === "bertha" || name === "escape" || (!!keep && alarmOn && (name === "hq" || name === "babyEscape"));
    fort.alarm(alarmOn); A("siren", alarmOn, "base");
    for (let i = 0; i < 4; i++) { const L = fort.searchlights[i]; L.on = (i < 2 && (name === "fence" || name === "approach" || name === "babyEscape" || name === "escape")) || (i >= 2 && alarmOn); L.track(null); }
    if (name === "babyEscape") fort.searchlights[1].on = false;
    // the kit and the fight
    kit(name === "babyEscape");
    // the people and the tanks: a fresh stage starts from its own designed state; the natural flow keeps everyone
    // who is already there (the chasers keep chasing, the stopped tanks stay stopped) and only adds the new ones
    if (!keep) { combat.reset(); tanks.reset(); }
    combat.onEvent = onCombat;
    combat.maxShooters = 3; combat.bulletDamage = 1; combat.bodyTTL = 14; combat.seenRate = 1;
    tanks.onEvent = onTank; applyAssist();
    sneakOn = false; if (platypus.pose) platypus.pose(null);
    roomAwake = keep ? roomAwake : false;
    if (!keep) for (const s of fort.sleepers) s.awake = false;
    lightCd = 0; alertHint = false; doorHint = 0;
    // the bear (on the shelf, or on your back) and the baby (in its basket, or in the sling)
    placeBabyStuff(name);
    ui.setSeen(name === "fence" || name === "barracks" || name === "babyEscape" || name === "approach" ? 0 : null);
    A("jungleAmbience", true, "night");
    const B = P.barracks, H = P.hq;
    switch (name) {
      case "approach":
        player.teleport(P.overlook.x, P.overlook.z, 0.25);
        spawnFence(); spawnMotor(true);         // the overlook sees the whole lower base: patrols, searchlights, TANKS
        if (!respawn) cp("approach", P.overlook.x, P.overlook.z, 0.25, "The overlook");
        objective("fence", "Sneak in through the fence", "Shift: sneak");
        setGoal(P.gapOut.x, P.gapOut.y + 0.4, P.gapOut.z);
        setHints("Follow the marker down to the torn bit of fence.", "Walk down the hill to the glowing marker by the fence.");
        mus("stealth", { intensity: 0.2 });
        break;
      case "fence":
        if (!keep) { player.teleport(P.gapOut.x + 0.4, P.gapOut.z - 3.2, 0); spawnFence(); spawnMotor(true); }
        if (!respawn) cp("fence", P.gapOut.x + 0.4, P.gapOut.z - 3.2, 0, "The fence");
        objective("fence", "Sneak in through the fence", "Shift: sneak · E: crawl through");
        setGoal(P.gapOut.x, P.gapOut.y + 0.4, P.gapOut.z);
        setHints("Stay out of the light.", "Hold Shift (Sneak) to be quiet.");
        mus("stealth", { intensity: 0.3 });
        break;
      case "motorpool":
        if (!keep) player.teleport(-10, 19.5, 0.3);
        if (keep && tanks.list[0].used) { for (let i = 0; i < 2; i++) tanks.list[i].calm = false; }   // the guns come on
        else spawnMotor(false);
        if (!respawn) cp("motorpool", -10, 19.5, 0.3, "The motor pool");
        objective("tanks" + stopped, "Stop the tanks " + stopped + "/2", "behind it: E climb · L slap x3 · R scream");
        setHints("Get BEHIND the tank and climb on (E).", "Slap the hatch 3 times, then SCREAM into it!");
        mus("army", { intensity: 0.6, at: "now" }); M("setPhase", 0);
        break;
      case "barracks":
        if (!keep) { player.teleport(B.door.x, B.door.z, 0); deadTanks(); }
        if (!respawn) cp("barracks", B.door.x, B.door.z, 0, "The barracks");
        objective("barracks", "Sneak through the barracks", "Shift: sneak · don't wake them");
        setGoal(B.farDoor.x, 1.2, B.farDoor.z);
        setHints("Hold Shift (Sneak) and tiptoe past the beds.", "Sneak slowly down the middle to the far door.");
        bed(A("snore", true));
        mus("stealth", { intensity: 0.15 });
        break;
      case "yard":
        if (!keep) player.teleport(B.out.x, B.out.z, 0);
        else retire(6);                          // the far-off fence patrols (out of sight behind two walls) go off shift
        spawnYard();
        yardOut = fort.inBarracks(player.x, player.z);   // inverted on purpose: the first frame places the marker
        if (!respawn) cp("yard", B.out.x, B.out.z, 0, "The yard");
        objective("yard", "Get across the yard to HQ", "F: blaster · R: scream · L / J");
        setGoal(H.door.x, 1.3, H.door.z);
        setHints("Run from sandbags to sandbags. Shoot with F.", "HQ is the big building at the far end. Follow the marker.");
        mus("army", { intensity: 0.8, at: "now" }); M("setPhase", 0);
        break;
      case "bertha":
        if (!keep) { player.teleport(BSPOT.x, BSPOT.z, BSPOT.yaw); deadTanks(); }
        spawnYard(true);
        releaseBertha();
        mus("army", { intensity: 1, at: "now" }); M("setPhase", 2);
        break;
      case "hq":
        if (!keep) player.teleport(H.door.x, H.door.z, 0);
        spawnHq();
        if (!respawn) cp("hq", H.door.x, H.door.z, 0, "Headquarters");
        objective("bear", "Take the toy bear (E)", "upstairs · the office");
        setGoal(H.bearAt.x + 0.5, H.bearAt.y + 1.5, H.bearAt.z);
        setHints("Up the stairs, along the corridor, into the office.", "The bear is on the shelf in the office upstairs.");
        mus("stealth", { intensity: 0.45 });
        break;
      case "escape":
        if (!keep) player.teleport(ESPOT.x, ESPOT.z, ESPOT.yaw);
        if (keep) retire(14);                    // room for the escape squads (24 people in all, bodies included)
        spawnEscape(keep);
        if (!respawn) cp("escape", ESPOT.x, ESPOT.z, ESPOT.yaw, "The office");
        objective("escape", "Get the bear out! Run to the gate", "the gate charge: E take · E set");
        setGoal(P.gate.x, 1.3, P.gate.z);
        setHints("Out of HQ, across the yard, through the big gate in the wall, to the main gate.", "Grab the gate charge by the gate hut (E) and set it on the gate (E). Or crawl out through the gap.");
        mus("army", { intensity: 1, at: "now" }); M("setPhase", 1);
        break;
      case "babyEscape":
        if (!keep) { player.teleport(B.door.x, 60.6, PI); spawnBabyEscape(); }
        else for (const t of tanks.list) if (t.used && t.alive) t.calm = true;   // the crews are out looking for a bear thief
        if (!respawn) cp("babyEscape", B.door.x, 60.6, PI, "The baby");
        objective("babyHome", "Take the baby home", "Shh… (hold E) · Shift: sneak");
        setGoal(P.gapIn.x, 0.8, P.gapIn.z);
        setHints("Back the way you came: out of the barracks, past the tanks, to the gap in the fence.", "When the \"!\" shows, hold E to rock the baby quiet.");
        mus("stealth", { intensity: 0.25 });
        gigT = 9;
        break;
    }
    if (keep) { player.x = px; player.z = pz; player.yaw = pyaw; }
    if (respawn) killHint();
    else { try { ctx.saveSpot(name); } catch (e) { /* no spot */ } }
  }
  function killHint() {
    if ((checkpoint.tries || 0) < 3) return;
    const t = stage === "fence" ? "Wait in the tall grass until the light has passed." : stage === "motorpool" ? "Come at the tank from BEHIND. Press Space when it rocks." :
      stage === "barracks" ? "Hold Shift the whole way. Slowly!" : stage === "yard" ? "Hide behind sandbags. Their aim is slower now." : stage === "bertha" ? "Big Bertha turns slowly: run round her back and climb on." :
        stage === "hq" ? "Knock the officers out from behind: J." : stage === "babyEscape" ? "When the \"!\" shows, stop and hold E." : "Keep moving!";
    later(1.4, () => hint(t, 5));
  }
  function jump(name) {
    hardStop();
    toFort();
    fortSetup(name, false);
    ui.showHud(true);
    player.enabled = true;
    cinema.fade("clear", 0.8);
  }
  function placeBabyStuff(name) {
    const B = P.barracks;
    baby.reset();
    fort.group.add(baby.group);
    baby.basket.group.visible = true;
    baby.basket.group.position.set(B.basket.x, B.basket.y, B.basket.z); baby.basket.group.rotation.set(0, -PI / 2, 0);
    // the bear: on its shelf, or on your back
    if (carrying === "bear" || (name === "escape" && !bearDropped)) { carrying = "bear"; baby.bear.carry(true); }
    else if (bearDropped) { fort.group.add(baby.bear.group); baby.bear.group.position.set(bearDropped.x, 0.08, bearDropped.z); baby.bear.group.rotation.set(0, -PI / 2, 0); baby.bear.group.scale.setScalar(1.1); }
    else { fort.group.add(baby.bear.group); const S = P.hq.shelf; baby.bear.group.position.set(S.x, S.y, S.z); baby.bear.group.rotation.set(0, -PI / 2, 0); baby.bear.group.scale.setScalar(1.2); }
    if (name === "babyEscape") { carrying = "baby"; baby.infant.carry(true); baby.infant.pose("giggle"); }
    else { fort.group.add(baby.infant.group); baby.infant.group.position.set(B.basket.x - 0.02, 0.14, B.basket.z); baby.infant.group.rotation.set(0, PI, 0); baby.infant.pose(roomAwake ? "sleep" : "lie"); }
  }

  // ---- spawns
  function sp(kind, x, z, o) { try { return combat.spawn(kind, x, z, o); } catch (e) { return null; } }
  const R = (n) => fort.routes[n];
  function spawnFence() {
    sp("soldier", -26, 6, { yaw: PI / 2, route: R("fenceA"), loop: true, hp: 120, squad: 1 });
    sp("soldier", 2, 4, { yaw: 0, route: R("fenceB"), loop: true, hp: 120, squad: 1 });
    sp("soldier", -30, 18, { yaw: PI / 2, route: R("fenceC"), loop: true, hp: 120, squad: 1 });
    sp("soldier", 8, 12, { yaw: -PI / 2, route: R("fenceD"), loop: true, hp: 120, squad: 1 });
  }
  // the bertha checkpoint / hook spot: in the open yard, clear of the flag pole, facing her shed
  const BSPOT = { x: 2, z: 76.6, yaw: 1.85 };
  // the escape checkpoint / hook spot: in the office, clear of the desk (the camera must not film it), facing the door
  const ESPOT = { x: 13.4, z: 90.4, yaw: -0.35 };
  function deadTanks() { for (let i = 0; i < 2; i++) { const t = tanks.spawn(i, i ? 6 : -16, i ? 44 : 30, { yaw: i ? -1.2 : 0.8, mode: "guard" }); tanks.kill(t, true); tankDown[i] = true; } }
  // fewer people on shift: the calm ones farthest away (and out of sight) go first, oldest spawn first
  function retire(max) {
    const l = combat.enemies;
    let i = 0;
    while (i < l.length && combat.alive > max) {
      const e = l[i], n = l.length;
      if (!e.alive || e.aware || dist2(e.x, e.z, player.x, player.z) < 28) { i++; continue; }
      try { e.remove(); } catch (err) { /* gone */ }
      if (l.length === n) i++;   // remove() splices it out of the list
    }
  }
  function spawnMotor(calm) {
    const a = tanks.spawn(0, -20, 26, { yaw: PI / 2, route: R("tankA"), mode: "patrol", calm });
    const b = tanks.spawn(1, 4, 46, { yaw: PI / 2, route: R("tankB"), mode: "patrol", calm });
    if (tankDown[0]) tanks.kill(a, true);
    if (tankDown[1]) tanks.kill(b, true);
    stopped = (tankDown[0] ? 1 : 0) + (tankDown[1] ? 1 : 0);
    sp("soldier", -18, 24, { route: R("motorA"), loop: true, hp: 120, squad: 2 });
    sp("soldier", 0, 40, { route: R("motorB"), loop: true, hp: 120, squad: 2 });
    sp("soldier", -14, 48, { route: R("motorC"), loop: true, hp: 120, squad: 2 });
    sp("soldier", -2, 32, { route: R("patrolMotor"), loop: true, hp: 120, squad: 2 });
  }
  function spawnYard(fewer) {
    const W = fewer ? [[-26, 72], [-24, 82], [26, 80], [24, 88]] : [[-30, 68], [-30, 74], [-28, 80], [-26, 86], [28, 66], [30, 80], [28, 86], [22, 90]];
    W.forEach((p, i) => sp("soldier", p[0], p[1], { yaw: p[0] < 0 ? PI / 2 : -PI / 2, alert: true, hp: 120, squad: 3 + (i & 1) }));
    if (!fewer) sp("officer", 0, 92, { yaw: PI, alert: true, hp: 120, squad: 3 });
    for (const a of fort.ammo) a.reset();
  }
  function spawnHq() {
    sp("officer", 10, 94, { yaw: PI / 2, route: R("hqHall"), loop: true, hp: 120, squad: 5 });
    sp("officer", 14, 94.6, { yaw: -PI / 2, post: true, hp: 120, squad: 5 });
  }
  function spawnEscape(keep) {
    [[-6, 70], [14, 66]].forEach((p) => sp("soldier", p[0], p[1], { alert: true, hp: 120, squad: 6 }));
    // the alarm woke the barracks (STORYBOARD 16 beat 8): the sleepers are up and out of the far door
    if (!roomAwake) {
      roomAwake = true; A("snore", false);
      for (const s of fort.sleepers) fort.wake(s.i);
      const O = P.barracks.out;
      [[0, 0.4], [-1.4, 1.4], [1.4, 1.8]].forEach((q) => sp("soldier", O.x + q[0], O.z + q[1], { yaw: PI / 4, alert: true, hp: 120, squad: 9 }));
    }
    sp("soldier", 16, 24, { alert: false, hp: 120, squad: 7, post: true, yaw: PI });
    tanks.spawn(3, 12, 16, { yaw: PI, route: R("escapeTank"), mode: "patrol" });
    if (!keep) deadTanks();
    fort.charge.home(); gotCharge = false; chargeSet = false;
  }
  function spawnBabyEscape() {
    deadTanks();
    sp("soldier", -14, 46, { route: R("patrolMotor"), loop: true, hp: 120, squad: 8 });
    sp("soldier", -24, 8, { route: R("patrolGap"), loop: true, hp: 120, squad: 8 });
  }
  function releaseBertha() {
    berthaOut = true;
    const B = P.bertha;
    tanks.spawn(2, B.x - 2, B.z, { yaw: -PI / 2, route: R("bertha"), mode: "hunt", heavy: true });
    stage = "bertha"; step = "bertha";
    fort.l16Hq.on = true;
    objective("bertha", "Stop Big Bertha", "behind her: E climb · L slap x3 · R scream");
    setHints("Get BEHIND Big Bertha and climb on (E).", "Slap the hatch 3 times, then SCREAM into it!");
    ui.boss.show("BIG BERTHA");
    ui.boss.set(1);
    if (checkpoint.id !== "bertha") cp("bertha", BSPOT.x, BSPOT.z, BSPOT.yaw, "Big Bertha");
    try { ctx.saveSpot("bertha"); } catch (e) { /* no spot */ }
  }

  // =====================================================================================================
  // the story beats
  // =====================================================================================================
  function start() {
    const g = gen;
    cinema.titleCard({ kicker: "LEVEL 16", title: meta.title }, () => { if (g === gen) startCamp(); });
  }
  function startCamp(quick) {
    hardStop();
    step = "camp";
    toJungle("dusk");
    camp("calm");
    A("jungleAmbience", true, "dusk");
    const C = J.creekPool, Ca = J.camp;
    friend.visible = true; friend.place(C.x - 1.6, C.z - 0.6, -2.2); friend.do("sit", { at: { x: C.x - 1.6, z: C.z - 0.6, yaw: -2.2 } });
    for (const k of ["tika", "nib", "burra"]) mem[k].visible = true;
    mem.tika.place(C.x - 3.2, C.z - 2.2, 0.9); mem.tika.do("still");
    mem.nib.place(C.x - 4.2, C.z - 0.4, 1.4); mem.nib.do("still");
    mem.burra.place(Ca.x + 2, Ca.z + 1.5, 1.6); mem.burra.do("still");
    player.teleport(C.x - 4.4, C.z - 2.6, 0.9);
    ui.showHud(false);
    mus("woods", { intensity: 0.2 });
    try { ctx.saveSpot("camp"); } catch (e) { /* fine */ }
    const g = gen, y = gy(C.x, C.z);
    if (quick) { campPlay(); return; }
    cinema.play([
      { card: { kicker: "", title: "Pip hasn't slept since the Far Lands. She just stares at the portal.", hold: 2.6, sound: false } },
      { fade: "clear", dur: 1.4 },
      { shot: { pos: [C.x - 4.5, y + 1.6, C.z - 4], look: [C.x - 1.6, y + 0.3, C.z - 0.6], fov: F(42), to: { pos: [C.x - 3.6, y + 1.2, C.z - 3] }, dur: 7, ease: "inOut" }, hold: false },
      { call: () => { friend.emote("sad"); } },
      { caption: "[She needs something to hold. Something soft.]", who: "Tika", dur: 3.4 },
      { call: () => mem.nib.emote("happy") },
      { caption: "[The soldiers' base has a BEAR. A soft one! I saw it on a shelf, last time.]", who: "Nib", dur: 4.4 },
      { shot: { pos: [Ca.x - 0.5, gy(Ca.x, Ca.z) + 1.5, Ca.z + 4.2], look: [Ca.x + 2, gy(Ca.x, Ca.z) + 0.8, Ca.z + 1.5], fov: F(40), dur: 0 }, hold: false },
      { call: () => mem.burra.emote("call") },
      { caption: "[Go to the base. Bring Pip the bear. Only the bear. Nothing else. In and out.]", who: "Burra", dur: 4.8 },
    ], { skippable: true, onDone: () => { if (g === gen) campPlay(); } });
  }
  function campPlay() {
    step = "camp";
    player.enabled = true; ui.showHud(true);
    cinema.fade("clear", 0.6);
    objective("camp", "Go to the military base", "follow the marker");
    const T = J.campGate;
    setGoal(T.x, gy(T.x, T.z) + 0.6, T.z);
    setHints("The base is past the edge of the camp. Follow the marker.", "Walk to the glowing marker at the camp's edge.");
  }
  function updateCamp() {
    const T = J.campGate;
    if (player.enabled && nearP(T, 2.6)) { player.enabled = false; clearGoal(); ui.objectiveDone(); later(0.2, startApproach); }
  }
  function startApproach(story) {
    hardStop();
    toFort();
    fortSetup("approach", false);
    if (story === false) { ui.showHud(true); player.enabled = true; cinema.fade("clear", 0.8); return; }
    const C = P.camOverlook, g = gen;
    cinema.play([
      { fade: "clear", dur: 1.0 },
      { shot: { pos: [C.pos.x, C.pos.y, C.pos.z], look: [C.look.x - 8, C.look.y, C.look.z - 26], fov: F(50), to: { look: [C.look.x, C.look.y, C.look.z] }, dur: 8, ease: "inOut" }, hold: false },
      { caption: "Searchlights. Soldiers. Tanks.", dur: 3.2, narr: true },
      { shot: { pos: [C.pos.x + 2, C.pos.y + 1, C.pos.z + 4], look: [11.9, 5, 86], fov: F(28), to: { fov: F(22) }, dur: 5, ease: "inOut" }, hold: false },
      { caption: "[The bear is up there.]", dur: 3.2, narr: true },
      { wait: 1.2 },
    ], { skippable: true, onDone: () => { if (g === gen) approachPlay(); } });
  }
  function approachPlay() { ui.showHud(true); player.enabled = true; cinema.fade("clear", 0.5); }
  function reachFence() {
    if (step !== "approach") return;
    progressed();
    fortSetup("fence", false, true);
  }
  function crawl() {
    if (gapCrawl) return;
    gapCrawl = true;
    setAct(null);
    if (platypus.pose) platypus.pose("sneak");
    player.walkTo(P.gapIn.x, P.gapIn.z + 0.4, { speed: 1.2, face: 0, then: () => { gapCrawl = false; if (platypus.pose) platypus.pose(null); progressed(); } });
    A("thatchRustle");
  }
  function reachMotor() { if (step !== "fence") return; progressed(); fortSetup("motorpool", false, true); }
  function tanksDone() {
    if (step !== "motorpool") return;
    ui.objectiveDone();
    S("tankDown");
    fort.l16Bar.on = false;
    later(1.5, () => {
      if (step !== "motorpool") return;
      fortSetup("barracks", false, true);
      for (let i = 0; i < 2; i++) { const t = tanks.list[i]; if (t.used && t.alive) tanks.kill(t, true); }
    });
  }
  function openFarDoor() {
    if (step !== "barracks") return;
    setAct(null);
    fort.farDoor.open(true);
    A("armorClank", 0.3);
    ui.objectiveDone();
    later(0.6, () => {
      fortSetup("yard", false, true);
      hint("THE ALARM!", 2);
      cinema.shake(0.02, 0.5);
    });
  }
  function berthaDown() {
    ui.boss.hide();
    ui.objectiveDone();
    S("tankDown");
    ui.call("BIG BERTHA STOPPED!", "", "good");
    fort.l16Hq.on = false;
    later(1.2, () => { if (step === "bertha") { fortSetup("hq", false, true); } });
  }
  function takeBear() {
    if (carrying) return;
    setAct(null); clearGoal(); ui.objectiveDone();
    carrying = "bear";
    baby.bear.group.scale.setScalar(1);
    baby.bear.carry(true);
    S("bearFound");
    A("materialPickup");
    progressed();
    const C = P.camOffice, g = gen;
    player.enabled = false;
    cinema.play([
      { shot: { pos: [C.pos.x, C.pos.y, C.pos.z], look: [player.x, player.y + 0.4, player.z], fov: F(40), dur: 0 }, hold: false },
      { caption: "[It's soft.]", dur: 2.6 },
    ], { skippable: true, onDone: () => { if (g === gen) toEscape(); } });
  }
  function toEscape() { player.enabled = true; fortSetup("escape", false, true); hint("The alarm! Run!", 2.2); }
  function takeCharge() { if (gotCharge) return; gotCharge = true; fort.charge.group.visible = false; A("materialPickup"); hint("Now set it on the gate (E)!", 2.6); setAct(null); }
  function setCharge() {
    if (!gotCharge || chargeSet) return;
    chargeSet = true; setAct(null);
    const c = fort.charge;
    c.group.visible = true; c.group.position.set(P.gate.x, gy(P.gate.x, 0.6) + 0.5, 0.45);
    A("warnBeep", true);
    hint("RUN!", 2);
    const g = gen;
    ctx.after(3, () => {
      if (g !== gen) return;
      A("warnBeep", false);
      c.group.visible = false;
      fort.gate.blow();
      A("explosion", clamp(dist2(player.x, player.z, P.gate.x, 0) / 40, 0, 1));
      cinema.shake(0.05, 0.6);
      combat.blast(P.gate.x, 0.5, 6, 1);
      if (dist2(player.x, player.z, P.gate.x, 0.5) < 3) health.damage(1, { x: P.gate.x, z: 0, kind: "blast", knock: 6 });
      setGoal(P.gateOut.x, 0.8, P.gateOut.z - 6);
    });
  }
  function leaveBase() {
    if (carrying === "bear") startHome();
    else if (carrying === "baby") startRaise();
  }

  // ---- the hidden baby
  function babyCheck() {
    if (carrying === "baby" || cinema.playing) return false;
    if (step !== "barracks" && step !== "yard" && step !== "bertha" && step !== "hq" && step !== "escape") return false;
    const G = P.barracks.gap, d = dist2(player.x, player.z, G.x, G.z);
    if (d > 1.2) return false;
    const facing = Math.abs(wrap(Math.atan2(G.x - player.x, G.z - player.z) - player.yaw)) < 1.05;
    if (!facing) return false;
    setAct(babyLooked ? "Take the baby (E)" : "Look behind the bed (E)", babyLooked ? "takeBaby" : "lookBaby");
    babyPromptSeen = true;
    return true;
  }
  function lookBaby() {
    babyLooked = true;
    setAct(null);
    const C = P.camBaby, g = gen;
    player.enabled = false;
    baby.infant.pose("reach");
    S("babyFound");
    cinema.play([
      { shot: { pos: [C.pos.x, C.pos.y + 0.25, C.pos.z + 0.25], look: [C.look.x - 0.02, C.look.y - 0.05, C.look.z], fov: F(30), to: { pos: [C.pos.x, C.pos.y, C.pos.z], fov: F(26) }, dur: 4, ease: "inOut" }, hold: false },
      { call: () => { baby.infant.giggle(); S("babyGiggle", 0, 0.5); } },
      { wait: 1.8 },
      { call: () => { S("babyCoo", 0); } },
      { wait: 1.6 },
    ], { skippable: true, onDone: () => { if (g === gen) player.enabled = true; } });
  }
  function takeBaby() {
    setAct(null);
    if (carrying === "bear") {
      // only one fits on your back: the bear goes down where the baby was
      baby.bear.carry(false);
      fort.group.add(baby.bear.group);
      const G = P.barracks.gap; bearDropped = { x: G.x - 0.05, z: G.z };
      baby.bear.group.position.set(bearDropped.x, 0.08, bearDropped.z); baby.bear.group.rotation.set(0, -PI / 2, 0); baby.bear.group.scale.setScalar(1.1);
      carrying = "";
      cinema.caption("[Only one fits on your back.]", 2.8);
    }
    carrying = "baby";
    baby.infant.carry(true); baby.infant.pose("giggle");
    S("babyCoo", 0);
    ui.objectiveDone();
    const g = gen;
    later(0.2, () => {
      fortSetup("babyEscape", false, true);
      void g;
    });
  }
  function babyTick(dt) {
    const B = P.barracks.basket;
    if (carrying !== "baby") {
      if (place !== "fort") return;
      const d = dist2(player.x, player.z, B.x, B.z);
      gigT -= dt;
      if (gigT <= 0) { gigT = 6 + Math.random() * 4; if (d < 7) { S("babyGiggle", panOf(B.x, B.z), d); baby.infant.giggle(); } }
      mobileT -= dt;
      if (mobileT <= 0) { mobileT = 5; if (d < 6) S("mobileTinkle", panOf(B.x, B.z), d); }
      // asleep when soldiers are near (the room woke up)
      baby.infant.pose(roomAwake ? "sleep" : baby.infant.poseName === "reach" ? "reach" : "lie");
      return;
    }
    // in the sling: every 12-20 s a giggle; 2 s before, "!" and "Shh... (hold E)"
    if (step !== "babyEscape" || cinema.playing) return;
    gigT -= dt;
    const held = !!(ctx.input && ctx.input.held && ctx.input.held("interact"));
    if (gigT < 2.2) {
      if (!shhWarn) { shhWarn = true; baby.infant.alert(true); }
      setAct("Shh… (hold E)", "shh");
      if (held) {
        shhHold += dt;
        if (shhHold > 0.25 && platypus.pose) platypus.pose("sneak");
        if (shhHold >= 1) { S("shh"); quietBaby(); return; }
      } else shhHold = Math.max(0, shhHold - dt * 2);
      if (gigT <= 0) {
        // the giggle: soldiers within 5 m hear it
        baby.infant.giggle(); S("babyGiggle", 0, 0);
        combat.noise(player.x, player.z, 5, 1);
        quietBaby(true);
      }
    }
  }
  function quietBaby(giggled) {
    gigT = 12 + Math.random() * 8; shhHold = 0; shhWarn = false;
    baby.infant.alert(false);
    if (actKind === "shh") setAct(null);
    if (!giggled) { baby.infant.pose("sleep"); later(2.5, () => baby.infant.pose("giggle")); progressed(); }
    if (platypus.pose) platypus.pose(sneakOn ? "sneak" : null);
  }

  // ---- the barracks wakes up
  function wakeRoom(why) {
    if (roomAwake || (step !== "barracks" && step !== "escape" && step !== "babyEscape")) return;
    roomAwake = true;
    A("guardVoice", "hey", panOf(-8, 52), 0.2);
    A("snore", false);
    let n = 0;
    for (const s of fort.sleepers) {
      if (s.awake) continue;
      fort.wake(s.i);
      const side = s.x < -8 ? 1 : -1;
      if (n++ < 6) sp("soldier", s.x + side * 1.6, s.z, { yaw: side > 0 ? PI / 2 : -PI / 2, alert: true, hp: 120, squad: 9 });
    }
    hint(why === "shot" ? "The shot woke the barracks!" : why === "scream" ? "The scream woke the barracks!" : "You woke the barracks! Sneak next time.", 3);
  }

  // ---- the home ending
  function startHome() {
    hardStop();
    step = "home";
    toJungle("night");
    camp("sleep");
    carrying = "bear";
    baby.bear.carry(true);
    A("jungleAmbience", true, "night");
    bed(A("cricketNight", 0.4)); bed(A("campFire", 0.4));
    const C = J.creekPool;
    friend.visible = true; friend.place(C.x - 1.6, C.z - 0.6, -2.2); friend.do("sit", { at: { x: C.x - 1.6, z: C.z - 0.6, yaw: -2.2 } });
    for (const k of ["tika", "nib", "burra", "moss"]) mem[k].visible = true;
    mem.tika.place(C.x - 4, C.z - 3, 0.9); mem.tika.do("still");
    mem.nib.place(C.x - 5, C.z - 1.2, 1.4); mem.nib.do("still");
    mem.burra.place(C.x - 5.5, C.z - 3.4, 1.2); mem.burra.do("still");
    mem.moss.place(C.x - 3.2, C.z - 4.2, 0.6); mem.moss.do("still");
    const T = J.campGate;
    player.teleport(T.x + 1, T.z + 2, 0.7);
    try { ctx.saveSpot("home"); } catch (e) { /* fine */ }
    mus("lullaby", { intensity: 0.3 });
    ui.showHud(true); player.enabled = true;
    cinema.fade("clear", 1);
    objective("home", "Bring the bear to Pip", "Give the bear (E)");
    setGoal(friend.x, gy(friend.x, friend.z) + 0.9, friend.z, 0xffd0e0);
    setHints("Pip sits by the river. Follow the marker.", "Walk up to Pip and press E.");
  }
  function updateHome() {
    if (homeGiven || cinema.playing) return;
    setAct(nearP(friend, 1.7) ? "Give the bear (E)" : null, "give");
  }
  function giveBear() {
    if (homeGiven) return;
    homeGiven = true;
    setAct(null); clearGoal(); ui.objectiveDone();
    player.enabled = false;
    const g = gen, x = friend.x, z = friend.z, y = gy(x, z);
    const fin = () => { if (g === gen) finishNormal(); };
    cinema.play([
      { call: () => { player.walkTo(x + 0.6, z - 0.9, { speed: 0.6, face: Math.atan2(x - (x + 0.6), z - (z - 0.9)) }); friend.lookAt(player); } },
      { shot: { pos: [x + 2.4, y + 1.0, z - 1.6], look: [x, y + 0.25, z], fov: F(36), to: { pos: [x + 1.6, y + 0.7, z - 1.1] }, dur: 7, ease: "inOut" }, hold: false },
      { wait: 1.4 },
      { call: () => {
        baby.bear.carry(false);
        // snuggled against her side, by her chest, turned in to her (not through the bill): the camera side
        friend.group.add(baby.bear.group); baby.bear.group.position.set(-0.25, 0.03, 0.14); baby.bear.group.rotation.set(0, PI / 2 - 0.45, 0); baby.bear.group.scale.setScalar(0.55);
        carrying = "";
        friend.emote("curious");
      } },
      { caption: "Pip looked at the bear…", dur: 2.6, narr: true },
      { call: () => { friend.emote("happy"); M("motif", "pip", { gain: 0.9 }); FX("hearts", v1.set(x, y + 0.6, z), 5); } },
      { caption: "…and hugged it tight.", dur: 2.6, narr: true },
      { call: () => { for (const k of ["tika", "nib", "moss"]) mem[k].emote("happy"); A("tribeChirp", "happy", 0.4, 0, 1); } },
      { call: () => { friend.do("sleep", { at: { x, z, yaw: -2.2 } }); A("lullaby", true); } },
      { shot: { pos: [x - 1.5, y + 2.2, z - 2.0], look: [x, y + 0.1, z], fov: F(40), to: { pos: [x - 0.6, y + 4.5, z - 0.8] }, dur: 10, ease: "inOut" }, hold: false },
      { call: () => { player.walkTo(x + 0.45, z - 0.35, { speed: 0.4 }); } },
      { wait: 1.6 },
      { call: () => { if (platypus.sleep) platypus.sleep(true); A("snore", "pip"); FX("zzz", v1.set(x, y + 0.5, z)); } },
      { caption: "For the first time since the Far Lands, Pip fell asleep.", dur: 4.2, narr: true },
      { wait: 1.6 },
      { fade: "black", dur: 1.4 },
    ], { skippable: true, release: null, onDone: fin });
  }
  let normalDone = false;
  function finishNormal() {
    if (normalDone) return;
    normalDone = true;
    try { ctx.setEnding("normal"); } catch (e) { /* the default ending then */ }
    win();
  }

  // =====================================================================================================
  // THE SECRET: raise -> wizard -> loss -> teach
  // =====================================================================================================
  function startRaise() {
    hardStop();
    step = "raise";
    try { ctx.saveSpot("raise"); } catch (e) { /* no spot */ }
    toJungle("night");
    camp("calm");
    A("jungleAmbience", true, "night");
    bed(A("campFire", 0.4));
    const Fi = J.fire;
    carrying = "baby";
    baby.infant.carry(true); baby.infant.pose("giggle");
    player.teleport(Fi.x + 1.6, Fi.z + 1.8, PI + 0.6);
    friend.visible = true; friend.place(J.creekPool.x - 1.6, J.creekPool.z - 0.6, -2.2); friend.do("still");
    const ring = [["burra", -1.6, 2.6], ["tika", 2.8, 2.2], ["nib", 3.2, 0.6], ["rok", -1.2, 3.8], ["moss", 0.6, 3.6]];
    for (const r of ring) { const m = mem[r[0]]; m.visible = true; m.place(Fi.x + r[1], Fi.z + r[2], Math.atan2(Fi.x + 1.6 - (Fi.x + r[1]), Fi.z + 1.8 - (Fi.z + r[2]))); m.do("still"); }
    mus("dream", { intensity: 0.4 });
    const g = gen, y = gy(Fi.x, Fi.z);
    const go = chain(startMontage);
    cinema.play([
      { fade: "clear", dur: 1.2 },
      { shot: { pos: [Fi.x - 1.5, y + 2.2, Fi.z - 2.5], look: [Fi.x + 1.6, y + 0.4, Fi.z + 1.8], fov: F(44), to: { pos: [Fi.x - 0.6, y + 1.6, Fi.z - 1.2] }, dur: 8, ease: "inOut" }, hold: false },
      { call: () => { for (const r of ring) mem[r[0]].emote("curious"); A("tribeChirp", "curious", 0.5, 0, 1.1); } },
      { caption: "The tribe had never seen anything like it.", dur: 3.2, narr: true },
      { call: () => { friend.do("goto", { x: Fi.x + 2.4, z: Fi.z + 1.2, yaw: -2.3 }); } },
      { wait: 2.4 },
      { shot: { pos: [Fi.x + 1.0, y + 0.9, Fi.z + 0.2], look: [Fi.x + 2.0, y + 0.35, Fi.z + 1.5], fov: F(34), dur: 0 }, hold: false },
      { call: () => { friend.place(Fi.x + 2.4, Fi.z + 1.2, -2.3); friend.lookAt(player); baby.infant.giggle(); S("babyGiggle", 0, 0); } },
      { wait: 1.2 },
      { call: () => { friend.emote("happy"); } },
      { caption: "Pip came close… and smiled for the first time in days.", dur: 3.6, narr: true },
      { call: () => M("motif", "wobble", { gain: 0.8 }) },
      { wait: 1.2 },
      { fade: "black", dur: 0.8 },
    ], { skippable: true, release: null, onDone: go });
  }
  function startMontage() {
    step = "raise";
    baby.scene = { jungle, tribe, friend, wizard, J };
    baby.montage.start(() => { startWizard(); });
  }
  function startWizard(quick) {
    hardStop();
    step = "wizard";
    place = "field";
    try { ctx.saveSpot("wizard"); } catch (e) { /* no spot */ }
    const g = gen;
    const go = () => {
      if (g !== gen) return;
      baby.wizardSide.start("tutorial", { onLine: () => { progressed(); } }, () => { if (g === gen) later(1.0, startLoss); });
      wizardCam();
      ui.showHud(true);
      cinema.fade("clear", quick ? 0.5 : 1.2);   // quick = a hook or a resume: straight in
      objective("teach", "Teach the new platypus: say each line (E)", "1-4: gestures");
      setHints("Press E to say the next line.", "You are Wizard Wobble now. Press E when \"Say it\" shows.");
      mus("chill", { intensity: 0.3 });
      A("startAmbience");
    };
    // nothing behind the title card (the camp would otherwise still be drawn, and counted, behind the black)
    leaveWorld(jungle); leaveWorld(fort); leaveWorld(zoo);
    if (quick) go(); else cinema.titleCard({ kicker: "", title: "Many years later.", sound: false }, go);
  }
  function wizardCam() {
    const w = wizard.group.position;
    cinema.shot({ pos: [w.x - 0.8, w.y + 2.0, w.z - 1.3], look: [0.3, 0.4, 1.2], fov: F(50), dur: 0 });
  }
  function startLoss() {
    hardStop();
    step = "loss";
    place = "field";
    try { ctx.saveSpot("loss"); } catch (e) { /* no spot */ }
    // part 1: Wobble alone in the dark
    baby.wizardSide.start("lessons", {}, () => {});
    baby.wizardSide.stop();
    const g = gen;
    const fw = baby.wizardSide.world;
    // the dark: just him and the staff
    fw.group.add(wizard.group);
    wizard.group.position.set(0, 0, 0); wizard.group.rotation.set(0, 0, 0); wizard.lookAt(0.6, -3);
    ctx.setWorld(fw);
    ctx.setEnv({ background: 0x050304, fog: [0x050304, 4, 18], hemi: [0x6a5a7a, 0x100808, 0.55], sun: [0xb0a0ff, 0.4], sunDir: [0.2, 0.9, 0.3], far: 40, dark: true }, 0);
    player.hidden = true; player.scripted = true; platypus.group.visible = false;
    player.teleport(0, -6, 0);
    M("stop", 2);
    cinema.play([
      { fade: "clear", dur: 1.6 },
      { shot: { pos: [1.2, 1.7, -3.0], look: [0, 1.6, 0], fov: F(36), to: { pos: [0.8, 1.75, -2.3] }, dur: 9, ease: "inOut" }, hold: false },
      { call: () => { wizard.setTalking(true); } },
      { caption: "[For the platypus to grow strong… Pip must be lost.]", who: "Wizard Wobble", dur: 4.4 },
      { call: () => { wizard.setTalking(false); wizard.gesture("cast"); A("wizardMotif"); } },
      { wait: 1.6 },
      { call: () => { dimCrystal(); FX("sparkle", v1.set(0, 1.9, 0.2), 0x6a5a9a, 2); } },
      { wait: 1.4 },
      { fade: "black", dur: 0.9 },
    ], { skippable: true, release: null, onDone: chain(lossZoo) });
  }
  function dimCrystal() {
    const c = wizard.group.getObjectByName("wizardCrystal");
    if (!c || c.userData.l16mat) return;
    c.userData.l16mat = c.material;
    const m = c.material.clone();
    if (m.emissive) m.emissive.multiplyScalar(0.25);
    if (m.color) m.color.multiplyScalar(0.35);
    m.emissiveIntensity = 0.15;
    c.material = m;
  }
  function restoreCrystal() {
    const c = wizard && wizard.group && wizard.group.getObjectByName("wizardCrystal");
    if (!c || !c.userData.l16mat) return;
    const m = c.material; c.material = c.userData.l16mat; delete c.userData.l16mat;
    try { m.dispose(); } catch (e) { /* fine */ }
  }
  function lossZoo() {
    gen++;
    cinema.fade("black", 0);
    const g = gen;
    if (wizard.group.parent) wizard.group.parent.remove(wizard.group);
    restoreCrystal();
    toZoo();
    zoo.setTime("alarm", 0);
    A("zooAmbience", true, "night");
    const Z = zoo.P;
    player.hidden = true; player.scripted = true; platypus.group.visible = false;
    player.teleport(Z.leapTo.x + 3, Z.leapTo.z + 0.8, PI);
    friend.visible = true; friend.place(Z.leapFrom.x, Z.leapFrom.z, Z.leapFrom.yaw);
    friend.do("still");
    // people running (passive, bloodless)
    combat.reset(); combat.frozen = false;
    const people = [];
    for (let i = 0; i < 3; i++) { const e = sp("handler", Z.hallCorner.x - 2.2 - i * 1.1, Z.hallCorner.z + 0.4 * i, { passive: true, yaw: PI / 2 }); if (e) people.push(e); }
    const lx = Z.leapTo.x, lz = Z.leapTo.z, ly = gy(lx, lz);
    let landed = false, glass = false;
    friend.onEvent = (type, data) => {
      if (type === "leap") { ctx.setTimeScale(0.15, 0.25); }
      else if (type === "glass" && !glass) { glass = true; try { zoo.glass.shatter(data ? data.x : lx, data ? data.y : 1.5); } catch (e) { /* the glass */ } A("glassShatter", true); cinema.shake(0.03, 0.6); ctx.setTimeScale(0.2, 0.8); }
      else if (type === "landed" && !landed) { landed = true; ctx.setTimeScale(1, 1.5); A("alarm", false); A("heartDrop"); cinema.tint("sad", 1); }
    };
    cinema.play([
      { fade: "clear", dur: 0.8 },
      { shot: { pos: [lx + 3.4, ly + 1.5, lz + 1.0], look: [Z.leapFrom.x, ly + 0.8, Z.leapFrom.z], fov: F(50), dur: 0 }, hold: false },
      { call: () => { for (let i = 0; i < people.length; i++) { try { people[i].goto(Z.outside.x + i * 0.6, Z.outside.z, true); } catch (e) { /* fine */ } } A("panic", true); } },
      { wait: 1.6 },
      { call: () => { friend.glassLeap({ from: Z.leapFrom, to: Z.leapTo, apex: 1.6, duration: 1.1 }); } },
      { until: () => landed, max: 7 },
      { call: () => { if (!landed) { landed = true; ctx.setTimeScale(1, 0.5); A("heartDrop"); cinema.tint("sad", 1); } A("panic", false); A("sadTheme", true); M("motif", "pipSad", { gain: 0.8 }); } },
      { shot: { pos: [lx + 1.6, ly + 0.9, lz + 0.9], look: [lx, ly + 0.15, lz], fov: F(34), to: { pos: [lx + 1.1, ly + 0.65, lz + 0.7] }, dur: 8, ease: "inOut" }, hold: false },
      { caption: "Pip lay very still.", dur: 3.6, narr: true },
      { wait: 2.6 },
      { fade: "black", dur: 1.2 },
    ], { skippable: true, release: null, onDone: chain(lossTear) });
  }
  function lossTear() {
    gen++;
    cinema.fade("black", 0);
    const g = gen;
    ctx.setTimeScale(1, 0);
    A("sadTheme", false); A("zooAmbience", false); A("alarm", false); A("panic", false);
    cinema.tint(null);
    friend.onEvent = null; friend.reset(); friend.visible = false;
    combat.reset();
    leaveWorld(zoo);
    const fw = baby.wizardSide.world;
    fw.group.add(wizard.group);
    wizard.group.position.set(0, 0, 0); wizard.group.rotation.set(0, 0, 0); wizard.lookAt(0.6, -3);
    ctx.setWorld(fw);
    ctx.setEnv({ background: 0x050304, fog: [0x050304, 4, 18], hemi: [0x6a5a7a, 0x100808, 0.55], sun: [0xb0a0ff, 0.4], sunDir: [0.2, 0.9, 0.3], far: 40, dark: true }, 0);
    player.teleport(0, -6, 0);
    cinema.play([
      { fade: "clear", dur: 1.4 },
      { shot: { pos: [0.35, 1.68, -0.75], look: [0, 1.6, 0], fov: F(24), to: { pos: [0.3, 1.66, -0.6] }, dur: 6, ease: "inOut" }, hold: false },
      { wait: 1.6 },
      { call: () => { FX("sparkle", v1.set(0.06, 1.55, -0.12), 0xaad8ff, 3); } },
      { wait: 2.4 },
      { fade: "black", dur: 1.2 },
    ], { skippable: true, release: null, onDone: () => { if (g === gen) startTeach(); } });
  }
  function startTeach() {
    hardStop();
    step = "teach";
    place = "field";
    try { ctx.saveSpot("teach"); } catch (e) { /* no spot */ }
    const g = gen;
    baby.wizardSide.start("lessons", {
      onLine: () => progressed(),
      onReady: (i) => {
        // the last line, alone in the dark
        if (i === 3) { const np = baby.newPlatypus; if (np) np.group.visible = false; for (const d of baby.wizardSide.dummies) d.group.visible = false; baby.props.group.visible = false; }
      },
    }, () => { if (g === gen) later(1.6, secretEnd); });
    wizardCam();
    ui.showHud(true);
    cinema.fade("clear", 1.2);
    objective("teach2", "Teach the platypus more: say each line (E)", "1-4: gestures");
    setHints("Press E to say the next line.", "Press E when \"Say it\" shows.");
    mus("dream", { intensity: 0.25 });
  }
  function secretEnd() {
    const np = baby.newPlatypus; if (np) np.group.visible = true;
    for (const d of baby.wizardSide.dummies) d.group.visible = true;
    try { ctx.setEnding("secret", { beat: false, unlock: false, board: false }); } catch (e) { /* recorded by win() */ }
    win();
  }

  // =====================================================================================================
  // fighting
  // =====================================================================================================
  function onScream(p) {
    if (platypus.screamCharge) platypus.screamCharge(0);
    A("screamCharge", 0);
    const dur = (platypus.scream ? platypus.scream(p, true) : 0) || 0.8;
    if (!player.scripted) player.lock = Math.max(player.lock, Math.min(dur, 0.9));
    later(platypus.screamTime || 0.12, () => {
      A("scream", p, true);
      FX("screamWave", player.x, player.y + 0.3, player.z, p);
      cinema.shake(0.03 + 0.04 * p, 0.6);
      const t = tanks.rider;
      if (t && t.hatchHits >= 3) { tanks.screamHatch(t); return; }
      if (place !== "fort") return;
      combat.blast(player.x, player.z, 7, 1);
      // the whole base hears it
      for (const e of combat.enemies) if (e.alive && !e.aware && e.alert) e.alert(player.x, player.z);
      if (fort.inBarracks(player.x, player.z) || dist2(player.x, player.z, -8, 52) < 12) wakeRoom("scream");
    });
  }
  function onFire(o, dx, dz, t, d) {
    if (platypus.fire) platypus.fire();
    A("gunshot", 0, 0, "blaster");
    FX("muzzleFlash", o, dx, dz, 0.8);
    combat.playerShot(o, dx, dz, t, d);
    if (fort.inBarracks(player.x, player.z)) wakeRoom("shot");
  }
  function onStrike(kind, fin, g) {
    if (g !== gen || place !== "fort") return;
    const r = combat.strike(fin ? "finisher" : kind);
    const res = r ? r.result : "miss";
    if (res === "miss") A(kind === "slap" ? "tailSlap" : "sting");
    else if (res === "finish") cinema.shake(0.014, 0.18);
    else if (res === "blocked") A("armorClank", 0.6);
    if (res !== "miss") progressed();
  }
  function attack(kind) {
    if (platypus.acting || health.dead || player.lock > 0) return true;
    if (kind === "sting" ? stingCd > 0 : slapCd > 0) return true;
    // on a tank's deck: the slap hits the hatch
    const rt = tanks.rider;
    if (rt) {
      if (kind !== "slap") { platypus.sting(); A("armorClank", 0.3); stingCd = 0.45; return true; }
      platypus.tailSlap(); slapCd = 0.5;
      later(platypus.slapHitTime || 0.28, () => {
        if (tanks.rider !== rt) return;
        const n = tanks.slapHatch(rt);
        progressed();
        if (n < 3) FX("slapRing", v1.set(player.x, player.y + 0.1, player.z));
        if (n >= 3) hint("The hatch is open! SCREAM into it (R)!", 3);
        else hint("Hatch " + n + "/3", 1.2);
      });
      return true;
    }
    if (!player.grounded) return true;
    const fin = combat.wouldFinish(kind);
    const t = fin ? platypus.finisherHitTime || 0.4 : kind === "slap" ? platypus.slapHitTime || 0.28 : platypus.stingHitTime || 0.2;
    if (fin && platypus.finisher) platypus.finisher(); else if (kind === "slap") platypus.tailSlap(); else platypus.sting();
    player.lock = fin ? 0.55 : kind === "slap" ? 0.45 : 0.25;
    if (kind === "sting") stingCd = 0.45; else slapCd = 0.8;
    const g = gen;
    ctx.after(t, () => onStrike(kind, fin, g));
    return true;
  }
  function onCombat(type, a) {
    if (type === "spotted") {
      if (!alertHint && (step === "fence" || step === "barracks" || step === "babyEscape" || step === "hq")) { alertHint = true; hint("They've seen you! Fight, or run and hide.", 3); }
      if (step === "barracks" || step === "babyEscape") wakeRoom("spotted");
    } else if (type === "down") {
      progressed();
      if (a && a.kind === "officer") ui.call("OFFICER DOWN", "", "good");
    }
  }
  function onTank(type, t) {
    if (type === "climbed") {
      player.scripted = true; player.speed = 0;
      hint("Slap the hatch (L) x3. Press Space when it rocks!", 3.2);
      progressed();
    } else if (type === "tell") {
      ui.hint(ctx.touch ? "HOLD ON! Jump!" : "HOLD ON! Space!", 0.6);
    } else if (type === "thrown") {
      dropOff(t, true);
    } else if (type === "hatch") {
      ui.call("HATCH OPEN!", ctx.touch ? "Scream!" : "R: scream into it", "good");
    } else if (type === "stalled") {
      if (tanks.rider === t) tanks.dismount(t);
      dropOff(t, false);
      if (t.heavy) berthaDown();
      else {
        if (t.i < 2) tankDown[t.i] = true;
        stopped = (tankDown[0] ? 1 : 0) + (tankDown[1] ? 1 : 0);
        if (step === "motorpool") {
          ui.setObjective("Stop the tanks " + stopped + "/2", ""); objKey = "tanks" + stopped;
          ui.call("TANK STOPPED!", stopped + "/2", "good");
          if (stopped >= 2) tanksDone();
        } else ui.call("TANK STOPPED!", "", "good");
      }
    }
  }
  function dropOff(t, thrown) {
    if (!player.scripted || place !== "fort") return;
    player.scripted = false;
    const s = t.heavy ? 1.25 : 1, side = thrown ? 1 : -1;
    const x = t.x + Math.cos(t.yaw) * 2.6 * s * side - Math.sin(t.yaw) * 1.2, z = t.z - Math.sin(t.yaw) * 2.6 * s * side - Math.cos(t.yaw) * 1.2;
    const o = { x, z }; fort.confine(o, 0.35);
    player.teleport(o.x, o.z, player.yaw);
    if (thrown) { hint("It shook you off! Climb back on and press Space when it rocks.", 3); A("bodyFall"); FX("dust", o.x, gy(o.x, o.z), o.z, 0.7); }
  }
  function rideTick() {
    const t = tanks.rider;
    if (!t) { if (player.scripted && place === "fort" && (step === "motorpool" || step === "bertha" || step === "escape")) player.scripted = false; return; }
    tanks.deck(t, deckP);
    player.x = deckP.x; player.z = deckP.z; player.y = deckP.y;
    platypus.group.position.set(deckP.x, deckP.y, deckP.z);
    platypus.group.rotation.set(0, player.yaw, 0);
    if (t.hatchHits >= 3) { player.yaw += clamp(wrap(t.turretYaw + PI - player.yaw), -0.1, 0.1); }
  }

  // =====================================================================================================
  // per frame (fort)
  // =====================================================================================================
  function refreshAim() {
    aimList.length = 0;
    const l = combat.enemies;
    for (let i = 0; i < l.length; i++) { const e = l[i]; if (!e.alive) continue; if (dist2(e.x, e.z, player.x, player.z) < 3 || fort.sight(player.x, player.z, e.x, e.z)) aimList.push(e); }
  }
  function updatePrompt() {
    const px = player.x, pz = player.z;
    if (tanks.rider) { setAct(null); return; }
    if (babyCheck()) return;
    if (step === "motorpool" || step === "bertha" || step === "escape") {
      for (const t of tanks.list) if (t.used && t.alive && tanks.behind(t, px, pz, 3.6)) { setAct("Climb on (E)", "climb"); return; }
    }
    if ((step === "fence" || step === "approach" || step === "babyEscape") && pz < 0 && nearP(P.gapOut, 1.6) && !gapCrawl) { setAct("Crawl through (E)", "crawl"); return; }
    if (step === "barracks" && nearP(P.barracks.farDoor, 1.6)) { setAct("Open the door (E)", "door"); return; }
    if (step === "hq" && !carrying && nearP(P.hq.bearAt, 1.4) && player.y > 2.6) { setAct("Take the toy bear (E)", "bear"); return; }
    if (step === "escape") {
      if (!gotCharge && nearP(fort.charge, 1.6)) { setAct("Take the gate charge (E)", "charge"); return; }
      if (gotCharge && !chargeSet && !fort.gate.blown && pz > 0 && nearP(P.gate, 2.6)) { setAct("Set the charge (E)", "setCharge"); return; }
    }
    if (ab.shoot.on) for (const a of fort.ammo) if (!a.taken && dist2(px, pz, a.x, a.z) < 1.6) { setAct("Take ammo (E)", "ammo"); return; }
    if (actKind !== "shh") setAct(null);
  }
  function doInteract() {
    switch (actKind) {
      case "climb": { const t = tanks.nearest(player.x, player.z, 6, true); if (t && tanks.behind(t, player.x, player.z, 3.8)) { setAct(null); tanks.climb(t); } return; }
      case "crawl": crawl(); return;
      case "door": openFarDoor(); return;
      case "bear": takeBear(); return;
      case "charge": takeCharge(); return;
      case "setCharge": setCharge(); return;
      case "lookBaby": lookBaby(); return;
      case "takeBaby": takeBaby(); return;
      case "ammo": for (const a of fort.ammo) if (!a.taken && dist2(player.x, player.z, a.x, a.z) < 1.8) { a.take(); ab.shoot.add(12); A("materialPickup"); hint("+12 ammo", 1.2); return; } return;
      default: break;
    }
  }
  function musicTick(dt) {
    musT -= dt;
    if (musT > 0) return;
    musT = 0.5;
    const k = Math.min(1, combat.alerted / 3);
    let v = -1;
    if (musState === "stealth") v = 0.2 + 0.7 * k + (combat.alertState === "suspicious" ? 0.12 : 0);
    else if (musState === "army") {
      v = (step === "motorpool" ? 0.6 : 0.8) + 0.2 * k;
      if (step === "yard") M("setPhase", combat.alive > 6 ? 0 : 1);
    }
    if (v >= 0 && Math.abs(v - musI) > 0.07) { musI = v; M("setIntensity", v, 1.2); }
  }
  function updateFort(dt) {
    const px = player.x, pz = player.z;
    // sneaking
    const sn = !!(ctx.input && ctx.input.held && ctx.input.held("down")) && !health.dead && !tanks.rider;
    if (sn !== sneakOn) { sneakOn = sn; if (platypus.pose && !gapCrawl) platypus.pose(sn ? "sneak" : null); }
    if (!gapCrawl) player.maxSpeed = sn ? 1.5 : 3 * (gear.speed || 1);
    if (stingCd > 0) { stingCd = Math.max(0, stingCd - dt); ui.setCooldown("sting", stingCd / 0.45); }
    if (slapCd > 0) { slapCd = Math.max(0, slapCd - dt); ui.setCooldown("slap", slapCd / 0.8); }
    rideTick();
    refreshAim();
    updatePrompt();
    musicTick(dt);
    babyTick(dt);
    // the searchlights: a light that sees you = every soldier within 25 m knows where you are
    if (lightCd > 0) lightCd -= dt;
    let near = 99;
    for (let i = 0; i < 4; i++) {
      const L = fort.searchlights[i];
      if (lightHeld[i] > 0) { lightHeld[i] -= dt; if (lightHeld[i] <= 0) L.track(null); }
      if (!L.on) continue;
      near = Math.min(near, dist2(px, pz, L.x, L.z));
      if (L.inBeam(px, pz) && !fort.hidden(px, pz) && !player.hidden && !cinema.playing) {
        combat.seenRate = 3;
        if (lightCd <= 0 && step !== "yard" && step !== "bertha") {
          lightCd = 3; lightHeld[i] = 3.5; L.track(player);
          A("guardVoice", "hey", panOf(L.lamp.x, L.lamp.z), 0.5);
          for (const e of combat.enemies) if (e.alive && dist2(e.x, e.z, px, pz) < 25 && e.alert) e.alert(px, pz);
          hint("Stay out of the light!", 2);
        }
      }
    }
    if (near > 5) combat.seenRate = 1;
    humT -= dt;
    if (humT <= 0) { humT = 0.3; A("searchlightHum", clamp(1 - (near - 3) / 12, 0, 1)); }
    if (step === "fence" || step === "barracks" || step === "babyEscape" || step === "approach") ui.setSeen(combat.seen, combat.alertState);
    // the barracks: running near a sleeper wakes the room; a clock ticks
    if (fort.inBarracks(px, pz)) {
      clockT -= dt; if (clockT <= 0) { clockT = 1; A("clockTick"); }
      if (!roomAwake && !sn && (player.speed || 0) > 1.9) for (const s of fort.sleepers) if (!s.awake && dist2(px, pz, s.x, s.z) < 4) { wakeRoom("run"); break; }
    }
    // beats
    switch (step) {
      case "approach": if (pz > -9 || nearP(P.gapOut, 7)) reachFence(); break;
      case "fence": if (pz > 21) reachMotor(); else if (pz > 1.2 && objKey === "fence") { objective("fence2", "Sneak across to the motor pool", "Shift: sneak · stay in the dark"); setGoal(-8, 1, 22); progressed(); } break;
      case "motorpool": {
        const t = tanks.nearest(px, pz, 99, true);
        if (t) setGoal(t.x, (t.y || 0) + 3.2, t.z, 0xff9a60); else clearGoal();
        if (fort.l16Bar.on && nearP(P.barracks.door, 2.2)) { doorHint -= dt; if (doorHint <= 0) { doorHint = 4; hint("The door is shut while the tanks are running. Stop the tanks first!", 3); } }
        break;
      }
      case "yard": {
        const inB = fort.inBarracks(px, pz) || (pz < P.barracks.out.z - 0.4 && px > -14.5 && px < -1.5);
        if (inB === yardOut) {
          yardOut = !inB;
          if (inB) { const O = P.barracks.out; setGoal(O.x, 1.2, O.z + 1.2); } else setGoal(P.hq.door.x, 1.3, P.hq.door.z);
        }
        if (!berthaOut && dist2(px, pz, P.hq.door.x, P.hq.door.z) < 9) releaseBertha();
        break;
      }
      case "bertha": { const t = tanks.list[2]; if (t.used && t.alive) { setGoal(t.x, t.y + 3.8, t.z, 0xff9a60); ui.boss.set(1 - t.hatchHits / 4); } break; }
      case "escape": case "babyEscape":
        if (step === "escape" && !gotCharge && objKey === "escape") setGoal(P.gate.x, 1.3, P.gate.z);
        if (step === "babyEscape" && pz < 1.2 && objKey === "babyHome") { objKey = "babyHome2"; setGoal(P.exitGap.x, 0.8, P.exitGap.z); }
        if (step === "escape" && pz < 83 && checkpoint.id === "escape") cp("escape2", 4, 82, PI, "The yard");
        if (step === "escape" && pz < 48 && pz > 20 && checkpoint.id === "escape2") cp("escape3", 13, 46, PI, "The inner gate");
        if (step === "babyEscape" && pz < 38 && checkpoint.id === "babyEscape") cp("babyEscape2", -8, 37, PI, "Out of the barracks");
        if (pz < -4) leaveBase();
        break;
    }
    // never a marker on the baby
    if (goalAt && dist2(goalAt.x, goalAt.z, P.barracks.basket.x, P.barracks.basket.z) < 2.5) goalPtsBaby++;
  }

  function update(dt, time) {
    if (step === "boot" || step === "done") return;
    tickHints(dt);
    baby.update(dt, time);
    if (place === "fort") {
      combat.update(dt, time);
      tanks.update(dt);
      if (!cinema.playing && !checkpoint.respawning && (player.enabled || tanks.rider)) updateFort(dt);
      else rideTick();
      if (audio && audio.setEar) audio.setEar(player.x, player.z, cam.yaw);
      return;
    }
    if (place === "jungle") {
      tribe.update(dt, time); friend.update(dt, time);
      if (step === "camp" && !cinema.playing) updateCamp();
      else if (step === "home") { updateHome(); if (goal && !homeGiven) setGoal(friend.x, gy(friend.x, friend.z) + 0.9, friend.z, 0xffd0e0); }
      return;
    }
    if (place === "zoo") { friend.update(dt, time); combat.update(dt, time); zoo.update && void 0; return; }
    if (place === "field") {
      if (step === "loss") { wizard.update(dt, time); return; }
      const st = baby.wizardSide.state();
      if (st.on && !cinema.playing) setAct(st.ready ? "Say it (E)" : null, "say");
    }
  }
  function onAction(name) {
    if (cinema.playing) return false;
    if (place === "field" && (step === "wizard" || step === "teach")) {
      if (name === "interact") { baby.wizardSide.say(); return true; }
      const gi = ["trick1", "trick2", "trick3", "trick4"].indexOf(name);
      if (gi >= 0) { baby.wizardSide.gesture(["wave", "point", "cast", "cheer"][gi]); return true; }
      return false;
    }
    if (place === "jungle") {
      if (name === "interact" && step === "home" && actKind === "give") { giveBear(); return true; }
      return false;
    }
    if (place !== "fort") return false;
    if (name === "jump" && tanks.rider) { tanks.brace(); return true; }
    if (name === "interact") { doInteract(); return false; }
    if (name === "scream" && carrying === "baby") { hint("Shh! A scream would scare the baby.", 2); return true; }
    if (name === "fire" && carrying === "baby") { hint("Not with the baby on your back!", 2); return true; }
    if (name === "primary") return attack("sting");
    if (name === "tailSlap") return attack("slap");
    return false;
  }

  // =====================================================================================================
  // level interface
  // =====================================================================================================
  function enter() {
    hardStop();
    babyLooked = false; babyPromptSeen = false; babyPromptBad = false; goalPtsBaby = 0; normalDone = false;
    // behind the black cover: one fort frame with soldiers, tanks and the night lights, so the first step
    // into the base does not stall on shader compiles
    if (!fort.l16Warm) {
      fort.l16Warm = true;
      try {
        toFort(); fortSetup("motorpool", true); sp("officer", -8, 22, {}); fort.alarm(true);
        for (const L of fort.searchlights) L.on = true;
        ctx.renderer.compile(ctx.scene, ctx.camera);
        // frames that SEE the base, with the sun's shadow box moved along with them (the overlook, the fence, the
        // motor pool, the yard, HQ): compile() alone draws nothing, and the first draw of every caster in the shadow
        // pass and in view was a 1.5 s stall on the first step out to the overlook
        const cam0 = ctx.camera, p0 = cam0.position.clone(), q0 = cam0.quaternion.clone(), f0 = cam0.fov, far0 = cam0.far;
        let sun = null; ctx.scene.traverse((o) => { if (!sun && o.isDirectionalLight && o.castShadow) sun = o; });
        const sp0 = sun ? sun.position.clone() : null, st0 = sun ? sun.target.position.clone() : null;
        const sd = sun ? sp0.clone().sub(st0) : null;
        const O = P.camOverlook;
        const views = [[O.pos.x, O.pos.y, O.pos.z, O.look.x, O.look.y, O.look.z, P.overlook.x, P.overlook.z, 50],
          [P.gapOut.x - 4, 6, P.gapOut.z - 8, P.gapOut.x + 4, 0, P.gapOut.z + 12, P.gapOut.x, P.gapOut.z + 4, 70],
          [-10, 9, 12, -8, 0, 34, -8, 30, 70], [0, 12, 56, 4, 0, 80, 2, 76, 70], [4, 9, 78, 10, 2, 92, 9, 90, 70], [0, 150, 48, 0, 0, 49, 0, 40, 100]];
        for (const v of views) {
          if (sun) { sun.target.position.set(v[6], 0, v[7]); sun.position.copy(sun.target.position).add(sd); sun.target.updateMatrixWorld(); sun.updateMatrixWorld(); }
          cam0.fov = v[8]; cam0.far = 400;
          cam0.position.set(v[0], v[1], v[2]); cam0.lookAt(v[3], v[4], v[5]); cam0.updateProjectionMatrix(); cam0.updateMatrixWorld(true);
          ctx.renderer.render(ctx.scene, cam0);
        }
        if (sun) { sun.position.copy(sp0); sun.target.position.copy(st0); sun.target.updateMatrixWorld(); sun.updateMatrixWorld(); }
        cam0.position.copy(p0); cam0.quaternion.copy(q0); cam0.fov = f0; cam0.far = far0; cam0.updateProjectionMatrix(); cam0.updateMatrixWorld(true);
      } catch (e) { /* warmed on first sight instead */ }
      hardStop(); fort.reset(); fort.alarm(false); M("stop", 0); musState = "";
    }
    step = "intro";
    toJungle("dusk");
  }
  function exit() {
    hardStop();
    cinema.eye.clear && cinema.eye.clear();
    restoreCrystal();
    friend.reset(); friend.visible = true;
    tribe.reset(); tribeLite(false);
    if (tribe.village && tribe.village.clear) tribe.village.clear();
    baby.reset();
    if (wizard.group.parent) wizard.group.parent.remove(wizard.group);
    for (const o of [combat.group, tanks.group, baby.group]) if (o.parent) o.parent.remove(o);
    try { fort.reset(); } catch (e) { /* nothing to undo */ }
    try { jungle.reset(); } catch (e) { /* nothing to undo */ }
    try { zoo.reset(); } catch (e) { /* nothing to undo */ }
    A("stopAll");
    leaveWorld(fort); leaveWorld(zoo); leaveWorld(jungle);
    FX("setGround", null, null);
    place = ""; step = "boot";
  }
  function win() {
    if (step === "done" || step === "boot") return;
    const secret = ctx.ending === "secret" || (!ctx.ending && SECRET.indexOf(step) >= 0);
    if (!ctx.ending) { try { if (secret) ctx.setEnding("secret", { beat: false, unlock: false, board: false }); else ctx.setEnding("normal"); } catch (e) { /* engine default */ } }
    hardStop();
    step = "done";
    M("stop", 2.5);
    cinema.endCard(secret ? "THE WIZARD WAS THE BABY ALL ALONG." : "PIP SLEPT ALL NIGHT.", { hold: 3, sub: secret ? "SECRET ENDING" : "LEVEL 16 COMPLETE" }, () => ctx.complete());
  }
  function skipTo(name) {
    if (step === "boot" || STEPS.indexOf(name) < 0) return false;
    switch (name) {
      case "camp": startCamp(true); break;
      case "approach": startApproach(false); break;
      case "fence": case "motorpool": case "barracks": case "yard": case "hq": case "escape": jump(name); break;
      case "bertha": jump("bertha"); break;
      case "babyEscape": carrying = ""; jump("babyEscape"); break;
      case "home": startHome(); break;
      case "raise": startRaise(); break;
      case "wizard": startWizard(true); break;
      case "loss": startLoss(); break;
      case "teach": startTeach(); break;
      default: win();
    }
    return true;
  }
  return {
    build, enter, start, update, exit, onAction, skipTo, win, STEPS,
    state() {
      const t0 = tanks ? tanks.list : [];
      return {
        step, stage, place, hp: health.on ? Math.round(health.hp * 10) / 10 : 0, tries: checkpoint.tries || 0, deaths: checkpoint.deaths || 0,
        ending: ctx.ending || "", carrying, action: actName || "", objKey,
        tanks: tanks ? { alive: tanks.alive, stalled: t0.filter((t) => t.used && !t.alive).length, riding: tanks.rider ? tanks.rider.i : -1, hatch: tanks.rider ? tanks.rider.hatchHits : 0, tell: tanks.rider ? Math.round(tanks.rider.tell * 100) / 100 : 0 } : null,
        alert: combat ? combat.alertState : "hidden", alarm: alarmOn, awake: roomAwake, enemies: combat ? combat.alive : 0,
        babyLooked, babyPromptSeen, goalOnBaby: goalPtsBaby, goal: goalAt ? { x: goalAt.x, z: goalAt.z } : null,
        sneak: sneakOn, ammo: ab.shoot.on ? ab.shoot.ammo : 0, charge: gotCharge, gate: fort ? fort.gate.blown : false,
        ws: baby ? baby.wizardSide.state() : null, montage: baby ? baby.montage.shot : -1,
      };
    },
  };
}
