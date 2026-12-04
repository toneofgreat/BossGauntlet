// textfilter.js - chat and shirt text rules (ARENA.md A9). Pure: no DOM, no network, no three.js.
//   checkShirt(raw) -> { ok: true, text } | { ok: false, reason: "empty" | "long" | "hate" | "personal" }
//   checkChat(raw)  -> { ok: true, text } | { ok: false, reason: "empty" | "hate" | "personal" }
//   maskCurses(text) -> text            curses -> ★★★ (per word / glued run / spaced run)
//   looksPersonal(text) -> bool         phone numbers, emails, addresses, links, "add me on ..."
//   isPlainCurse(word) -> bool
//   classifyText(text) -> "ok" | "curse" | "hate"
//   cleanRemoteText(text, kind "chat" | "shirt", hideCurse) -> string | null   (null = draw nothing / hide)
//
// THE RULE. names.js `isRude` is the one word list (slurs, sexual words, Nazi terms, self-harm, impersonating staff,
// AND the ordinary curses). A word that isRude flags is a PLAIN CURSE when what makes it rude is only words from the
// short curse list below (the f-word, the s-word, damn, hell, crap, ass / arse, bitch, bastard, piss, bloody, bugger,
// wtf, stfu, omfg, gtfo and their -ing / -er / -ed / -s / -y forms): the curse parts are cut out of every folded copy
// of the word and what is left must not be rude. So "fuck" and the glued "hellofuck" are curses, while a word that
// still holds a slur after the curse is cut out is HATE. Everything else isRude flags is hate.
// Words are tested one at a time (isRude on a whole sentence would join "glass hit" into a curse), plus runs of
// 1-2 letter pieces joined ("f u c k"), plus each pair of neighbouring words for hate only ("kill yourself").
// Shirts: curses allowed (the owner asked for it), hate / personal refused. Chat: hate / personal refused before
// sending; curses are sent and masked by every receiver.

import { isRude, forms, fold } from "./names.js";

// ---------------------------------------------------------------------------------------------- the curse list
// ROT13 like names.js, so the source stays clean to read.
const CURSE_R13 =
  "shpx shx spx cuhpx fuvg fuvgr qnza tbqqnza uryy penc nff nefr ovgpu ovngpu onfgneq cvff oybbql ohttre jgs fgsh " +
  "bzst tgsb ogpu";
// whole words that are curses + a word part (each is also a stem in names.js)
const CURSE_WORDS_R13 =
  "nffubyr nefrubyr qhzonff wnpxnff onqnff sngnff fznegnff xvffzlnff ovgpunff ohyyfuvg ubefrfuvg qvcfuvg fuvgurnq " +
  "zbgureshpx zbgureshpxre zbgureshpxvat shpxubyr fuvgubyr";
const SUFFIX = ["", "s", "es", "y", "ing", "in", "er", "ers", "ed", "ty", "tier", "ier"];

const rot13 = (s) => s.replace(/[a-z]/g, (c) => String.fromCharCode(((c.charCodeAt(0) - 97 + 13) % 26) + 97));
const decode = (r) => r.trim().split(/\s+/).map(rot13);
const collapse1 = (s) => s.replace(/(.)\1+/g, "$1");
const collapse2 = (s) => s.replace(/(.)\1\1+/g, "$1$1");

const STEMS = (() => {
  const set = new Set();
  const add = (w) => {
    for (const v of [fold(w, false), fold(w, true)]) {
      if (v.length >= 3) set.add(v);
      for (const c of [collapse1(v), collapse2(v)]) if (c.length >= 4) set.add(c);
    }
  };
  for (const b of decode(CURSE_R13)) for (const s of SUFFIX) add(b + s);
  for (const w of decode(CURSE_WORDS_R13)) { add(w); add(w + "s"); }
  return Array.from(set).sort((a, b) => b.length - a.length);
})();

// Ordinary words that names.js's stems catch by accident (whole-token exemption; an ALLOW list, never a ban list).
const INNOCENT = new Set([
  "assign", "assignment", "assigned", "assigning", "assess", "assessment", "assembly", "assert", "assorted", "assure",
  "associate", "association", "assault", "harass", "embarrass", "embarrassed", "embarrassing", "cassette", "grasshopper",
  "cumulative", "accumulate", "scum", "hello", "shellfish", "hellish", "dashit", "mishit", "therapist", "scrap", "scrapped",
  "assist", "assistant", "passport", "password", "bassist", "lassie", "classes", "classmate", "glasses", "assets",
]);

