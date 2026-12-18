import { createHash, timingSafeEqual } from "crypto";

// Spend guards. Every game start calls the AI, so these cap what a stranger
// with the link can cost. All settable by env var; read once at startup.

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

const pinFailures = new Map<string, number[]>();

function recentFailures(address: string, now: number): number[] {
  const kept = (pinFailures.get(address) ?? []).filter(
    (at) => now - at < PIN_LOCKOUT_MS,
  );
  if (kept.length) pinFailures.set(address, kept);
  else pinFailures.delete(address);
  return kept;
}

export type PinCheck = { ok: true } | { ok: false; message: string };

/** Checks a host PIN, with a lockout after repeated wrong tries from one address. */
export function checkHostPin(
  pin: string | undefined,
  address: string,
  now = Date.now(),
): PinCheck {
  if (!pinRequired()) return { ok: true };
  if (recentFailures(address, now).length >= MAX_PIN_FAILURES) {
    return {
      ok: false,
      message: "Too many wrong PINs. Try again in 10 minutes.",
    };
  }
  const given = (pin ?? "").trim();
  if (given && timingSafeEqual(digest(given), digest(hostPin()))) {
    pinFailures.delete(address);
    return { ok: true };
  }
  if (given) pinFailures.set(address, [...recentFailures(address, now), now]);
  return {
    ok: false,
    message: given ? "Wrong host PIN." : "Enter the host PIN to start a game.",
  };
}

const gameStarts: number[] = [];
let activeGenerations = 0;

export type StartCheck = { ok: true; release: () => void } | { ok: false; message: string };

/** Reserves a generation slot. Call release() when the AI call finishes. */
export function reserveGeneration(now = Date.now()): StartCheck {
  while (gameStarts.length && now - gameStarts[0] >= HOUR_MS) gameStarts.shift();
  if (activeGenerations >= MAX_ACTIVE_GENERATIONS) {
    return {
      ok: false,
      message: "Other games are being made right now. Try again in a minute.",
    };
  }
  if (gameStarts.length >= MAX_GAMES_PER_HOUR) {
    return {
      ok: false,
      message: "This server hit its game limit for the hour. Try again later.",
    };
  }
  gameStarts.push(now);
  activeGenerations += 1;
  let released = false;
  return {
    ok: true,
    release: () => {
      if (released) return;
      released = true;
      activeGenerations -= 1;
    },
  };
}

export function clampQuestionCount(count: number): number {
  return Math.min(count, MAX_QUESTIONS);
}

/** Best guess at the caller's address; Railway puts the real one in x-forwarded-for. */
export function clientAddress(headers: Record<string, unknown>, fallback: string): string {
  const forwarded = headers["x-forwarded-for"];
  const first = (Array.isArray(forwarded) ? forwarded[0] : forwarded) as string | undefined;
  return first?.split(",")[0]?.trim() || fallback;
}

/** Test hook: forget counters between scenarios. */
export function resetLimits() {
  pinFailures.clear();
  gameStarts.length = 0;
  activeGenerations = 0;
}
