"use client";

import { useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { CHAPTERS, chapterStart, filled, LENGTH, OPENING, OPENING_HOLD, sceneAt, SCENES, STARTS, type Chapter } from "./tour-data";

// Plays the tour over the service's window. Where it has got to is one number, the seconds so far, and
// everything else follows from that: the scene, what is typed, the pointer and the scrolling. So the
// slider can move either way, and nothing has to be undone.

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stone-900";
const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
const ease = (x: number) => { const c = Math.min(1, Math.max(0, x)); return c * c * (3 - 2 * c); };

/** Finds something in the window by its name, if it can be seen */
function named(root: Element, name: string) {
  const all = [...root.querySelectorAll<HTMLElement>("button, a, label")].filter((e) => e.offsetParent !== null);
  const label = (e: HTMLElement) => e.getAttribute("aria-label") ?? e.textContent?.trim() ?? "";
  return all.find((e) => label(e) === name) ?? all.find((e) => e.textContent?.includes(name));
}

function scrollerOf(element: Element | null | undefined, root: Element) {
  for (let e = element?.parentElement; e && root.contains(e); e = e.parentElement) {
    if (e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY)) return e;
  }
}

/** In a chat: the new question glides to the top, and then the end of its answer stays in sight while it is written */
function follow(root: Element, now: { t: number; at: number; followed: number }, into: number, seconds: number, since: number, isStill: boolean) {
  const log = root.querySelector("[role=log]");
  const list = log?.parentElement;
  const question = log?.querySelector("[data-last-question]");
  if (!list || !question || !log.lastElementChild) return;
  // Stopped here, it stays as it is
  if (!since && now.followed === now.t) return;
  const top = list.getBoundingClientRect().top;
  const start = list.scrollTop + question.getBoundingClientRect().top - top - 16;
  const end = Math.max(start, list.scrollTop + log.lastElementChild.getBoundingClientRect().bottom - top - list.clientHeight + 28);
  if (!since || isStill) {
    list.scrollTop = start + (end - start) * (isStill ? Number(into > seconds / 4) : ease((into / seconds - 0.25) / 0.5));
    now.at = list.scrollTop;
    return;
  }
  // It gains speed and slows down, and a picture that appears all at once doesn't make it jump
  const from = now.at < 0 ? list.scrollTop : now.at;
  const gap = end - from;
  now.at = from + Math.sign(gap) * Math.min(Math.abs(gap) * (1 - Math.exp(-5 * since)), 420 * Math.min(1, into / 0.5) * since);
  now.followed = now.t;
  list.scrollTop = now.at;
}

/** Puts the pointer and the scrolling where they belong at this moment */
function drawAt(view: React.RefObject<HTMLElement | null>, now: { t: number; scene: number; from: Map<Element, number>; at: number; followed: number }, since = 0) {
  const root = view.current;
  const arrow = root?.querySelector<HTMLElement>("[data-pointer]");
  if (!root || !arrow) return;
  const { t, scene: i } = now;
  const scene = SCENES[i];
  // It fades where it is: moving it here would show it jump
  const rest = () => {
    arrow.style.opacity = "0";
    arrow.removeAttribute("data-pressed");
  };
  // Nothing points at anything while the splash screen stands still
  if (!scene || t === OPENING) return rest();
  const isStill = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const into = t - STARTS[i];
  const target = scene.click ? named(root, scene.click) : undefined;
  const isChat = scene.place.startsWith("chat");
  if (isChat) follow(root, now, into, scene.seconds, since, isStill);
  const aim = scene.shows ? named(root, scene.shows) : target;
  for (const shown of isChat ? [] : new Set([aim, target])) {
    const scroller = scrollerOf(shown, root);
    if (!shown || !scroller) continue;
    const from = now.from.get(scroller) ?? scroller.scrollTop;
    now.from.set(scroller, from);
    const to = scroller.scrollTop + shown.getBoundingClientRect().bottom - scroller.getBoundingClientRect().bottom + 28;
    const part = (into / scene.seconds - 0.25) / 0.5;
    if (to > from) scroller.scrollTop = from + (to - from) * (isStill ? Number(part > 0) : ease(part));
  }
  const left = scene.seconds - into;
  if (!target || left >= 2.2) return rest();
  const box = target.getBoundingClientRect();
  const frame = root.getBoundingClientRect();
  const end = { x: box.left - frame.left + Math.min(box.width / 2, 120), y: box.top - frame.top + box.height / 2 };
  const start = { x: frame.width * 0.62, y: frame.height * 0.45 };
  const part = isStill ? 1 : ease((2 - left) / 1.2);
  // Set once a frame. Hidden first and measured in between, its fade would start again every time
  arrow.style.opacity = String(Math.min(1, Math.max(0, (2.2 - left) / 0.3)));
  arrow.style.transform = `translate(${start.x + (end.x - start.x) * part}px, ${start.y + (end.y - start.y) * part}px)`;
  arrow.toggleAttribute("data-pressed", left < 0.45);
}

