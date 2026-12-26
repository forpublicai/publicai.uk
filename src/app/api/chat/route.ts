import { APICallError, RetryError, formatStreamPart, streamText } from "ai";
import { CHAT_LIMITS, parseMessages, readBodyText, trimHistory } from "@/lib/chat-limits";
import { chatModelFromEnv } from "@/lib/chat-model";
import { isDemoMode } from "@/lib/demo-mode";
import { modes, type ModeId } from "@/lib/modes";
import { ENDED_EARLY } from "@/lib/openai-compatible";
import { answerFromSearches, searchFirstModesFromEnv } from "@/lib/search-first";

// Check the model settings at module load time so cold-start errors are caught early
const settings = chatModelFromEnv();
if (!isDemoMode() && !settings.ok) console.error(`[api/chat] ${settings.error}`);
const searchSettings = searchFirstModesFromEnv();
if (!isDemoMode() && !searchSettings.ok) console.error(`[api/chat] ${searchSettings.error}`);

export const runtime = "edge";
export const maxDuration = 60;

/** Our own messages, from src/lib/openai-compatible.ts. They are the only ones safe to log. */
const OWN_MESSAGES = [
  "Could not reach the model server",
  "The model server sent a line that is not JSON",
  "The model server reported an error",
  ENDED_EARLY,
];

/** The kinds of error Anthropic names. Any other name is left out, as it could be any text. */
const ERROR_TYPES =
  /^(invalid_request|authentication|billing|permission|not_found|rate_limit|timeout|api|overloaded)_error$|^request_too_large$/;

/**
 * What the log may say about a failure. Never the error itself or its message: they can hold the
 * visitor's question, the conversation or a key, and people ask this site about private matters.
 */
function describeFailure(err: unknown): string {
  if (RetryError.isInstance(err)) {
    return `${describeFailure(err.lastError)}, after ${err.errors.length} attempts`;
  }
  const status = APICallError.isInstance(err) ? err.statusCode : undefined;
  // Anthropic's own account of the error: beside the status, or sent alone partway through.
  const report = APICallError.isInstance(err)
    ? (err.data as { error?: { type?: unknown } } | undefined)?.error
    : (err as { type?: unknown } | null | undefined);
  const type = typeof report?.type === "string" && ERROR_TYPES.test(report.type) && report.type;
  const own = err instanceof Error && OWN_MESSAGES.find((known) => err.message.startsWith(known));

  const facts = [err instanceof Error && err.name, status && `status ${status}`, type, own];
  return facts.filter(Boolean).join(", ") || "unknown error";
}

function logFailure(when: "before the answer" | "partway through an answer", err: unknown) {
  console.error(`[api/chat] The model call failed ${when}: ${describeFailure(err)}`);
}

/**
 * Passes the answer on. If it breaks, this logs the failure and ends with an error the page can
 * read. Left alone, the error would reach Next.js, which logs all of it.
 */
function endCleanly(answer: ReadableStream<Uint8Array>): ReadableStream<Uint8Array> {
  const reader = answer.getReader();
  return new ReadableStream({
    async pull(controller) {
      const next = await reader.read().catch((err: unknown) => {
        logFailure("partway through an answer", err);
        controller.enqueue(new TextEncoder().encode(formatStreamPart("error", "")));
        return { done: true, value: undefined } as const;
      });
      if (next.done) controller.close();
      else controller.enqueue(next.value);
    },
    cancel: (reason) => reader.cancel(reason),
  });
}

export async function POST(req: Request) {
  // Before anything is read, so that a key left in the settings answers nobody
  if (isDemoMode()) {
    return new Response(JSON.stringify({ error: "This site is a demo. No AI model is connected." }), {
      status: 503,
      headers: { "Content-Type": "application/json" },
    });
  }

  // Settings check per-request so we return a clean error, not an unhandled crash
  const chatModel = chatModelFromEnv();
  const searchFirst = searchFirstModesFromEnv();
  if (!chatModel.ok || !searchFirst.ok) {
    const { error } = chatModel.ok ? (searchFirst as { error: string }) : chatModel;
    return new Response(JSON.stringify({ error }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }

  const text = await readBodyText(req, CHAT_LIMITS.bodyBytes);
  if (text === null) {
    return new Response(JSON.stringify({ error: "Request is too large" }), {
      status: 413,
      headers: { "Content-Type": "application/json" },
    });
  }

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON body" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const { messages, mode } = (body ?? {}) as { messages?: unknown; mode?: unknown };

  // Validate mode
  if (!mode || !Object.keys(modes).includes(mode as string)) {
    return new Response(
      JSON.stringify({ error: `Invalid mode. Must be one of: ${Object.keys(modes).join(", ")}` }),
      { status: 400, headers: { "Content-Type": "application/json" } }
    );
  }

  const modeConfig = modes[mode as ModeId];

  try {
    const parsed = parseMessages(messages, Object.keys(modeConfig.tools));
    if (!parsed.ok) {
      return new Response(JSON.stringify({ error: parsed.error }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (searchFirst.modes.includes(modeConfig.id)) {
      const answer = answerFromSearches(chatModel.model, modeConfig, parsed.messages);
      return new Response(endCleanly(answer), {
        headers: { "Content-Type": "text/plain; charset=utf-8", "X-Vercel-AI-Data-Stream": "v1" },
      });
    }

    const result = await streamText({
      model: chatModel.model,
      system: modeConfig.systemPrompt,
      messages: trimHistory(parsed.messages),
      tools: modeConfig.tools as Parameters<typeof streamText>[0]["tools"],
      maxTokens: CHAT_LIMITS.answerTokensPerStep,
      maxSteps: CHAT_LIMITS.answerSteps,
    });

    const response = result.toDataStreamResponse({
      getErrorMessage(err) {
        logFailure("partway through an answer", err);
        return ""; // The page has its own wording.
      },
    });
    return new Response(response.body && endCleanly(response.body), response);
  } catch (err) {
    logFailure("before the answer", err);
    return new Response(
      JSON.stringify({ error: "Something went wrong. Please try again." }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
}
