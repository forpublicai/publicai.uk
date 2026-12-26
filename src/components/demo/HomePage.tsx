"use client";

import Image from "next/image";
import { useState, useSyncExternalStore } from "react";
import { homeCopy, type TourStepId } from "@/components/demo/home-copy";
import { LiveChat } from "@/components/demo/LiveChat";
import { SampleChat } from "@/components/demo/SampleChat";
import type { AnsweringModel } from "@/lib/chat-model";
import { packedInAddress } from "@/lib/share-link";

/** Following a `#` link and going back or forward can change the address without a new page. */
const onAddressChange = (onChange: () => void) => {
  window.addEventListener("popstate", onChange);
  window.addEventListener("hashchange", onChange);
  return () => {
    window.removeEventListener("popstate", onChange);
    window.removeEventListener("hashchange", onChange);
  };
};

/**
 * The home page. With no `model` it is only a demo, with made-up conversations to play.
 *
 * The server can't see the whole address, so nothing is drawn until the browser has read it.
 */
export function HomePage({ model }: { model: AnsweringModel | null }) {
  const address = useSyncExternalStore(
    onAddressChange,
    () => window.location.href,
    () => null
  );
  if (address === null) return null;
  // Starts again each time the address opens another conversation, or none. Going to a part of the
  // page, such as #trust, is neither.
  const packed = packedInAddress(new URL(address));
  return <HomeContent key={packed} packed={packed} model={model} />;
}

/**
 * Goes to a part of the page. When the address holds a conversation after its `#`, the usual jump
 * would replace it, and reloading would lose the conversation, so this moves without the address.
 */
function handlePartLink(e: React.MouseEvent) {
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const link = (e.target as Element).closest('a[href^="#"]');
  if (!link || !packedInAddress({ search: "", hash: window.location.hash })) return;
  const part = document.getElementById(link.getAttribute("href")!.slice(1));
  if (!part) return;
  e.preventDefault();
  part.scrollIntoView();
  // As the usual jump does, so that Tab goes on from here, with no ring around the whole part
  part.tabIndex = -1;
  part.style.outline = "none";
  part.focus({ preventScroll: true });
}

