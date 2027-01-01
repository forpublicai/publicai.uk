"use client";

import { useEffect, useRef, useState } from "react";
import { NOTHING_FOUND, REAL_HELP } from "@/lib/samples";
import { urgentHelp } from "@/lib/urgent";
import { CONNECTIONS, forPlace } from "@/lib/connection-data";
import { AnswerText } from "@/components/demo/AnswerText";
import { publicReply, go, newId, nextBeat, reply, starters, useService, withProject, type Chat, type Message, type Service, type State } from "./store";
import { MapFigure, NearMap } from "./MapPage";
import { useMic } from "./useMic";
import { FIELD, FOCUS, GHOST, LIST, PRIMARY } from "./ui";

/** Adds a question and its answer, to a chat that exists or to a new one */
export function ask({ update }: Service, text: string, to: { chat?: string; publicProject?: string; project?: string }) {
  const id = to.chat ?? newId();
  update((s) => {
    const existing = s.chats.find((c) => c.id === id);
    const about = s.publicProjects.find((p) => p.id === (existing?.publicProject ?? to.publicProject));
    // Someone in danger gets help before anything else, and what they said is not put on a public page
    const isUrgent = urgentHelp(text) !== null;
    const answer = about && !isUrgent ? publicReply(about) : reply(text, s);
    const chat: Chat = existing ?? { id, title: text, publicProject: about?.id, project: to.project, messages: [] };
    const inProject = existing?.project ?? to.project;
    // In a project, what isn't a question it can answer is something to do
    const isTask = Boolean(inProject) && answer.text === NOTHING_FOUND;
    if (isTask) {
      answer.text = `I've added that to this project's tasks and started on it. I'll tell you when something needs you.\n\n${REAL_HELP}`;
      delete answer.offers;
    }
    const messages: Message[] = [...chat.messages, { id: `${answer.id}q`, from: "person", text }, answer];
    return {
      chats: [{ ...chat, messages }, ...s.chats.filter((c) => c.id !== id)],
      // Nothing is looked up for these, so they are there at once
      arriving: isUrgent || answer.text === NOTHING_FOUND ? null : answer.id,
      fallback: isUrgent ? "urgent" : answer.text === NOTHING_FOUND ? "none" : null,
      ...(isTask && withProject(s, inProject!, (p) => ({ tasks: [{ id: answer.id, title: text, state: "doing", detail: "Started just now." }, ...p.tasks] }))),
      ...(about && !isUrgent && { told: { ...s.told, [about.id]: [text, ...(s.told[about.id] ?? [])] } }),
    };
  });
  go(`chat/${id}`);
}

export function Composer({ label, lang, onSend }: { label: string; lang?: string; onSend: (text: string) => void }) {
  const { shown } = useService();
  const [text, setText] = useState("");
  const mic = useMic({ text, setText, lang });
  // What the tour types stays in the box when someone takes over from it
  if (shown?.typed !== undefined && shown.typed !== text) setText(shown.typed);
  const send = () => {
    if (!text.trim()) return;
    mic.stop();
    onSend(text.trim());
    setText("");
  };
  return (
    <div>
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
        onChange={(e) => { mic.stop(); setText(e.target.value); }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            send();
          }
        }}
        className="field-sizing-content max-h-40 min-h-11 flex-1 resize-none bg-transparent px-3 py-2.5 text-base outline-none placeholder:text-stone-500"
      />
      {mic.button}
      <button type="submit" aria-label="Send" disabled={!text.trim()} className={`flex size-11 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-white disabled:bg-stone-300 ${FOCUS}`}>
        <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 19V5M5 12l7-7 7 7" /></svg>
      </button>
    </form>
    {mic.note && <p role="status" className="px-5 pt-2 text-sm text-stone-600">{mic.note}</p>}
    </div>
  );
}

/** An answer that arrives a few words at a time: at once for someone who is waiting, and at the narrator's pace in the tour */
function Arriving({ text, onDone }: { text: string; onDone: () => void }) {
  const { shown } = useService();
  const [step, setStep] = useState(0);
  const all = text.split(/(?<=\s)/);
  const [seconds] = useState(shown?.writing ?? 0.85);
  const steps = Math.min(all.length, Math.ceil(seconds / 0.035));
  useEffect(() => {
    const isStill = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = setTimeout(() => (isStill || step >= steps ? onDone() : setStep(step + 1)), isStill ? 0 : step === 0 ? 600 : (seconds * 1000) / steps);
    return () => clearTimeout(timer);
  }, [step, steps, seconds, onDone]);
  if (step === 0) return <p className="text-stone-500 motion-safe:animate-pulse">Looking it up…</p>;
  return <AnswerText text={all.slice(0, Math.ceil((all.length * step) / steps)).join("")} isArriving />;
}

const COPY = "M9 9h10v11H9zM6 15H5V4h10v2";
const TICK = "M5 12.5l4.5 4.5L19 7.5";
const THUMB = "M4 11h3.5v9H4zM7.5 11L11 3.5c1.6 0 2.5 1 2.5 2.5v3.5h5a1.8 1.8 0 0 1 1.8 2.1l-1.1 6.8a1.9 1.9 0 0 1-1.9 1.6H7.5";

