"use client";

import { useState } from "react";
import {
  CONTACTS, EMPTY_PROJECT, FREQUENCIES, PROJECT_ROLES, PROJECT_TOOLS, SERVICE, SKILLS, TEMPLATES,
  type Project, type ProjectTask, type TaskState,
} from "@/lib/project-data";
import { CONNECTIONS } from "@/lib/connection-data";
import { ask, Composer } from "./ChatView";
import { ProjectFiles } from "./ProjectFiles";
import { go, newId, useService, withProject } from "./store";
import { FIELD, Field, FOCUS, Fold, GHOST, LIST, Page, PRIMARY, Section, Switch } from "./ui";

const TABS = [
  { id: "", name: "Overview" },
  { id: "files", name: "Files" },
  { id: "schedule", name: "Schedule" },
  { id: "setup", name: "Setup" },
];

const GROUPS: { state: TaskState; name: string }[] = [
  { state: "needs", name: "Needs you" },
  { state: "doing", name: "Doing now" },
  { state: "waiting", name: "Waiting" },
  { state: "done", name: "Done" },
];

const TEXT_BUTTON = `min-h-11 shrink-0 rounded-full px-3 text-sm font-semibold underline underline-offset-4 ${FOCUS}`;

/** Changes this project, and nothing else */
export function useChange(project: Project) {
  const { update } = useService();
  return (change: (p: Project) => Partial<Project>) => update((s) => withProject(s, project.id, change));
}

function Overview({ project }: { project: Project }) {
  const service = useService();
  const change = useChange(project);
  const [task, setTask] = useState("");
  const chats = service.state.chats.filter((c) => c.project === project.id);

  const answer = (t: ProjectTask, i: number) => {
    const { state, detail, file } = t.ask!.options[i];
    service.update((s) => ({
      ...withProject(s, project.id, (p) => ({
        tasks: p.tasks.map((x) => (x.id === t.id ? { ...x, state, detail, ask: undefined } : x)),
        ...(file && {
          files: p.files.map((f) => {
            if (f.id !== file.id) return f;
            const now = f.versions.at(-1)!.text;
            return { ...f, added: [...(f.added ?? []), file.add], versions: [...f.versions, { by: SERVICE, when: "Just now", text: [...now.slice(0, -1), file.add, ...now.slice(-1)] }] };
          }),
        }),
      })),
      inbox: s.inbox.map((m) => (m.project === project.id && m.text === t.ask!.question ? { ...m, unread: false } : m)),
    }));
  };
  const add = (title: string) => change((p) => ({ tasks: [{ id: newId(), title, state: "doing", detail: "Started just now." }, ...p.tasks], suggestions: p.suggestions.filter((x) => x !== title) }));

  return (
    <>
      <Composer label="Ask a question, or say what to do next" onSend={(text) => ask(service, text, { project: project.id })} />
      {project.tasks.filter((t) => t.ask).map((t) => (
        <section key={t.id} aria-label={t.title} className="space-y-3 rounded-xl bg-stone-100 p-4">
          <h2 className="font-semibold">{t.ask!.question}</h2>
          <div className="flex flex-wrap gap-2">{t.ask!.options.map((o, i) => <button key={o.label} type="button" onClick={() => answer(t, i)} className={i === 0 ? PRIMARY : GHOST}>{o.label}</button>)}</div>
        </section>
      ))}
      {project.tasks.some((t) => !t.ask) && (
        <div>
          {GROUPS.flatMap(({ state, name }) => project.tasks.filter((t) => !t.ask && t.state === state).map((t) => (
            <Fold key={t.id} title={t.title} hint={name}>
              <p>{t.detail}</p>
              <select aria-label={`Move ${t.title}`} value={t.state} onChange={(e) => change((p) => ({ tasks: p.tasks.map((x) => (x.id === t.id ? { ...x, state: e.target.value as TaskState } : x)) }))} className={`${FIELD} w-auto!`}>
                {GROUPS.filter((g) => g.state !== "needs").map((g) => <option key={g.state} value={g.state}>{g.name}</option>)}
              </select>
            </Fold>
          )))}
        </div>
      )}
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (task.trim()) add(task.trim()); setTask(""); }}>
        <input aria-label="New task" placeholder="Add a task" value={task} maxLength={120} onChange={(e) => setTask(e.target.value)} className={FIELD} />
        <button type="submit" className={GHOST}>Add</button>
      </form>
      {project.suggestions.length > 0 && (
        <Fold title="Ideas for what's next">
          <ul className={LIST}>
            {project.suggestions.map((x) => (
              <li key={x} className="flex flex-wrap items-center justify-between gap-x-3 px-4 py-2">
                <span className="flex-1 basis-48">{x}</span>
                <span className="-mr-3 flex"><button type="button" aria-label={`Start: ${x}`} onClick={() => add(x)} className={TEXT_BUTTON}>Start</button><button type="button" aria-label={`Dismiss: ${x}`} onClick={() => change((p) => ({ suggestions: p.suggestions.filter((y) => y !== x) }))} className={TEXT_BUTTON}>Dismiss</button></span>
              </li>
            ))}
          </ul>
        </Fold>
      )}
      {chats.length > 0 && (
        <Section title="Chats in this project">
          <ul className={LIST}>{chats.map((c) => <li key={c.id}><a href={`#/chat/${c.id}`} className={`flex min-h-12 items-center px-4 py-2 underline-offset-4 hover:underline ${FOCUS}`}>{c.title}</a></li>)}</ul>
        </Section>
      )}
    </>
  );
}

