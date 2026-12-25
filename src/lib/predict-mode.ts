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
const PLANNING_AS_A_VERB = / planning (?=(to|on|a|an|my|our) )/g;

const count = (text: string, words: string[]) =>
  words.filter((word) => text.includes(` ${word} `) || text.includes(` ${word}s `)).length;

/**
 * The mode a question belongs to, or null when its words don't say.
 *
 * With no `current` mode, any lead will do. Once a chat has one, moving away takes a clear word, so
 * that "what about in Wales?" or "how do I object?" carries on where the visitor already is.
 */
export function predictMode(question: string, current: ModeId | null = null): ModeId | null {
  const text = ` ${question.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `.replace(
    PLANNING_AS_A_VERB,
    " "
  );

  const [best, next] = (Object.keys(WORDS) as ModeId[])
    .map((mode) => {
      const clear = count(text, WORDS[mode].clear);
      return { mode, clear, hint: count(text, WORDS[mode].hint) };
    })
    .sort((a, b) => b.clear - a.clear || b.hint - a.hint);

  if (best.clear === next.clear && best.hint === next.hint) return null;
  if (current && best.clear === 0) return null;
  return best.mode;
}
