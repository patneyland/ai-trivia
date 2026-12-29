import { io, Socket } from "socket.io-client";
import type {
  ClientToServerEvents,
  ServerToClientEvents,
  RoomJoinedPayload,
  ServerConfig,
} from "@trivia/shared";
import { SOCKET_PATH } from "@trivia/shared";

const url =
  import.meta.env.VITE_SOCKET_URL ||
  (import.meta.env.DEV ? "http://localhost:3000" : window.location.origin);

export const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io(url, {
  autoConnect: true,
  path: SOCKET_PATH,
  // Vercel only supports WebSocket; Socket.IO would otherwise start with long-polling.
  transports: ["websocket"],
  // A game is running: come back fast instead of backing off.
  reconnectionDelay: 300,
  reconnectionDelayMax: 2000,
});

/** Latest server_config, so the host screen knows whether to ask for a PIN. */
export let serverConfig: ServerConfig | null = null;
socket.on("server_config", (config) => {
  serverConfig = config;
});

const HOST_PIN_KEY = "trivia-host-pin";

/** The host PIN that last worked on this device, so the host types it once. */
export function getSavedHostPin(): string {
  try {
    return localStorage.getItem(HOST_PIN_KEY) ?? "";
  } catch {
    return "";
  }
}

export function saveHostPin(pin: string) {
  try {
    if (pin) localStorage.setItem(HOST_PIN_KEY, pin);
    else localStorage.removeItem(HOST_PIN_KEY);
  } catch {
    // private mode: the host just types it again next time
  }
}

/** Cached room_joined payload so late-mounting components can read it. */
export let pendingJoin: RoomJoinedPayload | null = null;

export function clearPendingJoin() {
  pendingJoin = null;
}

/** Set when the server says our saved game is gone, so a late-mounting Room can show it. */
export let sessionExpired = false;

// ---- Saved session: lets a phone rejoin after sleep, a network drop or a refresh ----
//
// sessionStorage is per tab, so two tabs on one laptop stay separate players and a
// refresh rejoins automatically. localStorage is the backup for a phone whose browser
// closed the tab; that path needs a tap ("Rejoin game"), never happens on its own.

export type SavedSession = { sessionToken: string; code: string };
const SESSION_KEY = "trivia-session";

function read(storage: Storage): SavedSession | null {
  try {
    const raw = storage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (typeof parsed?.sessionToken === "string" && typeof parsed?.code === "string") {
      return parsed;
    }
  } catch {
    // storage blocked or corrupt: behave as if nothing is saved
  }
  return null;
}

/** The session this tab is playing in, if any. */
export function getTabSession(): SavedSession | null {
  return read(sessionStorage);
}

/** A session left by an earlier tab on this device (needs a tap to use). */
export function getDeviceSession(): SavedSession | null {
  return read(localStorage);
}

function save(session: SavedSession) {
  const raw = JSON.stringify(session);
  try {
    sessionStorage.setItem(SESSION_KEY, raw);
    localStorage.setItem(SESSION_KEY, raw);
  } catch {
    // private mode etc.: reconnect just won't survive a refresh
  }
}

export function clearSavedSession() {
  try {
    sessionStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore
  }
}

/**
 * True once another tab took over this player. This tab then stops rejoining by itself,
 * or the two would keep stealing the seat from each other.
 */
let playingElsewhere = false;
export function setPlayingElsewhere() {
  playingElsewhere = true;
}

export function rejoin(session: SavedSession) {
  playingElsewhere = false;
  sessionExpired = false;
  socket.emit("rejoin_room", { sessionToken: session.sessionToken });
}

/** Leave the game for good (host leaving closes it for everyone). */
export function leaveRoom() {
  socket.emit("leave_room");
  clearSavedSession();
  pendingJoin = null;
}

function onRoomPage(code: string) {
  return window.location.pathname.toUpperCase() === `/ROOM/${code.toUpperCase()}`;
}

socket.on("room_joined", (payload) => {
  pendingJoin = payload;
  sessionExpired = false;
  save({ sessionToken: payload.sessionToken, code: payload.room.code });
});

socket.on("session_expired", () => {
  clearSavedSession();
  pendingJoin = null;
  sessionExpired = true;
});

// Every (re)connect gets a new socket on the server; claim our seat back.
socket.on("connect", () => {
  const session = getTabSession();
  if (session && !playingElsewhere && onRoomPage(session.code)) rejoin(session);
});
