"use client";

import Image from "next/image";
import { Fragment, useId, useRef, useEffect, useState } from "react";
import { type Message, type ToolInvocation } from "ai";
import EmojiPicker, { Theme, type EmojiClickData } from "emoji-picker-react";
import { AnswerText } from "@/components/demo/AnswerText";
import { LookedUp, searchesBehind } from "@/components/demo/LookedUp";
import { type ModeId } from "@/lib/modes";

const SESSION_LIMIT = 10;

/** Primary red for the demo chat chrome */
const RED = "#8C1515";

export interface ExamplePromptItem {
  id: string;
  mode: ModeId;
  text: string;
  /** 1–3 word label for welcome buttons */
  shortLabel?: string;
}

interface ChatPanelProps {
  messages: Message[];
  input: string;
  isLoading: boolean;
  /** The last message of each answer that was cut short */
  cutShortIds: string[];
  /** The last request failed or was refused */
  hasError: boolean;
  onRetry: () => void;
  questionCount: number;
  onInputChange: (v: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  allToolInvocations: ToolInvocation[];
  examplePrompts?: ExamplePromptItem[];
  onPickExample?: (mode: ModeId, text: string) => void;
  onNewChat?: () => void;
  /** The page's address held a conversation, or something that couldn't be read as one */
  openedLink?: "shared" | "broken" | null;
  /** What demo mode shows in place of the parts that need a model */
  demo?: {
    /** Always in view, above the conversation */
    notice: React.ReactNode;
    /** In place of the suggested questions, before the first message */
    starters: React.ReactNode;
    /** Above each answer, saying what it is */
    labelFor: (message: Message) => string;
    /** Below each finished answer */
    after: (message: Message, isLast: boolean) => React.ReactNode;
  };
  /** Makes a link to this conversation, or null if it is too long. Left out until there is an answer. */
  makeLink?: () => string | null;
}

function LoadingDots() {
  return (
    <span aria-label="Loading" className="inline-flex gap-1 items-center">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#a89898]"
          style={{ animationDelay: `${i * 150}ms` }}
        />
      ))}
    </span>
  );
}

function MessageBubble({
  message,
  isArriving,
  label,
}: {
  message: Message;
  isArriving: boolean;
  /** Inside the bubble, so it stays with the answer in a screenshot */
  label?: string;
}) {
  const isUser = message.role === "user";
  const content = typeof message.content === "string" ? message.content : "";

  return (
    <div data-role={message.role} className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}>
      {isUser ? (
        <div className="max-w-[min(85%,520px)] rounded-lg rounded-tr-sm bg-[#5c1f1c] px-3 py-2 text-sm leading-relaxed whitespace-pre-wrap text-[#f5e8e8] shadow-sm ring-1 ring-[#8c1515]/30">
          {content}
        </div>
      ) : (
        <div className="max-w-[min(85%,520px)] rounded-lg rounded-tl-sm bg-[#1f1818] px-3 py-2 text-sm leading-relaxed text-[#e9edef] shadow-sm ring-1 ring-white/5">
          {label && (
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-[0.2em] text-[#e8a8a8]">
              {label}
            </p>
          )}
          <AnswerText text={content} isArriving={isArriving} />
        </div>
      )}
    </div>
  );
}

function IconButton({
  label,
  children,
  onClick,
}: {
  label: string;
  children: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#a89898] transition hover:bg-[#2a1f1f] hover:text-[#e9edef] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8c1515]/60"
    >
      {children}
    </button>
  );
}

