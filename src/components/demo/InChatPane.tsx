"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { type ToolInvocation } from "ai";
import { type ModeId } from "@/lib/modes";

const PA_RED = "#8C1515";

type SourceStatus = "idle" | "checking" | "checked" | "error";

interface PublicSource {
  id: string;
  label: string;
  /** The tools that really query this source */
  tools: string[];
  logoClass: string;
  logoText: string;
  suggestions: { mode: ModeId; short: string; full: string }[];
}

/** Every public source the chat tools can query. List nothing here that no tool calls. */
const SOURCES: PublicSource[] = [
  {
    id: "bbc-news",
    label: "BBC News feed",
    tools: ["bbc_news_search"],
    logoClass: "bg-[#8C1515] text-white",
    logoText: "B",
    suggestions: [
      { mode: "bbc", short: "Licence fee", full: "What's happening with the BBC licence fee right now?" },
      { mode: "bbc", short: "UK headlines", full: "What are the biggest stories in UK politics today?" },
    ],
  },
  {
    id: "govuk",
    label: "GOV.UK",
    tools: ["gov_guidance_search", "planning_search"],
    logoClass: "bg-[#1d70b8] text-white",
    logoText: "G",
    suggestions: [
      { mode: "justice", short: "Benefits", full: "Can I appeal a benefits decision?" },
      { mode: "justice", short: "Small claims", full: "What is small claims court and how do I use it?" },
      { mode: "planning", short: "Permitted dev", full: "What does 'permitted development' mean for my loft conversion?" },
    ],
  },
  {
    id: "legislation",
    label: "legislation.gov.uk",
    tools: ["legislation_search"],
    logoClass: "bg-[#4a2c2c] text-[#e9edef] ring-1 ring-[#8C1515]/35",
    logoText: "L",
    suggestions: [
      { mode: "justice", short: "Repairs", full: "My landlord hasn't done emergency repairs. What are my rights?" },
    ],
  },
];

const STATUS_TEXT: Record<SourceStatus, string> = {
  idle: "Not checked yet",
  checking: "Checking…",
  checked: "Source checked",
  error: "Could not be reached",
};

const STATUS_DOT: Record<SourceStatus, string> = {
  idle: "bg-[#6a5a5a] shadow-[0_0_0_2px_rgba(106,90,90,0.25)]",
  checking: "bg-[#e85555] shadow-[0_0_0_2px_rgba(232,85,85,0.35)] motion-safe:animate-pulse",
  checked: "bg-[#e85555] shadow-[0_0_0_2px_rgba(232,85,85,0.35)]",
  error: "bg-[#c62828] shadow-[0_0_0_2px_rgba(198,40,40,0.35)]",
};

function sourceStatus(
  source: PublicSource,
  toolInvocations: ToolInvocation[],
  isStreaming: boolean
): SourceStatus {
  const calls = toolInvocations.filter((inv) => source.tools.includes(inv.toolName));
  if (isStreaming && calls.some((inv) => inv.state !== "result")) return "checking";

  const results = calls.flatMap((inv) =>
    inv.state === "result" ? [inv.result as { error?: string } | null] : []
  );
  if (results.some((result) => !result?.error)) return "checked";
  return results.length > 0 ? "error" : "idle";
}

interface InChatPaneProps {
  toolInvocations: ToolInvocation[];
  isStreaming: boolean;
  onSuggestedQuery: (mode: ModeId, text: string) => void;
}

