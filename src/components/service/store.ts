"use client";

import { createContext, useContext, useSyncExternalStore } from "react";
import { samples, NOTHING_FOUND, type Sample, type SampleSource } from "@/lib/samples";
import {
  FIRST_CHANGE, MEMORIES, PEOPLE, PUBLIC_PROJECTS, RELEASES, SETTINGS, TEAM,
  type Change, type Person, type PublicProject, type Release, type Role, type Settings,
} from "@/lib/service-data";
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

/** What belongs to one person, and the other never sees */
interface Personal {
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
  role: Role;
  /** What belongs to the person who isn't being shown */
  other: Personal;
  signedIn: boolean;
  codeSent: boolean;
  /** How they are signing in */
  way: "phone" | "email";
  people: Record<Role, Person>;
  /** The answer that is arriving */
  arriving: string | null;
  publicProjects: PublicProject[];
  /** Private projects offered as public ones */
  offers: { project: Project; by: string }[];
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

export const START: State = {
  role: "resident",
  other: {
    memories: ["Looks after the service for the town"],
    notices: { projects: true, replies: true, news: true },
    largeText: false,
    chats: [answered(samples.find((s) => s.id === "news-headlines")!)],
    projects: ADMIN_PROJECTS,
    inbox: ADMIN_INBOX,
    queue: [],
    following: ["service", "night-bus"],
    votes: {},
  },
  signedIn: false,
  codeSent: false,
  way: "phone",
  publicProjects: PUBLIC_PROJECTS,
  offers: [],
  people: PEOPLE,
  memories: MEMORIES,
  notices: { projects: true, replies: true, news: false },
  largeText: false,
  chats: [
    { ...answered(samples.find((s) => s.id === "news-library")!) },
    { ...answered(samples.find((s) => s.id === "justice-debt")!) },
    { ...answered(samples.find((s) => s.id === "planning-object")!), project: "mill-lane" },
    { ...answered(samples.find((s) => s.id === "justice-boiler")!), project: "boiler" },
  ],
  projects: RESIDENT_PROJECTS,
  inbox: RESIDENT_INBOX,
  queue: [],
  arriving: null,
  following: ["riverside-park", "library", "service"],
  votes: {},
  told: {},
  paused: [],
  settings: SETTINGS,
  changes: [FIRST_CHANGE],
  releases: RELEASES,
  team: TEAM,
};

/** Shows the service as the other person has it */
export function switchTo(role: Role, s: State): Partial<State> {
  if (role === s.role) return {};
  const { memories, notices, largeText, chats, projects, inbox, queue, following, votes } = s;
  return { ...s.other, other: { memories, notices, largeText, chats, projects, inbox, queue, following, votes }, role, codeSent: false, arriving: null };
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

export function reply(question: string, settings: Settings): Message {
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
