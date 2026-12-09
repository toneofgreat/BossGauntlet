// a2lock.cjs - ONE headless browser at a time on this machine (AREA2.md D2). Wraps a test command in a lock:
//   node tools/a2lock.cjs tools/playtest-l18.cjs [args...]
// The lock is a directory (mkdir is atomic). A lock older than 20 minutes is treated as stale and taken over.
const fs = require("fs"), path = require("path"), { spawn } = require("child_process");
const LOCK = path.join(__dirname, ".browser.lock");
const STALE = 20 * 60 * 1000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const args = process.argv.slice(2);
  if (!args.length) { console.error("usage: node tools/a2lock.cjs <script.cjs> [args]"); process.exit(2); }
  let waited = 0;
  for (;;) {
    try { fs.mkdirSync(LOCK); fs.writeFileSync(path.join(LOCK, "who"), args.join(" ") + "\n" + Date.now()); break; } catch (e) {
      let age = 0;
      try { age = Date.now() - fs.statSync(LOCK).mtimeMs; } catch (_) { continue; }
      if (age > STALE) { try { fs.rmSync(LOCK, { recursive: true, force: true }); } catch (_) { /* raced */ } continue; }
      if (waited % 30000 === 0) { let who = "?"; try { who = fs.readFileSync(path.join(LOCK, "who"), "utf8").split("\n")[0]; } catch (_) { /* */ } console.log("[a2lock] waiting for: " + who); }
      await sleep(2000); waited += 2000;
    }
  }
  const release = () => { try { fs.rmSync(LOCK, { recursive: true, force: true }); } catch (_) { /* */ } };
  process.on("SIGINT", () => { release(); process.exit(130); });
  const child = spawn(process.execPath, args, { stdio: "inherit", cwd: path.join(__dirname, "..") });
  child.on("exit", (code) => { release(); process.exit(code === null ? 1 : code); });
})();
