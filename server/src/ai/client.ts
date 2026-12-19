const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";

// Default picked 2026-12-18 from a 4-model spot check (docs/samples/spot-*.md). Override with OPENROUTER_MODEL.
export const DEFAULT_MODEL = "deepseek/deepseek-v4-pro";

export function getModel(): string {
  return process.env.OPENROUTER_MODEL?.trim() || DEFAULT_MODEL;
}

// Thinking models can burn the whole token budget before answering. Off by default;
// set OPENROUTER_REASONING=low|medium|high to turn it on.
function reasoningSetting(): Record<string, unknown> {
  const effort = process.env.OPENROUTER_REASONING?.trim().toLowerCase();
  if (effort === "low" || effort === "medium" || effort === "high") {
    return { effort, exclude: true };
  }
  return { enabled: false };
}

export type ChatUsage = {
  promptTokens: number;
  completionTokens: number;
  costUsd: number; // real spend reported by OpenRouter, not an estimate
};

export type ChatResult = {
  text: string;
  usage: ChatUsage;
  finishReason: string | null;
  generationId: string | null;
  model: string;
};

type ChatOptions = {
  prompt: string;
  webSearch?: boolean;
  searchResults?: number;
  maxTokens?: number;
  timeoutMs?: number;
};

function toNumber(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

export async function chat({
  prompt,
  webSearch = false,
  searchResults = 5,
  maxTokens = 8192,
  timeoutMs = 120_000,
}: ChatOptions): Promise<ChatResult> {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    throw new Error("OPENROUTER_API_KEY is not set");
  }
  const model = getModel();

  const body: Record<string, unknown> = {
    model,
    messages: [{ role: "user", content: prompt }],
    max_tokens: maxTokens,
    temperature: 0.4,
    response_format: { type: "json_object" },
    usage: { include: true },
    reasoning: reasoningSetting(),
  };
  if (webSearch) {
    // OpenRouter's web plugin works with any model.
    body.plugins = [{ id: "web", max_results: searchResults }];
  }

  const response = await fetch(OPENROUTER_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "X-Title": "AI Trivia",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`OpenRouter ${response.status}: ${detail.slice(0, 500)}`);
  }

  const data = (await response.json()) as any;
  if (data.error) {
    throw new Error(`OpenRouter error: ${JSON.stringify(data.error).slice(0, 500)}`);
  }

  const choice = data.choices?.[0];
  const content = choice?.message?.content;
  const text = typeof content === "string" ? content : "";

  return {
    text,
    usage: {
      promptTokens: toNumber(data.usage?.prompt_tokens),
      completionTokens: toNumber(data.usage?.completion_tokens),
      costUsd: toNumber(data.usage?.cost),
    },
    finishReason: choice?.finish_reason ?? null,
    generationId: data.id ?? null,
    model: data.model ?? model,
  };
}
