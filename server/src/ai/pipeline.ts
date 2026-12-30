import { z } from "zod";
import type { Question, GenerationStage, GenerationProgress } from "@trivia/shared";
import { topicKey } from "@trivia/shared";
import { randomUUID } from "crypto";
import { chat, getModel } from "./client";
import { PROMPTS } from "./prompts";

const QuestionWritingSchema = z.object({
  questions: z.array(
    z.object({
      interest: z.string().optional(),
      text: z.string(),
      answer: z.string(),
      wrong: z.array(z.string()).default([]),
      story: z.string().optional(),
    })
  ),
});

const FactCheckSchema = z.object({
  searched: z.boolean().optional(),
  verdict: z.enum(["confirmed", "corrected", "rejected"]),
  text: z.string().optional(),
  answer: z.string().optional(),
  story: z.string().optional(),
  source: z.string().optional(),
  sourceUrl: z.string().optional(),
  note: z.string().optional(),
});

type ProgressFn = (payload: GenerationProgress) => void;
type ModelCallStage = Exclude<GenerationStage, "complete">;

type Seat = { name: string; interests: string[] };

type GenerationLogContext = {
  roomCode?: string;
  runId?: string;
  /** Who asked for what. Questions are split evenly by player, then across each player's interests. */
  players?: Seat[];
  /** Called with the full report (every candidate, kept or dropped) for the durable log. */
  onReport?: (report: GenerationReport) => void;
};

type ModelCallContext = {
  stage: ModelCallStage;
  roomCode: string;
  runId: string;
};

type ModelCallResult = {
  text: string;
  costUsd: number;
  promptTokens: number;
  completionTokens: number;
};

function normalizeTopicValue(value: string | undefined, fallback: string): string {
  const normalized = value?.trim();
  return normalized ? normalized : fallback;
}

function interpolate(template: string, vars: Record<string, string>): string {
  return Object.entries(vars).reduce(
    (acc, [key, value]) => acc.replaceAll(`{{${key}}}`, () => value),
    template
  );
}

function extractJson(text: string): string {
  const first = text.indexOf("{");
  const last = text.lastIndexOf("}");
  if (first === -1 || last === -1 || last <= first) {
    throw new Error("No JSON object found in model response.");
  }
  return text.slice(first, last + 1);
}

