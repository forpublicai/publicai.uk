"use client";

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { near, WHOLE, type Ask, type Part, type Spot, type StoryMap } from "@/lib/town-data";
import { urgentHelp } from "@/lib/urgent";
import { ask } from "./ChatView";
import { newId, useService } from "./store";
import { Badge, colorOf, LABEL, MINE, On, onMap, PIN, Sign, TownMap } from "./TownMap";
import { FIELD, FOCUS, GHOST, PRIMARY } from "./ui";

const BUBBLE = "M5 2h22a4 4 0 0 1 4 4v13a4 4 0 0 1-4 4h-7l-4 7-4-7H5a4 4 0 0 1-4-4V6a4 4 0 0 1 4-4z";
const DOTS = "M9.5 12.5h.01M16 12.5h.01M22.5 12.5h.01";
/** Over open ground the pointer is a comment, as that is what pressing there makes. Its point is where it goes */
const SPEAK = `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><path d="${BUBBLE}" fill="#1c1917" stroke="white" stroke-width="1.5"/><path d="${DOTS}" stroke="white" stroke-width="3.5" stroke-linecap="round"/></svg>`)}") 16 30, crosshair`;

const CLOSEST = 4;
const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));
/** As much of the sheet as a map of this shape can show */
const widest = (shape: number) => Math.min(WHOLE[2], WHOLE[3] / shape);
/** A part of the sheet of this width, around this point of it, which stays `at` the same place in the window */
function partAround([x, y]: Spot, width: number, shape: number, at: Spot = [0.5, 0.5]): Part {
  const w = clamp(width, WHOLE[2] / CLOSEST, widest(shape));
  const h = w * shape;
  return [clamp(x - at[0] * w, 0, WHOLE[2] - w), clamp(y - at[1] * h, 0, WHOLE[3] - h), w, h];
}

function Bubble({ isMine }: { isMine?: boolean }) {
  return (
    <svg aria-hidden viewBox="0 0 32 32" className="h-7 w-auto origin-bottom drop-shadow-md transition-[scale] group-hover:scale-115 group-aria-pressed:scale-125">
      <path d={BUBBLE} fill={isMine ? "var(--accent)" : "white"} stroke={isMine ? "white" : "#57534e"} strokeWidth="1.8" />
      <path d={DOTS} stroke={isMine ? "white" : "#44403c"} strokeWidth="3.5" strokeLinecap="round" />
    </svg>
  );
}

const TOOL = `flex size-11 cursor-pointer items-center justify-center bg-white text-stone-900 hover:bg-stone-100 disabled:cursor-default disabled:text-stone-400 ${FOCUS}`;
const Tool = ({ name, d, ...rest }: { name: string; d: string } & React.ComponentProps<"button">) => (
  <button type="button" aria-label={name} title={name} className={TOOL} {...rest}>
    <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
  </button>
);

type Open = { place: string } | { ask: string } | { draft: Spot };

interface Shows {
  label: string;
  /** What it starts on. Without one it is the whole town, on a page of its own */
  start?: Part;
  /** What it says under it */
  caption?: React.ReactNode;
  street?: StoryMap["street"];
  hasReports?: boolean;
  /** A project whose own pin is left out, as the map is about it */
  project?: string;
  /** Places to keep clear of other pins */
  spots?: Spot[];
  /** More to put on it */
  marks?: (part: Part) => React.ReactNode;
}

