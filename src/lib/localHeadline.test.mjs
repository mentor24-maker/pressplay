import { test } from "node:test";
import assert from "node:assert/strict";
import Anthropic from "@anthropic-ai/sdk";
import {
  draftLocalHeadline, readHeadlines, findWord, trimWord, SMALL_WORDS, headlineReportLine, headlineItemLines, buildHeadlinePrompt, headlineWorstCaseCost,
  HEADLINE_SCHEMA, SPEND_PURPOSE, HEADLINE_FORMAT, HEADLINE_TITLE, MAX_STORIES, BLANK,
} from "./localHeadline.js";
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
// Every headline holds the word "Council", and the secret, so a leak shows.
const story = (guid, { category = "loc", hoursAgo = 2, attention = 50, source = "The Denver Post" } = {}) => ({
  id: sid++, guid, category, source, attention,
  title: `Denver City Council delays ${guid} vote ${SECRET}`, snippet: `Snippet ${guid}`,
  url: `https://www.denverpost.com/2026/12/09/${guid}/`,
  published_at: new Date(NOW - hoursAgo * 36e5).toISOString(),
});

const localSeed = () => [
  story("l1", { attention: 90 }), story("l2", { attention: 80 }), story("l3", { attention: 70 }), story("l4", { attention: 60 }),
];

const item = (guid, extra = {}) => ({ story_guid: guid, answer: "Council", wrong: ["Board", "Mayor", "Court"], ...extra });
const GOOD = { items: [item("l1"), item("l2"), item("l3"), item("l4")] };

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

test("a run saves one draft headline quiz whose headline, link and source come from the database", async () => {
  const db = fakeDb({ stories: [...localSeed(), story("t1", { category: "top", attention: 99 })] });
  const ai = fakeAI({ items: [item("l1", { headline: "Fake", url: "https://evil.example/", source: "Fake Outlet" }), item("l2"), item("l3"), item("l4")] });
  const r = await draftLocalHeadline(db, { newsroomId: 1, client: ai, now: NOW });
  assert.equal(r.failed, null, r.errors.join("; "));
  assert.equal(db.t.games.length, 1);
  const [g] = db.t.games;
  assert.equal(g.type, "quiz");
  assert.equal(g.status, "draft");
  assert.equal(g.created_by, "ai");
  assert.equal(g.payload.local, true);
  assert.equal(g.payload.format, HEADLINE_FORMAT);
  assert.equal(g.payload.title, HEADLINE_TITLE);
  assert.equal(g.payload.items.length, 4);
  assert.equal(g.story_id, db.t.stories.find((s) => s.guid === "l1").id);
  for (const it of g.payload.items) {
    const s = db.t.stories.find((x) => x.guid === it.story_guid);
    assert.equal(s.category, "loc");
    assert.equal(it.headline, s.title, "the headline is the stored one, never the AI's");
    assert.equal(it.url, s.url, "the link is the story's own, never the AI's");
    assert.equal(it.source, s.source);
    assert.equal(it.answer, "Council");
    assert.deepEqual(it.wrong, ["Board", "Mayor", "Court"]);
    assert.equal(it.blanked, s.title.replace("Council", BLANK));
  }
  assert.deepEqual(r.drafted, { id: g.id, items: 4 });

  // The request: guid and headline only, the structured shape, no top story.
  const [req] = ai.requests;
  assert.equal(req.model, MODEL);
  assert.deepEqual(req.output_config.format.schema, HEADLINE_SCHEMA);
  assert.equal(req.output_config.format.type, "json_schema");
  const sent = req.messages[0].content;
  assert.ok(sent.includes("Guid: l1"));
  assert.ok(!sent.includes("Guid: t1"));
  assert.ok(!sent.includes("Snippet"), "the snippet is never sent");

  // Spend: booked under its own purpose, then settled at the real cost.
  const [spend] = db.t.ai_spend;
  assert.equal(spend.purpose, SPEND_PURPOSE);
  assert.equal(SPEND_PURPOSE, "local_headline");
  assert.equal(spend.outcome, "written");
  assert.equal(spend.cost_usd, costOf({ input_tokens: 600, output_tokens: 500 }));
  assert.match(headlineReportLine(r), /^Local headline: drafted game \d+, 4 items; \$0\.00 of \$10\.00 spent this month\.$/);
});

