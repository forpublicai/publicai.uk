import { formatStreamPart, streamText, type FinishReason, type LanguageModelV1 } from "ai";
import { CHAT_LIMITS, type ChatMessage } from "./chat-limits";
import { modes, type Mode, type ModeId } from "./modes";
import { inLawWords, isAboutRenting, isAskedFromElsewhere, isOnlyAboutOurSearch, isPlanningAct, isPlanningElsewhere, isRentersRightsAct, isShortFor, lawKnownFor, lawOfWellKnown, lawReference, sharedName, turnsToOtherAct, withActOfYear, withoutPlaces, withoutYear, type LawReference } from "./passages";
import { samePlaceIn, withoutPlan } from "./schedules";
import { isStopWord, topicWords as stemsOf, type LawSearchOptions } from "./tools";

// Search first, then ask the model. The site runs the mode's searches itself and hands the model
// the results, for models that often answer from memory when left to call the tools. The README
// says how to turn it on.

export type SearchFirstModes = { ok: true; modes: ModeId[] } | { ok: false; error: string };

/** The modes named in CHAT_SEARCH_FIRST. None if it isn't set. */
export function searchFirstModesFromEnv(): SearchFirstModes {
  const names = (process.env.CHAT_SEARCH_FIRST ?? "")
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);
  const known = Object.keys(modes);
  if (!names.every((name) => known.includes(name))) {
    return {
      ok: false,
      error: `The demo is not yet configured. CHAT_SEARCH_FIRST can only name these modes: ${known.join(", ")}.`,
    };
  }
  return { ok: true, modes: names as ModeId[] };
}

// ─── What to search for ──────────────────────────────────────────────────────

/** Points back at something said before: "how long does it take?" */
const POINTS_BACK =
  /\b(it|its|they|them|their|theirs|these|those|he|him|his|she|her|hers)\b|\b(this|that)\b(?! (morning|afternoon|evening|week|weekend|month|year|spring|summer|autumn|winter)\b)/i;
