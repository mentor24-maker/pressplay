import { test } from "node:test";
import assert from "node:assert/strict";
import { NO_PAGE_YET_MESSAGE, recordOutcome, listGames, summarizeGame, actionsFor, publishGame, unpublishGame, retireGame, cleanFilter } from "./adminGames.js";

const game = (extra = {}) => ({ id: 1, type: "quiz", status: "draft", payload: { title: "T", questions: [{ question: "Q?" }] }, created_at: "2026-12-16T10:00:00Z", published_at: null, newsroom_id: 1, ...extra });

/** A tiny in-memory `games` table with the query shapes this module uses. */
function fakeDb(rows, { failUpdate = false, loseUpdate = false, failRead = false, reorderKeys = false } = {}) {
  const t = rows.map((r) => structuredClone(r));
  const log = [];
  return {
    rows: t, log,
    from() {
      const q = { op: "select", eq: [], range: null, patch: null, single: false };
      const b = {
        select() { return b; },
        update(p) { q.op = "update"; q.patch = p; return b; },
        eq(c, v) { q.eq.push([c, v]); return b; },
        order() { return b; },
        range(a, z) { q.range = [a, z]; return b; },
        maybeSingle() { q.single = true; return b; },
        then(res, rej) { return Promise.resolve(run()).then(res, rej); },
      };
      const run = () => {
        log.push({ op: q.op, eq: q.eq });
        if (failRead) return { data: null, error: { message: "down" } };
        let hit = t.filter((r) => q.eq.every(([c, v]) => r[c] === v));
        if (q.op === "update") {
          if (failUpdate) return { data: null, error: { message: "boom" } };
          if (loseUpdate) return { data: [], error: null };
          hit.forEach((r) => Object.assign(r, q.patch));
          const rev = (v) => Array.isArray(v) ? v.map(rev) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).reverse().map((k) => [k, rev(v[k])])) : v;
          return { data: hit.map((r) => (reorderKeys ? rev({ ...r }) : { ...r })), error: null };
        }
        hit = [...hit].sort((x, y) => y.id - x.id);
        if (q.range) hit = hit.slice(q.range[0], q.range[1] + 1);
        return q.single ? { data: hit[0] ? structuredClone(hit[0]) : null, error: null } : { data: structuredClone(hit), error: null };
      };
      return b;
    },
  };
}

test("lists every game newest first and filters by type and status, combined", async () => {
  const db = fakeDb([game({ id: 1 }), game({ id: 2, type: "poll", status: "published" }), game({ id: 3, type: "poll" }), game({ id: 4, status: "retired" })]);
  assert.deepEqual((await listGames(db, { newsroomId: 1 })).rows.map((g) => g.id), [4, 3, 2, 1]);
  assert.deepEqual((await listGames(db, { newsroomId: 1, type: "poll" })).rows.map((g) => g.id), [3, 2]);
  assert.deepEqual((await listGames(db, { newsroomId: 1, type: "poll", status: "draft" })).rows.map((g) => g.id), [3]);
});

test("a filter value off the list is ignored and never reaches the database", async () => {
  const db = fakeDb([game({ id: 1 }), game({ id: 2, type: "poll" })]);
  assert.equal((await listGames(db, { newsroomId: 1, type: "x'; drop", status: ["draft"] })).rows.length, 2);
  assert.equal(db.log.some((l) => l.eq.some(([c]) => c !== "newsroom_id")), false, "only the newsroom narrows the read");
  assert.equal(cleanFilter("draft", ["draft"]), "draft");
  assert.equal(cleanFilter(undefined, ["draft"]), null);
});

test("reads every page, not just the first", async () => {
  const db = fakeDb(Array.from({ length: 7 }, (_, i) => game({ id: i + 1 })));
  assert.equal((await listGames(db, { newsroomId: 1 }, { pageRows: 3 })).rows.length, 7);
});

test("a failed read says so", async () => {
  assert.match((await listGames(fakeDb([], { failRead: true }), { newsroomId: 1 })).error, /down/);
});

