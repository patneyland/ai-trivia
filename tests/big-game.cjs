// Run after npm run build. Thirty-question games (the limit) and fifty, to be safe, with the model stubbed out: replies cut off
// at the real token limit, a failing call, dropped questions, and topics players share.
const assert = require("node:assert/strict");
const client = require("../server/dist/ai/client");
const pipeline = require("../server/dist/ai/pipeline");
const { publicRoom } = require("../server/dist/game");
const { topicKey } = require("../shared/dist");

// How slowly the stub answers: 0 for tests. SPEED=0.1 plays game-night timings ten times faster.
const SPEED = Number(process.env.SPEED) || 0;
const TOKENS_PER_QUESTION = 155;
const MAX_TOKENS = 8192;

// --- Same topic, typed differently ---
for (const same of ["frozen pizza", "Frozen Pizzas", " The frozen pizza! "]) assert.equal(topicKey(same), topicKey("Frozen pizza"));
assert.equal(topicKey("What About Bob?"), topicKey("what about bob"));
assert.notEqual(topicKey("Birds of Utah"), topicKey("Birds of Arizona"));
assert.notEqual(topicKey("🍕"), topicKey("🎸"));

// --- A shared topic gets one player's share ---
const split = (topics, count) => {
  const seats = topics.map((interests, i) => ({ name: `P${i}`, interests }));
  const targets = [...pipeline.interestTargets(seats, count).values()];
  assert.equal(targets.reduce((sum, t) => sum + t.target, 0), count, "adds up");
  return Object.fromEntries(targets.map((t) => [t.interest, t.target]));
};
// Game night: two of seven players picked childbirth, and it got 7 of 20 questions.
const night = split([["Childbirth"], ["Tesla"], ["childbirth"], ["Chili's"], ["Disney"], ["McDonald's"], ["Birds"]], 20);
assert.ok(night.Childbirth <= 4, `childbirth: ${night.Childbirth}`);
assert.ok(Math.max(...Object.values(night)) - Math.min(...Object.values(night)) <= 1, "topics even");
assert.deepEqual(split([["Space", "Tesla"], ["Space"]], 10), { Space: 5, Tesla: 5 });
assert.deepEqual(split([["Space"], ["space"]], 10), { Space: 10 });
assert.deepEqual(split([["A1", "B1"], ["C1"]], 10), { A1: 3, B1: 2, C1: 5 });

// --- Writing calls stay small ---
const batches = pipeline.writeBatches([{ interest: "Big", questions: 40 }, ...[7, 7, 7, 3].map((questions, i) => ({ interest: `T${i}`, questions }))]);
for (const batch of batches) assert.ok(batch.reduce((sum, e) => sum + e.questions, 0) <= 15);
assert.equal(batches.flat().reduce((sum, e) => sum + e.questions, 0), 64);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let calls, running, mostRunning, failWrites, dropEvery, word = 0;
const newWord = () => `zq${(word += 1)}x`;
client.chat = async ({ prompt, webSearch }) => {
  const usage = { promptTokens: 1, completionTokens: 1, costUsd: webSearch ? 0.0094 : 0.004 };
  const done = (text) => ({ text, usage, finishReason: "stop", generationId: null, model: "stub" });
  if (webSearch) {
    calls.check += 1;
    const n = calls.check;
    running += 1;
    mostRunning = Math.max(mostRunning, running);
    await sleep(SPEED * (n % 12 ? 1900 : 5500));
    running -= 1;
    if (n === 5) return done("Sorry, here is some prose.");
    return done(JSON.stringify({ searched: true, verdict: n % dropEvery ? "confirmed" : "rejected" }));
  }
  calls.write += 1;
  const n = calls.write;
  const plan = JSON.parse(prompt.match(/\[\s*\{[\s\S]*?\}\s*\]/)[0]);
  const wanted = plan.reduce((sum, e) => sum + e.questions, 0);
  assert.ok(!prompt.includes("{{"), "prompt filled in");
  if (plan.length === 1 && n > 1 && calls.solo) assert.match(prompt, /Already written for this game/);
  await sleep(SPEED * (1500 + (wanted * TOKENS_PER_QUESTION) / 0.12));
  if (failWrites.includes(n)) throw new Error("OpenRouter 503");
  const text = JSON.stringify({
    questions: plan.flatMap(({ interest, questions }) =>
      Array.from({ length: questions }, () => ({
        interest,
        text: `${newWord()} ${newWord()} ${newWord()}?`,
        answer: newWord(),
        wrong: ["Wrong A", "Wrong B", "Wrong C"],
        story: "A story.",
      })),
    ),
  });
  // A reply longer than the limit is cut off, and no longer reads as JSON.
  return done(wanted * TOKENS_PER_QUESTION > MAX_TOKENS ? text.slice(0, text.length / 2) : text);
};

