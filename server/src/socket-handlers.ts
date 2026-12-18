import type { Server, Socket } from "socket.io";
import {
  CreateRoomSchema,
  JoinRoomSchema,
  RejoinRoomSchema,
  SubmitAnswerSchema,
  SubmitInterestsSchema,
  UpdateSettingsSchema,
} from "@trivia/shared";
import type {
  ClientToServerEvents,
  ServerToClientEvents,
} from "@trivia/shared";
import {
  HOST_GRACE_MS,
  PLAYER_GRACE_MS,
  advanceQuestion,
  allPlayersAnswered,
  allPlayersSubmitted,
  bindSocket,
  cancelGrace,
  clearInterests,
  clearTimer,
  createRoom,
  createSession,
  deleteRoom,
  getAnsweredCount,
  getPlayerIdForSession,
  getPlayerIdForSocket,
  getRoomByCode,
  getRoomForPlayer,
  isPlayerInRoom,
  joinRoom,
  newPlayerId,
  recordAnswer,
  removePlayer,
  resetForNewRound,
  scheduleGrace,
  setPlayerConnected,
  setPlayerInterests,
  setRoomQuestions,
  setRoomState,
  startTimer,
  unbindSocket,
  updateSettings,
} from "./room-manager";
import { generateQuestions } from "./ai/pipeline";
import {
  MAX_QUESTIONS,
  checkHostPin,
  clampQuestionCount,
  clientAddress,
  pinRequired,
  reserveGeneration,
} from "./limits";

type TriviaServer = Server<ClientToServerEvents, ServerToClientEvents>;
type TriviaSocket = Socket<ClientToServerEvents, ServerToClientEvents>;
type LiveRoom = NonNullable<ReturnType<typeof getRoomByCode>>;

function publicRoom(room: ReturnType<typeof getRoomByCode>) {
  if (!room) return null;
  // Always compute the live answered count
  const answeredCount = getAnsweredCount(room);
  if (room.state !== "playing") return { ...room, answeredCount };
  return {
    ...room,
    answeredCount,
    questions: room.questions.map((question) => ({
      ...question,
      answer: "",
    })),
    answers: {},
  };
}

function emitRoom(io: Server, roomCode: string) {
  const room = getRoomByCode(roomCode);
  if (!room) return;
  io.to(roomCode).emit("room_updated", { room: publicRoom(room)! });
}

function scoreAnswer(
  isCorrect: boolean,
  timeMs: number,
  timerSeconds: number,
): number {
  if (!isCorrect) return 0;
  const maxMs = timerSeconds * 1000;
  const ratio = Math.min(Math.max(timeMs / maxMs, 0), 1);
  const score = Math.round(1000 * (1 - ratio));
  return Math.max(0, score);
}

function revealCurrentQuestion(room: LiveRoom): void {
  clearTimer(room.code);
  const question = room.questions[room.currentQuestion];
  if (!question) return;

  const key = String(room.currentQuestion);
  const answers = room.answers[key] ?? {};
  room.players = room.players.map((player) => {
    const submission = answers[player.id];
    if (!submission) return player;
    const earned = scoreAnswer(
      submission.choice === question.answer,
      submission.timeMs,
      room.timerSeconds,
    );
    return { ...player, score: player.score + earned };
  });

  setRoomState(room, "revealing");
}

function startCurrentQuestion(io: TriviaServer, room: LiveRoom): boolean {
  if (!room.questions[room.currentQuestion]) {
    clearTimer(room.code);
    setRoomState(room, "lobby");
    io.to(room.code).emit("generation_error", {
      message: "No questions were generated. Please try again.",
    });
    return false;
  }

  setRoomState(room, "playing");
  startTimer(room, () => {
    // Timer expired - auto-reveal, scoring unanswered players as 0
    revealCurrentQuestion(room);
    emitRoom(io, room.code);
  });
  return true;
}