/** A button's picture. It fills in once the button is pressed */
const Sign = ({ d, isDown }: { d: string; isDown?: boolean }) => (
  <svg aria-hidden viewBox="0 0 24 24" className={`size-5 group-aria-pressed:fill-current/25 ${isDown ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
);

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
  const connection = CONNECTIONS.find((c) => c.id === message.connect);
  const action = CONNECTIONS.find((c) => c.id === message.act?.connection)?.actions.find((a) => a.id === message.act?.action);
  const connectAndGoOn = () => {
    const question = chat.messages[chat.messages.findIndex((m) => m.id === message.id) - 1].text;
    update((s) => ({ connected: [...s.connected, connection!.id] }));
    ask(service, question, { chat: chat.id });
  };
  const small = `group flex size-11 items-center justify-center rounded-full text-stone-600 hover:bg-stone-100 hover:text-stone-900 aria-pressed:text-stone-900 ${FOCUS}`;

  return (
    <div className="space-y-3">
      <div lang={message.lang} className="leading-relaxed [&_a]:text-stone-900! [&_li]:marker:text-stone-500">
        {isArriving ? <Arriving text={message.text} onDone={done} /> : <AnswerText text={message.text} isArriving={false} />}
      </div>
      {!isArriving && (
        <>
          {message.english && <English text={message.english} />}
          {message.map && <MapFigure map={message.map} />}
          {message.steps && (
            <ul className={LIST}>
              {message.steps.map(({ who, what, isDone }) => (
                <li key={who} className="flex gap-3 px-4 py-3">
                  <span className="min-w-0 flex-1"><span className="block text-sm text-stone-600">{who}</span>{what}</span>
                  {isDone && <svg role="img" aria-label="Settled" viewBox="0 0 24 24" className="mt-1 size-5 shrink-0 text-stone-700" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>}
                </li>
              ))}
            </ul>
          )}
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
              aria-label={isCopied ? "Copied" : "Copy"}
              title={isCopied ? "Copied" : "Copy"}
              className={small}
              onClick={() => navigator.clipboard?.writeText(message.text.replace(/\*\*/g, "")).then(() => setCopied(true), () => {})}
            >
              <Sign d={isCopied ? TICK : COPY} />
            </button>
            <button type="button" aria-label="Helpful" title="Helpful" aria-pressed={message.rating === "up"} className={small} onClick={() => rate("up")}><Sign d={THUMB} /></button>
            <button type="button" aria-label="Not helpful" title="Not helpful" aria-pressed={message.rating === "down"} className={small} onClick={() => rate("down")}><Sign d={THUMB} isDown /></button>
          </div>
          {isLast && connection && !state.off.includes(connection.id) && !state.connected.includes(connection.id) && (
            <button type="button" onClick={connectAndGoOn} className={PRIMARY}>Connect {connection.name}</button>
          )}
          {action && <a href={`#/services/${message.act!.connection}/${action.id}`} className={PRIMARY}>{action.name}</a>}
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

/** When something in a story happened */
const When = ({ children }: { children: string }) => <p className="text-center text-sm text-stone-600">{children}</p>;

const English = ({ text }: { text: string }) => (
  <div lang="en" className="border-l-2 border-stone-300 pl-3 text-sm text-stone-600">
    <p className="font-semibold">In English</p>
    <AnswerText text={text} isArriving={false} />
  </div>
);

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
  const { state, update, shown } = service;
  const isTour = Boolean(shown);
  const end = useRef<HTMLDivElement>(null);
  const [isOpen, setOpen] = useState(false);
  const about = state.publicProjects.find((p) => p.id === chat.publicProject);
  const project = state.projects.find((p) => p.id === chat.project);
  const isBusy = state.arriving !== null && chat.messages.some((m) => m.id === state.arriving);
  const queued = state.queue.filter((q) => q.chat === chat.id);
  const next = queued[0];
  // In a story, the one reply that leads on
  const beat = chat.messages.findLast((m) => m.beat !== undefined);
  const onward = beat?.next ? beat : undefined;

  // The last answer always has room for its question to stay at the top, so that nothing jumps once it has arrived
  useEffect(() => {
    const list = end.current!;
    const measure = () => list.style.setProperty("--room", `${list.clientHeight - (list.querySelector<HTMLElement>("[data-last-question]")?.offsetHeight ?? 0) - 72}px`);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(list);
    return () => watch.disconnect();
  }, [chat.messages.length]);

  // The newest question goes to the top, with its answer under it. In the tour, Tour takes it there
  const before = useRef(0);
  useEffect(() => {
    const isNew = before.current > 0 && chat.messages.length > before.current;
    before.current = chat.messages.length;
    if (isNew && isTour) return;
    // By hand, as scrollIntoView would move the whole page too
    const [list, question] = [end.current, end.current?.querySelector("[data-last-question]")];
    if (!list || !question) return;
    const top = list.scrollTop + question.getBoundingClientRect().top - list.getBoundingClientRect().top - 16;
    list.scrollTo({ top, behavior: isNew && !window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "smooth" : "instant" });
  }, [chat.messages.length, isTour]);

  // A question asked during an answer waits for it
  useEffect(() => {
    if (isBusy || !next) return;
    update((s) => ({ queue: s.queue.filter((q) => q.id !== next.id) }));
    ask({ state, update }, next.text, { chat: chat.id });
  }, [isBusy, next, chat.id, state, update]);

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-center gap-3 border-b border-stone-200 bg-white px-4 py-1 @max-3xl:pl-12">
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
              <div key={m.id} data-last-question={i >= chat.messages.length - 2 || undefined} className="scroll-mt-4 space-y-6">
                {m.when && <When>{m.when}</When>}
                <div className="flex flex-col items-end gap-2">
                  {m.attached && <p className="rounded-xl border border-stone-300 px-4 py-2.5 text-sm">{m.attached}</p>}
                  <p lang={m.lang} className="max-w-[85%] whitespace-pre-wrap rounded-2xl bg-stone-200 px-4 py-2.5 [overflow-wrap:anywhere]">{m.text}</p>
                  {m.english && <div className="max-w-[85%]"><English text={m.english} /></div>}
                </div>
              </div>
            ) : (
              <div key={m.id} className={`space-y-6 ${i === chat.messages.length - 1 ? "min-h-[var(--room)]" : ""}`}>
                {m.when && <When>{m.when}</When>}
                <Answer message={m} chat={chat} isLast={i === chat.messages.length - 1} />
              </div>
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
        {onward && (
          <div className="flex justify-end pt-2">
            <button type="button" lang={onward.lang} disabled={isBusy} onClick={() => update((s) => nextBeat(s, chat.id))} className={PRIMARY}>{onward.next}</button>
          </div>
        )}
        {/* On a phone, the reply that leads on takes its place */}
        <div className={onward ? "@max-3xl:hidden" : ""}><Composer
          lang={beat?.lang === "pl" ? "pl-PL" : undefined}
          label={about ? `Say something to ${about.name}` : "Ask a question"}
          onSend={(text) => (isBusy ? update((s) => ({ queue: [...s.queue, { id: newId(), chat: chat.id, text }] })) : ask(service, text, { chat: chat.id }))}
        /></div>
      </div>
    </div>
  );
}

