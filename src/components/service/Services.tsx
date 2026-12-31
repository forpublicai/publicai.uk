"use client";

import { useState } from "react";
import { CONNECTIONS, KINDS, type Action, type Connection } from "@/lib/connection-data";
import { ask } from "./ChatView";
import { newId, useService } from "./store";
import { FIELD, Field, FOCUS, Fold, GHOST, LIST, Page, PRIMARY, Section } from "./ui";

/** Every service that can be connected */
export function Services() {
  const { state, update } = useService();
  const [text, setText] = useState("");
  const [wish, setWish] = useState("");
  const [isAsked, setAsked] = useState(false);
  const wanted = text.trim().toLowerCase();
  const shown = CONNECTIONS.filter((c) => !state.off.includes(c.id) && `${c.name} ${c.by} ${c.summary}`.toLowerCase().includes(wanted));
  return (
    <Page title="Services" intro="Connect the ones you use. Each sees only what it lists.">
      <input type="search" aria-label="Search services" placeholder="Search" value={text} onChange={(e) => setText(e.target.value)} className={FIELD} />
      {shown.length === 0 && <p role="status" className="text-stone-600">Nothing matches that.</p>}
      {KINDS.map((k) => {
        const here = shown.filter((c) => c.kind === k);
        return here.length > 0 && (
          <Section key={k} title={k}>
            <ul className={LIST}>
              {here.map((c) => (
                <li key={c.id}>
                  <a href={`#/services/${c.id}`} className={`flex items-center justify-between gap-4 rounded-[inherit] px-4 py-3 hover:bg-stone-200/60 ${FOCUS}`}>
                    <span><span className="block font-semibold">{c.name}</span><span className="block text-sm text-stone-600">{c.summary}</span></span>
                    {state.connected.includes(c.id) && <span className="shrink-0 text-sm text-green-800">Connected</span>}
                  </a>
                </li>
              ))}
            </ul>
          </Section>
        );
      })}
      <Section title="Something missing?">
        {isAsked ? <p role="status">Thanks. An administrator will see that.</p> : (
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (!wish.trim()) return; update((s) => ({ wanted: [wish.trim(), ...s.wanted] })); setAsked(true); }}>
            <input aria-label="A service you'd like" placeholder="A service you'd like" value={wish} maxLength={120} onChange={(e) => setWish(e.target.value)} className={FIELD} />
            <button type="submit" className={GHOST}>Ask for it</button>
          </form>
        )}
      </Section>
    </Page>
  );
}

function ActionForm({ connection, action, isOpen }: { connection: Connection; action: Action; isOpen: boolean }) {
  const { update } = useService();
  const { label, options } = action.field;
  const [value, setValue] = useState(options?.[0] ?? "");
  return (
    <Fold title={action.name} isOpen={isOpen}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!value.trim()) return;
          const id = newId();
          update((s) => ({
            requests: [{ id, connection: connection.id, title: action.sent, detail: value.trim() }, ...s.requests],
            inbox: [{ id, title: connection.name, text: `${action.sent}: ${value.trim()}. You'll hear here when they reply.`, when: "Just now", place: `services/${connection.id}`, unread: true }, ...s.inbox],
          }));
          if (!options) setValue("");
        }}
      >
        <Field label={label}>
          {options ? <select value={value} onChange={(e) => setValue(e.target.value)} className={FIELD}>{options.map((o) => <option key={o}>{o}</option>)}</select> : <textarea rows={2} maxLength={400} value={value} onChange={(e) => setValue(e.target.value)} className={FIELD} />}
        </Field>
        <p className="text-sm text-stone-600">This goes to {connection.by}.</p>
        <button type="submit" disabled={!value.trim()} className={PRIMARY}>Send</button>
      </form>
    </Fold>
  );
}

export function ServicePage({ connection, actionId }: { connection: Connection; actionId?: string }) {
  const service = useService();
  const { state, update } = service;
  const isConnected = state.connected.includes(connection.id);
  const requests = state.requests.filter((r) => r.connection === connection.id);
  const toggle = () => update((s) => ({ connected: isConnected ? s.connected.filter((id) => id !== connection.id) : [...s.connected, connection.id] }));
  return (
    <Page title={connection.name} intro={connection.summary}>
      <div className="flex flex-wrap items-center justify-between gap-4 border-y border-stone-200 py-3">
        <p role="status" className="text-sm text-stone-600">{connection.by}{isConnected && <span className="font-semibold text-green-800"> · Connected</span>}</p>
        <div className="flex flex-wrap gap-2">
          {connection.link && <a href={connection.link} target="_blank" rel="noreferrer" className={GHOST}>Open their site</a>}
          <button type="button" onClick={toggle} className={isConnected ? GHOST : PRIMARY}>{isConnected ? "Disconnect" : "Connect"}</button>
        </div>
      </div>
      <Section title="What it sees"><ul className="list-disc space-y-1 pl-5">{connection.sees.map((x) => <li key={x}>{x}</li>)}</ul></Section>
      {requests.length > 0 && (
        <Section title="What you've asked for">
          <ul className={LIST}>{requests.map((r) => <li key={r.id} className="flex items-center justify-between gap-4 px-4 py-3"><span className="min-w-0 [overflow-wrap:anywhere]"><span className="block font-semibold">{r.title}</span><span className="text-stone-600">{r.detail}</span></span><span className="shrink-0 text-sm text-stone-600">Sent</span></li>)}</ul>
        </Section>
      )}
      {connection.actions.length > 0 && (
        <Section title="What it can do" hint={isConnected ? "Nothing is sent until you press Send." : "Connect it to use these."}>
          {isConnected ? <div>{connection.actions.map((a) => <ActionForm key={a.id} connection={connection} action={a} isOpen={a.id === actionId} />)}</div> : <ul className={LIST}>{connection.actions.map((a) => <li key={a.id} className="px-4 py-3">{a.name}</li>)}</ul>}
        </Section>
      )}
      {connection.answers.length > 0 && (
        <Section title="What you can ask">
          <ul className="flex flex-wrap gap-2">{connection.answers.map((a) => <li key={a.example}><button type="button" onClick={() => ask(service, a.example, {})} className={GHOST}>{a.example}</button></li>)}</ul>
        </Section>
      )}
    </Page>
  );
}
