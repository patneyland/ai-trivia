// Run after npm run build. Ten phones with selfies play while things go wrong: missed
// updates, dead connections, a second tab. Every phone must end up on the right question.
process.env.PLAYER_GRACE_MS = "5000";
process.env.HOST_GRACE_MS = "5000";

const assert = require("node:assert/strict");
const { io: connect } = require("socket.io-client");
const pipeline = require("../server/dist/ai/pipeline");
let finishGenerating;
pipeline.generateQuestions = async (interests, count) => {
  await new Promise((resolve) => (finishGenerating = resolve));
  return Array.from({ length: count }, (_, index) => ({
    interest: "Space",
    subInterest: "Planets",
    text: `Question ${index + 1}`,
    options: ["Mars", "Jupiter", "Venus", "Mercury"],
    answer: "Mars",
    story: "A long story behind the answer. ".repeat(8),
  }));
};
const { startServer } = require("./harness.cjs");

// Collect the connection log instead of printing it.
const logged = [];
const print = console.log;
console.log = (line) => {
  if (typeof line === "string" && line.startsWith("{")) logged.push(JSON.parse(line));
  else print(line);
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(what, check, ms = 5000) {
  const end = Date.now() + ms;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > end) throw new Error(`Timed out: ${what}`);
    await sleep(15);
  }
}

let app;
/** A phone (or the TV) that keeps the newest room it was sent, as the real client does. */
async function device() {
  const d = { room: null, revs: [], bytes: 0 };
  const show = (room) => {
    d.revs.push(room.rev);
    if (!d.room || room.rev >= d.room.rev) d.room = room;
  };
  d.connect = async () => {
    d.socket = connect(app.url, { transports: ["websocket"], forceNew: true, reconnection: false });
    d.socket.on("room_joined", ({ room, playerId, sessionToken }) => {
      Object.assign(d, { playerId, sessionToken });
      show(room);
    });
    d.socket.on("room_updated", ({ room }) => {
      d.bytes = Math.max(d.bytes, JSON.stringify(room).length);
      show(room);
    });
    await new Promise((resolve) => d.socket.once("connect", resolve));
  };
  d.sync = async (extra = {}) => {
    const reply = await d.socket.timeout(2000).emitWithAck("sync", {
      rev: d.room?.rev ?? 0,
      clock: Date.now(),
      reason: "poll",
      awake: "off",
      ...extra,
    });
    if (reply.room) show(reply.room);
    return reply;
  };
  d.answer = (choice, extra = {}) =>
    d.socket.timeout(2000).emitWithAck("submit_answer", {
      questionIndex: d.room.currentQuestion,
      timerStartedAt: d.room.timerStartedAt,
      choice,
      ...extra,
    });
  await d.connect();
  return d;
}