function Schedules({ project }: { project: Project }) {
  const change = useChange(project);
  const [what, setWhat] = useState("");
  const [when, setWhen] = useState(FREQUENCIES[0]);
  const edit = (id: string, part: (s: Project["schedules"][number]) => Partial<Project["schedules"][number]>) =>
    change((p) => ({ schedules: p.schedules.map((s) => (s.id === id ? { ...s, ...part(s) } : s)) }));
  return (
    <>
      {project.schedules.length === 0 && <p className="text-stone-600">Nothing is scheduled. Add something to be done again and again, such as a check for news.</p>}
      {project.schedules.map((s) => (
        <section key={s.id} aria-label={s.what} className="rounded-xl bg-stone-100">
          <Switch label={s.what} hint={s.on ? s.when : `Paused. ${s.when} when on`} on={s.on} onChange={(on) => edit(s.id, () => ({ on }))} />
          <div className="space-y-2 border-t border-white p-4">
            {s.runs.length === 0 ? <p className="text-sm text-stone-600">Hasn&apos;t run yet.</p> : <ul className="space-y-1 text-sm text-stone-600">{s.runs.map((r, i) => <li key={i}>{r}</li>)}</ul>}
            <div className="-mx-3 -mb-2"><button type="button" onClick={() => edit(s.id, (x) => ({ runs: ["Just now: nothing new", ...x.runs] }))} className={TEXT_BUTTON}>Run now</button><button type="button" onClick={() => change((p) => ({ schedules: p.schedules.filter((x) => x.id !== s.id) }))} className={TEXT_BUTTON}>Remove</button></div>
          </div>
        </section>
      ))}
      <Section title="Add to the schedule">
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!what.trim()) return;
            change((p) => ({ schedules: [...p.schedules, { id: newId(), what: what.trim(), when, on: true, runs: [] }] }));
            setWhat("");
          }}
        >
          <Field label="What to do"><input value={what} maxLength={120} onChange={(e) => setWhat(e.target.value)} className={FIELD} /></Field>
          <Field label="How often"><select value={when} onChange={(e) => setWhen(e.target.value)} className={FIELD}>{FREQUENCIES.map((f) => <option key={f}>{f}</option>)}</select></Field>
          <button type="submit" className={PRIMARY}>Add</button>
        </form>
      </Section>
    </>
  );
}

function Toggles({ title, hint, all, on, onChange }: { title: string; hint: string; all: { name: string; detail: string }[]; on: string[]; onChange: (on: string[]) => void }) {
  return (
    <Fold title={title} hint={hint}>
      <div className={LIST}>{all.map(({ name, detail }) => <Switch key={name} label={name} hint={detail} on={on.includes(name)} onChange={(is) => onChange(is ? [...on, name] : on.filter((x) => x !== name))} />)}</div>
    </Fold>
  );
}

