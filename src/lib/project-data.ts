import { ICONS } from "@/lib/town-data";

// The private projects the demo starts with, and what a new one can start from. The rules at the top
// of samples.ts hold here too: Samplebury only, and never a real time limit, fee or rule of law.

export type TaskState = "needs" | "doing" | "waiting" | "done";

export interface ProjectTask {
  id: string;
  title: string;
  state: TaskState;
  detail: string;
  /** What it needs from the person, and what each answer leads to */
  ask?: {
    question: string;
    options: { label: string; state: TaskState; detail: string; file?: { id: string; add: string } }[];
  };
}

export interface Version {
  by: string;
  when: string;
  text: string[];
}

export interface ProjectFile {
  id: string;
  name: string;
  /** Oldest first */
  versions: Version[];
  /** Paragraphs added later, which other versions keep */
  added?: string[];
  /** What comes back when the person sends comments */
  reworked?: string[];
  /** Two other ways to write it */
  ways?: { name: string; text: string[] }[];
}

export interface Schedule {
  id: string;
  what: string;
  when: string;
  on: boolean;
  runs: string[];
}

/** What a project is about, as a line drawing 24 wide */
export const PROJECT_ICONS = {
  ...ICONS,
  folder: "M3 6.5h6l2 2.5h10v10H3z",
  spanner: "M14.5 6.5a4.5 4.5 0 0 1 5.8-1.3l-3 3 .5 2 2 .5 3-3a4.5 4.5 0 0 1-6.3 5.3L8.5 21a2.1 2.1 0 0 1-3-3l8-8a4.5 4.5 0 0 1 1-3.5z",
  calendar: "M4 6h16v14H4zM4 10.5h16M8 3.5V7M16 3.5V7M8 14.5h3",
  letter: "M3 6h18v12.5H3zM3.5 6.5l8.5 7 8.5-7",
  heart: "M12 20C6 15.5 3.5 12.5 3.5 9.2A4.3 4.3 0 0 1 12 7.5a4.3 4.3 0 0 1 8.5 1.700C20.5 12.5 18 15.5 12 20z",
  bubble: "M4 5h16v11.5h-8L7.5 20v-3.5H4z",
};
export type ProjectIcon = keyof typeof PROJECT_ICONS;

export interface Project {
  icon: ProjectIcon;
  id: string;
  name: string;
  purpose: string;
  pinned: boolean;
  muted: boolean;
  /** Ask before doing anything outside the project, or get on with it */
  asksFirst: boolean;
  people: { name: string; role: string }[];
  memory: string[];
  skills: string[];
  connections: string[];
  tasks: ProjectTask[];
  files: ProjectFile[];
  schedules: Schedule[];
  suggestions: string[];
  /** The public project it was copied from */
  from?: string;
  /** Offered as a public project, and waiting for an administrator */
  offered?: boolean;
}

export const FREQUENCIES = ["Every day", "Every weekday", "Every Monday", "Once a month"];
export const PROJECT_ROLES = ["Can help", "Can only look"];
export const CONTACTS = ["Mark Marsh", "Ruth Ellis", "Tomasz Nowak", "Farah Aziz"];
export const SKILLS = [
  { name: "Write letters", detail: "Drafts letters and comments in your words" },
  { name: "Explain documents", detail: "Turns a letter or notice into plain English" },
  { name: "Keep a timeline", detail: "Notes what happened and when" },
  { name: "Watch for news", detail: "Looks for anything new in local sources" },
];
export const PROJECT_TOOLS = [
  { name: "Text messages", detail: "Tells you when something needs you" },
  { name: "Email", detail: "Drafts replies. It sends one only when you say so" },
  { name: "Calendar", detail: "Adds dates from letters and notices" },
];

export const SERVICE = "Public AI UK";

const COMMENT = [
  "I live on Mill Lane and I am writing about plan SB/0124.",
  "The plan has 24 flats and 10 parking spaces. The street is already full most evenings.",
  "Please ask for a parking survey before you decide.",
];

