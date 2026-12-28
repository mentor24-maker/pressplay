// What a player has earned from their answers (PP-107).
import { test } from "node:test";
import assert from "node:assert/strict";
import { earnedAwards, awardPlayer, streakRuns, kindOf } from "./pointsEarned.js";
import { questionKey } from "./questionKey.js";

const P = "11111111-1111-1111-1111-111111111111";
const RULES = {
  correct_answer: { label: "r", points: 10, enabled: true },
  finish_round: { label: "f", points: 5, enabled: true },
  perfect_round: { label: "p", points: 20, enabled: true },
  correct_prediction: { label: "c", points: 20, enabled: true },
  streak_week: { label: "s", points: 25, enabled: true },
};
const questions = (n) => Array.from({ length: n }, (_, i) => ({ question: `Q${i}?`, options: ["a", "b"], answer: 1, explanation: "" }));
const quiz = (id, publishedAt, n = 5) => ({ id, type: "quiz", status: "published", published_at: publishedAt, payload: { local: true, questions: questions(n) } });
const key = (i) => questionKey(`Q${i}?`, ["a", "b"]);
/** Answers to a quiz, `rights` of them right, given from `at` one minute apart. */
const play = (game, rights, at, n = 5) => Array.from({ length: n }, (_, i) => ({
  game_id: game.id, question: key(i), choice: i < rights ? 1 : 0, created_at: new Date(Date.parse(at) + i * 60000).toISOString(),
}));
const total = (r) => r.awards.reduce((sum, a) => sum + a.points, 0);
const run = (over) => earnedAwards({ playerId: P, rules: RULES, published: [], today: "2026-12-27", ...over });

test("a perfect five-question round is worth 75, and three right out of five 35", () => {
  const g = quiz(1, "2026-12-27T14:00:00Z");
  assert.equal(total(run({ games: [g], answers: play(g, 5, "2026-12-27T15:00:00Z") })), 75);
  const three = run({ games: [g], answers: play(g, 3, "2026-12-27T15:00:00Z") });
  assert.equal(total(three), 35);
  assert.deepEqual(three.awards.map((a) => a.rule_key).sort(), ["correct_answer", "correct_answer", "correct_answer", "finish_round"]);
});

test("an unfinished round pays only its right answers", () => {
  const g = quiz(1, "2026-12-27T14:00:00Z");
  assert.equal(total(run({ games: [g], answers: play(g, 5, "2026-12-27T15:00:00Z").slice(0, 3) })), 30);
});

test("working it out twice gives the same award keys, so the points are added once", () => {
  const g = quiz(1, "2026-12-27T14:00:00Z");
  const a = run({ games: [g], answers: play(g, 5, "2026-12-27T15:00:00Z") });
  const b = run({ games: [g], answers: play(g, 5, "2026-12-27T15:00:00Z") });
  assert.deepEqual(a.awards.map((x) => x.award_key), b.awards.map((x) => x.award_key));
  assert.equal(new Set(a.awards.map((x) => x.award_key)).size, a.awards.length);
});

test("a round replaced more than 24 hours before the answer pays nothing; one replaced an hour before still pays", () => {
  const old = quiz(1, "2026-12-25T08:00:00Z");
  const next = quiz(2, "2026-12-26T08:00:00Z");
  const published = [old, next];
  assert.equal(total(run({ games: [old], published, answers: play(old, 5, "2026-12-27T08:30:00Z") })), 0);
  assert.equal(total(run({ games: [old], published, answers: play(old, 5, "2026-12-26T09:00:00Z") })), 75);
  assert.equal(total(run({ games: [old], published, answers: play(old, 5, "2026-12-27T07:00:00Z") })), 75, "within the 24 hours");
});

test("a newer game of ANOTHER kind does not retire a round", () => {
  const g = quiz(1, "2026-12-25T08:00:00Z");
  const news = { id: 7, type: "quiz", status: "published", published_at: "2026-12-26T08:00:00Z", payload: { format: "daily_news", questions: questions(5) } };
  const satire = { id: 8, type: "satire", status: "published", published_at: "2026-12-26T08:00:00Z", payload: { local: true, headlines: [{ headline: "A", answer: "fact" }, { headline: "B", answer: "satire" }] } };
  const published = [news, satire];
  assert.equal(total(run({ games: [g], published, answers: play(g, 5, "2026-12-27T15:00:00Z") })), 75);
  assert.equal(kindOf({ type: "quiz", payload: { format: "daily_news", questions: questions(1) } }), "daily_news");
});