function Setup({ project }: { project: Project }) {
  const { state, update } = useService();
  const change = useChange(project);
  const [name, setName] = useState(project.name);
  const [purpose, setPurpose] = useState(project.purpose);
  const [fact, setFact] = useState("");
  const [isSure, setSure] = useState(false);
  const others = CONTACTS.filter((c) => !project.people.some((p) => p.name === c));
  const [who, setWho] = useState("");
  const person = others.includes(who) ? who : others[0];
  const isPublic = state.publicProjects.some((p) => p.id === `public-${project.id}`);
  const chats = state.chats.filter((c) => c.project === project.id);
  return (
    <div>
      <div className={`${LIST} mb-4`}>
        <Switch label="Ask me first" hint={project.asksFirst ? "It checks with you before sending or changing anything outside this project" : "It gets on with things, and tells you afterwards"} on={project.asksFirst} onChange={(asksFirst) => change(() => ({ asksFirst }))} />
        <Switch label="Keep at the top" on={project.pinned} onChange={(pinned) => change(() => ({ pinned }))} />
        <Switch label="Mute" hint="Leaves this project out of your inbox" on={project.muted} onChange={(muted) => change(() => ({ muted }))} />
      </div>
      <Fold title="Name and purpose">
<form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (name.trim()) change(() => ({ name: name.trim(), purpose: purpose.trim() })); }}>
        <Field label="Name"><input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} className={FIELD} /></Field>
        <Field label="What it's for"><textarea rows={2} value={purpose} maxLength={300} onChange={(e) => setPurpose(e.target.value)} className={FIELD} /></Field>
        <button type="submit" disabled={!name.trim() || (name === project.name && purpose === project.purpose)} className={PRIMARY}>Save</button>
      </form>
      </Fold>
      <Fold title="People" hint={project.people.length > 0 ? "They see this project and nothing else of yours." : "Only you can see this project."}>
        {project.people.length > 0 && (
          <ul className={LIST}>
            {project.people.map((p) => (
              <li key={p.name} className="flex flex-wrap items-center gap-3 p-3 pl-4">
                <span className="flex-1 basis-32 font-semibold">{p.name}</span>
                <select aria-label={`What ${p.name} can do`} value={p.role} onChange={(e) => change((x) => ({ people: x.people.map((y) => (y.name === p.name ? { ...y, role: e.target.value } : y)) }))} className={`${FIELD} w-auto!`}>{PROJECT_ROLES.map((r) => <option key={r}>{r}</option>)}</select>
                <button type="button" aria-label={`Remove ${p.name}`} onClick={() => change((x) => ({ people: x.people.filter((y) => y.name !== p.name) }))} className={TEXT_BUTTON}>Remove</button>
              </li>
            ))}
          </ul>
        )}
        {person && (
          <div className="flex gap-2">
            <select aria-label="Person to add" value={person} onChange={(e) => setWho(e.target.value)} className={FIELD}>{others.map((c) => <option key={c}>{c}</option>)}</select>
            <button type="button" onClick={() => change((p) => ({ people: [...p.people, { name: person, role: PROJECT_ROLES[0] }] }))} className={GHOST}>Add</button>
          </div>
        )}
      </Fold>
      <Fold title="What it remembers" hint="Used in this project alone.">
        {project.memory.length > 0 && <ul className={LIST}>{project.memory.map((m) => <li key={m} className="flex items-center justify-between gap-3 py-1 pl-4 pr-1"><span className="[overflow-wrap:anywhere]">{m}</span><button type="button" aria-label={`Forget: ${m}`} onClick={() => change((p) => ({ memory: p.memory.filter((x) => x !== m) }))} className={TEXT_BUTTON}>Forget</button></li>)}</ul>}
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); const text = fact.trim(); if (text && !project.memory.includes(text)) change((p) => ({ memory: [...p.memory, text] })); setFact(""); }}>
          <input aria-label="Something to remember" placeholder="Something to remember" value={fact} maxLength={160} onChange={(e) => setFact(e.target.value)} className={FIELD} />
          <button type="submit" className={GHOST}>Add</button>
        </form>
      </Fold>
      <Toggles title="Skills" hint="What it can do here." all={SKILLS} on={project.skills} onChange={(skills) => change(() => ({ skills }))} />
      <Toggles title="Connections" hint="What it can use outside this project. Services you connect show up here." all={[...PROJECT_TOOLS, ...CONNECTIONS.filter((c) => state.connected.includes(c.id) && !state.off.includes(c.id)).map((c) => ({ name: c.name, detail: c.summary }))]} on={project.connections} onChange={(connections) => change(() => ({ connections }))} />
      <Fold title="Make it public" hint="Everyone could follow it and help. Only the name, the aim and the tasks would show. Your chats, files and memory stay private.">
        {isPublic ? <p>There is a public version. <a href={`#/public/public-${project.id}`} className={`font-semibold underline underline-offset-4 ${FOCUS}`}>Open it</a></p> : project.offered ? (
          <p role="status">Offered. An administrator will look at it.</p>
        ) : (
          <button type="button" onClick={() => update((s) => ({ ...withProject(s, project.id, () => ({ offered: true })), offers: [...s.offers, { project, by: s.people[s.role].name, role: s.role }] }))} className={GHOST}>Offer it as a public project</button>
        )}
      </Fold>
      <Fold title="Delete">
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => {
              if (!isSure) return setSure(true);
              update((s) => ({
                projects: s.projects.filter((p) => p.id !== project.id),
                chats: s.chats.filter((c) => c.project !== project.id),
                inbox: s.inbox.filter((i) => i.project !== project.id),
                offers: s.offers.filter((o) => o.project.id !== project.id),
              }));
              go("home");
            }}
            className={GHOST}
          >
            {isSure ? `Yes, delete it${chats.length > 0 ? " and its chats" : ""}` : "Delete this project"}
          </button>
          {isSure && <button type="button" onClick={() => setSure(false)} className={TEXT_BUTTON}>Keep it</button>}
        </div>
      </Fold>
    </div>
  );
}

