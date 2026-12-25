import { deflateSync } from "node:zlib";
import { expect, test, type Locator, type Page } from "@playwright/test";

const conversation = (page: Page) => page.getByLabel("Conversation");
/** Answers are the bubbles on the left; the notice is outside the conversation */
const answer = (page: Page) => conversation(page).locator(".items-start").last();
const rawText = (locator: Locator) => locator.evaluate((el) => el.textContent);

async function acceptNotice(page: Page) {
  const notice = page.getByRole("dialog", { name: "Research demo" });
  await notice.getByRole("checkbox").check();
  await notice.getByRole("button", { name: "Continue" }).click();
}

/** Opens a finished conversation from a shared link, the way any visitor could be sent one */
async function openAnswer(page: Page, content: string, question = "A question") {
  const messages = [
    { role: "user", content: question },
    { role: "assistant", content },
  ];
  const packed = deflateSync(JSON.stringify({ mode: "bbc", messages })).toString("base64");
  await page.goto(`/?c=${encodeURIComponent(packed)}`);
  await acceptNotice(page);
}

test("paragraphs, bold, italics and lists show as such", async ({ page }) => {
  await openAnswer(
    page,
    [
      "## In short",
      "The fee **rises** in *April*, and ***both*** apply.",
      "Same paragraph, 5 * 3 and snake_case_name.",
      "",
      "1. **First** point",
      "   - nested point",
      "",
      "2. Second point",
      "",
      "- Loose bullet",
      "",
      "*This is a prototype.*",
    ].join("\n")
  );
  const a = answer(page);
  await expect(a.locator("p")).toHaveText([
    "In short",
    /^The fee rises in April, and both apply\.\s*Same paragraph, 5 \* 3 and snake_case_name\.$/,
    "This is a prototype.",
  ]);
  await expect(a.locator("strong")).toHaveText(["rises", "both", "First"]);
  await expect(a.locator("em")).toHaveText(["April", "both", "This is a prototype."]);
  await expect(a.locator("ol > li")).toHaveText([/^First point\s*nested point$/, "Second point"]);
  await expect(a.locator("ol ul > li")).toHaveText("nested point");
  await expect(a.locator("ul").last().locator("li")).toHaveText("Loose bullet");
});

test("numbering carries on after a paragraph, and unmatched markers stay", async ({ page }) => {
  await openAnswer(page, "1. One\n\nAn aside with a lone ** marker and *no end.\n\n2. Two");
  await expect(answer(page).locator("ol").last()).toHaveAttribute("start", "2");
  await expect(answer(page).locator("p")).toHaveText("An aside with a lone ** marker and *no end.");
});

test("web addresses become links that open in a new tab and name their site", async ({ page }) => {
  await openAnswer(
    page,
    [
      "- [Licence fee to rise](https://www.bbc.co.uk/news/articles/abc_1_2?at=x)",
      "- [Smith v Jones [2024] UKSC 1](http://example.org/case_(2024))",
      "- (see https://www.gov.uk/find-a-court.)",
      "- **https://www.legislation.gov.uk/ukpga/1985/70**",
      "- [https://www.bbc.co.uk](https://example.net/)",
    ].join("\n")
  );
  const links = answer(page).getByRole("link");
  await expect(links).toHaveText([
    "Licence fee to rise (bbc.co.uk) (opens in a new tab)",
    "Smith v Jones [2024] UKSC 1 (example.org) (opens in a new tab)",
    "https://www.gov.uk/find-a-court (opens in a new tab)",
    "https://www.legislation.gov.uk/ukpga/1985/70 (opens in a new tab)",
    "https://www.bbc.co.uk (example.net) (opens in a new tab)",
  ]);
  const hrefs = await links.evaluateAll((all) => all.map((a) => a.getAttribute("href")));
  expect(hrefs).toEqual([
    "https://www.bbc.co.uk/news/articles/abc_1_2?at=x",
    "http://example.org/case_(2024)",
    "https://www.gov.uk/find-a-court",
    "https://www.legislation.gov.uk/ukpga/1985/70",
    "https://example.net/",
  ]);
  for (const link of await links.all()) {
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  }

  await page.context().route("https://www.gov.uk/**", (route) => route.fulfill({ body: "ok" }));
  const [opened] = await Promise.all([page.waitForEvent("popup"), links.nth(2).click()]);
  await expect(opened).toHaveURL("https://www.gov.uk/find-a-court");
});

