import type { Awake } from "@trivia/shared";

// Keeps the screen on during a game, so phones don't sleep and drop their connection.
// The Wake Lock API does it where it works. Where it is missing or refused (older
// iPhones, some in-app browsers, low power mode), a tiny silent looping video does the
// same, but browsers only let a video start from a tap.
// public/keep-awake.* come from NoSleep.js by Rich Tibbett (MIT licence).

let lock: WakeLockSentinel | null = null;
let video: HTMLVideoElement | null = null;
let useVideo = false;

/** How the screen is being kept on right now. Sent to the server's connection log. */
export function awakeState(): Awake {
  if (lock && !lock.released) return "lock";
  if (video && !video.paused) return "video";
  return "off";
}

function makeVideo() {
  const element = document.createElement("video");
  element.setAttribute("playsinline", "");
  element.setAttribute("title", "Keeping the screen on");
  for (const type of ["webm", "mp4"]) {
    const source = document.createElement("source");
    source.src = `/keep-awake.${type}`;
    source.type = `video/${type}`;
    element.appendChild(source);
  }
  element.loop = true;
  // Jumping around keeps it from ever ending; iOS lets the screen sleep on a short loop.
  element.addEventListener("timeupdate", () => {
    if (element.currentTime > 0.5) element.currentTime = Math.random() / 2;
  });
  return element;
}

/** Keep the screen on until the returned function is called. */
export function keepAwake(): () => void {
  let stopped = false;
  let asking = false;

  const ask = async () => {
    // The browser drops the lock whenever the page is hidden, so this runs again on return.
    if (stopped || asking || document.hidden || awakeState() === "lock") return;
    if (!("wakeLock" in navigator)) {
      useVideo = true;
      return;
    }
    asking = true;
    try {
      lock = await navigator.wakeLock.request("screen");
      useVideo = false;
      video?.pause();
      if (stopped) void lock.release();
    } catch {
      useVideo = true;
    } finally {
      asking = false;
    }
  };
  const onTap = () => {
    if (useVideo && awakeState() === "off") {
      video ??= makeVideo();
      video.play().catch(() => undefined);
    }
    void ask();
  };

  void ask();
  document.addEventListener("visibilitychange", ask);
  document.addEventListener("click", onTap);
  return () => {
    stopped = true;
    document.removeEventListener("visibilitychange", ask);
    document.removeEventListener("click", onTap);
    void lock?.release();
    lock = null;
    video?.pause();
  };
}
