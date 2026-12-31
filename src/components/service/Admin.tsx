"use client";

import { useState } from "react";
import { ACCENTS, ACCESS, MODELS, TEAM_ROLES, USE, type Change, type Settings } from "@/lib/service-data";
import { CONNECTIONS, KINDS } from "@/lib/connection-data";
import { everyone, newId, useService, withPerson } from "./store";
import { FIELD, Field, FOCUS, GHOST, LIST, Page, PRIMARY, Section, Switch } from "./ui";

const TABS = [
  { id: "", name: "Overview" },
  { id: "changes", name: "Changes" },
  { id: "look", name: "Look" },
  { id: "answers", name: "Answers" },
  { id: "services", name: "Services" },
  { id: "projects", name: "Projects" },
  { id: "people", name: "People" },
];

/** What a change does, in words */
function differences(from: Settings, to: Settings): string[] {
  const lines: string[] = [];
  const plain = [["name", "Name"], ["welcome", "Welcome"], ["model", "Model"], ["access", "Who can use it"]] as const;
  for (const [key, label] of plain) if (from[key] !== to[key]) lines.push(`${label}: “${from[key]}” becomes “${to[key]}”`);
  if (from.accent !== to.accent) {
    const named = (value: string) => ACCENTS.find((a) => a.value === value)!.name.toLowerCase();
    lines.push(`Colour: ${named(from.accent)} becomes ${named(to.accent)}`);
  }
  for (const g of to.guides) {
    const old = from.guides.find((o) => o.id === g.id)!;
    if (old.on !== g.on) lines.push(`${g.name} answers: turned ${g.on ? "on" : "off"}`);
    if (old.instructions !== g.instructions) lines.push(`${g.name} instructions: now “${g.instructions}”`);
  }
  for (const s of to.sources) if (from.sources.find((o) => o.name === s.name)!.on !== s.on) lines.push(`${s.name}: turned ${s.on ? "on" : "off"} as a source`);
  return lines;
}

const withSource = (s: Settings, name: string, on: boolean) => ({ ...s, sources: s.sources.map((x) => (x.name === name ? { ...x, on } : x)) });

const ASKS: { text: string; make: (s: Settings) => Settings }[] = [
  { text: "Use the careful model", make: (s) => ({ ...s, model: "Careful" }) },
  { text: "Stop using Samplebury Radio", make: (s) => withSource(s, "Samplebury Radio", false) },
  { text: "Make the welcome friendlier", make: (s) => ({ ...s, welcome: "Hello. How can we help today?" }) },
];

function useAddChange() {
  const { update } = useService();
  return (change: Omit<Change, "id" | "when" | "by">) =>
    update((s) => ({
      changes: [{ ...change, id: Math.max(0, ...s.changes.map((c) => c.id)) + 1, by: s.people[s.role].name, when: "Just now" }, ...s.changes],
    }));
}

function AskForChange() {
  const { state } = useService();
  const add = useAddChange();
  const [text, setText] = useState("");
  const [sent, setSent] = useState("");
  const send = (title: string) => {
    const known = ASKS.find((a) => a.text.toLowerCase() === title.toLowerCase());
    const settings = known?.make(state.settings);
    const lines = settings ? differences(state.settings, settings) : [];
    if (settings && !lines.length) return setSent("That's already how it works, so there is nothing to change.");
    add({ title, settings, lines, base: state.settings });
    setText("");
    setSent(settings ? "Prepared. It's waiting for approval under Changes." : "Added to Changes. It can be approved once the details are worked out.");
  };
  return (
    <Section title="Ask for a change" hint="Say what you want. It gets prepared, then someone approves it before anybody sees it.">
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) send(text.trim()); }}>
        <input aria-label="What should change?" placeholder="What should change?" value={text} maxLength={200} onChange={(e) => setText(e.target.value)} className={FIELD} />
        <button type="submit" disabled={!text.trim()} className={PRIMARY}>Ask</button>
      </form>
      <div className="flex flex-wrap gap-2">{ASKS.map((a) => <button key={a.text} type="button" onClick={() => send(a.text)} className={GHOST}>{a.text}</button>)}</div>
      <p role="status" className="text-sm font-semibold">{sent}</p>
    </Section>
  );
}

