// src/platform/services/games.js — the published-game catalogue. Spec 14 §5.6–§5.8.
//
// Thin on purpose: the ranking, the top-100 cut and the visit arithmetic all live on the
// server, because they are the same for everybody and a client cannot be trusted with
// them. This file fetches, and reports failures in words a person can read rather than
// throwing raw status codes at the UI.

// A { key: count } map from the wire, keeping only non-negative integers. Anything else
// (an old server's error body, a proxy's HTML) yields null — never a guessed number.
function countMap(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    if (Number.isInteger(v) && v >= 0) out[k] = v;
  }
  return out;
}

// Speed Simulator's TOP 10 SPEEDIEST board (2026-12-07). The relay has no /api/speed route and
// cannot be redeployed right now, so this board rides the shared no-login store that already
// runs the platyfy.com leaderboards (/platyfy-online.js, served from the site root), in its own
// name space "oofsp:" so OofWorld names never collide with PLATYPUS names. Nothing personal is
// sent: the player's OofWorld name, a random device id and the Speed number. Off platyfy (local
// dev, file://) the library is not there and the board falls back to the players in the room.
const SPEED_BOARD = "speed";
function speedName(raw) {
  let n = String(raw || "").replace(/[^A-Za-z0-9 _-]/g, "").trim().slice(0, 16).trim();
  if (n.replace(/[^A-Za-z]/g, "").length < 2 || n.length < 3) n = "";
  return n;
}

// Built-in Place visits on the PRODUCTION relay (2026-12-17). relay.platyfy.com predates
// /api/places/* (spec 14 §5.7.1) and cannot be redeployed, so there every Place's count
// lives on ONE private published-games record per Place, named "oofvis:<slug>" and owned
// by the shared platyfy data-store account that /platyfy-online.js already uses for the
// site's leaderboards (its token is public by design: that file ships it to every
// browser). Private means it is in nobody's Games list and nobody else can open it. The
// count itself is the server's own unique-visit set for that record — the player's OWN
// token is what POST /api/games/:id/visit records, so it is one account = one visit, a
// guest is nobody, and no client can bump a number by hand (ARCHITECTURE §8 item 3).
// Only the read (listing the store's private records) and the one-time creation of a
// missing record use the store token. Anywhere else (a dev relay, tests) the real
// /api/places routes are used and this is never touched.
export const VISIT_RECORD_PREFIX = "oofvis:";
const VISIT_STORE = Object.freeze({
  base: "https://relay.platyfy.com",
  id: "1d7249",
  token: "e38904a80e48e8e4604a1da3db1003c258c1beb130bb149decf1bbef104393a5",
});
const VISIT_SLUG_RE = /^[a-z0-9][a-z0-9-]{0,31}$/;
// Records that are platform storage, not games: never shown in any list (the avatar
// cloud's "oofav:" record is the signed-in player's own private record, so the server
// DOES list it to them).
const STORAGE_NAME_RE = /^(oofav|oofvis):/;
export function isStorageRecord(g) {
  return !!(g && typeof g.name === "string" && STORAGE_NAME_RE.test(g.name));
}

