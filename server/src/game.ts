import { createHash, randomBytes, randomUUID } from "crypto";
import type { Player, Question, Rating, Room } from "@trivia/shared";
import { scoreAnswer, topicKey } from "@trivia/shared";

// Game rules as plain functions on a room document. No timers, no maps, no I/O:
// the store loads a room, these change it, the store saves it. That is what lets
// any server copy handle any room.

/** A room plus the server-only fields that never go to phones. */
export type RoomDoc = Room & {
  /** player id -> the socket that is that player right now */
  sockets: Record<string, string>;
  /** player id -> when an offline player (or host) is dropped, epoch ms */
  awayUntil: Record<string, number>;
  /**
   * player id -> when a dropped connection starts to count as offline. Until then
   * the player still counts as here, so a phone that reconnects within a few
   * seconds (Vercel recycling a connection, a network blip) changes nothing.
   */
  blipUntil: Record<string, number>;
  /** sha256 of a session secret -> player id */
  tokens: Record<string, string>;
  /** set while the AI is making questions */
  generationId: string;
  generatingSince: number;
  /** id of the game now being played, for the question log; set when questions load */
  gameId?: string;
};

export const PLAYER_GRACE_MS = Number(process.env.PLAYER_GRACE_MS) || 2 * 60_000;
export const HOST_GRACE_MS = Number(process.env.HOST_GRACE_MS) || 5 * 60_000;
/** How long a dropped connection may take to come back before anyone sees it. */
export const BLIP_MS = Number(process.env.BLIP_MS) || 5_000;
/** A generation that hasn't reported back by now has died with its server copy. */
export const GENERATION_TIMEOUT_MS =
  Number(process.env.GENERATION_TIMEOUT_MS) || 5 * 60_000;

const ROOM_CODE_LENGTH = 6;
const DEFAULTS = { questionCount: 10, timerSeconds: 20 } as const;

export function randomCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  let code = "";
  for (let i = 0; i < ROOM_CODE_LENGTH; i += 1) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return code;
}

export function isRoomCode(value: string): boolean {
  return /^[A-Z]{6}$/.test(value);
}

export function newPlayerId(): string {
  return randomUUID();
}

export function newRoomDoc(code: string, hostId: string, socketId: string): RoomDoc {
  return {
    code,
    rev: 1,
    hostId,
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
    ratings: {},
    sockets: { [hostId]: socketId },
    awayUntil: {},
    blipUntil: {},
    tokens: {},
    generationId: "",
    generatingSince: 0,
  };
}

// ---- Sessions: the token a phone keeps so it can rejoin after sleep or refresh ----
// Token = "<room code>.<secret>". Only a hash of the secret is stored.

const hashSecret = (secret: string) =>
  createHash("sha256").update(secret).digest("base64url");

export function issueToken(room: RoomDoc, playerId: string): string {
  const secret = randomBytes(24).toString("base64url");
  for (const [hash, owner] of Object.entries(room.tokens)) {
    if (owner === playerId) delete room.tokens[hash];
  }
  room.tokens[hashSecret(secret)] = playerId;
  return `${room.code}.${secret}`;
}

export function roomCodeFromToken(token: string): string | null {
  const [code, secret] = token.split(".");
  return code && secret && isRoomCode(code) ? code : null;
}

export function playerForToken(room: RoomDoc, token: string): string | null {
  const secret = token.split(".")[1];
  if (!secret) return null;
  return room.tokens[hashSecret(secret)] ?? null;
}

// ---- Membership ----

export function isPlayerInRoom(room: Room, playerId: string): boolean {
  return room.players.some((player) => player.id === playerId);
}

export function isMember(room: RoomDoc, playerId: string): boolean {
  return room.hostId === playerId || isPlayerInRoom(room, playerId);
}

export function addPlayer(room: RoomDoc, playerId: string, name: string, socketId: string) {
  const player: Player = {
    id: playerId,
    name,
    score: 0,
    streak: 0,
    bestStreak: 0,
    interests: [],
    isHost: false,
    hasSubmittedInterests: false,
    connected: true,
  };
  room.players.push(player);
  room.sockets[playerId] = socketId;
}

