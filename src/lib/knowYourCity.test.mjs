import { test } from "node:test";
import assert from "node:assert/strict";
import { isKnowYourCity, fullQuiz, publicQuiz, latestKnowYourCity } from "./knowYourCity.js";

const q = (extra = {}) => ({ question: "Q?", options: ["a", "b", "c"], answer: 1, explanation: "because", story_guid: "g1", source: "The Denver Post", url: "https://example.com/1", ...extra });
const quiz = (extra = {}) => ({ id: 1, type: "quiz", status: "draft", payload: { local: true, title: "Know Your City", questions: [q()] }, created_at: "2026-12-16T10:00:00Z", published_at: null, ...extra });

/** A tiny in-memory `games` table with the query shapes this module uses. */
function fakeDb(rows, { failUpdate = false, loseUpdate = false } = {}) {
  const t = rows.map((r) => structuredClone(r));
  return {
    rows: t,
    from() {
      const q = { op: "select", eq: [], order: null, limit: null, patch: null, single: false };
      const b = {
        select() { return b; },
        update(p) { q.op = "update"; q.patch = p; return b; },
        eq(c, v) { q.eq.push([c, v]); return b; },
        order(c, o) { q.order = [c, o.ascending]; return b; },
        limit(n) { q.limit = n; return b; },
        maybeSingle() { q.single = true; return b; },
        then(res, rej) { return Promise.resolve(run()).then(res, rej); },
      };
      const run = () => {
        let hit = t.filter((r) => q.eq.every(([c, v]) => r[c] === v));
        if (q.op === "update") {
          if (failUpdate) return { data: null, error: { message: "boom" } };
          if (loseUpdate) return { data: [], error: null };
          hit.forEach((r) => Object.assign(r, q.patch));
          return { data: hit.map((r) => ({ ...r })), error: null };
        }
        if (q.order) { const [c, asc] = q.order; hit = [...hit].sort((x, y) => ((x[c] ?? "") < (y[c] ?? "") ? -1 : (x[c] ?? "") > (y[c] ?? "") ? 1 : 0) * (asc ? 1 : -1)); }
        if (q.limit != null) hit = hit.slice(0, q.limit);
        return q.single ? { data: hit[0] ? structuredClone(hit[0]) : null, error: null } : { data: structuredClone(hit), error: null };
      };
      return b;
    },
  };
}

test("only a local quiz without a format is Know Your City", () => {
  assert.equal(isKnowYourCity(quiz()), true);
  assert.equal(isKnowYourCity(quiz({ payload: { local: true, format: "headline", questions: [q()] } })), false);
  assert.equal(isKnowYourCity(quiz({ payload: { questions: [q()] } })), false);
  assert.equal(isKnowYourCity(quiz({ type: "poll" })), false);
  assert.equal(isKnowYourCity(null), false);
});

test("fullQuiz keeps only what the server needs and drops bad questions and links", () => {
  const g = quiz({ payload: { local: true, secret: "x", questions: [q({ url: "javascript:alert(1)" }), q({ answer: 9 })] } });
  const p = fullQuiz(g);
  assert.equal(p.questions.length, 1);
  assert.equal(p.questions[0].url, "");
  assert.equal(p.questions[0].answer, 1);
  assert.equal("story_guid" in p.questions[0], false);
  assert.equal(JSON.stringify(p).includes("secret"), false);
  assert.equal(fullQuiz(quiz({ payload: { local: true, questions: [q({ answer: 9 })] } })), null);
});

test("publicQuiz sends the questions and options and nothing that gives an answer away (PP-105)", () => {
  const p = publicQuiz(quiz());
  assert.deepEqual(p.questions, [{ question: "Q?", options: ["a", "b", "c"] }]);
  const text = JSON.stringify(p);
  for (const leak of ["because", "Denver Post", "example.com", "answer"]) assert.equal(text.includes(leak), false, leak);
  assert.equal(publicQuiz(quiz({ payload: { local: true, questions: [q({ answer: 9 })] } })), null);
});

test("the page shows the newest published quiz; drafts are never shown", async () => {
  const db = fakeDb([
    quiz({ id: 1, status: "published", published_at: "2026-12-14T10:00:00Z" }),
    quiz({ id: 2, status: "published", published_at: "2026-12-15T10:00:00Z" }),
    quiz({ id: 3, status: "draft" }),
  ]);
  assert.equal((await latestKnowYourCity(db)).id, 2);
  assert.equal(await latestKnowYourCity(fakeDb([quiz()])), null);
});

