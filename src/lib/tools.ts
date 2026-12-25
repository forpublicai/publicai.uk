import { tool } from "ai";
import { XMLParser } from "fast-xml-parser";
import { z } from "zod";

// parseTagValue is off so a headline that is only a number stays a string.
const xmlParser = new XMLParser({ ignoreAttributes: false, parseTagValue: false });

const MAX_RESULTS = 5;
const TIMEOUT_MS = 8000;

interface SearchResult {
  title: string;
  url: string;
  summary: string;
  published: string;
  source: string;
}

function found(query: string, results: SearchResult[], source: string) {
  return { query, results, source, resultCount: results.length };
}

function failed(query: string, source: string, err: unknown) {
  return {
    query,
    results: [] as SearchResult[],
    source,
    resultCount: 0,
    error: err instanceof Error ? err.message : "Unknown error",
  };
}

/** An empty answer is only "nothing matches" if everything was read. Otherwise it is an error. */
function foundOrFailed(query: string, results: SearchResult[], source: string, failure: unknown) {
  if (results.length > 0 || failure === undefined) return found(query, results, source);
  const reason = failure instanceof Error ? failure.message : "Unknown error";
  return failed(
    query,
    source,
    new Error(`${reason}. Part of this source could not be read, so a match may have been missed`)
  );
}

