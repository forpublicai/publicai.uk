import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { answeringModelFromEnv } from "@/lib/chat-model";
import { isDemoMode } from "@/lib/demo-mode";
import { OPERATOR } from "@/lib/operator";

// Every statement here describes what the code does. If you change the chat route, the tools, the
// model, the cookie or what gets logged, check this page in the same change.
//
// Still missing, and not to be guessed: any special data terms agreed with whoever runs the model,
// and a legal read of the whole page.

// Read the settings on each visit, as the chat route does, so the page can't name an old host.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "What happens to your question | Public AI prototype",
  description:
    "Where a question typed into the Public AI prototype goes, what is kept, and what not to type.",
};

const FOCUS =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#f0442c]";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="font-serif text-2xl font-semibold leading-tight text-stone-900">{title}</h2>
      {children}
    </section>
  );
}

function Item({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <li>
      <strong className="font-semibold text-stone-900">{title}</strong> {children}
    </li>
  );
}

function OutsideLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      className={`rounded-sm font-semibold text-stone-900 underline underline-offset-4 hover:text-stone-600 ${FOCUS}`}
    >
      {children}
    </a>
  );
}

function WhoRunsThis() {
  return (
    <Section title="Who runs this site">
      <p>
        {OPERATOR.project} runs this site. It is a fiscally sponsored project of{" "}
        {OPERATOR.organisation}, a nonprofit in the United States, which is responsible for the
        personal data described on this page. It runs the website only, and is not proposing or
        offering the service that the demo shows.
      </p>
      <p>
        For questions about your personal data, email{" "}
        <OutsideLink href={`mailto:${OPERATOR.email}`}>{OPERATOR.email}</OutsideLink>, or write to:
      </p>
      <address className="not-italic text-stone-900">
        {[OPERATOR.organisation, ...OPERATOR.address].map((line) => (
          <span key={line} className="block">
            {line}
          </span>
        ))}
      </address>
    </Section>
  );
}

function VisitDetails({ children }: { children: React.ReactNode }) {
  return (
    <p>
      Vercel also collects details about visits, such as your internet address and the rough
      location it suggests.{" "}
      <OutsideLink href="https://vercel.com/legal/privacy-notice">
        Vercel&apos;s privacy notice
      </OutsideLink>{" "}
      covers those details. {children}
    </p>
  );
}

function Cookies() {
  return (
    <Section title="Cookies and your browser">
      <p>
        The site sets one cookie, when you press Continue on the notice about this being a
        research demo. It records only that you have seen the notice, so that it does not
        appear on every visit. It lasts up to a year. Some browsers clear it sooner, and you
        can clear it yourself at any time.
      </p>
      <p>
        If you open the emoji picker, your browser loads the pictures from another service,
        jsDelivr, which can see your internet address but is not sent your question. If you
        pick an emoji, your browser remembers it to suggest it again.
      </p>
    </Section>
  );
}

/** With a model answering */
function LiveContent() {
  const { name, runBy } = answeringModelFromEnv();
  const isAnthropic = runBy?.toLowerCase() === "anthropic";
  // Followed by "that writes the answer": "the Claude model", or "Example 70B, the model"
  const model = /^an? /i.test(name) ? name.replace(/^an? /i, "the ") : `${name}, the model`;

  return (
    <>
      <div className="space-y-3">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#f0442c]">
          Prototype
        </p>
        <h1 className="font-serif text-3xl font-semibold leading-tight text-stone-900">
          What happens to your question
        </h1>
        <p>
          Your question goes to the company that hosts this site and to{" "}
          {isAnthropic ? "the company that" : "whoever"} runs the AI model. Some of
          its words may also go to public websites as a search.
        </p>
        <p>This page describes how a prototype works. It is not a legal privacy notice.</p>
      </div>

      <div className="rounded-2xl border border-stone-200 bg-stone-50 p-5 space-y-2">
        <h2 className="font-serif text-lg font-semibold text-stone-900">
          Please leave out names and case details
        </h2>
        <p>
          Do not type names, addresses, case or reference numbers, or anything about your health,
          money or family that you want to keep private. Ask in general terms. For example, ask
          &ldquo;What does a county court judgment mean?&rdquo; and do not paste in the letter.
        </p>
      </div>

      <Section title="Where it goes">
        <p>Your question is not sent while you type. When you press send:</p>
        <ul className="list-disc space-y-3 pl-5">
          <Item title="Vercel">
            hosts this site. It receives your question and the conversation so far.
          </Item>
          <Item title={runBy ?? "A service this page cannot name"}>
            runs {model} that writes the answer. The site passes your question and the
            conversation so far to it. In a very long conversation, the oldest part is left out.
          </Item>
          <Item title="GOV.UK and legislation.gov.uk">
            receive search words when something is looked up there. The model or this site
            chooses the words, and they can include words from your question and the ones before
            it. The request comes from this site, not from your browser.
          </Item>
          <Item title="BBC News">
            is not sent your search words. The site downloads whole sections of its public
            headlines, such as politics or health, and looks through them itself.
          </Item>
        </ul>
      </Section>

      <Section title="What is kept">
        <p>
          This site has no accounts and no database. Your browser holds the conversation while
          the page is open, and closing or reloading the page clears it, unless you opened it from
          a shared link. Parts of it can also be kept in other ways:
        </p>
        <ul className="list-disc space-y-3 pl-5">
          <Item title="Searches.">
            Results from GOV.UK and legislation.gov.uk can be stored at Vercel with their search
            words, to be used again if the same search comes up. The site treats them as out of
            date after five minutes for GOV.UK and an hour for legislation.gov.uk, but they may
            not be deleted straight away.
          </Item>
          <Item title="Shared links.">
            A link to a conversation has the whole conversation inside it, so anyone with the
            link can read it. It can stay in your browser history, and it comes back when you
            reload. In links made now, the conversation comes after <code>#c=</code>. Browsers do
            not send that part, so opening the link does not send the conversation to Vercel.
            Asking another question does, as described above.
          </Item>
          <Item title="Older shared links.">
            Links with <code>?c=</code> in them were made before this changed. They still open,
            but the conversation goes to Vercel each time one is opened or reloaded, and again
            with other requests the page makes while it is open. It can be kept in Vercel&apos;s
            record of requests. To share one of these conversations again, open it and use
            &ldquo;Copy link to this conversation&rdquo;, which makes a link of the new kind.
          </Item>
        </ul>
        <p>
          <strong className="font-semibold text-stone-900">Errors.</strong> If the model refuses
          a request, cannot be reached or stops partway through an answer, the site writes a
          short note to its log at Vercel. The note says what kind of error it was, and leaves
          out your question, the conversation and the answer. The people who run this site can
          read the log.
        </p>
        {isAnthropic ? (
          <p>
            Anthropic has its own rules on how long it keeps what it is sent. Read{" "}
            <OutsideLink href="https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data">
              Anthropic&apos;s page on how long it stores data
            </OutsideLink>
            .
          </p>
        ) : runBy ? (
          <p>
            {runBy} may have its own rules on how long it keeps what it is sent. This page does
            not know what they are, so do not assume that your question is deleted.
          </p>
        ) : (
          <p>
            This site&apos;s settings do not say who runs the model. This page cannot tell you
            how long your question is kept there, so do not assume that it is deleted.
          </p>
        )}
        <VisitDetails>
          It does not cover your question, which Vercel handles on behalf of this site.
        </VisitDetails>
      </Section>

      <Cookies />

      <WhoRunsThis />
    </>
  );
}

