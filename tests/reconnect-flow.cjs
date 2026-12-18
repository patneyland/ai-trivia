// Run after npm run build. Phone sleep / refresh / leave scenarios against the real socket handlers.
// Short grace periods so the "stayed away too long" paths run in milliseconds.
process.env.PLAYER_GRACE_MS = "300";
process.env.HOST_GRACE_MS = "500";

const assert = require("node:assert/strict");
const { createServer } = require("node:http");
const { Server } = require("socket.io");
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
const { registerSocketHandlers } = require("../server/dist/socket-handlers");
const manager = require("../server/dist/room-manager");

const server = createServer();
const io = new Server(server, { cors: { origin: true } });
io.on("connection", (socket) => registerSocketHandlers(io, socket));

function event(socket, name, predicate = () => true, ms = 3000) {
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
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function run() {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  const clients = [];
  async function client() {
    const socket = connect(url, { transports: ["websocket"], forceNew: true });
    clients.push(socket);
    await event(socket, "connect");
    return socket;
  }
  const submit = (socket, payload) =>
    new Promise((resolve) => socket.emit("submit_answer", payload, resolve));
  const roomUpdate = (socket, check) =>
    event(socket, "room_updated", ({ room }) => check(room)).then((d) => d.room);
  const live = (code) => manager.getRoomByCode(code);

  try {
    // --- Set up: host + Ada + Ben, game running ---
    let host = await client();
    let joined = event(host, "room_joined");
    host.emit("create_room", { questionCount: 5 });
    const hostJoin = await joined;
    const code = hostJoin.room.code;
    assert.ok(hostJoin.sessionToken, "host gets a session token");
    assert.equal(hostJoin.room.hostConnected, true);

    let ada = await client();
    joined = event(ada, "room_joined");
    ada.emit("join_room", { code, playerName: "Ada" });
    const adaJoin = await joined;
    const ben = await client();
    joined = event(ben, "room_joined");
    ben.emit("join_room", { code, playerName: "Ben" });
    const benJoin = await joined;
    assert.notEqual(adaJoin.playerId, ada.id, "player id is not the socket id");

    for (const socket of [ada, ben]) socket.emit("submit_interests", { interests: ["Space"] });
    await roomUpdate(host, (r) => r.players.every((p) => p.hasSubmittedInterests));
    let room;
    let playing = roomUpdate(host, (r) => r.state === "playing");
    host.emit("start_game");
    room = await playing;

    // Ada answers question 1 correctly, scoring points.
    const q1 = { questionIndex: 0, timerStartedAt: room.timerStartedAt, choice: "Mars", timeMs: 500 };
    assert.equal((await submit(ada, q1)).accepted, true);

    // --- 1. Ada's phone sleeps mid-question: she stays, marked offline ---
    let update = roomUpdate(host, (r) => r.players.some((p) => p.id === adaJoin.playerId && !p.connected));
    ada.disconnect();
    room = await update;
    assert.equal(room.players.length, 2, "Ada keeps her seat");
    assert.equal(room.state, "playing");

    // Ben answers: everyone still here has answered, so it reveals without waiting out the timer.
    update = roomUpdate(host, (r) => r.state === "revealing");
    assert.equal((await submit(ben, q1)).accepted, true);
    room = await update;
    const adaScore = room.players.find((p) => p.id === adaJoin.playerId).score;
    assert.ok(adaScore > 0, "Ada's answer before sleeping still scored");

    // --- 2. Ada's phone wakes up: new socket, same player, same score ---
    ada = await client();
    joined = event(ada, "room_joined");
    ada.emit("rejoin_room", { sessionToken: adaJoin.sessionToken });
    const adaBack = await joined;
    assert.equal(adaBack.playerId, adaJoin.playerId, "same player after rejoin");
    const meNow = adaBack.room.players.find((p) => p.id === adaJoin.playerId);
    assert.equal(meNow.connected, true);
    assert.equal(meNow.score, adaScore, "score survived the reconnect");
    assert.equal(adaBack.room.players.length, 2, "no duplicate player");

    // She gets live updates again and can answer the next question.
    playing = roomUpdate(ada, (r) => r.state === "playing" && r.currentQuestion === 1);
    host.emit("next_question");
    room = await playing;
    const q2 = { questionIndex: 1, timerStartedAt: room.timerStartedAt, choice: "Mars", timeMs: 500 };
    assert.equal((await submit(ada, q2)).accepted, true);

    // --- 3. Bad or stale token is refused ---
    const stranger = await client();
    const expired = event(stranger, "session_expired");
    stranger.emit("rejoin_room", { sessionToken: "not-a-real-token" });
    await expired;

    // --- 4. Host laptop sleeps: room survives, players are told, host comes back ---
    update = roomUpdate(ben, (r) => r.hostConnected === false);
    host.disconnect();
    room = await update;
    assert.ok(live(code), "room still exists while host is away");
    host = await client();
    joined = event(host, "room_joined");
    host.emit("rejoin_room", { sessionToken: hostJoin.sessionToken });
    const hostBack = await joined;
    assert.equal(hostBack.playerId, hostJoin.playerId);
    assert.equal(hostBack.room.hostConnected, true);
    // Host controls still work after rejoining.
    update = roomUpdate(ben, (r) => r.state === "revealing");
    host.emit("reveal_answer");
    await update;

    // --- 5. Ben stays away past the grace period: removed for good ---
    update = roomUpdate(host, (r) => !r.players.some((p) => p.id === benJoin.playerId), );
    ben.disconnect();
    room = await update;
    assert.equal(room.players.length, 1);
    const benAgain = await client();
    const benExpired = event(benAgain, "session_expired");
    benAgain.emit("rejoin_room", { sessionToken: benJoin.sessionToken });
    await benExpired;

    // --- 6. Leaving on purpose removes you right away ---
    const cy = await client();
    joined = event(cy, "room_joined");
    cy.emit("join_room", { code, playerName: "Cy" });
    const cyJoin = await joined;
    update = roomUpdate(host, (r) => !r.players.some((p) => p.id === cyJoin.playerId));
    cy.emit("leave_room");
    await update;

    // --- 7. Joining a new room leaves the old one (no ghost player) ---
    const host2 = await client();
    joined = event(host2, "room_joined");
    host2.emit("create_room", {});
    const code2 = (await joined).room.code;
    update = roomUpdate(host, (r) => r.players.length === 0);
    joined = event(ada, "room_joined");
    ada.emit("join_room", { code: code2, playerName: "Ada" });
    await joined;
    await update;
    assert.equal(live(code2).players.length, 1);

    // --- 8. Host stays away past the grace period: room closes, players told ---
    const closed = event(ada, "session_expired", () => true, 3000);
    host2.disconnect();
    await closed;
    await sleep(50);
    assert.equal(live(code2), null, "room deleted after host grace");

    // --- 9. Host ends the game on purpose: closes immediately ---
    const benExpiredAgain = await client();
    joined = event(benExpiredAgain, "room_joined");
    benExpiredAgain.emit("join_room", { code, playerName: "Ben" });
    await joined;
    const ended = event(benExpiredAgain, "session_expired");
    host.emit("leave_room");
    await ended;
    assert.equal(live(code), null);

    console.log(
      "PASS sleep keeps seat, early reveal without the sleeper, rejoin keeps id and score, bad token refused, host away and back, grace removal, explicit leave, no ghost on new join, host grace closes room, host ends game.",
    );
  } finally {
    for (const socket of clients) socket.disconnect();
    await new Promise((resolve) => io.close(resolve));
    server.close();
  }
}
run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
  io.close();
  server.close();
});
