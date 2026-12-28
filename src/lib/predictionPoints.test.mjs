// Points for What Happens Next? picks (PP-108): paid when staff record a result, corrected without editing the ledger.
import { test } from "node:test";
import assert from "node:assert/strict";
import { predictionAwards, payPrediction } from "./predictionPoints.js";
import { recordOutcome } from "./adminGames.js";
import { awardPlayer } from "./pointsEarned.js";
import { parseIds, myPicks } from "./myPicks.js";
import { resultMessage } from "./adminMessages.js";

const pid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const RULES = { correct_prediction: { label: "c", points: 20, enabled: true }, correct_answer: { label: "a", points: 10, enabled: true } };
const rulesRows = (over = {}) => Object.entries({ ...RULES, ...over }).map(([key, r]) => ({ key, label: r.label, points: r.points, enabled: r.enabled }));
const gameRow = (over = {}) => ({ id: 5, type: "predict", status: "published", published_at: "2026-12-20T00:00:00Z", payload: { question: "Will it pass?", options: ["Yes", "No"], answer_date: "2027-01-30", ...over } });

/** A small in-memory database: select/eq/not/in/order/range over tables, update on games, and the add_point_events function. */
function memory({ games = [gameRow()], answers = [], events = [], rules = rulesRows(), failRpc = false, failTable = null } = {}) {
  const db = { games: structuredClone(games), game_answers: structuredClone(answers), point_events: structuredClone(events), game_rules: structuredClone(rules) };
  let rpcCalls = 0;
  const from = (name) => {
    const filters = [];
    let patch = null;
    let window = null;
    const run = () => {
      if (failTable === name) return { data: null, error: { message: `${name} is down` } };
      let rows = db[name].filter((r) => filters.every((f) => f(r)));
      if (patch) { rows.forEach((r) => Object.assign(r, patch)); return { data: structuredClone(rows), error: null }; }
      if (window) rows = rows.slice(window[0], window[1] + 1);
      return { data: structuredClone(rows), error: null };
    };
    const b = {
      select() { return b; },
      eq(col, v) { filters.push((r) => r[col] === v); return b; },
      not(col, op, v) { filters.push((r) => (op === "is" && v === null ? r[col] !== null && r[col] !== undefined : true)); return b; },
      gte(col, v) { filters.push((r) => r[col] >= v); return b; },
      in(col, vs) { filters.push((r) => vs.includes(r[col])); return b; },
      order() { return b; },
      range(a, z) { window = [a, z]; return b; },
      update(p) { patch = p; return b; },
      maybeSingle() { const { data, error } = run(); return Promise.resolve({ data: data?.[0] ?? null, error }); },
      then(res, rej) { return Promise.resolve(run()).then(res, rej); },
    };
    return b;
  };
  const rpc = (fn, args) => {
    rpcCalls += 1;
    if (failRpc) return Promise.resolve({ data: null, error: { message: "payment down" } });
    assert.equal(fn, "add_point_events");
    let added = 0;
    for (const a of args.p_awards) {
      if (db.point_events.some((e) => e.award_key === a.award_key)) continue;
      db.point_events.push({ ...a }); added += 1;
    }
    return Promise.resolve({ data: added, error: null });
  };
  return { db, from, rpc, calls: () => rpcCalls };
}
const pick = (player, choice, game = 5) => ({ id: player * 100 + game, game_id: game, question: "k", player_id: pid(player), visitor: null, choice });
const visitorPick = (choice) => ({ id: 999, game_id: 5, question: "k", player_id: null, visitor: "11111111-1111-4111-8111-111111111111", choice });
const totalOf = (m, player) => m.db.point_events.filter((e) => e.player_id === pid(player)).reduce((s, e) => s + e.points, 0);
const rec = (m, outcome) => recordOutcome(m, 5, { outcome: String(outcome), note: "", now: Date.parse("2026-12-28T20:00:00Z"), staffId: pid(900) });