test("summaries cover every payload shape and never break", () => {
  assert.match(summarizeGame(game()).preview, /Q\? \(1 question\)/);
  assert.equal(summarizeGame(game()).title, "T");
  assert.match(summarizeGame(game({ payload: { items: [{ headline: "H" }, {}] } })).preview, /H \(2 items\)/);
  assert.match(summarizeGame(game({ type: "satire", payload: { headlines: ["A", "B", "C"] } })).preview, /A \(3 headlines\)/);
  assert.equal(summarizeGame(game({ type: "poll", payload: { question: "Which?" } })).preview, "Which?");
  for (const payload of [{}, null, "x", { questions: [] }]) assert.equal(summarizeGame(game({ payload })).title, "(unrecognised game)");
});

test("the buttons each status allows", () => {
  assert.deepEqual(actionsFor("draft"), { publish: true, unpublish: false, retire: true });
  assert.deepEqual(actionsFor("published"), { publish: false, unpublish: true, retire: true });
  assert.deepEqual(actionsFor("retired"), { publish: false, unpublish: false, retire: false });
});

test("publish sets the status, published_at and approved_by", async () => {
  const db = fakeDb([game()]);
  const r = await publishGame(db, "1", { newsroomId: 1, userId: "u-7", expected: "draft", now: Date.parse("2026-12-16T18:00:00Z") });
  assert.deepEqual(r, { ok: true, status: "published" });
  assert.equal(db.rows[0].published_at, "2026-12-16T18:00:00.000Z");
  assert.equal(db.rows[0].approved_by, "u-7");
});

test("publish needs an approver and a publishable game", async () => {
  const db = fakeDb([game(), game({ id: 2, status: "published" }), game({ id: 3, status: "retired" })]);
  for (const who of [undefined, null, ""]) assert.equal((await publishGame(db, 1, { newsroomId: 1, userId: who })).ok, false);
  assert.match((await publishGame(db, 2, { newsroomId: 1, userId: "u" })).error, /game 2 is published, not a draft or approved/);
  assert.equal((await publishGame(db, 3, { newsroomId: 1, userId: "u" })).ok, false);
  for (const id of ["99", "abc", "-1", ""]) assert.equal((await publishGame(db, id, { newsroomId: 1, userId: "u" })).ok, false, id);
  assert.equal(db.rows[0].status, "draft");
});

test("a press on a game that changed meanwhile errors and changes nothing", async () => {
  const db = fakeDb([game({ status: "published" })]);
  const r = await publishGame(db, 1, { newsroomId: 1, userId: "u", expected: "draft" });
  assert.equal(r.ok, false);
  assert.match(r.error, /game 1 is published, not draft/);
  assert.equal((await retireGame(db, 1, { newsroomId: 1, expected: "draft" })).ok, false);
  assert.equal(db.rows[0].status, "published");
});

test("unpublish returns a published game to draft; only published", async () => {
  const db = fakeDb([game({ status: "published", published_at: "2026-12-16T18:00:00Z" }), game({ id: 2 })]);
  assert.deepEqual(await unpublishGame(db, 1, { newsroomId: 1, expected: "published" }), { ok: true, status: "draft" });
  assert.equal(db.rows[0].published_at, null);
  assert.equal((await unpublishGame(db, 2, { newsroomId: 1 })).ok, false);
});

test("retire works from any status but retired", async () => {
  const db = fakeDb([game(), game({ id: 2, status: "published" }), game({ id: 3, status: "retired" })]);
  assert.equal((await retireGame(db, 1, { newsroomId: 1 })).ok, true);
  assert.equal((await retireGame(db, 2, { newsroomId: 1 })).ok, true);
  assert.match((await retireGame(db, 3, { newsroomId: 1 })).error, /already retired/);
  assert.deepEqual(db.rows.map((r) => r.status), ["retired", "retired", "retired"]);
});

test("retiring records when, in the payload, and keeps the rest of it", async () => {
  const db = fakeDb([game({ id: 2, status: "published", published_at: "2026-12-20T00:00:00Z" })]);
  assert.equal((await retireGame(db, 2, { newsroomId: 1, now: Date.parse("2026-12-27T12:00:00Z") })).ok, true);
  assert.equal(db.rows[0].payload.retired_at, "2026-12-27T12:00:00.000Z");
  assert.equal(db.rows[0].payload.title, "T");
  assert.equal(db.rows[0].published_at, "2026-12-20T00:00:00Z", "retiring keeps published_at");
});

test("a failed or lost write says so", async () => {
  assert.match((await publishGame(fakeDb([game()], { failUpdate: true }), 1, { newsroomId: 1, userId: "u" })).error, /boom/);
  assert.match((await publishGame(fakeDb([game()], { loseUpdate: true }), 1, { newsroomId: 1, userId: "u" })).error, /was not changed/);
  assert.equal((await retireGame(fakeDb([], {}), 5, { newsroomId: 1 })).ok, false);
});

