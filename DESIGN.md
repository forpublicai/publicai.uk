# Design System — publicai.uk

## Product Context
- **What this is:** A working prototype of a proposed UK public AI service — a sovereign AI layer alongside the BBC, courts, and local councils
- **Who it's for:** UK government officials (AI Minister's office, DSIT advisors) and BBC R&D leadership; secondary audience is the general public
- **Space/industry:** Civic tech / public sector AI — adjacent to editorial, government digital services, institutional publishing
- **Project type:** Marketing/demo site with an interactive live AI demo (`/demo`) powered by the Claude API and real public data feeds

## Aesthetic Direction
- **Direction:** Editorial/Magazine — strong typographic hierarchy, serif headings, disciplined restraint
- **Decoration level:** Minimal — typography and whitespace do all the work; no decorative blobs, gradients, or icon arrays
- **Mood:** Authoritative but not stuffy. The site should feel like the _Financial Times_ or a serious British public institution — trustworthy, precise, understated. Not a startup trying to look trustworthy. Actually trustworthy.
- **Anti-patterns to avoid:** Purple gradients, 3-column icon-circle feature grids, bubbly uniform border-radius, emoji as decoration, stock-photo heroes, "Unlock the power of..." copy

## Typography

- **Display/Hero:** **Source Serif 4** (via `next/font` → `--font-serif` / `font-serif`) — editorial, authoritative; used for `h1`–`h3` and section titles
- **Body:** **Source Sans 3** (`--font-sans` / `font-sans`) — body copy, UI labels, captions
- **Note:** `layout.tsx` loads these Google fonts; fallbacks remain system UI stacks. Older docs referenced Georgia; implementation is Source Serif for consistency with Next/font subsetting.
- **UI/Labels:** Same as body — `text-xs font-semibold uppercase tracking-[0.2em]` for eyebrow labels; this pattern is the site's most distinctive typographic signature — use it consistently
- **Data/Tables / Code / Tool Trace:** `font-mono` (system mono) — used exclusively in the tool trace panel for log-line output; no new font dependency needed
- **Loading:** System fonts only — zero flash of unstyled text, zero layout shift
- **Scale:**
  - Hero: `text-4xl md:text-5xl` (36px / 48px)
  - Section heading: `text-2xl md:text-3xl` (24px / 30px)
  - Card heading: `text-lg` (18px)
  - Body: `text-base` (16px)
  - Small/caption: `text-sm` (14px)
  - Eyebrow/label: `text-xs` (12px)

## Color

- **Approach:** Restrained — one strong **marketing** accent, warm stone neutrals, colour is rare and meaningful
- **Accent / Primary (marketing):** `#f0442c` — eyebrow labels, primary CTAs, header links, consent checkbox; hover `#d33a24`
- **Demo / embedded chat chrome:** `#8C1515` (primary burgundy) on dark surfaces (`#0f0a0a`, `#1a1212`, etc.) — **intentionally separate** from marketing orange-red so the live demo reads as a distinct “product window”
- **Text primary:** `stone-900` (`#1c1917`) — headings, strong UI labels
- **Text secondary:** `stone-600` (`#57534e`) — body copy, nav links, descriptions
- **Text muted:** `stone-500` (`#78716c`) — captions, placeholder text, tool trace empty state
- **Border:** `stone-200` (`#e7e5e4`) — all card and section borders
- **Surface / Background:** `white` — cards, panels; `white/80` or `white/90` with `backdrop-blur-sm` for sticky header
- **CTA — dark:** `stone-900` bg + white text; hover `stone-800`
- **CTA — red:** `#f0442c` bg + white text; hover `#d33a24`
- **CTA — ghost:** `border-stone-300` + `stone-800` text; hover `bg-stone-100`
- **Semantic (tool trace only):**
  - Tool call in-flight (`→`): `text-stone-600` with `animate-pulse`
  - Tool call result (`✓`): `text-stone-700` — intentionally NOT green (keeps palette clean)
  - Tool call error (`✗`): `text-red-500`
- **Dark mode:** Not in scope for this phase

## Spacing

