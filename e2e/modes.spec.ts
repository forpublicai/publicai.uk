import { expect, test, type Page } from "@playwright/test";

const GOVUK_RESULT = {
  title: "Example guidance page",
  url: "https://www.gov.uk/example-guidance",
  summary: "",
  published: "",
  source: "GOV.UK",
};
const LEGISLATION_RESULT = {
  title: "Example Act",
  url: "https://www.legislation.gov.uk/example-act",
  summary: "",
  published: "",
  source: "legislation.gov.uk",
};

// One line each of the AI SDK's data stream.
const text = (value: string) => `0:${JSON.stringify(value)}\n`;
const toolCall = (toolCallId: string, toolName: string, query: string) =>
  `9:${JSON.stringify({ toolCallId, toolName, args: { query } })}\n`;
const toolResult = (toolCallId: string, results: object[], error?: string) =>
  `a:${JSON.stringify({ toolCallId, result: { results, resultCount: results.length, error } })}\n`;
const finish = `d:${JSON.stringify({ finishReason: "stop", usage: { promptTokens: 1, completionTokens: 1 } })}\n`;

interface ChatRequest {
  mode: string;
  messages: { role: string; content: string }[];
}

/** Answers every chat request with a whole stream at once, and keeps what was sent. */
async function fakeAnswer(page: Page, ...lines: string[]): Promise<ChatRequest[]> {
  const sent: ChatRequest[] = [];
  await page.route("**/api/chat", async (route) => {
    sent.push(route.request().postDataJSON());
    await route.fulfill({
      status: 200,
      headers: { "Content-Type": "text/plain; charset=utf-8", "X-Vercel-AI-Data-Stream": "v1" },
      body: lines.join(""),
    });
  });
  return sent;
}

type LiveWindow = Window & { chatStream?: ReadableStreamDefaultController<Uint8Array> };

/** Leaves the answer open, so a test can look at the page between two lines of the stream. */
async function fakeLiveAnswer(page: Page) {
  await page.addInitScript(() => {
    const realFetch = window.fetch;
    window.fetch = async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (!url.endsWith("/api/chat")) return realFetch(input, init);
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          (window as LiveWindow).chatStream = controller;
        },
      });
      return new Response(body, { headers: { "X-Vercel-AI-Data-Stream": "v1" } });
    };
  });
  return {
    send: async (...lines: string[]) => {
      await page.waitForFunction(() => (window as LiveWindow).chatStream);
      await page.evaluate(
        (chunk) => (window as LiveWindow).chatStream!.enqueue(new TextEncoder().encode(chunk)),
        lines.join("")
      );
    },
    end: () => page.evaluate(() => (window as LiveWindow).chatStream!.close()),
  };
}

async function openDemo(page: Page) {
  await page.goto("/");
  const notice = page.getByRole("dialog", { name: "Research demo" });
  await notice.getByRole("checkbox").check();
  await notice.getByRole("button", { name: "Continue" }).click();
  await expect(notice).toBeHidden();
}

/** Picks a suggestion on the welcome screen and sends it as it stands. */
async function sendSuggestion(page: Page, name: string) {
  await page.getByRole("button", { name, exact: true }).click();
  await page.getByRole("button", { name: "Send", exact: true }).click();
}

const conversation = (page: Page) => page.getByLabel("Conversation");
// Next.js adds its own empty role="alert" element, so look for ours inside the chat form.
const chatAlert = (page: Page) => page.locator("#chat-form").getByRole("alert");

/** The trace beside the chat: one line for each public source, with what happened to it. */
async function expectTrace(page: Page, trace: { bbc: string; govuk: string; legislation: string }) {
  await expect(page.locator("#demo-in-chat").getByRole("listitem")).toHaveText([
    `BBC News feed${trace.bbc}`,
    `GOV.UK${trace.govuk}`,
    `legislation.gov.uk${trace.legislation}`,
  ]);
}

