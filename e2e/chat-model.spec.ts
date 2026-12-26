import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test } from "@playwright/test";
import { POST } from "../src/app/api/chat/route";
import { parseMessages } from "../src/lib/chat-limits";
import { modes } from "../src/lib/modes";

// These call the route handler in this process. The OpenAI-compatible model is a real server on
// this machine, and every other outgoing request is faked.

interface ModelRequest {
  url?: string;
  headers: IncomingHttpHeaders;
  body: {
    model: string;
    stream: boolean;
    max_tokens: number;
    messages: {
      role: string;
      content: string;
      tool_call_id?: string;
      tool_calls?: { id: string; type: string; function: { name: string; arguments: string } }[];
    }[];
    tools: { type: string; function: { name: string; parameters: { required: string[] } } }[];
  };
}

type Reply = { status?: number; body: string };

const VARIABLES = [
  "ANTHROPIC_API_KEY",
  "CHAT_PROVIDER",
  "CHAT_BASE_URL",
  "CHAT_MODEL",
  "CHAT_API_KEY",
];

const FEED = `<rss><channel>
  <item><title>Licence fee to rise</title><link>https://www.bbc.co.uk/news/1</link>
  <description>The licence fee is going up.</description></item>
  <item><title>Licence fee explained</title><link>https://www.bbc.co.uk/news/2</link>
  <description>What the licence fee pays for.</description></item>
</channel></rss>`;

const events = (...chunks: object[]): Reply => ({
  body: [...chunks.map((c) => JSON.stringify(c)), "[DONE]"].map((d) => `data: ${d}\n\n`).join(""),
});
const chunk = (delta: object, finish_reason: string | null = null) => ({
  choices: [{ index: 0, delta, finish_reason }],
});
const call = (index: number, id: string | undefined, name: string, args: string) => ({
  index,
  id,
  type: "function",
  function: { name, arguments: args },
});

const textReply = events(
  chunk({ role: "assistant", content: "" }),
  chunk({ content: "The fee is " }),
  chunk({ content: "going up \u2013 see BBC News." }),
  chunk({}, "stop")
);
/** Asks for one search, with the arguments split across chunks as real servers send them. */
const toolReply = (id: string | undefined, finish = "tool_calls") =>
  events(
    chunk({ role: "assistant", content: null }),
    chunk({ tool_calls: [call(0, id, "bbc_news_search", "")] }),
    chunk({ tool_calls: [{ index: 0, function: { arguments: '{"query":"lic' } }] }),
    chunk({ tool_calls: [{ index: 0, function: { arguments: 'ence fee"}' } }] }),
    chunk({}, finish)
  );

let server: Server;
let baseURL: string;
let received: ModelRequest[] = [];
let replies: Reply[] = [];
let otherRequests: { url: string; init?: RequestInit }[] = [];

const realFetch = globalThis.fetch;
const realError = console.error;
const realEnv = Object.fromEntries(VARIABLES.map((name) => [name, process.env[name]]));

test.beforeAll(async () => {
  server = createServer(async (req, res) => {
    const parts: Buffer[] = [];
    for await (const part of req) parts.push(part);
    received.push({
      url: req.url,
      headers: req.headers,
      body: JSON.parse(Buffer.concat(parts).toString()),
    });
    const reply = replies.shift() ?? { status: 400, body: "no reply was set up" };
    res.writeHead(reply.status ?? 200, { "Content-Type": "text/event-stream" });
    // Written in small pieces, so that lines and characters are cut anywhere.
    const bytes = Buffer.from(reply.body);
    for (let i = 0; i < bytes.length; i += 7) res.write(bytes.subarray(i, i + 7));
    res.end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseURL = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
});

test.afterAll(() => new Promise((resolve) => server.close(resolve)));

test.beforeEach(() => {
  received = [];
  replies = [];
  otherRequests = [];
  for (const name of VARIABLES) delete process.env[name];
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url.startsWith(baseURL)) return realFetch(input, init);
    otherRequests.push({ url, init });
    if (url.startsWith("https://feeds.bbci.co.uk/")) return new Response(FEED);
    return new Response("{}", { status: 400 });
  };
});