function CopyLink({ makeLink, isDisabled }: { makeLink: () => string | null; isDisabled: boolean }) {
  const warningId = useId();
  const [outcome, setOutcome] = useState<"copied" | "too-long" | { uncopied: string } | null>(null);

  const copy = async () => {
    const link = makeLink();
    if (!link) {
      setOutcome("too-long");
      return;
    }
    try {
      await navigator.clipboard.writeText(link);
      setOutcome("copied");
    } catch {
      // No permission, or a browser without a clipboard
      setOutcome({ uncopied: link });
    }
  };

  return (
    <div className="shrink-0 border-t border-[#3d2828] bg-[#1a1212] px-3 py-1 text-xs leading-snug text-[#a89898]">
      <div className="flex flex-wrap items-center gap-x-3">
        <button
          type="button"
          onClick={copy}
          disabled={isDisabled}
          aria-describedby={warningId}
          className="inline-flex min-h-11 items-center rounded-sm text-[13px] font-medium text-[#e8a8a8] underline underline-offset-[3px] hover:text-[#f5e0e0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e8a8a8] disabled:cursor-not-allowed disabled:opacity-50"
        >
          Copy link to this conversation
        </button>
        <p id={warningId} className="pb-1 sm:py-1">
          The link holds the whole conversation, so anyone with it can read it.
        </p>
      </div>
      <div aria-live="polite" className="text-[13px] text-[#e9edef]">
        {outcome === "copied" && <p className="pb-2">Link copied.</p>}
        {outcome === "too-long" && (
          <p className="pb-2">
            This conversation is too long for a link. Copy the text you need instead.
          </p>
        )}
        {outcome !== null && typeof outcome === "object" && (
          <label className="block pb-2">
            Your browser didn&apos;t allow copying. Copy the link from here:
            <input
              readOnly
              value={outcome.uncopied}
              onFocus={(e) => e.currentTarget.select()}
              className="mt-1 block min-h-11 w-full rounded-xl border border-[#3d2828] bg-[#0f0a0a] px-3 text-[13px] text-[#e9edef] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e8a8a8]"
            />
          </label>
        )}
      </div>
    </div>
  );
}

