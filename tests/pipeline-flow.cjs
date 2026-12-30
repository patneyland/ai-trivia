// Run after npm run build. The question pipeline with the model stubbed out:
// fact-check drops get topped up to the full count, every topic shows up, and the
// order is shuffled so one player's topics don't come up back to back.
const assert = require("node:assert/strict");
const client = require("../server/dist/ai/client");
const pipeline = require("../server/dist/ai/pipeline");
const { topicKey } = require("../shared/dist");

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
    [topicKey("Space"), { interest: "Space", target: 5 }],
    [topicKey("Dallas Mavericks"), { interest: "Dallas Mavericks", target: 5 }],
  ]);
  const kept = [...Array(5)].map(() => ({ interest: "Space" })).concat([{ interest: "Dallas Mavericks" }, { interest: "dallas mavericks" }]);
  assert.deepEqual(pipeline.topUpPlan(targets, kept, 10), [{ interest: "Dallas Mavericks", questions: 4 }]);
  assert.deepEqual(pipeline.topUpPlan(targets, [...kept, ...kept, ...kept], 10), []);
  // Plenty in total, but one topic short: still topped up.
  assert.deepEqual(pipeline.topUpPlan(targets, [...kept, ...kept.slice(0, 5)], 10), [{ interest: "Dallas Mavericks", questions: 4 }]);
}

// Repeats: same answer, or near-identical wording, are the same question.
{
  const rep = pipeline.isRepeatQuestion;
  const q = (text, answer) => ({ text, answer });
  assert.ok(rep(q("What does Michael Scott burn on his foot in the morning?", "George Foreman Grill"),
    q("What does Michael Scott burn on his foot, causing him to declare 'I enjoy having breakfast in bed'?", "His foot on a grill")), "same wording");
  assert.ok(rep(q("Which Mavericks legend is known for his one-legged fadeaway?", "Dirk Nowitzki"),
    q("Who led the Mavericks to the 2011 title?", "dirk nowitzki")), "same answer");
  assert.ok(!rep(q("What is Dwight Schrute's middle name?", "Kurt"), q("What crop is grown on Dwight Schrute's farm?", "Beets")), "different questions, same character");
  assert.ok(!rep(q("What kind of tea does Uncle Iroh love most?", "Jasmine"), q("What is the name of Iroh's tea shop?", "The Jasmine Dragon")), "related but different");
}

// Whole pipeline: the first round loses every Mavericks question to the fact-check.
let writeCalls = 0;
// Distinct made-up words so stub questions never look like repeats of each other.
let tagN = 0;
const tag = () => `zq${(tagN += 1)}x`;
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
      // Baking question 2 repeats question 1 (same answer): only one may survive.
      text: `${writeCalls === 1 && interest === "Dallas Mavericks" ? "DROP " : ""}${interest} ${tag()} ${tag()} ${tag()}?`,
      answer: interest === "Baking" && i === 1 ? `Answer ${writeCalls}-0 ${interest}` : `Answer ${writeCalls}-${i} ${interest}`,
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
  const answers = report.questions.map((q) => q.answer.toLowerCase());
  assert.equal(new Set(answers).size, answers.length, "no repeated answers in one game");
  assert.ok(report.reviews.some((r) => r.dropReason === "repeat of another question"), "repeat was dropped");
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
  console.log("PASS pipeline: fact-check drops topped up to 10, every topic covered, shuffled order with turns spread out, live per-question progress, no repeat questions.");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
