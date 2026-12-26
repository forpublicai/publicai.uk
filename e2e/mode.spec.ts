import { expect, test, type Page } from "@playwright/test";
import { modeList, type ModeId } from "../src/lib/modes";
import { predictMode } from "../src/lib/predict-mode";

const ANSWER = "Here is an answer.";
const OTHER_MODES: Record<ModeId, ModeId[]> = {
  bbc: ["justice", "planning"],
  justice: ["bbc", "planning"],
  planning: ["bbc", "justice"],
};

test("every suggested question is recognised, in a new chat and from another mode", () => {
  for (const mode of modeList) {
    for (const prompt of mode.suggestedPrompts) {
      for (const current of [null, ...OTHER_MODES[mode.id]]) {
        expect(predictMode(prompt, current), `${prompt} (from ${current})`).toBe(mode.id);
      }
    }
  }
});

test("only whole words count", () => {
  for (const question of [
    "Is my flight delayed?",
    "What is the objective of this?",
    "Tell me about courtesy and newsagents",
    "",
    "???",
  ]) {
    expect(predictMode(question), question).toBeNull();
  }
  expect(predictMode("Will it block my light?")).toBe("planning");
  expect(predictMode("Can I object?")).toBe("planning");
  expect(predictMode("Any objections?")).toBe("planning");
  expect(predictMode("NEWS!")).toBe("bbc");
});

test("planning is a place question or a verb, depending on the words around it", () => {
  for (const question of [
    "Is there planning on my street?",
    "Any planning on our road?",
    "Who decides planning on the green?",
    "What is the council planning on my street?",
    "Is planning on my street public?",
    "Who approved planning on Mill Road?",
    "Has there been any planning on Reading Road in Leeds?",
    "Tell me about planning on farmland",
  ]) {
    for (const current of [null, "bbc", "justice"] as const) {
      expect(predictMode(question, current), `${question} (from ${current})`).toBe("planning");
    }
  }
  for (const question of [
    "I'm planning on moving",
    "I am planning on a move",
    "Planning on moving soon, any tips?",
    "Are you planning on it?",
    "We're not planning on that",
    "They have been planning a trip",
    "I'm planning on this road trip",
    "What is Labour planning on the NHS?",
    "What is France planning on the road network?",
  ]) {
    for (const current of [null, "bbc", "justice"] as const) {
      expect(predictMode(question, current), `${question} (from ${current})`).toBeNull();
    }
  }
  // These name the government, which is a news word
  for (const question of [
    "What is the government planning on immigration?",
    "What are ministers planning on tax?",
  ]) {
    expect(predictMode(question), question).toBe("bbc");
    expect(predictMode(question, "bbc"), question).toBeNull();
    expect(predictMode(question, "justice"), question).toBeNull();
  }
  expect(predictMode("My landlord is planning on evicting me")).toBe("justice");
});

test("a chat changes mode only for a question that clearly belongs elsewhere", () => {
  const cases: [string, ModeId, ModeId | null][] = [
    ["What does a planning notice mean?", "bbc", "planning"],
    ["And if I get a county court judgment?", "planning", "justice"],
    ["Is that in the news today?", "justice", "bbc"],
    ["How do I appeal a planning refusal?", "bbc", "planning"],
    // Two planning hints together are enough to leave the news, but not a justice chat
    ["How do I object to an application on my street?", "bbc", "planning"],
    ["There's an application next door. Can I object?", "bbc", "planning"],
    ["Do I need permission for an extension?", "bbc", "planning"],
    ["Do I need permission to build an extension?", "bbc", "planning"],
    ["How do I object to an application?", "justice", null],
    ["Do I need permission for an extension?", "justice", null],
    ["Do I need permission for an extension of time?", "bbc", null],
    ["Why do people object to the application of AI?", "bbc", null],
    ["How do I object to a court application?", "bbc", "justice"],
    // Unclear, so the chat stays where it is
    ["What about in Wales?", "justice", null],
    ["How do I object?", "justice", null],
    ["What did the council say today?", "justice", null],
    ["I'm planning to move, does that matter?", "justice", null],
    // Two modes with an equal claim
    ["Is the court case in the news?", "planning", null],
  ];
  for (const [question, current, expected] of cases) {
    expect(predictMode(question, current), question).toBe(expected);
  }
});

