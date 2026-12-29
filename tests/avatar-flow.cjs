// Run after npm run build. Players set a selfie or a picked avatar; it shows to everyone.
const assert = require("node:assert/strict");
const { io: connect } = require("socket.io-client");
const { startServer } = require("./harness.cjs");
let app;

function event(socket, name, predicate = () => true) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out: ${name}`)), 3000);
    const handler = (data) => {
      if (!predicate(data)) return;
      clearTimeout(timer);
      socket.off(name, handler);
      resolve(data);
    };
    socket.on(name, handler);
  });
}

const PHOTO = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8U";

async function run() {
  app = await startServer();
  const clients = [];
  const client = async () => {
    const s = connect(app.url, { transports: ["websocket"], forceNew: true });
    clients.push(s);
    await event(s, "connect");
    return s;
  };
  const host = await client();
  const ada = await client();
  try {
    let joined = event(host, "room_joined");
    host.emit("create_room", { questionCount: 5 });
    const code = (await joined).room.code;
    joined = event(ada, "room_joined");
    ada.emit("join_room", { code, playerName: "Ada" });
    await joined;
    const adaOn = (pred) => event(host, "room_updated", ({ room }) => pred(room.players.find((p) => p.name === "Ada")));

    // Updates carry only a key; the selfie itself is fetched once.
    let seen = adaOn((p) => p?.photoKey);
    ada.emit("set_avatar", { photo: PHOTO });
    const { avatar, photo, photoKey } = (await seen).room.players.find((p) => p.name === "Ada");
    assert.equal(avatar, undefined);
    assert.equal(photo, undefined, "no picture data in room updates");
    assert.deepEqual(await host.emitWithAck("get_photos", { keys: [photoKey, "unknown"] }), { [photoKey]: PHOTO });

    seen = adaOn((p) => p?.avatar === "🦊");
    ada.emit("set_avatar", { avatar: "🦊" });
    assert.equal((await seen).room.players.find((p) => p.name === "Ada").photoKey, undefined, "avatar replaces selfie");

    seen = adaOn((p) => p && !p.avatar && !p.photoKey);
    ada.emit("set_avatar", {});
    await seen;

    for (const bad of [{ photo: "https://example.com/x.jpg" }, { photo: "data:image/jpeg;base64," + "A".repeat(50000) }, { avatar: "💩" }]) {
      const failed = event(ada, "error");
      ada.emit("set_avatar", bad);
      assert.match((await failed).message, /photo/);
    }
    console.log("PASS avatars: selfie shared, picked avatar replaces it, reset to initial, bad photo/avatar refused.");
  } finally {
    for (const s of clients) s.disconnect();
    await app.stop();
  }
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
  if (app) app.stop();
});
