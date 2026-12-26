// Says whether a part of a law is in force, from what legislation.gov.uk gives with its text: a mark on
// parts with no start date yet, notes on when each part started, and starts that the site has listed but
// not worked into the text. The text itself reads the same whether or not it is law yet.
// Also says when a part is about to change, from the changes that the site lists but has not made yet.

const PLACES: Record<string, string> = { E: "England", W: "Wales", S: "Scotland", "N.I.": "Northern Ireland" };

/** One start of a part of a law. */
interface Start {
  /** As in "2027-01-01". Empty for one in the past without a date, as at Royal Assent. */
  date: string;
  /** Whether it is for some purposes, or for some of the words */
  isSome: boolean;
  /** The letters of the places it is for. Empty for all of them. */
  places: string[];
  /** Whether the note says that the rest has not started */
  isRestLater?: boolean;
}

interface Note {
  type: string;
  text: string;
}

interface Subsection {
  number: string;
  /** What was put in with its number */
  insertions: string[];
  isEmpty: boolean;
}

/** Where something is in a section: ["6", "a", "ii"] for (6)(a)(ii), and nothing for all of it */
type Path = string[];

/** A section, regulation, article or paragraph, or what holds several, as a schedule does */
interface Part {
  id: string;
  number: string;
  address: string;
  isMarked: boolean;
  startDate: string;
  extent: string[];
  /** The notes at its number or title, those anywhere in it, and what was put in with its number */
  ownNotes: string[];
  notes: string[];
  insertions: string[];
  subsections: Subsection[];
  /** Every subsection, item and part of an item */
  paths: Path[];
  above: Part[];
  isSection: boolean;
}

const plain = (markup: string) => markup.replace(/<[^<>]*>/g, "").replace(/\s+/g, " ").trim();
const attribute = (tag: string, name: string) => new RegExp(String.raw`\s${name}="([^"]*)"`).exec(tag)?.[1] ?? "";

// ─── Reading the page ────────────────────────────────────────────────────────

/** An address without what differs between two pages for the same part of a law */
const samePart = (address: string) =>
  address.replace(/^https?:/, "").replace(/(\/(\d{4}-\d\d-\d\d|enacted|made|created|adopted))+$/, "");

/** The end of the address of one of several versions, as in "/section/34/england+wales" */
const OF_PLACE = /\/(?:england|wales|scotland|ni)(?:\+(?:england|wales|scotland|ni))*$/;

