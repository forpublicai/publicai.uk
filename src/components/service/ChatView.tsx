"use client";

import { useEffect, useRef, useState } from "react";
import { AnswerText } from "@/components/demo/AnswerText";
import { AGENTS } from "@/lib/service-data";
import { agentReply, go, newId, reply, starters, useService, type Chat, type Message, type Service } from "./store";
import { FOCUS } from "./ui";

/** Adds a question and its answer, to a chat that exists or to a new one */
export function ask({ update }: Service, text: string, to: { chat?: string; agent?: string }) {
  const id = to.chat ?? newId();
  update((s) => {
    const existing = s.chats.find((c) => c.id === id);
    const agent = existing?.agent ?? to.agent;
    const answer = agent ? agentReply(agent) : reply(text, s.settings);
    const chat: Chat = existing ?? { id, title: text, agent, messages: [] };
    const messages: Message[] = [...chat.messages, { id: `${answer.id}q`, from: "person", text }, answer];
    return {
      chats: [{ ...chat, messages }, ...s.chats.filter((c) => c.id !== id)],
      arriving: answer.id,
      ...(agent && { told: { ...s.told, [agent]: [text, ...(s.told[agent] ?? [])] } }),
    };
  });
  go(`chat/${id}`);
}

export function Composer({ label, onSend, disabled = false }: { label: string; onSend: (text: string) => void; disabled?: boolean }) {
  const [text, setText] = useState("");
  const send = () => {
    if (!text.trim() || disabled) return;
    onSend(text.trim());
    setText("");
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
      className="flex items-end gap-2 rounded-3xl border border-stone-300 bg-white p-2 shadow-sm focus-within:border-stone-500"
    >
      <textarea
        aria-label={label}
        placeholder={label}
        rows={1}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            send();
          }
        }}
        className="field-sizing-content max-h-40 min-h-11 flex-1 resize-none bg-transparent px-3 py-2.5 text-base outline-none placeholder:text-stone-500"
      />
      <button type="submit" aria-label="Send" disabled={!text.trim() || disabled} className={`flex size-11 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-white disabled:bg-stone-300 ${FOCUS}`}>
        <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 19V5M5 12l7-7 7 7" /></svg>
      </button>
    </form>
  );
}

const STEPS = 24;

/** An answer that arrives a few words at a time */
function Arriving({ text, onDone }: { text: string; onDone: () => void }) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const isStill = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = setTimeout(() => (isStill || step >= STEPS ? onDone() : setStep(step + 1)), isStill ? 0 : step === 0 ? 600 : 35);
    return () => clearTimeout(timer);
  }, [step, onDone]);
  if (step === 0) return <p className="text-stone-500 motion-safe:animate-pulse">Looking it up…</p>;
  const all = text.split(/(?<=\s)/);
  return <AnswerText text={all.slice(0, Math.ceil((all.length * step) / STEPS)).join("")} isArriving />;
}

