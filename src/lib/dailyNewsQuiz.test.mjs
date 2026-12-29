import { test } from "node:test";
import assert from "node:assert/strict";
import {
  draftDailyNewsQuiz, readQuiz, fullQuiz, publicQuiz, latestDailyNewsQuiz, isDailyNewsQuiz, quizReportLine, nationalStories,
  SPEND_PURPOSE, QUIZ_TITLE, FORMAT, MAX_STORIES,
} from "./dailyNewsQuiz.js";
import { isKnowYourCity } from "./knowYourCity.js";
import { costOf } from "./factSheets.js";

// 6 PM UTC on a December day is 11 AM Mountain time (MST).
const NOW = Date.parse("2026-12-08T18:00:00Z");
const SECRET = "STORY-TEXT-THAT-MUST-NEVER-BE-LOGGED";

let nextId = 100; // shared, so two fakes over the same tables never reuse an id

/** A small in-memory Supabase: just the query shapes this module and spentThisMonth use. */
function fakeDb(seed = {}, { fail = {}, now = NOW } = {}) {
  const t = { stories: [], games: [], ai_spend: [], ...Object.fromEntries(Object.entries(seed).map(([k, v]) => [k, v.map((r) => ({ ...r }))])) };
  const calls = [];
  const from = (table) => {
    const q = { op: "select", filters: [], orders: [], range: null, limit: null, single: false };
    const match = (r) => q.filters.every(([kind, c, v]) => (kind === "is" ? (r[c] ?? null) === v : kind === "eq" ? r[c] === v : kind === "gte" ? r[c] >= v : r[c] <= v));
    const run = () => {
      calls.push({ table, op: q.op });
      if (fail[`${table}:${q.op}`]) return { data: null, error: { message: "boom" } };
      const rows = t[table];
      if (q.op === "select") {
        let out = rows.filter(match);
        for (const [c, asc] of [...q.orders].reverse()) out = [...out].sort((a, b) => (a[c] < b[c] ? -1 : a[c] > b[c] ? 1 : 0) * (asc ? 1 : -1));
        if (q.range) out = out.slice(q.range[0], q.range[1] + 1);
        if (q.limit != null) out = out.slice(0, q.limit);
        if (q.single) return { data: out[0] ? structuredClone(out[0]) : null, error: null };
        return { data: out.map((r) => structuredClone(r)), error: null };
      }
      if (q.op === "insert") {
        if (fail[`${table}:insert-lost`]) return { data: [], error: null };
        const added = q.rows.map((r) => ({ id: nextId++, created_at: new Date(now).toISOString(), ...structuredClone(r) }));
        rows.push(...added);
        return { data: added.map((r) => ({ ...r })), error: null };
      }
      if (q.op === "update") {
        const hit = rows.filter(match);
        hit.forEach((r) => Object.assign(r, q.patch));
        return { data: hit.map((r) => ({ ...r })), error: null };
      }
    };
    const b = {
      select: () => b,
      eq: (c, v) => { q.filters.push(["eq", c, v]); return b; },
      gte: (c, v) => { q.filters.push(["gte", c, v]); return b; },
      lte: (c, v) => { q.filters.push(["lte", c, v]); return b; },
      is: (c, v) => { q.filters.push(["is", c, v]); return b; },
      order: (c, o = {}) => { q.orders.push([c, o.ascending !== false]); return b; },
      range: (lo, hi) => { q.range = [lo, hi]; return b; },
      limit: (n) => { q.limit = n; return b; },
      maybeSingle: () => { q.single = true; return b; },
      insert: (rows) => { q.op = "insert"; q.rows = rows; return b; },
      update: (patch) => { q.op = "update"; q.patch = patch; return b; },
      then: (ok, bad) => Promise.resolve().then(run).then(ok, bad),
    };
    return b;
  };
  return { from, t, calls };
}

let sid = 1;
const story = (guid, { category = "top", hoursAgo = 2, attention = 50, source = "Reuters" } = {}) => ({
  id: sid++, guid, category, source, attention,
  title: `Headline ${guid} ${SECRET}`, snippet: `Snippet ${guid} ${SECRET}`,
  url: `https://example.com/${guid}/`,
  published_at: new Date(NOW - hoursAgo * 36e5).toISOString(),
});
const seed = () => ["n1", "n2", "n3", "n4", "n5", "n6"].map((g, i) => story(g, { attention: 90 - i }));

const q = (guid, extra = {}) => ({ question: `About ${guid}?`, options: ["A", "B", "C", "D"], answer: 1, explanation: `Because ${guid}.`, story_guid: guid, ...extra });
const GOOD = { questions: ["n1", "n2", "n3", "n4", "n5", "n6"].map((g) => q(g)) };

