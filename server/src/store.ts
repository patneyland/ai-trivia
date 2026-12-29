import type { Pool, PoolClient } from "pg";
import { nextDue, type QuestionLogRow, type RoomDoc } from "./game";

/** One question generation, kept for development and later training: every candidate, kept or dropped. */
export type GenerationLogRow = {
  gameId: string;
  roomCode: string;
  model: string;
  players: { name: string; interests: string[] }[];
  questionCount: number;
  costUsd: number;
  durationMs: number;
  callCount: number;
  reviews: unknown[];
};

// Where rooms live. Memory for tests and a single local server; Postgres (Neon) when
// DATABASE_URL is set, so any server copy on Vercel can serve any room.

export type RoomControl = { remove: () => void };

export interface Store {
  /** Insert a new room. False if the code is taken. */
  insertRoom(room: RoomDoc): Promise<boolean>;
  getRoom(code: string): Promise<RoomDoc | null>;
  /** Cheap check for sync: the room's rev and which socket holds this player's seat. */
  peek(code: string, playerId: string): Promise<{ rev: number; socketId: string | null } | null>;
  /**
   * Lock the room, run fn on it, save it (or delete it if fn called remove()).
   * fn gets null when there is no such room. Rooms are locked one at a time, so two
   * server copies never change the same room at once.
   */
  withRoom<T>(code: string, fn: (room: RoomDoc | null, control: RoomControl) => T): Promise<T>;
  /** Of these rooms, the ones with a deadline at or before now. */
  dueRooms(codes: string[], now: number): Promise<string[]>;
  /** Rooms that started generating after this time and haven't finished. */
  countGenerating(since: number): Promise<number>;
  addEvent(kind: string, key: string, at: number): Promise<void>;
  countEvents(kind: string, key: string, since: number): Promise<number>;
  clearEvents(kind: string, key: string): Promise<void>;
  /** Durable logs (kept after the room is gone). Insert or replace by key. */
  logGeneration(row: GenerationLogRow): Promise<void>;
  logQuestion(row: QuestionLogRow): Promise<void>;
}

const clone = <T>(value: T): T => structuredClone(value);

export class MemoryStore implements Store {
  private rooms = new Map<string, RoomDoc>();
  private locks = new Map<string, Promise<unknown>>();
  private events: { kind: string; key: string; at: number }[] = [];
  /** Tests read these. */
  generationLog: GenerationLogRow[] = [];
  questionLog = new Map<string, QuestionLogRow>();

  async insertRoom(room: RoomDoc) {
    if (this.rooms.has(room.code)) return false;
    this.rooms.set(room.code, clone(room));
    return true;
  }

  async getRoom(code: string) {
    const room = this.rooms.get(code);
    return room ? clone(room) : null;
  }

  async peek(code: string, playerId: string) {
    const room = this.rooms.get(code);
    return room ? { rev: room.rev ?? 0, socketId: room.sockets[playerId] ?? null } : null;
  }

  withRoom<T>(code: string, fn: (room: RoomDoc | null, control: RoomControl) => T) {
    const run = async () => {
      const stored = this.rooms.get(code);
      const room = stored ? clone(stored) : null;
      let removed = false;
      const value = fn(room, { remove: () => (removed = true) });
      if (removed) this.rooms.delete(code);
      else if (room) this.rooms.set(code, room);
      return value;
    };
    const previous = this.locks.get(code) ?? Promise.resolve();
    const next = previous.then(run, run);
    const settled = next.catch(() => undefined);
    this.locks.set(code, settled);
    settled.then(() => {
      if (this.locks.get(code) === settled) this.locks.delete(code);
    });
    return next;
  }

  async dueRooms(codes: string[], now: number) {
    return codes.filter((code) => {
      const room = this.rooms.get(code);
      const due = room ? nextDue(room) : null;
      return due !== null && due <= now;
    });
  }

