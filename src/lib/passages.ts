import { CHAT_LIMITS, readBodyText } from "./chat-limits";

// Finds the part of a GOV.UK page or a law that best fits a search, for the model to read beside the
// one-line description a search gives. News is left alone: only its public feed is used.

export const USER_AGENT = "PublicAI-Demo/1.0 (publicai.uk)";

/** For all the pages of one search together, so a slow page never holds up the answer for longer. */
const PASSAGES_TIME_MS = 3000;
/** A law's data starts with a list of changes to it, which alone can pass 100 KB. */
const PAGE_BYTES = 2_000_000;
const MAX_REDIRECTS = 3;
const HOSTS = ["www.gov.uk", "www.legislation.gov.uk"];

/** Every result has one of the two: the passage, or why there is none. */
export type Passage = { passage: string } | { noPassage: string };

const NO_MATCH = { noPassage: "No part of this page fits the search words." };
const NOT_READ = { noPassage: "This page could not be read." };
const TOO_SLOW = { noPassage: "This page took too long to read." };
const OTHER_LAW = { noPassage: "The search asks for a section of another law." };
const ONLY_NAMED = { noPassage: "The search gives the name of this law, not what to find in it." };
const NOT_OPENED = { noPassage: "This page was not opened." };

/** The words of a text that say something about its topic, each in one form for all its endings. */
export type WordsOf = (text: string) => string[];

// ─── Reading a page ──────────────────────────────────────────────────────────

/** The address to read, always over https, or null when it is not on one of the two sites. */
function allowedAddress(address: string, base?: string): URL | null {
  if (!URL.canParse(address, base)) return null;
  const url = new URL(address, base);
  // legislation.gov.uk writes its own addresses with http.
  if (url.protocol === "http:") url.protocol = "https:";
  const isPlain = url.protocol === "https:" && !url.port && !url.username && !url.password;
  return isPlain && HOSTS.includes(url.hostname) ? url : null;
}

/** Follows redirects itself, so that none can lead to another site. */
async function readPage(address: string, signal: AbortSignal): Promise<string> {
  let url = allowedAddress(address);
  for (let hop = 0; url && hop <= MAX_REDIRECTS; hop++) {
    const res: Response = await fetch(url.href, {
      headers: { "User-Agent": USER_AGENT },
      redirect: "manual",
      // Next.js reads a page to its end to cache it, whatever its size.
      cache: "no-store",
      signal,
    });
    if (res.status >= 300 && res.status < 400) {
      void res.body?.cancel().catch(() => {});
      url = allowedAddress(res.headers.get("location") ?? "", url.href);
      continue;
    }
    if (!res.ok) {
      void res.body?.cancel().catch(() => {});
      throw new Error(`The page returned ${res.status}`);
    }
    const text = await readBodyText(res, PAGE_BYTES);
    if (text === null) throw new Error("The page is too large");
    return text;
  }
  throw new Error("The page is not on a site that may be read");
}

// ─── From markup to lines ────────────────────────────────────────────────────

interface Line {
  text: string;
  /** For an item of a list or a row of a table, the line that introduces it. */
  lead?: string;
}

interface Section {
  heading: string;
  /** From 1 to 6 as in HTML, and 0 for the top of a page. Those below belong to the one above. */
  level: number;
  /** The heading without the title of its page. */
  ownHeading: string;
  lines: Line[];
}

const ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", pound: "£", euro: "€", hellip: "…",
  ndash: "–", mdash: "—", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”",
};

function decode(text: string): string {
  return text.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|(\w+));/gi, (all, dec, hex, name) => {
    if (name) return ENTITIES[name] ?? all;
    const code = dec ? Number(dec) : parseInt(hex, 16);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
  });
}

const plain = (markup: string) => decode(markup.replace(/<[^<>]*>/g, "")).replace(/\s+/g, " ").trim();

/** Cuts a text at the end of a word, and shows that it goes on. */
function cut(text: string, max: number): string {
  if (text.length <= max) return text;
  const kept = text.slice(0, max - 2);
  const lastSpace = kept.lastIndexOf(" ");
  return `${kept.slice(0, lastSpace > 0 ? lastSpace : undefined)} …`;
}

