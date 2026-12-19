import { test } from "node:test";
import assert from "node:assert/strict";
import { savePicks, readPicks, mountainDay, agoLabel } from "./adminTodaysFive.js";

const NOW = Date.parse("2026-12-18T18:00:00Z");
const hoursAgo = (h) => new Date(NOW - h * 36e5).toISOString();
const story = (n, extra = {}) => ({ guid: `g${n}`, published_at: hoursAgo(n), category: "top", ...extra });
const DAY = "2026-12-18";
const ids = ["g1", "g2", "g3", "g4", "g5"];

/** A tiny in-memory `stories` and `todays_five` with the query shapes this module uses. */
function fakeDb({ stories = [1, 2, 3, 4, 5, 6].map((n) => story(n)), picks = [], failDelete = false, failInsert = false, failInsertOnce = false, failStories = false, dropOnInsert = false, failRead = false } = {}) {
  const tables = { stories: stories.map((r) => ({ ...r })), todays_five: picks.map((r) => ({ ...r })) };
  const log = [];
  let insertFailures = failInsertOnce ? 1 : 0;
  return {
    tables, log,
    from(name) {
      const q = { op: "select", eq: [], inn: null, rows: null };
      const b = {
        select() { return b; },
        delete() { q.op = "delete"; return b; },
        insert(rows) { q.op = "insert"; q.rows = rows; return b; },
        eq(c, v) { q.eq.push([c, v]); return b; },
        in(c, v) { q.inn = [c, v]; return b; },
        order() { return b; },
        then(res, rej) { return Promise.resolve(run()).then(res, rej); },
      };
      const run = () => {
        log.push({ table: name, op: q.op });
        const t = tables[name];
        if (q.op === "delete") {
          if (failDelete) return { error: { message: "no delete" } };
          tables[name] = t.filter((r) => !q.eq.every(([c, v]) => r[c] === v));
          return { error: null };
        }
        if (q.op === "insert") {
          if (failInsert || insertFailures-- > 0) return { error: { message: "no insert" } };
          if (!dropOnInsert) t.push(...q.rows.map((r) => ({ ...r })));
          return { error: null };
        }
        if ((failStories && name === "stories") || (failRead && name === "todays_five")) return { data: null, error: { message: "down" } };
        let hit = t.filter((r) => q.eq.every(([c, v]) => r[c] === v));
        if (q.inn) hit = hit.filter((r) => q.inn[1].includes(r[q.inn[0]]));
        return { data: hit.sort((x, y) => (x.slot || 0) - (y.slot || 0)).map((r) => ({ ...r })), error: null };
      };
      return b;
    },
  };
}
const save = (db, guids = ids, extra = {}) => savePicks(db, { day: DAY, guids, userId: "u1", now: NOW, ...extra });

test("a good save writes five rows with the picker and reads them back", async () => {
  const db = fakeDb();
  assert.deepEqual(await save(db), { ok: true });
  const rows = db.tables.todays_five;
  assert.deepEqual(rows.map((r) => [r.slot, r.story_guid]), ids.map((g, i) => [i + 1, g]));
  assert.ok(rows.every((r) => r.day === DAY && r.picked_by === "u1" && r.picked_at === "2026-12-18T18:00:00.000Z"));
});

test("saving again replaces a slot and keeps exactly five, even when two stories swap places", async () => {
  const db = fakeDb();
  await save(db);
  assert.deepEqual(await save(db, ["g2", "g1", "g3", "g4", "g6"]), { ok: true });
  assert.deepEqual((await readPicks(db, DAY)).picks.map((p) => p.story_guid), ["g2", "g1", "g3", "g4", "g6"]);
});

test("only today's rows are replaced", async () => {
  const db = fakeDb({ picks: [{ day: "2026-12-17", slot: 1, story_guid: "g1", picked_by: "u0", picked_at: "x" }] });
  await save(db);
  assert.equal(db.tables.todays_five.filter((r) => r.day === "2026-12-17").length, 1);
});