async function run() {
  app = await startServer();
  const { store, io } = app;
  const all = [];
  try {
    const tv = await device();
    all.push(tv);
    tv.socket.emit("create_room", { questionCount: 5 });
    const { code } = await until("room", () => tv.room);
    const phones = [];
    for (let i = 0; i < 10; i += 1) {
      const phone = await device();
      phones.push(phone);
      all.push(phone);
      phone.socket.emit("join_room", { code, playerName: `Player ${i + 1}` });
      await until("joined", () => phone.room);
      const photo = `data:image/jpeg;base64,${String(i).repeat(6000)}`;
      phone.socket.emit("set_avatar", { photo });
      phone.socket.emit("submit_interests", { interests: ["Space"] });
    }
    await until("all ready", () => tv.room.players.filter((p) => p.hasSubmittedInterests && p.photoKey).length === 10);

    // --- Selfies come once, on request ---
    const keys = tv.room.players.map((p) => p.photoKey);
    const photos = await tv.socket.emitWithAck("get_photos", { keys });
    assert.equal(Object.keys(photos).length, 10);

    // --- Checks are answered while the AI writes the quiz ---
    tv.socket.emit("start_game");
    await until("generating", () => tv.room.state === "generating" && finishGenerating);
    assert.equal((await tv.sync()).status, "ok");
    finishGenerating();
    await until("playing", () => all.every((d) => d.room.state === "playing"));

    // --- Upcoming questions stay on the server ---
    assert.equal(phones[0].room.questions.length, 5);
    assert.equal(phones[0].room.questions[0].text, "Question 1");
    assert.equal(phones[0].room.questions[1].text, undefined, "upcoming questions stay secret");

    // --- Wrong phone clocks and made-up times change nothing ---
    await sleep(250);
    for (const [i, phone] of phones.entries()) {
      const result = await phone.answer("Mars", { timeMs: i % 2 ? 0 : 19000 });
      assert.equal(result.accepted, true);
    }
    await until("reveal", () => all.every((d) => d.room.state === "revealing"));
    // (A stuck answer counts from the tap; covered below.)
    const times = Object.values(tv.room.answers["0"]).map((a) => a.timeMs);
    assert.ok(times.every((t) => t >= 240 && t < 3000), `real answer times: ${times}`);
    const skewed = await phones[0].sync({ clock: Date.now() - 9000, reason: "wake" });
    assert.ok(Math.abs(skewed.now - Date.now()) < 500, "server clock for the countdown");

    // --- Phones 1 to 3 miss the next question's broadcast ---
    const missing = phones.slice(0, 3);
    for (const phone of missing) await io.in(phone.socket.id).socketsLeave(code);
    await sleep(50);
    tv.socket.emit("next_question");
    await until("others on question 2", () => phones.slice(3).every((d) => d.room.currentQuestion === 1));
    await sleep(100);
    for (const phone of missing) {
      assert.equal(phone.room.currentQuestion, 0, "stuck on the old question");
      await phone.sync({ reason: "wake" });
      assert.equal(phone.room.currentQuestion, 1, "one check brings it up to date");
      assert.equal(phone.room.state, "playing");
      assert.equal((await phone.answer("Mars")).accepted, true, "and it can answer");
    }

    // --- Phones 4 and 5 are dead without knowing it, come back on a new connection ---
    for (const phone of phones.slice(3, 5)) {
      const old = phone.socket;
      await phone.connect();
      assert.equal((await phone.sync()).status, "unseated", "told to rejoin");
      phone.socket.emit("rejoin_room", { sessionToken: phone.sessionToken });
      await until("seat back", async () => (await phone.sync()).status === "ok");
      // The old connection is told it was replaced, so an old tab can say so.
      const oldReply = await old.emitWithAck("sync", { rev: 0, clock: Date.now(), reason: "poll", awake: "off" });
      assert.equal(oldReply.status, "replaced");
      assert.equal(oldReply.room, undefined);
      old.disconnect();
      assert.equal((await phone.answer("Mars")).accepted, true);
    }

    // --- An answer held up by a bad connection counts from the tap ---
    await sleep(300);
    await phones[8].answer("Venus", { waitedMs: 250 });
    await phones[9].answer("Venus");
    const saved = (await store.getRoom(code)).answers["1"];
    const gap = saved[phones[9].playerId].timeMs - saved[phones[8].playerId].timeMs;
    assert.ok(gap >= 240 && gap < 600, `held answer credited: ${gap}`);

    // --- Phone 6 drops for good mid-question: the rest still get the reveal ---
    phones[5].socket.disconnect();
    for (const phone of phones.slice(6, 8)) assert.equal((await phone.answer("Venus")).accepted, true);
    await until("reveal without the lost phone", () => tv.room.state === "revealing");
    assert.equal(tv.room.players.length, 10, "their seat is kept");
    await until("everyone sees the reveal", async () => {
      const here = phones.filter((d) => d !== phones[5]);
      await Promise.all(here.map((d) => d.sync()));
      return here.every((d) => d.room.state === "revealing" && d.room.rev === tv.room.rev);
    });

    // --- Updates stay small enough for a Postgres notification (8000 bytes) ---
    const biggest = Math.max(...all.map((d) => d.bytes));
    assert.ok(biggest < 7000, `biggest update: ${biggest} bytes`);
    assert.equal((await store.getRoom(code)).rev, tv.room.rev);

    // --- The connection log tells the story, without names or session secrets ---
    const events = (name) => logged.filter((line) => line.event === name);
    assert.ok(events("player_disconnected").some((line) => line.seat === 6 && line.reason));
    assert.deepEqual([...new Set(events("player_rejoined").map((line) => line.seat))], [4, 5]);
    assert.ok(events("device_sync").some((line) => line.seat === 1 && line.clockOffMs < -8000));
    assert.ok(events("device_sync").some((line) => line.seat === 2 && line.behind > 0));
    const text = JSON.stringify(logged);
    assert.ok(!text.includes("Player "), "no names logged");
    assert.ok(!phones.some((d) => text.includes(d.sessionToken)), "no session secrets logged");

    console.log(
      `PASS game night: 10 phones, server-timed answers, missed updates caught up, dead connections and second tabs handled, lost phone doesn't block, biggest update ${biggest} bytes, connection log.`,
    );
  } finally {
    for (const d of all) d.socket.disconnect();
    await app.stop();
  }
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
  if (app) app.stop();
});
