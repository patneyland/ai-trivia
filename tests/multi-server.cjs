// Run after npm run build, with TRIVIA_TEST_DATABASE_URL set (skips otherwise).
// Two server copies share one Postgres, as Vercel runs them: the host's TV is on
// one copy and a phone on the other. Everything must still reach everyone.
process.env.PLAYER_GRACE_MS = "300";
process.env.HOST_GRACE_MS = "500";

if (!process.env.TRIVIA_TEST_DATABASE_URL) {
  console.log("SKIP multi-server: set TRIVIA_TEST_DATABASE_URL to a Postgres to run it.");
  process.exit(0);
}

const assert = require("node:assert/strict");
const { io: connect } = require("socket.io-client");
const pipeline = require("../server/dist/ai/pipeline");
pipeline.generateQuestions = async (interests, count, progress) => {
  progress({ stage: "topic_expansion", message: "Preparing questions", percent: 25 });
  return Array.from({ length: count }, (_, index) => ({
    interest: "Space",
    subInterest: "Planets",
    text: `Question ${index + 1}`,
    options: ["Mars", "Jupiter", "Venus", "Mercury"],
    answer: "Mars",
  }));
};
const { startServer } = require("./harness.cjs");

function event(socket, name, predicate = () => true, ms = 5000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(name, handler);
      reject(new Error(`Timed out: ${name}`));
    }, ms);
    const handler = (data) => {
      if (!predicate(data)) return;
      clearTimeout(timer);
      socket.off(name, handler);
      resolve(data);
    };
    socket.on(name, handler);
  });
}

let a;
let b;
async function run() {
  a = await startServer();
  b = await startServer({ truncate: false });
  // Each copy subscribes to Postgres in the background; wait until they hear each other.
  for (let i = 0; ; i += 1) {
    const counts = await Promise.all([a, b].map((s) => s.io.of("/").adapter.serverCount()));
    if (counts.every((n) => n >= 2)) break;
    if (i > 240) throw new Error("server copies never saw each other");
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  const clients = [];
  async function client(server) {
    const socket = connect(server.url, { transports: ["websocket"], forceNew: true });
    clients.push(socket);
    await event(socket, "connect");
    return socket;
  }
  const roomUpdate = (socket, check) =>
    event(socket, "room_updated", ({ room }) => check(room)).then((d) => d.room);
  const submit = (socket, payload) =>
    new Promise((resolve) => socket.emit("submit_answer", payload, resolve));

  try {
    // Host on copy A, Ada on copy B.
    const host = await client(a);
    let joined = event(host, "room_joined");
    host.emit("create_room", { questionCount: 5 });
    const code = (await joined).room.code;

    let ada = await client(b);
    let hostSees = roomUpdate(host, (r) => r.players.length === 1);
    joined = event(ada, "room_joined");
    ada.emit("join_room", { code, playerName: "Ada" });
    const adaJoin = await joined;
    await hostSees; // B's change reached A's socket

    // Ada submits on B; host starts on A; both see the game begin.
    hostSees = roomUpdate(host, (r) => r.players[0].hasSubmittedInterests);
    ada.emit("submit_interests", { interests: ["Space"] });
    await hostSees;
    const progress = event(ada, "generation_progress");
    const adaPlaying = roomUpdate(ada, (r) => r.state === "playing");
    host.emit("start_game");
    await progress; // progress from A reached B
    let room = await adaPlaying;
    assert.equal(room.questions[0].answer, "", "answer hidden while playing");

    // Ada answers on B: everyone has answered, so it reveals on both.
    const hostRevealed = roomUpdate(host, (r) => r.state === "revealing");
    const q1 = { questionIndex: 0, timerStartedAt: room.timerStartedAt, choice: "Mars", timeMs: 500 };
    assert.equal((await submit(ada, q1)).accepted, true);
    room = await hostRevealed;
    const score = room.players[0].score;
    assert.ok(score > 0);

    // Ada's phone drops and comes back on the other copy (A): same seat, same score.
    const offline = roomUpdate(host, (r) => r.players[0].connected === false);
    ada.disconnect();
    await offline;
    ada = await client(a);
    joined = event(ada, "room_joined");
    ada.emit("rejoin_room", { sessionToken: adaJoin.sessionToken });
    const back = await joined;
    assert.equal(back.playerId, adaJoin.playerId);
    assert.equal(back.room.players[0].score, score);

    // The question timer runs out with nobody answering: the ticker reveals it.
    await a.store.withRoom(code, (r) => {
      r.timerSeconds = 1;
    });
    const nextPlaying = roomUpdate(ada, (r) => r.state === "playing" && r.currentQuestion === 1);
    host.emit("next_question");
    await nextPlaying;
    await roomUpdate(ada, (r) => r.state === "revealing" && r.currentQuestion === 1);

    // Host's laptop drops for good: the room closes and Ada is told.
    const closed = event(ada, "session_expired");
    host.disconnect();
    await closed;
    assert.equal(await b.store.getRoom(code), null);

    console.log(
      "PASS two server copies: join, updates, progress, answer and reveal across copies, rejoin on the other copy keeps score, timer reveal, host grace close.",
    );
  } finally {
    for (const socket of clients) socket.disconnect();
    await a.stop();
    await b.stop();
  }
}
run().catch(async (error) => {
  console.error(error);
  process.exitCode = 1;
  if (a) await a.stop();
  if (b) await b.stop();
});
