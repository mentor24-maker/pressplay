import { test } from "node:test";
import assert from "node:assert/strict";
import { readGameCounts } from "./dashboardCounts.js";

const NOW = Date.parse("2026-12-29T20:00:00Z"); // 1 PM Mountain, 29 December
const predict = (extra = {}) => ({ id: 1, type: "predict", status: "published", newsroom_id: 1, published_at: "2026-12-29T18:00:00Z",
  payload: { question: "Will it snow?", options: ["Yes", "No"], answer_date: "2026-12-28" }, ...extra });
const quiz = (extra = {}) => ({ id: 1, type: "quiz", status: "draft", newsroom_id: 1, published_at: null, payload: {}, ...extra });

/** A tiny `games` table with the select/eq/gte/head-count shapes the dashboard uses. */
function fakeDb(rows, { failFor = null } = {}) {
  return {
    from() {
      const q = { eq: [], gte: [], head: false };
      const b = {
        select(_cols, opts) { q.head = !!opts?.head; return b; },
        eq(c, v) { q.eq.push([c, v]); return b; },
        gte(c, v) { q.gte.push([c, v]); return b; },
        then(res, rej) { return Promise.resolve(run()).then(res, rej); },
      };
      const run = () => {
        if (failFor && q.eq.some(([c, v]) => c === failFor.col && v === failFor.val)) return { data: null, count: null, error: { message: "down" } };
        const hit = rows.filter((r) => q.eq.every(([c, v]) => r[c] === v) && q.gte.every(([c, v]) => r[c] != null && r[c] >= v));
        return q.head ? { count: hit.length, error: null } : { data: hit, error: null };
      };
      return b;
    },
  };
}

const rows = () => [
  quiz({ id: 1 }), quiz({ id: 2 }), quiz({ id: 3, newsroom_id: 2 }), quiz({ id: 4, newsroom_id: 2 }), quiz({ id: 5, newsroom_id: 2 }),
  predict({ id: 10 }), predict({ id: 11, newsroom_id: 2 }), predict({ id: 12, newsroom_id: 2 }),
  quiz({ id: 20, status: "published", published_at: "2026-12-29T17:00:00Z" }),
  quiz({ id: 21, status: "published", published_at: "2026-12-29T17:00:00Z", newsroom_id: 2 }),
  quiz({ id: 22, status: "published", published_at: "2026-12-29T17:00:00Z", newsroom_id: 2 }),
  quiz({ id: 23, status: "published", published_at: "2026-12-29T17:00:00Z", newsroom_id: 2 }),
  quiz({ id: 24, status: "published", published_at: "2026-12-20T17:00:00Z", newsroom_id: 2 }), // not today
];

test("each newsroom's three counts include only its own games", async () => {
  const db = fakeDb(rows());
  const one = await readGameCounts(db, 1, { now: NOW });
  assert.deepEqual([one.drafts.count, one.due.count, one.today.count], [2, 1, 2]); // today: quiz 20 and predict 10
  const two = await readGameCounts(db, 2, { now: NOW });
  assert.deepEqual([two.drafts.count, two.due.count, two.today.count], [3, 2, 5]); // today: 21, 22, 23, 11, 12
});

test("a newsroom with no games counts zero, never another's", async () => {
  const c = await readGameCounts(fakeDb(rows()), 3, { now: NOW });
  assert.deepEqual([c.drafts.count, c.due.count, c.today.count], [0, 0, 0]);
});

test("leaving the newsroom out is an error, not newsroom 1", async () => {
  const db = fakeDb(rows());
  for (const bad of [undefined, null, 0, "1", NaN]) await assert.rejects(() => readGameCounts(db, bad, { now: NOW }), /no newsroom/);
});

test("one count that cannot be read does not blank the others", async () => {
  const db = fakeDb(rows(), { failFor: { col: "status", val: "draft" } });
  const c = await readGameCounts(db, 1, { now: NOW });
  assert.match(c.drafts.error, /down/);
  assert.equal(c.due.count, 1);
  assert.equal(c.today.count, 2);
});
