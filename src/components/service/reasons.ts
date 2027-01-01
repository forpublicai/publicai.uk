import { ALL_STORIES, type State } from "./store";

// Why each part of the service is the way it is, shown under the window when someone uses it. This is
// the site talking about the service, so it never appears inside the window.

const PRESSED: [RegExp, string][] = [
  [/^(Send all four|Yes, ask Ruth)$/, "It does the writing, but a person decides what goes. Nothing reaches the council, the surgery or a neighbour until someone presses the button."],
  [/^Give me something to post back$/, "A correction only works if people share it. So it's short, it's kind, and it says where to check."],
  [/^Tell me when it's sorted$/, "Most assistants forget the question once they've answered it. A public service should come back when the facts change."],
  [/^Yes\. Ask them$/, "It knows others reported the same thing, but it doesn't say who. Each person is asked, and can say no."],
  [/^(Helpful|Not helpful)$/, "These are counted, and the total is there for whoever runs the service to see."],
  [/^(Copied|Copy)$/, "The answer is yours. Take it anywhere."],
  [/^(Options|Rename|Pin|Unpin|Delete)$/, "Your chats belong to you. Name them, file them under a project, or delete them."],
  [/^Search$/, "One search across your chats, projects and files."],
  [/Look me up/, "This is off until you turn it on. The council may already know your bin day or your library card, but it should ask before it uses them."],
  [/^(Connect |Disconnect)/, "You join services up one at a time. Each says what it would see about you before you agree."],
  [/^(Follow|Following|Unfollow)/, "Follow a public project and what it asks comes to your home page. Nobody is signed up without asking."],
  [/^Start my own version$/, "Anyone can take a public project, change it, and offer it back. Good ideas shouldn't have to wait for the council."],
  [/^Approve and publish/, "A named person approved that, and it's now in the list of releases. People can see what changed and who changed it."],
  [/^Turn down/, "Saying no is part of the job. A change that nobody approves never reaches the public."],
  [/^Go back to (this|release)/, "Any change can be undone. Going back is a release too, so the record stays whole."],
  [/^Forget/, "What it remembers about you is a list you can read, and you can take anything off it."],
  [/^Send for approval$/, "Even an administrator can't change it alone and in silence. It goes on the list for approval first."],
  [/^Add comment$/, "It goes to whoever looks after that spot, and onto the map without a name. So the next person can back it instead of starting again."],
  [/^(Speak|Stop listening)$/, "Not everyone types, and not everyone types in English. Your words go in the box first, so you can check them before you send them."],
  [/^Me too$/, "Forty people asking for the same thing should look like forty people, and not like forty separate complaints."],
  [/^Use my (email|phone)/, "Email is a second way in, for people who have already joined with a UK number."],
];

const PLACES: [RegExp, string][] = [
  [/^project\/[^/]+\/files/, "Letters and notes keep every version, so you can see what it changed and put back your own words."],
  [/^project\/[^/]+\/schedule/, "It can check on something every week, so that you don't have to remember to."],
  [/^project\/[^/]+\/setup/, "You choose who can help, what it can use, and whether it asks before it acts."],
  [/^project/, "Some things take weeks: a broken boiler, a planning notice. A project keeps the letters, the dates and the chasing in one place, and only you can see it."],
  [/^new/, "Start from a job people really have, or from a blank page."],
  [/^public\/.+/, "Here the AI works for everyone at once. It says what it's doing, asks people what to do next, and shows who decides."],
  [/^public/, "A park or a library can have a project of its own, in the open. This is the part no private assistant has a reason to build."],
  [/^services\/.+/, "Each service says who runs it and what it would see about you, before you connect it."],
  [/^services/, "Councils, clubs, newsrooms and national services could each add themselves. People choose the ones they use."],
  [/^map/, "Most local questions start with where. Press a place to see what's going on there, or anywhere else to comment on that spot."],
  [/^inbox/, "It only interrupts you when something needs you. Everything else waits."],
  [/^profile/, "Everything it knows about you is on this page, in plain words. You can change it or delete it."],
  [/^admin\/changes/, "Every change to how it behaves waits here for a named person, and says in plain words what it would do."],
  [/^admin\/answers/, "The instructions it follows are written in plain English, so that people who aren't engineers can hold it to them."],
  [/^admin\/look/, "Each town could give it its own name and colours. Any change still has to be approved."],
  [/^admin\/services/, "An administrator can switch a service off for everyone, at once, if something goes wrong."],
  [/^admin\/projects/, "Residents can offer a project to the public. An administrator can accept it, or pause one that goes wrong."],
  [/^admin\/people/, "The people who run it are named, and each has one clear role."],
  [/^admin/, "Whoever runs it can see how much it is used and how often it finds nothing. They can't read anyone's chats."],
  [/^chat/, "Each answer names where it came from. When it doesn't know, it says so and doesn't guess."],
];

export const isExplained = (pressed: string) => PRESSED.some(([name]) => name.test(pressed));

/** Why what someone just used is there */
export function reasonFor(state: State, place: string[], pressed: string): string {
  const press = PRESSED.find(([name]) => name.test(pressed));
  if (press) return press[1];
  if (!state.signedIn) return "A UK mobile number is a rough sign that someone lives here, and nearly everyone has one. There is no password to forget.";
  if (!state.welcomed) return "Most forms ask for things the council already knows. Here it can look them up if you say so, and you check every line.";
  const at = place.join("/");
  const story = place[0] === "chat" && ALL_STORIES.find((s) => s.id === place[1]);
  if (story) return story.why;
  const admin = place[0] === "admin" && state.role !== "admin";
  return (!admin && PLACES.find(([where]) => where.test(at))?.[1]) || "One box, because people have problems and not departments. Under it is whatever needs them today.";
}
