# publicai.uk

Demo site for the UK AI Service proposal—a sovereign AI pilot for the public good.

## Run locally

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

If build fails with Turbopack/SWC errors on Apple Silicon, try `next build --webpack`.

## Tech

- Next.js 16 (App Router)
- Tailwind CSS 4
- TypeScript

## Demo mode

With nothing set, the site is a demo of a whole service: sign-in by phone or email, chats, private projects, public projects, services to connect, a map of the town, an inbox, a profile and an admin area. A narrated tour plays through it, from `src/components/service/tour-data.ts` and `public/tour/narration.mp3`, and anyone can take over from it. `scripts/tour-previews.mjs` makes the pictures over its slider, and `scripts/social-card.mjs` the picture shown with a shared link. Its short stories are in `src/lib/story-data.ts`. The written pitch is under it, in `src/components/Pitch.tsx`. The code is in `src/components/service/`. Its answers come from `src/lib/samples.ts` and the rest from `src/lib/service-data.ts`, `src/lib/project-data.ts` and `src/lib/connection-data.ts`. No model is called, nothing is looked up, no text message or email is sent, and everything a visitor does stays in the page's memory until they reload. It needs no key, and ignores one that is set.

Everything in it is made up. The About page says so, and nothing inside the window does. Keep it that way, and keep to the rules at the top of `samples.ts`.

To have a model answer instead, set `CHAT_LIVE=on` with the settings below, and redeploy. Any other value, or none, keeps the demo.

## Model

These environment variables choose the model that answers questions when `CHAT_LIVE=on`. With none of the others set, the site uses Anthropic's `claude-sonnet-4-6`.

| Variable | With `anthropic` | With `openai-compatible` |
| --- | --- | --- |
| `CHAT_PROVIDER` | `anthropic`, or leave it out | `openai-compatible` |
| `CHAT_BASE_URL` | Optional. Anthropic's own address if left out | Required. The address up to the version, such as `https://models.example.org/v1` |
| `CHAT_MODEL` | Optional. `claude-sonnet-4-6` if left out | Required. The model's name on that server |
| `CHAT_MODEL_NAME` | Optional. The name visitors see. "a Claude model" if left out | Recommended. The name visitors see, such as `Example 70B`. The last part of `CHAT_MODEL` if left out |
| `CHAT_RUN_BY` | Optional. Who visitors are told runs the model. `Anthropic` if left out, or nobody if `CHAT_BASE_URL` is set | Recommended. Who visitors are told runs the model. Nobody is named if left out |
| `ANTHROPIC_API_KEY` | Required | Not used |
| `CHAT_API_KEY` | Not used | Required. Any text if the server doesn't check keys |
| `CHAT_SEARCH_FIRST` | Optional. The modes that search before asking the model, such as `bbc` or `bbc,justice`. None if left out | The same |

The home page and the privacy page name the model from these settings, and never show the address or a key. When you change the model, change `CHAT_MODEL_NAME` and `CHAT_RUN_BY` with it. The privacy page links to Anthropic's page on how long it keeps data only when `CHAT_RUN_BY` is `Anthropic` or that is the default.

`openai-compatible` works with a server that streams OpenAI's chat completions format. The model has to support tool calls, except in modes that search first.

### Search first

Normally the model decides what to search for. Some open models often skip the search and answer from memory. In a mode named in `CHAT_SEARCH_FIRST`, the site runs all of that mode's searches itself and gives the model the results, with no tools to call. The planning mode searches legislation.gov.uk only when a question names a law, or a section known by its number, such as a section 106 agreement. An Act named without its year is looked up there, and used if only one of that name still stands. If a page gives no text for a reason that helps the visitor, such as a law with no Schedule 99, the model is told the reason. If the searches find nothing or fail, the visitor is told so and the model isn't asked. The modes are `bbc` (news), `justice` and `planning`.

Start with the news mode alone: `CHAT_SEARCH_FIRST=bbc`. In tests with sources handed to it, Apertus 1.5 70B gave wrong time limits in the justice and planning modes when a result was only close to the question. This setting doesn't hide those modes, and a mode it doesn't name still lets the model choose. So don't offer justice or planning to the public with that model until they have been tested again.

For local work, put them in `.env.local`, which git ignores:

```bash
CHAT_LIVE=on
CHAT_PROVIDER=openai-compatible
CHAT_BASE_URL=https://models.example.org/v1
CHAT_MODEL=example-model
CHAT_MODEL_NAME="Example 70B"
CHAT_RUN_BY="Example Host"
CHAT_API_KEY=your-key
```

On Vercel, set them in the project's environment variables. A change takes effect at the next deploy, and redeploying the same commit is enough. To go back, remove the `CHAT_` variables and redeploy. Never commit a key.

## Checks

Every pull request runs lint, a production build and the browser tests in `e2e/`. To run them here:

```bash
npx playwright install chromium
npm run build && npm test
```

The tests fake the model, so they need no API key.

## Branches

Work lands on `next`. Merging `next` into `main` puts it on the live site, and a person does that.

## Draft papers

`/papers/<key>` serves one draft PDF to people who have its link. The repository holds it encrypted, in `private/paper.bin`, and nothing on the site links to it. To replace it, run `node scripts/lock-paper.mjs draft.pdf <key>` with the key from the current link. To withdraw it, delete the file. The link then stops working, but the encrypted file stays in this repository's history, where someone who has the key could still open it. A new key protects only later versions.
