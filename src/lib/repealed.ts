// Says when a law, or a section of it, is no longer the law, from what legislation.gov.uk marks: a title that ends
// "(repealed 1.3.2000)", sections with dots in place of their words, and notes such as "Act repealed (25.5.2018)
// by …". Never from a law's age. Where the site says nothing, neither does this.

/** What is read of a whole law. Only one section and what is left to count of it are held at a time. */
const WHOLE_LAW_BYTES = 6_000_000;
/** No section or note on a real page is near this long. */
const LONGEST_PIECE = 1_000_000;

const PLACES: Record<string, string> = { E: "England", W: "Wales", S: "Scotland", NI: "Northern Ireland" };

const attribute = (tag: string, name: string) => new RegExp(String.raw`\s${name}="([^"]*)"`).exec(tag)?.[1] ?? "";
const plain = (markup: string) => markup.replace(/<[^<>]*>/g, "").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const list = (items: string[]) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);

const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date());
const inWords = (date: string) =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(date));
const datesIn = (text: string) =>
  [...text.matchAll(/\b(\d{1,2})\.\s?(\d{1,2})\.\s?(\d{4})\b/g)].map(([, day, month, year]) => `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`);

/** The letters of places in "E.W.S." and "E+W+S+N.I." */
const placesIn = (letters: string) => (letters.replace(/N\.?\s?I\b\.?/g, "@").match(/[EWS@]/g) ?? []).map((p) => (p === "@" ? "NI" : p));
const namesOf = (places: string[]) => list(Object.keys(PLACES).filter((p) => places.includes(p)).map((p) => PLACES[p]));

// ─── A law's title ───────────────────────────────────────────────────────────

/** How the site ends the title of a law that is wholly repealed: "(repealed 5.11.1993)" */
const TITLE_MARK = /\s*\((repealed|revoked)(?:\s+(\d{1,2}\.\d{1,2}\.\d{4}))?\)\s*$/i;

/** A law's title without the site's mark that it is repealed */
export const withoutRepeal = (title: string) => title.replace(TITLE_MARK, "");

const lawWord = (title: string) => (/\bact\b/i.test(title) ? "Act" : "law");

/** What the title and address in the site's list say of a law. Empty when they say nothing. */
function lineFromTitle(title: string, url: string): string {
  const [mark, verb = "", written = ""] = TITLE_MARK.exec(title) ?? [];
  const word = lawWord(title);
  if (mark) {
    const [date] = datesIn(written);
    if (!date) return `This ${word} has been ${verb.toLowerCase()}.`;
    return date > today() ? `This ${word} is due to be ${verb.toLowerCase()} on ${inWords(date)}.` : `This ${word} was ${verb.toLowerCase()} on ${inWords(date)}.`;
  }
  return /\/(?:ukpga|apgb|aep|aosp)\/.*\/enacted$/.test(url)
    ? `The site has this ${word} only as it was first passed, so it may have been changed or repealed since.`
    : "";
}

// ─── Notes ───────────────────────────────────────────────────────────────────

/** "by Data Protection Act 2018", when a note gives the name of the Act that did it and not only its number */
function repealedBy(note: string): string {
  let text = note;
  // The brackets can hold others: "(with s. 209(1))". Without them, "The Example Act 1995 (Amendment) Regulations 2003" still isn't that Act.
  for (let last = ""; text !== last; ) [last, text] = [text, text.replace(/\([^()]*\)/g, " ")];
  const by = /\brepealed\b[^;]*?\bby\s+(?:virtue of\s+)?(?:the\s+)?([^;,]{3,120}?\sAct\s+\d{4})(?=\s*(?:[,;.]|$))/i.exec(text)?.[1].replace(/\s+/g, " ");
  return by && /^\p{Lu}/u.test(by) ? `, by the ${by}` : "";
}

interface LawNote {
  /** The places it is repealed for. Empty for all of them. */
  places: string[];
  /** Whether it leaves some sections out */
  hasExceptions: boolean;
  by: string;
}

