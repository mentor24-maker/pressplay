// Points for What Happens Next? picks (PP-108): paid when staff record a result, corrected without editing the ledger.
import { test } from "node:test";
import assert from "node:assert/strict";
import { predictionAwards, payPrediction } from "./predictionPoints.js";
import { recordOutcome } from "./adminGames.js";
import { awardPlayer } from "./pointsEarned.js";
import { parseIds, myPicks, visitorPicks, visitorPoints, settleWithin, claimVisitorAnswers } from "./myPicks.js";
import { publicReply } from "./gameAnswers.js";
import { questionKey } from "./questionKey.js";
import { resultMessage } from "./adminMessages.js";

const KEY = questionKey("Will it pass?", ["Yes", "No"]);
const pid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const RULES = { correct_prediction: { label: "c", points: 20, enabled: true }, correct_answer: { label: "a", points: 10, enabled: true } };
const rulesRows = (over = {}) => Object.entries({ ...RULES, ...over }).map(([key, r]) => ({ key, label: r.label, points: r.points, enabled: r.enabled }));
const gameRow = (over = {}) => ({ id: 5, type: "predict", status: "published", newsroom_id: 1, published_at: "2026-12-20T00:00:00Z", payload: { question: "Will it pass?", options: ["Yes", "No"], answer_date: "2027-01-30", ...over } });

