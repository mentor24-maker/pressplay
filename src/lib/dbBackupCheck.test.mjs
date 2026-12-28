import { test } from "node:test";
import assert from "node:assert/strict";
import { checkBackups } from "./dbBackupCheck.js";

const now = Date.parse("2026-12-15T12:00:00Z");
const hoursAgo = (h) => now - h * 36e5;
const f = (name, h, size) => ({ name, mtimeMs: hoursAgo(h), size });

test("a fresh copy passes", () => {
  const r = checkBackups([f("pressplay-2026-12-14.sql.gz", 33, 1000), f("pressplay-2026-12-15.sql.gz", 9, 1100)], now);
  assert.equal(r.ok, true);
  assert.match(r.message, /pressplay-2026-12-15\.sql\.gz/);
});

test("no copy fails with one plain line", () => {
  for (const files of [[], [f("notes.txt", 1, 5), f(".pressplay-2026-12-15.sql.gz.partial", 1, 5)]]) {
    const r = checkBackups(files, now);
    assert.equal(r.ok, false);
    assert.match(r.message, /No database backup found/);
    assert.ok(!r.message.includes("\n"));
  }
});

test("a copy older than 36 hours fails", () => {
  const r = checkBackups([f("pressplay-2026-12-13.sql.gz", 40, 1000)], now);
  assert.equal(r.ok, false);
  assert.match(r.message, /40 hours old/);
  assert.equal(checkBackups([f("pressplay-2026-12-14.sql.gz", 36, 1000)], now).ok, true);
});

test("a copy under half the size of the one before fails", () => {
  const r = checkBackups([f("pressplay-2026-12-14.sql.gz", 33, 1000), f("pressplay-2026-12-15.sql.gz", 9, 499)], now);
  assert.equal(r.ok, false);
  assert.match(r.message, /less than half/);
  assert.equal(checkBackups([f("pressplay-2026-12-14.sql.gz", 33, 1000), f("pressplay-2026-12-15.sql.gz", 9, 500)], now).ok, true);
});

test("an empty newest copy fails", () => {
  assert.equal(checkBackups([f("pressplay-2026-12-15.sql.gz", 1, 0)], now).ok, false);
});

const fresh = [f("pressplay-2026-12-15.sql.gz", 9, 1100)];

test("a failed last run fails the check even with a fresh copy, and a good run clears it", () => {
  const bad = { ok: false, at: "2026-12-15T09:45:00Z", reason: "the live database is missing the table point_events", copy: "pressplay-2026-12-15.sql.gz" };
  const r = checkBackups(fresh, now, bad);
  assert.equal(r.ok, false);
  assert.match(r.message, /^The last database backup run failed/);
  assert.match(r.message, /point_events/);
  assert.match(r.message, /copy pressplay-2026-12-15\.sql\.gz was kept/);
  assert.ok(!r.message.includes("\n"));
  assert.equal(checkBackups(fresh, now, { ok: true, at: "2026-12-15T09:50:00Z", reason: "", copy: "pressplay-2026-12-15.sql.gz" }).ok, true);
});

test("a failed run that kept no copy says so", () => {
  const r = checkBackups(fresh, now, { ok: false, at: "x", reason: "pg_dump did not finish: timeout", copy: "" });
  assert.equal(r.ok, false);
  assert.match(r.message, /No copy was kept/);
});

test("no record behaves as before; an unreadable one fails and says so", () => {
  assert.equal(checkBackups(fresh, now, undefined).ok, true);
  for (const rec of [{ unreadable: "it is not valid JSON" }, "junk", { reason: "x" }, null]) {
    const r = checkBackups(fresh, now, rec);
    assert.equal(r.ok, false);
    assert.match(r.message, /last-run record .*cannot be read/);
  }
});

test("a reason that already says the copy was kept is not repeated", () => {
  const r = checkBackups([], 0, { ok: false, at: "t", reason: "the live database is missing the table x; the copy pressplay-2026-12-15.sql.gz was kept.", copy: "pressplay-2026-12-15.sql.gz" });
  assert.equal(r.message.match(/was kept/g).length, 1);
});