- **Base unit:** 4px (Tailwind default)
- **Density:** Comfortable — generous breathing room for a high-trust institutional feel
- **Scale (Tailwind):** `space-1` (4px) → `space-2` (8px) → `space-3` (12px) → `space-4` (16px) → `space-6` (24px) → `space-8` (32px) → `space-10` (40px) → `space-12` (48px) → `space-16` (64px)

## Layout

- **Approach:** Grid-disciplined — strict `max-w-5xl mx-auto px-6` content container; predictable alignment
- **Max content width:** `max-w-5xl` (1024px)
- **Padding:** `px-6` horizontal on all sections for consistent gutter
- **Border radius hierarchy:**
  - Full-pill buttons: `rounded-full`
  - Cards and panels: `rounded-2xl`
  - Input fields: `rounded-full` or `rounded-xl`
  - Small chips/tags: `rounded-full`
  - NOT uniform — pills for interactive elements, larger radius for containers
- **Two-panel demo layout:**
  - Desktop (≥768px): `grid grid-cols-[1fr_320px] gap-6` — chat left, tool trace right
  - Mobile (<768px): single column — chat full width on top; tool trace collapses to `"How it works ▾"` toggle

## Mode Switcher (demo page)

- Style: underline tabs — `text-xs font-semibold uppercase tracking-[0.2em]`
- Active: `border-b-2` in `#f0442c`, `text-stone-900`
- Inactive: `text-stone-500`, no underline, hover `text-stone-700`
- Role: `role="tablist"` / `role="tab"` / `aria-selected` for accessibility
- No background fill — matches editorial vocabulary of the rest of the site

## Tool Trace Panel

- Header: `text-xs font-semibold uppercase tracking-[0.2em] text-stone-500` — "HOW THIS WORKS"
- Font: `font-mono text-sm`
- Empty state: `text-stone-400` centred — "Ask a question to see how Public AI works — this panel shows each source it calls in real time."
- In-flight: `→ tool_name("args")…` — `text-stone-600 animate-pulse`
- Result: `✓ tool_name · N results · Source` — `text-stone-700`
- Error: `✗ tool_name · error` — `text-red-500`
- Provenance note (always at bottom): `text-xs text-stone-500` — "Answers assembled via structured tool calls. No content stored. Each institution controls its own data."

## Motion

- **Approach:** Minimal-functional — only transitions that aid comprehension
- **Easing:** `ease-out` for entering, `ease-in` for exiting
- **Duration:** micro 50–100ms (state changes), short 150–250ms (transitions)
- Tool trace in-flight: `animate-pulse` on the `→` lines only
- Loading dots in chat: animated `●●●` in `stone-900` bubble
- No `transition: all` — list properties explicitly
- Respect `prefers-reduced-motion` — wrap all animations in `@media (prefers-reduced-motion: no-preference)`

## Accessibility

- Mode switcher: `role="tablist"`, each tab `role="tab"` + `aria-selected`; arrow keys between tabs
- Chat input: `aria-label="Ask a question"`, `aria-describedby` → current mode label
- Send button: `aria-label="Send question"`
- Message list: `aria-live="polite"` — announces new messages to screen readers
- Tool trace: `aria-live="off"` — supplementary, doesn't interrupt screen reader
- Session limit input: `aria-label="10 question limit reached"` when disabled
- Share button: `aria-label="Copy link to this conversation"`
- All interactive elements: minimum 44×44px touch target
- `focus-visible` rings on all interactive elements; never `outline: none` without replacement
- Contrast: body text 4.5:1 WCAG AA minimum; `stone-600` on white passes at all text sizes

## Demo Mode

