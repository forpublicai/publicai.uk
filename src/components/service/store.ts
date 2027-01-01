"use client";

import { ASKS, type Ask, type StoryMap } from "@/lib/town-data";
import { createContext, useContext, useSyncExternalStore } from "react";
import { urgentHelp } from "@/lib/urgent";
import { samples, NOTHING_FOUND, type Sample, type SampleSource } from "@/lib/samples";
import {
  FIRST_CHANGE, MEMORIES, PEOPLE, PUBLIC_PROJECTS, RELEASES, SETTINGS, TEAM,
  ROLES, type Change, type Person, type PublicProject, type Release, type Role, type Settings,
} from "@/lib/service-data";
import { CONNECTIONS, forPlace } from "@/lib/connection-data";
import { ASIDES } from "@/lib/people-data";
import { STORIES, type Step, type Story } from "@/lib/story-data";
import { ADMIN_INBOX, ADMIN_PROJECTS, RESIDENT_INBOX, RESIDENT_PROJECTS, type InboxItem, type Project } from "@/lib/project-data";

// The demo's whole state. It lives in this page's memory alone: nothing is sent or stored, and a
// reload starts again.

export interface Message {
  id: string;
  from: "person" | "service";
  text: string;
  sources?: SampleSource[];
  /** Questions to offer under it */
  offers?: string[];
  rating?: "up" | "down";
  /** The connection that would let it answer */
  connect?: string;
  /** What it can do about it, as a connection and an action */
  act?: { connection: string; action: string };
  /** In a story: when it came, what was sent with it, who it contacts, and what leads on */
  when?: string;
  attached?: string;
  steps?: Step[];
  map?: StoryMap;
  next?: string;
  beat?: number;
  lang?: string;
  english?: string;
}

export interface Chat {
  id: string;
  title: string;
  /** The public project it is with */
  publicProject?: string;
  /** The private project it belongs to */
  project?: string;
  pinned?: boolean;
  messages: Message[];
}

export interface Request {
  id: string;
  connection: string;
  title: string;
  detail: string;
}

/** What belongs to one person, and nobody else sees */
export interface Personal {
  /** Has told the service about themselves, or chosen not to */
  welcomed: boolean;
  connected: string[];
  /** What they have asked a connected service to do, newest first */
  requests: Request[];
  memories: string[];
  notices: { projects: boolean; replies: boolean; news: boolean };
  largeText: boolean;
  chats: Chat[];
  projects: Project[];
  inbox: InboxItem[];
  /** Questions asked while an answer was arriving, oldest first */
  queue: { id: string; chat: string; text: string }[];
  following: string[];
  /** The option they chose, by public project */
  votes: Partial<Record<string, number>>;
  /** What they asked for on the map, and what they backed of other people's */
  asked: string[];
  backed: string[];
}

export interface State extends Personal {
  role: Role;
  /** What belongs to each person. The one being shown is out of date here: theirs is in the state itself */
  others: Record<Role, Personal>;
  signedIn: boolean;
  codeSent: boolean;
  /** How they are signing in */
  way: "phone" | "email";
  people: Record<Role, Person>;
  /** What the last question got, if it was not one of the answers written for the demo */
  fallback: "none" | "urgent" | null;
  /** The answer that is arriving */
  arriving: string | null;
  publicProjects: PublicProject[];
  /** Private projects offered as public ones */
  offers: { project: Project; by: string; role: Role }[];
  /** Services an administrator has turned off for everyone */
  off: string[];
  /** Services people have asked for */
  wanted: string[];
  /** What people said to a public project */
  told: Partial<Record<string, string[]>>;
  paused: string[];
  /** What people have asked for on the map */
  asks: Ask[];
  settings: Settings;
  changes: Change[];
  releases: Release[];
  team: typeof TEAM;
}

/** What one beat of a story adds to its chat */
function beatMessages(story: Story, n: number): Message[] {
  const beat = story.beats[n];
  const before = story.beats[n - 1];
  const said = beat.says ?? before?.next ?? "";
  const id = `${story.id}-${n}`;
  return [
    { id: `${id}q`, from: "person", text: said, attached: beat.attached, lang: beat.lang, english: beat.english?.says ?? before?.english?.next, when: n === 0 ? beat.when : undefined },
    { id, from: "service", text: beat.answer, sources: beat.sources, map: beat.map, steps: beat.steps, next: beat.next, beat: n, lang: beat.lang, english: beat.english?.answer, when: n === 0 ? undefined : beat.when },
  ];
}

