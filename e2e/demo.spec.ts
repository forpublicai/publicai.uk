import { expect, test } from "@playwright/test";

const ANSWER = "Here is a sourced answer about the licence fee.";

test("a visitor sees the research notice, asks a question and gets an answer", async ({ page }) => {
  let sent: { mode?: string; messages?: { content: string }[] } | undefined;
  await page.route("**/api/chat", async (route) => {
    sent = route.request().postDataJSON();
    await route.fulfill({
      status: 200,
      headers: { "Content-Type": "text/plain; charset=utf-8", "X-Vercel-AI-Data-Stream": "v1" },
      body:
        `0:${JSON.stringify(ANSWER)}\n` +
        `d:${JSON.stringify({ finishReason: "stop", usage: { promptTokens: 1, completionTokens: 1 } })}\n`,
    });
  });

  await page.goto("/");

  const notice = page.getByRole("dialog", { name: "Research demo" });
  await expect(notice).toBeVisible();
  await notice.getByRole("checkbox").check();
  await notice.getByRole("button", { name: "Continue" }).click();
  await expect(notice).toBeHidden();

  const question = "What's happening with the BBC licence fee?";
  await page.getByRole("textbox", { name: "Ask a question" }).first().fill(question);
  await page.getByRole("button", { name: "Send", exact: true }).first().click();

  await expect(page.getByText(ANSWER).first()).toBeVisible();
  expect(sent?.mode).toBe("bbc");
  expect(sent?.messages?.at(-1)?.content).toBe(question);
});

test("the chat route refuses bad requests", async ({ request }) => {
  const ask = (data: unknown) => request.post("/api/chat", { data });
  const user = (content: string) => [{ role: "user", content }];

  expect((await ask({ mode: "nope", messages: user("Hello") })).status()).toBe(400);
  expect((await ask({ mode: "bbc", messages: [] })).status()).toBe(400);
  expect((await ask({ mode: "bbc", messages: user("x".repeat(501)) })).status()).toBe(400);
});

test("no page claims a partner, sign-in or subscription that isn't real", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("A prototype by Public AI, not an official service.")).toBeVisible();
  await expect(page.getByText(/DeepMind/i)).toHaveCount(0);
  await expect(page.getByRole("link", { name: /sign in|subscribe/i })).toHaveCount(0);

  for (const [path, heading] of [
    ["/sign-in", "There is no sign-in"],
    ["/subscribe", "There is nothing to subscribe to"],
  ]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
    await expect(page.getByText("This site is a prototype by Public AI.")).toBeVisible();
    await expect(page.locator("main")).not.toContainText("BBC");
    await expect(page.locator("main").getByRole("textbox")).toHaveCount(0);
    await expect(page.locator('a[href*="bbc.co.uk"]')).toHaveCount(0);
  }
});
