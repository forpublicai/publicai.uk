import type { Part, Spot, StoryMap } from "@/lib/town-data";
import type { ProjectIcon } from "@/lib/project-data";

// What the demo starts with. Everything here is made up, and the About page says so.
// Keep to the rules at the top of samples.ts: Samplebury only, no real people or public bodies.
// The phone numbers are from the ranges Ofcom keeps free for use in drama, so they ring nobody, and the
// email addresses end in .example, which nobody can own.

export const ROLES = ["newcomer", "resident", "neighbour", "admin"] as const;
export type Role = (typeof ROLES)[number];

export interface Person {
  name: string;
  phone: string;
  email: string;
  area: string;
  language: string;
  about: string;
  /** A small picture, made by a computer as the person is */
  photo?: string;
  /** Who they have told the service about, and what it may do for them */
  family: { name: string; who: string; note: string }[];
}

const HELEN: Person = {
  name: "Helen Marsh",
  phone: "7700 900123",
  email: "helen@samplebury.example",
  area: "Mill Lane, Samplebury",
  language: "English",
  about: "I work until six. Keep answers short. If it can wait until Elsie's in bed, let it wait.",
  photo: "/people/helen.webp",
  family: [
    { name: "Elsie", who: "Your daughter, seven", note: "Asks better questions than you do. Your words." },
    { name: "Jean", who: "Your mum", note: "She has said you can speak for her." },
    { name: "Mark", who: "Your brother", note: "Gets a copy of anything about Jean." },
  ],
};

/** The same person before joining and after, a neighbour, and whoever looks after the service */
export const PEOPLE: Record<Role, Person> = {
  newcomer: { ...HELEN, about: "", photo: undefined, family: [] },
  resident: HELEN,
  neighbour: {
    name: "Halina Wójcik",
    phone: "7700 900174",
    email: "halina@samplebury.example",
    area: "Station Road, Samplebury",
    language: "Polski",
    about: "Proszę pisać po polsku. Pracuję w nocy, więc rano śpię.",
    photo: "/people/halina.webp",
    family: [
      { name: "Antek", who: "Your son, nine", note: "Letters about him come to you, in Polish. He doesn't have to read them." },
      { name: "Tomasz", who: "Your cousin", note: "Can help with the café. Nothing else is shared." },
    ],
  },
  admin: {
    name: "Priya Shah",
    phone: "7700 900456",
    email: "priya@samplebury.example",
    area: "Town centre, Samplebury",
    language: "English",
    about: "I look after the service for the town. Tell me what went wrong before you tell me what went well.",
    photo: "/people/priya.webp",
    family: [{ name: "Dad", who: "Lives on the High Street", note: "You have lunch there on Sundays. Keep it free." }],
  },
};

export const SIGN_IN_CODE = "482913";
export const AREAS = ["Mill Lane, Samplebury", "Town centre, Samplebury", "Station Road, Samplebury"];
export const LANGUAGES = ["English", "Cymraeg", "Polski", "ਪੰਜਾਬੀ", "اردو"];

export const MEMORIES = [
  "Rents a flat on Mill Lane",
  "Works on the front desk at the vet's until six",
  "Looks after her mum, Jean",
  "Jean has said Helen can speak for her",
  "Walks her daughter to Riverside Primary",
  "Prefers short answers",
  "Follows the plan for flats on Mill Lane",
  "Is learning to bake bread. It isn't going well",
  "Used to sing, and might again",
];

export interface Task {
  title: string;
  state: "doing" | "waiting" | "done";
  detail: string;
}

export interface PublicProject {
  id: string;
  icon: ProjectIcon;
  name: string;
  mission: string;
  runBy: string;
  followers: number;
  tasks: Task[];
  /** Where it is, if that helps to see what it's about */
  map?: StoryMap;
  /** Left out when it isn't asking anything */
  question?: { ask: string; why: string; closes: string; part?: Part; options: { label: string; support: number; spot?: Spot }[] };
  /** Who settles it when people disagree */
  rule: string;
  changed: { when: string; what: string }[];
}

