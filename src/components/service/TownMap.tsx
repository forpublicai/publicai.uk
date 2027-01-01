"use client";

import { BRIDGE, GREENS, homeOf, HOUSES, ICONS, LANDMARKS, LANES, NAMES, PARK, PATH, POND, RAILWAY, REPORTS, RIVER, SIGHTS, STREETS, TOWN, TREES, WHOLE, type Part, type Place, type Spot, type StoryMap } from "@/lib/town-data";
import { useService, type State } from "./store";
import { FOCUS } from "./ui";

export const MINE = (s: State) => homeOf(s.people[s.role].area);

/** Puts something on the map, by its place on the sheet. Left out when that isn't in the part that is shown */
export function On({ spot: [x, y], part: [left, top, width, height], children }: { spot: Spot; part: Part; children: React.ReactNode }) {
  const at = [(x - left) / width, (y - top) / height];
  if (at.some((n) => n < 0 || n > 1)) return null;
  return <div className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${at[0] * 100}%`, top: `${at[1] * 100}%` }}>{children}</div>;
}

/** The name under something on the map */
export const LABEL = "whitespace-nowrap text-xs font-semibold leading-tight text-stone-900 [text-shadow:0_0_2px_white,0_0_2px_white,0_0_4px_white,0_0_4px_white]";

/** Tiles, slate, thatch and paint */
const ROOFS = ["#e9c3ab", "#e6dcc6", "#c9d0d6", "#eed9a2", "#e2cfc4", "#d9c0b2", "#dfe0cf"];

/** The town, or a part of it. What goes on top keeps its size however large the map is */
export function TownMap({ part = WHOLE, label, street, hasReports, isClose, children }: { isClose?: boolean; part?: Part; label: string; street?: keyof typeof STREETS; hasReports?: boolean; children?: React.ReactNode }) {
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
      {SIGHTS.map(([name, x, y, isWideOnly]) => <On key={name} spot={[x, y]} part={part}><span aria-hidden className={`whitespace-nowrap text-xs italic text-stone-700 [text-shadow:0_0_3px_white,0_0_3px_white] ${isWideOnly && !isClose ? "@max-xl:hidden" : ""}`}>{name}</span></On>)}
      {NAMES.map(([name, ...spot]) => <On key={name} spot={spot} part={part}><span aria-hidden className={`whitespace-nowrap text-xs [text-shadow:0_0_3px_white,0_0_3px_white] ${name === street ? "font-semibold text-stone-900" : "text-stone-600"}`}>{name}</span></On>)}
      {mine && (
        <On spot={mine} part={part}>
          <span className="pointer-events-none relative flex size-7 items-center justify-center rounded-full bg-stone-900 shadow-md shadow-stone-900/30 ring-2 ring-white">
            <svg aria-hidden viewBox="0 0 24 24" className="size-4" fill="white"><path d="M12 3.5 2.5 11.5H5V20h5v-5.5h4V20h5v-8.5h2.5z" /></svg>
            <span className={`absolute left-1/2 top-full mt-0.5 -translate-x-1/2 ${LABEL}`}>Home</span>
          </span>
        </On>
      )}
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
export const colorOf = (p: Place) => (p.project ? "var(--accent)" : "#44403c");

export const Sign = ({ icon }: { icon: keyof typeof ICONS }) => <path d={ICONS[icon]} fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />;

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

export const onMap = (s: State) =>
  TOWN.filter((p) => (!p.project || (s.publicProjects.some((x) => x.id === p.project) && !s.paused.includes(p.project))) && (!p.service || !s.off.includes(p.service)));

/** A place's picture in a circle */
export const Badge = ({ place, size, isPin }: { place: Place; size: string; isPin?: boolean }) => (
  <span aria-hidden className={`flex shrink-0 items-center justify-center rounded-full ${size} ${isPin ? PIN : ""}`} style={{ background: colorOf(place) }}>
    <svg viewBox="0 0 24 24" className="size-[58%]"><Sign icon={place.icon} /></svg>
  </span>
);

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