test("recording a result pays each player who picked it right, once, and nobody else", async () => {
  const m = memory({ answers: [pick(1, 0), pick(2, 1), pick(3, 0), visitorPick(0)] });
  const r = await rec(m, 0);
  assert.equal(r.ok, true);
  assert.deepEqual(r.payment, { ok: true, paid: 2, takenBack: 0 });
  assert.equal(totalOf(m, 1), 20);
  assert.equal(totalOf(m, 2), 0);
  assert.equal(totalOf(m, 3), 20);
  assert.equal(m.db.point_events.length, 2, "the visitor is paid nothing");
  assert.equal(m.db.point_events[0].rule_key, "correct_prediction");
  assert.equal(m.db.point_events[0].game_id, 5);
  assert.equal(m.db.point_events[0].day, "2026-12-28");
  assert.equal(m.db.point_events[0].staff_id, pid(900));
});

test("recording the same result again changes nobody's points", async () => {
  const m = memory({ answers: [pick(1, 0), pick(2, 1)] });
  await rec(m, 0);
  const again = await rec(m, 0);
  assert.deepEqual(again.payment, { ok: true, paid: 0, takenBack: 0 });
  assert.equal(m.db.point_events.length, 1);
});

test("changing the result from A to B and back to A leaves everyone right, with every step in the ledger", async () => {
  const m = memory({ answers: [pick(1, 0), pick(2, 1)] });
  await rec(m, 0);
  assert.deepEqual([totalOf(m, 1), totalOf(m, 2)], [20, 0]);
  const toB = await rec(m, 1);
  assert.deepEqual(toB.payment, { ok: true, paid: 1, takenBack: 1 });
  assert.deepEqual([totalOf(m, 1), totalOf(m, 2)], [0, 20]);
  const backToA = await rec(m, 0);
  assert.deepEqual(backToA.payment, { ok: true, paid: 1, takenBack: 1 });
  assert.deepEqual([totalOf(m, 1), totalOf(m, 2)], [20, 0]);
  const ofOne = m.db.point_events.filter((e) => e.player_id === pid(1)).map((e) => e.points);
  assert.deepEqual(ofOne, [20, -20, 20], "nothing edited or deleted: each step is its own row");
  assert.equal(new Set(m.db.point_events.map((e) => e.award_key)).size, m.db.point_events.length);
});

test("a result worked out twice at once pays once: the same step has the same key", async () => {
  const m = memory({ answers: [pick(1, 0)] });
  await rec(m, 0);
  // a second click that read the ledger before the first finished sees no rows yet
  const stale = predictionAwards({ game: gameRow({ outcome: 0 }), picks: [{ player_id: pid(1), choice: 0 }], ledger: [], rules: RULES, day: "2026-12-28" });
  const added = (await m.rpc("add_point_events", { p_awards: stale.awards })).data;
  assert.equal(added, 0);
  assert.equal(totalOf(m, 1), 20);
});

test("with the payment failing the result is still saved and the message says players were not paid", async () => {
  const m = memory({ answers: [pick(1, 0)], failRpc: true });
  const r = await rec(m, 0);
  assert.equal(r.ok, true);
  assert.equal(m.db.games[0].payload.outcome, 0, "the result is saved");
  assert.match(r.payment.error, /payment down/);
  const said = resultMessage(r.payment);
  assert.match(said.error, /not paid/);
  assert.match(said.error, /daily catch-up/);
  // recording it again once the payment works finishes the job
  const fixed = memory({ games: m.db.games, answers: [pick(1, 0)] });
  assert.equal((await rec(fixed, 0)).payment.paid, 1);
});

test("the message counts players paid and players who had points taken back", () => {
  assert.deepEqual(resultMessage({ ok: true, paid: 3, takenBack: 0 }), { message: "Result recorded. 3 players paid." });
  assert.deepEqual(resultMessage({ ok: true, paid: 1, takenBack: 2 }), { message: "Result recorded. 1 player paid, 2 players had points taken back." });
  assert.deepEqual(resultMessage({ ok: true, paid: 0, takenBack: 0 }), { message: "Result recorded. 0 players paid." });
  assert.match(resultMessage(undefined).error, /not paid/);
});

test("more than 1,000 picks are all paid", async () => {
  const answers = Array.from({ length: 1205 }, (_, i) => pick(i + 1, 0));
  const m = memory({ answers });
  const r = await rec(m, 0);
  assert.deepEqual(r.payment, { ok: true, paid: 1205, takenBack: 0 });
  assert.equal(m.db.point_events.length, 1205);
  assert.ok(m.calls() >= 3, "saved in several steps");
});

