import { test } from "node:test";
import assert from "node:assert/strict";
import Anthropic from "@anthropic-ai/sdk";
import {
  localStories, draftLocalQuiz, readQuiz, quizReportLine, dayIn, buildQuizPrompt, quizWorstCaseCost,
  QUIZ_SCHEMA, SPEND_PURPOSE, MAX_STORIES, QUIZ_TITLE,
} from "./localQuiz.js";
import { MODEL, costOf } from "./factSheets.js";
import { MONTHLY_CAP_USD } from "./aiSpend.js";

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
const story = (guid, { category = "loc", hoursAgo = 2, attention = 50, source = "The Denver Post" } = {}) => ({
  id: sid++, guid, category, source, attention,
  title: `Headline ${guid} ${SECRET}`, snippet: `Snippet ${guid} ${SECRET}`,
  url: `https://www.denverpost.com/2026/12/08/${guid}/`,
  published_at: new Date(NOW - hoursAgo * 36e5).toISOString(),
});

const localSeed = () => [
  story("l1", { attention: 90 }), story("l2", { attention: 80 }), story("l3", { attention: 70 }), story("l4", { attention: 60 }),
];

const q = (guid, extra = {}) => ({ question: `About ${guid}?`, options: ["A", "B", "C", "D"], answer: 1, explanation: `Because ${guid}.`, story_guid: guid, ...extra });
const GOOD = { questions: [q("l1"), q("l2"), q("l3"), q("l4")] };

function fakeAI(answer = GOOD, { usage = { input_tokens: 1200, output_tokens: 900 }, stop = "end_turn", throws = null, refusal = null } = {}) {
  const requests = [];
  return {
    requests,
    messages: {
      create: async (params) => {
        requests.push(params);
        if (throws) throw throws;
        return { usage, stop_reason: refusal ? "refusal" : stop, content: refusal ? [] : [{ type: "thinking", thinking: "", signature: "s" }, { type: "text", text: typeof answer === "string" ? answer : JSON.stringify(answer) }] };
      },
    },
  };
}

test("a run with local stories saves one draft local quiz whose links come from the database", async () => {
  const db = fakeDb({ stories: [...localSeed(), story("t1", { category: "top", attention: 99 })] });
  const ai = fakeAI({ questions: [q("l1", { source: "Fake Outlet", url: "https://evil.example/" }), q("l2"), q("l3"), q("l4")] });
  const r = await draftLocalQuiz(db, { newsroomId: 1, client: ai, now: NOW });
  assert.equal(r.failed, null, r.errors.join("; "));
  assert.equal(db.t.games.length, 1);
  const [g] = db.t.games;
  assert.equal(g.type, "quiz");
  assert.equal(g.status, "draft");
  assert.equal(g.created_by, "ai");
  assert.equal(g.payload.local, true);
  assert.equal(g.payload.title, QUIZ_TITLE);
  assert.equal(g.payload.questions.length, 4);
  assert.equal(g.story_id, db.t.stories.find((s) => s.guid === "l1").id);
  for (const question of g.payload.questions) {
    const s = db.t.stories.find((x) => x.guid === question.story_guid);
    assert.equal(s.category, "loc");
    assert.equal(question.url, s.url, "the link is the story's own, never the AI's");
    assert.equal(question.source, s.source);
    assert.ok(question.explanation.length > 0 && !question.explanation.includes("\n"));
  }
  assert.deepEqual(r.drafted, { id: g.id, questions: 4 });

  // The request: headline and snippet only, the structured shape, no top story.
  const [req] = ai.requests;
  assert.equal(req.model, MODEL);
  assert.deepEqual(req.output_config.format.schema, QUIZ_SCHEMA);
  assert.equal(req.output_config.format.type, "json_schema");
  assert.ok(req.messages[0].content.includes("Guid: l1"));
  assert.ok(!req.messages[0].content.includes("Guid: t1"));

  // Spend: booked, then settled at the real cost.
  const [spend] = db.t.ai_spend;
  assert.equal(spend.purpose, SPEND_PURPOSE);
  assert.equal(spend.outcome, "written");
  assert.equal(spend.cost_usd, costOf({ input_tokens: 1200, output_tokens: 900 }));
  assert.equal(spend.month, "2026-12");
  assert.match(quizReportLine(r), /^Local quiz drafted: game \d+, 4 questions; \$0\.00 of \$10\.00 spent this month\.$/);
});