test("a published satire row the public page would skip does not retire a round", () => {
  const g = quiz(1, "2026-12-25T08:00:00Z");
  const notLocal = { id: 8, type: "satire", status: "published", published_at: "2026-12-26T08:00:00Z", payload: { headlines: [{ headline: "A", answer: "fact" }, { headline: "B", answer: "satire" }] } };
  const bad = { id: 9, type: "satire", status: "published", published_at: "2026-12-26T08:00:00Z", payload: { local: true, headlines: [{ headline: "A", answer: "nope" }] } };
  assert.equal(kindOf(notLocal), null);
  assert.equal(kindOf(bad), null);
  assert.equal(total(run({ games: [g], published: [g, notLocal, bad], answers: play(g, 5, "2026-12-27T15:00:00Z") })), 75);
});

test("only the games asked for are paid, but every game counts toward the streak", () => {
  const a = quiz(1, "2026-12-27T14:00:00Z"), b = quiz(2, "2026-12-27T14:00:00Z");
  const answers = [...play(a, 5, "2026-12-27T15:00:00Z"), ...play(b, 5, "2026-12-27T16:00:00Z")];
  const r = run({ games: [a, b], answers, payGames: [2] });
  assert.equal(total(r), 75);
  assert.ok(r.awards.every((x) => x.game_id === 2));
});

test("answers given before registering are paid by the same rules, on the day they were saved", () => {
  const a = quiz(1, "2026-12-20T14:00:00Z"), b = quiz(2, "2026-12-27T14:00:00Z");
  const answers = [...play(a, 5, "2026-12-20T15:00:00Z"), ...play(b, 4, "2026-12-27T15:00:00Z")];
  const published = [a, b];
  const r = run({ games: [a, b], answers, published, payGames: [1, 2] });
  assert.equal(total(r), 75 + 45, "the first round was replaced a week before the points are worked out, but its answers were SAVED while it was current");
  assert.equal(r.awards.find((x) => x.rule_key === "finish_round" && x.game_id === 1).day, "2026-12-20");
});

test("the seventh day in a row pays once; a missed day starts the count again", () => {
  const games = [], answers = [];
  for (let d = 1; d <= 8; d++) {
    if (d === 4) continue;
    const g = quiz(d, `2026-12-${String(d).padStart(2, "0")}T14:00:00Z`);
    games.push(g);
    answers.push(...play(g, 0, `2026-12-${String(d).padStart(2, "0")}T18:00:00Z`));
  }
  assert.equal(run({ games, answers }).awards.filter((x) => x.rule_key === "streak_week").length, 0, "7 played days with a gap is not 7 in a row");
  const g4 = quiz(4, "2026-12-04T14:00:00Z");
  const full = run({ games: [...games, g4], answers: [...answers, ...play(g4, 0, "2026-12-04T18:00:00Z")] });
  const streaks = full.awards.filter((x) => x.rule_key === "streak_week");
  assert.equal(streaks.length, 1);
  assert.deepEqual([streaks[0].day, streaks[0].points], ["2026-12-07", 25]);
});

/** Seven quiz days in a row, 1 to 7 December, then maybe more. */
function week(days, from = 1) {
  const games = [], answers = [];
  for (let d = from; d < from + days; d++) {
    const g = quiz(d, `2026-12-${String(d).padStart(2, "0")}T14:00:00Z`, 1);
    games.push(g);
    answers.push(...play(g, 0, `2026-12-${String(d).padStart(2, "0")}T18:00:00Z`, 1));
  }
  return { games, answers };
}
const streaksOf = (r) => r.awards.filter((x) => x.rule_key === "streak_week");