/** All parts of a law on a page that have an address, without those only quoted because the law puts them in another. */
function partsIn(xml: string): Part[] {
  const parts: Part[] = [];
  const wholeExtent = attribute(/<[^<>]*\sRestrictExtent="[^<>]*>/.exec(xml)?.[0] ?? "", "RestrictExtent");
  const open: { name: string; part?: Part; subsection?: Subsection; start: number }[] = [];
  // The group around a section has the marks, and the section has the address.
  let group = "";
  let quoted = 0;
  let isTitleOfGroup = false;
  let groupNotes: string[] = [];
  for (const { 0: tag, 1: isEnd, 2: name, index } of xml.matchAll(/<(\/?)([\w:]+)\b[^<>]*>/g)) {
    if (name === "BlockAmendment" && !tag.endsWith("/>")) quoted += isEnd ? -1 : 1;
    if (quoted > 0 || name === "BlockAmendment") continue;
    if (isEnd) {
      const closed = open.pop();
      // Its number is not always the one in its id, as when two versions of a subsection are shown.
      const holder = open.at(-1)?.subsection;
      if (name === "Pnumber" && closed && holder) holder.number = plain(xml.slice(closed.start, index)) || holder.number;
      if (closed?.subsection) closed.subsection.isEmpty = !/[a-z]/i.test(plain(standing(xml.slice(closed.start, index))));
      continue;
    }
    const part = open.findLast((o) => o.part)?.part;
    const subsection = open.findLast((o) => o.subsection)?.subsection;
    const parent = open.at(-1);
    const note = attribute(tag, name === "CommentaryRef" ? "Ref" : "CommentaryRef");
    if (note) {
      const at = open.findLastIndex((o) => /^(Pnumber|Number|Title)$/.test(o.name));
      const holder = open[at - 1];
      if (isTitleOfGroup && holder?.name === "P1group") groupNotes.push(note);
      else {
        part?.notes.push(note);
        if (holder?.part || holder?.name === "TitleBlock") part?.ownNotes.push(note);
        // A note there can also be on what will come in its place.
        const isPutIn = /^(Addition|Substitution)$/.test(name) && open[at]?.name === "Pnumber";
        if (isPutIn && holder?.part) part?.insertions.push(note);
        if (isPutIn && holder?.subsection) subsection?.insertions.push(note);
      }
    }
    if (tag.endsWith("/>")) continue;
    const opened: (typeof open)[number] = { name, start: index };
    const id = attribute(tag, "id");
    const address = attribute(tag, "DocumentURI");
    if (name === "P1group") {
      group = tag;
      groupNotes = [];
    }
    if (name === "Title") isTitleOfGroup = parent?.name === "P1group";
    if (address && /^(P1|Part|Chapter|Pblock|PsubBlock|Schedule)$/.test(name)) {
      const isSection = name === "P1";
      const marks = isSection && parent?.name === "P1group" ? `${group} ${tag}` : tag;
      const extent = attribute(marks, "RestrictExtent");
      const above = open.flatMap((o) => o.part ?? []);
      opened.part = {
        id,
        number: samePart(address).replace(OF_PLACE, "").split("/").at(-1) ?? "",
        address: samePart(address),
        isMarked: /\sStatus="Prospective"/.test(marks),
        startDate: attribute(marks, "RestrictStartDate"),
        extent: extent ? extent.split("+") : above.findLast((p) => p.extent.length > 0)?.extent ?? wholeExtent.split("+").filter(Boolean),
        ownNotes: [],
        notes: isSection && parent?.name === "P1group" ? [...groupNotes] : [],
        insertions: [],
        subsections: [],
        paths: [],
        above,
        isSection,
      };
      parts.push(opened.part);
    } else if (part?.isSection && id.startsWith(`${part.id}-`)) {
      const path = id.slice(part.id.length + 1).split("-");
      if (/^P[2-5]$/.test(name)) part.paths.push(path);
      if (name === "P2") {
        opened.subsection = { number: path[0], insertions: [], isEmpty: false };
        part.subsections.push(opened.subsection);
      }
    }
    open.push(opened);
  }
  return parts;
}

/** The words of a text that were not repealed, and no dots in their place. */
const standing = (xml: string) =>
  xml.replace(/<Repeal\b[^<>]*\/>/g, "").replace(/<Repeal\b[^<>]*>[\s\S]*?<\/Repeal>|<Pnumber\b[^<>]*>[\s\S]*?<\/Pnumber>/g, "");

function notesIn(page: string): Map<string, Note> {
  return new Map(
    [...page.matchAll(/<Commentary\b([^<>]*)>([\s\S]*?)<\/Commentary>/g)].map(([, tag, text]) => [
      attribute(tag, "id"),
      { type: attribute(tag, "Type"), text: plain(text) },
    ])
  );
}

// ─── Reading a note ──────────────────────────────────────────────────────────

const DATE = /\b(\d{1,2})\.\s?(\d{1,2})\.\s?(\d{4})\b/;
/** What a note says after its dates: the law that set them */
const SOURCE = /,?\s*(?:\b(?:by|see)\b|\(with\b)[\s\S]*$/;
const ALL_THE_REST = /\bnot already\b|\bremaining\b|\ball other\b/;
const SOME = /\bpurposes?\b|\bso far as\b|\bextent\b|\bexcept\b|\btemp\b|\bareas?\b|\bpart(?:ly|ially)?\b|\bfor the\b/;
/** "1.6.2004 except in relation to W." is in full for all other places */
const EXCEPT_PLACES = /\bexcept (?=(?:for|in relation to) (?:N\.\s?I|[EWS])\.)((?:for|in relation to) (?:(?:N\.\s?I|[EWS])\.(?:,?\s(?:and\s)?)?)+)/;
const FOR_PLACES = /\b(?:for|in relation to) ((?:(?:N\.\s?I|[EWS])\.(?:,?\s(?:and\s)?)?)+)/g;

const placesIn = (text: string) =>
  [...text.matchAll(FOR_PLACES)].flatMap(([, places]) => places.match(/N\.\s?I\.|[EWS](?=\.)/g) ?? []).map((p) => (p.startsWith("N") ? "N.I." : p));

/**
 * The starts in words such as "6.1.2026 for specified purposes, 6.4.2026 in so far as not already in
 * force" or "for certain purposes at Royal Assent and otherwise at 1.10.2010".
 */
function startsIn(text: string): Start[] {
  const pieces = text
    .replace(/\bnot already in force\b/g, "not already")
    .split(/(?<!\d{4})[,;]?\s+(?:and\s+)?(?:in force\s+)?(?=otherwise\b)|[,;]\s*(?:and\s+)?(?:at\s+)?(?=\d)|\s+(?=and\s+(?:at\s+)?\d)/);
  const starts: (Start & { isBare: boolean; isLimitFirst: boolean; joinsNext: boolean })[] = [];
  for (const [i, whole] of pieces.entries()) {
    const outside = placesIn(EXCEPT_PLACES.exec(whole)?.[1] ?? "");
    const piece = whole.replace(EXCEPT_PLACES, "");
    const [found, day, month, year] = DATE.exec(piece) ?? [];
    if (!found && /\bprosp/.test(piece)) continue;
    const endOf = /\bend of (\d{4})\b/.exec(piece)?.[1];
    const date = found ? `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}` : endOf ? `${endOf}-12-31` : "";
    const places = outside.length > 0 ? Object.keys(PLACES).filter((p) => !outside.includes(p)) : placesIn(piece);
    const isOther = /\botherwise\b/.test(piece);
    const last = starts.at(-1);
    const isBare = !isOther && !ALL_THE_REST.test(piece) && !SOME.test(piece) && places.length === 0;
    const start = {
      date,
      isSome: !isOther && !ALL_THE_REST.test(piece) && SOME.test(piece),
      places,
      isBare,
      isLimitFirst: found !== undefined && /\bfor\b|\bso far\b/.test(piece.slice(0, piece.indexOf(found))),
      joinsNext: pieces[i + 1]?.startsWith("and ") ?? false,
    };
    // "For certain purposes at 1.1.2001, 1.2.2001 and 1.3.2001"
    if (isBare && last?.isLimitFirst) Object.assign(start, { isSome: last.isSome, places: last.places, isLimitFirst: true });
    starts.push(start);
  }
  // "26.7.2002 and 1.1.2003 for specified purposes"
  for (const [i, start] of [...starts.entries()].reverse()) {
    const next = starts[i + 1];
    if (start.isBare && !start.isLimitFirst && start.joinsNext && next) Object.assign(start, { isSome: next.isSome, places: next.places });
  }
  const isRestLater = /\botherwise prosp/.test(text);
  // The notes have slips, such as "3.11.3008" for 2008.
  return starts.filter((s) => s.date < yearsFromNow(FAR_AHEAD) && isDay(s.date)).map(({ date, isSome, places }) => ({ date, isSome, places, isRestLater }));
}

const FAR_AHEAD = 20;
/** Not "2027-13-41". Empty for a start without a date. */
const isDay = (date: string) => !date || (!Number.isNaN(Date.parse(date)) && new Date(date).toISOString().startsWith(date));
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date());
const yearsFromNow = (years: number) => today().replace(/^\d+/, (year) => String(Number(year) + years));

// ─── What a note is on ───────────────────────────────────────────────────────

const NUMBER = String.raw`(?:[A-Z]{0,2}\d+[A-Z\d]*|[IVX]+[A-Z]?)\b`;
const TO = String.raw`\s*(?:-|–|\bto\b)\s*`;
const AND = String.raw`\s*,\s*(?:and\s+)?|\s+and\s+`;
/** Finds "Ss. 78A-78YC, 79", with the numbers in the first group */
const named = (kinds: string) =>
  new RegExp(String.raw`(?<![\w.])(?:${kinds})\b[.:]?\s*(${NUMBER}(?:(?:${TO}|${AND})${NUMBER})*)`, "g");
const SECTIONS = named("[Ss]s?|[Ss]ections?|[Pp]aras?|[Aa]rts?|[Rr]egs?|[Rr]ules?|[Rr]s?");
const HOLDERS = { schedule: named("[Ss]chs?|[Ss]chedules?"), part: named("[Pp]ts?|[Pp]arts?"), chapter: named("[Cc]hs?|[Cc]hapters?") };

const ROMAN_DIGITS: Record<string, number> = { I: 1, V: 5, X: 10 };
/** "2A" for "IIA", as a part can have either on the page and in the note */
const inDigits = (number: string) =>
  number.toUpperCase().replace(/^[IVX]+/, (roman) =>
    String([...roman].reduce((sum, c, i) => sum + (ROMAN_DIGITS[c] < (ROMAN_DIGITS[roman[i + 1]] ?? 0) ? -1 : 1) * ROMAN_DIGITS[c], 0))
  );

/** In the order of a law: 78A, 78Y, 78YA, 79 */
function isUpTo(a: string, b: string): boolean {
  const [x, y] = [a, b].map((n) => n.match(/\d+|\D+/g) ?? []);
  const at = x.findIndex((piece, i) => piece !== y[i]);
  if (at < 0 || y[at] === undefined) return at < 0;
  return /\d/.test(x[at]) && /\d/.test(y[at]) ? Number(x[at]) < Number(y[at]) : x[at] < y[at];
}

/**
 * Whether the words before "inserted" or "in force" can mean a section. A note on others is often at its
 * number too: that of section 79 has "Pt. 2A (ss. 78A-78YC) inserted".
 */
function isOn(words: string, { number, address, above }: Part): boolean {
  const said = words.replace(/(?<=\w)(?:(?:\s*(?:-|–|,|and|to))?\s*\(\w{1,5}\))+/g, "");
  const listed = (kind: RegExp) => [...said.matchAll(kind)].flatMap(([, list]) => list.split(new RegExp(AND)));
  const has = (items: string[], own: string) =>
    items.some((item) => {
      const [from, to = from] = item.split(new RegExp(TO)).map(inDigits);
      return from === to ? from === own : isUpTo(from, own) && isUpTo(own, to);
    });
  const isInHolder = (kind: keyof typeof HOLDERS) => {
    const items = listed(HOLDERS[kind]);
    const own = above.map((p) => new RegExp(String.raw`/${kind}/(\w+)`).exec(p.address)?.[1]).findLast(Boolean);
    return items.length === 0 || (own ? has(items, inDigits(own)) : kind !== "schedule" || address.includes("/schedule"));
  };
  const sections = listed(SECTIONS);
  return isInHolder("schedule") && (sections.length > 0 ? has(sections, inDigits(number)) : isInHolder("part") && isInHolder("chapter"));
}

/** The parts of a section that are meant, and those that are not */
interface Scope {
  paths: Path[];
  except: Path[];
}

const isWithin = (path: Path, whole: Path) => whole.every((name, i) => path[i] === name);
const EVERYTHING: Scope = { paths: [[]], except: [] };

const ROMAN = /^[ivx]+$/;
const isNextLetter = (name: string, last: string) => name.length === 1 && name.charCodeAt(0) === last.charCodeAt(0) + 1;

/** The parts named in brackets after the number of their section, as in "(2)-(4), (10)(a)(ii)". */
function pathsIn(brackets: string, all: Path[]): Path[] {
  const found: Path[] = [];
  let last: Path = [];
  for (const [, isRange, name] of brackets.matchAll(/(-|–|to)?\s*\((\w+)\)/g)) {
    const top = last.filter((n) => /^\d/.test(n));
    const item = last[top.length];
    const isInItem = last.length > top.length + 1;
    let above: Path;
    if (/^\d/.test(name)) above = [];
    else if (item && ROMAN.test(name) && (isInItem || !(isRange || isNextLetter(name, item)))) above = [...top, item];
    else above = top;
    const path = [...above, name];
    // The whole of it was not meant, as more came after.
    if (above.length > 0 && above.length === last.length && isWithin(above, last)) found.pop();
    const beside = all.filter((p) => p.length === path.length && isWithin(p, above)).map((p) => p.at(-1)!);
    const [from, to] = [beside.indexOf(last[above.length]), beside.indexOf(name)];
    if (isRange && from >= 0 && to > from) found.push(...beside.slice(from + 1, to + 1).map((n) => [...above, n]));
    else found.push(path);
    last = path;
  }
  return found;
}

/** The scope of words such as "S. 18(2)-(4), (10)(11)" or "S. 117 (except s. 117(4)(a))", for a section. */
function scopeIn(text: string, { number, paths }: Part): Scope {
  // "S. 118(1)(a)(m) (in so far as it relates to s. 111) (n)(2)-(10)"
  const [said, excepted = ""] = text.replace(/\s*\(in so far as (?:[^()]|\([^()]*\))*\)/g, "").split(/\bexcept\b/);
  const ofOwn = (words: string) => {
    const own = [
      ...words.matchAll(new RegExp(String.raw`(?<![\w./(])${number}(?![\w./])((?:\s*(?:-|–|,|and|to)?\s*\(\w+\))*)`, "gi")),
    ].at(-1);
    return pathsIn(own?.[1] ?? "", paths);
  };
  const named = ofOwn(said);
  return { paths: named.length > 0 ? named : [[]], except: ofOwn(excepted) };
}

/**
 * Whether the site marks a heading above as not in force. That is also on sections that have started, so it only
 * counts for what is left out of the notes on a section, when they give a start for the rest.
 */
const isMarkedAbove = ({ above }: Part) => above.some((p) => p.isMarked);

/** What one note, or one listed start, says about some or all of a section */
interface Fact {
  scope: Scope;
  /** None when it says that it isn't in force */
  starts: Start[];
}

const KIND = String.raw`(?:ss?|schs?|sch|paras?|pts?|ch|arts?|regs?|rules?|rs?|act)\b`;
const IN_FORCE = new RegExp(
  String.raw`([^;]*?)(?:\b(not|wholly|partly)\s+)?\bin force\b([^;]*?)(?=;|\s+and\s+(?:${KIND}[^;]*?)?in force\b|$)`,
  "gi"
);

/** The facts in a note such as "S. 5(1)(2) in force at 6.1.2026 for specified purposes by S.I. 2026/3" */
function factsIn(note: string, part: Part): Fact[] {
  const facts: (Fact & { isHeading: boolean })[] = [];
  const text = note
    .replace(/\bnot already in force\b/g, "not already")
    .replace(/:\s+(?=Act\b)/g, "; ")
    // "by S.I. 1991/96, art. 3 S. 87(7) in force at 1.4.1991"
    .replace(/(?<=\d)\s+(?=S\. \d\w*[\s()\w-]* in force\b)/g, "; ");
  for (const [, before, how, after] of text.matchAll(IN_FORCE)) {
    const isSame = !/\d/.test(before) && facts.length > 0;
    if (!isSame && !isOn(before, part)) continue;
    const scope = isSame ? facts.at(-1)!.scope : scopeIn(before, part);
    const isNot = how?.toLowerCase() === "not";
    const isPartly = how?.toLowerCase() === "partly";
    // "Pt. II partly in force" doesn't say that this section is.
    if (isPartly && !isSame && before.search(SECTIONS) < 0) continue;
    const starts = isNot ? [] : startsIn(after.replace(SOURCE, ""));
    // Without a start only when it says so, not when its date was a slip.
    const isHeading = isPartly && starts.every((s) => !s.date) && !/\bRoyal Assent\b/.test(after);
    if (isNot || starts.length > 0) facts.push({ scope, isHeading, starts: starts.map((s) => ({ ...s, isSome: s.isSome || isPartly })) });
  }
  // "S. 36 partly in force; s. 36(1)(2) in force at 1.10.2010" has no start for (3). When it goes no further
  // than Royal Assent, it was not kept up, and tells nothing of what came after.
  const isKeptUp = isMarkedAbove(part) || facts.some((f) => f.starts.some((s) => s.date));
  return facts.map(({ scope, starts, isHeading }) => ({ scope, starts: isHeading && isKeptUp ? [] : starts }));
}

/** The starts in a note on a section put in later, as in "S. 4A inserted (1.5.2026 for specified purposes) by …" */
function insertedIn({ type, text }: Note, part: Part): Start[] {
  if (type !== "F" || /^words\b/i.test(text) || !isOn(text.split(/\b(?:inserted|substituted|added)\b/)[0], part)) return [];
  const dates = /\b(?:inserted|substituted|added)\s*(?:\([EWSNI.,\s]+\)\s*)?\(([^()]*)\)/.exec(text)?.[1];
  // "Ss. 11A, 11B inserted (31.7.2013 for the insertion of s. 11B, 1.9.2013 in so far as not already in force)"
  const own = dates?.replace(/[\d. ]+ for the insertion of ([^,;]*)[,;]?/g, (all, sections: string) =>
    new RegExp(String.raw`\b${part.number}\b`, "i").test(sections) ? all : ""
  );
  return own && DATE.test(own) ? startsIn(own) : [];
}

// ─── Listed starts ───────────────────────────────────────────────────────────

/** Of what a page lists before the text, the kinds that say when the law starts or changes. */
export const LISTED_ELEMENTS = ["ukm:UnappliedEffect", "ukm:ComingIntoForce"];

const startTag = (element: string) => element.slice(0, element.indexOf(">") + 1);
const isAboutStart = (element: string) => /^<[^<>]*\sType="coming into force"/.test(element);

/**
 * Whether a listed element is needed for the marks on the page at this path, as in "/ukpga/1996/18/section/108".
 * A law can have hundreds of changes waiting, and most are to other sections.
 */
export function isNeededFor(element: string, path: string): boolean {
  if (element.startsWith("<ukm:ComingIntoForce") || isAboutStart(element)) return true;
  if (!isAboutChange(element) || !/<ukm:InForce\b[^<>]*\sDate="/.test(element)) return false;
  // A paragraph of a schedule can have more than its number after that of the schedule, so all of that one is kept.
  const id = /\/((?:section|regulation|article|rule)\/\w+|schedule(?:\/(?!(?:paragraph|part|chapter|crossheading)\/)\w+)?)(?=\/)/.exec(path)?.[1].replace("/", "-").toLowerCase();
  if (!id) return false;
  const { refs, ranges } = affectedBy(element);
  // The parts of the law around a section are not in its path.
  const isAround = (ref: string) => !/^(?:section|regulation|article|rule)-|\bparagraph-/.test(ref);
  return refs.length === 0 || ranges.length > 0 || refs.some((ref) => isAround(ref) || `${ref.toLowerCase()}-`.startsWith(`${id}-`));
}

interface Affected {
  /** As in "section-108-3-ha" */
  refs: string[];
  ranges: { kind: string; from: string; to: string }[];
}

/** The parts of the law that a listed change or start is on. */
function affectedBy(effect: string): Affected {
  const affected = /<ukm:AffectedProvisions>([\s\S]*?)<\/ukm:AffectedProvisions>/.exec(effect)?.[1] ?? "";
  // No real one is on so many, and each is compared with the others.
  const refs = [...affected.matchAll(/\sRef="([^"]*)"/g)].slice(0, 500).map((m) => m[1]);
  return {
    // "Sch. 5 para. 2" has one for the schedule too, which is not all meant.
    refs: refs.filter((ref) => !refs.some((other) => other.startsWith(`${ref}-`))),
    ranges: [...affected.matchAll(/<ukm:SectionRange\b[^<>]*>/g)].flatMap(([tag]) => {
      const [, kind, from] = /^(.*-)(\w+)$/.exec(attribute(tag, "Start")) ?? [];
      const end = attribute(tag, "End");
      return kind && end.startsWith(kind) ? [{ kind, from, to: end.slice(kind.length) }] : [];
    }),
  };
}

const isIn = ({ refs, ranges }: Affected, id: string) =>
  refs.includes(id) ||
  ranges.some(({ kind, from, to }) => {
    const own = id.startsWith(kind) ? id.slice(kind.length) : "";
    return /^\w+$/.test(own) && isUpTo(from, own) && isUpTo(own, to);
  });

const listedEffects = (page: string) => page.match(/<ukm:UnappliedEffect\b[^<>]*(?<!\/)>[\s\S]*?<\/ukm:UnappliedEffect>/g) ?? [];

/** The dates of a listed change or start, with what each is limited to */
const listedStarts = (effect: string): { starts: Start[]; limits: string }[] =>
  [...effect.matchAll(/<ukm:InForce\b[^<>]*>/g)].flatMap(([tag]) => {
    const date = attribute(tag, "Date") && attribute(tag, "Date").split("-").map(Number).reverse().join(".");
    const limits = `${attribute(tag, "Qualification")} ${attribute(tag, "OtherQualification")}`.replace(/^(?:Other|wholly in force) /, "");
    return date ? [{ starts: startsIn(`${date} ${limits}`), limits: limits.trim() }] : [];
  });

/** The starts that the site lists for a section but has not worked into its text and notes yet. */
function listedFacts(page: string, part: Part): Fact[] {
  const ids = [part.id, ...part.above.map((p) => p.id)];
  return listedEffects(page).flatMap((effect) => {
    if (!isAboutStart(effect)) return [];
    const affected = affectedBy(effect);
    if (!ids.some((id) => isIn(affected, id)) && !affected.refs.some((ref) => ref.startsWith(`${part.id}-`))) return [];
    const starts = listedStarts(effect).flatMap((s) => s.starts);
    return starts.length > 0 ? [{ scope: scopeIn(attribute(startTag(effect), "AffectedProvisions"), part), starts }] : [];
  });
}

/** The start dates of a whole set of regulations or an order, which are not given for each part. */
const lawStarts = (page: string) =>
  [...(/<ukm:ComingIntoForce>[\s\S]*?<\/ukm:ComingIntoForce>/.exec(page)?.[0] ?? "").matchAll(/<ukm:DateTime\b[^<>]*>/g)]
    .map(([tag]) => attribute(tag, "Date"))
    .filter((date) => date && date < yearsFromNow(FAR_AHEAD))
    .sort();

// ─── What it comes to ────────────────────────────────────────────────────────

const inWords = (date: string) =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(date));

const list = (items: string[]) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);
const inPlaces = (places: string[]) => (places.length > 0 ? ` in ${list(places.map((p) => PLACES[p] ?? p))}` : "");