/** The tour's own pointer. It goes in the window, and Tour moves it */
export const Pointer = () => (
  <div aria-hidden data-pointer className="group pointer-events-none absolute left-0 top-0 z-20 opacity-0 transition-opacity duration-200">
    <span className="absolute -left-4 -top-4 size-8 rounded-full border-2 border-stone-900 opacity-0 group-data-pressed:opacity-60 motion-safe:transition-[scale,opacity] motion-safe:duration-300 group-data-pressed:scale-125" />
    <svg viewBox="0 0 24 24" className="size-7 drop-shadow-md" fill="#1c1917" stroke="white" strokeWidth="1.5" strokeLinejoin="round"><path d="M1 1l6.5 18 3-7.5L18 8.5z" /></svg>
  </div>
);

export interface TourHandle {
  /** Stops, and leaves the window to whoever wants it */
  stop: () => void;
  watch: (chapter?: string) => void;
  /** Puts the window back to how the page opens */
  rest: () => void;
  /** Plays without sound, behind the opening, until someone chooses */
  preview: () => void;
  /** Goes to a chapter, and carries on playing if it was */
  goTo: (chapter: string) => void;
  /** Moves the slider to a chapter, and leaves the window alone */
  mark: (chapter: string) => void;
}

const COLUMNS = 5;
const TILE = { width: 208, height: 116 };

/** What the slider would go to, over the place it is pointed at. scripts/tour-previews.mjs makes the pictures */
function Peek({ x, t }: { x: string; t: number }) {
  const i = sceneAt(t);
  return (
    <span aria-hidden data-peek className="pointer-events-none absolute bottom-10 z-20 -translate-x-1/2 bg-white p-1.5 text-left shadow-lg shadow-stone-900/25" style={{ left: x }}>
      <span className="block bg-stone-100" style={{ ...TILE, backgroundImage: "url(/tour/previews.webp)", backgroundSize: `${COLUMNS * TILE.width}px auto`, backgroundPosition: `-${(i % COLUMNS) * TILE.width}px -${Math.floor(i / COLUMNS) * TILE.height}px` }} />
      <span className="mt-1 flex justify-between gap-3 px-1 text-sm leading-tight text-stone-900"><strong>{CHAPTERS[SCENES[i].chapter]}</strong><span className="tabular-nums text-stone-600">{clock(t)}</span></span>
    </span>
  );
}