function Overview() {
  const { state } = useService();
  const most = Math.max(...USE.days.map((d) => d.answers));
  return (
    <>
      <AskForChange />
      <Section title="Past seven days">
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-stone-200 bg-stone-200 @xl:grid-cols-4">
          {[["People", USE.people], ["Answers", USE.answers], ["Marked helpful", USE.helpful], ["Nothing found", USE.nothingFound]].map(([label, value]) => (
            <div key={label} className="flex flex-col-reverse bg-white p-4"><dt className="text-sm text-stone-600">{label}</dt><dd className="text-xl font-semibold">{value}</dd></div>
          ))}
        </dl>
        <figure className="rounded-2xl border border-stone-200 bg-white p-4">
          <figcaption className="text-sm text-stone-600">Answers each day</figcaption>
          <ul className="mt-3 flex h-36 items-end gap-2">
            {USE.days.map(({ day, answers }) => (
              <li key={day} className="flex h-full flex-1 flex-col items-center justify-end gap-1 text-xs text-stone-600">
                <span>{answers.toLocaleString("en-GB")}</span>
                <span aria-hidden className="w-full max-w-12 rounded-t bg-stone-700" style={{ height: `${(answers / most) * 65}%` }} />
                <span>{day}</span>
              </li>
            ))}
          </ul>
        </figure>
      </Section>
      <Section title="Live now">
        <p>Release {state.releases[0].number}: {state.releases[0].title}. <a href="#/admin/changes" className={`rounded-sm font-semibold underline underline-offset-4 ${FOCUS}`}>{state.changes.length} waiting under Changes</a></p>
      </Section>
    </>
  );
}

function Changes() {
  const { state, update } = useService();
  const [news, setNews] = useState("");
  const release = (title: string, settings: Settings, changeId?: number) => {
    const number = state.releases[0].number + 1;
    update((s) => ({
      settings,
      changes: s.changes.filter((c) => c.id !== changeId),
      releases: [{ number, title, by: s.people[s.role].name, when: "Just now", settings }, ...s.releases],
    }));
    setNews(`Release ${number} is live.`);
  };
  /** Only what the change itself altered, so that approving one doesn't undo another */
  const applied = (change: Change) => {
    const base = change.base ?? state.settings;
    const next = change.settings!;
    const pick = <K extends "name" | "welcome" | "accent" | "model" | "access">(key: K) => (next[key] !== base[key] ? next[key] : state.settings[key]);
    return {
      name: pick("name"), welcome: pick("welcome"), accent: pick("accent"), model: pick("model"), access: pick("access"),
      guides: state.settings.guides.map((g) => {
        const [was, now] = [base, next].map((s) => s.guides.find((x) => x.id === g.id)!);
        return { ...g, on: was.on !== now.on ? now.on : g.on, instructions: was.instructions !== now.instructions ? now.instructions : g.instructions };
      }),
      sources: state.settings.sources.map((x) => {
        const [was, now] = [base, next].map((s) => s.sources.find((y) => y.name === x.name)!.on);
        return { ...x, on: was !== now ? now : x.on };
      }),
    };
  };
  return (
    <>
      <p role="status" className="font-semibold empty:hidden">{news}</p>
      <Section title="Waiting for approval">
        {state.changes.length === 0 && <p className="text-stone-600">Nothing is waiting.</p>}
        <ul className="space-y-3">
          {state.changes.map((c) => (
            <li key={c.id} className="space-y-3 rounded-2xl border border-stone-200 bg-white p-5">
              <div><h3 className="text-lg font-semibold [overflow-wrap:anywhere]">{c.title}</h3><p className="text-sm text-stone-600">From {c.by} · {c.when}</p></div>
              {c.settings ? <ul className="list-disc space-y-1 pl-5 [overflow-wrap:anywhere]">{c.lines.map((l) => <li key={l}>{l}</li>)}</ul> : <p className="text-stone-600">Being prepared. You&apos;ll see exactly what it changes before you approve it.</p>}
              <div className="flex flex-wrap gap-3">
                {c.settings && <button type="button" aria-label={`Approve and publish: ${c.title}`} onClick={() => release(c.title, applied(c), c.id)} className={PRIMARY}>Approve and publish</button>}
                <button type="button" aria-label={`Turn down: ${c.title}`} onClick={() => { update((s) => ({ changes: s.changes.filter((x) => x.id !== c.id) })); setNews("Turned down."); }} className={GHOST}>Turn down</button>
              </div>
            </li>
          ))}
        </ul>
      </Section>
      <Section title="Releases" hint="Going back makes a new release, so nothing is lost.">
        <ol className={LIST}>
          {state.releases.map((r, i) => (
            <li key={r.number} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <span className="min-w-0 [overflow-wrap:anywhere]"><span className="block font-semibold">{r.number}. {r.title}</span><span className="text-sm text-stone-600">{r.by} · {r.when}</span></span>
              {i === 0 ? <span className="text-sm font-semibold">Live</span> : <button type="button" aria-label={`Go back to release ${r.number}`} onClick={() => release(`Back to release ${r.number}`, r.settings)} className={GHOST}>Go back to this</button>}
            </li>
          ))}
        </ol>
      </Section>
    </>
  );
}