/** If the players still here have all answered, don't make them wait out the timer. */
function revealIfEveryoneAnswered(room: LiveRoom): void {
  if (room.state === "playing" && allPlayersAnswered(room)) {
    revealCurrentQuestion(room);
  }
}

function closeRoom(io: TriviaServer, roomCode: string, message: string): void {
  io.to(roomCode).emit("error", { message });
  io.to(roomCode).emit("session_expired");
  io.in(roomCode).socketsLeave(roomCode);
  deleteRoom(roomCode);
}

/** Take whoever this socket is playing as out of their room for good (explicit leave). */
function leaveCurrentRoom(io: TriviaServer, socket: TriviaSocket): void {
  const playerId = getPlayerIdForSocket(socket.id);
  if (!playerId) return;
  const room = getRoomForPlayer(playerId);
  unbindSocket(socket.id);
  if (!room) {
    removePlayer(playerId);
    return;
  }
  socket.leave(room.code);
  if (room.hostId === playerId) {
    closeRoom(io, room.code, "The host ended the game.");
    return;
  }
  const remaining = removePlayer(playerId);
  if (remaining) {
    revealIfEveryoneAnswered(remaining);
    emitRoom(io, remaining.code);
  }
}

function sendJoined(socket: TriviaSocket, room: LiveRoom, playerId: string) {
  socket.emit("room_joined", {
    room: publicRoom(room)!,
    playerId,
    sessionToken: createSession(playerId),
  });
}

