import { formatStreamPart, streamText, type LanguageModelV1 } from "ai";
import { CHAT_LIMITS, type ChatMessage } from "./chat-limits";
import { modes, type Mode, type ModeId } from "./modes";
import { isStopWord } from "./tools";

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

/** A follow-up can carry on from a follow-up. This is how many questions back to go. */
const MAX_EARLIER_QUESTIONS = 3;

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

/** The latest question, last, after the earlier ones it carries on from. */
function questionsToSearch(messages: readonly ChatMessage[]): string[] {
  const questions = messages.filter((m) => m.role === "user").map((m) => m.content);
  const last = questions.length - 1;
  let first = last;
  while (first > 0 && last - first < MAX_EARLIER_QUESTIONS && isFollowUp(questions[first])) first--;
  return questions.slice(first);
}

/**
 * How many key words to send to each search. legislation.gov.uk needs every word to appear, so it
 * gets few. The news search is left out: it takes whole questions and picks out the topic itself.
 */
const MOST_KEY_WORDS: Record<string, number> = {
  gov_guidance_search: 8,
  planning_search: 8,
  legislation_search: 3,
};

function queryFor(toolName: string, questions: string[]): string {
  const most = MOST_KEY_WORDS[toolName];
  const whole = questions.join(" ");
  if (!most) return whole;

  const isNew = (word: string, i: number, all: string[]) =>
    all.findIndex((other) => other.toLowerCase() === word.toLowerCase()) === i;
  const earlier = keyWords(questions.slice(0, -1).join(" ")).filter(isNew);
  // The earlier questions hold the topic, so they get the larger share.
  const topic = earlier.slice(0, Math.ceil(most * 0.6));
  const words = [...topic, ...keyWords(questions[questions.length - 1])].filter(isNew);
  return words.slice(0, most).join(" ") || whole;
}

// ─── What the model is told ──────────────────────────────────────────────────

interface Source {
  title: string;
  url: string;
  summary: string;
}

interface SearchAnswer {
  results: Source[];
  error?: string;
}

const siteOf = (url: string) => new URL(url).host.replace(/^www\./, "");
const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

