import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { CHAT_LIMITS } from "../src/lib/chat-limits";
import { goneLine, isAmongGone, isDead, lawLine, readStanding } from "../src/lib/repealed";
import { legislationSearch, planningLawSearch } from "../src/lib/tools";

// Laws that are no longer the law. The legislation-gone-* samples are cut down from real pages seen in
// December 2026. Nothing reaches the network.

const fixture = (name: string) => readFileSync(path.join(__dirname, "fixtures", `legislation-gone-${name}.xml`), "utf8");

/** A page as it arrives, in pieces of this many bytes */
function inPieces(text: string, size: number): Response {
  const bytes = new TextEncoder().encode(text);
  let at = 0;
  return new Response(
    new ReadableStream({
      pull(controller) {
        if (at >= bytes.length) return controller.close();
        controller.enqueue(bytes.subarray(at, (at += size)));
      },
    })
  );
}

const DOTS = ". . . . . . . . . .";
const group = (number: string, text: string, tag = "", numberTag = "") =>
  `<P1group${tag}><Title>On otters</Title><P1 DocumentURI="http://www.legislation.gov.uk/ukpga/2001/1/section/${number}" id="section-${number}"><Pnumber${numberTag}>${number}</Pnumber><P1para><Text>${text}</Text></P1para></P1></P1group>`;
const note = (text: string, id = "n1") => `<Commentary id="${id}" Type="F"><Para><Text>${text}</Text></Para></Commentary>`;
const law = (sections: string, notes = "", extent = "E+W+S+N.I.") =>
  `<Legislation RestrictExtent="${extent}"><Primary><Body>${sections}</Body></Primary><Commentaries>${notes}</Commentaries></Legislation>`;

const line = async (xml: string, title = "Otter Act 2001", url = "https://www.legislation.gov.uk/ukpga/2001/1/2026-01-01") =>
  lawLine(title, url, await readStanding(new Response(xml)));