test("only loc stories from the last 48 hours are sent, highest score first, at most ten", async () => {
  const many = Array.from({ length: 14 }, (_, i) => story(`m${i}`, { attention: i }));
  const db = fakeDb({ stories: [...many, story("old", { hoursAgo: 49, attention: 100 }), story("future", { hoursAgo: -3, attention: 100 })] });
  const ai = fakeAI({ items: [item("m13"), item("m12"), item("m11")] });
  const r = await draftLocalHeadline(db, { newsroomId: 1, client: ai, now: NOW });
  assert.equal(r.failed, null, r.errors.join("; "));
  assert.equal(r.stories, MAX_STORIES);
  const sent = [...ai.requests[0].messages[0].content.matchAll(/Guid: (\S+)/g)].map((m) => m[1]);
  assert.deepEqual(sent, ["m13", "m12", "m11", "m10", "m9", "m8", "m7", "m6", "m5", "m4"]);
});

test("an item whose hidden word is not in the stored headline is dropped", () => {
  const stories = localSeed();
  const { items, dropped } = readHeadlines({
    items: [
      item("l1", { answer: "Commission" }), // not in the headline at all
      item("l2", { answer: "Counc" }), // only part of a word
      item("l3", { answer: "council" }), // a different case is the same word; kept as the headline spells it
      item("l4"),
    ],
  }, stories);
  assert.equal(dropped, 2);
  assert.deepEqual(items.map((x) => x.story_guid), ["l3", "l4"]);
  assert.equal(items[0].answer, "Council");
});

test("an item naming a story guid that was not sent is dropped", () => {
  const { items, dropped } = readHeadlines({ items: [item("not-sent"), item("l1")] }, localSeed());
  assert.equal(dropped, 1);
  assert.deepEqual(items.map((x) => x.story_guid), ["l1"]);
});

test("an answer that appears twice in the headline is dropped, so the puzzle never shows its own answer", () => {
  const stories = [
    { ...story("a1"), title: "Aurora council OKs Aurora budget" },
    { ...story("a2"), title: "AURORA council OKs aurora budget" }, // the same word in another case is still a repeat
    { ...story("a3"), title: "Aurora council OKs new budget" }, // once only: kept
  ];
  const wrong = ["Denver", "Boulder", "Lakewood"];
  const { items, dropped } = readHeadlines({
    items: [item("a1", { answer: "Aurora", wrong }), item("a2", { answer: "Aurora", wrong }), item("a3", { answer: "Aurora", wrong })],
  }, stories);
  assert.equal(dropped, 2);
  assert.deepEqual(items.map((x) => x.story_guid), ["a3"]);
  assert.equal(items[0].blanked, "_____ council OKs new budget");
});

test("an answer that also shows inside a longer word in the headline is dropped", () => {
  const stories = [
    { ...story("f1"), title: "Firefighters battle fire in Evergreen" },
    { ...story("f2"), title: "Wildfire near Boulder: fire crews hold line" },
    { ...story("f3"), title: "Aurora council OKs Auroran budget" },
    { ...story("f4"), title: "Crews battle fire in Evergreen" }, // once only: kept
  ];
  const { items, dropped } = readHeadlines({
    items: [
      item("f1", { answer: "fire", wrong: ["flood", "storm", "drought"] }),
      item("f2", { answer: "fire", wrong: ["flood", "storm", "drought"] }),
      item("f3", { answer: "Aurora", wrong: ["Denver", "Boulder", "Lakewood"] }),
      item("f4", { answer: "fire", wrong: ["flood", "storm", "drought"] }),
    ],
  }, stories);
  assert.equal(dropped, 3);
  assert.deepEqual(items.map((x) => x.story_guid), ["f4"]);
  assert.equal(items[0].blanked, "Crews battle _____ in Evergreen");
});