- Used whenever no model answers (see the README). The page is the demo in a framed window, with the written pitch under it (`src/components/Pitch.tsx`)
- **The site's own bar** (`src/components/SiteBar.tsx`) runs across the top, outside the window: white, the Public AI UK logo in the center, "About" on the right, no menu button. It scrolls away with the page
- **Low feature and neat, close to Signal.** A list on the left, one thing on the right. One typeface inside the window (Source Sans), white and `stone-100` surfaces, thin lines, no cards inside cards. Anything a person doesn't need straight away stays folded shut
- **Three people, each with a small round picture** made by a computer, which the About page says. It sits beside their name and nowhere else. Everyone else keeps an initial. What they asked besides the tour is in `src/lib/people-data.ts`: small, warm, and crossing from one person to another for whoever looks
- **The list on the left has one plain line each:** Projects, Public projects, then Recents, with no previews and no bold. A project has a small picture of what it's about: a grey line drawing for a private one, and white on a red circle for a public one, as on the map. A chat has none. Lines are 44px high for a finger, and closer together with a mouse in a wide window
- **The sign-in code is offered inside its box**, as a phone offers it from a message, in the accent colour until it is used. Then the way on takes the focus
- **Everything about the demo sits outside the window**, and under it. One space holds the caption while the tour plays, and otherwise says why the thing just used works the way it does. It also gives the sign-in code, and says when a question has no answer or someone may be in danger. Under that is one row: play, slider, sound, "See it as", "Desktop" and "Mobile". The footer and the About page say that this is a proposal and what is real
- **It opens with a question about the UK,** and only then Helen. "Watch the demo" says what it is. It stands on the page above the window, on every screen size, and nothing covers the window. The window holds the splash screen alone for seven seconds, with nothing said under it, as someone new to the page has enough to read. Then the tour plays on from there without sound. Pressing the window watches it. On a large screen it stays there afterwards, and the window leaves room for it, so that the opening, the window and the controls are in sight together. On a smaller one the page moves just far enough to show the controls. "Watch the demo" goes to the beginning. It starts with a splash screen that knows nobody: the white logo, "Join" and "Log in", over a mosaic of the people it is for. Public AI features people, so there are 24 of them, a cross-section of the country and all made by a computer, in one red gradient so that no one face stands out. Over it, a card introduces Helen, one line at a time as it is said, and fades before "Join" is pressed. The card is the film's and not the service's, so it has the page's serif: a service that knew this about someone before they joined would be frightening. Then her number is typed in. With reduced motion, that scene stands still. The tour (`src/components/service/tour-data.ts`) is a list of scenes with a recorded voice. Using the window stops it and hands over from that point. Three of the stories (`src/lib/story-data.ts`) are chats in Helen's account, and one is Halina's
- **On a phone the page comes first, then the demo takes the whole screen.** The opening is plain text on the page, over a drawn phone with the tour playing in it. Once someone chooses, the service fills the screen above one thin strip: play, "See it as", "Why?" and a cross to close, or the slider and sound while the tour plays. What a large screen says under the window waits behind "Why?", except what has to be said: the sign-in code, a question with no answer, danger, and who someone is. Closing it gives the page back where it was, without sound. Leaving for another app pauses it
- **The "Mobile" size on a large screen has its words beside it**, so that it can be as tall as a phone
- **Copy, Helpful and Not helpful are pictures,** each with a name to hover over or hear
- **"See it as" names three people:** Helen, Halina and Priya. During the tour it goes to their part, and after that it opens the service as them. Each is introduced in a line or two under the window
- **The town has a map.** It is drawn by hand in `src/lib/town-data.ts`, as the town is invented: stone for land, soft blue and green for the river and the park, pale painted roofs, and the service's own accent for what someone is asked about or needs to see. It has its own screen, and stories and public projects show the part that matters. Each pin has a picture of what is there and a short name: red where people are being asked something, dark for the rest. Names and pins keep their size when the map shrinks, and a narrow window lists the other places under it. A few sights have names with some character, such as the River Dawdle and the Duck Parliament. Home is a house in a dark circle, as it is an address and not where someone is now
- **Pressing open ground on the map asks about that spot.** The pointer there is a plain white circle with one corner, which is on the spot, and a hand over anything that is already on the map. A small box opens beside the spot, or under a map too small for it, with one button to send. A comment goes on the map as the same white shape, or a red one for the person who made it, with no name on it, and other people can press "Me too". A question is answered in a chat. Drag it to move, and use the buttons or a pinch to zoom. Every map is this same one: beside an answer, on a project and on the home page it starts on the part that matters, its buttons are under it so that they cover nothing, and a finger on it still scrolls the page
- **Every box someone writes in has a microphone,** in browsers that can turn speech into text. The words go in the box to be checked, and nothing is sent until the person sends it. While it listens, a line says what happens to the sound
- **Nothing in a chat jumps.** A new question glides to the top, and in the tour the end of an answer stays in sight while it is written, at the pace of the narration. The room under the last answer stays once it has arrived
- **Pointing at the slider shows the chapter's name and a picture of it.** The pictures are in `public/tour/previews.webp`. Make them again with `scripts/tour-previews.mjs` when the service or the tour changes how it looks
- **Inside, it looks and reads like a normal service.** No "demo", "sample" or "made-up" labels
- Layout inside follows the window's width, not the screen's: use `@3xl:` and `@max-3xl:`, never `md:`
- The service is called "Public AI UK" and shows that logo. If an administrator renames it, the new name stands beside the red mark. It never uses a crown, a coat of arms or GOV.UK's look
- Buttons use `--accent`, which an administrator can change: `#c8321c` to begin with, as white text on `#f0442c` is below 4.5:1. The mark stays red
- Real services (BBC, GOV.UK, legislation.gov.uk) are named and linked, and never given words, stories or rules
- In the pitch, every claim about GOV.UK, another country or a published proposal links to its source, and the table says when it was checked
- The phone number is from a range kept free for drama and can't be changed, so nobody types a real one
- Sources are plain text, never links