test("checkPicks refuses an empty slot, a repeated story and an old story, and nothing is written", async () => {
  const db = fakeDb({ stories: [1, 2, 3, 4, 5, 6].map((n) => story(n)).concat(story(60)) });
  const empty = await save(db, ["g1", "g2", "", "g4", "g5"]);
  assert.equal(empty.ok, false);
  assert.ok(empty.problems.includes("Slot 3 has no story."));
  const twice = await save(db, ["g1", "g1", "g3", "g4", "g5"]);
  assert.ok(twice.problems.includes('Story "g1" is picked 2 times; a story may appear once a day.'));
  const old = await save(db, ["g1", "g2", "g3", "g4", "g60"]);
  assert.ok(old.problems.some((p) => p.includes("picks must be from the last 48 hours")));
  assert.equal(db.log.some((l) => l.table === "todays_five" && l.op !== "select"), false);
  assert.equal(db.tables.todays_five.length, 0);
});

test("the publication time comes from the database, and an unknown or non-top story is refused", async () => {
  const db = fakeDb({ stories: [1, 2, 3, 4].map((n) => story(n)).concat(story(5, { category: "spt" })) });
  const res = await save(db, ["g1", "g2", "g3", "g4", "g5"]);
  assert.equal(res.ok, false);
  assert.deepEqual(res.problems, ['Story "g5" is not a top story.']);
  const missing = await save(db, ["g1", "g2", "g3", "g4", "nope"]);
  assert.deepEqual(missing.problems, ['Story "nope" was not found.']);
  assert.equal(db.tables.todays_five.length, 0);
});

test("a hidden story is refused and nothing is written, while a story that is not hidden still saves", async () => {
  const db = fakeDb({ stories: [1, 2, 3, 4, 5].map((n) => story(n, n === 3 ? { hidden_at: hoursAgo(1) } : { hidden_at: null })) });
  const res = await save(db, ["g1", "g2", "g3", "g4", "g5"]);
  assert.equal(res.ok, false);
  assert.deepEqual(res.problems, ['Story "g3" is hidden.']);
  assert.equal(db.tables.todays_five.length, 0);
  const ok = await save(fakeDb({ stories: [1, 2, 3, 4, 5].map((n) => story(n, { hidden_at: null })) }), ["g1", "g2", "g3", "g4", "g5"]);
  assert.equal(ok.ok, true);
});

test("a database error on delete says nothing was saved", async () => {
  const db = fakeDb({ failDelete: true });
  const res = await save(db);
  assert.equal(res.ok, false);
  assert.match(res.error, /no delete.*Nothing was saved/);
});

test("a failed insert puts the earlier picks back and says so", async () => {
  const old = ids.map((g, i) => ({ day: DAY, slot: i + 1, story_guid: g, picked_by: "u0", picked_at: "x" }));
  const db = fakeDb({ picks: old, failInsertOnce: true });
  const res = await save(db, ["g2", "g1", "g3", "g4", "g6"]);
  assert.equal(res.ok, false);
  assert.match(res.error, /no insert.*earlier picks were put back/);
  assert.deepEqual(db.tables.todays_five.map((r) => r.story_guid), ids);
});

test("a failed insert that cannot be undone says today may have fewer than five", async () => {
  const old = ids.map((g, i) => ({ day: DAY, slot: i + 1, story_guid: g, picked_by: "u0", picked_at: "x" }));
  const res = await save(fakeDb({ picks: old, failInsert: true }));
  assert.equal(res.ok, false);
  assert.match(res.error, /fewer than five/);
});

test("a read-back that does not match is an error, never a success", async () => {
  const res = await save(fakeDb({ dropOnInsert: true }));
  assert.equal(res.ok, false);
  assert.match(res.error, /do not match/);
});

test("read errors are reported, not thrown", async () => {
  assert.match((await save(fakeDb({ failStories: true }))).error, /Could not look up the stories/);
  assert.match((await save(fakeDb({ failRead: true }))).error, /Could not read today's picks/);
});

test("no signed-in user and the wrong number of slots write nothing", async () => {
  const db = fakeDb();
  assert.equal((await savePicks(db, { day: DAY, guids: ids, userId: "", now: NOW })).ok, false);
  assert.equal((await save(db, ["g1"])).ok, false);
  assert.equal(db.log.length, 0);
});

test("the day is the Mountain-time day, and ago reads in plain words", () => {
  assert.equal(mountainDay(new Date("2026-12-18T06:59:00Z")), "2026-12-17");
  assert.equal(mountainDay(new Date("2026-12-18T07:00:00Z")), "2026-12-18");
  assert.equal(agoLabel(hoursAgo(3), NOW), "3 hours ago");
  assert.equal(agoLabel(hoursAgo(0.5), NOW), "30 minutes ago");
  assert.equal(agoLabel("junk", NOW), "");
});