// ---- PP-50: editing a draft ----
import { editGame, editShape, applyEdit, canEdit, getGame } from "./adminGames.js";

const quizGame = (extra = {}) => game({
  payload: { local: true, title: "T", model: "m", questions: [
    { question: "Q1?", options: ["a", "b", "c"], answer: 1, explanation: "Because.", story_guid: "g1", source: "S", url: "u1" },
    { question: "Q2?", options: ["x", "y", "z"], answer: 0, explanation: "Why.", story_guid: "g2", source: "S", url: "u2" },
  ] }, ...extra });
const quizFields = (o = {}) => ({
  "q0.question": "New Q1?", "q0.opt0": "a", "q0.opt1": "B!", "q0.opt2": "c", "q0.answer": "2", "q0.explanation": "Better.",
  "q1.question": "Q2?", "q1.opt0": "x", "q1.opt1": "y", "q1.opt2": "z", "q1.answer": "0", "q1.explanation": "Why.", ...o,
});
const unchanged = (db, before) => assert.deepEqual(db.rows[0].payload, before);

test("a good quiz edit changes the edited fields and keeps the drafter's own", async () => {
  const db = fakeDb([quizGame()]);
  const saved = await editGame(db, "1", { newsroomId: 1, fields: quizFields(), expected: "draft" });
  assert.equal(saved.ok, true);
  const p = db.rows[0].payload;
  // Both versions come back, so the edit can teach the AI (PP-111).
  assert.deepEqual(saved.before.payload, quizGame().payload);
  assert.deepEqual(saved.after.payload, p);
  assert.equal(p.questions[0].question, "New Q1?");
  assert.deepEqual(p.questions[0].options, ["a", "B!", "c"]);
  assert.equal(p.questions[0].answer, 2);
  assert.equal(p.questions[0].explanation, "Better.");
  assert.equal(p.questions[0].story_guid, "g1");
  assert.equal(p.questions[0].url, "u1");
  assert.equal(p.local, true);
  assert.equal(p.model, "m");
});

test("quiz refusals say what is wrong and leave the row unchanged", async () => {
  const cases = [
    [{ "q1.answer": "" }, /Question 2 has no right answer\./],
    [{ "q1.answer": "7" }, /Question 2 has no right answer\./],
    [{ "q0.question": "  " }, /Question 1 is empty\./],
    [{ "q0.opt1": "" }, /Question 1 has an empty option\./],
    [{ "q0.opt1": "A" }, /Question 1 has two options that are the same\./],
    [{ "q0.explanation": "" }, /Question 1 has lost its explanation\./],
  ];
  for (const [change, msg] of cases) {
    const db = fakeDb([quizGame()]);
    const before = structuredClone(db.rows[0].payload);
    const r = await editGame(db, 1, { newsroomId: 1, fields: quizFields(change) });
    assert.equal(r.ok, false);
    assert.match(r.error, msg);
    unchanged(db, before);
  }
  const one = game({ payload: { questions: [{ question: "Q", options: ["only"], answer: 0 }] } });
  assert.match(applyEdit(one, { "q0.question": "Q", "q0.opt0": "only", "q0.answer": "0" }).error, /at least two options/);
});

