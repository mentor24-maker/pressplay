import { test } from "node:test";
import assert from "node:assert/strict";
import { isPrediction, isResultDue, publicPrediction, outcomeOf, pointsFor, totalPoints, mergeEarned, earnedTotal, isOpenNow, validPick, heldPick, todayMountain, listPredictions } from "./whatHappensNext.js";
import { recordOutcome } from "./adminGames.js";

const POINTS_CORRECT = 20; // the rule's value, which the page hands in (PP-108)

const game = (payload = {}, extra = {}) => ({
  id: 5, type: "predict", status: "published", published_at: "2026-12-17T12:00:00Z",
  payload: { question: "Will the council pass it?", options: ["Passes", "Fails", "Postponed"], answer_date: "2026-12-20", url: "https://example.com/s", source: "Post", ...payload }, ...extra,
});

test("isPrediction wants a predict game with a question and two or more text options", () => {
  assert.ok(isPrediction(game()));
  assert.ok(!isPrediction(game({}, { type: "quiz" })));
  assert.ok(!isPrediction(game({ options: ["Only one"] })));
  assert.ok(!isPrediction(game({ options: ["a", 3] })));
  assert.ok(!isPrediction(game({ question: " " })));
  assert.ok(!isPrediction(null));
});

test("a question is open until its decision date, and picks close on that day", () => {
  assert.equal(publicPrediction(game(), "2026-12-19").open, true);
  assert.equal(publicPrediction(game(), "2026-12-20").open, false);
  assert.equal(publicPrediction(game({ outcome: 0 }), "2026-12-01").open, false);
});

test("the outcome only shows once recorded, and must be a valid option index", () => {
  assert.equal(publicPrediction(game(), "2026-12-19").outcome, null);
  assert.equal(outcomeOf(game({ outcome: 2 })), 2);
  assert.equal(outcomeOf(game({ outcome: 3 })), null);
  assert.equal(outcomeOf(game({ outcome: "1" })), null);
  assert.equal(publicPrediction(game({ outcome: 1, outcome_note: " It failed 4-3. " }), "2026-12-21").note, "It failed 4-3.");
  assert.equal(publicPrediction(game({ outcome_note: "leak" }), "2026-12-19").note, "");
});

test("a non-web story link is dropped", () => {
  assert.equal(publicPrediction(game({ url: "javascript:alert(1)" }), "2026-12-19").url, "");
});

test("points: correct pick earns the points, anything else none, and totals add up", () => {
  assert.equal(pointsFor(1, 1, POINTS_CORRECT), POINTS_CORRECT);
  assert.equal(pointsFor(0, 1, POINTS_CORRECT), 0);
  assert.equal(pointsFor(0, null, POINTS_CORRECT), 0);
  assert.equal(pointsFor(undefined, 0, POINTS_CORRECT), 0);
  assert.equal(pointsFor(1, 1, undefined), 0, "no rule value, no points");
  const ps = [{ id: 1, outcome: 0 }, { id: 2, outcome: 1 }, { id: 3, outcome: null }];
  assert.equal(totalPoints(ps, { 1: 0, 2: 0, 3: 1 }, POINTS_CORRECT), POINTS_CORRECT);
  assert.equal(totalPoints(ps, null, POINTS_CORRECT), 0);
});

test("todayMountain uses the Mountain calendar day", () => {
  assert.equal(todayMountain(Date.parse("2026-12-19T05:00:00Z")), "2026-12-18"); // 10pm the day before in Denver
  assert.equal(todayMountain(Date.parse("2026-12-19T08:00:00Z")), "2026-12-19");
});

test("listPredictions reads published predict games only and skips bad rows", async () => {
  const calls = [];
  const q = { select() { return q; }, eq(c, v) { calls.push([c, v]); return q; }, order() { return q; }, limit() { return Promise.resolve({ data: [game(), game({ options: [] }, { id: 6 })], error: null }); } };
  const out = await listPredictions({ from: () => q }, "2026-12-19");
  assert.deepEqual(out.map((p) => p.id), [5]);
  assert.deepEqual(calls, [["type", "predict"], ["status", "published"]]);
  const bad = { select() { return bad; }, eq() { return bad; }, order() { return bad; }, limit() { return Promise.resolve({ data: null, error: { message: "down" } }); } };
  await assert.rejects(() => listPredictions({ from: () => bad }, "2026-12-19"), /down/);
});

/** A one-row fake `games` table for recordOutcome. */
function fake(row, { lose = false, failUpdate = false } = {}) {
  const t = structuredClone(row);
  return {
    t,
    from() {
      const q = { op: "select", patch: null };
      const b = {
        select() { return b; }, eq() { return b; },
        update(p) { q.op = "update"; q.patch = p; return b; },
        maybeSingle() { return Promise.resolve({ data: structuredClone(t), error: null }); },
        then(res, rej) {
          if (failUpdate) return Promise.resolve({ data: null, error: { message: "boom" } }).then(res, rej);
          if (lose) return Promise.resolve({ data: [], error: null }).then(res, rej);
          Object.assign(t, q.patch);
          return Promise.resolve({ data: [structuredClone(t)], error: null }).then(res, rej);
        },
      };
      return b;
    },
  };
}