/** Edits to the settings, sent for approval together */
function Draft({ title, children }: { title: string; children: (draft: Settings, edit: (change: Partial<Settings>) => void) => React.ReactNode }) {
  const { state } = useService();
  const add = useAddChange();
  const [draft, setDraft] = useState(state.settings);
  const [isSent, setSent] = useState(false);
  const lines = differences(state.settings, draft);
  return (
    <form
      className="space-y-8"
      onSubmit={(e) => {
        e.preventDefault();
        add({ title, lines, settings: draft, base: state.settings });
        setDraft(state.settings);
        setSent(true);
      }}
    >
      {children(draft, (change) => { setSent(false); setDraft({ ...draft, ...change }); })}
      <div className="sticky bottom-0 -mx-1 flex flex-wrap items-center gap-4 border-t border-stone-200 bg-white px-1 py-3">
        <button type="submit" disabled={!lines.length || !draft.name.trim() || !draft.welcome.trim()} className={PRIMARY}>Send for approval</button>
        <p role="status" className="text-sm text-stone-600">
          {isSent ? <>Sent. <a href="#/admin/changes" className={`rounded-sm font-semibold text-stone-900 underline underline-offset-4 ${FOCUS}`}>See it under Changes</a></> : lines.length ? `${lines.length} ${lines.length === 1 ? "change" : "changes"} not sent yet` : "Nobody sees a change until it is approved."}
        </p>
      </div>
    </form>
  );
}

