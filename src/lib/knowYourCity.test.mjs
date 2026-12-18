import { test } from "node:test";
import assert from "node:assert/strict";
import { isKnowYourCity, publicQuiz, approveKnowYourCity, latestKnowYourCity, draftKnowYourCity } from "./knowYourCity.js";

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

test("publicQuiz keeps only what the page needs and drops bad questions and links", () => {
  const g = quiz({ payload: { local: true, secret: "x", questions: [q({ url: "javascript:alert(1)" }), q({ answer: 9 })] } });
  const p = publicQuiz(g);
  assert.equal(p.questions.length, 1);
  assert.equal(p.questions[0].url, "");
  assert.equal("story_guid" in p.questions[0], false);
  assert.equal(JSON.stringify(p).includes("secret"), false);
  assert.equal(publicQuiz(quiz({ payload: { local: true, questions: [q({ answer: 9 })] } })), null);
});

test("approving a draft publishes it and reads it back", async () => {
  const db = fakeDb([quiz()]);
  const r = await approveKnowYourCity(db, "1", "user-7", Date.parse("2026-12-16T18:00:00Z"));
  assert.deepEqual(r, { ok: true });
  assert.equal(db.rows[0].status, "published");
  assert.equal(db.rows[0].published_at, "2026-12-16T18:00:00.000Z");
  assert.equal(db.rows[0].approved_by, "user-7");
});

test("approving refuses anything that is not a Know Your City draft", async () => {
  const db = fakeDb([quiz({ id: 2, status: "published" }), quiz({ id: 3, payload: { local: true, format: "headline", questions: [q()] } })]);
  for (const id of ["2", "3", "99", "abc", "-1", ""]) {
    const r = await approveKnowYourCity(db, id, "user-7");
    assert.equal(r.ok, false, `id ${id}`);
  }
  assert.equal(db.rows[0].status, "published");
  assert.equal(db.rows[1].status, "draft");
});

test("a failed or lost write says so", async () => {
  assert.equal((await approveKnowYourCity(fakeDb([quiz()], { failUpdate: true }), 1, "user-7")).ok, false);
  const lost = await approveKnowYourCity(fakeDb([quiz()], { loseUpdate: true }), 1, "user-7");
  assert.equal(lost.ok, false);
  assert.match(lost.error, /was not published/);
});

test("the page shows the newest published quiz; drafts are never shown", async () => {
  const db = fakeDb([
    quiz({ id: 1, status: "published", published_at: "2026-12-14T10:00:00Z" }),
    quiz({ id: 2, status: "published", published_at: "2026-12-15T10:00:00Z" }),
    quiz({ id: 3, status: "draft" }),
  ]);
  assert.equal((await latestKnowYourCity(db)).id, 2);
  assert.deepEqual((await draftKnowYourCity(db)).map((g) => g.id), [3]);
  assert.equal(await latestKnowYourCity(fakeDb([quiz()])), null);
});

test("approving without an approver is refused and changes nothing", async () => {
  const db = fakeDb([quiz()]);
  for (const who of [undefined, null, ""]) assert.equal((await approveKnowYourCity(db, 1, who)).ok, false);
  assert.equal(db.rows[0].status, "draft");
  assert.equal(db.rows[0].approved_by, undefined);
});
