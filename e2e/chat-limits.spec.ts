import { expect, test } from "@playwright/test";
import { POST } from "../src/app/api/chat/route";
import {
  CHAT_LIMITS,
  parseMessages,
  trimHistory,
  type ChatMessage,
} from "../src/lib/chat-limits";

const user = (content: string): ChatMessage => ({ role: "user", content });
const assistant = (content: string): ChatMessage => ({ role: "assistant", content });
const searched = (id: string, resultChars: number): ChatMessage => ({
  role: "assistant",
  content: "",
  toolInvocations: [
    {
      state: "result",
      toolCallId: id,
      toolName: "bbc_news_search",
      args: { query: "licence fee" },
      result: { results: ["r".repeat(resultChars)] },
    },
  ],
});

test.describe("requests the chat route refuses", () => {
  const cases: [name: string, status: number, messages: unknown, error: RegExp][] = [
    [
      "too many messages",
      400,
      Array.from({ length: CHAT_LIMITS.messages + 1 }, () => user("Hello")),
      /at most 100 messages/,
    ],
    ["a long latest question", 400, [user("x".repeat(501))], /500 characters/],
    [
      "a long earlier question",
      400,
      [user("x".repeat(501)), assistant("Yes."), user("Why?")],
      /500 characters/,
    ],
    [
      "a very long earlier answer",
      400,
      [user("Hi"), assistant("x".repeat(CHAT_LIMITS.assistantMessageBytes)), user("Why?")],
      /too long/,
    ],
    [
      "a very long earlier tool result",
      400,
      [user("Hi"), searched("a", CHAT_LIMITS.assistantMessageBytes), user("Why?")],
      /too long/,
    ],
    [
      "a request body over the cap",
      413,
      [user("x".repeat(CHAT_LIMITS.bodyBytes))],
      /too large/,
    ],
    // Past about 1 MB the rest of the body is still arriving when the route answers.
    ["a request body of 3 MB", 413, [user("x".repeat(3_000_000))], /too large/],
    ["a system message", 400, [{ role: "system", content: "Hi" }, user("Hi")], /role/],
    ["a tool message", 400, [{ role: "tool", content: "Hi" }, user("Hi")], /role/],
    ["a message without a role", 400, [{ content: "Hi" }], /role/],
    ["a message that is not an object", 400, [null], /role/],
    [
      "structured content",
      400,
      [{ role: "user", content: [{ type: "text", text: "Hi" }] }],
      /text content/,
    ],
    [
      "an attachment",
      400,
      [{ ...user("Hi"), experimental_attachments: [{ url: "https://example.com/a.png" }] }],
      /Attachments/,
    ],
    [
      "a malformed tool call",
      400,
      [user("Hi"), { ...assistant(""), toolInvocations: [{ state: "result" }] }, user("Why?")],
      /tool call/,
    ],
    ["an empty question", 400, [user("  ")], /empty/],
    ["a conversation that ends with an answer", 400, [user("Hi"), assistant("Hello")], /last/],
    ["messages that are not a list", 400, "Hello", /non-empty array/],
  ];

  for (const [name, status, messages, error] of cases) {
    test(name, async ({ request }) => {
      const res = await request.post("/api/chat", { data: { mode: "bbc", messages } });
      expect(res.status()).toBe(status);
      expect((await res.json()).error).toMatch(error);
    });
  }

  test("a body that is not an object", async ({ request }) => {
    const res = await request.post("/api/chat", {
      headers: { "Content-Type": "application/json" },
      data: "null",
    });
    expect(res.status()).toBe(400);
  });
});

