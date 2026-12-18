import { createHash, timingSafeEqual } from "crypto";
import { GENERATION_TIMEOUT_MS } from "./game";
import type { Store } from "./store";

// Spend guards. Every game start calls the AI, so these cap what a stranger with
// the link can cost. Counts live in the store, so they hold across server copies.

function envInt(name: string, fallback: number): number {
  const value = Number(process.env[name]);
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

/** Most questions one game may ask for. */
export const MAX_QUESTIONS = envInt("MAX_QUESTIONS", 20);
/** Games (AI generations) allowed across the whole server per rolling hour. */
export const MAX_GAMES_PER_HOUR = envInt("MAX_GAMES_PER_HOUR", 20);
/** AI generations allowed to run at the same time. */
export const MAX_ACTIVE_GENERATIONS = envInt("MAX_ACTIVE_GENERATIONS", 3);
/** Wrong PIN tries allowed per address before a lockout. */
const MAX_PIN_FAILURES = 5;
const PIN_LOCKOUT_MS = 10 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

function hostPin(): string {
  return (process.env.HOST_PIN ?? "").trim();
}

export function pinRequired(): boolean {
  return hostPin().length > 0;
}

const digest = (value: string) => createHash("sha256").update(value).digest();

export type Check = { ok: true } | { ok: false; message: string };

/** Checks a host PIN, with a lockout after repeated wrong tries from one address. */
export async function checkHostPin(
  store: Store,
  pin: string | undefined,
  address: string,
  now = Date.now(),
): Promise<Check> {
  if (!pinRequired()) return { ok: true };
  if ((await store.countEvents("pin", address, now - PIN_LOCKOUT_MS)) >= MAX_PIN_FAILURES) {
    return { ok: false, message: "Too many wrong PINs. Try again in 10 minutes." };
  }
  const given = (pin ?? "").trim();
  if (given && timingSafeEqual(digest(given), digest(hostPin()))) {
    await store.clearEvents("pin", address);
    return { ok: true };
  }
  if (given) await store.addEvent("pin", address, now);
  return {
    ok: false,
    message: given ? "Wrong host PIN." : "Enter the host PIN to start a game.",
  };
}

/** Whether another game may start now. Call recordGameStart when it does. */
export async function canStartGame(store: Store, now = Date.now()): Promise<Check> {
  if ((await store.countGenerating(now - GENERATION_TIMEOUT_MS)) >= MAX_ACTIVE_GENERATIONS) {
    return { ok: false, message: "Other games are being made right now. Try again in a minute." };
  }
  if ((await store.countEvents("game", "all", now - HOUR_MS)) >= MAX_GAMES_PER_HOUR) {
    return { ok: false, message: "This server hit its game limit for the hour. Try again later." };
  }
  return { ok: true };
}

export async function recordGameStart(store: Store, now = Date.now()) {
  await store.addEvent("game", "all", now);
}

export function clampQuestionCount(count: number): number {
  return Math.min(count, MAX_QUESTIONS);
}

/** Best guess at the caller's address; hosts put the real one in x-forwarded-for. */
export function clientAddress(headers: Record<string, unknown>, fallback: string): string {
  const forwarded = headers["x-forwarded-for"];
  const first = (Array.isArray(forwarded) ? forwarded[0] : forwarded) as string | undefined;
  return first?.split(",")[0]?.trim() || fallback;
}
