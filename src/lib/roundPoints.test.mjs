// What a round has earned, as the game pages show it (PP-132).
import { test } from "node:test";
import assert from "node:assert/strict";
import { roundEarnings, summarize } from "./roundPoints.js";
import { chipFor, endOfRound, levelMoment, lookUntil, noteMoment, readToldLevel, saveToldLevel } from "./roundView.js";
import { afterRegistering } from "./afterRegistering.js";
import { questionKey } from "./questionKey.js";

const P = "11111111-1111-1111-1111-111111111111";
const V = "22222222-2222-4222-8222-222222222222";
const NOW = Date.parse("2026-12-29T18:00:00Z");
const questions = Array.from({ length: 3 }, (_, i) => ({ question: `Q${i}?`, options: ["a", "b"], answer: 1, explanation: "" }));
const game = { id: 1, type: "quiz", status: "published", published_at: "2026-12-29T08:00:00Z", payload: { local: true, questions } };
const key = (i) => questionKey(`Q${i}?`, ["a", "b"]);
const allFresh = [0, 1, 2].map(key); // every answer was the first saved (what /api/answers says)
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
  assert.equal(chipFor(r, key(0), true).show, "points");
  assert.equal(chipFor(r, key(1), true).show, "wait");
  assert.equal(chipFor(r, key(2), true).show, "none", "a wrong answer earns nothing");
  assert.equal(endOfRound(r, allFresh).total, 10);
  assert.equal(endOfRound(r, allFresh).waiting, true);
});

test("once everything is in the ledger the round's points equal the ledger rows", async () => {
  const ev = [
    { rule_key: "correct_answer", award_key: `correct:1:${key(0)}:${P}`, points: 10 },
    { rule_key: "correct_answer", award_key: `correct:1:${key(1)}:${P}`, points: 10 },
    { rule_key: "finish_round", award_key: `finish:1:${P}`, points: 5 },
  ].map((e) => ({ ...e, player_id: P, game_id: 1 }));
  const db = fake(base({ tables: { game_answers: answers({ player_id: P }, [1, 1, 0]), point_events: ev } }));
  const end = endOfRound(await roundEarnings(db, { playerId: P, gameId: 1, now: NOW }), allFresh);
  assert.equal(end.kind, "earned");
  assert.equal(end.total, 25);
  assert.equal(end.waiting, false);
  assert.deepEqual(end.lines.map((l) => l.label), ["2 right answers", "Finishing the round"]);
});

test("a visitor sees what the round would have earned, never as paid", async () => {
  const db = fake(base({ tables: { game_answers: answers({ visitor: V }, [1, 1, 1]) } }));
  const r = await roundEarnings(db, { visitor: V, gameId: 1, now: NOW });
  assert.equal(r.registered, false);
  const end = endOfRound(r, allFresh);
  assert.equal(end.kind, "would");
  assert.equal(end.total, 55);
  assert.equal(chipFor(r, key(0), true).show, "none", "no per-question points for a visitor");
});

test("a rule that is switched off shows no points", async () => {
  const db = fake(base({ rules: { perfect_round: { enabled: false }, finish_round: { enabled: false } }, tables: { game_answers: answers({ visitor: V }, [1, 1, 1]) } }));
  assert.equal(endOfRound(await roundEarnings(db, { visitor: V, gameId: 1, now: NOW }), allFresh).total, 30);
});

test("a round that no longer pays shows nothing", async () => {
  const newer = { ...game, id: 2, published_at: "2026-12-27T08:00:00Z" };
  const old = { ...game, published_at: "2026-12-25T08:00:00Z" };
  const db = fake(base({ tables: { games: [old, { ...newer, published_at: "2026-12-26T08:00:00Z" }], game_answers: answers({ player_id: P }, [1, 1, 1]) } }));
  const r = await roundEarnings(db, { playerId: P, gameId: 1, now: NOW });
  assert.deepEqual(r.items, []);
  assert.equal(endOfRound(r, allFresh).kind, "none");
});

