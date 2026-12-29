import { test } from "node:test";
import assert from "node:assert/strict";
import Anthropic from "@anthropic-ai/sdk";
import {
  draftLocalSatire, readSatire, satireReportLine, buildSatirePrompt, satireWorstCaseCost,
  SATIRE_SCHEMA, SPEND_PURPOSE, SATIRE_TITLE, REAL_COUNT, MAX_HEADLINE_CHARS,
} from "./localSatire.js";
import { MODEL, costOf } from "./factSheets.js";
import { MONTHLY_CAP_USD } from "./aiSpend.js";

// 6 PM UTC on a December day is 11 AM Mountain time (MST).
const NOW = Date.parse("2026-12-08T18:00:00Z");
const SECRET = "STORY-TEXT-THAT-MUST-NEVER-BE-LOGGED";
const FICTION = "Denver to add a fourth runway at Union Station FICTION-TEXT";
const SATIRE = "Denverite spots sun for 301st day, demands recount SATIRE-TEXT";

let nextId = 100; // shared, so two fakes over the same tables never reuse an id

/** A small in-memory Supabase: just the query shapes this module and spentThisMonth use. */
function fakeDb(seed = {}, { fail = {}, now = NOW } = {}) {
  const t = { stories: [], games: [], ai_spend: [], ...Object.fromEntries(Object.entries(seed).map(([k, v]) => [k, v.map((r) => ({ ...r }))])) };
  const from = (table) => {
    const q = { op: "select", filters: [], orders: [], range: null, limit: null, single: false };
    const match = (r) => q.filters.every(([kind, c, v]) => (kind === "is" ? (r[c] ?? null) === v : kind === "eq" ? r[c] === v : kind === "gte" ? r[c] >= v : r[c] <= v));
    const run = () => {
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
  return { from, t };
}

/** The same tables, read at another moment (new rows are stamped with that time). */
function fakeDbFrom(db, now) {
  const next = fakeDb({}, { now });
  Object.keys(db.t).forEach((k) => { next.t[k] = db.t[k]; });
  return next;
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

const pick = (guid, extra = {}) => ({ story_guid: guid, ...extra });
const GOOD = { real: [pick("l1"), pick("l2"), pick("l3")], fiction: FICTION, satire: SATIRE };

function fakeAI(answer = GOOD, { usage = { input_tokens: 1200, output_tokens: 300 }, stop = "end_turn", throws = null, refusal = null } = {}) {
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

test("a run with local stories saves one draft satire round whose real links come from the database", async () => {
  const db = fakeDb({ stories: [...localSeed(), story("t1", { category: "top", attention: 99 })] });
  const ai = fakeAI({
    real: [pick("l1", { headline: "the AI's rewrite", source: "Fake Outlet", url: "https://evil.example/" }), pick("l2"), pick("l3")],
    fiction: FICTION, satire: SATIRE,
  });
  const r = await draftLocalSatire(db, { newsroomId: 1, client: ai, now: NOW });
  assert.equal(r.failed, null, r.errors.join("; "));
  assert.equal(db.t.games.length, 1);
  const [g] = db.t.games;
  assert.equal(g.type, "satire");
  assert.equal(g.status, "draft");
  assert.equal(g.created_by, "ai");
  assert.equal(g.payload.local, true);
  assert.equal(g.payload.title, SATIRE_TITLE);
  assert.equal(g.story_id, db.t.stories.find((s) => s.guid === "l1").id);

  const real = g.payload.headlines.filter((h) => h.answer === "fact");
  assert.equal(real.length, REAL_COUNT);
  for (const h of real) {
    const s = db.t.stories.find((x) => x.guid === h.story_guid);
    assert.equal(s.category, "loc");
    assert.equal(h.url, s.url, "the link is the story's own, never the AI's");
    assert.equal(h.source, s.source);
    assert.equal(h.headline, s.title, "the real headline is the story's own text");
    assert.equal(h.needs_editor_check, false);
  }
  const invented = g.payload.headlines.filter((h) => h.answer !== "fact");
  assert.deepEqual(invented.map((h) => h.answer), ["fiction", "satire"]);
  assert.deepEqual(invented.map((h) => h.headline), [FICTION, SATIRE]);
  for (const h of invented) {
    assert.equal(h.needs_editor_check, true, "invented headlines are flagged for an editor");
    assert.equal(h.url, undefined);
  }
  assert.deepEqual(r.drafted, { id: g.id, real: 3, invented: 2 });

  // The request: headline and snippet only, the structured shape, no top story.
  const [req] = ai.requests;
  assert.equal(req.model, MODEL);
  assert.deepEqual(req.output_config.format.schema, SATIRE_SCHEMA);
  assert.equal(req.output_config.format.type, "json_schema");
  assert.ok(req.messages[0].content.includes("Guid: l1"));
  assert.ok(!req.messages[0].content.includes("Guid: t1"));

  // Spend: booked, then settled at the real cost.
  const [spend] = db.t.ai_spend;
  assert.equal(spend.purpose, SPEND_PURPOSE);
  assert.equal(spend.outcome, "written");
  assert.equal(spend.cost_usd, costOf({ input_tokens: 1200, output_tokens: 300 }));
  assert.equal(spend.month, "2026-12");
  assert.match(satireReportLine(r), /^Local satire drafted: game \d+, 3 real and 2 invented headlines \(invented ones flagged for an editor\); \$0\.00 of \$10\.00 spent this month\.$/);
});

test("a real pick naming a story that was not sent is dropped; two good ones still save", async () => {
  const db = fakeDb({ stories: localSeed() });
  const r = await draftLocalSatire(db, { newsroomId: 1, client: fakeAI({ real: [pick("l1"), pick("not-sent"), pick("l2")], fiction: FICTION, satire: SATIRE }), now: NOW });
  assert.equal(r.failed, null, r.errors.join("; "));
  assert.equal(r.dropped, 1);
  const guids = db.t.games[0].payload.headlines.filter((h) => h.answer === "fact").map((h) => h.story_guid);
  assert.deepEqual(guids, ["l1", "l2"]);
  assert.match(satireReportLine(r), /\(1 dropped\)/);
});

test("fewer than two good real picks saves nothing", async () => {
  const db = fakeDb({ stories: localSeed() });
  const r = await draftLocalSatire(db, { newsroomId: 1, client: fakeAI({ real: [pick("l1"), pick("l1"), pick("nope")], fiction: FICTION, satire: SATIRE }), now: NOW });
  assert.equal(r.failed, null);
  assert.equal(db.t.games.length, 0);
  assert.equal(r.drafted, null);
  assert.equal(r.dropped, 2);
  assert.equal(db.t.ai_spend[0].outcome, "invalid");
  assert.match(satireReportLine(r), /nothing saved, only 1 good real headline/);
});

test("readSatire drops unknown and repeated picks, keeps at most three, and flags only invented headlines", () => {
  const stories = localSeed();
  const out = readSatire({ real: [pick("l1"), pick("x"), pick("l1"), pick("l2"), pick("l3"), pick("l4"), {}], fiction: ` ${FICTION} `, satire: SATIRE }, stories);
  assert.equal(out.error, null);
  assert.equal(out.real, 3);
  assert.equal(out.dropped, 4);
  assert.deepEqual(out.headlines.map((h) => [h.answer, h.needs_editor_check]), [["fact", false], ["fact", false], ["fact", false], ["fiction", true], ["satire", true]]);
  assert.equal(out.headlines[3].headline, FICTION, "spaces trimmed");
  assert.deepEqual(readSatire(null, stories), { headlines: [], real: 0, dropped: 0, error: "no fiction headline" });
});

test("readSatire refuses a missing, overlong, copied or repeated invented headline, naming the rule and not the text", () => {
  const stories = localSeed();
  const cases = [
    [{ fiction: "", satire: SATIRE }, "no fiction headline"],
    [{ fiction: FICTION, satire: "   " }, "no satire headline"],
    [{ fiction: "x".repeat(MAX_HEADLINE_CHARS + 1), satire: SATIRE }, `the fiction headline is over ${MAX_HEADLINE_CHARS} characters`],
    [{ fiction: FICTION, satire: stories[3].title.toUpperCase() }, "the satire headline copies a real one"],
    [{ fiction: FICTION, satire: FICTION.toLowerCase() }, "the fiction and satire headlines are the same"],
  ];
  for (const [answer, error] of cases) {
    const out = readSatire({ real: [pick("l1"), pick("l2")], ...answer }, stories);
    assert.equal(out.error, error);
    assert.ok(out.headlines.every((h) => h.answer === "fact"));
  }
});

test("a bad invented headline fails the run and saves nothing", async () => {
  const db = fakeDb({ stories: localSeed() });
  const r = await draftLocalSatire(db, { newsroomId: 1, client: fakeAI({ ...GOOD, satire: "" }), now: NOW });
  assert.equal(r.failed, "check answer");
  assert.equal(db.t.games.length, 0);
  assert.equal(db.t.ai_spend[0].outcome, "invalid");
  assert.doesNotMatch(satireReportLine(r), /drafted:/);
});

test("a second run the same Mountain-time day asks Claude nothing and saves nothing", async () => {
  const db = fakeDb({ stories: localSeed() });
  const ai = fakeAI();
  await draftLocalSatire(db, { newsroomId: 1, client: ai, now: NOW });
  const spentBefore = db.t.ai_spend.length;
  const later = NOW + 10 * 36e5; // 9 PM Mountain, 4 AM UTC the next day: still the same Mountain day
  const again = await draftLocalSatire(fakeDbFrom(db, later), { newsroomId: 1, client: ai, now: later });
  assert.equal(again.failed, null);
  assert.equal(again.already, db.t.games[0].id);
  assert.equal(ai.requests.length, 1);
  assert.equal(db.t.games.length, 1);
  assert.equal(db.t.ai_spend.length, spentBefore);
  assert.match(satireReportLine(again), /already drafted/);
});

test("the next Mountain-time day drafts again", async () => {
  const db = fakeDb({ stories: localSeed() });
  const ai = fakeAI();
  await draftLocalSatire(db, { newsroomId: 1, client: ai, now: NOW });
  const tomorrow = NOW + 14 * 36e5; // 1 AM Mountain the next day
  const r = await draftLocalSatire(fakeDbFrom(db, tomorrow), { newsroomId: 1, client: ai, now: tomorrow });
  assert.equal(r.failed, null, r.errors.join("; "));
  assert.ok(r.drafted);
  assert.equal(db.t.games.length, 2);
});

test("a quiz or poll draft from today does not count as today's satire round", async () => {
  const today = new Date(NOW - 36e5).toISOString();
  const db = fakeDb({
    stories: localSeed(),
    games: [
      { id: 1, type: "quiz", status: "draft", payload: { local: true, questions: [] }, created_at: today },
      { id: 2, type: "poll", status: "draft", payload: { local: true }, created_at: today },
      { id: 3, type: "satire", status: "draft", payload: { headlines: [] }, created_at: today },
    ],
  });
  const r = await draftLocalSatire(db, { newsroomId: 1, client: fakeAI(), now: NOW });
  assert.ok(r.drafted);
});

test("fewer than three local stories: Claude is not asked and nothing is booked", async () => {
  const db = fakeDb({ stories: [story("l1"), story("l2"), story("t1", { category: "top" }), story("old", { hoursAgo: 49 })] });
  const ai = fakeAI();
  const r = await draftLocalSatire(db, { newsroomId: 1, client: ai, now: NOW });
  assert.equal(r.failed, null);
  assert.equal(ai.requests.length, 0);
  assert.equal(db.t.ai_spend.length, 0);
  assert.match(satireReportLine(r), /only 2 local story/);
});

test("over the $10 cap (fact sheets included): no call is made, the booking is cancelled, and it says so", async () => {
  const db = fakeDb({ stories: localSeed(), ai_spend: [{ id: 1, newsroom_id: 1, month: "2026-12", purpose: "fact_sheet", reserved_usd: 9.99, cost_usd: 9.999, outcome: "written" }] });
  const ai = fakeAI();
  const r = await draftLocalSatire(db, { newsroomId: 1, client: ai, now: NOW });
  assert.equal(ai.requests.length, 0);
  assert.equal(db.t.games.length, 0);
  assert.ok(r.capped);
  assert.equal(db.t.ai_spend[1].outcome, "over_cap");
  assert.equal(db.t.ai_spend[1].cost_usd, 0);
  assert.match(satireReportLine(r), /STOPPED, the monthly cap is reached \(\$10\.00 of \$10\.00/);
});

test("the booking is written before Claude is asked, at the worst case", async () => {
  const db = fakeDb({ stories: localSeed() });
  let bookedFirst = null;
  const ai = fakeAI();
  const create = ai.messages.create;
  ai.messages.create = (p, o) => { bookedFirst = db.t.ai_spend.length === 1 && db.t.ai_spend[0].outcome === "booked"; return create(p, o); };
  await draftLocalSatire(db, { newsroomId: 1, client: ai, now: NOW });
  assert.equal(bookedFirst, true);
  assert.ok(satireWorstCaseCost(localSeed()) > costOf({ input_tokens: 1200, output_tokens: 300 }));
  assert.ok(satireWorstCaseCost(localSeed()) < MONTHLY_CAP_USD);
});

test("a refused call is not charged and fails the run; a dropped call keeps its worst case", async () => {
  const refused = fakeDb({ stories: localSeed() });
  const err = new Anthropic.APIError(529, { message: "overloaded" }, "overloaded", new Headers());
  const r = await draftLocalSatire(refused, { newsroomId: 1, client: fakeAI(GOOD, { throws: err }), now: NOW });
  assert.equal(r.failed, "ask Claude");
  assert.equal(refused.t.ai_spend[0].outcome, "api_error");
  assert.equal(refused.t.ai_spend[0].cost_usd, 0);

  const dropped = fakeDb({ stories: localSeed() });
  const d = await draftLocalSatire(dropped, { newsroomId: 1, client: fakeAI(GOOD, { throws: new Error("socket hang up") }), now: NOW });
  assert.equal(d.failed, "ask Claude");
  assert.equal(dropped.t.ai_spend[0].outcome, "no_answer");
  assert.equal(dropped.t.ai_spend[0].cost_usd, undefined);
  assert.match(satireReportLine(d), /A step FAILED \(ask Claude\)/);
});

test("an answer that is not JSON, or was cut off, saves nothing and fails", async () => {
  for (const [answer, stop] of [["not json", "stop"], ["null", "stop"], [GOOD, "length"]]) {
    const db = fakeDb({ stories: localSeed() });
    const r = await draftLocalSatire(db, { newsroomId: 1, client: fakeAI(answer, { stop }), now: NOW });
    assert.equal(r.failed, "read answer");
    assert.equal(db.t.games.length, 0);
    assert.equal(db.t.ai_spend[0].outcome, "invalid");
  }
});

test("a save that does not stick fails the run, never a success line", async () => {
  for (const fail of [{ "games:insert": true }, { "games:insert-lost": true }]) {
    const db = fakeDb({ stories: localSeed() }, { fail });
    const r = await draftLocalSatire(db, { newsroomId: 1, client: fakeAI(), now: NOW });
    assert.equal(r.failed, "save round");
    assert.equal(r.drafted, null);
    assert.equal(db.t.ai_spend[0].outcome, "write_failed");
    assert.doesNotMatch(satireReportLine(r), /drafted:/);
  }
});

test("a failed read or booking stops the run before Claude, saying so", async () => {
  for (const [fail, step] of [[{ "games:select": true }, "read today's round"], [{ "stories:select": true }, "read stories"], [{ "ai_spend:insert": true }, "book spend"]]) {
    const ai = fakeAI();
    const r = await draftLocalSatire(fakeDb({ stories: localSeed() }, { fail }), { newsroomId: 1, client: ai, now: NOW });
    assert.equal(r.failed, step);
    assert.equal(ai.requests.length, 0);
  }
});

test("a dry run asks Claude and settles the spend, but saves nothing to games", async () => {
  const db = fakeDb({ stories: localSeed() });
  const ai = fakeAI();
  const r = await draftLocalSatire(db, { newsroomId: 1, client: ai, now: NOW, dryRun: true });
  assert.equal(r.failed, null, r.errors.join("; "));
  assert.equal(ai.requests.length, 1);
  assert.equal(db.t.games.length, 0);
  assert.equal(r.drafted, null);
  assert.deepEqual(r.proposed, { real: 3, invented: 2 });
  assert.equal(db.t.ai_spend[0].outcome, "proposed");
  assert.match(satireReportLine(r), /^Local satire \(dry run\): a good round came back, 3 real and 2 invented headlines; nothing saved; /);
});

test("no key or no database: the step is off and calls nothing", async () => {
  const ai = fakeAI();
  const noDb = await draftLocalSatire(null, { newsroomId: 1, client: ai, dryRun: true });
  assert.equal(noDb.off, "no database (no Supabase keys are set)");
  assert.equal(ai.requests.length, 0);
  const r = await draftLocalSatire(fakeDb(), { newsroomId: 1, client: null });
  assert.equal(r.off, "no ANTHROPIC_API_KEY is set");
  assert.equal(satireReportLine(r), "Local satire: not run (no ANTHROPIC_API_KEY is set).");
});

test("nothing returned or reported carries story text or the AI's headlines", async () => {
  for (const opts of [{}, { dryRun: true }]) {
    const db = fakeDb({ stories: localSeed() });
    const r = await draftLocalSatire(db, { newsroomId: 1, client: fakeAI(), now: NOW, ...opts });
    const out = JSON.stringify(r) + satireReportLine(r);
    assert.ok(!out.includes(SECRET));
    assert.ok(!out.includes("FICTION-TEXT"));
    assert.ok(!out.includes("SATIRE-TEXT"));
  }
  const bad = await draftLocalSatire(fakeDb({ stories: localSeed() }), { newsroomId: 1, client: fakeAI({ ...GOOD, fiction: "y".repeat(MAX_HEADLINE_CHARS + 1) + SECRET }), now: NOW });
  assert.ok(!JSON.stringify(bad).includes(SECRET));
  assert.ok(buildSatirePrompt(localSeed()).includes(SECRET), "the prompt itself does carry the text");
});

test("two newsrooms: each gets its own draft, a second run the same day adds none, and each pays from its own budget (PP-137)", async () => {
  const db = fakeDb({ stories: localSeed() });
  const ai = fakeAI();
  const one = await draftLocalSatire(db, { newsroomId: 1, client: ai, now: NOW });
  const two = await draftLocalSatire(db, { newsroomId: 2, client: ai, now: NOW });
  assert.equal(one.failed, null, one.errors.join("; "));
  assert.equal(two.failed, null, two.errors.join("; "));
  assert.ok(one.drafted && two.drafted, "both newsrooms drafted");
  assert.notEqual(one.drafted.id, two.drafted.id);
  assert.deepEqual(db.t.games.map((g) => g.newsroom_id).sort(), [1, 2], "each draft names its own newsroom");
  const calls = ai.requests.length;
  const again = await draftLocalSatire(db, { newsroomId: 2, client: ai, now: NOW });
  assert.ok(again.already, "newsroom 2 already has today's");
  assert.equal(ai.requests.length, calls, "no new call");
  assert.equal(db.t.games.length, 2, "a second run adds none");
  assert.deepEqual([...new Set(db.t.ai_spend.map((r) => r.newsroom_id))].sort(), [1, 2], "each newsroom's call is booked to its own budget");
});

test("a run that names no newsroom fails and saves nothing (PP-137)", async () => {
  const db = fakeDb({ stories: localSeed() });
  const ai = fakeAI();
  const r = await draftLocalSatire(db, { client: ai, now: NOW });
  assert.ok(r.failed);
  assert.match(r.errors.join(" "), /no newsroom was named/);
  assert.equal(ai.requests.length, 0);
  assert.equal(db.t.games.length + db.t.ai_spend.length, 0);
});