/** A small in-memory database: select/eq/not/in/order/range over tables, update on games, and the add_point_events function. */
function memory({ games = [gameRow()], answers = [], events = [], rules = rulesRows(), failRpc = false, failTable = null, onRead = null, levels = [], profiles = [] } = {}) {
  const db = { games: structuredClone(games), game_answers: structuredClone(answers), point_events: structuredClone(events), game_rules: structuredClone(rules), game_levels: structuredClone(levels), profiles: structuredClone(profiles) };
  let rpcCalls = 0;
  const from = (name) => {
    const filters = [];
    let patch = null;
    let window = null;
    let del = false;
    const run = () => {
      if (failTable === name) return { data: null, error: { message: `${name} is down` } };
      if (onRead) onRead(name, db);
      let rows = db[name].filter((r) => filters.every((f) => f(r)));
      if (del) { db[name] = db[name].filter((r) => !rows.includes(r)); return { data: null, error: null }; }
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
      or() { return b; }, // the guard that only lets a level go up is tested in playerLevel.test.mjs
      order() { return b; },
      range(a, z) { window = [a, z]; return b; },
      update(p) { patch = p; return b; },
      delete() { del = true; return b; },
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
const pick = (player, choice, game = 5) => ({ id: player * 100 + game, game_id: game, question: KEY, player_id: pid(player), visitor: null, choice });
const visitorPick = (choice) => ({ id: 999, game_id: 5, question: KEY, player_id: null, visitor: "11111111-1111-4111-8111-111111111111", choice });
const totalOf = (m, player) => m.db.point_events.filter((e) => e.player_id === pid(player)).reduce((s, e) => s + e.points, 0);
const rec = (m, outcome) => recordOutcome(m, 5, { newsroomId: 1, outcome: String(outcome), note: "", now: Date.parse("2026-12-28T20:00:00Z"), staffId: pid(900) });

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

test("7: points are dated the day the result was recorded, not the day a late player is paid", () => {
  const g = gameRow({ outcome: 0, resolved_at: "2026-12-20T20:00:00Z" });
  const r = predictionAwards({ game: g, picks: [{ player_id: pid(1), choice: 0 }], ledger: [], rules: RULES, day: "2026-12-28" });
  assert.equal(r.awards[0].day, "2026-12-20");
  const none = predictionAwards({ game: gameRow({ outcome: 0 }), picks: [{ player_id: pid(1), choice: 0 }], ledger: [], rules: RULES, day: "2026-12-28" });
  assert.equal(none.awards[0].day, "2026-12-28", "no recorded time: the day given");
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
  assert.deepEqual(mine, { picks: { 5: 0, 6: 1 }, keys: { 5: KEY, 6: KEY }, points: { 5: 0 }, total: 0 });
  assert.deepEqual((await myPicks(m, pid(3), [5, 6])), { picks: {}, keys: {}, points: {}, total: 0 });
  assert.match((await myPicks(memory({ failTable: "game_answers" }), pid(1), [5])).error, /down/);
});

// ---- PP-108 review fixes -------------------------------------------------------------------------------------------

const OLD = questionKey("Will it pass?", ["No", "Yes"]); // the question as it was worded before staff swapped the options

test("a pick made on an older wording of an edited question is not paid, and one made on the new wording is", async () => {
  // options were [No, Yes] and are now [Yes, No]: player 1 picked index 0 ("No") then, player 2 picks index 0 ("Yes") now
  const m = memory({ answers: [{ ...pick(1, 0), question: OLD }, pick(2, 0)] });
  const r = await rec(m, 1); // result: "No" (index 1 now)
  assert.deepEqual(r.payment, { ok: true, paid: 0, takenBack: 0 });
  const r2 = await rec(m, 0); // result: "Yes"
  assert.deepEqual(r2.payment, { ok: true, paid: 1, takenBack: 0 });
  assert.equal(totalOf(m, 1), 0, "the older pick is never counted");
  assert.equal(totalOf(m, 2), 20);
});

test("a player who picked again on the new wording is paid for that pick, not the older one", async () => {
  const m = memory({ answers: [{ ...pick(1, 1), question: OLD, id: 1 }, { ...pick(1, 0), id: 2 }] });
  await rec(m, 0);
  assert.equal(totalOf(m, 1), 20);
  const mine = await myPicks(m, pid(1), [5]);
  assert.deepEqual(mine.picks, { 5: 0 }, "my-picks shows the pick on the question as it is written now");
  const viaJoin = memory({ games: [gameRow({ outcome: 0 })], answers: [{ ...pick(1, 1), question: OLD, id: 1 }, { ...pick(1, 0), id: 2 }] });
  await awardPlayer(viaJoin, pid(1), [5]);
  assert.equal(totalOf(viaJoin, 1), 20, "the same rule when picks join an account");
  const stale = memory({ games: [gameRow({ outcome: 1 })], answers: [{ ...pick(1, 1), question: OLD }] });
  await awardPlayer(stale, pid(1), [5]);
  assert.equal(stale.db.point_events.length, 0);
});

test("my-picks gives the whole points balance, including a question that left the page", async () => {
  const m = memory({
    games: [gameRow(), { ...gameRow(), id: 6 }],
    answers: [pick(1, 0, 5)],
    events: [{ player_id: pid(1), rule_key: "correct_prediction", points: 20, game_id: 5, award_key: "a" },
      { player_id: pid(1), rule_key: "correct_prediction", points: 20, game_id: 99, award_key: "b" }],
  });
  const mine = await myPicks(m, pid(1), [5]);
  assert.equal(mine.total, 40);
  assert.deepEqual(mine.points, { 5: 20 });
});

test("a visitor who registers after the result is recorded is paid, from the visitor's row to the points", async () => {
  const V = "11111111-1111-4111-8111-111111111111";
  const m = memory({ games: [gameRow({ outcome: 0, resolved_at: "2026-12-28T20:00:00Z" })], answers: [visitorPick(0), { ...visitorPick(1), id: 1000, game_id: 6 }] });
  m.db.games.push({ ...gameRow({ outcome: 1 }), id: 6 });
  m.db.game_answers[1].question = KEY;
  const claimed = await claimVisitorAnswers(m, pid(1), V);
  assert.deepEqual(claimed.gameIds.sort(), [5, 6]);
  assert.ok(m.db.game_answers.every((a) => a.player_id === pid(1) && a.visitor === null), "the visitor's rows now belong to the account");
  assert.equal(totalOf(m, 1), 0, "nothing paid until the points step runs");
  const paid = await awardPlayer(m, pid(1), claimed.gameIds);
  assert.equal(paid.ok, true, paid.error);
  assert.equal(totalOf(m, 1), 40, "both results were already in: both picks were right");
  assert.equal((await awardPlayer(m, pid(1), claimed.gameIds)).added, 0, "paid once");
  assert.deepEqual((await claimVisitorAnswers(m, pid(1), V)).gameIds, [], "a second claim moves nothing");
});

test("claiming never overrides an answer the account already has, and never touches another visitor", async () => {
  const V = "11111111-1111-4111-8111-111111111111";
  const other = { ...visitorPick(1), id: 5000, visitor: "22222222-2222-4222-8222-222222222222" };
  const m = memory({ answers: [pick(1, 0), visitorPick(1), other] });
  const claimed = await claimVisitorAnswers(m, pid(1), V);
  assert.deepEqual(claimed.gameIds, [5]);
  assert.equal(m.db.game_answers.filter((a) => a.player_id === pid(1)).length, 1);
  assert.equal(m.db.game_answers.find((a) => a.player_id === pid(1)).choice, 0, "the account's own pick wins");
  assert.equal(m.db.game_answers.filter((a) => a.visitor === other.visitor).length, 1);
  assert.match((await claimVisitorAnswers(memory({ failTable: "game_answers" }), pid(1), V)).error, /down/);
});

test("two results recorded at nearly the same moment end with the last one paid", async () => {
  const m = memory({ answers: [pick(1, 0), pick(2, 1)] });
  // while this click is paying for result 0, a second person records result 1
  let flipped = false;
  const racing = { ...m, from: (name) => {
    if (name === "point_events" && !flipped) { flipped = true; m.db.games[0].payload.outcome = 1; }
    return m.from(name);
  } };
  const r = await recordOutcome(racing, 5, { newsroomId: 1, outcome: "0", note: "", now: Date.parse("2026-12-28T20:00:00Z") });
  assert.equal(r.payment.ok, true);
  assert.deepEqual([totalOf(m, 1), totalOf(m, 2)], [0, 20], "the players of the result that stands are the ones paid");
});

// ---- PP-108 round 4: the server holds every pick ---------------------------------------------------------------------

test("a visitor sees only the picks saved under their own cookie, on the question as written now", async () => {
  const other = { ...visitorPick(1), id: 5000, visitor: "22222222-2222-4222-8222-222222222222" };
  const old = { ...visitorPick(1), id: 5001, game_id: 6, question: "oldkey" };
  const m = memory({ games: [gameRow(), { ...gameRow(), id: 6 }], answers: [visitorPick(0), other, old, pick(1, 1)] });
  assert.deepEqual(await visitorPicks(m, "11111111-1111-4111-8111-111111111111", [5, 6]), { picks: { 5: 0 }, keys: { 5: KEY } }, "not another visitor's, not an account's, not an older wording");
  assert.deepEqual(await visitorPicks(m, "33333333-3333-4333-8333-333333333333", [5]), { picks: {}, keys: {} });
  assert.match((await visitorPicks(memory({ failTable: "game_answers" }), "11111111-1111-4111-8111-111111111111", [5])).error, /down/);
});

test("the same result recorded again keeps the day it was first recorded", async () => {
  const m = memory({ games: [gameRow({ outcome: 0, resolved_at: "2026-12-20T20:00:00Z" })], answers: [pick(1, 0)] });
  assert.equal((await rec(m, 0)).ok, true);
  assert.equal(m.db.games[0].payload.resolved_at, "2026-12-20T20:00:00Z", "a retry is not a new result");
  assert.equal((await rec(m, 1)).ok, true);
  assert.equal(m.db.games[0].payload.resolved_at, "2026-12-28T20:00:00.000Z", "a different result is dated now");
});

test("a visitor's points come from every pick they saved, so a question that left the page keeps its points", async () => {
  const V = "11111111-1111-4111-8111-111111111111";
  const row = (game, choice, key = KEY) => ({ id: game * 10, game_id: game, question: key, choice, visitor: V, player_id: null });
  const m = memory({
    games: [gameRow({ outcome: 0 }), { ...gameRow({ outcome: 1 }), id: 6 }, { ...gameRow({ outcome: 0 }), id: 7 }, { ...gameRow({ outcome: 0 }), id: 8 }],
    answers: [row(5, 0), row(6, 1), row(7, 1), row(8, 0, "an older wording")],
  });
  assert.deepEqual(await visitorPoints(m, V, 20), { total: 40 }, "two right picks; a wrong one and an older wording earn nothing");
  assert.deepEqual(await visitorPoints(m, "33333333-3333-4333-8333-333333333333", 20), { total: 0 });
  assert.deepEqual(await visitorPoints(m, V, null), { total: null }, "the rule is off");
  assert.match((await visitorPoints(memory({ failTable: "game_answers" }), V, 20)).error, /down/);
});

test("a visitor is not shown points for a decided question staff moved back to draft", async () => {
  const V = "11111111-1111-4111-8111-111111111111";
  const row = (game) => ({ id: game * 10, game_id: game, question: KEY, choice: 0, visitor: V, player_id: null });
  const game = (id, over) => ({ ...gameRow({ outcome: 0 }), id, ...over });
  const m = memory({
    games: [game(5, {}), game(6, { status: "draft" }), game(7, { status: "retired" }), game(8, { status: "retired", published_at: null })],
    answers: [row(5), row(6), row(7), row(8)],
  });
  assert.deepEqual(await visitorPoints(m, V, 20), { total: 40 }, "published and retired-with-a-date pay, as the ledger does; a draft and a retired game with no date do not");
});

test("a pick is returned with the question it was made on, so a page that shows the options in another order can tell", async () => {
  const swapped = questionKey("Will it pass?", ["No", "Yes"]);
  const m = memory({ answers: [pick(1, 0)] });
  const mine = await myPicks(m, pid(1), [5]);
  assert.equal(mine.keys[5], KEY);
  assert.notEqual(mine.keys[5], swapped, "a page cached before the options were reordered computes the other key");
});

test("sign-in waits for a payment only so long, and the payment carries on", async () => {
  let finished = false;
  const slow = new Promise((resolve) => setTimeout(() => { finished = true; resolve(); }, 40));
  assert.equal(await settleWithin(slow, 5), "late");
  assert.equal(finished, false, "the reply can go out while the payment is still running");
  await slow;
  assert.equal(finished, true);
  assert.equal(await settleWithin(Promise.resolve(), 50), "done");
  assert.equal(await settleWithin(Promise.reject(new Error("down")), 50), "done", "a failed payment is logged by its caller, never thrown at sign-in");
});

test("a visitor whose answer was refused for the day's limit is told so, and nobody else is", () => {
  assert.deepEqual(publicReply({ ok: true, full: true, mine: null, counts: [0, 0] }, false), { registered: false, reveal: null, fresh: false, status: "unknown", full: true });
  assert.equal("full" in publicReply({ ok: true, full: true, mine: null, counts: [0, 0] }, true), false);
  assert.equal("full" in publicReply({ ok: true, full: false, mine: 0, counts: [1, 0] }, false), false);
});

// The highest level reached is saved even when the payment half fails, and on a re-run that pays nobody new (PP-128 review).
const LADDER = [{ id: 1, name: "Newcomer", min_points: 0 }, { id: 2, name: "Headline Reader", min_points: 50 }];
const earlier = (player, points) => ({ player_id: pid(player), points, rule_key: "correct_answer", award_key: `earlier:${player}:${points}`, game_id: 1 });

test("a payment that fails still saves the level the player's points had reached", async () => {
  const m = memory({ answers: [pick(1, 0)], failRpc: true, levels: LADDER, profiles: [{ id: pid(1), top_level: null }], events: [earlier(1, 60)] });
  const r = await rec(m, 0);
  assert.match(r.payment.error, /payment down/);
  assert.equal(m.db.profiles[0].top_level, 2);
});

test("recording the same result again saves a level an earlier, half-failed run missed", async () => {
  const paid = { player_id: pid(1), points: 20, rule_key: "correct_prediction", award_key: `predict:5:${pid(1)}:1`, game_id: 5 };
  const m = memory({ answers: [pick(1, 0)], levels: LADDER, profiles: [{ id: pid(1), top_level: null }], events: [earlier(1, 40), paid] });
  const r = await rec(m, 0);
  assert.equal(r.payment.paid, 0, "nobody is paid twice");
  assert.equal(m.db.profiles[0].top_level, 2);
});

test("awardPlayer saves a level even on a run that adds no points", async () => {
  const m = memory({ games: [gameRow({ outcome: undefined })], answers: [pick(1, 0)], levels: LADDER, profiles: [{ id: pid(1), top_level: null }], events: [earlier(1, 60)] });
  const r = await awardPlayer(m, pid(1));
  assert.equal(r.added, 0);
  assert.equal(m.db.profiles[0].top_level, 2);
});