test("a headline quiz edits the blanked headline, answer and wrong options; the real headline stays", async () => {
  const items = [{ headline: "Denver fire closes road", blanked: "Denver _____ closes road", answer: "fire", wrong: ["flood", "snow", "crash"], story_guid: "g", source: "S", url: "u" }];
  const db = fakeDb([game({ payload: { local: true, format: "headline", items } })]);
  const f = { "i0.blanked": "Denver fire _____ road", "i0.answer": "closes", "i0.wrong0": "flood", "i0.wrong1": "ice", "i0.wrong2": "crash" };
  assert.equal(editShape(db.rows[0]), "items");
  assert.equal((await editGame(db, 1, { newsroomId: 1, fields: f })).ok, true);
  const it = db.rows[0].payload.items[0];
  assert.equal(it.blanked, "Denver fire _____ road");
  assert.deepEqual(it.wrong, ["flood", "ice", "crash"]);
  assert.equal(it.headline, "Denver fire closes road");
  assert.equal(db.rows[0].payload.format, "headline");
  const before = structuredClone(db.rows[0].payload);
  assert.match((await editGame(db, 1, { newsroomId: 1, fields: { ...f, "i0.blanked": "Denver shuts road" } })).error, /no blank/);
  assert.match((await editGame(db, 1, { newsroomId: 1, fields: { ...f, "i0.answer": "blaze" } })).error, /give back the real headline/);
  assert.match((await editGame(db, 1, { newsroomId: 1, fields: { ...f, "i0.blanked": "Denver _____ _____ road" } })).error, /exactly one blank/);
  assert.match((await editGame(db, 1, { newsroomId: 1, fields: { ...f, "i0.wrong1": "Fire" } })).error, /already shows|two options/);
  assert.match((await editGame(db, 1, { newsroomId: 1, fields: { ...f, "i0.wrong1": "road" } })).error, /already shows in the headline/);
  assert.match((await editGame(db, 1, { newsroomId: 1, fields: { ...f, "i0.wrong0": "Closes" } })).error, /two options that are the same/);
  assert.match((await editGame(db, 1, { newsroomId: 1, fields: { ...f, "i0.answer": "" } })).error, /no right answer/);
  unchanged(db, before);
});

test("a predict draft edits question, options and date", async () => {
  const payload = { question: "Will X?", options: ["Yes", "No"], answer_date: "2026-12-30", url: "u", source: "S", story_guid: "g", model: "m" };
  const db = fakeDb([game({ type: "predict", payload })]);
  const f = { question: "Will X pass?", opt0: "Yes", opt1: "Not yet", answer_date: "2027-01-05" };
  assert.equal((await editGame(db, 1, { newsroomId: 1, fields: f })).ok, true);
  assert.deepEqual(db.rows[0].payload, { ...payload, question: "Will X pass?", options: ["Yes", "Not yet"], answer_date: "2027-01-05" });
  for (const [change, msg] of [[{ question: "" }, /question is empty/], [{ opt1: "yes" }, /same/], [{ answer_date: "2026-02-31" }, /real date/], [{ answer_date: "soon" }, /real date/]]) {
    const r = await editGame(db, 1, { newsroomId: 1, fields: { ...f, ...change } });
    assert.match(r.error, msg);
  }
  assert.equal(db.rows[0].payload.answer_date, "2027-01-05");
});

test("5: once a result is recorded the question's wording and options cannot change (points were paid for them)", async () => {
  const payload = { question: "Will X?", options: ["Yes", "No"], answer_date: "2026-12-30", outcome: 0, resolved_at: "2026-12-30T20:00:00Z" };
  const db = fakeDb([game({ type: "predict", status: "draft", payload })]);
  const f = { question: "Will X?", opt0: "Yes", opt1: "No", answer_date: "2027-01-05" };
  assert.match((await editGame(db, 1, { newsroomId: 1, fields: { ...f, question: "Will X pass?" } })).error, /result is already recorded/);
  assert.match((await editGame(db, 1, { newsroomId: 1, fields: { ...f, opt1: "Nope" } })).error, /result is already recorded/);
  assert.equal((await editGame(db, 1, { newsroomId: 1, fields: f })).ok, true, "the date may still change");
  assert.equal(db.rows[0].payload.answer_date, "2027-01-05");
  assert.equal(db.rows[0].payload.question, "Will X?");
});

test("a poll draft edits question and choices, and has no right answer to check", async () => {
  const payload = { title: "T", question: "Which?", choices: ["A", "B", "C"], headline: "H", source: "S", url: "u" };
  const db = fakeDb([game({ type: "poll", payload })]);
  assert.equal((await editGame(db, 1, { newsroomId: 1, fields: { question: "Which one?", opt0: "A", opt1: "B2", opt2: "C" } })).ok, true);
  assert.deepEqual(db.rows[0].payload.choices, ["A", "B2", "C"]);
  assert.equal(db.rows[0].payload.headline, "H");
  assert.match((await editGame(db, 1, { newsroomId: 1, fields: { question: "Which?", opt0: "A", opt1: "", opt2: "C" } })).error, /empty option/);
  assert.match((await editGame(db, 1, { newsroomId: 1, fields: { question: "", opt0: "A", opt1: "B", opt2: "C" } })).error, /empty/);
});

