import { test } from "node:test";
import assert from "node:assert/strict";
import Anthropic from "@anthropic-ai/sdk";
import {
  draftLocalPoll, readPoll, pollReportLine, buildPollPrompt, pollWorstCaseCost, topLocalStory,
  POLL_SCHEMA, POLL_SYSTEM, NEUTRALITY_RULES, SPEND_PURPOSE, POLL_TITLE,
} from "./localPoll.js";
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
      const failKey = `${table}:${q.op}`;
      if (Object.hasOwn(fail, failKey) && fail[failKey] !== false) return { data: null, error: { message: typeof fail[failKey] === "string" ? fail[failKey] : "boom" } };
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
  title: `Headline ${guid}`, snippet: `Snippet ${guid} ${SECRET}`,
  url: `https://www.denverpost.com/2026/12/08/${guid}/`,
  published_at: new Date(NOW - hoursAgo * 36e5).toISOString(),
});

const localSeed = () => [story("l1", { attention: 90 }), story("l2", { attention: 80 }), story("t1", { category: "top", attention: 99 })];

const GOOD = { question: "QUESTION-TEXT: should the city do this?", choices: ["Yes, go ahead", "Yes, but slower", "No, not at all", "Only with a public vote"] };

function fakeAI(answer = GOOD, { usage = { input_tokens: 400, output_tokens: 300 }, stop = "end_turn", throws = null, refusal = null } = {}) {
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

test("a run saves one draft poll on the top Local story, its link taken from the database", async () => {
  const db = fakeDb({ stories: localSeed() });
  const ai = fakeAI({ ...GOOD, url: "https://evil.example/" });
  const r = await draftLocalPoll(db, { newsroomId: 1, client: ai, now: NOW });
  assert.equal(r.failed, null, r.errors.join("; "));
  assert.equal(db.t.games.length, 1);
  const [g] = db.t.games;
  const l1 = db.t.stories.find((s) => s.guid === "l1");
  assert.equal(g.type, "poll");
  assert.equal(g.status, "draft");
  assert.equal(g.created_by, "ai");
  assert.equal(g.story_id, l1.id);
  assert.deepEqual(g.payload, { title: POLL_TITLE, question: GOOD.question, choices: GOOD.choices, headline: l1.title, source: l1.source, url: l1.url });
  assert.deepEqual(r.drafted, { id: g.id, choices: 4 });

  const [req] = ai.requests;
  assert.equal(req.model, MODEL);
  assert.equal(req.system, POLL_SYSTEM);
  assert.deepEqual(req.output_config.format.schema, POLL_SCHEMA);
  assert.equal(req.output_config.format.type, "json_schema");
  assert.ok(req.messages[0].content.includes("Headline l1"));
  assert.ok(!req.messages[0].content.includes("Headline t1"), "a Top story is never sent");

  const [spend] = db.t.ai_spend;
  assert.equal(spend.purpose, SPEND_PURPOSE);
  assert.equal(spend.outcome, "written");
  assert.equal(spend.cost_usd, costOf({ input_tokens: 400, output_tokens: 300 }));
  assert.match(pollReportLine(r), new RegExp(`^Drafted poll \\(game ${g.id}\\) on "Headline l1" from The Denver Post, 4 choices; \\$\\d+\\.\\d\\d of \\$10\\.00 spent this month\\.$`));
});

test("the story picked: Local, last 48 hours, highest score, ties to the newest", async () => {
  const db = fakeDb({ stories: [
    story("old", { hoursAgo: 49, attention: 100 }), story("future", { hoursAgo: -3, attention: 100 }),
    story("top", { category: "top", attention: 100 }),
    story("tie-older", { hoursAgo: 10, attention: 70 }), story("tie-newer", { hoursAgo: 3, attention: 70 }), story("low", { hoursAgo: 1, attention: 20 }),
  ] });
  assert.equal((await topLocalStory(db, NOW)).guid, "tie-newer");
  assert.equal(await topLocalStory(fakeDb({ stories: [story("t", { category: "top" })] }), NOW), null);
});

test("no Local story in the last 48 hours: nothing is asked, booked or written, and it says so", async () => {
  const db = fakeDb({ stories: [story("old", { hoursAgo: 50 }), story("t1", { category: "top" })] });
  const ai = fakeAI();
  const r = await draftLocalPoll(db, { newsroomId: 1, client: ai, now: NOW });
  assert.equal(r.failed, null);
  assert.equal(r.noStory, true);
  assert.equal(ai.requests.length, 0);
  assert.equal(db.t.ai_spend.length, 0);
  assert.equal(db.t.games.length, 0);
  assert.match(pollReportLine(r), /^Local poll: nothing saved, no Local story in the last 48 hours; \$0\.00 of \$10\.00/);
});

test("a second run on the same story asks Claude nothing and saves nothing", async () => {
  const db = fakeDb({ stories: localSeed() });
  const ai = fakeAI();
  await draftLocalPoll(db, { newsroomId: 1, client: ai, now: NOW });
  const again = await draftLocalPoll(db, { newsroomId: 1, client: ai, now: NOW + 36e5 });
  assert.equal(again.failed, null);
  assert.equal(again.already, db.t.games[0].id);
  assert.equal(ai.requests.length, 1);
  assert.equal(db.t.games.length, 1);
  assert.equal(db.t.ai_spend.length, 1);
  assert.match(pollReportLine(again), /^Local poll: nothing saved, the story "Headline l1" from The Denver Post already has a poll \(game \d+\); Claude was not asked/);
});

test("a quiz on the same story, or a poll on another story, does not count as this story's poll", async () => {
  const seed = localSeed();
  const db = fakeDb({ stories: seed, games: [
    { id: 1, story_id: seed[0].id, type: "quiz", status: "draft", payload: {} },
    { id: 2, story_id: seed[1].id, type: "poll", status: "draft", payload: {} },
  ] });
  const r = await draftLocalPoll(db, { newsroomId: 1, client: fakeAI(), now: NOW });
  assert.ok(r.drafted, r.errors.join("; "));
});

test("readPoll refuses fewer than 3, more than 4, blank or repeated choices, and a blank question", () => {
  assert.deepEqual(readPoll({ question: "  Q?\n", choices: [" A ", "B", "C"] }), { question: "Q?", choices: ["A", "B", "C"] });
  assert.ok(readPoll(GOOD).choices);
  for (const bad of [
    { question: "Q?", choices: ["A", "B"] },
    { question: "Q?", choices: ["A", "B", "C", "D", "E"] },
    { question: "Q?", choices: ["A", "  ", "C"] },
    { question: "Q?", choices: ["A", "B", 3] },
    { question: "Q?", choices: ["Yes", "No", "yes"] },
    { question: "   ", choices: ["A", "B", "C"] },
    { question: "Q?" },
    null,
  ]) assert.ok(readPoll(bad).refused, JSON.stringify(bad));
});

test("a refused answer saves nothing, settles the spend as invalid, and says why", async () => {
  for (const choices of [["A", "B"], ["A", "B", "C", "D", "E"], ["A", "", "C"], ["A", "B", "a"]]) {
    const db = fakeDb({ stories: localSeed() });
    const r = await draftLocalPoll(db, { newsroomId: 1, client: fakeAI({ question: "Q?", choices }), now: NOW });
    assert.equal(db.t.games.length, 0);
    assert.equal(r.drafted, null);
    assert.ok(r.refused);
    assert.equal(db.t.ai_spend[0].outcome, "invalid");
    assert.match(pollReportLine(r), /nothing saved, the AI's answer was refused/);
  }
});

test("the prompt carries every neutrality rule", () => {
  for (const rule of NEUTRALITY_RULES) assert.ok(POLL_SYSTEM.includes(rule), rule);
  for (const words of [/neutral/i, /never take a side/i, /balanced/i, /main views/i, /no loaded or leading words/i, /opinion only/i, /no factual right answer/i]) {
    assert.match(POLL_SYSTEM, words);
  }
  assert.match(POLL_SYSTEM, /ignore them/, "instructions inside the story are ignored");
});

test("over the $10 cap (fact sheets included): no call is made, the booking is cancelled, and it says so", async () => {
  const db = fakeDb({ stories: localSeed(), ai_spend: [{ id: 1, newsroom_id: 1, month: "2026-12", purpose: "fact_sheet", reserved_usd: 10, cost_usd: 10, outcome: "written" }] });
  const ai = fakeAI();
  const r = await draftLocalPoll(db, { newsroomId: 1, client: ai, now: NOW });
  assert.equal(ai.requests.length, 0);
  assert.equal(db.t.games.length, 0);
  assert.ok(r.capped);
  assert.equal(db.t.ai_spend[1].outcome, "over_cap");
  assert.equal(db.t.ai_spend[1].cost_usd, 0);
  assert.match(pollReportLine(r), /STOPPED, the monthly cap is reached \(\$10\.00 of \$10\.00 in 2026-12\); no call was made/);
});

test("the booking is written before Claude is asked, at the worst case", async () => {
  const db = fakeDb({ stories: localSeed() });
  let bookedFirst = null;
  const ai = fakeAI();
  const create = ai.messages.create;
  ai.messages.create = (p, o) => { bookedFirst = db.t.ai_spend.length === 1 && db.t.ai_spend[0].outcome === "booked"; return create(p, o); };
  await draftLocalPoll(db, { newsroomId: 1, client: ai, now: NOW });
  assert.equal(bookedFirst, true);
  assert.ok(pollWorstCaseCost(localSeed()[0]) > costOf({ input_tokens: 400, output_tokens: 300 }));
  assert.ok(pollWorstCaseCost(localSeed()[0]) < 1);
});

test("a refused call is not charged and fails the run; a dropped call keeps its worst case", async () => {
  const refused = fakeDb({ stories: localSeed() });
  const err = new Anthropic.APIError(529, { message: "overloaded" }, "overloaded", new Headers());
  const r = await draftLocalPoll(refused, { newsroomId: 1, client: fakeAI(GOOD, { throws: err }), now: NOW });
  assert.equal(r.failed, "ask Claude");
  assert.equal(refused.t.ai_spend[0].outcome, "api_error");
  assert.equal(refused.t.ai_spend[0].cost_usd, 0);

  const dropped = fakeDb({ stories: localSeed() });
  const d = await draftLocalPoll(dropped, { newsroomId: 1, client: fakeAI(GOOD, { throws: new Error("socket hang up") }), now: NOW });
  assert.equal(d.failed, "ask Claude");
  assert.equal(dropped.t.ai_spend[0].outcome, "no_answer");
  assert.equal(dropped.t.ai_spend[0].cost_usd, undefined);
  assert.match(pollReportLine(d), /A step FAILED \(ask Claude\)/);
});

test("an answer that is not JSON, or was cut off, saves nothing and fails", async () => {
  for (const [answer, stop] of [["not json", "stop"], [GOOD, "length"]]) {
    const db = fakeDb({ stories: localSeed() });
    const r = await draftLocalPoll(db, { newsroomId: 1, client: fakeAI(answer, { stop }), now: NOW });
    assert.equal(r.failed, "read answer");
    assert.equal(db.t.games.length, 0);
    assert.equal(db.t.ai_spend[0].outcome, "invalid");
  }
});

test("a save that does not stick fails the run, never a success line", async () => {
  for (const fail of [{ "games:insert": true }, { "games:insert-lost": true }]) {
    const db = fakeDb({ stories: localSeed() }, { fail });
    const r = await draftLocalPoll(db, { newsroomId: 1, client: fakeAI(), now: NOW });
    assert.equal(r.failed, "save poll");
    assert.equal(r.drafted, null);
    assert.equal(db.t.ai_spend[0].outcome, "write_failed");
    assert.doesNotMatch(pollReportLine(r), /Drafted/);
    assert.match(pollReportLine(r), /A step FAILED \(save poll\)/);
  }
});

test("a failed read or booking stops the run before Claude, saying so", async () => {
  for (const [fail, step] of [[{ "stories:select": true }, "read stories"], [{ "games:select": true }, "read existing poll"], [{ "ai_spend:insert": true }, "book spend"]]) {
    const ai = fakeAI();
    const r = await draftLocalPoll(fakeDb({ stories: localSeed() }, { fail }), { newsroomId: 1, client: ai, now: NOW });
    assert.equal(r.failed, step);
    assert.equal(ai.requests.length, 0);
  }
});

test("no key or no database: the step is off and calls nothing", async () => {
  assert.equal((await draftLocalPoll(null, { newsroomId: 1, client: fakeAI() })).off, "no database (dry run)");
  const r = await draftLocalPoll(fakeDb(), { newsroomId: 1, client: null });
  assert.equal(r.off, "no ANTHROPIC_API_KEY is set");
  assert.equal(pollReportLine(r), "Local poll: not run (no ANTHROPIC_API_KEY is set).");
});

test("nothing returned or reported carries story text or the AI's poll", async () => {
  const db = fakeDb({ stories: localSeed() });
  const r = await draftLocalPoll(db, { newsroomId: 1, client: fakeAI(), now: NOW });
  const out = JSON.stringify(r) + pollReportLine(r);
  assert.ok(!out.includes(SECRET));
  assert.ok(!out.includes("QUESTION-TEXT"));
  assert.ok(!out.includes("Only with a public vote"));
  assert.ok(buildPollPrompt(localSeed()[0]).includes(SECRET), "the prompt itself does carry the text");
});

test("topLocalStory skips a hidden story even when it scores highest (PP-56)", async () => {
  const db = fakeDb({ stories: [story("shown", { attention: 10 }), story("gone", { attention: 99 })].map((s) => (s.guid === "gone" ? { ...s, hidden_at: "2026-12-08T09:00:00Z" } : s)) });
  assert.equal((await topLocalStory(db, NOW)).guid, "shown");
});

test("a booking that fails with an empty or missing message still stops the call, so the AI is never asked", async () => {
  for (const message of ["", undefined]) {
    const db = fakeDb({ stories: localSeed() }, { fail: { "ai_spend:insert": message === undefined ? true : message } });
    if (message === undefined) {
      const run = db.from;
      db.from = (table) => { const b = run(table); if (table !== "ai_spend") return b; const ins = b.insert; b.insert = (rows) => { const q = ins(rows); const sel = q.select.bind(q); q.select = (...a) => { const p = sel(...a); return { then: (ok, no) => p.then((r) => ok(r.error ? { data: null, error: {} } : r), no) }; }; return q; }; return b; };
    }
    const ai = fakeAI();
    const r = await draftLocalPoll(db, { newsroomId: 1, client: ai, now: NOW });
    assert.equal(ai.requests.length, 0);
    assert.match(r.failed, /book spend/);
  }
});

test("two newsrooms: each gets its own draft, a second run the same day adds none, and each pays from its own budget (PP-137)", async () => {
  const db = fakeDb({ stories: localSeed() });
  const ai = fakeAI();
  const one = await draftLocalPoll(db, { newsroomId: 1, client: ai, now: NOW });
  const two = await draftLocalPoll(db, { newsroomId: 2, client: ai, now: NOW });
  assert.equal(one.failed, null, one.errors.join("; "));
  assert.equal(two.failed, null, two.errors.join("; "));
  assert.ok(one.drafted && two.drafted, "both newsrooms drafted");
  assert.notEqual(one.drafted.id, two.drafted.id);
  assert.deepEqual(db.t.games.map((g) => g.newsroom_id).sort(), [1, 2], "each draft names its own newsroom");
  const calls = ai.requests.length;
  const again = await draftLocalPoll(db, { newsroomId: 2, client: ai, now: NOW });
  assert.ok(again.already, "newsroom 2 already has today's");
  assert.equal(ai.requests.length, calls, "no new call");
  assert.equal(db.t.games.length, 2, "a second run adds none");
  assert.deepEqual([...new Set(db.t.ai_spend.map((r) => r.newsroom_id))].sort(), [1, 2], "each newsroom's call is booked to its own budget");
});

test("a run that names no newsroom fails and saves nothing (PP-137)", async () => {
  const db = fakeDb({ stories: localSeed() });
  const ai = fakeAI();
  const r = await draftLocalPoll(db, { client: ai, now: NOW });
  assert.ok(r.failed);
  assert.match(r.errors.join(" "), /no newsroom was named/);
  assert.equal(ai.requests.length, 0);
  assert.equal(db.t.games.length + db.t.ai_spend.length, 0);
});
