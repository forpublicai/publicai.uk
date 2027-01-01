"use client";

import { type PublicProject, type Task } from "@/lib/service-data";
import { ask, Composer } from "./ChatView";
import { EMPTY_PROJECT } from "@/lib/project-data";
import { everyone, go, newId, useService } from "./store";
import { ChoiceMap, MapFigure } from "./MapPage";
import { FOCUS, GHOST, LIST, Page, Section } from "./ui";

const STATES: Record<Task["state"], string> = { doing: "Doing now", waiting: "Waiting", done: "Done" };

function FollowButton({ project }: { project: PublicProject }) {
  const { state, update } = useService();
  const isFollowing = state.following.includes(project.id);
  return (
    <button
      type="button"
      aria-pressed={isFollowing}
      aria-label={`Follow ${project.name}`}
      onClick={() => update((s) => ({ following: isFollowing ? s.following.filter((id) => id !== project.id) : [...s.following, project.id] }))}
      className={`${GHOST} shrink-0 aria-pressed:border-stone-800 aria-pressed:bg-stone-800 aria-pressed:text-white`}
    >
      {isFollowing ? "Following" : "Follow"}
    </button>
  );
}

export function PublicProjectList() {
  const { state } = useService();
  return (
    <Page title="Public projects" intro="Work done in the open, for everyone in town. Follow the ones you care about, and help decide what they do next.">
      <ul className={LIST}>
        {state.publicProjects.map((project) => (
          <li key={project.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 p-4">
            <a href={`#/public/${project.id}`} className={`min-w-0 flex-1 basis-64 rounded-sm ${FOCUS}`}>
              <span className="block text-lg font-semibold underline-offset-4 hover:underline">{project.name}</span>
              <span className="block text-stone-600">{project.mission}</span>
              <span className="block text-sm text-stone-600">{state.paused.includes(project.id) ? "Paused by an administrator" : `Run by ${project.runBy}`}</span>
            </a>
            <FollowButton project={project} />
          </li>
        ))}
      </ul>
    </Page>
  );
}

function Question({ project }: { project: PublicProject }) {
  const { state, update } = useService();
  const { ask: question, why, closes, options, part } = project.question!;
  const choose = (i: number) => update((s) => ({ votes: { ...s.votes, [project.id]: i } }));
  const chosen = state.votes[project.id];
  const support = options.map((o, i) => o.support + everyone(state).filter((p) => p.votes[project.id] === i).length);
  const total = support.reduce((a, b) => a + b, 0);
  return (
    <fieldset className="space-y-4 rounded-2xl border border-stone-300 bg-white p-5">
      <legend className="sr-only">{question}</legend>
      <div>
        <h2 className="text-xl font-semibold leading-tight">{question}</h2>
        <p className="mt-1 text-stone-600">{why} Closes {closes}.</p>
      </div>
      {part && <ChoiceMap project={project.id} part={part} spots={options.flatMap((o) => o.spot ? [o.spot] : [])} chosen={chosen} onChoose={choose} />}
      <div className="space-y-2">
        {options.map(({ label }, i) => (
          <label key={label} className="relative flex min-h-12 cursor-pointer items-center gap-3 overflow-hidden rounded-xl border border-stone-300 px-4 py-2 has-checked:border-stone-800 has-focus-visible:ring-2 has-focus-visible:ring-[var(--accent)] has-focus-visible:ring-offset-2">
            {chosen !== undefined && <span aria-hidden className="absolute inset-y-0 left-0 bg-stone-200" style={{ width: `${(support[i] / total) * 100}%` }} />}
            <input
              type="radio"
              name={`question-${project.id}`}
              checked={chosen === i}
              onChange={() => choose(i)}
              className="relative size-5 accent-stone-900 outline-none"
            />
            {part && <span aria-hidden className="relative w-3 font-semibold text-stone-600">{i + 1}</span>}
            <span className="relative flex-1 font-semibold">{label}</span>
            {chosen !== undefined && <span className="relative text-sm">{support[i]} people</span>}
          </label>
        ))}
      </div>
      <p className="text-sm text-stone-600" role="status">
        {chosen !== undefined && <strong className="text-stone-900">Thanks, that&apos;s counted. You can change it until {closes}. </strong>}
        {project.rule}
      </p>
    </fieldset>
  );
}

export function PublicProjectPage({ project }: { project: PublicProject }) {
  const service = useService();
  const { state } = service;
  const isPaused = state.paused.includes(project.id);
  const told = state.told[project.id] ?? [];
  const startOwn = () => {
    const id = newId();
    service.update((s) => ({
      projects: [
        ...s.projects,
        {
          ...EMPTY_PROJECT,
          id,
          icon: project.icon,
          name: `My ${project.name}`,
          purpose: project.mission,
          from: project.id,
          tasks: project.tasks.map((t, i) => ({ id: `t${i}`, title: t.title, detail: t.detail, state: t.state })),
        },
      ],
    }));
    go(`project/${id}`);
  };
  const chat = state.chats.find((c) => c.publicProject === project.id);
  return (
    <Page title={project.name} intro={project.mission}>
      <div className="flex flex-wrap items-center justify-between gap-4 border-y border-stone-200 py-3 text-sm text-stone-600">
        <p>Run by {project.runBy}, with AI doing the daily work<br />{project.followers + everyone(state).filter((p) => p.following.includes(project.id)).length} people follow it</p>
        <FollowButton project={project} />
      </div>
      {project.map && <MapFigure map={project.map} />}
      {isPaused ? (
        <p className="rounded-2xl border border-stone-300 bg-white p-5"><strong>This project is paused.</strong> An administrator stopped it, so it does nothing and asks nothing until it is started again.</p>
      ) : (
        project.question && <Question project={project} />
      )}
      <Section title="What's being done">
        <ul className={LIST}>
          {project.tasks.map((t) => (
            <li key={t.title} className="flex gap-4 p-4">
              <span className={`w-20 shrink-0 text-sm ${t.state === "done" ? "text-stone-600" : "font-semibold"}`}>{isPaused && t.state === "doing" ? "Paused" : STATES[t.state]}</span>
              <span><span className="block font-semibold">{t.title}</span><span className="text-stone-600">{t.detail}</span></span>
            </li>
          ))}
        </ul>
      </Section>
      {!isPaused && (
        <Section title="Say something" hint="It shows on this page for everyone, without your name.">
          <Composer label={`Say something to ${project.name}`} onSend={(text) => ask(service, text, { chat: chat?.id, publicProject: project.id })} />
          {told.length > 0 && (
            <ul className={LIST}>
              {told.map((text, i) => (
                <li key={i} className="p-4 [overflow-wrap:anywhere]"><span className="block text-sm text-stone-600">A resident, just now</span>{text}</li>
              ))}
            </ul>
          )}
        </Section>
      )}
      {project.changed.length > 0 && <Section title="What people have changed">
        <ul className="space-y-2">
          {project.changed.map(({ when, what }) => (
            <li key={what} className="flex gap-4"><span className="w-16 shrink-0 text-stone-600">{when}</span><span>{what}</span></li>
          ))}
        </ul>
      </Section>}
      <Section title="Do it your own way" hint="Copies the aim and the tasks into a private project. You can offer it back to everyone later.">
        <button type="button" onClick={startOwn} className={GHOST}>Start my own version</button>
      </Section>
    </Page>
  );
}
