# Plan: game night 2 (2026-12-19)

Source: family playtest 2026-12-18, Granola "Trivia game feedback and improvements".
Interests entered: crafting, reading, Harry Potter, The Office, AI. 10 questions.

## What the playtest showed

Worked:
- Scranton Strangler (The Office): fun, central to what fans love.
- Most stolen library book (Bible): accessible, everyone had a shot.
- Hogwarts Express / Jacobite steam train: decent.
- Speed scoring, locked answers (keep: game-show feel), end confetti.

Flopped:
- Office episode titles (teapot in the ceiling, Kevin's chili): nobody knows episode names.
- IBM Deep Blue, 1956 Dartmouth workshop: textbook facts, no one cared.
- Dumbledore = Old English for bumblebee: "doesn't speak to the heart of a fan".
- Wabi-sabi / kintsugi: sounded made up.
- Largest ball of yarn: random.
- Visuals: flat, needs color.

Rule the group landed on: a good question is one a fan is *excited* to know
(Dwight's middle name, who is Dwight's cousin, who said this line), a non-fan
still has a fighting chance at, and teaches the group something about the
player who picked it. Gut check: would it make a good Instagram reel?

## Root cause in the code

The prompts ask for the wrong thing:
- `prompts/topic-expansion.txt`: "favor surprising, did-you-know angles",
  "span a range of difficulty (some hard)". That produces etymology and production trivia.
- `prompts/fact-extraction.txt`: "prefer a concrete answer (number, name, date)".
  That produces episode titles, years, and dates.
- No stage judges whether a question is fun. Every question the model writes is used.
- Default model is `deepseek/deepseek-v4.1-flash` (cheap testing default). Check what
  prod has in `OPENROUTER_MODEL` on Vercel.

## Work, in order

### 1. Question quality (main item)

1. **Rewrite topic expansion** around what fans love: iconic characters, running jokes,
   famous quotes, beloved moments, things fans debate. Ban: episode/season/chapter numbers
   and titles, release dates, etymology, behind-the-scenes production facts, awards.
2. **Rewrite fact extraction** to search where fans talk (Reddit and fan communities, e.g.
   "r/DunderMifflin favorite trivia") and return a `fanHook` field: one line on why a fan
   would light up knowing it.
3. **Broad interests** (crafting, reading): expansion first narrows to the fun, widely known
   corner (famous crafts, viral moments, best-selling books) instead of niche history.
4. **New judge stage**: generate ~2x the questions, score each 1-5 on the rubric
   (fan excitement, non-fan chance, not obscure, reel test), keep the top N with a cap per
   player so everyone's interests show up. Use tonight's hits and flops as few-shot examples.
5. **Question formulation**: favor "who / which character / who said" stems over
   "in which episode / what year".
6. **Model**: run the question and judge stages on a stronger model (e.g.
   `anthropic/claude-sonnet-5`), keep cost logging (already uses `usage.cost`).
7. **Offline check**: `scripts/sample-questions` that runs the pipeline on tonight's five
   interests and prints the questions with judge scores and total cost, so Pat reads them
   before game night instead of discovering them live.

### 1b. "Story behind it" on reveal (agreed after the playtest)

- Each question carries a 1-2 sentence explainer plus a source, shown on the TV and phones
  at reveal, with whose interest it was. Teaches the group, ties into "learn about each other".
- Needs a `context` + `source` field through the pipeline and into the `Question` schema
  (`shared/src/schemas.ts`); only sent to clients at reveal, like the answer.

### 2. Color pass (second)

**Final design: D4a** (picked 2026-12-18). Mockups: `docs/mockups/` screens
`15d4a-host-question-texture.png`, `16d4a-host-reveal-texture.png`; code in `themes_d45.py`.
- Cobalt background with slow white light rays (low opacity), pink glow bottom-left, pale blue
  glow top-right. Black ticker bar on top. Archivo Black-style heavy type.
- Question: white text with gold "Q3.", pink timer block with big seconds, pick + question count line.
- Answers: 2x2 flat blocks (tomato, gold, lilac, white), small boxed 01-04 labels, no big numerals.
- Reveal: correct answer becomes a full-width black block with gold CORRECT tag and who picked it;
  wrong answers shrink to three solid-cobalt outlined boxes below; tomato "story behind it" block
  on the right with pick + source; per-player time and points below it.
- Host screen fills 16:9; needs vw/clamp sizing in the real app to hold up at 4K.

- Host screen did not fill a modern TV: content too small, narrow column. Use most of 16:9,
  readable from ~10 ft. Mockups: `docs/mockups/` (sub-agent, in progress).

- Colored/gradient backgrounds per phase (lobby, question, reveal, results) instead of gray-50.
- Big full-bleed colored answer tiles on phones; each player gets a color badge.
- Small confetti burst on a correct answer, not only the finale.
- `setup-page`, `field`, `primary-action` in `client/src/index.css` use gray; move them to the
  existing `primary` / `secondary` / `game*` palette in `tailwind.config.ts`.

### 3. Small, optional

- On the interest screen, a hint: "Go specific: 'The Office' beats 'TV'".
- Show "Lauren's pick" on each question (already in eval item 16), which serves the
  "learn about each other" goal.

## Not changing

- Locked answers once clicked (Pat wants the game-show feel).

## Done when

- Sample run on tonight's five interests gives 10 questions Pat would happily ask,
  zero episode-title / date / etymology stems.
- Color pass deployed to trivia.neylandsolutions.com.
