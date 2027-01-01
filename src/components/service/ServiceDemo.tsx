"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { SIGN_IN_CODE, type Role } from "@/lib/service-data";
import { CONNECTIONS } from "@/lib/connection-data";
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
import { isExplained, reasonFor } from "./reasons";
import { go, ServiceContext, startAs, switchTo, unread, usePlace, useService, type State } from "./store";
import { Pointer, Tour, type TourHandle } from "./Tour";
import { CHAPTERS, SCENES, shownIn, type Scene } from "./tour-data";
import { FOCUS, Initials, Logo } from "./ui";

const NOTE_FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stone-900";

const VIEWS: Record<Role, string> = { resident: "Helen, a resident", newcomer: "Someone new", admin: "Priya, who runs it" };

const never = () => () => {};

/** The space under the window: what is being said, or why the thing just used works the way it does. It is no part of the service. */
function Explainer({ state, scene, isPoster, used, onFillCode }: { state: State; scene?: Scene; isPoster: boolean; used: { name: string; at: string }; onFillCode: () => void }) {
  const place = usePlace();
  const pressed = used.at.replace(/^#\//, "") === place.join("/") ? used.name : "";
  const hasSharedLink = useSyncExternalStore(never, () => packedInAddress(window.location) !== null, () => false);
  const isCode = !scene && state.codeSent && !state.signedIn;
  // It belongs to the chat it was said in, which is the newest, and gives way to what is pressed there
  const isAsked = place[0] === "chat" && place[1] === state.chats[0]?.id;
  const fallback = isAsked && (state.fallback === "urgent" || !isExplained(pressed)) ? state.fallback : null;
  const title = scene ? CHAPTERS[scene.chapter] : isPoster ? "How this works" : fallback || isCode ? "About this demo" : "Why it works like this";
  return (
    <aside aria-label="About this demo" className="min-h-33 px-4 pt-3 md:min-h-22 md:px-0">
      <h2 className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-600">{title}</h2>
      <p role={scene ? undefined : "status"} className="mt-1 text-[0.9375rem] leading-snug text-stone-800 md:text-base">
        {scene ? (
          scene.voice ? <><strong>{scene.voice}:</strong> &ldquo;{scene.says}&rdquo;</> : scene.says
        ) : fallback === "urgent" ? (
          <strong>This demo can&apos;t get you help, and nobody has seen what you typed. The phone numbers are real. Please use them.</strong>
        ) : fallback === "none" ? (
          <>This demo has no answer written for that question, and it didn&apos;t search for one.</>
        ) : isCode ? (
          <>No {state.way === "phone" ? "text" : "email"} was sent. The code is <strong>{SIGN_IN_CODE}</strong>. <button type="button" onClick={onFillCode} className={`-my-3 min-h-11 rounded-full px-2 font-semibold underline underline-offset-4 ${NOTE_FOCUS}`}>Fill it in</button></>
        ) : hasSharedLink ? (
          <>Your link holds a shared conversation, which can&apos;t be opened in this demo.</>
        ) : isPoster ? (
          <>Play it like a film, drag the slider to go back or forward, and pause to take over. Whatever you click, this space says why it&apos;s there.</>
        ) : (
          reasonFor(state, place, pressed)
        )}
      </p>
    </aside>
  );
}

/** Over the window, until someone chooses */
function Poster({ onWatch, onLook }: { onWatch: () => void; onLook: () => void }) {
  return (
    <div onClick={onLook} className="absolute inset-0 z-10 flex overflow-y-auto bg-stone-900/45 p-4">
      <div onClick={(e) => e.stopPropagation()} className="m-auto w-full max-w-md space-y-4 bg-white p-6 md:space-y-5 md:p-9">
        <h2 className="font-serif text-2xl font-semibold leading-tight text-stone-900 md:text-3xl">Helen&apos;s mum comes home from hospital tomorrow</h2>
        <p className="leading-relaxed text-stone-700">See what a public AI service could do for her, her street and her town. Four minutes, with sound.</p>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          <button type="button" onClick={onWatch} className={`inline-flex min-h-12 items-center gap-2 rounded-full bg-[#c93418] px-6 font-semibold text-white hover:bg-[#b02c13] focus-visible:ring-offset-2 ${NOTE_FOCUS}`}>
            <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>Watch the demo
          </button>
          <button type="button" onClick={onLook} className={`min-h-12 rounded-full px-2 font-semibold text-stone-900 underline underline-offset-4 ${NOTE_FOCUS}`}>Look around yourself</button>
        </div>
      </div>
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

function Shell({ tourPlace }: { tourPlace?: string }) {
  const asked = usePlace();
  const place = tourPlace?.split("/") ?? asked;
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
  desktop: "h-[max(23rem,calc(100dvh-18.25rem))] md:h-[clamp(28rem,calc(100dvh-14.5rem),46rem)] md:rounded-xl md:border md:border-stone-300 md:shadow-2xl md:shadow-stone-900/15",
  mobile: "h-[max(23rem,calc(100dvh-18.25rem))] md:mx-auto md:h-[clamp(28rem,calc(100dvh-14.5rem),50rem)] md:w-[24.375rem] md:rounded-[2.25rem] md:border-8 md:border-stone-900 md:shadow-2xl md:shadow-stone-900/20",
};

const WATCH = /^#watch(?:-(\w+))?$/;

export function ServiceDemo() {
  const [state, setState] = useState(() => startAs("resident"));
  const [code, setCode] = useState("");
  const [frame, setFrame] = useState<keyof typeof FRAMES>("desktop");
  const [isPoster, setPoster] = useState(true);
  // The scene in the window, until someone takes over
  const [scene, setScene] = useState<number | null>(null);
  const [count, setCount] = useState(0);
  // Changes when what is in the window is someone else's, or another visit
  const [visit, setVisit] = useState("start");
  // What was used last, and where that left the window. Somewhere else, it no longer needs explaining
  const [used, setUsed] = useState({ name: "", at: "" });
  const tour = useRef<TourHandle>(null);
  const section = useRef<HTMLElement>(null);
  const view = useRef<HTMLDivElement>(null);

  const update = useCallback((change: (s: State) => Partial<State>) => setState((s) => ({ ...s, ...change(s) })), []);
  const shown = useMemo(() => (scene === null ? undefined : shownIn(SCENES[scene], count)), [scene, count]);
  const service = useMemo(() => ({ state, update, shown }), [state, update, shown]);

  const onScene = useCallback((i: number, isLive: boolean) => {
    const next = SCENES[i];
    const s = next.state();
    const answer = next.place.startsWith("chat/") ? s.chats.find((c) => `chat/${c.id}` === next.place)?.messages.at(-1) : undefined;
    setState(isLive && answer ? { ...s, arriving: answer.id } : s);
    setScene(i);
    setPoster(false);
    setVisit(s.signedIn && s.welcomed ? next.chapter : `scene ${i}`);
  }, []);

  /** Hands the window over as it stands */
  const takeOver = useCallback(() => {
    tour.current?.stop();
    setPoster(false);
    setUsed({ name: "", at: "" });
    if (scene === null) return;
    // Not a new page to go Back to. Next.js catches replaceState, and would undo a link clicked just after
    window.location.replace(`#/${SCENES[scene].place}`);
    setCode(shown?.code ?? "");
    setScene(null);
  }, [scene, shown]);

  // A link from the page, or from elsewhere, to one part of the tour
  useEffect(() => {
    const watch = () => {
      const asked = WATCH.exec(window.location.hash);
      if (!asked) return;
      // So that the same link works a second time
      window.location.replace("#/home");
      section.current?.scrollIntoView({ block: "start" });
      tour.current?.watch(asked[1]);
    };
    watch();
    window.addEventListener("hashchange", watch);
    return () => window.removeEventListener("hashchange", watch);
  }, []);

  const see = (role: Role) => {
    takeOver();
    setCode("");
    setVisit(role);
    // What people changed stays changed from one of them to the next, but the tour's own doings don't
    setState((s) => (scene === null && s.signedIn && role !== "newcomer" ? { ...s, ...switchTo(role, s) } : startAs(role)));
    go(role === "admin" ? "admin" : "home");
  };

  return (
    <section ref={section} aria-label="Demo" className="border-b border-stone-300 bg-stone-200 md:px-6 md:pt-4">
      <div className="mx-auto max-w-5xl">
        <div
          ref={view}
          data-service
          style={{ "--accent": state.settings.accent } as React.CSSProperties}
          className={`@container relative overflow-hidden bg-white text-stone-900 ${FRAMES[frame]}`}
          onPointerDownCapture={() => scene !== null && takeOver()}
          onWheelCapture={() => scene !== null && takeOver()}
          onKeyDownCapture={() => scene !== null && takeOver()}
          onClick={(e) => {
            const on = (e.target as Element).closest("button, a, label, [role=switch]");
            // A link leads somewhere, and that is what to explain
            if (on) setUsed({ name: on.tagName === "A" ? "" : (on.getAttribute("aria-label") ?? on.textContent ?? "").trim(), at: window.location.hash });
          }}
        >
          <div inert={isPoster} className={`h-full ${state.largeText ? "[zoom:1.15]" : ""}`}>
            <ServiceContext value={service}>{!state.signedIn ? <SignIn key={visit} code={shown?.code ?? code} setCode={setCode} /> : state.welcomed ? <Shell key={visit} tourPlace={scene === null ? undefined : SCENES[scene].place} /> : <Welcome key={visit} />}</ServiceContext>
          </div>
          <Pointer />
          {isPoster && <Poster onWatch={() => tour.current?.watch()} onLook={takeOver} />}
        </div>
        <Explainer state={state} scene={scene === null ? undefined : SCENES[scene]} isPoster={isPoster} used={used} onFillCode={() => setCode(SIGN_IN_CODE)} />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 pb-3 md:px-0">
          <Tour ref={tour} view={view} isOn={scene !== null} onScene={onScene} onFill={setCount} onEnd={takeOver} />
          <select aria-label="See it as" value={scene === null ? state.role : ""} onChange={(e) => see(e.target.value as Role)} className={`min-h-11 rounded-full border border-stone-400 bg-transparent px-3 text-sm font-semibold ${NOTE_FOCUS}`}>
            {scene !== null && <option value="" disabled>See it as…</option>}
            {(["resident", "newcomer", "admin"] as const).map((role) => <option key={role} value={role}>{VIEWS[role]}</option>)}
          </select>
          <div role="group" aria-label="Preview size" className="hidden shrink-0 gap-2 md:flex">
            {(["desktop", "mobile"] as const).map((f) => (
              <button key={f} type="button" aria-pressed={frame === f} onClick={() => setFrame(f)} className={`min-h-11 rounded-full border border-stone-400 px-4 text-sm font-semibold aria-pressed:border-stone-900 aria-pressed:bg-stone-900 aria-pressed:text-white ${NOTE_FOCUS}`}>{f === "desktop" ? "Desktop" : "Mobile"}</button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
