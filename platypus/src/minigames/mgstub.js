// mgstub.js - a stand-in minigame (ENGINE file, MINIGAMES.md A4 "Stubs"): title card, a lit ground, a clear goal and
// a big WIN button (E / the action button on touch). It exists so the whole loop - unlocks, the run timer, the
// board submission, the result card, the armory save - can be tested end to end before the real minigames land.
// Each mgN.js calls it until its builder replaces it. It also doubles as a small example of the engine APIs a
// minigame uses: ctx.mg (setScore, armory, retry), tap mode + ctx.screenToPlane, ui.setWave / setCountdown /
// openShop / showGameOver. Test hooks (skipTo): "play", "tap", "shop", "over", "countdown", "earn", "done".
import { createHints, createGen } from "./mgkit.js";

const BOARD_TEST = { coins: null, smacked: 42, plants: 7 }; // coins: the armory balance at the win

export function createMgStub(ctx, meta) {
  const { THREE, player, ui, cinema, audio } = ctx;
  const n = meta.n, board = meta.board || "time";
  const root = new THREE.Group();
  root.name = "mgstub" + n;
  const hints = createHints(ui, ctx), G = createGen(ctx);
  let world = null, step = "boot", lastTap = null, pending = 0, cd = 0, cdOn = false;
  const hit = { x: 0, y: 0, z: 0 };
  const TINT = [0x9aa66a, 0x8fd6a4, 0x9fe6ef, 0xb9a2f2, 0xf2d38a, 0xf2a49b, 0xf2a49b, 0xf0a0c8, 0x9fd480, 0xf6b8cf][n - 1] || 0xcccccc;

  function build() {
    const ground = new THREE.Mesh(new THREE.CircleGeometry(40, 48).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: TINT, roughness: 0.95, metalness: 0 }));
    ground.receiveShadow = true;
    // a glowing goal post so the screen is never blank
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 2.4, 20),
      new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: TINT, emissiveIntensity: 0.6, roughness: 0.4 }));
    post.position.set(0, 1.2, 4);
    post.castShadow = true;
    const rockGeo = new THREE.DodecahedronGeometry(0.5, 1);
    const rocks = new THREE.InstancedMesh(rockGeo, new THREE.MeshStandardMaterial({ color: 0x8a8478, roughness: 0.9, flatShading: true }), 12);
    rocks.castShadow = rocks.receiveShadow = true;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
    for (let i = 0; i < 12; i++) {
      const a = i * 2.39996, r = 3.5 + (i % 4) * 1.7, k = 0.5 + ((i * 7) % 5) * 0.25;
      e.set(i * 1.3, i * 2.1, i * 0.7);
      m.compose(p.set(Math.sin(a) * r, k * 0.22, Math.cos(a) * r), q.setFromEuler(e), s.set(k, k * 0.7, k));
      rocks.setMatrixAt(i, m);
    }
    root.add(ground, post, rocks);
    world = {
      name: "mgstub" + n, group: root,
      env: { background: 0xeef2fa, fog: [0xeef2fa, 14, 38], far: 70 },
      heightAt() { return 0; },
      colliders: [{ x: 0, z: 4, r: 0.45, on: true }],
      onFootstep(wx, wz, strength, i, wet, pan) { audio.cushionStep(strength * 0.5, pan); },
      onLand(x, z, h, impact) { audio.cushionLand(impact * 0.6); },
    };
  }

  function hardStop() {
    G.bump();
    ctx.setPointerMode(null);
    ui.closeShop();
    ui.setCountdown(null); cdOn = false;
  }

  function enter() {
    step = "intro";
    lastTap = null; pending = 0;
    ctx.setWorld(world);
    player.teleport(0, 0, 0);
  }

  function play() {
    hardStop();
    step = "play";
    ui.showHud(true);
    ui.hideVictory();
    player.enabled = true;
    hints.clear();
    hints.objective("play", "Minigame " + n + " (test): press E to WIN", ctx.touch ? "tap WIN" : "E");
    hints.set("Press E (or tap the WIN button) to win this test minigame.", "The real minigame " + n + " is still being built. Press E to win.");
    ui.setAction("WIN", "E");
    if (board === "coins") { ui.setCoins(ctx.mg.armory.coins + pending); ui.setWave("WAVE 1 / 10"); }
    else if (board === "smacked") ui.setArmy(0, "Smacked");
    else if (board === "plants") ui.setArmy(0, "Plants");
  }

  function start() {
    cinema.titleCard({ kicker: "MINIGAME " + n, title: meta.title }, () => {
      cinema.fade("clear", 1.0);
      play();
    });
  }

  function commit() { if (pending > 0) { ctx.mg.armory.earn(pending, { durable: true }); pending = 0; } }

  function win() {
    if (step === "done" || step === "boot") return;
    hardStop();
    step = "done";
    player.enabled = false;
    ui.setAction(null);
    ui.setObjective(null);
    commit();
    if (ctx.mg.score === null && board !== "time") {
      const v = board === "coins" ? ctx.mg.armory.coins : BOARD_TEST[board];
      ctx.mg.setScore(v);
    }
    ctx.platypus.celebrate();
    audio.victory();
    ui.showComplete({ kicker: "MINIGAME " + n, title: "COMPLETE", sub: meta.title, button: "Continue" }, () => ctx.complete());
  }

  // ---- test hooks ----
  function openShopDemo() {
    hardStop();
    step = "shop";
    commit();
    player.enabled = false;
    const A = ctx.mg.armory;
    const items = () => [
      { id: "pea", name: "Pea Shooter", desc: "The free one", price: 0, icon: "\u{1F52B}", state: "equipped" },
      { id: "foam", name: "Foam Blaster", desc: "Test weapon (bit 1)", price: 30, icon: "\u{1F4A5}", state: A.owns(1) ? "owned" : "buy" },
      { id: "armor", name: "Armor +1", desc: "Test upgrade (slot 0)", price: 20, icon: "\u{1F6E1}", state: A.up(0) >= 9 ? "max" : "buy", tag: "LEVEL " + A.up(0) },
    ];
    ui.openShop({
      title: "SHOP", coins: A.coins, items: items(), readyLabel: "READY! Start wave 2",
      onBuy(id) {
        commit();
        let ok = false;
        if (id === "foam" && !A.owns(1)) ok = A.buy(30, { bit: 1 });
        else if (id === "armor" && A.up(0) < 9) ok = A.buy(20, { slot: 0, lvl: A.up(0) + 1 });
        return { ok, coins: A.coins, items: items() };
      },
      onReady() { A.setRun(n >= 6 && n <= 8 ? n : 6, 1); play(); },
    });
  }
  function gameOver() {
    hardStop();
    step = "over";
    ui.showGameOver({ title: "THE BASE FELL!", sub: "Your coins and weapons are safe.", retry: "Try again" }, (retry) => {
      if (retry) { ctx.mg.retry(); play(); }
    });
  }

  return {
    build, enter, start,
    update(dt) {
      hints.tick(dt);
      if (cdOn) { cd -= dt; ui.setCountdown(Math.max(0, cd), "TIME LEFT", [60, 60, 60]); if (cd <= 0) { cdOn = false; win(); } }
    },
    exit() { hardStop(); step = "boot"; hints.clear(); commit(); },
    onAction(name) { if (name === "interact" && step === "play") { win(); return true; } return false; },
    onTap(sx, sy, pointerType) {
      const ok = ctx.screenToPlane(sx, sy, 0, 1, 0, 0, hit);
      lastTap = { sx, sy, pointerType, ok, x: hit.x, y: hit.y, z: hit.z };
    },
    onPointerMove() {},
    state() { return { step, lastTap, pending, board, countdown: cdOn ? cd : null }; },
    skipTo(name) {
      if (step === "boot") return false;
      if (name === "play") { if (cinema.playing) cinema.skip(); else play(); return true; }
      if (cinema.playing) cinema.skip();
      if (name === "tap") { play(); step = "tap"; ctx.setPointerMode("tap"); hints.objective("tap", "Tap the ground", "tap"); return true; }
      if (name === "shop") { openShopDemo(); return true; }
      if (name === "over") { gameOver(); return true; }
      if (name === "countdown") { play(); cd = 180; cdOn = true; return true; }
      if (name === "earn") { pending += 50; if (board === "coins") ui.setCoins(ctx.mg.armory.coins + pending); return true; }
      if (name === "done") { win(); return true; }
      return false;
    },
    win,
    STEPS: ["intro", "play", "done"],
  };
}
