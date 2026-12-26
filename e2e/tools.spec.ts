import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { CHAT_LIMITS, parseMessages } from "../src/lib/chat-limits";
import { modeList, modes } from "../src/lib/modes";
import {
  bbcNewsSearch,
  clearNewsCache,
  govGuidanceSearch,
  legislationSearch,
  planningLawSearch,
  planningSearch,
} from "../src/lib/tools";

// These call the search functions directly with saved sample answers. Nothing reaches the network.
// The GOV.UK and legislation samples are cut down from real answers seen in December 2026. The BBC
// feeds could not be reached then, so those samples follow the RSS 2.0 shape with made-up stories.
// Of the pages, govuk-page-claim and those named legislation-named-*, -order-*, -partly-repealed, -long-repeal,
// -point-*, -schedule-*, -housing-*, -planning-*, -building-*, -acts, -party-wall-*, -everyday-*, -gone-* and -start-* are cut down from real ones. The others (govuk-page-body, govuk-page-guide, legislation-contents and
// legislation-section) were written by hand in the same shape, with short, partly made-up texts.

interface Answer {
  query: string;
  results: {
    title: string;
    url: string;
    summary: string;
    published: string;
    source: string;
    passage?: string;
    noPassage?: string;
  }[];
  source: string;
  resultCount: number;
  error?: string;
  note?: string;
}

const search = (tool: { execute?: unknown }, query: string, options = {}) =>
  (tool.execute as (args: { query: string }, options: object) => Promise<Answer>)({ query }, options);

const sample = (name: string) => () =>
  new Response(readFileSync(path.join(__dirname, "fixtures", name), "utf8"));
const status = (code: number) => () => new Response("Sorry", { status: code });

/** The searches made, without the pages opened for their passages. */
const searches = () => asked.filter((url) => /search\.json|data\.feed/.test(url));

const realFetch = globalThis.fetch;
let asked: string[] = [];

/** Answers each request with the first entry whose text is in the address, and with 404 otherwise. */
function answerWith(answers: Record<string, () => Response>) {
  clearNewsCache();
  globalThis.fetch = async (input) => {
    const url = String(input);
    asked.push(url);
    const match = Object.keys(answers).find((part) => url.includes(part));
    return match === undefined ? status(404)() : answers[match]();
  };
}

