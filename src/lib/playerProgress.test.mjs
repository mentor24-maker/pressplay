// What the player dashboard shows (PP-128).
import { test } from "node:test";
import assert from "node:assert/strict";
import { streakSummary, todaysGames, waitingPredictions, recentAnswers, loadProgress } from "./playerProgress.js";
import { streakRunList, earnedAwards } from "./pointsEarned.js";
import { questionKey } from "./questionKey.js";

const P = "11111111-1111-1111-1111-111111111111";
const TODAY = "2026-12-28";
const RULES = {
  correct_answer: { label: "r", points: 10, enabled: true }, finish_round: { label: "f", points: 5, enabled: true },
  perfect_round: { label: "p", points: 20, enabled: true }, correct_prediction: { label: "c", points: 20, enabled: true },
  streak_week: { label: "s", points: 25, enabled: true },
};
const LEVELS = [{ id: 1, name: "Newcomer", min_points: 0 }, { id: 2, name: "Headline Reader", min_points: 50 }];
const quiz = (id, n = 2, extra = {}) => ({ id, type: "quiz", status: "published", published_at: "2026-12-28T14:00:00Z", payload: { local: true, questions: Array.from({ length: n }, (_, i) => ({ question: `Q${i}?`, options: ["a", "b"], answer: 1, explanation: "" })) }, ...extra });
const news = (id) => ({ ...quiz(id), payload: { format: "daily_news", questions: quiz(id).payload.questions } });
const key = (i) => questionKey(`Q${i}?`, ["a", "b"]);
const predict = (id, outcome, extra = {}) => ({ id, type: "predict", status: "published", published_at: "2026-12-27T14:00:00Z", payload: { question: "Will it rain?", options: ["Yes", "No"], answer_date: "2026-12-30", ...(outcome === undefined ? {} : { outcome }) }, ...extra });
const pkey = questionKey("Will it rain?", ["Yes", "No"]);
const ans = (game_id, question, choice, created_at, id = 1) => ({ id, game_id, question, choice, created_at });

test("streak: one that ended yesterday is alive today; one that missed a whole day is 0", () => {
  assert.deepEqual(streakSummary(streakRunList(["2026-12-25", "2026-12-26", "2026-12-27"]), TODAY), { current: 3, longest: 3, playedToday: false });
  assert.deepEqual(streakSummary(streakRunList(["2026-12-26", "2026-12-27", "2026-12-28"]), TODAY), { current: 3, longest: 3, playedToday: true });
  assert.deepEqual(streakSummary(streakRunList(["2026-12-24", "2026-12-25", "2026-12-26"]), TODAY), { current: 0, longest: 3, playedToday: false });
  assert.deepEqual(streakSummary(streakRunList(["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-27"]), TODAY), { current: 1, longest: 4, playedToday: false });
  assert.deepEqual(streakSummary(streakRunList([]), TODAY), { current: 0, longest: 0, playedToday: false });
});

test("earnedAwards hands the dashboard the same runs its streak bonus is paid from", () => {
  const g = quiz(1, 2);
  const answers = [ans(1, key(0), 1, "2026-12-27T15:00:00Z"), ans(1, key(1), 1, "2026-12-27T15:01:00Z")];
  const r = earnedAwards({ playerId: P, rules: RULES, answers, games: [g], published: [], payGames: [], today: TODAY });
  assert.deepEqual(r.runs, [["2026-12-27"]]);
  assert.deepEqual(r.awards, [], "payGames: [] pays nothing");
});

test("today's games: played, not played, and nothing published", () => {
  const games = [quiz(1, 2), news(2)]; // Know Your City (the local quiz) and the Daily News Quiz
  const answers = [ans(2, key(0), 1, "x"), ans(2, key(1), 0, "x"), ans(1, key(0), 1, "x")];
  const by = Object.fromEntries(todaysGames({ games, answers, today: TODAY }).map((g) => [g.kind, g.state]));
  assert.deepEqual(by, { daily_news: "played", know_your_city: "todo", satire: "none", predict: "none" });
});