const CARRIES_ON = /^\s*(and|but|or|so|then|also|what about|how about|what if)\b/i;
/** Asks about something it names itself: "what is a tribunal?", but not "what is the deadline?" */
const NAMES_ITS_TOPIC =
  /^\s*(tell me about|explain|define|(what|who)(['’]s| is| are| was| were)) (?!(the|it|its|they|their|this|that|these|those|he|his|she|her)\b)/i;
const ASKS_FOR_NEWS = /\b(news|headlines?|stories)\b/i;

/** Everyday words that the news search's list of empty words doesn't have */
const ALSO_EMPTY = /^(receive|received|letter|letters|sent|long)$/i;

function keyWords(text: string): string[] {
  const words = text.match(/[\p{L}\p{N}][\p{L}\p{N}'’&-]*/gu) ?? [];
  const kept = words.filter((word) => !isStopWord(word) && !ALSO_EMPTY.test(word));
  return kept.map((word) => word.replace(/['’]s?$/i, ""));
}

/** Words that ask about a topic without naming one */
const ASKS_ABOUT_A_TOPIC =
  /^(pay|cost|costs|fee|fees|deadline|time|times|apply|work|works|start|starts|stop|end|ends|people)$/i;

const topicWords = (text: string) => keyWords(text).filter((word) => !ASKS_ABOUT_A_TOPIC.test(word));

/**
 * Whether a question only makes sense with the one before it. If in doubt, it does: a few words too
 * many do less harm than a search without its topic.
 */
function isFollowUp(question: string): boolean {
  if (CARRIES_ON.test(question)) return true;
  if (NAMES_ITS_TOPIC.test(question)) return false;
  // "I got a county court judgment. What does it mean?" says what "it" is.
  const back = POINTS_BACK.exec(question);
  if (back && topicWords(question.slice(0, back.index)).length < 3) return true;
  // "How close was the vote?" means a vote already spoken of, more often than not.
  const needed = /\bthe\b/i.test(question) ? 3 : 2;
  return !ASKS_FOR_NEWS.test(question) && topicWords(question).length < needed;
}

/** Turns to another part of the same law: "what about deposits?", but not "what about in Wales?" */
const TURNS_TO = /^\s*((and|but|or|so|then|also)\s+)?(what|how) about (?!(in|if|when|for|it|this|that|they|them)\b)/i;
/** "A section 106 agreement" is a thing with a name of its own, whatever law came before. */
const IS_A_KIND = /\ban?\s+(section|s\.?|article|regulation|rule|schedule)\s*\d/i;

const lawIn = (question: string, said: { isRentingTalk?: boolean; isPlanning?: boolean } = {}) =>
  lawReference(question, (word) => (isStopWord(word) ? [] : [word]), said);

interface Asked {
  /** Every question so far */
  all: string[];
  /**
   * The latest question, last, after what it carries on from: the question that set the topic, the
   * one that named the law, and the one just before.
   */
  questions: string[];
  /** The law and section they are about, such as "Housing Act 1988 section 21". Empty if no law was named. */
  law: string;
  /** Whether that section is an article */
  isArticle: boolean;
  /** The same for GOV.UK, which has pages about "section 21 notices", whatever Act that is in. */
  guidanceLaw: string;
  /** A section of some other law, named beside that one. It would find the wrong section of this one. */
  otherSection: string;
  /** Whether a question names the law, or asks for a section that the planning mode knows by its number */
  isLawAskedFor: boolean;
}

function whatIsAsked(messages: readonly ChatMessage[], isPlanning: boolean): Asked {
  const all = messages.filter((m) => m.role === "user").map((m) => m.content);
  const last = all.length - 1;
  let topic = 0;
  let lawAt = 0;
  const none = { law: "", section: "", place: "", otherSection: "", isByNumber: false, lawBeside: "", nameOnly: "", isOtherAct: false, isYearAssumed: false };
  let current = none;
  /** The last year given for each name that several Acts share. It comes before the Act best known for a section. */
  const yearGiven = new Map<string, string>();

  all.forEach((asked, i) => {
    // "And section 1 of the 2025 Act?"
    const question = withActOfYear(asked, current.law);
    const isRentingTalk = current.isByNumber || all.slice(topic, i).some(isAboutRenting);
    let own: LawReference = lawIn(question, { isRentingTalk, isPlanning });
    // After "What does the Equality Act 2010 say?", section 21 is most likely in that Act. The Renters'
    // Rights Act is the exception, as it is known for ending another Act's section 21.
    const isOfEarlierLaw = current.law && !current.isByNumber && (current.section || !isRentersRightsAct(current.law));
    if (own.byNumber === "likely" && isOfEarlierLaw) own = { ...own, law: "", byNumber: undefined };

    const nameAsked = own.isYearAssumed ? own.law.replace(/ \d{4}$/, "") : own.law;
    const isShort = !own.isOtherAct && own.law !== "" && current.law !== "" && isShortFor(nameAsked, current.law);
    // A law no one named says nothing about other sections: section 11 is in another Act.
    const isOfSameLaw =
      isShort || (current.law && !current.isByNumber && own.section && !own.law && !IS_A_KIND.test(question));
    if (!isFollowUp(question) && !isOfSameLaw) {
      topic = i;
      current = none;
    }
    if (own.law && !isShort) {
      lawAt = i;
      const { law, section, place, otherSection, lawBeside } = own;
      const nameOnly = own.dated.includes(law) ? "" : (sharedName(law) ?? "");
      const isByNumber = own.byNumber !== undefined;
      current = { law, section, place, otherSection, isByNumber, lawBeside, nameOnly, isOtherAct: own.isOtherAct, isYearAssumed: own.isYearAssumed };
    } else if (current.law) {
      if (current.nameOnly && turnsToOtherAct(question, current.nameOnly)) {
        current = { ...current, law: current.nameOnly, isOtherAct: true };
      }
      // "Does the Housing Act cover lodgers?" is about the whole Act, not the section before.
      // "What about ground 10?" is still about the schedule before.
      const samePlace = own.section ? null : samePlaceIn(current.section, question);
      const isElsewhere = isShort || (TURNS_TO.test(question) && topicWords(own.rest).length > 0);
      // After "Did the Renters' Rights Act 2025 end section 21?", section 8 isn't in that Act either.
      const isOther =
        !own.law &&
        (current.otherSection !== "" ||
          (own.isThing && !current.section) ||
          (current.isByNumber && own.section !== ""));
      const section = own.section || samePlace || (isElsewhere ? "" : current.section);
      // After article 3 of the First Protocol, "and article 2?" is in it too, but "what does article 3
      // say about torture?" isn't.
      const isAnother = own.law !== "" || (own.section !== "" && topicWords(own.rest).length > 0);
      current = {
        ...current,
        section: isOther ? "" : section,
        place: own.place || (isAnother ? "" : current.place),
        otherSection: own.otherSection || (isOther && own.section) || current.otherSection,
      };
    }
    for (const law of [...own.dated.filter((law) => law !== own.law), ...own.dated.filter((law) => law === own.law)]) {
      const name = sharedName(law);
      if (name) yearGiven.set(name, law);
    }
    // Without a year from the visitor, each section is looked at anew: that section 98 of "the Employment
    // Rights Act" is in the Act of 1996 doesn't say where section 23 is. Nor does any of them for
    // someone who said they live in Scotland, where the name means another law.
    const { nameOnly, section } = current;
    if (nameOnly && section && !current.isOtherAct) {
      const known = lawOfWellKnown(nameOnly, section);
      const given = yearGiven.get(nameOnly);
      const isKnown = known !== undefined && (given !== undefined || !isAskedFromElsewhere(all.slice(0, i + 1), nameOnly));
      current = { ...current, law: isKnown ? (given ?? known) : nameOnly };
    }
    // The planning Act of 1990 isn't the one of someone in Scotland, unless they gave its year.
    if ((current.isByNumber || current.isYearAssumed) && isPlanningElsewhere(current.law, all.slice(0, i + 1))) {
      current = { ...current, law: current.isByNumber ? "" : withoutYear(current.law), isYearAssumed: false };
    }
  });

  const { law, otherSection, isByNumber, lawBeside, isYearAssumed } = current;
  // Where an article is counts as part of its number.
  const isArticle = /^a/i.test(current.section);
  const section = [current.section, isArticle && current.place].filter(Boolean).join(" ");
  return {
    all,
    questions: all.filter((_, i) => i === topic || (i > topic && (i >= last - 1 || (current.law && i === lawAt)))),
    law: [law, section].filter(Boolean).join(" "),
    isArticle,
    // GOV.UK's planning pages rarely give the year of the Act.
    guidanceLaw: [isByNumber ? lawBeside : isYearAssumed && isPlanningAct(law) ? withoutYear(law) : law, section].filter(Boolean).join(" "),
    otherSection,
    isLawAskedFor: law !== "" && (!isByNumber || isPlanningAct(law)),
  };
}

/**
 * How many key words to send to each search. legislation.gov.uk needs every word to appear, so it
 * gets few. The name of a law, its year and a section come before these and don't count. The news
 * search is left out: it takes whole questions and picks out the topic itself.
 */
const MOST_KEY_WORDS: Record<string, number> = {
  gov_guidance_search: 8,
  planning_search: 8,
  legislation_search: 3,
};

const MOST_BESIDE_ARTICLE = 20;

function queryFor(toolName: string, { questions, law: lawNamed, isArticle, guidanceLaw, otherSection }: Asked): string {
  const isLaw = toolName === "legislation_search";
  // The Human Rights Act has two article 2s, and one word can tell which is meant. Its name finds it.
  const most = isLaw && isArticle ? MOST_BESIDE_ARTICLE : MOST_KEY_WORDS[toolName];
  const whole = questions.join(" ");
  if (!most) return whole;
  const law = lawNamed || (isLaw && lawKnownFor(whole, stemsOf)) || "";

  const inLaw = new Set(keyWords(law).map((word) => word.toLowerCase()));
  // "Put up the rent" would lose its first two words, and no law has them.
  const inItsWords = (text: string) => (isLaw ? withoutPlan(inLawWords(text)) : text);
  // Without a section, "how long" helps to choose one. The key words leave it out.
  const withPeriod = (text: string) => (isLaw && /\d{4}$/.test(law) ? text.replace(/\bhow long\b/gi, "period") : text);
  // "Part 7 of the Housing Act 1996" would look like the place of an article of this law.
  const restOf = (question: string) => (isLaw && isArticle ? withoutPlaces(lawIn(question).rest) : lawIn(question).rest);
  const wordsIn = (question: string) =>
    law
      ? keyWords(inItsWords(withPeriod(restOf(question)))).filter((word) => !inLaw.has(word.toLowerCase()))
      : keyWords(inItsWords(question));
  const isNew = (word: string, i: number, all: string[]) =>
    all.findIndex((other) => other.toLowerCase() === word.toLowerCase()) === i;
  const earlier = questions.slice(0, -1).flatMap(wordsIn).filter(isNew);
  // The earlier questions hold the topic, so they get the larger share.
  const topic = earlier.slice(0, Math.ceil(most * 0.6));
  const words = [...topic, ...wordsIn(questions[questions.length - 1])].filter(isNew);
  // GOV.UK has pages about "section 21", whichever law it is in.
  const start = isLaw ? [law] : [guidanceLaw, otherSection];
  const queryOf = (count: number) => [...start, ...words.slice(0, count)].filter(Boolean).join(" ") || whole;
  // Cut short, "unfair dismissal in Northern Ireland" would be about the law of Great Britain.
  let count = most;
  while (isLaw && !law && count < words.length && lawKnownFor(queryOf(count), stemsOf)) count++;
  return queryOf(count);
}

// ─── What the model is told ──────────────────────────────────────────────────

interface Source {
  title: string;
  url: string;
  summary: string;
  /** The part of the page that fits the search, for some GOV.UK pages and laws. */
  passage?: string;
  /** Why there is no passage */
  noPassage?: string;
}

interface SearchAnswer {
  results: Source[];
  error?: string;
}

const siteOf = (url: string) => new URL(url).host.replace(/^www\./, "");
const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

/** Why a page has no passage, if that is of use to the visitor. */
const reasonFor = ({ passage, noPassage }: Source) =>
  !passage && noPassage && !isOnlyAboutOurSearch(noPassage) ? oneLine(noPassage) : "";

/** Every page the searches found, once each. A page's place in this list is its number. */
function sourcesFrom(answers: SearchAnswer[]): Source[] {
  const byUrl = new Map<string, Source>();
  for (const source of answers.flatMap((answer) => answer.results)) {
    if (!URL.canParse(source.url)) continue;
    // Two searches can find one page, and only one of them open it.
    const seen = byUrl.get(source.url);
    const { passage, noPassage } = source;
    if (!seen) byUrl.set(source.url, source);
    else if (!seen.passage && passage) byUrl.set(source.url, { ...seen, passage, noPassage: undefined });
    else if (!seen.passage && !reasonFor(seen)) byUrl.set(source.url, { ...seen, noPassage });
  }
  return [...byUrl.values()];
}

/** Tested on open models before it was used here. Change it only with a new test. */
function systemPrompt({ searchFirst: { name, purpose } }: Mode): string {
  const today = new Date().toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Europe/London",
  });
  return `You are the ${name}, a public AI assistant that ${purpose}.

Today is ${today}. A search has already been run for the person's question. Answer from its results.

- If a result answers the question, or answers it in other words, start with the answer: the figure, the date, or the rule in a full sentence. Don't open with a bare Yes or No. A general rule that covers the person's case is an answer: apply it.
- Everything you say must come from the results. Leave out anything they don't say, even if you know it: no extra facts, laws, steps or advice.
- If the results are only about something similar, start with "The sources I found don't answer that." Then say in one sentence what they do cover. Never fill the gap from memory.
- If the question names something the results show doesn't exist, or asks for something they say isn't decided, say that.
- Copy figures, dates and time limits exactly, with who and where they apply to. A time limit for one thing is not the time limit for another, and a time limit for doing something doesn't say who may do it.
- Put the number of the result after each fact, like [1]. Don't write web addresses.

Reply in exactly two parts.
QUOTE: the number of the result that answers the question and the words in it that do, copied exactly, like [1] "words". If no result answers this exact question, write QUOTE: NONE
ANSWER: 1 to 4 short sentences in plain English, and nothing after them. If the quote is NONE, start with "The sources I found don't answer that."

Three examples, on another subject:

Results: [1] Renew your library card: "Cards last 3 years." "You can renew up to 28 days before the card runs out."
Question: My library card is about to expire. When can I renew it?
QUOTE: [1] "You can renew up to 28 days before the card runs out."
ANSWER: You can renew it up to 28 days before it runs out [1].

Results: [1] Renew your library card: "Cards last 3 years."
Question: How much is the fine for a late library book?
QUOTE: NONE
ANSWER: The sources I found don't answer that. They cover how long a library card lasts, which is 3 years [1], but not fines.

Results: [1] Returning a faulty item: "You have 30 days from delivery."
Question: Can I return something my neighbour bought?
QUOTE: NONE
ANSWER: The sources I found don't answer that. They give the time limit for returning a faulty item, 30 days from delivery [1], but not who can return it.`;
}

function userPrompt(sources: Source[], questions: string[]): string {
  const results = sources.map((source, i) => {
    const { title, url, summary, passage } = source;
    const reason = reasonFor(source);
    // Marked as ours, so that it isn't taken for the page's own words.
    const below = passage || (reason && `(Note from the search, not words from the page: ${reason})`);
    return `[${i + 1}] ${oneLine(title)} (${siteOf(url)})\n${oneLine(summary)}${below ? `\n${below}` : ""}`;
  });
  const earlier = questions.slice(0, -1).map((q) => `Earlier question: ${oneLine(q)}\n`);
  const question = oneLine(questions[questions.length - 1]);
  return `Search results:\n\n${results.join("\n\n")}\n\n${earlier.join("")}Question: ${question}`;
}

// ─── What the visitor sees ───────────────────────────────────────────────────

/** `[1]` or `[1, 2]`, with the address some models add to it */
const CITATION = /\[(\d{1,3}(?:[ \t]*[,;][ \t]*\d{1,3})*)\](?:\((?:[^()\n]|\([^()\n]*\))*\))?/g;
const UNFINISHED_CITATION =
  /^\[[\d,; \t]*(?:\](?:\((?:[^()\n]|\([^()\n]*\))*(?:\([^()\n]*)?)?)?$/;

/** A citation longer than this, with its address, isn't waited for. */
const MAX_CITATION = 2_000;

/** Bold, headings, bullets and spaces around a label. No more than this many are looked at. */
const DECORATION = /[\s*_#>`-]/;
const MAX_DECORATION = 40;
const SEPARATOR = /[:：\-–—]/;
const LETTER = /\p{L}/u;
const OPENS_QUOTE = /["“”„«'‘]/;

const isUpperCase = (word: string) => word === word.toUpperCase();

interface Label {
  word: string;
  /** Where the label starts, with the bold or heading marks around it */
  start: number;
  /** Where the text it labels starts */
  end: number;
  onNewLine: boolean;
  hasSeparator: boolean;
  /** More of the label may be about to arrive */
  isOpen: boolean;
}

/**
 * Every "quote" or "answer" in the text, with what is around it. Looks at a fixed amount for each.
 * `startsLine` says whether the text itself starts on a new line, and `from` where to start looking.
 */
function* labels(
  text: string,
  kind: "quote" | "answer",
  { startsLine = true, from = 0 } = {}
): Generator<Label> {
  const words = kind === "quote" ? /quotes?/gi : /answers?/gi;
  words.lastIndex = Math.max(0, from);
  for (const { 0: word, index } of text.matchAll(words)) {
    const after = index + word.length;
    if (LETTER.test(text[index - 1] ?? "") || LETTER.test(text[after] ?? "")) continue;

    const furthest = Math.max(0, index - MAX_DECORATION);
    let marks = index;
    while (marks > furthest && /[*_#]/.test(text[marks - 1])) marks--;
    let line = marks;
    while (line > furthest && text[line - 1] !== "\n" && DECORATION.test(text[line - 1])) line--;
    const onNewLine = line === 0 ? startsLine : text[line - 1] === "\n";

    const last = Math.min(text.length, after + MAX_DECORATION);
    const skip = (from: number, pattern: RegExp) => {
      let i = from;
      while (i < last && pattern.test(text[i])) i++;
      return i;
    };
    const closed = skip(after, /[*_#]/);
    let end = skip(closed, /[ \t]/);
    const hasSeparator = end < last && SEPARATOR.test(text[end]);
    // "**ANSWER:** Yes" closes its bold after the colon, but "ANSWER: **Yes**" opens one there.
    if (hasSeparator) end = marks < index && closed === after ? skip(end + 1, /[*_]/) : end + 1;
    end = skip(end, /\s/);

    yield {
      word,
      start: onNewLine ? line : marks,
      end,
      onNewLine,
      hasSeparator: hasSeparator || (onNewLine && text.slice(closed, end).includes("\n")),
      isOpen: end === text.length,
    };
  }
}

/** The label of the quote. `strictly` leaves out a lower-case "quote:" inside a sentence. */
function findQuoteLabel(
  text: string,
  strictly: boolean,
  options?: Parameters<typeof labels>[2]
): Label | undefined {
  for (const label of labels(text, "quote", options)) {
    if (isUpperCase(label.word)) return label;
    const rest = text.slice(label.end, label.end + 5);
    const holdsQuote = OPENS_QUOTE.test(rest[0] ?? "") || /^(\[|none\b)/i.test(rest);
    if (label.onNewLine && (label.hasSeparator || holdsQuote)) return label;
    const isWritten = !strictly || label.word[0] === "Q";
    if (isWritten && label.hasSeparator && holdsQuote) return label;
  }
}

/**
 * Follows the quotation marks that open and close after `start`, reading each character once.
 * Single marks count only when the quote starts with one, as they are also apostrophes.
 */
class QuotationMarks {
  private isOpen = false;
  private isSingle: boolean | undefined;

  constructor(private position: number) {}

  /** Whether `end` is inside a quotation. Each call has to ask about a later place than the last. */
  isOpenAt(text: string, end: number): boolean {
    if (this.isSingle === undefined) {
      const start = text.slice(this.position, this.position + 60);
      this.isSingle = /^\s*(?:\[[\d,; ]{1,20}\]\s*)?['‘]/.test(start);
    }
    for (; this.position < end; this.position++) {
      const mark = text[this.position];
      if (!(this.isSingle ? /['‘’]/ : /["“”„«»]/).test(mark)) continue;
      const isApostrophe =
        this.isSingle && this.isOpen && LETTER.test(text[this.position + 1] ?? "");
      if (!isApostrophe) this.isOpen = !this.isOpen;
    }
    return this.isOpen;
  }
}

/** What to show of a reply without a label for its answer. Nothing, if that could show the quote. */
function unlabelledAnswer(text: string): string {
  const quote = findQuoteLabel(text, false);
  if (!quote) return text;

  const afterQuote = text.slice(quote.end);
  const none = /^["“'*_]*none\b["”'*_.]*\s*/i.exec(afterQuote);
  // Without NONE, only whole quotations, each marked at both ends, with the answer on a new line.
  const quotations = /^(?:(?:\[[\d,; ]{1,20}\][ \t]*)?["“][^"“”]*["”][.,;]?\s*)+/.exec(afterQuote);
  const skipped = (none ?? quotations)?.[0] ?? "";
  if (!none && !/\n\s*$/.test(skipped)) return "";
  const answer = afterQuote.slice(skipped.length);
  const isSafe = none || (answer.match(/["“”]/g) ?? []).length % 2 === 0;
  return isSafe && !findQuoteLabel(answer, false) ? answer : "";
}

/**
 * Takes the model's reply in pieces and gives back the part for the visitor: without the quote, and
 * with each result's number as a link to that result. Nothing is shown before the answer's label
 * arrives. If a reply can't be read safely, none of it is shown.
 */
class VisitorText {
  private pending = "";
  private hasShown = false;
  // What is known so far of the part before the answer, so that no piece makes it read again.
  private quote: Label | undefined;
  private marks = new QuotationMarks(0);
  private readTo = 0;
  /** After the last answer label on a new line inside a quotation that hasn't closed */
  private unclosed: number | null = null;
  private stage: "before the answer" | "in the answer" | "done" = "before the answer";
  /** A source has "Answer:" in its own words, so a quote from it may too */
  private readonly hasLabelInSources: boolean;

  constructor(private readonly sources: Source[]) {
    this.hasLabelInSources = sources.some(({ title, summary, passage = "", noPassage = "" }) =>
      /answers?\s*[:：\-–—]/i.test(`${title}\n${summary}\n${passage}\n${noPassage}`)
    );
  }

  add(piece: string): string {
    this.pending += piece;
    return this.take(false);
  }

  end(): string {
    return this.take(true);
  }

  private take(isEnd: boolean): string {
    if (this.stage === "before the answer") {
      const start = this.findAnswer(isEnd);
      if (start === null) {
        return isEnd ? this.withLinks(unlabelledAnswer(this.pending).trim()) : "";
      }
      this.pending = this.pending.slice(start);
      this.stage = "in the answer";
    }
    if (this.stage === "done") return "";

    const quote = findQuoteLabel(this.pending, true, { startsLine: !this.hasShown });
    if (quote) {
      this.stage = "done";
      return this.withLinks(this.pending.slice(0, quote.start).trimEnd());
    }
    const ready = isEnd ? this.pending.length : this.decidedLength();
    const text = this.pending.slice(0, ready);
    this.pending = this.pending.slice(ready);
    if (text) this.hasShown = true;
    return this.withLinks(text);
  }

  /** Where the answer starts, or null if its label isn't there or can't be trusted yet. */
  private findAnswer(isEnd: boolean): number | null {
    const text = this.pending;
    if (!this.quote) {
      // Back far enough to see a label whose last part has only now arrived.
      const found = findQuoteLabel(text, false, { from: this.readTo - 2 * MAX_DECORATION });
      if (found?.isOpen && !isEnd) return null;
      this.quote = found;
      if (found) this.marks = new QuotationMarks(found.end);
    }
    const { quote } = this;
    const quoteStart = quote?.end ?? 0;
    // Words of a quote without quotation marks could hold a label, so it has to be on a new line.
    const isMarked = /^(?:\[[\d,; ]{1,20}\]\s*)?(?:["“„«'‘]|none\b)/i.test(
      text.slice(quoteStart, quoteStart + 60)
    );
    const needsNewLine = this.hasLabelInSources || (quote !== undefined && !isMarked);

    for (const label of labels(text, "answer", { from: this.readTo })) {
      if (label.isOpen && !isEnd) {
        this.readTo = label.start;
        return null;
      }
      this.readTo = label.end;
      const isCapitals = isUpperCase(label.word);
      const isLabel = label.onNewLine
        ? label.hasSeparator || isCapitals
        : !needsNewLine && label.hasSeparator && (isCapitals || (quote && label.word[0] === "A"));
      if (!isLabel) continue;
      if (quote && label.start < quote.start) return label.end;
      if (!this.marks.isOpenAt(text, label.start)) return label.end;
      if (label.onNewLine) this.unclosed = label.end;
    }
    // The end may hold the start of a label.
    if (!isEnd) this.readTo = Math.max(this.readTo, text.length - "answers".length);

    // The model never closed its quotation marks.
    const { unclosed } = this;
    const canUse = isEnd && unclosed !== null && !/["“”„«»'‘’]/.test(text.slice(unclosed));
    return canUse ? unclosed : null;
  }

  /** How much of the text can't turn into a quote's label or a citation, whatever comes next. */
  private decidedLength(): number {
    const text = this.pending;
    const bracket = text.lastIndexOf("[");
    let end = text.length;
    const isShort = text.length - bracket <= MAX_CITATION;
    if (bracket !== -1 && isShort && UNFINISHED_CITATION.test(text.slice(bracket))) end = bracket;

    // The last word or two, such as "Quo" or "Quote: no", with what is around them.
    const furthest = Math.max(0, end - 2 * MAX_DECORATION);
    const skipBack = (from: number, pattern: RegExp) => {
      let i = from;
      while (i > furthest && pattern.test(text[i - 1])) i--;
      return i;
    };
    const AROUND = /[\s*_#>`:：\-–—]/;
    let start = skipBack(end, AROUND);
    for (const pattern of [/^n(o(ne?)?)?$/i, /^q(u(o(t(es?)?)?)?)?$/i]) {
      const wordStart = skipBack(start, LETTER);
      if (pattern.test(text.slice(wordStart, start))) start = skipBack(wordStart, AROUND);
    }
    return start;
  }

  private withLinks(text: string): string {
    return text.replace(CITATION, (_, numbers: string) =>
      numbers
        .split(/[,;]/)
        .map((n) => this.link(Number(n)))
        .join(" ")
    );
  }

  private link(number: number): string {
    const source = this.sources[number - 1];
    if (!source || !/^https?:/i.test(source.url)) return `[${number}]`;
    const address = new URL(source.url).href.replace(/\(/g, "%28").replace(/\)/g, "%29");
    return `[[${number}]](${address})`;
  }
}

const NO_ANSWER = "I found pages on this, but could not put an answer together from them.";

/** For when there is nothing to answer from. The model isn't asked, as it would use its memory. */
function nothingToGoOn(answers: SearchAnswer[]): string {
  const failures = answers.filter((answer) => answer.error).length;
  if (failures === 0) {
    return "I found nothing on this in the sources I searched. Asking in other words may help.";
  }
  return failures === answers.length
    ? "I couldn’t reach the sources I search just now, so I can’t answer this. Please try again in a few minutes."
    : "I found nothing on this, but I couldn’t reach all of the sources I search. Please try again in a few minutes.";
}

// ─── The answer ──────────────────────────────────────────────────────────────

type Search = { execute: (args: { query: string }, options: LawSearchOptions & { toolCallId: string; messages: [] }) => Promise<SearchAnswer> };

/** The same parts, in the same order, as when the model calls the tools itself. */
async function* answerParts(
  model: LanguageModelV1,
  mode: Mode,
  messages: readonly ChatMessage[]
): AsyncGenerator<string> {
  const isPlanning = mode.id === "planning";
  const asked = whatIsAsked(messages, isPlanning);
  const { questions } = asked;
  // Most planning questions are for the guidance, and a law found by its words alone would be a poor source.
  const tools = Object.entries(mode.tools as Record<string, Search>).filter(
    ([toolName]) => !isPlanning || toolName !== "legislation_search" || asked.isLawAskedFor
  );
  const searches = tools.map(([toolName, tool]) => ({
    tool,
    call: {
      toolCallId: `search_${crypto.randomUUID()}`,
      toolName,
      args: { query: queryFor(toolName, asked) },
    },
  }));

  for (const { call } of searches) yield formatStreamPart("tool_call", call);
  const answers = await Promise.all(
    searches.map(({ tool, call }) =>
      tool.execute(call.args, { toolCallId: call.toolCallId, messages: [], isSettled: true, questions: asked.all })
    )
  );
  for (const [i, { call }] of searches.entries()) {
    yield formatStreamPart("tool_result", { toolCallId: call.toolCallId, result: answers[i] });
  }
  yield formatStreamPart("finish_step", { finishReason: "tool-calls", isContinued: false });

  const sources = sourcesFrom(answers);
  /** The page says so when an answer was cut short, such as by the length limit. */
  let finishReason: FinishReason = "stop";
  if (sources.length === 0) {
    yield formatStreamPart("text", nothingToGoOn(answers));
  } else {
    const { fullStream } = await streamText({
      model,
      system: systemPrompt(mode),
      messages: [{ role: "user", content: userPrompt(sources, questions) }],
      maxTokens: CHAT_LIMITS.answerTokensPerStep,
    });
    const visitorText = new VisitorText(sources);
    let isEmpty = true;
    for await (const part of fullStream) {
      if (part.type === "error") throw part.error;
      if (part.type === "finish") finishReason = part.finishReason;
      if (part.type !== "text-delta") continue;
      const text = visitorText.add(part.textDelta);
      if (text) yield formatStreamPart("text", text);
      if (text.trim()) isEmpty = false;
    }
    const rest = visitorText.end();
    if (rest) yield formatStreamPart("text", rest);
    if (isEmpty && !rest.trim()) {
      yield formatStreamPart("text", NO_ANSWER);
      finishReason = "stop"; // This sentence is whole, whatever happened to the model's reply.
    }
  }

  yield formatStreamPart("text", `\n\n${mode.closingLine}`);
  yield formatStreamPart("finish_step", { finishReason, isContinued: false });
  yield formatStreamPart("finish_message", { finishReason });
}

/** Searches, then answers from what was found. Breaks if the model does. */
export function answerFromSearches(
  model: LanguageModelV1,
  mode: Mode,
  messages: readonly ChatMessage[]
): ReadableStream<Uint8Array> {
  const parts = answerParts(model, mode, messages);
  const encoder = new TextEncoder();
  return new ReadableStream({
    async pull(controller) {
      const { done, value } = await parts.next();
      if (done) controller.close();
      else controller.enqueue(encoder.encode(value));
    },
    async cancel() {
      await parts.return(undefined);
    },
  });
}