/** Splits HTML into sections at its headings, and each section into paragraphs, items and rows. */
function htmlSections(html: string, title: string): Section[] {
  const sections: Section[] = [{ heading: title, ownHeading: title, level: title ? 1 : 0, lines: [] }];
  let lead: string | undefined;
  const pieces = html
    .replace(/<!--[\s\S]*?-->|<(script|style)\b[\s\S]*?<\/\1>/gi, "")
    .replace(/\s+/g, " ")
    .replace(/<\/t[dh]>\s*(?=<t[dh]\b)/gi, " | ")
    // A paragraph inside an item or a cell belongs to it.
    .replace(/(<(?:li|td|th)\b[^>]*>)\s*<p\b[^>]*>/gi, "$1")
    .split(/(?=<(?:h[1-6]|p|li|tr|div|ul|ol|table|blockquote|dt|dd)\b)|<\/(?:h[1-6]|p|ul|ol|table|div)>|<br\b[^>]*>/i);
  for (const piece of pieces) {
    const text = plain(piece);
    if (!text) continue;
    const tag = /^<(\w+)/.exec(piece)?.[1].toLowerCase() ?? "";
    if (/^h[1-6]$/.test(tag)) {
      const heading = title ? `${title}: ${text}` : text;
      sections.push({ heading, ownHeading: text, level: Number(tag[1]), lines: [] });
      lead = undefined;
    } else if (tag === "li" || tag === "tr") {
      sections.at(-1)!.lines.push({ text: tag === "li" ? `- ${text}` : text, lead });
    } else {
      sections.at(-1)!.lines.push({ text });
      lead = text;
    }
  }
  return sections.filter((s) => s.lines.length > 0);
}

/** The text of a law's data. Before it comes a list of changes to the law, and after it notes and other versions. */
const lawText = (xml: string) =>
  xml.replace(/^[\s\S]*<\/ukm:Metadata>/, "").replace(/<(Commentaries|Versions|Resources)\b[\s\S]*$/, "");

const REPEALED = "Repealed for at least some cases, and may still apply to others: ";
const PARTLY_REPEALED = "Parts shown as [repealed: …] may still apply to some cases: ";

// The site goes on showing repealed words that still hold for some cases, and only marks them.

/** Whether a whole section is repealed, as section 21 of the Housing Act 1988 is. Its number is then marked too. */
const isRepealed = (text: string) =>
  (/<P1\b[^>]*>\s*<Pnumber\b[^>]*>([\s\S]*?)<\/Pnumber>/.exec(text)?.[1] ?? "").includes("<Repeal");

/** Puts brackets round the repealed words of a section that still stands without them. */
function showRepeals(text: string): string {
  const open: boolean[] = [];
  return text
    .replace(/<Pnumber\b[^>]*>[\s\S]*?<\/Pnumber>/g, (number) => number.replace(/<\/?Repeal\b[^>]*>/g, ""))
    .replace(/<Repeal\b[^>]*\/>|<Repeal\b[^>]*>|<\/Repeal>/g, (tag) => {
      if (tag.endsWith("/>")) return "";
      if (tag === "</Repeal>") return open.pop() ? "]" : "";
      open.push(tag.includes('RetainText="true"') && !open.includes(true));
      return open.at(-1) ? "[repealed: " : "";
    })
    // One run of words can be marked in several pieces, some holding only dots.
    .replace(/\](\s*)\[repealed: /g, "$1")
    .replace(/\[repealed: [\s.]*\]/g, "");
}

