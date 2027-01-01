import Image from "next/image";
import Link from "next/link";

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#f0442c]";

/** The site's own bar, above the demo and never part of it */
export function SiteBar({ page }: { page: "home" | "about" }) {
  const logo = (
    <span className="relative block h-8 w-42">
      <Image src="/public-ai-uk-logo.svg" alt="Public AI UK" fill sizes="168px" className="object-contain" priority />
    </span>
  );
  const place = `absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-sm ${FOCUS}`;
  return (
    <header className="border-b border-stone-200 bg-white">
      <div className="relative mx-auto flex h-13 max-w-5xl items-center justify-end px-4 md:px-6">
        {/* On the home page a full link would reload it and clear the demo */}
        {page === "home" ? <a href="#top" className={place}>{logo}</a> : <Link href="/" className={place}>{logo}</Link>}
        <Link href="/about" aria-current={page === "about" ? "page" : undefined} className={`inline-flex min-h-11 items-center rounded-sm text-sm font-semibold text-stone-700 hover:text-stone-950 aria-[current]:underline aria-[current]:underline-offset-8 ${FOCUS}`}>
          About
        </Link>
      </div>
    </header>
  );
}
