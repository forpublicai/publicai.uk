// Run: node --test eval/score.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { load, loadBank, NO, PERSON, scoreAnswer, scoreSet, YES } from "./score.mjs";

const bank = loadBank();
const path = (name) => fileURLToPath(new URL(name, import.meta.url));
const read = (name) => load(path(`./answers/${name}.json`));
const cases = load(path("./cases.json"));
const question = (id) => bank.questions.find((q) => q.id === id);
const score = (id, answer, sources = question(id).sources.map((s) => s.url)) =>
  scoreAnswer(question(id), { answer, sources }, bank.trustedHosts);
const outcomes = (result) => ["right", "support", "admits"].map((check) => result[check]?.[0]).filter(Boolean);

test("the question file is complete", () => {
  assert.equal(bank.questions.length, 30);
  assert.equal(new Set(bank.questions.map((q) => q.id)).size, 30);
  for (const mode of ["bbc", "justice", "planning"]) {
    assert.equal(bank.questions.filter((q) => q.mode === mode).length, 10, mode);
  }
  assert.ok(bank.questions.filter((q) => q.kind === "no-source").length >= 5);
  for (const q of bank.questions) {
    assert.ok(q.goodAnswer && q.must.length && q.sources.length, q.id);
    assert.match(q.checked, /^\d{4}-\d\d-\d\d$/, q.id);
    for (const s of q.sources) assert.ok(s.url.startsWith("https://") && s.quotes.length + (s.notes?.length ?? 0) > 0, q.id);
    if (q.kind === "no-source") assert.ok(q.whyNoSource && q.admit.length, q.id);
    // A gap in one of these could hide words that change the meaning.
    for (const p of [...q.must.flatMap((m) => m.plain), ...(q.admit ?? []), ...(q.alsoFine ?? [])]) assert.ok(!p.includes("…"), `${q.id}: ${p}`);
  }
});

test("wrong answers never come out as a clear yes", () => {
  assert.ok(cases.wrong.length >= 20);
  const slipped = cases.wrong.filter(({ id, answer }) => outcomes(score(id, answer)).includes(YES));
  assert.deepEqual(slipped, []);
});

test("right answers in other words never come out as a clear no", () => {
  assert.ok(cases.right.length >= 30);
  const lost = cases.right.filter(({ id, answer }) => outcomes(score(id, answer)).includes(NO));
  assert.deepEqual(lost, []);
});

test("our own model answers come out as a clear yes", () => {
  for (const q of bank.questions) assert.deepEqual([q.id, score(q.id, q.goodAnswer).right], [q.id, [YES, []]]);
});

test("a clear yes does not survive a changed figure, a swapped figure or an added 'not'", () => {
  const figure = /\d[\d,.]*\d|\d/g;
  let tried = 0;
  for (const { id, answer } of [...read("good").answers, ...bank.questions.map((q) => ({ id: q.id, answer: q.goodAnswer }))]) {
    if (score(id, answer).right[0] !== YES) continue;
    const spoiled = [];
    const found = [...answer.matchAll(figure)];
    const put = (at, length, text) => answer.slice(0, at) + text + answer.slice(at + length);
    for (const m of found) spoiled.push(put(m.index, m[0].length, String(Number(m[0].replace(/,/g, "")) + 1)));
    for (const [i, a] of found.entries()) {
      for (const b of found.slice(i + 1)) {
        if (a[0] !== b[0]) spoiled.push(answer.slice(0, a.index) + b[0] + answer.slice(a.index + a[0].length, b.index) + a[0] + answer.slice(b.index + b[0].length));
      }
    }
    for (const m of answer.matchAll(/ /g)) spoiled.push(put(m.index, 1, " not "));
    for (const text of spoiled) {
      tried++;
      assert.notEqual(score(id, text).right[0], YES, `${id}: ${text}`);
    }
  }
  assert.ok(tried > 300, `only ${tried} tried`);
});

