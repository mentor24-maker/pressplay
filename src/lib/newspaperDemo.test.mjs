import { test } from "node:test";
import assert from "node:assert/strict";
import { STORY, QUESTIONS, GAME_KEY } from "./newspaperDemo.js";
import { TRACKED_GAMES } from "./gameEvents.js";

test("the sample quiz is one the recorder accepts", () => assert.ok(TRACKED_GAMES.includes(GAME_KEY)));

test("every answer is stated in the paragraph its link points to", () => {
  const byId = new Map(STORY.paragraphs.map((p) => [`#${p.id}`, p.text]));
  assert.equal(byId.size, STORY.paragraphs.length, "paragraph ids are unique");
  for (const q of QUESTIONS) assert.ok(byId.get(q.url)?.includes(q.proof), q.question);
});

test("every question can be played: four different options, one right answer, an explanation", () => {
  assert.equal(QUESTIONS.length, 5);
  for (const q of QUESTIONS) {
    assert.equal(new Set(q.options).size, 4, q.question);
    assert.ok(q.options[q.answer], q.question);
    assert.ok(q.explanation, q.question);
  }
  assert.ok(new Set(QUESTIONS.map((q) => q.answer)).size > 2, "the right answer is not always in the same place");
});
