import { tool } from "ai";
import { XMLParser } from "fast-xml-parser";
import { z } from "zod";
import { USER_AGENT, actMeant, actToLookUp, addPassages, deadActs, isAskedOfElsewhere, lawKnownFor, lawSearches, lawsNamed, lawsOfUse, titlesOfAct, withActTitle, withLawYear, withPlanningAct } from "./passages";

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

async function fetchSource(
  name: string,
  url: string,
  revalidate = 300,
  timeout = TIMEOUT_MS
): Promise<Response> {
  const res = await fetch(url, {
    headers: { "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(timeout),
    next: { revalidate },
  });
  // A busy legislation.gov.uk sends 202 and nothing else, which is not the same as finding nothing.
  if (!res.ok || res.status === 202) throw new Error(`${name} returned ${res.status}`);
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

const BBC_TIMEOUT_MS = 5000;
const BBC_CACHE_MS = 90_000;

/** Names written in more than one way, and the one word each counts as, in stories and questions. */
const JOINED_NAMES: [RegExp, string][] = [
  [/\bnorthern\s+(ireland|irish)\b/gi, "NorthernIreland"],
  [/\bnew\s+(york|england)\b/gi, "New$1"],
  [/\bnew\s+south\s+wales\b/gi, "NewSouthWales"],
  [/\bartificial\s+intelligence\b/gi, "AI"],
  [/\bunited\s+kingdom\b/gi, "UK"],
  [/\bunited\s+states\b|\bU\.S\./gi, "US"],
  [/\beuropean\s+union\b/gi, "EU"],
  [/\bprime\s+ministers?\b/gi, "PM"],
  [/\bNo\.? 10\b|\bDowning\s+Street\b/g, "PM"],
  [/\bA&E\b/gi, "AandE"],
  [/\bshut\s+down\b/gi, "shutdown"],
  // "Strike" alone is people refusing to work.
  [/\b(air|drone|missile)[\s-]*strikes?\b/gi, "$1 airstrike"],
  [/\bking['’]?s\s+(cross|lynn|college)\b/gi, "Kings$1"],
];

/** Lines of "forms: word", as a list from each form to the word it counts as. */
const formsOf = (lines: string) =>
  new Map(
    lines.split("|").flatMap((line) => {
      const [forms, word] = line.split(":").map((part) => part.trim());
      return forms.split(/\s+/).map((form): [string, string] => [form, word]);
    })
  );

/** Word forms that the endings below would not bring together, or would wrongly. */
const FAMILIES = formsOf(`britain british briton britons: uk | mps: mp | gps: gp | royals: royals | greens: greens |
  children: child | men: man | women: woman | knives: knife | lives: life |
  die dies died dying dead deaths deadly: death | trains rail railway railways: train |
  training: training | closure closures: close | housing: housing | jabs injection injections: jab | farmer farmers farming: farm |
  renter renters tenants: tenant`);

/** The people and adjectives of places. */
const NATIONS = formsOf(`usa america american americans: US | scottish scots: scotland | welsh: wales |
  irish: ireland | european europeans: europe | french: france | german germans: germany |
  spanish: spain | italian italians: italy | dutch: netherlands | polish: poland | greek: greece |
  turkish: turkey | swedish: sweden | norwegian: norway | danish: denmark | swiss: switzerland |
  russian russians: russia | ukrainian ukrainians: ukraine | chinese: china | japanese: japan |
  indian indians: india | pakistani: pakistan | afghan afghans: afghanistan | israeli israelis: israel |
  palestinian palestinians: palestine | iranian iranians: iran | iraqi: iraq | syrian syrians: syria |
  lebanese: lebanon | egyptian: egypt | korean koreans: korea | african: africa | sudanese: sudan |
  nigerian: nigeria | kenyan: kenya | canadian canadians: canada | mexican: mexico |
  brazilian: brazil | venezuelan: venezuela | australian australians: australia | gazan gazans: gaza`);

/** A small stemmer. It only has to give the forms of one word the same answer, not a real word. */
function stem(word: string): string {
  const family = FAMILIES.get(word) ?? NATIONS.get(word);
  if (family) return family === word ? word : stem(family);
  if (/^(im|e)?migra(nt|tion)/.test(word)) return "migra";
  if (/^econom/.test(word)) return "econom";
  if (/^politic/.test(word)) return "politic";
  if (/^vaccin/.test(word)) return "vaccin";
  if (/^independen/.test(word)) return "independen";
  if (/^elect(ed|ions?|or(al|s|ate)?)$/.test(word)) return "election";
  if (word.length < 4) return word;
  let s = word.replace(/ies$/, "y").replace(/([^sui])s$/, "$1");
  const bare = s.replace(/(ing|ed)$/, "");
  if (bare.length >= 3 && /[aeiouy]/.test(bare) && !s.endsWith("eed")) s = bare;
  if (/.{5}(er|ment)$/.test(s)) s = s.replace(/(er|ment)$/, "");
  if (s.length > 3) s = s.replace(/e$/, "").replace(/([^aeiou])y$/, "$1i");
  return s.replace(/([^aeiou])\1$/, "$1");
}

interface Word {
  text: string;
  stem: string;
  /** Whether a comma, a full stop or the like comes before it. */
  isAfterBreak?: boolean;
}

/** "US", "IT" and "WHO" in capitals are kept apart from us, it and who. */
function wordOf(token: string): Word {
  if (/^(US|IT|WHO)$/.test(token)) return { text: token, stem: token };
  // "MPs" is a plural. "GPS" in capitals is not one of GP.
  if (/^\p{Lu}{2,}s$/u.test(token)) return { text: token, stem: token.slice(0, -1).toLowerCase() };
  return { text: token, stem: token === "GPS" ? "GPS" : stem(token.toLowerCase()) };
}

function wordsOf(text: string): Word[] {
  const joined = JOINED_NAMES.reduce((t, [name, word]) => t.replace(name, word), text);
  const plain = joined.replace(/['’]s\b/gi, "").replace(/['’]/g, "");
  return [...plain.matchAll(/([^\p{L}\p{N}]*)([\p{L}\p{N}]+)/gu)].map(([, before, token]) => ({
    ...wordOf(token),
    isAfterBreak: /[.,;:?!()/]/.test(before),
  }));
}

const stems = (words: string) => new Set(wordsOf(words).map((w) => w.stem));

/** Words that say nothing about the topic. */
const STOP_WORDS = stems(`
  a able about above according across actually after again against ago ah all almost along already
  also although always am among an and another any anybody anyone anything are arent around article
  as ask at away back bad bbc be became because become been before behind being below best better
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
  yes yesterday yet you your youre yours yourself`);

/** Whether a word, such as "what" or "hasn't", says nothing about the topic of a question. */
export const isStopWord = (word: string) => wordsOf(word).every((w) => STOP_WORDS.has(w.stem));

/** Words found in stories on any topic. They never count, though a named section may use them. */
const FILLER_WORDS = stems(`
  uk country nation national plain english government minister secretary official department
  authority leader people person man woman public boss chief head expert critic scientist
  act action agreement aim announcement approach campaign change consultation deal decision
  development guidance guideline initiative issue law legislation measure plan policy problem
  process programme project proposal question regulation report response result review rule scheme
  situation solution statement strategy system target task cause challenge concern crisis effect
  fact future idea impact news option order past reason role value view warning warn
  amount average billion figure half hundred increase level million number percent third
  thousand total area centre local place region site town village global international world
  worldwide date decade hour minute moment month period time year
  accept affect agree allow announce approve argue avoid become begin believe break bring buy
  call carry catch cheap check choose claim clear close compare complain confirm consider continue cope
  create cross decide defend deliver demand deny discuss drop easy end expect expensive explain extra face
  fail fair fall feel fight finish fix follow force free full general grow handle hard hear high hit
  hold huge improve include introduce involve join key large launch lead leave long lose low lower
  matter meet move notice occur offer old open oppose pass popular prevent progress protect provide
  publish raise reach receive reduce reject remain resume reveal rise rose row run safe save scrap seek sell send shut sold
  serious set severe short sign slow small spend stand start stay stop strong struggle suffer
  suggest support survive tackle threaten turn win won work worry worse worst young
  common different early first four five possible real second special three
  spring summer autumn winter season night monday tuesday wednesday thursday friday saturday sunday
  january february march april june july august september october november december`);

/** Everyday words that name a topic only together with the word beside them, as in "house prices". */
const WEAK_WORDS = stems(`
  north south east west northern southern eastern western middle central upper royal black white red
  green blue golden social family care child school party group member team staff city home house
  street road land land sea air water build state office service company firm industry business
  health politics technology science environment education entertainment art culture
  bill cost price rate fee pay payment money fund cut cap ban list age minimum living licence
  benefit interest right risk power force media union united life share sale bank trust
  waiting line club player game event visit court case search`);

const isIgnored = (s: string) => s.length < 2 || STOP_WORDS.has(s) || FILLER_WORDS.has(s) || /^\d+(s|th|st|nd|rd)?$/.test(s);

/** Names so large that the topic beside them says more about what was asked. */
const BROAD_NAMES = stems(`US EU europe england scotland wales ireland NorthernIreland nhs labour
  conservative tory reform`);

const patterns = (phrases: string) => phrases.split(",").map((p) => wordsOf(p).map((w) => w.stem));

/** Names of several words. All the words have to be in the story, close together. */
const KNOWN_PHRASES = patterns(`middle east, north korea, south korea, south africa, saudi arabia,
  new zealand, new forest, west bank, white house, home office, house of lords, house of commons,
  bank of england, supreme court, high court, royal mail, royal navy, royal family, north sea,
  red sea, black sea, council tax, income tax, interest rate, heat pump, climate change, social care,
  social media, mental health, public health, public transport, opinion poll, cyber attack,
  small boat, high street, green belt, green party, liberal democrats, human rights, two child benefit`);

const NATION_NAMES = stems([...NATIONS.values()].join(" "));

/** What a story may mention instead of the topic's own name. These rank below the name itself. */
const RELATED = new Map(
  Object.entries({
    immigration: "asylum, small boat, refugee, channel crossing, work visa",
    "interest rate": "bank of england, base rate, rate cut, rate rise",
    economy: "inflation, gdp, interest rate, recession, unemployment, growth",
    "royal family": "king, queen, prince, princess, royals, buckingham palace",
    royals: "king, queen, prince, princess, royal family, buckingham palace",
    "middle east": "israel, gaza, hamas, palestinian, lebanon, iran, tehran, iraq, syria, yemen, west bank",
    "climate change": "climate, global warming, net zero, carbon emissions",
    "cyber attack": "hacker, hacked, ransomware, data breach",
    "opinion poll": "in the polls, poll puts, poll lead",
    "social media": "instagram, tiktok, facebook",
    "social care": "care home, care worker, carer",
    "green party": "greens",
    "liberal democrats": "lib dem",
    nhs: "hospital, gp, AandE, doctor, nurse",
    ukraine: "kyiv, zelensky",
    russia: "moscow, kremlin, putin",
    gaza: "hamas, palestinian",
    iran: "tehran",
    china: "beijing",
    france: "paris",
    germany: "berlin",
    japan: "tokyo",
    india: "delhi",
    "north korea": "pyongyang",
    US: "trump, white house",
    scotland: "holyrood, msp",
    wales: "senedd",
    "northern ireland": "stormont, belfast",
    weather: "storm, snow, flood, heatwave, rain",
    unemployment: "jobless, job losses, out of work",
    election: "polling day, ballot",
    strike: "walkout, walk out, industrial action",
    housing: "house price, house building, affordable homes, rent, tenant, landlord",
  }).map(([topic, related]) => [wordsOf(topic).map((w) => w.stem).join(" "), patterns(related)])
);

/** Words for what something costs. "Rate" and "bill" have other senses too, as in "crime rates" and a bill in Parliament. */
const PRICE_WORDS = stems("price cost rate fee fare bill");

/** Words that stories swap freely: a "vet fee" is a "vet cost". */
const SAME_SENSE = ["price cost fee fare", "wait queue delay backlog"].map((group) => [...stems(group)]);

/** What else counts for a word, but only beside something else the question asks about. */
const LOOSER = new Map<string, string[][]>();
const addLooser = (word: string, other: string[]) => LOOSER.set(word, [...(LOOSER.get(word) ?? []), other]);
for (const group of SAME_SENSE) {
  for (const word of group) group.filter((other) => other !== word).forEach((other) => addLooser(word, [other]));
}
// RELATED the other way round: the NHS for a hospital, France for Paris.
for (const [topic, related] of RELATED) related.forEach((words) => addLooser(words.join(" "), topic.split(" ")));

type Kind = "topic" | "broad" | "weak";
const WEIGHT: Record<Kind, number> = { topic: 3, broad: 2.5, weak: 1.7 };

/** One thing the question asks about: a word, or a name of several words. */
interface Concept {
  kind: Kind;
  words: string[];
  related: string[][];
  /** What counts for it only beside something else the question asks about. */
  looser: string[][];
  /** Looser words that the question has itself, as in "NHS hospital". They count once, for the word itself. */
  echoes: string[][];
  /** A name such as a place or a person. A story without it is about something else. */
  isName: boolean;
  /** The words right beside it: "food" in "hospital food", and none for "flu" in "flu this winter". */
  beside: string[];
}

const isCapitalised = (text: string) => /^\p{Lu}/u.test(text);

/** Words after a place that are not part of its name, as in "Leeds City Council". */
const PLACE_KINDS = stems("city council county police airport hospital university");

/** Words that are not half of a longer name. */
const standsAlone = (s: string) =>
  isIgnored(s) || BROAD_NAMES.has(s) || NATION_NAMES.has(s) || PLACE_KINDS.has(s);

function conceptsOf(query: Word[], names: Map<string, boolean>): Concept[] {
  const concepts: Concept[] = [];
  /** Whether a word that says something about the topic is right beside another, with nothing between. */
  const isJoined = (left: number) =>
    left >= 0 && left + 1 < query.length && !query[left + 1].isAfterBreak &&
    !isIgnored(query[left].stem) && !isIgnored(query[left + 1].stem);
  const add = (at: number, kind: Kind, words: string[], isName: boolean, related: string[][] = []) =>
    concepts.push({
      kind,
      words,
      isName,
      beside: [
        ...(isJoined(at - 1) ? [query[at - 1].stem] : []),
        ...(isJoined(at + words.length - 1) ? [query[at + words.length].stem] : []),
      ],
      related: [...related, ...(RELATED.get(words.join(" ")) ?? [])],
      looser: LOOSER.get(words.join(" ")) ?? [],
      echoes: [],
    });
  // In a question written all in capitals or Title Case, a capital letter says nothing.
  const capitalsMatter = query.length <= 2 || query.some((w) => /^\p{Ll}/u.test(w.text));

  for (let i = 0; i < query.length; i++) {
    const { text, stem: word } = query[i];
    const phrase = KNOWN_PHRASES.find((p) => p.every((s, k) => query[i + k]?.stem === s));
    if (phrase) {
      add(i, "topic", phrase, false);
      i += phrase.length - 1;
      continue;
    }
    if (isIgnored(word)) continue;
    const kind = BROAD_NAMES.has(word) ? "broad" : WEAK_WORDS.has(word) ? "weak" : "topic";

    // Two words with capitals, such as a person or a town, are one name. Headlines often give only
    // the surname, so that will do, unless it is an ordinary word or the first one is ("West Ham").
    const next = query[i + 1];
    const isPair = [text, next?.text ?? ""].every((t) => /^\p{Lu}\p{Ll}/u.test(t));
    if (capitalsMatter && isPair && !standsAlone(word) && !standsAlone(next.stem)) {
      const isOrdinary = WEAK_WORDS.has(next.stem) || names.get(next.stem) === false;
      const surname = kind === "topic" && !isOrdinary ? [[next.stem]] : [];
      add(i, "topic", [word, next.stem], true, surname);
      i += 1;
      continue;
    }
    const isWrittenAsName = capitalsMatter && i > 0 && isCapitalised(text);
    add(i, kind, [word], isWrittenAsName || NATION_NAMES.has(word) || names.get(word) === true);
  }
  // One word of a story counts once. In "NHS hospital waits", "hospital" is not also a mention of the NHS.
  const own = new Set(concepts.map((c) => c.words.join(" ")));
  const isOwn = (words: string[]) => own.has(words.join(" "));
  return concepts.map((c) => ({
    ...c,
    related: c.related.filter((words) => !isOwn(words)),
    looser: c.looser.filter((words) => !isOwn(words)),
    echoes: c.looser.filter(isOwn),
  }));
}

/** Whether all the words are in the text, close together, in any order. */
function holds(text: string[], words: string[]): boolean {
  if (words.length === 1) return text.includes(words[0]);
  return text.some((_, start) => {
    const window = text.slice(start, start + words.length + 2);
    return words.every((w) => window.includes(w));
  });
}

interface BbcSection {
  path: string;
  /** Words that name the section itself. */
  names: Set<string>;
  isNation?: boolean;
}

const bbcSection = (path: string, names: string, isNation = false): BbcSection => ({
  path,
  names: stems(names),
  isNation,
});

// On equal scores, earlier feeds win.
const BBC_SECTIONS: BbcSection[] = [
  bbcSection("politics/", "politics"),
  bbcSection("health/", "health"),
  bbcSection("technology/", "technology tech"),
  bbcSection("business/", "business"),
  bbcSection("education/", "education"),
  bbcSection("science_and_environment/", "science environment"),
  bbcSection("entertainment_and_arts/", "entertainment arts"),
  bbcSection("scotland/", "scotland", true),
  bbcSection("wales/", "wales", true),
  bbcSection("northern_ireland/", "NorthernIreland", true),
  bbcSection("england/", "england", true),
  bbcSection("uk/", "uk"),
  bbcSection("world/", "world international"),
];
const BBC_FRONT_PAGE = bbcSection("", "");

interface BbcItem {
  title?: unknown;
  link?: unknown;
  description?: unknown;
  pubDate?: unknown;
}

interface Story {
  result: SearchResult;
  title: Word[];
  titleStems: string[];
  summary: Word[];
  summaryStems: string[];
  sections: Set<BbcSection>;
}

// Searches come in bursts, and each one reads every feed. Failures are not kept.
const bbcCache = new Map<string, { readAt: number; items: Promise<BbcItem[]> }>();

/** For tests, which change what the feeds hold. */
export const clearNewsCache = () => bbcCache.clear();

async function fetchBbcFeed(path: string): Promise<BbcItem[]> {
  const url = `https://feeds.bbci.co.uk/news/${path}rss.xml`;
  const res = await fetchSource("BBC RSS", url, 300, BBC_TIMEOUT_MS);
  const parsed = xmlParser.parse(await res.text());
  if (parsed?.rss?.channel === undefined) throw new Error("BBC RSS sent something that is not a feed");
  return asArray<BbcItem>(parsed.rss.channel.item);
}

function readBbcFeed({ path }: BbcSection): Promise<BbcItem[]> {
  const kept = bbcCache.get(path);
  if (kept && Date.now() - kept.readAt < BBC_CACHE_MS) return kept.items;
  const items = fetchBbcFeed(path);
  bbcCache.set(path, { readAt: Date.now(), items });
  items.catch(() => bbcCache.delete(path));
  return items;
}

/** Logs how each feed answered. Never add the question here: it may be personal. */
function logFeeds(sections: BbcSection[], reads: PromiseSettledResult<{ items: BbcItem[] }>[]) {
  const answers = reads.map((read, i) => {
    const name = sections[i].path.replace("/", "") || "front page";
    if (read.status === "fulfilled") return `${name} ${read.value.items.length}`;
    return `${name} FAILED (${read.reason instanceof Error ? read.reason.message : "Unknown error"})`;
  });
  const answered = reads.filter((read) => read.status === "fulfilled").length;
  const line = `[bbc-feeds] ${answered} of ${reads.length} answered, stories in each: ${answers.join(", ")}`;
  if (answered < reads.length) console.warn(line);
  else console.log(line);
}

/** Every story in the feeds, once each. */
async function readBbcStories(sections: BbcSection[]): Promise<{ stories: Story[]; failure: unknown }> {
  const reads = sections.map(async (section) => ({ section, items: await readBbcFeed(section) }));
  logFeeds(sections, await Promise.allSettled(reads));
  const { values, failure } = await readAll(reads);
  const byLink = new Map<string, Story>();
  for (const { section, items } of values) {
    for (const item of items) {
      const title = textOf(item.title);
      const url = textOf(item.link);
      const description = textOf(item.description);
      if (!title || !url) continue;
      const key = url.replace(/[?#].*$/, "");
      const seen = byLink.get(key);
      if (seen) {
        seen.sections.add(section);
        continue;
      }
      const [titleWords, summaryWords] = [wordsOf(title), wordsOf(description)];
      byLink.set(key, {
        title: titleWords,
        titleStems: titleWords.map((w) => w.stem),
        summary: summaryWords,
        summaryStems: summaryWords.map((w) => w.stem),
        sections: new Set([section]),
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
  return { stories: [...byLink.values()], failure };
}

/**
 * Whether the stories always write a word with a capital, as they do a name. The first word of a
 * text says nothing, so a word seen only there is left out.
 */
function namesIn(stories: Story[]): Map<string, boolean> {
  const isName = new Map<string, boolean>();
  // One all in capitals, such as "PM", is a name there too.
  const isTelling = ({ text }: Word, i: number) => i > 0 || /^\p{Lu}{2,}$/u.test(text);
  for (const word of stories.flatMap((s) => [...s.title.filter(isTelling), ...s.summary.filter(isTelling)])) {
    isName.set(word.stem, isCapitalised(word.text) && isName.get(word.stem) !== false);
  }
  return isName;
}

const isInTitle = (story: Story, { words, related }: Concept) =>
  [words, ...related].some((w) => holds(story.titleStems, w));

const mentions = (story: Story, words: string[]) =>
  holds(story.titleStems, words) || holds(story.summaryStems, words);

/** Whether a title opens with the concept, as a story about it does: "Total eclipse to be visible from Spain". */
const isOpening = (story: Story, { words }: Concept) =>
  holds(story.titleStems.filter((s) => !STOP_WORDS.has(s)).slice(0, words.length + 1), words);

/** How much a story covers a concept by its looser words. */
const LOOSER_COVER = 0.4;

/** How well a story covers one concept, from 0 to 1. The title counts for more than the summary. */
function coverage(story: Story, concept: Concept): number {
  const { words, related, looser } = concept;
  if (holds(story.titleStems, words)) return 1;
  const isFiledThere = [...story.sections].some((s) => words.length === 1 && s.names.has(words[0]));
  if (isFiledThere || holds(story.summaryStems, words) || isInTitle(story, concept)) return 0.8;
  if (related.some((r) => holds(story.summaryStems, r))) return 0.6;
  return looser.some((w) => mentions(story, w)) ? LOOSER_COVER : 0;
}

/** Stories this far below the best one share only part of the question with it. */
const KEEP_ABOVE = 0.65;
/** A single shared word is only worth something when no more stories than this share it. */
const rareLimit = (stories: Story[]) => Math.max(2, stories.length * 0.02);

function storiesOn(query: Word[], stories: Story[]): Story[] {
  const concepts = conceptsOf(query, namesIn(stories));
  const topics = concepts.filter((c) => c.kind === "topic");
  const broad = concepts.filter((c) => c.kind === "broad");
  const total = concepts.reduce((sum, c) => sum + WEIGHT[c.kind], 0);

  const scored = stories.map((story) => {
    const cover = new Map(concepts.map((c) => [c, coverage(story, c)]));
    const score = concepts.reduce((sum, c) => sum + WEIGHT[c.kind] * cover.get(c)!, 0) / total;
    return { story, score, cover };
  });
  type Scored = (typeof scored)[number];

  let matching: Scored[];
  if (topics.length > 0) {
    // One shared word is not enough when the question has more: "hospital waiting times" is not
    // about every story with a hospital in it. A name of two words is enough by itself.
    const wordCount = (list: Concept[]) => list.reduce((sum, c) => sum + c.words.length, 0);
    const covered = (s: Scored) => concepts.filter((c) => s.cover.get(c)! > 0);
    const needed = Math.min(wordCount(concepts), 2);
    matching = scored.filter((s) => {
      const shared = covered(s);
      const isOnlyLooser = shared.every((c) => s.cover.get(c)! <= LOOSER_COVER);
      const isOnTopic = topics.some((c) => shared.includes(c) || c.echoes.some((w) => mentions(s.story, w)));
      return isOnTopic && wordCount(shared) >= needed && !isOnlyLooser;
    });
    if (matching.length === 0) {
      // No story has two. One will do if it is rare, and is a name or a subject of its own.
      const sharing = (c: Concept) => scored.filter((s) => s.cover.get(c)! > LOOSER_COVER);
      const names = topics.filter((c) => c.isName && sharing(c).length > 0);
      const enough = (names.length > 0 ? names : topics).filter((c) => sharing(c).length <= rareLimit(stories));
      // When other stories do have the word beside it, as in "hospital food", this one is not on that.
      // A price word says nothing here: some story always has one, and "lenders cut deals" is about mortgage rates.
      const isUsed = (word: string) => !PRICE_WORDS.has(word) && stories.some((s) => mentions(s, [word]));
      const isSubject = (s: Scored, c: Concept) =>
        s.cover.get(c)! === 1 &&
        (c.beside.length === 0 || (!c.beside.some(isUsed) && isOpening(s.story, c)));
      matching = scored.filter((s) => enough.some((c) => (c.isName ? s.cover.get(c)! >= 0.6 : isSubject(s, c))));
    }
  } else if (broad.length > 0) {
    matching = scored.filter((s) => broad.some((c) => s.cover.get(c)! > LOOSER_COVER));
  } else {
    // Only everyday words: two that stand together in the question have to do so in the story.
    const pairs = concepts.slice(1).map((c, i) => [...concepts[i].words, ...c.words]);
    matching = scored.filter(({ story }) =>
      pairs.some((p) => holds(story.titleStems, p) || holds(story.summaryStems, p))
    );
  }
  const best = Math.max(0, ...matching.map((s) => s.score));
  // On equal scores, "prison places" puts the story that also has "places" first.
  const asked = new Set(query.map((w) => w.stem).filter((s) => !STOP_WORDS.has(s)));
  const shared = ({ story }: Scored) =>
    [...asked].filter((w) => mentions(story, [w])).length;
  return matching
    .filter((s) => s.score >= best * KEEP_ABOVE)
    .sort((a, b) => b.score - a.score || shared(b) - shared(a))
    .map((s) => s.story);
}

/** The stories of the sections a question names. */
function storiesIn(sections: BbcSection[], stories: Story[]): Story[] {
  const isIn = (story: Story) => (section: BbcSection) =>
    story.sections.has(section) ||
    [...story.titleStems, ...story.summaryStems].some((w) => section.names.has(w));
  // "Scottish politics" is Scotland's stories, and only the political ones if there are any.
  const nations = sections.filter((s) => s.isNation);
  const inNation = stories.filter((s) => (nations.length > 0 ? nations : sections).some(isIn(s)));
  const inAll = inNation.filter((s) => sections.every(isIn(s)));
  return nations.length > 0 && inAll.length > 0 ? inAll : inNation;
}

export const bbcNewsSearch = tool({
  description:
    "Search current BBC News stories on a topic. Reads the BBC front page and all its topic feeds (politics, health, technology and so on). Returns titles, summaries, publication dates and URLs, only for stories on the topic asked about. Returns no results when no current story matches, and an error when some feeds could not be read and the others held no match. If the answer has a note that the search was partial, tell the visitor.",
  parameters: z.object({
    query: z
      .string()
      .describe("One or two key words for the topic, or a section name such as 'UK politics' or 'health'"),
  }),
  execute: async ({ query }) => {
    const source = "BBC News RSS (feeds.bbci.co.uk)";
    try {
      const words = wordsOf(query);
      const content = words.filter((w) => !STOP_WORDS.has(w.stem));

      // "Today's headlines" has no topic: the front page itself is what was asked for.
      const wantsFrontPage = content.length === 0 && /\b(news|headlines?|stories)\b/i.test(query);
      if (content.length === 0 && !wantsFrontPage) return found(query, [], source);

      // A question may name only sections. The plain "UK" one counts when nothing narrower is named.
      const named = BBC_SECTIONS.filter((s) => content.some((w) => s.names.has(w.stem)));
      const onlySections = content.every((w) => named.some((s) => s.names.has(w.stem)));
      const narrow = named.filter((s) => s.path !== "uk/");
      const sections = !onlySections ? BBC_SECTIONS : narrow.length > 0 ? narrow : named;

      const { stories, failure } = await readBbcStories([...sections, BBC_FRONT_PAGE]);
      const matching = wantsFrontPage
        ? stories
        : onlySections
          ? storiesIn(sections, stories)
          : storiesOn(words, stories);
      const results = matching.slice(0, MAX_RESULTS).map((s) => s.result);

      const answer = foundOrFailed(query, results, source, failure);
      if (failure === undefined || results.length === 0) return answer;
      return {
        ...answer,
        note: "This search was partial: some BBC feeds could not be read, so stories may be missing.",
      };
    } catch (err) {
      return failed(query, "BBC News RSS", err);
    }
  },
});

// ─── Passages, for GOV.UK and legislation ────────────────────────────────────

/** The topic words of a text, once each. */
export const topicWords = (text: string) => [...stems(text)].filter((s) => s.length > 1 && !STOP_WORDS.has(s));

const PASSAGE_NOTE =
  "A result's passage is the part of that page that best fits the search words, and may be cut short where it shows '…'. A result with noPassage has only a description of the page, so do not state rules, time limits or amounts from it.";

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
    "Search GOV.UK for official government guidance, policies, and public information. Returns titles, descriptions, and URLs from the GOV.UK search API, with passages from the first pages. " +
    PASSAGE_NOTE,
  parameters: z.object({
    query: z.string().describe("The topic to search for on GOV.UK"),
  }),
  execute: async ({ query }) => {
    try {
      const res = await fetchSource("GOV.UK API", govUkSearchUrl(query));
      const results = await readGovUkResults(res, "GOV.UK");
      const withPassages = await addPassages(query, results, topicWords);
      return found(query, withPassages, "GOV.UK Search API (gov.uk/api/search.json)");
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
async function readLegislationFeed(
  field: "title" | "text",
  query: string,
  { kind, count }: { kind: "all" | "primary"; count: number } = { kind: "all", count: MAX_RESULTS }
): Promise<AtomEntry[]> {
  const url = `https://www.legislation.gov.uk/${kind}/data.feed?${field}=${encodeURIComponent(query)}&results-count=${count}`;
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

const resultFrom = (entry: AtomEntry): SearchResult => ({
  title: textOf(entry.title).slice(0, 120),
  url: legislationPage(entry),
  summary: textOf(entry.summary).slice(0, 200),
  published: textOf(entry.published) || textOf(entry.updated),
  source: "legislation.gov.uk",
});

/** More Acts than this with one name in their titles, and which is meant can't be told. */
const MOST_OF_A_NAME = 100;

/** The Act that a name without its year means, if the site has just one of that name that still stands. */
async function findAct(name: string, questions: string[]): Promise<SearchResult | undefined> {
  // Under one limit with what may be opened after it, so that no search takes longer for it.
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  const titles = titlesOfAct(name, isAskedOfElsewhere(questions));
  const entries = await readLegislationFeed("title", titles, { kind: "primary", count: MOST_OF_A_NAME });
  if (entries.length >= MOST_OF_A_NAME) return undefined;
  const acts = entries.map(resultFrom);
  return actMeant(name, acts, questions, topicWords, await deadActs(name, acts, signal));
}

/** Set by a caller that knows the whole conversation */
export interface LawSearchOptions {
  /** It has already worked out which law is meant, as far as the words can tell */
  isSettled?: boolean;
  /** What the visitor asked, first to last. The search itself may leave out "the old" or "in Scotland". */
  questions?: string[];
}

async function searchLegislation(query: string, { isSettled = false, questions = [query] }: LawSearchOptions, isOnlyOfUse = false) {
  try {
    // Titles first, so that asking for an Act by name finds the Act and not only those citing it.
    const dated = [lawKnownFor(query, topicWords), withLawYear(query, topicWords, isSettled)].filter(Boolean).join(" ");
    const { title, text } = lawSearches(dated, topicWords);
    const reading = readAll([readLegislationFeed("title", title), readLegislationFeed("text", text)]);
    // Awaited below, unless the Act is found first.
    reading.catch(() => {});
    const name = actToLookUp(dated, topicWords);
    let notLookedUp: unknown;
    const act = name === null ? undefined : await findAct(name, questions).catch((err) => void (notLookedUp = err));
    if (name !== null && act) {
      // It is the law that was asked for, whether or not a section of it fits. No other takes its place.
      const passages = await addPassages(withActTitle(dated, name, act.title, topicWords), [act], topicWords);
      return found(query, passages, "legislation.gov.uk API");
    }
    const { values: feeds, failure = notLookedUp } = await reading;
    const byUrl = new Map<string, SearchResult>();
    for (const entry of feeds.flat()) {
      const result = resultFrom(entry);
      if (result.url && !byUrl.has(result.url)) byUrl.set(result.url, result);
    }
    const all = [...byUrl.values()];
    const named = lawsNamed(dated, all.map((r) => r.title));
    const results = [
      ...all.filter((r) => named.has(r.title)),
      ...all.filter((r) => !named.has(r.title)),
    ].slice(0, MAX_RESULTS);
    const withPassages = await addPassages(dated, results, topicWords);
    const shown = isOnlyOfUse ? lawsOfUse(dated, withPassages, topicWords) : withPassages;
    return foundOrFailed(query, shown, "legislation.gov.uk API", failure);
  } catch (err) {
    return failed(query, "legislation.gov.uk", err);
  }
}

export const legislationSearch = tool({
  description:
    "Search legislation.gov.uk for UK Acts of Parliament, statutory instruments, and regulations. Use for questions about legal rights, statutes, and legislation. " +
    PASSAGE_NOTE,
  parameters: z.object({
    query: z
      .string()
      .describe("The name of an Act with its year, and a section or schedule if you know it, as in 'Housing Act 1988 section 21'. Or two or three key words: every word has to appear, so keep it short"),
  }),
  execute: ({ query }, options) => searchLegislation(query, (options ?? {}) as LawSearchOptions),
});

/** The same search for the planning mode, where a "section 106 agreement" is under one Act. */
export const planningLawSearch = tool({
  description:
    "Search legislation.gov.uk for the text of a planning law. Use when the question names a law or a section of one, such as a section 106 agreement. " +
    PASSAGE_NOTE,
  parameters: z.object({
    query: z
      .string()
      .describe("The name of an Act with its year, and a section or schedule if you know it, as in 'Town and Country Planning Act 1990 section 106'"),
  }),
  execute: async ({ query }, options) => {
    const said = (options ?? {}) as LawSearchOptions;
    const search = said.isSettled ? query : withPlanningAct(query, topicWords);
    if (search !== null) {
      // Laws that only share a word would push the guidance out of sight.
      return { ...(await searchLegislation(search, said, true)), query };
    }
    return {
      ...found(query, [], "legislation.gov.uk API"),
      note: "Nothing was searched, as the search has a section's number but not the law it is in. Search again with the law's name and year.",
    };
  },
});

// ─── Planning Search ─────────────────────────────────────────────────────────

export const planningSearch = tool({
  description:
    "Search GOV.UK for planning guidance, permitted development rules, and planning policy. Use for questions about planning applications, objections, appeals, and development rights. " +
    PASSAGE_NOTE,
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
      return foundOrFailed(query, await addPassages(query, results, topicWords), source, failure);
    } catch (err) {
      return failed(query, source, err);
    }
  },
});