test("the seventh-day bonus is not paid a second time when the run grows, a game is retired or earlier answers join", () => {
  const w7 = week(7);
  const first = run({ ...w7 });
  assert.deepEqual(streaksOf(first).map((x) => x.day), ["2026-12-07"]);
  const ledger = [...first.awards.filter((x) => x.rule_key === "finish_round"), ...streaksOf(first)].map((x) => ({ rule_key: x.rule_key, day: x.day }));

  // day 8 is played and day 1's quiz is retired: the run is still one run, so nothing new
  const w8 = week(8);
  w8.games[0] = { ...w8.games[0], status: "retired" };
  assert.equal(streaksOf(run({ ...w8, ledger })).length, 0);

  // the same, from the answers alone, because the retired game still counts toward the streak
  assert.equal(streaksOf(run({ ...w8, ledger: [{ rule_key: "streak_week", day: "2026-12-07" }] })).length, 0);

  // earlier answers join the account: paid for Dec 8 first, then a run that now starts a day earlier
  const early = week(9, 1); // 1..9
  const paidFor8 = [{ rule_key: "streak_week", day: "2026-12-08" }];
  assert.equal(streaksOf(run({ ...early, ledger: paidFor8 })).length, 0, "Dec 1 joining moves the seventh day to Dec 7, but the run was already paid");
});

test("a streak is not broken by staff retiring a game in the middle of it", () => {
  const w = week(7);
  w.games[2] = { ...w.games[2], status: "retired" };
  assert.deepEqual(streaksOf(run({ ...w })).map((x) => x.day), ["2026-12-07"]);
  const noGames = run({ games: [], answers: [], ledger: week(7).answers.map((a) => ({ rule_key: "finish_round", day: a.created_at.slice(0, 10) })) });
  assert.deepEqual(streaksOf(noGames).map((x) => x.day), ["2026-12-07"], "the ledger alone keeps the days");
});

test("fourteen days in a row pay twice, once each seventh day", () => {
  assert.deepEqual(streaksOf(run({ ...week(14) })).map((x) => x.day), ["2026-12-07", "2026-12-14"]);
});

test("a play just before and just after midnight Mountain time is two days, including when the clocks change", () => {
  assert.deepEqual(streakRuns(["2026-03-07", "2026-03-08", "2026-03-09", "2026-03-11"]).map((x) => x.length), [1, 2, 3, 1]);
  for (const [before, after, d1, d2] of [
    ["2026-12-28T06:59:00Z", "2026-12-28T07:01:00Z", "2026-12-27", "2026-12-28"], // standard time: midnight is 07:00Z
    ["2026-11-01T05:59:00Z", "2026-11-01T06:01:00Z", "2026-10-31", "2026-11-01"], // the night the clocks go back
    ["2026-03-08T06:59:00Z", "2026-03-08T07:01:00Z", "2026-03-07", "2026-03-08"], // the night before they go forward
  ]) {
    const a = quiz(1, "2026-10-01T00:00:00Z", 1), b = quiz(2, "2026-10-01T00:00:00Z", 1);
    const r = run({ games: [a, b], answers: [...play(a, 1, before, 1), ...play(b, 1, after, 1)] });
    assert.deepEqual(r.awards.filter((x) => x.rule_key === "finish_round").map((x) => x.day).sort(), [d1, d2]);
  }
});

test("a locked What Happens Next? pick counts as a streak day, and pays nothing itself", () => {
  const pick = { id: 9, type: "predict", status: "published", published_at: "2026-12-26T00:00:00Z", payload: { question: "Pass?", options: ["Y", "N"], answer_date: "2027-01-30" } };
  const g = quiz(1, "2026-12-26T00:00:00Z", 1);
  const answers = [{ game_id: 9, question: questionKey("Pass?", ["Y", "N"]), choice: 0, created_at: "2026-12-27T16:00:00Z" }, ...play(g, 0, "2026-12-26T16:00:00Z", 1)];
  const r = run({ games: [pick, g], answers });
  assert.equal(total(r), 5, "only the finished one-question round pays");
  assert.deepEqual(streakRuns(["2026-12-26", "2026-12-27"]).map((x) => x.length), [1, 2]);
});

test("a rule that is switched off pays nothing; a missing rule is reported", () => {
  const g = quiz(1, "2026-12-27T14:00:00Z");
  const off = { ...RULES, perfect_round: { ...RULES.perfect_round, enabled: false } };
  const r = earnedAwards({ playerId: P, rules: off, games: [g], answers: play(g, 5, "2026-12-27T15:00:00Z"), published: [] });
  assert.equal(total(r), 55);
  assert.deepEqual(r.errors, []);
  const missing = earnedAwards({ playerId: P, rules: { correct_answer: RULES.correct_answer }, games: [g], answers: play(g, 5, "2026-12-27T15:00:00Z") });
  assert.ok(missing.errors.length > 0);
});

