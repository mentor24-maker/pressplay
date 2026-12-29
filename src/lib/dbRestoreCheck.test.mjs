import { test } from "node:test";
import assert from "node:assert/strict";
import { countCopyRows, compareCounts, resultLine, failureLine, newestCopy, loadFinished, isStaleRestoreDir } from "./dbRestoreCheck.js";

const COPY = [
  "CREATE TABLE public.stories (",
  "    id uuid",
  ");",
  "CREATE TABLE public.plays (",
  ");",
  "CREATE TABLE public.empty_one (",
  ");",
  "CREATE TABLE auth.users (",
  ");",
  "CREATE TABLE auth.sessions (",
  ");",
  "COPY public.stories (id, title) FROM stdin;",
  "a\tOne",
  "b\tTwo",
  "\\.",
  "COPY public.plays (id) FROM stdin;",
  "p1",
  "\\.",
  "COPY auth.users (id, email) FROM stdin;",
  "u1\tmade-up@example.test",
  "u2\tmade-up-too@example.test",
  "u3\tthird@example.test",
  "\\.",
  "COPY auth.sessions (id) FROM stdin;",
  "s1",
  "\\.",
  "--",
  "-- PostgreSQL database dump complete",
  "--",
].join("\n");

test("counts rows per public table and auth.users, and ignores other auth tables", () => {
  const r = countCopyRows(COPY);
  assert.deepEqual(r.expected, { "public.stories": 2, "public.plays": 1, "public.empty_one": 0, "auth.users": 3 });
  assert.equal(r.cutOff, false);
});

test("a data line that looks like SQL is a row, not a command", () => {
  const r = countCopyRows(COPY.replace("p1", "COPY public.evil (x) FROM stdin;"));
  assert.equal(r.expected["public.plays"], 1);
  assert.ok(!("public.evil" in r.expected));
});

test("a copy cut off mid-table or before its closing line is flagged", () => {
  const cutMid = COPY.slice(0, COPY.indexOf("b\tTwo"));
  assert.equal(countCopyRows(cutMid).cutOff, true);
  assert.equal(countCopyRows(COPY.replace("-- PostgreSQL database dump complete", "")).cutOff, true);
});

const loaded = { "public.stories": 2, "public.plays": 1, "public.empty_one": 0, "auth.users": 3 };

test("a matching load is ok and totals tables and rows", () => {
  const { expected } = countCopyRows(COPY);
  const c = compareCounts(expected, loaded);
  assert.equal(c.ok, true);
  assert.equal(c.tables, 4);
  assert.equal(c.rows, 6);
  assert.equal(resultLine("pressplay-2026-12-28.sql.gz", c), "Database restore ok: pressplay-2026-12-28.sql.gz, 4 tables, 6 rows");
});

test("a table one row short fails and is named", () => {
  const { expected } = countCopyRows(COPY);
  const c = compareCounts(expected, { ...loaded, "auth.users": 2 });
  assert.equal(c.ok, false);
  assert.deepEqual(c.problems, ["auth.users has 2 rows, the copy has 3"]);
  assert.match(resultLine("f.sql.gz", c), /^Database restore FAILED: f\.sql\.gz: auth\.users has 2 rows/);
});

test("an absent table fails and is named", () => {
  const { expected } = countCopyRows(COPY);
  const { "public.plays": _gone, ...rest } = loaded;
  const c = compareCounts(expected, rest);
  assert.equal(c.ok, false);
  assert.deepEqual(c.problems, ["public.plays is absent"]);
});

test("a copy with no auth.users or no public tables fails", () => {
  assert.equal(compareCounts({ "public.a": 1 }, { "public.a": 1 }).ok, false);
  assert.equal(compareCounts({ "auth.users": 1 }, { "auth.users": 1 }).ok, false);
  assert.equal(compareCounts({}, {}).ok, false);
});

test("many problems stay on one short line", () => {
  const expected = { "auth.users": 1 };
  for (let i = 0; i < 9; i++) expected[`public.t${i}`] = 1;
  const line = resultLine("f.sql.gz", compareCounts(expected, {}));
  assert.ok(!line.includes("\n"));
  assert.match(line, /and \d+ more$/);
});

test("failureLine is one plain line", () => {
  assert.equal(failureLine("Postgres is not\n installed"), "Database restore FAILED: Postgres is not installed");
});

test("newestCopy picks the latest dated file and ignores other names", () => {
  assert.equal(newestCopy(["pressplay-2026-12-26.sql.gz", "pressplay-2026-12-27.sql.gz", ".pressplay-2026-12-28.sql.gz.partial", "last-run.json"]), "pressplay-2026-12-27.sql.gz");
  assert.equal(newestCopy([]), null);
});

test("loadFinished accepts only a clean psql exit", () => {
  assert.equal(loadFinished(0), true);
  assert.equal(loadFinished(null), false); // killed
  assert.equal(loadFinished(1), false);
  assert.equal(loadFinished(3), false);
});

test("isStaleRestoreDir clears only folders whose run is gone", () => {
  assert.equal(isStaleRestoreDir({ pid: 123, alive: true, ageMs: 99999999 }), false); // still running
  assert.equal(isStaleRestoreDir({ pid: 123, alive: false, ageMs: 1000 }), true); // died
  assert.equal(isStaleRestoreDir({ pid: null, alive: false, ageMs: 1000 }), false); // just created
  assert.equal(isStaleRestoreDir({ pid: null, alive: false, ageMs: 11 * 60 * 1000 }), true); // abandoned
});
