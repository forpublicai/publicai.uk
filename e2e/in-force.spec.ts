import { expect, test } from "@playwright/test";
import { changeMark, startMark } from "../src/lib/in-force";

// What the notes on a section come to. The notes are in the words of real ones on legislation.gov.uk,
// most on a made-up section 5. The pages in tools.spec.ts are real.

const ADDRESS = "http://www.legislation.gov.uk/ukpga/2020/1/section/5";

// The marks depend on how long ago a start was.
const RealDate = Date;
test.beforeEach(() => {
  globalThis.Date = class extends RealDate {
    constructor(...given: [] | [string | number]) {
      super(...((given.length > 0 ? given : ["2026-12-26T12:00:00Z"]) as [string]));
    }
  } as DateConstructor;
});
test.afterEach(() => {
  globalThis.Date = RealDate;
});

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
  law?: string;
}

/** A page with a section 5 of three subsections, where (2) has the items (a), with (i) and (ii), and (b). */
function page({ notes = [], insertions = [], insertedInTwo = [], status, above, extent = "E+W", metadata = "", law = "ukpga/2020/1" }: Page): string {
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
      .join("")}</Commentaries></Legislation><ukm:Listed>${metadata}</ukm:Listed>`.replaceAll("ukpga/2020/1", law);
}

const NOT_AT_FIRST = "S. 5 not in force at Royal Assent, see s. 159(3)";
const SOME = "in force only in part or for some cases";
const mayBe = (year: number, places = "") => `may be wholly in force${places}, as the site's notes list starts for some cases only, the last in ${year}`;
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
    "for certain purposes, and at a later date otherwise": {
      notes: ["S. 5(1)(2)(a)(3) in force at 7.2.2005 and s. 5(2)(b) in force for certain purposes at 7.2.2005 and at 24.11.2005 otherwise by S.I. 2004/2360, art. 2, Sch.; S.I. 2005/3056, art. 2"],
    },
    "with a remark among its subsections": {
      notes: ["S. 5 not in force at Royal Assent; s. 5(1)(2)(a) (in so far as it relates to s. 111(1)) (b)(3) in force at 1.4.1991 by S.I. 1991/1042, art. 2"],
    },
    "in one note without a mark between two starts": {
      law: "ukpga/1990/43",
      notes: ["S. 5 partly in force; s. 5 not in force at Royal Assent see s. 164(2); s. 5(1)(2) in force (E.W) 13.2.1991 by S.I. 1991/96, art. 3 S. 5(3) in force at 1.4.1991; s. 5(1)(2) in force (S.) 1.4.1991 see s. 164(3)"],
    },
    "in both of its countries": {
      notes: [NOT_AT_FIRST, "S. 5 in force at 6.4.2006 for E. by S.I. 2006/1060, art. 2", "S. 5 in force at 16.6.2006 for W. by S.I. 2006/1535, art. 2"],
    },
    "in all but one of its countries, then there": {
      notes: ["S. 5 in force at 1.6.2004 except in relation to W. by S.I. 2004/1318, art. 2", "S. 5 in force at 1.9.2006 for W. by S.I. 2006/879, art. 2"],
    },
    "for some purposes, then the rest outside one of its countries, then there": {
      notes: [
        "S. 5 in force at 1.10.2002 for specified purposes except in relation to W. by S.I. 2002/2439, art. 3",
        "S. 5 in force at 1.9.2003 in so far as not already in force except in relation to W. by S.I. 2003/1667, art. 4",
        "S. 5 in force at 1.9.2004 for W. by S.I. 2004/1728, art. 4",
      ],
    },
    "put in, in one of its countries and otherwise later": { insertions: ["S. 5 inserted (1.4.2003 in relation to E. and otherwise 1.9.2003) by 2002 c. 32, s. 1"] },
    "put in, for some purposes in one of its countries and then otherwise": {
      insertions: ["S. 5 inserted (7.12.2004 for E. for certain purposes and 30.12.2005 otherwise) by Adoption and Children Act 2002 (c. 38), ss. 8(3)(a), 148"],
    },
    "put in, and then the rest": { insertions: ["S. 5 inserted (1.9.2002 for specified purposes, 6.4.2003 in so far as not already in force) by 2002 c. 22, s. 1"] },
    "put in, otherwise later": { insertions: ["Ss. 4-6 inserted (2.7.1998 for specified purposes and otherwise 2.7.1999) by 1998 c. 23, s. 1"] },
    "with a replacement to come": { notes: ["S. 5 in force at 14.10.1991 by S.I. 1991/828, art. 3(2)"], insertions: ["S. 5 substituted (prosp.) by 2008 c. 23, s. 8(2)"] },
    // Part 1 of a law can be marked, when parts of it have already started.
    "in a part that is marked": { above: "Prospective", notes: ["S. 5 in force at Royal Assent, see s. 240(4)(a)"] },
    "with only words changed for some purposes": { insertions: ["Words in s. 5 substituted (1.5.2026 for specified purposes) by 2025 c. 26, s. 3"] },
    "dated a thousand years ahead by a slip": { insertions: ["S. 5 inserted (3.11.3008) by Mental Health Act 2007 (c. 12), ss. 34(4), 56 (with Sch. 10); S.I. 2008/1900, art. 2(j)"] },
    "in a part that is partly in force": { notes: ["Pt. 1 partly in force at 31.5.1991 see s. 164(3) and S.I. 1991/1319, art. 2"] },
    "listed late, but started": { notes: [NOT_AT_FIRST], metadata: listed("s. 5", WHOLE, "2025-11-03") },
    "with a later start of another section": { metadata: listed("s. 6", '<ukm:Section Ref="section-6">s. 6</ukm:Section>', "2032-01-01") },
  })) {
    test(what, () => expect(startMark(page(given), ADDRESS)).toBe(""));
  }
});