test("today's games: What Happens Next? counts the questions still open", () => {
  const open = predict(5);
  assert.equal(todaysGames({ games: [open], answers: [], today: TODAY }).find((g) => g.kind === "predict").state, "todo");
  assert.equal(todaysGames({ games: [open], answers: [ans(5, pkey, 0, "x")], today: TODAY }).find((g) => g.kind === "predict").state, "played");
  assert.equal(todaysGames({ games: [predict(5, 0)], answers: [], today: TODAY }).find((g) => g.kind === "predict").state, "none", "a decided question is closed");
});

test("predictions waiting: only those with no recorded result, and only on the question as written now", () => {
  const games = [predict(5), predict(6, 1), predict(7)];
  const answers = [ans(5, pkey, 0, "2026-12-27T10:00:00Z", 1), ans(6, pkey, 1, "2026-12-27T10:00:00Z", 2), ans(7, "oldkey", 0, "2026-12-27T10:00:00Z", 3)];
  const waiting = waitingPredictions({ games, answers, today: TODAY });
  assert.deepEqual(waiting.map((w) => [w.gameId, w.pick]), [[5, "Yes"]]);
});

test("the last five answers: newest first, marked right, wrong or waiting", () => {
  const games = [news(2), predict(5)];
  const answers = [
    ans(2, key(0), 1, "2026-12-28T10:00:00Z", 1), ans(2, key(1), 0, "2026-12-28T10:01:00Z", 2), ans(5, pkey, 0, "2026-12-28T10:02:00Z", 3),
    ans(2, "gone", 0, "2026-12-28T09:00:00Z", 4),
    ...Array.from({ length: 4 }, (_, i) => ans(2, key(0), 1, `2026-12-20T10:0${i}:00Z`, 10 + i)),
  ];
  const recent = recentAnswers({ games, answers, today: TODAY });
  assert.equal(recent.length, 5);
  assert.deepEqual(recent.slice(0, 3).map((r) => [r.game, r.result]), [["What Happens Next?", "waiting"], ["Daily News Quiz", "wrong"], ["Daily News Quiz", "right"]]);
  assert.equal(recent[3].result, null, "an edited question cannot be marked");
});

// A tiny in-memory database, with the 1,000-row page limit.
function fakeDb({ profile = { id: P, display_name: "Sam", top_level: null }, events = [], answers = [], games = [], fail = null }) {
  const updates = [];
  const db = {
    updates,
    from(table) {
      const q = { filters: [], range: null };
      const api = {
        select: () => api, limit: (n) => { q.limit = n; return api; },
        order: (col, o) => { if (o) q.sort = [col, o.ascending !== false]; return api; },
        eq: (col, value) => { if (col !== "player_id") q.filters.push((r) => r[col] === value); return api; }, // the fake holds one player's rows
        in: (col, values) => { q.filters.push((r) => values.includes(r[col])); return api; },
        or: () => api, update: (values) => { q.update = values; return api; },
        range: (from, to) => { q.range = [from, to]; return api; },
        maybeSingle: () => Promise.resolve(fail === "profile" ? { data: null, error: { message: "down" } } : { data: profile, error: null }),
        then: (resolve) => {
          if (fail === table) return resolve({ data: null, error: { message: "down" } });
          if (q.update) { updates.push(q.update); return resolve({ data: [{ id: P }], error: null }); }
          const source = { point_events: events, game_answers: answers, games, game_levels: LEVELS, game_rules: Object.entries(RULES).map(([key, r]) => ({ key, ...r })) }[table];
          let rows = source.filter((r) => q.filters.every((f) => f(r)));
          if (q.sort) rows = [...rows].sort((a, b) => (a[q.sort[0]] < b[q.sort[0]] ? -1 : a[q.sort[0]] > b[q.sort[0]] ? 1 : 0) * (q.sort[1] ? 1 : -1));
          if (q.limit) rows = rows.slice(0, q.limit);
          const [from, to] = q.range ?? [0, rows.length];
          return resolve({ data: rows.slice(from, to + 1), error: null });
        },
      };
      return api;
    },
  };
  return db;
}

