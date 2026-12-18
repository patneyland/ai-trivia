# AI Trivia

AI builds a trivia game live from your group's interests, grounded in real web-searched facts.

[![TypeScript](https://img.shields.io/badge/TypeScript-5.4-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![Socket.IO](https://img.shields.io/badge/Socket.IO-4.7-010101?logo=socketdotio&logoColor=white)](https://socket.io/)
[![OpenRouter](https://img.shields.io/badge/OpenRouter-any%20model-6566F1)](https://openrouter.ai/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](#license)

> ▶ Play live: `<ADD RAILWAY URL>`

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

When the host starts a game, every player's interests are pooled and run through four model calls (via OpenRouter) in sequence. Each prompt lives as a plain text file under `prompts/` and is filled in at runtime.

```
player interests
      |
      v
[1] topic expansion        each interest -> a handful of specific subtopics
      |
      v
[2] fact extraction        web search finds one verifiable fact per subtopic
      |   (live web search)
      v
[3] question formulation   facts -> clear multiple-choice question stems
      |
      v
[4] distractor generation  add three plausible wrong answers per question
      |
      v
validated questions -> the game
```

Details that matter:

- **Model:** every call goes through OpenRouter's chat completions API. The default is the open-weight `deepseek/deepseek-v4.1-flash`; set `OPENROUTER_MODEL` to use any other model. Reasoning is off by default (`OPENROUTER_REASONING=low|medium|high` turns it on).
- **Live web search:** stage 2 is the only call with search. It uses OpenRouter's `web` plugin (5 results) so facts come from the current web rather than the model's memory. That keeps questions specific and checkable instead of generic.
- **Zod at every stage:** each call returns JSON, which is parsed and validated against a stage-specific Zod schema before the next stage runs. The distractor stage, for example, requires exactly four options per question. A malformed response fails loudly instead of corrupting the game.
- **Cost logging:** every call logs token counts and the real USD cost reported by OpenRouter (`usage.cost`, search fees included), tagged with the room code, run id and generation id. A per-run summary logs total calls, total tokens, and total cost. The full pipeline runs at temperature 0.4 with a 4096-token cap per call.

Progress events stream back to the room over Socket.IO as each stage runs, so players see "Researching facts..." and "Generating answer options..." while they wait.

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
   AI pipeline  ->  OpenRouter (4 stages, web search in stage 2)
```

Scoring is speed-based: a correct answer earns up to 1000 points scaled down by how much of the timer elapsed before you answered. Wrong or missed answers earn zero. A question reveals as soon as every player has answered, or when the timer expires.

## Tech stack

| Area | Choice |
| --- | --- |
| Language | TypeScript 5.4 |
| Frontend | React 18, Vite 5, Tailwind 3, wouter, framer-motion |
| Realtime | Socket.IO 4.7 (client + server) |
| Backend | Node 20, Express 4 |
| AI | OpenRouter (plain `fetch`), default model `deepseek/deepseek-v4.1-flash`, `web` plugin |
| Validation | Zod 3 (shared schemas) |
| Build / deploy | npm workspaces, Vercel (Railway until the domain moves) |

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

Moving from Railway to Vercel + Neon is in progress; see `docs/vercel-migration.md`.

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
| `MAX_QUESTIONS` | no (20) | Cap on questions per game |
| `MAX_GAMES_PER_HOUR` | no (20) | Cap on games started across the server per rolling hour |
| `MAX_ACTIVE_GENERATIONS` | no (3) | Cap on games being generated at the same time |

Until the domain moves, Railway still runs the same code from `main` (Railpack,
`npm run dev`), with rooms in memory.

## Known limitations

- **Vercel closes each WebSocket after 30 minutes** (Pro, `maxDuration` 1800). Phones reconnect and rejoin on their own in about a second.
- **Short drops are hidden.** A player who drops is shown offline only after 5 seconds (`BLIP_MS`), and the phone's own "Reconnecting..." banner waits 3 seconds. Answers sent right behind a rejoin are kept.
- **Rooms expire.** A room nobody touches for 12 hours is deleted.
- **No accounts.** No saved history beyond the current room.

## License

MIT.

## Author

Built by Patrick Neyland, [Neyland Solutions](https://neylandsolutions.com).
