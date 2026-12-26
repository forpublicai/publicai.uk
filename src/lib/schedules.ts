import { CARDINALS, ORDINALS, numeral } from "./numerals";

// The schedules at the end of a law: how a question asks for one by its number, and what the data of
// legislation.gov.uk has in one. A schedule is numbered apart from the sections, and its paragraphs
// apart from those of other schedules.

// ─── Asking for a schedule ───────────────────────────────────────────────────

export interface ScheduleAsked {
  /** Such as "1", "2ZA" or "B1", in small letters, and the same for "first" and "I" */
  number: string;
  part?: string;
  paragraph?: string;
  /** A ground, case or group, in a schedule that lists those under headings such as "Case 1" */
  entry?: { name: keyof typeof ENTRIES; number: string };
}

/** What a schedule can list by number, as a search gives it */
const ENTRIES = { ground: "ground", case: "Case", group: "Group" };

const YEAR = String.raw`(?:1[2-9]|20)\d\d\b`;
/** As in "2", "2ZA" and "B1", but not "3rd" */
const NUMBER = String.raw`(?!${YEAR}|\d+(?:st|nd|rd|th)\b)[a-z]{0,2}\d{1,3}[a-z]{0,3}\b(?!\.\d)`;
const NUMERAL = String.raw`(?:${NUMBER}|[ivxl]+\b|(?:${CARDINALS.join("|")})\b)`;
const SUBS = String.raw`(?:\s*\(\w{1,5}\))*`;
const MORE = String.raw`(?:\s*(?:,|-|–|\band\b|\bor\b|\bto\b)\s*${NUMBER}${SUBS})*`;

/** "XI" or "one", but not as in "in case I leave" and "in case one tenant leaves" */
const IN_WORDS = String.raw`(?:(?<!\b(?:in|the|my|a|any|this|that)\s+\w+\s+)|(?=\w+\s*(?:$|[,.;:?!)]|(?:of|to|in|under)\b)))(?:[ivxl]+|${CARDINALS.join("|")})\b`;

const PIECES = {
  // The paragraphs of a group are called items.
  paragraph: String.raw`\b(?:para(?:graph)?|item)s?\b\.?\s*(${NUMBER})${SUBS}${MORE}`,
  entry: String.raw`\b(?:${Object.keys(ENTRIES).join("|")})s?\b\s*(?:(?:no\b\.?|number)\s*)?(${NUMBER}|${IN_WORDS})${MORE}`,
  part: String.raw`\bpart\s+(${NUMERAL})`,
};
const PIECE = `(?:${Object.values(PIECES).join("|")})`;
const SCHEDULE = String.raw`(?:\b(?:${ORDINALS.join("|")}|\d{1,2}(?:st|nd|rd|th))\s+schedule\b|\bsch(?:edule)?s?\b\.?\s*(?:(?:no\b\.?|number)\s*)?${NUMERAL}${SUBS}${MORE})`;
const OF = String.raw`[\s,:;()]*(?:(?:of|in|to|under|from)\s+)?(?:the\s+)?`;
const THEN = String.raw`[\s,:;(–-]*(?:in\s+)?(?:the\s+)?`;
/** "Paragraph 3 of Part 1 of Schedule 2", in whatever order */
const ASKED = new RegExp(`(?:${PIECE}${OF}){0,2}${SCHEDULE}(?:${THEN}${PIECE}\\)?){0,3}`, "gi");

// "Schedule" can be a verb, or a plan: "Can my landlord schedule 2 viewings?", "a schedule 3 weeks long".
const MODAL = String.raw`\b(?:can|could|will|would|must|should|may|might|cannot|can['’]?t|won['’]?t)`;
const NOT_A_SUBJECT = String.raw`(?:of|in|to|under|from|by|with|for|on|about|and|or|the|a|say|says|read|use|see|find|is|does|what|how|when|why|where|which|if)`;
const AS_A_VERB = new RegExp(
  [
    String.raw`${MODAL}\s+(?:[\w'’]+\s+){0,2}(?!${NOT_A_SUBJECT}\s)[\w'’]+\s+$`,
    String.raw`\b(?!${NOT_A_SUBJECT}\s)[\w'’]+\s+${MODAL}\s+(?:not\s+)?$`,
    String.raw`\b(?:i|we|they|you|he|she|(?:want|need|like|try|trying|have|has|able|allowed|going)s?\s+to)\s+$`,
  ].join("|"),
  "i"
);
const A_TIME = /^\s*(?:%|(?:minutes?|hours?|days?|weeks?|fortnights?|months?|years?|times|per)\b)/i;

