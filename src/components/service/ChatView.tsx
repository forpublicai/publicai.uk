"use client";

import { useEffect, useRef, useState } from "react";
import { NOTHING_FOUND } from "@/lib/samples";
import { AnswerText } from "@/components/demo/AnswerText";
import { publicReply, go, newId, reply, starters, useService, withProject, type Chat, type Message, type Service } from "./store";
import { FIELD, FOCUS, GHOST, LIST } from "./ui";

/** Adds a question and its answer, to a chat that exists or to a new one */
export function ask({ update }: Service, text: string, to: { chat?: string; publicProject?: string; project?: string }) {
  const id = to.chat ?? newId();
  update((s) => {
    const existing = s.chats.find((c) => c.id === id);
    const about = s.publicProjects.find((p) => p.id === (existing?.publicProject ?? to.publicProject));
    const answer = about ? publicReply(about) : reply(text, s.settings);
    const chat: Chat = existing ?? { id, title: text, publicProject: about?.id, project: to.project, messages: [] };
    const inProject = existing?.project ?? to.project;
    // In a project, what isn't a question it can answer is something to do
    const isTask = Boolean(inProject) && answer.text === NOTHING_FOUND;
    if (isTask) {
      answer.text = "I've added that to this project's tasks and started on it. I'll tell you when something needs you.";
      delete answer.offers;
    }
    const messages: Message[] = [...chat.messages, { id: `${answer.id}q`, from: "person", text }, answer];
    return {
      chats: [{ ...chat, messages }, ...s.chats.filter((c) => c.id !== id)],
      arriving: answer.id,
      ...(isTask && withProject(s, inProject!, (p) => ({ tasks: [{ id: answer.id, title: text, state: "doing", detail: "Started just now." }, ...p.tasks] }))),
      ...(about && { told: { ...s.told, [about.id]: [text, ...(s.told[about.id] ?? [])] } }),
    };
  });
  go(`chat/${id}`);
}

export function Composer({ label, onSend }: { label: string; onSend: (text: string) => void }) {
  const [text, setText] = useState("");
  const send = () => {
    if (!text.trim()) return;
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
      <button type="submit" aria-label="Send" disabled={!text.trim()} className={`flex size-11 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-white disabled:bg-stone-300 ${FOCUS}`}>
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

/** What can be done with a chat: rename it, pin it, put it in a project or delete it */
function ChatOptions({ chat, onDone }: { chat: Chat; onDone: () => void }) {
  const { state, update } = useService();
  const [title, setTitle] = useState(chat.title);
  const change = (part: Partial<Chat>) => update((s) => ({ chats: s.chats.map((c) => (c.id === chat.id ? { ...c, ...part } : c)) }));
  return (
    <div className="space-y-4 border-b border-stone-200 bg-stone-100 p-4">
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (title.trim()) { change({ title: title.trim() }); onDone(); } }}>
        <input aria-label="Name of this chat" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} className={FIELD} />
        <button type="submit" className={GHOST}>Rename</button>
      </form>
      <div className="flex flex-wrap gap-2">
        {!chat.publicProject && (
          <select aria-label="Project this chat is in" value={chat.project ?? ""} onChange={(e) => change({ project: e.target.value || undefined })} className={`${FIELD} w-auto! max-w-full`}>
            <option value="">Not in a project</option>
            {state.projects.map((p) => <option key={p.id} value={p.id}>In {p.name}</option>)}
          </select>
        )}
        <button type="button" aria-pressed={Boolean(chat.pinned)} onClick={() => change({ pinned: !chat.pinned })} className={GHOST}>{chat.pinned ? "Unpin" : "Pin"}</button>
        <button type="button" onClick={() => { update((s) => ({ chats: s.chats.filter((c) => c.id !== chat.id), queue: s.queue.filter((q) => q.chat !== chat.id) })); go("home"); }} className={GHOST}>Delete</button>
      </div>
    </div>
  );
}