const MODES = [
  {
    mode: "justice",
    suggestion: "Judgment letter",
    question: "I've received a county court judgment letter — what does it mean?",
    tool: "legislation_search",
    result: LEGISLATION_RESULT,
    trace: { bbc: "Not checked yet", govuk: "Not checked yet", legislation: "Source checked" },
  },
  {
    mode: "planning",
    suggestion: "Local planning objection",
    question: "There's a planning application for flats on my street — how do I object?",
    tool: "planning_search",
    result: GOVUK_RESULT,
    trace: { bbc: "Not checked yet", govuk: "Source checked", legislation: "Not checked yet" },
  },
];

for (const { mode, suggestion, question, tool, result, trace } of MODES) {
  test(`${mode}: a suggested question is sent in its mode and answered`, async ({ page }) => {
    const answer = `Here is a ${mode} answer. Source: ${result.title}, ${result.url}`;
    const sent = await fakeAnswer(
      page,
      toolCall("1", tool, "example"),
      toolResult("1", [result]),
      text(answer),
      finish
    );
    await openDemo(page);
    await sendSuggestion(page, suggestion);

    await expect(conversation(page).getByText(question)).toBeVisible();
    await expect(conversation(page).getByText(answer)).toBeVisible();
    await expect(chatAlert(page)).toHaveCount(0);
    await expectTrace(page, trace);

    expect(sent).toHaveLength(1);
    expect(sent[0].mode).toBe(mode);
    expect(sent[0].messages.map(({ role, content }) => ({ role, content }))).toEqual([
      { role: "user", content: question },
    ]);
  });
}

test("the trace follows each tool call while the answer is still coming in", async ({ page }) => {
  const stream = await fakeLiveAnswer(page);
  await openDemo(page);
  await expectTrace(page, { bbc: "Not checked yet", govuk: "Not checked yet", legislation: "Not checked yet" });
  await sendSuggestion(page, "Judgment letter");

  await stream.send(toolCall("1", "legislation_search", "county courts"));
  await expectTrace(page, { bbc: "Not checked yet", govuk: "Not checked yet", legislation: "Checking…" });

  await stream.send(
    toolResult("1", [LEGISLATION_RESULT]),
    toolCall("2", "gov_guidance_search", "county court judgment")
  );
  await expectTrace(page, { bbc: "Not checked yet", govuk: "Checking…", legislation: "Source checked" });

  await stream.send(toolResult("2", [GOVUK_RESULT]), text("Here is an answer from two sources."), finish);
  await stream.end();
  await expectTrace(page, { bbc: "Not checked yet", govuk: "Source checked", legislation: "Source checked" });
  await expect(conversation(page).getByText("Here is an answer from two sources.")).toBeVisible();
});

test("a tool that fails is shown as not reached, and the answer still arrives", async ({ page }) => {
  await fakeAnswer(
    page,
    toolCall("1", "legislation_search", "county courts"),
    toolCall("2", "gov_guidance_search", "county court judgment"),
    toolResult("1", [], "legislation.gov.uk returned 503"),
    toolResult("2", [GOVUK_RESULT]),
    text("Legislation could not be searched, but GOV.UK has guidance."),
    finish
  );
  await openDemo(page);
  await sendSuggestion(page, "Judgment letter");

  await expect(conversation(page).getByText("Legislation could not be searched, but GOV.UK has guidance.")).toBeVisible();
  await expectTrace(page, { bbc: "Not checked yet", govuk: "Source checked", legislation: "Could not be reached" });
  await expect(page.getByText("returned 503")).toHaveCount(0);
  await expect(chatAlert(page)).toHaveCount(0);
});

test("a tool that finds nothing is shown as checked, not as a failure", async ({ page }) => {
  await fakeAnswer(
    page,
    toolCall("1", "planning_search", "loft conversion"),
    toolResult("1", []),
    text("I found nothing on this in the sources I searched."),
    finish
  );
  await openDemo(page);
  await sendSuggestion(page, "Local planning objection");

  await expect(conversation(page).getByText("I found nothing on this in the sources I searched.")).toBeVisible();
  await expectTrace(page, { bbc: "Not checked yet", govuk: "Source checked", legislation: "Not checked yet" });
  await expect(chatAlert(page)).toHaveCount(0);
});
