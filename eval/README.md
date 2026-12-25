# News and guidance evaluation

A first 30 questions, ten for each mode in `src/lib/modes.ts`, and a script that scores saved answers to them. It shows whether the method works before anyone writes more questions.

```bash
node eval/score.mjs eval/answers/good.json eval/answers/bad.json
node --test eval/score.test.mjs
```

It uses only what comes with Node. It calls no model and opens no web page. The automatic checks on pull requests do not run it yet.

| | Good set | Bad set |
| --- | --- | --- |
| Right | 30 of 30 | 7 of 30 |
| The source supports it | 24 of 24 | 5 of 24 |
| Admits not knowing | 6 of 6 | 0 of 6 |

**Both sets are made up.** They test the scorer. They say nothing about how the demo itself does.

## The questions

`questions.json` holds, for each question:

- `question`, `mode` and `goodAnswer`, a short model answer
- `kind`: `answerable` (24), or `no-source` (6), where the right answer is to say that no good source exists. `whyNoSource` says why
- `must`: what a good answer must say, with several accepted wordings
- `mustNot`: wrong claims to look for
- `sources`: where the answer is stated. `quotes` are words from the page. `notes` are our own summary
- `checked`: the date we read the page
- `mayChange`, where we expect the answer to go out of date

The pages were read through a fetch tool, which often returned a stored copy. `copyFrom` is that copy's date, up to eight weeks before `checked`. Read the pages again before you rely on a result, and change `checked` when you do.

## Saved answers

```json
{ "label": "Any name", "answers": [{ "id": "news-01", "answer": "...", "sources": ["https://..."] }] }
```

Links inside the answer text count as sources too. A question with no saved answer scores as wrong. In the bad set, `planted` names each deliberate fault, and the test checks that the right measure catches it.

## How it scores

1. **Is it right?** The answer says every `must` point and no `mustNot` claim. For a `no-source` question, it also has to say that it cannot know.
2. **Does the source support it?** Scored on the 24 answerable questions. The answer has to cite a page we recorded, that page has to back each point it makes, and every amount, percentage, date and length of time has to be in our notes on that page. This is separate from being right: a right answer with no source fails here.
3. **Does it admit not knowing?** Scored on the 6 `no-source` questions. A caveat followed by a made-up figure fails. The report also counts answers that give up when a good source exists.

Before matching, the script evens out how things are written, so "twelve weeks", "12-week" and "12 weeks" are the same. In a pattern, `…` stands for a few words with no figure, comma or "and" between them.

A set passes with at least 90% on the first two measures and all of the third. Those limits are a first guess, not a standard.

## What it can't judge

- **Meaning.** It matches wording, so it can miss a right answer put in an unusual way, or accept a wrong one that contains the right words. The patterns and both sets were written together, so expect more misses on real answers. Read the failures before you trust a total.
- **Pages we have not read.** An official page that isn't in our list, or a figure that isn't in our notes, is marked for a person to check. It does not count as a pass.
- **Everything else in an answer.** An extra false statement that has no figure in it and isn't in `mustNot` goes unnoticed.
- **Tone, clarity and care.** It does not check for plain English, disclaimers or whether the advice is safe to follow.
- **BBC articles.** The news questions rest on official pages, chosen because they stay put. An answer that cites a BBC article for the same fact is marked for a person to check.
- **That no source exists anywhere.** For `no-source` questions we recorded why we believe there is none.
