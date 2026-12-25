import {
  APICallError,
  UnsupportedFunctionalityError,
  type LanguageModelV1,
  type LanguageModelV1CallOptions,
  type LanguageModelV1Prompt,
  type LanguageModelV1StreamPart,
} from "ai";

// A streaming client for servers that speak OpenAI's chat completions format, as most open-model
// services do. It covers what /api/chat uses: text, tool calls and tool results.

/** The error for a reply that stops without saying it is finished */
export const ENDED_EARLY = "The model server closed the connection before the answer was finished";

interface Settings {
  /** Address up to and including the version, such as https://example.org/v1. */
  baseURL: string;
  apiKey: string;
  model: string;
}

interface StreamChunk {
  error?: { message?: string } | string;
  choices?: {
    delta?: {
      content?: string | null;
      tool_calls?: {
        index?: number;
        id?: string | null;
        function?: { name?: string | null; arguments?: string | null };
      }[];
    };
    finish_reason?: string | null;
  }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number } | null;
}

type FinishReason = Extract<LanguageModelV1StreamPart, { type: "finish" }>["finishReason"];

const FINISH_REASONS: Record<string, FinishReason> = {
  stop: "stop",
  length: "length",
  content_filter: "content-filter",
  tool_calls: "tool-calls",
  function_call: "tool-calls",
};

const unsupported = (functionality: string) => new UnsupportedFunctionalityError({ functionality });

function toMessages(prompt: LanguageModelV1Prompt): object[] {
  return prompt.flatMap((message): object[] => {
    switch (message.role) {
      case "system":
        return [{ role: "system", content: message.content }];
      case "user": {
        const text = message.content.map((part) => {
          if (part.type !== "text") throw unsupported(`${part.type} content`);
          return part.text;
        });
        return [{ role: "user", content: text.join("") }];
      }
      case "assistant": {
        const calls = message.content.flatMap((part) =>
          part.type === "tool-call"
            ? [
                {
                  id: part.toolCallId,
                  type: "function",
                  function: { name: part.toolName, arguments: JSON.stringify(part.args) },
                },
              ]
            : []
        );
        const text = message.content.map((part) => (part.type === "text" ? part.text : ""));
        return [
          {
            role: "assistant",
            content: text.join(""),
            ...(calls.length > 0 && { tool_calls: calls }),
          },
        ];
      }
      case "tool":
        return message.content.map((part) => ({
          role: "tool",
          tool_call_id: part.toolCallId,
          content: JSON.stringify(part.result),
        }));
    }
  });
}

function toRequestBody(model: string, options: LanguageModelV1CallOptions) {
  if (options.mode.type !== "regular") throw unsupported(`${options.mode.type} mode`);
  const { tools, toolChoice } = options.mode;

  return {
    model,
    stream: true,
    messages: toMessages(options.prompt),
    max_tokens: options.maxTokens,
    temperature: options.temperature,
    top_p: options.topP,
    ...(tools?.length && {
      tools: tools.map((tool) => {
        if (tool.type !== "function") throw unsupported("provider-defined tools");
        const { name, description, parameters } = tool;
        return { type: "function", function: { name, description, parameters } };
      }),
      tool_choice:
        toolChoice?.type === "tool"
          ? { type: "function", function: { name: toolChoice.toolName } }
          : toolChoice?.type,
    }),
  };
}

/** The JSON in each `data:` line of an event stream, as text. */
function eventData(): TransformStream<string, string> {
  let buffer = "";
  const emit = (line: string, controller: TransformStreamDefaultController<string>) => {
    if (line.startsWith("data:")) controller.enqueue(line.slice(5).trim());
  };
  return new TransformStream({
    transform(text, controller) {
      const lines = (buffer + text).split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) emit(line, controller);
    },
    flush(controller) {
      emit(buffer, controller);
    },
  });
}

/**
 * The page sends each tool call back with the next question, and the chat route accepts only ids
 * made of these characters. Some servers use others, or send no id, so those calls get a new one.
 */
const toolCallId = (id: string | undefined) =>
  id && /^[\w-]{1,128}$/.test(id) ? id : `call_${crypto.randomUUID()}`;