test("punctuation is trimmed from the answer and the wrong words, so only the word is blanked and no option stands out", () => {
  const stories = [{ ...story("p1"), title: "Denver: Broncos beat Raiders 24-10" }];
  const { items, dropped } = readHeadlines({
    items: [item("p1", { answer: "Denver:", wrong: ["Aurora,", "\"Boulder\"", "Golden!"] })],
  }, stories);
  assert.equal(dropped, 0);
  assert.equal(items[0].answer, "Denver");
  assert.equal(items[0].blanked, "_____: Broncos beat Raiders 24-10", "the colon stays in the headline, outside the blank");
  assert.deepEqual(items[0].wrong, ["Aurora", "Boulder", "Golden"]);
  assert.equal(trimWord("  'Broncos' "), "Broncos");
  assert.equal(trimWord("24-10"), "24-10", "punctuation inside a word is kept");
});

test("a wrong word that is the answer with punctuation added counts as the same word, and is dropped", () => {
  const stories = [{ ...story("b1"), title: "Broncos beat Raiders in overtime" }];
  const { items, dropped } = readHeadlines({
    items: [
      item("b1", { answer: "Broncos", wrong: ["Broncos'", "Chiefs", "Chargers"] }),
      item("b1", { answer: "Broncos", wrong: ["Chiefs", "chiefs.", "Chargers"] }),
    ],
  }, stories);
  assert.equal(dropped, 2);
  assert.deepEqual(items, []);
});

test("a wrong word already visible in the headline is dropped", () => {
  const stories = [
    { ...story("w1"), title: "Broncos beat Raiders 24-10" },
    { ...story("w2"), title: "Broncos beat Raiders 24-10 in overtime" },
  ];
  const { items, dropped } = readHeadlines({
    items: [
      item("w1", { answer: "24", wrong: ["10", "17", "31"] }), // "10" is in the headline
      item("w2", { answer: "Broncos", wrong: ["Raiders", "Chiefs", "Chargers"] }), // "Raiders" is in the headline
    ],
  }, stories);
  assert.equal(dropped, 2);
  assert.deepEqual(items, []);
});

test("a small word like the, of or to is never kept as the answer", () => {
  const stories = [
    { ...story("s1"), title: "Denver approves the budget" },
    { ...story("s2"), title: "Denver votes to raise fares" },
    { ...story("s3"), title: "Mayor of Denver signs budget" },
    { ...story("s4"), title: "Denver approves the budget" },
  ];
  const wrong = ["Boulder", "Aurora", "Golden"];
  const { items, dropped } = readHeadlines({
    items: [
      item("s1", { answer: "The", wrong: ["a", "its", "his"] }),
      item("s2", { answer: "to", wrong: ["not", "and", "or"] }),
      item("s3", { answer: "of", wrong: ["in", "for", "at"] }),
      item("s4", { answer: "Denver", wrong }),
    ],
  }, stories);
  assert.equal(dropped, 3);
  assert.deepEqual(items.map((x) => x.story_guid), ["s4"]);
  assert.ok(SMALL_WORDS.has("the") && SMALL_WORDS.has("a") && SMALL_WORDS.has("of") && SMALL_WORDS.has("to") && SMALL_WORDS.has("in"),
    "every small word the prompt names is checked");
});

test("readHeadlines drops bad wrong words and repeats, and keeps at most five", () => {
  const stories = [...localSeed(), story("l5"), story("l6"), story("l7")];
  const { items, dropped } = readHeadlines({
    items: [
      item("l1", { wrong: ["Board", "Mayor"] }), // two wrong words
      item("l1", { wrong: ["Board", "Mayor", "council"] }), // a wrong word is the answer
      item("l1", { wrong: ["Board", "Board", "Court"] }), // two wrong words the same
      item("l1", { wrong: ["Board", "City Hall", "Court"] }), // not one word
      item("l1", { answer: "City Council" }), // the answer is not one word
      { story_guid: "l2" }, // missing fields
      item("l1"), item("l1"), // the same story twice: the second is dropped
      item("l2"), item("l3"), item("l4"), item("l5"), item("l6"), item("l7"), // l6 and l7 are past five
    ],
  }, stories);
  assert.equal(items.length, 5);
  assert.equal(dropped, 7, "good items past the fifth are left out, not counted as dropped");
  assert.deepEqual(items.map((x) => x.story_guid), ["l1", "l2", "l3", "l4", "l5"]);
  assert.deepEqual(readHeadlines(null, stories), { items: [], dropped: 0 });
});