function normalizeOption(value: string): string {
  return value
    .toLowerCase()
    .replace(/^(the|a|an)\s+/, "")
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

// Fisher-Yates: the model always put the answer first, so the server places it.
function shuffle<T>(items: T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// Same words in any order ("Yoder v. Wisconsin" vs "Wisconsin v. Yoder").
function wordSetKey(value: string): string {
  return value
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w && !["the", "a", "an", "and", "of", "v", "vs"].includes(w))
    .sort()
    .join(" ");
}

// Answer + 3 distinct wrong options, or null if the model's distractors can't be trusted.
function buildOptions(answer: string, distractors: string[]): string[] | null {
  const cleanAnswer = answer.trim();
  const seen = new Set([normalizeOption(cleanAnswer)]);
  const seenWords = new Set([wordSetKey(cleanAnswer)]);
  const picked: string[] = [];
  for (const raw of distractors) {
    const option = raw.trim();
    const key = normalizeOption(option);
    const words = wordSetKey(option);
    if (!option || !key || seen.has(key) || (words && seenWords.has(words))) continue;
    seen.add(key);
    seenWords.add(words);
    picked.push(option);
    if (picked.length === 3) break;
  }
  if (!cleanAnswer || picked.length < 3) return null;
  return shuffle([cleanAnswer, ...picked]);
}

function roundUsd(value: number): number {
  return Number(value.toFixed(6));
}

function structuredLog(payload: Record<string, unknown>, level: "log" | "error" = "log"): void {
  const line = JSON.stringify({
    timestamp: new Date().toISOString(),
    ...payload,
  });
  if (level === "error") {
    console.error(line);
    return;
  }
  console.log(line);
}

async function callModel(
  prompt: string,
  context: ModelCallContext,
  timeoutMs: number,
  allowSearch = false,
  searchResults = 5
): Promise<ModelCallResult> {
  const startedAtMs = Date.now();
  const result = await chat({ prompt, webSearch: allowSearch, searchResults, timeoutMs });

  structuredLog({
    event: "openrouter_cost",
    roomCode: context.roomCode,
    runId: context.runId,
    stage: context.stage,
    model: result.model,
    generationId: result.generationId,
    allowSearch,
    finishReason: result.finishReason,
    durationMs: Date.now() - startedAtMs,
    promptTokens: result.usage.promptTokens,
    completionTokens: result.usage.completionTokens,
    costUsd: roundUsd(result.usage.costUsd),
  });

  if (!result.text) {
    structuredLog(
      {
        event: "openrouter_response_warning",
        roomCode: context.roomCode,
        runId: context.runId,
        stage: context.stage,
        message: "Empty response from model.",
        finishReason: result.finishReason,
      },
      "error"
    );
  }

  return {
    text: result.text,
    costUsd: result.usage.costUsd,
    promptTokens: result.usage.promptTokens,
    completionTokens: result.usage.completionTokens,
  };
}

/** Runs async work with at most `limit` in flight, shared by everything given to it. */
function limiter(limit: number) {
  let free = limit;
  const waiting: (() => void)[] = [];
  return async <T>(work: () => Promise<T>): Promise<T> => {
    if (free > 0) free -= 1;
    else await new Promise<void>((resolve) => waiting.push(resolve));
    try {
      return await work();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else free += 1;
    }
  };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Tries twice: one bad reply or a busy AI service shouldn't cost questions. */
async function tryTwice<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch {
    await sleep(RETRY_DELAY_MS);
    return work();
  }
}

/** Questions per writing call. A reply holds about 50, and shorter calls finish sooner. */
const WRITE_BATCH = 15;
/** Fact-checks running at once. */
const CHECKS_AT_ONCE = 10;
const RETRY_DELAY_MS = 500;
/** Calls normally take 25s (writing) and 2s (checking). */
const WRITE_TIMEOUT_MS = 60_000;
const CHECK_TIMEOUT_MS = 25_000;
/** Nothing new is written after this, so a slow night still gets its game (see GENERATION_TIMEOUT_MS). */
const WRITE_UNTIL_MS = 100_000;
const MAX_TOP_UPS = 2;

/** Players with interests, or (no player info, e.g. the sample script) one seat per interest. */
function seatsFor(interests: string[], players?: Seat[]): Seat[] {
  const seats = (players ?? [])
    .map((seat) => {
      const own = new Map(seat.interests.filter((i) => i.trim()).map((i) => [topicKey(i), i.trim()]));
      return { name: seat.name, interests: [...own.values()] };
    })
    .filter((seat) => seat.interests.length);
  return seats.length ? seats : interests.map((interest) => ({ name: interest, interests: [interest] }));
}

type PlanEntry = { interest: string; questions: number };

/** Split n as evenly as possible into k parts (earlier parts get the remainder). */
function evenSplit(n: number, k: number): number[] {
  return Array.from({ length: k }, (_, i) => Math.floor(n / k) + (i < n % k ? 1 : 0));
}

type Targets = Map<string, { interest: string; target: number }>;

/**
 * Questions wanted per topic: an even share per player, split across that player's
 * topics. A topic several players picked gets one player's share, not one each; what
 * that frees goes to the players with the fewest questions on their topics.
 */
export function interestTargets(seats: Seat[], count: number): Targets {
  const targets: Targets = new Map();
  const pickers = new Map<string, number>();
  evenSplit(count, seats.length).forEach((share, s) => {
    const own = seats[s].interests;
    evenSplit(share, own.length).forEach((n, i) => {
      const key = topicKey(own[i]);
      const entry = targets.get(key) ?? { interest: own[i], target: 0 };
      entry.target = Math.max(entry.target, n);
      targets.set(key, entry);
      pickers.set(key, (pickers.get(key) ?? 0) + 1);
    });
  });
  const of = (key: string) => targets.get(key)!.target;
  const fewest = <T>(items: T[], size: (item: T) => number) =>
    items.reduce((best, item) => (size(item) < size(best) ? item : best));
  const seatKeys = seats.map((seat) => seat.interests.map(topicKey));
  const withOwnTopic = seatKeys
    .map((all) => ({ all, solo: all.filter((key) => pickers.get(key) === 1) }))
    .filter((seat) => seat.solo.length);
  let freed = count - [...targets.values()].reduce((sum, entry) => sum + entry.target, 0);
  for (; freed > 0 && targets.size; freed -= 1) {
    const topics = withOwnTopic.length
      ? fewest(withOwnTopic, (seat) => seat.all.reduce((sum, key) => sum + of(key), 0)).solo
      : [...targets.keys()];
    targets.get(fewest(topics, of))!.target += 1;
  }
  return targets;
}

/** The seat interest a question's interest belongs to (exact, else one containing the other). */
function matchInterest(interest: string, keys: Set<string>): string | undefined {
  const k = topicKey(interest);
  if (keys.has(k)) return k;
  // Whole words only: "art" is not in "Star Wars trivia party".
  const within = (part: string, whole: string) => !!part && ` ${whole} `.includes(` ${part} `);
  return [...keys].find((key) => within(key, k) || within(k, key));
}

/**
 * After fact-checking drops some questions: what to write again so every interest
 * reaches its target (spares from one topic don't cover for another). Empty when
 * every interest has enough.
 */
export function topUpPlan(
  targets: Targets,
  kept: { interest: string }[],
  count: number,
): { interest: string; questions: number }[] {
  const keys = new Set(targets.keys());
  const have = new Map<string, number>();
  for (const q of kept) {
    const key = matchInterest(q.interest, keys);
    if (key) have.set(key, (have.get(key) ?? 0) + 1);
  }
  const plan = [...targets.entries()]
    .map(([key, t]) => ({ interest: t.interest, missing: t.target - (have.get(key) ?? 0) }))
    .filter((e) => e.missing > 0)
    .map((e) => ({ interest: e.interest, questions: e.missing + 1 }));
  if (plan.length || kept.length >= count) return plan;
  // Every interest is covered but the total is short: spread the rest over all of them.
  const short = count - kept.length;
  const all = [...targets.values()];
  return all.map((t, i) => ({ interest: t.interest, questions: Math.floor(short / all.length) + (i < short % all.length ? 1 : 0) + 1 }));
}

/**
 * Random order, then nudge so the same group (a player's topics) rarely comes up twice
 * in a row. Keeps every item; only the order changes.
 */
export function spreadShuffle<T>(items: T[], group: (item: T) => string, rng: () => number = Math.random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  for (let i = 1; i < out.length; i += 1) {
    if (group(out[i]) !== group(out[i - 1])) continue;
    const j = out.findIndex((item, idx) => idx > i && group(item) !== group(out[i - 1]));
    if (j > 0) [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Which seat's interest a question belongs to, for spreading turns out. */
function ownerOf(seats: Seat[]) {
  const keys = new Set(seats.flatMap((seat) => seat.interests.map(topicKey)));
  return (q: { interest: string }) => {
    const key = matchInterest(q.interest, keys);
    const seat = key ? seats.findIndex((s) => s.interests.some((i) => topicKey(i) === key)) : -1;
    return seat >= 0 ? `seat${seat}` : topicKey(q.interest);
  };
}

/**
 * Pick count questions: each topic up to its target, taking turns. If a topic runs dry,
 * the rest is filled evenly from whatever is left.
 */
export function balanceByPlayer<T extends { interest: string }>(items: T[], seats: Seat[], count: number): T[] {
  const targets = interestTargets(seats, count);
  const keys = new Set(targets.keys());
  const pools = new Map<string, T[]>([...keys].map((key) => [key, []]));
  const other: T[] = [];
  for (const item of items) (pools.get(matchInterest(item.interest, keys) ?? "") ?? other).push(item);
  const picked: T[] = [];
  const takeTurns = (room: (key: string, taken: number) => boolean) => {
    const taken = new Map<string, number>();
    for (let progress = true; progress; ) {
      progress = false;
      for (const [key, pool] of pools) {
        const n = taken.get(key) ?? 0;
        if (picked.length >= count || !pool.length || !room(key, n)) continue;
        picked.push(pool.shift()!);
        taken.set(key, n + 1);
        progress = true;
      }
    }
  };
  takeTurns((key, taken) => taken < targets.get(key)!.target);
  takeTurns(() => true);
  return picked.concat(other.slice(0, count - picked.length));
}

/** Splits a writing plan into calls of at most WRITE_BATCH questions. */
export function writeBatches(plan: PlanEntry[]): PlanEntry[][] {
  const batches: PlanEntry[][] = [];
  const size = (batch: PlanEntry[]) => batch.reduce((sum, entry) => sum + entry.questions, 0);
  for (const { interest, questions } of plan) {
    // A big topic is split into its own calls, one after the other.
    for (let left = questions; left > 0; left -= WRITE_BATCH) {
      const entry = { interest, questions: Math.min(left, WRITE_BATCH) };
      const fits =
        questions <= WRITE_BATCH && batches.find((batch) => size(batch) + entry.questions <= WRITE_BATCH);
      if (fits) fits.push(entry);
      else batches.push([entry]);
    }
  }
  return batches;
}

// Debug detail about each question, for offline review (not sent to players).
export type QuestionReview = {
  interest: string;
  text: string;
  answer: string;
  wrong: string[];
  story: string;
  verdict: "confirmed" | "corrected" | "rejected" | "error";
  note: string;
  source: string;
  sourceUrl: string;
  kept: boolean;
  searched?: boolean;
  dropReason?: string;
};

// "What is the term for a crafter's stash of yarn?" -> "Stash": the answer gives itself away.
// Filler words left out when comparing two questions' wording.
const COMMON_WORDS = new Set(
  "the a an of in on at to by for from with and or as is was are were be what which who whom whose when where why how does did do has have had his her its their this that these those than then into famously famous called name named".split(" ")
);

function contentWords(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/['’]s(?![\p{L}\p{N}])/gu, "")
      .split(/[^\p{L}\p{N}]+/u)
      .filter((w) => w.length > 2 && !COMMON_WORDS.has(w))
  );
}

/**
 * Would these two feel like the same question in one game? Same answer counts
 * (two questions both answered "Dirk Nowitzki" feel like a repeat), and so does
 * near-identical wording: most of the shorter question's words appear in the other.
 */
export function isRepeatQuestion(a: { text: string; answer: string }, b: { text: string; answer: string }): boolean {
  if (normalizeOption(a.answer) === normalizeOption(b.answer)) return true;
  const wa = contentWords(a.text);
  const wb = contentWords(b.text);
  const smaller = Math.min(wa.size, wb.size);
  if (smaller < 3) return false;
  let shared = 0;
  wa.forEach((w) => {
    if (wb.has(w)) shared += 1;
  });
  return shared / smaller >= 0.75;
}

function answerInQuestion(text: string, answer: string): boolean {
  const key = normalizeOption(answer);
  if (key.length < 4) return false;
  return normalizeOption(text).includes(key);
}

export type GenerationReport = {
  questions: Question[];
  reviews: QuestionReview[];
  costUsd: number;
  callCount: number;
  durationMs: number;
};

export async function generateQuestions(
  interests: string[],
  questionCount: number,
  onProgress?: ProgressFn,
  logContext: GenerationLogContext = {}
): Promise<Question[]> {
  const report = await generateQuestionsWithReport(interests, questionCount, onProgress, logContext);
  try {
    logContext.onReport?.(report);
  } catch (error) {
    console.error("[generation_report]", error);
  }
  return report.questions;
}

/** Why a checked question can't be used, or undefined when it passes. */
function dropReasonFor(r: QuestionReview): string | undefined {
  if (r.verdict === "rejected" || r.verdict === "error") return `fact-check ${r.verdict}`;
  if (!r.searched) return "fact-check did not search";
  if (answerInQuestion(r.text, r.answer)) return "answer is in the question";
  if (!buildOptions(r.answer, r.wrong)) return "bad wrong answers";
  return undefined;
}

export async function generateQuestionsWithReport(
  interests: string[],
  questionCount: number,
  onProgress?: ProgressFn,
  logContext: GenerationLogContext = {}
): Promise<GenerationReport> {
  const startedAt = Date.now();
  const roomCode = logContext.roomCode ?? "unknown";
  const runId = logContext.runId ?? randomUUID();
  const totals = {
    callCount: 0,
    inputTokens: 0,
    outputTokens: 0,
    totalUsd: 0,
  };

  const addCallCost = (call: ModelCallResult) => {
    totals.callCount += 1;
    totals.inputTokens += call.promptTokens;
    totals.outputTokens += call.completionTokens;
    totals.totalUsd += call.costUsd;
  };

  try {
  const seats = seatsFor(interests, logContext.players);
  const targets = interestTargets(seats, questionCount);
  const plan = [...targets.values()]
    .filter((entry) => entry.target > 0)
    .map((entry) => ({ interest: entry.interest, questions: entry.target + Math.max(1, Math.ceil(entry.target * 0.4)) }));
  const reviews: QuestionReview[] = [];
  const finalizedQuestions: Question[] = [];
  const reviewFor = new Map<Question, QuestionReview>();
  // Live progress for the loading screen: questions that passed, per interest.
  const targetKeys = new Set(targets.keys());
  const passedBy = new Map<string, number>();
  const topicsNow = () =>
    [...targets.entries()]
      .filter(([, entry]) => entry.target > 0)
      .map(([key, entry]) => ({ interest: entry.interest, ready: Math.min(passedBy.get(key) ?? 0, entry.target), wanted: entry.target }));

  const checkSlot = limiter(CHECKS_AT_ONCE);
  type Written = { interest: string; text: string; answer: string; wrong: string[]; story: string };
  /** Everything written so far, so later calls don't write it again. */
  const allWritten: Written[] = [];

  // One call writes questions, wrong answers and stories for a few topics.
  const writeBatch = async (batch: PlanEntry[]): Promise<Written[]> => {
    const topics = new Set(batch.map((entry) => topicKey(entry.interest)));
    const before = allWritten.filter((q) => topics.has(topicKey(q.interest)));
    const prompt = interpolate(PROMPTS.questionWriting, {
      INTERESTS: JSON.stringify(batch, null, 2),
      QUESTION_COUNT: String(batch.reduce((sum, entry) => sum + entry.questions, 0)),
      ALREADY_WRITTEN: before.length
        ? `\nAlready written for this game. Do not repeat these questions or reuse their answers:\n${before
            .map((q) => `- ${q.text} (${q.answer})`)
            .join("\n")}\n`
        : "",
    });
    const written = await tryTwice(async () => {
      const response = await callModel(prompt, { stage: "question_formulation", roomCode, runId }, WRITE_TIMEOUT_MS);
      addCallCost(response);
      return QuestionWritingSchema.parse(JSON.parse(extractJson(response.text))).questions.map((q) => ({
        interest: normalizeTopicValue(q.interest, "General"),
        text: q.text.trim(),
        answer: q.answer.trim(),
        wrong: q.wrong,
        story: (q.story ?? "").trim(),
      }));
    });
    allWritten.push(...written);
    return written;
  };

  // One round: write the plan, fact-check each question, keep the ones that pass.
  // Writing calls run side by side, and each one's questions are checked as they arrive.
  let percent = 0; // never goes backwards
  const runRound = async (plan: PlanEntry[], topUp: boolean) => {
  let total = plan.reduce((sum, entry) => sum + entry.questions, 0);
  let writtenCount = 0;
  let checked = 0;
  const report = () => {
    const done = (0.45 * Math.min(writtenCount, total) + 0.4 * checked) / total;
    onProgress?.({
      stage: writtenCount ? "fact_extraction" : "question_formulation",
      message: !writtenCount
        ? topUp ? "Writing a few more questions..." : "Writing questions..."
        : topUp ? "Checking the new ones..." : "Fact-checking every question...",
      percent: (percent = Math.max(percent, Math.round(topUp ? 90 + 9 * done : 5 + 100 * done))),
      ...(writtenCount ? { checked, total } : {}),
      topics: topicsNow(),
    });
  };
  report();

  const passedThisRound: { text: string; answer: string }[] = [];
  const check = async (q: Written) => {
    const review = await checkSlot(() => checkOne(q));
    checked += 1;
    if (!dropReasonFor(review) && ![...finalizedQuestions, ...passedThisRound].some((x) => isRepeatQuestion(x, review))) {
      passedThisRound.push(review);
      const key = matchInterest(review.interest, targetKeys);
      if (key) passedBy.set(key, (passedBy.get(key) ?? 0) + 1);
    }
    report();
    return review;
  };

  // A topic too big for one call is written one call at a time, each told what came before.
  const chains = new Map<string, PlanEntry[][]>();
  for (const batch of writeBatches(plan)) {
    const key = topicKey(batch[0].interest);
    chains.set(key, [...(chains.get(key) ?? []), batch]);
  }
  let lastError: unknown;
  const checks: Promise<QuestionReview>[] = [];
  await Promise.all(
    [...chains.values()].map(async (chain) => {
      for (const batch of chain) {
        const wanted = batch.reduce((sum, entry) => sum + entry.questions, 0);
        if (Date.now() - startedAt > WRITE_UNTIL_MS) {
          total -= wanted;
          continue;
        }
        try {
          const written = await writeBatch(batch);
          writtenCount += written.length;
          total += written.length - wanted;
          checks.push(...written.map(check));
          if (written.length) report();
        } catch (error) {
          // The other calls carry on; a top-up round writes what this one didn't.
          lastError = error;
          total -= wanted;
          structuredLog({ event: "writing_failed", roomCode, runId, wanted, error: error instanceof Error ? error.message : String(error) }, "error");
        }
      }
    })
  );
  if (!writtenCount && lastError) throw lastError;
  const roundReviews = await Promise.all(checks);

  async function checkOne(q: Written): Promise<QuestionReview> {
    const base = { ...q, note: "", source: "", sourceUrl: "", kept: false };
    try {
      const checkPrompt = interpolate(PROMPTS.factCheck, {
        TEXT: q.text,
        ANSWER: q.answer,
        STORY: q.story,
      });
      // Models sometimes answer a web-searched check in prose; ask once more.
      const check = await tryTwice(async () => {
        const response = await callModel(checkPrompt, { stage: "fact_extraction", roomCode, runId }, CHECK_TIMEOUT_MS, true, 3);
        addCallCost(response);
        return FactCheckSchema.parse(JSON.parse(extractJson(response.text)));
      });
      // A changed answer would no longer match the wrong answers: drop it instead.
      const answerChanged = !!check.answer && normalizeOption(check.answer) !== normalizeOption(q.answer);
      return {
        ...base,
        text: check.verdict === "corrected" && check.text ? check.text.trim() : q.text,
        story: check.story?.trim() || q.story,
        source: check.source?.trim() ?? "",
        sourceUrl: check.sourceUrl?.trim() ?? "",
        note: check.note?.trim() ?? "",
        verdict: answerChanged ? ("rejected" as const) : check.verdict,
        searched: check.searched !== false,
      };
    } catch (error) {
      return {
        ...base,
        verdict: "error" as const,
        note: error instanceof Error ? error.message.slice(0, 200) : String(error),
      };
    }
  }

  reviews.push(...roundReviews);
  roundReviews.forEach((r) => {
    const options = buildOptions(r.answer, r.wrong);
    r.dropReason = dropReasonFor(r);
    // Never the same question twice in one game, including against an earlier round.
    if (!r.dropReason && finalizedQuestions.some((x) => isRepeatQuestion(x, r))) r.dropReason = "repeat of another question";
    if (r.dropReason || !options) return;
    const question: Question = {
      interest: r.interest,
      subInterest: r.interest,
      text: r.text,
      answer: r.answer,
      options,
      story: r.story,
      source: r.source,
      sourceUrl: r.sourceUrl,
    };
    finalizedQuestions.push(question);
    reviewFor.set(question, r);
  });

  };

  let topUpsDone = 0;
  let firstError: unknown;
  try {
    await runRound(plan, false);
  } catch (error) {
    firstError = error;
  }
  // The fact-check can drop more than the spares cover: write what's missing.
  while (topUpsDone < MAX_TOP_UPS && Date.now() - startedAt < WRITE_UNTIL_MS) {
    const shortfall = topUpPlan(targets, finalizedQuestions, questionCount);
    // The last round only fills real gaps; one topic a question short is fine by then.
    if (!shortfall.length || (topUpsDone > 0 && finalizedQuestions.length >= questionCount)) break;
    try {
      await runRound(shortfall, true);
    } catch (error) {
      // A short game beats no game: keep what passed so far.
      structuredLog({ event: "top_up_failed", roomCode, runId, error: error instanceof Error ? error.message : String(error) }, "error");
    }
    topUpsDone += 1;
  }
  if (!finalizedQuestions.length && firstError) throw firstError;

  onProgress?.({
    stage: "complete",
    message: "Questions ready!",
    percent: 100,
  });

  // Which questions: an even share per player. Then a random order, spreading turns out.
  const outputQuestions = spreadShuffle(balanceByPlayer(finalizedQuestions, seats, questionCount), ownerOf(seats));
  outputQuestions.forEach((q) => {
    const review = reviewFor.get(q);
    if (review) review.kept = true;
  });
  reviews.forEach((r) => {
    if (!r.kept && !r.dropReason) r.dropReason = "spare, not needed";
  });

  structuredLog({
    event: "openrouter_cost_summary",
    status: "ok",
    roomCode,
    runId,
    model: getModel(),
    callCount: totals.callCount,
    inputTokens: totals.inputTokens,
    outputTokens: totals.outputTokens,
    totalUsd: roundUsd(totals.totalUsd),
    requestedQuestionCount: questionCount,
    generatedQuestionCount: outputQuestions.length,
  });

  return {
    questions: outputQuestions,
    reviews,
    costUsd: roundUsd(totals.totalUsd),
    callCount: totals.callCount,
    durationMs: Date.now() - startedAt,
  };
  } catch (error) {
    structuredLog(
      {
        event: "openrouter_cost_summary",
        status: "failed",
        roomCode,
        runId,
        model: getModel(),
        callCount: totals.callCount,
        inputTokens: totals.inputTokens,
        outputTokens: totals.outputTokens,
        totalUsd: roundUsd(totals.totalUsd),
        requestedQuestionCount: questionCount,
        error: error instanceof Error ? error.message : String(error),
      },
      "error"
    );
    throw error;
  }
}
