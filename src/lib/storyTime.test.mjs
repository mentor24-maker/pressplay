import { test } from "node:test";
import assert from "node:assert/strict";
import { formatStoryTime, STORY_TIME_ZONE } from "./storyTime.js";

test("the display zone is Mountain time", () => {
  assert.equal(STORY_TIME_ZONE, "America/Denver");
});

test("a winter time at 18:00 UTC reads 11:00 AM MST", () => {
  const out = formatStoryTime("2026-11-30T18:00:00Z");
  assert.match(out, /11:00 AM MST/);
  assert.equal(out, "Nov 30, 2026, 11:00 AM MST");
});

test("a summer time at 18:00 UTC reads 12:00 PM MDT", () => {
  assert.match(formatStoryTime("2026-07-15T18:00:00Z"), /12:00 PM MDT/);
});

test("a Date object works the same as a string", () => {
  assert.equal(formatStoryTime(new Date("2026-11-30T18:00:00Z")), formatStoryTime("2026-11-30T18:00:00Z"));
});

test("the date is Mountain's, not UTC's, near midnight", () => {
  // 03:00 UTC on 1 Dec is still 30 Nov in Denver.
  assert.match(formatStoryTime("2026-12-01T03:00:00Z"), /^Nov 30, 2026, 8:00 PM MST$/);
});

test("missing or unparseable values give an empty string, never 'Invalid Date'", () => {
  for (const v of [null, undefined, "", "not a date", new Date("nope")]) {
    assert.equal(formatStoryTime(v), "", `for ${String(v)}`);
  }
});