export const PUBLIC_PROJECTS: PublicProject[] = [
  {
    id: "riverside-park",
    icon: "tree",
    name: "Riverside Park",
    mission: "Keep the park by the river safe, clean and well used.",
    runBy: "Samplebury Council, parks team",
    followers: 412,
    tasks: [
      { title: "Check the path after the flood", state: "doing", detail: "Two of five stretches checked. Photos came from 14 residents." },
      { title: "Choose where three new benches go", state: "waiting", detail: "Waiting for people to say which place they'd use." },
      { title: "Get the playground gate fixed", state: "done", detail: "Reported on 2 May, repaired on 9 May." },
    ],
    question: {
      ask: "Where should the three new benches go?",
      why: "The parks team can place them in one spot this year. I've found three that work.",
      closes: "14 June",
      part: [290, 100, 260, 136],
      options: [
        { label: "By the playground", support: 64, spot: [338, 196] },
        { label: "Along the river path", support: 81, spot: [410, 153] },
        { label: "Near the bus stop", support: 37, spot: [508, 206] },
      ],
    },
    rule: "The most supported place wins. The parks team can say no, and has to say why here.",
    changed: [
      { when: "20 May", what: "Moved litter picks to Saturday, after 58 people asked." },
      { when: "9 May", what: "Asked for the gate repair first, ahead of new signs." },
    ],
  },
  {
    id: "library",
    icon: "book",
    name: "Library Future",
    mission: "Find out what residents want from the library, and put it in front of councillors.",
    runBy: "Samplebury Council, libraries team",
    followers: 958,
    tasks: [
      { title: "Sum up what residents have said", state: "doing", detail: "1,120 comments read. A draft goes to residents before councillors see it." },
      { title: "Pick an evening for the late-opening trial", state: "waiting", detail: "Staff can cover one evening a week." },
      { title: "Visit the school and the care home", state: "done", detail: "Notes from both visits are in the summary." },
    ],
    question: {
      ask: "Which evening should the library stay open late?",
      why: "Staff can cover one evening a week for the trial.",
      closes: "6 June",
      options: [
        { label: "Tuesday", support: 120 },
        { label: "Wednesday", support: 96 },
        { label: "Thursday", support: 143 },
      ],
    },
    rule: "The most supported evening is tried for three months. Councillors decide what happens next.",
    changed: [
      { when: "18 May", what: "Added a paper survey, after people said the online one shut them out." },
      { when: "11 May", what: "Took savings figures out of the summary until both reports agree." },
    ],
  },
  {
    id: "night-bus",
    icon: "bus",
    name: "Night Bus Watch",
    mission: "Track whether the night bus turns up, and tell the operator when it doesn't.",
    runBy: "Samplebury Bus Users",
    followers: 233,
    tasks: [
      { title: "Log late and missing buses", state: "doing", detail: "9 reports this week, all on the 2am run." },
      { title: "Ask the operator about the 2am run", state: "waiting", detail: "Sent on Monday. No reply yet." },
      { title: "Put the timetable at every stop", state: "done", detail: "All 11 stops have one." },
    ],
    question: {
      ask: "What should I press the operator on first?",
      why: "They've offered one meeting this month, so I'd like to lead with one thing.",
      closes: "3 June",
      options: [
        { label: "The missing 2am bus", support: 71 },
        { label: "A stop at the hospital door", support: 88 },
        { label: "Live times on the signs", support: 40 },
      ],
    },
    rule: "I lead with the most supported point and raise the rest in writing.",
    changed: [{ when: "15 May", what: "Started counting buses that leave early, after three people missed one." }],
  },
  {
    id: "service",
    icon: "bubble",
    name: "Public AI UK",
    mission: "Make Public AI UK better, from what people say about it.",
    runBy: "the Public AI UK team",
    followers: 301,
    tasks: [
      { title: "Shorten answers about letters", state: "doing", detail: "Testing on 40 made-up letters before anyone sees it." },
      { title: "Choose what to improve next", state: "waiting", detail: "Three ideas came up most often in feedback." },
      { title: "Say plainly when nothing is found", state: "done", detail: "Went out in release 11." },
    ],
    question: {
      ask: "What should I work on next?",
      why: "These three came up most often in feedback this month.",
      closes: "10 June",
      options: [
        { label: "Read answers aloud", support: 102 },
        { label: "Bigger text on phones", support: 97 },
        { label: "Answers in Welsh", support: 89 },
      ],
    },
    rule: "I prepare the most supported change. An administrator has to approve it before it goes out.",
    changed: [{ when: "12 May", what: "Stopped guessing when two reports disagree." }],
  },
];

