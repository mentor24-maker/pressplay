/** Staff feedback and the lessons drawn from it (PP-111): gameFeedback.js, gameLessons.js and how runDrafter uses them. Each newsroom's own (PP-126). */
import test from "node:test";
import assert from "node:assert/strict";
import { GAME_KINDS, REASONS, kindOf, itemsOf, readRating, saveRating, changedItems, recordEdits, itemsToRate, gamesToRate, recentFeedback, scoreOf, scoreLine } from "./gameFeedback.js";
import {
  MAX_LESSON, MAX_USED, MAX_SUGGESTED, SPEND_PURPOSE, readLesson, lessonsInUse, lessonBlock, withLessons, lessonClient, recordLessonsUsed, lessonsUsedBy,
  addLesson, editLesson, switchLesson, deleteLesson, buildLessonPrompt, whyLine, checkSuggestions, newFeedbackCount, lastRefresh, listLessons, isDue, refreshLessons,
} from "./gameLessons.js";
import { DRAFTERS, runDrafter } from "./drafterCron.js";
import { FIRST_NEWSROOM, spendKey } from "./newsrooms.js";

const N = FIRST_NEWSROOM;
const OTHER = 2;

const NOW = Date.parse("2026-12-27T18:00:00Z");

/** A small stand-in for the Supabase client: real rows, real filters, upserts by key. `fail` maps "table.verb" to an error message. */
function fakeDb(tables = {}, fail = {}) {
  let nextId = 1000;
  const db = {
    tables,
    from(name) {
      const rows = (tables[name] ||= []);
      const q = { verb: "select", filters: [], order: null, max: Infinity, head: false };
      const run = () => {
        if (fail[`${name}.${q.verb}`]) return { data: null, count: null, error: { message: fail[`${name}.${q.verb}`] } };
        const hit = (r) => q.filters.every((f) => f(r));
        if (q.verb === "insert" || q.verb === "upsert") {
          const out = q.rows.map((r) => {
            const keys = q.conflict?.split(",");
            const old = keys && rows.find((x) => keys.every((k) => x[k] === r[k]));
            if (old) return Object.assign(old, r);
            const row = { id: nextId++, created_at: new Date(NOW).toISOString(), ...(name === "game_lessons" ? { enabled: true, edited: false, why: "", evidence: [] } : {}), ...r };
            rows.push(row);
            return row;
          });
          return { data: structuredClone(out), error: null };
        }
        let found = rows.filter(hit);
        if (q.verb === "update") found.forEach((r) => Object.assign(r, q.patch));
        if (q.verb === "delete") tables[name].splice(0, rows.length, ...rows.filter((r) => !hit(r)));
        if (q.order) found = [...found].sort((a, b) => (a[q.order.col] < b[q.order.col] ? -1 : a[q.order.col] > b[q.order.col] ? 1 : 0) * (q.order.up ? 1 : -1));
        found = found.slice(0, q.max);
        return { data: q.head ? null : structuredClone(found), count: found.length, error: null };
      };
      const api = {
        select: (_c, o) => { if (o?.head) q.head = true; return api; },
        insert: (r) => { q.verb = "insert"; q.rows = r; return api; },
        upsert: (r, o) => { q.verb = "upsert"; q.rows = r; q.conflict = o.onConflict; return api; },
        update: (p) => { q.verb = "update"; q.patch = p; return api; },
        delete: () => { q.verb = "delete"; return api; },
        eq: (k, v) => { q.filters.push((r) => r[k] === v); return api; },
        neq: (k, v) => { q.filters.push((r) => r[k] !== v); return api; },
        gt: (k, v) => { q.filters.push((r) => r[k] > v); return api; },
        in: (k, v) => { q.filters.push((r) => v.includes(r[k])); return api; },
        order: (col, o) => { q.order ||= { col, up: o?.ascending !== false }; return api; },
        limit: (n) => { q.max = n; return api; },
        range: (a, b) => { q.max = b - a + 1; return api; },
        maybeSingle: async () => { const r = run(); return { ...r, data: r.data?.[0] ?? null }; },
        then: (ok, bad) => Promise.resolve(run()).then(ok, bad),
      };
      return api;
    },
  };
  return db;
}

