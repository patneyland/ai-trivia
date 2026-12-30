import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useRoute } from "wouter";
import type { GenerationProgress, Rating, Room as RoomType } from "@trivia/shared";
import { AVATARS, scoreAnswer, topicKey } from "@trivia/shared";
import confetti from "canvas-confetti";
import { QRCodeSVG } from "qrcode.react";
import {
  AlertCircle,
  Camera,
  Check,
  Flame,
  Home,
  LoaderCircle,
  RotateCcw,
  Maximize,
  Minimize,
  Music,
  Volume2,
  VolumeX,
  WifiOff,
  X,
} from "lucide-react";
import {
  socket,
  pendingJoin,
  clearPendingJoin,
  sessionExpired,
  getTabSession,
  getDeviceSession,
  rejoin,
  leaveRoom,
  serverConfig,
} from "../lib/socket";
import { formatCode } from "../lib/room-code";
import { photoToAvatar } from "../lib/selfie";
import {
  audioBlocked,
  enableAudio,
  isMusicOn,
  isMuted,
  onAudioState,
  play,
  setMusicOn,
  setMuted,
  setTrack,
} from "../lib/sfx";
import { keepAwake } from "../lib/awake";
import { useFitToScreen } from "../lib/fit";
import { fetchPhotos, usePhoto } from "../lib/photos";
import { mixed, TOPIC_IDEAS } from "../lib/topics";
import { reconnect, serverNow, startSync } from "../lib/sync";

/** Topic ideas on the phone at a time. */
const IDEAS_SHOWN = 6;

function sortByScore(players: RoomType["players"]) {
  return [...players].sort((a, b) => b.score - a.score);
}

const RATINGS: { value: Rating; label: string; color: string }[] = [
  { value: "bad", label: "Not a good question", color: "k3" },
  { value: "okay", label: "It was okay", color: "k2" },
  { value: "great", label: "That was a great question", color: "k1" },
];

const AVATAR_COLORS = [
  "hsl(188 95% 42%)",
  "hsl(326 100% 62%)",
  "hsl(24 100% 54%)",
  "hsl(145 72% 36%)",
  "hsl(262 83% 60%)",
  "hsl(48 100% 42%)",
  "hsl(350 85% 52%)",
  "hsl(200 90% 36%)",
];

/** Colour by seat (join order), so players never share a colour until there are nine. */
function avatarColor(name: string, players: RoomType["players"]) {
  const seat = players.findIndex((player) => player.name === name);
  return AVATAR_COLORS[Math.max(0, seat) % AVATAR_COLORS.length];
}

function initial(name: string) {
  return name.trim().charAt(0).toUpperCase() || "?";
}

function Avatar({ name, size, players }: { name: string; size?: string; players: RoomType["players"] }) {
  const player = players.find((p) => p.name === name);
  const photo = usePhoto(player?.photoKey);
  const sizing = size ? { width: size, height: size, fontSize: `calc(${size} / 2)` } : {};
  if (photo) {
    return (
      <span
        className="av photo"
        aria-hidden="true"
        style={{ backgroundImage: `url(${photo})`, ...sizing }}
      />
    );
  }
  return (
    <span
      className={`av ${player?.avatar ? "emoji" : ""}`}
      aria-hidden="true"
      style={{ background: avatarColor(name, players), ...sizing }}
    >
      {player?.avatar ?? initial(name)}
    </span>
  );
}

/**
 * Progress that never sits still: between server updates it eases toward the next
 * milestone (writing is one long AI call, so there is nothing to report for a while).
 */
function useSmoothProgress(p: GenerationProgress, active: boolean, done: boolean) {
  const [shown, setShown] = useState(0);
  const ref = useRef({ p, done });
  ref.current = { p, done };
  useEffect(() => {
    if (!active) {
      setShown(0);
      return;
    }
    const id = window.setInterval(() => {
      const { p: now, done: finished } = ref.current;
      if (finished || now.percent >= 100) return setShown(100);
      const writing = now.stage === "topic_expansion" || now.stage === "question_formulation";
      const ceiling = writing ? (now.percent < 50 ? 46 : 97) : Math.min(98, now.percent + 5);
      setShown((s) => Math.max(now.percent, s + Math.max(0, ceiling - s) * 0.006));
    }, 100);
    return () => window.clearInterval(id);
  }, [active]);
  return shown;
}

const sameTopic = (a: string, b: string) => topicKey(a) === topicKey(b);

/** More dots than this don't fit, so bigger topics show a count. */
const MOST_DOTS = 8;

/** Ready/wanted for one interest, from the latest progress update. */
function topicProgress(progress: GenerationProgress, interest: string) {
  return progress.topics?.find((t) => sameTopic(t.interest, interest));
}

/** One dot per question the game needs from this topic; filled as each passes its fact-check. */
function TopicDots({ ready, wanted }: { ready: number; wanted: number }) {
  if (wanted > MOST_DOTS) return <span className="shrink-0">{ready}/{wanted}</span>;
  return (
    <span className="dots" aria-label={`${ready} of ${wanted} questions ready`}>
      {Array.from({ length: wanted }, (_, i) => (
        <i key={i} className={i < ready ? "on" : ""} />
      ))}
    </span>
  );
}

/** Which of the three steps the quiz is on: 0 writing, 1 fact-checking, 2 shuffling, 3 done. */
function makingStep(progress: GenerationProgress, ready: boolean) {
  if (ready) return 3;
  if (progress.percent >= 100) return 2;
  if (progress.stage === "fact_extraction" || progress.percent >= 50) return 1;
  return 0;
}

/** Phone: take a selfie or pick an avatar; it becomes your icon on the TV. */
function AvatarPicker({ me, players }: { me: RoomType["players"][number]; players: RoomType["players"] }) {
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  async function onPhoto(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setProblem("");
    try {
      socket.emit("set_avatar", { photo: await photoToAvatar(file) });
      setPicking(false);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "That photo could not be used.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="phone-panel space-y-4">
      <div className="flex items-center gap-4">
        <Avatar players={players} name={me.name} size="76px" />
        <div className="min-w-0 flex-1 space-y-1">
          <h2 className="heavy text-xl leading-tight">Your face on the TV</h2>
          <p className="text-sm font-bold text-gray-600">Snap a selfie or pick an avatar.</p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className={`primary-action flex cursor-pointer items-center justify-center gap-2 text-sm ${busy ? "opacity-60" : ""}`}>
          <Camera className="h-5 w-5" />
          {busy ? "Saving..." : me.photoKey ? "Retake" : "Take a selfie"}
          <input
            type="file"
            accept="image/*"
            capture="user"
            className="sr-only"
            disabled={busy}
            onChange={(event) => {
              void onPhoto(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
        </label>
        <button
          type="button"
          className="quiet-action border-[3px] border-[color:var(--ink)] text-sm"
          aria-expanded={picking}
          onClick={() => setPicking(!picking)}
        >
          {picking ? "Done" : "Pick an avatar"}
        </button>
      </div>
      {picking && (
        <div className="grid grid-cols-8 gap-1" role="group" aria-label="Avatars">
          {AVATARS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              aria-label={`Avatar ${emoji}`}
              aria-pressed={me.avatar === emoji}
              onClick={() => socket.emit("set_avatar", { avatar: emoji })}
              className={`flex aspect-square items-center justify-center rounded-full text-2xl ${me.avatar === emoji ? "bg-[color:var(--gold)] outline outline-[3px] outline-[color:var(--ink)]" : "bg-gray-100"}`}
            >
              {emoji}
            </button>
          ))}
        </div>
      )}
      {(me.photoKey || me.avatar) && (
        <button type="button" className="quiet-action text-sm" onClick={() => socket.emit("set_avatar", {})}>
          Use my initial instead
        </button>
      )}
      {problem && <p className="text-sm font-bold text-red-700">{problem}</p>}
    </div>
  );
}

function ordinal(n: number) {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] ?? s[v] ?? s[0]);
}

