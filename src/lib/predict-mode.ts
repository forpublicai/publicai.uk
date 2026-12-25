import type { ModeId } from "@/lib/modes";

/**
 * Words that point to a mode. A plural in "s" also matches, so list only the singular.
 *
 * `clear` words are enough on their own to say where a question belongs. `hint` words also turn up
 * in questions for the other modes, so they only break ties and help with a first question.
 */
const WORDS: Record<ModeId, { clear: string[]; hint: string[] }> = {
  bbc: {
    clear: [
      "bbc",
      "iplayer",
      "tv licence",
      "licence fee",
      "news",
      "headline",
      "current affairs",
      "politics",
      "election",
      "prime minister",
      "ai strategy",
    ],
    hint: ["today", "story", "stories", "government", "minister"],
  },
  justice: {
    clear: [
      "court",
      "tribunal",
      "judgment",
      "judgement",
      "legal aid",
      "legal advice",
      "solicitor",
      "small claims",
      "my rights",
      "legal rights",
      "landlord",
      "tenant",
      "eviction",
      "evict",
      "evicted",
      "benefits decision",
      "my benefits",
      "universal credit",
    ],
    hint: ["rights", "appeal", "hearing", "benefits", "legal", "law"],
  },
  planning: {
    clear: [
      "planning",
      "permitted development",
      "section 106",
      "loft",
      "listed building",
      "conservation area",
      "green belt",
      "right to light",
    ],
    hint: [
      "application",
      "object",
      "objection",
      "extension",
      "parking",
      "light",
      "traffic",
      "council",
      "developer",
    ],
  },
};

/** "I'm planning to move" is not about the planning system. */
const PLANNING_AS_A_VERB = / planning (?=(to|a|an|my|our) )/g;

/**
 * "Planning on" is nearly always a verb too, whoever does it: "what is the government planning on
 * tax?". It is the planning system when a place follows, or after a word that only a noun follows.
 */
const PLANNING_ON_A_PLACE = [
  / planning on (my|our|your|this|that) (\w+ )?(street|road|lane|avenue|green|estate|site|plot|land) (?!party|trip)/,
  / planning on \w+ (\w+ )?(street|road|lane|avenue|green|estate|site|plot) (?=$|(in|near|at|is|and|or) )/,
];
const PLANNING_ON_AS_A_NOUN = / (there|there s|there been|any|no|the|about|with|does|decides) planning on (?!\w+ing )/;

/**
 * Hints that together are about planning, for a chat that is on the news. A justice chat stays
 * where it is, because courts have applications to object to and permission to ask for as well.
 * "An extension of time" and "the application of AI" are something else.
 */
const PLANNING_TOGETHER = [
  [/ object(s|ing|ions?)? /, / applications? (?!of )/],
  [/ permission /, / extensions? (?!of )/],
];

const count = (text: string, words: string[]) =>
  words.filter((word) => text.includes(` ${word} `) || text.includes(` ${word}s `)).length;

/**
 * The mode a question belongs to, or null when its words don't say.
 *
 * With no `current` mode, any lead will do. Once a chat has one, moving away takes a clear word, so
 * that "what about in Wales?" or "how do I object?" carries on where the visitor already is. From
 * the news, which can't help with planning, two planning hints that belong together will also do.
 */
export function predictMode(question: string, current: ModeId | null = null): ModeId | null {
  const words = ` ${question.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;
  const planningOnIsANoun = [...PLANNING_ON_A_PLACE, PLANNING_ON_AS_A_NOUN].some((noun) =>
    noun.test(words)
  );
  const withoutVerb = words.replace(PLANNING_AS_A_VERB, " ");
  const text = planningOnIsANoun ? withoutVerb : withoutVerb.replace(/ planning (?=on )/g, " ");

  const [best, next] = (Object.keys(WORDS) as ModeId[])
    .map((mode) => {
      const clear = count(text, WORDS[mode].clear);
      return { mode, clear, hint: count(text, WORDS[mode].hint) };
    })
    .sort((a, b) => b.clear - a.clear || b.hint - a.hint);

  if (best.clear === next.clear && best.hint === next.hint) return null;
  if (current && best.clear === 0) {
    const together = PLANNING_TOGETHER.some((pair) => pair.every((word) => word.test(text)));
    return current === "bbc" && best.mode === "planning" && together ? "planning" : null;
  }
  return best.mode;
}
