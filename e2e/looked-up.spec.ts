import { expect, test, type Page } from "@playwright/test";

const page1 = { title: "Licence fee to rise", url: "https://www.bbc.co.uk/news/articles/abc?at_medium=RSS" };
const guidance = (n: number) => ({ title: `Guidance ${n}`, url: `https://www.gov.uk/guidance-${n}` });
const act = { title: "Housing Act 1985", url: "https://www.legislation.gov.uk/ukpga/1985/68" };

// One line each of the AI SDK's data stream.
const line = (code: string, value: unknown) => `${code}:${JSON.stringify(value)}\n`;
const text = (value: string) => line("0", value);
const usage = { promptTokens: 1, completionTokens: 1 };
const endStep = line("e", { finishReason: "tool-calls", usage, isContinued: false });
const finish = line("d", { finishReason: "stop", usage });
let calls = 0;
const call = (toolName: string, query: string) => {
  const toolCallId = `call-${(calls += 1)}`;
  return { toolCallId, line: line("9", { toolCallId, toolName, args: { query } }) };
};
/** A search and what it returned */
const search = (toolName: string, query: string, results: object[], extra: object = {}) => {
  const { toolCallId, line: started } = call(toolName, query);
  const result = { query, results, resultCount: results.length, ...extra };
  return started + line("a", { toolCallId, result });
};

/** Gives each question the next of these answers. */
async function openWithAnswers(page: Page, ...answers: string[]) {
  const left = [...answers];
  await page.route("**/api/chat", (route) =>
    route.fulfill({
      status: 200,
      headers: { "Content-Type": "text/plain; charset=utf-8", "X-Vercel-AI-Data-Stream": "v1" },
      body: left.shift(),
    })
  );
  await page.goto("/");
  const notice = page.getByRole("dialog", { name: "Research demo" });
  await notice.getByRole("checkbox").check();
  await notice.getByRole("button", { name: "Continue" }).click();
}

async function ask(page: Page, question: string) {
  await page.getByRole("textbox", { name: "Ask a question" }).fill(question);
  await page.getByRole("button", { name: "Send", exact: true }).click();
}

const conversation = (page: Page) => page.getByLabel("Conversation");
const lookedUp = (page: Page) => conversation(page).getByRole("group", { name: "What was looked up" });
const NOT_PROOF =
  "Pages the searches returned. The answer may not use them all, and they don't prove it is right.";

test("an answer lists the pages its searches returned, and not what the model made up", async ({ page }) => {
  await openWithAnswers(
    page,
    search("legislation_search", "housing repairs", [act]) +
      endStep +
      search("gov_guidance_search", "repairs", [guidance(1)]) +
      endStep +
      text("Yes. Source: [Made-up page](https://www.gov.uk/made-up)") +
      finish
  );
  await ask(page, "Repairs?");

  await expect(lookedUp(page)).toHaveCount(1);
  await expect(lookedUp(page).getByText(NOT_PROOF)).toBeVisible();
  const links = lookedUp(page).getByRole("link");
  await expect(links).toHaveText([
    "Housing Act 1985 legislation.gov.uk (opens in a new tab)",
    "Guidance 1 gov.uk (opens in a new tab)",
  ]);
  await expect(links.first()).toHaveAttribute("href", act.url);
  await expect(links.first()).toHaveAttribute("target", "_blank");
  await expect(links.first()).toHaveAttribute("rel", "noopener noreferrer");
  await expect(lookedUp(page).getByRole("paragraph")).toHaveCount(1);

  // It comes after the answer
  await expect(conversation(page)).toHaveText(/Made-up page.*What was looked up/);
});

test("a page found twice is listed once, and more than five are folded away", async ({ page }) => {
  await openWithAnswers(
    page,
    search("planning_search", "lofts", [1, 2, 3, 4].map(guidance)) +
      search("gov_guidance_search", "loft rules", [
        { ...guidance(1), url: `${guidance(1).url}#rules` },
        { ...guidance(2), url: `${guidance(2).url}/?utm_source=x` },
        guidance(5),
        guidance(6),
        { ...guidance(7), url: `${guidance(1).url}?part=2` },
      ]) +
      text("Here are the rules.") +
      finish
  );
  await ask(page, "Loft?");

  const links = lookedUp(page).getByRole("link");
  await expect(links).toHaveText([1, 2, 3, 4, 5].map((n) => new RegExp(`^Guidance ${n} gov\\.uk`)));
  await lookedUp(page).getByText("2 more pages").click();
  await expect(links).toHaveCount(7);
  await expect(links.last()).toContainText("Guidance 7");
});

