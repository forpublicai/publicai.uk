"use client";

import { useEffect, useRef, useState } from "react";
import { type Message } from "ai";
import { ChatPanel } from "@/components/demo/ChatPanel";
import { modes, type ModeId } from "@/lib/modes";
import { predictMode } from "@/lib/predict-mode";
import { DEMO_REPLY, samples, type Sample, type SampleTurn } from "@/lib/samples";

// The chat in demo mode. It plays conversations written in advance, in the browser alone: nothing
// here calls the chat route, and what a visitor types is never sent.

const MODE_IDS = Object.keys(modes) as ModeId[];

/** How long the dots show before a sample's answer starts, and how the answer then arrives */
const THINKING_MS = 500;
const STEP_MS = 35;
const STEPS = 30;

/** Where the chat is in a sample */
interface Position {
  sample: Sample;
  turn: number;
}

/** What stands behind an answer: a sample's turn, or the reply to a visitor's own question */
type Origin = Position | { suggested: Sample[] };

const BUTTON =
  "min-h-11 rounded-md border border-[#3d2828] bg-[#141010] px-3 py-1.5 text-left text-[13px] font-medium leading-snug text-[#e9edef] hover:border-[#8c1515]/45 hover:bg-[#1f1818] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e85555]";

const EYEBROW = "text-xs font-semibold uppercase tracking-[0.2em] text-[#a89898]";

function SampleButton({ sample, onPlay }: { sample: Sample; onPlay: (sample: Sample) => void }) {
  return (
    <button type="button" onClick={() => onPlay(sample)} className={`${BUTTON} w-full`}>
      {sample.label}
    </button>
  );
}

