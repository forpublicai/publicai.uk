import { FIRST_CHANGE, PEOPLE, SIGN_IN_CODE } from "@/lib/service-data";
import { STORIES } from "@/lib/story-data";
import { STEPS } from "./Meet";
import { halinaAt, joining, release, residentAt, startAs, type Shown, type State } from "./store";

// The tour: a list of scenes, played in order by Tour.tsx. Each scene is the whole service as it stands
// at that point, so the slider can go to any of them, and someone can take over from any of them.
//
// What is said is recorded in public/tour/narration.mp3, one scene after another. `seconds` is how long
// each one lasts in that file, so change the words, the recording and the seconds together.

export const CHAPTERS = {
  joining: "Joining",
  mum: "Mum's coming home",
  true: "Is this true?",
  corner: "The school corner",
  letter: "A letter from school",
  admin: "Who's in charge",
  end: "Your turn",
} as const;
export type Chapter = keyof typeof CHAPTERS;

export interface Scene {
  chapter: Chapter;
  seconds: number;
  /** What the narrator says, or the person named in `voice` */
  says: string;
  voice?: string;
  place: string;
  state: () => State;
  /** The name of what is pressed at the end of it, which leads to the next one */
  click?: string;
  /** The name of what to scroll to, if it isn't what is pressed */
  shows?: string;
  /** Something that fills in bit by bit, and when: who Helen is, the phone number, the code, the services to connect, or a story's first message */
  types?: { what: string; from: number; to: number };
  /** The step of the first visit */
  welcome?: number;
}

const VOTE = "No stopping on the corner at school times";
const PICKS = ["bins", "surgery", "library", "whats-on", "neighbours"];
const signedUp = (): State => ({ ...joining(), signedIn: true });
const approved = (): State => {
  const s = startAs("admin");
  return { ...s, ...release(s, FIRST_CHANGE.title, FIRST_CHANGE.settings!, FIRST_CHANGE.id) };
};

export const SCENES: Scene[] = [
  {
    chapter: "joining", seconds: 8, place: "home",
    says: "This is Helen. She works until six, her daughter's at the primary school, and her mum lives on her own.",
    // The three come at 1.4, 3 and 4.6 seconds, as they are said, and at 6.2 the card with them goes
    state: joining, click: "Join", types: { what: "meet", from: -0.2, to: 6.2 },
  },
  {
    chapter: "joining", seconds: 3.57, place: "home",
    says: "Today, she's joining Public AI UK.",
    state: joining, click: "Text me a code", types: { what: "phone", from: 0.4, to: 2.3 },
  },
  {
    chapter: "joining", seconds: 4.87, place: "home",
    says: "All it takes is a UK mobile number, and a code.",
    state: () => ({ ...joining(), codeSent: true }), click: "Sign in", types: { what: "code", from: 0.8, to: 3 },
  },
  {
    chapter: "joining", seconds: 11.12, place: "home",
    says: "If she says so, it looks up what the council already knows, so she doesn't have to type it all in. She checks every line.",
    state: signedUp, click: "Continue", welcome: 1,
  },
  {
    chapter: "joining", seconds: 8.35, place: "home",
    says: "Then she picks what to connect. Each service sees only what it lists, and nothing more.",
    state: signedUp, click: "Finish", welcome: 2, types: { what: "services", from: 1.5, to: 6 },
  },
  {
    chapter: "mum", seconds: 11.16, place: "home", voice: "Helen",
    says: "The hospital's sending Mum home tomorrow, after her fall. She lives on her own, I'm at work till six, and I don't know where to start.",
    state: () => residentAt([]), click: "Send", types: { what: "mum", from: 0.9, to: 9 },
  },
  {
    chapter: "mum", seconds: 16.49, place: "chat/mum",
    says: "It's twenty to ten at night. Four people need to know, so it's written to each of them: the council, the surgery, the lunch club, and her brother. But nothing goes until Helen says so.",
    state: () => residentAt([["mum", 0]]), click: "Send all four",
  },
  {
    chapter: "mum", seconds: 15.31, place: "chat/mum",
    says: "By morning, all four have answered. And there's a gap. Nobody can help her mum up to bed tonight. So it suggests Ruth, two doors down, who's offered to help.",
    state: () => residentAt([["mum", 1]]), click: "Yes, ask Ruth",
  },
  {
    chapter: "mum", seconds: 13.3, place: "chat/mum",
    says: "Her mum is home. The nurse has been through the tablets, and the soup's on the side. There's nothing left to chase. Helen can just go and see her.",
    state: () => residentAt([["mum", 2]]),
  },
  {
    chapter: "true", seconds: 8.73, place: "home",
    says: "On Sunday evening, a message is flying round the parents' group. So Helen asks.",
    state: () => residentAt([["mum", 2]]), click: "Send", types: { what: "true", from: 1, to: 6 },
  },
  {
    chapter: "true", seconds: 15.43, place: "chat/true",
    says: "Part of it is true. The frightening part isn't. And it shows where each fact came from: a notice from the water company, and a reporter who went to look.",
    state: () => residentAt([["true", 0], ["mum", 2]]), click: "Give me something to post back",
  },
  {
    chapter: "true", seconds: 6.89, place: "chat/true",
    says: "It even helps her put people right, without making anyone feel daft.",
    state: () => residentAt([["true", 1], ["mum", 2]]), click: "Tell me when it's sorted",
  },
  {
    chapter: "true", seconds: 15.98, place: "chat/true",
    says: "Two hundred and twelve people asked the same thing that night. The local paper heard about it, and put the facts at the top of its page. By bedtime, people were sharing that instead.",
    state: () => residentAt([["true", 2], ["mum", 2]]),
  },
  {
    chapter: "corner", seconds: 10.16, place: "home", voice: "Helen",
    says: "A car nearly hit my daughter on the corner by the school. Again! I've reported it before, and nothing happens.",
    state: () => residentAt([["true", 2], ["mum", 2]]), click: "Send", types: { what: "corner", from: 0.9, to: 8.2 },
  },
  {
    chapter: "corner", seconds: 14.77, place: "chat/corner",
    says: "She isn't the only one. Thirty-one people have reported that corner, and each of them thought they were on their own. With their permission, it can bring them together.",
    state: () => residentAt([["corner", 0], ["true", 2], ["mum", 2]]), click: "Yes. Ask them",
  },
  {
    chapter: "corner", seconds: 8.33, place: "chat/corner",
    says: "Twenty-six said yes. Now it's a public project, and anyone can follow it.",
    state: () => residentAt([["corner", 1], ["true", 2], ["mum", 2]]), click: "Mill Lane corner",
  },
  {
    chapter: "corner", seconds: 9.34, place: "public/school-corner",
    says: "They can see the pattern, what's being done, and who decides. Helen picks what to ask for first.",
    state: () => residentAt([["corner", 1], ["true", 2], ["mum", 2]]), click: VOTE,
  },
  {
    chapter: "corner", seconds: 5.09, place: "public/school-corner",
    says: "And her answer is counted, next to everyone else's.",
    state: () => ({ ...residentAt([["corner", 1], ["true", 2], ["mum", 2]]), votes: { "school-corner": 0 } }), shows: VOTE,
  },
  {
    chapter: "corner", seconds: 9.54, place: "chat/corner",
    says: "Six weeks later, nobody can stop on that corner at school times. Her daughter's class painted the sign.",
    state: () => residentAt([["corner", 2], ["true", 2], ["mum", 2]]),
  },
  {
    chapter: "letter", seconds: 14.53, place: "chat/letter",
    says: "Halina reads Polish. Her nine-year-old usually translates for her, and he says this letter is about a school trip. It isn't. His teacher is worried about him.",
    state: () => halinaAt(0), click: "Tak, proszę odpisać",
  },
  {
    chapter: "letter", seconds: 9.16, place: "chat/letter",
    says: "So it replies in English, and asks the school for an interpreter. This time, he doesn't have to translate.",
    state: () => halinaAt(1),
  },
  {
    chapter: "admin", seconds: 12.23, place: "admin/changes",
    says: "And who looks after all this? For this town, it's Priya. Any change to how it behaves waits for a named person to approve it.",
    state: () => startAs("admin"), click: `Approve and publish: ${FIRST_CHANGE.title}`,
  },
  {
    chapter: "admin", seconds: 7.99, place: "admin/changes",
    says: "Then it's published, for everyone to see. And it can be undone.",
    state: approved, shows: "Go back to release 12",
  },
  {
    chapter: "end", seconds: 11.35, place: "map",
    says: "Helen has handed it longer jobs too, like getting her boiler fixed. Now it's your turn. Click anything.",
    state: () => residentAt([["corner", 2], ["true", 2], ["mum", 2]], true),
  },
];

