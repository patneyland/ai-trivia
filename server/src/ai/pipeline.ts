import { z } from "zod";
import type { Question, GenerationStage } from "@trivia/shared";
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

type ProgressFn = (payload: { stage: GenerationStage; message: string; percent: number }) => void;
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
    (acc, [key, value]) => acc.replaceAll(`{{${key}}}`, value),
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
  allowSearch = false,
  searchResults = 5
): Promise<ModelCallResult> {
  const startedAtMs = Date.now();
  const result = await chat({ prompt, webSearch: allowSearch, searchResults });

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

// Run async work with at most `limit` in flight, keeping input order.
async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return out;
}

// Take questions round-robin across interests so every player's picks show up.
const topicKey = (value: string) => value.trim().toLowerCase();

/** Players with interests, or (no player info, e.g. the sample script) one seat per interest. */
function seatsFor(interests: string[], players?: Seat[]): Seat[] {
  const seats = (players ?? [])
    .map((seat) => ({ name: seat.name, interests: seat.interests.map((i) => i.trim()).filter(Boolean) }))
    .filter((seat) => seat.interests.length);
  return seats.length ? seats : interests.map((interest) => ({ name: interest, interests: [interest] }));
}

/** Split n as evenly as possible into k parts (earlier parts get the remainder). */
function evenSplit(n: number, k: number): number[] {
  return Array.from({ length: k }, (_, i) => Math.floor(n / k) + (i < n % k ? 1 : 0));
}

/** Questions wanted per interest: an even share per player, then split across that player's interests. */
export function interestTargets(seats: Seat[], count: number): Map<string, { interest: string; target: number }> {
  const targets = new Map<string, { interest: string; target: number }>();
  evenSplit(count, seats.length).forEach((share, s) => {
    const own = seats[s].interests;
    evenSplit(share, own.length).forEach((n, i) => {
      const key = topicKey(own[i]);
      const entry = targets.get(key) ?? { interest: own[i], target: 0 };
      entry.target += n;
      targets.set(key, entry);
    });
  });
  return targets;
}

/**
 * Pick count questions so each player gets an even share of questions about their own
 * interests, taking turns (player A, player B, A, B...). If a player's pool runs dry,
 * the rest is filled from whatever is left.
 */
export function balanceByPlayer<T extends { interest: string }>(items: T[], seats: Seat[], count: number): T[] {
  const pools = new Map<string, T[]>();
  const keys = new Set(seats.flatMap((seat) => seat.interests.map(topicKey)));
  const other: T[] = [];
  for (const item of items) {
    const k = topicKey(item.interest);
    const match = keys.has(k)
      ? k
      : [...keys].find((key) => key && (k.includes(key) || key.includes(k)));
    if (match) {
      const pool = pools.get(match) ?? [];
      pool.push(item);
      pools.set(match, pool);
    } else other.push(item);
  }
  const quota = evenSplit(count, seats.length);
  const cursor = seats.map(() => 0);
  const picked: T[] = [];
  let progress = true;
  while (picked.length < count && progress) {
    progress = false;
    seats.forEach((seat, s) => {
      if (quota[s] <= 0 || picked.length >= count) return;
      for (let tries = 0; tries < seat.interests.length; tries += 1) {
        const key = topicKey(seat.interests[cursor[s] % seat.interests.length]);
        cursor[s] += 1;
        const item = pools.get(key)?.shift();
        if (item) {
          picked.push(item);
          quota[s] -= 1;
          progress = true;
          return;
        }
      }
    });
  }
  const leftovers = [...pools.values()].flat().concat(other);
  while (picked.length < count && leftovers.length) picked.push(leftovers.shift()!);
  return picked;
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
  onProgress?.({
    stage: "question_formulation",
    message: "Writing questions...",
    percent: 15,
  });

  // Step 1: one call writes questions, wrong answers and stories, with a few
  // spares because the fact-check drops some.
  const seats = seatsFor(interests, logContext.players);
  const plan = [...interestTargets(seats, questionCount).values()]
    .filter((entry) => entry.target > 0)
    .map((entry) => ({ interest: entry.interest, questions: entry.target + Math.max(1, Math.ceil(entry.target * 0.4)) }));
  const writeCount = plan.reduce((sum, entry) => sum + entry.questions, 0);
  const writePrompt = interpolate(PROMPTS.questionWriting, {
    INTERESTS: JSON.stringify(plan, null, 2),
    QUESTION_COUNT: String(writeCount),
  });
  const writeResponse = await callModel(writePrompt, {
    stage: "question_formulation",
    roomCode,
    runId,
  });
  addCallCost(writeResponse);
  const written = QuestionWritingSchema.parse(JSON.parse(extractJson(writeResponse.text))).questions.map((q) => ({
    interest: normalizeTopicValue(q.interest, "General"),
    text: q.text.trim(),
    answer: q.answer.trim(),
    wrong: q.wrong,
    story: (q.story ?? "").trim(),
  }));

  onProgress?.({
    stage: "fact_extraction",
    message: "Fact-checking every question...",
    percent: 50,
  });

  // Step 2: one web-searched check per question, in parallel.
  const reviews: QuestionReview[] = await mapLimit(written, 6, async (q) => {
    const base = { ...q, note: "", source: "", sourceUrl: "", kept: false };
    try {
      const checkPrompt = interpolate(PROMPTS.factCheck, {
        TEXT: q.text,
        ANSWER: q.answer,
        STORY: q.story,
      });
      // Models sometimes answer a web-searched check in prose; ask once more.
      let check: z.infer<typeof FactCheckSchema> | null = null;
      for (let attempt = 0; attempt < 2 && !check; attempt += 1) {
        const checkResponse = await callModel(checkPrompt, { stage: "fact_extraction", roomCode, runId }, true, 3);
        addCallCost(checkResponse);
        try {
          check = FactCheckSchema.parse(JSON.parse(extractJson(checkResponse.text)));
        } catch (parseError) {
          if (attempt === 1) throw parseError;
        }
      }
      if (!check) throw new Error("fact-check returned nothing usable");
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
  });

  const finalizedQuestions: Question[] = [];
  const reviewFor = new Map<Question, QuestionReview>();
  reviews.forEach((r) => {
    const options = buildOptions(r.answer, r.wrong);
    if (r.verdict === "rejected" || r.verdict === "error") r.dropReason = `fact-check ${r.verdict}`;
    else if (!r.searched) r.dropReason = "fact-check did not search";
    else if (answerInQuestion(r.text, r.answer)) r.dropReason = "answer is in the question";
    else if (!options) r.dropReason = "bad wrong answers";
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

  onProgress?.({
    stage: "complete",
    message: "Questions ready!",
    percent: 100,
  });

  const outputQuestions = balanceByPlayer(finalizedQuestions, seats, questionCount);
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