test.describe("what is said of a whole law", () => {
  const LEGAL_AID = "Most of this Act has been repealed: 47 of its 50 sections. Only sections 33, 44 and 47 are left.";
  const DISABILITY =
    "This Act has been repealed in England, Wales and Scotland, by the Equality Act 2010. What is left of it may still apply in Northern Ireland.";

  for (const [name, said] of [
    ["law", LEGAL_AID],
    ["law-by-act", "Most of this Act has been repealed, by the Data Protection Act 2018: 5 of its 6 sections. Only section 62 is left."],
    ["law-places", DISABILITY],
  ]) {
    test(`a real one: ${said}`, async () => {
      expect(await line(fixture(name))).toBe(said);
      // Wherever its pieces are split
      const whole = await readStanding(new Response(fixture(name)));
      for (const size of [7, 1000, 4096]) expect(await readStanding(inPieces(fixture(name), size))).toEqual(whole);
    });
  }

  const stands = group("1", "Otters may swim.");
  const gone = (number: string, tag = "") => group(number, DOTS, tag);
  for (const [what, xml, said] of [
    ["all sections gone", law(gone("1") + gone("2")), "All the sections of this Act have been repealed."],
    ["the Act repealed, with a note", law(gone("1"), note("Act repealed (1.10.2010) by Badger Act 2010 (c. 1), s. 2")), "This Act has been repealed, by the Badger Act 2010."],
    ["half of it", law(stands + gone("2")), ""],
    ["none of it", law(stands), ""],
    ["a note that isn't on all of it", law(stands, note("S. 3 repealed (1.10.2010) by Badger Act 2010 (c. 1)")), ""],
    ["a repeal that hasn't started", law(stands, note("Act repealed (1.10.2099) by Badger Act 2010 (c. 1)")), ""],
    ["a repeal with no date", law(stands, note("Act repealed (prosp.) by Badger Act 2010 (c. 1)")), ""],
    ["a repeal for some purposes", law(stands, note("Act repealed (1.10.2010 for certain purposes) by Badger Act 2010 (c. 1)")), ""],
    ["a repeal in part", law(stands, note("Act repealed in part (1.10.2010) by Badger Act 2010 (c. 1)")), ""],
    [
      "words kept for some cases",
      law(group("1", '<Repeal RetainText="true">Otters may swim.</Repeal>'), note("Act repealed (1.10.2010) by Badger Act 2010 (c. 1)")),
      "This Act has been repealed, by the Badger Act 2010. The site still gives 1 of its 1 sections, which may apply to some cases.",
    ],
    [
      "a repeal for each place it is for",
      law(gone("1"), note("Act repealed (E.W.) (1.10.2010) by Badger Act 2010 (c. 1)") + note("Act repealed (S.) (1.10.2012) by Badger (Scotland) Act 2012 (asp 1)", "n2"), "E+W+S"),
      "This Act has been repealed.",
    ],
    ["several sections listed as one", law(group("1", DOTS, "", ' PuncAfter="—5."') + group("6", DOTS, "", ' PuncAfter=", 7."') + group("8", "Otters.")), "Most of this Act has been repealed: 7 of its 8 sections. Only section 8 is left."],
    ["a number that can't be counted", law(group("1", DOTS, "", ' PuncAfter="—5A."') + gone("6") + group("8", "Otters.")), "Most of this Act has been repealed. Only section 8 is left."],
    // The page has nothing in it, and nothing to say why.
    ["an empty section without a mark", law(group("1", "")), ""],
    ["an empty section with a note", law(group("1", '<CommentaryRef Ref="n1"/>'), note("S. 1 repealed (1.4.2000) by 1999 c. 22, s. 106")), "All the sections of this Act have been repealed."],
    ["a section that stands somewhere else", law(gone("1", ' RestrictExtent="E+W" AltVersionRefs="v1"')), ""],
    ["repealed words that it puts in another law", law(group("1", `In section 5 put <BlockAmendment>${gone("5")}${gone("6")}</BlockAmendment>`)), ""],
    ["an old law whose page says nothing of repeals", law(stands), ""],
  ] as const) {
    test(what, async () => expect(await line(xml)).toBe(said));
  }

  test("a title that says so is enough", () => {
    const PAGE = "https://www.legislation.gov.uk/ukpga/1984/35/2000-03-01";
    expect(lawLine("Data Protection Act 1984 (repealed 1.3.2000)", PAGE, null)).toBe("This Act was repealed on 1 March 2000.");
    expect(lawLine("Race Relations Act 1976 (Repealed)", PAGE, null)).toBe("This Act has been repealed.");
    expect(lawLine("The Otter Order 1999 (revoked)", "https://www.legislation.gov.uk/uksi/1999/1", null)).toBe("This law has been revoked.");
    expect(lawLine("Otter Act 1984 (repealed 1.3.2099)", PAGE, null)).toBe("This Act is due to be repealed on 1 March 2099.");
    expect(lawLine("Theft Act 1968", "https://www.legislation.gov.uk/ukpga/1968/60/2013-05-28", null)).toBe("");
  });

  test("one with only its first text isn't called repealed", () => {
    const said = lawLine("Legal Aid Act 1974", "https://www.legislation.gov.uk/ukpga/1974/4/enacted", null);
    expect(said).toBe("The site has this Act only as it was first passed, so it may have been changed or repealed since.");
    // Most orders and regulations are never brought up to date there.
    expect(lawLine("The Otter Order 1999", "https://www.legislation.gov.uk/uksi/1999/1/made", null)).toBe("");
  });

  test("one that is far too long says nothing, and isn't read to its end", async () => {
    let sent = 0;
    const piece = new TextEncoder().encode(group("1", DOTS).padEnd(100_000));
    const res = new Response(new ReadableStream({ pull: (c) => (sent++, c.enqueue(piece)) }));
    expect(await readStanding(res)).toBeNull();
    expect(sent).toBeLessThan(80);
  });

  test("an Act that its own notes repeal, but for a section, is dead, and one that lost most sections isn't", async () => {
    const read = async (name: string) => isDead((await readStanding(new Response(fixture(name))))!);
    expect(await read("law-by-act")).toBe(true);
    expect(await read("law")).toBe(false);
    expect(await read("law-places")).toBe(false);
  });
});

test.describe("what is said of one section", () => {
  test("real ones", () => {
    expect(goneLine(fixture("section"), "Section 15 of this Act")).toBe("Section 15 of this Act has been repealed, and its words are no longer given.");
    expect(goneLine(fixture("by-act"), "Section 7 of this Act")).toBe(
      "Section 7 of this Act has been repealed, by the Data Protection Act 2018, and its words are no longer given."
    );
  });

  test("the law that did it is only named when the note has its whole name", () => {
    const by = (text: string) => goneLine(law(group("1", '<CommentaryRef Ref="n1"/>'), note(text)), "It");
    expect(by("S. 1 repealed (N.I.) (1.10.2004) by The Otter Act 1995 (Amendment) Regulations 2003 (S.I. 2003/1)")).toBe("It has been repealed, and its words are no longer given.");
    expect(by("S. 1 repealed (1.10.2004) by Badger Act 2003 (c. 1), ss. 1(2)(b), 2")).toBe("It has been repealed, by the Badger Act 2003, and its words are no longer given.");
    expect(by("S. 1 expired (1.10.2004) by virtue of s. 9")).toBe("It is no longer in force, and its words are no longer given.");
  });

  test("nothing when it has words, or nothing says why it has none", () => {
    expect(goneLine(law(group("1", "Otters.")), "It")).toBeNull();
    expect(goneLine(law(group("1", '<Repeal RetainText="true">Otters.</Repeal>')), "It")).toBeNull();
    expect(goneLine(law(group("1", "")), "It")).toBeNull();
    expect(goneLine(law(group("1", `${DOTS}<Image ResourceRef="r1"/>`)), "It")).toBeNull();
  });

  test("one that has other words for another place says where it is repealed", () => {
    const page = `<Legislation><Body>${group("1", DOTS, ' RestrictExtent="E+W+S" AltVersionRefs="v1"')}</Body><Versions><Version id="v1">${group("1", "Otters.")}</Version></Versions></Legislation>`;
    expect(goneLine(page, "It")).toBe("It has been repealed in England, Wales and Scotland, but the site has another version of it for elsewhere in the UK.");
  });

  test("a number among several listed as one", () => {
    const among = (number: string, entry: string, title = DOTS) => isAmongGone(number, { number: entry, title });
    expect(["25", "30", "35"].map((n) => among(n, "25—35"))).toEqual([true, true, true]);
    expect(["24", "36", "25A"].map((n) => among(n, "25—35"))).toEqual([false, false, false]);
    expect(["6", "7", "8"].map((n) => among(n, "6, 7"))).toEqual([true, true, false]);
    expect(among("6", "6, 7", "Otters")).toBe(false);
  });
});