for (const [what, given, mark] of [
  ["marked by the site", { status: "Prospective", notes: [NOT_AT_FIRST] }, "Not in force yet, with no start date given: "],
  ["not marked, and no start given", { notes: [NOT_AT_FIRST] }, "Not shown as in force yet, with no start date given: "],
  ["with a listed start", { status: "Prospective", notes: [NOT_AT_FIRST], metadata: listed("s. 5", WHOLE, "2032-04-01") }, "Not in force yet, due to start on 1 April 2032: "],
  [
    "with a listed start for some, among sections",
    { status: "Prospective", metadata: listed("ss. 4-6", '<ukm:SectionRange Start="section-4" End="section-6"><ukm:Section Ref="section-4"/><ukm:Section Ref="section-6"/></ukm:SectionRange>', "2032-04-01", 'Qualification="for E. for specified purposes"') },
    "Not in force yet, due to start for some cases or in part in England on 1 April 2032: ",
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
  ["at several dates for some purposes", { notes: [NOT_AT_FIRST, "S. 5 in force for certain further purposes at 1.1.2021, 1.2.2021 and 1.3.2021 by S.I. 2021/1"] }, "In force only in part or for some cases. This page doesn't say which: "],
  ["partly, long ago", { law: "ukpga/2010/15", notes: ["S. 5 partly in force; s. 5 not in force at Royal Assent see s. 216; s. 5(3) in force for certain purposes at 4.8.2010 by S.I. 2010/1966, art. 2; s. 5(1)(2) wholly in force and s. 5(3) in force for certain further purposes at 1.10.2010 by S.I. 2010/2317"] }, `(3) ${mayBe(2010)}: `],
  [
    "partly, with no start for some subsections",
    { law: "ukpga/2010/15", notes: ["S. 5 partly in force; s. 5 not in force at Royal Assent see s. 216; s. 5(1)(2)(b) in force at 1.10.2010 by S.I. 2010/2317, art. 2(4)(b)"] },
    `Not all in force: (2) ${SOME}; (3) not shown as in force yet, with no start date given. This page doesn't say which: `,
  ],
  [
    "partly, with no start for one of its countries",
    { law: "ukpga/2000/37", notes: ["S. 5 partly in force; s. 5 not in force at Royal Assent see s. 103(3); s. 5 in force for E. at 21.11.2002 by S.I. 2002/2833, art. 2"] },
    "In force in England, not shown as in force in Wales: ",
  ],
  [
    "for certain purposes, and at a later date otherwise, for one of its countries",
    { notes: ["S. 5 not in force at Royal Assent see s. 67(2); s. 5 in force at 1.3.2005 for certain purposes for E. and at 1.10.2005 otherwise for E. by S.I. 2005/394, art. 2"] },
    "In force in England, not shown as in force in Wales: ",
  ],
  ["in all but one of its countries", { notes: ["S. 5 in force at 1.6.2004 except in relation to W. by S.I. 2004/1318, art. 2"] }, "In force in England, not shown as in force in Wales: "],
  [
    "for some purposes, in all but one of its countries",
    { notes: ["S. 5 in force at 1.10.2023 for specified purposes except in relation to W. by S.I. 2023/1, art. 3", "S. 5 in force at 1.9.2024 for W. by S.I. 2024/1, art. 4"] },
    `In force in Wales, ${SOME} in England. This page doesn't say which: `,
  ],
  ["partly, at Royal Assent long ago", { law: "ukpga/1998/39", notes: ["S. 5 partly in force; s. 5(1) in force for certain purposes at Royal Assent see s. 56(2)"] }, `M${mayBe(1998).slice(1)}: `],
  [
    "for some purposes, the last long ago",
    {
      notes: [
        "S. 5(1)(3) in force at 4.3.1999 for specified purposes by S.I. 1999/528, art. 2(a), Sch.",
        "S. 5 in force at 5.7.1999 for specified purposes by S.I. 1999/1958, art. 2(1)(b), Sch. 1 (with art. 5, Sch. 12)",
        "S. 5 in force at 29.11.1999 for specified purposes by S.I. 1999/3178, art. 2(1)(a)(2), Sch. 1 (with art. 4, Schs. 21-23)",
      ],
    },
    `M${mayBe(1999).slice(1)}: `,
  ],
  [
    "for some purposes long ago, and more since",
    { notes: ["S. 5 in force at 5.7.1999 for specified purposes by S.I. 1999/1958, art. 2", "S. 5 in force at 1.5.2026 for specified purposes by S.I. 2026/421, reg. 2"] },
    `${SOME[0].toUpperCase()}${SOME.slice(1)}. This page doesn't say which: `,
  ],
  [
    "put in for some purposes long ago in one of its countries",
    { insertions: ["Pt. 1 (ss. 5-5YC) inserted (in force at 21.9.1995 for certain purposes only, at 1.4.2000 for E. in so far as not already in force) by 1995 c. 25, s. 57"] },
    `In force in England, ${mayBe(1995, " in Wales")}: `,
  ],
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
    "one subsection put in for some purposes long ago in one of its countries",
    { insertedInTwo: ["S. 5(2) inserted (21.9.1995 for certain purposes, 1.4.2000 for E. in so far as not already in force) by 1995 c. 25, s. 57"] },
    `(2) in force in England, ${mayBe(1995, " in Wales")}: `,
  ],
  [
    "regulations with several start dates",
    { metadata: '<ukm:ComingIntoForce><ukm:DateTime Date="2020-01-01"/><ukm:DateTime Date="2032-01-01"/></ukm:ComingIntoForce>' },
    "Some of this law is only due to start on 1 January 2032, and this page doesn't say which parts: ",
  ],
] as [string, Page, string][]) {
  test(`not wholly in force: ${what}`, () => expect(startMark(page(given), ADDRESS)).toBe(mark));
}

