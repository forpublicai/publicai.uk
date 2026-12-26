import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { inspect } from "node:util";
import { expect, test } from "@playwright/test";
import { POST } from "../src/app/api/chat/route";
import { CHAT_LIMITS, parseMessages } from "../src/lib/chat-limits";
import { modes, type ModeId } from "../src/lib/modes";
import { clearNewsCache } from "../src/lib/tools";

// These call the route handler in this process. The model is a server on this machine, and the
// public sources are faked.

const VARIABLES = [
  "ANTHROPIC_API_KEY",
  "CHAT_PROVIDER",
  "CHAT_BASE_URL",
  "CHAT_MODEL",
  "CHAT_API_KEY",
  "CHAT_SEARCH_FIRST",
];

const FEE_URL = "https://www.bbc.co.uk/news/fee_(2027)";
const FEED = `<rss><channel>
  <item><title>Licence fee to rise</title><link>${FEE_URL}</link>
  <description>The licence fee will be £180 from April.</description></item>
</channel></rss>`;
const EMPTY_FEED = "<rss><channel></channel></rss>";
const NO_LAWS = "<feed></feed>";
const GUIDANCE = JSON.stringify({
  results: [
    { title: "County court judgments", link: "/ccj", description: "What a judgment means." },
    { title: "Pay a judgment", link: "/ccj/pay", description: "Pay within one month." },
  ],
});
const NO_GUIDANCE = JSON.stringify({ results: [] });

interface ModelRequest {
  messages: { role: string; content: string }[];
  tools?: unknown;
}

let server: Server;
let baseURL: string;
let received: ModelRequest[] = [];
let reply: { status?: number; pieces: string[]; breaksOff?: boolean };
/** What each source answers, by the start of its address. Anything else can't be reached. */
let sources: Record<string, string | (() => Response | Promise<Response>)> = {};
let searched: URL[] = [];

const BBC = "https://feeds.bbci.co.uk/";
const GOV = "https://www.gov.uk/";
const LAW = "https://www.legislation.gov.uk/";

const realFetch = globalThis.fetch;
const realError = console.error;
const realEnv = Object.fromEntries(VARIABLES.map((name) => [name, process.env[name]]));