test("the points come from the rule, and a rule changed later does not touch players already paid", async () => {
  const m = memory({ answers: [pick(1, 0), pick(2, 0)], rules: rulesRows({ correct_prediction: { label: "c", points: 35, enabled: true } }) });
  await rec(m, 0);
  assert.equal(totalOf(m, 1), 35);
  m.db.game_rules.find((r) => r.key === "correct_prediction").points = 5;
  await rec(m, 0);
  assert.equal(totalOf(m, 1), 35, "nobody is re-priced");
  await rec(m, 1); // result changed: both had 35 taken back, the right ones are paid today's 5
  assert.equal(totalOf(m, 1), 0);
});

test("a rule switched off pays nobody new, but a correction still takes back what was paid", async () => {
  const m = memory({ answers: [pick(1, 0), pick(2, 1)] });
  await rec(m, 0);
  m.db.game_rules.find((r) => r.key === "correct_prediction").enabled = false;
  const r = await rec(m, 1);
  assert.deepEqual(r.payment, { ok: true, paid: 0, takenBack: 1 });
  assert.equal(totalOf(m, 1), 0);
  assert.equal(totalOf(m, 2), 0);
});

test("a pick for an option that does not exist is ignored", () => {
  const r = predictionAwards({ game: gameRow({ outcome: 0 }), picks: [{ player_id: pid(1), choice: 7 }], rules: RULES, day: "2026-12-28" });
  assert.equal(r.awards.length, 0);
});

test("a game with no result recorded pays nothing", async () => {
  const m = memory({ answers: [pick(1, 0)] });
  assert.deepEqual(await payPrediction(m, gameRow()), { ok: true, paid: 0, takenBack: 0 });
  assert.equal(m.db.point_events.length, 0);
});

test("a rules read that fails stops the payment instead of using a built-in number", async () => {
  const m = memory({ answers: [pick(1, 0)], failTable: "game_rules" });
  const r = await rec(m, 0);
  assert.equal(r.ok, true);
  assert.match(r.payment.error, /game_rules is down/);
  assert.equal(m.db.point_events.length, 0);
});

test("a visitor who registers later is paid for a result already recorded, once", async () => {
  // the pick joined the account (save_game_answer moved it); the answer route then calls awardPlayer for that game
  const m = memory({ games: [gameRow({ outcome: 0, resolved_at: "2026-12-28T20:00:00Z" })], answers: [pick(1, 0)] });
  const first = await awardPlayer(m, pid(1), [5]);
  assert.equal(first.ok, true, first.error);
  assert.equal(totalOf(m, 1), 20);
  const second = await awardPlayer(m, pid(1), [5]);
  assert.equal(second.added, 0);
  assert.equal(totalOf(m, 1), 20);
  // and a wrong pick earns nothing
  const wrong = memory({ games: [gameRow({ outcome: 1 })], answers: [pick(1, 0)] });
  await awardPlayer(wrong, pid(1), [5]);
  assert.equal(wrong.db.point_events.length, 0);
});

test("my-picks: ids are checked, and a player gets only their own picks and net points", async () => {
  assert.deepEqual(parseIds("3,7,3"), [3, 7]);
  assert.equal(parseIds(""), null);
  assert.equal(parseIds("3,x"), null);
  assert.equal(parseIds("0"), null);
  assert.equal(parseIds(Array.from({ length: 41 }, (_, i) => i + 1).join(",")), null);
  const m = memory({
    games: [gameRow(), { ...gameRow(), id: 6 }],
    answers: [pick(1, 0, 5), pick(2, 1, 5), pick(1, 1, 6)],
    events: [{ player_id: pid(1), rule_key: "correct_prediction", points: 20, game_id: 5, award_key: "a" }, { player_id: pid(1), rule_key: "correct_prediction", points: -20, game_id: 5, award_key: "b" },
      { player_id: pid(2), rule_key: "correct_prediction", points: 20, game_id: 5, award_key: "c" }, { player_id: pid(1), rule_key: "correct_answer", points: 10, game_id: 5, award_key: "d" }],
  });
  const mine = await myPicks(m, pid(1), [5, 6]);
  assert.deepEqual(mine, { picks: { 5: 0, 6: 1 }, points: { 5: 0 } });
  assert.deepEqual((await myPicks(m, pid(3), [5, 6])), { picks: {}, points: {} });
  assert.match((await myPicks(memory({ failTable: "game_answers" }), pid(1), [5])).error, /down/);
});
