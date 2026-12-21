// Game sound effects, synthesized with the Web Audio API: no audio files to load.
// Browsers only allow sound after a user gesture, so the context unlocks on the
// first tap or key press (the host always clicks "Start game" anyway).

export type Sfx =
  | "join"
  | "ready"
  | "start"
  | "question"
  | "tick"
  | "tickLast"
  | "answered"
  | "tap"
  | "timeUp"
  | "reveal"
  | "correct"
  | "wrong"
  | "fanfare";

const MUTE_KEY = "trivia:muted";
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = typeof localStorage !== "undefined" && localStorage.getItem(MUTE_KEY) === "1";
const listeners = new Set<(muted: boolean) => void>();

function audio(): AudioContext | null {
  if (ctx) return ctx;
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  ctx = new Ctor();
  master = ctx.createGain();
  master.gain.value = 0.5;
  master.connect(ctx.destination);
  return ctx;
}

function unlock() {
  const ac = audio();
  if (ac && ac.state === "suspended") void ac.resume();
}
if (typeof window !== "undefined") {
  window.addEventListener("pointerdown", unlock, { passive: true });
  window.addEventListener("keydown", unlock);
}

export function isMuted() {
  return muted;
}

export function setMuted(value: boolean) {
  muted = value;
  localStorage.setItem(MUTE_KEY, value ? "1" : "0");
  listeners.forEach((fn) => fn(value));
}

export function onMuteChange(fn: (muted: boolean) => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

type Wave = OscillatorType;

/** One note: frequency (Hz), start offset and length (s), with a quick attack and decay. */
function tone(
  freq: number,
  at: number,
  dur: number,
  { type = "triangle" as Wave, vol = 0.6, slideTo = 0 } = {},
) {
  const ac = ctx!;
  const t = ac.currentTime + at;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(vol, t + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(gain).connect(master!);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

/** Filtered noise burst, for whooshes and drum hits. */
function noise(at: number, dur: number, { vol = 0.4, from = 800, to = 4000, q = 1 } = {}) {
  const ac = ctx!;
  const t = ac.currentTime + at;
  const buffer = ac.createBuffer(1, Math.ceil(ac.sampleRate * dur), ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const src = ac.createBufferSource();
  src.buffer = buffer;
  const filter = ac.createBiquadFilter();
  filter.type = "bandpass";
  filter.Q.value = q;
  filter.frequency.setValueAtTime(from, t);
  filter.frequency.exponentialRampToValueAtTime(to, t + dur);
  const gain = ac.createGain();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(vol, t + dur * 0.3);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(filter).connect(gain).connect(master!);
  src.start(t);
}

// Note frequencies (equal temperament).
const N = {
  C4: 261.63, E4: 329.63, G4: 392.0, A4: 440.0,
  C5: 523.25, D5: 587.33, E5: 659.25, G5: 783.99, A5: 880.0,
  C6: 1046.5, E6: 1318.5, G6: 1568.0,
};

const SOUNDS: Record<Sfx, () => void> = {
  // A player joined the lobby: quick rising pop.
  join: () => tone(N.C5, 0, 0.18, { type: "sine", slideTo: N.C6, vol: 0.5 }),
  // A player is ready: two-note ding.
  ready: () => {
    tone(N.E5, 0, 0.16, { type: "sine" });
    tone(N.A5, 0.09, 0.3, { type: "sine" });
  },
  // Game starting: whoosh up into a chord.
  start: () => {
    noise(0, 0.6, { from: 300, to: 5000, vol: 0.35 });
    [N.C5, N.E5, N.G5].forEach((f) => tone(f, 0.5, 0.6, { vol: 0.3 }));
  },
  // New question on screen: bright arpeggio.
  question: () => {
    [N.C5, N.E5, N.G5, N.C6].forEach((f, i) =>
      tone(f, i * 0.07, 0.25, { type: "square", vol: 0.18 }),
    );
  },
  // Countdown, last five seconds.
  tick: () => tone(1200, 0, 0.05, { type: "square", vol: 0.15 }),
  tickLast: () => tone(1600, 0, 0.08, { type: "square", vol: 0.22 }),
  // Someone locked in (TV).
  answered: () => tone(N.G5, 0, 0.1, { type: "sine", slideTo: N.C6, vol: 0.35 }),
  // My own answer tap (phone).
  tap: () => tone(N.A4, 0, 0.08, { type: "sine", slideTo: N.E5, vol: 0.4 }),
  // Clock ran out: descending buzz.
  timeUp: () => tone(N.A4, 0, 0.45, { type: "sawtooth", slideTo: 110, vol: 0.25 }),
  // Answer revealed: drum hit and a sting.
  reveal: () => {
    noise(0, 0.15, { from: 150, to: 80, vol: 0.6, q: 0.7 });
    tone(N.G4, 0.05, 0.15, { type: "square", vol: 0.2 });
    tone(N.C5, 0.18, 0.45, { type: "square", vol: 0.22 });
  },
  // Phone result.
  correct: () => {
    tone(N.E5, 0, 0.12, { vol: 0.5 });
    tone(N.G5, 0.1, 0.12, { vol: 0.5 });
    tone(N.C6, 0.2, 0.35, { vol: 0.5 });
  },
  wrong: () => {
    tone(N.E4, 0, 0.22, { type: "sawtooth", vol: 0.22 });
    tone(N.C4, 0.2, 0.4, { type: "sawtooth", vol: 0.22, slideTo: 240 });
  },
  // Final results.
  fanfare: () => {
    const notes = [N.G4, N.C5, N.E5, N.G5, N.E5, N.G5];
    const times = [0, 0.15, 0.3, 0.45, 0.7, 0.85];
    notes.forEach((f, i) => tone(f, times[i], i === 5 ? 0.9 : 0.2, { type: "square", vol: 0.2 }));
    [N.C5, N.E5, N.G5, N.C6].forEach((f) => tone(f, 0.85, 1.1, { vol: 0.22 }));
    noise(0.85, 0.5, { from: 3000, to: 9000, vol: 0.15 });
  },
};

export function play(name: Sfx) {
  if (muted) return;
  const ac = audio();
  if (!ac || !master) return;
  if (ac.state === "suspended") void ac.resume();
  try {
    SOUNDS[name]();
  } catch {
    // Sound is decoration; never let it break the game.
  }
}
