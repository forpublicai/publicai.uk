"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useService } from "./store";
import { FOCUS } from "./ui";

/** As much of the browser's speech recognition as this uses. Not every browser has it */
interface Recognition {
  lang: string;
  interimResults: boolean;
  processLocally?: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}
interface Recognizer {
  new (): Recognition;
  available?: (options: { langs: string[]; processLocally: boolean }) => Promise<string>;
}

const recognizer = () => {
  const has = window as unknown as { SpeechRecognition?: Recognizer; webkitSpeechRecognition?: Recognizer };
  return has.SpeechRecognition ?? has.webkitSpeechRecognition;
};
const never = () => () => {};

const LOCAL = "Listening. Your voice stays on this device.";
const REMOTE = "Listening. Your browser may send the sound to its maker, to turn it into words.";

/**
 * Speaking in place of typing. The words go in the box, and nothing is sent until the person sends it.
 * `note` says what happens to the sound, and is there while the browser asks for the microphone.
 */
export function useMic({ text, setText, lang }: { text: string; setText: (text: string) => void; lang?: string }) {
  const { state } = useService();
  // Halina speaks Polish
  const spoken = lang ?? (state.role === "neighbour" ? "pl-PL" : "en-GB");
  const canHear = useSyncExternalStore(never, () => Boolean(recognizer()), () => false);
  const [isOn, setOn] = useState(false);
  const [note, setNote] = useState("");
  const now = useRef<Recognition | null>(null);
  const hasStarted = useRef(false);

  /** What is still being heard no longer counts */
  const drop = () => {
    const heard = now.current;
    now.current = null;
    heard?.abort();
  };
  const stop = () => {
    drop();
    setOn(false);
    setNote("");
  };
  useEffect(() => drop, []);

  const start = async () => {
    const Heard = recognizer()!;
    const on = new Heard();
    now.current = on;
    hasStarted.current = false;
    setOn(true);
    setNote(REMOTE);
    on.lang = spoken;
    on.interimResults = true;
    const before = text.trim() ? `${text.trimEnd()} ` : "";
    const end = (said: string) => {
      if (now.current !== on) return;
      now.current = null;
      setOn(false);
      setNote(said);
    };
    let problem = "";
    on.onresult = ({ results }) => {
      if (now.current === on) setText(before + Array.from(results, (r) => r[0].transcript).join("").trimStart());
    };
    on.onerror = ({ error }) => {
      problem = error === "not-allowed" ? "Your browser hasn't let this page use the microphone. You can type instead."
        : error === "no-speech" ? "Nothing was heard. Try again, or type instead."
        : error === "aborted" ? "" : "Speaking isn't working in this browser. You can type instead.";
    };
    on.onend = () => end(problem);
    // On the device itself where the browser can, so that the sound goes nowhere
    const isLocal = await Heard.available?.({ langs: [spoken], processLocally: true }).then((a) => a === "available", () => false);
    if (now.current !== on) return;
    if (isLocal) {
      on.processLocally = true;
      setNote(LOCAL);
    }
    try {
      on.start();
      hasStarted.current = true;
    } catch {
      end("Speaking isn't working in this browser. You can type instead.");
    }
  };

  return {
    stop,
    note,
    button: canHear && (
      <button
        type="button"
        aria-label={isOn ? "Stop listening" : "Speak"}
        title={isOn ? "Stop listening" : "Speak"}
        onClick={() => (!isOn ? start() : hasStarted.current ? now.current?.stop() : stop())}
        className={`flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full ${isOn ? "bg-[var(--accent)] text-white motion-safe:animate-pulse" : "text-stone-700 hover:bg-stone-100"} ${FOCUS}`}
      >
        <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" /></svg>
      </button>
    ),
  };
}
