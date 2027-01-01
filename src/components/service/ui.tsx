import Image from "next/image";
import { SERVICE } from "@/lib/project-data";

export const FOCUS =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[var(--accent)]";
export const PRIMARY = `inline-flex min-h-11 items-center justify-center rounded-full bg-[var(--accent)] px-5 py-2 text-sm font-semibold text-white hover:brightness-90 disabled:opacity-40 ${FOCUS}`;
export const GHOST = `inline-flex min-h-11 items-center justify-center rounded-full border border-stone-300 bg-white px-5 py-2 text-sm font-semibold text-stone-800 hover:bg-stone-100 disabled:opacity-40 ${FOCUS}`;
export const FIELD = `min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-base text-stone-900 placeholder:text-stone-500 ${FOCUS}`;

/** The logo. A town that gives the service a name of its own gets that name beside the mark */
export function Logo({ name, large = false }: { name: string; large?: boolean }) {
  if (name === SERVICE) {
    return <span className="block shrink-0"><Image src="/public-ai-uk-logo.svg" alt="" width={649} height={110} priority className={large ? "h-10 w-auto" : "h-7 w-auto"} /><span className="sr-only">{name}</span></span>;
  }
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <Image src="/logo-mark.png" alt="" width={600} height={551} priority className={large ? "h-10 w-auto" : "h-7 w-auto"} />
      <span className={`truncate font-semibold tracking-tight text-stone-900 ${large ? "text-2xl" : "text-lg"}`}>{name}</span>
    </span>
  );
}

export function Page({ title, intro, children }: { title: string; intro?: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-2xl space-y-8 px-5 py-6 @3xl:px-8 @3xl:py-10">
      <div className="space-y-2">
        <h1 tabIndex={-1} className="text-2xl font-semibold leading-tight outline-none">{title}</h1>
        {intro && <p className="max-w-prose text-stone-600">{intro}</p>}
      </div>
      {children}
    </div>
  );
}

export function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-lg font-semibold">{title}</h2>
        {hint && <p className="text-sm text-stone-600">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

export const LIST = "divide-y divide-white rounded-xl bg-stone-100 *:first:rounded-t-xl *:last:rounded-b-xl";

/** A part of a page that stays shut until it's wanted */
export function Fold({ title, hint, children, isOpen = false }: { title: string; hint?: string; children: React.ReactNode; isOpen?: boolean }) {
  return (
    <details open={isOpen} className="group border-b border-stone-200">
      <summary className={`flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 rounded-md py-2 [&::-webkit-details-marker]:hidden ${FOCUS}`}>
        <span><span className="block font-semibold">{title}</span>{hint && <span className="block text-sm text-stone-600">{hint}</span>}</span>
        <svg aria-hidden viewBox="0 0 24 24" className="size-5 shrink-0 text-stone-500 group-open:rotate-90" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 6l6 6-6 6" /></svg>
      </summary>
      <div className="space-y-3 pb-6 pt-1">{children}</div>
    </details>
  );
}

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="block text-sm font-semibold text-stone-800">{label}</span>
      {children}
    </label>
  );
}

export function Switch({ label, hint, on, onChange }: { label: string; hint?: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="relative flex min-h-14 cursor-pointer items-center justify-between gap-4 px-4 py-3">
      <span className="min-w-0">
        <span className="block font-semibold">{label}</span>
        {hint && <span className="block text-sm text-stone-600">{hint}</span>}
      </span>
      <input type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.target.checked)} className="peer sr-only scroll-mb-24" />
      <span aria-hidden className="relative h-7 w-12 shrink-0 rounded-full bg-stone-400 transition-colors after:absolute after:left-1 after:top-1 after:size-5 after:rounded-full after:bg-white after:transition-transform peer-checked:bg-[var(--accent)] peer-checked:after:translate-x-5 peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--accent)] peer-focus-visible:ring-offset-2" />
    </label>
  );
}

/** Someone's picture, or their initials when they haven't given one. Their name is always written beside it */
export function Face({ name, photo, size = "large" }: { name: string; photo?: string; size?: "small" | "large" }) {
  const box = size === "small" ? "size-9 text-sm" : "size-20 text-xl";
  if (photo) return <Image src={photo} alt="" width={240} height={240} className={`${box} shrink-0 rounded-full object-cover`} />;
  return (
    <span aria-hidden className={`flex shrink-0 items-center justify-center rounded-full bg-stone-800 font-semibold text-white ${box}`}>
      {name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("") || "?"}
    </span>
  );
}
