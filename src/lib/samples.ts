import type { ModeId } from "@/lib/modes";

// The conversations in the demo. All of it is made up, and the bar outside the demo's window says so.
// Inside the window they read as a normal service would, so they never mention a demo or a sample.
// Before changing one:
// - Keep to Samplebury, which doesn't exist, and to made-up papers, firms and guides. Never put
//   invented words, stories, rules or rulings on a real person, broadcaster, public body or court.
// - Never state a real time limit, fee or rule of law. A visitor could act on it. Dates may come
//   only from a made-up letter or notice.

export interface SampleSource {
  title: string;
  /** Who the made-up source is by */
  by: string;
}

export interface SampleTurn {
  question: string;
  /** The light Markdown that AnswerText shows, with no links */
  answer: string;
  sources: SampleSource[];
}

export interface Sample {
  id: string;
  mode: ModeId;
  /** A few words for its button */
  label: string;
  turns: SampleTurn[];
}

const POST = "The Samplebury Post";
const COUNCIL = "Samplebury Council";
const ADVICE = "Samplebury Advice Centre";

export const samples: Sample[] = [
  {
    id: "news-library",
    mode: "bbc",
    label: "Is the library closing?",
    turns: [
      {
        question: "Is Samplebury library closing?",
        answer: `Not yet. The council is asking residents about **three options**, and hasn't chosen one:

- Keep the library as it is
- Open three days a week instead of six
- Move it into the leisure centre

Two reports cover this. They agree on the options but not on the savings, so I've left the figures out.`,
        sources: [
          { title: "Library's future goes to residents", by: POST },
          { title: "What moving the library could mean", by: "Samplebury Radio" },
        ],
      },
      {
        question: "When will they decide?",
        answer: `The report says the council will vote on **18 June**, after the survey closes on 30 May.

It doesn't say what happens if the vote is tied or put off.`,
        sources: [{ title: "Library's future goes to residents", by: POST }],
      },
    ],
  },
  {
    id: "news-headlines",
    mode: "bbc",
    label: "Today's headlines",
    turns: [
      {
        question: "What are the main stories in Samplebury today?",
        answer: `Three stories lead today:

1. **Buses:** a new night route starts on Monday.
2. **Flooding:** the riverside path has reopened after a week.
3. **Schools:** pupils have planted an orchard behind the town hall.

These are the paper's top stories, in its own order. I haven't ranked them.`,
        sources: [
          { title: "Night bus to start on Monday", by: POST },
          { title: "Riverside path open again", by: POST },
          { title: "Pupils plant town orchard", by: POST },
        ],
      },
      {
        question: "Tell me more about the night bus",
        answer: `The night bus will run **every hour from 11pm to 4am**, between the station and the hospital.

The report says it is a six-month trial. It gives no fare, so check that before you travel.`,
        sources: [{ title: "Night bus to start on Monday", by: POST }],
      },
    ],
  },
  {
    id: "news-bridge",
    mode: "bbc",
    label: "When reports disagree",
    turns: [
      {
        question: "Why is Samplebury bridge shut?",
        answer: `The two reports I found **don't agree**.

- One says it is shut for planned repairs.
- The other says an inspection found a crack.

The second report is newer, but that doesn't make it right. Neither quotes the engineers.`,
        sources: [
          { title: "Bridge repairs begin", by: POST },
          { title: "Crack found in bridge, say residents", by: "Samplebury Radio" },
        ],
      },
      {
        question: "So which one is true?",
        answer: `I can't tell from these two reports, and I won't guess.

A notice from the people who inspected the bridge would settle it. I looked for one and found nothing.`,
        sources: [],
      },
    ],
  },
  {
    id: "news-nothing-found",
    mode: "bbc",
    label: "When nothing is found",
    turns: [
      {
        question: "Did Samplebury win the best town prize?",
        answer: `I found **nothing about this** in the news I can search.

That doesn't mean it didn't happen. The story may be too old, or too small to have been covered. I won't answer from memory, because I could be wrong.`,
        sources: [],
      },
      {
        question: "What was the closest thing you found?",
        answer: `One story mentions a prize, but a different one: Samplebury's **allotments** won a gardening award in April.

It says nothing about a prize for the town.`,
        sources: [{ title: "Allotment growers take top award", by: POST }],
      },
    ],
  },
  {
    id: "justice-debt",
    mode: "justice",
    label: "A letter about a debt",
    turns: [
      {
        question: "I've had a letter about a debt I don't recognise. What do I do?",
        answer: `**Don't ignore it, and don't pay until you know what it is for.** Your letter is from Samplebury Gas and asks for a reply by 14 May.

1. Check the name, address and account number on it.
2. Write back and ask what the debt is and how they worked it out.
3. Keep the letter and a copy of your reply.

If a letter comes from a court, get advice straight away, because a reply can be due soon.`,
        sources: [
          { title: "Letter from Samplebury Gas, 30 April", by: "Samplebury Gas" },
          { title: "When you don't recognise a debt", by: ADVICE },
        ],
      },
      {
        question: "Can you help me write the reply?",
        answer: `Here is a short one to change as you need:

*"I have received your letter dated 30 April. I do not recognise this debt. Please send me a breakdown of the amount and a copy of the agreement it relates to."*

It doesn't say that you owe the money. An adviser can check it before you send it.`,
        sources: [{ title: "Writing to a company about a debt", by: ADVICE }],
      },
    ],
  },
  {
    id: "justice-boiler",
    mode: "justice",
    label: "A broken boiler",
    turns: [
      {
        question: "My landlord won't fix the boiler. What can I do?",
        answer: `Start by putting it **in writing**, even if you have already phoned.

- Say what is wrong, since when, and who it affects.
- Add photos, and ask for a date for the repair.
- Keep a note of every call and message.

If nothing happens, a housing adviser can tell you what to do next. Don't stop paying rent without advice, as that could put your home at risk.`,
        sources: [{ title: "Getting repairs done: a tenant's guide", by: ADVICE }],
      },
      {
        question: "What does the law say?",
        answer: `It depends on your **tenancy agreement** and on what is wrong with the boiler, and I don't want to give you half of a rule.

Have the agreement in front of you, then ask the advice centre which rules apply to you. They can also check a letter before you send it.`,
        sources: [{ title: "Getting repairs done: a tenant's guide", by: ADVICE }],
      },
    ],
  },
  {
    id: "justice-hearing",
    mode: "justice",
    label: "Getting ready for a hearing",
    turns: [
      {
        question: "I have a hearing next month. How do I get ready?",
        answer: `Here is a simple checklist:

- **Read the letter again.** Note the date, the place and anything you must send first.
- **Put your papers in order,** oldest first, and number the pages.
- **Write down your three main points** on one page.
- **Ask early** if you need an interpreter, a ramp or a break.

Your letter comes first. If it says something different, follow the letter.`,
        sources: [{ title: "Before your hearing: a checklist", by: ADVICE }],
      },
      {
        question: "Can I bring someone with me?",
        answer: `Ask before the day, using the contact details on your letter. The answer can depend on the kind of hearing, and on whether the person is there to support you or to speak for you.`,
        sources: [{ title: "Who can come with you", by: ADVICE }],
      },
    ],
  },
  {
    id: "justice-will-i-win",
    mode: "justice",
    label: "A question it won't answer",
    turns: [
      {
        question: "Will I win my case?",
        answer: `**I can't tell you that.** It depends on the evidence and on details I don't have, and a guess could lead you to a bad decision.

I can help you to:

- understand a letter or a form
- list what to ask an adviser
- find who gives free advice near you`,
        sources: [],
      },
      {
        question: "What should I ask an adviser?",
        answer: `Five questions to take with you:

1. What are the strong and weak points of my case?
2. What do I have to do next, and by when?
3. What could it cost me if I lose?
4. Is there a way to settle this without a hearing?
5. Can I get help with the cost?`,
        sources: [{ title: "Making the most of an advice appointment", by: ADVICE }],
      },
    ],
  },
  {
    id: "planning-object",
    mode: "planning",
    label: "Objecting to new flats",
    turns: [
      {
        question: "How do I object to the flats planned for Mill Lane in Samplebury?",
        answer: `Send your comments to the council **by 9 June**, the date on the notice. Quote its number, SB/0124.

Say how the plan would affect the area. For example:

- less daylight in nearby homes
- traffic and parking on Mill Lane
- the building's height next to its neighbours

Your comments may be published, so leave out anything private.`,
        sources: [
          { title: "Planning notice: 24 flats, Mill Lane", by: COUNCIL },
          { title: "How to comment on a plan", by: COUNCIL },
        ],
      },
      {
        question: "Can you turn my worry about parking into a comment?",
        answer: `Here is a draft:

*"I live on Mill Lane. The plan has 24 flats and 10 parking spaces. The street is already full most evenings. Please ask for a parking survey before you decide."*

Change it to what you have seen yourself. A comment in your own words says more than a copied one.`,
        sources: [{ title: "Planning notice: 24 flats, Mill Lane", by: COUNCIL }],
      },
    ],
  },
  {
    id: "planning-notice",
    mode: "planning",
    label: "A notice in plain English",
    turns: [
      {
        question: "What does this notice mean? “Change of use of ground floor from shop to café, with extraction flue to rear.”",
        answer: `Someone wants to **turn a shop into a café**.

- **Change of use** means using the building for something different.
- **Ground floor** means that the floors above aren't part of this.
- **Extraction flue to rear** means a pipe at the back to carry away cooking fumes.

If you live behind the shop, the flue is the part to look at: where it ends, and how loud it is.`,
        sources: [{ title: "Planning notice: 5 High Street", by: COUNCIL }],
      },
      {
        question: "What should I check in the drawings?",
        answer: `Three things:

1. **Where the flue comes out,** and how far that is from your windows.
2. **The opening hours,** often in a separate form.
3. **Where the bins go.**

If a drawing has no measurements, you can ask the council for them.`,
        sources: [{ title: "Reading a planning drawing", by: COUNCIL }],
      },
    ],
  },
  {
    id: "planning-loft",
    mode: "planning",
    label: "A loft conversion",
    turns: [
      {
        question: "Do I need permission for a loft conversion in Samplebury?",
        answer: `**It depends on the house and the design.** Before asking the council, find out:

- whether you live in a house or a flat
- whether the building is listed or in a conservation area
- whether the roof will change shape, and on which side

Tell me what you know and I'll narrow it down.`,
        sources: [{ title: "Thinking of changing your loft?", by: COUNCIL }],
      },
      {
        question: "It's a terraced house, not listed, with a window at the back",
        answer: `That helps. The next step is to **ask the council to confirm in writing**, before you pay a builder.

Send them a sketch with the height, the width and the materials. A written answer is also useful if you sell the house later.`,
        sources: [{ title: "Asking us before you build", by: COUNCIL }],
      },
    ],
  },
  {
    id: "planning-when",
    mode: "planning",
    label: "When will they decide?",
    turns: [
      {
        question: "When will Samplebury Council decide on the Mill Lane flats?",
        answer: `The notice gives **21 July** as the date to decide by. Before then:

1. Comments close on 9 June.
2. An officer writes a report.
3. Councillors vote at a public meeting.

Dates like these can move, so check the plan's own page.`,
        sources: [{ title: "Planning notice: 24 flats, Mill Lane", by: COUNCIL }],
      },
      {
        question: "Can I speak at the meeting?",
        answer: `Yes. Ask for a place **three days before**, and you get three minutes.

That is Samplebury's own rule. Other councils do this differently.`,
        sources: [{ title: "Speaking at a planning meeting", by: COUNCIL }],
      },
    ],
  },
];

/** Goes with any reply to words the demo did not understand, in case they were about danger */
export const REAL_HELP = "In an emergency, call **999**. If you're struggling to cope, call **Samaritans** on **116 123**. It's free, day and night.";

/** What a question gets when none of the conversations fits it */
export const NOTHING_FOUND = `I don't have an answer to that, so I won't guess.

${REAL_HELP}

For official information, go to [GOV.UK](https://www.gov.uk/). For free advice from a person, try [Citizens Advice](https://www.citizensadvice.org.uk/). Or ask me about one of these:`;