/** The stories the tour tells, and the chats it leaves for people to find */
export const ALL_STORIES = [...STORIES, ...Object.values(ASIDES).flat()];

/** A story as a chat, as far as one of its beats */
const storyChat = (id: string, beat: number): Chat => {
  const story = ALL_STORIES.find((s) => s.id === id)!;
  return { id, title: story.title, messages: story.beats.slice(0, beat + 1).flatMap((_, n) => beatMessages(story, n)) };
};

const answered = (sample: Sample): Chat => ({
  id: sample.id,
  title: sample.label,
  messages: sample.turns.flatMap((turn, i) => [
    { id: `${sample.id}-${i}q`, from: "person" as const, text: turn.question },
    { id: `${sample.id}-${i}a`, from: "service" as const, text: turn.answer, sources: turn.sources },
  ]),
});

/** What someone has asked besides, as it stood after the first answer */
const asides = (role: keyof typeof ASIDES) => ASIDES[role].map(({ id }) => storyChat(id, 0));

const NOBODY: Personal = {
  welcomed: false,
  connected: [],
  requests: [],
  memories: [],
  notices: { projects: true, replies: true, news: false },
  largeText: false,
  chats: [],
  projects: [],
  inbox: [],
  queue: [],
  following: [],
  votes: {},
  asked: [],
  backed: [],
};

const RESIDENT: Personal = {
  ...NOBODY,
  welcomed: true,
  connected: ["planning", "library", "surgery", "neighbours", "whats-on", "bbc-news", "govuk", "post"],
  memories: MEMORIES,
  chats: [
    ...["mum", "true", "corner"].map((id) => storyChat(id, 0)),
    ...asides("resident"),
    answered(samples.find((s) => s.id === "news-library")!),
    answered(samples.find((s) => s.id === "justice-debt")!),
    { ...answered(samples.find((s) => s.id === "planning-object")!), project: "mill-lane" },
    { ...answered(samples.find((s) => s.id === "justice-boiler")!), project: "boiler" },
  ],
  projects: RESIDENT_PROJECTS,
  inbox: RESIDENT_INBOX,
  following: ["riverside-park", "library", "service"],
};

const NEIGHBOUR: Personal = {
  ...NOBODY,
  welcomed: true,
  connected: ["library", "buses", "planning", "post"],
  memories: [
    "Reads Polish, and is learning English",
    "Cleans at the hospital, on nights",
    "Baked for eleven years in Toruń",
    "Wants to open a café on Station Road",
    "Sleeps until noon. Messages can wait",
    "Has a son, Antek, who is nine and good at chess",
  ],
  chats: [storyChat("letter", 0), ...asides("neighbour")],
  following: ["night-bus", "library"],
};

const ADMIN: Personal = {
  ...NOBODY,
  welcomed: true,
  connected: ["post", "govuk"],
  memories: [
    "Looks after the service for the town",
    "Worked at the library for nine years",
    "Runs the chess club on Wednesdays",
    "Wants bad news first",
    "Steps aside when a change is about the library",
  ],
  notices: { projects: true, replies: true, news: true },
  chats: [...asides("admin"), answered(samples.find((s) => s.id === "news-headlines")!)],
  projects: ADMIN_PROJECTS,
  inbox: ADMIN_INBOX,
  following: ["service", "night-bus"],
};

export const START: State = {
  ...NOBODY,
  role: "newcomer",
  others: { newcomer: NOBODY, resident: RESIDENT, neighbour: NEIGHBOUR, admin: ADMIN },
  signedIn: false,
  codeSent: false,
  way: "phone",
  publicProjects: PUBLIC_PROJECTS,
  offers: [],
  off: [],
  wanted: [],
  people: PEOPLE,
  fallback: null,
  arriving: null,
  told: {},
  paused: [],
  asks: ASKS,
  settings: SETTINGS,
  changes: [FIRST_CHANGE],
  releases: RELEASES,
  team: TEAM,
};

