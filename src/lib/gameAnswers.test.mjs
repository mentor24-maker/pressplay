// Answers and how everyone else did (PP-104). The database half is save_game_answer in supabase/schema.sql.
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseAnswer, questionsOf, countList, answerQuestion, publicReply, isVisitorId, signInChanged } from "./gameAnswers.js";
import { questionKey, shares, compareLine } from "./questionKey.js";
import { CHOICES } from "./factFictionSatire.js";

const TODAY = "2026-12-27";
const q = { question: "Who won?", options: ["Reds", "Blues", "Greens"], answer: 1 };
const city = { id: 7, type: "quiz", status: "published", payload: { local: true, questions: [q] } };
const predict = (extra) => ({ id: 9, type: "predict", status: "published", payload: { question: "Will it pass?", options: ["Yes", "No"], ...extra } });

test("parseAnswer takes a well-formed answer and nothing else", () => {
  const good = { gameId: 7, question: "abc123", choice: 2 };
  assert.deepEqual(parseAnswer(JSON.stringify(good)), { ...good, retry: false });
  for (const bad of [{ gameId: "7" }, { gameId: 0 }, { gameId: 1.5 }, { question: "" }, { question: "a b" }, { question: "a".repeat(21) }, { choice: -1 }, { choice: 1.5 }, { choice: 21 }, { choice: null }]) {
    assert.equal(parseAnswer(JSON.stringify({ ...good, ...bad })), null, JSON.stringify(bad));
  }
  for (const text of ["", "{", "null", "[]", undefined, " ".repeat(301)]) assert.equal(parseAnswer(text), null);
});

test("a question's key changes with its wording or its options, and is one parseAnswer accepts", () => {
  const key = questionKey(q.question, q.options);
  assert.equal(key, questionKey(q.question, [...q.options]));
  assert.notEqual(key, questionKey("Who lost?", q.options));
  assert.notEqual(key, questionKey(q.question, ["Blues", "Reds", "Greens"]));
  assert.ok(parseAnswer(JSON.stringify({ gameId: 1, question: key, choice: 0 })));
});

test("questionsOf reads every kind of public game, and only published ones", () => {
  const key = questionKey(q.question, q.options);
  const reveal = { answer: 1, explanation: "", source: "", url: "" };
  assert.deepEqual(questionsOf(city, TODAY), [{ key, options: 3, open: true, reveal }]);
  assert.deepEqual(questionsOf({ ...city, payload: { format: "daily_news", questions: [q] } }, TODAY), [{ key, options: 3, open: true, reveal }]);
  const round = { id: 8, type: "satire", status: "published", payload: { local: true, headlines: [{ headline: "A", answer: "fact" }, { headline: "B", answer: "satire" }] } };
  assert.deepEqual(questionsOf(round, TODAY).map((x) => x.key).sort(), ["A", "B"].map((h) => questionKey(h, CHOICES)).sort());
  assert.deepEqual(questionsOf(round, TODAY).map((x) => x.reveal.answer).sort(), [0, 2]);
  assert.equal(questionsOf(predict({ answer_date: "2026-12-30" }), TODAY)[0].reveal, null, "a prediction holds no answer");
  assert.equal(questionsOf(predict({ answer_date: "2026-12-30" }), TODAY)[0].open, true);
  assert.equal(questionsOf(predict({ answer_date: TODAY }), TODAY)[0].open, false, "picks close on the day of the decision");
  assert.equal(questionsOf(predict({ outcome: 0 }), TODAY)[0].open, false);
  for (const status of ["draft", "approved", "retired"]) assert.deepEqual(questionsOf({ ...city, status }, TODAY), []);
  assert.deepEqual(questionsOf(null, TODAY), []);
});