test("a satire draft edits invented headlines only; real ones and every kind stay as they were", async () => {
  const headlines = [
    { headline: "Real one", answer: "fact", needs_editor_check: false, story_guid: "g", source: "S", url: "u" },
    { headline: "Made up", answer: "fiction", needs_editor_check: true },
    { headline: "Joke", answer: "satire", needs_editor_check: true },
  ];
  const db = fakeDb([game({ type: "satire", payload: { local: true, headlines } })]);
  const f = { "h0.headline": "TAMPERED", "h1.headline": "Made up better", "h2.headline": "Joke better" };
  assert.equal((await editGame(db, 1, { newsroomId: 1, fields: f })).ok, true);
  const h = db.rows[0].payload.headlines;
  assert.deepEqual(h.map((x) => x.headline), ["Real one", "Made up better", "Joke better"]);
  assert.deepEqual(h.map((x) => x.answer), ["fact", "fiction", "satire"]);
  assert.equal(h[0].url, "u");
  assert.match((await editGame(db, 1, { newsroomId: 1, fields: { ...f, "h1.headline": "real ONE" } })).error, /copies a real one/);
  assert.match((await editGame(db, 1, { newsroomId: 1, fields: { ...f, "h2.headline": " " } })).error, /Headline 3 is empty/);
});

test("a published or retired game cannot be saved", async () => {
  for (const status of ["published", "retired"]) {
    const db = fakeDb([quizGame({ status })]);
    const before = structuredClone(db.rows[0].payload);
    const r = await editGame(db, 1, { newsroomId: 1, fields: quizFields() });
    assert.equal(r.ok, false);
    assert.match(r.error, /Unpublish it first to edit it\./);
    unchanged(db, before);
  }
  assert.equal(canEdit("draft") && canEdit("approved"), true);
  assert.equal(canEdit("published") || canEdit("retired"), false);
});

test("a page that is out of date, a missing game and a failed or lost write are all errors", async () => {
  const db = fakeDb([quizGame({ status: "approved" })]);
  assert.match((await editGame(db, 1, { newsroomId: 1, fields: quizFields(), expected: "draft" })).error, /is approved, not draft/);
  for (const id of ["abc", "0", "99"]) assert.equal((await editGame(db, id, { newsroomId: 1, fields: quizFields() })).ok, false);
  assert.match((await editGame(fakeDb([quizGame()], { failUpdate: true }), 1, { newsroomId: 1, fields: quizFields() })).error, /boom/);
  assert.match((await editGame(fakeDb([quizGame()], { loseUpdate: true }), 1, { newsroomId: 1, fields: quizFields() })).error, /was not saved/);
  assert.match((await editGame(fakeDb([], { failRead: true }), 1, { newsroomId: 1, fields: quizFields() })).error, /down/);
});

test("an unknown payload shape is refused, and getGame reads one game", async () => {
  assert.equal(editShape(game({ payload: {} })), null);
  assert.match(applyEdit(game({ payload: {} }), {}).error, /not in a shape/);
  const db = fakeDb([quizGame()]);
  assert.equal((await getGame(db, "1", 1)).game.id, 1);
  assert.equal((await getGame(db, "9", 1)).missing, true);
  assert.equal((await getGame(db, "x", 1)).missing, true);
});

test("a neighborhood quiz (clue and place, no question) can be edited, and place follows the right option", async () => {
  const hood = () => game({ payload: { local: true, questions: [
    { clue: "Crash closes road in _____", place: "Aurora", options: ["Aurora", "Golden", "Lakewood"], answer: 0, story_guid: "g", source: "S", url: "u" },
  ] } });
  const same = { "q0.question": "Crash closes road in _____", "q0.opt0": "Aurora", "q0.opt1": "Golden", "q0.opt2": "Lakewood", "q0.answer": "0" };
  const db = fakeDb([hood()]);
  assert.equal((await editGame(db, 1, { newsroomId: 1, fields: same })).ok, true);
  assert.deepEqual(db.rows[0].payload.questions[0], hood().payload.questions[0]);
  const db2 = fakeDb([hood()]);
  assert.equal((await editGame(db2, 1, { newsroomId: 1, fields: { ...same, "q0.question": "Fire closes road in _____", "q0.answer": "1" } })).ok, true);
  const q = db2.rows[0].payload.questions[0];
  assert.equal(q.clue, "Fire closes road in _____");
  assert.equal(q.place, "Golden");
  assert.equal("question" in q, false);
  const db3 = fakeDb([hood()]);
  assert.equal((await editGame(db3, 1, { newsroomId: 1, fields: { ...same, "q0.explanation": "Aurora is east of Denver" } })).ok, true);
  assert.equal("explanation" in db3.rows[0].payload.questions[0], false);
  assert.match((await editGame(fakeDb([hood()]), 1, { newsroomId: 1, fields: { ...same, "q0.question": "Crash in Aurora" } })).error, /still shows the right place/);
});

