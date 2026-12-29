import { test } from "node:test";
import assert from "node:assert/strict";
import Anthropic from "@anthropic-ai/sdk";
import {
  draftPredictions as draftPredictionsReal, storiesToAsk as storiesToAskReal, checkDraft, report, dateIn, dayStartIn, isRealDate, buildPrompt, worstCaseCost,
  SCHEMA, PURPOSE, MAX_BODY_CHARS,
} from "./localPredict.js";

// Existing tests assume every outlet may be sent to Claude; the sendToAI filter (PP-79) is tested on its own below.
const everyOutlet = { has: () => true };
const draftPredictions = (db, opts = {}) => draftPredictionsReal(db, { aiOk: everyOutlet, ...opts });
const storiesToAsk = (db, now, opts = {}) => storiesToAskReal(db, now, { aiOk: everyOutlet, ...opts });
import { MODEL, costOf } from "./factSheets.js";
import { MONTHLY_CAP_USD } from "./aiSpend.js";

// 11 AM Mountain (MST, UTC-7) on 2026-12-08.
const NOW = Date.parse("2026-12-08T18:00:00Z");
const BODY_SECRET = "FULL-COPY-TEXT-THAT-MUST-NEVER-BE-LOGGED";

/** A small in-memory Supabase: just the query shapes this module uses. */
function fakeDb(seed = {}, { fail = {} } = {}) {
  const tables = ["stories", "story_bodies", "games", "ai_spend"];
  const t = Object.fromEntries(tables.map((k) => [k, (seed[k] || []).map((r) => ({ ...r }))]));
  let nextId = 1000;
  const calls = [];
  const from = (table) => {
    const q = { op: "select", filters: [], rows: null, patch: null };
    const match = (r) => q.filters.every(([kind, c, v]) => (
      kind === "is" ? (r[c] ?? null) === v : kind === "eq" ? r[c] === v : kind === "in" ? v.includes(r[c]) : kind === "gte" ? r[c] >= v : r[c] <= v));
    const run = () => {
      calls.push({ table, op: q.op });
      if (fail[`${table}:${q.op}`]) return { data: null, error: { message: "boom" } };
      const rows = t[table];
      if (q.op === "select") return { data: rows.filter(match).map((r) => ({ ...r })), error: null };
      if (q.op === "insert") {
        const added = q.rows.map((r) => ({ id: nextId++, ...r }));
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
      in: (c, v) => { q.filters.push(["in", c, v]); return b; },
      gte: (c, v) => { q.filters.push(["gte", c, v]); return b; },
      lte: (c, v) => { q.filters.push(["lte", c, v]); return b; },
      is: (c, v) => { q.filters.push(["is", c, v]); return b; },
      order: () => b,
      range: () => b,
      insert: (rows) => { q.op = "insert"; q.rows = rows; return b; },
      update: (patch) => { q.op = "update"; q.patch = patch; return b; },
      then: (ok, bad) => Promise.resolve().then(run).then(ok, bad),
    };
    return b;
  };
  return { from, t, calls };
}

let ids = 1;
const story = (guid, { category = "loc", hoursAgo = 2, source = "Denverite", title = `Headline ${guid}` } = {}) => ({
  id: ids++, guid, title, url: `https://news.example/${guid}`, source, category, snippet: `snippet ${guid}`,
  published_at: new Date(NOW - hoursAgo * 36e5).toISOString(),
});

function seed() {
  const stories = [
    story("vote", { title: "Council to vote on rent cap Monday" }),
    story("parade", { title: "Holiday parade draws crowds", hoursAgo: 1 }),
    story("yesterday", { hoursAgo: 20 }), // 10 PM Mountain on Dec 7: not today
    story("sports", { category: "spt", hoursAgo: 1 }),
    story("future", { hoursAgo: -3 }), // dated ahead of now
  ];
  return {
    stories,
    story_bodies: stories.map((s) => ({ story_guid: s.guid, source: s.source, body: `${BODY_SECRET} ${s.title}` })),
    games: [],
    ai_spend: [],
  };
}

const DRAFT = { decision: true, question: "Will the council pass the rent cap on Dec 14?", options: ["Passes", "Fails", "Postponed"], answer_date: "2026-12-14" };
const NONE = { decision: false, question: "", options: [], answer_date: "" };

/** A stand-in Claude: answers per story (by headline in the prompt), counting requests. */
function fakeAI(answerFor = (p) => (p.includes("rent cap") ? DRAFT : NONE), { usage = { input_tokens: 800, output_tokens: 120 }, stop = "end_turn", throws = null, refusal = null } = {}) {
  const requests = [];
  return {
    requests,
    messages: {
      create: async (params) => {
        requests.push(params);
        if (throws) throw throws;
        const a = answerFor(params.messages[0].content);
        return { usage, stop_reason: refusal ? "refusal" : stop, content: refusal ? [] : [{ type: "thinking", thinking: "", signature: "s" }, { type: "text", text: typeof a === "string" ? a : JSON.stringify(a) }] };
      },
    },
  };
}

// ── picking the stories ──────────────────────────────────────────────────

test("picking: only today's Local stories (Mountain day), none from yesterday, other categories or the future", async () => {
  const { stories } = await storiesToAsk(fakeDb(seed()), NOW, { newsroomId: 1 });
  assert.deepEqual(stories.map((s) => s.guid).sort(), ["parade", "vote"]);
  assert.ok(stories.every((s) => s.body.includes(BODY_SECRET)), "full copy is attached when stored");
});

test("picking: stored text from an outlet not marked sendToAI never reaches Claude (PP-79)", async () => {
  const db = seed();
  const none = await storiesToAskReal(fakeDb(db), NOW, { newsroomId: 1, aiOk: new Set() });
  assert.ok(none.stories.length > 0);
  assert.ok(none.stories.every((s) => s.body === ""), "no stored text is attached");
  const only = await storiesToAskReal(fakeDb(db), NOW, { newsroomId: 1, aiOk: new Set([db.stories[0].source]) });
  assert.ok(only.stories.every((s) => s.body.includes(BODY_SECRET)));
});

test("picking: today starts at midnight Mountain, in winter and in summer", () => {
  assert.equal(new Date(dayStartIn(NOW)).toISOString(), "2026-12-08T07:00:00.000Z");
  assert.equal(new Date(dayStartIn(Date.parse("2026-07-04T05:30:00Z"))).toISOString(), "2026-07-03T06:00:00.000Z");
  assert.equal(dateIn(Date.parse("2026-12-09T06:59:00Z")), "2026-12-08");
  assert.equal(dateIn(Date.parse("2026-12-09T07:00:00Z")), "2026-12-09");
});

test("picking: a story with no full copy is sent with its snippet", async () => {
  const s = seed();
  s.story_bodies = [];
  const ai = fakeAI();
  await draftPredictions(fakeDb(s), { newsroomId: 1, client: ai, now: NOW, dryRun: true });
  assert.ok(ai.requests.some((r) => r.messages[0].content.includes("snippet vote")));
});

// ── the draft check ──────────────────────────────────────────────────────

test("check: a good draft passes, trimmed", () => {
  const r = checkDraft({ ...DRAFT, question: `  ${DRAFT.question} `, options: [" Passes", "Fails "] }, "2026-12-08");
  assert.equal(r.ok, true);
  assert.deepEqual(r.draft.options, ["Passes", "Fails"]);
  assert.equal(r.draft.question, DRAFT.question);
});

test("check: refuses no question, 1 or 5 options, repeated or empty options, and a bad or past answer date", () => {
  const today = "2026-12-08";
  const no = (patch, why) => assert.equal(checkDraft({ ...DRAFT, ...patch }, today).ok, false, why);
  no({ question: "  " }, "empty question");
  no({ question: 42 }, "question not text");
  no({ options: ["Passes"] }, "one option");
  no({ options: ["A", "B", "C", "D", "E"] }, "five options");
  no({ options: ["Passes", "passes "] }, "same option twice");
  no({ options: ["Passes", ""] }, "empty option");
  no({ options: "Passes, Fails" }, "options not a list");
  no({ answer_date: "2026-02-30" }, "not a real date");
  no({ answer_date: "Dec 14" }, "not YYYY-MM-DD");
  no({ answer_date: today }, "today is not the future");
  no({ answer_date: "2026-12-01" }, "past date");
  assert.equal(checkDraft(null, today).ok, false);
  assert.equal(checkDraft({ ...DRAFT, options: ["A", "B", "C", "D"] }, today).ok, true, "four options are fine");
});

test("check: real dates", () => {
  assert.equal(isRealDate("2028-02-29"), true);
  assert.equal(isRealDate("2027-02-29"), false);
  assert.equal(isRealDate("2026-13-01"), false);
});

// ── the run ──────────────────────────────────────────────────────────────

test("a real run saves one predict draft per story with an upcoming decision, with link and source", async () => {
  const db = fakeDb(seed());
  const ai = fakeAI();
  const r = await draftPredictions(db, { newsroomId: 1, client: ai, now: NOW });
  assert.equal(r.failed, null, r.errors.join("; "));
  assert.equal(r.saved, 1);
  assert.equal(r.noDecision, 1);
  assert.equal(db.t.games.length, 1);
  const [g] = db.t.games;
  const vote = db.t.stories.find((s) => s.guid === "vote");
  assert.equal(g.type, "predict");
  assert.equal(g.status, "draft");
  assert.equal(g.story_id, vote.id);
  assert.deepEqual(g.payload, { question: DRAFT.question, options: DRAFT.options, answer_date: "2026-12-14", url: vote.url, source: "Denverite", story_guid: "vote", model: MODEL });

  // The request: the fact sheets' model, the JSON schema.
  assert.equal(ai.requests[0].model, MODEL);
  assert.deepEqual(ai.requests[0].output_config.format.schema, SCHEMA);
  assert.equal(ai.requests[0].output_config.format.type, "json_schema");

  // Spend: every call booked under the shared cap, settled at its real cost.
  assert.equal(db.t.ai_spend.length, 2);
  assert.ok(db.t.ai_spend.every((x) => x.purpose === PURPOSE && x.month === "2026-12" && x.cost_usd === costOf({ input_tokens: 800, output_tokens: 120 })));
  assert.deepEqual(db.t.ai_spend.map((x) => x.outcome).sort(), ["drafted", "no_decision"]);
});

test("a story with no clear upcoming decision produces no row", async () => {
  const db = fakeDb(seed());
  const r = await draftPredictions(db, { newsroomId: 1, client: fakeAI(() => NONE), now: NOW });
  assert.equal(r.noDecision, 2);
  assert.equal(r.saved, 0);
  assert.equal(db.t.games.length, 0);
});

test("a draft that fails the check is skipped and counted, not saved", async () => {
  const db = fakeDb(seed());
  const r = await draftPredictions(db, { newsroomId: 1, client: fakeAI((p) => (p.includes("rent cap") ? { ...DRAFT, options: ["Yes"] } : NONE)), now: NOW });
  assert.equal(r.invalid, 1);
  assert.equal(r.failed, null);
  assert.equal(db.t.games.length, 0);
  assert.ok(db.t.ai_spend.some((x) => x.outcome === "invalid"));
});

test("an unreadable or cut-off reply is invalid, not a decision", async () => {
  const r1 = await draftPredictions(fakeDb(seed()), { newsroomId: 1, client: fakeAI(() => "not json"), now: NOW });
  assert.equal(r1.invalid, 2);
  const r2 = await draftPredictions(fakeDb(seed()), { newsroomId: 1, client: fakeAI(undefined, { stop: "max_tokens" }), now: NOW });
  assert.equal(r2.invalid, 2);
});

test("a dry run lists the drafts and saves nothing to games", async () => {
  const db = fakeDb(seed());
  const r = await draftPredictions(db, { newsroomId: 1, client: fakeAI(), now: NOW, dryRun: true });
  assert.equal(db.t.games.length, 0);
  assert.equal(r.drafts.length, 1);
  assert.equal(r.saved, 0);
  const out = report(r).join("\n");
  assert.match(out, /Q: Will the council pass the rent cap/);
  assert.match(out, /1\. Passes/);
  assert.match(out, /Answer known: 2026-12-14 {3}Source: Denverite/);
  assert.match(out, /1 drafted, 1 skipped as no decision, 0 skipped as invalid, 0 skipped as already drafted/);
  assert.match(out, /nothing saved \(dry run\)\.$/);
});

// ── the repeat rule ──────────────────────────────────────────────────────

test("running twice adds no second draft, and makes no second call for the drafted story or the no-decision one", async () => {
  const db = fakeDb(seed());
  const ai = fakeAI();
  const first = await draftPredictions(db, { newsroomId: 1, client: ai, now: NOW });
  assert.equal(first.saved, 1);
  const callsBefore = ai.requests.length;
  const again = await draftPredictions(db, { newsroomId: 1, client: ai, now: NOW });
  assert.equal(ai.requests.length, callsBefore, "no Claude call on the second run");
  assert.equal(again.saved, 0);
  assert.equal(again.alreadyDrafted, 1);
  assert.equal(again.alreadyNoDecision, 1);
  assert.equal(db.t.games.length, 1);
  assert.match(report(again).at(-1), /1 skipped as already drafted.*0 draft\(s\) saved\.$/);
});

test("a dry run's drafts are asked again on the real run, which saves them", async () => {
  const db = fakeDb(seed());
  const ai = fakeAI();
  await draftPredictions(db, { newsroomId: 1, client: ai, now: NOW, dryRun: true });
  const real = await draftPredictions(db, { newsroomId: 1, client: ai, now: NOW });
  assert.equal(real.saved, 1);
  assert.equal(real.alreadyNoDecision, 1, "the no-decision answer is not paid for again");
});

// ── the cap ──────────────────────────────────────────────────────────────

test("the cap: with $10 already spent this month, no call is made and the run says it stopped", async () => {
  const s = seed();
  s.ai_spend = [{ id: 1, newsroom_id: 1, month: "2026-12", purpose: "fact_sheet", reserved_usd: 10, cost_usd: 10, outcome: "written" }];
  const db = fakeDb(s);
  const ai = fakeAI();
  const r = await draftPredictions(db, { newsroomId: 1, client: ai, now: NOW });
  assert.equal(ai.requests.length, 0);
  assert.ok(r.capped);
  assert.equal(db.t.games.length, 0);
  assert.equal(db.t.ai_spend.at(-1).outcome, "over_cap");
  assert.match(report(r).at(-1), /STOPPED: the monthly cap is reached \(\$10\.00 of \$10\.00 in 2026-12\)/);
});

test("the cap is shared with fact sheets and checked before every call", async () => {
  const s = seed();
  const first = { ...s.stories[0], today: dateIn(NOW), body: "" };
  // Just enough room for one call's worst case.
  s.ai_spend = [{ id: 1, newsroom_id: 1, month: "2026-12", purpose: "fact_sheet", reserved_usd: 0, cost_usd: MONTHLY_CAP_USD - worstCaseCost(first) * 1.5, outcome: "written" }];
  s.story_bodies = [];
  const ai = fakeAI(() => DRAFT, { usage: { input_tokens: 400000, output_tokens: 2000 } }); // first call costs a lot
  const r = await draftPredictions(fakeDb(s), { newsroomId: 1, client: ai, now: NOW });
  assert.equal(ai.requests.length, 1);
  assert.ok(r.capped);
});

// ── failures and privacy ─────────────────────────────────────────────────

test("a failed database step says so", async () => {
  const r = await draftPredictions(fakeDb(seed(), { fail: { "stories:select": true } }), { newsroomId: 1, client: fakeAI(), now: NOW });
  assert.equal(r.failed, "read stories");
  assert.match(report(r).at(-1), /A step FAILED \(read stories\)/);
  const w = await draftPredictions(fakeDb(seed(), { fail: { "games:insert": true } }), { newsroomId: 1, client: fakeAI(), now: NOW });
  assert.equal(w.failed, "save draft");
  assert.equal(w.saved, 0);
});

test("an API error is not charged; a lost connection keeps its worst-case booking", async () => {
  const db = fakeDb(seed());
  const err = new Anthropic.APIError(500, { message: "server" }, "server", new Headers());
  const r = await draftPredictions(db, { newsroomId: 1, client: fakeAI(undefined, { throws: err }), now: NOW });
  assert.equal(r.failed, "ask Claude");
  assert.ok(db.t.ai_spend.every((x) => x.outcome === "api_error" && x.cost_usd === 0));
  const db2 = fakeDb(seed());
  await draftPredictions(db2, { newsroomId: 1, client: fakeAI(undefined, { throws: new Error("socket") }), now: NOW });
  assert.ok(db2.t.ai_spend.every((x) => x.outcome === "no_answer" && x.cost_usd === undefined && x.reserved_usd > 0));
});

test("without an API key or a database, the step does not run and says why", async () => {
  assert.match((await draftPredictions(null, { newsroomId: 1, client: fakeAI() })).off, /no database/);
  assert.match((await draftPredictions(fakeDb(seed()), { newsroomId: 1, client: null })).off, /ANTHROPIC_API_KEY/);
});

test("article text never appears in the result, the report or the errors", async () => {
  const r = await draftPredictions(fakeDb(seed()), { newsroomId: 1, client: fakeAI(), now: NOW, dryRun: true });
  const all = JSON.stringify(r) + report(r).join("\n");
  assert.ok(!all.includes(BODY_SECRET));
});

test("the prompt sends at most MAX_BODY_CHARS of article text", () => {
  const p = buildPrompt({ source: "X", title: "T", published_at: "2026-12-08", today: "2026-12-08", body: "a".repeat(MAX_BODY_CHARS + 500) });
  assert.ok(p.length < MAX_BODY_CHARS + 300);
});

test("storiesToAsk skips a hidden story (PP-56)", async () => {
  const s = seed();
  s.stories = s.stories.map((r) => (r.guid === "parade" ? { ...r, hidden_at: "2026-12-08T09:00:00Z" } : r));
  const { stories } = await storiesToAsk(fakeDb(s), NOW, { newsroomId: 1 });
  assert.ok(stories.length > 0 && stories.every((r) => r.guid !== "parade"));
});

// ── the run's time budget (PP-67) ────────────────────────────────────────

test("budget: stops starting calls once a whole one no longer fits, and reports the stories left", async () => {
  const ai = fakeAI();
  let t = 0;
  // Each reading of the clock moves 40 s on; a 60 s call needs 60 s still in hand.
  const clock = () => (t += 40_000);
  const r = await draftPredictions(fakeDb(seed()), { newsroomId: 1, client: ai, now: NOW, dryRun: true, clock, budgetMs: 120_000, callLimitMs: 60_000 });
  // started at 40 s; first check reads 80 s (80 s left: fits), second reads 120 s (40 s left: stops).
  assert.equal(ai.requests.length, 1);
  assert.equal(r.outOfTime, 1);
  assert.equal(r.left, 1);
  assert.match(report(r).at(-1), /1 left for the next run/);
});

test("budget: with no budget given every story is asked", async () => {
  const ai = fakeAI();
  const r = await draftPredictions(fakeDb(seed()), { newsroomId: 1, client: ai, now: NOW, dryRun: true });
  assert.equal(ai.requests.length, 2);
  assert.equal(r.outOfTime, 0);
});

test("picking: a 5:05 AM timer run asks a story published 9 AM yesterday Mountain (PP-67)", async () => {
  const run = Date.parse("2026-12-08T12:05:00Z"); // 5:05 AM Mountain
  const s = { ...story("late", { hoursAgo: 0 }), published_at: "2026-12-07T16:00:00Z" }; // 9 AM Dec 7 Mountain
  const db = { stories: [s], story_bodies: [], games: [], ai_spend: [] };
  assert.equal((await storiesToAsk(fakeDb(db), run, { newsroomId: 1 })).stories.length, 0, "today's window alone misses it");
  const since = dayStartIn(run - 24 * 36e5);
  assert.equal(new Date(since).toISOString(), "2026-12-07T07:00:00.000Z");
  assert.deepEqual((await storiesToAsk(fakeDb(db), run, { newsroomId: 1, sinceMs: since })).stories.map((x) => x.guid), ["late"]);
});

test("two newsrooms: each drafts the same story once, and one's no decision never hides it from the other (PP-137)", async () => {
  const db = fakeDb(seed());
  const none = await draftPredictions(db, { newsroomId: 1, client: fakeAI(() => NONE), now: NOW });
  assert.ok(none.noDecision > 0 && none.saved === 0);
  const again = await draftPredictions(db, { newsroomId: 1, client: fakeAI(), now: NOW });
  assert.equal(again.saved, 0, "newsroom 1 remembers its own no decision");
  assert.ok(again.alreadyNoDecision > 0);
  const two = await draftPredictions(db, { newsroomId: 2, client: fakeAI(), now: NOW });
  assert.equal(two.failed, null, two.errors.join("; "));
  assert.equal(two.saved, 1, "newsroom 2 still asks the story newsroom 1 passed on");
  const again2 = await draftPredictions(db, { newsroomId: 2, client: fakeAI(), now: NOW });
  assert.equal(again2.saved, 0);
  assert.equal(db.t.games.filter((g) => g.newsroom_id === 2).length, 1);
  assert.ok(db.t.games.every((g) => [1, 2].includes(g.newsroom_id)));
  assert.deepEqual([...new Set(db.t.ai_spend.map((r) => r.newsroom_id))].sort(), [1, 2]);
});

test("a prediction run that names no newsroom fails and asks nothing (PP-137)", async () => {
  const db = fakeDb(seed());
  const ai = fakeAI();
  const r = await draftPredictions(db, { client: ai, now: NOW });
  assert.ok(r.failed);
  assert.equal(ai.requests.length, 0);
  assert.equal(db.t.games.length, 0);
});