/** For the tests that read the visitor's earlier answers: the look at the question's own earlier answers finds none. */
const withProbe = (chain) => Object.assign(chain, { limit: () => chain, then: (ok, bad) => Promise.resolve({ data: [], error: null }).then(ok, bad) });
/** The question's earlier saved answers: `existing` rows ({ player_id, visitor, created_at }) come back when the answer is looked up before it is saved (PP-132), filtered by the player_id / visitor asked for. */
function fakeDb(game, answer = { data: { full: false, mine: 1, counts: [{ choice: 1, n: 3 }] }, error: null }, existing = [], probeError = null) {
  const calls = [];
  const make = () => {
    const filters = {};
    const chain = {
      select: () => chain,
      eq: (col, val) => { filters[col] = val; return chain; },
      limit: () => chain, order: () => chain, range: () => chain,
      maybeSingle: async () => ({ data: game, error: null }),
      then: (ok, bad) => Promise.resolve(probeError ? { data: null, error: probeError }
        : { data: existing.filter((r) => Object.entries(filters).every(([c, v]) => !["player_id", "visitor"].includes(c) || r[c] === v)), error: null }).then(ok, bad),
    };
    return chain;
  };
  return { calls, from: () => make(), rpc: async (name, args) => { calls.push([name, args]); return answer; } };
}
const ask = { gameId: 7, question: questionKey(q.question, q.options), choice: 1 };

test("answerQuestion saves under who it was given and returns a count per option", async () => {
  const db = fakeDb(city);
  assert.deepEqual(await answerQuestion(db, ask, { visitor: "v", today: TODAY }), { ok: true, full: false, mine: 1, counts: [0, 3, 0], reveal: { answer: 1, explanation: "", source: "", url: "" }, paid: [7], status: "first" });
  const [name, args] = db.calls[0];
  assert.equal(name, "save_game_answer");
  assert.deepEqual([args.p_player, args.p_visitor, args.p_save], [null, "v", true]);
});

const old = (extra) => ({ player_id: null, visitor: null, created_at: "2026-12-27T08:00:00Z", ...extra });
const statusOf = async (db, who, extra = {}) => (await answerQuestion(db, { ...ask, ...extra }, { today: TODAY, ...who })).status;

test("only the first answer to a question is fresh, and a reply says so (PP-132)", async () => {
  assert.equal(await statusOf(fakeDb(city), { playerId: "p" }), "first");
  assert.equal(await statusOf(fakeDb(city, undefined, [old({ player_id: "p" })]), { playerId: "p" }), "before", "an earlier answer: play again after a reload");
  assert.equal(await statusOf(fakeDb(city, undefined, [old({ visitor: "v" })]), { visitor: "v" }), "before", "the same for a visitor");
  assert.equal(await statusOf(fakeDb(city), { visitor: "v", save: false }), "unsaved", "nothing saved, nothing earned, and it is not 'played before'");
  assert.equal(publicReply({ reveal: null, status: "before" }, true).fresh, false);
  assert.equal(publicReply({ reveal: null, status: "first" }, false).fresh, true);
  assert.equal(publicReply({ reveal: null, status: "unsaved" }, true).status, "unsaved");
  assert.equal(publicReply({ reveal: null }, true).fresh, false, "when in doubt, no points are shown");
});

test("a Retry after a lost reply is the same attempt, not an earlier play (PP-132)", async () => {
  const justNow = old({ player_id: "p", created_at: new Date(Date.now() - 5000).toISOString() });
  assert.equal(await statusOf(fakeDb(city, undefined, [justNow]), { playerId: "p" }, { retry: true }), "first", "the first try saved, its reply was lost");
  assert.equal(await statusOf(fakeDb(city, undefined, [justNow]), { playerId: "p" }), "before", "without the Retry flag it is a replay");
  assert.equal(await statusOf(fakeDb(city, undefined, [old({ player_id: "p" })]), { playerId: "p" }, { retry: true }), "before", "an old answer is never the same attempt");
  assert.equal(parseAnswer(JSON.stringify({ gameId: 7, question: "abc", choice: 0, retry: true })).retry, true);
  assert.equal(parseAnswer(JSON.stringify({ gameId: 7, question: "abc", choice: 0, retry: "yes" })).retry, false);
});

