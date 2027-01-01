"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { PEOPLE, SIGN_IN_CODE, type Role } from "@/lib/service-data";
import { CONNECTIONS } from "@/lib/connection-data";
import { PROJECT_ICONS, type ProjectIcon } from "@/lib/project-data";
import { packedInAddress } from "@/lib/share-link";
import { Admin } from "./Admin";
import { ChatView, Home } from "./ChatView";
import { Inbox, Search } from "./Finding";
import { Profile } from "./Profile";
import { NewProject, ProjectPage } from "./Projects";
import { PublicProjectList, PublicProjectPage } from "./PublicProjects";
import { ServicePage, Services } from "./Services";
import { Meet } from "./Meet";
import { SignIn } from "./SignIn";
import { Welcome } from "./Welcome";
import { isExplained, reasonFor } from "./reasons";
import { go, ServiceContext, startAs, switchTo, unread, usePlace, useService, type State } from "./store";
import { Pointer, Tour, type TourHandle } from "./Tour";
import { CHAPTERS, filled, OPENING, SCENES, shownIn, type Chapter, type Scene } from "./tour-data";
import { MapPage } from "./MapPage";
import { Face, FOCUS, Logo } from "./ui";

const NOTE_FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stone-900";

/** Who the service can be seen as, where the tour gets to them, and where looking around as them begins */
const VIEWS: { role: Role; label: string; chapter: Chapter; place: string; intro: string }[] = [
  { role: "resident", label: "Helen, a resident", chapter: "joining", place: "home", intro: "Helen works at the vet's until six. Her daughter is seven, and her mum lives on her own." },
  { role: "neighbour", label: "Halina, a mum", chapter: "letter", place: "chat/letter", intro: "Halina cleans at the hospital at night and wants to open a café. Her nine-year-old usually translates for her, and this letter is about him. Press the red button to carry on." },
  { role: "admin", label: "Priya, who runs it", chapter: "admin", place: "admin", intro: "Priya used to work at the library. Now she looks after this for the town: she approves what changes, and can't read anyone's chats." },
];

const never = () => () => {};
const useSharedLink = () => useSyncExternalStore(never, () => packedInAddress(window.location) !== null, () => false);
const NO_SHARED_CHAT = "Your link holds a shared conversation, which can't be opened in this demo.";

interface Used {
  name: string;
  at: string;
  /** Someone just chosen, who is introduced first */
  intro?: string;
}