function Answer({ message, chat, isLast }: { message: Message; chat: Chat; isLast: boolean }) {
  const service = useService();
  const { state, update } = service;
  const [isCopied, setCopied] = useState(false);
  const isArriving = state.arriving === message.id;
  const [done] = useState(() => () => update((s) => (s.arriving === message.id ? { arriving: null } : {})));

  const rate = (rating: "up" | "down") =>
    update((s) => ({
      chats: s.chats.map((c) =>
        c.id !== chat.id ? c : { ...c, messages: c.messages.map((m) => (m.id === message.id ? { ...m, rating: m.rating === rating ? undefined : rating } : m)) }
      ),
    }));
  const small = `min-h-11 rounded-full px-3 text-sm text-stone-600 hover:bg-stone-100 aria-pressed:bg-stone-200 aria-pressed:text-stone-900 ${FOCUS}`;

  return (
    <div className="space-y-3">
      <div className="leading-relaxed [&_a]:text-stone-900! [&_li]:marker:text-stone-500">
        {isArriving ? <Arriving text={message.text} onDone={done} /> : <AnswerText text={message.text} isArriving={false} />}
      </div>
      {!isArriving && (
        <>
          {message.sources && message.sources.length > 0 && (
            <div className="border-l-2 border-stone-300 pl-3">
              <h3 className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-600">Sources</h3>
              <ul className="mt-1 space-y-1 text-sm">
                {message.sources.map(({ title, by }) => (
                  <li key={title}>{title} <span className="text-stone-600">· {by}</span></li>
                ))}
              </ul>
            </div>
          )}
          <div className="-ml-3 flex flex-wrap">
            <button
              type="button"
              className={small}
              onClick={() => navigator.clipboard?.writeText(message.text.replace(/\*\*/g, "")).then(() => setCopied(true), () => {})}
            >
              {isCopied ? "Copied" : "Copy"}
            </button>
            <button type="button" aria-pressed={message.rating === "up"} className={small} onClick={() => rate("up")}>Helpful</button>
            <button type="button" aria-pressed={message.rating === "down"} className={small} onClick={() => rate("down")}>Not helpful</button>
          </div>
          {isLast && message.offers && (
            <ul className="space-y-2">
              {message.offers.map((question) => (
                <li key={question}>
                  <button type="button" onClick={() => ask(service, question, { chat: chat.id })} className={`min-h-11 rounded-2xl border border-stone-300 px-4 py-2 text-left text-sm font-semibold hover:bg-stone-100 ${FOCUS}`}>
                    {question}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

export function ChatView({ chat }: { chat: Chat }) {
  const service = useService();
  const end = useRef<HTMLDivElement>(null);
  const agent = AGENTS.find((a) => a.id === chat.agent);
  const isBusy = service.state.arriving !== null && chat.messages.some((m) => m.id === service.state.arriving);

  // The newest question stays at the top, with its answer under it
  useEffect(() => {
    end.current?.querySelector("[data-last-question]")?.scrollIntoView({ block: "start" });
  }, [chat.id, chat.messages.length]);

  return (
    <div className="flex h-full flex-col">
      <div className="flex-1 overflow-y-auto" ref={end}>
        <div role="log" aria-label="Conversation" className="mx-auto max-w-2xl space-y-6 px-5 py-8">
          <h1 className="sr-only">{chat.title}</h1>
          {agent && (
            <p className="text-sm text-stone-600">
              You&apos;re talking to <a href={`#/agents/${agent.id}`} className={`rounded-sm font-semibold text-stone-900 underline underline-offset-4 ${FOCUS}`}>{agent.name}</a>, a public agent. What you tell it shows on its page, without your name.
            </p>
          )}
          {chat.messages.map((m, i) =>
            m.from === "person" ? (
              <div key={m.id} data-last-question={i >= chat.messages.length - 2 || undefined} className="flex scroll-mt-4 justify-end">
                <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl bg-stone-200 px-4 py-2.5 [overflow-wrap:anywhere]">{m.text}</p>
              </div>
            ) : (
              <Answer key={m.id} message={m} chat={chat} isLast={i === chat.messages.length - 1} />
            )
          )}
        </div>
      </div>
      <div className="mx-auto w-full max-w-2xl px-4 pb-4">
        <Composer label={agent ? `Tell ${agent.name} something` : "Ask a question"} disabled={isBusy} onSend={(text) => ask(service, text, { chat: chat.id })} />
      </div>
    </div>
  );
}

export function Home() {
  const service = useService();
  const { state } = service;
  const waiting = AGENTS.filter((a) => state.following.includes(a.id) && !state.paused.includes(a.id) && state.votes[a.id] === undefined);
  return (
    <div className="mx-auto w-full max-w-2xl space-y-10 px-5 py-10 md:py-16">
      <div className="space-y-5">
        <div>
          <p className="text-stone-600">Hello, {state.people[state.role].name.split(" ")[0]}</p>
          <h1 className="font-serif text-3xl font-semibold leading-tight md:text-4xl">{state.settings.welcome}</h1>
        </div>
        <Composer label="Ask a question" onSend={(text) => ask(service, text, {})} />
        <ul className="grid gap-2 sm:grid-cols-3">
          {starters(state.settings).slice(0, 3).map((s) => (
            <li key={s.id}>
              <button type="button" onClick={() => ask(service, s.turns[0].question, {})} className={`h-full min-h-16 w-full rounded-2xl border border-stone-200 bg-white px-4 py-3 text-left hover:border-stone-400 ${FOCUS}`}>
                <span className="block text-xs text-stone-600">{state.settings.guides.find((g) => g.id === s.mode)!.name}</span>
                <span className="font-semibold">{s.label}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      {waiting.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-serif text-xl font-semibold">Public agents are asking you</h2>
          <ul className="divide-y divide-stone-200 rounded-2xl border border-stone-200 bg-white">
            {waiting.map((a) => (
              <li key={a.id}>
                <a href={`#/agents/${a.id}`} className={`flex items-center justify-between gap-4 px-4 py-3 hover:bg-stone-50 ${FOCUS}`}>
                  <span>
                    <span className="block text-sm text-stone-600">{a.name}</span>
                    <span className="font-semibold">{a.question.ask}</span>
                  </span>
                  <span className="shrink-0 text-sm text-stone-600">by {a.question.closes}</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