test("only loc stories from the last 48 hours are sent, highest score first, at most ten", async () => {
  const many = Array.from({ length: 14 }, (_, i) => story(`m${i}`, { attention: i }));
  const db = fakeDb({ stories: [...many, story("old", { hoursAgo: 49, attention: 100 }), story("future", { hoursAgo: -3, attention: 100 })] });
  const ai = fakeAI({ questions: [q("m13"), q("m12"), q("m11")] });
  const r = await draftLocalQuiz(db, { newsroomId: 1, client: ai, now: NOW });
  assert.equal(r.failed, null, r.errors.join("; "));
  assert.equal(r.stories, MAX_STORIES);
  const sent = [...ai.requests[0].messages[0].content.matchAll(/Guid: (\S+)/g)].map((m) => m[1]);
  assert.deepEqual(sent, ["m13", "m12", "m11", "m10", "m9", "m8", "m7", "m6", "m5", "m4"]);
});

test("a question naming a story that was not sent is dropped; fewer than three good ones saves nothing", async () => {
  const db = fakeDb({ stories: localSeed() });
  const ai = fakeAI({ questions: [q("l1"), q("l2"), q("not-sent"), q("l3", { answer: 7 })] });
  const r = await draftLocalQuiz(db, { newsroomId: 1, client: ai, now: NOW });
  assert.equal(r.failed, null);
  assert.equal(db.t.games.length, 0);
  assert.equal(r.drafted, null);
  assert.equal(r.dropped, 2);
  assert.equal(db.t.ai_spend[0].outcome, "invalid");
  assert.match(quizReportLine(r), /nothing saved, only 2 good question/);
});

test("readQuiz drops bad questions, keeps at most five, and takes links from the stories", () => {
  const stories = localSeed();
  const { questions, dropped } = readQuiz({
    questions: [
      q("l1"), q("l2", { options: ["A", "B"] }), q("l3", { explanation: "" }), q("l4", { answer: -1 }),
      q("l1", { options: ["A", "a", "B"] }), { story_guid: "l2" }, q("l2"), q("l3"), q("l4"), q("l1"), q("l2"),
    ],
  }, stories);
  assert.equal(questions.length, 5);
  assert.equal(dropped, 6);
  assert.deepEqual(questions.map((x) => x.url), ["l1", "l2", "l3", "l4", "l1"].map((g) => stories.find((s) => s.guid === g).url));
  assert.deepEqual(readQuiz(null, stories), { questions: [], dropped: 0 });
});

test("a refusal saves nothing and is settled invalid with its reason", async () => {
  const db = fakeDb({ stories: localSeed() });
  const r = await draftLocalQuiz(db, { newsroomId: 1, client: fakeAI(GOOD, { refusal: "no" }), now: NOW });
  assert.equal(r.failed, "read answer");
  assert.match(r.errors.join(" "), /refused/);
  assert.equal(db.t.games.length, 0);
  assert.equal(db.t.ai_spend[0].outcome, "invalid");
});

