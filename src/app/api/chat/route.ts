import { streamText } from "ai";
import { CHAT_LIMITS, parseMessages, readBodyText, trimHistory } from "@/lib/chat-limits";
import { chatModelFromEnv } from "@/lib/chat-model";
import { modes, type ModeId } from "@/lib/modes";

// Check the model settings at module load time so cold-start errors are caught early
const settings = chatModelFromEnv();
if (!settings.ok) console.error(`[api/chat] ${settings.error}`);

export const runtime = "edge";
export const maxDuration = 60;

export async function POST(req: Request) {
  // Settings check per-request so we return a clean error, not an unhandled crash
  const chatModel = chatModelFromEnv();
  if (!chatModel.ok) {
    return new Response(JSON.stringify({ error: chatModel.error }), {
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

    const result = await streamText({
      model: chatModel.model,
      system: modeConfig.systemPrompt,
      messages: trimHistory(parsed.messages),
      tools: modeConfig.tools as Parameters<typeof streamText>[0]["tools"],
      maxTokens: CHAT_LIMITS.answerTokensPerStep,
      maxSteps: CHAT_LIMITS.answerSteps,
    });

    return result.toDataStreamResponse();
  } catch (err) {
    console.error("[api/chat] streamText error:", err);
    return new Response(
      JSON.stringify({ error: "Something went wrong. Please try again." }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
}