function forget(room: RoomDoc, playerId: string) {
  delete room.sockets[playerId];
  delete room.awayUntil[playerId];
  delete room.blipUntil[playerId];
  for (const [hash, owner] of Object.entries(room.tokens)) {
    if (owner === playerId) delete room.tokens[hash];
  }
}

/** Remove a player for good. Returns "closed" when it was the host. */
export function removePlayer(room: RoomDoc, playerId: string): "closed" | "removed" {
  if (room.hostId === playerId) return "closed";
  forget(room, playerId);
  room.players = room.players.filter((player) => player.id !== playerId);
  revealIfEveryoneAnswered(room);
  return "removed";
}

/** How long a player has been away, or null if their drop was never noticed. */
export function awayFor(room: RoomDoc, playerId: string, now: number): number | null {
  const until = room.awayUntil[playerId];
  return until === undefined ? null : now - (until - graceFor(room, playerId));
}

const graceFor = (room: RoomDoc, playerId: string) =>
  room.hostId === playerId ? HOST_GRACE_MS : PLAYER_GRACE_MS;

/** A player's connection came back. */
export function markConnected(room: RoomDoc, playerId: string) {
  delete room.awayUntil[playerId];
  delete room.blipUntil[playerId];
  setConnectedFlag(room, playerId, true);
}

/**
 * A player's connection dropped. They still count as here for BLIP_MS (see
 * blipUntil), and are removed for good after the grace period.
 */
export function markDisconnected(room: RoomDoc, playerId: string, now: number) {
  room.blipUntil[playerId] = now + BLIP_MS;
  room.awayUntil[playerId] = now + graceFor(room, playerId);
}

function setConnectedFlag(room: RoomDoc, playerId: string, connected: boolean) {
  if (room.hostId === playerId) {
    room.hostConnected = connected;
    return;
  }
  const player = room.players.find((item) => item.id === playerId);
  if (player) player.connected = connected;
}

// ---- Settings and interests ----

export function updateSettings(
  room: Room,
  updates: { questionCount?: number; timerSeconds?: number },
) {
  // Settings are for the waiting room; a running game keeps what it started with.
  if (room.state !== "lobby" && room.state !== "collecting_interests") return;
  if (typeof updates.questionCount === "number") room.questionCount = updates.questionCount;
  if (typeof updates.timerSeconds === "number") room.timerSeconds = updates.timerSeconds;
}

/** The selfies with these keys. */
export function photosByKey(room: Room, keys: string[]): Record<string, string> {
  const photos: Record<string, string> = {};
  for (const { photo, photoKey } of room.players) {
    if (photo && photoKey && keys.includes(photoKey)) photos[photoKey] = photo;
  }
  return photos;
}

/** A selfie or a picked avatar, never both. */
export function setPlayerAvatar(room: Room, playerId: string, choice: { photo?: string; avatar?: string }) {
  const player = room.players.find((item) => item.id === playerId);
  if (!player) return;
  player.photo = choice.photo;
  player.photoKey = choice.photo ? hashSecret(choice.photo).slice(0, 16) : undefined;
  player.avatar = choice.photo ? undefined : choice.avatar;
}

export function setPlayerInterests(room: Room, playerId: string, interests: string[]) {
  const player = room.players.find((item) => item.id === playerId);
  if (!player) return;
  player.interests = interests;
  player.hasSubmittedInterests = true;
}

export function clearInterests(room: Room) {
  room.players.forEach((player) => {
    player.interests = [];
    player.hasSubmittedInterests = false;
  });
}

export function resetForNewRound(room: RoomDoc) {
  room.state = "lobby";
  room.questions = [];
  room.currentQuestion = 0;
  room.answers = {};
  room.ratings = {};
  room.gameId = "";
  room.timerStartedAt = 0;
  room.answeredCount = 0;
  room.generationId = "";
  room.generatingSince = 0;
  room.players = room.players.map((player) => ({
    ...player,
    score: 0,
    streak: 0,
    bestStreak: 0,
    interests: [],
    hasSubmittedInterests: false,
  }));
}

// Players whose phones are away don't hold up the game.
function connectedPlayers(room: Room): Player[] {
  return room.players.filter((player) => player.connected);
}

export function allPlayersSubmitted(room: Room): boolean {
  const players = connectedPlayers(room);
  return players.length > 0 && players.every((player) => player.hasSubmittedInterests);
}