/** What to show first: what needs them, then what the public projects ask, then the day's news from their services */
const forYou = (s: State) => [
  ...s.projects.filter((p) => !p.muted).flatMap((p) => p.tasks.filter((t) => t.ask).map((t) => ({ from: p.name, text: t.ask!.question, place: `project/${p.id}` }))),
  ...CONNECTIONS.filter((c) => c.today && s.connected.includes(c.id) && !s.off.includes(c.id)).map((c) => ({ from: c.name, text: forPlace(c.today!, s.people[s.role].area), place: `services/${c.id}` })),
  ...s.publicProjects.filter((p) => p.question && s.following.includes(p.id) && !s.paused.includes(p.id) && s.votes[p.id] === undefined).map((p) => ({ from: p.name, text: p.question!.ask, place: `public/${p.id}` })),
];

export function Home() {
  const service = useService();
  const { state } = service;
  const items = forYou(state);
  const [isAll, setAll] = useState(false);
  return (
    <div className="mx-auto w-full max-w-xl space-y-8 px-5 py-10 @3xl:py-20">
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold leading-tight">{state.settings.welcome}</h1>
        <Composer label="Ask a question" onSend={(text) => ask(service, text, {})} />
        <ul className="flex flex-wrap gap-2">
          {starters(state.settings).slice(0, 3).map((s) => (
            <li key={s.id}><button type="button" onClick={() => ask(service, s.turns[0].question, {})} className={`min-h-11 rounded-full bg-stone-100 px-4 text-sm hover:bg-stone-200 ${FOCUS}`}>{s.label}</button></li>
          ))}
        </ul>
      </div>
      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-stone-600">For you</h2>
        {items.length === 0 ? <a href="#/services" className={`inline-flex min-h-11 items-center rounded-sm underline underline-offset-4 ${FOCUS}`}>Connect your council, library or local groups</a> : (
          <ul className={LIST}>
            {(isAll ? items : items.slice(0, 3)).map((x) => <li key={x.place + x.text}><a href={`#/${x.place}`} className={`block rounded-[inherit] px-4 py-3 hover:bg-stone-200/60 ${FOCUS}`}><span className="block text-sm text-stone-600">{x.from}</span>{x.text}</a></li>)}
          </ul>
        )}
        {items.length > 3 && !isAll && <button type="button" onClick={() => setAll(true)} className={`min-h-11 rounded-sm text-sm underline underline-offset-4 ${FOCUS}`}>{items.length - 3} more</button>}
      </section>
      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-stone-600">Near you</h2>
        <NearMap />
      </section>
    </div>
  );
}
