import { test } from "node:test";
import assert from "node:assert/strict";
import { outletCounts, readInPages, setStoryHidden } from "./adminStories.js";

test("adminStories: a story with no event counts as 1 outlet", () => {
  const counts = outletCounts([{ guid: "a", source: "AP" }], []);
  assert.equal(counts.get("a"), 1);
});

test("adminStories: counts distinct outlets, not stories, on one event", () => {
  const stories = [
    { guid: "a", source: "AP" },
    { guid: "b", source: "AP" },
    { guid: "c", source: "BBC" },
  ];
  const links = [
    { story_guid: "a", event_key: "e1" },
    { story_guid: "b", event_key: "e1" },
    { story_guid: "c", event_key: "e1" },
  ];
  const counts = outletCounts(stories, links);
  assert.equal(counts.get("a"), 2);
  assert.equal(counts.get("b"), 2);
  assert.equal(counts.get("c"), 2);
});

test("adminStories: events are counted apart from each other", () => {
  const stories = [
    { guid: "a", source: "AP" },
    { guid: "b", source: "BBC" },
    { guid: "c", source: "NPR" },
    { guid: "d", source: "AP" },
  ];
  const links = [
    { story_guid: "a", event_key: "e1" },
    { story_guid: "b", event_key: "e1" },
    { story_guid: "c", event_key: "e2" },
  ];
  const counts = outletCounts(stories, links);
  assert.deepEqual([...counts], [["a", 2], ["b", 2], ["c", 1], ["d", 1]]);
});

test("adminStories: a link to a story outside the list adds nothing", () => {
  const counts = outletCounts(
    [{ guid: "a", source: "AP" }],
    [{ story_guid: "a", event_key: "e1" }, { story_guid: "old", event_key: "e1" }],
  );
  assert.equal(counts.get("a"), 1);
});

/** A fake `.in()` query: `table` rows matching the batch, served by `.range`. */
function fakeIn(table, calls) {
  return (batch) => ({
    range(from, to) {
      calls.push({ batch, from, to });
      const rows = table.filter((r) => batch.includes(r.event_key));
      return Promise.resolve({ data: rows.slice(from, to + 1), error: null });
    },
  });
}

test("adminStories: readInPages keeps reading after a full page", async () => {
  // 5 links on one event, pages of 2: a full page, a full page, then a short one.
  const table = ["a", "b", "c", "d", "e"].map((g) => ({ story_guid: g, event_key: "e1" }));
  const calls = [];
  const res = await readInPages(["e1"], fakeIn(table, calls), { batch: 50, pageRows: 2 });
  assert.equal(res.error, undefined);
  assert.deepEqual(res.rows.map((r) => r.story_guid), ["a", "b", "c", "d", "e"]);
  assert.deepEqual(calls.map((c) => [c.from, c.to]), [[0, 1], [2, 3], [4, 5]]);
});

test("adminStories: readInPages pages each batch separately", async () => {
  const table = [
    { story_guid: "a", event_key: "e1" }, { story_guid: "b", event_key: "e1" },
    { story_guid: "c", event_key: "e2" },
  ];
  const calls = [];
  const res = await readInPages(["e1", "e2"], fakeIn(table, calls), { batch: 1, pageRows: 2 });
  assert.deepEqual(res.rows.map((r) => r.story_guid), ["a", "b", "c"]);
  assert.deepEqual(calls.map((c) => [c.batch.join(), c.from]), [["e1", 0], ["e1", 2], ["e2", 0]]);
});

test("adminStories: readInPages returns the error and stops", async () => {
  const error = { message: "boom" };
  let n = 0;
  const res = await readInPages(["e1"], () => ({ range: () => (n++, Promise.resolve({ data: null, error })) }));
  assert.equal(res.error, error);
  assert.equal(n, 1);
});

test("adminStories: a full page of 1,000 rows is followed by another read", async () => {
  const table = Array.from({ length: 1500 }, (_, i) => ({ story_guid: `g${i}`, event_key: "e1" }));
  const calls = [];
  const res = await readInPages(["e1"], fakeIn(table, calls));
  assert.equal(res.rows.length, 1500);
  assert.equal(calls.length, 2);
});

/** A fake `stories` table: update(...).eq().select() and select().eq().maybeSingle(). `stick` false makes the write silently not stick. */
function fakeStories({ rows = [{ guid: "g1", hidden_at: null }], stick = true, failUpdate = false } = {}) {
  const calls = [];
  return {
    calls,
    from: (table) => {
      assert.equal(table, "stories");
      const q = {};
      const b = {
        update: (vals) => { q.update = vals; calls.push(q); return b; },
        select: () => b,
        eq: (col, v) => { q.guid = v; return b; },
        maybeSingle: async () => ({ data: rows.find((r) => r.guid === q.guid) || null, error: null }),
        then: (resolve) => {
          if (failUpdate) return resolve({ data: null, error: { message: "boom" } });
          const hit = rows.filter((r) => r.guid === q.guid);
          if (stick) for (const r of hit) r.hidden_at = q.update.hidden_at;
          return resolve({ data: hit.map((r) => ({ guid: r.guid })), error: null });
        },
      };
      return b;
    },
  };
}

test("setStoryHidden: hide sets hidden_at, unhide clears it, both read back", async () => {
  const rows = [{ guid: "g1", hidden_at: null }];
  const sb = fakeStories({ rows });
  assert.deepEqual(await setStoryHidden(sb, "g1", true, () => new Date("2026-12-18T10:00:00Z")), { ok: true });
  assert.equal(rows[0].hidden_at, "2026-12-18T10:00:00.000Z");
  assert.deepEqual(await setStoryHidden(sb, "g1", false), { ok: true });
  assert.equal(rows[0].hidden_at, null);
});

test("setStoryHidden: an error when the value did not stick, never a success", async () => {
  const res = await setStoryHidden(fakeStories({ stick: false }), "g1", true);
  assert.equal(res.ok, false);
  assert.match(res.error, /did not hide/);
});

test("setStoryHidden: a missing story, a database error and no guid are all errors", async () => {
  assert.equal((await setStoryHidden(fakeStories(), "nope", true)).ok, false);
  assert.match((await setStoryHidden(fakeStories({ failUpdate: true }), "g1", true)).error, /boom/);
  assert.equal((await setStoryHidden(fakeStories(), "", true)).ok, false);
});
