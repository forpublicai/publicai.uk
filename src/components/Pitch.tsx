import Image from "next/image";
import Link from "next/link";
import type { Chapter } from "@/components/service/tour-data";

const LAUNCH = "https://gds.blog.gov.uk/2026/05/14/gov-uk-chat-launches/";
const DESIGN = "https://insidegovuk.blog.gov.uk/2026/08/19/designing-gov-uk-chat-for-the-gov-uk-app/";
const YEAR = "https://gds.blog.gov.uk/2026/07/01/gov-uk-app-one-year-of-easier-faster-services-in-your-pocket/";
const PROSPECT = "https://www.prospectmagazine.co.uk/ideas/media/69423/artificial-intelligence-journalism-reinvention";
const NEWS_STUDY = "https://www.ebu.ch/news/2025/10/ai-s-systemic-distortion-of-news-is-consistent-across-languages-and-territories-international-study-by-public-service-broadcaste";
const OPENAI = "https://www.gov.uk/government/news/openai-to-expand-into-uk-data-hosting-after-major-growth-deal";
const EVIDENCE = "https://committees.parliament.uk/writtenevidence/165636/html/";
const COMMITTEE = "https://publications.parliament.uk/pa/cm5902/cmselect/cmcumeds/140/report.html";
const WHITE_PAPER = "https://www.gov.uk/government/publications/our-national-broadcaster-personal-local-universal-the-bbc-royal-charter-review-white-paper";
const NHS_APP = "https://www.england.nhs.uk/2025/12/record-numbers-using-nhs-app-to-manage-health/";
const FULL_FACT = "https://fullfact.org/ai-benchmark/report-one/";
const OFCOM = "https://www.ofcom.org.uk/media-use-and-attitudes/attitudes-to-news/one-in-five-brits-using-ai-to-keep-up-with-news";
const DELAYS = "https://www.nuffieldtrust.org.uk/resource/delayed-discharges-from-hospital";
const CENSUS = "https://ons.gov.uk/peoplepopulationandcommunity/culturalidentity/language/bulletins/languageenglandandwales/census2021";
const APERTUS = "https://www.cscs.ch/science/computer-science-hpc/2026/apertus-15-building-the-next-generation-of-open-ai-infrastructure";
const DIIA = "https://oecd.ai/en/dashboards/policy-initiatives/diiaai-the-worlds-first-national-ai-agent-that-delivers-government-services";
const TAINA = "https://oecd.ai/en/dashboards/policy-initiatives/taina-public-service-agent";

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

