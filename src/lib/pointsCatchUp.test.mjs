// The daily points catch-up (PP-109).
import { test } from "node:test";
import assert from "node:assert/strict";
import { runCatchUp, catchUp, reportLine, cursorOf, fitReport, readLastRun, CATCH_UP_NAME } from "./pointsCatchUp.js";
import { runRow, outcomeLabel } from "./drafterRuns.js";
import { questionKey } from "./questionKey.js";

const pid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const RULES = [
  { key: "correct_answer", label: "r", points: 10, enabled: true },
  { key: "finish_round", label: "f", points: 5, enabled: true },
  { key: "perfect_round", label: "p", points: 20, enabled: true },
  { key: "correct_prediction", label: "c", points: 20, enabled: true },
  { key: "streak_week", label: "s", points: 25, enabled: true },
];
const game = { id: 1, type: "quiz", status: "published", published_at: "2026-12-27T14:00:00Z",
  payload: { local: true, questions: Array.from({ length: 5 }, (_, i) => ({ question: `Q${i}?`, options: ["a", "b"], answer: 1, explanation: "" })) } };
const answersFor = (n, rights = 5) => Array.from({ length: 5 }, (_, i) => ({
  player_id: pid(n), game_id: 1, question: questionKey(`Q${i}?`, ["a", "b"]), choice: i < rights ? 1 : 0, created_at: `2026-12-27T15:0${i}:00Z`,
}));

/** An in-memory database: filters, ordering, paging, the add_point_events function and the run records. */
function memDb({ answers = [], failRead = null, failRecord = false } = {}) {
  const t = { game_answers: answers.map((a, i) => ({ id: i + 1, ...a })), games: [game], game_rules: RULES, point_events: [], drafter_runs: [] };
  const from = (table) => {
    let rows = t[table]; let cols = "*"; let lim = Infinity; let range = null; let del = false; let ins = null;
    const q = {
      select: (c) => { cols = String(c); return q; },
      eq: (k, v) => { rows = rows.filter((r) => r[k] === v); return q; },
      in: (k, v) => { rows = rows.filter((r) => v.includes(r[k])); return q; },
      gt: (k, v) => { rows = rows.filter((r) => r[k] > v); return q; },
      gte: (k, v) => { rows = rows.filter((r) => String(r[k]) >= String(v)); return q; },
      lt: (k, v) => { rows = rows.filter((r) => String(r[k]) < String(v)); return q; },
      not: (k) => { rows = rows.filter((r) => r[k] != null); return q; },
      order: (k, o) => { rows = [...rows].sort((a, b) => (a[k] > b[k] ? 1 : a[k] < b[k] ? -1 : 0) * (o?.ascending === false ? -1 : 1)); return q; },
      limit: (n) => { lim = n; return q; },
      range: (a, b) => { range = [a, b]; return q; },
      insert: (row) => { ins = row; return q; },
      delete: () => { del = true; return q; },
      then: (resolve) => {
        if (failRead && table === failRead) return resolve({ data: null, error: { message: `${table} is unreadable` } });
        if (ins) { if (failRecord) return resolve({ error: { message: "no insert" } }); t[table].push(ins); return resolve({ error: null }); }
        if (del) { t[table] = t[table].filter((r) => !rows.includes(r)); return resolve({ error: null }); }
        let out = range ? rows.slice(range[0], range[1] + 1) : rows.slice(0, lim);
        if (!cols.includes("*")) { const names = cols.split(","); out = out.map((r) => Object.fromEntries(names.map((n) => [n, r[n]]))); }
        return resolve({ data: out, error: null });
      },
    };
    return q;
  };
  const rpc = async (name, args) => {
    let added = 0;
    for (const a of args.p_awards) if (!t.point_events.some((e) => e.award_key === a.award_key)) { t.point_events.push({ id: t.point_events.length + 1, ...a }); added += 1; }
    return { data: added, error: null };
  };
  return { t, from, rpc };
}

const points = (db) => db.t.point_events.reduce((s, e) => s + e.points, 0);

test("the first run pays past answers by the live rules, and a second run straight after pays nothing", async () => {
  const db = memDb({ answers: [...answersFor(1), ...answersFor(2, 3)] });
  const first = await runCatchUp(db);
  assert.equal(first.ok, true);
  assert.equal(first.players, 2);
  assert.equal(points(db), 75 + 35); // perfect round, and three right of five
  assert.equal(first.points, 110);
  assert.deepEqual(first.byRule.correct_answer, { count: 8, points: 80 });
  const second = await runCatchUp(db);
  assert.equal(second.awards, 0);
  assert.equal(second.points, 0);
  assert.equal(points(db), 110);
});

test("report-only writes nothing, and its numbers match what the real run then pays", async () => {
  const db = memDb({ answers: [...answersFor(1), ...answersFor(2, 3)] });
  const report = await runCatchUp(db, { report: true });
  assert.equal(db.t.point_events.length, 0);
  assert.equal(db.t.drafter_runs.length, 0);
  const real = await runCatchUp(db);
  assert.equal(report.awards, real.awards);
  assert.equal(report.points, real.points);
  assert.deepEqual(report.byRule, real.byRule);
  assert.match(reportLine(report, { report: true }), /^report only, nothing written: would pay 110 points in 11 awards/);
});

test("a run already half paid by live play pays only the difference", async () => {
  const db = memDb({ answers: answersFor(1) });
  db.t.point_events.push({ id: 1, player_id: pid(1), rule_key: "correct_answer", points: 10, day: "2026-12-27", award_key: `correct:1:${questionKey("Q0?", ["a", "b"])}:${pid(1)}` });
  const r = await runCatchUp(db);
  assert.equal(r.awards, 6);
  assert.equal(points(db), 75);
});