test("a second run the same Mountain-time day asks Claude nothing and saves nothing", async () => {
  const db = fakeDb({ stories: localSeed() });
  const ai = fakeAI();
  await draftLocalQuiz(db, { newsroomId: 1, client: ai, now: NOW });
  const spentBefore = db.t.ai_spend.length;
  const later = NOW + 10 * 36e5; // 9 PM Mountain, 4 AM UTC the next day: still the same Mountain day
  const again = await draftLocalQuiz(fakeDbFrom(db, later), { newsroomId: 1, client: ai, now: later });
  assert.equal(again.failed, null);
  assert.equal(again.already, db.t.games[0].id);
  assert.equal(ai.requests.length, 1);
  assert.equal(db.t.games.length, 1);
  assert.equal(db.t.ai_spend.length, spentBefore);
  assert.match(quizReportLine(again), /already drafted/);
});

test("the next Mountain-time day drafts again", async () => {
  const db = fakeDb({ stories: localSeed() });
  const ai = fakeAI();
  await draftLocalQuiz(db, { newsroomId: 1, client: ai, now: NOW });
  const tomorrow = NOW + 14 * 36e5; // 1 AM Mountain the next day
  const r = await draftLocalQuiz(fakeDbFrom(db, tomorrow), { newsroomId: 1, client: ai, now: tomorrow });
  assert.equal(r.failed, null, r.errors.join("; "));
  assert.ok(r.drafted);
  assert.equal(db.t.games.length, 2);
});

test("a fact-sheet quiz or a non-local quiz from today does not count as today's local quiz", async () => {
  const db = fakeDb({ stories: localSeed(), games: [{ id: 1, type: "quiz", status: "draft", payload: { questions: [] }, created_at: new Date(NOW - 36e5).toISOString() }] });
  const r = await draftLocalQuiz(db, { newsroomId: 1, client: fakeAI(), now: NOW });
  assert.ok(r.drafted);
});

test("a Guess the Neighborhood quiz from today does not count as today's Know Your City quiz", async () => {
  const neighborhood = { id: 1, type: "quiz", status: "draft", payload: { local: true, format: "neighborhood", questions: [] }, created_at: new Date(NOW - 36e5).toISOString() };
  const db = fakeDb({ stories: localSeed(), games: [neighborhood] });
  const r = await draftLocalQuiz(db, { newsroomId: 1, client: fakeAI(), now: NOW });
  assert.equal(r.already, null);
  assert.ok(r.drafted);
});

test("fewer than three local stories: Claude is not asked and nothing is booked", async () => {
  const db = fakeDb({ stories: [story("l1"), story("l2"), story("t1", { category: "top" })] });
  const ai = fakeAI();
  const r = await draftLocalQuiz(db, { newsroomId: 1, client: ai, now: NOW });
  assert.equal(r.failed, null);
  assert.equal(ai.requests.length, 0);
  assert.equal(db.t.ai_spend.length, 0);
  assert.match(quizReportLine(r), /only 2 local story/);
});

