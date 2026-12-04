// arena-map-admin.cjs - the lead's tool for the shared ARENA map in the platyfy-online kv store (ARENA.md A11.3).
// Node only, never shipped. Talks to the LIVE store (relay.platyfy.com) through ../platyfy-online.js.
//
//   node tools/arena-map-admin.cjs snapshot [--ns arena-v1]            all 8 sectors -> tools/arena-map-backup-<date>.json
//   node tools/arena-map-admin.cjs show     [--ns arena-v1]            counts per sector (what the game would draw)
//   node tools/arena-map-admin.cjs restore <file> [--ns ..] [--overwrite] [--yes]
//        default: MERGE the backup into what is there now (newer edits and legal deletes since the backup survive;
//        junk is dropped). --overwrite writes the backup exactly as it was (loses every edit since the backup).
//   node tools/arena-map-admin.cjs reseed [--ns ..] --yes              every sector back to the SEED layout (Part B1)
//   node tools/arena-map-admin.cjs clean --ns arenat-xxxxxx --yes      deletes a TEST namespace's 8 records (only
//                                                                      namespaces matching /^arenat-[a-z0-9]{4,12}$/)
// Every write is get -> merge -> trim -> put -> read back (the same rule the game follows); about 3-5 HTTP calls per
// sector. Be a good neighbour: the store is one Durable Object shared by every platyfy game.
const fs = require("fs");
const path = require("path");
const { pathToFileURL } = require("url");
const SRC = path.join(__dirname, "..", "src");
const imp = (f) => import(pathToFileURL(f).href);

const args = process.argv.slice(2);
const cmd = args[0];
const opt = (k) => { const i = args.indexOf("--" + k); return i >= 0 ? args[i + 1] : null; };
const flag = (k) => args.includes("--" + k);
const NS = opt("ns") || "arena-v1";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  if (!/^arena(t)?-[a-z0-9]{1,12}$/.test(NS)) { console.error("bad --ns " + NS); process.exit(2); }
  const D = await imp(path.join(SRC, "arena-data.js"));
  const M = await imp(path.join(SRC, "arena-map.js"));
  const PO = await imp(path.join(__dirname, "..", "..", "platyfy-online.js"));
  const po = PO.createPlatyfyOnline({});
  const sub = (s) => NS + ":s" + s;

  async function readAll() {
    const out = [];
    for (let s = 0; s < 8; s++) {
      const r = await po.kvGet(sub(s));
      if (!r.ok) throw new Error("could not read " + sub(s) + " (network)");
      const v = M.validateSector(r.data, s);
      out.push({ s, raw: r.data, ok: v.ok, missing: !!v.missing, bad: v.bad, sec: v.ok ? v.sec : null });
    }
    return out;
  }
  async function writeSector(s, value, { overwrite } = {}) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const g = await po.kvGet(sub(s));
      if (!g.ok) throw new Error("network");
      const v = M.validateSector(g.data, s);
      const next = overwrite ? M.trimSector(value) : M.trimSector(M.mergeSector(v.ok ? v.sec : M.seedSector(s), value));
      if (M.sectorBytes(next) > 3900) throw new Error("sector " + s + " too big");
      const p = await po.kvPut(sub(s), next);
      if (!p.ok) { await sleep(800); continue; }
      await sleep(1500);
      const b = await po.kvGet(sub(s));
      const bv = b.ok ? M.validateSector(b.data, s) : null;
      if (bv && bv.ok && JSON.stringify(bv.sec) === JSON.stringify(M.validateSector(next, s).sec)) return true;
      if (overwrite) continue;
      const want = new Map([...next.p, ...next.d].map((r) => [r[0], r]));
      if (bv && bv.ok && [...want.values()].every((r) => [...bv.sec.p, ...bv.sec.d].some((x) => x[0] === r[0] && x[6] >= r[6]))) return true;
    }
    return false;
  }
  const visible = (secs) => M.capPieces(secs.flatMap((x, s) => (x ? x.p : D.SEED[s])));

  if (cmd === "snapshot" || cmd === "show") {
    const all = await readAll();
    for (const a of all) console.log("s" + a.s + ": " + (a.missing ? "no record (seeds, " + D.SEED[a.s].length + ")" : a.ok ? a.sec.p.length + " pieces, " + a.sec.d.length + " tombstones" + (a.bad ? ", " + a.bad + " bad entries" : "") : "JUNK"));
    console.log("visible pieces: " + visible(all.map((a) => (a.ok ? a.sec : null))).length);
    if (cmd === "snapshot") {
      const f = path.join(__dirname, "arena-map-backup-" + new Date().toISOString().slice(0, 10) + (NS === "arena-v1" ? "" : "-" + NS) + ".json");
      fs.writeFileSync(f, JSON.stringify({ v: 1, ns: NS, at: new Date().toISOString(), s: all.map((a) => (a.ok ? a.sec : a.missing ? null : { junk: a.raw })) }, null, 1));
      console.log("saved " + f);
    }
    return;
  }
  if (cmd === "restore") {
    const file = args[1];
    if (!file || !fs.existsSync(file)) { console.error("restore <file>"); process.exit(2); }
    const b = JSON.parse(fs.readFileSync(file, "utf8"));
    if (!b || b.v !== 1 || !Array.isArray(b.s) || b.s.length !== 8) { console.error("not a backup file"); process.exit(2); }
    const overwrite = flag("overwrite");
    if (!flag("yes")) { console.log("would restore " + file + " into " + NS + (overwrite ? " (OVERWRITE)" : " (merge)") + ". Add --yes."); return; }
    for (let s = 0; s < 8; s++) {
      const v = b.s[s] ? M.validateSector(b.s[s], s) : { ok: false };
      if (!v.ok) { console.log("s" + s + ": nothing usable in the backup, skipped"); continue; }
      console.log("s" + s + ": " + ((await writeSector(s, v.sec, { overwrite })) ? "restored" : "FAILED"));
    }
    return;
  }
  if (cmd === "reseed") {
    if (!flag("yes")) { console.log("reseed overwrites every sector of " + NS + " with the SEED layout. Add --yes."); return; }
    for (let s = 0; s < 8; s++) console.log("s" + s + ": " + ((await writeSector(s, M.seedSector(s), { overwrite: true })) ? "seeded" : "FAILED"));
    return;
  }
  if (cmd === "clean") {
    if (!/^arenat-[a-z0-9]{4,12}$/.test(NS)) { console.error("clean only deletes TEST namespaces (arenat-xxxx)"); process.exit(2); }
    if (!flag("yes")) { console.log("would delete the 8 records of " + NS + ". Add --yes."); return; }
    for (let s = 0; s < 8; s++) { const r = await po._raw.deleteKey(po._raw.prefix + sub(s)); console.log("s" + s + ": " + (r.ok ? "deleted" : "FAILED")); }
    return;
  }
  console.log(fs.readFileSync(__filename, "utf8").split("\n").slice(0, 16).join("\n"));
})().catch((e) => { console.error(e && e.message ? e.message : e); process.exit(1); });
