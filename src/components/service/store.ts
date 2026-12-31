"use client";

import { createContext, useContext, useSyncExternalStore } from "react";
import { urgentHelp } from "@/lib/urgent";
import { samples, NOTHING_FOUND, type Sample, type SampleSource } from "@/lib/samples";
import {
  FIRST_CHANGE, MEMORIES, PEOPLE, PUBLIC_PROJECTS, RELEASES, SETTINGS, TEAM,
  ROLES, type Change, type Person, type PublicProject, type Release, type Role, type Settings,
} from "@/lib/service-data";
import { CONNECTIONS, forPlace } from "@/lib/connection-data";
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
}

export interface State extends Personal {
  /** The story being shown, if it is one, and how far it has got */
  story: { id: string; beat: number } | null;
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
  settings: Settings;
  changes: Change[];
  releases: Release[];
  team: typeof TEAM;
}

const answered = (sample: Sample): Chat => ({
  id: sample.id,
  title: sample.label,
  messages: sample.turns.flatMap((turn, i) => [
    { id: `${sample.id}-${i}q`, from: "person" as const, text: turn.question },
    { id: `${sample.id}-${i}a`, from: "service" as const, text: turn.answer, sources: turn.sources },
  ]),
});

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
};

const RESIDENT: Personal = {
  ...NOBODY,
  welcomed: true,
  connected: ["planning", "library", "bbc-news", "govuk", "post"],
  memories: MEMORIES,
  chats: [
    answered(samples.find((s) => s.id === "news-library")!),
    answered(samples.find((s) => s.id === "justice-debt")!),
    { ...answered(samples.find((s) => s.id === "planning-object")!), project: "mill-lane" },
    { ...answered(samples.find((s) => s.id === "justice-boiler")!), project: "boiler" },
  ],
  projects: RESIDENT_PROJECTS,
  inbox: RESIDENT_INBOX,
  following: ["riverside-park", "library", "service"],
};

const ADMIN: Personal = {
  ...NOBODY,
  welcomed: true,
  connected: ["post", "govuk"],
  memories: ["Looks after the service for the town"],
  notices: { projects: true, replies: true, news: true },
  chats: [answered(samples.find((s) => s.id === "news-headlines")!)],
  projects: ADMIN_PROJECTS,
  inbox: ADMIN_INBOX,
  following: ["service", "night-bus"],
};

export const START: State = {
  ...NOBODY,
  story: null,
  role: "newcomer",
  others: { newcomer: NOBODY, resident: RESIDENT, admin: ADMIN },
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
  settings: SETTINGS,
  changes: [FIRST_CHANGE],
  releases: RELEASES,
  team: TEAM,
};

const own = ({ welcomed, connected, requests, memories, notices, largeText, chats, projects, inbox, queue, following, votes }: State): Personal =>
  ({ welcomed, connected, requests, memories, notices, largeText, chats, projects, inbox, queue, following, votes });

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

/** What one beat of a story adds to its chat */
function beatMessages(story: Story, n: number): Message[] {
  const beat = story.beats[n];
  const before = story.beats[n - 1];
  const said = beat.says ?? before?.next ?? "";
  const id = `${story.id}-${n}`;
  return [
    { id: `${id}q`, from: "person", text: said, attached: beat.attached, lang: beat.lang, english: beat.english?.says ?? before?.english?.next, when: n === 0 ? beat.when : undefined },
    { id, from: "service", text: beat.answer, sources: beat.sources, steps: beat.steps, next: beat.next, beat: n, lang: beat.lang, english: beat.english?.answer, when: n === 0 ? undefined : beat.when },
  ];
}

/** The service as the person in a story has it, at the story's start */
export function openStory(id: string): State {
  const story = STORIES.find((s) => s.id === id)!;
  return {
    ...START,
    ...NOBODY,
    story: { id, beat: 0 },
    role: "resident",
    others: { ...START.others, newcomer: NOBODY },
    people: { ...PEOPLE, resident: story.person },
    signedIn: true,
    welcomed: true,
    connected: story.connected,
    memories: story.memories,
    chats: [{ id, title: story.title, messages: beatMessages(story, 0) }],
    following: ["riverside-park", "library"],
  };
}

/** Moves the story on, as if its button were the person's reply */
export function nextBeat(s: State): Partial<State> {
  const story = STORIES.find(({ id }) => id === s.story?.id);
  const n = (s.story?.beat ?? 0) + 1;
  if (!story?.beats[n]) return {};
  const added = beatMessages(story, n);
  return {
    story: { id: story.id, beat: n },
    fallback: null,
    chats: s.chats.map((c) => (c.id === story.id ? { ...c, messages: [...c.messages, ...added] } : c)),
    arriving: added[1].id,
    ...(story.beats[n].opensProject && story.project && { publicProjects: [story.project, ...s.publicProjects], following: [story.project.id, ...s.following] }),
  };
}

export interface Service {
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
