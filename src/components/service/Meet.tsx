"use client";

import { PEOPLE } from "@/lib/service-data";
import { useService } from "./store";
import { Face, Logo, PRIMARY } from "./ui";

const FACTS = [
  { text: "At work until six", d: "M4 8h16v11H4zM9 8V5h6v3M4 13h16" },
  { text: "Daughter at school", d: "M6 20V10a6 6 0 0 1 12 0v10zM9 20v-5h6v5M10 4V3h4v1" },
  { text: "Mum lives on her own", d: "M4 11l8-7 8 7M6 10v10h12V10M10 20v-5h4v5" },
];

/** Who the tour is about, before they join. Only the tour has it, and each line comes as it is said */
export function Meet({ facts }: { facts: number }) {
  const { state } = useService();
  const { name, photo } = PEOPLE.resident;
  return (
    <div className="flex h-full flex-col items-center overflow-y-auto bg-stone-50 px-5 py-6 text-center md:[@media(height<47rem)]:py-3">
      <div className="my-auto flex w-full max-w-2xl flex-col items-center gap-6 md:[@media(height<47rem)]:gap-3.5">
        <Logo name={state.settings.name} large />
        <div className="flex flex-col items-center gap-2 transition duration-700 starting:translate-y-3 starting:opacity-0 motion-reduce:transition-none">
          <Face name={name} photo={photo} />
          <h1 className="text-3xl font-semibold leading-tight">Welcome, {name.split(" ")[0]}</h1>
        </div>
        <ul className="flex w-full flex-col gap-2 @3xl:flex-row @3xl:gap-3">
          {FACTS.map(({ text, d }, i) => (
            <li key={text} aria-hidden={i >= facts} className={`flex flex-1 items-center gap-3 rounded-xl border border-stone-200 bg-white px-4 py-3 text-left leading-snug transition duration-500 motion-reduce:transition-none @3xl:flex-col @3xl:px-3 @3xl:text-center ${i < facts ? "" : "translate-y-3 opacity-0"}`}>
              <svg aria-hidden viewBox="0 0 24 24" className="size-6 shrink-0 text-[var(--accent)]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
              {text}
            </li>
          ))}
        </ul>
        <button type="button" className={`${PRIMARY} px-8`}>Join</button>
      </div>
    </div>
  );
}
