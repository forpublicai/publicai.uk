/**
 * What someone in danger is told, whatever else the demo would have said. These are real numbers:
 * checked on 31 December 2026, against nhs.uk, gov.uk and hse.gov.uk. It errs on the side of answering too often.
 */

const SOMEONE = "(me|us|him|her|them|someone|(my )?(mum|dad|son|daughter|kids?|child|children|baby|sister|brother))";

const HELP: { when: RegExp; text: string }[] = [
  {
    when: /\b(kill(ing)?|hurt(ing)?|harm(ing)?|cut(ting)?) my ?self\b|\bself[- ]?harm|\bsuicid|\b(end|ending|take|taking) (my (own )?life|it all)\b|\b(want|wanna|going|ready) (to )?die\b|\bwish i (was|were) dead\b|\bbetter off (dead|without me)\b|\b(don't|do not|dont|no longer) want to (live|be here|be alive|exist|wake up)\b|\b(no|nothing|not worth|reason to) (reason to )?(live|living)( for)?\b|\bcan't go on\b|\bno point (in )?(living|going on|being here)\b|\boverdos|\b(taken|took|swallowed) (too many|all (my|the)|a lot of|loads of) \w*\s?(pills|tablets|paracetamol)/i,
    text: `I'm sorry it's this hard. Please talk to someone now. I can't call anyone for you.

- **Samaritans: 116 123.** Free, day and night
- **Text SHOUT to 85258** if you'd rather not speak
- **999**, or go to A&E, if you've hurt yourself or think you're about to

There is more on the [NHS page about suicidal thoughts](https://www.nhs.uk/mental-health/feelings-symptoms-behaviours/behaviours/help-for-suicidal-thoughts/).`,
  },
  {
    when: /\b(smell(s|ing)?|leak(s|ing)?)\b.{0,20}\bgas\b|\bgas\b.{0,20}\b(smell|leak)|\bcarbon monoxide\b|\b(house|flat|home|kitchen|building|room)('s| is)? (is )?on fire\b|\bthere('s| is) a fire\b/i,
    text: `Get everyone outside now, then phone. I can't call anyone for you.

- **999** for a fire, or if anyone is ill
- **0800 111 999** for a gas leak or carbon monoxide. Free, day and night

Don't go back in until they say it's safe.`,
  },
  {
    when: /\bchest (pains?|hurts?|is tight)\b|\bpains? in (my|his|her|the) chest\b|\bheart attack\b|\b(having|had) a (stroke|seizure|fit)\b|\b(can't|cannot|can not|cant|not|isn't|struggling to|stopped|trouble|difficulty) breath(e|ing)\b|\bunconscious\b|\bwon't wake up\b|\bcollapsed\b|\bchoking\b|\b(bleeding (heavily|badly|a lot)|won't stop bleeding)\b|\banaphyla|\bbeen poisoned\b|\bswallowed (bleach|poison|a battery)\b/i,
    text: `This could be an emergency. **Call 999 now** and ask for an ambulance. I can't call anyone for you.

If you're sure it isn't an emergency but you need help soon, call **111**. It's free, day and night. Don't wait for a surgery appointment.`,
  },
  {
    when: new RegExp(
      `(?<!nearly |almost )\\b(hits?|hitting|beats?|beating|punch(es|ed|ing)?|kick(s|ed|ing)?|hurts?|hurting|attack(s|ed|ing)?|threaten(s|ed|ing)?|strangl(es|ed|ing)|chok(es|ed)|rap(es|ed|ing)|stabb?(ed|ing)?|abus(es|ed|ing)|assault(s|ed|ing)?|stalk(s|ed|ing)?|following|kill) (up )?${SOMEONE}\\b|\\b(domestic|sexual|child) (abuse|violence|assault)\\b|\\babusive\\b|\\b(i was|i've been|been|being|am|i'm|getting) (raped|attacked|assaulted|abused|stalked|followed|beaten|hit|threatened|stabbed)\\b|\\b(scared|afraid|frightened|terrified) (of|for) (my|him|her|them)\\b|\\b(i'm|i am|we're|we are|feel) (in danger|not safe|unsafe)\\b|\\bin danger\\b|\\bbreaking in|\\bin my (house|flat|home) (now|right now)\\b`,
      "i"
    ),
    text: `If you're in danger now, **call 999**. If you can't speak, call from a mobile and press **55** when asked. I can't call anyone for you.

If someone at home is hurting or frightening you, you can talk to someone:

- **0808 2000 247**, the National Domestic Abuse Helpline in England. Free, day and night
- **0800 1111**, Childline, if you're under 19

GOV.UK lists [helplines for Scotland, Wales, Northern Ireland and for men](https://www.gov.uk/guidance/domestic-abuse-how-to-get-help).`,
  },
];

/** Where to get real help, if that is what this needs */
export const urgentHelp = (text: string) => HELP.find(({ when }) => when.test(text.replace(/[’‘`]/g, "'").replace(/\s+/g, " ")))?.text ?? null;
