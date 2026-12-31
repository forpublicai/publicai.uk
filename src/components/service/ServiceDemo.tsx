"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { SIGN_IN_CODE, type Role } from "@/lib/service-data";
import { packedInAddress } from "@/lib/share-link";
import { Admin } from "./Admin";
import { ChatView, Home } from "./ChatView";
import { Inbox, Search } from "./Finding";
import { Profile } from "./Profile";
import { NewProject, ProjectPage } from "./Projects";
import { PublicProjectList, PublicProjectPage } from "./PublicProjects";
import { SignIn } from "./SignIn";
import { go, ServiceContext, START, switchTo, unread, usePlace, useService, type State } from "./store";
import { FOCUS, Initials, Logo } from "./ui";

const BAR_FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white";
const BAR_BUTTON = `min-h-11 rounded-full px-3 text-sm font-semibold underline underline-offset-4 ${BAR_FOCUS}`;

const never = () => () => {};

/** Everything that says this is a demo. It stays in view above the service, and is no part of it. */
function DemoBar({ state, onPerson, onRestart, onFillCode }: { state: State; onPerson: (role: Role) => void; onRestart: () => void; onFillCode: () => void }) {
  const hasSharedLink = useSyncExternalStore(never, () => packedInAddress(window.location) !== null, () => false);
  return (
    <aside aria-label="About this demo" className="shrink-0 px-4 py-2 text-sm leading-snug text-stone-100 md:flex md:items-center md:justify-between md:gap-6">
      <p>
        <strong>Demo by Public AI. Not a government service.</strong> Everything here is made up, and nothing you type is sent.
        {hasSharedLink && " Your link holds a shared conversation, which can't be opened in this demo."}
        {state.codeSent && (
          <span className="block">
            No {state.way === "phone" ? "text" : "email"} was sent. The code is <strong>{SIGN_IN_CODE}</strong>.
            <button type="button" onClick={onFillCode} className={BAR_BUTTON}>Fill it in</button>
          </span>
        )}
      </p>
      <div className="-mx-3 flex shrink-0 flex-wrap items-center md:mx-0">
        <div role="group" aria-label="See it as" className="flex items-center">
          {(["resident", "admin"] as const).map((role) => (
            <button key={role} type="button" aria-pressed={state.role === role} onClick={() => onPerson(role)} className={`min-h-11 rounded-full px-3 font-semibold aria-pressed:bg-stone-700 ${BAR_FOCUS}`}>
              {role === "resident" ? "Resident" : "Admin"}
            </button>
          ))}
        </div>
        <button type="button" onClick={onRestart} className={BAR_BUTTON}>Start again</button>
        <Link href="/privacy" className={`${BAR_BUTTON} inline-flex items-center`}>Privacy</Link>
      </div>
    </aside>
  );
}

const ITEM = `flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 hover:bg-stone-200/70 aria-[current]:bg-stone-200 aria-[current]:font-semibold ${FOCUS}`;

const BADGE = "ml-auto shrink-0 rounded-full bg-[var(--accent)] px-2 py-0.5 text-xs font-semibold text-white";

function Group({ title, note, children }: { title: string; note: React.ReactNode; children: React.ReactNode }) {
  return (
    <section aria-label={title}>
      <div className="flex min-h-11 items-center justify-between px-3 text-sm text-stone-600"><h2 className="font-semibold">{title}</h2>{note}</div>
      {children}
    </section>
  );
}

const SMALL_LINK = `inline-flex min-h-11 items-center rounded-sm underline underline-offset-4 ${FOCUS}`;
const pinnedFirst = <T extends { pinned?: boolean }>(all: T[]) => [...all].sort((a, b) => Number(b.pinned ?? false) - Number(a.pinned ?? false));

function Menu({ place, onSearch }: { place: string[]; onSearch: () => void }) {
  const { state } = useService();
  const [view = "home", id] = place;
  const person = state.people[state.role];
  const here = (is: boolean) => (is ? "page" : undefined);
  const waiting = unread(state);
  const followed = state.publicProjects.filter((p) => state.following.includes(p.id));
  const chats = pinnedFirst(state.chats.filter((c) => !c.project));
  const reviews = state.changes.length + state.offers.length;
  return (
    <nav aria-label="Main" className="flex h-full flex-col">
      <div className="hidden px-4 pb-2 pt-4 md:block"><a href="#/home" className={`block rounded-sm ${FOCUS}`}><Logo name={state.settings.name} /></a></div>
      <div className="flex-1 space-y-4 overflow-y-auto px-2 py-3">
        <div>
          <a href="#/home" aria-current={here(view === "home")} className={ITEM}>New chat</a>
          <button type="button" onClick={onSearch} className={`${ITEM} w-full text-left`}>Search<kbd aria-hidden className="ml-auto font-sans text-xs text-stone-600 max-md:hidden">Ctrl K</kbd></button>
          <a href="#/inbox" aria-current={here(view === "inbox")} className={ITEM}>Inbox{waiting > 0 && <span className={BADGE}>{waiting}<span className="sr-only"> unread</span></span>}</a>
        </div>
        <Group title="Your projects" note={<a href="#/new" aria-label="New project" className={SMALL_LINK}>New</a>}>
          {state.projects.length === 0 && <p className="px-3 text-sm text-stone-600">None yet. Only you see what you put here.</p>}
          <ul>
            {pinnedFirst(state.projects).map((p) => (
              <li key={p.id}><a href={`#/project/${p.id}`} aria-current={here(view === "project" && id === p.id)} className={ITEM}><span className="truncate">{p.name}</span>{!p.muted && p.tasks.some((t) => t.state === "needs") && <span className={BADGE}>Needs you</span>}</a></li>
            ))}
          </ul>
        </Group>
        <Group title="Your chats" note={null}>
          {chats.length === 0 && <p className="px-3 text-sm text-stone-600">None yet.</p>}
          <ul>{chats.map((c) => <li key={c.id}><a href={`#/chat/${c.id}`} aria-current={here(view === "chat" && id === c.id)} className={ITEM}><span className="truncate">{c.title}</span></a></li>)}</ul>
        </Group>
        <Group title="Public projects" note={<a href="#/public" aria-label="See all public projects" aria-current={here(view === "public" && !id)} className={SMALL_LINK}>See all</a>}>
          <ul>
            {followed.map((p) => (
              <li key={p.id}><a href={`#/public/${p.id}`} aria-current={here(view === "public" && id === p.id)} className={ITEM}><span className="truncate">{p.name}</span>{p.question && state.votes[p.id] === undefined && !state.paused.includes(p.id) && <span className="ml-auto shrink-0 text-sm font-normal text-stone-600">Asking</span>}</a></li>
            ))}
          </ul>
        </Group>
      </div>
      <div className="border-t border-stone-200 p-2">
        {state.role === "admin" && <a href="#/admin" aria-current={here(view === "admin")} className={ITEM}>Admin{reviews > 0 && <span className="ml-auto text-sm text-stone-600">{reviews} waiting</span>}</a>}
        <a href="#/profile" aria-current={here(view === "profile")} className={ITEM}><Initials name={person.name} small /><span className="min-w-0"><span className="block truncate font-semibold">{person.name}</span><span className="block text-sm font-normal text-stone-600">Your profile</span></span></a>
      </div>
    </nav>
  );
}