// A note on other sections is often at the number of a section too.
test.describe("a note on what was put in counts for the sections that it names", () => {
  const SOME_LATER = "inserted (20.11.2023 for certain purposes and otherwise prosp.) by 2003 c. 43, s. 116(1)";
  const isMarked = (number: string, note: string) =>
    startMark(page({ insertions: [note] }).replace(/(section[-/])5/g, `$1${number}`).replace(">5<", `>${number}<`)) !== "";

  for (const [note, inside, outside] of [
    [`Pt. 2A (ss. 78A-78YC) ${SOME_LATER}`, ["78A", "78F", "78X", "78YA", "78YC"], ["78", "79", "80", "82", "87", "89", "78YD"]],
    [`Ss. 25A, 25B and cross-heading ${SOME_LATER}`, ["25A", "25B"], ["25", "25C", "26", "26ZA"]],
    [`S. 23ZA and cross-heading ${SOME_LATER}`, ["23ZA"], ["23ZB", "23"]],
    [`Ss. 5(2A)-(2C), 7 ${SOME_LATER}`, ["5", "7"], ["6"]],
    [`Pt. I ${SOME_LATER}`, ["5"], []],
    [`Pts. 1, 2 ${SOME_LATER}`, ["5"], []],
    [`Pt. 2 Ch. 1 ${SOME_LATER}`, [], ["5"]],
    [`Sch. 14 para. 2(1)(c)(d) ${SOME_LATER}`, [], ["2", "5"]],
  ] as [string, string[], string[]][]) {
    test(note.slice(0, note.indexOf(" inserted")), () => {
      expect(inside.filter((number) => !isMarked(number, note))).toEqual([]);
      expect(outside.filter((number) => isMarked(number, note))).toEqual([]);
    });
  }
});