test("over the $10 cap (fact sheets included): no call is made, the booking is cancelled, and it says so", async () => {
  const db = fakeDb({ stories: localSeed(), ai_spend: [{ id: 1, newsroom_id: 1, month: "2026-12", purpose: "fact_sheet", reserved_usd: 9.99, cost_usd: 9.999, outcome: "written" }] });
  const ai = fakeAI();
  const r = await draftLocalQuiz(db, { newsroomId: 1, client: ai, now: NOW });
  assert.equal(ai.requests.length, 0);
  assert.equal(db.t.games.length, 0);
  assert.ok(r.capped);
  assert.equal(db.t.ai_spend[1].outcome, "over_cap");
  assert.equal(db.t.ai_spend[1].cost_usd, 0);
  assert.match(quizReportLine(r), /STOPPED, the monthly cap is reached \(\$10\.00 of \$10\.00/);
});

test("the booking is written before Claude is asked, at the worst case", async () => {
  const db = fakeDb({ stories: localSeed() });
  let bookedFirst = null;
  const ai = fakeAI();
  const create = ai.messages.create;
  ai.messages.create = (p, o) => { bookedFirst = db.t.ai_spend.length === 1 && db.t.ai_spend[0].outcome === "booked"; return create(p, o); };
  await draftLocalQuiz(db, { newsroomId: 1, client: ai, now: NOW });
  assert.equal(bookedFirst, true);
  assert.ok(quizWorstCaseCost(localSeed()) > costOf({ input_tokens: 1200, output_tokens: 900 }));
  assert.ok(quizWorstCaseCost(localSeed()) < MONTHLY_CAP_USD);
});

test("a refused call is not charged and fails the run; a dropped call keeps its worst case", async () => {
  const refused = fakeDb({ stories: localSeed() });
  const err = new Anthropic.APIError(529, { message: "overloaded" }, "overloaded", new Headers());
  const r = await draftLocalQuiz(refused, { newsroomId: 1, client: fakeAI(GOOD, { throws: err }), now: NOW });
  assert.equal(r.failed, "ask Claude");
  assert.equal(refused.t.ai_spend[0].outcome, "api_error");
  assert.equal(refused.t.ai_spend[0].cost_usd, 0);

  const dropped = fakeDb({ stories: localSeed() });
  const d = await draftLocalQuiz(dropped, { newsroomId: 1, client: fakeAI(GOOD, { throws: new Error("socket hang up") }), now: NOW });
  assert.equal(d.failed, "ask Claude");
  assert.equal(dropped.t.ai_spend[0].outcome, "no_answer");
  assert.equal(dropped.t.ai_spend[0].cost_usd, undefined);
  assert.match(quizReportLine(d), /A step FAILED \(ask Claude\)/);
});

test("an answer that is not JSON, or was cut off, saves nothing and fails", async () => {
  for (const [answer, stop] of [["not json", "stop"], [GOOD, "length"]]) {
    const db = fakeDb({ stories: localSeed() });
    const r = await draftLocalQuiz(db, { newsroomId: 1, client: fakeAI(answer, { stop }), now: NOW });
    assert.equal(r.failed, "read answer");
    assert.equal(db.t.games.length, 0);
    assert.equal(db.t.ai_spend[0].outcome, "invalid");
  }
});

test("a save that does not stick fails the run, never a success line", async () => {
  for (const fail of [{ "games:insert": true }, { "games:insert-lost": true }]) {
    const db = fakeDb({ stories: localSeed() }, { fail });
    const r = await draftLocalQuiz(db, { newsroomId: 1, client: fakeAI(), now: NOW });
    assert.equal(r.failed, "save quiz");
    assert.equal(r.drafted, null);
    assert.equal(db.t.ai_spend[0].outcome, "write_failed");
    assert.doesNotMatch(quizReportLine(r), /drafted:/);
  }
});

test("a failed read or booking stops the run before Claude, saying so", async () => {
  for (const [fail, step] of [[{ "games:select": true }, "read today's quiz"], [{ "stories:select": true }, "read stories"], [{ "ai_spend:insert": true }, "book spend"]]) {
    const ai = fakeAI();
    const r = await draftLocalQuiz(fakeDb({ stories: localSeed() }, { fail }), { newsroomId: 1, client: ai, now: NOW });
    assert.equal(r.failed, step);
    assert.equal(ai.requests.length, 0);
  }
});

test("no key or no database: the step is off and calls nothing", async () => {
  assert.equal((await draftLocalQuiz(null, { newsroomId: 1, client: fakeAI() })).off, "no database (dry run)");
  const r = await draftLocalQuiz(fakeDb(), { newsroomId: 1, client: null });
  assert.equal(r.off, "no ANTHROPIC_API_KEY is set");
  assert.equal(quizReportLine(r), "Local quiz: not run (no ANTHROPIC_API_KEY is set).");
});

test("nothing returned or reported carries story text or the AI's questions", async () => {
  const db = fakeDb({ stories: localSeed() });
  const r = await draftLocalQuiz(db, { newsroomId: 1, client: fakeAI(), now: NOW });
  const out = JSON.stringify(r) + quizReportLine(r);
  assert.ok(!out.includes(SECRET));
  assert.ok(!out.includes("About l1"));
  assert.ok(buildQuizPrompt(localSeed()).includes(SECRET), "the prompt itself does carry the text");
});

test("dayIn counts days in Mountain time", () => {
  assert.equal(dayIn("2026-12-09T06:59:00Z"), "2026-12-08");
  assert.equal(dayIn("2026-12-09T07:00:00Z"), "2026-12-09");
  assert.equal(dayIn("2026-07-09T05:59:00Z"), "2026-07-08"); // MDT
});

/** The same tables, read at another moment (new rows are stamped with that time). */
function fakeDbFrom(db, now) {
  const next = fakeDb({}, { now });
  Object.keys(db.t).forEach((k) => { next.t[k] = db.t[k]; });
  return next;
}

test("localStories never returns a hidden story (PP-56)", async () => {
  const db = fakeDb({ stories: [story("shown", { attention: 10 }), story("gone", { attention: 99 })].map((s) => (s.guid === "gone" ? { ...s, hidden_at: "2026-12-08T09:00:00Z" } : s)) });
  assert.deepEqual((await localStories(db, NOW)).map((s) => s.guid), ["shown"]);
});

test("two newsrooms: each gets its own draft, a second run the same day adds none, and each pays from its own budget (PP-137)", async () => {
  const db = fakeDb({ stories: localSeed() });
  const ai = fakeAI();
  const one = await draftLocalQuiz(db, { newsroomId: 1, client: ai, now: NOW });
  const two = await draftLocalQuiz(db, { newsroomId: 2, client: ai, now: NOW });
  assert.equal(one.failed, null, one.errors.join("; "));
  assert.equal(two.failed, null, two.errors.join("; "));
  assert.ok(one.drafted && two.drafted, "both newsrooms drafted");
  assert.notEqual(one.drafted.id, two.drafted.id);
  assert.deepEqual(db.t.games.map((g) => g.newsroom_id).sort(), [1, 2], "each draft names its own newsroom");
  const calls = ai.requests.length;
  const again = await draftLocalQuiz(db, { newsroomId: 2, client: ai, now: NOW });
  assert.ok(again.already, "newsroom 2 already has today's");
  assert.equal(ai.requests.length, calls, "no new call");
  assert.equal(db.t.games.length, 2, "a second run adds none");
  assert.deepEqual([...new Set(db.t.ai_spend.map((r) => r.newsroom_id))].sort(), [1, 2], "each newsroom's call is booked to its own budget");
});

test("a run that names no newsroom fails and saves nothing (PP-137)", async () => {
  const db = fakeDb({ stories: localSeed() });
  const ai = fakeAI();
  const r = await draftLocalQuiz(db, { client: ai, now: NOW });
  assert.ok(r.failed);
  assert.match(r.errors.join(" "), /no newsroom was named/);
  assert.equal(ai.requests.length, 0);
  assert.equal(db.t.games.length + db.t.ai_spend.length, 0);
});

test("one newsroom at its cap does not stop another's draft (PP-137)", async () => {
  const db = fakeDb({ stories: localSeed(), ai_spend: [{ id: 1, newsroom_id: 1, month: "2026-12", purpose: "fact_sheet", outcome: "written", cost_usd: 10.5, reserved_usd: 10.5 }] });
  const ai = fakeAI();
  const capped = await draftLocalQuiz(db, { newsroomId: 1, client: ai, now: NOW });
  assert.ok(capped.capped);
  assert.equal(ai.requests.length, 0);
  const other = await draftLocalQuiz(db, { newsroomId: 2, client: ai, now: NOW });
  assert.equal(other.failed, null, other.errors.join("; "));
  assert.ok(other.drafted);
  assert.equal(db.t.games.find((g) => g.id === other.drafted.id).newsroom_id, 2);
});
