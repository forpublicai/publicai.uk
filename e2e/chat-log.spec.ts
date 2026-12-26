import { spawn, type ChildProcess } from "node:child_process";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { inspect } from "node:util";
import { expect, test } from "@playwright/test";
import { POST } from "../src/app/api/chat/route";

// People ask this site about private matters, so nothing they type may reach the server's log. The
// model here is a server on this machine that fails and quotes the question and the key back.

const MARK = "marked-question-7f3a";
const KEY = "not-a-real-key-9c1d";
const QUOTE = `Could not answer "${MARK}" for ${KEY}`;

type Provider = "anthropic" | "openai-compatible";
type Reply = { status?: number; body: string; cut?: boolean };

let model: Server;
let modelURL: string;
let replies: Reply[] = [];
let received: string[] = [];

test.beforeAll(async () => {
  model = createServer(async (req, res) => {
    let body = "";
    for await (const part of req) body += part;
    received.push(body);
    const reply = replies.shift() ?? { status: 400, body: "no reply was set up" };
    const type = reply.status ? "application/json" : "text/event-stream";
    res.writeHead(reply.status ?? 200, { "Content-Type": type });
    if (reply.cut) res.write(reply.body, () => setTimeout(() => res.destroy(), 100));
    else res.end(reply.body);
  });
  await new Promise<void>((resolve) => model.listen(0, "127.0.0.1", resolve));
  modelURL = `http://127.0.0.1:${(model.address() as AddressInfo).port}/v1`;
});

test.afterAll(() => new Promise((resolve) => model.close(resolve)));

test.beforeEach(() => {
  replies = [];
  received = [];
});

const settingsFor = (provider: Provider) => ({
  CHAT_PROVIDER: provider,
  CHAT_BASE_URL: modelURL,
  CHAT_MODEL: "example-model",
  CHAT_API_KEY: KEY,
  ANTHROPIC_API_KEY: KEY,
});

const events = (...data: object[]) => data.map((d) => `data: ${JSON.stringify(d)}\n\n`).join("");

const refusal = (type: string) =>
  JSON.stringify({ type: "error", error: { type, message: QUOTE } });

const anthropicStart = {
  type: "message_start",
  message: { id: "m", model: "example-model", usage: { input_tokens: 1, output_tokens: 1 } },
};
const anthropicText = [
  anthropicStart,
  { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
  { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "Half an" } },
];
const openaiText = { choices: [{ index: 0, delta: { content: "Half an" }, finish_reason: null }] };

const anthropicCall = (name: string, args: string) =>
  events(
    anthropicStart,
    { type: "content_block_start", index: 0, content_block: { type: "tool_use", id: "t1", name } },
    { type: "content_block_delta", index: 0, delta: { type: "input_json_delta", partial_json: args } },
    { type: "content_block_stop", index: 0 },
    { type: "message_delta", delta: { stop_reason: "tool_use" }, usage: { output_tokens: 1 } },
    { type: "message_stop" }
  );
const openaiCall = (name: string, args: string) =>
  events({
    choices: [
      {
        index: 0,
        delta: { tool_calls: [{ index: 0, id: "t1", function: { name, arguments: args } }] },
        finish_reason: "tool_calls",
      },
    ],
  });

const request = (origin: string): [string, RequestInit] => [
  `${origin}/api/chat`,
  {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      mode: "bbc",
      messages: [
        { role: "user", content: `Earlier: ${MARK}` },
        { role: "assistant", content: "Yes?" },
        { role: "user", content: MARK },
      ],
    }),
  },
];

const errorParts = (body: string) => body.split("\n").filter((line) => line.startsWith("3:"));

function expectPrivate(log: string) {
  expect(log).not.toContain(MARK);
  expect(log).not.toContain(KEY);
}

