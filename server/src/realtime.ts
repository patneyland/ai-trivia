import { createAdapter } from "@socket.io/postgres-adapter";
import { Pool } from "pg";
import { attachTrivia, type TriviaServer } from "./socket-handlers";
import { MemoryStore, PgStore, type Store } from "./store";

/**
 * Give a Socket.IO server its store. With DATABASE_URL (Neon) rooms live in Postgres
 * and a Postgres adapter relays broadcasts between server copies, so any copy can
 * serve any room. Without it everything stays in this process.
 */
export function setUpTrivia(io: TriviaServer): Store {
  const url = process.env.DATABASE_URL;
  if (!url) {
    const store = new MemoryStore();
    attachTrivia(io, store);
    return store;
  }
  // Use Neon's direct address (no -pooler): the adapter holds a LISTEN connection.
  const pool = new Pool({ connectionString: url, max: 5, idleTimeoutMillis: 30_000 });
  pool.on("error", (error) => console.error("[postgres]", error));
  const store = new PgStore(pool);
  io.adapter(createAdapter(pool));
  attachTrivia(io, store);
  return store;
}
