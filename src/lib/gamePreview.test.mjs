import { test } from "node:test";
import assert from "node:assert/strict";
import { previewFor } from "./gamePreview.js";

const q = () => ({ question: "Q?", options: ["a", "b"], answer: 1, explanation: "why", url: "https://x.test/s", source: "X" });

test("a Know Your City quiz plays in the quiz player", () => {
  const r = previewFor({ id: 1, type: "quiz", status: "draft", payload: { local: true, questions: [q()] } });
  assert.equal(r.player, "quiz");
  assert.equal(r.props.name, "Know Your City");
  assert.equal(r.props.questions[0].answer, 1);
});

test("a Daily News Quiz plays in the same player, under its own name", () => {
  const r = previewFor({ id: 2, type: "quiz", status: "draft", payload: { format: "daily_news", questions: [q()] } });
  assert.equal(r.player, "quiz");
  assert.equal(r.props.name, "Daily News Quiz");
});

test("a satire round uses the public round shaping", () => {
  const h = (headline, answer) => ({ headline, answer });
  const r = previewFor({ id: 3, type: "satire", status: "draft", payload: { local: true, headlines: [h("A", "fact"), h("B", "fiction"), h("C", "satire")] } });
  assert.equal(r.player, "round");
  assert.equal(r.props.headlines.length, 3);
});

test("a satire round with fewer than two valid headlines is explained, not played", () => {
  const r = previewFor({ id: 4, type: "satire", status: "draft", payload: { local: true, headlines: [{ headline: "A", answer: "fact" }, { headline: "", answer: "fiction" }] } });
  assert.equal(r.player, null);
  assert.match(r.reason, /two valid headlines/);
});

test("a prediction is a list of one, in preview mode, open even past its decision date", () => {
  const r = previewFor({ id: 5, type: "predict", status: "draft", payload: { question: "Will it?", options: ["yes", "no"], answer_date: "2001-01-01" } });
  assert.equal(r.player, "predict");
  assert.equal(r.props.preview, true);
  assert.equal(r.props.predictions.length, 1);
  assert.equal(r.props.predictions[0].open, true);
});

test("a prediction with a recorded result is not reopened", () => {
  const r = previewFor({ id: 6, type: "predict", status: "published", payload: { question: "Will it?", options: ["yes", "no"], outcome: 0 } });
  assert.equal(r.props.predictions[0].open, false);
});

test("a poll has no player", () => {
  const r = previewFor({ id: 7, type: "poll", status: "draft", payload: { question: "?", options: ["a", "b"] } });
  assert.equal(r.player, null);
  assert.ok(r.reason);
});

test("broken payloads give a reason and never throw", () => {
  for (const g of [
    null,
    { id: 8, type: "quiz", payload: {} },
    { id: 9, type: "quiz", payload: { local: true, questions: [{ question: "no options" }] } },
    { id: 10, type: "predict", payload: { question: "only one", options: ["a"] } },
    { id: 11, type: "mystery", payload: null },
  ]) {
    const r = previewFor(g);
    assert.equal(r.player, null);
    assert.ok(r.reason);
  }
});
