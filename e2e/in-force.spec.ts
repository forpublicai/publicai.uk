import { expect, test } from "@playwright/test";
import { startMark } from "../src/lib/in-force";

// What the notes on a section come to. The notes are in the words of real ones on legislation.gov.uk,
// on a made-up section 5. The pages in tools.spec.ts are real.

const ADDRESS = "http://www.legislation.gov.uk/ukpga/2020/1/section/5";

interface Page {
  /** Notes at the number of the section */
  notes?: string[];
  /** Notes on what was put in with its number, or with that of a subsection */
  insertions?: string[];
  insertedInTwo?: string[];
  status?: string;
  /** The mark on the part of the law around it */
  above?: string;
  extent?: string;
  metadata?: string;
}

/** A page with a section 5 of three subsections, where (2) has the items (a), with (i) and (ii), and (b). */
function page({ notes = [], insertions = [], insertedInTwo = [], status, above, extent = "E+W", metadata = "" }: Page): string {
  const mark = (value?: string) => (value ? ` Status="${value}"` : "");
  const commentaries = [
    ...notes.map((text, i) => ["I", `i${i}`, text]),
    ...[...insertions, ...insertedInTwo].map((text, i) => ["F", `f${i}`, text]),
  ];
  const putIn = (texts: string[], from: number, number: string) =>
    texts.reduce((inner, _, i) => `<Addition CommentaryRef="f${from + i}">${inner}</Addition>`, number);
  const p = (level: number, id: string, number: string, inside: string) =>
    `<P${level} id="section-5${id}" DocumentURI="${ADDRESS}${id.replaceAll("-", "/")}"><Pnumber>${number}</Pnumber><P${level}para>${inside}</P${level}para></P${level}>`;
  const text = (words: string) => `<Text>${words}</Text>`;
  return `<Legislation><Part id="part-1" DocumentURI="${ADDRESS.replace("section/5", "part/1")}" RestrictExtent="${extent}"${mark(above)}><Number>Part 1</Number>
    <P1group${mark(status)}><Title>A title</Title>${p(
      1, "", notes.map((_, i) => `<CommentaryRef Ref="i${i}"/>`).join("") + putIn(insertions, 0, "5"),
      p(2, "-1", "1", text("One.")) +
        p(2, "-2", putIn(insertedInTwo, insertions.length, "2"),
          text("Two:") + p(3, "-2-a", "a", text("either") + p(4, "-2-a-i", "i", text("this")) + p(4, "-2-a-ii", "ii", text("that"))) + p(3, "-2-b", "b", text("or not."))) +
        p(2, "-3", "3", text("Three.") + `<BlockAmendment><P1group Status="Prospective"><P1><Pnumber>9</Pnumber></P1></P1group></BlockAmendment>`)
    )}</P1group></Part><Commentaries>${commentaries
      .map(([type, id, words]) => `<Commentary id="${id}" Type="${type}"><Para><Text>${words}</Text></Para></Commentary>`)
      .join("")}</Commentaries></Legislation><ukm:Starts>${metadata}</ukm:Starts>`;
}

const NOT_AT_FIRST = "S. 5 not in force at Royal Assent, see s. 159(3)";
const SOME = "in force only in part or for some cases";
const listed = (provisions: string, refs: string, date: string, limits = 'Qualification="wholly in force"') =>
  `<ukm:UnappliedEffect Type="coming into force" AffectedProvisions="${provisions}"><ukm:AffectedProvisions>${refs}</ukm:AffectedProvisions><ukm:InForceDates><ukm:InForce Date="${date}" ${limits}/></ukm:InForceDates></ukm:UnappliedEffect>`;
const WHOLE = '<ukm:Section Ref="section-5">s. 5</ukm:Section>';

