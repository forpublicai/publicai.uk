"use client";

import { useState } from "react";
import { go, useService } from "./store";
import { FIELD, FOCUS, GHOST, LIST, Page } from "./ui";

/** Everything that has happened, across the person's projects and the public ones they follow */
export function Inbox() {
  const { state, update } = useService();
  const [isUnreadOnly, setUnreadOnly] = useState(false);
  const isMuted = (project?: string) => state.projects.some((p) => p.id === project && p.muted);
  const items = state.inbox.filter((i) => !isMuted(i.project) && (!isUnreadOnly || i.unread));
  const mark = (id: string | null, unread: boolean) => update((s) => ({ inbox: s.inbox.map((i) => (id === null || i.id === id ? { ...i, unread } : i)) }));
  return (
    <Page title="Inbox" intro="What needs you, and what has changed.">
      <div className="flex flex-wrap gap-3">
        <button type="button" aria-pressed={isUnreadOnly} onClick={() => setUnreadOnly(!isUnreadOnly)} className={`${GHOST} aria-pressed:border-stone-800 aria-pressed:bg-stone-800 aria-pressed:text-white`}>Unread only</button>
        <button type="button" disabled={!items.some((i) => i.unread)} onClick={() => mark(null, false)} className={GHOST}>Mark all as read</button>
      </div>
      {items.length === 0 ? <p className="text-stone-600">Nothing here. You&apos;re up to date.</p> : (
        <ul className={LIST}>
          {items.map((i) => (
            <li key={i.id} className="flex items-center gap-2 pr-2">
              <a href={`#/${i.place}`} onClick={() => mark(i.id, false)} className={`flex min-w-0 flex-1 gap-3 rounded-2xl p-4 hover:bg-stone-50 ${FOCUS}`}>
                <span aria-hidden className={`mt-2 size-2 shrink-0 rounded-full ${i.unread ? "bg-[var(--accent)]" : ""}`} />
                <span className="min-w-0"><span className="block text-sm text-stone-600">{i.unread && <span className="sr-only">Unread. </span>}{i.title} · {i.when}</span><span className={i.unread ? "font-semibold" : ""}>{i.text}</span></span>
              </a>
              <button type="button" aria-label={`${i.unread ? "Mark as read" : "Mark as unread"}: ${i.text}`} onClick={() => mark(i.id, !i.unread)} className={`min-h-11 shrink-0 rounded-full px-3 text-sm underline underline-offset-4 ${FOCUS}`}>{i.unread ? "Mark read" : "Mark unread"}</button>
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}

/** Finds any project, chat, file or page, and goes there */
export function Search({ dialog }: { dialog: React.RefObject<HTMLDialogElement | null> }) {
  const { state } = useService();
  const [text, setText] = useState("");
  const all = [
    ...state.projects.map((p) => ({ kind: "Your project", name: p.name, more: p.purpose, place: `project/${p.id}` })),
    ...state.projects.flatMap((p) => p.files.map((f) => ({ kind: `File in ${p.name}`, name: f.name, more: f.versions.at(-1)!.text.join(" "), place: `project/${p.id}/files/${f.id}` }))),
    ...state.projects.flatMap((p) => p.tasks.map((t) => ({ kind: `Task in ${p.name}`, name: t.title, more: t.detail, place: `project/${p.id}` }))),
    ...state.chats.map((c) => ({ kind: "Your chat", name: c.title, more: c.messages.map((m) => m.text).join(" "), place: `chat/${c.id}` })),
    ...state.publicProjects.map((p) => ({ kind: "Public project", name: p.name, more: p.mission, place: `public/${p.id}` })),
    ...[["New project", "new"], ["Inbox", "inbox"], ["Your profile", "profile"]].map(([name, place]) => ({ kind: "Page", name, more: "", place })),
  ];
  const wanted = text.trim().toLowerCase();
  const inName = all.filter((x) => x.name.toLowerCase().includes(wanted));
  const found = (wanted ? [...inName, ...all.filter((x) => !inName.includes(x) && x.more.toLowerCase().includes(wanted))] : all).slice(0, 8);
  const open = (place: string) => {
    dialog.current?.close();
    go(place);
  };
  return (
    <dialog
      ref={dialog}
      aria-label="Search"
      onClose={() => setText("")}
      onClick={(e) => e.target === dialog.current && dialog.current.close()}
      className="mx-auto mt-[12vh] max-h-[70dvh] w-[calc(100%-2rem)] max-w-xl rounded-2xl bg-white p-0 text-stone-900 shadow-xl backdrop:bg-stone-900/50"
    >
      <form
        className="space-y-3 p-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (found[0]) open(found[0].place);
        }}
      >
        <div className="flex gap-2">
          <input autoFocus type="search" aria-label="Search your projects, chats and files" placeholder="Search your projects, chats and files" value={text} onChange={(e) => setText(e.target.value)} className={FIELD} />
          <button type="button" onClick={() => dialog.current?.close()} className={GHOST}>Close</button>
        </div>
        <ul>
          {found.map((x) => (
            <li key={`${x.kind}-${x.name}-${x.place}`}>
              <button type="button" onClick={() => open(x.place)} className={`min-h-11 w-full rounded-lg px-3 py-2 text-left hover:bg-stone-100 ${FOCUS}`}>
                <span className="block truncate font-semibold">{x.name}</span><span className="block truncate text-sm text-stone-600">{x.kind}</span>
              </button>
            </li>
          ))}
        </ul>
        {found.length === 0 && <p role="status" className="px-3 pb-2 text-stone-600">Nothing matches that.</p>}
      </form>
    </dialog>
  );
}
