import { deflateSync } from "node:zlib";
import { expect, test, type Page } from "@playwright/test";

const NOTICE = "Research demo";
type Turn = { role: "user" | "assistant"; content: string };

/** The format the page reads from `?c=`: JSON, deflated, then base64 */
const sharedLink = (mode: string, messages: Turn[]) =>
  `/?c=${encodeURIComponent(deflateSync(JSON.stringify({ mode, messages })).toString("base64"))}`;

const conversation = (page: Page) => page.getByLabel("Conversation");
const input = (page: Page) => page.getByRole("textbox", { name: "Ask a question" });

async function acceptNotice(page: Page) {
  const notice = page.getByRole("dialog", { name: NOTICE });
  await notice.getByRole("checkbox").check();
  await notice.getByRole("button", { name: "Continue" }).click();
  await expect(notice).toBeHidden();
}

/** Fakes the chat stream and keeps what the page sent */
async function fakeChat(page: Page, answer: string) {
  const sent: { mode: string; messages: Turn[] }[] = [];
  await page.route("**/api/chat", async (route) => {
    sent.push(route.request().postDataJSON());
    await route.fulfill({
      status: 200,
      headers: { "Content-Type": "text/plain; charset=utf-8", "X-Vercel-AI-Data-Stream": "v1" },
      body:
        `0:${JSON.stringify(answer)}\n` +
        `d:${JSON.stringify({ finishReason: "stop", usage: { promptTokens: 1, completionTokens: 1 } })}\n`,
    });
  });
  return sent;
}

test("a shared link keeps its mode until a question clearly belongs elsewhere", async ({ page }) => {
  const turns: Turn[] = [
    { role: "user", content: "Can I appeal a benefits decision? £50 – naïve?" },
    { role: "assistant", content: "Yes. Ask for a mandatory reconsideration first." },
  ];
  const sent = await fakeChat(page, "Within one month.");
  await page.goto(sharedLink("justice", turns));
  await acceptNotice(page);

  for (const turn of turns) await expect(conversation(page).getByText(turn.content)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Welcome to Public AI" })).toHaveCount(0);

  const ask = async (question: string, answers: number) => {
    await input(page).fill(question);
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(conversation(page).getByText("Within one month.")).toHaveCount(answers);
  };
  await ask("How long do I have?", 1);
  await ask("Is that in the news today?", 2);

  expect(sent.map((request) => request.mode)).toEqual(["justice", "bbc"]);
  expect(sent[1].messages.map((m) => m.content)).toEqual([
    ...turns.map((t) => t.content),
    "How long do I have?",
    "Within one month.",
    "Is that in the news today?",
  ]);
});

test("questions in a shared link count towards the limit, and Refresh starts over", async ({ page }) => {
  const turns = Array.from({ length: 10 }, (_, i): Turn[] => [
    { role: "user", content: `Question ${i}` },
    { role: "assistant", content: `Answer ${i}` },
  ]).flat();
  await page.goto(sharedLink("planning", turns));
  await acceptNotice(page);

  await expect(input(page)).toBeDisabled();
  await page.getByText("Refresh", { exact: true }).click();
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("heading", { name: "Welcome to Public AI" })).toBeVisible();
  await expect(input(page)).toBeEnabled();
});

test("a broken shared link opens an empty chat", async ({ page }) => {
  await page.goto("/?c=not-a-conversation");
  await acceptNotice(page);
  await expect(page.getByRole("heading", { name: "Welcome to Public AI" })).toBeVisible();
  await expect(input(page)).toBeEnabled();
});

test("the research notice holds the page still, then stays away after Continue", async ({ page }) => {
  await page.goto("/");
  const notice = page.getByRole("dialog", { name: NOTICE });
  await expect(notice).toBeVisible();
  await expect(page.locator("body")).toHaveCSS("overflow", "hidden");
  await acceptNotice(page);
  await expect(page.locator("body")).not.toHaveCSS("overflow", "hidden");

  await page.reload();
  await expect(page.getByRole("heading", { name: "Welcome to Public AI" })).toBeVisible();
  await expect(notice).toHaveCount(0);
});

test("the mode follows the words of the first question", async ({ page }) => {
  const sent = await fakeChat(page, "Look at the council's website.");
  await page.goto("/");
  await acceptNotice(page);
  await input(page).fill("What is on the news?");
  await input(page).fill("How do I object to a loft conversion?");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(conversation(page).getByText("Look at the council's website.")).toBeVisible();
  expect(sent[0].mode).toBe("planning");
});