  async countGenerating(since: number) {
    return [...this.rooms.values()].filter(
      (room) => room.state === "generating" && room.generatingSince > since,
    ).length;
  }

  async addEvent(kind: string, key: string, at: number) {
    this.events.push({ kind, key, at });
  }

  async countEvents(kind: string, key: string, since: number) {
    return this.events.filter((e) => e.kind === kind && e.key === key && e.at > since).length;
  }

  async clearEvents(kind: string, key: string) {
    this.events = this.events.filter((e) => !(e.kind === kind && e.key === key));
  }

  async logGeneration(row: GenerationLogRow) {
    this.generationLog.push(clone(row));
  }

  async logQuestion(row: QuestionLogRow) {
    this.questionLog.set(`${row.gameId}:${row.questionIndex}`, clone(row));
  }
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS trivia_rooms (
  code             text PRIMARY KEY,
  doc              jsonb NOT NULL,
  next_due         bigint,
  generating_since bigint,
  updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS trivia_events (
  kind text   NOT NULL,
  key  text   NOT NULL,
  at   bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS trivia_events_lookup ON trivia_events (kind, key, at);
-- Durable logs for improving the questions (and training data later). Never expire.
CREATE TABLE IF NOT EXISTS trivia_generations (
  game_id        text PRIMARY KEY,
  room_code      text NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  model          text NOT NULL,
  players        jsonb NOT NULL,
  question_count int NOT NULL,
  cost_usd       numeric NOT NULL,
  duration_ms    int NOT NULL,
  call_count     int NOT NULL,
  reviews        jsonb NOT NULL
);
CREATE TABLE IF NOT EXISTS trivia_question_log (
  game_id        text NOT NULL,
  question_index int  NOT NULL,
  room_code      text NOT NULL,
  interest       text NOT NULL,
  picked_by      text,
  question       jsonb NOT NULL,
  answers        jsonb NOT NULL,
  ratings        jsonb NOT NULL,
  players        jsonb NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (game_id, question_index)
);
CREATE TABLE IF NOT EXISTS socket_io_attachments (
  id         bigserial UNIQUE,
  created_at timestamptz DEFAULT now(),
  payload    bytea
);
`;

/** Rooms nobody has touched in this long are deleted. */
const ROOM_TTL = "12 hours";
const EVENT_TTL_MS = 24 * 60 * 60 * 1000;

export class PgStore implements Store {
  private ready: Promise<void>;
  private logging: Promise<void> = Promise.resolve();

  constructor(private pool: Pool) {
    this.ready = pool.query(SCHEMA).then(() => undefined);
  }

  private async query(text: string, values: unknown[] = []) {
    await this.ready;
    return this.pool.query(text, values);
  }

  async insertRoom(room: RoomDoc) {
    // Housekeeping rides along with room creation; it's rare and cheap.
    await this.query(`DELETE FROM trivia_rooms WHERE updated_at < now() - interval '${ROOM_TTL}'`);
    await this.query(`DELETE FROM trivia_events WHERE at < $1`, [Date.now() - EVENT_TTL_MS]);
    const result = await this.query(
      `INSERT INTO trivia_rooms (code, doc, next_due, generating_since)
       VALUES ($1, $2, $3, $4) ON CONFLICT (code) DO NOTHING RETURNING code`,
      [room.code, room, nextDue(room), room.generatingSince || null],
    );
    return result.rowCount === 1;
  }

  async getRoom(code: string) {
    const result = await this.query(`SELECT doc FROM trivia_rooms WHERE code = $1`, [code]);
    return (result.rows[0]?.doc as RoomDoc | undefined) ?? null;
  }

  async peek(code: string, playerId: string) {
    const result = await this.query(
      `SELECT coalesce((doc->>'rev')::int, 0) AS rev, doc->'sockets'->>$2 AS socket_id
         FROM trivia_rooms WHERE code = $1`,
      [code, playerId],
    );
    const row = result.rows[0];
    return row ? { rev: row.rev as number, socketId: row.socket_id as string | null } : null;
  }

  async withRoom<T>(code: string, fn: (room: RoomDoc | null, control: RoomControl) => T) {
    await this.ready;
    const client: PoolClient = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const result = await client.query(
        `SELECT doc FROM trivia_rooms WHERE code = $1 FOR UPDATE`,
        [code],
      );
      const room = (result.rows[0]?.doc as RoomDoc | undefined) ?? null;
      let removed = false;
      const value = fn(room, { remove: () => (removed = true) });
      if (removed) {
        await client.query(`DELETE FROM trivia_rooms WHERE code = $1`, [code]);
      } else if (room) {
        await client.query(
          `UPDATE trivia_rooms
             SET doc = $2, next_due = $3, generating_since = $4, updated_at = now()
           WHERE code = $1`,
          [code, room, nextDue(room), room.state === "generating" ? room.generatingSince : null],
        );
      }
      await client.query("COMMIT");
      return value;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async dueRooms(codes: string[], now: number) {
    if (codes.length === 0) return [];
    const result = await this.query(
      `SELECT code FROM trivia_rooms WHERE code = ANY($1) AND next_due <= $2`,
      [codes, now],
    );
    return result.rows.map((row) => row.code as string);
  }

  async countGenerating(since: number) {
    const result = await this.query(
      `SELECT count(*)::int AS n FROM trivia_rooms WHERE generating_since > $1`,
      [since],
    );
    return result.rows[0].n as number;
  }

  async addEvent(kind: string, key: string, at: number) {
    await this.query(`INSERT INTO trivia_events (kind, key, at) VALUES ($1, $2, $3)`, [
      kind,
      key,
      at,
    ]);
  }

  async countEvents(kind: string, key: string, since: number) {
    const result = await this.query(
      `SELECT count(*)::int AS n FROM trivia_events WHERE kind = $1 AND key = $2 AND at > $3`,
      [kind, key, since],
    );
    return result.rows[0].n as number;
  }

  async clearEvents(kind: string, key: string) {
    await this.query(`DELETE FROM trivia_events WHERE kind = $1 AND key = $2`, [kind, key]);
  }

  async logGeneration(row: GenerationLogRow) {
    await this.query(
      `INSERT INTO trivia_generations
         (game_id, room_code, model, players, question_count, cost_usd, duration_ms, call_count, reviews)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (game_id) DO NOTHING`,
      [
        row.gameId,
        row.roomCode,
        row.model,
        JSON.stringify(row.players),
        row.questionCount,
        row.costUsd,
        Math.round(row.durationMs),
        row.callCount,
        JSON.stringify(row.reviews),
      ],
    );
  }

  /** Written one at a time: out of order, an older row would overwrite the latest ratings. */
  logQuestion(row: QuestionLogRow) {
    const write = this.logging.then(() => this.writeQuestion(row));
    this.logging = write.catch(() => undefined);
    return write;
  }

  private async writeQuestion(row: QuestionLogRow) {
    await this.query(
      `INSERT INTO trivia_question_log
         (game_id, question_index, room_code, interest, picked_by, question, answers, ratings, players)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (game_id, question_index) DO UPDATE
         SET answers = EXCLUDED.answers, ratings = EXCLUDED.ratings,
             players = EXCLUDED.players, updated_at = now()`,
      [
        row.gameId,
        row.questionIndex,
        row.roomCode,
        row.interest,
        row.pickedBy,
        JSON.stringify(row.question),
        JSON.stringify(row.answers),
        JSON.stringify(row.ratings),
        JSON.stringify(row.players),
      ],
    );
  }

  /** Tests only: start from an empty database. */
  async truncateAll() {
    await this.query(`TRUNCATE trivia_rooms, trivia_events`);
  }

  async close() {
    await this.pool.end();
  }
}