/** Flame + count for 2+ correct in a row; "hot" (glowing) from 3. */
function Streak({ n }: { n: number }) {
  if (n < 2) return null;
  return (
    <span className={`streak ${n >= 3 ? "hot" : ""}`} aria-label={`${n} in a row`}>
      <Flame />
      {n}
    </span>
  );
}

/** Rank before this question's points, for the up-arrows on the reveal. */
function previousRanks(players: RoomType["players"], earnedById: Record<string, number>) {
  const before = [...players].sort(
    (a, b) => b.score - (earnedById[b.id] ?? 0) - (a.score - (earnedById[a.id] ?? 0)),
  );
  return Object.fromEntries(before.map((p, i) => [p.id, i]));
}

/** The big moment of a reveal: someone catching fire, or a hot streak ending. */
function streakMoment(players: RoomType["players"]) {
  const fire = players
    .filter((p) => p.connected && (p.streak ?? 0) >= 3)
    .sort((a, b) => (b.streak ?? 0) - (a.streak ?? 0))[0];
  if (fire) {
    const n = fire.streak ?? 0;
    return { kind: "fire" as const, name: fire.name, text: n === 3 ? "is on fire" : n >= 5 ? "is unstoppable" : "is still on fire", n };
  }
  return null;
}

/** The players whose topic this question came from. */
function pickOwners(interest: string, players: RoomType["players"]) {
  if (!interest.trim()) return [];
  return players.filter((player) => player.interests.some((value) => sameTopic(value, interest)));
}

/** TV lobby setting: label, minus, value, plus. */
function Stepper(props: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}) {
  const { label, value, min, max, step, onChange } = props;
  return (
    <div className="stepper">
      <span className="lbl">{label}</span>
      <button
        type="button"
        aria-label={`Fewer ${label.toLowerCase()}`}
        disabled={value <= min}
        onClick={() => onChange(Math.max(min, Math.ceil(value / step - 1) * step))}
      >
        &minus;
      </button>
      <span className="val">{value}</span>
      <button
        type="button"
        aria-label={`More ${label.toLowerCase()}`}
        disabled={value >= max}
        onClick={() => onChange(Math.min(max, Math.floor(value / step + 1) * step))}
      >
        +
      </button>
    </div>
  );
}

/** "long"/"xlong" class so big type steps down for long text instead of overflowing. */
function lengthClass(text: string, long: number, xlong: number) {
  return text.length > xlong ? "xlong" : text.length > long ? "long" : "";
}

/**
 * Row height for a TV list, in canvas pixels, so every player fits. Everything in a row
 * is sized from it (--r in index.css).
 */
function rowHeight(space: number, rows: number, tallest: number) {
  const r = Math.min(tallest, space / Math.max(1, rows));
  return { "--r": `calc(${r.toFixed(2)} * var(--u))` } as React.CSSProperties;
}

/** The faces of everyone who picked an answer, all of them, smaller when there are many. */
function Faces({ pickers, players, win }: { pickers: RoomType["players"]; players: RoomType["players"]; win: boolean }) {
  const many = pickers.length > (win ? 8 : 5);
  const size = win ? (many ? 48 : 56) : many ? 34 : 44;
  return (
    <span className="faces">
      {pickers.map((player) => (
        <Avatar players={players} key={player.id} name={player.name} size={`calc(${size} * var(--u))`} />
      ))}
    </span>
  );
}