/** What a note such as "Act repealed (E.W.S.) (1.10.2010) by Equality Act 2010" says. Null when it says nothing sure. */
function noteOnLaw(text: string): LawNote | null {
  const rest = /^(?:whole )?act (?:wholly )?repealed\b(?!\s+in part)(.*)$/i.exec(text)?.[1];
  if (rest === undefined) return null;
  const letters = /^\s*\(((?:(?:N\.?\s?I|[EWS])\b\.?[\s,+]*(?:and\s+)?)+)\)/.exec(rest)?.[1] ?? "";
  // Its own dates come before the law that did it, whose sections have brackets of their own.
  const when = rest.split(/\bby\b/)[0];
  const dates = datesIn(when);
  const isPast = dates.length > 0 && dates.every((date) => date <= today());
  // "For certain purposes" and no more says that the rest stands.
  const isSome = /\bpurposes?\b|\bprosp|\bso far as\b|\bextent\b/i.test(when) && !/\botherwise\b|\bnot already in force\b/i.test(when);
  if (!isPast || isSome) return null;
  return { places: placesIn(letters), hasExceptions: /\bexcept\b/i.test(when.split(/\d{1,2}\.\s?\d{1,2}\.\s?\d{4}/)[0]), by: repealedBy(text) };
}

/** What several of them come to: one for England and another for Scotland are for both. */
function together(notes: LawNote[], extent: string[]): LawNote | null {
  const whole = notes.find((n) => n.places.length === 0 && !n.hasExceptions) ?? notes.find((n) => n.places.length === 0);
  if (whole || notes.length === 0) return whole ?? null;
  const places = Object.keys(PLACES).filter((place) => notes.some((n) => n.places.includes(place)));
  const isEverywhere = extent.length > 0 && extent.every((place) => places.includes(place));
  return {
    places: isEverywhere ? [] : places,
    hasExceptions: notes.some((n) => n.hasExceptions),
    by: notes.every((n) => n.by === notes[0].by) ? notes[0].by : "",
  };
}

// ─── Several sections as one ─────────────────────────────────────────────────

/** The sections in "25—35" or "6, 7", as old Acts list repealed ones. Null when they can't be told, as in "5A—7". */
function numbersIn(numbers: string): number[] | null {
  const runs = numbers.replace(/[.\s]/g, "").split(/,|and/).map((run) => /^(\d+)(?:[-–—](\d+))?$/.exec(run));
  if (!runs.every((run) => run !== null)) return null;
  const all = runs.flatMap(([, from, to = from]) => Array.from({ length: Math.min(1000, Math.max(0, Number(to) - Number(from) + 1)) }, (_, i) => Number(from) + i));
  return all.length > 0 ? all : null;
}

/** Whether an entry in a list of contents stands for several repealed sections, this one among them. */
export const isAmongGone = (number: string, entry: { number: string; title: string }) =>
  /^\d+$/.test(number) && ONLY_DOTS.test(entry.title) && (numbersIn(entry.number)?.includes(Number(number)) ?? false);

// ─── One section ─────────────────────────────────────────────────────────────

const DOTS = /(?:[.…]\s*){3}/;
const ONLY_DOTS = /^\s*(?:[.…]\s*){3,}$/;
const HAS_WORDS = /\p{L}/u;
const GONE = /\b(?:repealed|omitted|revoked)\b/i;
const OVER = /\b(?:expired|spent|ceased to have effect)\b/i;

/** What a section says, without its number and title, and without what only points to notes */
const wordsIn = (group: string) => plain(group.replace(/<(Title|Number|Pnumber)\b[^<>]*(?<!\/)>[\s\S]*?<\/\1>/g, " "));

/** Whether the site has marked all of a section as gone, and taken its words away. `notes` are those on it. */
function isMarkedGone(group: string, notes: string[]): boolean {
  // Words that are kept may still hold for some cases, and a picture or a formula is not nothing.
  if (HAS_WORDS.test(wordsIn(group)) || /<(?:Image|Figure|Formula|math)\b/i.test(group)) return false;
  return /^<[^<>]*\sStatus="Repealed"/.test(group) || DOTS.test(plain(group)) || notes.some((note) => GONE.test(note) || OVER.test(note));
}

/** `name` is what to call the section: "Section 15 of this Act" */
export const repealedLine = (name: string, by = "") => `${name} has been repealed${by}, and its words are no longer given.`;

const notesIn = (page: string) =>
  new Map([...page.matchAll(/<Commentary\b([^<>]*)>([\s\S]*?)<\/Commentary>/g)].filter(([, tag]) => attribute(tag, "Type") === "F").map(([, tag, text]) => [attribute(tag, "id"), plain(text)]));

