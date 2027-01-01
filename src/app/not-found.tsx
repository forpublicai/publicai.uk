import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Page not found | Public AI prototype",
};

export default function NotFound() {
  return (
    <div className="min-h-screen bg-stone-50 text-stone-900 font-sans">
      <header className="border-b border-stone-200 bg-white/90 backdrop-blur-sm sticky top-0 z-20">
        <div className="max-w-5xl mx-auto px-6 py-3 flex items-center gap-3">
          <div className="relative h-8 w-42 overflow-hidden rounded-sm">
            <Image
              src="/public-ai-uk-logo.svg"
              alt="Public AI UK"
              fill
              sizes="168px"
              className="object-contain"
              priority
            />
          </div>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-6 py-12">
        <div className="rounded-2xl border border-stone-200 bg-white shadow-sm p-6 md:p-8 space-y-6">
          <div className="space-y-3">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#f0442c]">
              Prototype
            </p>
            <h1 className="font-serif text-3xl font-semibold leading-tight">Page not found</h1>
            <p className="text-stone-600 leading-relaxed">
              There is no page at this address. It may have been mistyped, or the page may have
              moved.
            </p>
            <p className="text-stone-600 leading-relaxed">
              This site is a prototype by Public AI, not an official service.
            </p>
          </div>
          <Link
            href="/"
            className="inline-flex min-h-11 items-center justify-center rounded-full bg-[#f0442c] px-6 py-3 text-sm font-semibold text-white hover:bg-[#d33a24] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#f0442c]"
          >
            Go to the home page
          </Link>
        </div>
      </main>
    </div>
  );
}
