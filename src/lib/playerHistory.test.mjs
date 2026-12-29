// The points page, the answers page and How Points Work (PP-129).
import { test } from "node:test";
import assert from "node:assert/strict";
import { pointsBreakdown, answerRows, earnableRules, loadRuleSheet, loadAnswers, loadPoints, AWARDS_SHOWN } from "./playerProgress.js";
import { questionKey } from "./questionKey.js";

const P = "11111111-1111-1111-1111-111111111111";
const TODAY = "2026-12-28";
const RULES = {
  correct_answer: { label: "Right answer", points: 10, enabled: true }, finish_round: { label: "Finished a round", points: 5, enabled: true },
  perfect_round: { label: "Perfect round", points: 20, enabled: false }, correct_prediction: { label: "Correct prediction", points: 20, enabled: true },
  streak_week: { label: "Seven days in a row", points: 25, enabled: true },
};
const quiz = (id, extra = {}) => ({ id, type: "quiz", status: "published", published_at: "2026-12-28T14:00:00Z", payload: { local: true, questions: [{ question: "Q0?", options: ["a", "b"], answer: 1, explanation: "", source: "The Paper", url: "https://example.com/s" }, { question: "Q1?", options: ["a", "b"], answer: 0, explanation: "" }] }, ...extra });
const predict = (id, outcome, extra = {}) => ({ id, type: "predict", status: "published", published_at: "2026-12-27T14:00:00Z", payload: { question: "Will it rain?", options: ["Yes", "No"], answer_date: "2026-12-30", ...(outcome === undefined ? {} : { outcome }) }, ...extra });
const k = (q) => questionKey(q, ["a", "b"]);
const pkey = questionKey("Will it rain?", ["Yes", "No"]);
const ev = (id, rule_key, points, game_id, day, extra = {}) => ({ id, rule_key, points, game_id, day, reason: null, staff_id: null, ...extra });

test("a prediction win with a staff id from a deleted game is labelled as a deleted game, not a staff correction", () => {
  const b = pointsBreakdown({ events: [ev(1, "correct_prediction", 20, null, "2026-12-28", { staff_id: "staff-1" })], games: [], rules: RULES });
  assert.equal(b.byGame[0].label, "A game that has since been deleted");
  assert.equal(b.days[0].awards[0].game, "A game that has since been deleted");
});

test("the splits by rule and by game each add up to the total, a correction is a minus with its reason, a deleted game is labelled", () => {
  const events = [
    ev(1, "correct_answer", 10, 1, "2026-12-27"), ev(2, "finish_round", 5, 1, "2026-12-27"), ev(3, "streak_week", 25, null, "2026-12-27"),
    ev(4, "correct_answer", 10, null, "2026-12-26"), ev(5, "correct_prediction", 20, 2, "2026-12-26"),
    ev(6, "correct_prediction", -20, 2, "2026-12-28", { reason: "Result corrected: points taken back", staff_id: P }),
  ];
  const b = pointsBreakdown({ events, games: [quiz(1), predict(2, 0)], rules: RULES });
  assert.equal(b.total, 50);
  assert.equal(b.byRule.reduce((n, r) => n + r.points, 0), 50);
  assert.equal(b.byGame.reduce((n, r) => n + r.points, 0), 50);
  assert.deepEqual(b.byRule.map((r) => r.label), ["Right answer", "Finished a round", "Correct prediction", "Seven days in a row"]);
  assert.ok(b.byGame.some((g) => g.label === "A game that has since been deleted" && g.points === 10));
  assert.ok(b.byGame.some((g) => g.label === "Streak bonuses" && g.points === 25));
  assert.deepEqual(b.days.map((d) => d.day), ["2026-12-28", "2026-12-27", "2026-12-26"]);
  assert.deepEqual(b.days[0], { day: "2026-12-28", points: -20, awards: [{ id: 6, rule: "Correct prediction", game: "What Happens Next?", points: -20, reason: "Result corrected: points taken back" }] });
});

test("only the newest awards are listed, yet each day's number and the totals count every award", () => {
  const events = Array.from({ length: AWARDS_SHOWN + 5 }, (_, i) => ev(i + 1, "correct_answer", 1, 1, "2026-12-20"));
  const b = pointsBreakdown({ events, games: [quiz(1)], rules: RULES });
  assert.equal(b.total, AWARDS_SHOWN + 5);
  assert.equal(b.shown, AWARDS_SHOWN);
  assert.equal(b.days[0].points, AWARDS_SHOWN + 5);
  assert.equal(b.days[0].awards.length, AWARDS_SHOWN);
});