test("a good save is not reported as lost when the database reorders keys", async () => {
  const db = fakeDb([game({ payload: { questions: [{ question: "Q?", options: ["a", "b"], answer: 0 }] } })], { reorderKeys: true });
  const r = await editGame(db, 1, { newsroomId: 1, fields: { "q0.question": "Q?", "q0.opt0": "a", "q0.opt1": "b", "q0.answer": "0", "q0.explanation": "New." } });
  assert.equal(r.ok, true);
});

// ---- Writing a quiz by hand (PP-74) ----

import { checkNewQuiz, createGame, sourceOf, checkQuestionCore } from "./adminGames.js";

const goodQ = (n = 1) => ({ question: `Q${n}?`, options: ["a", "b", "c", "d"], answer: 1, explanation: "Because.", url: "https://www.ksl.com/a/b" });
const quiz = (extra = {}, count = 5) => ({ kind: "daily_news", title: "My quiz", questions: Array.from({ length: count }, (_, i) => goodQ(i + 1)), ...extra });

test("a complete Daily News Quiz gets the drafters' shape", () => {
  const { payload, error } = checkNewQuiz(quiz());
  assert.equal(error, undefined);
  assert.equal(payload.format, "daily_news");
  assert.equal(payload.title, "My quiz");
  assert.deepEqual(payload.questions[0], { question: "Q1?", options: ["a", "b", "c", "d"], answer: 1, explanation: "Because.", url: "https://www.ksl.com/a/b", source: "ksl.com" });
});

test("a Know Your City quiz is local, with no format, and takes 3 to 5 questions", () => {
  const { payload } = checkNewQuiz(quiz({ kind: "know_your_city" }, 3));
  assert.equal(payload.local, true);
  assert.equal("format" in payload, false);
  assert.match(checkNewQuiz(quiz({ kind: "know_your_city" }, 6)).error, /3 to 5/);
  assert.match(checkNewQuiz(quiz({}, 4)).error, /5 to 7/);
  assert.match(checkNewQuiz(quiz({}, 8)).error, /5 to 7/);
});

test("each bad quiz is refused in plain words", () => {
  const withQ = (patch) => { const q = quiz(); q.questions[2] = { ...q.questions[2], ...patch }; return q; };
  assert.match(checkNewQuiz(quiz({ title: "  " })).error, /title/);
  assert.match(checkNewQuiz(quiz({ kind: "poll" })).error, /Choose/);
  assert.match(checkNewQuiz(withQ({ question: "" })).error, /Question 3 is empty/);
  assert.match(checkNewQuiz(withQ({ options: ["a"], answer: 0 })).error, /Question 3 needs at least two/);
  assert.match(checkNewQuiz(withQ({ options: ["a", "", "c"] })).error, /Question 3 has an empty/);
  assert.match(checkNewQuiz(withQ({ options: ["a", "A", "c"] })).error, /Question 3 has two options that are the same/);
  assert.match(checkNewQuiz(withQ({ answer: null })).error, /Question 3 has no right answer/);
  assert.match(checkNewQuiz(withQ({ answer: 9 })).error, /Question 3 has no right answer/);
  assert.match(checkNewQuiz(withQ({ explanation: " " })).error, /Question 3 has no explanation/);
  assert.match(checkNewQuiz(withQ({ url: "" })).error, /Question 3 needs a story link/);
  assert.match(checkNewQuiz(withQ({ url: "ftp://x.com/a" })).error, /story link/);
  assert.match(checkNewQuiz(withQ({ url: "javascript:alert(1)" })).error, /story link/);
});

test("sourceOf gives the site name", () => {
  assert.equal(sourceOf("https://www.ksl.com/x"), "ksl.com");
  assert.equal(sourceOf("http://deseret.com"), "deseret.com");
  assert.equal(sourceOf("nonsense"), "");
});

