// Run after npm run build. The question pipeline with the model stubbed out:
// fact-check drops get topped up to the full count, every topic shows up, and the
// order is shuffled so one player's topics don't come up back to back.
const assert = require("node:assert/strict");
const client = require("../server/dist/ai/client");
const pipeline = require("../server/dist/ai/pipeline");

// spreadShuffle (pure): same items, and no two in a row from one group when avoidable.
{
  const items = [...Array(5)].map((_, i) => ({ g: "a", i })).concat([...Array(5)].map((_, i) => ({ g: "b", i })));
  for (let run = 0; run < 50; run += 1) {
    const out = pipeline.spreadShuffle(items, (x) => x.g);
    assert.equal(out.length, 10);
    assert.deepEqual(new Set(out), new Set(items));
    for (let i = 1; i < out.length; i += 1) assert.notEqual(out[i].g, out[i - 1].g, "groups alternate");
  }
}

// topUpPlan (pure): asks again for exactly what each topic is missing, plus one spare.
{
  const targets = new Map([
    ["space", { interest: "Space", target: 5 }],
    ["dallas mavericks", { interest: "Dallas Mavericks", target: 5 }],
  ]);
  const kept = [...Array(5)].map(() => ({ interest: "Space" })).concat([{ interest: "Dallas Mavericks" }, { interest: "dallas mavericks" }]);
  assert.deepEqual(pipeline.topUpPlan(targets, kept, 10), [{ interest: "Dallas Mavericks", questions: 4 }]);
  assert.deepEqual(pipeline.topUpPlan(targets, [...kept, ...kept, ...kept], 10), []);
  // Plenty in total, but one topic short: still topped up.
  assert.deepEqual(pipeline.topUpPlan(targets, [...kept, ...kept.slice(0, 5)], 10), [{ interest: "Dallas Mavericks", questions: 4 }]);
}

// Whole pipeline: the first round loses every Mavericks question to the fact-check.
let writeCalls = 0;
client.chat = async ({ prompt, webSearch }) => {
  const usage = { promptTokens: 1, completionTokens: 1, costUsd: 0.001 };
  const done = (text) => ({ text, usage, finishReason: "stop", generationId: null, model: "stub" });
  if (webSearch) {
    const drop = /DROP/.test(prompt);
    return done(JSON.stringify({ searched: true, verdict: drop ? "rejected" : "confirmed", note: "stub" }));
  }
  writeCalls += 1;
  const plan = JSON.parse(prompt.match(/\[\s*\{[\s\S]*?\}\s*\]/)[0]);
  const questions = plan.flatMap(({ interest, questions: n }) =>
    Array.from({ length: n }, (_, i) => ({
      interest,
      // Round one: the Mavericks questions all fail the check.
      text: `${writeCalls === 1 && interest === "Dallas Mavericks" ? "DROP " : ""}Round ${writeCalls} ${interest} question ${i + 1}?`,
      answer: `Answer ${writeCalls}-${i}`,
      wrong: [`Wrong A ${i}`, `Wrong B ${i}`, `Wrong C ${i}`],
      story: "A fun fact.",
    })),
  );
  return done(JSON.stringify({ questions }));
};

(async () => {
  const players = [
    { name: "Pat", interests: ["Space", "Dallas Mavericks"] },
    { name: "Lauren", interests: ["Baking"] },
  ];
  const events = [];
  const report = await pipeline.generateQuestionsWithReport(["Space", "Dallas Mavericks", "Baking"], 10, (p) => events.push(p), { players });
  // Loading screen: a progress update per checked question, never going backwards, ending at 100.
  const checks = events.filter((e) => e.stage === "fact_extraction" && e.checked > 0);
  assert.ok(checks.length >= 10, "one update per checked question");
  for (let i = 1; i < events.length; i += 1) assert.ok(events[i].percent >= events[i - 1].percent, "progress never goes backwards");
  assert.equal(events.at(-1).percent, 100);
  const lastTopics = checks.at(-1).topics;
  assert.ok(lastTopics.every((t) => t.ready <= t.wanted), "ready capped at wanted");
  assert.equal(lastTopics.reduce((n, t) => n + t.wanted, 0), 10);
  const qs = report.questions;
  assert.equal(writeCalls, 2, "one top-up round");
  assert.equal(qs.length, 10, "full count after top-up");
  const count = (t) => qs.filter((q) => q.interest === t).length;
  assert.equal(count("Baking"), 5);
  assert.ok(count("Dallas Mavericks") >= 2, "Mavericks made it in");
  assert.equal(count("Space") + count("Dallas Mavericks"), 5);
  const owner = (q) => (q.interest === "Baking" ? "Lauren" : "Pat");
  for (let i = 1; i < qs.length; i += 1) assert.notEqual(owner(qs[i]), owner(qs[i - 1]), "turns alternate");
  console.log("PASS pipeline: fact-check drops topped up to 10, every topic covered, shuffled order with turns spread out, live per-question progress.");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
