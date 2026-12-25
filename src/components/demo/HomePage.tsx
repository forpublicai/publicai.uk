"use client";

import Image from "next/image";
import { useMemo, useState, useSyncExternalStore } from "react";
import { useChat } from "ai/react";
import { type ToolInvocation } from "ai";
import { ChatPanel } from "@/components/demo/ChatPanel";
import { InChatPane } from "@/components/demo/InChatPane";
import type { AnsweringModel } from "@/lib/chat-model";
import { modes, type ModeId } from "@/lib/modes";
import { predictMode } from "@/lib/predict-mode";
import {
  conversationLink,
  decodeConversation,
  packedInAddress,
  type SharedMessage,
} from "@/lib/share-link";

const possessive = (name: string) => (name.endsWith("s") ? `${name}'` : `${name}'s`);

type TourStepId = "hero" | "bbc" | "justice" | "planning" | "trust" | "technology";

const tourStepsFor = (model: AnsweringModel): { id: TourStepId; title: string; body: string }[] => [
  {
    id: "hero",
    title: "Public AI demo, for the UK public",
    body:
      "This is a prototype by Public AI. It shows what a UK sovereign public AI could feel like: help with the news, the courts and local planning, showing which public sources it checks.",
  },
  {
    id: "bbc",
    title: "News companion: news + context",
    body:
      "Here the prototype looks up stories in BBC News's public feed through a structured tool call, so answers can point back to the original articles. It is not a BBC service.",
  },
  {
    id: "justice",
    title: "Justice guide: procedure + rights",
    body:
      "This section reframes “access to justice” as an experience: plain-English guidance grounded in official sources, with clear disclaimers and signposting.",
  },
  {
    id: "planning",
    title: "Planning assistant: clarity for residents",
    body:
      "Planning is high-volume and politically salient. This demo shows a bounded assistant that explains the process, timelines and options using GOV.UK guidance. It cannot look up individual applications.",
  },
  {
    id: "trust",
    title: "Trust: how answers are sourced",
    body:
      "The prototype can look things up in three public sources: the BBC News feed, GOV.UK and legislation.gov.uk. The panel beside the chat shows which ones were checked. The model writes the answer and can still get things wrong, so check the original.",
  },
  {
    id: "technology",
    title: "Technology: the model behind it",
    body:
      `Finally, we name the model. Answers are written by ${model.name}${model.runBy ? `, called through ${possessive(model.runBy)} API,` : ""} using what the tools find in public UK sources.`,
  },
];

const SESSION_LIMIT = 10;

/** Answers a first question whose words don't point to any mode */
const DEFAULT_MODE: ModeId = "bbc";

const representativePrompts: Record<ModeId, string> = {
  bbc: "What's happening with the BBC licence fee right now?",
  justice: "I've received a county court judgment letter — what does it mean?",
  planning: "There's a planning application for flats on my street — how do I object?",
};

/** Following a `#` link and going back or forward can change the address without a new page. */
const onAddressChange = (onChange: () => void) => {
  window.addEventListener("popstate", onChange);
  window.addEventListener("hashchange", onChange);
  return () => {
    window.removeEventListener("popstate", onChange);
    window.removeEventListener("hashchange", onChange);
  };
};

/** The server can't see the whole address, so nothing is drawn until the browser has read it. */
export function HomePage({ model }: { model: AnsweringModel }) {
  const address = useSyncExternalStore(
    onAddressChange,
    () => window.location.href,
    () => null
  );
  if (address === null) return null;
  return <ChatInAddress address={new URL(address)} model={model} />;
}

/** Starts again with what the address holds each time it opens another conversation, or none. */
function ChatInAddress({ address, model }: { address: URL; model: AnsweringModel }) {
  const packed = packedInAddress(address);
  const [opened, setOpened] = useState(packed);
  // A link to a part of this page, such as #trust, leaves the chat as it is
  const isPartOfPage = !packed && address.hash !== "";
  const current = isPartOfPage ? opened : packed;
  if (current !== opened) setOpened(current);
  return <HomeContent key={current} packed={current} model={model} />;
}

