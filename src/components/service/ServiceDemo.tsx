"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ROLES, SIGN_IN_CODE, type Role } from "@/lib/service-data";
import { CONNECTIONS } from "@/lib/connection-data";
import { STORIES } from "@/lib/story-data";
import { packedInAddress } from "@/lib/share-link";
import { Admin } from "./Admin";
import { ChatView, Home } from "./ChatView";
import { Inbox, Search } from "./Finding";
import { Profile } from "./Profile";
import { NewProject, ProjectPage } from "./Projects";
import { PublicProjectList, PublicProjectPage } from "./PublicProjects";
import { ServicePage, Services } from "./Services";
import { SignIn } from "./SignIn";
import { Welcome } from "./Welcome";
import { go, openStory, ServiceContext, START, switchTo, unread, usePlace, useService, type State } from "./store";
import { FOCUS, Initials, Logo } from "./ui";

const NOTE_FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stone-900";
const NOTE_BUTTON = `min-h-11 rounded-full px-3 underline underline-offset-4 ${NOTE_FOCUS}`;

const ROLE_NAMES: Record<Role, string> = { newcomer: "New resident", resident: "Resident", admin: "Admin" };

const never = () => () => {};

/** Everything that says this is a demo. It sits around the service's window, and is no part of it. */
function DemoNote({ state, onPerson, onRestart, onFillCode }: { state: State; onPerson: (role: Role) => void; onRestart: () => void; onFillCode: () => void }) {
  const hasSharedLink = useSyncExternalStore(never, () => packedInAddress(window.location) !== null, () => false);
  return (
    <aside aria-label="About this demo" className="flex flex-wrap items-center justify-between gap-x-8 gap-y-1 px-4 py-2 text-sm leading-snug text-stone-700 md:px-0">
      <p className="flex-1 basis-80">
        <strong>A demo, not a government service.</strong> Everything here is made up, nothing you type is sent, and no organisation named is taking part.
        {hasSharedLink && " Your link holds a shared conversation, which can't be opened in this demo."}
        <span role="status">
          {state.fallback === "none" && <strong className="block">This demo has no answer written for that question, and it didn&apos;t search for one.</strong>}
          {state.fallback === "urgent" && <strong className="block">This demo can&apos;t get you help, and nobody has seen what you typed. The phone numbers are real. Please use them.</strong>}
        </span>
        {state.codeSent && (
          <span className="block">
            No {state.way === "phone" ? "text" : "email"} was sent. The code is <strong>{SIGN_IN_CODE}</strong>.
            <button type="button" onClick={onFillCode} className={NOTE_BUTTON}>Fill it in</button>
          </span>
        )}
      </p>
      <div className="-mx-3 flex flex-wrap items-center md:mx-0">
        <div role="group" aria-label="See it as" className="flex items-center">
          {ROLES.map((role) => (
            <button key={role} type="button" aria-pressed={!state.story && state.role === role} onClick={() => onPerson(role)} className={`min-h-11 rounded-full px-3 aria-pressed:font-semibold aria-pressed:text-stone-950 aria-pressed:underline aria-pressed:underline-offset-8 ${NOTE_FOCUS}`}>
              {ROLE_NAMES[role]}
            </button>
          ))}
        </div>
        <button type="button" onClick={onRestart} className={NOTE_BUTTON}>Start again</button>
      </div>
    </aside>
  );
}

/** Opens the service part-way through someone's day. Like the note above it, it is no part of the service. */
function StoryBar({ at, onStory }: { at?: string; onStory: (id: string) => void }) {
  return (
    <div role="group" aria-label="Stories" className="flex items-center gap-1 overflow-x-auto px-3 pb-2 [scrollbar-width:none] md:px-0">
      {STORIES.map(({ id, label }) => (
        <button key={id} type="button" aria-pressed={at === id} onClick={() => onStory(id)} className={`min-h-11 shrink-0 rounded-full border border-stone-400 px-4 text-sm font-semibold ring-inset aria-pressed:border-stone-900 aria-pressed:bg-stone-900 aria-pressed:text-white aria-pressed:ring-white ${NOTE_FOCUS}`}>
          {label}
        </button>
      ))}
    </div>
  );
}

