import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { modeList, modes } from "../src/lib/modes";
import {
  bbcNewsSearch,
  govGuidanceSearch,
  legislationSearch,
  planningSearch,
} from "../src/lib/tools";

// These call the search functions directly with saved sample answers. Nothing reaches the network.
// The GOV.UK and legislation samples are cut down from real answers seen in December 2026. The BBC
// feeds could not be reached then, so those samples follow the RSS 2.0 shape with made-up stories.

interface Answer {
  query: string;
  results: { title: string; url: string; summary: string; published: string; source: string }[];
  source: string;
  resultCount: number;
  error?: string;
}

const search = (tool: { execute?: unknown }, query: string) =>
  (tool.execute as (args: { query: string }, options: object) => Promise<Answer>)({ query }, {});

const sample = (name: string) => () =>
  new Response(readFileSync(path.join(__dirname, "fixtures", name), "utf8"));
const status = (code: number) => () => new Response("Sorry", { status: code });

const realFetch = globalThis.fetch;
let asked: string[] = [];

/** Answers each request with the first entry whose text is in the address, and with 404 otherwise. */
function answerWith(answers: Record<string, () => Response>) {
  globalThis.fetch = async (input) => {
    const url = String(input);
    asked.push(url);
    const match = Object.keys(answers).find((part) => url.includes(part));
    return match === undefined ? status(404)() : answers[match]();
  };
}

test.beforeEach(() => {
  asked = [];
});
test.afterEach(() => {
  globalThis.fetch = realFetch;
});

const ids = (answer: Answer) => answer.results.map((r) => r.url.split("/").at(-1));

function expectFailure(answer: Answer, message: string) {
  expect(answer.error).toContain(message);
  expect(answer.results).toEqual([]);
  expect(answer.resultCount).toBe(0);
}

function expectNothing(answer: Answer) {
  expect(answer.error).toBeUndefined();
  expect(answer.results).toEqual([]);
  expect(answer.resultCount).toBe(0);
}

