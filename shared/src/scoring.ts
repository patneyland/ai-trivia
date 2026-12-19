/** Points for one answer: 1000 for an instant correct answer, falling to 0 at the buzzer. */
export function scoreAnswer(isCorrect: boolean, timeMs: number, timerSeconds: number): number {
  if (!isCorrect) return 0;
  const ratio = Math.min(Math.max(timeMs / (timerSeconds * 1000), 0), 1);
  return Math.max(0, Math.round(1000 * (1 - ratio)));
}
