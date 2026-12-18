import { z } from "zod";
import type { Question, GenerationStage } from "@trivia/shared";
import { randomUUID } from "crypto";
import { chat, getModel } from "./client";
import { PROMPTS } from "./prompts";

const TopicExpansionSchema = z.object({
  topics: z.array(
    z.object({
      interest: z.string(),
      subtopics: z.array(z.string()),
    })
  ),
});

const FactExtractionSchema = z.object({
  facts: z.array(
    z.object({
      subtopic: z.string(),
      fact: z.string(),
      answer: z.string(),
    })
  ),
});

const QuestionFormulationSchema = z.object({
  questions: z.array(
    z.object({
      interest: z.string().optional(),
      subInterest: z.string().optional(),
      text: z.string(),
      answer: z.string(),
    })
  ),
});

const DistractorSchema = z.object({
  questions: z.array(
    z.object({
      id: z.coerce.number().int(),
      distractors: z.array(z.string()),
    })
  ),
});

type ProgressFn = (payload: { stage: GenerationStage; message: string; percent: number }) => void;
type ModelCallStage = Exclude<GenerationStage, "complete">;

type GenerationLogContext = {
  roomCode?: string;
  runId?: string;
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
  allowSearch = false
): Promise<ModelCallResult> {
  const startedAtMs = Date.now();
  const result = await chat({ prompt, webSearch: allowSearch });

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

export async function generateQuestions(
  interests: string[],
  questionCount: number,
  onProgress?: ProgressFn,
  logContext: GenerationLogContext = {}
): Promise<Question[]> {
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
    stage: "topic_expansion",
    message: "Expanding topics...",
    percent: 10,
  });

  const topicPrompt = interpolate(PROMPTS.topicExpansion, {
    INTERESTS: JSON.stringify(interests, null, 2),
    QUESTION_COUNT: String(questionCount),
  });
  const topicResponse = await callModel(topicPrompt, {
    stage: "topic_expansion",
    roomCode,
    runId,
  });
  addCallCost(topicResponse);
  const topicJson = TopicExpansionSchema.parse(
    JSON.parse(extractJson(topicResponse.text))
  );
  const subtopicToInterest = new Map<string, string>();
  topicJson.topics.forEach((topic) => {
    const interest = normalizeTopicValue(topic.interest, "General");
    topic.subtopics.forEach((subtopic) => {
      const normalizedSubtopic = normalizeTopicValue(subtopic, "General");
      subtopicToInterest.set(normalizedSubtopic, interest);
    });
  });
  const subtopics = topicJson.topics.flatMap((topic) =>
    topic.subtopics.map((subtopic) => normalizeTopicValue(subtopic, "General"))
  );

  onProgress?.({
    stage: "fact_extraction",
    message: "Researching facts...",
    percent: 35,
  });

  const factPrompt = interpolate(PROMPTS.factExtraction, {
    SUBTOPICS: JSON.stringify(subtopics, null, 2),
  });
  const factResponse = await callModel(
    factPrompt,
    {
      stage: "fact_extraction",
      roomCode,
      runId,
    },
    true
  );
  addCallCost(factResponse);
  const factJson = FactExtractionSchema.parse(JSON.parse(extractJson(factResponse.text)));
  const enrichedFacts = factJson.facts.map((fact) => ({
    subInterest: normalizeTopicValue(fact.subtopic, "General"),
    interest: normalizeTopicValue(
      subtopicToInterest.get(normalizeTopicValue(fact.subtopic, "General")),
      "General"
    ),
    fact: fact.fact,
    answer: fact.answer,
  }));

  onProgress?.({
    stage: "question_formulation",
    message: "Formulating questions...",
    percent: 65,
  });

  const questionPrompt = interpolate(PROMPTS.questionFormulation, {
    FACTS: JSON.stringify(enrichedFacts, null, 2),
    QUESTION_COUNT: String(questionCount),
  });
  const questionResponse = await callModel(questionPrompt, {
    stage: "question_formulation",
    roomCode,
    runId,
  });
  addCallCost(questionResponse);
  const questionJson = QuestionFormulationSchema.parse(
    JSON.parse(extractJson(questionResponse.text))
  );
  const normalizedQuestions = questionJson.questions.map((question, index) => ({
    interest: normalizeTopicValue(
      question.interest,
      enrichedFacts[index]?.interest ?? "General"
    ),
    subInterest: normalizeTopicValue(
      question.subInterest,
      enrichedFacts[index]?.subInterest ?? "General"
    ),
    text: question.text,
    answer: question.answer,
  }));

  onProgress?.({
    stage: "distractor_generation",
    message: "Generating answer options...",
    percent: 85,
  });

  const distractorPrompt = interpolate(PROMPTS.distractorGeneration, {
    QUESTIONS: JSON.stringify(
      normalizedQuestions.map((q, id) => ({ id, text: q.text, answer: q.answer })),
      null,
      2
    ),
  });
  const distractorResponse = await callModel(distractorPrompt, {
    stage: "distractor_generation",
    roomCode,
    runId,
  });
  addCallCost(distractorResponse);
  const distractorJson = DistractorSchema.parse(
    JSON.parse(extractJson(distractorResponse.text))
  );
  // Join by id, keep text and answer from the question stage, build options in code.
  const distractorsById = new Map(distractorJson.questions.map((q) => [q.id, q.distractors]));
  const finalizedQuestions: Question[] = [];
  normalizedQuestions.forEach((question, id) => {
    const options = buildOptions(question.answer, distractorsById.get(id) ?? []);
    if (!options) {
      structuredLog(
        { event: "question_dropped", roomCode, runId, reason: "bad_distractors", text: question.text },
        "error"
      );
      return;
    }
    finalizedQuestions.push({ ...question, answer: question.answer.trim(), options });
  });

  onProgress?.({
    stage: "complete",
    message: "Questions ready!",
    percent: 100,
  });

  const outputQuestions = finalizedQuestions.slice(0, questionCount);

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

  return outputQuestions;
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