test("recordOutcome writes the result, trims the note and reads it back", async () => {
  const db = fake(game());
  const r = await recordOutcome(db, 5, { newsroomId: 1, outcome: "1", note: "  Failed 4-3  ", now: Date.parse("2026-12-21T00:00:00Z") });
  assert.equal(r.ok, true);
  assert.equal(r.outcome, 1);
  assert.ok(r.payment.error, "this one-table fake cannot pay anyone: the result is saved and the payment says it failed"); // payments are tested in predictionPoints.test.mjs
  assert.equal(db.t.payload.outcome, 1);
  assert.equal(db.t.payload.outcome_note, "Failed 4-3");
  assert.equal(db.t.payload.question, "Will the council pass it?"); // the rest of the payload is kept
});

test("recordOutcome refuses a bad option, a draft, another game type, and says when nothing changed", async () => {
  assert.match((await recordOutcome(fake(game()), 5, { newsroomId: 1, outcome: "9" })).error, /choose which option/);
  assert.match((await recordOutcome(fake(game()), 5, { newsroomId: 1 })).error, /choose which option/);
  assert.match((await recordOutcome(fake(game({}, { status: "draft" })), 5, { newsroomId: 1, outcome: "0" })).error, /publish it/);
  assert.match((await recordOutcome(fake(game({}, { type: "quiz" })), 5, { newsroomId: 1, outcome: "0" })).error, /not a What Happens Next/);
  assert.match((await recordOutcome(fake(game(), { lose: true }), 5, { newsroomId: 1, outcome: "0" })).error, /not changed/);
  assert.match((await recordOutcome(fake(game(), { failUpdate: true }), 5, { newsroomId: 1, outcome: "0" })).error, /boom/);
  assert.match((await recordOutcome(fake(game()), 0, { newsroomId: 1, outcome: "0" })).error, /no such game/);
});

test("points already earned do not shrink when a question leaves the list", () => {
  const q5 = publicPrediction(game({ outcome: 1 }), "2026-12-21");
  const picks = { 5: 1 };
  const earned = mergeEarned({}, [q5], picks, POINTS_CORRECT);
  assert.equal(earnedTotal(earned), POINTS_CORRECT);
  // question 5 is pushed off the list (or unpublished): the saved total stays
  assert.equal(earnedTotal(mergeEarned(earned, [], picks, POINTS_CORRECT)), POINTS_CORRECT);
  // a wrong pick earns nothing, and bad saved data is ignored
  assert.equal(earnedTotal(mergeEarned(null, [q5], { 5: 0 }, POINTS_CORRECT)), 0);
  assert.equal(earnedTotal({ a: -3, b: "x", c: 10 }), 10);
});

test("the browser's own date closes a question the server still thought was open", () => {
  const q = publicPrediction(game(), "2026-12-19");
  assert.equal(q.open, true);
  assert.equal(isOpenNow(q, "2026-12-19"), true);
  assert.equal(isOpenNow(q, "2026-12-20"), false);
  assert.equal(isOpenNow({ ...q, outcome: 0 }, "2026-12-01"), false);
});

test("a saved pick must be a real option index (-1 is not a pick)", () => {
  assert.equal(validPick(-1, 3), null);
  assert.equal(validPick(0, 3), 0);
  assert.equal(validPick(3, 3), null);
  assert.equal(validPick("1", 3), null);
});

test("isResultDue: decision day today or earlier with no result", () => {
  const today = "2026-12-18";
  assert.equal(isResultDue(game({ answer_date: "2026-12-10" }), today), true);
  assert.equal(isResultDue(game({ answer_date: "2026-12-18" }), today), true);
  assert.equal(isResultDue(game({ answer_date: "2026-12-19" }), today), false);
  assert.equal(isResultDue(game({ answer_date: "2026-12-10", outcome: 1 }), today), false);
  assert.equal(isResultDue(game({ answer_date: "" }), today), false);
  assert.equal(isResultDue(game({ answer_date: undefined }), today), false);
  assert.equal(isResultDue(game({ answer_date: "2026-12-10" }, { type: "quiz" }), today), false);
});

test("a pick is shown only when this page has the question's options in the order the pick was made on (round 6)", async () => {
  const { questionKey } = await import("./questionKey.js");
  const page = { id: 5, question: "Will it pass?", options: ["Yes", "No"] };
  const held = { picks: { 5: 1 }, keys: { 5: questionKey("Will it pass?", ["Yes", "No"]) } };
  assert.equal(heldPick(held, page), 1);
  const reordered = { picks: { 5: 1 }, keys: { 5: questionKey("Will it pass?", ["No", "Yes"]) } };
  assert.equal(heldPick(reordered, page), null, "the page's old order would show the opposite option as locked");
  assert.equal(heldPick({ picks: { 5: 1 } }, page), null, "no key, no pick");
  assert.equal(heldPick({ picks: {}, keys: {} }, page), null);
  assert.equal(heldPick(null, page), null);
  assert.equal(heldPick({ picks: { 5: 7 }, keys: held.keys }, page), null, "not an option");
});