/**
 * Goes to a part of the page. When the address holds a conversation after its `#`, the usual jump
 * would replace it, and reloading would lose the conversation, so this moves without the address.
 */
function handlePartLink(e: React.MouseEvent) {
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const link = (e.target as Element).closest('a[href^="#"]');
  if (!link || !packedInAddress({ search: "", hash: window.location.hash })) return;
  const part = document.getElementById(link.getAttribute("href")!.slice(1));
  if (!part) return;
  e.preventDefault();
  part.scrollIntoView();
  // As the usual jump does, so that Tab goes on from here, with no ring around the whole part
  part.tabIndex = -1;
  part.style.outline = "none";
  part.focus({ preventScroll: true });
}

function HomeContent({ packed, model }: { packed: string | null; model: AnsweringModel }) {
  const tourSteps = tourStepsFor(model);
  // Unpacked once
  const [{ shared, isBrokenLink }] = useState(() => {
    const conversation = packed ? decodeConversation(packed) : null;
    return { shared: conversation, isBrokenLink: Boolean(packed) && !conversation };
  });
  const [sharedMessages] = useState(() =>
    (shared?.messages ?? []).map((m, i) => ({ id: String(i), ...m }))
  );
  const [isTourOpen, setIsTourOpen] = useState(false);
  const [activeStepIndex, setActiveStepIndex] = useState(0);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const activeStep = tourSteps[activeStepIndex];

  const nextStep = () => {
    setActiveStepIndex((prev) => Math.min(prev + 1, tourSteps.length - 1));
  };

  const prevStep = () => {
    setActiveStepIndex((prev) => Math.max(prev - 1, 0));
  };

  const openStep = (id: TourStepId) => {
    const index = tourSteps.findIndex((step) => step.id === id);
    if (index !== -1) {
      setActiveStepIndex(index);
      setIsTourOpen(true);
    }
  };

  // ─── Demo chat state (moved from /demo into the homepage) ────────────────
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
    // On the way down, because the menu stops clicks from coming back up
    <div className="min-h-screen" onClickCapture={handlePartLink}>
      {/* Header — logo centered */}
      <header className="relative border-b border-stone-200 bg-white/90 backdrop-blur-sm sticky top-0 z-20">
        <div className="max-w-5xl mx-auto px-6 py-3 flex items-center min-h-[52px]">
          <div className="flex flex-1 justify-start">
            <button
              type="button"
              onClick={() => setIsMenuOpen((v) => !v)}
              aria-label="Open menu"
              className="inline-flex items-center justify-center h-10 w-10 rounded-md hover:bg-stone-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#f0442c]"
            >
              <span className="block">
                <span className="block h-0.5 w-5 bg-stone-900 mb-1" />
                <span className="block h-0.5 w-5 bg-stone-900 mb-1" />
                <span className="block h-0.5 w-5 bg-stone-900" />
              </span>
            </button>
          </div>

          <a
            href="#top"
            className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex items-center justify-center"
          >
            <div className="relative h-8 w-32 overflow-hidden rounded-sm">
              <Image
                src="/public-AI-logo.png"
                alt="Public AI"
                fill
                sizes="128px"
                className="object-contain"
                priority
              />
            </div>
          </a>

          <div className="flex flex-1 justify-end items-center">
            <p className="hidden sm:block text-xs font-semibold uppercase tracking-[0.2em] text-stone-500">
              Prototype
            </p>
          </div>
        </div>
      </header>

      {isMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/50 md:bg-black/40"
          onClick={() => setIsMenuOpen(false)}
        >
          <div
            className="absolute top-0 left-0 right-0 bg-white md:rounded-b-2xl shadow-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="max-w-5xl mx-auto px-6 py-4 flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-500">
                Menu
              </p>
              <button
                type="button"
                onClick={() => setIsMenuOpen(false)}
                className="text-xs font-semibold text-stone-600 hover:text-stone-900"
              >
                Close
              </button>
            </div>
            <div className="max-w-5xl mx-auto px-6 pb-4 grid gap-2">
              <a
                href="#demo"
                className="rounded-lg border border-stone-200 bg-white px-4 py-3 text-sm font-semibold text-stone-800 hover:bg-stone-50"
                onClick={() => setIsMenuOpen(false)}
              >
                Live demo
              </a>
              <a
                href="#bbc"
                className="rounded-lg border border-stone-200 bg-white px-4 py-3 text-sm font-semibold text-stone-800 hover:bg-stone-50"
                onClick={() => setIsMenuOpen(false)}
              >
                News companion
              </a>
              <a
                href="#justice"
                className="rounded-lg border border-stone-200 bg-white px-4 py-3 text-sm font-semibold text-stone-800 hover:bg-stone-50"
                onClick={() => setIsMenuOpen(false)}
              >
                Justice guide
              </a>
              <a
                href="#planning"
                className="rounded-lg border border-stone-200 bg-white px-4 py-3 text-sm font-semibold text-stone-800 hover:bg-stone-50"
                onClick={() => setIsMenuOpen(false)}
              >
                Planning assistant
              </a>
              <a
                href="#trust"
                className="rounded-lg border border-stone-200 bg-white px-4 py-3 text-sm font-semibold text-stone-800 hover:bg-stone-50"
                onClick={() => setIsMenuOpen(false)}
              >
                Trust
              </a>
              <a
                href="#technology"
                className="rounded-lg border border-stone-200 bg-white px-4 py-3 text-sm font-semibold text-stone-800 hover:bg-stone-50"
                onClick={() => setIsMenuOpen(false)}
              >
                Technology
              </a>
              <button
                type="button"
                onClick={() => {
                  setActiveStepIndex(0);
                  setIsTourOpen(true);
                  setIsMenuOpen(false);
                }}
                className="rounded-lg border border-stone-200 bg-stone-50 px-4 py-3 text-sm font-semibold text-stone-800 hover:bg-stone-100"
              >
                Start the demo tour
              </button>
            </div>
          </div>
        </div>
      )}

      <main id="top">
        {/* Full-screen demo hero */}
        <section
          id="demo"
          className="min-h-[calc(100dvh-52px)] min-h-[calc(100vh-52px)] flex flex-col border-b border-stone-200/80 bg-gradient-to-b from-stone-100 via-[#e8e6e3] to-stone-200/90"
        >
          <div className="flex-1 flex flex-col justify-center w-full max-w-6xl mx-auto px-5 sm:px-10 md:px-14 lg:px-20 py-10 md:py-14 lg:py-20">
            <div className="rounded-[1.75rem] md:rounded-[2rem] shadow-[0_25px_80px_-12px_rgba(0,0,0,0.35)] shadow-stone-900/25 border border-[#3d2828]/80 bg-stone-900/5 overflow-hidden ring-1 ring-black/10">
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
            </div>
            <p className="mx-auto mt-6 max-w-md text-center text-[11px] leading-relaxed text-stone-500 md:mt-8">
              A prototype by Public AI, not an official service. Questions are answered by{" "}
              {model.name}
              {model.runBy && ` through ${possessive(model.runBy)} API`}.
            </p>
          </div>
        </section>

        {/* ─── Homepage marketing (below the demo hero) ─────────────────────── */}

        <section className="max-w-5xl mx-auto px-6 py-16 md:py-24">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#f0442c] mb-4">
            Public AI for the UK
          </p>
          <h1 className="font-serif text-4xl md:text-5xl font-semibold leading-tight text-stone-900 mb-6 max-w-3xl">
            Public AI built on public sources you can check.
          </h1>
          <p className="text-xl text-stone-600 leading-relaxed max-w-2xl mb-8">
            A working prototype by Public AI of what public AI infrastructure could look like in
            the UK. It looks things up in public data from BBC News, GOV.UK and legislation.gov.uk,
            which does not imply their endorsement.
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <a
              href="#demo"
              className="inline-flex items-center rounded-full bg-[#f0442c] px-6 py-3 text-sm font-semibold text-white hover:bg-[#d33a24] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#f0442c]"
            >
              Try the live demo
            </a>
            <button
              type="button"
              onClick={() => openStep("trust")}
              className="inline-flex items-center rounded-full border border-stone-300 px-6 py-3 text-sm font-semibold text-stone-800 hover:bg-stone-50"
            >
              How answers are sourced
            </button>
          </div>
        </section>

        <section id="features" className="max-w-5xl mx-auto px-6 pb-16 md:pb-24">
          <div className="grid gap-6 md:grid-cols-3">
            <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-stone-500">
                News
              </p>
              <h3 className="mt-3 font-serif text-xl font-semibold text-stone-900">
                A companion for following the news
              </h3>
              <p className="mt-3 text-sm text-stone-600 leading-relaxed">
                Look up headlines and summaries in BBC News&apos;s public feed, with links back to
                the original articles.
              </p>
            </div>
            <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-stone-500">
                Justice
              </p>
              <h3 className="mt-3 font-serif text-xl font-semibold text-stone-900">
                Clearer paths through complex systems
              </h3>
              <p className="mt-3 text-sm text-stone-600 leading-relaxed">
                Help people understand hearings, forms and timelines using GOV.UK guidance and
                legislation.gov.uk, always with appropriate disclaimers.
              </p>
            </div>
            <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-stone-500">
                Councils &amp; planning
              </p>
              <h3 className="mt-3 font-serif text-xl font-semibold text-stone-900">
                Local decisions, explained
              </h3>
              <p className="mt-3 text-sm text-stone-600 leading-relaxed">
                Explain how applications, objections and permitted development work in plain
                language, using GOV.UK guidance.
              </p>
            </div>
          </div>
        </section>

        <section id="bbc" className="border-t border-stone-200 bg-stone-50">
          <div className="max-w-5xl mx-auto px-6 py-16 md:py-24 grid gap-10 md:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] items-start">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-500 mb-3">
                News companion
              </p>
              <h2 className="font-serif text-3xl md:text-4xl font-semibold text-stone-900 mb-4">
                The news, with provenance you can see.
              </h2>
              <p className="text-lg text-stone-600 leading-relaxed mb-4">
                The prototype helps people explore stories in the news. It reads BBC News&apos;s
                public feed through a structured tool call, not generic web scraping, and points back
                to the original articles.
              </p>
              <p className="text-lg text-stone-600 leading-relaxed mb-6">
                It is made by Public AI and is{" "}
                <span className="font-semibold text-stone-800">not a BBC service</span>. The goal is
                a companion that is careful with rights and transparent about where answers come from.
              </p>
              <button
                type="button"
                onClick={() => openStep("bbc")}
                className="inline-flex items-center rounded-full border border-stone-300 bg-white px-5 py-2 text-xs font-semibold text-stone-800 hover:bg-stone-100"
              >
                View this section in the demo tour
              </button>
            </div>
            <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-stone-500 mb-3">
                Example conversation
              </p>
              <div className="space-y-3 text-sm text-stone-700">
                <p>
                  <span className="font-semibold text-stone-900">You:</span> I keep seeing headlines
                  about the TV licence — what is the BBC actually asking for?
                </p>
                <p>
                  <span className="font-semibold text-stone-900">Public AI:</span> Here is a concise
                  summary based on recent BBC News reporting, with links back to the original
                  articles…
                </p>
              </div>
              <p className="mt-4 text-xs text-stone-500">
                Illustrative only; not a live product response.
              </p>
            </div>
          </div>
        </section>

        <section id="justice" className="border-t border-stone-200">
          <div className="max-w-5xl mx-auto px-6 py-16 md:py-24 grid gap-10 md:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] items-start">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-500 mb-3">
                Justice guide
              </p>
              <h2 className="font-serif text-3xl md:text-4xl font-semibold text-stone-900 mb-4">
                From forms and hearings to clearer next steps.
              </h2>
              <p className="text-lg text-stone-600 leading-relaxed mb-4">
                Courts and tribunals run on procedures that are hard to navigate without help. A
                public AI layer can explain what letters mean, what deadlines matter and where to
                seek advice — grounded in official guidance, not anonymous blog posts.
              </p>
              <p className="text-lg text-stone-600 leading-relaxed mb-6">
                The emphasis is on <span className="font-semibold text-stone-800">access</span> and{" "}
                <span className="font-semibold text-stone-800">legibility</span>, with clear
                signposting to solicitors, Citizens Advice and other services where human support is
                essential.
              </p>
              <button
                type="button"
                onClick={() => openStep("justice")}
                className="inline-flex items-center rounded-full border border-stone-300 bg-white px-5 py-2 text-xs font-semibold text-stone-800 hover:bg-stone-100"
              >
                View this section in the demo tour
              </button>
            </div>
            <div className="rounded-2xl border border-dashed border-stone-300 bg-stone-50 p-5">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-stone-500 mb-3">
                Example focus areas
              </p>
              <ul className="space-y-2 text-sm text-stone-700">
                <li>• Letters from courts and tribunals explained in plain English</li>
                <li>• Timelines for small claims, possession and benefits appeals</li>
                <li>• Checklists before hearings and deadlines for evidence</li>
              </ul>
            </div>
          </div>
        </section>

        <section id="planning" className="border-t border-stone-200 bg-stone-50">
          <div className="max-w-5xl mx-auto px-6 py-16 md:py-24 grid gap-10 md:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] items-start">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-500 mb-3">
                Planning assistant
              </p>
              <h2 className="font-serif text-3xl md:text-4xl font-semibold text-stone-900 mb-4">
                Making planning applications legible on your street.
              </h2>
              <p className="text-lg text-stone-600 leading-relaxed mb-4">
                Planning notices are written for professionals. Residents often see jargon-heavy
                leaflets and PDFs with little sense of what is proposed, how to respond or what
                happens next.
              </p>
              <p className="text-lg text-stone-600 leading-relaxed mb-6">
                This prototype explains how the process works and how to respond, using GOV.UK
                guidance. It cannot look up a specific application or your council&apos;s own
                policies.
              </p>
              <button
                type="button"
                onClick={() => openStep("planning")}
                className="inline-flex items-center rounded-full border border-stone-300 bg-white px-5 py-2 text-xs font-semibold text-stone-800 hover:bg-stone-100"
              >
                View this section in the demo tour
              </button>
            </div>
            <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-stone-500 mb-3">
                Example questions
              </p>
              <ul className="space-y-2 text-sm text-stone-700">
                <li>• &ldquo;How do I object to or support an application formally?&rdquo;</li>
                <li>• &ldquo;What does permitted development mean for my loft?&rdquo;</li>
                <li>• &ldquo;How long does a decision usually take?&rdquo;</li>
              </ul>
            </div>
          </div>
        </section>

        <section id="trust" className="border-t border-stone-200">
          <div className="max-w-5xl mx-auto px-6 py-16 md:py-24">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-500 mb-3">
              Trust &amp; governance
            </p>
            <h2 className="font-serif text-3xl md:text-4xl font-semibold text-stone-900 mb-4 max-w-3xl">
              Built for scrutiny — not just engagement metrics.
            </h2>
            <p className="text-lg text-stone-600 leading-relaxed max-w-3xl mb-4">
              Public AI has to earn trust in how it uses data about people, institutions and places.
              That means visible provenance, explicit tool calls and governance designed for
              regulators and institutions, not a black box tuned only for clicks.
            </p>
            <p className="text-lg text-stone-600 leading-relaxed max-w-3xl mb-6">
              The demo on this site is a deliberately narrow slice: enough to show which public
              sources are checked for an answer. It does not have that governance in place.
            </p>
            <button
              type="button"
              onClick={() => openStep("trust")}
              className="inline-flex items-center rounded-full border border-stone-300 bg-white px-5 py-2 text-xs font-semibold text-stone-800 hover:bg-stone-100"
            >
              View this section in the demo tour
            </button>
          </div>
        </section>

        <section id="technology" className="border-t border-stone-200 bg-stone-50">
          <div className="max-w-5xl mx-auto px-6 py-16 md:py-24 grid gap-10 md:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] items-start">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-500 mb-3">
                Technology
              </p>
              <h2 className="font-serif text-3xl md:text-4xl font-semibold text-stone-900 mb-4">
                A public layer on top of frontier models.
              </h2>
              <p className="text-lg text-stone-600 leading-relaxed mb-4">
                Public AI is not defined by any one model, but today&apos;s prototypes lean on large
                language models with strong reasoning capabilities. In this prototype, answers are
                written by {model.name}
                {model.runBy && `, called through ${possessive(model.runBy)} API`}.
              </p>
              <p className="text-lg text-stone-600 leading-relaxed mb-6">
                The important part is what sits around that model. Here, that is a small set of tools
                that look things up in public UK sources. A real public service would also need
                evaluation and governance.
              </p>
              <button
                type="button"
                onClick={() => openStep("technology")}
                className="inline-flex items-center rounded-full border border-stone-300 bg-white px-5 py-2 text-xs font-semibold text-stone-800 hover:bg-stone-100"
              >
                View this section in the demo tour
              </button>
            </div>
            <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-stone-500 mb-3">
                What this prototype uses
              </p>
              <p className="text-sm text-stone-700 leading-relaxed">
                {model.name.replace(/^a(?=n? )/, "A")}{" "}
                writes the answers. The tools around it look things up in BBC News&apos;s public
                feed, GOV.UK and legislation.gov.uk.
              </p>
              {model.runBy && !/^public ai\b/i.test(model.runBy) && (
                <p className="mt-3 text-xs text-stone-500">
                  Using {possessive(model.runBy)} API does not imply a partnership with{" "}
                  {model.runBy} or its endorsement of this prototype.
                </p>
              )}
            </div>
          </div>
        </section>

        <footer className="border-t border-stone-200 bg-white">
          <div className="max-w-5xl mx-auto px-6 py-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <p className="text-sm text-stone-600">
              © {new Date().getFullYear()} Public AI. Research prototype by Public AI, not an official
              government or BBC service.
            </p>
            <div className="flex shrink-0 flex-col items-start md:items-end">
              {/* In a new tab, because leaving this page clears the conversation */}
              <a
                href="/privacy"
                target="_blank"
                className="inline-flex min-h-11 items-center rounded-sm text-sm font-semibold text-stone-800 underline underline-offset-4 hover:text-stone-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f0442c]"
              >
                What happens to your question
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
              <button
                type="button"
                onClick={() => {
                  setActiveStepIndex(0);
                  setIsTourOpen(true);
                }}
                className="min-h-11 text-sm font-semibold text-[#f0442c] hover:text-[#d33a24]"
              >
                Start the guided demo tour
              </button>
            </div>
          </div>
        </footer>
      </main>

      {/* Guided tour overlay */}
      {isTourOpen && activeStep && (
        <div className="fixed inset-0 z-30 bg-black/60 flex items-end md:items-center justify-center">
          <div className="w-full md:max-w-xl bg-white rounded-t-2xl md:rounded-2xl shadow-xl p-6 md:p-7 space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-500 mb-1">
                  Demo tour
                </p>
                <h2 className="font-serif text-lg md:text-xl font-semibold text-stone-900">
                  {activeStep.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setIsTourOpen(false)}
                className="text-xs text-stone-500 hover:text-stone-800"
              >
                Close
              </button>
            </div>
            <p className="text-sm text-stone-700 leading-relaxed">
              {activeStep.body}
            </p>
            <p className="text-xs text-stone-500">
              Step {activeStepIndex + 1} of {tourSteps.length}
            </p>
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={prevStep}
                disabled={activeStepIndex === 0}
                className="inline-flex items-center rounded-full border border-stone-300 px-4 py-1.5 text-xs font-semibold text-stone-700 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Back
              </button>
              <div className="flex-1" />
              {activeStepIndex < tourSteps.length - 1 ? (
                <button
                  type="button"
                  onClick={nextStep}
                  className="inline-flex items-center rounded-full bg-[#f0442c] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#d33a24]"
                >
                  Next
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsTourOpen(false)}
                  className="inline-flex items-center rounded-full bg-stone-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-stone-800"
                >
                  Finish tour
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