test.afterEach(() => {
  globalThis.fetch = realFetch;
  console.error = realError;
  for (const name of VARIABLES) {
    if (realEnv[name] === undefined) delete process.env[name];
    else process.env[name] = realEnv[name];
  }
});

const useFakeServer = () =>
  Object.assign(process.env, {
    CHAT_PROVIDER: "openai-compatible",
    CHAT_BASE_URL: baseURL,
    CHAT_MODEL: "example-model",
    CHAT_API_KEY: "not-a-real-key",
  });

const ask = async (messages: object[] = [{ role: "user", content: "Is the fee going up?" }]) => {
  const res = await POST(
    new Request("http://localhost/api/chat", {
      method: "POST",
      body: JSON.stringify({ mode: "bbc", messages }),
    })
  );
  return { status: res.status, body: await res.text() };
};

/** The page's stream has one part a line: a code, a colon and JSON. */
const parts = (body: string, code: string) =>
  body
    .split("\n")
    .filter((line) => line.startsWith(`${code}:`))
    .map((line) => JSON.parse(line.slice(code.length + 1)));

test.describe("an OpenAI-compatible server", () => {
  test("answers a question after a tool call", async () => {
    useFakeServer();
    replies = [toolReply("call_1"), textReply];

    const { status, body } = await ask();
    expect(status).toBe(200);

    // What the page gets: the call, its result, then the answer.
    expect(parts(body, "9")).toEqual([
      { toolCallId: "call_1", toolName: "bbc_news_search", args: { query: "licence fee" } },
    ]);
    const [result] = parts(body, "a");
    expect(result.toolCallId).toBe("call_1");
    expect(JSON.stringify(result.result)).toContain("Licence fee to rise");
    expect(parts(body, "0").join("")).toBe("The fee is going up \u2013 see BBC News.");
    expect(parts(body, "3")).toEqual([]);

    // What the server gets.
    expect(received).toHaveLength(2);
    const [first, second] = received;
    expect(first.url).toBe("/v1/chat/completions");
    expect(first.headers.authorization).toBe("Bearer not-a-real-key");
    expect(first.body).toMatchObject({ model: "example-model", stream: true, max_tokens: 2_000 });
    expect(first.body.messages.map((m) => m.role)).toEqual(["system", "user"]);
    expect(first.body.messages[0].content).toBe(modes.bbc.systemPrompt);
    expect(first.body.messages[1].content).toBe("Is the fee going up?");
    expect(first.body.tools).toHaveLength(1);
    expect(first.body.tools[0]).toMatchObject({
      type: "function",
      function: { name: "bbc_news_search", parameters: { required: ["query"] } },
    });

    // The second request carries the call and what the search found.
    const [assistant, tool] = second.body.messages.slice(-2);
    expect(assistant).toEqual({
      role: "assistant",
      content: "",
      tool_calls: [
        {
          id: "call_1",
          type: "function",
          function: { name: "bbc_news_search", arguments: '{"query":"licence fee"}' },
        },
      ],
    });
    expect(tool).toMatchObject({ role: "tool", tool_call_id: "call_1" });
    expect(tool.content).toContain("Licence fee to rise");

    // Nothing went to the other provider.
    expect(otherRequests.filter((r) => !r.url.startsWith("https://feeds.bbci.co.uk/"))).toEqual([]);
  });

  test("runs two searches from one step", async () => {
    useFakeServer();
    replies = [
      events(
        chunk({ tool_calls: [call(0, "call_a", "bbc_news_search", '{"query":"licence"}')] }),
        chunk({ tool_calls: [call(1, "call_b", "bbc_news_search", '{"query":"fee"}')] }),
        chunk({}, "tool_calls")
      ),
      textReply,
    ];
    const { body } = await ask();
    expect(parts(body, "9").map((c) => [c.toolCallId, c.args.query])).toEqual([
      ["call_a", "licence"],
      ["call_b", "fee"],
    ]);
    expect(received[1].body.messages.slice(-2).map((m) => m.tool_call_id)).toEqual([
      "call_a",
      "call_b",
    ]);
  });

  // The page sends tool calls back with the next question, and the route refuses unusual ids.
  for (const [name, id] of [
    ["with characters the route refuses", "functions.bbc_news_search:0"],
    ["missing", undefined],
  ] as const) {
    test(`replaces a tool call id that is ${name}`, async () => {
      useFakeServer();
      replies = [toolReply(id, "stop"), textReply];
      const { body } = await ask();
      const [toolCall] = parts(body, "9");
      const [{ result }] = parts(body, "a");
      expect(received[1].body.messages.at(-1)?.tool_call_id).toBe(toolCall.toolCallId);

      const next = parseMessages(
        [
          { role: "user", content: "Is the fee going up?" },
          {
            role: "assistant",
            content: "",
            toolInvocations: [{ state: "result", ...toolCall, result }],
          },
          { role: "user", content: "When?" },
        ],
        ["bbc_news_search"]
      );
      expect(next.ok).toBe(true);
    });
  }

  test("an error status is a clean error, with no key or question in the log", async () => {
    useFakeServer();
    replies = [{ status: 401, body: '{"error":{"message":"bad key"}}' }];
    const logged: unknown[] = [];
    console.error = (...args) => logged.push(...args);

    const { status, body } = await ask();
    expect(status).toBe(500);
    expect(JSON.parse(body).error).toBe("Something went wrong. Please try again.");

    const { inspect } = await import("node:util");
    const log = inspect(logged, { depth: 10 });
    expect(log).toContain("status 401");
    expect(log).not.toContain("not-a-real-key");
    expect(log).not.toContain("Is the fee going up?");
  });

  test("an answer that breaks off is an error, not a finished answer", async () => {
    useFakeServer();
    replies = [{ body: `data: ${JSON.stringify(chunk({ content: "The fee" }))}\n\n` }];
    const { body } = await ask();
    expect(parts(body, "0")).toEqual(["The fee"]);
    expect(parts(body, "3")).toHaveLength(1);
  });

  test("an error in the middle of an answer reaches the page", async () => {
    useFakeServer();
    replies = [events(chunk({ content: "The fee" }), { error: { message: "overloaded" } })];
    const { body } = await ask();
    expect(parts(body, "3")).toHaveLength(1);
  });
});

