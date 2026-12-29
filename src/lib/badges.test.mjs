// Badges (PP-133).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { countAwards, measureValue, badgesDue, checkBadges, badgeProgress, gameAddress, pictureName, recentBadges } from "./badges.js";
import { badgeMoment } from "./roundView.js";

const P = "00000000-0000-4000-8000-000000000001";
const BADGES = [
  { key: "first_round", name: "First Round", description: "d", picture: "first-round", measure: "rounds_finished", target: 1, game: null, status: "active" },
  { key: "perfect_round", name: "Perfect Round", description: "d", picture: "perfect-round", measure: "perfect_rounds", target: 1, game: null, status: "active" },
  { key: "streak_7", name: "Seven", description: "d", picture: "streak-7", measure: "streak_days", target: 7, game: null, status: "active" },
  { key: "streak_30", name: "Thirty", description: "d", picture: "streak-30", measure: "streak_days", target: 30, game: null, status: "active" },
  { key: "called_it", name: "Called It", description: "d", picture: "called-it", measure: "correct_predictions", target: 1, game: null, status: "active" },
  { key: "oracle", name: "Oracle", description: "d", picture: "oracle", measure: "correct_predictions", target: 10, game: null, status: "active" },
  { key: "local_expert", name: "Local Expert", description: "d", picture: "local-expert", measure: "correct_answers", target: 50, game: "know-your-city", status: "active" },
  { key: "satire_spotter", name: "Satire Spotter", description: "d", picture: "satire-spotter", measure: "correct_answers", target: 50, game: "fact-fiction-satire", status: "active" },
];
const GAMES = [
  { id: 1, type: "quiz", payload: { local: true, questions: [{ question: "Q?", options: ["a", "b"], answer: 0 }] } },
  { id: 2, type: "satire", payload: {} },
];

const answer = (n, gameId) => ({ rule_key: "correct_answer", points: 10, game_id: gameId, question: `q${n}`, award_key: `correct:${gameId}:q${n}:${P}` });
const answers = (count, gameId) => Array.from({ length: count }, (_, i) => answer(i, gameId));
const predict = (gameId, points, n) => ({ rule_key: "correct_prediction", points, game_id: gameId, question: null, award_key: `predict:${gameId}:${P}:${n}` });
const addressOf = (id) => ({ 1: "know-your-city", 2: "fact-fiction-satire" })[id] ?? null;
const dueKeys = (o) => badgesDue({ badges: BADGES, held: [], addressOf, log: () => {}, ...o }).map((d) => d.badge.key);

test("a badge is given at exactly its target and not one before", () => {
  assert.deepEqual(dueKeys({ events: answers(49, 1) }), []);
  assert.deepEqual(dueKeys({ events: answers(50, 1) }), ["local_expert"]);
  assert.deepEqual(dueKeys({ events: answers(50, 2) }), ["satire_spotter"]);
  assert.deepEqual(dueKeys({ events: [] }), []);
  const rounds = (rule, n) => Array.from({ length: n }, (_, i) => ({ rule_key: rule, points: 5, game_id: i + 1, question: null, award_key: `${rule}:${i}` }));
  assert.deepEqual(dueKeys({ events: rounds("finish_round", 1) }), ["first_round"]);
  assert.deepEqual(dueKeys({ events: rounds("perfect_round", 1) }), ["perfect_round"]);
  assert.deepEqual(dueKeys({ events: [], streakLongest: 6 }), []);
  assert.deepEqual(dueKeys({ events: [], streakLongest: 7 }), ["streak_7"]);
  assert.deepEqual(dueKeys({ events: [], streakLongest: 30 }), ["streak_7", "streak_30"]);
  const predictions = (n) => Array.from({ length: n }, (_, i) => predict(i + 1, 20, 1));
  assert.deepEqual(dueKeys({ events: predictions(9) }), ["called_it"]);
  assert.deepEqual(dueKeys({ events: predictions(10) }), ["called_it", "oracle"]);
});

test("an award taken back does not count, and one paid again does", () => {
  assert.equal(countAwards([predict(1, 20, 1), predict(1, -20, 2)], "correct_prediction").total, 0);
  assert.equal(countAwards([predict(1, 20, 1), predict(1, -20, 2), predict(1, 20, 3)], "correct_prediction").total, 1);
  // a deleted game: no game id, the award key still tells the rows apart from another game's
  const gone = (points, n) => ({ ...predict(7, points, n), game_id: null });
  assert.equal(countAwards([gone(20, 1), gone(-20, 2)], "correct_prediction").total, 0);
  assert.equal(countAwards([gone(20, 1), { ...predict(8, 20, 1), game_id: null }], "correct_prediction").total, 2);
});

