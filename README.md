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

## Checks

Every pull request runs lint, a production build and the browser tests in `e2e/`. To run them here:

```bash
npx playwright install chromium
npm run build && npm test
```

The tests fake the chat stream, so they need no API key.

`eslint-suppressions.json` lists the lint errors that were already here when checks began. New ones fail. After fixing an old one, run `npx eslint --prune-suppressions`.

## Branches

Work lands on `next`. Merging `next` into `main` puts it on the live site, and a person does that.
