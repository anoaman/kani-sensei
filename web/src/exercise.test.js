import test from "node:test";
import assert from "node:assert/strict";
import { exerciseFor, splitKana } from "./exercise.js";

const steady = () => 0.4;
const part = (characters, meaning, type = "radical") => ({ characters, meaning, type });
const card = (over) => ({
  type: "kanji", characters: "休", meaning: "Rest", meanings: ["Rest"],
  readings: [{ reading: "きゅう", primary: true }],
  components: [part("亻", "Leader"), part("木", "Tree")], similar: [], ...over,
});
const labels = (exercise) => exercise.tiles.map((tile) => tile.label);

test("small kana stay with the kana before them", () => {
  assert.deepEqual(splitKana("きゅう"), ["きゅ", "う"]);
  assert.deepEqual(splitKana("がっこう"), ["が", "っ", "こ", "う"]);
});

test("a kanji with two parts asks for the parts, in any order", () => {
  const exercise = exerciseFor(card(), "meaning", steady);
  assert.equal(exercise.kind, "parts");
  assert.deepEqual(exercise.answer, ["亻", "木"]);
  assert.equal(exercise.ordered, false);
  assert.equal(labels(exercise).length, 5);
  for (const label of ["亻", "木"]) assert.ok(labels(exercise).includes(label));
});

test("a word of two kanji is rebuilt in order", () => {
  const exercise = exerciseFor(card({
    type: "vocabulary", characters: "人工", meanings: ["Artificial"],
    components: [part("工", "Construction", "kanji"), part("人", "Person", "kanji")],
  }), "meaning", steady);
  assert.equal(exercise.kind, "word");
  assert.deepEqual(exercise.answer, ["人", "工"]);
  assert.equal(exercise.ordered, true);
});

test("an item made of one part is picked out of a line-up instead", () => {
  const exercise = exerciseFor(card({ characters: "二", meanings: ["Two"], components: [part("二", "Two")] }), "meaning", steady);
  assert.equal(exercise.kind, "spot");
  assert.deepEqual(exercise.answer, ["二"]);
  assert.equal(labels(exercise).length, 4);
});

test("look-alikes come first, and nothing else in the line-up can be right", () => {
  const exercise = exerciseFor(card({
    characters: "大", meanings: ["Big", "Large"], components: [],
    similar: [part("犬", "Dog", "kanji"), part("太", "Fat", "kanji")],
  }), "meaning", steady);
  assert.ok(labels(exercise).includes("犬") && labels(exercise).includes("太"));
  assert.equal(labels(exercise).filter((label) => label === "大").length, 1);
  const water = exerciseFor(card({ type: "radical", characters: "氵", meanings: ["Water"], components: [] }), "meaning", steady);
  assert.ok(!labels(water).includes("水"));
});

test("a missed reading is rebuilt from kana", () => {
  const exercise = exerciseFor(card(), "reading", steady);
  assert.equal(exercise.kind, "reading");
  assert.deepEqual(exercise.answer, ["きゅ", "う"]);
  assert.equal(new Set(labels(exercise)).size, labels(exercise).length);
  assert.ok(labels(exercise).length >= 4);
});

test("a repeated kana gets a tile for each time it's needed", () => {
  const exercise = exerciseFor(card({ readings: [{ reading: "ちち", primary: true }] }), "reading", steady);
  assert.equal(labels(exercise).filter((label) => label === "ち").length, 2);
});

test("a meaning exercise never mentions the reading", () => {
  for (const over of [{}, { components: [] }]) {
    assert.ok(!JSON.stringify(exerciseFor(card(over), "meaning", steady)).includes("きゅう"));
  }
});

test("a picture-only radical or a missing card has no exercise", () => {
  assert.equal(exerciseFor(card({ type: "radical", characters: null, components: [] }), "meaning", steady), null);
  assert.equal(exerciseFor(null, "meaning", steady), null);
  assert.equal(exerciseFor(card({ readings: [] }), "reading", steady), null);
});

test("tiles have unique ids", () => {
  const { tiles } = exerciseFor(card({ readings: [{ reading: "ちち", primary: true }] }), "reading", Math.random);
  assert.equal(new Set(tiles.map((tile) => tile.id)).size, tiles.length);
});
