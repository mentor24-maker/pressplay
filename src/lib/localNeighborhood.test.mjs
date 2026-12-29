import { test } from "node:test";
import assert from "node:assert/strict";
import Anthropic from "@anthropic-ai/sdk";
import {
  draftLocalNeighborhood, readNeighborhood, neighborhoodReportLine, neighborhoodQuestionLines, buildNeighborhoodPrompt, neighborhoodWorstCaseCost,
  NEIGHBORHOOD_SCHEMA, SPEND_PURPOSE, NEIGHBORHOOD_FORMAT, NEIGHBORHOOD_TITLE, MAX_STORIES, BLANK, DROP_REASONS,
} from "./localNeighborhood.js";
import { draftLocalQuiz } from "./localQuiz.js";
import { MODEL, costOf } from "./factSheets.js";
import { MONTHLY_CAP_USD } from "./aiSpend.js";

// 6 PM UTC on a December day is 11 AM Mountain time (MST).
const NOW = Date.parse("2026-12-09T18:00:00Z");
const SECRET = "STORYTEXTTHATMUSTNEVERBELOGGED";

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

/** The same tables, read at another moment (new rows are stamped with that time). */
function fakeDbFrom(db, now) {
  const next = fakeDb({}, { now });
  Object.keys(db.t).forEach((k) => { next.t[k] = db.t[k]; });
  return next;
}

let sid = 1;
// Every headline names Aurora, and carries the secret, so a leak shows.
const story = (guid, { category = "loc", hoursAgo = 2, attention = 50, source = "The Denver Post", title, snippet } = {}) => ({
  id: sid++, guid, category, source, attention,
  title: title ?? `Aurora council delays ${guid} vote ${SECRET}`, snippet: snippet ?? `Snippet ${guid} ${SECRET}`,
  url: `https://www.denverpost.com/2026/12/09/${guid}/`,
  published_at: new Date(NOW - hoursAgo * 36e5).toISOString(),
});

const localSeed = () => [
  story("l1", { attention: 90 }), story("l2", { attention: 80 }), story("l3", { attention: 70 }), story("l4", { attention: 60 }),
];

const OPTIONS = ["Lakewood", "Aurora", "Golden", "Englewood"];
const q = (guid, extra = {}) => ({ story_guid: guid, place: "Aurora", clue: `${BLANK} council delays ${guid} vote`, options: [...OPTIONS], answer: 1, ...extra });
const GOOD = { questions: [q("l1"), q("l2"), q("l3"), q("l4")] };