test("the edit form and the new form share one question check", () => {
  assert.equal(checkQuestionCore("Question 1", { question: "Q", options: ["a", "b"], rawAnswer: "1" }).answer, 1);
  assert.match(checkQuestionCore("Question 1", { question: "Q", options: ["a", "b"], rawAnswer: undefined }).error, /no right answer/);
  const g = game({ payload: { questions: [{ question: "Q?", options: ["a", "b"], answer: 0, explanation: "E" }] } });
  assert.match(applyEdit(g, { "q0.question": "Q?", "q0.opt0": "a", "q0.opt1": "a", "q0.answer": "0", "q0.explanation": "E" }).error, /two options that are the same/);
  assert.equal(applyEdit(g, { "q0.question": "Q2?", "q0.opt0": "a", "q0.opt1": "b", "q0.answer": "1", "q0.explanation": "E" }).payload.questions[0].answer, 1);
});

/** A tiny `games` table that takes inserts. */
function insertDb({ failInsert = false, noRow = false, alter = false } = {}) {
  const rows = [];
  return {
    rows,
    from() {
      let op = "select"; let row; let id;
      const b = {
        insert(r) { op = "insert"; row = r[0]; return b; },
        select() { return b; },
        eq(_c, v) { id = v; return b; },
        maybeSingle() { op = "read"; return b; },
        then(res, rej) {
          return Promise.resolve((() => {
            if (op === "insert") {
              if (failInsert) return { data: null, error: { message: "boom" } };
              if (noRow) return { data: [], error: null };
              const saved = { id: rows.length + 1, ...structuredClone(row) };
              if (alter) saved.status = "published";
              rows.push(saved);
              return { data: [{ id: saved.id }], error: null };
            }
            return { data: rows.find((r) => r.id === id) || null, error: null };
          })()).then(res, rej);
        },
      };
      return b;
    },
  };
}

test("createGame saves a draft by the signed-in user and reads it back", async () => {
  const db = insertDb();
  const res = await createGame(db, quiz(), { newsroomId: 1, userId: "user-1" });
  assert.deepEqual(res, { ok: true, id: 1 });
  assert.equal(db.rows[0].created_by, "user-1");
  assert.equal(db.rows[0].status, "draft");
  assert.equal(db.rows[0].type, "quiz");
  assert.equal(db.rows[0].story_id, null);
});

test("createGame saves nothing for a bad quiz, and says so for a failed write", async () => {
  const db = insertDb();
  assert.match((await createGame(db, quiz({ title: "" }), { newsroomId: 1, userId: "u" })).error, /title/);
  assert.equal(db.rows.length, 0);
  assert.equal((await createGame(db, quiz(), { newsroomId: 1 })).ok, false);
  assert.match((await createGame(insertDb({ failInsert: true }), quiz(), { newsroomId: 1, userId: "u" })).error, /boom/);
  assert.match((await createGame(insertDb({ noRow: true }), quiz(), { newsroomId: 1, userId: "u" })).error, /not saved/);
  assert.match((await createGame(insertDb({ alter: true }), quiz(), { newsroomId: 1, userId: "u" })).error, /did not read back/);
});

test("5b: a date-only edit of a decided question keeps its stored wording exactly, even with a double space", async () => {
  const payload = { question: "Will  X pass?", options: ["Yes ", "No"], answer_date: "2026-12-30", outcome: 0, resolved_at: "2026-12-30T20:00:00Z" };
  const db = fakeDb([game({ type: "predict", status: "draft", payload })]);
  assert.equal((await editGame(db, 1, { newsroomId: 1, fields: { question: "Will X pass?", opt0: "Yes", opt1: "No", answer_date: "2027-01-05" } })).ok, true);
  assert.equal(db.rows[0].payload.question, "Will  X pass?");
  assert.deepEqual(db.rows[0].payload.options, ["Yes ", "No"]);
  assert.equal(db.rows[0].payload.answer_date, "2027-01-05");
});

// ---------------------------------------------------------------------------
// Each newsroom sees and changes only its own games (PP-136).
// ---------------------------------------------------------------------------

const two = () => fakeDb([
  game({ id: 1, newsroom_id: 1 }),
  game({ id: 2, newsroom_id: 2 }),
  game({ id: 3, newsroom_id: 2, status: "published" }),
  quizGame({ id: 4, newsroom_id: 1 }),
]);

