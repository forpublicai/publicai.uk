"use client";

import { useId, useState } from "react";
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
  /** The source whose suggested questions are showing; one at a time */
  const [openId, setOpenId] = useState<string | null>(null);
  const baseId = useId();

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#0f0a0a]">
      <div
        className="flex h-[52px] shrink-0 items-center border-b px-3"
        style={{ borderColor: `${PA_RED}33` }}
      >
        <h2 className="text-[15px] font-semibold text-[#e9edef]">Public sources</h2>
      </div>
      <div className="flex-1 overflow-y-auto px-1.5 pb-2 pt-1">
        <p className="px-1.5 pb-1.5 pt-1 text-xs leading-snug text-[#a89898]">
          Open a source for questions to ask.
        </p>
        <ul className="space-y-1">
          {SOURCES.map((source) => {
            const status = sourceStatus(source, toolInvocations, isStreaming);
            const isOpen = openId === source.id;
            const buttonId = `${baseId}-${source.id}-button`;
            const questionsId = `${baseId}-${source.id}-questions`;
            return (
              <li
                key={source.id}
                className="list-none"
                onKeyDown={(e) => {
                  if (e.key !== "Escape" || !isOpen) return;
                  setOpenId(null);
                  document.getElementById(buttonId)?.focus();
                }}
              >
                <button
                  type="button"
                  id={buttonId}
                  aria-expanded={isOpen}
                  aria-controls={isOpen ? questionsId : undefined}
                  onClick={(e) => {
                    // Safari doesn't focus a clicked button, and Escape needs the focus in this row
                    e.currentTarget.focus();
                    setOpenId(isOpen ? null : source.id);
                  }}
                  className="block min-h-11 w-full rounded-lg px-1.5 py-1.5 text-left text-[13px] text-[#e9edef] transition-colors duration-150 hover:bg-[#1f1818] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#e85555]"
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate font-medium leading-tight">{source.label}</span>
                    <span
                      className={`inline-block h-2 w-2 shrink-0 rounded-full ${STATUS_DOT[status]}`}
                      aria-hidden
                    />
                  </span>
                  <span className="mt-0.5 flex items-center justify-between gap-2 text-[11px] leading-tight text-[#a89898]">
                    <span className="min-w-0 truncate">{STATUS_TEXT[status]}</span>
                    <svg
                      viewBox="0 0 12 12"
                      className={`-mr-0.5 h-3 w-3 shrink-0 text-[#e9edef] ${isOpen ? "rotate-180" : ""}`}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      aria-hidden
                    >
                      <path d="M2.5 4.5 6 8l3.5-3.5" />
                    </svg>
                  </span>
                </button>
                {isOpen && (
                  <ul
                    id={questionsId}
                    aria-label={`Suggested questions for ${source.label}`}
                    className="space-y-2 px-1.5 pb-2 pt-1"
                  >
                    {source.suggestions.map((s) => (
                      <li key={s.short}>
                        <button
                          type="button"
                          onClick={() => {
                            onSuggestedQuery(s.mode, s.full);
                            setOpenId(null);
                          }}
                          className="min-h-11 w-full rounded-md border border-[#3d2828] bg-[#141010] px-2 py-1.5 text-left text-xs font-medium text-[#e9edef] hover:border-[#8c1515]/45 hover:bg-[#1f1818] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e85555]"
                        >
                          {s.short}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      </div>
      <p className="border-t border-[#3d2828] px-3 py-2 text-[11px] leading-snug text-[#a89898]">
        The prototype looks things up in these public sources. The organisations behind them are not
        taking part.
      </p>
    </div>
  );
}