/** Every page the searches found, once each. A page's place in this list is its number. */
function sourcesFrom(answers: SearchAnswer[]): Source[] {
  const byUrl = new Map<string, Source>();
  for (const source of answers.flatMap((answer) => answer.results)) {
    if (URL.canParse(source.url) && !byUrl.has(source.url)) byUrl.set(source.url, source);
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
  const results = sources.map(
    ({ title, url, summary }, i) =>
      `[${i + 1}] ${oneLine(title)} (${siteOf(url)})\n${oneLine(summary)}`
  );
  const earlier = questions.slice(0, -1).map((q) => `Earlier question: ${oneLine(q)}\n`);
  const question = oneLine(questions[questions.length - 1]);
  return `Search results:\n\n${results.join("\n\n")}\n\n${earlier.join("")}Question: ${question}`;
}

// ─── What the visitor sees ───────────────────────────────────────────────────

/** The label that starts each part of the reply, in capitals anywhere or in any case on a new line */
const LABEL =
  /(?:^|\n)[ \t]*[*_#]*[ \t]*(quote|answer)[*_]*[ \t]*:[*_]*[ \t]*|(?<![\p{L}\p{N}])[*_]*(QUOTE|ANSWER)[*_]*[ \t]*:[*_]*[ \t]*/iu;
/** `[1]` or `[1, 2]`, with the address some models add to it */
const CITATION = /\[(\d{1,3}(?:[ \t]*[,;][ \t]*\d{1,3})*)\](?:\((?:[^()\n]|\([^()\n]*\))*\))?/g;
/** An end that could still turn into a label or a citation */
const UNDECIDED =
  /(?:\[[\d,; \t]*(?:\](?:\((?:[^()\n]|\([^()\n]*\))*(?:\([^()\n]*)?)?)?|\s*(?<![\p{L}\p{N}])[*_#]*[ \t]*(?:[a-z]{1,6}[*_]*[ \t]*)?)$/iu;
/** What is left of a quote when the model never wrote ANSWER: before its answer */
const QUOTE_LINE = /^\s*(?:\[[\d,; ]+\]|["“]|none\b)/i;

function findLabel(text: string, startsLine: boolean) {
  // Within a line a label has to be in capitals, because "the answer: no" is an ordinary sentence.
  const pattern = new RegExp(LABEL.source, "giu");
  for (const match of text.matchAll(pattern)) {
    const word = match[1] ?? match[2];
    const isOnNewLine = match[0].startsWith("\n") || (startsLine && match.index === 0);
    if (!isOnNewLine && word !== word.toUpperCase()) continue;
    return {
      isQuote: word.toLowerCase() === "quote",
      start: match.index,
      end: match.index + match[0].length,
    };
  }
  return null;
}

/**
 * Takes the model's reply in pieces and gives back the part for the visitor: without the quote, and
 * with each result's number as a link to that result.
 */
class VisitorText {
  private pending = "";
  private inQuote = false;
  private hasShown = false;

  constructor(private readonly sources: Source[]) {}

  add(piece: string): string {
    this.pending += piece;
    return this.take(false);
  }

  end(): string {
    const text = this.take(true);
    if (this.hasShown || !this.inQuote) return text;
    // It wrote QUOTE: and no ANSWER:, so whatever follows the quote is the answer.
    const lines = this.pending.split("\n").slice(1);
    return this.show(lines.filter((line) => !QUOTE_LINE.test(line)).join("\n"));
  }

  private take(isEnd: boolean): string {
    let shown = "";
    for (;;) {
      const label = findLabel(this.pending, !this.hasShown);
      if (!label) break;
      const before = this.pending.slice(0, label.start);
      if (!this.inQuote) shown += this.show(label.isQuote ? before.trimEnd() : before);
      if (!isEnd && label.end === this.pending.length) {
        // The rest of the label, such as the end of its bold, may be about to arrive.
        this.pending = this.pending.slice(label.start);
        return shown;
      }
      this.pending = this.pending.slice(label.end);
      this.inQuote = label.isQuote;
    }
    if (this.inQuote) return shown;
    const undecided = isEnd ? -1 : this.pending.search(UNDECIDED);
    const ready = undecided === -1 ? this.pending.length : undecided;
    const text = this.pending.slice(0, ready);
    this.pending = this.pending.slice(ready);
    return shown + this.show(text);
  }

  private show(text: string): string {
    const linked = text.replace(CITATION, (_, numbers: string) =>
      numbers
        .split(/[,;]/)
        .map((n) => this.link(Number(n)))
        .join(" ")
    );
    const visible = this.hasShown ? linked : linked.trimStart();
    if (visible) this.hasShown = true;
    return visible;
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

type Search = { execute: (args: { query: string }, options: object) => Promise<SearchAnswer> };

/** The same parts, in the same order, as when the model calls the tools itself. */
async function* answerParts(
  model: LanguageModelV1,
  mode: Mode,
  messages: readonly ChatMessage[]
): AsyncGenerator<string> {
  const questions = questionsToSearch(messages);
  const searches = Object.entries(mode.tools as Record<string, Search>).map(([toolName, tool]) => ({
    tool,
    call: {
      toolCallId: `search_${crypto.randomUUID()}`,
      toolName,
      args: { query: queryFor(toolName, questions) },
    },
  }));

  for (const { call } of searches) yield formatStreamPart("tool_call", call);
  const answers = await Promise.all(
    searches.map(({ tool, call }) =>
      tool.execute(call.args, { toolCallId: call.toolCallId, messages: [] })
    )
  );
  for (const [i, { call }] of searches.entries()) {
    yield formatStreamPart("tool_result", { toolCallId: call.toolCallId, result: answers[i] });
  }
  yield formatStreamPart("finish_step", { finishReason: "tool-calls", isContinued: false });

  const sources = sourcesFrom(answers);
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
      if (part.type !== "text-delta") continue;
      const text = visitorText.add(part.textDelta);
      if (text) yield formatStreamPart("text", text);
      if (text.trim()) isEmpty = false;
    }
    const rest = visitorText.end();
    if (rest) yield formatStreamPart("text", rest);
    if (isEmpty && !rest.trim()) yield formatStreamPart("text", NO_ANSWER);
  }

  yield formatStreamPart("text", `\n\n${mode.closingLine}`);
  yield formatStreamPart("finish_step", { finishReason: "stop", isContinued: false });
  yield formatStreamPart("finish_message", { finishReason: "stop" });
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