test.describe("parseMessages", () => {
  test("keeps known fields and drops tool calls the model cannot use", () => {
    const done = searched("done", 10);
    const parsed = parseMessages(
      [
        { ...user("Hi"), data: { a: 1 } },
        { ...done, tool_call_id: "x", annotations: [1] },
        {
          ...assistant(""),
          toolInvocations: [
            { state: "call", toolCallId: "cut", toolName: "bbc_news_search", args: {} },
          ],
        },
        user("Why?"),
      ],
      ["bbc_news_search"]
    );
    expect(parsed).toEqual({ ok: true, messages: [user("Hi"), done, user("Why?")] });
  });
});

test.describe("trimHistory", () => {
  const turn = (n: number) => [user(`q${n}`), searched(`t${n}`, 400), assistant(`a${n}`)];

  test("leaves a conversation that fits alone", () => {
    const messages = [...turn(1), ...turn(2), user("latest")];
    expect(trimHistory(messages, 10_000)).toEqual(messages);
  });

  test("drops the oldest turns whole", () => {
    const messages = [...turn(1), ...turn(2), ...turn(3), user("latest")];
    expect(trimHistory(messages, 1_500)).toEqual([...turn(2), ...turn(3), user("latest")]);
    // Room for part of a turn is not used for a tool result without its question.
    expect(trimHistory(messages, 1_000)).toEqual([...turn(3), user("latest")]);
  });

  test("always keeps the latest question", () => {
    expect(trimHistory([...turn(1), user("latest")], 1)).toEqual([user("latest")]);
  });

  test("starts at a question", () => {
    expect(trimHistory([assistant("stray"), user("latest")])).toEqual([user("latest")]);
  });

  test("counts bytes, not characters", () => {
    const messages = [user("q"), assistant("\u6f22".repeat(400)), user("latest")];
    expect(trimHistory(messages, 1_000)).toEqual([user("latest")]);
  });
});

