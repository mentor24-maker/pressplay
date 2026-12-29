// What a round has earned, as the game pages show it (PP-132).
import { test } from "node:test";
import assert from "node:assert/strict";
import { roundEarnings, summarize } from "./roundPoints.js";
import { chipFor, endOfRound, levelMoment, readToldLevel, saveToldLevel } from "./roundView.js";
import { questionKey } from "./questionKey.js";

const P = "11111111-1111-1111-1111-111111111111";
const V = "22222222-2222-4222-8222-222222222222";
const NOW = Date.parse("2026-12-29T18:00:00Z");
const questions = Array.from({ length: 3 }, (_, i) => ({ question: `Q${i}?`, options: ["a", "b"], answer: 1, explanation: "" }));
const game = { id: 1, type: "quiz", status: "published", published_at: "2026-12-29T08:00:00Z", payload: { local: true, questions } };
const key = (i) => questionKey(`Q${i}?`, ["a", "b"]);
const rules = (over = {}) => [
  { key: "correct_answer", label: "r", points: 10, enabled: true, ...over.correct_answer },
  { key: "finish_round", label: "f", points: 5, enabled: true, ...over.finish_round },
  { key: "perfect_round", label: "p", points: 20, enabled: true, ...over.perfect_round },
];
const answers = (who, choices, at = NOW - 60000) => choices.map((c, i) => ({ game_id: 1, question: key(i), choice: c, created_at: new Date(at + i * 1000).toISOString(), ...who }));

/** A stand-in database: each table is a list of rows; eq / in / gte filter them, the rest is ignored. */
function fake(tables) {
  return { from(name) {
    let rows = [...(tables[name] ?? [])];
    const q = {
      select: () => q, order: () => q, limit: () => q, range: () => q,
      eq: (c, v) => { rows = rows.filter((r) => r[c] === v); return q; },
      in: (c, vs) => { rows = rows.filter((r) => vs.includes(r[c])); return q; },
      gte: (c, v) => { rows = rows.filter((r) => r[c] >= v); return q; },
      maybeSingle: () => Promise.resolve({ data: rows[0] ?? null, error: null }),
      then: (ok, bad) => Promise.resolve({ data: rows, error: null }).then(ok, bad),
    };
    return q;
  } };
}
const base = (extra = {}) => ({ game_rules: rules(extra.rules), games: [game], game_levels: [{ id: 1, name: "Newcomer", min_points: 0 }, { id: 2, name: "Headline Reader", min_points: 50 }], profiles: [{ id: P, top_level: null }], point_events: [], game_answers: [], ...extra.tables });

test("a signed-in player's points are the ledger's, and an award not in it yet is waiting", async () => {
  const ev = [{ player_id: P, game_id: 1, rule_key: "correct_answer", award_key: `correct:1:${key(0)}:${P}`, points: 10, day: "2026-12-29" }];
  const db = fake(base({ tables: { game_answers: answers({ player_id: P }, [1, 1, 0]), point_events: ev } }));
  const r = await roundEarnings(db, { playerId: P, gameId: 1, now: NOW });
  assert.equal(r.registered, true);
  assert.equal(r.paid, 10, "only what the ledger holds counts as paid");
  assert.equal(r.waiting, true);
  assert.equal(chipFor(r, key(0), 1).show, "points");
  assert.equal(chipFor(r, key(1), 1).show, "wait");
  assert.equal(chipFor(r, key(2), 0).show, "none", "a wrong answer earns nothing");
  assert.equal(endOfRound(r).total, 10);
  assert.equal(endOfRound(r).waiting, true);
});

test("once everything is in the ledger the round's points equal the ledger rows", async () => {
  const ev = [
    { rule_key: "correct_answer", award_key: `correct:1:${key(0)}:${P}`, points: 10 },
    { rule_key: "correct_answer", award_key: `correct:1:${key(1)}:${P}`, points: 10 },
    { rule_key: "finish_round", award_key: `finish:1:${P}`, points: 5 },
  ].map((e) => ({ ...e, player_id: P, game_id: 1 }));
  const db = fake(base({ tables: { game_answers: answers({ player_id: P }, [1, 1, 0]), point_events: ev } }));
  const end = endOfRound(await roundEarnings(db, { playerId: P, gameId: 1, now: NOW }));
  assert.equal(end.kind, "earned");
  assert.equal(end.total, 25);
  assert.equal(end.waiting, false);
  assert.deepEqual(end.lines.map((l) => l.label), ["2 right answers", "Finishing the round"]);
});