export function ChatPanel({
  messages,
  input,
  isLoading,
  cutShortIds,
  hasError,
  onRetry,
  questionCount,
  onInputChange,
  onSubmit,
  allToolInvocations,
  examplePrompts,
  onPickExample,
  onNewChat,
  openedLink,
  demo,
  makeLink,
}: ChatPanelProps) {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const emojiMenuRef = useRef<HTMLDivElement>(null);
  const limitReached = questionCount >= SESSION_LIMIT;
  const isEmptyConversation = messages.length === 0;
  const [isEmojiPickerOpen, setIsEmojiPickerOpen] = useState(false);
  const showStarters =
    (Boolean(demo) || Boolean(examplePrompts?.length && onPickExample)) &&
    isEmptyConversation &&
    !isLoading;

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    if (showStarters) return;
    const lastMessage = messages[messages.length - 1];
    // Scroll once when the user submits; do not keep forcing scroll during streaming.
    if (lastMessage?.role === "user") {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages.length, showStarters]);

  // A sample is short and plays once, so keep its question at the top while the answer grows below.
  // The reply to a visitor's own question never changes, so watch the number of messages too.
  const isDemo = Boolean(demo);
  const lastText = messages[messages.length - 1]?.content;
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!isDemo || !el) return;
    const question = [...el.querySelectorAll<HTMLElement>("[data-role=user]")].at(-1);
    if (!question) return;
    el.scrollTop += question.getBoundingClientRect().top - el.getBoundingClientRect().top - 12;
  }, [isDemo, messages.length, lastText, isLoading]);

  useEffect(() => {
    if (!isEmojiPickerOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      if (!emojiMenuRef.current) return;
      if (!emojiMenuRef.current.contains(e.target as Node)) {
        setIsEmojiPickerOpen(false);
      }
    };
    const onEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsEmojiPickerOpen(false);
    };
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onEscape);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onEscape);
    };
  }, [isEmojiPickerOpen]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (!isLoading && !limitReached && input.trim()) {
        onSubmit(e as unknown as React.FormEvent);
      }
    }
  };

  const insertEmoji = (emoji: string) => {
    if (isLoading || limitReached) return;
    const textarea = inputRef.current;
    if (!textarea) {
      if ((input + emoji).length <= 500) onInputChange(input + emoji);
      return;
    }

    const start = textarea.selectionStart ?? input.length;
    const end = textarea.selectionEnd ?? input.length;
    const nextValue = `${input.slice(0, start)}${emoji}${input.slice(end)}`;
    if (nextValue.length > 500) return;

    onInputChange(nextValue);

    // Keep cursor after inserted emoji for a natural typing flow.
    requestAnimationFrame(() => {
      textarea.focus();
      const nextPos = start + emoji.length;
      textarea.setSelectionRange(nextPos, nextPos);
    });
  };

  const handleEmojiSelect = (emojiData: EmojiClickData) => {
    insertEmoji(emojiData.emoji);
    setIsEmojiPickerOpen(false);
  };

  void allToolInvocations;

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#0f0a0a]">
      {/* Header */}
      <div
        className="flex h-[52px] shrink-0 items-center justify-between gap-3 border-b px-3"
        style={{ borderColor: `${RED}33`, backgroundColor: "#1a1212" }}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <div
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full ring-1"
            style={{ backgroundColor: `${RED}22`, borderColor: `${RED}44` }}
          >
            <svg
              className="h-4 w-4"
              fill="none"
              viewBox="0 0 24 24"
              stroke={RED}
              strokeWidth={2}
              aria-hidden
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"
              />
            </svg>
          </div>
          <h2 className="truncate text-[16px] font-semibold leading-tight text-[#e9edef]">
            Public AI UK
          </h2>
        </div>
        {onNewChat && (
          <button
            type="button"
            onClick={onNewChat}
            className="shrink-0 rounded-full px-2.5 py-1 text-[12px] font-medium text-[#e8a8a8] hover:bg-[#2a1f1f] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8c1515]/60"
          >
            New chat
          </button>
        )}
      </div>

      {demo && (
        <div className="shrink-0 border-b border-[#3d2828] bg-[#1a1212] px-3 py-2 text-[13px] leading-snug text-[#e9edef]">
          {demo.notice}
        </div>
      )}

      {openedLink && (
        <p className="shrink-0 border-b border-[#3d2828] bg-[#1a1212] px-3 py-2 text-[13px] leading-snug text-[#e9edef]">
          {openedLink === "shared"
            ? "This conversation was shared with you. Its text could have been edited, and the link leaves out which pages were looked up."
            : "This link is damaged or incomplete, so its conversation can’t be shown. You can start a new one."}
        </p>
      )}

      <div
        ref={scrollContainerRef}
        // Playing a sample moves the focus here, and the arrow keys then scroll it
        tabIndex={demo ? 0 : undefined}
        role={demo ? "region" : undefined}
        // In demo mode on a wide screen it is as tall as the list of samples beside it
        className={`demo-red-chat-bg flex scroll-mt-28 min-h-[min(260px,36vh)] max-h-[min(520px,58vh)] flex-1 flex-col overflow-y-auto overscroll-contain px-3 py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#e85555] ${demo ? "md:max-h-[640px]" : ""}`}
        aria-live="polite"
        aria-label="Conversation"
      >
        {showStarters ? (
          <div className="flex min-h-[min(260px,40vh)] flex-1 flex-col items-center justify-center gap-5 px-4 py-10">
            {/* Force centered edge-fill so the mark occupies the full tile */}
            <div className="relative h-[72px] w-[72px] shrink-0 overflow-hidden rounded-2xl bg-[#1a1212] ring-2 ring-[#8c1515]/35">
              <Image
                src="/logo-mark.png"
                alt=""
                fill
                sizes="72px"
                className="object-cover object-center scale-[1.22]"
                priority
              />
            </div>
            <div className="w-full max-w-md text-center">
              <h3 className="text-xl font-semibold tracking-tight text-[#e9edef]">
                Welcome to Public AI
              </h3>
              {demo ? (
                demo.starters
              ) : (
                <p className="mt-3 text-[13px] leading-snug text-[#a89898]">
                  <span className="text-[#7a6a6a]">Ask: </span>
                  <span className="inline-flex flex-wrap items-baseline justify-center gap-x-0">
                    {examplePrompts!.map((ex, i) => (
                      <span key={ex.id} className="inline">
                        {i > 0 && <span className="text-[#5a4a4a]">, </span>}
                        <button
                          type="button"
                          id={ex.id}
                          onClick={() => onPickExample!(ex.mode, ex.text)}
                          className="inline p-0 font-medium text-[#e8c4c4] underline decoration-[#8c1515]/55 underline-offset-[3px] transition hover:text-[#f5e0e0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8c1515]/55 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0f0a0a]"
                        >
                          {ex.shortLabel ?? ex.text}
                        </button>
                      </span>
                    ))}
                  </span>
                </p>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {messages.map((m, i) => {
              const isLast = i === messages.length - 1;
              const isArriving = isLoading && isLast;
              const isBlankStep = m.role === "assistant" && !String(m.content ?? "").trim();
              const endsAnswer =
                m.role === "assistant" && !isArriving && (isLast || messages[i + 1].role === "user");
              return (
                <Fragment key={m.id}>
                  {!isBlankStep && (
                    <MessageBubble message={m} isArriving={isArriving} label={demo?.labelFor(m)} />
                  )}
                  {cutShortIds.includes(m.id) && (
                    <p className="max-w-[min(85%,520px)] border-l-2 border-[#8c1515]/60 pl-3 text-[13px] leading-snug text-[#e9edef]">
                      This answer was cut short, so something may be missing. Ask about one part of
                      it to find out more.
                    </p>
                  )}
                  {endsAnswer &&
                    (demo ? (
                      demo.after(m, isLast)
                    ) : (
                      <LookedUp searches={searchesBehind(messages, i)} />
                    ))}
                </Fragment>
              );
            })}
            {isLoading && messages[messages.length - 1]?.role === "user" && (
              <div className="flex flex-col items-start">
                <div className="rounded-lg rounded-tl-sm bg-[#1f1818] px-3 py-2 text-sm shadow-sm ring-1 ring-white/5">
                  <LoadingDots />
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* A new message makes the last outcome out of date */}
      {makeLink && <CopyLink key={messages.length} makeLink={makeLink} isDisabled={isLoading} />}

      {hasError && (
        <div className="flex flex-wrap items-center justify-center gap-x-2 border-t border-[#3d2828] bg-[#1a1212] px-3 py-2">
          <p role="alert" className="text-[13px] leading-snug text-[#e9edef]">
            That didn&apos;t go through. Try again, or start a new chat.
          </p>
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex min-h-11 items-center rounded-full px-2.5 text-[13px] font-medium text-[#e8a8a8] underline underline-offset-[3px] hover:text-[#f5e0e0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8c1515]/60"
          >
            Try again
          </button>
        </div>
      )}

      {limitReached && (
        <div className="border-t border-[#3d2828] bg-[#0f0a0a] px-3 py-2">
          <p
            className="text-center text-[12px] text-[#a89898]"
            aria-label="10 question limit reached"
          >
            Session limit reached.{" "}
            {/* A full page load: a <Link> to the page we are on would not reset the session */}
            <button
              type="button"
              onClick={() => window.location.assign("/")}
              className="text-[#e8a0a0] underline hover:text-[#f0c4c4]"
            >
              Refresh
            </button>
          </p>
        </div>
      )}

      {/* Composer: controls outside the message pill */}
      <div className="bg-[#0f0a0a] px-2 py-1.5">
        <div className="flex items-center gap-1">
          <div ref={emojiMenuRef} className="relative">
            <IconButton
              label="Emoji"
              onClick={() => setIsEmojiPickerOpen((prev) => !prev)}
            >
              <svg className="h-[18px] w-[18px]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M14.828 14.828a4 4 0 01-5.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                />
              </svg>
            </IconButton>
            {isEmojiPickerOpen && (
              <div className="absolute bottom-[calc(100%+0.5rem)] left-0 z-50 rounded-lg border border-[#3d2828] bg-[#141010] p-1 shadow-xl shadow-black/60">
                <EmojiPicker
                  onEmojiClick={handleEmojiSelect}
                  lazyLoadEmojis
                  theme={Theme.DARK}
                  searchPlaceHolder="Search emoji"
                  previewConfig={{ showPreview: false }}
                  skinTonesDisabled
                  width={300}
                  height={360}
                />
              </div>
            )}
          </div>
          <div className="min-w-0 flex-1 rounded-full bg-[#3b3b3d] px-2 py-0.5">
            <div className="flex items-center gap-1">
              <textarea
                ref={inputRef}
                value={input}
                onChange={(e) => {
                  if (e.target.value.length <= 500) onInputChange(e.target.value);
                }}
                onKeyDown={handleKeyDown}
                placeholder={limitReached ? "Session limit reached" : "Message"}
                disabled={isLoading || limitReached}
                rows={1}
                aria-label="Ask a question"
                className="mx-0.5 min-h-[30px] max-h-[100px] min-w-0 flex-1 resize-none rounded-lg border-0 bg-transparent py-1 text-[14px] leading-snug text-[#e9edef] placeholder:text-[#c8c8cb] focus:outline-none focus:ring-0 disabled:cursor-not-allowed disabled:opacity-50"
              />
              <button
                type="button"
                onClick={onSubmit}
                disabled={isLoading || limitReached || !input.trim()}
                aria-label="Send"
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[14px] font-semibold leading-none text-white shadow-sm transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-30"
                style={{ backgroundColor: RED }}
              >
                <span aria-hidden className="translate-y-px">
                  ↑
                </span>
              </button>
            </div>
          </div>
        </div>
        {input.length > 400 && (
          <p className="mt-1 text-right text-[10px] text-[#7a6a6a]">{input.length}/500</p>
        )}
      </div>
    </div>
  );
}
