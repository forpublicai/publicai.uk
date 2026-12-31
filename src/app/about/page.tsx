import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteBar } from "@/components/SiteBar";
import { isDemoMode } from "@/lib/demo-mode";
import { OPERATOR } from "@/lib/operator";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "About this site | Public AI",
  description: "What this site is, what is real in it, and who is behind it. A demo, not a government service.",
};

const LINK = "rounded-sm font-semibold text-stone-900 underline underline-offset-4 hover:text-stone-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stone-900";

function Part({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="font-serif text-2xl font-semibold leading-tight text-stone-900">{title}</h2>
      {children}
    </section>
  );
}

export default function AboutPage() {
  // It describes the demo, so it would be wrong once a model answers
  if (!isDemoMode()) notFound();
  return (
    <div className="min-h-screen">
      <SiteBar page="about" />
      <main className="mx-auto max-w-2xl space-y-12 px-6 py-14 text-lg leading-relaxed text-stone-700 md:py-20">
        <div className="space-y-5">
          <h1 className="font-serif text-4xl font-semibold leading-tight text-stone-900 md:text-5xl">About this site</h1>
          <p className="text-xl">This site shows what a public AI service for the UK could be like. It is a demo and a proposal, not a working service, and not part of the government.</p>
        </div>
        <Part title="What you can do here">
          <p>Try <Link href="/" className={LINK}>the demo</Link>. Follow one of the five stories above it, such as a daughter whose mum is coming home from hospital. Or join as a new resident, and see what an administrator sees. Then read <Link href="/#proposal" className={LINK}>the proposal</Link>, which says why we think the UK should have a service like this and how it compares with GOV.UK Chat.</p>
        </Part>
        <Part title="What is real">
          <p>The proposal is real, and its facts link to their sources. Everything in the demo is made up: the people, the town, the council and the answers. No AI model is connected, and no council, broadcaster or public body is taking part.</p>
        </Part>
        <Part title="Who is behind it">
          <p>The proposal is a draft, and its authors are still to be confirmed. It isn&apos;t put forward by any company, charity or public body.</p>
          <p>If you live in the UK, or come from there, and want to help write it, get in touch: <a href={`mailto:${OPERATOR.email}`} className={LINK}>{OPERATOR.email}</a>.</p>
          <p>The <Link href="/privacy" className={LINK}>privacy page</Link> says what happens to what you type.</p>
        </Part>
      </main>
    </div>
  );
}
