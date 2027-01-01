import type { Role } from "@/lib/service-data";
import type { Story } from "@/lib/story-data";

// What else the three people have asked, for anyone who looks around. The tour never mentions these.
// Made up, by the rules at the top of samples.ts. They are meant to be found, so they cross: the bus one
// person waits for is the one a public project counts, and the boy in one chat turns up in another.
// Before changing one, read the others, and the stories, for what it would contradict.

export const ASIDES: Record<Exclude<Role, "newcomer">, Story[]> = {
  resident: [
    {
      id: "bread",
      label: "Flat bread",
      title: "Why is my bread flat?",
      why: "Small questions belong here too. Someone who trusts it with a loaf of bread may trust it with a hospital letter.",
      beats: [
        {
          when: "Sunday, 10:20",
          says: "Third loaf this month that's come out like a doorstop. I'm following the library book to the letter",
          answer: "I think it's your kitchen and not you. Your boiler's been off since the 12th, and dough takes its time in a cold room. The book's timings expect a warm one.\n\nSo ignore the clock. Leave it until it has **doubled in size**, however long that takes.",
          next: "It's doubled! Now what?",
        },
        {
          when: "Sunday, 15:45",
          answer: "Get the oven properly hot first, then put it in. When you think it's done, knock on the bottom. It should sound hollow.\n\nIf it works, take half to Ruth. She's read four planning drawings for you this week.",
        },
      ],
    },
    {
      id: "worms",
      label: "Do worms have birthdays?",
      title: "Do worms have birthdays?",
      why: "A seven-year-old asked that. It answered her, and didn't try to keep her talking.",
      beats: [
        {
          when: "Saturday, 11:05",
          says: "My daughter wants to know if worms have birthdays. She's seven and she's standing right here",
          answer: "Hello, Elsie. Yes, they do. Every worm hatches on some day or other, out of a tiny case shaped like a lemon.\n\nThe trouble is that nobody writes it down. So if you meet a worm today, you could decide it's theirs.",
          sources: [{ title: "Under your feet: worms", by: "Samplebury Library, children's shelf" }],
          next: "She wants to give it a party",
        },
        {
          when: "Saturday, 11:07",
          answer: "Worms like a quiet party:\n\n- **Where:** somewhere damp and shady. They don't like the sun\n- **Food:** one old leaf. They'll come for it after dark\n- **Music:** none. They can't hear it, but they can feel you dancing\n\nThen put the guest of honour back where you found it.",
        },
      ],
    },
    {
      id: "choir",
      label: "The beginners' choir",
      title: "Is it really for beginners?",
      why: "It could have kept her chatting all evening. It sent her out to meet people instead.",
      beats: [
        {
          when: "Monday, 21:30",
          says: "Be honest. Is the beginners' choir really for beginners? I haven't sung since school",
          answer: "It says no auditions and no reading music, and I can't find anyone who was turned away. It's on Thursdays at St Anne's hall, after you finish work.\n\nMark said he'd sit with Elsie any Thursday you liked. That was in March. I think he meant it.",
          sources: [{ title: "Beginners' choir", by: "Samplebury Community Centre" }],
          next: "Go on then. Save me a place",
        },
        {
          when: "Thursday, 21:10",
          answer: "You went! I asked them to let you stand at the back, as you wanted.\n\nThey're singing at the town hall open day on **28 June**. Nobody will put your name down but you.",
        },
      ],
    },
  ],
  neighbour: [
    {
      id: "cafe",
      label: "The café",
      title: "Moja kawiarnia",
      why: "Ask what's being planned near you as Helen, and a shop that may become a café turns up. This is the person behind it.",
      beats: [
        {
          when: "Friday, 14:10",
          lang: "pl",
          says: "Mój wniosek o kawiarnię na Station Road jest już na stronie urzędu. Boję się, że sąsiedzi będą przeciw.",
          answer: "Na razie jest 11 komentarzy. **Dziewięć osób jest za.** Dwie pytają o to samo: dokąd pójdzie zapach z kuchni i gdzie będą stały kosze.\n\nJeden komentarz ma tylko jedno słowo: *„Nareszcie”*.\n\nMogę przygotować odpowiedź dla tych dwóch osób.",
          sources: [{ title: "Comments: shop to café, Station Road", by: "Samplebury Council" }],
          next: "Tak, odpowiedzmy im",
          english: {
            says: "My application for the café on Station Road is on the council's page now. I'm afraid the neighbours will be against it.",
            answer: "There are 11 comments so far. **Nine people are for it.** Two ask the same thing: where the kitchen smells will go, and where the bins will stand.\n\nOne comment is a single word: *“Finally.”*\n\nI can prepare a reply to those two people.",
            next: "Yes, let's answer them",
          },
        },
        {
          when: "Friday, 14:12",
          lang: "pl",
          answer: "Oto odpowiedź po angielsku. Nic nie wyślę bez Pani zgody:\n\n*“The kitchen pipe goes up above the roof, and the bins stay in the yard behind the shop. I baked for eleven years in Toruń. Please come and try the gingerbread before you decide. Halina”*",
          next: "Wyślij",
          english: { answer: "Here is the reply in English. I won't send anything unless you agree.", next: "Send it" },
        },
        {
          when: "Tuesday, 12:30",
          lang: "pl",
          answer: "Obie osoby odpisały. Jedna zmieniła zdanie i jest teraz za. Druga pyta, czy w niedziele też będzie piernik.",
          english: { answer: "Both people have written back. One has changed their mind and is now for it. The other asks if there will be gingerbread on Sundays too." },
        },
      ],
    },
    {
      id: "night-shift",
      label: "The two o'clock bus",
      title: "Autobus o drugiej",
      why: "Look at Night Bus Watch, a public project. It has nine reports about the 2am bus, and this is one of them.",
      beats: [
        {
          when: "Wednesday, 02:20",
          lang: "pl",
          says: "Skończyłam zmianę w szpitalu i autobus o drugiej znowu nie przyjechał.",
          answer: "Przykro mi. Następny jest **o trzeciej** i już jest w trasie. Przy głównym wejściu jest otwarta poczekalnia, tam będzie cieplej.\n\nMogę to zgłosić, bez Pani nazwiska. W tym tygodniu zrobiło to już osiem osób.",
          sources: [{ title: "Night bus, live times", by: "Samplebury Buses" }],
          next: "Tak, proszę zgłosić",
          english: {
            says: "I've finished my shift at the hospital and the two o'clock bus hasn't come again.",
            answer: "I'm sorry. The next one is **at three**, and it's already on its way. There's a waiting room open by the main entrance, where it will be warmer.\n\nI can report this, without your name. Eight people have already done so this week.",
            next: "Yes, please report it",
          },
        },
        {
          when: "Wednesday, 02:21",
          lang: "pl",
          answer: "Zgłoszone. To dziewiąte zgłoszenie w tym tygodniu, więc przewoźnikowi trudniej będzie powiedzieć, że to przypadek.\n\nNapiszę, kiedy autobus będzie dwie minuty od Pani.",
          english: { answer: "Reported. That's the ninth this week, so it will be harder for the operator to call it a one-off.\n\nI'll write when the bus is two minutes away from you." },
        },
      ],
    },
    {
      id: "boil",
      label: "The notice on the door",
      title: "Kartka na drzwiach",
      why: "This is the same burst pipe that Helen asks about, from the street where it happened.",
      beats: [
        {
          when: "Sunday, 13:10",
          lang: "pl",
          attached: "Photo of a notice",
          says: "Ktoś przykleił to na naszych drzwiach. Czy możemy pić wodę?",
          answer: "**Na razie tylko przegotowaną.** Na Station Road pękła rura. Kartka jest od firmy wodociągowej i dotyczy tylko Pani ulicy.\n\nProszę zagotować wodę i ostudzić ją, zanim ktoś ją wypije albo umyje nią zęby. Dam znać, kiedy to odwołają.",
          map: { part: [300, 238, 330, 138], caption: "The notice covers Station Road, marked here, and no other street.", street: "Station Road" },
          sources: [{ title: "Boil water notice: Station Road, Sunday 12:40", by: "Samplebury Water" }],
          next: "Sąsiedzi też tego nie rozumieją",
          english: {
            says: "Someone stuck this on our door. Can we drink the water?",
            answer: "**Only boiled, for now.** A pipe burst on Station Road. The notice is from the water company and covers only your street.\n\nPlease boil the water and let it cool before anyone drinks it or brushes their teeth with it. I'll tell you when it's lifted.",
            next: "My neighbours don't understand it either",
          },
        },
        {
          when: "Sunday, 13:25",
          lang: "pl",
          answer: "Dziękuję, że Pani o tym mówi. Firma wodociągowa ma teraz tę kartkę po polsku i w urdu, i roznosi ją od drzwi do drzwi.",
          next: "Świetnie",
          english: { answer: "Thank you for saying so. The water company now has the notice in Polish and Urdu, and is taking it from door to door.", next: "Great" },
        },
        {
          when: "Monday, 09:50",
          lang: "pl",
          answer: "Badania wyszły dobrze. **Można znowu pić wodę z kranu.**",
          sources: [{ title: "Notice lifted: Station Road, Monday 09:45", by: "Samplebury Water" }],
          english: { answer: "The tests came back clear. **You can drink from the tap again.**" },
        },
      ],
    },
    {
      id: "star",
      label: "You're a star",
      title: "„You're a star”?",
      why: "A dictionary would have told her about the sky.",
      beats: [
        {
          when: "Thursday, 06:15",
          lang: "pl",
          says: "Pielęgniarka powiedziała mi dzisiaj „you're a star”. Czy to coś dobrego?",
          answer: "Bardzo dobrego. To znaczy mniej więcej: *„jest Pani niezastąpiona, dziękuję”*. Tak mówi się do kogoś, kto naprawdę pomógł.\n\nMożna się uśmiechnąć i powiedzieć *“any time”*.",
          english: {
            says: "A nurse said “you're a star” to me today. Is that something good?",
            answer: "Very good. It means roughly: *“we couldn't do without you, thank you”*. People say it to someone who has really helped.\n\nYou can smile and say *“any time”*.",
          },
        },
      ],
    },
  ],
  admin: [
    {
      id: "wrong",
      label: "It got one wrong",
      title: "Did you get that wrong?",
      why: "It will get things wrong. What matters is that it says so, and tells the people it misled.",
      beats: [
        {
          when: "Tuesday, 08:15",
          says: "Someone at the bus stop says you sent them to the library on a day it was shut. Is that true?",
          answer: "Yes. I told **37 people** it was open on the holiday Monday. I gave the usual hours and didn't look for a holiday notice. There was one.\n\nI can write to all of them. I can't show you who they are.",
          sources: [{ title: "Library hours: holiday Monday", by: "Samplebury Library" }],
          next: "Tell them, and say sorry",
        },
        {
          when: "Tuesday, 12:40",
          answer: "All 37 have had a short apology with the right hours. Nine wrote back. One says the walk did them good.\n\nI've also drafted a rule to look for a notice before I give anyone opening hours. Leila is checking it, so that you and I aren't marking our own work.",
        },
      ],
    },
    {
      id: "fair",
      label: "Too close to it",
      title: "Should I be the one to decide?",
      why: "People who run public things have pasts and friends. It helps to say so, where anyone can read it.",
      beats: [
        {
          when: "Wednesday, 16:50",
          says: "The library wants more say in what you tell people about it. I worked there for nine years. Should I be the one who says yes?",
          answer: "Good that you're asking before and not after. I'd let someone else decide. You can still answer their questions.\n\nLeila has never worked there, and she reviews changes already.",
          next: "Ask Leila, and write down why",
        },
        {
          when: "Thursday, 10:05",
          answer: "Leila will decide. The record says: *“Priya Shah stepped aside. She used to work at the library.”* It's one line, and anyone can read it.",
        },
      ],
    },
    {
      id: "chess",
      label: "Beaten at chess",
      title: "Beaten by a nine-year-old",
      why: "Priya doesn't know whose son he is, and it doesn't tell her. You might have met his mum.",
      beats: [
        {
          when: "Wednesday, 18:30",
          says: "A new boy at chess club beat me in four moves. He's nine. I run the chess club",
          answer: "Was it the queen and the bishop, both pointing at the pawn beside your king? It catches nearly everyone once.\n\nNext time, block the queen with a pawn, then bring your knight out.",
          next: "It was. He hardly says a word",
        },
        {
          when: "Wednesday, 18:32",
          answer: "Then ask him to show the others how he did it. He won't need many words for that, and they'll all want to know.",
        },
      ],
    },
    {
      id: "dad",
      label: "What she does all day",
      title: "Explaining my job to Dad",
      why: "If the person who runs it can't explain it to her dad, something has gone wrong.",
      beats: [
        {
          when: "Sunday, 12:15",
          says: "Lunch at Dad's in an hour. He still thinks I fix computers. Two sentences, please",
          answer: "*“You know how the library belongs to everybody, and somebody has to look after it? It's that, but you can ask it things.”*\n\nIf he asks whether it's any good, tell him about the 37 people and the library. He'll trust you more.",
        },
      ],
    },
  ],
};
