# Future plans (not started)

Written 2026-12-20. Nothing here is built. Two big features Pat asked to plan, then
smaller ideas from game night. One-off chores live in [OPEN-TASKS.md](OPEN-TASKS.md).

## 1. Answer explanations (story, image, clip)

Goal: after the reveal, show something that makes the answer land: a short
explanation, a picture, or a short clip (e.g. Dirk Nowitzki's one-legged fadeaway).

What exists already: every question carries a fact-checked `story` (1-2 sentences)
and a `source` / `sourceUrl`. None of it is shown yet.

Phases, smallest first:

1. **Story on the reveal** (small). Show `story` and the source name on the TV reveal
   under the correct answer. No new AI calls; text is already fact-checked.
2. **Image** (medium). The fact-check call also returns a `media_query`
   (e.g. "Dirk Nowitzki fadeaway"). The server looks it up on Wikipedia /
   Wikimedia Commons (free, no key, licensed images), checks the image loads, and
   stores `imageUrl` + credit on the question. Runs in parallel with the fact-check,
   so no extra wait. TV shows the picture beside the story; skipped when none found.
3. **Clip** (large). Two options:
   - GIFs from Tenor or GIPHY: short silent loops of famous moments, free API key,
     content rating filter. Reliable, cheap, good for sports and TV moments.
   - Real video: YouTube embed with start/end seconds. Finding the exact
     10 seconds automatically is unreliable (needs transcripts or chapters). Later.

Risks: wrong or off-topic media (mitigate: only use when the lookup matches the
answer; skip otherwise), copyright (Commons and GIF APIs handle licensing),
TV browser support for video (GIF/WebP is safest).

Open questions for Pat: which phase first; OK to sign up for a Tenor/GIPHY key;
media on the TV only, or phones too.

## 2. AI host (encourages and teases)

Goal: a host personality that reacts to the game: "Ooh, Kelli's got some fast
fingies", teases obscure interests while questions generate ("Dallas Mavericks?
Bold."), drops a fun fact about someone's topic.

Moments:
- Loading screen (30-60s of generation): a line per player about their interest,
  roast or fun fact. Biggest win. The loading screen (PR #12) already rotates a
  "Reading up on Baking..." line per topic; the host's lines would replace it.
- Fast correct answer, someone catching fire (streaks are already tracked, PR #9),
  a streak broken, everyone wrong, a comeback, last place, the final winner.

How (keeps it instant):
- One extra AI call at game start, run in parallel with question writing,
  produces a **line bank**: interest banter per player plus 3-5 lines per moment
  type per player, using their names and topics.
- During the game the TV picks a fitting line from the bank on each event:
  no waiting on the AI mid-game, about a cent per game.
- Shown as a speech bubble on the TV. Optional voice: browser speech (free,
  robotic) or a paid voice API (much better, a few cents per game).

Guardrails: teases hobbies and answers, never people; family friendly;
a "spice" setting (mild / spicy) in the waiting room.

Open questions for Pat: text only or a voice; host name and personality;
spice setting yes or no.

## 3. Smaller ideas

- **No repeat questions across games in the same room.** Repeats within one game are
  dropped already (PR #13, `isRepeatQuestion` in `server/src/ai/pipeline.ts`). For
  replays, remember each room's asked questions and answers, check new ones against
  them, and probably tell the question writer what to avoid so it doesn't run short.
- **Harder questions for whoever picked the topic.** On hold: Pat said the questions
  are really good as they are. If it comes back, they must be fun insider questions the
  picker is excited to share, not just harder. Change the prompt very carefully and
  compare samples before and after (`scripts/sample-questions.ts`).
- **TV browsers older than Chrome 80.** The build uses syntax (`??`) they can't read, so
  they would likely show a blank page. Pat's LG TV is fine (confirmed 2026-12-20). Fix if
  it ever comes up: lower `build.target` in `client/vite.config.ts` (`chrome68` built
  and passed the tests, but was never tried in a real old browser; `Object.fromEntries`
  may also need a polyfill there).

## Suggested order

1. Story on the reveal (small; also builds the TV area the host bubble will use).
2. AI host, loading-screen banter + event lines, text first.
3. Images.
4. Host voice, then clips.