const quiz = (over = {}) => ({
  id: 7, newsroom_id: N, type: "quiz", status: "draft", created_by: "ai", created_at: "2026-12-27T10:00:00Z",
  payload: { local: true, questions: [{ question: "Which canyon?", options: ["Provo", "Weber"], answer: 0, explanation: "It is Provo." }, { question: "Which lake?", options: ["Bear", "Utah"], answer: 1 }] },
  ...over,
});
const row = (over = {}) => ({ id: 1, newsroom_id: N, game_id: 7, kind: "local-quiz", item_key: "k", item_text: "Which canyon?\nOptions: Provo / Weber", user_id: "u1", source: "rating", rating: "bad", reasons: [], note: "", final_text: "", updated_at: "2026-12-27T12:00:00Z", ...over });
const lesson = (over = {}) => ({ id: 1, newsroom_id: N, kind: "local-quiz", text: "Ask about places.", enabled: true, source: "suggested", edited: false, why: "", evidence: [], created_at: "2026-12-20T00:00:00Z", ...over });
/** An AI client that answers with these lessons, and keeps what it was asked. */
const answers = (lessons, during = () => {}) => {
  const asked = [];
  return { asked, messages: { create: async (params) => { asked.push(params); during(); return { stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ lessons }) }], usage: { input_tokens: 100, output_tokens: 50 } }; } } };
};

test("every drafter has a kind of game staff can rate, and the other way round", () => {
  assert.deepEqual(GAME_KINDS.map((k) => k.name).sort(), Object.keys(DRAFTERS).sort());
});

test("kindOf and itemsOf know every shape the drafters write", () => {
  const shapes = {
    "local-quiz": quiz(),
    "daily-news-quiz": quiz({ payload: { format: "daily_news", questions: [{ question: "Q?", options: ["a", "b"], answer: 1 }] } }),
    "local-neighborhood": quiz({ payload: { local: true, format: "neighborhood", questions: [{ question: "Where?", options: ["a", "b"], answer: 0 }] } }),
    "local-headline": quiz({ payload: { local: true, format: "headline", items: [{ blanked: "City opens ____", answer: "park", wrong: ["pool", "zoo"] }] } }),
    "local-satire": { type: "satire", payload: { headlines: [{ headline: "Goose elected", answer: "satire" }] } },
    "local-predict": { type: "predict", payload: { question: "Will it snow?", options: ["Yes", "No"], answer_date: "2027-01-02" } },
    "local-poll": { type: "poll", payload: { question: "Best park?", choices: ["A", "B"] } },
  };
  for (const [kind, game] of Object.entries(shapes)) {
    assert.equal(kindOf(game), kind);
    assert.ok(itemsOf(game).length > 0 && itemsOf(game).every((i) => i.key && i.title), kind);
  }
  assert.match(itemsOf(shapes["local-quiz"])[0].text, /Options: Provo \/ Weber\nRight answer: Provo\nExplanation: It is Provo\./);
  assert.equal(kindOf({ type: "quiz", payload: {} }), null);
  assert.deepEqual(itemsOf(null), []);
});

test("a rating takes Good or Needs Work, its own reasons only, and a note within the limit", () => {
  assert.deepEqual(readRating({ rating: "bad", reasons: ["too easy", "fun", "made up"], note: " Harder " }), { rating: "bad", reasons: ["too easy"], note: "Harder" });
  assert.match(readRating({ rating: "toString" }).error, /Choose/);
  assert.match(readRating({}).error, /Choose/);
  assert.match(readRating({ rating: "good", note: "x".repeat(501) }).error, /501/);
});

test("a rating is saved once per person, can be changed, and is refused for a changed or hand-written game", async () => {
  const db = fakeDb({ games: [quiz(), quiz({ id: 8, created_by: "staff" })] });
  const key = itemsOf(quiz())[0].key;
  const rate = (over) => saveRating(db, { newsroomId: N, gameId: "7", itemKey: key, userId: "u1", rating: "bad", ...over });
  assert.deepEqual(await rate(), { ok: true, kind: "local-quiz" });
  assert.equal((await rate({ rating: "good", reasons: [REASONS.good[0]] })).ok, true);
  assert.equal((await rate({ userId: "u2" })).ok, true);
  assert.deepEqual(db.tables.game_feedback.map((r) => [r.user_id, r.rating]), [["u1", "good"], ["u2", "bad"]]);
  assert.match((await rate({ itemKey: "gone" })).error, /changed since/);
  assert.match((await rate({ gameId: "8" })).error, /AI drafted/);
  assert.match((await rate({ gameId: "x" })).error, /no such game/);
});