// Mild curses that names.js isRude does NOT flag (A9 lists them as plain curses). Whole tokens only, never word parts,
// so "hello", "shell", "Helldivers"-style words and "Amsterdam" stay untouched.
const MILD = new Set(decode(
  "qnza qnzaf qnzarq qnzavg qnzzvg qnzzvgg tbqqnza tbqqnzavg tbqqnzzvg tbqqnzarq uryy uryyf uryyl ubyl-uryy " +
  "oybbql bzst"));

// ---------------------------------------------------------------------------------------------- word classes
function stripCurses(f) {
  let s = f;
  for (let i = 0; i < STEMS.length; i++) if (s.indexOf(STEMS[i]) >= 0) s = s.split(STEMS[i]).join(" ");
  return s.split(" ").filter(Boolean);
}

// "ok" | "curse" | "hate" for one word (or a glued / joined run)
export function classifyWord(word) {
  const w = String(word === undefined || word === null ? "" : word);
  const plain = w.toLowerCase().replace(/[^a-z]/g, "");
  if (!plain && !/[0-9@$!|+]/.test(w)) return "ok";
  if (INNOCENT.has(plain) || INNOCENT.has(plain.replace(/(s|es|ed|ing|ly)$/, ""))) return "ok";
  if (MILD.has(plain) || MILD.has(collapse2(plain)) || MILD.has(fold(w, true))) return "curse";
  if (!isRude(w)) return "ok";
  const fs = forms(w);
  let sawRude = false;
  for (let i = 0; i < fs.length; i++) {
    const f = fs[i];
    if (!f || !isRude(f)) continue;
    sawRude = true;
    // this copy is "only curses" when it strips clean. Only when NO curse stem is in it literally, its long letter
    // runs are squeezed first ("fuuuuck" -> "fuck"); never 2-letter runs, which would turn a slur into a river.
    const r = stripsClean(f);
    if (r === false) return "hate";
    if (r === null && !loosePieces(f)) return "hate";
  }
  return sawRude ? "curse" : "hate";   // rude only as a whole (folding joined it): treat as hate
}
// no curse stem literally in f: cut stems out with run-tolerant patterns ("f+u+c+k+"), so "fuuuuck" is a curse
// while the rest keeps its real spelling (a slur glued to it is still found).
const LOOSE = STEMS.map((s) => new RegExp(s.split("").map((c) => c + "+").join(""), "g"));
function loosePieces(f) {
  let s = f, hit = false;
  for (let i = 0; i < LOOSE.length; i++) {
    LOOSE[i].lastIndex = 0;
    if (LOOSE[i].test(s)) { hit = true; LOOSE[i].lastIndex = 0; s = s.replace(LOOSE[i], " "); }
  }
  if (!hit) return false;
  const pieces = s.split(" ").filter(Boolean);
  for (let j = 0; j < pieces.length; j++) if (pieces[j].length >= 3 && isRude(pieces[j])) return false;
  return true;
}
// true = only curses in it; false = something rude is left after the curses are cut out; null = no curse stem in it
function stripsClean(f) {
  const pieces = stripCurses(f);
  if (pieces.length === 1 && pieces[0] === f) return null;
  for (let j = 0; j < pieces.length; j++) if (pieces[j].length >= 3 && isRude(pieces[j])) return false;
  return true;
}
export function isPlainCurse(word) { return classifyWord(word) === "curse"; }

// tokens = whitespace-separated runs, each with its folded letters
function tokens(text) {
  const out = [];
  const re = /\S+/g;
  let m;
  while ((m = re.exec(text))) out.push({ s: m[0], i: m.index, f: fold(m[0], true) });
  return out;
}
// classify a text: per token, short-piece runs ("f u c k"), and neighbour pairs (hate only).
// marks[] gets the token indexes that are curses (for masking).
function analyse(text, marks) {
  const tk = tokens(String(text));
  let worst = "ok";
  const bump = (c) => { if (c === "hate") worst = "hate"; else if (c === "curse" && worst === "ok") worst = "curse"; };
  for (let i = 0; i < tk.length; i++) {
    const c = classifyWord(tk[i].s);
    tk[i].c = c;
    bump(c);
    if (c === "curse" && marks) marks.push(i);
  }
  // runs of tiny pieces (folded length 1-2) with at least one single letter: "f u c k", "s h i t", "a s s"
  for (let i = 0; i < tk.length;) {
    if (tk[i].f.length < 1 || tk[i].f.length > 2) { i++; continue; }
    let j = i, joined = "", single = false;
    while (j < tk.length && tk[j].f.length >= 1 && tk[j].f.length <= 2) { joined += tk[j].s; if (tk[j].f.length === 1) single = true; j++; }
    if (j - i >= 2 && single && fold(joined, true).length >= 3) {
      const c = classifyWord(joined);
      bump(c);
      if (c === "curse" && marks) for (let k = i; k < j; k++) marks.push(k);
    }
    i = j;
  }
  // neighbour pairs, for hate only ("kill yourself", "nig ger"), when neither half is rude alone
  for (let i = 0; i + 1 < tk.length; i++) {
    if (tk[i].c !== "ok" || tk[i + 1].c !== "ok") continue;
    if (classifyWord(tk[i].s + tk[i + 1].s) === "hate") { worst = "hate"; break; }
  }
  return { worst, tk };
}
export function classifyText(text) { return analyse(text, null).worst; }