/** The space under the window: what is being said, or why the thing just used works the way it does. It is no part of the service. */
function Explainer({ state, playing: scene, isAsked: isWhy, used, isHidden }: { state: State; playing?: Scene; isAsked: boolean; used: Used; isHidden: boolean }) {
  const place = usePlace();
  const pressed = used.at.replace(/^#\//, "") === place.join("/") ? used.name : "";
  const person = VIEWS.find((v) => v.intro === used.intro && v.place === (place.join("/") || "home"));
  const isCode = !scene && state.codeSent && !state.signedIn;
  // It belongs to the chat it was said in, which is the newest, and gives way to what is pressed there
  const isAsked = place[0] === "chat" && place[1] === state.chats[0]?.id;
  const fallback = isAsked && (state.fallback === "urgent" || !isExplained(pressed)) ? state.fallback : null;
  const title = scene ? CHAPTERS[scene.chapter] : fallback || isCode ? "About this demo" : person ? `Meet ${person.label.split(",")[0]}` : "Why it works like this";
  // On a phone the service needs the room, so why something works as it does is said when it is asked for
  const isNeeded = Boolean(fallback || isCode || person);
  const room = scene ? "max-md:min-h-24" : isNeeded || isWhy ? "" : "max-md:hidden";
  return (
    <aside aria-label="About this demo" data-needed={(!scene && isNeeded) || undefined} className={`px-4 pt-2 md:min-h-22 md:px-0 md:pt-3 ${room} ${isHidden ? "invisible" : ""}`}>
      <h2 className={`${scene ? "max-md:sr-only" : ""} text-xs font-semibold uppercase tracking-[0.2em] text-stone-600`}>{title}</h2>
      <p role={scene ? undefined : "status"} className="mt-1 text-[0.9375rem] leading-snug text-stone-800 md:text-base">
        {scene ? (
          scene.voice ? <><strong>{scene.voice}:</strong> &ldquo;{scene.says}&rdquo;</> : scene.says
        ) : fallback === "urgent" ? (
          <strong>This demo can&apos;t get you help, and nobody has seen what you typed. The phone numbers are real. Please use them.</strong>
        ) : fallback === "none" ? (
          <>This demo has no answer written for that question, and it didn&apos;t search for one.</>
        ) : isCode ? (
          <>No {state.way === "phone" ? "text" : "email"} was sent. The code is <strong>{SIGN_IN_CODE}</strong>. Press it in the box to fill it in.</>
        ) : person ? (
          <span className="flex items-start gap-3"><Face name={person.label} photo={PEOPLE[person.role].photo} size="small" /><span>{person.intro}{person.role === "resident" && <> Click anything<span className="max-md:hidden">, and this space says why it works the way it does.</span><span className="md:hidden">, and press &ldquo;Why?&rdquo; to see why it works the way it does.</span></>}</span></span>
        ) : (
          reasonFor(state, place, pressed)
        )}
      </p>
    </aside>
  );
}

/** What this is, before anything else. Under it the tour plays without sound until someone chooses. On a phone the demo then covers it. */
function Opening({ isCovered, onWatch, onLook }: { isCovered: boolean; onWatch: () => void; onLook: () => void }) {
  const hasSharedLink = useSharedLink();
  return (
    <div className={`flex flex-col items-center gap-3 px-6 pb-7 pt-6 text-center md:pb-5 md:pt-2 md:[@media(height<47rem)]:gap-2 md:[@media(height<47rem)]:pb-3 ${isCovered ? "max-md:hidden" : ""}`}>
      {hasSharedLink && <p role="status" className="text-[0.9375rem] leading-snug text-stone-800">{NO_SHARED_CHAT}</p>}
      <h2 className="font-serif text-[1.75rem] font-semibold leading-tight text-balance text-stone-900 md:text-[2.5rem]">What if the UK had its own public AI?</h2>
      <p className="max-w-xs text-base leading-snug text-balance text-stone-800 md:max-w-none md:text-lg md:[@media(height<47rem)]:hidden">Helen&apos;s mum comes home from hospital tomorrow. See how it helps, in four minutes, with sound.</p>
      <div className="flex flex-col items-center gap-3 md:flex-row md:gap-4">
        <button type="button" onClick={onWatch} className={`inline-flex min-h-12 items-center gap-2 rounded-full bg-[#c93418] px-6 font-semibold text-white hover:bg-[#b02c13] focus-visible:ring-offset-2 ${NOTE_FOCUS}`}>
          <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>Watch the demo
        </button>
        <button type="button" onClick={onLook} className={`min-h-11 rounded-full px-3 font-semibold text-stone-900 underline underline-offset-4 max-md:-my-1 ${NOTE_FOCUS}`}>Look around yourself</button>
      </div>
    </div>
  );
}

const ITEM = `flex items-center rounded-lg px-2 py-1.5 hover:bg-stone-200/60 aria-[current]:bg-stone-200 ${FOCUS}`;
const ICON = `relative flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-stone-200/60 ${FOCUS}`;
const DOT = "size-2 shrink-0 rounded-full bg-[var(--accent)]";

function Icon({ d }: { d: string }) {
  return <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>;
}
const BELL = "M6 10a6 6 0 0 1 12 0c0 5 2 6 2 6H4s2-1 2-6M10 20h4";
const PENCIL = "M12 20h8M4 20l1-4L16 5l3 3L8 19z";
const PLUS = "M12 5v14M5 12h14";
const PIN = "M12 21c4-4.5 7-8 7-11.5a7 7 0 1 0-14 0C5 13 8 16.5 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z";
const GLASS = "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4";
const BACK = "M15 5l-7 7 7 7";

/** One project or chat, in a line. A project has a picture of what it's about: drawn in grey for a private one, and on the map's red for a public one */
function Row({ href, name, icon, isPublic = false, isHere, isWaiting = false }: { href: string; name: string; icon?: ProjectIcon; isPublic?: boolean; isHere: boolean; isWaiting?: boolean }) {
  return (
    <li>
      <a href={href} aria-current={isHere ? "page" : undefined} className={`${ITEM} min-h-11 gap-2.5 pointer-fine:@3xl:min-h-8 pointer-fine:@3xl:py-1`}>
        {icon && (
          <span aria-hidden className={`flex size-6 shrink-0 items-center justify-center ${isPublic ? "rounded-full bg-[var(--accent)] text-white" : "text-stone-600"}`}>
            <svg viewBox="0 0 24 24" className={isPublic ? "size-3.5" : "size-5"} fill="none" stroke="currentColor" strokeWidth={isPublic ? 2.2 : 1.8} strokeLinecap="round" strokeLinejoin="round"><path d={PROJECT_ICONS[icon]} /></svg>
          </span>
        )}
        <span className="min-w-0 flex-1 truncate">{name}</span>
        {isWaiting && <span className={DOT}><span className="sr-only">Needs you</span></span>}
      </a>
    </li>
  );
}

function Group({ title, note, children }: { title: string; note?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section aria-label={title}>
      <div className="flex min-h-11 items-center justify-between pl-2 text-sm text-stone-600 pointer-fine:@3xl:h-9 pointer-fine:@3xl:min-h-0"><h2>{title}</h2>{note}</div>
      <ul>{children}</ul>
    </section>
  );
}

const pinnedFirst = <T extends { pinned?: boolean }>(all: T[]) => [...all].sort((a, b) => Number(b.pinned ?? false) - Number(a.pinned ?? false));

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
      <div className="flex gap-2 px-3">
        <button type="button" onClick={onSearch} className={`flex min-h-11 flex-1 items-center gap-2 rounded-lg bg-stone-200/70 px-3 text-left text-stone-600 ${FOCUS}`}><Icon d={GLASS} />Search</button>
        <a href="#/map" aria-current={view === "map" ? "page" : undefined} className={`flex min-h-11 flex-1 items-center gap-2 rounded-lg bg-stone-200/70 px-3 text-stone-600 aria-[current]:bg-stone-800 aria-[current]:text-white ${FOCUS}`}><Icon d={PIN} />Map</a>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 py-1">
        <Group title="Projects" note={<a href="#/new" aria-label="New project" className={ICON}><Icon d={PLUS} /></a>}>
          {pinnedFirst(state.projects).map((p) => <Row key={p.id} href={`#/project/${p.id}`} name={p.name} icon={p.icon} isHere={view === "project" && id === p.id} isWaiting={!p.muted && p.tasks.some((t) => t.ask)} />)}
          {state.projects.length === 0 && <li className="px-2 pb-2 text-sm text-stone-600">Only you can see what you start here.</li>}
        </Group>
        <Group title="Public projects" note={<a href="#/public" aria-label="See all public projects" className={NOTE}>See all</a>}>
          {state.publicProjects.filter((p) => state.following.includes(p.id)).map((p) => <Row key={p.id} href={`#/public/${p.id}`} name={p.name} icon={p.icon} isPublic isHere={view === "public" && id === p.id} />)}
        </Group>
        {state.chats.some((c) => !c.project) && (
          <Group title="Recents">
            {pinnedFirst(state.chats.filter((c) => !c.project)).map((c) => <Row key={c.id} href={`#/chat/${c.id}`} name={c.title} isHere={view === "chat" && id === c.id} />)}
          </Group>
        )}
      </div>
      <div className="flex items-center gap-1 border-t border-stone-200 px-2 py-1">
        <a href="#/profile" aria-label={`${person.name}, your profile`} aria-current={view === "profile" ? "page" : undefined} className={`${ITEM} mr-auto min-h-12 min-w-0 gap-3`}><Face name={person.name} photo={person.photo} size="small" /><span className="truncate font-semibold">{person.name}</span></a>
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
  if (view === "map") return <MapPage />;
  if (view === "inbox") return <Inbox />;
  if (view === "profile") return <Profile key={state.role} />;
  if (view === "admin" && state.role === "admin") return <Admin tab={id ?? ""} />;
  return <Home />;
}