test("a visitor's answers joining the account are paid for the first time, so they count as new (PP-132)", async () => {
  assert.equal(await statusOf(fakeDb(city, undefined, [old({ visitor: "v" })]), { playerId: "p", visitor: "v" }), "first");
  assert.equal(await statusOf(fakeDb(city, undefined, [old({ visitor: "v" }), old({ player_id: "p" })]), { playerId: "p", visitor: "v" }), "before", "unless the account already answered it");
});

test("a failed look at earlier answers never refuses the answer (PP-132)", async () => {
  const db = fakeDb(city, undefined, [], { message: "slow" });
  const log = console.error; console.error = () => {};
  try { const r = await answerQuestion(db, ask, { playerId: "p", today: TODAY }); assert.equal(r.ok, true); assert.equal(r.status, "unknown"); assert.equal(db.calls.length, 1, "the answer was still saved"); }
  finally { console.error = log; }
});

test("a signed-in player's earlier answers as a visitor are paid too, game by game (PP-107)", async () => {
  const db = fakeDb(city);
  const moved = [{ game_id: 3 }, { game_id: 7 }, { game_id: 3 }];
  const chain = withProbe({ select: () => chain, eq: () => chain, order: () => chain, range: async () => ({ data: moved, error: null }), maybeSingle: async () => ({ data: city, error: null }) });
  const both = { ...db, from: (table) => (table === "game_answers" ? chain : db.from()) };
  assert.deepEqual((await answerQuestion(both, ask, { playerId: "p", visitor: "v", today: TODAY })).paid, [7, 3]);
  const brokenChain = withProbe({ select: () => brokenChain, eq: () => brokenChain, order: () => brokenChain, range: async () => ({ data: null, error: { message: "boom" } }) });
  const broken = { ...db, from: (table) => (table === "game_answers" ? brokenChain : db.from()) };
  assert.equal((await answerQuestion(broken, ask, { playerId: "p", visitor: "v", today: TODAY })).paid, null, "when the move cannot be read, every game is paid");
  assert.deepEqual((await answerQuestion(db, ask, { playerId: "p", visitor: null, today: TODAY })).paid, [7]);
});

test("a visitor with more than 1,000 earlier answers has every game paid, read a page at a time (PP-107)", async () => {
  const db = fakeDb(city);
  const all = Array.from({ length: 2100 }, (_, i) => ({ game_id: 100 + Math.floor(i / 5) })); // 420 games, the database hands back 1,000 at a time
  const chain = withProbe({ select: () => chain, eq: () => chain, order: () => chain, range: async (a, b) => ({ data: all.slice(a, Math.min(b, a + 999) + 1), error: null }), maybeSingle: async () => ({ data: city, error: null }) });
  const paid = (await answerQuestion({ ...db, from: (table) => (table === "game_answers" ? chain : db.from()) }, ask, { playerId: "p", visitor: "v", today: TODAY })).paid;
  assert.equal(paid.length, 421);
  assert.ok(paid.includes(7) && paid.includes(519));
});

test("answerQuestion refuses a question or option that is not in the game, without touching the answers", async () => {
  for (const wrong of [{ question: "nope" }, { choice: 3 }]) {
    const db = fakeDb(city);
    assert.deepEqual(await answerQuestion(db, { ...ask, ...wrong }, { visitor: "v", today: TODAY }), { missing: true });
    assert.equal(db.calls.length, 0);
  }
});