/** What an administrator can change. Nothing here takes effect until a change is approved. */
export interface Settings {
  name: string;
  welcome: string;
  accent: string;
  model: string;
  access: string;
  guides: { id: string; name: string; on: boolean; instructions: string }[];
  sources: { name: string; kind: string; on: boolean }[];
}

export const ACCENTS = [
  { name: "Red", value: "#c8321c" },
  { name: "Green", value: "#1f6b4a" },
  { name: "Blue", value: "#1d4f8c" },
  { name: "Black", value: "#1c1917" },
];

export const MODELS = [
  { name: "Balanced", detail: "Good answers at a steady speed. Runs in the UK." },
  { name: "Careful", detail: "Slower. Checks each claim against its source twice. Runs in the UK." },
  { name: "Quick", detail: "Short answers for simple questions. Runs in the UK." },
];

export const ACCESS = ["Anyone with a phone number", "People in Samplebury", "People we invite"];

export const SETTINGS: Settings = {
  name: "Public AI UK",
  welcome: "What do you need help with?",
  accent: "#c8321c",
  model: "Balanced",
  access: "People in Samplebury",
  guides: [
    { id: "bbc", name: "News", on: true, instructions: "Name every report you use. When reports disagree, say so. If you find nothing, say that and stop." },
    { id: "justice", name: "Letters and rights", on: true, instructions: "Explain letters in plain English. Never predict who will win. Send people to an adviser when a home, a job or a child is at stake." },
    { id: "planning", name: "Planning", on: true, instructions: "Say what a notice means for the street. Help people write comments in their own words. Give the closing date." },
  ],
  sources: [
    { name: "Samplebury Council", kind: "Notices, guides and meeting papers", on: true },
    { name: "The Samplebury Post", kind: "Local news", on: true },
    { name: "Samplebury Radio", kind: "Local news", on: true },
    { name: "Samplebury Advice Centre", kind: "Advice guides", on: true },
    { name: "Samplebury Bus Users", kind: "Travel reports", on: false },
  ],
};

export interface Change {
  id: number;
  title: string;
  by: string;
  when: string;
  lines: string[];
  /** The settings it would put in place. Without them, the change is still being prepared. */
  settings?: Settings;
  /** The settings it was made from. Approving it alters only what differs from these. */
  base?: Settings;
}

export const FIRST_CHANGE: Change = {
  id: 1,
  title: "Say what the service is good at in the welcome",
  by: "Public AI UK, a public project",
  when: "Today, 09:12",
  lines: ["Welcome: “What do you need help with?” becomes “Ask about letters, local news or planning.”"],
  settings: { ...SETTINGS, welcome: "Ask about letters, local news or planning." },
  base: SETTINGS,
};

export interface Release {
  number: number;
  title: string;
  by: string;
  when: string;
  settings: Settings;
}

export const RELEASES: Release[] = [
  { number: 12, title: "Turn on Samplebury Radio as a source", by: "Priya Shah", when: "24 May", settings: SETTINGS },
  {
    number: 11,
    title: "Say plainly when nothing is found",
    by: "Priya Shah",
    when: "17 May",
    settings: { ...SETTINGS, sources: SETTINGS.sources.map((s) => (s.name === "Samplebury Radio" ? { ...s, on: false } : s)) },
  },
];

export const TEAM = [
  { name: "Priya Shah", phone: "+44 7700 900456", role: "Administrator" },
  { name: "Owen Reed", phone: "+44 7700 900457", role: "Editor" },
  { name: "Leila Haddad", phone: "+44 7700 900458", role: "Reviewer" },
];
export const TEAM_ROLES = ["Administrator", "Editor", "Reviewer"];

/** The past seven days */
export const USE = {
  people: "1,284",
  answers: "6,930",
  nothingFound: "4%",
  helpful: "88%",
  days: [
    { day: "Mon", answers: 1010 },
    { day: "Tue", answers: 1145 },
    { day: "Wed", answers: 1230 },
    { day: "Thu", answers: 1085 },
    { day: "Fri", answers: 990 },
    { day: "Sat", answers: 720 },
    { day: "Sun", answers: 750 },
  ],
};

/** What a person has used this month */
export const USED = [
  { what: "Answers", used: 46, of: 300 },
  { what: "Work done in projects", used: 12, of: 60 },
];