function Shell({ tourPlace }: { tourPlace?: string }) {
  const { state } = useService();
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
        {/* A chat has its name beside this, and the home page the service's own */}
        <div className={`${isList ? "@max-3xl:hidden" : ""} ${state.chats.some((c) => at === `chat/${c.id}`) ? "@max-3xl:absolute @max-3xl:left-1 @max-3xl:top-1 @max-3xl:z-10" : "flex items-center px-1 pt-1"} shrink-0 @3xl:hidden`}>
          <button type="button" aria-label="Back to the list" onClick={() => setListAt(at)} className={ICON}><Icon d={BACK} /></button>
          {(place[0] || "home") === "home" && <Logo name={state.settings.name} />}
        </div>
        <div ref={main} role="region" aria-label="Content" className={`${isList ? "@max-3xl:hidden" : ""} min-h-0 min-w-0 flex-1 overflow-y-auto bg-white`}><View place={place} /></div>
      </div>
      {isSearching && <Search onClose={() => setSearching(false)} />}
    </div>
  );
}

// Each leaves room for the opening above it, so that the whole demo is in sight on most screens. A short one has a shorter window, and the opening says less
const FRAMES = {
  desktop: "md:h-[clamp(28rem,calc(100dvh-26rem),46rem)] md:[@media(height<47rem)]:h-[23.75rem] md:rounded-xl md:border md:border-stone-300 md:shadow-2xl md:shadow-stone-900/15",
  // What goes under the window is beside this one, which leaves it the height of a phone
  mobile: "md:h-[clamp(34rem,calc(100dvh-17rem),50rem)] md:w-[24.375rem] md:rounded-[2.25rem] md:border-8 md:border-stone-900 md:shadow-2xl md:shadow-stone-900/20",
};

