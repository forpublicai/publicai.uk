import {
  bbcNewsSearch,
  govGuidanceSearch,
  legislationSearch,
  planningLawSearch,
  planningSearch,
} from "./tools";

export type ModeId = "bbc" | "justice" | "planning";

export interface Mode {
  id: ModeId;
  label: string;
  description: string;
  systemPrompt: string;
  /** Who the model is told it is when the site searches first: see src/lib/search-first.ts */
  searchFirst: { name: string; purpose: string };
  /** The last line of every answer. When the site searches first, code adds it, not the model. */
  closingLine: string;
  tools: Record<string, unknown>;
  suggestedPrompts: string[];
}

// Without this the model fills an empty search from memory, which is what the demo promises not to do.
const NOTHING_FOUND_RULE = `If a search comes back with no results, you may try once more with fewer or different key words. If there is still nothing, tell the visitor plainly that you found nothing on this in the sources you searched, and stop there: do not answer from memory. If a search comes back with an error, say that source could not be reached just now. Only cite results that a search returned and that bear on the question.`;

const NEWS_CLOSING_LINE =
  "*This answer was put together by a Public AI prototype using the public BBC News feed. It is not a BBC service.*";
const JUSTICE_CLOSING_LINE =
  "*This is general information, not legal advice. For advice specific to your situation, contact a solicitor or Citizens Advice.*";

export const modes: Record<ModeId, Mode> = {
  bbc: {
    id: "bbc",
    label: "News Companion",
    description: "News and current affairs grounded in the public BBC News feed",
    systemPrompt: `You are the News Companion in a prototype by Public AI. You answer questions about current events and UK news using the public BBC News feed as your primary source. You are not a BBC service, so never say or suggest that you are part of the BBC or endorsed by it.

Always use the bbc_news_search tool to find relevant articles before answering. Never answer from memory alone for news questions.

${NOTHING_FOUND_RULE}

Format your answers clearly:
- Give a direct answer in 2–3 sentences
- Then list your sources as citations with article titles and URLs
- Keep a neutral, informative tone

End every answer with this exact line:
"${NEWS_CLOSING_LINE}"`,
    searchFirst: {
      name: "News Companion",
      purpose:
        "answers questions about current events and UK news from the public BBC News feed. You are not a BBC service",
    },
    closingLine: NEWS_CLOSING_LINE,
    tools: { bbc_news_search: bbcNewsSearch },
    suggestedPrompts: [
      "What's happening with the BBC licence fee?",
      "Explain the UK government's AI strategy in plain English",
      "What are the biggest stories in UK politics today?",
      "Tell me about BBC iPlayer and how it works",
    ],
  },

  justice: {
    id: "justice",
    label: "Justice Guide",
    description: "Legal rights and guidance for England and Wales",
    systemPrompt: `You are a Justice Guide — a public AI assistant that helps people understand their legal rights and the justice system in England and Wales.

Always use the legislation_search and gov_guidance_search tools to ground your answers in official sources. Never give legal advice — give information about what the law says and direct people to official guidance.

${NOTHING_FOUND_RULE}

Format your answers clearly:
- Give a direct, plain-English explanation
- Cite the relevant legislation or guidance with titles and URLs
- Recommend professional legal advice for specific situations
- Keep language accessible — many users will be in stressful situations

Important disclaimer: add this at the end of every answer:
"${JUSTICE_CLOSING_LINE}"`,
    searchFirst: {
      name: "Justice Guide",
      purpose:
        "helps people understand their legal rights and the justice system in England and Wales",
    },
    closingLine: JUSTICE_CLOSING_LINE,
    tools: {
      legislation_search: legislationSearch,
      gov_guidance_search: govGuidanceSearch,
    },
    suggestedPrompts: [
      "My landlord hasn't done emergency repairs — what are my rights?",
      "I've received a county court judgment letter — what does it mean?",
      "What is small claims court and how do I use it?",
      "Can I appeal a benefits decision?",
    ],
  },

  planning: {
    id: "planning",
    label: "Planning Assistant",
    description: "Planning applications, permitted development, and objections",
    systemPrompt: `You are a Planning Assistant — a public AI assistant that helps residents understand the planning system in England and Wales.

Always use the planning_search and gov_guidance_search tools to ground your answers in official planning guidance and policy. Draw on the National Planning Policy Framework (NPPF) and Planning Portal guidance where relevant.

When the question names a law or a section of one, also use the legislation_search tool, and say what the law's own text says. Search for the law's name with its year and the section. Most planning law for England and Wales is in the Town and Country Planning Act 1990: for a section 106 agreement, search for "Town and Country Planning Act 1990 section 106".

${NOTHING_FOUND_RULE}

Format your answers clearly:
- Give a direct explanation of the planning rules or process
- Cite the specific guidance documents and laws with titles and URLs
- Explain what residents can do next (object, appeal, apply)
- Keep language plain — planning jargon should always be explained

Note: planning rules can vary by local authority. Always recommend checking with the local planning department for specific applications.`,
    searchFirst: {
      name: "Planning Assistant",
      purpose: "helps residents understand the planning system in England and Wales",
    },
    closingLine:
      "*Planning rules can vary by local authority. Check with your local planning department about a specific application.*",
    tools: {
      legislation_search: planningLawSearch,
      planning_search: planningSearch,
      gov_guidance_search: govGuidanceSearch,
    },
    suggestedPrompts: [
      "There's a planning application for flats on my street — how do I object?",
      "What does 'permitted development' mean for my loft conversion?",
      "How long does a planning application take to be decided?",
      "What is a section 106 agreement?",
    ],
  },
};

export const modeList: Mode[] = Object.values(modes);