function View({ place: [view, id, tab, item] }: { place: string[] }) {
  const { state } = useService();
  if (view === "chat") {
    const chat = state.chats.find((c) => c.id === id);
    if (chat) return <ChatView key={chat.id} chat={chat} />;
  }
  if (view === "project") {
    const project = state.projects.find((p) => p.id === id);
    if (project) return <ProjectPage key={project.id} project={project} tab={tab ?? ""} item={item} />;
  }
  if (view === "public") {
    const project = state.publicProjects.find((p) => p.id === id);
    return project ? <PublicProjectPage project={project} /> : <PublicProjectList />;
  }
  if (view === "new") return <NewProject />;
  if (view === "inbox") return <Inbox />;
  if (view === "profile") return <Profile key={state.role} />;
  if (view === "admin" && state.role === "admin") return <Admin tab={id ?? ""} />;
  return <Home />;
}

function Shell() {
  const { state } = useService();
  const place = usePlace();
  const at = place.join("/");
  const [openAt, setOpenAt] = useState<string | null>(null);
  const isOpen = openAt === at;
  const main = useRef<HTMLElement>(null);
  const search = useRef<HTMLDialogElement>(null);
  const waiting = unread(state);

  useEffect(() => {
    main.current?.scrollTo(0, 0);
  }, [at]);

  // Ctrl K or Cmd K opens the search from anywhere
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "k" || !(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      if (!search.current?.open) search.current?.showModal();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="flex h-full flex-col md:flex-row" onKeyDown={(e) => e.key === "Escape" && setOpenAt(null)}>
      <header className="flex shrink-0 items-center gap-1 border-b border-stone-200 bg-white px-2 py-1 md:hidden">
        <button type="button" aria-expanded={isOpen} aria-controls="menu" aria-label="Menu" onClick={() => setOpenAt(isOpen ? null : at)} className={`flex size-11 items-center justify-center rounded-full ${FOCUS}`}>
          <svg aria-hidden viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d={isOpen ? "M6 6l12 12M18 6L6 18" : "M4 7h16M4 12h16M4 17h16"} /></svg>
        </button>
        <a href="#/home" className={`min-w-0 rounded-sm ${FOCUS}`}><Logo name={state.settings.name} /></a>
        {waiting > 0 && <a href="#/inbox" className={`ml-auto inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full px-3 text-sm font-semibold ${FOCUS}`}>Inbox<span className={BADGE}>{waiting}</span></a>}
      </header>
      <div id="menu" className={`${isOpen ? "" : "max-md:hidden"} min-h-0 border-stone-200 bg-stone-100 max-md:flex-1 md:w-72 md:shrink-0 md:border-r`}><Menu place={place} onSearch={() => search.current?.showModal()} /></div>
      <main ref={main} className={`${isOpen ? "max-md:hidden" : ""} min-h-0 min-w-0 flex-1 overflow-y-auto bg-stone-50`}><View place={place} /></main>
      <Search dialog={search} />
    </div>
  );
}

export function ServiceDemo() {
  const [state, setState] = useState(START);
  const [code, setCode] = useState("");
  const update = useCallback((change: (s: State) => Partial<State>) => setState((s) => ({ ...s, ...change(s) })), []);
  const service = useMemo(() => ({ state, update }), [state, update]);

  return (
    <div className="flex h-dvh flex-col bg-stone-900">
      <DemoBar
        state={state}
        onPerson={(role) => {
          setCode("");
          update((s) => switchTo(role, s));
          go(state.signedIn && role === "admin" ? "admin" : "home");
        }}
        onRestart={() => {
          setCode("");
          setState(START);
          go("home");
        }}
        onFillCode={() => setCode(SIGN_IN_CODE)}
      />
      <div
        data-service
        style={{ "--accent": state.settings.accent } as React.CSSProperties}
        className={`min-h-0 flex-1 overflow-hidden bg-white text-stone-900 md:mx-3 md:mb-3 md:rounded-xl ${state.largeText ? "[zoom:1.15]" : ""}`}
      >
        <ServiceContext value={service}>{state.signedIn ? <Shell key={state.role} /> : <SignIn code={code} setCode={setCode} />}</ServiceContext>
      </div>
    </div>
  );
}
