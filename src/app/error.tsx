"use client";

import Image from "next/image";

// Shown when a page crashes. It leaves out the error itself, which can hold internal details.
export default function ErrorPage({ unstable_retry }: { unstable_retry: () => void }) {
  return (
    <div className="min-h-screen bg-stone-50 text-stone-900 font-sans">
      <header className="border-b border-stone-200 bg-white/90 backdrop-blur-sm sticky top-0 z-20">
        <div className="max-w-5xl mx-auto px-6 py-3 flex items-center gap-3">
          <div className="relative h-8 w-32 overflow-hidden rounded-sm">
            <Image
              src="/public-AI-logo.png"
              alt="Public AI"
              fill
              sizes="128px"
              className="object-contain"
              priority
            />
          </div>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-6 py-12">
        <div className="rounded-2xl border border-stone-200 bg-white shadow-sm p-6 md:p-8 space-y-6">
          <div role="alert" className="space-y-3">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#f0442c]">
              Prototype
            </p>
            <h1 className="font-serif text-3xl font-semibold leading-tight">
              Something went wrong
            </h1>
            <p className="text-stone-600 leading-relaxed">
              This page stopped working. Try again, or go back to the home page.
            </p>
            <p className="text-stone-600 leading-relaxed">
              This site is a prototype by Public AI, not an official service.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => unstable_retry()}
              className="inline-flex min-h-11 items-center justify-center rounded-full bg-[#f0442c] px-6 py-3 text-sm font-semibold text-white hover:bg-[#d33a24] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#f0442c]"
            >
              Try again
            </button>
            {/* A full page load clears whatever broke. A Link would do nothing if the home page crashed. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a
              href="/"
              className="inline-flex min-h-11 items-center justify-center rounded-full border border-stone-300 px-6 py-3 text-sm font-semibold text-stone-800 hover:bg-stone-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#f0442c]"
            >
              Go to the home page
            </a>
          </div>
        </div>
      </main>
    </div>
  );
}
