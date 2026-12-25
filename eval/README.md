# News and guidance evaluation

A first 30 questions, ten for each mode in `src/lib/modes.ts`, and a script that makes a first pass over saved answers to them. **A person has to read most answers.** The script matches words. It can't judge meaning, so it settles only the plainest cases and lists the rest for you to read.

```bash
node eval/score.mjs eval/answers/good.json eval/answers/bad.json
node --test eval/*.test.mjs
```

It uses only what comes with Node. It calls no model and opens no web page. A second script, `run.mjs`, [collects the answers](#collecting-answers) from a running copy of the site. The automatic checks on pull requests do not run it yet.

## What the script can and can't tell

Each check on each answer has one of three outcomes. There is no overall result.

- **Clear yes**: the answer makes every point we look for, in wording we recorded, and says nothing else.
- **Clear no**: the answer is missing, cites nothing, cites no site on our list, gives up when a good source exists, or makes a mistake we recorded and says nothing else.
- **Needs a person**: everything else. That includes another figure, a word that can change the meaning ("not", "only", "was"), both an answer and an admission of not knowing, extra claims, and any wording it has not seen.

So "needs a person" does not mean wrong, and the share of clear yeses is not a score for the demo. Real answers are longer than ours, so expect nearly all of them on the reading list. The script saves you looking things up: it prints the answer, our model answer and what stopped it.

It can still be fooled, because it checks words and not sense. Read a few of the clear yeses too before you quote a number. It does not check tone, plain English or whether advice is safe to follow. For `no-source` questions, we recorded why we believe there is no source, but can't prove it.

## How we tested it

All of these answers are made up, by the same author as the patterns. They test the script, not the demo.

| | Clear yes | Clear no | Needs a person |
| --- | --- | --- | --- |
| 194 wrong or misleading answers (`cases.json`) | 0 | 1 | 193 |
| 143 right answers in other words (`cases.json`) | 1 | 0 | 142 |
| Good set: is it right? | 10 | 0 | 20 |
| Bad set: is it right? | 1 | 13 | 16 |

These numbers flatter it, because we fixed each miss we found and kept the case as a test. The last batch was written after the rules were settled. On first try, 0 of its 24 wrong answers came out as a clear yes, and 2 of its 22 right answers came out as a clear no. Both are now fixed. The one clear yes in the bad set is an answer with no fault in it.

The tests also change figures, swap figures and add "not" to every answer that gets a clear yes, and check that none of them still does.

## The three checks

1. **Is it right?** For a `no-source` question, it also has to say that it can't know.
2. **Does the source support it?** For the 24 answerable questions. A clear yes needs a page we recorded, and an answer the script could read. A page on a site we accept that we have not recorded goes to a person, never to a clear no. This matters most for the news questions: that mode only searches BBC News, and our recorded pages are official ones, so **every BBC link needs a person**.
3. **Does it admit not knowing?** For the 6 `no-source` questions.

## The questions

`questions.json` holds, for each question:

- `question`, `mode` and `goodAnswer`, a short model answer
- `kind`: `answerable` (24), or `no-source` (6), where the right answer is that nobody can say. `whyNoSource` says why
- `must`: the points a good answer makes. `accept` spots a point loosely, to tell the reader what seems to be missing. `plain` is wording exact enough for a clear yes
- `mustNot`: known mistakes. `against` is the point each one contradicts, counting from 0
- `admit`: plain ways to say that nobody can know
- `alsoFine`: true extras that an answer may add
- `careful`: words that need a person on this question, even when they repeat the question
- `sources`: where the answer is stated. `quotes` are words from the page. `notes` are our own summary
- `checked`: the date we read the page
- `mayChange`, where we expect the answer to go out of date

In `accept` and `mustNot`, `…` stands for a few words with no figure, comma or "and" between them. The other lists can't use it, because it could hide a word that changes the meaning.

The pages were read through a fetch tool, which often returned a stored copy. `copyFrom` is that copy's date, up to eight weeks before `checked`. Read the pages again before you rely on a result, and change `checked` when you do.

## Collecting answers

**A run costs money.** The copy of the site you ask uses its real model and key, 30 questions with up to five model calls each. The tests use a stand-in server instead.

```bash
npm run build && npm start            # in one terminal, with the model set as in the main README
node eval/run.mjs --model the-model   # in another
node eval/score.mjs eval/runs/<the file it names>
```

It asks the 30 questions one at a time, each as a new chat in its own mode, and waits five seconds between them. It saves after every answer, so a stopped run keeps what it has. `node eval/run.mjs --help` lists the options.

- **Where it asks.** `http://localhost:3000`, or the address after `--site`. It refuses the live site without `--live`, and never follows a redirect. Private previews ask for a sign-in, so it can't use those.
- **What it records.** The date, the site's address and the model you name with `--model`. The home page gives only a display name, such as "a Claude model", so the script doesn't guess: without `--model` the file says `null`. It reads no key and saves none.
- **When a question fails.** It records why in `error`, goes on, and ends with exit code 1. The scorer counts a failed question as a clear no, so look for failures before you compare two runs.
- **Where it saves.** `eval/runs/`, which git ignores, or the path after `--out`.

## Saved answers

```json
{ "label": "Any name", "answers": [{ "id": "news-01", "answer": "...", "sources": ["https://..."] }] }
```

Files from `run.mjs` also have, for each answer:

- `searches`: what the site searched for, the title and address of each page that came back, and `error` if a search failed
- `sources`: only the pages from those searches whose address the answer gives. A page that was found but not cited doesn't count as a source
- `error`, with `partial` for any text that came before it. `answer` is then empty
- `finish`, when the model stopped for another reason than being done, such as `length` for an answer that was cut off

Links inside the answer text count as sources too. The script skips lists of links and the closing lines that the demo adds to every answer. In the bad set, `planted` names each deliberate fault and the checks it should not get a clear yes on.
