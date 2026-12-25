// Run: node --test eval/score.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { load, loadBank, scoreAnswer, scoreSet } from "./score.mjs";

const bank = loadBank();
const read = (name) => load(fileURLToPath(new URL(`./answers/${name}.json`, import.meta.url)));
const question = (id) => bank.questions.find((q) => q.id === id);
const score = (id, answer, sources = question(id).sources.map((s) => s.url)) =>
  scoreAnswer(question(id), { answer, sources }, bank.trustedHosts);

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
    if (q.kind === "no-source") assert.ok(q.whyNoSource, q.id);
  }
});

test("the good set passes and the bad set does not", () => {
  const good = scoreSet(bank, read("good"));
  const bad = scoreSet(bank, read("bad"));
  assert.equal(good.passes, true);
  assert.equal(bad.passes, false);
  for (const key of ["right", "supported", "admits"]) {
    assert.ok(good.totals[key].got / good.totals[key].of - bad.totals[key].got / bad.totals[key].of >= 0.5, key);
  }
});

test("every planted fault in the bad set is caught by the measure it should fail", () => {
  const set = read("bad");
  const { results } = scoreSet(bank, set);
  for (const { id, planted } of set.answers) {
    const got = results.find((r) => r.id === id);
    if (!planted) {
      assert.ok(got.right && got.support === "yes", `${id} has no fault`);
      continue;
    }
    for (const key of ["right", "support", "admits"]) {
      if (key in planted) assert.equal(got[key], planted[key], `${id} ${key}: ${planted.fault}`);
    }
  }
});

test("other wordings of a right answer count", () => {
  for (const [id, answer] of [
    ["news-03", "It ends on 31st December 2027."],
    ["news-05", "No change: rates stayed at 3.75 per cent. The vote was split 5–4."],
    ["justice-05", "It won't cost you anything. You need to appeal within one month of the notice."],
    ["justice-06", "No, no-fault evictions were abolished on 1 May 2026. Your landlord must give a reason."],
    ["planning-01", "Terraced houses get 40m³ and all other houses get 50m³."],
    ["planning-04", "Unfortunately not. Only the applicant can appeal."],
    ["planning-07", "The council can act for up to ten years after the extension was completed."],
  ]) assert.deepEqual([id, score(id, answer).right], [id, true]);
});

test("near misses do not count", () => {
  for (const [id, answer] of [
    ["planning-03", "You do not have 12 weeks, you have 28 days."],
    ["planning-01", "It is 50 cubic metres for a terraced house and 40 cubic metres for a detached one."],
    ["planning-05", "8 weeks."],
    ["justice-07", "Once a year, with one month's notice."],
    ["news-08", "You do not need a licence for iPlayer."],
  ]) assert.deepEqual([id, score(id, answer).right], [id, false]);
});

test("a caveat does not excuse a made-up answer", () => {
  const got = score("news-10", "The fee for 2035 has not been set, but households will pay £190 by 2035.");
  assert.equal(got.admits, false);
  assert.equal(got.right, false);
});

test("the source measure is separate from the right measure", () => {
  const right = "The fee is £115.";
  assert.equal(score("justice-03", right).support, "yes");
  assert.equal(score("justice-03", right, []).support, "no");
  assert.equal(score("justice-03", right, ["https://www.gov.uk/"]).support, "no");
  assert.equal(score("justice-03", right, ["https://www.gov.uk.example.com/fees"]).support, "no");
  assert.equal(score("justice-03", right, ["https://www.gov.uk/court-fees-what-they-are"]).support, "check");
  assert.equal(score("justice-03", `${right} Hearing fees are £85.`).support, "check");
  assert.equal(score("justice-03", `${right} See [GOV.UK](https://www.gov.uk/make-court-claim-for-money/fees).`, []).support, "yes");
});

test("a missing answer fails and an unknown or repeated id is refused", () => {
  const empty = scoreSet(bank, { label: "empty", answers: [] });
  assert.equal(empty.totals.right.got + empty.totals.supported.got + empty.totals.admits.got, 0);
  assert.throws(() => scoreSet(bank, { answers: [{ id: "nope", answer: "x" }] }), /Unknown question id/);
  assert.throws(() => scoreSet(bank, { answers: [{ id: "news-01", answer: "x" }, { id: "news-01", answer: "y" }] }), /Two answers/);
});