test("findWord matches whole words only, ignoring case, and treats punctuation as a boundary", () => {
  assert.deepEqual(findWord("Denver's RTD fare (free) plan", "Denver"), { index: 0, match: "Denver", count: 1 });
  assert.deepEqual(findWord("Denver's RTD fare (free) plan", "free"), { index: 19, match: "free", count: 1 });
  assert.equal(findWord("Aurora approves 2027 budget", "Auror"), null);
  assert.deepEqual(findWord("Aurora approves 2027 budget", "2027"), { index: 16, match: "2027", count: 1 });
  assert.deepEqual(findWord("Aurora council OKs aurora budget", "AURORA"), { index: 0, match: "Aurora", count: 2 });
  assert.equal(findWord("Aurora approves budget", "a.prove"), null, "the word is matched literally, never as a pattern");
  assert.equal(findWord("Aurora approves budget", ""), null);
});

test("fewer than three good items: nothing is written to games, and the run says so", async () => {
  const db = fakeDb({ stories: localSeed() });
  const ai = fakeAI({ items: [item("l1"), item("l2"), item("not-sent"), item("l3", { answer: "Commission" })] });
  const r = await draftLocalHeadline(db, { newsroomId: 1, client: ai, now: NOW });
  assert.equal(r.failed, null);
  assert.equal(db.t.games.length, 0);
  assert.equal(db.calls.filter((c) => c.table === "games" && c.op === "insert").length, 0);
  assert.equal(r.drafted, null);
  assert.deepEqual(r.items, []);
  assert.equal(r.dropped, 2);
  assert.equal(db.t.ai_spend[0].outcome, "invalid");
  assert.match(headlineReportLine(r), /nothing saved, only 2 good item\(s\) came back \(2 dropped\), 3 needed/);
});

test("a dry run asks Claude and returns the items, but writes nothing to games", async () => {
  const db = fakeDb({ stories: localSeed() });
  const ai = fakeAI();
  const r = await draftLocalHeadline(db, { newsroomId: 1, client: ai, now: NOW, dryRun: true });
  assert.equal(r.failed, null, r.errors.join("; "));
  assert.equal(ai.requests.length, 1);
  assert.equal(db.t.games.length, 0);
  assert.equal(db.calls.filter((c) => c.table === "games" && c.op !== "select").length, 0);
  assert.equal(r.items.length, 4);
  assert.equal(r.drafted, null);
  assert.equal(db.t.ai_spend[0].outcome, "proposed");
  assert.match(headlineReportLine(r), /^Local headline: 4 items drafted, nothing saved \(dry run\); \$0\.00 of \$10\.00 spent this month\.$/);
  const lines = headlineItemLines(r);
  assert.equal(lines.length, 8);
  assert.ok(lines[0].includes(BLANK));
  assert.match(lines[1], /answer: Council {3}wrong: Board, Mayor, Court {3}source: The Denver Post/);
});

test("a second run the same Mountain-time day stops before calling Claude", async () => {
  const db = fakeDb({ stories: localSeed() });
  const ai = fakeAI();
  await draftLocalHeadline(db, { newsroomId: 1, client: ai, now: NOW });
  const spentBefore = db.t.ai_spend.length;
  const later = NOW + 10 * 36e5; // 9 PM Mountain, 4 AM UTC the next day: still the same Mountain day
  const again = await draftLocalHeadline(fakeDbFrom(db, later), { newsroomId: 1, client: ai, now: later });
  assert.equal(again.failed, null);
  assert.equal(again.already, db.t.games[0].id);
  assert.equal(ai.requests.length, 1);
  assert.equal(db.t.games.length, 1);
  assert.equal(db.t.ai_spend.length, spentBefore);
  assert.match(headlineReportLine(again), /already drafted/);

  const tomorrow = NOW + 14 * 36e5; // 1 AM Mountain the next day
  const next = await draftLocalHeadline(fakeDbFrom(db, tomorrow), { newsroomId: 1, client: ai, now: tomorrow });
  assert.ok(next.drafted, "the next Mountain-time day drafts again");
});

