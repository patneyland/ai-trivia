# Moving trivia from Railway to Vercel + Neon

Goal: run trivia on the same stack as the other apps (Vercel for hosting, Neon for
Postgres) and shut down the Railway project.

## Why the code had to change

Vercel runs the server as Functions. Several copies can run at once, any of them can
pick up a phone's connection, and idle copies shut down. The old server kept every
room in one process's memory and ran the question timer and the reconnect grace
periods as in-process timers. On Vercel a room would vanish, or the TV and a phone
would end up on copies that don't know about each other.

## What changed (done)

- **Rooms live in a store.** `server/src/store.ts`: `MemoryStore` (tests, local dev
  without a database) and `PgStore` (Neon). One row per room in `trivia_rooms`,
  holding the room as JSON. Every change locks the row (`SELECT ... FOR UPDATE`), so
  two copies never change the same room at once.
- **Game rules are plain functions** on the room document (`server/src/game.ts`),
  with no timers or maps.
- **Timers became deadlines.** The question end, each offline player's grace period
  and a stuck AI generation are times stored on the room. Any action on the room
  applies the ones that have passed, and each copy checks the rooms it has phones in
  once a second (`attachTrivia` in `socket-handlers.ts`).
- **Broadcasts cross copies** through `@socket.io/postgres-adapter` (Postgres
  LISTEN/NOTIFY on the same Neon database).
- **Spend limits** (games per hour, generations at once, wrong-PIN lockout) are
  counted in `trivia_events`, so they hold across copies.
- **Sessions** are `ROOMCODE.secret`; only a hash of the secret is stored on the room.
- **Socket path** is `/api/socket/socket.io`, WebSocket only (Vercel doesn't support
  long-polling). Vercel entry: `api/socket.js` -> `server/src/vercel.ts`. The built
  client is served by Vercel as static files (`vercel.json`).
- **Tests** run with rooms in memory, and with `TRIVIA_TEST_DATABASE_URL` against
  Postgres, including `tests/multi-server.cjs`: two server copies sharing one
  database, host on one and a phone on the other. CI runs both.

## Still to do

1. Done: Neon project `ai-trivia` (`quiet-breeze-09150026`, aws-us-west-2) in the
   Neyland Solutions org. Functions run in `pdx1` next to it.
2. Done: Vercel project `ai-trivia` (team `neyland-solutions`) deploys `main`, with
   `HOST_PIN`, `OPENROUTER_API_KEY` and `DATABASE_URL` (Neon's **direct** address,
   not `-pooler`: the adapter holds a LISTEN connection).
3. Done 2026-12-18: live 5-question games (host + 2 phones) passed on the Vercel URL and the domain. Still worth one game on real phones.
4. Done 2026-12-18: `trivia.neylandsolutions.com` CNAME (SiteGround DNS) points to Vercel.
5. Done 2026-12-18: Railway services deleted; the empty Railway project can be removed in the dashboard. (`Dockerfile` and `railway.toml` are already gone: Railway builds with Railpack, and they made Vercel misdetect the project.)

## Limits to know about

- Vercel closes a WebSocket at the function's max duration: 30 minutes here
  (`maxDuration` 1800, Pro). Phones reconnect and rejoin on their own.
- Drops are smoothed over: a player shows offline only after 5 s (`BLIP_MS`), each
  socket's events run in order so an answer sent right after a rejoin is kept
  (`tests/blip-flow.cjs`), and the phone's banner waits 3 s.
- A copy that has just started needs a moment to subscribe to Postgres; a broadcast
  in that moment can be missed. The next update carries the whole room, so phones
  catch up.
- While anyone is connected, each copy writes a heartbeat every 5 seconds, which
  keeps the Neon compute awake during a game. Between games it can sleep.