export const RESIDENT_PROJECTS: Project[] = [
  {
    id: "mill-lane",
    icon: "flats",
    name: "Mill Lane flats",
    purpose: "Get my comment on the Mill Lane plan in on time, and follow what happens.",
    pinned: true,
    muted: false,
    asksFirst: true,
    people: [{ name: "Ruth Ellis", role: "Can help" }],
    memory: ["The plan's number is SB/0124", "Comments close on 9 June", "Ruth lives opposite the site"],
    skills: ["Write letters", "Explain documents", "Watch for news"],
    connections: ["Text messages", "Planning near you"],
    tasks: [
      {
        id: "t1",
        title: "Finish the comment",
        state: "needs",
        detail: "The draft is ready, apart from one choice.",
        ask: {
          question: "Should the comment mention daylight as well as parking?",
          options: [
            { label: "Yes, add daylight", state: "done", detail: "Added a paragraph about daylight. The new version is in Files.", file: { id: "comment", add: "The building would be taller than its neighbours, and I am worried about daylight in the homes opposite." } },
            { label: "No, keep to parking", state: "done", detail: "Kept to parking. The comment is ready to send." },
          ],
        },
      },
      { id: "t2", title: "Read the drawings", state: "doing", detail: "Four of seven read. Checking the height of the north side." },
      { id: "t3", title: "Hear back about the parking survey", state: "waiting", detail: "Asked the council on 20 May. No reply yet." },
      { id: "t4", title: "Explain the notice", state: "done", detail: "The notice in plain English is in Files." },
    ],
    files: [
      {
        id: "comment",
        name: "Comment on the plan",
        versions: [
          { by: SERVICE, when: "19 May", text: ["I am writing about plan SB/0124.", "The plan has 24 flats and 10 parking spaces.", COMMENT[2]] },
          { by: "Helen Marsh", when: "21 May", text: COMMENT },
        ],
        reworked: [
          "I live on Mill Lane, and I am writing to object to plan SB/0124.",
          "The plan has 24 flats but only 10 parking spaces. On most evenings the street is already full when people get home from work.",
          "Please ask for a parking survey, done in the evening, before you decide.",
        ],
        ways: [
          { name: "Shorter", text: ["I live on Mill Lane and object to plan SB/0124.", "It has 24 flats and 10 parking spaces, on a street that is full most evenings. Please ask for a parking survey first."] },
          { name: "More detail", text: [COMMENT[0], "The plan has 24 flats and 10 parking spaces. The street is already full most evenings, so visitors and carers park on the corner by the school.", "That corner is where children cross. More cars there worries me most.", "Please ask for a parking survey in the evening, and another at school pick-up time, before you decide."] },
        ],
      },
      {
        id: "notice",
        name: "The notice in plain English",
        versions: [{ by: SERVICE, when: "18 May", text: ["Someone wants to build 24 flats on Mill Lane, in one block.", "There would be 10 parking spaces and a bike store.", "You can comment until 9 June. The council says it will decide by 21 July."] }],
      },
    ],
    schedules: [
      { id: "s1", what: "Check for new papers on SB/0124", when: "Every weekday", on: true, runs: ["Today, 09:00: nothing new", "Yesterday, 09:00: one new drawing"] },
      { id: "s2", what: "Remind me about the closing date", when: "Every Monday", on: true, runs: ["Monday, 09:00: reminder sent"] },
    ],
    suggestions: ["Ask for a place to speak at the meeting", "Tell neighbours about the closing date"],
  },
  {
    id: "boiler",
    icon: "spanner",
    name: "Getting the boiler fixed",
    purpose: "Get the landlord to repair the boiler, and keep a record of everything said.",
    pinned: false,
    muted: false,
    asksFirst: true,
    people: [],
    memory: ["The boiler stopped on 12 May", "The landlord prefers email"],
    skills: ["Write letters", "Keep a timeline"],
    connections: ["Text messages", "Email"],
    tasks: [
      {
        id: "t1",
        title: "Send a second letter",
        state: "needs",
        detail: "It has been a week since the first one.",
        ask: {
          question: "The second letter is ready. Send it?",
          options: [
            { label: "Send it", state: "waiting", detail: "Sent just now. Waiting for a reply." },
            { label: "Not yet", state: "doing", detail: "Held back. It's in Files when you want it." },
          ],
        },
      },
      { id: "t2", title: "Book an advice appointment", state: "waiting", detail: "Samplebury Advice Centre will call back." },
      { id: "t3", title: "Write the first letter", state: "done", detail: "Sent on 17 May." },
    ],
    files: [
      {
        id: "letter",
        name: "Second letter to the landlord",
        versions: [{ by: SERVICE, when: "Today", text: ["I wrote to you on 17 May about the boiler, which stopped working on 12 May.", "We still have no heating or hot water. Please tell me the date it will be repaired.", "I have kept photos and a note of every call."] }],
        reworked: ["I wrote to you on 17 May. The boiler stopped working on 12 May and has not been repaired.", "We have had no heating or hot water since. Please reply with the date of the repair.", "I have photos and a note of every call, and can send you copies."],
        ways: [
          { name: "Friendlier", text: ["I hope you're well. I'm writing again about the boiler, which stopped on 12 May.", "We're still without heating and hot water. Could you let me know when someone can come?"] },
          { name: "Firmer", text: ["The boiler has been broken since 12 May. I wrote to you on 17 May and have had no reply.", "Please give me a repair date in writing. I am also getting advice."] },
        ],
      },
      {
        id: "timeline",
        name: "What happened, and when",
        versions: [{ by: SERVICE, when: "Today", text: ["12 May: the boiler stopped.", "13 May: phoned the landlord and left a message.", "17 May: sent the first letter, with photos."] }],
      },
    ],
    schedules: [{ id: "s1", what: "Ask me if anything has changed", when: "Every weekday", on: true, runs: ["Today, 18:00: you said no reply yet"] }],
    suggestions: ["List what to ask at the advice appointment"],
  },
];