test("the headline game and the Know Your City quiz do not block each other on the same day", async () => {
  const db = fakeDb({ stories: localSeed() });
  const headline = await draftLocalHeadline(db, { newsroomId: 1, client: fakeAI(), now: NOW });
  assert.ok(headline.drafted);
  const quizAnswer = { questions: ["l1", "l2", "l3"].map((g) => ({ question: `About ${g}?`, options: ["A", "B", "C"], answer: 0, explanation: "Because.", story_guid: g })) };
  const quiz = await draftLocalQuiz(db, { newsroomId: 1, client: fakeAI(quizAnswer), now: NOW + 36e5 });
  assert.equal(quiz.already, null, "a headline game is not today's Know Your City quiz");
  assert.ok(quiz.drafted);
  const again = await draftLocalHeadline(db, { newsroomId: 1, client: fakeAI(), now: NOW + 2 * 36e5 });
  assert.equal(again.already, headline.drafted.id, "and a Know Your City quiz is not today's headline game");
});

test("fewer than three local stories: Claude is not asked and nothing is booked", async () => {
  const db = fakeDb({ stories: [story("l1"), story("l2"), story("t1", { category: "top" })] });
  const ai = fakeAI();
  const r = await draftLocalHeadline(db, { newsroomId: 1, client: ai, now: NOW });
  assert.equal(r.failed, null);
  assert.equal(ai.requests.length, 0);
  assert.equal(db.t.ai_spend.length, 0);
  assert.match(headlineReportLine(r), /only 2 local story/);
});