test("an edit is kept as the AI's words and the editor's, and is not rated as the AI's", async () => {
  const before = quiz();
  const edit = (words) => { const g = quiz(); g.payload.questions[0].question = words; return g; };
  assert.equal(changedItems(before, edit("Which canyon is closest?")).length, 1);
  assert.deepEqual(changedItems(before, quiz()), []);
  const db = fakeDb({ games: [edit("Which canyon is closest?")] });
  assert.deepEqual(await recordEdits(db, before, edit("Which canyon is closest?"), { newsroomId: N, userId: "u1" }), { ok: true, kind: "local-quiz", count: 1 });
  const seen = await itemsToRate(db, N, edit("Which canyon is closest?"), "u1");
  assert.deepEqual(seen.map((i) => i.edited), [true, false]);
  assert.match((await saveRating(db, { newsroomId: N, gameId: 7, itemKey: seen[0].key, userId: "u1", rating: "good" })).error, /editor's words/);
  // A second edit still counts from the AI's own words, even by someone else.
  await recordEdits(db, edit("Which canyon is closest?"), edit("Name the nearest canyon."), { newsroomId: N, userId: "u2" });
  assert.equal(db.tables.game_feedback.length, 1);
  assert.match(db.tables.game_feedback[0].item_text, /^Which canyon\?/);
  assert.match(db.tables.game_feedback[0].final_text, /^Name the nearest/);
  // Putting the AI's words back takes the feedback away.
  assert.equal((await recordEdits(db, edit("Name the nearest canyon."), before, { newsroomId: N, userId: "u1" })).count, 0);
  assert.equal(db.tables.game_feedback.length, 0);
  assert.equal((await recordEdits(db, quiz({ created_by: "staff" }), edit("New"), { newsroomId: N, userId: "u1" })).count, 0);
  assert.equal((await recordEdits(fakeDb({}, { "game_feedback.upsert": "down" }), before, edit("New"), { newsroomId: N, userId: "u1" })).error, "down");
});

test("games waiting for a rating: the AI's, not retired, not already rated by this person", async () => {
  const db = fakeDb({ games: [quiz({ id: 1 }), quiz({ id: 2 }), quiz({ id: 3, status: "retired" }), quiz({ id: 4, created_by: "staff" })], game_feedback: [row({ game_id: 1 }), row({ game_id: 2, user_id: "u2" })] });
  assert.deepEqual((await gamesToRate(db, N, "u1")).map((g) => g.id), [2]);
});

test("the score counts the newest 20 ratings, leaves edits out, and compares only with a full 20 before", () => {
  const good = Array.from({ length: 20 }, () => row({ rating: "good" }));
  const bad = Array.from({ length: 20 }, () => row());
  assert.equal(scoreLine(scoreOf([row({ source: "edit", rating: null }), ...good, ...bad])), "Good: 20 of the last 20 ratings. It was 0 of the 20 before that.");
  assert.equal(scoreLine(scoreOf([row({ rating: "good" })])), "Good: 1 of the last 1 rating.");
  assert.equal(scoreLine(scoreOf([])), "No ratings yet.");
});

test("lessons in use: only the ones that are on, a person's first, never more than fit the booked cost", () => {
  const many = Array.from({ length: 25 }, (_, i) => lesson({ id: i + 10, text: "x".repeat(MAX_LESSON) }));
  const used = lessonsInUse([lesson({ id: 1, enabled: false }), ...many, lesson({ id: 2, source: "staff" }), lesson({ id: 3, edited: true })]);
  assert.equal(used.length, MAX_USED);
  assert.deepEqual(used.slice(0, 2).map((l) => l.id), [2, 3]);
  // The drafters book 2,000 tokens beyond a token for every character they send; English is well under one token per two characters.
  assert.ok(lessonBlock(used).length / 2 <= 2000, `${lessonBlock(used).length} characters`);
});

test("the lessons join the drafter's own instructions, after them, and rank below them", async () => {
  const ai = answers([]);
  await withLessons(ai, [lesson()]).messages.create({ system: "RULES", messages: [] });
  assert.match(ai.asked[0].system, /^RULES\n\nWHAT THIS NEWSROOM LIKES.*always win\.\n- Ask about places\.$/s);
  assert.equal(withLessons(ai, []), ai);
  assert.equal(withLessons(null, [lesson()]), null);
});

test("runDrafter drafts with this game's lessons and all-games ones, and notes them on the game", async () => {
  const db = fakeDb({ games: [{ id: 55, newsroom_id: N }], game_lessons: [lesson(), lesson({ id: 2, kind: "all", text: "Keep it short.", source: "staff" }), lesson({ id: 3, kind: "local-poll", text: "Other game." }), lesson({ id: 4, enabled: false, text: "Off." })] });
  const ai = answers([]);
  const original = DRAFTERS["local-quiz"].run;
  DRAFTERS["local-quiz"].run = async (_db, client) => { await client.messages.create({ system: "S", messages: [] }); return { drafted: { id: 55, title: "T", questions: [] }, errors: [], notes: [] }; };
  try {
    const r = await runDrafter("local-quiz", db, { newsroomId: N, lessonsFor: (d, n, k) => lessonClient(d, n, k, ai) });
    assert.deepEqual(r.errors, []);
    assert.match(ai.asked[0].system, /- Keep it short\.\n- Ask about places\.$/);
    assert.deepEqual(await lessonsUsedBy(db, N, 55), ["Keep it short.", "Ask about places."]);
  } finally { DRAFTERS["local-quiz"].run = original; }
});

test("lessons that cannot be read stop the draft and say so", async () => {
  const original = DRAFTERS["local-quiz"].run;
  let ran = false;
  DRAFTERS["local-quiz"].run = async () => { ran = true; return {}; };
  try {
    const r = await runDrafter("local-quiz", fakeDb({}, { "game_lessons.select": "down" }), { newsroomId: N, lessonsFor: (d, n, k) => lessonClient(d, n, k, answers([])) });
    assert.equal(r.ok, false);
    assert.match([r.report, ...r.errors].join(" "), /lessons could not be read, so nothing was drafted: down/);
    assert.equal(ran, false);
  } finally { DRAFTERS["local-quiz"].run = original; }
  assert.match(await recordLessonsUsed(fakeDb({ games: [{ id: 1, newsroom_id: N }] }, { "game_lesson_uses.upsert": "down" }), N, [1], [lesson()]), /not recorded: down/);
});

test("a person's lesson: one sentence within the limit, for a real game, never twice", async () => {
  const db = fakeDb({ game_lessons: [lesson({ kind: "all" })] });
  assert.match(readLesson("x".repeat(161)).error, /161/);
  assert.match((await addLesson(db, N, { kind: "local-quiz", text: "  " })).error, /one plain sentence/);
  assert.match((await addLesson(db, N, { kind: "chess", text: "Hi." })).error, /Choose which game/);
  assert.match((await addLesson(db, N, { kind: "local-quiz", text: "ask about  places" })).error, /already in the list/);
  const added = await addLesson(db, N, { kind: "local-quiz", text: "Be brief.", userId: "u1" });
  assert.equal(added.lesson.source, "staff");
  const id = added.lesson.id;
  assert.equal((await switchLesson(db, N, String(id), false)).lesson.enabled, false);
  assert.equal((await editLesson(db, N, id, "Be very brief.")).lesson.edited, true);
  assert.equal((await deleteLesson(db, N, id)).ok, true);
  assert.match((await deleteLesson(db, N, id)).error, /no longer there/);
  assert.match((await switchLesson(db, N, "1 or 1", true)).error, /no longer there/);
});

test("the request shows each piece of feedback under its label, and the lessons to leave alone", () => {
  const p = buildLessonPrompt("local-quiz", [row({ reasons: ["too easy"], note: "Too obvious" }), row({ source: "edit", rating: null, final_text: "Better?" })], [lesson(), lesson({ text: "No dates.", enabled: false })]);
  assert.match(p, /\[F1\] NEEDS WORK\nReasons: too easy\nEditor's note: Too obvious\nThe AI wrote: Which canyon\?/);
  assert.match(p, /\[F2\] EDITED\n[^]*The editor changed it to: Better\?/);
  assert.match(p, /do not repeat them\):\n- Ask about places\.\n\nLessons the editors switched OFF[^\n]*\n- No dates\.$/);
});

test("why is counted from the feedback itself", () => {
  assert.equal(whyLine([row({ reasons: ["too easy"] }), row({ reasons: ["too easy", "confusing"] }), row({ source: "edit", rating: null })]), 'From 2 rated Needs Work (2 for "too easy") and 1 edit.');
  assert.equal(whyLine([row({ rating: "good" })]), "From 1 rated Good.");
});

test("a suggestion needs real feedback behind it, the right length, and to be new", () => {
  const s = (text, from) => ({ text, from });
  const out = checkSuggestions({ lessons: [s("No source.", []), s("Made-up source.", ["F9"]), s("x".repeat(161), ["F1"]), s("ask about places", ["F1"]), s("Good one.", ["f1"]), s("Good one", ["F1"]), null] }, [row()], [lesson()]);
  assert.deepEqual(out.map((o) => o.text), ["Good one."]);
  assert.equal(checkSuggestions({ lessons: Array.from({ length: 20 }, (_, i) => s(`Lesson ${i}`, ["F1"])) }, [row()], []).length, MAX_SUGGESTED);
  assert.deepEqual(checkSuggestions(null, [row()], []), []);
});

test("an update is due each time new feedback passes another five", async () => {
  assert.deepEqual([[4], [5], [6], [10], [7, 4], [4, 4], [0]].map((a) => isDue(...a)), [false, true, false, true, true, false, false]);
  const db = fakeDb({ game_feedback: [row({ updated_at: "2026-12-26T00:00:00Z" }), row(), row({ kind: "local-poll" })] });
  assert.equal(await newFeedbackCount(db, N, "local-quiz"), 2);
  db.tables.ai_spend = [{ id: 1, purpose: SPEND_PURPOSE, event_key: "local-quiz", created_at: "2026-12-27T00:00:00Z", outcome: "written" }];
  assert.equal(await newFeedbackCount(db, N, "local-quiz"), 1);
});

test("an update replaces only untouched suggestions, keeps a person's choices, and books its cost", async () => {
  const mine = [lesson({ id: 2, text: "Mine.", source: "staff" }), lesson({ id: 3, text: "Reworded.", edited: true }), lesson({ id: 4, text: "Not this.", enabled: false }), lesson({ id: 5, text: "Everywhere.", kind: "all" })];
  const db = fakeDb({ game_feedback: [row({ note: "Too easy" })], game_lessons: [lesson(), ...mine], ai_spend: [] });
  const ai = answers([{ text: "Make it harder.", from: ["F1"] }, { text: "Not this", from: ["F1"] }]);
  assert.deepEqual(await refreshLessons(db, N, "local-quiz", { client: ai, now: NOW }), { ok: true, added: 1, replaced: 1 });
  assert.deepEqual(db.tables.game_lessons.map((l) => l.text).sort(), ["Everywhere.", "Make it harder.", "Mine.", "Not this.", "Reworded."]);
  const made = db.tables.game_lessons.find((l) => l.text === "Make it harder.");
  assert.equal(made.why, "From 1 rated Needs Work.");
  assert.equal(made.evidence[0].title, "Which canyon?");
  const spend = db.tables.ai_spend[0];
  assert.deepEqual([spend.purpose, spend.event_key, spend.outcome], [SPEND_PURPOSE, "local-quiz", "written"]);
  assert.ok(spend.cost_usd > 0 && spend.reserved_usd > spend.cost_usd);
});

test("a suggestion switched off while the AI was thinking stays", async () => {
  const db = fakeDb({ game_feedback: [row()], game_lessons: [lesson()], ai_spend: [] });
  await refreshLessons(db, N, "local-quiz", { client: answers([{ text: "New.", from: ["F1"] }], () => { db.tables.game_lessons[0].enabled = false; }), now: NOW });
  assert.deepEqual(db.tables.game_lessons.map((l) => l.text), ["Ask about places.", "New."]);
});

test("an update that fails leaves the lessons as they were, and says why", async () => {
  const start = () => ({ game_feedback: [row()], game_lessons: [lesson()], ai_spend: [] });
  const run = async (tables, fail, client) => {
    const db = fakeDb(tables, fail);
    const r = await refreshLessons(db, N, "local-quiz", { client, now: NOW });
    assert.equal(r.ok, false);
    assert.deepEqual(db.tables.game_lessons.map((l) => l.text), ["Ask about places."]);
    return { error: r.error, outcome: db.tables.ai_spend.at(-1)?.outcome };
  };
  const ok = answers([{ text: "New.", from: ["F1"] }]);
  assert.match((await run(start(), {}, null)).error, /not connected/);
  assert.match((await run({ ...start(), game_feedback: [] }, {}, ok)).error, /no feedback/);
  const capped = await run({ ...start(), ai_spend: [{ id: 1, newsroom_id: 1, month: "2026-12-01", purpose: "x", cost_usd: 10, reserved_usd: 10, outcome: "written" }, { id: 2, newsroom_id: 1, month: "2026-12", purpose: "x", cost_usd: 10, reserved_usd: 10, outcome: "written" }] }, {}, answers([]));
  assert.match(capped.error, /budget is used up/);
  assert.equal(capped.outcome, "over_cap");
  assert.match((await run(start(), { "ai_spend.insert": "down" }, ok)).error, /could not be booked.*down/);
  assert.equal((await run(start(), {}, { messages: { create: async () => { throw new Error("lost"); } } })).outcome, "no_answer");
  assert.equal((await run(start(), {}, { messages: { create: async () => ({ stop_reason: "end_turn", content: [{ type: "text", text: "oops" }], usage: { input_tokens: 1, output_tokens: 1 } }) } })).outcome, "invalid");
  assert.equal((await run(start(), { "game_lessons.insert": "down" }, ok)).outcome, "write_failed");
  assert.equal((await refreshLessons(fakeDb(start()), N, "local-quiz", { client: answers([]), now: NOW })).added, 0);
});

// ── Two newsrooms (PP-126): each one's feedback and lessons are its own ───────

const theirs = (over) => ({ ...over, newsroom_id: OTHER });
const nothingNamed = [undefined, null, 0, -1, 1.5, "1", NaN];

test("two newsrooms never see each other's ratings, scores, waiting list or edits", async () => {
  const db = fakeDb({
    games: [quiz({ id: 1 }), quiz({ id: 2 }), quiz({ id: 3, newsroom_id: OTHER }), quiz({ id: 4, newsroom_id: OTHER })],
    game_feedback: [row({ id: 1, game_id: 1 }), row({ id: 2, game_id: 3, newsroom_id: OTHER, rating: "good" }), row({ id: 3, game_id: 4, newsroom_id: OTHER, source: "edit", rating: null, final_text: "Theirs" })],
  });
  assert.deepEqual((await gamesToRate(db, N, "u1")).map((g) => g.id), [2]);
  assert.deepEqual((await gamesToRate(db, OTHER, "u1")).map((g) => g.id), []);
  assert.deepEqual((await gamesToRate(db, OTHER, "u2")).map((g) => g.id), [4, 3]);
  assert.equal(scoreLine(scoreOf(await recentFeedback(db, N, "local-quiz", 80))), "Good: 0 of the last 1 rating.");
  assert.equal(scoreLine(scoreOf(await recentFeedback(db, OTHER, "local-quiz", 80))), "Good: 1 of the last 1 rating.");
  assert.deepEqual((await recentFeedback(db, N, "local-quiz", 80)).map((r) => r.id), [1]);
  // The rating one newsroom made on its own game does not show as mine in the other's page.
  const seen = await itemsToRate(db, OTHER, quiz({ id: 1 }), "u1");
  assert.deepEqual(seen.map((i) => i.mine), [null, null]);
});

test("a rating of another newsroom's game is refused in plain words, and an edit to it is kept for nobody", async () => {
  const foreign = quiz({ id: 9, newsroom_id: OTHER });
  const db = fakeDb({ games: [foreign] });
  const key = itemsOf(foreign)[0].key;
  const res = await saveRating(db, { newsroomId: N, gameId: 9, itemKey: key, userId: "u1", rating: "bad" });
  assert.deepEqual(res, { ok: false, error: "This game belongs to another newsroom, so you cannot rate it." });
  const edited = quiz({ id: 9, newsroom_id: OTHER });
  edited.payload.questions[0].question = "Changed?";
  assert.deepEqual(await recordEdits(db, foreign, edited, { newsroomId: N, userId: "u1" }), { ok: true, kind: "local-quiz", count: 0 });
  // A game that does not say whose it is is treated the same, never as this newsroom's.
  const unclaimed = quiz({ id: 9 });
  delete unclaimed.newsroom_id;
  assert.equal((await recordEdits(db, unclaimed, edited, { newsroomId: N, userId: "u1" })).count, 0);
  assert.equal((db.tables.game_feedback || []).length, 0);
  // Its own newsroom can still rate it and edit it.
  assert.equal((await saveRating(db, { newsroomId: OTHER, gameId: 9, itemKey: key, userId: "u3", rating: "good" })).ok, true);
  assert.equal((await recordEdits(db, foreign, edited, { newsroomId: OTHER, userId: "u3" })).count, 1);
  assert.deepEqual(db.tables.game_feedback.map((r) => r.newsroom_id), [OTHER, OTHER]);
});

test("a newsroom's lessons are its own: listing, the same words twice, and a change by another newsroom's id", async () => {
  const db = fakeDb({ game_lessons: [lesson({ id: 1 }), lesson({ id: 2, kind: "all", text: "Keep it short." }), theirs(lesson({ id: 3, text: "Theirs." })), theirs(lesson({ id: 4, kind: "all", text: "Their all." }))] });
  assert.deepEqual((await listLessons(db, N, "local-quiz")).map((l) => l.id).sort(), [1, 2]);
  assert.deepEqual((await listLessons(db, OTHER, "local-quiz")).map((l) => l.id).sort(), [3, 4]);
  // Two newsrooms can each add a lesson with the same words.
  assert.equal((await addLesson(db, OTHER, { kind: "local-quiz", text: "Ask about places.", userId: "u9" })).ok, true);
  assert.match((await addLesson(db, OTHER, { kind: "local-quiz", text: "ask about places", userId: "u9" })).error, /already in the list/);
  assert.equal((await addLesson(db, OTHER, { kind: "local-quiz", text: "Keep it short.", userId: "u9" })).ok, true);
  assert.deepEqual(db.tables.game_lessons.filter((l) => l.text === "Ask about places.").map((l) => l.newsroom_id).sort(), [N, OTHER]);
  // Another newsroom's lesson, by its id, is answered like a deleted one and is left as it was.
  const before = structuredClone(db.tables.game_lessons);
  const gone = { ok: false, error: "That lesson is no longer there. Reload the page." };
  assert.deepEqual(await editLesson(db, OTHER, 1, "Hijacked."), gone);
  assert.deepEqual(await switchLesson(db, OTHER, "2", false), gone);
  assert.deepEqual(await deleteLesson(db, OTHER, 1), gone);
  assert.deepEqual(await deleteLesson(db, N, 3), gone);
  assert.deepEqual(db.tables.game_lessons, before);
  assert.equal((await deleteLesson(db, N, 1)).ok, true);
});

test("an update reads only its newsroom's feedback and replaces only its suggestions; the other's count and last update stay", async () => {
  const db = fakeDb({
    game_feedback: [row({ id: 1, note: "Ours" }), row({ id: 2, newsroom_id: OTHER, note: "Theirs" }), row({ id: 3, newsroom_id: OTHER, note: "Theirs too" })],
    game_lessons: [lesson({ id: 1 }), theirs(lesson({ id: 2, text: "Their suggestion." }))],
    ai_spend: [],
  });
  assert.deepEqual([await newFeedbackCount(db, N, "local-quiz"), await newFeedbackCount(db, OTHER, "local-quiz")], [1, 2]);
  const ai = answers([{ text: "Make it harder.", from: ["F1"] }]);
  assert.deepEqual(await refreshLessons(db, OTHER, "local-quiz", { client: ai, now: NOW }), { ok: true, added: 1, replaced: 1 });
  assert.match(ai.asked[0].messages[0].content, /Theirs/);
  assert.doesNotMatch(ai.asked[0].messages[0].content, /Ours/);
  assert.doesNotMatch(ai.asked[0].messages[0].content, /Ask about places\./);
  assert.deepEqual(db.tables.game_lessons.map((l) => [l.newsroom_id, l.text]).sort(), [[N, "Ask about places."], [OTHER, "Make it harder."]]);
  // The booking is the second newsroom's: the first newsroom's count and "last updated" line are untouched.
  assert.equal(db.tables.ai_spend[0].event_key, spendKey(OTHER, "local-quiz"));
  assert.equal(db.tables.ai_spend[0].newsroom_id, OTHER, "a lesson update counts toward its own newsroom (PP-135)");
  assert.equal(spendKey(N, "local-quiz"), "local-quiz");
  assert.equal(await lastRefresh(db, N, "local-quiz"), null);
  assert.equal((await lastRefresh(db, OTHER, "local-quiz")).outcome, "written");
  assert.deepEqual([await newFeedbackCount(db, N, "local-quiz"), await newFeedbackCount(db, OTHER, "local-quiz")], [1, 0]);
  // The first newsroom's history, booked under the bare kind before this change, still reads.
  db.tables.ai_spend.push({ id: 50, purpose: SPEND_PURPOSE, event_key: "local-quiz", created_at: "2026-12-27T13:00:00Z", outcome: "written" });
  assert.equal((await lastRefresh(db, N, "local-quiz")).at, "2026-12-27T13:00:00Z");
  assert.equal(await newFeedbackCount(db, N, "local-quiz"), 0);
  // The delete of replaced suggestions is checked against the newsroom as well: ids from elsewhere are never removed.
  const none = fakeDb({ game_feedback: [row()], game_lessons: [lesson({ id: 1 }), theirs(lesson({ id: 2 }))], ai_spend: [] });
  await refreshLessons(none, N, "local-quiz", { client: answers([{ text: "New.", from: ["F1"] }]), now: NOW });
  assert.deepEqual(none.tables.game_lessons.map((l) => [l.newsroom_id, l.id === 2]).sort(), [[N, false], [OTHER, true]]);
});

test("a draft carries only its newsroom's lessons, including its all-games ones", async () => {
  const db = fakeDb({ games: [{ id: 60, newsroom_id: N }, { id: 61, newsroom_id: OTHER }], game_lessons: [lesson(), lesson({ id: 2, kind: "all", text: "Ours everywhere.", source: "staff" }), theirs(lesson({ id: 3, text: "Theirs." })), theirs(lesson({ id: 4, kind: "all", text: "Theirs everywhere.", source: "staff" }))] });
  const { lessons } = await lessonClient(db, OTHER, "local-quiz", answers([]));
  assert.deepEqual(lessons.map((l) => l.text).sort(), ["Theirs everywhere.", "Theirs."]);
  // The lessons used are noted against the game, and only for a game of that newsroom.
  assert.match(await recordLessonsUsed(db, OTHER, [60], lessons), /not recorded/);
  assert.equal(await recordLessonsUsed(db, OTHER, [61], lessons), null);
  assert.deepEqual(await lessonsUsedBy(db, N, 61), []);
  assert.deepEqual((await lessonsUsedBy(db, OTHER, 61)).sort(), ["Theirs everywhere.", "Theirs."]);
});

test("leaving out the newsroom is an error, never newsroom 1", async () => {
  const db = fakeDb({ games: [quiz()], game_feedback: [row()], game_lessons: [lesson()], ai_spend: [] });
  for (const bad of nothingNamed) {
    await assert.rejects(() => recentFeedback(db, bad, "local-quiz", 10), /no newsroom was named/);
    await assert.rejects(() => gamesToRate(db, bad, "u1"), /no newsroom/);
    await assert.rejects(() => itemsToRate(db, bad, quiz(), "u1"), /no newsroom/);
    await assert.rejects(() => saveRating(db, { newsroomId: bad, gameId: 7, itemKey: "k", userId: "u1", rating: "good" }), /no newsroom/);
    await assert.rejects(() => recordEdits(db, quiz(), quiz(), { newsroomId: bad, userId: "u1" }), /no newsroom/);
    await assert.rejects(() => listLessons(db, bad, "local-quiz"), /no newsroom/);
    await assert.rejects(() => lessonClient(db, bad, "local-quiz", answers([])), /no newsroom/);
    await assert.rejects(() => addLesson(db, bad, { kind: "local-quiz", text: "New one." }), /no newsroom/);
    await assert.rejects(() => editLesson(db, bad, 1, "Changed."), /no newsroom/);
    await assert.rejects(() => switchLesson(db, bad, 1, false), /no newsroom/);
    await assert.rejects(() => deleteLesson(db, bad, 1), /no newsroom/);
    await assert.rejects(() => lastRefresh(db, bad, "local-quiz"), /no newsroom/);
    await assert.rejects(() => newFeedbackCount(db, bad, "local-quiz"), /no newsroom/);
    await assert.rejects(() => refreshLessons(db, bad, "local-quiz", { client: answers([]) }), /no newsroom/);
    await assert.rejects(() => lessonsUsedBy(db, bad, 7), /no newsroom/);
    await assert.rejects(() => recordLessonsUsed(db, bad, [7], [lesson()]), /no newsroom/);
  }
  // A drafter run that names no newsroom is a failure, and drafts nothing.
  let ran = false;
  const keep = DRAFTERS["local-quiz"].run;
  DRAFTERS["local-quiz"].run = async () => { ran = true; return {}; };
  try {
    const r = await runDrafter("local-quiz", db);
    assert.equal(r.ok, false);
    assert.match(r.report, /no newsroom was named/);
    assert.equal(ran, false);
  } finally { DRAFTERS["local-quiz"].run = keep; }
});

test("every rating, edit and lesson saved names its newsroom, so none lands in newsroom 1 by default", async () => {
  const db = fakeDb({ games: [quiz({ newsroom_id: OTHER }), quiz({ id: 8, newsroom_id: OTHER })], ai_spend: [] });
  const g = quiz({ newsroom_id: OTHER });
  const key = itemsOf(g)[0].key;
  assert.equal((await saveRating(db, { newsroomId: OTHER, gameId: 7, itemKey: key, userId: "u1", rating: "good" })).ok, true);
  const edited = quiz({ newsroom_id: OTHER });
  edited.payload.questions[1].question = "Changed lake?";
  assert.equal((await recordEdits(db, g, edited, { newsroomId: OTHER, userId: "u1" })).count, 1);
  assert.equal((await addLesson(db, OTHER, { kind: "local-quiz", text: "Mine.", userId: "u1" })).ok, true);
  assert.equal((await refreshLessons(db, OTHER, "local-quiz", { client: answers([{ text: "Suggested.", from: ["F1"] }]), now: NOW })).added, 1);
  assert.ok(db.tables.game_feedback.length >= 2 && db.tables.game_lessons.length >= 2);
  for (const r of [...db.tables.game_feedback, ...db.tables.game_lessons]) assert.equal(r.newsroom_id, OTHER);
});