export function Room() {
  const [, params] = useRoute("/room/:code");
  const [, navigate] = useLocation();
  const [room, setRoom] = useState<RoomType | null>(null);
  const [playerId, setPlayerId] = useState("");
  const [elsewhere, setElsewhere] = useState(false);
  const [expired, setExpired] = useState(sessionExpired);
  const [online, setOnline] = useState(socket.connected);
  // Connections get recycled now and then (Vercel closes long-lived ones); the phone
  // is back within a second. Only say "Reconnecting" if it takes a few seconds.
  const [showOffline, setShowOffline] = useState(false);
  useEffect(() => {
    if (online) {
      setShowOffline(false);
      return;
    }
    const timer = setTimeout(() => setShowOffline(true), 3000);
    return () => clearTimeout(timer);
  }, [online]);
  const [progress, setProgress] = useState<GenerationProgress>({ stage: "topic_expansion", message: "", percent: 0 });
  const [error, setError] = useState("");
  const [interests, setInterests] = useState([""]);
  const [ideas, setIdeas] = useState(() => mixed(TOPIC_IDEAS));
  const [selectedChoice, setSelectedChoice] = useState("");
  const [timeLeft, setTimeLeft] = useState(0);
  const [answerStatus, setAnswerStatus] = useState<
    "idle" | "pending" | "accepted" | "uncertain" | "closed"
  >("idle");
  const [interestPending, setInterestPending] = useState(false);
  const [interestError, setInterestError] = useState("");
  const [answerError, setAnswerError] = useState("");
  const answerPendingRef = useRef(false);
  const interestPendingRef = useRef(false);
  const submissionRef = useRef<{
    choice: string;
    questionIndex: number;
    timerStartedAt: number;
    /** performance.now() at the tap */
    tappedAt: number;
  } | null>(null);
  const questionKeyRef = useRef("");
  questionKeyRef.current = room
    ? `${room.currentQuestion}:${room.timerStartedAt}`
    : "";
  const autoStartedReadyKeyRef = useRef("");
  const roomRef = useRef(room);
  roomRef.current = room;
  const deliverAnswerRef = useRef(deliverAnswer);
  deliverAnswerRef.current = deliverAnswer;

  /** Show this version of the room, unless a newer one is already on screen. */
  function showRoom(next: RoomType) {
    setRoom((now) => (now && now.code === next.code && now.rev > next.rev ? now : next));
    void fetchPhotos(next.players);
  }

  const fitRef = useFitToScreen<HTMLDivElement>(
    room?.state === "playing" && room.hostId !== playerId && !elsewhere,
    `${questionKeyRef.current}:${answerError}:${answerStatus}:${showOffline}:${room?.hostConnected}`,
  );

  const inRoom = room !== null;
  useEffect(() => {
    if (!inRoom || elsewhere) return;
    const stopSync = startSync({
      rev: () => roomRef.current?.rev ?? 0,
      onRoom: showRoom,
      onReplaced: () => setElsewhere(true),
    });
    const letSleep = keepAwake();
    return () => {
      stopSync();
      letSleep();
    };
  }, [inRoom, elsewhere]);

  useEffect(() => {
    if (pendingJoin) {
      showRoom(pendingJoin.room);
      setPlayerId(pendingJoin.playerId);
      clearPendingJoin();
    } else if (socket.connected) {
      // Arrived here without a fresh join (back button, reload race): claim our seat.
      const saved = getTabSession();
      if (saved && saved.code === params?.code?.toUpperCase()) rejoin(saved);
    }

    const onJoined = (payload: { room: RoomType; playerId: string }) => {
      showRoom(payload.room);
      setPlayerId(payload.playerId);
      setExpired(false);
      setElsewhere(false);
      clearPendingJoin();
      // Back after a drop: send the answer that was on its way.
      deliverAnswerRef.current();
    };

    const onUpdated = (payload: { room: RoomType }) => showRoom(payload.room);
    const onProgress = (payload: GenerationProgress) => setProgress(payload);
    const onError = (payload: { message: string }) => {
      setError(payload.message);
      interestPendingRef.current = false;
      setInterestPending(false);
    };

    const onExpired = () => {
      setExpired(true);
      setRoom(null);
    };
    const onConnected = () => setOnline(true);
    const onDisconnected = () => {
      setOnline(false);
      if (interestPendingRef.current) {
        interestPendingRef.current = false;
        setInterestPending(false);
        setInterestError("Connection lost. Please try again when connected.");
      }
    };
    socket.on("connect", onConnected);
    socket.on("session_expired", onExpired);
    socket.on("disconnect", onDisconnected);
    socket.on("connect_error", onDisconnected);
    socket.on("room_joined", onJoined);
    socket.on("room_updated", onUpdated);
    socket.on("generation_progress", onProgress);
    socket.on("generation_error", onError);
    socket.on("error", onError);
    return () => {
      socket.off("connect", onConnected);
      socket.off("session_expired", onExpired);
      socket.off("disconnect", onDisconnected);
      socket.off("connect_error", onDisconnected);
      socket.off("room_joined", onJoined);
      socket.off("room_updated", onUpdated);
      socket.off("generation_progress", onProgress);
      socket.off("generation_error", onError);
      socket.off("error", onError);
    };
  }, []);

  useEffect(() => {
    if (!params?.code || !room) return;
    if (room.code !== params.code.toUpperCase()) navigate("/");
  }, [params?.code, room, navigate]);

  useEffect(() => {
    if (!room || room.state !== "playing" || !room.timerStartedAt) return;

    const tick = () => {
      const elapsed = (serverNow() - room.timerStartedAt) / 1000;
      setTimeLeft(Math.min(room.timerSeconds, Math.max(0, room.timerSeconds - elapsed)));
    };
    tick();
    const interval = window.setInterval(tick, 100);
    return () => window.clearInterval(interval);
  }, [
    room?.state,
    room?.currentQuestion,
    room?.timerStartedAt,
    room?.timerSeconds,
  ]);

  useEffect(() => {
    if (
      room?.state === "results" &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      confetti({ particleCount: 140, spread: 70, origin: { y: 0.6 } });
    }
  }, [room?.state]);

  const me = useMemo(
    () => room?.players.find((player) => player.id === playerId),
    [room, playerId],
  );
  const isHost = room?.hostId === playerId;
  const question = room?.questions[room.currentQuestion];
  const answers = room?.answers[String(room.currentQuestion)] ?? {};
  const sortedPlayers = useMemo(
    () => (room ? sortByScore(room.players) : []),
    [room],
  );
  // Players whose phones dropped don't block the game.
  const herePlayers = room
    ? room.players.filter((player) => player.connected)
    : [];
  const making = room?.state === "generating" || room?.state === "ready";
  const shownPercent = useSmoothProgress(progress, making, room?.state === "ready");
  const allTopics = herePlayers.flatMap((p) => p.interests);
  const [spot, setSpot] = useState(0);
  useEffect(() => {
    if (!making) return;
    const id = window.setInterval(() => setSpot((n) => n + 1), 2600);
    return () => window.clearInterval(id);
  }, [making]);
  const readyPlayers = herePlayers.filter(
    (player) => player.hasSubmittedInterests,
  ).length;
  const canStartGame =
    herePlayers.length > 0 &&
    herePlayers.every((player) => player.hasSubmittedInterests);
  const answeredPlayers = room?.answeredCount ?? 0;
  const submittedInterests = Boolean(me?.hasSubmittedInterests);

  // ---- sound effects: the TV plays the room's sounds, phones only their own ----
  const [, setAudioTick] = useState(0);
  useEffect(() => onAudioState(() => setAudioTick((n) => n + 1)), []);
  const muted = isMuted();
  const musicOn = isMusicOn();
  const blocked = audioBlocked();
  // Background music on the TV: a relaxed loop between questions, a faster one while answering.
  // Changes that come with their own sound effect cut the old track and leave a gap for it.
  const trackRef = useRef("");
  useEffect(() => {
    if (!isHost || !room) return setTrack(null);
    const s = room.state;
    const track = s === "playing" || s === "revealing" ? "game" : s === "generating" || s === "ready" ? "loading" : "lobby";
    const from = trackRef.current;
    trackRef.current = track;
    const delay = !from || from === track ? 0 : track === "loading" ? 1.6 : track === "game" ? 0.7 : s === "results" ? 2.6 : 0;
    setTrack(track, delay);
  }, [isHost, room?.state]);
  useEffect(() => () => setTrack(null), []);
  // Full screen for a laptop driving the TV (hidden where the browser can't).
  const canFullscreen = typeof document !== "undefined" && !!document.fullscreenEnabled;
  const [fullscreen, setFullscreen] = useState(() => !!document.fullscreenElement);
  useEffect(() => {
    const onChange = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);
  function toggleFullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen().catch(() => {});
  }
  const sfxRef = useRef({ state: "", players: -1, ready: -1, answered: 0, question: "", tick: 0 });
  useEffect(() => {
    if (!room) return;
    const prev = sfxRef.current;
    const first = prev.state === "";
    const qKey = `${room.currentQuestion}:${room.timerStartedAt}`;
    const lobby = room.state === "lobby" || room.state === "collecting_interests";
    if (!first) {
      if (isHost) {
        if (lobby && room.players.length > prev.players && prev.players >= 0) play("join");
        else if (lobby && readyPlayers > prev.ready && prev.ready >= 0) play("ready");
        if (room.state === "generating" && prev.state !== "generating") play("start");
        if (room.state === "playing" && qKey !== prev.question) play("question");
        else if (room.state === "playing" && answeredPlayers > prev.answered) play("answered");
        if (room.state === "revealing" && prev.state === "playing") play("reveal");
        if (room.state === "results" && prev.state !== "results") play("fanfare");
      } else if (room.state === "revealing" && prev.state === "playing" && question) {
        const mine = room.answers[String(room.currentQuestion)]?.[playerId];
        if (mine) play(mine.choice === question.answer ? "correct" : "wrong");
      }
    }
    sfxRef.current = {
      ...prev,
      state: room.state,
      players: room.players.length,
      ready: readyPlayers,
      answered: answeredPlayers,
      question: room.state === "playing" ? qKey : prev.question,
    };
  }, [room, isHost, readyPlayers, answeredPlayers, question, playerId]);
  // Countdown ticks on the TV for the last five seconds.
  useEffect(() => {
    if (!isHost || room?.state !== "playing") return;
    const whole = Math.ceil(timeLeft);
    if (whole >= 1 && whole <= 5 && whole !== sfxRef.current.tick) {
      sfxRef.current.tick = whole;
      play(whole === 1 ? "tickLast" : "tick");
    }
    if (whole === 0 && sfxRef.current.tick === 1) {
      sfxRef.current.tick = -1;
      play("timeUp");
    }
    if (whole > 5) sfxRef.current.tick = 0;
  }, [timeLeft, isHost, room?.state]);

  useEffect(() => {
    if (submittedInterests) {
      interestPendingRef.current = false;
      setInterestPending(false);
    } else if (
      room?.state === "lobby" ||
      room?.state === "collecting_interests"
    ) {
      setInterests([""]);
      setInterestError("");
      interestPendingRef.current = false;
      setInterestPending(false);
    }
  }, [submittedInterests, room?.state]);

  useEffect(() => {
    setSelectedChoice("");
    setAnswerStatus("idle");
    setAnswerError("");
    answerPendingRef.current = false;
    submissionRef.current = null;
  }, [room?.currentQuestion, room?.timerStartedAt]);

  useEffect(() => {
    // Clear old progress outside the loading screen: the first update of a new
    // round can arrive before the room itself switches to "generating".
    if (room?.state === "generating") setError("");
    else if (room?.state !== "ready") setProgress({ stage: "topic_expansion", message: "", percent: 0 });
  }, [room?.state]);

  function sendAnswer(option: string) {
    if (!room || room.state !== "playing" || answerPendingRef.current || option === selectedChoice) return;
    submissionRef.current = {
      choice: option,
      questionIndex: room.currentQuestion,
      timerStartedAt: room.timerStartedAt,
      tappedAt: performance.now(),
    };
    play("tap");
    setSelectedChoice(option);
    deliverAnswer();
  }

  /**
   * Send the chosen answer until the server confirms it. If the connection is down it
   * goes out as soon as this phone is back in the game (see onJoined). Sending the same
   * choice twice is safe: the server keeps the first one's time.
   */
  function deliverAnswer() {
    const submission = submissionRef.current;
    if (!submission || answerPendingRef.current) return;
    const key = `${submission.questionIndex}:${submission.timerStartedAt}`;
    if (questionKeyRef.current !== key) return;
    setAnswerError("");
    setAnswerStatus("pending");
    if (!socket.connected) {
      setAnswerStatus("uncertain");
      return;
    }
    answerPendingRef.current = true;
    const { tappedAt, ...answer } = submission;
    const waitedMs = Math.round(performance.now() - tappedAt);
    socket.timeout(2500).emit("submit_answer", { ...answer, waitedMs }, (err, result) => {
      if (questionKeyRef.current !== key) return;
      answerPendingRef.current = false;
      if (err) {
        setAnswerStatus("uncertain");
        reconnect();
      } else if (result.accepted) {
        setSelectedChoice(result.choice);
        setAnswerStatus("accepted");
        submissionRef.current = null;
        setAnswerError("");
      } else {
        setAnswerError(result.message);
        submissionRef.current = null;
        setAnswerStatus(result.canRetry ? "idle" : "closed");
        if (result.canRetry) setSelectedChoice("");
      }
    });
  }

  useEffect(() => {
    if (!room || !isHost || room.state !== "ready") return;
    const key = `${room.code}:${room.currentQuestion}`;
    if (autoStartedReadyKeyRef.current === key) return;
    autoStartedReadyKeyRef.current = key;
    socket.emit("start_question");
  }, [room, isHost]);

  if (elsewhere) {
    return (
      <main className="setup-page">
        <div className="setup-content space-y-3 text-center">
          <h2 className="text-2xl font-bold">Playing in another tab</h2>
          <p className="text-sm text-gray-600">This game is open somewhere else on this device.</p>
          <button
            onClick={() => {
              const saved = getTabSession();
              if (saved) rejoin(saved);
            }}
            className="primary-action mt-2 w-full"
          >
            Play here instead
          </button>
        </div>
      </main>
    );
  }

  if (!room) {
    const code = params?.code?.toUpperCase() ?? "";
    const tabSaved = getTabSession();
    const deviceSaved = getDeviceSession();
    const rejoining = online && !expired && tabSaved?.code === code;
    let body;
    if (expired) {
      body = (
        <>
          <h2 className="text-2xl font-bold">This game has ended</h2>
          <p className="text-sm text-gray-600">
            The room closed. Ask the host for a new code.
          </p>
          <button
            onClick={() => navigate("/")}
            className="primary-action mt-2 w-full"
          >
            Home
          </button>
        </>
      );
    } else if (!online || rejoining) {
      body = (
        <>
          <LoaderCircle className="mx-auto h-8 w-8 animate-spin" />
          <h2 className="text-2xl font-bold">Connecting...</h2>
          <p className="text-sm text-gray-600">Getting you back into the game.</p>
        </>
      );
    } else if (deviceSaved?.code === code) {
      body = (
        <>
          <h2 className="text-2xl font-bold">Welcome back</h2>
          <p className="text-sm text-gray-600">
            Your spot in room {formatCode(code)} is saved.
          </p>
          <button
            onClick={() => rejoin(deviceSaved)}
            className="primary-action mt-2 w-full"
          >
            Rejoin game
          </button>
        </>
      );
    } else {
      body = (
        <>
          <h2 className="text-2xl font-bold">You're not in this game</h2>
          <p className="text-sm text-gray-600">
            Join room {formatCode(code)} to play.
          </p>
          <button
            onClick={() => navigate(`/join-room?code=${code}`)}
            className="primary-action mt-2 w-full"
          >
            Join this game
          </button>
        </>
      );
    }
    return (
      <main className="setup-page">
        <div className="setup-content space-y-3 text-center">{body}</div>
      </main>
    );
  }

  const total = room.questions.length || room.questionCount;
  const qNumber = room.currentQuestion + 1;
  const isLast = qNumber >= room.questions.length;
  const topicLabel = (question?.interest?.trim() || "General").toUpperCase();
  const owners = question ? pickOwners(question.interest, room.players) : [];
  const pickedBy =
    owners.length > 2
      ? `${owners[0].name} + ${owners.length - 1} others' pick`
      : owners.length
        ? `${owners.map((player) => player.name).join(" & ")}'s pick`
        : topicLabel;
  const clockPct = room.timerSeconds
    ? Math.max(0, Math.min(100, (timeLeft / room.timerSeconds) * 100))
    : 0;

  const leaveToHome = () => {
    leaveRoom();
    navigate("/");
  };

  const banners = (
    <>
      {showOffline && (
        <div role="status" className={isHost ? "banner" : "phone-panel flex items-center gap-2 text-sm font-bold"}>
          <WifiOff className="h-[1em] w-[1em] shrink-0" />
          Reconnecting... your spot and score are saved.
        </div>
      )}
      {online && !isHost && !room.hostConnected && (
        <div role="status" className="phone-panel flex items-center gap-2 text-sm font-bold">
          <WifiOff className="h-4 w-4 shrink-0" />
          The host lost connection. Waiting for them to come back...
        </div>
      )}
      {error && (
        <div role="alert" className={isHost ? "banner err" : "phone-panel flex items-start gap-2 text-sm font-bold text-red-700"}>
          <AlertCircle className="h-[1em] w-[1em] shrink-0" />
          {error}
        </div>
      )}
    </>
  );

  // ---------------- TV (host) ----------------
  if (isHost) {
    let screen: JSX.Element;
    if (room.state === "lobby" || room.state === "collecting_interests") {
      screen = (
        <>
          <div className="ticker">
            <span>AI TRIVIA NIGHT</span>
            <b>&#9679;</b>
            <span>ROOM {formatCode(room.code)}</span>
            <b>&#9679;</b>
            <span>
              {room.questionCount} QUESTIONS &middot; {room.timerSeconds}S EACH
            </span>
          </div>
          <div
            className="panel flex flex-col items-center justify-center bg-white text-[color:var(--ink)]"
            style={{ left: "calc(48 * var(--u))", width: "calc(620 * var(--u))", padding: "calc(40 * var(--u))", gap: "calc(24 * var(--u))" }}
          >
            <div className="sub" style={{ color: "var(--ink)" }}>Scan to join</div>
            <QRCodeSVG
              value={`${window.location.origin}/join-room?code=${room.code}`}
              size={480}
              style={{ width: "calc(440 * var(--u))", height: "calc(440 * var(--u))" }}
            />
            <div className="big" style={{ letterSpacing: "calc(6 * var(--u))" }}>
              {formatCode(room.code)}
            </div>
            <div className="font-bold" style={{ fontSize: "calc(24 * var(--u))" }}>
              or enter the code at {window.location.host}
            </div>
          </div>
          <div
            className="panel flex flex-col"
            style={{ left: "calc(718 * var(--u))", right: "calc(48 * var(--u))", gap: "calc(24 * var(--u))" }}
          >
            <div className="flex items-end justify-between">
              <div className="big">Who&apos;s playing</div>
              <div className="sub">
                {readyPlayers}/{herePlayers.length} ready
              </div>
            </div>
            <div
              className={`plist min-h-0 flex-1 overflow-hidden ${room.players.length > 5 ? "two" : ""}`}
              style={rowHeight(570, room.players.length > 5 ? Math.ceil(room.players.length / 2) : room.players.length, 114)}
            >
              {room.players.map((player) => (
                <div
                  key={player.id}
                  className={`prow ${player.connected ? (player.hasSubmittedInterests ? "ready" : "") : "away"}`}
                >
                  <Avatar players={room.players} name={player.name} />
                  <span className="truncate">{player.name}</span>
                  <span className="st">
                    {!player.connected
                      ? "Reconnecting..."
                      : player.hasSubmittedInterests
                        ? "Ready"
                        : "Choosing a topic"}
                  </span>
                </div>
              ))}
              {!room.players.length && (
                <div className="sub" style={{ paddingTop: "calc(24 * var(--u))" }}>
                  Waiting for players to join...
                </div>
              )}
            </div>
            <div className="settings">
              <Stepper
                label="Questions"
                value={room.questionCount}
                min={5}
                max={serverConfig?.maxQuestions ?? 50}
                step={5}
                onChange={(questionCount) =>
                  socket.emit("update_settings", { questionCount, timerSeconds: room.timerSeconds })
                }
              />
              <Stepper
                label="Seconds each"
                value={room.timerSeconds}
                min={20}
                max={60}
                step={5}
                onChange={(timerSeconds) =>
                  socket.emit("update_settings", { questionCount: room.questionCount, timerSeconds })
                }
              />
            </div>
            <button
              onClick={() => socket.emit("start_game")}
              disabled={!canStartGame}
              className="next gold disabled:opacity-40"
            >
              {canStartGame || !room.players.length ? "Start game" : "Everyone needs a topic first"}
            </button>
          </div>
          <button onClick={leaveToHome} className="quiet">
            End game
          </button>
        </>
      );
    } else if (room.state === "generating" || room.state === "ready") {
      const step = makingStep(progress, room.state === "ready");
      const topic = allTopics.length ? allTopics[spot % allTopics.length] : "";
      const line =
        step === 3
          ? "Questions ready. Here we go!"
          : step === 0
            ? `Reading up on ${topic}...`
            : step === 1
              ? `Double-checking ${topic} facts...`
              : "Shuffling the deck...";
      const steps = [
        "Writing questions",
        progress.total && step === 1 ? `Fact-checking ${progress.checked ?? 0} of ${progress.total}` : "Fact-checking on the web",
        "Shuffling the deck",
      ];
      screen = (
        <>
          <div className="ticker">
            <span>AI TRIVIA NIGHT</span>
            <b>&#9679;</b>
            <span>MAKING YOUR QUIZ</span>
          </div>
          <div
            className="panel making flex flex-col justify-center"
            style={{ left: "calc(48 * var(--u))", right: "calc(48 * var(--u))", gap: "calc(30 * var(--u))" }}
            role="status"
          >
            <div className="flex items-end justify-between" style={{ gap: "calc(24 * var(--u))" }}>
              <div className="big" style={{ fontSize: "calc(110 * var(--u))" }}>
                Making your quiz
              </div>
              <div className="pct">{Math.floor(shownPercent)}%</div>
            </div>
            <div key={line} className="sub line-in">{line}</div>
            <div
              className="progress live"
              role="progressbar"
              aria-label="Quiz preparation"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.floor(shownPercent)}
            >
              <div style={{ width: `${Math.max(3, shownPercent)}%` }} />
            </div>
            <div className="steps flex">
              {steps.map((label, i) => (
                <div key={i} className={`step flex items-center ${i < step ? "done" : i === step ? "active" : ""}`}>
                  {i < step ? <Check /> : i === step ? <LoaderCircle className="spin" /> : <span className="num">{i + 1}</span>}
                  <span>{label}</span>
                </div>
              ))}
            </div>
            <div className="makers flex flex-wrap">
              {herePlayers.map((player, i) => {
                const counts = player.interests.map((interest) => topicProgress(progress, interest));
                const full = counts.length > 0 && counts.every((c) => c && c.ready >= c.wanted);
                return (
                  <div key={player.id} className={`maker heavy flex items-center k${i % 4} ${full ? "full" : ""}`}>
                    <Avatar players={room.players} name={player.name} size="calc(56 * var(--u))" />
                    <div className="min-w-0">
                      <div className="who">{player.name}</div>
                      {player.interests.map((interest, j) => {
                        const c = counts[j];
                        return (
                          <div key={interest} className="topic flex items-center">
                            <span className="truncate">{interest}</span>
                            {c && <TopicDots ready={c.ready} wanted={c.wanted} />}
                          </div>
                        );
                      })}
                    </div>
                    {full && <Check className="tick" />}
                  </div>
                );
              })}
            </div>
          </div>
        </>
      );
    } else if (room.state === "playing" && question) {
      screen = (
        <>
          <div className="ticker">
            <span>AI TRIVIA NIGHT</span>
            <b>&#9679;</b>
            <span className="truncate">{topicLabel}</span>
            <span className="right">
              {herePlayers.map((player) => (
                <span key={player.id} className={`av-wrap ${(player.streak ?? 0) >= 3 ? "onfire" : ""}`}>
                  <Avatar players={room.players} name={player.name} />
                  {(player.streak ?? 0) >= 3 && <Flame className="badge" aria-label="on fire" />}
                </span>
              ))}
            </span>
          </div>
          <div className={`q ${lengthClass(question.text, 110, 160)}`}>
            <span className="no">Q{qNumber}.</span>
            {question.text}
          </div>
          <div className="pick">
            {owners.slice(0, 2).map((player) => (
              <Avatar key={player.id} players={room.players} name={player.name} />
            ))}
            <span>{pickedBy} &middot; question {qNumber} of {total}</span>
          </div>
          <div className="clock" role="timer" aria-label={`${Math.ceil(timeLeft)} seconds left`}>
            <div className="n">{Math.ceil(timeLeft)}</div>
            <div className="l">SECONDS</div>
            <div className="bar" style={{ width: `${clockPct}%` }} />
          </div>
          <div className="answered">
            {answeredPlayers} of {herePlayers.length} answered
          </div>
          <div className="grid4">
            {question.options.map((option, i) => (
              <div key={option} className={`blk k${i} ${lengthClass(option, 28, 50)}`}>
                <span className="tag-box">{String(i + 1).padStart(2, "0")}</span>
                {option}
              </div>
            ))}
          </div>
        </>
      );
    } else if (room.state === "revealing" && question) {
      const correctIndex = question.options.indexOf(question.answer);
      const order = [
        correctIndex,
        ...question.options.map((_, i) => i).filter((i) => i !== correctIndex),
      ].filter((i) => i >= 0);
      const rows = sortedPlayers.map((player) => {
        const a = answers[player.id];
        const earned = a
          ? scoreAnswer(a.choice === question.answer, a.timeMs, room.timerSeconds)
          : 0;
        return { player, a, earned };
      });
      const prevRank = previousRanks(
        room.players,
        Object.fromEntries(rows.map((row) => [row.player.id, row.earned])),
      );
      const moment = streakMoment(room.players);
      screen = (
        <>
          <div className="ticker">
            <span>AI TRIVIA NIGHT</span>
            <b>&#9679;</b>
            <span>
              QUESTION {qNumber} OF {total}
            </span>
            <b>&#9679;</b>
            <span className="truncate">{topicLabel}</span>
          </div>
          <div className={`rq ${lengthClass(question.text, 120, 999)}`}>{question.text}</div>
          <div className="rgrid">
            {order.map((i) => {
              const option = question.options[i];
              const pickers = room.players.filter(
                (player) => answers[player.id]?.choice === option,
              );
              const win = i === correctIndex;
              return (
                <div
                  key={option}
                  className={`blk ${win ? "win" : "out"} ${lengthClass(option, win ? 32 : 18, win ? 999 : 34)}`}
                >
                  <span className="tag-box">{String(i + 1).padStart(2, "0")}</span>
                  <div className="c" aria-label={`${pickers.length} players chose this answer`}>
                    {win && <span className="stamp">CORRECT</span>}
                    <Faces pickers={pickers} players={room.players} win={win} />
                    <span>{pickers.length}</span>
                  </div>
                  {option}
                </div>
              );
            })}
          </div>
          <div className="side">
            <div className="scores">
              <div className="head">
                <div className="kicker">THIS ROUND</div>
                <div className="rated">
                  {Object.keys(room.ratings?.[String(room.currentQuestion)] ?? {}).length}/{herePlayers.length} rated
                </div>
              </div>
              <div className="rows" style={rowHeight(moment ? 500 : 680, rows.length, 86)}>
                {rows.map(({ player, a, earned }) => (
                  <div key={player.id} className={`row ${(player.streak ?? 0) >= 3 ? "hot" : ""}`}>
                    <span className="av-wrap">
                      <Avatar players={room.players} name={player.name} />
                      <Streak n={player.streak ?? 0} />
                    </span>
                    <span className="nm">{player.name}</span>
                    {(() => {
                      const up = (prevRank[player.id] ?? 0) - rows.findIndex((row) => row.player.id === player.id);
                      return up > 0 ? <span className="up" aria-label={`up ${up}`}>&#9650;{up}</span> : null;
                    })()}
                    <span className="tm">{a ? `${(a.timeMs / 1000).toFixed(1)}s` : "no answer"}</span>
                    <span className={`g ${earned ? "" : "z"}`}>+{earned}</span>
                    <span className="tot">{player.score}</span>
                  </div>
                ))}
              </div>
            </div>
            {moment && (
              <div className="callout" role="status">
                <Flame />
                <span>
                  {moment.name} {moment.text}
                  <small>{moment.n} in a row</small>
                </span>
              </div>
            )}
            <button onClick={() => socket.emit("next_question")} className="next">
              {isLast ? "See final results" : "Next question"}
            </button>
          </div>
        </>
      );
    } else if (room.state === "results") {
      const winner = sortedPlayers[0];
      screen = (
        <>
          <div className="ticker">
            <span>AI TRIVIA NIGHT</span>
            <b>&#9679;</b>
            <span>FINAL RESULTS</span>
          </div>
          <div
            className="panel flex flex-col"
            style={{ left: "calc(48 * var(--u))", width: "calc(1100 * var(--u))", gap: "calc(16 * var(--u))" }}
          >
            <div className="plist" style={rowHeight(922, sortedPlayers.length, 114)}>
              {sortedPlayers.map((player, index) => (
                <div
                  key={player.id}
                  className={`prow ${["first", "second", "third"][index] ?? ""}`}
                >
                  <span className="place">{index + 1}</span>
                  <Avatar players={room.players} name={player.name} />
                  <span className="truncate">{player.name}</span>
                  <span className="score">{player.score}</span>
                </div>
              ))}
            </div>
          </div>
          <div
            className="panel flex flex-col justify-between"
            style={{ right: "calc(48 * var(--u))", width: "calc(660 * var(--u))" }}
          >
            <div className="flex flex-col" style={{ gap: "calc(24 * var(--u))" }}>
              <div className="sub">And the winner is</div>
              <div className="big" style={{ fontSize: "calc(120 * var(--u))", color: "var(--gold)" }}>
                {winner?.name ?? "Nobody"}
              </div>
              {(() => {
                const best = [...room.players].sort((a, b) => (b.bestStreak ?? 0) - (a.bestStreak ?? 0))[0];
                return best && (best.bestStreak ?? 0) >= 2 ? (
                  <div className="sub flex items-center" style={{ gap: "calc(12 * var(--u))" }}>
                    Longest streak: {best.name}
                    <Streak n={best.bestStreak ?? 0} />
                  </div>
                ) : null;
              })()}
            </div>
            <div className="flex flex-col" style={{ gap: "calc(20 * var(--u))" }}>
              <button onClick={() => socket.emit("collect_interests")} className="next gold">
                <RotateCcw style={{ width: "1em", height: "1em", marginRight: "0.4em" }} />
                Play again
              </button>
              <button onClick={leaveToHome} className="next">
                <Home style={{ width: "1em", height: "1em", marginRight: "0.4em" }} />
                Home
              </button>
            </div>
          </div>
        </>
      );
    } else {
      screen = (
        <>
          <div className="ticker">
            <span>AI TRIVIA NIGHT</span>
          </div>
          <div className="panel flex items-center justify-center" style={{ left: 0, right: 0 }}>
            <LoaderCircle className="animate-spin" style={{ width: "calc(80 * var(--u))", height: "calc(80 * var(--u))" }} />
          </div>
        </>
      );
    }
    return (
      <div className="tv-viewport">
        <div className="stage-glow" />
        <div className="stage-rays" />
        <div className="tv">
          {screen}
          {banners}
          <div className="sound-controls">
            <button
              onClick={() => setMuted(!muted)}
              aria-label={muted ? "Turn sound on" : "Turn sound off"}
              aria-pressed={!muted}
            >
              {muted ? <VolumeX /> : <Volume2 />}
            </button>
            <button
              onClick={() => setMusicOn(!musicOn)}
              aria-label={musicOn ? "Turn music off" : "Turn music on"}
              aria-pressed={musicOn}
              className={musicOn && !muted ? "" : "off"}
            >
              <Music />
            </button>
            {canFullscreen && (
              <button
                onClick={toggleFullscreen}
                aria-label={fullscreen ? "Exit full screen" : "Full screen"}
              >
                {fullscreen ? <Minimize /> : <Maximize />}
              </button>
            )}
          </div>
          {blocked && !muted && (
            <button
              className="sound-unlock"
              onClick={() => {
                enableAudio();
                window.setTimeout(() => play("ready"), 120);
              }}
            >
              <Volume2 /> Click to turn on sound
            </button>
          )}
        </div>
      </div>
    );
  }

  // ---------------- phone (player) ----------------
  // Ideas nobody has taken yet, so the table ends up with different topics.
  const taken = new Set([...allTopics, ...interests].map(topicKey));
  const freeIdeas = ideas.filter((idea) => !taken.has(topicKey(idea)));
  const shownIdeas = freeIdeas.slice(0, IDEAS_SHOWN);
  const myAnswer = answers[playerId];
  const answering = room.state === "playing" && !!question;
  return (
    <div className="stage">
      <div className="stage-glow" />
      <div className="stage-rays" />
      <div ref={fitRef} className={`phone-shell ${answering ? "answering" : ""}`}>
        {!answering && (
          <div className="phone-ticker">
            <span>ROOM {formatCode(room.code)}</span>
            <span className="flex min-w-0 items-center gap-2">
              <Avatar players={room.players} name={me?.name ?? "?"} size="28px" />
              <span className="truncate">{me?.name ?? "Guest"}</span>
            </span>
          </div>
        )}
        {banners}

        {(room.state === "lobby" || room.state === "collecting_interests") && me && (
          <AvatarPicker me={me} players={room.players} />
        )}
        {(room.state === "lobby" || room.state === "collecting_interests") &&
          (!submittedInterests ? (
            <form
              className="phone-panel space-y-5"
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                if (interestPendingRef.current) return;
                const topics = interests.map((value) => value.trim()).filter(Boolean);
                if (!topics.length) {
                  setInterestError("Add at least one interest to get ready.");
                  return;
                }
                if (!socket.connected) {
                  setInterestError("Connection lost. Please try again when connected.");
                  return;
                }
                setInterestError("");
                setError("");
                interestPendingRef.current = true;
                setInterestPending(true);
                socket.emit("submit_interests", { interests: topics });
              }}
            >
              <header className="space-y-2">
                <h2 className="heavy text-3xl leading-none">What are you into?</h2>
                <p className="text-sm font-bold text-gray-600">
                  The more oddly specific, the funnier. &quot;Frozen pizza&quot; beats &quot;Food&quot;.
                </p>
              </header>
              {interests.map((interest, index) => (
                <div key={index} className="space-y-2">
                  <label htmlFor={`interest-${index}`} className="block text-sm font-extrabold">
                    {index === 0 ? "Your interest" : `Interest ${index + 1} (optional)`}
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id={`interest-${index}`}
                      value={interest}
                      disabled={interestPending}
                      placeholder={index === 0 ? "e.g., birds of Arizona" : "Another thing you love"}
                      className="field"
                      onChange={(event) => {
                        setInterestError("");
                        setInterests((values) =>
                          values.map((value, i) => (i === index ? event.target.value : value)),
                        );
                      }}
                      aria-describedby={interestError ? "interest-error" : undefined}
                    />
                    {index > 0 && (
                      <button
                        type="button"
                        aria-label={`Remove interest ${index + 1}`}
                        disabled={interestPending}
                        className="flex h-11 w-11 shrink-0 items-center justify-center"
                        onClick={() => setInterests((values) => values.filter((_, i) => i !== index))}
                      >
                        <X className="h-5 w-5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {interestError && (
                <p id="interest-error" role="alert" className="text-sm font-bold text-red-700">
                  {interestError}
                </p>
              )}
              {interests.length < 3 && (
                <button
                  type="button"
                  disabled={interestPending}
                  className="quiet-action -ml-2"
                  onClick={() => setInterests((values) => [...values, ""])}
                >
                  Add another interest
                </button>
              )}
              <div className="flex flex-wrap gap-2" role="group" aria-label="Topic suggestions">
                {shownIdeas.map((topic, i) => (
                  <button
                    key={topic}
                    type="button"
                    disabled={
                      interestPending ||
                      (interests.length === 3 && interests.every((value) => value.trim()))
                    }
                    className={`min-h-11 border-2 border-[color:var(--ink)] px-3 text-xs font-extrabold disabled:opacity-40 k${i % 3}`}
                    onClick={() =>
                      setInterests((values) => {
                        const next = [...values];
                        const empty = next.findIndex((value) => !value.trim());
                        if (empty >= 0) next[empty] = topic;
                        else if (next.length < 3) next.push(topic);
                        return next;
                      })
                    }
                  >
                    {topic}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={interestPending}
                  className="quiet-action"
                  onClick={() => setIdeas([...freeIdeas.slice(IDEAS_SHOWN), ...shownIdeas])}
                >
                  More ideas
                </button>
              </div>
              <button disabled={interestPending} className="gold-action w-full">
                {interestPending ? "Saving…" : "Ready"}
              </button>
            </form>
          ) : (
            <div className="phone-panel space-y-3 py-10 text-center" role="status">
              <Check className="mx-auto h-10 w-10 text-green-700" />
              <h2 className="heavy text-3xl">You&apos;re ready</h2>
              <p className="font-bold text-gray-600">Waiting for the host.</p>
              <p className="text-sm font-bold">{me?.interests.join(" · ")}</p>
            </div>
          ))}

        {(room.state === "generating" || room.state === "ready") && (
          <div className="space-y-5 py-10" role="status">
            <h2 className="heavy text-4xl leading-none">Making your quiz</h2>
            <p key={progress.message} className="line-in font-bold text-[color:var(--cobalt-pale)]">
              {room.state === "ready"
                ? "Questions ready. Eyes on the TV!"
                : progress.total && makingStep(progress, false) === 1
                  ? `Fact-checking ${progress.checked ?? 0} of ${progress.total} questions...`
                  : progress.message || "Turning everyone's interests into questions..."}
            </p>
            <div
              role="progressbar"
              aria-label="Quiz preparation"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.floor(shownPercent)}
              className="phone-progress h-6 border-4 border-[color:var(--ink)] bg-[color:var(--cobalt-deep)]"
            >
              <div className="h-full bg-[color:var(--pink)]" style={{ width: `${Math.max(3, shownPercent)}%` }} />
            </div>
            {me && me.interests.length > 0 && (
              <div className="phone-panel space-y-2">
                <p className="text-xs font-black uppercase tracking-widest text-gray-500">Your questions</p>
                {me.interests.map((interest) => {
                  const c = topicProgress(progress, interest);
                  return (
                    <div key={interest} className="flex items-center justify-between gap-3">
                      <span className="heavy truncate text-lg">{interest}</span>
                      {c && <TopicDots ready={c.ready} wanted={c.wanted} />}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {room.state === "playing" && !question && (
          <div className="phone-panel text-center">
            <LoaderCircle className="mx-auto h-7 w-7 animate-spin" />
            <h2 className="heavy mt-3 text-xl">Loading question</h2>
          </div>
        )}

        {answering && (
          <>
            <div className="ask-top">
              <span className="heavy">
                Q{qNumber}
                <small> / {total}</small>
              </span>
              <span className="pick">{pickedBy}</span>
              <span className="heavy time" role="timer">
                {Math.ceil(timeLeft)}
              </span>
            </div>
            <h3 className="heavy ask">{question.text}</h3>
            <div className="phone-answers">
              {question.options.map((option, i) => {
                const chosen = selectedChoice === option;
                return (
                  <button
                    key={option}
                    onClick={() => sendAnswer(option)}
                    disabled={chosen || answerStatus === "pending" || timeLeft <= 0 || answerStatus === "closed"}
                    aria-pressed={chosen}
                    className={`phone-answer k${i} ${chosen ? "chosen" : selectedChoice ? "opacity-50" : ""}`}
                  >
                    <span className="tag-box">{i + 1}</span>
                    <span className="min-w-0 flex-1">{option}</span>
                    {chosen && <Check className="shrink-0" />}
                  </button>
                );
              })}
            </div>
            <p className={`answer-status ${answerError ? "problem" : ""}`} role="status">
              {answerError ||
                (answerStatus === "accepted"
                  ? "Answer in. You can still change it."
                  : answerStatus === "uncertain"
                    ? "Weak signal. Still sending your answer..."
                    : answerStatus === "pending"
                      ? "Sending..."
                      : timeLeft <= 0
                        ? "Time is up. Waiting for the answer."
                        : "Tap your answer")}
            </p>
          </>
        )}

        {room.state === "revealing" && question && (
          <div className="space-y-4">
            {(() => {
              const earned = myAnswer
                ? scoreAnswer(myAnswer.choice === question.answer, myAnswer.timeMs, room.timerSeconds)
                : 0;
              return (
                <div className={`heavy p-4 text-center text-3xl ${earned ? "k1" : "k3"}`} role="status">
                  {!myAnswer ? "No answer" : earned ? `Correct! +${earned}` : "Not this time"}
                  <div className="mt-1 font-body text-sm font-extrabold">
                    Your score: {me?.score ?? 0}
                  </div>
                  {(me?.streak ?? 0) >= 2 && (
                    <div className="mt-2 flex items-center gap-1 text-base">
                      <Flame className="h-5 w-5" /> {me?.streak} in a row
                      {(me?.streak ?? 0) >= 3 ? ". You're on fire!" : ""}
                    </div>
                  )}
                  {(() => {
                    const place = sortedPlayers.findIndex((p) => p.id === playerId);
                    if (place < 0 || sortedPlayers.length < 2) return null;
                    const ahead = sortedPlayers[place - 1];
                    return (
                      <div className="mt-1 font-body text-sm font-extrabold">
                        {place === 0
                          ? "You're in 1st place"
                          : `${ordinal(place + 1)} place, ${ahead.score - (me?.score ?? 0)} behind ${ahead.name}`}
                      </div>
                    );
                  })()}
                </div>
              );
            })()}
            {(() => {
              const mine = room.ratings?.[String(room.currentQuestion)]?.[playerId];
              return (
                <div className="phone-panel space-y-3" role="group" aria-label="Rate this question">
                  <h3 className="heavy text-lg leading-none">How was that question?</h3>
                  <div className="grid grid-cols-1 gap-2">
                    {RATINGS.map((r) => (
                      <button
                        key={r.value}
                        onClick={() =>
                          socket.emit("rate_question", {
                            questionIndex: room.currentQuestion,
                            rating: r.value,
                          })
                        }
                        aria-pressed={mine === r.value}
                        className={`heavy flex min-h-12 items-center justify-between border-[3px] border-[color:var(--ink)] px-4 text-left text-sm ${r.color} ${mine && mine !== r.value ? "opacity-40" : ""}`}
                      >
                        {r.label}
                        {mine === r.value && <Check className="h-5 w-5 shrink-0" />}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })()}
            <h3 className="heavy text-xl leading-tight">{question.text}</h3>
            <div className="grid grid-cols-1 gap-2">
              {question.options.map((option) => {
                const count = room.players.filter((player) => answers[player.id]?.choice === option).length;
                const correct = option === question.answer;
                const mine = myAnswer?.choice === option;
                return (
                  <div
                    key={option}
                    className={`heavy flex items-center justify-between gap-3 p-3 ${correct ? "bg-[color:var(--ink)] text-white" : "border-4 border-[color:var(--cobalt-line)] bg-[color:var(--cobalt-deep)] text-[color:var(--cobalt-pale)]"}`}
                  >
                    <span className="min-w-0">
                      {correct && (
                        <span className="mr-2 bg-[color:var(--gold)] px-2 py-0.5 text-xs text-[color:var(--ink)]">
                          CORRECT
                        </span>
                      )}
                      {option}
                      {mine && <span className="ml-2 text-xs opacity-80">(you)</span>}
                    </span>
                    <span aria-label={`${count} players chose this answer`}>{count}</span>
                  </div>
                );
              })}
            </div>
            <p role="status" className="text-sm font-bold text-[color:var(--cobalt-pale)]">
              Waiting for {isLast ? "the final results" : "the next question"}.
            </p>
          </div>
        )}

        {room.state === "results" && (
          <div className="space-y-4">
            <h2 className="heavy text-4xl">Final results</h2>
            <div className="space-y-2">
              {sortedPlayers.map((player, index) => (
                <div
                  key={player.id}
                  className={`heavy flex items-center gap-3 p-3 ${["k1", "k3", "k2"][index] ?? "border-4 border-[color:var(--cobalt-line)] bg-[color:var(--cobalt-deep)]"}`}
                >
                  <span className="w-6">{index + 1}</span>
                  <Avatar players={room.players} name={player.name} size="32px" />
                  <span className="min-w-0 flex-1 truncate">
                    {player.name}
                    {player.id === playerId && " (you)"}
                  </span>
                  <span>{player.score}</span>
                </div>
              ))}
            </div>
            <div className="flex gap-3">
              <button onClick={leaveToHome} className="primary-action flex flex-1 items-center justify-center gap-2">
                <Home className="h-4 w-4" />
                Home
              </button>
              <p className="flex flex-1 items-center justify-center text-center text-sm font-bold">
                Stay here: the host can start another round.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