test("a search that found nothing says so", async ({ page }) => {
  await openWithAnswers(
    page,
    search("bbc_news_search", "zebra crossings", []) + text("No stories on this.") + finish
  );
  await ask(page, "Zebras?");

  await expect(lookedUp(page).getByRole("paragraph")).toHaveText([
    "Searching the BBC News feed for “zebra crossings” found nothing.",
  ]);
  await expect(lookedUp(page).getByRole("link")).toHaveCount(0);
});

test("failed, partial and unfinished searches say so, without the inner error", async ({ page }) => {
  await openWithAnswers(
    page,
    search("legislation_search", "courts", [], { error: "legislation.gov.uk returned 503" }) +
      search("bbc_news_search", "courts", [page1], { note: "This search was partial" }) +
      call("gov_guidance_search", "courts").line +
      text("Here is") +
      line("3", "An error occurred.")
  );
  await ask(page, "Courts?");

  await expect(lookedUp(page).getByRole("link")).toHaveText([/^Licence fee to rise bbc\.co\.uk/]);
  await expect(lookedUp(page).getByRole("paragraph")).toHaveText([
    NOT_PROOF,
    "Searching legislation.gov.uk for “courts” didn’t work.",
    "Searching the BBC News feed for “courts” may have missed some pages.",
    "Searching GOV.UK for “courts” didn’t work.",
  ]);
  await expect(page.getByText("returned 503")).toHaveCount(0);
});

test("each answer has its own list, and one without a search has none", async ({ page }) => {
  await openWithAnswers(
    page,
    search("bbc_news_search", "licence fee", [page1]) + endStep + text("First answer.") + finish,
    text("Second answer.") + finish,
    search("bbc_news_search", "weather", []) + endStep + text("Third answer.") + finish
  );
  for (const [question, answer] of [
    ["One?", "First answer."],
    ["Two?", "Second answer."],
    ["Three?", "Third answer."],
  ]) {
    await ask(page, question);
    await expect(conversation(page).getByText(answer)).toBeVisible();
  }

  await expect(lookedUp(page)).toHaveCount(2);
  await expect(lookedUp(page).first()).toContainText("Licence fee to rise");
  await expect(lookedUp(page).last()).toContainText("“weather” found nothing");
  await expect(conversation(page)).toHaveText(
    /First answer\.What was looked up.*Two\?Second answer\.Three\?Third answer\.What was looked up/
  );
});

test("only web addresses become links", async ({ page }) => {
  await openWithAnswers(
    page,
    search("gov_guidance_search", "x", [
      { title: "Script", url: "javascript:window.ran=true" },
      { title: "Broken", url: "nowhere" },
      { title: "<b>Bold</b>", url: "https://www.gov.uk/bold" },
    ]) +
      text("Done.") +
      finish
  );
  await ask(page, "X?");
  await expect(lookedUp(page).getByRole("link")).toHaveText([/^<b>Bold<\/b> gov\.uk/]);
});

test("the list waits until the answer is finished", async ({ page }) => {
  // A chat stream the test feeds piece by piece
  await page.addInitScript(() => {
    const realFetch = window.fetch;
    const encoder = new TextEncoder();
    const body = new TransformStream<Uint8Array, Uint8Array>();
    const writer = body.writable.getWriter();
    const w = window as unknown as Record<string, unknown>;
    w.send = (lines: string) => void writer.write(encoder.encode(lines));
    w.end = () => void writer.close();
    window.fetch = (input, init) =>
      String(input).endsWith("/api/chat")
        ? Promise.resolve(new Response(body.readable, { headers: { "X-Vercel-AI-Data-Stream": "v1" } }))
        : realFetch(input, init);
  });
  await openWithAnswers(page);
  await ask(page, "News?");
  const send = (lines: string) =>
    page.evaluate((l) => (window as unknown as { send(l: string): void }).send(l), lines);

  await send(search("bbc_news_search", "news", [page1]) + endStep + text("Half an"));
  await expect(conversation(page).getByText("Half an")).toBeVisible();
  await expect(lookedUp(page)).toHaveCount(0);
  await send(text(" answer.") + finish);
  await page.evaluate(() => (window as unknown as { end(): void }).end());
  await expect(lookedUp(page).getByRole("link")).toHaveCount(1);
});
