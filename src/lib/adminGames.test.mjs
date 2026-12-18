import { test } from "node:test";
import assert from "node:assert/strict";
import { listGames, summarizeGame, actionsFor, publishGame, unpublishGame, retireGame, cleanFilter } from "./adminGames.js";

const game = (extra = {}) => ({ id: 1, type: "quiz", status: "draft", payload: { title: "T", questions: [{ question: "Q?" }] }, created_at: "2026-12-16T10:00:00Z", published_at: null, ...extra });

/** A tiny in-memory `games` table with the query shapes this module uses. */
function fakeDb(rows, { failUpdate = false, loseUpdate = false, failRead = false } = {}) {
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
          return { data: hit.map((r) => ({ ...r })), error: null };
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
  assert.deepEqual((await listGames(db)).rows.map((g) => g.id), [4, 3, 2, 1]);
  assert.deepEqual((await listGames(db, { type: "poll" })).rows.map((g) => g.id), [3, 2]);
  assert.deepEqual((await listGames(db, { type: "poll", status: "draft" })).rows.map((g) => g.id), [3]);
});

test("a filter value off the list is ignored and never reaches the database", async () => {
  const db = fakeDb([game({ id: 1 }), game({ id: 2, type: "poll" })]);
  assert.equal((await listGames(db, { type: "x'; drop", status: ["draft"] })).rows.length, 2);
  assert.equal(db.log.some((l) => l.eq.length), false);
  assert.equal(cleanFilter("draft", ["draft"]), "draft");
  assert.equal(cleanFilter(undefined, ["draft"]), null);
});

test("reads every page, not just the first", async () => {
  const db = fakeDb(Array.from({ length: 7 }, (_, i) => game({ id: i + 1 })));
  assert.equal((await listGames(db, {}, { pageRows: 3 })).rows.length, 7);
});

test("a failed read says so", async () => {
  assert.match((await listGames(fakeDb([], { failRead: true }))).error, /down/);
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
  const r = await publishGame(db, "1", { userId: "u-7", expected: "draft", now: Date.parse("2026-12-16T18:00:00Z") });
  assert.deepEqual(r, { ok: true, status: "published" });
  assert.equal(db.rows[0].published_at, "2026-12-16T18:00:00.000Z");
  assert.equal(db.rows[0].approved_by, "u-7");
});

test("publish needs an approver and a publishable game", async () => {
  const db = fakeDb([game(), game({ id: 2, status: "published" }), game({ id: 3, status: "retired" })]);
  for (const who of [undefined, null, ""]) assert.equal((await publishGame(db, 1, { userId: who })).ok, false);
  assert.match((await publishGame(db, 2, { userId: "u" })).error, /game 2 is published, not a draft or approved/);
  assert.equal((await publishGame(db, 3, { userId: "u" })).ok, false);
  for (const id of ["99", "abc", "-1", ""]) assert.equal((await publishGame(db, id, { userId: "u" })).ok, false, id);
  assert.equal(db.rows[0].status, "draft");
});

test("a press on a game that changed meanwhile errors and changes nothing", async () => {
  const db = fakeDb([game({ status: "published" })]);
  const r = await publishGame(db, 1, { userId: "u", expected: "draft" });
  assert.equal(r.ok, false);
  assert.match(r.error, /game 1 is published, not draft/);
  assert.equal((await retireGame(db, 1, { expected: "draft" })).ok, false);
  assert.equal(db.rows[0].status, "published");
});

test("unpublish returns a published game to draft; only published", async () => {
  const db = fakeDb([game({ status: "published", published_at: "2026-12-16T18:00:00Z" }), game({ id: 2 })]);
  assert.deepEqual(await unpublishGame(db, 1, { expected: "published" }), { ok: true, status: "draft" });
  assert.equal(db.rows[0].published_at, null);
  assert.equal((await unpublishGame(db, 2)).ok, false);
});

test("retire works from any status but retired", async () => {
  const db = fakeDb([game(), game({ id: 2, status: "published" }), game({ id: 3, status: "retired" })]);
  assert.equal((await retireGame(db, 1)).ok, true);
  assert.equal((await retireGame(db, 2)).ok, true);
  assert.match((await retireGame(db, 3)).error, /already retired/);
  assert.deepEqual(db.rows.map((r) => r.status), ["retired", "retired", "retired"]);
});

test("a failed or lost write says so", async () => {
  assert.match((await publishGame(fakeDb([game()], { failUpdate: true }), 1, { userId: "u" })).error, /boom/);
  assert.match((await publishGame(fakeDb([game()], { loseUpdate: true }), 1, { userId: "u" })).error, /was not changed/);
  assert.equal((await retireGame(fakeDb([], {}), 5)).ok, false);
});
