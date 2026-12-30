// Game audio, synthesized with the Web Audio API: no files to load or license.
//
// Browsers keep audio blocked until someone clicks on the page. A host page that was
// reloaded or opened from a link has had no click yet, so everything plays silently.
// audioBlocked() / onAudioState() let the TV show a "turn on sound" button for that.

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

export type Track = "lobby" | "loading" | "game" | null;

const MUTE_KEY = "trivia:muted";
const MUSIC_KEY = "trivia:music";

let ctx: BaseAudioContext | null = null;
let sfxBus: GainNode | null = null;
let musicBus: GainNode | null = null;
let muted = readFlag(MUTE_KEY, false);
let musicOn = readFlag(MUSIC_KEY, true);
const listeners = new Set<() => void>();

function readFlag(key: string, fallback: boolean) {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : v === "1";
  } catch {
    return fallback;
  }
}

function notify() {
  listeners.forEach((fn) => fn());
}

/** Build the graph on a context: sfx and music buses into a compressor (loud, no clipping). */
function wire(ac: BaseAudioContext) {
  const comp = ac.createDynamicsCompressor();
  comp.threshold.value = -18;
  comp.knee.value = 12;
  comp.ratio.value = 6;
  comp.attack.value = 0.003;
  comp.release.value = 0.2;
  const out = ac.createGain();
  out.gain.value = 1.3; // make-up gain after compression
  comp.connect(out).connect(ac.destination);
  sfxBus = ac.createGain();
  sfxBus.gain.value = muted ? 0 : 1;
  sfxBus.connect(comp);
  musicBus = ac.createGain();
  musicBus.gain.value = muted || !musicOn ? 0 : 0.55;
  musicBus.connect(comp);
}

function audio(): AudioContext | null {
  if (ctx) return ctx as AudioContext;
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  // "balanced" keeps a little more sound in hand than the default, for slow TVs.
  const ac = new Ctor({ latencyHint: "balanced" });
  ctx = ac;
  wire(ac);
  ac.onstatechange = notify;
  return ac;
}

function unlock() {
  const ac = audio();
  if (ac && ac.state !== "running") void ac.resume().then(notify);
}

if (typeof window !== "undefined") {
  audio(); // created now (suspended until a click) so the TV can tell it is blocked
  window.addEventListener("pointerdown", unlock, { passive: true });
  window.addEventListener("keydown", unlock);
}

/** True while the browser is holding sound back until someone clicks. */
export function audioBlocked() {
  return !!ctx && (ctx as AudioContext).state !== "running";
}

export function enableAudio() {
  unlock();
}

