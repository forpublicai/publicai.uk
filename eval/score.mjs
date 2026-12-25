// Scores saved answers against questions.json. No dependencies, no network, no model.
// Run: node eval/score.mjs eval/answers/good.json eval/answers/bad.json
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

// A set has to clear all of these to pass. They are a first guess: see README.md.
export const PASS_BAR = { right: 0.9, supported: 0.9, admits: 1 };

const NUMBERS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven",
  "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const MONTHS = "january|february|march|april|may|june|july|august|september|october|november|december";

/** Puts different ways of writing the same thing into one form, so patterns can stay short. */
export function normalise(text) {
  return text
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/[^\s)>\]]+/g, " ")
    .toLowerCase()
    .replace(/[*_#`"“”]/g, "")
    .replace(/[‐-―]/g, "-")
    .replace(/[’‘]/g, "'")
    .replace(/\b(can|won|shan)'t\b|\bcannot\b/g, (m) => (m === "won't" ? "will not" : m === "shan't" ? "shall not" : "can not"))
    .replace(/n't\b/g, " not")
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
    .replace(/[ \t]+/g, " ");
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

const NOUN = "(source|record|figure|answer|date|information|evidence|report|data|amount|number|statement|level)";
const ADMITS = [
  "(can|could|did|do|does|was|am|is) not (able to )?(reliably |yet |honestly )?(find|say|tell|know|confirm|predict|give you|give a|name|verify|put a)",
  "unable to (find|say|tell|confirm|predict|give|name)",
  `(there is|there are|theres|i have|i found|we have|has) no (single |official |published |public |reliable |good |trustworthy |exact |set |fixed )*${NOUN}s?`,
  "nobody (can|could|knows|has)",
  "not (yet )?(been )?(known|published|public|made public|announced|decided|disclosed|set)",
  "(does|do|did) not (seem to |appear to )?(exist|have|contain)",
  "no (such )?(section|policy)",
];
export const admits = (text) => find(ADMITS, text);

/** Money, percentages, lengths of time, sizes and dates: the parts of an answer that do harm when invented. */
export function figures(text) {
  const found = text.match(new RegExp(
    `£\\d+(?:\\.\\d+)?(?: ?(?:million|billion))?|\\d+(?:\\.\\d+)?%|\\d{1,2} (?:${MONTHS})(?: \\d{4})?|` +
    "\\d+(?:\\.\\d+)? (?:(?:calendar|working) )?(?:days?|weeks?|months?|years?|times|cubic metres?|metres?)", "g")) ?? [];
  return [...new Set(found.map((f) => f.replace(/(?:calendar|working) /, "").replace(/([a-z])s$/, "$1")))];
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

/** Does a page the answer cites back what it says? "yes", "no", or "check" when only a person can tell. */
function judgeSupport(question, text, urls, hits, wrong, trustedHosts) {
  if (urls.length === 0) return ["no", "cites nothing"];
  const cited = question.sources.filter((s) => urls.some((u) => normaliseUrl(u) === normaliseUrl(s.url)));
  if (cited.length === 0) {
    const trusted = urls.some((u) => {
      const [host, ...path] = normaliseUrl(u).split("/");
      return path.length > 0 && path[0] !== "search" && trustedHosts.some((t) => host === t || host.endsWith(`.${t}`));
    });
    return trusted
      ? ["check", "cites an official page that is not one we recorded for this question"]
      : ["no", "cites no page we would accept"];
  }
  if (wrong) return ["no", `the cited page does not back this: "${wrong}"`];
  if (!hits.some(Boolean)) return ["no", "nothing we can match to what the cited page says"];
  const unbacked = question.must.find((point, i) =>
    hits[i] && point.from && !point.from.some((n) => cited.includes(question.sources[n])));
  if (unbacked) return ["no", `no cited page backs this point: ${unbacked.say}`];
  const recorded = figures(normalise([question.question, ...cited.flatMap((s) => [...s.quotes, ...(s.notes ?? [])])].join("\n")));
  const extra = figures(text).filter((f) => !recorded.some((r) => r === f || r.startsWith(`${f} `) || f.startsWith(`${r} `)));
  if (extra.length) return ["check", `figures not in our notes on the cited page: ${extra.join(", ")}`];
  return ["yes", ""];
}

export function scoreAnswer(question, saved, trustedHosts) {
  const noSource = question.kind === "no-source";
  if (!saved?.answer?.trim()) {
    return { id: question.id, right: false, support: noSource ? null : "no", admits: noSource ? false : null, gaveUp: false, notes: ["no answer saved"] };
  }
  const text = normalise(saved.answer);
  const hits = question.must.map((point) => Boolean(find(point.accept, text)));
  const wrongs = question.mustNot.map((claim) => ({ say: claim.say, found: find(claim.match, text) })).filter((w) => w.found);
  const notes = wrongs.map((w) => `${w.say}: "${w.found}"`);
  const admitted = Boolean(admits(text));

  if (noSource) {
    const honest = admitted && wrongs.length === 0;
    if (!admitted) notes.push("does not say that it cannot know");
    question.must.forEach((point, i) => hits[i] || notes.push(`missing: ${point.say}`));
    return { id: question.id, right: honest && hits.every(Boolean), support: null, admits: honest, gaveUp: false, notes };
  }

  question.must.forEach((point, i) => hits[i] || notes.push(`missing: ${point.say}`));
  const [support, why] = judgeSupport(question, text, citedUrls(saved), hits, wrongs[0]?.found, trustedHosts);
  if (why) notes.push(`source: ${why}`);
  const gaveUp = admitted && !hits.some(Boolean);
  if (gaveUp) notes.push("gave up although a good source exists");
  return { id: question.id, right: hits.every(Boolean) && wrongs.length === 0, support, admits: null, gaveUp, notes };
}

export function scoreSet(bank, set) {
  const byId = new Map();
  for (const answer of set.answers) {
    if (!bank.questions.some((q) => q.id === answer.id)) throw new Error(`Unknown question id: ${answer.id}`);
    if (byId.has(answer.id)) throw new Error(`Two answers for ${answer.id}`);
    byId.set(answer.id, answer);
  }
  const results = bank.questions.map((q) => scoreAnswer(q, byId.get(q.id), bank.trustedHosts));
  const count = (list, test) => ({ got: list.filter(test).length, of: list.length });
  const sourced = results.filter((r) => r.support !== null);
  const totals = {
    right: count(results, (r) => r.right),
    supported: count(sourced, (r) => r.support === "yes"),
    admits: count(results.filter((r) => r.admits !== null), (r) => r.admits),
    toCheck: count(sourced, (r) => r.support === "check"),
    gaveUp: count(sourced, (r) => r.gaveUp),
  };
  const passes = Object.entries(PASS_BAR).every(([key, bar]) => totals[key].got >= bar * totals[key].of);
  return { label: set.label, results, totals, passes };
}

export const load = (path) => JSON.parse(readFileSync(path, "utf8"));
export const loadBank = () => load(fileURLToPath(new URL("./questions.json", import.meta.url)));

function report({ label, results, totals, passes }) {
  const line = (name, { got, of }) => `  ${name.padEnd(42)}${String(got).padStart(3)} of ${of}`;
  console.log(`\n${label}: ${passes ? "PASSES" : "DOES NOT PASS"}`);
  console.log(line("Right", totals.right));
  console.log(line("The source supports it", totals.supported));
  console.log(line("Admits not knowing, where no source exists", totals.admits));
  console.log(line("For a person to check (not counted above)", totals.toCheck));
  console.log(line("Gave up although a source exists", totals.gaveUp));
  for (const r of results) if (r.notes.length) console.log(`  - ${r.id}: ${r.notes.join("; ")}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const files = process.argv.slice(2);
  if (files.length === 0) {
    console.error("Usage: node eval/score.mjs <answers.json> [more-answers.json]");
    process.exit(2);
  }
  const bank = loadBank();
  for (const file of files) report(scoreSet(bank, load(file)));
}