export const ADMIN_PROJECTS: Project[] = [
  {
    id: "open-day",
    icon: "calendar",
    name: "Town hall open day",
    purpose: "Plan the open day and answer questions about it.",
    pinned: false,
    muted: false,
    asksFirst: false,
    people: [{ name: "Tomasz Nowak", role: "Can help" }],
    memory: ["The open day is on 28 June"],
    skills: ["Write letters", "Keep a timeline"],
    connections: ["Calendar"],
    tasks: [
      { id: "t1", title: "Draft the invitation", state: "doing", detail: "First version due today." },
      { id: "t2", title: "Ask the fire station to bring an engine", state: "waiting", detail: "Asked on 22 May." },
    ],
    files: [],
    schedules: [],
    suggestions: ["Make a list of rooms and who is in them"],
  },
];

export const EMPTY_PROJECT: Omit<Project, "id" | "name" | "purpose"> = {
  icon: "folder",
  pinned: false,
  muted: false,
  asksFirst: true,
  people: [],
  memory: [],
  skills: ["Write letters", "Explain documents"],
  connections: ["Text messages"],
  tasks: [],
  files: [],
  schedules: [],
  suggestions: [],
};

/** What a new project can start from */
export const TEMPLATES: { icon: ProjectIcon; name: string; purpose: string; tasks: string[]; skills: string[] }[] = [
  { icon: "letter", name: "Answer a letter", purpose: "Understand a letter and send a good reply.", tasks: ["Explain the letter", "Draft a reply", "Note any dates in it"], skills: ["Write letters", "Explain documents"] },
  { icon: "flats", name: "Follow a plan near me", purpose: "Follow a planning notice and have my say.", tasks: ["Explain the notice", "Draft my comment", "Watch for new papers"], skills: ["Write letters", "Explain documents", "Watch for news"] },
  { icon: "spanner", name: "Get something repaired", purpose: "Get a repair done, and keep a record.", tasks: ["Write down what's wrong", "Draft a letter", "Keep a timeline"], skills: ["Write letters", "Keep a timeline"] },
  { icon: "heart", name: "Care for someone", purpose: "Keep appointments, forms and contacts in one place.", tasks: ["List who to call", "Note the next appointments"], skills: ["Explain documents", "Keep a timeline"] },
  { icon: "people", name: "Start a group", purpose: "Get neighbours together to do something.", tasks: ["Write an invitation", "Find a place to meet"], skills: ["Write letters"] },
];

export interface InboxItem {
  id: string;
  title: string;
  text: string;
  when: string;
  place: string;
  /** The private project it is about */
  project?: string;
  unread: boolean;
}

export const RESIDENT_INBOX: InboxItem[] = [
  { id: "i1", title: "Mill Lane flats", text: "Should the comment mention daylight as well as parking?", when: "10:42", place: "project/mill-lane", project: "mill-lane", unread: true },
  { id: "i2", title: "Getting the boiler fixed", text: "The second letter is ready. Send it?", when: "09:30", place: "project/boiler", project: "boiler", unread: true },
  { id: "i3", title: "Riverside Park", text: "Where should the three new benches go?", when: "Yesterday", place: "public/riverside-park", unread: true },
  { id: "i4", title: "Library Future", text: "Added a paper survey, after people said the online one shut them out.", when: "Monday", place: "public/library", unread: false },
  { id: "i5", title: "Mill Lane flats", text: "There is one new drawing for the plan.", when: "Monday", place: "project/mill-lane/schedule", project: "mill-lane", unread: false },
];

export const ADMIN_INBOX: InboxItem[] = [
  { id: "a1", title: "Changes", text: "A change to the welcome is waiting for you.", when: "09:12", place: "admin/changes", unread: true },
];
