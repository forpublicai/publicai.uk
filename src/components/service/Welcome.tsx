"use client";

import { useEffect, useRef, useState } from "react";
import { CONNECTIONS, HOUSEHOLD, lookUp } from "@/lib/connection-data";
import { AREAS } from "@/lib/service-data";
import { go, useService } from "./store";
import { FIELD, Field, FOCUS, GHOST, LIST, Logo, PRIMARY, Switch } from "./ui";

const TITLES = ["About you", "Is this right?", "What should it work with?"];
const BOX = "size-5 shrink-0 accent-stone-900";

/** The first visit: who they are, what is already known, and what to connect */
export function Welcome() {
  const { state, update, shown } = useService();
  const tour = shown?.welcome;
  const saved = state.people[state.role];
  const [step, setStep] = useState(tour?.step ?? 0);
  const [name, setName] = useState(saved.name);
  const [area, setArea] = useState(saved.area);
  const [household, setHousehold] = useState<string[]>(tour?.household ?? []);
  // Off until they say so: it opens records about them
  const [records, setRecords] = useState(Boolean(tour));
  const [wrong, setWrong] = useState<string[]>([]);
  const [chosen, setChosen] = useState<string[]>(state.connected);
  if (tour && tour.chosen !== chosen) setChosen(tour.chosen);
  const heading = useRef<HTMLHeadingElement>(null);
  const first = useRef(step);

  useEffect(() => {
    if (step === first.current) return;
    heading.current?.focus({ preventScroll: true });
    heading.current?.closest("[data-scroll]")?.scrollTo(0, 0);
  }, [step]);

  const found = lookUp(area, household, records);
  const kept = found.filter((f) => !wrong.includes(f.text));
  const useful = new Set(["bins", "streets", "whats-on", "bbc-news", "govuk", ...(household.includes("I look after someone") ? ["surgery", "neighbours"] : []), ...kept.flatMap((f) => f.connection ?? [])]);
  const suggested = CONNECTIONS.filter((c) => (useful.has(c.id) || state.connected.includes(c.id)) && !state.off.includes(c.id));
  const flip = (list: string[], x: string) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);

  const finish = (e: React.FormEvent) => {
    e.preventDefault();
    if (step < 2) return setStep(step + 1);
    update((s) => ({
      welcomed: true,
      connected: chosen,
      memories: [...new Set([...s.memories, ...household.map((h) => h.replace(/^I have/, "Has").replace(/^I rent/, "Rents").replace(/^I own my/, "Owns their").replace(/^I look/, "Looks")), ...kept.map((f) => f.text)])],
      people: { ...s.people, [s.role]: { ...s.people[s.role], name: name.trim() || saved.name, area } },
    }));
    go("home");
  };

  return (
    <div data-scroll className="h-full overflow-y-auto bg-white">
      <form onSubmit={finish} className="mx-auto w-full max-w-xl space-y-8 px-5 py-8 @3xl:py-12">
        <div className="flex items-center justify-between gap-4">
          <Logo name={state.settings.name} />
          <button type="button" onClick={() => { update(() => ({ welcomed: true })); go("home"); }} className={`min-h-11 shrink-0 rounded-full px-3 text-sm font-semibold underline underline-offset-4 ${FOCUS}`}>Skip</button>
        </div>
        <div>
          <p className="text-sm text-stone-600">Step {step + 1} of 3</p>
          <h1 ref={heading} tabIndex={-1} className="text-2xl font-semibold leading-tight outline-none">{TITLES[step]}</h1>
        </div>
        {step === 0 && (
          <>
            <Field label="Name"><input value={name} maxLength={60} autoComplete="off" onChange={(e) => setName(e.target.value)} className={FIELD} /></Field>
            <Field label="Where you live"><select value={area} onChange={(e) => setArea(e.target.value)} className={FIELD}>{AREAS.map((a) => <option key={a}>{a}</option>)}</select></Field>
            <fieldset className="space-y-2">
              <legend className="text-sm font-semibold text-stone-800">Anything that applies to you</legend>
              <div className="flex flex-wrap gap-2">
                {HOUSEHOLD.map((h) => <label key={h} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-stone-300 bg-white px-4 has-checked:border-stone-900 has-checked:ring-1 has-checked:ring-stone-900 has-focus-visible:ring-2"><input type="checkbox" checked={household.includes(h)} onChange={() => setHousehold(flip(household, h))} className={BOX} />{h}</label>)}
              </div>
            </fieldset>
            <div className={LIST}><Switch label="Look me up in council records" hint="So you don't type what the council already knows. You check it all next, and nothing is kept until you do." on={records} onChange={setRecords} /></div>
          </>
        )}
        {step === 1 && (
          <>
            <p className="text-stone-600">Untick anything that&apos;s wrong, or that you&apos;d rather it didn&apos;t remember.</p>
            {[false, true].map((isPublic) => {
              const facts = found.filter((f) => f.isPublic === isPublic);
              return facts.length > 0 && (
                <fieldset key={String(isPublic)} className="space-y-2">
                  <legend className="text-lg font-semibold">{isPublic ? "From public information" : "From council records"}</legend>
                  <div className={LIST}>
                    {facts.map((f) => <label key={f.text} className="flex cursor-pointer items-center gap-4 px-4 py-3"><input type="checkbox" checked={!wrong.includes(f.text)} onChange={() => setWrong(flip(wrong, f.text))} className={BOX} /><span><span className="block font-semibold">{f.text}</span><span className="text-sm text-stone-600">{f.from}</span></span></label>)}
                  </div>
                </fieldset>
              );
            })}
          </>
        )}
        {step === 2 && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3"><p className="flex-1 basis-56 text-stone-600">Chosen for where you live. Each one sees only what it lists.</p><button type="button" onClick={() => setChosen(suggested.map((c) => c.id))} className={GHOST}>Choose all</button></div>
            <div className={LIST}>{suggested.map((c) => <Switch key={c.id} label={c.name} hint={`Sees: ${c.sees.join(", ").toLowerCase()}`} on={chosen.includes(c.id)} onChange={() => setChosen(flip(chosen, c.id))} />)}</div>
          </>
        )}
        <div className="flex gap-3">
          <button type="submit" disabled={!name.trim()} className={PRIMARY}>{step === 2 ? "Finish" : "Continue"}</button>
          {step > 0 && <button type="button" onClick={() => setStep(step - 1)} className={GHOST}>Back</button>}
        </div>
      </form>
    </div>
  );
}