// ---------------------------------------------------------------------------------------------- masking
function maskToken(s) {
  const lead = (s.match(/^[^A-Za-z0-9@$]+/) || [""])[0];
  const rest = s.slice(lead.length);
  const trail = (rest.match(/[^A-Za-z0-9@$]+$/) || [""])[0];
  const core = rest.slice(0, rest.length - trail.length);
  if (!core) return s;
  return lead + "★".repeat(Math.min(core.length, 12)) + trail;
}
export function maskCurses(text) {
  const t = String(text === undefined || text === null ? "" : text);
  const marks = [];
  const { tk } = analyse(t, marks);
  if (!marks.length) return t;
  const set = new Set(marks);
  let out = "", at = 0;
  for (let i = 0; i < tk.length; i++) {
    out += t.slice(at, tk[i].i);
    out += set.has(i) ? maskToken(tk[i].s) : tk[i].s;
    at = tk[i].i + tk[i].s.length;
  }
  return out + t.slice(at);
}

// ---------------------------------------------------------------------------------------------- personal info
const DIGIT_WORDS = new Set(["zero", "oh", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"]);
const STREET = new Set(["street", "st", "road", "rd", "avenue", "ave", "lane", "ln", "drive", "dr", "way", "court", "ct",
  "boulevard", "blvd", "close", "crescent", "calle", "rue", "strasse", "straße", "str", "avenida", "rua", "via", "terrace",
  "highway", "hwy"]);
// street words that come BEFORE the number (Spanish, French, Portuguese, Italian, German "Strasse 5")
const STREET_FIRST = new Set(["calle", "rue", "avenida", "rua", "via", "strasse", "straße", "str"]);
const NUMLIKE = /^(\d{1,5}[a-z]?|n[°o]?\d{1,5})$/;
const TLD = "com|net|org|io|gg|tv|me|co|uk|xyz|de|fr|es|ca|au|us|info|biz|app|dev|ly";
const RE_LINK = new RegExp("(https?:\\/\\/|\\bwww\\.|\\b[a-z0-9-]+\\.(" + TLD + ")\\b|\\b[a-z0-9-]+\\s+dot\\s+(" + TLD + ")\\b)", "i");
const RE_EMAIL = /\S+@\S+\.\w{2,}/;
const RE_EMAIL_SPELLED = /\b[a-z0-9._-]{2,}\s*[[(]?\s*at\s*[\])]?\s*[a-z0-9-]{2,}\s*[[(]?\s*dot\s*[\])]?\s*[a-z]{2,}\b/i;
const RE_MAILHOST = /\b(gmail|hotmail|yahoo|outlook|icloud|protonmail|aol|gmx)\b/i;
const RE_PHRASE = /\b(my\s+(home\s+)?address|i\s+live\s+(at|on)\b|my\s+(phone|cell|mobile|email|e-mail|snap|snapchat|insta|instagram|discord|whatsapp|tiktok)\b|my\s+number\b(?!\s+(one|1)\b)|snap\s+me\b|add\s+me\s+on\b|text\s+me\b|dm\s+me\b|whatsapp\s+me\b)/i;
const RE_GERMAN = /\b[a-zäöü]{3,}(strasse|straße|str\.?|weg|platz|gasse|allee|straat|laan)\s*\d{1,4}\b/i;

export function looksPersonal(text) {
  const s = String(text === undefined || text === null ? "" : text);
  if (!s) return false;
  const low = s.toLowerCase();
  // phones: 7+ digits once spaces / dots / dashes / brackets / slashes / plus are removed (not "1000000")
  const compact = low.replace(/[\s.\-()[\]/+_]/g, "");
  const runs = compact.match(/\d{7,}/g);
  if (runs) for (const r of runs) if (r.replace(/0/g, "").length > 2) return true;
  // phones spelled out: 7+ digit words / digits in a row ("five five five one two ...")
  {
    let n = 0;
    for (const w of low.split(/[^a-z0-9]+/)) {
      if (!w) continue;
      if (DIGIT_WORDS.has(w)) n += 1;
      else if (/^\d+$/.test(w)) n = w.replace(/0/g, "").length > 2 || n > 0 ? n + w.length : 0;   // "1000000" is a score
      else n = 0;
      if (n >= 7) return true;
    }
  }
  if (RE_EMAIL.test(s) || RE_EMAIL_SPELLED.test(s) || RE_MAILHOST.test(s)) return true;
  if (RE_LINK.test(s)) return true;
  if (RE_PHRASE.test(s)) return true;
  if (RE_GERMAN.test(s)) return true;
  // addresses: a number followed within 3 words by a street word; or a "street first" word followed by a number
  const ws = low.split(/[\s,;:]+/).map((w) => w.replace(/^[^a-z0-9äöüß°]+|[^a-z0-9äöüß°]+$/g, "")).filter(Boolean);
  for (let i = 0; i < ws.length; i++) {
    if (NUMLIKE.test(ws[i])) {
      for (let j = i + 1; j <= i + 3 && j < ws.length; j++) if (STREET.has(ws[j])) return true;
    }
    if (STREET_FIRST.has(ws[i])) {
      for (let j = i + 1; j <= i + 3 && j < ws.length; j++) if (NUMLIKE.test(ws[j])) return true;
    }
  }
  return false;
}

// ---------------------------------------------------------------------------------------------- the checks
// eslint-disable-next-line no-control-regex
const CTRL = new RegExp("[\u0000-\u001f\u007f" + String.fromCharCode(0x2028, 0x2029) + "]", "g");
const tidy = (raw) => String(raw === undefined || raw === null ? "" : raw).replace(CTRL, " ").replace(/\s+/g, " ").trim();

export const SHIRT_MAX = 40, CHAT_MAX = 140;

export function checkShirt(raw) {
  const text = tidy(raw);
  if (!text) return { ok: false, reason: "empty" };
  if (text.length > SHIRT_MAX) return { ok: false, reason: "long" };
  if (looksPersonal(text)) return { ok: false, reason: "personal" };
  if (classifyText(text) === "hate") return { ok: false, reason: "hate" };
  return { ok: true, text };
}

export function checkChat(raw) {
  const text = tidy(raw).slice(0, CHAT_MAX).trim();
  if (!text) return { ok: false, reason: "empty" };
  if (looksPersonal(text)) return { ok: false, reason: "personal" };
  if (classifyText(text) === "hate") return { ok: false, reason: "hate" };
  return { ok: true, text };
}

// the friendly line for a refused text (A4.6 / A9)
export function filterHint(reason, kind) {
  if (kind === "shirt") {
    if (reason === "hate") return "That word isn't allowed on shirts.";
    if (reason === "personal") return "No phone numbers, emails or addresses on shirts — keep yourself safe!";
    if (reason === "long") return "That's too long! 40 letters at most.";
    if (reason === "empty") return "Type something!";
    return "";
  }
  if (reason === "hate") return "That word isn't allowed here.";
  if (reason === "personal") return "Never share phone numbers, addresses or emails online!";
  if (reason === "empty") return "Type something!";
  return "";
}

// What a RECEIVER draws. Chat: hate / personal -> "(message hidden)", curses always masked. Shirt: fails -> null
// (the shirt is drawn blank), curses masked only with the viewer's "hide bad words".
export function cleanRemoteText(text, kind, hideCurse) {
  if (typeof text !== "string") return null;
  if (kind === "shirt") {
    if (text.length > 200) return null;
    const c = checkShirt(text);
    if (!c.ok) return null;
    return hideCurse ? maskCurses(c.text) : c.text;
  }
  if (text.length > 2000) return "(message hidden)";
  const t = tidy(text).slice(0, CHAT_MAX).trim();
  if (!t) return null;
  if (classifyText(t) === "hate" || looksPersonal(t)) return "(message hidden)";
  return maskCurses(t);
}
