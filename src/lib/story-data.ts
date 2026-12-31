import type { SampleSource } from "@/lib/samples";
import type { Person, PublicProject } from "@/lib/service-data";

// Short stories the demo can be opened in, each told by the person it happens to. All made up, by
// the rules at the top of samples.ts: Samplebury only, and never a real rule, time limit or fee.
// What each one is meant to show sits in `why`, which is only ever shown outside the window.

export interface Step {
  who: string;
  what: string;
  isDone?: boolean;
}

export interface Beat {
  when: string;
  /** What the person says to begin with. Later beats start with the button pressed in the one before */
  says?: string;
  /** Something they sent with it */
  attached?: string;
  answer: string;
  sources?: SampleSource[];
  /** Who it will contact, or what came back */
  steps?: Step[];
  /** The one thing to press, which leads to the next beat */
  next?: string;
  /** The language it is all in, and the same in English */
  lang?: string;
  english?: { says?: string; answer: string; next?: string };
  /** Shows the story's public project in the list from here on */
  opensProject?: boolean;
}

export interface Story {
  id: string;
  /** Its button, above the window */
  label: string;
  title: string;
  person: Person;
  connected: string[];
  memories: string[];
  project?: PublicProject;
  beats: Beat[];
  why: string;
}

const person = (name: string, number: string, area: string, language = "English"): Person => ({
  name,
  phone: `7700 900${number}`,
  email: `${name.split(" ")[0].toLowerCase()}@samplebury.example`,
  area: `${area}, Samplebury`,
  language,
  about: "",
});