test("an answer shows the right answer and story only because it was answered; an open prediction has no right answer", () => {
  const rows = answerRows({
    today: TODAY,
    games: [quiz(1), predict(2), predict(3, 1, { status: "retired" }), predict(4, undefined, { status: "retired" })],
    answers: [
      { id: 1, game_id: 1, question: k("Q0?"), choice: 0, created_at: "2026-12-28T15:00:00Z" },
      { id: 2, game_id: 2, question: pkey, choice: 0, created_at: "2026-12-28T15:01:00Z" },
      { id: 3, game_id: 1, question: "rewritten", choice: 0, created_at: "2026-12-28T15:02:00Z" },
      { id: 4, game_id: 99, question: k("Q0?"), choice: 0, created_at: "2026-12-28T15:03:00Z" },
      { id: 5, game_id: 4, question: pkey, choice: 1, created_at: "2026-12-28T15:04:00Z" },
    ],
  });
  assert.deepEqual(rows[0], { id: 1, when: "2026-12-28", game: "Know Your City", question: "Q0?", choice: "a", right: "b", result: "wrong", source: "The Paper", url: "https://example.com/s", state: "ok" });
  assert.equal(rows[1].result, "waiting");
  assert.equal(rows[1].right, null);
  assert.equal(rows[2].state, "changed"); assert.equal(rows[2].right, null); assert.equal(rows[2].question, "");
  assert.equal(rows[3].state, "gone"); assert.equal(rows[3].right, null);
  assert.equal(rows[4].result, "closed"); assert.equal(rows[4].right, null);
});

test("how points work lists only switched-on rules, with the points the database holds now", () => {
  const list = earnableRules(RULES);
  assert.deepEqual(list.map((r) => r.key), ["correct_answer", "finish_round", "correct_prediction", "streak_week"]);
  assert.equal(earnableRules({ ...RULES, correct_answer: { ...RULES.correct_answer, points: 12 } })[0].points, 12);
});

test("how points work says so when the rules cannot be read, and never returns built-in numbers", async () => {
  const table = (rows, error = null) => ({ select: () => Promise.resolve({ data: error ? null : rows, error: error ? { message: error } : null }) });
  const db = (rules, levels) => ({ from: (t) => (t === "game_rules" ? rules : levels) });
  assert.deepEqual(await loadRuleSheet(db(table(null, "down"), table([]))), { error: "down" });
  assert.deepEqual(await loadRuleSheet(db(table([]), table([]))), { error: "the points rules could not be read" });
  const ok = await loadRuleSheet(db(table([{ key: "correct_answer", label: "Right answer", points: 7, enabled: true }]), table([{ id: 2, name: "B", min_points: 50 }, { id: 1, name: "A", min_points: 0 }])));
  assert.deepEqual(ok.rules.map((r) => r.points), [7]);
  assert.deepEqual(ok.levels.map((l) => l.name), ["A", "B"]);
  const noLevels = await loadRuleSheet(db(table([{ key: "correct_answer", label: "Right answer", points: 7, enabled: true }]), table(null, "down")));
  assert.equal(noLevels.levelsError, true);
});

// A stand-in database: each table answers any filter chain with its rows, and records the player id it was asked for.
function fakeDb({ answers = [], games = [], events = [], profile = { id: P }, fail = null }) {
  const asked = [];
  const chain = (rows, error, extra = {}) => {
    let past = false;
    const q = { eq(col, val) { if (col === "player_id") asked.push(val); return q; }, in: () => q, order: () => q, maybeSingle: () => q,
      range(from) { past = extra.count !== undefined && from > 0 && from >= extra.count; return q; },
      then: (ok) => Promise.resolve(past ? { data: null, error: { code: "PGRST103", message: "Requested range not satisfiable" } } : { data: rows, error: error ? { message: error } : null, ...extra }).then(ok) };
    return q;
  };
  return { asked, from(t) { return { select: () => {
    if (fail === t) return chain(null, "boom");
    if (t === "profiles") return chain(profile);
    if (t === "game_answers") return chain(answers, null, { count: answers.length });
    if (t === "point_events") return chain(events);
    if (t === "games") return chain(games);
    if (t === "game_rules") return chain(Object.entries(RULES).map(([key, v]) => ({ key, ...v })));
    return chain([]);
  } }; } };
}

test("the answers page reads only the signed-in player's rows, and a failed read is an error", async () => {
  const db = fakeDb({ answers: [{ id: 1, game_id: 1, question: k("Q0?"), choice: 1, created_at: "2026-12-28T15:00:00Z" }], games: [quiz(1)] });
  const r = await loadAnswers(db, P, 1, { today: TODAY });
  assert.equal(r.answers.rows[0].result, "right");
  assert.deepEqual([...new Set(db.asked)], [P]);
  assert.ok((await loadAnswers(fakeDb({ fail: "game_answers" }), P, 1)).error);
  assert.deepEqual(await loadAnswers(fakeDb({ profile: null }), P, 1), { noProfile: true });
});

