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

async function fetchSource(name: string, url: string, revalidate = 300): Promise<Response> {
  const res = await fetch(url, {
    headers: { "User-Agent": "PublicAI-Demo/1.0 (publicai.uk)" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    next: { revalidate },
  });
  if (!res.ok) throw new Error(`${name} returned ${res.status}`);
  return res;
}

/** Reads several feeds at once. One that fails is left out; it is an error only if all fail. */
async function readAll<T>(reads: Promise<T>[]): Promise<T[]> {
  const settled = await Promise.allSettled(reads);
  const values = settled.flatMap((s) => (s.status === "fulfilled" ? [s.value] : []));
  if (values.length === 0) {
    throw settled.find((s) => s.status === "rejected")?.reason ?? new Error("Nothing to read");
  }
  return values;
}

/** The XML parser gives one object for a single element and an array for several. */
function asArray<T>(value: T | T[] | undefined | null): T[] {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

/** An element's text, whether or not the element also has attributes. */
function textOf(value: unknown): string {
  if (typeof value === "string") return value;
  const text = (value as { "#text"?: unknown } | null | undefined)?.["#text"];
  return typeof text === "string" ? text : "";
}

// ─── BBC News Search ──────────────────────────────────────────────────────────

const STOP_WORDS = new Set(
  `a about after all also am an and any are as at be been before being between biggest but by can cant
  could current currently did do does doesnt doing dont explain find for from get give going happen
  happened happening has hasnt have havent he headline headlines her him his how i if in into is isnt
  it its just last latest like main me more most my new news no not now of on or our out over please
  recent recently said say says she should show so some stories story tell than that the their them
  then there these they this those to today todays told top up us use via want was we were what when
  where which while who why will with wont would yesterday you your`.split(/\s+/)
);

/**
 * The words of a text that carry meaning, with simple plurals removed. Two-letter terms such as UK,
 * AI and EU count. "US", "IT" and "WHO" in capitals are kept apart from the words us, it and who.
 */
function meaningfulWords(text: string): string[] {
  const tokens = text.replace(/['’]s\b/gi, "").replace(/['’]/g, "").match(/[\p{L}\p{N}]+/gu) ?? [];
  const words = tokens.flatMap((token) => {
    const word = token.toLowerCase();
    if (word.length < 2) return [];
    if (STOP_WORDS.has(word)) return token === token.toUpperCase() ? [token] : [];
    return [singular(word)];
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

export const bbcNewsSearch = tool({
  description:
    "Search current BBC News stories on a topic. Reads the BBC top stories feed and the topic feeds that fit (politics, health, technology and so on). Returns titles, summaries, publication dates and URLs, only for stories that contain the search words. Returns no results when no current story matches.",
  parameters: z.object({
    query: z
      .string()
      .describe("A few key words for the topic, or a section name such as 'UK politics' or 'health'"),
  }),
  execute: async ({ query }) => {
    const source = "BBC News RSS (feeds.bbci.co.uk)";
    try {
      // "BBC" says where to look, and turns up in unrelated stories ("... told the BBC").
      const allWords = meaningfulWords(query);
      const otherWords = allWords.filter((w) => w !== "bbc");
      const words = otherWords.length > 0 ? otherWords : allWords;

      // "Today's headlines" has no topic: the front page itself is what was asked for.
      const wantsFrontPage = words.length === 0 && /\b(news|headlines?|stories)\b/i.test(query);
      if (words.length === 0 && !wantsFrontPage) return found(query, [], source);

      const fitting = BBC_TOPIC_FEEDS.filter((f) =>
        words.some((w) => f.names.includes(w) || f.hints.includes(w))
      );
      const topicFeeds = fitting.length > 0 || wantsFrontPage ? fitting : BBC_GENERAL_FEEDS;
      const feeds = await readAll([...topicFeeds, BBC_TOP_STORIES].map(readBbcFeed));

      // When the question only names sections ("UK politics"), being filed there is the match.
      // Otherwise a story has to contain one of the words itself.
      const onlyNamesSections = words.every((w) => fitting.some((f) => f.names.includes(w)));

      const stories = new Map<string, { result: SearchResult; matched: Set<string> }>();
      for (const { feed, items } of feeds) {
        for (const item of items) {
          const title = textOf(item.title);
          const url = textOf(item.link);
          const description = textOf(item.description);
          if (!title || !url) continue;
          const storyWords = new Set(meaningfulWords(`${title} ${description}`));
          const matched = words.filter(
            (w) => storyWords.has(w) || (onlyNamesSections && feed.names.includes(w))
          );
          const seen = stories.get(url);
          if (seen) {
            matched.forEach((w) => seen.matched.add(w));
            continue;
          }
          stories.set(url, {
            matched: new Set(matched),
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
        .filter((s) => wantsFrontPage || s.matched.size > 0)
        .sort((a, b) => b.matched.size - a.matched.size)
        .slice(0, MAX_RESULTS)
        .map((s) => s.result);

      return found(query, results, source);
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
      const feeds = await readAll([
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
      return found(query, [...byUrl.values()].slice(0, MAX_RESULTS), "legislation.gov.uk API");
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
          "Planning Portal / GOV.UK"
        );

      // Widen to all of GOV.UK when the Planning Inspectorate's pages fail or hold nothing.
      let results = await read("&filter_organisations[]=planning-inspectorate").catch(() => []);
      if (results.length === 0) results = await read();
      return found(query, results, source);
    } catch (err) {
      return failed(query, source, err);
    }
  },
});
