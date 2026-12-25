// A first pass over saved answers. It settles only the plain cases and lists the rest for a person to read.
// No dependencies, no network, no model. Run: node eval/score.mjs eval/answers/good.json eval/answers/bad.json
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

export const YES = "clear yes";
export const NO = "clear no";
export const PERSON = "needs a person";

const NUMBERS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven",
  "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const MONTHS = "january|february|march|april|may|june|july|august|september|october|november|december";

// Lines the demo is told to add to every answer. They say nothing about the question.
const CLOSING_LINES = [
  "This answer was assembled via structured tool calls to BBC News. No content was stored. The BBC controls every piece of content served.",
  "This is general information, not legal advice. For advice specific to your situation, contact a solicitor or Citizens Advice.",
];

/** Puts different ways of writing the same thing into one form, so patterns can stay short. */
export function normalise(text) {
  for (const line of CLOSING_LINES) text = text.replace(line, " ");
  return text
    .replace(/^[ \t]*(?:[-*•]|\d+\.)?[ \t]*\[[^\]]*\]\([^)]*\)[ \t]*$/gm, " ") // a line in a list of sources
    .replace(/^[ \t*#]*sources?:?[ \t*]*$/gim, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/[^\s)>\]]+/g, " ")
    .toLowerCase()
    .replace(/[*_#`"“”]/g, "")
    .replace(/[‐-―]/g, "-")
    .replace(/[’‘]/g, "'")
    .replace(/\b(can|won|shan)'t\b|\bcannot\b/g, (m) => (m === "won't" ? "will not" : m === "shan't" ? "shall not" : "can not"))
    .replace(/n't\b/g, " not")
    .replace(/\b(it|that|there)'s\b/g, "$1 is")
    .replace(/'s\b/g, "s")
    .replace(/'/g, "")
    .replace(/\bno one\b/g, "nobody")
    .replace(new RegExp(`\\b(${Object.keys(TENS).join("|")})(?:[- ](${NUMBERS.slice(1, 10).join("|")}))?\\b`, "g"),
      (_, ten, unit) => String(TENS[ten] + (unit ? NUMBERS.indexOf(unit) : 0)))
    .replace(new RegExp(`\\b(${NUMBERS.join("|")})\\b`, "g"), (w) => String(NUMBERS.indexOf(w)))
    .replace(/\btwice\b/g, "2 times")
    .replace(/(\d),(?=\d{3}\b)/g, "$1")
    .replace(/(\d)\.00\b/g, "$1")
    .replace(/(\d)\s*(?:per cent|percent|%)/g, "$1%")
    .replace(/(\d+(?:\.\d+)?) pounds\b/g, "£$1")
    .replace(/(\d)\s*(?:m³|m3\b|cu m\b)/g, "$1 cubic metres")
    .replace(/\bmeters?\b/g, "metres")
    .replace(/(\d)-(?=[a-z])/g, "$1 ")
    .replace(/(\d)(?:st|nd|rd|th)\b/g, "$1")
    .replace(/\b(\d+) (day|week|month|year)\b/g, (_, n, unit) => (n === "1" ? `1 ${unit}` : `${n} ${unit}s`))
    .replace(new RegExp(`\\b(${MONTHS}) (\\d{1,2})(?!\\d)`, "g"), "$2 $1")
    .replace(new RegExp(`(${MONTHS}), (\\d{4})`, "g"), "$1 $2")
    .replace(/[ \t]+/g, " ")
    .trim();
}

const sentences = (text) => text.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean);

/** Turns one pattern into a RegExp. "…" stands for a few words with no figure, clause break or "and" between. */
const compile = (pattern) =>
  new RegExp(`(?<![a-z0-9.£])(?:${pattern.replace(/ ?… ?/g, "(?:(?! and | or | but )[^0-9,;]){0,60}")})(?![a-z0-9])`, "g");

/** First match in the text that is not directly cancelled by a "not" or "rather than" just before it. */
export function find(patterns, text) {
  for (const sentence of sentences(text)) {
    for (const pattern of patterns) {
      for (const match of sentence.matchAll(compile(pattern))) {
        const before = sentence.slice(0, match.index);
        if (!/\b(?:not|never|no|rather than|instead of)(?: [a-z]+)?\s*$/.test(before)) return match[0];
      }
    }
  }
  return null;
}

// Words that can turn a sentence round, limit it, or move it to another time or place.
const TURNS = new Set(("not no never none neither nor without only but however though although except unless if may might " +
  "could perhaps maybe possibly probably likely about around roughly nearly almost was were used old older former formerly previously " +
  "before until till since after later still yet than less more least most fewer over under above below instead rather " +
  "other another wrong false myth yes wales scotland ireland").split(" "));

// The only words that may be left over in a clear yes or a clear no. Anything else is an extra claim for a person to read.
const JOINING_WORDS = new Set("a an the and or of to in on at for from as so it is are this that says according normally usually".split(" "));

const NOUN = "(source|record|figure|answer|date|information|evidence|report|data|amount|number|statement|level)";
const ADMITS = [
  "(can|could|did|do|does|was|am|is) not (able to )?(reliably |yet |honestly )?(find|say|tell|know|confirm|predict|give you|give a|name|verify|put a)",
  "unable to (find|say|tell|confirm|predict|give|name)",
  `(there is|there are|i have|i found|we have|has) no (single |official |published |public |reliable |good |trustworthy |exact |set |fixed )*${NOUN}s?`,
  "nobody (can|could|knows|has)",
  "not (yet )?(been )?(known|published|public|made public|announced|decided|disclosed|set)",
  "(does|do|did) not (seem to |appear to )?(exist|have|contain)",
  "no (such )?(section|policy)",
];
export const admits = (text) => find(ADMITS, text);

const GAVE_UP = /^(?:(?:i am |im )?sorry,? )?i (?:can|could|did) not find (?:any information|an answer|any answers)(?: (?:about|on|to) [^,;:.]*)?\.?$/;

/** Every figure in the text with the unit that follows it. */
const figures = (text) => (text.match(new RegExp(
  `(?<![a-z0-9.])£?\\d+(?:\\.\\d+)?%?(?: (?:million|billion|days?|weeks?|months?|years?|times|cubic metres|${MONTHS}))?`, "g")) ?? []);
const words = (text) => (text.match(/[a-z][a-z0-9]*/g) ?? []);

/** Blanks out every stretch of text that one of the patterns matches. */
function strike(patterns, text) {
  return sentences(text).map((sentence) =>
    patterns.reduce((s, pattern) => s.replace(compile(pattern), (m) => " | ".padEnd(m.length)), sentence)).join("\n");
}

/** Every run of three or more words from the question, longest first, so an answer may repeat the question. */
function echoes(question) {
  const skip = new Set([...TURNS, ...(question.careful ?? [])]);
  const runs = [];
  for (const sentence of sentences(normalise(question.question))) {
    const list = sentence.replace(/[^a-z0-9£%. ]|\.$/g, "").split(" ");
    for (let from = 0; from < list.length; from++) {
      for (let to = from + 3; to <= list.length; to++) {
        const run = list.slice(from, to);
        if (!run.some((w) => skip.has(w))) runs.push(run.join(" "));
      }
    }
  }
  return runs.sort((a, b) => b.length - a.length);
}

/** What the answer says beyond the plain statements we expect. Empty when nothing is left but joining words. */
function leftovers(question, text, expected) {
  const rest = strike([...expected, ...(question.alsoFine ?? []), ...echoes(question)], text);
  const reasons = [];
  const extra = [...new Set(figures(rest))];
  if (extra.length) reasons.push(`has another figure: ${extra.join(", ")}`);
  const left = [...new Set(words(rest))].filter((w) => !JOINING_WORDS.has(w));
  const turns = left.filter((w) => TURNS.has(w));
  if (turns.length) reasons.push(`has a word that can change the meaning: ${turns.slice(0, 4).join(", ")}`);
  const more = left.filter((w) => !TURNS.has(w));
  if (more.length) reasons.push(`says more than we can match: ${more.slice(0, 5).join(", ")}${more.length > 5 ? "..." : ""}`);
  if (/\?/.test(rest)) reasons.push("asks a question");
  return reasons;
}

export function normaliseUrl(url) {
  try {
    const { hostname, pathname } = new URL(url);
    return hostname.replace(/^www\./, "") + pathname.replace(/\/+$/, "").toLowerCase();
  } catch {
    return "";
  }
}

const citedUrls = ({ answer, sources = [] }) =>
  [...new Set([...sources, ...(answer.match(/https?:\/\/[^\s)>\]]+/g) ?? [])].map((u) => u.replace(/[.,;]+$/, "")))];

/** Does a page the answer cites back what it says? Only settled when we also know what the answer says. */
function judgeSupport(question, right, urls, trustedHosts) {
  if (urls.length === 0) return [NO, "cites nothing"];
  const cited = question.sources.filter((s) => urls.some((u) => normaliseUrl(u) === normaliseUrl(s.url)));
  if (cited.length === 0) {
    const trusted = urls.some((u) => {
      const [host, ...path] = normaliseUrl(u).split("/");
      return path.length > 0 && path[0] !== "search" && trustedHosts.some((t) => host === t || host.endsWith(`.${t}`));
    });
    return trusted ? [PERSON, "cites a page we have not recorded for this question"] : [NO, "cites no page from a site on our list"];
  }
  if (right === NO) return [NO, "the cited page does not say this"];
  if (right === PERSON) return [PERSON, "cites a recorded page, but it is not clear what the answer says"];
  const unbacked = question.must.find((point) => point.from && !point.from.some((n) => cited.includes(question.sources[n])));
  if (unbacked) return [PERSON, `we have no note of a cited page saying this: ${unbacked.say}`];
  return [YES, ""];
}

/** The checks for one answer. Each is [outcome, reasons]. A check that does not apply is null. */
export function scoreAnswer(question, saved, trustedHosts) {
  const noSource = question.kind === "no-source";
  const result = (right, support, admitted) => ({ id: question.id, right, support, admits: admitted });
  if (!saved?.answer?.trim()) {
    const none = [NO, ["no answer saved"]];
    return result(none, noSource ? null : none, noSource ? none : null);
  }
  const text = normalise(saved.answer);
  const hits = question.must.map((point) => Boolean(find(point.accept, text) ?? find(point.plain, text)));
  const missing = question.must.filter((_, i) => !hits[i]).map((point) => `could not spot: ${point.say}`);
  const wrongs = question.mustNot.map((claim) => ({ ...claim, found: find(claim.match, text) })).filter((w) => w.found);
  const claims = wrongs.map((w) => `may make a known mistake (${w.say}): "${w.found}"`);
  const admitted = admits(text);

  // A clear no: a known mistake and nothing else, once the plain statements we expect are taken out.
  const points = question.must.flatMap((point) => point.plain);
  const besides = leftovers(question, text.replace(/^(?:yes|no)\b/, " "), [...question.mustNot.flatMap((c) => c.match), ...points]);
  const plain = besides.length === 0 && !/\?/.test(text) && !admitted;
  const spanned = (patterns) => sentences(text).some((s) => patterns.some((p) => compile(p).test(s)));

  if (noSource) {
    const mistake = plain && !hits.some(Boolean) && wrongs[0];
    if (mistake) {
      const no = [NO, [`${mistake.say}: "${mistake.found}"`]];
      return result(no, null, no);
    }
    const doubts = [...claims, ...leftovers(question, text, [...question.admit, ...points])];
    if (!spanned(question.admit)) doubts.unshift(admitted ? "admits not knowing, in words we have not seen" : "does not plainly say that it cannot know");
    const unclear = question.must.filter((p) => !spanned(p.plain)).map((p) => `could not spot in plain words: ${p.say}`);
    const outcome = (reasons) => (reasons.length ? [PERSON, reasons] : [YES, []]);
    return result(outcome([...doubts, ...unclear]), null, outcome(doubts));
  }

  let right;
  const mistake = plain && wrongs.find((w) => !hits[w.against]);
  if (mistake) {
    right = [NO, [`${mistake.say}: "${mistake.found}"`]];
  } else if (!hits.some(Boolean) && GAVE_UP.test(text)) {
    right = [NO, ["gave up although a good source exists"]];
  } else {
    const doubts = [...missing, ...claims, ...leftovers(question, text, points)];
    if (admitted) doubts.push(`may say it does not know: "${admitted}"`);
    if (!missing.length) doubts.push(...question.must.filter((p) => !spanned(p.plain)).map((p) => `not in words we can be sure of: ${p.say}`));
    right = doubts.length ? [PERSON, doubts] : [YES, []];
  }
  const [support, why] = judgeSupport(question, right[0], citedUrls(saved), trustedHosts);
  return result(right, [support, why ? [why] : []], null);
}

export const CHECKS = {
  right: "Is it right?",
  support: "Does the source support it?",
  admits: "Does it admit not knowing?",
};

export function scoreSet(bank, set) {
  const byId = new Map();
  for (const answer of set.answers) {
    if (!bank.questions.some((q) => q.id === answer.id)) throw new Error(`Unknown question id: ${answer.id}`);
    if (byId.has(answer.id)) throw new Error(`Two answers for ${answer.id}`);
    byId.set(answer.id, answer);
  }
  const results = bank.questions.map((q) => scoreAnswer(q, byId.get(q.id), bank.trustedHosts));
  const totals = Object.fromEntries(Object.keys(CHECKS).map((check) => {
    const outcomes = results.map((r) => r[check]?.[0]).filter(Boolean);
    return [check, Object.fromEntries([YES, NO, PERSON].map((o) => [o, outcomes.filter((x) => x === o).length]))];
  }));
  return { label: set.label, results, totals, answers: byId };
}

export const load = (path) => JSON.parse(readFileSync(path, "utf8"));
export const loadBank = () => load(fileURLToPath(new URL("./questions.json", import.meta.url)));

function report(bank, { label, results, totals, answers }) {
  console.log(`\n${label}\n`);
  console.log(`  ${"".padEnd(30)}${[YES, NO, PERSON].map((o) => o.padStart(16)).join("")}`);
  for (const [check, name] of Object.entries(CHECKS)) {
    console.log(`  ${name.padEnd(30)}${[YES, NO, PERSON].map((o) => String(totals[check][o]).padStart(16)).join("")}`);
  }
  const list = (outcome, full) => {
    for (const r of results) {
      const reasons = Object.keys(CHECKS).filter((c) => r[c]?.[0] === outcome).map((c) => [CHECKS[c], r[c][1].join("; ")]);
      if (!reasons.length) continue;
      const question = bank.questions.find((q) => q.id === r.id);
      console.log(`\n  ${r.id}: ${question.question}`);
      if (full) console.log(`    Answer:  ${answers.get(r.id)?.answer.replace(/\s+/g, " ")}\n    Compare: ${question.goodAnswer}`);
      for (const [name, why] of reasons) console.log(`    ${name} ${why}`);
    }
  };
  console.log(`\n  CLEAR NO`);
  list(NO, false);
  console.log(`\n  FOR A PERSON TO READ`);
  list(PERSON, true);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const files = process.argv.slice(2);
  if (files.length === 0) {
    console.error("Usage: node eval/score.mjs <answers.json> [more-answers.json]");
    process.exit(2);
  }
  const bank = loadBank();
  for (const file of files) report(bank, scoreSet(bank, load(file)));
  console.log("\nThis is a first pass, not a result. Read every answer listed above before you quote a number.");
}
