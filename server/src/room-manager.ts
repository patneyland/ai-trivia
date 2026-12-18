import { randomBytes, randomUUID } from "crypto";
import { Room, Player, Question } from "@trivia/shared";

const rooms = new Map<string, Room>();
const playerToRoom = new Map<string, string>();
const roomTimers = new Map<string, NodeJS.Timeout>();

// Players have a stable id that survives reconnects; sockets come and go.
const socketToPlayer = new Map<string, string>();
const playerToSocket = new Map<string, string>();
// Secret token kept on the device -> player id. Lets a phone rejoin after sleep or refresh.
const sessions = new Map<string, string>();
const playerToSession = new Map<string, string>();
// Pending removal of a disconnected player (or room, for the host).
const graceTimers = new Map<string, NodeJS.Timeout>();

export const PLAYER_GRACE_MS = Number(process.env.PLAYER_GRACE_MS) || 2 * 60_000;
export const HOST_GRACE_MS = Number(process.env.HOST_GRACE_MS) || 5 * 60_000;

const ROOM_CODE_LENGTH = 6;

const DEFAULTS = {
  questionCount: 10,
  timerSeconds: 20,
} as const;

function randomCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  let code = "";
  for (let i = 0; i < ROOM_CODE_LENGTH; i += 1) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return code;
}

function createPlayer(id: string, name: string): Player {
  return {
    id,
    name,
    score: 0,
    interests: [],
    isHost: false,
    hasSubmittedInterests: false,
    connected: true,
  };
}

export function newPlayerId(): string {
  return randomUUID();
}

export function createSession(playerId: string): string {
  const existing = playerToSession.get(playerId);
  if (existing) return existing;
  const token = randomBytes(24).toString("base64url");
  sessions.set(token, playerId);
  playerToSession.set(playerId, token);
  return token;
}

export function getPlayerIdForSession(token: string): string | null {
  return sessions.get(token) ?? null;
}

function forgetPlayer(playerId: string): void {
  playerToRoom.delete(playerId);
  const token = playerToSession.get(playerId);
  if (token) sessions.delete(token);
  playerToSession.delete(playerId);
  cancelGrace(playerId);
  const socketId = playerToSocket.get(playerId);
  if (socketId) socketToPlayer.delete(socketId);
  playerToSocket.delete(playerId);
}

/** Point this socket at a player. Returns the socket the player was on before, if different. */
export function bindSocket(socketId: string, playerId: string): string | null {
  const previousPlayer = socketToPlayer.get(socketId);
  if (previousPlayer && previousPlayer !== playerId) {
    playerToSocket.delete(previousPlayer);
  }
  const previousSocket = playerToSocket.get(playerId) ?? null;
  if (previousSocket && previousSocket !== socketId) {
    socketToPlayer.delete(previousSocket);
  }
  socketToPlayer.set(socketId, playerId);
  playerToSocket.set(playerId, socketId);
  return previousSocket && previousSocket !== socketId ? previousSocket : null;
}

/** Forget this socket. Returns the player id only if this was that player's current socket. */
export function unbindSocket(socketId: string): string | null {
  const playerId = socketToPlayer.get(socketId);
  socketToPlayer.delete(socketId);
  if (!playerId || playerToSocket.get(playerId) !== socketId) return null;
  playerToSocket.delete(playerId);
  return playerId;
}

export function getPlayerIdForSocket(socketId: string): string | null {
  return socketToPlayer.get(socketId) ?? null;
}

export function scheduleGrace(playerId: string, ms: number, onExpire: () => void): void {
  cancelGrace(playerId);
  const timer = setTimeout(() => {
    graceTimers.delete(playerId);
    onExpire();
  }, ms);
  timer.unref(); // the HTTP server keeps the process alive; this alone shouldn't
  graceTimers.set(playerId, timer);
}

export function cancelGrace(playerId: string): void {
  const timer = graceTimers.get(playerId);
  if (timer) clearTimeout(timer);
  graceTimers.delete(playerId);
}

export function setPlayerConnected(room: Room, playerId: string, connected: boolean): void {
  if (room.hostId === playerId) {
    room.hostConnected = connected;
    return;
  }
  const player = room.players.find((item) => item.id === playerId);
  if (player) player.connected = connected;
}

/** Close a room and forget everyone in it. */
export function deleteRoom(code: string): void {
  const room = rooms.get(code);
  clearTimer(code);
  if (!room) return;
  [room.hostId, ...room.players.map((player) => player.id)].forEach(forgetPlayer);
  rooms.delete(code);
}