const ITEM = `flex min-h-14 items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-stone-200/60 aria-[current]:bg-stone-200 ${FOCUS}`;
const ICON = `relative flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-stone-200/60 ${FOCUS}`;
const DOT = "size-2.5 shrink-0 rounded-full bg-[var(--accent)]";

function Icon({ d }: { d: string }) {
  return <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>;
}
const BELL = "M6 10a6 6 0 0 1 12 0c0 5 2 6 2 6H4s2-1 2-6M10 20h4";
const PENCIL = "M12 20h8M4 20l1-4L16 5l3 3L8 19z";
const PLUS = "M12 5v14M5 12h14";
const GLASS = "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4";
const BACK = "M15 5l-7 7 7 7";

/** One project or chat: who or what it is, and the last thing said */
function Row({ href, name, last, isHere, isWaiting = false }: { href: string; name: string; last: string; isHere: boolean; isWaiting?: boolean }) {
  return (
    <li>
      <a href={href} aria-current={isHere ? "page" : undefined} className={ITEM}>
        <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-stone-200 text-sm font-semibold text-stone-700">{name[0]?.toUpperCase()}</span>
        <span className="min-w-0 flex-1"><span className="block truncate font-semibold leading-tight">{name}</span><span className="block truncate text-sm text-stone-600">{last}</span></span>
        {isWaiting && <span className={DOT}><span className="sr-only">Needs you</span></span>}
      </a>
    </li>
  );
}

function Group({ title, note, children }: { title: string; note?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section aria-label={title}>
      <div className="flex min-h-11 items-center justify-between pl-2 text-sm text-stone-600"><h2>{title}</h2>{note}</div>
      <ul>{children}</ul>
    </section>
  );
}

const pinnedFirst = <T extends { pinned?: boolean }>(all: T[]) => [...all].sort((a, b) => Number(b.pinned ?? false) - Number(a.pinned ?? false));
const plain = (text: string) => text.replace(/\*|\n/g, " ").trim();