test.describe("a search", () => {
  const LEGAL_AID = "/ukpga/1988/34";
  const MOSTLY = "Most of this Act has been repealed: 47 of its 50 sections. Only sections 33, 44 and 47 are left.";
  const SECTION_15 = `${MOSTLY} Section 15 of this Act has been repealed, and its words are no longer given.`;
  const entry = (title: string, address: string) => `<entry><title>${title}</title><link href="http://www.legislation.gov.uk${address}"/></entry>`;
  const contents = (address: string, ...items: [number: string, title: string][]) =>
    `<Contents>${items.map(([n, title]) => `<ContentsItem DocumentURI="http://www.legislation.gov.uk${address}/section/${n}"><ContentsNumber>${n}</ContentsNumber><ContentsTitle>${title}</ContentsTitle></ContentsItem>`).join("")}</Contents>`;
  const section44 = /<P1group\b(?:(?!<\/P1group>)[\s\S])*id="section-44"[\s\S]*?<\/P1group>/.exec(fixture("law"))![0];

  const realFetch = globalThis.fetch;
  let asked: string[] = [];
  test.beforeEach(() => (asked = []));
  test.afterEach(() => {
    globalThis.fetch = realFetch;
  });

  /** Answers each request with the first entry whose text is in the address, and with 404 otherwise. */
  function answerWith(answers: Record<string, string | (() => Response | Promise<Response>)>) {
    globalThis.fetch = async (input) => {
      asked.push(String(input));
      const found = Object.entries(answers).find(([part]) => String(input).includes(part))?.[1];
      return found === undefined ? new Response("", { status: 404 }) : typeof found === "string" ? new Response(found) : found();
    };
  }
  const legalAid = {
    "data.feed": `<feed>${entry("Legal Aid Act 1988", `${LEGAL_AID}/2013-04-01`)}</feed>`,
    [`${LEGAL_AID}/contents/`]: contents(LEGAL_AID, ["15", "Availability of civil legal aid."], ["44", "Scottish provisions."]),
    [`${LEGAL_AID}/section/15/`]: fixture("section"),
    [`${LEGAL_AID}/section/44/`]: `<Legislation><Body>${section44}</Body></Legislation>`,
    [`${LEGAL_AID}/data.xml`]: fixture("law"),
  };
  type Found = { results: { title: string; passage?: string; noPassage?: string }[] };
  const search = (tool: { execute?: unknown }, query: string) =>
    (tool.execute as (args: { query: string }, options: object) => Promise<Found>)({ query }, {});

  for (const [mode, tool] of [["justice", legislationSearch], ["planning", planningLawSearch]] as const) {
    for (const [query, said] of [
      ["Legal Aid Act", MOSTLY],
      ["Legal Aid Act 1988", MOSTLY],
      ["What does section 15 of the Legal Aid Act say?", SECTION_15],
      ["Legal Aid Act 1988 section 15", SECTION_15],
      ["Legal Aid Act 1988 civil", `${MOSTLY} Section 15 of this Act (“Availability of civil legal aid”) has been repealed, and its words are no longer given.`],
      ["Legal Aid Act 1988 submarines", MOSTLY],
      ["Legal Aid Act 1988 schedule 9", `${MOSTLY} This law has no Schedule 9.`],
    ]) {
      test(`in the ${mode} mode, "${query}" says that it is repealed`, async () => {
        answerWith(legalAid);
        const { results } = await search(tool, query);
        expect(results.map((r) => [r.title, r.noPassage])).toEqual([["Legal Aid Act 1988", said]]);
      });
    }
  }

  test("a section that still stands gives its text, after what is said of the rest", async () => {
    answerWith(legalAid);
    const { passage } = (await search(legislationSearch, "Legal Aid Act 1988 section 44")).results[0];
    expect(passage).toMatch(/^Most of this Act has been repealed: 47 .* are left\. The part given here is not marked as repealed\.\n44\. Scottish provisions\.\n.*Legal Aid \(Scotland\) Act 1986/);
    expect(passage!.length).toBeLessThanOrEqual(CHAT_LIMITS.passageChars);
  });

  test("one that the contents list with others is repealed too", async () => {
    const ACT = "/ukpga/Eliz2/7-8/72";
    answerWith({ "data.feed": `<feed>${entry("Mental Health Act 1959", ACT)}</feed>`, [`${ACT}/contents/`]: fixture("contents") });
    expect((await search(legislationSearch, "Mental Health Act 1959 section 25")).results[0].noPassage).toBe(
      "Section 25 of this Act has been repealed, and its words are no longer given."
    );
  });

  test("a law with the site's mark in its title is still the one that was named", async () => {
    const ACT = "/ukpga/1984/35";
    answerWith({
      "data.feed": `<feed>${entry("Otter Act 1984 (repealed 1.3.2000)", ACT)}</feed>`,
      [`${ACT}/section/1/`]: `<Legislation><Body>${group("1", "Otters may swim.")}</Body></Legislation>`,
    });
    expect((await search(legislationSearch, "Otter Act 1984 section 1")).results[0].passage).toBe("This Act was repealed on 1 March 2000.\n1. On otters\nOtters may swim.");
  });

  test("a law that stands is given as before, even when it can't be read whole", async () => {
    const ACT = "/ukpga/1968/60";
    for (const whole of [law(group("1", "Otters.")), () => new Response("", { status: 500 }), () => new Promise<Response>(() => {})]) {
      answerWith({
        "data.feed": `<feed>${entry("Theft Act 1968", ACT)}</feed>`,
        [`${ACT}/section/1/`]: `<Legislation><Body>${group("1", "Otters may swim.")}</Body></Legislation>`,
        [`${ACT}/data.xml`]: whole,
      });
      expect((await search(legislationSearch, "Theft Act 1968 section 1")).results[0].passage).toBe("1. On otters\nOtters may swim.");
    }
  });

  test.describe("for an Act named without its year", () => {
    const [NEW, OLD, OLDER] = ["/ukpga/2010/1", "/ukpga/1998/1", "/ukpga/1996/1"];
    const standing = law(group("1", "Otters may swim."));
    const titles = async (acts: string[], pages: Record<string, string>) => {
      answerWith({ "primary/data.feed": `<feed>${acts.join("")}</feed>`, "data.feed": "<feed/>", ...pages });
      return (await search(legislationSearch, "Otter Act")).results.map((r) => r.title);
    };
    const both = [entry("Otter Act 2010", NEW), entry("Otter Act 1998", OLD)];

    test("one that its own page marks as repealed doesn't count as standing", async () => {
      expect(await titles(both, { [`${NEW}/data.xml`]: standing, [`${OLD}/data.xml`]: fixture("law-by-act") })).toEqual(["Otter Act 2010"]);
    });
    test("two that stand, or that can't be read, leave it open", async () => {
      expect(await titles(both, { [`${NEW}/data.xml`]: standing, [`${OLD}/data.xml`]: standing })).toEqual([]);
      expect(await titles(both, {})).toEqual([]);
    });
    test("only a choice between a few has their pages opened", async () => {
      await titles([both[0]], {});
      expect(asked.filter((url) => url.includes("/ukpga/2010/1/data.xml"))).toHaveLength(1);
      asked = [];
      await titles(Array.from({ length: 5 }, (_, i) => entry(`Otter Act ${2001 + i}`, `/ukpga/${2001 + i}/1`)), {});
      expect(asked.filter((url) => url.endsWith("/1/data.xml"))).toEqual([]);
    });
    test("an old name gives the old Act, and says what repealed it", async () => {
      const old = [entry("Otter Act 1998 (repealed)", OLD), entry("Otter Act 1968", "/ukpga/1968/1/enacted")];
      expect(await titles(old, { [`${OLD}/data.xml`]: law(group("1", DOTS), note("Act repealed (1.10.2010) by Badger Act 2010 (c. 1), s. 2")) })).toEqual(["Otter Act 1998 (repealed)"]);
      const { results } = await search(legislationSearch, "Otter Act");
      expect(results[0].noPassage).toBe("This Act has been repealed, by the Badger Act 2010.");
    });
    test("two of an old name leave it open", async () => {
      expect(await titles([entry("Otter Act 1998 (repealed)", OLD), entry("Otter Act 1996 (repealed)", OLDER)], {})).toEqual([]);
    });
  });
});