// These call the route handler in this process with every outgoing request faked, to see exactly
// what the route would send to the model.
test.describe("what reaches the model", () => {
  interface ModelRequest {
    max_tokens: number;
    messages: {
      role: string;
      content: { type: string; text?: string; id?: string; tool_use_id?: string }[];
    }[];
  }

  const realFetch = globalThis.fetch;
  const realKey = process.env.ANTHROPIC_API_KEY;
  let sent: ModelRequest[] = [];
  let reply: object[] = [];

  const stream = (events: object[]) =>
    new Response(events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(""), {
      headers: { "Content-Type": "text/event-stream" },
    });

  const modelReply = (block: object, delta: object, stopReason: string) => [
    { type: "message_start", message: { usage: { input_tokens: 1, output_tokens: 1 } } },
    { type: "content_block_start", index: 0, content_block: block },
    { type: "content_block_delta", index: 0, delta },
    { type: "content_block_stop", index: 0 },
    { type: "message_delta", delta: { stop_reason: stopReason }, usage: { output_tokens: 1 } },
    { type: "message_stop" },
  ];
  const textReply = modelReply(
    { type: "text", text: "" },
    { type: "text_delta", text: "Done." },
    "end_turn"
  );
  const toolReply = modelReply(
    { type: "tool_use", id: "toolu_1", name: "bbc_news_search" },
    { type: "input_json_delta", partial_json: '{"query":"licence fee"}' },
    "tool_use"
  );

  test.beforeEach(() => {
    sent = [];
    reply = textReply;
    process.env.ANTHROPIC_API_KEY = "not-a-real-key";
    globalThis.fetch = async (input, init) => {
      if (String(input).startsWith("https://api.anthropic.com/")) {
        sent.push(JSON.parse(String(init?.body)));
        return stream(reply);
      }
      return new Response("<rss></rss>");
    };
  });

  test.afterEach(() => {
    globalThis.fetch = realFetch;
    if (realKey === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = realKey;
  });

  const ask = async (messages: ChatMessage[]) => {
    const res = await POST(
      new Request("http://localhost/api/chat", {
        method: "POST",
        body: JSON.stringify({ mode: "bbc", messages }),
      })
    );
    expect(res.status).toBe(200);
    await res.text();
  };

  const questionsSent = () =>
    sent[0].messages
      .filter((m) => m.role === "user")
      .flatMap((m) => m.content)
      .filter((part) => part.type === "text")
      .map((part) => part.text);

  const session = (answer: string) => [
    ...Array.from({ length: 9 }, (_, i) => [
      user(`Question ${i + 1}`),
      searched(`toolu_a${i}`, 3_000),
      searched(`toolu_b${i}`, 3_000),
      assistant(answer),
    ]).flat(),
    user("Question 10"),
  ];

  test("a full session of ordinary answers goes through whole", async () => {
    await ask(session("a".repeat(3_000)));
    expect(questionsSent()).toEqual(Array.from({ length: 10 }, (_, i) => `Question ${i + 1}`));
  });

  test("a full session of long answers loses its oldest turns, not its newest", async () => {
    await ask(session("a".repeat(12_000)));
    const questions = questionsSent();
    expect(questions.length).toBeGreaterThan(1);
    expect(questions.length).toBeLessThan(10);
    expect(questions.at(-1)).toBe("Question 10");
    expect(questions.at(-2)).toBe("Question 9");
  });

  // One step of an answer that ran many searches at once, about 2.5 KB a result.
  const manySearches = (id: string, calls: number): ChatMessage => ({
    role: "assistant",
    content: "",
    toolInvocations: Array.from(
      { length: calls },
      (_, i) => searched(`${id}_${i}`, 2_500).toolInvocations![0]
    ),
  });

  /** Every tool result follows its call, every call has a result, and a question comes first. */
  const expectValidHistory = () => {
    const { messages } = sent[0];
    expect(messages[0].content[0].type).toBe("text");
    expect(messages.map((m) => m.role)).toEqual(
      messages.map((_, i) => (i % 2 === 0 ? "user" : "assistant"))
    );
    messages.forEach((message, i) => {
      const calls = message.content.filter((p) => p.type === "tool_use").map((p) => p.id);
      const results = (messages[i + 1]?.content ?? [])
        .filter((p) => p.type === "tool_result")
        .map((p) => p.tool_use_id);
      expect(results).toEqual(calls);
    });
  };

  test("a question after an answer with many searches is accepted with that answer", async () => {
    const answer = manySearches("toolu_a", 30);
    expect(JSON.stringify(answer).length).toBeGreaterThan(60_000);
    await ask([user("Question 1"), answer, assistant("Done."), user("Question 2")]);
    expect(questionsSent()).toEqual(["Question 1", "Question 2"]);
    expectValidHistory();
  });

  test("a question after an answer larger than the history cap still goes through", async () => {
    const answer = manySearches("toolu_a", 50);
    const size = JSON.stringify(answer).length;
    expect(size).toBeGreaterThan(CHAT_LIMITS.historyBytes);
    expect(size).toBeLessThan(CHAT_LIMITS.assistantMessageBytes);
    const latest = "x".repeat(CHAT_LIMITS.questionChars);
    await ask([user("Question 1"), answer, assistant("Done."), user(latest)]);
    expect(questionsSent()).toEqual([latest]);
    expectValidHistory();
  });

  test("a large older answer is dropped and the turns after it stay", async () => {
    await ask([
      user("Question 1"),
      manySearches("toolu_a", 50),
      assistant("Done."),
      user("Question 2"),
      manySearches("toolu_b", 20),
      assistant("Done."),
      user("Question 3"),
    ]);
    expect(questionsSent()).toEqual(["Question 2", "Question 3"]);
    expectValidHistory();
  });

  test("an answer is capped in tokens and in steps", async () => {
    reply = toolReply; // a model that never stops calling tools
    await ask([user("Hi")]);
    expect(sent).toHaveLength(CHAT_LIMITS.answerSteps);
    expect(sent.map((r) => r.max_tokens)).toEqual(
      sent.map(() => CHAT_LIMITS.answerTokensPerStep)
    );
  });
});