function MadeUpSources({ sources }: { sources: SampleTurn["sources"] }) {
  return (
    <div className="max-w-[min(85%,520px)] border-l-2 border-[#8c1515]/60 pl-3 text-[13px] leading-snug text-[#e9edef]">
      <h3 className={EYEBROW}>Made-up sources</h3>
      <p className="mt-1 text-xs text-[#a89898]">
        {sources.length > 0
          ? "Nothing was looked up. A real answer would link to real pages here."
          : "This sample uses none. A real answer would link to any pages it used here."}
      </p>
      {sources.length > 0 && (
        <ul className="mt-1 space-y-1.5">
          {sources.map(({ title, by }) => (
            <li key={title}>
              {title} <span className="block text-xs text-[#a89898]">{by}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function SampleChat({ hasSharedLink }: { hasSharedLink: boolean }) {
  const chatRef = useRef<HTMLFormElement>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  /** What each answer comes from, by the message's id */
  const [origins, setOrigins] = useState<Record<string, Origin>>({});
  const [input, setInput] = useState("");
  /** The sample's answer that is arriving, and how much of it shows */
  const [arriving, setArriving] = useState<{ id: string; text: string; step: number } | null>(null);
  const nextId = useRef(0);

  useEffect(() => {
    if (!arriving) return;
    const timer = setTimeout(
      () => {
        const step = arriving.step + 1;
        // Whole words, so that a word never changes as it grows
        const words = arriving.text.split(/(?<=\s)/);
        const content = words.slice(0, Math.ceil((words.length * step) / STEPS)).join("");
        setMessages((all) => [
          ...all.filter((m) => m.id !== arriving.id),
          { id: arriving.id, role: "assistant", content },
        ]);
        setArriving(step < STEPS ? { ...arriving, step } : null);
      },
      arriving.step === 0 ? THINKING_MS : STEP_MS
    );
    return () => clearTimeout(timer);
  }, [arriving]);

  /** The button that was pressed may be gone, so the conversation takes the focus and comes into view */
  const goToConversation = () => {
    const conversation = chatRef.current?.querySelector<HTMLElement>('[aria-label="Conversation"]');
    conversation?.focus({ preventScroll: true });
    conversation?.scrollIntoView({ block: "nearest" });
  };

  const play = (sample: Sample, turn = 0) => {
    const { question, answer } = sample.turns[turn];
    const id = String(nextId.current++);
    const asked: Message = { id: `${id}-question`, role: "user", content: question };
    const earlier = turn === 0 ? [] : messages;
    const isStill = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setMessages([
      ...earlier,
      asked,
      ...(isStill ? [{ id, role: "assistant" as const, content: answer }] : []),
    ]);
    setArriving(isStill ? null : { id, text: answer, step: 0 });
    setOrigins((all) => ({ ...all, [id]: { sample, turn } }));
    goToConversation();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const question = input.trim();
    if (!question || arriving) return;
    const id = String(nextId.current++);
    const mode = predictMode(question);
    const suggested = mode
      ? samples.filter((s) => s.mode === mode)
      : MODE_IDS.map((m) => samples.find((s) => s.mode === m)!);
    setMessages((all) => [
      ...all,
      { id: `${id}-question`, role: "user", content: question },
      { id, role: "assistant", content: DEMO_REPLY },
    ]);
    setOrigins((all) => ({ ...all, [id]: { suggested } }));
    setInput("");
  };

  const handleNewChat = () => {
    setArriving(null);
    setMessages([]);
    setInput("");
  };

  const after = (message: Message, isLast: boolean) => {
    const origin = origins[message.id];
    if (!origin) return null;
    if ("suggested" in origin) {
      if (!isLast) return null;
      return (
        <div className="grid max-w-[min(85%,520px)] gap-2 sm:grid-cols-2">
          {origin.suggested.map((s) => (
            <SampleButton key={s.id} sample={s} onPlay={play} />
          ))}
        </div>
      );
    }
    const { sample, turn } = origin;
    const followUp = sample.turns[turn + 1];
    const upNext = samples[(samples.indexOf(sample) + 1) % samples.length];
    return (
      <>
        <MadeUpSources sources={sample.turns[turn].sources} />
        {isLast && (
          <div className="max-w-[min(85%,520px)] space-y-2 pt-1">
            <p className={EYEBROW}>{followUp ? "Ask next" : "Next sample"}</p>
            <button
              type="button"
              onClick={() => (followUp ? play(sample, turn + 1) : play(upNext))}
              className={BUTTON}
            >
              {followUp ? followUp.question : upNext.label}
            </button>
          </div>
        )}
      </>
    );
  };

  const lastOrigin = origins[messages.at(-1)?.id ?? ""] ?? (arriving && origins[arriving.id]);
  const playing = lastOrigin && "sample" in lastOrigin ? lastOrigin.sample : null;

  return (
    <div className="flex flex-col md:flex-row md:items-stretch min-h-[min(560px,72vh)] w-full font-sans antialiased">
      <aside
        id="demo-samples"
        className="relative z-10 min-h-0 w-full md:w-[220px] md:min-w-[220px] shrink-0 order-2 md:order-1 border-t md:border-t-0 md:border-r border-[#3d2828] bg-[#0f0a0a]"
      >
        <div className="flex h-[52px] items-center border-b border-[#8c1515]/20 px-3">
          <h2 className="text-[15px] font-semibold text-[#e9edef]">Made-up conversations</h2>
        </div>
        <div className="grid gap-4 p-3 sm:max-md:grid-cols-3">
          {MODE_IDS.map((mode) => (
            <section key={mode} aria-labelledby={`samples-${mode}`} className="space-y-2">
              <h3 id={`samples-${mode}`} className="text-xs font-semibold text-[#a89898]">
                {modes[mode].label}
              </h3>
              <ul className="space-y-2">
                {samples
                  .filter((s) => s.mode === mode)
                  .map((s) => (
                    <li key={s.id}>
                      <SampleButton sample={s} onPlay={play} />
                    </li>
                  ))}
              </ul>
            </section>
          ))}
        </div>
      </aside>

      <div className="order-1 md:order-2 flex min-h-0 min-h-[min(380px,50vh)] flex-1 flex-col md:min-h-[min(560px,72vh)]">
        <form
          ref={chatRef}
          id="chat-form"
          className="flex h-full min-h-0 w-full flex-1 flex-col"
          onSubmit={handleSubmit}
        >
          <ChatPanel
            messages={messages}
            input={input}
            isLoading={arriving !== null}
            cutShortIds={[]}
            hasError={false}
            onRetry={() => {}}
            questionCount={0}
            onInputChange={setInput}
            onSubmit={handleSubmit}
            allToolInvocations={[]}
            onNewChat={handleNewChat}
            demo={{
              notice: (
                <>
                  <p>
                    <strong className="font-semibold">Demo.</strong> The conversations are made up,
                    and no AI model is connected.
                  </p>
                  {hasSharedLink && messages.length === 0 && (
                    <p className="mt-1">
                      Your link holds a shared conversation. It can&apos;t be opened while this site
                      is a demo.
                    </p>
                  )}
                </>
              ),
              starters: (
                <>
                  <p className="mt-3 text-[13px] leading-snug text-[#a89898]">
                    Play a made-up conversation to see how it could work.
                  </p>
                  <ul className="mt-3 grid gap-2">
                    {MODE_IDS.map((mode) => {
                      const first = samples.find((s) => s.mode === mode)!;
                      return (
                        <li key={mode}>
                          <button
                            type="button"
                            onClick={() => play(first)}
                            className={`${BUTTON} w-full`}
                          >
                            <span className="block text-xs text-[#a89898]">{modes[mode].label}</span>
                            {first.label}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </>
              ),
              labelFor: ({ id }) =>
                origins[id] && "suggested" in origins[id] ? "About this demo" : "Made-up answer",
              after,
            }}
          />
          <p
            role="status"
            className="shrink-0 border-t border-[#3d2828] bg-[#1a1212] px-3 py-2 text-xs leading-snug text-[#a89898]"
          >
            {playing ? (
              <>
                Made-up sample:{" "}
                <span className="font-semibold text-[#e9edef]">{modes[playing.mode].label}</span>
              </>
            ) : (
              "What you type here isn't sent anywhere."
            )}
          </p>
        </form>
      </div>
    </div>
  );
}
