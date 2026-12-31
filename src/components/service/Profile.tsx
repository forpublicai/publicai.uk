"use client";

import { useState } from "react";
import { AREAS, LANGUAGES } from "@/lib/service-data";
import { go, useService } from "./store";
import { FIELD, Field, FOCUS, GHOST, Initials, LIST, Page, PRIMARY, Section, Switch } from "./ui";

export function Profile() {
  const { state, update } = useService();
  const saved = state.people[state.role];
  const [draft, setDraft] = useState(saved);
  const [isSaved, setSaved] = useState(false);
  const edit = (change: Partial<typeof draft>) => {
    setSaved(false);
    setDraft({ ...draft, ...change });
  };
  const count = state.chats.length;

  return (
    <Page title="Your profile">
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          update((s) => ({ people: { ...s.people, [s.role]: { ...draft, name: draft.name.trim() || saved.name } } }));
          setSaved(true);
        }}
      >
        <div className="flex items-center gap-4">
          <Initials name={saved.name} />
          <p><span className="block text-lg font-semibold">{saved.name}</span><span className="text-stone-600">Signs in with {saved.phone}</span></p>
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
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

      <Section title="What the service remembers" hint="It uses these to answer you, and shows them to nobody else.">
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

      <Section title="Text messages and reading">
        <div className={LIST}>
          <Switch label="When an agent I follow asks something" on={state.notices.agents} onChange={(agents) => update((s) => ({ notices: { ...s.notices, agents } }))} />
          <Switch label="When something I asked for changes" on={state.notices.replies} onChange={(replies) => update((s) => ({ notices: { ...s.notices, replies } }))} />
          <Switch label="A weekly round-up of local news" on={state.notices.news} onChange={(news) => update((s) => ({ notices: { ...s.notices, news } }))} />
          <Switch label="Larger text" on={state.largeText} onChange={(largeText) => update(() => ({ largeText }))} />
        </div>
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
