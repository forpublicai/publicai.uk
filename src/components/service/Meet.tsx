"use client";

import Image from "next/image";
import { PEOPLE } from "@/lib/service-data";
import { SERVICE } from "@/lib/project-data";

const FACTS = [
  { text: "At work until six", d: "M4 8h16v11H4zM9 8V5h6v3M4 13h16" },
  { text: "Daughter at primary school", d: "M6 20V10a6 6 0 0 1 12 0v10zM9 20v-5h6v5M10 4V3h4v1" },
  { text: "Mum lives on her own", d: "M4 11l8-7 8 7M6 10v10h12V10M10 20v-5h4v5" },
];
/** The narrator's lines about her, and then the card goes */
export const STEPS = FACTS.length + 1;

const BUTTON = "min-h-12 flex-1 rounded-full px-6 py-2 font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#a62812]";

/**
 * The first screen anyone would see, which knows nobody. Over it, the narrator introduces Helen on a card that is
 * the film's and not the service's: it has the page's own serif, and it is gone before anything is pressed.
 * Only the tour has this. Each line comes as it is said.
 */
export function Meet({ step }: { step: number }) {
  const { name, photo } = PEOPLE.resident;
  const isGone = step >= STEPS;
  return (
    <div className="relative h-full">
      {/* The people it is for, all made up, in the logo's red so that no one face stands out */}
      <div className="relative isolate flex h-full flex-col items-center gap-8 overflow-hidden bg-linear-to-b from-[#ef3c24] to-[#8a1c0c] px-6 pb-8 pt-10 text-center @3xl:justify-center @3xl:pb-10">
        <div aria-hidden className="absolute inset-0 -z-20 bg-[url(/people/everyone-tall.webp)] bg-cover bg-top opacity-55 mix-blend-multiply @3xl:bg-[url(/people/everyone.webp)]" />
        <div aria-hidden className="absolute inset-0 -z-10 bg-[radial-gradient(closest-side,rgb(176_38_18/.85),rgb(176_38_18/.5)_60%,transparent)]" />
        <h1 className="@max-3xl:my-auto"><Image src="/public-ai-uk-logo-white.svg" alt={SERVICE} width={649} height={110} priority className="h-12 w-auto @3xl:h-16" /></h1>
        <div className="flex w-full max-w-sm flex-col gap-3 @3xl:max-w-md @3xl:flex-row">
          <button type="button" className={`${BUTTON} bg-white text-[#a62812]`}>Join</button>
          <button type="button" className={`${BUTTON} border-2 border-white bg-[#a62812]/60 text-white`}>Log in</button>
        </div>
      </div>
      <div data-card aria-hidden={isGone} className={`pointer-events-none absolute inset-0 flex items-center justify-center bg-stone-900/30 p-5 backdrop-blur-sm transition duration-500 starting:opacity-0 motion-reduce:transition-none ${isGone ? "opacity-0" : ""}`}>
        <div className={`flex w-full max-w-xs flex-col items-center gap-5 rounded-3xl bg-white p-6 shadow-2xl transition duration-500 motion-reduce:transition-none @3xl:max-w-xl @3xl:flex-row @3xl:gap-8 @3xl:p-8 ${isGone ? "-translate-y-4" : ""}`}>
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