test("a question edited since it was answered no longer matches, and an unpublished game pays nothing", () => {
  const g = quiz(1, "2026-12-27T14:00:00Z");
  const stale = play(g, 5, "2026-12-27T15:00:00Z").map((a) => ({ ...a, question: "oldkey" + a.question.slice(0, 5) }));
  assert.equal(total(run({ games: [g], answers: stale })), 0);
  assert.equal(total(run({ games: [{ ...g, status: "draft" }], answers: play(g, 5, "2026-12-27T15:00:00Z") })), 0);
  assert.equal(total(run({ games: [{ ...g, status: "retired", published_at: null }], answers: play(g, 5, "2026-12-27T15:00:00Z") })), 0, "unpublishing clears published_at");
});

test("a round staff retired before the player registered still pays what it was worth when answered", () => {
  const old = quiz(1, "2026-12-25T08:00:00Z");
  const next = quiz(2, "2026-12-26T08:00:00Z");
  const retiredOld = { ...old, status: "retired" };
  assert.equal(total(run({ games: [retiredOld], published: [retiredOld, next], answers: play(old, 5, "2026-12-26T09:00:00Z") })), 75);
  assert.equal(total(run({ games: [retiredOld], published: [retiredOld, next], answers: play(old, 5, "2026-12-27T09:00:00Z") })), 0, "answered more than 24 hours after the newer one");
});

test("retiring the NEWER round does not make an older one look current again for answers given while it was live", () => {
  const old = quiz(1, "2026-12-25T08:00:00Z");
  const next = { ...quiz(2, "2026-12-26T08:00:00Z"), status: "retired", payload: { ...quiz(2, "x").payload, retired_at: "2026-12-29T08:00:00Z" } };
  assert.equal(total(run({ games: [old], published: [old, next], answers: play(old, 5, "2026-12-28T09:00:00Z") })), 0, "past 24 hours, while the newer one was live");
  assert.equal(total(run({ games: [old], published: [old, next], answers: play(old, 5, "2026-12-26T20:00:00Z") })), 75, "inside the 24 hours");
  assert.equal(total(run({ games: [old], published: [old, next], answers: play(old, 5, "2026-12-30T09:00:00Z") })), 75, "after the newer one was retired the site shows the older round again");
  const unknown = { ...next, payload: quiz(2, "x").payload };
  assert.equal(total(run({ games: [old], published: [old, unknown], answers: play(old, 5, "2026-12-28T09:00:00Z") })), 75, "a round retired before the time was recorded blocks nothing");
  const draft = { ...quiz(3, "2026-12-26T08:00:00Z"), status: "draft" };
  assert.equal(total(run({ games: [old], published: [old, draft], answers: play(old, 5, "2026-12-28T09:00:00Z") })), 75, "a draft replaced nothing");
});

test("a Daily News Quiz with no valid question does not retire a round", () => {
  const g = quiz(1, "2026-12-25T08:00:00Z");
  const broken = { id: 7, type: "quiz", status: "published", published_at: "2026-12-26T08:00:00Z", payload: { format: "daily_news", questions: [{ question: "x" }] } };
  assert.equal(kindOf(broken), null);
  assert.equal(total(run({ games: [g], published: [g, broken], answers: play(g, 5, "2026-12-28T09:00:00Z") })), 75);
});

test("a seventh-day bonus is not lost when earlier days join and shift the run by a multiple of seven", () => {
  const w = week(14); // Dec 1..14
  const ledger = [{ rule_key: "streak_week", day: "2026-12-14" }]; // earlier paid for Dec 8-14 only
  assert.deepEqual(streaksOf(run({ ...w, ledger })).map((x) => x.day), ["2026-12-07"]);
  const both = [{ rule_key: "streak_week", day: "2026-12-14" }, { rule_key: "streak_week", day: "2026-12-07" }];
  assert.equal(streaksOf(run({ ...w, ledger: both })).length, 0);
});

test("rewording a What Happens Next? question does not take its streak day away", () => {
  const pick = { id: 9, type: "predict", status: "published", published_at: "2026-12-01T00:00:00Z", payload: { question: "Pass bill?", options: ["Y", "N"], answer_date: "2027-01-30" } };
  const w = week(7);
  const answers = w.answers.filter((a) => a.created_at.slice(0, 10) !== "2026-12-03");
  const games = w.games.filter((g) => g.id !== 3);
  const picked = [{ game_id: 9, question: questionKey("Pass the bill?", ["Y", "N"]), choice: 0, created_at: "2026-12-03T18:00:00Z" }];
  assert.deepEqual(streaksOf(run({ games: [...games, pick], answers: [...answers, ...picked] })).map((x) => x.day), ["2026-12-07"]);
});