test("the total is the sum of every ledger row, negative ones included, past 1,000 rows", async () => {
  const events = Array.from({ length: 2300 }, () => ({ rule_key: "correct_answer", points: 1, day: TODAY }));
  events.push({ rule_key: "correct_prediction", points: -20, day: TODAY });
  const r = await loadProgress(fakeDb({ events }), P, { today: TODAY });
  assert.equal(r.progress.total, 2280);
});

test("a player with no answers gets zeros and a hasAnswers flag the page turns into a welcome", async () => {
  const r = await loadProgress(fakeDb({}), P, { today: TODAY });
  assert.equal(r.progress.hasAnswers, false);
  assert.equal(r.progress.total, 0);
  assert.equal(r.progress.level.level.name, "Newcomer");
  assert.deepEqual(r.progress.streak, { current: 0, longest: 0, playedToday: false });
});

test("a played round shows up as played, with its streak day and last answers", async () => {
  const g = news(2);
  const answers = [ans(2, key(0), 1, "2026-12-27T15:00:00Z", 1), ans(2, key(1), 1, "2026-12-27T15:01:00Z", 2)];
  const events = [{ rule_key: "finish_round", points: 5, day: "2026-12-27" }, { rule_key: "correct_answer", points: 10, day: "2026-12-27" }];
  const r = await loadProgress(fakeDb({ events, answers, games: [g] }), P, { today: TODAY });
  assert.equal(r.progress.total, 15);
  assert.deepEqual(r.progress.streak, { current: 1, longest: 1, playedToday: false });
  assert.equal(r.progress.today.find((x) => x.kind === "daily_news").state, "played");
  assert.equal(r.progress.recent.length, 2);
});

test("an earned level that was never saved is saved now, and only ever raised", async () => {
  const db = fakeDb({ events: [{ rule_key: "x", points: 60, day: TODAY }] });
  const r = await loadProgress(db, P, { today: TODAY });
  assert.equal(r.progress.level.level.id, 2);
  assert.deepEqual(db.updates, [{ top_level: 2 }]);
  const kept = fakeDb({ profile: { id: P, display_name: "Sam", top_level: 2 }, events: [{ rule_key: "x", points: 10, day: TODAY }] });
  const again = await loadProgress(kept, P, { today: TODAY });
  assert.equal(again.progress.level.level.id, 2, "the saved level is shown even though the total fell back");
  assert.deepEqual(kept.updates, []);
});

test("an account with no profile gets a plain answer, and a failed read is an error, never zeros", async () => {
  assert.deepEqual(await loadProgress(fakeDb({ profile: null }), P), { noProfile: true });
  for (const fail of ["profile", "point_events", "game_answers", "game_levels", "game_rules", "games"]) {
    const r = await loadProgress(fakeDb({ fail }), P, { today: TODAY });
    assert.ok(r.error, `${fail} failing is reported`);
    assert.equal(r.progress, undefined);
  }
  assert.ok((await loadProgress({ from: () => { throw new Error("down"); } }, P)).error);
});

test("a live game is found however many newer games of other kinds there are (each type is read on its own)", async () => {
  const stamp = (n) => `2026-12-${String(10 + (n % 18)).padStart(2, "0")}T14:00:00Z`;
  const fillers = Array.from({ length: 45 }, (_, i) => ({ ...predict(100 + i), published_at: `2026-12-28T${String(i % 24).padStart(2, "0")}:30:00Z`, payload: { question: `Q${i}`, options: ["a", "b"], answer_date: "2026-12-30", outcome: 0 } }));
  const city = { ...quiz(7), published_at: stamp(1) };
  const r = await loadProgress(fakeDb({ games: [...fillers, city] }), P, { today: TODAY });
  assert.equal(r.progress.today.find((x) => x.kind === "know_your_city").state, "todo");
});

test("a prediction retired before its result was recorded is not waiting, and is not shown as waiting", () => {
  const retired = predict(5, undefined, { status: "retired" });
  const answers = [ans(5, pkey, 0, "2026-12-27T10:00:00Z", 1)];
  assert.deepEqual(waitingPredictions({ games: [retired], answers, today: TODAY }), []);
  assert.equal(recentAnswers({ games: [retired], answers, today: TODAY })[0].result, "closed");
  assert.equal(recentAnswers({ games: [predict(5)], answers, today: TODAY })[0].result, "waiting");
});