function toStreamParts(): TransformStream<string, LanguageModelV1StreamPart> {
  const calls: { index: number; id?: string; name: string; args: string }[] = [];
  let finishReason: string | undefined;
  let done = false;
  let failed = false;
  const usage = { promptTokens: NaN, completionTokens: NaN };

  return new TransformStream({
    transform(data, controller) {
      if (failed || !data) return;
      if (data === "[DONE]") {
        done = true;
        return;
      }

      const fail = (message: string) => {
        failed = true;
        controller.enqueue({ type: "error", error: new Error(message) });
      };

      let chunk: StreamChunk;
      try {
        chunk = JSON.parse(data);
      } catch {
        return fail("The model server sent a line that is not JSON");
      }
      if (chunk.error) {
        const detail = typeof chunk.error === "string" ? chunk.error : chunk.error.message;
        return fail(`The model server reported an error: ${detail ?? "no detail given"}`);
      }

      if (chunk.usage) {
        usage.promptTokens = chunk.usage.prompt_tokens ?? NaN;
        usage.completionTokens = chunk.usage.completion_tokens ?? NaN;
      }

      const choice = chunk.choices?.[0];
      if (choice?.delta?.content) {
        controller.enqueue({ type: "text-delta", textDelta: choice.delta.content });
      }
      for (const [position, delta] of (choice?.delta?.tool_calls ?? []).entries()) {
        const index = delta.index ?? position;
        let call = calls.find((c) => c.index === index);
        if (!call) {
          call = { index, name: "", args: "" };
          calls.push(call);
        }
        call.id ||= delta.id ?? undefined;
        call.name ||= delta.function?.name ?? "";
        call.args += delta.function?.arguments ?? "";
      }
      if (choice?.finish_reason) finishReason = choice.finish_reason;
    },

    flush(controller) {
      if (failed) return;
      if (!finishReason && !done) {
        controller.enqueue({ type: "error", error: new Error(ENDED_EARLY) });
        return;
      }
      for (const call of calls) {
        controller.enqueue({
          type: "tool-call",
          toolCallType: "function",
          toolCallId: toolCallId(call.id),
          toolName: call.name,
          args: call.args || "{}",
        });
      }
      // Some servers say only that they are done, and give no reason.
      const reason = finishReason ? (FINISH_REASONS[finishReason] ?? "unknown") : "stop";
      controller.enqueue({
        type: "finish",
        // Some servers report "stop" for an answer that asks for a tool.
        finishReason: calls.length > 0 && reason === "stop" ? "tool-calls" : reason,
        usage,
      });
    },
  });
}

export function openaiCompatible({ baseURL, apiKey, model }: Settings): LanguageModelV1 {
  const url = `${baseURL.replace(/\/+$/, "")}/chat/completions`;

  return {
    specificationVersion: "v1",
    provider: "openai-compatible",
    modelId: model,
    defaultObjectGenerationMode: undefined,

    async doGenerate() {
      throw unsupported("answers that are not streamed");
    },

    async doStream(options) {
      const body = toRequestBody(model, options);
      // The route logs these errors, so they leave out the conversation and the key.
      const failure = { url, requestBodyValues: { model } };

      let res: Response;
      try {
        res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
          body: JSON.stringify(body),
          signal: options.abortSignal,
        });
      } catch (cause) {
        if (options.abortSignal?.aborted) throw cause;
        throw new APICallError({
          ...failure,
          message: "Could not reach the model server",
          cause,
          isRetryable: true,
        });
      }
      if (!res.ok || !res.body) {
        await res.body?.cancel();
        throw new APICallError({
          ...failure,
          message: `The model server answered with status ${res.status}`,
          statusCode: res.status,
        });
      }

      const { messages: rawPrompt, ...rawSettings } = body;
      return {
        stream: res.body
          .pipeThrough(new TextDecoderStream() as TransformStream<Uint8Array, string>)
          .pipeThrough(eventData())
          .pipeThrough(toStreamParts()),
        rawCall: { rawPrompt, rawSettings },
      };
    },
  };
}