test.describe("in force, so nothing is said", () => {
  for (const [what, given] of Object.entries<Page>({
    "without notes": {},
    "at one date": { notes: [NOT_AT_FIRST, "S. 5 in force at 6.1.2026 by S.I. 2026/3, reg. 2(11)"] },
    "at Royal Assent": { notes: ["S. 5 in force at Royal Assent, see s. 159(1)(a)"] },
    "for some purposes, then for the rest": {
      notes: [NOT_AT_FIRST, "S. 5 in force at 10.1.2024 for specified purposes by S.I. 2023/1420, reg. 2", "S. 5 in force at 1.4.2024 in so far as not already in force by S.I. 2023/1420, reg. 3(b)"],
    },
    "each subsection at its own date": {
      notes: [NOT_AT_FIRST, "S. 5(1)(2)(a)(i) in force at 1.1.2020 by S.I. 2020/1, art. 2", "S. 5(2)(a)(ii)(b) in force at 1.1.2021 by S.I. 2020/2, art. 2", "S. 5(3) in force at 1.1.2022 by S.I. 2021/3, art. 2"],
    },
    "all but one item, then that": {
      notes: [NOT_AT_FIRST, "S. 5 (except s. 5(2)(a)) in force at 20.8.2025 by S.I. 2025/904, reg. 2(r)", "S. 5(2)(a) in force at 30.9.2025 by S.I. 2025/1015, reg. 2(a)"],
    },
    "in one note with its history": {
      notes: ["S. 5 wholly in force at 1.1.2005; s. 5 not in force at Royal Assent see s. 87(3); s. 5(1) in force for certain purposes at 30.11.2002 by S.I. 2002/2812, art. 2(d)(e)"],
    },
    "in both of its countries": {
      notes: [NOT_AT_FIRST, "S. 5 in force at 6.4.2006 for E. by S.I. 2006/1060, art. 2", "S. 5 in force at 16.6.2006 for W. by S.I. 2006/1535, art. 2"],
    },
    "put in, and then the rest": { insertions: ["S. 5 inserted (1.9.2002 for specified purposes, 6.4.2003 in so far as not already in force) by 2002 c. 22, s. 1"] },
    "put in, otherwise later": { insertions: ["Ss. 4-6 inserted (2.7.1998 for specified purposes and otherwise 2.7.1999) by 1998 c. 23, s. 1"] },
    "with a replacement to come": { notes: ["S. 5 in force at 14.10.1991 by S.I. 1991/828, art. 3(2)"], insertions: ["S. 5 substituted (prosp.) by 2008 c. 23, s. 8(2)"] },
    // Part 1 of a law can be marked, when parts of it have already started.
    "in a part that is marked": { above: "Prospective", notes: ["S. 5 in force at Royal Assent, see s. 240(4)(a)"] },
    "with only words changed for some purposes": { insertions: ["Words in s. 5 substituted (1.5.2026 for specified purposes) by 2025 c. 26, s. 3"] },
    "listed late, but started": { notes: [NOT_AT_FIRST], metadata: listed("s. 5", WHOLE, "2025-11-03") },
    "with a later start of another section": { metadata: listed("s. 6", '<ukm:Section Ref="section-6">s. 6</ukm:Section>', "2999-01-01") },
  })) {
    test(what, () => expect(startMark(page(given), ADDRESS)).toBe(""));
  }
});