test("a closed prediction and a preview are counted but not saved", async () => {
  const closed = fakeDb(predict({ outcome: 0 }));
  await answerQuestion(closed, { gameId: 9, question: questionKey("Will it pass?", ["Yes", "No"]), choice: 1 }, { visitor: "v", today: TODAY });
  assert.equal(closed.calls[0][1].p_save, false);
  const preview = fakeDb(city);
  const unsaved = await answerQuestion(preview, ask, { visitor: "v", save: false, today: TODAY });
  assert.equal(preview.calls[0][1].p_save, false);
  assert.equal(unsaved.reveal.answer, 1, "the right answer is sent even when nothing is saved (PP-105)");
});

test("the database gives the public and signed-in keys no access to games (PP-105)", async () => {
  const { readFileSync } = await import("node:fs");
  const sql = readFileSync(new URL("../../supabase/schema.sql", import.meta.url), "utf8");
  assert.ok(!/create policy "published games are public"/.test(sql), "no policy lets the public key read a game's answers");
  assert.match(sql, /revoke all on games from anon, authenticated;/);
});

test("a database error, or an answer that makes no sense, is an error", async () => {
  assert.deepEqual(await answerQuestion(fakeDb(city, { data: null, error: { message: "boom" } }), ask, { visitor: "v", today: TODAY }), { error: "boom" });
  assert.ok((await answerQuestion(fakeDb(city, { data: null, error: null }), ask, { visitor: "v", today: TODAY })).error);
});

test("someone without an account is never sent the figures", () => {
  const result = { ok: true, mine: 1, counts: [0, 3, 0] };
  assert.deepEqual(publicReply(result, false), { registered: false, reveal: null, fresh: false, status: "unknown" });
  assert.deepEqual(publicReply(result, true), { registered: true, mine: 1, counts: [0, 3, 0], reveal: null, fresh: false, status: "unknown" });
});

test("everyone is told the right answer, and only registered players get the figures (PP-105)", () => {
  const reveal = { answer: 1, explanation: "why", source: "X", url: "https://x.test/s" };
  const result = { ok: true, mine: 1, counts: [0, 3, 0], reveal };
  assert.deepEqual(publicReply(result, false), { registered: false, reveal, fresh: false, status: "unknown" });
  assert.deepEqual(publicReply(result, true), { registered: true, mine: 1, counts: [0, 3, 0], reveal, fresh: false, status: "unknown" });
});

test("the shares and the comparison line", () => {
  assert.deepEqual(shares([0, 0]), [0, 0]);
  assert.deepEqual(shares([1, 3]), [25, 75]);
  assert.deepEqual(countList([{ choice: 0, n: "2" }, { choice: 9, n: 4 }], 2), [2, 0]);
  assert.match(compareLine({ counts: [0, 0], mine: null, answer: null }), /No answers/);
  assert.match(compareLine({ counts: [1, 0], mine: 0, answer: 1 }), /first/);
  assert.equal(compareLine({ counts: [1, 3], mine: 0, answer: 1 }), "75% of players got this one right.");
  assert.equal(compareLine({ counts: [1, 3], mine: 0, answer: null }), "25% of players picked the same as you.");
  assert.equal(compareLine({ counts: [1, 3], mine: null, answer: null }), "4 players made a pick.");
});

test("a visitor id must be a random id, not whatever a cookie says", () => {
  assert.equal(isVisitorId("3f2b8c1e-1111-4222-8333-444455556666"), true);
  for (const v of ["", "x", undefined, "3f2b8c1e-1111-4222-8333-444455556666'--"]) assert.equal(isVisitorId(v), false);
});

test("the sign-in check refuses a pick made for someone who is no longer the one signed in", () => {
  const A = "00000000-0000-4000-8000-00000000000a";
  assert.equal(signInChanged(null, A), false, "no header, no check");
  assert.equal(signInChanged(A, A), false);
  assert.equal(signInChanged(A, null), true, "A's sign-in ended: never filed as a visitor's");
  assert.equal(signInChanged(A, "00000000-0000-4000-8000-00000000000b"), true, "never filed as B's");
  assert.equal(signInChanged("", null), false, "a visitor stays a visitor");
  assert.equal(signInChanged("", A), true);
});
