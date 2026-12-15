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