/** Each way to fail: the replies, the page's status, and what the log has to say about it. */
const failures: Record<Provider, [name: string, replies: Reply[], status: number, log: string][]> = {
  anthropic: [
    [
      "refuses the question",
      [{ status: 400, body: refusal("invalid_request_error") }],
      500,
      "before the answer: AI_APICallError, status 400, invalid_request_error",
    ],
    [
      "refuses with an error type nobody knows",
      [{ status: 400, body: refusal(QUOTE) }],
      500,
      "before the answer: AI_APICallError, status 400\n",
    ],
    [
      "is overloaded three times",
      Array(3).fill({ status: 529, body: refusal("overloaded_error") }),
      500,
      "before the answer: AI_APICallError, status 529, overloaded_error, after 3 attempts",
    ],
    [
      "reports an error partway",
      [{ body: events(...anthropicText) + `data: ${refusal("overloaded_error")}\n\n` }],
      200,
      "partway through an answer: overloaded_error",
    ],
    [
      "sends something unreadable partway",
      [{ body: events(...anthropicText) + `data: ${QUOTE}\n\n` }],
      200,
      "partway through an answer: AI_JSONParseError",
    ],
    [
      "stops partway",
      [{ body: events(...anthropicText) }],
      200,
      "partway through an answer: Error, The model server closed the connection before",
    ],
    [
      "is cut off partway",
      [{ body: events(...anthropicText), cut: true }],
      200,
      "partway through an answer: ",
    ],
    [
      "asks for a tool that doesn't exist",
      [{ body: anthropicCall(MARK, "{}") }],
      200,
      "partway through an answer: AI_NoSuchToolError",
    ],
    [
      "calls a tool badly",
      [{ body: anthropicCall("bbc_news_search", JSON.stringify({ wrong: MARK })) }],
      200,
      "partway through an answer: AI_InvalidToolArgumentsError",
    ],
  ],
  "openai-compatible": [
    [
      "refuses the question",
      [{ status: 400, body: refusal("invalid_request_error") }],
      500,
      "before the answer: AI_APICallError, status 400",
    ],
    [
      "reports an error partway",
      [{ body: events(openaiText, { error: { message: QUOTE } }) }],
      200,
      "partway through an answer: Error, The model server reported an error",
    ],
    [
      "sends something unreadable partway",
      [{ body: events(openaiText) + `data: ${QUOTE}\n\n` }],
      200,
      "partway through an answer: Error, The model server sent a line that is not JSON",
    ],
    [
      "stops partway",
      [{ body: events(openaiText) }],
      200,
      "partway through an answer: Error, The model server closed the connection before",
    ],
    [
      "is cut off partway",
      [{ body: events(openaiText), cut: true }],
      200,
      "partway through an answer: ",
    ],
    [
      "calls a tool badly",
      [{ body: openaiCall("bbc_news_search", JSON.stringify({ wrong: MARK })) }],
      200,
      "partway through an answer: AI_InvalidToolArgumentsError",
    ],
  ],
};

for (const provider of ["anthropic", "openai-compatible"] as const) {
  // A copy of the built site, so that what Next.js itself writes to the log counts too.
  test.describe(`the site's log, with ${provider}`, () => {
    let site: ChildProcess;
    let origin: string;
    let log = "";

    test.beforeAll(async () => {
      log = "";
      site = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", "0"], {
        env: { ...process.env, ...settingsFor(provider) },
      });
      site.stdout?.on("data", (data) => (log += data));
      site.stderr?.on("data", (data) => (log += data));
      const address = () => log.match(/http:\/\/localhost:\d+/)?.[0];
      await expect.poll(address, { timeout: 20_000 }).toBeTruthy();
      await expect.poll(() => log, { timeout: 20_000 }).toContain("Ready");
      origin = address()!;
    });

    test.afterAll(async () => {
      const closed = new Promise((resolve) => site.once("exit", resolve));
      site.kill();
      await closed;
    });

    for (const [name, answers, status, line] of failures[provider]) {
      test(`has no question or key when the model ${name}`, async () => {
        log = "";
        replies = [...answers];
        const res = await fetch(...request(origin));
        const body = await res.text();

        // The mark did go out, and the page still gets its error.
        expect(received).toHaveLength(answers.length);
        expect(received[0]).toContain(MARK);
        expect(res.status).toBe(status);
        if (status === 200) expect(errorParts(body)).toEqual(['3:""']);

        await expect.poll(() => log).toContain(`[api/chat] The model call failed ${line}`);
        // Time for anything Next.js would add after the answer has closed.
        await new Promise((resolve) => setTimeout(resolve, 300));
        expectPrivate(log);
        expect(log.match(/\[api\/chat\]/g)).toHaveLength(1);
      });
    }
  });

  // This one runs a search first, so it calls the route in this process, with the feeds faked.
  test(`has no question or key when ${provider} fails after a search`, async () => {
    const realFetch = globalThis.fetch;
    const realError = console.error;
    const realEnv = { ...process.env };
    const logged: unknown[] = [];
    try {
      Object.assign(process.env, settingsFor(provider));
      console.error = (...args) => logged.push(...args);
      globalThis.fetch = async (input, init) =>
        String(input).startsWith(modelURL)
          ? realFetch(input, init)
          : new Response("<rss><channel></channel></rss>");

      const call = provider === "anthropic" ? anthropicCall : openaiCall;
      replies = [
        { body: call("bbc_news_search", JSON.stringify({ query: MARK })) },
        { status: 400, body: refusal("invalid_request_error") },
      ];
      const res = await POST(new Request(...request("http://localhost")));
      // Reading to the end must not throw: Next.js would log the whole error if it did.
      const body = await res.text();

      expect(received).toHaveLength(2);
      expect(res.status).toBe(200);
      expect(errorParts(body)).toEqual(['3:""']);
      const log = inspect(logged, { depth: 10 });
      expect(log).toContain("partway through an answer: AI_APICallError, status 400");
      expectPrivate(log);
    } finally {
      globalThis.fetch = realFetch;
      console.error = realError;
      for (const name of Object.keys(settingsFor(provider))) {
        if (realEnv[name] === undefined) delete process.env[name];
        else process.env[name] = realEnv[name];
      }
    }
  });
}