test("over the $10 cap: the booking is cancelled, Claude is not called, and it says so", async () => {
  const db = fakeDb({ stories: localSeed(), ai_spend: [{ id: 1, newsroom_id: 1, month: "2026-12", purpose: "fact_sheet", reserved_usd: 9.99, cost_usd: 9.999, outcome: "written" }] });
  const ai = fakeAI();
  const r = await draftLocalHeadline(db, { newsroomId: 1, client: ai, now: NOW });
  assert.equal(ai.requests.length, 0);
  assert.equal(db.t.games.length, 0);
  assert.ok(r.capped);
  assert.equal(db.t.ai_spend[1].outcome, "over_cap");
  assert.equal(db.t.ai_spend[1].cost_usd, 0);
  assert.match(headlineReportLine(r), /STOPPED, the monthly cap is reached \(\$10\.00 of \$10\.00/);
});

test("the booking is written before Claude is asked, at the worst case", async () => {
  const db = fakeDb({ stories: localSeed() });
  let bookedFirst = null;
  const ai = fakeAI();
  const create = ai.messages.create;
  ai.messages.create = (p, o) => { bookedFirst = db.t.ai_spend.length === 1 && db.t.ai_spend[0].outcome === "booked"; return create(p, o); };
  await draftLocalHeadline(db, { newsroomId: 1, client: ai, now: NOW });
  assert.equal(bookedFirst, true);
  assert.ok(headlineWorstCaseCost(localSeed()) > costOf({ input_tokens: 600, output_tokens: 500 }));
  assert.ok(headlineWorstCaseCost(localSeed()) < MONTHLY_CAP_USD);
});

test("a refused call is not charged and fails the run; a dropped call keeps its worst case", async () => {
  const refused = fakeDb({ stories: localSeed() });
  const err = new Anthropic.APIError(529, { message: "overloaded" }, "overloaded", new Headers());
  const r = await draftLocalHeadline(refused, { newsroomId: 1, client: fakeAI(GOOD, { throws: err }), now: NOW });
  assert.equal(r.failed, "ask Claude");
  assert.equal(refused.t.ai_spend[0].outcome, "api_error");
  assert.equal(refused.t.ai_spend[0].cost_usd, 0);

  const dropped = fakeDb({ stories: localSeed() });
  const d = await draftLocalHeadline(dropped, { newsroomId: 1, client: fakeAI(GOOD, { throws: new Error("socket hang up") }), now: NOW });
  assert.equal(d.failed, "ask Claude");
  assert.equal(dropped.t.ai_spend[0].outcome, "no_answer");
  assert.equal(dropped.t.ai_spend[0].cost_usd, undefined);
  assert.match(headlineReportLine(d), /A step FAILED \(ask Claude\)/);
});

test("an answer that is not JSON, or was cut off, saves nothing and fails", async () => {
  for (const [answer, stop] of [["not json", "stop"], [GOOD, "length"]]) {
    const db = fakeDb({ stories: localSeed() });
    const r = await draftLocalHeadline(db, { newsroomId: 1, client: fakeAI(answer, { stop }), now: NOW });
    assert.equal(r.failed, "read answer");
    assert.equal(db.t.games.length, 0);
    assert.equal(db.t.ai_spend[0].outcome, "invalid");
  }
});

test("a save that does not stick fails the run, never a success line", async () => {
  for (const fail of [{ "games:insert": true }, { "games:insert-lost": true }]) {
    const db = fakeDb({ stories: localSeed() }, { fail });
    const r = await draftLocalHeadline(db, { newsroomId: 1, client: fakeAI(), now: NOW });
    assert.equal(r.failed, "save game");
    assert.equal(r.drafted, null);
    assert.equal(db.t.ai_spend[0].outcome, "write_failed");
    assert.doesNotMatch(headlineReportLine(r), /drafted game/);
  }
});

test("a failed read or booking stops the run before Claude, saying which step", async () => {
  for (const [fail, step] of [[{ "games:select": true }, "read today's game"], [{ "stories:select": true }, "read stories"], [{ "ai_spend:insert": true }, "book spend"]]) {
    const ai = fakeAI();
    const r = await draftLocalHeadline(fakeDb({ stories: localSeed() }, { fail }), { newsroomId: 1, client: ai, now: NOW });
    assert.equal(r.failed, step);
    assert.equal(ai.requests.length, 0);
    assert.match(headlineReportLine(r), new RegExp(`A step FAILED \\(${step}\\)`));
  }
});

test("no key or no database: the step is off and calls nothing", async () => {
  assert.equal((await draftLocalHeadline(null, { newsroomId: 1, client: fakeAI() })).off, "no database (no Supabase keys are set)");
  const r = await draftLocalHeadline(fakeDb(), { newsroomId: 1, client: null });
  assert.equal(r.off, "no ANTHROPIC_API_KEY is set");
  assert.equal(headlineReportLine(r), "Local headline: not run (no ANTHROPIC_API_KEY is set).");
});

test("error lines and the summary line never carry story text or the AI's reply", async () => {
  const db = fakeDb({ stories: localSeed() }, { fail: { "games:insert": true } });
  const r = await draftLocalHeadline(db, { newsroomId: 1, client: fakeAI(), now: NOW });
  const out = r.errors.join("\n") + headlineReportLine(r);
  assert.ok(r.errors.length > 0);
  assert.ok(!out.includes(SECRET));
  assert.ok(!out.includes("Council") && !out.includes("Mayor"));
  assert.ok(buildHeadlinePrompt(localSeed()).includes(SECRET), "the prompt itself does carry the headline");
});

test("two newsrooms: each gets its own draft, a second run the same day adds none, and each pays from its own budget (PP-137)", async () => {
  const db = fakeDb({ stories: localSeed() });
  const ai = fakeAI();
  const one = await draftLocalHeadline(db, { newsroomId: 1, client: ai, now: NOW });
  const two = await draftLocalHeadline(db, { newsroomId: 2, client: ai, now: NOW });
  assert.equal(one.failed, null, one.errors.join("; "));
  assert.equal(two.failed, null, two.errors.join("; "));
  assert.ok(one.drafted && two.drafted, "both newsrooms drafted");
  assert.notEqual(one.drafted.id, two.drafted.id);
  assert.deepEqual(db.t.games.map((g) => g.newsroom_id).sort(), [1, 2], "each draft names its own newsroom");
  const calls = ai.requests.length;
  const again = await draftLocalHeadline(db, { newsroomId: 2, client: ai, now: NOW });
  assert.ok(again.already, "newsroom 2 already has today's");
  assert.equal(ai.requests.length, calls, "no new call");
  assert.equal(db.t.games.length, 2, "a second run adds none");
  assert.deepEqual([...new Set(db.t.ai_spend.map((r) => r.newsroom_id))].sort(), [1, 2], "each newsroom's call is booked to its own budget");
});

test("a run that names no newsroom fails and saves nothing (PP-137)", async () => {
  const db = fakeDb({ stories: localSeed() });
  const ai = fakeAI();
  const r = await draftLocalHeadline(db, { client: ai, now: NOW });
  assert.ok(r.failed);
  assert.match(r.errors.join(" "), /no newsroom was named/);
  assert.equal(ai.requests.length, 0);
  assert.equal(db.t.games.length + db.t.ai_spend.length, 0);
});
