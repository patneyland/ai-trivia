// Run after npm run build. Tests the real socket handlers with an in-process, free question fixture.
const assert = require("node:assert/strict");
const { createServer } = require("node:http");
const { Server } = require("socket.io");
const { io: connect } = require("socket.io-client");
const pipeline = require("../server/dist/ai/pipeline");
let generations = 0;
pipeline.generateQuestions = async (interests, count, progress) => {
  generations++;
  progress({
    stage: "topic_expansion",
    message: "Preparing questions",
    percent: 25,
  });
  await new Promise((resolve) => setTimeout(resolve, 80));
  if (interests.includes("Generation failure"))
    throw new Error("Fixture generation failure");
  return Array.from({ length: count }, (_, index) => ({
    interest: "Space",
    subInterest: "Our solar system",
    text: `Question ${index + 1}: Which planet is known as the red planet?`,
    options: ["Mars", "Jupiter", "Venus", "Mercury"],
    answer: "Mars",
  }));
};
const { startServer } = require("./harness.cjs");
let app;
const { getAnsweredCount } = require("../server/dist/game");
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
  if (process.argv.includes("--serve")) {
    await startServer({ port: 3000 });
    console.log("Local fixture server on port 3000. No AI calls.");
    return;
  }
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
    a = await client(),
    b = await client();
  try {
    let joined = event(host, "room_joined");
    host.emit("create_room", {});
    let room = (await joined).room;
    assert.equal(room.questionCount, 10);
    joined = event(host, "room_joined");
    host.emit("create_room", { questionCount: 5 });
    room = (await joined).room;
    assert.equal(room.questionCount, 5);
    const ids = new Map();
    for (const [socket, name] of [
      [a, "Ada"],
      [b, "Ben"],
    ]) {
      joined = event(socket, "room_joined");
      socket.emit("join_room", { code: room.code, playerName: name });
      ids.set(socket, (await joined).playerId);
    }
    const invalid = event(a, "error");
    a.emit("submit_interests", { interests: ["   "] });
    assert.match((await invalid).message, /Invalid/);
    for (const socket of [a, b]) {
      const ready = event(
        socket,
        "room_updated",
        ({ room: r }) =>
          r.players.find((p) => p.id === ids.get(socket))?.hasSubmittedInterests,
      );
      socket.emit("submit_interests", { interests: [" Space "] });
      const state = (await ready).room;
      assert.deepEqual(
        state.players.find((p) => p.id === ids.get(socket)).interests,
        ["Space"],
      );
    }
    let playing = event(
      host,
      "room_updated",
      ({ room: r }) => r.state === "playing",
    );
    host.emit("start_game");
    host.emit("start_game");
    room = (await playing).room;
    assert.equal(generations, 1);
    assert.equal(room.questions.length, 5);
    assert.equal(room.questions[0].answer, "");
    assert.deepEqual(room.answers, {});
    const submit = (socket, payload) =>
      new Promise((resolve) => socket.emit("submit_answer", payload, resolve));
    const payload = {
      questionIndex: 0,
      timerStartedAt: room.timerStartedAt,
      choice: "Mars",
    };
    assert.equal(
      (await submit(a, { ...payload, choice: "Not an option" })).canRetry,
      true,
    );
    assert.deepEqual(await submit(a, payload), {
      accepted: true,
      choice: "Mars",
    });
    // Changing your mind before everyone is in: allowed, still one answer.
    assert.deepEqual(await submit(a, { ...payload, choice: "Venus" }), {
      accepted: true,
      choice: "Venus",
    });
    assert.equal((await store.getRoom(room.code)).answers["0"][Object.keys((await store.getRoom(room.code)).answers["0"])[0]].choice, "Venus");
    assert.deepEqual(await submit(a, payload), { accepted: true, choice: "Mars" });
    // Same choice again (a retry) keeps the original time. The server measures it; a
    // time sent by the phone is ignored.
    const savedTime = async () => Object.values((await store.getRoom(room.code)).answers["0"])[0].timeMs;
    const firstTime = await savedTime();
    assert.ok(firstTime >= 0 && firstTime < 2000, `measured by the server: ${firstTime}`);
    await new Promise((resolve) => setTimeout(resolve, 30));
    assert.deepEqual(await submit(a, { ...payload, timeMs: 9999 }), { accepted: true, choice: "Mars" });
    assert.equal(await savedTime(), firstTime);
    let revealed = event(
      host,
      "room_updated",
      ({ room: r }) => r.state === "revealing",
    );
    assert.equal((await submit(b, payload)).accepted, true);
    room = (await revealed).room;
    assert.equal(room.questions[0].answer, "Mars");
    assert.equal(room.answeredCount, 2);
    // Both got it right: a streak of one each.
    assert.deepEqual(room.players.map((p) => [p.streak, p.bestStreak]), [[1, 1], [1, 1]]);
    const firstScore = room.players[0].score;
    assert.deepEqual(await submit(a, payload), {
      accepted: true,
      choice: "Mars",
    });
    // After the reveal answers are locked: a change is refused, the original stands.
    assert.deepEqual(await submit(a, { ...payload, choice: "Venus" }), { accepted: true, choice: "Mars" });
    assert.equal((await store.getRoom(room.code)).players[0].score, firstScore);
    playing = event(
      host,
      "room_updated",
      ({ room: r }) => r.state === "playing",
    );
    host.emit("next_question");
    room = (await playing).room;
    assert.equal((await submit(a, payload)).accepted, false);
    assert.equal(getAnsweredCount(await store.getRoom(room.code)), 0);
    // Exercise the actual timer callback with a shorter test-only duration.
    // Rooms are data now: shorten the timer in the store, the ticker does the rest.
    await store.withRoom(room.code, (r) => { r.timerSeconds = 0.02; });
    // Return to reveal then next question so the production handler owns this short timer.
    revealed = event(
      host,
      "room_updated",
      ({ room: r }) => r.state === "revealing",
    );
    host.emit("reveal_answer");
    await revealed;
    playing = event(
      host,
      "room_updated",
      ({ room: r }) => r.state === "playing",
    );
    host.emit("next_question");
    await playing;
    revealed = event(
      host,
      "room_updated",
      ({ room: r }) => r.state === "revealing",
    );
    room = (await revealed).room;
    assert.equal(room.currentQuestion, 2);
    assert.equal(room.answeredCount, 0);
    await store.withRoom(room.code, (r) => { r.timerSeconds = 20; });
    for (let index = 3; index < 5; index++) {
      playing = event(
        host,
        "room_updated",
        ({ room: r }) => r.state === "playing",
      );
      host.emit("next_question");
      await playing;
      revealed = event(
        host,
        "room_updated",
        ({ room: r }) => r.state === "revealing",
      );
      host.emit("reveal_answer");
      await revealed;
    }
    let results = event(
      host,
      "room_updated",
      ({ room: r }) => r.state === "results",
    );
    host.emit("next_question");
    await results;
    let lobby = event(
      host,
      "room_updated",
      ({ room: r }) => r.state === "lobby",
    );
    host.emit("collect_interests");
    room = (await lobby).room;
    assert.equal(room.currentQuestion, 0);
    assert.deepEqual(room.answers, {});
    assert.ok(
      room.players.every(
        (p) =>
          !p.hasSubmittedInterests && p.score === 0 && p.interests.length === 0,
      ),
    );
    console.log(
      "PASS defaults, custom count, trimmed interests, duplicate generation guard, hidden answers, accepted/duplicate/rejected/stale submissions, scoring once, last-player reveal, timeout, manual progression, final results and replay.",
    );
  } finally {
    for (const socket of clients) socket.disconnect();
    await app.stop();
  }
}
run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
  if (app) app.stop();
});