export function Tour({ ref, view, isOn, onScene, onFill, onEnd }: {
  ref: React.Ref<TourHandle>;
  /** The service's window, which has the pointer in it */
  view: React.RefObject<HTMLDivElement | null>;
  /** Whether the window is showing the tour, or what someone did after leaving it */
  isOn: boolean;
  onScene: (index: number, isLive: boolean, isQuiet: boolean) => void;
  onFill: (count: number) => void;
  onEnd: () => void;
}) {
  const [time, setTime] = useState(OPENING);
  const [isPlaying, setPlaying] = useState(false);
  const [isMuted, setMuted] = useState(false);
  // Playing behind the opening, with no sound asked for
  const [isQuiet, setQuiet] = useState(false);
  const [peek, setPeek] = useState<{ x: string; t: number } | null>(null);
  const audio = useRef<HTMLAudioElement>(null);
  // What the next frame needs, kept out of the render
  const at = useRef({ t: OPENING, hold: 0, scene: -1, count: -1, from: new Map<Element, number>(), at: -1, followed: -1, wait: 0, frame: 0, last: 0, isSilent: false, isQuiet: false, wasPlaying: false });

  const draw = useCallback((since?: number) => drawAt(view, at.current, since), [view]);

  const show = useCallback((t: number, isLive: boolean) => {
    const now = at.current;
    now.t = t;
    const i = sceneAt(t);
    if (i !== now.scene) {
      Object.assign(now, { scene: i, from: new Map(), at: -1, count: -1, wait: 6 });
      // Someone who drags the slider into the middle of a scene finds its answer already written
      onScene(i, isLive && t - STARTS[i] < 0.5, now.isQuiet);
    }
    const count = filled(SCENES[i], t - STARTS[i]);
    if (count !== now.count) {
      now.count = count;
      onFill(count);
    }
    setTime(Math.round(t * 10) / 10);
  }, [onScene, onFill]);

  const halt = useCallback(() => {
    cancelAnimationFrame(at.current.frame);
    at.current.frame = 0;
    audio.current?.pause();
    at.current.isQuiet = false;
    setPlaying(false);
    setQuiet(false);
  }, []);

  const play = useCallback((from: number, quietly = false) => {
    const now = at.current;
    const sound = audio.current!;
    cancelAnimationFrame(now.frame);
    now.last = performance.now();
    // So that the scene is put back as it was, if someone has been using the window
    now.scene = -1;
    now.isSilent = now.isQuiet = quietly;
    now.hold = quietly ? OPENING_HOLD : 0;
    show(from, true);
    setPlaying(true);
    setQuiet(quietly);
    if (!quietly) {
      if (sound.error) sound.load();
      sound.currentTime = from;
      sound.play().catch((e: Error) => {
        if (e.name === "AbortError") return;
        // A browser that won't start with sound will often start without it
        sound.muted = true;
        setMuted(true);
        return sound.play().catch((again: Error) => { if (again.name !== "AbortError") now.isSilent = true; });
      });
    } else sound.pause();
    const next = (ms: number) => {
      // Behind the opening it waits while the page is scrolled past it
      const isAway = now.isQuiet && (view.current?.getBoundingClientRect().bottom ?? 0) < 0;
      let since = isAway ? 0 : Math.min(0.25, (ms - now.last) / 1000);
      now.last = ms;
      if (now.hold > 0) {
        now.hold -= since;
        since = 0;
      }
      // The recording keeps the time. Without it, a clock does
      const t = now.isSilent ? now.t + since : Math.max(sound.currentTime, sound.seeking ? now.t : 0);
      if (t >= LENGTH - 0.15 || (!now.isSilent && sound.ended)) {
        if (now.isQuiet) {
          now.t = OPENING;
          now.hold = OPENING_HOLD;
          now.frame = requestAnimationFrame(next);
          return;
        }
        halt();
        setTime(LENGTH);
        now.t = LENGTH;
        onEnd();
        return;
      }
      show(t, true);
      // A new scene needs a moment to appear and settle before it can be scrolled from where it starts
      if (now.wait > 0) now.wait--;
      else draw(since);
      now.frame = requestAnimationFrame(next);
    };
    now.frame = requestAnimationFrame(next);
  }, [show, draw, halt, onEnd, view]);

  // From the splash screen it begins at the beginning, as Helen has not been introduced
  const resume = () => play(at.current.t >= LENGTH - 0.2 || at.current.t === OPENING ? 0 : at.current.t);

  useImperativeHandle(ref, () => ({
    stop: () => {
      halt();
      at.current.scene = -1;
      draw();
    },
    watch: (chapter) => play(chapter ? chapterStart(chapter) ?? 0 : 0),
    rest: () => show(OPENING, false),
    preview: () => play(OPENING, true),
    // Asked of the frame and not of the last render, as it may have been stopped since
    goTo: (chapter) => (at.current.frame ? play(chapterStart(chapter)) : show(chapterStart(chapter), false)),
    mark: (chapter) => {
      at.current.t = chapterStart(chapter);
      setTime(at.current.t);
    },
  }), [halt, play, draw, show]);

  // After a move of the slider, once the window has changed
  useEffect(() => {
    if (isOn && !isPlaying) draw();
  }, [time, isOn, isPlaying, draw]);

  useEffect(() => {
    const now = at.current;
    return () => cancelAnimationFrame(now.frame);
  }, []);

  // A phone that is locked, or showing something else, isn't watching, and the sound would go on without the picture
  useEffect(() => {
    const leave = () => {
      if (document.hidden && at.current.frame && !at.current.isQuiet && window.matchMedia("(width < 48rem)").matches) halt();
    };
    document.addEventListener("visibilitychange", leave);
    return () => document.removeEventListener("visibilitychange", leave);
  }, [halt]);

  const switchSound = () => {
    const now = at.current;
    // Nothing is playing to be heard, as it was never asked for or the browser refused it. A press is what it was waiting for
    if (isPlaying && now.isSilent) {
      audio.current!.muted = false;
      setMuted(false);
      return resume();
    }
    setMuted(!isMuted);
  };
  const letGo = () => {
    if (at.current.wasPlaying) resume();
    at.current.wasPlaying = false;
  };
  const point = (e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType !== "mouse" && e.type !== "pointerdown" && !e.currentTarget.hasPointerCapture(e.pointerId) && !peek) return;
    const box = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - box.left;
    const t = Math.min(LENGTH - 1, Math.max(0, ((x - 8) / (box.width - 16)) * LENGTH));
    setPeek({ x: `clamp(50px, ${Math.round(x)}px, calc(100% + 20px))`, t });
  };
  const chapter = SCENES[sceneAt(time)].chapter;
  const chapters = Object.keys(CHAPTERS) as Chapter[];
  // On a phone there is only room for these while the tour is on
  const away = isOn ? "" : "max-md:hidden";
  const ROUND = `flex size-11 shrink-0 items-center justify-center rounded-full ${FOCUS}`;

  return (
    <>
      <audio ref={audio} src="/tour/narration.mp3" preload="none" muted={isMuted} onError={() => { at.current.isSilent = true; }} />
      <div role="group" aria-label="Tour" data-scenes={JSON.stringify(STARTS.slice(1).concat(LENGTH))} className={`flex min-w-0 items-center gap-1 md:flex-1 md:basis-80 ${isOn ? "max-md:flex-1" : ""}`}>
        <button type="button" aria-label={isPlaying ? "Pause" : "Play"} onClick={() => (isPlaying ? halt() : resume())} className={`${ROUND} bg-stone-900 text-white hover:bg-stone-700 focus-visible:ring-offset-2`}>
          <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="currentColor"><path d={isPlaying ? "M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" : "M8 5v14l11-7z"} /></svg>
        </button>
        <span className={`relative ml-2 flex h-11 min-w-0 flex-1 items-center ${away}`} onPointerMove={point} onPointerDown={point} onPointerLeave={() => setPeek(null)} onPointerCancel={() => setPeek(null)} onPointerUp={(e) => e.pointerType !== "mouse" && setPeek(null)}>
          {peek && <Peek {...peek} />}
          <input
            type="range" min={0} max={Math.floor(LENGTH)} step={0.5} value={Math.min(time, Math.floor(LENGTH))}
            aria-label="Where the tour has got to" aria-valuetext={`${clock(time)}, ${CHAPTERS[chapter]}`}
            onPointerDown={() => { if (isPlaying) { at.current.wasPlaying = true; halt(); } }}
            onPointerUp={letGo} onPointerCancel={letGo}
            onChange={(e) => {
              const t = Number(e.target.value);
              if (isPlaying) return play(t);
              if (!isOn) at.current.scene = -1;
              show(t, false);
            }}
            className={`h-11 w-full cursor-pointer rounded-full accent-stone-900 ${FOCUS}`}
          />
          {/* The chapters, under the slider. The one pointed at stands out */}
          {chapters.map((c, i) => {
            const [start, end] = [chapterStart(c), i + 1 < chapters.length ? chapterStart(chapters[i + 1]) : LENGTH];
            const isPointed = peek && SCENES[sceneAt(peek.t)].chapter === c;
            return <span key={c} aria-hidden className={`pointer-events-none absolute bottom-1.5 h-1 ${isPointed ? "bg-stone-900" : "bg-stone-400"}`} style={{ left: `calc(8px + (100% - 16px) * ${start / LENGTH})`, width: `calc((100% - 16px) * ${(end - start) / LENGTH} - 2px)` }} />;
          })}
        </span>
        <span aria-hidden className="w-20 shrink-0 text-center text-sm tabular-nums text-stone-600 max-md:hidden">{clock(time)} / {clock(LENGTH)}</span>
        <button type="button" aria-label="Sound" aria-pressed={!isMuted && !isQuiet} onClick={switchSound} className={`${ROUND} hover:bg-stone-300/60 ${away}`}>
          <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={`M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z${isMuted || isQuiet ? "M16 9.5l5 5M21 9.5l-5 5" : "M15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"}`} /></svg>
        </button>
      </div>
    </>
  );
}
