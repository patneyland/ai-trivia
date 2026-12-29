import { z } from "zod";

export const PlayerSchema = z.object({
  id: z.string(),
  name: z.string(),
  score: z.number(),
  // Correct answers in a row, and the longest run this game.
  streak: z.number().default(0),
  bestStreak: z.number().default(0),
  interests: z.array(z.string()),
  isHost: z.boolean(),
  hasSubmittedInterests: z.boolean(),
  // false while the player's phone is away (sleep, refresh, network drop)
  connected: z.boolean(),
  // Their icon: a selfie or a picked avatar. Neither: their initial. Updates carry only
  // photoKey; a device fetches each selfie (photo, a small JPEG data URL) once with get_photos.
  photo: z.string().optional(),
  photoKey: z.string().optional(),
  avatar: z.string().optional(),
});

export const QuestionSchema = z.object({
  interest: z.string(),
  subInterest: z.string(),
  text: z.string(),
  options: z.array(z.string()).length(4),
  answer: z.string(),
  // Shown at reveal: the story behind the answer and where it was checked.
  story: z.string().optional(),
  source: z.string().optional(),
  sourceUrl: z.string().optional(),
});

/** How a player rated a question after its reveal. */
export const RatingSchema = z.enum(["bad", "okay", "great"]);

export const RoomStateSchema = z.enum([
  "lobby",
  "collecting_interests",
  "generating",
  "ready",
  "playing",
  "revealing",
  "results",
]);

export const RoomSchema = z.object({
  code: z.string(),
  // Goes up with every change. Updates can arrive out of order; the highest rev wins.
  rev: z.number().default(0),
  hostId: z.string(),
  hostConnected: z.boolean(),
  state: RoomStateSchema,
  players: z.array(PlayerSchema),
  questions: z.array(QuestionSchema),
  currentQuestion: z.number(),
  questionCount: z.number(),
  timerSeconds: z.number(),
  timerStartedAt: z.number(),
  answeredCount: z.number(),
  answers: z.record(
    z.record(
      z.object({
        choice: z.string(),
        timeMs: z.number(),
      }),
    ),
  ),
  // question index -> player id -> rating
  ratings: z.record(z.record(RatingSchema)).default({}),
});

/** Seconds per question: 20 to 60, in 5-second steps. */
export const TimerSecondsSchema = z.number().int().min(20).max(60).multipleOf(5);

export const CreateRoomSchema = z.object({
  hostName: z.string().min(1).max(24).optional(),
  questionCount: z.number().int().min(5).max(50).optional(),
  timerSeconds: TimerSecondsSchema.optional(),
  // Only checked when the server sets HOST_PIN.
  pin: z.string().max(64).optional(),
});

export const RejoinRoomSchema = z.object({
  sessionToken: z.string().min(1).max(100),
});

export const JoinRoomSchema = z.object({
  code: z.string().length(6),
  playerName: z.string().min(1).max(24),
});

export const UpdateSettingsSchema = z.object({
  questionCount: z.number().int().min(5).max(50),
  timerSeconds: TimerSecondsSchema,
});

/** Avatars players can pick instead of a selfie. */
export const AVATARS = [
  "🦊", "🐼", "🐸", "🦁", "🐙", "🦄", "🐧", "🐯",
  "🤖", "👽", "🦖", "🐝", "🦉", "🐨", "🐵", "🐳",
] as const;

// A selfie is resized on the phone to ~112px, a few KB; the cap leaves room to spare.
export const SetAvatarSchema = z.object({
  photo: z
    .string()
    .max(40000)
    .regex(/^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/)
    .optional(),
  avatar: z.enum(AVATARS).optional(),
});

export const SubmitInterestsSchema = z.object({
  interests: z.array(z.string().trim().min(1)).min(1).max(5),
});

export const RateQuestionSchema = z.object({
  questionIndex: z.number().int().nonnegative(),
  rating: RatingSchema,
});

// The server times answers, because phone clocks can be seconds off.
export const SubmitAnswerSchema = z.object({
  questionIndex: z.number().int().nonnegative(),
  timerStartedAt: z.number().positive(),
  choice: z.string(),
  // How long ago the player tapped, when a bad connection held the answer up.
  waitedMs: z.number().nonnegative().optional(),
});

/** How a device is keeping its screen on, for the connection log. */
export const AwakeSchema = z.enum(["lock", "video", "off"]);

export const SyncSchema = z.object({
  /** the rev this device is showing */
  rev: z.number().int().nonnegative(),
  /** the device's own clock, to log how far off it is */
  clock: z.number(),
  /** wake: the screen just came back; poll: the regular check */
  reason: z.enum(["join", "wake", "poll"]),
  awake: AwakeSchema,
});

export type Player = z.infer<typeof PlayerSchema>;
export type Question = z.infer<typeof QuestionSchema>;
export type RoomState = z.infer<typeof RoomStateSchema>;
export type Room = z.infer<typeof RoomSchema>;
export type Rating = z.infer<typeof RatingSchema>;
export type Awake = z.infer<typeof AwakeSchema>;
export type SyncRequest = z.infer<typeof SyncSchema>;
