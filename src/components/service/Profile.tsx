"use client";

import { useState } from "react";
import { AREAS, LANGUAGES, USED } from "@/lib/service-data";
import { CONNECTIONS } from "@/lib/connection-data";
import { go, useService } from "./store";
import { FIELD, Field, Face, FOCUS, GHOST, LIST, Page, PRIMARY, Section, Switch } from "./ui";

export function Profile() {
  const { state, update } = useService();
  const saved = state.people[state.role];
  const [draft, setDraft] = useState(saved);
  const [isSaved, setSaved] = useState(false);
  const edit = (change: Partial<typeof draft>) => {
    setSaved(false);
    setDraft({ ...draft, ...change });
  };
  const forget = (name: string) =>
    update((s) => ({ people: { ...s.people, [s.role]: { ...s.people[s.role], family: s.people[s.role].family.filter((f) => f.name !== name) } } }));
  const count = state.chats.length;
  const connected = CONNECTIONS.filter((c) => state.connected.includes(c.id));

  return (
    <Page title="Your profile">
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          update((s) => ({ people: { ...s.people, [s.role]: { ...draft, family: s.people[s.role].family, name: draft.name.trim() || saved.name } } }));
          setSaved(true);
        }}
      >
        <div className="flex items-center gap-4">
          <Face name={saved.name} photo={saved.photo} />
          <p><span className="block text-lg font-semibold">{saved.name}</span><span className="text-stone-600">+44 {saved.phone}<br />{saved.email}</span></p>
        </div>
        <div className="grid gap-5 @xl:grid-cols-2">
          <Field label="Name"><input value={draft.name} maxLength={60} autoComplete="off" onChange={(e) => edit({ name: e.target.value })} className={FIELD} /></Field>
          <Field label="Where you live">
            <select value={draft.area} onChange={(e) => edit({ area: e.target.value })} className={FIELD}>{AREAS.map((a) => <option key={a}>{a}</option>)}</select>
          </Field>
          <Field label="Language">
            <select value={draft.language} onChange={(e) => edit({ language: e.target.value })} className={FIELD}>{LANGUAGES.map((l) => <option key={l}>{l}</option>)}</select>
          </Field>
        </div>
        <Field label="What should answers take into account?">
          <textarea rows={3} maxLength={400} value={draft.about} onChange={(e) => edit({ about: e.target.value })} className={FIELD} />
        </Field>
        <div className="flex items-center gap-4">
          <button type="submit" className={PRIMARY}>Save</button>
          <p role="status" className="text-sm text-stone-600">{isSaved && "Saved"}</p>
        </div>
      </form>

      {saved.family.length > 0 && (
        <Section title="People you trust" hint="We sometimes share information from your chats with them, and you can ask us to do things on their behalf (with their permission).">
          <ul className={LIST}>
            {saved.family.map(({ name, who, note }) => (
              <li key={name} className="flex items-center justify-between gap-4 py-3 pl-4 pr-2">
                <span><span className="font-semibold">{name}</span> <span className="text-stone-600">· {who}</span><span className="block">{note}</span></span>
                <button type="button" aria-label={`Forget: ${name}`} onClick={() => forget(name)} className={`min-h-11 rounded-full px-3 text-sm font-semibold underline underline-offset-4 ${FOCUS}`}>Forget</button>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="What the service remembers" hint="It uses these to answer you.">
        {state.memories.length ? (
          <ul className={LIST}>
            {state.memories.map((m) => (
              <li key={m} className="flex items-center justify-between gap-4 py-1 pl-4 pr-2">
                {m}
                <button type="button" aria-label={`Forget: ${m}`} onClick={() => update((s) => ({ memories: s.memories.filter((x) => x !== m) }))} className={`min-h-11 rounded-full px-3 text-sm font-semibold underline underline-offset-4 ${FOCUS}`}>Forget</button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-stone-600">Nothing yet.</p>
        )}
      </Section>

      <Section title="Who sees your details" hint="Besides the people you trust, only the services you connect, and only what each one lists.">
        {connected.length === 0 ? <p className="text-stone-600">Nobody yet.</p> : (
          <ul className={LIST}>
            {connected.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 py-2 pl-4 pr-1">
                <span><a href={`#/services/${c.id}`} className={`font-semibold underline-offset-4 hover:underline ${FOCUS}`}>{c.name}</a><span className="block text-sm text-stone-600">{c.sees.join(". ")}</span></span>
                <button type="button" aria-label={`Disconnect ${c.name}`} onClick={() => update((s) => ({ connected: s.connected.filter((id) => id !== c.id) }))} className={`min-h-11 shrink-0 rounded-full px-3 text-sm font-semibold underline underline-offset-4 ${FOCUS}`}>Disconnect</button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap gap-3"><a href="#/services" className={GHOST}>Find services</a><button type="button" onClick={() => { update(() => ({ welcomed: false })); go("home"); }} className={GHOST}>Look me up again</button></div>
      </Section>

      <Section title="Text messages and reading">
        <div className={LIST}>
          <Switch label="When a public project I follow asks something" on={state.notices.projects} onChange={(projects) => update((s) => ({ notices: { ...s.notices, projects } }))} />
          <Switch label="When something I asked for changes" on={state.notices.replies} onChange={(replies) => update((s) => ({ notices: { ...s.notices, replies } }))} />
          <Switch label="A weekly round-up of local news" on={state.notices.news} onChange={(news) => update((s) => ({ notices: { ...s.notices, news } }))} />
          <Switch label="Larger text" on={state.largeText} onChange={(largeText) => update(() => ({ largeText }))} />
        </div>
      </Section>

      <Section title="This month" hint="Everyone gets the same amount. It starts again on the first of the month.">
        <dl className={LIST}>
          {USED.map(({ what, used, of }) => (
            <div key={what} className="space-y-2 px-4 py-3">
              <div className="flex justify-between gap-4"><dt className="font-semibold">{what}</dt><dd className="text-stone-600">{used} of {of}</dd></div>
              <div aria-hidden className="h-2 overflow-hidden rounded-full bg-stone-200"><div className="h-full rounded-full bg-stone-700" style={{ width: `${(used / of) * 100}%` }} /></div>
            </div>
          ))}
        </dl>
      </Section>

      <Section title="Your data" hint={count ? `You have ${count} saved ${count === 1 ? "chat" : "chats"}.` : "You have no saved chats."}>
        <div className="flex flex-wrap gap-3">
          <button type="button" disabled={!count} onClick={() => update(() => ({ chats: [] }))} className={GHOST}>Delete all chats</button>
          <button type="button" onClick={() => { update(() => ({ signedIn: false })); go("home"); }} className={GHOST}>Sign out</button>
        </div>
      </Section>
    </Page>
  );
}
