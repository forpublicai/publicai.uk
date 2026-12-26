import { CHAT_LIMITS, readBodyText } from "./chat-limits";
import { LISTED_ELEMENTS, changeMark, isNeededFor, startMark } from "./in-force";
import { CARDINALS, ORDINALS, numeral } from "./numerals";
import { goneLine, isAmongGone, isDead, lawLine, readStanding, repealedLine, withoutRepeal, type Standing } from "./repealed";
import { entryName, entryNumber, partNumber, readSchedule, scheduleIn, scheduleName, swapSchedules, withNumber, withoutSchedule, type Holder, type ScheduleAsked, type ScheduleUnit } from "./schedules";

// Finds the part of a GOV.UK page or a law that best fits a search, for the model to read beside the
// one-line description a search gives. News is left alone: only its public feed is used.

export const USER_AGENT = "PublicAI-Demo/1.0 (publicai.uk)";

/** For all the pages of one search together, so a slow page never holds up the answer for longer. */
const PASSAGES_TIME_MS = 3000;
/** What is kept of one page, and so held in the chat route's memory. In characters for a law. */
const PAGE_BYTES = 2_000_000;
/**
 * What is read of one law, with the list of changes at its start, which is dropped as it arrives. That
 * list is 2 MB of the 2.5 MB of contents of the Town and Country Planning Act 1990.
 */
const LAW_BYTES = 5_000_000;
const MAX_REDIRECTS = 3;
const HOSTS = ["www.gov.uk", "www.legislation.gov.uk"];

/** Every result has one of the two: the passage, or why there is none. */
export type Passage = { passage: string } | { noPassage: string };

const NO_MATCH = { noPassage: "No part of this page fits the search words." };
const NOT_READ = { noPassage: "This page could not be read." };
const TOO_SLOW = { noPassage: "This page took too long to read." };
const OTHER_LAW = { noPassage: "The search asks for a section of another law." };
const OTHER_LAWS_SCHEDULE = { noPassage: "The search asks for a schedule of another law." };
const WHICH_LAW = { noPassage: "The search asks for a schedule by its number, but not of which law." };
const ONLY_NAMED = { noPassage: "The search gives the name of this law, not what to find in it." };
const WHICH_YEAR = { noPassage: "The search names a law without its year, and more than one could be meant." };
const FITS_LESS = { noPassage: "Another of these laws fits the search better." };
const NOT_OPENED = { noPassage: "This page was not opened." };

/**
 * Reasons that say only how our own search went. The rest say something a visitor can use: what a law
 * doesn't have, what to add to the question, or that a page couldn't be read just now.
 */
const ONLY_ABOUT_OUR_SEARCH = [NO_MATCH, OTHER_LAW, OTHER_LAWS_SCHEDULE, ONLY_NAMED, FITS_LESS, NOT_OPENED].map((r) => r.noPassage);
export const isOnlyAboutOurSearch = (noPassage: string) => ONLY_ABOUT_OUR_SEARCH.includes(noPassage);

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

/** A page over the limits. No other page gives this error, so a law can then be read in parts. */
class TooLarge extends Error {}

/** Follows redirects itself, so that none can lead to another site. */
async function openPage(address: string, signal: AbortSignal): Promise<{ res: Response; url: URL }> {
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
    // A busy legislation.gov.uk sends 202 and nothing else, which would read as a law with no words.
    if (res.status !== 200) {
      void res.body?.cancel().catch(() => {});
      throw new Error(`The page returned ${res.status}`);
    }
    return { res, url };
  }
  throw new Error("The page is not on a site that may be read");
}

async function readPage(address: string, signal: AbortSignal): Promise<string> {
  const { res, url } = await openPage(address, signal);
  const isLaw = url.hostname === "www.legislation.gov.uk";
  const text = await (isLaw ? readLaw(res, url.pathname) : readBodyText(res, PAGE_BYTES));
  if (text === null) throw new TooLarge("The page is too large");
  return text;
}

const CHANGES_START = "<ukm:Metadata";
const CHANGES_END = "</ukm:Metadata>";
/**
 * The list is only looked for in this many characters. It started within the first 600 on every real page looked at,
 * and on one without a list each new chunk would mean searching all of the text so far again.
 */
const CHANGES_START_WITHIN = 10_000;

/** Those parts of the list of changes that the page at this path needs, and what may be the first half of one. */
function neededFrom(list: string, path: string): { needed: string; rest: string } {
  let from = 0;
  let needed = "";
  for (const found of list.matchAll(LISTED)) {
    if (isNeededFor(found[0], path)) needed += found[0];
    from = found.index + found[0].length;
  }
  const half = Math.max(...LISTED_ELEMENTS.map((name) => list.lastIndexOf(`<${name}`)));
  return { needed, rest: list.slice(Math.max(from, half >= from ? half : list.length - LONGEST_MARK)) };
}
const LONGEST_MARK = Math.max(...LISTED_ELEMENTS.map((name) => name.length + 1), CHANGES_END.length);
const LISTED = new RegExp(String.raw`<(${LISTED_ELEMENTS.join("|")})\b(?:[^<>]*/>|[^<>]*>[\s\S]*?</\1>)`, "g");

/**
 * A law's data without the list of changes at its start, of which no more than one chunk and one change
 * are held at a time. What the list says on when the law starts, and on when the part of it at this path
 * changes, is put at the end. Null as soon as the whole passes `LAW_BYTES`, or what is kept of it `PAGE_BYTES`.
 */
async function readLaw({ body }: Response, path: string): Promise<string | null> {
  if (!body) return "";
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = "";
  /** Where the list starts in the text. After its end, or without a list, nothing more is looked for. */
  let start = -1;
  let isOver = false;
  let listed = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode() + (listed && `<ukm:Listed>${listed}</ukm:Listed>`);
    bytes += value.byteLength;
    text += decoder.decode(value, { stream: true });
    if (!isOver) {
      // From the start of the text each time, as either mark can be split between two chunks.
      if (start < 0) start = text.slice(0, CHANGES_START_WITHIN).indexOf(CHANGES_START);
      const end = start < 0 ? -1 : text.indexOf(CHANGES_END, start);
      isOver = end >= 0 || (start < 0 && text.length >= CHANGES_START_WITHIN);
      if (start >= 0) {
        const list = neededFrom(text.slice(start, isOver ? end : undefined), path);
        listed += list.needed;
        text = text.slice(0, start) + (isOver ? text.slice(end + CHANGES_END.length) : list.rest);
      }
    }
    if (bytes > LAW_BYTES || text.length + listed.length > PAGE_BYTES) {
      // Not awaited, for the same reason as in readBodyText.
      void reader.cancel().catch(() => {});
      return null;
    }
  }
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
  /** What has to be said before the heading, however long that is */
  mark?: string;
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
  const start = kept.slice(0, lastSpace > 0 ? lastSpace : undefined).replace(/\s*\[repealed:$/, "");
  return `${start} …${endsInRepeal(start) ? "]" : ""}`;
}

