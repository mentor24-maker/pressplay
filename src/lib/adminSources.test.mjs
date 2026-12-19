import { test } from "node:test";
import assert from "node:assert/strict";
import { countBySource, sourceRows, QUIET_MESSAGE } from "./adminSources.js";

const feeds = [
  { name: "Fresh", category: "top", fullCopy: { allowed: true, method: "feed" } },
  { name: "Stale", category: "tec", fullCopy: { allowed: false } },
  { name: "Empty", category: "spt" },
];

test("adminSources: a feed with recent stories shows its count and newest time and is not quiet", () => {
  const rows = sourceRows(feeds, countBySource([{ source: "Fresh" }, { source: "Fresh" }, { source: "Other" }]),
    new Map([["Fresh", "2026-12-18T10:00:00Z"]]));
  assert.equal(rows[0].added, 2);
  assert.equal(rows[0].newestPublishedAt, "2026-12-18T10:00:00Z");
  assert.equal(rows[0].quiet, false);
});

test("adminSources: a feed with only older stories is quiet but keeps its newest time", () => {
  const rows = sourceRows(feeds, countBySource([]), new Map([["Stale", "2026-12-10T08:00:00Z"]]));
  assert.equal(rows[1].added, 0);
  assert.equal(rows[1].quiet, true);
  assert.equal(rows[1].newestPublishedAt, "2026-12-10T08:00:00Z");
});

test("adminSources: a feed with no stories at all has no newest time and is quiet", () => {
  const rows = sourceRows(feeds, countBySource([]), new Map());
  assert.equal(rows[2].newestPublishedAt, null);
  assert.equal(rows[2].quiet, true);
});

test("adminSources: full copy missing counts as not allowed; rows keep the file's order", () => {
  const rows = sourceRows(feeds, new Map(), new Map());
  assert.deepEqual(rows.map((r) => r.fullCopyAllowed), [true, false, false]);
  assert.deepEqual(rows.map((r) => r.name), ["Fresh", "Stale", "Empty"]);
});

test("adminSources: the quiet words are the plain ones", () => {
  assert.equal(QUIET_MESSAGE, "Quiet: nothing new in 24 hours");
});
