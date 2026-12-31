"use client";

import { AGENTS, type PublicAgent, type Task } from "@/lib/service-data";
import { ask, Composer } from "./ChatView";
import { useService } from "./store";
import { FOCUS, GHOST, LIST, Page, Section } from "./ui";

const STATES: Record<Task["state"], string> = { doing: "Doing now", waiting: "Waiting", done: "Done" };

function FollowButton({ agent }: { agent: PublicAgent }) {
  const { state, update } = useService();
  const isFollowing = state.following.includes(agent.id);
  return (
    <button
      type="button"
      aria-pressed={isFollowing}
      aria-label={`Follow ${agent.name}`}
      onClick={() => update((s) => ({ following: isFollowing ? s.following.filter((id) => id !== agent.id) : [...s.following, agent.id] }))}
      className={`${GHOST} shrink-0 aria-pressed:border-stone-800 aria-pressed:bg-stone-800 aria-pressed:text-white`}
    >
      {isFollowing ? "Following" : "Follow"}
    </button>
  );
}

export function AgentList() {
  const { state } = useService();
  return (
    <Page title="Public agents" intro="Each one works on a job for the town, for everyone. Follow the ones you care about, and tell them what to do next.">
      <ul className={LIST}>
        {AGENTS.map((agent) => (
          <li key={agent.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 p-4">
            <a href={`#/agents/${agent.id}`} className={`min-w-0 flex-1 basis-64 rounded-sm ${FOCUS}`}>
              <span className="block text-lg font-semibold underline-offset-4 hover:underline">{agent.name}</span>
              <span className="block text-stone-600">{agent.mission}</span>
              <span className="block text-sm text-stone-600">{state.paused.includes(agent.id) ? "Paused by an administrator" : `Run by ${agent.runBy}`}</span>
            </a>
            <FollowButton agent={agent} />
          </li>
        ))}
      </ul>
    </Page>
  );
}

function Question({ agent }: { agent: PublicAgent }) {
  const { state, update } = useService();
  const { ask: question, why, closes, options } = agent.question;
  const chosen = state.votes[agent.id];
  const support = options.map((o, i) => o.support + [chosen, state.other.votes[agent.id]].filter((v) => v === i).length);
  const total = support.reduce((a, b) => a + b, 0);
  return (
    <fieldset className="space-y-4 rounded-2xl border border-stone-300 bg-white p-5">
      <legend className="sr-only">{question}</legend>
      <div>
        <h2 className="font-serif text-2xl font-semibold leading-tight">{question}</h2>
        <p className="mt-1 text-stone-600">{why} Closes {closes}.</p>
      </div>
      <div className="space-y-2">
        {options.map(({ label }, i) => (
          <label key={label} className="relative flex min-h-12 cursor-pointer items-center gap-3 overflow-hidden rounded-xl border border-stone-300 px-4 py-2 has-checked:border-stone-800 has-focus-visible:ring-2 has-focus-visible:ring-[var(--accent)] has-focus-visible:ring-offset-2">
            {chosen !== undefined && <span aria-hidden className="absolute inset-y-0 left-0 bg-stone-200" style={{ width: `${(support[i] / total) * 100}%` }} />}
            <input
              type="radio"
              name={`question-${agent.id}`}
              checked={chosen === i}
              onChange={() => update((s) => ({ votes: { ...s.votes, [agent.id]: i } }))}
              className="relative size-5 accent-stone-900 outline-none"
            />
            <span className="relative flex-1 font-semibold">{label}</span>
            {chosen !== undefined && <span className="relative text-sm">{support[i]} people</span>}
          </label>
        ))}
      </div>
      <p className="text-sm text-stone-600" role="status">
        {chosen !== undefined && <strong className="text-stone-900">Thanks, that&apos;s counted. You can change it until {closes}. </strong>}
        {agent.rule}
      </p>
    </fieldset>
  );
}

export function AgentPage({ agent }: { agent: PublicAgent }) {
  const service = useService();
  const { state } = service;
  const isPaused = state.paused.includes(agent.id);
  const told = state.told[agent.id] ?? [];
  const chat = state.chats.find((c) => c.agent === agent.id);
  return (
    <Page title={agent.name} intro={agent.mission}>
      <div className="flex flex-wrap items-center justify-between gap-4 border-y border-stone-200 py-3 text-sm text-stone-600">
        <p>Run by {agent.runBy}<br />{agent.followers + [state.following, state.other.following].filter((f) => f.includes(agent.id)).length} people follow it</p>
        <FollowButton agent={agent} />
      </div>
      {isPaused ? (
        <p className="rounded-2xl border border-stone-300 bg-white p-5"><strong>This agent is paused.</strong> An administrator stopped it, so it does nothing and asks nothing until it is started again.</p>
      ) : (
        <Question agent={agent} />
      )}
      <Section title="What it's working on">
        <ul className={LIST}>
          {agent.tasks.map((t) => (
            <li key={t.title} className="flex gap-4 p-4">
              <span className={`w-20 shrink-0 text-sm ${t.state === "done" ? "text-stone-600" : "font-semibold"}`}>{isPaused && t.state === "doing" ? "Paused" : STATES[t.state]}</span>
              <span><span className="block font-semibold">{t.title}</span><span className="text-stone-600">{t.detail}</span></span>
            </li>
          ))}
        </ul>
      </Section>
      {!isPaused && (
        <Section title="Tell it something" hint="It shows on this page for everyone, without your name.">
          <Composer label={`Tell ${agent.name} something`} onSend={(text) => ask(service, text, { chat: chat?.id, agent: agent.id })} />
          {told.length > 0 && (
            <ul className={LIST}>
              {told.map((text, i) => (
                <li key={i} className="p-4 [overflow-wrap:anywhere]"><span className="block text-sm text-stone-600">A resident, just now</span>{text}</li>
              ))}
            </ul>
          )}
        </Section>
      )}
      <Section title="What people have changed">
        <ul className="space-y-2">
          {agent.changed.map(({ when, what }) => (
            <li key={what} className="flex gap-4"><span className="w-16 shrink-0 text-stone-600">{when}</span><span>{what}</span></li>
          ))}
        </ul>
      </Section>
    </Page>
  );
}