/** The number after "schedule", or before it */
const numberIn = (written: string) => {
  const [run] = new RegExp(SCHEDULE, "i").exec(written) ?? [""];
  const [, nth, number] =
    new RegExp(String.raw`^(?:(\w+)\s+schedule\b|sch(?:edule)?s?\b\.?\s*(?:(?:no\b\.?|number)\s*)?(${NUMERAL}))`, "i").exec(run) ?? [];
  return numeral(nth ?? number ?? "");
};

/** Whether words like "schedule 2" are the name of one. With a capital, they always are. */
function isName(written: string, before: string, after: string): boolean {
  if (/\bSch/.test(written)) return !/^Sch\w*\s+i$/.test(written);
  if (/\bsch\w*\s+i$/.test(written) || AS_A_VERB.test(before)) return false;
  // "I want to schedule two visits"
  if (new RegExp(String.raw`\bschedules?\s+(?:${CARDINALS.join("|")})$`, "i").test(written)) {
    return /^\s*(?:$|[,.;:?!)]|(?:of|to|in|under|says?|act)\b)/i.test(after);
  }
  return !A_TIME.test(after);
}

/** A text with each schedule it asks for swapped for something else, along with its part and paragraph. */
export const swapSchedules = (text: string, swap: (written: string) => string): string =>
  text.replace(ASKED, (written: string, ...rest) => {
    const at = rest.find((value) => typeof value === "number") as number;
    return isName(written, text.slice(0, at), text.slice(at + written.length)) ? swap(written) : written;
  });

const pieceIn = (kind: keyof typeof PIECES, text: string) => {
  const number = new RegExp(PIECES[kind], "i").exec(text)?.[1];
  return number && numeral(number);
};

const entryIn = (text: string): ScheduleAsked["entry"] => {
  const [written, number] = new RegExp(PIECES.entry, "i").exec(text) ?? [];
  const name = (Object.keys(ENTRIES) as (keyof typeof ENTRIES)[]).find((n) => written?.toLowerCase().startsWith(n));
  return name && number ? { name, number: numeral(number) } : undefined;
};

/** The number in a heading such as "Case 1", "Case XI" or "Group 6— Education", or null when it isn't one of those */
export const entryNumber = (name: keyof typeof ENTRIES, heading: string): string | null => {
  const number = new RegExp(`^${name}\\s+(\\d+[a-z]*|[ivxl]+|${CARDINALS.join("|")})(?![\\da-z])`, "i").exec(heading)?.[1];
  return number ? numeral(number) : null;
};

/** "Case 1", as a search gives it */
export const entryName = ({ name, number }: NonNullable<ScheduleAsked["entry"]>): string => `${ENTRIES[name]} ${number.toUpperCase()}`;

/** The first schedule a text asks for by number, or null. */
export function scheduleIn(text: string): ScheduleAsked | null {
  let found = "";
  const rest = swapSchedules(text, (written) => {
    found ||= written;
    return " ";
  });
  if (!found) return null;
  return {
    number: numberIn(found),
    // "Part 7" somewhere else can be of the law, or of another.
    part: pieceIn("part", found),
    paragraph: pieceIn("paragraph", found) ?? pieceIn("paragraph", rest),
    entry: entryIn(found) ?? entryIn(rest),
  };
}

/** A text without the schedule it asks for, nor the paragraph, ground, case or group of it. */
export const withoutSchedule = (text: string, by = " "): string =>
  swapSchedules(text, () => by).replace(new RegExp(`${PIECES.paragraph}|${PIECES.entry}`, "gi"), " ");

/** A text where "schedule 2 viewings" has lost the word that would look like a schedule's name once other words are gone. */
export const withoutPlan = (text: string): string =>
  scheduleIn(text) ? text : text.replace(new RegExp(String.raw`\bsch(?:edule)?s?\b\.?(?=\s*${NUMERAL})`, "gi"), " ");