export function allPlayersAnswered(room: Room): boolean {
  const players = connectedPlayers(room);
  if (players.length === 0) return false;
  const answered = room.answers[String(room.currentQuestion)] ?? {};
  return players.every((player) => player.id in answered);
}

export function getAnsweredCount(room: Room): number {
  const answered = room.answers[String(room.currentQuestion)] ?? {};
  return connectedPlayers(room).filter((player) => player.id in answered).length;
}

// ---- Questions ----

export function startGenerating(room: RoomDoc, now: number): string {
  room.state = "generating";
  room.generationId = randomUUID();
  room.generatingSince = now;
  return room.generationId;
}

export function stopGenerating(room: RoomDoc) {
  room.state = "lobby";
  room.generationId = "";
  room.generatingSince = 0;
}

/** Load freshly generated questions and start question 1. False if there were none. */
export function loadQuestions(room: RoomDoc, questions: Question[], now: number): boolean {
  room.gameId = room.generationId;
  room.ratings = {};
  room.generationId = "";
  room.generatingSince = 0;
  room.questions = questions;
  room.currentQuestion = 0;
  room.answers = {};
  room.answeredCount = 0;
  return startCurrentQuestion(room, now);
}

export function startCurrentQuestion(room: RoomDoc, now: number): boolean {
  if (!room.questions[room.currentQuestion]) {
    room.state = "lobby";
    room.timerStartedAt = 0;
    return false;
  }
  room.state = "playing";
  room.timerStartedAt = now;
  return true;
}

export function questionDeadline(room: Room): number {
  return room.timerStartedAt + room.timerSeconds * 1000;
}

export { scoreAnswer };

export function revealCurrentQuestion(room: RoomDoc) {
  const question = room.questions[room.currentQuestion];
  if (!question) return;
  const answers = room.answers[String(room.currentQuestion)] ?? {};
  room.players = room.players.map((player) => {
    const submission = answers[player.id];
    const correct = !!submission && submission.choice === question.answer;
    // No answer breaks a streak too.
    const streak = correct ? (player.streak ?? 0) + 1 : 0;
    const bestStreak = Math.max(player.bestStreak ?? 0, streak);
    const earned = submission ? scoreAnswer(correct, submission.timeMs, room.timerSeconds) : 0;
    return { ...player, score: player.score + earned, streak, bestStreak };
  });
  room.state = "revealing";
}

/** If the players still here have all answered, don't make them wait out the timer. */
export function revealIfEveryoneAnswered(room: RoomDoc) {
  if (room.state === "playing" && allPlayersAnswered(room)) revealCurrentQuestion(room);
}

export function recordAnswer(
  room: Room,
  playerId: string,
  payload: { choice: string; timeMs: number },
) {
  const key = String(room.currentQuestion);
  room.answers[key] ??= {};
  room.answers[key][playerId] = payload;
}

/** A player's rating of the question just revealed. False when rating is closed. */
export function rateQuestion(
  room: RoomDoc,
  playerId: string,
  questionIndex: number,
  rating: Rating,
): boolean {
  const open = room.state === "revealing" || room.state === "results";
  if (!open || questionIndex !== room.currentQuestion) return false;
  room.ratings ??= {};
  (room.ratings[String(questionIndex)] ??= {})[playerId] = rating;
  return true;
}

/** One row of the durable question log: what was asked, how each player did, what they thought. */
export type QuestionLogRow = {
  gameId: string;
  roomCode: string;
  questionIndex: number;
  interest: string;
  pickedBy: string | null;
  question: Question;
  answers: Record<string, { choice: string; timeMs: number; correct: boolean; points: number }>;
  ratings: Record<string, Rating>;
  players: string[];
};

