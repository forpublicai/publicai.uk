"use client";

import { useMemo, useState } from "react";
import { useChat } from "ai/react";
import { type ToolInvocation } from "ai";
import { ChatPanel } from "@/components/demo/ChatPanel";
import { InChatPane } from "@/components/demo/InChatPane";
import { modes, type ModeId } from "@/lib/modes";
import { predictMode } from "@/lib/predict-mode";
import { conversationLink, decodeConversation, type SharedMessage } from "@/lib/share-link";

const SESSION_LIMIT = 10;

/** Answers a first question whose words don't point to any mode */
const DEFAULT_MODE: ModeId = "bbc";

const representativePrompts: Record<ModeId, string> = {
  bbc: "What's happening with the BBC licence fee right now?",
  justice: "I've received a county court judgment letter — what does it mean?",
  planning: "There's a planning application for flats on my street — how do I object?",
};

/** The chat that a model answers. `packed` is the conversation in the page's address, if any. */
export function LiveChat({ packed }: { packed: string | null }) {
  // Unpacked once
  const [{ shared, isBrokenLink }] = useState(() => {
    const conversation = packed ? decodeConversation(packed) : null;
    return { shared: conversation, isBrokenLink: Boolean(packed) && !conversation };
  });
  const [sharedMessages] = useState(() =>
    (shared?.messages ?? []).map((m, i) => ({ id: String(i), ...m }))
  );

  /** The mode of the last question sent, or of the shared chat. Null in a new chat. */
  const [activeMode, setActiveMode] = useState<ModeId | null>(shared?.mode ?? null);
  /** What the address opened, until the visitor starts a new chat */
  const [openedLink, setOpenedLink] = useState<"shared" | "broken" | null>(
    shared ? "shared" : isBrokenLink ? "broken" : null
  );
  /** A suggested question put in the box but not sent yet */
  const [suggestion, setSuggestion] = useState<{ mode: ModeId; text: string } | null>(null);
  const [questionCount, setQuestionCount] = useState(
    () => sharedMessages.filter((m) => m.role === "user").length
  );
  /** One for each question in the chat, in order: who was asked, and whether the answer is whole */
  const [questions, setQuestions] = useState<{ mode: ModeId; isAnswered: boolean }[]>(() =>
    shared
      ? sharedMessages
          .filter((m) => m.role === "user")
          .map(() => ({ mode: shared.mode, isAnswered: true }))
      : []
  );
  /** The last message of each answer that was cut short */
  const [cutShortIds, setCutShortIds] = useState<string[]>([]);
  /** The last error from a chat the visitor has since left, so it isn't shown in the new one */
  const [clearedError, setClearedError] = useState<Error | undefined>(undefined);

  const {
    messages,
    input,
    setInput,
    handleSubmit,
    isLoading,
    setMessages,
    error,
    reload,
    stop,
  } = useChat({
    api: "/api/chat",
    // "Try again" sends this, so it stays with the question that failed
    body: { mode: activeMode ?? DEFAULT_MODE },
    initialMessages: sharedMessages,
    // Without this a failed question disappears from the chat
    keepLastMessageOnError: true,
    onFinish: (message, { finishReason }) => {
      setQuestionCount((c) => c + 1);
      // Anything else was cut short: by the length limit, by the model refusing to go on, or by a
      // lost connection, which arrives as "unknown".
      const isWhole = finishReason === "stop";
      if (!isWhole) setCutShortIds((ids) => [...ids, message.id]);
      // Not called when an answer fails or breaks off. "Try again" asks the last question again.
      setQuestions((all) =>
        all.map((q, i) => (i === all.length - 1 ? { ...q, isAnswered: isWhole } : q))
      );
    },
  });

  const hasError = Boolean(error) && error !== clearedError;

  /** What a link would hold: all of it, but no question whose answer failed or was cut off */
  const shareable = useMemo(() => {
    const kept: SharedMessage[] = [];
    let asked = 0;
    for (const { role, content } of messages) {
      if (role === "user") asked += 1;
      if ((role === "user" || role === "assistant") && questions[asked - 1]?.isAnswered) {
        kept.push({ role, content });
      }
    }
    return kept;
  }, [messages, questions]);
  const hasAnswer = shareable.some((m) => m.role === "assistant" && m.content.trim());

  const makeLink = () =>
    conversationLink(window.location.origin, {
      // A question left out of the link may have changed the active mode
      mode: questions.findLast((q) => q.isAnswered)?.mode ?? DEFAULT_MODE,
      messages: shareable,
    });

  const allToolInvocations: ToolInvocation[] = useMemo(
    () =>
      messages.flatMap((m) => (m.toolInvocations as ToolInvocation[] | undefined) ?? []),
    [messages]
  );

  const hasAsked = useMemo(() => messages.some((m) => m.role === "user"), [messages]);

  /** Where the question in the box will go. A suggestion says so itself, until it is edited. */
  const currentMode = suggestion?.mode ?? activeMode;
  const nextMode =
    input === suggestion?.text
      ? suggestion.mode
      : (predictMode(input, currentMode) ?? currentMode ?? DEFAULT_MODE);
  /** Before the first question, the label follows what is being typed */
  const shownMode = hasAsked ? activeMode : input.trim() ? nextMode : null;

  const handleInputChange = (text: string) => {
    setInput(text);
    if (!text.trim()) setSuggestion(null);
  };

  const sendQuestion = (e: React.FormEvent) => {
    e.preventDefault();
    if (questionCount >= SESSION_LIMIT || !input.trim() || isLoading) return;
    setActiveMode(nextMode);
    setSuggestion(null);
    setQuestions((all) => [...all, { mode: nextMode, isAnswered: false }]);
    handleSubmit(e, { body: { mode: nextMode } });
  };

  /**
   * Asks the last question again. Each step of an answer is its own message, and reload() drops only
   * one, but the chat route takes nothing that doesn't end with a question.
   */
  const handleRetry = () => {
    setMessages((all) => all.slice(0, all.findLastIndex((m) => m.role === "user") + 1));
    reload();
  };

  const handleNewChat = () => {
    stop();
    setMessages([]);
    setInput("");
    setQuestionCount(0);
    setQuestions([]);
    setCutShortIds([]);
    setActiveMode(null);
    setSuggestion(null);
    setClearedError(error);
    setOpenedLink(null);
  };

  const handlePickExample = (mode: ModeId, text: string) => {
    setSuggestion({ mode, text });
    setInput(text);
    setTimeout(() => {
      document
        .querySelector<HTMLTextAreaElement>('textarea[aria-label="Ask a question"]')
        ?.focus();
    }, 0);
  };

  return (
    <div className="flex flex-col md:flex-row md:items-stretch min-h-[min(560px,72vh)] w-full font-sans antialiased">
      <aside
        id="demo-in-chat"
        className="relative z-10 min-h-0 w-full md:w-[200px] md:min-w-[200px] md:max-w-[220px] shrink-0 order-2 md:order-1 border-t md:border-t-0 md:border-r border-[#3d2828]"
      >
        <InChatPane
          toolInvocations={allToolInvocations}
          isStreaming={isLoading}
          onSuggestedQuery={handlePickExample}
        />
      </aside>

      <div className="order-1 md:order-2 flex min-h-0 min-h-[min(380px,50vh)] flex-1 flex-col md:min-h-[min(560px,72vh)]">
        <form
          id="chat-form"
          className="flex h-full min-h-0 w-full flex-1 flex-col"
          onSubmit={sendQuestion}
        >
          <ChatPanel
            messages={messages}
            input={input}
            isLoading={isLoading}
            cutShortIds={cutShortIds}
            hasError={hasError}
            onRetry={handleRetry}
            questionCount={questionCount}
            onInputChange={handleInputChange}
            onSubmit={sendQuestion}
            allToolInvocations={allToolInvocations}
            examplePrompts={[
              {
                id: "demo-bbc",
                mode: "bbc",
                text: representativePrompts.bbc,
                shortLabel: "BBC licence fee",
              },
              {
                id: "demo-justice",
                mode: "justice",
                text: representativePrompts.justice,
                shortLabel: "Judgment letter",
              },
              {
                id: "demo-planning",
                mode: "planning",
                text: representativePrompts.planning,
                shortLabel: "Local planning objection",
              },
            ]}
            onPickExample={handlePickExample}
            onNewChat={handleNewChat}
            openedLink={openedLink}
            makeLink={hasAnswer ? makeLink : undefined}
          />
          <p
            role="status"
            className="shrink-0 border-t border-[#3d2828] bg-[#1a1212] px-3 py-2 text-xs leading-snug text-[#a89898]"
          >
            {shownMode ? (
              <>
                Answering:{" "}
                <span className="font-semibold text-[#e9edef]">
                  {modes[shownMode].label}
                </span>
              </>
            ) : (
              "News, justice or planning: your question decides which one answers."
            )}
          </p>
        </form>
      </div>
    </div>
  );
}