/** The lines of one section of a law, each with its number, as in "(1)" or "(a)". */
function lawLines(text: string): Line[] {
  const lines: Line[] = [];
  let lead: string | undefined;
  let number = "";
  const pieces = text
    // Each row of a table is a line, with its cells kept apart.
    .replace(/<((?:\w+:)?t[dh])\b([^<>]*)\/>/g, "<$1$2></$1>")
    .replace(/<((?:\w+:)?t[dh])\b[^<>]*>[\s\S]*?<\/\1>/g, (cell) => cell.replace(/<\/?Text\b[^<>]*>/g, " "))
    .replace(/<\/(?:\w+:)?t[dh]>\s*(?=<(?:\w+:)?t[dh]\b)/g, " | ")
    .replace(/<(Title|Number|Reference)\b[^>]*>[\s\S]*?<\/\1>|<CommentaryRef\b[^>]*>/g, "")
    // The section's own number is in its heading.
    .replace(/(<P1\b[^>]*>\s*)<Pnumber\b[^>]*>[\s\S]*?<\/Pnumber>/g, "$1")
    .split(/(<Pnumber\b[^>]*>[\s\S]*?<\/Pnumber>)|<\/Text>|(?=<P2\b|<(?:\w+:)?tr\b)/);
  for (const piece of pieces) {
    const words = plain(piece ?? "");
    if (!words) continue;
    if (piece.startsWith("<Pnumber")) {
      number += `(${words}) `;
      continue;
    }
    // Numbered with letters or roman figures: a part of the sentence before the list.
    const isItem = /\([a-z]+\) $/.test(number);
    lines.push({ text: number + words, lead: isItem ? lead : undefined });
    if (!isItem) lead = number + words;
    number = "";
  }
  return lines;
}

// ─── Choosing the passage ────────────────────────────────────────────────────

/** How much each word tells the texts apart: one that is in all of them says little. */
function weigh(words: string[], texts: Set<string>[]): Map<string, number> {
  return new Map(
    words.map((w) => [w, Math.log(1 + texts.length / Math.max(1, texts.filter((t) => t.has(w)).length))])
  );
}

/** Half the words asked for, so that one shared word among many is not taken for an answer. */
const enough = (words: string[]) => Math.max(1, Math.ceil(words.length / 2));

const isOnlyOf = (some: string[], words: string[]) => some.length > 0 && some.every((w) => words.includes(w));

/** What is asked beyond the page's own title, or all of it when the title says it all. */
function beyondTitle(words: string[], title: string[]): string[] {
  const rest = words.filter((w) => !title.includes(w));
  return rest.length > 0 ? rest : words;
}

/** Sentences, for a paragraph too long to give whole. */
const sentences = (line: Line, max: number): Line[] =>
  line.text.length <= max
    ? [line]
    : (line.text.match(/.+?(?:[.;:](?=\s)|$)\s*/g) ?? [line.text]).map((text) => ({ text: text.trim() }));

/** A section's own lines, then those of the sections under it, as far as a passage could reach. */
function withSectionsBelow(sections: Section[], index: number): Line[] {
  const { level, lines } = sections[index];
  const all = [...lines];
  let chars = 0;
  for (const below of sections.slice(index + 1)) {
    if (below.level <= level || chars > CHAT_LIMITS.passageChars) break;
    all.push({ text: below.ownHeading }, ...below.lines);
    chars += below.lines.reduce((sum, l) => sum + l.text.length, 0);
  }
  return all;
}

/**
 * The run of whole lines, from one section and those under it, with the most of the words. Null when none has half of
 * them. With `orStart`, that is for sections already known to fit, which are then read from the top.
 */
function bestPassage(sections: Section[], words: string[], wordsOf: WordsOf, orStart = false): string | null {
  const max = CHAT_LIMITS.passageChars;
  const read = sections.map((section, i) => ({
    heading: section.heading,
    headingWords: new Set(wordsOf(section.heading)),
    isAsked: isOnlyOf(wordsOf(section.ownHeading), words),
    lines: withSectionsBelow(sections, i)
      .flatMap((line) => sentences(line, max / 2))
      .map((line) => ({ ...line, words: new Set(wordsOf(line.text)) })),
  }));
  const weights = weigh(words, read.flatMap((s) => s.lines.map((l) => l.words)));
  // A part headed "Fees" is about fees. That says as much as the rarest word turning up elsewhere.
  const rarest = Math.max(0, ...weights.values());

  let best = { score: 0, text: "" };
  for (const { heading, headingWords, isAsked, lines } of read) {
    const label = heading ? `${cut(heading, 200)}\n` : "";
    for (let start = 0; start < lines.length; start++) {
      if (start > 0 && !words.some((w) => lines[start].words.has(w))) continue;
      const { lead } = lines[start];
      const isMidList = lead !== undefined && lines[start - 1]?.lead === lead;
      let text = label + (isMidList ? `${cut(lead, 300)}\n…\n` : "");
      const covered = new Set(isMidList ? wordsOf(lead) : []);
      let mentions = 0;
      let firstMatchAt: number | undefined;
      let end = start;
      for (; end < lines.length; end++) {
        const line = lines[end];
        // The last two characters are for the mark that the section goes on.
        if (end > start && text.length + line.text.length + 1 > max - 2) break;
        if (words.some((w) => line.words.has(w))) firstMatchAt ??= text.length;
        text += `${line.text}\n`;
        line.words.forEach((w) => covered.add(w));
        mentions += words.filter((w) => line.words.has(w)).length;
      }
      const isIn = (w: string) => covered.has(w) || headingWords.has(w);
      if (!covered.size || (!orStart && words.filter(isIn).length < enough(words))) continue;
      // Words in the text count for most, then in the heading, then how often they come up.
      const score = words.reduce(
        (sum, w) => sum + weights.get(w)! * ((covered.has(w) ? 1 : 0) + (headingWords.has(w) ? 0.5 : 0)),
        // One that comes to the point late may be cut off just as it gets there.
        Math.min(mentions, 10) * 0.02 - ((firstMatchAt ?? 0) > max / 3 ? 0.3 : 0) + (isAsked ? rarest : 0)
      );
      const isFirst = orStart && !best.text;
      if (score > best.score || isFirst) {
        best = { score, text: cut(text.trim() + (end < lines.length ? "\n…" : ""), max) };
      }
    }
  }
  return best.text || null;
}