export const STORIES: Story[] = [
  {
    id: "mum",
    label: "Mum's coming home",
    title: "Mum's coming home",
    person: person("Helen Marsh", "141", "Town centre"),
    connected: ["surgery", "neighbours", "whats-on"],
    memories: ["Looks after her mum, Jean", "Jean has said Helen can speak for her", "Works until six"],
    beats: [
      {
        when: "Thursday, 21:40",
        says: "The hospital's sending Mum home tomorrow after her fall. She lives on her own, I'm at work till six and I don't know where to start",
        answer: "That's a lot to be told on a Thursday night. Four people need to know before she's through the door, and I've written to each of them. **Nothing goes until you say so.**",
        steps: [
          { who: "Home care, Samplebury Council", what: "Can someone help her to bed tomorrow, and fit a rail by the stairs?" },
          { who: "Riverside Surgery", what: "She's home on Friday. Can a nurse go through her new tablets with her?" },
          { who: "Lunch club", what: "Could she have a hot meal at the door, Friday to Sunday?" },
          { who: "Mark, your brother", what: "Can you be there from two, until I finish work?" },
        ],
        next: "Send all four",
      },
      {
        when: "Friday, 11:15",
        answer: "All four have replied, and there's one gap. Home care can't start until **Saturday morning**, so nobody is there to help her up to bed tonight.\n\nRuth, two doors down from her, has offered to help neighbours in the evenings. Shall I ask her?",
        steps: [
          { who: "Mark, your brother", what: "“Leaving now. I'll be there by one.”", isDone: true },
          { who: "Riverside Surgery", what: "A nurse will ring her at three", isDone: true },
          { who: "Lunch club", what: "Soup tonight, then Saturday and Sunday", isDone: true },
          { who: "Home care, Samplebury Council", what: "Saturday at nine, with the rail" },
        ],
        next: "Yes, ask Ruth",
      },
      {
        when: "Friday, 17:55",
        answer: "Your mum's home. Mark let her in at ten past two, the nurse has been through the tablets, and the soup's on the side. Ruth will pop in at nine.\n\n**There's nothing left for you to chase tonight.** Go and see her.",
      },
    ],
    why: "Any assistant can tell Helen who to ring. This one is something the council, the surgery and the neighbours have all joined.",
  },
  {
    id: "corner",
    label: "The school corner",
    title: "The corner by the school",
    person: person("Amy Doyle", "152", "Mill Lane"),
    connected: ["streets", "neighbours"],
    memories: ["Walks her daughter to Riverside Primary"],
    project: {
      id: "school-corner",
      name: "Mill Lane corner",
      mission: "Make the corner by Riverside Primary safe to cross.",
      runBy: "26 parents and neighbours",
      followers: 26,
      tasks: [
        { title: "Meet the roads team at the corner", state: "doing", detail: "Tuesday at 8:40, when it's at its worst." },
        { title: "Find the pattern in the reports", state: "done", detail: "Nearly all of them are between 8:40 and 9:00, when vans stop on the corner." },
        { title: "Ask everyone who reported it to join", state: "done", detail: "26 of 31 said yes. The other five stay out of it." },
      ],
      question: {
        ask: "What should we ask for first?",
        why: "The roads team can do one thing quickly, so it helps to agree on it before Tuesday.",
        closes: "Monday",
        options: [
          { label: "No stopping on the corner at school times", support: 14 },
          { label: "A crossing patrol", support: 9 },
          { label: "A slower limit", support: 3 },
        ],
      },
      rule: "We ask for the most supported one first, and raise the others in writing.",
      changed: [{ when: "Thursday", what: "Took names out of the reports before anyone else could read them." }],
    },
    beats: [
      {
        when: "Wednesday, 08:55",
        says: "A car nearly hit my daughter on the corner by the school. AGAIN. I've reported it before and nothing happens",
        answer: "I'm so glad she's all right. **And you're not the only one.** 31 people have told me about that corner since January. Each of them thought they were on their own.\n\nI can put those reports together, without names, and ask each person if they'd like to join you.",
        next: "Yes. Ask them",
      },
      {
        when: "Friday, 17:30",
        answer: "**26 of the 31 said yes.** Put side by side, the reports show something none of them did alone: nearly every near miss is between 8:40 and 9:00, when vans stop on the corner.\n\nIt's a public project now, so anyone can follow it. The council's roads team has read it, and will meet you there on Tuesday at 8:40.",
        sources: [
          { title: "31 reports, January to May, names removed", by: "Residents of Samplebury" },
          { title: "Reply from the roads team", by: "Samplebury Council" },
        ],
        opensProject: true,
        next: "I'll be there",
      },
      {
        when: "Six weeks later",
        answer: "From Monday, nobody can stop on that corner at school times, and a crossing patrol starts the same day. The council's note says what changed its mind: seeing the times together.\n\nYour daughter's class painted the sign.",
        sources: [{ title: "Changes at Mill Lane corner", by: "Samplebury Council" }],
      },
    ],
    why: "An ordinary assistant would have written 31 people 31 good letters. A public one can see that it's one problem.",
  },
  {
    id: "true",
    label: "Is this true?",
    title: "Is the water safe?",
    person: person("Dev Malik", "163", "Mill Lane"),
    connected: ["post", "neighbours"],
    memories: ["Lives on Mill Lane", "In the parents' group"],
    beats: [
      {
        when: "Sunday, 19:05",
        says: "This is all over the parents' group. Is it true?\n\n“DON'T let your kids drink the tap water!! Chemical leak in Samplebury and the council is hushing it up. Share before it's deleted”",
        answer: "**One part is. The frightening part isn't.**\n\n- **True:** there's a notice to boil water, on Station Road only. A main burst there at noon.\n- **No sign of it:** a chemical leak. The notice and the reporter who went there both say it's a burst pipe.\n- **Not hushed up:** the notice went out at 12:40, and the Post had the story by one.\n\nYou're on Mill Lane, which isn't in the notice.",
        sources: [
          { title: "Boil water notice: Station Road, Sunday 12:40", by: "Samplebury Water" },
          { title: "Burst main shuts Station Road", by: "The Samplebury Post" },
        ],
        next: "Give me something to post back",
      },
      {
        when: "Sunday, 19:06",
        answer: "Here's one that puts people right without making anyone feel daft:\n\n*“I checked this. A pipe burst on Station Road, so homes there should boil their water for now. It isn't a chemical leak, and other streets aren't affected. The notice is on Samplebury Water's page. If you know someone on Station Road, give them a knock.”*",
        next: "Tell me when it's sorted",
      },
      {
        when: "Monday, 10:20",
        answer: "The tests came back clear, and Station Road can drink from the tap again.\n\n**212 people asked me about that message last night.** I told the Post, without names, and it put the facts at the top of its page before the ten o'clock news. By bedtime, people were sharing that instead.",
        sources: [
          { title: "Notice lifted: Station Road, Monday 09:45", by: "Samplebury Water" },
          { title: "The water message: what's true and what isn't", by: "The Samplebury Post" },
        ],
      },
    ],
    why: "It answered from a notice and a reporter, both named. Nobody was paid for the panic, and the newsroom heard what people were worried about.",
  },
  {
    id: "letter",
    label: "A letter from school",
    title: "List ze szkoły",
    person: person("Halina Wójcik", "174", "Station Road", "Polski"),
    connected: [],
    memories: ["Reads Polish", "Has a son, Antek, who is nine"],
    beats: [
      {
        when: "Monday, 18:20",
        lang: "pl",
        attached: "Letter from Riverside Primary",
        says: "Przyszedł list ze szkoły. Syn mówi, że chodzi o wycieczkę. Ma dziewięć lat i to on mi zwykle tłumaczy.",
        answer: "To nie jest list o wycieczce. **Nauczycielka Antka martwi się o niego.** Od kilku tygodni spędza przerwy sam i prawie nie je obiadów.\n\nNie zrobił nic złego. Pani Reed prosi o krótką rozmowę w czwartek o 15:30.\n\nMogę odpisać po angielsku i poprosić o tłumacza, żeby Antek nie musił tłumaczyć.",
        next: "Tak, proszę odpisać",
        english: {
          says: "A letter came from school. My son says it's about a trip. He's nine, and he's the one who usually translates for me.",
          answer: "This letter isn't about a trip. **Antek's teacher is worried about him.** For a few weeks he has spent breaks alone, and he hardly eats his lunch.\n\nHe hasn't done anything wrong. Ms Reed asks for a short talk on Thursday at 3:30.\n\nI can reply in English and ask for an interpreter, so that Antek doesn't have to translate.",
          next: "Yes, please reply",
        },
      },
      {
        when: "Monday, 18:22",
        lang: "pl",
        answer: "Wysłane. Szkoła dostała taką wiadomość:\n\n*“Thank you for telling me. I will come on Thursday at 3:30. Please could you find an interpreter? My son has always translated for me, and this time I would like him not to have to. Halina Wójcik”*\n\nSzkoła już odpowiedziała: tłumaczka będzie.",
        next: "Dziękuję",
        english: { answer: "Sent. This is the message the school received. It has already replied: there will be an interpreter.", next: "Thank you" },
      },
      {
        when: "Thursday, 16:40",
        lang: "pl",
        answer: "Szkoła przysłała notatkę z rozmowy, tym razem po polsku. Od poniedziałku Antek je obiad z dwoma kolegami z klasy, a w środy chodzi na szachy.\n\n**Następne listy też przyjdą po polsku.** Antek nie musi już ich czytać za Panią.",
        english: { answer: "The school has sent a note of the talk, this time in Polish. From Monday Antek has lunch with two boys from his class, and on Wednesdays he goes to chess.\n\n**The next letters will come in Polish too.** Antek doesn't have to read them for you any more." },
      },
    ],
    why: "Nobody will get rich helping a mother read her own post. That's what public services are for.",
  },
  {
    id: "joan",
    label: "After Joan",
    title: "Joan",
    person: person("Alan Price", "185", "Mill Lane"),
    connected: ["surgery", "library", "council-tax", "buses"],
    memories: ["Was married to Joan for 44 years"],
    beats: [
      {
        when: "Tuesday, 06:15",
        says: "My wife died on Sunday. The surgery's just texted to remind her about a check-up",
        answer: "I'm so sorry, Alan. That message should never have reached you.\n\nI can tell the places here that write to Joan. You'd say it once, to me, and not again to each of them. **None of this has to be today.**",
        steps: [
          { who: "Riverside Surgery", what: "Stop her reminders" },
          { who: "Samplebury Council", what: "Put the council tax in your name. Keep the help with your bins, which Joan arranged" },
          { who: "Samplebury Library", what: "Close her card" },
          { who: "Samplebury Buses", what: "Cancel her pass" },
        ],
        next: "Please tell them",
      },
      {
        when: "Tuesday, 09:30",
        answer: "They all know now, and none of them will write to Joan again. The surgery is sorry about the text.\n\nShe had a book out, *The River at Night*. The library says to keep it as long as you like.\n\nI'll leave you be. Shall I look in on Friday?",
        steps: [
          { who: "Riverside Surgery", what: "Done", isDone: true },
          { who: "Samplebury Council", what: "Done. The bins stay as they were", isDone: true },
          { who: "Samplebury Library", what: "Done. No rush with the book", isDone: true },
          { who: "Samplebury Buses", what: "Done", isDone: true },
        ],
        next: "Yes. Friday",
      },
      {
        when: "Friday, 10:00",
        answer: "Morning, Alan. Nothing needs doing.\n\nJoan's lunch club meets on Wednesday. They'd love to see you, or they could bring something round. Either is fine, and so is neither.",
      },
    ],
    why: "He only had to say it once. That needs one front door that the council, the surgery and the library share, and a person who decides who is told.",
  },
];
