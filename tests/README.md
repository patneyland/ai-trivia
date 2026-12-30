# Local regression checks

Run from the repository root:

```sh
npm run build
npm test
```

`npm test` runs every check in this folder.

The check uses the built socket handlers, three independent Socket.IO clients,
and in-process fixed questions. It makes no AI requests and requires no secrets.
It covers room defaults and custom count, trimmed interests, duplicate start
requests, answer visibility and acknowledgments, duplicate/stale/invalid answers,
scoring once, timer expiry, host advancement, results, and replay.

`tests/reconnect-flow.cjs` covers dropped connections with short grace periods:
a sleeping phone keeps its seat and score, the question reveals without waiting
for the sleeper, rejoining with the saved session restores the same player, a bad
session is refused, the host can drop and come back, players and hosts who stay
away past the grace period are removed (the room closes for the host), and leaving
or joining another room never leaves a ghost player behind.

Grace periods default to 2 minutes for players and 5 for the host; override with
`PLAYER_GRACE_MS` and `HOST_GRACE_MS` (milliseconds).

For a real reconnect check in the browser: join from a second tab, refresh it
mid-question, and confirm the same name and score come back.

For manual browser checks, run `node tests/socket-flow.cjs --serve` and
`npm run dev --workspace=client` in separate terminals. The test server binds
to loopback port 3000. Do not run the normal server at the same time. Host and
join a game at the Vite URL using separate tabs. The fixture supplies the chosen
number of simple questions; the interest `Generation failure` simulates a failed
generation. Stop the fixture server after testing. Production code has no fixture
mode or test endpoint.

## Game-night test

`tests/game-night.cjs` plays with ten phones (all with selfies) while things go wrong:
missed updates, dead connections, a second tab, wrong phone clocks and a player who
drops for good. It checks that every phone ends up on the right question, that answers
are timed by the server, that updates stay small, and that the connection log has no names.

## Big-game test

`tests/big-game.cjs` makes 30-question games (the limit), and 50 to be safe, with a stand-in for the AI that cuts replies
off at the real token limit, fails some calls and rejects some questions. It also checks
that a topic several players share gets one player's share of the questions, and that a
12-player update stays under 8000 bytes. `SPEED=0.1 node tests/big-game.cjs` prints how
long each game takes, at a tenth of the real time.

## Limits test

`tests/limits-flow.cjs` sets `HOST_PIN`, `MAX_QUESTIONS`, `MAX_GAMES_PER_HOUR` and `MAX_ACTIVE_GENERATIONS` to small values and checks: the PIN prompt config, missing/wrong/right PIN, the question cap, one generation at a time, the hourly cap, the lockout after five wrong PINs, and that players join without a PIN.

## Postgres mode and two server copies

Set `TRIVIA_TEST_DATABASE_URL` to a throwaway Postgres to run every test with rooms in
Postgres and the Socket.IO Postgres adapter, as on Vercel. The tests empty the
`trivia_rooms` and `trivia_events` tables first, so never point it at a real database.
`tests/multi-server.cjs` only runs in this mode: two server copies share the database,
the host on one and a phone on the other. CI runs the whole suite both ways.