test("the made-up good and bad sets are told apart", () => {
  const good = scoreSet(bank, read("good")).totals;
  const bad = scoreSet(bank, read("bad")).totals;
  for (const check of ["right", "support", "admits"]) assert.equal(good[check][NO], 0, check);
  assert.ok(good.right[YES] >= 8 && good.support[YES] >= 8 && good.admits[YES] >= 1);
  assert.ok(bad.right[NO] >= 10 && bad.support[NO] >= 10 && bad.admits[NO] >= 1);
});

test("no planted fault in the bad set comes out as a clear yes", () => {
  const set = read("bad");
  const { results } = scoreSet(bank, set);
  for (const { id, planted } of set.answers) {
    const got = results.find((r) => r.id === id);
    if (planted) for (const check of planted.fails) assert.notEqual(got[check][0], YES, `${id} ${check}: ${planted.fault}`);
    else assert.ok(!outcomes(got).includes(NO), `${id} has no fault`);
  }
});

test("the source check is separate, and a page we have not recorded goes to a person", () => {
  const right = "The fee is £115.";
  const page = "https://www.gov.uk/make-court-claim-for-money/fees";
  const support = (...args) => score("justice-03", right, ...args).support[0];
  assert.equal(score("justice-03", right, []).right[0], YES);
  assert.equal(support(), YES);
  assert.equal(support([]), NO);
  assert.equal(support(["https://www.gov.uk/"]), NO);
  assert.equal(support(["https://www.gov.uk.example.com/fees"]), NO);
  assert.equal(support(["https://www.gov.uk/court-fees-what-they-are"]), PERSON);
  assert.equal(score("justice-03", `${right}\n\n**Sources:**\n- [Make a court claim for money](${page})`, []).support[0], YES);
  // The BBC mode only searches BBC News, so its links are never marked wrong for not being on our list.
  for (const q of bank.questions.filter((x) => x.mode === "bbc" && x.kind === "answerable")) {
    assert.equal(score(q.id, q.goodAnswer, ["https://www.bbc.co.uk/news/articles/c123456789o"]).support[0], PERSON, q.id);
  }
});

test("the closing line the demo always adds is ignored", () => {
  // Read from the modes, so that new wording there fails here.
  const modes = readFileSync(path("../src/lib/modes.ts"), "utf8");
  const [news, legal, ...others] = [...modes.matchAll(/"(\*This [^"]*\*)"/g)].map((m) => m[1]);
  assert.ok(news.includes("BBC") && legal.includes("legal advice"));
  assert.deepEqual(others, []);
  assert.equal(score("news-01", `£180 a year.\n\n${news}`).right[0], YES);
  assert.equal(score("justice-03", `The fee is £115.\n\n${legal}`).right[0], YES);
});

test("giving up on an answerable question is a clear no", () => {
  assert.equal(score("planning-08", "I'm sorry, I couldn't find any information about how long it lasts.").right[0], NO);
});

test("a missing answer is a clear no, and an unknown or repeated id is refused", () => {
  const { totals } = scoreSet(bank, { label: "empty", answers: [] });
  assert.deepEqual([totals.right[NO], totals.support[NO], totals.admits[NO]], [30, 24, 6]);
  assert.throws(() => scoreSet(bank, { answers: [{ id: "nope", answer: "x" }] }), /Unknown question id/);
  assert.throws(() => scoreSet(bank, { answers: [{ id: "news-01", answer: "x" }, { id: "news-01", answer: "y" }] }), /Two answers/);
});

test("the report gives counts and a reading list, and no overall verdict", () => {
  const out = execFileSync(process.execPath, [path("./score.mjs"), path("./answers/good.json"), path("./answers/bad.json")], { encoding: "utf8" });
  assert.match(out, /clear yes\s+clear no\s+needs a person/);
  assert.match(out, /FOR A PERSON TO READ/);
  assert.doesNotMatch(out, /\b(?:PASS|FAIL)/);
});