test.beforeEach(() => {
  asked = [];
  clearNewsCache();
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

  test("reads every feed for a topic, and only the section's own when one is named", async () => {
    answerWith({ "": sample("bbc-empty.xml") });
    await search(bbcNewsSearch, "NHS hospital waiting times");
    expect(asked).toHaveLength(14);
    expect(new Set(asked).size).toBe(14);

    asked = [];
    answerWith({ "": sample("bbc-empty.xml") });
    await search(bbcNewsSearch, "health news");
    expect(asked.sort()).toEqual([
      "https://feeds.bbci.co.uk/news/health/rss.xml",
      "https://feeds.bbci.co.uk/news/rss.xml",
    ]);
  });

  test("does not read a feed again straight away, unless it failed", async () => {
    answerWith({ "/health/": status(503), "": sample("bbc-top.xml") });
    await Promise.all([search(bbcNewsSearch, "bakery"), search(bbcNewsSearch, "fishing")]);
    expect(asked).toHaveLength(14);
    asked = [];
    await search(bbcNewsSearch, "bakery");
    expect(asked).toEqual(["https://feeds.bbci.co.uk/news/health/rss.xml"]);
  });

  test("finds a story filed only in a feed the question does not name", async () => {
    answerWith({ "/entertainment_and_arts/": sample("bbc-single.xml"), "": sample("bbc-top.xml") });
    expect(ids(await search(bbcNewsSearch, "flu"))).toEqual(["health1"]);
  });

  test("a name of several words has to be there whole, except a person's first name", async () => {
    const feed = (...titles: string[]) =>
      `<rss><channel>${titles
        .map((title, i) => `<item><title>${title}</title><link>https://example.org/${i}</link></item>`)
        .join("")}</channel></rss>`;
    answerWith({
      "": () =>
        new Response(
          feed(
            "Murder inquiry in East Sussex",
            "Middle schools to close",
            "Mayor of New York resigns",
            "Archaeologists dig in York",
            "Bloggs denies wrongdoing",
            "Sea wall collapses near Red Lion pub"
          )
        ),
    });
    for (const query of ["Middle East", "middle east news", "Red Sea", "East Ham"]) {
      expectNothing(await search(bbcNewsSearch, query));
    }
    expect(ids(await search(bbcNewsSearch, "What's happening in New York City?"))).toEqual(["2"]);
    expect(ids(await search(bbcNewsSearch, "York"))).toEqual(["3"]);
    expect(ids(await search(bbcNewsSearch, "What did Jo Bloggs do?"))).toEqual(["4"]);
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
    answerWith({ "": sample("bbc-politics.xml") });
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

  test("a question on several topics needs two of them, or one that is rare", async () => {
    answerWith({ "": sample("bbc-top.xml") });
    expect(ids(await search(bbcNewsSearch, "UK fishing or a bakery award prize"))).toEqual(["top1"]);
    expect(ids(await search(bbcNewsSearch, "fishing, badgers and volcanoes"))).toEqual(["top3"]);
  });

  /** Answers every feed with these stories. The number of each is its id. */
  const answerWithStories = (...stories: [title: string, summary?: string][]) => {
    const items = stories.map(
      ([title, summary = ""], i) =>
        `<item><title>${title}</title><description>${summary}</description><link>https://example.org/${i}</link></item>`
    );
    answerWith({ "": () => new Response(`<rss><channel>${items.join("")}</channel></rss>`) });
  };
  const inHospital: [string, string] = [
    "UK renews calls for release of Jimmy Lai following reports he is in hospital",
    "The Hong Kong media tycoon has been in prison for five years.",
  ];

  test("one shared word is not enough when the question has more", async () => {
    answerWithStories(
      inHospital,
      ["Hospital evacuated after fire in basement"],
      ["NHS waiting lists fall for third month in a row"],
      ["Teacher jailed for stealing from charity"],
      ["Food prices rising faster than pay"]
    );
    for (const query of [
      "hospital waiting times",
      "Are hospital waiting times getting any better?",
      "NHS hospital waiting times",
    ]) {
      expect(ids(await search(bbcNewsSearch, query)), query).toEqual(["2"]);
    }
    for (const query of ["hospital food", "teacher pay", "What is happening with teacher waiting lists?"]) {
      expectNothing(await search(bbcNewsSearch, query));
    }

    answerWithStories(inHospital);
    expectNothing(await search(bbcNewsSearch, "hospital waiting times"));
    expectNothing(await search(bbcNewsSearch, "NHS hospital waiting times"));
  });

  test("one word is still enough when it is the whole question, or stands by itself in it", async () => {
    answerWithStories(inHospital, ["Glasgow to host Games"], ["Total eclipse to be visible from Spain"], [
      "Flu cases double in a week",
    ]);
    for (const [query, id] of [
      ["hospital", "0"],
      ["Lai", "0"],
      ["Glasgow", "1"],
      ["glasgow", "1"],
      ["What is happening in Glasgow?", "1"],
      ["How bad is the flu, and is it dangerous?", "3"],
      // No story has "solar", so it says nothing against the one that opens with an eclipse.
      ["solar eclipse", "2"],
    ]) {
      expect(ids(await search(bbcNewsSearch, query)), query).toEqual([id]);
    }
    answerWith({ "": sample("bbc-topics.xml") });
    expect(ids(await search(bbcNewsSearch, "iPlayer"))).toEqual(["iplayer"]);
  });

  test("a price question finds a story that words the price another way, or not at all", async () => {
    answerWithStories(
      ["Mortgage lenders cut deals below 3.5%"],
      ["Interest rate decision due on Thursday", "Food prices and energy costs are being watched."],
      ["Energy bills to rise in January"],
      ["Vet fees to be capped"],
      ["Housing bill returns to the Lords", "Peers want help with rent."],
      ["Rents climb at slowest pace in four years"]
    );
    for (const [query, id] of [
      ["mortgage rates", "0"],
      ["mortgage costs", "0"],
      ["vet fees", "3"],
      ["vet bills", "3"],
      ["vet prices", "3"],
      ["rent prices", "5"],
    ]) {
      expect(ids(await search(bbcNewsSearch, query)), query).toEqual([id]);
    }
    // The story with both words comes first, and the one on bills is found when there is no such story.
    expect(ids(await search(bbcNewsSearch, "energy costs"))[0]).toBe("1");
    answerWithStories(["Energy bills to rise in January"], ["Train fares and other costs frozen"]);
    expect(ids(await search(bbcNewsSearch, "energy costs"))).toEqual(["0"]);
  });

  test("a rate is not always a price, and nor is a bill", async () => {
    answerWithStories(
      ["Knife crime falls in ten police areas"],
      ["Crime bill would let police search homes"],
      ["Interest rates held at 4%"]
    );
    // The bill in the second title doesn't count as a rate, which would leave out the first.
    expect(ids(await search(bbcNewsSearch, "crime rates"))).toEqual(["0", "1"]);
  });

  test("stories that match more of the question come first", async () => {
    answerWithStories(
      ["Prison officer admits smuggling phones"],
      ["Patients wait longer", "The delays are worst at one hospital."],
      ["Hospital waiting times at record high"],
      ["Four new prisons to be built", "Ministers say the 6,500 places are badly needed."]
    );
    expect(ids(await search(bbcNewsSearch, "hospital waiting times"))).toEqual(["2", "1"]);
    expect(ids(await search(bbcNewsSearch, "prison places"))).toEqual(["3", "0"]);
  });

  test("MPs and GPs are the plurals of MP and GP", async () => {
    answerWith({ "": sample("bbc-topics.xml") });
    for (const query of ["MPs", "mps"]) {
      expect(ids(await search(bbcNewsSearch, query))).toEqual(["mp"]);
    }
    for (const query of ["GPs", "gps"]) {
      expect(ids(await search(bbcNewsSearch, query))).toEqual(["gp"]);
    }
    expectNothing(await search(bbcNewsSearch, "GPS"));
  });

  test("Ireland and Northern Ireland are kept apart", async () => {
    answerWith({ "": sample("bbc-topics.xml") });
    expect(ids(await search(bbcNewsSearch, "Ireland"))).toEqual(["dublin"]);

    answerWith({ "/northern_ireland/": sample("bbc-single.xml"), [TOP]: sample("bbc-topics.xml") });
    expect(ids(await search(bbcNewsSearch, "Northern Ireland news"))).toEqual(["health1", "ni"]);
  });

  test("reads a feed with a single story", async () => {
    answerWith({ [TOP]: sample("bbc-empty.xml"), "/health/": sample("bbc-single.xml") });
    expect(ids(await search(bbcNewsSearch, "flu"))).toEqual(["health1"]);
  });

  test("carries on when one feed fails, and says that or that all did", async () => {
    answerWith({ [TOP]: status(503), "": sample("bbc-single.xml") });
    const partial = await search(bbcNewsSearch, "flu cases");
    expect(ids(partial)).toEqual(["health1"]);
    expect(partial.error).toBeUndefined();
    expect(partial.note).toContain("partial");

    answerWith({ "": sample("bbc-single.xml") });
    expect((await search(bbcNewsSearch, "flu cases")).note).toBeUndefined();

    answerWith({ "": status(503) });
    expectFailure(await search(bbcNewsSearch, "flu cases"), "BBC RSS returned 503");
  });

  test("no match is an error when a feed that could have held one was not read", async () => {
    answerWith({ "/health/": status(503), "": sample("bbc-top.xml") });
    const answer = await search(bbcNewsSearch, "flu cases");
    expectFailure(answer, "BBC RSS returned 503");
    expectFailure(answer, "a match may have been missed");
  });

  // Made-up stories, each question with the ones a person would call relevant. If a change to the
  // matching breaks a limit, look at the tuned set only: tuning on the other one spoils it.
  interface Evaluation {
    stories: { id: string; feeds: string[]; title: string; summary: string }[];
    queries: { question: string; short: string; relevant: string[] }[];
  }
  const evaluation = JSON.parse(
    readFileSync(path.join(__dirname, "fixtures", "bbc-evaluation.json"), "utf8")
  ) as Record<"tuned" | "heldOut", Evaluation>;

  for (const set of ["tuned", "heldOut"] as const) {
    for (const form of ["question", "short"] as const) {
      test(`few unrelated and few missed stories: ${set} set, ${form} form`, async () => {
        const { stories, queries } = evaluation[set];
        globalThis.fetch = async (input) => {
          const feed = /news\/(?:(\w+)\/)?rss\.xml$/.exec(String(input))?.[1] ?? "top";
          const items = stories
            .filter((s) => s.feeds.includes(feed))
            .map(
              (s) =>
                `<item><title><![CDATA[${s.title}]]></title><description><![CDATA[${s.summary}]]></description><link>https://example.org/${s.id}</link></item>`
            );
          return new Response(`<rss><channel>${items.join("")}</channel></rss>`);
        };
        let [returned, unrelated, relevant, missed] = [0, 0, 0, 0];
        const wrong: string[] = [];
        for (const query of queries) {
          const got = ids(await search(bbcNewsSearch, query[form])) as string[];
          const extra = got.filter((id) => !query.relevant.includes(id));
          const absent = query.relevant.filter((id) => !got.includes(id));
          returned += got.length;
          unrelated += extra.length;
          relevant += query.relevant.length;
          missed += absent.length;
          if (extra.length + absent.length > 0) {
            wrong.push(`${query[form]}: unrelated [${extra}], missed [${absent}]`);
          }
        }
        const summary = `${unrelated} of ${returned} unrelated, ${missed} of ${relevant} missed\n${wrong.join("\n")}`;
        test.info().annotations.push({ type: "score", description: summary });
        expect(unrelated / returned, summary).toBeLessThan(0.1);
        expect(missed / relevant, summary).toBeLessThan(0.15);
      });
    }
  }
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
      noPassage: "This page could not be read.",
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
      noPassage: "The search gives the name of this law, not what to find in it.",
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

test.describe("an Act named without its year", () => {
  const PARTY_WALL = "/ukpga/1996/40";
  const NO_SECTION = "No part of this page fits the search words.";
  const ACTS = readFileSync(path.join(__dirname, "fixtures", "legislation-acts.xml"), "utf8").match(/<entry>[\s\S]*?<\/entry>/g)!;
  const act = (title: string, address: string) =>
    `<entry><title>${title}</title><link href="http://www.legislation.gov.uk${address}"/></entry>`;
  const lookups = () => asked.filter((url) => url.includes("/primary/"));

  /** Answers the search of titles as the site does: those that hold one of the phrases in quotation marks. */
  function answerFrom(acts: string[], others: Record<string, () => Response> = {}) {
    const plain = (text: string) => ` ${text.toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, " ").trim()} `;
    const lookUp = () => {
      const phrases = new URL(lookups().at(-1)!).searchParams.get("title")!.match(/"[^"]+"/g)!;
      const titled = acts.filter((entry) => {
        const title = plain(/<title>(.*?)<\/title>/.exec(entry)![1]);
        return phrases.some((phrase) => title.includes(plain(phrase)));
      });
      return new Response(`<feed>${titled.join("")}</feed>`);
    };
    answerWith({
      "primary/data.feed": lookUp,
      "all/data.feed": sample("legislation-empty.xml"),
      [`${PARTY_WALL}/contents/data.xml`]: sample("legislation-party-wall-contents.xml"),
      [`${PARTY_WALL}/section/3/data.xml`]: sample("legislation-party-wall-3.xml"),
      ...others,
    });
  }

  for (const [mode, tool] of [["justice", legislationSearch], ["planning", planningLawSearch]] as const) {
    for (const [query, title] of [
      ["Does the Party Wall Act apply to my extension?", "Party Wall etc. Act 1996"],
      ["does the party wall act apply to my extension", "Party Wall etc. Act 1996"],
      ["Party Wall etc. Act extension", "Party Wall etc. Act 1996"],
      ["Localism Act parish councils", "Localism Act 2011"],
      ["Highways Act hedges", "Highways Act 1980"],
      ["the old Localism Act", "Localism Act 2011"],
      ["the council's Highways Act powers", "Highways Act 1980"],
      ["Highways (Miscellaneous Provisions) Act bridges", undefined],
      ["Highways (Amendment) Act scaffolding", "Highways (Amendment) Act 1986"],
      // Several still stand, at least in part.
      ["Commons Act village green", undefined],
      ["Licensing Act pubs", undefined],
      // The words mean one that is repealed, or could.
      ["the old Highways Act on hedges", undefined],
      ["Highways Act from 1959 on hedges", undefined],
      // One of another name says nothing about this one.
      ["Countryside Act footpaths", undefined],
    ] as const) {
      test(`in the ${mode} mode, "${query}" gives ${title ?? "no law by itself"}`, async () => {
        answerFrom(ACTS);
        const answer = await search(tool, query);
        expect(lookups()).toHaveLength(1);
        expect(answer.error).toBeUndefined();
        expect(answer.query).toBe(query);
        expect(answer.results.map((r) => r.title)).toEqual(title ? [title] : []);
      });
    }

    test(`in the ${mode} mode, it has the text of the section asked for, or that fits`, async () => {
      for (const query of ["What does section 3 of the Party Wall Act say?", "What notice do I have to give under the Party Wall Act?"]) {
        answerFrom(ACTS);
        const { results } = await search(tool, query);
        expect(results.map((r) => r.title)).toEqual(["Party Wall etc. Act 1996"]);
        expect(results[0].url).toMatch(/^https:.*\/ukpga\/1996\/40\//);
        expect(results[0].passage).toContain("3. Party structure notices.");
      }
    });

    test(`in the ${mode} mode, no other law takes its place when no section fits`, async () => {
      const OTHER = "/uksi/2026/1";
      answerFrom(ACTS, {
        "all/data.feed": () => new Response(`<feed>${act("The Submarines (Party Wall Act) Order 2026", OTHER)}</feed>`),
        [`${OTHER}/contents/data.xml`]: () =>
          new Response(`<Contents><ContentsItem DocumentURI="http://www.legislation.gov.uk${OTHER}/article/1"><ContentsNumber>1</ContentsNumber><ContentsTitle>Submarines</ContentsTitle></ContentsItem></Contents>`),
      });
      const { results } = await search(tool, "Party Wall Act submarines");
      expect(results.map((r) => [r.title, r.noPassage])).toEqual([["Party Wall etc. Act 1996", NO_SECTION]]);
      expect(asked.filter((url) => url.includes(OTHER))).toEqual([]);
    });
  }

  test("costs one request more, for whole names only", async () => {
    answerFrom(ACTS);
    await search(legislationSearch, "Party Wall Act extension");
    expect(searches()).toHaveLength(3);
    expect(new URL(lookups()[0]).searchParams.get("title")).toBe('"Party Wall act" OR "Party Wall etc act"');
  });

  for (const query of [
    "Highways Act 1980 hedges",
    "Housing Act section 21",
    "Housing Act section 11",
    "Equality Act section 20",
    "Employment Rights Act section 98",
    "Employment Rights Act section 23",
    "Theft Act burglary",
    "Town and Country Planning Act section 75 Scotland",
    "section 21 eviction notice",
    "Can the police act on noise?",
    "How should the council act?",
    "the criminal act of arson",
    "landlord repairs",
  ]) {
    test(`"${query}" isn't looked up`, async () => {
      answerFrom(ACTS);
      await search(legislationSearch, query);
      expect(lookups()).toEqual([]);
    });
  }

  for (const [when, acts, title] of [
    ["the older one is wholly repealed", [act("Example Act 2010", "/ukpga/2010/1/2026-01-01"), act("Example Act 1992 (repealed 1.10.2010)", "/ukpga/1992/1/2010-10-01")], "Example Act 2010"],
    ["the older one was repealed without a date", [act("Example Act 2010", "/ukpga/2010/1/2026-01-01"), act("Example Act 1992(repealed)", "/ukpga/1992/1/2010-10-01")], "Example Act 2010"],
    ["the older one was gone before 1991", [act("Example Act 2010", "/ukpga/2010/1/2026-01-01"), act("Example Act 1970", "/ukpga/1970/1/enacted")], "Example Act 2010"],
    ["it is so new that only its first text is there", [act("Example Act 2026", "/ukpga/2026/1/enacted")], "Example Act 2026"],
    ["a newer one is there too", [act("Example Act 2026", "/ukpga/2026/1/enacted"), act("Example Act 2010", "/ukpga/2010/1/2026-01-01")], undefined],
    ["the older one is yet to be repealed", [act("Example Act 2010", "/ukpga/2010/1/2026-01-01"), act("Example Act 1992 (repealed 1.10.2099)", "/ukpga/1992/1/2026-01-01")], undefined],
    ["part of the older one is repealed", [act("Example Act 2010", "/ukpga/2010/1/2026-01-01"), act("Example Act 1992 (repealed in part)", "/ukpga/1992/1/2026-01-01")], undefined],
    ["there is a local one of that name", [act("Example Act 2010", "/ukpga/2010/1/2026-01-01"), act("Example Act 1970", "/ukla/1970/1/enacted")], undefined],
    ["the only one is repealed", [act("Example Act 1992 (repealed 1.10.2010)", "/ukpga/1992/1/2010-10-01")], "Example Act 1992 (repealed 1.10.2010)"],
    ["only longer names have it", [act("Example Act 2010 (Consequential Provisions) Act 2011", "/ukpga/2011/1/2026-01-01"), act("Fine Example Act 2010", "/ukpga/2010/2/2026-01-01")], undefined],
    ["there are too many to tell", Array.from({ length: 100 }, (_, i) => act(i === 0 ? "Example Act 2010" : `Fine Example Act ${1900 + i}`, `/ukpga/2010/${i + 1}/2026-01-01`)), undefined],
  ] as const) {
    test(`gives ${title ?? "none"} when ${when}`, async () => {
      answerFrom([...acts]);
      const { results } = await search(legislationSearch, "Example Act duties");
      expect(results.map((r) => r.title)).toEqual(title ? [title] : []);
    });
  }

  for (const [questions, query, title] of [
    [["What does the Building Act say about dangerous buildings?"], "Building Act dangerous buildings", "Building Act 1984"],
    [["I live in Scotland.", "What does the Building Act say about dangerous buildings?"], "Building Act dangerous buildings", undefined],
    [["I used to live in Scotland.", "What does the Building Act say in England?"], "Building Act", "Building Act 1984"],
    // Scotland has no other law of this name.
    [["I live in Scotland.", "What does the Party Wall Act say?"], "Party Wall Act", "Party Wall etc. Act 1996"],
    [["What does the Highways Act say?", "And the old one?"], "Highways Act", undefined],
    [["My house was built in 1959.", "What does the Highways Act say?"], "Highways Act", "Highways Act 1980"],
  ] as const) {
    test(`after "${questions.join('" then "')}", gives ${title ?? "none"}`, async () => {
      answerFrom(ACTS);
      const { results } = await search(legislationSearch, query, { isSettled: true, questions });
      expect(results.map((r) => r.title)).toEqual(title ? [title] : []);
    });
  }

  test("a lookup that fails leaves the search as it was, and is only an error when nothing is found", async () => {
    const failing = { "primary/data.feed": status(503) };
    answerWith({ ...failing, "all/data.feed": () => new Response(`<feed>${act("The Example Order 2026", "/uksi/2026/1")}</feed>`) });
    const { results, error } = await search(legislationSearch, "Party Wall Act extension");
    expect(results.map((r) => r.title)).toEqual(["The Example Order 2026"]);
    expect(error).toBeUndefined();

    answerWith({ ...failing, "all/data.feed": sample("legislation-empty.xml") });
    expectFailure(await search(legislationSearch, "Party Wall Act extension"), "legislation.gov.uk returned 503");
  });

  test("the Act is given even when the other searches fail", async () => {
    answerFrom(ACTS, { "all/data.feed": status(503) });
    const { results, error } = await search(legislationSearch, "Party Wall Act section 3");
    expect(results.map((r) => r.title)).toEqual(["Party Wall etc. Act 1996"]);
    expect(error).toBeUndefined();
  });
});

test.describe("the law search of the planning mode", () => {
  const PLANNING = "/ukpga/1990/8";
  const HIGHWAYS = "/ukpga/1980/66";
  const entry = (title: string, address: string) =>
    `<entry><title>${title}</title><link href="http://www.legislation.gov.uk${address}"/></entry>`;
  const section = (number: string, title: string, text: string) => () =>
    new Response(
      `<P1group><Title>${title}</Title><P1><Pnumber>${number}</Pnumber><P1para><Text>${text}</Text></P1para></P1></P1group>`
    );
  const OBLIGATIONS = "106. Planning obligations.\nAny person interested in land may enter into an agreement.";
  const laws = {
    "data.feed": () =>
      new Response(
        `<feed>${entry("Highways Act 1980", HIGHWAYS)}${entry("Town and Country Planning Act 1990", PLANNING)}</feed>`
      ),
    [`${PLANNING}/section/106/data.xml`]: section("106", "Planning obligations.", "Any person interested in land may enter into an agreement."),
    [`${PLANNING}/section/171B/data.xml`]: sample("legislation-planning-171B.xml"),
    [`${PLANNING}/contents/data.xml`]: () =>
      new Response(
        readFileSync(path.join(__dirname, "fixtures", "legislation-planning-contents.xml"), "utf8").replace(
          "<ContentsPart",
          `<ContentsItem DocumentURI="http://www.legislation.gov.uk${PLANNING}/section/106"><ContentsNumber>106</ContentsNumber><ContentsTitle>Planning obligations.</ContentsTitle></ContentsItem>$&`
        )
      ),
    [`${HIGHWAYS}/section/106/data.xml`]: section("106", "Agreement on bridges.", "An agreement on a bridge over a river."),
  };

  for (const query of [
    "section 106 agreement",
    "section 106",
    "s106 planning obligations",
    "TCPA 1990 s106",
    "section 106 of the TCPA",
    "Town and Country Planning Act section 106",
    "Town and Country Planning Act 1990 section 106 agreement",
  ]) {
    test(`"${query}" gives that section of the planning Act, and no other law`, async () => {
      answerWith(laws);
      const { results, resultCount, query: asked } = await search(planningLawSearch, query);
      expect(results.map((r) => r.title)).toEqual(["Town and Country Planning Act 1990"]);
      expect(results[0].url).toBe(`https://www.legislation.gov.uk${PLANNING}`);
      expect(results[0].passage).toBe(OBLIGATIONS);
      expect(resultCount).toBe(1);
      expect(asked).toBe(query);
    });
  }

  for (const query of [
    "section 106 agreement Scotland",
    "section 106 order",
    "section 278 agreement",
    "section 78 notice dangerous building",
    "article 4 direction",
  ]) {
    test(`"${query}" doesn't say which law, so none is searched`, async () => {
      answerWith(laws);
      const { results, note, error } = await search(planningLawSearch, query);
      expect(results).toEqual([]);
      expect(error).toBeUndefined();
      expect(note).toContain("not the law it is in");
      expect(asked).toEqual([]);
    });
  }

  test("a section of a law that is named is that law's", async () => {
    answerWith(laws);
    const { results } = await search(planningLawSearch, "Highways Act 1980 section 106");
    expect(results.map((r) => r.title)).toEqual(["Highways Act 1980"]);
    expect(results[0].passage).toContain("Agreement on bridges");
  });

  test("a law named in small letters is that law too", async () => {
    answerWith(laws);
    const { results } = await search(planningLawSearch, "section 106 of the highways act");
    expect(results.map((r) => r.title)).toEqual(["Highways Act 1980"]);
    expect(results[0].passage).toContain("Agreement on bridges");
  });

  const WIND_FARM = "/uksi/2026/138";
  const feedOf = (...entries: string[]) => () => new Response(`<feed>${entries.join("")}</feed>`);
  for (const [query, name] of [
    ["Party Wall Act apply extension", "no year"],
    ["Fake Gardens Act 2019 sheds", "a year"],
  ]) {
    test(`laws that only share a word with one named with ${name} are left out`, async () => {
      answerWith({ "data.feed": feedOf(entry("Outer Dowsing Offshore Wind Farm Order 2026", WIND_FARM), entry("Highways Act 1980", HIGHWAYS)) });
      expectNothing(await search(planningLawSearch, query));
      // One that can't be read, too, and then a failed search is still an error.
      answerWith({ "data.feed?title": status(503), "data.feed": feedOf(entry("Highways Act 1980", HIGHWAYS)) });
      expectFailure(await search(planningLawSearch, query), "legislation.gov.uk returned 503");
    });
  }

  test("a law with no text for the question is given by itself", async () => {
    answerWith(laws);
    const { results } = await search(planningLawSearch, "Town and Country Planning Act 1990 submarines");
    expect(results.map((r) => [r.title, r.noPassage])).toEqual([
      ["Town and Country Planning Act 1990", "No part of this page fits the search words."],
    ]);
  });

  test("laws of the name asked for are kept with a reason that helps", async () => {
    answerWith({
      "data.feed": feedOf(
        entry("Town and Country Planning (Scotland) Act 1997", "/ukpga/1997/8"),
        entry("Town and Country Planning (Amendment) Act 1985", "/ukpga/1985/52"),
        entry("Town and Country Planning Act 1990", PLANNING)
      ),
    });
    const { results } = await search(planningLawSearch, "Town and Country Planning Act section 75 Scotland");
    expect(results.map((r) => r.title)).toEqual(["Town and Country Planning (Scotland) Act 1997", "Town and Country Planning Act 1990"]);
    expect(results[0].noPassage).toContain("without its year");

    // The site has already taken the place from an earlier message
    const settled = (await planningLawSearch.execute!(
      { query: "Town and Country Planning Act section 75" },
      { isSettled: true } as never
    )) as { results: { title: string }[] };
    expect(settled.results.map((r) => r.title)).toEqual(["Town and Country Planning (Scotland) Act 1997", "Town and Country Planning Act 1990"]);
  });

  test("a law can be named by the end of its name", async () => {
    const ORDER = "/uksi/2015/596";
    answerWith({
      "data.feed": feedOf(entry("Highways Act 1980", HIGHWAYS), entry("The Town and Country Planning (General Permitted Development) (England) Order 2015", ORDER)),
      [`${ORDER}/contents/data.xml`]: status(500),
    });
    const { results } = await search(planningLawSearch, "General Permitted Development Order 2015 lofts");
    expect(results.map((r) => [r.url.split(".uk").at(-1), r.noPassage])).toEqual([[ORDER, "This page could not be read."]]);
  });

  test("without the planning mode, a section 106 agreement isn't tied to an Act", async () => {
    answerWith(laws);
    await search(legislationSearch, "section 106 agreement");
    expect(new URL(searches()[0]).searchParams.get("title")).toBe("agreement");
  });

  test("how long enforcement can take is in the section on time limits under that heading", async () => {
    answerWith(laws);
    const { results } = await search(planningLawSearch, "Town and Country Planning Act period enforcement");
    expect(results[0].passage).toMatch(/^171B\. Time limits\./);
  });

  test("is the one the mode has, under the name the page knows", () => {
    expect(modes.planning.tools.legislation_search).toBe(planningLawSearch);
    expect(modes.justice.tools.legislation_search).toBe(legislationSearch);
    expect(modes.planning.systemPrompt).toContain("legislation_search");
  });
});

test.describe("planning search", () => {
  const INSPECTORATE = "filter_organisations[]=planning-inspectorate";

  test("reads the Planning Inspectorate's results", async () => {
    answerWith({ [INSPECTORATE]: sample("govuk-planning.json") });
    const answer = await search(planningSearch, "loft conversion");
    expect(searches()).toHaveLength(1);
    expect(answer.resultCount).toBe(1);
    expect(answer.results[0]).toEqual({
      title: "Appeal against a householder planning decision",
      url: "https://www.gov.uk/appeal-householder-planning-decision",
      summary:
        "Appeal against a local planning authority decision on a householder planning application - deadlines, how to appeal.",
      published: "2015-09-21T11:15:16Z",
      source: "GOV.UK",
      noPassage: "This page could not be read.",
    });
  });

  for (const [when, first] of [
    ["hold nothing", sample("govuk-empty.json")],
    ["fail", status(422)],
  ] as const) {
    test(`searches all of GOV.UK when the Inspectorate's pages ${when}`, async () => {
      answerWith({ [INSPECTORATE]: first, "": sample("govuk.json") });
      expect((await search(planningSearch, "loft conversion")).resultCount).toBe(2);
      expect(searches()).toHaveLength(2);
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

test.describe("passages", () => {
  const GUIDE = "/api/content/make-court-claim-for-money";
  const OTHER = "/api/content/respond-to-court-claim-for-money";
  const CONTENTS = "/ukpga/1985/70/contents/data.xml";
  const SECTION = "/ukpga/1985/70/section/11/data.xml";
  const govUk = { "search.json": sample("govuk.json") };
  const law = { "data.feed": sample("legislation-single.xml") };
  const redirect = (to: string) => () =>
    new Response(null, { status: 302, headers: { location: to } });
  const never = () => new Promise<Response>(() => {});

  /** Like answerWith, for answers that may never come. */
  function answerSlowly(slow: string, answers: Record<string, () => Response>) {
    answerWith(answers);
    const answer = globalThis.fetch;
    globalThis.fetch = (input, init) => (String(input).includes(slow) ? never() : answer(input, init));
  }

  test("gives the part of a GOV.UK page that fits, with its heading", async () => {
    answerWith({ ...govUk, [GUIDE]: sample("govuk-page-guide.json"), [OTHER]: sample("govuk-page-body.json") });
    const [guide, other] = (await search(govGuidanceSearch, "court claim fees")).results;
    expect(guide.passage).toBe(
      [
        "Fees",
        "You must pay a fee when you make your claim. The fee amount depends on how much you’re claiming.",
        "Claim fees",
        "Claim amount | Fee",
        "Up to £300 | £35",
        "£300.01 to £500 | £50",
      ].join("\n")
    );
    expect(guide.noPassage).toBeUndefined();
    expect(other.passage).toBe(
      "This page is an example.\nDeadline\nYou must respond by the date in the letter about the fees."
    );
  });

  test("starts at the heading that fits when there is much before it", async () => {
    const body = `<p>${"Some words before it. ".repeat(20)}</p><h2>Permit deadline</h2><p>It is 28 days.</p>`;
    answerWith({ ...govUk, "/api/content/": () => Response.json({ title: "", details: { body } }) });
    const { results } = await search(govGuidanceSearch, "permit deadline");
    expect(results[0].passage).toBe("Permit deadline\nIt is 28 days.");
  });

  test("keeps the line that introduces a list with an item from it", async () => {
    answerWith({ ...govUk, [GUIDE]: sample("govuk-page-guide.json") });
    const { results } = await search(govGuidanceSearch, "barrister solicitor");
    expect(results[0].passage).toBe(
      [
        "What happens at the hearing",
        "If there’s a hearing, you can:",
        "- represent yourself",
        "- pay for a barrister or solicitor to represent you",
        "- ask someone to advise you in court - they do not have to be a lawyer",
        "After the hearing",
        "If you do not agree with the decision, you can ask to appeal. You must do this within 21 days & you will need a good reason.",
      ].join("\n")
    );
  });

  test("says so when no part of a page fits", async () => {
    answerWith({ ...govUk, [GUIDE]: sample("govuk-page-guide.json"), [OTHER]: () => new Response("{}") });
    for (const query of ["loft conversion", "loft conversion height hearing"]) {
      const { results } = await search(govGuidanceSearch, query);
      expect(results.map((r) => r.passage)).toEqual([undefined, undefined]);
      expect(results.map((r) => r.noPassage)).toEqual(Array(2).fill("No part of this page fits the search words."));
    }
  });

  test("gives the section of a law whose title fits, without the notes on it", async () => {
    answerWith({ ...law, [CONTENTS]: sample("legislation-contents.xml"), [SECTION]: sample("legislation-section.xml") });
    const expected = [
      "11. Repairing obligations in short leases",
      "(1) In a lease to which this section applies there is implied a covenant by the lessor—",
      "(a) to keep in repair the structure and exterior of the dwelling-house (including drains, gutters and external pipes),",
      "(b) to keep in repair and proper working order the installations for the supply of water, gas and electricity and for sanitation, and",
      "(3) In determining the standard of repair, regard shall be had to the age, character and prospective life of the dwelling-house.",
    ].join("\n");
    for (const query of ["short lease repairs", "Landlord and Tenant Act 1985 section 11"]) {
      asked = [];
      const { results } = await search(legislationSearch, query);
      expect(results[0].passage).toBe(expected);
      expect(asked.slice(-2)).toEqual([
        `https://www.legislation.gov.uk${CONTENTS}`,
        `https://www.legislation.gov.uk${SECTION}`,
      ]);
    }
  });

  test("gives no passage of a law when no title in it fits, or only the law was named", async () => {
    answerWith({ ...law, [CONTENTS]: sample("legislation-contents.xml") });
    const byWords = await search(legislationSearch, "parking permits");
    expect(byWords.results[0].noPassage).toContain("No part of this page fits");
    const byName = await search(legislationSearch, "Landlord and Tenant Act 1985");
    expect(byName.results[0].noPassage).toContain("gives the name of this law");
  });

  test.describe("a section asked for by its number", () => {
    const LAWS = [
      { title: "Landlord and Tenant Act 1985", path: "ukpga/1985/70", section: "Request for summary of relevant costs", text: "The tenant may ask in writing within six months." },
      { title: "Housing Act 1988", path: "ukpga/1988/50", section: "Recovery of possession on expiry of shorthold tenancy", text: "The landlord has given not less than two months’ notice." },
      { title: "Rent Act 1977", path: "ukpga/1977/42", section: "Application to the county court", text: "The county court may decide any question." },
    ];
    const address = (path: string) => `http://www.legislation.gov.uk/${path}`;
    const entries = LAWS.map((l) => `<entry><title>${l.title}</title><link href="${address(l.path)}"/></entry>`);
    const answers = {
      // More than one Rent Act still stands.
      "primary/data.feed": () =>
        new Response(`<feed>${entries.join("")}<entry><title>Rent Act 1965</title><link href="${address("ukpga/1965/75/1991-02-01")}"/></entry></feed>`),
      "data.feed": () => new Response(`<feed>${entries.join("")}</feed>`),
      ...Object.fromEntries(
        LAWS.flatMap(({ path, section, text }) => [
          [
            `${path}/contents/data.xml`,
            () =>
              new Response(
                `<Contents><ContentsItem DocumentURI="${address(path)}/section/21"><ContentsNumber>21</ContentsNumber><ContentsTitle>${section}</ContentsTitle></ContentsItem></Contents>`
              ),
          ],
          [`${path}/section/21/data.xml`, () => new Response(`<Body><P1><Pnumber>21</Pnumber><Text>${text}</Text></P1></Body>`)],
        ])
      ),
    };
    /** The laws a search gives a passage of. */
    const lawsWithPassage = async (query: string) =>
      (await search(legislationSearch, query)).results.filter((r) => r.passage).map((r) => r.title);

    for (const [query, laws] of [
      ["Housing Act 1988 section 21", ["Housing Act 1988"]],
      ["s.21 of the Housing Act 1988", ["Housing Act 1988"]],
      ["Housing Act 1988 section 21 eviction", ["Housing Act 1988"]],
      // Not among the laws found.
      ["housing act 2004 section 21", []],
      // Without a year, these two sections of "the Housing Act" are those of 1988.
      ["Housing Act section 21", ["Housing Act 1988"]],
      ["1988 housing act section 21", ["Housing Act 1988"]],
      // Others could be of any of several, even when the words fit.
      ["Housing Act section 21A", []],
      ["Rent Act section 21 county court", []],
      ["Landlord and Tenant Act section 21 written request", []],
      ["section 21", []],
      // Another kind of provision, which may be in a schedule.
      ["Housing Act 1988 article 21", []],
      ["Housing Act 1988 reg 21", []],
      ["Housing Act 1988 rule 21", []],
      ["article 21 eviction notice", []],
      ["section 21 eviction notice", ["Housing Act 1988"]],
      ["section 21 parking permit", []],
    ] as const) {
      test(query, async () => {
        answerWith(answers);
        expect(await lawsWithPassage(query)).toEqual(laws);
      });
    }

    test("says when it can't tell which year is meant", async () => {
      answerWith(answers);
      const { results } = await search(legislationSearch, "Rent Act section 21 county court");
      expect(results.map((r) => r.noPassage)).toEqual(
        Array(3).fill("The search names a law without its year, and more than one could be meant.")
      );
      // The Acts of that name are only opened to see whether they are repealed.
      expect(asked.filter((url) => url.endsWith("data.xml"))).toEqual(["ukpga/1977/42", "ukpga/1965/75"].map((act) => `https://www.legislation.gov.uk/${act}/data.xml`));
    });

    test("says why the other laws have none, without opening them", async () => {
      answerWith(answers);
      const { results } = await search(legislationSearch, "Housing Act 1988 section 21");
      expect(results[0].passage).toBe(
        "21. Recovery of possession on expiry of shorthold tenancy\nThe landlord has given not less than two months’ notice."
      );
      expect(results[1].noPassage).toBe("The search asks for a section of another law.");
      const opened = asked.filter((url) => url.endsWith("data.xml"));
      expect(opened.map((url) => url.split("/ukpga/")[1]).sort()).toEqual(["1988/50/contents/data.xml", "1988/50/data.xml", "1988/50/section/21/data.xml"]);
    });
  });

  test.describe("real pages", () => {
    const empty = sample("legislation-empty.xml");
    // The site gives a law only when every word asked for is in its title.
    const housingAct = {
      "data.feed?title=Housing%20Act%201988&": sample("legislation-named.xml"),
      "data.feed?title=housing%20act%201988&": sample("legislation-named.xml"),
      "data.feed": empty,
      "/ukpga/1988/50/contents/data.xml": sample("legislation-named-contents.xml"),
      "/ukpga/1988/50/section/21/data.xml": sample("legislation-named-section.xml"),
    };
    const order = {
      "data.feed?title=": sample("legislation-orders.xml"),
      "data.feed": empty,
      "/uksi/1988/2155/contents/data.xml": sample("legislation-order-contents.xml"),
      "/uksi/1988/2155/article/1/made/data.xml": sample("legislation-order-article.xml"),
    };

    for (const query of [
      "Housing Act 1988 section 21",
      "Housing Act, 1988 section 21",
      "Housing Act (1988) section 21",
      "Housing Act of 1988, s.21(1)(b)",
      "section 21 of the Housing Act 1988",
      "What does section 21 of the Housing Act 1988 say?",
      "section 21 eviction Housing Act 1988",
      "housing act 1988 sections 21 and 8",
      "section 21 of the 1988 Housing Act",
      "Housing Act section 21",
    ]) {
      test(`finds the Act first, with its section: ${query}`, async () => {
        answerWith(housingAct);
        const { results } = await search(legislationSearch, query);
        expect(searches().join()).not.toMatch(/section|s\.|21/);
        expect(results.map((r) => r.title.slice(0, 25))).toEqual([
          "Housing Act 1988",
          "Housing (Scotland) Act 19",
          "The Housing Act 1988 (Ass",
        ]);
        // The site still shows the words of this section, which no longer holds for most tenancies.
        expect(results[0].passage).toMatch(
          /^Repealed for at least some cases, and may still apply to others: 21\. Recovery of possession on expiry[^]*not less than two months’ notice/
        );
        expect(results.slice(1).map((r) => r.noPassage)).toEqual(
          Array(2).fill("The search asks for a section of another law.")
        );
      });
    }

    test.describe("a section that is not, or not wholly, in force, or is due to change", () => {
      const realDate = globalThis.Date;
      /** The pages are as they were on 26 December 2026, and say other things once their dates have passed. */
      const itIs = (day: string) => {
        globalThis.Date = class extends realDate {
          constructor(...args: [] | [string | number]) {
            super(...((args.length > 0 ? args : [`${day}T12:00:00Z`]) as [string]));
          }
        } as DateConstructor;
      };
      test.beforeEach(() => itIs("2026-12-26"));
      test.afterEach(() => {
        globalThis.Date = realDate;
      });

      const passageOf = async (law: string, address: string, section: string, page: () => Response) => {
        // Where a section puts others into another law, its title is read from the list of contents.
        const title = /<P1group[^>]*>\s*<Title>(.*?)<\/Title>/.exec(await page().text())![1];
        const item = `<ContentsItem DocumentURI="http://www.legislation.gov.uk/${address}/section/${section}"><ContentsNumber>${section}</ContentsNumber><ContentsTitle>${title}</ContentsTitle></ContentsItem>`;
        answerWith({
          [`/${address}/contents/data.xml`]: () => new Response(`<Contents>${item}</Contents>`),
          "data.feed?title=": () =>
            new Response(`<feed><entry><title>${law}</title><link href="http://www.legislation.gov.uk/${address}"/></entry></feed>`),
          "data.feed": empty,
          [`/${address}/section/${section}/data.xml`]: page,
        });
        return (await search(legislationSearch, `${law} section ${section}`)).results[0].passage;
      };

      const TOBACCO = ["Tobacco and Vapes Act 2026", "ukpga/2026/18", "2"] as const;
      const TOBACCO_PAGE = "legislation-start-none.xml";
      const UNFAIR_DISMISSAL = ["Employment Rights Act 1996", "ukpga/1996/18", "108", "legislation-change-words.xml"] as const;
      for (const [what, law, address, section, page, firstLine] of [
        [
          "with a start date", ...TOBACCO, TOBACCO_PAGE,
          "Not in force yet, due to start on 1 January 2027: 2. Purchase of tobacco etc on behalf of others",
        ],
        [
          "without a start date", "Equality Act 2010", "ukpga/2010/15", "14", "legislation-start-no-date.xml",
          "Not in force yet, with no start date given: 14. Combined discrimination: dual characteristics",
        ],
        [
          "different for its subsections", "Employment Rights Act 2025", "ukpga/2025/36", "25", "legislation-start-parts.xml",
          "Not all in force: (1) to (4) not in force yet, due to start on 1 January 2027; (5) in force only in part or for some cases, with more due to start on 1 January 2027. This page doesn't say which: 25. Right not to be unfairly dismissed: qualifying period and compensation",
        ],
        [
          "put in for some cases only", "Housing Act 1988", "ukpga/1988/50", "4A", "legislation-start-inserted.xml",
          "In force only in part or for some cases. This page doesn't say which: 4A. Assured tenancies to be periodic with rent period not exceeding a month",
        ],
        [
          "started in one country", "Leasehold and Freehold Reform Act 2024", "ukpga/2024/22", "57", "legislation-start-places.xml",
          "Not all in force: (1) and (2) in force only in part or for some cases in England, not shown as in force in Wales, with more due to start in England on 1 April 2027; (3) not in force yet, due to start in England on 1 April 2027. This page doesn't say which: 57. ",
        ],
        [
          "marked as not in force after its start date", "Crime and Policing Act 2026", "ukpga/2026/20", "6", "legislation-start-passed.xml",
          "Marked as not in force yet, but with a start date that has passed (26 October 2026), so it may be in force: 6. ",
        ],
        [
          "in force, with a note that it wasn't at first", "Employment Rights Act 2025", "ukpga/2025/36", "26", "legislation-start-begun.xml",
          "26. Dismissal during pregnancy",
        ],
        [
          "under a heading marked as not in force, with a start for one subsection", "Nationality, Immigration and Asylum Act 2002", "ukpga/2002/41", "40", "legislation-start-above.xml",
          "Not all in force: (2) and (3) not shown as in force yet, with no start date given: 40. Scotland",
        ],
        [
          "with words due to change", ...UNFAIR_DISMISSAL,
          "A change to this section is due on 1 January 2027, by the Employment Rights Act 2025, affecting (1) to (3). The text here doesn't show it yet: 108. Qualifying period of employment.",
        ],
        [
          "due to go", "Employment Rights Act 1996", "ukpga/1996/18", "124", "legislation-change-removed.xml",
          "A change to this section is due on 1 January 2027, by the Employment Rights Act 2025, removing the whole section. The text here doesn't show it yet: 124. Limit of compensatory award etc.",
        ],
        [
          "due to change in one country", "Landlord and Tenant Act 1985", "ukpga/1985/70", "20", "legislation-change-places.xml",
          "A change to this section is due on 1 April 2027 in England, by the Leasehold and Freehold Reform Act 2024, affecting (2). The text here doesn't show it yet: 20. Limitation of service charges: consultation requirements",
        ],
        [
          "changed on a date that has passed", "Armed Forces Act 2006", "ukpga/2006/52", "382", "legislation-change-passed.xml",
          "A change to this section was due on 14 December 2026, by the Armed Forces Act 2026, replacing the whole section. The text here may not show it yet: 382. Duration of this Act",
        ],
      ] as const) {
        test(what, async () => {
          const passage = await passageOf(law, address, section, sample(page));
          expect(passage?.split("\n")[0].slice(0, firstLine.length)).toBe(firstLine);
          expect(passage!.length).toBeLessThanOrEqual(CHAT_LIMITS.passageChars);
          expect(passage).toContain("\n(1) ");
          expect(passage).not.toMatch(/ukm:|coming into force|not in force at Royal Assent/);
        });
      }

      test("changes that are only to other sections are not mentioned", async () => {
        const page = sample("legislation-change-others.xml");
        expect(await page().text()).toContain('AffectedProvisions="s. 27I(3A)-(3C)"');
        expect(await passageOf("Employment Rights Act 1996", "ukpga/1996/18", "94", page)).toMatch(/^94\. The right\.\n\(1\) An employee has the right/);
      });

      test("on and after the day of a change, a page that hasn't changed may be out of date", async () => {
        const [law, address, section, page] = UNFAIR_DISMISSAL;
        itIs("2026-12-31");
        expect(await passageOf(law, address, section, sample(page))).toMatch(/^A change to this section is due on 1 January 2027, .*doesn't show it yet: 108\./);
        for (const day of ["2027-01-01", "2028-06-01"]) {
          itIs(day);
          expect(await passageOf(law, address, section, sample(page))).toMatch(
            /^A change to this section was due on 1 January 2027, by the Employment Rights Act 2025, affecting \(1\) to \(3\)\. The text here may not show it yet: 108\./
          );
        }
      });

      test("on and after its start date, a page that hasn't changed is not taken at its word", async () => {
        itIs("2026-12-31");
        expect(await passageOf(...TOBACCO, sample(TOBACCO_PAGE))).toMatch(/^Not in force yet, due to start on 1 January 2027: 2\./);
        for (const day of ["2027-01-01", "2027-06-01"]) {
          itIs(day);
          expect(await passageOf(...TOBACCO, sample(TOBACCO_PAGE))).toMatch(
            /^Marked as not in force yet, but with a start date that has passed \(1 January 2027\), so it may be in force: 2\./
          );
        }
      });

      test("regulations that start later as a whole", async () => {
        const address = "http://www.legislation.gov.uk/uksi/2026/1367";
        const contents = `<Contents><ContentsItem DocumentURI="${address}/article/2/made"><ContentsNumber>2</ContentsNumber><ContentsTitle>Interpretation</ContentsTitle></ContentsItem></Contents>`;
        answerWith({
          "data.feed?title=": () =>
            new Response(`<feed><entry><title>The Housing (Tenancy Deposit Schemes) Order 2026</title><link href="${address}"/></entry></feed>`),
          "data.feed": empty,
          "/contents/data.xml": () => new Response(contents),
          "/article/2/made/data.xml": sample("legislation-start-order.xml"),
        });
        const passage = async () =>
          (await search(legislationSearch, "Housing (Tenancy Deposit Schemes) Order 2026 article 2")).results[0].passage;
        expect(await passage()).toMatch(/^Not in force yet, due to start on 1 March 2027: 2\. Interpretation\n/);
        itIs("2027-03-01");
        expect(await passage()).toMatch(/^2\. Interpretation\n/);
      });

      for (const [what, law, address, section, file, firstLine] of [
        ["the start date", ...TOBACCO, TOBACCO_PAGE, /^Not in force yet, due to start on 1 January 2027: 2\./],
        ["a change to the section", ...UNFAIR_DISMISSAL, /^A change to this section is due on 1 January 2027, .* affecting \(1\) to \(3\)\./],
      ] as const) test(`${what} is found among many other changes, wherever the page is split`, async () => {
        const page = readFileSync(path.join(__dirname, "fixtures", file), "utf8");
        const others = '<ukm:UnappliedEffect Type="words substituted"/><ukm:UnappliedEffect Type="repealed"><ukm:InForce Date="2027-02-02"/></ukm:UnappliedEffect>';
        const text = page.replace(/<ukm:Metadata[^>]*>/, (tag) => tag + others.repeat(20)).replace("</ukm:Metadata>", (tag) => others.repeat(20) + tag);
        const bytes = new TextEncoder().encode(text);
        for (const size of [1, 19, 20, 21, 22, 997]) {
          const inPieces = () =>
            new Response(
              new ReadableStream({
                start(controller) {
                  for (let at = 0; at < bytes.length; at += size) controller.enqueue(bytes.slice(at, at + size));
                  controller.close();
                },
              })
            );
          expect(await passageOf(law, address, section, inPieces), `${size}`).toMatch(firstLine);
        }
      });
    });

    test.describe("a law with a very long list of contents", () => {
      const PLANNING = "/ukpga/1990/8";
      const SECTION_171B = "171B. Time limits.\n(1) Where there has been a breach of planning control";
      const planningAct = {
        "data.feed?title=": () =>
          new Response(
            `<feed><entry><title>Town and Country Planning Act 1990</title><link href="http://www.legislation.gov.uk${PLANNING}"/></entry></feed>`
          ),
        "data.feed": empty,
        [`${PLANNING}/section/171B/data.xml`]: sample("legislation-planning-171B.xml"),
      };
      const contents = readFileSync(path.join(__dirname, "fixtures", "legislation-planning-contents.xml"), "utf8");
      /** The contents with so many characters of changes in the list at the start, as real ones have. */
      const withChanges = (length: number) => {
        const change = `<ukm:UnappliedEffect Type="words substituted" Notes="§"/>`;
        return contents.replace("<ukm:Metadata>", (tag) => tag + change.repeat(Math.ceil(length / change.length)));
      };
      /** An answer that arrives in pieces of one size. Counts what was taken of it. */
      const inPieces = (text: string, size: number, taken = { bytes: 0 }) => () => {
        const bytes = new TextEncoder().encode(text);
        let at = 0;
        return new Response(
          new ReadableStream({
            pull(controller) {
              if (at >= bytes.length) return controller.close();
              controller.enqueue(bytes.slice(at, (at += size)));
              taken.bytes = Math.min(at, bytes.length);
            },
          })
        );
      };
      const enforcement = "Town and Country Planning Act 1990 enforcement time limits";

      test("is read when most of it is the list of changes", async () => {
        const long = withChanges(2_400_000);
        expect(long.length).toBeGreaterThan(2_400_000);
        answerWith({ ...planningAct, [`${PLANNING}/contents/data.xml`]: inPieces(long, 65_536) });
        expect((await search(legislationSearch, enforcement)).results[0].passage).toContain(SECTION_171B);
      });

      test("is read when most of it is changes with a date, all to other sections", async () => {
        const change = '<ukm:UnappliedEffect Type="words substituted" RequiresApplied="true" AffectedProvisions="s. 5(1)" AffectingYear="2026"><ukm:AffectedProvisions><ukm:Section Ref="section-5-1">s. 5(1)</ukm:Section></ukm:AffectedProvisions><ukm:InForceDates><ukm:InForce Date="2099-01-01" Qualification="wholly in force"/></ukm:InForceDates></ukm:UnappliedEffect>';
        const own = readFileSync(path.join(__dirname, "fixtures", "legislation-planning-171B.xml"), "utf8");
        const long = own.replace(/<ukm:Metadata[^>]*>/, (tag) => tag + change.repeat(Math.ceil(2_400_000 / change.length)));
        expect(long.length).toBeGreaterThan(2_400_000);
        answerWith({ ...planningAct, [`${PLANNING}/section/171B/data.xml`]: inPieces(long, 65_536) });
        expect((await search(legislationSearch, "Town and Country Planning Act 1990 section 171B")).results[0].passage).toMatch(/^171B\. Time limits\./);
      });

      test("is read the same wherever its pieces are split", async () => {
        for (const size of [1, 7, 14, 15, 16, 1_000]) {
          answerWith({ ...planningAct, [`${PLANNING}/contents/data.xml`]: inPieces(withChanges(500), size) });
          expect((await search(legislationSearch, enforcement)).results[0].passage, `${size}`).toContain(SECTION_171B);
        }
      });

      test("is read quickly in tiny pieces when it has no list of changes", async () => {
        const noList = contents.replace(/<ukm:Metadata[\s\S]*<\/ukm:Metadata>/, "").replace("</Contents>", (tag) => " ".repeat(1_500_000) + tag);
        expect(noList).not.toContain("ukm:Metadata");
        answerWith({ ...planningAct, [`${PLANNING}/contents/data.xml`]: inPieces(noList, 40) });
        const start = Date.now();
        expect((await search(legislationSearch, enforcement)).results[0].passage).toContain(SECTION_171B);
        expect(Date.now() - start).toBeLessThan(3_000);
      });

      test("has its list of changes looked for in its first 10,000 characters only, wherever its pieces are split", async () => {
        const long = withChanges(2_400_000);
        const listAt = (at: number) => long.replace("<ukm:Metadata>", (tag) => " ".repeat(at - long.indexOf(tag)) + tag);
        for (const size of [997, 4_999, 65_536, 3_000_000]) {
          answerWith({ ...planningAct, [`${PLANNING}/contents/data.xml`]: inPieces(listAt(9_980), size) });
          expect((await search(legislationSearch, enforcement)).results[0].passage, `${size}`).toContain(SECTION_171B);
          answerWith({ ...planningAct, [`${PLANNING}/contents/data.xml`]: inPieces(listAt(9_995), size) });
          expect((await search(legislationSearch, enforcement)).results[0].noPassage, `${size}`).toBe("This page could not be read.");
        }
      });

      for (const [what, page, most] of [
        ["what is kept of it", contents.replace("</Contents>", (tag) => " ".repeat(2_000_000) + tag), 2_200_000],
        ["its list of changes", withChanges(6_000_000), 5_200_000],
      ] as const) {
        test(`is given up as soon as ${what} is too large`, async () => {
          const taken = { bytes: 0 };
          answerWith({ ...planningAct, [`${PLANNING}/contents/data.xml`]: inPieces(page, 65_536, taken) });
          const { results } = await search(legislationSearch, enforcement);
          expect(results[0].noPassage).toBe("This page could not be read.");
          expect(taken.bytes).toBeLessThan(most);
        });
      }

      for (const query of [
        "Town and Country Planning Act 1990 section 171B",
        "Town and Country Planning Act 1990 s.171b(1)",
      ]) {
        test(`isn't waited for when the section's number is given: ${query}`, async () => {
          answerSlowly("/contents/", planningAct);
          expect((await search(legislationSearch, query)).results[0].passage).toContain(SECTION_171B);
        });
      }

      test("says at once that a section isn't in the contents, however long its own page takes", async () => {
        answerSlowly("/section/", { ...planningAct, [`${PLANNING}/contents/data.xml`]: () => new Response(contents) });
        const { results } = await search(legislationSearch, "Town and Country Planning Act 1990 section 999");
        expect(results[0].noPassage).toBe("No part of this page fits the search words.");
      });

      test("a page of another section, or of several, isn't taken for the one asked for", async () => {
        const section = readFileSync(path.join(__dirname, "fixtures", "legislation-planning-171B.xml"), "utf8");
        const twice = section.replaceAll("171B", "171C").replace(/<P1group>[\s\S]*<\/P1group>/, "$&$&");
        for (const page of [section, twice]) {
          answerWith({
            ...planningAct,
            [`${PLANNING}/section/171C/data.xml`]: () => new Response(page),
            [`${PLANNING}/contents/data.xml`]: () => new Response("<Legislation/>"),
          });
          const { results } = await search(legislationSearch, "Town and Country Planning Act 1990 section 171C");
          expect(results[0].noPassage).toBe("No part of this page fits the search words.");
        }
      });

      test("a title with repealed words comes from the contents, which leave them out", async () => {
        answerWith({
          ...housingAct,
          "/ukpga/1988/50/contents/data.xml": () =>
            new Response(
              `<Contents><ContentsItem DocumentURI="http://www.legislation.gov.uk/ukpga/1988/50/section/13"><ContentsNumber>13</ContentsNumber><ContentsTitle>Increases of rent under tenancies.</ContentsTitle></ContentsItem></Contents>`
            ),
          "/ukpga/1988/50/section/13/data.xml": () =>
            new Response(
              `<P1group><Title>Increases of rent under <Repeal RetainText="true">periodic tenancies</Repeal> tenancies.</Title><P1><Pnumber>13</Pnumber><P1para><Text>The landlord may serve a notice.</Text></P1para></P1></P1group>`
            ),
        });
        const { results } = await search(legislationSearch, "Housing Act 1988 section 13");
        expect(results[0].passage).toBe("13. Increases of rent under tenancies.\nThe landlord may serve a notice.");
        expect(asked.filter((url) => url.endsWith("/section/13/data.xml"))).toHaveLength(1);
      });
    });

    test("a section that still stands is not called repealed, only its repealed words are", async () => {
      answerWith({ ...housingAct, "/ukpga/1988/50/section/5/data.xml": sample("legislation-partly-repealed.xml") });
      const { passage } = (await search(legislationSearch, "Housing Act 1988 section 5")).results[0];
      const [heading, first, ...rest] = passage!.split("\n");
      expect(heading).toBe("Parts shown as [repealed: …] may still apply to some cases: 5. Security of tenure.");
      expect(first).toMatch(/^\(1\) An assured tenancy cannot be brought to an end by the landlord except by—$/);
      expect(rest.join("\n")).toContain("under section 7 [repealed: or 21] and");
      expect(passage).not.toMatch(/\]\[|\[repealed: \.*\]/);
    });

    test("each part of a long repealed paragraph is marked as repealed, and nothing that stands is", async () => {
      answerWith({ ...housingAct, "/ukpga/1988/50/section/14/data.xml": sample("legislation-long-repeal.xml") });
      const passageFor = async (words: string) =>
        (await search(legislationSearch, `Housing Act 1988 section 14 ${words}`)).results[0].passage!;
      const passages = await Promise.all(
        ["", "tenant refers notice", "billing authority served", "undue hardship", "chairman", "chairman land valuation"].map(passageFor)
      );
      for (const passage of passages) {
        expect(passage.length).toBeLessThanOrEqual(CHAT_LIMITS.passageChars);
        // Every line closes the brackets it opens, whether or not the paragraph goes on.
        for (const line of passage.split("\n").slice(1)) {
          expect(line.split("[").length, line).toBe(line.split("]").length);
          expect(line).not.toMatch(/\[repealed:\s*[….]?\]/);
        }
      }
      // Subsection (7) is one repealed sentence of 700 characters.
      expect(passages[3]).toMatch(/\n\(7\) \[repealed: Where a notice under section 13\(2\) above has been referred [^\]]*may direct\.\]/);
      // In subsection (1), new words stand beside the repealed ones.
      expect(passages[1]).toMatch(/\(1\) \[repealed: Where, under [^\]]*that section,\] Where an application is made/);
    });

    test("sentences and cut passages keep the bracket round repealed words", async () => {
      const repeal = (text: string) => `<Repeal RetainText="true">${text}</Repeal>`;
      const passageOf = async (paragraph: string, words: string) => {
        const page = `<Body><P1><Pnumber>14</Pnumber><P1para><Text>${paragraph}</Text></P1para></P1></Body>`;
        answerWith({ ...housingAct, "/ukpga/1988/50/section/14/data.xml": () => new Response(page) });
        return (await search(legislationSearch, `Housing Act 1988 section 14 ${words}`)).results[0].passage!;
      };
      const filler = "The usual words come first and say little of use. ".repeat(12);
      const late = await passageOf(
        `It stands. ${repeal(`${filler}A badger must give notice; the otter [or stoat] need not.`)} The heron still may.`,
        "badger heron"
      );
      expect(late.split("\n").slice(-3)).toEqual([
        "[repealed: A badger must give notice;]",
        "[repealed: the otter [or stoat] need not.]",
        "The heron still may.",
      ]);
      // One sentence longer than a passage.
      const long = await passageOf(repeal(`the badger ${"and the badger ".repeat(100)}`), "badger");
      expect(long.length).toBeLessThanOrEqual(CHAT_LIMITS.passageChars);
      expect(long).toMatch(/\n\[repealed: the badger [^\]]* …\]$/);
      const whole = await passageOf(`${"and the badger ".repeat(100)}`, "badger");
      expect(whole).not.toContain("repealed");
      expect(whole).toMatch(/ …$/);
    });

    test.describe("a number with a point", () => {
      const rules = {
        "data.feed": () =>
          new Response(
            `<feed><entry><title>The Civil Procedure Rules 1998</title><link href="http://www.legislation.gov.uk/uksi/1998/3132"/></entry></feed>`
          ),
        "/uksi/1998/3132/contents/data.xml": sample("legislation-point-contents.xml"),
        "/uksi/1998/3132/rule/3.4/data.xml": sample("legislation-point-rule.xml"),
      };
      for (const query of [
        "Civil Procedure Rules 1998 rule 3.4",
        "rule 3.4(2)(a) of the Civil Procedure Rules 1998",
        "Civil Procedure Rules 1998 rule 3.4 and 3.5",
      ]) {
        test(query, async () => {
          answerWith(rules);
          const { results } = await search(legislationSearch, query);
          expect(searches().join()).not.toMatch(/3\.4|%203\b|\.4/);
          expect(results[0].passage).toMatch(/^3\.4\. Power to strike out a statement of case\n\(1\) In this rule/);
        });
      }

      test("a number that isn't there gives nothing, and never a shorter one", async () => {
        const item = `<Contents><ContentsItem DocumentURI="http://www.legislation.gov.uk/uksi/1998/3132/rule/3"><ContentsNumber>3</ContentsNumber><ContentsTitle>Another rule</ContentsTitle></ContentsItem></Contents>`;
        for (const contents of [rules["/uksi/1998/3132/contents/data.xml"], () => new Response(item)]) {
          answerWith({ ...rules, "/uksi/1998/3132/contents/data.xml": contents });
          for (const number of ["3.99", "3.4.2", "3.4x"]) {
            const { results } = await search(legislationSearch, `Civil Procedure Rules 1998 rule ${number}`);
            expect(results[0].noPassage, number).toContain("No part of this page fits");
          }
        }
        answerWith(rules);
        const { results } = await search(legislationSearch, "Civil Procedure Rules 1998 rule 3");
        expect(results[0].noPassage).toContain("No part of this page fits");
      });
    });

    test.describe("an article in a schedule", () => {
      const feed = (title: string, path: string) => () =>
        new Response(`<feed><entry><title>${title}</title><link href="http://www.legislation.gov.uk/${path}"/></entry></feed>`);
      const ACT = "/ukpga/1998/42";
      const rights = {
        "data.feed": feed("Human Rights Act 1998", "ukpga/1998/42"),
        [`${ACT}/contents/data.xml`]: sample("legislation-schedule-contents.xml"),
        [`${ACT}/section/8/data.xml`]: () =>
          new Response(`<Body><P1><Pnumber>8</Pnumber><Text>A court may grant such relief as it considers just.</Text></P1></Body>`),
        [`${ACT}/schedule/1/part/I/chapter/7/data.xml`]: sample("legislation-schedule-article.xml"),
        // Its pages all have this shape.
        ...Object.fromEntries(
          [
            ["I/chapter/1", "Article 2", "Right to life", "Everyone’s right to life shall be protected by law."],
            ["I/chapter/2", "Article 3", "Prohibition of torture", "No one shall be subjected to torture or to inhuman or degrading treatment or punishment."],
            ["I/chapter/4", "Article 5", "Right to liberty and security", "Everyone has the right to liberty and security of person."],
            ["II/chapter/1", "Article 1", "Protection of property", "Every natural or legal person is entitled to the peaceful enjoyment of his possessions.</Text></P><P><Text>The preceding provisions shall not impair the right of a State to control the use of property."],
            ["II/chapter/2", "Article 2", "Right to education", "No person shall be denied the right to education."],
            ["II/chapter/3", "Article 3", "Right to free elections", "Free elections shall be held."],
            ["III/chapter/Article/1", "ARTICLE 1 OF THE THIRTEENTH PROTOCOL", "Abolition of the death penalty", "The death penalty shall be abolished."],
          ].map(([path, number, title, text]) => [
            `${ACT}/schedule/1/part/${path}/data.xml`,
            () => new Response(`<Chapter><Number>${number}</Number><Title>${title}</Title><P><Text>${text}</Text></P></Chapter>`),
          ])
        ),
      };
      const first = async (query: string) => (await search(legislationSearch, query)).results[0];

      for (const query of [
        "Human Rights Act 1998 article 8",
        "Human Rights Act article 8",
        "article 8 of Schedule 1 to the Human Rights Act 1998",
        "Human Rights Act 1998, Schedule 1, article 8",
      ]) {
        test(query, async () => {
          answerWith(rights);
          expect((await first(query)).passage).toMatch(
            /^Article 8\. Right to respect for private and family life \(Schedule 1: The Articles, Part I: The Convention\)\n\(1\) Everyone has the right to respect for his private and family life, his home and his correspondence\.\n\(2\) There shall be/
          );
        });
      }

      test("a section of the same number is still the section", async () => {
        answerWith(rights);
        expect((await first("Human Rights Act 1998 section 8")).passage).toBe(
          "8. Judicial remedies.\nA court may grant such relief as it considers just."
        );
      });

      const LIFE = "Everyone’s right to life";
      const TORTURE = "No one shall be subjected to torture";
      const LIBERTY = "Everyone has the right to liberty";
      const PROPERTY = "Every natural or legal person";
      const EDUCATION = "No person shall be denied the right to education";
      const ELECTIONS = "Free elections shall be held";
      const DEATH_PENALTY = "The death penalty shall be abolished";
      for (const [query, text] of [
        // With no protocol named, the Convention's own
        ["Human Rights Act 1998 article 2", LIFE],
        ["Human Rights Act article 3", TORTURE],
        ["article 3 of Schedule 1 to the Human Rights Act 1998", TORTURE],
        ["Human Rights Act 1998 article 3 deported", TORTURE],
        ["Human Rights Act 1998 article 2 hospital safety protocol", LIFE],
        // A place of another law isn't the article's
        ["Human Rights Act 1998 article 2 homeless Part 7", LIFE],
        ["Human Rights Act 1998 article 3 Part 7 Housing Act 1996", TORTURE],
        ["article 3 Human Rights Act 1998 Schedule 2 Housing Act 1988", TORTURE],
        // Schedule 3 has a heading "Article 5(1)(f) of the Convention"
        ["Human Rights Act 1998 article 5", LIBERTY],
        // One word of a title
        ["Human Rights Act 1998 article 3 torture", TORTURE],
        ["Human Rights Act 1998 article 3 elections", ELECTIONS],
        ["Human Rights Act 1998 article 2 education", EDUCATION],
        ["Human Rights Act 1998 article 1 property", PROPERTY],
        // but not one that says only what kind of rule it is, or one from each title
        ["Human Rights Act 1998 article 3 rights", TORTURE],
        ["Human Rights Act 1998 article 3 free legal help", TORTURE],
        ["Human Rights Act 1998 article 3 torture elections", TORTURE],
        ["Human Rights Act 1998 article 3 prohibition of torture", TORTURE],
        // The protocol, by any of its names, or by its part of the schedule
        ["Human Rights Act 1998 article 3 of the First Protocol", ELECTIONS],
        ["Human Rights Act 1998 protocol 1 article 3", ELECTIONS],
        ["Human Rights Act article 3 protocol 1", ELECTIONS],
        ["Human Rights Act 1998 article 3 Protocol No. 1", ELECTIONS],
        ["Human Rights Act 1998 article 2 protocol one", EDUCATION],
        ["Human Rights Act 1998 article 2 of the Protocol", EDUCATION],
        ["Human Rights Act 1998 article 2 P1", EDUCATION],
        ["Human Rights Act 1998 A1P1", PROPERTY],
        ["Human Rights Act 1998 article 3 of Part II of Schedule 1", ELECTIONS],
        ["Human Rights Act 1998 Schedule 1 Part 1 article 3", TORTURE],
        ["Human Rights Act 1998 article 1 protocol 13", DEATH_PENALTY],
        // even if another word fits the other one
        ["Human Rights Act 1998 article 2 protocol 1 school life", EDUCATION],
      ]) {
        test(`"${query}" gives "${text}"`, async () => {
          answerWith(rights);
          // Read from its top: the words of its title don't say which part of it to give.
          expect((await first(query)).passage?.split("\n")[1]).toMatch(new RegExp(`^${text}`));
        });
      }

      test("an article given because no protocol was named says that a protocol has that number too", async () => {
        answerWith(rights);
        expect((await first("Human Rights Act 1998 article 3")).passage).toMatch(
          /^Article 3\. Prohibition of torture \(Schedule 1: The Articles, Part I: The Convention\)\. The First Protocol also has an article 3: Right to free elections\n/
        );
        expect((await first("Human Rights Act 1998 article 3 torture")).passage).not.toContain("elections");
      });

      test("an article that is only in protocols gives none, and says so", async () => {
        answerWith(rights);
        expect((await first("Human Rights Act 1998 article 1")).noPassage).toBe(
          "This law has this article only in protocols, and the search doesn't say which one: " +
            "“Protection of property” (Schedule 1: The Articles, Part II: The First Protocol); " +
            "“Abolition of the death penalty” (Schedule 1: The Articles, Part 3, The Thirteenth Protocol)."
        );
        expect(asked.some((url) => url.includes("/schedule/"))).toBe(false);
      });

      for (const query of [
        "Human Rights Act 1998 article 13",
        // Another protocol, or another schedule, than the one that has this number.
        "Human Rights Act 1998 article 8 of Protocol 7",
        "Human Rights Act 1998 article 3 of Protocol 7",
        "Human Rights Act 1998 article 3 seventh protocol torture",
        "article 8 of Schedule 2 to the Human Rights Act 1998",
        "article 5 of Schedule 3 to the Human Rights Act 1998",
        "section 8 of Schedule 1 to the Human Rights Act 1998",
      ]) {
        test(`nothing for ${query}`, async () => {
          answerWith(rights);
          expect((await first(query)).noPassage).toContain("No part of this page fits");
        });
      }

      test("the same number in two schedules, one of them in Roman figures or only in part, gives none", async () => {
        const schedule = (n: number, heading: string) =>
          `<ContentsSchedule DocumentURI="http://www.legislation.gov.uk/ukpga/1998/42/schedule/${n}"><ContentsNumber>SCHEDULE ${n}</ContentsNumber><ContentsTitle>Convention ${n}</ContentsTitle>
          <ContentsPblock DocumentURI="http://www.legislation.gov.uk/ukpga/1998/42/schedule/${n}/crossheading/a"><ContentsTitle>${heading}</ContentsTitle></ContentsPblock></ContentsSchedule>`;
        for (const other of ["Article IV", "Article 4 — paragraphs 4 and 5", "Article 4. Scope"]) {
          const contents = () => new Response(`<Contents>${schedule(1, "Article 4")}${schedule(2, other)}</Contents>`);
          answerWith({ ...rights, [`${ACT}/contents/data.xml`]: contents });
          expect((await first("Human Rights Act 1998 article 4")).noPassage, other).toMatch(/more than one article.*Convention 1.*Convention 2/);
        }
      });

      test("a heading about another law's article, or a page with several, gives nothing", async () => {
        const contents = (heading: string) => () =>
          new Response(
            `<Contents><ContentsSchedule DocumentURI="http://www.legislation.gov.uk/ukpga/1998/42/schedule/1"><ContentsNumber>SCHEDULE 1</ContentsNumber>
            <ContentsPblock DocumentURI="http://www.legislation.gov.uk/ukpga/1998/42/schedule/1/crossheading/a"><ContentsTitle>${heading}</ContentsTitle></ContentsPblock></ContentsSchedule></Contents>`
          );
        const page = () =>
          new Response("<Pblock><Title>Article 5</Title><P><Text>One.</Text></P><Title>Article 6</Title><P><Text>Two.</Text></P></Pblock>");
        for (const heading of ["Article 5 of the 1995 Order", "Article 5(1)", "Article 5"]) {
          answerWith({ ...rights, [`${ACT}/contents/data.xml`]: contents(heading), "/crossheading/a/data.xml": page });
          expect((await first("Human Rights Act 1998 article 5")).noPassage, heading).toContain("No part of this page fits");
        }
      });

      test("an article in the body of an order comes before one in its schedules", async () => {
        const path = "uksi/2005/1541";
        const url = `http://www.legislation.gov.uk/${path}`;
        const contents = `<Contents><ContentsItem DocumentURI="${url}/article/3"><ContentsNumber>3</ContentsNumber><ContentsTitle>Meaning</ContentsTitle></ContentsItem>
          <ContentsSchedule DocumentURI="${url}/schedule/1"><ContentsNumber>SCHEDULE 1</ContentsNumber><ContentsPart DocumentURI="${url}/schedule/1/part/1"><ContentsNumber>Article 3</ContentsNumber></ContentsPart></ContentsSchedule></Contents>`;
        answerWith({
          "data.feed": feed("The Fire Order 2005", path),
          "/contents/data.xml": () => new Response(contents),
          "/article/3/data.xml": () => new Response("<P1><Pnumber>3</Pnumber><Text>In the body.</Text></P1>"),
          "/schedule/1/part/1/data.xml": () => new Response("<Part><Number>Article 3</Number><P><Text>In the schedule.</Text></P></Part>"),
        });
        expect((await first("Fire Order 2005 article 3")).passage).toBe("3. Meaning\nIn the body.");
        expect((await first("article 3 of Schedule 1 to the Fire Order 2005")).passage).toBe("Article 3 (Schedule 1)\nIn the schedule.");
      });

      test("only a law that is named has its schedules read", async () => {
        answerWith(rights);
        const result = await first("UK GDPR article 8 private family life");
        expect(result.passage).toBeUndefined();
        expect(asked.some((url) => url.includes("/schedule/"))).toBe(false);
      });
    });

    test.describe("a schedule asked for by its number", () => {
      const ACT = "/ukpga/1988/50";
      const feed = (title: string, path: string) => () =>
        new Response(`<feed><entry><title>${title}</title><link href="http://www.legislation.gov.uk${path}"/></entry></feed>`);
      const housing = {
        "data.feed": feed("Housing Act 1988", ACT),
        [`${ACT}/contents/data.xml`]: sample("legislation-housing-schedules-contents.xml"),
        [`${ACT}/schedule/1/data.xml`]: sample("legislation-housing-schedule-1.xml"),
        [`${ACT}/schedule/2/data.xml`]: sample("legislation-housing-schedule-2.xml"),
        [`${ACT}/schedule/1/paragraph/3/data.xml`]: sample("legislation-housing-schedule-1-paragraph.xml"),
      };
      const first = async (query: string) => (await search(legislationSearch, query)).results[0];
      /** A made-up law with these schedules, each a number, a title and what is in it */
      const lawWith = (...schedules: [address: string, number: string, title: string, body: string][]) => {
        const PATH = "/ukpga/2001/1";
        const at = (address: string) => `http://www.legislation.gov.uk${PATH}/schedule/${address}`;
        const own = (body: string, address: string) => body.replaceAll("@", at(address));
        const items = (body: string, address: string) =>
          [...own(body, address).matchAll(/<P1 DocumentURI="([^"]*)"><Pnumber>([^<]*)/g)]
            .map(([, uri, n]) => `<ContentsItem DocumentURI="${uri}"><ContentsNumber>${n}</ContentsNumber><ContentsTitle Generated="true">Words...</ContentsTitle></ContentsItem>`)
            .join("");
        return {
          "data.feed": feed("Otter Act 2001", PATH),
          [`${PATH}/contents/data.xml`]: () =>
            new Response(
              `<Contents><ContentsItem DocumentURI="http://www.legislation.gov.uk${PATH}/section/1"><ContentsNumber>1</ContentsNumber><ContentsTitle>Schedule 1 and Schedule 9</ContentsTitle></ContentsItem>${schedules
                .map(([address, number, title, body]) => `<ContentsSchedule DocumentURI="${at(address)}"><ContentsNumber>${number}</ContentsNumber><ContentsTitle>${title}</ContentsTitle>${items(body, address)}</ContentsSchedule>`)
                .join("")}</Contents>`
            ),
          [`${PATH}/section/1/data.xml`]: () => new Response(`<P1><Pnumber>1</Pnumber><Text>The section.</Text></P1>`),
          ...Object.fromEntries(
            schedules.map(([address, number, title, body]) => [
              `${PATH}/schedule/${address}/data.xml`,
              () =>
                new Response(
                  `<Schedule DocumentURI="${at(address)}"><Number>${number}</Number><TitleBlock><Title>${title}</Title></TitleBlock><Reference>Section 1</Reference><ScheduleBody>${own(body, address)}</ScheduleBody></Schedule>`
                ),
            ])
          ),
        };
      };
      const paragraph = (n: string, text: string, under = "") => `<P1 DocumentURI="@${under}/paragraph/${n}"><Pnumber>${n}</Pnumber><P1para><Text>${text}</Text></P1para></P1>`;

      for (const query of [
        "Housing Act 1988 schedule 1",
        "Schedule 1 to the Housing Act 1988",
        "Housing Act 1988, Sch. 1",
        "first schedule Housing Act 1988",
        "Housing Act 1988 Schedule I",
        "Housing Act 1988 schedule one",
      ]) {
        test(`"${query}" gives it from the top, with its title`, async () => {
          answerWith(housing);
          expect((await first(query)).passage).toMatch(
            /^Schedule 1: Tenancies Which Cannot be Assured Tenancies \(Part I: The Tenancies\)\nTenancies entered into before commencement\n1\. A tenancy which is entered into before, .*\nTenancies at a low rent\n3\. A tenancy under which/
          );
          expect(searches().join()).not.toMatch(/sch|first|one/i);
        });
      }

      for (const [query, start] of [
        ["Housing Act 1988 schedule 1 holiday lettings", "Schedule 1, paragraph 9: Tenancies Which Cannot be Assured Tenancies (Holiday lettings, in Part I: The Tenancies)\nA tenancy the purpose of which"],
        ["Housing Act 1988 schedule 1 students", "Schedule 1, paragraph 8: "],
        ["Housing Act 1988 schedule 2 persistently delayed or arrears", "Schedule 2: Grounds for Possession of Dwelling-houses let on Assured Tenancies (Ground 10, in Part II: "],
      ]) {
        test(`"${query}" gives the paragraphs that fit best`, async () => {
          answerWith(housing);
          expect((await first(query)).passage?.startsWith(start)).toBe(true);
        });
      }

      test("a short paragraph is followed by the others under its heading, and no more", async () => {
        answerWith(housing);
        const { passage } = await first("Housing Act 1988 schedule 1 low rent");
        expect(passage).toMatch(/^Schedule 1: .* \(Tenancies at a low rent, in Part I: The Tenancies\)\n3\. A tenancy .*\n3A\. /);
        expect(passage).not.toContain("holiday");
      });

      for (const query of ["paragraph 3 of Schedule 1 to the Housing Act 1988", "Housing Act 1988 schedule 1 para 3", "Housing Act 1988 schedule 1 rent paragraph 3"]) {
        test(`"${query}" gives that paragraph alone`, async () => {
          answerWith(housing);
          expect((await first(query)).passage).toBe(
            "Schedule 1, paragraph 3: Tenancies Which Cannot be Assured Tenancies (Tenancies at a low rent, in Part I: The Tenancies)\n" +
              "A tenancy under which for the time being no rent is payable."
          );
          expect(asked.some((url) => url.endsWith("/schedule/1/data.xml"))).toBe(false);
        });
      }

      test("a ground is found by its number, with its repealed words marked", async () => {
        answerWith(housing);
        const { passage } = await first("ground 8 of Schedule 2 to the Housing Act 1988");
        expect(passage).toMatch(/^Parts shown as \[repealed: …\] may still apply to some cases: Schedule 2: [^\n]* \(Ground 8, in Part I: /);
        expect(passage).toContain("at least [repealed: two] three months’ rent is unpaid");
      });

      for (const [query, why] of [
        ["Housing Act 1988 schedule 99", "This law has no Schedule 99."],
        ["paragraph 99 of Schedule 1 to the Housing Act 1988", "Schedule 1 of this law has no paragraph 99."],
        ["Housing Act 1988 schedule 2 ground 99", "Schedule 2 of this law has no ground 99."],
        ["Housing Act 1988 schedule 1 part 7", "Schedule 1 of this law has no Part 7."],
        ["Housing Act 1988 schedule 1 part 7 paragraph 3", "Schedule 1 of this law has no paragraph 3 in Part 7."],
        ["Schedule 1 to the Housing Act", "The search names a law without its year, and more than one could be meant."],
        ["Schedule 1 to the Rent Act 1977", "The search asks for a schedule of another law."],
        ["schedule 1 offence", "The search asks for a schedule by its number, but not of which law."],
      ]) {
        test(`nothing for "${query}"`, async () => {
          answerWith(housing);
          const result = await first(query);
          expect(result.noPassage).toBe(why);
          expect(result.passage).toBeUndefined();
        });
      }

      const rent = { "data.feed": feed("Rent Act 1977", "/ukpga/1977/42"), "/ukpga/1977/42/schedule/15/data.xml": sample("legislation-rent-schedule-15.xml") };
      const vat = { "data.feed": feed("Value Added Tax Act 1994", "/ukpga/1994/23"), "/ukpga/1994/23/schedule/9/data.xml": sample("legislation-vat-schedule-9.xml") };
      for (const [law, query, start] of [
        [rent, "Rent Act 1977 schedule 15 case 1", / \(Case 1, in Part I: .*\)\nWhere any rent lawfully due/],
        [rent, "Case 1 of Schedule 15 to the Rent Act 1977", / \(Case 1, in Part I: .*\)\nWhere any rent lawfully due/],
        [rent, "Rent Act 1977 schedule 15 case one subletting", / \(Case 1, in Part I: /],
        [rent, "Rent Act 1977 schedule 15 case 10A", / \(Case 10A, in Part I: /],
        [vat, "Value Added Tax Act 1994 schedule 9 group 6", /^Schedule 9: Exemptions \(Group 6— Education, in Part II: The Groups\)\n/],
        [vat, "Value Added Tax Act 1994 schedule 9 group 12", / \(Group 12—Fund-Raising/i],
        [vat, "Value Added Tax Act 1994 schedule 9 group 6 item 2", /^Schedule 9, paragraph 2: Exemptions \(Group 6— Education, .*\)\nThe supply of private tuition/],
      ] as const) {
        test(`"${query}" gives that one, and not a longer one`, async () => {
          answerWith(law);
          expect((await first(query)).passage).toMatch(start);
        });
      }

      for (const [law, query, why] of [
        [rent, "Rent Act 1977 schedule 15 case 99", "Schedule 15 of this law has no Case 99."],
        [rent, "Rent Act 1977 schedule 15 case 10", "Schedule 15 of this law has no Case 10."],
        [rent, "Rent Act 1977 schedule 15 case 7", "Case 7 of Schedule 15 of this law has been repealed, and its words are no longer given."],
        [vat, "Value Added Tax Act 1994 schedule 9 group 99", "Schedule 9 of this law has no Group 99."],
      ] as const) {
        test(`nothing for "${query}"`, async () => {
          answerWith(law);
          const result = await first(query);
          expect(result.noPassage).toBe(why);
          expect(result.passage).toBeUndefined();
        });
      }

      test("a case is found where the law numbers them in Roman numerals", async () => {
        const inCase = (n: string, text: string) => `<Chapter DocumentURI="@/chapter/${n}"><Number/><Title>Case ${n}</Title><P><Text>${text}</Text></P></Chapter>`;
        answerWith(lawWith(["1", "SCHEDULE 1", "Cases", inCase("I", "On otters.") + inCase("X", "On much longer herons, and otters.") + inCase("XI", "On rivers.")]));
        for (const [query, passage] of [
          ["Otter Act 2001 schedule 1 case 1", "Schedule 1: Cases (Case I)\nOn otters."],
          ["Case I of Schedule 1 to the Otter Act 2001", "Schedule 1: Cases (Case I)\nOn otters."],
          ["Otter Act 2001 schedule 1 case 11", "Schedule 1: Cases (Case XI)\nOn rivers."],
          ["Otter Act 2001 schedule 1 case XI", "Schedule 1: Cases (Case XI)\nOn rivers."],
          ["Otter Act 2001 schedule 1 in case I see herons", "Schedule 1: Cases (Case X)\nOn much longer herons, and otters."],
        ]) {
          expect((await first(query)).passage, query).toBe(passage);
        }
        expect((await first("Otter Act 2001 schedule 1 case 12")).noPassage).toBe("Schedule 1 of this law has no Case 12.");
      });

      test("words like \"in case one tenant leaves\" ask for no case", async () => {
        answerWith(housing);
        for (const query of ["Housing Act 1988 schedule 1 in case one tenant leaves", "Housing Act 1988 schedule 1 case one tenant leaves"]) {
          expect((await first(query)).passage, query).toMatch(/^Schedule 1/);
        }
      });

      test("an item that several groups have needs the group", async () => {
        const group = (n: string, text: string) => `<Chapter DocumentURI="@/chapter/${n}"><Number>Group ${n}— ${text}</Number>${paragraph("1", `On ${text}.`, `/chapter/${n}`)}</Chapter>`;
        answerWith(lawWith(["1", "SCHEDULE 1", "Exemptions", group("1", "otters") + group("2", "herons")]));
        expect((await first("Otter Act 2001 schedule 1 group 2 item 1")).passage).toBe("Schedule 1, paragraph 1: Exemptions (Group 2— herons)\nOn herons.");
        expect((await first("Otter Act 2001 schedule 1 item 1")).noPassage).toBe(
          "Schedule 1 of this law has more than one paragraph 1, and the search doesn't say which: Group 1— otters; Group 2— herons."
        );
        expect((await first("Otter Act 2001 schedule 1 group 2 item 5")).noPassage).toBe("Schedule 1 of this law has no paragraph 5 in Group 2.");
      });

      test("one that is repealed gives nothing, and says so", async () => {
        answerWith({ "data.feed": feed("Equality Act 2010", "/ukpga/2010/15"), "/ukpga/2010/15/schedule/20/data.xml": sample("legislation-schedule-repealed.xml") });
        expect((await first("Equality Act 2010 schedule 20")).noPassage).toBe("Schedule 20 of this law has been repealed, and its words are no longer given.");
        // One that may still hold for some cases is given, and marked.
        const kept = `<Repeal RetainText="true">The otter must be fed.</Repeal>`;
        answerWith(lawWith(["1", "SCHEDULE 1", "Otters", paragraph("1", kept)]));
        expect((await first("Otter Act 2001 schedule 1")).passage).toBe(
          "Repealed for at least some cases, and may still apply to others: Schedule 1, paragraph 1: Otters\nThe otter must be fed."
        );
        // Read from the top, or for a word in both, it starts with what still stands.
        answerWith(lawWith(["1", "SCHEDULE 1", "Otters", paragraph("1", kept) + paragraph("2", "The otter may be fed.")]));
        expect((await first("Otter Act 2001 schedule 1")).passage).toBe("Schedule 1, paragraph 2: Otters\nThe otter may be fed.");
        expect((await first("Otter Act 2001 schedule 1 fed")).passage).toBe("Schedule 1, paragraph 2: Otters\nThe otter may be fed.");
      });

      test("an old law's FIRST SCHEDULE is found from the contents", async () => {
        answerWith(lawWith(["FIRST", "FIRST SCHEDULE", "Rivers", paragraph("1", "On rivers.")], ["SECOND", "SECOND SCHEDULE", "Lakes", paragraph("1", "On lakes.")]));
        for (const query of ["Otter Act 2001 schedule 2", "Second Schedule to the Otter Act 2001"]) {
          expect((await first(query)).passage).toBe("Schedule 2, paragraph 1: Lakes\nOn lakes.");
        }
      });

      test("a table at the address of a schedule, with another name, is not that schedule", async () => {
        answerWith(lawWith(["1", "SCHEDULE 1", "Rivers", paragraph("1", "On rivers.")], ["2", "Table of Derivations", "Notes", paragraph("1", "On notes.")]));
        expect((await first("Otter Act 2001 schedule 2")).noPassage).toBe("This law has no Schedule 2.");
      });

      test("numbers that start again in each part need the part", async () => {
        const part = (n: string, title: string, text: string) => `<Part DocumentURI="@/part/${n}"><Number>Part ${n}</Number><Title>${title}</Title>${paragraph("1", text, `/part/${n}`)}</Part>`;
        answerWith(lawWith(["1", "SCHEDULE 1", "Otters", part("I", "Rivers", "On rivers.") + part("II", "Lakes", "On lakes.")]));
        expect((await first("paragraph 1 of Schedule 1 to the Otter Act 2001")).noPassage).toBe(
          "Schedule 1 of this law has more than one paragraph 1, and the search doesn't say which: Part I: Rivers; Part II: Lakes."
        );
        for (const query of ["paragraph 1 of Part 2 of Schedule 1 to the Otter Act 2001", "Otter Act 2001 schedule 1 part II paragraph 1", "Otter Act 2001 schedule 1 part two"]) {
          expect((await first(query)).passage, query).toBe("Schedule 1, paragraph 1: Otters (Part II: Lakes)\nOn lakes.");
        }
      });

      test("a section that a paragraph puts in another law is no paragraph of the schedule", async () => {
        const inserted = `After section 4 insert—</Text></P1para><BlockAmendment><P1group><Title>Feeding</Title><P1 DocumentURI="@/paragraph/5"><Pnumber>5</Pnumber><P1para><Text>Quoted words.</Text></P1para></P1></P1group></BlockAmendment><P1para><Text>That is all.`;
        answerWith(lawWith(["1", "SCHEDULE 1", "Amendments", paragraph("1", inserted) + paragraph("2", "The second.")]));
        expect((await first("Otter Act 2001 schedule 1")).passage).toBe("Schedule 1: Amendments\n1. After section 4 insert—\n(5) Quoted words.\nThat is all.\n2. The second.");
        expect((await first("paragraph 5 of Schedule 1 to the Otter Act 2001")).passage).toBeUndefined();
      });

      test("headings with nothing under them don't end a passage that is cut short", async () => {
        const group = (title: string, text: string) => `<Pblock DocumentURI="@/crossheading/${title}"><Title>${title}</Title>${paragraph(title.slice(-1), text)}</Pblock>`;
        answerWith(lawWith(["1", "SCHEDULE 1", "Otters", group("Group 1", "Short.") + group("Group 2", "Long words ".repeat(43)) + group("Group 3", "More words ".repeat(43)) + group("Group 4", "Last words ".repeat(43))]));
        const { passage } = await first("Otter Act 2001 schedule 1");
        expect(passage).toMatch(/words\n…$/);
      });

      test("a schedule beside a section doesn't change what is given", async () => {
        answerWith(lawWith(["1", "SCHEDULE 1", "Otters", paragraph("1", "The schedule.")]));
        expect((await first("Otter Act 2001 section 1 schedule 1")).passage).toBe("1. Schedule 1 and Schedule 9\nThe section.");
      });

      test.describe("one too long to read whole", () => {
        const ORDER = "/uksi/2015/596";
        const TITLE = "The Town and Country Planning (General Permitted Development) (England) Order 2015";
        const GPDO = "General Permitted Development Order 2015";
        const tooLong = () => new Response(`<Schedule>${" ".repeat(2_100_000)}</Schedule>`);
        const order = {
          "data.feed": feed(TITLE, ORDER),
          [`${ORDER}/contents/data.xml`]: sample("legislation-building-contents.xml"),
          [`${ORDER}/schedule/2/data.xml`]: tooLong,
          [`${ORDER}/schedule/2/part/1/data.xml`]: sample("legislation-building-part-1.xml"),
        };
        const WHERE = "in Part 1: Development within the curtilage of a dwellinghouse";
        const START = "This law is for England, as its title says. Schedule 2: Permitted development rights";
        const CLASS_A = `${START} (Class A – enlargement, improvement or other alteration of a dwellinghouse, ${WHERE})\nPermitted Development\nA. The enlargement, improvement or other alteration of a dwellinghouse.\nDevelopment not permitted\nA.1. Development is not permitted by Class A if—\n(a) `;
        const CLASS_B = `${START} (Class B – additions etc to the roof of a dwellinghouse, ${WHERE})\nPermitted development\nB. The enlargement of a dwellinghouse consisting of an addition or alteration to its roof.\n`;

        for (const query of [`${GPDO} Schedule 2 Part 1`, `${GPDO} Schedule 2 Pt 1`, `Pt. 1 of Sch. 2 to the ${GPDO}`, "GPDO 2015 Schedule 2 Part 1", "Schedule 2 Part 1 of the Town and Country Planning (General Permitted Development) Order 2015"]) {
          test(`"${query}" gives that part from its own page, and says where the law is for`, async () => {
            answerWith(order);
            const { passage } = await first(query);
            expect(passage?.startsWith(`${START} (Part 1: Development within the curtilage of a dwellinghouse)\nClass A – enlargement`)).toBe(true);
            expect(passage).toContain("\nA. The enlargement, improvement");
            expect(passage!.length).toBeLessThanOrEqual(CHAT_LIMITS.passageChars);
          });
        }

        for (const [query, start] of [
          [`${GPDO} Schedule 2 Part 1 Class A`, CLASS_A],
          [`Class A of Part 1 of Schedule 2 to the ${GPDO}`, CLASS_A],
          [`${GPDO} Schedule 2 Class A of Part 1`, CLASS_A],
          [`${GPDO} Schedule 2 Part 1 Class B`, CLASS_B],
          [`${GPDO} Schedule 2 Pt 1 class b`, CLASS_B],
          ...["Schedule 2 Part 1 paragraph B.1", "Schedule 2 Pt 1 para b.1", "Schedule 2 Part 1 Class B paragraph B.1", "Schedule 2 Part 1 Class B.1", "Schedule 2 paragraph B.1 of Part 1"].map((asked) => [`${GPDO} ${asked}`, `This law is for England, as its title says. Schedule 2, paragraph B.1: `]),
          [`paragraph A.1(b) of Part 1 of Schedule 2 to the ${GPDO}`, "This law is for England, as its title says. Schedule 2, paragraph A.1: "],
          [`${GPDO} Schedule 2 Part 1 paragraph B`, "This law is for England, as its title says. Schedule 2, paragraph B: "],
          [`${GPDO} Schedule 2 Part 1 porch square metres`, "This law is for England, as its title says. Schedule 2, paragraph D.1: "],
        ]) {
          test(`"${query}" gives what is asked of that part`, async () => {
            answerWith(order);
            expect((await first(query)).passage?.startsWith(start)).toBe(true);
          });
        }

        for (const [query, why] of [
          [`${GPDO} Schedule 2 Part 1 Class Z`, "Schedule 2 of this law has no Class Z in Part 1."],
          [`${GPDO} Schedule 2 Part 1 Class I`, "Schedule 2 of this law has no Class I in Part 1."],
          [`${GPDO} Schedule 2 Part 99`, "Schedule 2 of this law has no Part 99."],
          [`${GPDO} Schedule 2 Part 1 paragraph B.9`, "Schedule 2 of this law has no paragraph B.9 in Part 1."],
          [`${GPDO} Schedule 2 Part 1 paragraph I`, "Schedule 2 of this law has no paragraph I in Part 1."],
          [`${GPDO} Schedule 2 Part 1 Class A paragraph B.1`, "Schedule 2 of this law has no paragraph B.1 in Class A."],
          [`${GPDO} Schedule 2 Part 1 paragraph 7`, "Schedule 2 of this law has no paragraph 7 in Part 1."],
        ]) {
          test(`nothing for "${query}"`, async () => {
            answerWith(order);
            const result = await first(query);
            expect(result.noPassage).toBe(why);
            expect(result.passage).toBeUndefined();
          });
        }

        // "Extensions" is only in the title of Part 7, which is not on homes.
        for (const words of ["", " loft conversion", " house extensions", " extensions", " local authorities and health service bodies", " Class A", " paragraph B.1"]) {
          test(`"Schedule 2${words}" with no part gives nothing, and asks for one`, async () => {
            answerWith(order);
            const { passage, noPassage } = await first(`${GPDO} Schedule 2${words}`);
            expect(passage).toBeUndefined();
            expect(noPassage).toMatch(/^Schedule 2 of this law is too long to read whole, so the search has to say which part of it: Part 1: Development within the curtilage of a dwellinghouse; Part 2: Minor operations; .* …$/);
            expect(noPassage!.length).toBeLessThanOrEqual(500);
            expect(asked.some((url) => url.includes("/part/"))).toBe(false);
          });
        }

        for (const [words, part] of [["changes of use", "3"], ["changes of use from shop to flat", "3"], ["renewable energy", "14"], ["local authorities", "12"], ["demolition", "11"], ["temporary use", "4"]]) {
          test(`"${words}" is enough to tell the part`, async () => {
            answerWith(order);
            await first(`${GPDO} Schedule 2 ${words}`);
            expect(asked.filter((url) => url.includes("/part/")).map((url) => url.split("/").at(-2))).toEqual([part]);
          });
        }

        test("a part chosen by its title is given from the top, or by the other words", async () => {
          answerWith(order);
          expect((await first(`${GPDO} Schedule 2 curtilage of a dwellinghouse`)).passage).toContain("(Part 1: Development within the curtilage of a dwellinghouse)\nClass A – ");
          expect((await first(`${GPDO} Schedule 2 Class B curtilage of a dwellinghouse`)).passage?.startsWith(CLASS_B)).toBe(true);
        });

        test("one that is slow to come is read by its part as well", async () => {
          answerWith({ ...order, [`${ORDER}/schedule/2/data.xml`]: () => new Response(new ReadableStream({})) });
          expect((await first(`${GPDO} Schedule 2 Part 1 Class A`)).passage?.startsWith(CLASS_A)).toBe(true);
        });

        test("any law with pages for its parts is read that way, whatever their addresses", async () => {
          const page = `<Schedule DocumentURI="@"><Number>SCHEDULE 1</Number><TitleBlock><Title>Otters</Title></TitleBlock><ScheduleBody><Part DocumentURI="@/part/II"><Number>PART II</Number><Title>Lakes</Title>${paragraph("4", "On lakes.", "/part/II")}</Part></ScheduleBody></Schedule>`;
          const at = "http://www.legislation.gov.uk/ukpga/2001/1/schedule/1";
          answerWith({
            "data.feed": feed("Otter Act 2001", "/ukpga/2001/1"),
            "/ukpga/2001/1/contents/data.xml": () => new Response(`<Contents><ContentsSchedule DocumentURI="${at}"><ContentsNumber>SCHEDULE 1</ContentsNumber><ContentsTitle>Otters</ContentsTitle><ContentsPart DocumentURI="${at}/part/II"><ContentsNumber>PART II</ContentsNumber><ContentsTitle>Lakes</ContentsTitle></ContentsPart></ContentsSchedule></Contents>`),
            "/schedule/1/data.xml": tooLong,
            "/schedule/1/part/II/data.xml": () => new Response(page.replaceAll("@", at)),
          });
          for (const query of ["Otter Act 2001 schedule 1 part 2", "Otter Act 2001 schedule 1 part II paragraph 4", "Otter Act 2001 schedule 1 lakes"]) {
            expect((await first(query)).passage, query).toBe("Schedule 1, paragraph 4: Otters (Part II: Lakes)\nOn lakes.");
          }
        });

        test("one without parts could not be read, as before", async () => {
          answerWith({ ...lawWith(["1", "SCHEDULE 1", "Otters", ""]), "/ukpga/2001/1/schedule/1/data.xml": tooLong });
          expect((await first("Otter Act 2001 schedule 1")).noPassage).toBe("This page could not be read.");
        });
      });

      test("a schedule that can be read whole is, with a part and a class or without", async () => {
        const part = (n: string, title: string) =>
          `<Part DocumentURI="@/part/${n}"><Number>Part ${n}</Number><Title>${title}</Title>${["A", "B"].map((c) => `<Pblock DocumentURI="@/part/${n}/${c}"><Title>Class ${c} – ${title} ${c}</Title><P1 DocumentURI="@/part/${n}/${c}/1"><Pnumber PuncAfter=".1">${c}</Pnumber><P1para><Text>On ${title} ${c}.</Text></P1para></P1></Pblock>`).join("")}</Part>`;
        const law = lawWith(["1", "SCHEDULE 1", "Otters", part("1", "rivers") + part("2A", "lakes")]);
        answerWith({ ...law, "/schedule/1/part/": () => new Response("<Schedule><Number>SCHEDULE 1</Number><Part><Number>Part 1</Number><P1><Pnumber>1</Pnumber><Text>Not needed.</Text></P1></Part></Schedule>") });
        for (const [query, passage] of [
          ["Otter Act 2001 schedule 1 pt 1 class B", "Schedule 1, paragraph B.1: Otters (Class B – rivers B, in Part 1: rivers)\nOn rivers B."],
          ["Otter Act 2001 schedule 1 part 2A class A", "Schedule 1, paragraph A.1: Otters (Class A – lakes A, in Part 2A: lakes)\nOn lakes A."],
        ]) {
          expect((await first(query)).passage, query).toBe(passage);
        }
      });

      test("a paragraph is found however the data writes the dot in its number", async () => {
        const one = (tag: string, number: string, text: string) => `<P1><Pnumber${tag}>${number}</Pnumber><P1para><Text>${text}</Text></P1para></P1>`;
        const data =
          one(' PuncAfter="."', "Q", "Barns.") +
          one(' PuncAfter="."', "Q1", "Limits on barns.") +
          one("", "MA.1", "Limits on shops.") +
          one("", "E", "Sheds.") +
          one(' PuncAfter=".4."', "E", "Uses of sheds.") +
          one("", "B", "Fairs.") +
          one(' PuncAfter="A."', "B", "Markets.") +
          one(' PuncAfter="A.1"', "B", "Limits on markets.") +
          one("", "C1", "Without a dot.") +
          one("", "C.1", "With a dot.") +
          one(' PuncAfter=".1"', "S", "Limits on schools.") +
          one("", "1.1", "Numbered in steps.");
        answerWith(lawWith(["1", "SCHEDULE 1", "Otters", data]));
        for (const [asked, number, text] of [
          ["Q", "Q", "Barns."],
          ["Q.1", "Q1", "Limits on barns."],
          ["Q1", "Q1", "Limits on barns."],
          ["MA.1", "MA.1", "Limits on shops."],
          ["MA1", "MA.1", "Limits on shops."],
          ["E", "E", "Sheds."],
          ["E.4", "E.4", "Uses of sheds."],
          ["B", "B", "Fairs."],
          ["BA", "BA", "Markets."],
          ["BA.1", "BA.1", "Limits on markets."],
          ["S.1", "S.1", "Limits on schools."],
          ["C1", "C1", "Without a dot."],
          ["C.1", "C.1", "With a dot."],
        ]) {
          expect((await first(`Otter Act 2001 schedule 1 paragraph ${asked}`)).passage, asked).toBe(`Schedule 1, paragraph ${number}: Otters\n${text}`);
        }
        for (const asked of ["Q.2", "11"]) {
          expect((await first(`Otter Act 2001 schedule 1 paragraph ${asked}`)).noPassage, asked).toBe(`Schedule 1 of this law has no paragraph ${asked}.`);
        }
      });

      test("words like \"which class a shed is in\" ask for no class, and a schedule without classes is searched for the word", async () => {
        answerWith(lawWith(["1", "SCHEDULE 1", "Otters", paragraph("1", "The first class of otter.") + paragraph("2", "Rivers.")]));
        for (const query of ["Otter Act 2001 schedule 1 class of otter", "Otter Act 2001 schedule 1 which class a river is in", "Otter Act 2001 schedule 1 class A"]) {
          expect((await first(query)).passage, query).toMatch(/^Schedule 1(, paragraph 1)?: Otters\n/);
        }
      });

      for (const query of ["Can my landlord schedule 2 viewings a day Housing Act 1988", "Housing Act 1988 rent payment schedule 3 months"]) {
        test(`"${query}" asks for no schedule`, async () => {
          answerWith(housing);
          await first(query);
          expect(asked.some((url) => url.includes("/schedule/2/") || url.includes("/schedule/3/"))).toBe(false);
        });
      }
    });

    test("finds the Landlord and Tenant Act 1985 by its section", async () => {
      answerWith({
        "data.feed?title=Landlord%20and%20Tenant%20Act%201985&": sample("legislation-single.xml"),
        "data.feed": sample("legislation-text.xml"),
        [CONTENTS]: sample("legislation-contents.xml"),
        [SECTION]: sample("legislation-section.xml"),
      });
      for (const query of ["Landlord and Tenant Act 1985 section 11", "s 11 Landlord & Tenant Act, 1985"]) {
        const { results } = await search(legislationSearch, query);
        expect(results[0].title).toBe("Landlord and Tenant Act 1985");
        expect(results[0].passage).toMatch(/^11\. Repairing obligations in short leases/);
      }
    });

    test.describe("everyday words", () => {
      const acts = {
        housing: { title: "Housing Act 1988", path: "ukpga/1988/50" },
        consumer: { title: "Consumer Rights Act 2015", path: "ukpga/2015/15" },
        employment: { title: "Employment Rights Act 1996", path: "ukpga/1996/18" },
      };
      const address = (path: string) => `http://www.legislation.gov.uk/${path}`;
      const feed = (...laws: { title: string; path: string }[]) => () =>
        new Response(
          `<feed>${laws.map((l) => `<entry><title>${l.title}</title><link href="${address(l.path)}"/></entry>`).join("")}</feed>`
        );
      const unions = { title: "Trade Union and Labour Relations (Consolidation) Act 1992", path: "ukpga/1992/52" };
      /** The site itself for these laws. A section without a sample only repeats its number. */
      const site = {
        ...Object.fromEntries(
          Object.entries(acts).flatMap(([name, act]) => [
            [`data.feed?title=${encodeURIComponent(act.title)}&`, feed(act)],
            [`/${act.path}/contents/data.xml`, sample(`legislation-everyday-${name}-contents.xml`)],
          ])
        ),
        "data.feed?title=": empty,
        "data.feed?text=": feed(unions, acts.employment),
        "/ukpga/1992/52/contents/data.xml": () =>
          new Response(
            `<Contents><ContentsTitle>${unions.title}</ContentsTitle><ContentsItem DocumentURI="${address(unions.path)}/section/154"><ContentsNumber>154</ContentsNumber><ContentsTitle>Disapplication of qualifying period for unfair dismissal</ContentsTitle></ContentsItem></Contents>`
          ),
        "/ukpga/1988/50/section/13/data.xml": sample("legislation-everyday-housing-13.xml"),
        "/ukpga/1988/50/section/14A/data.xml": sample("legislation-everyday-housing-14A.xml"),
        "/ukpga/2015/15/section/19/data.xml": sample("legislation-everyday-consumer-19.xml"),
        "/ukpga/1996/18/section/94/data.xml": sample("legislation-everyday-employment-94.xml"),
        "/ukpga/1996/18/section/96/data.xml": sample("legislation-everyday-employment-96.xml"),
        "/ukpga/1996/18/section/80F/data.xml": sample("legislation-everyday-employment-80F.xml"),
        "/section/": () => new Response("<Body><P1><Pnumber>0</Pnumber><Text>Some words of a section.</Text></P1></Body>"),
      };
      const lawFor = async (query: string) => (await search(legislationSearch, query)).results[0];

      for (const [query, heading] of [
        ["Can my landlord raise the rent under the Housing Act 1988?", "13. Increases of rent"],
        ["Can my landlord put up the rent under the Housing Act 1988?", "13. Increases of rent"],
        ["Housing Act 1988 putting my rent up", "13. Increases of rent"],
        ["Can the rent go up? Housing Act 1988", "13. Increases of rent"],
        ["Housing Act 1988 rent increases", "13. Increases of rent"],
        ["Housing Act 1988 keep a pet", "16A. Requesting consent to keep a pet"],
        ["Can my landlord kick me out under the Housing Act 1988?", "7. Orders for possession"],
        ["What are my rights on faulty goods under the Consumer Rights Act 2015?", "19. Consumer's rights to enforce terms about goods"],
        ["What are my rights if I buy faulty goods?", "19. Consumer's rights to enforce terms about goods"],
        ["Can I get a refund for something broken under the Consumer Rights Act 2015?", "20. Right to reject"],
        // The law keeps the word itself for digital content.
        ["Consumer Rights Act 2015 digital content refund", "45. Right to a refund"],
        ["Can I claim unfair dismissal?", "94. The right."],
        ["claim unfair dismissal", "94. The right."],
        ["I was sacked unfairly", "94. The right."],
        ["Employment Rights Act 1996 unfair dismissal", "94. The right."],
        ["Can I get redundancy pay?", "135. The right."],
        ["How much notice must my boss give me under the Employment Rights Act 1996?", "86. Rights of employer and employee to minimum notice"],
        // Section 47E has these words as its title, and is on being treated badly for asking.
        ["Can I ask for flexible working under the Employment Rights Act 1996?", "80F. Statutory right to request contract variation"],
      ]) {
        test(`${query} gives ${heading}`, async () => {
          answerWith(site);
          const { title, passage } = await lawFor(query);
          expect(Object.values(acts).map((act) => act.title)).toContain(title);
          expect(passage?.replace(/^Parts shown as .*? cases: /, "").startsWith(heading), passage).toBe(true);
        });
      }

      test("a section known by its law's name alone comes from the right Act, and shows its year", async () => {
        answerWith(site);
        for (const query of ["Employment Rights Act section 94", "section 94 of the employment rights act"]) {
          const { title, passage } = await lawFor(query);
          expect(title).toBe("Employment Rights Act 1996");
          expect(passage).toMatch(/^94\. The right\./);
        }
      });

      test("but not when the search means another Act of that name, or another section", async () => {
        answerWith({ ...site, "data.feed?title=": feed(acts.employment) });
        for (const query of [
          "Employment Rights Act section 95",
          "Employment Rights Act section 96",
          "new Employment Rights Act section 94",
          "Employment Rights Act section 94 Northern Ireland",
          "Employment Rights Act section 1 zero hours",
        ]) {
          const { results } = await search(legislationSearch, query);
          expect(results.map((r) => r.passage).filter(Boolean), query).toEqual([]);
        }
      });

      test("a section is read from its first words that still stand", async () => {
        answerWith(site);
        const { passage } = await lawFor("Can my landlord raise the rent under the Housing Act 1988?");
        expect(passage!.split("\n")[1]).toMatch(/^\(1\) This section applies to any assured tenancy/);
        expect(passage).toContain("the landlord may serve on the tenant a notice");
        const goods = await lawFor("Consumer Rights Act 2015 faulty goods");
        expect(goods.passage).toContain("(3) If the goods do not conform to the contract");
      });

      test("a repealed section is given, and marked, only when no other fits about as well", async () => {
        answerWith(site);
        const { passage } = await lawFor("Housing Act 1988 interim rent increase council tax");
        expect(passage).toMatch(/^Repealed for at least some cases, and may still apply to others: 14A\. Interim increase/);
      });

      test("when a whole part is repealed, another part is read too", async () => {
        const item = (n: number, title: string) =>
          `<ContentsItem DocumentURI="http://www.legislation.gov.uk/ukpga/1988/50/section/${n}"><ContentsNumber>${n}</ContentsNumber><ContentsTitle>${title}</ContentsTitle></ContentsItem>`;
        const part = (title: string, items: string) => `<ContentsPart><ContentsTitle>${title}</ContentsTitle>${items}</ContentsPart>`;
        const notices = [1, 2, 3, 4].map((n) => item(n, `Repair notice of kind ${n}`)).join("");
        const contents = part("Repair notices", notices) + part("Tenants", item(5, "Right to have repairs carried out"));
        const section = (text: string) => () => new Response(`<Body><P1><Pnumber>5</Pnumber><Text>${text}</Text></P1></Body>`);
        answerWith({
          "/ukpga/1988/50/contents/data.xml": () => new Response(`<Legislation><Contents>${contents}</Contents></Legislation>`),
          "/section/5/": section("The landlord must carry out repairs."),
          "/section/": section(". . . . . . . . ."),
          "data.feed": feed(acts.housing),
        });
        const { passage } = await lawFor("Housing Act 1988 repairs");
        expect(passage).toMatch(/^5\. Right to have repairs carried out/);
        expect(asked.filter((url) => url.includes("/section/")).length).toBe(3);
      });

      test("a busy site is not taken for a law with no words, or a search that found nothing", async () => {
        const busy = () => new Response("", { status: 202 });
        const query = "Housing Act 1988 rent increases";
        for (const page of ["/ukpga/1988/50/contents/data.xml", "/ukpga/1988/50/section/13/data.xml"]) {
          answerWith({ ...site, [page]: busy });
          const { passage, noPassage } = await lawFor(query);
          expect(passage).toBeUndefined();
          expect(noPassage).toBe("This page could not be read.");
        }
        answerWith({ "": busy });
        expect((await search(legislationSearch, query)).error).toBeTruthy();
      });

      test("a section that only lets ministers make rules comes after one with a rule", async () => {
        const section = (text: string) => () =>
          new Response(`<Body><P1><Pnumber>1</Pnumber><Text>${text}</Text></P1></Body>`);
        answerWith({
          "/section/49D/": section("The Secretary of State may, by regulations, make provision about dismissal and pregnancy."),
          "/section/99/": section("An employee who is dismissed for pregnancy is unfairly dismissed."),
          ...site,
        });
        const { passage } = await lawFor("Can I be sacked for being pregnant under the Employment Rights Act 1996?");
        expect(passage).toMatch(/^99\. Leave for family reasons/);
      });

      for (const query of [
        "Housing Act 1988 parking permits",
        "Can I get a parking ticket cancelled under the Housing Act 1988?",
        "Consumer Rights Act 2015 speeding fines",
        "Employment Rights Act 1996 raise a grievance",
        "Can the police keep my phone under the Employment Rights Act 1996?",
        "Who fired the gun? Employment Rights Act 1996",
      ]) {
        test(`says that nothing fits: ${query}`, async () => {
          answerWith(site);
          const { passage, noPassage } = await lawFor(query);
          expect(passage).toBeUndefined();
          expect(noPassage).toBe("No part of this page fits the search words.");
        });
      }

      test("a title with only half of what is asked is not enough, unless the section has the rest", async () => {
        const sections = (text: string) => ({
          ...site,
          "/section/": () => new Response(`<Body><P1><Pnumber>1</Pnumber><Text>${text}</Text></P1></Body>`),
        });
        const query = "Housing Act 1988 pet badgers";
        answerWith(sections("Nothing of the kind."));
        expect((await lawFor(query)).passage).toBeUndefined();
        answerWith(sections("A tenant may keep badgers."));
        expect((await lawFor(query)).passage).toContain("A tenant may keep badgers.");
      });

      test.describe("a title with half of what is asked", () => {
        /** A law with these sections. Each says only what it is about, unless its text is given. */
        const lawOf = (...sections: [title: string, text?: string][]) => ({
          "/ukpga/1988/50/contents/data.xml": () =>
            new Response(
              `<Contents><ContentsTitle>Housing Act 1988</ContentsTitle>${sections
                .map(([title], i) => `<ContentsItem DocumentURI="${address(acts.housing.path)}/section/${i + 1}"><ContentsNumber>${i + 1}</ContentsNumber><ContentsTitle>${title}</ContentsTitle></ContentsItem>`)
                .join("")}</Contents>`
            ),
          ...Object.fromEntries(
            sections.map(([, text], i) => [
              `/section/${i + 1}/data.xml`,
              () => new Response(`<Body><P1><Pnumber>${i + 1}</Pnumber><Text>${text ?? "This is a rule."}</Text></P1></Body>`),
            ])
          ),
          "data.feed": feed(acts.housing),
        });
        const others: [string][] = [["Otters"], ["Herons"], ["Newts and toads"], ["Voles"]];

        for (const [what, query, sections, heading] of [
          ["is given when it is all of the title", "What counts as a badger", [["Badger"], ["Badger setts"], ["Badger watching"], ...others], "1. Badger"],
          ["is given when the word is rare in the law", "Can they refuse because it costs too much", [["Exemption where cost exceeds the limit"], ...others], "1. Exemption"],
          ["is given when it has most of the words", "Do cyclists have to stop for the police", [["Helmets for cyclists"], ["Power of police to stop vehicles"], ["Stop signs"], ["Stop notices"], ...others], "2. Power of police"],
          ["is not given when others have the word too", "social services badgers", [["Support services"], ["Day services"], ["Night services", "Social workers help."], ...others], undefined],
          ["is not given for another word with the same stem", "parking permits", [["Houses in National Parks"], ...others], undefined],
        ] as [string, string, [string, string?][], string | undefined][]) {
          test(what, async () => {
            answerWith(lawOf(...sections));
            const { passage } = await lawFor(`${query} Housing Act 1988`);
            if (heading) expect(passage).toContain(heading);
            else expect(passage).toBeUndefined();
          });
        }

        test("is not given when no law was named", async () => {
          answerWith({ "data.feed?title=": empty, ...lawOf(["Badgers in schools"], ...others) });
          expect((await lawFor("badger stolen")).passage).toBeUndefined();
          expect((await lawFor("badger schools")).passage).toContain("1. Badgers in schools");
          expect((await lawFor("badger stolen Housing Act 1988")).passage).toContain("1. Badgers in schools");
        });

        test("a section that only points to a schedule is given only for its own title", async () => {
          answerWith(lawOf(["Reasonable adjustments", "Schedule 21 (reasonable adjustments: supplementary) has effect."], ...others));
          expect((await lawFor("Housing Act 1988 reasonable adjustments")).passage).toContain("Schedule 21");
          expect((await lawFor("Housing Act 1988 badger adjustments")).passage).toBeUndefined();
        });
      });

      test("a subject is only taken for the law it is known from when nothing points elsewhere", async () => {
        for (const query of [
          "Unfair dismissal in Northern Ireland",
          "Can soldiers ask for flexible working?",
          "unfair dismissal for joining a trade union",
          "Employment Rights Act 2025 unfair dismissal",
          "armed forces redundancy pay",
        ]) {
          asked = [];
          answerWith(site);
          await search(legislationSearch, query);
          expect(searches().join(), query).not.toContain("Rights%20Act%201996");
        }
      });

      test("the law that was named doesn't share its answer with others, or wait for them", async () => {
        const scottish = { title: "Housing (Scotland) Act 1988", path: "asp/1988/43" };
        answerSlowly("/asp/1988/43/", { ...site, "data.feed?title=Housing%20Act%201988&": feed(acts.housing, scottish) });
        const before = Date.now();
        const { results } = await search(legislationSearch, "Housing Act 1988 rent increases");
        expect(Date.now() - before).toBeLessThan(2_000);
        expect(results[0].passage).toContain("13. Increases of rent");
        expect(results[1].noPassage).toBe("Another of these laws fits the search better.");
      });
    });

    test("a law whose year is set apart is still told from others", async () => {
      answerWith({ ...housingAct, "data.feed": sample("legislation-named.xml") });
      for (const query of ["Housing Act, 2004 section 21", "Housing Act (2004) section 21", "Housing Act (Northern Ireland) 1983 section 21"]) {
        const { results } = await search(legislationSearch, query);
        expect(results.map((r) => r.passage)).toEqual(Array(3).fill(undefined));
      }
      const { results } = await search(legislationSearch, "Housing Act (1988)");
      expect(results[0].noPassage).toContain("gives the name of this law");
    });

    test("a law whose name is only part of the one asked for is another law", async () => {
      const titles = ["Energy Act 2008", "Planning and Energy Act 2008"];
      const entries = titles.map((t, i) => `<entry><title>${t}</title><link href="http://www.legislation.gov.uk/ukpga/2008/${i}"/></entry>`);
      answerWith({ "data.feed": () => new Response(`<feed>${entries.join("")}</feed>`) });
      const { results } = await search(legislationSearch, "Planning and Energy Act 2008 section 1");
      expect(results.map((r) => r.title)).toEqual(titles.reverse());
      expect(results[1].noPassage).toBe("The search asks for a section of another law.");
    });

    test("never gives the article with only the law's name, unless asked for it", async () => {
      answerWith(order);
      const [plain] = (await search(legislationSearch, "landlord repairing obligations 1988 specified")).results;
      expect(plain.passage ?? "").not.toContain("may be cited as");
      expect(asked.some((url) => url.includes("/article/1/"))).toBe(false);
      for (const query of [
        "when did the landlord repairing order come into force",
        "Landlord’s Repairing Obligations (Specified Rent) (Scotland) (No. 2) Order 1988 article 1",
      ]) {
        const [result] = (await search(legislationSearch, query)).results;
        expect(result.passage, query).toContain("This Order may be cited as");
      }
    });

    test("nor a section headed as one", async () => {
      answerWith({ ...housingAct, "data.feed": sample("legislation-named.xml"), "/section/141/data.xml": sample("legislation-named-section.xml") });
      expect((await search(legislationSearch, "short title extent")).results[0].passage).toMatch(/^[^]*141\. Short title/);
      expect((await search(legislationSearch, "title extent")).results[0].noPassage).toContain("No part of this page fits");
    });

    test("small claims court fees gives the Fees part of the GOV.UK page", async () => {
      answerWith({ ...govUk, [GUIDE]: sample("govuk-page-claim.json") });
      const { results } = await search(govGuidanceSearch, "small claims court fees");
      expect(results[0].passage).toMatch(/^Fees\nYou must pay a fee when you make your claim/);
      expect(results[0].passage).toContain("Up to £300 | £35");
      const mediation = await search(govGuidanceSearch, "small claims mediation");
      expect(mediation.results[0].passage).toMatch(/^Resolve your claim through mediation/);
    });
  });

  test("keeps the cells of a table in a law apart", async () => {
    const table = `<Body><P1><Pnumber>11</Pnumber><P1para><Text>The notice periods are—</Text><Tabular><table xmlns="http://www.w3.org/1999/xhtml">
      <tr><th>Length of lease</th><th>Notice</th><th>Note</th></tr>
      <tr><td><Text>Under 1 year</Text></td> <td><Text>1 week</Text></td><td/></tr></table></Tabular></P1para></P1></Body>`;
    answerWith({ ...law, [CONTENTS]: sample("legislation-contents.xml"), [SECTION]: () => new Response(table) });
    const { results } = await search(legislationSearch, "short lease repairs");
    expect(results[0].passage).toBe(
      "11. Repairing obligations in short leases\nThe notice periods are—\nLength of lease | Notice | Note\nUnder 1 year | 1 week |"
    );
  });

  test("does not wait for a slow page, and keeps what the others gave", async () => {
    answerSlowly(OTHER, { ...govUk, [GUIDE]: sample("govuk-page-guide.json") });
    const start = Date.now();
    const answer = await search(govGuidanceSearch, "court claim fees");
    expect(Date.now() - start).toBeLessThan(4500);
    expect(answer.error).toBeUndefined();
    expect(answer.results[0].passage).toContain("Up to £300 | £35");
    expect(answer.results[1].noPassage).toBe("This page took too long to read.");
  });

  test("a law whose contents don't come in time says so, not that nothing in it fits", async () => {
    answerSlowly(CONTENTS, law);
    const { results } = await search(legislationSearch, "short lease repairs");
    expect(results[0].noPassage).toBe("This page took too long to read.");
  });

  test("a page whose text stops halfway counts as slow", async () => {
    const stalled = () =>
      new Response(new ReadableStream({ start: (c) => c.enqueue(new TextEncoder().encode("{")) }));
    answerWith({ ...govUk, [GUIDE]: stalled, [OTHER]: stalled });
    const { results } = await search(govGuidanceSearch, "court claim fees");
    expect(results[0].noPassage).toBe("This page took too long to read.");
  });

  for (const [what, page] of [
    ["fails", status(500)],
    ["is not what was expected", () => new Response("<html>Sorry</html>")],
    ["is too large", () => new Response(`{"a":"${"x".repeat(2_000_000)}"}`)],
  ] as const) {
    test(`a page that ${what} loses only its passage`, async () => {
      answerWith({ ...govUk, [GUIDE]: page, [OTHER]: sample("govuk-page-body.json") });
      const answer = await search(govGuidanceSearch, "court claim fees");
      expect(answer.error).toBeUndefined();
      expect(answer.resultCount).toBe(2);
      expect(answer.results[0].noPassage).toBe("This page could not be read.");
      expect(answer.results[0].summary).toContain("small claims court");
      expect(answer.results[1].passage).toContain("Deadline");
    });
  }

  test("follows redirects within the two sites only", async () => {
    answerWith({
      ...govUk,
      [GUIDE]: redirect("/api/content/moved"),
      "/api/content/moved": sample("govuk-page-guide.json"),
      [OTHER]: redirect("https://www.gov.uk.example.com/page"),
      "example.com": sample("govuk-page-guide.json"),
    });
    const { results } = await search(govGuidanceSearch, "court claim fees");
    expect(results[0].passage).toContain("Up to £300 | £35");
    expect(results[1].noPassage).toBe("This page could not be read.");
    expect(asked.filter((url) => url.includes("example.com"))).toEqual([]);

    answerWith({ ...govUk, "/api/content/": redirect("/api/content/again") });
    asked = [];
    expect((await search(govGuidanceSearch, "court claim fees")).results[0].passage).toBeUndefined();
    expect(asked.length).toBeLessThan(10);
  });

  test("opens no page on another site, and only the first three", async () => {
    const links = ["https://www.example.com/a", "//www.nhs.uk/b", "/c", "/d", "/e"];
    const found = { results: links.map((link) => ({ title: "Fees", link, description: "" })) };
    answerWith({ "search.json": () => Response.json(found), "/api/content/": sample("govuk-page-body.json") });
    const { results } = await search(govGuidanceSearch, "letter fees");
    expect(asked.slice(1)).toEqual(["https://www.gov.uk/api/content/c"]);
    expect(results.map((r) => r.noPassage)).toEqual([
      ...Array(2).fill("This page was not opened."),
      undefined,
      ...Array(2).fill("This page was not opened."),
    ]);
  });

  test("a long page gives one passage within the limit, cut at whole lines", async () => {
    const lines = Array.from({ length: 200 }, (_, i) => `<p>Line ${i} says something about parking in the street.</p>`);
    lines[150] = "<p>The permit deadline is 28 days.</p>";
    const body = `<h2>Parking</h2>${lines.join("")}`;
    answerWith({ ...govUk, "/api/content/": () => Response.json({ title: "", details: { body } }) });
    const { results } = await search(govGuidanceSearch, "permit deadline");
    expect(results[0].passage).toMatch(/^Parking\nThe permit deadline is 28 days\.\nLine 151 [^]*\n…$/);
    expect(results[0].passage!.length).toBeLessThanOrEqual(CHAT_LIMITS.passageChars);

    const endless = `<p>permit deadline ${"word ".repeat(2000)}</p>`;
    answerWith({ ...govUk, "/api/content/": () => Response.json({ details: { body: endless } }) });
    const long = (await search(govGuidanceSearch, "permit deadline")).results[0].passage!;
    expect(long.length).toBeLessThanOrEqual(CHAT_LIMITS.passageChars);
    expect(long.endsWith("…")).toBe(true);
  });

  test("news results are the feed's title, summary and link only", async () => {
    answerWith({ "": sample("bbc-top.xml") });
    const { results } = await search(bbcNewsSearch, "news");
    expect(results.length).toBeGreaterThan(0);
    for (const result of results) {
      expect(Object.keys(result).sort()).toEqual(["published", "source", "summary", "title", "url"]);
    }
    expect(asked.every((url) => url.startsWith("https://feeds.bbci.co.uk/"))).toBe(true);
  });

  test("an answer with very many searches loses its passages, not the conversation", () => {
    const call = (i: number) => ({
      state: "result",
      toolCallId: `call_${i}`,
      toolName: "gov_guidance_search",
      args: { query: "fees" },
      result: {
        results: Array.from({ length: 5 }, () => ({
          title: "Fees",
          url: "https://www.gov.uk/fees",
          summary: "x".repeat(200),
          passage: "y".repeat(CHAT_LIMITS.passageChars),
        })),
      },
    });
    const ask = (count: number) =>
      parseMessages(
        [
          { role: "user", content: "Fees?" },
          { role: "assistant", content: "", toolInvocations: Array.from({ length: count }, (_, i) => call(i)) },
          { role: "user", content: "Why?" },
        ],
        ["gov_guidance_search"]
      );
    expect(JSON.stringify(ask(5))).toContain("yyy");
    const many = ask(50);
    expect(many.ok).toBe(true);
    expect(JSON.stringify(many)).not.toContain("yyy");
    expect(JSON.stringify(many)).toContain("xxx");
  });
});