interface Listed {
  type?: string;
  /** As the site writes it, and the ids it gives for it */
  to: string;
  refs?: string[];
  range?: [string, string];
  /** With what each start is limited to */
  dates?: [string, string?][];
  law?: string;
  year?: string;
  /** "false" for one that the site will not make */
  required?: string;
}
const change = ({ type = "words substituted", to, refs = [], range, dates = [["2027-01-01"]], law = "The Example Act 2025", year = "2025", required = "true" }: Listed) => {
  const sections = refs.map((ref) => `<ukm:Section Ref="${ref}">${ref}</ukm:Section>`).join("");
  const affected = range ? `${sections}<ukm:SectionRange Start="${range[0]}" End="${range[1]}"><ukm:Section Ref="${range[0]}"/>-<ukm:Section Ref="${range[1]}"/></ukm:SectionRange>` : sections;
  const starts = dates.map(([date, limits = 'Qualification="wholly in force"']) => `<ukm:InForce Date="${date}" ${limits}/>`).join("");
  return `<ukm:UnappliedEffect RequiresApplied="${required}" Type="${type}" AffectedProvisions="${to}" AffectingYear="${year}"><ukm:AffectedProvisions>${affected || to}</ukm:AffectedProvisions><ukm:AffectingTitle>${law}</ukm:AffectingTitle><ukm:InForceDates><ukm:InForce Applied="false" Prospective="true" Qualification=""/>${starts}</ukm:InForceDates></ukm:UnappliedEffect>`;
};
const FOR_SOME = 'Qualification="for E. for specified purposes"';
const DUE = "A change to this section is due on 1 January 2027, by the Example Act 2025";
const NOT_SHOWN = ". The text here doesn't show it yet: ";