test("a deleted game's awards count for all-games badges and not for a one-game badge", () => {
  const orphans = answers(50, 1).map((e) => ({ ...e, game_id: null }));
  assert.deepEqual(dueKeys({ events: orphans }), []);
  assert.equal(measureValue({ measure: "correct_answers", game: null }, { events: orphans }), 50);
});

test("a badge already held, a retired badge and an unknown measure are never given", () => {
  assert.deepEqual(badgesDue({ badges: BADGES, held: ["local_expert"], events: answers(50, 1), addressOf }), []);
  const retired = BADGES.map((b) => (b.key === "local_expert" ? { ...b, status: "retired" } : b));
  assert.deepEqual(badgesDue({ badges: retired, held: [], events: answers(50, 1), addressOf }), []);
  const logged = [];
  const odd = [{ key: "x", measure: "moon_phases", target: 1, status: "active" }];
  assert.deepEqual(badgesDue({ badges: odd, held: [], events: [], log: (m) => logged.push(m) }), []);
  assert.equal(logged.length, 1);
  assert.deepEqual(badgeProgress({ badges: odd, held: [], events: [], log: () => {} }), { earned: [], toGo: [] });
});

// An in-memory database for checkBadges.
function memDb({ events = [], held = [], badges = BADGES, failBadgesRead = false, failInsert = false } = {}) {
  const t = { game_badges: badges, player_badges: held.map((k) => ({ player_id: P, badge_key: k, earned_at: "2026-12-01T00:00:00Z" })), point_events: events.map((e, i) => ({ id: i + 1, player_id: P, ...e })), games: GAMES };
  let writes = 0;
  const from = (table) => {
    let rows = t[table]; let upsert = null; let range = null;
    const q = {
      select: () => q, eq: (k, v) => { rows = rows.filter((r) => r[k] === v); return q; }, in: (k, v) => { rows = rows.filter((r) => v.includes(r[k])); return q; },
      gte: () => q, order: () => q, limit: () => q, range: (a, b) => { range = [a, b]; return q; },
      upsert: (list) => { upsert = list; return q; },
      then: (resolve) => {
        if (failBadgesRead && table === "game_badges") return resolve({ data: null, error: { message: "badges unreadable" } });
        if (upsert) {
          if (failInsert) return resolve({ data: null, error: { message: "no insert" } });
          const added = [];
          for (const r of upsert) if (!t.player_badges.some((h) => h.player_id === r.player_id && h.badge_key === r.badge_key)) { t.player_badges.push({ ...r, earned_at: "2026-12-29T00:00:00Z" }); added.push(r); writes += 1; }
          return resolve({ data: added, error: null });
        }
        return resolve({ data: range ? rows.slice(range[0], range[1] + 1) : rows, error: null });
      },
    };
    return q;
  };
  return { t, from, writes: () => writes };
}

test("checking twice, or twice at once, gives a badge once", async () => {
  const db = memDb({ events: answers(50, 1) });
  const [a, b] = await Promise.all([checkBadges(db, P), checkBadges(db, P)]);
  assert.equal(a.given.length + b.given.length, 1, "one check gives it; the other finds it given");
  assert.deepEqual((await checkBadges(db, P)).given, []);
  assert.equal(db.t.player_badges.length, 1);
});

test("report-only mode writes nothing and says what it would give, counting awards not saved yet", async () => {
  const db = memDb({ events: answers(49, 1) });
  const would = await checkBadges(db, P, { dryRun: true, pending: [answer(99, 1)] });
  assert.deepEqual(would.given, ["local_expert"]);
  assert.equal(db.writes(), 0);
  assert.equal(db.t.player_badges.length, 0);
});

test("the streak badges use the runs handed in, and wait without them", async () => {
  const run = (n) => Array.from({ length: n }, (_, i) => `2026-12-${String(i + 1).padStart(2, "0")}`);
  assert.deepEqual((await checkBadges(memDb(), P, { streakRuns: [run(3), run(7)] })).given, ["streak_7"]);
  assert.deepEqual((await checkBadges(memDb(), P)).given, []);
});

test("a failed check reports an error and never throws", async () => {
  assert.ok((await checkBadges(memDb({ failBadgesRead: true }), P)).error);
  assert.ok((await checkBadges(memDb({ events: answers(50, 1), failInsert: true }), P)).error);
  assert.ok((await checkBadges({ from() { throw new Error("down"); } }, P)).error);
});