export function createRoom(playerId: string): Room {
  let code = randomCode();
  while (rooms.has(code)) {
    code = randomCode();
  }

  const room: Room = {
    code,
    hostId: playerId,
    hostConnected: true,
    state: "lobby",
    players: [],
    questions: [],
    currentQuestion: 0,
    questionCount: DEFAULTS.questionCount,
    timerSeconds: DEFAULTS.timerSeconds,
    timerStartedAt: 0,
    answeredCount: 0,
    answers: {},
  };

  rooms.set(code, room);
  playerToRoom.set(playerId, code);
  return room;
}

export function joinRoom(
  code: string,
  playerId: string,
  playerName: string
): Room | null {
  const room = rooms.get(code);
  if (!room) return null;

  if (room.players.some((player) => player.id === playerId)) {
    return room;
  }

  const player = createPlayer(playerId, playerName);
  room.players.push(player);
  playerToRoom.set(playerId, code);
  return room;
}

export function getRoomByCode(code: string): Room | null {
  return rooms.get(code) ?? null;
}

export function getRoomForPlayer(playerId: string): Room | null {
  const code = playerToRoom.get(playerId);
  if (!code) return null;
  return rooms.get(code) ?? null;
}

export function updateSettings(
  room: Room,
  updates: { questionCount?: number; timerSeconds?: number }
): Room {
  if (typeof updates.questionCount === "number") {
    room.questionCount = updates.questionCount;
  }
  if (typeof updates.timerSeconds === "number") {
    room.timerSeconds = updates.timerSeconds;
  }
  return room;
}

export function setRoomState(room: Room, state: Room["state"]): Room {
  room.state = state;
  return room;
}

export function setRoomQuestions(room: Room, questions: Question[]): Room {
  room.questions = questions;
  room.currentQuestion = 0;
  room.answers = {};
  room.timerStartedAt = 0;
  room.answeredCount = 0;
  return room;
}

export function recordAnswer(
  room: Room,
  questionIndex: number,
  playerId: string,
  payload: { choice: string; timeMs: number }
): void {
  const key = String(questionIndex);
  if (!room.answers[key]) {
    room.answers[key] = {};
  }
  room.answers[key][playerId] = payload;
}

/** Remove a player for good. Removing the host closes the room (returns null). */
export function removePlayer(playerId: string): Room | null {
  const code = playerToRoom.get(playerId);
  const room = code ? rooms.get(code) : undefined;
  if (!room) {
    forgetPlayer(playerId);
    return null;
  }

  if (room.hostId === playerId) {
    deleteRoom(room.code);
    return null;
  }

  forgetPlayer(playerId);
  room.players = room.players.filter((player) => player.id !== playerId);
  return room;
}

export function resetForNewRound(room: Room): Room {
  clearTimer(room.code);
  room.state = "lobby";
  room.questions = [];
  room.currentQuestion = 0;
  room.answers = {};
  room.timerStartedAt = 0;
  room.answeredCount = 0;
  room.players = room.players.map((player) => ({
    ...player,
    score: 0,
    interests: [],
    hasSubmittedInterests: false,
  }));
  return room;
}

export function clearInterests(room: Room): void {
  room.players.forEach((player) => {
    player.interests = [];
    player.hasSubmittedInterests = false;
  });
}

export function setPlayerInterests(
  room: Room,
  playerId: string,
  interests: string[]
): void {
  const player = room.players.find((item) => item.id === playerId);
  if (!player) return;
  player.interests = interests;
  player.hasSubmittedInterests = true;
}

export function advanceQuestion(room: Room): Room {
  room.currentQuestion += 1;
  return room;
}

// Players whose phones are away don't hold up the game.
function connectedPlayers(room: Room): Player[] {
  return room.players.filter((player) => player.connected);
}

export function allPlayersSubmitted(room: Room): boolean {
  const players = connectedPlayers(room);
  if (players.length === 0) return false;
  return players.every((player) => player.hasSubmittedInterests);
}

export function allPlayersAnswered(room: Room): boolean {
  const players = connectedPlayers(room);
  if (players.length === 0) return false;
  const key = String(room.currentQuestion);
  const answered = room.answers[key] ?? {};
  return players.every((player) => player.id in answered);
}

export function getAnsweredCount(room: Room): number {
  const key = String(room.currentQuestion);
  const answered = room.answers[key] ?? {};
  return connectedPlayers(room).filter((player) => player.id in answered).length;
}

export function isPlayerInRoom(room: Room, playerId: string): boolean {
  return room.players.some((player) => player.id === playerId);
}

export function startTimer(
  room: Room,
  onExpire: () => void
): void {
  clearTimer(room.code);
  room.timerStartedAt = Date.now();
  const timeout = setTimeout(onExpire, room.timerSeconds * 1000);
  roomTimers.set(room.code, timeout);
}

export function clearTimer(roomCode: string): void {
  const existing = roomTimers.get(roomCode);
  if (existing) {
    clearTimeout(existing);
    roomTimers.delete(roomCode);
  }
}
