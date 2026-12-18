import { test } from "node:test";
import assert from "node:assert/strict";
import { summarizeSpend } from "./aiSpendSummary.js";

test("no rows: all zeros", () => {
  assert.deepEqual(summarizeSpend([]), { calls: 0, overCap: 0, errors: 0 });
  assert.deepEqual(summarizeSpend(undefined), { calls: 0, overCap: 0, errors: 0 });
});

test("a mix of outcomes lands in the right buckets", () => {
  const rows = ["written", "over_cap", "api_error", "no_answer", "write_failed", "invalid", "booked", "no_sheet", "kept_fuller"].map((outcome) => ({ outcome }));
  assert.deepEqual(summarizeSpend(rows), { calls: 9, overCap: 1, errors: 4 });
});

test("an unknown outcome is a call, not over the cap and not an error", () => {
  assert.deepEqual(summarizeSpend([{ outcome: "something_new" }, { outcome: null }]), { calls: 2, overCap: 0, errors: 0 });
});