function fakeAI(answer = GOOD, { usage = { input_tokens: 1200, output_tokens: 900 } } = {}) {
  const requests = [];
  return {
    requests,
    messages: { create: async (params) => { requests.push(params); return { usage, stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(answer) }] }; } },
  };
}

test("a run saves one draft Daily News Quiz from national stories, with links from the database", async () => {
  const db = fakeDb({ stories: [...seed(), story("l1", { category: "loc", attention: 100 }), story("s1", { category: "str", attention: 100 })] });
  const ai = fakeAI({ questions: [q("n1", { source: "Fake", url: "https://evil.example/" }), ...["n2", "n3", "n4", "n5"].map((g) => q(g))] });
  const r = await draftDailyNewsQuiz(db, { newsroomId: 1, client: ai, now: NOW });
  assert.equal(r.failed, null, r.errors.join("; "));
  const [g] = db.t.games;
  assert.equal(db.t.games.length, 1);
  assert.equal(g.type, "quiz");
  assert.equal(g.status, "draft");
  assert.equal(g.payload.format, FORMAT);
  assert.equal(g.payload.title, QUIZ_TITLE);
  assert.equal(g.payload.questions[0].url, "https://example.com/n1/", "the link is the story's own, never the AI's");
  assert.equal(g.payload.questions[0].source, "Reuters");
  assert.deepEqual(r.drafted, { id: g.id, questions: 5 });
  const sent = ai.requests[0].messages[0].content;
  assert.ok(!sent.includes("Guid: l1") && !sent.includes("Guid: s1"), "local and strange-but-true stories are not sent");
  assert.equal(db.t.ai_spend[0].purpose, SPEND_PURPOSE);
  assert.equal(db.t.ai_spend[0].outcome, "written");
  assert.equal(db.t.ai_spend[0].cost_usd, costOf({ input_tokens: 1200, output_tokens: 900 }));
  assert.match(quizReportLine(r), /^Daily news quiz drafted: game \d+, 5 questions;/);
  assert.ok(!JSON.stringify(r).includes(SECRET));
});

test("at most seven questions are kept, and fewer than five good ones saves nothing", async () => {
  const many = Array.from({ length: 9 }, (_, i) => story(`m${i}`, { attention: 80 - i }));
  const db = fakeDb({ stories: many });
  const r = await draftDailyNewsQuiz(db, { newsroomId: 1, client: fakeAI({ questions: many.map((s) => q(s.guid)) }), now: NOW });
  assert.equal(r.drafted.questions, 7);
  assert.equal(r.dropped, 2);

  const db2 = fakeDb({ stories: seed() });
  const r2 = await draftDailyNewsQuiz(db2, { newsroomId: 1, client: fakeAI({ questions: [q("n1"), q("n2"), q("n3"), q("n4"), q("nope"), q("n5", { answer: 9 })] }), now: NOW });
  assert.equal(db2.t.games.length, 0);
  assert.equal(r2.drafted, null);
  assert.match(r2.notDrafted, /only 4 good question/);
});

test("fewer than five national stories, or one already drafted today, never asks Claude", async () => {
  const ai = fakeAI();
  const few = fakeDb({ stories: seed().slice(0, 4) });
  const r = await draftDailyNewsQuiz(few, { newsroomId: 1, client: ai, now: NOW });
  assert.match(r.notDrafted, /only 4 national/);
  const done = fakeDb({ stories: seed(), games: [{ id: 5, newsroom_id: 1, type: "quiz", status: "draft", created_at: new Date(NOW - 36e5).toISOString(), payload: { format: FORMAT, questions: [] } }] });
  const r2 = await draftDailyNewsQuiz(done, { newsroomId: 1, client: ai, now: NOW });
  assert.equal(r2.already, 5);
  assert.equal(ai.requests.length, 0);
});

test("the monthly cap stops the call and releases the booking", async () => {
  const db = fakeDb({ stories: seed(), ai_spend: [{ id: 1, newsroom_id: 1, month: "2026-12", purpose: "fact_sheet", outcome: "written", cost_usd: 10.5, reserved_usd: 10.5 }] });
  const ai = fakeAI();
  const r = await draftDailyNewsQuiz(db, { newsroomId: 1, client: ai, now: NOW });
  assert.ok(r.capped);
  assert.equal(ai.requests.length, 0);
  assert.equal(db.t.games.length, 0);
});

test("no key or no database turns the step off", async () => {
  assert.match((await draftDailyNewsQuiz(fakeDb(), { newsroomId: 1, client: null, now: NOW })).off, /ANTHROPIC_API_KEY/);
  assert.match((await draftDailyNewsQuiz(null, { newsroomId: 1, client: fakeAI(), now: NOW })).off, /no database/);
});

