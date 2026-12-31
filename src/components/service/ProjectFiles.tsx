"use client";

import { useState } from "react";
import { SERVICE, type Project, type ProjectFile, type Version } from "@/lib/project-data";
import { useChange } from "./Projects";
import { go, newId, useService } from "./store";
import { FIELD, FOCUS, GHOST, LIST, PRIMARY, Section } from "./ui";

const TEXT_BUTTON = `min-h-11 shrink-0 rounded-full px-3 text-sm font-semibold underline underline-offset-4 ${FOCUS}`;

/** Another version of a file, with the paragraphs that were added to it later */
const keepAdded = (text: string[], { added = [] }: ProjectFile) => [...text.slice(0, -1), ...added, ...text.slice(-1)];

/** What changed between two versions, a paragraph at a time */
function Changes({ from, to }: { from: Version; to: Version }) {
  return (
    <div className="space-y-3">
      {from.text.filter((p) => !to.text.includes(p)).map((p) => <del key={p} className="block rounded-lg bg-stone-100 px-3 py-2 text-stone-600"><span className="sr-only">Taken out: </span>{p}</del>)}
      {to.text.map((p, i) => from.text.includes(p) ? <p key={i} className="px-3">{p}</p> : <ins key={i} className="block rounded-lg border-l-4 border-green-700 bg-green-50 px-3 py-2 no-underline"><span className="block text-sm font-semibold text-green-800">New</span>{p}</ins>)}
    </div>
  );
}