## Decisions Log

| Date | Decision | Rationale |
|------|----------|-----------|
| 2026-03-19 | Serif (Georgia) for headings | Authority, British editorial register, zero web font overhead |
| 2026-03-19 | `#f0442c` as the single accent | Existing brand red; strong, distinctive, non-corporate |
| 2026-03-19 | Stone neutrals as the palette | Warm, not corporate grey; pairs naturally with the serif |
| 2026-03-19 | Eyebrow label pattern `text-xs uppercase tracking-[0.2em]` | Most distinctive typographic signature — use consistently across all sections |
| 2026-03-19 | Monospace in tool trace only | Keeps log-line style intentional, not a general code aesthetic |
| 2026-03-19 | No green for tool call results | `stone-700` keeps the palette clean; green would introduce a semantic colour not present elsewhere |
| 2026-03-19 | Underline tabs for mode switcher | Matches editorial vocabulary; avoids "SaaS product tab" pill pattern |
| 2026-03-19 | Minimal decoration | Site needs to feel like a public institution, not a startup; decoration erodes trust with this audience |
| 2026-03-19 | No dark mode (Phase 1) | Adds complexity without clear user need for this audience |
| 2026-12-26 | Demo mode with made-up conversations | The site can be open without a model or a key, and nobody mistakes a sample for a real answer |
| 2026-12-31 | The demo opens part-way through a story, not at the sign-in | People care about someone coming home from hospital before they care about features. The sign-in is the tour's first chapter |
| 2026-12-31 | The original top bar is back above the demo, without its menu button | It says whose site this is, and "About" says what it is for |
| 2026-12-31 | Demo in a framed window, as neat as Signal, over a written pitch | A calm window is easier to picture using, and the pitch says why it should exist |
| 2026-12-31 | Demo notices outside the service, not in it | The demo should feel like using a real service. The note is always beside the window, so it is still clear what this is |
| 2027-01-01 | A narrated tour with a slider, in place of the notice and the story buttons above the window | There were too many choices at the top. One thing to watch is easier to start, and what people click is explained as they go |
| 2027-01-01 | Pictures, families and extra chats for the three people | Seeing how people unlike you use it is the most convincing part of the demo |
| 2027-01-01 | A map of the invented town, in the stories and on its own screen | People know their town by its streets, and a map shows at once whether something is near them |
| 2027-01-01 | The tour plays without sound under a soft circle, and "See it as" names three people | A film already moving explains itself. Seeing how someone unlike you uses the service is more personal than a list of roles |
| 2027-01-01 | The opening stands on the page above the window on every screen size, in place of the soft circle, and on a large screen it stays once the demo plays | Seen first, it says what this is, and nothing covers the service. A page that loses its heading when a button is pressed looks broken |
| 2027-01-01 | A splash screen with faces under a red gradient, the one place with a gradient | Public AI is about people. In one colour they read as everyone, and stay quiet behind the logo |
| 2026-12-31 | "Public AI UK" with the red Public AI mark | Names the service, and the mark shows who makes it |
| 2026-12-31 | A person's own projects and chats come first in the menu, public projects under them | What is yours is private, and what is public says so |
| 2026-03-19 | Initial design system created | Created by /design-consultation based on existing codebase tokens + design spec from /plan-design-review |
