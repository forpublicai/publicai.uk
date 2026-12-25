// Run: node --test eval/run.test.mjs
// A small server on this machine stands in for the site. No model and no web page is used.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { citedPages, isLive, readReply } from "./run.mjs";
import { load, loadBank, NO, scoreSet, YES } from "./score.mjs";

const bank = loadBank();
const good = new Map(load(fileURLToPath(new URL("./answers/good.json", import.meta.url))).answers.map((a) => [a.id, a]));
const UNCITED = "https://www.gov.uk/found-but-not-cited";
const SECRET = "not-a-real-key";

const lines = (...parts) => parts.map(([code, value]) => `${code}:${JSON.stringify(value)}\n`).join("");
const step = (finishReason) => ["e", { finishReason, isContinued: false }];
const done = (finishReason = "stop") => ["d", { finishReason, usage: { promptTokens: 1, completionTokens: 1 } }];

/** A reply as the site sends it: a search, then an answer in pieces that links to the pages found. */
function reply({ id }) {
  const { answer, sources } = good.get(id);
  const text = `${answer}\n\n${sources.map((url) => `- [A page](${url})`).join("\n")}`;
  return lines(
    ["9", { toolCallId: "c1", toolName: "some_search", args: { query: "key words" } }],
    ["a", { toolCallId: "c1", result: { results: [...sources, UNCITED].map((url) => ({ title: "A page", url, summary: "Not saved" })) } }],
    step("tool-calls"),
    ...text.match(/[^]{1,9}/g).map((piece) => ["0", piece]),
    step("stop"),
    done(),
  );
}

/** Ways to fail, by question. Everything else is answered. */
const FAILURES = {
  "news-02": (res) => res.writeHead(500, { "Content-Type": "application/json" }).end('{"error":"Something went wrong."}'),
  "news-04": (res) => res.end(lines(["0", "It had met 38 of the 50"], ["3", "An error occurred."])),
  "news-05": (res) => res.end(lines(["0", "It was held at 3.75%"])),
  "news-06": (res) => res.writeHead(307, { Location: "https://www.publicai.uk/api/chat" }).end(),
  "news-07": (res) => { res.write(lines(["0", "£2,166"])); setTimeout(() => res.destroy(), 20); },
  "news-08": () => {}, // never answers
  "news-10": (res) => res.end(lines(step("tool-calls"), done("tool-calls"))),
};

async function withSite(check) {
  const asked = [];
  let open = 0;
  const server = createServer(async (req, res) => {
    open += 1;
    res.on("close", () => (open -= 1));
    let body = "";
    for await (const part of req) body += part;
    const { mode, messages } = JSON.parse(body);
    const question = bank.questions.find((q) => q.question === messages[0].content);
    asked.push({ id: question?.id, url: req.url, mode, messages: messages.length, open, at: Date.now() });
    if (FAILURES[question.id]) FAILURES[question.id](res);
    else res.end(reply(question));
  });
  await new Promise((ready) => server.listen(0, "127.0.0.1", ready));
  const folder = mkdtempSync(join(tmpdir(), "eval-run-"));
  try {
    await check({ site: `http://127.0.0.1:${server.address().port}`, out: join(folder, "new", "run.json"), asked });
  } finally {
    server.closeAllConnections();
    server.close();
    rmSync(folder, { recursive: true });
  }
}

const start = (...args) => new Promise((ended) => {
  const child = spawn(process.execPath, [fileURLToPath(new URL("./run.mjs", import.meta.url)), ...args], {
    env: { ...process.env, ANTHROPIC_API_KEY: SECRET, CHAT_API_KEY: SECRET },
  });
  let output = "";
  for (const stream of [child.stdout, child.stderr]) stream.on("data", (data) => (output += data));
  child.on("close", (code) => ended({ code, output }));
});

