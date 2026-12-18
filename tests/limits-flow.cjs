// Run after npm run build. Host PIN and spend limits against the real socket handlers.
process.env.HOST_PIN = "4321";
process.env.MAX_QUESTIONS = "8";
process.env.MAX_GAMES_PER_HOUR = "2";
process.env.MAX_ACTIVE_GENERATIONS = "1";

const assert = require("node:assert/strict");
const { createServer } = require("node:http");
const { Server } = require("socket.io");
const { io: connect } = require("socket.io-client");
const pipeline = require("../server/dist/ai/pipeline");

// Each generation waits until the test lets it finish, so we can hold a slot open.
const waiting = [];
pipeline.generateQuestions = (interests, count) =>
  new Promise((resolve) => {
    waiting.push(() =>
      resolve(
        Array.from({ length: count }, (_, index) => ({
          interest: "Space",
          subInterest: "Planets",
          text: `Question ${index + 1}`,
          options: ["Mars", "Jupiter", "Venus", "Mercury"],
          answer: "Mars",
        })),
      ),
    );
  });
const { registerSocketHandlers } = require("../server/dist/socket-handlers");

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
    const config = event(socket, "server_config");
    await event(socket, "connect");
    socket.config = await config;
    return socket;
  }
  const roomUpdate = (socket, check) =>
    event(socket, "room_updated", ({ room }) => check(room)).then((d) => d.room);
  const errorFrom = (socket) => event(socket, "error").then((e) => e.message);

  async function readyRoom(questionCount = 5) {
    const host = await client();
    const joined = event(host, "room_joined");
    host.emit("create_room", { questionCount, pin: "4321" });
    const { room } = await joined;
    const player = await client();
    const playerJoined = event(player, "room_joined");
    player.emit("join_room", { code: room.code, playerName: "Ada" });
    await playerJoined;
    player.emit("submit_interests", { interests: ["Space"] });
    await roomUpdate(host, (r) => r.players.every((p) => p.hasSubmittedInterests));
    return { host, room };
  }

  try {
    // --- Config tells the host screen to ask for a PIN ---
    const host = await client();
    assert.deepEqual(host.config, { pinRequired: true, maxQuestions: 8 });

    // --- No PIN, wrong PIN, right PIN ---
    let failed = errorFrom(host);
    host.emit("create_room", { questionCount: 5 });
    assert.match(await failed, /Enter the host PIN/);
    failed = errorFrom(host);
    host.emit("create_room", { questionCount: 5, pin: "0000" });
    assert.equal(await failed, "Wrong host PIN.");

    // Right PIN works, and an oversized game is cut down to MAX_QUESTIONS.
    let joined = event(host, "room_joined");
    host.emit("create_room", { questionCount: 30, pin: " 4321 " });
    const first = await joined;
    assert.equal(first.room.questionCount, 8, "question count capped");
    let updated = roomUpdate(host, (r) => r.timerSeconds === 20);
    host.emit("update_settings", { questionCount: 50, timerSeconds: 20 });
    assert.equal((await updated).questionCount, 8, "settings change capped too");

    // --- Only one generation at a time ---
    const a = await readyRoom();
    const b = await readyRoom();
    const generating = roomUpdate(a.host, (r) => r.state === "generating");
    a.host.emit("start_game");
    await generating;
    failed = errorFrom(b.host);
    b.host.emit("start_game");
    assert.match(await failed, /being made right now/);

    // A finishes, so B can go (second game this hour).
    const playing = roomUpdate(a.host, (r) => r.state === "playing");
    waiting.shift()();
    await playing;
    const bPlaying = roomUpdate(b.host, (r) => r.state === "playing");
    b.host.emit("start_game");
    await sleep(20);
    waiting.shift()();
    await bPlaying;

    // --- Hourly cap: a third game is refused ---
    const c = await readyRoom();
    failed = errorFrom(c.host);
    c.host.emit("start_game");
    assert.match(await failed, /game limit for the hour/);

    // --- Five wrong PINs lock the address out, even for the right PIN ---
    const guesser = await client();
    for (let i = 0; i < 5; i += 1) {
      failed = errorFrom(guesser);
      guesser.emit("create_room", { pin: `9${i}` });
      assert.equal(await failed, "Wrong host PIN.");
    }
    failed = errorFrom(guesser);
    guesser.emit("create_room", { pin: "4321" });
    assert.match(await failed, /Too many wrong PINs/);

    // Players never need the PIN.
    const player = await client();
    joined = event(player, "room_joined");
    player.emit("join_room", { code: c.room.code, playerName: "Cy" });
    await joined;

    console.log(
      "PASS config, missing/wrong/right PIN, question cap on create and settings, one generation at a time, hourly game cap, PIN lockout, players join without PIN.",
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