export function ProjectPage({ project, tab, item }: { project: Project; tab: string; item?: string }) {
  const at = TABS.some((t) => t.id === tab) ? tab : "";
  return (
    <Page title={project.name} intro={project.purpose}>
      <div className="space-y-3">
        <p className="text-sm text-stone-600">Private. {project.people.length > 0 ? `Shared with ${project.people.map((p) => p.name).join(", ")}.` : "Only you can see it."}</p>
        <nav aria-label="In this project" className="flex gap-1 overflow-x-auto border-b border-stone-200">
          {TABS.map((t) => <a key={t.id} href={`#/project/${project.id}${t.id && `/${t.id}`}`} aria-current={at === t.id ? "page" : undefined} className={`flex min-h-11 shrink-0 items-center border-b-2 border-transparent px-3 text-stone-600 aria-[current]:border-[var(--accent)] aria-[current]:font-semibold aria-[current]:text-stone-900 ${FOCUS} focus-visible:ring-inset`}>{t.name}</a>)}
        </nav>
      </div>
      {at === "" && <Overview project={project} />}
      {at === "files" && <ProjectFiles key={item} project={project} fileId={item} />}
      {at === "schedule" && <Schedules project={project} />}
      {at === "setup" && <Setup project={project} />}
    </Page>
  );
}

export function NewProject() {
  const { update } = useService();
  const [from, setFrom] = useState<(typeof TEMPLATES)[number] | null>(null);
  const [name, setName] = useState("");
  const [purpose, setPurpose] = useState("");
  const create = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const id = newId();
    const project: Project = {
      ...EMPTY_PROJECT,
      id,
      name: name.trim(),
      purpose: purpose.trim(),
      ...(from && {
        icon: from.icon,
        skills: from.skills,
        tasks: from.tasks.map((title, i) => ({ id: `t${i}`, title, state: i === 0 ? ("doing" as const) : ("waiting" as const), detail: i === 0 ? "Started just now." : "Starts when the one before is done." })),
      }),
    };
    update((s) => ({ projects: [...s.projects, project] }));
    go(`project/${id}`);
  };
  return (
    <Page title="New project" intro="Somewhere to keep the chats, files and tasks for one thing. Only you can see it, until you add someone.">
      <Section title="Start from">
        <ul className="grid gap-2 @xl:grid-cols-2">
          {TEMPLATES.map((t) => (
            <li key={t.name}>
              <button type="button" aria-pressed={from === t} onClick={() => { setFrom(t); setName(t.name); setPurpose(t.purpose); }} className={`h-full w-full rounded-2xl border border-stone-200 bg-white p-4 text-left hover:border-stone-400 aria-pressed:border-stone-800 aria-pressed:ring-1 aria-pressed:ring-stone-800 ${FOCUS}`}>
                <span className="block font-semibold">{t.name}</span><span className="block text-sm text-stone-600">{t.purpose}</span>
              </button>
            </li>
          ))}
          <li><button type="button" aria-pressed={from === null} onClick={() => { setFrom(null); setName(""); setPurpose(""); }} className={`h-full w-full rounded-2xl border border-stone-200 bg-white p-4 text-left hover:border-stone-400 aria-pressed:border-stone-800 aria-pressed:ring-1 aria-pressed:ring-stone-800 ${FOCUS}`}><span className="block font-semibold">Something else</span><span className="block text-sm text-stone-600">Start with an empty project.</span></button></li>
        </ul>
      </Section>
      <form onSubmit={create} className="space-y-4">
        <Field label="Name"><input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} className={FIELD} /></Field>
        <Field label="What it's for"><textarea rows={2} value={purpose} maxLength={300} onChange={(e) => setPurpose(e.target.value)} className={FIELD} /></Field>
        <button type="submit" disabled={!name.trim()} className={PRIMARY}>Create project</button>
      </form>
    </Page>
  );
}
