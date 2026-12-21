// Run after npm run build. Host picks seconds per question: 20 to 60 in 5-second steps.
const assert = require("node:assert/strict");
const { io: connect } = require("socket.io-client");
const { startServer } = require("./harness.cjs");
let app;

function event(socket, name) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out: ${name}`)), 3000);
    socket.once(name, (data) => {
      clearTimeout(timer);
      resolve(data);
    });
  });
}

async function run() {
  app = await startServer();
  const socket = connect(app.url, { transports: ["websocket"], forceNew: true });
  try {
    await event(socket, "connect");
    let joined = event(socket, "room_joined");
    socket.emit("create_room", { questionCount: 5 });
    assert.equal((await joined).room.timerSeconds, 20, "default stays 20");

    joined = event(socket, "room_joined");
    socket.emit("create_room", { questionCount: 5, timerSeconds: 35 });
    assert.equal((await joined).room.timerSeconds, 35);

    for (const bad of [15, 33, 65]) {
      const failed = event(socket, "error");
      socket.emit("create_room", { questionCount: 5, timerSeconds: bad });
      assert.match((await failed).message, /Invalid/, `${bad}s refused`);
    }

    const updated = event(socket, "room_updated");
    socket.emit("update_settings", { questionCount: 5, timerSeconds: 60 });
    assert.equal((await updated).room.timerSeconds, 60);

    console.log("PASS timer: default 20s, 35s on create, 15/33/65 refused, 60s via settings.");
  } finally {
    socket.disconnect();
    await app.stop();
  }
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
  if (app) app.stop();
});
