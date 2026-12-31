import Image from "next/image";
import Link from "next/link";

const LAUNCH = "https://gds.blog.gov.uk/2026/05/14/gov-uk-chat-launches/";
const DESIGN = "https://insidegovuk.blog.gov.uk/2026/08/19/designing-gov-uk-chat-for-the-gov-uk-app/";
const YEAR = "https://gds.blog.gov.uk/2026/07/01/gov-uk-app-one-year-of-easier-faster-services-in-your-pocket/";

// Every line about GOV.UK needs a source, and the date under the table says when they were read.
const COMPARISON: { what: string; govuk: string; source?: string; ours: string }[] = [
  { what: "Draws on", govuk: "Guidance on GOV.UK, and nothing else", source: DESIGN, ours: "Your council, local groups, local news, the BBC and GOV.UK, as each one agrees" },
  { what: "Local services", govuk: "The app around it finds your council and links to its services", source: YEAR, ours: "Reports, bookings and renewals, from the chat" },
  { what: "Gets things done", govuk: "Answers, with links. The team is exploring agents that complete tasks", source: YEAR, ours: "Fills in and sends, once you say so" },
  { what: "Your details", govuk: "Asks you not to share them, and filters them out", source: LAUNCH, ours: "Uses only what you allow, one service at a time" },
  { what: "Having a say", govuk: "The pages linked here don't mention it", ours: "Public projects ask people what to do next, and show what changed" },
  { what: "Where", govuk: "In the GOV.UK app, on a phone", source: LAUNCH, ours: "On the web, on any device" },
  { what: "Run by", govuk: "The Government Digital Service", source: LAUNCH, ours: "A public body independent of ministers. Which one is an open question" },
  { what: "Today", govuk: "Live since May 2026", source: LAUNCH, ours: "A demo. Nothing is connected yet" },
];

const LINK = "rounded-sm underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stone-900";

function Part({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-4">
      <h2 className="font-serif text-2xl font-semibold leading-tight md:text-3xl">{title}</h2>
      {children}
    </section>
  );
}

/** The case for a UK AI service, under the demo */
export function Pitch() {
  return (
    <>
      <main id="proposal" className="mx-auto max-w-5xl space-y-14 px-6 py-16 text-lg leading-relaxed text-stone-700 md:space-y-20 md:py-24 [&_:is(h1,h2,h3,strong)]:text-stone-900">
        <header className="max-w-2xl space-y-5">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-600">The proposal</p>
          <h1 className="font-serif text-4xl font-semibold leading-tight md:text-5xl">A UK AI service</h1>
          <p className="text-xl">Your bin was missed. Today that means finding the right website, the right page and the right form. It should take one sentence.</p>
          <p>We think the UK should have an AI service of its own: one place where your council, your community and the BBC work for you, and you decide what each of them sees.</p>
        </header>

        <div className="max-w-2xl space-y-14 md:space-y-20">
          <Part title="Why it should be public">
            <p>People already ask AI about letters they don&apos;t understand, rent they can&apos;t pay and news they aren&apos;t sure of. The assistants they ask mostly belong to a few private companies, which decide what the answers draw on and what happens to the questions.</p>
            <p>Britain has met this before. It didn&apos;t leave broadcasting or libraries to whoever got there first. It built public ones, and people could use both.</p>
          </Part>
          <Part title="What it does">
            <ul className="space-y-4">
              <li><strong>It joins things up.</strong> Bins, library books, planning notices, the surgery, the repair café, the headlines. You connect the ones you use.</li>
              <li><strong>It finishes the job.</strong> It drafts the letter, books the collection and tells you when someone replies. Nothing is sent until you press Send.</li>
              <li><strong>It works in the open.</strong> A park or a library can have its own public project. It says what it&apos;s doing, asks people what to do next, and shows who decided.</li>
              <li><strong>It answers to someone.</strong> Changes to how it behaves are approved by a named person, published, and can be undone.</li>
            </ul>
          </Part>
        </div>

        <Part title="Isn't that GOV.UK Chat?">
          <p className="max-w-2xl">No, though they should work together. The government put a chat in the GOV.UK app in May 2026, and it is the right place for questions about tax, benefits or driving. Most of daily life is more local than that.</p>
          <div role="region" aria-label="GOV.UK Chat and Public AI UK compared" tabIndex={0} className="overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stone-900">
            <table className="w-full min-w-[36rem] border-collapse text-left text-base leading-snug">
              <thead>
                <tr className="border-b-2 border-stone-900 text-stone-900"><td className="w-1/5 py-3 pr-4" /><th scope="col" className="w-2/5 py-3 pr-6">GOV.UK Chat</th><th scope="col" className="w-2/5 py-3">Public AI UK, as proposed</th></tr>
              </thead>
              <tbody>
                {COMPARISON.map(({ what, govuk, source, ours }) => (
                  <tr key={what} className="border-b border-stone-300 align-top">
                    <th scope="row" className="py-4 pr-4 font-semibold text-stone-900">{what}</th>
                    <td className="py-4 pr-6">{govuk}{source && <>{" "}<a href={source} aria-label={`Source: ${what}`} className={`text-sm text-stone-600 ${LINK}`}>Source</a></>}</td>
                    <td className="py-4">{ours}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-sm text-stone-600">Checked on 31 December 2026.</p>
        </Part>

        <div className="max-w-2xl space-y-14 md:space-y-20">
          <Part title="Start with one town">
            <p>National programmes are slow, and trust is local. So start with one council, its library and its local paper.</p>
            <ol className="list-decimal space-y-3 pl-6 marker:font-semibold marker:text-stone-900">
              <li><strong>Connect what is already open.</strong> Bin days, planning notices, library events and GOV.UK guidance.</li>
              <li><strong>Add the jobs people ask for most.</strong> A missed bin, a broken street light, a renewed book.</li>
              <li><strong>Let people steer one real decision,</strong> then tell them what changed because of it.</li>
            </ol>
            <p>Judge it on two numbers: how many jobs got finished, and how many people came back.</p>
          </Part>
          <Part title="What isn't settled">
            <p>Who should run it. How it is paid for. Which open model it uses, and where that runs. What the BBC and other publishers would want in return for their work. These need the people who&apos;d have to live with the answers, so we&apos;d rather ask than guess.</p>
          </Part>
          <Part title="Help build it">
            <p>If you work in a council, a library, a newsroom or a residents&apos; group and would try this with us, write to <a href="mailto:hello@publicai.co" className={LINK}>hello@publicai.co</a>.</p>
          </Part>
        </div>
      </main>
      <footer className="border-t border-stone-300">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-6 py-6 text-sm text-stone-600">
          <span className="relative h-8 w-32"><Image src="/public-AI-logo.png" alt="Public AI" fill sizes="128px" className="object-contain object-left" /></span>
          <p className="flex-1 basis-72">A proposal by Public AI. No council, broadcaster or public body named here has endorsed it.</p>
          <Link href="/privacy" className={`inline-flex min-h-11 items-center ${LINK}`}>Privacy</Link>
        </div>
      </footer>
    </>
  );
}