/** One kind of person or place it helps, and the part of the demo that shows it */
function Use({ name, title, chapter, watch, children }: { name: string; title: string; chapter: Chapter; watch: string; children: React.ReactNode }) {
  return (
    <section aria-label={name} className="grid gap-x-12 gap-y-4 border-t-2 border-stone-900 pt-6 md:grid-cols-[16rem_1fr]">
      <div className="space-y-3">
        <h2 className="font-serif text-2xl font-semibold leading-tight md:text-3xl">{title}</h2>
        <a href={`#watch-${chapter}`} className={`inline-flex min-h-11 items-center gap-2 text-base font-semibold text-stone-900 ${LINK}`}>
          <svg aria-hidden viewBox="0 0 24 24" className="size-4 shrink-0 fill-[#c93418]"><path d="M6 4v16l14-8z" /></svg>Watch: {watch}
        </a>
      </div>
      <div className="max-w-2xl space-y-4">{children}</div>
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
          <p className="text-xl">Your mum comes home from hospital tomorrow. The council, the surgery, a neighbour and your brother all need to know. Tonight that means a search, a phone queue and a form. It should take one message.</p>
          <p>We think the UK should have an AI service of its own: one place where your council, your community and the NHS work for you, and you decide what each of them sees.</p>
        </header>

        <div className="max-w-2xl space-y-14 md:space-y-20">
          <Part title="Why it should be public">
            <p>AI is becoming the way people reach the things they trust: the news, the surgery, the school, the council. Most of the assistants they use belong to a few private companies, nearly all in the United States or China. Those companies decide what an answer draws on and what happens to the question.</p>
            <p>Britain has met this before. It didn&apos;t leave broadcasting or libraries to whoever got there first. It built public ones, and people could use both.</p>
            <figure className="border-l-4 border-stone-900 pl-6">
              <blockquote className="font-serif text-2xl leading-snug text-stone-900">&ldquo;Open, democratic societies have always needed public service journalism to survive and flourish. In future, they will need something akin to public service intelligence.&rdquo;</blockquote>
              <figcaption className="mt-3 text-base">David Caswell and Mary Fitzgerald in <a href={PROSPECT} className={LINK}><cite>Prospect</cite>, March 2025</a>.</figcaption>
            </figure>
          </Part>
          <Part title="What it is">
            <ul className="space-y-4">
              <li><strong>An assistant anyone can use.</strong> As easy as the ones people already have, built on open models and answerable to the public here.</li>
              <li><strong>A way into public life.</strong> Bins, library books, planning notices, the surgery, the repair café, the headlines. You connect the ones you use.</li>
              <li><strong>A public option for AI.</strong> What the BBC is for news. You can still use any other assistant, and this one sets a standard for the rest.</li>
              <li><strong>Something others can build on.</strong> A council, a charity or a small British company could add a service without building an assistant of its own.</li>
            </ul>
          </Part>
        </div>

        <div className="space-y-14 md:space-y-20">
          <div className="max-w-2xl space-y-4">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-600">What it&apos;s good for</p>
            <p className="text-xl">Here is the same service from four sides. Each one is a part of the demo you can watch.</p>
          </div>
          <Use name="Journalism" title="Good for journalism" chapter="true" watch="Is this true?">
            <p>People now ask an assistant what happened today. One in five UK adults <a href={OFCOM} className={LINK}>used AI to keep up with the news</a> in the past month. The answers often aren&apos;t good enough. In a study the BBC led in 2025, journalists checked more than 3,000 of them, and <a href={NEWS_STUDY} className={LINK}>45% had at least one significant problem</a>. In 2026 Full Fact tested five chatbots for 70 days and found <a href={FULL_FACT} className={LINK}>old figures given as current, and different answers on different days</a>.</p>
            <p>Part of the cause may be money. Many publishers block assistants that take their work for nothing, so answers get built from whatever is left. A public service can do the opposite: license the reporting, name the reporter, link to the story and pay for it.</p>
            <p>So we&apos;d start with checking. Did this happen? Who reported it, and when? People ask that every day, and a wrong answer does harm. It also runs the other way: when 212 people ask about the same rumour, a newsroom should hear about it.</p>
            <p>The BBC is the obvious place to begin, because it is still <a href={OFCOM} className={LINK}>where most people get their news</a>. Its Charter runs out at the end of December 2027, and the next one is being written now. The government&apos;s <a href={WHITE_PAPER} className={LINK}>white paper</a> would give it a new core purpose in research and technology, AI included.</p>
            <p><strong>We aren&apos;t the first to say the BBC should do this.</strong> In October 2026 the committee of MPs looking at the Charter <a href={COMMITTEE} className={LINK}>reported the idea</a>: a public service AI model, made by the BBC with AI companies, that people could trust as an alternative. It didn&apos;t rule on that, but it did recommend giving the BBC a public purpose on innovation and technology. <a href={EVIDENCE} className={LINK}>Evidence sent to the committee</a> sets out how an assistant could work.</p>
            <p>It shouldn&apos;t stop at the BBC. Local papers and other publishers should be able to join on the same terms.</p>
          </Use>
          <Use name="The NHS" title="Good for the NHS" chapter="mum" watch="Mum's coming home">
            <p>On an average day in August 2026, <a href={DELAYS} className={LINK}>13,704 people in England&apos;s acute hospitals</a> were well enough to leave and still there. The main reason is a lack of care or beds elsewhere, and no assistant can make up for that. But some of the work of going home is messages, between a ward, a surgery, a council and a family that all keep separate lists.</p>
            <p>That is work it can do. It writes to everyone who needs to know, shows who has answered, and points out the gap nobody had noticed: who helps her up to bed tonight?</p>
            <p>It gives no medical advice, and it never sees your notes. It would sit beside the NHS App and do the part that happens outside the surgery.</p>
          </Use>
          <Use name="Councils" title="Good for councils and neighbours" chapter="corner" watch="The school corner">
            <p>If 31 people report the same dangerous corner, a council gets 31 letters and each person thinks they are the only one. A public service can see that it is one problem. With their say-so, it brings them together.</p>
            <p>From there it works in the open. A park, a library or a street can have its own public project, which says what it&apos;s doing, asks people what to do next, and shows who decided. The council gets one clear request with the evidence attached. The neighbours get an answer.</p>
          </Use>
          <Use name="Every language" title="Good for people who are left out" chapter="letter" watch="A letter from school">
            <p>At the 2021 census, <a href={CENSUS} className={LINK}>about a million people in England and Wales</a> couldn&apos;t speak English well, or at all. Often a child does the translating, including the letters that are about the child.</p>
            <p>A public service has to work for everyone, and not only for the people it&apos;s easiest to reach. So it reads the letter in your language, writes back in English, and asks for an interpreter when you need a person.</p>
          </Use>
        </div>

        <div className="max-w-2xl space-y-14 md:space-y-20">
          <Part title="How it should behave">
            <ul className="space-y-4">
              <li><strong>It finishes the job.</strong> It drafts the letter, books the collection and tells you when someone replies. Nothing is sent until you press Send.</li>
              <li><strong>It shows where answers come from.</strong> Each one names its sources and their dates, and says so when it doesn&apos;t know.</li>
              <li><strong>It answers to someone.</strong> Changes to how it behaves are <a href="#watch-admin" className={LINK}>approved by a named person</a>, published, and can be undone.</li>
            </ul>
          </Part>
          <Part title="What it isn't">
            <p>It isn&apos;t a contract to use someone else&apos;s chatbot. <a href={OPENAI} className={LINK}>Civil servants already use ChatGPT</a>, and that may well help them. But it&apos;s a tool for staff, owned elsewhere. This would be a service for the public, built on open models and governed here.</p>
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
          <Part title="Parts of it exist already">
            <ul className="space-y-4">
              <li><strong>The UK</strong> has the NHS App, with <a href={NHS_APP} className={LINK}>more than 39 million registered users</a> in England.</li>
              <li><strong>Switzerland</strong> has Apertus, <a href={APERTUS} className={LINK}>a fully open language model</a> made by its public universities and trained on a public supercomputer.</li>
              <li><strong>Ukraine</strong> has Diia.AI, which <a href={DIIA} className={LINK}>provides a government service inside the chat</a>. The first was an income certificate.</li>
              <li><strong>The Dominican Republic</strong> has Taína, an open source assistant covering <a href={TAINA} className={LINK}>more than 800 public services</a>.</li>
            </ul>
            <p>What nobody has done yet, as far as we know, is join the pieces: an open model, public services, local life and trusted news in one place.</p>
          </Part>
          <Part title="Start with one town">
            <p>News can start nationally. Services can&apos;t, because trust in them is local. So start those with one council, its library and its local paper.</p>
            <ol className="list-decimal space-y-3 pl-6 marker:font-semibold marker:text-stone-900">
              <li><strong>Connect what is already open.</strong> Bin days, planning notices, library events and GOV.UK guidance.</li>
              <li><strong>Add the jobs people ask for most.</strong> A missed bin, a broken street light, a renewed book.</li>
              <li><strong>Let people steer one real decision,</strong> then tell them what changed because of it.</li>
            </ol>
            <p>Judge it on three numbers: how many jobs got finished, how many people came back, and how often it got the news right next to the assistants people use today. Publish all three.</p>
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
          <p className="flex-1 basis-72">This is a proposal. No public body named here has endorsed it, and no company or charity is putting it forward.</p>
          <Link href="/privacy" className={`inline-flex min-h-11 items-center ${LINK}`}>Privacy</Link>
        </div>
      </footer>
    </>
  );
}