test("a visitor sees what the round would have earned, never as paid", async () => {
  const db = fake(base({ tables: { game_answers: answers({ visitor: V }, [1, 1, 1]) } }));
  const r = await roundEarnings(db, { visitor: V, gameId: 1, now: NOW });
  assert.equal(r.registered, false);
  const end = endOfRound(r);
  assert.equal(end.kind, "would");
  assert.equal(end.total, 55);
  assert.equal(chipFor(r, key(0), 1).show, "none", "no per-question points for a visitor");
});

test("a rule that is switched off shows no points", async () => {
  const db = fake(base({ rules: { perfect_round: { enabled: false }, finish_round: { enabled: false } }, tables: { game_answers: answers({ visitor: V }, [1, 1, 1]) } }));
  assert.equal(endOfRound(await roundEarnings(db, { visitor: V, gameId: 1, now: NOW })).total, 30);
});

test("a round that no longer pays shows nothing", async () => {
  const newer = { ...game, id: 2, published_at: "2026-12-27T08:00:00Z" };
  const old = { ...game, published_at: "2026-12-25T08:00:00Z" };
  const db = fake(base({ tables: { games: [old, { ...newer, published_at: "2026-12-26T08:00:00Z" }], game_answers: answers({ player_id: P }, [1, 1, 1]) } }));
  const r = await roundEarnings(db, { playerId: P, gameId: 1, now: NOW });
  assert.deepEqual(r.items, []);
  assert.equal(endOfRound(r).kind, "none");
});

test("a round finished long ago, or an answer that differs from the saved one, shows no new points", async () => {
  const old = NOW - 2 * 86400000;
  const db = fake(base({ tables: { game_answers: answers({ player_id: P }, [1, 1, 1], old), point_events: [] } }));
  const r = await roundEarnings(db, { playerId: P, gameId: 1, now: NOW });
  assert.equal(endOfRound(r).kind, "before");
  assert.equal(chipFor(r, key(0), 1).show, "before");
  const fresh = await roundEarnings(fake(base({ tables: { game_answers: answers({ player_id: P }, [1, 1, 1]) } })), { playerId: P, gameId: 1, now: NOW });
  assert.equal(chipFor(fresh, key(0), 0).show, "before", "the saved answer was another one");
});

test("with no game it returns only the player's level; the highest level held is kept", async () => {
  const ev = [{ player_id: P, game_id: 9, rule_key: "correct_answer", award_key: "x", points: 60 }];
  const r = await roundEarnings(fake(base({ tables: { point_events: ev } })), { playerId: P, now: NOW });
  assert.equal(r.level.name, "Headline Reader");
  const kept = await roundEarnings(fake(base({ tables: { point_events: [], profiles: [{ id: P, top_level: 2 }] } })), { playerId: P, now: NOW });
  assert.equal(kept.level.name, "Headline Reader");
  assert.deepEqual(r.items, []);
});

test("a failed read is an error, never a number", async () => {
  const db = { from: () => ({ select: () => ({ then: (ok) => ok({ data: null, error: { message: "down" } }) }) }) };
  assert.ok((await roundEarnings(db, { playerId: P, gameId: 1 })).error);
});

test("summarize ignores the streak bonus and shows ledger points, not the rule's", () => {
  const awards = [{ rule_key: "streak_week", award_key: "s", points: 25 }, { rule_key: "finish_round", award_key: "f", points: 5 }];
  const s = summarize({ awards, ledger: new Map([["f", { points: 7 }]]), registered: true });
  assert.deepEqual(s.items.map((i) => [i.rule, i.points, i.paid]), [["finish_round", 7, true]]);
});

test("a new level is announced once, and never at the first visit", () => {
  const level = { id: 2, name: "Headline Reader", min_points: 50 };
  assert.equal(levelMoment(null, level).announce, null);
  assert.equal(levelMoment(null, level).store, 50);
  assert.equal(levelMoment(0, level).announce, level);
  assert.equal(levelMoment(50, level).announce, null, "not again on reload");
  assert.equal(levelMoment(50, { id: 1, name: "Newcomer", min_points: 0 }).store, 50, "never lowered");
  const mem = new Map(); const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  assert.equal(readToldLevel(storage, P), null);
  saveToldLevel(storage, P, 50);
  assert.equal(readToldLevel(storage, P), 50);
});