// ─── GOV.UK ──────────────────────────────────────────────────────────────────

/** Where the different kinds of GOV.UK page keep their text, in the order it is shown. */
const TEXT_FIELDS = [
  "introductory_paragraph", "introduction", "body", "what_you_need_to_know", "need_to_know",
  "more_information", "other_ways_to_apply",
];

/** HTML is given as a string, or as a list with the same text in several formats. */
function htmlOf(value: unknown): string {
  if (typeof value === "string") return value;
  if (!Array.isArray(value)) return "";
  const html = value.find((v) => v?.content_type === "text/html")?.content;
  return typeof html === "string" ? html : "";
}

async function govUkPassage(page: string, query: string, wordsOf: WordsOf, signal: AbortSignal): Promise<Passage> {
  // The page's own data, without the menus around it.
  const address = `https://www.gov.uk/api/content${new URL(page).pathname}`;
  const data = JSON.parse(await readPage(address, signal)) as {
    title?: unknown;
    details?: Record<string, unknown>;
  } | null;
  const details = data?.details ?? {};
  const parts = Array.isArray(details.parts) ? details.parts : [];
  const sections = [
    ...TEXT_FIELDS.flatMap((field) => htmlSections(htmlOf(details[field]), "")),
    ...parts.flatMap((part) => htmlSections(htmlOf(part?.body), String(part?.title ?? ""))),
  ];
  const words = beyondTitle(wordsOf(query), wordsOf(String(data?.title ?? "")));
  const passage = bestPassage(sections, words, wordsOf);
  return passage ? { passage } : NO_MATCH;
}

// ─── legislation.gov.uk ──────────────────────────────────────────────────────

interface Provision {
  number: string;
  title: string;
  address: string;
}

/** The sections, regulations and schedules in a law's list of contents. */
function provisionsIn(xml: string): Provision[] {
  const entries = xml.matchAll(
    /<Contents(?:Item|Schedule)\b([^>]*)>\s*(?:<ContentsNumber\b[^>]*>([\s\S]*?)<\/ContentsNumber>)?\s*<ContentsTitle\b[^>]*>([\s\S]*?)<\/ContentsTitle>/g
  );
  return [...entries].flatMap(([, attributes, number = "", title]) => {
    const address = /\bDocumentURI="([^"]*)"/.exec(attributes)?.[1];
    return address ? [{ number: plain(number).replace(/\.$/, ""), title: plain(title), address: decode(address) }] : [];
  });
}

/** The provision whose title has the most of the words, if any has half of them. */
function provisionAbout(provisions: Provision[], words: string[], wordsOf: WordsOf): Provision | undefined {
  const titles = provisions.map((p) => new Set(wordsOf(p.title)));
  const weights = weigh(words, titles);
  let best: { score: number; provision?: Provision } = { score: 0 };
  titles.forEach((title, i) => {
    const shared = words.filter((w) => title.has(w));
    if (shared.length < enough(words)) return;
    const score = shared.reduce((sum, w) => sum + weights.get(w)!, 0);
    if (score > best.score) best = { score, provision: provisions[i] };
  });
  return best.provision;
}