/** The log row for the question on screen, once it has been revealed; null otherwise. */
export function questionLogRow(room: RoomDoc): QuestionLogRow | null {
  if (!room.gameId || (room.state !== "revealing" && room.state !== "results")) return null;
  const index = room.currentQuestion;
  const question = room.questions[index];
  if (!question) return null;
  const nameOf = (id: string) => room.players.find((player) => player.id === id)?.name ?? id;
  const answers: QuestionLogRow["answers"] = {};
  for (const [id, a] of Object.entries(room.answers[String(index)] ?? {})) {
    const correct = a.choice === question.answer;
    answers[nameOf(id)] = { ...a, correct, points: scoreAnswer(correct, a.timeMs, room.timerSeconds) };
  }
  const ratings: Record<string, Rating> = {};
  for (const [id, rating] of Object.entries(room.ratings?.[String(index)] ?? {})) {
    ratings[nameOf(id)] = rating;
  }
  const key = topicKey(question.interest);
  const owners = room.players.filter((player) => player.interests.some((value) => topicKey(value) === key));
  return {
    gameId: room.gameId,
    roomCode: room.code,
    questionIndex: index,
    interest: question.interest,
    pickedBy: owners.map((player) => player.name).join(", ") || null,
    question,
    answers,
    ratings,
    players: room.players.map((player) => player.name),
  };
}

// ---- Deadlines: what timers used to do, applied whenever anyone touches the room ----

export type DeadlineResult = {
  changed: boolean;
  /** set when the room has to close */
  closed?: string;
  generationFailed?: boolean;
};

export function applyDeadlines(room: RoomDoc, now: number): DeadlineResult {
  const result: DeadlineResult = { changed: false };
  room.blipUntil ??= {};
  for (const [playerId, until] of Object.entries(room.blipUntil)) {
    if (until > now) continue;
    delete room.blipUntil[playerId];
    setConnectedFlag(room, playerId, false);
    if (room.hostId !== playerId) revealIfEveryoneAnswered(room);
    result.changed = true;
  }
  for (const [playerId, until] of Object.entries(room.awayUntil)) {
    if (until > now) continue;
    result.changed = true;
    if (removePlayer(room, playerId) === "closed") {
      return { changed: true, closed: "The host left. Room closed." };
    }
  }
  if (room.state === "playing" && now >= questionDeadline(room)) {
    revealCurrentQuestion(room); // unanswered players score 0
    result.changed = true;
  }
  if (room.state === "generating" && now - room.generatingSince >= GENERATION_TIMEOUT_MS) {
    stopGenerating(room);
    result.changed = true;
    result.generationFailed = true;
  }
  return result;
}

/** The next moment applyDeadlines would change something, or null. */
export function nextDue(room: RoomDoc): number | null {
  const times = [...Object.values(room.awayUntil), ...Object.values(room.blipUntil ?? {})];
  if (room.state === "playing") times.push(questionDeadline(room));
  if (room.state === "generating") times.push(room.generatingSince + GENERATION_TIMEOUT_MS);
  return times.length ? Math.min(...times) : null;
}

// ---- What phones see ----

/** Stands in for a question that isn't on screen. Empty, as a long game has many. */
const NOT_SENT = {} as Question;

/** Just the current question's entry of a per-question record. */
function onlyCurrent<T>(room: Room, record: Record<string, T>): Record<string, T> {
  const key = String(room.currentQuestion);
  return key in record ? { [key]: record[key] } : {};
}

/**
 * The room as phones and the TV get it. Sent on every change, so it stays small: selfies
 * go separately (get_photos), and only the question on screen is filled in. The rest
 * are blanks, which keeps the count right and upcoming questions secret.
 */
export function publicRoom(room: RoomDoc): Room {
  const {
    sockets: _sockets,
    awayUntil: _away,
    blipUntil: _blip,
    tokens: _tokens,
    generationId: _generationId,
    generatingSince: _since,
    gameId: _gameId,
    ...rest
  } = room;
  const playing = room.state === "playing";
  return {
    ...rest,
    rev: room.rev ?? 0,
    answeredCount: getAnsweredCount(room),
    players: room.players.map(({ photo: _photo, ...player }) => player),
    questions: room.questions.map((question, index) => {
      if (index !== room.currentQuestion) return NOT_SENT;
      if (!playing) return question;
      // The story and source can give the answer away, so they wait for the reveal too.
      const { story: _story, source: _source, sourceUrl: _url, ...asked } = question;
      return { ...asked, answer: "" };
    }),
    answers: playing ? {} : onlyCurrent(room, room.answers),
    // Rooms saved before ratings existed have none.
    ratings: onlyCurrent(room, room.ratings ?? {}),
  };
}