/** Whether a text stops before the bracket round its repealed words closes. The law can have brackets of its own. */
function endsInRepeal(text: string): boolean {
  const from = text.lastIndexOf("[repealed: ");
  const count = (bracket: string) => text.slice(from).split(bracket).length;
  return from >= 0 && count("[") > count("]");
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

/** The text of a law's data, without the notes and other versions that come after it. */
const lawText = (xml: string) => xml.replace(/<(Commentaries|Versions|Resources|ukm:Listed)\b[\s\S]*$/, "");

const REPEALED = "Repealed for at least some cases, and may still apply to others: ";
const PARTLY_REPEALED = "Parts shown as [repealed: …] may still apply to some cases: ";

// The site goes on showing repealed words that still hold for some cases, and only marks them.

/** Whether a whole section is repealed, as section 21 of the Housing Act 1988 is. Its number is then marked too. */
const isRepealed = (text: string) =>
  (/<P1\b[^>]*>\s*<Pnumber\b[^>]*>([\s\S]*?)<\/Pnumber>/.exec(text)?.[1] ?? "").includes("<Repeal");

// Each stands for one end of a bracket round repealed words, until the text has been split up. No one types them.
const REPEAL_START = "\uf8f0";
const REPEAL_END = "\uf8f1";

/** Gives each piece of a text its own marks, where its repealed words run on from one piece to the next. */
function markEach(pieces: string[]): string[] {
  let isOpen = false;
  return pieces.map((piece) => {
    const text = (isOpen ? REPEAL_START : "") + piece;
    isOpen = text.lastIndexOf(REPEAL_START) > text.lastIndexOf(REPEAL_END);
    return (text + (isOpen ? REPEAL_END : ""))
      // One run of words can be marked in several pieces, some holding only dots.
      .replace(/\uf8f1(\s*)\uf8f0/g, "$1")
      .replace(/\uf8f0[\s.]*\uf8f1/g, "");
  });
}

const withBrackets = (text: string) => text.replaceAll(REPEAL_START, "[repealed: ").replaceAll(REPEAL_END, "]");

/** Marks the repealed words of a section that still stands without them. */
function showRepeals(text: string): string {
  const open: boolean[] = [];
  return text
    .replace(/<Pnumber\b[^>]*>[\s\S]*?<\/Pnumber>/g, (number) => number.replace(/<\/?Repeal\b[^>]*>/g, ""))
    .replace(/<Repeal\b[^>]*\/>|<Repeal\b[^>]*>|<\/Repeal>/g, (tag) => {
      if (tag.endsWith("/>")) return "";
      if (tag === "</Repeal>") return open.pop() ? REPEAL_END : "";
      open.push(tag.includes('RetainText="true"') && !open.includes(true));
      return open.at(-1) ? REPEAL_START : "";
    });
}

/**
 * The lines of one section of a law, each with its number, as in "(1)" or "(a)". An article in a
 * schedule has no number of its own there, only those of its paragraphs.
 */
function lawLines(text: string, isArticleInSchedule = false): Line[] {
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
    .replace(/(<P1\b[^>]*>\s*)<Pnumber\b[^>]*>[\s\S]*?<\/Pnumber>/g, isArticleInSchedule ? "$&" : "$1")
    .split(/(<Pnumber\b[^>]*>[\s\S]*?<\/Pnumber>)|<\/Text>|(?=<P2\b|<(?:\w+:)?tr\b)/);
  const texts = markEach(pieces.map((piece) => plain(piece ?? "")));
  for (const [i, words] of texts.entries()) {
    if (!words) continue;
    if (pieces[i].startsWith("<Pnumber")) {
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
    : markEach((line.text.match(/.+?(?:[.;:]\uf8f1?(?=\s)|$)\s*/g) ?? [line.text]).map((text) => text.trim()))
        .filter(Boolean)
        .map((text) => ({ text }));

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
const bestPassage = (sections: Section[], words: string[], wordsOf: WordsOf, orStart = false): string | null =>
  bestRun(sections, words, wordsOf, orStart)?.text ?? null;

/** The same with the section it is from, and whether it is all of that. */
function bestRun(
  sections: Section[],
  words: string[],
  wordsOf: WordsOf,
  orStart: boolean
): { text: string; index: number; isWhole: boolean } | null {
  const max = CHAT_LIMITS.passageChars;
  const read = sections.map((section, i) => ({
    mark: section.mark ?? "",
    heading: section.heading,
    headingWords: new Set(wordsOf(section.heading)),
    isAsked: isOnlyOf(wordsOf(section.ownHeading), words),
    lines: withSectionsBelow(sections, i)
      .flatMap((line) => sentences(line, max / 2))
      .map(({ text, lead }) => ({ text: withBrackets(text), lead: lead && withBrackets(lead) }))
      .map((line) => ({ ...line, words: new Set(wordsOf(line.text)) })),
  }));
  const weights = weigh(words, read.flatMap((s) => s.lines.map((l) => l.words)));
  // A part headed "Fees" is about fees. That says as much as the rarest word turning up elsewhere.
  const rarest = Math.max(0, ...weights.values());

  let best = { score: 0, text: "", index: 0, isWhole: false };
  for (const [index, { mark, heading, headingWords, isAsked, lines }] of read.entries()) {
    const label = heading ? `${mark}${cut(heading, 200)}\n` : "";
    for (let start = 0; start < lines.length; start++) {
      if (start > 0 && !words.some((w) => lines[start].words.has(w))) continue;
      const { lead } = lines[start];
      // The first item of a list says little without the line before it.
      if (lead !== undefined && lines[start - 1]?.text === lead) continue;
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
        const all = text.trim() + (end < lines.length ? "\n…" : "");
        best = { score, text: cut(all, max), index, isWhole: start === 0 && end === lines.length && all.length <= max };
      }
    }
  }
  return best.text ? best : null;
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
  /** The titles of what it is in, the nearest last. A group of sections is smaller than a part or chapter. */
  headings: { title: string; isGroup: boolean }[];
  isInSchedule: boolean;
  /** Whether the site made its title up from the first words of its text. */
  isTitleMadeUp: boolean;
}

interface ContentsEntry {
  /** Such as "Part", "Chapter", "Pblock" for a group of sections, "Item" or "Schedule" */
  kind: string;
  address: string;
  number: string;
  title: string;
  isNumberMadeUp: boolean;
  isTitleMadeUp: boolean;
  above: ContentsEntry[];
}

/** Everything in a law's list of contents, each with what it is in. */
function contentsEntries(xml: string): ContentsEntry[] {
  const entries: ContentsEntry[] = [];
  let open: ContentsEntry[] = [];
  const tags = xml.matchAll(
    /<Contents(Number|Title)\b([^>]*)(?<!\/)>([\s\S]*?)<\/Contents\1>|<(\/?)Contents(?!Number|Title)(\w*)\b([^>]*)>/g
  );
  for (const [, field, fieldAttributes, text, isEnd, kind, attributes] of tags) {
    if (field) {
      const entry = open.at(-1);
      const isMadeUp = fieldAttributes.includes('Generated="true"');
      if (entry && field === "Number") Object.assign(entry, { number: plain(text), isNumberMadeUp: isMadeUp });
      else if (entry) Object.assign(entry, { title: plain(text), isTitleMadeUp: isMadeUp });
    } else if (isEnd) {
      open = open.slice(0, -1);
    } else if (!attributes.endsWith("/")) {
      const address = decode(/\bDocumentURI="([^"]*)"/.exec(attributes)?.[1] ?? "");
      const entry = { kind, address, number: "", title: "", isNumberMadeUp: false, isTitleMadeUp: false, above: open };
      entries.push(entry);
      open = [...open, entry];
    }
  }
  return entries;
}

/** The sections, regulations and schedules in a law's list of contents. */
const provisionsIn = (entries: ContentsEntry[]): Provision[] =>
  entries
    .filter(({ kind, address, title }) => /^(Item|Schedule)$/.test(kind) && address && title)
    .map(({ number, title, address, isTitleMadeUp, above }) => ({
      number: number.replace(/\.$/, ""),
      title,
      address,
      // The first is the title of the law itself.
      headings: above.filter((e) => e.kind && e.title).map((e) => ({ title: e.title, isGroup: !/^(Part|Chapter)$/.test(e.kind) })),
      isInSchedule: above.some((e) => e.kind === "Schedule"),
      isTitleMadeUp,
    }));

/** An article of an agreement that a schedule sets out, as in the Human Rights Act 1998. */
interface ScheduleArticle {
  number: string;
  title: string;
  address: string;
  /** The number of its schedule, or nothing when the law has only one. */
  schedule: string;
  /** Where it is, as in "Schedule 1: The Articles, Part II: The First Protocol". */
  place: string;
  /** Whether its heading is that of a whole article, and not "Article 4 — paragraphs 4 and 5". */
  isWhole: boolean;
  /** The part of its schedule it is in, as "2" for "Part II" */
  part?: string;
  /** The protocol it is in, as in "The First Protocol". Nothing when it is in the agreement itself. */
  protocol?: string;
  /** What else has this number, when the search didn't say which it means */
  note?: string;
}

const ARTICLE_HEADING = /^article\s+(\d+[a-z]*|[ivxl]+)\b[.:]?\s*(.*)$/i;

/** What follows the number in a heading that only mentions an article: "Article 5(1)(f) of the Convention" */
const ONLY_MENTIONS = /^(?:\(\w+\)\s*)+of\b/;
/** The name of a protocol and nothing more, as a heading: "The First Protocol" */
const PROTOCOL_HEADING = /^(?:the\s+)?(?:\w+\s+protocol|protocol\s+(?:no\.?\s*)?\w+)$/i;

/** The number of an article from its heading, as asked for: "3" for "Article 3" and "Article III". */
function articleNumber(heading: string): string | undefined {
  const number = ARTICLE_HEADING.exec(heading)?.[1];
  return number && numeral(number);
}

/** The articles with one number in a law's schedules. Each is a part, chapter or heading there, not an item. */
function scheduleArticles(entries: ContentsEntry[], number: string): ScheduleArticle[] {
  // A number or title the site made up is the first words of the text.
  const numberOf = (e: ContentsEntry) => (e.isNumberMadeUp ? "" : e.number);
  const titleOf = (e: ContentsEntry) => (e.isTitleMadeUp ? "" : e.title);
  const found = entries.flatMap((entry) => {
    const { address, above } = entry;
    const [ownNumber, title] = [numberOf(entry), titleOf(entry)];
    const inSchedule = above.slice(above.findIndex((e) => e.kind === "Schedule"));
    if (!address || !above.some((e) => e.kind === "Schedule")) return [];
    // The number can stand in the title: "Article 2. Definitions".
    const isTitled = !ownNumber;
    const heading = isTitled ? title : ownNumber;
    const [, written, rest] = ARTICLE_HEADING.exec(heading) ?? [];
    if (articleNumber(heading) !== number || ONLY_MENTIONS.test(rest)) return [];
    const isOfProtocol = /^of the \w+ protocol$/i.test(rest);
    const names = inSchedule.map((e) => [smallLetters(numberOf(e)), titleOf(e)].filter(Boolean).join(": "));
    const isWhole = !rest || isOfProtocol || (isTitled && /^\p{Lu}/u.test(rest));
    return [{
      number: `Article ${written}`,
      title: !isTitled ? title : isWhole ? rest : "",
      address,
      schedule: numeral(numberOf(inSchedule[0]).replace(/\bschedule\b/i, "").trim()),
      place: [...names, isOfProtocol ? smallLetters(rest.replace(/^of /i, "")) : ""].filter(Boolean).join(", "),
      isWhole,
      part: inSchedule.map((e) => partIn(numberOf(e))).findLast((part) => part !== undefined),
      protocol: isOfProtocol
        ? smallLetters(rest.replace(/^of the/i, "The"))
        : inSchedule.slice(1).map(titleOf).findLast((title) => PROTOCOL_HEADING.test(title)),
    }];
  });
  return found.filter((a, i) => found.findIndex((b) => b.address === a.address) === i);
}

/** "SCHEDULE 1" as "Schedule 1", and "PART II" as "Part II" */
const smallLetters = (heading: string) =>
  heading.replace(/\b[A-Z]{3,}\b/g, (word) => (/^[IVXL]+$/.test(word) ? word : word[0] + word.slice(1).toLowerCase()));

const LAW_WORD = "(?:act|order|regulations?|rules|measure)";
const YEAR = String.raw`(?:1[2-9]|20)\d\d\b`;
/** A provision's number, as in "21", "4A" or "3.7A1". It is not a year: "Regulation 2019" is a law. */
const NUMBER = String.raw`(?!${YEAR})\d[a-z\d]*(?:\.\d[a-z\d]*)*\b(?!\.\d)`;
const SUBSECTIONS = String.raw`(?:\s*\(\w{1,5}\))*`;

/** "Section 21", "s.21", "section 21(1)(b)", "regulation 4A", "rule 3.4" or "sections 11 and 12", of which the first is read. "Paragraph S.1" is of a schedule. */
const NUMBERED = new RegExp(
  String.raw`(?<!['’]|\b(?:para(?:graph)?|class)\.?\s+(?=s\.\d))\b(sections?|regulation|articles?|rule|ss?|reg|art)\.?\s*(${NUMBER})${SUBSECTIONS}` +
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

/** "A1P1", or "article 1 P1", as lawyers write article 1 of the First Protocol */
const SHORT_PROTOCOL = /\ba(?:rt(?:icle)?\.?\s*)?(\d{1,2})[\s,-]*p(\d{1,2})\b/gi;

/** The main planning Act, as planners write it. Alone, "the TCPA" can also be an association. */
const SHORT_PLANNING_ACT = new RegExp(
  String.raw`\bTCPA(?=\s+1990\b|[\s,(]+${NUMBERED.source})|(?<=${NUMBERED.source}[\s,(]+(?:(?:of|in|under|from)\s+)?(?:the\s+)?)TCPA\b(?!\s+\d)`,
  "gi"
);

/** The Order on what can be built without planning permission. Hardly anyone writes its whole name. */
const SHORT_BUILDING_ORDER =
  /(?:\btown and country planning[\s(]{1,4})?(?:\(|\b)general permitted development\b[\s()]{0,4}(?:england\b[\s()]{0,4})?order 2015\b|\bGPDO[\s,(]{0,4}2015\b\)?/gi;
const BUILDING_ORDER = "Town and Country Planning (General Permitted Development) (England) Order 2015";
/** "Pt 1" for "Part 1" */
const SHORT_PART = new RegExp(String.raw`\bpts?\b\.?\s*(?=(?:\d{1,3}[a-z]{0,2}|[ivx]+)\b)`, "gi");

/** The search with the names of laws, and of their parts, written as the laws themselves write them. */
const tidyNames = (query: string) =>
  yearBesideName(query.replace(SHORT_PLANNING_ACT, "Town and Country Planning Act")).replace(LOOSE_YEAR, "$1 $2 ").replace(SHORT_PROTOCOL, "article $1 Protocol $2").replace(/\s+&\s+/g, " and ").replace(SHORT_BUILDING_ORDER, BUILDING_ORDER).replace(SHORT_PART, "Part ").trim();

const letters = (text: string) => ` ${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;

/** Of the laws found, those whose full name is in the search, year included. */
export function lawsNamed(query: string, titles: string[]): Set<string> {
  const asked = letters(tidyNames(query));
  const nameIn = (title: string) => letters(withoutRepeal(title).replace(/^the\s+/i, ""));
  const named = titles.filter((t) => /\d{4}\s*$/.test(withoutRepeal(t)) && asked.includes(nameIn(t)));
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
  const hasSection = NUMBERED.test(tidy);
  // Without a law, "schedule 1 offence" says more than "offence".
  const hasSchedule = !hasSection && (LAW_NAME.test(tidy) || ACT_WITHOUT_YEAR.test(tidy)) && scheduleIn(tidy) !== null;
  if (!hasSection && !hasSchedule) return { title: lawNameIn(tidy, wordsOf) ?? tidy, text: tidy };
  const without = (by: string) => (hasSection ? tidy.replace(NUMBERED, by) : withoutSchedule(tidy, by));
  // What is left of "section 21 of the Housing Act 1988" starts with "of the".
  const words = without(" ").split(/\s+/).filter(Boolean);
  const isEmpty = (word: string) => JOINS_NAMES.test(word) || wordsOf(word).length === 0;
  while (words.length > 0 && isEmpty(words[0])) words.shift();
  while (words.length > 0 && isEmpty(words.at(-1)!)) words.pop();
  const text = words.join(" ") || tidy;
  return { title: lawNameIn(without(" the "), wordsOf) ?? text, text };
}

/** An Act named without its year. Only capitals tell it from the verb. */
const ACT_WITHOUT_YEAR = /(?<=\p{Lu}[\p{L}'’-]*\)?\s(?:etc\.?\s)?)Act\b/u;

// ─── Where an article is ─────────────────────────────────────────────────────

// The Human Rights Act 1998 has the articles of a Convention and of its protocols, each numbered from
// 1. So the protocol, part or schedule that a question names is as much a part of the number as in "3A".

const A_NUMERAL = String.raw`(?:\d{1,2}|[ivx]+|${CARDINALS.join("|")})\b`;
const AN_ORDINAL = String.raw`(?:${ORDINALS.join("|")}|\w+(?:teenth|ieth)|\d{1,2}(?:st|nd|rd|th))`;
const A_PLACE = new RegExp(
  String.raw`\b(?:(${AN_ORDINAL})\s+(?:(?:additional|optional)\s+)?protocol\b|protocol\s+(?:(?:no\.?|number)\s*)?(${A_NUMERAL})` +
    // A hospital has protocols too, so one without a number has to be a thing with articles.
    String.raw`|(additional\s+protocol\b|(?<=\bart(?:icle)?\.?\s*\d+,?\s+(?:of|in|to|under|from)\s+(?:(?:the|its|a)\s+)?)protocols?\b)` +
    String.raw`|part\s+(${A_NUMERAL})|(${AN_ORDINAL})\s+schedule\b|sch(?:edule)?\b\.?\s*(\d{1,2}[a-z]?)\b)`,
  "gi"
);

interface Place {
  /** The number of the protocol, and empty for one named without it */
  protocol?: string;
  part?: string;
  schedule?: string;
}

/** The place that a match of A_PLACE names, from its groups */
function placeFrom([nth, number, unnumbered, part, nthSchedule, schedule]: (string | undefined)[]): Place {
  const protocol = nth ?? number;
  if (protocol || unnumbered) return { protocol: protocol ? numeral(protocol) : "" };
  return part ? { part: numeral(part) } : { schedule: numeral(nthSchedule ?? schedule ?? "") };
}

/** Several places as one, with the first protocol, part and schedule of them */
const together = (places: Place[]): Place => Object.assign({}, ...places.toReversed());

const placeIn = (text: string) => together([...text.matchAll(A_PLACE)].map((match) => placeFrom(match.slice(1, 7))));

const partIn = (text: string) => placeIn(text).part;

/** A place as a search gives it after the article: "of Part 2 of Schedule 1", "of Protocol 1" */
const placeName = ({ protocol, part, schedule }: Place): string =>
  [
    part && `of Part ${part}`,
    schedule && `of Schedule ${schedule}`,
    protocol === "" ? "of the Protocol" : protocol && `of Protocol ${protocol}`,
  ]
    .filter(Boolean)
    .join(" ");

// In a question, each place is swapped for one character, as sections and laws are.
const FIRST_PLACE = 0xf000;
const PLACE = "[\uf000-\uf3ff]";
const JOINS = "(?:of|in|to|under|from)";
/** Places that are said together, as in "Part II of Schedule 1" */
const PLACES = `${PLACE}(?:[\\s,(]+(?:(?:${JOINS}|and)\\s+)?(?:the\\s+)?${PLACE})*`;

/** A text without the places marked in it, so that "article 3 of the First Protocol to the Act" is "article 3 of the Act". */
const dropPlaces = (text: string) =>
  text
    .replace(new RegExp(`\\b(${JOINS}\\s+)(?:the\\s+)?${PLACES}\\s+${JOINS}\\s+`, "gi"), "$1")
    .replace(new RegExp(`${PLACES}\\s+${JOINS}\\s+`, "gi"), "of ")
    .replace(new RegExp(`(?:[\\s,(]+\\b|^)${JOINS}\\s+(?:the\\s+)?${PLACES}[),]*`, "gi"), " ")
    .replace(new RegExp(`\\s*[(,]?\\s*${PLACES}\\)?`, "gi"), " ")
    .trim();

/** The same for a text with nothing marked. */
export const withoutPlaces = (text: string) =>
  dropPlaces(text.replace(/[\uf000-\uf3ff]/g, " ").replace(A_PLACE, String.fromCharCode(FIRST_PLACE)));

// ─── Laws named loosely ──────────────────────────────────────────────────────

// A section of the wrong law looks right to the model, so a year is only filled in by these rules.
// Anything else named without its year gets no section:
// 1. A year said before the name counts: "the 1988 Housing Act".
// 2. A name in YEARS means that one law.
// 3. Several Housing Acts are in use. Sections 8 and 21 of "the Housing Act" are those of 1988, which
//    landlords use to end a tenancy.
// 4. Those two sections with no law, in a question about renting, are of the same Act.
// 5. A section in WELL_KNOWN, asked for with the law's name, is of the Act given there.
// 6. In the planning mode, a section in PLANNING_SECTIONS with no law is of the Act of 1990.
// 7. Any other name is looked up on legislation.gov.uk, and means the one Act of that name that still
//    stands, if there is only one: see "Acts looked up by name" below.

/** The Act that sections 8 and 21 are known from */
const RENTING_ACT = "Housing Act 1988";
/** It ends section 21 of the Act above, so a question about both is hardly ever about its own section 21. */
const CHANGES_RENTING = "Renters' Rights Act 2025";
/** The Act that holds most planning law for England and Wales. Scotland and Northern Ireland have their own. */
const PLANNING_ACT = "Town and Country Planning Act 1990";

/** A name without its year, the same whatever its capitals and apostrophes */
const bareName = (name: string) => letters(name.replace(/['’]/g, "")).trim();
const isLaw = (name: string | undefined, law: string) => name !== undefined && bareName(name) === bareName(law);

/**
 * Laws people name without a year. No other law of the same name is one they could mean: the Equality
 * Act 2006 set up a commission, and the older Data Protection Acts are repealed. Names that several
 * Acts in use share are in WELL_KNOWN instead.
 */
const YEARS = new Map(
  [
    "Consumer Rights Act 2015",
    "Data Protection Act 2018",
    "Equality Act 2010",
    "Freedom of Information Act 2000",
    "Human Rights Act 1998",
    PLANNING_ACT,
    "Protection from Eviction Act 1977",
    CHANGES_RENTING,
    "Tenant Fees Act 2019",
  ].map((law) => [bareName(law.slice(0, -5)), law])
);

interface WellKnown {
  /** The Act that is meant */
  law: string;
  /** The numbers of its sections that are known by the law's name alone */
  sections: string[];
  /** The years of the others of that name that are in use */
  otherYears: string[];
  /** What the sections of the same numbers in those others are about */
  otherSubjects: RegExp;
  /** Where the name means another law */
  elsewhere: RegExp;
}

const NORTHERN_IRELAND = /\b(?:northern (?:ireland|irish)|n\.?i\.?(?= law\b)|belfast)\b/i;
const SCOTLAND_OR_NI = /\b(?:northern (?:ireland|irish)|n\.?i\.?(?= law\b)|belfast|scotland|scottish|scots)\b/i;

/**
 * Names that several Acts in use share, with the few sections people ask for by that name alone.
 * There are 13, and no more should be added: any other number gets no section, only a note that the
 * year is missing. Each is what people know the name for, and the section with that number in the
 * other Acts is either missing or about something hardly anyone asks for by number. Section 1 of the
 * Employment Rights Acts isn't here: that of 2025, on guaranteed hours, is in the news.
 */
const WELL_KNOWN: WellKnown[] = [
  {
    // 94: the right not to be unfairly dismissed. In the 2025 Act, a strategy for enforcement.
    // 98: whether a dismissal was fair. In the 2025 Act, a power to enter homes.
    // 111: taking a dismissal to a tribunal, and the time limit. In the 2025 Act, notices of underpayment.
    law: "Employment Rights Act 1996",
    sections: ["94", "98", "111"],
    otherYears: ["2025"],
    otherSubjects: /\b(?:underpa(?:id|y\w*)|enforcement|warrants?)\b/i,
    elsewhere: NORTHERN_IRELAND,
  },
  {
    // 8: orders on who a child lives with and sees. In the 2004 Act, on the Children's Commissioner's yearly report.
    // 17: help for children in need. In the 2004 Act, on councils' plans for children's services.
    // 20: a council looking after a child, often with the parents' agreement. In the 2004 Act, on joint area reviews.
    // 31: care and supervision orders. In the 2004 Act, on safeguarding boards in Wales, and repealed.
    // 47: a council's duty to look into harm to a child. In the 2004 Act, on when some powers end.
    law: "Children Act 1989",
    sections: ["8", "17", "20", "31", "47"],
    otherYears: ["2004"],
    otherSubjects: /\b(?:commissioner(?:['’]?s)?|area reviews?|safeguarding boards?|lscbs?|young people['’]?s plans?)\b/i,
    elsewhere: SCOTLAND_OR_NI,
  },
  {
    // 1: what theft is. In the 1978 Act, on getting services by deception, and repealed.
    // 8 and 9: robbery and burglary. The 1978 Act has only seven sections.
    law: "Theft Act 1968",
    sections: ["1", "8", "9"],
    otherYears: ["1978"],
    otherSubjects: /\b(?:decepti\w*|deceiv\w*|obtain\w* services|making off|without pay\w*)\b/i,
    elsewhere: SCOTLAND_OR_NI,
  },
  {
    // 11: the landlord's duty to repair. In the 1987 Act, on enforcing rights against a buyer of the building.
    // 20: consulting tenants on the cost of major works. In the 1987 Act, on what words in it mean.
    // Not 18, 19 or 21: section 18 of the 1927 Act, on repairs at the end of a lease, section 19 of it, on
    // a landlord's consent, and section 21 of the 1987 Act, on appointing a manager, are well known too.
    law: "Landlord and Tenant Act 1985",
    sections: ["11", "20"],
    otherYears: ["1927", "1954", "1987", "1988"],
    otherSubjects: /\b(?:first refusal|purchasers?|new landlord)\b/i,
    elsewhere: SCOTLAND_OR_NI,
  },
];

export const withoutYear = (law: string) => law.replace(/ \d{4}$/, "");
/** The entry for a law named without its year, if it is one of those names. */
const wellKnownFor = (name: string) => WELL_KNOWN.find(({ law }) => isLaw(name, withoutYear(law)));

/** The Act that a section is known from, when its law is named without the year: rule 5. */
export function lawOfWellKnown(name: string, section: string): string | undefined {
  const [, kind = "", number = ""] = NUMBERED.exec(section) ?? [];
  const known = wellKnownFor(name);
  return /^s/i.test(kind) && known?.sections.includes(number) ? known.law : undefined;
}

/** A law's name without its year, if that is one of the names in WELL_KNOWN. */
export const sharedName = (law: string): string | undefined => {
  const known = wellKnownFor(withoutYear(law));
  return known && withoutYear(known.law);
};

/** "Landlord and Tenant Act section 11 (1987)", or "section 11 (1987) of" it, for each of those names and its years */
const YEAR_APART = WELL_KNOWN.map(({ law, otherYears }) => {
  const name = withoutYear(law).replaceAll(" ", "\\s+");
  const year = String.raw`[\s,(\[]+(${[law.slice(-4), ...otherYears].join("|")})\b[)\]]?`;
  return {
    after: new RegExp(String.raw`\b(${name})([\s,:(]+${NUMBERED.source}\)?)${year}`, "gi"),
    before: new RegExp(String.raw`(${NUMBERED.source})${year}(\s+(?:of|in|under|from)\s+(?:the\s+)?${name})\b`, "gi"),
  };
});

/** A text with such a year put beside the name, where it says which Act is meant. */
const yearBesideName = (text: string) =>
  YEAR_APART.reduce(
    (tidy, { after, before }) => tidy.replace(after, "$1 $5$2").replace(before, "$1$5 $4"),
    text.replace(/\s+&\s+/g, " and ")
  );

const ENGLAND_OR_WALES = /\b(?:england|english|wales|welsh)\b/i;

const isLastPlaceIn = (questions: string[], place: RegExp): boolean => {
  const last = questions.findLast((question) => place.test(question) || ENGLAND_OR_WALES.test(question));
  return last !== undefined && place.test(last);
};

/** Whether the place last spoken of in these questions is one where a name in WELL_KNOWN means another law. */
export function isAskedFromElsewhere(questions: string[], name: string): boolean {
  const known = wellKnownFor(name);
  return known !== undefined && isLastPlaceIn(questions, known.elsewhere);
}

/** Whether a law is the planning Act of 1990, and these questions are about a place it doesn't cover. */
export const isPlanningElsewhere = (law: string, questions: string[]) =>
  isPlanningAct(law) && isLastPlaceIn(questions, SCOTLAND_OR_NI);

const NEW_ACT = /\b(?:new|newer|newest|latest|recent|old|older|other|previous|former) (?:act|law|legislation|one|version)\b/i;

/** Whether a question that names no law, asked after one that did, turns to another Act of that name. */
export const turnsToOtherAct = (question: string, name: string): boolean => {
  const known = wellKnownFor(name);
  return known !== undefined && [NEW_ACT, known.otherSubjects, known.elsewhere].some((said) => said.test(question));
};

/** A question with "the 2025 Act" written out, when an Act of that year has the name spoken of before. */
export function withActOfYear(question: string, law: string): string {
  const known = wellKnownFor(withoutYear(law));
  if (!known) return question;
  const years = [known.law.slice(-4), ...known.otherYears].join("|");
  return question.replace(
    new RegExp(String.raw`\b(the|that) (${years}) (?:act|one|law|version)\b`, "gi"),
    (_, the, year) => `${the} ${withoutYear(known.law)} ${year}`
  );
}

const oneSpace = (text: string) => text.replace(/\s+/g, " ");
const ANY_NUMBERED = new RegExp(NUMBERED, "gi");
const ANY_ACT = new RegExp(String.raw`\bact\b( ${YEAR})?`, "gi");
const YEAR_FIRST = new RegExp(String.raw`^(${YEAR}) (.+)$`);
/** Before a year, these make it a date: "In 1988 Housing Act tenancies began". */
const BEFORE_DATE =
  /\b(in|since|from|by|until|till|before|after|during|january|february|march|april|may|june|july|august|september|october|november|december)$/i;
/** What comes before a name in small letters, to tell "the children act" from "children act" */
const BEFORE_NAME = new RegExp(String.raw`(?:\b(?:the|of|under|in|from)(?: [\w'’]+)?|${NUMBERED.source})[ ,(:]*$`, "i");
/** "The party wall act" in small letters is a name after these words, when it isn't "can the council act on this?" */
const RIGHT_BEFORE_NAME = /(?:^|\s)(?:the|under|of)\s*$/i;
const CAN_ACT = /\b(?:can|could|should|shall|must|may|might|will|would|do|does|did|to|how|when|why|if|that|because)\s+the\s*$/i;
const ENDS_ACTING =
  /^\s*(?:$|[.,;:?!)]|(?:on|as|for|if|when|while|against|to|in|at|before|after|without|with|within|under|upon|now|like|unless|because|about|over|and|or|alone|together|(?!(?:app|comp|re|imp|supp)ly\b)\w+ly)\b)/i;
/** What someone did, as in "the criminal act" */
const A_DEED = /\b(?:criminal|unlawful|illegal|wrongful|sexual|violent|deliberate|negligent|terrorist|physical|actual|entire|first|final|old|relevant)\s+act$/i;

/** Whether "act" in small letters ends the name of a law, from the words around it. */
const isNameInSmallLetters = (before: string, name: string, after: string) =>
  /\s/.test(name) && RIGHT_BEFORE_NAME.test(before) && !A_DEED.test(name) && !(CAN_ACT.test(before) && ENDS_ACTING.test(after));

/** "party wall act" as "Party Wall Act" */
const inCapitals = (name: string) =>
  name.replace(/[\p{L}'’]+/gu, (word) => (JOINS_NAMES.test(word) || JOINS_CAPITALS.test(word) || word === "the" ? word : word[0].toUpperCase() + word.slice(1)));

const EARLIER_ONE = /\b(old|older|previous|former|earlier|original|first)$/i;

/** The text with the year of each Act that rules 1 and 2 settle, and which of them rule 2 did. */
function withYears(query: string, wordsOf: WordsOf): { text: string; assumed: Set<string> } {
  const text = oneSpace(tidyNames(query));
  const assumed = new Set<string>();
  const hasSection = NUMBERED.test(text) || scheduleIn(text) !== null;
  let done = "";
  let from = 0;
  for (const { 0: act, 1: year, index } of text.matchAll(ANY_ACT)) {
    const end = index + act.length;
    const piece = text.slice(from, end);
    from = end;
    const name = year ? null : lawNameIn(swapSchedules(piece.replace(ANY_NUMBERED, " the "), () => " the "), wordsOf, /\bact$/i);
    if (!name || !piece.endsWith(name)) {
      done += piece;
      continue;
    }
    const before = piece.slice(0, -name.length);
    const [, yearFirst, nameAfter] = YEAR_FIRST.exec(name) ?? [];
    const isDate = BEFORE_DATE.test(before.trim());
    if (yearFirst && !isDate) {
      done += `${before}${nameAfter} ${yearFirst}`;
      continue;
    }
    const only = EARLIER_ONE.test(before.trim()) ? undefined : YEARS.get(bareName(nameAfter ?? name));
    const law = only === PLANNING_ACT && SCOTLAND_OR_NI.test(text) ? undefined : only;
    if (law) assumed.add(law);
    // With capitals, it can be told from the verb.
    const isBesideName =
      BEFORE_NAME.test(before) ||
      new RegExp(`^[ ,(:]*${NUMBERED.source}`, "i").test(text.slice(end)) ||
      /^[ ,(:]*\0/.test(swapSchedules(text.slice(end), () => "\0")) || /\0[ ,(:]*$/.test(swapSchedules(before, () => "\0"));
    const isShared = hasSection && isBesideName;
    const shared = isShared ? sharedName(nameAfter ?? name) : undefined;
    const asWritten = nameAfter ?? name;
    const isSmall = !yearFirst && !ACT_WITHOUT_YEAR.test(name) && sharedName(name) === undefined;
    const written =
      law ?? shared ?? (bareName(asWritten) === "housing act" ? "Housing Act"
        : isSmall && isNameInSmallLetters(before, name, text.slice(end)) ? inCapitals(name) : asWritten);
    done += `${before}${yearFirst ? `${yearFirst} ` : ""}${written}`;
  }
  return { text: done + text.slice(from), assumed };
}

/** Section 8 or 21, but not article 8 or section 21A */
function isRentingSection(section: string): boolean {
  const [, kind = "", number = ""] = NUMBERED.exec(section) ?? [];
  return /^s/i.test(kind) && /^(8|21)$/.test(number);
}

const RENTING =
  /\b(landlords?|landlady|landladies|tenan(t|ts|cy|cies)|rent(s|ed|ing|al|ers?)?|evict\w*|lettings?|shorthold|lodgers?|repossess\w*)\b/i;
/** Laws of their own, with a section 8 or 21 that a question about a home could mean */
const NOT_THAT_ACT =
  /\b(police|warrants?|pace|vouchers?|commercial|business|scotland|scottish|northern ireland|equality|discriminat\w*|act)\b/i;

/** Whether a question is about renting a home, so that rule 4 holds for it and those that follow. */
export const isAboutRenting = (question: string) => RENTING.test(question);
/** Whether a law is the one that ends section 21 of the Housing Act 1988. */
export const isRentersRightsAct = (law: string) => isLaw(law, CHANGES_RENTING);
/** Section 8 of the Misuse of Drugs Act 1971 is on what goes on in someone's premises. */
const DRUGS = /\b(drugs?|cannabis)\b/i;

export interface LawReference {
  /** The law's name, with its year if it was given. Empty when no law is named. */
  law: string;
  /** Such as "section 21(1)", of that law, or of no law when none is named. Empty when there is none. */
  section: string;
  /** A section named beside a law that it isn't said to be in, as in "Did the 2025 Act end section 21?" */
  otherSection: string;
  /** Whether the year in `law` was left out, and is the one that name nearly always means */
  isYearAssumed: boolean;
  /** Whether `law` is named without its year in words that point to another Act than the well-known one */
  isOtherAct: boolean;
  /** Whether words beside `law`, named without its year, say which Act of that name is meant: "the old Highways Act" */
  isOldOrNew: boolean;
  /** Every law the question names with its year */
  dated: string[];
  /**
   * Set when `law` is only known from the section's number, as in "a section 21 notice". It is
   * "likely" when just the subject says so: a law named earlier in the conversation comes first.
   */
  byNumber?: "certain" | "likely";
  /** The law the question names beside a section known by its number. Empty when it names none. */
  lawBeside: string;
  /** Whether a section named without a law is part of a thing's name, as in "section 21 evictions" */
  isThing: boolean;
  /** Where the question says an article is, such as "of Protocol 1". Empty when it doesn't. */
  place: string;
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
const JOINED: { pattern: RegExp; isLawFirst: boolean; isForArticles?: boolean; isForSchedules?: boolean }[] = [
  // "section 21 of the Housing Act 1988"
  { pattern: new RegExp(`${SECTION},? (?:of|in|under|from) (?:the )?${LAW}`, "i"), isLawFirst: false },
  // "Schedule 2 to the Housing Act 1988"
  { pattern: new RegExp(`${SECTION},? to (?:the )?${LAW}`, "i"), isLawFirst: false, isForSchedules: true },
  // "Housing Act 1988 section 21", "Housing Act 1988 (s.21)"
  { pattern: new RegExp(`${LAW}(?: ?['’]s?)?[ (]*${SECTION}`), isLawFirst: true },
  // "Housing Act 1988, s.21" or "Housing Act 1988: s.21", but not "Since the Renters' Rights Act 2025, section 21 evictions"
  { pattern: new RegExp(`${LAW} ?[,:] ?${SECTION}(?= ?(?:$|[.,;:?!)]|(?:say|mean|and|on|about)\\b))`, "i"), isLawFirst: true },
  // "s.21 Housing Act 1988"
  { pattern: new RegExp(`${SECTION}[ ,(]+${LAW}`), isLawFirst: false },
  // "Under the Equality Act 2010, what does section 20 say?"
  { pattern: new RegExp(`^ ?(?:under|in) (?:the )?${LAW} ?,? what (?:does|do|did|is) ${SECTION}`, "i"), isLawFirst: true },
  // "article 2 right to life in the Human Rights Act", but not "article 6 of the UK GDPR and the Human Rights Act"
  {
    pattern: new RegExp(
      `${SECTION}[ ,(:–-]+(?:the )?(?:right|freedom|prohibition|protection|abolition|no punishment)\\b(?: [\\p{L}'’-]+,?){0,8}?\\)? (?:in|of|under|from) (?:the )?${LAW}`,
      "iu"
    ),
    isLawFirst: false,
    isForArticles: true,
  },
  // "What does the Human Rights Act say in article 2 about education?"
  { pattern: new RegExp(`${LAW} (?:say|says|said) (?:in|under) ${SECTION}`, "i"), isLawFirst: true, isForArticles: true },
];
const isArticle = (section: string) => /^a/i.test(section);
/** As it is written by scheduleName */
const isSchedule = (section: string) => section.startsWith("Schedule ");

/** Whether a section's number is the start of a thing's name: "section 21 evictions", not "does section 21 apply". */
function isThingNamed(text: string, wordsOf: WordsOf): boolean {
  const [, before = "", next = ""] = new RegExp(`(\\p{L}*) ?${SECTION.replace(/[()]/g, "")} ([\\p{L}-]+)`, "u").exec(text) ?? [];
  if (/^(notice|eviction|agreement|order|claim|possession)s?$/i.test(next)) return true;
  return wordsOf(next).length > 0 && !/^(does|do|did|can|could|will|would|must|should|may)$/i.test(before);
}

/** "What does the Housing Act 1988 say about section 21?" An Act that changes others may mean theirs. */
const SAYS_ABOUT = new RegExp(`${LAW} (?:say|says|said) (?:about|on|in) ${SECTION}(?= ?(?:$|[.,;:?!)]))`, "i");
/** "Section 21 under the Renters' Rights Act 2025", or that Act and then "section 21 is banned" */
const CHANGED_BY = new RegExp(
  `${SECTION},? (?:under|from) (?:the )?${LAW}|${LAW}(?: ?['’]s?)?[ (]*${SECTION}(?! ?(?:$|[.,;:?!)]|(?:say|says|mean|means|cover|covers|about|on)\\b))`,
  "i"
);

/** What follows a section that is known by its number: "section 21 notice". Possession alone can be of drugs. */
const KNOWN_THING = /^ (?:notices?|evictions?|possession (?:orders?|claims?|notices?|proceedings|hearings?))\b/i;
/** What follows one that isn't: "section 8 of my contract", "section 8 order" */
const OTHER_THING = /^,? (?:of|in (?:my|our|the|this|his|her|their|an?)|orders?|warrants?|agreements?|housing|vouchers?)\b/i;
const IN_A_CONTRACT = /\b(?:agreement|contract|lease)(?:['’]s)?,?(?: says?)?(?: in)? $/i;

const EVICTING = /\b(evict\w*|repossess\w*)\b/i;
/** "Can my landlord use section 21?" */
const USED = /\b(?:us(?:e[ds]?|ing)|serv(?:e[ds]?|ing)|issu(?:e[ds]?|ing)|rel(?:y|ies|ied|ying) on)(?: me| us)?(?: an?)? $/i;

/**
 * Sections of the planning Act that people know by number, and what each is called for. Others that
 * planners know are of other Acts: a section 38 or 278 agreement is under the Highways Act 1980.
 */
const PLANNING_SECTIONS = new Map([
  ["73", /^ (?:planning )?(?:applications?|permissions?|consents?|approvals?)\b/i],
  ["78", /^ (?:planning )?appeals?\b/i],
  ["106", /^ (?:(?:planning|legal|affordable) )?(?:agreements?|obligations?|contributions?|payments?|money|funds?|funding|deals?|homes?|housing)\b/i],
  ["171B", /^ (?:time limits?|immunity)\b/i],
  ["191", /^ (?:lawful (?:development|use) )?certificates?\b/i],
  ["192", /^ (?:lawful (?:development|use) )?certificates?\b/i],
  ["215", /^ (?:(?:untidy|enforcement) )?(?:land |site )?notices?\b/i],
]);
/** What a section of some other law can be called for, as in "section 78 notice" for a dangerous building */
const ANY_THING = /^,? (?:of|agreements?|appeals?|applications?|certificates?|charges?|claims?|consents?|inquir(?:y|ies)|interviews?|licen[cs]es?|notices?|offences?|orders?|warrants?)\b/i;
/** Another law, named too loosely to be read as one: "under the highways act" */
const UNDER_ANOTHER = /^(?: [\p{L}-]+){1,2},? (?:under|of|in|from) (?:the )?(?:[\p{L}-]+ ){1,6}(?:act|order|regulations|rules)\b/iu;
/** What a section with no law could be about, when the planning Act isn't meant */
const NOT_PLANNING = /\b(?:act|order|regulations|rules|bill|code|highways?|building control|dangerous|homeless\w*|police|pace)\b/i;

/** The section that rule 6 ties to the planning Act, if the question has one. */
function planningSection(text: string, sections: string[], laws: string[]): { section: string; byNumber: "certain" | "likely" } | undefined {
  if (SCOTLAND_OR_NI.test(text)) return undefined;
  for (const [i, section] of sections.entries()) {
    const [, kind = "", number = ""] = NUMBERED.exec(section) ?? [];
    const thing = /^s/i.test(kind) ? PLANNING_SECTIONS.get(number.toUpperCase()) : undefined;
    if (!thing) continue;
    const at = text.indexOf(String.fromCharCode(FIRST_SECTION + i));
    const after = text.slice(at + 1);
    if (thing.test(after)) {
      const [, under] = new RegExp(`^(?: [\\p{L}-]+){1,3},? (?:under|of|in|from) (?:the )?${LAW}`, "iu").exec(after) ?? [];
      const isOfOther = under ? !isLaw(laws[under.charCodeAt(0) - FIRST_LAW], PLANNING_ACT) : UNDER_ANOTHER.test(after);
      if (!isOfOther) return { section, byNumber: "certain" };
    } else if (laws.length > 0) {
      if (laws.every((law) => isLaw(law, PLANNING_ACT))) return { section, byNumber: "certain" };
    } else if (!ANY_THING.test(after) && !NOT_PLANNING.test(text) && !IN_A_CONTRACT.test(text.slice(0, at)) && !OTHER_THING.test(after)) {
      return { section, byNumber: "likely" };
    }
  }
}

/** The section 8 or 21 that rule 4 ties to its Act, if the question has one. */
function sectionByNumber(
  text: string,
  sections: string[],
  laws: string[],
  isRentingTalk: boolean
): { section: string; byNumber: "certain" | "likely" } | undefined {
  const isOfRenting = (law: string) =>
    [RENTING_ACT, CHANGES_RENTING, "Housing Act"].some((name) => isLaw(law, name));
  for (const [i, section] of sections.entries()) {
    const at = text.indexOf(String.fromCharCode(FIRST_SECTION + i));
    const after = text.slice(at + 1);
    if (!isRentingSection(section) || OTHER_THING.test(after)) continue;
    if (KNOWN_THING.test(after)) {
      // "A section 21 notice under the Landlord and Tenant Act 1987" is something else.
      const [, under] = new RegExp(`^(?: \\p{L}+){1,2} (?:under|of|in|from) (?:the )?${LAW}`, "iu").exec(after) ?? [];
      if (!under || isOfRenting(laws[under.charCodeAt(0) - FIRST_LAW])) return { section, byNumber: "certain" };
    } else if (laws.length > 0) {
      if (laws.every(isOfRenting)) return { section, byNumber: "certain" };
    } else if (!NOT_THAT_ACT.test(text) && !IN_A_CONTRACT.test(text.slice(0, at))) {
      const isEviction = EVICTING.test(text) || (isAboutRenting(text) && USED.test(text.slice(0, at)));
      if (isEviction) return { section, byNumber: "certain" };
      if ((isRentingTalk || isAboutRenting(text)) && !DRUGS.test(text)) return { section, byNumber: "likely" };
    }
  }
}

/**
 * Where an article is, and the question without that and without its laws and sections. Only a place
 * joined to the article or its law counts: "article 8 of the Human Rights Act" isn't in "Part 7 of the
 * Housing Act 1996", nor in "Part 36" of anything.
 */
function placeAndRest(
  marked: string,
  places: { written: string; place: Place }[],
  law: string | undefined,
  article: string | undefined,
  lawAt: (mark?: string) => string | undefined,
  sectionAt: (mark?: string) => string | undefined
): { place: string; rest: string } {
  const placeAt = (mark: string) => places[mark.charCodeAt(0) - FIRST_PLACE];
  const own: Place[] = [];
  const rest = marked.replace(new RegExp(PLACES, "gi"), (run, at: number) => {
    const before = marked.slice(0, at);
    const after = marked.slice(at + run.length);
    const inRun = (run.match(new RegExp(PLACE, "g")) ?? []).map((mark) => placeAt(mark).place);
    const [, sectionBefore] = new RegExp(`${SECTION}[\\s,(:-]*(?:${JOINS}\\s+)?(?:the\\s+)?$`, "i").exec(before) ?? [];
    const [, lawAfter] = new RegExp(`^\\)?,?\\s*(?:${JOINS}\\s+)?(?:the\\s+)?${LAW}`, "i").exec(after) ?? [];
    const [, sectionAfter] = new RegExp(`^[\\s,:)-]*(?:the\\s+)?${SECTION}`, "i").exec(after) ?? [];
    const [, lawBefore] = new RegExp(`${LAW}[\\s,(]*$`).exec(before) ?? [];
    const isOwn = () => {
      if (sectionBefore && sectionAt(sectionBefore) !== article) return false;
      if (lawAfter) return lawAt(lawAfter) === law;
      if (sectionBefore) return true;
      if (sectionAfter) return sectionAt(sectionAfter) === article;
      // Hardly any other law has numbered protocols.
      if (inRun.some((place) => place.protocol)) return true;
      return lawBefore !== undefined && lawAt(lawBefore) === law && /^\)?\s*(?:$|[.,;:?!)])/.test(after);
    };
    if (!isOwn()) return run.replace(new RegExp(PLACE, "g"), (mark) => placeAt(mark).written);
    own.push(...inRun);
    return " ";
  });
  return { place: placeName(together(own)), rest: oneSpace(rest.replace(/[\ue000-\uefff]/g, " ")) };
}

/** Before a name, "the new Employment Rights Act". After it, "Employment Rights Act (from 2025)". */
const OTHER_BEFORE =
  /\b(?:new|newer|newest|latest|recent|recently passed|updated|revised|upcoming|old|older|previous|former|earlier|original|first|second|other)(?: uk)? $/i;
/** "Labour's Employment Rights Act" is the new one, but "the council's Highways Act powers" are just its own. */
const WHOSE_ACT = /(?:['’]s|s['’])(?: uk)? $/i;
/** After it, in the same sentence: "that just passed", "that came in this year", "in force yet" */
const CAME_IN = "(?:passed|c[ao]me (?:in|into force)|coming (?:in|into force)|brought in|introduced|enacted|bec[ao]me law)";
const LATELY = "(?:recently|lately|(?:earlier )?(?:last|this) (?:year|month|week|spring|summer|autumn|winter))";
const RECENT_AFTER = new RegExp(
  String.raw`^[^.?!]*\b(?:(?:just|only just|recently|newly|now) (?:been )?${CAME_IN}|${CAME_IN} (?:just |only |by \w+ |by the government )?${LATELY}|(?:in force|in effect|${CAME_IN}|started|begun|law) yet)\b`,
  "i"
);
const yearAfter = (years: string[]) =>
  new RegExp(String.raw`^[^.?!]{0,20}?[ ,(]*(?:\b(?:of|from|made in|passed in|introduced in|came in)|[,(]) ?(?:${years.join("|")})\b`, "i");

/** Whether the words around a law's name say that it is an older or a newer one, or one of these years. `laws` are swapped for marks in `text`. */
const isOldOrNewIn = (text: string, laws: string[], name: string, years: string[]): boolean =>
  laws.some((law, i) => {
    if (!isLaw(law, name)) return false;
    const [before, after = ""] = text.split(String.fromCharCode(FIRST_LAW + i));
    return OTHER_BEFORE.test(before) || (wellKnownFor(name) !== undefined && WHOSE_ACT.test(before)) || RECENT_AFTER.test(after) || yearAfter(years).test(after);
  });

/** Whether a question means another Act than the one its name is best known for. */
function meansOtherAct(text: string, laws: string[], name: string, known: WellKnown): boolean {
  if (laws.some((law) => /\d{4}$/.test(law) && isLaw(withoutYear(law), name))) return true;
  return turnsToOtherAct(text, name) || isOldOrNewIn(text, laws, name, known.otherYears);
}

/**
 * The law a question names, and the section of it. A search can only be for one, so the first that go
 * together. `isRentingTalk` says that the questions before it were about renting, and `isPlanning`
 * that it was asked in the planning mode.
 */
export function lawReference(question: string, wordsOf: WordsOf, { isRentingTalk = false, isPlanning = false } = {}): LawReference {
  const sections: string[] = [];
  const laws: string[] = [];
  const { text: named, assumed } = withYears(question.replace(/[\ue000-\uf3ff]/g, " "), wordsOf);
  const hasArticle = [...named.matchAll(ANY_NUMBERED)].some(([section]) => isArticle(section));
  const places: { written: string; place: Place }[] = [];
  const markPlace = (written: string, ...groups: (string | undefined)[]) =>
    String.fromCharCode(FIRST_PLACE + places.push({ written, place: placeFrom(groups) }) - 1);
  let marked = (hasArticle ? named.replace(A_PLACE, markPlace) : named).replace(ANY_NUMBERED, (section) =>
    String.fromCharCode(FIRST_SECTION + sections.push(section) - 1)
  );
  // Beside a section, a schedule is only mentioned.
  if (sections.length === 0) {
    const others = scheduleIn(marked);
    marked = swapSchedules(marked, (written) => {
      const schedule = scheduleIn(written)!;
      const isFirst = sections.length === 0;
      return ` ${String.fromCharCode(FIRST_SECTION + sections.push(scheduleName(isFirst ? others! : schedule)) - 1)} `;
    });
    if (sections.length > 0) marked = oneSpace(withoutSchedule(marked));
  }
  for (const ending of [LAW_NAME, ACT_WITHOUT_YEAR]) {
    for (let name = lawNameIn(marked, wordsOf, ending); name; name = lawNameIn(marked, wordsOf, ending)) {
      // "The Act 1988" has no name to search for.
      const isNamed = name.includes(" ") && !/^\w+ \d{4}$/.test(name);
      const mark = isNamed ? String.fromCharCode(FIRST_LAW + laws.length) : "";
      const without = oneSpace(marked.replace(name, () => ` ${mark} `));
      if (without === marked) break; // As in "Housing/Act 1988", which lawNameIn puts a space in.
      if (isNamed) laws.push(name);
      marked = without;
    }
  }
  const text = dropPlaces(marked);

  const [firstSection = ""] = sections;
  const lawAt = (mark = "") => laws[mark.charCodeAt(0) - FIRST_LAW];
  const sectionAt = (mark = "") => sections[mark.charCodeAt(0) - FIRST_SECTION];
  const found: LawReference = {
    law: laws[0] ?? "",
    section: "",
    otherSection: "",
    isYearAssumed: assumed.has(laws[0]),
    isOtherAct: false,
    isOldOrNew: laws.length > 0 && (NEW_ACT.test(text) || isOldOrNewIn(text, laws, laws[0], [YEAR])),
    dated: laws.filter((law) => /\d{4}$/.test(law) && !assumed.has(law)),
    lawBeside: "",
    isThing: false,
    ...placeAndRest(marked, places, laws[0], sections.find(isArticle), lawAt, sectionAt),
  };
  // Without an article, only a protocol says enough: "and in the First Protocol?"
  const { protocol } = placeIn(named);
  if (!hasArticle && protocol) found.place = placeName({ protocol });

  const shared = laws.find((law) => wellKnownFor(law));
  const known = shared && wellKnownFor(shared);
  if (known) found.isOtherAct = meansOtherAct(text, laws, shared, known);
  /** Rule 5. When the question means another Act of that name, the year stays missing. */
  const wellKnown = (name: string, section: string): LawReference | undefined => {
    const law = found.isOtherAct ? undefined : lawOfWellKnown(name, section);
    return law ? { ...found, law, section, isYearAssumed: true } : undefined;
  };

  const joined = JOINED.flatMap(({ pattern, isLawFirst, isForArticles, isForSchedules }) => {
    const match = pattern.exec(text);
    if (!match) return [];
    const [law, section] = isLawFirst ? [match[1], match[2]] : [match[2], match[1]];
    if (isForArticles && !isArticle(sectionAt(section))) return [];
    if (isForSchedules && !isSchedule(sectionAt(section))) return [];
    return [{ law: lawAt(law), section: sectionAt(section), words: match[0] }];
  }).find(({ law, section, words }) => {
    if (!isLaw(law, CHANGES_RENTING) || !isRentingSection(section)) return true;
    // Matched again in the whole text, as what comes after counts.
    const changed = CHANGED_BY.exec(text);
    return !changed || !(words.includes(changed[1] ?? changed[4]) && words.includes(changed[2] ?? changed[3]));
  });
  if (joined) {
    const { law, section } = joined;
    if (law === "Housing Act" && isRentingSection(section)) {
      return { ...found, law: RENTING_ACT, section, isYearAssumed: true };
    }
    const ofWellKnown = wellKnown(law, section);
    if (ofWellKnown) return ofWellKnown;
    const where = placeAndRest(marked, places, law, section, lawAt, sectionAt);
    return { ...found, ...(isArticle(section) && where), law, section, isYearAssumed: assumed.has(law) };
  }

  const ofPlanning = isPlanning ? planningSection(text, sections, laws) : undefined;
  if (ofPlanning) {
    const [lawBeside = ""] = laws.filter((law) => !isLaw(law, PLANNING_ACT)).concat(laws);
    return { ...found, ...ofPlanning, law: PLANNING_ACT, isYearAssumed: false, lawBeside };
  }
  const byNumber = sectionByNumber(text, sections, laws, isRentingTalk);
  if (byNumber) {
    const [named = ""] = laws.filter((law) => !isLaw(law, RENTING_ACT) && law !== "Housing Act").concat(laws);
    const lawBeside = named === "Housing Act" ? RENTING_ACT : named;
    return { ...found, ...byNumber, law: RENTING_ACT, isYearAssumed: false, lawBeside };
  }
  // "Section 1 of the new Employment Rights Act" gets the note that the year is missing.
  if (found.isOtherAct && laws.length === 1 && sections.length === 1) return { ...found, section: firstSection };
  const [, saysMark, aboutMark] = SAYS_ABOUT.exec(text) ?? [];
  const says = lawAt(saysMark);
  const about = sectionAt(aboutMark);
  const saysWellKnown = says && about ? wellKnown(says, about) : undefined;
  if (saysWellKnown) return saysWellKnown;
  const isOwn = [...YEARS.values()].some((law) => isLaw(says, law)) && !isLaw(says, CHANGES_RENTING);
  if (isLaw(says, RENTING_ACT) || (isOwn && !isRentingSection(about))) {
    return { ...found, law: says, section: about, isYearAssumed: assumed.has(says) };
  }
  // A question about a schedule and one law means that law's, unless the law is known for changing another.
  if (isSchedule(firstSection) && laws.length === 1 && !isLaw(laws[0], CHANGES_RENTING)) return { ...found, section: firstSection };
  if (laws.length === 0) return { ...found, section: firstSection, isThing: isThingNamed(text, wordsOf) };
  return { ...found, otherSection: firstSection };
}

/**
 * A search with the year of a law it names loosely, as in "Housing Act 1988 section 21 notice" for
 * "Housing Act section 21 notice". One that has a year already, or names no law, stays as it is: what
 * only the question can tell is settled before the search. With `isSettled`, that was done, so a name
 * still without a year is one that rule 5 must not fill in.
 */
export function withLawYear(query: string, wordsOf: WordsOf, isSettled = false): string {
  if (LAW_NAME.test(tidyNames(query))) return query;
  const { law, section, otherSection, byNumber, place, rest } = lawReference(query, wordsOf);
  if (byNumber || !LAW_NAME.test(law) || (isSettled && (sharedName(law) || isLaw(law, PLANNING_ACT)))) return query;
  // A place of another law, left beside the article, would look like its own.
  const isOfArticle = isArticle(section || otherSection);
  const words = isOfArticle ? withoutPlaces(rest) : rest;
  return [law, section, isOfArticle && place, ...words.split(" ").filter((word) => wordsOf(word).length > 0)].filter(Boolean).join(" ");
}

/**
 * A search made in the planning mode, with the planning Act's name when it is for one of the sections
 * known by number. Null when it is for a section of a law it doesn't name: many laws have a section
 * 106, and each is about something else.
 */
export function withPlanningAct(query: string, wordsOf: WordsOf): string | null {
  const { law, section, byNumber, rest } = lawReference(query, wordsOf, { isPlanning: true });
  if (!law) return section ? null : query;
  if (!byNumber || !isLaw(law, PLANNING_ACT) || LAW_NAME.test(tidyNames(query))) return query;
  return [law, section, ...rest.split(" ").filter((word) => wordsOf(word).length > 0)].join(" ");
}

/** A law's name without its year or place: "Party Wall Act" for "Party Wall etc. Act 1996", but not without "(Amendment)" */
const plainName = (name: string) =>
  bareName(withoutYear(name.replace(/^the\s+/i, "").replace(/\((?:England|Wales|Scotland|Northern Ireland)[^()]*\)/gi, " ").replace(/\betc\b\.?/gi, " ").trim()));

/**
 * Of the laws a search found, those that it is of use to show beside other sources: the one it names,
 * or else those of that name with some text or a reason that helps. When it names none, those with
 * text come first in the same way.
 */
export function lawsOfUse<T extends { title: string }>(query: string, results: (T & Passage)[], wordsOf: WordsOf): (T & Passage)[] {
  const says = (result: T & Passage) => "passage" in result || !isOnlyAboutOurSearch(result.noPassage);
  const { law, dated, isYearAssumed } = lawReference(query, wordsOf);
  if (!law) return results.some((r) => "passage" in r) ? results.filter(says) : results;
  const exact = lawsNamed(query, results.map((r) => r.title));
  if (exact.size > 0) return results.filter((r) => exact.has(r.title));
  const isOfName = (title: string, name: string) => {
    const [year] = /\d{4}$/.exec(name) ?? [];
    if (!year) return plainName(title) === plainName(name);
    // "General Permitted Development Order 2015" leaves out the start of the name.
    const inTitle = wordsOf(title);
    return title.includes(year) && wordsOf(withoutYear(name)).every((word) => inTitle.includes(word));
  };
  // "Town and Country Planning Act" can be the Scottish one of 1997 too.
  const names = [isYearAssumed ? withoutYear(law) : law, ...dated];
  return results.filter((r) => says(r) && names.some((name) => isOfName(r.title, name)));
}

// ─── Acts looked up by name ──────────────────────────────────────────────────

/**
 * The Act a search names without its year, when legislation.gov.uk has to say which it is. Null for
 * the names that the rules above are for, which they leave without a year only for a reason.
 */
export function actToLookUp(query: string, wordsOf: WordsOf): string | null {
  if (LAW_NAME.test(tidyNames(query))) return null;
  const { law, byNumber } = lawReference(query, wordsOf);
  if (byNumber || !/\sact$/i.test(law) || sharedName(law) || isLaw(law, "Housing Act")) return null;
  return isLaw(law, withoutYear(PLANNING_ACT)) ? null : law;
}

/**
 * What to search titles for, to be given every Act of that name. In quotation marks, only those words
 * in that order fit: the words alone are in hundreds of titles. An Act for Scotland or Northern
 * Ireland says so in its name, and only matters for someone who asks from there.
 */
export function titlesOfAct(name: string, isElsewhere: boolean): string {
  const start = name.replace(/\betc\b/gi, " ").replace(/[^\p{L}\p{N}'’]+/gu, " ").trim().replace(/^the\s+|\s+act$/gi, "");
  const ends = ["act", "etc act", ...(isElsewhere ? ["scotland act", "northern ireland act", "northern ireland order"] : [])];
  return ends.map((end) => `"${start} ${end}"`).join(" OR ");
}

/** How the site ends the title of an Act that is wholly repealed: "(repealed 5.11.1993)" */
const REPEALED_TITLE = /\s*\(repealed(?:\s+(\d{1,2})\.(\d{1,2})\.(\d{4}))?\)\s*$/i;
/** The same with anything else in the brackets, as for one repealed only in part */
const SAYS_REPEALED = /\s*\([^()]*\brepealed\b.*\)\s*$/i;

/**
 * Whether any of an Act may still stand, from what the site's list says of it. An Act that was wholly
 * repealed before February 1991 has no other text there than the one first passed. Local Acts mostly
 * don't either, whether they stand or not.
 */
function mayStand({ title, url }: { title: string; url: string }): boolean {
  const [isRepealed, day, month, year] = REPEALED_TITLE.exec(title) ?? [];
  if (isRepealed) return year !== undefined && Date.UTC(Number(year), Number(month) - 1, Number(day)) > Date.now();
  const isAsPassed = /\/(?:ukpga|apgb|aep|aosp)\/.*\/enacted$/.test(url);
  return !(isAsPassed && Number(/\d{4}$/.exec(title)?.[0] ?? 0) < 1991);
}

export const isAskedOfElsewhere = (questions: string[]) => isLastPlaceIn(questions, SCOTLAND_OR_NI);

/** The Acts found for a name without its year that have that whole name */
function actsOfName<T extends { title: string }>(name: string, acts: T[]): T[] {
  const wholeName = (title: string) => bareName(withoutYear(title.replace(SAYS_REPEALED, "")).replace(/^the\s+/i, "").replace(/\betc\b\.?/gi, " "));
  return acts.filter(({ title }) => wholeName(title) === wholeName(name));
}

/** Of more Acts of one name than this, the pages aren't opened to see which still stand. */
const MOST_OPENED = 4;

/**
 * Of the Acts found for a name without its year, those that the site's list has as standing though their
 * own pages mark them as repealed. They are only opened when the list leaves more than one to choose from.
 */
export async function deadActs<T extends { title: string; url: string }>(name: string, acts: T[], signal: AbortSignal): Promise<Set<T>> {
  const open = actsOfName(name, acts).filter(mayStand);
  if (open.length < 2 || open.length > MOST_OPENED) return new Set();
  const read = await Promise.all(open.map(({ url }) => standingOf(url, signal)));
  return new Set(open.filter((_, i) => read[i] !== null && isDead(read[i])));
}

/**
 * Of the Acts found for a name without its year, the one it means: the only one of that whole name
 * that may still stand. When all are repealed, it is the only one that the site has more of than its first
 * text. Undefined when there are several, or the questions may mean another. `dead` has those whose own
 * pages say that they are repealed.
 */
export function actMeant<T extends { title: string; url: string }>(name: string, acts: T[], questions: string[], wordsOf: WordsOf, dead = new Set<T>()): T | undefined {
  const own = actsOfName(name, acts);
  const standing = own.filter((a) => mayStand(a) && !dead.has(a));
  const [act, ...others] = standing.length > 0 ? standing : own.filter(({ url }) => !/\/enacted$/.test(url));
  if (!act || others.length > 0 || !/ \d{4}$/.test(withoutRepeal(act.title))) return undefined;
  const isOldOrNew = (question: string) => {
    const { law, isOldOrNew } = lawReference(question, wordsOf);
    return law ? isOldOrNew && isLaw(law, name) : NEW_ACT.test(question);
  };
  if (own.length > 1 && questions.some(isOldOrNew)) return undefined;
  const isOfElsewhere = ({ title }: T) => title !== act.title && plainName(title.replace(/\border\b/i, "Act")) === plainName(name);
  return isAskedOfElsewhere(questions) && acts.some((a) => mayStand(a) && isOfElsewhere(a)) ? undefined : act;
}

/** A search with the name of the Act it is for written in full, year included. */
export function withActTitle(query: string, name: string, title: string, wordsOf: WordsOf): string {
  const { text } = withYears(query, wordsOf);
  const named = withoutRepeal(title);
  return text.includes(name) ? text.replace(name, () => named) : `${named} ${text}`;
}

/** Whether a law is the one the planning mode's sections known by number are in. */
export const isPlanningAct = (law: string) => isLaw(law, PLANNING_ACT);

/** Whether a law named without its year, such as "the Housing Act", can be this one. */
export const isShortFor = (name: string, law: string) =>
  !/\d{4}$/.test(name) && letters(law).startsWith(letters(name));

// ─── Everyday words ──────────────────────────────────────────────────────────

// Laws have words of their own: a landlord doesn't "put up the rent" but serves a notice "increasing" it.
// Only expressions with one clear meaning are here, some only beside the word that gives it.

const WHOSE = String.raw`(?:(?:the|my|our|your|his|her|their|a|someone['’]?s?)\s+)?`;
const WHOM = String.raw`(?:(?:me|us|him|her|them|you|someone|people|tenants?|a tenant|my \w+)\s+)?`;

/** Everyday expressions, each with the law's word for it, to put in its place. */
const IN_LAW_WORDS: { said: RegExp; word: string; onlyIf?: (question: string) => boolean }[] = [
  {
    said: new RegExp(String.raw`\b(?:rais(?:e[sd]?|ing)|hik(?:e[sd]?|ing)|(?:put(?:s|ting)?|push(?:es|ed|ing)?|jack(?:s|ed|ing)?)\s+up)\s+(?=${WHOSE}(?:monthly\s+|weekly\s+)?rents?\b)`, "gi"),
    word: "increase ",
  },
  {
    said: new RegExp(String.raw`\bput(?:s|ting)?\s+(?=${WHOSE}rents?\s+up\b)`, "gi"),
    word: "increase ",
  },
  {
    said: /(?<=\brents?\s+(?:(?:be|being|been|is|was|to|can|will|keeps?)\s+){0,2})(?:go(?:es|ing)?\s+up|went\s+up|put\s+up|raised|rises?|rising|hikes?|hiked)\b/gi,
    word: "increase",
  },
  { said: /\b(?:get(?:ting)?|got|given)\s+the\s+sack\b|\bsack(?:s|ed|ing)?\b/gi, word: "dismissed" },
  { said: /(?<=\b(?:be|being|been|get|getting|got|was|were|am|i['’]m)\s+(?:\w+ly\s+)?)fired\b|\bfir(?:e[sd]?|ing)(?=\s+(?:me|him|her|them|someone|staff|an?\s+(?:employee|worker))\b)/gi, word: "dismissed" },
  { said: /\bboss(?:es)?\b/gi, word: "employer" },
  // And not of a car
  { said: /\bhir(?:e[sd]?|ing)\s+(?=(?:me|us|him|her|them|someone|anyone|people|staff|wom[ae]n|m[ae]n)\b)/gi, word: "employ " },
  { said: /(?<=\b(?:dogs?|animals?)\s+(?:(?:be|being|been|is|was|to|get|gets)\s+){0,2})put\s+(?:down|to\s+sleep)\b/gi, word: "destruction" },
  {
    said: new RegExp(
      String.raw`\b(?:kick|throw|chuck|turf|boot)(?:s|n|ed|ing)?\s+${WHOM}out\b|\bchang(?:e[sd]?|ing)\s+(?:the|my|our)\s+locks?\b|\block(?:s|ed|ing)?\s+${WHOM}out\b`,
      "gi"
    ),
    word: "evict",
    onlyIf: (question) => isAboutRenting(question),
  },
  {
    // Of a person, and not of their phone
    said: /\b(?:hold(?:s|ing)?|held|ke(?:ep(?:s|ing)?|pt))\s+(?:(?:me|us|him|her|them|you|someone|anyone|people|a\s+(?:person|suspect))\b|(?=in\s+(?:police\s+)?custody\b|in\s+a\s+(?:police\s+)?cell\b))/gi,
    word: "detain ",
    onlyIf: (question) => /\bpolice\b|\bcustody\b|\bcell\b/i.test(question),
  },
];

/** A question with its everyday expressions put as a law would put them, as in "increase the rent". */
export const inLawWords = (question: string) =>
  IN_LAW_WORDS.reduce(
    (text, { said, word, onlyIf }) => (!onlyIf || onlyIf(question) ? text.replace(said, word) : text),
    question
  );

/** What a law may call a thing people ask about, the likeliest first, and with a bar between those that are as likely. */
const CALLED: { said: RegExp; names: string[]; onlyIf?: (question: string) => boolean }[] = [
  { said: /\bunfair(?:ly)?\s+dismiss(?:al|als|ed)?\b|\bdismiss(?:al|ed)\s+unfairly\b/gi, names: ["unfair dismissal | unfairly dismissed | dismiss unfairly"] },
  { said: /\bdismiss(?:al|als|ed|ing)?\b/gi, names: ["dismissal | dismissed"] },
  { said: /\bredundan(?:t|cy|cies)\b/gi, names: ["redundancy | redundant"] },
  { said: /\bpregnan(?:t|cy)\b/gi, names: ["pregnancy | pregnant | leave for family reasons", "maternity"] },
  { said: /\b(?:pa(?:y|ys|id|ying)|payments?|wages?|salary)\b/gi, names: ["pay | payment | wages"] },
  { said: /\bholidays?\b/gi, names: ["annual leave | holiday"] },
  { said: /\bhow\s+many\s+hours\b|\bhours\b(?=.*\bwork)/gi, names: ["maximum weekly working time", "hours"] },
  { said: /\b(?:lunch|tea|coffee|toilet)\s+breaks?\b/gi, names: ["rest breaks"] },
  // A person can be charged with a crime, too.
  { said: /\bcharg(?:es?|ed|ing)\b/gi, names: ["charge", "payment"], onlyIf: (question) => /\b(?:fees?|money|extra)\b|£/i.test(question) },
  { said: /\b(?:wom[ae]n|m[ae]n|female|male)\b/gi, names: ["sex | women | men"] },
  { said: /\bevict(?:s|ed|ing|ions?)?\b/gi, names: ["possession", "eviction | evict"] },
  // What a buyer can do comes before what goods have to be like.
  {
    said: /\bfaulty\b|\bdefective\b|\bbroken\b(?!\s+(?:the|an?|any|into|down)\b)|\b(?:does|did|do|is|are|was)(?:n['’]?t|\s+not)\s+work(?:ing)?\b|\bstopped\s+working\b/gi,
    names: ["enforce terms", "satisfactory quality", "remedies if statutory rights are not met", "repairing"],
  },
  // For goods, the law's word is "reject", and it keeps "refund" for digital content.
  { said: /\brefund(?:s|ed)?\b|\bmoney\s+back\b/gi, names: ["right to reject", "refund", "reimbursement"] },
  { said: /\bfix(?:es|ing)?\b|(?<=\b(?:be|get|getting|got)\s+)fixed\b|\bmend(?:s|ed|ing)?\b/gi, names: ["repair"] },
  {
    said: /\b(?:boilers?|heating|hot\s+water|radiators?|plumbing|gutters?|drains?)\b/gi,
    names: ["repairing obligations", "repair"],
    onlyIf: (question) => isAboutRenting(question),
  },
  { said: /\b(?:damp|mou?ld)\b/gi, names: ["fitness for human habitation", "repairing obligations"], onlyIf: (question) => isAboutRenting(question) },
  { said: /\bprotect(?:s|ed|ing|ion)?\b/gi, names: ["requirements", "protection"], onlyIf: (question) => /\bdeposit/i.test(question) },
  { said: /\bdetain(?:s|ed|ing)?\b|\bdetention\b/gi, names: ["detention | detained"] },
];

/** One thing a question asks for */
interface Term {
  /** The words of each name it can have in a law, and how well it fits, from 0 to 1. The best come first. */
  names: { words: string[]; value: number }[];
  /** Whether it says who is asking, or that they ask, and not what about. It then only decides between equals. */
  isWeak: boolean;
  /** Whether it asks how long something takes or lasts */
  isTime?: boolean;
  /** The word as it was asked, without a plural "s". Two words can have one stem, as "parking" and "parks" do. */
  said?: string;
}

const WEAK =
  "landlord tenant employer employee worker consumer customer buyer buy bought seller trader shop company police someone right claim legal legally illegal illegally allowed ask want need";
/** Asked of nearly anything, so it is weak too */
const HOW_LONG = /\bhow\s+long\b|\bperiods?\b/gi;

const plainWords = (text: string) => text.toLowerCase().match(/[a-z]+/g) ?? [];

/** What a search asks for. `title` holds the words of the law's own title, which say nothing about a part of it. */
function termsIn(search: string, title: string[], wordsOf: WordsOf): Term[] {
  const terms: Term[] = [];
  const weak = wordsOf(WEAK);
  const namesFrom = (equals: string, i: number) =>
    equals.split("|").map((name) => ({ words: wordsOf(name), value: 1 - i * 0.1 })).filter((name) => name.words.length > 0);
  const take = (text: string, said: RegExp, names: string[], isWeak = false) => {
    const rest = text.replace(said, " ");
    if (rest !== text) terms.push({ names: names.flatMap(namesFrom), isWeak });
    return rest;
  };
  const spaced = oneSpace(search);
  const name = lawNameIn(spaced, wordsOf);
  let text = inLawWords(name ? spaced.replace(name, " ") : spaced);
  for (const { said, names, onlyIf } of CALLED) if (!onlyIf || onlyIf(spaced)) text = take(text, said, names);
  const withoutTime = take(text, HOW_LONG, ["period | limits | time"], true);
  if (withoutTime !== text) terms.at(-1)!.isTime = true;
  text = withoutTime;

  const left = wordsOf(text);
  const beyondTitle = left.filter((w) => !title.includes(w) || weak.includes(w));
  const words = terms.some((t) => !t.isWeak) || beyondTitle.length > 0 ? beyondTitle : left;
  const saidOf = (word: string) => plainWords(text).find((said) => wordsOf(said).includes(word))?.replace(/s$/, "");
  terms.push(...words.map((w) => ({ names: [{ words: [w], value: 1 }], isWeak: weak.includes(w), said: saidOf(w) })));
  // "Housing Act 1988 landlord" asks about nothing else.
  return terms.some((t) => !t.isWeak) ? terms : terms.map((t) => ({ ...t, isWeak: false }));
}

/** The name of a thing that is in some words. */
const nameIn = ({ names }: Term, words: Set<string>) => names.find((name) => name.words.every((w) => words.has(w)));
const nameValue = (term: Term, words: Set<string>) => nameIn(term, words)?.value ?? 0;

/** Titles that leave it to the heading above to say what they are about, as section 94 of the Employment Rights Act 1996 does. */
const TITLE_OF_NOTHING = /^(?:the right|general|introduct(?:ion|ory))\.?$/i;

/**
 * The provisions that may be about what is asked, best first. The headings they are under count too:
 * the section on asking for flexible working has those words only in the heading of its part.
 *
 * One whose titles have only half of what is asked, or less, is left out if the law was not named, as
 * "phone" alone would let in the Education Act. In a named law it is left out unless its title is
 * nothing else, or has a word that is rare in the others.
 */
function provisionsAbout(
  provisions: Provision[],
  terms: Term[],
  lawTitle: Set<string>,
  isNamed: boolean,
  wordsOf: WordsOf
): Provision[] {
  // The first words of a paragraph in a schedule say little about it.
  const titled = provisions.filter((p) => !(p.isInSchedule && p.isTitleMadeUp));
  const strong = terms.filter((t) => !t.isWeak);
  const time = terms.find((t) => t.isTime)?.names.flatMap((name) => name.words) ?? [];
  const read = titled.map((provision) => {
    const headings = provision.headings.map((h) => ({ ...h, words: new Set(wordsOf(h.title)) }));
    const own = wordsOf(provision.title);
    // "Time limits", when that is asked, are those of what the heading above names.
    const isOnlyTime = isOnlyOf(own, time);
    const isEmpty = isOnlyTime || TITLE_OF_NOTHING.test(provision.title);
    const above = headings.findLast((h) => !TITLE_OF_NOTHING.test(h.title));
    const title = isEmpty && above ? new Set([...above.words, ...(isOnlyTime ? own : [])]) : new Set(own);
    const inTitle = terms.map((t) => nameValue(t, title));
    // The heading right above says more than that of a whole part, such as "goods, digital content and services".
    const inHeadings = terms.map((t) =>
      Math.max(nameValue(t, lawTitle) * 0.4, ...headings.map((h, i) => nameValue(t, h.words) * (i === headings.length - 1 ? 0.6 : 0.4)))
    );
    /** Whether some words are the likeliest names of all that is asked, and little else: `most` times as many words. */
    const isAllAsked = (words: Set<string>, most: number) => {
      const names = strong.map((t) => nameIn(t, words));
      const named = new Set(names.flatMap((name) => name?.words ?? []));
      return names.every((name) => name?.value === 1) && words.size <= most * named.size;
    };
    const isOwnTitle = !provision.isInSchedule && !isEmpty && isAllAsked(title, 1);
    // Its whole part or chapter is about what is asked.
    const isTopic = !provision.isInSchedule && headings.some((h) => !h.isGroup && isAllAsked(h.words, 2));
    // "Disability" is all of a title, whatever else is asked with it.
    const inTitleOnly = new Set(strong.flatMap((t) => (t.said && nameIn(t, title)?.words) || []));
    const isAllOfTitle = !provision.isInSchedule && !isEmpty && inTitleOnly.size === plainWords(provision.title).length;
    return { provision, inTitle, inHeadings, isTopic, isOwnTitle, isAllOfTitle };
  });
  // A section headed "Disability" and nothing more says what that is, wherever else has a part on it. If
  // there are several, as with "Flexible working", each is on one side of it.
  const hasOneOwnTitle = read.filter((r) => r.isOwnTitle).length === 1;
  // One that is in all titles says little.
  const counts = terms.map((_, i) => read.filter((r) => r.inTitle[i] > 0).length);
  const weights = terms.map((t, i) => Math.log(1 + titled.length / Math.max(1, counts[i])) * (t.isWeak ? 0.3 : 1));
  /** Whether a word that was asked is in this title and at most one other, and not only one with the same stem. */
  const isRare = (title: string, inTitle: number[]) =>
    terms.some(
      ({ isWeak, said }, i) =>
        !isWeak && inTitle[i] > 0 && counts[i] <= 2 && (!said || plainWords(title).some((word) => word.startsWith(said)))
    );
  /** How many of the words asked are in a title, those that say who asks as well. */
  const countIn = (inTitle: number[]) => inTitle.filter((value) => value > 0).length;
  const most = Math.max(...read.map((r) => countIn(r.inTitle)));
  const haveMost = read.filter((r) => countIn(r.inTitle) === most).length;
  const needed = Math.ceil(strong.length / 2);
  const scored = read.flatMap(({ provision, inTitle, inHeadings, isTopic, isAllOfTitle }) => {
    const count = (values: (i: number) => number) => terms.filter((t, i) => !t.isWeak && values(i) > 0).length;
    const covered = count((i) => inTitle[i] + inHeadings[i]) / strong.length;
    const found = count((i) => inTitle[i]);
    if (!isTopic && (found === 0 || (found < needed && covered < 1))) return [];
    if (covered <= 0.5) {
      if (!isNamed || countIn(inTitle) < most) return [];
      const isAlone = most > 1 && haveMost === 1;
      if (!isAlone && !isAllOfTitle && !isRare(provision.title, inTitle)) return [];
    }
    const extra = isTopic && !hasOneOwnTitle ? 0.5 : 0;
    const score = weights.reduce(
      (sum, weight, i) => sum + weight * (Math.max(inTitle[i], inHeadings[i]) + (terms[i].isWeak ? 0 : extra)),
      0
    );
    // One that has all that is asked, even if some is only in its heading, comes before one with half.
    return [{ provision, score: score * covered }];
  });
  scored.sort((a, b) => b.score - a.score);
  return scored.filter((s) => s.score >= scored[0].score * ABOUT_AS_WELL).map((s) => s.provision);
}

/** One this much worse than the best still fits about as well, for when the best is repealed. */
const ABOUT_AS_WELL = 0.6;

/** A section that only lets a minister make rules on something doesn't say what they are. */
const ONLY_A_POWER =
  /^(?:\(1\)\s*)?(?:The (?:Secretary of State|Lord Chancellor|Treasury|appropriate \w+(?: \w+)?) may,? by (?:regulations|order)|Regulations (?:under [^,.;]{1,40} )?may (?:make )?(?:provi(?:sion|de)))\b/;

/** Nor does one that only sends the reader to a schedule, so it is only given when asked for by its title. */
const ONLY_A_POINTER = /^(?:\(1\)\s*)?Schedules? \w+ .{0,200}\b(?:has|have) effect\.?$/;

// ─── Laws asked for by their subject ─────────────────────────────────────────

/** Subjects that one law is known for, as a search for the words alone finds others that only mention them. */
const KNOWN_FOR: { subject: RegExp; law: string }[] = [
  {
    subject: /\bunfair(?:ly)?\s+dismiss(?:al|ed)?\b|\bdismissed\s+unfairly\b|\b(?:statutory\s+)?redundancy\s+pay(?:ments?)?\b|\bflexible\s+working\b/i,
    law: "Employment Rights Act 1996",
  },
  { subject: /\bfaulty\s+(?:goods|products?|items?)\b/i, law: "Consumer Rights Act 2015" },
];

/**
 * The law that the subject of a question is known from, when it names none itself. Anything else in
 * the question, such as "in Northern Ireland" or "soldiers", may mean another law.
 */
export function lawKnownFor(question: string, wordsOf: WordsOf): string | undefined {
  if (LAW_NAME.test(tidyNames(question)) || ACT_WITHOUT_YEAR.test(question) || NUMBERED.test(question)) return undefined;
  const said = inLawWords(question);
  const weak = wordsOf(WEAK);
  return KNOWN_FOR.find(
    ({ subject }) => subject.test(said) && wordsOf(said.replace(subject, " ")).every((word) => weak.includes(word))
  )?.law;
}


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
 * section 8. Those in schedules are numbered apart.
 */
function isOfKind({ address }: Provision, kind: string): boolean {
  const asked = kind.toLowerCase();
  const name = asked.startsWith("s") ? "section" : asked.startsWith("a") ? "article" : asked === "rule" ? "rule" : "regulation";
  return !address.includes("/schedule") && address.includes(`/${name}/`);
}

/** The schedule a provision is said to be in: "article 8 of Schedule 1". Empty for "the Schedule", null for none. */
function scheduleNamed(query: string): string | null {
  const after = new RegExp(
    String.raw`${NUMBERED.source},?\s+(?:of|in|to)\s+(?:the\s+)?(?:part\s+\w+\s+(?:of|in)\s+(?:the\s+)?)?(?:(\w+)\s+)?sch(?:edule)?\b\.?\s*(\d+[a-z]*\b)?`,
    "i"
  ).exec(query);
  if (after) return after[4]?.toLowerCase() ?? (after[3] ? numeral(after[3]) : "");
  // For a section, "Schedule 2, section 8" may be two things.
  return /\bsch(?:edule)?\.?\s*(\d+[a-z]*)[\s,:]+(?:part\s+\w+[\s,:]+)?art(?:icle)?\b/i.exec(query)?.[1].toLowerCase() ?? null;
}

/** Every protocol in the place of an article, however it is written: "Text of 1971 Protocol, as amended" */
const protocolsIn = (place: string): string[] =>
  [...place.matchAll(/(?:\b(\w+)\s+)?\bprotocol\b(?:\s+(?:no\.?\s*)?(\d{1,2})\b)?/gi)].map(([, before = "", number]) =>
    numeral(number ?? before)
  );

/** Words for what kind of rule a title is of. "What rights does article 3 give?" isn't about "Right to free elections". */
const KIND_OF_RULE = "right freedom free fair protection prohibition abolition restriction limitation";

/** Those of the articles with one number that a search can mean, by the schedule, part, protocol or title it names. */
function articlesMeant(
  articles: ScheduleArticle[],
  query: string,
  schedule: string | null,
  words: string[],
  wordsOf: WordsOf
): ScheduleArticle[] {
  // "The Protocol" is only read as a place beside an article.
  const asked = placeIn(`article 1 ${lawReference(query, wordsOf).place}`);
  const hasParts = articles.some((a) => a.part !== undefined);
  // An article 4 of Protocol 7 is not the article 4 of the agreement itself.
  const inPlace = articles.filter(
    (a) =>
      (!schedule || a.schedule === schedule) &&
      (asked.part === undefined || !hasParts || a.part === asked.part) &&
      (asked.protocol === undefined || protocolsIn(a.place).some((p) => !asked.protocol || p === asked.protocol))
  );
  const titled = inPlace.filter((a) => a.title && letters(query).includes(letters(a.title)));
  if (titled.length > 0 || inPlace.length < 2) return titled.length > 0 ? titled : inPlace;
  // Another schedule is another agreement, and a title doesn't say of which.
  if (inPlace.some((a) => a.schedule !== inPlace[0].schedule)) return inPlace;

  const kinds = wordsOf(KIND_OF_RULE);
  const said = words.filter((w) => !kinds.includes(w));
  const fitting = inPlace.filter((a) => wordsOf(a.title).some((w) => said.includes(w)));
  if (fitting.length === 1 && inPlace.every((a) => a.title)) return fitting;

  // People name the protocol when they mean one of its articles.
  const own = inPlace.filter((a) => protocolsIn(a.place).length === 0);
  const others = inPlace.filter((a) => a.protocol);
  if (own.length !== 1 || others.length !== inPlace.length - 1) return inPlace;
  const also = others.map((a) => `${a.protocol} also has an ${a.number.toLowerCase()}${a.title && `: ${a.title}`}`);
  return [{ ...own[0], note: also.join(". ") }];
}

function moreThanOne(articles: ScheduleArticle[]): Passage {
  const which = articles.map(({ title, place }) => (title ? `“${title}” (${place})` : place)).join("; ");
  const why = articles.every((a) => a.protocol)
    ? "This law has this article only in protocols, and the search doesn't say which one"
    : "This law has more than one article with this number in its schedules, and the search doesn't say which";
  return { noPassage: cut(`${why}: ${which}.`, 500) };
}

/** Whether a page holds this article and no other. */
function isOnlyArticle(text: string, number: string): boolean {
  const headings = [...text.matchAll(/<(Number|Title)\b[^>]*>([\s\S]*?)<\/\1>/g)].map((m) => plain(m[2]));
  const numbers = headings.flatMap((heading) => articleNumber(heading) ?? []);
  return numbers.length === 1 && numbers[0] === number;
}

/** The same as isRepealed, for an article in a schedule, where the number is in the heading. */
const isArticleRepealed = (text: string) =>
  [...text.matchAll(/<(Number|Title)\b[^>]*>([\s\S]*?)<\/\1>/g)].some(
    ([, , heading]) => ARTICLE_HEADING.test(plain(heading)) && heading.includes("<Repeal")
  );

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
  if (number && !isNamed && (ACT_WITHOUT_YEAR.test(query) || /\bhousing act\b/i.test(query))) return WHICH_YEAR;

  const scheduleAsked = number ? null : scheduleIn(query);
  if (scheduleAsked && !isNamed) {
    if (LAW_NAME.test(query)) return OTHER_LAWS_SCHEDULE;
    return ACT_WITHOUT_YEAR.test(query) || /\bhousing act\b/i.test(query) ? WHICH_YEAR : WHICH_LAW;
  }

  const inTitle = wordsOf(title);
  const words = wordsOf(scheduleAsked ? withoutSchedule(query) : query.replace(NUMBERED, " "));
  const beyondName = words.filter((w) => !inTitle.includes(w));
  const terms = scheduleAsked ? [] : termsIn(query, inTitle, wordsOf);
  // "Housing Act 1988" asks for the law itself.
  const isInTitle = ({ names }: Term) => names.every((name) => name.words.every((w) => inTitle.includes(w)));
  if (!number && !scheduleAsked && isNamed && beyondName.length === 0 && terms.every(isInTitle)) return ONLY_NAMED;
  // Without a named law, a number says too little: other words have to fit as well.
  if (number && !isNamed && beyondName.length === 0) return NO_MATCH;

  const schedule = scheduleNamed(query);
  const law = lawAddress(page);
  const contents = readPage(`${law}/contents/data.xml`, signal);
  const pageAt = (address: string) => readPage(`${address}/data.xml`, signal);
  if (scheduleAsked) return passageOfSchedule(law, title, scheduleAsked, beyondName, wordsOf, contents, pageAt);
  if (!number) return passageAbout(provisionsIn(contentsEntries(await contents)), query, terms, title, isNamed, wordsOf, signal);

  // A section has its number in its address, so its page is asked for at once.
  const ownPath = `/section/${number.toUpperCase()}`;
  const ownPage = isNamed && schedule === null && /^s/i.test(kind) ? pageAt(law + ownPath) : undefined;
  const fromContents = async (): Promise<Passage> => {
    const entries = contentsEntries(await contents);
    const provisions = provisionsIn(entries);
    const inBody =
      schedule === null ? provisions.find((p) => p.number.toLowerCase() === number && isOfKind(p, kind)) : undefined;
    let article: ScheduleArticle | undefined;
    // "Article 8" of an Act is in a schedule. Without a named law, it could be of any agreement.
    if (!inBody && isNamed && /^a/i.test(kind)) {
      const articles = articlesMeant(scheduleArticles(entries, number), query, schedule, beyondName, wordsOf);
      if (articles.length > 1) return moreThanOne(articles);
      article = articles.find((a) => a.isWhole);
    }
    const chosen = inBody ?? article;
    if (!chosen) {
      // Old Acts list repealed sections as one: "25—35".
      const isGone = isNamed && schedule === null && provisions.some((p) => isOfKind(p, kind) && isAmongGone(number, p));
      return isGone ? { noPassage: repealedLine(provisionName(number, kind, title)) } : NO_MATCH;
    }

    const page = await (ownPage && chosen.address.endsWith(ownPath) ? ownPage : pageAt(chosen.address));
    if (article && !isOnlyArticle(lawText(page), number)) return NO_MATCH;
    const section = readSection(page, chosen, article);
    if (!isNamed) {
      const all = new Set([section.heading, ...section.lines.map((l) => l.text)].flatMap(wordsOf));
      if (beyondName.filter((w) => all.has(w)).length < enough(beyondName)) return NO_MATCH;
    }
    // All of an article is about its title, so those words don't say which part of it to give.
    const titleWords = article ? wordsOf(article.title) : [];
    const passage = sectionPassage(section, beyondName.filter((w) => !titleWords.includes(w)), wordsOf);
    return passage ? { passage } : goneIn(page, chosen, title);
  };
  if (!ownPage) return fromContents();

  // Whichever says enough first. The contents can take the site many seconds, and so can saying that there is no such section.
  const fromNumber = async (): Promise<Passage> => {
    const page = await ownPage;
    const own = sectionOn(lawText(page));
    if (own?.number.toLowerCase() === number) {
      const passage = sectionPassage(readSection(page, own), beyondName, wordsOf);
      const found = passage ? { passage } : goneIn(page, own, title);
      if (found !== NO_MATCH) return found;
    }
    throw new Error("The page doesn't show that it is the section");
  };
  return Promise.any([fromNumber(), fromContents()]);
}

/**
 * The number and title of the one section a page holds. Null when they can't be told from it, or the
 * title has repealed words: the law's list of contents gives it without them.
 */
function sectionOn(text: string): { number: string; title: string } | null {
  const [group, ...others] = text.match(/<P1group\b[\s\S]*?<\/P1group>/g) ?? [];
  if (!group || others.length > 0) return null;
  const heading = /^<P1group\b[^>]*>\s*<Title\b[^>]*>([\s\S]*?)<\/Title>/.exec(group)?.[1] ?? "";
  const numbers = [...group.matchAll(/<P1\b[^>]*>\s*<Pnumber\b[^>]*>([\s\S]*?)<\/Pnumber>/g)].map((m) => plain(m[1]));
  const title = plain(heading);
  return title && !heading.includes("<Repeal") && numbers.length === 1 ? { number: numbers[0], title } : null;
}

const kindName = (kind: string) => (/^s/i.test(kind) ? "Section" : /^a/i.test(kind) ? "Article" : /^rule/i.test(kind) ? "Rule" : /^p/i.test(kind) ? "Paragraph" : "Regulation");
const provisionName = (number: string, kind: string, law: string) => `${kindName(kind)} ${number.toUpperCase()} of this ${/\bact\b/i.test(law) ? "Act" : "law"}`;

/** For a section with no words left, that it is repealed, if the page says so. `isNew` is for one the search didn't ask for by its number. */
function goneIn(page: string, { number, title, address = "" }: { number: string; title: string; address?: string }, law: string, isNew = false): Passage {
  const [, kind = "section"] = /\/(section|regulation|article|rule|paragraph)\/[^/]*$/.exec(address) ?? [];
  const named = /^\d/.test(number) ? provisionName(number, kind, law) : `${number || "This part"} of this ${/\bact\b/i.test(law) ? "Act" : "law"}`;
  const what = isNew && /\p{L}/u.test(title) ? ` (“${title.replace(/\.$/, "")}”)` : "";
  const line = goneLine(page, named + what);
  return line ? { noPassage: cut(line, 500) } : NO_MATCH;
}

interface ReadSection {
  /** Whether it is in force, when it may not be, and when it is due to change */
  mark: string;
  heading: string;
  lines: Line[];
  /** Whether all of it is repealed */
  isGone: boolean;
}

/** What a section says, with its repealed words marked, what of it is not in force yet, and when it is due to change. */
function readSection(
  page: string,
  { number, title, address }: { number: string; title: string; address?: string },
  article?: ScheduleArticle
): ReadSection {
  const text = lawText(page);
  const isGone = article ? isArticleRepealed(text) : isRepealed(text);
  const lines = lawLines(isGone ? text : showRepeals(text), article !== undefined);
  const isPartlyGone = !isGone && lines.some((l) => l.text.includes(REPEAL_START));
  const mark = isGone ? REPEALED : isPartlyGone ? PARTLY_REPEALED : "";
  const where = article ? ` (${article.place})${article.note ? `. ${article.note}` : ""}` : "";
  const heading = mark + [number, title].filter(Boolean).join(". ") + where;
  return { mark: isGone ? "" : startMark(page, address) + decode(changeMark(page, address)), heading, lines, isGone };
}

/** Where the first line that isn't repealed as a whole is */
const firstStanding = (lines: Line[]) =>
  Math.max(0, lines.findIndex(({ text }) => !/^(?:\(\w+\) )*\uf8f0[^\uf8f1]*\uf8f1$/.test(text)));

/** A passage without the line on its repealed words, when they all come after the part given. */
const withoutIdleMark = (passage: string) =>
  passage.replace(PARTLY_REPEALED, "").includes("[repealed: ") ? passage : passage.replace(PARTLY_REPEALED, "");

/** The part of a section that fits best, or null when it has no words left. */
function sectionPassage({ mark, heading, lines }: ReadSection, words: string[], wordsOf: WordsOf): string | null {
  const passage = bestPassage([{ mark, heading, ownHeading: heading, level: 1, lines }], words, wordsOf, true);
  return passage && withoutIdleMark(passage);
}

// ─── Schedules asked for by number ───────────────────────────────────────────

/** Words that the site puts in place of repealed ones: "(a) . . . . ." */
const ONLY_DOTS = /^(?:\(\w+\) )*[\s.…]*$/;
const WHOLLY_REPEALED = /^(?:\(\w+\) )*\uf8f0[^\uf8f1]*\uf8f1$/;
const titleIn = (markup: string) => plain(markup.replace(/<CommentaryRef\b[^>]*>/g, "")).replace(/^[\s.…]+$/, "");
/** "Part 2: Exceptions" for its heading, or only the one it has */
const nameOfHolder = ({ number, title }: Holder) => [smallLetters(titleIn(number)), titleIn(title)].filter(Boolean).join(": ");

interface UnitRead {
  number: string;
  address: string;
  /** The names of what it is in, the nearest last */
  places: string[];
  lines: Line[];
  isGone: boolean;
}

function readUnit({ number, address, xml, holders }: ScheduleUnit): UnitRead {
  // Its own number is in its heading. Another can be that of a section it puts in some other law.
  const own = number ? xml.replace(/^(<P1\b[^>]*>\s*)<Pnumber\b[^>]*>[\s\S]*?<\/Pnumber>/, "$1") : xml;
  const lines = lawLines(showRepeals(own), true).filter((line) => !ONLY_DOTS.test(line.text));
  return {
    number: titleIn(number).replace(/\.$/, ""),
    address,
    places: holders.map(nameOfHolder).filter(Boolean),
    lines,
    isGone: lines.length > 0 && lines.every((line) => WHOLLY_REPEALED.test(line.text)),
  };
}

const withoutBrackets = (line: Line): Line => {
  const bare = (text: string) => text.replace(/[\uf8f0\uf8f1]/g, "");
  return { text: bare(line.text), lead: line.lead && bare(line.lead) };
};

/** Words of a schedule as a section to choose a passage from, with what has to be said before them. */
function asSection(schedule: { number: string; title: string }, units: UnitRead[], page: string, address: string): Section {
  const [{ places, number }] = units;
  const isOne = units.length === 1;
  /** What all of them are in */
  const shared = places.filter((place, i) => units.every((u) => u.places[i] === place && u.places.slice(0, i).every((p, j) => p === places[j])));
  const lines = units.flatMap((unit, i) => {
    const before = units[i - 1]?.places ?? shared;
    const from = unit.places.findIndex((place, j) => place !== before[j]);
    const headings = from < 0 ? [] : unit.places.slice(Math.max(from, shared.length)).map((text) => ({ text }));
    const named = isOne || !unit.number ? unit.lines : unit.lines.map((l, j) => (j === 0 ? { ...l, text: `${unit.number}. ${l.text}` } : l));
    return [...headings, ...named];
  });
  const isGone = units.every((u) => u.isGone);
  const isPartlyGone = !isGone && lines.some((l) => l.text.includes(REPEAL_START));
  const where = shared.length > 0 ? ` (${shared.toReversed().join(", in ")})` : "";
  const name = `${schedule.number}${isOne && number ? `, paragraph ${number}` : ""}`;
  return {
    mark: (isGone ? "" : startMark(page, address) + decode(changeMark(page, address))) + (isGone ? REPEALED : isPartlyGone ? PARTLY_REPEALED : ""),
    heading: [name, schedule.title].filter(Boolean).join(": ") + where,
    ownHeading: shared.at(-1) ?? schedule.title,
    level: 1,
    lines: isGone ? lines.map(withoutBrackets) : lines,
  };
}

const samePlace = (a: UnitRead, b: UnitRead) => a.places.length === b.places.length && a.places.every((place, i) => place === b.places[i]);

/**
 * What a page has of the schedule asked for. Null when the page isn't of that schedule, or has not the
 * one paragraph asked for. `note` has what is to be said of the law before anything else.
 */
function scheduleOn(page: string, asked: ScheduleAsked, search: string[], wordsOf: WordsOf, note = ""): Passage | null {
  const read = readSchedule(lawText(page));
  // The site gives some tables an address like that of a schedule.
  if (!read || scheduleNumber(titleIn(read.number)) !== asked.number) return null;
  const name = `Schedule ${asked.number.toUpperCase()}`;
  const schedule = { number: name, title: titleIn(read.title) };
  const { part, paragraph } = asked;
  const numbersOf = (u: ScheduleUnit, { name }: NonNullable<ScheduleAsked["entry"]>) =>
    u.holders.flatMap((h) => [h.number, h.title].map((markup) => entryNumber(name, titleIn(markup))).filter((n) => n !== null));
  // "In case one tenant leaves" asks for no case, in a schedule that has none.
  const entry = asked.entry && read.units.some((u) => numbersOf(u, asked.entry!).length > 0) ? asked.entry : undefined;
  // "Class" is then a word like any other.
  const words = asked.entry?.name === "class" && !entry ? [...search, ...wordsOf("class")] : search;

  let units = read.units;
  if (part !== undefined) {
    units = units.filter((u) => u.holders.some((h) => partNumber(titleIn(h.number)) === part));
    if (units.length === 0) return paragraph ? null : { noPassage: `${name} of this law has no Part ${part.toUpperCase()}.` };
  }
  if (entry) {
    units = units.filter((u) => numbersOf(u, entry).includes(entry.number));
    if (units.length === 0) return { noPassage: `${name} of this law has no ${entryName(entry)}${part ? ` in Part ${part.toUpperCase()}` : ""}.` };
  }
  if (paragraph !== undefined) {
    units = withNumber(units, (u) => titleIn(u.number), paragraph);
    const parts = new Set(units.map((u) => u.holders.findLast((h) => /^(?:Part|Chapter)$/.test(h.kind))));
    if (parts.size > 1) return severalParagraphs(asked, [...parts].map((p) => (p ? nameOfHolder(p) : schedule.title)));
    if (units.length === 0) return null;
  }

  const all = units.map(readUnit).filter((u) => u.lines.length > 0);
  if (all.length === 0) {
    const within = paragraph ? `paragraph ${paragraph.toUpperCase()}` : entry ? entryName(entry) : "";
    const what = within ? `${within[0].toUpperCase()}${within.slice(1)} of ${name}` : name;
    const isRepealed = /(?:\.\s*){3}|<Repeal\b/.test(units.map((u) => u.xml).join("") || read.number);
    return { noPassage: isRepealed ? `${what} of this law has been repealed, and its words are no longer given.` : `The site has no text for ${what} of this law.` };
  }
  const section = (some: UnitRead[]) => {
    const shared = [...(units.find((u) => u.address === some[0].address)?.holders ?? [])].reverse();
    const around = shared.find((h) => h.address && some.every((u) => units.some((v) => v.address === u.address && v.holders.includes(h))));
    const own = asSection(schedule, some, page, some.length === 1 ? some[0].address : (around?.address ?? read.address));
    return { ...own, mark: note + own.mark };
  };
  const places = new Set(all.flatMap((u) => u.places));
  const from = (some: UnitRead[]) => {
    const lines = bestPassage([section(some)], [], wordsOf, true)?.split("\n");
    if (!lines) return NO_MATCH;
    // Cut short, it can end in headings with nothing under them.
    while (lines.at(-1) === "…" && places.has(lines.at(-2)!)) lines.splice(-2, 1);
    return { passage: withoutIdleMark(lines.join("\n")) };
  };

  // Words that are in all of its titles don't say which paragraph is meant.
  const inTitle = wordsOf(schedule.title);
  const beyond = words.filter((w) => !inTitle.includes(w));
  const wordsIn = (u: UnitRead) => new Set(wordsOf([...u.places, ...u.lines.map((l) => l.text)].join("\n")));
  const found = all.map((unit) => ({ unit, count: beyond.filter((w) => wordsIn(unit).has(w)).length }));
  const most = Math.max(...found.map((f) => f.count));
  // Read from the top, it starts with what still stands.
  if (most === 0) return from(all.slice(Math.max(0, all.findIndex((u) => !u.isGone))));

  const standing = found.filter((f) => !f.unit.isGone && f.count >= most / 2).map((f) => f.unit);
  const fitting = standing.length > 0 ? standing : found.filter((f) => f.count > 0).map((f) => f.unit);
  // The marks take long to work out, so only those of the paragraph that is chosen are.
  const choice = bestRun(fitting.map((u) => asSection(schedule, [u], "", "")), beyond, wordsOf, true);
  if (!choice) return NO_MATCH;
  const chosen = fitting[choice.index];
  const own = bestRun([section([chosen])], beyond, wordsOf, true);
  if (!own) return NO_MATCH;
  // A short one is followed by those under the same heading, as far as there is room.
  const run = [chosen];
  if (own.isWhole && paragraph === undefined) {
    for (const next of all.slice(all.indexOf(chosen) + 1)) {
      if (!samePlace(next, chosen)) break;
      const longer = bestRun([section([...run, next])], [], wordsOf, true);
      if (!longer?.isWhole) break;
      run.push(next);
    }
  }
  return run.length > 1 ? from(run) : { passage: withoutIdleMark(own.text) };
}

/** "1" for "SCHEDULE 1", "FIRST SCHEDULE" and "Schedule I" */
const scheduleNumber = (heading: string) => scheduleIn(heading.replace(/schedule/i, "Schedule"))?.number;

const severalParagraphs = ({ number, paragraph = "" }: ScheduleAsked, places: string[]): Passage => ({
  noPassage: cut(
    `Schedule ${number.toUpperCase()} of this law has more than one paragraph ${paragraph.toUpperCase()}, and the search doesn't say which: ${places.join("; ")}.`,
    500
  ),
});

/** Where a law with a title such as "The Licensing (England) Order 2001" is for */
const PLACE_IN_TITLE = /\((England and Wales|England|Wales|Scotland|Northern Ireland)\)/;
const placeNote = (title: string) => {
  const place = PLACE_IN_TITLE.exec(title)?.[1];
  return place ? `This law is for ${place}, as its title says. ` : "";
};

/**
 * The one part whose title the search gives, for a schedule too long to read whole: all of the title,
 * or nothing beside words of it. "House extensions" is not "Non-domestic extensions, alterations etc".
 */
function partTitled<T extends { title: string }>(parts: T[], words: string[], known: string[], wordsOf: WordsOf): T | undefined {
  const titled = parts
    .map((part) => ({ part, title: [...new Set(wordsOf(part.title))].filter((w) => !known.includes(w)) }))
    .filter(({ title }) => title.length > 0);
  const whole = titled.filter(({ title }) => isOnlyOf(title, words));
  if (whole.length > 0) return whole.length === 1 ? whole[0].part : undefined;
  const some = titled.filter(({ title }) => isOnlyOf(words, title));
  return some.length === 1 && new Set(words).size >= some[0].title.length / 2 ? some[0].part : undefined;
}

/** How long to wait for a whole schedule, when its part is there already */
const WHOLE_SCHEDULE_TIME_MS = 2000;

/** A schedule asked for by its number, or one paragraph of it. Never anything else, as each number is about something else. */
async function passageOfSchedule(
  law: string,
  title: string,
  asked: ScheduleAsked,
  words: string[],
  wordsOf: WordsOf,
  contents: Promise<string>,
  pageAt: (address: string) => Promise<string>
): Promise<Passage> {
  const name = `Schedule ${asked.number.toUpperCase()}`;
  const schedulePath = `/schedule/${asked.number.toUpperCase()}`;
  const isOnlyParagraph = asked.paragraph && !asked.part && !asked.entry;
  // Its number is in its address, so its page is asked for at once, and that of one paragraph is much smaller.
  const ownPath = isOnlyParagraph ? `${schedulePath}/paragraph/${asked.paragraph!.toUpperCase()}` : schedulePath;
  const ownPage = pageAt(law + ownPath);
  const passageOn = (page: string) => scheduleOn(page, asked, words, wordsOf);
  const fromNumber = async (): Promise<Passage> => {
    const passage = passageOn(await ownPage);
    if (!passage) throw new Error("The page doesn't show that it is the schedule");
    return passage;
  };
  const fromContents = async (): Promise<Passage> => {
    const entries = contentsEntries(await contents);
    if (entries.length === 0) throw new Error("The law has no list of contents");
    const entry = entries.find((e) => e.kind === "Schedule" && !e.isNumberMadeUp && scheduleNumber(e.number) === asked.number);
    if (!entry) return { noPassage: `This law has no ${name}.` };
    const inSchedule = entries.filter((e) => e.above.includes(entry));
    // Its own page may not be that of the schedule asked for, or fail.
    const isParagraph = (e: ContentsEntry) => e.number.replace(/\.$/, "").toLowerCase() === asked.paragraph;
    const paragraphs = inSchedule.filter((e) => e.kind === "Item" && !e.isNumberMadeUp && isParagraph(e));
    const address = paragraphs.length === 1 && isOnlyParagraph ? paragraphs[0].address : entry.address;
    let passage: Passage | null;
    try {
      passage = passageOn(await (address.endsWith(ownPath) ? ownPage : pageAt(address)));
    } catch (error) {
      if (!(error instanceof TooLarge)) throw error;
      passage = await fromParts(entry, inSchedule.filter((e) => e.kind === "Part" && e.address && e.above.at(-1) === entry), error);
    }
    const within = asked.entry ? ` in ${entryName(asked.entry)}` : asked.part ? ` in Part ${asked.part.toUpperCase()}` : "";
    return passage ?? { noPassage: asked.paragraph ? `${name} of this law has no paragraph ${asked.paragraph.toUpperCase()}${within}.` : NO_MATCH.noPassage };
  };
  // Some schedules are over the limit, and each of their parts has a page of its own.
  const note = placeNote(title);
  const partPath = asked.part && `${schedulePath}/part/${asked.part.toUpperCase()}`;
  const partPage = partPath ? pageAt(law + partPath) : undefined;
  const fromPartNumber = async (): Promise<Passage> => {
    if (!partPage) throw new Error("The search names no part");
    // What can be read whole is.
    const isRead = ownPage.then(() => true, (error) => !(error instanceof TooLarge));
    const [page, isWholeRead] = await Promise.all([partPage, Promise.race([isRead, after(WHOLE_SCHEDULE_TIME_MS, false)])]);
    const passage = isWholeRead ? null : scheduleOn(page, asked, words, wordsOf, note);
    if (!passage) throw new Error("The page is not needed, or doesn't show that it is the part");
    return passage;
  };
  const fromParts = async (schedule: ContentsEntry, parts: ContentsEntry[], error: TooLarge): Promise<Passage | null> => {
    if (parts.length === 0) throw error;
    const known = [title, schedule.title].flatMap(wordsOf);
    const part = asked.part
      ? parts.find((p) => partNumber(p.number) === asked.part)
      : partTitled(parts, words.filter((w) => !known.includes(w)), known, wordsOf);
    if (!part && asked.part) return { noPassage: `${name} of this law has no Part ${asked.part.toUpperCase()}.` };
    if (!part) {
      const names = parts.map((p) => [smallLetters(p.number), p.title].filter(Boolean).join(": "));
      return { noPassage: cut(`${name} of this law is too long to read whole, so the search has to say which part of it: ${names.join("; ")}.`, 500) };
    }
    const page = await (partPage && partPath && part.address.endsWith(partPath) ? partPage : pageAt(part.address));
    // All of a part is about its title, so those words don't say what to give of it.
    const inTitle = asked.part ? [] : wordsOf(part.title);
    return scheduleOn(page, { ...asked, part: partNumber(part.number) }, words.filter((w) => !inTitle.includes(w)), wordsOf, note);
  };
  return Promise.any([fromNumber(), fromPartNumber(), fromContents()]);
}

const after = <T>(ms: number, value: T, signal?: AbortSignal) =>
  new Promise<T>((resolve) => {
    const timer = setTimeout(resolve, ms, value);
    signal?.addEventListener("abort", () => clearTimeout(timer));
  });

/** The passage of a law on what is asked. Of the sections that fit about as well, one that still stands comes first. */
async function passageAbout(
  provisions: Provision[],
  query: string,
  terms: Term[],
  law: string,
  isNamed: boolean,
  wordsOf: WordsOf,
  signal: AbortSignal
): Promise<Passage> {
  const lawTitle = new Set(wordsOf(law));
  const asksNameOrStart = ASKS_NAME_OR_START.test(query);
  const about = provisionsAbout(asksNameOrStart ? provisions : provisions.filter((p) => !givesNameOrStart(p.title)), terms, lawTitle, isNamed, wordsOf);
  if (about.length === 0 && asksNameOrStart) about.push(...provisions.filter((p) => givesNameOrStart(p.title)).slice(0, 1));

  const strong = terms.filter((t) => !t.isWeak);
  const read = async (provision: Provision) => {
    const page = await readPage(`${provision.address}/data.xml`, signal);
    const section = readSection(page, provision);
    const titles = [lawTitle, ...[provision.title, ...provision.headings.map((h) => h.title)].map((t) => new Set(wordsOf(t)))];
    const lines = section.lines.map((l) => new Set(wordsOf(l.text)));
    // What its titles have, all of it is about. The rest says which part to give, or else it is read from the top.
    const beyondTitles = strong.filter((t) => !titles.some((title) => nameIn(t, title)));
    const inLines = beyondTitles.filter((t) => lines.some((line) => nameIn(t, line)));
    const words = inLines.flatMap((t) => lines.flatMap((line) => nameIn(t, line)?.words ?? []));
    // Read from the top, a section that still stands starts with what still stands.
    if (words.length === 0 && !section.isGone) section.lines = section.lines.slice(firstStanding(section.lines));
    const title = new Set(wordsOf(provision.title));
    const isOnlyPointer =
      section.lines.length === 1 && ONLY_A_POINTER.test(section.lines[0].text) && !strong.every((t) => nameIn(t, title));
    const passage = isOnlyPointer ? null : sectionPassage(section, [...new Set(words)], wordsOf);
    const isUseful = !section.isGone && !ONLY_A_POWER.test(section.lines[0]?.text ?? "");
    return { passage, isUseful, noPassage: passage || isOnlyPointer ? NO_MATCH : goneIn(page, provision, law, true) };
  };
  const [best, next, ...later] = about;
  if (!best) return NO_MATCH;
  // A part of a law is often repealed whole, so the last one read is from another part if one fits.
  const elsewhere = later.find((p) => p.headings[0]?.title !== best.headings[0]?.title) ?? later[0];
  const others = [next, elsewhere].filter((p) => p !== undefined);
  const first = await read(best);
  if (first.passage && first.isUseful) return { passage: first.passage };
  const rest = await Promise.all(others.map((p) => read(p).catch(() => ({ passage: null, isUseful: false, noPassage: NO_MATCH }))));
  const chosen = rest.find((r) => r.passage && r.isUseful) ?? [first, ...rest].find((r) => r.passage);
  return chosen?.passage ? { passage: chosen.passage } : first.noPassage;
}

// ─── Laws that are no longer the law ─────────────────────────────────────────

/** An address in a law's data without a date or a version */
const lawAddress = (page: string) =>
  page.replace(/[?#].*$/, "").replace(/(\/(\d{4}-\d\d-\d\d|enacted|made|created|adopted|english|welsh))+$/, "");

/** Those whose text the site keeps up to date, and so marks as repealed */
const IS_PRIMARY = /\/(?:id\/)?(?:ukpga|apgb|aep|aosp|asp|nia|apni|mnia|anaw|asc|mwa)\//;

/** How much of a law still stands. Null when the site gives only its first text, or can't be read. */
async function standingOf(url: string, signal: AbortSignal): Promise<Standing | null> {
  if (!IS_PRIMARY.test(url) || /\/enacted$/.test(url)) return null;
  try {
    // The whole of it: the list of contents gives the titles of repealed sections as if they stood.
    const { res } = await openPage(`${lawAddress(url)}/data.xml`, signal);
    return await readStanding(res);
  } catch {
    return null;
  }
}

const STILL_STANDS = " The part given here is not marked as repealed.";

/** A passage, or why there is none, after what is to be said of its whole law. */
function afterLine(line: string, found: Passage): Passage {
  if (!line) return found;
  if (!("passage" in found)) return { noPassage: isOnlyAboutOurSearch(found.noPassage) ? line : `${line} ${found.noPassage}` };
  const isStanding = line.startsWith("Most of ") && !found.passage.includes("epealed");
  return { passage: cut(`${line}${isStanding ? STILL_STANDS : ""}\n${found.passage}`, CHAT_LIMITS.passageChars) };
}

// ─── For a whole search ──────────────────────────────────────────────────────

/** How long a passage waits for what is to be said of its whole law */
const STANDING_TIME_MS = 2500;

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
  const isLaw = (url: string) => allowedAddress(url)?.hostname === "www.legislation.gov.uk";
  /** What is to be said of each law, as far as it is known yet. The whole law is only read when it was named. */
  const lines = results.map(({ title, url }) => (isLaw(url) ? lawLine(title, url, null) : ""));
  const tooLong = after(STANDING_TIME_MS, undefined, stop.signal);
  const find = async ({ title, url }: T, i: number): Promise<Passage> => {
    const page = allowedAddress(url);
    if (!page) return NOT_OPENED;
    if (wordsOf(query).length === 0) return NO_MATCH;
    if (page.hostname === "www.gov.uk") return govUkPassage(page.href, query, wordsOf, stop.signal).catch(() => NOT_READ);
    const standing = named.has(title)
      ? standingOf(page.href, stop.signal).then((read) => void (lines[i] = lawLine(title, url, read)))
      : undefined;
    const passage = await lawPassage(page.href, withoutRepeal(title), named.has(title), query, wordsOf, stop.signal).catch(() => NOT_READ);
    await Promise.race([standing, tooLong]);
    return passage;
  };

  try {
    const finding = results.map((result, i) => (i < CHAT_LIMITS.passagesPerSearch ? find(result, i) : NOT_OPENED));
    // Beside the law that was named, a passage of another, such as the Scottish one, only misleads.
    const answered = new Promise<Passage>((resolve) => {
      results.forEach(async ({ title }, i) => {
        if (named.has(title) && "passage" in (await finding[i])) resolve(FITS_LESS);
      });
    });
    const passages = await Promise.all(
      results.map(({ title }, i) => Promise.race([finding[i], timeUp, ...(named.has(title) ? [] : [answered])]))
    );
    const isAnswered = results.some(({ title }, i) => named.has(title) && "passage" in passages[i]);
    return results.map((result, i) => ({
      ...result,
      ...(isAnswered && !named.has(result.title) && "passage" in passages[i] ? FITS_LESS : afterLine(lines[i], passages[i])),
    }));
  } finally {
    clearTimeout(timer);
    // Pages of laws that fit less may still be on their way.
    stop.abort();
  }
}
