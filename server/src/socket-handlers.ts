import type { Server, Socket } from "socket.io";
import {
  CreateRoomSchema,
  JoinRoomSchema,
  RateQuestionSchema,
  RejoinRoomSchema,
  SubmitAnswerSchema,
  SubmitInterestsSchema,
  SetAvatarSchema,
  SyncSchema,
  UpdateSettingsSchema,
} from "@trivia/shared";
import type {
  AnswerAcknowledgment,
  Awake,
  ClientToServerEvents,
  ServerToClientEvents,
  SyncReply,
} from "@trivia/shared";
import {
  addPlayer,
  allPlayersSubmitted,
  applyDeadlines,
  awayFor,
  clearInterests,
  isMember,
  isPlayerInRoom,
  isRoomCode,
  issueToken,
  markConnected,
  markDisconnected,
  loadQuestions,
  newPlayerId,
  newRoomDoc,
  photosByKey,
  playerForToken,
  publicRoom,
  questionDeadline,
  questionLogRow,
  rateQuestion,
  randomCode,
  recordAnswer,
  removePlayer,
  resetForNewRound,
  revealCurrentQuestion,
  revealIfEveryoneAnswered,
  roomCodeFromToken,
  setPlayerInterests,
  setPlayerAvatar,
  startCurrentQuestion,
  startGenerating,
  stopGenerating,
  updateSettings,
  type DeadlineResult,
  type RoomDoc,
} from "./game";
import { generateQuestions } from "./ai/pipeline";
import { getModel } from "./ai/client";
import {
  MAX_QUESTIONS,
  canStartGame,
  checkHostPin,
  clampQuestionCount,
  clientAddress,
  pinRequired,
  recordGameStart,
} from "./limits";
import type { Store } from "./store";

type SocketData = { playerId?: string; roomCode?: string };
export type TriviaServer = Server<ClientToServerEvents, ServerToClientEvents, {}, SocketData>;
type TriviaSocket = Socket<ClientToServerEvents, ServerToClientEvents, {}, SocketData>;

/** How often each server copy checks its rooms for passed deadlines (question timer, grace). */
const TICK_MS = Number(process.env.TICK_MS) || 1000;

/** The most time given back for an answer that got stuck on its way here. */
const MAX_HELD_MS = 10_000;

const NOT_MEMBER = Symbol("not a member");

type Tools = { now: number; close: (message: string) => void };
type Change<T> = {
  value: T | undefined;
  room: RoomDoc | null;
  closed?: string;
  deadlines: DeadlineResult;
};

/**
 * Load a room, apply any deadline that has passed, run fn, save.
 * Null when the room doesn't exist. fn is skipped when a deadline closed the room.
 */
async function change<T>(
  store: Store,
  code: string,
  fn?: (room: RoomDoc, tools: Tools) => T,
): Promise<Change<T> | null> {
  const now = Date.now();
  return store.withRoom(code, (room, control) => {
    if (!room) return null;
    const deadlines = applyDeadlines(room, now);
    let closed = deadlines.closed;
    let value: T | undefined;
    if (!closed && fn) {
      value = fn(room, { now, close: (message) => (closed = message) });
    }
    if (closed) control.remove();
    // Someone who isn't a member changes nothing, so don't make everyone catch up.
    else if (deadlines.changed || (fn && value !== NOT_MEMBER)) room.rev = (room.rev ?? 0) + 1;
    return { value, room: closed ? null : room, closed, deadlines };
  });
}

/** Tell every phone in the room what changed (or that it closed). */
function publish(io: TriviaServer, store: Store, code: string, result: Change<unknown>) {
  if (result.closed) {
    io.to(code).emit("error", { message: result.closed });
    io.to(code).emit("session_expired");
    // With the Postgres adapter a broadcast is delivered only after it is published,
    // so emptying the room right away would drop the messages above.
    setTimeout(() => io.in(code).socketsLeave(code), 2000).unref();
    return;
  }
  if (!result.room) return;
  io.to(code).emit("room_updated", { room: publicRoom(result.room) });
  logRound(store, result.room);
  if (result.deadlines.generationFailed) {
    io.to(code).emit("generation_error", {
      message: "Making the questions took too long. Please try again.",
    });
  }
}

/**
 * Save the revealed question's answers and ratings to the durable log. Runs on every
 * change while a question is revealed (late ratings update the same row). Never blocks
 * or breaks the game.
 */