test("an answers page past the end is an empty page with the real total, not an error", async () => {
  const answers = Array.from({ length: 23 }, (_, i) => ({ id: i + 1, game_id: 1, question: k("Q0?"), choice: 1, created_at: "2026-12-28T15:00:00Z" }));
  const r = await loadAnswers(fakeDb({ answers, games: [quiz(1)] }), P, 9, { today: TODAY });
  assert.equal(r.error, undefined);
  assert.deepEqual(r.answers.rows, []);
  assert.equal(r.answers.total, 23);
  assert.equal(r.answers.pages, 2);
});

test("the points page reads only the signed-in player's rows, and a failed read is an error", async () => {
  const db = fakeDb({ events: [ev(1, "correct_answer", 10, 1, "2026-12-27")], games: [quiz(1)] });
  assert.equal((await loadPoints(db, P)).points.total, 10);
  assert.deepEqual([...new Set(db.asked)], [P]);
  assert.ok((await loadPoints(fakeDb({ fail: "point_events" }), P)).error);
});

test("a take-back lowers the number beside its kind of award instead of adding one", () => {
  const b = pointsBreakdown({ events: [ev(1, "correct_prediction", 20, 2, "2026-12-27"), ev(2, "correct_prediction", 20, 2, "2026-12-27"), ev(3, "correct_prediction", -20, 2, "2026-12-28", { staff_id: P })], games: [predict(2, 0)], rules: RULES });
  assert.equal(b.byRule[0].count, 1);
  assert.equal(b.byRule[0].points, 20);
  assert.equal(b.byGame[0].count, 1);
});

test("a read that fails with no message is still an error, and a missing count is an error, never zero", async () => {
  const answers = Array.from({ length: 3 }, (_, i) => ({ id: i + 1, game_id: 1, question: k("Q0?"), choice: 1, created_at: "2026-12-28T15:00:00Z" }));
  const base = fakeDb({ answers, games: [quiz(1)] });
  // page 9 is past the end; the headers-only count request then fails with an empty message, or answers with no count
  const past = (db) => { const orig = db.from; return { asked: db.asked, from: (t) => { const f = orig(t); return t === "game_answers" ? { select: (...a) => { const q = f.select(...a); return a[1]?.head ? { eq: () => Promise.resolve(withReply) } : q; } } : f; } }; };
  let withReply = { count: null, error: { message: "" } };
  const r1 = await loadAnswers(past(base), P, 9, { today: TODAY });
  assert.ok(typeof r1.error === "string" && r1.error.length > 0);
  withReply = { count: null, error: null };
  const r2 = await loadAnswers(past(base), P, 9, { today: TODAY });
  assert.ok(typeof r2.error === "string" && r2.error.length > 0);
  assert.equal(r2.answers, undefined);
});

// A database whose one table answers with a fixed reply; every other table answers normally through fakeDb.
function replyDb(table, reply, base = {}) {
  const real = fakeDb(base);
  return { asked: real.asked, from: (t) => t !== table ? real.from(t) : { select: () => { const q = { eq: () => q, in: () => q, order: () => q, maybeSingle: () => q, range: () => q, then: (ok) => Promise.resolve(reply).then(ok) }; return q; } } };
}
const blank = { data: null, error: { message: "" } }; // an error reply with no body has an empty message
const noRows = { data: null, error: null }; // an empty 404 reply: no data and no error

test("an empty error from the rules read is still an error, on every page that reads the rules", async () => {
  const { loadRules } = await import("./points.js");
  assert.ok((await loadRules(replyDb("game_rules", blank))).error);
  const sheet = await loadRuleSheet(replyDb("game_rules", blank));
  assert.ok(sheet.error && sheet.rules === undefined);
  const pts = await loadPoints(replyDb("game_rules", blank, { events: [ev(1, "correct_answer", 10, 1, "2026-12-27")], games: [quiz(1)] }), P);
  assert.ok(pts.error && pts.points === undefined);
});

test("a reply with no data and no error is a failed read, never an empty list", async () => {
  const some = { answers: [{ id: 1, game_id: 1, question: k("Q0?"), choice: 1, created_at: "2026-12-28T15:00:00Z" }], games: [quiz(1)], events: [ev(1, "correct_answer", 10, 1, "2026-12-27")] };
  const a = await loadAnswers(replyDb("game_answers", noRows, some), P, 1, { today: TODAY });
  assert.ok(a.error && a.answers === undefined);
  const g = await loadAnswers(replyDb("games", noRows, some), P, 1, { today: TODAY });
  assert.ok(g.error && g.answers === undefined);
  const p = await loadPoints(replyDb("point_events", noRows, some), P);
  assert.ok(p.error && p.points === undefined);
  const withNoCount = await loadAnswers(replyDb("game_answers", { data: [], error: null }, some), P, 1, { today: TODAY });
  assert.ok(withNoCount.error && withNoCount.answers === undefined);
});