test("with two newsrooms, each list holds only its own games", async () => {
  const db = two();
  assert.deepEqual((await listGames(db, { newsroomId: 1 })).rows.map((g) => g.id), [4, 1]);
  assert.deepEqual((await listGames(db, { newsroomId: 2 })).rows.map((g) => g.id), [3, 2]);
  assert.deepEqual((await listGames(db, { newsroomId: 2, status: "published" })).rows.map((g) => g.id), [3]);
});

test("another newsroom's game opens as a missing one", async () => {
  const db = two();
  assert.equal((await getGame(db, "2", 1)).missing, true);
  assert.equal((await getGame(db, "2", 2)).game.id, 2);
});

test("leaving the newsroom out is an error, never newsroom 1", async () => {
  const db = two();
  for (const bad of [undefined, null, 0, "1", -1, 1.5]) {
    await assert.rejects(listGames(db, { newsroomId: bad }), /no newsroom/);
    await assert.rejects(getGame(db, "1", bad), /no newsroom/);
    await assert.rejects(retireGame(db, 1, { newsroomId: bad }), /no newsroom/);
    await assert.rejects(editGame(db, 1, { fields: quizFields(), newsroomId: bad }), /no newsroom/);
    await assert.rejects(recordOutcome(db, 1, { outcome: "0", newsroomId: bad }), /no newsroom/);
    await assert.rejects(createGame(db, quiz(), { userId: "u", newsroomId: bad }), /no newsroom/);
  }
  await assert.rejects(listGames(db), /no newsroom/);
  await assert.rejects(publishGame(db, 1, { userId: "u" }), /no newsroom/);
  await assert.rejects(unpublishGame(db, 1), /no newsroom/);
});

test("unpublish, retire and edit on another newsroom's game change nothing and say it does not exist", async () => {
  const db = two();
  const before = JSON.stringify(db.rows);
  assert.match((await unpublishGame(db, 3, { newsroomId: 1 })).error, /game 3 does not exist/);
  assert.match((await retireGame(db, 2, { newsroomId: 1 })).error, /game 2 does not exist/);
  assert.match((await editGame(db, 2, { fields: quizFields(), newsroomId: 1 })).error, /game 2 does not exist/);
  assert.match((await retireGame(db, 1, { newsroomId: 2 })).error, /game 1 does not exist/);
  assert.equal(JSON.stringify(db.rows), before);
});

test("the write itself names the newsroom, so a game that moved between the read and the write is not touched", async () => {
  const db = two();
  await retireGame(db, 1, { newsroomId: 1 });
  const update = db.log.find((l) => l.op === "update");
  assert.deepEqual(update.eq.map(([c]) => c).sort(), ["id", "newsroom_id", "status"]);
});

test("Record Results on another newsroom's game changes nothing", async () => {
  const db = fakeDb([game({ id: 7, type: "predict", status: "published", newsroom_id: 2, payload: { question: "Q?", options: ["A", "B"], answer_date: "2026-12-20" } })]);
  const before = JSON.stringify(db.rows);
  assert.match((await recordOutcome(db, 7, { outcome: "0", newsroomId: 1 })).error, /game 7 does not exist/);
  assert.equal(JSON.stringify(db.rows), before);
});

test("a game of any newsroom but the first cannot be published, and the message says why", async () => {
  const db = two();
  const r = await publishGame(db, 2, { userId: "u", newsroomId: 2 });
  assert.deepEqual(r, { ok: false, error: NO_PAGE_YET_MESSAGE });
  assert.match(NO_PAGE_YET_MESSAGE, /no page for readers yet/);
  assert.equal(db.rows.find((g) => g.id === 2).status, "draft");
  assert.equal((await publishGame(db, 1, { userId: "u", newsroomId: 1 })).ok, true, "the first newsroom still publishes");
});

test("a second newsroom may still unpublish and retire its own games", async () => {
  const db = two();
  assert.equal((await unpublishGame(db, 3, { newsroomId: 2 })).ok, true);
  assert.equal((await retireGame(db, 2, { newsroomId: 2 })).ok, true);
});

test("a hand-written quiz is saved to its writer's newsroom", async () => {
  const db = insertDb();
  assert.deepEqual(await createGame(db, quiz(), { userId: "u", newsroomId: 2 }), { ok: true, id: 1 });
  assert.equal(db.rows[0].newsroom_id, 2);
});