test.describe("BBC search", () => {
  const TOP = "/news/rss.xml";

  test("returns only matching stories, best match first, each once", async () => {
    answerWith({
      [TOP]: sample("bbc-top.xml"),
      "/technology/": sample("bbc-technology.xml"),
      "/politics/": sample("bbc-politics.xml"),
    });
    const answer = await search(bbcNewsSearch, "What is the government's AI strategy?");
    expect(ids(answer)).toEqual(["shared", "tech2"]);
    expect(answer.resultCount).toBe(2);
    expect(answer.results[0]).toEqual({
      title: "Ministers set out plan for AI in schools",
      url: "https://www.bbc.co.uk/news/articles/shared",
      summary: "The government says teachers will be trained first.",
      published: "Thu, 24 Dec 2026 09:00:00 GMT",
      source: "BBC News",
    });
  });

  test("reads the top stories and the topic feeds that fit", async () => {
    answerWith({ "": sample("bbc-empty.xml") });
    await search(bbcNewsSearch, "NHS hospital waiting times");
    expect(asked.sort()).toEqual([
      "https://feeds.bbci.co.uk/news/health/rss.xml",
      "https://feeds.bbci.co.uk/news/rss.xml",
    ]);
  });

  test("counts two-letter terms, as whole words", async () => {
    answerWith({ "": sample("bbc-top.xml") });
    expect(ids(await search(bbcNewsSearch, "EU"))).toEqual(["top3"]);
    expect(ids(await search(bbcNewsSearch, "UK fishing"))).toEqual(["top3"]);
    // "ai" is also inside "said", and "us" is a word nobody asked about unless it is in capitals.
    expect(ids(await search(bbcNewsSearch, "AI"))).toEqual(["shared"]);
    expectNothing(await search(bbcNewsSearch, "US"));
  });

  test("gives nothing when no story matches", async () => {
    answerWith({ "": sample("bbc-top.xml") });
    expectNothing(await search(bbcNewsSearch, "volcano eruption Iceland"));
    // Stop words alone, and "BBC" in a story about something else, are not a match.
    expectNothing(await search(bbcNewsSearch, "what is it about"));
    expectNothing(await search(bbcNewsSearch, "What's happening with the BBC licence fee?"));
  });

  test("gives a section's stories when the question only names the section", async () => {
    answerWith({
      [TOP]: sample("bbc-top.xml"),
      "/politics/": sample("bbc-politics.xml"),
      "/uk/": sample("bbc-empty.xml"),
    });
    const answer = await search(bbcNewsSearch, "biggest UK politics stories today");
    expect(ids(answer)).toEqual(["pol1", "pol2"]);
    // A more precise question has to match on its own words.
    expectNothing(await search(bbcNewsSearch, "politics of badgers"));
  });

  test("gives the front page when asked for the headlines", async () => {
    answerWith({ [TOP]: sample("bbc-top.xml") });
    expect(ids(await search(bbcNewsSearch, "today's top headlines"))).toEqual([
      "top1",
      "top2",
      "top3",
      "shared",
    ]);
  });

  test("the suggested questions find their own stories and no unrelated ones", async () => {
    const [licenceFee, aiStrategy, politics, iplayer] = modes.bbc.suggestedPrompts;
    const expected = { [licenceFee]: ["fee"], [aiStrategy]: ["ai"], [iplayer]: ["iplayer"] };

    answerWith({ [TOP]: sample("bbc-unrelated.xml"), "": sample("bbc-topics.xml") });
    for (const [prompt, stories] of Object.entries(expected)) {
      expect(ids(await search(bbcNewsSearch, prompt)), prompt).toEqual(stories);
    }
    answerWith({ "": sample("bbc-unrelated.xml") });
    for (const prompt of Object.keys(expected)) {
      expectNothing(await search(bbcNewsSearch, prompt));
    }
    answerWith({
      "/politics/": sample("bbc-politics.xml"),
      "/uk/": sample("bbc-unrelated.xml"),
      [TOP]: sample("bbc-unrelated.xml"),
    });
    expect(ids(await search(bbcNewsSearch, politics))).toEqual(["pol1", "pol2"]);
  });

  test("one generic word is never a match", async () => {
    answerWith({ "": sample("bbc-unrelated.xml") });
    for (const query of [
      "since",
      "because",
      "government",
      "new strategy",
      "2019",
      "What is the UK plan for badgers?",
      "Has anything changed since 2019 because of the government?",
      "What did the BBC say?",
    ]) {
      expectNothing(await search(bbcNewsSearch, query));
    }
  });

  test("generic words match in pairs when the question has nothing else", async () => {
    answerWith({ "": sample("bbc-topics.xml") });
    expect(ids(await search(bbcNewsSearch, "cost of living"))).toEqual(["living"]);
    expect(ids(await search(bbcNewsSearch, "licence fee"))).toEqual(["fee"]);
  });

  test("ranks a story on the topic above one that shares more generic words", async () => {
    answerWith({ "": sample("bbc-top.xml") });
    expect(ids(await search(bbcNewsSearch, "UK fishing or a bakery award prize"))).toEqual([
      "top1",
      "top3",
    ]);
  });

  test("MPs and GPs are the plurals of MP and GP", async () => {
    answerWith({ "": sample("bbc-topics.xml") });
    for (const query of ["MPs", "mps"]) {
      asked = [];
      expect(ids(await search(bbcNewsSearch, query))).toEqual(["mp"]);
      expect(asked).toContain("https://feeds.bbci.co.uk/news/politics/rss.xml");
    }
    for (const query of ["GPs", "gps"]) {
      asked = [];
      expect(ids(await search(bbcNewsSearch, query))).toEqual(["gp"]);
      expect(asked).toContain("https://feeds.bbci.co.uk/news/health/rss.xml");
    }
    expectNothing(await search(bbcNewsSearch, "GPS"));
  });

  test("Ireland and Northern Ireland are kept apart", async () => {
    answerWith({ "": sample("bbc-topics.xml") });
    expect(ids(await search(bbcNewsSearch, "Ireland"))).toEqual(["dublin"]);
    expect(asked.join()).not.toContain("northern_ireland");

    answerWith({ "/northern_ireland/": sample("bbc-single.xml"), [TOP]: sample("bbc-topics.xml") });
    expect(ids(await search(bbcNewsSearch, "Northern Ireland news"))).toEqual(["health1", "ni"]);
  });

  test("reads a feed with a single story", async () => {
    answerWith({ [TOP]: sample("bbc-empty.xml"), "/health/": sample("bbc-single.xml") });
    expect(ids(await search(bbcNewsSearch, "flu"))).toEqual(["health1"]);
  });

  test("carries on when one feed fails, and says so when all do", async () => {
    answerWith({ [TOP]: status(503), "/health/": sample("bbc-single.xml") });
    expect(ids(await search(bbcNewsSearch, "flu cases"))).toEqual(["health1"]);

    answerWith({ "": status(503) });
    expectFailure(await search(bbcNewsSearch, "flu cases"), "BBC RSS returned 503");
  });

  test("no match is an error when a feed that could have held one was not read", async () => {
    answerWith({ [TOP]: sample("bbc-top.xml"), "/health/": status(503) });
    const answer = await search(bbcNewsSearch, "flu cases");
    expectFailure(answer, "BBC RSS returned 503");
    expectFailure(answer, "a match may have been missed");
  });
});

test.describe("GOV.UK search", () => {
  test("reads titles, links, summaries and dates", async () => {
    answerWith({ "www.gov.uk/api/search.json?q=small%20claims&count=5": sample("govuk.json") });
    const answer = await search(govGuidanceSearch, "small claims");
    expect(answer.resultCount).toBe(2);
    expect(answer.results[0]).toEqual({
      title: "Make a court claim for money",
      url: "https://www.gov.uk/make-court-claim-for-money",
      summary:
        "How to take legal action if someone owes you money (small claims court), how much it costs, what happens next.",
      published: "2024-11-05T11:00:01Z",
      source: "GOV.UK",
    });
  });

  test("gives nothing when nothing matches", async () => {
    answerWith({ "": sample("govuk-empty.json") });
    expectNothing(await search(govGuidanceSearch, "zxqvwkjhq"));
  });

  test("reports a failed request", async () => {
    answerWith({ "": status(500) });
    expectFailure(await search(govGuidanceSearch, "small claims"), "GOV.UK API returned 500");
  });
});

