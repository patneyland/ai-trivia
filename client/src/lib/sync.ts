import type { Room, SyncReply, SyncRequest } from "@trivia/shared";
import { awakeState } from "./awake";
import { getTabSession, rejoin, setPlayingElsewhere, socket } from "./socket";

// Keeps this device up to date and its countdown right.
//
// The server broadcasts every change, but a phone that slept or lost signal misses
// broadcasts, and its connection can be dead without the browser noticing. So the
// device asks "am I up to date?" when it wakes and every few seconds. No answer means
// the connection is dead, so it opens a new one, which rejoins the game by itself.

const POLL_MS = 4000;

type Device = {
  /** the rev on screen */
  rev: () => number;
  onRoom: (room: Room) => void;
  /** the same player is now playing in another tab */
  onReplaced: () => void;
};
let device: Device | null = null;
let checking: Promise<boolean> | null = null;

/** Server clock minus this device's clock, ms. */
let clockOffset = 0;

/** The time on the server's clock. Phone clocks can be seconds off. */
export const serverNow = () => Date.now() + clockOffset;

function learnClock(serverTime: number, roundTrip: number) {
  const offset = serverTime + roundTrip / 2 - Date.now();
  // One reading can be wrong by up to half its round trip. Only move when it proves the
  // current offset wrong, so the countdown doesn't jitter.
  if (Math.abs(offset - clockOffset) > roundTrip / 2) clockOffset = offset;
}

/** Drop a connection that stopped answering. The new one rejoins the game by itself. */
export function reconnect() {
  if (socket.connected) socket.disconnect();
  socket.connect();
}

async function check(reason: SyncRequest["reason"]): Promise<boolean> {
  if (!device) return false;
  if (!socket.connected) {
    socket.connect(); // no-op if it is already reconnecting
    return false;
  }
  const { id } = socket;
  const sentAt = performance.now();
  let reply: SyncReply;
  try {
    reply = await socket.timeout(reason === "wake" ? 2000 : 5000).emitWithAck("sync", {
      rev: device.rev(),
      clock: Date.now(),
      reason,
      awake: awakeState(),
    });
  } catch {
    if (socket.connected && socket.id === id) reconnect();
    return false;
  }
  learnClock(reply.now, performance.now() - sentAt);
  if (reply.status === "replaced") {
    setPlayingElsewhere();
    device?.onReplaced();
    return false;
  }
  if (reply.status === "unseated") {
    const session = getTabSession();
    if (session) rejoin(session);
    return false;
  }
  if (reply.room) device?.onRoom(reply.room);
  return true;
}

/** Ask the server whether this device is up to date. True if the connection works. */
function checkConnection(reason: SyncRequest["reason"]): Promise<boolean> {
  checking ??= check(reason).finally(() => (checking = null));
  return checking;
}

/** Start checking. Returns a function that stops it. */
export function startSync(current: Device): () => void {
  device = current;
  void checkConnection("join");
  const poll = window.setInterval(() => {
    if (!document.hidden) void checkConnection("poll");
  }, POLL_MS);
  const onWake = () => {
    if (!document.hidden) void checkConnection("wake");
  };
  document.addEventListener("visibilitychange", onWake);
  window.addEventListener("pageshow", onWake);
  window.addEventListener("online", onWake);
  return () => {
    device = null;
    window.clearInterval(poll);
    document.removeEventListener("visibilitychange", onWake);
    window.removeEventListener("pageshow", onWake);
    window.removeEventListener("online", onWake);
  };
}
