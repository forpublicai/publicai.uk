// What one request to /api/chat may contain, and how long an answer may be.
//
// The page allows ten questions a session and sends the whole conversation each time. An answer
// arrives as one assistant message per model step, so a full session is at most 55 messages.

export const CHAT_LIMITS = {
  /** Whole request body. A full session with long answers is well under half of this. */
  bodyBytes: 1_000_000,
  /** Messages in one request. Leaves room for questions retried after an error. */
  messages: 100,
  /** One question, the same number the page enforces while typing. */
  questionChars: 500,
  /**
   * One assistant message with its tool results. Leaves room for a step that runs around 50
   * searches at once, about as many as its token cap allows, at 2 to 3 KB a result. Passages can
   * double that, so a message over the limit loses them before it is refused.
   */
  assistantMessageBytes: 150_000,
  /**
   * Conversation passed to the model, roughly 25,000 tokens. Older turns beyond it are dropped, and
   * so is the previous turn when its answer alone is larger. The latest question always goes.
   */
  historyBytes: 100_000,
  /** The longest passage of a page that a search may return, about 170 words. */
  passageChars: 1_000,
  /** Pages opened for a passage in one search. This adds at most about 3 KB to its result. */
  passagesPerSearch: 3,
  /** Model output for each step of an answer, about 1,500 words. */
  answerTokensPerStep: 2_000,
  /** Model calls for one answer, tool calls included. */
  answerSteps: 5,
} as const;

export interface ChatToolInvocation {
  state: "result";
  toolCallId: string;
  toolName: string;
  args: Record<string, unknown>;
  result: unknown;
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  toolInvocations?: ChatToolInvocation[];
}

export type ParsedMessages =
  | { ok: true; messages: ChatMessage[] }
  | { ok: false; error: string };

const encoder = new TextEncoder();
const byteLength = (value: unknown) => encoder.encode(JSON.stringify(value)).length;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Reads a request's or a page's body as text, or returns null as soon as it passes `maxBytes`. */
export async function readBodyText(req: Pick<Request, "body">, maxBytes: number): Promise<string | null> {
  if (!req.body) return "";
  const reader = req.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    bytes += value.byteLength;
    if (bytes > maxBytes) {
      // Not awaited: in the edge runtime under `next start` this promise may never settle.
      void reader.cancel().catch(() => {});
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
}

/**
 * Finished tool calls from one message, or null if any entry is malformed. Calls left without a
 * result by an interrupted answer, and tools this mode does not have, are left out: the model
 * cannot use either.
 */
function parseToolInvocations(
  value: unknown,
  toolNames: readonly string[]
): ChatToolInvocation[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value)) return null;

  const parsed: ChatToolInvocation[] = [];
  for (const item of value) {
    if (!isRecord(item)) return null;
    const { state, toolCallId, toolName, args, result } = item;
    if (typeof toolCallId !== "string" || !/^[\w-]{1,128}$/.test(toolCallId)) return null;
    if (typeof toolName !== "string") return null;
    if (state === "call" || state === "partial-call") continue;
    if (state !== "result" || !isRecord(args) || result === undefined) return null;
    if (!toolNames.includes(toolName)) continue;
    parsed.push({ state, toolCallId, toolName, args, result });
  }
  return parsed;
}

/** The same search result without the passages, which are most of its size. */
function withoutPassages(result: unknown): unknown {
  if (!isRecord(result) || !Array.isArray(result.results)) return result;
  const results = result.results.map((item: unknown) =>
    isRecord(item) && "passage" in item ? { ...item, passage: undefined, noPassage: "Left out to save space." } : item
  );
  return { ...result, results };
}

/**
 * Checks the conversation a client sent and rebuilds it from known fields only, so nothing else in
 * the request (other roles, attachments, structured content) reaches the model.
 */
export function parseMessages(value: unknown, toolNames: readonly string[]): ParsedMessages {
  const refuse = (error: string): ParsedMessages => ({ ok: false, error });

  if (!Array.isArray(value) || value.length === 0) {
    return refuse("messages must be a non-empty array");
  }
  if (value.length > CHAT_LIMITS.messages) {
    return refuse(`A conversation can have at most ${CHAT_LIMITS.messages} messages`);
  }

  const messages: ChatMessage[] = [];
  for (const item of value) {
    if (!isRecord(item) || typeof item.content !== "string") {
      return refuse("Each message must have a role and text content");
    }
    const { role, content } = item;

    if (role === "user") {
      if (!content.trim()) return refuse("A question cannot be empty");
      if (content.length > CHAT_LIMITS.questionChars) {
        return refuse(`Question must be ${CHAT_LIMITS.questionChars} characters or fewer`);
      }
      if (item.experimental_attachments !== undefined) {
        return refuse("Attachments are not supported");
      }
      messages.push({ role, content });
    } else if (role === "assistant") {
      const toolInvocations = parseToolInvocations(item.toolInvocations, toolNames);
      if (!toolInvocations) return refuse("A message has a malformed tool call");
      const message: ChatMessage = {
        role,
        // The model API refuses text that is only whitespace.
        content: content.trim() ? content : "",
        ...(toolInvocations.length > 0 && { toolInvocations }),
      };
      if (byteLength(message) > CHAT_LIMITS.assistantMessageBytes) {
        message.toolInvocations = message.toolInvocations?.map((call) => ({
          ...call,
          result: withoutPassages(call.result),
        }));
      }
      if (byteLength(message) > CHAT_LIMITS.assistantMessageBytes) {
        return refuse("A message in this conversation is too long");
      }
      if (message.content || message.toolInvocations) messages.push(message);
    } else {
      return refuse("Message role must be user or assistant");
    }
  }

  if (value[value.length - 1].role !== "user") {
    return refuse("The last message must be a question");
  }
  return { ok: true, messages };
}

/**
 * Keeps the newest turns that fit in `maxBytes`. A turn is a question and everything that answers
 * it, kept or dropped whole so that a tool result never loses its call. The latest turn always
 * stays, and anything before the first question is dropped.
 */
export function trimHistory(
  messages: readonly ChatMessage[],
  maxBytes: number = CHAT_LIMITS.historyBytes
): ChatMessage[] {
  let start = messages.length;
  let bytes = 0;
  for (let i = messages.length - 1; i >= 0; i--) {
    bytes += byteLength(messages[i]);
    if (bytes > maxBytes && start < messages.length) break;
    if (messages[i].role === "user") start = i;
  }
  return messages.slice(start);
}