function fakeAI(answer = GOOD, { usage = { input_tokens: 600, output_tokens: 500 }, stop = "end_turn", throws = null, refusal = null } = {}) {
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

test("a run saves one draft neighborhood quiz whose link and source come from the stories row", async () => {
  const db = fakeDb({ stories: [...localSeed(), story("t1", { category: "top", attention: 99 })] });
  const ai = fakeAI({ questions: [q("l1", { url: "https://evil.example/", source: "Fake Outlet" }), q("l2"), q("l3"), q("l4")] });
  const r = await draftLocalNeighborhood(db, { newsroomId: 1, client: ai, now: NOW });
  assert.equal(r.failed, null, r.errors.join("; "));
  assert.equal(db.t.games.length, 1);
  const [g] = db.t.games;
  assert.equal(g.type, "quiz");
  assert.equal(g.status, "draft");
  assert.equal(g.created_by, "ai");
  assert.equal(g.payload.local, true);
  assert.equal(g.payload.format, NEIGHBORHOOD_FORMAT);
  assert.equal(NEIGHBORHOOD_FORMAT, "neighborhood");
  assert.equal(g.payload.title, NEIGHBORHOOD_TITLE);
  assert.equal(NEIGHBORHOOD_TITLE, "Guess the Neighborhood");
  assert.equal(g.payload.questions.length, 4);
  assert.equal(g.story_id, db.t.stories.find((s) => s.guid === "l1").id);
  for (const x of g.payload.questions) {
    const s = db.t.stories.find((y) => y.guid === x.story_guid);
    assert.equal(s.category, "loc");
    assert.equal(x.url, s.url, "the link is the story's own, never the AI's");
    assert.equal(x.source, s.source, "the source is the story's own, never the AI's");
    assert.equal(x.place, "Aurora");
    assert.deepEqual(x.options, OPTIONS);
    assert.equal(x.answer, 1);
    assert.ok(x.clue.includes(BLANK));
  }
  assert.deepEqual(r.drafted, { id: g.id, questions: 4 });

  // The request: guid, headline and snippet, the structured shape, no top story.
  const [req] = ai.requests;
  assert.equal(req.model, MODEL);
  assert.deepEqual(req.output_config.format.schema, NEIGHBORHOOD_SCHEMA);
  assert.equal(req.output_config.format.type, "json_schema");
  const sent = req.messages[0].content;
  assert.ok(sent.includes("Guid: l1") && sent.includes("Snippet: Snippet l1"));
  assert.ok(!sent.includes("Guid: t1"));

  // Spend: booked under its own purpose, then settled at the real cost.
  const [spend] = db.t.ai_spend;
  assert.equal(spend.purpose, SPEND_PURPOSE);
  assert.equal(SPEND_PURPOSE, "local_neighborhood");
  assert.equal(spend.outcome, "written");
  assert.equal(spend.cost_usd, costOf({ input_tokens: 600, output_tokens: 500 }));
  assert.match(neighborhoodReportLine(r), /^Local neighborhood: drafted game \d+, 4 questions from 4 stories; \$0\.00 of \$10\.00 spent this month\.$/);
});

test("only loc stories from the last 48 hours are sent, highest score first, at most ten", async () => {
  const many = Array.from({ length: 14 }, (_, i) => story(`m${i}`, { attention: i }));
  const db = fakeDb({ stories: [...many, story("old", { hoursAgo: 49, attention: 100 }), story("future", { hoursAgo: -3, attention: 100 })] });
  const ai = fakeAI({ questions: [q("m13"), q("m12"), q("m11")] });
  const r = await draftLocalNeighborhood(db, { newsroomId: 1, client: ai, now: NOW });
  assert.equal(r.failed, null, r.errors.join("; "));
  assert.equal(r.stories, MAX_STORIES);
  const sent = [...ai.requests[0].messages[0].content.matchAll(/Guid: (\S+)/g)].map((m) => m[1]);
  assert.deepEqual(sent, ["m13", "m12", "m11", "m10", "m9", "m8", "m7", "m6", "m5", "m4"]);
});

test("a question whose right answer is not in the story's stored headline or snippet is dropped", () => {
  const stories = [
    story("a1", { title: "Council delays budget vote", snippet: "The vote moves to January." }), // no place anywhere
    story("a2", { title: "Council delays budget vote", snippet: "Leaders in aurora want more time." }), // in the snippet, other case: kept
    story("a3", { title: "Lakewood council delays budget vote", snippet: "" }), // a WRONG option is in the story, the right one is not
  ];
  const { questions, dropped, reasons } = readNeighborhood({
    questions: [q("a1", { clue: "Council delays budget vote" }), q("a2", { clue: `Leaders in ${BLANK} want more time.` }), q("a3", { clue: `${BLANK} council delays budget vote` })],
  }, stories);
  assert.equal(dropped, 2);
  assert.equal(reasons["not in story"], 2);
  assert.deepEqual(questions.map((x) => x.story_guid), ["a2"]);
  assert.equal(questions[0].place, "Aurora");
});

test("a question whose clue still shows the place is dropped", () => {
  const stories = localSeed();
  const { questions, dropped, reasons } = readNeighborhood({
    questions: [
      q("l1", { clue: "Aurora council delays l1 vote" }), // the right option is in the clue
      q("l2", { clue: `${BLANK} council delays l2 vote in AURORA` }), // still there, in another case
      q("l3", { place: "Aurora Highlands", options: ["Lakewood", "Aurora", "Golden"], clue: `${BLANK} council: Aurora Highlands vote` }), // the stated place is in the clue
      q("l4", { clue: "" }), // no clue at all
    ],
  }, stories);
  assert.equal(dropped, 4);
  assert.equal(reasons["place in clue"], 4);
  assert.deepEqual(questions, []);
});

test("readNeighborhood drops bad guids, options, answers and repeats, and keeps at most five", () => {
  const stories = [...localSeed(), story("l5"), story("l6"), story("l7")];
  const { questions, dropped, reasons } = readNeighborhood({
    questions: [
      q("not-sent"),
      q("l1", { options: ["Aurora", "Golden"], answer: 0 }), // two options
      q("l1", { options: ["Aurora", "Golden", "Lakewood", "Englewood", "Arvada"], answer: 0 }), // five options
      q("l1", { options: ["Aurora", "aurora", "Golden"], answer: 0 }), // two the same
      q("l1", { options: ["Aurora", "", "Golden"], answer: 0 }), // a blank option
      q("l1", { answer: 4 }), // out of range
      q("l1", { answer: 1.5 }), // not a whole number
      q("l1", { answer: -1 }),
      { story_guid: "l2" }, // missing fields
      q("l1"), q("l1"), // the same story twice: the second is dropped
      q("l2"), q("l3"), q("l4"), q("l5"), q("l6"), q("l7"), // l6 and l7 are past five
    ],
  }, stories);
  assert.equal(questions.length, 5);
  assert.deepEqual(questions.map((x) => x.story_guid), ["l1", "l2", "l3", "l4", "l5"]);
  assert.equal(dropped, 10, "good questions past the fifth are left out, not counted as dropped");
  assert.deepEqual(reasons, { "not sent": 1, "repeat story": 1, "bad options": 5, "bad answer": 3, "not in story": 0, "place in clue": 0 });
  assert.deepEqual(Object.keys(reasons), DROP_REASONS);
  assert.deepEqual(readNeighborhood(null, stories).questions, []);
});

test("fewer than three good questions: nothing is written to games, and the run says why in counts", async () => {
  const db = fakeDb({ stories: localSeed() });
  const ai = fakeAI({ questions: [q("l1"), q("l2"), q("not-sent"), q("l3", { clue: "Aurora council" })] });
  const r = await draftLocalNeighborhood(db, { newsroomId: 1, client: ai, now: NOW });
  assert.equal(r.failed, null);
  assert.equal(db.t.games.length, 0);
  assert.equal(db.calls.filter((c) => c.table === "games" && c.op === "insert").length, 0);
  assert.equal(r.drafted, null);
  assert.deepEqual(r.questions, []);
  assert.equal(db.t.ai_spend[0].outcome, "invalid");
  assert.equal(neighborhoodReportLine(r),
    "Local neighborhood: nothing saved, only 2 good question(s): 4 stories sent, Claude kept 4, 2 dropped (1 not sent, 1 place in clue); 3 needed; $0.00 of $10.00 spent this month.");
});

test("a dry run with too few places says why, and saves nothing", async () => {
  const db = fakeDb({ stories: localSeed() });
  const r = await draftLocalNeighborhood(db, { newsroomId: 1, client: fakeAI({ questions: [q("l1")] }), now: NOW, dryRun: true });
  assert.equal(r.failed, null);
  assert.equal(db.t.games.length, 0);
  assert.match(neighborhoodReportLine(r), /nothing saved, only 1 good question\(s\): 4 stories sent, Claude kept 1, 0 dropped; 3 needed/);
  assert.deepEqual(neighborhoodQuestionLines(r), []);
});

test("a dry run asks Claude and returns the questions, but writes nothing to games", async () => {
  const db = fakeDb({ stories: localSeed() });
  const ai = fakeAI();
  const r = await draftLocalNeighborhood(db, { newsroomId: 1, client: ai, now: NOW, dryRun: true });
  assert.equal(r.failed, null, r.errors.join("; "));
  assert.equal(ai.requests.length, 1);
  assert.equal(db.t.games.length, 0);
  assert.equal(db.calls.filter((c) => c.table === "games" && c.op !== "select").length, 0);
  assert.equal(r.questions.length, 4);
  assert.equal(r.drafted, null);
  assert.equal(db.t.ai_spend[0].outcome, "proposed");
  assert.match(neighborhoodReportLine(r), /^Local neighborhood: 4 questions drafted from 4 stories, nothing saved \(dry run\); \$0\.00 of \$10\.00 spent this month\.$/);
  const lines = neighborhoodQuestionLines(r);
  assert.equal(lines.length, 8);
  assert.equal(lines[0], `  ${BLANK} council delays l1 vote`);
  assert.match(lines[1], /options: Lakewood, Aurora, Golden, Englewood {3}answer: Aurora {3}source: The Denver Post/);
});

test("a second run the same Mountain-time day stops before calling Claude", async () => {
  const db = fakeDb({ stories: localSeed() });
  const ai = fakeAI();
  await draftLocalNeighborhood(db, { newsroomId: 1, client: ai, now: NOW });
  const spentBefore = db.t.ai_spend.length;
  const later = NOW + 10 * 36e5; // 9 PM Mountain, 4 AM UTC the next day: still the same Mountain day
  const again = await draftLocalNeighborhood(fakeDbFrom(db, later), { newsroomId: 1, client: ai, now: later });
  assert.equal(again.failed, null);
  assert.equal(again.already, db.t.games[0].id);
  assert.equal(ai.requests.length, 1);
  assert.equal(db.t.games.length, 1);
  assert.equal(db.t.ai_spend.length, spentBefore);
  assert.match(neighborhoodReportLine(again), /already drafted/);

  const tomorrow = NOW + 14 * 36e5; // 1 AM Mountain the next day
  const next = await draftLocalNeighborhood(fakeDbFrom(db, tomorrow), { newsroomId: 1, client: ai, now: tomorrow });
  assert.ok(next.drafted, "the next Mountain-time day drafts again");
});

test("the neighborhood quiz and the Know Your City quiz do not block each other on the same day", async () => {
  const db = fakeDb({ stories: localSeed() });
  const neighborhood = await draftLocalNeighborhood(db, { newsroomId: 1, client: fakeAI(), now: NOW });
  assert.ok(neighborhood.drafted);
  const quizAnswer = { questions: ["l1", "l2", "l3"].map((g) => ({ question: `About ${g}?`, options: ["A", "B", "C"], answer: 0, explanation: "Because.", story_guid: g })) };
  const quiz = await draftLocalQuiz(db, { newsroomId: 1, client: fakeAI(quizAnswer), now: NOW + 36e5 });
  assert.equal(quiz.already, null, "a neighborhood quiz is not today's Know Your City quiz");
  assert.ok(quiz.drafted);
  const again = await draftLocalNeighborhood(db, { newsroomId: 1, client: fakeAI(), now: NOW + 2 * 36e5 });
  assert.equal(again.already, neighborhood.drafted.id, "and a Know Your City quiz is not today's neighborhood quiz");

  // Know Your City first, on a fresh day's tables: the neighborhood quiz still drafts.
  const db2 = fakeDb({ stories: localSeed() });
  assert.ok((await draftLocalQuiz(db2, { newsroomId: 1, client: fakeAI(quizAnswer), now: NOW })).drafted);
  const after = await draftLocalNeighborhood(db2, { newsroomId: 1, client: fakeAI(), now: NOW + 36e5 });
  assert.equal(after.already, null);
  assert.ok(after.drafted);
});

test("fewer than three local stories: Claude is not asked and nothing is booked", async () => {
  const db = fakeDb({ stories: [story("l1"), story("l2"), story("t1", { category: "top" })] });
  const ai = fakeAI();
  const r = await draftLocalNeighborhood(db, { newsroomId: 1, client: ai, now: NOW });
  assert.equal(r.failed, null);
  assert.equal(ai.requests.length, 0);
  assert.equal(db.t.ai_spend.length, 0);
  assert.match(neighborhoodReportLine(r), /only 2 local story/);
});

test("over the $10 cap: the booking is cancelled, Claude is not called, and it says so", async () => {
  const db = fakeDb({ stories: localSeed(), ai_spend: [{ id: 1, newsroom_id: 1, month: "2026-12", purpose: "fact_sheet", reserved_usd: 9.99, cost_usd: 9.999, outcome: "written" }] });
  const ai = fakeAI();
  const r = await draftLocalNeighborhood(db, { newsroomId: 1, client: ai, now: NOW });
  assert.equal(ai.requests.length, 0);
  assert.equal(db.t.games.length, 0);
  assert.ok(r.capped);
  assert.equal(db.t.ai_spend[1].outcome, "over_cap");
  assert.equal(db.t.ai_spend[1].cost_usd, 0);
  assert.match(neighborhoodReportLine(r), /STOPPED, the monthly cap is reached \(\$10\.00 of \$10\.00/);
});

test("the booking is written before Claude is asked, at the worst case", async () => {
  const db = fakeDb({ stories: localSeed() });
  let bookedFirst = null;
  const ai = fakeAI();
  const create = ai.messages.create;
  ai.messages.create = (p, o) => { bookedFirst = db.t.ai_spend.length === 1 && db.t.ai_spend[0].outcome === "booked" && db.t.ai_spend[0].purpose === SPEND_PURPOSE; return create(p, o); };
  await draftLocalNeighborhood(db, { newsroomId: 1, client: ai, now: NOW });
  assert.equal(bookedFirst, true);
  assert.ok(neighborhoodWorstCaseCost(localSeed()) > costOf({ input_tokens: 600, output_tokens: 500 }));
  assert.ok(neighborhoodWorstCaseCost(localSeed()) < MONTHLY_CAP_USD);
});

test("a refused call is not charged and fails the run; a dropped call keeps its worst case", async () => {
  const refused = fakeDb({ stories: localSeed() });
  const err = new Anthropic.APIError(529, { message: "overloaded" }, "overloaded", new Headers());
  const r = await draftLocalNeighborhood(refused, { newsroomId: 1, client: fakeAI(GOOD, { throws: err }), now: NOW });
  assert.equal(r.failed, "ask Claude");
  assert.equal(refused.t.ai_spend[0].outcome, "api_error");
  assert.equal(refused.t.ai_spend[0].cost_usd, 0);

  const dropped = fakeDb({ stories: localSeed() });
  const d = await draftLocalNeighborhood(dropped, { newsroomId: 1, client: fakeAI(GOOD, { throws: new Error("socket hang up") }), now: NOW });
  assert.equal(d.failed, "ask Claude");
  assert.equal(dropped.t.ai_spend[0].outcome, "no_answer");
  assert.equal(dropped.t.ai_spend[0].cost_usd, undefined);
  assert.match(neighborhoodReportLine(d), /A step FAILED \(ask Claude\)/);
});

test("an answer that is not JSON, or was cut off, saves nothing and fails", async () => {
  for (const [answer, stop] of [["not json", "stop"], [GOOD, "length"]]) {
    const db = fakeDb({ stories: localSeed() });
    const r = await draftLocalNeighborhood(db, { newsroomId: 1, client: fakeAI(answer, { stop }), now: NOW });
    assert.equal(r.failed, "read answer");
    assert.equal(db.t.games.length, 0);
    assert.equal(db.t.ai_spend[0].outcome, "invalid");
  }
});

test("a save or read-back that does not stick fails the run, never a success line", async () => {
  for (const fail of [{ "games:insert": true }, { "games:insert-lost": true }]) {
    const db = fakeDb({ stories: localSeed() }, { fail });
    const r = await draftLocalNeighborhood(db, { newsroomId: 1, client: fakeAI(), now: NOW });
    assert.equal(r.failed, "save quiz");
    assert.equal(r.drafted, null);
    assert.equal(db.t.ai_spend[0].outcome, "write_failed");
    assert.doesNotMatch(neighborhoodReportLine(r), /drafted game/);
  }
  // The save works but the read-back comes back different.
  const db = fakeDb({ stories: localSeed() });
  const from = db.from;
  let gamesSelects = 0;
  db.from = (table) => {
    const b = from(table);
    if (table !== "games") return b;
    const maybeSingle = b.maybeSingle;
    b.maybeSingle = () => { gamesSelects++; db.t.games.forEach((g) => { g.status = "live"; }); return maybeSingle(); };
    return b;
  };
  const r = await draftLocalNeighborhood(db, { newsroomId: 1, client: fakeAI(), now: NOW });
  assert.equal(gamesSelects, 1);
  assert.equal(r.failed, "read quiz back");
  assert.equal(r.drafted, null);
  assert.equal(db.t.ai_spend[0].outcome, "write_failed");
});

test("a failed read or booking stops the run before Claude, saying which step", async () => {
  for (const [fail, step] of [[{ "games:select": true }, "read today's quiz"], [{ "stories:select": true }, "read stories"], [{ "ai_spend:insert": true }, "book spend"]]) {
    const ai = fakeAI();
    const r = await draftLocalNeighborhood(fakeDb({ stories: localSeed() }, { fail }), { newsroomId: 1, client: ai, now: NOW });
    assert.equal(r.failed, step);
    assert.equal(ai.requests.length, 0);
    assert.match(neighborhoodReportLine(r), new RegExp(`A step FAILED \\(${step}\\)`));
  }
});

test("no key or no database: the step is off and calls nothing", async () => {
  assert.equal((await draftLocalNeighborhood(null, { newsroomId: 1, client: fakeAI() })).off, "no database (no Supabase keys are set)");
  const r = await draftLocalNeighborhood(fakeDb(), { newsroomId: 1, client: null });
  assert.equal(r.off, "no ANTHROPIC_API_KEY is set");
  assert.equal(neighborhoodReportLine(r), "Local neighborhood: not run (no ANTHROPIC_API_KEY is set).");
});

test("error lines and the summary line never carry story text or the AI's questions", async () => {
  for (const [fail, answer] of [[{ "games:insert": true }, GOOD], [{}, { questions: [q("l1"), q("not-sent")] }], [{}, GOOD]]) {
    const db = fakeDb({ stories: localSeed() }, { fail });
    const r = await draftLocalNeighborhood(db, { newsroomId: 1, client: fakeAI(answer), now: NOW });
    const out = r.errors.join("\n") + neighborhoodReportLine(r);
    assert.ok(!out.includes(SECRET));
    assert.ok(!out.includes("Aurora") && !out.includes("Lakewood") && !out.includes("council"));
  }
  assert.ok(buildNeighborhoodPrompt(localSeed()).includes(SECRET), "the prompt itself does carry the headline and snippet");
});

test("two newsrooms: each gets its own draft, a second run the same day adds none, and each pays from its own budget (PP-137)", async () => {
  const db = fakeDb({ stories: localSeed() });
  const ai = fakeAI();
  const one = await draftLocalNeighborhood(db, { newsroomId: 1, client: ai, now: NOW });
  const two = await draftLocalNeighborhood(db, { newsroomId: 2, client: ai, now: NOW });
  assert.equal(one.failed, null, one.errors.join("; "));
  assert.equal(two.failed, null, two.errors.join("; "));
  assert.ok(one.drafted && two.drafted, "both newsrooms drafted");
  assert.notEqual(one.drafted.id, two.drafted.id);
  assert.deepEqual(db.t.games.map((g) => g.newsroom_id).sort(), [1, 2], "each draft names its own newsroom");
  const calls = ai.requests.length;
  const again = await draftLocalNeighborhood(db, { newsroomId: 2, client: ai, now: NOW });
  assert.ok(again.already, "newsroom 2 already has today's");
  assert.equal(ai.requests.length, calls, "no new call");
  assert.equal(db.t.games.length, 2, "a second run adds none");
  assert.deepEqual([...new Set(db.t.ai_spend.map((r) => r.newsroom_id))].sort(), [1, 2], "each newsroom's call is booked to its own budget");
});

test("a run that names no newsroom fails and saves nothing (PP-137)", async () => {
  const db = fakeDb({ stories: localSeed() });
  const ai = fakeAI();
  const r = await draftLocalNeighborhood(db, { client: ai, now: NOW });
  assert.ok(r.failed);
  assert.match(r.errors.join(" "), /no newsroom was named/);
  assert.equal(ai.requests.length, 0);
  assert.equal(db.t.games.length + db.t.ai_spend.length, 0);
});
