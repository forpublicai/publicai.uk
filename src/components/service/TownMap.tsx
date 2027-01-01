"use client";

import { useState } from "react";
import { BRIDGE, GREENS, homeOf, HOUSES, ICONS, LANDMARKS, LANES, NAMES, PARK, PATH, POND, RAILWAY, REPORTS, RIVER, SIGHTS, STREETS, TOWN, TREES, WHOLE, type Part, type Place, type Spot, type StoryMap } from "@/lib/town-data";
import { useService, type State } from "./store";
import { FOCUS, PRIMARY } from "./ui";

const MINE = (s: State) => homeOf(s.people[s.role].area);

/** Puts something on the map, by its place on the sheet. Left out when that isn't in the part that is shown */
function On({ spot: [x, y], part: [left, top, width, height], children }: { spot: Spot; part: Part; children: React.ReactNode }) {
  const at = [(x - left) / width, (y - top) / height];
  if (at.some((n) => n < 0 || n > 1)) return null;
  return <div className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${at[0] * 100}%`, top: `${at[1] * 100}%` }}>{children}</div>;
}

/** Tiles, slate, thatch and paint */
const ROOFS = ["#e9c3ab", "#e6dcc6", "#c9d0d6", "#eed9a2", "#e2cfc4", "#d9c0b2", "#dfe0cf"];

/** The town, or a part of it. What goes on top keeps its size however large the map is */
export function TownMap({ part = WHOLE, label, street, hasReports, children }: { part?: Part; label: string; street?: keyof typeof STREETS; hasReports?: boolean; children?: React.ReactNode }) {
  const { state } = useService();
  const mine = MINE(state);
  const roads = [...LANES, ...Object.values(STREETS)];
  return (
    <div className="relative w-full overflow-hidden bg-[#f3f0e9]" style={{ aspectRatio: `${part[2]} / ${part[3]}` }}>
      <svg role="img" aria-label={label} viewBox={part.join(" ")} className="absolute inset-0 size-full" fill="none" strokeLinecap="round" strokeLinejoin="round">
        {GREENS.map((d) => <path key={d} d={d} fill="#e4e9d5" />)}
        <path d={PARK} fill="#cfe0ba" />
        <path d={RIVER} stroke="#98c3d6" strokeWidth="28" />
        <path d={RIVER} stroke="#b3d6e5" strokeWidth="25" />
        <ellipse cx={POND[0]} cy={POND[1]} rx={POND[2]} ry={POND[3]} fill="#b3d6e5" stroke="#98c3d6" strokeWidth="1.5" />
        <path d={PATH} stroke="#f7f4ea" strokeWidth="3" strokeDasharray="5 4" strokeLinecap="butt" />
        {HOUSES.map(([x, y, width, height], i) => <rect key={`${x} ${y}`} x={x} y={y} width={width} height={height} rx="1.5" fill={ROOFS[(i * 5) % ROOFS.length]} stroke="#1c1917" strokeOpacity="0.14" strokeWidth="0.8" />)}
        {LANDMARKS.map(([x, y, width, height]) => <rect key={`${x} ${y}`} x={x} y={y} width={width} height={height} rx="1.5" fill="#cdbfa9" stroke="#b3a48c" strokeWidth="0.8" />)}
        <path d={RAILWAY} stroke="#b9b4aa" strokeWidth="3" />
        <path d={RAILWAY} stroke="#f3f0e9" strokeWidth="1.5" strokeDasharray="6 6" strokeLinecap="butt" />
        {roads.map((d) => <path key={d} d={d} stroke="#cfc8bb" strokeWidth={LANES.includes(d) ? 9 : 13} />)}
        {roads.map((d) => <path key={d} d={d} stroke="white" strokeWidth={LANES.includes(d) ? 7 : 11} />)}
        {TREES.map(([x, y, r]) => <circle key={`${x} ${y}`} cx={x} cy={y} r={r} fill="#a9c590" stroke="#93b378" strokeWidth="0.8" />)}
        <path d={BRIDGE} stroke="#a08c6e" strokeWidth="3" />
        {street && <path d={STREETS[street]} stroke="var(--accent)" strokeOpacity="0.75" strokeWidth="11" />}
        {hasReports && REPORTS.map(([x, y]) => <circle key={x} cx={x} cy={y} r="2.6" fill="var(--accent)" fillOpacity="0.8" stroke="white" strokeWidth="0.7" />)}
      </svg>
      {SIGHTS.map(([name, x, y, isWideOnly]) => <On key={name} spot={[x, y]} part={part}><span aria-hidden className={`whitespace-nowrap text-xs italic text-stone-700 [text-shadow:0_0_3px_white,0_0_3px_white] ${isWideOnly ? "@max-xl:hidden" : ""}`}>{name}</span></On>)}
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
/** Red where people are being asked something, dark for the rest */
const colorOf = (p: Place) => (p.project ? "var(--accent)" : "#44403c");

const Sign = ({ icon }: { icon: keyof typeof ICONS }) => <path d={ICONS[icon]} fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />;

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

/** A place's picture in a circle */
const Badge = ({ place, size, isPin }: { place: Place; size: string; isPin?: boolean }) => (
  <span aria-hidden className={`flex shrink-0 items-center justify-center rounded-full ${size} ${isPin ? PIN : ""}`} style={{ background: colorOf(place) }}>
    <svg viewBox="0 0 24 24" className="size-[58%]"><Sign icon={place.icon} /></svg>
  </span>
);

/** What is going on, and where */
export function MapPage() {
  const { state } = useService();
  const places = onMap(state);
  const [name, setName] = useState("");
  const open: Place | undefined = places.find((p) => p.name === name) ?? places[0];
  return (
    <div className="@container flex h-full min-h-80 flex-col @max-3xl:overflow-y-auto">
      <h1 className="sr-only">Map of Samplebury</h1>
      {/* Fills the space, with the edges of the town cut off, but never so far that a place on it is lost */}
      <div className="[container-type:size] relative max-h-[calc(112cqw*420/640)] min-h-0 flex-1 overflow-hidden @max-lg:h-[calc(112cqw*420/640)] @max-lg:flex-none">
        <div className="absolute left-1/2 top-1/2 w-[max(100cqw,calc(100cqh*640/420))] -translate-x-1/2 -translate-y-1/2">
          <TownMap label="Map of Samplebury">
            {places.map((p) => (
              <On key={p.name} spot={p.spot} part={WHOLE}>
                {/* The point of the pin is on the place, and its name is under that */}
                <button type="button" aria-label={p.name} aria-pressed={p === open} onClick={() => setName(p.name)} className={`group relative flex size-11 -translate-y-1/2 items-end justify-center rounded-full aria-pressed:z-10 ${FOCUS}`}>
                  <svg aria-hidden viewBox="0 0 32 40" className="h-9 w-auto origin-bottom drop-shadow-md transition-[scale] group-hover:scale-110 group-aria-pressed:scale-130">
                    <path d="M16 39C8.5 30.5 2 23.5 2 15.500a14 14 0 1 1 28 0c0 8-6.5 15-14 23.500z" fill={colorOf(p)} stroke="white" strokeWidth="2" />
                    <g transform="translate(7.5 7) scale(.708)"><Sign icon={p.icon} /></g>
                  </svg>
                  <span aria-hidden className="pointer-events-none absolute left-1/2 top-full -translate-x-1/2 whitespace-nowrap text-xs font-semibold leading-tight text-stone-900 [text-shadow:0_0_2px_white,0_0_2px_white,0_0_4px_white,0_0_4px_white]">{p.short}</span>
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
      {/* A narrow window has room under the map for the rest of them */}
      <ul className="border-t border-stone-200 px-3 py-2 @lg:hidden">
        {places.filter((p) => p !== open).map((p) => (
          <li key={p.name}>
            <a href={`#/${p.place}`} className={`flex min-h-14 items-center gap-3 rounded-lg px-2 py-2 hover:bg-stone-100 ${FOCUS}`}>
              <Badge place={p} size="size-9" />
              <span className="min-w-0"><span className="block font-semibold leading-tight">{p.name}</span><span className="block text-sm leading-snug text-stone-600">{p.text}</span></span>
            </a>
          </li>
        ))}
      </ul>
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
        {onMap(state).map((p) => <On key={p.name} spot={p.spot} part={part}><Badge place={p} size="size-6" isPin /></On>)}
      </TownMap>
    </a>
  );
}