/** In demo mode, where no question leaves the browser */
function DemoContent() {
  return (
    <>
      <div className="space-y-3">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#f0442c]">Demo</p>
        <h1 className="font-serif text-3xl font-semibold leading-tight text-stone-900">
          What happens to your question
        </h1>
        <p>
          It stays in your browser. This site is a demo: the people, places and answers are made up, no AI model
          is connected, and what you type is not sent anywhere. Speaking is different, and is explained below.
        </p>
        <p>This page describes how a prototype works. It is not a legal privacy notice.</p>
      </div>

      <Section title="What you type">
        <p>
          The demo&apos;s answers are already in the page. Your question is not sent to this site, to an
          AI model or to a search. Closing or reloading the page clears it, with everything else you
          changed in the demo.
        </p>
      </Section>

      <Section title="If you speak">
        <p>
          Some browsers can turn your voice into words, and there the boxes have a microphone. It is off
          until you press it, and your browser asks you the first time. Where your browser can do this on your
          own device, the demo asks it to. Otherwise the sound may go to the company that makes your
          browser, or one it uses, under its own privacy terms. This site never receives the sound. The
          words go in the box, and stay in your browser like anything you type.
        </p>
      </Section>

      <Section title="Signing in">
        <p>
          The sign-in is made up. The phone number and the email address are already filled in, and
          belong to nobody. You can&apos;t put in your own. No text message or email is sent, and there are no
          accounts.
        </p>
      </Section>

      <Section title="What the site’s host sees">
        <p>
          Vercel hosts this site and sends you its pages. It is not sent what you type in the chat.
        </p>
        <VisitDetails>The people who run this site can see some of them too.</VisitDetails>
        <p>
          <strong className="font-semibold text-stone-900">Older shared links.</strong> Links with{" "}
          <code>?c=</code> in them hold a whole conversation from an earlier version of this site.
          They can&apos;t be opened while the site is a demo, but following one still sends that
          conversation to Vercel, and it can be kept in Vercel&apos;s record of requests.
        </p>
      </Section>

      <Section title="Cookies">
        <p>The demo sets no cookies.</p>
      </Section>

      <WhoRunsThis />
    </>
  );
}

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-stone-50 text-stone-900 font-sans">
      <header className="border-b border-stone-200 bg-white/90 backdrop-blur-sm sticky top-0 z-20">
        <div className="max-w-5xl mx-auto px-6 py-3 flex items-center gap-3">
          <Link href="/" className={`flex items-center gap-3 rounded-sm ${FOCUS}`}>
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
        <div className="rounded-2xl border border-stone-200 bg-white shadow-sm p-6 md:p-8 space-y-10 text-stone-600 leading-relaxed">
          {isDemoMode() ? <DemoContent /> : <LiveContent />}

          <Link
            href="/"
            className={`inline-flex min-h-11 items-center justify-center rounded-full bg-[#f0442c] px-6 py-3 text-sm font-semibold text-white hover:bg-[#d33a24] ${FOCUS}`}
          >
            Go to the demo
          </Link>
        </div>
      </main>
    </div>
  );
}