/** The map, wherever it is: what is going on, and where. Pressing anywhere else asks about that spot */
function LiveMap({ label, start, caption, street, hasReports, project, spots = [], marks }: Shows) {
  const isPage = !start;
  const shape = start ? start[3] / start[2] : WHOLE[3] / WHOLE[2];
  const service = useService();
  const { state, update } = service;
  const places = onMap(state).filter((p) => (!project || p.project !== project) && !spots.some(([x, y]) => Math.hypot(p.spot[0] - x, p.spot[1] - y) < 60));
  const [open, setOpen] = useState<Open>({ place: "" });
  const [text, setText] = useState("");
  const [part, setPart] = useState<Part>(start ?? WHOLE);
  const [isDragged, setDragged] = useState(false);
  const sheet = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLInputElement>(null);
  const frame = useRef(0);
  const isMoved = useRef(false);
  const press = useRef<{ x: number; y: number; part: Part } | null>(null);

  const draft = "draft" in open ? open.draft : undefined;
  const asked: Ask | undefined = "ask" in open ? state.asks.find((a) => a.id === open.ask) : undefined;
  const place = draft || asked ? undefined : places.find((p) => "place" in open && p.name === open.place) ?? (isPage ? places[0] : undefined);
  const isWhole = part[2] > widest(shape) - 0.5;

  const glide = (to: Part) => {
    cancelAnimationFrame(frame.current);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return setPart(to);
    const from = part;
    let began = 0;
    const step = (ms: number) => {
      began ||= ms;
      const n = clamp((ms - began) / 220, 0, 1);
      const eased = 1 - (1 - n) ** 3;
      setPart(n === 1 ? to : (from.map((v, i) => v + (to[i] - v) * eased) as Part));
      if (n < 1) frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
  };
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  const zoom = (by: number) => glide(partAround(draft ?? asked?.spot ?? [part[0] + part[2] / 2, part[1] + part[3] / 2], part[2] / by, shape));

  /** How far across and down the sheet something is, from 0 to 1 */
  const within = (e: { clientX: number; clientY: number }): Spot => {
    const area = sheet.current!.getBoundingClientRect();
    return [(e.clientX - area.left) / area.width, (e.clientY - area.top) / area.height];
  };

  // Pinching a trackpad, or Ctrl and the wheel. The wheel alone still scrolls the page
  useEffect(() => {
    const on = sheet.current!;
    const turn = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      cancelAnimationFrame(frame.current);
      const area = on.getBoundingClientRect();
      const at: Spot = [(e.clientX - area.left) / area.width, (e.clientY - area.top) / area.height];
      setPart((p) => partAround([p[0] + at[0] * p[2], p[1] + at[1] * p[3]], p[2] * Math.exp(clamp(e.deltaY, -50, 50) * 0.01), shape, at));
    };
    on.addEventListener("wheel", turn, { passive: false });
    return () => on.removeEventListener("wheel", turn);
  }, [shape]);

  const startDraft = (spot: Spot) => {
    const [x, y]: Spot = [clamp(spot[0], 8, WHOLE[2] - 8), clamp(spot[1], 24, WHOLE[3] - 8)];
    setOpen({ draft: [x, y] });
    // The map follows a marker that the arrow keys take past its edge
    const [left, top, w, h] = part;
    if (x < left + w * 0.1 || x > left + w * 0.9 || y < top + h * 0.15 || y > top + h * 0.9) setPart(partAround([x, y], w, shape));
  };
  const cancel = () => {
    setText("");
    setOpen({ place: "" });
  };
  const ground = {
    onPointerDown: (e: React.PointerEvent) => {
      // A press that began on a pin asks nothing, wherever it ends
      isMoved.current = Boolean((e.target as Element).closest("button"));
      if (e.button !== 0 || isMoved.current) return;
      cancelAnimationFrame(frame.current);
      press.current = { x: e.clientX, y: e.clientY, part };
    },
    onPointerMove: (e: React.PointerEvent) => {
      const from = press.current;
      if (!from) return;
      const [dx, dy] = [e.clientX - from.x, e.clientY - from.y];
      if (!isMoved.current && Math.hypot(dx, dy) < 5) return;
      if (!isMoved.current) {
        isMoved.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        setDragged(true);
      }
      const area = sheet.current!.getBoundingClientRect();
      const [x, y, w, h] = from.part;
      setPart([clamp(x - (dx / area.width) * w, 0, WHOLE[2] - w), clamp(y - (dy / area.height) * h, 0, WHOLE[3] - h), w, h]);
    },
    onPointerUp: () => {
      press.current = null;
      setDragged(false);
    },
    // After the press has moved the focus, so that it ends up in the box and a phone shows its keyboard
    onClick: (e: React.MouseEvent) => {
      if (isMoved.current || (e.target as Element).closest("button")) return;
      const [x, y] = within(e);
      flushSync(() => setOpen({ draft: [clamp(part[0] + x * part[2], 8, WHOLE[2] - 8), clamp(part[1] + y * part[3], 24, WHOLE[3] - 8)] }));
      box.current?.focus();
    },
    onPointerCancel: () => {
      press.current = null;
      setDragged(false);
    },
  };

  const question = () => {
    if (text.trim() && draft) ask(service, `Near ${near(draft)}: ${text.trim()}`, {});
  };
  const request = (e: React.FormEvent) => {
    e.preventDefault();
    const said = text.trim();
    if (!said || !draft) return;
    // Someone in danger gets help, and what they said is not put on a public map
    if (urgentHelp(said)) return question();
    const id = newId();
    update((s) => ({ asks: [...s.asks, { id, spot: draft, text: said, backers: 0 }], asked: [...s.asked, id] }));
    setText("");
    setOpen({ ask: id });
  };
  const isMine = (a: Ask) => state.asked.includes(a.id);
  const isBacked = asked && state.backed.includes(asked.id);
  const PANEL = "flex shrink-0 flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-stone-200 px-5 py-3";

  const tools = (
    <div className={`flex shrink-0 overflow-hidden rounded-lg border border-stone-300 ${isPage ? "divide-stone-200 shadow-md shadow-stone-900/15 @lg:flex-col @lg:divide-y @max-lg:divide-x" : "divide-x divide-stone-200"}`}>
      <Tool name="Zoom in" d="M12 5v14M5 12h14" disabled={part[2] <= WHOLE[2] / CLOSEST + 0.5} onClick={() => zoom(1.6)} />
      <Tool name="Zoom out" d="M5 12h14" disabled={isWhole} onClick={() => zoom(1 / 1.6)} />
      {/* The way in from the keyboard, too */}
      <Tool name="Ask about a spot" d="M4 5h16v11h-5l-3 4-3-4H4zM12 8v5M9.5 10.5h5" onClick={() => startDraft(isWhole ? MINE(state) ?? [320, 210] : [part[0] + part[2] / 2, part[1] + part[3] / 2])} />
    </div>
  );

  return (
    <div className={`@container flex flex-col ${isPage ? "h-full min-h-80 @max-3xl:overflow-y-auto" : ""}`}>
      {isPage && <h1 className="sr-only">{label}</h1>}
      {/* Fills the space, with the edges of the town cut off, but never so far that a place on it is lost */}
      <div className={`relative overflow-hidden ${isPage ? "[container-type:size] max-h-[calc(112cqw*420/640)] min-h-0 flex-1 @max-lg:h-[calc(112cqw*420/640)] @max-lg:flex-none" : ""}`}>
        <div
          ref={sheet}
          data-ground
          {...ground}
          style={{ cursor: isDragged ? "grabbing" : SPEAK, touchAction: isWhole || !isPage ? "pan-y" : "none" }}
          className={`select-none ${isPage ? "absolute left-1/2 top-1/2 w-[max(100cqw,calc(100cqh*640/420))] -translate-x-1/2 -translate-y-1/2" : ""}`}
        >
          <TownMap label={label} street={street} hasReports={hasReports} part={part} isClose={part[2] < WHOLE[2] * 0.7}>
            {state.asks.map((a) => (
              <On key={a.id} spot={a.spot} part={part}>
                <button type="button" aria-label={`Request near ${near(a.spot)}`} aria-pressed={a === asked} onClick={() => setOpen({ ask: a.id })} className={`group relative flex h-9 w-9 -translate-y-1/2 cursor-pointer items-end justify-center rounded-lg hover:z-20 aria-pressed:z-10 ${FOCUS}`}>
                  <Bubble isMine={isMine(a)} />
                  {a !== asked && <span aria-hidden className="pointer-events-none absolute left-1/2 top-full hidden w-44 -translate-x-1/2 bg-white px-2.5 py-1.5 text-left text-xs leading-snug text-stone-900 shadow-lg shadow-stone-900/25 @lg:group-hover:block">{a.text}</span>}
                </button>
              </On>
            ))}
            {places.map((p) => (
              <On key={p.name} spot={p.spot} part={part}>
                {/* The point of the pin is on the place, and its name is under that */}
                <button type="button" aria-label={p.name} aria-pressed={p === place} onClick={() => setOpen({ place: p.name })} className={`group relative flex size-11 -translate-y-1/2 cursor-pointer items-end justify-center rounded-full aria-pressed:z-10 ${FOCUS}`}>
                  <svg aria-hidden viewBox="0 0 32 40" className="h-9 w-auto origin-bottom drop-shadow-md transition-[scale] group-hover:scale-110 group-aria-pressed:scale-130">
                    <path d="M16 39C8.5 30.5 2 23.5 2 15.5a14 14 0 1 1 28 0c0 8-6.5 15-14 23.5z" fill={colorOf(p)} stroke="white" strokeWidth="2" />
                    <g transform="translate(7.5 7) scale(.708)"><Sign icon={p.icon} /></g>
                  </svg>
                  <span aria-hidden className={`pointer-events-none absolute left-1/2 top-full -translate-x-1/2 ${LABEL}`}>{p.short}</span>
                </button>
              </On>
            ))}
            {marks?.(part)}
            {draft && (
              <On spot={draft} part={part}>
                <button
                  type="button"
                  aria-label={`Near ${near(draft)}. The arrow keys move it`}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") return cancel();
                    const by = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }[e.key];
                    if (!by) return;
                    e.preventDefault();
                    startDraft([draft[0] + by[0], draft[1] + by[1]]);
                  }}
                  className={`relative z-20 flex h-9 w-9 -translate-y-1/2 cursor-pointer items-end justify-center rounded-lg ${FOCUS}`}
                ><Bubble isMine /></button>
              </On>
            )}
          </TownMap>
        </div>
        {isPage && <div className="absolute right-3 top-3 @max-lg:bottom-2 @max-lg:right-2 @max-lg:top-auto">{tools}</div>}
      </div>
      {/* Beside an answer it is small, so nothing may cover it */}
      {!isPage && (
        <div className="flex items-center justify-between gap-3 border-t border-stone-200 py-2 pl-4 pr-2 text-sm text-stone-600">
          <div className="min-w-0">{caption}</div>
          {tools}
        </div>
      )}
      {draft && (
        <form onSubmit={request} onKeyDown={(e) => e.key === "Escape" && cancel()} className={PANEL}>
          <label className="min-w-0 flex-1 basis-64">
            <strong className="mb-1 block">Near {near(draft)}</strong>
            <input ref={box} autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="Ask something, or ask for something" autoComplete="off" className={FIELD} />
          </label>
          <span className="flex flex-wrap items-center gap-2 self-end">
            <button type="submit" disabled={!text.trim()} className={PRIMARY}>Make a request</button>
            <button type="button" disabled={!text.trim()} onClick={question} className={`${GHOST} disabled:opacity-40`}>Ask a question</button>
            <button type="button" onClick={cancel} className={`min-h-11 rounded-full px-2 text-sm font-semibold text-stone-700 underline underline-offset-4 ${FOCUS}`}>Cancel</button>
          </span>
        </form>
      )}
      {asked && (
        <div role="status" className={PANEL}>
          <p className="min-w-0 flex-1 basis-40">
            <strong className="block">{isMine(asked) ? "Your request" : "A request"} near {near(asked.spot)}</strong>
            <span className="block">&ldquo;{asked.text}&rdquo;</span>
            <span className="text-sm text-stone-600">{isMine(asked) ? "It's with the council, and on the map without your name." : isBacked ? `You and ${asked.backers} others want this.` : `${asked.backers} people want this.`}</span>
          </p>
          {isMine(asked) ? (
            <button type="button" onClick={() => { update((s) => ({ asks: s.asks.filter((a) => a.id !== asked.id), asked: s.asked.filter((id) => id !== asked.id) })); setOpen({ place: "" }); }} className={GHOST}>Take it back</button>
          ) : (
            <button type="button" aria-pressed={isBacked} onClick={() => update((s) => ({ backed: isBacked ? s.backed.filter((id) => id !== asked.id) : [...s.backed, asked.id] }))} className={isBacked ? GHOST : PRIMARY}>Me too</button>
          )}
        </div>
      )}
      {place && (
        <div role="status" className={PANEL}>
          <p className="min-w-0 flex-1 basis-40"><strong className="block">{place.name}</strong><span className="text-stone-600">{place.text}</span></p>
          <a href={`#/${place.place}`} className={PRIMARY}>{place.link}</a>
        </div>
      )}
      {/* A narrow window has room under the map for the rest of them */}
      {isPage && <ul className="border-t border-stone-200 px-3 py-2 @lg:hidden">
        {places.filter((p) => p !== place).map((p) => (
          <li key={p.name}>
            <a href={`#/${p.place}`} className={`flex min-h-14 items-center gap-3 rounded-lg px-2 py-2 hover:bg-stone-100 ${FOCUS}`}>
              <Badge place={p} size="size-9" />
              <span className="min-w-0"><span className="block font-semibold leading-tight">{p.name}</span><span className="block text-sm leading-snug text-stone-600">{p.text}</span></span>
            </a>
          </li>
        ))}
      </ul>}
    </div>
  );
}

