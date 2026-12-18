// Run after npm run build. A phone's connection drops mid-question and comes straight
// back (Vercel recycling a WebSocket, a network blip), sending its answer the moment
// it reconnects. Nobody should notice: no "offline", no early reveal, answer counts.
process.env.BLIP_MS = "2000";

const assert = require("node:assert/strict");
const { io: connect } = require("socket.io-client");
const pipeline = require("../server/dist/ai/pipeline");
pipeline.generateQuestions = async (interests, count) =>
  Array.from({ length: count }, (_, index) => ({
    interest: "Space",
    subInterest: "Planets",
    text: `Question ${index + 1}`,
    options: ["Mars", "Jupiter", "Venus", "Mercury"],
    answer: "Mars",
  }));
const { startServer } = require("./harness.cjs");

function event(socket, name, predicate = () => true, ms = 4000) {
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

let app;
async function run() {
  app = await startServer();
  const clients = [];
  async function client() {
    const socket = connect(app.url, { transports: ["websocket"], forceNew: true });
    clients.push(socket);
    await event(socket, "connect");
    return socket;
  }
  const roomUpdate = (socket, check) =>
    event(socket, "room_updated", ({ room }) => check(room)).then((d) => d.room);
  const submit = (socket, payload) =>
    new Promise((resolve) => socket.emit("submit_answer", payload, resolve));

  try {
    const host = await client();
    let joined = event(host, "room_joined");
    host.emit("create_room", { questionCount: 5 });
    const code = (await joined).room.code;
    const players = {};
    for (const name of ["Ada", "Ben"]) {
      const socket = await client();
      joined = event(socket, "room_joined");
      socket.emit("join_room", { code, playerName: name });
      players[name] = { socket, join: await joined };
      socket.emit("submit_interests", { interests: ["Space"] });
    }
    await roomUpdate(host, (r) => r.players.every((p) => p.hasSubmittedInterests));
    const playing = roomUpdate(host, (r) => r.state === "playing");
    host.emit("start_game");
    let room = await playing;
    const answer = { questionIndex: 0, timerStartedAt: room.timerStartedAt, choice: "Mars", timeMs: 900 };

    // Watch everything the TV sees from here on.
    const seen = [];
    host.on("room_updated", ({ room: r }) => seen.push(r));

    // Ben answers. Ada, the last one left, has her connection recycled.
    assert.equal((await submit(players.Ben.socket, answer)).accepted, true);
    players.Ada.socket.disconnect();
    await new Promise((resolve) => setTimeout(resolve, 300));

    // She's back: rejoin and the answer she tapped go out together, answer right behind.
    const ada = await client();
    const back = event(ada, "room_joined");
    const revealed = roomUpdate(host, (r) => r.state === "revealing");
    ada.emit("rejoin_room", { sessionToken: players.Ada.join.sessionToken });
    const result = await submit(ada, answer);
    await back;
    assert.deepEqual(result, { accepted: true, choice: "Mars" }, "answer sent on reconnect counts");
    room = await revealed;

    const adaId = players.Ada.join.playerId;
    assert.ok(room.players.find((p) => p.id === adaId).score > 0, "Ada scored");
    assert.ok(
      seen.every((r) => r.players.find((p) => p.id === adaId).connected),
      "the TV never showed Ada as offline",
    );
    const firstReveal = seen.findIndex((r) => r.state === "revealing");
    assert.ok(
      seen.slice(0, firstReveal).every((r) => r.state === "playing"),
      "no early reveal while Ada was reconnecting",
    );

    // A drop that lasts longer than the window does show, so the host isn't left guessing.
    const offline = roomUpdate(host, (r) => r.players.some((p) => p.id === players.Ben.join.playerId && !p.connected));
    players.Ben.socket.disconnect();
    await offline;

    console.log(
      "PASS quick reconnect mid-question: answer sent on reconnect counts, TV never shows offline, no early reveal; long drop still shows offline.",
    );
  } finally {
    for (const socket of clients) socket.disconnect();
    await app.stop();
  }
}
run().catch(async (error) => {
  console.error(error);
  process.exitCode = 1;
  if (app) await app.stop();
});
