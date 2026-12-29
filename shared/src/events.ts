import type { Room, SyncRequest } from "./schemas";

export type GenerationStage =
  | "topic_expansion"
  | "fact_extraction"
  | "question_formulation"
  | "distractor_generation"
  | "complete";

export type GenerationProgress = {
  stage: GenerationStage;
  message: string;
  percent: number;
  /** While fact-checking: how many of this round's questions are checked so far. */
  checked?: number;
  total?: number;
  /** Per interest: questions that passed the fact-check so far, and how many the game needs. */
  topics?: { interest: string; ready: number; wanted: number }[];
};

export type RoomJoinedPayload = {
  room: Room;
  playerId: string;
  // Secret kept on the device so this player can rejoin after a disconnect.
  sessionToken: string;
};

export type ServerToClientEvents = {
  room_joined: (payload: RoomJoinedPayload) => void;
  // The saved session no longer matches a live game (room closed or player removed).
  session_expired: () => void;
  room_updated: (payload: { room: Room }) => void;
  generation_progress: (payload: GenerationProgress) => void;
  generation_error: (payload: { message: string; details?: string }) => void;
  error: (payload: { message: string }) => void;
  // Sent on every connect so the host screen knows whether to ask for a PIN.
  server_config: (payload: ServerConfig) => void;
};

/** Where the game's Socket.IO server listens, locally and on Vercel (api/socket.js). */
export const SOCKET_PATH = "/api/socket/socket.io";

export type ServerConfig ={ pinRequired: boolean; maxQuestions: number };

/** Reply to sync. now is the server's clock, so every countdown can agree. */
export type SyncReply = {
  now: number;
  /**
   * ok: this connection is the player's seat (room is set when the device was behind).
   * unseated: connected but holding no seat, so rejoin. replaced: the same player is
   * connected somewhere else (another tab).
   */
  status: "ok" | "unseated" | "replaced";
  room?: Room;
};

export type AnswerAcknowledgment =
  | { accepted: true; choice: string }
  | { accepted: false; message: string; canRetry: boolean };

export type ClientToServerEvents = {
  create_room: (payload: {
    hostName?: string;
    questionCount?: number;
    timerSeconds?: number;
    pin?: string;
  }) => void;
  join_room: (payload: { code: string; playerName: string }) => void;
  rejoin_room: (payload: { sessionToken: string }) => void;
  leave_room: () => void;
  /** "Am I up to date?" Sent on joining, on waking up and every few seconds. */
  sync: (payload: SyncRequest, acknowledge: (reply: SyncReply) => void) => void;
  /** Selfies by photoKey. */
  get_photos: (payload: { keys: string[] }, acknowledge: (photos: Record<string, string>) => void) => void;
  update_settings: (payload: {
    questionCount: number;
    timerSeconds: number;
  }) => void;
  collect_interests: () => void;
  submit_interests: (payload: { interests: string[] }) => void;
  /** Selfie or picked avatar; send neither to go back to the initial. */
  set_avatar: (payload: { photo?: string; avatar?: string }) => void;
  start_game: () => void;
  submit_answer: (
    payload: {
      choice: string;
      waitedMs?: number;
      questionIndex: number;
      timerStartedAt: number;
    },
    acknowledge: (result: AnswerAcknowledgment) => void,
  ) => void;
  rate_question: (payload: { questionIndex: number; rating: "bad" | "okay" | "great" }) => void;
  reveal_answer: () => void;
  next_question: () => void;
  start_question: () => void;
};