const LAW_WORD = "(?:act|order|regulations?|rules|measure)";
const YEAR = String.raw`(?:1[2-9]|20)\d\d\b`;
/** A provision's number, which is not a year: "Regulation 2019" is a law. */
const NUMBER = String.raw`(?!${YEAR})\d+[a-z]*\b`;
const SUBSECTIONS = String.raw`(?:\s*\(\w{1,5}\))*`;

/** "Section 21", "s.21", "section 21(1)(b)", "regulation 4A" or "sections 11 and 12", of which the first is read. */
const NUMBERED = new RegExp(
  String.raw`(?<!['’])\b(sections?|regulation|articles?|rule|ss?|reg|art)\.?\s*(${NUMBER})${SUBSECTIONS}` +
    String.raw`(?:\s*(?:,|-|–|\band\b|\bor\b|\bto\b)\s*${NUMBER}${SUBSECTIONS})*`,
  "i"
);
/** The end of a law's name, with its year, which is what tells it from others of that name. */
const LAW_NAME = new RegExp(String.raw`\b${LAW_WORD}(?:\s*\([^()]*\))*\s+${YEAR}`, "i");
/** The same with the year set apart, as in "Act, 1988", "Act (1988)" or "Act of 1988". */
const LOOSE_YEAR = new RegExp(
  String.raw`\b(${LAW_WORD}(?:\s*\((?!\s*${YEAR})[^()]*\))*)[\s,]*(?:\bof\s+)?[([]?\s*(${YEAR})\s*[)\]]?`,
  "gi"
);

/** The search with the names of laws written as the laws themselves write them. */
const tidyNames = (query: string) => query.replace(LOOSE_YEAR, "$1 $2 ").replace(/\s+&\s+/g, " and ").trim();