const own = ({ welcomed, connected, requests, memories, notices, largeText, chats, projects, inbox, queue, following, votes, asked, backed }: State): Personal =>
  ({ welcomed, connected, requests, memories, notices, largeText, chats, projects, inbox, queue, following, votes, asked, backed });

/** Everyone's things, for counting */
export const everyone = (s: State) => ROLES.map((role) => (role === s.role ? own(s) : s.others[role]));

/** Changes what belongs to one person, whoever is being shown */
export const withPerson = (s: State, role: Role, change: (p: Personal) => Partial<Personal>): Partial<State> =>
  role === s.role ? change(own(s)) : { others: { ...s.others, [role]: { ...s.others[role], ...change(s.others[role]) } } };

/** Shows the service as another person has it */
export function switchTo(role: Role, s: State): Partial<State> {
  if (role === s.role) return {};
  return { ...s.others[role], others: { ...s.others, [s.role]: own(s) }, role, codeSent: false, fallback: null, arriving: null };
}

/** Moves a story's chat on, as if its button were the person's reply */
export function nextBeat(s: State, chatId: string): Partial<State> {
  const story = ALL_STORIES.find(({ id }) => id === chatId);
  const n = (s.chats.find((c) => c.id === chatId)?.messages.findLast((m) => m.beat !== undefined)?.beat ?? 0) + 1;
  if (!story?.beats[n]) return {};
  const added = beatMessages(story, n);
  return {
    fallback: null,
    chats: s.chats.map((c) => (c.id === chatId ? { ...c, messages: [...c.messages, ...added] } : c)),
    arriving: added[1].id,
    ...(story.beats[n].opensProject && story.project && withStoryProject(s, story.project)),
  };
}

const withStoryProject = (s: State, project: PublicProject): Partial<State> => ({
  publicProjects: [project, ...s.publicProjects.filter((p) => p.id !== project.id)],
  following: [project.id, ...s.following.filter((id) => id !== project.id)],
});

/** The demo with someone in particular already signed in */
export const startAs = (role: Role): State => ({ ...START, ...switchTo(role, START), signedIn: role !== "newcomer" });

/** The resident part-way through the tour, with each story as far on as `beats` says, the newest first */
export function residentAt(beats: [id: string, beat: number][], settled = false): State {
  const s = startAs("resident");
  const at: State = {
    ...s,
    connected: ["bins", "surgery", "library", "whats-on", "neighbours", "post"],
    projects: settled ? s.projects : [],
    inbox: settled ? s.inbox : [],
    chats: [...beats.map(([id, n]) => storyChat(id, n)), ...(settled ? s.chats.filter((c) => !STORIES.some(({ id }) => id === c.id)) : [])],
    following: ["riverside-park", "library"],
  };
  const project = STORIES.find(({ id }) => id === "corner")!.project!;
  return beats.some(([id, n]) => id === "corner" && n > 0) ? { ...at, ...withStoryProject(at, project) } : at;
}

/** The resident before they have joined */
export const joining = (): State => START;

/** Halina, whose letter comes in a language they don't read, as far into it as `beat` */
export function halinaAt(beat: number): State {
  const s = startAs("neighbour");
  return { ...s, chats: s.chats.map((c) => (c.id === "letter" ? storyChat("letter", beat) : c)) };
}

/** Publishes a change as a new release */
export const release = (s: State, title: string, settings: Settings, changeId?: number): Partial<State> => ({
  settings,
  changes: s.changes.filter((c) => c.id !== changeId),
  releases: [{ number: s.releases[0].number + 1, title, by: s.people[s.role].name, when: "Just now", settings }, ...s.releases],
});

/** What the tour is showing in the window, which the person hasn't done themselves */
export interface Shown {
  /** In the box for a question */
  typed?: string;
  /** How many seconds an answer takes to be written */
  writing?: number;
  /** In the box for a phone number */
  phone?: string;
  /** Where the first visit has got to */
  welcome?: { step: number; household: string[]; chosen: string[] };
}

export interface Service {
  shown?: Shown;
  state: State;
  update: (change: (state: State) => Partial<State>) => void;
}

export const ServiceContext = createContext<Service | null>(null);