test("a run cut short is finished by the next one", async () => {
  const db = memDb({ answers: [1, 2, 3].flatMap((n) => answersFor(n)) });
  let clock = 0;
  const first = await runCatchUp(db, { budgetMs: 25, now: () => (clock += 10) });
  assert.equal(first.partial, true);
  assert.equal(first.ok, true);
  assert.ok(first.players >= 1 && first.players < 3);
  assert.ok(first.next);
  const done = await runCatchUp(db, { after: first.next });
  assert.equal(done.partial, false);
  assert.equal(first.players + done.players, 3);
  assert.equal(points(db), 225);
});

test("the timer's record carries the marker, and the next run reads it", async () => {
  const db2 = memDb({ answers: [1, 2, 3].flatMap((n) => answersFor(n)) });
  const cut = await catchUp(db2, { budgetMs: 0 });
  assert.equal(cut.partial, true);
  assert.equal(db2.t.drafter_runs.at(-1).outcome, "partial");
  assert.equal(db2.t.drafter_runs.at(-1).drafter, CATCH_UP_NAME);
  assert.equal(cursorOf(db2.t.drafter_runs.at(-1).summary), null, "nothing was paid yet: no marker, start again");
  db2.t.drafter_runs.push({ drafter: CATCH_UP_NAME, ran_at: "2099-01-01T00:00:00Z", outcome: "partial", summary: `x next:${pid(1)}` });
  const seen = [];
  await catchUp(db2, { award: async (_db, id) => { seen.push(id); return { ok: true, added: 0, errors: [], byRule: {} }; } });
  assert.deepEqual(seen, [pid(2), pid(3)], "carries on after the marked player");
});

test("a failed read stops the run and is recorded as failed, never as nothing to pay", async () => {
  const db = memDb({ answers: answersFor(1), failRead: "games" });
  const r = await catchUp(db);
  assert.equal(r.ok, false);
  assert.equal(r.failed, true);
  assert.match(r.report, /FAILED/);
  const row = db.t.drafter_runs.at(-1);
  assert.equal(row.outcome, "failed");
  assert.match(row.error, /could not be worked out/);
  assert.equal(outcomeLabel(row.outcome), "FAILED");
  const listing = await runCatchUp(memDb({ answers: answersFor(1), failRead: "game_answers" }));
  assert.equal(listing.failed, true);
  assert.match(listing.errors[0], /could not list the players/);
});

test("a failed run carries on from the last good player next time", async () => {
  const db = memDb({ answers: [1, 2, 3].flatMap((n) => answersFor(n)) });
  const r = await catchUp(db, { award: async (_d, id) => (id === pid(2) ? { error: "boom" } : { ok: true, added: 1, errors: [], byRule: {} }) });
  assert.equal(r.failed, true);
  assert.equal(cursorOf(db.t.drafter_runs.at(-1).summary), pid(1));
});

test("a run that cannot be recorded says so", async () => {
  const db = memDb({ answers: answersFor(1), failRecord: true });
  const r = await catchUp(db);
  assert.equal(r.ok, false);
  assert.match(r.recordError, /could not record this run/);
});

test("no database is a failure, not a quiet success", async () => {
  const r = await catchUp(null);
  assert.equal(r.ok, false);
});

test("a player's answers beyond one page of players are all reached", async () => {
  const many = Array.from({ length: 1005 }, (_, i) => ({ player_id: pid(i + 1), game_id: 1, question: "x", choice: 0, created_at: "2026-12-27T15:00:00Z" }));
  const seen = [];
  const r = await runCatchUp(memDb({ answers: many }), { award: async (_d, id) => { seen.push(id); return { ok: true, added: 0, errors: [] }; } });
  assert.equal(r.players, 1005);
  assert.equal(new Set(seen).size, 1005);
});

test("awards the rules could not make fail the run, and are shown", async () => {
  const r = await runCatchUp(memDb({ answers: answersFor(1) }), { award: async () => ({ ok: true, added: 0, errors: ["an award needs a player"] }) });
  assert.equal(r.failed, true);
  assert.equal(r.errors[0], "an award needs a player");
});

test("the record: partial outcome, wording, and a marker that survives the 300-character cut", () => {
  assert.equal(runRow(CATCH_UP_NAME, { ok: true, partial: true, report: "r", errors: [] }).outcome, "partial");
  assert.equal(outcomeLabel("partial"), "ran, more to do next run");
  const line = `${"x".repeat(400)} next:${pid(7)}`;
  const fit = fitReport(line);
  assert.ok(fit.length <= 300);
  assert.equal(cursorOf(fit), pid(7));
  assert.equal(cursorOf("no marker"), null);
  assert.equal(cursorOf("next:not-an-id-at-all-not-an-id-at-all-xx"), null);
});

test("readLastRun reads the newest record and reports a read failure", async () => {
  const db = memDb();
  db.t.drafter_runs.push({ drafter: CATCH_UP_NAME, ran_at: "2026-12-26T07:30:00Z", outcome: "ok", summary: "old" }, { drafter: CATCH_UP_NAME, ran_at: "2026-12-27T07:30:00Z", outcome: "ok", summary: "new" }, { drafter: "local-quiz", ran_at: "2026-12-28T07:30:00Z", outcome: "ok", summary: "other" });
  assert.equal((await readLastRun(db)).row.summary, "new");
  assert.ok((await readLastRun(memDb({ failRead: "drafter_runs" }))).error);
});