const letters = (text: string) => ` ${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;

/** Of the laws found, those whose full name is in the search, year included. */
export function lawsNamed(query: string, titles: string[]): Set<string> {
  const asked = letters(tidyNames(query));
  const nameIn = (title: string) => letters(title.replace(/^the\s+/i, ""));
  const named = titles.filter((t) => /\d{4}\s*$/.test(t) && asked.includes(nameIn(t)));
  // "Planning and Energy Act 2008" also holds the name of the Energy Act 2008.
  const isPartOf = (title: string, other: string) =>
    nameIn(other).length > nameIn(title).length && nameIn(other).includes(nameIn(title));
  return new Set(named.filter((t) => !named.some((other) => isPartOf(t, other))));
}

/** Words inside the names of laws that say nothing by themselves. */
const JOINS_NAMES = /^(and|or|of|etc|at|for|to|from)$/i;
/** Others that a name can hold, as in "Unfair Terms in Consumer Contracts", when capitals show it is a name. */
const JOINS_CAPITALS = /^(against|in|on|with)$/;

/** The name of the law in a search, from the words before "Act 1988". Null when it names none with its year. */
function lawNameIn(search: string, wordsOf: WordsOf, ending = LAW_NAME): string | null {
  const end = ending.exec(search);
  if (!end) return null;
  // Regulations can be named after an Act: "The Housing Act 1988 (Assured Tenancies) Regulations 2026".
  const after = search.slice(end.index + end[0].length);
  const longer = new RegExp(String.raw`^\s*\(.*\)\s*${LAW_WORD}\s+${YEAR}`, "i").exec(after)?.[0] ?? "";
  const before = search.slice(0, end.index).split(/\s+/).filter(Boolean);
  // In "eviction Housing Act 1988", capital letters show where the name starts.
  const hasCapitals = /^[("“‘']*\p{Lu}/u.test(before.at(-1) ?? "");
  let start = before.length;
  for (; start > 0; start--) {
    const word = before[start - 1];
    const bare = word.replace(/\W/g, "");
    if (JOINS_NAMES.test(bare)) continue;
    if (hasCapitals) {
      const previous = before[start - 2] ?? "";
      if (JOINS_CAPITALS.test(word) || (word === "the" && previous === "against")) continue;
      // "Late Payment of Commercial Debts" starts with an everyday word, and so do most questions.
      const startsSentence = !previous || /[.?!:;]$/.test(previous);
      if (/^[("“‘']*\p{Lu}/u.test(word) && !/^the$/i.test(bare) && !startsSentence) continue;
      if (/^\p{Ll}/u.test(word)) break;
    }
    if (wordsOf(word).length === 0) break;
  }
  const isJoin = (word = "") => JOINS_NAMES.test(word.replace(/\W/g, "")) || JOINS_CAPITALS.test(word) || word === "the";
  while (isJoin(before[start])) start++;
  return [...before.slice(start), end[0]].join(" ") + longer;
}

/**
 * What to search legislation.gov.uk for, in titles and in texts. Every word has to appear there, and
 * no title holds "section 21", so that is left out. Nor do titles hold what is asked about a law, as
 * in "Housing Act 1988 rent increases".
 */
export function lawSearches(query: string, wordsOf: WordsOf): { title: string; text: string } {
  const tidy = tidyNames(query);
  if (!NUMBERED.test(tidy)) return { title: lawNameIn(tidy, wordsOf) ?? tidy, text: tidy };
  // What is left of "section 21 of the Housing Act 1988" starts with "of the".
  const words = tidy.replace(NUMBERED, " ").split(/\s+/).filter(Boolean);
  const isEmpty = (word: string) => JOINS_NAMES.test(word) || wordsOf(word).length === 0;
  while (words.length > 0 && isEmpty(words[0])) words.shift();
  while (words.length > 0 && isEmpty(words.at(-1)!)) words.pop();
  const text = words.join(" ") || tidy;
  return { title: lawNameIn(tidy.replace(NUMBERED, " the "), wordsOf) ?? text, text };
}

/** An Act named without its year. Only capitals tell it from the verb. */
const ACT_WITHOUT_YEAR = /(?<=\p{Lu}[\p{L}'’-]*\)?\s)Act\b/u;

export interface LawReference {
  /** The law's name, with its year if it was given. Empty when no law is named. */
  law: string;
  /** Such as "section 21(1)", of that law, or of no law when none is named. Empty when there is none. */
  section: string;
  /** A section named beside a law that it isn't said to be in, as in "Did the 2025 Act end section 21?" */
  otherSection: string;
  /** Whether a section named without a law is part of a thing's name, as in "section 21 evictions" */
  isThing: boolean;
  /** The question without the names of laws and the numbers of their sections */
  rest: string;
}

// Each section and law in a question is swapped for one character that no one types, so that the
// words between them can be read.
const FIRST_SECTION = 0xe000;
const FIRST_LAW = 0xe800;
const SECTION = "([\ue000-\ue7ff])";
const LAW = "([\ue800-\uefff])";

/** How a question says that a section is in a law. The surest come first. */
const JOINED: { pattern: RegExp; isLawFirst: boolean }[] = [
  // "section 21 of the Housing Act 1988"
  { pattern: new RegExp(`${SECTION},? (?:of|in|under|from) (?:the )?${LAW}`, "i"), isLawFirst: false },
  // "Housing Act 1988 section 21", "Housing Act 1988 (s.21)"
  { pattern: new RegExp(`${LAW}(?: ?['’]s?)?[ (]*${SECTION}`), isLawFirst: true },
  // "Housing Act 1988, s.21", but not "Since the Renters' Rights Act 2025, section 21 evictions"
  { pattern: new RegExp(`${LAW} ?, ?${SECTION}(?= ?(?:$|[.,;:?!)]|(?:say|mean|and|on|about)\\b))`, "i"), isLawFirst: true },
  // "s.21 Housing Act 1988"
  { pattern: new RegExp(`${SECTION}[ ,(]+${LAW}`), isLawFirst: false },
  // "Under the Equality Act 2010, what does section 20 say?"
  { pattern: new RegExp(`^ ?(?:under|in) (?:the )?${LAW} ?,? what (?:does|do|did|is) ${SECTION}`, "i"), isLawFirst: true },
];

/** Whether a section's number is the start of a thing's name: "section 21 evictions", not "does section 21 apply". */
function isThingNamed(text: string, wordsOf: WordsOf): boolean {
  const [, before = "", next = ""] = new RegExp(`(\\p{L}*) ?${SECTION.replace(/[()]/g, "")} ([\\p{L}-]+)`, "u").exec(text) ?? [];
  if (/^(notice|eviction|agreement|order|claim|possession)s?$/i.test(next)) return true;
  return wordsOf(next).length > 0 && !/^(does|do|did|can|could|will|would|must|should|may)$/i.test(before);
}

/** The law a question names, and the section of it. A search can only be for one, so the first that go together. */
export function lawReference(question: string, wordsOf: WordsOf): LawReference {
  const sections: string[] = [];
  const laws: string[] = [];
  const oneSpace = (text: string) => text.replace(/\s+/g, " ");
  let text = oneSpace(tidyNames(question.replace(/[\ue000-\uefff]/g, " ")));
  text = text.replace(new RegExp(NUMBERED, "gi"), (section) =>
    String.fromCharCode(FIRST_SECTION + sections.push(section) - 1)
  );
  for (const ending of [LAW_NAME, ACT_WITHOUT_YEAR]) {
    for (let name = lawNameIn(text, wordsOf, ending); name; name = lawNameIn(text, wordsOf, ending)) {
      // "The Act 1988" has no name to search for.
      const isNamed = name.includes(" ") && !/^\w+ \d{4}$/.test(name);
      const mark = isNamed ? String.fromCharCode(FIRST_LAW + laws.length) : "";
      const without = oneSpace(text.replace(name, () => ` ${mark} `));
      if (without === text) break; // As in "Housing/Act 1988", which lawNameIn puts a space in.
      if (isNamed) laws.push(name);
      text = without;
    }
  }

  const rest = oneSpace(text.replace(/[\ue000-\uefff]/g, " "));
  const [firstSection = ""] = sections;
  if (laws.length === 0) {
    return { law: "", section: firstSection, otherSection: "", isThing: isThingNamed(text, wordsOf), rest };
  }
  for (const { pattern, isLawFirst } of JOINED) {
    const [, one, two] = pattern.exec(text) ?? [];
    if (!one) continue;
    const [law, section] = isLawFirst ? [one, two] : [two, one];
    return {
      law: laws[law.charCodeAt(0) - FIRST_LAW],
      section: sections[section.charCodeAt(0) - FIRST_SECTION],
      otherSection: "",
      isThing: false,
      rest,
    };
  }
  return { law: laws[0], section: "", otherSection: firstSection, isThing: false, rest };
}

/** Whether a law named without its year, such as "the Housing Act", can be this one. */
export const isShortFor = (name: string, law: string) =>
  !/\d{4}$/.test(name) && letters(law).startsWith(letters(name));

/** A heading that promises only the law's name or start date, such as "Citation and commencement". */
const NAME_OR_START_HEADING =
  /^(?=.*(?:citation|commencement|short title|into (?:force|operation))|title(?:,| and ))(?:(?:short|title|citation|commencement|extent|coming|entry|into|force|operation|and)\b[\s,.]*)+$/i;
/** The same for an article without a heading, where the list of contents gives its first words. */
const NAME_OR_START_TEXT = /^(?:\(?1\)?\s*)?(?:this|these) [\w\s]{1,40}?\b(?:(?:may|shall) be (?:cited|called)|(?:shall |will )?comes? into (?:force|operation))\b/i;
const givesNameOrStart = (title: string) => NAME_OR_START_HEADING.test(title) || NAME_OR_START_TEXT.test(title);
const ASKS_NAME_OR_START =
  /\b(cited?|citation|commence[sd]?|commencement|short title|(?:in|into) (?:force|operation))\b/i;

/**
 * Whether a provision is what was asked for: article 8 in the Human Rights Act 1998 is not its
 * section 8. Those in schedules are numbered apart, and are not looked for.
 */
function isOfKind({ address }: Provision, kind: string): boolean {
  const asked = kind.toLowerCase();
  const name = asked.startsWith("s") ? "section" : asked.startsWith("a") ? "article" : asked === "rule" ? "rule" : "regulation";
  return !address.includes("/schedule") && address.includes(`/${name}/`);
}

/** A law can run to hundreds of pages, so only its list of contents and one section are read. */
async function lawPassage(
  page: string,
  title: string,
  isNamed: boolean,
  search: string,
  wordsOf: WordsOf,
  signal: AbortSignal
): Promise<Passage> {
  const query = tidyNames(search);
  const [, kind = "", askedNumber] = NUMBERED.exec(query) ?? [];
  const number = askedNumber?.toLowerCase();
  // Most laws have a section 21, and each is about something else.
  if (number && !isNamed && LAW_NAME.test(query)) return OTHER_LAW;

  const inTitle = wordsOf(title);
  const words = wordsOf(query.replace(NUMBERED, " "));
  const beyondName = words.filter((w) => !inTitle.includes(w));
  // "Housing Act 1988" asks for the law itself.
  if (!number && isNamed && beyondName.length === 0) return ONLY_NAMED;
  // Without a named law, a number says too little: other words have to fit as well.
  if (number && !isNamed && beyondName.length === 0) return NO_MATCH;
  const asked = number || beyondName.length > 0 ? beyondName : words;

  const law = page.replace(/[?#].*$/, "").replace(/(\/(\d{4}-\d\d-\d\d|enacted|made|created|adopted|english|welsh))+$/, "");
  const provisions = provisionsIn(await readPage(`${law}/contents/data.xml`, signal));
  const chosen = number
    ? provisions.find((p) => p.number.toLowerCase() === number && isOfKind(p, kind))
    : ASKS_NAME_OR_START.test(query)
      ? (provisionAbout(provisions, asked, wordsOf) ?? provisions.find((p) => givesNameOrStart(p.title)))
      : provisionAbout(provisions.filter((p) => !givesNameOrStart(p.title)), asked, wordsOf);
  if (!chosen) return NO_MATCH;

  const text = lawText(await readPage(`${chosen.address}/data.xml`, signal));
  const isGone = isRepealed(text);
  const lines = lawLines(isGone ? text : showRepeals(text));
  const isPartlyGone = !isGone && lines.some((l) => l.text.includes("[repealed: "));
  const mark = isGone ? REPEALED : isPartlyGone ? PARTLY_REPEALED : "";
  const heading = mark + [chosen.number, chosen.title].filter(Boolean).join(". ");
  if (number && !isNamed) {
    const all = new Set([heading, ...lines.map((l) => l.text)].flatMap(wordsOf));
    if (asked.filter((w) => all.has(w)).length < enough(asked)) return NO_MATCH;
  }
  const passage = bestPassage([{ heading, ownHeading: heading, level: 1, lines }], asked, wordsOf, true);
  if (!passage) return NO_MATCH;
  // The repealed words may all come after the part given.
  const showsRepeals = passage.replace(PARTLY_REPEALED, "").includes("[repealed: ");
  return { passage: showsRepeals ? passage : passage.replace(PARTLY_REPEALED, "") };
}

// ─── For a whole search ──────────────────────────────────────────────────────

/**
 * Adds to each result the passage that best fits the search, or a line on why there is none. Never
 * throws: a page that is slow or fails only loses its passage. Logs nothing, as a search may be
 * personal.
 */
export async function addPassages<T extends { title: string; url: string }>(
  query: string,
  results: T[],
  wordsOf: WordsOf
): Promise<(T & Passage)[]> {
  const stop = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeUp = new Promise<Passage>((resolve) => {
    timer = setTimeout(() => {
      resolve(TOO_SLOW);
      stop.abort();
    }, PASSAGES_TIME_MS);
  });

  const named = lawsNamed(query, results.map((r) => r.title));
  const find = async ({ title, url }: T): Promise<Passage> => {
    const page = allowedAddress(url);
    if (!page) return NOT_OPENED;
    if (wordsOf(query).length === 0) return NO_MATCH;
    try {
      return page.hostname === "www.gov.uk"
        ? await govUkPassage(page.href, query, wordsOf, stop.signal)
        : await lawPassage(page.href, title, named.has(title), query, wordsOf, stop.signal);
    } catch {
      return NOT_READ;
    }
  };

  try {
    return await Promise.all(
      results.map(async (result, i) => ({
        ...result,
        ...(i < CHAT_LIMITS.passagesPerSearch ? await Promise.race([find(result), timeUp]) : NOT_OPENED),
      }))
    );
  } finally {
    clearTimeout(timer);
  }
}