test.describe("a change that is waiting", () => {
  for (const [what, changes, mark] of [
    ["to words of the whole section", [{ to: "s. 5", refs: ["section-5"] }], DUE + NOT_SHOWN],
    ["to one item", [{ to: "s. 5(2)(a)(i)", refs: ["section-5-2-a-i"] }], `${DUE}, affecting (2)${NOT_SHOWN}`],
    ["that takes out a subsection", [{ type: "omitted", to: "s. 5(3) and word", refs: ["section-5-3"] }], `${DUE}, removing (3)${NOT_SHOWN}`],
    ["that takes out part of a subsection", [{ type: "omitted", to: "s. 5(1) Case 2", refs: ["section-5-1"] }], `${DUE}, affecting (1)${NOT_SHOWN}`],
    ["that puts in what isn't there", [{ type: "inserted", to: "s. 5(3A)-(3C)", range: ["section-5-3A", "section-5-3C"] }], `${DUE}, adding (3A) to (3C)${NOT_SHOWN}`],
    ["to a range of subsections", [{ to: "s. 5(1)-(3)", range: ["section-5-1", "section-5-3"] }], `${DUE}, affecting (1) to (3)${NOT_SHOWN}`],
    ["that takes out a range of sections", [{ type: "repealed", to: "s. 4-6A", range: ["section-4", "section-6A"] }], `${DUE}, removing the whole section${NOT_SHOWN}`],
    ["that takes out the part around it", [{ type: "omitted", to: "Pt. 1", refs: ["part-1"] }], `${DUE}, removing the whole section${NOT_SHOWN}`],
    ["that takes out the law", [{ type: "repealed", to: "Act" }], `${DUE}, removing the whole section${NOT_SHOWN}`],
    [
      "by two laws",
      [{ to: "s. 5(1)", refs: ["section-5-1"] }, { type: "omitted", to: "s. 5(3)", refs: ["section-5-3"], law: "The Tidying &amp; Up Order 2026 / Gorchymyn 2026" }],
      "A change to this section is due on 1 January 2027, by the Example Act 2025 and the Tidying &amp; Up Order 2026, removing (3) and affecting (1)" + NOT_SHOWN,
    ],
    [
      "in steps",
      [{ to: "s. 5(1)", refs: ["section-5-1"], dates: [["2027-04-01", FOR_SOME], ["2027-11-01", FOR_SOME], ["2028-11-01", 'Qualification="Other" OtherQualification="in force in so far as not already in force for E."']] }],
      "A change to this section is due on 1 April 2027 in England for some cases, by the Example Act 2025, affecting (1), with more due from 1 November 2027 to 1 November 2028" + NOT_SHOWN,
    ],
    [
      "for some cases, beside one for all",
      [{ to: "s. 5(1)", refs: ["section-5-1"] }, { type: "omitted", to: "s. 5(3)", refs: ["section-5-3"], dates: [["2027-01-01", 'Qualification="for specified purposes"']] }],
      "A change to this section is due on 1 January 2027, some of it for some cases only, by the Example Act 2025, removing (3) and affecting (1)" + NOT_SHOWN,
    ],
    [
      "with a limit in words",
      [{ to: "s. 5(1)", refs: ["section-5-1"], dates: [["2030-04-06", 'Qualification="Other" OtherQualification="for the tax year 2030-31 and subsequent tax years"']] }],
      "A change to this section is due on 6 April 2030 (for the tax year 2030-31 and subsequent tax years), by the Example Act 2025, affecting (1)" + NOT_SHOWN,
    ],
    [
      "after one whose day has passed",
      [{ to: "s. 5(1)", refs: ["section-5-1"], dates: [["2026-12-26"]] }, { to: "s. 5(2)", refs: ["section-5-2"] }],
      "A change to this section was due on 26 December 2026, by the Example Act 2025, affecting (1). The text here may not show it yet. Another change is due on 1 January 2027, by the Example Act 2025, affecting (2): ",
    ],
    ["in more words than there is room for", [{ to: "s. 5(1)", refs: ["section-5-1"], law: `The ${"Very ".repeat(80)}Long Act 2025` }], "A change to this section is due on 1 January 2027" + NOT_SHOWN],
  ] as [string, Listed[], string][]) {
    test(what, () => expect(changeMark(page({ metadata: changes.map(change).join("") }), ADDRESS)).toBe(mark));
  }

  for (const [what, given] of Object.entries<Listed>({
    "without a date": { to: "s. 5(1)", refs: ["section-5-1"], dates: [] },
    "with a year that can't be right": { to: "s. 5(1)", refs: ["section-5-1"], dates: [["3027-01-01"]] },
    "with a day before the law that makes it": { to: "s. 5(1)", refs: ["section-5-1"], dates: [["2007-01-01"]] },
    "with a day that doesn't exist": { to: "s. 5(1)", refs: ["section-5-1"], dates: [["2027-13-41"]] },
    "that the site will not make": { to: "s. 5(1)", refs: ["section-5-1"], required: "false" },
    "to a section with a number that starts the same": { to: "s. 5A(1)", refs: ["section-5A-1"] },
    "to a paragraph 5 of a schedule": { to: "Sch. 5 para. 5", refs: ["schedule-5", "schedule-5-paragraph-5"] },
    "to a range of other sections": { type: "omitted", to: "s. 5A-9", range: ["section-5A", "section-9"] },
    "to its heading only": { to: "s. 5 heading", refs: ["section-5"] },
    "to the heading above it": { type: "words inserted", to: "s. 5 cross-heading", refs: ["section-5"] },
    "to words somewhere in the part around it": { to: "Pt. 1", refs: ["part-1"] },
    "to another chapter of the part around it": { type: "omitted", to: "Pt. 1 Ch. 2", refs: ["part-1", "part-1-chapter-2"] },
    "to words somewhere in the law": { to: "Act" },
    "that puts in a section with its number": { type: "inserted", to: "s. 5", refs: ["section-5"] },
    "that only applies it to something else": { type: "applied (with modifications)", to: "s. 5(1)", refs: ["section-5-1"] },
    "that another law gets from it": { type: "applied by 2008 c. 25 s. 127E(5) (as inserted)", to: "s. 5", refs: ["section-5"] },
    "in a country the section isn't for": { to: "s. 5(1)", refs: ["section-5-1"], dates: [["2027-01-01", 'Qualification="for S."']] },
    "that is a start": { type: "coming into force", to: "s. 5", refs: ["section-5"] },
  })) {
    test(`says nothing for one ${what}`, () => expect(changeMark(page({ metadata: change(given) }), ADDRESS)).toBe(""));
  }

  for (const [what, changed, detail] of [
    ["with gaps", ["2", "6", "11"], "paragraph 2, paragraph 6 and paragraph 11"],
    ["with a run and a gap", ["1", "3", "4", "8", "9", "9A", "10"], "paragraph 1, paragraph 3, paragraph 4 and paragraph 8 to paragraph 10"],
    ["in one run", ["3", "2", "4"], "paragraph 2 to paragraph 4"],
  ] as [string, string[], string][]) {
    test(`to paragraphs of a schedule ${what}`, () => {
      const at = ADDRESS.replace("section/5", "schedule/3");
      const paragraphs = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "9A", "10", "11", "12"].map(
        (n) => `<P1group><P1 id="schedule-3-paragraph-${n}" DocumentURI="${at}/paragraph/${n}"><Pnumber>${n}</Pnumber><Text>Words.</Text></P1></P1group>`
      );
      const listed = changed.map((n) => change({ to: `Sch. 3 para. ${n}`, refs: ["schedule-3", `schedule-3-paragraph-${n}`] }));
      const schedule = `<Schedule id="schedule-3" DocumentURI="${at}">${paragraphs.join("")}</Schedule><ukm:Listed>${listed.join("")}</ukm:Listed>`;
      expect(changeMark(schedule, at)).toBe(`A change to this schedule is due on 1 January 2027, by the Example Act 2025, affecting ${detail}${NOT_SHOWN}`);
    });
  }

  test("a start of one paragraph is not one of the whole schedule", () => {
    const both = (paragraph: string) =>
      `<ukm:UnappliedEffect Type="coming into force" AffectedProvisions="Sch. 3 para. ${paragraph}"><ukm:AffectedProvisions><ukm:Section Ref="schedule-3">Sch. 3</ukm:Section><ukm:Section Ref="schedule-3-paragraph-${paragraph}">para. ${paragraph}</ukm:Section></ukm:AffectedProvisions><ukm:InForceDates><ukm:InForce Date="2027-01-01" Qualification="wholly in force"/></ukm:InForceDates></ukm:UnappliedEffect>`;
    const at = ADDRESS.replace("section/5", "schedule/3");
    const schedule = (listed: string) =>
      `<Schedule id="schedule-3" DocumentURI="${at}"><P1group Status="Prospective"><P1 id="schedule-3-paragraph-5" DocumentURI="${at}/paragraph/5"><Pnumber>5</Pnumber><Text>Five.</Text></P1></P1group></Schedule><ukm:Listed>${listed}</ukm:Listed>`;
    expect(startMark(schedule(both("5")), `${at}/paragraph/5`)).toBe("Not in force yet, due to start on 1 January 2027: ");
    expect(startMark(schedule(both("6")), `${at}/paragraph/5`)).toBe("Not in force yet, with no start date given: ");
  });
});

test("under a heading marked as not in force, only what the notes leave out hasn't started", () => {
  const marked = (notes: string[]) => startMark(page({ above: "Prospective", notes }), ADDRESS);
  expect(marked([])).toBe("");
  expect(marked(["S. 5 in force at 6.1.2026 by S.I. 2026/3, reg. 2"])).toBe("");
  expect(marked(["S. 5(1) partly in force; s. 5(1) in force at Royal Assent see s. 162(2)"])).toBe("Not all in force: (2) and (3) not shown as in force yet, with no start date given: ");
  expect(marked(["S. 5 partly in force; s. 5(2)(b) in force at Royal Assent see s. 162(2)"])).toBe(
    `Not all in force: (1) and (3) not shown as in force yet, with no start date given; (2) ${SOME}. This page doesn't say which: `
  );
});

test("a page without a section says nothing", () => {
  expect(changeMark("")).toBe("");
  expect(startMark("")).toBe("");
  expect(startMark("<Body><P1><Pnumber>21</Pnumber><Text>The county court.</Text></P1></Body>")).toBe("");
});
