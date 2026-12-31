// The services a person can connect, and what their council and public records already hold about
// them. The local ones are made up, by the rules at the top of samples.ts. The national ones are
// real, and nobody has agreed to be here: say what each is, link to it, and never put words, stories
// or rules in its mouth.

export const KINDS = ["Council", "Community", "News and culture", "National"] as const;

export interface Action {
  id: string;
  name: string;
  /** What to choose from, or nothing when it asks for words */
  field: { label: string; options?: string[] };
  /** What the request says once it is sent */
  sent: string;
}

export interface Connection {
  id: string;
  name: string;
  by: string;
  kind: (typeof KINDS)[number];
  summary: string;
  /** What it learns about the person */
  sees: string[];
  actions: Action[];
  /** Where a real service lives */
  link?: string;
  /** One line for the home page. `{day}` is the bin day where they live */
  today?: string;
  /** Questions it can answer, the narrowest first. `{day}` as above */
  answers: { ask: RegExp; example: string; answer: string; action?: string }[];
}

export const CONNECTIONS: Connection[] = [
  {
    id: "bins",
    name: "Bins and recycling",
    by: "Samplebury Council",
    kind: "Council",
    summary: "Your collection days, missed bins and large items.",
    sees: ["Your address"],
    actions: [
      { id: "missed", name: "Report a missed bin", field: { label: "Which bin?", options: ["Rubbish", "Recycling", "Food waste", "Garden waste"] }, sent: "Missed bin reported" },
      { id: "large", name: "Book a large item collection", field: { label: "What needs collecting?" }, sent: "Collection asked for" },
    ],
    today: "Recycling goes out on {day}.",
    answers: [
      { ask: /\bbins?\b.*\b(miss|not|n't)|\bmissed\b.*\bbin/i, example: "My bin was missed", answer: "Collections on your street are on **{day}**. I can report a missed bin to the council for you.", action: "missed" },
      { ask: /\b(sofa|mattress|fridge|large item|bulky)\b/i, example: "How do I get rid of a sofa?", answer: "The council collects large items from outside your home. Tell me what it is and I'll ask for a date.", action: "large" },
      { ask: /\b(bins?|recycling|rubbish)\b/i, example: "When is bin day?", answer: "Your bins are collected on **{day}**. This week is recycling and food waste." },
    ],
  },
  {
    id: "streets",
    name: "Streets and lights",
    by: "Samplebury Council",
    kind: "Council",
    summary: "Report potholes, broken lights and dumped rubbish, and follow the repair.",
    sees: ["Where the problem is", "How to reach you"],
    actions: [{ id: "report", name: "Report a problem", field: { label: "What's wrong?", options: ["Pothole", "Broken street light", "Dumped rubbish", "Blocked drain"] }, sent: "Problem reported" }],
    answers: [{ ask: /\b(potholes?|street ?lights?|fly.?tipping|dumped|drain)\b/i, example: "There's a pothole on my street", answer: "I can report that to the council's streets team and tell you when it's fixed.", action: "report" }],
  },
  {
    id: "council-tax",
    name: "Council tax",
    by: "Samplebury Council",
    kind: "Council",
    summary: "See your account, and tell the council when something changes.",
    sees: ["Your name and address", "Your council tax account"],
    actions: [{ id: "change", name: "Tell them something changed", field: { label: "What changed?", options: ["I moved in", "I'm moving out", "Someone joined my household", "I live alone now"] }, sent: "Change sent" }],
    answers: [{ ask: /\bcouncil tax\b/i, example: "Is my council tax up to date?", answer: "Yes. Your account is up to date. If someone has moved in or out, I can tell the council for you.", action: "change" }],
  },
  {
    id: "planning",
    name: "Planning near you",
    by: "Samplebury Council",
    kind: "Council",
    summary: "Hear about plans near your home while there's still time to comment.",
    sees: ["Your street"],
    actions: [{ id: "comment", name: "Comment on a plan", field: { label: "What do you want to say about SB/0124?" }, sent: "Comment sent on SB/0124" }],
    today: "Comments on the Mill Lane flats close on 9 June.",
    answers: [{ ask: /\b(plans?|planning|building)\b.*\b(near|street|my area|around)\b/i, example: "What's being planned near me?", answer: "Two things:\n\n- **24 flats on Mill Lane** (SB/0124). Comments close on 9 June\n- **A shop becoming a café** on Station Road. Not decided yet" }],
  },
  {
    id: "library",
    name: "Library card",
    by: "Samplebury Library",
    kind: "Council",
    summary: "Your loans and holds, and what's on at the library.",
    sees: ["Your library card number", "What you have on loan"],
    actions: [{ id: "renew", name: "Renew my books", field: { label: "Which books?", options: ["Both of them", "The River at Night", "Bread for Beginners"] }, sent: "Renewal asked for" }],
    today: "Two books are due back on 30 May.",
    answers: [{ ask: /\b(library books?|loans?|due back|renew)\b/i, example: "When are my library books due?", answer: "You have two books, both due back on **30 May**: *The River at Night* and *Bread for Beginners*.", action: "renew" }],
  },
  {
    id: "surgery",
    name: "Riverside Surgery",
    by: "Riverside Surgery",
    kind: "Community",
    summary: "Ask for appointments and repeat prescriptions.",
    sees: ["Your name and date of birth", "Your appointments. Never your medical notes"],
    actions: [{ id: "appointment", name: "Ask for an appointment", field: { label: "When suits you?", options: ["Any time", "Mornings", "Afternoons", "By phone"] }, sent: "Appointment asked for" }],
    answers: [{ ask: /\b(gp|surgery|appointment)\b/i, example: "Can I get a surgery appointment?", answer: "I can ask Riverside Surgery for one. They'll reply with a time. If you need help now, phone them instead.", action: "appointment" }],
  },
  {
    id: "whats-on",
    name: "What's on",
    by: "Samplebury Community Centre",
    kind: "Community",
    summary: "Classes, clubs and events within a walk of home.",
    sees: ["Your street"],
    actions: [{ id: "place", name: "Save me a place", field: { label: "At which event?", options: ["Repair café, Saturday", "Lunch club, Wednesday", "Beginners' choir, Thursday"] }, sent: "Place asked for" }],
    today: "The repair café is on Saturday.",
    answers: [{ ask: /\b(what'?s on|events?|weekend|clubs?|classes)\b/i, example: "What's on this week?", answer: "Three things near you:\n\n- **Lunch club**, Wednesday, community centre\n- **Beginners' choir**, Thursday, St Anne's hall\n- **Repair café**, Saturday, library", action: "place" }],
  },
  {
    id: "neighbours",
    name: "Neighbour groups",
    by: "Run by residents",
    kind: "Community",
    summary: "Find people near you who are already working on something.",
    sees: ["Your first name", "Your street"],
    actions: [{ id: "join", name: "Ask to join a group", field: { label: "Which group?", options: ["Mill Lane Neighbours", "Friends of Riverside Park", "Parents of Samplebury"] }, sent: "Asked to join" }],
    answers: [{ ask: /\b(neighbours?|local groups?|meet people)\b/i, example: "Are there local groups I can join?", answer: "Three are open to you: **Mill Lane Neighbours**, **Friends of Riverside Park** and **Parents of Samplebury**. I can ask to join for you.", action: "join" }],
  },
  {
    id: "volunteering",
    name: "Volunteering",
    by: "Samplebury Food Bank and 11 others",
    kind: "Community",
    summary: "Give an hour or two where it's needed.",
    sees: ["Your name", "When you're free"],
    actions: [{ id: "offer", name: "Offer some time", field: { label: "Doing what?", options: ["Sorting food", "Driving", "Visiting someone", "Gardening"] }, sent: "Offer sent" }],
    answers: [{ ask: /\bvolunteer/i, example: "Where can I volunteer?", answer: "The food bank needs people to sort food on Fridays, and drivers any day. I can offer your time.", action: "offer" }],
  },
  {
    id: "buses",
    name: "Samplebury Buses",
    by: "Samplebury Buses",
    kind: "Community",
    summary: "Times and changes for the stops near you.",
    sees: ["Your nearest stop"],
    actions: [{ id: "alerts", name: "Text me about delays", field: { label: "On which route?", options: ["4, town centre", "9, hospital", "Night bus"] }, sent: "Delay alerts turned on" }],
    today: "Buses are running as normal.",
    answers: [{ ask: /\bnext bus|bus times?|buses\b/i, example: "Are the buses running?", answer: "Yes, as normal. The **4** and the **9** both stop near you, about every 15 minutes in the day.", action: "alerts" }],
  },
  {
    id: "bbc-news",
    name: "BBC News",
    by: "BBC",
    kind: "News and culture",
    summary: "Headlines, with every story opening on the BBC.",
    sees: ["Nothing about you"],
    actions: [],
    link: "https://www.bbc.co.uk/news",
    answers: [{ ask: /\bbbc\b.*\b(news|headlines|stories)\b|\b(national|world|uk) (news|headlines)\b/i, example: "What's on BBC News?", answer: "The latest stories are on [BBC News](https://www.bbc.co.uk/news), and each one opens there in full." }],
  },
  {
    id: "bbc-programmes",
    name: "BBC iPlayer and Sounds",
    by: "BBC",
    kind: "News and culture",
    summary: "Find programmes, and open them on the BBC to watch or listen.",
    sees: ["Nothing about you"],
    actions: [],
    link: "https://www.bbc.co.uk/iplayer",
    answers: [{ ask: /\b(iplayer|bbc sounds|podcasts?|what to watch|on (tv|telly))\b/i, example: "Find me something on iPlayer", answer: "Programmes open on the BBC: [iPlayer](https://www.bbc.co.uk/iplayer) to watch, and [Sounds](https://www.bbc.co.uk/sounds) to listen." }],
  },
  {
    id: "post",
    name: "The Samplebury Post",
    by: "The Samplebury Post",
    kind: "News and culture",
    summary: "Local reporting, with a link back to every story.",
    sees: ["Nothing about you"],
    actions: [],
    today: "The bridge is still shut to cars.",
    answers: [],
  },
  {
    id: "govuk",
    name: "GOV.UK",
    by: "Government Digital Service",
    kind: "National",
    summary: "Guidance on benefits, tax, driving and more, linked to the page it came from.",
    sees: ["Nothing about you"],
    actions: [],
    link: "https://www.gov.uk/",
    answers: [{ ask: /\b(passport|driving licen[cs]e|universal credit|state pension|benefits?)\b/i, example: "How do I renew my passport?", answer: "That's handled nationally. The official page is on [GOV.UK](https://www.gov.uk/), so use that and not a site that charges for it." }],
  },
  {
    id: "legislation",
    name: "legislation.gov.uk",
    by: "The National Archives",
    kind: "National",
    summary: "The text of UK law, linked to the section it came from.",
    sees: ["Nothing about you"],
    actions: [],
    link: "https://www.legislation.gov.uk/",
    answers: [],
  },
];

const BIN_DAYS: Record<string, string> = { "Mill Lane, Samplebury": "Thursday", "Town centre, Samplebury": "Tuesday", "Station Road, Samplebury": "Friday" };

/** Fills in what depends on where a person lives */
export const forPlace = (text: string, area: string) => text.replaceAll("{day}", BIN_DAYS[area] ?? "Thursday");

export const HOUSEHOLD = ["I rent", "I own my home", "I have children", "I have a car", "I look after someone"];

export interface Found {
  /** What it knows, as the service will remember it */
  text: string;
  from: string;
  isPublic: boolean;
  /** The connection that would use it */
  connection?: string;
}

/** What is already held about an address and the people there */
export function lookUp(area: string, household: string[], records: boolean): Found[] {
  const street = area.split(",")[0];
  const found: (Found | false)[] = [
    records && { text: `On the council tax account for ${street}`, from: "Council tax", isPublic: false, connection: "council-tax" },
    records && { text: "Has a library card", from: "Samplebury Library", isPublic: false, connection: "library" },
    records && household.includes("I have children") && { text: "In the catchment for Riverside Primary", from: "School admissions", isPublic: false },
    records && household.includes("I have a car") && { text: "Has a resident's parking permit", from: "Parking", isPublic: false },
    { text: forPlace("Bins are collected on {day}", area), from: "Collection calendar", isPublic: true, connection: "bins" },
    { text: "Lives in Riverside ward", from: "Ward map", isPublic: true },
    street === "Mill Lane" && { text: "24 flats are planned on the street", from: "Planning register", isPublic: true, connection: "planning" },
    street === "Station Road" && { text: "A shop on the street may become a café", from: "Planning register", isPublic: true, connection: "planning" },
    { text: "The 4 and 9 buses stop nearby", from: "Samplebury Buses", isPublic: true, connection: "buses" },
  ];
  return found.filter((f) => f !== false);
}