function logRound(store: Store, room: RoomDoc) {
  const row = questionLogRow(room);
  if (!row) return;
  store.logQuestion(row).catch((error) => console.error("[question_log]", error));
}

/**
 * One line per connection event, so a rough game night can be traced in the logs.
 * No names: seat is the join order, 0 for the host.
 */
function logConnection(
  event: string,
  socket: TriviaSocket,
  room: RoomDoc,
  playerId: string,
  details: Record<string, unknown>,
) {
  const agent = String(socket.handshake.headers["user-agent"] ?? "");
  console.log(
    JSON.stringify({
      timestamp: new Date().toISOString(),
      event,
      roomCode: room.code,
      seat: room.players.findIndex((player) => player.id === playerId) + 1,
      device: /iPhone|iPad|Android|Web0S|Tizen|Macintosh|Windows/.exec(agent)?.[0] ?? "other",
      state: room.state,
      question: room.currentQuestion + 1,
      ...details,
    }),
  );
}

export function registerSocketHandlers(
  io: TriviaServer,
  socket: TriviaSocket,
  store: Store,
) {
  socket.emit("server_config", { pinRequired: pinRequired(), maxQuestions: MAX_QUESTIONS });
  const address = clientAddress(socket.handshake.headers, socket.handshake.address);

  const sendJoined = (room: RoomDoc, playerId: string, sessionToken: string) => {
    socket.data.playerId = playerId;
    socket.data.roomCode = room.code;
    socket.join(room.code);
    socket.emit("room_joined", { room: publicRoom(room), playerId, sessionToken });
  };

  /**
   * Run fn on this socket's room, as this socket's player. Skipped (returns
   * NOT_MEMBER) if the socket isn't that player's current connection.
   */
  const act = async <T>(
    fn: (room: RoomDoc, playerId: string, tools: Tools) => T,
    { hostOnly = false } = {},
  ): Promise<T | typeof NOT_MEMBER> => {
    const { playerId, roomCode } = socket.data;
    if (!playerId || !roomCode) return NOT_MEMBER;
    const result = await change(store, roomCode, (room, tools) => {
      if (room.sockets[playerId] !== socket.id) return NOT_MEMBER;
      if (hostOnly && room.hostId !== playerId) return NOT_MEMBER;
      return fn(room, playerId, tools);
    });
    if (!result) return NOT_MEMBER;
    if (result.value !== NOT_MEMBER || result.deadlines.changed || result.closed) {
      publish(io, store, roomCode, result);
    }
    return result.value === undefined ? NOT_MEMBER : result.value;
  };

  /** Take whoever this socket is playing as out of their room for good. */
  const leaveCurrentRoom = async () => {
    const { playerId, roomCode } = socket.data;
    socket.data = {};
    if (!playerId || !roomCode) return;
    socket.leave(roomCode);
    const result = await change(store, roomCode, (room, { close }) => {
      if (room.sockets[playerId] !== socket.id) return;
      if (room.hostId === playerId) close("The host ended the game.");
      else removePlayer(room, playerId);
    });
    if (result) publish(io, store, roomCode, result);
  };

  const fail = (message: string) => socket.emit("error", { message });

  // Handle this socket's events one at a time, in arrival order. After a reconnect
  // the phone sends rejoin_room and then anything it queued while offline (say, an
  // answer); the answer must not be looked at before the rejoin has finished.
  let queue: Promise<unknown> = Promise.resolve();
  const on = ((event: string, handler: (...args: any[]) => unknown) =>
    socket.on(event as any, (...args: any[]) => {
      queue = queue
        .then(() => handler(...args))
        .catch((error) => console.error(`[${event}]`, error));
    })) as TriviaSocket["on"];

  on("create_room", async (payload) => {
    const parsed = CreateRoomSchema.safeParse(payload);
    if (!parsed.success) return fail("Invalid host details.");
    const pin = await checkHostPin(store, parsed.data.pin, address);
    if (!pin.ok) return fail(pin.message);
    await leaveCurrentRoom();
    const playerId = newPlayerId();
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const room = newRoomDoc(randomCode(), playerId, socket.id);
      if (parsed.data.questionCount !== undefined) {
        updateSettings(room, { questionCount: clampQuestionCount(parsed.data.questionCount) });
      }
      if (parsed.data.timerSeconds !== undefined) {
        updateSettings(room, { timerSeconds: parsed.data.timerSeconds });
      }
      const token = issueToken(room, playerId);
      if (await store.insertRoom(room)) return sendJoined(room, playerId, token);
    }
    fail("Could not create a room. Please try again.");
  });

  on("join_room", async (payload) => {
    const parsed = JoinRoomSchema.safeParse(payload);
    if (!parsed.success) return fail("Invalid room code or name.");
    const code = parsed.data.code.toUpperCase();

    // Already in this room (e.g. double tap): just resend the state.
    const { playerId: currentId, roomCode: currentCode } = socket.data;
    if (currentId && currentCode === code) {
      const again = await change(store, code, (room) => {
        if (room.sockets[currentId] !== socket.id) return null;
        if (room.hostId === currentId) return "host" as const;
        return { token: issueToken(room, currentId) };
      });
      if (again?.value === "host") {
        return fail("Host controls the room and cannot join as a player.");
      }
      if (again?.room && again.value) return sendJoined(again.room, currentId, again.value.token);
    }

    await leaveCurrentRoom();
    const playerId = newPlayerId();
    const result = await change(store, code, (room) => {
      addPlayer(room, playerId, parsed.data.playerName.trim(), socket.id);
      return issueToken(room, playerId);
    });
    if (!result?.room || !result.value) {
      if (result) publish(io, store, code, result);
      return fail("Room not found.");
    }
    sendJoined(result.room, playerId, result.value);
    publish(io, store, code, result);
  });

  on("rejoin_room", async (payload) => {
    const parsed = RejoinRoomSchema.safeParse(payload);
    const token = parsed.success ? parsed.data.sessionToken : "";
    const code = roomCodeFromToken(token);
    const result = code
      ? await change(store, code, (room, { now }) => {
          const playerId = playerForToken(room, token);
          if (!playerId || !isMember(room, playerId)) return null;
          const previousSocket = room.sockets[playerId];
          const awayMs = awayFor(room, playerId, now);
          room.sockets[playerId] = socket.id;
          markConnected(room, playerId);
          return { playerId, previousSocket, awayMs };
        })
      : null;
    if (!code || !result?.room || !result.value) {
      if (code && result) publish(io, store, code, result);
      socket.emit("session_expired");
      return;
    }
    const { playerId, previousSocket, awayMs } = result.value;
    // If this socket was someone else before, that someone has left.
    if (socket.data.playerId && socket.data.playerId !== playerId) await leaveCurrentRoom();
    if (previousSocket && previousSocket !== socket.id) {
      // Same player open in another tab, or a dead connection: this one wins.
      io.in(previousSocket).socketsLeave(code);
    }
    logConnection("player_rejoined", socket, result.room, playerId, { awayMs });
    sendJoined(result.room, playerId, token);
    publish(io, store, code, result);
  });

  on("leave_room", () => leaveCurrentRoom());

  // Broadcasts can be missed (a sleeping phone, a dropped connection), so every device
  // asks now and then whether it is up to date. These two only read the room. They skip
  // the queue above, which the host's start_game holds while the AI writes the quiz.
  let lastAwake: Awake | null = null;
  const sync = async (payload: unknown): Promise<SyncReply> => {
    const reply = (status: SyncReply["status"], room?: RoomDoc): SyncReply => ({
      now: Date.now(),
      status,
      room: room && publicRoom(room),
    });
    const parsed = SyncSchema.safeParse(payload);
    const { playerId, roomCode } = socket.data;
    if (!parsed.success || !playerId || !roomCode) return reply("unseated");
    const { rev, clock, reason, awake } = parsed.data;
    const clockOffMs = Math.round(clock - Date.now());
    const seat = await store.peek(roomCode, playerId);
    if (!seat?.socketId) return reply("unseated");
    if (seat.socketId !== socket.id) return reply("replaced");
    const behind = seat.rev - rev;
    const worthLogging = awake !== lastAwake || reason === "wake";
    if (behind <= 0 && !worthLogging) return reply("ok");
    const room = await store.getRoom(roomCode);
    if (!room) return reply("unseated");
    lastAwake = awake;
    if (worthLogging) {
      logConnection("device_sync", socket, room, playerId, { reason, awake, clockOffMs, behind });
    }
    return reply("ok", behind > 0 ? room : undefined);
  };
  socket.on("sync", (payload, acknowledge) => {
    if (typeof acknowledge !== "function") return;
    sync(payload).then(acknowledge, (error) => console.error("[sync]", error));
  });

  socket.on("get_photos", (payload, acknowledge) => {
    const { roomCode } = socket.data;
    const keys: unknown = payload?.keys;
    if (typeof acknowledge !== "function" || !roomCode || !Array.isArray(keys)) return;
    store
      .getRoom(roomCode)
      .then((room) => acknowledge(room ? photosByKey(room, keys) : {}))
      .catch((error) => console.error("[get_photos]", error));
  });

  on("update_settings", async (payload) => {
    const parsed = UpdateSettingsSchema.safeParse(payload);
    if (!parsed.success) return fail("Invalid settings.");
    await act(
      (room) =>
        updateSettings(room, {
          ...parsed.data,
          questionCount: clampQuestionCount(parsed.data.questionCount),
        }),
      { hostOnly: true },
    );
  });

  on("collect_interests", async () => {
    await act(
      (room) => {
        if (room.state === "results") resetForNewRound(room);
        clearInterests(room);
        // Interest collection now happens directly in lobby for players.
        room.state = "lobby";
      },
      { hostOnly: true },
    );
  });

  on("submit_interests", async (payload) => {
    const parsed = SubmitInterestsSchema.safeParse(payload);
    if (!parsed.success) return fail("Invalid interests.");
    const outcome = await act((room, playerId) => {
      if (!isPlayerInRoom(room, playerId)) return "not player" as const;
      setPlayerInterests(room, playerId, parsed.data.interests);
    });
    if (outcome === "not player") fail("Only players can submit interests.");
  });

  on("set_avatar", async (payload) => {
    const parsed = SetAvatarSchema.safeParse(payload);
    if (!parsed.success) return fail("That photo could not be used. Try another.");
    const outcome = await act((room, playerId) => {
      if (!isPlayerInRoom(room, playerId)) return "not player" as const;
      setPlayerAvatar(room, playerId, parsed.data);
    });
    if (outcome === "not player") fail("Only players can set a picture.");
  });

  on("start_game", async () => {
    const { roomCode } = socket.data;
    if (!roomCode) return;
    const limit = await canStartGame(store);
    const started = await act(
      (room, _playerId, { now }) => {
        if (room.state !== "lobby" && room.state !== "collecting_interests") return null;
        if (!room.players.some((player) => player.connected)) {
          return { error: "At least one player must join first." };
        }
        if (!allPlayersSubmitted(room)) return { error: "All players must submit interests." };
        if (!limit.ok) return { error: limit.message };
        const generationId = startGenerating(room, now);
        return {
          generationId,
          interests: room.players.flatMap((player) => player.interests),
          players: room.players
            .filter((player) => player.interests.length)
            .map((player) => ({ name: player.name, interests: player.interests })),
          count: room.questionCount,
        };
      },
      { hostOnly: true },
    );
    if (started === NOT_MEMBER || !started) return;
    if ("error" in started) return fail(started.error!);
    await recordGameStart(store);

    let questions;
    try {
      questions = await generateQuestions(
        started.interests,
        started.count,
        (progress) => io.to(roomCode).emit("generation_progress", progress),
        {
          roomCode,
          runId: started.generationId,
          players: started.players,
          onReport: (report) => {
            store
              .logGeneration({
                gameId: started.generationId,
                roomCode,
                model: getModel(),
                players: started.players,
                questionCount: started.count,
                costUsd: report.costUsd,
                durationMs: report.durationMs,
                callCount: report.callCount,
                reviews: report.reviews,
              })
              .catch((error) => console.error("[generation_log]", error));
          },
        },
      );
    } catch (error) {
      console.error("[start_game] Question generation failed:", error);
      const result = await change(store, roomCode, (room) => {
        if (room.generationId === started.generationId) stopGenerating(room);
      });
      if (!result) return;
      publish(io, store, roomCode, result);
      io.to(roomCode).emit("generation_error", {
        message: "Failed to generate questions.",
        details: error instanceof Error ? error.message : "Unknown error",
      });
      return;
    }
    // The room may have closed or moved on while we waited on the AI.
    const result = await change(store, roomCode, (room, { now }) => {
      if (room.state !== "generating" || room.generationId !== started.generationId) {
        return "stale" as const;
      }
      return loadQuestions(room, questions, now) ? ("started" as const) : ("empty" as const);
    });
    if (!result) return;
    publish(io, store, roomCode, result);
    if (result.value === "empty") {
      io.to(roomCode).emit("generation_error", {
        message: "No questions were generated. Please try again.",
      });
    }
  });

  on("submit_answer", async (payload, acknowledge) => {
    const reply = typeof acknowledge === "function" ? acknowledge : () => {};
    const gone: AnswerAcknowledgment = {
      accepted: false,
      message: "You are no longer in this game.",
      canRetry: false,
    };
    const parsed = SubmitAnswerSchema.safeParse(payload);
    const outcome = await act((room, playerId, { now }): AnswerAcknowledgment => {
      if (!isPlayerInRoom(room, playerId)) return gone;
      if (!parsed.success) {
        return { accepted: false, message: "That answer could not be submitted.", canRetry: false };
      }
      const { questionIndex, timerStartedAt, choice, waitedMs = 0 } = parsed.data;
      if (questionIndex !== room.currentQuestion || timerStartedAt !== room.timerStartedAt) {
        return { accepted: false, message: "This question has ended.", canRetry: false };
      }
      // Players can switch answers until everyone is in (that reveals) or time runs out.
      // A repeat of the same choice (a retry after a blip) keeps the original time.
      const existing = room.answers[String(room.currentQuestion)]?.[playerId];
      const open = room.state === "playing" && now < questionDeadline(room);
      if (existing && (existing.choice === choice || !open)) return { accepted: true, choice: existing.choice };
      if (!open) {
        return { accepted: false, message: "Time is up. Waiting for the answer.", canRetry: false };
      }
      if (!room.questions[room.currentQuestion]?.options.includes(choice)) {
        return { accepted: false, message: "Choose one of the answers shown.", canRetry: true };
      }
      // Timed here, not on the phone: phone clocks can be seconds off. An answer held up
      // by a bad connection counts from the tap.
      const held = Math.min(waitedMs, MAX_HELD_MS);
      recordAnswer(room, playerId, { choice, timeMs: Math.max(0, now - held - room.timerStartedAt) });
      revealIfEveryoneAnswered(room);
      return { accepted: true, choice };
    });
    reply(outcome === NOT_MEMBER ? gone : outcome);
  });

  on("rate_question", async (payload) => {
    const parsed = RateQuestionSchema.safeParse(payload);
    if (!parsed.success) return fail("Invalid rating.");
    const outcome = await act((room, playerId) => {
      if (!isPlayerInRoom(room, playerId)) return "not player" as const;
      return rateQuestion(room, playerId, parsed.data.questionIndex, parsed.data.rating)
        ? ("rated" as const)
        : ("closed" as const);
    });
    if (outcome === "closed") fail("Rating is closed for that question.");
  });

  on("reveal_answer", async () => {
    await act(
      (room) => {
        if (room.state === "playing") revealCurrentQuestion(room);
      },
      { hostOnly: true },
    );
  });

  on("next_question", async () => {
    await act(
      (room, _playerId, { now }) => {
        if (room.state !== "revealing") return;
        if (room.currentQuestion + 1 >= room.questions.length) {
          room.state = "results";
        } else {
          room.currentQuestion += 1;
          startCurrentQuestion(room, now);
        }
      },
      { hostOnly: true },
    );
  });

  on("start_question", async () => {
    await act(
      (room, _playerId, { now }) => {
        if (room.state === "ready") startCurrentQuestion(room, now);
      },
      { hostOnly: true },
    );
  });

  const connectedAt = Date.now();
  on("disconnect", async (reason) => {
    const connectedMs = Date.now() - connectedAt;
    // Keep their seat and score. They show as offline only if they aren't back
    // within a few seconds, and are dropped after the grace period.
    await act((room, playerId, { now }) => {
      logConnection("player_disconnected", socket, room, playerId, { reason, connectedMs });
      delete room.sockets[playerId];
      markDisconnected(room, playerId, now);
    });
  });
}

/**
 * Wire the game onto a Socket.IO server: handlers for each connection, plus a
 * ticker that applies passed deadlines (question timer, grace periods) for the
 * rooms this server copy has sockets in.
 */
export function attachTrivia(io: TriviaServer, store: Store) {
  io.on("connection", (socket) => {
    registerSocketHandlers(io, socket, store);
  });
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const codes = [...io.of("/").adapter.rooms.keys()].filter(isRoomCode);
      for (const code of await store.dueRooms(codes, Date.now())) {
        const result = await change(store, code);
        if (result && (result.deadlines.changed || result.closed)) publish(io, store, code, result);
      }
    } catch (error) {
      console.error("[tick]", error);
    } finally {
      running = false;
    }
  };
  const timer = setInterval(tick, TICK_MS);
  timer.unref();
  return { stop: () => clearInterval(timer) };
}
