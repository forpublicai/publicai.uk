import { createAnthropic } from "@ai-sdk/anthropic";
import {
  experimental_wrapLanguageModel as wrapLanguageModel,
  type LanguageModelV1,
  type LanguageModelV1StreamPart,
} from "ai";
import { ENDED_EARLY, openaiCompatible } from "./openai-compatible";

// Which model answers questions. The README lists these variables. With none of them set, it is
// the Anthropic model below, using ANTHROPIC_API_KEY.

const DEFAULT_ANTHROPIC_MODEL = "claude-sonnet-4-6";

export type ChatModel = { ok: true; model: LanguageModelV1 } | { ok: false; error: string };

const notConfigured = (reason: string): ChatModel => ({
  ok: false,
  error: `The demo is not yet configured. ${reason}`,
});

function isWebAddress(value: string): boolean {
  try {
    return /^https?:$/.test(new URL(value).protocol);
  } catch {
    return false;
  }
}

/**
 * Turns a reply that stops without its closing message into an error. The Anthropic client passes
 * one on as if it were whole. Tool calls wait for the closing message, so that a reply that broke
 * off runs no search and starts no further step.
 */
function failIfEndedEarly(model: LanguageModelV1): LanguageModelV1 {
  return wrapLanguageModel({
    model,
    middleware: {
      async wrapStream({ doStream }) {
        const { stream, ...rest } = await doStream();
        const calls: LanguageModelV1StreamPart[] = [];
        let hasEnded = false;
        const checked = new TransformStream<LanguageModelV1StreamPart, LanguageModelV1StreamPart>({
          transform(part, controller) {
            if (hasEnded) return;
            if (part.type === "tool-call") {
              calls.push(part);
              return;
            }
            if (part.type === "finish") for (const call of calls) controller.enqueue(call);
            hasEnded = part.type === "finish" || part.type === "error";
            controller.enqueue(part);
          },
          flush(controller) {
            if (!hasEnded) controller.enqueue({ type: "error", error: new Error(ENDED_EARLY) });
          },
        });
        return { stream: stream.pipeThrough(checked), ...rest };
      },
    },
  });
}

export function chatModelFromEnv(): ChatModel {
  const provider = process.env.CHAT_PROVIDER?.trim() || "anthropic";
  const baseURL = process.env.CHAT_BASE_URL?.trim();
  const model = process.env.CHAT_MODEL?.trim();

  if (baseURL && !isWebAddress(baseURL)) {
    return notConfigured("CHAT_BASE_URL is not a web address.");
  }

  switch (provider) {
    case "anthropic": {
      if (!process.env.ANTHROPIC_API_KEY) return notConfigured("ANTHROPIC_API_KEY is missing.");
      const anthropic = createAnthropic({ baseURL: baseURL || undefined });
      return { ok: true, model: failIfEndedEarly(anthropic(model || DEFAULT_ANTHROPIC_MODEL)) };
    }
    case "openai-compatible": {
      const apiKey = process.env.CHAT_API_KEY?.trim();
      if (!baseURL) return notConfigured("CHAT_BASE_URL is missing.");
      if (!model) return notConfigured("CHAT_MODEL is missing.");
      if (!apiKey) return notConfigured("CHAT_API_KEY is missing.");
      return { ok: true, model: openaiCompatible({ baseURL, apiKey, model }) };
    }
    default:
      return notConfigured("CHAT_PROVIDER must be anthropic or openai-compatible.");
  }
}

/** What the pages say about the model. It is sent to the browser, so it never holds an address or a key. */
export interface AnsweringModel {
  /** Fits in the middle of a sentence, such as "a Claude model" */
  name: string;
  /** Who runs it. Null when the settings don't say. */
  runBy: string | null;
}

/** A setting that is safe to show, or null if it is empty or holds the address or a key. */
function showable(value: string | undefined): string | null {
  const text = value?.trim();
  if (!text || text.includes("://")) return null;
  const baseURL = process.env.CHAT_BASE_URL?.trim();
  // URL gives the host name in lower case.
  if (baseURL && isWebAddress(baseURL) && text.toLowerCase().includes(new URL(baseURL).hostname)) {
    return null;
  }
  for (const key of [process.env.ANTHROPIC_API_KEY?.trim(), process.env.CHAT_API_KEY?.trim()]) {
    // A server that checks no key can have any text here, even a word from the model's name.
    if (key && (text === key || (key.length >= 12 && text.includes(key)))) return null;
  }
  return text;
}

/** Names the model that chatModelFromEnv() picks, whether or not its key is set. */
export function answeringModelFromEnv(): AnsweringModel {
  const provider = process.env.CHAT_PROVIDER?.trim() || "anthropic";
  const baseURL = process.env.CHAT_BASE_URL?.trim();
  const model = process.env.CHAT_MODEL?.trim();
  const isAnthropic = provider === "anthropic";
  const isClaude = isAnthropic && (!model || model.startsWith("claude-"));

  return {
    name:
      showable(process.env.CHAT_MODEL_NAME) ??
      // Many servers name a model "owner/model". Only the last part is its name.
      (isClaude ? "a Claude model" : showable(model)?.split("/").pop() || "an AI model"),
    runBy: showable(process.env.CHAT_RUN_BY) ?? (isAnthropic && !baseURL ? "Anthropic" : null),
  };
}