export function createGames(deps = {}) {
  const d = { account: null, onlineLibUrl: null, visitStore: VISIT_STORE, ...deps };

  const account = () => d.account;
  const available = () => !!(account() && account().available());

  // ---- the oofvis: store (production fallback; see VISIT_STORE above) --------------
  let placesRoutesMissing = false; // the relay answered 404 to /api/places/visits
  const visitIds = new Map();      // slug -> the record id visits are recorded on
  const visitedThisSession = new Set(); // `${accountId}:${slug}` — one POST is enough
  function storeActive() {
    const st = d.visitStore;
    if (!st || !st.base || !st.token || !st.id) return false;
    const root = account() && account().base ? account().base() : null;
    return !!root && root.replace(/\/+$/, "") === String(st.base).replace(/\/+$/, "");
  }
  // -> { slug: [{ id, visits, published }] oldest first } ; throws when unreachable
  async function storeRecords() {
    const st = d.visitStore;
    const q = `/api/games?limit=100&q=${encodeURIComponent(VISIT_RECORD_PREFIX)}&token=${encodeURIComponent(st.token)}`;
    const out = await account().call(q, undefined, "GET");
    const by = {};
    for (const g of (out && Array.isArray(out.games) ? out.games : [])) {
      if (!g || g.authorId !== st.id || g.visibility !== "private" || typeof g.name !== "string") continue;
      if (!g.name.startsWith(VISIT_RECORD_PREFIX)) continue;
      const slug = g.name.slice(VISIT_RECORD_PREFIX.length);
      if (!VISIT_SLUG_RE.test(slug) || !Number.isInteger(g.visits) || g.visits < 0) continue;
      (by[slug] = by[slug] || []).push({ id: String(g.id), visits: g.visits, published: Number(g.published) || 0 });
    }
    for (const slug of Object.keys(by)) {
      by[slug].sort((a, b) => a.published - b.published || (a.id < b.id ? -1 : 1));
      visitIds.set(slug, by[slug][0].id);
    }
    return by;
  }
  async function storeVisits(keys) {
    const by = await storeRecords();
    const out = {};
    // The OLDEST record of a slug is the one every client visits; a racing duplicate is
    // deleted by whoever made it, so its few visits are not double-counted here.
    for (const slug of Object.keys(by)) out[slug] = by[slug][0].visits;
    // A Place with no record yet has had no signed-in visitor since counting began: that
    // is a true 0, not a missing number.
    for (const k of Array.isArray(keys) ? keys : []) {
      if (typeof k === "string" && VISIT_SLUG_RE.test(k) && !Object.hasOwn(out, k)) out[k] = 0;
    }
    return out;
  }
  async function storeRecordId(slug) {
    if (visitIds.has(slug)) return visitIds.get(slug);
    const st = d.visitStore;
    let by = await storeRecords();
    if (by[slug]) return by[slug][0].id;
    const made = await account().call("/api/games", {
      token: st.token, name: VISIT_RECORD_PREFIX + slug,
      code: JSON.stringify({ v: 1, oofvis: slug }), visibility: "private",
    });
    const mine = made && made.id ? String(made.id) : null;
    by = await storeRecords();
    const winner = by[slug] && by[slug][0] ? by[slug][0].id : mine;
    if (mine && winner !== mine) {
      // Somebody created the same slug a moment earlier: theirs (the oldest) wins.
      try { await account().call(`/api/games/${encodeURIComponent(mine)}`, { token: st.token }, "DELETE"); } catch { /* harmless */ }
    }
    if (winner) visitIds.set(slug, winner);
    return winner;
  }
  async function storeVisit(slug) {
    const acc = account();
    if (!acc.signedIn()) return { visits: null, counted: false }; // a guest is nobody (§5.7)
    const key = `${acc.id()}:${slug}`;
    if (visitedThisSession.has(key)) return { visits: null, counted: true };
    const id = await storeRecordId(slug);
    if (!id) return null;
    const out = await acc.call(`/api/games/${encodeURIComponent(id)}/visit`, { token: acc.token() });
    if (!out || !Number.isFinite(out.visits)) return null;
    if (out.counted) visitedThisSession.add(key);
    return { visits: out.visits, counted: !!out.counted };
  }

  let speedLib = null;
  function speedOnline() {
    if (!speedLib) {
      speedLib = (async () => {
        if (typeof location === "undefined" || !/^https?:$/.test(location.protocol)) return null;
        // only where the library is served (platyfy.com), or a test that serves it and asks with ?pfolib=1
        if (!d.onlineLibUrl && !/(^|\.)platyfy\.com$/.test(location.hostname) && !/[?&]pfolib=1\b/.test(location.search)) return null;
        const url = d.onlineLibUrl || new URL("/platyfy-online.js", location.origin).href;
        const m = await import(/* @vite-ignore */ url);
        return m && typeof m.createPlatyfyOnline === "function" ? m.createPlatyfyOnline({ prefix: "oofsp:" }) : null;
      })().catch(() => null);
    }
    return speedLib;
  }

  async function call(path, body, method) {
    if (!available()) throw new Error("No server configured");
    return account().call(path, body, method);
  }

  async function bansCall(gameId, body) {
    const acc = account();
    if (!acc || !acc.signedIn()) throw new Error("Sign in first");
    const out = await call(`/api/games/${encodeURIComponent(gameId)}/bans`, { token: acc.token(), ...body });
    return Array.isArray(out && out.bans) ? out.bans : [];
  }

  return {
    available,

    // The top `GAMES_TOP` when `q` is empty; name matches otherwise. Either way the
    // server decides the order — see spec 14 §4. `sort` is "visits" (default),
    // "liked" or "disliked" (spec 14 §5.6/§5.9).
    async list(q, sort) {
      // The token rides along so the server can include friends-only games this
      // account may see (spec 14 §5.8.1); a guest sees only "everyone".
      const params = new URLSearchParams();
      if (q && q.trim()) params.set("q", q.trim());
      if (sort && sort !== "visits") params.set("sort", sort);
      const acc = account();
      if (acc && acc.signedIn()) params.set("token", acc.token());
      const qs = params.toString();
      const out = await call(`/api/games${qs ? "?" + qs : ""}`, undefined, "GET");
      // The server lists a signed-in player's own private records to them, which
      // includes platform storage (the avatar cloud's "oofav:<name>"): never a game.
      const all = Array.isArray(out.games) ? out.games : [];
      const games = all.filter((g) => !isStorageRecord(g));
      return { games, total: Math.max(0, (out.total || 0) - (all.length - games.length)) };
    },

    async get(id) {
      const acc = account();
      const tok = acc && acc.signedIn() ? `?token=${encodeURIComponent(acc.token())}` : "";
      const out = await call(`/api/games/${encodeURIComponent(id)}${tok}`, undefined, "GET");
      return out.game;
    },

    // Publishing needs an account, because a game has an author. The caller is expected
    // to have said so in the UI already; this is the backstop.
    async publish({ name, code, gameId, visibility }) {
      const acc = account();
      if (!acc || !acc.signedIn()) throw new Error("Sign in to publish");
      return call("/api/games", { token: acc.token(), name, code, gameId, visibility });
    },

    // CMD String Builder bans (2026-12-15). Author-only on the server (POST
    // /api/games/:id/bans); each resolves to the game's ban list [{ id, name, at }].
    async ban(gameId, accountId, name) {
      return bansCall(gameId, { op: "add", accountId, name });
    },
    async unban(gameId, accountId) {
      return bansCall(gameId, { op: "remove", accountId });
    },
    async bans(gameId) {
      return bansCall(gameId, { op: "list" });
    },

    // The Studio AI block (spec 23). One per account per UTC day; the server owns the
    // latch and the clamping — what comes back is a ready-to-add part or a readable no.
    async aiBlock(prompt) {
      const acc = account();
      if (!acc || !acc.signedIn()) throw new Error("Sign in first");
      return call("/api/ai-block", { token: acc.token(), prompt });
    },

    // spec 09 §5.11.1 — the all-time Top Lifters board.
    async liftingTop() {
      const acc = account();
      const tok = acc && acc.signedIn() ? `?token=${encodeURIComponent(acc.token())}` : "";
      return call(`/api/lifting/top${tok}`, undefined, "GET");
    },
    // spec 26 §12 — Battles' two boards: lifetime kills and swords owned.
    async battlesTop() {
      const acc = account();
      const tok = acc && acc.signedIn() ? `?token=${encodeURIComponent(acc.token())}` : "";
      return call(`/api/battles/top${tok}`, undefined, "GET");
    },
    async battlesScore(kills, swords) {
      const acc = account();
      if (!acc || !acc.signedIn()) return null; // nothing to attach the row to
      return call("/api/battles/score", { token: acc.token(), kills, swords });
    },
    // Speed Simulator's TOP 10 SPEEDIEST -> { rows:[{ rank, name, value, me }], me:{ rank, value }|null } | null
    async speedTop() {
      const o = await speedOnline();
      if (!o) return null;
      const r = await o.getTop(SPEED_BOARD, 10);
      return r && (r.ok || r.stale) ? { rows: r.rows || [], me: r.me || null } : null;
    },
    // claims the player's best Speed under their OofWorld name -> { ok, rank } | { ok:false, reason }
    async speedScore(speed, rawName) {
      const o = await speedOnline();
      if (!o) return { ok: false, reason: "offline" };
      const v = Math.floor(Number(speed) || 0);
      if (!(v > 0)) return { ok: false, reason: "invalid" };
      const want = speedName(rawName), cur = o.getName();
      let name = want || cur || "Speed Runner";
      // already given "<name>123" after a clash: keep using it instead of claiming new digits each time
      if (want && cur && cur !== want && o.isClaimed() && cur.slice(0, 13) === want.slice(0, 13) && /\d+$/.test(cur)) name = cur;
      let r = await o.submitScore(SPEED_BOARD, v, { name, max: 1e300 });
      // the same name on another device (or another player's guest name): keep it readable, add digits
      if (!r.ok && r.reason === "taken") {
        const base = name.slice(0, 13);
        for (let i = 0; i < 3 && !r.ok && r.reason === "taken"; i++) {
          name = base + (10 + Math.floor(Math.random() * 990));
          r = await o.submitScore(SPEED_BOARD, v, { name, max: 1e300 });
        }
      }
      return r;
    },

    // Find The Cats' Top 10: most cats found.
    async catsTop() {
      const acc = account();
      const tok = acc && acc.signedIn() ? `?token=${encodeURIComponent(acc.token())}` : "";
      return call(`/api/cats/top${tok}`, undefined, "GET");
    },
    async catsScore(cats) {
      const acc = account();
      if (!acc || !acc.signedIn()) return null; // nothing to attach the row to
      return call("/api/cats/score", { token: acc.token(), cats });
    },
    async liftingScore(strength) {
      const acc = account();
      if (!acc || !acc.signedIn()) return null; // nothing to attach the row to
      return call("/api/lifting/score", { token: acc.token(), strength });
    },

    // Recorded once per account per game, server-side. A guest still gets to play — the
    // call succeeds and comes back `counted: false`, because there is nobody to count
    // (spec 14 §5.7), and that is not an error to surface.
    async visit(id) {
      const acc = account();
      try {
        return await call(`/api/games/${encodeURIComponent(id)}/visit`, {
          token: acc && acc.signedIn() ? acc.token() : null,
        });
      } catch {
        // A visit that could not be recorded must never stop the game from opening.
        return { visits: null, counted: false };
      }
    },

    // spec 14 §5.7.1 — built-in Place popularity. All three DEGRADE TO NULL rather than
    // throw: with no server, with a server that is down, and with a deployed server older
    // than these endpoints (it answers 404). The front page treats null as "no true
    // number available" and falls back to an honest fixed order — it must never fill
    // the gap with a made-up count.
    //
    // placeVisits(keys?) -> { slug: uniqueVisits } | null. `keys` (optional) are the
    // slugs the caller shows: on the production store a slug nobody has visited yet has
    // no record, and is reported as the true 0 it is. On a server with /api/places the
    // server's own allow-list decides, as before.
    async placeVisits(keys) {
      if (!available()) return null;
      if (!placesRoutesMissing || !storeActive()) {
        try {
          const out = await call("/api/places/visits", undefined, "GET");
          return countMap(out && out.visits);
        } catch (err) {
          if (err && err.status === 404) placesRoutesMissing = true;
          if (!storeActive()) return null;
        }
      }
      try {
        return countMap(await storeVisits(keys));
      } catch {
        return null;
      }
    },

    // visitPlace(slug) -> { visits, counted } | null. Recorded once per account per
    // Place, server-side; a guest comes back `counted: false`, which is not an error.
    // Any slug works — nothing here is a fixed list (a new Place such as "doom" is
    // counted from its first signed-in visitor on).
    async visitPlace(slug) {
      if (!available() || typeof slug !== "string" || !VISIT_SLUG_RE.test(slug)) return null;
      const acc = account();
      if (!placesRoutesMissing || !storeActive()) {
        try {
          const out = await call(`/api/places/${encodeURIComponent(slug)}/visit`, {
            token: acc && acc.signedIn() ? acc.token() : null,
          });
          if (!out || !Number.isFinite(out.visits)) return null;
          return { visits: out.visits, counted: !!out.counted };
        } catch (err) {
          // "No such endpoint" (a relay older than /api/places) — or a slug a newer
          // relay's allow-list does not know yet; either way the store can count it.
          if (!storeActive()) return null;
          if (err && err.status === 404 && /endpoint/i.test(String(err.message || ""))) placesRoutesMissing = true;
        }
      }
      try {
        return await storeVisit(slug);
      } catch {
        return null;
      }
    },

    // rooms() -> { slug: livePlayers } | null. The sockets open on the server right now;
    // a published game's room appears as `studio-<id>` only while somebody is in it.
    async rooms() {
      if (!available()) return null;
      try {
        // The token lets the server include a friends-only game's room for a friend
        // who may open it (spec 14 §5.8.1), so its live count is true, not a missing 0.
        const acc = account();
        const tok = acc && acc.signedIn() ? `?token=${encodeURIComponent(acc.token())}` : "";
        const out = await call(`/api/rooms${tok}`, undefined, "GET");
        return countMap(out && out.rooms);
      } catch {
        return null;
      }
    },

    // spec 14 §5.9.1 — the play clock. The shell pings this every half minute while a
    // published game is open; the server banks the elapsed time, and five banked
    // minutes is what unlocks rating. A guest is skipped (nobody to credit), and a
    // failed ping is dropped silently — the clock must never interrupt play.
    async played(id) {
      const acc = account();
      if (!acc || !acc.signedIn()) return null;
      try {
        return await call(`/api/games/${encodeURIComponent(id)}/played`, { token: acc.token() });
      } catch {
        return null;
      }
    },

    // spec 14 §5.9 — one like OR dislike per account per game; "none" takes it back.
    // §5.9.1: the server refuses a vote until the account has five minutes of play
    // on the clock, and the refusal's message is meant to be shown as-is.
    // Unlike visit() this DOES throw on failure: a tap on 👍 that silently did nothing
    // would leave the button lying about the count.
    async rate(id, rating) {
      const acc = account();
      if (!acc || !acc.signedIn()) throw new Error("Sign in to rate games");
      return call(`/api/games/${encodeURIComponent(id)}/rate`, { token: acc.token(), rating });
    },

    async remove(id) {
      const acc = account();
      if (!acc || !acc.signedIn()) throw new Error("Sign in first");
      return call(`/api/games/${encodeURIComponent(id)}`, { token: acc.token() }, "DELETE");
    },
  };
}
