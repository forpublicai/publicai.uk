"use client";

import Image from "next/image";
import { PEOPLE } from "@/lib/service-data";
import { useService } from "./store";
import { Logo, PRIMARY } from "./ui";

const FACTS = [
  { text: "At work until six", d: "M4 8h16v11H4zM9 8V5h6v3M4 13h16" },
  { text: "Daughter at primary school", d: "M6 20V10a6 6 0 0 1 12 0v10zM9 20v-5h6v5M10 4V3h4v1" },
  { text: "Mum lives on her own", d: "M4 11l8-7 8 7M6 10v10h12V10M10 20v-5h4v5" },
];
/** The narrator's lines about her, and then the card goes */
export const STEPS = FACTS.length + 1;

/**
 * The first screen anyone would see, which knows nobody. Over it, the narrator introduces Helen on a card that is
 * the film's and not the service's: it has the page's own serif, and it is gone before anything is pressed.
 * Only the tour has this. Each line comes as it is said.
 */
export function Meet({ step }: { step: number }) {
  const { state } = useService();
  const { name, photo } = PEOPLE.resident;
  const isGone = step >= STEPS;
  return (
    <div className="relative h-full">
      <div className="flex h-full flex-col items-center justify-center gap-6 overflow-y-auto bg-white px-5 py-6 text-center">
        <Logo name={state.settings.name} large />
        <div className="space-y-2">
          <h1 className="text-3xl font-semibold leading-tight">Welcome</h1>
          <p className="max-w-sm text-lg leading-snug text-balance text-stone-600">Ask a question, sort something out, or see what&apos;s happening near you.</p>
        </div>
        <button type="button" className={`${PRIMARY} w-full max-w-60`}>Join</button>
      </div>
      <div data-card aria-hidden={isGone} className={`pointer-events-none absolute inset-0 flex items-center justify-center bg-stone-900/45 p-5 backdrop-blur-sm transition duration-500 starting:opacity-0 motion-reduce:transition-none ${isGone ? "opacity-0" : ""}`}>
        <div className={`flex w-full max-w-xs flex-col items-center gap-5 bg-white p-6 shadow-2xl transition duration-500 motion-reduce:transition-none @3xl:max-w-xl @3xl:flex-row @3xl:gap-8 @3xl:p-8 ${isGone ? "-translate-y-4" : ""}`}>
          <Image src={photo!} alt="" width={240} height={240} className="size-28 shrink-0 rounded-full object-cover @3xl:size-40" />
          <div className="space-y-4">
            <h2 className="font-serif text-3xl font-semibold leading-tight @max-3xl:text-center">This is {name.split(" ")[0]}</h2>
            <ul className="space-y-3">
              {FACTS.map(({ text, d }, i) => (
                <li key={text} aria-hidden={i >= step} className={`flex items-center gap-3 text-lg leading-snug transition duration-500 motion-reduce:transition-none ${i < step ? "" : "translate-y-2 opacity-0"}`}>
                  <svg aria-hidden viewBox="0 0 24 24" className="size-6 shrink-0 text-stone-500" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
                  {text}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