const PHONE = "(width < 48rem)";
const isPhone = () => window.matchMedia(PHONE).matches;
const isStill = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const WATCH = /^#watch(?:-(\w+))?$/;

export function ServiceDemo() {
  const [state, setState] = useState(() => SCENES[0].state());
  const [code, setCode] = useState("");
  const [frame, setFrame] = useState<keyof typeof FRAMES>("desktop");
  const [isPoster, setPoster] = useState(true);
  // The scene in the window, until someone takes over
  const [scene, setScene] = useState<number | null>(0);
  const [count, setCount] = useState(() => filled(SCENES[0], OPENING));
  // Changes when what is in the window is someone else's, or another visit
  const [visit, setVisit] = useState("scene 0");
  // What was used last, and where that left the window. Somewhere else, it no longer needs explaining
  const [used, setUsed] = useState<Used>({ name: "", at: "" });
  const tour = useRef<TourHandle>(null);
  const section = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const view = useRef<HTMLDivElement>(null);
  const isAsked = useRef(false);
  const [isWhy, setWhy] = useState(false);

  const update = useCallback((change: (s: State) => Partial<State>) => setState((s) => ({ ...s, ...change(s) })), []);
  const shown = useMemo(() => (scene === null ? undefined : shownIn(SCENES[scene], count)), [scene, count]);
  const service = useMemo(() => ({ state, update, shown }), [state, update, shown]);

  const onScene = useCallback((i: number, isLive: boolean, isQuiet: boolean) => {
    const next = SCENES[i];
    const s = next.state();
    const answer = next.place.startsWith("chat/") ? s.chats.find((c) => `chat/${c.id}` === next.place)?.messages.at(-1) : undefined;
    setState(isLive && answer ? { ...s, arriving: answer.id } : s);
    setScene(i);
    if (!isQuiet) setPoster(false);
    setVisit(s.signedIn && s.welcomed ? next.chapter : `scene ${i}`);
  }, []);

  /** Moves the page only as far as it takes to see the window and what is under it. On a phone they cover the page, which stays where it was */
  const reveal = useCallback(() => {
    // On a screen too short for both, the window comes first
    const isTall = (stage.current?.offsetHeight ?? 0) > window.innerHeight;
    if (!isPhone()) stage.current?.scrollIntoView({ block: isTall ? "start" : "nearest", behavior: isStill() ? "auto" : "smooth" });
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
      isAsked.current = true;
      // So that the same link works a second time
      window.location.replace("#/home");
      reveal();
      tour.current?.watch(asked[1]);
    };
    watch();
    if (!isAsked.current && !isStill()) tour.current?.preview();
    window.addEventListener("hashchange", watch);
    return () => window.removeEventListener("hashchange", watch);
  }, [reveal]);

  // While it has a phone's whole screen, nothing behind it scrolls or takes the focus
  useEffect(() => {
    if (isPoster) return;
    const phone = window.matchMedia(PHONE);
    const place = section.current!.parentElement!;
    const others = [...place.parentElement!.children].filter((e): e is HTMLElement => e instanceof HTMLElement && e !== place);
    const opener = document.activeElement;
    // Where the page was, to go back to
    let at: number | null = null;
    const cover = (isCovered: boolean) => {
      if (isCovered) at ??= window.scrollY;
      document.documentElement.style.overflow = isCovered ? "hidden" : "";
      for (const e of others) e.inert = isCovered;
    };
    const fit = () => {
      cover(phone.matches);
      // Turned on its side, a phone can be wide enough for the demo to go back to its place in the page
      if (!phone.matches && at !== null) stage.current?.scrollIntoView({ block: "start" });
    };
    fit();
    phone.addEventListener("change", fit);
    return () => {
      phone.removeEventListener("change", fit);
      cover(false);
      if (phone.matches && at !== null) window.scrollTo(0, at);
      // To the link that opened it, or else to the opening's own button
      const last = opener instanceof HTMLAnchorElement && opener.isConnected ? opener : place.querySelector("button");
      last?.focus({ preventScroll: true });
    };
  }, [isPoster]);

  /** Back to the page, as it was before anyone chose */
  const close = () => {
    tour.current?.stop();
    setWhy(false);
    setUsed({ name: "", at: "" });
    tour.current?.rest();
    setPoster(true);
    if (!isStill()) tour.current?.preview();
  };

  const see = (role: Role) => {
    const { chapter, place, intro } = VIEWS.find((v) => v.role === role)!;
    if (isPoster) return tour.current?.watch(chapter);
    if (scene !== null) return tour.current?.goTo(chapter);
    setCode("");
    setVisit(role);
    setUsed({ name: "", at: "", intro });
    // What people changed stays changed from one of them to the next
    setState((s) => (s.signedIn ? { ...s, ...switchTo(role, s) } : startAs(role)));
    tour.current?.mark(chapter);
    go(place);
  };

  const watch = () => {
    tour.current?.watch();
    reveal();
  };

  const lookAround = () => {
    reveal();
    // Already doing so, and what they have changed stays
    if (scene === null) return;
    tour.current?.stop();
    tour.current?.mark("joining");
    setPoster(false);
    setScene(null);
    setCode("");
    setVisit("resident");
    setState(startAs("resident"));
    setUsed({ name: "", at: "", intro: VIEWS[0].intro });
  };

  return (
    // On a phone it has the whole screen once someone has chosen. Its place in the page keeps its height, so that nothing behind it moves
    <div className="max-md:h-[47rem]">
    <section ref={section} aria-label="Demo" className={`border-b border-stone-300 bg-stone-200 md:px-6 md:pt-4 ${isPoster ? "max-md:h-full max-md:overflow-hidden" : "max-md:fixed max-md:inset-0 max-md:z-50 max-md:flex max-md:flex-col max-md:border-0"}`}>
      <Opening isCovered={!isPoster} onWatch={watch} onLook={lookAround} />
      <div ref={stage} className={`mx-auto w-full max-w-5xl ${isPoster ? "" : "max-md:flex max-md:min-h-0 max-md:flex-1 max-md:flex-col"} ${frame === "mobile" ? "md:flex md:items-center md:justify-center md:gap-10 md:pb-4" : ""}`}>
        <div className={`relative ${isPoster ? "" : "max-md:min-h-0 max-md:flex-1"} ${frame === "mobile" ? "md:shrink-0" : ""}`} onClick={() => isPoster && watch()}>
          <div
            ref={view}
            data-service
            style={{ "--accent": state.settings.accent } as React.CSSProperties}
            className={`@container relative overflow-hidden bg-white text-stone-900 ${isPoster ? "max-md:mx-auto max-md:h-[26rem] max-md:w-[min(21rem,100%-3rem)] max-md:rounded-t-[2.25rem] max-md:border-8 max-md:border-b-0 max-md:border-stone-900" : "max-md:h-full"} ${FRAMES[frame]}`}
            onPointerDownCapture={() => scene !== null && !isPoster && takeOver()}
            onWheelCapture={() => scene !== null && !isPoster && takeOver()}
            onKeyDownCapture={() => scene !== null && !isPoster && takeOver()}
            onClick={(e) => {
              const on = (e.target as Element).closest("button, a, label, [role=switch]");
              // A link leads somewhere, and that is what to explain
              if (on) setUsed({ name: on.tagName === "A" ? "" : (on.getAttribute("aria-label") ?? on.textContent ?? "").trim(), at: window.location.hash });
            }}
          >
            <div inert={isPoster} className={`h-full ${state.largeText ? "[zoom:1.15]" : ""}`}>
              <ServiceContext value={service}>{shown?.meet !== undefined ? <Meet key={visit} step={shown.meet} /> : !state.signedIn ? <SignIn key={visit} code={shown?.code ?? code} setCode={setCode} /> : state.welcomed ? <Shell key={visit} tourPlace={scene === null ? undefined : SCENES[scene].place} /> : <Welcome key={visit} />}</ServiceContext>
            </div>
            <Pointer />
          </div>
        </div>
        <div className={`${isPoster ? "max-md:hidden" : "max-md:shrink-0 max-md:border-t max-md:border-stone-300"} ${frame === "mobile" ? "md:min-w-0 md:max-w-sm md:flex-1 md:space-y-4" : ""}`}>
          <Explainer state={state} playing={scene === null ? undefined : SCENES[scene]} isAsked={isWhy} used={used} isHidden={isPoster && scene === 0 && count >= filled(SCENES[0], OPENING)} />
          <div className="flex items-center gap-x-2 gap-y-1 px-2 py-1 md:flex-wrap md:gap-x-4 md:px-0 md:pb-3 md:pt-0">
            <Tour ref={tour} view={view} isOn={scene !== null} onScene={onScene} onFill={setCount} onEnd={takeOver} />
            <select aria-label="See it as" value={state.role === "newcomer" ? "resident" : state.role} onChange={(e) => see(e.target.value as Role)} className={`min-h-11 min-w-0 rounded-full border border-stone-400 bg-transparent px-3 text-sm font-semibold ${scene === null ? "" : "max-md:hidden"} ${NOTE_FOCUS}`}>
              {VIEWS.map(({ role, label }) => <option key={role} value={role}>{label}</option>)}
            </select>
            <div role="group" aria-label="Preview size" className="hidden shrink-0 gap-2 md:flex">
              {(["desktop", "mobile"] as const).map((f) => (
                <button key={f} type="button" aria-pressed={frame === f} onClick={() => setFrame(f)} className={`min-h-11 rounded-full border border-stone-400 px-4 text-sm font-semibold aria-pressed:border-stone-900 aria-pressed:bg-stone-900 aria-pressed:text-white ${NOTE_FOCUS}`}>{f === "desktop" ? "Desktop" : "Mobile"}</button>
              ))}
            </div>
            <div className="ml-auto flex shrink-0 items-center md:hidden">
              {/* Something that has to be said is there already */}
              {scene === null && <button type="button" aria-expanded={isWhy} onClick={() => setWhy(!isWhy)} className={`min-h-11 rounded-full px-3 text-sm font-semibold underline underline-offset-4 aria-expanded:bg-stone-300 [[data-needed]+div_&]:hidden ${NOTE_FOCUS}`}>Why?</button>}
              <button type="button" aria-label="Close the demo" onClick={close} className={`flex size-11 items-center justify-center rounded-full hover:bg-stone-300/60 ${NOTE_FOCUS}`}><Icon d="M6 6l12 12M18 6L6 18" /></button>
            </div>
          </div>
        </div>
      </div>
    </section>
    </div>
  );
}