export function onAudioState(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function isMuted() {
  return muted;
}

export function isMusicOn() {
  return musicOn;
}

function applyGains() {
  if (!ctx || !sfxBus || !musicBus) return;
  const t = ctx.currentTime;
  sfxBus.gain.setTargetAtTime(muted ? 0 : 1, t, 0.05);
  musicBus.gain.setTargetAtTime(muted || !musicOn ? 0 : 0.55, t, 0.15);
}

export function setMuted(value: boolean) {
  muted = value;
  localStorage.setItem(MUTE_KEY, value ? "1" : "0");
  applyGains();
  notify();
}

export function setMusicOn(value: boolean) {
  musicOn = value;
  localStorage.setItem(MUSIC_KEY, value ? "1" : "0");
  applyGains();
  notify();
}

// ---------------------------------------------------------------- instruments

type Wave = OscillatorType;

/** One note into a bus: quick attack, exponential decay. `at` is an absolute context time. */
function note(
  bus: AudioNode,
  freq: number,
  t: number,
  dur: number,
  { type = "triangle" as Wave, vol = 0.6, slideTo = 0 } = {},
) {
  const ac = bus.context;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(gain).connect(bus);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

let noiseBuffer: AudioBuffer | null = null;
function noiseSrc(ac: BaseAudioContext) {
  if (!noiseBuffer || noiseBuffer.sampleRate !== ac.sampleRate) {
    noiseBuffer = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  const src = ac.createBufferSource();
  src.buffer = noiseBuffer;
  return src;
}

/** Filtered noise: whooshes, hats, snares. */
function noise(
  bus: AudioNode,
  t: number,
  dur: number,
  { vol = 0.4, from = 800, to = 4000, q = 1, type = "bandpass" as BiquadFilterType } = {},
) {
  const ac = bus.context;
  const src = noiseSrc(ac);
  const filter = ac.createBiquadFilter();
  filter.type = type;
  filter.Q.value = q;
  filter.frequency.setValueAtTime(from, t);
  filter.frequency.exponentialRampToValueAtTime(to, t + dur);
  const gain = ac.createGain();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.01, dur * 0.3));
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(filter).connect(gain).connect(bus);
  src.start(t, 0, dur + 0.02);
}

function kick(bus: AudioNode, t: number, vol = 0.9) {
  note(bus, 150, t, 0.22, { type: "sine", slideTo: 45, vol });
}

const N = {
  A2: 110.0, C3: 130.81, D3: 146.83, E3: 164.81, F3: 174.61, G3: 196.0, A3: 220.0,
  C4: 261.63, E4: 329.63, G4: 392.0, A4: 440.0, B4: 493.88,
  C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.0,
  C6: 1046.5,
};

// ---------------------------------------------------------------- sound effects

const SOUNDS: Record<Sfx, (bus: AudioNode, t: number) => void> = {
  // Player joined: bouncy two-step pop, long enough to hear across a room.
  join: (b, t) => {
    note(b, N.C5, t, 0.16, { type: "square", vol: 0.35, slideTo: N.G5 });
    note(b, N.G5, t + 0.12, 0.28, { type: "square", vol: 0.35, slideTo: N.C6 });
    note(b, N.C6, t + 0.12, 0.35, { type: "sine", vol: 0.5 });
  },
  // Player ready: bright three-note ding.
  ready: (b, t) => {
    note(b, N.E5, t, 0.2, { type: "sine", vol: 0.7 });
    note(b, N.A5, t + 0.1, 0.25, { type: "sine", vol: 0.7 });
    note(b, N.C6, t + 0.2, 0.5, { type: "sine", vol: 0.6 });
  },
  start: (b, t) => {
    noise(b, t, 0.7, { from: 300, to: 6000, vol: 0.6 });
    [N.C5, N.E5, N.G5, N.C6].forEach((f) => note(b, f, t + 0.6, 0.8, { type: "square", vol: 0.22 }));
    kick(b, t + 0.6);
  },
  question: (b, t) => {
    [N.C5, N.E5, N.G5, N.C6].forEach((f, i) => note(b, f, t + i * 0.08, 0.3, { type: "square", vol: 0.3 }));
  },
  tick: (b, t) => note(b, 1200, t, 0.08, { type: "square", vol: 0.55 }),
  tickLast: (b, t) => note(b, 1600, t, 0.14, { type: "square", vol: 0.7 }),
  answered: (b, t) => {
    note(b, N.G5, t, 0.12, { type: "square", vol: 0.3, slideTo: N.C6 });
    note(b, N.C6, t + 0.06, 0.2, { type: "sine", vol: 0.5 });
  },
  tap: (b, t) => note(b, N.A4, t, 0.1, { type: "sine", slideTo: N.E5, vol: 0.6 }),
  timeUp: (b, t) => note(b, N.A4, t, 0.6, { type: "sawtooth", slideTo: 110, vol: 0.4 }),
  reveal: (b, t) => {
    kick(b, t);
    noise(b, t, 0.18, { from: 2000, to: 1000, vol: 0.5 });
    note(b, N.G4, t + 0.05, 0.15, { type: "square", vol: 0.3 });
    note(b, N.C5, t + 0.2, 0.55, { type: "square", vol: 0.32 });
  },
  correct: (b, t) => {
    note(b, N.E5, t, 0.12, { vol: 0.7 });
    note(b, N.G5, t + 0.1, 0.12, { vol: 0.7 });
    note(b, N.C6, t + 0.2, 0.4, { vol: 0.7 });
  },
  wrong: (b, t) => {
    note(b, N.E4, t, 0.22, { type: "sawtooth", vol: 0.35 });
    note(b, N.C4, t + 0.2, 0.45, { type: "sawtooth", vol: 0.35, slideTo: 240 });
  },
  fanfare: (b, t) => {
    const notes = [N.G4, N.C5, N.E5, N.G5, N.E5, N.G5];
    const times = [0, 0.15, 0.3, 0.45, 0.7, 0.85];
    notes.forEach((f, i) => note(b, f, t + times[i], i === 5 ? 1 : 0.2, { type: "square", vol: 0.24 }));
    [N.C5, N.E5, N.G5, N.C6].forEach((f) => note(b, f, t + 0.85, 1.2, { vol: 0.22 }));
    noise(b, t + 0.85, 0.6, { from: 3000, to: 9000, vol: 0.25 });
    kick(b, t + 0.85);
  },
};

export function play(name: Sfx) {
  const ac = audio();
  if (!ac || !sfxBus || muted) return;
  if (ac.state !== "running") return; // blocked: the TV shows the "turn on sound" button
  try {
    SOUNDS[name](sfxBus, ac.currentTime + 0.01);
  } catch {
    // Sound is decoration; never let it break the game.
  }
}

// ---------------------------------------------------------------- music
// Each song is a 4-bar loop of 16 steps a bar. It is rendered to a recording once, and the
// browser's audio thread loops that, so a page too busy to run code can't make it skip.

type Song = {
  bpm: number;
  chords: number[][]; // one chord (3 freqs) per bar
  bass: number[]; // root per bar
  drums: boolean; // kick/snare backbeat
  bassSteps: number[]; // which 16th steps the bass plays
  stabSteps: number[]; // which steps the chord stabs play
  melody: (number | 0)[]; // 64 steps, 0 = rest
};

const LOBBY: Song = {
  bpm: 104,
  chords: [
    [N.C4, N.E4, N.G4],
    [N.A3, N.C4, N.E4],
    [N.F3, N.A3, N.C4],
    [N.G3, N.B4 / 2, N.D3 * 2],
  ],
  bass: [N.C3, N.A2, N.F3 / 2, N.G3 / 2],
  drums: false,
  bassSteps: [0, 6, 8, 14],
  stabSteps: [4, 12],
  melody: [
    N.E5, 0, 0, N.G5, 0, 0, N.E5, 0, N.D5, 0, N.C5, 0, 0, 0, 0, 0,
    N.C5, 0, 0, N.E5, 0, 0, N.C5, 0, N.A4, 0, 0, 0, 0, 0, 0, 0,
    N.A4, 0, 0, N.C5, 0, 0, N.F5, 0, N.E5, 0, N.C5, 0, 0, 0, 0, 0,
    N.D5, 0, 0, N.B4, 0, 0, N.G4, 0, N.B4, 0, N.D5, 0, 0, 0, 0, 0,
  ],
};

const GAME: Song = {
  bpm: 132,
  chords: [
    [N.A3, N.C4, N.E4],
    [N.F3, N.A3, N.C4],
    [N.C4, N.E4, N.G4],
    [N.G3, N.B4 / 2, N.D3 * 2],
  ],
  bass: [N.A2, N.F3 / 2, N.C3, N.G3 / 2],
  drums: true,
  bassSteps: [0, 2, 4, 6, 8, 10, 12, 14],
  stabSteps: [2, 6, 10, 14],
  melody: [
    N.A4, 0, N.C5, 0, N.E5, 0, N.C5, 0, N.A4, 0, N.C5, 0, N.E5, 0, N.G5, 0,
    N.F5, 0, N.E5, 0, N.C5, 0, N.A4, 0, N.F5, 0, N.E5, 0, N.C5, 0, 0, 0,
    N.E5, 0, N.G5, 0, N.C6, 0, N.G5, 0, N.E5, 0, N.G5, 0, N.C6, 0, N.G5, 0,
    N.D5, 0, N.B4, 0, N.G4, 0, N.B4, 0, N.D5, 0, N.G5, 0, N.D5, 0, 0, 0,
  ],
};

// While the quiz is being made: a soft, steady pulse in the game's key, no drums.
// Leaves room for the start sound and builds a little anticipation.
const LOADING: Song = {
  bpm: 112,
  chords: [
    [N.A3, N.C4, N.E4],
    [N.F3, N.A3, N.C4],
    [N.C4, N.E4, N.G4],
    [N.G3, N.B4 / 2, N.D3 * 2],
  ],
  bass: [N.A2, N.F3 / 2, N.C3, N.G3 / 2],
  drums: false,
  bassSteps: [0, 4, 8, 12],
  stabSteps: [],
  melody: [
    N.A4, 0, N.C5, 0, N.E5, 0, 0, 0, N.A4, 0, N.C5, 0, N.E5, 0, 0, 0,
    N.A4, 0, N.C5, 0, N.F5, 0, 0, 0, N.A4, 0, N.C5, 0, N.F5, 0, 0, 0,
    N.G4, 0, N.C5, 0, N.E5, 0, 0, 0, N.G4, 0, N.C5, 0, N.E5, 0, 0, 0,
    N.G4, 0, N.B4, 0, N.D5, 0, 0, 0, N.G4, 0, N.B4, 0, N.D5, 0, N.G5, 0,
  ],
};

const SONGS: Record<Exclude<Track, null>, Song> = { lobby: LOBBY, loading: LOADING, game: GAME };

const STEPS = 64;

function scheduleStep(song: Song, s: number, t: number, bus: AudioNode) {
  const bar = Math.floor(s / 16) % 4;
  const inBar = s % 16;
  const sixteenth = 60 / song.bpm / 4;
  if (song.bassSteps.includes(inBar)) note(bus, song.bass[bar], t, sixteenth * 1.8, { type: "triangle", vol: 0.55 });
  if (song.stabSteps.includes(inBar))
    song.chords[bar].forEach((f) => note(bus, f, t, sixteenth * 1.5, { type: "square", vol: 0.07 }));
  const m = song.melody[s % STEPS];
  if (m) note(bus, m, t, sixteenth * 1.9, { type: "triangle", vol: 0.22 });
  if (inBar % 2 === 0) noise(bus, t, 0.04, { from: 8000, to: 9000, vol: song.drums ? 0.12 : 0.06, type: "highpass" });
  if (song.drums) {
    if (inBar === 0 || inBar === 8) kick(bus, t, 0.7);
    if (inBar === 4 || inBar === 12) noise(bus, t, 0.12, { from: 1800, to: 1200, vol: 0.3 });
  }
}

const loopSeconds = (song: Song) => (STEPS * 60) / song.bpm / 4;

const recordings = new Map<Song, Promise<AudioBuffer>>();

/** The song played twice: looping the second time through keeps notes that ring past the end. */
function record(song: Song, sampleRate: number): Promise<AudioBuffer> {
  let recording = recordings.get(song);
  if (!recording) {
    const seconds = loopSeconds(song);
    const off = new OfflineAudioContext(1, Math.ceil(sampleRate * seconds * 2), sampleRate);
    for (let s = 0; s < STEPS * 2; s += 1) scheduleStep(song, s, (s * seconds) / STEPS, off.destination);
    recording = off.startRendering();
    recordings.set(song, recording);
  }
  return recording;
}

let current: Track = null;
let playing: { source: AudioBufferSourceNode; level: GainNode } | null = null;

/**
 * Switch the looping background track; null stops it. Safe to call repeatedly.
 * With a delay, the old track cuts out at once and the new one comes in after
 * `delay` seconds, leaving a clean gap for a sound effect.
 */
export function setTrack(track: Track, delay = 0) {
  if (track === current) return;
  current = track;
  const ac = track || playing ? audio() : null;
  if (!ac || !musicBus) return;
  const startAt = ac.currentTime + delay;
  if (playing) {
    // A quick fade, so cutting a note off doesn't click.
    playing.level.gain.setTargetAtTime(0, ac.currentTime, 0.02);
    playing.source.stop(ac.currentTime + 0.15);
    playing = null;
  }
  if (track) void startLoop(ac, musicBus, track, startAt);
}

async function startLoop(ac: AudioContext, bus: AudioNode, track: Exclude<Track, null>, startAt: number) {
  try {
    const song = SONGS[track];
    const buffer = await record(song, ac.sampleRate);
    if (current !== track || playing) return; // changed while recording
    const source = ac.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = loopSeconds(song);
    source.loopEnd = loopSeconds(song) * 2;
    const level = ac.createGain();
    source.connect(level).connect(bus);
    source.start(Math.max(startAt, ac.currentTime));
    playing = { source, level };
    // Have the other songs ready before they are needed.
    for (const next of Object.values(SONGS)) await record(next, ac.sampleRate);
  } catch (error) {
    console.warn("No music:", error); // decoration: the game goes on without it
  }
}

// ---------------------------------------------------------------- test hook

/**
 * Render a sound effect (or a bar of a song) offline and return its peak level (0-1),
 * after the same compressor chain. Used by the tests to prove sounds are not silent.
 */
export async function measure(name: Sfx | "music:lobby" | "music:game"): Promise<number> {
  const seconds = name.startsWith("music:") ? 2.5 : 2;
  const off = new OfflineAudioContext(1, Math.ceil(44100 * seconds), 44100);
  const saved = { ctx, sfxBus, musicBus, muted, musicOn };
  ctx = off;
  muted = false;
  musicOn = true;
  wire(off);
  try {
    if (name.startsWith("music:")) {
      const song = SONGS[name.slice(6) as "lobby" | "game"];
      const sixteenth = 60 / song.bpm / 4;
      for (let s = 0; s * sixteenth < seconds - 0.3; s += 1) scheduleStep(song, s, 0.01 + s * sixteenth, musicBus!);
    } else {
      SOUNDS[name as Sfx](sfxBus!, 0.01);
    }
  } finally {
    ({ ctx, sfxBus, musicBus, muted, musicOn } = saved);
  }
  const buffer = await off.startRendering();
  const data = buffer.getChannelData(0);
  let peak = 0;
  for (let i = 0; i < data.length; i++) peak = Math.max(peak, Math.abs(data[i]));
  return peak;
}