test("nationalStories keeps ranking order and the story limit", async () => {
  const db = fakeDb({ stories: Array.from({ length: 20 }, (_, i) => story(`x${i}`, { attention: i })) });
  const got = await nationalStories(db, NOW);
  assert.equal(got.length, MAX_STORIES);
  assert.equal(got[0].guid, "x19");
});

test("the page shows only published Daily News Quizzes, and Know Your City does not claim them", async () => {
  const game = (id, status, extra = {}) => ({ id, type: "quiz", status, created_at: "2026-12-08T10:00:00Z", published_at: status === "published" ? `2026-12-08T1${id}:00:00Z` : null,
    payload: { format: FORMAT, title: QUIZ_TITLE, questions: [{ ...q("n1"), source: "Reuters", url: "https://example.com/n1/", secret: SECRET }] }, ...extra });
  const db = fakeDb({ games: [game(1, "published"), game(2, "draft"), game(3, "published"), { id: 4, type: "quiz", status: "published", published_at: "2026-12-09T10:00:00Z", payload: { local: true, questions: [q("n1")] } }] });
  const latest = await latestDailyNewsQuiz(db);
  assert.equal(latest.id, 3);
  assert.ok(!JSON.stringify(latest).includes(SECRET), "nothing but the question fields reaches the browser");
  assert.deepEqual(latest.questions, [{ question: "About n1?", options: ["A", "B", "C", "D"] }], "and no answer, explanation, source or link (PP-105)");
  assert.equal(fullQuiz(game(3, "published")).questions[0].answer, 1);
  assert.equal(isKnowYourCity(game(1, "published")), false);
  assert.equal(isDailyNewsQuiz({ id: 4, type: "quiz", payload: { local: true, questions: [q("n1")] } }), false);
  assert.equal(publicQuiz({ id: 9, type: "quiz", payload: { format: FORMAT, questions: [{ question: "x", options: ["a", "b"], answer: 5 }] } }), null);
  assert.equal(await latestDailyNewsQuiz(fakeDb({ games: [game(2, "draft")] })), null);
});

test("readQuiz drops duplicate options and unknown stories", () => {
  const stories = [story("a")];
  const { questions, dropped } = readQuiz({ questions: [q("a", { options: ["x", "X", "y"] }), q("zzz"), q("a")] }, stories);
  assert.equal(questions.length, 1);
  assert.equal(dropped, 2);
});

test("nationalStories never returns a hidden story (PP-56)", async () => {
  const db = fakeDb({ stories: [story("shown", { attention: 10 }), story("gone", { attention: 99 })].map((s) => (s.guid === "gone" ? { ...s, hidden_at: "2026-12-08T09:00:00Z" } : s)) });
  assert.deepEqual((await nationalStories(db, NOW)).map((s) => s.guid), ["shown"]);
});

test("two newsrooms: each gets its own draft, a second run the same day adds none, and each pays from its own budget (PP-137)", async () => {
  const db = fakeDb({ stories: seed() });
  const ai = fakeAI();
  const one = await draftDailyNewsQuiz(db, { newsroomId: 1, client: ai, now: NOW });
  const two = await draftDailyNewsQuiz(db, { newsroomId: 2, client: ai, now: NOW });
  assert.equal(one.failed, null, one.errors.join("; "));
  assert.equal(two.failed, null, two.errors.join("; "));
  assert.ok(one.drafted && two.drafted, "both newsrooms drafted");
  assert.notEqual(one.drafted.id, two.drafted.id);
  assert.deepEqual(db.t.games.map((g) => g.newsroom_id).sort(), [1, 2], "each draft names its own newsroom");
  const calls = ai.requests.length;
  const again = await draftDailyNewsQuiz(db, { newsroomId: 2, client: ai, now: NOW });
  assert.ok(again.already, "newsroom 2 already has today's");
  assert.equal(ai.requests.length, calls, "no new call");
  assert.equal(db.t.games.length, 2, "a second run adds none");
  assert.deepEqual([...new Set(db.t.ai_spend.map((r) => r.newsroom_id))].sort(), [1, 2], "each newsroom's call is booked to its own budget");
});

test("a run that names no newsroom fails and saves nothing (PP-137)", async () => {
  const db = fakeDb({ stories: seed() });
  const ai = fakeAI();
  const r = await draftDailyNewsQuiz(db, { client: ai, now: NOW });
  assert.ok(r.failed);
  assert.match(r.errors.join(" "), /no newsroom was named/);
  assert.equal(ai.requests.length, 0);
  assert.equal(db.t.games.length + db.t.ai_spend.length, 0);
});