export const MapPage = () => <LiveMap label="Map of Samplebury" />;

const FRAME = "overflow-hidden rounded-xl border border-stone-200";

/** A map that goes with an answer or a project */
export const MapFigure = ({ map: { part, caption, ...map } }: { map: StoryMap }) => (
  <div lang="en" className={FRAME}><LiveMap label={caption} start={part} caption={caption} {...map} /></div>
);

/** The places a question is about, numbered as its answers are */
export const ChoiceMap = ({ project, part, spots, chosen, onChoose }: { project: string; part: Part; spots: Spot[]; chosen?: number; onChoose: (i: number) => void }) => (
  <div className={FRAME}>
    <LiveMap
      label="Where each of the answers is"
      start={part}
      caption="Choose here or from the list."
      project={project}
      spots={spots}
      marks={(now) => spots.map((spot, i) => (
        <On key={i} spot={spot} part={now}>
          {/* The answers under the map do the same, from the keyboard too */}
          <button type="button" tabIndex={-1} aria-hidden onClick={() => onChoose(i)} className="relative z-10 flex size-11 cursor-pointer items-center justify-center">
            <span className={`${PIN} size-8 text-sm font-bold ${chosen === i ? "bg-[var(--accent)] text-white" : "bg-white text-stone-900"}`}>{i + 1}</span>
          </button>
        </On>
      ))}
    />
  </div>
);

/** What is near them, on the home page */
export const NearMap = () => (
  <div className={FRAME}>
    <LiveMap label="Near you" start={[50, 96, 560, 250]} caption={<a href="#/map" className={`inline-flex min-h-11 items-center rounded-sm underline underline-offset-4 ${FOCUS}`}>Open the map</a>} />
  </div>
);