test("asks every question, saves the answers and the pages found, and the scorer reads them", async () => {
  await withSite(async ({ site, out, asked }) => {
    const { code, output } = await start("--site", `${site}/?token=${SECRET}`, "--model", "example-model", "--out", out, "--wait", "0.05", "--timeout", "1");
    assert.equal(code, 1, "a run with failures says so");
    assert.match(output, /23 answered, 7 failed/);

    assert.deepEqual(asked.map(({ id, mode }) => [id, mode]), bank.questions.map((q) => [q.id, q.mode]));
    assert.ok(asked.every((a) => a.url === "/api/chat" && a.messages === 1));
    assert.ok(asked.every((a) => a.open === 1), "one at a time");
    for (const [i, a] of asked.entries()) if (i > 0) assert.ok(a.at - asked[i - 1].at >= 45, "waits in between");

    assert.ok(!readFileSync(out, "utf8").includes(SECRET));
    const set = load(out);
    assert.equal(set.site, site);
    assert.equal(set.model, "example-model");
    assert.ok(Math.abs(Date.now() - Date.parse(set.started)) < 60_000);

    const saved = (id) => set.answers.find((a) => a.id === id);
    const { sources } = good.get("news-01");
    assert.ok(saved("news-01").answer.startsWith(good.get("news-01").answer));
    assert.deepEqual(saved("news-01").sources, sources);
    assert.deepEqual(saved("news-01").searches, [
      { tool: "some_search", query: "key words", pages: [...sources, UNCITED].map((url) => ({ title: "A page", url })) },
    ]);

    const errors = Object.fromEntries(set.answers.filter((a) => a.error).map((a) => [a.id, a.error]));
    assert.deepEqual(Object.keys(errors), Object.keys(FAILURES));
    assert.match(errors["news-02"], /status 500: Something went wrong/);
    assert.match(errors["news-04"], /An error occurred/);
    assert.match(errors["news-05"], /broke off/);
    assert.match(errors["news-06"], /status 307/);
    assert.match(errors["news-08"], /timeout/);
    assert.match(errors["news-10"], /no text/);
    assert.equal(saved("news-04").partial, "It had met 38 of the 50");

    // The same outcomes as the answers the server was given, and a clear no for each failure.
    const { results } = scoreSet(bank, set);
    const expected = scoreSet(bank, { answers: [...good.values()].filter((a) => !FAILURES[a.id]) }).results;
    assert.deepEqual(results, expected);
    assert.equal(results.find((r) => r.id === "news-04").right[0], NO);
    assert.ok(results.some((r) => r.right[0] === YES && r.support?.[0] === YES));

    const again = await start("--site", site, "--out", out);
    assert.equal(again.code, 2);
    assert.match(again.output, /already exists/);
    assert.deepEqual(load(out), set);
  });
});

test("refuses the live site unless told otherwise", async () => {
  for (const site of ["https://www.publicai.uk", "http://PUBLICAI.uk./demo", "https://publicai.uk:443", "https://publicai-uk.vercel.app"]) {
    assert.ok(isLive(site), site);
  }
  for (const site of ["http://localhost:3000", "https://notpublicai.uk", "https://publicai.uk.example.com"]) assert.ok(!isLive(site), site);
  const out = join(tmpdir(), `eval-run-refused-${process.pid}.json`);
  const { code, output } = await start("--site", "https://www.publicai.uk", "--out", out);
  assert.equal(code, 2);
  assert.match(output, /live site/);
  assert.ok(!existsSync(out));
});

test("refuses an address with a password, without repeating or saving it", async () => {
  const out = join(tmpdir(), `eval-run-password-${process.pid}.json`);
  for (const site of [`http://user:${SECRET}@localhost:3000`, `http://${SECRET}@localhost:3000`, `http://:${SECRET}@localhost:3000`]) {
    const { code, output } = await start("--site", site, "--out", out);
    assert.equal(code, 2);
    assert.match(output, /user name or password/);
    assert.ok(!output.includes(SECRET));
    assert.ok(!existsSync(out));
  }
});

test("refuses options it cannot use", async () => {
  for (const args of [["--site", "localhost:3000"], ["--wait", "-1"], ["--wait="], ["--timeout", "0"], ["--key", "x"]]) {
    assert.equal((await start(...args)).code, 2, args.join(" "));
  }
});

test("keeps the text of each step apart, and a failed search as a failed search", () => {
  const got = readReply(lines(
    ["0", "I will look."],
    ["9", { toolCallId: "c1", toolName: "gov_guidance_search", args: { query: "fees" } }],
    ["a", { toolCallId: "c1", result: { results: [], error: "GOV.UK API returned 503" } }],
    step("tool-calls"), ["0", "I could not reach it."], step("length"), done("length"),
  ));
  assert.deepEqual(got, {
    answer: "I will look.\n\nI could not reach it.",
    searches: [{ tool: "gov_guidance_search", query: "fees", pages: [], error: "GOV.UK API returned 503" }],
    finish: "length",
    error: null,
  });
  assert.match(readReply("<!DOCTYPE html>\n<p>Sign in</p>").error, /could not be read/);
});

test("counts a returned page as cited only when the answer gives its address", () => {
  const url = "https://www.gov.uk/appeal";
  const cited = (answer) => citedPages(answer, [{ pages: [{ url }] }]).length === 1;
  for (const answer of [`See ${url}.`, "See gov.uk/appeal", "[Appeal](https://www.gov.uk/appeal/)", "(www.gov.uk/Appeal?step=1)"]) assert.ok(cited(answer), answer);
  for (const answer of ["See GOV.UK", "gov.uk/appeal-benefit-decision", "gov.uk/appeal/fees", "notgov.uk/appeal", "gov.uk/appeal.pdf"]) assert.ok(!cited(answer), answer);
});
