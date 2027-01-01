"use client";

import { useState } from "react";
import { homeOf, HOUSES, LANES, NAMES, PARK, RAILWAY, REPORTS, RIVER, STREETS, TOWN, WHOLE, type Part, type Place, type Spot, type StoryMap } from "@/lib/town-data";
import { useService, type State } from "./store";
import { FOCUS, PRIMARY } from "./ui";

const MINE = (s: State) => homeOf(s.people[s.role].area);

/** Puts something on the map, by its place on the sheet. Left out when that isn't in the part that is shown */
function On({ spot: [x, y], part: [left, top, width, height], children }: { spot: Spot; part: Part; children: React.ReactNode }) {
  const at = [(x - left) / width, (y - top) / height];
  if (at.some((n) => n < 0 || n > 1)) return null;
  return <div className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${at[0] * 100}%`, top: `${at[1] * 100}%` }}>{children}</div>;
}

/** The town, or a part of it. What goes on top keeps its size however large the map is */
export function TownMap({ part = WHOLE, label, street, hasReports, children }: { part?: Part; label: string; street?: keyof typeof STREETS; hasReports?: boolean; children?: React.ReactNode }) {
  const { state } = useService();
  const mine = MINE(state);
  const roads = [...LANES, ...Object.values(STREETS)];
  return (
    <div className="relative w-full overflow-hidden bg-[#f1efea]" style={{ aspectRatio: `${part[2]} / ${part[3]}` }}>
      <svg role="img" aria-label={label} viewBox={part.join(" ")} className="absolute inset-0 size-full" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d={PARK} fill="#d9e2cd" />
        <path d={RIVER} stroke="#c5d8e0" strokeWidth="26" />
        {HOUSES.map(([x, y, width, height]) => <rect key={`${x} ${y}`} x={x} y={y} width={width} height={height} rx="1.5" fill="#e0dcd4" />)}
        <path d={RAILWAY} stroke="#b9b4aa" strokeWidth="3" />
        <path d={RAILWAY} stroke="#f1efea" strokeWidth="1.5" strokeDasharray="6 6" strokeLinecap="butt" />
        {roads.map((d) => <path key={d} d={d} stroke="#d8d3ca" strokeWidth={LANES.includes(d) ? 9 : 13} />)}
        {roads.map((d) => <path key={d} d={d} stroke="white" strokeWidth={LANES.includes(d) ? 7 : 11} />)}
        {street && <path d={STREETS[street]} stroke="var(--accent)" strokeOpacity="0.75" strokeWidth="11" />}
        {hasReports && REPORTS.map(([x, y]) => <circle key={x} cx={x} cy={y} r="2.6" fill="var(--accent)" fillOpacity="0.8" stroke="white" strokeWidth="0.7" />)}
      </svg>
      {NAMES.map(([name, ...spot]) => <On key={name} spot={spot} part={part}><span aria-hidden className={`whitespace-nowrap text-xs [text-shadow:0_0_3px_white,0_0_3px_white] ${name === street ? "font-semibold text-stone-900" : "text-stone-600"}`}>{name}</span></On>)}
      {mine && <On spot={mine} part={part}><span className="block rounded-full bg-stone-900 px-2 py-0.5 text-xs font-semibold text-white ring-2 ring-white">You</span></On>}
      {children}
    </div>
  );
}

/** A map that goes with an answer or a project */
export function MapFigure({ map: { part, caption, street, hasReports } }: { map: StoryMap }) {
  return (
    <figure lang="en" className="overflow-hidden rounded-xl border border-stone-200">
      <TownMap part={part} label={caption} street={street} hasReports={hasReports} />
      <figcaption className="px-4 py-2.5 text-sm text-stone-600">{caption}</figcaption>
    </figure>
  );
}

const PIN = "flex items-center justify-center rounded-full ring-2 ring-white shadow-md shadow-stone-900/30";

/** The places a question is about, numbered as its answers are */
export function ChoiceMap({ part, spots, chosen, onChoose }: { part: Part; spots: Spot[]; chosen?: number; onChoose: (i: number) => void }) {
  return (
    <div className="overflow-hidden rounded-xl border border-stone-200">
      <TownMap part={part} label="Where each of the answers is">
        {spots.map((spot, i) => (
          <On key={i} spot={spot} part={part}>
            {/* The answers under the map do the same, from the keyboard too */}
            <button type="button" tabIndex={-1} aria-hidden onClick={() => onChoose(i)} className="flex size-11 items-center justify-center">
              <span className={`${PIN} size-8 text-sm font-bold ${chosen === i ? "bg-[var(--accent)] text-white" : "bg-white text-stone-900"}`}>{i + 1}</span>
            </button>
          </On>
        ))}
      </TownMap>
    </div>
  );
}

const onMap = (s: State) =>
  TOWN.filter((p) => (!p.project || (s.publicProjects.some((x) => x.id === p.project) && !s.paused.includes(p.project))) && (!p.service || !s.off.includes(p.service)));

/** What is going on, and where */
export function MapPage() {
  const { state } = useService();
  const places = onMap(state);
  const [name, setName] = useState("");
  const open: Place | undefined = places.find((p) => p.name === name) ?? places[0];
  return (
    <div className="@container flex h-full min-h-80 flex-col">
      <h1 className="sr-only">Map of Samplebury</h1>
      {/* Fills the space, with the edges of the town cut off, but never so far that a place on it is lost */}
      <div className="[container-type:size] relative max-h-[calc(112cqw*420/640)] min-h-0 flex-1 overflow-hidden">
        <div className="absolute left-1/2 top-1/2 w-[max(100cqw,calc(100cqh*640/420))] -translate-x-1/2 -translate-y-1/2">
          <TownMap label="Map of Samplebury">
            {places.map((p) => (
              <On key={p.name} spot={p.spot} part={WHOLE}>
                <button type="button" aria-label={p.name} aria-pressed={p === open} onClick={() => setName(p.name)} className={`group relative flex size-11 items-center justify-center rounded-full ${FOCUS}`}>
                  <span className={`${PIN} transition-[scale] group-hover:scale-125 group-aria-pressed:scale-150 ${p.project ? "size-5 bg-[var(--accent)]" : "size-4 bg-stone-700"}`} />
                  <span aria-hidden className={`pointer-events-none absolute whitespace-nowrap rounded bg-white/85 px-1.5 text-xs font-semibold text-stone-900 @max-lg:hidden group-aria-pressed:block! ${p.spot[0] > 380 ? "right-9" : "left-9"}`}>{p.name}</span>
                </button>
              </On>
            ))}
          </TownMap>
        </div>
      </div>
      {open && (
        <div role="status" className="flex shrink-0 flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-stone-200 px-5 py-3">
          <p className="min-w-0 flex-1 basis-40"><strong className="block">{open.name}</strong><span className="text-stone-600">{open.text}</span></p>
          <a href={`#/${open.place}`} className={PRIMARY}>{open.link}</a>
        </div>
      )}
    </div>
  );
}

/** A glance at the map, which opens it */
export function MapLink() {
  const { state } = useService();
  const part: Part = [60, 130, 500, 190];
  return (
    <a href="#/map" aria-label="Open the map" className={`block overflow-hidden rounded-xl border border-stone-200 hover:border-stone-400 ${FOCUS}`}>
      <TownMap part={part} label="">
        {onMap(state).map((p) => <On key={p.name} spot={p.spot} part={part}><span className={`${PIN} block size-3.5 ${p.project ? "bg-[var(--accent)]" : "bg-stone-700"}`} /></On>)}
      </TownMap>
    </a>
  );
}
