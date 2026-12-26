import { expect, test, type Page } from "@playwright/test";

const QUESTION = "What's happening with the BBC licence fee?";
const ANSWER = "Here is a sourced answer.";
const MESSAGE = "That didn't go through. Try again, or start a new chat.";

const stream = (...parts: string[]) => ({
  status: 200,
  headers: { "Content-Type": "text/plain; charset=utf-8", "X-Vercel-AI-Data-Stream": "v1" },
  body: parts.map((part) => `${part}\n`).join(""),
});
const finish = `d:${JSON.stringify({ finishReason: "stop", usage: { promptTokens: 1, completionTokens: 1 } })}`;

// Next.js adds its own empty role="alert" element, so look for ours inside the chat form.
const chatAlert = (page: Page) => page.locator("#chat-form").getByRole("alert");

async function ask(page: Page) {
  await page.goto("/");
  const notice = page.getByRole("dialog", { name: "Research demo" });
  await notice.getByRole("checkbox").check();
  await notice.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("textbox", { name: "Ask a question" }).fill(QUESTION);
  await page.getByRole("button", { name: "Send", exact: true }).click();
}

test("a refused question shows a message, stays in the chat and can be sent again", async ({ page }) => {
  let calls = 0;
  await page.route("**/api/chat", async (route) => {
    calls += 1;
    if (calls === 1) {
      await route.fulfill({ status: 429, json: { error: "internal detail" } });
    } else {
      await route.fulfill(stream(`0:${JSON.stringify(ANSWER)}`, finish));
    }
  });
  await ask(page);

  await expect(chatAlert(page)).toHaveText(MESSAGE);
  await expect(page.getByLabel("Conversation").getByText(QUESTION)).toBeVisible();
  await expect(page.getByText("internal detail")).toHaveCount(0);

  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText(ANSWER)).toBeVisible();
  await expect(chatAlert(page)).toHaveCount(0);
  await expect(page.getByLabel("Conversation").getByText(QUESTION)).toHaveCount(1);
});

test("an answer that breaks off shows a message, and a new chat clears it", async ({ page }) => {
  await page.route("**/api/chat", (route) =>
    route.fulfill(stream(`0:${JSON.stringify("Half an ans")}`, `3:${JSON.stringify("An error occurred.")}`))
  );
  await ask(page);

  await expect(chatAlert(page)).toHaveText(MESSAGE);
  await page.getByRole("button", { name: "New chat" }).click();
  await expect(chatAlert(page)).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Welcome to Public AI" })).toBeVisible();
});

test("only the public source that was queried is marked as checked", async ({ page }) => {
  const call = { toolCallId: "1", toolName: "legislation_search", args: { query: "repairs" } };
  await page.route("**/api/chat", (route) =>
    route.fulfill(
      stream(
        `9:${JSON.stringify(call)}`,
        `a:${JSON.stringify({ toolCallId: "1", result: { results: [], resultCount: 0 } })}`,
        `0:${JSON.stringify(ANSWER)}`,
        finish
      )
    )
  );
  await ask(page);
  await expect(page.getByText(ANSWER)).toBeVisible();

  const sources = page.locator("#demo-in-chat").getByRole("listitem");
  await expect(sources).toHaveText([
    "BBC News feedNot checked yet",
    "GOV.UKNot checked yet",
    "legislation.gov.ukSource checked",
  ]);
});