test.describe("settings", () => {
  const anthropicRequest = async () => {
    await ask();
    expect(received).toEqual([]);
    expect(otherRequests).toHaveLength(1);
    const { url, init } = otherRequests[0];
    return {
      url,
      key: new Headers(init?.headers).get("x-api-key"),
      model: JSON.parse(String(init?.body)).model,
    };
  };

  test("with nothing set, the site uses the model it always has", async () => {
    process.env.ANTHROPIC_API_KEY = "not-a-real-key";
    expect(await anthropicRequest()).toEqual({
      url: "https://api.anthropic.com/v1/messages",
      key: "not-a-real-key",
      model: "claude-sonnet-4-6",
    });
  });

  test("the address and model can change without changing provider", async () => {
    Object.assign(process.env, {
      ANTHROPIC_API_KEY: "not-a-real-key",
      CHAT_BASE_URL: "https://models.example.org/v1",
      CHAT_MODEL: "another-model",
    });
    expect(await anthropicRequest()).toEqual({
      url: "https://models.example.org/v1/messages",
      key: "not-a-real-key",
      model: "another-model",
    });
  });

  const incomplete: [name: string, change: Record<string, string>, error: string][] = [
    ["nothing", { CHAT_PROVIDER: "" }, "ANTHROPIC_API_KEY is missing."],
    ["no address", { CHAT_BASE_URL: "" }, "CHAT_BASE_URL is missing."],
    ["no model", { CHAT_MODEL: "" }, "CHAT_MODEL is missing."],
    ["no key", { CHAT_API_KEY: "" }, "CHAT_API_KEY is missing."],
    ["a bad address", { CHAT_BASE_URL: "example.org/v1" }, "CHAT_BASE_URL is not a web address."],
    [
      "an unknown provider",
      { CHAT_PROVIDER: "other" },
      "CHAT_PROVIDER must be anthropic or openai-compatible.",
    ],
  ];
  for (const [name, change, error] of incomplete) {
    test(`says what is wrong with ${name}`, async () => {
      Object.assign(useFakeServer(), change);
      const { status, body } = await ask();
      expect(status).toBe(500);
      expect(JSON.parse(body).error).toBe(`The demo is not yet configured. ${error}`);
      expect(received).toEqual([]);
    });
  }
});
