# AI Trivia

AI builds a trivia game live from your group's interests, grounded in real web-searched facts.

[![TypeScript](https://img.shields.io/badge/TypeScript-5.4-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![Socket.IO](https://img.shields.io/badge/Socket.IO-4.7-010101?logo=socketdotio&logoColor=white)](https://socket.io/)
[![OpenRouter](https://img.shields.io/badge/OpenRouter-any%20model-6566F1)](https://openrouter.ai/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](#license)

> ▶ Play live: https://trivia.neylandsolutions.com

<!--
  SCREENSHOT + GIF: add the two files below under docs/, then move the two
  image lines out of this comment so they render on GitHub.
    - docs/screenshot.png : the lobby on a TV/laptop showing the 6-char code + QR
    - docs/gameplay.gif    : a short clip of a timed question -> reveal -> leaderboard with confetti

![AI Trivia lobby with join code and QR](docs/screenshot.png)
![AI Trivia gameplay](docs/gameplay.gif)
-->

## What it does

One person hosts on a big screen. Everyone else plays on their phones.

1. The host creates a room and gets a 6-character join code plus a QR code on screen.
2. Players scan the QR (or type the code), enter a name, and join the lobby.
3. Each player types up to five things they care about: bands, sports teams, hometowns, hobbies, whatever.
4. Once everyone has submitted, the host starts the game. The AI pipeline runs and writes a fresh question set built from the combined interests.
5. Players answer multiple-choice questions against a timer. Answer faster to score more.
6. After each question the correct answer is revealed and scores update. The final results screen ranks everyone and fires confetti for the winner.

The host holds the authoritative game state. Players never see the correct answer or the timer math early: the server strips answers out of the room snapshot it broadcasts during a live question.

## The AI pipeline

This is the part worth reading the code for: `server/src/ai/pipeline.ts`.

When the host starts a game, every player's interests are pooled and run through two steps (via OpenRouter). Each prompt is a plain text file under `prompts/`, filled in at runtime.

```
player interests
      |
      v
[1] write       one call: questions about what fans of each interest love,
      |         each with 4 wrong answers and a short "story behind it"
      v
[2] fact-check  one web-searched call per question, in parallel:
      |         confirm, fix the wording or story, or reject
      v
options built and shuffled in code, balanced across interests -> the game
```

Details that matter:

- **What makes a good question:** `prompts/question-writing.txt` asks for things a fan would light up knowing (a character's middle name, a famous line), not textbook facts, episode titles, dates or word origins. It includes real hits and flops from a family playtest as examples.
- **Model:** every call goes through OpenRouter's chat completions API. The default is `deepseek/deepseek-v4-pro`, picked from a four-model spot check (`docs/samples/spot-*.md`); set `OPENROUTER_MODEL` to use any other model. Reasoning is off by default (`OPENROUTER_REASONING=low|medium|high` turns it on; some models require it).
- **Fact-check:** the writer works from memory and writes ~40% spares; each question is then checked with OpenRouter's `web` plugin (3 results). A rejected question, one whose answer the check wanted to change, one checked without searching, or one whose answer appears in the question is dropped. The story and source are sent to players only at reveal.
- **Zod at every step:** each call returns JSON validated against a Zod schema. A malformed fact-check reply is retried once.
- **Cost logging:** every call logs tokens and the real USD cost reported by OpenRouter (`usage.cost`, search fees included). A spot-check game costs about $0.14 and takes ~15 seconds.
- **Offline review:** `npx tsx scripts/sample-questions.ts --model <id> --count 10 --out docs/samples/x.md "The Office" "Harry Potter"` writes a markdown review of kept and dropped questions with cost.

Progress events stream back to the room over Socket.IO, so players see "Writing questions..." and "Fact-checking every question..." while they wait.

## What gets saved (for improving the questions)

Rooms are deleted after 12 hours. Two tables in the same Postgres database are kept for good:

- `trivia_generations`: one row per game: who played and what they typed, the model, cost, time, and every candidate question the writer produced, kept or dropped, with the fact-check verdict and the reason it was dropped.
- `trivia_question_log`: one row per question asked: the question, whose pick it was, each player's answer, time, points and their rating (not a good question / okay / great). Players rate on their phones during the reveal and can change their mind until the next question starts.

Together they give labelled examples of good and bad questions for tuning the prompts now, and training data later. The questions are split evenly by player first (each player gets the same number about their own interests), then across that player's interests.

## Architecture

A TypeScript monorepo with three npm workspaces:

- **`shared/`** is the source of truth. It holds the Zod schemas for rooms, players, and questions, plus the typed Socket.IO event contracts (`ClientToServerEvents` / `ServerToClientEvents`). Both the client and server import from here, so a change to the wire format is a compile error on both sides, not a runtime surprise.
- **`server/`** is Express + Socket.IO. Rooms live in a store (`server/src/store.ts`): in memory locally, or in Neon Postgres when `DATABASE_URL` is set, one locked row per room. Game rules are plain functions on the room (`server/src/game.ts`); the question timer and reconnect grace periods are deadlines stored on the room; socket handlers validate every inbound payload with the shared schemas, run the AI pipeline, score answers, and broadcast room updates.
- **`client/`** is React + Vite with Tailwind, `wouter` for routing, `framer-motion` for animation, `qrcode.react` for the join QR, and `canvas-confetti` for the win screen.

```
phones / host screen
        |
   Socket.IO  (events typed by shared/)
        |
   socket handlers  ->  game rules  ->  store (memory, or Neon Postgres)
        |
   AI pipeline  ->  OpenRouter (write, then web-searched fact-check)
```

Scoring is speed-based: a correct answer earns up to 1000 points scaled down by how much of the timer elapsed before you answered. Wrong or missed answers earn zero. A question reveals as soon as every player has answered, or when the timer expires.

## Tech stack

| Area | Choice |
| --- | --- |
| Language | TypeScript 5.4 |
| Frontend | React 18, Vite 5, Tailwind 3, wouter, framer-motion |
| Realtime | Socket.IO 4.7 (client + server) |
| Backend | Node 20, Express 4 |
| AI | OpenRouter (plain `fetch`), default model `deepseek/deepseek-v4-pro`, `web` plugin |
| Validation | Zod 3 (shared schemas) |
| Build / deploy | npm workspaces, Vercel, Neon Postgres |

## Run it locally

You need Node 20+ and an OpenRouter API key.

```bash
# 1. install all workspaces
npm install

# 2. set up env
cp .env.example .env
#    then edit .env and set OPENROUTER_API_KEY=sk-or-...

# 3. start both dev servers
npm run dev
```

The client runs on `http://localhost:5173` and the server on `http://localhost:3000`. The only required environment variable is `OPENROUTER_API_KEY`; `OPENROUTER_MODEL`, `OPENROUTER_REASONING`, `PORT`, `NODE_ENV`, and `CLIENT_ORIGIN` are optional.

To open the QR-join flow from a phone on the same network, point the phone at the machine's LAN address rather than `localhost`.

## Deploy

Runs on Vercel (team `neyland-solutions`, project `ai-trivia`) with Neon; history in `docs/vercel-migration.md`.

On Vercel the built client (`client/dist`) is served as static files and the game's
Socket.IO server runs as a Function (`api/socket.js`, from `server/src/vercel.ts`) at
`/api/socket/socket.io`, WebSocket only. Rooms live in Neon, and
`@socket.io/postgres-adapter` relays broadcasts between Function copies. Vercel
deploys `main` through its Git integration; `.github/workflows/ci.yml` builds and runs
the tests, with rooms in memory and again in Postgres.

Variables:

| Variable | Needed | What it does |
|---|---|---|
| `OPENROUTER_API_KEY` | yes | AI calls |
| `DATABASE_URL` | yes on Vercel | Neon's **direct** address (no `-pooler`), `sslmode=require`. Unset: rooms stay in one process's memory. |
| `HOST_PIN` | yes, on any public URL | Only people with the PIN can create a game. Players never need it. Five wrong tries locks that address out for 10 minutes. |
| `MAX_QUESTIONS` | no (30) | Cap on questions per game, 50 at most |
| `MAX_GAMES_PER_HOUR` | no (20) | Cap on games started across the server per rolling hour |
| `MAX_ACTIVE_GENERATIONS` | no (3) | Cap on games being generated at the same time |


## Known limitations

- **Vercel closes each WebSocket after 30 minutes** (Pro, `maxDuration` 1800). Phones reconnect and rejoin on their own in about a second.
- **Short drops are hidden.** A player who drops is shown offline only after 5 seconds (`BLIP_MS`), and the phone's own "Reconnecting..." banner waits 3 seconds. Answers sent right behind a rejoin are kept.
- **Rooms expire.** A room nobody touches for 12 hours is deleted.
- **No accounts.** No saved history beyond the current room.

## License

MIT.

## Author

Built by Patrick Neyland, [Neyland Solutions](https://neylandsolutions.com).

## Staying connected

- Every room change raises `rev`. A device ignores updates older than what it shows, and
  sends `sync` when it wakes and every 4 seconds; the server sends the room if it is behind.
  No answer means the connection is dead, so the device reconnects and rejoins.
- The server times answers. Countdowns use the server's clock, learned from `sync`.
- Selfies are fetched once with `get_photos`; updates carry only a key.
- The screen is kept on during a game (Wake Lock, or a silent video where that is refused).
- The server logs `player_disconnected`, `player_rejoined` and `device_sync` as JSON lines.
  `seat` is the join order (0 is the host), `clockOffMs` how far off the phone's clock is,
  `behind` how many updates it had missed, `awake` how its screen is kept on.

## Making the questions

- Writing calls ask for at most 15 questions each and run side by side (one reply holds about
  50). Each question is fact-checked as soon as it's written, 10 at a time.
- A failed call is retried once; up to two extra rounds then write what is still missing.
- Topics that match apart from capitals, punctuation or plurals count as one (`topicKey`). A
  shared topic gets one player's share, and the rest goes to the other topics.
- Estimated from game-night logs: 30 questions take about 30 seconds and cost about $0.45.
