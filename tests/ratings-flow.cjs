// Run after npm run build. Ratings, the durable question/generation logs, and the per-player question split.
const assert = require("node:assert/strict");
const { io: connect } = require("socket.io-client");
const pipeline = require("../server/dist/ai/pipeline");

// Per-player balance (pure): Pat typed two interests, Lauren one. Each gets half the questions.
{
  const seats = [
    { name: "Pat", interests: ["The Office", "Harry Potter"] },
    { name: "Lauren", interests: ["Crafting"] },
  ];
  const targets = Object.fromEntries(
    [...pipeline.interestTargets(seats, 10).values()].map((t) => [t.interest, t.target]),
  );
  assert.deepEqual(targets, { "The Office": 3, "Harry Potter": 2, Crafting: 5 });
  const pool = ["The Office", "Harry Potter", "Crafting"].flatMap((interest) =>
    Array.from({ length: 8 }, (_, i) => ({ interest, id: `${interest} ${i}` })),
  );
  const picked = pipeline.balanceByPlayer(pool, seats, 10);
  const count = (interest) => picked.filter((q) => q.interest === interest).length;
  assert.equal(picked.length, 10);
  assert.equal(count("Crafting"), 5);
  assert.equal(count("The Office") + count("Harry Potter"), 5);
  // Turns alternate between players.
  assert.notEqual(picked[0].interest === "Crafting", picked[1].interest === "Crafting");
  // A player whose pool runs dry: the rest is filled from what's left.
  const short = pool.filter((q) => q.interest !== "Crafting").concat(pool.filter((q) => q.interest === "Crafting").slice(0, 2));
  assert.equal(pipeline.balanceByPlayer(short, seats, 10).length, 10);
}

let seenPlayers = null;
pipeline.generateQuestions = async (interests, count, progress, options = {}) => {
  seenPlayers = options.players;
  options.onReport?.({ questions: [], reviews: [{ text: "dropped one", dropReason: "fixture" }], costUsd: 0.01, callCount: 3, durationMs: 1200 });
  return Array.from({ length: count }, (_, index) => ({
    interest: "Space",
    subInterest: "Space",
    text: `Question ${index + 1}: Which planet is red?`,
    options: ["Mars", "Jupiter", "Venus", "Mercury"],
    answer: "Mars",
  }));
};
const { startServer } = require("./harness.cjs");
let app;

function event(socket, name, predicate = () => true) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(name, handler);
      reject(new Error(`Timed out: ${name}`));
    }, 3000);
    const handler = (data) => {
      if (!predicate(data)) return;
      clearTimeout(timer);
      socket.off(name, handler);
      resolve(data);
    };
    socket.on(name, handler);
  });
}

async function run() {
  app = await startServer();
  const { url, store } = app;
  const clients = [];
  async function client() {
    const socket = connect(url, { transports: ["websocket"], forceNew: true });
    clients.push(socket);
    await event(socket, "connect");
    return socket;
  }
  const host = await client(),
    ada = await client(),
    ben = await client();
  try {
    let joined = event(host, "room_joined");
    host.emit("create_room", { questionCount: 5 });
    let room = (await joined).room;
    assert.deepEqual(room.ratings, {});
    const ids = new Map();
    for (const [socket, name, interest] of [
      [ada, "Ada", "Space"],
      [ben, "Ben", "Cats"],
    ]) {
      joined = event(socket, "room_joined");
      socket.emit("join_room", { code: room.code, playerName: name });
      ids.set(socket, (await joined).playerId);
      const ready = event(socket, "room_updated", ({ room: r }) =>
        r.players.find((p) => p.id === ids.get(socket))?.hasSubmittedInterests,
      );
      socket.emit("submit_interests", { interests: [interest] });
      await ready;
    }
    const playing = event(host, "room_updated", ({ room: r }) => r.state === "playing");
    host.emit("start_game");
    room = (await playing).room;
    assert.deepEqual(seenPlayers, [
      { name: "Ada", interests: ["Space"] },
      { name: "Ben", interests: ["Cats"] },
    ]);
    assert.equal(store.generationLog.length, 1);
    assert.equal(store.generationLog[0].reviews.length, 1);
    assert.equal(store.generationLog[0].costUsd, 0.01);

    // No rating while the question is still open.
    const closed = event(ada, "error");
    ada.emit("rate_question", { questionIndex: 0, rating: "great" });
    assert.match((await closed).message, /closed/);
    const bad = event(ada, "error");
    ada.emit("rate_question", { questionIndex: 0, rating: "amazing" });
    assert.match((await bad).message, /Invalid/);

    const submit = (socket, choice) =>
      new Promise((resolve) =>
        socket.emit(
          "submit_answer",
          { questionIndex: 0, timerStartedAt: room.timerStartedAt, choice, timeMs: 2000 },
          resolve,
        ),
      );
    await submit(ada, "Mars");
    const revealed = event(host, "room_updated", ({ room: r }) => r.state === "revealing");
    await submit(ben, "Venus");
    await revealed;

    const rated = (pred) => event(host, "room_updated", ({ room: r }) => pred(r.ratings["0"] ?? {}));
    let update = rated((r) => r[ids.get(ada)] === "great");
    ada.emit("rate_question", { questionIndex: 0, rating: "great" });
    await update;
    update = rated((r) => r[ids.get(ada)] === "okay" && r[ids.get(ben)] === "bad");
    ada.emit("rate_question", { questionIndex: 0, rating: "okay" });
    ben.emit("rate_question", { questionIndex: 0, rating: "bad" });
    await update;
    await new Promise((resolve) => setTimeout(resolve, 50));

    const gameId = store.generationLog[0].gameId;
    const row = store.questionLog.get(`${gameId}:0`);
    assert.ok(row, "question 0 logged");
    assert.equal(row.pickedBy, "Ada");
    assert.deepEqual(row.ratings, { Ada: "okay", Ben: "bad" });
    assert.equal(row.answers.Ada.correct, true);
    assert.equal(row.answers.Ada.points, scoreFor(2000, room.timerSeconds));
    assert.deepEqual(row.answers.Ben, { choice: "Venus", timeMs: 2000, correct: false, points: 0 });
    assert.equal(row.question.answer, "Mars");

    // Once the next question starts, the last one can't be rated.
    const next = event(host, "room_updated", ({ room: r }) => r.state === "playing" && r.currentQuestion === 1);
    host.emit("next_question");
    await next;
    const late = event(ben, "error");
    ben.emit("rate_question", { questionIndex: 0, rating: "great" });
    assert.match((await late).message, /closed/);

    console.log(
      "PASS per-player question split, generation log, rating only after reveal, rating changes, question log with answers/points/ratings/pick, late rating refused.",
    );
  } finally {
    for (const socket of clients) socket.disconnect();
    await app.stop();
  }
}

function scoreFor(timeMs, timerSeconds) {
  return Math.round(1000 * (1 - timeMs / (timerSeconds * 1000)));
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
  if (app) app.stop();
});