export function InChatPane({ toolInvocations, isStreaming, onSuggestedQuery }: InChatPaneProps) {
  /** Fixed-position profile uses viewport coords so it isn’t clipped by sidebar overflow */
  const [profileAnchor, setProfileAnchor] = useState<{
    source: PublicSource;
    rect: DOMRect;
  } | null>(null);
  const profileCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancelProfileClose = useCallback(() => {
    if (profileCloseTimerRef.current) {
      clearTimeout(profileCloseTimerRef.current);
      profileCloseTimerRef.current = null;
    }
  }, []);

  const scheduleProfileClose = useCallback(() => {
    cancelProfileClose();
    profileCloseTimerRef.current = setTimeout(() => setProfileAnchor(null), 280);
  }, [cancelProfileClose]);

  useEffect(() => () => cancelProfileClose(), [cancelProfileClose]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onResize = () => setProfileAnchor(null);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const profilePopover =
    profileAnchor && typeof document !== "undefined"
      ? (() => {
          const { source, rect } = profileAnchor;
          const panelW = 240;
          const gap = 8;
          const vw = window.innerWidth;
          /* Flush to the row’s right edge so the cursor can move into the panel without crossing a dead zone */
          const left = Math.max(gap, Math.min(rect.right, vw - gap - panelW));
          return createPortal(
            <div
              role="dialog"
              aria-label={`Suggested questions for ${source.label}`}
              className="fixed z-[10000] w-[min(240px,calc(100vw-16px))] rounded-xl border border-[#3d2828] bg-[#1a1212] p-3 shadow-2xl shadow-black/50"
              style={{ top: rect.top, left }}
              onMouseEnter={cancelProfileClose}
              onMouseLeave={scheduleProfileClose}
            >
              <div className="flex gap-2.5">
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-sm font-bold ${source.logoClass}`}
                  aria-hidden
                >
                  {source.logoText}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-semibold text-[#e9edef]">{source.label}</p>
                  <p className="mt-0.5 text-[10px] uppercase tracking-wide text-[#7a6a6a]">
                    Suggested questions
                  </p>
                  <ul className="mt-2 flex flex-col gap-1">
                    {source.suggestions.map((s) => (
                      <li key={s.short}>
                        <button
                          type="button"
                          onClick={() => {
                            onSuggestedQuery(s.mode, s.full);
                            setProfileAnchor(null);
                          }}
                          className="w-full rounded-md border border-[#3d2828] bg-[#141010] px-2 py-1.5 text-left text-[11px] font-medium text-[#e9edef] hover:border-[#8c1515]/45 hover:bg-[#1f1818] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8c1515]/50"
                        >
                          {s.short}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>,
            document.body
          );
        })()
      : null;

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#0f0a0a]">
      <div
        className="flex h-[52px] shrink-0 items-center border-b px-3"
        style={{ borderColor: `${PA_RED}33` }}
      >
        <h2 className="text-[15px] font-semibold text-[#e9edef]">Public sources</h2>
      </div>
      <div
        className="flex-1 overflow-y-auto px-1.5 pb-2 pt-1"
        onScroll={() => setProfileAnchor(null)}
      >
        <ul className="space-y-1">
          {SOURCES.map((source) => {
            const status = sourceStatus(source, toolInvocations, isStreaming);
            return (
              <li
                key={source.id}
                className="list-none rounded-lg px-1.5 py-1.5 text-[13px] text-[#e9edef] transition-colors duration-150 hover:bg-[#1f1818]"
                onMouseEnter={(e) => {
                  cancelProfileClose();
                  setProfileAnchor({ source, rect: e.currentTarget.getBoundingClientRect() });
                }}
                onMouseLeave={scheduleProfileClose}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="min-w-0 truncate font-medium leading-tight">{source.label}</span>
                  <span
                    className={`inline-block h-2 w-2 shrink-0 rounded-full ${STATUS_DOT[status]}`}
                    aria-hidden
                  />
                </div>
                <p className="mt-0.5 truncate text-[11px] leading-tight text-[#a89898]">
                  {STATUS_TEXT[status]}
                </p>
              </li>
            );
          })}
        </ul>
      </div>
      <p className="border-t border-[#3d2828] px-3 py-2 text-[11px] leading-snug text-[#a89898]">
        The prototype looks things up in these public sources. The organisations behind them are not
        taking part.
      </p>
      {profilePopover}
    </div>
  );
}