const input = (page: Page) => page.getByRole("textbox", { name: "Ask a question" });
const modeLabel = (page: Page) => page.locator("#chat-form").getByRole("status");

/** Opens the chat with a faked stream. The first `failures` requests are refused. */
async function openChat(page: Page, failures = 0) {
  const sent: { mode: string; question: string }[] = [];
  await page.route("**/api/chat", async (route) => {
    const { mode, messages } = route.request().postDataJSON();
    sent.push({ mode, question: messages.at(-1).content });
    if (sent.length <= failures) return route.fulfill({ status: 500, json: { error: "no" } });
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
  await notice.getByRole("checkbox").check();
  await notice.getByRole("button", { name: "Continue" }).click();
  return sent;
}

async function send(page: Page) {
  await page.getByRole("button", { name: "Send", exact: true }).click();
}

test("each question is sent with its own mode, and the page shows which one", async ({ page }) => {
  const sent = await openChat(page);
  await expect(modeLabel(page)).toContainText("your question decides");

  const steps: [string, ModeId, string][] = [
    ["What is on the news?", "bbc", "Answering: News Companion"],
    ["What does this planning notice mean?", "planning", "Answering: Planning Assistant"],
    ["What about in Wales?", "planning", "Answering: Planning Assistant"],
    ["Can my landlord evict me?", "justice", "Answering: Justice Guide"],
  ];
  for (const [i, [question, mode, label]] of steps.entries()) {
    await input(page).fill(question);
    // While the next question is typed, the label still names the mode of the last answer
    if (i > 0) await expect(modeLabel(page)).toHaveText(steps[i - 1][2]);
    await send(page);
    await expect(page.getByText(ANSWER)).toHaveCount(i + 1);
    await expect(modeLabel(page)).toHaveText(label);
    expect(sent[i]).toEqual({ mode, question });
  }

  // A new chat starts again, without the old chat's mode
  await page.getByRole("button", { name: "New chat" }).click();
  await expect(modeLabel(page)).toContainText("your question decides");
  await input(page).fill("Hello there");
  await send(page);
  await expect(page.getByText(ANSWER)).toHaveCount(1);
  expect(sent.at(-1)).toEqual({ mode: "bbc", question: "Hello there" });
});

test("an edited suggestion keeps its mode, and a cleared one doesn't", async ({ page }) => {
  const sent = await openChat(page);
  await page.getByRole("button", { name: "Local planning objection" }).click();
  await expect(modeLabel(page)).toHaveText("Answering: Planning Assistant");
  await input(page).fill("How long does it take?");
  await expect(modeLabel(page)).toHaveText("Answering: Planning Assistant");
  await input(page).fill("");
  await input(page).fill("How long does it take?");
  await expect(modeLabel(page)).toHaveText("Answering: News Companion");

  await page.locator("#demo-in-chat").getByText("GOV.UK", { exact: true }).click();
  await page.getByRole("button", { name: "Benefits" }).click();
  await input(page).fill("How long does it take?");
  await send(page);
  await expect(page.getByText(ANSWER)).toBeVisible();
  expect(sent.map((s) => s.mode)).toEqual(["justice"]);
});

test("Try again sends a failed question with its own mode", async ({ page }) => {
  const sent = await openChat(page, 1);
  await input(page).fill("Can my landlord evict me?");
  await send(page);
  await expect(page.locator("#chat-form").getByRole("alert")).toBeVisible();
  // Typed but not sent, so it must not change where the failed question goes
  await input(page).fill("What is on the news?");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText(ANSWER)).toBeVisible();
  expect(sent).toEqual([
    { mode: "justice", question: "Can my landlord evict me?" },
    { mode: "justice", question: "Can my landlord evict me?" },
  ]);
});
