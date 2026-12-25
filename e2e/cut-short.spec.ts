import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { inspect } from "node:util";
import { expect, test, type Page } from "@playwright/test";
import { POST } from "../src/app/api/chat/route";
import { CHAT_LIMITS } from "../src/lib/chat-limits";
import { clearNewsCache } from "../src/lib/tools";

// A half answer must not look finished. The page here gets its answers from the real chat route,
// run in this process. The model is a server on this machine, and the news feed is faked.

const QUESTION = "How much is the licence fee?";
const HALF = "Appeal within one month, unless";
const ERROR = "That didn't go through. Try again, or start a new chat.";
const CUT_SHORT = "This answer was cut short";
const STEP_BEFORE = "Let me look.";
const FEED = `<rss><channel><item><title>Licence fee to rise</title>
  <link>https://www.bbc.co.uk/news/fee</link><description>It will be £180.</description>
</item></channel></rss>`;

type Provider = "anthropic" | "openai-compatible";
/**
 * What the reply says at its end. "nothing" stops without a closing message, and "no reason" says
 * only that it is done, as some OpenAI-compatible servers do.
 */
type Ending = "whole" | "length" | "refusal" | "no reason" | "nothing" | "hangs";
interface Reply {
  text: string;
  searches?: boolean;
  ending: Ending;
}

const VARIABLES = [
  "ANTHROPIC_API_KEY",
  "CHAT_PROVIDER",
  "CHAT_BASE_URL",
  "CHAT_MODEL",
  "CHAT_API_KEY",
  "CHAT_SEARCH_FIRST",
];

let model: Server;
let modelURL: string;
let provider: Provider;
let replies: Reply[] = [];
let requests = 0;
let logged: unknown[] = [];

const events = (data: object[]) => data.map((d) => `data: ${JSON.stringify(d)}\n\n`).join("");

