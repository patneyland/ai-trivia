# ai-trivia evaluation, 2026-12-18

Three read-only reviews: game engine, AI question pipeline, player UX and launch readiness.
Builds pass; `tests/socket-flow.cjs` passes (fixed questions, no AI calls). Nothing was run against the real API.

## Phase 1: make it work at all (before any game night)

1. **Model upgrade.** `server/src/ai/pipeline.ts:52` pins `claude-sonnet-4-20250514` (reported retired 2026-06-15, unverified). Upgrade `@anthropic-ai/sdk` from ^0.29, move to Claude 5.5 models, `web_search_20260318`, drop `temperature`, fix cost table (per-model prices + web search fees).
2. **Answer must be one of the options.** Scoring is exact string match (`socket-handlers.ts:83`), nothing checks `options.includes(answer)`. Stage 4 should return only 3 distractors; server builds and shuffles options; drop bad questions.
3. **Pipeline does not scale past 2-3 players.** All subtopics go into one web-search call (5 searches, 4096 tokens), likely truncates and fails the whole game. Run one chain per interest in parallel, fair quota per player, join by fact id not array index, retry per chain, structured outputs.
4. **Reconnect.** Player identity is `socket.id`; any phone sleep or refresh deletes the player and score; host disconnect deletes the room. Add `playerToken` in localStorage, `rejoin_room` event, grace period instead of delete, host pause.
5. **Deploy.** `NODE_ENV=production` never set, so the client is not served on Railway (404). Add `ENV NODE_ENV=production` to Dockerfile. Replace the bogus `nixpacks-action` workflow with Railway GitHub autodeploy. Prod `npm ci` step may fail (client/package.json not copied; untested, no Docker locally).
6. **Cost guardrail.** No auth or rate limit; anyone with the URL can trigger 50-question generations. `HOST_KEY` env var to create rooms, per-IP limit, cap questions at ~20, cap interest length at 40 chars.

## Phase 2: make it fair and solid

7. **Server-side timing.** Client sends `timeMs` from its own clock (`Room.tsx:245`); `timeMs: 0` = max score every time. Compute on server; send `timeRemainingMs` for the countdown.
8. **Answer key leak.** `publicRoom` strips answers only in `playing`; during reveal/results the full key (all future questions) is broadcast (`socket-handlers.ts:36-50`).
9. **Leave / Play Again.** Navigate home without telling the server; ghost players block Start and early reveal. Add `leave_room`; remove socket from old room on create/join.
10. **Generation hang.** No timeout or cancel; post-await code runs on deleted rooms. 90s AbortController, generation id check, retry button.
11. **Disconnect mid-question** never triggers early reveal; `update_settings` and `collect_interests` lack state guards; names not trimmed/deduped.

## Phase 3: make it fun

12. **Start faster.** Generate per player as interests are submitted; start once ~3 questions are ready. Current wait estimated 1.5-3 min (unmeasured). Show real stage messages + elapsed time.
13. **Phone feedback.** Show "+640 pts, 3rd of 7" on reveal; big colored A-D buttons; "Locked in!" screen; prefill interests on replay; timer picker (server already supports it).
14. **TV readability.** QR ~320px, big timer with draining bar, avatars that tick when answered, podium finale.
15. **Prompt edits.** No answer in the stem, target difficulty for casual fans, no time-sensitive facts, sourced facts only, distractors matching answer format and never arguably correct.
16. **Fun features.** "Sam's pick" tag per question, streak bonus, suspense reveal with answer distribution, sounds + phone vibration, end-of-game awards.

## Already good

- Zod validation on every socket event; host-only controls; stale, duplicate and late answers rejected.
- Double Start only generates once; timers cleaned up; zero-question case handled.
- Client acks answers with retry and an "uncertain" state.
- Real socket integration test exists and passes.
