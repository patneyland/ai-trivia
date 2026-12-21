import { FormEvent, useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
import type { ServerConfig } from "@trivia/shared";
import {
  getSavedHostPin,
  saveHostPin,
  serverConfig,
  socket,
} from "../lib/socket";

const TIMER_KEY = "trivia:timerSeconds";
const TIMER_CHOICES = [20, 25, 30, 35, 40, 45, 50, 55, 60];
function savedTimer() {
  const n = Number(localStorage.getItem(TIMER_KEY));
  return TIMER_CHOICES.includes(n) ? n : 20;
}

export function CreateRoom() {
  const [, navigate] = useLocation();
  const [questionCount, setQuestionCount] = useState("10");
  const [timerSeconds, setTimerSeconds] = useState(savedTimer);
  const [changingCount, setChangingCount] = useState(false);
  const [error, setError] = useState("");
  const [config, setConfig] = useState<ServerConfig | null>(serverConfig);
  const [pin, setPin] = useState(getSavedHostPin);
  const maxQuestions = config?.maxQuestions ?? 50;
  const [pending, setPending] = useState(false);
  const pendingRef = useRef(false);
  const pinRef = useRef("");
  useEffect(() => {
    socket.on("server_config", setConfig);
    return () => {
      socket.off("server_config", setConfig);
    };
  }, []);
  useEffect(() => {
    const joined = ({ room }: { room: { code: string } }) => {
      if (!pendingRef.current) return;
      pendingRef.current = false;
      if (pinRef.current) saveHostPin(pinRef.current);
      navigate(`/room/${room.code}`);
    };
    const failed = ({ message }: { message: string }) => {
      if (!pendingRef.current) return;
      pendingRef.current = false;
      setPending(false);
      setError(message);
      if (/PIN/.test(message)) saveHostPin("");
    };
    const disconnected = () =>
      failed({ message: "Connection lost. Please try again when connected." });
    socket.on("room_joined", joined);
    socket.on("error", failed);
    socket.on("disconnect", disconnected);
    socket.on("connect_error", disconnected);
    return () => {
      socket.off("room_joined", joined);
      socket.off("error", failed);
      socket.off("disconnect", disconnected);
      socket.off("connect_error", disconnected);
    };
  }, [navigate]);
  function create(event: FormEvent) {
    event.preventDefault();
    if (pendingRef.current) return;
    const count = Number(questionCount);
    if (!Number.isInteger(count) || count < 5 || count > maxQuestions) {
      setError(`Choose between 5 and ${maxQuestions} questions.`);
      return;
    }
    const trimmedPin = pin.trim();
    if (config?.pinRequired && !trimmedPin) {
      setError("Enter the host PIN.");
      return;
    }
    if (!socket.connected) {
      setError("Connecting to the game. Please try again in a moment.");
      return;
    }
    setError("");
    pendingRef.current = true;
    setPending(true);
    pinRef.current = config?.pinRequired ? trimmedPin : "";
    localStorage.setItem(TIMER_KEY, String(timerSeconds));
    socket.emit("create_room", {
      questionCount: count,
      timerSeconds,
      ...(config?.pinRequired ? { pin: trimmedPin } : {}),
    });
  }
  return (
    <main className="setup-page">
      <div className="setup-content">
        <header className="space-y-3">
          <h1 className="text-3xl font-bold">Host a game</h1>
        </header>
        <form onSubmit={create} noValidate className="space-y-6">
          <div className="flex items-center justify-between gap-4">
            <p>
              {questionCount || "10"} questions &middot; {timerSeconds} seconds each
            </p>
            <button
              type="button"
              disabled={pending}
              className="quiet-action"
              aria-expanded={changingCount}
              aria-controls="count-setting"
              onClick={() => setChangingCount(!changingCount)}
            >
              {changingCount ? "Done" : "Change"}
            </button>
          </div>
          {changingCount && (
            <div id="count-setting" className="space-y-2">
              <label
                htmlFor="questionCount"
                className="block text-sm font-medium"
              >
                Number of questions
              </label>
              <input
                id="questionCount"
                type="number"
                inputMode="numeric"
                min={5}
                max={maxQuestions}
                value={questionCount}
                disabled={pending}
                onChange={(e) => setQuestionCount(e.target.value)}
                className="field"
                aria-describedby="count-help"
              />
              <p id="count-help" className="text-sm text-gray-600">
                Between 5 and {maxQuestions}.
              </p>
              <label
                htmlFor="timerSeconds"
                className="block pt-2 text-sm font-medium"
              >
                Time per question
              </label>
              <select
                id="timerSeconds"
                value={timerSeconds}
                disabled={pending}
                onChange={(e) => setTimerSeconds(Number(e.target.value))}
                className="field"
              >
                {TIMER_CHOICES.map((s) => (
                  <option key={s} value={s}>
                    {s} seconds
                  </option>
                ))}
              </select>
            </div>
          )}
          {config?.pinRequired && (
            <div className="space-y-2">
              <label htmlFor="hostPin" className="block text-sm font-medium">
                Host PIN
              </label>
              <input
                id="hostPin"
                type="password"
                inputMode="numeric"
                autoComplete="off"
                value={pin}
                disabled={pending}
                onChange={(e) => setPin(e.target.value)}
                className="field"
              />
            </div>
          )}
          {error && (
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
          )}
          <button disabled={pending} className="primary-action w-full">
            {pending ? "Creating…" : "Create game"}
          </button>
        </form>
        <button onClick={() => navigate("/")} className="quiet-action w-full">
          Back
        </button>
      </div>
    </main>
  );
}
