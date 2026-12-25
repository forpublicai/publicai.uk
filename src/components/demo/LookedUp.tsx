import { useId } from "react";
import { type Message, type ToolInvocation } from "ai";

/**
 * The pages behind an answer, taken from the searches themselves and never from what the model
 * wrote, so a source it made up is missing here.
 */

/** Names of the places searched, as the panel beside the chat gives them */
const PLACES: Record<string, string> = {
  bbc_news_search: "the BBC News feed",
  gov_guidance_search: "GOV.UK",
  planning_search: "GOV.UK",
  legislation_search: "legislation.gov.uk",
};

/** As many as one search returns. The rest are behind a button. */
const PAGES_SHOWN = 5;
const MAX_QUERY_CHARS = 60;

interface Page {
  href: string;
  title: string;
  site: string;
}

function readPage(value: unknown): Page | null {
  const { title, url } = (value ?? {}) as { title?: unknown; url?: unknown };
  if (typeof url !== "string" || !URL.canParse(url)) return null;
  const address = new URL(url);
  if (address.protocol !== "https:" && address.protocol !== "http:") return null;
  return {
    href: address.href,
    title: (typeof title === "string" && title.trim()) || address.href,
    site: address.host.replace(/^www\./, ""),
  };
}

/** The same for every address of one page: without the part of the page or the tracking codes. */
function pageKey({ href, site }: Page): string {
  const { pathname, searchParams } = new URL(href);
  const params = [...searchParams].filter(([name]) => !/^(at|utm)_/.test(name));
  return `${site}${pathname.replace(/\/$/, "")}?${new URLSearchParams(params)}`;
}

/** The pages the searches returned, once each, and a line for each search that fell short. */
function summarise(searches: ToolInvocation[]): { pages: Page[]; problems: string[] } {
  const pages = new Map<string, Page>();
  const problems = new Set<string>();

  for (const search of searches) {
    const place = PLACES[search.toolName] ?? "another source";
    const query = String((search.args as { query?: unknown } | undefined)?.query ?? "").trim();
    const shortQuery =
      query.length > MAX_QUERY_CHARS ? `${query.slice(0, MAX_QUERY_CHARS).trimEnd()}…` : query;
    const searchName = `${place}${shortQuery && ` for “${shortQuery}”`}`;

    // A search without a result belongs to an answer that broke off
    const result = (search.state === "result" ? search.result : null) as {
      results?: unknown;
      error?: unknown;
      note?: unknown;
    } | null;
    if (!result || result.error || !Array.isArray(result.results)) {
      problems.add(`Searching ${searchName} didn’t work.`);
      continue;
    }

    if (result.results.length === 0) problems.add(`Searching ${searchName} found nothing.`);
    // The search adds a note when it could read only part of its source
    else if (result.note) problems.add(`Searching ${searchName} may have missed some pages.`);
    for (const value of result.results) {
      const page = readPage(value);
      if (page && !pages.has(pageKey(page))) pages.set(pageKey(page), page);
    }
  }
  return { pages: [...pages.values()], problems: [...problems] };
}

function PageList({ pages }: { pages: Page[] }) {
  return (
    <ul>
      {pages.map((page) => (
        <li key={page.href}>
          <a
            href={page.href}
            target="_blank"
            rel="noopener noreferrer"
            className="group/link flex min-h-11 flex-col justify-center rounded-sm py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e8a8a8]"
          >
            <bdi className="text-[#e8c4c4] underline decoration-[#e8a8a8]/60 underline-offset-[3px] group-hover/link:text-[#f5e0e0]">
              {page.title}
            </bdi>{" "}
            <span className="text-xs text-[#a89898]">{page.site}</span>
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

/** Every search made for the answer that ends at `end`. Each step of an answer is its own message. */
export function searchesBehind(messages: Message[], end: number): ToolInvocation[] {
  const start = messages.findLastIndex((m, i) => i <= end && m.role === "user") + 1;
  return messages.slice(start, end + 1).flatMap((m) => m.toolInvocations ?? []);
}

export function LookedUp({ searches }: { searches: ToolInvocation[] }) {
  const headingId = useId();
  if (searches.length === 0) return null;
  const { pages, problems } = summarise(searches);
  const more = pages.slice(PAGES_SHOWN);

  return (
    // Extra detail, so a screen reader doesn't read the whole list out after each answer
    <div
      role="group"
      aria-labelledby={headingId}
      aria-live="off"
      className="max-w-[min(85%,520px)] border-l-2 border-[#8c1515]/60 pl-3 text-[13px] leading-snug text-[#e9edef] [overflow-wrap:anywhere]"
    >
      <h3
        id={headingId}
        className="text-xs font-semibold uppercase tracking-[0.2em] text-[#a89898]"
      >
        What was looked up
      </h3>
      {pages.length > 0 && (
        <>
          <p className="mt-1 text-xs text-[#a89898]">
            Pages the searches returned. The answer may not use them all, and they don&apos;t prove
            it is right.
          </p>
          <PageList pages={pages.slice(0, PAGES_SHOWN)} />
        </>
      )}
      {more.length > 0 && (
        <details className="group">
          <summary className="flex min-h-11 cursor-pointer items-center gap-1 rounded-sm text-[#e8a8a8] hover:text-[#f5e0e0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e8a8a8]">
            {more.length} more {more.length === 1 ? "page" : "pages"}
            <span aria-hidden className="group-open:rotate-180">
              ▾
            </span>
          </summary>
          <PageList pages={more} />
        </details>
      )}
      {problems.map((problem) => (
        <p key={problem} className="mt-1">
          {problem}
        </p>
      ))}
    </div>
  );
}