/**
 * What to say of the one section, article or regulation on a page when it is repealed and its words are
 * gone. `name` is what to call it. Null when it has words, or nothing says why it has none.
 */
export function goneLine(page: string, name: string): string | null {
  const [text] = page.split(/<(?:Commentaries|Versions|Resources|ukm:Listed)\b/);
  const group = /<P1group\b[\s\S]*<\/P1group>/.exec(text)?.[0] ?? text.slice(Math.max(0, text.search(/<P1\b/)));
  const all = notesIn(page);
  const notes = [...group.matchAll(/\s(?:Ref|CommentaryRef)="([^"]*)"/g)].flatMap(([, id]) => all.get(id) ?? []);
  if (!isMarkedGone(group, notes)) return null;
  const why = notes.filter((note) => GONE.test(note) || OVER.test(note));
  const [, ...others] = /<Versions\b[\s\S]*?<\/Versions>/.exec(page)?.[0].split(/(?=<P1group\b)/) ?? [];
  if (/\sAltVersionRefs="/.test(group) && others.some((other) => HAS_WORDS.test(wordsIn(other)))) {
    const places = namesOf(placesIn(attribute(group, "RestrictExtent")));
    return `${name} has been repealed${places && ` in ${places}`}, but the site has another version of it for elsewhere in the UK.`;
  }
  // "The section expired" is not a repeal.
  if (why.length > 0 && !why.some((note) => GONE.test(note))) return `${name} is no longer in force, and its words are no longer given.`;
  return repealedLine(name, why.map(repealedBy).find(Boolean));
}

// ─── A whole law ─────────────────────────────────────────────────────────────

export interface Standing {
  /** How many sections the site lists, and how many of them are gone */
  total: number;
  gone: number;
  /** Whether each could be counted, where the site lists several as one */
  isExact: boolean;
  /** The numbers of the others */
  left: string[];
  /** The places the law is for */
  extent: string[];
  note: LawNote | null;
}

