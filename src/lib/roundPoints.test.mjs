// What a round has earned, as the game pages show it (PP-132).
import { test } from "node:test";
import assert from "node:assert/strict";
import { roundEarnings, summarize } from "./roundPoints.js";
import { chipFor, endOfRound, levelMoment, lookUntil, readToldLevel, saveToldLevel } from "./roundView.js";
import { afterRegistering } from "./afterRegistering.js";
import { questionKey } from "./questionKey.js";

const P = "11111111-1111-1111-1111-111111111111";
const V = "22222222-2222-4222-8222-222222222222";
const NOW = Date.parse("2026-12-29T18:00:00Z");
const questions = Array.from({ length: 3 }, (_, i) => ({ question: `Q${i}?`, options: ["a", "b"], answer: 1, explanation: "" }));
const game = { id: 1, type: "quiz", status: "published", published_at: "2026-12-29T08:00:00Z", payload: { local: true, questions } };
const key = (i) => questionKey(`Q${i}?`, ["a", "b"]);
const outcome = (statuses) => statuses.map((status, i) => ({ key: key(i), status })); // what /api/answers said about each answer
const allFresh = outcome(["first", "first", "first"]);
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
  assert.equal(r.points, 10, "and the player's whole total comes with it, to tell whether the round crossed a level");
  assert.equal(r.waiting, true);
  assert.equal(chipFor(r, key(0), "first").show, "points");
  assert.equal(chipFor(r, key(1), "first").show, "wait");
  assert.equal(chipFor(r, key(2), "first").show, "none", "a wrong answer earns nothing");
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
  assert.equal(chipFor(r, key(0), "first").show, "none", "no per-question points for a visitor");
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
  // The page's own memory of "playing again" is gone after a reload; the reply's status is not, and no time limit is used.
  const old = NOW - 2 * 86400000;
  for (const who of [{ player_id: P }, { visitor: V }]) {
    const r = await roundEarnings(fake(base({ tables: { game_answers: answers(who, [1, 1, 1], old) } })), { playerId: who.player_id, visitor: who.visitor, gameId: 1, now: NOW });
    assert.equal(endOfRound(r, outcome(["before", "before", "before"])).kind, "before", "no answer this time was a first answer");
    assert.equal(chipFor(r, key(0), "before").show, "before");
    assert.equal(chipFor(r, key(0), undefined).show, "unknown", "when in doubt, no points");
  }
});

test("a round that was not saved says so, and is not called 'played before' (review 2)", () => {
  assert.equal(endOfRound(null, outcome(["unsaved", "unsaved"])).kind, "unsaved");
  assert.equal(endOfRound(null, outcome(["unknown", "unsaved"])).kind, "unsaved");
  assert.equal(endOfRound(null, outcome(["unknown"])).kind, "unknown");
  assert.equal(chipFor(null, key(0), "unsaved").show, "unsaved");
});

test("a reload partway through still shows the whole round's points, as the ledger holds them (review 1)", async () => {
  // 3 of 3 right: three right answers, finishing and a perfect round are all paid. The page was reloaded after question 1,
  // so only the last two answers this time were first answers; the end screen must still total all of the round.
  const ev = [0, 1, 2].map((i) => ({ player_id: P, game_id: 1, rule_key: "correct_answer", award_key: `correct:1:${key(i)}:${P}`, points: 10 }))
    .concat([{ player_id: P, game_id: 1, rule_key: "finish_round", award_key: `finish:1:${P}`, points: 5 }, { player_id: P, game_id: 1, rule_key: "perfect_round", award_key: `perfect:1:${P}`, points: 20 }]);
  const r = await roundEarnings(fake(base({ tables: { game_answers: answers({ player_id: P }, [1, 1, 1]), point_events: ev } })), { playerId: P, gameId: 1, now: NOW });
  const end = endOfRound(r, outcome(["before", "first", "first"]));
  assert.equal(end.kind, "earned");
  assert.equal(end.total, r.paid, "the points shown equal what the ledger holds for the round");
  assert.equal(end.total, 55);
  assert.equal(end.lines.find((l) => /right answer/.test(l.label)).points, 30);
});