function FilePage({ project, file }: { project: Project; file: ProjectFile }) {
  const { state } = useService();
  const change = useChange(project);
  const me = state.people[state.role].name;
  const now = file.versions.at(-1)!;
  const [draft, setDraft] = useState<string | null>(now.text.length === 0 ? "" : null);
  const [view, setView] = useState<"read" | "changes" | "ways">("read");
  const [open, setOpen] = useState<number | null>(null);
  const [comment, setComment] = useState("");
  const [comments, setComments] = useState<{ at: number; text: string }[]>([]);

  const save = (version: Omit<Version, "when">, part: Partial<ProjectFile> = {}) => {
    change((p) => ({
      files: p.files.map((f) => (f.id === file.id ? { ...f, ...part, versions: [...f.versions.filter((v) => v.text.length > 0), { ...version, when: "Just now" }] } : f)),
    }));
    setDraft(null);
    setComments([]);
    setOpen(null);
    setView("read");
  };

  return (
    <div className="space-y-6">
      <div>
        <a href={`#/project/${project.id}/files`} className={`inline-flex min-h-11 items-center rounded-sm text-sm underline underline-offset-4 ${FOCUS}`}>All files</a>
        <h2 className="font-serif text-2xl font-semibold">{file.name}</h2>
        {now.text.length > 0 && <p role="status" className="text-sm text-stone-600">Version {file.versions.length}, by {now.by}, {now.when.toLowerCase() === "just now" ? "just now" : now.when}</p>}
      </div>
      {draft !== null ? (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); const text = draft.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean); if (text.length > 0) save({ by: me, text }, { reworked: undefined, ways: undefined }); }}>
          <textarea autoFocus aria-label={`Text of ${file.name}`} rows={12} value={draft} onChange={(e) => setDraft(e.target.value)} className={FIELD} />
          <div className="flex gap-3"><button type="submit" disabled={!draft.trim()} className={PRIMARY}>Save</button>{now.text.length > 0 && <button type="button" onClick={() => setDraft(null)} className={GHOST}>Cancel</button>}</div>
        </form>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setDraft(now.text.join("\n\n"))} className={GHOST}>Edit</button>
            {file.versions.length > 1 && <button type="button" aria-pressed={view === "changes"} onClick={() => setView(view === "changes" ? "read" : "changes")} className={`${GHOST} aria-pressed:border-stone-800`}>{view === "changes" ? "Hide changes" : "Show changes"}</button>}
            {file.ways && <button type="button" aria-pressed={view === "ways"} onClick={() => setView(view === "ways" ? "read" : "ways")} className={`${GHOST} aria-pressed:border-stone-800`}>{view === "ways" ? "Back to the file" : "Compare other drafts"}</button>}
            <a download={`${file.name}.txt`} href={`data:text/plain;charset=utf-8,${encodeURIComponent(now.text.join("\n\n"))}`} className={GHOST}>Save a copy</a>
          </div>
          {view === "ways" && file.ways ? (
            <ul className="grid gap-3 md:grid-cols-2">
              {file.ways.map((w) => {
                const text = keepAdded(w.text, file);
                return (
                  <li key={w.name} className="flex flex-col gap-3 rounded-2xl border border-stone-200 bg-white p-5">
                    <h3 className="font-semibold">{w.name}</h3>
                    <div className="flex-1 space-y-3">{text.map((p) => <p key={p}>{p}</p>)}</div>
                    <button type="button" onClick={() => save({ by: SERVICE, text })} className={GHOST}>Use this one</button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <article className="space-y-3 rounded-2xl border border-stone-200 bg-white p-5">
              {view === "changes" && file.versions.length > 1 ? <Changes from={file.versions.at(-2)!} to={now} /> : now.text.map((p, i) => (
                <div key={i} className="space-y-2">
                  <div className="flex items-start gap-2">
                    <p className="flex-1 whitespace-pre-wrap [overflow-wrap:anywhere]">{p}</p>
                    {file.reworked && <button type="button" aria-label={`Comment on: ${p.slice(0, 40)}`} aria-expanded={open === i} onClick={() => { setOpen(open === i ? null : i); setComment(""); }} className={`${TEXT_BUTTON} -my-2.5`}>Comment</button>}
                  </div>
                  {comments.filter((c) => c.at === i).map((c) => <p key={c.text} className="rounded-lg bg-stone-100 px-3 py-2 text-sm [overflow-wrap:anywhere]"><strong>You:</strong> {c.text}</p>)}
                  {open === i && (
                    <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (comment.trim()) setComments([...comments, { at: i, text: comment.trim() }]); setComment(""); setOpen(null); }}>
                      <input autoFocus aria-label="Your comment" placeholder="What should change?" value={comment} maxLength={200} onChange={(e) => setComment(e.target.value)} className={FIELD} />
                      <button type="submit" className={GHOST}>Add</button>
                    </form>
                  )}
                </div>
              ))}
            </article>
          )}
          {comments.length > 0 && file.reworked && view === "read" && <button type="button" onClick={() => save({ by: SERVICE, text: keepAdded(file.reworked!, file) }, { reworked: undefined })} className={PRIMARY}>Send {comments.length} {comments.length === 1 ? "comment" : "comments"}</button>}
          {file.versions.length > 1 && (
            <Section title="Earlier versions">
              <ul className={LIST}>
                {file.versions.slice(0, -1).map((v, i) => (
                  <li key={i} className="flex items-center justify-between gap-3 py-1 pl-4 pr-1"><span>Version {i + 1}, by {v.by}, {v.when}</span><button type="button" aria-label={`Go back to version ${i + 1}`} onClick={() => save({ by: me, text: v.text })} className={TEXT_BUTTON}>Go back to this</button></li>
                )).reverse()}
              </ul>
            </Section>
          )}
        </>
      )}
    </div>
  );
}

export function ProjectFiles({ project, fileId }: { project: Project; fileId?: string }) {
  const change = useChange(project);
  const [name, setName] = useState("");
  const file = project.files.find((f) => f.id === fileId);
  if (file) return <FilePage project={project} file={file} />;
  return (
    <>
      {project.files.length === 0 ? <p className="text-stone-600">No files yet. Letters, notes and drafts made in this project are kept here.</p> : (
        <ul className={LIST}>
          {project.files.map((f) => (
            <li key={f.id}><a href={`#/project/${project.id}/files/${f.id}`} className={`block px-4 py-3 hover:bg-stone-50 ${FOCUS}`}><span className="block font-semibold">{f.name}</span><span className="text-sm text-stone-600">{f.versions.at(-1)!.text.length === 0 ? "Empty" : `Version ${f.versions.length}, by ${f.versions.at(-1)!.by}`}</span></a></li>
          ))}
        </ul>
      )}
      <Section title="Write something new">
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            const id = newId();
            change((p) => ({ files: [...p.files, { id, name: name.trim(), versions: [{ by: "", when: "", text: [] }] }] }));
            go(`project/${project.id}/files/${id}`);
          }}
        >
          <input aria-label="Name of the file" placeholder="Name it" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} className={FIELD} />
          <button type="submit" className={GHOST}>Create</button>
        </form>
      </Section>
    </>
  );
}
