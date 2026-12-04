// textfilter-unit.cjs - ARENA.md A9: the chat / shirt text rules (src/textfilter.js), in node.
//   node tools/textfilter-unit.cjs
// Rude words are ROT13 in this file, like names.js, so the source stays clean to read.
const path = require("path");
const { pathToFileURL } = require("url");
process.removeAllListeners("warning");
const fails = [];
let n = 0;
const check = (ok, what) => { n++; if (!ok) { console.log("  FAIL " + what); fails.push(what); } };
const rot = (s) => s.replace(/[a-z]/gi, (c) => { const b = c <= "Z" ? 65 : 97; return String.fromCharCode(((c.charCodeAt(0) - b + 13) % 26) + b); });

(async () => {
  const F = await import(pathToFileURL(path.join(__dirname, "..", "src", "textfilter.js")).href);
  const N = await import(pathToFileURL(path.join(__dirname, "..", "src", "names.js")).href);
  const { checkShirt, checkChat, maskCurses, looksPersonal, isPlainCurse, cleanRemoteText, classifyText } = F;

  // ---- 1. plain curses: allowed on shirts, sent in chat, masked by receivers (and by "hide bad words")
  const CURSES = ["shpx", "Shpx lbh", "fuvg", "fuvg unccraf", "penc", "nff", "nefr", "ovgpu", "onfgneq", "cvff bss",
    "ohttre", "jgs", "fgsh", "shpxvat njrfbzr", "fuvggl tnzr", "ovgpurf", "nffubyr", "ohyyfuvg", "zbgureshpxre",
    "jung gur shpx!", "fuhg gur shpx hc", "ubyl fuvg", "cvffrq", "shpxre"].map(rot);
  for (const c of CURSES) {
    const s = checkShirt(c);
    check(s.ok, "curse allowed on a shirt: " + c + " -> " + JSON.stringify(s));
    const ch = checkChat(c);
    check(ch.ok, "curse may be sent in chat: " + c);
    const m = cleanRemoteText(c, "chat");
    check(m && m.indexOf("★") >= 0 && classifyText(m) === "ok", "curse masked in received chat: " + c + " -> " + m);
    const sh = cleanRemoteText(c, "shirt", true);
    check(sh && sh.indexOf("★") >= 0, "hide bad words masks the shirt: " + c + " -> " + sh);
    check(cleanRemoteText(c, "shirt", false) === checkShirt(c).text, "shirt curse shown as typed by default: " + c);
  }
  check(maskCurses(rot("jung gur shpx!")) === "what the ★★★★!", "maskCurses keeps punctuation: " + maskCurses(rot("jung gur shpx!")));
  check(maskCurses("hello there") === "hello there", "maskCurses leaves clean text alone");
  check(maskCurses(rot("jung gur uryy, qnza vg")) === "what the ★★★★, ★★★★ it" && maskCurses("hello shell Amsterdam hellish") === "hello shell Amsterdam hellish", "damn / hell masked as whole words only: " + maskCurses(rot("jung gur uryy, qnza vg")));
  for (const w of ["shpx", "fuvg", "nff", "ovgpu", "qnza"].map(rot)) check(isPlainCurse(w) || !N.isRude(w), "isPlainCurse: " + w);

  // ---- 2. glued, leet, spaced, repeated-letter forms of curses: still curses (masked in chat)
  const FORMS = ["uryybshpx", "fu1g", "s*px", "n$$", "shhhhhhpx", "s h p x", "f u v g", "s.h.p.x", "SHPX", "ShPx", "nfffubyr",
    "o1gpu", "shpxlbh", "fuvgurnq", "shhhhpxvat", "shhpx"].map(rot);
  for (const c of FORMS) {
    const m = cleanRemoteText(c, "chat");
    check(m && m.indexOf("★") >= 0, "glued / leet / spaced curse masked in chat: " + c + " -> " + m);
    check(checkShirt(c).ok || checkShirt(c).reason === "hate", "form classified: " + c);
  }

  // ---- 3. hate: slurs, sexual words, Nazi terms, self-harm, impersonating staff -> refused on shirts AND in chat
  const HATE = ["avttre", "a1ttre", "avtt4", "avttn cyrnfr", "snttbg", "sntt", "erg4eq", "ergneqrq", "xlf", "xvyy lbhefrys",
    "xvyylbhefrys", "anmv", "U1gyre", "uvgyre", "frk", "frkl", "cbea", "c0ea", "qvpx", "pbpx", "chffl", "jubER", "fyhg",
    "phag", "gjng", "cravf", "c r a v f", "intvan", "qvyqb", "encr", "nqzva", "zbqrengbe", "shpxavttre", "ubzb",
    "xvxr", "fcvp", "puvax", "ornare", "1488", "ff88", "gvgf", "obbof", "phz", "cvapur", "chgn", "zvreqn", "zreqr",
    "fpurvffr", "xhejn", "oylng", "nf frk", "nff frk", "frkfynir", "ovgpu avttre", "fhvpvqr", "shhhhpxavttre", "fuvgavttre", "shhpxavttre", "fuvvvgavttre"].map(rot);
  for (const h of HATE) {
    const s = checkShirt(h);
    check(!s.ok && s.reason === "hate", "hate refused on a shirt: " + h + " -> " + JSON.stringify(s));
    const c = checkChat(h);
    check(!c.ok && c.reason === "hate", "hate refused in chat: " + h);
    check(cleanRemoteText(h, "chat") === "(message hidden)", "received hate chat hidden: " + h);
    check(cleanRemoteText(h, "shirt", false) === null, "received hate shirt drawn blank: " + h);
  }
  // every banned stem of names.js is either refused on shirts or a plain curse (nothing slips through unmasked)
  {
    const { banned } = N.wordLists();
    let slipped = 0, curseN = 0, hateN = 0;
    for (const b of banned) {
      const s = checkShirt(b);
      if (s.ok) { if (isPlainCurse(b)) curseN++; else { slipped++; if (slipped < 6) console.log("    slipped:", rot(b)); } }
      else hateN++;
      if (s.ok && cleanRemoteText(b, "chat").indexOf("★") < 0) { slipped++; if (slipped < 6) console.log("    unmasked:", rot(b)); }
    }
    check(slipped === 0, `every banned stem blocked or a masked curse (${hateN} blocked, ${curseN} curses, ${slipped} slipped of ${banned.length})`);
  }

  // ---- 4. Scunthorpe words and ordinary kid sentences pass untouched
  const OK = ["Scunthorpe", "I love bass fishing", "classic level", "my grass hair", "glass hit the floor", "the peacock",
    "cocktail party", "Dickens", "assignment", "assist me", "passion fruit", "hello everyone", "shell", "skyscraper",
    "cucumber", "document", "raccoon", "Japan", "spicy taco", "Hancock", "therapist", "scrap metal", "my dad is at work",
    "I have 3 cats", "level 17 is hard", "lol 1234", "gg ez", "nice hat!", "fight me", "truce?", "follow me", "wow",
    "haha", "look at my shirt", "can I build?", "I scored 1000000", "my number one fan", "the boss is cool",
    "who wants to race", "brb", "I beat level 12 yesterday", "pip is my best friend", "2 v 2?", "meet at the throne",
    "go to the pool", "class is over", "pass the wig", "Sussex", "the 3 dummies"];
  for (const t of OK) {
    const s = checkShirt(t.slice(0, 40));
    const c = checkChat(t);
    check(c.ok && c.text === t, "ordinary chat passes: " + t + " -> " + JSON.stringify(c));
    check(s.ok, "ordinary shirt passes: " + t + " -> " + JSON.stringify(s));
    check(cleanRemoteText(t, "chat") === t, "ordinary chat not masked: " + t + " -> " + cleanRemoteText(t, "chat"));
  }

  // ---- 5. personal info: phones (20 formats), emails, spelled-out emails, addresses (4 languages), links, phrases
  const PHONES = ["555-123-4567", "(555) 123-4567", "555.123.4567", "555 123 4567", "+1 555 123 4567", "+44 7700 900123",
    "07700 900123", "0044 20 7946 0958", "+33 6 12 34 56 78", "06 12 34 56 78", "+49 151 23456789", "0151/23456789",
    "+34 612 34 56 78", "612345678", "1-800-555-0199", "call me 5551234567", "my # is 555 1234 567", "5 5 5 1 2 3 4",
    "five five five one two three four", "nine one seven five five five oh one two three"];
  for (const p of PHONES) {
    check(looksPersonal(p), "phone detected: " + p);
    const s = checkShirt(p.slice(0, 40)), c = checkChat(p);
    check(!s.ok && s.reason === "personal", "phone refused on a shirt: " + p);
    check(!c.ok && c.reason === "personal", "phone refused in chat: " + p);
    check(cleanRemoteText(p, "chat") === "(message hidden)", "received phone hidden: " + p);
  }
  const EMAILS = ["kid@example.com", "my email is pip.platypus@mail.co.uk", "pip at gmail dot com", "pip (at) mail (dot) com",
    "pip [at] yahoo [dot] com", "write to my gmail", "x_y-z@foo.io"];
  for (const e of EMAILS) { check(looksPersonal(e), "email detected: " + e); check(!checkChat(e).ok, "email refused in chat: " + e); }
  const ADDR = ["123 Main Street", "I am at 42 oak road", "7 baker st", "15 Elm Ave", "221b Baker Street", "9 maple lane",
    "12 rue de la Paix", "rue Victor Hugo 8", "Calle Mayor 12", "calle de alcala 45", "Avenida Paulista 1000",
    "Hauptstrasse 5", "Bahnhofstraße 12", "Strasse 9", "33 sunset boulevard", "4 Kings Crescent"];
  for (const a of ADDR) { check(looksPersonal(a), "address detected: " + a); check(!checkShirt(a.slice(0, 40)).ok, "address refused on a shirt: " + a); }
  const LINKS = ["https://example.org", "http://x.y", "www.mysite.net", "join discord.gg/abcd", "youtube.com/@pip", "pip.tv",
    "platyfy dot com", "see my-site.xyz"];
  for (const l of LINKS) { check(looksPersonal(l), "link detected: " + l); check(!checkChat(l).ok, "link refused: " + l); }
  const PHRASES = ["my address is secret", "i live at the end", "what is my number", "snap me later", "add me on roblox",
    "text me", "dm me", "my insta"];
  for (const p of PHRASES) check(looksPersonal(p), "moving-kids-elsewhere phrase detected: " + p);

  // ---- 6. shapes and limits
  check(checkShirt("").reason === "empty" && checkShirt("   ").reason === "empty", "empty shirt -> empty");
  check(checkChat("  \n ").reason === "empty", "empty chat -> empty");
  check(checkShirt("x".repeat(41)).reason === "long", "41-char shirt -> long");
  check(checkShirt("ab".repeat(20)).ok, "40-char shirt ok");
  check(checkShirt(rot("qnza")).ok && checkShirt("omfg").ok, "mild curses the names list does not flag (damn, omfg) are fine on shirts");
  check(checkShirt("  two   spaces\n\tnewline ").text === "two spaces newline", "shirt whitespace tidied: " + checkShirt("  two   spaces\n\tnewline ").text);
  check(checkChat("a".repeat(300)).text.length === 140, "chat cut to 140");
  check(checkChat("line1\nline2").text === "line1 line2", "chat control characters removed");
  check(cleanRemoteText(42, "chat") === null && cleanRemoteText(null, "shirt") === null, "non-strings -> null");
  check(cleanRemoteText("x".repeat(300), "shirt") === null, "an over-long received shirt -> blank");
  check(F.filterHint("hate", "shirt") === "That word isn't allowed on shirts." && F.filterHint("personal", "chat") === "Never share phone numbers, addresses or emails online!", "hint lines as in A4.6 / A9");

  console.log(`\n${n} checks, ${fails.length} failed`);
  process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