test.beforeAll(async () => {
  server = createServer(async (req, res) => {
    let body = "";
    for await (const part of req) body += part;
    received.push(JSON.parse(body));
    res.writeHead(reply.status ?? 200, { "Content-Type": "text/event-stream" });
    for (const content of reply.pieces) {
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`);
    }
    res.end(reply.breaksOff ? "" : "data: [DONE]\n\n");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseURL = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
});

test.afterAll(() => new Promise((resolve) => server.close(resolve)));

test.beforeEach(() => {
  received = [];
  searched = [];
  reply = { pieces: ["An answer."] };
  sources = { [BBC]: FEED, [GOV]: GUIDANCE, [LAW]: NO_LAWS };
  clearNewsCache();
  Object.assign(process.env, {
    CHAT_PROVIDER: "openai-compatible",
    CHAT_BASE_URL: baseURL,
    CHAT_MODEL: "example-model",
    CHAT_API_KEY: "not-a-real-key",
    CHAT_SEARCH_FIRST: "bbc, justice,planning",
  });
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url.startsWith(baseURL)) return realFetch(input, init);
    searched.push(new URL(url));
    const address = Object.keys(sources).find((start) => url.startsWith(start));
    const source = address === undefined ? () => new Response("", { status: 503 }) : sources[address];
    return typeof source === "string" ? new Response(source) : source();
  };
});

test.afterEach(() => {
  globalThis.fetch = realFetch;
  console.error = realError;
  for (const name of VARIABLES) {
    if (realEnv[name] === undefined) delete process.env[name];
    else process.env[name] = realEnv[name];
  }
});

const FEE_QUESTION = "How much is the licence fee?";

/** Asks the last question, after the others, and gives back the page's stream. */
async function ask(mode: ModeId, ...questions: string[]) {
  const messages = questions.flatMap((content, i) => [
    ...(i > 0 ? [{ role: "assistant", content: "An earlier answer." }] : []),
    { role: "user", content },
  ]);
  const res = await POST(
    new Request("http://localhost/api/chat", {
      method: "POST",
      body: JSON.stringify({ mode, messages }),
    })
  );
  const body = await res.text();
  /** The stream has one part a line: a code, a colon and JSON. */
  const parts = (code: string) =>
    body
      .split("\n")
      .filter((line) => line.startsWith(`${code}:`))
      .map((line) => JSON.parse(line.slice(code.length + 1)));
  return {
    status: res.status,
    headers: res.headers,
    body,
    codes: body.split("\n").filter(Boolean).map((line) => line[0]).join(""),
    calls: parts("9"),
    results: parts("a"),
    texts: parts("0") as string[],
    answer: parts("0").join(""),
    errors: parts("3"),
  };
}

const closing = (mode: ModeId) => `\n\n${modes[mode].closingLine}`;
const queries = (calls: { toolName: string; args: { query: string } }[]) =>
  Object.fromEntries(calls.map((c) => [c.toolName, c.args.query]));

test.describe("the setting", () => {
  test("is off when it isn't set, and in modes it doesn't name", async () => {
    delete process.env.CHAT_SEARCH_FIRST;
    await ask("bbc", FEE_QUESTION);
    process.env.CHAT_SEARCH_FIRST = "justice";
    await ask("bbc", FEE_QUESTION);

    expect(received).toHaveLength(2);
    for (const { messages, tools } of received) {
      expect(messages[0].content).toBe(modes.bbc.systemPrompt);
      expect(tools).toHaveLength(1);
    }
    expect(searched).toEqual([]);
  });

  test("says so when it names a mode that doesn't exist", async () => {
    process.env.CHAT_SEARCH_FIRST = "news";
    const { status, body } = await ask("bbc", FEE_QUESTION);
    expect(status).toBe(500);
    expect(JSON.parse(body).error).toBe(
      "The demo is not yet configured. CHAT_SEARCH_FIRST can only name these modes: bbc, justice, planning."
    );
    expect(received).toEqual([]);
  });
});

test.describe("with results", () => {
  test("shows the search, then the model's answer from it", async () => {
    reply.pieces = ['QUOTE: [1] "will be £180"\nANSWER: It will be £180 ', "[1]."];
    const { status, headers, codes, calls, results, answer } = await ask("bbc", FEE_QUESTION);

    expect(status).toBe(200);
    expect(headers.get("x-vercel-ai-data-stream")).toBe("v1");
    // Call, result, end of step, text, end of step, end: as when the model makes the call.
    expect(codes).toMatch(/^9ae0+ed$/);
    expect(calls).toEqual([
      {
        toolCallId: expect.any(String),
        toolName: "bbc_news_search",
        args: { query: FEE_QUESTION },
      },
    ]);
    expect(results[0].toolCallId).toBe(calls[0].toolCallId);
    expect(results[0].result.results[0].title).toBe("Licence fee to rise");
    expect(answer).toBe(
      `It will be £180 [[1]](https://www.bbc.co.uk/news/fee_%282027%29).${closing("bbc")}`
    );

    // The page sends the search back with the next question.
    const next = parseMessages(
      [
        { role: "user", content: FEE_QUESTION },
        {
          role: "assistant",
          content: "",
          toolInvocations: [{ state: "result", ...calls[0], ...results[0] }],
        },
        { role: "user", content: "When?" },
      ],
      ["bbc_news_search"]
    );
    expect(next.ok && next.messages[1].toolInvocations).toHaveLength(1);
  });

  test("gives the model the results, the question and no tools", async () => {
    await ask("bbc", FEE_QUESTION);
    expect(received).toHaveLength(1);
    const [{ messages, tools }] = received;
    expect(tools).toBeUndefined();
    expect(messages.map((m) => m.role)).toEqual(["system", "user"]);

    const today = new Date().toLocaleDateString("en-GB", {
      dateStyle: "long",
      timeZone: "Europe/London",
    });
    expect(messages[0].content).toContain("You are the News Companion, a public AI assistant");
    expect(messages[0].content).toContain(`Today is ${today}. A search has already been run`);
    expect(messages[1].content).toBe(
      "Search results:\n\n[1] Licence fee to rise (bbc.co.uk)\n" +
        `The licence fee will be £180 from April.\n\nQuestion: ${FEE_QUESTION}`
    );
  });

  test("gives the model the passage of a page as well as its description", async () => {
    sources = {
      [`${GOV}api/content/ccj/pay`]: JSON.stringify({
        title: "Pay a judgment",
        details: { body: "<h2>Time limit</h2><p>Pay the county court judgment in full within a month.</p>" },
      }),
      ...sources,
    };
    await ask("justice", "How do I pay a county court judgment?");
    expect(received[0].messages[1].content).toContain(
      "[2] Pay a judgment (gov.uk)\nPay within one month.\nTime limit\nPay the county court judgment in full within a month.\n\n"
    );
    expect(received[0].messages[1].content).toContain(
      "[1] County court judgments (gov.uk)\nWhat a judgment means.\n\n"
    );
  });

  test("runs every search of the mode, and answers from one if another fails", async () => {
    delete sources[LAW];
    const { calls, results, answer } = await ask("justice", "What is a county court judgment?");
    expect(calls.map((c) => c.toolName)).toEqual(["legislation_search", "gov_guidance_search"]);
    expect(results.map((r) => Boolean(r.result.error))).toEqual([true, false]);
    expect(received).toHaveLength(1);
    expect(received[0].messages[1].content).toContain("[2] Pay a judgment (gov.uk)");
    expect(answer).toBe(`An answer.${closing("justice")}`);
  });
});

test.describe("a page with no text", () => {
  const ACT = `${LAW}ukpga/1988/50`;
  const sample = (name: string) => readFileSync(path.join(__dirname, "fixtures", name), "utf8");
  const feed = (...laws: [title: string, address: string][]) =>
    `<feed>${laws.map(([title, address]) => `<entry><title>${title}</title><link href="${address}"/></entry>`).join("")}</feed>`;
  const HOUSING = feed(["Housing Act 1988", ACT]);
  const housing = (laws = HOUSING): Record<string, string> => ({
    [`${ACT}/contents`]: sample("legislation-housing-schedules-contents.xml"),
    [`${ACT}/schedule/1/data.xml`]: sample("legislation-housing-schedule-1.xml"),
    [`${LAW}all/data.feed`]: laws,
    [GOV]: NO_GUIDANCE,
  });
  const NOTE = "Note from the search";
  const noted = (reason: string) => `(${NOTE}, not words from the page: ${reason})`;
  const prompt = () => received[0].messages[1].content;
  const SCHEDULE_1 = "What does Schedule 1 to the Housing Act 1988 say?";
  const SCHEDULE_99 = "What does Schedule 99 to the Housing Act 1988 say?";

  test("the model is told that a schedule doesn't exist, marked as not the law's words", async () => {
    sources = housing();
    await ask("justice", SCHEDULE_99);
    expect(prompt()).toBe(
      "Search results:\n\n[1] Housing Act 1988 (legislation.gov.uk)\n\n" +
        `${noted("This law has no Schedule 99.")}\n\nQuestion: ${SCHEDULE_99}`
    );
  });

  test("the model is told that a law was named without its year", async () => {
    sources = housing();
    await ask("justice", "What does Schedule 1 to the Housing Act say?");
    expect(prompt()).toContain(
      noted("The search names a law without its year, and more than one could be meant.")
    );
  });

  test("the model is told that a law is mostly repealed, and the section asked for too", async () => {
    const OLD = `${LAW}ukpga/1988/34`;
    sources = {
      [`${OLD}/contents`]: `<Contents><ContentsItem DocumentURI="${OLD}/section/15"><ContentsNumber>15</ContentsNumber><ContentsTitle>Availability of civil legal aid.</ContentsTitle></ContentsItem></Contents>`,
      [`${OLD}/section/15/`]: sample("legislation-gone-section.xml"),
      [`${OLD}/data.xml`]: sample("legislation-gone-law.xml"),
      [LAW]: feed(["Legal Aid Act 1988", OLD]),
      [GOV]: NO_GUIDANCE,
    };
    for (const question of ["What does section 15 of the Legal Aid Act 1988 say?", "What does section 15 of the Legal Aid Act say?"]) {
      received = [];
      await ask("justice", question);
      expect(prompt()).toContain(
        noted("Most of this Act has been repealed: 47 of its 50 sections. Only sections 33, 44 and 47 are left. Section 15 of this Act has been repealed, and its words are no longer given.")
      );
    }
  });

  test("the model is told that a page was too slow", async () => {
    sources = { [`${ACT}/`]: () => new Promise(() => {}), ...housing() };
    await ask("justice", SCHEDULE_1);
    expect(prompt()).toContain(noted("This page took too long to read."));
  });

  test("the model isn't told how our own search went", async () => {
    // Another law beside the one named, a page that is on neither site, and words no part of the law has.
    let question = SCHEDULE_1;
    const RENT = `${LAW}ukpga/1977/42`;
    sources = {
      ...housing(feed(["Housing Act 1988", ACT], ["Rent Act 1977", RENT])),
      // One sample lists the schedules and the other the sections.
      [`${ACT}/contents`]: () =>
        new Response(sample(`legislation-${question === SCHEDULE_1 ? "housing-schedules" : "everyday-housing"}-contents.xml`)),
      [`${ACT}/section/`]: sample("legislation-everyday-housing-13.xml"),
      [`${RENT}/contents`]: sample("legislation-everyday-housing-contents.xml"),
    };
    sources[GOV] = JSON.stringify({
      results: [{ title: "Renting", link: "https://example.org/renting", description: "About renting." }],
    });
    const questions = [
      SCHEDULE_1,
      "What does section 13 of the Housing Act 1988 say?",
      "Can my landlord put up the rent under the Housing Act 1988?",
      "What does the Housing Act 1988 say?",
      "What does the Housing Act 1988 say about submarines?",
    ];
    const reasons: string[] = [];
    for (question of questions) {
      received = [];
      const { results } = await ask("justice", question);
      reasons.push(...results.flatMap((r) => r.result.results.map((page: { noPassage?: string }) => page.noPassage ?? "")));
      expect(prompt(), question).toContain("Rent Act 1977 (legislation.gov.uk)");
      expect(prompt(), question).not.toContain(NOTE);
    }
    expect(new Set(reasons.filter(Boolean))).toEqual(
      new Set([
        "The search asks for a schedule of another law.",
        "The search asks for a section of another law.",
        "Another of these laws fits the search better.",
        "The search gives the name of this law, not what to find in it.",
        "No part of this page fits the search words.",
        "This page was not opened.",
      ])
    );
  });

  for (const failing of ["first", "second"]) {
    test(`when two searches find it and only the ${failing} can't read it, its text is used`, async () => {
      let isSecond = false;
      const readable = housing();
      const page = (address: string) => () =>
        isSecond === (failing === "second") ? new Response("", { status: 500 }) : new Response(readable[address]);
      sources = {
        ...readable,
        [`${ACT}/contents`]: page(`${ACT}/contents`),
        [`${ACT}/schedule/1/data.xml`]: page(`${ACT}/schedule/1/data.xml`),
        // GOV.UK answers once the search of the laws is done.
        [GOV]: async () => {
          await new Promise((resolve) => setTimeout(resolve, 300));
          isSecond = true;
          return Response.json({ results: [{ title: "Housing Act 1988", link: ACT, description: "" }] });
        },
      };
      const { results } = await ask("justice", SCHEDULE_1);
      const pages = results.map((r) => r.result.results[0]);
      expect(pages.map((p) => p.url)).toEqual([ACT, ACT]);
      expect(pages.map((p) => p.noPassage)).toEqual(
        failing === "first" ? ["This page could not be read.", undefined] : [undefined, "This page could not be read."]
      );
      expect(prompt()).toContain("Schedule 1: Tenancies Which Cannot be Assured Tenancies");
      expect(prompt()).not.toContain(NOTE);
      expect(prompt()).not.toContain("[2]");
    });
  }

  test("a reason the model quotes stays hidden, as its other quotes do", async () => {
    sources = housing();
    reply.pieces = [`QUOTE: [1] "${noted("This law has no Schedule 99.")}"\nANSWER: That Act has no Schedule 99 [1].`];
    const { answer } = await ask("justice", SCHEDULE_99);
    expect(answer).toBe(`That Act has no Schedule 99 [[1]](${ACT}).${closing("justice")}`);
  });
});

test.describe("with nothing to go on, the model isn't asked", () => {
  const cases: [name: string, change: () => void, answer: string][] = [
    ["nothing is found", () => (sources[GOV] = NO_GUIDANCE), "I found nothing on this in the"],
    ["every search fails", () => (sources = {}), "I couldn’t reach the sources I search just now"],
    [
      "one finds nothing and the other fails",
      () => (sources = { [GOV]: NO_GUIDANCE }),
      "I found nothing on this, but I couldn’t reach all of the sources",
    ],
  ];
  for (const [name, change, start] of cases) {
    test(`when ${name}`, async () => {
      change();
      const { status, codes, answer, errors } = await ask("justice", "What is a tribunal?");
      expect(status).toBe(200);
      expect(codes).toBe("99aae00ed");
      expect(answer.startsWith(start)).toBe(true);
      expect(answer.endsWith(closing("justice"))).toBe(true);
      expect(errors).toEqual([]);
      expect(received).toEqual([]);
    });
  }

  test("in the news mode too", async () => {
    sources[BBC] = EMPTY_FEED;
    const { answer } = await ask("bbc", FEE_QUESTION);
    expect(answer).toContain("I found nothing on this");
    expect(received).toEqual([]);
  });
});

test.describe("a model failure is an error on the page, with no question in the log", () => {
  const cases: [name: string, change: () => void, texts: string[], log: string][] = [
    ["refuses", () => (reply = { status: 400, pieces: [] }), [], "AI_APICallError, status 400"],
    [
      "breaks off",
      () => (reply = { pieces: ["ANSWER: It will be £180 "], breaksOff: true }),
      ["It will be £180"],
      "The model server closed the connection",
    ],
  ];
  for (const [name, change, texts, line] of cases) {
    test(`when the model ${name}`, async () => {
      change();
      const logged: unknown[] = [];
      console.error = (...args) => logged.push(...args);
      const { results, answer, errors } = await ask("bbc", FEE_QUESTION);
      expect(results).toHaveLength(1);
      expect(answer.trim()).toBe(texts.join(""));
      expect(errors).toEqual([""]);
      const log = inspect(logged, { depth: 10 });
      expect(log).toContain(line);
      expect(log).not.toContain("licence fee");
    });
  }
});

test.describe("what is searched for", () => {
  const CCJ = "I've received a county court judgment letter — what does it mean?";

  test("a question is cut down to what each source can use", async () => {
    const { calls } = await ask("justice", CCJ);
    expect(queries(calls)).toEqual({
      legislation_search: "county court judgment",
      gov_guidance_search: "county court judgment",
    });
    const law = searched.find((url) => url.href.startsWith(LAW));
    expect(law?.searchParams.get("title")).toBe("county court judgment");
  });

  test("a question with only everyday words is searched as it is", async () => {
    const { calls } = await ask("planning", "What can I do?");
    expect(queries(calls).planning_search).toBe("What can I do?");
  });

  test("a follow-up carries the question it follows, to the search and to the model", async () => {
    const news = await ask("bbc", "What is happening with the licence fee?", "What about in Wales?");
    expect(queries(news.calls).bbc_news_search).toBe(
      "What is happening with the licence fee? What about in Wales?"
    );
    expect(received[0].messages[1].content).toContain(
      "\n\nEarlier question: What is happening with the licence fee?\nQuestion: What about in Wales?"
    );

    const justice = await ask("justice", CCJ, "How long do I have to pay it?", "And in Wales?");
    expect(queries(justice.calls)).toEqual({
      legislation_search: "county court Wales",
      gov_guidance_search: "county court judgment pay Wales",
    });
  });

  test("a long run of follow-ups keeps its topic", async () => {
    const { calls } = await ask(
      "justice",
      "Can my landlord evict me?",
      "How long does it take?",
      "What about in Wales?",
      "And if they refuse?",
      "How much does it cost?"
    );
    expect(queries(calls).gov_guidance_search).toBe("landlord evict refuse cost");
  });

  const HOUSING = "What does section 21 of the Housing Act 1988 say?";
  const REPAIRS = "What repairs does section 11 of the Landlord and Tenant Act 1985 cover?";
  const laws: [query: string, ...questions: string[]][] = [
    ["Housing Act 1988 section 21", HOUSING],
    ["housing act 1988 section 21", "what does section 21 of the housing act 1988 say"],
    ["Landlord and Tenant Act 1985 section 11 repairs cover", REPAIRS],
    ["Housing Act 1988 s.13 landlord increase rent", "Can my landlord put up the rent under the Housing Act, 1988 (s.13)?"],
    ["claim unfair dismissal Northern", "Can I claim unfair dismissal in Northern Ireland?"],
    ["soldiers flexible working", "Can soldiers ask for flexible working?"],
    ["Dangerous Dogs Act 1991 dog destruction", "Can my dog be put down under the Dangerous Dogs Act 1991?"],
    ["Equality Act 2010 company refuse employ", "Can a company refuse to hire me because I'm gay under the Equality Act 2010?"],
    [
      "Offences against the Person Act 1861 section 47",
      "What is section 47 of the Offences against the Person Act 1861?",
    ],
    [
      "Late Payment of Commercial Debts (Interest) Act 1998 set rate",
      "Does the Late Payment of Commercial Debts (Interest) Act 1998 set a rate?",
    ],
    ["Equality Act 2010 pregnancy", "What does the Equality Act say about pregnancy?"],
    // Follow-ups
    ["Housing Act 1988 section 8", HOUSING, "and section 8?"],
    ["Housing Act 1988 section 8", HOUSING, "What does section 8 say?"],
    ["Housing Act 1988 section 21 notice", HOUSING, "How much notice does it give?"],
    ["Housing Act 1988 section 21 Wales", HOUSING, "What about in Wales?"],
    ["Housing Act 1988 rent increases", HOUSING, "What about rent increases?"],
    ["Housing Act 1988 cover lodgers", HOUSING, "And does the Housing Act cover lodgers?"],
    ["Housing Act 1988 cover lodgers council", HOUSING, "Does the Housing Act cover lodgers in council flats?"],
    ["Equality Act 2010 section 20", HOUSING, "What about section 20 of the Equality Act 2010?"],
    [
      "Equality Act 2010 section 20",
      HOUSING,
      "And section 19 of the Equality Act 2010?",
      "How long does it take?",
      "and section 20?",
    ],
    // A section goes only with the law it is said to be in
    ["Housing Act 1988 section 21 end", "Does the Renters' Rights Act 2025 end section 21 of the Housing Act 1988?"],
    ["Housing Act 1988 section 21 abolished evictions", "Has the Renters' Rights Act 2025 abolished section 21 evictions?"],
    ["Housing Act 1988 section 21 abolished", "Has the Renters' Rights Act 2025 abolished section 21?"],
    ["Housing Act 1988 section 21 evictions banned", "Since the Renters' Rights Act 2025, are section 21 evictions banned?"],
    ["Housing Act 1988 section 21 evictions banned", "Since the Renters' Rights Act 2025, section 21 evictions are banned?"],
    ["Housing Act 1988 section 21 evictions banned", "Under the Renters' Rights Act 2025 section 21 evictions are banned?"],
    ["Housing Act 1988 section 21 banned", "Under the Renters’ Rights Act 2025 section 21 is banned?"],
    ["Housing Act 1988 section 21 notices", "What happens to section 21 notices under the Renters' Rights Act 2025?"],
    ["Housing Act 1988 section 21", "What happens to section 21 under the Renters' Rights Act 2025?"],
    ["Renters' Rights Act 2025 section 21", "What does section 21 of the Renters' Rights Act 2025 say?"],
    ["Renters' Rights Act 2025", "What does the Renters' Rights Act 2025 say about section 13?"],
    [
      "Housing Act 1988 section 8 landlord disabled tenant",
      "Under the Equality Act 2010, can a landlord use section 8 of the Housing Act 1988 against a disabled tenant?",
    ],
    [
      "Landlord and Tenant Act 1985 section 11 cover repairs",
      "Does the Housing Act 1988 or section 11 of the Landlord and Tenant Act 1985 cover repairs?",
    ],
    ["Housing Act 1988 s.21", "What does the Housing Act 1988, s.21, say after the Renters' Rights Act 2025?"],
    ["Housing Act 1988 s.21", "What is s.21 Housing Act 1988?"],
    ["Housing Act 1988 section 21 notice", "What is a Housing Act 1988 section 21 notice?"],
    ["Equality Act 2010 section 20", "Under the Equality Act 2010, what does section 20 say?"],
    ["Housing Act 1988 section 8 abolished", "Has the Renters' Rights Act 2025 abolished section 21?", "And section 8?"],
    [
      "Housing Act 1988 section 21 evictions allowed",
      "What does the Renters' Rights Act 2025 change for tenants?",
      "Are section 21 evictions allowed?",
    ],
    ["Housing Act 1988 section 8 notices", HOUSING, "What about section 8 notices?"],
    ["Housing Act 1988 section 21 notice valid", "Is a section 21 notice under the Housing Act 1988 valid?"],
    ["Housing Act 1988 section 21", "What does the Housing Act 1988 say about section 21?"],
    ["Housing Act 1988 section 21", "Housing Act 1988: section 21"],
    ["Equality Act 2010 section 20", "What does the Equality Act 2010 say about section 20?"],
    ["Equality Act 2010", "What does the Equality Act 2010 say about section 21?"],
    ["Landlord and Tenant Act 1987 notice valid", "Is a section 21 notice under the Landlord and Tenant Act 1987 valid?"],
    // The year is left out, or said first
    ["Housing Act 1988 section 21", "What does section 21 of the Housing Act say?"],
    ["Housing Act 1988 section 21", "what does section 21 of the housing act say"],
    ["Housing Act 1988 section 21", "section 21 of the 1988 Housing Act"],
    ["housing act 1996 section 21", "section 21 of the 1996 housing act"],
    ["Housing Act 1988 section 21 end", "Does the Renters' Rights Act 2025 end section 21 of the Housing Act?"],
    ["Housing Act 1988 section 21 abolished", "Has the Renters Rights Act abolished section 21?"],
    ["Equality Act 2010 section 20", "What does section 20 of the Equality Act say?"],
    ["Equality Act 2010 Section 8", "Section 8 of the Equality Act 2010"],
    ["Consumer Rights Act 2015 section 20", "What does section 20 of the Consumer Rights Act say?"],
    ["Equality Act 2006 section 9", "What does section 8 of the Equality Act 2006 say?", "And section 9 of the Equality Act?"],
    ["Housing Act 1996 section 188", "What does section 184 of the Housing Act 1996 say?", "And section 188 of the Housing Act?"],
    // Several laws have the name, and nothing says which
    ["Housing Act section 214 deposits", "What does section 214 of the Housing Act say about deposits?"],
    ["Employment Rights Act section 8", "What does section 8 of the Employment Rights Act say?"],
    ["Social Housing Act section 21", "What does section 21 of the Social Housing Act say?"],
    ["Data Protection Act old", "What did section 7 of the old Data Protection Act say?"],
    // The few sections that are known by the law's name alone
    ["Employment Rights Act 1996 section 94", "What does section 94 of the Employment Rights Act say?"],
    ["Employment Rights Act 1996 section 98", "what does section 98 of the employment rights act say"],
    ["Employment Rights Act 1996 section 111", "Employment Rights Act section 111"],
    ["Employment Rights Act 1996 s.98(4)", "Employment Rights Act, s.98(4)"],
    ["Employment Rights Act 1996 section 98", "What does the Employment Rights Act say about section 98?"],
    ["Employment Rights Act 1996 section 98", "Under the Employment Rights Act, what does section 98 say?"],
    ["Employment Rights Act 1996 section 98 dismissed 2025 apply", "I was dismissed in 2025. Does section 98 of the Employment Rights Act apply?"],
    ["Children Act 1989 section 8", "What does section 8 of the Children Act say?"],
    ["Children Act 1989 section 17", "What does section 17 of the Children Act say?"],
    ["Children Act 1989 section 20", "What does section 20 of the Children Act say?"],
    ["Children Act 1989 section 31", "what is section 31 of the children act"],
    ["Children Act 1989 section 47", "section 47 Children Act"],
    ["Theft Act 1968 section 1", "What does section 1 of the Theft Act say?"],
    ["Theft Act 1968 section 8", "What does section 8 of the Theft Act say?"],
    ["Theft Act 1968 section 9", "What does section 9 of the Theft Act say?"],
    ["Landlord and Tenant Act 1985 section 11", "What does section 11 of the Landlord and Tenant Act say?"],
    ["Landlord and Tenant Act 1985 section 20", "What does section 20 of the Landlord & Tenant Act say?"],
    // Any other number still says nothing of the year
    ["Employment Rights Act section 23", "What does section 23 of the Employment Rights Act say?"],
    ["Employment Rights Act section 98A", "What does section 98A of the Employment Rights Act say?"],
    ["Employment Rights Act article 1", "What does article 1 of the Employment Rights Act say?"],
    ["Employment Rights Act section 1", "What does section 1 of the Employment Rights Act say?"],
    ["Children Act section 11", "what does section 11 of the children act say"],
    ["Theft Act section 3", "What does section 3 of the Theft Act say?"],
    ["Landlord and Tenant Act section 19", "What does section 19 of the Landlord and Tenant Act say?"],
    ["Landlord and Tenant Act section 21", "What does section 21 of the Landlord and Tenant Act say?"],
    // A year always comes first
    ["Employment Rights Act 2025 section 1", "What does section 1 of the Employment Rights Act 2025 say?"],
    ["Employment Rights Act 2025 section 1", "What does section 1 of the Employment Rights Act (2025) say?"],
    ["Employment Rights Act 2025 section 1", "What does section 1 of the 2025 Employment Rights Act say?"],
    ["Children Act 2004 section 17", "What does section 17 of the Children Act 2004 say?"],
    ["Theft Act 1978 section 1", "What does section 1 of the Theft Act 1978 say?"],
    ["Landlord and Tenant Act 1987 section 11", "What does section 11 of the Landlord and Tenant Act 1987 say?"],
    ["Employment Rights Act 2025 section 1 change", "What does the Employment Rights Act 2025 change?", "And section 1 of the Employment Rights Act?"],
    ["Employment Rights Act 2025 section 1 change", "What does the Employment Rights Act 2025 change?", "And section 1?"],
    ["Children Act 2004 section 17", "What does the Children Act 2004 say?", "What is the small claims court?", "What does section 17 of the Children Act say?"],
    ["Employment Rights Act 2025 section 1", "What does section 98 of the Employment Rights Act say?", "And section 1 of the 2025 Act?"],
    ["Employment Rights Act 1996 section 23", "What does section 98 of the Employment Rights Act 1996 say?", "And section 23?"],
    ["Employment Rights Act section 98 change", "Does the Employment Rights Act 2025 change section 98 of the Employment Rights Act?"],
    ["Theft Act 1978 section 1", "What does the Theft Act 1978 say?", "And section 1 of the Theft Act?"],
    ["Children Act 1989", "What does section 31 of the Children Act 2004 say?", "What about the 1989 Act?"],
    // In a follow-up, each number is looked at anew
    ["Employment Rights Act 1996 section 111", "What does section 98 of the Employment Rights Act say?", "And section 111?"],
    ["Employment Rights Act 1996 section 98", "What does the Employment Rights Act say?", "And section 98?"],
    ["Employment Rights Act section 23", "What does section 98 of the Employment Rights Act say?", "And section 23?"],
    ["Employment Rights Act 1996 section 94", "What does section 98 of the Employment Rights Act say?", "And section 23?", "And section 94?"],
    ["Landlord and Tenant Act section 25", "What does section 11 of the Landlord and Tenant Act say?", "And section 25?"],
    // The year can also be beside the section
    ["Landlord and Tenant Act 1987 section 11", "Landlord and Tenant Act section 11 (1987)"],
    ["Landlord and Tenant Act 1987 section 11", "What does the Landlord & Tenant Act, section 11, 1987 say?"],
    ["Theft Act 1978 section 1", "What does section 1 (1978) of the Theft Act say?"],
    ["Employment Rights Act 2025 section 98", "Employment Rights Act section 98 2025"],
    ["Employment Rights Act 1996 section 23", "Employment Rights Act section 23 (1996)"],
    // Words after the name that say it is the recent Act
    ["Employment Rights Act section 98 passed year", "What does section 98 of the Employment Rights Act passed last year say?"],
    ["Employment Rights Act section 98 passed", "What does section 98 of the Employment Rights Act that just passed say?"],
    ["Employment Rights Act section 98 year", "What does section 98 of the Employment Rights Act that came in this year say?"],
    ["Employment Rights Act section 98 force", "Is section 98 of the Employment Rights Act in force yet?"],
    ["Employment Rights Act section 98 introduced", "What does the Employment Rights Act, section 98, which was recently introduced, say?"],
    ["Employment Rights Act section 1 end low hours", "Does section 1 of the Employment Rights Act end low hours contracts?"],
    ["Employment Rights Act 1996 section 98 apply dismissed year", "Does section 98 of the Employment Rights Act apply if I was dismissed last year?"],
    // Scotland or Northern Ireland, said before
    ["Landlord and Tenant Act section 11", "I live in Scotland. My landlord won't do repairs.", "What does section 11 of the Landlord and Tenant Act say?"],
    ["Theft Act section 9", "I'm in Northern Ireland and was burgled.", "How do I report it?", "What does section 9 of the Theft Act say?"],
    ["Theft Act section 9", "I live in Scotland. My landlord won't do repairs.", "What does section 8 of the Theft Act say?", "And section 9?"],
    ["Landlord and Tenant Act 1985 section 11", "I live in Scotland. My landlord won't do repairs.", "What does section 11 of the Landlord and Tenant Act 1985 say?"],
    ["Landlord and Tenant Act 1985 section 11", "I moved from Scotland last year.", "My flat in England has a broken boiler.", "What does section 11 of the Landlord and Tenant Act say?"],
    ["Employment Rights Act 1996 section 98", "I live in Scotland. My landlord won't do repairs.", "What does section 98 of the Employment Rights Act say?"],
    // The name with words that point to another Act
    ["Employment Rights Act section 1", "What does section 1 of the new Employment Rights Act say?"],
    ["Employment Rights Act section 1", "Under the new Employment Rights Act, what does section 1 say?"],
    ["Employment Rights Act section 1 zero hours", "What does section 1 of the Employment Rights Act say about zero hours?"],
    ["Employment Rights Act section 1 change", "What did the new Employment Rights Act change?", "And section 1?"],
    ["Employment Rights Act section 1", "What does section 98 of the Employment Rights Act say?", "What does section 1 of the new Employment Rights Act say?"],
    ["Employment Rights Act section 98 apply Northern Ireland", "Does section 98 of the Employment Rights Act apply in Northern Ireland?"],
    ["Children Act section 17 apply Scotland", "Does section 17 of the Children Act apply in Scotland?"],
    ["Employment Rights Act section 98 Northern Ireland", "What does section 98 of the Employment Rights Act say?", "What about in Northern Ireland?"],
    ["Theft Act section 1 services deception", "Is getting services by deception section 1 of the Theft Act?"],
    ["Employment Rights Act section 98", "What does the new Employment Rights Act say about section 98?"],
    // The same numbers, but not of these laws
    ["Theft Act landlord stole evict", "My landlord says I stole under the Theft Act. Can they evict me with section 8?"],
    ["Employment Rights Act contract breach", "Does section 1 of my contract breach the Employment Rights Act?"],
    ["Housing Act 1988 section 11", "What does section 11 of the Landlord and Tenant Act say?", "And section 11 of the Housing Act 1988?"],
    ["Mental Health Act 1983 section 17", "What does section 17 of the Mental Health Act 1983 say, and the Children Act?"],
    ["section 17 children", "Does section 17 make children act differently?"],
    ["section 98", "What does section 98 say?"],
    ["section 47 assault", "Is a section 47 assault serious?"],
    ["Equality Act 2010 section 1", "What does section 98 of the Employment Rights Act say?", "And section 1 of the Equality Act?"],
    ["Equality Act 2010 section 11", "What does section 11 of the Landlord and Tenant Act say?", "What about section 11 of the Equality Act 2010?"],
    ["Highways Act 1980 section 31", "What does section 17 of the Children Act say?", "What does section 31 of the Highways Act 1980 say?"],
    ["Care Act section 47", "What does section 17 of the Children Act say?", "What does section 47 of the Care Act say?"],
    ["Bail Act 1976 section 1", "What does section 1 of the Bail Act 1976 say about the Theft Act?"],
    // Sections 8 and 21 without a law, about renting
    ["Housing Act 1988 section 21 notice valid", "Is a section 21 notice valid?"],
    ["Housing Act 1988 section 8 landlord rent arrears", "Can my landlord use section 8 for rent arrears?"],
    ["Housing Act 1988 section 8 possession order", "What is a section 8 possession order?"],
    ["Housing Act 1988 section 8 landlord possession home", "Can my landlord get section 8 possession of my home?"],
    ["Housing Act 1988 section 8 landlord evict drugs", "Can my landlord evict me under section 8 for drugs?"],
    ["Housing Act 1988 section 21", "Can my landlord evict me?", "What does section 21 say?"],
    ["Housing Act 1988 section 8 notice valid", "Is a section 21 notice valid?", "and section 8?"],
    ["Housing Act 1988 section 21 landlord", REPAIRS, "Can my landlord use section 21?"],
    ["Housing Act 1988 section 21 landlord", "What does the Renters' Rights Act 2025 change for tenants?", "Can my landlord still use section 21?"],
    ["Housing Act 1988 section 21 notices", "What does the Equality Act 2010 say about section 21 notices?"],
    // The same numbers, but not of that Act
    ["Landlord and Tenant Act 1985 section 21", "What does section 20 of the Landlord and Tenant Act 1985 say?", "And section 21?"],
    ["Equality Act 2010 section 21 apply landlords", "What does section 19 of the Equality Act 2010 say?", "Does section 21 apply to landlords?"],
    ["Tenant Fees Act 2019 section 8 ban", "What does the Tenant Fees Act 2019 ban?", "And section 8?"],
    [
      "Landlord and Tenant Act 1985 section 21 service charges",
      "What does the Landlord and Tenant Act 1985 say about service charges?",
      "And section 21?",
    ],
    ["Rent Act 1977 section 8", "What does the Rent Act 1977 say?", "What about section 8?"],
    ["Protection from Eviction Act 1977 section 8", "What does the Protection from Eviction Act 1977 say?", "and section 8?"],
    ["Misuse of Drugs Act possession premises", "Section 8 possession of premises Misuse of Drugs Act"],
    ["section 8 possession", "What is a section 8 possession of drugs charge?"],
    ["charged section 8", "Can I be charged under section 8 for letting people smoke cannabis in my flat?"],
    ["Rent Act 1977 possession order valid", "Is a section 8 possession order under the Rent Act 1977 valid?"],
    ["section 11 repairs", "Is a section 21 notice valid?", "What does section 11 say about repairs?"],
    ["Housing Act 1988 notice valid", "Is a section 21 notice valid?", "and section 13?"],
    ["section 8 tenancy", "What does section 8 of my tenancy agreement mean for rent?"],
    ["section 8 order", "Is a section 8 order needed for my child?"],
    ["police section 8", "Can police use section 8 of PACE to search my rented flat?"],
    ["8 stop landlord", "Can article 8 stop my landlord evicting me?"],
    // Numbers with a point, and articles
    ["Civil Procedure Rules 1998 rule 3.4", "What does rule 3.4 of the Civil Procedure Rules 1998 say?"],
    ["Civil Procedure Rules 1998 rule 3.5", "What does rule 3.4 of the Civil Procedure Rules 1998 say?", "And rule 3.5?"],
    ["Human Rights Act 1998 article 8", "What does article 8 of the Human Rights Act say?"],
    ["Human Rights Act 1998 article 3 torture", "What does article 3 of the Human Rights Act say about torture?"],
    ["Human Rights Act 1998 article 2 right life", "What is article 2 right to life in the Human Rights Act?"],
    ["Human Rights Act 1998 Article 3 prohibition torture", "What does Article 3 (prohibition of torture) of the Human Rights Act say?"],
    ["Human Rights Act 1998 article 2 education", "What does the Human Rights Act say in article 2 about education?"],
    ["Human Rights Act 1998 UK GDPR right", "What does article 6 of the UK GDPR say about the right to privacy under the Human Rights Act?"],
    // The protocol, part or schedule is a part of an article's number
    ["Human Rights Act 1998 article 3 of Protocol 1", "What does article 3 of the First Protocol to the Human Rights Act say?"],
    ["Human Rights Act 1998 Article 1 of Protocol 1", "What is Article 1, Protocol 1 of the Human Rights Act?"],
    ["Human Rights Act 1998 article 1 of Protocol 1", "What is A1P1 of the Human Rights Act 1998?"],
    ["Human Rights Act 1998 article 2 of Protocol 1", "Under the First Protocol to the Human Rights Act, what does article 2 say?"],
    ["Human Rights Act 1998 article 2 of Protocol 1 school breach child", "Does my school breach my child's rights under article 2 of protocol 1 of the Human Rights Act?"],
    ["Human Rights Act 1998 article 3 of Part 2 of Schedule 1", "What does article 3 of Part II of Schedule 1 to the Human Rights Act say?"],
    ["Human Rights Act 1998 article 2 hospital safety protocol breach", "Does the hospital's safety protocol breach article 2 of the Human Rights Act?"],
    ["Human Rights Act 1998 article 2 of Protocol 1", "What does article 3 of the First Protocol to the Human Rights Act say?", "And article 2?"],
    ["Human Rights Act 1998 article 2 of Protocol 1", "What does article 2 of the Human Rights Act say?", "And in the First Protocol?"],
    ["Human Rights Act 1998 article 1 of Protocol 13", "What does article 1 of the First Protocol to the Human Rights Act say?", "And article 1 of the thirteenth protocol?"],
    ["Human Rights Act 1998 article 3 torture", "What does article 3 of the First Protocol to the Human Rights Act say?", "What does article 3 say about torture?"],
    // but not one of another law, or of nothing named
    ["Human Rights Act 1998 article 8 apply evicted ground", "Does article 8 of the Human Rights Act apply if I am evicted under ground 8 of Schedule 2 to the Housing Act 1988?"],
    ["Human Rights Act 1998 article 8 homeless", "Does article 8 of the Human Rights Act help if I am homeless under Part 7 of the Housing Act 1996?"],
    ["Human Rights Act 1998 article 6 apply", "Under Part 3 of the Children Act 1989, does article 6 of the Human Rights Act apply?"],
    ["Human Rights Act 1998 article 6 apply offers", "Does article 6 of the Human Rights Act apply to Part 36 offers?"],
    ["Human Rights Act 1998 article 5 detention", "Is detention under Part 2 of the Mental Health Act 1983 against article 5 of the Human Rights Act?"],
    ["Human Rights Act 1998 article 2 differ", "How does article 2 of the Human Rights Act differ from article 3 of the First Protocol?"],
    // The word that tells which article 2 or 3 is meant can come late
    ["Human Rights Act 1998 article 2 son school respect right education", "Does my son's school have to respect his right to education under article 2 of the Human Rights Act?"],
    ["Human Rights Act 1998 article 3 prisoners stopped voting elections", "Can prisoners be stopped from voting in elections under article 3 of the Human Rights Act?"],
    ["Human Rights Act 1998 section 6", "What does article 3 of the First Protocol to the Human Rights Act say?", "What about section 6?"],
    // A schedule by its number, or a part of one
    ["Town and Country Planning Act 1990 Schedule 1", "What does Schedule 1 to the Town and Country Planning Act 1990 say?"],
    ["Housing Act 1988 Schedule 2 ground 8", "What is ground 8 of Schedule 2 to the Housing Act 1988?"],
    ["Equality Act 2010 Schedule 1 paragraph 2", "What does paragraph 2 of Schedule 1 to the Equality Act say?"],
    ["Data Protection Act 2018 Schedule 2 Part 1 paragraph 3", "What does Schedule 2, Part 1, paragraph 3 of the Data Protection Act 2018 say?"],
    ["Equality Act 2010 Schedule 9 allow employer", "Under the Equality Act 2010, what does schedule 9 allow an employer to do?"],
    ["Housing Act 1988 Schedule 2 ground 10", "What is ground 8 of Schedule 2 to the Housing Act 1988?", "What about ground 10?"],
    ["Rent Act 1977 Schedule 15 Case 1", "What does Case 1 of Schedule 15 to the Rent Act 1977 say?"],
    ["Rent Act 1977 Schedule 15 Case 11", "What does Case XI of Schedule 15 to the Rent Act 1977 say?"],
    ["Rent Act 1977 Schedule 15 Case 2", "What does Case 1 of Schedule 15 to the Rent Act 1977 say?", "And case 2?"],
    ["Value Added Tax Act 1994 Schedule 9 paragraph 2 Group 6", "What is item 2 of group 6 of Schedule 9 to the Value Added Tax Act 1994?"],
    ["Equality Act 2010 Schedule 1 paragraph 5", "What does paragraph 2 of Schedule 1 to the Equality Act say?", "And paragraph 5?"],
    ["Equality Act 2010 Schedule 9", "What does Schedule 1 to the Equality Act say?", "And Schedule 9?"],
    ["Equality Act 2010 section 20", "What does Schedule 1 to the Equality Act say?", "And section 20?"],
    ["Housing Act Schedule 1", "What does Schedule 1 to the Housing Act say?"],
    ["schedule 1 offence", "What is a schedule 1 offence?"],
    ["Housing Act 1988 landlord 2 viewings", "Can my landlord schedule 2 viewings under the Housing Act 1988?"],
    // Everyday words, in the law's own
    ["Employment Rights Act 1996 dismissed pregnant", "Can I be sacked for being pregnant under the Employment Rights Act 1996?"],
    ["Protection from Eviction Act 1977 landlord evict", "Can my landlord change the locks under the Protection from Eviction Act 1977?"],
    ["Police and Criminal Evidence Act 1984 period detain", "How long can the police hold me under the Police and Criminal Evidence Act 1984?"],
    ["Consumer Rights Act 2015 buy faulty", "What can I do if I buy faulty goods?"],
    ["Employment Rights Act 1996 claim unfair dismissal", "Can I claim unfair dismissal?"],
    // Not follow-ups
    ["section 106 agreement", HOUSING, "What is a section 106 agreement?"],
    ["small claims court", HOUSING, "What is the small claims court and how do I use it?"],
    // No law
    ["section 21", "What does section 21 say?"],
  ];
  for (const [query, ...asked] of laws) {
    test(`"${asked.join('" then "')}" searches the law for "${query}"`, async () => {
      const { calls } = await ask("justice", ...asked);
      expect(queries(calls).legislation_search).toBe(query);
    });
  }

  const PLANNING_ACT = "Town and Country Planning Act 1990";
  const BUILDING_ORDER = "Town and Country Planning (General Permitted Development) (England) Order 2015";
  const planningLaws: [query: string, ...questions: string[]][] = [
    [`${PLANNING_ACT} section 171B`, "What does section 171B of the Town and Country Planning Act 1990 say?"],
    [`${PLANNING_ACT} section 171B`, "What does section 171B of the Town and Country Planning Act say?"],
    [`${PLANNING_ACT} section 171B`, "What does section 171B of the TCPA say?"],
    [`${PLANNING_ACT} s106`, "What does TCPA 1990 s106 say?"],
    [`${PLANNING_ACT} section 106 agreement`, "What is a section 106 agreement?"],
    [`${PLANNING_ACT} section 106`, "What is section 106?"],
    [`${PLANNING_ACT} section 215 neighbour notice garden`, "My neighbour got a section 215 notice about their garden. What does that mean?"],
    [`${PLANNING_ACT} section 73 application refused`, "Can a section 73 application be refused?"],
    [`${PLANNING_ACT} section 106 replace agreements`, "Does the Planning Act 2008 replace section 106 agreements?"],
    ["Localism Act 2011 neighbourhood plans", "What does the Localism Act 2011 say about neighbourhood plans?"],
    ["Highways Act 1980 section 106", "What does section 106 of the Highways Act 1980 say?"],
    [`${BUILDING_ORDER} Schedule 2 Part 1 Class B lofts`, "What does Class B of Part 1 of Schedule 2 to the General Permitted Development Order 2015 say about lofts?"],
    [`${BUILDING_ORDER} Schedule 2 Part 1 Class A`, "What does GPDO 2015 Sch 2 Pt 1 Class A say?"],
    // Acts whose year legislation.gov.uk is asked for
    ["Party Wall Act apply extension", "Does the Party Wall Act apply to my extension?"],
    ["Party Wall Act apply extension", "does the party wall act apply to my extension?"],
    ["Highways Act section 106", "What does section 106 of the highways act say?"],
    ["Party Wall Act section 6 apply loft", "Does the Party Wall Act apply to my loft?", "What about section 6?"],
    // Follow-ups
    [`${BUILDING_ORDER} Schedule 2 Part 1 Class B`, "What does Schedule 2 Part 1 Class A of the General Permitted Development Order 2015 say?", "And Class B?"],
    [`${BUILDING_ORDER} Schedule 2 Part 1 paragraph B.2`, "What does Schedule 2 Part 1 paragraph B.1 of the General Permitted Development Order 2015 say?", "And paragraph B.2?"],
    [`${BUILDING_ORDER} Schedule 2 Part 2`, "What does Schedule 2 Part 1 of the General Permitted Development Order 2015 say?", "What about Pt 2?"],
    [`${PLANNING_ACT} section 106`, "What does section 171B of the Town and Country Planning Act 1990 say?", "And section 106?"],
    [`${PLANNING_ACT} section 73 agreement`, "What is a section 106 agreement?", "And section 73?"],
    [`${PLANNING_ACT} section 106 agreement`, "What is a section 106 agreement?", "How long does it last?"],
    ["Highways Act 1980 section 78", "What does section 38 of the Highways Act 1980 say?", "And section 78?"],
    [`${PLANNING_ACT} section 106 agreement`, "What does the Highways Act 1980 say?", "What is a section 106 agreement?"],
    // Scotland has an Act of its own
    ["Town and Country Planning Act section 75", "I live in Scotland.", "What does section 75 of the Town and Country Planning Act say?"],
    [`${PLANNING_ACT} section 75`, "I live in Scotland.", "What does section 75 of the Town and Country Planning Act 1990 say?"],
  ];
  for (const [query, ...asked] of planningLaws) {
    test(`in planning, "${asked.join('" then "')}" searches the law for "${query}"`, async () => {
      const { calls } = await ask("planning", ...asked);
      expect(calls.map((c) => c.toolName)).toEqual(["legislation_search", "planning_search", "gov_guidance_search"]);
      expect(queries(calls).legislation_search).toBe(query);
    });
  }

  for (const asked of [
    ...modes.planning.suggestedPrompts.filter((prompt) => !prompt.includes("section 106")).map((prompt) => [prompt]),
    ["Can I claim unfair dismissal?"],
    ["What is an article 4 direction?"],
    ["What is a section 278 agreement?"],
    ["What does section 106 of my lease mean?"],
    ["Is a section 21 notice valid?"],
    ["What is a section 106 agreement?", "And in Scotland?"],
    ["What is a section 106 agreement?", "Do I need planning permission for a garden shed?"],
  ]) {
    test(`in planning, "${asked.join('" then "')}" searches GOV.UK alone`, async () => {
      const { calls } = await ask("planning", ...asked);
      expect(calls.map((c) => c.toolName)).toEqual(["planning_search", "gov_guidance_search"]);
      expect(searched.filter((url) => url.href.startsWith(LAW))).toEqual([]);
    });
  }

  for (const mode of ["justice", "planning"] as const) {
    test(`in the ${mode} mode, an Act named without its year is found, and the model is given it`, async () => {
      const act = (title: string, address: string) => `<entry><title>${title}</title><link href="http://www.legislation.gov.uk${address}"/></entry>`;
      sources = {
        [`${LAW}primary/data.feed`]: `<feed>${act("Building Act 1984", "/ukpga/1984/55/2026-07-01")}${act("Building (Scotland) Act 2003", "/asp/2003/8/2026-01-01")}</feed>`,
        [`${LAW}all/data.feed`]: `<feed>${act("The Building Regulations 2010", "/uksi/2010/2214")}</feed>`,
        [GOV]: GUIDANCE,
      };
      const { results } = await ask(mode, "Is my wall dangerous under the Building Act?");
      const laws = results.flatMap((r) => r.result.results).filter((r) => r.source === "legislation.gov.uk");
      expect(laws.map((r) => r.title)).toEqual(["Building Act 1984"]);
      expect(received[0].messages.at(-1)!.content).toContain("Building Act 1984 (legislation.gov.uk)");

      // The search has no room for all of what was said, but which Act is meant depends on it.
      const elsewhere = await ask(mode, "I live in Scotland.", "Is my wall dangerous under the Building Act?");
      expect(queries(elsewhere.calls).legislation_search).toBe("Building Act wall dangerous");
      expect(JSON.stringify(elsewhere.results)).not.toContain("Building Act 1984");
    });
  }

  test("in planning, GOV.UK is searched for the same words as without the law", async () => {
    const section = await ask("planning", "What is a section 106 agreement?");
    expect(queries(section.calls).planning_search).toBe("section 106 agreement");
    const act = await ask("planning", "What does the Town and Country Planning Act say about trees?");
    expect(queries(act.calls).gov_guidance_search).toBe("Town and Country Planning Act trees");
  });

  test("in planning, GOV.UK stands alone when the law named isn't found", async () => {
    sources[LAW] = `<feed><entry><title>Outer Dowsing Offshore Wind Farm Order 2026</title><link href="${LAW}uksi/2026/138"/></entry></feed>`;
    await ask("planning", "Does the Party Wall Act apply to my extension?");
    expect(received[0].messages[1].content).toMatch(/^Search results:\n\n\[1\] County court judgments \(gov\.uk\)/);
    expect(received[0].messages[1].content).not.toContain("legislation.gov.uk");
  });

  test("a planning section reaches the model with its text and link", async () => {
    const ACT = `${LAW}ukpga/1990/8`;
    sources = {
      [`${ACT}/section/171B/data.xml`]: readFileSync(path.join(__dirname, "fixtures", "legislation-planning-171B.xml"), "utf8"),
      [`${LAW}all/data.feed`]: `<feed><entry><title>${PLANNING_ACT}</title><link href="${ACT}"/></entry></feed>`,
      [GOV]: GUIDANCE,
    };
    reply.pieces = ['QUOTE: [1] "Time limits"\nANSWER: There are time limits [1].'];
    const { answer } = await ask("planning", "What does section 171B of the Town and Country Planning Act 1990 say?");
    expect(received[0].messages[1].content).toContain(`[1] ${PLANNING_ACT} (legislation.gov.uk)\n\n171B. Time limits.`);
    expect(received[0].messages[1].content).toContain("[2] County court judgments (gov.uk)");
    expect(answer).toBe(`There are time limits [[1]](${ACT}).${closing("planning")}`);
  });

  test("a law's name doesn't use up the key words, and goes to GOV.UK too", async () => {
    const { calls } = await ask(
      "justice",
      "Can my landlord evict me for rent arrears and pets under section 8 of the Housing Act 1988?"
    );
    expect(queries(calls)).toEqual({
      legislation_search: "Housing Act 1988 section 8 landlord evict rent",
      gov_guidance_search: "Housing Act 1988 section 8 landlord evict rent arrears pets",
    });
  });

  for (const run of ["Act 1988 ", "Housing Act 1988 ", "Housing/Act 1988 ", "The Housing Act ", "1988 housing act ", "landlord section 21 ", "section 21, ", "Act (", "against the ", "rule 3.4.", "article 1.1", "protocol 1 ", "article 3 of the ", "article 3 right to ", "part 1 of schedule 1 ", "schedule 1 ", "paragraph 1 of ", "paragraph 1, 2, ", "can the landlord schedule ", "Human Rights Act 1998 article 3 right ", "a1p1", "rent will be ", "put up the rent ", "kick me out ", "how long ", "section 1 of the new employment rights act ", "Theft Act section 9 "]) {
    test(`a question of only ${JSON.stringify(run)} doesn't hold up the server`, async () => {
      const question = run.repeat(Math.floor(CHAT_LIMITS.questionChars / run.length));
      const before = Date.now();
      await ask("justice", question, question, question);
      expect(Date.now() - before).toBeLessThan(2_000);
    });
  }

  for (const run of ["TCPA ", "section 106 TCPA ", "section 106 agreement under ", "section 106 of the town ", "general permitted development ", "general permitted development order 2015 ", "GPDO 2015 schedule 2 ", "schedule 2 class a of ", "class a of part 1 of ", "paragraph a.1 ", "schedule 2 paragraph a ", "pt 1 ", "class "]) {
    test(`in planning, a question of only ${JSON.stringify(run)} doesn't hold up the server`, async () => {
      const question = run.repeat(Math.floor(CHAT_LIMITS.questionChars / run.length));
      const before = Date.now();
      await ask("planning", question, question, question);
      expect(Date.now() - before).toBeLessThan(2_000);
    });
  }

  test("GOV.UK is still searched for a section of another law", async () => {
    const { calls } = await ask("justice", "Has the Renters' Rights Act 2025 abolished section 21 evictions?");
    expect(queries(calls).gov_guidance_search).toBe("Renters' Rights Act 2025 section 21 abolished evictions");
    // It has pages about "section 21 notices", which don't name the Act.
    const notice = await ask("justice", "Is a section 21 notice valid?");
    expect(queries(notice.calls).gov_guidance_search).toBe("section 21 notice valid");
  });

  test("titles are searched for the law's name alone, and texts for the key words too", async () => {
    await ask("justice", "Can my landlord raise the rent under the Housing Act 1988?");
    const [title, text] = ["title", "text"].map((field) =>
      searched.map((url) => url.searchParams.get(field)).find(Boolean)
    );
    expect(title).toBe("Housing Act 1988");
    expect(text).toBe("Housing Act 1988 landlord increase rent");
  });

  test("the model sees the question that named the law", async () => {
    sources[LAW] = NO_LAWS;
    await ask("justice", HOUSING, "And the Equality Act 2010?", "And in practice?", "and section 20?");
    expect(received[0].messages[1].content).toContain(
      `Earlier question: ${HOUSING}\nEarlier question: And the Equality Act 2010?\n` +
        "Earlier question: And in practice?\nQuestion: and section 20?"
    );
  });

  const questions: [mode: ModeId, question: string, isFollowUp: boolean][] = [
    ["bbc", "When?", true],
    ["bbc", "Is that true?", true],
    ["bbc", "What is the deadline?", true],
    ["bbc", "How close was the vote?", true],
    ["justice", "How do I appeal?", true],
    ["justice", "How long do I have to pay it before it stays on my credit record?", true],
    ["bbc", "What are today's headlines?", false],
    ["bbc", "What happened in Westminster politics this week?", false],
    ["bbc", "Tell me about Ukraine", false],
    ...Object.values(modes).flatMap((mode) =>
      mode.suggestedPrompts.map((prompt): [ModeId, string, boolean] => [mode.id, prompt, false])
    ),
  ];
  for (const [mode, question, isFollowUp] of questions) {
    test(`in ${mode}, "${question}" is ${isFollowUp ? "a follow-up" : "searched by itself"}`, async () => {
      const { calls } = await ask(mode, "Will fishing quotas change?", question);
      const searchedFor = calls.map((c) => c.args.query).join(" ");
      expect(searchedFor.includes("fishing quotas")).toBe(isFollowUp);
    });
  }
});

test.describe("what the visitor sees", () => {
  const FEE = "[[1]](https://www.bbc.co.uk/news/fee_%282027%29)";
  const NO_ANSWER = "I found pages on this, but could not put an answer together from them.";
  const replies: [name: string, reply: string, shown: string][] = [
    ["the usual reply", 'QUOTE: [1] "It is £180"\nANSWER: It is £180 [1].', `It is £180 ${FEE}.`],
    ["both parts on one line", 'QUOTE: [1] "£180" ANSWER: It is £180 [1].', `It is £180 ${FEE}.`],
    ["bold labels", "**QUOTE:** NONE\n\n**ANSWER:** Nothing on that.", "Nothing on that."],
    ["other capitals", "Quote: NONE\nAnswer: Nothing on that.", "Nothing on that."],
    ["no labels", "It is £180 [1].", `It is £180 ${FEE}.`],
    ["no answer label", "QUOTE: NONE\n\nThe sources don't say.", "The sources don't say."],
    ["two quotes and no answer label", 'QUOTE: [1] "a"\n[1] "b"\nIt is £180.', "It is £180."],
    ["the quote last", 'ANSWER: It is £180.\n\nQUOTE: [1] "£180"', "It is £180."],
    ["only a quote", 'QUOTE: [1] "£180"', NO_ANSWER],
    ["nothing", "", NO_ANSWER],
    [
      "ordinary uses of the words",
      "ANSWER: Asked for a quote: he said no.\nThe answer: wait and see.",
      "Asked for a quote: he said no.\nThe answer: wait and see.",
    ],
    ["several numbers", "ANSWER: It is £180 [1, 1].", `It is £180 ${FEE} ${FEE}.`],
    ["a number with no result", "ANSWER: It is £180 [7] [0].", "It is £180 [7] [0]."],
    [
      "addresses the model adds to numbers",
      "ANSWER: One [1](https://example.org/a_(b)) two [7](https://example.org).",
      `One ${FEE} two [7].`,
    ],
    ["no colon", 'QUOTE [1] "£180"\nANSWER It is £180.', "It is £180."],
    ["dashes", 'QUOTE - [1] "£180"\nANSWER - It is £180.', "It is £180."],
    ["headings", '### QUOTE\n[1] "£180"\n\n### ANSWER\nIt is £180.', "It is £180."],
    ["plurals", 'QUOTES: [1] "£180"\nANSWERS: It is £180.', "It is £180."],
    ["full-width colons", 'QUOTE：[1] "£180"\nANSWER：It is £180.', "It is £180."],
    ["an opening remark", 'Sure! Quote: [1] "£180" Answer: It is £180.', "It is £180."],
    ["a remark and a quote only", 'Sure! Here is the quote: [1] "£180"', NO_ANSWER],
    ["a label inside the quote", 'QUOTE: [1] "The ANSWER: £180" ANSWER: It is £180.', "It is £180."],
    ["the same in single marks", "QUOTE: [1] 'It's ANSWER: £180' ANSWER: Yes.", "Yes."],
    ["the same with no marks", "QUOTE: [1] The ANSWER: £180\nANSWER: Yes.", "Yes."],
    ["the same on a new line", 'QUOTE: [1] "Fee.\nANSWER: £180"\nANSWER: Yes.', "Yes."],
    ["a label only inside the quote", 'QUOTE: [1] "Fee.\nANSWER: £180"', NO_ANSWER],
    ["a quote with no end", 'QUOTE: [1] "£180\nANSWER: Yes.', "Yes."],
    ["an unmarked quote and no answer label", "QUOTE: [1] It is £180\nof course", NO_ANSWER],
    ["no answer label on the same line", "QUOTE: NONE The sources don't say.", "The sources don't say."],
    ["a heading for a quote at the end", 'ANSWER: **Yes**\n\n### Quote\n[1] "£180"', "**Yes**"],
    ["a quote with no colon at the end", 'ANSWER: Yes. QUOTE [1] "£180"', "Yes."],
    ["a late quote in other capitals", 'ANSWER: Yes. Quote: [1] "£180"', "Yes."],
    ["a late quote that is none", "ANSWER: Yes. Quote: none", "Yes."],
    ["a bold answer", "**ANSWER**: **Yes** it is.", "**Yes** it is."],
    ["a bracket left open at the end", "ANSWER: It is £180 [1", "It is £180 [1"],
  ];
  for (const [name, text, shown] of replies) {
    test(name, async () => {
      // Whole, then cut in every possible place, then a character at a time.
      const cuts = Array.from(text, (_, i) => [text.slice(0, i), text.slice(i)]);
      for (const pieces of [[text], ...cuts, Array.from(text)]) {
        reply = { pieces: pieces.filter(Boolean) };
        const { answer, texts } = await ask("bbc", FEE_QUESTION);
        expect(answer, JSON.stringify(pieces)).toBe(shown + closing("bbc"));
        // A link has to arrive whole, or the page would show its pieces.
        for (const piece of texts) expect(piece).not.toMatch(/\[\[1\](?!\]\(\S+\))/);
      }
    });
  }

  test("a quote from a source that has a label in its own words stays hidden", async () => {
    sources[BBC] = FEED.replace("The licence fee will be", "The licence fee. ANSWER:");
    reply.pieces = ['QUOTE: [1] "It said "ANSWER: £180" today"\nANSWER: It is £180.'];
    expect((await ask("bbc", FEE_QUESTION)).answer).toBe(`It is £180.${closing("bbc")}`);
  });

  for (const run of ["*", " ", "\n", "#", "[1", "quote ", "Answer ", "ANSWER: ", "\nANSWER: ", "(", '"', "[1]("]) {
    test(`a model stuck on ${JSON.stringify(run)} doesn't hold up the server`, async () => {
      const text = run.repeat(12_000 / run.length);
      for (const start of ["", "QUOTE: ", 'QUOTE: [1] "', "ANSWER: ", "ANSWER: [1]("]) {
        reply = { pieces: (start + text).match(/[^]{1,4}/g)! };
        const before = Date.now();
        await ask("bbc", FEE_QUESTION);
        expect(Date.now() - before, start).toBeLessThan(2_000);
      }
    });
  }

  test("the answer arrives as it is written", async () => {
    reply.pieces = ["QUOTE: NONE\nANSWER: One two", " three four", " five six."];
    const { texts } = await ask("bbc", FEE_QUESTION);
    expect(texts.slice(0, 3)).toEqual(["One two", " three four", " five six."]);
  });
});