function anthropicReply({ text, searches, ending }: Reply): string {
  const reason =
    ending === "length" ? "max_tokens" : ending === "refusal" ? ending : searches ? "tool_use" : "end_turn";
  const call = { type: "tool_use", id: "t1", name: "bbc_news_search" };
  const args = { type: "input_json_delta", partial_json: '{"query":"licence fee"}' };
  return events([
    {
      type: "message_start",
      message: { id: "m", model: "example", usage: { input_tokens: 1, output_tokens: 1 } },
    },
    { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
    { type: "content_block_delta", index: 0, delta: { type: "text_delta", text } },
    { type: "content_block_stop", index: 0 },
    ...(searches
      ? [
          { type: "content_block_start", index: 1, content_block: call },
          { type: "content_block_delta", index: 1, delta: args },
          { type: "content_block_stop", index: 1 },
        ]
      : []),
    ...(ending === "whole" || ending === "length" || ending === "refusal"
      ? [
          { type: "message_delta", delta: { stop_reason: reason }, usage: { output_tokens: 1 } },
          { type: "message_stop" },
        ]
      : []),
  ]);
}

function openaiReply({ text, searches, ending }: Reply): string {
  const reason = ending === "length" ? "length" : searches ? "tool_calls" : "stop";
  const call = { name: "bbc_news_search", arguments: '{"query":"licence fee"}' };
  const parts = events([
    { choices: [{ delta: { content: text } }] },
    ...(searches ? [{ choices: [{ delta: { tool_calls: [{ index: 0, id: "t1", function: call }] } }] }] : []),
    ...(ending === "whole" || ending === "length"
      ? [{ choices: [{ delta: {}, finish_reason: reason }] }]
      : []),
  ]);
  return ending === "no reason" ? `${parts}data: [DONE]\n\n` : parts;
}

const realFetch = globalThis.fetch;
const realError = console.error;
const realEnv = Object.fromEntries(VARIABLES.map((name) => [name, process.env[name]]));

test.beforeAll(async () => {
  model = createServer(async (req, res) => {
    for await (const part of req) void part;
    requests += 1;
    const reply = replies.shift();
    if (!reply) return res.writeHead(400).end();
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    res.write(provider === "anthropic" ? anthropicReply(reply) : openaiReply(reply));
    if (reply.ending !== "hangs") res.end();
  });
  await new Promise<void>((resolve) => model.listen(0, "127.0.0.1", resolve));
  modelURL = `http://127.0.0.1:${(model.address() as AddressInfo).port}/v1`;
});

test.afterAll(async () => {
  model.closeAllConnections();
  await new Promise((resolve) => model.close(resolve));
});

function setUp(name: Provider, searchFirst = "") {
  provider = name;
  requests = 0;
  logged = [];
  clearNewsCache();
  Object.assign(process.env, {
    CHAT_PROVIDER: name,
    CHAT_BASE_URL: modelURL,
    CHAT_MODEL: "example",
    CHAT_API_KEY: "not-a-real-key",
    ANTHROPIC_API_KEY: "not-a-real-key",
    CHAT_SEARCH_FIRST: searchFirst,
  });
  console.error = (...args) => logged.push(...args);
  globalThis.fetch = async (input, init) =>
    String(input).startsWith(modelURL) ? realFetch(input, init) : new Response(FEED);
}

test.afterEach(() => {
  globalThis.fetch = realFetch;
  console.error = realError;
  for (const name of VARIABLES) {
    if (realEnv[name] === undefined) delete process.env[name];
    else process.env[name] = realEnv[name];
  }
});

const chatRequest = (body: string) => new Request("http://localhost/api/chat", { method: "POST", body });

/** Opens the page, with the chat route of this process behind it, and asks the question. */
async function ask(page: Page) {
  await page.route("**/api/chat", async (route) => {
    const res = await POST(chatRequest(route.request().postData()!));
    await route.fulfill({
      status: res.status,
      headers: Object.fromEntries(res.headers),
      body: await res.text(),
    });
  });
  await openAndAsk(page);
}

async function openAndAsk(page: Page) {
  await page.goto("/");
  const notice = page.getByRole("dialog", { name: "Research demo" });
  await notice.getByRole("checkbox").check();
  await notice.getByRole("button", { name: "Continue" }).click();
  await send(page);
}

async function send(page: Page) {
  await page.getByRole("textbox", { name: "Ask a question" }).fill(QUESTION);
  await page.getByRole("button", { name: "Send", exact: true }).click();
}

const conversation = (page: Page) => page.getByLabel("Conversation");
const chatAlert = (page: Page) => page.locator("#chat-form").getByRole("alert");
const copyLink = (page: Page) => page.getByRole("button", { name: "Copy link to this conversation" });

function expectOneLogLine() {
  const log = inspect(logged);
  expect(logged).toHaveLength(1);
  expect(log).toContain("[api/chat] The model call failed partway through an answer: Error, ");
  expect(log).toContain("closed the connection before the answer was finished");
  expect(log).not.toContain(QUESTION);
  expect(log).not.toContain(HALF);
}

for (const name of ["anthropic", "openai-compatible"] as const) {
  test.describe(name, () => {
    const search: Reply = { text: STEP_BEFORE, searches: true, ending: "whole" };

    for (const [when, before] of [["", []], [" after a search", [search]]] as [string, Reply[]][]) {
      test(`an answer that stops early${when} shows the error and can be tried again`, async ({ page }) => {
        setUp(name);
        replies = [...before, { text: HALF, ending: "nothing" }, { text: "It is £180.", ending: "whole" }];
        await ask(page);

        await expect(chatAlert(page)).toHaveText(ERROR);
        await expect(conversation(page).getByText(HALF)).toBeVisible();
        await expect(conversation(page).getByText(CUT_SHORT)).toHaveCount(0);
        expect(requests).toBe(before.length + 1);
        expectOneLogLine();

        await page.getByRole("button", { name: "Try again" }).click();
        await expect(conversation(page).getByText("It is £180.")).toBeVisible();
        await expect(conversation(page).getByText(QUESTION)).toHaveCount(1);
        await expect(conversation(page).getByText(HALF)).toHaveCount(0);
        await expect(chatAlert(page)).toHaveCount(0);
      });

      test(`an answer at the length limit${when} says it was cut short`, async ({ page }) => {
        setUp(name);
        replies = [...before, { text: HALF, ending: "length" }, { text: "It is £180.", ending: "whole" }];
        await ask(page);

        await expect(conversation(page).getByText(CUT_SHORT)).toBeVisible();
        await expect(conversation(page).getByText(HALF)).toBeVisible();
        await expect(chatAlert(page)).toHaveCount(0);
        await expect(copyLink(page)).toHaveCount(0);
        expect(logged).toEqual([]);

        // The next answer is whole, and only the first keeps its note.
        await send(page);
        await expect(conversation(page).getByText("It is £180.")).toBeVisible();
        await expect(conversation(page).getByText(CUT_SHORT)).toHaveCount(1);
        await expect(copyLink(page)).toBeVisible();
      });

      test(`a whole answer${when} shows no error`, async ({ page }) => {
        setUp(name);
        replies = [...before, { text: "It is £180.", ending: "whole" }];
        await ask(page);

        await expect(copyLink(page)).toBeEnabled();
        await expect(conversation(page).getByText("It is £180.")).toBeVisible();
        await expect(conversation(page).getByText(CUT_SHORT)).toHaveCount(0);
        await expect(chatAlert(page)).toHaveCount(0);
        expect(logged).toEqual([]);
      });
    }

    test("a reply that stops early after asking for a search runs no search", async () => {
      setUp(name);
      replies = [{ text: HALF, searches: true, ending: "nothing" }, { text: "Too late.", ending: "whole" }];
      const messages = [{ role: "user", content: QUESTION }];
      const res = await POST(chatRequest(JSON.stringify({ mode: "bbc", messages })));
      const body = await res.text();

      expect(body).toContain(HALF);
      expect(body.match(/^3:/gm)).toHaveLength(1);
      expect(body).not.toMatch(/^[9a]:/m);
      expect(requests).toBe(1);
      expectOneLogLine();
    });

    test("an answer that is still searching at its last step says it was cut short", async ({ page }) => {
      setUp(name);
      replies = Array(CHAT_LIMITS.answerSteps).fill(search);
      await ask(page);

      await expect(conversation(page).getByText(CUT_SHORT)).toHaveCount(1);
      await expect(chatAlert(page)).toHaveCount(0);
      expect(requests).toBe(CHAT_LIMITS.answerSteps);
    });

    test("a visitor who leaves partway puts nothing in the log", async () => {
      setUp(name);
      replies = [{ text: HALF, ending: "hangs" }];
      const messages = [{ role: "user", content: QUESTION }];
      const res = await POST(chatRequest(JSON.stringify({ mode: "bbc", messages })));
      const reader = res.body!.getReader();
      expect(new TextDecoder().decode((await reader.read()).value)).toContain(HALF);
      await reader.cancel();
      await new Promise((resolve) => setTimeout(resolve, 300));
      expect(logged).toEqual([]);
    });

    test.describe("when the site searches first", () => {
      test("an answer that stops early shows the error", async ({ page }) => {
        setUp(name, "bbc");
        replies = [{ text: `QUOTE: NONE\nANSWER: ${HALF} you`, ending: "nothing" }];
        await ask(page);

        await expect(chatAlert(page)).toHaveText(ERROR);
        await expect(conversation(page).getByText(HALF)).toBeVisible();
        expectOneLogLine();
      });

      test("an answer at the length limit says it was cut short", async ({ page }) => {
        setUp(name, "bbc");
        replies = [{ text: `QUOTE: NONE\nANSWER: ${HALF}`, ending: "length" }];
        await ask(page);

        await expect(conversation(page).getByText(HALF)).toBeVisible();
        await expect(conversation(page).getByText(CUT_SHORT)).toBeVisible();
        await expect(chatAlert(page)).toHaveCount(0);
      });

      test("a reply cut off before its answer gets the site's own whole sentence", async ({ page }) => {
        setUp(name, "bbc");
        replies = [{ text: 'QUOTE: [1] "It will', ending: "length" }];
        await ask(page);

        await expect(conversation(page).getByText("could not put an answer together")).toBeVisible();
        await expect(conversation(page).getByText(CUT_SHORT)).toHaveCount(0);
      });
    });
  });
}

for (const searchFirst of ["", "bbc"]) {
  const when = searchFirst && " when the site searches first";
  test(`an answer the model refuses to finish${when} says it was cut short`, async ({ page }) => {
    setUp("anthropic", searchFirst);
    replies = [{ text: `${searchFirst && "QUOTE: NONE\nANSWER: "}${HALF}`, ending: "refusal" }];
    await ask(page);

    await expect(conversation(page).getByText(CUT_SHORT)).toBeVisible();
    await expect(conversation(page).getByText(HALF)).toBeVisible();
    await expect(chatAlert(page)).toHaveCount(0);
    await expect(copyLink(page)).toHaveCount(0);
  });

  test(`a whole answer from a server that gives no reason${when} has no note`, async ({ page }) => {
    setUp("openai-compatible", searchFirst);
    const text = `${searchFirst && "QUOTE: NONE\nANSWER: "}It is £180.`;
    replies = [{ text, ending: "no reason" }];
    await ask(page);

    await expect(copyLink(page)).toBeEnabled();
    await expect(conversation(page).getByText("It is £180.")).toBeVisible();
    await expect(conversation(page).getByText(CUT_SHORT)).toHaveCount(0);
    await expect(chatAlert(page)).toHaveCount(0);
  });
}

test("an answer that reaches the page without its closing part says it was cut short", async ({ page }) => {
  await page.route("**/api/chat", (route) =>
    route.fulfill({
      headers: { "Content-Type": "text/plain; charset=utf-8", "X-Vercel-AI-Data-Stream": "v1" },
      body: `0:${JSON.stringify(HALF)}\n`,
    })
  );
  await openAndAsk(page);

  await expect(conversation(page).getByText(CUT_SHORT)).toBeVisible();
  await expect(conversation(page).getByText(HALF)).toBeVisible();
  await expect(copyLink(page)).toHaveCount(0);
});

test("stopping an answer partway shows no error", async ({ page }) => {
  // An answer that never ends, and stops the way a real request does when the page gives it up
  await page.addInitScript((half) => {
    const realPageFetch = window.fetch;
    window.fetch = async (input, init) => {
      if (!String(input).includes("/api/chat")) return realPageFetch(input, init);
      const body = new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(`0:${JSON.stringify(half)}\n`));
          init?.signal?.addEventListener("abort", () => {
            document.documentElement.dataset.stopped = "yes";
            controller.error(new DOMException("Stopped", "AbortError"));
          });
        },
      });
      return new Response(body, { headers: { "X-Vercel-AI-Data-Stream": "v1" } });
    };
  }, HALF);
  await ask(page);
  await expect(conversation(page).getByText(HALF)).toBeVisible();

  await page.getByRole("button", { name: "New chat" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-stopped", "yes");
  await expect(page.getByRole("heading", { name: "Welcome to Public AI" })).toBeVisible();
  await expect(chatAlert(page)).toHaveCount(0);
  await expect(conversation(page).getByText(CUT_SHORT)).toHaveCount(0);
});