const MAX_CHARS = 350;
const NOT_YET = "not in force yet";
const NOT_SHOWN = "not shown as in force yet";
const MAY_BE = "may be wholly in force";
const SOME_ONLY = "in force only in part or for some cases";

/** How long after the last start "for some purposes" the rest has probably started too, though the notes don't say */
const LONG_YEARS = 10;

type State = "full" | "maybe" | "some" | "none";
const joined = (states: State[]): State =>
  new Set(states).size === 1 ? states[0] : states.every((s) => s === "full" || s === "maybe") ? "maybe" : "some";

/** What to say of one subsection, or of all of a section. Nothing when it is in force, or the page doesn't say. */
function stateOf(path: Path, facts: Fact[], part: Part, now: string): string {
  const below = part.paths.filter((p) => p.length > path.length && isWithin(p, path));
  const smallest = below.filter((p) => !below.some((other) => other.length > p.length && isWithin(other, p)));
  const pieces = smallest.length > 0 ? smallest : [path];
  const covers = ({ scope }: Fact, piece: Path) =>
    scope.paths.some((p) => isWithin(piece, p)) && !scope.except.some((p) => isWithin(piece, p));
  /** Says something of a smaller part of the piece than the page shows apart */
  const isInside = ({ scope }: Fact, piece: Path) => scope.paths.some((p) => p.length > piece.length && isWithin(p, piece));

  const about = facts.filter((f) => pieces.some((piece) => covers(f, piece) || isInside(f, piece)));
  const starts = about.flatMap((f) => f.starts);
  const begun = starts.filter((s) => s.date <= now);
  const later = starts.filter((s) => s.date > now).sort((a, b) => (a.date < b.date ? -1 : 1));
  // Without a word that it hasn't started, a page that is silent says nothing either way.
  const isSaidNot = (piece: Path) =>
    part.isMarked ||
    (isMarkedAbove(part) && facts.length > 0 && !facts.some((f) => covers(f, piece))) || facts.some((f) => covers(f, piece) && (f.starts.length === 0 || f.starts.every((s) => s.date > now)));
  // One "at Royal Assent" has no date, but the law has a year.
  const yearOf = (s: Start) => s.date.slice(0, 4) || (/\/[a-z]+\/(\d{4})\//.exec(part.address)?.[1] ?? "");
  const isLongAgo = (s: Start) => !s.isRestLater && (s.date || `${yearOf(s)}-12-31`) < yearsFromNow(-LONG_YEARS);
  const at = (piece: Path, place: string): State => {
    const isHere = (s: Start) => s.date <= now && (s.places.length === 0 || !place || s.places.includes(place));
    const whole = about.filter((f) => covers(f, piece)).flatMap((f) => f.starts).filter(isHere);
    if (whole.some((s) => !s.isSome && (s.places.length === 0 || place))) return "full";
    if (later.length === 0 && whole.length > 0 && whole.every(isLongAgo)) return "maybe";
    const isBegun = whole.length > 0 || about.some((f) => isInside(f, piece) && f.starts.some(isHere));
    return isBegun ? "some" : isSaidNot(piece) || starts.length > 0 ? "none" : "full";
  };
  const places = part.extent.length > 0 && starts.some((s) => s.places.length > 0) ? part.extent : [""];
  const states = places.map((place) => joined(pieces.map((piece) => at(piece, place))));
  const [full, maybe, some, none] = (["full", "maybe", "some", "none"] as const).map((state) => places.filter((_, i) => states[i] === state));

  if (part.isMarked && begun.length > 0) {
    const date = begun.map((s) => s.date).sort().at(-1);
    return `marked as not in force yet, but with a start date that has passed${date ? ` (${inWords(date)})` : ""}, so it may be in force`;
  }
  if (full.length === places.length) return "";
  const lastYear = begun.filter((s) => s.isSome).map(yearOf).sort().at(-1);
  const itMayBe = `${MAY_BE}${full.length + maybe.length === places.length && full.length === 0 ? "" : inPlaces(maybe)}, as the site's notes list starts for some cases only, the last${lastYear ? ` in ${lastYear}` : " long ago"}`;
  if (maybe.length === places.length) return itMayBe;
  const next = later[0];
  const placesOfNext = next?.places.filter((p) => part.extent.length === 0 || part.extent.includes(p)) ?? [];
  const when = next ? `${next.isSome ? " for some cases or in part" : ""}${inPlaces(placesOfNext)} on ${inWords(next.date)}` : "";
  if (none.length === places.length) {
    return next ? `${NOT_YET}, due to start${when}` : `${part.isMarked ? NOT_YET : NOT_SHOWN}, with no start date given`;
  }
  const rest = next ? `, with more due to start${when}` : "";
  if (some.length === places.length) {
    const only = begun.every((s) => s.places.length > 0) ? places.filter((p) => begun.some((s) => s.places.includes(p))) : [];
    return SOME_ONLY + inPlaces(only) + rest;
  }
  return (
    [
      full.length > 0 && `in force${inPlaces(full)}`,
      some.length > 0 && `${SOME_ONLY}${inPlaces(some)}`,
      none.length > 0 && `not shown as in force${inPlaces(none)}`,
      maybe.length > 0 && itMayBe,
    ].filter(Boolean).join(", ") + rest
  );
}

/** The same year for all parts that may be in force, so that they can be said together */
function inOneYear<T extends { state: string }>(states: T[]): T[] {
  const YEAR = /(?<=the last in )\d{4}/;
  const last = states.flatMap((s) => YEAR.exec(s.state) ?? []).sort().at(-1) ?? "";
  return states.map((s) => ({ ...s, state: s.state.replace(YEAR, last) }));
}

/** "Ss. 25A, 25B and cross-heading inserted", and not "S. 25A(3) inserted" or "S. 25A heading substituted" */
const isOnWhole = (note: string) => /^(?:Ss?|Paras?|Arts?|Regs?)\. [\w\s,-]*\b(?:inserted|substituted|added)\b/.test(note) && !/^\w+\. \w+ (?:cross-?)?(?:heading|title)/.test(note);

/** What to say of each subsection of a section, or of the section as a whole */
function statesOf(part: Part, page: string, notes: Map<string, Note>, now: string): { label: string; state: string }[] {
  const read = (ids: string[]) => [...new Set(ids)].flatMap((id) => notes.get(id) ?? []);
  const lastDate = (starts: Start[]) => starts.map((s) => s.date).sort().at(-1) ?? "";
  /** For words put in for some purposes, nothing says that the rest has started, so that is said first. */
  const inserted = (ids: string[]): Fact[] => {
    const found = read(ids).map((note) => insertedIn(note, part)).filter((starts) => starts.length > 0);
    const last = found.sort((a, b) => (lastDate(a) < lastDate(b) ? -1 : 1)).at(-1);
    return last ? [{ scope: EVERYTHING, starts: [] }, { scope: EVERYTHING, starts: last }] : [];
  };
  const noted = (ids: string[]) => read(ids).filter((n) => n.type === "I").flatMap((n) => factsIn(n.text, part));

  // A second, fuller note on the same is sometimes at the title only.
  const ofWhole = part.insertions.length === 0 ? [] : part.notes.filter((id) => isOnWhole(notes.get(id)?.text ?? ""));
  const facts = [inserted([...part.insertions, ...ofWhole]), noted(part.notes), noted(part.above.flatMap((p) => p.ownNotes))].find((f) => f.length > 0) ?? [];
  const listed = listedFacts(page, part);
  if (part.startDate > now && part.startDate < yearsFromNow(FAR_AHEAD)) listed.push({ scope: EVERYTHING, starts: [{ date: part.startDate, isSome: false, places: [] }] });

  const subsections = part.subsections.filter((s) => !s.isEmpty);
  if (subsections.length === 0) return [{ label: "", state: stateOf([], [...facts, ...listed], part, now) }];
  return subsections.map(({ number, insertions }) => {
    const own = inserted(insertions.filter((id) => !part.insertions.includes(id)));
    return { label: `(${number})`, state: stateOf([number], [...(own.length > 0 ? own : facts), ...listed], part, now) };
  });
}

/** The same thing said of several parts in a row is said once: "(1) to (4): not in force yet". */
function together(states: { label: string; state: string }[]): string {
  const runs: { labels: string[]; state: string }[] = [];
  for (const { label, state } of states) {
    const last = runs.at(-1);
    if (last?.state === state) last.labels.push(label);
    else runs.push({ labels: [label], state });
  }
  const said = [...new Set(runs.map((r) => r.state).filter(Boolean))];
  const span = (labels: string[]) => (labels.length < 3 ? labels : [`${labels[0]} to ${labels.at(-1)}`]);
  return said.map((state) => `${list(runs.filter((r) => r.state === state).flatMap((r) => span(r.labels)))} ${state}`).join("; ");
}

const sentence = (text: string) =>
  `${text[0].toUpperCase()}${text.slice(1)}${text.includes(SOME_ONLY) ? ". This page doesn't say which" : ""}: `;

/** The part of the law at this address, or else the first section, and the sections in it. */
function asked(page: string, address: string): { part: Part; sections: Part[] } | null {
  const parts = partsIn(page.replace(/<(Commentaries|Versions|Resources|ukm:Listed)\b[\s\S]*$/, ""));
  const part = parts.find((p) => p.address === samePart(address)) ?? parts.find((p) => p.isSection);
  return part ? { part, sections: part.isSection ? [part] : parts.filter((p) => p.isSection && p.above.includes(part)) } : null;
}

/**
 * A line for before the title of a part of a law that is not, or not wholly, in force. Empty when it is
 * in force, and when the page doesn't tell. `address` says which part, as the first section is meant without.
 */
export function startMark(page: string, address = ""): string {
  const now = today();
  const found = asked(page, address);
  if (!found) return "";
  const { part, sections } = found;
  const notes = notesIn(page);
  const isAtMostMaybe = ({ state }: { state: string }) => !state || (state.includes(MAY_BE) && !state.includes(SOME_ONLY) && !state.includes("not shown"));
  const states = inOneYear(
    part.isSection
      ? statesOf(part, page, notes, now)
      : sections.map((p) => {
          const own = inOneYear(statesOf(p, page, notes, now));
          const isOne = own.every((s) => s.state === own[0].state);
          const state = isOne ? own[0].state : own.every(isAtMostMaybe) ? own.find((s) => s.state)!.state : "not all in force yet";
          return { label: `paragraph ${p.number}`, state };
        })
  );

  if (states.every((s) => !s.state)) {
    const dates = lawStarts(page);
    const later = dates.filter((date) => date > now);
    if (later.length === 0) return "";
    if (later.length === dates.length) return sentence(`${NOT_YET}, due to start on ${inWords(later[0])}${later.length > 1 ? ", with some of this law later still" : ""}`);
    return sentence(`some of this law is only due to start on ${inWords(later[0])}, and this page doesn't say which parts`);
  }
  if (states.every((s) => s.state === states[0].state)) return sentence(states[0].state);
  // A passage has little room, and this is not what was asked.
  if (states.every(isAtMostMaybe)) {
    const all = together(states);
    return sentence(all.length > MAX_CHARS ? states.find((s) => s.state)!.state : all);
  }
  const all = `not all in force: ${together(states)}`;
  return sentence(all.length > MAX_CHARS ? "not all in force, and its parts have different start dates" : all);
}

// ─── Changes that are waiting ────────────────────────────────────────────────

/** A change to the words of a law, and not one that only has them read in another way for some cases */
const isAboutChange = (effect: string) => {
  const tag = startTag(effect);
  const type = attribute(tag, "Type");
  return (
    // "false" is for a change that the site will not make, as when its words were gone already.
    attribute(tag, "RequiresApplied") === "true" &&
    /^(?:(?:words?|entry|entries)\b.*\s)?(?:inserted|added|substituted|omitted|repealed|revoked|renumbered)\b/.test(type)
  );
};
const REMOVED = /^(?:omitted|repealed|revoked)$/;
/** "Act" for all of a law */
const WHOLE_LAW = /^(?:Act|Order|Regulations|Regs?\.?|Rules)$/;

interface Change {
  date: string;
  isSome: boolean;
  places: string[];
  /** The site's own words on whom it is for, as in "for the tax year 2028-29 and subsequent tax years" */
  limits: string;
  law: string;
  /** Whether all of what was asked goes, or gets other words */
  whole: "" | "removing" | "replacing";
  /** The subsections, or for a schedule the paragraphs. None when it can't be said. */
  removed: string[];
  affected: string[];
  added: string[];
}

/** The number that comes after "3A" or "7", as in "3B" and "8" */
const numberAfter = (number: string) =>
  number.replace(/\d+$|[A-Ya-y]$/, (end) => (/\d/.test(end) ? String(Number(end) + 1) : String.fromCharCode(end.charCodeAt(0) + 1)));

/** "3A", "3B" and "3C" for a range from "3A" to "3C". Only its ends, when it can't be counted. */
function numbersIn({ from, to }: { from: string; to: string }): string[] {
  const numbers = [from];
  while (numbers.length < 50 && numbers.at(-1) !== to) numbers.push(numberAfter(numbers.at(-1)!));
  return numbers.at(-1) === to ? numbers : [from, to];
}

/** What a listed change does to the part asked for, or null when it is on something else. */
function changeTo(part: Part, sections: Part[], effect: string): Pick<Change, "whole" | "removed" | "affected" | "added"> | null {
  const type = attribute(startTag(effect), "Type");
  const provisions = attribute(startTag(effect), "AffectedProvisions").replace(/ and (?:words?|(?:cross-)?headings?)\b/g, "");
  // Such as "s. 20 heading", which leaves the rule as it is.
  if (/\bheading\b/.test(provisions)) return null;
  const isRemoved = REMOVED.test(type);
  const isPutIn = /^(?:inserted|added)$/.test(type);
  // "S. 139(1) Table" is not all of (1).
  const isExact = !/\b(?!paras?\b|regs?\b|arts?\b|rules?\b|sch\b)[a-z]{3,}/i.test(provisions.replace(/\([^()]*\)/g, ""));
  const none = { whole: "" as const, removed: [], affected: [], added: [] };
  const isAll = isExact && (isRemoved || type === "substituted");
  const whole = { ...none, whole: isRemoved ? ("removing" as const) : ("replacing" as const) };
  if (WHOLE_LAW.test(provisions)) return isRemoved ? whole : null;

  const to = affectedBy(effect);
  // Words of a whole part of a law are changed in some of its sections, and it doesn't say which.
  if (part.above.some((p) => isIn(to, p.id))) return isAll ? whole : null;
  if (isIn(to, part.id)) {
    if (isAll) return whole;
    // One that is put in as a whole can't be the one on the page.
    return isExact && isPutIn ? null : none;
  }
  if (!part.isSection) {
    const inside = sections.filter((s) => isIn(to, s.id) || to.refs.some((ref) => ref.startsWith(`${s.id}-`)));
    if (inside.length > 0) return { ...none, affected: inside.map((s) => nameOf(s)) };
    return to.refs.some((ref) => ref.startsWith(`${part.id}-`)) ? none : null;
  }
  const shown = [...new Set(part.paths.map((path) => path[0]))];
  const found = to.refs.filter((ref) => ref.startsWith(`${part.id}-`)).map((ref) => ref.slice(part.id.length + 1).split("-"));
  for (const range of to.ranges.filter((r) => r.kind === `${part.id}-`)) {
    const between = shown.filter((n) => isUpTo(range.from, n) && isUpTo(n, range.to));
    found.push(...(isPutIn || between.length === 0 ? numbersIn(range) : between).map((n) => [n]));
  }
  if (found.length === 0) return null;
  const tops = [...new Set(found.map(([top]) => top))];
  // The site takes "s. 357CHA" for a chapter of section 357.
  if (tops.some((top) => !/^(?:[A-Z]{0,2}\d+[A-Z]{0,3}|[A-Za-z]{1,3})$/.test(top))) return null;
  const gone = tops.filter((top) => isRemoved && isExact && found.every((path) => path[0] !== top || path.length === 1));
  const isAdded = (top: string) => isPutIn && !shown.includes(top);
  return { ...none, removed: gone, affected: tops.filter((top) => !gone.includes(top) && !isAdded(top)), added: tops.filter(isAdded) };
}

const kindOf = ({ address, isSection }: Part) =>
  /\/(section|regulation|article|rule|paragraph|schedule)\/[^/]*$/.exec(address)?.[1] ?? (isSection ? "section" : "part of the law");
const nameOf = (part: Part) => `${kindOf(part)} ${part.number}`;

/** A limit in the site's words, short and plain enough to repeat */
const isPlain = (limits: string) => /^(?:for|in relation to|unless) [a-z\d ,-]{1,90}$/i.test(limits);

/** The changes to a part of a law that have a date, but are not in its text. */
function changesTo(part: Part, sections: Part[], page: string): Change[] {
  return listedEffects(page).filter(isAboutChange).flatMap((effect) => {
    const what = changeTo(part, sections, effect);
    if (!what) return [];
    const year = attribute(startTag(effect), "AffectingYear");
    // Some titles are in two languages.
    const title = plain(/<ukm:AffectingTitle>([\s\S]*?)<\/ukm:AffectingTitle>/.exec(effect)?.[1] ?? "").split(" / ")[0];
    const law = title && `the ${title.replace(/^The /, "")}`;
    return listedStarts(effect).flatMap(({ starts, limits }) => {
      const isKnown = /\bin force\b|\bpurposes\b/.test(limits) || placesIn(limits).length > 0;
      const words = !isKnown && isPlain(limits) ? limits : "";
      return starts
        // A law changes others from its own year on, and one from before it is a slip.
        .filter((s) => s.date >= year && (s.places.length === 0 || part.extent.length === 0 || s.places.some((p) => part.extent.includes(p))))
        .map(({ date, isSome, places }) => ({ ...what, date, places, law, limits: words, isSome: words ? false : isSome || (limits !== "" && !isKnown) }));
    });
  });
}

/** The day, place, law and subsections of changes on one day, or on some days that have all passed. */
function describe(changes: Change[], part: Part, sections: Part[], hasDetail: boolean): string {
  const dates = [...new Set(changes.map((c) => c.date))].sort().map(inWords);
  const places = changes.every((c) => c.places.length > 0) ? Object.keys(PLACES).filter((p) => changes.some((c) => c.places.includes(p))) : [];
  const limits = changes.every((c) => c.limits === changes[0].limits) ? changes[0].limits : "";
  const isLimited = (c: Change) => c.isSome || (c.limits !== "" && !limits);
  const isMixed = !changes.every(isLimited) && changes.some((c) => isLimited(c) || (c.places.length > 0 && places.length === 0));
  const some = isMixed ? ", some of it for some cases only" : changes.every(isLimited) ? " for some cases" : "";
  const on = `on ${list(dates)}${inPlaces(places)}${some}${limits && ` (${limits})`}`;
  if (!hasDetail) return on;

  const laws = [...new Set(changes.map((c) => c.law))];
  const by = laws.includes("") ? "" : laws.length > 2 ? `, by ${laws.length} laws` : `, by ${list(laws)}`;
  const all = (names: string[]) => [...new Set(names)];
  const removed = all(changes.flatMap((c) => c.removed));
  const added = all(changes.flatMap((c) => c.added)).sort((a, b) => (isUpTo(a, b) ? -1 : 1));
  const affected = all(changes.flatMap((c) => c.affected)).filter((name) => !removed.includes(name));
  const shown = all(part.isSection ? part.paths.map((path) => path[0]) : sections.map(nameOf));
  const order = all([...shown, ...removed, ...affected]);
  // The first subsection has no number of its own on some pages.
  if (order.length > shown.length) order.sort((a, b) => (isUpTo(a, b) ? -1 : 1));
  /** "(1) to (3) and (5)" */
  const span = (names: string[]) => {
    const runs: string[][] = [];
    for (const name of names) {
      const last = runs.at(-1);
      const before = last?.at(-1) ?? "";
      if (last && (order.includes(name) ? order[order.indexOf(name) - 1] === before : numberAfter(before) === name)) last.push(name);
      else runs.push([name]);
    }
    const label = (name: string) => (part.isSection ? `(${name})` : name);
    return list(runs.flatMap((run) => (run.length < 3 ? run.map(label) : [`${label(run[0])} to ${label(run.at(-1)!)}`])));
  };
  const inOrder = (names: string[]) => order.filter((name) => names.includes(name));
  const whole = changes.find((c) => c.whole)?.whole;
  // When one of them doesn't say what it is on, a list of the others would look complete.
  const isUnclear = changes.some((c) => !c.whole && c.removed.length + c.affected.length + c.added.length === 0);
  const what = whole
    ? `${whole} the whole ${kindOf(part)}`
    : isUnclear
      ? ""
      : list([
          removed.length > 0 ? `removing ${span(inOrder(removed))}` : "",
          affected.length > 0 ? `affecting ${span(inOrder(affected))}` : "",
          added.length > 0 ? `adding ${span(added)}` : "",
        ].filter(Boolean));
  return `${on}${by}${what && `, ${what}`}`;
}

/**
 * A line for before the title of a part of a law that is due to change, or that has changed when the page
 * doesn't show it yet. Says nothing of the new words, as the page doesn't have them. Empty when no change
 * with a date is waiting: many without one were never started.
 */
export function changeMark(page: string, address = ""): string {
  const found = asked(page, address);
  if (!found) return "";
  const { part, sections } = found;
  const now = today();
  const changes = changesTo(part, sections, page).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  if (changes.length === 0) return "";
  const passed = changes.filter((c) => c.date <= now);
  const coming = changes.filter((c) => c.date > now);
  const next = coming.filter((c) => c.date === coming[0].date);
  const later = [...new Set(coming.map((c) => c.date))].slice(1).map(inWords);
  const said = (hasDetail: boolean) =>
    [
      passed.length > 0 && `A change to this ${kindOf(part)} was due ${describe(passed, part, sections, hasDetail)}. The text here may not show it yet`,
      next.length > 0 &&
        `${passed.length > 0 ? "Another change" : `A change to this ${kindOf(part)}`} is due ${describe(next, part, sections, hasDetail)}${
          later.length > 0 ? `, with more due ${later.length > 1 ? `from ${later[0]} to ${later.at(-1)}` : `on ${later[0]}`}` : ""
        }${passed.length > 0 ? "" : ". The text here doesn't show it yet"}`,
    ].filter(Boolean).join(". ") + ": ";
  const all = said(true);
  return all.length > MAX_CHARS ? said(false) : all;
}