test("an answer that was not the first saved shows no points, even after a reload (review 1)", async () => {
  // The page's own memory of "playing again" is gone after a reload; the reply's `fresh` flag is not, and no time limit is used.
  const old = NOW - 2 * 86400000;
  for (const who of [{ player_id: P }, { visitor: V }]) {
    const r = await roundEarnings(fake(base({ tables: { game_answers: answers(who, [1, 1, 1], old) } })), { playerId: who.player_id, visitor: who.visitor, gameId: 1, now: NOW });
    assert.equal(endOfRound(r, []).kind, "before", "no answer this time was a first answer");
    assert.equal(chipFor(r, key(0), false).show, "before");
    assert.equal(chipFor(r, key(0), undefined).show, "before", "when in doubt, no points");
  }
  const fresh = await roundEarnings(fake(base({ tables: { game_answers: answers({ player_id: P }, [1, 1, 1]), point_events: [
    { player_id: P, game_id: 1, rule_key: "correct_answer", award_key: `correct:1:${key(0)}:${P}`, points: 10 },
    { player_id: P, game_id: 1, rule_key: "correct_answer", award_key: `correct:1:${key(1)}:${P}`, points: 10 }] } })), { playerId: P, gameId: 1, now: NOW });
  const some = endOfRound(fresh, [key(0)]);
  assert.equal(some.lines.find((l) => /right answer/.test(l.label)).points, 10, "only the question answered for the first time counts");
});

test("registering keeps the visitor's answers: the form moves them, then tells the page, even if the move fails (review 2 and 3)", async () => {
  const order = [];
  await afterRegistering({ post: async () => { order.push("moved"); }, announce: () => order.push("told") });
  assert.deepEqual(order, ["moved", "told"], "the page looks again only after the answers are in the account");
  const failed = [];
  await afterRegistering({ post: async () => { throw new Error("down"); }, announce: () => failed.push("told") });
  assert.deepEqual(failed, ["told"]);
  // and a visitor's "would have earned" becomes the player's paid points once the same answers belong to the account
  const ev = [0, 1, 2].map((i) => ({ player_id: P, game_id: 1, rule_key: "correct_answer", award_key: `correct:1:${key(i)}:${P}`, points: 10 }));
  const before = endOfRound(await roundEarnings(fake(base({ tables: { game_answers: answers({ visitor: V }, [1, 1, 1]) } })), { visitor: V, gameId: 1, now: NOW }), allFresh);
  const after = endOfRound(await roundEarnings(fake(base({ tables: { game_answers: answers({ player_id: P }, [1, 1, 1]), point_events: ev } })), { playerId: P, gameId: 1, now: NOW }), allFresh);
  assert.equal(before.kind, "would");
  assert.equal(after.kind, "earned");
});

test("a failed look never hides what an earlier look showed, and is tried again (review 4)", async () => {
  const good = { ok: true, registered: true, items: [{ rule: "correct_answer", question: "q", points: 10, paid: false }] };
  const full = { ...good, items: [{ ...good.items[0], paid: true }] };
  const replies = [good, null, full];
  const shown = [];
  const out = await lookUntil({ look: async () => replies.shift() ?? null, waiting: (d) => endOfRound(d, ["q"]).waiting, onLook: (x) => shown.push(x), sleep: async () => {} });
  assert.equal(out.data, full);
  assert.equal(shown[1].data, good, "the failed look still shows the earlier one");
  assert.equal(shown[1].done, false);
  assert.equal(out.done, true);
  // the first look failing and then working
  const second = [null, full];
  assert.equal((await lookUntil({ look: async () => second.shift(), waiting: () => false, sleep: async () => {} })).data, full);
  // every look failing: it gives up after the limit, keeping what it had, and says so
  let calls = 0;
  const gaveUp = await lookUntil({ look: async () => { calls += 1; return calls === 1 ? good : null; }, waiting: () => true, delays: [1, 1], sleep: async () => {} });
  assert.equal(gaveUp.data, good);
  assert.equal(gaveUp.done, true);
  assert.equal(calls, 3);
});

test("a level reached some other way is stored silently, so the round is not credited with it (review 5)", () => {
  const level = { id: 2, name: "Headline Reader", min_points: 50 };
  assert.equal(noteMoment(0, level), 50, "on arrival, a higher level than the one stored is stored");
  assert.equal(noteMoment(null, level), 50);
  assert.equal(noteMoment(50, level), null);
  assert.equal(noteMoment(100, level), null, "never lowered");
  // after storing on arrival, a round that adds nothing announces nothing
  assert.equal(levelMoment(noteMoment(0, level), level).announce, null);
});

test("a question held twice in a round is counted once, as the ledger pays it", () => {
  const awards = [{ rule_key: "correct_answer", question: "q", award_key: "k", points: 10 }, { rule_key: "correct_answer", question: "q", award_key: "k", points: 10 }];
  assert.equal(summarize({ awards, registered: false }).total, 10);
});

test("the level is read after the round's ledger rows", async () => {
  const order = [];
  const db = fake(base({ tables: { game_answers: answers({ player_id: P }, [1, 1, 1]) } }));
  const spy = { from: (name) => { order.push(name); return db.from(name); } };
  await roundEarnings(spy, { playerId: P, gameId: 1, now: NOW });
  assert.ok(order.indexOf("point_events") < order.indexOf("game_levels"), order.join());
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