test("a bonus is dated in the week it is earned when an earlier day joins later", () => {
  // paid on Dec 8 when the run was Dec 2-8; Dec 1 joins and the player plays on to Dec 14
  const w = week(14);
  const r = streaksOf(run({ ...w, ledger: [{ rule_key: "streak_week", day: "2026-12-08" }] }));
  assert.deepEqual(r.map((x) => x.day), ["2026-12-14"]);
  // paid on Dec 14, then Dec 1-7 join: the new bonus is Dec 7
  assert.deepEqual(streaksOf(run({ ...w, ledger: [{ rule_key: "streak_week", day: "2026-12-14" }] })).map((x) => x.day), ["2026-12-07"]);
});

// A tiny in-memory database for awardPlayer.
function fakeDb({ answers = [], games = [], published = [], events = [], rules, saved = [], failSave = false }) {
  const rows = { game_answers: answers, games, point_events: events, game_rules: rules ?? Object.entries(RULES).map(([k, v]) => ({ key: k, ...v })) };
  const from = (table) => {
    let isList = false;
    const q = {
      select: (cols) => { if (String(cols).includes("payload") && table === "games" && String(cols).includes("status")) isList = true; return q; },
      eq: () => q, in: () => q, gte: () => q, order: () => q,
      range: async (a, b) => ({ data: (isList ? published : rows[table]).slice(a, b + 1), error: null }),
      then: (resolve) => resolve({ data: rows[table], error: null }),
    };
    return q;
  };
  return { saved, from, rpc: async (name, args) => { if (failSave) return { data: null, error: { message: "boom" } }; saved.push(...args.p_awards); return { data: args.p_awards.length, error: null }; } };
}

test("awardPlayer reads the answers, works out the awards and saves them", async () => {
  const g = quiz(1, "2026-12-27T14:00:00Z");
  const db = fakeDb({ answers: play(g, 5, "2026-12-27T15:00:00Z"), games: [g] });
  assert.deepEqual(await awardPlayer(db, P, [1]), { ok: true, added: 7, errors: [] });
  assert.equal(db.saved.reduce((s, a) => s + a.points, 0), 75);
});

test("awardPlayer gives nothing for a player with no answers, and never throws", async () => {
  assert.deepEqual(await awardPlayer(fakeDb({}), P, [1]), { ok: true, added: 0, errors: [] });
  const g = quiz(1, "2026-12-27T14:00:00Z");
  assert.ok((await awardPlayer(fakeDb({ answers: play(g, 5, "2026-12-27T15:00:00Z"), games: [g], failSave: true }), P)).error);
  assert.ok((await awardPlayer({ from: () => { throw new Error("down"); } }, P)).error);
  assert.ok((await awardPlayer(fakeDb({ rules: [] }), P)).error, "no rules, no built-in numbers");
});

test("awardPlayer settles again when staff correct a result while it pays (PP-108)", async () => {
  const question = "Pass the bill?";
  const game = { id: 9, type: "predict", status: "published", published_at: "2026-12-01T00:00:00Z", payload: { question, options: ["Y", "N"], answer_date: "2027-01-30", outcome: 0 } };
  const answers = [{ game_id: 9, question: questionKey(question, ["Y", "N"]), choice: 0, created_at: "2026-12-03T18:00:00Z" }];
  const events = [];
  const db = fakeDb({ answers, games: [game], events });
  const save = db.rpc;
  let flipped = false;
  db.rpc = async (name, args) => {
    const out = await save(name, args);
    events.push(...args.p_awards.filter((a) => a.rule_key === "correct_prediction"));
    if (!flipped) { flipped = true; game.payload = { ...game.payload, outcome: 1 }; } // staff correct the result right after the first payment
    return out;
  };
  const r = await awardPlayer(db, P, [9]);
  assert.equal(r.ok, true);
  const net = db.saved.filter((a) => a.rule_key === "correct_prediction").reduce((sum, a) => sum + a.points, 0);
  assert.equal(net, 0, "paid for the old result, then taken back: the player picked the old option");
});
