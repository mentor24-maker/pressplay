// The daily points catch-up (PP-109).
import { test } from "node:test";
import assert from "node:assert/strict";
import { runCatchUp, catchUp, reportLine, cursorOf, fitReport, readLastRun, cursorFromRows, CATCH_UP_NAME, UNREADABLE_PREFIX, MAX_FAILURES_IN_A_ROW } from "./pointsCatchUp.js";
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
  const t = { game_answers: answers.map((a, i) => ({ id: i + 1, ...a })), games: [game], game_rules: RULES, point_events: [], drafter_runs: [],
    game_badges: [{ key: "first_round", name: "First Round", description: "", picture: "first-round", measure: "rounds_finished", target: 1, game: null, status: "active" }], player_badges: [] };
  const from = (table) => {
    let rows = t[table]; let cols = "*"; let lim = Infinity; let range = null; let del = false; let ins = null; let ups = null;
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
      upsert: (list) => { ups = list; return q; },
      then: (resolve) => {
        if (failRead && table === failRead) return resolve({ data: null, error: { message: `${table} is unreadable` } });
        if (ups) {
          const added = ups.filter((u) => !t[table].some((r) => r.player_id === u.player_id && r.badge_key === u.badge_key));
          for (const u of added) t[table].push({ ...u, earned_at: "2026-12-29T00:00:00Z" });
          return resolve({ data: added, error: null });
        }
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
  assert.ok(first.players + done.players >= 3, "every player was reached");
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
  assert.deepEqual(seen, [pid(2), pid(3), pid(1)], "carries on after the marked player, then back to the start up to the marker");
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

const good = { ok: true, added: 1, errors: [], byRule: {} };
const answersOf = (n) => Array.from({ length: n }, (_, i) => answersFor(i + 1)).flat();

test("one player who cannot be paid does not block the players after them, on this run or the next", async () => {
  const db = memDb({ answers: answersOf(4) });
  const seen = [];
  const award = async (_d, id) => { seen.push(id); return id === pid(2) ? { error: "boom" } : good; };
  const r = await catchUp(db, { award });
  assert.deepEqual(seen, [pid(1), pid(2), pid(3), pid(4)], "players 3 and 4 were still reached");
  assert.equal(r.failed, true);
  assert.equal(r.ok, false);
  assert.equal(r.players, 3);
  assert.equal(db.t.drafter_runs.at(-1).outcome, "failed");
  assert.match(db.t.drafter_runs.at(-1).error, /boom/);
  // A full pass leaves no marker, so the next run tries player 2 again, and still reaches 3 and 4.
  assert.equal(cursorOf(db.t.drafter_runs.at(-1).summary), null);
  seen.length = 0;
  await catchUp(db, { award });
  assert.deepEqual(seen, [pid(1), pid(2), pid(3), pid(4)]);
});

test("failures one after another stop the run, and the next run moves past them instead of starting on the same player", async () => {
  const db = memDb({ answers: answersOf(12) });
  const seen = [];
  const award = async (_d, id) => { seen.push(id); return { error: "database down" }; };
  const first = await catchUp(db, { award });
  assert.equal(first.failed, true);
  assert.equal(seen.length, MAX_FAILURES_IN_A_ROW);
  assert.equal(cursorOf(db.t.drafter_runs.at(-1).summary), pid(MAX_FAILURES_IN_A_ROW));
  seen.length = 0;
  await catchUp(db, { award });
  assert.equal(seen[0], pid(MAX_FAILURES_IN_A_ROW + 1), "the second run starts after the first run's failures");
});

test("award errors are shown as FAILED even when the run also ran out of time, and the marker is kept", async () => {
  const db = memDb({ answers: answersOf(3) });
  let clock = 0;
  const first = await runCatchUp(db, { budgetMs: 25, now: () => (clock += 10), award: async () => ({ ok: true, added: 0, errors: ["an award needs a player"] }) });
  assert.equal(first.partial, true);
  assert.equal(first.failed, true);
  assert.equal(first.ok, false);
  const db2 = memDb({ answers: answersOf(3) });
  let c2 = 0;
  const r = await catchUp(db2, { budgetMs: 25, now: () => (c2 += 10), award: async () => ({ ok: true, added: 0, errors: ["an award needs a player"] }) });
  assert.equal(r.ok, false);
  const row = db2.t.drafter_runs.at(-1);
  assert.equal(row.outcome, "failed");
  assert.match(row.error, /an award needs a player/);
  assert.match(r.report, /FAILED, and out of time/);
  assert.ok(cursorOf(row.summary), "the marker is kept");
});

test("after a failed night the next run goes back to the first player instead of recording an empty success", async () => {
  const db = memDb({ answers: answersOf(5) });
  db.t.drafter_runs.push({ drafter: CATCH_UP_NAME, ran_at: "2026-12-27T07:30:00Z", outcome: "failed", summary: `x next:${pid(5)}` });
  const seen = [];
  const award = async (_d, id) => { seen.push(id); return { error: "database down" }; };
  const r = await catchUp(db, { award });
  assert.deepEqual(seen, [pid(1), pid(2), pid(3), pid(4), pid(5)].slice(0, MAX_FAILURES_IN_A_ROW), "it tried players, not nobody");
  assert.equal(r.failed, true);
  assert.equal(db.t.drafter_runs.at(-1).outcome, "failed");
  // With the database back, the same marker gives a run that checks all five and is ok.
  const db2 = memDb({ answers: answersOf(5) });
  db2.t.drafter_runs.push({ drafter: CATCH_UP_NAME, ran_at: "2026-12-27T07:30:00Z", outcome: "failed", summary: `x next:${pid(5)}` });
  const ok = await catchUp(db2, { award: async () => good });
  assert.equal(ok.ok, true);
  assert.equal(ok.players, 5);
});

test("players before the marker are tried on the next run, each player once", async () => {
  const db = memDb({ answers: answersOf(8) });
  db.t.drafter_runs.push({ drafter: CATCH_UP_NAME, ran_at: "2026-12-27T07:30:00Z", outcome: "failed", summary: `x next:${pid(5)}` });
  const seen = [];
  const r = await catchUp(db, { award: async (_d, id) => { seen.push(id); return good; } });
  assert.deepEqual(seen, [6, 7, 8, 1, 2, 3, 4, 5].map(pid), "after the marker first, then back to the start up to the marker");
  assert.equal(r.players, 8);
  assert.equal(r.ok, true);
});

test("a run cut short in its second half carries on from the last player tried there", async () => {
  const db = memDb({ answers: answersOf(8) });
  db.t.drafter_runs.push({ drafter: CATCH_UP_NAME, ran_at: "2026-12-27T07:30:00Z", outcome: "failed", summary: `x next:${pid(5)}` });
  let clock = 0;
  const seen = [];
  const r = await catchUp(db, { budgetMs: 45, now: () => (clock += 10), award: async (_d, id) => { seen.push(id); return good; } });
  assert.equal(r.partial, true);
  assert.deepEqual(seen.slice(0, 3), [6, 7, 8].map(pid), "the first half was done");
  assert.ok(seen.length > 3, "and it went on into the second half");
  assert.equal(new Set(seen).size, seen.length, "no player twice");
  assert.equal(cursorOf(db.t.drafter_runs.at(-1).summary), seen.at(-1));
  const seen2 = [];
  await catchUp(db, { award: async (_d, id) => { seen2.push(id); return good; } });
  assert.equal(seen2[0], pid(Number(seen.at(-1).slice(-12)) + 1), "the next run carries on after that player");
});

test("a failed player listing keeps the place the run was carrying on from", async () => {
  const db = memDb({ answers: answersOf(3), failRead: "game_answers" });
  db.t.drafter_runs.push({ drafter: CATCH_UP_NAME, ran_at: "2026-12-27T07:30:00Z", outcome: "partial", summary: `x next:${pid(2)}` });
  const r = await catchUp(db);
  assert.equal(r.failed, true);
  assert.equal(cursorOf(db.t.drafter_runs.at(-1).summary), pid(2));
  assert.match(db.t.drafter_runs.at(-1).error, /could not list the players/);
});

test("a failed read of the last run is recorded as failed, and does not wipe out the earlier marker", async () => {
  const db = memDb({ answers: answersOf(3) });
  // Dated from now, not a fixed day: recordRun deletes run records over 30 days old by the real clock,
  // so a fixed date would start failing this test once it is 30 days old.
  const ranAt = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  db.t.drafter_runs.push({ drafter: CATCH_UP_NAME, ran_at: ranAt, outcome: "partial", summary: `x next:${pid(1)}` });
  const real = db.from;
  let readsFail = true;
  db.from = (table) => {
    const q = real(table);
    if (table !== "drafter_runs") return q;
    const then = q.then;
    q.then = (resolve) => (readsFail && !q.isInsert ? resolve({ data: null, error: { message: "runs unreadable" } }) : then(resolve));
    const insert = q.insert; q.insert = (row) => { q.isInsert = true; return insert(row); };
    const del = q.delete; q.delete = () => { q.isInsert = true; return del(); };
    return q;
  };
  const r = await catchUp(db);
  assert.equal(r.ok, false);
  assert.match(r.report, new RegExp(UNREADABLE_PREFIX));
  const row = db.t.drafter_runs.at(-1);
  assert.equal(row.outcome, "failed");
  assert.match(row.error, /runs unreadable/);
  readsFail = false;
  const seen = [];
  await catchUp(db, { award: async (_d, id) => { seen.push(id); return good; } });
  assert.deepEqual(seen, [pid(2), pid(3), pid(1)], "the unreadable record is skipped and the earlier marker still stands");
  assert.equal(cursorFromRows([{ summary: UNREADABLE_PREFIX }]), null);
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
  assert.equal(runRow(CATCH_UP_NAME, { ok: true, partial: true, report: "r", errors: [] }, { newsroomId: 1 }).outcome, "partial");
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

test("the catch-up gives missed badges, reports how many, and gives none on a second run", async () => {
  const db = memDb({ answers: answersFor(1) });
  const first = await runCatchUp(db);
  assert.equal(first.badges, 1);
  assert.equal(db.t.player_badges.length, 1);
  assert.match(reportLine(first), /, gave 1 badge\b/);
  const second = await runCatchUp(db);
  assert.equal(second.badges, 0);
  assert.match(reportLine(second), /, gave 0 badges/);
});

test("report-only catch-up writes no badge and says how many it would give", async () => {
  const db = memDb({ answers: answersFor(1) });
  const r = await runCatchUp(db, { report: true });
  assert.equal(r.badges, 1);
  assert.equal(db.t.player_badges.length, 0);
  assert.equal(db.t.point_events.length, 0);
  assert.match(reportLine(r, { report: true }), /, would give 1 badge\b/);
});

test("a failed badge check never fails the run or the points, and the run says so", async () => {
  const db = memDb({ answers: answersFor(1) });
  db.t.game_badges = null; // the badge table cannot be read
  const quiet = console.error; console.error = () => {};
  let r;
  try { r = await runCatchUp(db); } finally { console.error = quiet; }
  assert.equal(r.ok, true);
  assert.equal(points(db), 75, "50 for five right answers, 5 for finishing, 20 for a perfect round");
  assert.equal(r.badgeFailures, 1);
  assert.match(reportLine(r), /1 badge check failed/);
});