test("a retired badge is not given to anyone new and those who hold it keep it", async () => {
  const retired = BADGES.map((b) => (b.key === "local_expert" ? { ...b, status: "retired" } : b));
  const db = memDb({ events: answers(60, 1), badges: retired, held: ["satire_spotter"] });
  assert.deepEqual((await checkBadges(db, P)).given, []);
  const heldRetired = memDb({ events: [], badges: retired, held: ["local_expert"] });
  await checkBadges(heldRetired, P);
  assert.equal(heldRetired.t.player_badges.length, 1);
});

test("correcting a prediction result takes no badge away", async () => {
  const db = memDb({ events: [predict(1, 20, 1)] });
  assert.deepEqual((await checkBadges(db, P)).given, ["called_it"]);
  db.t.point_events.push({ id: 9, player_id: P, ...predict(1, -20, 2) });
  assert.deepEqual((await checkBadges(db, P)).given, []);
  assert.deepEqual(db.t.player_badges.map((r) => r.badge_key), ["called_it"], "the badge stays");
});

test("the dashboard shows earned badges with their dates and progress on the rest", () => {
  const shown = badgeProgress({
    badges: BADGES, held: [{ badge_key: "first_round", earned_at: "2026-12-20T10:00:00Z" }], events: answers(32, 1), streakLongest: 3, addressOf, log: () => {},
  });
  assert.deepEqual(shown.earned.map((b) => [b.key, b.earnedAt]), [["first_round", "2026-12-20T10:00:00Z"]]);
  const local = shown.toGo.find((b) => b.key === "local_expert");
  assert.deepEqual([local.value, local.target], [32, 50]);
  assert.equal(shown.toGo.find((b) => b.key === "streak_7").value, 3);
  assert.equal(shown.toGo.find((b) => b.key === "satire_spotter").value, 0);
  const retired = BADGES.map((b) => (b.key === "oracle" ? { ...b, status: "retired" } : b));
  assert.ok(!badgeProgress({ badges: retired, held: [], events: [], addressOf }).toGo.some((b) => b.key === "oracle"), "a retired badge nobody holds is hidden");
  assert.ok(badgeProgress({ badges: retired, held: [{ badge_key: "oracle", earned_at: "2026-12-01T00:00:00Z" }], events: [], addressOf }).earned.some((b) => b.key === "oracle"), "its holders still see it");
  const over = badgeProgress({ badges: BADGES, held: [], events: answers(80, 1), addressOf }).toGo.find((b) => b.key === "local_expert");
  assert.equal(over.value, 50, "progress never passes the target");
});

test("game addresses, picture names and the end-of-round announcement", () => {
  assert.equal(gameAddress({ type: "predict" }), "what-happens-next");
  assert.equal(gameAddress({ type: "satire" }), "fact-fiction-satire");
  assert.equal(gameAddress(null), null);
  assert.equal(pictureName("first-round"), "first-round");
  assert.equal(pictureName("../x"), "");
  const badges = [{ key: "first_round", name: "First Round" }, { key: "perfect_round", name: "Perfect" }];
  const first = badgeMoment([], badges);
  assert.deepEqual(first.announce.map((b) => b.key), ["first_round", "perfect_round"]);
  assert.deepEqual(badgeMoment(first.store, badges).announce, [], "a reload does not say it again");
  assert.deepEqual(badgeMoment(["first_round"], badges).announce.map((b) => b.key), ["perfect_round"]);
  assert.deepEqual(badgeMoment(null, undefined).announce, []);
});

test("recentBadges names the badges earned since a round began", async () => {
  const t = { player_badges: [{ badge_key: "first_round", earned_at: "2026-12-29T10:00:00Z", player_id: P }], game_badges: BADGES };
  const db = { from: (table) => { const q = { select: () => q, eq: () => q, gte: () => q, order: () => q, in: () => q, limit: () => q, then: (r) => r({ data: t[table], error: null }) }; return q; } };
  const got = await recentBadges(db, P, "2026-12-29T09:00:00Z");
  assert.deepEqual(got.badges.map((b) => b.key), ["first_round"]);
  assert.equal(got.badges[0].picture, "first-round");
});

test("each of the eight pictures exists and has text a screen reader can read", () => {
  for (const b of BADGES) {
    const file = new URL(`../../public/badges/${b.picture}.svg`, import.meta.url);
    assert.ok(existsSync(file), `${b.picture}.svg is missing`);
    const svg = readFileSync(file, "utf8");
    assert.match(svg, /role="img"/);
    assert.match(svg, new RegExp(`<title[^>]*>${b.name.replace(/[-]/g, "-")} badge</title>`.replace("Seven", "Seven-Day Streak").replace("Thirty", "Thirty-Day Streak")));
  }
});