export function useService() {
  const service = useContext(ServiceContext);
  if (!service) throw new Error("useService needs a ServiceContext around it");
  return service;
}

let lastId = 0;
export const newId = () => `m${++lastId}`;

const COMMON = new Set("what when where which with that this have from about does will they them your there would could should tell more please need want into been".split(" "));
const words = (text: string) =>
  new Set((text.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? []).filter((w) => !COMMON.has(w)));

/** The turn that answers a question: the one it repeats, or the one that shares enough words */
function findTurn(question: string) {
  const asked = words(question);
  let best = { score: 0, sample: samples[0], turn: 0 };
  for (const sample of samples) {
    for (const [turn, { question: known }] of sample.turns.entries()) {
      if (known === question) return { sample, turn };
      const text = words(turn === 0 ? `${known} ${sample.label}` : known);
      const score = [...asked].filter((w) => w !== "samplebury" && text.has(w)).length;
      if (score > best.score) best = { score, sample, turn };
    }
  }
  return best.score >= 2 ? best : null;
}

/** What people can ask to begin with, one for each guide that is on */
export const starters = ({ guides }: Settings) =>
  ["justice-boiler", "planning-notice", "news-headlines", "justice-hearing", "planning-loft", "news-bridge"]
    .map((id) => samples.find((s) => s.id === id)!)
    .filter(({ mode }) => guides.find((g) => g.id === mode)?.on);

/** An answer from a connected service, or an offer to connect the one that could give it */
function fromConnection(question: string, s: State): Message | null {
  if (samples.some(({ turns }) => turns.some((t) => t.question === question))) return null;
  for (const c of CONNECTIONS) {
    const match = !s.off.includes(c.id) && c.answers.find(({ ask }) => ask.test(question));
    if (!match) continue;
    const id = newId();
    if (!s.connected.includes(c.id)) {
      return { id, from: "service", text: `**${c.name}** can help with that. It would see: ${c.sees.join(", ").toLowerCase()}.\n\nConnect it and I'll carry on.`, connect: c.id };
    }
    return {
      id,
      from: "service",
      text: forPlace(match.answer, s.people[s.role].area),
      sources: [{ title: c.name, by: c.by }],
      act: match.action ? { connection: c.id, action: match.action } : undefined,
    };
  }
  return null;
}

export function reply(question: string, s: State): Message {
  const help = urgentHelp(question);
  if (help) return { id: newId(), from: "service", text: help };
  const { settings } = s;
  const connected = fromConnection(question, s);
  if (connected) return connected;
  const found = findTurn(question);
  const guide = found && settings.guides.find((g) => g.id === found.sample.mode);
  const id = newId();
  if (!found || !guide?.on) {
    return {
      id,
      from: "service",
      text: NOTHING_FOUND,
      offers: starters(settings).slice(0, 3).map((s) => s.turns[0].question),
    };
  }
  const { answer, sources } = found.sample.turns[found.turn];
  const next = found.sample.turns[found.turn + 1];
  return { id, from: "service", text: answer, sources, offers: next && [next.question] };
}

/** Changes one private project */
export const withProject = (s: State, id: string, change: (p: Project) => Partial<Project>): Partial<State> => ({
  projects: s.projects.map((p) => (p.id === id ? { ...p, ...change(p) } : p)),
});

/** What needs the person, leaving out what they muted */
export const unread = (s: State) =>
  s.inbox.filter((i) => i.unread && !s.projects.find((p) => p.id === i.project)?.muted).length;

export function publicReply({ question, rule }: PublicProject): Message {
  return {
    id: newId(),
    from: "service",
    text: `Thanks. I've added that to what people have said, and you can see it on the project's page.\n\n${question ? `It gets read with everything else before **${question.closes}**, when the open question is settled. ` : ""}${rule}`,
  };
}

const onHash = (changed: () => void) => {
  window.addEventListener("hashchange", changed);
  return () => window.removeEventListener("hashchange", changed);
};

/** Where the person is, such as `["public", "library"]`. It is in the address so that Back works. */
export function usePlace() {
  const hash = useSyncExternalStore(onHash, () => window.location.hash, () => "");
  return hash.startsWith("#/") ? hash.slice(2).split("/") : [];
}

export const go = (place: string) => {
  window.location.hash = `/${place}`;
};
