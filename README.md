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

## Model

Environment variables choose the model that answers questions. With none of the `CHAT_` ones set, the site uses Anthropic's `claude-sonnet-4-6`.

| Variable | With `anthropic` | With `openai-compatible` |
| --- | --- | --- |
| `CHAT_PROVIDER` | `anthropic`, or leave it out | `openai-compatible` |
| `CHAT_BASE_URL` | Optional. Anthropic's own address if left out | Required. The address up to the version, such as `https://models.example.org/v1` |
| `CHAT_MODEL` | Optional. `claude-sonnet-4-6` if left out | Required. The model's name on that server |
| `ANTHROPIC_API_KEY` | Required | Not used |
| `CHAT_API_KEY` | Not used | Required. Any text if the server doesn't check keys |

`openai-compatible` works with a server that streams OpenAI's chat completions format. The model has to support tool calls, because every answer starts with a search.

For local work, put them in `.env.local`, which git ignores:

```bash
CHAT_PROVIDER=openai-compatible
CHAT_BASE_URL=https://models.example.org/v1
CHAT_MODEL=example-model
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

`eslint-suppressions.json` lists the lint errors that were already here when checks began. New ones fail. After fixing an old one, run `npx eslint --prune-suppressions`.

## Branches

Work lands on `next`. Merging `next` into `main` puts it on the live site, and a person does that.