/** Reads a whole law as it arrives, and counts the sections that are gone. Null when it is too long, or has none. */
export async function readStanding({ body }: Response): Promise<Standing | null> {
  if (!body) return null;
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const found: Standing = { total: 0, gone: 0, isExact: true, left: [], extent: [], note: null };
  /** Sections with neither words nor dots. The notes, which come last, say whether they are gone. */
  const unsure: { number: string; size: number; refs: string[] }[] = [];
  const goneNotes = new Set<string>();
  const onLaw: LawNote[] = [];
  const TAG = /<(\/?)(Legislation|BlockAmendment|P1group|Schedules|Commentaries|Versions|Commentary)\b[^<>]*>/g;
  let bytes = 0;
  let text = "";
  /** Up to where the text has been looked through */
  let seen = 0;
  let start = -1;
  let quoted = 0;
  let isBody = true;
  let isNotes = false;

  const count = (group: string) => {
    const [, tag = "", inside = ""] = /(<Pnumber\b[^<>]*>)([\s\S]*?)<\/Pnumber>/.exec(group) ?? [];
    const number = plain(inside).replace(/\.$/, "");
    // "1—5" has all but the 1 in an attribute.
    const others = /\d/.test(attribute(tag, "PuncAfter")) ? attribute(tag, "PuncAfter") : "";
    const several = others ? numbersIn(number + others) : null;
    if (others && !several) found.isExact = false;
    const size = several?.length ?? 1;
    found.total += size;
    // One with another version for some place may stand there.
    if (/^<[^<>]*\sAltVersionRefs="/.test(group) || HAS_WORDS.test(wordsIn(group))) found.left.push(number);
    else if (isMarkedGone(group, [])) found.gone += size;
    else unsure.push({ number, size, refs: [...group.matchAll(/\s(?:Ref|CommentaryRef)="([^"]*)"/g)].map((m) => m[1]) });
  };
  const note = (markup: string) => {
    const tag = markup.slice(0, markup.indexOf(">") + 1);
    if (attribute(tag, "Type") !== "F") return;
    const words = plain(markup);
    if (GONE.test(words) || OVER.test(words)) goneNotes.add(attribute(tag, "id"));
    const own = noteOnLaw(words);
    if (own) onLaw.push(own);
  };

  for (;;) {
    const { done, value } = await reader.read();
    if (!done) {
      bytes += value.byteLength;
      text += decoder.decode(value, { stream: true });
    }
    TAG.lastIndex = seen;
    for (let match = TAG.exec(text); match; match = TAG.exec(text)) {
      const [tag, isEnd, name] = match;
      seen = TAG.lastIndex;
      const isEmpty = tag.endsWith("/>");
      if (name === "Legislation" && !isEnd) found.extent = placesIn(attribute(tag, "RestrictExtent"));
      else if (name === "BlockAmendment" && !isEmpty) quoted += isEnd ? -1 : 1;
      else if (/^(?:Schedules|Commentaries|Versions)$/.test(name) && !isEnd && quoted === 0) {
        isBody = false;
        isNotes = name === "Commentaries";
        start = -1;
      } else if ((name === "P1group" && isBody && quoted === 0) || (name === "Commentary" && isNotes)) {
        if (!isEnd && !isEmpty) start = match.index;
        else if (isEnd && start >= 0) {
          (name === "P1group" ? count : note)(text.slice(start, seen));
          start = -1;
        }
      }
    }
    if (done) break;
    // What is left is the start of a section or note, or perhaps of a tag.
    const keepFrom = start >= 0 ? start : Math.max(seen, text.lastIndexOf("<"));
    // A tag that isn't closed yet is looked at again.
    const unclosed = text.lastIndexOf("<");
    seen = Math.max(seen, unclosed > text.lastIndexOf(">") ? unclosed : text.length) - keepFrom;
    text = text.slice(keepFrom);
    start = start >= 0 ? 0 : -1;
    if (bytes > WHOLE_LAW_BYTES || text.length > LONGEST_PIECE) {
      void reader.cancel().catch(() => {});
      return null;
    }
  }
  for (const { number, size, refs } of unsure) {
    if (refs.some((ref) => goneNotes.has(ref))) found.gone += size;
    else found.left.push(number);
  }
  found.note = together(onLaw, found.extent);
  return found.total > 0 ? found : null;
}

const isMostlyGone = ({ total, gone }: Standing) => gone > total / 2;

/** Whether nothing of a law is left to ask for by its name: no section, or only some that its repeal left out */
export const isDead = (standing: Standing) =>
  standing.left.length === 0 || (standing.note !== null && standing.note.places.length === 0 && isMostlyGone(standing));

/**
 * What to say of a law that is repealed, or mostly, from its title in the site's list and from the law
 * itself, if that could be read. Empty when most of it stands, or the site doesn't say.
 */
export function lawLine(title: string, url: string, standing: Standing | null): string {
  const fromTitle = lineFromTitle(title, url);
  if (!standing || standing.note?.places.length) return standing ? standingLine(standing, title) : fromTitle;
  return fromTitle ? fromTitle.replace(/\.$/, `${standing.note?.by ?? ""}.`) : standingLine(standing, title);
}

function standingLine(standing: Standing, title: string): string {
  const { total, gone, isExact, left, extent, note } = standing;
  const word = lawWord(title);
  const by = note?.by ?? "";
  if (note && note.places.length > 0) {
    const elsewhere = extent.filter((place) => !note.places.includes(place));
    const rest = elsewhere.length > 0 ? ` What is left of it may still apply in ${namesOf(elsewhere)}.` : "";
    return `This ${word} has been repealed in ${namesOf(note.places)}${by}.${rest}`;
  }
  if (left.length === 0) return note && !note.hasExceptions ? `This ${word} has been repealed${by}.` : `All the sections of this ${word} have been repealed${by}.`;
  if (note && !note.hasExceptions && !isMostlyGone(standing)) {
    return `This ${word} has been repealed${by}. The site still gives ${isExact ? `${left.length} of its ${total}` : "some of its"} sections, which may apply to some cases.`;
  }
  if (!isMostlyGone(standing)) return "";
  const names = left.length <= 5 && left.every(Boolean) ? ` Only section${left.length > 1 ? "s" : ""} ${list(left)} ${left.length > 1 ? "are" : "is"} left.` : "";
  return `Most of this ${word} has been repealed${by}${isExact ? `: ${gone} of its ${total} sections` : ""}.${names}`;
}