async function fetchSource(name: string, url: string, revalidate = 300): Promise<Response> {
  const res = await fetch(url, {
    headers: { "User-Agent": "PublicAI-Demo/1.0 (publicai.uk)" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    next: { revalidate },
  });
  if (!res.ok) throw new Error(`${name} returned ${res.status}`);
  return res;
}

/** Reads several feeds at once, keeping what could be read and the first failure. Throws if all fail. */
async function readAll<T>(reads: Promise<T>[]): Promise<{ values: T[]; failure: unknown }> {
  const settled = await Promise.allSettled(reads);
  const values = settled.flatMap((s) => (s.status === "fulfilled" ? [s.value] : []));
  const failure = settled.find((s) => s.status === "rejected")?.reason;
  if (values.length === 0) throw failure ?? new Error("Nothing to read");
  return { values, failure };
}

/** The XML parser gives one object for a single element and an array for several. */
function asArray<T>(value: T | T[] | undefined | null): T[] {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

interface TextPiece {
  text: string;
  language: string;
}

// How the title of a Welsh law starts (Regulations, Order, Act, Rules, Measure), for unlabelled ones.
const WELSH_TITLE = /^(Rheoliadau|Gorchymyn|Deddf|Rheolau|Mesur)\b/;

function textPieces(value: unknown, language = ""): TextPiece[] {
  if (typeof value === "string") {
    if (!/[\p{L}\p{N}]/u.test(value)) return [];
    return [{ text: value, language: language || (WELSH_TITLE.test(value) ? "cy" : "") }];
  }
  if (Array.isArray(value)) return value.flatMap((v) => textPieces(v, language));
  if (typeof value !== "object" || value === null) return [];
  const element = value as Record<string, unknown>;
  const own = element["@_xml:lang"] ?? element["@_lang"];
  return Object.entries(element)
    .filter(([key]) => !key.startsWith("@_"))
    .flatMap(([, child]) => textPieces(child, typeof own === "string" ? own : language));
}

/** An element's text, including text in elements inside it. In English when there is a choice. */
function textOf(value: unknown): string {
  const all = textPieces(value);
  const english = all.filter((p) => p.language.startsWith("en"));
  const notWelsh = all.filter((p) => !p.language.startsWith("cy"));
  const chosen = [english, notWelsh, all].find((pieces) => pieces.length > 0) ?? [];
  return chosen.map((p) => p.text).join(" ");
}

// ─── BBC News Search ──────────────────────────────────────────────────────────

const wordList = (words: string) => words.trim().split(/\s+/);

/** Words that say nothing about the topic. They are left out altogether. */
const STOP_WORDS = new Set(
  wordList(`
    a able about above according across actually after again against ago ah all almost along already
    also although always am among an and another any anybody anyone anything are arent around article
    as ask at away back bad be became because become been before behind being below best better
    between beyond big bigger biggest both brief briefly but by came can cannot cant come coming could
    couldnt current currently day despite detail did didnt do does doesnt doing done dont down during
    each either else enough especially etc even evening ever every everybody everyone everything
    exactly explain few find for from further gave get getting give given giving go goes going gone
    good got great had hadnt happen happened happening has hasnt have havent having he headline
    headlines hello help her here heres hers hey hi him his how however i id if ill im important in
    info information instead into is isnt it its ive just keep kind know known last late lately later
    latest learn least less let lets like likely look looking lot made main mainly major make making
    many may maybe me mean meaning meant might mine more morning most much must my myself need never
    new news next no nobody none nor not nothing now of off often ok okay on once one ongoing only
    onto or other our ours out over overall overview own per perhaps please possible probably put
    quick quickly quite rather really recent recently regarding same saw say saying said see seem
    seen shall she should shouldnt show simple simply since so some somebody someone something
    sometimes soon sort still stories story such summarise summarize summary sure take taken taking
    talk tell telling than thank thanks that thats the their theirs them themselves then there
    therefore theres these they theyre thing think this those though through throughout thus to today
    todays together told tomorrow tonight too took top toward towards tried try trying two under
    understand unless unlike until up update upon us use used using usually various versus very via
    want wants was wasnt way we week weekend well went were werent what whatever whats when where
    whether which while who whole whom whose why will with within without wont word would wouldnt
    yes yesterday yet you your youre yours yourself`)
);

/** Words found in stories on any topic. One of these never makes a story a match. */
const GENERIC_WORDS = new Set(
  wordList(`
    uk britain british country nation national bbc plain english
    government minister prime secretary office official department authority politician leader party
    public people person man woman men women group member team staff boss chief head expert critic
    act action agreement aim announcement approach bill campaign change consultation deal decision
    development guidance guideline initiative issue law legislation measure plan policy problem
    process programme project proposal question regulation report response result review rule scheme
    service situation solution statement strategy support system target task
    cause challenge concern crisis effect fact future idea impact interest need news option
    order past reason right risk role value view warning
    amount average billion cost cut fee figure fund funding half hundred increase level licence
    million money number pay percent pound price rate share thousand total
    age area building centre city home house land living local place region site street town village
    world global international worldwide
    date decade hour minute moment month period time wait waiting year
    affect agree allow announce approve ban become begin bring build buy call claim close continue
    create deliver drop end expect face fall follow force grow happen hit hold include introduce join
    launch lead leave live lose lost meet move offer open pass plan provide publish raise reach
    receive reduce remain rise run sale sell send set sign spend start stop turn win work
    clear common different early easy extra fair first five four free full general hard high higher
    key large large long low lower old possible real second short small special strong third three
    young`).map(singular)
);

/** Places so large that a word on the topic itself counts for more when the question has one. */
const BROAD_PLACES = new Set(
  wordList(`US usa america american eu europe european england scotland scottish wales welsh ireland
    irish northernireland`).map(singular)
);

const isGeneric = (word: string) => GENERIC_WORDS.has(word) || /^\p{N}+$/u.test(word);

/** How much a shared word says about a story: 0 for a generic word, 1 a broad place, 2 the topic. */
function strength(word: string): 0 | 1 | 2 {
  if (isGeneric(word)) return 0;
  return BROAD_PLACES.has(word) ? 1 : 2;
}

/** Pairs of words that mean something else apart, and the one word each counts as. */
const PHRASES: [RegExp, string][] = [
  [/\bnorthern\s+(ireland|irish)\b/gi, "NorthernIreland"],
  [/\bartificial\s+intelligence\b/gi, "AI"],
  [/\bunited\s+kingdom\b/gi, "UK"],
  [/\bunited\s+states\b/gi, "US"],
];

/**
 * The words of a text that carry meaning, with simple plurals removed. Two-letter terms such as UK,
 * AI and EU count. "US", "IT" and "WHO" in capitals are kept apart from the words us, it and who.
 */
function meaningfulWords(text: string): string[] {
  const joined = PHRASES.reduce((t, [phrase, word]) => t.replace(phrase, word), text);
  const tokens = joined.replace(/['’]s\b/gi, "").replace(/['’]/g, "").match(/[\p{L}\p{N}]+/gu) ?? [];
  const words = tokens.flatMap((token) => {
    if (/^(US|IT|WHO)$/.test(token)) return [token];
    // "MPs" and "GPs" are plurals. "GPS" in capitals is not.
    const word = /^(\p{Lu}{2,}s|mps|gps)$/u.test(token)
      ? token.slice(0, -1).toLowerCase()
      : singular(token.toLowerCase());
    if (word.length < 2 || STOP_WORDS.has(word) || STOP_WORDS.has(token.toLowerCase())) return [];
    return [word];
  });
  return [...new Set(words)];
}

function singular(word: string): string {
  if (word.length < 4 || !word.endsWith("s") || word.endsWith("ss")) return word;
  if (word.endsWith("ies") && word.length > 4) return `${word.slice(0, -3)}y`;
  return word.replace(/(x|ch|sh|ss)es$/, "$1").replace(/s$/, "");
}

interface BbcFeed {
  path: string;
  /** Words that name the section itself. */
  names: string[];
  /** Words that suggest a story would be filed there. */
  hints: string[];
}

const bbcFeed = (path: string, names: string, hints = ""): BbcFeed => ({
  path,
  names: meaningfulWords(names),
  hints: meaningfulWords(hints),
});

// Specific sections first: on equal scores, earlier feeds win.
const BBC_TOPIC_FEEDS: BbcFeed[] = [
  bbcFeed(
    "politics/",
    "politics political",
    `government minister ministers mp parliament westminster election vote voter labour conservative
    tory reform libdem policy strategy brexit bill law budget commons lords council immigration asylum`
  ),
  bbcFeed(
    "health/",
    "health",
    `nhs hospital doctor gp nurse patient cancer vaccine covid flu medicine drug mental disease virus
    care dental dentist surgery`
  ),
  bbcFeed(
    "technology/",
    "technology tech",
    `ai artificial intelligence cyber software robot google apple microsoft meta amazon openai chatgpt
    app online internet phone computer data social media chip`
  ),
  bbcFeed(
    "business/",
    "business",
    `economy economic inflation interest rate bank tax budget price cost energy job unemployment wage pay
    mortgage company shop retail trade tariff pension strike rail market`
  ),
  bbcFeed(
    "education/",
    "education",
    "school university teacher student pupil exam gcse college tuition ofsted childcare nursery"
  ),
  bbcFeed(
    "science_and_environment/",
    "science environment",
    `climate space nasa carbon emission wildlife weather flood nature pollution research scientist zero
    water sewage`
  ),
  bbcFeed(
    "entertainment_and_arts/",
    "entertainment arts",
    `film music tv television celebrity iplayer licence broadcaster programme book theatre actor festival
    award culture`
  ),
  bbcFeed("scotland/", "scotland scottish", "holyrood edinburgh glasgow snp"),
  bbcFeed("wales/", "wales welsh", "senedd cardiff swansea"),
  bbcFeed("northern_ireland/", "northern ireland", "stormont belfast"),
  bbcFeed("england/", "england", "london manchester birmingham leeds liverpool"),
  bbcFeed("uk/", "uk britain british", "police court crime royal king"),
  bbcFeed(
    "world/",
    "world international",
    `US USA america american trump ukraine russia china israel gaza iran india europe european eu un nato
    war foreign`
  ),
];
const BBC_TOP_STORIES = bbcFeed("", "");
const BBC_GENERAL_FEEDS = BBC_TOPIC_FEEDS.filter((f) => f.path === "uk/" || f.path === "world/");

interface BbcItem {
  title?: unknown;
  link?: unknown;
  description?: unknown;
  pubDate?: unknown;
}

async function readBbcFeed(feed: BbcFeed): Promise<{ feed: BbcFeed; items: BbcItem[] }> {
  const res = await fetchSource("BBC RSS", `https://feeds.bbci.co.uk/news/${feed.path}rss.xml`);
  const parsed = xmlParser.parse(await res.text());
  if (parsed?.rss?.channel === undefined) throw new Error("BBC RSS sent something that is not a feed");
  return { feed, items: asArray<BbcItem>(parsed.rss.channel.item) };
}

/** Any number of generic words weighs less than one broad place, and that less than a topic word. */
const score = (matched: Set<string>) =>
  [...matched].reduce((sum, w) => sum + [1, 100, 10_000][strength(w)], 0);

export const bbcNewsSearch = tool({
  description:
    "Search current BBC News stories on a topic. Reads the BBC top stories feed and the topic feeds that fit (politics, health, technology and so on). Returns titles, summaries, publication dates and URLs, only for stories on the topic asked about. Returns no results when no current story matches, and an error when some feeds could not be read and the others held no match.",
  parameters: z.object({
    query: z
      .string()
      .describe("One or two key words for the topic, or a section name such as 'UK politics' or 'health'"),
  }),
  execute: async ({ query }) => {
    const source = "BBC News RSS (feeds.bbci.co.uk)";
    try {
      const words = meaningfulWords(query);

      // "Today's headlines" has no topic: the front page itself is what was asked for.
      const hasTopic = words.some((w) => w !== "bbc");
      const wantsFrontPage = !hasTopic && /\b(news|headlines?|stories)\b/i.test(query);
      if (!hasTopic && !wantsFrontPage) return found(query, [], source);

      const fitting = BBC_TOPIC_FEEDS.filter((f) =>
        words.some((w) => f.names.includes(w) || f.hints.includes(w))
      );
      const topicFeeds = fitting.length > 0 || wantsFrontPage ? fitting : BBC_GENERAL_FEEDS;
      const { values: feeds, failure } = await readAll([...topicFeeds, BBC_TOP_STORIES].map(readBbcFeed));

      // When the question only names sections ("UK politics"), being filed in one is a match, but
      // the plain "UK" section only counts when nothing narrower is named.
      const strongest = Math.max(0, ...words.map(strength));
      const onlyNamesSections = words.every((w) => fitting.some((f) => f.names.includes(w)));
      const needed = onlyNamesSections ? Math.min(strongest, 1) : strongest;

      // Otherwise a story has to share a word as strong as the strongest in the question. When all
      // of them are generic ("cost of living"), it has to share two.
      const isMatch = (shared: string[], filedUnder: string[]) =>
        filedUnder.some((w) => strength(w) >= needed) ||
        (needed > 0 ? shared.some((w) => strength(w) >= needed) : shared.length >= 2);

      const stories = new Map<string, { result: SearchResult; matches: boolean; matched: Set<string> }>();
      for (const { feed, items } of feeds) {
        for (const item of items) {
          const title = textOf(item.title);
          const url = textOf(item.link);
          const description = textOf(item.description);
          if (!title || !url) continue;
          // "BBC" in a summary is nearly always "... told the BBC", so only the title counts.
          const storyWords = new Set([
            ...meaningfulWords(title),
            ...meaningfulWords(description).filter((w) => w !== "bbc"),
          ]);
          const shared = words.filter((w) => storyWords.has(w));
          const filedUnder = onlyNamesSections ? words.filter((w) => feed.names.includes(w)) : [];
          const matches = wantsFrontPage || isMatch(shared, filedUnder);
          const seen = stories.get(url);
          if (seen) {
            seen.matches ||= matches;
            [...shared, ...filedUnder].forEach((w) => seen.matched.add(w));
            continue;
          }
          stories.set(url, {
            matches,
            matched: new Set([...shared, ...filedUnder]),
            result: {
              title,
              url,
              summary: description.slice(0, 200),
              published: textOf(item.pubDate),
              source: "BBC News",
            },
          });
        }
      }

      const results = [...stories.values()]
        .filter((s) => s.matches)
        .sort((a, b) => score(b.matched) - score(a.matched))
        .slice(0, MAX_RESULTS)
        .map((s) => s.result);

      return foundOrFailed(query, results, source, failure);
    } catch (err) {
      return failed(query, "BBC News RSS", err);
    }
  },
});

// ─── GOV.UK Guidance Search ──────────────────────────────────────────────────

const govUkSearchUrl = (query: string, filter = "") =>
  `https://www.gov.uk/api/search.json?q=${encodeURIComponent(query)}${filter}&count=${MAX_RESULTS}`;

interface GovUkResult {
  title?: string | null;
  link?: string | null;
  description?: string | null;
  public_timestamp?: string | null;
}

async function readGovUkResults(res: Response, source: string): Promise<SearchResult[]> {
  const data = (await res.json()) as { results?: GovUkResult[] } | null;
  if (!Array.isArray(data?.results)) throw new Error("GOV.UK sent an answer without a results list");
  return data.results.slice(0, MAX_RESULTS).map((r) => ({
    title: r.title ?? "",
    // Links are paths on GOV.UK, except for the few pages hosted elsewhere.
    url: new URL(r.link ?? "", "https://www.gov.uk").href,
    summary: (r.description ?? "").slice(0, 200),
    published: r.public_timestamp ?? "",
    source,
  }));
}

export const govGuidanceSearch = tool({
  description:
    "Search GOV.UK for official government guidance, policies, and public information. Returns titles, descriptions, and URLs from the GOV.UK search API.",
  parameters: z.object({
    query: z.string().describe("The topic to search for on GOV.UK"),
  }),
  execute: async ({ query }) => {
    try {
      const res = await fetchSource("GOV.UK API", govUkSearchUrl(query));
      const results = await readGovUkResults(res, "GOV.UK");
      return found(query, results, "GOV.UK Search API (gov.uk/api/search.json)");
    } catch (err) {
      return failed(query, "GOV.UK Search API", err);
    }
  },
});

// ─── Legislation Search ──────────────────────────────────────────────────────

interface AtomLink {
  "@_rel"?: string;
  "@_href"?: string;
}

interface AtomEntry {
  title?: unknown;
  summary?: unknown;
  published?: unknown;
  updated?: unknown;
  link?: AtomLink | AtomLink[];
}

// The search has no JSON answer: /search gives a web page whatever format is asked for. The Atom
// feed is the documented one. Every word has to appear, in the title or anywhere in the text.
async function readLegislationFeed(field: "title" | "text", query: string): Promise<AtomEntry[]> {
  const url = `https://www.legislation.gov.uk/all/data.feed?${field}=${encodeURIComponent(query)}&results-count=${MAX_RESULTS}`;
  const res = await fetchSource("legislation.gov.uk", url, 3600);
  const parsed = xmlParser.parse(await res.text());
  if (parsed?.feed === undefined) throw new Error("legislation.gov.uk sent something that is not a feed");
  return asArray<AtomEntry>(parsed.feed.entry);
}

/** The entry's own page is the link with no rel; the others are data formats. */
function legislationPage(entry: AtomEntry): string {
  const links = asArray(entry.link);
  const page = links.find((l) => !l["@_rel"]) ?? links.find((l) => l["@_rel"] === "self");
  return (page?.["@_href"] ?? "").replace(/^http:/, "https:");
}

export const legislationSearch = tool({
  description:
    "Search legislation.gov.uk for UK Acts of Parliament, statutory instruments, and regulations. Use for questions about legal rights, statutes, and legislation.",
  parameters: z.object({
    query: z
      .string()
      .describe("The name of an Act, or two or three key words. Every word has to appear, so keep it short"),
  }),
  execute: async ({ query }) => {
    try {
      // Titles first, so that asking for an Act by name finds the Act and not only those citing it.
      const { values: feeds, failure } = await readAll([
        readLegislationFeed("title", query),
        readLegislationFeed("text", query),
      ]);
      const byUrl = new Map<string, SearchResult>();
      for (const entry of feeds.flat()) {
        const url = legislationPage(entry);
        if (!url || byUrl.has(url)) continue;
        byUrl.set(url, {
          title: textOf(entry.title).slice(0, 120),
          url,
          summary: textOf(entry.summary).slice(0, 200),
          published: textOf(entry.published) || textOf(entry.updated),
          source: "legislation.gov.uk",
        });
      }
      const results = [...byUrl.values()].slice(0, MAX_RESULTS);
      return foundOrFailed(query, results, "legislation.gov.uk API", failure);
    } catch (err) {
      return failed(query, "legislation.gov.uk", err);
    }
  },
});

// ─── Planning Search ─────────────────────────────────────────────────────────

export const planningSearch = tool({
  description:
    "Search GOV.UK for planning guidance, permitted development rules, and planning policy. Use for questions about planning applications, objections, appeals, and development rights.",
  parameters: z.object({
    query: z.string().describe("The planning topic to look up"),
  }),
  execute: async ({ query }) => {
    const source = "GOV.UK Planning Guidance";
    try {
      // The Planning Portal doesn't have a public API; use GOV.UK search
      // scoped to planning topics for richer planning-specific results
      const planningQuery = `${query} planning`;
      const read = async (filter?: string) =>
        readGovUkResults(
          await fetchSource("Planning search", govUkSearchUrl(planningQuery, filter)),
          "GOV.UK"
        );

      // Widen to all of GOV.UK when the Planning Inspectorate's pages fail or hold nothing.
      let failure: unknown;
      let results = await read("&filter_organisations[]=planning-inspectorate").catch((err) => {
        failure = err;
        return [] as SearchResult[];
      });
      if (results.length === 0) results = await read();
      return foundOrFailed(query, results, source, failure);
    } catch (err) {
      return failed(query, source, err);
    }
  },
});