test("a Retry that finds its own first try, and a visitor's answers joining the account, still count as first answers (review 2 and 3)", () => {
  // The server says "first" for both (src/lib/gameAnswers.test.mjs), so the end screen shows the points.
  const r = { ok: true, registered: true, items: [{ rule: "correct_answer", question: key(0), points: 10, paid: true }, { rule: "finish_round", question: null, points: 5, paid: true }] };
  assert.equal(endOfRound(r, outcome(["first", "first"])).total, 15);
});

test("registering keeps the visitor's answers: the form tells the page at once, moves them, then tells it again (review 2 and 3)", async () => {
  const order = [];
  const out = await afterRegistering({ post: async () => { order.push("moved"); return { ok: true }; }, announce: () => order.push("told") });
  assert.deepEqual(order, ["told", "moved", "told"], "told at once, and again once the answers are in the account");
  assert.equal(out.moved, true);
  // a throw, and an error reply (fetch does not throw on a 503), are tried again, then given up on without blocking the sign-in message
  const told = []; let tries = 0;
  const flaky = await afterRegistering({ post: async () => { tries += 1; if (tries === 1) throw new Error("down"); return { ok: tries > 2 }; }, announce: () => told.push("told"), wait: async () => {} });
  assert.equal(tries, 3);
  assert.equal(flaky.moved, true);
  const never = []; let n = 0;
  const gaveUp = await afterRegistering({ post: async () => { n += 1; return { ok: false, status: 503 }; }, announce: () => never.push("told"), retries: 2, wait: async () => {} });
  assert.equal(n, 3);
  assert.equal(gaveUp.moved, false);
  assert.deepEqual(never, ["told"], "the sign-in is still announced once");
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
  const out = await lookUntil({ look: async () => replies.shift() ?? null, waiting: (d) => endOfRound(d, [{ key: "q", status: "first" }]).waiting, onLook: (x) => shown.push(x), sleep: async () => {} });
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

test("points paid first and a badge arriving on a later look is still seen, and the looking always ends (PP-133 review)", async () => {
  const paid = { ok: true, registered: true, items: [{ rule: "finish_round", points: 5, paid: true }], badges: [] };
  const late = { ...paid, badges: [{ key: "first_round", name: "First Round" }] };
  const replies = [paid, paid, late];
  const out = await lookUntil({ look: async () => replies.shift() ?? late, waiting: () => false, linger: (d) => !!d.registered, sleep: async () => {} });
  assert.equal(out.data, late, "the badge saved after the points is picked up");
  assert.equal(out.done, true);
  // nothing ever arrives: it still stops after the limit (one look plus three more)
  let calls = 0;
  const none = await lookUntil({ look: async () => { calls += 1; return paid; }, waiting: () => false, linger: () => true, sleep: async () => {} });
  assert.equal(none.done, true);
  assert.equal(calls, 4);
  // a visitor (nothing to linger for) is looked at once
  calls = 0;
  await lookUntil({ look: async () => { calls += 1; return paid; }, waiting: () => false, sleep: async () => {} });
  assert.equal(calls, 1);
});

test("a level is announced only when this round's points took the player over it (review 4 and the earlier 5)", () => {
  const level = { id: 2, name: "Headline Reader", min_points: 50 };
  // 45 points, then a round paying 30: crossed 50 during the round, even when the page was reloaded partway (nothing was stored on arrival)
  assert.equal(levelMoment(0, level, 75, 30).announce, level);
  assert.equal(levelMoment(null, level, 75, 30).announce, level);
  // 60 points arrived some other way, then a round that paid 15: the level was already held before the round
  assert.equal(levelMoment(0, level, 75, 15).announce, null);
  assert.equal(levelMoment(null, level, 60, 0).announce, null);
  // a round on the way to the level that does not reach it
  assert.equal(levelMoment(0, level, 40, 40).announce, null);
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

test("a new level is announced once, not again on reload", () => {
  const level = { id: 2, name: "Headline Reader", min_points: 50 };
  const first = levelMoment(0, level, 75, 30);
  assert.equal(first.announce, level);
  assert.equal(first.store, 50);
  assert.equal(levelMoment(50, level, 75, 30).announce, null, "not again on reload");
  assert.equal(levelMoment(50, { id: 1, name: "Newcomer", min_points: 0 }, 75, 75).store, 50, "never lowered");
  const mem = new Map(); const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  assert.equal(readToldLevel(storage, P), null);
  saveToldLevel(storage, P, 50);
  assert.equal(readToldLevel(storage, P), 50);
});