test.describe("legislation search", () => {
  test("puts an Act asked for by name first, then other matches", async () => {
    answerWith({
      "/all/data.feed?title=": sample("legislation-single.xml"),
      "/all/data.feed?text=": sample("legislation-text.xml"),
    });
    const answer = await search(legislationSearch, "Landlord and Tenant Act 1985");
    expect(answer.results.map((r) => r.title)).toEqual([
      "Landlord and Tenant Act 1985",
      "The Secure Tenancies (Right to Repair Scheme) Regulations 1985",
      "Housing Act 1988",
    ]);
    expect(answer.resultCount).toBe(3);
    expect(answer.results[0]).toEqual({
      title: "Landlord and Tenant Act 1985",
      url: "https://www.legislation.gov.uk/ukpga/1985/70/2026-11-06",
      summary: "An Act to consolidate certain provisions of the law of landlord and tenant.",
      published: "1985-10-30T00:00:00Z",
      source: "legislation.gov.uk",
    });
    expect(answer.results[1].summary).toBe("");
  });

  test("gives nothing when nothing matches", async () => {
    answerWith({ "": sample("legislation-empty.xml") });
    expectNothing(await search(legislationSearch, "zxqvwkjhq"));
  });

  test("carries on when one of its two searches fails, and says so when both do", async () => {
    answerWith({ "?title=": status(500), "?text=": sample("legislation-text.xml") });
    expect((await search(legislationSearch, "landlord repairs")).resultCount).toBe(3);

    answerWith({ "": status(500) });
    expectFailure(
      await search(legislationSearch, "landlord repairs"),
      "legislation.gov.uk returned 500"
    );
  });

  test("no match is an error when one of its two searches failed", async () => {
    answerWith({ "?title=": sample("legislation-empty.xml"), "?text=": status(500) });
    expectFailure(await search(legislationSearch, "landlord repairs"), "returned 500");
  });

  test("reads titles marked up in two languages, in English when there is one", async () => {
    answerWith({ "": sample("legislation-bilingual.xml") });
    const answer = await search(legislationSearch, "housing wales");
    expect(answer.results.map((r) => r.title)).toEqual([
      "The Housing (Example) (Wales) Regulations 2022",
      "The Tenancy (Example) (Wales) Order 2022",
      "The Repairs (Example) (Wales) Rules 2022",
      "Rheolau Atgyweirio (Enghraifft) (Cymru) 2022",
    ]);
    expect(answer.results[0].summary).toBe(
      "These Regulations are an example. They cover rented homes."
    );
  });

  test("a web page in place of the feed is a failure, not an empty answer", async () => {
    answerWith({ "": () => new Response("<html><body><p>Search</p></body></html>") });
    expectFailure(await search(legislationSearch, "landlord repairs"), "not a feed");
  });
});

test.describe("planning search", () => {
  const INSPECTORATE = "filter_organisations[]=planning-inspectorate";

  test("reads the Planning Inspectorate's results", async () => {
    answerWith({ [INSPECTORATE]: sample("govuk-planning.json") });
    const answer = await search(planningSearch, "loft conversion");
    expect(asked).toHaveLength(1);
    expect(answer.resultCount).toBe(1);
    expect(answer.results[0]).toEqual({
      title: "Appeal against a householder planning decision",
      url: "https://www.gov.uk/appeal-householder-planning-decision",
      summary:
        "Appeal against a local planning authority decision on a householder planning application - deadlines, how to appeal.",
      published: "2015-09-21T11:15:16Z",
      source: "GOV.UK",
    });
  });

  for (const [when, first] of [
    ["hold nothing", sample("govuk-empty.json")],
    ["fail", status(422)],
  ] as const) {
    test(`searches all of GOV.UK when the Inspectorate's pages ${when}`, async () => {
      answerWith({ [INSPECTORATE]: first, "": sample("govuk.json") });
      expect((await search(planningSearch, "loft conversion")).resultCount).toBe(2);
      expect(asked).toHaveLength(2);
    });
  }

  test("no match is an error when the Inspectorate's pages could not be read", async () => {
    answerWith({ [INSPECTORATE]: status(503), "": sample("govuk-empty.json") });
    expectFailure(await search(planningSearch, "loft conversion"), "Planning search returned 503");
  });

  test("gives nothing when nothing matches", async () => {
    answerWith({ "": sample("govuk-empty.json") });
    expectNothing(await search(planningSearch, "zxqvwkjhq"));
  });

  test("reports a failed request", async () => {
    answerWith({ "": status(500) });
    expectFailure(await search(planningSearch, "loft conversion"), "Planning search returned 500");
  });
});

test("every assistant is told to say when nothing was found", () => {
  for (const mode of modeList) {
    expect(mode.systemPrompt).toContain("tell the visitor plainly that you found nothing");
    expect(mode.systemPrompt).toContain("do not answer from memory");
  }
});