export const STARTS = SCENES.map((_, i) => SCENES.slice(0, i).reduce((t, s) => t + s.seconds, 0));
export const LENGTH = STARTS.at(-1)! + SCENES.at(-1)!.seconds;

export const sceneAt = (t: number) => Math.max(0, STARTS.findLastIndex((start) => start <= t));
/** What is in the window before anyone chooses: the splash screen alone, once the card about Helen has gone. It stands there for a while, as someone new to the page has enough to read, and then plays on */
export const OPENING = 6.25;
export const OPENING_HOLD = 7;
export const chapterStart = (chapter: string) => STARTS[SCENES.findIndex((s) => s.chapter === chapter)];

const PHONE = PEOPLE.resident.phone;
/** What fills in that isn't a story's first message, and how many steps it takes */
const LENGTHS: Record<string, number> = { meet: STEPS, phone: PHONE.length, code: SIGN_IN_CODE.length, services: PICKS.length };
const firstMessage = (id: string) => STORIES.find((s) => s.id === id)?.beats[0].says ?? "";

/** How much of what a scene fills in is there yet, `t` seconds into it */
export function filled({ types }: Scene, t: number) {
  if (!types) return 0;
  const part = Math.min(1, Math.max(0, (t - types.from) / (types.to - types.from)));
  const all = LENGTHS[types.what] ?? firstMessage(types.what).length;
  // What someone copied in arrives all at once
  const copied = firstMessage(types.what).indexOf("\n\n");
  if (copied > 0) return part === 1 ? all : Math.min(copied, Math.floor((part / 0.8) * copied));
  return Math.floor(part * all);
}

/** What the window shows that isn't in the service's own state */
export function shownIn(scene: Scene, count: number): Shown & { code?: string; meet?: number } {
  const what = scene.types?.what;
  return {
    ...(scene.place.startsWith("chat/") && { writing: Math.min(5, scene.seconds * 0.4) }),
    ...(what === "meet" && { meet: count }),
    ...(what === "phone" && { phone: PHONE.slice(0, count) }),
    ...(what === "code" && { code: SIGN_IN_CODE.slice(0, count) }),
    ...(scene.place === "home" && what && !(what in LENGTHS) && { typed: firstMessage(what).slice(0, count) }),
    ...(scene.welcome && { welcome: { step: scene.welcome, household: ["I rent", "I have children", "I look after someone"], chosen: PICKS.slice(0, count) } }),
  };
}