const print = console.log;
console.log = () => {};
console.error = () => {};
async function game(players, count, { fail = [], drop = 6, solo = false } = {}) {
  calls = { write: 0, check: 0, solo };
  running = mostRunning = 0;
  failWrites = fail;
  dropEvery = drop;
  const events = [];
  const started = Date.now();
  const report = await pipeline.generateQuestionsWithReport(players.flatMap((p) => p.interests), count, (e) => events.push(e), { players });
  for (let i = 1; i < events.length; i += 1) assert.ok(events[i].percent >= events[i - 1].percent, "progress never goes backwards");
  for (const e of events) if (e.total !== undefined) assert.ok(e.checked <= e.total, `checked ${e.checked} of ${e.total}`);
  assert.equal(events.at(-1).percent, 100);
  assert.ok(mostRunning <= 10, `checks at once: ${mostRunning}`);
  assert.equal(new Set(report.questions.map((q) => q.answer)).size, report.questions.length);
  return { ...report, seconds: (Date.now() - started) / 1000 };
}
const named = (...topics) => topics.map((interests, i) => ({ name: `P${i}`, interests: [interests].flat() }));

(async () => {
  const eight = named("Childbirth", "Tesla", "childbirth", ["Birds", "Space", "Soup"], "Chili's", "Disney", "Pickles", "Geese");
  const [limit, full, broken, alone, down] = [
    await game(eight, 30),
    await game(eight, 50),
    await game(eight, 50, { fail: [2, 3, 6] }),
    await game(named("Shrek"), 50, { solo: true }),
    await game(eight, 50, { fail: Array.from({ length: 99 }, (_, i) => i + 1) }).catch((error) => error),
  ];
  assert.equal(limit.questions.length, 30);
  assert.equal(full.questions.length, 50);
  const got = (topic) => full.questions.filter((q) => topicKey(q.interest) === topicKey(topic)).length;
  assert.ok(got("Childbirth") <= 8, `shared topic: ${got("Childbirth")}`);
  assert.equal(broken.questions.length, 50, "failed calls are made up for");
  assert.equal(alone.questions.length, 50, "one topic, fifty questions");
  assert.ok(down instanceof Error, "AI down: the game says so instead of starting empty");

  // Room updates in a 50-question, 12-player game stay under Postgres' 8000-byte notify limit.
  const players = Array.from({ length: 12 }, (_, i) => ({
    id: "3f0c9d1e-8b1a-4c57-9d5f-0c2b7f1e6a0" + (i % 10), name: `Bartholomew ${i}`, score: 12345, streak: 3, bestStreak: 9,
    interests: ["Birds of Arizona", "McDonald's breakfast"], isHost: false, hasSubmittedInterests: true, connected: true, photoKey: "0123456789abcdef",
  }));
  const question = { interest: "Birds of Arizona", subInterest: "Birds of Arizona", text: "q".repeat(180), options: Array(4).fill("o".repeat(40)), answer: "o".repeat(40), story: "s".repeat(300), source: "x".repeat(60), sourceUrl: "u".repeat(90) };
  const all = (value) => ({ 7: Object.fromEntries(players.map((p, i) => [p.id + i, value])) });
  const bytes = JSON.stringify(publicRoom({
    code: "ABCDEF", rev: 900, hostId: players[0].id, hostConnected: true, state: "revealing", players, questions: Array(50).fill(question),
    currentQuestion: 7, questionCount: 50, timerSeconds: 20, timerStartedAt: Date.now(), answeredCount: 12,
    answers: all({ choice: "o".repeat(40), timeMs: 12345 }), ratings: all("great"), sockets: {}, awayUntil: {}, blipUntil: {}, tokens: {},
  })).length;
  console.log = print;
  if (SPEED) for (const [name, g] of Object.entries({ limit, full, broken, alone })) print(name, `${g.seconds.toFixed(0)}s`, `$${g.costUsd.toFixed(2)}`, `${g.callCount} calls`);
  print(`biggest update ${bytes} bytes`);
  assert.ok(bytes < 7800, `update too big: ${bytes}`);
  print("PASS big games: 30 and 50 questions despite cut-off replies, failed calls and drops; shared topics capped; steady progress.");
})().catch((error) => {
  console.log = print;
  print(error);
  process.exitCode = 1;
});
