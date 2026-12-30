import test from "node:test";
import assert from "node:assert/strict";
import { courseRound, practiceFromQuery, practiceRound } from "./rounds.js";

const question = (id, over) => ({ id, prompt_type: "meaning", characters: "休", object_type: "kanji", level: 3, ...over });

function drillClient(answers = {}) {
  const calls = [];
  return {
    calls,
    startDrill: async (body) => { calls.push(body); return { session_id: "s1", questions: [question("q1"), question("q2", { prompt_type: "reading" })] }; },
    answerDrill: async (body) => { calls.push(body); return answers[body.question_id]; },
  };
}

test("a practice round asks for what was picked", async () => {
  const client = drillClient();
  await practiceRound({ min: 2, max: 4, count: 20, types: ["kanji"], pool: "decay" }, client).load();
  assert.deepEqual(client.calls[0], {
    min_level: 2, max_level: 4, count: 20, object_types: ["kanji"], pool: "decay", kind: "recall", modes: ["meaning", "reading"],
  });
});

test("practice questions carry their own item", async () => {
  const { queue, size } = await practiceRound({ min: 1, max: 1 }, drillClient()).load();
  assert.equal(size, 2);
  assert.deepEqual(queue.map((entry) => [entry.question_id, entry.prompt_type]), [["q1", "meaning"], ["q2", "reading"]]);
  assert.deepEqual(queue[0].item, { characters: "休", type: "kanji", level: 3, stage_name: "Level 3" });
});

test("a practice miss comes back as the server's new question", async () => {
  const client = drillClient({ q1: { correct: false, reveal: { subject_id: 9 }, requeued: question("q1b") } });
  const round = practiceRound({ min: 1, max: 1 }, client);
  const { queue } = await round.load();
  const result = await round.answer(queue[0], { gave_up: true });
  assert.deepEqual(client.calls[1], { session_id: "s1", question_id: "q1", gave_up: true });
  assert.equal(result.subject_id, 9);
  assert.equal(result.again.question_id, "q1b");
  assert.equal(result.again.item, queue[0].item);
});

test("a practice miss that hit the repeat limit is let go", async () => {
  const round = practiceRound({ min: 1, max: 1 }, drillClient({ q1: { correct: false, reveal: {}, requeued: null } }));
  const { queue } = await round.load();
  assert.equal((await round.answer(queue[0], { text: "x" })).again, null);
});

test("a nudge passes straight through", async () => {
  const round = practiceRound({ min: 1, max: 1 }, drillClient({ q1: { retry: true, close: true, hint: "Look again" } }));
  const { queue } = await round.load();
  assert.deepEqual(await round.answer(queue[0], { text: "x" }), { retry: true, close: true, hint: "Look again" });
});

test("a course round asks each open half once and repeats a miss", async () => {
  const sent = [];
  const client = {
    daily: async () => ({ total: 5, done: 4, items: [{ subject_id: 7, prompts: ["meaning", "reading"] }] }),
    courseAnswer: async (body) => { sent.push(body); return { subject_id: 7, correct: body.text === "rest" }; },
  };
  const round = courseRound({ daily: true }, client);
  const { queue, today, size } = await round.load();
  assert.deepEqual(queue.map((entry) => entry.prompt_type).sort(), ["meaning", "reading"]);
  assert.equal(size, 1);
  assert.equal(today.total, 5);
  const meaning = queue.find((entry) => entry.prompt_type === "meaning");
  assert.equal((await round.answer(meaning, { text: "rest", second_look: false })).again, null);
  assert.equal((await round.answer(meaning, { text: "nap", second_look: true })).again, meaning);
  assert.deepEqual(sent[1], { subject_id: 7, prompt_type: "meaning", text: "nap", second_look: true });
});

test("a level round loads that level and mode", async () => {
  const asked = [];
  await courseRound({ level: 3, mode: "reviews" }, { courseQueue: async (...args) => { asked.push(args); return { items: [] }; } }).load();
  assert.deepEqual(asked, [[3, "reviews"]]);
});

test("practice links are read safely", () => {
  assert.deepEqual(practiceFromQuery("?min=2&max=5&count=20&types=kanji,vocabulary&pool=misses"), { min: 2, max: 5, count: 20, types: ["kanji", "vocabulary"], pool: "misses" });
  assert.deepEqual(practiceFromQuery(""), { min: 1, max: 1, count: 10, types: ["radical", "kanji", "vocabulary"], pool: "decay" });
  assert.deepEqual(practiceFromQuery("?min=9&max=2&count=900"), { min: 9, max: 9, count: 40, types: ["radical", "kanji", "vocabulary"], pool: "decay" });
});
