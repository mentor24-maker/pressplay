import { test } from "node:test";
import assert from "node:assert/strict";
import { mountainMidnight } from "./mountainMidnight.js";

test("winter: 18:30 UTC on Dec 17 is 11:30 MST, so today began at 07:00 UTC", () => {
  assert.equal(mountainMidnight(new Date("2026-12-17T18:30:45.123Z")), "2026-12-17T07:00:00.000Z");
});

test("summer: midnight Mountain is 06:00 UTC", () => {
  assert.equal(mountainMidnight(new Date("2026-07-15T18:00:00Z")), "2026-07-15T06:00:00.000Z");
});

test("just after UTC midnight it is still the evening before in Mountain time", () => {
  assert.equal(mountainMidnight(new Date("2026-12-18T03:00:00Z")), "2026-12-17T07:00:00.000Z");
});
