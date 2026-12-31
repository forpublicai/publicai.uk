import type { AnsweringModel } from "@/lib/chat-model";

// The words on the home page that depend on which model answers. Everything here has to be true
// of the site as it runs, so change it together with what the site does.

export type TourStepId = "hero" | "bbc" | "justice" | "planning" | "trust" | "technology";

interface HomeCopy {
  tourSteps: { id: TourStepId; title: string; body: string }[];
  demoName: string;
  tryIt: string;
  whoAnswers: string;
  intro: string;
  newsCard: string;
  justiceCard: string;
  planningCard: string;
  news: string;
  exampleQuestion: string;
  exampleAnswer: string;
  planning: string;
  trust: string;
  model: string;
  aroundTheModel: string;
  whatItUses: string;
  notPartners: string | null;
}

const possessive = (name: string) => (name.endsWith("s") ? `${name}'` : `${name}'s`);

/** The page's words */
export const homeCopy = (model: AnsweringModel): HomeCopy => ({
  tourSteps: [
    {
      id: "hero",
      title: "Public AI demo, for the UK public",
      body:
        "This is a prototype by Public AI. It shows what a UK sovereign public AI could feel like: help with the news, the courts and local planning, showing which public sources it checks.",
    },
    {
      id: "bbc",
      title: "News companion: news + context",
      body:
        "Here the prototype looks up stories in BBC News's public feed through a structured tool call, so answers can point back to the original articles. It is not a BBC service.",
    },
    {
      id: "justice",
      title: "Justice guide: procedure + rights",
      body:
        "This section reframes “access to justice” as an experience: plain-English guidance grounded in official sources, with clear disclaimers and signposting.",
    },
    {
      id: "planning",
      title: "Planning assistant: clarity for residents",
      body:
        "Planning is high-volume and politically salient. This demo shows a bounded assistant that explains the process, timelines and options using GOV.UK guidance, and legislation.gov.uk when you ask about a law. It cannot look up individual applications.",
    },
    {
      id: "trust",
      title: "Trust: how answers are sourced",
      body:
        "The prototype can look things up in three public sources: the BBC News feed, GOV.UK and legislation.gov.uk. The panel beside the chat shows which ones were checked. The model writes the answer and can still get things wrong, so check the original.",
    },
    {
      id: "technology",
      title: "Technology: the model behind it",
      body:
        `Finally, we name the model. Answers are written by ${model.name}${model.runBy ? `, called through ${possessive(model.runBy)} API,` : ""} using what the tools find in public UK sources.`,
    },
  ],
  demoName: "Live demo",
  tryIt: "Try the live demo",
  whoAnswers: `Questions are answered by ${model.name}${model.runBy ? ` through ${possessive(model.runBy)} API` : ""}.`,
  intro:
    "A working prototype by Public AI of what public AI infrastructure could look like in the UK. It looks things up in public data from BBC News, GOV.UK and legislation.gov.uk, which does not imply their endorsement.",
  newsCard:
    "Look up headlines and summaries in BBC News's public feed, with links back to the original articles.",
  justiceCard:
    "Help people understand hearings, forms and timelines using GOV.UK guidance and legislation.gov.uk, always with appropriate disclaimers.",
  planningCard:
    "Explain how applications, objections and permitted development work in plain language, using GOV.UK guidance and legislation.gov.uk.",
  news: "The prototype helps people explore stories in the news. It reads BBC News's public feed through a structured tool call, not generic web scraping, and points back to the original articles.",
  exampleQuestion:
    "I keep seeing headlines about the TV licence — what is the BBC actually asking for?",
  exampleAnswer:
    "Here is a concise summary based on recent BBC News reporting, with links back to the original articles…",
  planning:
    "This prototype explains how the process works and how to respond, using GOV.UK guidance, and legislation.gov.uk when you ask about a law. It cannot look up a specific application or your council's own policies.",
  trust:
    "The demo on this site is a deliberately narrow slice: enough to show which public sources are checked for an answer. It does not have that governance in place.",
  model: `In this prototype, answers are written by ${model.name}${model.runBy ? `, called through ${possessive(model.runBy)} API` : ""}.`,
  aroundTheModel:
    "The important part is what sits around that model. Here, that is a small set of tools that look things up in public UK sources. A real public service would also need evaluation and governance.",
  whatItUses: `${model.name.replace(/^a(?=n? )/, "A")} writes the answers. The tools around it look things up in BBC News's public feed, GOV.UK and legislation.gov.uk.`,
  notPartners:
    model.runBy && !/^public ai\b/i.test(model.runBy)
      ? `Using ${possessive(model.runBy)} API does not imply a partnership with ${model.runBy} or its endorsement of this prototype.`
      : null,
});
