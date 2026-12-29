import { useSyncExternalStore } from "react";
import type { Player } from "@trivia/shared";
import { socket } from "./socket";

// Selfies by photoKey. Room updates only carry the keys, so each selfie is downloaded
// once instead of with every answer and rating.

const photos = new Map<string, string>();
const listeners = new Set<() => void>();
let asking = false;

/** Download any selfies in this room that this device doesn't have yet. */
export async function fetchPhotos(players: Player[]) {
  const missing = players.flatMap(({ photoKey }) =>
    photoKey && !photos.has(photoKey) ? [photoKey] : [],
  );
  if (!missing.length || asking || !socket.connected) return;
  asking = true;
  try {
    const found: Record<string, string> = await socket.timeout(10_000).emitWithAck("get_photos", { keys: missing });
    for (const [key, photo] of Object.entries(found)) photos.set(key, photo);
    listeners.forEach((listener) => listener());
  } catch {
    // no answer: the next connection check asks again
  } finally {
    asking = false;
  }
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function usePhoto(key: string | undefined): string | undefined {
  return useSyncExternalStore(subscribe, () => (key ? photos.get(key) : undefined));
}
