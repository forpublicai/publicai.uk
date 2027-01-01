import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { isDemoMode } from "@/lib/demo-mode";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "There is no sign-in | Public AI prototype",
};

export default function SignInPage() {
  // The demo opens at its made-up sign-in
  if (isDemoMode()) redirect("/");
  return (
    <div className="min-h-screen bg-stone-50 text-stone-900 font-sans">
      <header className="border-b border-stone-200 bg-white/90 backdrop-blur-sm sticky top-0 z-20">
        <div className="max-w-5xl mx-auto px-6 py-3 flex items-center gap-3">
          <Link href="/" className="flex items-center gap-3">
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
          </Link>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-6 py-12">
        <div className="rounded-2xl border border-stone-200 bg-white shadow-sm p-6 md:p-8 space-y-6">
          <div className="space-y-3">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#f0442c]">
              Prototype
            </p>
            <h1 className="font-serif text-3xl font-semibold leading-tight">
              There is no sign-in
            </h1>
            <p className="text-stone-600 leading-relaxed">
              This site is a prototype by Public AI. It has no accounts, so there is nothing to sign
              in to, and it is not connected to the accounts of any other organisation.
            </p>
            <p className="text-stone-600 leading-relaxed">
              The whole demo is open to everyone on the home page.
            </p>
          </div>
          <Link
            href="/"
            className="inline-flex min-h-11 items-center justify-center rounded-full bg-[#f0442c] px-6 py-3 text-sm font-semibold text-white hover:bg-[#d33a24] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#f0442c]"
          >
            Go to the demo
          </Link>
        </div>
      </main>
    </div>
  );
}