for (const [what, given, mark] of [
  ["marked by the site", { status: "Prospective", notes: [NOT_AT_FIRST] }, "Not in force yet, with no start date given: "],
  ["not marked, and no start given", { notes: [NOT_AT_FIRST] }, "Not shown as in force yet, with no start date given: "],
  ["with a listed start", { status: "Prospective", notes: [NOT_AT_FIRST], metadata: listed("s. 5", WHOLE, "2999-04-01") }, "Not in force yet, due to start on 1 April 2999: "],
  [
    "with a listed start for some, among sections",
    { status: "Prospective", metadata: listed("ss. 4-6", '<ukm:SectionRange Start="section-4" End="section-6"><ukm:Section Ref="section-4"/><ukm:Section Ref="section-6"/></ukm:SectionRange>', "2999-04-01", 'Qualification="for E. for specified purposes"') },
    "Not in force yet, due to start for some cases or in part in England on 1 April 2999: ",
  ],
  [
    "marked, though it has started",
    { status: "Prospective", insertions: ["S. 5 inserted (29.6.2021) by 2021 c. 11, s. 50(2)(v)"] },
    "Marked as not in force yet, but with a start date that has passed (29 June 2021), so it may be in force: ",
  ],
  [
    "marked, and put in beside one that has started",
    { status: "Prospective", insertions: ["Ss. 5, 5B inserted (27.12.2025 for the insertion of s. 5B for specified purposes) by 2025 c. 26, s. 100(5)"] },
    "Not in force yet, with no start date given: ",
  ],
  ["for some purposes", { notes: [NOT_AT_FIRST, "S. 5 in force at 6.1.2026 for specified purposes by S.I. 2026/3, reg. 2"] }, `${SOME[0].toUpperCase()}${SOME.slice(1)}. This page doesn't say which: `],
  ["put in for some purposes", { insertions: ["Pt. 1 inserted (6.4.2010 for certain purposes and otherwise prosp.) by 2009 c. 22, ss. 40(2), 269(4)"] }, "In force only in part or for some cases. This page doesn't say which: "],
  ["at several dates for some purposes", { notes: [NOT_AT_FIRST, "S. 5 in force for certain further purposes at 1.1.2001, 1.2.2001 and 1.3.2001 by S.I. 2001/1"] }, "In force only in part or for some cases. This page doesn't say which: "],
  ["partly, in an old note", { notes: ["S. 5 partly in force; s. 5 not in force at Royal Assent see s. 216; s. 5(3) in force for certain purposes at 4.8.2010 by S.I. 2010/1966, art. 2; s. 5(1)(2) wholly in force and s. 5(3) in force for certain further purposes at 1.10.2010 by S.I. 2010/2317"] }, `Not all in force: (3) ${SOME}. This page doesn't say which: `],
  ["some subsections only", { notes: [NOT_AT_FIRST, "S. 5(1)-(2) in force at 6.1.2026 by S.I. 2026/3, reg. 2"] }, "Not all in force: (3) not shown as in force yet, with no start date given: "],
  ["one part of an item only", { notes: [NOT_AT_FIRST, "S. 5(1)(2)(a)(i)(b)(3) in force at 10.1.2024 by S.I. 2023/1420, reg. 2"] }, `Not all in force: (2) ${SOME}. This page doesn't say which: `],
  ["one subsection put in for some purposes", { insertedInTwo: ["S. 5(2) inserted (6.1.2026 for specified purposes) by 2025 c. 36, s. 9(4)"] }, `Not all in force: (2) ${SOME}. This page doesn't say which: `],
  ["in one of its countries", { notes: [NOT_AT_FIRST, "S. 5 in force at 6.4.2006 for E. by S.I. 2006/1060, art. 2"] }, "In force in England, not shown as in force in Wales: "],
  [
    "different in each country",
    { extent: "E+W+S", notes: ["S. 5 in force at 1.4.2018 for S. by S.S.I. 2017/403, art. 2(1)", "S. 5 in force at 31.3.2021 for specified purposes for W. by S.I. 2021/298, art. 2(a)"] },
    `In force in Scotland, ${SOME} in Wales, not shown as in force in England. This page doesn't say which: `,
  ],
  [
    "regulations with several start dates",
    { metadata: '<ukm:ComingIntoForce><ukm:DateTime Date="2020-01-01"/><ukm:DateTime Date="2999-01-01"/></ukm:ComingIntoForce>' },
    "Some of this law is only due to start on 1 January 2999, and this page doesn't say which parts: ",
  ],
] as [string, Page, string][]) {
  test(`not wholly in force: ${what}`, () => expect(startMark(page(given), ADDRESS)).toBe(mark));
}

test("a page without a section says nothing", () => {
  expect(startMark("")).toBe("");
  expect(startMark("<Body><P1><Pnumber>21</Pnumber><Text>The county court.</Text></P1></Body>")).toBe("");
});