export function registerSocketHandlers(io: TriviaServer, socket: TriviaSocket) {
  socket.emit("server_config", {
    pinRequired: pinRequired(),
    maxQuestions: MAX_QUESTIONS,
  });
  const address = clientAddress(socket.handshake.headers, socket.handshake.address);

  /** The room and stable player id behind this socket, if any. */
  const current = () => {
    const playerId = getPlayerIdForSocket(socket.id);
    if (!playerId) return null;
    const room = getRoomForPlayer(playerId);
    if (!room) return null;
    return { playerId, room };
  };
  const asHost = () => {
    const ctx = current();
    return ctx && ctx.room.hostId === ctx.playerId ? ctx : null;
  };

  socket.on("create_room", (payload) => {
    const parsed = CreateRoomSchema.safeParse(payload);
    if (!parsed.success) {
      socket.emit("error", { message: "Invalid host details." });
      return;
    }
    const pin = checkHostPin(parsed.data.pin, address);
    if (!pin.ok) {
      socket.emit("error", { message: pin.message });
      return;
    }
    leaveCurrentRoom(io, socket);
    const playerId = newPlayerId();
    const room = createRoom(playerId);
    if (parsed.data.questionCount !== undefined)
      updateSettings(room, {
        questionCount: clampQuestionCount(parsed.data.questionCount),
      });
    bindSocket(socket.id, playerId);
    socket.join(room.code);
    sendJoined(socket, room, playerId);
  });

  socket.on("join_room", (payload) => {
    const parsed = JoinRoomSchema.safeParse(payload);
    if (!parsed.success) {
      socket.emit("error", { message: "Invalid room code or name." });
      return;
    }
    const code = parsed.data.code.toUpperCase();
    const existingRoom = getRoomByCode(code);
    if (!existingRoom) {
      socket.emit("error", { message: "Room not found." });
      return;
    }
    const ctx = current();
    if (ctx && ctx.room.code === code) {
      if (ctx.room.hostId === ctx.playerId) {
        socket.emit("error", {
          message: "Host controls the room and cannot join as a player.",
        });
        return;
      }
      // Already in this room (e.g. double tap): just resend the state.
      sendJoined(socket, ctx.room, ctx.playerId);
      return;
    }

    leaveCurrentRoom(io, socket);
    const playerId = newPlayerId();
    const room = joinRoom(code, playerId, parsed.data.playerName.trim());
    if (!room) {
      socket.emit("error", { message: "Room not found." });
      return;
    }
    bindSocket(socket.id, playerId);
    socket.join(code);
    sendJoined(socket, room, playerId);
    emitRoom(io, code);
  });

  socket.on("rejoin_room", (payload) => {
    const parsed = RejoinRoomSchema.safeParse(payload);
    const playerId = parsed.success
      ? getPlayerIdForSession(parsed.data.sessionToken)
      : null;
    const room = playerId ? getRoomForPlayer(playerId) : null;
    if (
      !playerId ||
      !room ||
      (room.hostId !== playerId && !isPlayerInRoom(room, playerId))
    ) {
      socket.emit("session_expired");
      return;
    }

    // If this socket was someone else, that someone has left.
    const other = getPlayerIdForSocket(socket.id);
    if (other && other !== playerId) leaveCurrentRoom(io, socket);

    const previousSocket = bindSocket(socket.id, playerId);
    if (previousSocket) {
      // Same player open in another tab or a dead connection: this one wins.
      io.in(previousSocket).socketsLeave(room.code);
    }
    cancelGrace(playerId);
    setPlayerConnected(room, playerId, true);
    socket.join(room.code);
    sendJoined(socket, room, playerId);
    emitRoom(io, room.code);
  });

  socket.on("leave_room", () => {
    leaveCurrentRoom(io, socket);
  });

  socket.on("update_settings", (payload) => {
    const parsed = UpdateSettingsSchema.safeParse(payload);
    if (!parsed.success) {
      socket.emit("error", { message: "Invalid settings." });
      return;
    }
    const ctx = asHost();
    if (!ctx) return;
    updateSettings(ctx.room, {
      ...parsed.data,
      questionCount: clampQuestionCount(parsed.data.questionCount),
    });
    emitRoom(io, ctx.room.code);
  });

  socket.on("collect_interests", () => {
    const ctx = asHost();
    if (!ctx) return;
    const { room } = ctx;
    if (room.state === "results") {
      resetForNewRound(room);
    }
    clearInterests(room);
    // Interest collection now happens directly in lobby for players.
    setRoomState(room, "lobby");
    emitRoom(io, room.code);
  });

  socket.on("submit_interests", (payload) => {
    const parsed = SubmitInterestsSchema.safeParse(payload);
    if (!parsed.success) {
      socket.emit("error", { message: "Invalid interests." });
      return;
    }
    const ctx = current();
    if (!ctx) return;
    if (!isPlayerInRoom(ctx.room, ctx.playerId)) {
      socket.emit("error", { message: "Only players can submit interests." });
      return;
    }
    setPlayerInterests(ctx.room, ctx.playerId, parsed.data.interests);
    emitRoom(io, ctx.room.code);
  });

  socket.on("start_game", async () => {
    const ctx = asHost();
    if (!ctx) return;
    const { room } = ctx;
    if (room.state !== "lobby" && room.state !== "collecting_interests") return;
    if (!room.players.some((player) => player.connected)) {
      socket.emit("error", { message: "At least one player must join first." });
      return;
    }
    if (!allPlayersSubmitted(room)) {
      socket.emit("error", { message: "All players must submit interests." });
      return;
    }
    const slot = reserveGeneration();
    if (!slot.ok) {
      socket.emit("error", { message: slot.message });
      return;
    }
    setRoomState(room, "generating");
    emitRoom(io, room.code);

    const interests = room.players.flatMap((player) => player.interests);
    try {
      const questions = await generateQuestions(
        interests,
        room.questionCount,
        (progress) => {
          io.to(room.code).emit("generation_progress", progress);
        },
        { roomCode: room.code },
      );
      // The room may have closed while we waited on the AI.
      const stateNow: string = room.state; // can change during the await
      if (getRoomByCode(room.code) !== room || stateNow !== "generating") return;
      setRoomQuestions(room, questions);
      startCurrentQuestion(io, room);
      emitRoom(io, room.code);
    } catch (error) {
      console.error("[start_game] Question generation failed:", error);
      if (getRoomByCode(room.code) !== room) return;
      setRoomState(room, "lobby");
      emitRoom(io, room.code);
      io.to(room.code).emit("generation_error", {
        message: "Failed to generate questions.",
        details: error instanceof Error ? error.message : "Unknown error",
      });
    } finally {
      slot.release();
    }
  });

  socket.on("submit_answer", (payload, acknowledge) => {
    const reply = typeof acknowledge === "function" ? acknowledge : () => {};
    const ctx = current();
    if (!ctx || !isPlayerInRoom(ctx.room, ctx.playerId)) {
      reply({
        accepted: false,
        message: "You are no longer in this game.",
        canRetry: false,
      });
      return;
    }
    const { room, playerId } = ctx;
    const parsed = SubmitAnswerSchema.safeParse(payload);
    if (!parsed.success) {
      reply({
        accepted: false,
        message: "That answer could not be submitted.",
        canRetry: false,
      });
      return;
    }
    if (
      parsed.data.questionIndex !== room.currentQuestion ||
      parsed.data.timerStartedAt !== room.timerStartedAt
    ) {
      reply({
        accepted: false,
        message: "This question has ended.",
        canRetry: false,
      });
      return;
    }
    const existing = room.answers[String(room.currentQuestion)]?.[playerId];
    if (existing) {
      reply({ accepted: true, choice: existing.choice });
      return;
    }
    if (
      room.state !== "playing" ||
      Date.now() >= room.timerStartedAt + room.timerSeconds * 1000
    ) {
      reply({
        accepted: false,
        message: "Time is up. Waiting for the answer.",
        canRetry: false,
      });
      return;
    }
    if (
      !room.questions[room.currentQuestion]?.options.includes(
        parsed.data.choice,
      )
    ) {
      reply({
        accepted: false,
        message: "Choose one of the answers shown.",
        canRetry: true,
      });
      return;
    }
    recordAnswer(room, room.currentQuestion, playerId, {
      choice: parsed.data.choice,
      timeMs: parsed.data.timeMs,
    });
    reply({ accepted: true, choice: parsed.data.choice });
    revealIfEveryoneAnswered(room);
    emitRoom(io, room.code);
  });

  socket.on("reveal_answer", () => {
    const ctx = asHost();
    if (!ctx || ctx.room.state !== "playing") return;
    revealCurrentQuestion(ctx.room);
    emitRoom(io, ctx.room.code);
  });

  socket.on("next_question", () => {
    const ctx = asHost();
    if (!ctx) return;
    const { room } = ctx;
    if (room.state !== "revealing") return;
    if (room.currentQuestion + 1 >= room.questions.length) {
      setRoomState(room, "results");
    } else {
      advanceQuestion(room);
      startCurrentQuestion(io, room);
    }
    emitRoom(io, room.code);
  });

  socket.on("start_question", () => {
    const ctx = asHost();
    if (!ctx || ctx.room.state !== "ready") return;
    startCurrentQuestion(io, ctx.room);
    emitRoom(io, ctx.room.code);
  });

  socket.on("disconnect", () => {
    // Only matters if this was the player's current connection.
    const playerId = unbindSocket(socket.id);
    if (!playerId) return;
    const room = getRoomForPlayer(playerId);
    if (!room) return;

    // Keep their seat and score; drop them only if they stay away.
    setPlayerConnected(room, playerId, false);
    const isHost = room.hostId === playerId;
    if (!isHost) revealIfEveryoneAnswered(room);
    emitRoom(io, room.code);

    scheduleGrace(playerId, isHost ? HOST_GRACE_MS : PLAYER_GRACE_MS, () => {
      const stillRoom = getRoomForPlayer(playerId);
      if (!stillRoom) return;
      if (isHost) {
        closeRoom(io, stillRoom.code, "The host left. Room closed.");
        return;
      }
      const remaining = removePlayer(playerId);
      if (remaining) {
        revealIfEveryoneAnswered(remaining);
        emitRoom(io, remaining.code);
      }
    });
  });
}