test("HTML and other kinds of address stay plain text", async ({ page }) => {
  const lines = [
    "<script>window.ran = true</script>",
    '<img src="x" onerror="window.ran = true">',
    "[click](javascript:window.ran=true)",
    "[click](JaVaScRiPt:alert(1))",
    "[click](data:text/html,<script>window.ran=true</script>)",
    "[click](/relative) and <javascript:alert(1)> and ftp://example.org/x",
    "https://www.bbc.co.uk@example.net/",
  ];
  await openAnswer(page, lines.join("\n\n"));
  const a = answer(page);
  await expect(a.locator("p")).toHaveText(lines);
  await expect(a.getByRole("link")).toHaveCount(0);
  await expect(a.locator("script, img")).toHaveCount(0);
  expect(await page.evaluate(() => "ran" in window)).toBe(false);
});

test("a look-alike address shows the site it really goes to", async ({ page }) => {
  // The first letter of the host is a Cyrillic "а"
  await openAnswer(page, "https://\u0430pple.com/");
  await expect(answer(page).getByRole("link")).toContainText("(xn--pple-43d.com)");
});

test("characters that change the reading direction can't move the site's name", async ({ page }) => {
  const controls = "\u202A\u202B\u202C\u202D\u202E\u2066\u2067\u2068\u2069";
  await openAnswer(page, `[https://www.bbc.co.uk/news${controls}](https://example.net/) says the BBC`);
  await expect(answer(page).getByRole("link")).toHaveText(
    "https://www.bbc.co.uk/news (example.net) (opens in a new tab)"
  );
  expect(await rawText(answer(page))).not.toMatch(/[\u202A-\u202E\u2066-\u2069]/);
});

test("escaped characters in an address are undone before it opens", async ({ page }) => {
  await openAnswer(
    page,
    [
      "[one](https://example.org/foo\\_bar\\(1\\))",
      "https://example.org/foo\\_bar\\*x\\_",
      "<https://example.org/a\\_b>",
      "https://example.org/end\\.",
      "https://example.org/a\\b",
    ].join("\n\n")
  );
  const links = answer(page).getByRole("link");
  const hrefs = await links.evaluateAll((all) => all.map((a) => a.getAttribute("href")));
  expect(hrefs).toEqual([
    "https://example.org/foo_bar(1)",
    "https://example.org/foo_bar*x_",
    "https://example.org/a_b",
    "https://example.org/end",
  ]);
  await expect(links.nth(1)).toHaveText("https://example.org/foo_bar*x_ (opens in a new tab)");
  await expect(answer(page).locator("p").last()).toHaveText("https://example.org/a\\b");
});

test("what the visitor typed stays plain text", async ({ page }) => {
  const question = "Is **this** a [link](https://www.bbc.co.uk)?\n- <b>no</b>";
  await openAnswer(page, "No.", question);
  const bubble = conversation(page).locator(".items-end");
  expect(await rawText(bubble)).toBe(question);
  await expect(bubble.locator("a, strong, b, ul")).toHaveCount(0);
});

test("an answer is formatted while it arrives, with no loose markers", async ({ page }) => {
  // A chat stream the test feeds piece by piece
  await page.addInitScript(() => {
    const realFetch = window.fetch;
    const encoder = new TextEncoder();
    const body = new TransformStream<Uint8Array, Uint8Array>();
    const writer = body.writable.getWriter();
    const w = window as unknown as Record<string, unknown>;
    w.send = (text: string) => writer.write(encoder.encode(`0:${JSON.stringify(text)}\n`));
    w.end = () => writer.close();
    window.fetch = (input, init) =>
      String(input).endsWith("/api/chat")
        ? Promise.resolve(new Response(body.readable, { headers: { "X-Vercel-AI-Data-Stream": "v1" } }))
        : realFetch(input, init);
  });
  await page.goto("/");
  await acceptNotice(page);
  await page.getByRole("textbox", { name: "Ask a question" }).fill("News?");
  await page.getByRole("button", { name: "Send", exact: true }).click();

  const send = (text: string) =>
    page.evaluate((t) => void (window as unknown as { send(t: string): void }).send(t), text);
  const a = answer(page);

  await send("It **ri");
  await expect(a.locator("strong")).toHaveText("ri");
  await send("ses*");
  await expect(a).toHaveText("It rises");
  await send("*.\n\n- [Fee ri");
  await expect(a.locator("li")).toHaveText("Fee ri");
  await send("ses](https://www.bbc.co.uk/ne");
  await expect(a.locator("li")).toHaveText("Fee rises");
  await expect(a.getByRole("link")).toHaveCount(0);
  await send("ws/1)\n-");
  await expect(a.locator("li")).toHaveText(["Fee rises (bbc.co.uk) (opens in a new tab)"]);
  await send(" https://www.gov.uk/a");
  await expect(a.locator("li").last()).toHaveText("https://www.gov.uk/a");
  await expect(a.getByRole("link")).toHaveCount(1);
  await send("bc");
  await page.evaluate(() => void (window as unknown as { end(): void }).end());
  await expect(a.getByRole("link").last()).toHaveAttribute("href", "https://www.gov.uk/abc");
});