function Choices({ legend, name, value, options, onChange }: { legend: string; name: string; value: string; options: { name: string; detail?: string }[]; onChange: (value: string) => void }) {
  return (
    <fieldset className="space-y-3">
      <legend className="text-lg font-semibold">{legend}</legend>
      <div className={LIST}>
        {options.map((o) => (
          <label key={o.name} className="flex min-h-12 cursor-pointer items-center gap-3 px-4 py-3">
            <input type="radio" name={name} checked={value === o.name} onChange={() => onChange(o.name)} className={`size-5 shrink-0 accent-stone-900 ${FOCUS}`} />
            <span><span className="block font-semibold">{o.name}</span>{o.detail && <span className="text-sm text-stone-600">{o.detail}</span>}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

const Look = () => (
  <Draft title="Change how the service looks">
    {(draft, edit) => (
      <>
        <Field label="Name"><input value={draft.name} maxLength={30} onChange={(e) => edit({ name: e.target.value })} className={FIELD} /></Field>
        <Field label="Welcome"><input value={draft.welcome} maxLength={80} onChange={(e) => edit({ welcome: e.target.value })} className={FIELD} /></Field>
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold text-stone-800">Colour of buttons</legend>
          <div className="flex flex-wrap gap-2">
            {ACCENTS.map((a) => (
              <label key={a.value} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-stone-300 bg-white px-4 has-checked:border-stone-900 has-checked:ring-1 has-checked:ring-stone-900 has-focus-visible:ring-2">
                <input type="radio" name="accent" checked={draft.accent === a.value} onChange={() => edit({ accent: a.value })} className="sr-only" />
                <span aria-hidden className="size-4 rounded-full" style={{ background: a.value }} />{a.name}
              </label>
            ))}
          </div>
        </fieldset>
      </>
    )}
  </Draft>
);

const Answers = () => (
  <Draft title="Change how answers are written">
    {(draft, edit) => (
      <>
        <Choices legend="Model" name="model" value={draft.model} options={MODELS} onChange={(model) => edit({ model })} />
        <Section title="Subjects" hint="Turn a subject off and the service says it can't help with it.">
          <div className="space-y-3">
            {draft.guides.map((g) => {
              const change = (part: Partial<typeof g>) => edit({ guides: draft.guides.map((x) => (x.id === g.id ? { ...x, ...part } : x)) });
              return (
                <div key={g.id} className="rounded-2xl border border-stone-200 bg-white">
                  <Switch label={g.name} on={g.on} onChange={(on) => change({ on })} />
                  <div className="px-4 pb-4"><Field label={`Instructions for ${g.name.toLowerCase()}`}><textarea rows={3} maxLength={400} value={g.instructions} onChange={(e) => change({ instructions: e.target.value })} className={FIELD} /></Field></div>
                </div>
              );
            })}
          </div>
        </Section>
        <Section title="Sources" hint="The service looks things up here and nowhere else.">
          <div className={LIST}>
            {draft.sources.map((s) => <Switch key={s.name} label={s.name} hint={s.kind} on={s.on} onChange={(on) => edit(withSource(draft, s.name, on))} />)}
          </div>
        </Section>
      </>
    )}
  </Draft>
);

function ServiceControls() {
  const { state, update } = useService();
  return (
    <>
      <Section title="Asked for by residents">
        {state.wanted.length === 0 ? <p className="text-stone-600">Nothing yet.</p> : <ul className={LIST}>{state.wanted.map((w, i) => <li key={i} className="px-4 py-3 [overflow-wrap:anywhere]">{w}</li>)}</ul>}
      </Section>
      {KINDS.map((kind) => (
        <Section key={kind} title={kind}>
          <div className={LIST}>
            {CONNECTIONS.filter((c) => c.kind === kind).map((c) => (
              <Switch key={c.id} label={c.name} hint={`${c.by}. ${everyone(state).filter((p) => p.connected.includes(c.id)).length} connected`} on={!state.off.includes(c.id)} onChange={(on) => update((s) => ({ off: on ? s.off.filter((id) => id !== c.id) : [...s.off, c.id] }))} />
            ))}
          </div>
        </Section>
      ))}
    </>
  );
}

function ProjectControls() {
  const { state, update } = useService();
  const [news, setNews] = useState("");
  const settle = (id: string, isAccepted: boolean) =>
    update((s) => {
      const { project, by, role } = s.offers.find((o) => o.project.id === id)!;
      const told = {
        id: newId(),
        title: project.name,
        text: isAccepted ? "It's now a public project, open to everyone." : "An administrator turned down making it public. It stays private.",
        when: "Just now",
        place: isAccepted ? `public/public-${id}` : `project/${id}`,
        unread: true,
      };
      return {
        offers: s.offers.filter((o) => o.project.id !== id),
        ...withPerson(s, role, (p) => ({
          projects: p.projects.map((x) => (x.id === id ? { ...x, offered: false } : x)),
          inbox: [told, ...p.inbox],
          ...(isAccepted && { following: [...p.following, `public-${id}`] }),
        })),
        ...(isAccepted && {
          publicProjects: [
            ...s.publicProjects,
            {
              id: `public-${id}`,
              name: project.name,
              mission: project.purpose,
              runBy: by,
              followers: 0,
              tasks: project.tasks.map((t) => ({ title: t.title, detail: t.detail, state: t.state === "needs" ? ("waiting" as const) : t.state })),
              rule: `${by} decides, and says why here.`,
              changed: [],
            },
          ],
        }),
      };
    });
  return (
    <>
      <p role="status" className="font-semibold empty:hidden">{news}</p>
      <Section title="Offered by residents" hint="Only the name, the aim and the tasks go public. Chats, files and memory stay private.">
        {state.offers.length === 0 && <p className="text-stone-600">Nothing is waiting.</p>}
        <ul className="space-y-3">
          {state.offers.map(({ project, by }) => (
            <li key={project.id} className="space-y-3 rounded-2xl border border-stone-200 bg-white p-5">
              <div><h3 className="text-lg font-semibold [overflow-wrap:anywhere]">{project.name}</h3><p className="[overflow-wrap:anywhere]">{project.purpose}</p><p className="text-sm text-stone-600">From {by} · {project.tasks.length} tasks</p></div>
              <div className="flex flex-wrap gap-3">
                <button type="button" onClick={() => { settle(project.id, true); setNews(`${project.name} is now a public project.`); }} className={PRIMARY}>Make it public</button>
                <button type="button" onClick={() => { settle(project.id, false); setNews("Turned down."); }} className={GHOST}>Turn down</button>
              </div>
            </li>
          ))}
        </ul>
      </Section>
      <Section title="Public projects" hint="Pausing takes effect at once and shows on the project's page.">
        <div className={LIST}>
          {state.publicProjects.map((p) => (
            <Switch key={p.id} label={p.name} hint={`${p.runBy}. ${state.paused.includes(p.id) ? "Paused" : "Working"}`} on={!state.paused.includes(p.id)} onChange={(on) => update((s) => ({ paused: on ? s.paused.filter((id) => id !== p.id) : [...s.paused, p.id] }))} />
          ))}
        </div>
      </Section>
    </>
  );
}

function People() {
  const { state, update } = useService();
  return (
    <>
      <Section title="Who runs the service" hint="Administrators approve changes. Editors prepare them. Reviewers read answers people marked as not helpful.">
        <ul className={LIST}>
          {state.team.map((p) => {
            const isYou = p.name === state.people.admin.name;
            return (
              <li key={p.phone} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <span><span className="block font-semibold">{p.name}{isYou && " (you)"}</span><span className="text-sm text-stone-600">{p.phone}</span></span>
                {isYou ? <span className="px-3">{p.role}</span> : (
                  <select aria-label={`Role of ${p.name}`} value={p.role} onChange={(e) => update((s) => ({ team: s.team.map((x) => (x.phone === p.phone ? { ...x, role: e.target.value } : x)) }))} className={`${FIELD} @xl:w-44`}>
                    {TEAM_ROLES.map((r) => <option key={r}>{r}</option>)}
                  </select>
                )}
              </li>
            );
          })}
        </ul>
      </Section>
      <Draft title="Change who can use the service">
        {(draft, edit) => <Choices legend="Who can use it" name="access" value={draft.access} options={ACCESS.map((name) => ({ name }))} onChange={(access) => edit({ access })} />}
      </Draft>
    </>
  );
}

const VIEWS: Record<string, () => React.ReactNode> = { "": Overview, changes: Changes, look: Look, answers: Answers, services: ServiceControls, projects: ProjectControls, people: People };

export function Admin({ tab }: { tab: string }) {
  const { state } = useService();
  const current = tab in VIEWS ? tab : "";
  const View = VIEWS[current];
  return (
    <Page title="Admin">
      <nav aria-label="Admin" className="-mx-5 -mt-4 overflow-x-auto border-b border-stone-200 px-5">
        <ul className="flex gap-6">
          {TABS.map((t) => (
            <li key={t.id}>
              <a href={`#/admin${t.id && `/${t.id}`}`} aria-current={t.id === current ? "page" : undefined} className={`flex min-h-11 items-center gap-1.5 border-b-2 border-transparent text-stone-600 hover:text-stone-900 aria-[current]:border-[var(--accent)] aria-[current]:font-semibold aria-[current]:text-stone-900 ${FOCUS} focus-visible:ring-inset focus-visible:ring-offset-0`}>
                {t.name}{t.id === "changes" && state.changes.length > 0 && <span>({state.changes.length})</span>}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <View key={current} />
    </Page>
  );
}