function Menu({ place, onSearch }: { place: string[]; onSearch: () => void }) {
  const { state } = useService();
  const [view = "home", id] = place;
  const person = state.people[state.role];
  const waiting = unread(state);
  const reviews = state.changes.length + state.offers.length;
  const NOTE = `inline-flex min-h-11 items-center rounded-full px-2 underline underline-offset-4 ${FOCUS}`;
  return (
    <nav aria-label="Main" className="flex h-full flex-col">
      <div className="flex items-center py-2 pl-4 pr-2">
        <a href="#/home" className={`mr-auto min-w-0 rounded-sm ${FOCUS}`}><Logo name={state.settings.name} /></a>
        <a href="#/inbox" aria-label={waiting > 0 ? `Inbox, ${waiting} unread` : "Inbox"} className={ICON}><Icon d={BELL} />{waiting > 0 && <span aria-hidden className={`${DOT} absolute right-2 top-2`} />}</a>
        <a href="#/home" aria-label="New chat" className={ICON}><Icon d={PENCIL} /></a>
      </div>
      <div className="px-3"><button type="button" onClick={onSearch} className={`flex min-h-11 w-full items-center gap-2 rounded-lg bg-stone-200/70 px-3 text-left text-stone-600 ${FOCUS}`}><Icon d={GLASS} />Search</button></div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 py-1">
        <Group title="Your projects" note={<a href="#/new" aria-label="New project" className={ICON}><Icon d={PLUS} /></a>}>
          {pinnedFirst(state.projects).map((p) => {
            const asking = p.tasks.find((t) => t.ask);
            return <Row key={p.id} href={`#/project/${p.id}`} name={p.name} last={asking?.ask?.question ?? p.tasks[0]?.title ?? p.purpose} isHere={view === "project" && id === p.id} isWaiting={!p.muted && Boolean(asking)} />;
          })}
          {state.projects.length === 0 && <li className="px-2 pb-2 text-sm text-stone-600">Only you can see what you start here.</li>}
        </Group>
        {state.chats.some((c) => !c.project) && (
          <Group title="Your chats">
            {pinnedFirst(state.chats.filter((c) => !c.project)).map((c) => <Row key={c.id} href={`#/chat/${c.id}`} name={c.title} last={plain(c.messages.at(-1)?.text ?? "")} isHere={view === "chat" && id === c.id} />)}
          </Group>
        )}
        <Group title="Public projects" note={<a href="#/public" aria-label="See all public projects" className={NOTE}>See all</a>}>
          {state.publicProjects.filter((p) => state.following.includes(p.id)).map((p) => <Row key={p.id} href={`#/public/${p.id}`} name={p.name} last={p.question?.ask ?? p.mission} isHere={view === "public" && id === p.id} />)}
        </Group>
      </div>
      <div className="flex items-center gap-1 border-t border-stone-200 p-2">
        <a href="#/profile" aria-label={`${person.name}, your profile`} aria-current={view === "profile" ? "page" : undefined} className={`${ITEM} mr-auto min-w-0`}><Initials name={person.name} small /><span className="truncate font-semibold">{person.name}</span></a>
        {state.role === "admin" && <a href="#/admin" aria-current={view === "admin" ? "page" : undefined} className={NOTE}>Admin{reviews > 0 && <span className="sr-only">, {reviews} waiting</span>}</a>}
        <a href="#/services" aria-current={view === "services" ? "page" : undefined} className={NOTE}>Services</a>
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
  if (view === "services") {
    const connection = CONNECTIONS.find((c) => c.id === id && !state.off.includes(c.id));
    return connection ? <ServicePage key={`${connection.id}-${tab}`} connection={connection} actionId={tab} /> : <Services />;
  }
  if (view === "new") return <NewProject />;
  if (view === "inbox") return <Inbox />;
  if (view === "profile") return <Profile key={state.role} />;
  if (view === "admin" && state.role === "admin") return <Admin tab={id ?? ""} />;
  return <Home />;
}

function Shell() {
  const { state } = useService();
  const asked = usePlace();
  const place = asked.length === 0 && state.story ? ["chat", state.story.id] : asked;
  const at = place.join("/");
  // On a phone the list and what it opens take turns
  const [listAt, setListAt] = useState<string | null>(null);
  const isList = listAt === at;
  const [isSearching, setSearching] = useState(false);
  const main = useRef<HTMLDivElement>(null);

  useEffect(() => {
    main.current?.scrollTo(0, 0);
  }, [at]);

  return (
    <div
      className="relative h-full"
      onKeyDown={(e) => {
        if (e.key.toLowerCase() !== "k" || !(e.ctrlKey || e.metaKey)) return;
        e.preventDefault();
        setSearching(true);
      }}
    >
      <div inert={isSearching} className="flex h-full flex-col @3xl:flex-row">
        {/* The list's own links can lead to where they already are, so any of them shuts it */}
        <div onClick={(e) => (e.target as Element).closest("a") && setListAt(null)} className={`${isList ? "" : "@max-3xl:hidden"} min-h-0 border-stone-200 bg-stone-50 @max-3xl:flex-1 @3xl:w-72 @3xl:shrink-0 @3xl:border-r`}><Menu place={place} onSearch={() => setSearching(true)} /></div>
        <div className={`${isList ? "@max-3xl:hidden" : ""} shrink-0 px-1 pt-1 @3xl:hidden`}><button type="button" aria-label="Back to the list" onClick={() => setListAt(at)} className={ICON}><Icon d={BACK} /></button></div>
        <div ref={main} role="region" aria-label="Content" className={`${isList ? "@max-3xl:hidden" : ""} min-h-0 min-w-0 flex-1 overflow-y-auto bg-white`}><View place={place} /></div>
      </div>
      {isSearching && <Search onClose={() => setSearching(false)} />}
    </div>
  );
}

const FRAMES = {
  desktop: "h-[calc(100dvh-16.5rem)] md:h-[clamp(28rem,calc(100dvh-17rem),46rem)] md:rounded-xl md:border md:border-stone-300 md:shadow-2xl md:shadow-stone-900/15",
  mobile: "h-[calc(100dvh-16.5rem)] md:mx-auto md:h-[clamp(28rem,calc(100dvh-17rem),50rem)] md:w-[24.375rem] md:rounded-[2.25rem] md:border-8 md:border-stone-900 md:shadow-2xl md:shadow-stone-900/20",
};

export function ServiceDemo() {
  const [state, setState] = useState(() => openStory(STORIES[0].id));
  const [code, setCode] = useState("");
  const [frame, setFrame] = useState<keyof typeof FRAMES>("desktop");
  const update = useCallback((change: (s: State) => Partial<State>) => setState((s) => ({ ...s, ...change(s) })), []);
  const story = STORIES.find((s) => s.id === state.story?.id);
  const service = useMemo(() => ({ state, update }), [state, update]);

  return (
    <section aria-label="Demo" className="border-b border-stone-300 bg-stone-200 md:px-6 md:py-2">
      <div className="mx-auto max-w-5xl">
        <DemoNote
          state={state}
          onPerson={(role) => {
            setCode("");
            // From a story, a new resident begins at the sign-in, and the others are already in
            update((s) => (s.story ? { ...START, ...switchTo(role, START), signedIn: role !== "newcomer" } : switchTo(role, s)));
            go(state.signedIn && role === "admin" ? "admin" : "home");
          }}
          onRestart={() => {
            setCode("");
            setState(state.story ? openStory(state.story.id) : START);
            go(state.story ? `chat/${state.story.id}` : "home");
          }}
          onFillCode={() => setCode(SIGN_IN_CODE)}
        />
        <StoryBar
          at={state.story?.id}
          onStory={(id) => {
            setCode("");
            setState(openStory(id));
            go(`chat/${id}`);
          }}
        />
        <div data-service style={{ "--accent": state.settings.accent } as React.CSSProperties} className={`@container relative overflow-hidden bg-white text-stone-900 ${FRAMES[frame]}`}>
          <div className={`h-full ${state.largeText ? "[zoom:1.15]" : ""}`}>
            <ServiceContext value={service}>{!state.signedIn ? <SignIn key={state.role} code={code} setCode={setCode} /> : state.welcomed ? <Shell key={state.story?.id ?? state.role} /> : <Welcome key={state.role} />}</ServiceContext>
          </div>
        </div>
        <div className="flex items-center justify-center gap-8 md:min-h-17">
        {story && <p aria-live="polite" className="flex-1 px-4 py-4 text-base leading-snug text-stone-800 md:px-0 md:py-2"><strong>Why public?</strong> {story.why}</p>}
        <div role="group" aria-label="Preview size" className="hidden shrink-0 gap-2 md:flex">
          {(["desktop", "mobile"] as const).map((f) => (
            <button key={f} type="button" aria-pressed={frame === f} onClick={() => setFrame(f)} className={`min-h-11 w-28 rounded-full border border-stone-400 text-sm font-semibold aria-pressed:border-stone-900 aria-pressed:bg-stone-900 aria-pressed:text-white ${NOTE_FOCUS}`}>{f === "desktop" ? "Desktop" : "Mobile"}</button>
          ))}
        </div>
        </div>
      </div>
    </section>
  );
}