export function ChatView({ chat }: { chat: Chat }) {
  const service = useService();
  const { state, update } = service;
  const end = useRef<HTMLDivElement>(null);
  const [isOpen, setOpen] = useState(false);
  const about = state.publicProjects.find((p) => p.id === chat.publicProject);
  const project = state.projects.find((p) => p.id === chat.project);
  const isBusy = state.arriving !== null && chat.messages.some((m) => m.id === state.arriving);
  const queued = state.queue.filter((q) => q.chat === chat.id);
  const next = queued[0];

  // The newest question stays at the top, with its answer under it
  useEffect(() => {
    end.current?.querySelector("[data-last-question]")?.scrollIntoView({ block: "start" });
  }, [chat.id, chat.messages.length]);

  // A question asked during an answer waits for it
  useEffect(() => {
    if (isBusy || !next) return;
    update((s) => ({ queue: s.queue.filter((q) => q.id !== next.id) }));
    ask({ state, update }, next.text, { chat: chat.id });
  }, [isBusy, next, chat.id, state, update]);

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-center gap-3 border-b border-stone-200 bg-white px-4 py-1">
        <h1 className="min-w-0 flex-1 truncate font-semibold">
          {(about || project) && <><a href={about ? `#/public/${about.id}` : `#/project/${project!.id}`} className={`rounded-sm font-normal text-stone-600 underline underline-offset-4 ${FOCUS}`}>{(about ?? project)!.name}</a><span aria-hidden className="text-stone-500"> / </span></>}
          {chat.title}
        </h1>
        <button type="button" aria-expanded={isOpen} onClick={() => setOpen(!isOpen)} className={`min-h-11 shrink-0 rounded-full px-3 text-sm font-semibold underline underline-offset-4 ${FOCUS}`}>Options</button>
      </div>
      {isOpen && <ChatOptions chat={chat} onDone={() => setOpen(false)} />}
      <div className="flex-1 overflow-y-auto" ref={end}>
        <div role="log" aria-label="Conversation" className="mx-auto max-w-2xl space-y-6 px-5 py-8">
          {about && <p className="text-sm text-stone-600">What you say here shows on the project&apos;s page for everyone, without your name.</p>}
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
      <div className="mx-auto w-full max-w-2xl space-y-2 px-4 pb-4">
        {queued.map((q) => (
          <p key={q.id} className="flex items-center gap-2 rounded-xl bg-stone-200 py-0.5 pl-4 pr-1 text-sm">
            <span className="min-w-0 flex-1 truncate"><strong>Next:</strong> {q.text}</span>
            <button type="button" onClick={() => update((s) => ({ queue: s.queue.filter((x) => x.id !== q.id) }))} className={`min-h-11 rounded-full px-3 font-semibold underline underline-offset-4 ${FOCUS}`}>Remove</button>
          </p>
        ))}
        <Composer
          label={about ? `Say something to ${about.name}` : "Ask a question"}
          onSend={(text) => (isBusy ? update((s) => ({ queue: [...s.queue, { id: newId(), chat: chat.id, text }] })) : ask(service, text, { chat: chat.id }))}
        />
      </div>
    </div>
  );
}

export function Home() {
  const service = useService();
  const { state } = service;
  const mine = state.projects.flatMap((p) => p.tasks.filter((t) => t.state === "needs" && t.ask).map((t) => ({ id: `${p.id}-${t.id}`, name: p.name, ask: t.ask!.question, href: `#/project/${p.id}`, by: "" })));
  const everyone = state.publicProjects
    .filter((p) => p.question && state.following.includes(p.id) && !state.paused.includes(p.id) && state.votes[p.id] === undefined)
    .map((p) => ({ id: p.id, name: p.name, ask: p.question!.ask, href: `#/public/${p.id}`, by: p.question!.closes }));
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
      {[{ title: "Your projects need you", items: mine }, { title: "Public projects are asking", items: everyone }].map(({ title, items }) => items.length > 0 && (
        <section key={title} className="space-y-3">
          <h2 className="font-serif text-xl font-semibold">{title}</h2>
          <ul className={LIST}>
            {items.map((item) => (
              <li key={item.id}>
                <a href={item.href} className={`flex items-center justify-between gap-4 px-4 py-3 hover:bg-stone-50 ${FOCUS}`}>
                  <span><span className="block text-sm text-stone-600">{item.name}</span><span className="font-semibold">{item.ask}</span></span>
                  {item.by && <span className="shrink-0 text-sm text-stone-600">by {item.by}</span>}
                </a>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
