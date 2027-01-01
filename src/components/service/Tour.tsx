"use client";

import { useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { CHAPTERS, chapterStart, filled, LENGTH, sceneAt, SCENES, STARTS, type Chapter } from "./tour-data";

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

/** Puts the pointer and the scrolling where they belong at this moment */
function drawAt(view: React.RefObject<HTMLElement | null>, now: { t: number; scene: number; from: Map<Element, number> }) {
  const root = view.current;
  const arrow = root?.querySelector<HTMLElement>("[data-pointer]");
  if (!root || !arrow) return;
  const { t, scene: i } = now;
  const scene = SCENES[i];
  arrow.style.opacity = "0";
  if (!scene) return;
  const isStill = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const into = t - STARTS[i];
  const target = scene.click ? named(root, scene.click) : undefined;
  const aim = scene.place.startsWith("chat") ? root.querySelector("[role=log]")?.lastElementChild : scene.shows ? named(root, scene.shows) : target;
  for (const shown of new Set([aim, target])) {
    const scroller = scrollerOf(shown, root);
    if (!shown || !scroller) continue;
    const from = now.from.get(scroller) ?? scroller.scrollTop;
    now.from.set(scroller, from);
    const to = scroller.scrollTop + shown.getBoundingClientRect().bottom - scroller.getBoundingClientRect().bottom + 28;
    const part = (into / scene.seconds - 0.25) / 0.5;
    if (to > from) scroller.scrollTop = from + (to - from) * (isStill ? Number(part > 0) : ease(part));
  }
  if (!target) return;
  const left = scene.seconds - into;
  const box = target.getBoundingClientRect();
  const frame = root.getBoundingClientRect();
  const end = { x: box.left - frame.left + Math.min(box.width / 2, 120), y: box.top - frame.top + box.height / 2 };
  const start = { x: frame.width * 0.62, y: frame.height * 0.45 };
  const part = isStill ? 1 : ease((2 - left) / 1.2);
  arrow.style.opacity = String(Math.min(1, Math.max(0, (2.2 - left) / 0.3)));
  arrow.style.transform = `translate(${start.x + (end.x - start.x) * part}px, ${start.y + (end.y - start.y) * part}px)`;
  arrow.toggleAttribute("data-pressed", left < 0.45);
}

/** The tour's own pointer. It goes in the window, and Tour moves it */
export const Pointer = () => (
  <div aria-hidden data-pointer className="group pointer-events-none absolute left-0 top-0 z-20 opacity-0">
    <span className="absolute -left-4 -top-4 size-8 rounded-full border-2 border-stone-900 opacity-0 group-data-pressed:opacity-60 motion-safe:transition-[scale,opacity] motion-safe:duration-300 group-data-pressed:scale-125" />
    <svg viewBox="0 0 24 24" className="size-7 drop-shadow-md" fill="#1c1917" stroke="white" strokeWidth="1.5" strokeLinejoin="round"><path d="M1 1l6.5 18 3-7.5L18 8.5z" /></svg>
  </div>
);

export interface TourHandle {
  /** Stops, and leaves the window to whoever wants it */
  stop: () => void;
  watch: (chapter?: string) => void;
}

export function Tour({ ref, view, isOn, onScene, onFill, onEnd }: {
  ref: React.Ref<TourHandle>;
  /** The service's window, which has the pointer in it */
  view: React.RefObject<HTMLDivElement | null>;
  /** Whether the window is showing the tour, or what someone did after leaving it */
  isOn: boolean;
  onScene: (index: number, isLive: boolean) => void;
  onFill: (count: number) => void;
  onEnd: () => void;
}) {
  const [time, setTime] = useState(0);
  const [isPlaying, setPlaying] = useState(false);
  const [isMuted, setMuted] = useState(false);
  const audio = useRef<HTMLAudioElement>(null);
  // What the next frame needs, kept out of the render
  const at = useRef({ t: 0, scene: -1, count: -1, from: new Map<Element, number>(), wait: 0, frame: 0, last: 0, isSilent: false, wasPlaying: false });

  const draw = useCallback(() => drawAt(view, at.current), [view]);

  const show = useCallback((t: number, isLive: boolean) => {
    const now = at.current;
    now.t = t;
    const i = sceneAt(t);
    if (i !== now.scene) {
      Object.assign(now, { scene: i, from: new Map(), count: -1, wait: 6 });
      onScene(i, isLive);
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
    audio.current?.pause();
    setPlaying(false);
  }, []);

  const play = useCallback((from: number) => {
    const now = at.current;
    const sound = audio.current!;
    cancelAnimationFrame(now.frame);
    now.last = performance.now();
    // So that the scene is put back as it was, if someone has been using the window
    now.scene = -1;
    show(from, true);
    setPlaying(true);
    now.isSilent = false;
    if (sound.error) sound.load();
    sound.currentTime = from;
    sound.play().catch((e: Error) => {
      if (e.name === "AbortError") return;
      // A browser that won't start with sound will often start without it
      sound.muted = true;
      setMuted(true);
      return sound.play().catch((again: Error) => { if (again.name !== "AbortError") now.isSilent = true; });
    });
    const next = (ms: number) => {
      const since = Math.min(0.25, (ms - now.last) / 1000);
      now.last = ms;
      // The recording keeps the time. Without it, a clock does
      const t = now.isSilent ? now.t + since : Math.max(sound.currentTime, sound.seeking ? now.t : 0);
      if (t >= LENGTH - 0.15 || sound.ended) {
        halt();
        setTime(LENGTH);
        now.t = LENGTH;
        onEnd();
        return;
      }
      show(t, true);
      // A new scene needs a moment to appear and settle before it can be scrolled from where it starts
      if (now.wait > 0) now.wait--;
      else draw();
      now.frame = requestAnimationFrame(next);
    };
    now.frame = requestAnimationFrame(next);
  }, [show, draw, halt, onEnd]);

  const resume = () => play(at.current.t >= LENGTH - 0.2 ? 0 : at.current.t);

  useImperativeHandle(ref, () => ({
    stop: () => {
      halt();
      at.current.scene = -1;
      draw();
    },
    watch: (chapter) => play(chapter ? chapterStart(chapter) ?? 0 : 0),
  }), [halt, play, draw]);

  // After a move of the slider, once the window has changed
  useEffect(() => {
    if (isOn && !isPlaying) draw();
  }, [time, isOn, isPlaying, draw]);

  useEffect(() => {
    const now = at.current;
    return () => cancelAnimationFrame(now.frame);
  }, []);

  const letGo = () => {
    if (at.current.wasPlaying) resume();
    at.current.wasPlaying = false;
  };
  const chapter = SCENES[sceneAt(time)].chapter;
  const chapters = Object.keys(CHAPTERS) as Chapter[];
  const ROUND = `flex size-11 shrink-0 items-center justify-center rounded-full ${FOCUS}`;

  return (
    <>
      <audio ref={audio} src="/tour/narration.mp3" preload="none" muted={isMuted} onError={() => { at.current.isSilent = true; }} />
      <div role="group" aria-label="Tour" className="flex min-w-0 flex-1 basis-80 items-center gap-1">
        <button type="button" aria-label={isPlaying ? "Pause" : "Play"} onClick={() => (isPlaying ? halt() : resume())} className={`${ROUND} bg-stone-900 text-white hover:bg-stone-700 focus-visible:ring-offset-2`}>
          <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="currentColor"><path d={isPlaying ? "M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" : "M8 5v14l11-7z"} /></svg>
        </button>
        <span className="relative ml-2 flex h-11 min-w-0 flex-1 items-center">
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
          {chapters.slice(1).map((c) => <span key={c} aria-hidden className="pointer-events-none absolute bottom-1.5 h-1.5 w-0.5 bg-stone-500" style={{ left: `calc(8px + (100% - 16px) * ${chapterStart(c) / LENGTH})` }} />)}
        </span>
        <span aria-hidden className="w-20 shrink-0 text-center text-sm tabular-nums text-stone-600">{clock(time)} / {clock(LENGTH)}</span>
        <button type="button" aria-label="Sound" aria-pressed={!isMuted} onClick={() => setMuted(!isMuted)} className={`${ROUND} hover:bg-stone-300/60`}>
          <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={`M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z${isMuted ? "M16 9.5l5 5M21 9.5l-5 5" : "M15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"}`} /></svg>
        </button>
      </div>
    </>
  );
}
