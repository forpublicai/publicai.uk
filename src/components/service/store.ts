"use client";

import { createContext, useContext, useSyncExternalStore } from "react";
import { samples, NOTHING_FOUND, type Sample, type SampleSource } from "@/lib/samples";
import {
  AGENTS, FIRST_CHANGE, MEMORIES, PEOPLE, RELEASES, SETTINGS, TEAM,
  type Change, type Person, type Release, type Role, type Settings,
} from "@/lib/service-data";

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
  /** Set when the chat is with a public agent */
  agent?: string;
  messages: Message[];
}

/** What belongs to one person, and the other never sees */
interface Personal {
  memories: string[];
  notices: { agents: boolean; replies: boolean; news: boolean };
  largeText: boolean;
  chats: Chat[];
  following: string[];
  /** The option they chose, by agent */
  votes: Partial<Record<string, number>>;
}

export interface State extends Personal {
  role: Role;
  /** What belongs to the person who isn't being shown */
  other: Personal;
  signedIn: boolean;
  codeSent: boolean;
  people: Record<Role, Person>;
  /** The answer that is arriving */
  arriving: string | null;
  /** What people told an agent, by agent */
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

const EARLIER = ["planning-object", "justice-debt", "news-library"];

export const START: State = {
  role: "resident",
  other: {
    memories: ["Looks after the service for the town"],
    notices: { agents: true, replies: true, news: true },
    largeText: false,
    chats: [answered(samples.find((s) => s.id === "news-headlines")!)],
    following: ["service", "night-bus"],
    votes: {},
  },
  signedIn: false,
  codeSent: false,
  people: PEOPLE,
  memories: MEMORIES,
  notices: { agents: true, replies: true, news: false },
  largeText: false,
  chats: EARLIER.map((id) => answered(samples.find((s) => s.id === id)!)),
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
  const { memories, notices, largeText, chats, following, votes } = s;
  return { ...s.other, other: { memories, notices, largeText, chats, following, votes }, role, codeSent: false, arriving: null };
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

export function agentReply(agentId: string): Message {
  const { question, rule } = AGENTS.find((a) => a.id === agentId)!;
  return {
    id: newId(),
    from: "service",
    text: `Thanks. I've added that to what people have told me, and you can see it on my page.\n\nI'll read it with everything else before **${question.closes}**, when I settle my open question. ${rule}`,
  };
}

const onHash = (changed: () => void) => {
  window.addEventListener("hashchange", changed);
  return () => window.removeEventListener("hashchange", changed);
};

/** Where the person is, such as `["agents", "library"]`. It is in the address so that Back works. */
export function usePlace() {
  const hash = useSyncExternalStore(onHash, () => window.location.hash, () => "");
  return hash.startsWith("#/") ? hash.slice(2).split("/") : [];
}

export const go = (place: string) => {
  window.location.hash = `/${place}`;
};
