// Shared test setup: a Socket.IO server with the real game handlers.
// Rooms live in memory, or in Postgres when TRIVIA_TEST_DATABASE_URL is set
// (then the Postgres adapter is used too, exactly as on Vercel).
// Require this after stubbing pipeline.generateQuestions and setting any env overrides.
process.env.TICK_MS = process.env.TICK_MS || "50";
process.env.BLIP_MS = process.env.BLIP_MS || "100";
if (process.env.TRIVIA_TEST_DATABASE_URL) {
  process.env.DATABASE_URL = process.env.TRIVIA_TEST_DATABASE_URL;
} else {
  delete process.env.DATABASE_URL;
}

const { createServer } = require("node:http");
const { Server } = require("socket.io");
const { setUpTrivia } = require("../server/dist/realtime");

/** Start the game server on a free port. Returns its url, the store, and stop(). */
async function startServer({ port = 0, truncate = true } = {}) {
  const server = createServer();
  // --serve (a real browser) needs the client's socket path; tests use the default.
  const path = port ? require("@trivia/shared").SOCKET_PATH : "/socket.io";
  const io = new Server(server, { cors: { origin: true }, path });
  const store = setUpTrivia(io);
  if (truncate && store.truncateAll) await store.truncateAll();
  await new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  let stopped = false;
  const stop = async () => {
    if (stopped) return;
    stopped = true;
    await new Promise((resolve) => io.close(() => resolve()));
    server.close();
    if (store.close) await store.close();
  };
  return { url, io, store, stop };
}

module.exports = { startServer };
