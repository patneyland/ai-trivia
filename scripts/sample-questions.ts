// Generate question sets offline so they can be read before game night.
//
//   npx tsx scripts/sample-questions.ts --model anthropic/claude-sonnet-5.5 \
//     --count 10 --out docs/samples/run.md "The Office" "Harry Potter" ...
//
// Writes a markdown review (kept and dropped questions, stories, fact-check
// verdicts) plus <out>.cost.json with the real OpenRouter spend.
import dotenv from "dotenv";
import fs from "fs";
import path from "path";

dotenv.config({ path: path.resolve(__dirname, "../.env") });
// The live key is set on Vercel, not in this repo's env file. On Pat's machine,
// fall back to the pat_agent workspace's env file (fills in only what is missing).
if (!process.env.OPENROUTER_API_KEY) {
  dotenv.config({ path: path.resolve(__dirname, "../../pat_agent/.env") });
}

function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : fallback;
}

async function main() {
  const flags = new Set(["--model", "--count", "--out"]);
  const interests = process.argv.slice(2).filter((a, i, all) => !a.startsWith("--") && !flags.has(all[i - 1]));
  const model = arg("model", "");
  if (model) process.env.OPENROUTER_MODEL = model;
  const count = Number(arg("count", "10"));
  const out = path.resolve(arg("out", "docs/samples/sample.md"));

  // Import after the model env var is set.
  const { generateQuestionsWithReport } = await import("../server/src/ai/pipeline");
  const { getModel } = await import("../server/src/ai/client");

  const report = await generateQuestionsWithReport(interests, count, (p) => console.error(`[${p.percent}%] ${p.message}`));

  const lines: string[] = [];
  lines.push(`# Sample: ${interests.join(", ")}`, "");
  lines.push(`Model: \`${getModel()}\` | questions kept: ${report.questions.length}/${count} | written: ${report.reviews.length} | cost: $${report.costUsd.toFixed(4)} | ${report.callCount} calls | ${(report.durationMs / 1000).toFixed(0)}s`, "");
  lines.push("## Kept", "");
  report.questions.forEach((q, i) => {
    const r = report.reviews.find((x) => x.text === q.text);
    lines.push(`### ${i + 1}. ${q.text}`);
    lines.push(`*${q.interest}*`, "");
    lines.push(`- **Answer:** ${q.answer}`);
    lines.push(`- **Options:** ${q.options.join(" | ")}`);
    lines.push(`- **Story:** ${q.story ?? ""}`);
    lines.push(`- **Source:** ${q.source ?? ""}${q.sourceUrl ? ` (${q.sourceUrl})` : ""}`);
    if (r) lines.push(`- **Fact-check:** ${r.verdict}. ${r.note}`);
    lines.push("");
  });
  const dropped = report.reviews.filter((r) => !r.kept);
  lines.push("## Dropped", "");
  if (!dropped.length) lines.push("None.");
  dropped.forEach((r) => lines.push(`- **${r.dropReason}:** ${r.text} (answer: ${r.answer}). ${r.note}`));

  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, lines.join("\n") + "\n");
  fs.writeFileSync(
    out.replace(/\.md$/, ".cost.json"),
    JSON.stringify({ model: getModel(), interests, costUsd: report.costUsd, callCount: report.callCount, durationMs: report.durationMs }, null, 2)
  );
  console.error(`wrote ${out}  cost $${report.costUsd.toFixed(4)}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