/** As a search gives it: "Schedule 2 Part 1 paragraph 3" */
export const scheduleName = ({ number, part, paragraph, entry }: ScheduleAsked): string =>
  [
    `Schedule ${number.toUpperCase()}`,
    part && `Part ${part.toUpperCase()}`,
    paragraph && `paragraph ${paragraph.toUpperCase()}`,
    entry && entryName(entry),
  ]
    .filter(Boolean)
    .join(" ");

/** The schedule asked for before, when a question goes on to another part of it: "And paragraph 4?" */
export function samePlaceIn(before: string, question: string): string | null {
  const schedule = scheduleIn(before);
  const [part, paragraph] = (["part", "paragraph"] as const).map((kind) => pieceIn(kind, question));
  const entry = entryIn(question);
  if (!schedule || !(part || paragraph || entry)) return null;
  return scheduleName({ number: schedule.number, part: part ?? schedule.part, paragraph, entry });
}

// ─── Reading a schedule ──────────────────────────────────────────────────────

/** A part, chapter or group of paragraphs */
export interface Holder {
  kind: string;
  /** The markup of its number and title */
  number: string;
  title: string;
  address: string;
}

/** A paragraph, or words that are in none */
export interface ScheduleUnit {
  /** The markup of its number. Empty for words in no paragraph. */
  number: string;
  address: string;
  xml: string;
  /** What it is in, the nearest last, without the schedule */
  holders: Holder[];
}

export interface ScheduleText extends Holder {
  units: ScheduleUnit[];
}

const HOLDERS = /^(?:Schedule|Part|Chapter|Pblock|PsubBlock|P1group)$/;

const addressIn = (tag: string) => /\sDocumentURI="([^"]*)"/.exec(tag)?.[1] ?? "";

/** The first schedule in a law's data, in its paragraphs. A section it puts in another law is no paragraph of it. */
export function readSchedule(xml: string): ScheduleText | null {
  const from = xml.search(/<Schedule\b/);
  if (from < 0) return null;
  const text = xml.slice(from);
  const units: ScheduleUnit[] = [];
  const holders: Holder[] = [];
  /** The element being read whole, and how many of its name are open in it */
  let whole: { name: string; tag: string; start: number; depth: number } | undefined;

  for (const { 0: tag, 1: isEnd, 2: name, index } of text.matchAll(/<(\/?)([\w:]+)\b[^<>]*>/g)) {
    const isEmpty = tag.endsWith("/>");
    if (whole) {
      if (name !== whole.name || isEmpty) continue;
      whole.depth += isEnd ? -1 : 1;
      if (whole.depth > 0) continue;
      const element = text.slice(whole.start, index + tag.length);
      const holder = holders.at(-1);
      if (name === "Number" && holder) holder.number ||= element;
      else if (name === "Title" && holder) holder.title ||= element;
      else if (name === "TitleBlock" && holder) holder.title ||= /<Title\b[^>]*>[\s\S]*?<\/Title>/.exec(element)?.[0] ?? "";
      else if (name !== "Reference") {
        const above = holders.slice(1).filter((h) => h.number || h.title);
        const isParagraph = name === "P1";
        const last = units.at(-1);
        const isSamePlace = last && !last.number && last.holders.length === above.length && above.every((h, i) => h === last.holders[i]);
        if (!isParagraph && isSamePlace) last.xml += element;
        else {
          units.push({
            number: isParagraph ? (/^<P1\b[^>]*>\s*<Pnumber\b[^>]*>([\s\S]*?)<\/Pnumber>/.exec(element)?.[1] ?? "") : "",
            address: (isParagraph && addressIn(whole.tag)) || (above.findLast((h) => h.address) ?? holders[0]).address,
            xml: element,
            holders: above,
          });
        }
      }
      whole = undefined;
    } else if (isEnd) {
      if (!HOLDERS.test(name)) continue;
      const closed = holders.pop();
      if (closed && holders.length === 0) return { ...closed, units };
    } else if (HOLDERS.test(name)) {
      if (!isEmpty) holders.push({ kind: name, number: "", title: "", address: addressIn(tag) });
    } else if (name !== "ScheduleBody" && !isEmpty) {
      whole = { name, tag, start: index, depth: 1 };
    }
  }
  return null;
}