function HomeContent({ packed, model }: { packed: string | null; model: AnsweringModel | null }) {
  const copy = homeCopy(model);
  const { tourSteps } = copy;
  const [isTourOpen, setIsTourOpen] = useState(false);
  const [activeStepIndex, setActiveStepIndex] = useState(0);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const activeStep = tourSteps[activeStepIndex];

  const nextStep = () => {
    setActiveStepIndex((prev) => Math.min(prev + 1, tourSteps.length - 1));
  };

  const prevStep = () => {
    setActiveStepIndex((prev) => Math.max(prev - 1, 0));
  };

  const openStep = (id: TourStepId) => {
    const index = tourSteps.findIndex((step) => step.id === id);
    if (index !== -1) {
      setActiveStepIndex(index);
      setIsTourOpen(true);
    }
  };

  return (
    // On the way down, because the menu stops clicks from coming back up
    <div className="min-h-screen" onClickCapture={handlePartLink}>
      {/* Header — logo centered */}
      <header className="relative border-b border-stone-200 bg-white/90 backdrop-blur-sm sticky top-0 z-20">
        <div className="max-w-5xl mx-auto px-6 py-3 flex items-center min-h-[52px]">
          <div className="flex flex-1 justify-start">
            <button
              type="button"
              onClick={() => setIsMenuOpen((v) => !v)}
              aria-label="Open menu"
              className="inline-flex items-center justify-center h-10 w-10 rounded-md hover:bg-stone-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#f0442c]"
            >
              <span className="block">
                <span className="block h-0.5 w-5 bg-stone-900 mb-1" />
                <span className="block h-0.5 w-5 bg-stone-900 mb-1" />
                <span className="block h-0.5 w-5 bg-stone-900" />
              </span>
            </button>
          </div>

          <a
            href="#top"
            className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex items-center justify-center"
          >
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
          </a>

          <div className="flex flex-1 justify-end items-center">
            <p className="hidden sm:block text-xs font-semibold uppercase tracking-[0.2em] text-stone-500">
              Prototype
            </p>
          </div>
        </div>
      </header>

      {isMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/50 md:bg-black/40"
          onClick={() => setIsMenuOpen(false)}
        >
          <div
            className="absolute top-0 left-0 right-0 bg-white md:rounded-b-2xl shadow-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="max-w-5xl mx-auto px-6 py-4 flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-500">
                Menu
              </p>
              <button
                type="button"
                onClick={() => setIsMenuOpen(false)}
                className="text-xs font-semibold text-stone-600 hover:text-stone-900"
              >
                Close
              </button>
            </div>
            <div className="max-w-5xl mx-auto px-6 pb-4 grid gap-2">
              <a
                href="#demo"
                className="rounded-lg border border-stone-200 bg-white px-4 py-3 text-sm font-semibold text-stone-800 hover:bg-stone-50"
                onClick={() => setIsMenuOpen(false)}
              >
                {copy.demoName}
              </a>
              <a
                href="#bbc"
                className="rounded-lg border border-stone-200 bg-white px-4 py-3 text-sm font-semibold text-stone-800 hover:bg-stone-50"
                onClick={() => setIsMenuOpen(false)}
              >
                News companion
              </a>
              <a
                href="#justice"
                className="rounded-lg border border-stone-200 bg-white px-4 py-3 text-sm font-semibold text-stone-800 hover:bg-stone-50"
                onClick={() => setIsMenuOpen(false)}
              >
                Justice guide
              </a>
              <a
                href="#planning"
                className="rounded-lg border border-stone-200 bg-white px-4 py-3 text-sm font-semibold text-stone-800 hover:bg-stone-50"
                onClick={() => setIsMenuOpen(false)}
              >
                Planning assistant
              </a>
              <a
                href="#trust"
                className="rounded-lg border border-stone-200 bg-white px-4 py-3 text-sm font-semibold text-stone-800 hover:bg-stone-50"
                onClick={() => setIsMenuOpen(false)}
              >
                Trust
              </a>
              <a
                href="#technology"
                className="rounded-lg border border-stone-200 bg-white px-4 py-3 text-sm font-semibold text-stone-800 hover:bg-stone-50"
                onClick={() => setIsMenuOpen(false)}
              >
                Technology
              </a>
              <button
                type="button"
                onClick={() => {
                  setActiveStepIndex(0);
                  setIsTourOpen(true);
                  setIsMenuOpen(false);
                }}
                className="rounded-lg border border-stone-200 bg-stone-50 px-4 py-3 text-sm font-semibold text-stone-800 hover:bg-stone-100"
              >
                Start the demo tour
              </button>
            </div>
          </div>
        </div>
      )}

      <main id="top">
        {/* Full-screen demo hero */}
        <section
          id="demo"
          className="min-h-[calc(100dvh-52px)] min-h-[calc(100vh-52px)] flex flex-col border-b border-stone-200/80 bg-gradient-to-b from-stone-100 via-[#e8e6e3] to-stone-200/90"
        >
          <div className="flex-1 flex flex-col justify-center w-full max-w-6xl mx-auto px-5 sm:px-10 md:px-14 lg:px-20 py-10 md:py-14 lg:py-20">
            <div className="rounded-[1.75rem] md:rounded-[2rem] shadow-[0_25px_80px_-12px_rgba(0,0,0,0.35)] shadow-stone-900/25 border border-[#3d2828]/80 bg-stone-900/5 overflow-hidden ring-1 ring-black/10">
              {model ? (
                <LiveChat packed={packed} />
              ) : (
                <SampleChat hasSharedLink={packed !== null} />
              )}
            </div>
            <p className="mx-auto mt-6 max-w-md text-center text-[11px] leading-relaxed text-stone-500 md:mt-8">
              A prototype by Public AI, not an official service. {copy.whoAnswers}
            </p>
          </div>
        </section>

        {/* ─── Homepage marketing (below the demo hero) ─────────────────────── */}

        <section className="max-w-5xl mx-auto px-6 py-16 md:py-24">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#f0442c] mb-4">
            Public AI for the UK
          </p>
          <h1 className="font-serif text-4xl md:text-5xl font-semibold leading-tight text-stone-900 mb-6 max-w-3xl">
            Public AI built on public sources you can check.
          </h1>
          <p className="text-xl text-stone-600 leading-relaxed max-w-2xl mb-8">
            {copy.intro}
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <a
              href="#demo"
              className="inline-flex items-center rounded-full bg-[#f0442c] px-6 py-3 text-sm font-semibold text-white hover:bg-[#d33a24] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#f0442c]"
            >
              {copy.tryIt}
            </a>
            <button
              type="button"
              onClick={() => openStep("trust")}
              className="inline-flex items-center rounded-full border border-stone-300 px-6 py-3 text-sm font-semibold text-stone-800 hover:bg-stone-50"
            >
              How answers are sourced
            </button>
          </div>
        </section>

        <section id="features" className="max-w-5xl mx-auto px-6 pb-16 md:pb-24">
          <div className="grid gap-6 md:grid-cols-3">
            <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-stone-500">
                News
              </p>
              <h3 className="mt-3 font-serif text-xl font-semibold text-stone-900">
                A companion for following the news
              </h3>
              <p className="mt-3 text-sm text-stone-600 leading-relaxed">
                {copy.newsCard}
              </p>
            </div>
            <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-stone-500">
                Justice
              </p>
              <h3 className="mt-3 font-serif text-xl font-semibold text-stone-900">
                Clearer paths through complex systems
              </h3>
              <p className="mt-3 text-sm text-stone-600 leading-relaxed">
                {copy.justiceCard}
              </p>
            </div>
            <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-stone-500">
                Councils &amp; planning
              </p>
              <h3 className="mt-3 font-serif text-xl font-semibold text-stone-900">
                Local decisions, explained
              </h3>
              <p className="mt-3 text-sm text-stone-600 leading-relaxed">
                {copy.planningCard}
              </p>
            </div>
          </div>
        </section>

        <section id="bbc" className="border-t border-stone-200 bg-stone-50">
          <div className="max-w-5xl mx-auto px-6 py-16 md:py-24 grid gap-10 md:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] items-start">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-500 mb-3">
                News companion
              </p>
              <h2 className="font-serif text-3xl md:text-4xl font-semibold text-stone-900 mb-4">
                The news, with provenance you can see.
              </h2>
              <p className="text-lg text-stone-600 leading-relaxed mb-4">
                {copy.news}
              </p>
              <p className="text-lg text-stone-600 leading-relaxed mb-6">
                It is made by Public AI and is{" "}
                <span className="font-semibold text-stone-800">not a BBC service</span>. The goal is
                a companion that is careful with rights and transparent about where answers come from.
              </p>
              <button
                type="button"
                onClick={() => openStep("bbc")}
                className="inline-flex items-center rounded-full border border-stone-300 bg-white px-5 py-2 text-xs font-semibold text-stone-800 hover:bg-stone-100"
              >
                View this section in the demo tour
              </button>
            </div>
            <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-stone-500 mb-3">
                Example conversation
              </p>
              <div className="space-y-3 text-sm text-stone-700">
                <p>
                  <span className="font-semibold text-stone-900">You:</span> {copy.exampleQuestion}
                </p>
                <p>
                  <span className="font-semibold text-stone-900">Public AI:</span> {copy.exampleAnswer}
                </p>
              </div>
              <p className="mt-4 text-xs text-stone-500">
                Illustrative only; not a live product response.
              </p>
            </div>
          </div>
        </section>

        <section id="justice" className="border-t border-stone-200">
          <div className="max-w-5xl mx-auto px-6 py-16 md:py-24 grid gap-10 md:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] items-start">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-500 mb-3">
                Justice guide
              </p>
              <h2 className="font-serif text-3xl md:text-4xl font-semibold text-stone-900 mb-4">
                From forms and hearings to clearer next steps.
              </h2>
              <p className="text-lg text-stone-600 leading-relaxed mb-4">
                Courts and tribunals run on procedures that are hard to navigate without help. A
                public AI layer can explain what letters mean, what deadlines matter and where to
                seek advice — grounded in official guidance, not anonymous blog posts.
              </p>
              <p className="text-lg text-stone-600 leading-relaxed mb-6">
                The emphasis is on <span className="font-semibold text-stone-800">access</span> and{" "}
                <span className="font-semibold text-stone-800">legibility</span>, with clear
                signposting to solicitors, Citizens Advice and other services where human support is
                essential.
              </p>
              <button
                type="button"
                onClick={() => openStep("justice")}
                className="inline-flex items-center rounded-full border border-stone-300 bg-white px-5 py-2 text-xs font-semibold text-stone-800 hover:bg-stone-100"
              >
                View this section in the demo tour
              </button>
            </div>
            <div className="rounded-2xl border border-dashed border-stone-300 bg-stone-50 p-5">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-stone-500 mb-3">
                Example focus areas
              </p>
              <ul className="space-y-2 text-sm text-stone-700">
                <li>• Letters from courts and tribunals explained in plain English</li>
                <li>• Timelines for small claims, possession and benefits appeals</li>
                <li>• Checklists before hearings and deadlines for evidence</li>
              </ul>
            </div>
          </div>
        </section>

        <section id="planning" className="border-t border-stone-200 bg-stone-50">
          <div className="max-w-5xl mx-auto px-6 py-16 md:py-24 grid gap-10 md:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] items-start">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-500 mb-3">
                Planning assistant
              </p>
              <h2 className="font-serif text-3xl md:text-4xl font-semibold text-stone-900 mb-4">
                Making planning applications legible on your street.
              </h2>
              <p className="text-lg text-stone-600 leading-relaxed mb-4">
                Planning notices are written for professionals. Residents often see jargon-heavy
                leaflets and PDFs with little sense of what is proposed, how to respond or what
                happens next.
              </p>
              <p className="text-lg text-stone-600 leading-relaxed mb-6">
                {copy.planning}
              </p>
              <button
                type="button"
                onClick={() => openStep("planning")}
                className="inline-flex items-center rounded-full border border-stone-300 bg-white px-5 py-2 text-xs font-semibold text-stone-800 hover:bg-stone-100"
              >
                View this section in the demo tour
              </button>
            </div>
            <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-stone-500 mb-3">
                Example questions
              </p>
              <ul className="space-y-2 text-sm text-stone-700">
                <li>• &ldquo;How do I object to or support an application formally?&rdquo;</li>
                <li>• &ldquo;What does permitted development mean for my loft?&rdquo;</li>
                <li>• &ldquo;How long does a decision usually take?&rdquo;</li>
              </ul>
            </div>
          </div>
        </section>

        <section id="trust" className="border-t border-stone-200">
          <div className="max-w-5xl mx-auto px-6 py-16 md:py-24">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-500 mb-3">
              Trust &amp; governance
            </p>
            <h2 className="font-serif text-3xl md:text-4xl font-semibold text-stone-900 mb-4 max-w-3xl">
              Built for scrutiny — not just engagement metrics.
            </h2>
            <p className="text-lg text-stone-600 leading-relaxed max-w-3xl mb-4">
              Public AI has to earn trust in how it uses data about people, institutions and places.
              That means visible provenance, explicit tool calls and governance designed for
              regulators and institutions, not a black box tuned only for clicks.
            </p>
            <p className="text-lg text-stone-600 leading-relaxed max-w-3xl mb-6">
              {copy.trust}
            </p>
            <button
              type="button"
              onClick={() => openStep("trust")}
              className="inline-flex items-center rounded-full border border-stone-300 bg-white px-5 py-2 text-xs font-semibold text-stone-800 hover:bg-stone-100"
            >
              View this section in the demo tour
            </button>
          </div>
        </section>

        <section id="technology" className="border-t border-stone-200 bg-stone-50">
          <div className="max-w-5xl mx-auto px-6 py-16 md:py-24 grid gap-10 md:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] items-start">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-500 mb-3">
                Technology
              </p>
              <h2 className="font-serif text-3xl md:text-4xl font-semibold text-stone-900 mb-4">
                A public layer on top of frontier models.
              </h2>
              <p className="text-lg text-stone-600 leading-relaxed mb-4">
                Public AI is not defined by any one model, but today&apos;s prototypes lean on large
                language models with strong reasoning capabilities. {copy.model}
              </p>
              <p className="text-lg text-stone-600 leading-relaxed mb-6">
                {copy.aroundTheModel}
              </p>
              <button
                type="button"
                onClick={() => openStep("technology")}
                className="inline-flex items-center rounded-full border border-stone-300 bg-white px-5 py-2 text-xs font-semibold text-stone-800 hover:bg-stone-100"
              >
                View this section in the demo tour
              </button>
            </div>
            <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-stone-500 mb-3">
                What this prototype uses
              </p>
              <p className="text-sm text-stone-700 leading-relaxed">
                {copy.whatItUses}
              </p>
              {copy.notPartners && (
                <p className="mt-3 text-xs text-stone-500">{copy.notPartners}</p>
              )}
            </div>
          </div>
        </section>

        <footer className="border-t border-stone-200 bg-white">
          <div className="max-w-5xl mx-auto px-6 py-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <p className="text-sm text-stone-600">
              © {new Date().getFullYear()} Public AI. Research prototype by Public AI, not an official
              government or BBC service.
            </p>
            <div className="flex shrink-0 flex-col items-start md:items-end">
              {/* In a new tab, because leaving this page clears the conversation */}
              <a
                href="/privacy"
                target="_blank"
                className="inline-flex min-h-11 items-center rounded-sm text-sm font-semibold text-stone-800 underline underline-offset-4 hover:text-stone-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f0442c]"
              >
                What happens to your question
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
              <button
                type="button"
                onClick={() => {
                  setActiveStepIndex(0);
                  setIsTourOpen(true);
                }}
                className="min-h-11 text-sm font-semibold text-[#f0442c] hover:text-[#d33a24]"
              >
                Start the guided demo tour
              </button>
            </div>
          </div>
        </footer>
      </main>

      {/* Guided tour overlay */}
      {isTourOpen && activeStep && (
        <div className="fixed inset-0 z-30 bg-black/60 flex items-end md:items-center justify-center">
          <div className="w-full md:max-w-xl bg-white rounded-t-2xl md:rounded-2xl shadow-xl p-6 md:p-7 space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-500 mb-1">
                  Demo tour
                </p>
                <h2 className="font-serif text-lg md:text-xl font-semibold text-stone-900">
                  {activeStep.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setIsTourOpen(false)}
                className="text-xs text-stone-500 hover:text-stone-800"
              >
                Close
              </button>
            </div>
            <p className="text-sm text-stone-700 leading-relaxed">
              {activeStep.body}
            </p>
            <p className="text-xs text-stone-500">
              Step {activeStepIndex + 1} of {tourSteps.length}
            </p>
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={prevStep}
                disabled={activeStepIndex === 0}
                className="inline-flex items-center rounded-full border border-stone-300 px-4 py-1.5 text-xs font-semibold text-stone-700 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Back
              </button>
              <div className="flex-1" />
              {activeStepIndex < tourSteps.length - 1 ? (
                <button
                  type="button"
                  onClick={nextStep}
                  className="inline-flex items-center rounded-full bg-[#f0442c] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#d33a24]"
                >
                  Next
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsTourOpen(false)}
                  className="inline-flex items-center rounded-full bg-stone-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-stone-800"
                >
                  Finish tour
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
